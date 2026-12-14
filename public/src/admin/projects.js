// Estate projects: register, budget, expenditure, contractor, progress (%) and completion reports.
import { html } from '../core/dom.js';
import { modulePage, st, strong, avenueOptions } from './records.js';
import { content, avenueName } from '../services/content.js';
import { fmtDate, money, sum } from '../core/format.js';
import { icon } from '../components/ui.js';

const bar = (p) => html`<div style="min-width:120px"><div class="bar-track" style="height:8px;border-radius:99px;background:var(--ice);overflow:hidden"><div class="bar-fill" style="height:100%;width:${Math.min(100, p || 0)}%;background:${p >= 100 ? '#25A36A' : 'var(--p)'}"></div></div><small class="muted">${p || 0}%</small></div>`;

export default async function projects({ el }) {
  const { avenues } = await content();
  const AV = avenueOptions(avenues);
  return modulePage(el, {
    title: 'Estate projects', icon: 'construction', lede: 'From idea to ribbon-cutting: budget vs spend, contractor and progress.',
    tabs: [{
      key: 'projects', label: 'Projects', collection: 'projects', noun: 'project', statuses: ['planned', 'ongoing', 'on_hold', 'completed', 'cancelled'],
      summary: (rows) => html`<div class="kpi-band"><div class="kpi dark"><small>${icon('construction')}Active projects</small><b>${rows.filter((r) => r.status === 'ongoing').length}</b><span>${rows.length} in total</span></div><div class="kpi"><small>Total budget</small><b>${money(sum(rows, (r) => r.budget))}</b></div><div class="kpi" style="--k:#FFF0E2"><small>Spent so far</small><b>${money(sum(rows, (r) => r.spent))}</b></div><div class="kpi" style="--k:#E3F4EC"><small>Completed</small><b>${rows.filter((r) => r.status === 'completed').length}</b></div></div>`,
      columns: [{ label: 'Project', render: (r) => strong(r.name, `${r.avenue === 'all' ? 'Whole estate' : avenueName(avenues, r.avenue)} · ${r.contractor || 'no contractor yet'}`) }, { label: 'Budget', cls: 'right', render: (r) => (r.budget ? money(r.budget) : '-') }, { label: 'Raised', cls: 'right', render: (r) => (r.raised ? html`${money(r.raised)}${(r.contributions || []).length ? html`<br><small class="muted">${r.contributions.length} contributors</small>` : ''}` : '-') }, { label: 'Spent', cls: 'right', render: (r) => html`<span class="${(r.spent || 0) > (r.budget || 0) ? 'brand-text' : ''}" style="${(r.spent || 0) > (r.budget || 0) ? 'color:var(--bad)' : ''}">${money(r.spent)}</span>` }, { label: 'Progress', render: (r) => bar(r.progress) }, { label: 'Timeline', render: (r) => `${fmtDate(r.start)} → ${fmtDate(r.end)}` }, { label: 'Status', render: (r) => st(r.status) }],
      defaults: { status: 'planned', avenue: 'all', progress: 0 },
      fields: () => [{ name: 'name', label: 'Project', required: true, span: 8 }, { name: 'avenue', label: 'For', type: 'select', span: 4, options: AV }, { name: 'description', label: 'Description & goals', type: 'textarea', rows: 3 },
        { name: 'budget', label: 'Budget (KES)', type: 'number', span: 3 }, { name: 'raised', label: 'Raised so far (KES)', type: 'number', span: 3 }, { name: 'spent', label: 'Spent so far (KES)', type: 'number', span: 3 }, { name: 'progress', label: 'Progress (%)', type: 'number', min: 0, max: 100, span: 3 },
        { name: 'contractor', label: 'Contractor', span: 6 }, { name: 'fundedBy', label: 'Funded by', type: 'select', span: 6, options: [['estate', 'Estate levy'], ['avenue', 'Avenue levy'], ['special', 'Special contribution'], ['other', 'Other']] },
        { name: 'start', label: 'Start', type: 'date', span: 4 }, { name: 'end', label: 'Target end', type: 'date', span: 4 }, { name: 'status', label: 'Status', type: 'select', span: 4, options: [['planned', 'Planned'], ['ongoing', 'Ongoing'], ['on_hold', 'On hold'], ['completed', 'Completed'], ['cancelled', 'Cancelled']] },
        { name: 'contributions', label: 'Contributions received', type: 'lines', addLabel: 'Add contribution', startEmpty: true, fields: [{ name: 'name', label: 'From', width: '1fr' }, { name: 'avenue', label: 'Avenue', width: '130px' }, { name: 'house', label: 'House', width: '70px' }, { name: 'amount', label: 'KES', type: 'number', width: '110px' }] },
        { name: 'updates', label: 'Progress log', type: 'lines', addLabel: 'Add update', startEmpty: true, fields: [{ name: 'date', label: 'Date', type: 'date', width: '150px' }, { name: 'note', label: 'Update', width: '1fr' }] },
        { name: 'completionReport', label: 'Completion report (PDF)', type: 'file' }],
    }],
  });
}
