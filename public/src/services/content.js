// Public estate content (settings/estate, avenues, public notices), cached for the visit and falling
// back to the built-in values (config/estate.js) until Firestore is connected.
import { ESTATE, AVENUES, FAQS, MODULES } from '../config/estate.js';
import { available, usingEmulators } from './firebase.js';
import { firebaseConfig, emulators } from '../config/firebase.config.js';
import { SITE, mergeSite } from '../config/site-content.js';

let cache = null;
// Bumped by invalidate(): a load that started before a save must not put the old copy back when it
// finishes later (that showed the old email again after the administrator had changed it).
let generation = 0;
export const invalidate = () => { generation += 1; cache = null; try { localStorage.removeItem(SAVED); } catch { /* private mode */ } };

// The last good copy is kept on the device, so a returning visitor's page renders instantly while a
// fresh copy loads in the background (used on the next page view).
const SAVED = 'vhr.content.v1';
const MAX_AGE = 24 * 60 * 60 * 1000;
const builtIn = () => ({ estate: { ...ESTATE }, avenues: AVENUES.map((a) => ({ ...a })), notices: [], faqs: FAQS, modules: MODULES, site: SITE, live: false });
/** The website's words and pictures (Console → Website) over the built-in ones, and the FAQs. */
const withSite = (out) => { out.site = mergeSite(SITE, out.estate?.site); out.faqs = Array.isArray(out.estate?.faqs) && out.estate.faqs.length ? out.estate.faqs : FAQS; return out; };
function readSaved() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVED) || 'null');
    if (!s || Date.now() - s.at > MAX_AGE) return null;
    const out = builtIn();
    out.estate = { ...ESTATE, ...s.estate, levies: { ...ESTATE.levies, ...(s.estate?.levies || {}) }, hero: { ...ESTATE.hero, ...(s.estate?.hero || {}) } };
    if (s.avenues?.length) out.avenues = s.avenues;
    out.notices = s.notices || []; out.live = Boolean(s.live);
    return withSite(out);
  } catch { return null; }
}
const save = (c) => { try { localStorage.setItem(SAVED, JSON.stringify({ at: Date.now(), estate: c.estate, avenues: c.avenues, notices: c.notices, live: c.live })); } catch { /* full or private */ } };

// Public content is read with plain HTTPS requests to Firestore's REST API (one quick request each),
// rather than the full realtime SDK connection, which can take seconds to open. Security Rules apply
// exactly the same: only public documents are readable this way.
const project = () => (usingEmulators ? emulators.projectId : firebaseConfig.projectId);
const base = () => `${usingEmulators ? `http://${emulators.firestore.join(':')}` : 'https://firestore.googleapis.com'}/v1/projects/${project()}/databases/(default)/documents`;
const key = () => (usingEmulators ? '' : `key=${encodeURIComponent(firebaseConfig.apiKey)}`);
function value(v) {
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(value);
  if ('mapValue' in v) return fields(v.mapValue.fields);
  return null;
}
const fields = (f = {}) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, value(v)]));
const docOf = (d) => ({ id: d.name.split('/').pop(), ...fields(d.fields) });
async function rest(path, init) {
  const res = await fetch(`${base()}${path}${path.includes('?') ? '&' : '?'}${key()}`, { cache: 'no-store', ...init });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`content ${res.status}`);
  return res.json();
}
async function fetchAll() {
  const [estate, avenues, notices] = await Promise.all([
    rest('/settings/estate').then((d) => (d ? docOf(d) : null)),
    rest('/avenues?pageSize=60').then((r) => (r?.documents || []).map(docOf)),
    rest(':runQuery', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ structuredQuery: {
      from: [{ collectionId: 'announcements' }], where: { fieldFilter: { field: { fieldPath: 'public' }, op: 'EQUAL', value: { booleanValue: true } } },
      orderBy: [{ field: { fieldPath: 'createdAt' }, direction: 'DESCENDING' }], limit: 6,
    } }) }).then((rows) => (rows || []).filter((x) => x.document).map((x) => docOf(x.document))).catch(() => []),
  ]);
  const out = builtIn();
  if (estate) out.estate = { ...ESTATE, ...estate, levies: { ...ESTATE.levies, ...(estate.levies || {}) }, hero: { ...ESTATE.hero, ...(estate.hero || {}) } };
  if (avenues.length) out.avenues = avenues.filter((a) => a.active !== false).sort((a, b) => a.number - b.number);
  out.notices = notices;
  out.live = Boolean(estate);
  return withSite(out);
}

/** Public documents where `field == true` (e.g. published Hall of Fame entries), via REST. */
export async function publicList(collectionId, field, limit = 300) {
  const rows = await rest(':runQuery', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ structuredQuery: {
    from: [{ collectionId }], where: { fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: { booleanValue: true } } }, limit,
  } }) });
  return (rows || []).filter((x) => x.document).map((x) => docOf(x.document));
}

export async function content() {
  if (cache) return cache;
  const g = generation; const current = () => g === generation;
  const saved = readSaved();
  // The full fetch always completes in the background and is saved for the next visit, even when it
  // arrives after the page has already been shown.
  const full = available ? fetchAll().then((c) => { if (c.live && current()) save(c); return c; }) : Promise.resolve(withSite(builtIn()));
  full.catch((e) => console.warn('content', e));
  if (saved) {
    // Returning visitor: show the saved copy at once; later page views use the fresh one.
    cache = Promise.resolve(saved);
    full.then((c) => {
      if (!c.live || !current()) return;
      cache = Promise.resolve(c);
      // The saved copy was out of date (the administrator changed something): show the new one now.
      const was = JSON.stringify({ e: saved.estate, a: saved.avenues }); const now = JSON.stringify({ e: c.estate, a: c.avenues });
      if (was !== now) window.dispatchEvent(new Event('vhr-content-updated'));
    }).catch(() => {});
    return cache;
  }
  // First visit: wait at most 0.7 s for the live content, then show the built-in content (the live
  // copy, once it arrives, is used from the next page view).
  let fellBack = false;
  cache = Promise.race([full, new Promise((r) => setTimeout(() => r(null), 700))]).catch(() => null)
    .then((c) => { if (c) return c; fellBack = true; return withSite(builtIn()); });
  full.then((c) => {
    if (!c.live || !current()) return;
    cache = Promise.resolve(c);
    if (fellBack) window.dispatchEvent(new Event('vhr-content-updated')); // the page showed built-in text: redraw it
  }).catch(() => {});
  return cache;
}

export const avenueName = (avenues, id) => avenues.find((a) => a.id === id)?.name || id || '';
export const safeUrl = (u) => (typeof u === 'string' && /^(https?:\/\/|\/(?!\/))/i.test(u.trim()) ? u.trim() : '');
export const telHref = (p) => `tel:${String(p || '').replace(/[^\d+]/g, '')}`;
