// Expenses & budgets. Estate officials record estate spending and set the yearly budget per category
// (with budget-vs-actual); avenue admins record their own avenue's spending from the avenue levy.
import { html } from '../core/dom.js';
import { modulePage, strong } from './records.js';
import { content, avenueName } from '../services/content.js';
import { fmtDate, today, money, label, sum } from '../core/format.js';
import { icon } from '../components/ui.js';
import { session, isAvenueAdmin } from '../core/session.js';

export const EXPENSE_CATS = [['security', 'Security'], ['garbage', 'Garbage collection'], ['lighting', 'Streetlights & power'], ['water', 'Water & borehole'], ['roads', 'Roads & drainage'], ['maintenance', 'Repairs & maintenance'], ['landscaping', 'Landscaping & cleaning'], ['admin', 'Office & administration'], ['bank', 'Bank & M-Pesa charges'], ['projects', 'Projects'], ['events', 'Community events'], ['other', 'Other']];

export default async function finance({ el }) {
  const { avenues } = await content();
  const year = String(new Date().getFullYear());
  const scopeOpts = [['estate', 'Estate (estate levy)'], ...avenues.map((a) => [a.id, `${a.name} (avenue levy)`])];
  const scopeName = (r) => (r.scope === 'avenue' ? avenueName(avenues, r.avenue) : 'Estate');
  const expenses = {
    key: 'expenses', label: 'Expenses', icon: 'banknote', collection: 'expenses', noun: 'expense', statuses: EXPENSE_CATS.map(([k]) => k), statusField: 'category',
    order: isAvenueAdmin() ? { where: [['avenue', '==', session.avenue]] } : { orderBy: ['date', 'desc'], limit: 1000 },
    summary: (rows) => { const y = rows.filter((r) => String(r.date).startsWith(year)); return html`<div class="kpi-band"><div class="kpi dark"><small>${icon('banknote')}Spent in ${year}</small><b>${money(sum(y, (r) => r.amount))}</b><span>${y.length} expenses</span></div>${isAvenueAdmin() ? '' : html`<div class="kpi"><small>Estate</small><b>${money(sum(y.filter((r) => r.scope !== 'avenue'), (r) => r.amount))}</b></div><div class="kpi"><small>Avenues</small><b>${money(sum(y.filter((r) => r.scope === 'avenue'), (r) => r.amount))}</b></div>`}</div>`; },
    columns: [{ label: 'Date', render: (r) => fmtDate(r.date) }, { label: 'Expense', render: (r) => strong(r.description, `${label(r.category)} · ${r.payee || ''}`) }, { label: 'Paid from', render: (r) => scopeName(r) }, { label: 'Method', render: (r) => strong(label(r.method), r.ref) }, { label: 'Amount', cls: 'right', render: (r) => html`<b>${money(r.amount)}</b>` }, { label: 'Receipt', render: (r) => (r.receipt ? html`<a class="btn btn-sm" href="${r.receipt}" target="_blank" rel="noopener" onclick="event.stopPropagation()">${icon('receipt')}</a>` : '') }],
    defaults: () => ({ date: today(), method: 'mpesa', category: 'maintenance', where: isAvenueAdmin() ? session.avenue : 'estate' }),
    toForm: (r) => ({ ...r, where: r.scope === 'avenue' ? r.avenue : 'estate' }),
    fields: () => [{ name: 'description', label: 'What was it for?', required: true, span: 8 }, { name: 'date', label: 'Date', type: 'date', span: 4 },
      { name: 'category', label: 'Category', type: 'select', span: 6, options: EXPENSE_CATS, required: true }, isAvenueAdmin() ? null : { name: 'where', label: 'Paid from', type: 'select', span: 6, options: scopeOpts },
      { name: 'payee', label: 'Paid to', span: 6 }, { name: 'amount', label: 'Amount (KES)', type: 'number', required: true, span: 6, min: 1 },
      { name: 'method', label: 'Method', type: 'select', span: 6, options: [['mpesa', 'M-Pesa'], ['bank', 'Bank'], ['cheque', 'Cheque'], ['cash', 'Cash']] }, { name: 'ref', label: 'Reference', span: 6 }, { name: 'receipt', label: 'Receipt / invoice', type: 'file' }],
    toDoc: (v) => { const where = isAvenueAdmin() ? session.avenue : v.where; const { where: _w, ...rest } = v; return { ...rest, scope: where === 'estate' ? 'estate' : 'avenue', avenue: where === 'estate' ? '' : where }; },
  };
  const budgets = {
    key: 'budgets', label: `Budget ${year}`, icon: 'chart-pie', collection: 'budgets', noun: 'budget line', order: { where: [['year', '==', year]] },
    summary: (rows) => html`<div class="kpi-band"><div class="kpi dark"><small>${icon('chart-pie')}Budget ${year}</small><b>${money(sum(rows, (r) => r.amount))}</b><span>${rows.length} lines</span></div></div>`,
    columns: [{ label: 'Category', render: (r) => strong(label(r.category), r.notes) }, { label: 'For', render: (r) => (r.avenue ? avenueName(avenues, r.avenue) : 'Estate') }, { label: 'Budget', cls: 'right', render: (r) => money(r.amount) }],
    defaults: { year, category: 'security' },
    fields: () => [{ name: 'category', label: 'Category', type: 'select', span: 6, options: EXPENSE_CATS, required: true }, { name: 'amount', label: 'Yearly budget (KES)', type: 'number', span: 6, required: true }, { name: 'avenue', label: 'For', type: 'select', span: 6, options: avenues.map((a) => [a.id, a.name]), placeholder: 'Estate' }, { name: 'year', label: 'Year', span: 6 }, { name: 'notes', label: 'Notes', span: 12 }],
  };
  return modulePage(el, {
    title: isAvenueAdmin() ? `${avenueName(avenues, session.avenue)} spending` : 'Expenses & budgets', icon: 'banknote',
    lede: isAvenueAdmin() ? 'Record what the avenue levy is spent on. Residents see it in the avenue report.' : 'Every shilling out, against the budget the estate agreed. Residents see the totals in the estate report.',
    tabs: isAvenueAdmin() ? [expenses] : [expenses, budgets],
  });
}
