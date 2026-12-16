// Notifications: one record in `notifications` (the bell in the portal / console) plus a Web Push to
// every device that allowed it. Each notification names its audience with tokens, so people only see
// what concerns them:
//   all · residents · av:<avenue> (residents of one avenue) · hh:<household> · u:<uid>
//   estate (estate team) · staff-av:<avenue> (that avenue's admins)
// Admins get admin matters (new payments, requests, applications); residents get what is theirs
// (their payments, replies to their requests, direct messages) and estate / avenue notices. Private
// conversations are never announced to anyone else.
import { siteOrigin } from './util.js';
import { newId } from './firestore.js';

// Newest first in plain document-id order (no composite index needed): ids count down with time.
export const feedId = () => `${String(9e15 - Date.now()).padStart(16, '0')}${newId().slice(0, 6)}`;

/** The audience tokens a signed-in person belongs to. */
export const tokensOf = (user) => (user.role === 'resident' ? ['all', 'residents', `av:${user.avenue}`, `hh:${user.hh}`, `u:${user.uid}`]
  : user.role === 'avenue_admin' ? ['all', `staff-av:${user.avenue}`, `u:${user.uid}`]
    : ['admin', 'staff'].includes(user.role) ? ['all', 'estate', `u:${user.uid}`] : [`u:${user.uid}`]);
import { pushReady, sendPush } from './push.js';

const subsFor = async (db, token) => {
  const [kind, id] = token.split(':');
  if (kind === 'u') return db.query('push_subs', [['uid', '==', id]]);
  if (kind === 'hh') return db.query('push_subs', [['hh', '==', id]]);
  if (kind === 'av') return (await db.query('push_subs', [['avenue', '==', id]])).filter((s) => s.role === 'resident');
  if (kind === 'staff-av') return (await db.query('push_subs', [['avenue', '==', id]])).filter((s) => s.role === 'avenue_admin');
  if (kind === 'residents') return db.query('push_subs', [['role', '==', 'resident']], { limit: 3000 });
  if (kind === 'estate') return db.query('push_subs', [['role', 'in', ['admin', 'staff']]]);
  if (kind === 'all') return db.query('push_subs', [], { limit: 4000 });
  return [];
};

/**
 * ctx: { db, env, url, waitUntil }. n: { aud: [tokens], title, body, link, staffLink (for team devices), kind, from (uid), feed }.
 * feed: false sends the push only (chat messages already have their own unread badges).
 */
export async function notify(ctx, n) {
  const { db, env } = ctx;
  const aud = [...new Set(n.aud.filter(Boolean))];
  if (!aud.length) return;
  const doc = { aud, title: String(n.title).slice(0, 120), body: String(n.body || '').slice(0, 300), url: n.link || '', staffUrl: n.staffLink || '', kind: n.kind || 'general', from: n.from || '', createdAt: new Date(), expireAt: new Date(Date.now() + 60 * 864e5) };
  if (n.feed !== false) await db.commit([db.write.create(`notifications/${feedId()}`, doc)]).catch((e) => console.warn('notification', e?.message));
  if (!pushReady(ctx.env)) return;
  const job = (async () => {
    const lists = await Promise.all(aud.map((t) => subsFor(db, t).catch(() => [])));
    const seen = new Set(); const subs = [];
    for (const s of lists.flat()) { if (seen.has(s.id) || (n.from && s.uid === n.from)) continue; seen.add(s.id); subs.push(s); }
    const message = (s) => ({ title: doc.title, body: doc.body, url: (s.role !== 'resident' && n.staffLink) || doc.url, tag: n.tag || doc.kind, urgent: n.urgent === true });
    const site = siteOrigin(ctx.env, ctx.url);
    const subject = site.startsWith('https:') ? site : 'https://www.vhr.estate';
    const gone = [];
    for (let i = 0; i < subs.length; i += 25) {
      const res = await Promise.all(subs.slice(i, i + 25).map((s) => sendPush(env, s, message(s), subject)));
      res.forEach((r, j) => { if (r === 'gone') gone.push(subs[i + j].id); });
    }
    if (gone.length) await db.commit(gone.map((id) => db.write.delete(`push_subs/${id}`))).catch(() => {});
  })();
  if (ctx.waitUntil) ctx.waitUntil(job.catch(() => {})); else await job.catch(() => {});
}

/** Audience for something an avenue's admins and the estate team should act on. */
export const adminsOf = (avenue) => ['estate', avenue ? `staff-av:${avenue}` : ''];
