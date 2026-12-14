// Reads an M-Pesa confirmation SMS pasted by a resident. Shared by the portal (live preview) and the
// Worker (it re-reads the message itself; the browser's reading is never trusted). No DOM.
//
// Typical messages:
//   "SKL4H7XQ2P Confirmed. Ksh500.00 sent to JOHN KAMAU 0712345678 on 17/11/26 at 9:15 PM. New M-PESA balance is Ksh1,234.00. Transaction cost, Ksh0.00."
//   "SKL4H7XQ2P Confirmed. Ksh500.00 paid to ACACIA AVENUE. on 17/11/26 at 9:15 PM. New M-PESA balance is …"
//   "SKL4H7XQ2P Confirmed. Ksh1,500.00 sent to EQUITY Paybill Account for account VHR0347JM on 17/11/26 at 9:15 PM …"
// Returns { code, amount, date (YYYY-MM-DD), time, to, account, phone } (missing parts are '').

const num = (s) => Number(String(s || '').replace(/,/g, '')) || 0;

export function readMpesaSms(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  const out = { code: '', amount: 0, date: '', time: '', to: '', account: '', phone: '' };
  if (!t) return out;
  const code = /^\s*([A-Z0-9]{10})\b/.exec(t.toUpperCase()) || /\b([A-Z][A-Z0-9]{9})\s+Confirmed/i.exec(t);
  if (code) out.code = code[1].toUpperCase();
  const amt = /Ksh\s?([\d,]+(?:\.\d{1,2})?)/i.exec(t);
  if (amt) out.amount = num(amt[1]);
  const when = /\bon\s+(\d{1,2})\/(\d{1,2})\/(\d{2,4})\s+at\s+(\d{1,2}):(\d{2})\s*([AP]M)?/i.exec(t);
  if (when) {
    const [, d, m, y] = when;
    const year = y.length === 2 ? `20${y}` : y;
    out.date = `${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    let h = Number(when[4]); const ap = (when[6] || '').toUpperCase();
    if (ap === 'PM' && h < 12) h += 12; if (ap === 'AM' && h === 12) h = 0;
    out.time = `${String(h).padStart(2, '0')}:${when[5]}`;
  }
  const to = /(?:sent|paid)\s+to\s+(.+?)(?:\s+for\s+account\s+([\w-]+))?\.?\s+on\s+\d/i.exec(t);
  if (to) {
    out.to = to[1].replace(/\s+\d{9,12}$/, '').replace(/\.$/, '').trim();
    out.account = (to[2] || '').toUpperCase();
    const ph = /(?:\b0|\b254)(7|1)(\d{8})\b/.exec(to[1]);
    if (ph) out.phone = `+254${ph[1]}${ph[2]}`;
  }
  return out;
}

/** True when the message looks like a genuine M-Pesa confirmation (a code and an amount). */
export const looksLikeMpesa = (r) => /^[A-Z0-9]{10}$/.test(r.code) && r.amount > 0;
