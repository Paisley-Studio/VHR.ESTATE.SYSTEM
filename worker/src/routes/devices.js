// Residents' remembered devices and the sign-in code (OTP).
//
//  - Every browser keeps a random device secret (localStorage, see public/src/services/device.js). Only a
//    hash of it is stored: resident_devices/{rid}_{key}.
//  - Serial + phone from a device the resident has not used before → a 6-digit code by SMS to the
//    number on record (POST /auth/serial answers { otp: true, challenge }); the code is checked here
//    (POST /auth/serial/verify) and the device is remembered, so it never asks again.
//  - A device that just asked for the serial by SMS (activation) is trusted for 30 minutes: typing the
//    serial from that SMS already proves the phone.
//  - Security page: the resident sees every remembered device and can disable one (lost phone). That
//    device's token is refused by the Worker at once, and all sessions are revoked so Firebase reads stop
//    within the hour; the resident's other devices sign back in by themselves (they are still trusted).
import { HttpError } from '../lib/http.js';
import { newId } from '../lib/firestore.js';
import { text, auditEntry } from '../lib/util.js';
import { customToken } from '../lib/token.js';
import { sendSms, smsReady } from '../lib/sms.js';
import { rateLimit } from '../lib/ratelimit.js';
import { mfaConfig, newCode, codeHash, sameHash, maskPhone } from '../lib/mfa.js';

const WRONG = 'That code is not right or has expired. Check the latest SMS, or ask for a new code.';
const ACTIVATION_TRUST_MS = 30 * 60_000;

async function sha(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`vhr-device|${s}`));
  return [...new Uint8Array(d)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}
/** The device's stored key from the secret the browser sends, or '' when there is none. */
export async function deviceKey(body) {
  const id = String(body?.device?.id || '');
  return /^[a-f0-9]{32,64}$/.test(id) ? sha(id) : '';
}
const docId = (rid, key) => `${rid}_${key}`;
const where = (request) => { const cf = request?.cf || {}; return [cf.city, cf.country].filter(Boolean).join(', '); };
const label = (body) => text(body?.device?.name, 60) || 'Unknown device';

export const residentToken = (env, r, key) => customToken(env, r.id, { role: 'resident', avenue: r.avenue, hh: r.household, serial: r.serial, ...(key ? { dev: key } : {}) });

/** Remembers (or refreshes) a device for a resident. */
export function deviceWrite(db, request, body, r, key, via) {
  // via is left out for a device that is already remembered: its first sign-in stays on record.
  const now = new Date();
  return db.write.merge(`resident_devices/${docId(r.id, key)}`, { rid: r.id, hh: r.household, key, name: label(body), where: where(request), lastAt: now, ...(via ? { trustedAt: now, via, revokedAt: null, revokedBy: null } : {}) });
}

/** Is this device remembered for this resident? 'yes' | 'revoked' | 'no' */
export async function deviceState(db, rid, key) {
  if (!key) return 'no';
  const d = await db.get(`resident_devices/${docId(rid, key)}`);
  if (!d) return 'no';
  return d.revokedAt ? 'revoked' : 'yes';
}

/** Sends a sign-in code to the resident's phone for a new device. */
export async function startOtp({ db, env, request, body }, r, phone, key) {
  await rateLimit({ db, env, request }, 'mfa_send', `resident:${phone}`);
  const cfg = mfaConfig(env);
  const state = await db.get(`mfa_state/resident-${r.id}`);
  const wait = Math.ceil(((state?.lastSentAt ? new Date(state.lastSentAt).getTime() : 0) + cfg.resend * 1000 - Date.now()) / 1000);
  if (wait > 0 && state?.challenge && !body.resend) {
    // Same device asking again within the resend window: reuse the code already on its way.
    const c = await db.get(`mfa_challenges/${state.challenge}`);
    if (c && !c.usedAt && c.devKey === key && new Date(c.expiresAt).getTime() > Date.now()) return { otp: true, challenge: c.id, to: maskPhone(phone), expiresIn: Math.round((new Date(c.expiresAt).getTime() - Date.now()) / 1000), resendIn: wait };
  }
  if (wait > 0) throw new HttpError(429, `Please wait ${wait} seconds before asking for another code.`, { retryAfter: wait });
  const id = newId(); const code = newCode(); const now = new Date();
  await db.commit([
    db.write.create(`mfa_challenges/${id}`, { uid: r.id, authTime: 0, method: 'sms', purpose: 'resident', dest: phone, devKey: key, devName: label(body), codeHash: await codeHash(env, id, r.id, code), attempts: 0, maxAttempts: cfg.maxAttempts, createdAt: now, expiresAt: new Date(Date.now() + cfg.ttl * 1000), expireAt: new Date(Date.now() + 86_400_000) }),
    db.write.set(`mfa_state/resident-${r.id}`, { lastSentAt: now, challenge: id }),
  ]);
  const sent = (await sendSms(env, db, [{ phone, name: r.name }], `Vigilance Homes: your sign-in code is ${code}. It expires in ${Math.round(cfg.ttl / 60)} minutes. Never share it: the estate will never ask you for it.`, 'otp')).sent > 0;
  if (!sent) { await db.commit([db.write.delete(`mfa_state/resident-${r.id}`)]).catch(() => {}); throw new HttpError(502, 'The sign-in code could not be sent right now. Please try again in a minute.'); }
  return { otp: true, challenge: id, to: maskPhone(phone), expiresIn: cfg.ttl, resendIn: cfg.resend };
}

/** Decides how a resident who gave the right serial + phone gets in from this device. */
export async function residentSignIn(ctx, r, phone) {
  const { db, env, request, body } = ctx;
  const key = await deviceKey(body);
  const state = await deviceState(db, r.id, key);
  const activatedHere = key && r.activationDevice === key && r.activationSentAt && Date.now() - new Date(r.activationSentAt).getTime() < ACTIVATION_TRUST_MS;
  if (state === 'yes' || activatedHere || (key && !smsReady(env))) {
    // Remembered, or just proved the phone by typing the serial from the SMS (or SMS is not set up yet,
    // so there is no way to send a code: the device is remembered as before).
    const now = new Date();
    await db.commit([
      deviceWrite(db, request, body, r, key, state === 'yes' ? undefined : activatedHere ? 'activation' : 'serial'),
      db.write.merge(`residents/${r.id}`, { lastLogin: now, ...(r.activatedAt ? {} : { activatedAt: now }), ...(activatedHere ? { activationDevice: null } : {}) }),
    ]);
    return { token: await residentToken(env, r, key) };
  }
  if (!key) throw new HttpError(400, 'This browser could not be identified. Turn off private browsing, or allow this site to store data, then try again.');
  return startOtp(ctx, r, phone, key);
}

export default function register(add) {
  // The code from the SMS: remembers the device and signs in.
  add('POST', '/auth/serial/verify', async ({ db, env, request, body }) => {
    const id = text(body.challenge, 40); const code = String(body.code || '').replace(/\D/g, '');
    if (!/^[\w-]{8,40}$/.test(id) || code.length !== 6) throw new HttpError(400, WRONG);
    await rateLimit({ db, env, request }, 'mfa_verify', `resident:${id}`);
    const key = await deviceKey(body);
    const result = await db.transaction(async (t) => {
      const c = await t.get(`mfa_challenges/${id}`);
      if (!c || c.purpose !== 'resident' || c.usedAt || c.devKey !== key) return { fail: true };
      if (new Date(c.expiresAt).getTime() < Date.now() || c.attempts >= c.maxAttempts) return { fail: true, left: 0 };
      if (!sameHash(await codeHash(env, id, c.uid, code), c.codeHash)) { t.patch(`mfa_challenges/${id}`, { attempts: c.attempts + 1 }); return { fail: true, left: c.maxAttempts - c.attempts - 1 }; }
      t.patch(`mfa_challenges/${id}`, { usedAt: new Date(), attempts: c.attempts + 1 });
      return { c };
    });
    if (result.fail) throw new HttpError(400, result.left === 0 ? 'Too many wrong codes. Ask for a new code.' : WRONG, { left: result.left ?? 0 });
    const r = await db.get(`residents/${result.c.uid}`);
    if (!r || r.active === false) throw new HttpError(403, 'This serial number has been deactivated. Please contact your avenue admin.');
    const now = new Date();
    await db.commit([
      deviceWrite(db, request, body, r, key, 'sms code'),
      db.write.merge(`residents/${r.id}`, { lastLogin: now, ...(r.activatedAt ? {} : { activatedAt: now }) }),
      db.write.delete(`mfa_state/resident-${r.id}`),
      db.write.set(...auditEntry({ uid: r.id, name: r.name, role: 'resident' }, 'signin', 'residents', r.id, `${r.name} signed in on a new device (${label(body)}) with an SMS code`)),
    ]);
    return { token: await residentToken(env, r, key) };
  }, { public: true });

  // The resident's devices. Also records the device in use (sessions from before devices were kept
  // appear here the first time the page opens).
  add('POST', '/portal/devices', async ({ db, request, body, user }) => {
    const key = await deviceKey(body);
    const r = await db.get(`residents/${user.uid}`);
    if (!r) throw new HttpError(404, 'Resident not found.');
    if (key) {
      const cur = await db.get(`resident_devices/${docId(r.id, key)}`);
      if (cur?.revokedAt) throw new HttpError(401, 'This device was signed out from your Security page. Sign in again.', { deviceRevoked: true });
      if (!cur) await db.commit([deviceWrite(db, request, body, r, key, 'existing session')]);
      else if (Date.now() - new Date(cur.lastAt || 0).getTime() > 60_000) await db.commit([db.write.merge(`resident_devices/${docId(r.id, key)}`, { lastAt: new Date(), where: where(request) || cur.where || '', name: label(body) })]);
    }
    const list = (await db.query('resident_devices', [['rid', '==', r.id]]))
      .map((d) => ({ id: d.key, name: d.name, where: d.where || '', firstAt: d.trustedAt, lastAt: d.lastAt, via: d.via || '', revokedAt: d.revokedAt || null, revokedBy: d.revokedBy || '', current: d.key === key }))
      .sort((a, b) => Number(b.current) - Number(a.current) || Number(Boolean(a.revokedAt)) - Number(Boolean(b.revokedAt)) || new Date(b.lastAt || 0) - new Date(a.lastAt || 0));
    return { devices: list };
  }, { resident: true });

  add('POST', '/portal/devices/:id/revoke', async ({ db, env, idp, params, body, user }) => {
    const target = text(params.id, 40);
    if (!/^[a-f0-9]{24}$/.test(target)) throw new HttpError(400, 'Unknown device.');
    const d = await db.get(`resident_devices/${docId(user.uid, target)}`);
    if (!d) throw new HttpError(404, 'Device not found.');
    const r = await db.get(`residents/${user.uid}`);
    const key = await deviceKey(body);
    const self = target === key;
    const now = new Date();
    await db.commit([
      db.write.merge(`resident_devices/${docId(user.uid, target)}`, { revokedAt: now, revokedBy: r?.name || 'resident' }),
      db.write.set(...auditEntry({ uid: user.uid, name: r?.name || '', role: 'resident' }, 'update', 'residents', user.uid, `${r?.name || 'A resident'} disabled the device "${d.name}"${self ? ' (the one in use)' : ''}`)),
    ]);
    devCache.delete(docId(user.uid, target));
    // End every session of this resident (the lost device's included); this device gets a fresh one.
    await idp.updateUser(user.uid, { revoke: true }).catch((e) => console.warn('revoke', e));
    if (self || !r) return { ok: true, signedOut: true };
    await new Promise((res) => setTimeout(res, 1100)); // the new session must start after the revocation second
    return { ok: true, token: await residentToken(env, r, key) };
  }, { resident: true });

  // Removes a disabled device from the list for good.
  add('POST', '/portal/devices/:id/forget', async ({ db, params, user }) => {
    const target = text(params.id, 40);
    const d = await db.get(`resident_devices/${docId(user.uid, target)}`);
    if (!d) return { ok: true };
    if (!d.revokedAt) throw new HttpError(409, 'Disable the device first.');
    await db.commit([db.write.delete(`resident_devices/${docId(user.uid, target)}`)]);
    return { ok: true };
  }, { resident: true });
}

// Tokens of a disabled device are refused at once (cached for a minute per Worker instance).
const devCache = new Map();
export async function assertDevice(db, user) {
  if (user?.role !== 'resident' || !user.dev) return;
  const id = docId(user.uid, user.dev);
  const hit = devCache.get(id);
  let revoked;
  if (hit && hit.at > Date.now() - 60_000) revoked = hit.revoked;
  else {
    const d = await db.get(`resident_devices/${id}`).catch(() => null);
    revoked = Boolean(d?.revokedAt);
    devCache.set(id, { at: Date.now(), revoked });
    if (devCache.size > 2000) devCache.clear();
  }
  if (revoked) throw new HttpError(401, 'This device was signed out from your Security page. Sign in again.', { deviceRevoked: true });
}
