"""DualigoSoft API. Run with: uvicorn app.main:app"""
import asyncio
import json
import logging
import os
import re
import secrets
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path
from typing import Annotated, Any

import orjson
from fastapi import Depends, FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from starlette.exceptions import HTTPException

from . import auth, clock, content, friends, leaderboard, notify, reminders, retention, streak
from . import timeutil as T
from .db import db
from .errors import AppError

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
log = logging.getLogger("dualigosoft")
DEV_TOOLS = os.environ.get("DEV_TOOLS") == "1"
MAX_BODY = 100_000


@asynccontextmanager
async def lifespan(_app):
    await db.open()
    if db.cloud:
        db.cloud.start()
    auth.setup()
    notify.setup()
    jobs = [asyncio.create_task(retention.loop()), asyncio.create_task(reminders.loop())]
    log.info("DualigoSoft is ready (database: %s%s)", db.mode, ", dev tools ON" if DEV_TOOLS else "")
    yield
    for job in jobs:
        job.cancel()
    if db.cloud:
        await db.cloud.stop()
    db.close()


app = FastAPI(title="DualigoSoft", lifespan=lifespan, docs_url="/api/docs", openapi_url="/api/openapi.json", redoc_url=None)


# ---------- Plumbing ----------
class LimitBody:
    """Refuse request bodies over 100 KB."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["method"] in ("GET", "HEAD"):
            return await self.app(scope, receive, send)
        size = 0

        async def limited():
            nonlocal size
            message = await receive()
            size += len(message.get("body", b""))
            if size > MAX_BODY:
                raise HTTPException(413, "That is too much data.")
            return message

        await self.app(scope, limited, send)


app.add_middleware(LimitBody)
# The screens are served from Netlify, so the browser calls this server from another address.
# Logins use a token the page sends itself, never cookies, so other sites gain nothing from this.
app.add_middleware(
    CORSMiddleware, allow_origins=[o.strip().rstrip("/") for o in os.environ.get("ALLOWED_ORIGINS", "*").split(",")],
    allow_methods=["GET", "POST", "PUT"], allow_headers=["authorization", "content-type"], max_age=86400,
)


def reply(data: dict, status: int = 200, headers: dict | None = None) -> Response:
    return Response(orjson.dumps(data), status, headers, "application/json")


async def saved(data: dict) -> Response:
    """Answer only once this student's change is stored permanently (cloud mode)."""
    if db.cloud:
        await db.cloud.stored_until(db.cloud.queued)
        if db.cloud.fenced:
            raise AppError("The server is being updated. Please try again in a minute.", 503)
    return reply(data)


@app.exception_handler(AppError)
async def _app_error(_req, e: AppError):
    return reply({"error": e.message}, e.status)


@app.exception_handler(RequestValidationError)
async def _bad_request(_req, _e):
    return reply({"error": "Please check what you entered and try again."}, 400)


@app.exception_handler(HTTPException)
async def _http_error(_req, e: HTTPException):
    return reply({"error": e.detail}, e.status_code)


UserId = Annotated[int, Depends(auth.current_user)]


def _user(user_id: int):
    return db.get("SELECT * FROM users WHERE id = ?", user_id)


def _public(u) -> dict:
    return {
        "id": u["id"], "username": u["username"], "email": u["email"], "displayName": u["display_name"],
        "timezone": u["timezone"], "reminderTime": u["reminder_time"], "notificationsOn": bool(u["notifications_on"]),
        "track": u["track"], "level": u["level"], "inviteCode": u["invite_code"], "createdAt": u["created_at"],
    }


# ---------- Health (used by the host to check the app is up) ----------
@app.api_route("/api/health", methods=["GET", "HEAD"])
async def health():
    fenced = bool(db.cloud and db.cloud.fenced)
    body = {"ok": not fenced, "db": db.mode, "users": db.get("SELECT COUNT(*) FROM users")[0], "time": clock.iso()}
    if db.cloud:
        body |= {"saving": not (db.cloud.failing or fenced), "waiting": len(db.cloud.waiting)}
    return reply(body, 503 if fenced else 200)


# ---------- Login ----------
class Register(BaseModel):
    username: str = ""
    email: str = ""
    password: str = ""
    displayName: str | None = None
    timezone: str | None = None
    inviteCode: str | None = None


class Login(BaseModel):
    login: str = ""
    password: str = ""


@app.post("/api/auth/register")
async def register(b: Register):
    if not re.fullmatch(r"[a-zA-Z0-9_]{3,20}", b.username):
        raise AppError("Username: 3-20 letters, numbers or _.")
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", b.email):
        raise AppError("Please enter a valid email.")
    if len(b.password) < 6:
        raise AppError("Password must be at least 6 characters.")

    def check_free():
        if db.get("SELECT 1 FROM users WHERE username = ? OR email = ?", b.username, b.email):
            raise AppError("That username or email is already registered.", 409)

    check_free()
    password_hash = await auth.hash_password(b.password)
    tz = b.timezone if T.is_valid_tz(b.timezone) else "UTC"
    with db.tx():
        check_free()   # someone may have taken the name while the password was being hashed
        today = T.local_date(tz)
        user_id = db.insert(
            "users", username=b.username, email=b.email, password_hash=password_hash,
            display_name=((b.displayName or "").strip() or b.username)[:40], timezone=tz, invite_code=secrets.token_hex(4).upper(),
            created_local_date=today, freeze_week=T.iso_week(today), last_active_date=clock.utc_today())
        if b.inviteCode:
            try:
                friends.accept_invite(user_id, b.inviteCode)
            except AppError:
                pass   # a wrong code doesn't block signing up
    user = _user(user_id)
    return await saved({"token": auth.sign(user), "user": _public(user)})


@app.post("/api/auth/login")
async def login(b: Login):
    name = b.login.strip()
    u = db.get("SELECT * FROM users WHERE username = ?", name) or db.get("SELECT * FROM users WHERE email = ?", name)
    if not u or not await auth.check_password(b.password, u["password_hash"]) or not retention.touch(u["id"]):
        raise AppError("Wrong username/email or password.", 401)
    return reply({"token": auth.sign(u), "user": _public(u)})


@app.get("/api/me")
async def me(uid: UserId):
    return reply({"user": _public(_user(uid))})


# ---------- Courses and lessons ----------
class Level(BaseModel):
    track: str = ""
    level: str = ""


class Check(BaseModel):
    index: int = -1
    answer: Any = None


class Complete(BaseModel):
    answers: list[str | int | float | None] = []


@app.get("/api/tracks")
async def tracks():
    return reply({"tracks": content.TRACKS, "levels": content.LEVELS})


@app.post("/api/me/level")
async def choose_level(b: Level, uid: UserId):
    if not content.is_track(b.track) or not content.is_level(b.level):
        raise AppError("Pick a course and a level.")
    with db.tx():
        db.run("UPDATE users SET track = ?, level = ? WHERE id = ?", b.track, b.level, uid)
        db.insert("level_progress", ignore=True, user_id=uid, track=b.track, level=b.level)
    return await saved({"user": _public(_user(uid))})


@app.get("/api/progress")
async def progress(uid: UserId):
    rows = db.all("SELECT * FROM level_progress WHERE user_id = ? ORDER BY started_at", uid)
    return reply({"levels": [{
        "track": r["track"], "level": r["level"], "startedAt": r["started_at"], "lessonsDone": r["lessons_done"],
        "totalLessons": len(content.lessons_for(r["track"], r["level"])), "bestScores": json.loads(r["best_scores"]),
    } for r in rows]})


@app.get("/api/lessons")
async def lessons(uid: UserId, track: str | None = None, level: str | None = None):
    u = db.get("SELECT track, level FROM users WHERE id = ?", uid)
    track, level = track or u["track"], level or u["level"]
    if not content.is_track(track) or not content.is_level(level):
        raise AppError("Pick a course and a level first.")
    prog = db.get("SELECT best_scores FROM level_progress WHERE user_id = ? AND track = ? AND level = ?", uid, track, level)
    best = json.loads(prog["best_scores"]) if prog else {}
    out, unlocked = [], True
    for l in content.lessons_for(track, level):
        done = l["id"] in best
        out.append({"id": l["id"], "title": l["title"], "topic": l["topic"], "questions": len(l["questions"]),
                    "best": best.get(l["id"]), "done": done, "unlocked": unlocked})
        unlocked = done   # a lesson unlocks when the previous one has been completed once
    return reply({"track": track, "level": level, "lessons": out})


def _lesson(lesson_id: str) -> dict:
    l = content.get(lesson_id)
    if not l:
        raise AppError("Lesson not found.", 404)
    return l


@app.get("/api/lessons/{lesson_id}")
async def lesson(lesson_id: str, uid: UserId):
    # The text rarely changes, so the browser may keep it for an hour.
    return reply({"lesson": content.public_lesson(_lesson(lesson_id))}, headers={"cache-control": "private, max-age=3600"})


@app.post("/api/lessons/{lesson_id}/check")
async def check_answer(lesson_id: str, b: Check, uid: UserId):
    questions = _lesson(lesson_id)["questions"]
    if not 0 <= b.index < len(questions):
        raise AppError("Question not found.", 404)
    q = questions[b.index]
    return reply({"correct": content.is_correct(q, b.answer), "correctAnswer": content.correct_text(q), "explain": q["explain"]})


@app.post("/api/lessons/{lesson_id}/complete")
async def complete(lesson_id: str, b: Complete, uid: UserId):
    l = _lesson(lesson_id)
    if len(b.answers) != len(l["questions"]):
        raise AppError("Answer every question to finish the lesson.")
    graded = [{"answer": a[:200] if isinstance(a, str) else a, "correct": content.is_correct(q, a)} for q, a in zip(l["questions"], b.answers)]
    score = sum(g["correct"] for g in graded)
    key = (uid, l["track"], l["level"])

    with db.tx():
        today = T.local_date(db.get("SELECT timezone FROM users WHERE id = ?", uid)[0])
        # record the attempt first so the weekly goal counts it
        attempt = db.insert("lesson_attempts", user_id=uid, track=l["track"], level=l["level"], lesson_id=l["id"], score=score,
                            total=len(graded), answers_json=json.dumps(graded, ensure_ascii=False), local_date=today)
        r = streak.complete_task(uid, score)
        db.run("UPDATE lesson_attempts SET coins_earned = ?, xp_earned = ? WHERE id = ?", r["coins"], r["xp"], attempt)
        db.insert("level_progress", ignore=True, user_id=uid, track=l["track"], level=l["level"])
        best = json.loads(db.get("SELECT best_scores FROM level_progress WHERE user_id = ? AND track = ? AND level = ?", *key)[0])
        if score > best.get(l["id"], -1):
            best[l["id"]] = score
            db.run("UPDATE level_progress SET best_scores = ?, lessons_done = ? WHERE user_id = ? AND track = ? AND level = ?",
                   json.dumps(best), len(best), *key)
        friends.announce_completion(uid)
        status = streak.status(uid)
    return await saved({
        "score": score, "total": len(graded), "graded": graded, "attemptId": attempt, "coins": r["coins"], "xp": r["xp"],
        "comeback": r["comeback"], "streakIncreased": r["increased"], "tasksToday": r["tasks_today"], "status": status,
    })


# ---------- History: revisit earlier questions ----------
@app.get("/api/history")
async def history(uid: UserId):
    rows = db.all("""SELECT id, track, level, lesson_id, score, total, coins_earned, xp_earned, local_date, completed_at
        FROM lesson_attempts WHERE user_id = ? ORDER BY id DESC LIMIT 200""", uid)
    return reply({"attempts": [{**dict(r), "title": (content.get(r["lesson_id"]) or {}).get("title")} for r in rows]})


@app.get("/api/history/{attempt_id}")
async def attempt(attempt_id: int, uid: UserId):
    r = db.get("SELECT * FROM lesson_attempts WHERE id = ? AND user_id = ?", attempt_id, uid) if attempt_id < 2**63 else None
    if not r:
        raise AppError("Attempt not found.", 404)
    l = _lesson(r["lesson_id"])
    graded = json.loads(r["answers_json"])
    return reply({
        "attempt": {"id": r["id"], "track": r["track"], "level": r["level"], "score": r["score"], "total": r["total"],
                    "date": r["local_date"], "completedAt": r["completed_at"]},
        "lesson": {k: l[k] for k in ("id", "title", "topic", "notesBefore", "notesAfter")},
        "questions": [{
            **{k: q[k] for k in ("type", "prompt", "code", "options", "explain") if k in q},
            "correctAnswer": content.correct_text(q), "correctIndex": q["answer"] if q["type"] == "mc" else None,
            "yourAnswer": g.get("answer"), "correct": g.get("correct"),
        } for q, g in zip(l["questions"], graded)],
    })


# ---------- Streak ----------
class Repair(BaseModel):
    method: str = "paid"


@app.get("/api/streak")
async def get_streak(uid: UserId):
    return reply(streak.status(uid))


@app.post("/api/streak/repair")
async def repair(b: Repair, uid: UserId):
    if b.method != "paid":
        raise AppError("Free repair happens automatically when you finish 2 lessons today.")
    with db.tx():
        streak.paid_repair(uid)
        status = streak.status(uid)
    return await saved(status)


@app.post("/api/streak/comeback-seen")
async def comeback_seen(uid: UserId):
    db.run("UPDATE users SET comeback_shown = 1 WHERE id = ?", uid)
    return await saved({"ok": True})


# ---------- Settings ----------
class Settings(BaseModel):
    reminderTime: str | None = None
    timezone: str | None = None
    notificationsOn: bool | None = None
    displayName: str | None = None


@app.get("/api/settings")
async def get_settings(uid: UserId):
    return reply({"user": _public(_user(uid))})


@app.put("/api/settings")
async def put_settings(b: Settings, uid: UserId):
    u = _user(uid)
    change = {}
    if b.reminderTime is not None:
        if not re.fullmatch(r"([01][0-9]|2[0-3]):[0-5][0-9]", b.reminderTime):
            raise AppError("Reminder time must look like 20:00.")
        change["reminder_time"] = b.reminderTime
    if b.timezone is not None and b.timezone != u["timezone"]:
        if not T.is_valid_tz(b.timezone):
            raise AppError("Unknown timezone.")
        # Anti-cheat: hopping timezones could fake an extra day. Allow one change per 24h.
        if u["tz_changed_at"] and (clock.now() - datetime.fromisoformat(u["tz_changed_at"])).total_seconds() < 86400:
            raise AppError("You can change timezone once a day.", 429)
        change |= {"timezone": b.timezone, "tz_changed_at": clock.iso()}
    if b.notificationsOn is not None:
        change["notifications_on"] = int(b.notificationsOn)
    if b.displayName is not None:
        name = b.displayName.strip()[:40]
        if not name:
            raise AppError("Name cannot be empty.")
        change["display_name"] = name
    if change:
        db.run(f"UPDATE users SET {', '.join(f'{c} = ?' for c in change)} WHERE id = ?", *change.values(), uid)
    fresh = _user(uid)
    return await saved({"user": _public(fresh), "reminderSlots": reminders.slots_for(fresh["reminder_time"])})


# ---------- Notifications and push ----------
class Subscription(BaseModel):
    endpoint: str = ""
    expirationTime: float | None = None
    keys: dict[str, str] = {}


@app.get("/api/notifications")
async def notifications(uid: UserId):
    rows = [dict(r) for r in db.all("SELECT id, kind, title, body, read, created_at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 30", uid)]
    return reply({"notifications": rows, "unread": sum(not r["read"] for r in rows)})


@app.post("/api/notifications/read")
async def notifications_read(uid: UserId):
    db.run("UPDATE notifications SET read = 1 WHERE user_id = ? AND read = 0", uid)
    return await saved({"ok": True})


@app.get("/api/push/key")
async def push_key():
    return reply({"publicKey": notify.public_key()})


@app.post("/api/push/subscribe")
async def push_subscribe(b: Subscription, uid: UserId):
    if not b.endpoint.startswith("https://"):
        raise AppError("Invalid subscription.")
    with db.tx():
        db.run("DELETE FROM push_subscriptions WHERE endpoint = ?", b.endpoint)
        db.insert("push_subscriptions", user_id=uid, endpoint=b.endpoint, json=b.model_dump_json())
    return await saved({"ok": True})


# ---------- Friends and leaderboards ----------
class Invite(BaseModel):
    code: str = ""


@app.get("/api/friends")
async def get_friends(uid: UserId):
    return reply(friends.board(uid))


@app.post("/api/friends/accept")
async def accept(b: Invite, uid: UserId):
    r = friends.accept_invite(uid, b.code)
    return await saved({"created": r["created"], "friend": {"name": r["inviter"]["display_name"]}, "board": friends.board(uid)})


@app.get("/api/leaderboard")
async def public_leaderboard():
    return reply(friends.public_board())


@app.get("/api/leaderboards")
async def leaderboards(uid: UserId, board: str = "streak", scope: str = "global", track: str | None = None, level: str | None = None):
    """board=streak|longest|level|xp, scope=global|friends, and for `level`: track and level."""
    return reply(leaderboard.build(uid, board, scope, track, level))


@app.get("/api/profile")
async def profile(uid: UserId):
    u = _user(uid)
    badges = [dict(r) for r in db.all("SELECT badge, unlocked_at FROM badges WHERE user_id = ?", uid)]
    have = {b["badge"] for b in badges}
    return reply({
        "user": _public(u), "xp": u["xp"], "coins": u["coins"], "longestStreak": u["longest_streak"], "totalDays": u["total_days"],
        "badges": badges, "milestones": [{**m, "unlocked": m["id"] in have} for m in streak.MILESTONES],
        "lessons": db.get("SELECT COUNT(*) FROM lesson_attempts WHERE user_id = ?", uid)[0],
    })


# ---------- Dev tools (time travel for demos and testing) ----------
@app.get("/api/dev")
async def dev():
    return reply({"enabled": True, "now": clock.iso(), "offsetHours": clock.offset_hours()} if DEV_TOOLS else {"enabled": False})


if DEV_TOOLS:
    class Advance(BaseModel):
        hours: float = 24

    class Coins(BaseModel):
        coins: int = 100

    @app.post("/api/dev/advance")
    async def dev_advance(b: Advance):
        if not abs(b.hours) <= 24 * 400:
            raise AppError("Bad hours.")
        clock.advance(hours=b.hours)
        retention.sweep()
        reminders.tick()
        return reply({"now": clock.iso(), "offsetHours": clock.offset_hours()})

    @app.post("/api/dev/reset-clock")
    async def dev_reset():
        clock.reset()
        return reply({"now": clock.iso()})

    @app.post("/api/dev/coins")
    async def dev_coins(b: Coins, uid: UserId):
        db.run("UPDATE users SET coins = coins + ? WHERE id = ?", b.coins, uid)
        return reply({"ok": True})

    @app.post("/api/dev/remind")
    async def dev_remind(uid: UserId):
        return reply({"sent": reminders.tick()})


@app.api_route("/api/{path:path}", methods=["GET", "POST", "PUT", "DELETE", "PATCH"], include_in_schema=False)
async def not_found(path: str):
    raise AppError("Not found", 404)


# The same screens Netlify serves, so the app also works from this server alone.
app.mount("/", StaticFiles(directory=Path(__file__).parent.parent / "public", html=True))
