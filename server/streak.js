// The streak machine. Every rule about streaks, freezes, repair, coins, milestones
// and comebacks lives here so it can be unit-tested and reused by every route.
const { db } = require('./db');
const T = require('./time');

const RULES = Object.freeze({
  COINS_PER_TASK: 10,
  XP_PER_CORRECT: 10,
  REPAIR_COST: 100,
  REPAIR_TASKS: 2,
  MAX_FREEZES: 3,
  WEEKLY_GOAL: 5,        // lessons per ISO week to earn a bonus freeze
  LAPSE_DAYS: 7,         // inactive days before a user counts as "Lapsed"
  MILESTONES: [
    { days: 7, id: 'streak_society', name: 'Streak Society', reward: 'Streak Society badge + fire profile frame', emoji: '🔥' },
    { days: 30, id: 'diamond_club', name: 'Diamond Club', reward: 'Diamond Club + crystal profile theme', emoji: '💎' },
    { days: 100, id: 'hall_of_fame', name: 'Hall of Fame', reward: 'Hall of Fame + public leaderboard spot', emoji: '🏆' },
  ],
});

const getUser = (id) => db.prepare('SELECT * FROM users WHERE id = ?').get(id);
const getLog = (uid, date) => db.prepare('SELECT * FROM daily_log WHERE user_id = ? AND date = ?').get(uid, date);

function save(u) {
  db.prepare(`UPDATE users SET coins=?, xp=?, current_streak=?, longest_streak=?, total_days=?,
    last_completed_date=?, streak_through_date=?, freezes=?, freeze_week=?, weekly_goal_week=?,
    broken_streak=?, broken_from_date=?, broken_to_date=?, repair_return_date=?,
    comeback_date=?, comeback_shown=?, pending_events=? WHERE id=?`).run(
    u.coins, u.xp, u.current_streak, u.longest_streak, u.total_days,
    u.last_completed_date, u.streak_through_date, u.freezes, u.freeze_week, u.weekly_goal_week,
    u.broken_streak, u.broken_from_date, u.broken_to_date, u.repair_return_date,
    u.comeback_date, u.comeback_shown, JSON.stringify(u._events), u.id);
}

function load(id) {
  const u = getUser(id);
  if (!u) throw Object.assign(new Error('User not found'), { status: 404 });
  u._events = JSON.parse(u.pending_events || '[]');
  return u;
}
const emit = (u, type, data = {}) => u._events.push({ type, ...data });

function nextMilestone(streak) {
  return RULES.MILESTONES.find((m) => m.days > streak) || null;
}

function checkMilestones(u) {
  for (const m of RULES.MILESTONES) {
    if (u.current_streak >= m.days) {
      const r = db.prepare('INSERT OR IGNORE INTO badges (user_id, badge) VALUES (?, ?)').run(u.id, m.id);
      if (r.changes) emit(u, 'milestone', { milestone: m });
    }
  }
}

/**
 * Bring the user's streak state up to date with the current local day.
 * Grants the weekly freeze, auto-applies freezes to missed days, breaks the streak
 * when no freeze is left, expires old repair windows and detects lapsed users.
 * Idempotent: calling it many times on the same day changes nothing further.
 */
function reconcile(u) {
  const today = T.localDate(u.timezone);
  const yesterday = T.addDays(today, -1);

  // 1. One free freeze per ISO week (max 3 stored).
  const wk = T.isoWeek(today);
  if (u.freeze_week !== wk) {
    if (u.freeze_week && u.freezes < RULES.MAX_FREEZES) { u.freezes++; emit(u, 'freeze_granted', { freezes: u.freezes }); }
    u.freeze_week = wk;
  }

  // 2. Repair offer lasts for the local day the user came back on.
  if (u.broken_streak > 0 && u.repair_return_date && u.repair_return_date < today) {
    u.broken_streak = 0; u.broken_from_date = u.broken_to_date = u.repair_return_date = null;
  }

  // 3. Walk missed days: freeze each one, or break the streak when out of freezes.
  if (u.current_streak > 0 && u.streak_through_date && u.streak_through_date < yesterday) {
    // Forgiving rule: freezes are only spent if they can cover EVERY missed day,
    // so a user who is going to lose the streak anyway keeps their freezes.
    const first = T.addDays(u.streak_through_date, 1);
    const missed = T.diffDays(first, yesterday) + 1;
    const frozen = [];
    if (u.freezes >= missed) {
      for (let d = first; d <= yesterday; d = T.addDays(d, 1)) {
        u.freezes--;
        db.prepare("INSERT OR IGNORE INTO daily_log (user_id, date, status, tasks) VALUES (?, ?, 'freeze', 0)").run(u.id, d);
        frozen.push(d);
      }
      u.streak_through_date = yesterday;
    } else {
      u.broken_streak = u.current_streak;
      u.broken_from_date = first;
      u.broken_to_date = yesterday;
      u.repair_return_date = today;
      u.current_streak = 0;
      emit(u, 'streak_broken', { lost: u.broken_streak, missedDays: missed });
    }
    if (frozen.length) emit(u, 'freeze_used', { dates: frozen, freezesLeft: u.freezes });
  }

  // 4. Resurrection: 7+ inactive days => Lapsed, double coins/XP today.
  if (u.last_completed_date) {
    const inactive = T.diffDays(u.last_completed_date, today) - 1;
    if (inactive >= RULES.LAPSE_DAYS && u.comeback_date !== today) {
      u.comeback_date = today;
      u.comeback_shown = 0;
      emit(u, 'welcome_back', { inactiveDays: inactive });
    }
  }
  return u;
}

/** Load + reconcile + save. Returns the fresh user row. */
function refresh(userId) {
  const u = reconcile(load(userId));
  save(u);
  return u;
}

/**
 * Record one completed daily task (a finished mini-lesson).
 * Only the FIRST task of a local day can increment the streak (daily_log PK).
 */
function completeTask(userId, { correct = 0 } = {}) {
  const u = reconcile(load(userId));
  const today = T.localDate(u.timezone);
  const yesterday = T.addDays(today, -1);
  const comeback = u.comeback_date === today;
  const mult = comeback ? 2 : 1;
  const coins = RULES.COINS_PER_TASK * mult;
  const xp = correct * RULES.XP_PER_CORRECT * mult;
  u.coins += coins; u.xp += xp;

  const row = getLog(u.id, today);
  let increased = false;
  let tasksToday;
  if (!row || row.status !== 'completed') {
    db.prepare(`INSERT INTO daily_log (user_id, date, status, tasks) VALUES (?, ?, 'completed', 1)
      ON CONFLICT(user_id, date) DO UPDATE SET status='completed', tasks=tasks+1`).run(u.id, today);
    const before = u.current_streak;
    u.current_streak = (u.current_streak > 0 && u.streak_through_date === yesterday) ? u.current_streak + 1 : 1;
    u.streak_through_date = today;
    u.last_completed_date = today;
    u.total_days++;
    u.longest_streak = Math.max(u.longest_streak, u.current_streak);
    increased = true;
    tasksToday = 1;
    emit(u, 'streak_increased', { from: before, to: u.current_streak });
    checkMilestones(u);
  } else {
    db.prepare('UPDATE daily_log SET tasks = tasks + 1 WHERE user_id = ? AND date = ?').run(u.id, today);
    tasksToday = row.tasks + 1;
  }

  // Free repair: 2 tasks on the comeback day wins the old streak back.
  if (u.broken_streak > 0 && u.repair_return_date === today && tasksToday >= RULES.REPAIR_TASKS) {
    applyRepair(u, today, 'free');
  }

  // Weekly goal => bonus freeze (or coins when the freeze bank is full).
  const wk = T.isoWeek(today);
  if (u.weekly_goal_week !== wk && weeklyDone(u.id, today) >= RULES.WEEKLY_GOAL) {
    u.weekly_goal_week = wk;
    if (u.freezes < RULES.MAX_FREEZES) { u.freezes++; emit(u, 'freeze_earned', { reason: 'weekly_goal', freezes: u.freezes }); }
    else { u.coins += 50; emit(u, 'coins_earned', { reason: 'weekly_goal', coins: 50 }); }
  }
  save(u);
  return { coins, xp, increased, comeback, tasksToday, user: u };
}

function weeklyDone(uid, today) {
  return db.prepare('SELECT COUNT(*) n FROM lesson_attempts WHERE user_id = ? AND local_date >= ? AND local_date <= ?')
    .get(uid, T.weekStart(today), today).n;
}

function applyRepair(u, today, method) {
  for (let d = u.broken_from_date; d <= u.broken_to_date; d = T.addDays(d, 1)) {
    db.prepare("INSERT OR IGNORE INTO daily_log (user_id, date, status, tasks) VALUES (?, ?, 'repaired', 0)").run(u.id, d);
  }
  const doneToday = getLog(u.id, today)?.status === 'completed';
  const restored = u.broken_streak + (doneToday ? 1 : 0);
  // If the user started a fresh streak today, that day was already counted in total_days.
  u.current_streak = restored;
  u.streak_through_date = doneToday ? today : u.broken_to_date;
  u.longest_streak = Math.max(u.longest_streak, restored);
  u.broken_streak = 0; u.broken_from_date = u.broken_to_date = u.repair_return_date = null;
  emit(u, 'streak_restored', { streak: restored, method });
  checkMilestones(u);
}

/** Paid repair: spend coins to restore instantly. */
function paidRepair(userId) {
  const u = reconcile(load(userId));
  const today = T.localDate(u.timezone);
  if (!(u.broken_streak > 0 && u.repair_return_date === today)) {
    save(u); throw Object.assign(new Error('There is no streak to repair right now.'), { status: 400 });
  }
  if (u.coins < RULES.REPAIR_COST) {
    save(u); throw Object.assign(new Error(`You need ${RULES.REPAIR_COST} coins. Finish lessons to earn ${RULES.COINS_PER_TASK} each!`), { status: 400 });
  }
  u.coins -= RULES.REPAIR_COST;
  applyRepair(u, today, 'paid');
  save(u);
  return u;
}

/** Give a freeze (e.g. for inviting a friend). */
function grantFreeze(userId, reason) {
  const u = load(userId);
  if (u.freezes < RULES.MAX_FREEZES) { u.freezes++; emit(u, 'freeze_earned', { reason, freezes: u.freezes }); }
  else { u.coins += 50; emit(u, 'coins_earned', { reason, coins: 50 }); }
  save(u);
}

/** Last N local days: completed / freeze / repaired / missed / today / none. */
function calendar(u, days = 30) {
  const today = T.localDate(u.timezone);
  const from = T.addDays(today, -(days - 1));
  const rows = db.prepare('SELECT date, status, tasks FROM daily_log WHERE user_id = ? AND date >= ?').all(u.id, from);
  const map = Object.fromEntries(rows.map((r) => [r.date, r]));
  const joined = u.created_local_date || today;
  const out = [];
  for (let i = 0; i < days; i++) {
    const date = T.addDays(from, i);
    const r = map[date];
    let status;
    if (r) status = r.status;
    else if (date === today) status = 'today';
    else if (date < joined) status = 'none';
    else status = 'missed';
    out.push({ date, status, tasks: r?.tasks || 0 });
  }
  return out;
}

/** Everything the client needs to draw streak UI. Drains one-shot events. */
function status(userId) {
  const u = refresh(userId);
  const today = T.localDate(u.timezone);
  const row = getLog(u.id, today);
  const doneToday = row?.status === 'completed';
  const tasksToday = row?.tasks || 0;
  const repairAvailable = u.broken_streak > 0 && u.repair_return_date === today;
  const next = nextMilestone(u.current_streak);
  const prevDays = [...RULES.MILESTONES].reverse().find((m) => m.days <= u.current_streak)?.days || 0;
  const badges = db.prepare('SELECT badge, unlocked_at FROM badges WHERE user_id = ?').all(u.id);
  const comebackActive = u.comeback_date === today;
  const lostStreak = u.broken_streak;
  const comebackNext = nextMilestone(lostStreak || u.current_streak);
  const events = u._events;
  if (events.length) db.prepare("UPDATE users SET pending_events = '[]' WHERE id = ?").run(u.id);
  const msLeft = T.msUntilLocalMidnight(u.timezone);

  return {
    today,
    timezone: u.timezone,
    streak: u.current_streak,
    longestStreak: u.longest_streak,
    totalDays: u.total_days,
    lastCompletedDate: u.last_completed_date,
    freezes: u.freezes,
    maxFreezes: RULES.MAX_FREEZES,
    coins: u.coins,
    xp: u.xp,
    doneToday,
    tasksToday,
    msUntilMidnight: msLeft,
    // At risk = has a streak, not done today. "protected" when a freeze would save it.
    atRisk: u.current_streak > 0 && !doneToday,
    riskLevel: u.current_streak > 0 && !doneToday ? (u.freezes > 0 ? 'protected' : msLeft < 4 * 3600e3 ? 'urgent' : 'at_risk') : 'safe',
    repair: {
      available: repairAvailable,
      lostStreak,
      tasksToday,
      tasksNeeded: RULES.REPAIR_TASKS,
      cost: RULES.REPAIR_COST,
      canAfford: u.coins >= RULES.REPAIR_COST,
    },
    comeback: {
      active: comebackActive,
      shown: !!u.comeback_shown,
      waitingStreak: lostStreak,
      nextMilestone: comebackNext,
      daysAway: comebackNext ? comebackNext.days - (lostStreak || u.current_streak) : 0,
    },
    milestones: RULES.MILESTONES.map((m) => ({ ...m, unlocked: badges.some((b) => b.badge === m.id) })),
    nextMilestone: next ? {
      ...next,
      daysAway: next.days - u.current_streak,
      progress: (u.current_streak - prevDays) / (next.days - prevDays),
    } : null,
    weeklyGoal: { done: weeklyDone(u.id, today), target: RULES.WEEKLY_GOAL, claimed: u.weekly_goal_week === T.isoWeek(today) },
    reminderTime: u.reminder_time,
    calendar: calendar(u, 30),
    events,
    rules: { coinsPerTask: RULES.COINS_PER_TASK, repairCost: RULES.REPAIR_COST, repairTasks: RULES.REPAIR_TASKS },
  };
}

module.exports = { RULES, reconcile, refresh, completeTask, paidRepair, grantFreeze, calendar, status, nextMilestone, load };
