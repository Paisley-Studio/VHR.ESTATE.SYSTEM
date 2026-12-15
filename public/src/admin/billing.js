// Billing & levies: bill the month (KES 1,000 estate + each avenue's own levy per occupied household), raise
// special contributions / emergency levies, send payment reminders, and see each month's billing.
import { html, mount, $ } from '../core/dom.js';
import { icon, empty, pageHead, card, status, alert, badge } from '../components/ui.js';
import { formModal } from '../components/form.js';
import { confirmDialog } from '../components/modal.js';
import { toast, toastError } from '../components/toast.js';
import * as db from '../services/db.js';
import { api } from '../services/api.js';
import { content, avenueName, invalidate } from '../services/content.js';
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
    <div data-levies class="mb"></div>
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
  // ── Avenue levies: create, change, switch off / on (estate team) ──
  let avs = avenues;
  const levyRow = (a) => {
    const on = Number(a.levy) > 0; const was = Number(a.levyWas) || 0;
    const state = on ? badge(`On · ${money(a.levy)}/month`, 'ok') : was ? badge(`Off · was ${money(was)}`, 'bad') : badge('No levy', 'mute');
    const acts = on
      ? html`<button class="btn btn-sm" data-levy="set" data-av="${a.id}">${icon('pencil')}Change amount</button><button class="btn btn-sm btn-danger" data-levy="off" data-av="${a.id}">${icon('power')}Disable</button>`
      : was
        ? html`<button class="btn btn-sm btn-primary" data-levy="on" data-av="${a.id}">${icon('power')}Enable (${money(was)})</button><button class="btn btn-sm" data-levy="set" data-av="${a.id}">${icon('pencil')}New amount</button>`
        : html`<button class="btn btn-sm btn-primary" data-levy="set" data-av="${a.id}">${icon('plus')}Create levy</button>`;
    return html`<tr class="${on ? '' : 'lv-off'}"><td class="nowrap"><span class="foot-dot" style="background:${a.color};margin-right:6px"></span><b>${a.name}</b></td><td>${a.levyLabel || `${a.name} levy`}</td><td>${state}</td><td class="right nowrap lv-acts">${acts}</td></tr>`;
  };
  const drawLevies = () => mount($('[data-levies]', el), card({ title: 'Avenue levies', icon: 'map', flush: true,
    actions: html`<span class="small muted">Billed every month on top of the ${money(estate.levies.estate)} estate levy</span>`,
    body: html`<div class="table-wrap"><table class="table"><thead><tr><th>Avenue</th><th>Shown on bills as</th><th>Status</th><th class="right">Actions</th></tr></thead><tbody>${avs.map(levyRow)}</tbody></table></div>` }));
  drawLevies();
  const offAv = db.watch('avenues', {}, (r) => { avs = r.filter((a) => a.active !== false).sort((x, y) => (x.number || 0) - (y.number || 0)); drawLevies(); }, () => {});
  const changed = () => { invalidate(); };
  async function levyAction(kind, a) {
    if (kind === 'set') {
      formModal({ title: Number(a.levy) > 0 ? `Change the ${a.name} levy` : `Create a levy for ${a.name}`, size: 'sm', submitLabel: 'Save levy',
        intro: html`<p class="muted small">Every occupied household in ${a.name} is billed this amount each month from the next billing run. Bills already raised are not changed (use <b>Change amounts</b> for those).</p>`,
        values: { amount: Number(a.levy) || Number(a.levyWas) || '', label: a.levyLabel || `${a.name} levy` },
        fields: [{ name: 'amount', label: 'Amount per household per month (KES)', type: 'number', required: true, min: 1, max: 100000 }, { name: 'label', label: 'Shown on bills as', maxlength: 60, placeholder: `${a.name} security levy` }],
        onSubmit: async (v) => { await api.post(`/admin/avenues/${a.id}/levy`, { amount: v.amount, label: v.label }); changed(); toast(`${a.name} levy set to ${money(v.amount)} a month.`); } });
      return;
    }
    if (kind === 'on') {
      if (!(await confirmDialog({ title: `Enable the ${a.name} levy?`, text: `${a.name} households will be billed ${money(a.levyWas)} a month again from the next billing run.`, confirmLabel: 'Enable levy' }))) return;
      try { await api.post(`/admin/avenues/${a.id}/levy`, { enabled: true }); changed(); toast(`${a.name} levy enabled.`); } catch (err) { toastError(err); }
      return;
    }
    formModal({ title: `Disable the ${a.name} levy?`, size: 'sm', submitLabel: 'Disable levy',
      intro: html`<p class="muted small">${a.name} households stop being billed the ${money(a.levy)} avenue levy, and their portal stops showing everything about it: amounts due, amounts paid, receipts and payment details. Nothing is deleted: enable it again and it all comes back as it was.</p>`,
      values: { clear: false, from: period, reason: '' },
      fields: [{ name: 'clear', label: 'Also cancel the unpaid avenue-levy bills already raised', type: 'checkbox', hint: 'Part-paid bills keep what was paid as credit for the household.' }, { name: 'from', label: 'Cancel unpaid bills from month', type: 'month', span: 6 }, { name: 'reason', label: 'Reason (for the activity log)', span: 6, placeholder: 'Avenue meeting decision' }],
      onSubmit: async (v) => {
        if (v.clear && !v.reason) throw new Error('Give a reason for cancelling the unpaid bills.');
        await api.post(`/admin/avenues/${a.id}/levy`, { enabled: false });
        let extra = '';
        if (v.clear) { const r = await api.post('/admin/bills/bulk', { from: v.from || period, to: '2099-12', type: 'avenue', avenue: a.id, mode: 'set', amount: 0, includePaid: false, reason: v.reason }); extra = ` ${r.bills} unpaid bill${r.bills === 1 ? '' : 's'} cancelled.`; }
        changed(); toast(`${a.name} levy disabled.${extra}`);
      } });
  }

  const load = () => { off?.(); mount(body, html`<div class="loading"><div class="spinner"></div></div>`); off = db.watch('bills', { where: [['period', '==', period]] }, (r) => { bills = r; draw(); }, (e) => mount(body, empty({ icon: 'triangle-alert', title: 'Could not load', text: e.message }))); };

  el.addEventListener('change', (e) => { if (e.target.matches('[data-period]')) { period = e.target.value || thisMonth(); load(); } });
  el.addEventListener('click', async (e) => {
    const lv = e.target.closest('[data-levy]');
    if (lv) { const a = avs.find((x) => x.id === lv.dataset.av); if (a) levyAction(lv.dataset.levy, a); return; }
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
  return () => { off?.(); offAv?.(); };
}
