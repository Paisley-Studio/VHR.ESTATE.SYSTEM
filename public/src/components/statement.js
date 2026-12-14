// Month-by-month statement of one account (estate kitty or avenue levy) for one household, laid out
// like the committee's registers: the balance brought forward from last year, then every month's
// levy, what was paid in that month and the balance at the end of the month. A month opens to show
// how its levy was paid and every payment received in it (date, reference, M-Pesa message, receipt).
//
// The balance is the registers' arithmetic: brought forward + levies − money received. Which months a
// payment clears follows the ledger (Worker settle()): the year's months oldest first, then older
// arrears, the rest is credit for the coming months.
import { html } from '../core/dom.js';
import { icon, badge } from './ui.js';
import { openModal } from './modal.js';
import { money, fmtDate, toDate, dayKey, sum } from '../core/format.js';

export const METHOD = { mpesa_stk: 'M-Pesa', mpesa_code: 'M-Pesa', bank: 'Bank', cash: 'Cash', cheque: 'Cheque', register: 'Register', adjustment: 'Register correction' };
const MONTH = (p, style = 'long') => new Date(`${p}-15T12:00:00Z`).toLocaleDateString('en-GB', { month: style, year: 'numeric' });
const SHORT = (p) => new Date(`${p}-15T12:00:00Z`).toLocaleDateString('en-GB', { month: 'short' });
const r2 = (x) => Math.round(x * 100) / 100;

/** The month a payment was received in ('YYYY-MM'). */
export function paidMonth(p) {
  if (p.receivedMonth) return p.receivedMonth;
  const d = p.receivedOn || p.proof?.read?.date;
  if (d) return String(d).slice(0, 7);
  const t = toDate(p.createdAt);
  return t ? dayKey(t).slice(0, 7) : '';
}

/** When a payment was received, as precisely as it is known. */
export function paidWhen(p) {
  if (p.receivedMonth && !p.receivedOn) return `${MONTH(p.receivedMonth)} (register)`;
  if (p.proof?.read?.date) return `${fmtDate(p.proof.read.date)}${p.proof.read.time ? `, ${p.proof.read.time}` : ''}`;
  if (p.receivedOn) return fmtDate(p.receivedOn);
  return fmtDate(p.createdAt);
}

const scopeOf = (b) => (b.type === 'avenue' ? 'avenue' : 'estate');
const isLevy = (b) => (b.type === 'estate' || b.type === 'avenue') && !b.carried;
// One-off contributions (e.g. ground-breaking fees) are kept off the monthly statement.
const oneOffBill = (b) => b.oneOff || /ground breaking/i.test(b.label || '');
const counted = (p) => r2(p.amount - sum((p.allocations || []).filter((a) => /ground breaking/i.test(a.label || '')), (a) => a.amount));

/**
 * The statement of one account for one year.
 * Returns { year, opening, carried, months: [...], oneOff: [...], closing, credit } where each month is
 * { period, state: paid|partial|unpaid|none|upcoming, bill, extra[], paidIn[], corrections[], coveredBy[], start, end }.
 */
export function yearStatement({ bills = [], pays = [], scope, year, household = {}, now = dayKey().slice(0, 7) }) {
  const B = bills.filter((b) => scopeOf(b) === scope);
  const P = pays.filter((p) => p.scope === scope && p.status === 'confirmed');
  const first = `${year}-01`;
  const openingCredit = Number(household.openingCredit?.[scope]) || 0;
  const before = (p) => p < first;
  // Opening balance: everything billed and paid before this year (one-off items excluded).
  const opening = r2(sum(B.filter((b) => before(b.period) && !oneOffBill(b)), (b) => b.amount)
    - sum(P.filter((p) => !p.oneOff && before(paidMonth(p))), counted) - openingCredit);
  const carried = B.filter((b) => b.carried);
  let run = opening;
  const months = [];
  for (let m = 1; m <= 12; m++) {
    const period = `${year}-${String(m).padStart(2, '0')}`;
    const bill = B.find((b) => isLevy(b) && b.period === period) || null;
    const extra = B.filter((b) => b.period === period && !isLevy(b) && !b.carried && !oneOffBill(b));
    const inMonth = P.filter((p) => !p.oneOff && paidMonth(p) === period);
    const paidIn = inMonth.filter((p) => p.method !== 'adjustment');
    const corrections = inMonth.filter((p) => p.method === 'adjustment');
    const pending = pays.filter((p) => p.scope === scope && p.status === 'pending' && paidMonth(p) === period);
    const coveredBy = bill ? P.flatMap((p) => (p.allocations || []).filter((a) => a.billId === bill.id).map((a) => ({ pay: p, amount: a.amount }))) : [];
    const fromCredit = bill ? r2((bill.paid || 0) - sum(coveredBy, (c) => c.amount)) : 0;
    const start = run;
    const end = period > now ? null : r2(run + (bill?.amount || 0) + sum(extra, (b) => b.amount) - sum(inMonth, counted));
    if (end !== null) run = end;
    // A future month already covered by money paid ahead shows as paid; otherwise upcoming.
    const state = !bill ? (period > now ? 'upcoming' : 'none')
      : (bill.paid || 0) >= bill.amount ? 'paid' : period > now ? 'upcoming' : (bill.paid || 0) > 0 ? 'partial' : 'unpaid';
    // Cleared by money that arrived in a later month: say when (the register shows it owed until then).
    const lastCover = coveredBy.map((c) => paidMonth(c.pay)).sort().at(-1) || '';
    const lateIn = state === 'paid' && lastCover > period ? lastCover : '';
    months.push({ period, state, bill, extra, paidIn, corrections, pending, coveredBy, fromCredit, start, end, lateIn, received: sum(paidIn, counted) });
  }
  const oneOff = P.filter((p) => p.oneOff || (p.allocations || []).some((a) => /ground breaking/i.test(a.label || ''))).filter((p) => paidMonth(p).startsWith(year));
  const credit = Number(household[scope === 'avenue' ? 'creditAvenue' : 'creditEstate']) || 0;
  return { year, scope, opening, carried, months, oneOff, closing: run, credit };
}

const STATE = { paid: ['Paid', 'ok', 'circle-check'], partial: ['Part paid', 'warn', 'hourglass'], unpaid: ['Not paid', 'bad', 'circle-x'], none: ['Not billed', 'mute', 'calendar'], upcoming: ['Upcoming', 'mute', 'clock'] };

/** The calendar: brought forward, twelve months, the balance now. */
export function calendar(st, { title, rate } = {}) {
  const carriedOwed = sum(st.carried, (b) => b.amount - (b.paid || 0));
  const carriedAmt = sum(st.carried, (b) => b.amount);
  return html`<section class="stmt" data-scope="${st.scope}">
    <header class="stmt-head">
      <div><h3>${title}</h3>${rate ? html`<p>${money(rate)} every month</p>` : ''}</div>
      <dl>
        <div><dt>Brought forward from ${Number(st.year) - 1}</dt><dd>${money(st.opening)}${carriedAmt > 0 ? html`<small>${carriedOwed > 0 ? `${money(carriedOwed)} of it still unpaid` : 'cleared'}</small>` : ''}</dd></div>
        <div class="now"><dt>Balance now</dt><dd>${st.closing > 0 ? money(st.closing) : st.closing < 0 ? html`${money(-st.closing)} <small>paid ahead</small>` : html`KSh 0 <small>all clear</small>`}</dd></div>
      </dl>
    </header>
    <ol class="stmt-months">
      ${st.months.map((m, i) => {
        const [lbl, tone, ic] = STATE[m.state];
        return html`<li><button type="button" class="stmt-m s-${m.state}" data-month="${i}" data-scope="${st.scope}" ${m.state === 'upcoming' && !m.paidIn.length ? 'disabled' : ''}>
          <span class="mm">${SHORT(m.period)}</span>
          <span class="st tone-${tone}">${icon(ic)}${m.lateIn ? `Paid in ${SHORT(m.lateIn)}` : lbl}</span>
          <span class="pd">${m.received ? html`Paid <b>${money(m.received)}</b>` : m.state === 'upcoming' ? '' : html`<i>Nothing paid</i>`}</span>
          ${m.end !== null ? html`<span class="bl">Bal ${money(m.end)}</span>` : ''}
          ${m.pending.length ? html`<span class="pn">${icon('hourglass')}awaiting check</span>` : ''}
          ${m.corrections.length ? html`<span class="pn">${icon('pencil')}register correction</span>` : ''}
        </button></li>`;
      })}
    </ol>
    ${st.oneOff.length ? html`<p class="stmt-oneoff">${icon('info')}One-off payments this year (not part of the monthly levy): ${st.oneOff.map((p) => html`<a href="${'#'}" data-pay="${p.id}">${(p.allocations || [])[0]?.label || p.note || 'Payment'} ${money(p.amount)}, ${paidWhen(p)}</a>`)}</p>` : ''}
  </section>`;
}

/** "Estate levy Jan, Feb, Mar 2026: KSh 3,000 · Balance brought forward from 2025: KSh 2,000". */
function clearedText(p) {
  const groups = new Map();
  for (const a of p.allocations || []) {
    const carried = /brought forward|opening/i.test(a.label || '');
    const key = carried ? a.label : `${a.label || 'Levy'}|${String(a.period).slice(0, 4)}`;
    const g = groups.get(key) || { label: a.label || 'Levy', carried, year: String(a.period).slice(0, 4), months: [], amount: 0 };
    if (!carried) g.months.push(SHORT(a.period));
    g.amount += a.amount; groups.set(key, g);
  }
  const parts = [...groups.values()].map((g) => (g.carried ? `${g.label}: ${money(g.amount)}` : `${g.label} ${g.months.join(', ')} ${g.year}: ${money(g.amount)}`));
  if (p.unallocated) parts.push(`Paid ahead (credit): ${money(p.unallocated)}`);
  return parts.join(' · ');
}

function payBlock(p, receiptBase) {
  const sms = p.proof?.sms;
  return html`<article class="stmt-pay">
    <div class="sp-top"><b>${money(p.amount)}</b><span>${METHOD[p.method] || p.method}${p.ref ? html` · <span class="mono">${p.ref}</span>` : ''}</span>
      ${p.status === 'confirmed' && p.receiptNo && p.method !== 'adjustment' ? html`<a class="btn btn-sm" href="${receiptBase}/${p.id}">${icon('receipt')}${p.receiptNo}</a>` : p.receiptNo ? html`<span class="mono small muted">${p.receiptNo}</span>` : badge('Awaiting confirmation', 'warn')}</div>
    <dl class="sp-kv">
      <dt>Received</dt><dd>${paidWhen(p)}</dd>
      ${p.payerName ? html`<dt>From</dt><dd>${p.payerName}${p.phone ? ` · ${p.phone}` : ''}</dd>` : ''}
      ${(p.allocations || []).length || p.unallocated ? html`<dt>Cleared</dt><dd>${clearedText(p)}</dd>` : ''}
      ${p.note ? html`<dt>Note</dt><dd>${p.note}</dd>` : ''}
      ${p.confirmedBy ? html`<dt>Confirmed by</dt><dd>${p.confirmedBy}</dd>` : ''}
    </dl>
    ${sms ? html`<div class="proof-sms"><small>M-Pesa message</small><p>${sms}</p></div>` : ''}
    ${p.proof?.url ? html`<a class="btn btn-sm" href="${p.proof.url}" target="_blank" rel="noopener">${icon('image')}Screenshot</a>` : ''}
  </article>`;
}

/** The details of one month. */
export function openMonth(st, i, { title, receiptBase = '/portal/receipts' } = {}) {
  const m = st.months[i];
  const [lbl, tone] = STATE[m.state];
  const covered = m.coveredBy.filter((c) => c.pay.method !== 'adjustment');
  const corrected = m.coveredBy.filter((c) => c.pay.method === 'adjustment');
  openModal({
    title: `${MONTH(m.period)} · ${title}`, size: 'md',
    body: html`<div class="stmt-detail">
      <div class="sd-sum">
        <div><small>Levy for the month</small><b>${m.bill ? money(m.bill.amount) : 'Not billed'}</b>${m.bill ? html`<span class="tone-${tone}">${m.lateIn ? `Paid later, in ${MONTH(m.lateIn)}` : lbl}${m.state === 'partial' ? `: ${money(m.bill.paid)} of ${money(m.bill.amount)}` : ''}</span>` : ''}</div>
        <div><small>Received in ${SHORT(m.period)}</small><b>${money(m.received)}</b></div>
        <div><small>Balance</small><b>${m.end === null ? '-' : money(m.end)}</b><span class="muted">was ${money(m.start)} at the start</span></div>
      </div>
      ${m.bill ? html`<h4>How ${MONTH(m.period)} was paid</h4>
        ${m.bill.paid > 0 ? html`<ul class="sd-list">
          ${covered.map((c) => html`<li>${icon('circle-check')}<span><b>${money(c.amount)}</b> from the payment received ${paidWhen(c.pay)}${c.pay.ref ? html` (ref <span class="mono">${c.pay.ref}</span>)` : ''}${c.pay.receiptNo ? `, receipt ${c.pay.receiptNo}` : ''}</span></li>`)}
          ${corrected.map((c) => html`<li>${icon('pencil')}<span><b>${money(c.amount)}</b> by a register correction (${paidWhen(c.pay)})</span></li>`)}
          ${m.fromCredit > 0 ? html`<li>${icon('wallet')}<span><b>${money(m.fromCredit)}</b> from money paid ahead earlier</span></li>` : ''}
        </ul>` : html`<p class="muted small">Nothing has been paid towards this month yet${m.state === 'unpaid' ? '. Payments clear the oldest unpaid month of the year first.' : '.'}</p>`}` : html`<p class="muted small">No levy was billed for this month${m.state === 'none' ? ' (before the household joined the register, or not billed)' : ''}.</p>`}
      ${m.extra.map((b) => html`<p class="small">${icon('info')} ${b.label}: ${money(b.amount)}</p>`)}
      <h4>Money received in ${MONTH(m.period)}</h4>
      ${m.paidIn.length ? m.paidIn.map((p) => payBlock(p, receiptBase)) : html`<p class="muted small">No payment was received in this month.</p>`}
      ${m.pending.length ? html`<h4>Sent for confirmation</h4>${m.pending.map((p) => payBlock(p, receiptBase))}` : ''}
      ${m.corrections.length ? html`<h4>Register corrections</h4>${m.corrections.map((p) => payBlock(p, receiptBase))}` : ''}
    </div>`,
    foot: html`<button class="btn btn-primary" data-close>Close</button>`,
  });
}

/** Opens one payment on its own (used for one-off payments). */
export function openPayment(p, { receiptBase = '/portal/receipts' } = {}) {
  openModal({ title: `Payment · ${paidWhen(p)}`, size: 'md', body: html`<div class="stmt-detail">${payBlock(p, receiptBase)}</div>`, foot: html`<button class="btn btn-primary" data-close>Close</button>` });
}

/** Wires clicks on calendars inside `root` (statements: { estate, avenue } as built by yearStatement). */
export function bindCalendars(root, getStatements, titles, receiptBase) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('.stmt-m[data-month]');
    if (b) { const st = getStatements()[b.dataset.scope]; if (st) openMonth(st, Number(b.dataset.month), { title: titles[b.dataset.scope], receiptBase }); return; }
    const a = e.target.closest('.stmt-oneoff [data-pay]');
    if (a) {
      e.preventDefault();
      const all = Object.values(getStatements()).flatMap((s) => s?.oneOff || []);
      const p = all.find((x) => x.id === a.dataset.pay); if (p) openPayment(p, { receiptBase });
    }
  });
}

/** The statement as rows for a CSV export, in the registers' layout. */
export function statementRows(st, label) {
  return [
    [label, 'Brought forward', '', '', st.opening],
    ...st.months.filter((m) => m.end !== null).map((m) => [label, MONTH(m.period), m.bill?.amount || 0, m.received, m.end, STATE[m.state][0]]),
  ];
}
