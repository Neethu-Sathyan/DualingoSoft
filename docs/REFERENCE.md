# DualigoSoft reference

Every feature, rule, table and API in detail. New here? Start with the [README](../README.md).

A Duolingo-style app that teaches **Python** and **C++** in 2-minute mini-lessons, with a full **streak & retention system** that brings learners back every day.

- **Daily action:** complete 1 mini-lesson (5 questions with short notes before and after).
- **Courses:** Python and C++, each with Beginner, Intermediate and Advanced levels (3 lessons per level, 90 questions in total).

## Run it

Requires **Python 3.12 or newer**.

```bash
python3 -m venv .venv             # Windows: py -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt

DEV_TOOLS=1 uvicorn app.main:app --port 3000    # with the time-travel dev panel in Settings
uvicorn app.main:app --port 3000                # production mode, no dev tools
python -m pytest                                # all tests
```

On Windows PowerShell, turn the dev tools on with `$env:DEV_TOOLS = "1"` before starting `uvicorn`.

Open <http://localhost:3000> on your phone or in a mobile-sized browser window. The database is created at `data/dualigosoft.db` on first run.

**Put it online for free:** see [DEPLOY.md](../DEPLOY.md) for a step-by-step guide (Netlify + Render + Turso, all on free plans).

For production set `JWT_SECRET` (see `.env.example`). If you don't, a random secret is generated once and stored in the database.

### Trying the streak features quickly

Start with `DEV_TOOLS=1`, then go to **Settings → Developer tools**. You can:

| Button | What you will see |
|---|---|
| **+2 days** (with a freeze) | "Freeze Used! Your streak is safe" screen |
| **+2 days** (no freezes left) | Repair Screen with Free and Instant repair options |
| **+100 coins**, then Instant Repair | "Streak Restored!" celebration |
| **+8 days** | Welcome Back screen with the Comeback Bonus (double coins & XP) |
| **+1 hour** / **Run reminders** | Reminder nudges in the 🔔 inbox |
| Sign up 2-3 accounts (e.g. in private windows), finish lessons, add each other as friends | The 🏆 **Ranks** tab fills up: podium, your rank, Everyone vs Friends |

Time travel moves the server clock for everyone, so use it only locally. **Reset clock** puts it back.

## What's built

### Accounts and learning
- **Register / log in** with username or email and password (bcrypt hashed). Each login gets a **signed JWS token** (HMAC-SHA256, carrying a JWT) that's sent as `Authorization: Bearer …` on every API call. It lasts 7 days, or 30 on the free server (`JWT_TTL`).
- **Level picker first:** after signing up, users choose a course (Python or C++) and a level (Beginner, Intermediate or Advanced) before they start.
- **Notes before and after:** every lesson opens with short topic notes and code samples, then 5 questions (multiple choice and type-the-answer), then a "Remember this" summary.
- **Answers are graded on the server.** The client never receives the correct answers in advance.
- **Per-user history in the database:** every attempt is stored in `lesson_attempts` with each answer given, and per-level progress is stored in `level_progress`. **Lesson history** lets users reopen any previous level's questions, see their answers next to the correct ones, read the notes again, and replay the lesson.

### Streak & retention system
1. **Daily streak:** the big animated flame is always on Home, and a 🔥 count sits in the top bar. The database stores `current_streak`, `last_completed_date`, `longest_streak` and `total_days`. The **30-day calendar** shows each day as completed, missed, freeze used or repaired.
2. **Smart reminders:** the daily reminder time is set in Settings (default 8:00 PM). The server checks every minute and sends 3 escalating nudges, only if today's lesson isn't done:
   - **Morning:** "Your daily Python lesson is ready, takes 2 mins"
   - **Reminder time:** "Your 5-day streak ends in 4 hours"
   - **11:30 PM:** "1 tap to save your streak!"

   Nudges go to an in-app inbox (🔔) and, after the user taps *Enable notifications*, arrive as real **Web Push** notifications even when the app is closed. Home shows an in-app banner whenever the streak is at risk, with a live countdown to midnight.

3. **Freezes:** users get 1 free freeze every week (Monday), up to 3 stored. Freezes are applied automatically to missed days, followed by a "Freeze Used! Your streak is safe" screen. If the streak is at risk and no freeze is left, a **Streak at Risk** screen appears. Users earn extra freezes by **inviting a friend** or by hitting the **weekly goal** (5 lessons). The freeze count is shown on Home and in the top bar.
4. **Repair:** a broken streak opens the **Repair Screen** (never a Game Over screen), with two options:
   - **Free Repair:** finish 2 lessons today
   - **Instant Repair:** spend 100 coins

   Lessons earn 10 coins each. A successful repair plays the "Streak Restored!" celebration.

5. **Friends:** users share an invite link (`/#/invite/CODE`) or enter a friend code. A **Friend Streak** counts the days you both finished a lesson. The Friends tab has a leaderboard. When a friend finishes, you get a "Ravi just finished! Your Friend Streak is waiting" notification, and if they're done and you're not, a gentle "Don't break your streak with Ravi" banner appears.
6. **Milestones:**
   - **7 days:** Streak Society badge, a fire profile frame and a golden app icon
   - **30 days:** Diamond Club and the Crystal theme
   - **100 days:** Hall of Fame and a spot on the public leaderboard

   A progress bar shows how close you are ("2 days away from Streak Society"), and each unlock gets a celebration screen.

7. **Leaderboards (🏆 Ranks tab):** see how you rank against **everyone** or just **your friends**, on four boards:
   - **🔥 Streak:** current streak (ties broken by longest streak)
   - **📚 Level:** pick a course (Python or C++) and a level (Beginner, Intermediate or Advanced). You're ranked by level points, which are the sum of your best score on each lesson in that level (max 15 points per level), with ties broken by lessons finished.
   - **🏆 Longest:** best streak ever
   - **⚡ XP:** total XP across all courses

   Each board shows a top-3 podium, a ranked list with milestone badges (🔥 💎 🏆), and a pinned "You're #N" bar that tells you how far you are from the person above you (for example "3 more days to pass Asha"). Ties share a rank, and your last choice of board is remembered.

8. **Resurrection:** after 7+ inactive days the user is marked Lapsed. When they return, they see a **Welcome Back** screen ("Your 5-day streak is waiting…") with a double coins & XP bonus for the day, "You were 2 days away from Streak Society", and the option to win the streak back. The tone is upbeat, with no shaming.

### Tech details
- **Timezone-correct:** each user's IANA timezone is stored. All streak dates are the user's *local* calendar dates computed on the server, so streaks reset at the user's local midnight regardless of server location or device clock.
- **Anti-cheat:**
  - The server decides what day it is; the client clock is never trusted.
  - `daily_log` has a `(user_id, date)` primary key, so a second streak increment in one day is impossible.
  - Timezone changes are limited to once per 24 hours, so hopping timezones can't fake an extra day.
  - Answers are graded on the server.
- **Forgiving rules:**
  - Freezes are only spent if they can cover *every* missed day, so users never waste freezes on a streak that's lost anyway.
  - The repair offer lasts the whole day the user comes back.
  - The longest streak is kept forever.
- **Local storage + database:** the database is the source of truth. The last streak status is cached in `localStorage`, so the flame renders instantly (and offline) before the server responds.
- **Reusable components** (`public/js/components.js`): `StreakFlame`, `FreezeCounter`, `StreakCalendar`, `WeekStrip`, `ProgressBar`, `Banner`, `Button`, `StatBox`, `NoteCard`, `CodeBlock`, `Avatar`, `Countdown`, `Sheet`, `FullScreen`, `Confetti`, `Snow` and `toast`.
- **Animations:** flame flicker and "+1" pop on a streak increase, falling snow on Freeze Used, confetti on repair and milestones, and a shake on wrong answers. All of them respect `prefers-reduced-motion`.
- **Mobile-first:** max width 480px, safe-area insets, a bottom tab bar, and light/dark/auto themes.

## Project layout

```
app/                    the server (Python, FastAPI)
  main.py         all /api routes, startup and shutdown
  streak.py       ★ streak engine: freezes, repair, milestones, comeback, calendar
  reminders.py    3 escalating daily nudges
  retention.py    warns students who stopped using the app, then deletes their data
  friends.py      invites, friend streaks, friend notifications
  leaderboard.py  ranked boards: streak, level points per course+level, longest, XP
  notify.py       inbox + Web Push (VAPID keys auto-generated)
  auth.py         passwords (bcrypt) and signed login tokens (JWS)
  db.py           SQLite: queries and transactions        schema.sql  all tables
  turso.py        keeps the permanent copy in Turso when the server's disk is temporary
  timeutil.py     timezone / local-date helpers
  clock.py        single source of "now" (time travel in dev)
  content/        python.json, cpp.json: lessons, notes, questions
public/
  index.html, styles.css, sw.js (push), manifest.json
  js/app.js       router + shell     js/components.js  reusable UI
  js/events.js    celebrations / freeze / welcome-back screens
  js/screens/     home, calendar, repair, settings, learn, lesson, leaderboard, friends, profile, history, inbox, auth, pick
tests/                  pytest
loadtest/               pretends to be 1,000 students
scripts/build_netlify.sh, netlify.toml, render.yaml   deployment
```

## Database tables

| Table | Purpose |
|---|---|
| `users` | account, timezone, reminder time, course/level, coins, XP, streak fields, freezes, repair & comeback state |
| `daily_log` | one row per user per local day: `completed`, `freeze` or `repaired` (drives the calendar) |
| `lesson_attempts` | every attempt with each answer, used for history and review |
| `level_progress` | per user, per course and level: lessons done and best scores |
| `friendships`, `badges`, `notifications`, `push_subscriptions`, `kv` | social, milestones, inbox, Web Push, secrets |

## Tech stack

| Layer | Choice |
|---|---|
| Server | Python 3.13, FastAPI, Uvicorn |
| Database | SQLite (Python's built-in `sqlite3`), with a permanent copy in [Turso](https://turso.tech), which is SQLite in the cloud, when `TURSO_DATABASE_URL` is set |
| Hosting | [Netlify](https://netlify.com) for the screens, [Render](https://render.com) for the server, both free (see DEPLOY.md) |
| Auth | JWS tokens (`PyJWT`, HS256), bcrypt password hashing |
| Notifications | Web Push (`pywebpush`, VAPID keys auto-generated) + service worker + in-app inbox |
| Frontend | Vanilla JavaScript ES modules; Netlify bundles them into one 19 KB file (compressed); Nunito font; CSS animations |
| Tests | `pytest` |

## How many students can use it at once

Measured with `loadtest/` on a server limited to what Render's free plan gives (0.1 CPU, 512 MB memory), with the cloud database 40 ms away. Each pretend student opens the app, reads, answers 5 questions, finishes the lesson and checks the leaderboard. The test computer's CPU may be faster than Render's, so repeat the test on the real server before relying on these numbers.

| Test | Result |
|---|---|
| 1,000 students learning at the same time | No errors. 95% of answers within 0.06 s, slowest 0.4 s. Used about half of the free CPU and 112 MB of memory |
| 1,000 students opening the app within 20 seconds, already logged in | No errors. 95% within 0.14 s, slowest 0.3 s |
| Many students typing their password at once | About 85 logins or sign-ups **per minute**. Beyond 60 waiting, students are asked to try again in a minute |

**Logging in is the limit**, because checking a password is slow on purpose (it protects students if the database ever leaks). 1,000 students need about 12 minutes to log in for the first time. After that they stay logged in for 30 days, so spread the first day over a few classes.

How it stays light:

- All reads come from a SQLite file on the server and take microseconds. Only changes travel to Turso, and changes made at the same moment share one trip.
- A student's answer "saved" is sent after Turso has stored the change. If Turso can't be reached, students keep working and the changes are sent when it is back; `/api/health` then shows `"saving": false`. Changes still waiting are lost only if the server also restarts during that time.
- The leaderboard order is worked out once every 30 seconds and shared by everyone (`LEADERBOARD_CACHE_SECONDS`). Your own score and rank are always current.
- Run **one** server process only. Two would each have their own copy; if a second one starts, the first stops saving and reports itself as unhealthy.

To repeat the test, use an **empty test database**, never the real one:

```bash
export JWT_SECRET=test-secret-test-secret-test-secret DB_FILE=loadtest.db
python -m loadtest.seed 1000
uvicorn app.main:app --port 3000 --no-access-log &
python -m loadtest.students http://127.0.0.1:3000 --students 1000 --ramp 100
```

## Screens

| Screen | Route | What it does |
|---|---|---|
| Login / Sign up | `#/login` | Create an account or log in; accepts invite links |
| Course & level picker | `#/pick` | Python or C++, then Beginner / Intermediate / Advanced |
| Home | `#/home` | Big streak flame, freeze count, risk banner, friend nudge, milestone progress, weekly goal, stats |
| Streak Calendar | `#/calendar` | Last 30 local days with completed / missed / freeze / repaired |
| Repair | `#/repair` | Free Repair (2 lessons today) or Instant Repair (100 coins) |
| Settings | `#/settings` | Reminder time, notifications, push, timezone, theme, course, account, dev tools |
| Learn | `#/learn` | Lesson path for the current level, list of your levels |
| Lesson | `#/lesson/:id` | Notes before, 5 questions with instant feedback, notes after, results |
| Leaderboards | `#/leaderboard` | Global or friends ranking by current streak, level points per course + level, longest streak, or XP; podium and "your rank" bar |
| Friends | `#/friends` | Invite link, friend code, Friend Streaks, leaderboard, Hall of Fame |
| Profile | `#/profile` | Badges, profile frame, stats, milestone progress |
| History | `#/history`, `#/history/:id` | All previous attempts and every question with your answer |
| Notifications | `#/inbox` | Reminders and friend updates |

## Streak rules (exact behaviour)

| Rule | Value |
|---|---|
| What counts as the daily action | Finishing any lesson (all 5 questions answered) |
| Streak increment | +1 for the first lesson of each local day only |
| Day boundary | Midnight in the user's saved timezone |
| Coins | 10 per lesson (20 during a Comeback Bonus day) |
| XP | 10 per correct answer (doubled during a Comeback Bonus day) |
| Free freezes | 1 every ISO week (Monday), max 3 stored |
| Extra freezes | +1 per friend who joins with your link; +1 for 5 lessons in a week (50 coins instead if the bank is full) |
| Missed days | Covered by freezes automatically if you have enough for every missed day; otherwise the streak breaks and freezes are kept |
| Repair window | The whole local day you come back after the break |
| Free Repair | Finish 2 lessons that day; the old streak + today is restored |
| Paid Repair | 100 coins; the old streak is restored instantly |
| Lapsed | 7 or more days without a lesson; triggers Welcome Back + Comeback Bonus for that day |
| Milestones | 7 days Streak Society, 30 days Diamond Club, 100 days Hall of Fame |
| Reminders | Morning (9 AM, or 3 h before your reminder time if earlier), your reminder time, 11:30 PM; skipped once the lesson is done |

## Inactive students (data retention)

| Step | When | What happens |
|---|---|---|
| Warning | 14 days before deletion | One notice gives the deletion date (it reaches students who turned on phone/desktop notifications) |
| Deleted permanently | After 180 days in a row without using the app | The account, streaks, lesson history, badges, friendships, notifications and leaderboard places are removed. **This cannot be undone** |

- Logging in, or opening the app while still logged in, counts as use. It restarts the 180 days and cancels a pending deletion.
- Accounts created before this rule existed start their 180 days on the day it is first deployed.
- If the server was off when a warning was due, the student is warned when it is back and still gets 14 days.
- Friends of a deleted student lose only that friendship and its Friend Streak. Their own streak, coins and freezes don't change.
- The server checks at startup and every hour. To change the period, set `RETENTION_DAYS` (30 or more).

## Leaderboard rules

| Board | Score | Tiebreak | Who appears |
|---|---|---|---|
| 🔥 Streak | Current streak as of today (a streak that has already lapsed counts as 0 unless freezes would cover it) | Longest streak | Everyone with a streak above 0, plus you |
| 📚 Level | **Level points** for the chosen course + level = sum of your best score on each lesson in that level (3 lessons × 5 questions = max 15) | Lessons finished in that level | Everyone who has scored in that course + level, plus you if you've started it |
| 🏆 Longest | Longest streak ever | Current streak | Everyone with a longest streak above 0, plus you |
| ⚡ XP | Total XP (10 per correct answer, doubled on Comeback days) | Current streak | Everyone with XP, plus you |

- **Scope:** *Everyone* ranks all learners; *Friends* ranks you and the people you are friends with.
- **Ranks:** equal scores (including the tiebreak) share a rank, so positions go 1, 2, 2, 4.
- **Size:** the top 20 are listed. If you tie with others you are shown first among them, so you are always in the list when your rank is 20 or better. Your own rank always shows in the pinned "You're #N" bar, with how far you are from the person just above you.
- **Example:** on Python · Beginner, Ravi scored 2/5 on lesson 1 and 5/5 on lesson 2, so he has 7 points. Amy scored 5/5 on lesson 1 only, so she has 5 points. Ravi ranks above Amy, and Amy can pass him by playing lesson 2 or replaying lessons for a better score.
- Viewing a leaderboard never changes anyone's streak or freezes.

## API reference

FastAPI also shows every endpoint at `/api/docs`. All endpoints except register, login, tracks, leaderboard and push key need `Authorization: Bearer <token>`.

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/auth/register` | `{username, email, password, displayName, timezone, inviteCode?}` → `{token, user}` |
| POST | `/api/auth/login` | `{login, password}` (username or email) → `{token, user}` |
| GET | `/api/me` | Current user |
| GET | `/api/tracks` | Courses and levels |
| POST | `/api/me/level` | `{track, level}` choose course and level |
| GET | `/api/progress` | Per-level progress |
| GET | `/api/lessons?track=&level=` | Lesson list with unlocked / done / best score |
| GET | `/api/lessons/:id` | Notes and questions (no answers) |
| POST | `/api/lessons/:id/check` | `{index, answer}` → correct?, answer, explanation |
| POST | `/api/lessons/:id/complete` | `{answers: [...]}` → score, coins, XP, new streak status |
| GET | `/api/history`, `/api/history/:id` | Past attempts / one attempt with all questions |
| GET | `/api/streak` | Full streak status (streak, freezes, calendar, repair, milestones, events) |
| POST | `/api/streak/repair` | `{method: "paid"}` Instant Repair |
| GET / PUT | `/api/settings` | `{reminderTime, timezone, notificationsOn, displayName}` |
| GET | `/api/notifications`, POST `/api/notifications/read` | Inbox |
| GET | `/api/push/key`, POST `/api/push/subscribe` | Web Push setup |
| GET | `/api/friends`, POST `/api/friends/accept` | Friend Streaks, leaderboard, invites |
| GET | `/api/leaderboards?board=&scope=&track=&level=` | Ranked board. `board`: `streak`, `level`, `longest`, `xp`. `scope`: `global` or `friends`. `track` and `level` apply to the level board → `{rows: [{rank, name, value, streak, badge, me}], me: {rank, value, inTop, ahead: {name, value}}, total}` |
| GET | `/api/leaderboard` | Public Hall of Fame and top streaks |
| GET | `/api/profile` | Badges and stats |
| POST | `/api/dev/*` | Time travel, coins, run reminders (only with `DEV_TOOLS=1`) |

## Adding lessons

Lessons live in `app/content/python.json` and `app/content/cpp.json`. Each lesson is an object:

```json
{
  "id": "py-b4", "title": "Strings", "topic": "slicing and methods",
  "notesBefore": [{ "text": "Use `len(s)` for length.", "code": "len(\"hi\")  # 2" }],
  "questions": [
    { "type": "mc", "prompt": "What is `\"abc\"[1]`?", "options": ["a", "b", "c", "Error"], "answer": 1, "explain": "Index 1 is the 2nd character." },
    { "type": "fill", "prompt": "Make it upper case.", "code": "\"hi\".____()", "answer": ["upper"], "explain": "`str.upper()`" }
  ],
  "notesAfter": [{ "text": "Strings are immutable." }]
}
```

Add it to the right level array, restart the server, and it appears on the lesson path.

## Troubleshooting

| Problem | Fix |
|---|---|
| Port 3000 in use | `uvicorn app.main:app --port 4000` |
| Everyone got logged out | `JWT_SECRET` changed, or the database was deleted; log in again |
| No push notifications | Use localhost or HTTPS, allow notifications in the browser, then tap *Enable* in Settings |
| Start over with a clean database | Stop the server and delete the `data/` folder |
| Is the online version saving data? | Open `/api/health`; `"db":"turso"` means data is stored permanently |

## Notes
- Web Push works on `localhost` and on any HTTPS deployment. On iPhone it works when the app is added to the Home Screen (iOS 16.4+). Everywhere else, the in-app inbox and banners still work.
- Changing the app icon isn't possible for an installed web app, so the Streak Society reward swaps the browser/tab icon (favicon) to the golden version instead.
- Paid Repair uses in-app coins only. No real payments are involved.
