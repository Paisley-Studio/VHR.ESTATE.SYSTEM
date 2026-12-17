// Levies & payments: the household's month-by-month statement (estate kitty and avenue levy), its
// payments and receipts, and paying.
// Manual mode (M-Pesa integration OFF in Estate settings, the default): the avenue levy is paid by
// M-Pesa to the avenue and proven here (pasted SMS / code / screenshot) for the avenue admin to
// confirm; the estate levy is paid to the estate bank account and matched from the bank statement.
// Integration ON: the M-Pesa prompt (confirmed automatically) or paybill + code, as before.
import { html, mount, $, $$, busy } from '../core/dom.js';
import { icon, card, empty, status, badge, alert } from '../components/ui.js';
import { formModal } from '../components/form.js';
import { openModal } from '../components/modal.js';
import { toast, toastError } from '../components/toast.js';
import { session } from '../core/session.js';
import * as db from '../services/db.js';
import { api } from '../services/api.js';
import { content } from '../services/content.js';
import { uploadFile, pickFiles } from '../services/files.js';
import { money, fmtDate, sum, millis, downloadCsv, fmtPhone, dayKey } from '../core/format.js';
import { yearStatement, calendar, bindCalendars, statementRows, paidMonth, paidWhen, METHOD } from '../components/statement.js';
import { BILL_TYPES } from '../config/estate.js';

/** Payment instructions written by the estate (everyone) and by the avenue (its residents). */
export function payInfo(estate, avenue) {
  const lines = (t) => String(t || '').trim();
  // A switched-off avenue levy (levy 0) is treated as removed: its payment details are not shown.
  const est = lines(estate?.payInfo); const av = Number(avenue?.levy) > 0 ? lines(avenue?.payInfo) : '';
  if (!est && !av) return '';
  return html`<div class="pay-info">
    ${est ? html`<div><h4>${icon('landmark')}Estate kitty</h4><p>${est}</p></div>` : ''}
    ${av ? html`<div><h4>${icon('trees')}${avenue.name}${Number(avenue.levy) ? ` · ${money(avenue.levy)} a month` : ''}</h4><p>${av}</p></div>` : ''}
  </div>`;
}

const periodLabel = (p) => new Date(`${p}-15T12:00:00Z`).toLocaleDateString('en-KE', { month: 'long', year: 'numeric' });
const PAYTO = { till: 'Buy Goods (till)', paybill: 'Paybill', phone: 'Send Money to' };

/** The levies this household can pay now: estate, avenue and each open special contribution. */
export function levyChoices(bills, avenue) {
  const open = bills.filter((b) => b.status !== 'paid');
  const owed = (fn) => sum(open.filter(fn), (b) => b.amount - (b.paid || 0));
  const list = [{ id: 'estate', label: 'Estate levy', hint: 'Security & road maintenance', owed: owed((b) => b.type === 'estate'), icon: 'landmark' }];
  if (Number(avenue?.levy) || open.some((b) => b.type === 'avenue')) list.push({ id: 'avenue', label: `${avenue?.name || 'Avenue'} levy`, hint: 'Paid to your avenue', owed: owed((b) => b.type === 'avenue'), icon: 'trees' });
  const specials = [...new Set(open.filter((b) => b.type === 'special').map((b) => b.label || 'Special contribution'))];
  specials.forEach((l) => list.push({ id: `special:${l}`, label: l, hint: 'Special contribution', owed: owed((b) => b.type === 'special' && (b.label || 'Special contribution') === l), icon: 'heart-handshake' }));
  return list;
}

/**
 * Pay → choose the levy → amount → payment code → screenshots (optional, several). A resident can add
 * several payments and send them together. Finance checks every code against the estate bank statement
 * and approves; the receipt then appears on this page.
 */
export function payModal(bills, estate, avenue = null) {
  const choices = levyChoices(bills, avenue);
  const bank = estate.bank || {}; const to = avenue?.payTo;
  const blank = (levy) => ({ levy, amount: '', ref: '', proofs: [] });
  const items = [blank((choices.find((c) => c.owed > 0) || choices[0]).id)];
  const m = openModal({
    title: 'Pay levies', size: 'md',
    body: html`
      <details class="howpay"><summary>${icon('info')}Where to pay</summary>
        <div class="howpay-grid">
          <div><b>${icon('landmark')}Estate levy</b>${bank.account ? html`<span>${bank.name || 'Bank'}${bank.branch ? `, ${bank.branch}` : ''}</span><span>Account <b class="mono">${bank.account}</b>${bank.accountName ? ` · ${bank.accountName}` : ''}</span>` : html`<span>${estate.payInfo || 'Estate bank account (details from the estate office)'}</span>`}${estate.paybill?.number ? html`<span>Or paybill <b class="mono">${estate.paybill.number}</b></span>` : ''}</div>
          ${avenue && Number(avenue.levy) > 0 ? html`<div><b>${icon('trees')}${avenue.name} levy</b>${to?.number ? html`<span>${PAYTO[to.method] || 'Pay to'} <b class="mono">${to.number}</b>${to.account ? ` · account ${to.account}` : ''}</span>` : html`<span>${avenue.payInfo || 'Ask your avenue admin'}</span>`}</div>` : ''}
          <div class="howpay-ref">Use your serial <b class="mono">${session.serial}</b> as the reference.</div>
        </div>
      </details>
      <div data-items></div>
      <button class="btn btn-block mt" type="button" data-more>${icon('plus')}Add another payment</button>
      <div class="pay-total"><span>Total to review</span><b data-total></b></div>
      <p class="tiny muted">Finance checks each payment code against the estate bank statement. Once it matches, your receipt appears on this page and your balance updates.</p>`,
    foot: html`<button class="btn" data-close>Cancel</button><button class="btn btn-primary" data-send>${icon('send')}Submit for review</button>`,
  });
  const box = $('[data-items]', m.el);
  const total = () => money(sum(items, (it) => Number(it.amount) || 0));
  const levyOpt = (sel) => choices.map((c) => html`<option value="${c.id}" ${c.id === sel ? 'selected' : ''}>${c.label}${c.owed > 0 ? ` · owing ${money(c.owed)}` : ''}</option>`);
  const isPdf = (u) => /\.pdf$/i.test(u.name || u.url || '');
  const draw = () => {
    mount(box, items.map((it, i) => html`
      <section class="pay-item" data-i="${i}">
        <header><span class="pay-n">${i + 1}</span><b>Payment ${i + 1}</b>${items.length > 1 ? html`<button class="icon-btn" type="button" data-drop="${i}" aria-label="Remove">${icon('x')}</button>` : ''}</header>
        <div class="field"><label>Which levy are you paying?</label><select class="select" data-k="levy">${levyOpt(it.levy)}</select></div>
        <div class="form-grid"><div class="field span-6"><label>Amount paid (KES)</label><input class="input" data-k="amount" type="number" min="1" inputmode="decimal" placeholder="${choices.find((c) => c.id === it.levy)?.owed || 'e.g. 1000'}" value="${it.amount}"></div>
          <div class="field span-6"><label>Payment code</label><input class="input mono" data-k="ref" placeholder="e.g. SKL4H7XQ2P" maxlength="20" value="${it.ref}" style="text-transform:uppercase"></div></div>
        <div class="shots">${it.proofs.map((u, k) => html`<span class="shot">${isPdf(u) ? html`<span class="pdf">${icon('file-text')}</span>` : html`<img src="${u.preview || u.url}" alt="">`}<button type="button" data-unshot="${i}:${k}" aria-label="Remove">${icon('x')}</button></span>`)}
          <button type="button" class="shot add" data-shot="${i}">${icon('image-plus')}<span>${it.proofs.length ? 'Add more' : 'Screenshots (optional)'}</span></button></div>
      </section>`));
    $('[data-total]', m.el).textContent = total();
  };
  draw();
  box.addEventListener('input', (e) => {
    const f = e.target.closest('[data-k]'); if (!f || f.dataset.k === 'levy') return;
    const i = Number(f.closest('[data-i]').dataset.i);
    if (f.dataset.k === 'ref') f.value = f.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    items[i][f.dataset.k] = f.value;
    $('[data-total]', m.el).textContent = total();
  });
  box.addEventListener('change', (e) => { const f = e.target.closest('[data-k="levy"]'); if (f) { items[Number(f.closest('[data-i]').dataset.i)].levy = f.value; draw(); } });
  m.el.addEventListener('click', async (e) => {
    if (e.target.closest('[data-more]')) {
      if (items.length >= 10) { toast('Up to 10 payments at a time.', 'info'); return; }
      const used = new Set(items.map((x) => x.levy));
      items.push(blank((choices.find((c) => !used.has(c.id) && c.owed > 0) || choices[0]).id)); draw();
      $$('.pay-item', m.el).at(-1)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }
    const d = e.target.closest('[data-drop]'); if (d) { items.splice(Number(d.dataset.drop), 1); draw(); return; }
    const un = e.target.closest('[data-unshot]'); if (un) { const [i, k] = un.dataset.unshot.split(':').map(Number); items[i].proofs.splice(k, 1); draw(); return; }
    const sh = e.target.closest('[data-shot]');
    if (sh) {
      const i = Number(sh.dataset.shot);
      const files = await pickFiles({ accept: 'image/*,application/pdf', multiple: true }); if (!files.length) return;
      busy(sh, async () => {
        for (const f of files.slice(0, Math.max(0, 6 - items[i].proofs.length))) {
          try { const up = await uploadFile(f, 'proof'); items[i].proofs.push({ url: up.url, name: f.name, preview: f.type.startsWith('image/') ? URL.createObjectURL(f) : '' }); } catch (err) { toastError(err); }
        }
        draw();
      }, 'Uploading');
      return;
    }
    const send = e.target.closest('[data-send]');
    if (!send) return;
    for (const [i, it] of items.entries()) {
      if (!(Number(it.amount) >= 1)) { toast(`Payment ${i + 1}: enter the amount you paid.`, 'bad'); $(`[data-i="${i}"] [data-k="amount"]`, m.el)?.focus(); return; }
      if (!/^[A-Z0-9]{6,20}$/.test(it.ref)) { toast(`Payment ${i + 1}: enter the payment code from your M-Pesa or bank message.`, 'bad'); $(`[data-i="${i}"] [data-k="ref"]`, m.el)?.focus(); return; }
    }
    busy(send, async () => {
      try {
        const r = await api.post('/pay/submit', { items: items.map((it) => ({ levy: it.levy, amount: Number(it.amount), ref: it.ref, proofs: it.proofs.map((p) => p.url) })) });
        mount($('.modal-body', m.el), html`<div class="pay-sent">
          <svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/><path d="M15 27l7 7 15-16"/></svg>
          <h3>Sent for review</h3><p>${r.count} payment${r.count > 1 ? 's' : ''} · <b>${money(r.total)}</b></p>
          <p class="muted small">${r.matched ? `${r.matched} already found on the bank statement. ` : ''}Finance checks each code against the estate bank statement. Your receipt appears on this page as soon as it is approved.</p></div>`);
        const foot = $('.modal-foot', m.el); if (foot) mount(foot, html`<button class="btn btn-primary" data-close>Done</button>`);
      } catch (err) { toastError(err); }
    }, 'Sending');
  });
}

export default async function payments({ el, query }) {
  const c = await content();
  const myAvenue = () => c.avenues.find((a) => a.id === session.avenue) || null;
  const manual = c.estate.mpesa?.stk !== true;
  const av = myAvenue();
  const year = dayKey().slice(0, 4);
  const titles = { estate: 'Estate kitty (security & road maintenance)', avenue: `${av?.name || 'Avenue'} levy` };
  mount(el, html`
    <div class="page-head"><div><h1><span class="page-icon">${icon('wallet')}</span>Levies & payments</h1><p class="lede">Estate levy ${money(c.estate.levies.estate)}${Number(av?.levy) ? ` + ${av.name} levy ${money(av.levy)}` : ''} every month, due by the ${c.estate.levies.dueDay}th. Tap a month to see how it was paid.</p></div>
      <div class="row row-wrap"><button class="btn" data-csv>${icon('download')}Statement (CSV)</button><button class="btn btn-primary" data-pay>${icon('wallet')}Pay</button></div></div>
    <div class="kpi-band" data-kpis></div>
    <div data-cal><div class="loading"><div class="spinner"></div></div></div>
    ${payInfo(c.estate, av)}
    ${card({ title: 'Payments & receipts', icon: 'hand-coins', flush: true, body: html`<div data-pays><div class="loading"><div class="spinner"></div></div></div>` })}`);
  let bills = []; let pays = []; let home = {}; let st = {};
  const draw = () => {
    const owed = sum(bills.filter((b) => b.status !== 'paid'), (b) => b.amount - (b.paid || 0));
    st = { estate: yearStatement({ bills, pays, scope: 'estate', year, household: home }) };
    if (bills.some((b) => b.type === 'avenue') || Number(av?.levy)) st.avenue = yearStatement({ bills, pays, scope: 'avenue', year, household: home });
    const confirmed = pays.filter((p) => p.status === 'confirmed' && p.method !== 'adjustment');
    const paidYear = sum(confirmed.filter((p) => paidMonth(p).startsWith(year)), (p) => p.amount);
    mount($('[data-kpis]', el), html`
      <div class="kpi dark"><small>${icon('wallet')}Balance now</small><b>${money(owed)}</b><span>${owed ? `${st.avenue ? `Estate ${money(st.estate.closing)} · ${av?.short || 'Avenue'} ${money(st.avenue.closing)}` : 'Pay any time from this page'}` : 'All paid up'}</span></div>
      <div class="kpi" style="--k:#E3F4EC"><small>${icon('circle-check')}Paid in ${year}</small><b>${money(paidYear)}</b><span>${confirmed.filter((p) => paidMonth(p).startsWith(year)).length} payments</span></div>
      <div class="kpi" style="--k:#FFF0E2"><small>${icon('hourglass')}Awaiting confirmation</small><b>${pays.filter((p) => p.status === 'pending').length}</b><span>Sent for review</span></div>
      <div class="kpi"><small>${icon('key-round')}Your payment reference</small><b style="font-size:1.15rem">${session.serial}</b><span>${manual ? 'Use it as the bank / M-Pesa reference' : 'Use your serial as the account number'}</span></div>`);
    mount($('[data-cal]', el), bills.length || pays.length ? html`
      ${calendar(st.estate, { title: titles.estate, rate: c.estate.levies.estate })}
      ${st.avenue ? calendar(st.avenue, { title: titles.avenue, rate: Number(av?.levy) || 0 }) : ''}`
      : empty({ icon: 'calendar-days', title: 'No bills yet', text: 'Monthly levies appear here when the estate bills them.' }));
    const back = pays.filter((p) => p.status === 'returned');
    mount($('[data-pays]', el), pays.length ? html`${back.length ? html`<div class="mb">${alert(`Finance sent ${back.length === 1 ? 'a payment' : `${back.length} payments`} back for you to correct. Press "Correct and resend" below.`, 'warn', 'undo-2')}</div>` : ''}<div class="table-wrap"><table class="table"><thead><tr><th>Received</th><th>To</th><th>Method</th><th class="right">Amount</th><th>Status</th><th></th></tr></thead><tbody>
      ${[...pays].sort((a, b) => paidMonth(b).localeCompare(paidMonth(a)) || millis(b.createdAt) - millis(a.createdAt)).map((p) => html`<tr><td>${paidWhen(p)}</td><td>${p.levyLabel || (p.scope === 'avenue' ? 'Avenue' : 'Estate')}</td><td>${METHOD[p.method] || p.method}${p.ref ? html`<br><small class="muted mono">${p.ref}</small>` : ''}${p.method === 'adjustment' && p.note ? html`<br><small class="muted">${p.note}</small>` : ''}</td><td class="right mono">${money(p.amount)}</td><td>${p.status === 'pending' ? badge(p.recon?.state === 'match' ? 'Found on the bank statement' : 'Under review', p.recon?.state === 'match' ? 'ok' : 'warn') : status(p.status)}${p.status === 'rejected' && p.failReason ? html`<br><small class="muted">${p.failReason}</small>` : ''}${p.status === 'returned' ? html`<br><small class="text-bad">${p.returnReason || 'Please correct this payment.'}</small>` : ''}</td><td class="right">${p.status === 'confirmed' && p.method !== 'adjustment' ? html`<a class="btn btn-sm" href="/portal/receipts/${p.id}">${icon('receipt')}Receipt</a>` : ''}${p.status === 'returned' ? html`<button class="btn btn-sm btn-primary" data-fix="${p.id}">${icon('pencil')}Correct and resend</button>` : ''}</td></tr>`)}
    </tbody></table></div>` : empty({ icon: 'hand-coins', title: 'No payments yet' }));
  };
  bindCalendars(el, () => st, titles, '/portal/receipts');
  const subs = [
    db.watch('bills', { where: [['household', '==', session.hh]] }, (r) => { bills = r; draw(); if (query.pay && !draw.opened) { draw.opened = true; payModal(bills, c.estate, myAvenue()); } }, (e) => mount($('[data-cal]', el), empty({ icon: 'triangle-alert', title: 'Could not load', text: e.message }))),
    db.watch('payments', { where: [['household', '==', session.hh]], orderBy: ['createdAt', 'desc'], limit: 300 }, (r) => { pays = r; draw(); }, () => {}),
  ];
  db.get('households', session.hh).then((h) => { home = h || {}; draw(); }).catch(() => {});
  el.addEventListener('click', (e) => {
    const fx = e.target.closest('[data-fix]');
    if (fx) {
      const p = pays.find((x) => x.id === fx.dataset.fix);
      if (p) formModal({ title: 'Correct your payment', size: 'md', submitLabel: 'Send again', values: { ref: p.ref, amount: p.amount, paidOn: p.paidOn || '', note: p.note || '' },
        intro: alert(html`<b>Finance says:</b> ${p.returnReason || 'Please check this payment.'}`, 'warn', 'undo-2'),
        fields: [{ name: 'ref', label: 'Payment code (from the M-Pesa or bank message)', required: true, span: 6 }, { name: 'amount', label: 'Amount paid (KES)', type: 'number', required: true, min: 1, span: 6 },
          { name: 'paidOn', label: 'Date you paid', type: 'date', span: 6 }, { name: 'note', label: 'Note for Finance (optional)', span: 6 }],
        onSubmit: async (v) => { await api.post(`/pay/${p.id}/resubmit`, v); toast('Sent again. Finance will check it against the bank statement.'); } });
      return;
    }
    if (e.target.closest('[data-pay]') && !e.target.closest('.stmt')) payModal(bills, c.estate, myAvenue());
    if (e.target.closest('[data-csv]')) downloadCsv(`VHR-statement-${session.serial}.csv`, ['Account', 'Month', 'Levy (KES)', 'Paid in month (KES)', 'Balance at month end (KES)', 'Month status'],
      Object.entries(st).flatMap(([k, s]) => statementRows(s, k === 'avenue' ? titles.avenue : 'Estate kitty')));
  });
  return () => subs.forEach((o) => o());
}
