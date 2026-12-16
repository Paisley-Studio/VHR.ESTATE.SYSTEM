// Households and residents (estate team / avenue admins) and the account holder's own household page.
import { HttpError } from '../lib/http.js';
import { newId } from '../lib/firestore.js';
import { text, required, auditEntry, kePhone, phoneOrThrow, isDay, localDay, localMonth, num, fileUrl, oneOf, siteOrigin } from '../lib/util.js';
import { assertAvenue, isResident } from '../lib/auth.js';
import { createResident } from '../lib/ledger.js';
import { sendSms } from '../lib/sms.js';
import { RELATIONSHIPS } from '../../../public/src/config/estate.js';
import { assertOpeningOpen } from './opening.js';
import { onboardingSms } from '../../../public/src/config/messages.js';

const RELS = RELATIONSHIPS.map(([k]) => k);
export const serialSms =(origin, name, serial) => `Karibu Vigilance Homes, ${String(name).split(' ')[0]}! Your resident serial number is ${serial}. Sign in at ${origin}/signin with it and this phone number to pay levies, chat with your avenue and more.`;

async function revoke(idp, uid) { try { await idp.updateUser(uid, { disabled: true, revoke: true }); } catch { /* never signed in: nothing to revoke */ } }

export default function register(add) {
  // Register a household and its account holder (issues the serial number). The house number is optional.
  add('POST', '/admin/households', async ({ db, env, url, body, user }) => {
    required(body, ['avenue', 'name', 'phone'], { name: 'account holder name', phone: 'phone number' });
    return registerHousehold({ db, env, url, user }, body);
  }, { staff: true });

  add('POST', '/admin/households/:id/moveout', async ({ db, idp, params, user }) => {
    const h = await db.get(`households/${params.id}`);
    if (!h) throw new HttpError(404, 'Household not found.');
    assertAvenue(user, h.avenue);
    const people = await db.query('residents', [['household', '==', h.id]]);
    await Promise.all(people.map((p) => revoke(idp, p.id)));
    await db.commit([
      db.write.merge(`households/${h.id}`, { status: 'moved_out', moveOut: localDay(), updatedAt: new Date() }),
      ...people.flatMap((p) => [db.write.merge(`residents/${p.id}`, { active: false }), db.write.merge(`profiles/${p.id}`, { active: false })]),
      db.write.set(...auditEntry(user, 'update', 'households', h.id, `House ${h.house} (${h.avenue}) moved out; ${people.length} resident(s) deactivated`)),
    ]);
    return { ok: true };
  }, { staff: true });

  // Add a resident to an existing household (verified by the office).
  add('POST', '/admin/residents', async ({ db, env, url, body, user }) => {
    required(body, ['household', 'name', 'phone', 'relationship']);
    const h = await db.get(`households/${text(body.household, 40)}`);
    if (!h || h.status === 'moved_out') throw new HttpError(404, 'Household not found.');
    assertAvenue(user, h.avenue);
    const phone = phoneOrThrow(body.phone); const name = text(body.name, 100); const relationship = oneOf(body.relationship, RELS.filter((r) => r !== 'head'), 'relative');
    const altPhones = cleanAltPhones(body.altPhones, phone);
    const { rid, serial } = await createResident(db, { household: h.id, avenue: h.avenue, house: h.house, name, phone, email: text(body.email, 120), idNo: text(body.idNo, 20), relationship });
    await db.commit([
      db.write.merge(`households/${h.id}`, { family: [...(h.family || []), { id: newId(), name, relationship, phone, rid, photo: '' }], ...mergeHouseholdExtras(h, body), updatedAt: new Date() }),
      ...(altPhones.length ? [db.write.merge(`residents/${rid}`, { altPhones })] : []),
      db.write.set(...auditEntry(user, 'create', 'residents', rid, `Added ${name} (${relationship}) to ${homeLabel(h)}, serial ${serial}`)),
    ]);
    const sms = body.sendSms !== false ? await sendSms(env, db, [{ phone, name }], serialSms(siteOrigin(env, url), name, serial), 'serial') : { sent: 0 };
    return { rid, serial, name, phone, sms: sms.sent > 0 };
  }, { staff: true });

  add('PATCH', '/admin/residents/:id', async ({ db, idp, env, url, params, body, user }) => {
    const r = await db.get(`residents/${params.id}`);
    if (!r) throw new HttpError(404, 'Resident not found.');
    assertAvenue(user, r.avenue);
    const changes = {}; const prof = {};
    if (typeof body.active === 'boolean') {
      changes.active = body.active; prof.active = body.active;
      if (!body.active) await revoke(idp, r.id); else await idp.updateUser(r.id, { disabled: false }).catch(() => {});
    }
    if (body.name !== undefined) { changes.name = text(body.name, 100); prof.name = changes.name; }
    if (body.phone !== undefined) changes.phone = phoneOrThrow(body.phone);
    if (body.email !== undefined) changes.email = text(body.email, 120);
    if (Array.isArray(body.altPhones)) {
      changes.altPhones = [...new Set(body.altPhones.slice(0, 4).map((p) => kePhone(p)))].filter((p) => p && p !== (changes.phone || r.phone));
      if (changes.altPhones.length !== body.altPhones.filter((p) => String(p).trim()).length && body.altPhones.some((p) => String(p).trim() && !kePhone(p))) throw new HttpError(400, 'One of the other phone numbers is not a valid Kenyan number.');
    }
    if (body.relationship !== undefined && r.relationship !== 'head') { changes.relationship = oneOf(body.relationship, RELS.filter((x) => x !== 'head'), r.relationship); prof.relationship = changes.relationship; }
    const writes = [];
    let serial = r.serial;
    if (body.reissue === true) {
      const { serialBase, avenueNumber } = await import('../lib/util.js');
      const av = await db.get(`avenues/${r.avenue}`);
      const base = serialBase(av?.number || avenueNumber(r.avenue), changes.phone || r.phone, changes.name || r.name);
      serial = '';
      for (const s of ['', '2', '3', '4', '5', '6', '7', '8', '9']) { const ex = await db.get(`serials/${base}${s}`); if (!ex || ex.rid === r.id) { serial = `${base}${s}`; break; } }
      if (!serial) throw new HttpError(409, 'Could not issue a unique serial.');
      if (serial !== r.serial) {
        changes.serial = serial;
        writes.push(db.write.delete(`serials/${r.serial}`), db.write.set(`serials/${serial}`, { rid: r.id, household: r.household, createdAt: new Date() }));
        await idp.updateUser(r.id, { revoke: true }).catch(() => {}); // the old serial's sessions end
        if (r.relationship === 'head') writes.push(db.write.merge(`households/${r.household}`, { headSerial: serial }));
      }
    }
    if (changes.name && r.relationship === 'head') writes.push(db.write.merge(`households/${r.household}`, { headName: changes.name }));
    writes.push(db.write.merge(`residents/${r.id}`, { ...changes, updatedAt: new Date() }));
    if (Object.keys(prof).length) writes.push(db.write.merge(`profiles/${r.id}`, prof));
    writes.push(db.write.set(...auditEntry(user, 'update', 'residents', r.id, `Updated ${r.name}: ${Object.keys(changes).join(', ') || 'no changes'}`)));
    await db.commit(writes);
    if (changes.serial) await sendSms(env, db, [{ phone: changes.phone || r.phone, name: changes.name || r.name }], serialSms(siteOrigin(env, url), changes.name || r.name, serial), 'serial');
    return { ok: true, serial, name: changes.name || r.name, phone: changes.phone || r.phone };
  }, { staff: true });

  // Serial numbers: issue one to a resident without, reassign (a new number; the old one stops working)
  // or terminate (when someone moves: the number stops working and they are signed out).
  add('POST', '/admin/residents/:id/serial', async ({ db, idp, env, url, params, body, user }) => {
    const r = await db.get(`residents/${params.id}`);
    if (!r) throw new HttpError(404, 'Resident not found.');
    assertAvenue(user, r.avenue);
    const action = oneOf(body.action, ['issue', 'reassign', 'terminate'], '');
    if (!action) throw new HttpError(400, 'Choose issue, reassign or terminate.');
    const writes = []; const now = new Date();
    if (action === 'terminate') {
      if (!r.serial) throw new HttpError(400, `${r.name} has no serial number to terminate.`);
      writes.push(db.write.delete(`serials/${r.serial}`));
      writes.push(db.write.merge(`residents/${r.id}`, { serial: '', active: false, serialHistory: [...(r.serialHistory || []), { serial: r.serial, ended: now, by: user.name || user.email || '', reason: text(body.reason, 200) || 'terminated' }].slice(-10), updatedAt: now }));
      if (r.relationship === 'head') writes.push(db.write.merge(`households/${r.household}`, { headSerial: '' }));
      writes.push(db.write.merge(`profiles/${r.id}`, { active: false }));
      writes.push(db.write.set(...auditEntry(user, 'update', 'residents', r.id, `Terminated serial ${r.serial} of ${r.name}${body.reason ? ` (${text(body.reason, 200)})` : ''}`)));
      await db.commit(writes);
      await revoke(idp, r.id);
      return { ok: true, serial: '' };
    }
    const phone = body.phone ? phoneOrThrow(body.phone) : r.phone;
    if (!phone) throw new HttpError(400, 'Add a phone number first: the serial is made from it and sent to it.');
    if (action === 'issue' && r.serial) throw new HttpError(400, `${r.name} already has serial ${r.serial}. Use reassign for a new one.`);
    const { serialBase, avenueNumber } = await import('../lib/util.js');
    const av = await db.get(`avenues/${r.avenue}`);
    const base = serialBase(av?.number || avenueNumber(r.avenue), phone, r.name);
    let serial = '';
    for (const s of ['', '2', '3', '4', '5', '6', '7', '8', '9']) { const ex = await db.get(`serials/${base}${s}`); if ((!ex || ex.rid === r.id) && `${base}${s}` !== r.serial) { serial = `${base}${s}`; break; } }
    if (!serial) throw new HttpError(409, 'Could not issue a unique serial.');
    if (r.serial) writes.push(db.write.delete(`serials/${r.serial}`));
    writes.push(db.write.set(`serials/${serial}`, { rid: r.id, household: r.household, createdAt: now }));
    writes.push(db.write.merge(`residents/${r.id}`, { serial, phone, active: true, serialIssuedAt: now, ...(r.serial ? { serialHistory: [...(r.serialHistory || []), { serial: r.serial, ended: now, by: user.name || user.email || '', reason: 'reassigned' }].slice(-10) } : {}), updatedAt: now }));
    writes.push(db.write.merge(`profiles/${r.id}`, { active: true }));
    if (r.relationship === 'head') writes.push(db.write.merge(`households/${r.household}`, { headSerial: serial }));
    writes.push(db.write.set(...auditEntry(user, 'update', 'residents', r.id, `${action === 'issue' ? 'Issued' : `Reassigned ${r.serial} →`} serial ${serial} to ${r.name}`)));
    await db.commit(writes);
    if (r.serial) await idp.updateUser(r.id, { revoke: true }).catch(() => {}); // the old number's sessions end
    else await idp.updateUser(r.id, { disabled: false }).catch(() => {});
    const sms = body.sendSms !== false ? await sendSms(env, db, [{ phone, name: r.name }], serialSms(siteOrigin(env, url), r.name, serial), 'serial') : { sent: 0 };
    return { ok: true, serial, name: r.name, phone, sms: sms.sent > 0 };
  }, { staff: true });

  add('POST', '/admin/residents/:id/sms',async ({ db, env, url, params, user }) => {
    const r = await db.get(`residents/${params.id}`);
    if (!r) throw new HttpError(404, 'Resident not found.');
    assertAvenue(user, r.avenue);
    const res = await sendSms(env, db, [{ phone: r.phone, name: r.name }], serialSms(siteOrigin(env, url), r.name, r.serial), 'serial');
    return { sent: res.sent > 0 };
  }, { staff: true });

  // Onboarding: the activation message (serial number + the link to activate and sign in) to chosen
  // residents. The browser sends up to 10 per call (a request may make only so many outside calls)
  // and walks through "all residents" in batches, showing progress.
  add('POST', '/admin/residents/activation', async ({ db, env, url, body, user }) => {
    const ids = [...new Set((Array.isArray(body.ids) ? body.ids : []).map((x) => text(x, 60)).filter(Boolean))];
    if (!ids.length) throw new HttpError(400, 'Choose who to send the activation message to.');
    if (ids.length > 10) throw new HttpError(400, 'Send at most 10 per request.');
    const people = await Promise.all(ids.map((id) => db.get(`residents/${id}`)));
    const skipped = []; const ready = [];
    people.forEach((r, i) => {
      if (!r) return skipped.push({ id: ids[i], name: '', reason: 'not found' });
      try { assertAvenue(user, r.avenue); } catch { return skipped.push({ id: r.id, name: r.name, reason: 'another avenue' }); }
      if (r.active === false) return skipped.push({ id: r.id, name: r.name, reason: 'deactivated' });
      if (!r.serial) return skipped.push({ id: r.id, name: r.name, reason: 'no serial number' });
      if (!r.phone) return skipped.push({ id: r.id, name: r.name, reason: 'no phone number' });
      ready.push(r);
    });
    let sent = 0; let failed = 0; const ok = [];
    for (const r of ready) {
      const res = await sendSms(env, db, [{ phone: r.phone, name: r.name }], onboardingSms(siteOrigin(env, url), r.name, r.serial), 'activation');
      if (res.sent) { sent += 1; ok.push(r); } else { failed += 1; skipped.push({ id: r.id, name: r.name, reason: res.failed ? 'the message failed' : 'text messages are not set up' }); }
    }
    const now = new Date();
    if (ok.length) await db.commit([
      ...ok.map((r) => db.write.merge(`residents/${r.id}`, { activationSentAt: now, activationSentBy: user.name || user.email || '', activationCount: (Number(r.activationCount) || 0) + 1 })),
      db.write.set(...auditEntry(user, 'notify', 'residents', ok[0].id, `Sent the activation message to ${ok.length === 1 ? ok[0].name : `${ok.length} residents`}`)),
    ]);
    return { sent, failed, skipped };
  }, { staff: true });

  // ── The account holder's own household ─────────────────────────────────
  const myHome = async (db, user, headOnly = true) => {
    if (!isResident(user)) throw new HttpError(403, 'Residents only.');
    const [r, h] = await Promise.all([db.get(`residents/${user.uid}`), db.get(`households/${user.hh}`)]);
    if (!r?.active || !h) throw new HttpError(403, 'Your access is not active.');
    if (headOnly && r.relationship !== 'head') throw new HttpError(403, 'Only the account holder can change household details.');
    return { r, h };
  };
  const cleanFamily = (f) => ({ id: text(f.id, 30) || newId(), name: text(f.name, 100), relationship: oneOf(f.relationship, RELS.filter((x) => x !== 'head'), 'relative'), phone: kePhone(f.phone), dob: isDay(f.dob) ? f.dob : '', photo: fileUrl(f.photo), rid: text(f.rid, 40) });

  add('PATCH', '/household', async ({ db, body, user }) => {
    const { h } = await myHome(db, user);
    const changes = {};
    if (Array.isArray(body.vehicles)) changes.vehicles = cleanVehicles(body.vehicles);
    if (Array.isArray(body.emergency)) changes.emergency = cleanEmergency(body.emergency);
    if (Array.isArray(body.family)) {
      const keep = new Set(body.family.map((f) => f.id));
      changes.family = (h.family || []).filter((f) => keep.has(f.id) || f.rid); // members with their own serial are removed by the office
    }
    await db.commit([db.write.merge(`households/${h.id}`, { ...changes, updatedAt: new Date() })]);
    return { ok: true };
  }, { authed: true });

  add('POST', '/household/family', async ({ db, body, user }) => {
    const { r, h } = await myHome(db, user);
    required(body, ['name', 'relationship']);
    const m = cleanFamily(body);
    const family = [...(h.family || [])];
    const i = family.findIndex((f) => f.id === m.id);
    if (i >= 0) family[i] = { ...family[i], ...m, rid: family[i].rid }; else { if (family.length >= 20) throw new HttpError(400, 'A household can list up to 20 family members.'); family.push({ ...m, rid: '' }); }
    const writes = [db.write.merge(`households/${h.id}`, { family, updatedAt: new Date() })];
    if (body.requestAccess === true) {
      if (!m.phone) throw new HttpError(400, 'A phone number is needed for portal access.');
      writes.push(db.write.create(`applications/${newId()}`, applicationFrom(m, r, h)));
    }
    await db.commit(writes);
    return { ok: true, id: m.id };
  }, { authed: true });

  add('POST', '/household/access', async ({ db, body, user }) => {
    const { r, h } = await myHome(db, user);
    const m = (h.family || []).find((f) => f.id === body.memberId);
    if (!m) throw new HttpError(404, 'Family member not found.');
    if (m.rid) throw new HttpError(400, `${m.name} already has a serial number.`);
    if (!m.phone) throw new HttpError(400, `Add ${m.name.split(' ')[0]}'s phone number first.`);
    const open = await db.query('applications', [['household', '==', h.id], ['memberId', '==', m.id], ['status', '==', 'pending']]);
    if (open.length) throw new HttpError(409, 'Already requested. Your avenue admin will review it.');
    await db.commit([db.write.create(`applications/${newId()}`, applicationFrom(m, r, h))]);
    return { ok: true };
  }, { authed: true });
}

// ── Shared by the console, the onboarding link and application approval ──
export const cleanVehicles = (list) => (Array.isArray(list) ? list : []).slice(0, 10).map((v) => ({ plate: text(v?.plate, 12).toUpperCase(), make: text(v?.make, 40), color: text(v?.color, 20) })).filter((v) => v.plate);
export const cleanEmergency = (list) => (Array.isArray(list) ? list : []).slice(0, 5).map((v) => ({ name: text(v?.name, 80), relation: text(v?.relation, 40), phone: kePhone(v?.phone) || text(v?.phone, 20) })).filter((v) => v.name && v.phone);
export const cleanAltPhones = (list, main) => [...new Set((Array.isArray(list) ? list : []).slice(0, 4).map((p) => kePhone(p)).filter(Boolean))].filter((p) => p !== main);
/** "House 14" or, for a home without a number, the avenue. */
export const homeLabel = (h) => (h?.house ? `House ${h.house}` : `a home on ${h?.avenue || 'the estate'}`);
/** New vehicles and emergency contacts added to a household's own (no duplicates). */
export function mergeHouseholdExtras(h, body) {
  const out = {};
  const cars = cleanVehicles(body.vehicles); const sos = cleanEmergency(body.emergency);
  if (cars.length) { const have = new Set((h.vehicles || []).map((v) => v.plate)); out.vehicles = [...(h.vehicles || []), ...cars.filter((v) => !have.has(v.plate))].slice(0, 10); }
  if (sos.length) { const have = new Set((h.emergency || []).map((v) => v.phone)); out.emergency = [...(h.emergency || []), ...sos.filter((v) => !have.has(v.phone))].slice(0, 5); }
  return out;
}

/**
 * Creates a household and its account holder (who gets the serial). Used by the console's
 * "Register household" / "Add resident → new household" and by approving an onboarding form.
 * input: avenue, house (optional), plot, ownership, ownerName, moveIn, name, phone, email, idNo,
 *        altPhones[], vehicles[], emergency[], openingBalance, sendSms, terms (from an application).
 */
export async function registerHousehold({ db, env, url, user }, body, { audit = true } = {}) {
  const avenue = text(body.avenue, 10); assertAvenue(user, avenue);
  if (!(await db.get(`avenues/${avenue}`))) throw new HttpError(400, 'Unknown avenue.');
  const house = text(body.house, 12).toUpperCase(); const phone = phoneOrThrow(body.phone); const name = text(body.name, 100);
  if (!name) throw new HttpError(400, 'Enter the account holder\'s name.');
  if (house) {
    const dup = (await db.query('households', [['avenue', '==', avenue], ['house', '==', house]])).filter((h) => h.status !== 'moved_out');
    if (dup.length) throw new HttpError(409, `House ${house} is already registered on this avenue (${dup[0].headName}). Add this person to that household instead.`);
  }
  const hid = newId(); const now = new Date();
  await db.commit([db.write.create(`households/${hid}`, {
    avenue, house, plot: text(body.plot, 30), ownership: oneOf(body.ownership, ['owner', 'tenant'], 'owner'), ownerName: text(body.ownerName, 100),
    headName: name, headRid: '', headSerial: '', family: [], vehicles: cleanVehicles(body.vehicles), emergency: cleanEmergency(body.emergency),
    moveIn: isDay(body.moveIn) ? body.moveIn : localDay(), status: 'active', creditEstate: 0, creditAvenue: 0, createdAt: now,
  })]);
  const { rid, serial } = await createResident(db, { household: hid, avenue, house, name, phone, email: text(body.email, 120), idNo: text(body.idNo, 20), relationship: 'head' });
  const altPhones = cleanAltPhones(body.altPhones, phone);
  const writes = [db.write.merge(`households/${hid}`, { headRid: rid, headSerial: serial })];
  if (altPhones.length) writes.push(db.write.merge(`residents/${rid}`, { altPhones }));
  if (audit) writes.push(db.write.set(...auditEntry(user, 'create', 'households', hid, `Registered ${house ? `House ${house}` : 'a home (no house number)'} (${avenue}) for ${name}, serial ${serial}`)));
  const opening = num(body.openingBalance);
  if (opening > 0) await assertOpeningOpen(db);
  if (opening > 0) writes.push(db.write.create(`bills/${localMonth()}_${hid}_sp-opening`, { household: hid, avenue, house, period: localMonth(), type: 'special', carried: true, label: 'Opening balance (arrears)', amount: opening, paid: 0, status: 'unpaid', dueDate: localDay(), createdAt: now }));
  await db.commit(writes);
  const sms = body.sendSms !== false ? await sendSms(env, db, [{ phone, name }], serialSms(siteOrigin(env, url), name, serial), 'serial') : { sent: 0 };
  return { id: hid, rid, serial, name, phone, sms: sms.sent > 0 };
}

export const appRef = () => `APP-${crypto.getRandomValues(new Uint32Array(1))[0].toString(36).toUpperCase().slice(0, 5).padEnd(5, 'X')}`;
function applicationFrom(m, r, h) {
  return {
    ref: appRef(), name: m.name, phone: m.phone, email: '', relationship: m.relationship, avenue: h.avenue, house: h.house, household: h.id, memberId: m.id,
    holderName: r.name, holderSerial: r.serial, note: 'Requested by the account holder from their portal.', status: 'pending', source: 'household', createdAt: new Date(),
  };
}
