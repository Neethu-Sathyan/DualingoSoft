import { h, mount } from '../dom.js';
import { GET, POST } from '../api.js';
import { state, setUser, nav } from '../state.js';
import { Button, Spinner } from '../components.js';

/** Ask which course and level BEFORE starting. */
export function PickScreen() {
  const root = h('main', { class: 'screen no-tabs' }, Spinner());
  let track = state.user?.track || null, level = state.user?.level || null, step = track ? 2 : 1;
  GET('/api/tracks').then(({ tracks, levels }) => {
    const draw = () => {
      const err = h('div', { class: 'error-text' });
      const choices = step === 1 ? tracks : levels;
      const sel = step === 1 ? track : level;
      mount(root, 
        h('div', { class: 'row', style: { marginBottom: '10px' } },
          step === 2 ? h('button', { class: 'x-btn', onClick: () => { step = 1; draw(); }, 'aria-label': 'Back' }, '←') : state.user?.track && h('button', { class: 'x-btn', onClick: () => nav('/home'), 'aria-label': 'Close' }, '✕'),
          h('div', { class: 'grow' }, h('div', { class: 'progress' }, h('span', { style: { width: step === 1 ? '50%' : '100%' } })))),
        h('h1', {}, step === 1 ? 'What do you want to learn?' : `What's your ${track === 'cpp' ? 'C++' : 'Python'} level?`),
        h('p', { class: 'muted' }, step === 1 ? 'You can switch anytime.' : 'We will start you at the right place. You can revisit any level later.'),
        h('div', { style: { marginTop: '16px' } }, choices.map((c) => h('button', {
          class: 'choice' + (sel === c.id ? ' on' : ''),
          onClick: () => { if (step === 1) track = c.id; else level = c.id; draw(); },
        }, h('span', { class: 'emoji' }, c.emoji), h('span', {}, h('b', {}, c.name), h('span', { class: 'muted' }, c.blurb))))),
        err,
        h('div', { class: 'spacer-bottom' }),
        h('div', { class: 'bottom-bar' }, Button(step === 1 ? 'Continue' : 'Start learning', async () => {
          if (step === 1) { step = 2; draw(); return; }
          try { const r = await POST('/api/me/level', { track, level }); setUser(r.user); nav('/learn'); } catch (e) { err.textContent = e.message; }
        }, '', { disabled: !sel || null })));
    };
    draw();
  });
  return root;
}
