const path = require('path');
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const { db, tx } = require('./db');
const T = require('./time');
const clock = require('./clock');
const { sign, requireAuth } = require('./auth');
const streak = require('./streak');
const content = require('./content');
const friends = require('./friends');
const notifyMod = require('./notify');
const reminders = require('./reminders');
const leaderboard = require('./leaderboard');

const app = express();
app.use(express.json({ limit: '100kb' }));
app.use(express.static(path.join(__dirname, '..', 'public'), { extensions: ['html'] }));

const wrap = (fn) => (req, res) => {
  try {
    const out = fn(req, res);
    if (out !== undefined) res.json(out);
  } catch (e) {
    if (!e.status) console.error(e);
    res.status(e.status || 500).json({ error: e.status ? e.message : 'Something went wrong.' });
  }
};
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });

function publicUser(u) {
  return {
    id: u.id, username: u.username, email: u.email, displayName: u.display_name,
    timezone: u.timezone, reminderTime: u.reminder_time, notificationsOn: !!u.notifications_on,
    track: u.track, level: u.level, inviteCode: u.invite_code, createdAt: u.created_at,
  };
}
const me = (id) => db.prepare('SELECT * FROM users WHERE id = ?').get(id);
const newInviteCode = () => crypto.randomBytes(4).toString('hex').toUpperCase();

// ---------- Health (used by the host to check the app is up) ----------
app.get('/api/health', wrap(() => {
  const n = db.prepare('SELECT COUNT(*) n FROM users').get().n;
  return { ok: true, db: db.mode, users: n, time: clock.now().toISOString() };
}));

// ---------- Auth ----------
app.post('/api/auth/register', wrap((req) => {
  const { username, email, password, displayName, timezone, inviteCode } = req.body || {};
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(username || '')) throw bad('Username: 3-20 letters, numbers or _.');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email || '')) throw bad('Please enter a valid email.');
  if (!password || password.length < 6) throw bad('Password must be at least 6 characters.');
  const tz = T.isValidTz(timezone) ? timezone : 'UTC';
  if (db.prepare('SELECT 1 FROM users WHERE username = ? OR email = ?').get(username, email)) throw bad('That username or email is already registered.', 409);
  const hash = bcrypt.hashSync(password, 10);
  const user = tx(() => {
    const r = db.prepare(`INSERT INTO users (username, email, password_hash, display_name, timezone, invite_code, created_local_date, freeze_week)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(username, email, hash, (displayName || username).slice(0, 40), tz, newInviteCode(), T.localDate(tz), T.isoWeek(T.localDate(tz)));
    const id = Number(r.lastInsertRowid);
    if (inviteCode) { try { friends.acceptInvite(id, inviteCode); } catch { /* bad code: ignore at signup */ } }
    return me(id);
  });
  return { token: sign(user), user: publicUser(user) };
}));

app.post('/api/auth/login', wrap((req) => {
  const { login, password } = req.body || {};
  const u = db.prepare('SELECT * FROM users WHERE username = ? OR email = ?').get(login || '', login || '');
  if (!u || !bcrypt.compareSync(password || '', u.password_hash)) throw bad('Wrong username/email or password.', 401);
  return { token: sign(u), user: publicUser(u) };
}));

app.get('/api/me', requireAuth, wrap((req) => ({ user: publicUser(me(req.userId)) })));

// ---------- Courses & level selection ----------
app.get('/api/tracks', wrap(() => ({ tracks: content.TRACKS, levels: content.LEVELS })));

app.post('/api/me/level', requireAuth, wrap((req) => {
  const { track, level } = req.body || {};
  if (!content.isTrack(track) || !content.isLevel(level)) throw bad('Pick a course and a level.');
  db.prepare('UPDATE users SET track = ?, level = ? WHERE id = ?').run(track, level, req.userId);
  db.prepare('INSERT OR IGNORE INTO level_progress (user_id, track, level) VALUES (?, ?, ?)').run(req.userId, track, level);
  return { user: publicUser(me(req.userId)) };
}));

app.get('/api/progress', requireAuth, wrap((req) => {
  const rows = db.prepare('SELECT * FROM level_progress WHERE user_id = ? ORDER BY started_at').all(req.userId);
  return {
    levels: rows.map((r) => ({
      track: r.track, level: r.level, startedAt: r.started_at, lessonsDone: r.lessons_done,
      totalLessons: content.lessonsFor(r.track, r.level).length, bestScores: JSON.parse(r.best_scores),
    })),
  };
}));

app.get('/api/lessons', requireAuth, wrap((req) => {
  const u = me(req.userId);
  const track = req.query.track || u.track, level = req.query.level || u.level;
  if (!content.isTrack(track) || !content.isLevel(level)) throw bad('Pick a course and a level first.');
  const prog = db.prepare('SELECT best_scores FROM level_progress WHERE user_id = ? AND track = ? AND level = ?').get(req.userId, track, level);
  const best = prog ? JSON.parse(prog.best_scores) : {};
  const lessons = content.lessonsFor(track, level);
  return {
    track, level,
    lessons: lessons.map((l, i) => ({
      id: l.id, title: l.title, topic: l.topic, questions: l.questions.length,
      best: best[l.id] ?? null, done: l.id in best,
      // a lesson unlocks when the previous one has been completed once
      unlocked: i === 0 || lessons[i - 1].id in best,
    })),
  };
}));

app.get('/api/lessons/:id', requireAuth, wrap((req) => {
  const l = content.get(req.params.id);
  if (!l) throw bad('Lesson not found.', 404);
  return { lesson: content.publicLesson(l) };
}));

app.post('/api/lessons/:id/check', requireAuth, wrap((req) => {
  const l = content.get(req.params.id);
  const q = l?.questions[Number(req.body?.index)];
  if (!q) throw bad('Question not found.', 404);
  return { correct: content.isCorrect(q, req.body.answer), correctAnswer: content.correctText(q), explain: q.explain };
}));

app.post('/api/lessons/:id/complete', requireAuth, wrap((req) => {
  const l = content.get(req.params.id);
  if (!l) throw bad('Lesson not found.', 404);
  const answers = req.body?.answers;
  if (!Array.isArray(answers) || answers.length !== l.questions.length) throw bad('Answer every question to finish the lesson.');
  const graded = l.questions.map((q, i) => ({ answer: answers[i], correct: content.isCorrect(q, answers[i]) }));
  const score = graded.filter((g) => g.correct).length;

  const result = tx(() => {
    const u = me(req.userId);
    const today = T.localDate(u.timezone);
    // record attempt first so the weekly goal counts it
    const ins = db.prepare(`INSERT INTO lesson_attempts (user_id, track, level, lesson_id, score, total, answers_json, local_date)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(u.id, l.track, l.level, l.id, score, l.questions.length, JSON.stringify(graded), today);
    const r = streak.completeTask(u.id, { correct: score });
    db.prepare('UPDATE lesson_attempts SET coins_earned = ?, xp_earned = ? WHERE id = ?').run(r.coins, r.xp, ins.lastInsertRowid);
    db.prepare('INSERT OR IGNORE INTO level_progress (user_id, track, level) VALUES (?, ?, ?)').run(u.id, l.track, l.level);
    const p = db.prepare('SELECT best_scores FROM level_progress WHERE user_id = ? AND track = ? AND level = ?').get(u.id, l.track, l.level);
    const best = JSON.parse(p.best_scores);
    best[l.id] = Math.max(best[l.id] ?? 0, score);
    db.prepare('UPDATE level_progress SET best_scores = ?, lessons_done = ? WHERE user_id = ? AND track = ? AND level = ?')
      .run(JSON.stringify(best), Object.keys(best).length, u.id, l.track, l.level);
    return { attemptId: Number(ins.lastInsertRowid), coins: r.coins, xp: r.xp, comeback: r.comeback, streakIncreased: r.increased, tasksToday: r.tasksToday };
  });
  friends.announceCompletion(req.userId);
  return { score, total: l.questions.length, graded, ...result, status: streak.status(req.userId) };
}));

// ---------- History: revisit previous level questions ----------
app.get('/api/history', requireAuth, wrap((req) => {
  const rows = db.prepare(`SELECT id, track, level, lesson_id, score, total, coins_earned, xp_earned, local_date, completed_at
    FROM lesson_attempts WHERE user_id = ? ORDER BY id DESC LIMIT 200`).all(req.userId);
  return { attempts: rows.map((r) => ({ ...r, title: content.get(r.lesson_id)?.title })) };
}));

app.get('/api/history/:id', requireAuth, wrap((req) => {
  const r = db.prepare('SELECT * FROM lesson_attempts WHERE id = ? AND user_id = ?').get(Number(req.params.id), req.userId);
  if (!r) throw bad('Attempt not found.', 404);
  const l = content.get(r.lesson_id);
  const graded = JSON.parse(r.answers_json);
  return {
    attempt: { id: r.id, track: r.track, level: r.level, score: r.score, total: r.total, date: r.local_date, completedAt: r.completed_at },
    lesson: { id: l.id, title: l.title, topic: l.topic, notesBefore: l.notesBefore, notesAfter: l.notesAfter },
    questions: l.questions.map((q, i) => ({
      type: q.type, prompt: q.prompt, code: q.code, options: q.options, explain: q.explain,
      correctAnswer: content.correctText(q), correctIndex: q.type === 'mc' ? q.answer : null,
      yourAnswer: graded[i]?.answer, correct: graded[i]?.correct,
    })),
  };
}));

// ---------- Streak ----------
app.get('/api/streak', requireAuth, wrap((req) => tx(() => streak.status(req.userId))));

app.post('/api/streak/repair', requireAuth, wrap((req) => tx(() => {
  if ((req.body?.method || 'paid') !== 'paid') throw bad('Free repair happens automatically when you finish 2 lessons today.');
  streak.paidRepair(req.userId);
  return streak.status(req.userId);
})));

app.post('/api/streak/comeback-seen', requireAuth, wrap((req) => {
  db.prepare('UPDATE users SET comeback_shown = 1 WHERE id = ?').run(req.userId);
  return { ok: true };
}));

// ---------- Settings ----------
app.get('/api/settings', requireAuth, wrap((req) => ({ user: publicUser(me(req.userId)) })));

app.put('/api/settings', requireAuth, wrap((req) => {
  const u = me(req.userId);
  const { reminderTime, timezone, notificationsOn, displayName } = req.body || {};
  if (reminderTime !== undefined) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(reminderTime)) throw bad('Reminder time must look like 20:00.');
    db.prepare('UPDATE users SET reminder_time = ? WHERE id = ?').run(reminderTime, u.id);
  }
  if (timezone !== undefined && timezone !== u.timezone) {
    if (!T.isValidTz(timezone)) throw bad('Unknown timezone.');
    // Anti-cheat: hopping timezones could fake an extra day. Allow one change per 24h.
    if (u.tz_changed_at && clock.now() - new Date(u.tz_changed_at) < 24 * 3600e3) throw bad('You can change timezone once a day.', 429);
    db.prepare('UPDATE users SET timezone = ?, tz_changed_at = ? WHERE id = ?').run(timezone, clock.now().toISOString(), u.id);
  }
  if (notificationsOn !== undefined) db.prepare('UPDATE users SET notifications_on = ? WHERE id = ?').run(notificationsOn ? 1 : 0, u.id);
  if (displayName !== undefined) {
    const n = String(displayName).trim().slice(0, 40);
    if (!n) throw bad('Name cannot be empty.');
    db.prepare('UPDATE users SET display_name = ? WHERE id = ?').run(n, u.id);
  }
  const fresh = me(u.id);
  return { user: publicUser(fresh), reminderSlots: reminders.slotsFor(fresh.reminder_time) };
}));

// ---------- Notifications & push ----------
app.get('/api/notifications', requireAuth, wrap((req) => {
  const rows = db.prepare('SELECT id, kind, title, body, read, created_at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 30').all(req.userId);
  return { notifications: rows, unread: rows.filter((r) => !r.read).length };
}));
app.post('/api/notifications/read', requireAuth, wrap((req) => {
  db.prepare('UPDATE notifications SET read = 1 WHERE user_id = ?').run(req.userId);
  return { ok: true };
}));
app.get('/api/push/key', wrap(() => ({ publicKey: notifyMod.publicKey })));
app.post('/api/push/subscribe', requireAuth, wrap((req) => {
  const sub = req.body;
  if (!sub?.endpoint) throw bad('Invalid subscription.');
  db.prepare(`INSERT INTO push_subscriptions (user_id, endpoint, json) VALUES (?, ?, ?)
    ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, json = excluded.json`).run(req.userId, sub.endpoint, JSON.stringify(sub));
  return { ok: true };
}));

// ---------- Friends ----------
app.get('/api/friends', requireAuth, wrap((req) => friends.board(req.userId)));
app.post('/api/friends/accept', requireAuth, wrap((req) => {
  const r = friends.acceptInvite(req.userId, req.body?.code);
  return { created: r.created, friend: { name: r.inviter.display_name }, board: friends.board(req.userId) };
}));
app.get('/api/leaderboard', wrap(() => friends.publicBoard()));
// Ranked leaderboards: ?board=streak|longest|level|xp&scope=global|friends&track=python|cpp&level=beginner|intermediate|advanced
app.get('/api/leaderboards', requireAuth, wrap((req) => leaderboard.build(req.userId, req.query)));

// ---------- Badges / profile ----------
app.get('/api/profile', requireAuth, wrap((req) => {
  const u = me(req.userId);
  const badges = db.prepare('SELECT badge, unlocked_at FROM badges WHERE user_id = ?').all(u.id);
  return {
    user: publicUser(u), xp: u.xp, coins: u.coins, longestStreak: u.longest_streak, totalDays: u.total_days,
    badges, milestones: streak.RULES.MILESTONES.map((m) => ({ ...m, unlocked: badges.some((b) => b.badge === m.id) })),
    lessons: db.prepare('SELECT COUNT(*) n FROM lesson_attempts WHERE user_id = ?').get(u.id).n,
  };
}));

// ---------- Dev tools (time travel for demos & testing) ----------
if (process.env.DEV_TOOLS === '1') {
  app.get('/api/dev', wrap(() => ({ enabled: true, now: clock.now().toISOString(), offsetHours: clock.offset() / 3600e3 })));
  app.post('/api/dev/advance', wrap((req) => {
    const hours = Number(req.body?.hours ?? 24);
    if (!Number.isFinite(hours) || Math.abs(hours) > 24 * 400) throw bad('Bad hours.');
    clock.advance(hours * 3600e3);
    reminders.tick();
    return { now: clock.now().toISOString(), offsetHours: clock.offset() / 3600e3 };
  }));
  app.post('/api/dev/reset-clock', wrap(() => { clock.reset(); return { now: clock.now().toISOString() }; }));
  app.post('/api/dev/coins', requireAuth, wrap((req) => {
    db.prepare('UPDATE users SET coins = coins + ? WHERE id = ?').run(Number(req.body?.coins || 100), req.userId);
    return { ok: true };
  }));
  app.post('/api/dev/remind', requireAuth, wrap((req) => ({ sent: reminders.tick() })));
} else {
  app.get('/api/dev', (req, res) => res.json({ enabled: false }));
}

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));

module.exports = app;
