// The gate: gatemen, the gate app's API and the visit records.
//   Gatemen are set up by the estate team with a name and phone number (gatemen/{uid}). They sign in at
//   /gate/signin with that name + phone (POST /auth/gate-login → custom token, role "gateman"); the phone
//   stays signed in. Switching a gateman off or removing them locks the gate app at once (every gate call
//   re-checks gatemen/{uid}).
//   Every pass carries a QR token (`qr`); its QR code links to /g/<token>, which opens the pass in the
//   gate app. The guard checks visitors in and out with the time and their initials (gateIn / gateOut).
//   Visit records: the register of finished, no-show and cancelled passes (estate team and avenue admins).
import { HttpError } from '../lib/http.js';
import { text, kePhone, phoneOrThrow, localDay, auditEntry, randomCode, siteOrigin } from '../lib/util.js';
import { isEstate, isStaff, canAvenue } from '../lib/auth.js';
import { customToken } from '../lib/token.js';
import { rateLimit } from '../lib/ratelimit.js';
import { sendSms } from '../lib/sms.js';
import { newId } from '../lib/firestore.js';

const LIVE = ['expected', 'arrived'];
const at = (local) => Date.parse(`${local}:00+03:00`);
const nowLocal = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 16);
const addDays = (day, n) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
export const qrToken = () => randomCode(20, 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789');
/** Passes whose leaving time has passed unused show as expired (never deleted). */
const view = (v) => ({ ...v, status: v.status === 'expected' && v.leaveAt && at(v.leaveAt) < Date.now() ? 'expired' : v.status });
const words = (s) => String(s || '').toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
const gView = (g) => ({ uid: g.id, name: g.name, phone: g.phone, post: g.post || '', status: g.status, lastLoginAt: g.lastLoginAt || null, createdAt: g.createdAt || null });

/** The gate app's caller: an active gateman or the estate team. */
async function gateUser(db, user) {
  if (isEstate(user)) return user;
  if (user?.role !== 'gateman') throw new HttpError(403, 'This is for the gate. Sign in with a gateman account.');
  const g = await db.get(`gatemen/${user.uid}`);
  if (!g || g.status !== 'active') throw new HttpError(403, 'This gate account has been switched off. Ask the estate office.');
  return { ...user, name: g.name };
}

/** Passes created before QR codes get their token the first time the gate lists them. */
async function withQr(db, rows) {
  const missing = rows.filter((v) => !v.qr && LIVE.includes(v.status));
  missing.forEach((v) => { v.qr = qrToken(); });
  if (missing.length) await db.commit(missing.map((v) => db.write.merge(`visitors/${v.id}`, { qr: v.qr })));
  return rows;
}

/** Check-in/out entry: time (now, or HH:MM typed a little later) and the guard's initials. */
function gateEntry(body, v, to) {
  const initials = String(body.initials || '').toUpperCase().replace(/[^A-Z]/g, '');
  if (!initials || initials.length > 4) throw new HttpError(400, 'Enter your initials (up to 4 letters).');
  let when = new Date();
  if (body.time) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(body.time))) throw new HttpError(400, 'Enter the time as HH:MM.');
    when = new Date(`${localDay()}T${body.time}:00+03:00`);
    if (when.getTime() - Date.now() > 5 * 60e3) throw new HttpError(400, 'The time cannot be in the future.');
    if (Date.now() - when.getTime() > 12 * 3600e3) throw new HttpError(400, 'The time is more than 12 hours ago. Check it.');
    if (to === 'left' && v.arrivedAt && when.getTime() < Math.floor(new Date(v.arrivedAt).getTime() / 60e3) * 60e3) throw new HttpError(400, 'Time out cannot be before time in.');
  }
  return { when, entry: { time: new Date(when.getTime() + 3 * 3600e3).toISOString().slice(11, 16), initials } };
}

export default function register(add) {
  // ── Gateman sign-in ───────────────────────────────────────────────────────
  add('POST', '/auth/gate-login', async ({ db, env, request, body }) => {
    const phone = kePhone(body.phone); const name = words(body.name);
    const NOPE = 'That name and phone number do not match a gateman. Check them, or ask the estate office.';
    if (!phone || !name.length) throw new HttpError(400, NOPE);
    await rateLimit({ db, env, request }, 'gate_login', phone);
    const list = await db.query('gatemen', [['phone', '==', phone]]);
    const g = list.find((x) => { const have = words(x.name); return name.every((w) => have.includes(w)); });
    if (!g) throw new HttpError(401, NOPE);
    if (g.status !== 'active') throw new HttpError(403, 'This gate account has been switched off. Ask the estate office.');
    const token = await customToken(env, g.id, { role: 'gateman', name: g.name });
    await db.commit([db.write.merge(`gatemen/${g.id}`, { lastLoginAt: new Date() })]).catch(() => {});
    return { token };
  }, { public: true });

  // ── Gatemen (estate team) ─────────────────────────────────────────────────
  add('GET', '/admin/gatemen', async ({ db }) => (await db.query('gatemen', [])).map(gView).sort((a, b) => a.name.localeCompare(b.name)), { estate: true });

  add('POST', '/admin/gatemen', async ({ db, env, url, body, user }) => {
    const name = text(body.name, 100).replace(/\s+/g, ' ');
    if (name.length < 2) throw new HttpError(400, 'Enter the gateman’s name.');
    const phone = phoneOrThrow(body.phone);
    if ((await db.query('gatemen', [['phone', '==', phone]])).length) throw new HttpError(409, 'A gateman with this phone number already exists.');
    const uid = `g${newId()}`; const now = new Date();
    const g = { name, phone, post: text(body.post, 60), status: 'active', createdAt: now, createdBy: user.name };
    await db.commit([db.write.create(`gatemen/${uid}`, g), db.write.set(...auditEntry(user, 'create', 'gatemen', uid, `Added gateman ${name}`))]);
    const signin = `${siteOrigin(env, url)}/gate/signin`;
    const sms = await sendSms(env, db, [{ phone, name }], `Vigilance Homes: hello ${name.split(' ')[0]}, you are set up as a gateman. Open ${signin} and sign in with your name and this phone number. Your phone will remember you.`, 'gate').catch(() => ({ sent: 0 }));
    return { ...gView({ id: uid, ...g }), signin, sent: Boolean(sms?.sent) };
  }, { estate: true });

  add('PATCH', '/admin/gatemen/:uid', async ({ db, params, body, user }) => {
    const g = await db.get(`gatemen/${params.uid}`);
    if (!g) throw new HttpError(404, 'Gateman not found.');
    const patch = {};
    if (body.name !== undefined) { patch.name = text(body.name, 100).replace(/\s+/g, ' '); if (patch.name.length < 2) throw new HttpError(400, 'Enter the gateman’s name.'); }
    if (body.post !== undefined) patch.post = text(body.post, 60);
    if (body.phone !== undefined) {
      patch.phone = phoneOrThrow(body.phone);
      if (patch.phone !== g.phone && (await db.query('gatemen', [['phone', '==', patch.phone]])).length) throw new HttpError(409, 'A gateman with this phone number already exists.');
    }
    if (body.status !== undefined) patch.status = body.status === 'disabled' ? 'disabled' : 'active';
    await db.commit([db.write.merge(`gatemen/${params.uid}`, { ...patch, updatedAt: new Date() }),
      db.write.set(...auditEntry(user, 'update', 'gatemen', params.uid, `${patch.status === 'disabled' ? 'Switched off' : patch.status === 'active' ? 'Switched on' : 'Updated'} gateman ${patch.name || g.name}`))]);
    return gView({ id: params.uid, ...g, ...patch });
  }, { estate: true });

  add('DELETE', '/admin/gatemen/:uid', async ({ db, params, user }) => {
    const g = await db.get(`gatemen/${params.uid}`);
    if (!g) throw new HttpError(404, 'Gateman not found.');
    await db.commit([db.write.delete(`gatemen/${params.uid}`), db.write.set(...auditEntry(user, 'delete', 'gatemen', params.uid, `Removed gateman ${g.name}`))]);
    return { ok: true };
  }, { estate: true });

  // ── The gate app ──────────────────────────────────────────────────────────
  add('GET', '/gate/me', async ({ db, user }) => {
    const u = await gateUser(db, user);
    return { name: u.name, role: user.role };
  }, { authed: true });

  /** Live passes (ending from yesterday on), or the passes with one gate code. */
  add('GET', '/gate/visitors', async ({ db, url, user }) => {
    await gateUser(db, user);
    const code = String(url.searchParams.get('code') || '').replace(/\D/g, '');
    const rows = code ? (code.length === 6 ? await db.query('visitors', [['code', '==', code]]) : [])
      : await db.query('visitors', [['until', '>=', addDays(localDay(), -1)]]);
    await withQr(db, rows);
    return { passes: rows.map(view).sort((a, b) => String(a.arriveAt).localeCompare(String(b.arriveAt))), today: localDay(), now: nowLocal() };
  }, { authed: true });

  add('GET', '/gate/visitors/qr/:token', async ({ db, params, user }) => {
    await gateUser(db, user);
    if (!/^[A-Za-z0-9]{16,32}$/.test(params.token)) throw new HttpError(404, 'This QR code is not a Vigilance Homes visitor pass.');
    const [v] = await db.query('visitors', [['qr', '==', params.token]], { limit: 1 });
    if (!v) throw new HttpError(404, 'No visitor pass matches this QR code.');
    return view(v);
  }, { authed: true });

  const move = (to) => async ({ db, params, body, user }) => {
    const u = await gateUser(db, user);
    const v = await db.get(`visitors/${params.id}`);
    if (!v) throw new HttpError(404, 'Visitor pass not found.');
    if (to === 'cancelled' && !isEstate(user)) throw new HttpError(403, 'Only the estate office can cancel a pass.');
    let when = new Date(); let entry = null;
    if (to !== 'cancelled') ({ when, entry } = gateEntry(body || {}, v, to));
    if (to === 'arrived') {
      if (v.status !== 'expected') throw new HttpError(409, v.status === 'arrived' ? 'These visitors are already checked in.' : 'This pass is not valid for check-in.');
      if (v.leaveAt && at(v.leaveAt) < Date.now()) throw new HttpError(409, 'This pass has expired.');
      if (v.arriveAt && at(v.arriveAt) - Date.now() > 2 * 3600e3) throw new HttpError(409, 'This pass is not valid yet. Check the arrival time.');
    }
    if (to === 'left' && v.status !== 'arrived') throw new HttpError(409, 'Only visitors who were checked in can be checked out.');
    if (to === 'cancelled' && v.status !== 'expected') throw new HttpError(409, 'Only a pass that has not been used yet can be cancelled.');
    const note = { arrived: `Checked in at ${entry?.time} (${entry?.initials})`, left: `Checked out at ${entry?.time} (${entry?.initials})`, cancelled: 'Cancelled by the estate office' }[to];
    const patch = { status: to, history: [...(v.history || []), { at: new Date(), by: u.name, text: note }] };
    if (to === 'arrived') Object.assign(patch, { arrivedAt: when, checkedInBy: u.name, gateIn: entry });
    if (to === 'left') Object.assign(patch, { leftAt: when, checkedOutBy: u.name, gateOut: entry });
    if (to === 'cancelled') patch.cancelledAt = when;
    await db.commit([db.write.merge(`visitors/${v.id}`, patch)]);
    return view({ ...v, ...patch });
  };
  add('POST', '/gate/visitors/:id/checkin', move('arrived'), { authed: true });
  add('POST', '/gate/visitors/:id/checkout', move('left'), { authed: true });
  add('POST', '/gate/visitors/:id/cancel', move('cancelled'), { authed: true });

  // ── Visit records (estate team; avenue admins see their avenue) ───────────
  add('GET', '/admin/visitors/records', async ({ db, url, user }) => {
    if (!isStaff(user)) throw new HttpError(403, 'Estate team access only.');
    const day = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? s : '');
    const q = url.searchParams;
    const from = q.get('from') === 'all' ? '0000-00-00' : day(q.get('from')) || addDays(localDay(), -90);
    const to = day(q.get('to')) || '9999-12-31';
    const rows = (await db.query('visitors', [['until', '>=', from]]))
      .filter((v) => (v.date || '') <= to && canAvenue(user, v.avenue))
      .map(view).filter((v) => ['left', 'expired', 'cancelled'].includes(v.status))
      .map(({ signature, ...v }) => ({ ...v, signed: Boolean(signature), outcome: { left: 'visited', expired: 'noshow', cancelled: 'cancelled' }[v.status] }))
      .sort((a, b) => String(b.arriveAt).localeCompare(String(a.arriveAt)));
    return { from, to: q.get('to') ? to : localDay(), records: rows };
  }, { staff: true });
}
