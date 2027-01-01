# Step 3: Put DualigoSoft online for free

Your students open an address like `https://dualigosoft.netlify.app` on any phone or computer. Three free services work together, and none should ask for a credit card.

| Service | What it does | Free plan |
|---|---|---|
| **[Netlify](https://netlify.com)** | Delivers the screens students open | 300 credits a month |
| **[Render](https://render.com)** | Runs the Python (FastAPI) server | 750 hours a month, enough for 24/7 |
| **[Turso](https://turso.tech)** | Keeps accounts, streaks and history permanently (SQLite) | 5 GB storage |

**Why isn't everything on Netlify?** The students only ever see the Netlify address, so for them it *is* all on Netlify. Behind it:

- Netlify can show screens, but it **can't run Python**. Its servers run JavaScript only. So the Python server runs on Render.
- Render's free server **forgets its files** whenever it restarts. So the database lives in Turso, which keeps SQLite data safely.

```
Student's phone  →  Netlify (screens)
       ↓
Render (Python server, your APIs)  →  Turso (database)
```

Total time: about 15 minutes. Do the steps in this order. The Python version must be in the `main` branch on GitHub first (push it from VS Code, see [docs/1-VS-CODE.md](docs/1-VS-CODE.md)), because Render and Netlify read the code from there.

Button names on these websites change now and then. If a name differs a little, pick the closest one.

> **Was the old (Node.js) version already online?** In Render, open the old `dualigosoft` service and choose **Settings → Suspend service** before step 2. The old version doesn't know about the new one, and both must not write to the same database. Use the same Turso database again: accounts, passwords and streaks carry over.

---

## Step 1: Create the database on Turso (4 minutes)

Skip this if you already have one.

1. Go to <https://turso.tech> and click **Sign up**. Signing in with GitHub is easiest.
2. Click **Create Database**. If you are asked for a type, choose **libSQL**. Name it `dualigosoft` and pick the location closest to your **Render region** (step 2), because the two talk to each other all the time.
3. Open the new database and copy its **URL**. It looks like `libsql://dualigosoft-yourname.turso.io`. Keep it in a notepad.
4. Click **Create Token**, choose **Read & Write** and **no expiration**, and copy the long token. **Treat this token like a password: don't share it with anyone.**

## Step 2: Start the server on Render (5 minutes)

1. Go to <https://render.com> and **sign up with GitHub**. Allow Render to see your `DualingoSoft` repository when it asks.
2. Open <https://render.com/deploy?repo=https://github.com/Neethu-Sathyan/DualingoSoft>.
3. Render shows one service called **dualigosoft-api** on the **Free** plan. Fill in the two boxes:
   - `TURSO_DATABASE_URL`: the URL from step 1
   - `TURSO_AUTH_TOKEN`: the token from step 1

   If the link doesn't work, choose **New → Blueprint** in the Render dashboard, click **Connect** next to `DualingoSoft`, and continue here.

4. Click **Deploy Blueprint** (or **Apply**). The first build takes a few minutes.
5. When it says **Live**, copy the address at the top, for example `https://dualigosoft-api.onrender.com`. You need it in step 3.
6. Check it: open that address with `/api/health` at the end. You should see `"ok":true`, `"db":"turso"` and `"saving":true`.

## Step 3: Put the screens on Netlify (4 minutes)

1. Go to <https://netlify.com> and **sign up with GitHub**.
2. Choose **Add new project → Import an existing project → GitHub** and pick `DualingoSoft`. Netlify reads the build settings from `netlify.toml`, so leave them as they are.
3. Before you deploy, add one **environment variable**:
   - Key: `API_URL`
   - Value: the Render address from step 2, for example `https://dualigosoft-api.onrender.com`

   If you don't see a place for it, deploy anyway: the first deploy stops with `set API_URL`. Then add the variable under **Project configuration → Environment variables** and choose **Deploys → Trigger deploy**.

4. Click **Deploy**. After a minute you get an address like `https://something.netlify.app`. You can change the name under **Project configuration → Change project name**.

## Step 4: Check that data is kept (2 minutes)

1. Open the Netlify address, sign up as a test student and finish a lesson.
2. In Render choose **Manual Deploy → Restart service**. Wait for **Live**.
3. Open the app again. If your streak is still there, data is being kept permanently. ✅

## Step 5: Keep the server awake (2 minutes, recommended)

Render's free server sleeps after 15 minutes without visitors and then needs a minute or more to wake up. Create a free monitor at <https://uptimerobot.com> that opens `https://YOUR-RENDER-ADDRESS/api/health` every 10 minutes. Without it, the first student waits, and reminders don't go out while the server sleeps.

## Step 6: Share with your students

The full guide is in [docs/3-SHARE.md](docs/3-SHARE.md). In short:

Send them the **Netlify** address. On phones they can tap **Share → Add to Home Screen** (iPhone) or **⋮ → Install app** (Android).

**First day with many students:** the free server can handle about 85 sign-ups or logins a minute, so 1,000 students need about 12 minutes. Spread them over a few classes. After that they stay logged in for 30 days, and 1,000 can learn at the same time. See "How many students can use it at once" in [docs/REFERENCE.md](docs/REFERENCE.md).

---

## What uses up the free plans

Estimates for 1,000 students who each do 3 lessons a day:

| Limit | Estimated use | What happens at the limit |
|---|---|---|
| Netlify: 300 credits a month | About 75 for visits, plus **15 for every update of the live site** | The site is paused until next month. Keep it to 10 or fewer updates a month |
| Render: 5 GB of traffic a month | About 2 GB | The server is paused until next month |
| Render: 750 hours a month | 744 when always awake | Don't run a second free service in the same workspace |
| Turso: 10 million rows written a month | About 1 to 2 million | New changes can't be saved until next month or an upgrade |
| Turso: 5 GB storage | About 0.1 GB more every month | Same |

Look at the usage page of each service now and then. Plans and limits can change.

Starting the server takes longer as history grows, because it first downloads all data from Turso. With 1,000 students and a month of history this took 18 seconds in our test.

## Good to know

- **Updates go live by themselves** when you push to GitHub. During an update, students may see "try again in a minute" for a short time.
- **Inactive students:** after 180 days without using the app, a student's data is deleted for good (see [docs/REFERENCE.md](docs/REFERENCE.md)).
- **Don't add `DEV_TOOLS=1` on Render.** That turns on time travel for everyone.

## If something goes wrong

| Problem | Fix |
|---|---|
| Netlify build says `set API_URL` | Add the variable from step 3, then **Deploys → Trigger deploy** |
| App says "Could not reach the server" | Open the Render address with `/api/health`. If that works, check that `API_URL` in Netlify is exactly that address, then deploy again |
| `/api/health` shows `"db":"sqlite"` | `TURSO_DATABASE_URL` is missing in Render → **Environment** |
| `/api/health` shows `"saving":false` | Turso can't be reached or refuses the token. See **Logs** in Render; create a new token if it says 401 |
| Render's log shows HTTP 401 and the server doesn't start | The Turso token is wrong or expired; create a new one and update `TURSO_AUTH_TOKEN` |
| `/api/health` answers 503 | A second server is using the same database. Keep only one running, then restart it |
| Everyone got logged out | `JWT_SECRET` changed. Students log in again |
| "Many students are logging in right now" | Wait a minute and try again |
| Reminders stopped after moving to a new address | Each student taps **Enable** again in Settings |
