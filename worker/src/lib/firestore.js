// Minimal Cloud Firestore REST client (from the PaisleyCare template, extended with increments and subcollection queries) for Workers: documents, queries and atomic transactions.
import { emulatorHost, getAccessToken } from './google.js';
import { HttpError } from './http.js';

const OPS = { '==': 'EQUAL', '<': 'LESS_THAN', '<=': 'LESS_THAN_OR_EQUAL', '>': 'GREATER_THAN', '>=': 'GREATER_THAN_OR_EQUAL', in: 'IN', 'array-contains': 'ARRAY_CONTAINS', 'array-contains-any': 'ARRAY_CONTAINS_ANY' };

export function encode(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(encode) } };
  return { mapValue: { fields: encodeFields(v) } };
}
export const encodeFields = (obj) =>
  Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined).map(([k, v]) => [k, encode(v)]));

export function decode(v) {
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('stringValue' in v) return v.stringValue;
  if ('timestampValue' in v) return new Date(v.timestampValue); // round-trips as a timestamp when written back
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decode);
  if ('mapValue' in v) return decodeFields(v.mapValue.fields || {});
  if ('referenceValue' in v) return v.referenceValue;
  return null;
}
const decodeFields = (fields) => Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, decode(v)]));
const decodeDoc = (doc) => ({ id: doc.name.split('/').pop(), ...decodeFields(doc.fields || {}) });

export const newId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 20);

// Households set aside by the admin (Console → Data on show, settings/dataset.hidden). Their records
// stay in the database untouched; every read here simply skips the household and anything carrying
// its id in `household` (residents, serials, profiles, bills, payments, visitors…). Restoring clears
// the list. Cached for a few seconds per isolate so it costs one read now and then.
const HIDDEN_TTL = 15_000;
const hiddenCache = new Map();
export const forgetHidden = () => hiddenCache.clear();
const isHidden = (hidden, path, doc) => {
  if (!doc || !hidden.size) return false;
  const top = path.split('/')[0];
  return (top === 'households' && hidden.has(doc.id)) || (doc.household && hidden.has(doc.household));
};

export function createFirestore(env, { raw = false } = {}) {
  const emu = emulatorHost(env, 'FIRESTORE_EMULATOR_HOST');
  const origin = emu ? `http://${emu}` : 'https://firestore.googleapis.com';
  const root = `projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents`;

  async function call(path, body, method = 'POST') {
    const token = emu ? 'owner' : await getAccessToken(env);
    const res = await fetch(`${origin}/v1/${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 404 && method === 'GET') return null;
    const data = await res.json().catch(() => null);
    const err = Array.isArray(data) ? data[0]?.error : data?.error;
    if (res.status === 429 || err?.status === 'RESOURCE_EXHAUSTED') {
      // The Firebase project ran out of its daily database allowance (free Spark plan). Nothing was
      // written; say so plainly instead of a generic server error.
      throw new HttpError(503, 'The estate system has reached its daily database limit and is paused until it resets (about 11:00 am). Nothing was changed; please try again after 11:00 am, or contact the estate office.');
    }
    if (!res.ok || err) {
      const e = new Error(err?.message || `Firestore request failed (${res.status})`);
      e.status = res.status;
      e.code = err?.status;
      throw e;
    }
    return data;
  }

  const name = (path) => `${root}/${path}`;

  /** `seen` (optional) records each document's version so a later write can be made conditional on it. */
  async function rawGet(path, seen) {
    const doc = await call(`${root}/${path}`, null, 'GET');
    seen?.set(name(path), doc ? doc.updateTime : null);
    return doc ? decodeDoc(doc) : null;
  }

  async function hiddenSet() {
    if (raw) return new Set();
    const hit = hiddenCache.get(root);
    if (hit && hit.exp > Date.now()) return hit.set;
    const d = await rawGet('settings/dataset').catch(() => null);
    const set = new Set(Array.isArray(d?.hidden) ? d.hidden : []);
    hiddenCache.set(root, { set, exp: Date.now() + HIDDEN_TTL });
    return set;
  }

  async function get(path, seen) {
    const [doc, hidden] = await Promise.all([rawGet(path, seen), path.startsWith('settings/') ? new Set() : hiddenSet()]);
    return isHidden(hidden, path, doc) ? null : doc;
  }

  async function query(collectionId, filters = [], opts = {}) {
    const [rows, hidden] = await Promise.all([rawQuery(collectionId, filters, opts), hiddenSet()]);
    return hidden.size ? rows.filter((d) => !isHidden(hidden, collectionId, d)) : rows;
  }

  async function rawQuery(collectionId, filters = [], { seen, limit, orderBy, parent } = {}) {
    const fs = filters.map(([field, op, value]) => ({ fieldFilter: { field: { fieldPath: field }, op: OPS[op], value: encode(value) } }));
    const structuredQuery = { from: [{ collectionId }] };
    if (fs.length === 1) structuredQuery.where = fs[0];
    if (fs.length > 1) structuredQuery.where = { compositeFilter: { op: 'AND', filters: fs } };
    if (orderBy) structuredQuery.orderBy = [{ field: { fieldPath: orderBy[0] }, direction: orderBy[1] === 'desc' ? 'DESCENDING' : 'ASCENDING' }];
    if (limit) structuredQuery.limit = limit;
    const rows = await call(`${parent ? `${root}/${parent}` : root}:runQuery`, { structuredQuery });
    return rows.filter((r) => r.document).map((r) => { seen?.set(r.document.name, r.document.updateTime); return decodeDoc(r.document); });
  }

  // Write builders
  const write = {
    set: (path, data) => ({ update: { name: name(path), fields: encodeFields(data) } }),
    create: (path, data) => ({ update: { name: name(path), fields: encodeFields(data) }, currentDocument: { exists: false } }),
    patch: (path, data) => ({
      update: { name: name(path), fields: encodeFields(data) },
      updateMask: { fieldPaths: Object.keys(data).filter((k) => data[k] !== undefined) },
      currentDocument: { exists: true },
    }),
    /** Updates only the given fields, creating the document when it does not exist yet. */
    merge: (path, data) => ({
      update: { name: name(path), fields: encodeFields(data) },
      updateMask: { fieldPaths: Object.keys(data).filter((k) => data[k] !== undefined) },
    }),
    delete: (path) => ({ delete: name(path) }),
    /** Atomic numeric increments (creates the document and fields when missing). */
    increment: (path, fields) => ({
      update: { name: name(path), fields: {} },
      updateMask: { fieldPaths: [] },
      updateTransforms: Object.entries(fields).map(([fieldPath, n]) => ({ fieldPath, increment: encode(n) })),
    }),
  };

  const commit = (writes) => call(`${root}:commit`, { writes });

  /**
   * Atomic read-modify-write using optimistic concurrency.
   *
   * Every document read through `t` has its version recorded. When the buffered writes are
   * committed (one atomic commit: all or nothing), each write to a document that was read is
   * made conditional on that document being unchanged since the read (or still absent). If
   * anyone else changed it in the meantime the whole commit is rejected and fn runs again on
   * fresh data. No locks are held, so concurrent requests can never deadlock, two cashiers,
   * two counters or two reception desks simply resolve in order.
   */
  async function transaction(fn, attempts = 8) {
    for (let i = 0; ; i++) {
      const seen = new Map();
      const writes = [];
      const guarded = new Set();
      const push = (w) => {
        const target = w.update?.name || w.delete;
        if (seen.has(target) && !guarded.has(target) && w.currentDocument?.exists !== false) {
          const version = seen.get(target);
          w.currentDocument = version ? { updateTime: version } : { exists: false };
          guarded.add(target);
        }
        writes.push(w);
      };
      const t = {
        get: (path) => get(path, seen),
        query: (c, f, o = {}) => query(c, f, { ...o, seen }),
        set: (path, data) => push(write.set(path, data)),
        create: (path, data) => push(write.create(path, data)),
        patch: (path, data) => push(write.patch(path, data)),
        delete: (path) => push(write.delete(path)),
        increment: (path, fields) => writes.push(write.increment(path, fields)),
        /**
         * Sequential counter (patient IDs, visit IDs, queue numbers, receipts). Reading it pins its
         * version; take() claims the next number. Read the counter BEFORE any "does this already
         * exist?" query so a competing request is always either visible or rejected.
         */
        async counter(counter) {
          const doc = await rawGet(`counters/${counter}`, seen);
          return { take() { const value = (doc?.value || 0) + 1; push(write.set(`counters/${counter}`, { value, updatedAt: new Date() })); return value; } };
        },
        async next(counter) { return (await t.counter(counter)).take(); },
      };
      const result = await fn(t);
      try {
        if (writes.length) await commit(writes);
        return result;
      } catch (e) {
        const conflict = ['FAILED_PRECONDITION', 'ABORTED', 'ALREADY_EXISTS', 'NOT_FOUND'].includes(e.code);
        if (!conflict) throw e;
        if (i >= attempts - 1) throw new HttpError(409, 'The system is busy with another update to the same record. Please try again.');
        await new Promise((r) => setTimeout(r, 30 + Math.random() * 120 * (i + 1)));
      }
    }
  }

  return { get, query, commit, transaction, write };
}
