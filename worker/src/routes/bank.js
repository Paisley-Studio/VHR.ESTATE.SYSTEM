// Estate bank statements. The estate team uploads the estate bank account's statement; the browser
// reads the file into rows (date, narration, reference, the CREDIT column as money in, the debit column
// as money out, balance) and the server:
//   1. saves the import (file link, totals) and every new line EXACTLY as the bank wrote it (duplicates
//      from earlier imports skipped), with the payment codes found in its narration,
//   2. sets aside money going out and bank charges/interest,
//   3. links NOTHING to a household: a line waits until a resident posts its payment code and amount
//      (routes/recon.js claims it then, from the resident's own record). The team can still assign a
//      line by hand (a resident without a phone) and allocate it.
// Collections: bank_imports/{id}, bank_txns/{hash of the line}. Server-only writes; estate team reads.
import { HttpError } from '../lib/http.js';
import { newId } from '../lib/firestore.js';
import { text, auditEntry, isDay, money, fileUrl } from '../lib/util.js';
import { settle } from '../lib/ledger.js';
import { codesIn, runAgainst } from './recon.js';

const CHARGES = /\b(INTEREST|CHARGES?|FEES?|LEDGER|EXCISE|DUTY|TAX|COMMISSION|REVERSAL|REVERSED|SMS ALERT|MAINTENANCE FEE|WITHHOLDING)\b/i;
const round = (n) => Math.round((Number(n) || 0) * 100) / 100;

async function hash(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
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
    const dates = clean.map((r) => r.date).sort();
    const saved = await db.query('bank_txns', [['date', '>=', dates[0]], ['date', '<=', dates[dates.length - 1]]]);
    const known = new Map(saved.map((t) => [t.id, t]));
    // With a running balance, date + credit + debit + balance identify a line on its own: a line saved
    // before is recognised even if an older reader joined its narration wrongly, and is corrected.
    const sig = (r) => (r.balance == null ? '' : [r.date, r.credit, r.debit, r.balance].join('|'));
    const bySig = new Map(saved.filter((t) => sig(t)).map((t) => [sig(t), t]));
    const seen = new Set(); const writes = []; const lineIds = []; const fixes = []; const tally = { lines: clean.length, added: 0, duplicates: 0, corrected: 0, matched: 0, unmatched: 0, excluded: 0, credits: 0, debits: 0 };
    for (const r of clean) {
      const old = (sig(r) && bySig.get(sig(r))) || null;
      const key = old?.id || (sig(r) ? await hash(sig(r)) : await hash([r.date, r.description, r.reference, r.credit, r.debit, r.balance ?? ''].join('|')));
      if (seen.has(key)) { tally.duplicates++; continue; }
      seen.add(key); lineIds.push(key); // the statement owns every line it shows, even one imported before
      const prior = old || known.get(key);
      if (prior) {
        tally.duplicates++;
        const codes = codesIn(r.description, r.reference);
        if (prior.description !== r.description && prior.status !== 'allocated') {
          // Read wrongly before: keep the bank's words as they are now read, and let go of a claim whose code is not on it.
          const wrongClaim = prior.status === 'claimed' && prior.claimedBy;
          writes.push(db.write.merge(`bank_txns/${prior.id}`, { description: r.description, reference: r.reference, codes, ...(wrongClaim ? { status: 'unmatched', claimedBy: null, claimName: '', household: '', avenue: '', house: '', matchBy: '', reason: 'Waiting for a resident to post this code' } : {}), correctedAt: now }));
          if (wrongClaim) fixes.push(prior.claimedBy);
          tally.corrected++;
        }
        continue;
      }
      tally.credits = round(tally.credits + r.credit); tally.debits = round(tally.debits + r.debit);
      let doc = { ...r, codes: codesIn(r.description, r.reference), importId: id, createdAt: now };
      if (!r.credit) doc = { ...doc, status: 'excluded', reason: 'Money going out of the account' };
      else if (CHARGES.test(`${r.description} ${r.reference}`)) doc = { ...doc, status: 'excluded', reason: 'Bank charge, interest or reversal (not a levy payment)' };
      else doc = { ...doc, household: '', avenue: '', house: '', matchBy: '', status: 'unmatched', reason: 'Waiting for a resident to post this code' };
      tally[doc.status === 'excluded' ? 'excluded' : 'unmatched']++;
      writes.push(db.write.create(`bank_txns/${key}`, doc)); tally.added++;
    }
    // Recorded even when every line was imported before: Finance reconciles against this document.
    const record = { fileUrl: fileUrl(body.fileUrl), fileName: text(body.fileName, 120), bank: text(body.bank, 60), from: dates[0], to: dates[dates.length - 1], ...tally, lineIds, by: user.name, createdAt: now };
    for (const pid of fixes) writes.push(db.write.merge(`payments/${pid}`, { recon: null }));
    for (let i = 0; i < writes.length; i += 400) await db.commit(writes.slice(i, i + 400));
    await db.commit([db.write.create(`bank_imports/${id}`, record), db.write.set(...auditEntry(user, 'create', 'bank_imports', id, `Imported statement ${record.fileName || ''}: ${tally.added} new lines (${tally.unmatched} payments in waiting to be claimed, ${tally.excluded} set aside), ${tally.duplicates} already saved${tally.corrected ? `, ${tally.corrected} corrected (narration re-read)` : ''}`))]);
    // Payments residents sent for review are checked against this statement only (and the chosen dates).
    const recon = body.reconcile === false ? null : await runAgainst(db, { id, ...record }, { from: body.from || '', to: body.to || '' }).then((r) => r.tally).catch((e) => { console.error('reconcile', e); return null; });
    return { id, ...tally, recon };
  }, { estate: true });

  // Delete statements (one, several or all) and what was made from them: the saved file, its lines, the
  // reconciliations against it. Payments residents posted stay (they go back to waiting for review).
  // A line that already backs a receipt is kept, and so is a line another remaining statement also shows.
  add('POST', '/admin/bank/imports/delete', async ({ db, env, body, user }) => {
    const all = await db.query('bank_imports', []);
    const ids = body.all === true ? all.map((i) => i.id) : (Array.isArray(body.ids) ? body.ids.slice(0, 200).map((x) => text(x, 40)) : []);
    const gone = all.filter((i) => ids.includes(i.id));
    if (!gone.length) throw new HttpError(404, 'Choose a statement to delete.');
    const goneIds = new Set(gone.map((i) => i.id));
    const keepLines = new Set(all.filter((i) => !goneIds.has(i.id)).flatMap((i) => i.lineIds || []));
    const own = new Set(gone.flatMap((i) => i.lineIds || []));
    const lines = body.all === true ? await db.query('bank_txns', [])
      : await db.query('bank_txns', [['date', '>=', gone.map((i) => i.from).filter(Boolean).sort()[0] || '0000'], ['date', '<=', gone.map((i) => i.to).filter(Boolean).sort().at(-1) || '9999']]);
    const doomed = lines.filter((l) => (own.has(l.id) || goneIds.has(l.importId) || body.all === true) && !keepLines.has(l.id) && l.status !== 'allocated');
    const doomedIds = new Set(doomed.map((l) => l.id));
    const kept = lines.filter((l) => (own.has(l.id) || goneIds.has(l.importId)) && l.status === 'allocated').length;
    const pend = (await db.query('payments', [['status', '==', 'pending']], { limit: 1500 })).filter((p) => p.recon && (goneIds.has(p.recon.importId) || doomedIds.has(p.recon.line)));
    const runs = (await db.query('recon_runs', [])).filter((r) => goneIds.has(r.importId));
    const writes = [
      ...doomed.map((l) => db.write.delete(`bank_txns/${l.id}`)),
      ...pend.map((p) => db.write.merge(`payments/${p.id}`, { recon: null })),
      // A line kept (another statement shows it) lets go of a claim made through a deleted statement.
      ...lines.filter((l) => !doomedIds.has(l.id) && l.status === 'claimed' && pend.some((p) => p.id === l.claimedBy)).map((l) => db.write.merge(`bank_txns/${l.id}`, { status: 'unmatched', claimedBy: null, claimName: '', household: '', avenue: '', house: '', matchBy: '', reason: 'Waiting for a resident to post this code', updatedAt: new Date() })),
      ...runs.map((r) => db.write.delete(`recon_runs/${r.id}`)),
      ...gone.map((i) => db.write.delete(`bank_imports/${i.id}`)),
    ];
    for (let i = 0; i < writes.length; i += 400) await db.commit(writes.slice(i, i + 400));
    // The uploaded files themselves.
    let files = 0;
    for (const i of gone) {
      const key = String(i.fileUrl || '').replace(/^\/api\/files\//, '');
      if (env.MEDIA && /^u\/statement\//.test(key)) { try { await env.MEDIA.delete(key); files++; } catch (e) { console.error('delete statement file', e); } }
    }
    const what = `${gone.length} statement${gone.length > 1 ? 's' : ''} (${gone.map((i) => i.fileName || 'statement').slice(0, 5).join(', ')}${gone.length > 5 ? '…' : ''})`;
    await db.commit([db.write.set(...auditEntry(user, 'delete', 'bank_imports', body.all === true ? 'all' : gone[0].id, `Deleted ${what}: ${doomed.length} lines, ${runs.length} reconciliations, ${files} files; ${pend.length} payments back to waiting${kept ? `; ${kept} receipted lines kept` : ''}`))]);
    return { statements: gone.length, lines: doomed.length, runs: runs.length, files, payments: pend.length, kept };
  }, { estate: true });

  const one = async (db, id) => { const t = await db.get(`bank_txns/${text(id, 40)}`); if (!t) throw new HttpError(404, 'Statement line not found.'); return t; };

  async function allocate(db, user, t) {
    if (t.status === 'allocated') throw new HttpError(409, 'This line has already been allocated.');
    if (t.status === 'excluded') throw new HttpError(409, 'This line is set aside. Reopen it first.');
    if (t.status === 'claimed') throw new HttpError(409, 'A resident sent this payment for review: approve it under Review & reconcile.');
    if (!t.household || !t.credit || t.matchBy !== 'manual') throw new HttpError(400, 'Assign the household by hand first, or wait for the resident to post this code.');
    const h = await db.get(`households/${t.household}`);
    if (!h) throw new HttpError(404, 'Household not found.');
    await db.commit([db.write.merge(`bank_txns/${t.id}`, { status: 'allocating', updatedAt: new Date() })]);
    try {
      const head = h.headRid ? await db.get(`residents/${h.headRid}`) : null;
      const [res] = await settle(db, { hh: h.id, amount: t.credit, scope: 'estate', by: user.name, meta: { method: 'bank', ref: t.reference || `BANK-${t.id.slice(0, 8).toUpperCase()}`, receivedOn: t.date, note: t.description.slice(0, 200), bankTxn: t.id, rid: head?.id || '', payerName: head?.name || h.headName, serial: head?.serial || '', phone: head?.phone || '' } });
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
    await db.commit([db.write.set(...auditEntry(user, 'confirm', 'bank_txns', t.id, `Allocated bank credit ${money(t.credit)} (${t.date}) to House ${t.house || '-'}, receipt ${res?.receiptNo}`))]);
    return { receiptNo: res?.receiptNo };
  }, { estate: true });

  add('POST', '/admin/bank/allocate', async ({ db, body, user }) => {
    const importId = text(body.importId, 40);
    const ids = Array.isArray(body.ids) ? body.ids.slice(0, 300).map((x) => text(x, 40)) : null;
    const list = (ids ? (await Promise.all(ids.map((x) => db.get(`bank_txns/${x}`)))).filter((t) => t && t.status === 'matched') : await db.query('bank_txns', [['status', '==', 'matched'], ...(importId ? [['importId', '==', importId]] : [])], { limit: 300 }))
      .filter((t) => t.matchBy === 'manual').sort((a, b) => a.date.localeCompare(b.date));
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
    await db.commit([db.write.merge(`bank_txns/${t.id}`, { status: t.household && t.matchBy === 'manual' ? 'matched' : 'unmatched', reason: 'Reopened', updatedAt: new Date() }), db.write.set(...auditEntry(user, 'update', 'bank_txns', t.id, `Reopened bank line ${money(t.credit)} (${t.date})`))]);
    return { ok: true };
  }, { estate: true });
}
