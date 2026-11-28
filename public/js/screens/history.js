import { h, md, mount } from '../dom.js';
import { GET } from '../api.js';
import { nav } from '../state.js';
import { Spinner, Button, CodeBlock, NoteCard } from '../components.js';
import { Layout } from '../layout.js';

const LV = { beginner: '🌱 Beginner', intermediate: '🚀 Intermediate', advanced: '🧠 Advanced' };
const ringColor = (p) => (p === 1 ? 'var(--gold)' : p >= .6 ? 'var(--green)' : 'var(--orange)');

/** Every past attempt, grouped by course + level. */
export function HistoryScreen() {
  const body = h('div', {}, Spinner());
  GET('/api/history').then(({ attempts }) => {
    if (!attempts.length) return mount(body, h('h1', {}, 'Lesson history'), h('div', { class: 'card center' }, h('div', { style: { fontSize: '48px' } }, '📚'), h('p', { class: 'muted' }, 'Finish a lesson and it will appear here so you can review the questions anytime.'), Button('Start a lesson', () => nav('/learn'))));
    const groups = {};
    for (const a of attempts) (groups[`${a.track}|${a.level}`] ||= []).push(a);
    mount(body, h('h1', {}, 'Lesson history'), h('p', { class: 'muted' }, 'Revisit questions from any level you have played.'),
      Object.entries(groups).map(([k, list]) => {
        const [track, level] = k.split('|');
        return [h('div', { class: 'section-title' }, `${track === 'cpp' ? 'C++' : 'Python'} · ${LV[level]}`),
          h('div', { class: 'card' }, list.map((a) => h('div', { class: 'lb-row', style: { cursor: 'pointer' }, onClick: () => nav('/history/' + a.id) },
            h('div', { class: 'score-ring', style: { background: ringColor(a.score / a.total), color: '#fff' } }, `${a.score}/${a.total}`),
            h('div', { class: 'grow' }, h('b', {}, a.title), h('div', { class: 'muted', style: { fontSize: '13px' } }, `${a.local_date} · +${a.xp_earned} XP · +${a.coins_earned} 🪙`)),
            h('span', { class: 'muted' }, '›'))))];
      }));
  }).catch((e) => mount(body, h('p', { class: 'error-text' }, e.message)));
  return Layout('/learn', body);
}

/** One attempt: notes + every question with your answer and the right one. */
export function AttemptScreen({ id }) {
  const body = h('div', {}, Spinner());
  GET('/api/history/' + id).then((r) => {
    mount(body, 
      h('button', { class: 'link-btn', onClick: () => nav('/history') }, '← All history'),
      h('h1', {}, r.lesson.title),
      h('p', { class: 'muted' }, `${r.attempt.track === 'cpp' ? 'C++' : 'Python'} · ${LV[r.attempt.level]} · ${r.attempt.date} · Score ${r.attempt.score}/${r.attempt.total}`),
      h('details', { class: 'card' }, h('summary', { style: { fontWeight: 800, cursor: 'pointer' } }, '📖 Notes for this topic'),
        h('div', { style: { marginTop: '12px' } }, r.lesson.notesBefore.map(NoteCard), h('div', { class: 'section-title' }, 'Key takeaways'), r.lesson.notesAfter.map(NoteCard))),
      r.questions.map((q, i) => h('div', { class: 'card' },
        h('div', { class: 'row between' }, h('b', {}, `Question ${i + 1}`), h('span', { style: { fontWeight: 900, color: q.correct ? 'var(--green)' : 'var(--red)' } }, q.correct ? '✓ Correct' : '✗ Missed')),
        h('p', { style: { fontWeight: 700, marginTop: '8px' } }, md(q.prompt)),
        CodeBlock(q.code),
        q.type === 'mc'
          ? q.options.map((o, j) => h('div', { class: 'option' + (j === q.correctIndex ? ' right' : j === Number(q.yourAnswer) ? ' wrong' : ''), style: { cursor: 'default' } }, md(o), j === Number(q.yourAnswer) ? '  ← your answer' : ''))
          : h('p', {}, 'Your answer: ', h('code', {}, String(q.yourAnswer ?? '')), q.correct ? '' : [' · Correct: ', h('code', {}, q.correctAnswer)]),
        h('p', { class: 'muted' }, '💡 ', md(q.explain)))),
      Button('Practice this lesson again', () => nav('/lesson/' + r.lesson.id)));
  }).catch((e) => mount(body, h('p', { class: 'error-text' }, e.message)));
  return Layout('/learn', body);
}
