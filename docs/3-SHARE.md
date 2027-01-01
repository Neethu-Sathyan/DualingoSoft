# Step 4: Share it

## Show it to people in the same room

You can do this before the app is online. Your computer and their phones must use the same Wi-Fi.

1. Start the app so that other devices can reach it:
   - Mac: `uvicorn app.main:app --host 0.0.0.0 --port 3000`
   - Windows: `.venv\Scripts\python -m uvicorn app.main:app --host 0.0.0.0 --port 3000`
2. Find your computer's address on the Wi-Fi:
   - Mac: `ipconfig getifaddr en0`
   - Windows: `ipconfig`, then look for **IPv4 Address**
3. On the phones open `http://THAT-ADDRESS:3000`, for example `http://192.168.1.20:3000`.

If your computer asks whether to allow connections, say yes. School networks sometimes block this. It works only while your computer is on, and phone notifications don't work this way. Leave out `DEV_TOOLS` here, or anyone could move the clock.

## Share it with your students

First put it online ([step 3](../DEPLOY.md)). Then share the **Netlify** address, such as `https://your-name.netlify.app`. Students don't need the Render or Turso address.

- **Link:** paste it into your class group or Google Classroom.
- **QR code:** open the address in Chrome, click the share icon in the address bar and choose **Create QR code**. Put it on the board.

A message you can copy:

```
Learn Python and C++ in 2 minutes a day 🔥
1. Open https://your-name.netlify.app
2. Tap Sign up. Choose your own username and password
3. Pick a course and finish your first lesson
Keep it on your phone:
   iPhone: Share > Add to Home Screen
   Android: menu (3 dots) > Install app
```

### The first day

- The free server can handle about **85 sign-ups a minute**, so 1,000 students need about 12 minutes. Let one class start after the other.
- Students stay logged in for 30 days. Once logged in, 1,000 can learn at the same time.
- Open the app yourself a few minutes before the lesson, in case the free server is asleep.
- There is **no "forgot password" button**. Ask students to write their password down.

### Friends and leaderboard

Every student has an invite link in the **Friends** tab. Opening it makes two students friends, and the sender earns a streak freeze. The **Ranks** tab shows the first 20 students and everyone's own rank.

## Share the code with another teacher

Send them <https://github.com/Neethu-Sathyan/DualingoSoft>. They can copy it with GitHub's **Fork** button and follow the same steps with their own accounts.

Good to know: the repository is **public**, so curious students can find the answers in `app/content/`. To hide it, open the repository on GitHub and choose **Settings → General → Danger Zone → Change visibility → Private**. Render and Netlify keep working as long as they have access to the repository.

## Never share these

- The Turso token and `JWT_SECRET`. They open all student data.
- The `data` folder. It holds the accounts.

If a token does get out, create a new one in Turso, put it in Render, and delete the old one.
