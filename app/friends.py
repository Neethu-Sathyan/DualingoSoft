"""Friendships, friend streaks and the public Hall of Fame."""
from . import streak
from . import timeutil as T
from .db import db
from .errors import AppError
from .notify import notify


def friends_of(user_id: int) -> list:
    return db.all("""SELECT u.* FROM friendships f JOIN users u
        ON u.id = CASE WHEN f.user_a = ?1 THEN f.user_b ELSE f.user_a END
        WHERE f.user_a = ?1 OR f.user_b = ?1""", user_id)


def accept_invite(user_id: int, code) -> dict:
    """Make two students friends from an invite code. The inviter earns a freeze."""
    inviter = db.get("SELECT * FROM users WHERE invite_code = ?", str(code or "").strip().upper())
    if not inviter:
        raise AppError("That invite link is not valid.", 404)
    if inviter["id"] == user_id:
        raise AppError("That's your own invite link!")
    a, b = sorted((user_id, inviter["id"]))
    with db.tx():
        if db.insert("friendships", ignore=True, user_a=a, user_b=b) is None:
            return {"inviter": inviter, "created": False}
        streak.grant_freeze(inviter["id"], "invite")
        name = db.get("SELECT display_name FROM users WHERE id = ?", user_id)[0]
        notify(inviter["id"], "friend_joined", "New Friend Streak! 🤝", f"{name} joined with your link. You earned a Streak Freeze!",
               dedupe=f"joined:{user_id}", url="/#/friends")
    return {"inviter": inviter, "created": True}


def _done_dates(user_id: int) -> set[str]:
    return {r[0] for r in db.all("SELECT date FROM daily_log WHERE user_id = ? AND status IN ('completed', 'repaired')", user_id)}


def _friend_streak(mine: set[str], theirs: set[str], today: str) -> int:
    """Days in a row (ending today, or yesterday if not both done yet) when BOTH finished a lesson."""
    both = mine & theirs
    d = today if today in both else T.add_days(today, -1)
    n = 0
    while d in both:
        n += 1
        d = T.add_days(d, -1)
    return n


def effective_streak(u, today: str | None = None) -> int:
    """A student's streak as it stands right now, without changing their account."""
    if not u["current_streak"] or not u["streak_through_date"]:
        return 0
    missed = T.diff_days(u["streak_through_date"], today or T.local_date(u["timezone"])) - 1
    return u["current_streak"] if missed <= 0 or u["freezes"] >= missed else 0


def _done_today(u) -> bool:
    return db.get("SELECT 1 FROM daily_log WHERE user_id = ? AND date = ? AND status = 'completed'", u["id"], T.local_date(u["timezone"])) is not None


def board(user_id: int) -> dict:
    me = db.get("SELECT * FROM users WHERE id = ?", user_id)
    today = T.local_date(me["timezone"])
    mine = _done_dates(user_id)
    friends = [{
        "id": f["id"], "name": f["display_name"], "username": f["username"], "streak": effective_streak(f), "xp": f["xp"],
        "doneToday": _done_today(f), "friendStreak": _friend_streak(mine, _done_dates(f["id"]), today),
    } for f in friends_of(user_id)]
    my_row = {"id": me["id"], "name": me["display_name"], "username": me["username"], "streak": me["current_streak"],
              "xp": me["xp"], "doneToday": _done_today(me), "me": True}
    return {
        "inviteCode": me["invite_code"], "friends": friends,
        "leaderboard": sorted([my_row, *friends], key=lambda x: (-x["streak"], -x["xp"])),
        "nudges": [] if my_row["doneToday"] else
                  [{"friendId": f["id"], "name": f["name"], "friendStreak": f["friendStreak"]} for f in friends if f["doneToday"]],
    }


def announce_completion(user_id: int) -> None:
    """Tell friends who haven't finished today that this student just did."""
    friends = friends_of(user_id)
    if not friends:
        return
    name = db.get("SELECT display_name FROM users WHERE id = ?", user_id)[0]
    for f in friends:
        if not _done_today(f):
            notify(f["id"], "friend_finished", f"{name} just finished! 🎉", "Your Friend Streak is waiting. Do a quick lesson together!",
                   dedupe=f"friend:{user_id}:{T.local_date(f['timezone'])}", url="/#/learn")


def public_board() -> dict:
    """Hall of Fame (students who reached 100 days) and the best current streaks."""
    hall = db.all("""SELECT u.display_name name, u.longest_streak longest, u.current_streak streak
        FROM badges b JOIN users u ON u.id = b.user_id WHERE b.badge = 'hall_of_fame' ORDER BY u.longest_streak DESC LIMIT 50""")
    top = [{"name": u["display_name"], "streak": effective_streak(u)}
           for u in db.all("SELECT * FROM users WHERE current_streak > 0 ORDER BY current_streak DESC LIMIT 100")]
    return {"hallOfFame": [dict(r) for r in hall], "top": [u for u in top if u["streak"] > 0][:20]}
