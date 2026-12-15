
/** Firestore Timestamp | Date | ISO string | millis → Date (or null). */
export function toDate(v) {
  if (!v) return null;
  if (v instanceof Date) return v;
  if (typeof v.toDate === 'function') return v.toDate();
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

const pad = (n) => String(n).padStart(2, '0');

// ── Localisation: Vigilance Homes is in Kenya (East Africa Time, UTC+3, no daylight saving) ──
// Every calendar day, clock time and display format is computed in East Africa Time,
// whatever timezone the browser happens to be set to.
export const TZ = 'Africa/Nairobi';
export const LOCALE = 'en-KE';
const PARTS = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** { y, m, d, h, min } of an instant, in Nairobi time. */
export function nairobi(v = new Date()) {
  const d = toDate(v) || new Date();
  const o = Object.fromEntries(PARTS.formatToParts(d).map((p) => [p.type, p.value]));
  return { y: Number(o.year), m: Number(o.month), d: Number(o.day), h: Number(o.hour) % 24, min: Number(o.minute) };
}
/** Minutes since midnight (Nairobi) of an instant. */
export const minuteOfDay = (v) => { const d = toDate(v); if (!d) return null; const n = nairobi(d); return n.h * 60 + n.min; };

/** Nairobi calendar day as YYYY-MM-DD (the key used for visits, queues, rosters and attendance). */
export const dayKey = (d = new Date()) => { const n = nairobi(d); return `${n.y}-${pad(n.m)}-${pad(n.d)}`; };
export const today = () => dayKey();
const shiftDay = (day, n) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const addDays = (day, n) => shiftDay(day, n);
export const daysBetween = (from, to) => { const list = []; for (let d = from; d <= to && list.length < 400; d = addDays(d, 1)) list.push(d); return list; };

const DATE = new Intl.DateTimeFormat(LOCALE, { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' });
const TIME = new Intl.DateTimeFormat(LOCALE, { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const WEEKDAY = new Intl.DateTimeFormat(LOCALE, { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' });
const dayDate = (day) => new Date(`${day}T09:00:00Z`); // 12:00 in Nairobi: never crosses a day boundary

export const fmtDate = (v) => { const d = typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? dayDate(v) : toDate(v); return d ? DATE.format(d) : '-'; };
export const fmtTime = (v) => { const d = toDate(v); return d ? TIME.format(d) : '-'; };
export const fmtDateTime = (v) => { const d = toDate(v); return d ? `${DATE.format(d)}, ${TIME.format(d)}` : '-'; };
export const fmtWeekday = (day) => WEEKDAY.format(dayDate(day));
export const fmtClock = (d = new Date()) => `${WEEKDAY.format(d)} · ${TIME.format(d)} EAT`;
export const hhmm = (v) => { const d = toDate(v); if (!d) return ''; const n = nairobi(d); return `${pad(n.h)}:${pad(n.min)}`; };
export const minutesOf = (hm) => { const [h, m] = String(hm || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
/** Weekday name (Monday…) of a YYYY-MM-DD day. */
export const weekdayName = (day) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'long' }).format(dayDate(day));

// ── Kenyan phone numbers ─────────────────────────────────────────────────
/** Normalises 07XX / 01XX / 7XX / +2547XX / 2547XX into +254XXXXXXXXX, or '' when not a Kenyan mobile/landline. */
export function kePhone(input) {
  let d = String(input || '').replace(/[^\d+]/g, '');
  if (d.startsWith('+')) d = d.slice(1);
  if (d.startsWith('254')) d = d.slice(3);
  else if (d.startsWith('0')) d = d.slice(1);
  return /^[17]\d{8}$/.test(d) ? `+254${d}` : '';
}
export const isKePhone = (v) => Boolean(kePhone(v));
// Groups joined by non-breaking spaces so a number never wraps onto several lines in a narrow column.
export const fmtPhone = (v) => { const p = kePhone(v); return p ? `+254\u00A0${p.slice(4, 7)}\u00A0${p.slice(7, 10)}\u00A0${p.slice(10)}` : (v || ''); };
export const phoneRule = (v) => (v && !isKePhone(v) ? 'Enter a Kenyan number: 07XX XXX XXX, 01XX XXX XXX or +254…' : '');

export function ago(v) {
  const d = toDate(v);
  if (!d) return '';
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  if (mins < 1440) return `${Math.round(mins / 60)} h ago`;
  return fmtDate(d);
}

/** Approximate date of birth from an age typed at reception (years, or months for infants). */
export function dobFromAge(years, months = 0) {
  const n = nairobi();
  const total = Math.max(0, Math.round(Number(years) || 0) * 12 + Math.round(Number(months) || 0));
  let y = n.y - Math.floor(total / 12); let m = n.m - (total % 12);
  if (m < 1) { m += 12; y -= 1; }
  return `${y}-${pad(m)}-${pad(Math.min(n.d, 28))}`;
}
/** A time on a Nairobi calendar day as a Date (e.g. a corrected clock-in). */
export const atNairobi = (day, hm) => (hm ? new Date(`${day}T${hm}:00+03:00`) : null);

export function age(dob) {
  if (!dob) return '';
  const b = new Date(`${dob}T00:00:00`);
  const n = new Date();
  let years = n.getFullYear() - b.getFullYear();
  if (n < new Date(n.getFullYear(), b.getMonth(), b.getDate())) years--;
  if (years >= 2) return `${years} yrs`;
  const months = (n.getFullYear() - b.getFullYear()) * 12 + n.getMonth() - b.getMonth() - (n.getDate() < b.getDate() ? 1 : 0);
  return months >= 1 ? `${months} mo` : `${Math.max(0, Math.round((n - b) / 86400000))} days`;
}

export const number = (n) => new Intl.NumberFormat(LOCALE).format(Number(n) || 0);
// Kenyan Shillings throughout: KSh 1,500 · KSh 25,000 · KSh 1,250.50
const KES = new Intl.NumberFormat(LOCALE, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const CURRENCY = 'KES';
export const money = (n) => { const v = Number(n) || 0; return `${v < 0 ? '-' : ''}KSh ${KES.format(Math.abs(v))}`; };
export const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
export const label = (s = '') => String(s).replace(/[_-]/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
export const sum = (list, fn = (x) => x) => Math.round(list.reduce((s, x) => s + (Number(fn(x)) || 0), 0) * 100) / 100;
export const by = (key, dir = 1) => (a, b) => {
  const x = typeof key === 'function' ? key(a) : a[key];
  const y = typeof key === 'function' ? key(b) : b[key];
  return (x > y ? 1 : x < y ? -1 : 0) * dir;
};
export const groupBy = (list, fn) => list.reduce((m, x) => { const k = fn(x); (m[k] ||= []).push(x); return m; }, {});
export const millis = (v) => toDate(v)?.getTime() || 0;

export function downloadCsv(filename, header, rows) {
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([`﻿${csv}`], { type: 'text/csv' }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
