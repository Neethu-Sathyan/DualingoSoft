const courses = { python: require('./python'), cpp: require('./cpp') };
const TRACKS = [
  { id: 'python', name: 'Python', emoji: '🐍', blurb: 'Friendly syntax, huge ecosystem.' },
  { id: 'cpp', name: 'C++', emoji: '⚙️', blurb: 'Fast, powerful, close to the metal.' },
];
const LEVELS = [
  { id: 'beginner', name: 'Beginner', emoji: '🌱', blurb: 'Never coded before? Start here.' },
  { id: 'intermediate', name: 'Intermediate', emoji: '🚀', blurb: 'You know the basics.' },
  { id: 'advanced', name: 'Advanced', emoji: '🧠', blurb: 'Ready for the deep end.' },
];
const byId = {};
for (const [track, levels] of Object.entries(courses))
  for (const [level, lessons] of Object.entries(levels))
    lessons.forEach((l, i) => { byId[l.id] = { ...l, track, level, order: i }; });

const isTrack = (t) => t in courses;
const isLevel = (l) => LEVELS.some((x) => x.id === l);
const lessonsFor = (track, level) => (courses[track]?.[level] || []).map((l) => byId[l.id]);
const get = (id) => byId[id];

/** Strip answers so the client can't read them. */
function publicLesson(l) {
  return {
    id: l.id, title: l.title, topic: l.topic, track: l.track, level: l.level,
    notesBefore: l.notesBefore, notesAfter: l.notesAfter,
    questions: l.questions.map(({ type, prompt, code, options }) => ({ type, prompt, code, options })),
  };
}

const norm = (s) => String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
function isCorrect(q, answer) {
  if (q.type === 'mc') return Number(answer) === q.answer;
  return q.answer.some((a) => norm(a) === norm(answer));
}
const correctText = (q) => (q.type === 'mc' ? q.options[q.answer] : q.answer[0]);

module.exports = { TRACKS, LEVELS, isTrack, isLevel, lessonsFor, get, publicLesson, isCorrect, correctText };
