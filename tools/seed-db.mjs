// Seeds Firestore with the estate register and 2026 ledgers built by tools/seed/plan.mjs.
//
//   node tools/seed-db.mjs --dry                         check the spreadsheets, write nothing
//   node tools/seed-db.mjs --emulator [--replace]        Firestore emulator on 127.0.0.1:8182 (project demo-vhr)
//   node tools/seed-db.mjs --live --sa <service-account.json> [--replace]
//
// Writes households, residents (+ serial numbers, chat profiles), bills, payments with receipt numbers,
// other estate income, the renamed avenues (1st … 10th Avenue) with their levies and payment details,
// and the estate payment details. Every document carries source: "import-2026"; --replace first deletes
// what an earlier import wrote (nothing else). No SMS is sent: residents activate themselves at /signin.
// Also writes DB/VHR-serial-numbers.csv for the office.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPlan, ordinal } from './seed/plan.mjs';
import { createFirestore } from '../worker/src/lib/firestore.js';
import { AVENUES, ESTATE_PAY_INFO, AVENUE8_PAY_INFO } from '../public/src/config/estate.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = 'import-2026';
const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const opt = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : ''; };

const plan = buildPlan();
const { households, otherIncome, cabro, issues, notes, checks } = plan;
const pad = (x, k = 3) => String(x).padStart(k, '0');
const hid = (h) => `${h.avenueId}-h${pad(h.house)}`;
const ridOf = (serial) => serial.toLowerCase().replace(/[^a-z0-9]/g, '');
const paidOn = (period) => new Date(`${period}-28T09:00:00+03:00`);

// ── Report ────────────────────────────────────────────────────────────────
const bad = checks.filter((c) => c.sheet !== c.ours);
const mismatched = households.filter((h) => (h.onEstateRegister && h.estate.sheet !== null && h.months.estate.at(-1)?.balance !== h.estate.sheet) || (h.inAvenueKitty && h.avenueLevy.balance !== h.avenueLevy.sheet));
console.log(`Households ${households.length} · residents ${households.reduce((s, h) => s + h.residents.length, 0)} · other income lines ${otherIncome.length}`);
console.log(`Sheet totals checked: ${checks.length - bad.length}/${checks.length} match${bad.length ? `; DIFFERENT: ${bad.map((c) => `${c.what} sheet ${c.sheet} vs ${c.ours}`).join('; ')}` : ''}`);
console.log(`Household balances that differ from the sheets: ${mismatched.length}`);
console.log(`Estate kitty owed at the end of October (register): KES ${households.reduce((s, h) => s + (h.months.estate.at(-1)?.balance ?? 0), 0).toLocaleString()} · with November billed: KES ${households.reduce((s, h) => s + h.estate.balance, 0).toLocaleString()}`);
console.log(`8th Avenue kitty owed (net, through November): KES ${households.reduce((s, h) => s + h.avenueLevy.balance, 0).toLocaleString()} · Cabro fund: ${cabro.length} contributors, KES ${cabro.reduce((s, c) => s + c.amount, 0).toLocaleString()}`);
if (notes.length) { console.log('Reconciliation notes:'); notes.forEach((x) => console.log(`  - ${x}`)); }
if (issues.length) { console.log('Notes:'); issues.forEach((i) => console.log(`  - ${i}`)); }
if (bad.length || mismatched.length) { console.error('Refusing to seed: the ledgers do not reproduce the sheets.'); process.exit(1); }

// CSV for the office (who has which serial).
const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
const csv = [['Avenue', 'House', 'Name', 'Relationship', 'Phone', 'Other phones', 'Serial number', 'Estate kitty balance to Nov 2026 (KES)', 'Estate balance end Oct 2026 in the register (KES)', '8th Avenue kitty balance to Nov 2026 (KES)', 'Name in the sheet']]
  .concat(households.flatMap((h) => h.residents.map((r) => [`${ordinal(h.avenue)} Avenue`, h.house, r.name, r.relationship === 'head' ? 'Account holder' : 'Co-owner / household', r.phone, r.altPhones.join(' '), r.serial, h.onEstateRegister ? h.estate.balance : 'not on estate register', h.onEstateRegister ? (h.estate.sheet ?? 0) : '', h.inAvenueKitty ? h.avenueLevy.balance : '', h.sheetName])))
  .map((row) => row.map(csvCell).join(',')).join('\r\n');
fs.writeFileSync(path.join(ROOT, 'DB', 'VHR-serial-numbers.csv'), `﻿${csv}\r\n`);
console.log('Wrote DB/VHR-serial-numbers.csv');
if (flag('--dry')) process.exit(0);

// ── Target ────────────────────────────────────────────────────────────────
let env;
if (flag('--emulator')) env = { FIREBASE_PROJECT_ID: 'demo-vhr', FIRESTORE_EMULATOR_HOST: '127.0.0.1:8182' };
else if (flag('--live')) {
  const sa = opt('--sa');
  if (!sa || !fs.existsSync(sa)) { console.error('Pass --sa <path to the service-account JSON>.'); process.exit(1); }
  const json = fs.readFileSync(sa, 'utf8');
  env = { FIREBASE_PROJECT_ID: JSON.parse(json).project_id, FIREBASE_SERVICE_ACCOUNT: json };
} else { console.error('Choose --dry, --emulator or --live --sa <file>.'); process.exit(1); }
const db = createFirestore(env, { raw: true }); // sees households set aside in Console → Data on show too
const w = db.write;
console.log(`Target: ${env.FIRESTORE_EMULATOR_HOST ? `emulator ${env.FIRESTORE_EMULATOR_HOST}` : 'LIVE'} project ${env.FIREBASE_PROJECT_ID}`);

async function commitAll(writes, label) {
  for (let i = 0; i < writes.length; i += 400) await db.commit(writes.slice(i, i + 400));
  console.log(`  ${label}: ${writes.length}`);
}

const existing = await db.query('households', [], { limit: 1 });
if (existing.length && !flag('--replace')) { console.error('Households already exist. Re-run with --replace to remove the previous import first.'); process.exit(1); }
if (flag('--replace')) {
  // Never throw away what people did in the live system since the last import.
  const [livePays, liveRes] = await Promise.all([db.query('payments', []), db.query('residents', [])]);
  const own = livePays.filter((p) => p.source !== SOURCE); const used = liveRes.filter((r) => r.activatedAt || r.lastLogin || r.source !== SOURCE);
  if ((own.length || used.length) && !flag('--force')) { console.error(`Refusing to replace: ${own.length} payment(s) made in the system and ${used.length} resident(s) who have signed in or were added by hand would be lost. Pass --force only if that is intended.`); process.exit(1); }
  for (const c of ['households', 'residents', 'profiles', 'serials', 'bills', 'payments', 'other_income', 'projects']) {
    const rows = await db.query(c, [['source', '==', SOURCE]]);
    await commitAll(rows.map((r) => w.delete(`${c}/${r.id}`)), `deleted ${c}`);
  }
}

const now = new Date();
const writes = { people: [], bills: [], payments: [], other: [] };

// Avenues: "1st Avenue" … "10th Avenue" (the tree names stay as an alias), each with its own levy.
for (const a of AVENUES) {
  const extra = a.number === 8
    ? { levy: 500, payTo: { method: 'phone', number: '0722802532', account: '', name: '' }, payInfo: AVENUE8_PAY_INFO }
    : {};
  writes.other.push(w.merge(`avenues/${a.id}`, { name: a.name, short: a.short, alias: a.alias, description: a.description, number: a.number, levy: a.levy, ...extra, updatedAt: now }));
  writes.other.push(w.merge(`chats/group_${a.id}`, { name: a.name }));
}
writes.other.push(w.merge('settings/estate', {
  levies: { estate: 1000, avenue: 0, dueDay: 10 },
  paybill: { number: '972900', accountHint: 'Account No. 03447780009' },
  bank: { name: 'Paybill 972900', accountName: 'Vigilance Homes Residents Association', account: '03447780009', branch: '' },
  payInfo: ESTATE_PAY_INFO, updatedAt: now,
}));

// Receipt numbers in date order across the whole estate.
const allPays = [];
for (const h of households) {
  const id = hid(h);
  const head = h.residents[0];
  const base = { avenue: h.avenueId, house: h.house, source: SOURCE };
  writes.people.push(w.set(`households/${id}`, {
    ...base, plot: '', ownership: 'owner', ownerName: '', headName: head.name, headRid: ridOf(head.serial), headSerial: head.serial,
    family: [
      ...h.residents.filter((r) => r.relationship !== 'head').map((r, i) => ({ id: `f${i + 1}`, name: r.name, relationship: 'other', phone: r.phone, rid: ridOf(r.serial), photo: '' })),
      ...h.family.map((f, i) => ({ id: `n${i + 1}`, name: f.name, relationship: 'other', phone: '', rid: '', photo: '' })),
    ],
    vehicles: [], emergency: [], moveIn: '', status: 'active',
    creditEstate: h.estate.credit, creditAvenue: h.avenueLevy.credit,
    // Money paid ahead before 2026 (a negative balance brought forward): it is not a payment of this year.
    openingCredit: { estate: Math.max(0, -h.opening.estate), avenue: Math.max(0, -h.opening.avenue) },
    noEstateLevy: !h.onEstateRegister, noAvenueLevy: h.avenue === 8 ? !h.inAvenueKitty : false,
    sheetName: h.sheetName, sheetRow: h.sheetRow, kittyRow: h.kittyRow, createdAt: now,
  }));
  for (const r of h.residents) {
    const rid = ridOf(r.serial);
    writes.people.push(
      w.set(`serials/${r.serial}`, { rid, household: id, source: SOURCE, createdAt: now }),
      w.set(`residents/${rid}`, { serial: r.serial, name: r.name, phone: r.phone, altPhones: r.altPhones, email: '', idNo: '', avenue: h.avenueId, household: id, house: h.house, relationship: r.relationship, active: true, photo: '', source: SOURCE, createdAt: now }),
      w.set(`profiles/${rid}`, { name: r.name, photo: '', avenue: h.avenueId, house: h.house, household: id, relationship: r.relationship, role: 'resident', official: false, about: '', active: true, source: SOURCE, createdAt: now }),
    );
  }
  for (const [acct, L] of [['estate', h.estate], ['avenue', h.avenueLevy]]) {
    const billId = (b) => `${b.period}_${id}_${b.key.replace(/^\d{4}-\d{2}_/, '').replace(/^bf-estate$/, 'sp-bf-estate').replace(/^adj$/, 'sp-adj')}`;
    const ids = Object.fromEntries(L.bills.map((b) => [b.key, billId(b)]));
    for (const b of L.bills) {
      writes.bills.push(w.set(`bills/${ids[b.key]}`, { ...base, household: id, period: b.period, type: b.type, label: b.label, amount: b.amount, paid: b.paid, ...(b.carried ? { carried: true } : {}), ...(b.oneOff ? { oneOff: true } : {}), status: b.paid >= b.amount ? 'paid' : b.paid > 0 ? 'partial' : 'unpaid', dueDate: b.due || `${b.period}-10`, createdAt: new Date(`${b.period}-01T08:00:00+03:00`) }));
    }
    L.payments.forEach((p, i) => allPays.push({
      id: `imp-${id}-${acct}-${pad(i + 1, 2)}`, at: paidOn(p.period), adjustment: p.method === 'adjustment',
      doc: {
        ...base, household: id, scope: acct, amount: p.amount, method: p.method, ref: '', note: p.note, receivedOn: '', receivedMonth: p.period, ...(p.oneOff ? { oneOff: true } : {}),
        allocations: p.allocations.map((a) => ({ billId: ids[a.billKey], type: a.type, label: a.label, period: a.period, amount: a.amount })), unallocated: p.unallocated,
        rid: ridOf(head.serial), payerName: head.name, serial: head.serial, phone: head.phone, status: 'confirmed',
        confirmedBy: acct === 'avenue' ? '8th Avenue security kitty register' : '2026 contributions register', confirmedAt: now, createdAt: paidOn(p.period), updatedAt: now,
      },
    }));
  }
}
allPays.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
let receipt = 0; let adj = 0;
for (const p of allPays) {
  p.doc.receiptNo = p.adjustment ? `VHR-ADJ-${pad(++adj, 4)}` : `VHR-RCP-${pad(++receipt, 6)}`;
  writes.payments.push(w.set(`payments/${p.id}`, p.doc));
}
writes.other.push(w.set('counters/receipts', { value: receipt, updatedAt: now }));
otherIncome.forEach((o, i) => writes.other.push(w.set(`other_income/imp-${pad(i + 1)}`, { scope: 'estate', name: o.name, label: o.label, period: o.period, amount: o.amount, date: paidOn(o.period).toISOString().slice(0, 10), source: SOURCE, createdAt: now })));
writes.other.push(w.set('projects/cabro-fund', {
  name: 'Cabro (paving) fund', avenue: 'all', status: 'ongoing', fundedBy: 'special', progress: 0,
  raised: cabro.reduce((s, c) => s + c.amount, 0),
  description: 'Contributions towards cabro paving, from the CABRO FUND column of the 2026 contributions register. Kept apart from the monthly estate levy.',
  contributions: cabro.map((c) => ({ name: c.name, avenue: c.avenue ? `${ordinal(c.avenue)} Avenue` : '', house: c.house, amount: c.amount })),
  source: SOURCE, createdAt: now, updatedAt: now,
}));
writes.other.push(w.set(`imports/${SOURCE}`, { files: ['Monthly Contributions 2026.xlsx', 'SECURITY KITTY MEMBERS CONTRIBUTIONS_OCT_NOV2026_Sharing.xlsx (sheet 2026)'], households: households.length, residents: households.reduce((s, h) => s + h.residents.length, 0), receipts: receipt, adjustments: adj, notes: [...issues, ...notes], balancesTo: '2026-11', allocation: 'months of the year first (oldest first), then the balance brought forward', at: now }));

await commitAll(writes.people, 'households, residents, serials, profiles');
await commitAll(writes.bills, 'bills');
await commitAll(writes.payments, 'payments');
await commitAll(writes.other, 'avenues, settings, other income, counters');
console.log(`Done. ${receipt} receipts (VHR-RCP-000001 … ${pad(receipt, 6)}), ${adj} register adjustments.`);
