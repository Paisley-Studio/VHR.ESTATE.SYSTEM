// Opening balances: what each household brought into the system's first year, per account (estate kitty
// and avenue levy). Negative = owed (arrears brought forward), positive = paid ahead (credit), the same
// sign as the registers' "Opening bal." column.
//
//   GET  /admin/opening-balances            every household's opening balances, the year and the lock
//   POST /admin/opening-balances            save changes: { changes: [{ household, estate?, avenue? }], reason }
//   POST /admin/opening-balances/lock       lock them (Finance / estate team). Unlocking is in Site security.
//
// How an opening balance is kept in the books (the same records the import from the registers made):
//   arrears → one "brought forward" bill per account, dated December of the year before (carried: true);
//   credit  → households/{id}.openingCredit[account], also added to the household's spendable credit.
// Later years need no opening balances: each year's closing balance is carried into the next one by the
// registers and statements themselves (reports.js / statement.js).
//
// Once Finance is happy with the figures they lock them (settings/security.openingLocked): this page
// becomes read-only and the server refuses every change to brought-forward bills until an administrator
// unlocks them in Console → Site security. Every change is in the activity log with the reason given.
import { HttpError } from '../lib/http.js';
import { text, localMonth, money, auditEntry } from '../lib/util.js';
import { scopeOf } from '../lib/ledger.js';

const r2 = (x) => Math.round(x * 100) / 100;
const sum = (list, fn) => r2(list.reduce((s, x) => s + (Number(fn(x)) || 0), 0));
const stateOf = (amount, paid) => (paid >= amount ? 'paid' : paid > 0 ? 'partial' : 'unpaid');
const creditKey = (scope) => (scope === 'avenue' ? 'creditAvenue' : 'creditEstate');
const SCOPES = ['estate', 'avenue'];
const bfId = (year, hid, scope) => `${year - 1}-12_${hid}_${scope === 'avenue' ? 'bf-avenue' : 'sp-bf-estate'}`;

/** The opening-balance lock (settings/security). */
export async function openingLock(db) {
  const s = await db.get('settings/security').catch(() => null);
  return { locked: s?.openingLocked === true, by: s?.openingLockedBy || '', at: s?.openingLockedAt || null };
}
/** Throws when opening balances are locked. Used by every route that can change brought-forward bills. */
export async function assertOpeningOpen(db) {
  if ((await openingLock(db)).locked) throw new HttpError(423, 'Opening balances are locked. An estate administrator can unlock them in Console → Site security.');
}

/** The first year of the books: the year after the brought-forward bills (seeded as December of 2025). */
function firstYear(carried) {
  const p = carried.map((b) => b.period).filter(Boolean).sort()[0];
  if (!p) return Number(localMonth().slice(0, 4));
  return Number(p.slice(0, 4)) + (p.endsWith('-12') ? 1 : 0);
}

/** A household's opening balance in one account, from its records. */
const openingOf = (home, carried, scope) => r2((Number(home.openingCredit?.[scope]) || 0) - sum(carried.filter((b) => scopeOf(b.type) === scope), (b) => b.amount));

/**
 * Sets a household's opening balances in one transaction, keeping the books consistent: the brought-
 * forward bill takes the arrears (money already paid on a bill that shrinks becomes credit), opening
 * credit moves the spendable credit by the same amount, and spendable credit then pays the oldest unpaid
 * bills of that account. Returns what changed.
 */
async function applyOpening(db, hid, targets, year, user, reason) {
  return db.transaction(async (t) => {
    const home = await t.get(`households/${hid}`);
    if (!home) throw new HttpError(404, 'Household not found.');
    const bills = await t.query('bills', [['household', '==', hid]]);
    const now = new Date();
    const oc = { estate: Number(home.openingCredit?.estate) || 0, avenue: Number(home.openingCredit?.avenue) || 0 };
    const homePatch = {}; const changes = [];
    for (const scope of SCOPES) {
      if (targets[scope] === undefined) continue;
      const target = r2(targets[scope]);
      const mine = bills.filter((b) => scopeOf(b.type) === scope);
      const carried = mine.filter((b) => b.carried);
      const before = openingOf({ openingCredit: oc }, carried, scope);
      if (target === before) continue;
      const arrears = target < 0 ? -target : 0;
      const newCredit = target > 0 ? target : 0;
      const ck = creditKey(scope);
      // Opening credit is spendable: the household's credit moves by the same amount. If part of it was
      // already used on bills it cannot be taken back here; that part is reported so it can be checked.
      let credit = r2((Number(home[ck]) || 0) + newCredit - oc[scope]);
      let shortfall = 0;
      if (credit < 0) { shortfall = -credit; credit = 0; }
      oc[scope] = newCredit;
      // One brought-forward bill holds the arrears; any other brought-forward bills in the account go to 0.
      const primary = carried.find((b) => b.id === bfId(year, hid, scope)) || carried[0] || null;
      for (const b of carried) {
        const amount = b === primary ? arrears : 0;
        if (amount === b.amount) continue;
        if (amount === 0 && !(b.paid > 0)) { t.delete(`bills/${b.id}`); b.amount = 0; continue; }
        const paid0 = b.paid || 0;
        let paid = paid0;
        if (paid > amount) { credit = r2(credit + paid - amount); paid = amount; } else { const use = Math.min(credit, r2(amount - paid)); paid = r2(paid + use); credit = r2(credit - use); }
        t.patch(`bills/${b.id}`, { amount, paid, status: stateOf(amount, paid), updatedAt: now, editedBy: user.name, editedAt: now, editNote: reason, original: b.original || { amount: b.amount, paid: paid0 } });
        b.amount = amount; b.paid = paid;
      }
      if (!primary && arrears > 0) {
        const paid = Math.min(credit, arrears); credit = r2(credit - paid);
        t.create(`bills/${bfId(year, hid, scope)}`, {
          household: hid, avenue: home.avenue, house: home.house, period: `${year - 1}-12`, type: scope === 'avenue' ? 'avenue' : 'special',
          label: `Balance brought forward from ${year - 1}`, amount: arrears, paid, status: stateOf(arrears, paid), carried: true,
          dueDate: `${year - 1}-12-31`, createdAt: now, addedBy: user.name, editNote: reason,
        });
      }
      // Spendable credit pays the account's unpaid bills, oldest month first.
      for (const b of mine.filter((x) => !x.carried && (x.paid || 0) < x.amount).sort((x, y) => x.period.localeCompare(y.period))) {
        if (credit <= 0) break;
        const take = Math.min(credit, r2(b.amount - (b.paid || 0)));
        const paid = r2((b.paid || 0) + take); credit = r2(credit - take);
        t.patch(`bills/${b.id}`, { paid, status: stateOf(b.amount, paid), updatedAt: now });
      }
      homePatch[ck] = credit;
      changes.push({ scope, before, after: target, shortfall });
    }
    if (changes.length) t.patch(`households/${hid}`, { ...homePatch, openingCredit: oc, updatedAt: now });
    return { home, changes };
  });
}

const signed = (n) => (n < 0 ? `${money(-n)} owed` : n > 0 ? `${money(n)} credit` : 'nil');
const amountOrSkip = (v) => {
  if (v === undefined || v === null || v === '') return undefined;
  const n = Number(v);
  if (!Number.isFinite(n) || Math.abs(n) > 1e8) throw new HttpError(400, 'Opening balances must be amounts in KES.');
  return r2(n);
};

export default function register(add) {
  add('GET', '/admin/opening-balances', async ({ db }) => {
    const [homes, carried, avenues, lock] = await Promise.all([
      db.query('households', []), db.query('bills', [['carried', '==', true]]), db.query('avenues', []), openingLock(db),
    ]);
    const byHome = {};
    for (const b of carried) (byHome[b.household] ||= []).push(b);
    const levyOn = Object.fromEntries(avenues.map((a) => [a.id, Number(a.levy) > 0]));
    const rows = homes.filter((h) => h.status !== 'moved_out').map((h) => {
      const c = byHome[h.id] || [];
      const estate = openingOf(h, c, 'estate'); const avenue = openingOf(h, c, 'avenue');
      return { id: h.id, house: h.house, avenue: h.avenue, name: h.headName || h.sheetName || '', serial: h.headSerial || '', estate, avenueBal: avenue, hasAvenue: Boolean(levyOn[h.avenue] || avenue) && !h.noAvenueLevy };
    });
    return { year: firstYear(carried), lock, rows };
  }, { estate: true });

  add('POST', '/admin/opening-balances', async ({ db, body, user }) => {
    await assertOpeningOpen(db);
    const reason = text(body.reason, 200);
    if (!reason) throw new HttpError(400, 'Say why you are setting these balances (it goes in the activity log).');
    const list = Array.isArray(body.changes) ? body.changes.slice(0, 2000) : [];
    if (!list.length) throw new HttpError(400, 'Nothing to change.');
    const year = firstYear(await db.query('bills', [['carried', '==', true]]));
    const done = []; const failed = []; const shortfalls = [];
    for (const c of list) {
      const hid = text(c.household, 40);
      try {
        const targets = { estate: amountOrSkip(c.estate), avenue: amountOrSkip(c.avenue) };
        const { home, changes } = await applyOpening(db, hid, targets, year, user, reason);
        if (!changes.length) continue;
        done.push(hid);
        changes.filter((x) => x.shortfall > 0).forEach((x) => shortfalls.push({ household: hid, house: home.house, scope: x.scope, amount: x.shortfall }));
        await db.commit([db.write.set(...auditEntry(user, 'update', 'households', hid, `Opening balance for House ${home.house} (${home.avenue}) into ${year}: ${changes.map((x) => `${x.scope} ${signed(x.before)} → ${signed(x.after)}`).join(', ')} · ${reason}`))]);
      } catch (err) { failed.push({ household: hid, error: err.message }); }
    }
    return { ok: true, saved: done.length, failed, shortfalls };
  }, { estate: true });

  add('POST', '/admin/opening-balances/lock', async ({ db, user }) => {
    const cur = await db.get('settings/security').catch(() => null);
    if (cur?.openingLocked) return { ok: true, locked: true };
    const now = new Date();
    await db.commit([
      db.write.merge('settings/security', { openingLocked: true, openingLockedBy: user.name, openingLockedAt: now, updatedAt: now, updatedBy: user.name }),
      db.write.set(...auditEntry(user, 'update', 'settings', 'security', 'Opening balances LOCKED (read-only until an administrator unlocks them)')),
    ]);
    return { ok: true, locked: true };
  }, { estate: true });
}
