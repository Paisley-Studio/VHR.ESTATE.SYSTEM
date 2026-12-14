// Google service-account access tokens, minted with WebCrypto (no Node SDK in Workers).
import { HttpError } from './http.js';

const SCOPES = [
  'https://www.googleapis.com/auth/datastore',
  'https://www.googleapis.com/auth/identitytoolkit',
  'https://www.googleapis.com/auth/firebase',
].join(' ');

const b64url = (input) => {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : new Uint8Array(input);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

export const b64urlDecode = (s) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

/** Emulator hosts are honoured only for demo projects, so a stray variable can never weaken production. */
export function emulatorHost(env, name) {
  const host = env[name];
  return host && String(env.FIREBASE_PROJECT_ID || '').startsWith('demo-') ? host : null;
}

let cached = { token: null, exp: 0 };

export async function getAccessToken(env) {
  if (cached.token && cached.exp - 60 > Date.now() / 1000) return cached.token;
  if (!env.FIREBASE_SERVICE_ACCOUNT) {
    throw new HttpError(503, 'Server is not configured: the FIREBASE_SERVICE_ACCOUNT secret is missing.');
  }
  let sa;
  try { sa = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT); } catch { throw new HttpError(503, 'FIREBASE_SERVICE_ACCOUNT is not valid JSON.'); }

  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(JSON.stringify({
    iss: sa.client_email, scope: SCOPES, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
  }))}`;
  const pem = sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const key = await crypto.subtle.importKey(
    'pkcs8', Uint8Array.from(atob(pem), (c) => c.charCodeAt(0)),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'],
  );
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned));
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: `grant_type=${encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer')}&assertion=${unsigned}.${b64url(sig)}`,
  });
  const data = await res.json();
  if (!res.ok) throw new HttpError(503, `Could not obtain a Google access token: ${data.error_description || data.error}`);
  cached = { token: data.access_token, exp: now + data.expires_in };
  return cached.token;
}
