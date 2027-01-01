"""Leaderboards ranked by streaks and by progress in each course level.

  streak  - current streak (as it stands today, without touching anyone's account)
  longest - best streak ever
  level   - points in one course + level: sum of best lesson scores, then lessons finished
  xp      - total XP across every course and level

Each board can be global (everyone) or limited to you + your friends. It lists the first
20 students, and your own rank is always returned in `me`.

Ranking everyone is the most expensive thing the server does, so a global board is ranked
once and shared by all students for LEADERBOARD_CACHE_SECONDS. Your own row is never cached.
"""
import json
import os
import time
from bisect import bisect_left

from . import content
from . import timeutil as T
from .db import db
from .errors import AppError
from .friends import effective_streak, friends_of

BOARDS = ("streak", "longest", "level", "xp")
TOP = 20
_cache: dict[tuple, tuple[float, list]] = {}


def _cache_seconds() -> float:
    return float(os.environ.get("LEADERBOARD_CACHE_SECONDS", 30))


def _badge(user_id: int) -> str | None:
    ids = {r[0] for r in db.all("SELECT badge FROM badges WHERE user_id = ?", user_id)}
    return "🏆" if "hall_of_fame" in ids else "💎" if "diamond_club" in ids else "🔥" if "streak_society" in ids else None


_COLS = "u.id, u.display_name, u.username, u.timezone, u.current_streak, u.streak_through_date, u.freezes, u.longest_streak, u.xp"


def _entries(board: str, track: str, level: str, ids: list[int] | None) -> list[tuple]:
    """(-value, -tiebreak, sort name, id, name, username, streak, lessons done), best first."""
    where = "" if ids is None else f" AND u.id IN ({','.join('?' * len(ids))})"
    args = ids or []
    if board == "level":
        rows = db.all(f"SELECT {_COLS}, p.lessons_done, p.best_scores FROM level_progress p JOIN users u ON u.id = p.user_id WHERE p.track = ? AND p.level = ?{where}", track, level, *args)
    else:
        rows = db.all(f"SELECT {_COLS} FROM users u WHERE 1{where}", *args)
    today: dict[str, str] = {}   # the local date is the same for everyone in a timezone
    out = []
    for u in rows:
        tz = u["timezone"]
        if tz not in today:
            today[tz] = T.local_date(tz)
        streak = effective_streak(u, today[tz])
        done = 0
        if board == "streak":
            value, tiebreak = streak, u["longest_streak"]
        elif board == "longest":
            value, tiebreak = u["longest_streak"], streak
        elif board == "xp":
            value, tiebreak = u["xp"], streak
        else:
            value, tiebreak = sum(json.loads(u["best_scores"]).values()), u["lessons_done"]
            done = u["lessons_done"]
        out.append((-value, -tiebreak, u["display_name"].casefold(), u["id"], u["display_name"], u["username"], streak, done))
    out.sort()
    return out


def _ranked(board: str, track: str, level: str) -> list[tuple]:
    key = (board, track, level)
    hit = _cache.get(key)
    if hit and time.monotonic() < hit[0]:
        return hit[1]
    entries = _entries(board, track, level, None)
    if seconds := _cache_seconds():
        _cache[key] = (time.monotonic() + seconds, entries)
    return entries


def build(user_id: int, board: str = "streak", scope: str = "global", track: str | None = None, level: str | None = None) -> dict:
    if board not in BOARDS:
        raise AppError("Unknown leaderboard.")
    if scope not in ("global", "friends"):
        raise AppError("Unknown scope.")
    meta = {}
    if board == "level":
        me = db.get("SELECT track, level FROM users WHERE id = ?", user_id)
        track = track if content.is_track(track) else me["track"] or "python"
        level = level if content.is_level(level) else me["level"] or "beginner"
        lessons = content.lessons_for(track, level)
        meta = {"track": track, "level": level, "maxPoints": sum(len(l["questions"]) for l in lessons), "totalLessons": len(lessons)}
    else:
        track = level = ""

    everyone = _ranked(board, track, level) if scope == "global" else \
        _entries(board, track, level, [f["id"] for f in friends_of(user_id)])
    # Students with nothing yet are not listed, except you. Entries are sorted, so those come last.
    others = [e for e in everyone[:bisect_left(everyone, 0, key=lambda e: e[0])] if e[3] != user_id]
    mine = _entries(board, track, level, [user_id])   # always fresh; empty if you haven't started this level
    total = len(others) + len(mine)

    me = None
    rows = others[:TOP]
    if mine:
        # Equal scores share a rank (1, 2, 2, 4) and you are listed first among equals.
        at = bisect_left(others, mine[0][:2], key=lambda e: e[:2])
        me = {"rank": at + 1, "value": -mine[0][0], "inTop": at < TOP,
              "ahead": {"name": others[at - 1][4], "value": -others[at - 1][0]} if at else None}
        rows = (others[:at][:TOP] + mine + others[at:at + TOP])[:TOP]

    out, prev = [], None
    for i, e in enumerate(rows):
        rank = out[-1]["rank"] if prev == e[:2] else i + 1
        prev = e[:2]
        row = {"id": e[3], "name": e[4], "username": e[5], "me": e[3] == user_id, "streak": e[6], "badge": _badge(e[3]), "value": -e[0], "rank": rank}
        if board == "level":
            row.update(lessonsDone=e[7], totalLessons=meta["totalLessons"], maxPoints=meta["maxPoints"])
        out.append(row)
    return {"board": board, "scope": scope, **meta, "total": total, "rows": out, "me": me}
