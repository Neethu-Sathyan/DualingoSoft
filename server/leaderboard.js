// Leaderboards ranked by streaks and by progress in each course level.
//   streak  - current streak (as it stands today, without touching anyone's account)
//   longest - best streak ever
//   level   - points in one course + level: sum of best lesson scores, then lessons finished
//   xp      - total XP across every course and level
// Each board can be global (everyone) or limited to you + your friends.
const { db } = require('./db');
const content = require('./content');
const { friendsOf, effectiveStreak } = require('./friends');

const BOARDS = ['streak', 'longest', 'level', 'xp'];
const TOP = 50;
const badgeOf = (ids) => (ids.includes('hall_of_fame') ? '🏆' : ids.includes('diamond_club') ? '💎' : ids.includes('streak_society') ? '🔥' : null);

function candidates(userId, scope) {
  if (scope === 'friends') {
    const me = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    return [me, ...friendsOf(userId)];
  }
  return db.prepare('SELECT * FROM users').all();
}

function badgesById(ids) {
  if (!ids.length) return {};
  const rows = db.prepare(`SELECT user_id, badge FROM badges WHERE user_id IN (${ids.map(() => '?').join(',')})`).all(...ids);
  const out = {};
  for (const r of rows) (out[r.user_id] ||= []).push(r.badge);
  return out;
}

/** Sort by value (then tiebreak) and give standard competition ranks: 1, 2, 2, 4. */
function rank(rows) {
  rows.sort((a, b) => b.value - a.value || b.tiebreak - a.tiebreak || a.name.localeCompare(b.name));
  let prev = null;
  rows.forEach((r, i) => {
    r.rank = prev && prev.value === r.value && prev.tiebreak === r.tiebreak ? prev.rank : i + 1;
    prev = r;
  });
  return rows;
}

function build(userId, { board = 'streak', scope = 'global', track, level } = {}) {
  if (!BOARDS.includes(board)) throw Object.assign(new Error('Unknown leaderboard.'), { status: 400 });
  if (!['global', 'friends'].includes(scope)) throw Object.assign(new Error('Unknown scope.'), { status: 400 });
  const users = candidates(userId, scope);
  const badges = badgesById(users.map((u) => u.id));
  const base = (u) => ({
    id: u.id, name: u.display_name, username: u.username, me: u.id === userId,
    streak: effectiveStreak(u), badge: badgeOf(badges[u.id] || []),
  });
  let rows;
  let meta = {};

  if (board === 'level') {
    const me = db.prepare('SELECT track, level FROM users WHERE id = ?').get(userId);
    track = content.isTrack(track) ? track : me.track || 'python';
    level = content.isLevel(level) ? level : me.level || 'beginner';
    const lessons = content.lessonsFor(track, level);
    const maxPoints = lessons.reduce((n, l) => n + l.questions.length, 0);
    const prog = Object.fromEntries(db.prepare('SELECT user_id, lessons_done, best_scores FROM level_progress WHERE track = ? AND level = ?')
      .all(track, level).map((p) => [p.user_id, p]));
    rows = users.filter((u) => prog[u.id]).map((u) => {
      const p = prog[u.id];
      const points = Object.values(JSON.parse(p.best_scores)).reduce((a, b) => a + b, 0);
      return { ...base(u), value: points, tiebreak: p.lessons_done, lessonsDone: p.lessons_done, totalLessons: lessons.length, maxPoints };
    }).filter((r) => r.value > 0 || r.me);
    meta = { track, level, maxPoints, totalLessons: lessons.length };
  } else {
    rows = users.map((u) => {
      const r = base(u);
      if (board === 'streak') return { ...r, value: r.streak, tiebreak: u.longest_streak };
      if (board === 'longest') return { ...r, value: u.longest_streak, tiebreak: r.streak };
      return { ...r, value: u.xp, tiebreak: r.streak };
    }).filter((r) => r.value > 0 || r.me);
  }

  rank(rows);
  const mine = rows.find((r) => r.me) || null;
  return {
    board, scope, ...meta,
    total: rows.length,
    rows: rows.slice(0, TOP).map(({ tiebreak, ...r }) => r),
    me: mine ? { rank: mine.rank, value: mine.value, inTop: mine.rank <= TOP } : null,
  };
}

module.exports = { build, BOARDS };
