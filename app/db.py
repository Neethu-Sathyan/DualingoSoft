"""The SQLite database.

Everything runs on the server's single event-loop thread, so there are no locks and no
"database is locked" errors: queries take microseconds and never wait for each other.

Local mode (default): the SQLite file in DB_FILE is the permanent copy.
Cloud mode (TURSO_DATABASE_URL set): a throwaway local file plus a permanent copy in Turso,
see turso.py.
"""
import os
import sqlite3
import tempfile
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

from .errors import AppError
from .turso import Turso

SCHEMA = (Path(__file__).parent / "schema.sql").read_text("utf-8")
# users first: the other tables refer to it
TABLES = ["users", "daily_log", "lesson_attempts", "level_progress", "friendships", "badges", "notifications", "push_subscriptions", "kv"]
TIMESTAMP = {
    "users": "created_at", "lesson_attempts": "completed_at", "level_progress": "started_at",
    "friendships": "created_at", "badges": "unlocked_at", "notifications": "created_at",
}
HAS_ID = {"users", "lesson_attempts", "friendships", "notifications", "push_subscriptions"}


class Database:
    mode = "closed"
    con: sqlite3.Connection
    cloud: Turso | None = None

    async def open(self) -> None:
        url = os.environ.get("TURSO_DATABASE_URL", "").strip()
        file = os.environ.get("DB_FILE") or str(Path(__file__).parent.parent / "data" / "dualigosoft.db")
        self._tmp = None
        if url:
            self._tmp = tempfile.TemporaryDirectory(prefix="dualigosoft-")
            file = str(Path(self._tmp.name) / "local.db")
        elif file != ":memory:":
            Path(file).parent.mkdir(parents=True, exist_ok=True)
        self.con = con = sqlite3.connect(file, isolation_level=None, check_same_thread=False, cached_statements=256)
        con.row_factory = sqlite3.Row
        con.execute("PRAGMA journal_mode = WAL")
        con.execute(f"PRAGMA synchronous = {'OFF' if url else 'NORMAL'}")
        con.execute("PRAGMA cache_size = -16000")   # at most 16 MB of memory
        con.executescript(SCHEMA)
        # Columns added after the first release: CREATE TABLE IF NOT EXISTS skips existing tables.
        have = {r["name"] for r in con.execute("PRAGMA table_info(users)")}
        for col in ("last_active_date", "deletion_warned_date"):
            if col not in have:
                con.execute(f"ALTER TABLE users ADD COLUMN {col} TEXT")
        con.execute("PRAGMA optimize")
        self._depth, self._log = 0, []
        if url:
            self.mode, self.cloud = "turso", Turso(url, os.environ.get("TURSO_AUTH_TOKEN"))
            con.execute("BEGIN")
            # one statement per entry, without comments
            plain = "\n".join(line.split("--")[0] for line in SCHEMA.splitlines())
            await self.cloud.load(con, [s.strip() for s in plain.split(";") if s.strip()], TABLES)
            con.execute("COMMIT")
        else:
            self.mode, self.cloud = "sqlite", None
        con.execute("PRAGMA foreign_keys = ON")

    def close(self) -> None:
        self.con.close()
        if self._tmp:
            self._tmp.cleanup()
        self.mode = "closed"

    # ---------- queries ----------
    def get(self, sql: str, *args) -> sqlite3.Row | None:
        return self.con.execute(sql, args).fetchone()

    def all(self, sql: str, *args) -> list[sqlite3.Row]:
        return self.con.execute(sql, args).fetchall()

    def run(self, sql: str, *args) -> int:
        """UPDATE or DELETE. Returns how many rows changed."""
        with self.tx():
            n = self.con.execute(sql, args).rowcount
            if n and self.cloud:
                self._log.append((sql, args))
            return n

    def insert(self, table: str, ignore: bool = False, **values) -> int | None:
        """Add a row. Returns its id, or None when `ignore` skipped a duplicate.

        Ids and timestamps are spelled out in the copy sent to the cloud, so both sides are identical.
        """
        if table in TIMESTAMP:
            values.setdefault(TIMESTAMP[table], datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S"))
        with self.tx():
            cur = self.con.execute(self._insert_sql(table, tuple(values), ignore), tuple(values.values()))
            if not cur.rowcount:
                return None
            if self.cloud:
                if table in HAS_ID:
                    values = {"id": cur.lastrowid, **values}
                self._log.append((self._insert_sql(table, tuple(values), False), tuple(values.values())))
            return cur.lastrowid

    @staticmethod
    def _insert_sql(table, cols, ignore):
        return f"INSERT {'OR IGNORE ' if ignore else ''}INTO {table} ({', '.join(cols)}) VALUES ({', '.join('?' * len(cols))})"

    @contextmanager
    def tx(self):
        """All or nothing. Nested blocks join the outer one."""
        if self._depth:
            self._depth += 1
            try:
                yield
            finally:
                self._depth -= 1
            return
        if self.cloud and not self.cloud.accepting:
            raise AppError("The server is busy saving data. Please try again in a minute.", 503)
        self.con.execute("BEGIN IMMEDIATE")
        self._depth = 1
        try:
            yield
            self.con.execute("COMMIT")
            if self._log:
                self.cloud.enqueue(self._log)
        except BaseException:
            if self.con.in_transaction:
                self.con.execute("ROLLBACK")
            raise
        finally:
            self._depth, self._log = 0, []


db = Database()
