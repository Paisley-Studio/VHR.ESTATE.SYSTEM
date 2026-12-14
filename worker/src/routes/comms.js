// Announcements (with SMS), complaints & service requests, visitor passes and website enquiries.
import { notify, adminsOf } from '../lib/notify.js';
import { HttpError } from '../lib/http.js';
import { newId } from '../lib/firestore.js';
import { text, required, auditEntry, kePhone, isDay, localDay, oneOf, fileUrl, randomDigits } from '../lib/util.js';
import { isEstate, assertAvenue } from '../lib/auth.js';
import { sendSms } from '../lib/sms.js';
import { qrToken } from './gate.js';
import { COMPLAINT_CATS, NOTICE_CATS } from '../../../public/src/config/estate.js';

const CATS = COMPLAINT_CATS.map(([k]) => k);
const NCATS = NOTICE_CATS.map(([k]) => k);
const MAX_GUESTS = 100;
const LOCAL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const at = (local) => Date.parse(`${local}:00+03:00`); // Nairobi time
const STATUSES =['open', 'assigned', 'in_progress', 'resolved', 'closed', 'escalated'];

async function activeResident(db, user) {
  const r = await db.get(`residents/${user.uid}`);
  if (!r?.active) throw new HttpError(403, 'Your access is not active.');
  return r;
}

async function ownPass(db, user, id) {
  const v = await db.get(`visitors/${id}`);
  if (!v || v.household !== user.hh) throw new HttpError(404, 'This pass was not found.');
  return v;
}

/** Validates a pass's visitors and times (Nairobi local "YYYY-MM-DDTHH:MM"). */
function passDetails(body, editing = false) {
  const list = Array.isArray(body.guests) ? body.guests : [{ name: body.name, phone: body.phone, vehicle: body.vehicle }];
  const guests = list.slice(0, MAX_GUESTS + 1).map((g) => ({ name: text(g?.name, 100), phone: kePhone(g?.phone), idNo: text(g?.idNo, 20), vehicle: text(g?.vehicle, 12).toUpperCase() })).filter((g) => g.name);
  if (!guests.length) throw new HttpError(400, 'Add at least one visitor’s name.');
  if (guests.length > MAX_GUESTS) throw new HttpError(400, `One pass can hold up to ${MAX_GUESTS} visitors. Create another pass for the rest.`);
  const arriveAt = body.arriveAt || (isDay(body.date) ? `${body.date}T08:00` : '');
  const leaveAt = body.leaveAt || (isDay(body.date) ? `${body.date}T20:00` : '');
  if (!LOCAL.test(arriveAt) || !LOCAL.test(leaveAt)) throw new HttpError(400, 'Choose when your visitors arrive and when they leave.');
  const from = at(arriveAt); const to = at(leaveAt);
  if (Number.isNaN(from) || Number.isNaN(to)) throw new HttpError(400, 'Choose when your visitors arrive and when they leave.');
  if (to <= from) throw new HttpError(400, 'The leaving time must be after the arrival time.');
  if (to < Date.now()) throw new HttpError(400, 'The leaving time has already passed.');
  if (!editing && from < Date.now() - 2 * 3600e3) throw new HttpError(400, 'The arrival time has already passed. Choose a time from now on.');
  if (to - from > 31 * 864e5) throw new HttpError(400, 'A pass can cover at most 31 days.');
  return {
    guests, count: guests.length, name: guests.length > 1 ? `${guests[0].name} + ${guests.length - 1} more` : guests[0].name,
    phone: guests[0].phone, vehicle: guests.map((g) => g.vehicle).filter(Boolean).join(', ').slice(0, 120),
    purpose: oneOf(body.purpose, ['guest', 'delivery', 'service', 'domestic', 'event', 'other'], 'guest'), note: text(body.note, 300),
    date: arriveAt.slice(0, 10), until: leaveAt.slice(0, 10), arriveAt, leaveAt,
  };
}

export default function register(add) {
  add('POST', '/announcements', async (ctx) => {
    const { db, env, body, user } = ctx;
    required(body, ['title', 'body']);
    let scope = body.scope === 'avenue' ? 'avenue' : 'estate';
    let avenue = scope === 'avenue' ? text(body.avenue, 10) : '';
    if (user.role === 'avenue_admin') { scope = 'avenue'; avenue = user.avenue; }
    if (scope === 'avenue') assertAvenue(user, avenue);
    const doc = {
      scope, avenue, category: oneOf(body.category, NCATS, 'general'), title: text(body.title, 100), body: text(body.body, 2000),
      pinned: body.pinned === true, public: isEstate(user) && body.public === true, by: user.name, byRole: user.role, createdAt: new Date(),
    };
    const id = newId();
    let sms = 0;
    if (body.sms === true) {
      const people = (await db.query('residents', scope === 'avenue' ? [['avenue', '==', avenue], ['active', '==', true]] : [['active', '==', true]]));
      const res = await sendSms(env, db, people.map((r) => ({ phone: r.phone, name: r.name })), `VHR ${doc.category === 'security' ? 'SECURITY ALERT' : 'notice'}: ${doc.title}. ${doc.body.slice(0, 120)}${doc.body.length > 120 ? '…' : ''}`, doc.category);
      sms = res.sent + res.queued; doc.smsCount = res.sent;
    }
    await db.commit([db.write.create(`announcements/${id}`, doc), db.write.set(...auditEntry(user, 'create', 'announcements', id, `${scope === 'avenue' ? avenue : 'Estate'} notice: ${doc.title}${sms ? ` (${sms} SMS)` : ''}`))]);
    await notify(ctx, { aud: scope === 'avenue' ? [`av:${avenue}`, `staff-av:${avenue}`] : ['all'], from: user.uid, kind: 'notice', tag: `notice-${id}`, urgent: doc.category === 'security',
      title: `${doc.category === 'security' ? 'Security alert' : scope === 'avenue' ? 'Avenue notice' : 'Estate notice'}: ${doc.title}`, body: doc.body.slice(0, 160), link: '/portal/notices', staffLink: '/admin/announcements' });
    return { id, sms };
  }, { staff: true });

  // ── Complaints ──────────────────────────────────────────────────────────
  add('POST', '/complaints', async (ctx) => {
    const { db, body, user } = ctx;
    const r = await activeResident(db, user);
    required(body, ['category', 'title', 'description']);
    const id = newId();
    await db.commit([db.write.create(`complaints/${id}`, {
      household: r.household, rid: r.id, name: r.name, house: r.house, avenue: r.avenue, source: 'portal',
      category: oneOf(body.category, CATS, 'other'), priority: oneOf(body.priority, ['low', 'medium', 'high'], 'medium'),
      title: text(body.title, 100), description: text(body.description, 2000), location: text(body.location, 120), photo: fileUrl(body.photo),
      status: 'open', assignedTo: '', updates: [], createdAt: new Date(),
    })]);
    await notify(ctx, { aud: adminsOf(r.avenue), kind: 'request', title: `New request from No. ${r.house}: ${text(body.title, 80)}`, body: `${r.name} · ${oneOf(body.category, CATS, 'other').replace(/_/g, ' ')}`, link: '/admin/complaints' });
    return { id };
  }, { resident: true });

  add('PATCH', '/admin/complaints/:id', async (ctx) => {
    const { db, params, body, user } = ctx;
    const c = await db.get(`complaints/${params.id}`);
    if (!c) throw new HttpError(404, 'Complaint not found.');
    if (c.avenue) assertAvenue(user, c.avenue); else if (!isEstate(user)) throw new HttpError(403, 'Estate officials handle this one.');
    const status = oneOf(body.status, STATUSES, c.status);
    const assignedTo = body.assignedTo !== undefined ? text(body.assignedTo, 100) : c.assignedTo;
    const note = text(body.note, 1000);
    const now = new Date();
    const parts = [note, status !== c.status ? `Status: ${status.replace('_', ' ')}` : '', assignedTo !== c.assignedTo && assignedTo ? `Assigned to ${assignedTo}` : ''].filter(Boolean);
    const updates = [...(c.updates || []), ...(parts.length ? [{ at: now, by: user.name, text: parts.join(' · '), status }] : [])].slice(-50);
    const writes = [db.write.merge(`complaints/${c.id}`, { status, assignedTo, updates, updatedAt: now, ...(status === 'resolved' ? { resolvedAt: now } : {}), ...(status === 'escalated' ? { escalatedAt: now } : {}) })];
    if (body.workOrder === true) {
      writes.push(db.write.create(`work_orders/${newId()}`, { title: c.title, category: ['roads', 'streetlights', 'drainage', 'water', 'electricity'].includes(c.category) ? (c.category === 'electricity' ? 'electrical' : c.category) : 'other', avenue: c.avenue || 'all', description: `${c.description}\n\nFrom complaint by ${c.name}, House ${c.house}.`, assignedTo, priority: c.priority === 'high' ? 'high' : 'medium', status: assignedTo ? 'assigned' : 'open', opened: localDay(), complaintId: c.id, photo: c.photo || '', createdAt: now }));
    }
    writes.push(db.write.set(...auditEntry(user, 'update', 'complaints', c.id, `Complaint "${c.title}": ${parts.join(' · ') || 'no change'}`)));
    await db.commit(writes);
    if (c.rid && parts.length) await notify(ctx, { aud: [`u:${c.rid}`], kind: 'request', title: `Update on your request: ${c.title}`, body: parts.join(' · ').slice(0, 200), link: '/portal/requests' });
    return { ok: true };
  }, { staff: true });

  // ── Visitors ────────────────────────────────────────────────────────────
  // One pass covers a group of visitors (one gate code for all of them) between an arrival and a
  // leaving time (Nairobi local, "YYYY-MM-DDTHH:MM"). The host signs the pass on their phone before
  // printing it; the signature is kept on the pass so the gate sees it too.
  add('POST', '/visitors', async ({ db, body, user }) => {
    const r = await activeResident(db, user);
    const d = passDetails(body);
    const v = {
      household: r.household, avenue: r.avenue, house: r.house, rid: r.id, hostName: r.name, hostPhone: r.phone || '',
      ...d, code: randomDigits(6), qr: qrToken(), status: 'expected', createdAt: new Date(),
    };
    const id = newId();
    await db.commit([db.write.create(`visitors/${id}`, v)]);
    return { id, ...v };
  }, { resident: true });

  // The host can change a pass (visitors, times, purpose) until the visitors arrive. The gate code
  // stays the same; the pass must be signed again because what it says has changed.
  add('PATCH', '/visitors/:id', async ({ db, params, body, user }) => {
    const v = await ownPass(db, user, params.id);
    if (v.status !== 'expected') throw new HttpError(400, 'This pass can no longer be changed: the visitors have arrived or it was cancelled.');
    const d = passDetails(body, true);
    await db.commit([db.write.merge(`visitors/${params.id}`, { ...d, signature: '', signedBy: '', signedAt: null, editedAt: new Date() })]);
    return { id: params.id, ...v, ...d, signature: '', signedBy: '', signedAt: null };
  }, { resident: true });

  add('POST', '/visitors/:id/sign', async ({ db, params, body, user }) => {
    const v = await ownPass(db, user, params.id);
    const sig = typeof body.signature === 'string' ? body.signature : '';
    if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(sig) || sig.length > 120000) throw new HttpError(400, 'Sign in the box first.');
    const signedBy = text(body.signedBy, 100) || v.hostName;
    const qr = v.qr || qrToken(); // older passes get their QR token when signed (before printing)
    await db.commit([db.write.merge(`visitors/${params.id}`, { signature: sig, signedBy, signedAt: new Date(), qr })]);
    return { ok: true, signedBy, qr };
  }, { resident: true });
  add('POST', '/visitors/:id/cancel', async ({ db, params, user }) => {
    const v = await ownPass(db, user, params.id);
    if (v.status !== 'expected') throw new HttpError(400, 'Only a pass whose visitors have not arrived can be cancelled.');
    await db.commit([db.write.merge(`visitors/${params.id}`, { status: 'cancelled', cancelledAt: new Date() })]);
    return { ok: true };
  }, { resident: true });

  // ── Website enquiries (land in Complaints & requests for the estate office) ──
  add('POST', '/enquiries', async ({ db, body }) => {
    if (body.website) return { ok: true };
    required(body, ['name', 'phone', 'message']);
    await db.commit([db.write.create(`complaints/${newId()}`, {
      household: '', rid: '', name: text(body.name, 100), house: '-', avenue: '', source: 'website', phone: kePhone(body.phone) || text(body.phone, 20), email: text(body.email, 120),
      category: body.topic === 'security' ? 'security' : 'other', priority: body.topic === 'security' ? 'high' : 'low',
      title: `Website: ${oneOf(body.topic, ['enquiry', 'housing', 'supplier', 'nomination', 'security', 'other'], 'enquiry')} from ${text(body.name, 60)}`, description: `${text(body.message, 2000)}\n\nPhone: ${text(body.phone, 20)}${body.email ? ` · Email: ${text(body.email, 120)}` : ''}`,
      location: '', photo: '', status: 'open', assignedTo: '', updates: [], createdAt: new Date(),
    })]);
    return { ok: true };
  }, { public: true });
}
