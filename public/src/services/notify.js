// Notifications in the portal and the console:
//  - a bell in the top bar with the latest notifications for this person (their payments, replies to
//    their requests, estate / avenue notices; for the team: things to act on), unread count kept per
//    person on this device;
//  - on first sign-in, a prompt to allow notifications on this device (Web Push), so they arrive even
//    when the app is closed. The service worker (sw.js) shows them and opens the right page on tap.
import { html, mount, $ } from '../core/dom.js';
import { icon } from '../components/ui.js';
import { session } from '../core/session.js';
import { api } from './api.js';
import { ago } from '../core/format.js';
import { toast } from '../components/toast.js';

const supported = () => 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window;
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };
const seenKey = () => `vhr.notif.seen.${session.uid}`;
const KIND_ICON = { payment: 'wallet', request: 'wrench', notice: 'megaphone', application: 'user-plus', chat: 'messages-square', general: 'bell' };
const b64 = (s) => { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')); return Uint8Array.from(b, (c) => c.charCodeAt(0)); };

/** Subscribes this device for push and registers it with the server (refreshed once a day). */
async function subscribe() {
  const { key } = await api.get('/push/key').catch(() => ({ key: '' }));
  if (!key) return false;
  const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error('service worker not ready')), 8000))]);
  let sub = await reg.pushManager.getSubscription();
  if (sub && sub.options?.applicationServerKey && btoa(String.fromCharCode(...new Uint8Array(sub.options.applicationServerKey))).replace(/=+$/, '') !== btoa(String.fromCharCode(...b64(key))).replace(/=+$/, '')) { await sub.unsubscribe(); sub = null; }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(key) });
  const mark = `vhr.push.${session.uid}`; const today = new Date().toISOString().slice(0, 10);
  if (store.get(mark) !== `${today}|${sub.endpoint.slice(-24)}`) { await api.post('/push/subscribe', sub.toJSON()); store.set(mark, `${today}|${sub.endpoint.slice(-24)}`); }
  return true;
}

export async function enablePush() {
  if (!supported()) { toast('This browser cannot show notifications. On iPhone, add VHR to your Home Screen first, then open it from there.', 'info'); return false; }
  const p = await Notification.requestPermission();
  if (p !== 'granted') { toast('Notifications are off. You can turn them on later in your browser settings.', 'info'); return false; }
  try { const ok = await subscribe(); if (ok) toast('Notifications are on for this device.'); return ok; } catch (e) { console.warn('push', e); toast('Could not turn on notifications on this device.', 'bad'); return false; }
}

/** Mounts the bell and the permission prompt into a portal / console shell. Returns a cleanup. */
export function initNotifications(shell) {
  const slot = $('[data-bell]', shell); if (!slot) return () => {};
  let items = []; let open = false; let stopped = false;
  const seen = () => Number(store.get(seenKey()) || 0);
  const unread = () => items.filter((n) => new Date(n.at).getTime() > seen()).length;
  const draw = () => {
    const n = unread();
    mount(slot, html`<button class="icon-btn bell" data-bell-btn aria-label="Notifications${n ? ` (${n} new)` : ''}" title="Notifications">${icon('bell')}${n ? html`<b class="bell-n">${n > 9 ? '9+' : n}</b>` : ''}</button>
      ${open ? html`<div class="menu notif-panel"><div class="notif-head"><b>Notifications</b>${supported() && Notification.permission !== 'granted' ? html`<button class="link-btn" data-allow>Turn on alerts</button>` : ''}</div>
        ${items.length ? items.map((x) => html`<a class="notif ${new Date(x.at).getTime() > seen() ? 'unread' : ''}" href="${x.url || '#'}">${icon(KIND_ICON[x.kind] || 'bell')}<span><b>${x.title}</b>${x.body ? html`<span>${x.body}</span>` : ''}<small>${ago(x.at)}</small></span></a>`) : html`<p class="muted small" style="padding:10px 12px">Nothing yet. Payments, replies and estate notices will show here.</p>`}</div>` : ''}`);
  };
  const load = async () => { try { items = (await api.get('/notifications')).items || []; draw(); } catch { /* offline or quota: keep what we have */ } };
  slot.addEventListener('click', (e) => {
    if (e.target.closest('[data-bell-btn], [data-allow], .notif-head')) e.stopPropagation(); // the panel redraws: keep page-level "click outside" handlers out of it
    if (e.target.closest('[data-allow]')) { e.preventDefault(); enablePush().then(draw); return; }
    if (e.target.closest('[data-bell-btn]')) {
      open = !open;
      if (open) { draw(); store.set(seenKey(), String(Math.max(Date.now(), ...items.map((x) => new Date(x.at).getTime())))); setTimeout(draw, 1500); } else draw();
      return;
    }
    if (e.target.closest('.notif')) { open = false; draw(); }
  });
  const outside = (e) => { if (open && !slot.contains(e.target)) { open = false; draw(); } };
  document.addEventListener('click', outside);
  // A push arrived while the app is open: refresh the list.
  const onMsg = (e) => { if (e.data?.type === 'vhr-push') load(); };
  navigator.serviceWorker?.addEventListener('message', onMsg);
  let last = Date.now();
  const onVis = () => { if (!document.hidden && Date.now() - last > 5 * 60e3) { last = Date.now(); load(); } };
  document.addEventListener('visibilitychange', onVis);
  draw(); load();

  // Ask once per sign-in on this device (and again a week after "Not now").
  if (supported()) {
    if (Notification.permission === 'granted') subscribe().catch(() => {});
    else if (Notification.permission === 'default' && Date.now() - Number(store.get('vhr.push.later') || 0) > 7 * 864e5) {
      setTimeout(() => {
        if (stopped || $('.push-ask')) return;
        const box = document.createElement('div'); box.className = 'push-ask'; box.setAttribute('role', 'dialog');
        mount(box, html`<span class="push-ask-i">${icon('bell')}</span><div><b>Turn on notifications?</b><p>${session.role === 'resident' ? 'Get told when your payment is confirmed, when the office replies to you, and about estate notices.' : 'Get told when payments, requests and applications need you.'}</p>
          <div class="row"><button class="btn btn-primary btn-sm" data-yes>Allow</button><button class="btn btn-sm btn-ghost" data-no>Not now</button></div></div>`);
        document.body.append(box);
        box.addEventListener('click', async (e) => {
          if (e.target.closest('[data-yes]')) { box.remove(); await enablePush(); draw(); }
          if (e.target.closest('[data-no]')) { box.remove(); store.set('vhr.push.later', String(Date.now())); }
        });
      }, 1800);
    }
  }
  return () => { stopped = true; document.removeEventListener('click', outside); document.removeEventListener('visibilitychange', onVis); navigator.serviceWorker?.removeEventListener('message', onMsg); $('.push-ask')?.remove(); };
}
