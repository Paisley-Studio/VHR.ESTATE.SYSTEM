// Garbage & waste: collection schedule per avenue, collection tracking, missed-pickup reports and
// waste contractors (performance comes from the collection log: on time vs missed).
import { html } from '../core/dom.js';
import { modulePage, st, strong, avenueOptions } from './records.js';
import { content, avenueName } from '../services/content.js';
import { fmtDate, today, money, label } from '../core/format.js';
import { icon } from '../components/ui.js';

const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].map((d) => [d, label(d)]);

export default async function waste({ el }) {
  const { avenues } = await content();
  const AV = avenueOptions(avenues);
  const avn = (id) => (id === 'all' ? 'Whole estate' : avenueName(avenues, id));
  return modulePage(el, {
    title: 'Garbage & waste', icon: 'trash-2', lede: 'Collection days per avenue, every pickup logged, missed collections followed up.',
    tabs: [
      { key: 'collections', label: 'Collection log', icon: 'recycle', collection: 'waste_collections', noun: 'collection', order: { orderBy: ['date', 'desc'], limit: 400 }, statuses: ['collected', 'missed', 'partial'],
        summary: (rows) => { const n = rows.length || 1; const ok = rows.filter((r) => r.status === 'collected').length; return html`<div class="kpi-band"><div class="kpi dark"><small>${icon('recycle')}On-time rate</small><b>${Math.round((ok / n) * 100)}%</b><span>${ok} of ${rows.length} logged pickups</span></div><div class="kpi" style="--k:#FBE9E9"><small>${icon('triangle-alert')}Missed</small><b>${rows.filter((r) => r.status === 'missed').length}</b><span>all time</span></div></div>`; },
        columns: [{ label: 'Date', render: (r) => fmtDate(r.date) }, { label: 'Avenue', render: (r) => avn(r.avenue) }, { label: 'Contractor', render: (r) => r.contractor || '-' }, { label: 'Notes', render: (r) => r.notes || '' }, { label: 'Status', render: (r) => st(r.status) }],
        defaults: () => ({ date: today(), status: 'collected', avenue: 'all' }),
        fields: () => [{ name: 'date', label: 'Date', type: 'date', span: 4 }, { name: 'avenue', label: 'Avenue', type: 'select', span: 4, options: AV }, { name: 'status', label: 'Status', type: 'select', span: 4, options: [['collected', 'Collected'], ['partial', 'Partly collected'], ['missed', 'Missed']] }, { name: 'contractor', label: 'Contractor', span: 6 }, { name: 'truck', label: 'Truck / crew', span: 6 }, { name: 'notes', label: 'Notes', type: 'textarea', rows: 2 }] },
      { key: 'schedule', label: 'Schedule', icon: 'calendar-days', collection: 'waste_schedules', noun: 'schedule', order: {},
        columns: [{ label: 'Avenue', render: (r) => strong(avn(r.avenue)) }, { label: 'Days', render: (r) => (r.days || []).map(label).join(', ') }, { label: 'Time', render: (r) => r.time || '-' }, { label: 'Contractor', render: (r) => r.contractor || '-' }, { label: 'Notes', render: (r) => r.notes || '' }],
        defaults: { avenue: 'all', time: '07:00' },
        fields: () => [{ name: 'avenue', label: 'Avenue', type: 'select', span: 6, options: AV }, { name: 'time', label: 'Time', type: 'time', span: 6 }, { name: 'days', label: 'Collection days', type: 'checks', options: DAYS }, { name: 'contractor', label: 'Contractor', span: 6 }, { name: 'notes', label: 'Notes for residents', span: 6, placeholder: 'Bins out by 7am, sorted plastics on Fridays' }] },
      { key: 'contractors', label: 'Waste contractors', icon: 'truck', collection: 'contractors', noun: 'waste contractor', order: { where: [['service', '==', 'waste']] },
        columns: [{ label: 'Contractor', render: (r) => strong(r.name, r.contact) }, { label: 'Monthly fee', cls: 'right', render: (r) => money(r.monthlyFee) }, { label: 'Contract ends', render: (r) => fmtDate(r.contractEnd) }, { label: 'Rating', render: (r) => (r.rating ? '★'.repeat(r.rating) + '☆'.repeat(5 - r.rating) : '-') }, { label: 'Status', render: (r) => st(r.status) }],
        defaults: { service: 'waste', status: 'active' },
        fields: () => [{ name: 'name', label: 'Contractor', required: true, span: 6 }, { name: 'contact', label: 'Contact', span: 6 }, { name: 'monthlyFee', label: 'Monthly fee (KES)', type: 'number', span: 4 }, { name: 'contractStart', label: 'Contract start', type: 'date', span: 4 }, { name: 'contractEnd', label: 'Contract end', type: 'date', span: 4 }, { name: 'rating', label: 'Performance (1–5)', type: 'number', min: 1, max: 5, span: 6 }, { name: 'status', label: 'Status', type: 'select', span: 6, options: [['active', 'Active'], ['expired', 'Expired'], ['inactive', 'Ended']] }, { name: 'contractFile', label: 'Contract (PDF)', type: 'file' }],
        toDoc: (v) => ({ ...v, service: 'waste' }) },
    ],
  });
}
