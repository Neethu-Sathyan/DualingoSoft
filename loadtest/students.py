"""Pretend to be many students using the app at once, and report how long they wait.

    JWT_SECRET=... python -m loadtest.students http://127.0.0.1:3000 --students 1000

Every student opens the app, reads a lesson, answers 5 questions, finishes, looks at the
leaderboard, and starts over, with pauses like a fast human. Needs loadtest/seed.py first.
"""
import argparse
import asyncio
import os
import random
import time
from collections import defaultdict

import aiohttp
import jwt

LESSON = "/api/lessons/py-b1"


async def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("url")
    p.add_argument("--students", type=int, default=1000)
    p.add_argument("--seconds", type=int, default=60, help="measured time")
    p.add_argument("--ramp", type=int, default=30, help="seconds over which the students arrive, not measured")
    p.add_argument("--login", type=int, default=0, help="also let this many students log in with their password at the start")
    p.add_argument("--together", action="store_true", help="everybody opens the app during the ramp, and that is measured too")
    a = p.parse_args()
    took, errors, size = defaultdict(list), defaultdict(int), 0
    start = time.monotonic()
    measure, end = start + (0 if a.together else a.ramp), start + a.ramp + a.seconds

    async def student(i: int, http: aiohttp.ClientSession) -> None:
        token = jwt.encode({"sub": str(i), "username": f"load_{i}", "exp": int(time.time()) + 3600}, os.environ["JWT_SECRET"], "HS256")
        allowed = set()

        async def call(name, method, path, body=None):
            nonlocal size
            t = time.monotonic()
            try:
                # Browsers ask for permission once per address before calling another site.
                if (method, path) not in allowed:
                    async with http.options(a.url + path, headers={"origin": "https://x.netlify.app", "access-control-request-method": method,
                                                                   "access-control-request-headers": "authorization,content-type"}) as r:
                        await r.read()
                    allowed.add((method, path))
                async with http.request(method, a.url + path, json=body, headers={"authorization": f"Bearer {token}", "origin": "https://x.netlify.app"}) as r:
                    data = await r.read()
                    if r.status != 200:
                        errors[f"{name} {r.status}"] += 1
            except (aiohttp.ClientError, TimeoutError) as e:
                errors[f"{name} {type(e).__name__}"] += 1
                return
            if t >= measure:
                took[name].append(time.monotonic() - t)
                size += len(data) + 250

        pause = lambda lo, hi: asyncio.sleep(random.uniform(lo, hi))
        await pause(0, a.ramp)
        if i <= a.login:
            await call("log in", "POST", "/api/auth/login", {"login": f"load_{i}", "password": "secret1"})
        together = a.together
        while True:
            # Begin somewhere in the middle of a lesson, unless everybody opens the app together.
            if not together:
                await pause(0, 100)
                together = True
            await asyncio.gather(call("open app", "GET", "/api/me"), call("inbox", "GET", "/api/notifications"), call("streak", "GET", "/api/streak"))
            await pause(2, 6)
            await call("lesson list", "GET", "/api/lessons")
            await pause(2, 5)
            await call("lesson", "GET", LESSON)
            await pause(10, 25)
            for q, answer in enumerate([0, "print", 2, 1, 2]):
                await pause(5, 12)
                await call("check answer", "POST", LESSON + "/check", {"index": q, "answer": answer})
            await pause(2, 5)
            await call("finish lesson", "POST", LESSON + "/complete", {"answers": [0, "print", 2, 1, 2]})
            await pause(4, 10)
            await call("leaderboard", "GET", "/api/leaderboards?board=streak")
            await pause(5, 15)

    async with aiohttp.ClientSession(connector=aiohttp.TCPConnector(limit=0), timeout=aiohttp.ClientTimeout(total=60)) as http:
        tasks = [asyncio.create_task(student(i, http)) for i in range(1, a.students + 1)]
        await asyncio.wait(tasks, timeout=end - time.monotonic())
        for t in tasks:
            t.cancel()
        failed = [r for r in await asyncio.gather(*tasks, return_exceptions=True) if isinstance(r, Exception)]
        if failed:
            raise failed[0]

    def line(name, times):
        times = sorted(times)
        at = lambda q: times[min(len(times) - 1, int(len(times) * q))] * 1000
        print(f"{name:15}{len(times):7}{at(.5):9.0f}{at(.95):9.0f}{at(.99):9.0f}{times[-1] * 1000:9.0f}")

    print(f"{a.students} students, {end - measure:.0f}s\n{'':15}{'count':>7}{'typical':>9}{'95%':>9}{'99%':>9}{'worst':>9}   milliseconds")
    for name, times in took.items():
        line(name, times)
    everything = [t for times in took.values() for t in times]
    line("ALL", everything)
    print(f"{len(everything) / (end - measure):.0f} requests/second, {size / max(1, len(everything)) / 1000:.1f} KB each, errors: {dict(errors) or 'none'}")


asyncio.run(main())
