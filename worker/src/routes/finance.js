// Money: monthly billing, special contributions, reminders, residents paying (M-Pesa STK push or
// paybill + code), Safaricom's callbacks, and the office confirming / rejecting / recording payments.
import { notify, adminsOf } from '../lib/notify.js';
import { HttpError } from '../lib/http.js';
import { newId } from '../lib/firestore.js';
import { text, required, auditEntry, kePhone, phoneOrThrow, isMonth, isDay, localMonth, localDay, num, money, groupBy, fileUrl, siteOrigin } from '../lib/util.js';
import { isEstate, canAvenue, assertAvenue } from '../lib/auth.js';
import { settle, scopeOf } from '../lib/ledger.js';
import { readMpesaSms } from '../../../public/src/core/mpesa-sms.js';
import { stkPush, mpesaReady } from '../lib/mpesa.js';
import { sendSms } from '../lib/sms.js';
import { release } from './recon.js';

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);
const chunks = (list, n = 400) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));
const occupied = (h) => !['moved_out', 'vacant'].includes(h.status);
const remaining = (b) => Math.max(0, (b.amount || 0) - (b.paid || 0));

async function levies(db) {
  const s = await db.get('settings/estate');
  return { estate: Number(s?.levies?.estate ?? 1000), dueDay: Number(s?.levies?.dueDay ?? 10) };
}

/** Pending payments for the chosen bills, one per account (estate / avenue). */
async function pendingFor(db, user, billIds, { amount, method, ref = '', phone = '', extra = {}, only = '' }) {
  const r = await db.get(`residents/${user.uid}`);
  if (!r?.active) throw new HttpError(403, 'Your access is not active.');
  // A switched-off avenue levy (levy 0) is treated as removed: its bills cannot be paid from the portal.
  const av = await db.get(`avenues/${r.avenue}`);
  const avenueOn = Number(av?.levy) > 0;
  const bills = (await Promise.all([...new Set(billIds)].slice(0, 36).map((id) => db.get(`bills/${text(id, 80)}`)))).filter((b) => b && b.household === user.hh && b.status !== 'paid' && (!only || scopeOf(b.type) === only) && (avenueOn || scopeOf(b.type) !== 'avenue'));
  if (!bills.length && only === 'avenue' && !avenueOn) throw new HttpError(400, 'Your avenue levy is switched off, so there is nothing to pay towards it.');
  if (!bills.length) throw new HttpError(400, only === 'avenue' ? 'Choose at least one unpaid avenue-levy bill. The estate levy is paid to the estate bank account and matched from the bank statement.' : 'Choose at least one unpaid bill.');
  const by = groupBy(bills, (b) => scopeOf(b.type));
  const total = bills.reduce((s, b) => s + remaining(b), 0);
  const paying = amount ? Math.min(amount, total * 3) : total;
  const group = newId(); const now = new Date(); const out = {}; const writes = [];
  let left = paying;
  for (const s of ['avenue', 'estate']) {
    if (!by[s]) continue;
    const due = by[s].reduce((x, b) => x + remaining(b), 0);
    const amt = s === 'estate' ? left : Math.min(left, Math.round((paying * due) / total));
    left -= amt;
    const id = newId(); out[s] = id;
    writes.push(db.write.create(`payments/${id}`, {
      household: user.hh, avenue: r.avenue, house: r.house, rid: r.id, payerName: r.name, serial: r.serial, phone: phone || r.phone,
      scope: s, amount: Math.round(amt * 100) / 100, billIds: by[s].map((b) => b.id), method, ref, group, status: 'pending', createdAt: now, ...extra,
      allocations: by[s].map((b) => ({ billId: b.id, type: b.type, label: b.label || '', period: b.period, amount: remaining(b) })),
    }));
  }
  await db.commit(writes);
  return { group, ids: out, total: paying, resident: r, bills };
}

export default function register(add) {
  // ── Billing ─────────────────────────────────────────────────────────────
  add('POST', '/admin/billing/run', async ({ db, body, user }) => {
    const period = isMonth(body.period) ? body.period : localMonth();
    const L = await levies(db);
    const [homes, existing, avenues] = await Promise.all([db.query('households', []), db.query('bills', [['period', '==', period]]), db.query('avenues', [])]);
    const have = new Set(existing.map((b) => b.id));
    // Each avenue sets its own levy (0 or unset = the avenue does not bill one).
    const avLevy = Object.fromEntries(avenues.map((a) => [a.id, { amount: Number(a.levy) || 0, label: a.levyLabel || `${a.name} levy` }]));
    const due = `${period}-${String(Math.min(28, L.dueDay)).padStart(2, '0')}`;
    const now = new Date(); const writes = []; let created = 0; let households = 0; let skipped = 0;
    for (const h of homes.filter(occupied)) {
      let ce = h.creditEstate || 0; let ca = h.creditAvenue || 0; let any = false;
      const av = avLevy[h.avenue] || { amount: 0, label: 'Avenue levy' };
      for (const [type, amount, label] of [['estate', h.noEstateLevy ? 0 : L.estate, 'Estate levy'], ['avenue', h.noAvenueLevy ? 0 : av.amount, av.label]]) {
        const id = `${period}_${h.id}_${type}`;
        if (have.has(id) || !amount) continue;
        let paid = 0;
        if (type === 'estate' && ce > 0) { paid = Math.min(ce, amount); ce -= paid; }
        if (type === 'avenue' && ca > 0) { paid = Math.min(ca, amount); ca -= paid; }
        writes.push(db.write.create(`bills/${id}`, { household: h.id, avenue: h.avenue, house: h.house, period, type, label, amount, paid, status: paid >= amount ? 'paid' : paid ? 'partial' : 'unpaid', dueDate: due, createdAt: now }));
        created++; any = true;
      }
      if (any) households++; else skipped++;
      if (ce !== (h.creditEstate || 0) || ca !== (h.creditAvenue || 0)) writes.push(db.write.merge(`households/${h.id}`, { creditEstate: ce, creditAvenue: ca }));
    }
    for (const c of chunks(writes)) await db.commit(c);
    await db.commit([db.write.set(...auditEntry(user, 'billing', 'bills', period, `Billed ${period}: ${created} bills for ${households} households`))]);
    return { created, households, skipped };
  }, { estate: true });

  add('POST', '/admin/billing/special', async ({ db, env, body, user }) => {
    required(body, ['label', 'amount', 'dueDate']);
    const label = text(body.label, 80); const amount = num(body.amount, { min: 1 });
    const period = isMonth(body.period) ? body.period : localMonth();
    const avenue = body.avenue && body.avenue !== 'all' ? text(body.avenue, 10) : '';
    if (!isDay(body.dueDate)) throw new HttpError(400, 'Choose the due date.');
    const homes = (await db.query('households', avenue ? [['avenue', '==', avenue]] : [])).filter(occupied);
    const now = new Date(); const sid = slug(label);
    const writes = homes.map((h) => db.write.set(`bills/${period}_${h.id}_sp-${sid}`, { household: h.id, avenue: h.avenue, house: h.house, period, type: 'special', label, amount, paid: 0, status: 'unpaid', dueDate: body.dueDate, createdAt: now }));
    for (const c of chunks(writes)) await db.commit(c);
    let sms = 0;
    if (body.notify) {
      await db.commit([db.write.set(`announcements/${newId()}`, { scope: avenue ? 'avenue' : 'estate', avenue, category: 'payment', title: `Special contribution: ${label}`, body: `Each household contributes ${money(amount)} towards ${label}, due by ${body.dueDate}. Pay from your portal by M-Pesa.`, pinned: true, public: false, by: user.name, createdAt: now })]);
      const heads = (await db.query('residents', [['relationship', '==', 'head'], ['active', '==', true]])).filter((r) => !avenue || r.avenue === avenue);
      sms = (await sendSms(env, db, heads.map((r) => ({ phone: r.phone, name: r.name })), `Vigilance Homes: special contribution "${label}" of ${money(amount)} per household, due ${body.dueDate}. Pay in your portal.`, 'levy')).sent;
    }
    await db.commit([db.write.set(...auditEntry(user, 'billing', 'bills', sid, `Special contribution "${label}" ${money(amount)} × ${homes.length} households`))]);
    return { created: homes.length, sms };
  }, { estate: true });

  add('POST', '/admin/billing/remind', async ({ db, env, url, body, user }) => {
    let avenue = body.avenue && body.avenue !== 'all' ? text(body.avenue, 10) : '';
    if (user.role === 'avenue_admin') avenue = user.avenue;
    const only = text(body.household, 40);
    // Avenue levies that are switched off are left out of the amount residents are reminded about.
    const levyOff = new Set((await db.query('avenues', [])).filter((a) => !(Number(a.levy) > 0)).map((a) => a.id));
    const open = (await db.query('bills', only ? [['household', '==', only]] : [['status', 'in', ['unpaid', 'partial']]])).filter((b) => b.status !== 'paid' && (!avenue || b.avenue === avenue) && !(scopeOf(b.type) === 'avenue' && levyOff.has(b.avenue)));
    if (only && open[0]) assertAvenue(user, open[0].avenue);
    const owed = Object.entries(groupBy(open, (b) => b.household)).map(([hh, l]) => ({ hh, amount: l.reduce((s, b) => s + remaining(b), 0) })).filter((x) => x.amount >= num(body.minBalance || 1, { min: 1 }));
    if (!owed.length) return { sent: 0, queued: 0 };
    const heads = await db.query('residents', [['relationship', '==', 'head'], ['active', '==', true]]);
    const headOf = Object.fromEntries(heads.map((r) => [r.household, r]));
    let sent = 0; let queued = 0;
    for (const group of chunks(owed, 10)) {
      const res = await Promise.all(group.map((o) => { const r = headOf[o.hh]; return r ? sendSms(env, db, [{ phone: r.phone, name: r.name }], `Vigilance Homes: hello ${r.name.split(' ')[0]}, your levy balance is ${money(o.amount)}. Pay in seconds at ${siteOrigin(env, url)}/portal/payments (paybill account: ${r.serial}). ${text(body.message, 120)}`.trim(), 'reminder') : { sent: 0, queued: 0 }; }));
      res.forEach((x) => { sent += x.sent; queued += x.queued; });
    }
    await db.commit([db.write.set(...auditEntry(user, 'update', 'bills', only || avenue || 'estate', `Sent ${owed.length} payment reminder(s)`))]);
    return { sent, queued };
  }, { staff: true });

  // ── Residents paying ────────────────────────────────────────────────────
  // Residents send proof of an M-Pesa payment: the confirmation SMS (pasted) and/or the code, with an
  // optional screenshot. The server reads the SMS itself. While M-Pesa integration is OFF (manual mode)
  // this is for the avenue levy only: estate money arrives at the bank and is matched from the statement.
  add('POST', '/pay/code', async (ctx) => {
    const { db, body, user } = ctx;
    const sms = text(body.sms, 600);
    const read = readMpesaSms(sms);
    const ref = (text(body.ref, 12).toUpperCase().replace(/[^A-Z0-9]/g, '') || read.code);
    if (!/^[A-Z0-9]{8,12}$/.test(ref)) throw new HttpError(400, 'Paste the M-Pesa confirmation message, or type the M-Pesa code from it.');
    const dup = (await db.query('payments', [['ref', '==', ref]])).filter((p) => !['rejected', 'void'].includes(p.status));
    if (dup.length) throw new HttpError(409, 'This M-Pesa code has already been submitted.');
    const amount = num(body.amount || read.amount, { min: 1 });
    const manual = (await db.get('settings/estate'))?.mpesa?.stk !== true;
    const proof = { sms, url: fileUrl(body.proof), read: sms ? read : null };
    const { group } = await pendingFor(db, user, Array.isArray(body.billIds) ? body.billIds : [], { amount, method: 'mpesa_code', ref, extra: { proof }, only: manual ? 'avenue' : '' });
    await notify(ctx, { aud: manual ? [`staff-av:${user.avenue}`] : adminsOf(user.avenue), kind: 'payment', title: 'M-Pesa payment to confirm', body: `${user.name || 'A resident'} sent ${ref}${amount ? ` · KSh ${amount.toLocaleString('en-KE')}` : ''}`, link: '/admin/payments' });
    return { group };
  }, { resident: true });

  add('POST', '/pay/stk', async ({ db, env, url, body, user }) => {
    const s = await db.get('settings/estate');
    if (s?.mpesa?.stk !== true) throw new HttpError(503, 'M-Pesa payments are manual for now. Pay as usual, then submit your M-Pesa message or code here.');
    if (!mpesaReady(env)) throw new HttpError(503, 'The M-Pesa prompt is being set up. For now, pay to the paybill and submit your M-Pesa message or code here.');
    const phone = phoneOrThrow(body.phone, 'M-Pesa number');
    const p = await pendingFor(db, user, Array.isArray(body.billIds) ? body.billIds : [], { method: 'mpesa_stk', phone });
    try {
      const { checkoutId } = await stkPush(env, { phone, amount: p.total, account: p.resident.serial.replace(/-/g, ''), description: 'VHR levies', origin: url.origin });
      await db.commit(Object.values(p.ids).map((id) => db.write.merge(`payments/${id}`, { checkoutId })));
    } catch (e) {
      await db.commit(Object.values(p.ids).map((id) => db.write.merge(`payments/${id}`, { status: 'failed', failReason: e.message }))).catch(() => {});
      throw e;
    }
    return { group: p.group };
  }, { resident: true });

  // Safaricom → us: the STK result. The secret in the path proves it came from our own request.
  add('POST', '/mpesa/callback/:secret', async ({ db, env, params, body }) => {
    if (!env.MPESA_CALLBACK_SECRET || params.secret !== env.MPESA_CALLBACK_SECRET) throw new HttpError(404, 'Not found.');
    const cb = body?.Body?.stkCallback;
    if (!cb?.CheckoutRequestID) return { ResultCode: 0, ResultDesc: 'Ignored' };
    const pays = (await db.query('payments', [['checkoutId', '==', cb.CheckoutRequestID]])).filter((p) => p.status === 'pending');
    if (!pays.length) return { ResultCode: 0, ResultDesc: 'Already handled' };
    if (Number(cb.ResultCode) !== 0) {
      await db.commit(pays.map((p) => db.write.merge(`payments/${p.id}`, { status: 'failed', failReason: cb.ResultDesc || 'Cancelled', updatedAt: new Date() })));
      return { ResultCode: 0, ResultDesc: 'Recorded' };
    }
    const item = (n) => cb.CallbackMetadata?.Item?.find((i) => i.Name === n)?.Value;
    const first = pays[0];
    await settle(db, {
      hh: first.household, amount: Number(item('Amount')) || pays.reduce((s, p) => s + p.amount, 0), billIds: pays.flatMap((p) => p.billIds || []),
      pending: Object.fromEntries(pays.map((p) => [p.scope, p.id])), by: 'M-Pesa (automatic)',
      meta: { method: 'mpesa_stk', ref: String(item('MpesaReceiptNumber') || ''), phone: kePhone(String(item('PhoneNumber') || '')) || first.phone, rid: first.rid, payerName: first.payerName, serial: first.serial, group: first.group },
    });
    return { ResultCode: 0, ResultDesc: 'Accepted' };
  }, { public: true });

  // Safaricom → us: a payment made straight to the paybill with the serial as the account number (C2B).
  add('POST', '/mpesa/c2b/:secret', async ({ db, env, params, body }) => {
    if (!env.MPESA_CALLBACK_SECRET || params.secret !== env.MPESA_CALLBACK_SECRET) throw new HttpError(404, 'Not found.');
    const ref = text(body.TransID, 20); const amount = Number(body.TransAmount) || 0;
    if (!ref || !amount) return { ResultCode: 0, ResultDesc: 'Ignored' };
    if ((await db.query('payments', [['ref', '==', ref]])).some((p) => p.status === 'confirmed')) return { ResultCode: 0, ResultDesc: 'Duplicate' };
    const acct = text(body.BillRefNumber, 20).toUpperCase().replace(/[^A-Z0-9]/g, '');
    const serial = /^VHR\d{4}[A-Z]{1,3}\d?$/.test(acct) ? `VHR-${acct.slice(3, 5)}-${acct.slice(5)}` : acct;
    const idx = await db.get(`serials/${serial}`);
    const r = idx ? await db.get(`residents/${idx.rid}`) : null;
    if (!r) {
      await db.commit([db.write.set(`payments/${newId()}`, { household: '', avenue: '', house: '?', payerName: `${text(body.FirstName, 40)} (unmatched account "${acct}")`, scope: 'estate', amount, method: 'mpesa_code', ref, phone: text(body.MSISDN, 20), status: 'pending', note: 'Paybill payment with an unknown account number: match it by hand.', createdAt: new Date() })]);
      return { ResultCode: 0, ResultDesc: 'Accepted' };
    }
    await settle(db, { hh: r.household, amount, by: 'M-Pesa paybill (automatic)', meta: { method: 'mpesa_code', ref, phone: r.phone, rid: r.id, payerName: r.name, serial: r.serial } });
    return { ResultCode: 0, ResultDesc: 'Accepted' };
  }, { public: true });

  // ── The office ──────────────────────────────────────────────────────────
  const canConfirm = (user, p) => (p.scope === 'avenue' ? canAvenue(user, p.avenue) : isEstate(user));

  add('POST', '/admin/payments/:id/confirm', async (ctx) => {
    const { db, params, body, user } = ctx;
    const p = await db.get(`payments/${params.id}`);
    if (!p) throw new HttpError(404, 'Payment not found.');
    if (p.status !== 'pending') throw new HttpError(409, 'This payment has already been handled.');
    if (!p.household) throw new HttpError(400, 'This paybill payment has no household yet. Record it against the right household instead.');
    if (!canConfirm(user, p)) throw new HttpError(403, p.scope === 'avenue' ? 'Only this avenue\'s admin can confirm avenue-levy payments.' : 'Estate-levy payments are confirmed by the estate team.');
    const amount = num(body.amount ?? p.amount, { min: 1 });
    const [res] = await settle(db, { hh: p.household, amount, scope: p.scope, billIds: p.billIds || [], pending: { [p.scope]: p.id }, by: user.name, meta: { method: p.method, ref: p.ref || '', rid: p.rid || '', payerName: p.payerName, serial: p.serial || '', phone: p.phone || '' } });
    await db.commit([db.write.set(...auditEntry(user, 'confirm', 'payments', p.id, `Confirmed ${money(amount)} from ${p.payerName} (${p.ref || p.method}), receipt ${res?.receiptNo}`)),
      ...(p.recon?.line ? [db.write.merge(`bank_txns/${p.recon.line}`, { status: 'allocated', paymentId: res?.id || p.id, receiptNo: res?.receiptNo || '', allocatedBy: user.name, allocatedAt: new Date() })] : [])]);
    await notify(ctx, { aud: [`hh:${p.household}`], kind: 'payment', title: 'Payment confirmed', body: `${money(amount)} received (${p.ref || p.method}). Receipt ${res?.receiptNo || ''}.`, link: '/portal/payments' });
    return { receiptNo: res?.receiptNo };
  }, { staff: true });

  add('POST', '/admin/payments/:id/reject', async (ctx) => {
    const { db, params, body, user } = ctx;
    const p = await db.get(`payments/${params.id}`);
    if (!p) throw new HttpError(404, 'Payment not found.');
    if (p.status !== 'pending') throw new HttpError(409, 'This payment has already been handled.');
    if (!canConfirm(user, p)) throw new HttpError(403, 'You cannot handle this payment.');
    const reason = text(body.reason, 200);
    await release(db, p);
    await db.commit([db.write.merge(`payments/${p.id}`, { status: 'rejected', failReason: reason, rejectedBy: user.name, updatedAt: new Date() }), db.write.set(...auditEntry(user, 'update', 'payments', p.id, `Rejected ${money(p.amount)} from ${p.payerName}: ${reason}`))]);
    if (p.household) await notify(ctx, { aud: [`hh:${p.household}`], kind: 'payment', title: 'Payment not confirmed', body: `${money(p.amount)} (${p.ref || p.method})${reason ? `: ${reason}` : ''}`, link: '/portal/payments' });
    return { ok: true };
  }, { staff: true });

  add('POST', '/admin/payments', async (ctx) => {
    const { db, body, user } = ctx;
    required(body, ['household', 'amount']);
    const h = await db.get(`households/${text(body.household, 40)}`);
    if (!h) throw new HttpError(404, 'Household not found.');
    const scope = user.role === 'avenue_admin' ? 'avenue' : body.scope === 'avenue' ? 'avenue' : 'estate';
    if (!canConfirm(user, { scope, avenue: h.avenue })) throw new HttpError(403, 'You cannot record payments for this account.');
    const head = h.headRid ? await db.get(`residents/${h.headRid}`) : null;
    const amount = num(body.amount, { min: 1 });
    const [res] = await settle(db, { hh: h.id, amount, scope, by: user.name, meta: { method: ['cash', 'bank', 'cheque', 'mpesa_code'].includes(body.method) ? body.method : 'cash', ref: text(body.ref, 30), note: text(body.note, 200), receivedOn: isDay(body.date) ? body.date : localDay(), rid: head?.id || '', payerName: head?.name || h.headName, serial: h.headSerial || '' } });
    await db.commit([db.write.set(...auditEntry(user, 'confirm', 'payments', res?.id || '', `Recorded ${money(amount)} ${body.method} from House ${h.house} (${scope}), receipt ${res?.receiptNo}`))]);
    await notify(ctx, { aud: [`hh:${h.id}`], kind: 'payment', title: 'Payment received', body: `${money(amount)} recorded to your ${scope === 'avenue' ? 'avenue' : 'estate'} account. Receipt ${res?.receiptNo || ''}.`, link: res?.id ? `/portal/receipts/${res.id}` : '/portal/payments' });
    return { receiptNo: res?.receiptNo, id: res?.id };
  }, { staff: true });
}
