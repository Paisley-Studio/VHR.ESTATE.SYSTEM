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
//   POST /admin/recon/run                  reconcile against ONE uploaded statement, optionally only between
//                                          two dates: per payment, every check and what is wrong
//   POST /admin/payments/:id/return        send a payment back to the resident to correct (with the reason)
//   POST /pay/:id/resubmit                 resident: fix a returned payment and send it again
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
      writes.push(db.write.merge(`bank_txns/${line.id}`, claimOf(line, p, now)));
      line.claimedBy = p.id;
    }
  }
  for (let i = 0; i < writes.length; i += 400) await db.commit(writes.slice(i, i + 400));
  return tally;
}

/** Links a statement line to the resident who posted its code. The bank's own words (narration,
 *  amount, date) are never changed: only who claimed it is added. */
function claimOf(line, p, now) {
  return { claimedBy: p.id, claimName: p.payerName || '', prevStatus: 'unmatched', status: 'claimed', household: p.household, avenue: p.avenue || '', house: p.house || '', matchBy: 'claim', confidence: '', reason: `Claimed by ${p.payerName} (${p.ref})`, updatedAt: now };
}

// ── Reconciling against one statement ──────────────────────────────────────────────────────────────
const WORD_SKIP = new Set(['MPESA', 'PAYMENT', 'FROM', 'DEPOSIT', 'TRANSFER', 'LEVY', 'ESTATE', 'VIGILANCE', 'HOMES', 'BANK', 'ACCOUNT', 'PAYBILL', 'FUNDS']);
const nameWords = (n) => String(n || '').toUpperCase().split(/[^A-Z]+/).filter((w) => w.length >= 3 && !WORD_SKIP.has(w));
const lineText = (l) => ` ${`${l.description || ''} ${l.reference || ''}`.toUpperCase().replace(/[^A-Z0-9]+/g, ' ')} `;
const serialIn = (l) => { const m = /VHR\s?(\d{2})\s?(\d{2}[A-Z]{1,3}\d?)\b/.exec(lineText(l)); return m ? `VHR-${m[1]}-${m[2]}` : ''; };
const squash = (l) => `${l.description || ''} ${l.reference || ''}`.toUpperCase().replace(/[^A-Z0-9]+/g, '');
const dayOf = (v) => { if (!v) return ''; if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10); const d = new Date(v); return Number.isNaN(+d) ? '' : localDay(d); };
const daysApart = (a, b) => Math.round(Math.abs(new Date(`${a}T00:00:00Z`) - new Date(`${b}T00:00:00Z`)) / 86_400_000);

/** Every check of one payment against the statement line carrying its code. */
export function checksFor(p, line, { usedBy = null } = {}) {
  const checks = [];
  checks.push({ key: 'code', ok: true, label: 'Payment code', detail: `${p.ref} is on the statement (${line.date}).` });
  const diff = round(line.credit - p.amount);
  checks.push(Math.abs(diff) <= TOLERANCE
    ? { key: 'amount', ok: true, label: 'Amount', detail: `${money(line.credit)} on the statement, the same as the resident entered.` }
    : { key: 'amount', ok: false, label: 'Amount', detail: `The statement shows ${money(line.credit)}; the resident entered ${money(p.amount)} (${diff > 0 ? 'bank has' : 'bank is short by'} ${money(Math.abs(diff))}${diff > 0 ? ' more' : ''}).` });
  // For information only (they never decide the result): the name and serial in the bank's words, and the dates.
  const T = lineText(line); const want = nameWords(p.payerName); const hits = want.filter((w) => T.includes(` ${w} `));
  checks.push({ key: 'name', ok: true, info: true, label: 'Name', detail: hits.length ? `The bank narration mentions ${hits.join(' ')}.` : `The bank narration does not mention ${p.payerName} (someone else may have paid for them).` });
  const sl = serialIn(line);
  if (sl) checks.push({ key: 'serial', ok: true, info: true, label: 'Serial', detail: sl === p.serial ? `The narration carries ${p.payerName}'s serial ${sl}.` : `The narration carries serial ${sl}${p.serial ? `; ${p.payerName}'s is ${p.serial}` : ''}.` });
  const paid = dayOf(p.paidOn) || dayOf(p.submittedAt || p.createdAt);
  if (paid && line.date) { const n = daysApart(paid, line.date); checks.push({ key: 'date', ok: true, info: true, label: 'Date', detail: n ? `The resident said ${paid}; the bank received it on ${line.date}.` : `Received on ${line.date}, the day the resident gave.` }); }
  // A real payment line carries one payment code. Two means the statement was read wrongly: never trust its amount.
  const many = (line.codes || []).filter((c) => !c.includes(p.ref) && !p.ref.includes(c));
  if (many.length) checks.push({ key: 'single', ok: false, label: 'One code per line', detail: `This statement line also shows ${many.join(', ')}. Open the statement file and check which amount belongs to ${p.ref} before approving.` });
  if (usedBy) checks.push({ key: 'dup', ok: false, label: 'Used once', detail: usedBy });
  else checks.push({ key: 'dup', ok: true, label: 'Used once', detail: 'No other payment or receipt uses this code or line.' });
  return checks;
}

/** The overall verdict: the payment code and the amount decide (match · amount · duplicate). */
const verdict = (checks) => {
  const bad = (k) => checks.some((c) => c.key === k && !c.ok);
  if (bad('dup')) return 'duplicate';
  if (bad('single')) return 'unclear';
  if (bad('amount')) return 'amount';
  return 'match';
};

/** The statement lines that belong to an import (and fall inside an optional window). */
async function importLines(db, imp, from, to) {
  const lo = [imp.from, from].filter(Boolean).sort().at(-1); const hi = [imp.to, to].filter(Boolean).sort()[0];
  if (lo && hi && lo > hi) return { lo, hi, lines: [] };
  const pos = new Map((Array.isArray(imp.lineIds) ? imp.lineIds : []).map((id, i) => [id, i]));
  const rows = await db.query('bank_txns', [['date', '>=', lo], ['date', '<=', hi]]);
  // In the order the bank printed them (lineIds is the statement's own order).
  const lines = rows.filter((l) => (pos.size ? pos.has(l.id) : l.importId === imp.id))
    .sort((a, b) => ((pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9)) || String(a.date).localeCompare(String(b.date)));
  return { lo, hi, lines };
}

/** Reconcile pending payments against one statement: results per payment, plus the statement's unclaimed money. */
export async function runAgainst(db, imp, { from = '', to = '', runId = '' } = {}) {
  const { lo, hi, lines } = await importLines(db, imp, from, to);
  const credits = lines.filter((l) => l.credit > 0 && l.status !== 'excluded');
  const now0 = new Date(); const heal = [];
  // Older imports guessed a household from the narration. Nothing is linked until a resident posts the code.
  for (const l of credits) if (l.status === 'matched' && l.matchBy !== 'manual') { Object.assign(l, { status: 'unmatched', household: '', avenue: '', house: '', matchBy: '', confidence: '' }); heal.push(db.write.merge(`bank_txns/${l.id}`, { status: 'unmatched', household: '', avenue: '', house: '', matchBy: '', confidence: '', payerName: '', reason: 'Waiting for a resident to post this code', updatedAt: now0 })); }
  for (let i = 0; i < heal.length; i += 400) await db.commit(heal.slice(i, i + 400));
  const byCode = new Map();
  for (const l of credits) for (const c of l.codes || []) if (!byCode.has(c)) byCode.set(c, l);
  // A code glued to other text in the narration (e.g. FT26UKPM63KK8E) is still found.
  const lineFor = (ref) => byCode.get(ref) || (ref.length >= 8 ? credits.find((l) => squash(l).includes(ref)) : null) || null;
  const pend = (await db.query('payments', [['status', '==', 'pending']], { limit: 1500 })).filter((p) => p.ref)
    .sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
  const seen = new Map(); const now = new Date(); const writes = []; const results = []; let outside = 0;
  const label = `${imp.fileName || 'the statement'} (${lo} to ${hi})`;
  for (const p of pend) {
    const line = lineFor(p.ref);
    const paid = dayOf(p.paidOn) || dayOf(p.submittedAt || p.createdAt);
    if (!line) {
      // Only payments dated inside the window are expected on this statement.
      if (paid && (paid < lo || paid > hi)) { outside++; continue; }
      const recon = { state: 'missing', importId: imp.id, runId, note: `Code ${p.ref} is not on ${label}.`, checks: [{ key: 'code', ok: false, label: 'Payment code', detail: `${p.ref} does not appear anywhere on ${label}. The resident may have typed it wrong, or the money went to another account or arrived after ${hi}.` }], checkedAt: now };
      writes.push(db.write.merge(`payments/${p.id}`, { recon }));
      results.push({ ...p, recon });
      continue;
    }
    let usedBy = null;
    if (seen.has(p.ref)) usedBy = `The same code was also sent by ${seen.get(p.ref).payerName} (House ${seen.get(p.ref).house || '-'}).`;
    else if (line.status === 'allocated' && line.paymentId !== p.id) usedBy = `This statement line already has a receipt${line.receiptNo ? ` (${line.receiptNo})` : ''}${line.house ? ` for House ${line.house}` : ''}.`;
    else if (line.claimedBy && line.claimedBy !== p.id) usedBy = 'Another payment already claims this statement line.';
    seen.set(p.ref, p);
    const checks = checksFor(p, line, { usedBy });
    const state = verdict(checks);
    const failed = checks.filter((c) => !c.ok);
    const recon = { state, importId: imp.id, runId, line: line.id, bankAmount: line.credit, bankDate: line.date, bankText: String(line.description || '').slice(0, 300), bankRef: line.reference || '', checks, note: failed.length ? failed.map((c) => c.detail).join(' ') : `Checks out against ${label}.`, checkedAt: now };
    writes.push(db.write.merge(`payments/${p.id}`, { recon }));
    if (state !== 'duplicate' && line.claimedBy !== p.id && line.status !== 'allocated') {
      writes.push(db.write.merge(`bank_txns/${line.id}`, claimOf(line, p, now)));
      line.claimedBy = p.id; line.status = 'claimed';
    }
    results.push({ ...p, recon });
  }
  for (let i = 0; i < writes.length; i += 400) await db.commit(writes.slice(i, i + 400));
  const unclaimed = credits.filter((l) => ['matched', 'unmatched'].includes(l.status));
  const receipted = credits.filter((l) => l.status === 'allocated');
  const tally = { checked: results.length, match: 0, amount: 0, unclear: 0, duplicate: 0, missing: 0, outside, lines: lines.length, credits: credits.length, moneyIn: round(credits.reduce((s, l) => s + l.credit, 0)), unclaimed: unclaimed.length, receipted: receipted.length };
  for (const r of results) tally[r.recon.state]++;
  return { window: { from: lo, to: hi }, tally, results, unclaimed: unclaimed.map((l) => ({ id: l.id, no: credits.indexOf(l) + 1, date: l.date, description: l.description, reference: l.reference || '', credit: l.credit, codes: l.codes || [] })) };
}

// ── Past reconciliations (recon_runs/{id}) ───────────────────────────────────────────────────────
// One record per statement, dates and day: checking again the same day adds to it. It keeps the
// statement used, the dates, who worked on it, every resident's postings and the verdict, and what
// was approved from it (with the receipt).
export const runIdOf = (importId, from, to, day = localDay()) => `${importId}_${from || 'start'}_${to || 'end'}_${day}`.replace(/[^\w-]/g, '');
export async function recordRun(db, imp, out, user, runId) {
  const prev = await db.get(`recon_runs/${runId}`).catch(() => null);
  const rows = new Map((prev?.rows || []).map((r) => [r.id, r]));
  for (const p of out.results) rows.set(p.id, { id: p.id, name: p.payerName || '', house: p.house || '', avenue: p.avenue || '', serial: p.serial || '', levy: p.levyLabel || '', ref: p.ref || '', amount: p.amount || 0, state: p.recon.state, bank: p.recon.line ? p.recon.bankAmount : null, bankDate: p.recon.bankDate || '' });
  const now = new Date();
  const doc = {
    importId: imp.id, fileName: imp.fileName || '', fileUrl: imp.fileUrl || '', bank: imp.bank || '', stmtFrom: imp.from || '', stmtTo: imp.to || '',
    from: out.window.from, to: out.window.to, startedAt: prev?.startedAt || now, at: now, by: user.name,
    people: [...new Set([...(prev?.people || []), user.name])].slice(0, 10), checks: (prev?.checks || 0) + 1,
    tally: out.tally, rows: [...rows.values()].slice(-1200), approved: prev?.approved || {},
  };
  await db.commit([db.write.set(`recon_runs/${runId}`, doc)]);
}

/** Releases a statement line a payment had claimed (the payment was rejected or its code changed). */
export async function release(db, p) {
  const id = p?.recon?.line;
  if (!id) return;
  const l = await db.get(`bank_txns/${id}`);
  if (l && l.claimedBy === p.id && l.status === 'claimed') await db.commit([db.write.merge(`bank_txns/${id}`, { status: 'unmatched', claimedBy: null, claimName: '', household: '', avenue: '', house: '', matchBy: '', reason: 'Waiting for a resident to post this code', updatedAt: new Date() })]);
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
    let done = 0; let total = 0; const failed = []; const byRun = new Map();
    for (const p of list.sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0))) {
      const amount = num(amounts[p.id] ?? (body.useBank && p.recon?.bankAmount ? p.recon.bankAmount : p.amount), { min: 1 });
      try {
        const res = await approveOne(ctx, p, amount); done++; total = round(total + amount);
        if (p.recon?.runId) { if (!byRun.has(p.recon.runId)) byRun.set(p.recon.runId, {}); byRun.get(p.recon.runId)[p.id] = { amount, receiptNo: res?.receiptNo || '', receiptId: res?.id || '', by: user.name, at: new Date().toISOString() }; }
      } catch (e) { failed.push(`House ${p.house} ${p.ref}: ${e.message}`); }
    }
    // The past reconciliation keeps what was approved from it.
    for (const [rid, add] of byRun) {
      const r = await db.get(`recon_runs/${rid}`).catch(() => null);
      if (r) await db.commit([db.write.merge(`recon_runs/${rid}`, { approved: { ...(r.approved || {}), ...add } })]).catch(() => {});
    }
    if (done) await db.commit([db.write.set(...auditEntry(user, 'confirm', 'payments', 'recon', `Approved ${done} reviewed payments totalling ${money(total)}${failed.length ? `; ${failed.length} could not be approved` : ''}`))]);
    return { done, total, failed: failed.slice(0, 20) };
  }, { staff: true });

  add('POST', '/admin/recon/run', async ({ db, body, user }) => {
    const imp = await db.get(`bank_imports/${text(body.importId, 40)}`);
    if (!imp) throw new HttpError(404, 'Choose a statement that was uploaded.');
    const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '');
    const from = day(body.from); const to = day(body.to);
    if (from && to && from > to) throw new HttpError(400, 'The start date is after the end date.');
    const runId = runIdOf(imp.id, from, to);
    const out = await runAgainst(db, imp, { from, to, runId });
    const t = out.tally;
    await recordRun(db, imp, out, user, runId).catch((e) => console.error('recordRun', e));
    await db.commit([
      db.write.merge(`bank_imports/${imp.id}`, { lastRun: { from: out.window.from, to: out.window.to, at: new Date(), by: user.name, ...t } }),
      db.write.set(...auditEntry(user, 'update', 'bank_imports', imp.id, `Reconciled against ${imp.fileName || 'statement'} (${out.window.from} to ${out.window.to}): ${t.match} check out, ${t.amount} amount differs, ${t.duplicate} duplicate, ${t.missing} not on it, ${t.unclaimed} bank lines nobody claimed`)),
    ]);
    return { import: { id: imp.id, fileName: imp.fileName || '', bank: imp.bank || '', from: imp.from, to: imp.to }, ...out };
  }, { estate: true });

  add('GET', '/admin/recon/history', async ({ db }) => {
    const runs = (await db.query('recon_runs', [], { orderBy: ['at', 'desc'], limit: 200 })).map(({ rows, approved, ...r }) => ({ ...r, residents: new Set((rows || []).map((x) => `${x.name}|${x.house}`)).size, payments: (rows || []).length, approvedCount: Object.keys(approved || {}).length, approvedTotal: round(Object.values(approved || {}).reduce((s, a) => s + (a.amount || 0), 0)) }));
    return { runs };
  }, { estate: true });

  add('GET', '/admin/recon/history/:id', async ({ db, params }) => {
    const r = await db.get(`recon_runs/${text(params.id, 120)}`);
    if (!r) throw new HttpError(404, 'That reconciliation was not found.');
    return { run: r };
  }, { estate: true });

  add('POST', '/admin/payments/:id/return', async (ctx) => {
    const { db, params, body, user } = ctx;
    const p = await db.get(`payments/${text(params.id, 40)}`);
    if (!p) throw new HttpError(404, 'Payment not found.');
    if (p.status !== 'pending') throw new HttpError(409, 'Only payments waiting for review can be sent back.');
    if (!(p.scope === 'avenue' ? canAvenue(user, p.avenue) : isEstate(user))) throw new HttpError(403, 'You cannot handle this payment.');
    const reason = text(body.reason, 300);
    if (!reason) throw new HttpError(400, 'Tell the resident what to correct.');
    await release(db, p);
    await db.commit([
      db.write.merge(`payments/${p.id}`, { status: 'returned', returnReason: reason, returnedBy: user.name, returnedAt: new Date(), updatedAt: new Date() }),
      db.write.set(...auditEntry(user, 'update', 'payments', p.id, `Sent back to ${p.payerName} for correction (${money(p.amount)} ${p.ref}): ${reason}`)),
    ]);
    if (p.household) await notify(ctx, { aud: [`hh:${p.household}`], kind: 'payment', title: 'Please correct your payment', body: `${money(p.amount)} (${p.ref}): ${reason}`, link: '/portal/payments' });
    return { ok: true };
  }, { staff: true });

  add('POST', '/pay/:id/resubmit', async (ctx) => {
    const { db, params, body, user } = ctx;
    const p = await db.get(`payments/${text(params.id, 40)}`);
    if (!p || p.household !== user.hh) throw new HttpError(404, 'Payment not found.');
    if (p.status !== 'returned') throw new HttpError(409, 'Only a payment sent back to you can be corrected.');
    const ref = cleanCode(body.ref ?? p.ref);
    const amount = num(body.amount ?? p.amount, { min: 0, max: 5_000_000 });
    if (!/^[A-Z0-9]{6,20}$/.test(ref)) throw new HttpError(400, 'Enter the payment code from the M-Pesa or bank message (e.g. SKL4H7XQ2P).');
    if (!(amount >= 1)) throw new HttpError(400, 'Enter the amount you paid.');
    if (ref !== p.ref && (await db.query('payments', [['ref', '==', ref]])).some((x) => x.id !== p.id && !['rejected', 'failed', 'void'].includes(x.status))) throw new HttpError(409, `The code ${ref} has already been sent. Each payment code can be used once.`);
    const paidOn = /^\d{4}-\d{2}-\d{2}$/.test(body.paidOn || '') ? body.paidOn : p.paidOn;
    const now = new Date();
    await db.commit([db.write.merge(`payments/${p.id}`, { ref, amount, paidOn, note: text(body.note, 200) || p.note || '', status: 'pending', recon: null, resubmittedAt: now, updatedAt: now, history: [...(p.history || []), { at: now, by: p.payerName, was: { ref: p.ref, amount: p.amount }, reason: p.returnReason || '' }].slice(-10) })]);
    const fresh = await db.get(`payments/${p.id}`);
    await reconcile(db, { payments: [fresh] }).catch(() => null);
    await notify(ctx, { aud: await financeAudience(db), kind: 'payment', title: 'Corrected payment to review', body: `${p.payerName} · ${money(amount)} (${ref}) after: ${p.returnReason || 'correction'}`, link: '/admin/finance/reconcile', staffLink: '/admin/finance/reconcile' });
    return { ok: true };
  }, { resident: true });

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
