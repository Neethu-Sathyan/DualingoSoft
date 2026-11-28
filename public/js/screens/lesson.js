import { h, md, mount } from '../dom.js';
import { GET, POST } from '../api.js';
import { state, nav, setStatus } from '../state.js';
import { handleEvents } from '../events.js';
import { Button, NoteCard, CodeBlock, ProgressBar, Spinner, StreakFlame, Confetti } from '../components.js';

/** Notes before -> questions -> notes after -> results. */
export function LessonScreen({ id }) {
  const root = h('div', {}, Spinner());
  const answers = [];
  let lesson, qi = 0;

  const top = (pct) => h('div', { class: 'lesson-top' },
    h('button', { class: 'x-btn', onClick: () => { if (confirmLeave()) nav('/learn'); }, 'aria-label': 'Quit lesson' }, '✕'),
    h('div', { class: 'grow' }, ProgressBar(pct)));
  const confirmLeave = () => answers.length === 0 || window.confirm('Quit this lesson? Progress in this lesson will be lost.');

  GET('/api/lessons/' + id).then((r) => { lesson = r.lesson; notesBefore(); }).catch((e) => mount(root, h('main', { class: 'screen' }, h('p', { class: 'error-text' }, e.message), Button('Back', () => nav('/learn')))));

  function notesBefore() {
    mount(root, top(0), h('main', { class: 'screen no-tabs' },
      h('div', { class: 'section-title' }, '📖 Quick notes before you start'),
      h('h1', {}, lesson.title),
      h('p', { class: 'muted', style: { fontWeight: 700 } }, lesson.topic),
      lesson.notesBefore.map(NoteCard),
      h('div', { class: 'spacer-bottom' })),
    h('div', { class: 'bottom-bar' }, Button(`Start ${lesson.questions.length} questions`, () => question())));
  }

  function question() {
    const q = lesson.questions[qi];
    let picked = null;
    const check = Button('Check', onCheck, '', { disabled: true });
    let input;
    const body = h('main', { class: 'screen no-tabs' },
      h('div', { class: 'section-title' }, q.type === 'fill' ? '✍️ Fill in the blank' : '🤔 Choose the answer', h('span', { style: { float: 'right' } }, `${qi + 1}/${lesson.questions.length}`)),
      h('div', { class: 'q-prompt' }, md(q.prompt)),
      CodeBlock(q.code));
    if (q.type === 'mc') {
      const opts = q.options.map((o, i) => h('button', { class: 'option', onClick: () => {
        picked = i; opts.forEach((b, j) => b.classList.toggle('sel', j === i)); check.disabled = false;
      } }, h('span', { class: 'k' }, String(i + 1)), md(o)));
      body.append(h('div', { style: { marginTop: '14px' } }, opts));
      body._opts = opts;
    } else {
      input = h('input', { class: 'input mono', placeholder: 'Type your answer', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
        onInput: () => { picked = input.value; check.disabled = !input.value.trim(); },
        onKeydown: (e) => { if (e.key === 'Enter' && !check.disabled) onCheck(); } });
      body.append(h('div', { style: { marginTop: '14px' } }, input));
      setTimeout(() => input.focus(), 50);
    }
    body.append(h('div', { class: 'spacer-bottom' }));
    const bar = h('div', { class: 'bottom-bar' }, check);
    mount(root, top(qi / lesson.questions.length), body, bar);

    const keyHandler = (e) => {
      if (q.type === 'mc' && /^[1-4]$/.test(e.key) && body._opts && !check.dataset.done) body._opts[Number(e.key) - 1]?.click();
    };
    document.addEventListener('keydown', keyHandler);

    async function onCheck() {
      if (check.dataset.done) return;
      check.dataset.done = '1'; check.disabled = true;
      document.removeEventListener('keydown', keyHandler);
      let r;
      try { r = await POST(`/api/lessons/${lesson.id}/check`, { index: qi, answer: picked }); }
      catch (e) { check.dataset.done = ''; check.disabled = false; return alertBar(e.message); }
      answers[qi] = picked;
      if (q.type === 'mc') {
        body._opts.forEach((b, j) => { b.disabled = true; if (q.options[j] === r.correctAnswer) b.classList.add('right'); else if (j === picked) b.classList.add('wrong'); });
      } else { input.disabled = true; input.style.borderColor = r.correct ? 'var(--green)' : 'var(--red)'; }
      if (!r.correct) body.querySelector('.q-prompt').classList.add('shake');
      const last = qi === lesson.questions.length - 1;
      bar.replaceWith(h('div', { class: 'feedback ' + (r.correct ? 'right' : 'wrong') },
        h('h3', {}, r.correct ? ['Nice one! 🎉', 'Correct! ✨', 'You got it! 💪'][qi % 3] : 'Not quite. You will get it next time!'),
        !r.correct && h('p', {}, h('b', {}, 'Answer: '), md(r.correctAnswer)),
        h('p', {}, md(r.explain)),
        Button(last ? 'See the summary' : 'Continue', () => { if (last) notesAfter(); else { qi++; question(); } }, r.correct ? '' : 'red')));
    }
    function alertBar(msg) { bar.prepend(h('p', { class: 'error-text' }, msg)); }
  }

  function notesAfter() {
    const btn = Button('Finish lesson', finish, 'orange');
    const err = h('div', { class: 'error-text' });
    mount(root, top(1), h('main', { class: 'screen no-tabs' },
      h('div', { class: 'section-title' }, '🧠 Remember this'),
      h('h1', {}, `${lesson.title}: key takeaways`),
      lesson.notesAfter.map(NoteCard),
      err,
      h('div', { class: 'spacer-bottom' })),
    h('div', { class: 'bottom-bar' }, btn));

    async function finish() {
      btn.disabled = true;
      try {
        const r = await POST(`/api/lessons/${lesson.id}/complete`, { answers });
        setStatus(r.status);
        results(r);
      } catch (e) { err.textContent = e.message; btn.disabled = false; }
    }
  }

  function results(r) {
    const s = r.status;
    const pct = r.score / r.total;
    state.animateFlame = r.streakIncreased;
    const repairing = s.repair?.available;
    mount(root, h('main', { class: 'screen no-tabs center', style: { position: 'relative', overflow: 'hidden' } },
      pct >= 0.6 && Confetti(40),
      r.streakIncreased
        ? [StreakFlame({ count: s.streak, animate: true }), h('h1', { style: { color: 'var(--orange)' } }, s.streak === 1 ? 'Streak started!' : `${s.streak} day streak!`)]
        : [h('div', { class: 'hero-emoji', style: { fontSize: '80px' } }, pct === 1 ? '🏆' : pct >= .6 ? '🎉' : '💪'), h('h1', {}, pct === 1 ? 'Perfect lesson!' : 'Lesson complete!')],
      h('p', { style: { fontWeight: 700 } }, r.streakIncreased ? 'Your daily lesson is done. See you tomorrow!' : 'Extra practice makes you stronger.'),
      h('div', { class: 'stats-grid', style: { margin: '18px 0', textAlign: 'left' } },
        statTile('🎯', `${r.score}/${r.total}`, 'Score'),
        statTile('⚡', `+${r.xp}`, r.comeback ? 'XP (2x bonus!)' : 'XP'),
        statTile('🪙', `+${r.coins}`, r.comeback ? 'Coins (2x bonus!)' : 'Coins'),
        statTile('🔥', s.streak, 'Streak')),
      repairing && h('div', { class: 'banner risk', style: { textAlign: 'left' } }, h('span', { class: 'emoji' }, '🔧'),
        h('div', {}, h('b', {}, `${s.repair.tasksToday}/${s.repair.tasksNeeded} repair lessons done. `), 'One more lesson wins back your ', String(s.repair.lostStreak), '-day streak!')),
      h('div', { class: 'spacer-bottom' })),
    h('div', { class: 'bottom-bar' },
      repairing ? Button('Do one more lesson', () => nav('/learn'), 'orange') : Button('Continue', () => nav('/home')),
      Button('Review my answers', () => nav('/history/' + r.attemptId), 'ghost')));
    if (s.events?.length) handleEvents(s.events.filter((e) => e.type !== 'streak_increased'), s);
  }

  return root;
}

const statTile = (icon, big, lbl) => h('div', { class: 'stat-box' }, h('span', { class: 'ico' }, icon), h('div', {}, h('div', { class: 'big' }, String(big)), h('div', { class: 'lbl' }, lbl)));
