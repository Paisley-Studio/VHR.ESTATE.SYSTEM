// The estate ledger: residents, serial numbers, and turning money received into paid bills + receipts.
//
// Bills:    bills/{period}_{household}_{estate|avenue|sp-…} { household, avenue, house, period, type, label, amount, paid, status }
// Payments: payments/{id} { household, avenue, scope: estate|avenue, amount, method, ref, status, allocations[], receiptNo, … }
// Avenue-levy money and estate money are kept apart: a payment's scope says whose account it went to,
// so avenue admins confirm and report on avenue money only.
import { HttpError } from './http.js';
import { newId } from './firestore.js';
import { serialBase, avenueNumber } from './util.js';

export const scopeOf = (type) => (type === 'avenue' ? 'avenue' : 'estate');
const remaining = (b) => Math.max(0, Math.round(((b.amount || 0) - (b.paid || 0)) * 100) / 100);

/**
 * Applies `amount` to a household's unpaid bills: the chosen bills first, then the monthly bills
 * oldest first, then balances brought forward from earlier years (`carried`), as the committee
 * reconciles: a payment clears the year's months before old arrears. Confirms
 * existing pending payments (`pending: { estate: id, avenue: id }`) or creates confirmed ones, one per
 * account (estate / avenue), each with its own receipt number. Anything left over becomes credit.
 * Returns [{ id, scope, amount, receiptNo }].
 */
export async function settle(db, { hh, amount, scope = null, billIds = [], pending = {}, meta = {}, by = 'Estate office' }) {
  if (!(amount > 0)) throw new HttpError(400, 'Enter the amount received.');
  return db.transaction(async (t) => {
    const home = await t.get(`households/${hh}`);
    if (!home) throw new HttpError(404, 'Household not found.');
    const counter = await t.get('counters/receipts');
    const all = (await t.query('bills', [['household', '==', hh]])).filter((b) => b.status !== 'paid' && (!scope || scopeOf(b.type) === scope));
    const chosen = new Set(billIds);
    all.sort((a, b) => Number(chosen.has(b.id)) - Number(chosen.has(a.id)) || Number(Boolean(a.carried)) - Number(Boolean(b.carried)) || a.period.localeCompare(b.period) || a.type.localeCompare(b.type));
    let left = Math.round(amount * 100) / 100;
    const buckets = { estate: [], avenue: [] };
    const now = new Date();
    for (const b of all) {
      if (left <= 0) break;
      const take = Math.min(left, remaining(b));
      if (take <= 0) continue;
      left = Math.round((left - take) * 100) / 100;
      const paid = Math.round(((b.paid || 0) + take) * 100) / 100;
      t.patch(`bills/${b.id}`, { paid, status: paid >= b.amount ? 'paid' : 'partial', updatedAt: now });
      buckets[scopeOf(b.type)].push({ billId: b.id, type: b.type, label: b.label || '', period: b.period, amount: take });
    }
    const creditScope = scope || (buckets.avenue.length && !buckets.estate.length ? 'avenue' : 'estate');
    if (left > 0) t.patch(`households/${hh}`, { [creditScope === 'avenue' ? 'creditAvenue' : 'creditEstate']: Math.round(((home[creditScope === 'avenue' ? 'creditAvenue' : 'creditEstate'] || 0) + left) * 100) / 100, updatedAt: now });

    let n = counter?.value || 0;
    const out = [];
    for (const s of ['estate', 'avenue']) {
      const allocations = buckets[s];
      const extra = s === creditScope ? left : 0;
      const total = Math.round((allocations.reduce((x, a) => x + a.amount, 0) + extra) * 100) / 100;
      if (!total) { if (pending[s]) t.patch(`payments/${pending[s]}`, { status: 'rejected', failReason: 'The amount received was applied to the other levy.', updatedAt: now }); continue; }
      n += 1;
      const receiptNo = `VHR-RCP-${String(n).padStart(6, '0')}`;
      const doc = {
        ...meta, household: hh, avenue: home.avenue, house: home.house, scope: s, amount: total, allocations, unallocated: extra,
        status: 'confirmed', receiptNo, confirmedBy: by, confirmedAt: now, updatedAt: now,
      };
      const id = pending[s] || newId();
      if (pending[s]) t.patch(`payments/${id}`, doc); else t.create(`payments/${id}`, { ...doc, createdAt: now });
      out.push({ id, scope: s, amount: total, receiptNo });
    }
    t.set('counters/receipts', { value: n, updatedAt: now });
    return out;
  });
}

/** Creates a resident with a unique serial, their public profile and the serial index entry. */
export async function createResident(db, { household, avenue, house, name, phone, email = '', relationship = 'head', idNo = '' }) {
  const av = await db.get(`avenues/${avenue}`);
  const base = serialBase(av?.number || avenueNumber(avenue), phone, name);
  const rid = newId();
  return db.transaction(async (t) => {
    let serial = '';
    for (const suffix of ['', '2', '3', '4', '5', '6', '7', '8', '9']) {
      if (!(await t.get(`serials/${base}${suffix}`))) { serial = `${base}${suffix}`; break; }
    }
    if (!serial) throw new HttpError(409, 'Could not issue a unique serial number. Check the name and phone.');
    const now = new Date();
    t.create(`serials/${serial}`, { rid, household, createdAt: now });
    t.create(`residents/${rid}`, { serial, name, phone, email, idNo, avenue, household, house, relationship, active: true, photo: '', createdAt: now });
    t.set(`profiles/${rid}`, { name, photo: '', avenue, house, household, relationship, role: 'resident', official: false, about: '', active: true, createdAt: now });
    return { rid, serial };
  });
}
