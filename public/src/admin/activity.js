// Activity log: every change made in the console and by the server, newest first (read-only).
import { html } from '../core/dom.js';
import { modulePage, strong } from './records.js';
import { fmtDateTime, label } from '../core/format.js';
import { badge } from '../components/ui.js';

export default async function activity({ el }) {
  return modulePage(el, {
    title: 'Activity log', icon: 'history', lede: 'Who did what, and when. Entries cannot be edited or deleted.',
    tabs: [{
      key: 'log', label: 'Activity', collection: 'audit_logs', noun: 'entry', canDelete: false, order: { orderBy: ['at', 'desc'], limit: 500 }, statuses: ['create', 'update', 'delete', 'approve', 'confirm', 'billing', 'signin'], statusField: 'action',
      columns: [{ label: 'When', render: (r) => fmtDateTime(r.at) }, { label: 'Who', render: (r) => strong(r.actorName, label(r.actorRole)) }, { label: 'Action', render: (r) => badge(label(r.action), r.action === 'delete' ? 'bad' : 'info') }, { label: 'What', render: (r) => html`<span class="small">${r.summary}</span>` }],
      fields: () => [{ type: 'static', label: 'Read-only', content: 'Activity entries cannot be edited.' }],
    }],
  });
}
