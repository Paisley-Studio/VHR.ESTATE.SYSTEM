// Access applications: a family member / tenant / caretaker applies (public, rate-limited), the avenue
// admin reviews the relationship and approves (a serial is issued, the applicant is told by SMS and on
// /apply/status) or declines with a reason.
import { notify, adminsOf } from '../lib/notify.js';
import { HttpError } from '../lib/http.js';
import { newId } from '../lib/firestore.js';
import { text, required, auditEntry, phoneOrThrow, kePhone, oneOf, isEmail } from '../lib/util.js';
import { assertAvenue } from '../lib/auth.js';
import { createResident } from '../lib/ledger.js';
import { sendSms } from '../lib/sms.js';
import { RELATIONSHIPS } from '../../../public/src/config/estate.js';
import { appRef, serialSms } from './residents.js';
import { TERMS_VERSION } from '../../../public/src/config/legal.js';
import { acceptanceWrite, termsField } from './terms.js';

const RELS = RELATIONSHIPS.map(([k]) => k).filter((k) => k !== 'head');

export default function register(add) {
  add('POST', '/applications', async (ctx) => {
    const { db, body } = ctx;
    if (body.website) return { ref: appRef() }; // honeypot
    required(body, ['name', 'phone', 'relationship', 'avenue', 'house', 'holderName'], { holderName: "account holder's name" });
    if (body.consent !== true) throw new HttpError(400, 'Please tick the box to accept the Terms and Conditions and acknowledge the Privacy Notice.');
    if (body.termsVersion !== TERMS_VERSION) throw new HttpError(409, 'The Terms and Conditions have changed. Reload the page to read the current version.');
    const phone = phoneOrThrow(body.phone);
    const avenue = text(body.avenue, 10);
    if (!(await db.get(`avenues/${avenue}`))) throw new HttpError(400, 'Choose your avenue.');
    const house = text(body.house, 12).toUpperCase();
    // Find the household: from the holder's serial if given, otherwise by avenue + house.
    let household = '';
    const hs = text(body.holderSerial, 20).toUpperCase();
    if (hs) { const idx = await db.get(`serials/${hs}`); if (idx) household = idx.household; }
    if (!household) { const [h] = (await db.query('households', [['avenue', '==', avenue], ['house', '==', house]])).filter((x) => x.status !== 'moved_out'); household = h?.id || ''; }
    const dup = await db.query('applications', [['phone', '==', phone], ['status', '==', 'pending']]);
    if (dup.length) throw new HttpError(409, `You already have an application waiting (${dup[0].ref}). Check it at /apply/status.`);
    const ref = appRef();
    const at = new Date();
    await db.commit([acceptanceWrite(db, { account: `application ${ref}`, channel: 'application', at }), db.write.create(`applications/${newId()}`, {
      ref, name: text(body.name, 100), phone, email: isEmail(body.email) ? text(body.email, 120).toLowerCase() : '', relationship: oneOf(body.relationship, RELS, 'relative'),
      avenue, house, household, holderName: text(body.holderName, 100), holderSerial: hs, note: text(body.note, 600), status: 'pending', source: 'public', createdAt: at, terms: termsField(at),
    })]);
    await notify(ctx, { aud: adminsOf(avenue), kind: 'application', title: 'New access application', body: `${text(body.name, 60)} · No. ${house}`, link: '/admin/applications' });
    return { ref };
  }, { public: true });

  add('POST', '/applications/status', async ({ db, body }) => {
    const ref = text(body.ref, 12).toUpperCase(); const phone = kePhone(body.phone);
    const [a] = ref && phone ? await db.query('applications', [['ref', '==', ref]], { limit: 1 }) : [];
    if (!a || a.phone !== phone) throw new HttpError(404, 'No application matches that reference and phone number.');
    return { status: a.status, name: a.name, relationship: a.relationship, house: a.house, createdAt: a.createdAt, reviewedAt: a.reviewedAt || null, reason: a.status === 'declined' ? a.reason || '' : '', serial: a.status === 'approved' ? a.serial : '' };
  }, { public: true });

  add('POST', '/admin/applications/:id/approve', async ({ db, env, url, params, body, user }) => {
    const a = await db.get(`applications/${params.id}`);
    if (!a) throw new HttpError(404, 'Application not found.');
    if (a.status !== 'pending') throw new HttpError(409, 'This application has already been reviewed.');
    assertAvenue(user, a.avenue);
    const h = await db.get(`households/${text(body.household, 40) || a.household}`);
    if (!h || h.status === 'moved_out') throw new HttpError(400, 'Choose the household this person belongs to.');
    assertAvenue(user, h.avenue);
    const { rid, serial } = await createResident(db, { household: h.id, avenue: h.avenue, house: h.house, name: a.name, phone: a.phone, email: a.email, relationship: a.relationship });
    const family = [...(h.family || [])];
    const i = family.findIndex((f) => f.id === a.memberId);
    if (i >= 0) family[i] = { ...family[i], rid, phone: a.phone }; else family.push({ id: newId(), name: a.name, relationship: a.relationship, phone: a.phone, photo: '', rid });
    const now = new Date();
    await db.commit([
      db.write.merge(`households/${h.id}`, { family, updatedAt: now }),
      db.write.merge(`applications/${a.id}`, { status: 'approved', serial, rid, household: h.id, reviewedBy: user.name, reviewedAt: now }),
      // The applicant accepted the Terms when applying: their new resident record carries that acceptance.
      ...(a.terms?.version ? [db.write.merge(`residents/${rid}`, { terms: a.terms }), acceptanceWrite(db, { uid: rid, role: 'resident', account: serial, channel: 'application-approved', version: a.terms.version, at: a.terms.acceptedAt })] : []),
      db.write.set(...auditEntry(user, 'approve', 'applications', a.id, `Approved ${a.name} (${a.relationship}) for House ${h.house}, serial ${serial}`)),
    ]);
    const sms = await sendSms(env, db, [{ phone: a.phone, name: a.name }], `Your Vigilance Homes portal access is approved! ${serialSms(url.origin, a.name, serial)}`, 'approval');
    return { serial, name: a.name, phone: a.phone, sms: sms.sent > 0 };
  }, { staff: true });

  add('POST', '/admin/applications/:id/decline', async ({ db, env, params, body, user }) => {
    const a = await db.get(`applications/${params.id}`);
    if (!a) throw new HttpError(404, 'Application not found.');
    if (a.status !== 'pending') throw new HttpError(409, 'This application has already been reviewed.');
    assertAvenue(user, a.avenue);
    const reason = text(body.reason, 200);
    await db.commit([
      db.write.merge(`applications/${a.id}`, { status: 'declined', reason, reviewedBy: user.name, reviewedAt: new Date() }),
      db.write.set(...auditEntry(user, 'update', 'applications', a.id, `Declined ${a.name}${reason ? `: ${reason}` : ''}`)),
    ]);
    await sendSms(env, db, [{ phone: a.phone, name: a.name }], `Vigilance Homes: your portal application ${a.ref} was not approved.${reason ? ` ${reason}` : ''} Please contact your avenue admin.`, 'approval');
    return { ok: true };
  }, { staff: true });
}
