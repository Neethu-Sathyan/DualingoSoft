import { h } from './dom.js';
import { state, nav } from './state.js';

export function TopBar() {
  const s = state.status;
  const streak = s?.streak ?? 0;
  return h('header', { class: 'topbar' },
    h('button', { class: 'stat-pill', onClick: () => nav('/learn'), title: 'Course' }, state.user?.track === 'cpp' ? '⚙️' : '🐍', h('span', { class: 'muted', style: { fontSize: '12px' } }, state.user?.track === 'cpp' ? 'C++' : 'Python')),
    h('button', { class: 'stat-pill flame' + (s?.doneToday ? '' : ' cold'), onClick: () => nav('/calendar'), title: 'Streak' }, '🔥', String(streak)),
    h('button', { class: 'stat-pill ice', onClick: () => nav('/home'), title: 'Streak Freezes' }, '🧊', String(s?.freezes ?? 0)),
    h('button', { class: 'stat-pill coin', onClick: () => nav('/profile'), title: 'Coins' }, '🪙', String(s?.coins ?? 0)),
    h('button', { class: 'stat-pill bell', onClick: () => nav('/inbox'), title: 'Notifications', 'aria-label': `Notifications, ${state.unread} unread` }, '🔔', state.unread ? h('span', { class: 'dot' }, String(state.unread)) : null));
}

const TABS = [
  ['/home', '🏠', 'Home'], ['/learn', '📚', 'Learn'], ['/leaderboard', '🏆', 'Ranks'], ['/friends', '🤝', 'Friends'], ['/profile', '🏅', 'Profile'], ['/settings', '⚙️', 'Settings'],
];
export function TabBar(active) {
  return h('nav', { class: 'tabbar' }, TABS.map(([path, ico, label]) =>
    h('button', { class: 'tab' + (active === path ? ' active' : ''), onClick: () => nav(path), 'aria-current': active === path ? 'page' : null }, h('span', { class: 'ico' }, ico), label)));
}

export function Layout(active, ...content) {
  return [TopBar(), h('main', { class: 'screen' }, content), TabBar(active)];
}
