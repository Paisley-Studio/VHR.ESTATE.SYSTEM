// Issues & requests: report a complaint or maintenance issue (with a photo) and follow it through
// open → assigned → in progress → resolved, with every update from the estate.
import { html, mount, $ } from '../core/dom.js';
import { icon, empty, status, card } from '../components/ui.js';
import { formModal } from '../components/form.js';
import { toast } from '../components/toast.js';
import { session } from '../core/session.js';
import * as db from '../services/db.js';
import { api } from '../services/api.js';
import { COMPLAINT_CATS } from '../config/estate.js';
import { fmtDateTime, ago, label } from '../core/format.js';

const STEPS = ['open', 'assigned', 'in_progress', 'resolved'];
const catLabel = (k) => (COMPLAINT_CATS.find(([v]) => v === k) || [, k])[1];

export function reportIssue(preset = {}) {
  return formModal({
    title: 'Report an issue', size: 'lg', submitLabel: 'Send report',
    intro: html`<p class="muted">Tell us what is wrong and where. Add a photo if you can; it helps the team fix it faster.</p>`,
    values: { category: preset.category || '', scope: 'estate' },
    fields: [
      { name: 'category', label: 'Category', type: 'select', required: true, span: 6, options: COMPLAINT_CATS },
      { name: 'priority', label: 'How urgent?', type: 'select', span: 6, options: [['low', 'Low'], ['medium', 'Medium'], ['high', 'High: needs attention today']], default: 'medium' },
      { name: 'title', label: 'Short title', required: true, maxlength: 100, placeholder: 'e.g. Streetlight off outside House 14' },
      { name: 'description', label: 'Details', type: 'textarea', rows: 4, required: true, maxlength: 2000 },
      { name: 'location', label: 'Where exactly?', span: 6, maxlength: 120, placeholder: 'e.g. Corner of Acacia & Cedar' },
      { name: 'photo', label: 'Photo (optional)', type: 'image', span: 6 },
    ],
    onSubmit: async (v) => { await api.post('/complaints', v); toast('Reported. You can follow it here.'); },
  });
}

export default async function requests({ el, query }) {
  mount(el, html`
    <div class="page-head"><div><h1><span class="page-icon">${icon('wrench')}</span>Issues & requests</h1><p class="lede">Complaints, maintenance and service requests from your household.</p></div>
      <button class="btn btn-primary" data-new>${icon('plus')}Report an issue</button></div>
    <div data-list><div class="loading"><div class="spinner"></div></div></div>`);
  const list = $('[data-list]', el);
  const off = db.watch('complaints', { where: [['household', '==', session.hh]], orderBy: ['createdAt', 'desc'], limit: 100 }, (rows) => {
    mount(list, rows.length ? html`<div class="grid grid-2">${rows.map((x) => {
      const step = Math.max(0, STEPS.indexOf(x.status === 'closed' ? 'resolved' : x.status === 'escalated' ? 'assigned' : x.status));
      return card({ title: x.title, icon: 'message-square', actions: status(x.status), body: html`
        <div class="timeline-steps">${STEPS.map((s, i) => html`<span class="${i <= step ? 'on' : ''} ${i === step && i === 3 ? 'last' : ''}" title="${label(s)}"></span>`)}</div>
        <p class="small muted">${catLabel(x.category)} · ${x.priority || 'medium'} priority · reported ${ago(x.createdAt)}${x.assignedTo ? ` · with ${x.assignedTo}` : ''}</p>
        <p class="mt pre">${x.description}</p>
        ${x.photo ? html`<img src="${x.photo}" alt="" style="margin-top:10px;border-radius:12px;max-height:180px;object-fit:cover">` : ''}
        ${(x.updates || []).length ? html`<div class="timeline mt">${x.updates.slice().reverse().map((u) => html`<div class="tl-item"><b>${u.text}</b><div class="tl-meta">${u.by} · ${fmtDateTime(u.at)}${u.status ? ` · ${label(u.status)}` : ''}</div></div>`)}</div>` : ''}` });
    })}</div>` : empty({ icon: 'party-popper', title: 'Nothing reported', text: 'If something needs fixing, tell us and track it here.', action: html`<button class="btn btn-primary" data-new>${icon('plus')}Report an issue</button>` }));
  }, (e) => mount(list, empty({ icon: 'triangle-alert', title: 'Could not load', text: e.message })));
  el.addEventListener('click', (e) => { if (e.target.closest('[data-new]')) reportIssue(); });
  if (query.new) reportIssue({ category: query.category });
  return off;
}
