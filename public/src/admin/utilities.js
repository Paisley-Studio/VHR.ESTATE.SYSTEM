// Utilities: water, electricity and borehole / pump readings, utility bills (expenditure),
// interruption notices (also posted to residents) and maintenance records.
import { html } from '../core/dom.js';
import { modulePage, st, strong, avenueOptions } from './records.js';
import { content, avenueName } from '../services/content.js';
import { fmtDate, fmtDateTime, today, money, label, sum } from '../core/format.js';
import { icon } from '../components/ui.js';
import { api } from '../services/api.js';
import { toast } from '../components/toast.js';

const UT = [['water', 'Water (county)'], ['electricity', 'Electricity (KPLC)'], ['borehole', 'Borehole'], ['pump', 'Water pump'], ['tank', 'Storage tank']];

export default async function utilities({ el }) {
  const { avenues } = await content();
  const AV = avenueOptions(avenues);
  const avn = (id) => (id === 'all' ? 'Whole estate' : avenueName(avenues, id));
  return modulePage(el, {
    title: 'Utilities', icon: 'droplet', lede: 'Water, electricity, the borehole and pumps: readings, bills, outages and repairs.',
    tabs: [
      { key: 'readings', label: 'Readings & monitoring', icon: 'gauge', collection: 'utility_readings', noun: 'reading', order: { orderBy: ['date', 'desc'], limit: 400 }, statuses: ['operational', 'faulty', 'maintenance'],
        columns: [{ label: 'Date', render: (r) => fmtDate(r.date) }, { label: 'Utility', render: (r) => strong(label(r.utility), r.point) }, { label: 'Reading', cls: 'right', render: (r) => `${r.value ?? '-'} ${r.unit || ''}` }, { label: 'Pump hours / level', render: (r) => r.extra || '-' }, { label: 'Condition', render: (r) => st(r.status) }],
        defaults: () => ({ date: today(), utility: 'borehole', status: 'operational', unit: 'm³' }),
        fields: () => [{ name: 'date', label: 'Date', type: 'date', span: 4 }, { name: 'utility', label: 'Utility', type: 'select', span: 4, options: UT }, { name: 'point', label: 'Meter / pump', span: 4 }, { name: 'value', label: 'Reading', type: 'number', span: 4 }, { name: 'unit', label: 'Unit', span: 4 }, { name: 'status', label: 'Condition', type: 'select', span: 4, options: [['operational', 'Operational'], ['faulty', 'Faulty'], ['maintenance', 'Under maintenance']] }, { name: 'extra', label: 'Pump hours / tank level / pressure', span: 12 }, { name: 'notes', label: 'Notes', type: 'textarea', rows: 2 }] },
      { key: 'bills', label: 'Utility bills', icon: 'receipt', collection: 'utility_bills', noun: 'utility bill', order: { orderBy: ['period', 'desc'], limit: 200 }, statuses: ['unpaid', 'paid'],
        summary: (rows) => html`<div class="kpi-band"><div class="kpi dark"><small>${icon('banknote')}This year</small><b>${money(sum(rows.filter((r) => String(r.period).startsWith(String(new Date().getFullYear()))), (r) => r.amount))}</b><span>water, power & borehole</span></div><div class="kpi" style="--k:#FBE9E9"><small>Unpaid</small><b>${money(sum(rows.filter((r) => r.status === 'unpaid'), (r) => r.amount))}</b></div></div>`,
        columns: [{ label: 'Month', render: (r) => r.period }, { label: 'Utility', render: (r) => strong(label(r.utility), r.account) }, { label: 'Consumption', render: (r) => r.consumption || '-' }, { label: 'Amount', cls: 'right', render: (r) => money(r.amount) }, { label: 'Status', render: (r) => st(r.status) }],
        defaults: () => ({ period: new Date().toISOString().slice(0, 7), utility: 'electricity', status: 'unpaid' }),
        fields: () => [{ name: 'period', label: 'Month (YYYY-MM)', required: true, span: 4 }, { name: 'utility', label: 'Utility', type: 'select', span: 4, options: UT }, { name: 'account', label: 'Account no.', span: 4 }, { name: 'consumption', label: 'Consumption', span: 4 }, { name: 'amount', label: 'Amount (KES)', type: 'number', required: true, span: 4 }, { name: 'status', label: 'Status', type: 'select', span: 4, options: [['unpaid', 'Unpaid'], ['paid', 'Paid']] }, { name: 'file', label: 'Bill (PDF)', type: 'file' }] },
      { key: 'interruptions', label: 'Interruptions', icon: 'triangle-alert', collection: 'utility_interruptions', noun: 'interruption', statuses: ['planned', 'ongoing', 'resolved'],
        columns: [{ label: 'Utility', render: (r) => strong(label(r.utility), avn(r.avenue)) }, { label: 'From', render: (r) => fmtDateTime(r.from) }, { label: 'To', render: (r) => fmtDateTime(r.to) }, { label: 'Reason', render: (r) => r.reason || '-' }, { label: 'Status', render: (r) => st(r.status) }],
        rowActions: (r) => (r.notified ? '' : html`<button class="btn btn-sm" data-act="notify" data-id="${r.id}">${icon('megaphone')}Notify residents</button>`),
        onAction: async (a, r) => {
          const res = await api.post('/announcements', { scope: r.avenue === 'all' ? 'estate' : 'avenue', avenue: r.avenue, category: 'water', title: `${label(r.utility)} interruption`, body: `${r.reason || 'Planned works'}. From ${fmtDateTime(r.from)}${r.to ? ` to ${fmtDateTime(r.to)}` : ''}. We apologise for the inconvenience.`, sms: true, public: true, pinned: r.status !== 'resolved' });
          const db = await import('../services/db.js'); await db.save('utility_interruptions', r.id, { notified: true }, 'Residents notified of interruption');
          toast(`Residents notified${res.sms ? ` · ${res.sms} SMS` : ''}.`);
        },
        defaults: () => ({ utility: 'water', avenue: 'all', status: 'planned', from: new Date().toISOString().slice(0, 16) }),
        fields: () => [{ name: 'utility', label: 'Utility', type: 'select', span: 4, options: UT }, { name: 'avenue', label: 'Affected', type: 'select', span: 4, options: AV }, { name: 'status', label: 'Status', type: 'select', span: 4, options: [['planned', 'Planned'], ['ongoing', 'Ongoing'], ['resolved', 'Resolved']] }, { name: 'from', label: 'From', type: 'datetime-local', span: 6 }, { name: 'to', label: 'Until (expected)', type: 'datetime-local', span: 6 }, { name: 'reason', label: 'Reason', type: 'textarea', rows: 2 }] },
      { key: 'repairs', label: 'Utility maintenance', icon: 'wrench', collection: 'utility_repairs', noun: 'utility repair', order: { orderBy: ['date', 'desc'] },
        columns: [{ label: 'Date', render: (r) => fmtDate(r.date) }, { label: 'Utility', render: (r) => strong(label(r.utility), r.point) }, { label: 'Work done', render: (r) => r.work || '-' }, { label: 'By', render: (r) => r.by || '-' }, { label: 'Cost', cls: 'right', render: (r) => money(r.cost) }],
        defaults: () => ({ date: today(), utility: 'pump' }),
        fields: () => [{ name: 'date', label: 'Date', type: 'date', span: 4 }, { name: 'utility', label: 'Utility', type: 'select', span: 4, options: UT }, { name: 'point', label: 'Meter / pump', span: 4 }, { name: 'work', label: 'Work done', type: 'textarea', rows: 3, required: true }, { name: 'by', label: 'Done by', span: 6 }, { name: 'cost', label: 'Cost (KES)', type: 'number', span: 6 }] },
    ],
  });
}
