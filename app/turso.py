"""Keeps a permanent copy of the local SQLite database in Turso (SQLite in the cloud).

Free hosts wipe their disk on every restart, so the server works on a fast local SQLite
file and sends each committed change to Turso before it answers the student:

* Start: claim the cloud database, then download it into the local file.
* Run:   changes that commit close together travel as one batch (group commit), so 100
         students finishing a lesson in the same second cost a few round trips, not 1,000.
* Every batch also moves a counter in the cloud row kv['writer'] = '<server id>:<batch number>'.
  That makes a resend after a lost reply harmless, and stops an old server that is still
  running during a redeploy from writing over the new one's data ("fenced").
"""
import asyncio
import logging
import re
import secrets
import sqlite3
import time

import aiohttp
import orjson

log = logging.getLogger("dualigosoft.turso")

MAX_BATCH = 400         # statements in one batch, give or take one student's change
MAX_WAITING = 10_000    # changes waiting while Turso is unreachable, before new changes are refused
SPACING = 0.2            # seconds between batches: under load, more changes share a round trip
PAGE = 2_000            # rows per page when downloading at start
WRITER = "writer"


class Fenced(Exception):
    """Another server has taken over this database."""


class TursoError(Exception):
    pass


def _encode(v):
    if v is None:
        return {"type": "null"}
    if isinstance(v, int):
        return {"type": "integer", "value": str(int(v))}
    if isinstance(v, float):
        return {"type": "float", "value": v}
    return {"type": "text", "value": v}


def _decode(v):
    if v["type"] == "null":
        return None
    return int(v["value"]) if v["type"] == "integer" else v["value"]


def _stmt(sql, args=()):
    return {"sql": sql, "args": [_encode(a) for a in args]}


class Turso:
    def __init__(self, url: str, token: str | None):
        self.url = re.sub(r"^(libsql|turso)://", "https://", url.strip()).rstrip("/") + "/v2/pipeline"
        self.headers = {"authorization": f"Bearer {token.strip()}"} if token else {}
        self.epoch = secrets.token_hex(8)
        self.seq = 0
        self.waiting: list[list[tuple]] = []   # changes not yet in the cloud; each is one transaction
        self.queued = self.stored = 0          # running totals of changes
        self.failing = self.fenced = False
        self._wake = asyncio.Event()
        self._progress = asyncio.Condition()
        self._task = None
        self._client = None

    # ---------- protocol ----------
    @staticmethod
    def _result(payload):
        out = []
        for r in payload["results"]:
            if r["type"] != "ok":
                raise TursoError(r["error"]["message"])
            out.append(r["response"].get("result"))
        return out

    async def _post(self, requests: list[dict]):
        async with self._client.post(self.url, data=orjson.dumps({"requests": [*requests, {"type": "close"}]})) as r:
            if r.status != 200:
                raise TursoError(f"HTTP {r.status}: {(await r.text())[:200]}")
            return self._result(orjson.loads(await r.read()))[:-1]

    async def _query(self, *statements):
        return await self._post([{"type": "execute", "stmt": _stmt(*s)} for s in statements])

    def _batch(self, statements):
        """One transaction: check we are still the writer, apply everything, move the counter."""
        old, new = f"{self.epoch}:{self.seq}", f"{self.epoch}:{self.seq + 1}"
        todo = [
            ("BEGIN IMMEDIATE",),
            # abs() of the smallest integer is an error, which makes every later step be skipped
            ("SELECT CASE WHEN (SELECT v FROM kv WHERE k = ?) = ? THEN 1 ELSE abs(-9223372036854775807 - 1) END", (WRITER, old)),
            *statements,
            ("UPDATE kv SET v = ? WHERE k = ?", (new, WRITER)),
            ("COMMIT",),
        ]
        steps = [{"stmt": _stmt(*s), **({"condition": {"type": "ok", "step": i - 1}} if i else {})} for i, s in enumerate(todo)]
        commit = len(steps) - 1
        steps.append({"stmt": _stmt("ROLLBACK"), "condition": {"type": "not", "cond": {"type": "ok", "step": commit}}})
        return {"type": "batch", "batch": {"steps": steps}}, commit

    # ---------- start ----------
    async def load(self, con: sqlite3.Connection, schema: list[str], tables: list[str]) -> None:
        """Claim the cloud database and copy it into the (empty) local one."""
        t0 = time.monotonic()
        self._client = aiohttp.ClientSession(
            headers={**self.headers, "content-type": "application/json"}, timeout=aiohttp.ClientTimeout(total=30))
        await self._query(*[(s,) for s in schema])
        columns = {t: [c[1]["value"] for c in (await self._query((f"PRAGMA table_info({t})",)))[0]["rows"]] for t in tables}
        for col in ("last_active_date", "deletion_warned_date"):   # databases from the first release
            if col not in columns["users"]:
                await self._query((f"ALTER TABLE users ADD COLUMN {col} TEXT",))
                columns["users"].append(col)
        # From here on, writes from any older server are refused.
        await self._query(("INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v", (WRITER, f"{self.epoch}:0")))
        total = 0
        for t in tables:
            last, cols = 0, columns[t]
            sql = f"INSERT OR REPLACE INTO {t} ({', '.join(cols)}) VALUES ({', '.join('?' * len(cols))})"
            while True:
                rows = (await self._query((f"SELECT rowid, {', '.join(cols)} FROM {t} WHERE rowid > ? ORDER BY rowid LIMIT {PAGE}", (last,))))[0]["rows"]
                con.executemany(sql, ([_decode(v) for v in r[1:]] for r in rows))
                total += len(rows)
                if len(rows) < PAGE:
                    break
                last = _decode(rows[-1][0])
        # Ids of deleted students must never be handed out again (see retention.delete_user).
        row = con.execute("SELECT CAST(v AS INTEGER) FROM kv WHERE k = 'last_deleted_user'").fetchone()
        if row:
            con.execute("UPDATE sqlite_sequence SET seq = max(seq, ?) WHERE name = 'users'", (row[0],))
            con.execute("INSERT INTO sqlite_sequence (name, seq) SELECT 'users', ? WHERE NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name = 'users')", (row[0],))
        con.execute("DELETE FROM kv WHERE k = ?", (WRITER,))
        log.info("loaded %d rows from Turso in %.1fs", total, time.monotonic() - t0)

    # ---------- run ----------
    def enqueue(self, statements: list[tuple]) -> None:
        self.waiting.append(statements)
        self.queued += 1
        self._wake.set()

    @property
    def accepting(self) -> bool:
        return not self.fenced and len(self.waiting) < MAX_WAITING

    def start(self) -> None:
        self._task = asyncio.create_task(self._run())

    async def stored_until(self, target: int, timeout: float = 8) -> bool:
        """Wait until everything queued so far is safe in the cloud. During an outage, don't keep students waiting."""
        if self.stored >= target:
            return True
        if self.failing or self.fenced:
            return False
        try:
            async with asyncio.timeout(timeout), self._progress:
                await self._progress.wait_for(lambda: self.stored >= target or self.failing or self.fenced)
        except TimeoutError:
            pass
        return self.stored >= target

    async def _send(self, statements) -> None:
        batch, commit = self._batch(statements)
        result = (await self._post([batch]))[0]
        if result["step_results"][commit] is None:
            err = next((e for e in result["step_errors"] if e), {"message": "batch was not committed"})
            # Did an earlier try already get through, or has another server taken over?
            rows = (await self._query(("SELECT v FROM kv WHERE k = ?", (WRITER,))))[0]["rows"]
            epoch, _, seq = (_decode(rows[0][0]) if rows else ":").partition(":")
            if epoch != self.epoch:
                raise Fenced
            if int(seq) != self.seq + 1:
                raise TursoError(err["message"])
        self.seq += 1

    async def _run(self) -> None:
        delay, batch, last = 1, [], 0.0
        while True:
            if not batch:
                while not self.waiting:
                    self._wake.clear()
                    await self._wake.wait()
                await asyncio.sleep(last + SPACING - time.monotonic())
                last = time.monotonic()
                size = 0
                for change in self.waiting:   # whole transactions only
                    batch.append(change)
                    size += len(change)
                    if size >= MAX_BATCH:
                        break
            try:
                await self._send([s for change in batch for s in change])   # a retry resends exactly the same batch
                del self.waiting[:len(batch)]
                self.stored += len(batch)
                batch = []
                if self.failing:
                    log.warning("Turso is reachable again")
                self.failing, delay = False, 1
            except Fenced:
                log.error("another server took over this database; this one stops saving")
                self.fenced = True
            except (aiohttp.ClientError, TimeoutError, TursoError, KeyError, ValueError) as e:
                log.error("could not save to Turso, retrying in %ss: %r", delay, e)
                self.failing = True
            async with self._progress:
                self._progress.notify_all()
            if self.fenced:
                return
            if self.failing:
                await asyncio.sleep(delay)
                delay = min(delay * 2, 30)

    async def stop(self) -> None:
        if self.waiting and not self.fenced:
            self.failing = False
            if not await self.stored_until(self.queued, timeout=15):
                log.error("%d changes were not saved to Turso before shutdown", len(self.waiting))
        self._task.cancel()
        await asyncio.gather(self._task, return_exceptions=True)
        await self._client.close()
