// Per-IP rate limiting for public endpoints (booking, lookups, messages, uploads, setup).
// One atomic Firestore increment per request: the commit returns the new count, so there is no
// read-then-write race. IP addresses are never stored, only a salted SHA-256 hash, and each
// counter carries `expireAt` (enable a Firestore TTL policy on rate_limits.expireAt to clean up).
import { HttpError } from './http.js';
import { encode } from './firestore.js';
import { emulatorHost } from './google.js';

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (s) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));

// [requests, per seconds]
export const LIMITS = {
  request: [6, 600],
  assistant: [40, 600], // questions to the website assistant per visitor per 10 minutes
  subscribe: [10, 600],
  availability: [150, 600],
  booking: [12, 600],
  lookup: [25, 600],
  manage: [20, 600],
  inquiry: [8, 600],
  message: [30, 600],
  upload: [20, 600],
  track: [300, 600],
  setup: [5, 600],
  profile: [10, 600],
  poll: [400, 600],
  typing: [300, 600],
  share: [600, 600],
  activate: [8, 600], // serial-by-SMS requests per IP per 10 minutes
  gate_login: [10, 600], // gate sign-ins per phone number per 10 minutes
  activate_phone: [3, 3600], // …and per phone number per hour (keyed by the number, not the IP)
  mfa_send: [6, 3600], // sign-in codes sent per team account per hour
  mfa_verify: [15, 900], // code checks per team account per 15 minutes (each code also allows only 5 tries)
};

function clientIp(request, env) {
  // Cloudflare sets CF-Connecting-IP itself (clients cannot override it in production).
  // The test header is honoured only against the local demo emulators.
  if (emulatorHost(env, 'FIRESTORE_EMULATOR_HOST') && request.headers.get('x-test-ip')) return request.headers.get('x-test-ip');
  return request.headers.get('cf-connecting-ip') || 'unknown';
}

/** key: what to count (default the caller's IP), e.g. a phone number for per-number limits. */
export async function rateLimit({ db, env, request }, name, key0 = '') {
  const [limit, windowSec] = LIMITS[name];
  const ip = key0 || clientIp(request, env);
  const windowId = Math.floor(Date.now() / 1000 / windowSec);
  const key = (await sha256(`${env.RATE_LIMIT_SALT || env.FIREBASE_PROJECT_ID}|${name}|${ip}`)).slice(0, 32);
  const path = `rate_limits/${name}_${key}_${windowId}`;
  const expireAt = new Date((windowId + 2) * windowSec * 1000);
  const write = db.write.increment(path, { count: 1 });
  write.update.fields = { expireAt: encode(expireAt) };
  write.updateMask = { fieldPaths: ['expireAt'] };
  const res = await db.commit([write]);
  const count = Number(res?.writeResults?.[0]?.transformResults?.[0]?.integerValue || 0);
  if (count > limit) {
    const wait = Math.ceil((((windowId + 1) * windowSec * 1000) - Date.now()) / 60000);
    throw new HttpError(429, `Too many requests. For security, please wait about ${wait} minute${wait === 1 ? '' : 's'} and try again, or contact the estate office.`);
  }
}
