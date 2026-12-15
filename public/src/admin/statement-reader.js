// Reads a bank statement file in the browser into plain lines the server can import:
//   { date: 'YYYY-MM-DD', description, reference, credit, debit, balance, guess? }
// CSV and Excel (.xlsx/.xls, via SheetJS) are read by their column headings, whatever the bank calls
// them. Text PDFs (via PDF.js) are rebuilt line by line; money in vs out is worked out from how the
// running balance moves (lines it cannot be sure about are flagged `guess` for the team to check).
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
  date: /^(txn\.?\s*|transaction\s*|trans\.?\s*|posting\s*|post\s*|value\s*|book(ing)?\s*)?date$|^date\b/i,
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
    const m = {};
    cells.forEach((c, j) => {
      if (!c) return;
      for (const [k, re] of Object.entries(COL)) if (m[k] == null && re.test(c) && !(k === 'reference' && COL.description.test(c)) && !(k === 'date' && /balance/i.test(c))) { m[k] = j; break; }
    });
    if (m.date != null && (m.credit != null || m.amount != null)) { head = i; map = m; break; }
  }
  if (!map) throw new Error('Could not find the column headings (looking for a date column and a credit / money-in or amount column).');
  const out = [];
  for (const r of rows.slice(head + 1)) {
    const date = parseDate(r[map.date]);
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
  const lines = [];
  for (let p = 1; p <= Math.min(doc.numPages, 60); p++) {
    const page = await doc.getPage(p);
    const { items } = await page.getTextContent();
    const rows = [];
    for (const it of items) {
      if (!it.str?.trim()) continue;
      const y = it.transform[5]; const x = it.transform[4];
      let row = rows.find((r) => Math.abs(r.y - y) < 3);
      if (!row) { row = { y, parts: [] }; rows.push(row); }
      row.parts.push({ x, s: it.str });
    }
    rows.sort((a, b) => b.y - a.y).forEach((r) => lines.push(r.parts.sort((a, b) => a.x - b.x).map((p) => p.s).join(' ')));
  }
  if (!lines.some((l) => /\d/.test(l))) throw new Error('This PDF has no readable text (it may be a scanned image). Download the statement as Excel or CSV from internet banking instead.');
  return lines;
}

/** True for an Office file saved with "Encrypt with password" (an OLE container, not a zip). */
const encryptedOffice = (bytes) => bytes[0] === 0xD0 && bytes[1] === 0xCF && bytes[2] === 0x11 && bytes[3] === 0xE0
  && new TextDecoder('utf-16le').decode(bytes.slice(0, Math.min(bytes.length, 65536))).includes('EncryptedPackage');

/** Reads a File. Resolves { lines, kind, note }. A password-protected PDF throws LockedStatement until
 *  the right `password` is given. */
export async function readStatement(file, { password = '' } = {}) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (ext === 'csv' || ext === 'txt') return { kind: 'CSV', lines: linesFromTable(parseCsv(await file.text())) };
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
    return { kind: 'Excel', lines: best };
  }
  if (ext === 'pdf') {
    const lines = linesFromText(await pdfLines(await file.arrayBuffer(), password));
    return { kind: 'PDF', lines, note: lines.some((l) => l.guess) ? 'Some lines from the PDF could not be told apart as money in or out: check the ones marked "check".' : '' };
  }
  throw new Error('Upload the statement as CSV, Excel (.xlsx / .xls) or PDF.');
}

export const fileTypeFor = (name) => ({ csv: 'text/csv', txt: 'text/plain', pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xls: 'application/vnd.ms-excel' })[(name.split('.').pop() || '').toLowerCase()] || 'application/octet-stream';
