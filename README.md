# 🔥 DualigoSoft

An app that teaches **Python** and **C++** in 2-minute lessons, with daily streaks, friends and leaderboards. The server is written in **Python** with **FastAPI**. The database is **SQLite**.

## Start here

Follow these in order. No experience needed.

| Step | Guide | You will |
|---|---|---|
| 1 | [Run it and push it from VS Code](docs/1-VS-CODE.md) | Start the app on your computer and send the code to GitHub |
| 2 | [How it works: APIs and database](docs/2-HOW-IT-WORKS.md) | Understand the code, try an API, look inside the database, make your own API |
| 3 | [Put it online for free](DEPLOY.md) | Get an address that works on every phone |
| 4 | [Share it with students](docs/3-SHARE.md) | Invite a class without trouble on the first day |

All rules, tables and API addresses are in the [reference](docs/REFERENCE.md).

## Quick start

For those who have done this before (Python 3.12 or newer):

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
DEV_TOOLS=1 uvicorn app.main:app --port 3000
```

Then open <http://localhost:3000>. Windows commands are in [step 1](docs/1-VS-CODE.md).

## What is in each folder

| Folder or file | What it is |
|---|---|
| `app/` | The server, in Python. Start reading in `app/main.py` |
| `app/content/` | The lessons and questions |
| `public/` | The screens. Browsers only run JavaScript, so this part is not Python |
| `tests/` | Checks that everything still works |
| `docs/` | The guides |
| `loadtest/` | Pretends to be 1,000 students |
| `netlify.toml`, `render.yaml`, `scripts/` | Settings for putting it online |
