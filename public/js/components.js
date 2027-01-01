// Reusable UI components. Each returns a DOM node.
import { h, md } from './dom.js';

const FLAME_PATH = 'M80 8c6 30 38 44 44 82 4 26-6 52-24 66 6-20 0-36-12-44 2 18-8 30-20 36-14-8-22-24-16-44-16 12-22 30-18 50-22-14-30-40-24-66 8-36 38-46 44-62 2 14 12 24 22 28-6-14-4-32 4-46z';

/** Big animated streak flame. state: 'lit' | 'cold' | 'frozen' */
export function StreakFlame({ count, state = 'lit', size = 160, onClick, animate = false }) {
  const svg = `<svg class="flame-svg ${state}${animate ? ' pop' : ''}" viewBox="0 0 160 180" aria-hidden="true">
    <defs><linearGradient id="fg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffc800"/><stop offset=".55" stop-color="#ff9600"/><stop offset="1" stop-color="#ff4b4b"/></linearGradient>
    <linearGradient id="fi" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3b0"/><stop offset="1" stop-color="#ffc800"/></linearGradient></defs>
    <path d="${FLAME_PATH}" fill="url(#fg)"/>
    <ellipse cx="80" cy="140" rx="38" ry="32" fill="url(#fi)" opacity=".55"/></svg>`;
  const wrap = h('div', { class: 'flame-wrap', style: { width: size + 'px', height: size * 1.125 + 'px' }, html: svg });
  wrap.appendChild(h('div', { class: 'flame-count' + (count > 999 ? ' small' : '') }, String(count)));
  if (animate) wrap.appendChild(h('div', { class: 'plus-one' }, '+1'));
  return h('div', { class: 'flame-hero', onClick, role: onClick ? 'button' : null, 'aria-label': `${count} day streak` },
    wrap,
    h('div', { class: 'flame-label' + (state === 'cold' ? ' cold' : '') }, count === 1 ? 'day streak!' : 'day streak!'));
}

/** Freeze inventory as ice cubes. */
export function FreezeCounter({ freezes, max = 3, compact = false }) {
  if (compact) return h('span', { class: 'stat-pill ice', title: `${freezes} Streak Freeze${freezes === 1 ? '' : 's'}` }, '🧊', String(freezes));
  const cubes = [];
  for (let i = 0; i < max; i++) cubes.push(h('div', { class: 'freeze-cube' + (i < freezes ? '' : ' empty') }, '🧊'));
  return h('div', { class: 'freeze-row' }, cubes);
}

export function ProgressBar(value, color) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  const bar = h('span', { style: { width: '0%', ...(color ? { '--c': color } : {}) } });
  requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.width = pct + '%'; }));
  return h('div', { class: 'progress', role: 'progressbar', 'aria-valuenow': Math.round(pct), 'aria-valuemin': 0, 'aria-valuemax': 100 }, bar);
}

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const dowIndex = (ymd) => (new Date(ymd + 'T00:00:00Z').getUTCDay() + 6) % 7;

/** 30-day calendar: completed / missed / freeze / repaired / today. */
export function StreakCalendar(days) {
  const cells = DOW.map((d) => h('div', { class: 'cal-head' }, d[0]));
  for (let i = 0; i < dowIndex(days[0].date); i++) cells.push(h('div'));
  for (const d of days) {
    const n = Number(d.date.slice(8));
    const tag = d.status === 'freeze' ? '🧊' : d.status === 'repaired' ? '🔧' : null;
    const label = { completed: 'completed', freeze: 'freeze used', repaired: 'repaired', missed: 'missed', today: 'today', none: 'before you joined' }[d.status];
    cells.push(h('div', { class: `cal-day ${d.status}`, title: `${d.date}: ${label}` }, String(n), tag && h('span', { class: 'tag' }, tag)));
  }
  return h('div', {},
    h('div', { class: 'cal-grid' }, cells),
    h('div', { class: 'legend' },
      h('span', {}, h('i', { style: { background: 'var(--orange)' } }), 'Completed'),
      h('span', {}, h('i', { style: { background: 'var(--blue)' } }), 'Freeze used'),
      h('span', {}, h('i', { style: { background: 'var(--purple)' } }), 'Repaired'),
      h('span', {}, h('i', { style: { border: '2px solid var(--line)' } }), 'Missed')));
}

/** Last 7 days as a compact strip for the home screen. */
export function WeekStrip(days) {
  const last = days.slice(-7);
  return h('div', { class: 'week-strip' }, last.map((d) => h('div', {},
    h('div', { class: 'd' }, DOW[dowIndex(d.date)]),
    h('div', { class: `cal-day ${d.status}`, style: { marginTop: '4px' } }, d.status === 'freeze' ? '🧊' : d.status === 'completed' || d.status === 'repaired' ? '✓' : ''))));
}

export function Banner(kind, emoji, text, action) {
  return h('div', { class: `banner ${kind}`, role: 'status' }, h('span', { class: 'emoji' }, emoji), h('div', { class: 'grow' }, text), action);
}

export function Button(label, onClick, variant = '', attrs = {}) {
  return h('button', { class: `btn ${variant}`, onClick, ...attrs }, label);
}

export function StatBox(icon, big, label) {
  return h('div', { class: 'stat-box' }, h('span', { class: 'ico' }, icon), h('div', {}, h('div', { class: 'big' }, String(big)), h('div', { class: 'lbl' }, label)));
}

export function CodeBlock(code) { return code ? h('pre', { class: 'code' }, h('code', {}, code)) : null; }

export function NoteCard(note, i) {
  return h('div', { class: 'note-card' }, h('p', {}, h('span', { class: 'num' }, String(i + 1)), md(note.text)), CodeBlock(note.code));
}

export function Avatar(name, { size = '', frame = '' } = {}) {
  const colors = ['#1cb0f6', '#58cc02', '#ff9600', '#ce82ff', '#ff4b4b', '#2b70c9'];
  const c = colors[[...name].reduce((a, ch) => a + ch.charCodeAt(0), 0) % colors.length];
  return h('div', { class: `avatar ${size} ${frame}`, style: { background: c } }, (name[0] || '?').toUpperCase());
}

/** Live countdown to local midnight. */
export function Countdown(msLeft) {
  const end = Date.now() + msLeft;
  const el = h('b', {});
  const tick = () => {
    const ms = Math.max(0, end - Date.now());
    const hh = Math.floor(ms / 3600e3), mm = Math.floor((ms % 3600e3) / 60e3), ss = Math.floor((ms % 60e3) / 1000);
    el.textContent = hh > 0 ? `${hh}h ${mm}m` : `${mm}m ${String(ss).padStart(2, '0')}s`;
    if (!el.isConnected && el._started) return;
    el._started = true;
    setTimeout(tick, 1000);
  };
  tick();
  return el;
}

// ---------- overlays ----------
const overlayRoot = () => document.getElementById('overlay-root');

/** Bottom sheet modal. Returns { close }. */
export function Sheet(content, { onClose } = {}) {
  const ov = h('div', { class: 'overlay' });
  const close = () => { ov.remove(); onClose?.(); };
  ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
  ov.appendChild(h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true' }, typeof content === 'function' ? content(close) : content));
  overlayRoot().appendChild(ov);
  return { close };
}

/** Full-screen takeover (celebrations, repair, welcome back). Returns a promise resolved on close. */
export function FullScreen(build, { effect } = {}) {
  return new Promise((resolve) => {
    const ov = h('div', { class: 'overlay full' });
    const close = (v) => { ov.remove(); resolve(v); };
    const screen = h('div', { class: 'full-screen', role: 'dialog', 'aria-modal': 'true' });
    if (effect === 'confetti') screen.appendChild(Confetti());
    if (effect === 'snow') screen.appendChild(Snow());
    screen.append(...[build(close)].flat());
    ov.appendChild(screen);
    overlayRoot().appendChild(ov);
  });
}

export function Confetti(n = 70) {
  const colors = ['#58cc02', '#ffc800', '#ff9600', '#1cb0f6', '#ce82ff', '#ff4b4b'];
  const box = h('div', { class: 'confetti', 'aria-hidden': 'true' });
  for (let i = 0; i < n; i++) {
    box.appendChild(h('i', { style: { left: Math.random() * 100 + '%', background: colors[i % colors.length], animationDelay: Math.random() * 0.8 + 's', animationDuration: 2 + Math.random() * 1.6 + 's' } }));
  }
  return box;
}
export function Snow(n = 26) {
  const box = h('div', { class: 'ice-burst', 'aria-hidden': 'true' });
  for (let i = 0; i < n; i++) box.appendChild(h('span', { style: { left: Math.random() * 100 + '%', animationDelay: Math.random() * 1.2 + 's' } }, Math.random() > .5 ? '❄️' : '🧊'));
  return box;
}

export function toast(title, body, emoji = '✨', ms = 4000) {
  const t = h('div', { class: 'toast' }, h('span', { style: { fontSize: '24px' } }, emoji), h('div', {}, h('b', {}, title), body && h('span', { class: 'muted' }, body)));
  document.getElementById('toast-root').appendChild(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, ms);
}

export function Spinner() { return h('div', { class: 'spinner', role: 'status', 'aria-label': 'Loading' }); }
