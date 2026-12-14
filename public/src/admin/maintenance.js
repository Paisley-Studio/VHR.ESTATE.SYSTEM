// Maintenance: work orders (roads, streetlights, drainage, sewer, water…) assigned to people or
// contractors and tracked to completion, plus the estate infrastructure register.
import { html } from '../core/dom.js';
import { modulePage, st, strong, avenueOptions } from './records.js';
import { content, avenueName } from '../services/content.js';
import { fmtDate, today, money, label, sum } from '../core/format.js';
import { icon } from '../components/ui.js';

export const WORK_CATS = [['roads', 'Roads'], ['streetlights', 'Streetlights'], ['drainage', 'Drainage'], ['sewer', 'Sewer'], ['water', 'Water infrastructure'], ['electrical', 'Electrical'], ['gate', 'Gate & fence'], ['landscaping', 'Landscaping'], ['buildings', 'Estate buildings'], ['other', 'Other']];

export default async function maintenance({ el }) {
  const { avenues } = await content();
  const AV = avenueOptions(avenues);
  const avn = (id) => (id === 'all' ? 'Whole estate' : avenueName(avenues, id));
  return modulePage(el, {
    title: 'Maintenance', icon: 'wrench', lede: 'Work orders from request to repair, and the history of every asset.',
    tabs: [
      { key: 'workorders', label: 'Work orders', icon: 'clipboard-list', collection: 'work_orders', noun: 'work order', statuses: ['open', 'assigned', 'in_progress', 'on_hold', 'completed', 'cancelled'],
        summary: (rows) => html`<div class="kpi-band">${[['open', 'Open', '#FFF0E2'], ['in_progress', 'In progress', '#E3F7F8'], ['completed', 'Completed', '#E3F4EC']].map(([s, l, k]) => html`<div class="kpi" style="--k:${k}"><small>${l}</small><b>${rows.filter((r) => r.status === s || (s === 'open' && r.status === 'assigned')).length}</b></div>`)}<div class="kpi dark"><small>${icon('banknote')}Spent on completed</small><b>${money(sum(rows.filter((r) => r.status === 'completed'), (r) => r.cost))}</b></div></div>`,
        columns: [{ label: 'Work', render: (r) => strong(r.title, `${label(r.category)} · ${avn(r.avenue)}`) }, { label: 'Assigned to', render: (r) => r.assignedTo || '-' }, { label: 'Due', render: (r) => fmtDate(r.due) }, { label: 'Cost', cls: 'right', render: (r) => (r.cost ? money(r.cost) : '-') }, { label: 'Priority', render: (r) => st(r.priority) }, { label: 'Status', render: (r) => st(r.status) }],
        defaults: () => ({ status: 'open', priority: 'medium', avenue: 'all', opened: today() }),
        fields: () => [{ name: 'title', label: 'Work to do', required: true }, { name: 'category', label: 'Category', type: 'select', span: 4, options: WORK_CATS, required: true }, { name: 'avenue', label: 'Avenue', type: 'select', span: 4, options: AV }, { name: 'priority', label: 'Priority', type: 'select', span: 4, options: [['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['critical', 'Critical']] },
          { name: 'description', label: 'Details', type: 'textarea', rows: 3 }, { name: 'assignedTo', label: 'Assigned to (person or contractor)', span: 6 }, { name: 'due', label: 'Due date', type: 'date', span: 3 }, { name: 'opened', label: 'Opened', type: 'date', span: 3 },
          { name: 'cost', label: 'Cost (KES)', type: 'number', span: 4 }, { name: 'status', label: 'Status', type: 'select', span: 4, options: [['open', 'Open'], ['assigned', 'Assigned'], ['in_progress', 'In progress'], ['on_hold', 'On hold'], ['completed', 'Completed'], ['cancelled', 'Cancelled']] }, { name: 'completed', label: 'Completed on', type: 'date', span: 4 },
          { name: 'complaintId', label: 'Linked complaint (optional)', span: 6 }, { name: 'photo', label: 'Photo', type: 'image', span: 6 }] },
      { key: 'assets', label: 'Infrastructure register', icon: 'layers', collection: 'assets', noun: 'asset', order: { orderBy: ['name', 'asc'] }, statuses: ['operational', 'faulty', 'maintenance'],
        columns: [{ label: 'Asset', render: (r) => strong(r.name, `${label(r.category)} · ${avn(r.avenue)}`) }, { label: 'Installed', render: (r) => fmtDate(r.installed) }, { label: 'Last serviced', render: (r) => fmtDate(r.lastService) }, { label: 'Next service', render: (r) => fmtDate(r.nextService) }, { label: 'Status', render: (r) => st(r.status) }],
        defaults: { status: 'operational', avenue: 'all' },
        fields: () => [{ name: 'name', label: 'Asset', required: true, span: 8, placeholder: 'Streetlight AV3-07, Borehole pump 1, Main gate motor…' }, { name: 'category', label: 'Category', type: 'select', span: 4, options: WORK_CATS }, { name: 'avenue', label: 'Avenue', type: 'select', span: 4, options: AV }, { name: 'location', label: 'Location', span: 8 },
          { name: 'installed', label: 'Installed', type: 'date', span: 4 }, { name: 'lastService', label: 'Last serviced', type: 'date', span: 4 }, { name: 'nextService', label: 'Next service due', type: 'date', span: 4 }, { name: 'status', label: 'Status', type: 'select', span: 6, options: [['operational', 'Operational'], ['faulty', 'Faulty'], ['maintenance', 'Under maintenance']] }, { name: 'notes', label: 'History & notes', type: 'textarea', rows: 3 }] },
    ],
  });
}
