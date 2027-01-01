// Shared app state + helpers used by every screen.
import { GET, POST, session } from './api.js';
import { handleEvents } from './events.js';

export const state = {
  user: session.user,
  status: session.cachedStatus,
  unread: 0,
  animateFlame: false,
  dev: false,
};

const listeners = new Set();
export const onChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const emitChange = () => listeners.forEach((fn) => fn(state));

export function nav(path) {
  if (location.hash === '#' + path) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = path;
}

/** Fetch streak status from the server (source of truth) and play any events. */
export async function refreshStatus({ events = true } = {}) {
  const s = await GET('/api/streak');
  state.status = s;
  emitChange();
  if (events && s.events?.length) await handleEvents(s.events, s);
  return s;
}

export function setStatus(s) {
  state.status = s;
  session.cachedStatus = { ...s, events: [] };
  emitChange();
}

export async function refreshUser() {
  const { user } = await GET('/api/me');
  state.user = user; session.user = user;
  return user;
}

export function setUser(u) { state.user = u; session.user = u; }

export const hasBadge = (id) => !!state.status?.milestones?.find((m) => m.id === id && m.unlocked);

export function applyTheme() {
  const pref = session.pref('theme') || 'auto';
  const theme = pref === 'crystal' && !hasBadge('diamond_club') ? 'auto' : pref;
  if (theme === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', theme);
  const fire = session.pref('fireIcon') !== false && hasBadge('streak_society');
  document.getElementById('favicon').href = fire ? '/icons/icon-fire.svg' : '/icons/icon.svg';
}

export async function markComebackSeen() { try { await POST('/api/streak/comeback-seen'); } catch { /* ignore */ } }
