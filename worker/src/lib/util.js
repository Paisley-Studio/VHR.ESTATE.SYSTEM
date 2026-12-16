// Shared helpers: validation, Kenyan phone numbers, Nairobi dates, serial numbers, codes and audit entries.
import { HttpError } from './http.js';
import { newId } from './firestore.js';

/** The public address for links people receive (SMS, push): www.vhr.estate, not whichever host served the request. */
export const siteOrigin = (env, url) => (env?.PUBLIC_ORIGIN || url?.origin || '').replace(/\/+$/, '');
export const text = (v, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
export const num = (v, { min = 0, max = 1e9 } = {}) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n * 100) / 100)) : 0; };
export const oneOf = (v, list, fallback) => (list.includes(v) ? v : fallback);

export function required(obj, fields, labels = {}) {
  const missing = fields.filter((f) => obj[f] === undefined || obj[f] === null || String(obj[f]).trim() === '');
  if (missing.length) throw new HttpError(400, `Please fill in: ${missing.map((f) => labels[f] || f).join(', ')}.`, { fields: missing });
}

/** 07XX / 01XX / +2547XX / 2547XX → +254XXXXXXXXX, or '' when not a Kenyan number. */
export function kePhone(input) {
  let d = String(input || '').replace(/[^\d+]/g, '');
  if (d.startsWith('+')) d = d.slice(1);
  if (d.startsWith('254')) d = d.slice(3); else if (d.startsWith('0')) d = d.slice(1);
  return /^[17]\d{8}$/.test(d) ? `+254${d}` : '';
}
export function phoneOrThrow(v, label = 'phone number') { const p = kePhone(v); if (!p) throw new HttpError(400, `Enter a valid Kenyan ${label} (07XX XXX XXX).`); return p; }

/** Calendar day / month in Nairobi. */
export const localDay = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
export const localMonth = (d = new Date()) => localDay(d).slice(0, 7);
export const isMonth = (v) => typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
export const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`));
export const shiftMonth = (p, n) => { const d = new Date(`${p}-15T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };

export function passwordProblem(v = '') {
  if (typeof v !== 'string' || v.length < 10 || v.length > 128) return 'Password must be 10 to 128 characters.';
  if (!/[a-z]/.test(v) || !/[A-Z]/.test(v) || !/\d/.test(v) || !/[^A-Za-z0-9]/.test(v)) return 'Password needs upper and lower case letters, a number and a symbol.';
  if (/^(password|passw0rd|qwerty|letmein|welcome|admin|vigilance|vhr|123456)/i.test(v)) return 'This password is too common.';
  return '';
}
export const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || '')) && String(v).length <= 120;

export function randomCode(len = 6, abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789') {
  const a = crypto.getRandomValues(new Uint8Array(len));
  return [...a].map((x) => abc[x % abc.length]).join('');
}
export const randomDigits = (len = 6) => randomCode(len, '0123456789');

/** VHR-<avenue no.>-<last two phone digits><first + last initials>, e.g. Jane Mwangi, Avenue 3, …0747 → VHR-03-47JM */
export function serialBase(avenueNumber, phone, name) {
  const digits = kePhone(phone).slice(-2) || '00';
  const words = String(name || '').trim().split(/\s+/).map((w) => w.replace(/[^A-Za-z]/g, '')).filter(Boolean);
  const ini = ((words[0]?.[0] || 'X') + (words.length > 1 ? words[words.length - 1][0] : '')).toUpperCase();
  return `VHR-${String(avenueNumber).padStart(2, '0')}-${digits}${ini}`;
}
export const avenueNumber = (id) => Number(String(id || '').replace(/\D/g, '')) || 0;

export function auditEntry(user, action, collection, docId, summary) {
  return [`audit_logs/${newId()}`, {
    action, collection, docId, summary: String(summary).slice(0, 500),
    actorUid: user?.uid || 'public', actorName: user?.name || 'Website visitor', actorRole: user?.role || 'public',
    at: new Date(), source: 'worker',
  }];
}
export const fileUrl = (v) => (typeof v === 'string' && /^\/api\/files\/(u|site)\/[\w\-./]+$/.test(v) ? v : '');
export const money = (n) => `KES ${Number(n || 0).toLocaleString('en-KE')}`;
export const groupBy = (list, fn) => list.reduce((m, x) => { const k = fn(x); (m[k] ||= []).push(x); return m; }, {});
