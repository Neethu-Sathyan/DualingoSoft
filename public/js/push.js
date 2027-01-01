// Web Push registration. Falls back to in-app banners when unsupported.
import { GET, POST } from './api.js';

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export async function registerSW() {
  if (!('serviceWorker' in navigator)) return null;
  try { return await navigator.serviceWorker.register('/sw.js'); } catch { return null; }
}

export async function pushState() {
  if (!supported()) return { ok: false, message: 'This browser does not support push. You will still see in-app reminders.' };
  if (Notification.permission === 'denied') return { ok: false, message: 'Notifications are blocked in your browser settings.' };
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub ? { ok: true, message: 'Push notifications are on for this device ✓' } : { ok: false, message: 'Get reminders even when the app is closed.' };
}

function b64ToBytes(s) {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export async function enablePush() {
  if (!supported()) return { ok: false, message: 'Push is not supported here. In-app reminders stay on.' };
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return { ok: false, message: 'Permission was not granted. In-app reminders stay on.' };
  try {
    const reg = (await navigator.serviceWorker.getRegistration()) || (await registerSW());
    await navigator.serviceWorker.ready;
    const { publicKey } = await GET('/api/push/key');
    const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) }));
    await POST('/api/push/subscribe', sub.toJSON());
    return { ok: true, message: 'Push notifications are on for this device ✓' };
  } catch (e) {
    return { ok: false, message: `Could not enable push (${e.message}). In-app reminders stay on.` };
  }
}
