import { h, mount } from '../dom.js';
import { POST, session } from '../api.js';
import { setUser, nav } from '../state.js';
import { Button } from '../components.js';

/** Login / Register. JWT is stored on success. */
export function AuthScreen() {
  let mode = sessionStorage.getItem('ds_invite') ? 'register' : 'login';
  const root = h('main', { class: 'screen no-tabs' });
  const draw = () => {
    const err = h('div', { class: 'error-text' });
    const f = (name, label, type = 'text', extra = {}) => h('label', { class: 'field' }, h('span', {}, label), h('input', { class: 'input', name, type, required: true, ...extra }));
    const form = h('form', { onSubmit: submit },
      mode === 'register' && f('displayName', 'Your name', 'text', { autocomplete: 'name', maxlength: 40, placeholder: 'Ada Lovelace' }),
      mode === 'register' && f('username', 'Username', 'text', { autocomplete: 'username', pattern: '[A-Za-z0-9_]{3,20}', placeholder: 'ada_codes' }),
      mode === 'register' && f('email', 'Email', 'email', { autocomplete: 'email', placeholder: 'you@example.com' }),
      mode === 'login' && f('login', 'Username or email', 'text', { autocomplete: 'username' }),
      f('password', 'Password', 'password', { autocomplete: mode === 'login' ? 'current-password' : 'new-password', minlength: 6 }),
      err,
      Button(mode === 'login' ? 'Log in' : 'Create account', null, mode === 'login' ? 'blue' : '', { type: 'submit' }));

    async function submit(e) {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(form));
      const btn = form.querySelector('button[type=submit]');
      btn.disabled = true; err.textContent = '';
      try {
        const r = mode === 'login'
          ? await POST('/api/auth/login', data)
          : await POST('/api/auth/register', { ...data, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, inviteCode: sessionStorage.getItem('ds_invite') || undefined });
        session.login(r.token, r.user);
        setUser(r.user);
        sessionStorage.removeItem('ds_invite');
        nav(r.user.track && r.user.level ? '/home' : '/pick');
      } catch (ex) { err.textContent = ex.message; btn.disabled = false; }
    }

    mount(root, 
      h('div', { class: 'auth-hero' },
        h('div', { class: 'logo-mark bounce' }, '</>'),
        h('div', { class: 'logo' }, 'DualigoSoft'),
        h('p', { class: 'muted', style: { fontWeight: 700 } }, 'Learn Python & C++ in 2 minutes a day.')),
      sessionStorage.getItem('ds_invite') && h('div', { class: 'banner friend' }, h('span', { class: 'emoji' }, '🤝'), h('div', {}, 'A friend invited you! Sign up to start a Friend Streak together.')),
      h('div', { class: 'tabs2' },
        h('button', { class: mode === 'login' ? 'on' : '', onClick: () => { mode = 'login'; draw(); } }, 'Log in'),
        h('button', { class: mode === 'register' ? 'on' : '', onClick: () => { mode = 'register'; draw(); } }, 'Sign up')),
      form);
  };
  draw();
  return root;
}
