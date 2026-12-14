// SMS outbox: every text the system sent (or could not send because SMS is not configured yet).
import { html } from '../core/dom.js';
import { modulePage, st, strong } from './records.js';
import { fmtDateTime, fmtPhone, label } from '../core/format.js';
import { alert } from '../components/ui.js';

export default async function outbox({ el }) {
  return modulePage(el, {
    title: 'SMS outbox', icon: 'smartphone', lede: 'Texts to residents: serial numbers, approvals, reminders, alerts and notices.',
    tabs: [{
      key: 'sms', label: 'Messages', collection: 'sms_outbox', noun: 'message', canDelete: false, statuses: ['sent', 'failed', 'not_configured'],
      summary: (rows) => (rows.some((r) => r.status === 'not_configured') ? alert(html`<b>SMS is not switched on.</b> Add the <code>AT_USERNAME</code> and <code>AT_API_KEY</code> secrets (Africa's Talking) and these messages will be delivered from then on.`, 'warn', 'smartphone') : ''),
      columns: [{ label: 'When', render: (r) => fmtDateTime(r.createdAt) }, { label: 'To', render: (r) => strong(r.name || '', fmtPhone(r.to)) }, { label: 'Message', render: (r) => html`<span class="small">${r.text}</span>` }, { label: 'Why', render: (r) => label(r.kind || '') }, { label: 'Status', render: (r) => st(r.status === 'sent' ? 'confirmed' : r.status === 'failed' ? 'rejected' : 'pending') }],
      fields: () => [{ name: 'to', label: 'Phone', required: true, span: 6 }, { name: 'name', label: 'Name', span: 6 }, { name: 'text', label: 'Text', type: 'textarea', rows: 3 }],
    }],
  });
}
