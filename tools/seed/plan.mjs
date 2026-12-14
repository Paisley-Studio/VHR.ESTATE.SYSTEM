// Builds the estate register and ledgers from the committee's spreadsheets in /DB:
//
//   DB/Monthly Contributions 2026.xlsx
//     Main estate kitty, KES 1,000 per house per month. Columns: name, avenue, phone, balance b/f 2025,
//     then for each month Jan–Oct 2026 the amount paid and the running balance (positive = owed,
//     negative = paid ahead), then the Cabro fund and the ground-breaking fee (one-off, by month).
//   DB/SECURITY KITTY MEMBERS CONTRIBUTIONS_OCT_NOV2026_Sharing.xlsx, sheet "2026"
//     8th Avenue security kitty, KES 500 per member per month: balance b/f 2025, paid Jan–Dec 2026,
//     and the balance 2024–26 (owed through November 2026).
//
// The sheets' arithmetic is the truth. The contributions register's own formulas are
//   Feb balance = Bal-25 + 2,000 − Jan paid − Feb paid;  each later month = previous + 1,000 − paid,
// and the kitty's: Bal.2024-26 = Bal-2025 − paid in 2026 + 500 × 11 (Jan–Nov). So every household is
// billed its 2025 balance brought forward plus one levy per month from the month it joined (worked out
// from its balances), and every amount in a month column becomes a payment received in that month.
// The month-end balances then equal the sheet's, month by month. The one balance the treasurer
// corrected by hand (a jump no levy explains) is kept as a visible register correction in that month.
// Payments clear the year's months oldest first, then the balance brought forward (as settle() does),
// so a resident who paid every month sees every month paid even with old arrears. The Cabro fund is
// not a levy: it goes to a project. November 2026's estate levy is billed on top of the register
// (which ends in October), so balances run to November like the kitty's.
//
// Pure: reads the files, returns a plan. tools/seed-db.mjs writes it to Firestore.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as XLSX from '../../public/vendor/sheetjs/xlsx.mjs';
import { kePhone, serialBase } from '../../worker/src/lib/util.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const MAIN_FILE = path.join(ROOT, 'DB', 'Monthly Contributions 2026.xlsx');
export const KITTY_FILE = path.join(ROOT, 'DB', 'SECURITY KITTY MEMBERS CONTRIBUTIONS_OCT_NOV2026_Sharing.xlsx');

const ESTATE_LEVY = 1000;
const AVENUE8_LEVY = 500;
const MONTHS = ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10'];
// Main sheet column indexes (0-based): paid in month, running balance after month.
const PAID_COL = { '2026-01': 4, '2026-02': 5, '2026-03': 6, '2026-04': 7, '2026-05': 10, '2026-06': 12, '2026-07': 14, '2026-08': 16, '2026-09': 18, '2026-10': 20 };
const BAL_COL = { '2026-02': 9, '2026-03': 8, '2026-04': 11, '2026-05': 13, '2026-06': 15, '2026-07': 17, '2026-08': 19, '2026-09': 21, '2026-10': 22 };
const CABRO_COL = 23;
const GROUND_COL = (m) => 24 + MONTHS.indexOf(m);
const NOW = '2026-11'; // balances run to this month: November's estate levy is billed on top of the register (which ends in October)
const monthName = (p) => new Date(`${p}-15T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
const KITTY_MONTHS = ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];

export const ordinal = (k) => `${k}${[11, 12, 13].includes(k % 100) ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' })[k % 10] || 'th'}`;
const blank = (v) => v === '' || v === null || v === undefined;
const n = (v) => (blank(v) ? 0 : Number(v) || 0);
const r2 = (x) => Math.round(x * 100) / 100;
const lastDay = (p) => { const d = new Date(`${p}-01T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return d.toISOString().slice(0, 10); };

function sheet(file, name) {
  const wb = XLSX.read(fs.readFileSync(file));
  return XLSX.utils.sheet_to_json(wb.Sheets[name || wb.SheetNames[0]], { header: 1, defval: '' });
}

/** "0791799937/'0733444436", 716722554, "61 470160932 /0715127803" → ['+254791799937', …] (Kenyan numbers only). */
export function phonesOf(v) {
  return [...new Set(String(v ?? '').split(/[\/,;]| {2,}/).map((x) => kePhone(x.replace(/[^\d+]/g, ''))).filter(Boolean))];
}
const titleCase = (s) => String(s).trim().replace(/\s+/g, ' ').toLowerCase().replace(/(^|[\s\-'/.(])([a-z])/g, (m, a, b) => a + b.toUpperCase());
/** "SLESSOR ACHIENG/FRANCIS ODOUR" → ['Slessor Achieng', 'Francis Odour'] */
const namesOf = (v) => String(v).replace(/\r?\n/g, ' ').split('/').map((x) => titleCase(x)).filter((x) => x.replace(/[^A-Za-z]/g, '').length > 1);

// 8th Avenue security kitty members → the same household in the main register. Phone matches are found
// automatically; these were checked by hand (same person, phone typed differently in one of the sheets).
const KITTY_BY_NAME = {
  'Florence Chepkwony': 'FLORENCE CHEPKWONY',
  'Peter Marigi Kamau': 'PETER MARIGI',
  'Victor Amata': 'VICTOR AMATA',
  'Joy Mrima': 'JOY NIMANDE MRIMA',
  'Samuel Wanji Kiarie': 'SAMUEL KIARIE WANJII', // the main sheet has his number on Joy Mrima's row
  'George Wachira': 'GEORGE WACHIRA',
  'Eunice Sony': 'EUNICE ZONI',
  'Anthony NgarI': 'ANTHONY KARIUKI NGARI',
  'Dobson Mabeya/Rose': 'DOBSON MABEYA/ROSE KEMUNTO',
  'Kuany Chol Anyieth': 'KUANY CHOL ANYIETH/ Victor Okello',
  'Alexander Mumo/ Sheila Kiganka': 'Alexander Muteti/ Sheila Kiganka',
};
const NOT_BY_PHONE = new Set(['Samuel Wanji Kiarie']);

/**
 * A running ledger for one account (estate or avenue) of one household: bills, payments allocated
 * exactly as the Worker's settle() does (this year's months, oldest first, then the balance brought
 * forward from earlier years), and credit (money paid ahead) that later bills consume.
 */
function ledger(scope) {
  const bills = []; const payments = []; let credit = 0;
  const open = () => bills.filter((b) => b.paid < b.amount).sort((a, b) => Number(Boolean(a.carried)) - Number(Boolean(b.carried)) || a.period.localeCompare(b.period) || a.order - b.order);
  return {
    bills, payments,
    get credit() { return credit; },
    bill(b) {
      const bill = { ...b, paid: 0, order: bills.length };
      if (credit > 0) { const take = Math.min(credit, bill.amount); bill.paid = take; credit = r2(credit - take); }
      bills.push(bill); return bill;
    },
    addCredit(x) { credit = r2(credit + x); },
    pay(p) {
      let left = p.amount; const allocations = [];
      for (const b of open()) {
        if (left <= 0) break;
        const take = Math.min(left, r2(b.amount - b.paid));
        b.paid = r2(b.paid + take); left = r2(left - take);
        allocations.push({ billKey: b.key, type: b.type, label: b.label, period: b.period, amount: take });
      }
      if (left > 0) credit = r2(credit + left);
      payments.push({ ...p, scope, allocations, unallocated: left });
    },
    balance() { return r2(bills.reduce((s, b) => s + b.amount - b.paid, 0) - credit); },
  };
}

export function buildPlan() {
  const issues = []; const warn = (m) => issues.push(m); const notes = []; const cabro = [];
  const main = sheet(MAIN_FILE, 'Sheet1');

  // ── Households from the main register ──────────────────────────────────
  const homes = [];
  let lastAvenue = 0;
  for (let i = 2; i < main.length; i++) {
    const r = main[i];
    const rawName = String(r[0] || '').trim();
    if (!rawName) continue;
    if (/^(annual plot trading|monthly total)/i.test(rawName)) break;
    let av = Number(r[1]);
    if (!av) { av = lastAvenue; warn(`Row ${i + 1} "${rawName.trim()}" has no avenue in the sheet; placed on ${ordinal(av)} Avenue (the rows around it).`); }
    lastAvenue = av;
    homes.push({ row: i + 1, rawName, avenue: av, raw: r });
  }
  // The bottom block: plot trading fees and money whose payer is unknown.
  const otherIncome = [];
  const start = main.findIndex((r) => /^annual plot trading/i.test(String(r[0])));
  for (let i = start + 1; i < main.length; i++) {
    const r = main[i]; const name = String(r[0] || '').trim();
    if (!name || /^monthly total/i.test(name)) continue;
    const label = /mpesa|eft|transfer/i.test(name) ? 'Unidentified payment' : 'Annual plot trading fee';
    for (const m of MONTHS) { const a = n(r[PAID_COL[m]]); if (a) otherIncome.push({ name: titleCase(name), label, period: m, amount: a }); }
    if (n(r[CABRO_COL])) cabro.push({ name: titleCase(name), avenue: null, house: '', amount: n(r[CABRO_COL]) });
    for (const m of MONTHS) { const a = n(r[GROUND_COL(m)]); if (a) otherIncome.push({ name: titleCase(name), label: 'Ground breaking fee', period: m, amount: a }); }
  }
  const totalsRow = main.find((r) => /^monthly total/i.test(String(r[0])));

  // ── People, serials, households ─────────────────────────────────────────
  const avCount = {}; const serials = new Set();
  const issueSerial = (avNo, phone, name) => {
    const base = serialBase(avNo, phone, name);
    for (const s of ['', '2', '3', '4', '5', '6', '7', '8', '9']) if (!serials.has(base + s)) { serials.add(base + s); return base + s; }
    throw new Error(`No free serial for ${name}`);
  };
  const households = homes.map((h) => {
    avCount[h.avenue] = (avCount[h.avenue] || 0) + 1;
    const names = namesOf(h.rawName); const phones = phonesOf(h.raw[2]);
    return { key: `m${h.row}`, row: h.row, avenue: h.avenue, house: String(avCount[h.avenue]), names, phones, rawName: h.rawName, rawPhone: String(h.raw[2] ?? ''), raw: h.raw, estate: true, kitty: null };
  });

  // ── 8th Avenue security kitty ───────────────────────────────────────────
  const kitty = sheet(KITTY_FILE, '2026');
  const av8 = households.filter((h) => h.avenue === 8);
  for (let i = 2; i < kitty.length; i++) {
    const r = kitty[i]; const name = String(r[0] || '').trim();
    if (!name || /^total$/i.test(name)) continue;
    if (typeof r[2] === 'number' && !name) continue;
    const phones = phonesOf(r[1]);
    let home = !NOT_BY_PHONE.has(name) && phones.length ? av8.find((h) => h.phones.some((p) => phones.includes(p))) : null;
    if (!home && KITTY_BY_NAME[name]) home = av8.find((h) => h.rawName.trim() === KITTY_BY_NAME[name]);
    const entry = { row: i + 1, name, phones, raw: r };
    if (home) {
      if (home.kitty) warn(`Kitty row ${i + 1} "${name}" matches a household that already has a kitty row.`);
      home.kitty = entry;
      // A phone the kitty has that the register lacks belongs to the same household.
      for (const p of phones) if (!home.phones.includes(p)) home.phones.push(p);
    } else {
      avCount[8] += 1;
      households.push({ key: `k${i + 1}`, row: null, avenue: 8, house: String(avCount[8]), names: namesOf(name.replace(/^Mr\.? & Mrs\.? /i, 'Mr & Mrs ')), phones, rawName: name, rawPhone: String(r[1] ?? ''), raw: null, estate: false, kitty: entry });
    }
  }

  // ── Ledgers ─────────────────────────────────────────────────────────────
  const plan = [];
  for (const h of households) {
    const avNo = h.avenue;
    const people = h.names.map((nm, i) => ({ name: nm, phone: h.phones[i] || (i === 0 ? '' : ''), relationship: i === 0 ? 'head' : 'other' }));
    if (!people.length) people.push({ name: titleCase(h.rawName), phone: '', relationship: 'head' });
    // One name, several phones: all of them reach the account holder. Two names, one phone: the
    // second person is listed in the household without a serial of their own.
    const head = people[0];
    head.altPhones = h.phones.filter((p) => p !== head.phone && !people.some((x) => x !== head && x.phone === p));
    if (!head.phone && h.phones[0]) head.phone = h.phones[0];
    const residents = people.filter((p) => p.relationship === 'head' || p.phone).map((p) => ({ ...p, altPhones: p.altPhones || [], serial: issueSerial(avNo, p.phone, p.name) }));
    const family = people.filter((p) => p.relationship !== 'head' && !p.phone).map((p) => ({ name: p.name, relationship: 'other' }));
    if (!head.phone) warn(`${ordinal(avNo)} Avenue house ${h.house} "${head.name}": no phone number in the sheets, so they cannot activate by SMS until the office adds one.`);

    const est = ledger('estate'); const ave = ledger('avenue');
    const adjustments = []; const months = { estate: [], avenue: [] };
    if (h.estate) {
      // The sheet's own formulas: Feb balance = Bal-25 + 2,000 − Jan − Feb paid; every later month's
      // balance = previous balance + 1,000 − paid that month. Households that joined during the year
      // start later (their earlier balance cells are empty or set to 0 by hand).
      const r = h.raw;
      const bf = n(r[3]);
      const paid = Object.fromEntries(MONTHS.map((m) => [m, n(r[PAID_COL[m]])]));
      const sheetBal = Object.fromEntries(MONTHS.map((m) => [m, BAL_COL[m] === undefined || blank(r[BAL_COL[m]]) ? null : n(r[BAL_COL[m]])]));
      const final = sheetBal['2026-10'];
      const totalPaid = MONTHS.reduce((s, m) => s + paid[m], 0);
      let billed = []; let correction = 0; let corrMonth = '';
      if (final === null) {
        if (totalPaid || bf) warn(`${h.rawName}: no balance in the sheet but money recorded.`);
      } else {
        const charged = r2(final - bf + totalPaid);
        const k = charged / ESTATE_LEVY;
        if (Number.isInteger(k) && k >= 0 && k <= MONTHS.length) billed = MONTHS.slice(MONTHS.length - k);
        else {
          // The balances cannot be explained by monthly levies alone: the treasurer corrected a
          // balance by hand. Bill every month the household was on the register and keep the
          // difference as a visible correction in the month where the sheet's balance jumps.
          const startIdx = !blank(r[3]) ? 0 : Math.max(0, MONTHS.findIndex((m) => sheetBal[m] !== null) - (sheetBal['2026-02'] !== null ? 1 : 0));
          billed = MONTHS.slice(startIdx);
          correction = r2(charged - billed.length * ESTATE_LEVY);
          let run = bf;
          for (const m of MONTHS) {
            run = r2(run + (billed.includes(m) ? ESTATE_LEVY : 0) - paid[m]);
            if (sheetBal[m] !== null && r2(sheetBal[m] - run) === correction) { corrMonth = m; break; }
          }
          corrMonth ||= '2026-10';
        }
      }
      if (bf > 0) est.bill({ key: 'bf-estate', period: '2025-12', type: 'special', carried: true, label: 'Balance brought forward from 2025', amount: bf, due: '2025-12-31' });
      if (bf < 0) est.addCredit(-bf);
      const mismatches = [];
      let run = bf;
      for (const m of [...MONTHS, NOW]) {
        if (m === NOW || billed.includes(m)) est.bill({ key: `${m}_estate`, period: m, type: 'estate', label: 'Estate levy', amount: ESTATE_LEVY, due: `${m}-10` });
        const a = m === NOW ? 0 : paid[m];
        if (a > 0) est.pay({ period: m, amount: a, method: 'register', note: `Recorded in the 2026 contributions register under ${monthName(m)}` });
        if (correction && m === corrMonth) {
          if (correction < 0) est.pay({ period: m, amount: -correction, method: 'adjustment', note: `The treasurer corrected the balance by hand in the ${monthName(m)} column of the 2026 contributions register (KES ${(-correction).toLocaleString()} less owed).` });
          else est.bill({ key: `${m}_adj`, period: m, type: 'special', label: `Balance correction in the register (${monthName(m)})`, amount: correction, due: lastDay(m) });
          adjustments.push({ scope: 'estate', period: m, amount: correction });
        }
        if (m === NOW) break;
        run = r2(run + (billed.includes(m) ? ESTATE_LEVY : 0) - a + (m === corrMonth ? correction : 0));
        months.estate.push({ period: m, paid: a, balance: run, sheet: sheetBal[m] });
        if (sheetBal[m] !== null && sheetBal[m] !== run) mismatches.push(`${monthName(m)}: sheet ${sheetBal[m]}, ours ${run}`);
      }
      if (final !== null && run !== final) warn(`${h.rawName}: October balance ${run} ≠ sheet ${final}`);
      if (mismatches.length) notes.push(`${ordinal(avNo)} Avenue house ${h.house} ${titleCase(h.rawName)}: levy starts ${billed[0] ? monthName(billed[0]) : '-'}; the sheet's earlier balance cells were later overridden by hand (${mismatches.join('; ')}). October matches.`);
      h.estateSheetBalance = final; h.estateBf = bf;
      // Ground-breaking fees: one-off, kept out of the monthly levy, each with its own receipt.
      for (const m of MONTHS) {
        const a = n(r[GROUND_COL(m)]); if (!(a > 0)) continue;
        const b = { key: `${m}_sp-ground`, period: m, type: 'special', label: 'Ground breaking fee', amount: a, paid: a, order: 99, oneOff: true };
        est.bills.push(b);
        est.payments.push({ period: m, amount: a, method: 'register', note: `Ground breaking fee, recorded in the 2026 contributions register under ${monthName(m)}`, scope: 'estate', allocations: [{ billKey: b.key, type: 'special', label: b.label, period: m, amount: a }], unallocated: 0, oneOff: true });
      }
      if (n(r[CABRO_COL]) > 0) cabro.push({ name: titleCase(h.rawName), avenue: avNo, house: h.house, amount: n(r[CABRO_COL]) });
    }

    if (h.kitty) {
      // The kitty sheet's formula: Bal.2024-26 = Bal-2025 − paid in 2026 + 5,500 (KES 500 × Jan–Nov).
      const r = h.kitty.raw;
      const bf = n(r[2]); const finalCell = r[16];
      const paid = Object.fromEntries(KITTY_MONTHS.map((m, i) => [m, n(r[3 + i])]));
      const totalPaid = KITTY_MONTHS.reduce((s, m) => s + paid[m], 0);
      const final = blank(finalCell) ? (!bf && !totalPaid ? 0 : null) : n(finalCell);
      if (final === null) warn(`Kitty "${h.kitty.name}": no balance in the sheet.`);
      const charged = r2((final ?? 0) - bf + totalPaid);
      const k = charged / AVENUE8_LEVY;
      if (!Number.isInteger(k) || k < 0 || k > KITTY_MONTHS.length) warn(`Kitty "${h.kitty.name}": charges ${charged} are not whole months of KES 500.`);
      const billed = KITTY_MONTHS.slice(KITTY_MONTHS.length - Math.max(0, Math.min(KITTY_MONTHS.length, Math.floor(k))));
      if (billed.length && billed.length < KITTY_MONTHS.length) notes.push(`8th Avenue kitty "${h.kitty.name}": billed from ${monthName(billed[0])} (joined during the year).`);
      if (bf > 0) ave.bill({ key: 'bf-avenue', period: '2025-12', type: 'avenue', carried: true, label: 'Security kitty balance brought forward (2024–2025)', amount: bf, due: '2025-12-31' });
      if (bf < 0) ave.addCredit(-bf);
      let run = bf;
      for (const m of KITTY_MONTHS) {
        if (billed.includes(m)) ave.bill({ key: `${m}_avenue`, period: m, type: 'avenue', label: '8th Avenue security levy', amount: AVENUE8_LEVY, due: `${m}-10` });
        if (paid[m] > 0) ave.pay({ period: m, amount: paid[m], method: 'register', note: `Recorded in the 8th Avenue security kitty register under ${monthName(m)} (paid to 0722802532)` });
        run = r2(run + (billed.includes(m) ? AVENUE8_LEVY : 0) - paid[m]);
        months.avenue.push({ period: m, paid: paid[m], balance: run, sheet: null });
      }
      if (ave.balance() !== (final ?? 0)) warn(`Kitty "${h.kitty.name}": balance ${ave.balance()} ≠ sheet ${final}`);
      h.avenueSheetBalance = final ?? 0; h.avenueBf = bf;
    }

    plan.push({
      key: h.key, avenue: h.avenue, avenueId: `av${String(h.avenue).padStart(2, '0')}`, house: h.house, sheetRow: h.row, kittyRow: h.kitty?.row || null,
      sheetName: h.rawName.trim(), sheetPhone: h.rawPhone, onEstateRegister: h.estate, inAvenueKitty: Boolean(h.kitty),
      residents, family, months, opening: { estate: h.estateBf ?? 0, avenue: h.avenueBf ?? 0 },
      // estate.sheet: the October balance in the register; estate.balance: ours, which also includes November's levy.
      estate: { bills: est.bills, payments: est.payments, credit: est.credit, balance: h.estate ? est.balance() : 0, sheet: h.estateSheetBalance ?? null },
      avenueLevy: { bills: ave.bills, payments: ave.payments, credit: ave.credit, balance: h.kitty ? ave.balance() : 0, sheet: h.avenueSheetBalance ?? null },
      adjustments,
    });
  }

  // ── Cross-checks against the sheets' own totals rows ────────────────────
  const checks = [];
  const regular = (p) => p.method === 'register' && !p.oneOff;
  if (totalsRow) {
    for (const m of MONTHS) {
      const ours = plan.reduce((s, h) => s + h.estate.payments.filter((p) => p.period === m && regular(p)).reduce((x, p) => x + p.amount, 0), 0)
        + otherIncome.filter((o) => o.period === m && !/ground/i.test(o.label)).reduce((s, o) => s + o.amount, 0);
      checks.push({ what: `Monthly kitty collections ${m}`, sheet: n(totalsRow[PAID_COL[m]]), ours });
    }
    checks.push({ what: 'Cabro fund', sheet: n(totalsRow[CABRO_COL]), ours: cabro.reduce((s, c) => s + c.amount, 0) });
    for (const m of MONTHS) checks.push({ what: `Ground breaking fees ${m}`, sheet: n(totalsRow[GROUND_COL(m)]), ours: plan.reduce((s, h) => s + h.estate.payments.filter((p) => p.period === m && p.oneOff).reduce((x, p) => x + p.amount, 0), 0) + otherIncome.filter((o) => o.period === m && o.label === 'Ground breaking fee').reduce((s, o) => s + o.amount, 0) });
  }
  const kTotal = kitty.find((r) => /^total$/i.test(String(r[0]).trim()));
  if (kTotal) KITTY_MONTHS.forEach((m, i) => checks.push({ what: `8th Avenue kitty ${m}`, sheet: n(kTotal[3 + i]), ours: plan.reduce((s, h) => s + h.avenueLevy.payments.filter((p) => p.period === m && regular(p)).reduce((x, p) => x + p.amount, 0), 0) }));
  // Every household's October balance (estate) and November balance (kitty) against the sheets.
  checks.push({ what: 'Estate register balances (October)', sheet: plan.reduce((s, h) => s + (h.estate.sheet ?? 0), 0), ours: plan.reduce((s, h) => s + (h.months.estate.at(-1)?.balance ?? 0), 0) });
  checks.push({ what: '8th Avenue kitty balances (November)', sheet: n(kTotal?.[16]), ours: plan.reduce((s, h) => s + h.avenueLevy.balance, 0) });

  return { households: plan, otherIncome, cabro, issues, notes, checks };
}
