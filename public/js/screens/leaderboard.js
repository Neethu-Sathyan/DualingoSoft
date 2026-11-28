import { h, mount } from '../dom.js';
import { GET, session } from '../api.js';
import { state, nav } from '../state.js';
import { Avatar, Spinner, Button } from '../components.js';
import { Layout } from '../layout.js';

const BOARDS = [
  { id: 'streak', label: '🔥 Streak', title: 'Current streak' },
  { id: 'level', label: '📚 Level', title: 'Level progress' },
  { id: 'longest', label: '🏆 Longest', title: 'Longest streak ever' },
  { id: 'xp', label: '⚡ XP', title: 'Total XP' },
];
const TRACKS = [['python', '🐍 Python'], ['cpp', '⚙️ C++']];
const LEVELS = [['beginner', '🌱 Beginner'], ['intermediate', '🚀 Intermediate'], ['advanced', '🧠 Advanced']];
const MEDALS = ['🥇', '🥈', '🥉'];

function valueText(board, r) {
  if (board === 'streak') return `🔥 ${r.value}`;
  if (board === 'longest') return `🏆 ${r.value}`;
  if (board === 'xp') return `⚡ ${r.value}`;
  return `${r.value} pts`;
}
function subText(board, r) {
  if (board === 'level') return `${r.lessonsDone}/${r.totalLessons} lessons · 🔥 ${r.streak}`;
  if (board === 'streak') return r.value ? 'days in a row' : 'start a streak today';
  return `🔥 ${r.streak} current streak`;
}

/** Leaderboards ranked by streaks and by progress in each course level. */
export function LeaderboardScreen() {
  const saved = session.pref('lb') || {};
  const sel = {
    board: saved.board || 'streak',
    scope: saved.scope || 'global',
    track: saved.track || state.user?.track || 'python',
    level: saved.level || state.user?.level || 'beginner',
  };
  const controls = h('div');
  const body = h('div', {}, Spinner());
  let reqId = 0;

  function drawControls() {
    const chip = (on, label, fn) => h('button', { class: 'chip' + (on ? ' on' : ''), onClick: fn, 'aria-pressed': String(on) }, label);
    mount(controls,
      h('div', { class: 'tabs2' },
        h('button', { class: sel.scope === 'global' ? 'on' : '', onClick: () => set({ scope: 'global' }) }, '🌍 Everyone'),
        h('button', { class: sel.scope === 'friends' ? 'on' : '', onClick: () => set({ scope: 'friends' }) }, '🤝 Friends')),
      h('div', { class: 'chips', role: 'tablist' }, BOARDS.map((b) => chip(sel.board === b.id, b.label, () => set({ board: b.id })))),
      sel.board === 'level' && h('div', { class: 'card', style: { marginTop: '12px', padding: '12px' } },
        h('div', { class: 'chips' }, TRACKS.map(([id, l]) => chip(sel.track === id, l, () => set({ track: id })))),
        h('div', { class: 'chips', style: { marginTop: '8px' } }, LEVELS.map(([id, l]) => chip(sel.level === id, l, () => set({ level: id }))))));
  }

  function set(patch) {
    Object.assign(sel, patch);
    session.pref('lb', sel);
    drawControls();
    load();
  }

  async function load() {
    const id = ++reqId;
    mount(body, Spinner());
    const q = new URLSearchParams({ board: sel.board, scope: sel.scope, ...(sel.board === 'level' ? { track: sel.track, level: sel.level } : {}) });
    try {
      const r = await GET('/api/leaderboards?' + q);
      if (id === reqId) draw(r);
    } catch (e) { if (id === reqId) mount(body, h('p', { class: 'error-text' }, e.message)); }
  }

  function draw(r) {
    const title = BOARDS.find((b) => b.id === r.board).title;
    const meRow = r.rows.find((x) => x.me);
    const heading = r.board === 'level'
      ? `${TRACKS.find((t) => t[0] === r.track)[1]} · ${LEVELS.find((l) => l[0] === r.level)[1]} (max ${r.maxPoints} pts)`
      : title;

    if (!r.rows.length || (r.rows.length === 1 && r.rows[0].me && !r.rows[0].value)) {
      mount(body,
        h('div', { class: 'section-title' }, heading),
        h('div', { class: 'card center' },
          h('div', { style: { fontSize: '48px' } }, r.scope === 'friends' ? '👯' : '🏁'),
          h('p', { class: 'muted' }, r.scope === 'friends' ? 'Add friends to compete with them here.' : r.board === 'level' ? 'Nobody has played this level yet. Be the first!' : 'The race is wide open. Finish a lesson to get on the board!'),
          r.scope === 'friends' ? Button('Invite friends', () => nav('/friends'), 'blue') : Button('Start a lesson', () => nav('/learn'))));
      return;
    }

    const podium = r.rows.slice(0, 3);
    mount(body,
      h('div', { class: 'section-title' }, heading),
      h('div', { class: 'podium' }, [podium[1], podium[0], podium[2]].map((p, i) => p ? h('div', { class: 'podium-spot p' + [2, 1, 3][i] + (p.me ? ' me' : '') },
        h('div', { class: 'medal' }, MEDALS[p.rank - 1] || `#${p.rank}`),
        Avatar(p.name, { frame: p.rank === 1 ? 'frame-fire' : '' }),
        h('b', { class: 'podium-name' }, p.me ? 'You' : p.name),
        h('div', { class: 'podium-val' }, valueText(r.board, p)),
        h('div', { class: 'podium-block' }, String(p.rank))) : h('div'))),
      h('div', { class: 'card', style: { marginTop: '12px' } }, r.rows.map((p) => h('div', { class: 'lb-row' + (p.me ? ' me' : '') },
        h('div', { class: 'rank' }, p.rank <= 3 ? MEDALS[p.rank - 1] : String(p.rank)),
        Avatar(p.name),
        h('div', { class: 'grow' },
          h('b', {}, p.me ? `${p.name} (you)` : p.name, p.badge ? ` ${p.badge}` : ''),
          h('div', { class: 'muted', style: { fontSize: '13px' } }, subText(r.board, p))),
        h('b', { style: { color: r.board === 'xp' ? 'var(--purple)' : r.board === 'level' ? 'var(--green-dark)' : 'var(--orange)', fontSize: '17px', whiteSpace: 'nowrap' } }, valueText(r.board, p))))),
      h('p', { class: 'muted center', style: { fontSize: '13px' } }, `${r.total} ${r.total === 1 ? 'learner' : 'learners'} on this board`),
      r.me && h('div', { class: 'my-rank' },
        h('span', { style: { fontSize: '22px' } }, '📍'),
        h('div', { class: 'grow' }, h('b', {}, `You're #${r.me.rank}`), h('div', { style: { fontSize: '13px' } }, rankCopy(r, meRow))),
        h('b', {}, valueText(r.board, { value: r.me.value }))));
  }

  function rankCopy(r, meRow) {
    if (r.me.rank === 1) return 'Top of the board. Keep it up! 👑';
    const ahead = r.rows.filter((x) => x.rank < r.me.rank).at(-1);
    if (!ahead) return 'Keep going!';
    const gap = ahead.value - r.me.value;
    if (r.board === 'streak' || r.board === 'longest') return gap ? `${gap} more day${gap === 1 ? '' : 's'} to pass ${ahead.name}` : `Tied with ${ahead.name}. One more day breaks it!`;
    if (r.board === 'level') return gap ? `${gap} more point${gap === 1 ? '' : 's'} to pass ${ahead.name}. Replay lessons for a better score!` : `Tied with ${ahead.name}`;
    return gap ? `${gap} XP to pass ${ahead.name}` : `Tied with ${ahead.name}`;
  }

  drawControls();
  load();
  return Layout('/leaderboard', h('h1', {}, 'Leaderboards'), h('p', { class: 'muted' }, 'See how you rank by streak and by level.'), controls, body, h('div', { style: { height: '70px' } }));
}
