"""Fill a TEST database with students who have 30 days of history (see docs/REFERENCE.md).

    TURSO_DATABASE_URL=http://127.0.0.1:8080 python -m loadtest.seed 1000
"""
import asyncio
import json
import random
import sys
from datetime import date, timedelta

import bcrypt

from app.db import db


async def main(count: int) -> None:
    await db.open()
    if db.get("SELECT 1 FROM users WHERE username NOT LIKE 'load\\_%' ESCAPE '\\'"):
        raise SystemExit("This database has real students in it. Use an empty one.")
    if db.cloud:
        db.cloud.start()
    password = bcrypt.hashpw(b"secret1", bcrypt.gensalt(10)).decode()
    graded = json.dumps([{"answer": a, "correct": True} for a in (0, "print", 2, 1, 2)])
    today = date.today()
    days = [(today - timedelta(days=d)).isoformat() for d in range(30, 0, -1)]
    for i in range(1, count + 1):
        with db.tx():
            uid = db.insert("users", username=f"load_{i}", email=f"load_{i}@example.com", password_hash=password, display_name=f"Student {i}",
                            timezone=random.choice(["Asia/Kolkata", "Asia/Dubai", "Europe/London"]), invite_code=f"LOAD{i}", track="python",
                            level="beginner", xp=random.randint(0, 9000), current_streak=30, longest_streak=30, total_days=30,
                            last_completed_date=days[-1], streak_through_date=days[-1], created_local_date=days[0], last_active_date=days[-1])
            db.insert("level_progress", user_id=uid, track="python", level="beginner", best_scores=json.dumps({"py-b1": random.randint(1, 5)}), lessons_done=1)
            if i % 5 != 1:   # groups of five friends
                db.insert("friendships", user_a=uid - 1, user_b=uid)
            for d in days:
                db.insert("daily_log", user_id=uid, date=d, status="completed", tasks=3)
                for _ in range(3):
                    db.insert("lesson_attempts", user_id=uid, track="python", level="beginner", lesson_id="py-b1", score=5, total=5,
                              answers_json=graded, coins_earned=10, xp_earned=50, local_date=d)
        while db.cloud and len(db.cloud.waiting) > 500:
            await asyncio.sleep(0.05)
    while db.cloud and db.cloud.waiting:
        await asyncio.sleep(0.1)
    if db.cloud:
        await db.cloud.stop()
    db.close()
    print(f"{count} students ready")


asyncio.run(main(int(sys.argv[1])))
