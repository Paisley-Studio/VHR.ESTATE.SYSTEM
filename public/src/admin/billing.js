// Billing & levies: bill the month (KES 1,000 estate + each avenue's own levy per occupied household), raise
// special contributions / emergency levies, send payment reminders, and see each month's billing.
import { html, mount, $ } from '../core/dom.js';
import { icon, empty, pageHead, card, status, alert } from '../components/ui.js';
import { formModal } from '../components/form.js';
import { confirmDialog } from '../components/modal.js';
import { toast, toastError } from '../components/toast.js';
import * as db from '../services/db.js';
import { api } from '../services/api.js';
import { content, avenueName } from '../services/content.js';
import { money, sum, groupBy, fmtDate } from '../core/format.js';
import { BILL_TYPES } from '../config/estate.js';
import { avenueOptions } from './records.js';
import { bulkEditBills } from '../components/ledger-edit.js';

const mLabel = (p) => new Date(`${p}-15T12:00:00Z`).toLocaleDateString('en-KE', { month: 'long', year: 'numeric' });
const thisMonth = () => new Date().toISOString().slice(0, 7);

export default async function billing({ el }) {
  const { avenues, estate } = await content();
  let period = thisMonth(); let bills = []; let off = null;
  mount(el, html`
    ${pageHead({ title: 'Billing & levies', icon: 'receipt', lede: `Monthly: ${money(estate.levies.estate)} estate levy per household, plus each avenue's own levy (${avenues.filter((a) => Number(a.levy) > 0).map((a) => `${a.name} ${money(a.levy)}`).join(', ') || 'none set'}).`, actions: html`<button class="btn" data-edit="bulk">${icon('pencil')}Change amounts</button><button class="btn" data-remind>${icon('bell')}Send reminders</button><button class="btn" data-special>${icon('star')}Special contribution</button><button class="btn btn-primary" data-run>${icon('receipt')}Bill a month</button>` })}
    <div class="row row-wrap mb"><label class="small strong">Month</label><input type="month" class="input" data-period value="${period}" style="width:auto"></div>
    <div data-body><div class="loading"><div class="spinner"></div></div></div>`);
  const body = $('[data-body]', el);
  const draw = () => {
    if (!bills.length) { mount(body, html`${alert(html`<b>${mLabel(period)} has not been billed yet.</b> Billing creates one estate-levy and one avenue-levy bill for every occupied household. It is safe to run again: households already billed are skipped.`, 'info', 'info')}<div class="mt"><button class="btn btn-primary btn-lg" data-run>${icon('receipt')}Bill ${mLabel(period)} now</button></div>`); return; }
    const byAv = groupBy(bills, (b) => b.avenue);
    const byType = groupBy(bills, (b) => b.type);
    const billed = sum(bills, (b) => b.amount); const paid = sum(bills, (b) => b.paid || 0);
    mount(body, html`
      <div class="kpi-band">
        <div class="kpi dark"><small>${icon('receipt')}${mLabel(period)}</small><b>${money(billed)}</b><span>${bills.length} bills</span></div>
        <div class="kpi" style="--k:#E3F4EC"><small>Collected</small><b>${money(paid)}</b><span>${billed ? Math.round((paid / billed) * 100) : 0}%</span></div>
        <div class="kpi" style="--k:#FBE9E9"><small>Outstanding</small><b>${money(billed - paid)}</b><span>${bills.filter((b) => b.status !== 'paid').length} bills open</span></div>
        <div class="kpi"><small>By type</small><b style="font-size:1rem">${Object.entries(byType).map(([t, l]) => html`${BILL_TYPES[t]}: ${money(sum(l, (b) => b.amount))}<br>`)}</b></div>
      </div>
      ${card({ title: 'By avenue', icon: 'map', flush: true, body: html`<div class="table-wrap"><table class="table"><thead><tr><th>Avenue</th><th class="right">Households</th><th class="right">Billed</th><th class="right">Collected</th><th class="right">Rate</th></tr></thead><tbody>
        ${avenues.filter((a) => byAv[a.id]).map((a) => { const l = byAv[a.id]; const b = sum(l, (x) => x.amount); const p = sum(l, (x) => x.paid || 0); return html`<tr><td><span class="foot-dot" style="background:${a.color};margin-right:6px"></span><b>${a.name}</b></td><td class="right">${new Set(l.map((x) => x.household)).size}</td><td class="right mono">${money(b)}</td><td class="right mono">${money(p)}</td><td class="right"><b>${b ? Math.round((p / b) * 100) : 0}%</b></td></tr>`; })}
      </tbody></table></div>` })}
      ${(() => { const sp = bills.filter((b) => b.type === 'special'); return sp.length ? card({ title: 'Special contributions this month', icon: 'star', body: html`${Object.entries(groupBy(sp, (b) => b.label)).map(([l, list]) => html`<div class="list-item"><b>${l}</b> · ${list.length} households · ${money(sum(list, (b) => b.amount))} billed · ${money(sum(list, (b) => b.paid || 0))} paid · due ${fmtDate(list[0].dueDate)}</div>`)}` }) : ''; })()}`);
  };
  const load = () => { off?.(); mount(body, html`<div class="loading"><div class="spinner"></div></div>`); off = db.watch('bills', { where: [['period', '==', period]] }, (r) => { bills = r; draw(); }, (e) => mount(body, empty({ icon: 'triangle-alert', title: 'Could not load', text: e.message }))); };

  el.addEventListener('change', (e) => { if (e.target.matches('[data-period]')) { period = e.target.value || thisMonth(); load(); } });
  el.addEventListener('click', async (e) => {
    if (e.target.closest('[data-run]')) {
      if (!(await confirmDialog({ title: `Bill ${mLabel(period)}?`, text: `Every occupied household gets ${money(estate.levies.estate)} (estate) plus its avenue's levy where the avenue has one, due on the ${estate.levies.dueDay}th. Households already billed for this month are skipped.`, confirmLabel: 'Create bills' }))) return;
      try { const r = await api.post('/admin/billing/run', { period }); toast(`${r.created} bills created for ${r.households} households${r.skipped ? ` (${r.skipped} already billed)` : ''}.`); } catch (err) { toastError(err); }
    }
    if (e.target.closest('[data-edit="bulk"]')) { bulkEditBills(avenues, period); return; }
    if (e.target.closest('[data-special]')) formModal({
      title: 'Special contribution / emergency levy', submitLabel: 'Bill households', size: 'lg',
      intro: html`<p class="muted">Bills every occupied household (or one avenue) once, e.g. for a borehole repair or a new gate motor. Residents see it in their portal and can pay it by M-Pesa.</p>`,
      values: { avenue: 'all', period },
      fields: [{ name: 'label', label: 'What is it for?', required: true, maxlength: 80, placeholder: 'Borehole pump replacement' }, { name: 'amount', label: 'Amount per household (KES)', type: 'number', required: true, min: 1, span: 4 }, { name: 'avenue', label: 'Who pays', type: 'select', span: 4, options: avenueOptions(avenues) }, { name: 'dueDate', label: 'Due date', type: 'date', required: true, span: 4 }, { name: 'period', label: 'Month it belongs to (YYYY-MM)', span: 6 }, { name: 'notify', label: 'Post a notice and SMS residents', type: 'checkbox', span: 6, default: true }],
      onSubmit: async (v) => { const r = await api.post('/admin/billing/special', v); toast(`${r.created} households billed.`); },
    });
    if (e.target.closest('[data-remind]')) formModal({
      title: 'Payment reminders', submitLabel: 'Send reminders',
      intro: html`<p class="muted">Sends an SMS to the account holder of every household with an unpaid balance, and posts a payment notice in their portal.</p>`,
      values: { avenue: 'all', minBalance: 1 },
      fields: [{ name: 'avenue', label: 'Avenue', type: 'select', options: avenueOptions(avenues), span: 6 }, { name: 'minBalance', label: 'Only balances of at least (KES)', type: 'number', min: 1, span: 6 }, { name: 'message', label: 'Extra line (optional)', maxlength: 120, placeholder: 'Thank you for keeping our estate secure.' }],
      onSubmit: async (v) => { const r = await api.post('/admin/billing/remind', v); toast(`${r.sent} reminders sent${r.queued ? `, ${r.queued} queued in the SMS outbox` : ''}.`); },
    });
  });
  load();
  void avenueName; void status;
  return () => off?.();
}
