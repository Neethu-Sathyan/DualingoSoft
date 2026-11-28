import { h, mount } from '../dom.js';
import { GET } from '../api.js';
import { state, nav } from '../state.js';
import { Button, Spinner, ProgressBar } from '../components.js';
import { Layout } from '../layout.js';

const LV = { beginner: 'Beginner 🌱', intermediate: 'Intermediate 🚀', advanced: 'Advanced 🧠' };

/** Lesson path for the chosen course + level, plus quick access to other levels. */
export function LearnScreen() {
  const body = h('div', {}, Spinner());
  const u = state.user;
  Promise.all([GET('/api/lessons'), GET('/api/progress')]).then(([l, p]) => {
    const offsets = [0, 60, 0, -60];
    const doneCount = l.lessons.filter((x) => x.done).length;
    mount(body, 
      h('div', { class: 'unit-header' },
        h('div', { style: { fontWeight: 800, opacity: .85, fontSize: '13px', textTransform: 'uppercase' } }, `${u.track === 'cpp' ? 'C++' : 'Python'} · ${LV[l.level]}`),
        h('h2', {}, state.status?.doneToday ? 'Daily lesson done! Keep practising' : "Today's mini-lesson takes 2 mins"),
        h('div', { style: { marginTop: '8px' } }, ProgressBar(doneCount / l.lessons.length, '#fff')),
        h('div', { style: { fontSize: '13px', marginTop: '6px', fontWeight: 700 } }, `${doneCount}/${l.lessons.length} lessons done`)),
      h('div', { class: 'path' }, l.lessons.map((x, i) => h('div', { class: 'node-wrap', style: { transform: `translateX(${offsets[i % 4]}px)` } },
        h('button', { class: 'node' + (x.done ? ' done' : ''), disabled: !x.unlocked || null, onClick: () => nav('/lesson/' + x.id), 'aria-label': x.title },
          x.done ? '⭐' : x.unlocked ? '▶' : '🔒'),
        h('div', { class: 't' }, x.title),
        h('div', { class: 's' }, x.done ? `Best ${x.best}/${x.questions} · tap to replay` : x.topic)))),
      h('div', { class: 'section-title' }, 'Your levels'),
      p.levels.length ? h('div', {}, p.levels.map((lv) => h('div', { class: 'card tap', onClick: async () => {
        const { POST } = await import('../api.js'); const { setUser } = await import('../state.js');
        const r = await POST('/api/me/level', { track: lv.track, level: lv.level }); setUser(r.user); nav('/learn');
      } }, h('div', { class: 'row between' },
        h('div', {}, h('b', {}, `${lv.track === 'cpp' ? 'C++' : 'Python'} · ${LV[lv.level]}`), h('div', { class: 'muted', style: { fontSize: '13px' } }, `${lv.lessonsDone}/${lv.totalLessons} lessons`)),
        lv.track === u.track && lv.level === u.level ? h('span', { class: 'chip on' }, 'Current') : h('span', { class: 'chip' }, 'Switch'))))) : null,
      Button('Change course / level', () => nav('/pick'), 'ghost'),
      Button('Review past questions', () => nav('/history'), 'ghost'));
  }).catch((e) => mount(body, h('p', { class: 'error-text' }, e.message), Button('Pick a level', () => nav('/pick'))));
  return Layout('/learn', body);
}
