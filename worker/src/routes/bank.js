// Estate bank statements (manual remittance, idea from BILLZ). The estate team uploads the estate bank
// account's statement; the browser reads the file into rows and the server:
//   1. saves the import (file link, totals) and every new line (duplicates from earlier imports skipped),
//   2. sets aside money going out and bank charges/interest,
//   3. matches each payment to a household: by serial number in the narration, then the phone number,
//      then the account holder's / resident's name,
//   4. waits for the team to allocate (one by one or all matched at once), assign the right household,
//      or exclude. Allocating applies the money to the household's estate bills through the same ledger
//      as every other payment (oldest bills first, receipt issued, any excess kept as estate credit).
// Collections: bank_imports/{id}, bank_txns/{hash of the line}. Server-only writes; estate team reads.
import { HttpError } from '../lib/http.js';
import { newId } from '../lib/firestore.js';
import { text, auditEntry, isDay, money, fileUrl, kePhone } from '../lib/util.js';
import { settle } from '../lib/ledger.js';
import { codesIn, runAgainst } from './recon.js';

const SKIP_WORDS = new Set(['MPESA', 'M-PESA', 'C2B', 'B2B', 'PAYMENT', 'PAYMENTS', 'FROM', 'TO', 'DEPOSIT', 'TRANSFER', 'REF', 'FT', 'INWARD', 'OUTWARD', 'RTGS', 'EFT', 'PESALINK', 'CASH', 'BY', 'VIA', 'PAYBILL', 'ACCOUNT', 'ACC', 'BANK', 'KCB', 'EQUITY', 'COOP', 'CO-OP', 'NCBA', 'ABSA', 'STANBIC', 'FAMILY', 'DTB', 'CHEQUE', 'CHQ', 'FUNDS', 'FOR', 'THE', 'AND', 'LEVY', 'LEVIES', 'ESTATE', 'VHR', 'VIGILANCE', 'HOMES', 'RESIDENCY', 'AGENT', 'MOBILE', 'ONLINE', 'APP', 'POS', 'ATM']);
const CHARGES = /\b(INTEREST|CHARGES?|FEES?|LEDGER|EXCISE|DUTY|TAX|COMMISSION|REVERSAL|REVERSED|SMS ALERT|MAINTENANCE FEE|WITHHOLDING)\b/i;
const round = (n) => Math.round((Number(n) || 0) * 100) / 100;

async function hash(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Everything needed to recognise a household from a bank narration. */
async function directory(db) {
  const [homes, people] = await Promise.all([db.query('households', []), db.query('residents', [['active', '==', true]])]);
  const live = new Map(homes.filter((h) => h.status !== 'moved_out').map((h) => [h.id, h]));
  const serials = new Map(); const phones = new Map(); const names = [];
  for (const r of people) {
    if (!live.has(r.household)) continue;
    if (r.serial) { serials.set(r.serial, r.household); serials.set(r.serial.replace(/-/g, ''), r.household); }
    if (r.phone) phones.set(String(r.phone).slice(-9), r.household);
    const words = String(r.name || '').toUpperCase().split(/\s+/).filter((w) => w.length >= 3);
    if (words.length) names.push({ hh: r.household, words, name: r.name });
  }
  return { live, serials, phones, names };
}

/** Best guess of who paid: { household, by, confidence, payerName, phone, serial, reason }. */
function match(dir, line) {
  const D = ` ${`${line.description} ${line.reference}`.toUpperCase().replace(/[^A-Z0-9+\- ]+/g, ' ')} `;
  const out = { household: '', by: '', confidence: '', payerName: '', phone: '', serial: '', reason: '' };
  const sm = /VHR[\s-]?(\d{2})[\s-]?(\d{2}[A-Z]{1,3}\d?)\b/.exec(D);
  if (sm) out.serial = `VHR-${sm[1]}-${sm[2]}`;
  const pm = /(?:\+?254|\b0)([71]\d{8})\b/.exec(D);
  if (pm) out.phone = kePhone(`0${pm[1]}`);
  // A name-like run of words (for display when nothing matches).
  out.payerName = (D.trim().split(/\s+/).filter((w) => /^[A-Z]{2,}$/.test(w) && !SKIP_WORDS.has(w)).slice(0, 4).join(' ')) || '';
  if (out.serial && dir.serials.has(out.serial)) return { ...out, household: dir.serials.get(out.serial), by: 'serial', confidence: 'high', reason: `Serial ${out.serial} in the narration` };
  if (out.phone && dir.phones.has(out.phone.slice(-9))) return { ...out, household: dir.phones.get(out.phone.slice(-9)), by: 'phone', confidence: 'high', reason: `Phone ${out.phone} belongs to a resident` };
  const scored = dir.names.map((n) => ({ ...n, hits: n.words.filter((w) => D.includes(` ${w} `)).length })).filter((n) => n.hits >= Math.min(2, n.words.length));
  const full = scored.filter((n) => n.hits === n.words.length);
  const pick = (list) => [...new Set(list.map((n) => n.hh))];
  for (const [list, conf] of [[full, 'medium'], [scored, 'low']]) {
    const hhs = pick(list);
    if (hhs.length === 1) { const n = list.find((x) => x.hh === hhs[0]); return { ...out, household: hhs[0], by: 'name', confidence: conf, payerName: n.name, reason: `Name ${n.name} in the narration` }; }
    if (hhs.length > 1) return { ...out, reason: `Name matches ${hhs.length} households: choose the right one` };
  }
  return { ...out, reason: out.serial ? `Serial ${out.serial} not found` : 'No serial, phone or resident name found: assign by hand' };
}

export default function register(add) {
  add('POST', '/admin/bank/import', async ({ db, body, user }) => {
    const rows = Array.isArray(body.rows) ? body.rows.slice(0, 3000) : [];
    if (!rows.length) throw new HttpError(400, 'No statement lines were found in the file.');
    const clean = rows.map((r) => ({
      date: isDay(r.date) ? r.date : '', description: text(r.description, 300), reference: text(r.reference, 60),
      credit: round(Math.max(0, Number(r.credit) || 0)), debit: round(Math.max(0, Number(r.debit) || 0)), balance: r.balance === '' || r.balance == null ? null : round(r.balance),
    })).filter((r) => r.date && (r.credit || r.debit));
    if (!clean.length) throw new HttpError(400, 'None of the lines had a valid date and amount.');
    const id = newId(); const now = new Date();
    const dir = await directory(db);
    const dates = clean.map((r) => r.date).sort();
    const known = new Set((await db.query('bank_txns', [['date', '>=', dates[0]], ['date', '<=', dates[dates.length - 1]]])).map((t) => t.id));
    const seen = new Set(); const writes = []; const lineIds = []; const tally = { lines: clean.length, added: 0, duplicates: 0, matched: 0, unmatched: 0, excluded: 0, credits: 0, debits: 0 };
    for (const r of clean) {
      const key = await hash([r.date, r.description, r.reference, r.credit, r.debit, r.balance ?? ''].join('|'));
      if (seen.has(key)) { tally.duplicates++; continue; }
      seen.add(key); lineIds.push(key); // the statement owns every line it shows, even one imported before
      if (known.has(key)) { tally.duplicates++; continue; }
      tally.credits = round(tally.credits + r.credit); tally.debits = round(tally.debits + r.debit);
      let doc = { ...r, codes: codesIn(r.description, r.reference), importId: id, createdAt: now };
      if (!r.credit) doc = { ...doc, status: 'excluded', reason: 'Money going out of the account' };
      else if (CHARGES.test(`${r.description} ${r.reference}`)) doc = { ...doc, status: 'excluded', reason: 'Bank charge, interest or reversal (not a levy payment)' };
      else {
        const m = match(dir, r);
        const h = m.household ? dir.live.get(m.household) : null;
        doc = { ...doc, payerName: m.payerName, phone: m.phone, serial: m.serial, household: m.household, avenue: h?.avenue || '', house: h?.house || '', matchBy: m.by, confidence: m.confidence, reason: m.reason, status: m.household ? 'matched' : 'unmatched' };
      }
      tally[doc.status === 'matched' ? 'matched' : doc.status === 'excluded' ? 'excluded' : 'unmatched']++;
      writes.push(db.write.create(`bank_txns/${key}`, doc)); tally.added++;
    }
    // Recorded even when every line was imported before: Finance reconciles against this document.
    const record = { fileUrl: fileUrl(body.fileUrl), fileName: text(body.fileName, 120), bank: text(body.bank, 60), from: dates[0], to: dates[dates.length - 1], ...tally, lineIds, by: user.name, createdAt: now };
    for (let i = 0; i < writes.length; i += 400) await db.commit(writes.slice(i, i + 400));
    await db.commit([db.write.create(`bank_imports/${id}`, record), db.write.set(...auditEntry(user, 'create', 'bank_imports', id, `Imported statement ${record.fileName || ''}: ${tally.added} new lines (${tally.matched} matched, ${tally.unmatched} to assign, ${tally.excluded} set aside), ${tally.duplicates} duplicates skipped`))]);
    // Payments residents sent for review are checked against this statement only (and the chosen dates).
    const recon = body.reconcile === false ? null : await runAgainst(db, { id, ...record }, { from: body.from || '', to: body.to || '' }).then((r) => r.tally).catch((e) => { console.error('reconcile', e); return null; });
    return { id, ...tally, recon };
  }, { estate: true });

  const one = async (db, id) => { const t = await db.get(`bank_txns/${text(id, 40)}`); if (!t) throw new HttpError(404, 'Statement line not found.'); return t; };

  async function allocate(db, user, t) {
    if (t.status === 'allocated') throw new HttpError(409, 'This line has already been allocated.');
    if (t.status === 'excluded') throw new HttpError(409, 'This line is set aside. Reopen it first.');
    if (t.status === 'claimed') throw new HttpError(409, 'A resident sent this payment for review: approve it under Review & reconcile.');
    if (!t.household || !t.credit) throw new HttpError(400, 'Choose the household first.');
    const h = await db.get(`households/${t.household}`);
    if (!h) throw new HttpError(404, 'Household not found.');
    await db.commit([db.write.merge(`bank_txns/${t.id}`, { status: 'allocating', updatedAt: new Date() })]);
    try {
      const head = h.headRid ? await db.get(`residents/${h.headRid}`) : null;
      const [res] = await settle(db, { hh: h.id, amount: t.credit, scope: 'estate', by: user.name, meta: { method: 'bank', ref: t.reference || `BANK-${t.id.slice(0, 8).toUpperCase()}`, receivedOn: t.date, note: t.description.slice(0, 200), bankTxn: t.id, rid: head?.id || '', payerName: t.payerName || head?.name || h.headName, serial: head?.serial || '', phone: t.phone || head?.phone || '' } });
      await db.commit([db.write.merge(`bank_txns/${t.id}`, { status: 'allocated', paymentId: res?.id || '', receiptNo: res?.receiptNo || '', allocatedBy: user.name, allocatedAt: new Date() })]);
      return res;
    } catch (e) {
      await db.commit([db.write.merge(`bank_txns/${t.id}`, { status: 'matched' })]).catch(() => {});
      throw e;
    }
  }

  add('POST', '/admin/bank/txns/:id/allocate', async ({ db, params, user }) => {
    const t = await one(db, params.id);
    const res = await allocate(db, user, t);
    await db.commit([db.write.set(...auditEntry(user, 'confirm', 'bank_txns', t.id, `Allocated bank credit ${money(t.credit)} (${t.date}) to House ${t.house}, receipt ${res?.receiptNo}`))]);
    return { receiptNo: res?.receiptNo };
  }, { estate: true });

  add('POST', '/admin/bank/allocate', async ({ db, body, user }) => {
    const importId = text(body.importId, 40);
    const ids = Array.isArray(body.ids) ? body.ids.slice(0, 300).map((x) => text(x, 40)) : null;
    const list = (ids ? (await Promise.all(ids.map((x) => db.get(`bank_txns/${x}`)))).filter((t) => t && t.status === 'matched') : await db.query('bank_txns', [['status', '==', 'matched'], ...(importId ? [['importId', '==', importId]] : [])], { limit: 300 }))
      .filter((t) => !body.highOnly || t.confidence === 'high').sort((a, b) => a.date.localeCompare(b.date));
    let done = 0; let total = 0; const failed = [];
    for (const t of list) { try { await allocate(db, user, t); done++; total = round(total + t.credit); } catch (e) { failed.push(`${t.date} ${money(t.credit)}: ${e.message}`); } }
    await db.commit([db.write.set(...auditEntry(user, 'confirm', 'bank_txns', importId || 'all', `Allocated ${done} matched bank credits totalling ${money(total)}${failed.length ? `; ${failed.length} failed` : ''}`))]);
    return { done, total, failed: failed.slice(0, 10) };
  }, { estate: true });

  add('POST', '/admin/bank/txns/:id/assign', async ({ db, params, body, user }) => {
    const t = await one(db, params.id);
    if (t.status === 'allocated') throw new HttpError(409, 'Already allocated.');
    if (t.status === 'claimed') throw new HttpError(409, 'A resident sent this payment for review: handle it under Review & reconcile.');
    const h = await db.get(`households/${text(body.household, 40)}`);
    if (!h) throw new HttpError(404, 'Household not found.');
    await db.commit([db.write.merge(`bank_txns/${t.id}`, { household: h.id, avenue: h.avenue, house: h.house, status: 'matched', matchBy: 'manual', confidence: 'high', reason: `Assigned by ${user.name}`, updatedAt: new Date() }),
      db.write.set(...auditEntry(user, 'update', 'bank_txns', t.id, `Assigned bank credit ${money(t.credit)} (${t.date}) to House ${h.house}`))]);
    return { ok: true };
  }, { estate: true });

  add('POST', '/admin/bank/txns/:id/exclude', async ({ db, params, body, user }) => {
    const t = await one(db, params.id);
    if (t.status === 'allocated') throw new HttpError(409, 'Already allocated: it has a receipt.');
    const reason = text(body.reason, 160) || 'Not a levy payment';
    await db.commit([db.write.merge(`bank_txns/${t.id}`, { status: 'excluded', reason, excludedBy: user.name, updatedAt: new Date() }), db.write.set(...auditEntry(user, 'update', 'bank_txns', t.id, `Set aside bank line ${money(t.credit || t.debit)} (${t.date}): ${reason}`))]);
    return { ok: true };
  }, { estate: true });

  add('POST', '/admin/bank/txns/:id/reopen', async ({ db, params, user }) => {
    const t = await one(db, params.id);
    if (t.status !== 'excluded') throw new HttpError(409, 'Only set-aside lines can be reopened.');
    if (!t.credit) throw new HttpError(400, 'Money going out cannot be allocated to a household.');
    await db.commit([db.write.merge(`bank_txns/${t.id}`, { status: t.household ? 'matched' : 'unmatched', reason: 'Reopened', updatedAt: new Date() }), db.write.set(...auditEntry(user, 'update', 'bank_txns', t.id, `Reopened bank line ${money(t.credit)} (${t.date})`))]);
    return { ok: true };
  }, { estate: true });
}
