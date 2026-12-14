// Two-step verification for the estate team (administrators, officials, avenue admins).
//
// How it works
//  - After the password, the Worker sends a 6-digit code by SMS (or email, once a provider is set up).
//    Only an HMAC of the code is stored (mfa_challenges, unreadable from the browser); the code itself
//    is never stored, logged or kept in the SMS outbox.
//  - A challenge belongs to one account AND one sign-in session (the ID token's auth_time), expires
//    after MFA_CODE_TTL_SECONDS, allows MFA_MAX_ATTEMPTS tries and works once.
//  - On success the Worker adds the session's auth_time to the custom claim mfa (the last 3 verified
//    sessions). Firestore rules and the Worker accept team roles only when the token's auth_time is in
//    that list, so every new sign-in needs a new code, and a password alone opens nothing.
import { HttpError } from './http.js';
import { emulatorHost } from './google.js';

export const MFA_ROLES = ['admin', 'staff', 'avenue_admin'];
const clamp = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.min(hi, Math.max(lo, n)) : d; };

export const mfaConfig = (env) => ({
  ttl: clamp(env.MFA_CODE_TTL_SECONDS, 120, 900, 300),
  resend: clamp(env.MFA_RESEND_SECONDS, 30, 600, 60),
  maxAttempts: clamp(env.MFA_MAX_ATTEMPTS, 3, 10, 5),
});

/** Six digits from the CSPRNG, without modulo bias. */
export function newCode() {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0xFFFFFFFF / 1_000_000) * 1_000_000;
  do crypto.getRandomValues(buf); while (buf[0] >= limit);
  return String(buf[0] % 1_000_000).padStart(6, '0');
}

let keyCache = null;
async function hmacKey(env) {
  let secret = env.MFA_SECRET || '';
  if (!secret && env.FIREBASE_SERVICE_ACCOUNT) {
    try { secret = `sa:${JSON.parse(env.FIREBASE_SERVICE_ACCOUNT).private_key}`; } catch { /* handled below */ }
  }
  if (!secret && emulatorHost(env, 'FIRESTORE_EMULATOR_HOST')) secret = 'local-emulator-only';
  if (!secret) throw new HttpError(503, 'Two-step verification is not configured on the server yet. Please contact the system administrator.');
  if (!keyCache || keyCache.secret !== secret) {
    keyCache = { secret, key: await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']) };
  }
  return keyCache.key;
}

export async function codeHash(env, challengeId, uid, code) {
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(env), new TextEncoder().encode(`vhr-mfa|${challengeId}|${uid}|${code}`));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Constant-time comparison of two hex strings. */
export function sameHash(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export const maskPhone = (p) => (p ? `${String(p).replace(/^\+254/, '0').slice(0, 2)}•• ••• ${String(p).slice(-3)}` : '');
export const maskEmail = (e) => {
  const [local, domain] = String(e || '').split('@');
  return domain ? `${local.slice(0, 2)}${'•'.repeat(Math.max(2, Math.min(6, local.length - 2)))}@${domain}` : '';
};
