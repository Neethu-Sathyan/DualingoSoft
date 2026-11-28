// Timezone helpers. Streak days are the user's LOCAL calendar days, so a streak
// resets at the user's local midnight regardless of where the server runs.
const clock = require('./clock');

function isValidTz(tz) {
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; }
}

function parts(date, tz) {
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  });
  const o = {};
  for (const p of f.formatToParts(date)) o[p.type] = p.value;
  return o;
}

/** 'YYYY-MM-DD' for the user's local date right now (or at `date`). */
function localDate(tz, date = clock.now()) {
  const p = parts(date, tz);
  return `${p.year}-${p.month}-${p.day}`;
}

/** Minutes since local midnight. */
function localMinutes(tz, date = clock.now()) {
  const p = parts(date, tz);
  return Number(p.hour) * 60 + Number(p.minute);
}

/** Milliseconds until the user's next local midnight. */
function msUntilLocalMidnight(tz, date = clock.now()) {
  const p = parts(date, tz);
  const secs = Number(p.hour) * 3600 + Number(p.minute) * 60 + Number(p.second);
  return (86400 - secs) * 1000;
}

// Pure calendar-date arithmetic on 'YYYY-MM-DD' strings (UTC math, no DST issues).
function addDays(ymd, n) {
  const d = new Date(ymd + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function diffDays(a, b) { // b - a in days
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
}
/** ISO week key like '2026-W48' for a local date. */
function isoWeek(ymd) {
  const d = new Date(ymd + 'T00:00:00Z');
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}
/** Monday of the ISO week containing ymd. */
function weekStart(ymd) {
  const d = new Date(ymd + 'T00:00:00Z');
  const day = d.getUTCDay() || 7;
  return addDays(ymd, 1 - day);
}
function hhmmToMinutes(s) { const [h, m] = s.split(':').map(Number); return h * 60 + m; }

module.exports = { isValidTz, localDate, localMinutes, msUntilLocalMidnight, addDays, diffDays, isoWeek, weekStart, hhmmToMinutes };
