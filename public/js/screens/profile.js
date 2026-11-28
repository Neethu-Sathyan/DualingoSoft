import { h, mount } from '../dom.js';
import { GET } from '../api.js';
import { nav, state } from '../state.js';
import { Avatar, StatBox, Spinner, Button, ProgressBar } from '../components.js';
import { Layout } from '../layout.js';

/** Profile: badges (Streak Society, Diamond Club, Hall of Fame) and stats. */
export function ProfileScreen() {
  const body = h('div', {}, Spinner());
  GET('/api/profile').then((p) => {
    const has = (id) => p.milestones.find((m) => m.id === id)?.unlocked;
    const frame = has('diamond_club') ? 'frame-diamond' : has('streak_society') ? 'frame-fire' : '';
    const next = state.status?.nextMilestone;
    mount(body, 
      h('div', { class: 'center', style: { padding: '16px 0' } },
        Avatar(p.user.displayName, { size: 'lg', frame }),
        h('h1', { style: { marginTop: '18px' } }, p.user.displayName),
        h('p', { class: 'muted' }, `@${p.user.username} · joined ${new Date(p.user.createdAt + 'Z').toLocaleDateString()}`),
        h('div', { class: 'chips', style: { justifyContent: 'center' } }, p.milestones.filter((m) => m.unlocked).map((m) => h('span', { class: 'chip on' }, `${m.emoji} ${m.name}`)))),
      h('div', { class: 'stats-grid' },
        StatBox('🔥', state.status?.streak ?? 0, 'Current streak'),
        StatBox('🏆', p.longestStreak, 'Longest streak'),
        StatBox('⚡', p.xp, 'Total XP'),
        StatBox('📘', p.lessons, 'Lessons done')),
      h('div', { class: 'section-title' }, 'Streak milestones'),
      next && h('div', { class: 'card' }, h('b', {}, `${next.daysAway} day${next.daysAway === 1 ? '' : 's'} away from ${next.name}`),
        h('div', { style: { marginTop: '8px' } }, ProgressBar(next.progress, 'var(--orange)'))),
      h('div', { class: 'badge-grid' }, p.milestones.map((m) => h('div', { class: 'badge' + (m.unlocked ? '' : ' locked') },
        h('div', { class: 'e' }, m.emoji), h('b', {}, m.name), h('small', {}, m.unlocked ? 'Unlocked!' : `${m.days}-day streak`)))),
      h('div', { class: 'section-title' }, 'Rewards'),
      h('div', { class: 'card' }, p.milestones.map((m) => h('p', { class: m.unlocked ? '' : 'muted' }, `${m.unlocked ? '✅' : '🔒'} ${m.days} days: ${m.reward}`))),
      Button('Lesson history', () => nav('/history'), 'ghost'));
  }).catch((e) => mount(body, h('p', { class: 'error-text' }, e.message)));
  return Layout('/profile', body);
}
