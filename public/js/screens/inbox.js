import { h, mount } from '../dom.js';
import { GET, POST } from '../api.js';
import { state, emitChange } from '../state.js';
import { Spinner } from '../components.js';
import { Layout } from '../layout.js';

export function InboxScreen() {
  const body = h('div', {}, Spinner());
  GET('/api/notifications').then((r) => {
    mount(body, h('h1', {}, 'Notifications'),
      r.notifications.length
        ? h('div', { class: 'card' }, r.notifications.map((n) => h('div', { class: 'inbox-item' + (n.read ? '' : ' unread') },
          h('b', {}, n.title), h('div', {}, n.body), h('div', { class: 'muted', style: { fontSize: '12px' } }, new Date(n.created_at + 'Z').toLocaleString()))))
        : h('div', { class: 'card center muted' }, 'No notifications yet. Reminders and friend updates will show up here.'));
    POST('/api/notifications/read').then(() => { state.unread = 0; emitChange(); });
  });
  return Layout('/home', body);
}
