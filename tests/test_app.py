import time

import jwt
import pytest
from conftest import Api, day, set_local_time, start_at, user

from app import auth, clock, notify, reminders
from app.db import db


def has(events, type, **fields):
    return any(e["type"] == type and all(e.get(k) == v for k, v in fields.items()) for e in events)


# ---------- login ----------
def test_register_login_and_token_required(api):
    alice = api.register("alice")
    assert api.call("GET", "/api/streak")[0] == 401
    assert Api(api.http, "garbage").call("GET", "/api/streak")[0] == 401
    for name in ("alice", "ALICE", "alice@x.io"):
        assert api.post("/api/auth/login", {"login": name, "password": "secret1"})["token"]
    assert api.call("POST", "/api/auth/login", {"login": "alice", "password": "nope"})[0] == 401
    assert api.call("POST", "/api/auth/register", {"username": "Alice", "email": "a2@x.io", "password": "secret1"})[0] == 409
    assert alice.get("/api/me")["user"]["username"] == "alice"


def test_token_is_a_signed_jws(api):
    token = api.register("amy").token
    assert jwt.get_unverified_header(token)["alg"] == "HS256"
    claims = jwt.decode(token, options={"verify_signature": False})
    forged = [
        jwt.encode(claims, "wrong secret that is long enough to use", "HS256"),
        jwt.encode(claims, None, "none"),
        jwt.encode({**claims, "exp": 1}, auth._secret, "HS256"),
        jwt.encode({"sub": claims["sub"]}, auth._secret, "HS256"),   # never expires
    ]
    for t in forged:
        code, body = Api(api.http, t).call("GET", "/api/me")
        assert (code, body["error"]) == (401, "Your session expired. Please log in again.")


@pytest.mark.parametrize("change", [{"username": "a!"}, {"email": "x"}, {"password": "123"}, {"password": 123456}, {"username": "abc\n"}])
def test_bad_signup_is_refused(api, change):
    code, body = api.call("POST", "/api/auth/register", {"username": "okname", "email": "a@x.io", "password": "secret1", **change})
    assert code == 400 and body["error"]


def test_bad_requests_get_a_plain_error(api):
    t = api.register("amy")
    assert t.call("GET", "/api/nope") == (404, {"error": "Not found"})
    assert t.call("POST", "/api/lessons/py-b1/complete", {"answers": [1]})[0] == 400
    assert t.call("POST", "/api/lessons/nope/complete", {"answers": [1]})[0] == 404
    assert t.call("GET", "/api/history/99999999999999999999")[0] == 404
    assert t.call("POST", "/api/lessons/py-b1/check", {"answer": "x" * 200_000})[0] == 413
    r = api.http.post("/api/auth/login", content="{", headers={"content-type": "application/json"})
    assert r.status_code == 400 and r.json()["error"]


def test_other_address_may_call_the_server(api):
    """The screens are on Netlify, the server is not."""
    r = api.http.options("/api/streak", headers={"origin": "https://x.netlify.app", "access-control-request-method": "GET",
                                                 "access-control-request-headers": "authorization"})
    assert r.status_code == 200 and "authorization" in r.headers["access-control-allow-headers"].lower()
    r = api.http.get("/api/streak", headers={"origin": "https://x.netlify.app"})
    assert r.status_code == 401 and r.headers["access-control-allow-origin"] == "*"
    assert api.http.head("/api/health").status_code == 200


# ---------- lessons ----------
def test_answers_are_hidden_and_the_server_grades(api):
    t = api.register("grader")
    l = t.get("/api/lessons/py-b1")["lesson"]
    assert all("answer" not in q and "explain" not in q for q in l["questions"])
    assert l["notesBefore"] and l["notesAfter"]
    assert t.post("/api/lessons/py-b1/check", {"index": 1, "answer": "  PRINT "})["correct"]
    assert [x["unlocked"] for x in t.get("/api/lessons")["lessons"]] == [True, False, False]
    r = t.lesson()
    assert (r["score"], r["coins"], r["xp"]) == (5, 10, 50)
    assert [x["unlocked"] for x in t.get("/api/lessons")["lessons"]] == [True, True, False]
    attempts = t.get("/api/history")["attempts"]
    assert len(attempts) == 1
    d = t.get(f"/api/history/{attempts[0]['id']}")
    assert len(d["questions"]) == 5 and d["questions"][0]["correctAnswer"] == "Hi!" and d["questions"][0]["correct"]
    assert api.register("nosy").call("GET", f"/api/history/{attempts[0]['id']}")[0] == 404
    t.lesson(answers=[None, "print", 2, 1, 2])
    assert t.get("/api/progress")["levels"][0]["bestScores"] == {"py-b1": 5}, "best score is kept"


# ---------- streaks ----------
def test_streak_goes_up_once_per_local_day(api):
    t = api.register("bob", "Asia/Kolkata")
    set_local_time("Asia/Kolkata", 10)
    assert t.lesson()["status"]["streak"] == 1
    s = t.lesson()["status"]
    assert (s["streak"], s["coins"], s["tasksToday"]) == (1, 20, 2)
    day()
    s = t.lesson()["status"]
    assert (s["streak"], s["longestStreak"], s["totalDays"]) == (2, 2, 2)


def test_day_changes_at_local_midnight_not_utc(api):
    tz = "America/Los_Angeles"
    t = api.register("tzuser", tz)
    set_local_time(tz, 23, 50)
    assert t.lesson()["status"]["streak"] == 1
    clock.advance(minutes=20)
    assert t.lesson()["status"]["streak"] == 2
    clock.advance(hours=1)
    assert t.lesson()["status"]["streak"] == 2


def test_freeze_covers_a_missed_day_and_is_capped(api):
    t = api.register("carol")
    t.lesson()
    day(2)
    s = t.status()
    assert s["streak"] == 1 and has(s["events"], "freeze_used")
    assert any(c["status"] == "freeze" for c in s["calendar"])
    assert t.status()["events"] == [], "events are delivered once"
    t.lesson()
    assert t.status()["streak"] == 2
    for _ in range(5):
        day(7)
        t.status()
    assert t.status()["freezes"] == 3


def test_broken_streak_is_repaired_with_2_lessons(api):
    t = api.register("dave")
    for _ in range(3):
        t.lesson()
        day()
    db.run("UPDATE users SET freezes = 0 WHERE username = 'dave'")
    day()
    s = t.status()
    assert s["streak"] == 0 and s["repair"]["available"] and s["repair"]["lostStreak"] == 3
    s = t.lesson()["status"]
    assert s["streak"] == 1 and s["repair"]["available"]
    s = t.lesson("py-b2")["status"]
    assert s["streak"] == 4 and not s["repair"]["available"]
    assert has(s["events"], "streak_restored", method="free")


def test_paid_repair_costs_coins_and_ends_at_midnight(api):
    t = api.register("erin")
    for _ in range(2):
        t.lesson()
        day()
    db.run("UPDATE users SET freezes = 0 WHERE username = 'erin'")
    day()
    assert t.status()["repair"]["available"]
    assert t.call("POST", "/api/streak/repair", {"method": "paid"})[0] == 400, "only 20 coins"
    db.run("UPDATE users SET coins = 150 WHERE username = 'erin'")
    s = t.post("/api/streak/repair", {"method": "paid"})
    assert (s["streak"], s["coins"]) == (2, 50)
    assert t.lesson()["status"]["streak"] == 3

    start_at()   # stay within one week: Monday brings a free freeze
    f = api.register("frank")
    f.lesson()
    day()
    db.run("UPDATE users SET freezes = 0 WHERE username = 'frank'")
    day()
    assert f.status()["repair"]["available"]
    day()
    assert not f.status()["repair"]["available"]


def test_milestone_unlocks_once(api):
    t = api.register("gina")
    for i in range(7):
        s = t.lesson()["status"]
        if i == 4:
            assert s["nextMilestone"]["daysAway"] == 2
        day()
    assert any(e["type"] == "milestone" and e["milestone"]["id"] == "streak_society" for e in s["events"])
    assert s["milestones"][0]["unlocked"] and s["nextMilestone"]["id"] == "diamond_club"
    assert not has(t.lesson()["status"]["events"], "milestone")


def test_weekly_goal_earns_a_freeze(api):
    t = api.register("hank")
    db.run("UPDATE users SET freezes = 0")
    for _ in range(5):
        s = t.lesson()["status"]
    assert has(s["events"], "freeze_earned", reason="weekly_goal")
    assert s["freezes"] == 1 and s["weeklyGoal"]["claimed"]


def test_comeback_doubles_rewards(api):
    t = api.register("ivy")
    for _ in range(5):
        t.lesson()
        day()
    day(9)
    s = t.status()
    assert has(s["events"], "welcome_back") and s["comeback"]["active"]
    assert (s["comeback"]["waitingStreak"], s["comeback"]["daysAway"]) == (5, 2)
    assert s["freezes"] == 3, "freezes are not wasted on a gap they can't cover"
    r = t.lesson()
    assert r["coins"] == 20 and r["comeback"]


def test_calendar(api):
    t = api.register("mia")
    t.lesson()
    c = t.status()["calendar"]
    assert len(c) == 30 and c[-1]["status"] == "completed" and c[-2]["status"] == "none"


# ---------- friends, reminders, settings ----------
def test_friends(api):
    a = api.register("jay")
    code = a.get("/api/friends")["inviteCode"]
    db.run("UPDATE users SET freezes = 0")
    b = api.register("kim", invite=code)
    assert len(a.get("/api/friends")["friends"]) == 1
    assert a.status()["freezes"] == 1
    assert b.post("/api/friends/accept", {"code": code.lower()})["created"] is False
    assert a.call("POST", "/api/friends/accept", {"code": code})[0] == 400
    b.lesson()
    assert len(a.get("/api/friends")["nudges"]) == 1
    assert "friend_finished" in [n["kind"] for n in a.get("/api/notifications")["notifications"]]
    a.lesson()
    f = a.get("/api/friends")
    assert f["friends"][0]["friendStreak"] == 1 and not f["nudges"]


def test_reminders(api):
    tz = "Europe/London"
    t = api.register("leo", tz)
    t.lesson()
    day()

    def slot():
        n = reminders.due_nudge(user("leo"))
        return n and n["slot"]

    set_local_time(tz, 9, 5)
    assert slot() == "morning"
    set_local_time(tz, 20, 1)
    assert slot() == "evening"
    assert "1-day streak ends in 4 hours" in reminders.due_nudge(user("leo"))["body"]
    assert (reminders.tick(), reminders.tick()) == (1, 0), "sent once"
    set_local_time(tz, 23, 35)
    assert slot() == "urgent"
    set_local_time(tz, 14)
    assert slot() is None
    assert t.call("PUT", "/api/settings", {"reminderTime": "18:30"})[0] == 200
    set_local_time(tz, 18, 31)
    assert slot() == "evening"
    t.lesson()
    assert slot() is None


def test_settings(api):
    t = api.register("sue", "UTC")
    assert t.call("PUT", "/api/settings", {"reminderTime": "25:00"})[0] == 400
    assert t.call("PUT", "/api/settings", {"timezone": "Mars/Base"})[0] == 400
    code, r = t.call("PUT", "/api/settings", {"timezone": "Asia/Kolkata", "displayName": " Sue ", "notificationsOn": False})
    assert (r["user"]["timezone"], r["user"]["displayName"], r["user"]["notificationsOn"]) == ("Asia/Kolkata", "Sue", False)
    assert t.call("PUT", "/api/settings", {"timezone": "UTC"})[0] == 429


def test_push_is_signed_and_removed_when_the_browser_unsubscribes(api, monkeypatch):
    import pywebpush
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
    sent = []

    class Gone:
        status_code, text, reason, headers = 410, "gone", "Gone", {}

    monkeypatch.setattr(pywebpush.requests, "post", lambda url, **kw: sent.append((url, kw)) or Gone())
    browser = ec.generate_private_key(ec.SECP256R1()).public_key().public_bytes(Encoding.X962, PublicFormat.UncompressedPoint)
    a = api.register("amy")
    a.post("/api/push/subscribe", {"endpoint": "https://push.example/1", "keys": {"p256dh": notify._b64(browser), "auth": notify._b64(b"0" * 16)}})
    b = api.register("ben", invite=a.get("/api/friends")["inviteCode"])
    for _ in range(100):
        if not db.get("SELECT 1 FROM push_subscriptions"):
            break
        time.sleep(0.05)
        b.get("/api/me")
    url, kw = sent[0]
    assert url == "https://push.example/1" and len(kw["data"]) > 50
    header = {k.lower(): v for k, v in kw["headers"].items()}["authorization"]
    assert a.get("/api/push/key")["publicKey"] in header
    assert not db.get("SELECT 1 FROM push_subscriptions")


# ---------- leaderboards ----------
def test_leaderboards(api):
    amy = api.register("amy")
    ben = api.register("ben", invite=amy.get("/api/friends")["inviteCode"])
    cal = api.register("cal")
    amy.lesson()
    day()
    amy.lesson()
    ben.lesson(answers=[0, "print", 0, 0, 0])
    ben.lesson("py-b2", [1, 0, "**", 1, 1])
    cal.post("/api/me/level", {"track": "cpp", "level": "beginner"})
    cal.lesson("cpp-b1", [1, "iostream", 2, "<<", 1])

    def board(t, q):
        r = t.get(f"/api/leaderboards?{q}")
        return r, {x["username"]: x for x in r["rows"]}

    r, rows = board(amy, "board=streak")
    assert rows["amy"]["value"] == 2 and rows["amy"]["rank"] == r["me"]["rank"] == 1 < rows["ben"]["rank"]
    r, rows = board(amy, "board=level&track=python&level=beginner")
    assert r["maxPoints"] == 15
    assert (rows["ben"]["value"], rows["ben"]["lessonsDone"], rows["ben"]["rank"]) == (7, 2, 1)
    assert (rows["amy"]["value"], rows["amy"]["rank"]) == (5, 2)
    assert "cal" not in rows
    assert board(cal, "board=level")[1]["cal"]["value"] == 5
    assert set(board(amy, "board=streak&scope=friends")[1]) == {"amy", "ben"}
    assert board(amy, "board=longest")[1]["amy"]["value"] == 2
    assert amy.call("GET", "/api/leaderboards?board=nope")[0] == 400
    assert api.call("GET", "/api/leaderboards")[0] == 401


@pytest.mark.parametrize("cached", ["0", "60"])
def test_top_20_plus_your_own_rank(api, monkeypatch, cached):
    monkeypatch.setenv("LEADERBOARD_CACHE_SECONDS", cached)
    t = api.register("myself")
    for i in range(1, 25):   # 24 students with 1024 ... 1001 XP
        db.insert("users", username=f"top_{i}", email=f"{i}@x.io", password_hash="x", display_name=f"Top {i}", xp=1000 + i, invite_code=f"T{i}")

    def board(xp):
        db.run("UPDATE users SET xp = ? WHERE username = 'myself'", xp)
        return t.get("/api/leaderboards?board=xp")

    r = board(1000)
    assert len(r["rows"]) == 20 and r["rows"][-1]["rank"] == 20 and not any(x["me"] for x in r["rows"])
    assert r["total"] == 25
    assert r["me"] == {"rank": 25, "value": 1000, "inTop": False, "ahead": {"name": "Top 1", "value": 1001}}
    r = board(1005)   # tied with #20: same rank, and you are listed first
    assert len(r["rows"]) == 20 and r["rows"][-1]["me"]
    assert r["me"]["rank"] == 20 and r["me"]["inTop"] and r["me"]["ahead"]["name"] == "Top 6"
    r = board(1010)
    assert [(x["rank"], x["username"]) for x in r["rows"]][14:17] == [(15, "myself"), (15, "top_10"), (17, "top_9")]
    r = board(2000)
    assert r["rows"][0]["me"] and r["me"] == {"rank": 1, "value": 2000, "inTop": True, "ahead": None}
    r = board(0)
    assert r["me"]["rank"] == 25
