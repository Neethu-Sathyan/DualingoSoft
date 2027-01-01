"""Cloud mode: what is saved survives a restart, an outage, a lost reply and a second server.

Runs against a small stand-in for Turso. Set SQLD to the path of a real `sqld` binary
(github.com/tursodatabase/libsql/releases) to run the same tests against Turso's own server.
"""
import json
import os
import socket
import sqlite3
import subprocess
import threading
import time
from contextlib import asynccontextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import aiohttp
import httpx
import pytest
from conftest import Api, day, start_at
from fastapi.testclient import TestClient

from app import clock, retention
from app.db import TABLES, db
from app.main import app
from app.turso import _decode, _encode


class FakeTurso:
    def __init__(self, tmp_path):
        self.con = sqlite3.connect(tmp_path / "cloud.db", isolation_level=None, check_same_thread=False)
        lock = threading.Lock()

        class Handler(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"
            disable_nagle_algorithm = True

            def do_POST(handler):
                body = json.loads(handler.rfile.read(int(handler.headers["content-length"])))
                with lock:
                    out = json.dumps({"results": [self.answer(r) for r in body["requests"]]}).encode()
                handler.send_response(200)
                handler.send_header("content-length", str(len(out)))
                handler.end_headers()
                handler.wfile.write(out)

            def log_message(self, *_):
                pass

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.url = f"http://127.0.0.1:{self.server.server_port}"

    def execute(self, stmt):
        cur = self.con.execute(stmt["sql"], [_decode(a) for a in stmt.get("args", [])])
        return {"cols": [], "rows": [[_encode(v) for v in r] for r in cur.fetchall()], "affected_row_count": max(cur.rowcount, 0)}

    def answer(self, r):
        if r["type"] == "close":
            return {"type": "ok", "response": {"type": "close"}}
        try:
            if r["type"] == "execute":
                return {"type": "ok", "response": {"type": "execute", "result": self.execute(r["stmt"])}}
        except sqlite3.Error as e:
            return {"type": "error", "error": {"message": str(e)}}
        results, errors = [], []

        def met(c):
            return not met(c["cond"]) if c["type"] == "not" else results[c["step"]] is not None

        for step in r["batch"]["steps"]:
            res = err = None
            if "condition" not in step or met(step["condition"]):
                try:
                    res = self.execute(step["stmt"])
                except sqlite3.Error as e:
                    err = {"message": str(e)}
            results.append(res)
            errors.append(err)
        return {"type": "ok", "response": {"type": "batch", "result": {"step_results": results, "step_errors": errors}}}

    def stop(self):
        self.server.shutdown()
        self.server.server_close()


class RealSqld:
    def __init__(self, tmp_path):
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            port = s.getsockname()[1]
        self.url = f"http://127.0.0.1:{port}"
        self.process = subprocess.Popen([os.environ["SQLD"], "-d", str(tmp_path / "sqld"), "--http-listen-addr", f"127.0.0.1:{port}"],
                                        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(100):
            try:
                if httpx.get(self.url + "/health").status_code == 200:
                    return
            except httpx.HTTPError:
                time.sleep(0.05)
        raise RuntimeError("sqld did not start")

    def stop(self):
        self.process.terminate()
        self.process.wait()


@pytest.fixture
def cloud(tmp_path, monkeypatch):
    server = (RealSqld if os.environ.get("SQLD") else FakeTurso)(tmp_path)
    monkeypatch.setenv("TURSO_DATABASE_URL", server.url)
    start_at()
    yield server
    server.stop()
    clock.reset()


def query(cloud, sql):
    r = httpx.post(cloud.url + "/v2/pipeline", json={"requests": [{"type": "execute", "stmt": {"sql": sql}}, {"type": "close"}]}).json()
    assert r["results"][0]["type"] == "ok", r
    return [[_decode(v) for v in row] for row in r["results"][0]["response"]["result"]["rows"]]


def dump(rows_of):
    return {t: sorted(rows_of(f"SELECT * FROM {t}" + (" WHERE k != 'writer'" if t == "kv" else "")), key=str) for t in TABLES}


def local():
    return dump(lambda sql: [list(r) for r in db.all(sql)])


def remote(cloud):
    return dump(lambda sql: query(cloud, sql))


def busy_week(api):
    a = api.register("amy")
    b = api.register("ben", invite=a.get("/api/friends")["inviteCode"])
    for _ in range(9):
        a.lesson()
        b.lesson("py-b2", [1, 0, "**", None, 1.5])
        b.lesson()
        day()
    day(3)
    a.status()
    b.post("/api/push/subscribe", {"endpoint": "https://push.invalid/1", "keys": {"a": "b"}})
    b.post("/api/notifications/read")
    return a, b


def test_cloud_copy_is_identical_and_survives_a_restart(cloud):
    with TestClient(app) as http:
        a, _ = busy_week(Api(http))
        assert http.get("/api/health").json()["db"] == "turso"
        before = local()
        assert len(before["lesson_attempts"]) == 27
    assert remote(cloud) == before
    with TestClient(app) as http:   # new server, empty disk
        assert local() == before
        again = Api(http, a.token)  # still logged in: the signing secret was saved too
        assert again.get("/api/profile")["lessons"] == 9
        again.lesson()
        now = local()
    assert remote(cloud) == now


def test_answer_means_saved(cloud):
    with TestClient(app) as http:
        t = Api(http).register("amy")
        t.lesson()
        assert query(cloud, "SELECT COUNT(*) FROM lesson_attempts") == [[1]]


def test_ids_of_deleted_students_are_not_reused(cloud):
    with TestClient(app) as http:
        gone = Api(http).register("gone")
        uid = db.get("SELECT MAX(id) FROM users")[0]
        Api(http).register("gone_too")
        retention.delete_user(uid + 1)
        retention.delete_user(uid)
    with TestClient(app) as http:
        Api(http).register("new")
        assert db.get("SELECT MAX(id) FROM users")[0] > uid + 1
        assert Api(http, gone.token).call("GET", "/api/me")[0] == 401


def test_lost_reply_is_not_applied_twice(cloud):
    with TestClient(app) as http:
        t = Api(http).register("amy")
        post, lost = db.cloud._client.post, []

        @asynccontextmanager
        async def lose_first_reply(*args, **kw):
            async with post(*args, **kw) as r:
                if not lost:
                    lost.append(1)
                    raise aiohttp.ClientError("connection dropped after Turso had saved")
                yield r

        db.cloud._client.post = lose_first_reply
        t.lesson()
        t.lesson()
        for _ in range(100):
            if not db.cloud.waiting:
                break
            time.sleep(0.05)
        assert lost and http.get("/api/health").json()["saving"]
        assert remote(cloud) == local()
        assert query(cloud, "SELECT tasks FROM daily_log") == [[2]]


def test_outage_students_keep_working_and_nothing_is_lost(cloud):
    with TestClient(app) as http:
        t = Api(http).register("amy")
        url, db.cloud.url = db.cloud.url, "http://127.0.0.1:9/v2/pipeline"
        assert t.lesson()["status"]["streak"] == 1
        assert t.lesson()["status"]["tasksToday"] == 2
        health = http.get("/api/health").json()
        assert not health["saving"] and health["waiting"] > 0
        db.cloud.url = url
        now = local()
    assert remote(cloud) == now


def test_new_server_stops_the_old_one_from_writing(cloud):
    with TestClient(app) as http:
        t = Api(http).register("amy")
        # a new server starts during a redeploy and claims the database
        query(cloud, "UPDATE kv SET v = 'new-server:0' WHERE k = 'writer'")
        before = remote(cloud)
        code, body = t.call("POST", "/api/lessons/py-b1/complete", {"answers": [0, "print", 2, 1, 2]})
        assert code == 503 and "try again" in body["error"]
        assert t.call("POST", "/api/notifications/read")[0] in (200, 503)
        assert http.get("/api/health").status_code == 503
    assert remote(cloud) == before


def test_database_from_the_node_version(cloud):
    """The first release had no last_active_date and deletion_warned_date columns."""
    from app.db import SCHEMA
    users = SCHEMA[SCHEMA.index("CREATE TABLE IF NOT EXISTS users"):].split(");")[0].split("  created_local_date")[0] + "  created_local_date TEXT)"
    query(cloud, "\n".join(line.split("--")[0] for line in users.splitlines()))
    query(cloud, "INSERT INTO users (username, email, password_hash, display_name, invite_code) VALUES ('old', 'o@x.io', 'x', 'Old', 'OLD')")
    with TestClient(app):
        pass
    assert query(cloud, "SELECT username, last_active_date FROM users") == [["old", clock.utc_today()]]
