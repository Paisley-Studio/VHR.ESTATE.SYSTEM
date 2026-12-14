// Documents & records: estate documents, contracts, financial reports, meeting records, policies,
// receipts and invoices, uploaded to the estate's private file store. Meetings with minutes too.
import { html } from '../core/dom.js';
import { modulePage, st, strong } from './records.js';
import { fmtDate, today, label } from '../core/format.js';
import { icon } from '../components/ui.js';

const CATS = [['estate', 'Estate documents'], ['security', 'Security contracts'], ['waste', 'Garbage contracts'], ['financial', 'Financial reports'], ['meeting', 'Meeting records'], ['policy', 'Policies & regulations'], ['receipt', 'Receipts & invoices'], ['other', 'Other']];

export default async function documents({ el }) {
  return modulePage(el, {
    title: 'Documents & records', icon: 'folder-open', lede: 'The estate filing cabinet, searchable and always to hand.',
    tabs: [
      { key: 'docs', label: 'Documents', icon: 'file-text', collection: 'documents', noun: 'document', statuses: CATS.map(([k]) => k), statusField: 'category',
        columns: [{ label: 'Document', render: (r) => strong(r.title, r.description) }, { label: 'Category', render: (r) => html`<span class="badge tone-info">${label((CATS.find(([k]) => k === r.category) || [, r.category])[1])}</span>` }, { label: 'Dated', render: (r) => fmtDate(r.date) }, { label: 'Visible to residents', render: (r) => (r.residents ? st('published') : st('draft')) }, { label: 'File', render: (r) => (r.file ? html`<a class="btn btn-sm" href="${r.file}" target="_blank" rel="noopener" onclick="event.stopPropagation()">${icon('download')}Open</a>` : '-') }],
        defaults: () => ({ date: today(), category: 'estate', residents: false }),
        fields: () => [{ name: 'title', label: 'Title', required: true, span: 8 }, { name: 'category', label: 'Category', type: 'select', span: 4, options: CATS }, { name: 'date', label: 'Date', type: 'date', span: 4 }, { name: 'description', label: 'Description', span: 8 }, { name: 'file', label: 'File', type: 'file', required: true }, { name: 'residents', label: 'Residents can see this in their portal', type: 'checkbox' }] },
      { key: 'meetings', label: 'Meetings', icon: 'calendar-days', collection: 'meetings', noun: 'meeting', order: { orderBy: ['date', 'desc'] }, statuses: ['scheduled', 'done', 'cancelled'],
        columns: [{ label: 'Meeting', render: (r) => strong(r.title, r.venue) }, { label: 'Date', render: (r) => `${fmtDate(r.date)} ${r.time || ''}` }, { label: 'Attendance', render: (r) => r.attendance || '-' }, { label: 'Minutes', render: (r) => (r.minutes ? html`<a class="btn btn-sm" href="${r.minutes}" target="_blank" rel="noopener" onclick="event.stopPropagation()">${icon('download')}Minutes</a>` : '-') }, { label: 'Status', render: (r) => st(r.status) }],
        defaults: () => ({ date: today(), time: '10:00', status: 'scheduled' }),
        fields: () => [{ name: 'title', label: 'Meeting', required: true, span: 8, placeholder: 'Annual General Meeting 2026' }, { name: 'status', label: 'Status', type: 'select', span: 4, options: [['scheduled', 'Scheduled'], ['done', 'Held'], ['cancelled', 'Cancelled']] }, { name: 'date', label: 'Date', type: 'date', span: 4 }, { name: 'time', label: 'Time', type: 'time', span: 4 }, { name: 'venue', label: 'Venue', span: 4 }, { name: 'agenda', label: 'Agenda', type: 'textarea', rows: 3 }, { name: 'attendance', label: 'Attendance', span: 6 }, { name: 'resolutions', label: 'Resolutions', type: 'textarea', rows: 3 }, { name: 'minutes', label: 'Minutes (PDF)', type: 'file' }] },
    ],
  });
}
