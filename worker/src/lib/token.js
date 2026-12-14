// Firebase custom tokens for residents' serial-number sign-in, signed with the service account's key
// (WebCrypto RS256; no Node SDK in Workers). The browser exchanges it with signInWithCustomToken.
import { HttpError } from './http.js';
import { emulatorHost } from './google.js';

const b64url = (input) => {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : new Uint8Array(input);
  let s = ''; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const AUD = 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit';
let keyCache = null;

export async function customToken(env, uid, claims) {
  const now = Math.floor(Date.now() / 1000);
  if (emulatorHost(env, 'FIREBASE_AUTH_EMULATOR_HOST')) {
    // The Auth emulator accepts unsigned custom tokens (demo-* projects only).
    const body = { iss: 'firebase-auth-emulator@example.com', sub: 'firebase-auth-emulator@example.com', aud: AUD, iat: now, exp: now + 3600, uid, claims };
    return `${b64url(JSON.stringify({ alg: 'none', typ: 'JWT' }))}.${b64url(JSON.stringify(body))}.`;
  }
  if (!env.FIREBASE_SERVICE_ACCOUNT) throw new HttpError(503, 'Resident sign-in is not configured: the FIREBASE_SERVICE_ACCOUNT secret is missing.');
  let sa; try { sa = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT); } catch { throw new HttpError(503, 'FIREBASE_SERVICE_ACCOUNT is not valid JSON.'); }
  if (!keyCache || keyCache.email !== sa.client_email) {
    const pem = sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
    keyCache = { email: sa.client_email, key: await crypto.subtle.importKey('pkcs8', Uint8Array.from(atob(pem), (c) => c.charCodeAt(0)), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']) };
  }
  const unsigned = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(JSON.stringify({ iss: sa.client_email, sub: sa.client_email, aud: AUD, iat: now, exp: now + 3600, uid, claims }))}`;
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', keyCache.key, new TextEncoder().encode(unsigned));
  return `${unsigned}.${b64url(sig)}`;
}
