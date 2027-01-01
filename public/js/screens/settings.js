import { h, mount } from '../dom.js';
import { state, nav, setUser, refreshStatus, applyTheme, hasBadge } from '../state.js';
import { GET, PUT, POST, session } from '../api.js';
import { Button, toast } from '../components.js';
import { Layout } from '../layout.js';
import { enablePush, pushState } from '../push.js';

const fmt12 = (hhmm) => { const [H, M] = hhmm.split(':').map(Number); return `${((H + 11) % 12) + 1}:${String(M).padStart(2, '0')} ${H < 12 ? 'AM' : 'PM'}`; };
const minus = (hhmm, mins) => { const [H, M] = hhmm.split(':').map(Number); const t = Math.max(0, H * 60 + M - mins); return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };

/** Settings: reminder time, notifications, timezone, theme, account. */
export function SettingsScreen() {
  const u = state.user;
  const msg = h('div', { class: 'error-text', style: { color: 'var(--green-dark)' } });
  const err = h('div', { class: 'error-text' });
  const flash = (el, t) => { el.textContent = t; setTimeout(() => { if (el.textContent === t) el.textContent = ''; }, 2500); };

  async function save(patch) {
    err.textContent = '';
    try {
      const r = await PUT('/api/settings', patch);
      setUser(r.user);
      flash(msg, 'Saved ✓');
      return r;
    } catch (e) { err.textContent = e.message; throw e; }
  }

  // ----- reminder time -----
  const time = h('input', { type: 'time', class: 'time-input', value: u.reminderTime, 'aria-label': 'Daily reminder time' });
  const schedule = h('div');
  const drawSchedule = (t) => {
    const morning = minus(t, 180) < '09:00' ? minus(t, 180) : '09:00';
    mount(schedule, h('div', { class: 'stack', style: { marginTop: '12px' } },
      schedRow('☀️', fmt12(morning), 'Morning nudge', '"Your daily lesson is ready, takes 2 mins"'),
      schedRow('🔥', fmt12(t), 'Evening reminder', '"Your streak ends in a few hours"'),
      schedRow('⏰', '11:30 PM', 'Last call', '"1 tap to save your streak"')),
      h('p', { class: 'muted', style: { fontSize: '13px', marginTop: '10px' } }, 'Nudges only arrive if you have not done your lesson yet.'));
  };
  drawSchedule(u.reminderTime);
  time.addEventListener('change', async () => { drawSchedule(time.value); try { await save({ reminderTime: time.value }); } catch { time.value = state.user.reminderTime; drawSchedule(time.value); } });
  const presets = h('div', { class: 'chips', style: { marginTop: '10px' } }, ['07:30', '12:00', '18:00', '20:00', '21:30'].map((t) =>
    h('button', { class: 'chip' + (u.reminderTime === t ? ' on' : ''), onClick: async (e) => {
      time.value = t; drawSchedule(t); await save({ reminderTime: t }).catch(() => {});
      presets.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c === e.currentTarget));
    } }, fmt12(t) + (t === '20:00' ? ' (default)' : ''))));

  // ----- notifications -----
  const notifToggle = h('input', { type: 'checkbox', checked: u.notificationsOn || null });
  notifToggle.addEventListener('change', () => save({ notificationsOn: notifToggle.checked }).catch(() => {}));
  const pushStatus = h('p', { class: 'muted', style: { fontSize: '13px', margin: '8px 0' } });
  const pushBtn = Button('Enable phone/desktop notifications', async () => {
    pushBtn.disabled = true;
    const r = await enablePush();
    pushStatus.textContent = r.message;
    pushBtn.disabled = r.ok;
    if (r.ok) toast('Notifications on', "We'll nudge you before your streak ends.", '🔔');
  }, 'blue small');
  pushState().then((p) => { pushStatus.textContent = p.message; if (p.ok) pushBtn.disabled = true; });

  // ----- timezone -----
  const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const zones = (Intl.supportedValuesOf?.('timeZone') || [u.timezone, detected]).filter((v, i, a) => a.indexOf(v) === i);
  if (!zones.includes(u.timezone)) zones.unshift(u.timezone);
  const tzSel = h('select', { class: 'input' }, zones.map((z) => h('option', { value: z, selected: z === u.timezone || null }, z.replace(/_/g, ' '))));
  tzSel.addEventListener('change', async () => { try { await save({ timezone: tzSel.value }); await refreshStatus(); } catch { tzSel.value = state.user.timezone; } });

  // ----- theme -----
  const themes = [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark'], ['crystal', '💎 Crystal']];
  const themeChips = h('div', { class: 'chips' }, themes.map(([id, label]) => {
    const locked = id === 'crystal' && !hasBadge('diamond_club');
    return h('button', { class: 'chip' + ((session.pref('theme') || 'auto') === id ? ' on' : ''), disabled: locked || null, title: locked ? 'Unlock at a 30-day streak (Diamond Club)' : null, style: locked ? { opacity: .5 } : null,
      onClick: (e) => { session.pref('theme', id); applyTheme(); themeChips.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c === e.currentTarget)); } }, locked ? '🔒 Crystal' : label);
  }));

  // ----- name -----
  const nameInput = h('input', { class: 'input', value: u.displayName, maxlength: 40 });
  nameInput.addEventListener('change', () => save({ displayName: nameInput.value }).catch(() => {}));

  const dev = h('div');
  GET('/api/dev').then((d) => { if (d.enabled) mount(dev, DevPanel(d)); }).catch(() => {});

  return Layout('/settings',
    h('h1', {}, 'Settings'),
    msg, err,
    h('div', { class: 'section-title' }, 'Daily reminder'),
    h('div', { class: 'card' },
      h('label', { class: 'field' }, h('span', {}, 'Remind me at'), time),
      presets, schedule),
    h('div', { class: 'section-title' }, 'Notifications'),
    h('div', { class: 'card' },
      h('div', { class: 'row between' }, h('div', {}, h('b', {}, 'Streak reminders'), h('div', { class: 'muted', style: { fontSize: '13px' } }, 'In-app and push nudges')),
        h('label', { class: 'switch' }, notifToggle, h('span', { class: 'slider' }))),
      pushStatus, pushBtn),
    h('div', { class: 'section-title' }, 'Time zone'),
    h('div', { class: 'card' },
      h('p', { class: 'muted', style: { fontSize: '14px' } }, 'Your streak day resets at midnight in this time zone. You can change it once a day.'),
      tzSel,
      detected !== u.timezone && h('button', { class: 'link-btn', onClick: () => { tzSel.value = detected; tzSel.dispatchEvent(new Event('change')); } }, `Use my device time zone (${detected})`)),
    h('div', { class: 'section-title' }, 'Appearance'),
    h('div', { class: 'card' }, themeChips,
      hasBadge('streak_society') && h('label', { class: 'row', style: { marginTop: '12px' } },
        h('input', { type: 'checkbox', checked: session.pref('fireIcon') !== false || null, onChange: (e) => { session.pref('fireIcon', e.target.checked); applyTheme(); } }),
        'Use the golden Streak Society app icon')),
    h('div', { class: 'section-title' }, 'Course'),
    h('div', { class: 'card' },
      h('p', {}, `Current: ${u.track === 'cpp' ? 'C++' : 'Python'} · ${cap(u.level)}`),
      Button('Change course or level', () => nav('/pick'), 'ghost'),
      Button('Lesson history', () => nav('/history'), 'ghost')),
    h('div', { class: 'section-title' }, 'Account'),
    h('div', { class: 'card' },
      h('label', { class: 'field' }, h('span', {}, 'Display name'), nameInput),
      h('p', { class: 'muted' }, `@${u.username} · ${u.email}`),
      Button('Log out', () => { session.logout(); location.hash = '/login'; location.reload(); }, 'ghost')),
    dev);
}

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');

function schedRow(icon, time, title, copy) {
  return h('div', { class: 'row' }, h('span', { style: { fontSize: '24px' } }, icon),
    h('div', { class: 'grow' }, h('b', {}, `${time} · ${title}`), h('div', { class: 'muted', style: { fontSize: '13px' } }, copy)));
}

/** Time travel for demos (only when the server runs with DEV_TOOLS=1). */
function DevPanel(d) {
  const info = h('p', { class: 'muted', style: { fontSize: '13px' } }, `Server clock offset: ${d.offsetHours}h`);
  const go = async (path, body) => {
    const r = await POST(path, body);
    if (r.offsetHours !== undefined) info.textContent = `Server clock offset: ${r.offsetHours}h (${new Date(r.now).toLocaleString()})`;
    await refreshStatus();
    toast('Dev tools', path.split('/').pop(), '🛠️', 1500);
  };
  return h('div', {}, h('div', { class: 'section-title' }, 'Developer tools'),
    h('div', { class: 'dev-panel' },
      h('p', { style: { fontSize: '14px' } }, 'Time travel to test streaks, freezes, repair and comebacks. Affects the whole server.'),
      h('div', { class: 'chips' },
        h('button', { class: 'chip', onClick: () => go('/api/dev/advance', { hours: 1 }) }, '+1 hour'),
        h('button', { class: 'chip', onClick: () => go('/api/dev/advance', { hours: 24 }) }, '+1 day'),
        h('button', { class: 'chip', onClick: () => go('/api/dev/advance', { hours: 48 }) }, '+2 days'),
        h('button', { class: 'chip', onClick: () => go('/api/dev/advance', { hours: 24 * 8 }) }, '+8 days'),
        h('button', { class: 'chip', onClick: () => go('/api/dev/coins', { coins: 100 }) }, '+100 coins'),
        h('button', { class: 'chip', onClick: () => go('/api/dev/remind') }, 'Run reminders'),
        h('button', { class: 'chip', onClick: () => go('/api/dev/reset-clock') }, 'Reset clock')),
      info));
}
