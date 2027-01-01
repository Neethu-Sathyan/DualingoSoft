// DualigoSoft client: hash router + app shell.
import { h, mount } from './dom.js';
import { session, setUnauthorizedHandler, GET } from './api.js';
import { state, nav, onChange, refreshStatus, refreshUser, applyTheme, markComebackSeen, emitChange } from './state.js';
import { configureEvents } from './events.js';
import { FullScreen, Button, Countdown, StreakFlame, toast } from './components.js';
import { TopBar } from './layout.js';
import { registerSW } from './push.js';
import { AuthScreen } from './screens/auth.js';
import { PickScreen } from './screens/pick.js';
import { Home } from './screens/home.js';
import { CalendarScreen } from './screens/calendar.js';
import { RepairScreen } from './screens/repair.js';
import { SettingsScreen } from './screens/settings.js';
import { LearnScreen } from './screens/learn.js';
import { LessonScreen } from './screens/lesson.js';
import { FriendsScreen, acceptInviteRoute } from './screens/friends.js';
import { ProfileScreen } from './screens/profile.js';
import { HistoryScreen, AttemptScreen } from './screens/history.js';
import { InboxScreen } from './screens/inbox.js';
import { LeaderboardScreen } from './screens/leaderboard.js';

const app = document.getElementById('app');
configureEvents({ nav, markComebackSeen });
setUnauthorizedHandler(() => { state.user = null; state.status = null; nav('/login'); });

const ROUTES = [
  [/^\/login$/, AuthScreen, { public: true }],
  [/^\/pick$/, PickScreen],
  [/^\/home$/, Home, { live: true }],
  [/^\/calendar$/, CalendarScreen, { live: true }],
  [/^\/repair$/, RepairScreen, { live: true }],
  [/^\/settings$/, SettingsScreen],
  [/^\/learn$/, LearnScreen],
  [/^\/lesson\/([\w-]+)$/, LessonScreen, { keys: ['id'], focus: true }],
  [/^\/friends$/, FriendsScreen],
  [/^\/profile$/, ProfileScreen],
  [/^\/history$/, HistoryScreen],
  [/^\/history\/(\d+)$/, AttemptScreen, { keys: ['id'] }],
  [/^\/inbox$/, InboxScreen],
  [/^\/leaderboard$/, LeaderboardScreen],
];

let current = null;
function render() {
  const path = location.hash.replace(/^#/, '') || '/home';
  const invite = path.match(/^\/invite\/([A-Za-z0-9]+)$/);
  if (invite) {
    if (!session.token) { sessionStorage.setItem('ds_invite', invite[1].toUpperCase()); return nav('/login'); }
    return acceptInviteRoute(invite[1]);
  }
  const route = ROUTES.find(([re]) => re.test(path));
  if (!route) return nav(session.token ? '/home' : '/login');
  const [re, Screen, opts = {}] = route;
  if (!opts.public && !session.token) return nav('/login');
  if (opts.public && session.token) return nav('/home');
  if (session.token && !opts.public && path !== '/pick' && !(state.user?.track && state.user?.level)) return nav('/pick');
  const m = path.match(re);
  const params = Object.fromEntries((opts.keys || []).map((k, i) => [k, m[i + 1]]));
  current = { path, opts };
  mount(app, Screen(params));
  window.scrollTo(0, 0);
  if (opts.live) liveRefresh(path);
}

// Status screens render instantly from cache, then refresh from the server.
async function liveRefresh(path) {
  const before = JSON.stringify(state.status);
  try {
    const s = await refreshStatus();
    if (current?.path === path && JSON.stringify(s) !== before) mount(app, ROUTES.find(([re]) => re.test(path))[1]({}));
    if (path === '/home') maybeStreakAtRisk(s);
  } catch { /* offline: cached view stays */ }
}

// Keep the top bar in sync with status/unread changes.
onChange(() => {
  applyTheme();
  const bar = app.querySelector('.topbar');
  if (bar) bar.replaceWith(TopBar());
});

/** "Streak at Risk" screen when no freeze can save the streak. Once per day. */
function maybeStreakAtRisk(s) {
  if (!s.atRisk || s.freezes > 0 || s.riskLevel === 'protected') return;
  const key = `risk:${s.today}`;
  if (session.pref('riskShown') === key) return;
  session.pref('riskShown', key);
  FullScreen((close) => [
    StreakFlame({ count: s.streak, size: 130 }),
    h('h1', { style: { color: 'var(--orange)' } }, 'Streak at Risk'),
    h('p', { style: { fontSize: '18px', fontWeight: 700 } }, `Your ${s.streak}-day streak needs today's lesson. You have no Streak Freezes left.`),
    h('p', { class: 'muted' }, 'Time left today: ', Countdown(s.msUntilMidnight)),
    h('div', { class: 'actions' },
      Button('Save my streak (2 mins)', () => { close(); nav('/learn'); }, 'orange'),
      h('button', { class: 'link-btn', onClick: () => close() }, 'Later')),
  ]);
}

// In-app notifications: poll the inbox, show new ones as toasts (and system notifications
// when push is not set up but permission is granted).
let lastSeen = Number(session.pref('lastNotif') || 0);
async function pollNotifications() {
  if (!session.token) return;
  try {
    const r = await GET('/api/notifications');
    state.unread = r.unread; emitChange();
    const fresh = r.notifications.filter((n) => n.id > lastSeen && !n.read).reverse();
    if (fresh.length) {
      lastSeen = Math.max(...fresh.map((n) => n.id)); session.pref('lastNotif', lastSeen);
      const pushOn = !!(await navigator.serviceWorker?.getRegistration())?.pushManager && (await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription());
      for (const n of fresh.slice(-2)) {
        toast(n.title, n.body, n.kind.startsWith('friend') ? '🤝' : '🔔', 6000);
        if (!pushOn && document.hidden && 'Notification' in window && Notification.permission === 'granted') new Notification(n.title, { body: n.body, icon: '/icons/icon.svg' });
      }
    }
  } catch { /* ignore */ }
}

async function boot() {
  applyTheme();
  registerSW();
  if (session.token) {
    try { await refreshUser(); } catch { /* handled by 401 handler or offline */ }
  }
  window.addEventListener('hashchange', render);
  render();
  pollNotifications();
  setInterval(pollNotifications, 3 * 60 * 1000); // light on students' data and on the free server
  // When the app comes back to the foreground (maybe after midnight), refresh.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && session.token) { pollNotifications(); if (current?.opts.live) liveRefresh(current.path); }
  });
}
boot();
