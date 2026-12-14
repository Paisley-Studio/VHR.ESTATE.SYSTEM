// Payments & receipts. Residents' M-Pesa codes wait here for confirmation: avenue admins confirm
// avenue-levy payments, the estate team confirms estate-levy payments. Confirming allocates the money
// to the household's oldest bills and issues a numbered receipt. Cash / bank payments are recorded here.
import { html, mount, $, debounce } from '../core/dom.js';
import { icon, empty, pageHead, status, tabs, kv } from '../components/ui.js';
import { formModal } from '../components/form.js';
import { openModal } from '../components/modal.js';
import { toast, toastError } from '../components/toast.js';
import { isAvenueAdmin, scopeAvenue } from '../core/session.js';
import * as db from '../services/db.js';
import { api } from '../services/api.js';
import { content, avenueName, invalidate } from '../services/content.js';
import { money, fmtDateTime, downloadCsv, sum, today, label } from '../core/format.js';
import { paidWhen } from '../components/statement.js';
import { editPayment, voidPayment } from '../components/ledger-edit.js';

const METHOD = { mpesa_stk: 'M-Pesa prompt', mpesa_code: 'M-Pesa message / code', bank: 'Bank statement', cash: 'Cash', cheque: 'Cheque', register: 'Contributions register', adjustment: 'Register correction' };

export default async function payments({ el }) {
  const { avenues } = await content();
  const scope = scopeAvenue();
  let rows = []; let tab = 'pending'; let q = '';
  const mine = (p) => !isAvenueAdmin() || p.scope === 'avenue';
  mount(el, html`
    ${pageHead({ title: 'Payments & receipts', icon: 'hand-coins', lede: isAvenueAdmin() ? 'Confirm avenue-levy payments from your residents. Estate-levy payments are confirmed by the estate treasurer.' : 'Confirm M-Pesa codes, record cash and bank payments, and find any receipt.', actions: html`<button class="btn" data-csv>${icon('download')}CSV</button><button class="btn" data-payto>${icon('smartphone')}Avenue levy & payment details</button><button class="btn btn-primary" data-record>${icon('plus')}Record a payment</button>` })}
    <div class="row row-wrap" style="justify-content:space-between"><div data-tabs></div><label class="search" style="min-width:240px">${icon('search')}<input class="input" placeholder="Name, house, code or receipt" data-q></label></div>
    <div data-list class="mt"><div class="loading"><div class="spinner"></div></div></div>`);
  const shown = () => rows.filter((p) => (tab === 'all' || p.status === tab) && (!q || `${p.payerName} ${p.house} ${p.ref} ${p.receiptNo} ${p.serial}`.toLowerCase().includes(q)));
  const draw = () => {
    const n = (s) => rows.filter((p) => p.status === s && mine(p)).length;
    mount($('[data-tabs]', el), tabs([['pending', 'To confirm', n('pending')], ['confirmed', 'Confirmed'], ['rejected', 'Rejected'], ['void', 'Cancelled'], ['all', 'All']], tab));
    const s = shown();
    mount($('[data-list]', el), s.length ? html`<section class="card card-flush"><div class="table-wrap"><table class="table"><thead><tr><th>Date</th><th>From</th><th>To</th><th>Method</th><th class="right">Amount</th><th>Status</th><th class="right">Actions</th></tr></thead><tbody>
      ${s.map((p) => html`<tr><td>${p.source ? paidWhen(p) : fmtDateTime(p.createdAt)}</td><td><b>${p.payerName}</b><br><small class="muted">House ${p.house} · ${avenueName(avenues, p.avenue)}</small></td><td>${p.scope === 'avenue' ? 'Avenue levy' : 'Estate levy'}</td><td>${METHOD[p.method] || p.method}${p.ref ? html`<br><small class="mono">${p.ref}</small>` : ''}</td><td class="right mono"><b>${p.status === 'void' ? html`<s>${money(p.original?.amount ?? p.amount)}</s>` : money(p.amount)}</b></td><td>${status(p.status)}${p.receiptNo ? html`<br><small class="mono muted">${p.receiptNo}</small>` : ''}</td>
        <td class="right nowrap">${p.status === 'pending' && mine(p) ? html`<button class="btn btn-sm btn-primary" data-confirm="${p.id}">${icon('check')}Confirm</button><button class="btn btn-sm btn-danger" data-reject="${p.id}">${icon('x')}</button>` : ''}${p.status === 'confirmed' ? html`<a class="btn btn-sm" href="/admin/receipts/${p.id}">${icon('receipt')}Receipt</a>${isAvenueAdmin() ? '' : html` <button class="btn btn-sm" data-edit="pay:${p.id}" title="Edit payment">${icon('pencil')}</button> <button class="btn btn-sm" data-del="pay:${p.id}" title="Cancel payment">${icon('trash-2')}</button>`}` : ''}</td></tr>`)}
    </tbody></table></div><div class="table-foot small muted">Total shown: <b>${money(sum(s, (p) => p.amount))}</b></div></section>` : empty({ icon: 'hand-coins', title: tab === 'pending' ? 'Nothing to confirm' : 'No payments here', text: tab === 'pending' ? 'M-Pesa codes residents submit appear here.' : '' }));
  };

  const confirmPay = (p) => {
    const r = p.proof?.read || null;
    const serialAcct = String(p.serial || '').replace(/-/g, '');
    const checks = r ? [
      [r.code === p.ref, `Code in the message matches (${r.code || 'none found'})`],
      [Math.abs((r.amount || 0) - p.amount) < 0.5, `Amount in the message ${money(r.amount || 0)} ${Math.abs((r.amount || 0) - p.amount) < 0.5 ? 'matches' : `differs from the ${money(p.amount)} claimed`}`],
      ...(r.account ? [[r.account.replace(/-/g, '') === serialAcct, `Account in the message: ${r.account}${r.account.replace(/-/g, '') === serialAcct ? ' (their serial)' : ''}`]] : []),
      ...(r.date ? [[true, `Paid on ${r.date} at ${r.time}`]] : []),
      ...(r.to ? [[true, `Sent to ${r.to}`]] : []),
    ] : [];
    const m = openModal({ title: 'Confirm payment', size: 'md', body: html`${kv([['From', `${p.payerName} · House ${p.house}`], ['Serial', p.serial], ['M-Pesa code', html`<b class="mono">${p.ref || '-'}</b>`], ['Amount claimed', money(p.amount)], ['For', (p.allocations || []).map((a) => `${label(a.type)} ${a.period}`).join(', ')]])}
      ${p.proof?.sms ? html`<div class="proof-sms mt"><small>Message the resident pasted</small><p>${p.proof.sms}</p></div>` : ''}
      ${checks.length ? html`<ul class="proof-checks">${checks.map(([ok, t]) => html`<li class="${ok ? 'ok' : 'bad'}">${icon(ok ? 'circle-check' : 'triangle-alert')}${t}</li>`)}</ul>` : ''}
      ${p.proof?.url ? html`<a class="btn btn-sm mt" href="${p.proof.url}" target="_blank" rel="noopener">${icon('image')}Open the screenshot</a>` : ''}
      <p class="small muted mt">Check the code and amount against ${p.scope === 'avenue' ? 'the avenue M-Pesa statement / messages' : 'the estate M-Pesa or bank statement'} before confirming.</p>
      <div class="field mt"><label>Amount actually received (KES)</label><input class="input" type="number" data-amt value="${p.amount}" min="1"></div>`,
      foot: html`<button class="btn" data-close>Cancel</button><button class="btn btn-primary" data-ok>${icon('circle-check')}Confirm & issue receipt</button>` });
    $('[data-ok]', m.el).addEventListener('click', async () => {
      try { const r = await api.post(`/admin/payments/${p.id}/confirm`, { amount: Number($('[data-amt]', m.el).value) }); m.close(); toast(`Confirmed. Receipt ${r.receiptNo} issued.`); } catch (err) { toastError(err); }
    });
  };

  const record = async () => {
    const homes = await db.list('households', scope ? { where: [['avenue', '==', scope]] } : { limit: 3000 });
    formModal({
      title: 'Record a payment', size: 'lg', submitLabel: 'Record & issue receipt',
      intro: html`<p class="muted">For cash, cheques and bank deposits. The money is applied to the household's oldest unpaid bills first.</p>`,
      values: { method: 'cash', scope: isAvenueAdmin() ? 'avenue' : 'estate', date: today() },
      fields: [
        { name: 'household', label: 'Household', type: 'select', required: true, options: homes.filter((h) => h.status !== 'moved_out').sort((a, b) => a.avenue.localeCompare(b.avenue) || String(a.house).localeCompare(String(b.house), undefined, { numeric: true })).map((h) => [h.id, `${avenueName(avenues, h.avenue)} · House ${h.house} · ${h.headName}`]) },
        isAvenueAdmin() ? null : { name: 'scope', label: 'Paid towards', type: 'select', span: 6, options: [['estate', 'Estate levy & special contributions'], ['avenue', 'Avenue levy']] },
        { name: 'amount', label: 'Amount (KES)', type: 'number', required: true, min: 1, span: 6 },
        { name: 'method', label: 'Method', type: 'select', span: 4, options: [['cash', 'Cash'], ['bank', 'Bank deposit'], ['cheque', 'Cheque'], ['mpesa_code', 'M-Pesa (code)']] },
        { name: 'ref', label: 'Reference / code', span: 4 }, { name: 'date', label: 'Date received', type: 'date', span: 4 },
        { name: 'note', label: 'Note', maxlength: 200 },
      ],
      onSubmit: async (v) => { const r = await api.post('/admin/payments', { ...v, scope: isAvenueAdmin() ? 'avenue' : v.scope }); toast(`Recorded. Receipt ${r.receiptNo}.`); },
    });
  };

  el.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; draw(); return; }
    if (e.target.closest('[data-record]')) { record(); return; }
    const ed = e.target.closest('[data-edit^="pay:"], [data-del^="pay:"]');
    if (ed) { const id = (ed.dataset.edit || ed.dataset.del).slice(4); const p = rows.find((x) => x.id === id); if (p) (ed.dataset.edit ? editPayment : voidPayment)(p); return; }
    if (e.target.closest('[data-payto]')) {
      const av = scope ? avenues.find((a) => a.id === scope) : null;
      const first = av || avenues[0];
      formModal({ title: 'Avenue levy & payment details', size: 'md', submitLabel: 'Save',
        intro: html`<p class="muted">Each avenue sets its own monthly levy (0 if it has none). Residents of the avenue see these details when they pay, then send you the M-Pesa confirmation message to check.</p>`,
        values: { avenue: first?.id, levy: first?.levy || 0, payInfo: first?.payInfo || '', ...(first?.payTo || { method: 'till' }) },
        fields: [
          scope ? null : { name: 'avenue', label: 'Avenue', type: 'select', required: true, options: avenues.map((a) => [a.id, a.name]), hint: 'Saved values for other avenues are kept; choose the avenue first.' },
          { name: 'levy', label: 'Avenue levy per month (KES)', type: 'number', min: 0, span: 6 },
          { name: 'method', label: 'M-Pesa type', type: 'select', span: 6, options: [['till', 'Buy Goods (till)'], ['paybill', 'Paybill'], ['phone', 'Send Money (phone number)']] },
          { name: 'number', label: 'Till / paybill / phone number', required: true, span: 6 },
          { name: 'account', label: 'Account number (paybill only)', span: 6, placeholder: 'e.g. their serial' },
          { name: 'name', label: 'Name shown on M-Pesa', span: 6, placeholder: 'e.g. 8TH AVENUE KITTY' },
          { name: 'payInfo', label: 'Payment details residents see', type: 'textarea', rows: 3, placeholder: '8th Avenue security levy: Ksh 500 per month. Pay by M-Pesa (Send Money) to 07XX XXX XXX.' },
        ],
        onSubmit: async (v) => { await api.post(`/admin/avenues/${scope || v.avenue}/payto`, v); invalidate(); toast('Saved. Residents see the new details on their next visit.'); } });
      return;
    }
    if (e.target.closest('[data-csv]')) { downloadCsv('VHR-payments.csv', ['Date', 'Payer', 'Serial', 'House', 'Avenue', 'To', 'Method', 'Reference', 'Amount', 'Status', 'Receipt'], shown().map((p) => [p.source ? paidWhen(p) : fmtDateTime(p.createdAt), p.payerName, p.serial, p.house, avenueName(avenues, p.avenue), p.scope, p.method, p.ref || '', p.amount, p.status, p.receiptNo || ''])); return; }
    const c = e.target.closest('[data-confirm]'); if (c) { confirmPay(rows.find((p) => p.id === c.dataset.confirm)); return; }
    const r = e.target.closest('[data-reject]');
    if (r) {
      const p = rows.find((x) => x.id === r.dataset.reject);
      formModal({ title: 'Reject payment', size: 'sm', submitLabel: 'Reject', fields: [{ name: 'reason', label: 'Reason (the resident sees this)', required: true, placeholder: 'Code not found on the paybill statement' }], onSubmit: async (v) => { await api.post(`/admin/payments/${p.id}/reject`, v); toast('Rejected.'); } });
    }
  });
  $('[data-q]', el).addEventListener('input', debounce((e) => { q = e.target.value.toLowerCase(); draw(); }, 150));
  return db.watch('payments', scope ? { where: [['avenue', '==', scope]] } : { orderBy: ['createdAt', 'desc'], limit: 1500 }, (r) => { rows = r.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)); draw(); }, (e) => mount($('[data-list]', el), empty({ icon: 'triangle-alert', title: 'Could not load', text: e.message })));
}
