// Notifications: stored in an in-app inbox and, when the browser subscribed,
// delivered as real Web Push notifications (works with the app closed).
const webpush = require('web-push');
const { db } = require('./db');

function vapid() {
  let row = db.prepare("SELECT v FROM kv WHERE k = 'vapid'").get();
  if (!row) {
    const keys = webpush.generateVAPIDKeys();
    row = { v: JSON.stringify(keys) };
    db.prepare("INSERT INTO kv (k, v) VALUES ('vapid', ?)").run(row.v);
  }
  return JSON.parse(row.v);
}
const KEYS = vapid();
webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@dualigosoft.local', KEYS.publicKey, KEYS.privateKey);

/** Insert a notification (deduped by key) and push it. Returns true if new. */
function notify(userId, { kind, title, body, dedupe = null, url = '/#/home' }) {
  const r = db.prepare('INSERT OR IGNORE INTO notifications (user_id, kind, title, body, dedupe_key) VALUES (?, ?, ?, ?, ?)')
    .run(userId, kind, title, body, dedupe);
  if (!r.changes) return false;
  const subs = db.prepare('SELECT id, json FROM push_subscriptions WHERE user_id = ?').all(userId);
  for (const s of subs) {
    webpush.sendNotification(JSON.parse(s.json), JSON.stringify({ title, body, url, tag: kind }))
      .catch((e) => { if (e.statusCode === 404 || e.statusCode === 410) db.prepare('DELETE FROM push_subscriptions WHERE id = ?').run(s.id); });
  }
  return true;
}

module.exports = { notify, publicKey: KEYS.publicKey };
