// Smart reminders: 3 escalating nudges per local day while the daily lesson is not done.
//   a) morning (value)   b) reminder time (loss)   c) last 30 minutes (urgency)
const { db } = require('./db');
const T = require('./time');
const { notify } = require('./notify');

const WINDOW = 60; // minutes after a slot during which it may still fire

function slotsFor(reminderTime) {
  const rem = T.hhmmToMinutes(reminderTime);
  const morning = Math.min(9 * 60, Math.max(0, rem - 3 * 60));
  const urgent = 23 * 60 + 30;
  return { morning, evening: Math.min(rem, urgent - 1), urgent };
}

/** Which nudge (if any) is due for this user right now. Pure; used by the scheduler + tests. */
function dueNudge(u, now) {
  const today = T.localDate(u.timezone, now);
  const mins = T.localMinutes(u.timezone, now);
  const done = db.prepare("SELECT 1 FROM daily_log WHERE user_id = ? AND date = ? AND status = 'completed'").get(u.id, today);
  if (done) return null;
  const yesterday = T.addDays(today, -1);
  const streak = u.streak_through_date && u.streak_through_date >= yesterday ? u.current_streak : 0;
  const s = slotsFor(u.reminder_time);
  const course = u.track === 'cpp' ? 'C++' : 'Python';
  const hoursLeft = Math.max(1, Math.round((24 * 60 - mins) / 60));
  const inSlot = (m) => mins >= m && mins < m + WINDOW;

  if (inSlot(s.urgent) && streak > 0)
    return { slot: 'urgent', today, kind: 'reminder_urgent', title: `🔥 ${streak}-day streak`, body: '1 tap to save your streak! Just one quick lesson.' };
  if (inSlot(s.evening))
    return streak > 0
      ? { slot: 'evening', today, kind: 'reminder_loss', title: 'Your streak needs you', body: `Your ${streak}-day streak ends in ${hoursLeft} hour${hoursLeft === 1 ? '' : 's'}. Keep it glowing!` }
      : { slot: 'evening', today, kind: 'reminder_loss', title: 'Start a streak tonight', body: `A ${course} lesson takes 2 mins. Day 1 starts now!` };
  if (inSlot(s.morning))
    return { slot: 'morning', today, kind: 'reminder_value', title: 'Good morning, coder ☀️', body: `Your daily ${course} lesson is ready, takes 2 mins.` };
  return null;
}

function tick(now = require('./clock').now()) {
  const users = db.prepare('SELECT * FROM users WHERE notifications_on = 1').all();
  let sent = 0;
  for (const u of users) {
    const n = dueNudge(u, now);
    if (n && notify(u.id, { kind: n.kind, title: n.title, body: n.body, dedupe: `${n.slot}:${n.today}`, url: '/#/learn' })) sent++;
  }
  return sent;
}

function start() {
  const id = setInterval(() => { try { tick(); } catch (e) { console.error('reminder tick failed', e); } }, 60 * 1000);
  id.unref();
  return id;
}

module.exports = { slotsFor, dueNudge, tick, start };
