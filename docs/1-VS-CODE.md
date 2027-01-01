# Step 1: Run it and push it from VS Code

At the end of this page the app runs on your computer and the code is on GitHub. It takes about 30 minutes the first time.

Lines in a grey box are **commands**. Copy one line at a time, paste it into the VS Code terminal and press Enter.

## 1. Install three free programs

| Program | Where | Check |
|---|---|---|
| **VS Code** | <https://code.visualstudio.com> | It opens |
| **Python 3.13** | <https://www.python.org/downloads/> (on Windows, tick **Add Python to PATH**) | `python3 --version` on Mac, `py --version` on Windows |
| **Git** | Windows: <https://git-scm.com>. Mac: type `git --version` in a terminal and accept the installation if it asks | `git --version` |

To open a terminal in VS Code, choose **Terminal → New Terminal** in the menu. After installing something, close VS Code and open it again.

Tell Git who you are. This is the name shown next to your changes, and you do it only once:

```
git config --global user.name "Your Name"
git config --global user.email "the-email-of-your-github-account"
```

Your repository is public, so that email becomes visible in it. If you'd rather hide it, use the `…@users.noreply.github.com` address from GitHub → **Settings → Emails**.

## 2. Copy your GitHub repository to your computer

This copy is called a **clone**. Changes you make in it can be sent back to GitHub.

1. In VS Code press **Cmd + Shift + P** (Mac) or **Ctrl + Shift + P** (Windows). A search box opens, called the Command Palette.
2. Type `Git: Clone`, press Enter and choose **Clone from GitHub**.
3. Sign in to GitHub in the browser when asked, and return to VS Code.
4. Choose **Neethu-Sathyan/DualingoSoft** and pick a place for it, for example your Documents folder.
5. Click **Open** when VS Code offers it. If it asks whether you trust the authors, choose yes: it is your own code.

The old Node.js files are already gone. You see `public`, `README.md` and a few others.

Already have an older DualingoSoft folder on your computer? Leave it alone and make this new clone in a different place.

## 3. Put the Python files into the clone

1. Download `dualingosoft-python.zip` and unpack it. On a Mac, double-click it. On Windows, right-click it and choose **Extract All**.
2. In VS Code open **Terminal → New Terminal**. It opens in your DualingoSoft folder.
3. Copy everything in, replacing the older files.

**Mac** (if the unpacked folder is in Downloads):

```
cp -R ~/Downloads/dualingosoft-python/. .
```

**Windows:**

```
robocopy "$HOME\Downloads\dualingosoft-python\dualingosoft-python" . /E
```

Use the command instead of dragging, because dragging misses hidden files such as `.gitignore`. That file keeps your private database from being sent to GitHub.

You should now see the folders `app`, `docs` and `tests` on the left. If the command says the folder doesn't exist, check where you unpacked the ZIP and change the path.

## 4. Install what the app needs

Do this once.

**Mac:**

```
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
```

**Windows:**

```
py -m venv .venv
.venv\Scripts\python -m pip install -r requirements-dev.txt
```

`.venv` is a private toolbox for this app. The last line fills it with FastAPI and the other tools. If VS Code asks whether to use this new environment, choose **Yes**.

## 5. Run the app

**With a button:**

1. Install the **Python** extension if VS Code suggests it (or search for it in the Extensions view).
2. Open the Command Palette, type `Python: Select Interpreter` and choose the one with `.venv` in its name.
3. Press **F5**. If it asks, choose **Run DualigoSoft (with time machine)**.

**Or with a command:**

Mac:

```
DEV_TOOLS=1 uvicorn app.main:app --port 3000
```

Windows:

```
$env:DEV_TOOLS = "1"
.venv\Scripts\python -m uvicorn app.main:app --port 3000
```

When you see `DualigoSoft is ready`, open <http://localhost:3000>, sign up and do a lesson. To stop the app, click the terminal and press **Control + C**.

**Try a streak without waiting for days:** in the app open **Settings → Developer tools** and press **+1 day**.

## 6. Check that everything works

Stop the app first, then:

- Mac: `python -m pytest`
- Windows: `.venv\Scripts\python -m pytest`

After about 20 seconds the last line should say `37 passed`.

## 7. Push the code to GitHub

"Push" means: send my changes to GitHub. It has three small parts.

1. Click the **Source Control** icon on the left (three dots joined by lines). You see a list of changed files.
   **Look at it first:** there must be no `.venv`, no `data` and no file ending in `.db`. If you see them, the hidden `.gitignore` is missing; repeat part 3.
2. **Stage:** move the mouse over **Changes** and click **+**. This selects all files.
3. **Commit:** type a short message in the box, such as `Python version`, and click **Commit**. This saves a snapshot on your computer.
4. **Push:** click **Sync Changes**. This sends the snapshot to GitHub.

Open <https://github.com/Neethu-Sathyan/DualingoSoft> and refresh. You should see `app`, `docs` and `tests`. 🎉

The same with commands, if you prefer:

```
git add .
git commit -m "Python version"
git push
```

## Every time you change something later

1. Change a file and save it.
2. Run the app and look at it.
3. Run the tests.
4. Stage, commit, sync. If the app is online, it updates by itself a few minutes later.

## If something goes wrong

| You see | Do this |
|---|---|
| `command not found: python3`, or `py` is not recognized | Install Python, then close and reopen VS Code |
| `command not found: uvicorn` (Mac) | Run `source .venv/bin/activate` first. You need it in every new terminal |
| `No such file or directory: requirements-dev.txt` | Part 3 didn't work, or VS Code has the wrong folder open. Use **File → Open Folder** and choose DualingoSoft |
| `address already in use` | The app is already running in another terminal. Stop it there, or use `--port 4000` |
| `Please tell me who you are` when committing | Do the two `git config` lines in part 1 |
| The push is refused: `fetch first` or `rejected` | GitHub has something newer. Click **Sync Changes**, or run `git pull` and push again |
| `Permission denied` or `403` when pushing | VS Code is signed in to a different GitHub account. Click the person icon at the bottom left, sign out and sign in again |

**Next:** [Step 2, how it works](2-HOW-IT-WORKS.md)
