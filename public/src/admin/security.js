// Security management: agencies (e.g. G4S) and contracts, guards, shift roster, patrols, incidents,
// the visitor book (with gate codes), vehicle access log and emergency alerts (SMS to residents).
import { html } from '../core/dom.js';
import { icon } from '../components/ui.js';
import { modulePage, st, strong, avenueOptions } from './records.js';
import { content, avenueName } from '../services/content.js';
import { money, fmtDate, fmtDateTime, today, label } from '../core/format.js';
import { api } from '../services/api.js';
import { toast } from '../components/toast.js';

export default async function security({ el }) {
  const { avenues } = await content();
  const AV = avenueOptions(avenues);
  const avn = (id) => (id === 'all' || !id ? 'Whole estate' : avenueName(avenues, id));
  return modulePage(el, {
    title: 'Security', icon: 'shield-check', lede: 'Agencies, guards, shifts, patrols, incidents, visitors and vehicles at the gate.',
    tabs: [
      { key: 'incidents', label: 'Incidents', icon: 'siren', collection: 'incidents', noun: 'incident', statuses: ['open', 'in_progress', 'resolved', 'closed'],
        columns: [{ label: 'Incident', render: (r) => strong(r.title, `${label(r.type)} · ${avn(r.avenue)}`) }, { label: 'When', render: (r) => fmtDateTime(r.when) }, { label: 'Severity', render: (r) => st(r.severity) }, { label: 'Status', render: (r) => st(r.status) }],
        defaults: () => ({ when: new Date().toISOString().slice(0, 16), severity: 'medium', status: 'open', avenue: 'all' }),
        fields: () => [{ name: 'title', label: 'Title', required: true }, { name: 'type', label: 'Type', type: 'select', span: 4, options: [['theft', 'Theft'], ['trespass', 'Trespass'], ['suspicious', 'Suspicious activity'], ['fire', 'Fire'], ['accident', 'Accident'], ['dispute', 'Dispute'], ['other', 'Other']] },
          { name: 'severity', label: 'Severity', type: 'select', span: 4, options: [['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['critical', 'Critical']] }, { name: 'when', label: 'When', type: 'datetime-local', span: 4 },
          { name: 'avenue', label: 'Avenue', type: 'select', span: 6, options: AV }, { name: 'location', label: 'Location', span: 6 }, { name: 'description', label: 'What happened', type: 'textarea', rows: 4 },
          { name: 'actions', label: 'Action taken', type: 'textarea', rows: 2 }, { name: 'reportedBy', label: 'Reported by', span: 6 }, { name: 'status', label: 'Status', type: 'select', span: 6, options: [['open', 'Open'], ['in_progress', 'In progress'], ['resolved', 'Resolved'], ['closed', 'Closed']] }] },
      { key: 'guards', label: 'Guards', icon: 'id-card-lanyard', collection: 'guards', noun: 'guard', statuses: ['active', 'inactive'], order: { orderBy: ['name', 'asc'] },
        columns: [{ label: 'Guard', render: (r) => strong(r.name, r.badge ? `Badge ${r.badge}` : '') }, { label: 'Agency', render: (r) => r.agency || '-' }, { label: 'Phone', render: (r) => r.phone || '-' }, { label: 'Post', render: (r) => r.post || '-' }, { label: 'Status', render: (r) => st(r.status) }],
        defaults: { status: 'active' },
        fields: () => [{ name: 'name', label: 'Full name', required: true, span: 8 }, { name: 'badge', label: 'Badge / ID no.', span: 4 }, { name: 'agency', label: 'Agency', span: 6, placeholder: 'e.g. G4S Kenya' }, { name: 'phone', label: 'Phone', type: 'tel', span: 6 },
          { name: 'post', label: 'Usual post', span: 6, placeholder: 'Main gate, Avenue 3 patrol…' }, { name: 'status', label: 'Status', type: 'select', span: 6, options: [['active', 'Active'], ['inactive', 'Inactive']] }, { name: 'photo', label: 'Photo', type: 'image' }] },
      { key: 'shifts', label: 'Shift roster', icon: 'calendar-clock', collection: 'shifts', noun: 'shift', order: { orderBy: ['date', 'desc'], limit: 300 }, statuses: ['scheduled', 'on_duty', 'done', 'missed'],
        columns: [{ label: 'Date', render: (r) => fmtDate(r.date) }, { label: 'Shift', render: (r) => strong(label(r.shift), r.post) }, { label: 'Guards', render: (r) => r.guards || '-' }, { label: 'Status', render: (r) => st(r.status) }],
        defaults: () => ({ date: today(), shift: 'night', status: 'scheduled' }),
        fields: () => [{ name: 'date', label: 'Date', type: 'date', required: true, span: 4 }, { name: 'shift', label: 'Shift', type: 'select', span: 4, options: [['day', 'Day (6am–6pm)'], ['night', 'Night (6pm–6am)']] }, { name: 'post', label: 'Post', span: 4, placeholder: 'Main gate' },
          { name: 'guards', label: 'Guards on duty', type: 'textarea', rows: 2, placeholder: 'Names, comma separated' }, { name: 'status', label: 'Status', type: 'select', options: [['scheduled', 'Scheduled'], ['on_duty', 'On duty'], ['done', 'Done'], ['missed', 'Missed / short']] }] },
      { key: 'patrols', label: 'Patrols', icon: 'route', collection: 'patrols', noun: 'patrol', order: { orderBy: ['when', 'desc'], limit: 300 },
        columns: [{ label: 'When', render: (r) => fmtDateTime(r.when) }, { label: 'Route', render: (r) => strong(r.route, avn(r.avenue)) }, { label: 'Guard', render: (r) => r.guard || '-' }, { label: 'Findings', render: (r) => r.findings || 'All clear' }],
        defaults: () => ({ when: new Date().toISOString().slice(0, 16), avenue: 'all' }),
        fields: () => [{ name: 'when', label: 'When', type: 'datetime-local', span: 6 }, { name: 'guard', label: 'Guard', span: 6 }, { name: 'avenue', label: 'Avenue', type: 'select', span: 6, options: AV }, { name: 'route', label: 'Route / checkpoints', span: 6 }, { name: 'findings', label: 'Findings', type: 'textarea', rows: 3 }] },
      { key: 'visitors', label: 'Visitor book', icon: 'users', collection: 'visitors', noun: 'visitor', order: { orderBy: ['date', 'desc'], limit: 400 }, statuses: ['expected', 'arrived', 'left', 'cancelled'],
        columns: [{ label: 'Visitor', render: (r) => strong(r.name, r.guests?.length > 1 ? r.guests.map((g) => g.name).join(', ').slice(0, 140) : [r.phone, r.vehicle].filter(Boolean).join(' · ')) }, { label: 'Visiting', render: (r) => strong(r.hostName || '-', `House ${r.house || '-'} · ${avn(r.avenue)}${r.signature ? ' · signed pass' : ''}`) }, { label: 'When', render: (r) => (r.arriveAt ? strong(fmtDateTime(new Date(`${r.arriveAt}:00+03:00`)), `until ${fmtDateTime(new Date(`${r.leaveAt}:00+03:00`))}`) : fmtDate(r.date)) }, { label: 'Code', cls: 'mono', render: (r) => html`<b>${r.code || '-'}</b>` }, { label: 'Status', render: (r) => st(r.status) }],
        rowActions: (r) => (r.status === 'expected' ? html`<button class="btn btn-sm btn-primary" data-act="in" data-id="${r.id}">${icon('log-in')}Check in</button>` : r.status === 'arrived' ? html`<button class="btn btn-sm" data-act="out" data-id="${r.id}">${icon('log-out')}Check out</button>` : ''),
        onAction: async (a, r) => { const { gatePass } = await import('../gate/app.js'); gatePass(r, avenues); }, // time + guard initials, as at the gate
        defaults: () => ({ date: today(), status: 'arrived', avenue: avenues[0]?.id }),
        fields: () => [{ name: 'name', label: 'Visitor name', required: true, span: 6 }, { name: 'phone', label: 'Phone', type: 'tel', span: 6 }, { name: 'idNo', label: 'ID number', span: 4 }, { name: 'vehicle', label: 'Vehicle', span: 4 }, { name: 'date', label: 'Date', type: 'date', span: 4 },
          { name: 'avenue', label: 'Avenue', type: 'select', span: 4, options: avenueOptions(avenues, false) }, { name: 'house', label: 'House', span: 4 }, { name: 'hostName', label: 'Host', span: 4 }, { name: 'purpose', label: 'Purpose', span: 6 }, { name: 'status', label: 'Status', type: 'select', span: 6, options: [['expected', 'Expected'], ['arrived', 'Arrived'], ['left', 'Left'], ['cancelled', 'Cancelled']] }] },
      { key: 'vehicles', label: 'Vehicle log', icon: 'car', collection: 'vehicle_log', noun: 'vehicle entry', order: { orderBy: ['at', 'desc'], limit: 400 },
        columns: [{ label: 'Plate', render: (r) => html`<b class="mono">${r.plate}</b>` }, { label: 'Direction', render: (r) => st(r.direction === 'in' ? 'active' : 'closed') }, { label: 'When', render: (r) => fmtDateTime(r.at) }, { label: 'Driver / for', render: (r) => strong(r.driver || '-', r.house ? `House ${r.house}` : '') }, { label: 'Type', render: (r) => label(r.kind || 'resident') }],
        defaults: () => ({ at: new Date().toISOString().slice(0, 16), direction: 'in', kind: 'resident' }),
        fields: () => [{ name: 'plate', label: 'Plate', required: true, span: 4 }, { name: 'direction', label: 'Direction', type: 'select', span: 4, options: [['in', 'In'], ['out', 'Out']] }, { name: 'at', label: 'When', type: 'datetime-local', span: 4 },
          { name: 'kind', label: 'Vehicle type', type: 'select', span: 4, options: [['resident', 'Resident'], ['visitor', 'Visitor'], ['delivery', 'Delivery'], ['contractor', 'Contractor'], ['taxi', 'Taxi / ride']] }, { name: 'driver', label: 'Driver', span: 4 }, { name: 'house', label: 'House', span: 4 }, { name: 'notes', label: 'Notes', type: 'textarea', rows: 2 }],
        toDoc: (v) => ({ ...v, plate: v.plate.toUpperCase() }) },
      { key: 'agencies', label: 'Agencies & contracts', icon: 'briefcase', collection: 'contractors', noun: 'security agency', order: { where: [['service', '==', 'security']] },
        columns: [{ label: 'Agency', render: (r) => strong(r.name, r.contact) }, { label: 'Monthly fee', cls: 'right', render: (r) => money(r.monthlyFee) }, { label: 'Contract', render: (r) => (r.contractEnd ? `${fmtDate(r.contractStart)} – ${fmtDate(r.contractEnd)}` : '-') }, { label: 'Rating', render: (r) => (r.rating ? '★'.repeat(r.rating) + '☆'.repeat(5 - r.rating) : '-') }, { label: 'Status', render: (r) => st(r.status) }],
        defaults: { service: 'security', status: 'active' },
        fields: () => [{ name: 'name', label: 'Agency', required: true, span: 6, placeholder: 'G4S Kenya' }, { name: 'contact', label: 'Contact person & phone', span: 6 }, { name: 'monthlyFee', label: 'Monthly fee (KES)', type: 'number', span: 4 }, { name: 'contractStart', label: 'Contract start', type: 'date', span: 4 }, { name: 'contractEnd', label: 'Contract end', type: 'date', span: 4 },
          { name: 'guardsCount', label: 'Guards provided', type: 'number', span: 4 }, { name: 'rating', label: 'Performance (1–5)', type: 'number', min: 1, max: 5, span: 4 }, { name: 'status', label: 'Status', type: 'select', span: 4, options: [['active', 'Active'], ['expired', 'Expired'], ['inactive', 'Ended']] }, { name: 'contractFile', label: 'Signed contract (PDF)', type: 'file' }],
        toDoc: (v) => ({ ...v, service: 'security' }) },
    ],
    headActions: html`<button class="btn btn-danger" data-alert>${icon('siren')}Send security alert</button>`,
    onClick: async (e) => {
      if (!e.target.closest('[data-alert]')) return false;
      const { formModal } = await import('../components/form.js');
      formModal({ title: 'Security alert', submitLabel: 'Send alert now', intro: html`<p class="muted">Posts an urgent, pinned notice to residents' portals and sends it by SMS.</p>`,
        fields: [{ name: 'avenue', label: 'Who', type: 'select', options: AV, default: 'all' }, { name: 'title', label: 'Headline', required: true, maxlength: 80, placeholder: 'Suspicious vehicle near Avenue 4' }, { name: 'body', label: 'Message', type: 'textarea', rows: 3, required: true, maxlength: 300 }],
        onSubmit: async (v) => { const r = await api.post('/announcements', { ...v, scope: v.avenue === 'all' ? 'estate' : 'avenue', category: 'security', pinned: true, sms: true }); toast(`Alert sent${r.sms ? ` · ${r.sms} SMS queued` : ''}.`); } });
      return true;
    },
  });
}
