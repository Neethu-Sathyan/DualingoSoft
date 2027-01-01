import { h, mount } from '../dom.js';
import { state, nav, refreshStatus } from '../state.js';
import { GET } from '../api.js';
import { StreakFlame, FreezeCounter, ProgressBar, WeekStrip, Banner, Button, StatBox, Countdown, Spinner } from '../components.js';
import { Layout } from '../layout.js';

/** Home: big flame, freeze count, risk banners, friend nudges, milestone progress. */
export function Home() {
  const s = state.status;
  if (!s) { return Layout('/home', Spinner()); }
  const animate = state.animateFlame; state.animateFlame = false;
  const flameState = s.doneToday ? 'lit' : s.streak > 0 ? 'lit' : 'cold';
  const friendsSlot = h('div');
  loadFriendNudges(friendsSlot);

  return Layout('/home',
    riskBanner(s),
    s.comeback?.active && Banner('good', '⚡', h('span', {}, h('b', {}, 'Comeback Bonus active! '), 'Double coins & XP today.')),
    friendsSlot,
    h('div', { class: 'card', style: { paddingBottom: '18px' } },
      StreakFlame({ count: s.streak, state: s.doneToday ? 'lit' : flameState, animate, onClick: () => nav('/calendar') }),
      h('p', { class: 'center muted', style: { fontWeight: 700 } },
        s.doneToday ? "You're on fire! Come back tomorrow to keep it going."
          : s.streak > 0 ? 'Do one quick lesson today to extend your streak.'
            : s.repair?.available ? 'Your streak can still be saved today!' : 'Finish a lesson to start a new streak.'),
      h('div', { style: { marginTop: '14px' } }, WeekStrip(s.calendar)),
      h('div', { style: { marginTop: '16px' } },
        s.doneToday ? Button('Practice more (+10 coins)', () => nav('/learn'), 'ghost')
          : s.repair?.available ? Button('Repair my streak', () => nav('/repair'), 'orange')
            : Button(s.streak > 0 ? 'Extend my streak' : 'Start a lesson', () => nav('/learn')))),

    h('div', { class: 'card' },
      h('div', { class: 'row between' },
        h('div', {}, h('h3', {}, 'Streak Freezes'), h('p', { class: 'muted', style: { margin: 0 } }, s.freezes > 0 ? 'Missed a day? A freeze saves your streak automatically.' : 'No freezes left. You get a free one every Monday.')),
        h('div', { style: { fontSize: '28px', fontWeight: 900, color: 'var(--blue)' } }, `${s.freezes}/${s.maxFreezes}`)),
      h('div', { style: { marginTop: '10px' } }, FreezeCounter({ freezes: s.freezes, max: s.maxFreezes })),
      h('p', { class: 'muted', style: { fontSize: '13px', margin: '10px 0 0' } }, 'Earn more: invite a friend, or finish ', String(s.weeklyGoal.target), ' lessons this week.')),

    s.nextMilestone && h('div', { class: 'card tap', onClick: () => nav('/profile') },
      h('div', { class: 'row' }, h('span', { style: { fontSize: '34px' } }, s.nextMilestone.emoji),
        h('div', { class: 'grow' },
          h('b', {}, `${s.nextMilestone.daysAway} day${s.nextMilestone.daysAway === 1 ? '' : 's'} away from ${s.nextMilestone.name}`),
          h('div', { style: { marginTop: '8px' } }, ProgressBar(s.nextMilestone.progress, 'var(--orange)'))))),

    h('div', { class: 'card' },
      h('div', { class: 'row between' }, h('b', {}, 'Weekly goal'), h('span', { class: 'muted' }, `${Math.min(s.weeklyGoal.done, s.weeklyGoal.target)}/${s.weeklyGoal.target} lessons`)),
      h('div', { style: { marginTop: '8px' } }, ProgressBar(s.weeklyGoal.done / s.weeklyGoal.target, 'var(--blue)')),
      h('p', { class: 'muted', style: { fontSize: '13px', margin: '8px 0 0' } }, s.weeklyGoal.claimed ? 'Goal complete! Bonus freeze earned 🧊' : 'Reward: +1 Streak Freeze')),

    h('div', { class: 'stats-grid' },
      StatBox('🏆', s.longestStreak, 'Longest streak'),
      StatBox('📅', s.totalDays, 'Total days'),
      StatBox('🪙', s.coins, 'Coins'),
      StatBox('⚡', s.xp, 'Total XP')),
    h('div', { style: { marginTop: '14px' } }, Button('View streak calendar', () => nav('/calendar'), 'ghost')));
}

function riskBanner(s) {
  if (s.repair?.available) return Banner('risk', '🔧', h('span', {}, h('b', {}, 'Your streak needs a repair. '), 'You can win it back today!'), h('button', { class: 'btn small orange', onClick: () => nav('/repair') }, 'Fix'));
  if (!s.atRisk) return s.doneToday ? Banner('good', '✅', h('span', {}, h('b', {}, 'Streak extended! '), 'See you tomorrow.')) : null;
  if (s.riskLevel === 'protected') return Banner('safe', '🧊', h('span', {}, 'Streak not done yet, but a Freeze has your back. Ends in ', Countdown(s.msUntilMidnight), '.'));
  if (s.riskLevel === 'urgent') return Banner('urgent', '⏰', h('span', {}, h('b', {}, 'Streak at risk! '), 'Only ', Countdown(s.msUntilMidnight), ' left. 1 lesson saves it.'), h('button', { class: 'btn small red', onClick: () => nav('/learn') }, 'Go'));
  return Banner('risk', '🔥', h('span', {}, h('b', {}, `Keep your ${s.streak}-day streak alive. `), 'Resets at midnight (', Countdown(s.msUntilMidnight), ').'), h('button', { class: 'btn small orange', onClick: () => nav('/learn') }, 'Go'));
}

async function loadFriendNudges(slot) {
  try {
    const f = await GET('/api/friends');
    const n = f.nudges?.[0];
    if (n) mount(slot, Banner('friend', '🤝', h('span', {}, h('b', {}, `${n.name} just finished! `), `Don't break your streak with ${n.name}.`), h('button', { class: 'btn small blue', onClick: () => nav('/learn') }, 'Go')));
  } catch { /* offline */ }
}
