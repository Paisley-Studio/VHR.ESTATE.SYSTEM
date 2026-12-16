// Estate leaders and their office portals (see public/src/config/offices.js).
//
//   GET  /leadership                        the positions, their offices and permissions (public: no names)
//   POST /admin/leadership                  create / edit / delete positions and their permissions (administrators)
//   GET  /admin/leaders                     the leaders and their positions (estate team)
//   POST /admin/leaders                     appoint / change / remove a resident's positions (administrators)
//   POST /auth/office/start                 office sign-in, step 1: serial + phone → SMS code to that phone
//   POST /auth/office/verify                office sign-in, step 2: the code → a resident session token
//   POST /office/:office/db                 the office's own data (reads / record edits), checked here
//
// A leader is an ordinary resident account. Office powers are never stored in the session token: on
// every call that carries `x-office`, the Worker reads the resident's positions afresh (index.js), so
// removing a position takes effect at once.
import { HttpError } from '../lib/http.js';
import { newId } from '../lib/firestore.js';
import { text, kePhone, auditEntry, siteOrigin } from '../lib/util.js';
import { customToken } from '../lib/token.js';
import { sendSms, smsReady } from '../lib/sms.js';
import { rateLimit } from '../lib/ratelimit.js';
import { mfaConfig, newCode, codeHash, sameHash, maskPhone } from '../lib/mfa.js';
import { POSITIONS, OFFICES, holdsOffice, titleIn, positionLabel, powersIn, applyLeadership, leadershipDoc, cleanPerms, RESERVED, OFFICE_ICONS } from '../../../public/src/config/offices.js';

// The estate's positions live in settings/leadership (defaults until first saved). Each isolate keeps a
// copy for 20 seconds; a save replaces it at once.
let loadedAt = 0;
export async function loadLeadership(db, force = false) {
  if (!force && Date.now() - loadedAt < 20_000) return;
  const doc = await db.get('settings/leadership').catch(() => null);
  applyLeadership(doc?.positions && doc?.offices ? doc : null);
  loadedAt = Date.now();
}

const NOPE = 'We could not find a leader with that serial number and phone number for this office. Check both, or ask the estate administrator.';
const WRONG = 'That code is not right or has expired. Ask for a new code.';
const phonesOf = (r) => [r.phone, ...(r.altPhones || [])].filter(Boolean);
const OPS = new Set(['==', '!=', '<', '<=', '>', '>=', 'in', 'array-contains', 'array-contains-any']);

/** The resident behind `user`, when they hold a position in `office` (else 403). */
export async function officeHolder(db, user, office) {
  await loadLeadership(db);
  if (!OFFICES[office]) throw new HttpError(404, 'Unknown office.');
  if (user?.role !== 'resident') throw new HttpError(403, 'Sign in with your serial number to open this office.');
  const r = await db.get(`residents/${user.uid}`);
  if (!r || r.active === false || !holdsOffice(r.positions, office)) throw new HttpError(403, `You do not hold a position in ${OFFICES[office].name}.`);
  return r;
}

/** index.js: a leader calling an API route their office may use acts with estate-team powers. */
export async function actAsOffice(db, user, office, routeKey) {
  await loadLeadership(db);
  const o = OFFICES[office];
  if (!o || !o.routes.includes(routeKey)) return user;
  const r = await db.get(`residents/${user.uid}`);
  if (!r || r.active === false || !powersIn(r.positions, office).routes.includes(routeKey)) return user;
  return { ...user, role: 'staff', mfaOk: true, office, leaderRid: r.id, avenue: '', name: `${r.name} (${titleIn(r.positions, office)})` };
}

// Dates travel as { __date } both ways so timestamps stay timestamps.
const pack = (v) => (v instanceof Date ? { __date: v.toISOString() } : Array.isArray(v) ? v.map(pack) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, pack(x)])) : v);
function unpack(v, depth = 0) {
  if (depth > 8) return null;
  if (Array.isArray(v)) return v.slice(0, 500).map((x) => unpack(x, depth + 1));
  if (v && typeof v === 'object') {
    if (v.__ts === 'now') return new Date();
    if (typeof v.__date === 'string') { const d = new Date(v.__date); return Number.isNaN(d.getTime()) ? null : d; }
    return Object.fromEntries(Object.entries(v).slice(0, 200).filter(([k]) => /^[\w.-]{1,60}$/.test(k)).map(([k, x]) => [k, unpack(x, depth + 1)]));
  }
  if (typeof v === 'string') return v.slice(0, 20000);
  return v;
}

const cleanSlug = (s) => String(s || '').toLowerCase().trim().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24);
const cleanTone = (s) => (/^#[0-9a-f]{6}$/i.test(String(s)) ? String(s) : '#01406D');

export default function register(add) {
  // ── Positions and permissions ────────────────────────────────────────────
  add('GET', '/leadership', async ({ db }) => {
    await loadLeadership(db);
    return leadershipDoc();
  }, { public: true });

  // The whole set at once: { offices: { slug: {name, short, icon, tone, blurb} }, positions: { id: {label, office, perms[]} } }.
  // A deleted position is taken off everyone who held it; offices with no position left disappear.
  add('POST', '/admin/leadership', async ({ db, body, user }) => {
    await loadLeadership(db, true);
    const before = leadershipDoc();
    const offices = {}; const positions = {};
    for (const [rawId, o] of Object.entries(body.offices || {}).slice(0, 30)) {
      const id = cleanSlug(rawId);
      if (!/^[a-z][a-z0-9-]{1,23}$/.test(id)) throw new HttpError(400, `"${rawId}" cannot be an office address: use letters, numbers and dashes.`);
      if (RESERVED.includes(id)) throw new HttpError(400, `/admin/${id} is already a console page. Choose another address for this office.`);
      const name = text(o?.name, 60);
      if (!name) throw new HttpError(400, 'Every office needs a name.');
      offices[id] = { name, short: text(o?.short, 20) || name.split(/\s+/)[0], icon: OFFICE_ICONS.includes(o?.icon) ? o.icon : 'crown', tone: cleanTone(o?.tone), blurb: text(o?.blurb, 200) };
    }
    for (const [rawId, p] of Object.entries(body.positions || {}).slice(0, 40)) {
      const id = String(rawId).toLowerCase().replace(/[^a-z0-9_]+/g, '_').slice(0, 32);
      if (!/^[a-z][a-z0-9_]{1,31}$/.test(id)) throw new HttpError(400, 'Bad position id.');
      const label = text(p?.label, 60);
      if (!label) throw new HttpError(400, 'Every position needs a title.');
      if (!offices[p?.office]) throw new HttpError(400, `Choose an office for ${label}.`);
      const perms = cleanPerms(p?.perms);
      if (!perms.length) throw new HttpError(400, `Tick at least one permission for ${label}.`);
      positions[id] = { label, office: p.office, perms };
    }
    if (!Object.keys(positions).length) throw new HttpError(400, 'Keep at least one position.');
    const used = new Set(Object.values(positions).map((p) => p.office));
    for (const id of Object.keys(offices)) if (!used.has(id)) delete offices[id];
    const labels = Object.values(positions).map((p) => p.label.toLowerCase());
    if (new Set(labels).size !== labels.length) throw new HttpError(400, 'Two positions have the same title.');

    const removed = Object.keys(before.positions).filter((id) => !positions[id]);
    const holders = removed.length ? (await db.query('residents', [['leader', '==', true]])).filter((r) => (r.positions || []).some((p) => removed.includes(p))) : [];
    const now = new Date();
    const changed = [
      ...Object.keys(positions).filter((id) => !before.positions[id]).map((id) => `added ${positions[id].label}`),
      ...removed.map((id) => `deleted ${before.positions[id].label}`),
      ...Object.keys(positions).filter((id) => before.positions[id] && JSON.stringify(before.positions[id]) !== JSON.stringify(positions[id])).map((id) => `changed ${positions[id].label}`),
    ];
    await db.commit([
      db.write.set('settings/leadership', { offices, positions, updatedAt: now, updatedBy: user.name || user.email || '' }),
      ...holders.map((r) => { const left = (r.positions || []).filter((p) => !removed.includes(p)); return db.write.merge(`residents/${r.id}`, { positions: left, leader: left.length > 0, updatedAt: now }); }),
      db.write.set(...auditEntry(user, 'update', 'settings', 'leadership', `Leadership positions: ${changed.join('; ') || 'office details updated'}${holders.length ? ` (${holders.length} leader(s) lost a deleted position)` : ''}`)),
    ]);
    applyLeadership({ offices, positions }); loadedAt = Date.now();
    return { ...leadershipDoc(), unassigned: holders.length };
  }, { admin: true });

  // ── Appointing leaders ───────────────────────────────────────────────────
  add('GET', '/admin/leaders', async ({ db }) => {
    const rows = await db.query('residents', [['leader', '==', true]]);
    return { leaders: rows.map((r) => ({ id: r.id, name: r.name, serial: r.serial, phone: r.phone, avenue: r.avenue, house: r.house, household: r.household, positions: r.positions || [], appointedAt: r.appointedAt || null, photo: r.photo || '' })) };
  }, { estate: true });

  add('POST', '/admin/leaders', async ({ db, env, url, body, user }) => {
    await loadLeadership(db);
    const r = await db.get(`residents/${text(body.rid, 60)}`);
    if (!r) throw new HttpError(404, 'Resident not found.');
    if (r.active === false) throw new HttpError(400, 'This resident is not active. Reactivate them first.');
    const positions = [...new Set((Array.isArray(body.positions) ? body.positions : []).filter((p) => POSITIONS[p]))];
    const before = r.positions || [];
    const added = positions.filter((p) => !before.includes(p));
    const now = new Date();
    await db.commit([
      db.write.merge(`residents/${r.id}`, { positions, leader: positions.length > 0, ...(added.length ? { appointedAt: now, appointedBy: user.name } : {}), updatedAt: now }),
      db.write.set(...auditEntry(user, 'update', 'residents', r.id, positions.length
        ? `${r.name} (${r.serial}) positions: ${positions.map(positionLabel).join(', ')}`
        : `${r.name} (${r.serial}) is no longer an estate leader`)),
    ]);
    let sms = 0;
    if (added.length && body.sms !== false && r.phone && smsReady(env)) {
      const o = POSITIONS[added[0]].office;
      sms = (await sendSms(env, db, [{ phone: r.phone, name: r.name }], `Vigilance Homes: ${String(r.name).split(' ')[0]}, you have been appointed ${added.map(positionLabel).join(' and ')}. Open your resident portal and tap "${OFFICES[o].short}", or sign in at ${siteOrigin(env, url)}/admin/${o} with your serial number.`, 'notice')).sent;
    }
    return { ok: true, positions, sms };
  }, { admin: true });

  // ── Signing in to an office directly (/admin/<office>) ───────────────────
  add('POST', '/auth/office/start', async ({ db, env, request, body }) => {
    await loadLeadership(db);
    const office = text(body.office, 24);
    if (!OFFICES[office]) throw new HttpError(404, 'Unknown office.');
    const serial = text(body.serial, 20).toUpperCase().replace(/\s+/g, '');
    const phone = kePhone(body.phone);
    if (!/^VHR-\d{2}-\d{2}[A-Z]{1,3}\d?$/.test(serial) || !phone) throw new HttpError(400, NOPE);
    await rateLimit({ db, env, request }, 'mfa_send', `office:${phone}`);
    const idx = await db.get(`serials/${serial}`);
    const r = idx ? await db.get(`residents/${idx.rid}`) : null;
    if (!r || !phonesOf(r).includes(phone) || r.active === false || !holdsOffice(r.positions, office)) throw new HttpError(401, NOPE);
    const home = await db.get(`households/${r.household}`);
    if (!home || home.status === 'moved_out') throw new HttpError(403, 'This household is no longer active in the estate register.');
    if (!smsReady(env)) throw new HttpError(503, 'Text messages are not set up on the server, so a code cannot be sent.');
    const cfg = mfaConfig(env);
    const state = await db.get(`mfa_state/office-${r.id}`);
    const wait = Math.ceil(((state?.lastSentAt ? new Date(state.lastSentAt).getTime() : 0) + cfg.resend * 1000 - Date.now()) / 1000);
    if (wait > 0) throw new HttpError(429, `Please wait ${wait} seconds before asking for another code.`, { retryAfter: wait });
    const id = newId(); const code = newCode(); const now = new Date();
    await db.commit([
      db.write.create(`mfa_challenges/${id}`, { uid: r.id, authTime: 0, method: 'sms', purpose: `office:${office}`, dest: phone, codeHash: await codeHash(env, id, r.id, code), attempts: 0, maxAttempts: cfg.maxAttempts, createdAt: now, expiresAt: new Date(Date.now() + cfg.ttl * 1000), expireAt: new Date(Date.now() + 86_400_000) }),
      db.write.set(`mfa_state/office-${r.id}`, { lastSentAt: now, challenge: id }),
    ]);
    const sent = (await sendSms(env, db, [{ phone, name: r.name }], `Vigilance Homes: your ${OFFICES[office].short} sign-in code is ${code}. It expires in ${Math.round(cfg.ttl / 60)} minutes. Never share it.`, 'otp')).sent > 0;
    if (!sent) { await db.commit([db.write.delete(`mfa_state/office-${r.id}`)]).catch(() => {}); throw new HttpError(502, 'The code could not be sent right now. Please try again in a minute.'); }
    return { challenge: id, to: maskPhone(phone), expiresIn: cfg.ttl, resendIn: cfg.resend, name: String(r.name).split(' ')[0] };
  }, { public: true });

  add('POST', '/auth/office/verify', async ({ db, env, request, body }) => {
    const id = text(body.challenge, 40); const code = String(body.code || '').replace(/\D/g, '');
    if (!/^[\w-]{8,40}$/.test(id) || code.length !== 6) throw new HttpError(400, WRONG);
    await rateLimit({ db, env, request }, 'mfa_verify', `office:${id}`);
    const result = await db.transaction(async (t) => {
      const c = await t.get(`mfa_challenges/${id}`);
      if (!c || !String(c.purpose || '').startsWith('office:') || c.usedAt) return { fail: true };
      if (new Date(c.expiresAt).getTime() < Date.now() || c.attempts >= c.maxAttempts) return { fail: true };
      if (!sameHash(await codeHash(env, id, c.uid, code), c.codeHash)) { t.patch(`mfa_challenges/${id}`, { attempts: c.attempts + 1 }); return { fail: true }; }
      t.patch(`mfa_challenges/${id}`, { usedAt: new Date(), attempts: c.attempts + 1 });
      return { c };
    });
    if (result.fail) throw new HttpError(400, WRONG);
    const office = result.c.purpose.slice(7);
    await loadLeadership(db);
    const r = await db.get(`residents/${result.c.uid}`);
    if (!r || r.active === false || !holdsOffice(r.positions, office)) throw new HttpError(403, 'This position is no longer active.');
    const token = await customToken(env, r.id, { role: 'resident', avenue: r.avenue, hh: r.household, serial: r.serial });
    const now = new Date();
    await db.commit([
      db.write.merge(`residents/${r.id}`, { lastLogin: now }),
      db.write.delete(`mfa_state/office-${r.id}`),
      db.write.set(...auditEntry({ uid: r.id, name: r.name, role: 'resident' }, 'signin', 'residents', r.id, `${r.name} signed in to ${OFFICES[office].name} with an SMS code`)),
    ]);
    return { token, office };
  }, { public: true });

  // ── The office's records (leaders read through here: Firestore rules know nothing of offices) ──
  add('POST', '/office/:office/db', async ({ db, params, body, user }) => {
    const r = await officeHolder(db, user, params.office);
    const o = OFFICES[params.office];
    const mine = powersIn(r.positions, params.office);
    const name = text(body.name, 60);
    if (!/^[a-z_]+$/.test(name)) throw new HttpError(400, 'Unknown collection.');
    const op = body.op;
    const what = name.replace(/_/g, ' ');
    if (['get', 'list', 'count'].includes(op) && !mine.read.includes(name)) throw new HttpError(403, `Your position cannot see ${what}.`);
    if (op === 'save' && !mine.write.includes(name)) throw new HttpError(403, mine.readOnly ? `Your position in ${o.name} can view but not change records.` : `Your position cannot add or edit ${what}.`);
    if (op === 'remove' && !mine.del.includes(name)) throw new HttpError(403, `Your position cannot delete ${what}.`);
    const actor = { uid: user.uid, name: `${r.name} (${titleIn(r.positions, params.office)})`, role: `leader:${params.office}` };

    if (op === 'get') return { doc: pack(await db.get(`${name}/${text(body.id, 120)}`)) };
    if (op === 'list' || op === 'count') {
      const where = (Array.isArray(body.where) ? body.where : []).slice(0, 6).map((w) => {
        if (!Array.isArray(w) || w.length !== 3 || typeof w[0] !== 'string' || !OPS.has(w[1])) throw new HttpError(400, 'Bad filter.');
        return [w[0].slice(0, 60), w[1], unpack(w[2])];
      });
      const orderBy = Array.isArray(body.orderBy) && typeof body.orderBy[0] === 'string' ? [body.orderBy[0].slice(0, 60), body.orderBy[1] === 'desc' ? 'desc' : 'asc'] : undefined;
      const limit = Math.min(3000, Math.max(1, Number(body.limit) || 1000));
      const rows = await db.query(name, where, { orderBy, limit });
      return op === 'count' ? { count: rows.length } : { rows: pack(rows) };
    }
    if (op === 'save') {
      const id = text(body.id, 120) || newId();
      if (!/^[\w-]+$/.test(id)) throw new HttpError(400, 'Bad record id.');
      const data = unpack(body.data || {});
      delete data.id;
      await db.commit([
        db.write.merge(`${name}/${id}`, { ...data, updatedAt: new Date(), updatedBy: actor.name }),
        db.write.set(...auditEntry(actor, body.id ? 'update' : 'create', name, id, text(body.summary, 400) || `${body.id ? 'Updated' : 'Added'} ${name}/${id}`)),
      ]);
      return { id };
    }
    if (op === 'remove') {
      const id = text(body.id, 120);
      if (!/^[\w-]+$/.test(id)) throw new HttpError(400, 'Bad record id.');
      await db.commit([db.write.delete(`${name}/${id}`), db.write.set(...auditEntry(actor, 'delete', name, id, text(body.summary, 400) || `Deleted ${name}/${id}`))]);
      return { ok: true };
    }
    throw new HttpError(400, 'Unknown operation.');
  }, { resident: true });
}

