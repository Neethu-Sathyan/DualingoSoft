from conftest import Api, day, user

from app import clock, retention
from app.db import db


def swept(warned=0, deleted=0):
    assert retention.sweep() == {"warned": warned, "deleted": deleted}


def test_old_accounts_start_counting_at_the_first_sweep(api):
    db.insert("users", username="veteran", email="v@x.io", password_hash="x", display_name="Vet", invite_code="VET")
    swept()
    day(166)
    swept()
    day()
    swept(warned=1)
    swept()
    notice = db.get("SELECT body FROM notifications WHERE kind = 'account_deletion'")[0]
    day(13)
    swept()   # day 180 is still kept
    assert user("veteran")
    day()
    assert clock.utc_today() in notice
    swept(deleted=1)
    assert not user("veteran")


def test_any_use_restarts_the_180_days(api):
    t = api.register("sam")
    for come_back in (lambda: api.post("/api/auth/login", {"login": "sam", "password": "secret1"}), lambda: t.get("/api/me")):
        day(167)
        swept(warned=1)
        day(13)
        swept()
        come_back()
        assert user("sam")["deletion_warned_date"] is None
        assert not db.get("SELECT 1 FROM notifications WHERE kind = 'account_deletion'")
        day(166)
        swept()
        t.get("/api/me")


def test_warning_period_after_a_long_outage(api):
    api.register("outage")
    day(1000)
    swept(warned=1)
    day(13)
    swept()
    day()
    swept(deleted=1)


def test_deletion_removes_everything_and_leaves_friends_intact(api):
    amy = api.register("amy")
    code = amy.get("/api/friends")["inviteCode"]
    gone = api.register("gone", invite=code)
    api.register("other", invite=code)
    gone.lesson()
    amy.lesson()
    gone.post("/api/push/subscribe", {"endpoint": "https://push.invalid/1"})
    uid = user("gone")["id"]
    db.insert("badges", user_id=uid, badge="hall_of_fame")
    db.run("UPDATE notifications SET dedupe_key = NULL WHERE dedupe_key = ?", f"joined:{uid}")   # from before those had a key

    def inbox():
        return [n["title"] + n["body"] for n in amy.get("/api/notifications")["notifications"]]

    assert sum("Name_gone" in s for s in inbox()) == 2
    before = {k: user("amy")[k] for k in ("current_streak", "longest_streak", "coins", "xp", "freezes")}
    db.con.execute("PRAGMA foreign_keys = OFF")   # the cloud copy may not have it on
    retention.delete_user(uid)

    assert not user("gone")
    tables = db.all("""SELECT m.name t, p.name c FROM sqlite_master m, pragma_table_info(m.name) p
        WHERE m.type = 'table' AND p.name IN ('user_id', 'user_a', 'user_b')""")
    assert len(tables) == 8
    for t, c in tables:
        assert not db.get(f"SELECT 1 FROM {t} WHERE {c} = ?", uid), t
    assert not any("Name_gone" in s for s in inbox()) and any("Name_other joined" in s for s in inbox())
    assert before == {k: user("amy")[k] for k in before}
    assert [f["username"] for f in amy.get("/api/friends")["friends"]] == ["other"]
    for board in ("streak", "longest", "xp", "level"):
        assert all(r["username"] != "gone" for r in amy.get(f"/api/leaderboards?board={board}")["rows"])
    assert amy.get("/api/leaderboard")["hallOfFame"] == []
    assert gone.call("GET", "/api/me")[0] == 401
    again = api.register("gone")
    assert user("gone")["id"] != uid and again.get("/api/me")
    assert Api(api.http, gone.token).call("GET", "/api/me")[0] == 401, "an old token never opens a new account"
