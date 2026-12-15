// Payments sent for review, and reconciling them against the bank statement.
//
//  1. A resident taps Pay, chooses the levy, enters the amount and the payment code (M-Pesa or bank
//     reference) and may attach screenshots. Several payments can go in one submission. Each becomes a
//     pending payment for Finance (the Treasurer's office) or the estate administrator to review.
//  2. Finance uploads the bank statement (routes/bank.js). Every payment code in the statement's
//     narrations is read, and each pending payment is checked against it:
//        match      the code is on the statement with the same amount: ready to approve
//        amount     the code is there but the amount differs
//        missing    the code is not on any statement uploaded so far
//        duplicate  the code was already used by another payment
//     A statement line claimed by a payment is held for it, so the same money is never counted twice.
//  3. Finance approves every match in one go (each gets its receipt on the resident's portal), then
//     works through the discrepancies: correct the amount or code, approve, or reject with a reason.
//
//   POST /pay/submit                       resident: one or more payments for review
//   POST /admin/recon/rescan               check every pending payment against the statements again
//   POST /admin/recon/approve              approve payments (all matches, or chosen ones)
//   POST /admin/payments/:id/correct       fix a submission's amount / code / levy, then re-check it
import { HttpError } from '../lib/http.js';
import { newId } from '../lib/firestore.js';
import { text, num, auditEntry, money, fileUrl, localDay } from '../lib/util.js';
import { canAvenue, isEstate } from '../lib/auth.js';
import { settle, scopeOf } from '../lib/ledger.js';
import { notify } from '../lib/notify.js';
import { holdsPermission } from '../../../public/src/config/offices.js';
import { loadLeadership } from './offices.js';

const round = (n) => Math.round((Number(n) || 0) * 100) / 100;
const remaining = (b) => Math.max(0, round((b.amount || 0) - (b.paid || 0)));
export const cleanCode = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);
const TOLERANCE = 1; // shillings

/** Payment codes in a bank narration: 8–12 letters and digits mixed (M-Pesa codes, bank references). */
export function codesIn(...parts) {
  const s = parts.join(' ').toUpperCase();
  const found = new Set();
  for (const m of s.matchAll(/\b[A-Z0-9]{8,14}\b/g)) {
    const w = m[0];
    if (/[A-Z]/.test(w) && /\d/.test(w) && !/^VHR/.test(w) && !/^(254|07|01)\d+$/.test(w)) found.add(w);
  }
  return [...found];
}

/** The levies a household can pay right now: estate, avenue and each open special contribution. */
export function levyOf(bill) {
  if (bill.type === 'avenue') return 'avenue';
  if (bill.type === 'special') return `special:${bill.label || 'Special contribution'}`;
  return 'estate';
}
const levyLabel = (levy, avenueName = 'Avenue') => (levy === 'estate' ? 'Estate levy' : levy === 'avenue' ? `${avenueName} levy` : levy.startsWith('special:') ? levy.slice(8) : 'Advance payment');

async function financeAudience(db) {
  await loadLeadership(db).catch(() => {});
  const leaders = await db.query('residents', [['leader', '==', true]]).catch(() => []);
  const fin = leaders.filter((r) => holdsPermission(r.positions, 'payments:edit')).map((r) => `u:${r.id}`);
  return ['estate', ...fin];
}

/** Checks pending payments against statement lines and records the result on both. */
export async function reconcile(db, { payments = null, lines = null } = {}) {
  const pend = payments || (await db.query('payments', [['status', '==', 'pending']], { limit: 1500 })).filter((p) => p.ref);
  if (!pend.length) return { checked: 0, match: 0, amount: 0, missing: 0, duplicate: 0 };
  // array-contains-any takes 30 values at a time: fetch the statement lines in batches.
  let all = lines || [];
  if (!lines) {
    const refs = [...new Set(pend.map((p) => p.ref))];
    all = [];
    for (let i = 0; i < refs.length; i += 30) all.push(...await db.query('bank_txns', [['codes', 'array-contains-any', refs.slice(i, i + 30)]]));
  }
  const byCode = new Map();
  for (const l of all) if (l.credit > 0) for (const c of l.codes || []) if (!byCode.has(c)) byCode.set(c, l);
  const seenRef = new Map(); const tally = { checked: 0, match: 0, amount: 0, missing: 0, duplicate: 0 };
  const writes = []; const now = new Date();
  const sorted = [...pend].sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
  for (const p of sorted) {
    tally.checked++;
    const line = byCode.get(p.ref);
    let recon;
    if (seenRef.has(p.ref)) recon = { state: 'duplicate', note: `The same code was also sent by another payment (House ${seenRef.get(p.ref).house}).` };
    else if (!line) recon = { state: 'missing', note: 'This code is not on any bank statement uploaded so far.' };
    else if (line.status === 'allocated' && line.paymentId !== p.id) recon = { state: 'duplicate', line: line.id, bankAmount: line.credit, bankDate: line.date, note: `This statement line was already allocated${line.house ? ` to House ${line.house}` : ''}${line.receiptNo ? ` (receipt ${line.receiptNo})` : ''}.` };
    else if (line.claimedBy && line.claimedBy !== p.id) recon = { state: 'duplicate', line: line.id, bankAmount: line.credit, bankDate: line.date, note: 'Another payment already claims this statement line.' };
    else if (Math.abs(line.credit - p.amount) <= TOLERANCE) recon = { state: 'match', line: line.id, bankAmount: line.credit, bankDate: line.date, note: `Found on the statement of ${line.date}.` };
    else recon = { state: 'amount', line: line.id, bankAmount: line.credit, bankDate: line.date, note: `The statement shows ${money(line.credit)}; the resident entered ${money(p.amount)}.` };
    seenRef.set(p.ref, p);
    tally[recon.state]++;
    writes.push(db.write.merge(`payments/${p.id}`, { recon: { ...recon, checkedAt: now } }));
    if (line && ['match', 'amount'].includes(recon.state) && line.claimedBy !== p.id && line.status !== 'allocated') {
      writes.push(db.write.merge(`bank_txns/${line.id}`, { claimedBy: p.id, prevStatus: line.status === 'claimed' ? (line.prevStatus || 'unmatched') : line.status, status: 'claimed', household: p.household, avenue: p.avenue, house: p.house, payerName: p.payerName, reason: `Claimed by ${p.payerName} (${p.ref})`, updatedAt: now }));
      line.claimedBy = p.id;
    }
  }
  for (let i = 0; i < writes.length; i += 400) await db.commit(writes.slice(i, i + 400));
  return tally;
}

/** Releases a statement line a payment had claimed (the payment was rejected or its code changed). */
export async function release(db, p) {
  const id = p?.recon?.line;
  if (!id) return;
  const l = await db.get(`bank_txns/${id}`);
  if (l && l.claimedBy === p.id && l.status === 'claimed') await db.commit([db.write.merge(`bank_txns/${id}`, { status: l.prevStatus || 'unmatched', claimedBy: null, reason: 'Released: the payment that claimed it was not approved', updatedAt: new Date() })]);
}

async function approveOne(ctx, p, amount) {
  const { db, user } = ctx;
  if (p.status !== 'pending') throw new HttpError(409, 'Already handled.');
  if (!p.household) throw new HttpError(400, 'No household on this payment.');
  if (!(p.scope === 'avenue' ? canAvenue(user, p.avenue) : isEstate(user))) throw new HttpError(403, 'You cannot approve this payment.');
  const [res] = await settle(db, { hh: p.household, amount, scope: p.scope, billIds: p.billIds || [], pending: { [p.scope]: p.id }, by: user.name, meta: { method: p.method, ref: p.ref || '', rid: p.rid || '', payerName: p.payerName, serial: p.serial || '', phone: p.phone || '', ...(p.recon?.bankDate ? { receivedOn: p.recon.bankDate } : {}) } });
  const writes = [db.write.set(...auditEntry(user, 'confirm', 'payments', p.id, `Approved ${money(amount)} from ${p.payerName} (${p.ref || p.method})${p.recon?.state ? `, bank check: ${p.recon.state}` : ''}, receipt ${res?.receiptNo}`))];
  if (p.recon?.line) writes.push(db.write.merge(`bank_txns/${p.recon.line}`, { status: 'allocated', paymentId: res?.id || p.id, receiptNo: res?.receiptNo || '', allocatedBy: user.name, allocatedAt: new Date() }));
  await db.commit(writes);
  await notify(ctx, { aud: [`hh:${p.household}`], kind: 'payment', title: 'Payment approved', body: `${money(amount)} for ${p.levyLabel || 'your levies'} (${p.ref}). Receipt ${res?.receiptNo || ''}.`, link: res?.id ? `/portal/receipts/${res.id}` : '/portal/payments' });
  return res;
}

export default function register(add) {
  add('POST', '/pay/submit', async (ctx) => {
    const { db, body, user } = ctx;
    const items = (Array.isArray(body.items) ? body.items : []).slice(0, 10);
    if (!items.length) throw new HttpError(400, 'Add at least one payment.');
    const r = await db.get(`residents/${user.uid}`);
    if (!r || r.active === false) throw new HttpError(403, 'Your access is not active.');
    const [bills, avenue] = await Promise.all([db.query('bills', [['household', '==', user.hh]]), db.get(`avenues/${r.avenue}`)]);
    const open = bills.filter((b) => b.status !== 'paid').sort((a, b) => Number(Boolean(a.carried)) - Number(Boolean(b.carried)) || a.period.localeCompare(b.period));
    const avenueOn = Number(avenue?.levy) > 0; // a switched-off avenue levy is treated as removed
    const clean = items.map((it, i) => {
      const ref = cleanCode(it.ref);
      const amount = num(it.amount, { min: 0, max: 5_000_000 });
      const levy = text(it.levy, 90) || 'estate';
      if (!/^[A-Z0-9]{6,20}$/.test(ref)) throw new HttpError(400, `Payment ${i + 1}: enter the payment code from the M-Pesa or bank message (e.g. SKL4H7XQ2P).`);
      if (!(amount >= 1)) throw new HttpError(400, `Payment ${i + 1}: enter the amount you paid.`);
      if (!['estate', 'avenue'].includes(levy) && !levy.startsWith('special:')) throw new HttpError(400, `Payment ${i + 1}: choose the levy.`);
      if (levy === 'avenue' && !avenueOn) throw new HttpError(400, `Payment ${i + 1}: Your avenue levy is switched off, so there is nothing to pay towards it. Choose the estate levy.`);
      const proofs = (Array.isArray(it.proofs) ? it.proofs : []).map(fileUrl).filter(Boolean).slice(0, 6);
      return { ref, amount, levy, proofs, note: text(it.note, 200), paidOn: /^\d{4}-\d{2}-\d{2}$/.test(it.paidOn || '') ? it.paidOn : '' };
    });
    const refs = clean.map((c) => c.ref);
    if (new Set(refs).size !== refs.length) throw new HttpError(400, 'Each payment needs its own code: the same code appears twice.');
    for (const ref of refs) {
      const dup = (await db.query('payments', [['ref', '==', ref]])).filter((p) => !['rejected', 'failed', 'void'].includes(p.status));
      if (dup.length) throw new HttpError(409, `The code ${ref} has already been sent${dup[0].household === user.hh ? ' from your household' : ''}. Each payment code can be used once.`);
    }
    const group = newId(); const now = new Date(); const writes = []; const created = [];
    for (const c of clean) {
      const scope = c.levy === 'avenue' ? 'avenue' : 'estate';
      const billIds = open.filter((b) => levyOf(b) === c.levy).map((b) => b.id);
      const id = newId();
      const label = levyLabel(c.levy, avenue?.name);
      const doc = {
        household: user.hh, avenue: r.avenue, house: r.house, rid: r.id, payerName: r.name, serial: r.serial, phone: r.phone,
        scope, levy: c.levy, levyLabel: label, amount: c.amount, billIds, method: /^[A-Z]{2,3}\d/.test(c.ref) && c.ref.length === 10 ? 'mpesa_code' : 'bank', ref: c.ref,
        proofs: c.proofs, proof: c.proofs[0] ? { url: c.proofs[0] } : null, note: c.note, paidOn: c.paidOn || localDay(),
        allocations: open.filter((b) => levyOf(b) === c.levy).map((b) => ({ billId: b.id, type: b.type, label: b.label || '', period: b.period, amount: remaining(b) })),
        group, status: 'pending', submittedAt: now, createdAt: now,
      };
      writes.push(db.write.create(`payments/${id}`, doc));
      created.push({ id, ...doc });
    }
    await db.commit(writes);
    // Already on an uploaded statement? Then Finance sees it as ready at once.
    const tally = await reconcile(db, { payments: created }).catch(() => null);
    await notify(ctx, { aud: await financeAudience(db), kind: 'payment', title: `${created.length} payment${created.length > 1 ? 's' : ''} to review`, body: `${r.name} · House ${r.house}: ${created.map((c) => `${c.levyLabel} ${money(c.amount)}`).join(', ')}`, link: '/admin/finance/reconcile', staffLink: '/admin/finance/reconcile' });
    return { group, count: created.length, total: round(created.reduce((s, c) => s + c.amount, 0)), matched: tally?.match || 0 };
  }, { resident: true });

  add('POST', '/admin/recon/rescan', async ({ db, user }) => {
    const tally = await reconcile(db);
    await db.commit([db.write.set(...auditEntry(user, 'update', 'payments', 'recon', `Checked ${tally.checked} payments against the bank statements: ${tally.match} match, ${tally.amount} amount differs, ${tally.missing} not on a statement, ${tally.duplicate} duplicate`))]);
    return tally;
  }, { estate: true });

  add('POST', '/admin/recon/approve', async (ctx) => {
    const { db, body, user } = ctx;
    let list;
    if (Array.isArray(body.ids) && body.ids.length) list = (await Promise.all(body.ids.slice(0, 300).map((id) => db.get(`payments/${text(id, 40)}`)))).filter(Boolean);
    else list = (await db.query('payments', [['status', '==', 'pending']], { limit: 1500 })).filter((p) => p.recon?.state === 'match');
    const amounts = body.amounts && typeof body.amounts === 'object' ? body.amounts : {};
    let done = 0; let total = 0; const failed = [];
    for (const p of list.sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0))) {
      const amount = num(amounts[p.id] ?? (body.useBank && p.recon?.bankAmount ? p.recon.bankAmount : p.amount), { min: 1 });
      try { await approveOne(ctx, p, amount); done++; total = round(total + amount); } catch (e) { failed.push(`House ${p.house} ${p.ref}: ${e.message}`); }
    }
    if (done) await db.commit([db.write.set(...auditEntry(user, 'confirm', 'payments', 'recon', `Approved ${done} reviewed payments totalling ${money(total)}${failed.length ? `; ${failed.length} could not be approved` : ''}`))]);
    return { done, total, failed: failed.slice(0, 20) };
  }, { staff: true });

  add('POST', '/admin/payments/:id/correct', async ({ db, params, body, user }) => {
    const p = await db.get(`payments/${text(params.id, 40)}`);
    if (!p) throw new HttpError(404, 'Payment not found.');
    if (p.status !== 'pending') throw new HttpError(409, 'Only payments waiting for review can be corrected.');
    const changes = {};
    if (body.amount !== undefined) changes.amount = num(body.amount, { min: 1 });
    if (body.ref !== undefined) {
      const ref = cleanCode(body.ref);
      if (!/^[A-Z0-9]{6,20}$/.test(ref)) throw new HttpError(400, 'Enter a valid payment code.');
      if (ref !== p.ref && (await db.query('payments', [['ref', '==', ref]])).some((x) => x.id !== p.id && !['rejected', 'failed', 'void'].includes(x.status))) throw new HttpError(409, 'Another payment already uses that code.');
      changes.ref = ref;
    }
    if (body.levy && (['estate', 'avenue'].includes(body.levy) || String(body.levy).startsWith('special:'))) {
      const levy = text(body.levy, 90);
      const bills = (await db.query('bills', [['household', '==', p.household]])).filter((b) => b.status !== 'paid' && levyOf(b) === levy);
      Object.assign(changes, { levy, scope: levy === 'avenue' ? 'avenue' : 'estate', billIds: bills.map((b) => b.id), levyLabel: levy === 'estate' ? 'Estate levy' : levy === 'avenue' ? 'Avenue levy' : levy.slice(8) });
    }
    const note = text(body.note, 200);
    if (!Object.keys(changes).length && !note) throw new HttpError(400, 'Nothing to change.');
    if (changes.ref && changes.ref !== p.ref) await release(db, p);
    const was = `${money(p.amount)} ${p.ref}`;
    await db.commit([
      db.write.merge(`payments/${p.id}`, { ...changes, ...(note ? { financeNote: note } : {}), correctedBy: user.name, correctedAt: new Date(), original: p.original || { amount: p.amount, ref: p.ref, levy: p.levy || '' } }),
      db.write.set(...auditEntry(user, 'update', 'payments', p.id, `Corrected payment from ${p.payerName} (was ${was}): ${Object.entries(changes).filter(([k]) => ['amount', 'ref', 'levy'].includes(k)).map(([k, v]) => `${k} → ${v}`).join(', ')}${note ? ` · ${note}` : ''}`)),
    ]);
    const fresh = await db.get(`payments/${p.id}`);
    await reconcile(db, { payments: [fresh] });
    return { ok: true };
  }, { staff: true });
}

export { scopeOf };
