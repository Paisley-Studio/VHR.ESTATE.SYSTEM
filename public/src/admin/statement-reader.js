// Reads a bank statement file in the browser into plain lines the server can import:
//   { date: 'YYYY-MM-DD', description, reference, credit, debit, balance, guess?, off? }
// The narration is kept exactly as the bank wrote it. Money in is ONLY what stands in the statement's
// CREDIT (money in / deposits) column; the debit column is money out.
//   CSV and Excel (.xlsx/.xls, via SheetJS): read by their column headings, whatever the bank calls them.
//   Text PDFs (via PDF.js): the heading row (Credit, Debit, Balance…) is found on every page and each
//     figure is put in the column it stands under, by its position on the page. Only when a PDF has
//     no such headings is money in vs out worked out from how the running balance moves (`guess`).
// Every file is then proved line by line: previous balance + credit − debit must equal the balance the
// bank printed. A line that does not add up is flagged `off` for the team to look at before importing.
// Scanned (image-only) PDFs have no text to read: export CSV or Excel from internet banking instead.

const MONTHS = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, SEPT: 9, OCT: 10, NOV: 11, DEC: 12 };
const pad = (n) => String(n).padStart(2, '0');
const ymd = (y, m, d) => (y > 1990 && m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${pad(m)}-${pad(d)}` : '');
const fullYear = (y) => { const n = Number(y); return n < 100 ? 2000 + n : n; };

export function parseDate(v) {
  if (v == null || v === '') return '';
  if (v instanceof Date && !Number.isNaN(v.getTime())) return ymd(v.getFullYear(), v.getMonth() + 1, v.getDate());
  if (typeof v === 'number' && v > 20000 && v < 80000) { // Excel serial day number
    const d = new Date(Math.round((v - 25569) * 86400000));
    return ymd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  const s = String(v).trim().toUpperCase();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/.exec(s); // day first (Kenyan banks)
  if (m) return ymd(fullYear(m[3]), +m[2], +m[1]);
  m = /^(\d{1,2})[-\s/.]?([A-Z]{3,4})[A-Z]*[-\s/.,]*(\d{2,4})\b/.exec(s);
  if (m && MONTHS[m[2]]) return ymd(fullYear(m[3]), MONTHS[m[2]], +m[1]);
  m = /^([A-Z]{3,4})[A-Z]*[\s.-]+(\d{1,2}),?\s+(\d{4})\b/.exec(s);
  if (m && MONTHS[m[1]]) return ymd(+m[3], MONTHS[m[1]], +m[2]);
  return '';
}

export function parseMoney(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return v;
  let s = String(v).trim().toUpperCase().replace(/KES|KSH|SH/g, '').replace(/\s/g, '');
  let sign = 1;
  if (/^\(.*\)$/.test(s)) { sign = -1; s = s.slice(1, -1); }
  if (/DR$/.test(s)) { sign = -1; s = s.slice(0, -2); } else if (/CR$/.test(s)) s = s.slice(0, -2);
  if (s.startsWith('-')) { sign = -sign; s = s.slice(1); }
  s = s.replace(/,/g, '');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  return sign * Number(s);
}

const COL = {
  date: /\bdate\b/i,
  description: /description|narration|narrative|details|particulars|remarks|transaction\s*type|memo/i,
  reference: /ref|cheque|chq|transaction\s*(id|no)|receipt|serial/i,
  credit: /credit|money\s*in|paid\s*in|deposits?|^cr\.?$|receipts?|inflow/i,
  debit: /debit|money\s*out|withdraw|paid\s*out|^dr\.?$|outflow/i,
  amount: /^(transaction\s*)?amount(\s*\(?kes\)?)?$/i,
  balance: /balance/i,
};

/** Rows of cells (CSV or a spreadsheet) → statement lines. */
export function linesFromTable(table) {
  const rows = table.map((r) => (Array.isArray(r) ? r : []));
  let head = -1; let map = null;
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    const cells = rows[i].map((c) => String(c ?? '').trim());
    const m = {}; const dates = [];
    cells.forEach((c, j) => {
      if (!c) return;
      if (COL.date.test(c) && !/balance/i.test(c)) dates.push(j);
      for (const [k, re] of Object.entries(COL)) if (m[k] == null && re.test(c) && !(k === 'reference' && COL.description.test(c)) && !(k === 'date' && /balance/i.test(c))) { m[k] = j; break; }
    });
    // The transaction / posting date first, the value date only when that cell is empty.
    if (m.date != null && (m.credit != null || m.amount != null)) { head = i; map = { ...m, dates: dates.sort((a, b) => Number(/value/i.test(cells[a])) - Number(/value/i.test(cells[b]))) }; break; }
  }
  if (!map) throw new Error('Could not find the column headings (looking for a date column and a credit / money-in or amount column).');
  const out = [];
  for (const r of rows.slice(head + 1)) {
    const date = map.dates.map((j) => parseDate(r[j])).find(Boolean) || '';
    if (!date) { if (out.length && map.description != null && r[map.description] && !r[map.credit] && !r[map.debit]) out[out.length - 1].description += ` ${String(r[map.description]).trim()}`; continue; }
    let credit = map.credit != null ? parseMoney(r[map.credit]) : null;
    let debit = map.debit != null ? parseMoney(r[map.debit]) : null;
    if (map.amount != null && credit == null && debit == null) { const a = parseMoney(r[map.amount]); if (a != null) { if (a >= 0) credit = a; else debit = -a; } }
    credit = Math.abs(credit || 0); debit = Math.abs(debit || 0);
    if (!credit && !debit) continue;
    out.push({ date, description: String(r[map.description] ?? '').replace(/\s+/g, ' ').trim(), reference: map.reference != null ? String(r[map.reference] ?? '').trim() : '', credit, debit, balance: map.balance != null ? parseMoney(r[map.balance]) : null });
  }
  return out;
}

export function parseCsv(text) {
  const rows = []; let row = []; let cell = ''; let q = false;
  const s = String(text).replace(/^﻿/, '');
  const sep = (s.split(/\r?\n/, 1)[0].match(/;/g) || []).length > (s.split(/\r?\n/, 1)[0].match(/,/g) || []).length ? ';' : ',';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const AMOUNT = /\(?-?\d{1,3}(?:,\d{3})*\.\d{2}\)?(?:\s?(?:CR|DR))?/gi;
const DATE_AT_START = /^(\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|\d{4}-\d{2}-\d{2}|\d{1,2}[-\s]?[A-Za-z]{3,9}[-\s,]*\d{2,4})\b/;

/** PDF text lines → statement lines (uses the running balance to tell money in from money out). */
export function linesFromText(textLines) {
  const out = []; let prevBal = null;
  for (const raw of textLines) {
    const line = raw.replace(/\s+/g, ' ').trim();
    const dm = DATE_AT_START.exec(line);
    if (!dm) { if (out.length && line && !AMOUNT.test(line) && !/balance|page|statement|opening|closing/i.test(line)) out[out.length - 1].description += ` ${line}`; AMOUNT.lastIndex = 0; continue; }
    const date = parseDate(dm[1]);
    const amounts = [...line.matchAll(AMOUNT)].map((m) => m[0]);
    if (!date || !amounts.length) continue;
    let rest = line.slice(dm[0].length);
    amounts.forEach((a) => { rest = rest.replace(a, ' '); });
    rest = rest.replace(DATE_AT_START, '').replace(/^\s*\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}\s*/, '').replace(/\s+/g, ' ').trim(); // value date
    const nums = amounts.map(parseMoney).filter((n) => n != null);
    if (/^(opening|balance b\/?f|brought forward|balance brought)/i.test(rest)) { prevBal = nums[nums.length - 1]; continue; }
    let credit = 0; let debit = 0; let balance = null; let guess = false;
    if (nums.length >= 2) {
      balance = nums[nums.length - 1]; const amt = Math.abs(nums[nums.length - 2]);
      if (prevBal != null) { if (balance - prevBal > 0.004) credit = amt; else debit = amt; }
      else if (/CR\b/i.test(amounts[amounts.length - 2])) credit = amt;
      else if (/DR\b/i.test(amounts[amounts.length - 2]) || nums[nums.length - 2] < 0) debit = amt;
      else { credit = amt; guess = true; }
      prevBal = balance;
    } else { credit = Math.abs(nums[0]); guess = true; }
    if (/^(opening|closing|balance b\/?f|balance c\/?f|brought forward|carried forward)/i.test(rest)) continue;
    out.push({ date, description: rest, reference: (/\b((?=[A-Z0-9]*[A-Z])(?=[A-Z0-9]*\d)[A-Z0-9]{8,14})\b/.exec(rest) || [])[1] || '', credit, debit, balance, ...(guess ? { guess: true } : {}) });
  }
  return out;
}

/** Thrown when a statement is password-protected: err.locked = true, err.wrong = true for a wrong password. */
export class LockedStatement extends Error {
  constructor(wrong) {
    super(wrong ? 'That password did not open the statement. Check it and try again.' : 'This statement is password-protected. Enter its password to open it.');
    this.locked = true; this.wrong = Boolean(wrong);
  }
}

async function pdfLines(buffer, password) {
  const pdfjs = await import('/vendor/pdfjs/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.mjs';
  let doc;
  try {
    doc = await pdfjs.getDocument({ data: new Uint8Array(buffer), ...(password ? { password } : {}) }).promise;
  } catch (e) {
    // PDF.js: code 1 = a password is needed, code 2 = the password given is wrong.
    if (e?.name === 'PasswordException') throw new LockedStatement(e.code === 2 || Boolean(password));
    throw e;
  }
  const all = [];
  for (let p = 1; p <= Math.min(doc.numPages, 60); p++) {
    const page = await doc.getPage(p);
    const { items } = await page.getTextContent();
    const rows = [];
    for (const it of items) {
      if (!it.str?.trim()) continue;
      const y = it.transform[5]; const x = it.transform[4];
      let row = rows.find((r) => Math.abs(r.y - y) < 3);
      if (!row) { row = { y, page: p, parts: [] }; rows.push(row); }
      row.parts.push({ x, w: it.width || it.str.length * 4.5, s: it.str });
    }
    rows.sort((a, b) => b.y - a.y).forEach((r) => { r.parts.sort((a, b) => a.x - b.x); all.push(r); });
  }
  if (!all.some((r) => r.parts.some((x) => /\d/.test(x.s)))) throw new Error('This PDF has no readable text (it may be a scanned image). Download the statement as Excel or CSV from internet banking instead.');
  return all;
}

// ── PDF by columns ──────────────────────────────────────────────────────────────────────────────────
const HEAD = {
  credit: /^(credits?|cr\.?|money\s*in|paid\s*in|deposits?|receipts?|inflows?|credit\s*amount|amount\s*in)$/i,
  debit: /^(debits?|dr\.?|money\s*out|paid\s*out|withdrawals?|payments?|outflows?|debit\s*amount|amount\s*out)$/i,
  balance: /^(balance|running\s*balance|book\s*balance|ledger\s*balance|closing\s*balance|available\s*balance)$/i,
  description: /^(description|narration|narrative|details|particulars|transaction\s*details|remarks)$/i,
  date: /^(date|tran\.?\s*date|trans\.?\s*date|transaction\s*date|txn\.?\s*date|posting\s*date|post\s*date|book(ing)?\s*date)$/i,
};
const NUMBER = /^\(?-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?\)?(?:\s?(?:CR|DR))?$/i;

/** Splits a text run into words with their own x position (PDF.js often joins several cells in one run). */
function words(row) {
  const out = [];
  for (const p of row.parts) {
    const per = p.w / Math.max(1, p.s.length);
    for (const m of p.s.matchAll(/\S+/g)) out.push({ s: m[0], x: p.x + m.index * per, w: m[0].length * per });
  }
  return out;
}

/** A heading row: names the credit column and the debit or balance column. Returns { key: centre x }. */
function headingOf(row) {
  const ws = words(row); const cols = {};
  for (let i = 0; i < ws.length; i++) {
    for (const n of [3, 2, 1]) { // "Money In", "Credit Amount", "Credit"
      if (i + n > ws.length) continue;
      const txt = ws.slice(i, i + n).map((w) => w.s).join(' ').replace(/[():]/g, '').replace(/\s*\(?kes\)?$/i, '').trim();
      const key = Object.keys(HEAD).find((k) => HEAD[k].test(txt));
      if (key && cols[key] == null) { const a = ws[i]; const b = ws[i + n - 1]; cols[key] = { l: a.x, r: b.x + b.w }; break; }
    }
  }
  return cols.credit && (cols.debit || cols.balance) && !ws.some((w) => /\d[.,]\d/.test(w.s)) ? cols : null;
}

/** PDF rows → statement lines, each figure read from the column it stands under. Null when the PDF has no headings.
 *  A transaction's narration often wraps onto 2–3 lines. Some banks (Equity, for one) print the date and
 *  the amounts in the MIDDLE of the row, with narration lines above and below them; others print them on
 *  the first line. The layout is detected, and each narration line goes to the transaction it belongs to:
 *  the nearest date row (middle layout) or the date row above it (first-line layout). Never to a neighbour. */
export function linesFromPdfRows(rows) {
  let cols = null; let found = false; let opening = null;
  const items = []; // in reading order: { kind: 'head' | 'anchor' | 'text', page, y, ... }
  const BOILER = /^(page\b|statement\b|opening|closing|balance|total|brought forward|carried forward|account\b|printed|generated)/i;
  rows.forEach((row, i) => {
    const page = row.page ?? 1; const y = row.y ?? -i * 12;
    const h = headingOf(row);
    if (h) { cols = h; found = true; items.push({ kind: 'head', page, y }); return; }
    const text = row.parts.map((p) => p.s).join(' ').replace(/\s+/g, ' ').trim();
    if (!cols || !text) return;
    const money = ['credit', 'debit', 'balance'].filter((k) => cols[k]);
    const got = {}; const rest = [];
    for (const w of words(row)) {
      if (NUMBER.test(w.s)) {
        // Right edges line up under a money heading; the nearest heading (by its right edge) owns the figure.
        const r = w.x + w.w;
        const best = money.map((k) => [k, Math.min(Math.abs(r - cols[k].r), Math.abs((w.x + r) / 2 - (cols[k].l + cols[k].r) / 2))]).sort((a2, b2) => a2[1] - b2[1])[0];
        const desc = cols.description ? Math.abs((w.x + r) / 2 - (cols.description.l + cols.description.r) / 2) : Infinity;
        if (best && best[1] < (/[.,]/.test(w.s) ? 70 : 24) && best[1] < desc && got[best[0]] == null) { got[best[0]] = parseMoney(w.s); continue; }
      }
      rest.push(w.s);
    }
    const line = rest.join(' ').replace(/\s+/g, ' ').trim();
    const dm = DATE_AT_START.exec(line);
    // A date counts only where the Date column is: a narration may itself start with a date and time
    // ("02-11-2026 11:30 UJVOG0C02O Pay Bill…"), and that is narration, not a new transaction.
    const first = words(row)[0];
    const inDateCol = !cols.date || (first && first.x >= cols.date.l - 20 && first.x <= cols.date.r + 30);
    const date = dm && inDateCol ? parseDate(dm[1]) : '';
    if (!date) {
      if (/brought forward|balance b\/?f|opening balance/i.test(line) && got.balance != null && !items.some((x) => x.kind === 'anchor')) { opening = got.balance; items.push({ kind: 'skip', page, y }); return; }
      if (BOILER.test(line)) { items.push({ kind: 'skip', page, y }); return; }
      items.push({ kind: 'text', page, y, text: line, got });
      return;
    }
    const desc = line.slice(dm[0].length).replace(/^\s*(\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|\d{4}-\d{2}-\d{2}|\d{1,2}[-\s]?[A-Za-z]{3,9}[-\s,]*\d{2,4})(\s+|$)/, '').trim(); // value date
    if (/^(opening|balance b\/?f|brought forward|balance brought)/i.test(desc)) { if (got.balance != null && !items.some((x) => x.kind === 'anchor')) opening = got.balance; items.push({ kind: 'skip', page, y }); return; }
    if (/^(closing|balance c\/?f|carried forward)/i.test(desc)) { items.push({ kind: 'skip', page, y }); return; }
    items.push({ kind: 'anchor', page, y, date, desc, got, parts: desc ? [{ page, y, t: desc }] : [] });
  });
  if (!found) return null;
  const anchors = items.filter((x) => x.kind === 'anchor');
  // Middle layout: narration printed above the date row (text right after the heading, before any date),
  // or most date rows carry no narration of their own.
  let lead = 0;
  items.forEach((x, k) => { if (x.kind === 'text' && items.slice(0, k).reverse().find((z) => z.kind !== 'skip')?.kind === 'head') lead++; });
  const bare = anchors.filter((x) => !x.desc).length;
  const middle = lead > 0 || (anchors.length && bare / anchors.length > 0.3);
  let prev = null;
  items.forEach((x, k) => {
    if (x.kind === 'anchor') { prev = x; return; }
    if (x.kind !== 'text') return;
    let owner = prev;
    if (middle) {
      const next = items.slice(k + 1).find((z) => z.kind === 'anchor' || z.kind === 'head');
      const cands = [prev, next?.kind === 'anchor' ? next : null].filter((c) => c && c.page === x.page);
      if (cands.length) owner = cands.sort((c1, c2) => Math.abs(c1.y - x.y) - Math.abs(c2.y - x.y))[0];
    }
    if (!owner) return;
    if (x.text) owner.parts.push({ page: x.page, y: x.y, t: x.text });
    // Figures printed on a line of their own, under or over the date.
    if (!owner.got.credit && !owner.got.debit && (x.got.credit || x.got.debit)) { owner.got.credit = x.got.credit; owner.got.debit = x.got.debit; }
    if (owner.got.balance == null && x.got.balance != null) owner.got.balance = x.got.balance;
  });
  const out = anchors.map((a) => ({
    date: a.date,
    description: a.parts.sort((p1, p2) => (p1.page - p2.page) || (p2.y - p1.y)).map((p) => p.t).join(' ').replace(/\s+/g, ' ').trim(),
    reference: '', credit: Math.abs(a.got.credit || 0), debit: Math.abs(a.got.debit || 0), balance: a.got.balance ?? null,
  })).filter((l) => l.credit || l.debit);
  if (opening != null && out[0] && out[0].balance != null && Math.abs(opening + out[0].credit - out[0].debit - out[0].balance) >= 0.015) out[0].off = true;
  return out.map((l) => { const c = codesOf(l.description); return { ...l, reference: c[0] || '', ...(c.length > 1 ? { codes2: true } : {}) }; });
}

/** Proves every line against the bank's running balance: previous balance + credit − debit = balance.
 *  Works whichever way the statement is sorted. Lines that do not add up get `off: true`. */
export function proveBalances(lines) {
  const idx = lines.map((l, i) => i).filter((i) => lines[i].balance != null && Number.isFinite(lines[i].balance));
  if (idx.length < 2) return { checked: 0, off: 0 };
  const near = (a, b) => Math.abs(a - b) < 0.015;
  let up = 0; let down = 0;
  for (let k = 1; k < idx.length; k++) {
    const a = lines[idx[k - 1]]; const b = lines[idx[k]];
    if (near(a.balance + b.credit - b.debit, b.balance)) up++;
    if (near(b.balance + a.credit - a.debit, a.balance)) down++;
  }
  const asc = up >= down; let off = 0; let checked = 0;
  for (let k = 1; k < idx.length; k++) {
    const a = lines[idx[k - 1]]; const b = lines[idx[k]];
    const ok = asc ? near(a.balance + b.credit - b.debit, b.balance) : near(b.balance + a.credit - a.debit, a.balance);
    const which = asc ? b : a;
    checked++;
    if (!ok) { which.off = true; off++; }
  }
  return { checked, off };
}

/** Payment codes in a narration (the same rule the server uses): 8–14 letters and digits, mixed. */
export function codesOf(...parts) {
  const s = parts.join(' ').toUpperCase(); const found = new Set();
  for (const m of s.matchAll(/\b[A-Z0-9]{8,14}\b/g)) { const w = m[0]; if (/[A-Z]/.test(w) && /\d/.test(w) && !/^VHR/.test(w) && !/^(254|07|01)\d+$/.test(w)) found.add(w); }
  return [...found];
}

/** True for an Office file saved with "Encrypt with password" (an OLE container, not a zip). */
const encryptedOffice = (bytes) => bytes[0] === 0xD0 && bytes[1] === 0xCF && bytes[2] === 0x11 && bytes[3] === 0xE0
  && new TextDecoder('utf-16le').decode(bytes.slice(0, Math.min(bytes.length, 65536))).includes('EncryptedPackage');

/** Reads a File. Resolves { lines, kind, note }. A password-protected PDF throws LockedStatement until
 *  the right `password` is given. */
export async function readStatement(file, { password = '' } = {}) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (ext === 'csv' || ext === 'txt') return proved({ kind: 'CSV', lines: linesFromTable(parseCsv(await file.text())) });
  if (ext === 'xlsx' || ext === 'xls') {
    const XLSX = await import('/vendor/sheetjs/xlsx.mjs');
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (encryptedOffice(bytes)) throw new Error('This Excel statement is password-protected, and Excel passwords cannot be opened in the browser. Download the statement as PDF (password-protected PDFs open here), or open it in Excel and save a copy without a password, or as CSV.');
    let wb;
    try { wb = XLSX.read(bytes, { type: 'array', cellDates: true, ...(password ? { password } : {}) }); }
    catch (e) { if (/password|encrypt/i.test(e?.message || '')) throw new LockedStatement(Boolean(password)); throw e; }
    let best = null; let err = null;
    for (const name of wb.SheetNames) {
      try { const lines = linesFromTable(XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: '' })); if (!best || lines.length > best.length) best = lines; } catch (e) { err = e; }
    }
    if (!best) throw err || new Error('No statement lines found in the workbook.');
    return proved({ kind: 'Excel', lines: best });
  }
  if (ext === 'pdf') {
    const rows = await pdfLines(await file.arrayBuffer(), password);
    const byCols = linesFromPdfRows(rows);
    if (byCols && byCols.length) return proved({ kind: 'PDF', lines: byCols });
    const lines = linesFromText(rows.map((r) => r.parts.map((x) => x.s).join(' ')));
    return proved({ kind: 'PDF', lines, note: lines.some((l) => l.guess) ? 'This PDF has no Credit / Debit headings, so some lines could not be told apart as money in or out: check the ones marked "check".' : '' });
  }
  throw new Error('Upload the statement as CSV, Excel (.xlsx / .xls) or PDF.');
}

/** Adds the running-balance proof to a read statement. */
function proved(read) {
  const proof = proveBalances(read.lines);
  read.proof = proof;
  if (proof.off) read.note = [read.note, `${proof.off} line${proof.off > 1 ? 's do' : ' does'} not add up with the bank's running balance (marked "check"): compare ${proof.off > 1 ? 'them' : 'it'} with the statement before importing.`].filter(Boolean).join(' ');
  return read;
}

export const fileTypeFor = (name) => ({ csv: 'text/csv', txt: 'text/plain', pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xls: 'application/vnd.ms-excel' })[(name.split('.').pop() || '').toLowerCase()] || 'application/octet-stream';
