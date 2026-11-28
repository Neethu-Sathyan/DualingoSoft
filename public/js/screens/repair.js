import { h } from '../dom.js';
import { state, nav, refreshStatus, setStatus } from '../state.js';
import { POST } from '../api.js';
import { StreakFlame, Button, ProgressBar, toast, Spinner, Countdown } from '../components.js';
import { Layout } from '../layout.js';

/** Repair Screen: shown when a streak breaks. Never a "Game Over". */
export function RepairScreen() {
  const s = state.status;
  if (!s) { return Layout('/home', Spinner()); }
  const r = s.repair;
  if (!r.available) {
    return Layout('/home',
      h('div', { class: 'center', style: { paddingTop: '30px' } },
        StreakFlame({ count: s.streak, state: s.streak ? 'lit' : 'cold' }),
        h('h2', {}, s.streak > 0 ? 'Your streak is healthy!' : 'Nothing to repair'),
        h('p', { class: 'muted' }, s.streak > 0 ? 'No repairs needed. Keep the flame going.' : 'Start a new streak today. Every streak begins with day 1!'),
        h('div', { style: { marginTop: '20px' } }, Button(s.doneToday ? 'Back home' : 'Start a lesson', () => nav(s.doneToday ? '/home' : '/learn')))));
  }

  const done = Math.min(r.tasksToday, r.tasksNeeded);
  const err = h('div', { class: 'error-text' });
  const payBtn = Button(`Restore now · 🪙 ${r.cost}`, async () => {
    payBtn.disabled = true; err.textContent = '';
    try {
      const st = await POST('/api/streak/repair', { method: 'paid' });
      setStatus(st);
      const { handleEvents } = await import('../events.js');
      await handleEvents(st.events, st);
    } catch (e) { err.textContent = e.message; payBtn.disabled = false; }
  }, 'gold', { disabled: !r.canAfford || null });

  return Layout('/home',
    h('div', { class: 'center' },
      StreakFlame({ count: r.lostStreak, state: 'frozen', size: 130 }),
      h('h1', {}, "Let's fix your streak!"),
      h('p', { style: { fontWeight: 700 } }, `Your ${r.lostStreak}-day streak took a break. You can win it back today.`),
      h('p', { class: 'muted' }, 'Offer ends at midnight: ', Countdown(s.msUntilMidnight))),

    h('div', { class: 'card' },
      h('div', { class: 'row' }, h('span', { style: { fontSize: '34px' } }, '💪'),
        h('div', { class: 'grow' }, h('h3', { style: { margin: 0 } }, 'Free Repair'), h('p', { class: 'muted', style: { margin: 0 } }, `Complete ${r.tasksNeeded} lessons today to win back your streak.`))),
      h('div', { class: 'row', style: { marginTop: '12px' } },
        h('div', { class: 'grow' }, ProgressBar(done / r.tasksNeeded, 'var(--orange)')),
        h('b', {}, `${done}/${r.tasksNeeded}`)),
      h('div', { style: { marginTop: '14px' } }, Button(done === 0 ? 'Start lesson 1 of 2' : 'Start lesson 2 of 2', () => nav('/learn'), 'orange'))),

    h('div', { class: 'card' },
      h('div', { class: 'row' }, h('span', { style: { fontSize: '34px' } }, '🪙'),
        h('div', { class: 'grow' }, h('h3', { style: { margin: 0 } }, 'Instant Repair'), h('p', { class: 'muted', style: { margin: 0 } }, `Spend ${r.cost} coins to restore it right now.`))),
      h('p', { class: 'muted', style: { margin: '10px 0' } }, `You have 🪙 ${s.coins}.`, r.canAfford ? '' : ` Earn ${s.rules.coinsPerTask} coins per lesson.`),
      payBtn, err),

    h('p', { class: 'center muted', style: { fontSize: '14px' } }, 'Or simply start fresh. Your longest streak (', String(s.longestStreak), ' days) is saved forever. 🏆'));
}
