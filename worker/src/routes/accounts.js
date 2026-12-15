// Team accounts (estate administrators, officials, avenue admins), avenues, and everyone's own
// public profile (photo / about / show phone).
import { HttpError } from '../lib/http.js';
import { text, required, isEmail, auditEntry, passwordProblem, kePhone, fileUrl } from '../lib/util.js';
import { isResident, assertAvenue } from '../lib/auth.js';
import { groupChat } from './setup.js';

const ROLES = ['admin', 'staff', 'avenue_admin'];

export default function register(add) {
  add('POST', '/admin/team', async ({ db, idp, body, user }) => {
    required(body, ['name', 'email', 'password', 'role']);
    if (!isEmail(body.email)) throw new HttpError(400, 'Enter a valid email address.');
    if (passwordProblem(body.password)) throw new HttpError(400, passwordProblem(body.password));
    const role = ROLES.includes(body.role) ? body.role : 'staff';
    const avenue = role === 'avenue_admin' ? text(body.avenue, 10) : '';
    if (role === 'avenue_admin' && !(await db.get(`avenues/${avenue}`))) throw new HttpError(400, 'Choose the avenue this admin looks after.');
    const name = text(body.name, 100); const email = text(body.email, 120).toLowerCase(); const title = text(body.title, 80) || (role === 'avenue_admin' ? 'Avenue admin' : '');
    const uid = await idp.createUser({ email, password: body.password, displayName: name });
    await idp.updateUser(uid, { claims: { role, ...(avenue ? { avenue } : {}) } });
    const now = new Date();
    await db.commit([
      db.write.set(`team/${uid}`, { uid, name, email, role, avenue, title, phone: kePhone(body.phone), active: true, createdAt: now }),
      db.write.set(`profiles/${uid}`, { name, photo: '', role, official: true, title, avenue, active: true, createdAt: now }),
      db.write.set(...auditEntry(user, 'create', 'team', uid, `Created ${role.replace('_', ' ')} account for ${name}${avenue ? ` (${avenue})` : ''}`)),
    ]);
    return { uid };
  }, { admin: true });

  add('PATCH', '/admin/team/:uid', async ({ db, idp, body, user, params }) => {
    const m = await db.get(`team/${params.uid}`);
    if (!m) throw new HttpError(404, 'Team member not found.');
    if (params.uid === user.uid && (body.active === false || (body.role && body.role !== 'admin'))) throw new HttpError(400, 'You cannot deactivate or demote your own account.');
    const changes = {}; const prof = {};
    if (ROLES.includes(body.role)) changes.role = body.role;
    const role = changes.role || m.role;
    if (body.avenue !== undefined || changes.role) changes.avenue = role === 'avenue_admin' ? text(body.avenue ?? m.avenue, 10) : '';
    if (role === 'avenue_admin' && !changes.avenue && !m.avenue) throw new HttpError(400, 'Choose the avenue.');
    if (typeof body.active === 'boolean') changes.active = body.active;
    if (body.title !== undefined) changes.title = text(body.title, 80);
    if (body.phone !== undefined) { changes.phone = kePhone(body.phone); if (m.mfa && changes.phone) changes.mfa = { ...m.mfa, phone: changes.phone, changedAt: new Date() }; }
    const authChanges = {};
    if (body.password !== undefined) {
      if (passwordProblem(body.password)) throw new HttpError(400, passwordProblem(body.password));
      authChanges.password = body.password; authChanges.revoke = true; changes.passwordResetAt = new Date();
    }
    if (changes.role || changes.avenue !== undefined) { authChanges.claims = { role, ...(role === 'avenue_admin' ? { avenue: changes.avenue ?? m.avenue } : {}) }; authChanges.revoke = true; }
    if (changes.active !== undefined) { authChanges.disabled = !changes.active; if (!changes.active) authChanges.revoke = true; prof.active = changes.active; }
    ['role', 'avenue', 'title'].forEach((k) => { if (changes[k] !== undefined) prof[k] = changes[k]; });
    if (Object.keys(authChanges).length) await idp.updateUser(params.uid, authChanges);
    await db.commit([
      db.write.patch(`team/${params.uid}`, { ...changes, updatedAt: new Date() }),
      ...(Object.keys(prof).length ? [db.write.merge(`profiles/${params.uid}`, prof)] : []),
      db.write.set(...auditEntry(user, 'update', 'team', params.uid, `Updated ${m.name}: ${Object.keys(changes).map((k) => (k === 'passwordResetAt' ? 'password reset' : k)).join(', ') || 'no changes'}`)),
    ]);
    return { ok: true };
  }, { admin: true });

  add('POST', '/admin/avenues', async ({ db, body, user }) => {
    required(body, ['name', 'number']);
    const number = Math.round(Number(body.number));
    if (!(number >= 1 && number <= 99)) throw new HttpError(400, 'Avenue number must be 1–99.');
    const id = `av${String(number).padStart(2, '0')}`;
    if (await db.get(`avenues/${id}`)) throw new HttpError(409, `Avenue ${number} already exists.`);
    const now = new Date();
    const a = { id, number, name: text(body.name, 60), short: text(body.name, 60).replace(/\s*Avenue$/i, ''), color: /^#[0-9a-f]{6}$/i.test(body.color) ? body.color : '#3E8FB0', description: text(body.description, 300), active: body.active !== false, createdAt: now };
    await db.commit([db.write.create(`avenues/${id}`, a), db.write.set(`chats/group_${id}`, groupChat(a, now)), db.write.set(...auditEntry(user, 'create', 'avenues', id, `Added ${a.name}`))]);
    return { id };
  }, { admin: true });

  // The avenue's own levy, where residents send it, and payment notes shown to the avenue's residents
  // (avenue admin for their avenue, or the estate team).
  add('POST', '/admin/avenues/:id/payto', async ({ db, params, body, user }) => {
    const id = text(params.id, 10); assertAvenue(user, id);
    if (!(await db.get(`avenues/${id}`))) throw new HttpError(404, 'Avenue not found.');
    const payTo = { method: ['till', 'paybill', 'phone'].includes(body.method) ? body.method : 'phone', number: text(body.number, 20), account: text(body.account, 30), name: text(body.name, 60) };
    const levy = body.levy === undefined || body.levy === '' ? undefined : Math.round(Number(body.levy));
    if (levy !== undefined && !(levy >= 0 && levy <= 100000)) throw new HttpError(400, 'The avenue levy must be between KES 0 and 100,000 a month.');
    if (!payTo.number && levy) throw new HttpError(400, 'Enter the till, paybill or phone number residents pay the avenue levy to.');
    const changes = { payTo, updatedAt: new Date() };
    if (levy !== undefined) changes.levy = levy;
    if (body.payInfo !== undefined) changes.payInfo = text(body.payInfo, 600);
    await db.commit([db.write.merge(`avenues/${id}`, changes), db.write.set(...auditEntry(user, 'update', 'avenues', id, `Avenue levy and payment details set: ${levy !== undefined ? `KES ${levy}/month, ` : ''}${payTo.method} ${payTo.number}`))]);
    return { ok: true, payTo, levy: changes.levy };
  }, { staff: true });

  // Avenue levy switch (estate team): set the monthly amount, or turn it off and on again. Off keeps the
  // last amount in levyWas so switching it back on restores it. Only future billing is affected: bills
  // already raised stay until they are changed under Billing → Change amounts.
  add('POST', '/admin/avenues/:id/levy', async ({ db, params, body, user }) => {
    const id = text(params.id, 10);
    const a = await db.get(`avenues/${id}`);
    if (!a) throw new HttpError(404, 'Avenue not found.');
    const now = new Date(); const cur = Number(a.levy) || 0;
    let changes; let note;
    if (body.enabled === false) {
      if (!cur) throw new HttpError(409, `${a.name} has no levy switched on.`);
      changes = { levy: 0, levyWas: cur, levyOffBy: user.name, levyOffAt: now };
      note = `Switched OFF the ${a.name} levy (was KES ${cur}/month)`;
    } else {
      const amount = body.amount === undefined || body.amount === '' ? Number(a.levyWas) || 0 : Math.round(Number(body.amount));
      if (!(amount >= 1 && amount <= 100000)) throw new HttpError(400, 'Enter the monthly avenue levy: KES 1 to 100,000.');
      changes = { levy: amount, levyWas: null, levyOnBy: user.name, levyOnAt: now };
      if (body.label !== undefined) changes.levyLabel = text(body.label, 60);
      note = cur ? `Changed the ${a.name} levy: KES ${cur} → ${amount}/month` : `Switched ON the ${a.name} levy at KES ${amount}/month`;
    }
    await db.commit([db.write.merge(`avenues/${id}`, { ...changes, updatedAt: now }), db.write.set(...auditEntry(user, 'update', 'avenues', id, note))]);
    return { ok: true, levy: changes.levy };
  }, { estate: true });

  // Site security switches (administrators only), stored in settings/security. The setup page locks
  // itself after the first administrator is created; this lets an administrator see and control that.
  add('POST', '/admin/security', async ({ db, body, user }) => {
    // Switches: setupDisabled (the /setup page) and openingLocked (opening balances read-only, see opening.js).
    const cur = await db.get('settings/security').catch(() => null);
    const current = { setupDisabled: cur?.setupDisabled === true, openingLocked: cur?.openingLocked === true };
    const next = {
      setupDisabled: typeof body.setupDisabled === 'boolean' ? body.setupDisabled : current.setupDisabled,
      openingLocked: typeof body.openingLocked === 'boolean' ? body.openingLocked : current.openingLocked,
    };
    const notes = [
      next.setupDisabled !== current.setupDisabled && `Setup page ${next.setupDisabled ? 'disabled' : 'ENABLED'}`,
      next.openingLocked !== current.openingLocked && (next.openingLocked ? 'Opening balances LOCKED (read-only)' : 'Opening balances UNLOCKED for editing'),
    ].filter(Boolean);
    if (!notes.length) return { ok: true, ...next };
    const now = new Date();
    const lockInfo = next.openingLocked !== current.openingLocked ? { openingLockedBy: user.name, openingLockedAt: now } : {};
    await db.commit([
      db.write.merge('settings/security', { ...next, ...lockInfo, updatedAt: now, updatedBy: user.name }),
      ...notes.map((n) => db.write.set(...auditEntry(user, 'update', 'settings', 'security', n))),
    ]);
    return { ok: true, ...next };
  }, { admin: true });

  // Everyone's own public profile: photo (uploaded through /api/files), about, phone visibility.
  add('POST', '/me/profile', async ({ db, body, user }) => {
    const changes = {};
    if (body.photo !== undefined) { const u = fileUrl(body.photo); if (body.photo && !u) throw new HttpError(400, 'Upload the photo first.'); changes.photo = u; }
    if (body.about !== undefined) changes.about = text(body.about, 140);
    const writes = [];
    if (isResident(user)) {
      const r = await db.get(`residents/${user.uid}`);
      if (!r?.active) throw new HttpError(403, 'Your access is not active.');
      if (typeof body.showPhone === 'boolean') changes.phonePublic = body.showPhone ? r.phone : '';
      if (changes.photo !== undefined) writes.push(db.write.merge(`residents/${user.uid}`, { photo: changes.photo }));
      // Keep the household's family list in step so the photo shows there too.
      if (changes.photo !== undefined) {
        const h = await db.get(`households/${r.household}`);
        if (h?.family?.some((f) => f.rid === user.uid)) writes.push(db.write.merge(`households/${r.household}`, { family: h.family.map((f) => (f.rid === user.uid ? { ...f, photo: changes.photo } : f)) }));
      }
    }
    if (!Object.keys(changes).length) return { ok: true };
    writes.push(db.write.merge(`profiles/${user.uid}`, { ...changes, updatedAt: new Date() }));
    await db.commit(writes);
    return { ok: true };
  }, { authed: true });
}
