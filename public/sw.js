// Service worker: receives Web Push reminders even when the app is closed.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data.json(); } catch { data = { title: 'DualigoSoft', body: event.data?.text() }; }
  event.waitUntil(self.registration.showNotification(data.title || 'DualigoSoft', {
    body: data.body, tag: data.tag, icon: '/icons/icon.svg', badge: '/icons/icon.svg', data: { url: data.url || '/#/home' },
  }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url || '/#/home';
  event.waitUntil(self.clients.matchAll({ type: 'window' }).then((list) => {
    for (const c of list) { if ('focus' in c) { c.navigate(url); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
