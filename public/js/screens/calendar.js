import { h } from '../dom.js';
import { state, nav } from '../state.js';
import { StreakCalendar, StatBox, Spinner, Button } from '../components.js';
import { Layout } from '../layout.js';

/** Streak Calendar: the last 30 local days. */
export function CalendarScreen() {
  const s = state.status;
  if (!s) return Layout('/home', Spinner());
  const counts = s.calendar.reduce((a, d) => ((a[d.status] = (a[d.status] || 0) + 1), a), {});
  const first = new Date(s.calendar[0].date + 'T00:00:00Z'), last = new Date(s.calendar.at(-1).date + 'T00:00:00Z');
  const fmt = (d) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  return Layout('/home',
    h('h1', {}, 'Streak Calendar'),
    h('p', { class: 'muted' }, `${fmt(first)} to ${fmt(last)} · your local time (${s.timezone})`),
    h('div', { class: 'card' }, StreakCalendar(s.calendar)),
    h('div', { class: 'stats-grid' },
      StatBox('🔥', s.streak, 'Current streak'),
      StatBox('🏆', s.longestStreak, 'Longest streak'),
      StatBox('✅', (counts.completed || 0) + (counts.repaired || 0), 'Days done (30d)'),
      StatBox('🧊', counts.freeze || 0, 'Freezes used (30d)')),
    h('div', { style: { marginTop: '14px' } },
      s.doneToday ? h('p', { class: 'center muted' }, "Today's done. Nice work! 🎉") : Button("Do today's lesson", () => nav('/learn'))));
}
