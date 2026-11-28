// Run with: npm test
process.env.DB_FILE = ':memory:';
process.env.DEV_TOOLS = '1';
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const app = require('../server/app');
const clock = require('../server/clock');
const reminders = require('../server/reminders');
const { db } = require('../server/db');

let base;
const server = http.createServer(app);
test.before(() => new Promise((r) => server.listen(0, () => { base = `http://localhost:${server.address().port}`; r(); })));
test.after(() => server.close());

async function api(method, path, body, token) {
  const res = await fetch(base + path, {
    method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
}
const day = (n = 1) => clock.advance(n * 86400e3);
// Set the clock so it is `hh:mm` local time in tz on the current local day.
function setLocalTime(tz, hh, mm = 0) {
  const T = require('../server/time');
  const mins = T.localMinutes(tz);
  clock.advance(((hh * 60 + mm) - mins) * 60e3);
}

async function register(name, tz = 'America/New_York', inviteCode) {
  const r = await api('POST', '/api/auth/register', { username: name, email: `${name}@x.io`, password: 'secret1', timezone: tz, inviteCode });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  await api('POST', '/api/me/level', { track: 'python', level: 'beginner' }, r.body.token);
  return r.body.token;
}
const lesson = (t, id = 'py-b1') => api('POST', `/api/lessons/${id}/complete`, { answers: [0, 'print', 2, 1, 2] }, t);
const status = async (t) => (await api('GET', '/api/streak', null, t)).body;

test('auth: register, login, JWT required', async () => {
  const t = await register('alice');
  assert.equal((await api('GET', '/api/streak')).status, 401);
  assert.equal((await api('GET', '/api/streak', null, 'garbage')).status, 401);
  const l = await api('POST', '/api/auth/login', { login: 'alice', password: 'secret1' });
  assert.equal(l.status, 200);
  assert.ok(l.body.token);
  assert.equal((await api('POST', '/api/auth/login', { login: 'alice', password: 'nope' })).status, 401);
  assert.equal((await api('POST', '/api/auth/register', { username: 'alice', email: 'a2@x.io', password: 'secret1' })).status, 409);
  assert.equal((await api('GET', '/api/me', null, t)).body.user.username, 'alice');
});

test('lessons: answers hidden, server grades, scores 5/5', async () => {
  const t = await register('grader');
  const l = await api('GET', '/api/lessons/py-b1', null, t);
  assert.equal(l.body.lesson.questions[0].answer, undefined);
  assert.ok(l.body.lesson.notesBefore.length && l.body.lesson.notesAfter.length);
  const c = await api('POST', '/api/lessons/py-b1/check', { index: 1, answer: '  PRINT ' }, t);
  assert.equal(c.body.correct, true);
  const r = await lesson(t);
  assert.equal(r.body.score, 5);
  assert.equal(r.body.coins, 10);
  const h = await api('GET', '/api/history', null, t);
  assert.equal(h.body.attempts.length, 1);
  const d = await api('GET', `/api/history/${h.body.attempts[0].id}`, null, t);
  assert.equal(d.body.questions.length, 5);
  assert.equal(d.body.questions[0].correctAnswer, 'Hi!');
});

test('streak: +1 once per local day, coins per task', async () => {
  clock.reset();
  const t = await register('bob', 'Asia/Kolkata');
  setLocalTime('Asia/Kolkata', 10);
  let r = await lesson(t);
  assert.equal(r.body.status.streak, 1);
  r = await lesson(t);
  assert.equal(r.body.status.streak, 1, 'second lesson same day must not increment');
  assert.equal(r.body.status.coins, 20);
  assert.equal(r.body.status.tasksToday, 2);
  day();
  r = await lesson(t);
  assert.equal(r.body.status.streak, 2);
  assert.equal(r.body.status.longestStreak, 2);
  assert.equal(r.body.status.totalDays, 2);
});

test('timezone: resets at LOCAL midnight, not UTC', async () => {
  clock.reset();
  const tz = 'America/Los_Angeles';
  const t = await register('tzuser', tz);
  setLocalTime(tz, 23, 50);   // 23:50 in LA = next day in UTC
  let r = await lesson(t);
  assert.equal(r.body.status.streak, 1);
  clock.advance(20 * 60e3);    // 00:10 LA - new local day
  r = await lesson(t);
  assert.equal(r.body.status.streak, 2, 'just after local midnight counts as a new day');
  clock.advance(60 * 60e3);    // 01:10 same local day
  r = await lesson(t);
  assert.equal(r.body.status.streak, 2);
});

test('freeze: auto-applied on a missed day; weekly grant capped at 3', async () => {
  clock.reset();
  const t = await register('carol');
  await lesson(t);                    // day 1, starts with 1 freeze
  day(2);                             // skip a day
  let s = await status(t);
  assert.equal(s.streak, 1, 'streak is safe');
  assert.ok(s.events.some((e) => e.type === 'freeze_used')); // (a weekly grant may land in the same jump)
  assert.ok(s.calendar.some((c) => c.status === 'freeze'));
  s = await status(t);
  assert.equal(s.events.length, 0, 'events are delivered once');
  await lesson(t);
  assert.equal((await status(t)).streak, 2);
  // weekly freezes accumulate to max 3
  for (let w = 0; w < 5; w++) { day(7); await status(t); }
  assert.equal((await status(t)).freezes, 3);
});

test('streak breaks without freeze -> free repair with 2 lessons today', async () => {
  clock.reset();
  const t = await register('dave');
  db.prepare("UPDATE users SET freezes = 0 WHERE username = 'dave'").run();
  for (let i = 0; i < 3; i++) { await lesson(t); day(); }
  db.prepare("UPDATE users SET freezes = 0 WHERE username = 'dave'").run();
  day(); // missed one day
  let s = await status(t);
  assert.equal(s.streak, 0);
  assert.equal(s.repair.available, true);
  assert.equal(s.repair.lostStreak, 3);
  let r = await lesson(t);
  assert.equal(r.body.status.streak, 1);
  assert.equal(r.body.status.repair.available, true);
  r = await lesson(t, 'py-b2');
  assert.equal(r.body.status.streak, 4, '3 restored + today');
  assert.ok(r.body.status.events.some((e) => e.type === 'streak_restored' && e.method === 'free'));
  assert.equal(r.body.status.repair.available, false);
});

test('paid repair costs 100 coins; repair window ends at local midnight', async () => {
  clock.reset();
  const t = await register('erin');
  for (let i = 0; i < 2; i++) { await lesson(t); day(); }
  db.prepare("UPDATE users SET freezes = 0 WHERE username = 'erin'").run();
  day(2);
  let s = await status(t);
  assert.equal(s.repair.available, true);
  let r = await api('POST', '/api/streak/repair', { method: 'paid' }, t);
  assert.equal(r.status, 400, 'only 20 coins');
  db.prepare("UPDATE users SET coins = 150 WHERE username = 'erin'").run();
  r = await api('POST', '/api/streak/repair', { method: 'paid' }, t);
  assert.equal(r.status, 200);
  assert.equal(r.body.streak, 2);
  assert.equal(r.body.coins, 50);
  r = await lesson(t);
  assert.equal(r.body.status.streak, 3, 'repaired streak continues today');

  // window expiry
  const t2 = await register('frank');
  await lesson(t2); day();
  db.prepare("UPDATE users SET freezes = 0 WHERE username = 'frank'").run();
  day();
  assert.equal((await status(t2)).repair.available, true);
  day();
  assert.equal((await status(t2)).repair.available, false);
});

test('milestones: 7-day Streak Society unlocks once with progress', async () => {
  clock.reset();
  const t = await register('gina');
  let s;
  for (let i = 0; i < 7; i++) { const r = await lesson(t); s = r.body.status; if (i === 4) assert.equal(s.nextMilestone.daysAway, 2); day(); }
  assert.ok(s.events.some((e) => e.type === 'milestone' && e.milestone.id === 'streak_society'));
  assert.ok(s.milestones.find((m) => m.id === 'streak_society').unlocked);
  assert.equal(s.nextMilestone.id, 'diamond_club');
});

test('weekly goal of 5 lessons earns a freeze', async () => {
  clock.reset();
  const t = await register('hank');
  // jump to a Monday so all 5 lessons are in one ISO week
  while (new Date(clock.now().toLocaleString('en-US', { timeZone: 'America/New_York' })).getDay() !== 1) day();
  await status(t);
  db.prepare("UPDATE users SET freezes = 0 WHERE username = 'hank'").run();
  let r;
  for (let i = 0; i < 5; i++) r = await lesson(t);
  assert.ok(r.body.status.events.some((e) => e.type === 'freeze_earned' && e.reason === 'weekly_goal'));
  assert.equal(r.body.status.freezes, 1);
  assert.equal(r.body.status.weeklyGoal.claimed, true);
});

test('comeback after 7+ inactive days: welcome back + double coins', async () => {
  clock.reset();
  const t = await register('ivy');
  for (let i = 0; i < 5; i++) { await lesson(t); day(); }
  day(9);
  const s = await status(t);
  assert.ok(s.events.some((e) => e.type === 'welcome_back'));
  assert.equal(s.comeback.active, true);
  assert.equal(s.comeback.waitingStreak, 5);
  assert.equal(s.comeback.daysAway, 2);
  assert.equal(s.freezes, 3, 'freezes were not wasted on an unsavable gap');
  const r = await lesson(t);
  assert.equal(r.body.coins, 20, 'double coins');
  assert.equal(r.body.comeback, true);
});

test('friends: invite link, inviter earns freeze, friend streak + nudge', async () => {
  clock.reset();
  const a = await register('jay');
  const code = (await api('GET', '/api/friends', null, a)).body.inviteCode;
  db.prepare("UPDATE users SET freezes = 0 WHERE username = 'jay'").run();
  const b = await register('kim', 'America/New_York', code);
  let fa = (await api('GET', '/api/friends', null, a)).body;
  assert.equal(fa.friends.length, 1);
  assert.equal((await status(a)).freezes, 1, 'inviter earned a freeze');
  await lesson(b);
  fa = (await api('GET', '/api/friends', null, a)).body;
  assert.equal(fa.nudges.length, 1, 'guilt nudge: friend done, I am not');
  const n = (await api('GET', '/api/notifications', null, a)).body;
  assert.ok(n.notifications.some((x) => x.kind === 'friend_finished'));
  await lesson(a);
  fa = (await api('GET', '/api/friends', null, a)).body;
  assert.equal(fa.friends[0].friendStreak, 1);
  assert.equal(fa.nudges.length, 0);
});

test('reminders: 3 escalating nudges, none after the lesson is done', async () => {
  clock.reset();
  const tz = 'Europe/London';
  const t = await register('leo', tz);
  await lesson(t); day();
  const u = () => db.prepare("SELECT * FROM users WHERE username = 'leo'").get();
  setLocalTime(tz, 9, 5);
  assert.equal(reminders.dueNudge(u(), clock.now()).slot, 'morning');
  setLocalTime(tz, 20, 1);
  const e = reminders.dueNudge(u(), clock.now());
  assert.equal(e.slot, 'evening');
  assert.match(e.body, /1-day streak ends in 4 hours/);
  setLocalTime(tz, 23, 35);
  assert.equal(reminders.dueNudge(u(), clock.now()).slot, 'urgent');
  setLocalTime(tz, 14, 0);
  assert.equal(reminders.dueNudge(u(), clock.now()), null);
  await api('PUT', '/api/settings', { reminderTime: '18:30' }, t);
  setLocalTime(tz, 18, 31);
  assert.equal(reminders.dueNudge(u(), clock.now()).slot, 'evening');
  await lesson(t);
  assert.equal(reminders.dueNudge(u(), clock.now()), null);
  assert.equal((await api('PUT', '/api/settings', { reminderTime: '25:00' }, t)).status, 400);
});

test('calendar: 30 days with completed / freeze / missed', async () => {
  clock.reset();
  const t = await register('mia');
  await lesson(t);
  const s = await status(t);
  assert.equal(s.calendar.length, 30);
  assert.equal(s.calendar.at(-1).status, 'completed');
  assert.equal(s.calendar.at(-2).status, 'none', 'before signup');
});

test('leaderboards: streak, longest, level (per course+level), xp, friends scope', async () => {
  clock.reset();
  const t1 = await register('lb_amy');
  const code = (await api('GET', '/api/friends', null, t1)).body.inviteCode;
  const t2 = await register('lb_ben', 'America/New_York', code);
  const t3 = await register('lb_cal');
  // amy: 2-day streak, 5/5 on py-b1; ben: 1-day streak, 2/5 on py-b1 + 5/5 on py-b2; cal: C++ only
  await lesson(t1); day(); await lesson(t1);
  await api('POST', '/api/lessons/py-b1/complete', { answers: [0, 'print', 0, 0, 0] }, t2);
  await api('POST', '/api/lessons/py-b2/complete', { answers: [1, 0, '**', 1, 1] }, t2);
  await api('POST', '/api/me/level', { track: 'cpp', level: 'beginner' }, t3);
  await api('POST', '/api/lessons/cpp-b1/complete', { answers: [1, 'iostream', 2, '<<', 1] }, t3);

  let r = (await api('GET', '/api/leaderboards?board=streak', null, t1)).body;
  const amy = r.rows.find((x) => x.username === 'lb_amy');
  const ben = r.rows.find((x) => x.username === 'lb_ben');
  assert.equal(amy.value, 2);
  assert.ok(amy.rank < ben.rank, 'longer streak ranks higher');
  assert.equal(r.me.rank, amy.rank);

  r = (await api('GET', '/api/leaderboards?board=level&track=python&level=beginner', null, t1)).body;
  assert.equal(r.maxPoints, 15);
  const lvAmy = r.rows.find((x) => x.username === 'lb_amy'), lvBen = r.rows.find((x) => x.username === 'lb_ben');
  assert.equal(lvBen.value, 7, 'best scores summed across lessons: 2 + 5');
  assert.equal(lvBen.lessonsDone, 2);
  assert.equal(lvAmy.value, 5);
  assert.ok(lvBen.rank < lvAmy.rank);
  assert.ok(!r.rows.some((x) => x.username === 'lb_cal'), 'C++ player not on the Python board');

  r = (await api('GET', '/api/leaderboards?board=level&track=cpp&level=beginner', null, t3)).body;
  assert.equal(r.rows.find((x) => x.me).value, 5);

  r = (await api('GET', '/api/leaderboards?board=streak&scope=friends', null, t1)).body;
  assert.deepEqual(r.rows.map((x) => x.username).sort(), ['lb_amy', 'lb_ben']);

  r = (await api('GET', '/api/leaderboards?board=xp', null, t2)).body;
  assert.ok(r.rows.every((x, i, a) => i === 0 || a[i - 1].value >= x.value), 'sorted by XP');
  r = (await api('GET', '/api/leaderboards?board=longest', null, t1)).body;
  assert.ok(r.rows.find((x) => x.me).value >= 2);

  assert.equal((await api('GET', '/api/leaderboards?board=nope', null, t1)).status, 400);
  assert.equal((await api('GET', '/api/leaderboards')).status, 401);
});
