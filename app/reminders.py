"""Smart reminders: 3 escalating nudges per local day while the daily lesson is not done.

  a) morning (value)   b) reminder time (loss)   c) last 30 minutes (urgency)
"""
import asyncio
import logging
from datetime import datetime

from . import timeutil as T
from .db import db
from .notify import notify

log = logging.getLogger("dualigosoft.reminders")
WINDOW = 60   # minutes after a slot during which it may still fire


def slots_for(reminder_time: str) -> dict:
    rem = T.hhmm_to_minutes(reminder_time)
    urgent = 23 * 60 + 30
    return {"morning": min(9 * 60, max(0, rem - 3 * 60)), "evening": min(rem, urgent - 1), "urgent": urgent}


def due_nudge(u, moment: datetime | None = None) -> dict | None:
    """Which nudge (if any) is due for this student right now."""
    local = T.local_now(u["timezone"], moment)
    mins = local.hour * 60 + local.minute
    slots = slots_for(u["reminder_time"])
    in_slot = {name for name, start in slots.items() if start <= mins < start + WINDOW}
    if not in_slot:
        return None
    today = local.date().isoformat()
    if db.get("SELECT 1 FROM daily_log WHERE user_id = ? AND date = ? AND status = 'completed'", u["id"], today):
        return None
    alive = u["streak_through_date"] and u["streak_through_date"] >= T.add_days(today, -1)
    streak = u["current_streak"] if alive else 0
    course = "C++" if u["track"] == "cpp" else "Python"

    def nudge(slot, kind, title, body):
        return {"slot": slot, "today": today, "kind": kind, "title": title, "body": body}

    if "urgent" in in_slot and streak > 0:
        return nudge("urgent", "reminder_urgent", f"🔥 {streak}-day streak", "1 tap to save your streak! Just one quick lesson.")
    if "evening" in in_slot:
        if streak > 0:
            hours = max(1, int((24 * 60 - mins) / 60 + 0.5))
            return nudge("evening", "reminder_loss", "Your streak needs you",
                         f"Your {streak}-day streak ends in {hours} hour{'' if hours == 1 else 's'}. Keep it glowing!")
        return nudge("evening", "reminder_loss", "Start a streak tonight", f"A {course} lesson takes 2 mins. Day 1 starts now!")
    if "morning" in in_slot:
        return nudge("morning", "reminder_value", "Good morning, coder ☀️", f"Your daily {course} lesson is ready, takes 2 mins.")
    return None


def _candidates() -> list[int]:
    return [r[0] for r in db.all("SELECT id FROM users WHERE notifications_on = 1")]


def _remind(ids: list[int]) -> int:
    sent = 0
    for u in db.all(f"SELECT * FROM users WHERE id IN ({','.join('?' * len(ids))})", *ids):
        n = due_nudge(u)
        if n and notify(u["id"], n["kind"], n["title"], n["body"], dedupe=f"{n['slot']}:{n['today']}", url="/#/learn"):
            sent += 1
    return sent


def tick() -> int:
    ids = _candidates()
    return sum(_remind(ids[i:i + 100]) for i in range(0, len(ids), 100))


async def loop() -> None:
    """Every minute, in small portions so students' requests are answered in between."""
    while True:
        await asyncio.sleep(60)
        try:
            ids = _candidates()
            for i in range(0, len(ids), 100):
                _remind(ids[i:i + 100])
                await asyncio.sleep(0.05)
        except Exception:
            log.exception("reminder tick failed")
