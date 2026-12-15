// Verifies Firebase ID tokens (RS256 against Google's published keys) and exposes the caller.
// Roles are custom claims written only by this Worker:
//   admin | staff | avenue_admin (+ avenue)   email + password sessions only, and only once the
//                                             session passed two-step verification (auth_time in claim mfa)
//   resident (+ avenue, hh, serial)           serial-number sessions (custom tokens) only
//   gateman                                   name + phone sessions (custom tokens), gate API only
import { b64urlDecode, emulatorHost } from './google.js';
import { HttpError } from './http.js';
import { MFA_ROLES } from './mfa.js';

const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
let jwks = { keys: new Map(), exp: 0 };

async function publicKey(kid) {
  if (!jwks.keys.has(kid) || jwks.exp < Date.now()) {
    const res = await fetch(JWKS_URL);
    if (!res.ok) throw new HttpError(503, 'Could not load token signing keys.');
    const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get('cache-control') || '')?.[1] || 3600);
    const { keys } = await res.json();
    const map = new Map();
    for (const k of keys) map.set(k.kid, await crypto.subtle.importKey('jwk', k, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']));
    jwks = { keys: map, exp: Date.now() + maxAge * 1000 };
  }
  return jwks.keys.get(kid);
}

const parse = (part) => JSON.parse(new TextDecoder().decode(b64urlDecode(part)));

export async function verifyIdToken(request, env) {
  const header = request.headers.get('authorization') || '';
  if (!header.startsWith('Bearer ')) throw new HttpError(401, 'Sign in to continue.');
  const parts = header.slice(7).split('.');
  if (parts.length !== 3) throw new HttpError(401, 'Malformed session token.');
  let head; let claims;
  try { head = parse(parts[0]); claims = parse(parts[1]); } catch { throw new HttpError(401, 'Malformed session token.'); }

  const pid = env.FIREBASE_PROJECT_ID;
  const now = Date.now() / 1000;
  if (!emulatorHost(env, 'FIREBASE_AUTH_EMULATOR_HOST')) {
    if (head.alg !== 'RS256' || !head.kid) throw new HttpError(401, 'Invalid session token.');
    const key = await publicKey(head.kid);
    const ok = key && await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlDecode(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
    if (!ok) throw new HttpError(401, 'Invalid session token.');
  }
  if (claims.aud !== pid || claims.iss !== `https://securetoken.google.com/${pid}`) throw new HttpError(401, 'Session token is for a different project.');
  if (!claims.sub || claims.exp < now || claims.iat > now + 300) throw new HttpError(401, 'Session expired. Sign in again.');

  const provider = claims.firebase?.sign_in_provider || '';
  let role = '';
  if (['admin', 'staff', 'avenue_admin'].includes(claims.role) && provider === 'password') role = claims.role;
  if (claims.role === 'resident' && provider === 'custom') role = 'resident';
  if (claims.role === 'gateman' && provider === 'custom') role = 'gateman'; // gate app only (routes/gate.js)
  // Team roles count fully only after two-step verification in this sign-in session (lib/mfa.js).
  // claims.mfa lists the auth_time of the last few verified sign-in sessions (a laptop and a phone).
  const authTime = Number(claims.auth_time) || 0;
  const mfaList = Array.isArray(claims.mfa) ? claims.mfa.filter(Number.isInteger) : [];
  const mfaOk = !MFA_ROLES.includes(role) || (authTime > 0 && mfaList.includes(authTime));
  return {
    uid: claims.sub, email: claims.email || '', name: claims.name || claims.email || '', role, provider, authTime, mfaOk, mfaList,
    avenue: typeof claims.avenue === 'string' ? claims.avenue : '', hh: claims.hh || '', serial: claims.serial || '', dev: typeof claims.dev === 'string' ? claims.dev : '',
  };
}

export const isEstate = (u) => Boolean(u) && (u.role === 'admin' || u.role === 'staff');
export const isAdmin = (u) => Boolean(u) && u.role === 'admin';
export const isStaff = (u) => isEstate(u) || (Boolean(u) && u.role === 'avenue_admin');
export const isResident = (u) => Boolean(u) && u.role === 'resident';
/** Estate team: any avenue. Avenue admins: their own avenue only. */
export const canAvenue = (u, avenue) => isEstate(u) || (u?.role === 'avenue_admin' && u.avenue && u.avenue === avenue);
export function assertAvenue(u, avenue) { if (!canAvenue(u, avenue)) throw new HttpError(403, 'That belongs to another avenue.'); }
