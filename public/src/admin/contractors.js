// Contractors & suppliers: registry, contracts (with expiry warnings), payments and service delivery.
import { html } from '../core/dom.js';
import { modulePage, st, strong } from './records.js';
import { fmtDate, today, money, label, sum, addDays } from '../core/format.js';
import { icon } from '../components/ui.js';

export const SERVICES = [['security', 'Security'], ['waste', 'Garbage & waste'], ['electrical', 'Electrical'], ['plumbing', 'Plumbing & water'], ['roads', 'Roads & civil works'], ['landscaping', 'Landscaping'], ['cleaning', 'Cleaning'], ['borehole', 'Borehole & pumps'], ['supplies', 'Supplies'], ['other', 'Other']];
const expiry = (r) => { if (!r.contractEnd) return ''; if (r.contractEnd < today()) return st('expired'); if (r.contractEnd <= addDays(today(), 45)) return st('expiring'); return ''; };

export default async function contractors({ el }) {
  return modulePage(el, {
    title: 'Contractors & contracts', icon: 'hard-hat', lede: 'Every service provider, their contract, what we paid them and how well they deliver.',
    tabs: [
      { key: 'registry', label: 'Service providers', icon: 'briefcase', collection: 'contractors', noun: 'contractor', order: { orderBy: ['name', 'asc'] }, statuses: ['active', 'expired', 'inactive'],
        summary: (rows) => { const soon = rows.filter((r) => r.status === 'active' && r.contractEnd && r.contractEnd <= addDays(today(), 45)); return soon.length ? html`<div class="alert tone-warn mb">${icon('clock-alert')}<div><b>${soon.length} contract${soon.length > 1 ? 's' : ''} expiring within 45 days:</b> ${soon.map((r) => `${r.name} (${fmtDate(r.contractEnd)})`).join(', ')}</div></div>` : ''; },
        columns: [{ label: 'Provider', render: (r) => strong(r.name, `${label(r.service)} · ${r.contact || ''}`) }, { label: 'Monthly fee', cls: 'right', render: (r) => (r.monthlyFee ? money(r.monthlyFee) : '-') }, { label: 'Contract', render: (r) => html`${r.contractEnd ? `${fmtDate(r.contractStart)} – ${fmtDate(r.contractEnd)}` : '-'} ${expiry(r)}` }, { label: 'Rating', render: (r) => (r.rating ? '★'.repeat(r.rating) + '☆'.repeat(5 - r.rating) : '-') }, { label: 'Status', render: (r) => st(r.status) }],
        defaults: { status: 'active', service: 'other' },
        fields: () => [{ name: 'name', label: 'Company / person', required: true, span: 6 }, { name: 'service', label: 'Service', type: 'select', span: 6, options: SERVICES }, { name: 'contact', label: 'Contact person & phone', span: 6 }, { name: 'email', label: 'Email', type: 'email', span: 6 }, { name: 'kraPin', label: 'KRA PIN', span: 4 }, { name: 'bank', label: 'Payment details (M-Pesa / bank)', span: 8 },
          { name: 'monthlyFee', label: 'Monthly fee (KES)', type: 'number', span: 4 }, { name: 'contractStart', label: 'Contract start', type: 'date', span: 4 }, { name: 'contractEnd', label: 'Contract end', type: 'date', span: 4 }, { name: 'rating', label: 'Performance (1–5)', type: 'number', min: 1, max: 5, span: 6 }, { name: 'status', label: 'Status', type: 'select', span: 6, options: [['active', 'Active'], ['expired', 'Expired'], ['inactive', 'Ended']] }, { name: 'contractFile', label: 'Signed contract (PDF)', type: 'file' }, { name: 'notes', label: 'Notes', type: 'textarea', rows: 2 }] },
      { key: 'payments', label: 'Contractor payments', icon: 'banknote', collection: 'contractor_payments', noun: 'contractor payment', order: { orderBy: ['date', 'desc'], limit: 400 },
        summary: (rows) => html`<div class="kpi-band"><div class="kpi dark"><small>${icon('banknote')}Paid this year</small><b>${money(sum(rows.filter((r) => String(r.date).startsWith(String(new Date().getFullYear()))), (r) => r.amount))}</b></div></div>`,
        columns: [{ label: 'Date', render: (r) => fmtDate(r.date) }, { label: 'Contractor', render: (r) => strong(r.contractor, r.description) }, { label: 'Method', render: (r) => strong(label(r.method), r.ref) }, { label: 'Amount', cls: 'right', render: (r) => money(r.amount) }],
        defaults: () => ({ date: today(), method: 'bank' }),
        fields: () => [{ name: 'contractor', label: 'Contractor', required: true, span: 6 }, { name: 'date', label: 'Date', type: 'date', span: 6 }, { name: 'description', label: 'For', placeholder: 'November guarding services' }, { name: 'amount', label: 'Amount (KES)', type: 'number', required: true, span: 4 }, { name: 'method', label: 'Method', type: 'select', span: 4, options: [['bank', 'Bank'], ['mpesa', 'M-Pesa'], ['cheque', 'Cheque'], ['cash', 'Cash']] }, { name: 'ref', label: 'Reference', span: 4 }, { name: 'invoice', label: 'Invoice (PDF)', type: 'file' }] },
      { key: 'delivery', label: 'Service delivery', icon: 'list-checks', collection: 'service_reviews', noun: 'service review', order: { orderBy: ['period', 'desc'] },
        columns: [{ label: 'Month', render: (r) => r.period }, { label: 'Contractor', render: (r) => strong(r.contractor) }, { label: 'Score', render: (r) => (r.score ? `${'★'.repeat(r.score)}${'☆'.repeat(5 - r.score)}` : '-') }, { label: 'Issues', render: (r) => r.issues || 'None' }],
        defaults: () => ({ period: new Date().toISOString().slice(0, 7), score: 4 }),
        fields: () => [{ name: 'contractor', label: 'Contractor', required: true, span: 6 }, { name: 'period', label: 'Month (YYYY-MM)', span: 3 }, { name: 'score', label: 'Score (1–5)', type: 'number', min: 1, max: 5, span: 3 }, { name: 'issues', label: 'Issues / missed services', type: 'textarea', rows: 3 }, { name: 'action', label: 'Action agreed', type: 'textarea', rows: 2 }] },
    ],
  });
}
