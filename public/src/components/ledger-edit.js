// Editing the financial records: one bill, one confirmed payment, a household's credit, and many bills at
// once. Used by Balances & arrears (a household's records), Payments & receipts and Billing & levies.
// Every dialog asks for a reason; the Worker keeps the books consistent and writes the activity log.
// Each function resolves to true when something was saved (so the page can redraw), else null.
import { html, mount, $ } from '../core/dom.js';
import { alert } from './ui.js';
import { formModal } from './form.js';
import { toast } from './toast.js';
import { api } from '../services/api.js';
import { money, toDate, dayKey } from '../core/format.js';

const REASON = { name: 'reason', label: 'Reason for the change', required: true, maxlength: 200, placeholder: 'e.g. Wrong amount typed from the register', hint: 'Saved in the activity log with the old and new numbers.' };
const mName = (p) => new Date(`${p}-15T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
const TYPE = { estate: 'Estate levy', avenue: 'Avenue levy', special: 'Special contribution' };
const billName = (b) => `${b.label || TYPE[b.type] || b.type}${b.carried ? '' : ` · ${mName(b.period)}`}`;

export function editBill(b) {
  return formModal({
    title: 'Edit bill', size: 'md', submitLabel: 'Save bill',
    intro: html`<p class="muted"><b>${billName(b)}</b> · House ${b.house}</p>${b.original ? html`<p class="small muted">Originally ${money(b.original.amount)} billed, ${money(b.original.paid)} paid.</p>` : ''}`,
    values: { amount: b.amount, paid: b.paid || 0, label: b.label || '', dueDate: b.dueDate || '' },
    fields: [
      { name: 'amount', label: 'Amount billed (KES)', type: 'number', min: 0, required: true, span: 6, hint: '0 waives the bill.' },
      { name: 'paid', label: 'Amount paid on it (KES)', type: 'number', min: 0, span: 6, hint: 'Leave as it is unless the register says otherwise.' },
      { name: 'label', label: 'Description', maxlength: 80, span: 6 },
      { name: 'dueDate', label: 'Due date', type: 'date', span: 6 },
      REASON,
    ],
    onSubmit: async (v) => {
      const body = { amount: v.amount, label: v.label, dueDate: v.dueDate, reason: v.reason };
      // Only send "paid" when it was changed by hand: otherwise the server moves any excess to credit.
      if (Number(v.paid) !== Number(b.paid || 0)) body.paid = v.paid;
      await api.patch(`/admin/bills/${b.id}`, body);
      toast('Bill updated.');
    },
  });
}

export function addBill(h) {
  return formModal({
    title: `Add a bill · House ${h.house}`, size: 'md', submitLabel: 'Add bill',
    intro: html`<p class="muted">For a month that was missed, arrears brought forward, or a one-off charge. Any credit the household has is used on it.</p>`,
    values: { type: 'estate', period: dayKey().slice(0, 7) },
    fields: [
      { name: 'type', label: 'Account', type: 'select', span: 6, options: [['estate', 'Estate levy'], ['avenue', 'Avenue levy'], ['special', 'Special contribution / other']] },
      { name: 'period', label: 'Month (YYYY-MM)', required: true, span: 6, placeholder: '2026-12', validate: (x) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(x) ? '' : 'Use the form YYYY-MM.') },
      { name: 'amount', label: 'Amount (KES)', type: 'number', min: 1, required: true, span: 6 },
      { name: 'label', label: 'Description', maxlength: 80, span: 6, placeholder: 'e.g. Balance brought forward' },
      { name: 'carried', label: 'Arrears from an earlier year (brought forward)', type: 'checkbox' },
      REASON,
    ],
    onSubmit: async (v) => { await api.post('/admin/bills', { ...v, household: h.id }); toast('Bill added.'); },
  });
}

export function deleteBill(b) {
  return formModal({
    title: 'Remove bill', size: 'sm', submitLabel: 'Remove bill',
    intro: html`<p><b>${billName(b)}</b> · House ${b.house} · ${money(b.amount)}</p>${b.paid > 0 ? alert(`${money(b.paid)} has been paid on this bill. It becomes credit for the household.`, 'warn', 'triangle-alert') : ''}`,
    fields: [REASON],
    onSubmit: async (v) => { await api.del(`/admin/bills/${b.id}?reason=${encodeURIComponent(v.reason)}`); toast('Bill removed.'); },
  });
}

export function editPayment(p) {
  const when = p.receivedOn || (p.proof?.read?.date) || (toDate(p.createdAt) ? dayKey(toDate(p.createdAt)) : '');
  return formModal({
    title: 'Edit payment', size: 'md', submitLabel: 'Save payment',
    intro: html`<p class="muted"><b>${p.payerName}</b> · House ${p.house} · ${p.scope === 'avenue' ? 'Avenue levy' : 'Estate levy'}${p.receiptNo ? html` · receipt <span class="mono">${p.receiptNo}</span>` : ''}</p>
      <p class="small muted">Changing the amount re-applies the payment: its months are paid again from the new amount, oldest first, and anything over becomes credit. The receipt number stays.</p>
      ${p.original ? html`<p class="small muted">Originally ${money(p.original.amount)}${p.original.ref ? `, code ${p.original.ref}` : ''}.</p>` : ''}`,
    values: { amount: p.amount, date: when, ref: p.ref || '', method: p.method || 'cash', note: p.note || '' },
    fields: [
      { name: 'amount', label: 'Amount (KES)', type: 'number', min: 1, required: true, span: 6 },
      { name: 'date', label: 'Date received', type: 'date', span: 6 },
      { name: 'ref', label: 'Code / reference', maxlength: 30, span: 6 },
      { name: 'method', label: 'Method', type: 'select', span: 6, options: [['mpesa_code', 'M-Pesa'], ['bank', 'Bank'], ['cash', 'Cash'], ['cheque', 'Cheque'], ['register', 'Register'], ['adjustment', 'Register correction']] },
      { name: 'note', label: 'Note', maxlength: 200 },
      REASON,
    ],
    onSubmit: async (v) => { await api.post(`/admin/payments/${p.id}/edit`, v); toast('Payment updated.'); },
  });
}

export function voidPayment(p) {
  return formModal({
    title: 'Cancel payment', size: 'sm', submitLabel: 'Cancel payment',
    intro: html`<p><b>${money(p.amount)}</b> from ${p.payerName} · House ${p.house}${p.receiptNo ? ` · ${p.receiptNo}` : ''}</p>${alert('The money comes off the months it paid, and the receipt is marked cancelled. Use this for a payment recorded twice or by mistake.', 'warn', 'triangle-alert')}`,
    fields: [REASON],
    onSubmit: async (v) => { await api.post(`/admin/payments/${p.id}/void`, v); toast('Payment cancelled.'); },
  });
}

export function editCredit(h) {
  return formModal({
    title: `Credit · House ${h.house}`, size: 'sm', submitLabel: 'Save credit',
    intro: html`<p class="muted">Money the household has paid ahead. It is used automatically on the next bills.</p>`,
    values: { creditEstate: h.creditEstate || 0, creditAvenue: h.creditAvenue || 0 },
    fields: [{ name: 'creditEstate', label: 'Estate credit (KES)', type: 'number', min: 0, span: 6 }, { name: 'creditAvenue', label: 'Avenue credit (KES)', type: 'number', min: 0, span: 6 }, REASON],
    onSubmit: async (v) => { await api.post(`/admin/households/${h.id}/credit`, v); toast('Credit updated.'); },
  });
}

/** Change many bills at once. The first press shows what would change; the second saves it. */
export function bulkEditBills(avenues, period) {
  let checked = '';
  const key = (v) => JSON.stringify({ ...v, reason: '' });
  return formModal({
    title: 'Change bill amounts', size: 'lg', submitLabel: 'Check',
    intro: html`<p class="muted">Change the amount of many bills at once, e.g. the estate levy from January to March, or one avenue's levy. Money already paid above a new amount becomes credit; credit is used where a bill goes up. To change the amount for future months, also change the levy in Settings (estate) or Avenues.</p>`,
    values: { from: period, to: period, type: 'estate', avenue: 'all', mode: 'set', includePaid: true },
    fields: [
      { name: 'from', label: 'From month (YYYY-MM)', required: true, span: 3, validate: (x) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(x) ? '' : 'Use YYYY-MM.') },
      { name: 'to', label: 'To month (YYYY-MM)', required: true, span: 3, validate: (x) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(x) ? '' : 'Use YYYY-MM.') },
      { name: 'type', label: 'Bills', type: 'select', span: 3, options: [['estate', 'Estate levy'], ['avenue', 'Avenue levy'], ['special', 'Special contribution']] },
      { name: 'avenue', label: 'Avenue', type: 'select', span: 3, options: [['all', 'All avenues'], ...avenues.map((a) => [a.id, a.name])] },
      { name: 'label', label: 'Special contribution name (exactly as billed; blank = all)', maxlength: 80, span: 6 },
      { name: 'mode', label: 'Change', type: 'select', span: 3, options: [['set', 'Set every amount to'], ['add', 'Add'], ['subtract', 'Subtract']] },
      { name: 'amount', label: 'Amount (KES)', type: 'number', min: 0, required: true, span: 3 },
      { name: 'includePaid', label: 'Include bills already paid', type: 'checkbox' },
      { name: 'reason', label: 'Reason for the change', maxlength: 200, placeholder: 'e.g. AGM raised the levy to 1,200 from January', hint: 'Needed to save. Saved in the activity log.' },
      { type: 'static', content: html`<div data-preview></div>` },
    ],
    onMount: (form, m) => { form.addEventListener('input', () => { checked = ''; $('[data-submit]', m.el).textContent = 'Check'; mount($('[data-preview]', form), ''); }); },
    onSubmit: async (v, m) => {
      const box = $('[data-preview]', m.el); const btn = $('[data-submit]', m.el);
      if (checked !== key(v)) {
        const r = await api.post('/admin/bills/bulk', { ...v, dryRun: true });
        mount(box, r.bills ? alert(html`<b>${r.bills} bills</b> in ${r.households} households will change: ${money(r.before)} → <b>${money(r.after)}</b> in total.`, 'info', 'info') : alert('No bills match, or they already have that amount.', 'warn', 'triangle-alert'));
        if (r.bills) { checked = key(v); btn.textContent = `Change ${r.bills} bills`; }
        return false;
      }
      if (!String(v.reason || '').trim()) { mount(box, alert('Write the reason for the change, then save.', 'warn', 'triangle-alert')); return false; }
      const r = await api.post('/admin/bills/bulk', v);
      toast(`${r.bills} bills changed.`);
    },
  });
}


