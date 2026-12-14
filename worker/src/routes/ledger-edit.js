// Editing the financial records (estate team and Finance office leaders with "edit" on balances / billing / payments):
//
//   PATCH  /admin/bills/:id                change one bill: amount, amount paid, label, due date
//   POST   /admin/bills                    add a bill to one household (a missed month, arrears, a fine …)
//   DELETE /admin/bills/:id                remove a wrong bill (money already on it becomes credit)
//   POST   /admin/bills/bulk               change many bills at once: months, levy, avenue → set / add / subtract
//   POST   /admin/payments/:id/edit        change a confirmed payment: amount, date, code, method, note
//   POST   /admin/payments/:id/void        cancel a confirmed payment (its money comes off the bills it paid)
//   POST   /admin/households/:id/credit    set a household's credit (money paid ahead)
//
// Every change keeps the books consistent: a bill's status follows its amount and paid; money taken off a
// bill goes to the household's credit, and credit is used on bills that become unpaid. Each change is in
// the activity log with the old and new numbers and the reason given.
import { HttpError } from '../lib/http.js';
import { text, num, isMonth, isDay, money, auditEntry } from '../lib/util.js';
import { scopeOf } from '../lib/ledger.js';
import { assertOpeningOpen } from './opening.js';

const r2 = (x) => Math.round(x * 100) / 100;
// Brought-forward bills are opening balances: frozen while Finance has them locked (see opening.js).
const LOCKED = 'This is an opening balance (brought forward) and opening balances are locked. An estate administrator can unlock them in Console → Site security.';
const isLocked = (db) => assertOpeningOpen(db).then(() => false, (e) => (e.status === 423 ? true : Promise.reject(e)));
const stateOf = (amount, paid) => (paid >= amount ? 'paid' : paid > 0 ? 'partial' : 'unpaid');
const creditKey = (scope) => (scope === 'avenue' ? 'creditAvenue' : 'creditEstate');
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);
const chunks = (list, n = 400) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));
const TYPES = ['estate', 'avenue', 'special'];
const why = (body) => { const r = text(body.reason, 200); if (!r) throw new HttpError(400, 'Say why you are making this change (it goes in the activity log).'); return r; };

/**
 * New paid / credit for a bill whose amount changed: money above the new amount goes to credit, and
 * credit (if any) covers a shortfall. Returns { paid, credit }.
 */
function rebalance(amount, paid, credit) {
  if (paid > amount) return { paid: amount, credit: r2(credit + paid - amount) };
  const use = Math.min(credit, r2(amount - paid));
  return { paid: r2(paid + use), credit: r2(credit - use) };
}

/**
 * Re-applies a confirmed payment as `amount` (0 = void): its old allocations come off the bills, then the
 * new amount pays the same bills first, then the oldest unpaid ones; anything left is credit. The receipt
 * number stays the same.
 */
async function reapply(db, id, amount, patch) {
  return db.transaction(async (t) => {
    const p = await t.get(`payments/${id}`);
    if (!p) throw new HttpError(404, 'Payment not found.');
    if (p.status !== 'confirmed') throw new HttpError(409, 'Only confirmed payments can be changed here. Payments waiting for review are corrected on the review page.');
    const home = await t.get(`households/${p.household}`);
    if (!home) throw new HttpError(404, 'The payment\'s household no longer exists.');
    const scope = p.scope === 'avenue' ? 'avenue' : 'estate';
    const bills = (await t.query('bills', [['household', '==', p.household]])).filter((b) => scopeOf(b.type) === scope);
    const paid = Object.fromEntries(bills.map((b) => [b.id, b.paid || 0]));
    for (const a of p.allocations || []) if (a.billId in paid) paid[a.billId] = Math.max(0, r2(paid[a.billId] - a.amount));
    const ck = creditKey(scope);
    let credit = Math.max(0, r2((home[ck] || 0) - (p.unallocated || 0)));
    const chosen = new Set((p.allocations || []).map((a) => a.billId));
    const order = [...bills].sort((a, b) => Number(chosen.has(b.id)) - Number(chosen.has(a.id)) || Number(Boolean(a.carried)) - Number(Boolean(b.carried)) || a.period.localeCompare(b.period) || a.type.localeCompare(b.type));
    let left = r2(amount); const allocations = [];
    for (const b of order) {
      if (left <= 0) break;
      const take = Math.min(left, Math.max(0, r2(b.amount - paid[b.id])));
      if (take <= 0) continue;
      paid[b.id] = r2(paid[b.id] + take); left = r2(left - take);
      allocations.push({ billId: b.id, type: b.type, label: b.label || '', period: b.period, amount: take });
    }
    credit = r2(credit + left);
    const now = new Date();
    for (const b of bills) if (paid[b.id] !== (b.paid || 0)) t.patch(`bills/${b.id}`, { paid: paid[b.id], status: stateOf(b.amount, paid[b.id]), updatedAt: now });
    if (credit !== (home[ck] || 0)) t.patch(`households/${home.id}`, { [ck]: credit, updatedAt: now });
    t.patch(`payments/${p.id}`, { ...patch, amount: r2(amount), allocations, unallocated: left, updatedAt: now, original: p.original || { amount: p.amount, ref: p.ref || '', receivedOn: p.receivedOn || '', method: p.method || '' } });
    return p;
  });
}

export default function register(add) {
  // ── One bill ──────────────────────────────────────────────────────────────
  add('PATCH', '/admin/bills/:id', async ({ db, params, body, user }) => {
    const reason = why(body);
    const locked = await isLocked(db);
    const b0 = await db.transaction(async (t) => {
      const b = await t.get(`bills/${text(params.id, 120)}`);
      if (!b) throw new HttpError(404, 'Bill not found.');
      if (b.carried && locked) throw new HttpError(423, LOCKED);
      const home = await t.get(`households/${b.household}`);
      const ck = creditKey(scopeOf(b.type));
      const amount = body.amount !== undefined && body.amount !== '' ? num(body.amount, { min: 0 }) : b.amount;
      let paid = b.paid || 0; let credit = home?.[ck] || 0;
      if (body.paid !== undefined && body.paid !== '') paid = Math.min(amount, num(body.paid, { min: 0 }));
      else ({ paid, credit } = rebalance(amount, paid, credit));
      const now = new Date();
      t.patch(`bills/${b.id}`, {
        amount, paid, status: stateOf(amount, paid), updatedAt: now, editedBy: user.name, editedAt: now, editNote: reason,
        ...(body.label !== undefined && text(body.label, 80) ? { label: text(body.label, 80) } : {}),
        ...(isDay(body.dueDate) ? { dueDate: body.dueDate } : {}),
        original: b.original || { amount: b.amount, paid: b.paid || 0 },
      });
      if (home && credit !== (home[ck] || 0)) t.patch(`households/${home.id}`, { [ck]: credit, updatedAt: now });
      return { ...b, newAmount: amount, newPaid: paid };
    });
    await db.commit([db.write.set(...auditEntry(user, 'update', 'bills', b0.id, `Edited bill ${b0.label || b0.type} ${b0.period}, House ${b0.house}: amount ${money(b0.amount)} → ${money(b0.newAmount)}, paid ${money(b0.paid || 0)} → ${money(b0.newPaid)} · ${reason}`))]);
    return { ok: true, amount: b0.newAmount, paid: b0.newPaid };
  }, { estate: true });

  add('POST', '/admin/bills', async ({ db, body, user }) => {
    const reason = why(body);
    if (body.carried) await assertOpeningOpen(db);
    const type = TYPES.includes(body.type) ? body.type : 'estate';
    if (!isMonth(body.period)) throw new HttpError(400, 'Choose the month the bill belongs to.');
    const amount = num(body.amount, { min: 1 });
    const label = text(body.label, 80) || (type === 'estate' ? 'Estate levy' : type === 'avenue' ? 'Avenue levy' : '');
    if (type === 'special' && !label) throw new HttpError(400, 'Say what the bill is for.');
    const hh = text(body.household, 40);
    const res = await db.transaction(async (t) => {
      const home = await t.get(`households/${hh}`);
      if (!home) throw new HttpError(404, 'Household not found.');
      const id = `${body.period}_${hh}_${type === 'special' ? `sp-${slug(label)}` : type}`;
      if (await t.get(`bills/${id}`)) throw new HttpError(409, `This household already has a ${label} bill for ${body.period}. Edit that bill instead.`);
      const ck = creditKey(scopeOf(type));
      const { paid, credit } = rebalance(amount, 0, home[ck] || 0);
      const now = new Date();
      t.create(`bills/${id}`, { household: hh, avenue: home.avenue, house: home.house, period: body.period, type, label, amount, paid, status: stateOf(amount, paid), dueDate: isDay(body.dueDate) ? body.dueDate : `${body.period}-10`, ...(body.carried ? { carried: true } : {}), createdAt: now, addedBy: user.name, editNote: reason });
      if (credit !== (home[ck] || 0)) t.patch(`households/${hh}`, { [ck]: credit, updatedAt: now });
      return { id, house: home.house };
    });
    await db.commit([db.write.set(...auditEntry(user, 'create', 'bills', res.id, `Added bill ${label} ${body.period} ${money(amount)} to House ${res.house} · ${reason}`))]);
    return res;
  }, { estate: true });

  add('DELETE', '/admin/bills/:id', async ({ db, params, url, user }) => {
    const reason = text(url.searchParams.get('reason'), 200);
    if (!reason) throw new HttpError(400, 'Say why you are removing this bill (it goes in the activity log).');
    const locked = await isLocked(db);
    const b = await db.transaction(async (t) => {
      const bill = await t.get(`bills/${text(params.id, 120)}`);
      if (!bill) throw new HttpError(404, 'Bill not found.');
      if (bill.carried && locked) throw new HttpError(423, LOCKED);
      const home = await t.get(`households/${bill.household}`);
      const ck = creditKey(scopeOf(bill.type));
      t.delete(`bills/${bill.id}`);
      if (home && bill.paid > 0) t.patch(`households/${home.id}`, { [ck]: r2((home[ck] || 0) + bill.paid), updatedAt: new Date() });
      return bill;
    });
    await db.commit([db.write.set(...auditEntry(user, 'delete', 'bills', b.id, `Removed bill ${b.label || b.type} ${b.period} ${money(b.amount)} from House ${b.house}${b.paid > 0 ? ` (${money(b.paid)} already paid on it moved to credit)` : ''} · ${reason}`))]);
    return { ok: true };
  }, { estate: true });

  // ── Many bills at once ───────────────────────────────────────────────────
  // Months from–to, one levy (estate / avenue / a special contribution by name), all avenues or one;
  // set every amount to X, or add / subtract X. dryRun shows what would change without saving.
  add('POST', '/admin/bills/bulk', async ({ db, body, user }) => {
    const from = isMonth(body.from) ? body.from : ''; const to = isMonth(body.to) ? body.to : from;
    if (!from || to < from) throw new HttpError(400, 'Choose the months to change.');
    const type = TYPES.includes(body.type) ? body.type : 'estate';
    const label = text(body.label, 80);
    const avenue = body.avenue && body.avenue !== 'all' ? text(body.avenue, 10) : '';
    const mode = ['set', 'add', 'subtract'].includes(body.mode) ? body.mode : 'set';
    const value = num(body.amount, { min: 0 });
    if (mode !== 'set' && !value) throw new HttpError(400, 'Enter the amount to add or subtract.');
    const list = (await db.query('bills', [['period', '>=', from], ['period', '<=', to]]))
      .filter((b) => b.type === type && !b.carried && (!avenue || b.avenue === avenue) && (type !== 'special' || !label || b.label === label) && (body.includePaid !== false || b.status !== 'paid'));
    const next = (b) => r2(mode === 'set' ? value : mode === 'add' ? b.amount + value : Math.max(0, b.amount - value));
    const changed = list.filter((b) => next(b) !== b.amount);
    const summary = { bills: changed.length, households: new Set(changed.map((b) => b.household)).size, before: r2(changed.reduce((s, b) => s + b.amount, 0)), after: r2(changed.reduce((s, b) => s + next(b), 0)) };
    if (body.dryRun) return summary;
    const reason = why(body);
    if (!changed.length) return summary;
    const homes = Object.fromEntries((await db.query('households', [])).map((h) => [h.id, h]));
    const ck = creditKey(scopeOf(type)); const credit = {}; const now = new Date(); const writes = [];
    for (const b of changed.sort((x, y) => x.period.localeCompare(y.period))) {
      const amount = next(b);
      const cur = credit[b.household] ?? (homes[b.household]?.[ck] || 0);
      const r = rebalance(amount, b.paid || 0, cur);
      credit[b.household] = r.credit;
      writes.push(db.write.merge(`bills/${b.id}`, { amount, paid: r.paid, status: stateOf(amount, r.paid), updatedAt: now, editedBy: user.name, editedAt: now, editNote: reason, original: b.original || { amount: b.amount, paid: b.paid || 0 } }));
    }
    for (const [hh, c] of Object.entries(credit)) if (homes[hh] && c !== (homes[hh][ck] || 0)) writes.push(db.write.merge(`households/${hh}`, { [ck]: c, updatedAt: now }));
    for (const c of chunks(writes)) await db.commit(c);
    const what = type === 'special' ? `"${label || 'special contributions'}"` : `${type} levy`;
    await db.commit([db.write.set(...auditEntry(user, 'update', 'bills', `${from}..${to}`, `Bulk change of ${what} ${from}${to !== from ? ` to ${to}` : ''}${avenue ? ` (${avenue})` : ''}: ${mode} ${money(value)} on ${summary.bills} bills, ${money(summary.before)} → ${money(summary.after)} · ${reason}`))]);
    return summary;
  }, { estate: true });

  // ── Confirmed payments ───────────────────────────────────────────────────
  add('POST', '/admin/payments/:id/edit', async ({ db, params, body, user }) => {
    const reason = why(body);
    const id = text(params.id, 40);
    const p0 = await db.get(`payments/${id}`);
    if (!p0) throw new HttpError(404, 'Payment not found.');
    const patch = { editedBy: user.name, editedAt: new Date(), editNote: reason };
    if (body.ref !== undefined) patch.ref = text(body.ref, 30).toUpperCase();
    if (['cash', 'bank', 'cheque', 'mpesa_code', 'mpesa_stk', 'register', 'adjustment'].includes(body.method)) patch.method = body.method;
    if (body.note !== undefined) patch.note = text(body.note, 200);
    if (isDay(body.date)) { patch.receivedOn = body.date; if (p0.receivedMonth) patch.receivedMonth = body.date.slice(0, 7); }
    const amount = body.amount !== undefined && body.amount !== '' ? num(body.amount, { min: 1 }) : p0.amount;
    if (amount !== p0.amount) await reapply(db, id, amount, patch);
    else {
      if (p0.status !== 'confirmed') throw new HttpError(409, 'Only confirmed payments can be changed here.');
      await db.commit([db.write.merge(`payments/${id}`, { ...patch, original: p0.original || { amount: p0.amount, ref: p0.ref || '', receivedOn: p0.receivedOn || '', method: p0.method || '' } })]);
    }
    const parts = [amount !== p0.amount && `amount ${money(p0.amount)} → ${money(amount)}`, patch.ref !== undefined && patch.ref !== (p0.ref || '') && `code ${p0.ref || '-'} → ${patch.ref || '-'}`, patch.receivedOn && patch.receivedOn !== p0.receivedOn && `date → ${patch.receivedOn}`, patch.method && patch.method !== p0.method && `method → ${patch.method}`].filter(Boolean);
    await db.commit([db.write.set(...auditEntry(user, 'update', 'payments', id, `Edited payment ${p0.receiptNo || ''} from ${p0.payerName}, House ${p0.house}: ${parts.join(', ') || 'details'} · ${reason}`))]);
    return { ok: true };
  }, { estate: true });

  add('POST', '/admin/payments/:id/void', async ({ db, params, body, user }) => {
    const reason = why(body);
    const p = await reapply(db, text(params.id, 40), 0, { status: 'void', voidedBy: user.name, voidedAt: new Date(), failReason: reason });
    await db.commit([db.write.set(...auditEntry(user, 'delete', 'payments', p.id, `Cancelled payment ${p.receiptNo || ''} of ${money(p.amount)} from ${p.payerName}, House ${p.house} · ${reason}`))]);
    return { ok: true };
  }, { estate: true });

  // ── Credit ───────────────────────────────────────────────────────────────
  add('POST', '/admin/households/:id/credit', async ({ db, params, body, user }) => {
    const reason = why(body);
    const h = await db.get(`households/${text(params.id, 40)}`);
    if (!h) throw new HttpError(404, 'Household not found.');
    const patch = {};
    if (body.creditEstate !== undefined && body.creditEstate !== '') patch.creditEstate = num(body.creditEstate, { min: 0 });
    if (body.creditAvenue !== undefined && body.creditAvenue !== '') patch.creditAvenue = num(body.creditAvenue, { min: 0 });
    if (!Object.keys(patch).length) throw new HttpError(400, 'Nothing to change.');
    await db.commit([db.write.merge(`households/${h.id}`, { ...patch, updatedAt: new Date() }),
      db.write.set(...auditEntry(user, 'update', 'households', h.id, `Credit for House ${h.house}: ${Object.entries(patch).map(([k, v]) => `${k === 'creditEstate' ? 'estate' : 'avenue'} ${money(h[k] || 0)} → ${money(v)}`).join(', ')} · ${reason}`))]);
    return { ok: true };
  }, { estate: true });
}
