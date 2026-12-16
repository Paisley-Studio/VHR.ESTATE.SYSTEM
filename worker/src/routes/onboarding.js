// Onboarding links. The office (or an avenue admin, for their avenue) creates a private link
// (/join/<token>) and sends it to new residents by WhatsApp, SMS or a QR code. The applicant fills in
// their avenue, house number (if they have one), whether they are starting a new household or joining
// one already on record, their details, other phone numbers, emergency contacts and vehicles.
// The form arrives under Access applications; approving it registers the household (or adds them to
// the chosen one) and issues their serial number. A link can be switched off at any time, and may expire.
import { notify, adminsOf } from '../lib/notify.js';
import { HttpError } from '../lib/http.js';
import { newId } from '../lib/firestore.js';
import { text, auditEntry, phoneOrThrow, oneOf, isEmail, isDay, localDay } from '../lib/util.js';
import { assertAvenue, isEstate } from '../lib/auth.js';
import { RELATIONSHIPS } from '../../../public/src/config/estate.js';
import { TERMS_VERSION } from '../../../public/src/config/legal.js';
import { acceptanceWrite, termsField } from './terms.js';
import { appRef, cleanVehicles, cleanEmergency, cleanAltPhones } from './residents.js';

const RELS = RELATIONSHIPS.map(([k]) => k).filter((k) => k !== 'head');
const makeToken = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const toDate = (v) => (v instanceof Date ? v : v ? new Date(v) : null);

async function linkByToken(db, token) {
  const t = String(token || '');
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(t)) throw new HttpError(404, 'This onboarding link is not valid.');
  const l = await db.get(`onboarding_links/${t}`);
  if (!l) throw new HttpError(404, 'This onboarding link is not valid. Ask the estate office for a new one.');
  if (!l.enabled) throw new HttpError(410, 'This onboarding link has been switched off. Ask the estate office for a new one.');
  const exp = toDate(l.expiresAt);
  if (exp && exp < new Date()) throw new HttpError(410, 'This onboarding link has expired. Ask the estate office for a new one.');
  return l;
}
const shape = (l) => ({ token: l.id, label: l.label || '', avenue: l.avenue || '', house: l.house || '', enabled: Boolean(l.enabled), expiresAt: l.expiresAt || null, submissions: l.submissions || 0, createdBy: l.createdBy || '', createdAt: l.createdAt || null });

export default function register(add) {
  // ── The office: links ──
  add('GET', '/admin/onboarding-links', async ({ db, user }) => {
    const rows = isEstate(user) ? await db.query('onboarding_links', [], { limit: 300 }) : await db.query('onboarding_links', [['avenue', '==', user.avenue]], { limit: 300 });
    return rows.map(shape).sort((a, b) => toDate(b.createdAt) - toDate(a.createdAt));
  }, { staff: true });

  add('POST', '/admin/onboarding-links', async ({ db, body, user }) => {
    // Avenue admins make links for their own avenue only; the estate team may leave it open.
    const avenue = isEstate(user) ? text(body.avenue, 10) : user.avenue;
    if (avenue) { assertAvenue(user, avenue); if (!(await db.get(`avenues/${avenue}`))) throw new HttpError(400, 'Unknown avenue.'); }
    const days = Number(body.expiresDays) || 0;
    const token = makeToken(); const now = new Date();
    const link = {
      label: text(body.label, 80), avenue, house: avenue ? text(body.house, 12).toUpperCase() : '', enabled: true, submissions: 0,
      expiresAt: days > 0 ? new Date(now.getTime() + Math.min(days, 365) * 86400000) : null, createdBy: user.name || user.email || '', createdByUid: user.uid, createdAt: now,
    };
    await db.commit([db.write.create(`onboarding_links/${token}`, link), db.write.set(...auditEntry(user, 'create', 'onboarding_links', token, `Created an onboarding link${link.label ? ` "${link.label}"` : ''}${avenue ? ` for ${avenue}` : ''}${link.house ? `, House ${link.house}` : ''}`))]);
    return shape({ id: token, ...link });
  }, { staff: true });

  add('PATCH', '/admin/onboarding-links/:token', async ({ db, params, body, user }) => {
    const l = await db.get(`onboarding_links/${text(params.token, 40)}`);
    if (!l) throw new HttpError(404, 'Link not found.');
    if (l.avenue) assertAvenue(user, l.avenue); else if (!isEstate(user)) throw new HttpError(403, 'Only the estate team can change an estate-wide link.');
    const enabled = Boolean(body.enabled);
    await db.commit([db.write.merge(`onboarding_links/${l.id}`, { enabled, updatedAt: new Date() }), db.write.set(...auditEntry(user, 'update', 'onboarding_links', l.id, `${enabled ? 'Switched on' : 'Switched off'} the onboarding link${l.label ? ` "${l.label}"` : ''}`))]);
    return shape({ ...l, enabled });
  }, { staff: true });

  // ── Public: the form ──
  add('GET', '/join/:token', async ({ db, params }) => {
    const l = await linkByToken(db, params.token);
    return { avenue: l.avenue || '', house: l.house || '', label: l.label || '' };
  }, { public: true });

  add('POST', '/join/:token', async (ctx) => {
    const { db, body, params } = ctx;
    if (body.website) return { ref: appRef() }; // honeypot
    const l = await linkByToken(db, params.token);
    if (body.consent !== true) throw new HttpError(400, 'Please tick the box to accept the Terms and Conditions and acknowledge the Privacy Notice.');
    if (body.termsVersion !== TERMS_VERSION) throw new HttpError(409, 'The Terms and Conditions have changed. Reload the page to read the current version.');
    const avenue = l.avenue || text(body.avenue, 10);
    if (!avenue || !(await db.get(`avenues/${avenue}`))) throw new HttpError(400, 'Choose your avenue.');
    const house = (l.house || text(body.house, 12)).toUpperCase();
    const joining = body.joining === 'existing' ? 'existing' : 'new';
    const name = text(body.name, 100); if (!name) throw new HttpError(400, 'Enter your full name.');
    const phone = phoneOrThrow(body.phone);
    const emergency = cleanEmergency(body.emergency);
    if (!emergency.length) throw new HttpError(400, 'Add at least one emergency contact.');
    const holderName = text(body.holderName, 100); const hs = text(body.holderSerial, 20).toUpperCase();
    if (joining === 'existing' && !holderName && !hs) throw new HttpError(400, "Enter the account holder's name or serial number.");

    // Match the household now when we can: from the holder's serial, otherwise avenue + house.
    let household = '';
    if (joining === 'existing') {
      if (hs) { const idx = await db.get(`serials/${hs}`); if (idx) household = idx.household; }
      if (!household && house) { const [h] = (await db.query('households', [['avenue', '==', avenue], ['house', '==', house]])).filter((x) => x.status !== 'moved_out'); household = h?.id || ''; }
    }
    const dup = await db.query('applications', [['phone', '==', phone], ['status', '==', 'pending']]);
    if (dup.length) throw new HttpError(409, `You already have an application waiting (${dup[0].ref}). Check it at /apply/status.`);

    const ref = appRef(); const at = new Date();
    await db.commit([
      acceptanceWrite(db, { account: `onboarding ${ref}`, channel: 'onboarding', at }),
      db.write.create(`applications/${newId()}`, {
        ref, source: 'onboarding', link: l.id, joining, status: 'pending', createdAt: at, terms: termsField(at),
        name, phone, email: isEmail(body.email) ? text(body.email, 120).toLowerCase() : '', idNo: text(body.idNo, 20), altPhones: cleanAltPhones(body.altPhones, phone),
        relationship: joining === 'new' ? 'head' : oneOf(body.relationship, RELS, 'relative'),
        avenue, house, household, holderName: joining === 'existing' ? holderName : name, holderSerial: joining === 'existing' ? hs : '',
        ownership: oneOf(body.ownership, ['owner', 'tenant'], 'owner'), ownerName: text(body.ownerName, 100), moveIn: isDay(body.moveIn) && body.moveIn <= localDay() ? body.moveIn : '',
        vehicles: cleanVehicles(body.vehicles), emergency, note: text(body.note, 600),
      }),
      db.write.increment(`onboarding_links/${l.id}`, { submissions: 1 }),
    ]);
    await notify(ctx, { aud: adminsOf(avenue), kind: 'application', title: 'New onboarding form', body: `${name.slice(0, 60)}${house ? ` · No. ${house}` : ''}${joining === 'new' ? ' · new household' : ''}`, link: '/admin/applications' });
    return { ref };
  }, { public: true });
}
