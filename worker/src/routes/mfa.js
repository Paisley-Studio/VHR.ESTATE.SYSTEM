// Two-step verification routes (see lib/mfa.js for the design).
//   GET  /auth/mfa/status            what this team member can use, and whether this session is verified
//   POST /auth/mfa/send              send a code (SMS to the number on record; email when configured).
//                                    A member with no number on record enrols one here (first time only)
//   POST /auth/mfa/verify            check a code; on success the session's token gains mfa = auth_time
//   POST /admin/team/:uid/mfa-reset  an administrator resets another member's verification (lost phone)
import { HttpError } from '../lib/http.js';
import { newId } from '../lib/firestore.js';
import { kePhone, auditEntry } from '../lib/util.js';
import { sendSms, smsReady } from '../lib/sms.js';
import { sendMail, mailReady } from '../lib/mailer.js';
import { rateLimit } from '../lib/ratelimit.js';
import { MFA_ROLES, mfaConfig, newCode, codeHash, sameHash, maskPhone, maskEmail } from '../lib/mfa.js';

const WRONG = 'That code is not right or has expired. Check the latest message, or ask for a new code.';
const phoneOf = (m) => m?.mfa?.phone || m?.phone || '';

function methods(env, m) {
  const out = [];
  const phone = phoneOf(m);
  if (phone && smsReady(env)) out.push({ id: 'sms', label: 'Text message', to: maskPhone(phone) });
  if (m?.email && mailReady(env)) out.push({ id: 'email', label: 'Email', to: maskEmail(m.email) });
  return out;
}

export default function register(add) {
  add('GET', '/auth/mfa/status', async ({ db, env, user }) => {
    const m = await db.get(`team/${user.uid}`);
    if (!m || m.active === false) throw new HttpError(403, 'This team account is not active. Please contact the estate administrator.');
    const cfg = mfaConfig(env);
    return {
      verified: user.mfaOk, enrolled: Boolean(m.mfa?.enrolledAt),
      methods: methods(env, m), smsReady: smsReady(env),
      needsPhone: !phoneOf(m) && !m.mfa?.enrolledAt && !m.mfaResetAt,
      blocked: !phoneOf(m) && Boolean(m.mfa?.enrolledAt || m.mfaResetAt) && !(m.email && mailReady(env)),
      ttl: cfg.ttl, resend: cfg.resend,
    };
  }, { team: true, mfaExempt: true });

  add('POST', '/auth/mfa/send', async ({ db, env, request, user, body }) => {
    await rateLimit({ db, env, request }, 'mfa_send', `uid:${user.uid}`);
    const cfg = mfaConfig(env);
    const m = await db.get(`team/${user.uid}`);
    if (!m || m.active === false) throw new HttpError(403, 'This team account is not active. Please contact the estate administrator.');
    const method = body.method === 'email' ? 'email' : 'sms';
    const now = Date.now();

    const state = await db.get(`mfa_state/${user.uid}`);
    const last = state?.lastSentAt ? new Date(state.lastSentAt).getTime() : 0;
    const wait = Math.ceil((last + cfg.resend * 1000 - now) / 1000);
    if (wait > 0) throw new HttpError(429, `Please wait ${wait} seconds before asking for another code.`, { retryAfter: wait });

    let dest = ''; let purpose = 'signin';
    if (method === 'sms' && body.newPhone !== undefined) {
      // A verified member changes the number their codes go to: the code goes to the NEW number, so
      // the change completes only from a phone they actually hold.
      if (!user.mfaOk) throw new HttpError(401, 'Finish signing in first.');
      dest = kePhone(body.newPhone);
      if (!dest) throw new HttpError(400, 'Enter the new mobile number, e.g. 0722 123 456.');
      if (dest === phoneOf(m)) throw new HttpError(400, 'That is already the number your codes go to.');
      if (!smsReady(env)) throw new HttpError(503, 'Text messages are not set up on the server, so a code cannot be sent.');
      purpose = 'change';
    } else if (method === 'sms') {
      dest = phoneOf(m);
      if (!dest) {
        // First enrolment of a number by the member themself: only for an account that has never had a
        // number on record or a verification reset (after a reset an administrator records the number).
        if (m.mfa?.enrolledAt || m.mfaResetAt) throw new HttpError(400, 'Ask an estate administrator to record your mobile number, then sign in again.');
        dest = kePhone(body.phone);
        if (!dest) throw new HttpError(400, 'Enter your mobile number, e.g. 0722 123 456.');
        purpose = 'enrol';
      }
      if (!smsReady(env)) throw new HttpError(503, 'Text messages are not set up on the server, so a code cannot be sent. Please contact the system administrator.');
    } else {
      if (!m.email || !mailReady(env)) throw new HttpError(400, 'Email codes are not available. Use a text message instead.');
      dest = m.email;
    }

    const id = newId(); const code = newCode();
    const at = new Date(now);
    await db.commit([
      db.write.create(`mfa_challenges/${id}`, {
        uid: user.uid, authTime: user.authTime, method, purpose, dest, codeHash: await codeHash(env, id, user.uid, code),
        attempts: 0, maxAttempts: cfg.maxAttempts, createdAt: at, expiresAt: new Date(now + cfg.ttl * 1000),
        expireAt: new Date(now + 86_400_000), // TTL clean-up (enable a TTL policy on mfa_challenges.expireAt)
      }),
      db.write.set(`mfa_state/${user.uid}`, { lastSentAt: at, challenge: id }),
    ]);

    const minutes = Math.round(cfg.ttl / 60);
    const message = purpose === 'change' ? `Vigilance Homes: your code to make this the phone for console sign-in codes is ${code}. It expires in ${Math.round(cfg.ttl / 60)} minutes. Never share it.` : `Vigilance Homes: your sign-in code is ${code}. It expires in ${minutes} minutes. Never share it: the estate will never ask you for it.`;
    let sent = false;
    if (method === 'sms') sent = (await sendSms(env, db, [{ phone: dest, name: m.name }], message, 'otp')).sent > 0;
    else sent = (await sendMail(env, { to: dest, subject: 'Your Vigilance Homes sign-in code', text: message })).sent;

    await db.commit([db.write.set(...auditEntry(user, sent ? 'mfa_code_sent' : 'mfa_code_failed', 'team', user.uid,
      `${sent ? 'Sign-in code sent' : 'Sign-in code could not be sent'} by ${method === 'sms' ? 'SMS' : 'email'} to ${method === 'sms' ? maskPhone(dest) : maskEmail(dest)}${purpose === 'enrol' ? ' (enrolling a new number)' : ''}`))]).catch(() => {});
    if (!sent) {
      await db.commit([db.write.delete(`mfa_state/${user.uid}`)]).catch(() => {}); // let them retry at once
      throw new HttpError(502, 'The code could not be sent right now. Please try again in a minute.');
    }
    return { challenge: id, to: method === 'sms' ? maskPhone(dest) : maskEmail(dest), expiresIn: cfg.ttl, resendIn: cfg.resend };
  }, { team: true, mfaExempt: true });

  add('POST', '/auth/mfa/verify', async ({ db, env, request, idp, user, body }) => {
    await rateLimit({ db, env, request }, 'mfa_verify', `uid:${user.uid}`);
    const id = String(body.challenge || '').slice(0, 40);
    const code = String(body.code || '').replace(/\D/g, '');
    if (!/^[\w-]{8,40}$/.test(id) || code.length !== 6) throw new HttpError(400, WRONG);

    const result = await db.transaction(async (t) => {
      const c = await t.get(`mfa_challenges/${id}`);
      // Bound to this account and this sign-in session; single use; time- and attempt-limited.
      if (!c || c.uid !== user.uid || c.authTime !== user.authTime || c.usedAt) return { fail: true };
      if (new Date(c.expiresAt).getTime() < Date.now() || c.attempts >= c.maxAttempts) return { fail: true };
      const ok = sameHash(await codeHash(env, id, user.uid, code), c.codeHash);
      if (!ok) {
        t.patch(`mfa_challenges/${id}`, { attempts: c.attempts + 1 });
        return { fail: true, left: c.maxAttempts - c.attempts - 1 };
      }
      t.patch(`mfa_challenges/${id}`, { usedAt: new Date(), attempts: c.attempts + 1 });
      return { challenge: c };
    });
    if (result.fail) {
      await db.commit([db.write.set(...auditEntry(user, 'mfa_failed', 'team', user.uid, 'Wrong or expired sign-in code entered'))]).catch(() => {});
      throw new HttpError(400, result.left === 0 ? 'Too many wrong codes. Ask for a new code.' : WRONG, { left: result.left ?? 0 });
    }

    const c = result.challenge;
    const m = await db.get(`team/${user.uid}`);
    if (c.purpose === 'change') {
      await db.commit([
        db.write.merge(`team/${user.uid}`, { phone: c.dest, mfa: { ...(m?.mfa || {}), method: 'sms', phone: c.dest, enrolledAt: m?.mfa?.enrolledAt || new Date(), changedAt: new Date() } }),
        db.write.delete(`mfa_state/${user.uid}`),
        db.write.set(...auditEntry(user, 'mfa_phone_changed', 'team', user.uid, `Sign-in codes now go to ${maskPhone(c.dest)} (changed by the member, confirmed with a code)`)),
      ]);
      return { ok: true, changed: true, to: maskPhone(c.dest) };
    }
    // The session's token now carries its auth_time in the mfa claim, kept with up to two other recently
    // verified sessions (e.g. a laptop and a phone) from the last 30 days. Claims are rebuilt from the
    // verified token, so nothing else can be smuggled in.
    const since = Math.floor(Date.now() / 1000) - 30 * 86_400;
    const mfa = [user.authTime, ...user.mfaList.filter((t) => t !== user.authTime && t > since)].slice(0, 3);
    await idp.updateUser(user.uid, { claims: { role: user.role, ...(user.role === 'avenue_admin' ? { avenue: user.avenue } : {}), mfa } });
    const now = new Date();
    const first = !m?.mfa?.enrolledAt;
    await db.commit([
      db.write.merge(`team/${user.uid}`, {
        mfa: { method: c.method, phone: c.method === 'sms' ? c.dest : (m?.mfa?.phone || ''), enrolledAt: m?.mfa?.enrolledAt || now, lastVerifiedAt: now },
        ...(c.purpose === 'enrol' && !m?.phone ? { phone: c.dest } : {}),
      }),
      db.write.delete(`mfa_state/${user.uid}`),
      db.write.set(...auditEntry(user, first ? 'mfa_enrolled' : 'mfa_verified', 'team', user.uid,
        first ? `Two-step verification enrolled (${c.method === 'sms' ? `SMS ${maskPhone(c.dest)}` : 'email'})` : 'Signed in with two-step verification')),
    ]);
    return { ok: true, enrolled: true };
  }, { team: true, mfaExempt: true });

  // An administrator changes where another member's codes go (no sign-out; use Reset for a lost phone).
  add('POST', '/admin/team/:uid/mfa-phone', async ({ db, user, params, body }) => {
    if (params.uid === user.uid) throw new HttpError(400, 'Change your own number under My account: it is confirmed with a code sent to the new phone.');
    const m = await db.get(`team/${params.uid}`);
    if (!m) throw new HttpError(404, 'Team member not found.');
    const phone = kePhone(body.phone);
    if (!phone) throw new HttpError(400, 'Enter the mobile number, e.g. 0722 123 456.');
    await db.commit([
      db.write.merge(`team/${params.uid}`, { phone, ...(m.mfa ? { mfa: { ...m.mfa, phone, changedAt: new Date() } } : {}) }),
      db.write.set(...auditEntry(user, 'mfa_phone_changed', 'team', params.uid, `${m.name}'s sign-in codes now go to ${maskPhone(phone)}`)),
    ]);
    return { ok: true, to: maskPhone(phone) };
  }, { admin: true });

  // Recovery: a member who lost their phone is reset by another administrator, who records the new
  // number. Their sessions end at once; the next sign-in sends the code to the new number.
  add('POST', '/admin/team/:uid/mfa-reset', async ({ db, idp, user, params, body }) => {
    if (params.uid === user.uid) throw new HttpError(400, 'Another estate administrator must reset your own two-step verification.');
    const m = await db.get(`team/${params.uid}`);
    if (!m) throw new HttpError(404, 'Team member not found.');
    // A new number is required: the old one may be the lost phone, and a reset without a number would
    // let whoever knows the password enrol their own.
    const phone = kePhone(body.phone);
    if (!phone) throw new HttpError(400, "Enter the member's new mobile number, e.g. 0722 123 456.");
    await idp.updateUser(params.uid, { claims: { role: m.role, ...(m.role === 'avenue_admin' ? { avenue: m.avenue } : {}) }, revoke: true });
    await db.commit([
      db.write.merge(`team/${params.uid}`, { mfa: null, phone, mfaResetAt: new Date() }),
      db.write.delete(`mfa_state/${params.uid}`),
      db.write.set(...auditEntry(user, 'mfa_reset', 'team', params.uid, `Reset two-step verification for ${m.name}; codes now go to ${maskPhone(phone)}. Their sessions were ended.`)),
    ]);
    return { ok: true };
  }, { admin: true });
}

export { MFA_ROLES };
