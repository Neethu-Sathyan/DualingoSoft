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

let onUnauthorized = () => {};
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };

export async function api(method, path, body) {
  const res = await fetch(path, {
    method,
    headers: { 'content-type': 'application/json', ...(session.token ? { authorization: `Bearer ${session.token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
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
