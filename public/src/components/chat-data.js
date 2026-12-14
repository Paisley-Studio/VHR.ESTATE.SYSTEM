// Avenue chat: Firestore data access (live, straight from the browser; Security Rules verify the sender
// and membership on every write, so nobody can post as someone else or into another avenue's group).
//
//   chats/{cid}                    group_<avenue> (one per avenue) · group_all (whole estate) · dm_<uidA>_<uidB>
//     { type, avenue, name, members[], lastMessage{text,from,name,kind}, lastAt }
//   chats/{cid}/messages/{mid}     { from, name, photo, kind, text, file{url,name,type,size,duration}, replyTo, reactions{emoji:[uid]}, at, deleted, edited }
//   chats/{cid}/reads/{uid}        { uid, at }   read receipts + unread counts
//   chats/{cid}/typing/{uid}       { name, at }  "typing…" / "recording…"
import {
  collection, collectionGroup, doc, query, where, orderBy, limit, limitToLast, onSnapshot, setDoc, updateDoc, addDoc, getDoc,
  serverTimestamp, arrayUnion, arrayRemove, getCountFromServer, Timestamp,
} from 'firebase/firestore';
import { db, firestore } from '../services/firebase.js';

await firestore();
import { session, isEstateStaff } from '../core/session.js';

const chats = () => collection(db, 'chats');
const msgs = (cid) => collection(db, 'chats', cid, 'messages');
export const dmId = (a, b) => `dm_${[a, b].sort().join('_')}`;
export const millisOf = (t) => (t?.toMillis ? t.toMillis() : t instanceof Date ? t.getTime() : t ? new Date(t).getTime() : 0);

/** Live list of the chats this person belongs to (groups + direct messages), newest first. */
export function watchChats(cb, onError) {
  let groups = []; let dms = [];
  const emit = () => cb([...groups, ...dms].sort((a, b) => millisOf(b.lastAt) - millisOf(a.lastAt)));
  const shape = (s) => s.docs.map((d) => ({ id: d.id, ...d.data() }));
  const gq = isEstateStaff()
    ? query(chats(), where('type', '==', 'group'))
    : query(chats(), where('type', '==', 'group'), where('avenue', 'in', [session.avenue || '-', 'all']));
  const offs = [
    onSnapshot(gq, (s) => { groups = shape(s); emit(); }, (e) => { console.error('chats', e); onError?.(e); }),
    onSnapshot(query(chats(), where('members', 'array-contains', session.uid)), (s) => { dms = shape(s); emit(); }, (e) => console.error('dms', e)),
  ];
  return () => offs.forEach((o) => o());
}

/** My read marks for every chat: { [cid]: millis }. */
export function watchMyReads(cb) {
  return onSnapshot(query(collectionGroup(db, 'reads'), where('uid', '==', session.uid)), (s) => {
    const out = {}; s.docs.forEach((d) => { out[d.ref.parent.parent.id] = millisOf(d.data().at); }); cb(out);
  }, (e) => { console.warn('reads', e.message); cb({}); });
}

export const isUnread = (c, reads) => Boolean(c.lastAt && c.lastMessage?.from !== session.uid && millisOf(c.lastAt) > (reads[c.id] || 0));

/** Number of chats with unread messages (sidebar badge). */
export function watchUnread(cb) {
  if (!session.uid) return () => {};
  let list = []; let reads = {};
  const emit = () => cb(list.filter((c) => isUnread(c, reads)).length);
  const a = watchChats((l) => { list = l; emit(); }, () => {});
  const b = watchMyReads((r) => { reads = r; emit(); });
  return () => { a(); b(); };
}

export async function unreadCount(cid, since) {
  try {
    const s = await getCountFromServer(query(msgs(cid), where('at', '>', Timestamp.fromMillis(since || 0))));
    return s.data().count;
  } catch { return 0; }
}

/** The last `n` messages, live. */
export const watchMessages = (cid, n, cb, onError) => onSnapshot(query(msgs(cid), orderBy('at', 'asc'), limitToLast(n)), { includeMetadataChanges: true },
  (s) => cb(s.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }), pending: d.metadata.hasPendingWrites }))), onError);

export const watchReads = (cid, cb) => onSnapshot(collection(db, 'chats', cid, 'reads'), (s) => cb(s.docs.map((d) => ({ uid: d.id, at: millisOf(d.data().at) }))), () => cb([]));
export const watchTyping = (cid, cb) => onSnapshot(collection(db, 'chats', cid, 'typing'), (s) => cb(s.docs.map((d) => ({ uid: d.id, ...d.data({ serverTimestamps: 'estimate' }) }))), () => cb([]));

export const markRead = (cid) => setDoc(doc(db, 'chats', cid, 'reads', session.uid), { uid: session.uid, at: serverTimestamp() }).catch(() => {});
export const setTyping = (cid, state) => setDoc(doc(db, 'chats', cid, 'typing', session.uid), { name: session.name.split(' ')[0], state, at: serverTimestamp() }).catch(() => {});

export async function sendMessage(cid, { text = '', kind = 'text', file = null, replyTo = null }) {
  const me = { from: session.uid, name: session.name, photo: session.profile?.photo || '', role: session.role };
  const preview = kind === 'text' ? text.slice(0, 120) : { image: '📷 Photo', audio: '🎤 Voice note', video: '🎬 Video', file: `📄 ${file?.name || 'Document'}` }[kind] || text;
  await addDoc(msgs(cid), { ...me, kind, text: text.slice(0, 4000), file, replyTo, reactions: {}, at: serverTimestamp(), deleted: false });
  await updateDoc(doc(db, 'chats', cid), { lastMessage: { text: preview, from: session.uid, name: session.name, kind }, lastAt: serverTimestamp() }).catch(() => {});
  markRead(cid);
  // Tells the other person in a direct message (or the author of the message replied to) by notification.
  import('../services/api.js').then(({ api }) => api.post('/notify/chat', { cid, replyTo: replyTo?.id || '' })).catch(() => {});
}

export async function react(cid, m, emoji) {
  const mine = (m.reactions?.[emoji] || []).includes(session.uid);
  // One reaction per person, like WhatsApp: remove any previous one first.
  const updates = {};
  Object.entries(m.reactions || {}).forEach(([e, uids]) => { if (e !== emoji && uids.includes(session.uid)) updates[`reactions.${e}`] = arrayRemove(session.uid); });
  updates[`reactions.${emoji}`] = mine ? arrayRemove(session.uid) : arrayUnion(session.uid);
  await updateDoc(doc(db, 'chats', cid, 'messages', m.id), updates);
}

export const deleteMessage = (cid, mid) => updateDoc(doc(db, 'chats', cid, 'messages', mid), { deleted: true, text: '', file: null, edited: serverTimestamp() });
export const editMessage = (cid, mid, text) => updateDoc(doc(db, 'chats', cid, 'messages', mid), { text: text.slice(0, 4000), edited: serverTimestamp() });

/** Opens (creating when needed) a private conversation with another resident or official. */
export async function openDirect(other) {
  const id = dmId(session.uid, other.id || other.uid);
  const ref = doc(db, 'chats', id);
  const snap = await getDoc(ref).catch(() => null);
  if (!snap?.exists()) {
    const members = [session.uid, other.id || other.uid].sort();
    await setDoc(ref, { type: 'direct', members, names: { [session.uid]: session.name, [other.id || other.uid]: other.name }, lastAt: serverTimestamp(), createdAt: serverTimestamp(), lastMessage: null });
  }
  return id;
}

export { limit };
