# Step 2: How it works

Read this with the app running (step 1, part 5). You will try things, not only read.

## 1. The big picture

| Part | Job | Where |
|---|---|---|
| **Screens** | Show buttons and text on the phone | `public/` (JavaScript) |
| **Server** | Decides and checks everything | `app/` (Python, FastAPI) |
| **Database** | Remembers everything | A SQLite file, with a copy in Turso when online |

Think of a restaurant. The **screens** are the table and the menu. The **server** is the waiter and the kitchen. The **database** is the store room. Guests never walk into the store room: they ask the waiter. An **API** is the list of things you may ask the waiter.

The screens are still JavaScript because web browsers can't run Python.

## 2. APIs

### What an API call looks like

Every call has an **address** and a **method**:

| Method | Means | Example |
|---|---|---|
| `GET` | Give me something | `GET /api/streak`: show my streak |
| `POST` | Here is something new, please handle it | `POST /api/auth/login`: here are my name and password |
| `PUT` | Change something | `PUT /api/settings`: change my reminder time |

The answer comes with a number: `200` means it worked, `400` you sent something wrong, `401` you are not logged in, `404` it doesn't exist, `500` the server has a mistake.

### Try it: call an API yourself

FastAPI makes a test page for you. Open <http://localhost:3000/api/docs>.

1. Click **GET /api/tracks**, then **Try it out**, then **Execute**. You see the courses in JSON, a simple text format for data.
2. Click **GET /api/me** and execute it. You get `401`, because the server doesn't know who you are.
3. Click **POST /api/auth/login**, then **Try it out**. Type the name and password you signed up with, and execute:

   ```json
   { "login": "your-name", "password": "your-password" }
   ```

4. In the answer, copy the long text after `"token":`, without the quotes.
5. Click **Authorize** at the top, paste the token, and confirm.
6. Execute **GET /api/me** again. Now you see your own account.

You have just done by hand what the app does on every phone.

### How an API is written

This is all the code behind `GET /api/me`, in `app/main.py`:

`app/main.py`:

```python
@app.get("/api/me")
async def me(uid: UserId):
    return reply({"user": _public(_user(uid))})
```

- `@app.get("/api/me")` is the method and the address.
- `uid: UserId` makes FastAPI check the login first. Without a login, this function never runs.
- `reply(...)` sends the answer.

### Make your own API

Let's add one that counts the students. In `app/main.py`, find the line `# ---------- Login ----------` and add this **above** it:

```python
@app.get("/api/stats")
async def stats():
    row = db.get("SELECT COUNT(*) AS n FROM users")
    return reply({"students": row["n"]})
```

Save, stop the app, start it again, and open <http://localhost:3000/api/stats>. You should see `{"students":1}`.

It must be above that line, and not at the end of the file, because the last address in the file answers "Not found" to everything that is left over.

## 3. The database

### The basic idea

A database is a set of **tables**, like sheets in Excel. A **row** is one thing, a **column** is one fact about it.

| Table | One row is |
|---|---|
| `users` | One student: name, streak, coins |
| `daily_log` | One student on one day |
| `lesson_attempts` | One finished lesson, with the answers |
| `level_progress` | One student's best scores in one level |
| `friendships`, `badges`, `notifications` | A friendship, a badge, a message |
| `push_subscriptions`, `kv` | Phones that get reminders; the app's own secrets |

Each student has a number, the `id`. It is called the **primary key**, because no two students share it. Other tables store that number in a column called `user_id`. That is how the database knows whose lesson it is, and it is called a **foreign key**.

### How the database is set up

**You don't have to do anything.** When the app starts, it reads `app/schema.sql` and creates every table that is missing. On your computer the database is one file: `data/dualigosoft.db`. Online, the same tables are made in Turso.

This is what one table looks like in `app/schema.sql`:

```sql
CREATE TABLE IF NOT EXISTS daily_log (
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date        TEXT NOT NULL,
  status      TEXT NOT NULL,
  tasks       INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, date)
);
```

The last line is clever: one student can have only **one** row for each day, so nobody can raise their streak twice in a day.

### Try it: look inside

Open a second terminal in VS Code. On Windows, write `py` instead of `python3`.

```
python3 -m sqlite3 data/dualigosoft.db "SELECT username, current_streak, coins FROM users"
```

You see every student with their streak and coins. That sentence is **SQL**, the language of databases:

| SQL | Means |
|---|---|
| `SELECT username, coins FROM users` | Show these columns of this table |
| `… WHERE coins > 50` | Only rows where this is true |
| `… ORDER BY xp DESC LIMIT 20` | Sort from high to low and take the first 20 |
| `SELECT COUNT(*) FROM users` | Count the rows |

`SELECT` only looks and can't break anything.

### How Python uses it

```python
db.get("SELECT * FROM users WHERE id = ?", user_id)           # one row
db.all("SELECT name FROM users")                              # all rows
db.insert("badges", user_id=5, badge="hall_of_fame")          # a new row
db.run("UPDATE users SET coins = ? WHERE id = ?", 100, 5)     # change rows
```

Always use `?` and give the value after it. Never glue text from a student into the SQL yourself, because someone could then type SQL into a text box and read other people's data.

To start again with an empty database, stop the app and delete the `data` folder.

## 4. Logging in

A password is never stored. The server keeps a scrambled version that can be checked, but not turned back. After a correct password the student gets a **token**, like a wristband at an event:

`app/auth.py`:

```python
def sign(user) -> str:
    now = int(time.time())
    return jwt.encode({"sub": str(user["id"]), "username": user["username"], "iat": now, "exp": now + _ttl_seconds()}, _secret, ALGORITHM)
```

It says who the student is (`sub`) and until when it is valid (`exp`), and the server signs it with a secret only it knows. This signed form is called **JWS**. If someone changes one letter, the signature no longer fits and the server refuses it.

## 5. Follow one click: finishing a lesson

Open `app/main.py` and find `async def complete`. This happens, in order:

1. The browser sends the 5 answers.
2. The server marks them. The browser learns each right answer only after the student has answered.
3. It saves the lesson:

`app/main.py`:

```python
attempt = db.insert("lesson_attempts", user_id=uid, track=l["track"], level=l["level"], lesson_id=l["id"], score=score,
                    total=len(graded), answers_json=json.dumps(graded, ensure_ascii=False), local_date=today)
r = streak.complete_task(uid, score)
db.run("UPDATE lesson_attempts SET coins_earned = ?, xp_earned = ? WHERE id = ?", r["coins"], r["xp"], attempt)
```

4. The streak rules run (`app/streak.py`).
5. Friends get a message.
6. The score, coins and new streak go back to the phone.

Steps 3 to 5 are inside `with db.tx():`, which means "all or nothing". If something fails halfway, nothing is saved, so nobody gets coins without a lesson.

## 6. The streak rules

All numbers are at the top of `app/streak.py`, so they are easy to change:

`app/streak.py`:

```python
COINS_PER_TASK = 10
XP_PER_CORRECT = 10
REPAIR_COST = 100
REPAIR_TASKS = 2
MAX_FREEZES = 3
WEEKLY_GOAL = 5     # lessons per ISO week to earn a bonus freeze
LAPSE_DAYS = 7      # inactive days before a student counts as "lapsed"
```

And this is the heart of it:

`app/streak.py`:

```python
before = u["current_streak"]
continues = before > 0 and u["streak_through_date"] == T.add_days(today, -1)
u["current_streak"] = before + 1 if continues else 1
u["streak_through_date"] = u["last_completed_date"] = today
u["total_days"] += 1
u["longest_streak"] = max(u["longest_streak"], u["current_streak"])
```

In words: if the streak was alive and yesterday was covered, add 1. Otherwise start at 1. It runs only for the **first** lesson of a day. The server uses the student's own timezone and never the clock of their phone.

## 7. Add a lesson

Open `app/content/python.json`. Copy a whole lesson, from its `{` to the matching `}`, and paste it after the last lesson of that level, with a comma between them. Then change:

| Field | Meaning |
|---|---|
| `id` | A new, unique name, such as `py-b4` |
| `notesBefore`, `notesAfter` | Short notes before and after the questions |
| `"type": "mc"` | Multiple choice. `answer` is the number of the right option, **counting from 0** |
| `"type": "fill"` | The student types. `answer` is a list of accepted texts |
| `explain` | Shown after answering |

Restart the app to see it.

**Next:** [Step 3, put it online](../DEPLOY.md)
