const { db } = require('./db');
const T = require('./time');
const { notify } = require('./notify');
const streak = require('./streak');

const pair = (a, b) => (a < b ? [a, b] : [b, a]);

function friendsOf(uid) {
  return db.prepare(`SELECT u.* FROM friendships f JOIN users u
    ON u.id = CASE WHEN f.user_a = ? THEN f.user_b ELSE f.user_a END
    WHERE f.user_a = ? OR f.user_b = ?`).all(uid, uid, uid);
}

function areFriends(a, b) {
  const [x, y] = pair(a, b);
  return !!db.prepare('SELECT 1 FROM friendships WHERE user_a = ? AND user_b = ?').get(x, y);
}

/** Create a friendship from an invite code. Inviter earns a freeze. */
function acceptInvite(userId, code) {
  const inviter = db.prepare('SELECT * FROM users WHERE invite_code = ?').get(String(code || '').trim().toUpperCase());
  if (!inviter) throw Object.assign(new Error('That invite link is not valid.'), { status: 404 });
  if (inviter.id === userId) throw Object.assign(new Error("That's your own invite link!"), { status: 400 });
  if (areFriends(userId, inviter.id)) return { inviter, created: false };
  const [a, b] = pair(userId, inviter.id);
  db.prepare('INSERT INTO friendships (user_a, user_b) VALUES (?, ?)').run(a, b);
  streak.grantFreeze(inviter.id, 'invite');
  const me = db.prepare('SELECT display_name FROM users WHERE id = ?').get(userId);
  notify(inviter.id, { kind: 'friend_joined', title: 'New Friend Streak! 🤝', body: `${me.display_name} joined with your link. You earned a Streak Freeze!`, url: '/#/friends' });
  return { inviter, created: true };
}

const doneDates = (uid) => new Set(db.prepare("SELECT date FROM daily_log WHERE user_id = ? AND status IN ('completed','repaired')").all(uid).map((r) => r.date));

/** Consecutive days (ending today, or yesterday if not both done today) where BOTH completed. */
function friendStreak(meId, friendId, today) {
  const a = doneDates(meId), b = doneDates(friendId);
  let d = a.has(today) && b.has(today) ? today : T.addDays(today, -1);
  let n = 0;
  while (a.has(d) && b.has(d)) { n++; d = T.addDays(d, -1); }
  return n;
}

/** A friend's streak as it would look right now, without mutating their account. */
function effectiveStreak(u) {
  if (!u.current_streak || !u.streak_through_date) return 0;
  const today = T.localDate(u.timezone);
  const missed = T.diffDays(u.streak_through_date, T.addDays(today, -1));
  return missed <= 0 || u.freezes >= missed ? u.current_streak : 0;
}

function doneToday(u) {
  return !!db.prepare("SELECT 1 FROM daily_log WHERE user_id = ? AND date = ? AND status = 'completed'").get(u.id, T.localDate(u.timezone));
}

function board(userId) {
  const me = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  const today = T.localDate(me.timezone);
  const friends = friendsOf(userId).map((f) => ({
    id: f.id, name: f.display_name, username: f.username,
    streak: effectiveStreak(f), xp: f.xp,
    doneToday: doneToday(f),
    friendStreak: friendStreak(userId, f.id, today),
  }));
  const meRow = { id: me.id, name: me.display_name, username: me.username, streak: me.current_streak, xp: me.xp, doneToday: doneToday(me), me: true };
  const leaderboard = [meRow, ...friends].sort((x, y) => y.streak - x.streak || y.xp - x.xp);
  const nudges = !meRow.doneToday ? friends.filter((f) => f.doneToday).map((f) => ({ friendId: f.id, name: f.name, friendStreak: f.friendStreak })) : [];
  return { inviteCode: me.invite_code, friends, leaderboard, nudges };
}

/** Tell friends who haven't finished today that this user just did. */
function announceCompletion(userId) {
  const me = db.prepare('SELECT display_name, timezone FROM users WHERE id = ?').get(userId);
  for (const f of friendsOf(userId)) {
    if (doneToday(f)) continue;
    notify(f.id, {
      kind: 'friend_finished',
      title: `${me.display_name} just finished! 🎉`,
      body: 'Your Friend Streak is waiting. Do a quick lesson together!',
      dedupe: `friend:${userId}:${T.localDate(f.timezone)}`,
      url: '/#/learn',
    });
  }
}

/** Public leaderboard: Hall of Fame (100+ day streak holders) + top current streaks. */
function publicBoard() {
  const hall = db.prepare(`SELECT u.display_name name, u.longest_streak longest, u.current_streak streak
    FROM badges b JOIN users u ON u.id = b.user_id WHERE b.badge = 'hall_of_fame' ORDER BY u.longest_streak DESC LIMIT 50`).all();
  const top = db.prepare('SELECT * FROM users WHERE current_streak > 0 ORDER BY current_streak DESC LIMIT 100').all()
    .map((u) => ({ name: u.display_name, streak: effectiveStreak(u) })).filter((u) => u.streak > 0).slice(0, 20);
  return { hallOfFame: hall, top };
}

module.exports = { acceptInvite, board, announceCompletion, publicBoard, friendStreak, friendsOf, effectiveStreak };
