// Firestore access for the browser: reads, live queries and the team's record edits
// (each committed together with an audit entry).
import {
  collection, doc, getDoc, getDocs, getCountFromServer, onSnapshot, query, where, orderBy, limit, writeBatch, serverTimestamp as fsServerTimestamp,
} from 'firebase/firestore';
import { db, firestore } from './firebase.js';
import { session } from '../core/session.js';
import { track } from '../core/dom.js';

await firestore(); // the Firestore SDK loads with the first page that needs data

// ── Estate leaders in their office portal (session.acting) ───────────────────────────────────────
// Firestore rules know nothing of offices, so a leader's reads and record edits go through the Worker
// (POST /office/:office/db), which checks their position and what the office may see and change.
// Live queries become refreshes: after every change the leader makes, when the tab comes back, and
// every 90 seconds while it is visible.
const proxied = () => Boolean(session.acting);
class Stamp extends Date {
  toDate() { return new Date(this.getTime()); }
  toMillis() { return this.getTime(); }
  get seconds() { return Math.floor(this.getTime() / 1000); }
  get nanoseconds() { return 0; }
}
const pack = (v) => (v instanceof Date ? { __date: v.toISOString() } : Array.isArray(v) ? v.map(pack) : v && typeof v === 'object' && !v.__ts ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, pack(x)])) : v);
const unpack = (v) => (Array.isArray(v) ? v.map(unpack) : v && typeof v === 'object' ? (typeof v.__date === 'string' ? new Stamp(v.__date) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, unpack(x)]))) : v);
async function office(op, name, extra = {}) {
  const { api } = await import('./api.js');
  const out = await api.post(`/office/${session.acting}/db`, { op, name, ...pack(extra) });
  if (op === 'save' || op === 'remove') window.dispatchEvent(new Event('vhr-data-changed'));
  return out;
}
const plainQuery = ({ where: filters = [], orderBy: order, limit: max } = {}) => ({ where: filters.filter(Boolean), orderBy: order, limit: max });

/** Server time for a new record (a marker the Worker turns into its own clock for leaders). */
export const serverTimestamp = () => (proxied() ? { __ts: 'now' } : fsServerTimestamp());
const col = (name) => collection(db, ...name.split('/'));
export const ref = (name, id) => (id ? doc(db, ...name.split('/'), id) : doc(col(name)));
export const newId = (name) => doc(col(name)).id;
const shape = (snap) => ({ id: snap.id, ...snap.data() });

// Households the admin has set aside (Console → Data on show, settings/dataset.hidden): their records
// stay in the database; reads here skip the household and every record carrying its id in `household`.
// The Worker applies the same filter (worker/src/lib/firestore.js).
export const dataset = { hidden: new Set(), keep: [], at: null, by: '' };
const top = (name) => name.split('/')[0];
const isHidden = (name, d) => Boolean(d) && dataset.hidden.size > 0
  && ((top(name) === 'households' && dataset.hidden.has(d.id)) || (d.household && dataset.hidden.has(d.household)));
// An avenue levy that is switched off (Billing & levies → Avenue levies, levy 0) is treated as removed in
// the resident portal: its bills and payments are not shown, so nothing of it counts towards what the
// household owes or has paid. The records stay (the team still sees them) and return when it is enabled.
const avenueLevy = new Map();
const levyOff = (av) => avenueLevy.has(av) && !(avenueLevy.get(av) > 0);
const avenueHidden = (name, d) => session.role === 'resident' && !session.acting && levyOff(d.avenue)
  && ((top(name) === 'bills' && d.type === 'avenue') || (top(name) === 'payments' && d.scope === 'avenue'));
const visible = (name, rows) => (dataset.hidden.size || avenueLevy.size ? rows.filter((d) => !isHidden(name, d) && !avenueHidden(name, d)) : rows);
await new Promise((resolve) => {
  onSnapshot(doc(db, 'settings', 'dataset'), (snap) => {
    const d = snap.exists() ? snap.data() : {};
    Object.assign(dataset, { hidden: new Set(Array.isArray(d.hidden) ? d.hidden : []), keep: d.keep || [], at: d.at || null, by: d.by || '' });
    resolve();
  }, () => resolve());
});
await new Promise((resolve) => {
  onSnapshot(col('avenues'), (snap) => {
    avenueLevy.clear();
    snap.docs.forEach((d) => avenueLevy.set(d.id, Number(d.data().levy) || 0));
    resolve();
  }, () => resolve());
});

function build(name, { where: filters = [], orderBy: order, limit: max } = {}) {
  const parts = filters.filter(Boolean).map(([f, op, v]) => where(f, op, v));
  if (order) parts.push(orderBy(order[0], order[1] || 'asc'));
  if (max) parts.push(limit(max));
  return query(col(name), ...parts);
}

export async function get(name, id) {
  if (!id) return null;
  if (proxied()) return unpack((await office('get', name, { id })).doc);
  const snap = await getDoc(ref(name, id));
  const d = snap.exists() ? shape(snap) : null;
  return isHidden(name, d) ? null : d;
}

export async function list(name, options) {
  if (proxied()) return unpack((await office('list', name, plainQuery(options))).rows);
  const snap = await getDocs(build(name, options));
  return visible(name, snap.docs.map(shape));
}

/** Every document, including households set aside (Console → Data on show needs the full register). */
export async function listAll(name, options) {
  if (proxied()) return list(name, options);
  const snap = await getDocs(build(name, options));
  return snap.docs.map(shape);
}

// Counted by listing while households are set aside (a server count cannot skip them).
const LISTED_COUNTS = new Set(['households', 'residents', 'profiles', 'serials']);
export async function count(name, filters = []) {
  if (proxied()) return (await office('count', name, { where: filters })).count;
  if (dataset.hidden.size && LISTED_COUNTS.has(top(name))) return (await list(name, { where: filters })).length;
  const snap = await getCountFromServer(build(name, { where: filters }));
  return snap.data().count;
}

/** Live query. Returns the unsubscribe function. */
export function watch(name, options, callback, onError) {
  if (proxied()) {
    let alive = true; let busy = false;
    const load = async (force = false) => {
      if (!alive || busy || (!force && document.hidden)) return;
      busy = true;
      try { const rows = await list(name, options); if (alive) callback(rows); } catch (e) { console.error(`watch(${name})`, e); if (alive) onError?.(e); }
      busy = false;
    };
    const again = () => setTimeout(() => load(true), 350);
    const shown = () => { if (!document.hidden) load(); };
    window.addEventListener('vhr-data-changed', again);
    document.addEventListener('visibilitychange', shown);
    const timer = setInterval(load, 90_000);
    load(true);
    return () => { alive = false; clearInterval(timer); window.removeEventListener('vhr-data-changed', again); document.removeEventListener('visibilitychange', shown); };
  }
  return onSnapshot(build(name, options), (snap) => callback(visible(name, snap.docs.map(shape))), (e) => { console.error(`watch(${name})`, e); onError?.(e); });
}

const audit = (action, name, id, summary) => ({
  action, collection: name.split('/')[0], docId: id, summary: String(summary || `${action} ${name}/${id}`).slice(0, 500),
  actorUid: session.uid, actorName: session.name, actorRole: session.role, at: fsServerTimestamp(), source: 'client',
});

/** Create or replace (merge) a document with an audit entry. Returns the id. */
export async function save(name, id, data, summary) {
  if (proxied()) return (await office('save', name, { id: id || '', data, summary })).id;
  const batch = writeBatch(db);
  const r = ref(name, id);
  batch.set(r, { ...data, updatedAt: fsServerTimestamp(), updatedBy: session.name }, { merge: true });
  batch.set(ref('audit_logs'), audit(id ? 'update' : 'create', name, r.id, summary));
  await track(batch.commit());
  return r.id;
}

export async function remove(name, id, summary) {
  if (proxied()) { await office('remove', name, { id, summary }); return; }
  const batch = writeBatch(db);
  batch.delete(ref(name, id));
  batch.set(ref('audit_logs'), audit('delete', name, id, summary));
  await track(batch.commit());
}

/** Merge a few fields without an audit entry (a person's own profile, presence, read marks…). */
export async function patch(name, id, data) {
  const { setDoc } = await import('firebase/firestore');
  await track(setDoc(ref(name, id), { ...data, updatedAt: fsServerTimestamp() }, { merge: true }));
}

/** "Online" / "last seen" for chat: each person stamps their own public profile. */
export async function touchPresence() {
  if (!session.uid) return;
  const { setDoc } = await import('firebase/firestore');
  await setDoc(ref('profiles', session.uid), { lastSeen: fsServerTimestamp() }, { merge: true });
}
