# Put DualigoSoft online for free

This puts the app on the internet at an address like `https://dualigosoft.onrender.com` that your students can open on any phone or computer. It uses two free services. Neither needs a credit card.

| Service | What it does | Free plan |
|---|---|---|
| **[Turso](https://turso.tech)** | Stores accounts, streaks, lesson history and leaderboards permanently | 5 GB storage, plenty for a class |
| **[Render](https://render.com)** | Runs the app | 750 hours/month, enough for 24/7 |

Why both: Render's free server wipes its own disk whenever it restarts or goes to sleep. Without Turso, every student's account would disappear after 15 minutes of nobody using the app.

Total time: about 10 minutes.

---

## Step 1: Create the database on Turso (4 minutes)

1. Go to <https://turso.tech> and click **Sign up**. Signing in with GitHub is easiest.
2. In the dashboard, click **Create Database**.
   - Name: `dualigosoft`
   - Location: pick the one closest to your students (e.g. **Mumbai / ap-south-1** for India)
   - Click **Create Database**.
3. Open the new database and copy its **URL**. It looks like `libsql://dualigosoft-yourname.turso.io`. Keep it in a notepad.
4. Click **Create Token** (or *Generate Token*), choose **Read & Write** and **no expiration**, and copy the long token. Keep it in the notepad too. **Treat this token like a password: don't share it with anyone.**

## Step 2: Deploy the app on Render (5 minutes)

1. Go to <https://render.com> and **Sign up with GitHub**. Allow Render to see your `DualingoSoft` repository when it asks.
2. Open this link: <https://render.com/deploy?repo=https://github.com/Neethu-Sathyan/DualingoSoft>
3. Render reads the `render.yaml` file in your repo and shows one service called **dualigosoft** on the **Free** plan. Give the blueprint any name, then fill in the two boxes:
   - `TURSO_DATABASE_URL`: paste the URL from step 1.3
   - `TURSO_AUTH_TOKEN`: paste the token from step 1.4
4. Click **Apply** (or **Deploy Blueprint**). The first build takes 3 to 5 minutes.
5. When it says **Live**, click the address at the top (e.g. `https://dualigosoft.onrender.com`).

## Step 3: Check it works (1 minute)

1. Open `https://YOUR-ADDRESS.onrender.com/api/health`. You should see `"ok":true` and `"db":"turso"`.
   - If it says `"db":"sqlite"`, the Turso values weren't saved. In Render go to **Environment**, add them, and click **Save, rebuild and deploy**.
2. Open the main address, sign up as a test student, and finish a lesson.
3. In Render click **Manual Deploy → Restart service**, then log in again. If your account and streak are still there, the data is being saved permanently. ✅

## Step 4: Share with your students

Send them the address (e.g. `https://dualigosoft.onrender.com`). On phones they can tap **Share → Add to Home Screen** (iPhone) or **⋮ → Install app** (Android) so it opens like a normal app.

To have students follow each other on the leaderboard, ask them to share their invite link from the **Friends** tab, or have everyone add one class account (e.g. yours) as a friend.

---

## Good to know about the free plan

- **The first visit after a quiet period is slow.** Render's free server sleeps after 15 minutes without visitors and takes about a minute to wake up. Nothing is lost; it's just slow once.
  - To keep it awake, create a free monitor at <https://uptimerobot.com> that opens `https://YOUR-ADDRESS.onrender.com/api/health` every 10 minutes. One always-on free service fits inside Render's 750 free hours a month.
- **Reminders and push notifications only go out while the server is awake.** The UptimeRobot monitor above fixes that too.
- **Updates go live automatically.** Every time new code is merged into `main` on GitHub, Render redeploys within a few minutes. Student data stays in Turso.
- **Don't add `DEV_TOOLS=1` on Render.** That turns on time travel for everyone.

## If something goes wrong

| Problem | Fix |
|---|---|
| Build fails with `node:sqlite` or Node version errors | In Render → **Environment**, make sure `NODE_VERSION` is `22.13.1` or newer |
| `/api/health` shows `"db":"sqlite"` | `TURSO_DATABASE_URL` is missing; add it under **Environment** and redeploy |
| Log shows `401` or `Unauthorized` from Turso | The token is wrong or expired; create a new one in Turso and update `TURSO_AUTH_TOKEN` |
| Everyone got logged out | `JWT_SECRET` changed; that's expected after you edit it. Students just log in again |
| Page takes a minute to open | The free server was asleep; see the UptimeRobot tip above |
