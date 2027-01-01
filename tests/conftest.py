import os

os.environ.update(DB_FILE=":memory:", DEV_TOOLS="1", LEADERBOARD_CACHE_SECONDS="0")
os.environ.pop("TURSO_DATABASE_URL", None)

from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

from app import clock, leaderboard
from app import timeutil as T
from app.db import db
from app.main import app

GOOD = [0, "print", 2, 1, 2]   # right answers for py-b1


class Api:
    """A student's browser."""

    def __init__(self, http, token=None):
        self.http, self.token = http, token

    def call(self, method, path, body=None):
        headers = {"authorization": f"Bearer {self.token}"} if self.token else {}
        r = self.http.request(method, path, json=body, headers=headers)
        return r.status_code, r.json()

    def get(self, path):
        code, body = self.call("GET", path)
        assert code == 200, body
        return body

    def post(self, path, body=None):
        code, body = self.call("POST", path, body or {})
        assert code == 200, body
        return body

    def lesson(self, lesson_id="py-b1", answers=GOOD):
        return self.post(f"/api/lessons/{lesson_id}/complete", {"answers": answers})

    def status(self):
        return self.get("/api/streak")

    def register(self, name, tz="America/New_York", invite=None, level=True):
        r = self.post("/api/auth/register", {"username": name, "email": f"{name}@x.io", "password": "secret1", "timezone": tz,
                                             "displayName": f"Name_{name}", "inviteCode": invite})
        student = Api(self.http, r["token"])
        if level:
            student.post("/api/me/level", {"track": "python", "level": "beginner"})
        return student


def start_at(moment=datetime(2026, 11, 4, 15, tzinfo=timezone.utc)):
    """A Wednesday, so that no test depends on the day it is run."""
    clock.reset()
    clock.advance(seconds=(moment - clock.now()).total_seconds())


def day(n=1):
    clock.advance(days=n)


def set_local_time(tz, hh, mm=0):
    clock.advance(minutes=hh * 60 + mm - T.local_minutes(tz))


def user(name):
    return db.get("SELECT * FROM users WHERE username = ?", name)


@pytest.fixture
def api():
    start_at()
    leaderboard._cache.clear()
    with TestClient(app) as http:
        yield Api(http)
    clock.reset()
