"""The streak machine. Every rule about streaks, freezes, repair, coins, milestones
and comebacks lives here so it can be tested and reused by every route."""
import json

from . import timeutil as T
from .db import db
from .errors import AppError

COINS_PER_TASK = 10
XP_PER_CORRECT = 10
REPAIR_COST = 100
REPAIR_TASKS = 2
MAX_FREEZES = 3
WEEKLY_GOAL = 5     # lessons per ISO week to earn a bonus freeze
LAPSE_DAYS = 7      # inactive days before a student counts as "lapsed"
MILESTONES = [
    {"days": 7, "id": "streak_society", "name": "Streak Society", "reward": "Streak Society badge + fire profile frame", "emoji": "🔥"},
    {"days": 30, "id": "diamond_club", "name": "Diamond Club", "reward": "Diamond Club + crystal profile theme", "emoji": "💎"},
    {"days": 100, "id": "hall_of_fame", "name": "Hall of Fame", "reward": "Hall of Fame + public leaderboard spot", "emoji": "🏆"},
]

# Columns the streak machine may change.
_STATE = (
    "coins", "xp", "current_streak", "longest_streak", "total_days", "last_completed_date", "streak_through_date",
    "freezes", "freeze_week", "weekly_goal_week", "broken_streak", "broken_from_date", "broken_to_date",
    "repair_return_date", "comeback_date", "comeback_shown", "pending_events",
)


def _load(user_id: int) -> dict:
    row = db.get("SELECT * FROM users WHERE id = ?", user_id)
    if not row:
        raise AppError("User not found", 404)
    u = dict(row)
    u["_before"] = dict(row)
    u["_events"] = json.loads(row["pending_events"] or "[]")
    return u


def _save(u: dict) -> None:
    """Write only the columns that changed; nothing at all when none did."""
    u["pending_events"] = json.dumps(u["_events"]) if u["_events"] else "[]"
    changed = [c for c in _STATE if u[c] != u["_before"][c]]
    if changed:
        db.run(f"UPDATE users SET {', '.join(f'{c} = ?' for c in changed)} WHERE id = ?", *(u[c] for c in changed), u["id"])
        u["_before"].update({c: u[c] for c in changed})


def _emit(u: dict, type: str, **data) -> None:
    u["_events"].append({"type": type, **data})


def _log_row(user_id: int, date: str):
    return db.get("SELECT * FROM daily_log WHERE user_id = ? AND date = ?", user_id, date)


def _next_milestone(streak: int) -> dict | None:
    return next((m for m in MILESTONES if m["days"] > streak), None)


def _check_milestones(u: dict) -> None:
    for m in MILESTONES:
        if u["current_streak"] >= m["days"] and db.insert("badges", ignore=True, user_id=u["id"], badge=m["id"]) is not None:
            _emit(u, "milestone", milestone=m)


def _clear_repair(u: dict) -> None:
    u["broken_streak"] = 0
    u["broken_from_date"] = u["broken_to_date"] = u["repair_return_date"] = None


def _add_freeze_or_coins(u: dict, reason: str) -> None:
    if u["freezes"] < MAX_FREEZES:
        u["freezes"] += 1
        _emit(u, "freeze_earned", reason=reason, freezes=u["freezes"])
    else:
        u["coins"] += 50
        _emit(u, "coins_earned", reason=reason, coins=50)


def _reconcile(u: dict) -> dict:
    """Bring the streak up to date with the current local day.

    Grants the weekly freeze, applies freezes to missed days, breaks the streak when no
    freeze is left, ends old repair offers and detects lapsed students.
    Calling it again on the same day changes nothing further.
    """
    today = T.local_date(u["timezone"])
    yesterday = T.add_days(today, -1)

    # 1. One free freeze per ISO week (at most 3 stored).
    week = T.iso_week(today)
    if u["freeze_week"] != week:
        if u["freeze_week"] and u["freezes"] < MAX_FREEZES:
            u["freezes"] += 1
            _emit(u, "freeze_granted", freezes=u["freezes"])
        u["freeze_week"] = week

    # 2. The repair offer lasts for the local day the student came back on.
    if u["broken_streak"] > 0 and u["repair_return_date"] and u["repair_return_date"] < today:
        _clear_repair(u)

    # 3. Missed days: freeze all of them, or break the streak.
    if u["current_streak"] > 0 and u["streak_through_date"] and u["streak_through_date"] < yesterday:
        # Forgiving rule: freezes are only spent if they can cover EVERY missed day,
        # so a student who loses the streak anyway keeps their freezes.
        first = T.add_days(u["streak_through_date"], 1)
        missed = T.diff_days(first, yesterday) + 1
        if u["freezes"] >= missed:
            frozen = [T.add_days(first, i) for i in range(missed)]
            for d in frozen:
                db.insert("daily_log", ignore=True, user_id=u["id"], date=d, status="freeze", tasks=0)
            u["freezes"] -= missed
            u["streak_through_date"] = yesterday
            _emit(u, "freeze_used", dates=frozen, freezesLeft=u["freezes"])
        else:
            u["broken_streak"] = u["current_streak"]
            u["broken_from_date"], u["broken_to_date"] = first, yesterday
            u["repair_return_date"] = today
            u["current_streak"] = 0
            _emit(u, "streak_broken", lost=u["broken_streak"], missedDays=missed)

    # 4. Comeback: 7 or more inactive days means double coins and XP today.
    if u["last_completed_date"]:
        inactive = T.diff_days(u["last_completed_date"], today) - 1
        if inactive >= LAPSE_DAYS and u["comeback_date"] != today:
            u["comeback_date"] = today
            u["comeback_shown"] = 0
            _emit(u, "welcome_back", inactiveDays=inactive)
    return u


def _weekly_done(user_id: int, today: str) -> int:
    return db.get("SELECT COUNT(*) FROM lesson_attempts WHERE user_id = ? AND local_date >= ? AND local_date <= ?",
                  user_id, T.week_start(today), today)[0]


def complete_task(user_id: int, correct: int = 0) -> dict:
    """Record one finished lesson. Only the FIRST one of a local day can raise the streak."""
    u = _reconcile(_load(user_id))
    today = T.local_date(u["timezone"])
    comeback = u["comeback_date"] == today
    mult = 2 if comeback else 1
    coins, xp = COINS_PER_TASK * mult, correct * XP_PER_CORRECT * mult
    u["coins"] += coins
    u["xp"] += xp

    row = _log_row(user_id, today)
    increased = not row or row["status"] != "completed"
    if increased:
        if row:
            db.run("UPDATE daily_log SET status = 'completed', tasks = tasks + 1 WHERE user_id = ? AND date = ?", user_id, today)
        else:
            db.insert("daily_log", user_id=user_id, date=today, status="completed", tasks=1)
        before = u["current_streak"]
        continues = before > 0 and u["streak_through_date"] == T.add_days(today, -1)
        u["current_streak"] = before + 1 if continues else 1
        u["streak_through_date"] = u["last_completed_date"] = today
        u["total_days"] += 1
        u["longest_streak"] = max(u["longest_streak"], u["current_streak"])
        tasks_today = 1
        _emit(u, "streak_increased", **{"from": before, "to": u["current_streak"]})
        _check_milestones(u)
    else:
        db.run("UPDATE daily_log SET tasks = tasks + 1 WHERE user_id = ? AND date = ?", user_id, today)
        tasks_today = row["tasks"] + 1

    # Free repair: 2 lessons on the day the student returns win the old streak back.
    if u["broken_streak"] > 0 and u["repair_return_date"] == today and tasks_today >= REPAIR_TASKS:
        _apply_repair(u, today, "free")

    # Weekly goal: a bonus freeze, or coins when the freeze bank is full.
    week = T.iso_week(today)
    if u["weekly_goal_week"] != week and _weekly_done(user_id, today) >= WEEKLY_GOAL:
        u["weekly_goal_week"] = week
        _add_freeze_or_coins(u, "weekly_goal")
    _save(u)
    return {"coins": coins, "xp": xp, "increased": increased, "comeback": comeback, "tasks_today": tasks_today}


def _apply_repair(u: dict, today: str, method: str) -> None:
    for i in range(T.diff_days(u["broken_from_date"], u["broken_to_date"]) + 1):
        db.insert("daily_log", ignore=True, user_id=u["id"], date=T.add_days(u["broken_from_date"], i), status="repaired", tasks=0)
    row = _log_row(u["id"], today)
    done_today = bool(row) and row["status"] == "completed"
    # A fresh streak started today was already counted in total_days.
    restored = u["broken_streak"] + (1 if done_today else 0)
    u["current_streak"] = restored
    u["streak_through_date"] = today if done_today else u["broken_to_date"]
    u["longest_streak"] = max(u["longest_streak"], restored)
    _clear_repair(u)
    _emit(u, "streak_restored", streak=restored, method=method)
    _check_milestones(u)


def paid_repair(user_id: int) -> None:
    """Spend coins to restore the streak at once."""
    u = _reconcile(_load(user_id))
    today = T.local_date(u["timezone"])
    if not (u["broken_streak"] > 0 and u["repair_return_date"] == today):
        raise AppError("There is no streak to repair right now.")
    if u["coins"] < REPAIR_COST:
        raise AppError(f"You need {REPAIR_COST} coins. Finish lessons to earn {COINS_PER_TASK} each!")
    u["coins"] -= REPAIR_COST
    _apply_repair(u, today, "paid")
    _save(u)


def grant_freeze(user_id: int, reason: str) -> None:
    """Give a freeze (for example for inviting a friend)."""
    u = _load(user_id)
    _add_freeze_or_coins(u, reason)
    _save(u)


def _calendar(u: dict, today: str, days: int = 30) -> list[dict]:
    """Last `days` local days: completed / freeze / repaired / missed / today / none."""
    start = T.add_days(today, -(days - 1))
    rows = {r["date"]: r for r in db.all("SELECT date, status, tasks FROM daily_log WHERE user_id = ? AND date >= ?", u["id"], start)}
    joined = u["created_local_date"] or today
    out = []
    for i in range(days):
        date = T.add_days(start, i)
        r = rows.get(date)
        status = r["status"] if r else "today" if date == today else "none" if date < joined else "missed"
        out.append({"date": date, "status": status, "tasks": r["tasks"] if r else 0})
    return out


def status(user_id: int) -> dict:
    """Everything the browser needs to draw the streak. Hands out one-shot events once."""
    with db.tx():
        u = _reconcile(_load(user_id))
        events, u["_events"] = u["_events"], []
        _save(u)
    today = T.local_date(u["timezone"])
    row = _log_row(user_id, today)
    done_today = bool(row) and row["status"] == "completed"
    tasks_today = row["tasks"] if row else 0
    streak, lost = u["current_streak"], u["broken_streak"]
    nxt = _next_milestone(streak)
    prev_days = max((m["days"] for m in MILESTONES if m["days"] <= streak), default=0)
    badges = {r["badge"] for r in db.all("SELECT badge FROM badges WHERE user_id = ?", user_id)}
    comeback_next = _next_milestone(lost or streak)
    ms_left = T.ms_until_local_midnight(u["timezone"])
    at_risk = streak > 0 and not done_today
    return {
        "today": today, "timezone": u["timezone"],
        "streak": streak, "longestStreak": u["longest_streak"], "totalDays": u["total_days"],
        "lastCompletedDate": u["last_completed_date"],
        "freezes": u["freezes"], "maxFreezes": MAX_FREEZES, "coins": u["coins"], "xp": u["xp"],
        "doneToday": done_today, "tasksToday": tasks_today, "msUntilMidnight": ms_left,
        # At risk = has a streak, not done today. "protected" when a freeze would save it.
        "atRisk": at_risk,
        "riskLevel": "safe" if not at_risk else "protected" if u["freezes"] > 0 else "urgent" if ms_left < 4 * 3600_000 else "at_risk",
        "repair": {
            "available": lost > 0 and u["repair_return_date"] == today, "lostStreak": lost, "tasksToday": tasks_today,
            "tasksNeeded": REPAIR_TASKS, "cost": REPAIR_COST, "canAfford": u["coins"] >= REPAIR_COST,
        },
        "comeback": {
            "active": u["comeback_date"] == today, "shown": bool(u["comeback_shown"]), "waitingStreak": lost,
            "nextMilestone": comeback_next, "daysAway": comeback_next["days"] - (lost or streak) if comeback_next else 0,
        },
        "milestones": [{**m, "unlocked": m["id"] in badges} for m in MILESTONES],
        "nextMilestone": {
            **nxt, "daysAway": nxt["days"] - streak, "progress": (streak - prev_days) / (nxt["days"] - prev_days),
        } if nxt else None,
        "weeklyGoal": {"done": _weekly_done(user_id, today), "target": WEEKLY_GOAL, "claimed": u["weekly_goal_week"] == T.iso_week(today)},
        "reminderTime": u["reminder_time"],
        "calendar": _calendar(u, today),
        "events": events,
        "rules": {"coinsPerTask": COINS_PER_TASK, "repairCost": REPAIR_COST, "repairTasks": REPAIR_TASKS},
    }
