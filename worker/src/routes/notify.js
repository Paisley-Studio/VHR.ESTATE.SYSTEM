// Notification devices (Web Push subscriptions) and chat alerts.
//   GET  /push/key           the public VAPID key the browser subscribes with
//   POST /push/subscribe     this device wants notifications (role, avenue, household from the token)
//   POST /push/unsubscribe   this device stops them
//   GET  /notifications      my latest notifications (the bell)
//   POST /notify/chat        after sending a chat message: tells the other person in a direct message,
//                            or the author of a message being replied to. Nobody else is told.
import { HttpError } from '../lib/http.js';
import { text } from '../lib/util.js';
import { notify, tokensOf } from '../lib/notify.js';
import { pushReady } from '../lib/push.js';

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const idOf = async (endpoint) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint))).slice(0, 40);
const okEndpoint = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && u.length < 1000; } catch { return false; } };

export default function register(add) {
  add('GET', '/push/key', async ({ env }) => ({ key: pushReady(env) ? env.VAPID_PUBLIC_KEY : '' }), { public: true });

  add('POST', '/push/subscribe', async ({ db, request, body, user }) => {
    const endpoint = String(body.endpoint || '');
    const p256dh = text(body.keys?.p256dh, 200); const auth = text(body.keys?.auth, 60);
    if (!okEndpoint(endpoint) || !p256dh || !auth) throw new HttpError(400, 'This browser did not give a valid push subscription.');
    const id = await idOf(endpoint);
    await db.commit([db.write.set(`push_subs/${id}`, {
      uid: user.uid, role: user.role || '', avenue: user.avenue || '', hh: user.hh || '', endpoint, p256dh, auth,
      ua: text(request.headers.get('user-agent'), 160), updatedAt: new Date(),
    })]);
    return { ok: true };
  }, { authed: true });

  add('POST', '/push/unsubscribe', async ({ db, body, user }) => {
    const endpoint = String(body.endpoint || ''); if (!okEndpoint(endpoint)) return { ok: true };
    const id = await idOf(endpoint); const s = await db.get(`push_subs/${id}`);
    if (s && s.uid === user.uid) await db.commit([db.write.delete(`push_subs/${id}`)]);
    return { ok: true };
  }, { authed: true });

  add('GET', '/notifications', async ({ db, user }) => {
    const rows = await db.query('notifications', [['aud', 'array-contains-any', tokensOf(user)]], { limit: 25 });
    const staff = user.role !== 'resident';
    return { items: rows.filter((n) => n.from !== user.uid).map((n) => ({ id: n.id, title: n.title, body: n.body, kind: n.kind, url: (staff && n.staffUrl) || n.url, at: n.createdAt })) };
  }, { authed: true });

  add('POST', '/notify/chat', async (ctx) => {
    const { db, body, user } = ctx;
    const cid = text(body.cid, 120); if (!cid) return { ok: true };
    const chat = await db.get(`chats/${cid}`);
    if (!chat) throw new HttpError(404, 'Chat not found.');
    const member = chat.type === 'direct' ? (chat.members || []).includes(user.uid)
      : ['admin', 'staff'].includes(user.role) || chat.avenue === 'all' || chat.avenue === user.avenue;
    if (!member) throw new HttpError(403, 'Not your chat.');
    const last = chat.lastMessage || {};
    if (last.from !== user.uid) return { ok: true }; // only the person who just sent it
    const to = new Set();
    if (chat.type === 'direct') (chat.members || []).filter((m) => m !== user.uid).forEach((m) => to.add(m));
    if (body.replyTo) {
      const m = await db.get(`chats/${cid}/messages/${text(body.replyTo, 60)}`);
      if (m?.from && m.from !== user.uid) to.add(m.from);
    }
    if (!to.size) return { ok: true };
    const who = String(user.name || last.name || 'Someone').split(' ')[0];
    await notify(ctx, {
      aud: [...to].map((u) => `u:${u}`), feed: false, from: user.uid, kind: 'chat', tag: `chat-${cid}`,
      title: chat.type === 'direct' ? `${who} sent you a message` : `${who} replied to you in ${chat.name || 'the avenue chat'}`,
      body: String(last.text || '').slice(0, 140), link: `/portal/chat/${cid}`, staffLink: `/admin/chat/${cid}`,
    });
    return { ok: true };
  }, { authed: true });
}
