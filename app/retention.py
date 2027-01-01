"""Data retention: a student who doesn't use the app for 180 days in a row is deleted for good.

14 days before that they get one notice with the date. Any login or signed-in request
cancels it. Nobody is deleted less than 14 days after their notice was created, so even if
the server was off for a year, students still get that time to come back.
All dates here are UTC calendar dates.
"""
import asyncio
import logging
import os

from . import clock
from . import timeutil as T
from .db import db
from .notify import notify

log = logging.getLogger("dualigosoft.retention")
WARN_DAYS = 14


def retention_days() -> int:
    """Whole number >= 30 from the environment; anything else falls back to 180."""
    raw = os.environ.get("RETENTION_DAYS", "")
    return int(raw) if raw.isascii() and raw.isdigit() and int(raw) >= 30 else 180


DAYS = retention_days()


def touch(user_id: int) -> bool:
    """Record that a student used the app today; cancels a pending deletion. Writes at most
    once a day. Returns False if the account doesn't exist."""
    u = db.get("SELECT last_active_date, deletion_warned_date FROM users WHERE id = ?", user_id)
    if not u:
        return False
    today = clock.utc_today()
    if u["last_active_date"] != today or u["deletion_warned_date"]:
        with db.tx():
            db.run("UPDATE users SET last_active_date = ?, deletion_warned_date = NULL WHERE id = ?", today, user_id)
            if u["deletion_warned_date"]:
                db.run("DELETE FROM notifications WHERE user_id = ? AND kind = 'account_deletion'", user_id)
    return True


def delete_user(user_id: int) -> None:
    """Permanently delete one student and everything that names them."""
    with db.tx():
        u = db.get("SELECT display_name FROM users WHERE id = ?", user_id)
        if not u:
            return
        # Notices in friends' inboxes that contain this student's name. Older "joined" notices
        # have no key, so match those by their text, in friends' inboxes only.
        name = u["display_name"].replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        db.run("DELETE FROM notifications WHERE kind = 'friend_finished' AND dedupe_key LIKE ?", f"friend:{user_id}:%")
        db.run("""DELETE FROM notifications WHERE kind = 'friend_joined' AND (dedupe_key = ? OR (dedupe_key IS NULL AND body LIKE ? ESCAPE '\\'
            AND user_id IN (SELECT user_a FROM friendships WHERE user_b = ? UNION SELECT user_b FROM friendships WHERE user_a = ?)))""",
               f"joined:{user_id}", f"{name} joined with your link.%", user_id, user_id)
        # Delete from each table explicitly: ON DELETE CASCADE may be off in the cloud copy.
        db.run("DELETE FROM friendships WHERE user_a = ? OR user_b = ?", user_id, user_id)
        for table in ("daily_log", "lesson_attempts", "level_progress", "badges", "notifications", "push_subscriptions"):
            db.run(f"DELETE FROM {table} WHERE user_id = ?", user_id)
        db.run("DELETE FROM users WHERE id = ?", user_id)
        # Remember the highest deleted id, so an old login token can never open a newer account.
        db.run("""INSERT INTO kv (k, v) VALUES ('last_deleted_user', ?)
            ON CONFLICT (k) DO UPDATE SET v = excluded.v WHERE CAST(excluded.v AS INTEGER) > CAST(kv.v AS INTEGER)""", str(user_id))


def sweep() -> dict:
    """Warn students who are close to the limit and delete those who passed it."""
    today = clock.utc_today()
    # Accounts from before this rule have no recorded date: start counting today.
    db.run("UPDATE users SET last_active_date = ? WHERE last_active_date IS NULL", today)
    result = {"warned": 0, "deleted": 0}
    for u in db.all("SELECT id, last_active_date, deletion_warned_date FROM users WHERE last_active_date < ?", T.add_days(today, WARN_DAYS - DAYS)):
        try:
            if not u["deletion_warned_date"]:
                date = max(T.add_days(u["last_active_date"], DAYS + 1), T.add_days(today, WARN_DAYS))
                with db.tx():
                    db.run("UPDATE users SET deletion_warned_date = ? WHERE id = ?", today, u["id"])
                    notify(u["id"], "account_deletion", "Your progress is waiting 👋",
                           f"We'd love to see you again! Log in before {date} to keep your account and progress. After that they are deleted.")
                result["warned"] += 1
            elif T.diff_days(u["last_active_date"], today) > DAYS and T.diff_days(u["deletion_warned_date"], today) >= WARN_DAYS:
                delete_user(u["id"])
                result["deleted"] += 1
        except Exception:
            log.exception("student %s failed, will retry", u["id"])
    if any(result.values()):
        log.info("%(warned)d warned, %(deleted)d deleted", result)
    return result


async def loop() -> None:
    """Sweep at startup (free hosts restart often) and then every hour."""
    while True:
        try:
            sweep()
        except Exception:
            log.exception("sweep failed")
        await asyncio.sleep(3600)
