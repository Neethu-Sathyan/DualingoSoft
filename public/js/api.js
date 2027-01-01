// API client: attaches the JWT and caches the last streak status in localStorage,
// so the flame shows instantly (and offline) before the server answers.
const TOKEN = 'ds_token', USER = 'ds_user', STATUS = 'ds_status';
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};
export const session = {
  get token() { return store.get(TOKEN); },
  get user() { return store.get(USER); },
  set user(u) { store.set(USER, u); },
  get cachedStatus() { return store.get(STATUS); },
  set cachedStatus(s) { store.set(STATUS, s); },
  login(token, user) { store.set(TOKEN, token); store.set(USER, user); },
  logout() { [TOKEN, USER, STATUS].forEach((k) => store.set(k, null)); },
  pref(k, v) { const p = store.get('ds_prefs') || {}; if (v === undefined) return p[k]; p[k] = v; store.set('ds_prefs', p); },
};

// Empty when the server also serves these files; the Netlify build fills in the server's address.
const BASE = (document.querySelector('meta[name="api-base"]')?.content || '').replace(/\/$/, '');

// The free server sleeps when nobody uses it. Tell the student why the first request is slow.
let waiting = 0, wakeTimer = null;
function watchSlow(delta) {
  waiting += delta;
  if (waiting && !wakeTimer) {
    wakeTimer = setTimeout(() => { document.body.classList.add('waking'); }, 4000);
  } else if (!waiting) {
    clearTimeout(wakeTimer); wakeTimer = null;
    document.body.classList.remove('waking');
  }
}

let onUnauthorized = () => {};
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };

export async function api(method, path, body) {
  let res;
  watchSlow(1);
  try {
    res = await fetch(BASE + path, {
      method,
      headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(session.token ? { authorization: `Bearer ${session.token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Could not reach the server. Check your internet and try again.');
  } finally { watchSlow(-1); }
  let data = {};
  try { data = await res.json(); } catch { /* empty */ }
  if (res.status === 401 && session.token) { session.logout(); onUnauthorized(); }
  if (!res.ok) throw Object.assign(new Error(data.error || 'Request failed'), { status: res.status });
  if (data && typeof data.streak === 'number' && data.calendar) session.cachedStatus = { ...data, events: [] };
  if (data?.status?.calendar) session.cachedStatus = { ...data.status, events: [] };
  return data;
}
export const GET = (p) => api('GET', p);
export const POST = (p, b) => api('POST', p, b || {});
export const PUT = (p, b) => api('PUT', p, b || {});
