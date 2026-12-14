// Complaints & service requests: categorise, assign to the responsible person, update the resident at
// each step, escalate what has been open too long, and keep the full history.
import { html, mount, $ } from '../core/dom.js';
import { icon, empty, pageHead, status, kv, tabs } from '../components/ui.js';
import { openModal } from '../components/modal.js';
import { toast, toastError } from '../components/toast.js';
import { scopeAvenue, isAvenueAdmin } from '../core/session.js';
import * as db from '../services/db.js';
import { api } from '../services/api.js';
import { content, avenueName } from '../services/content.js';
import { COMPLAINT_CATS } from '../config/estate.js';
import { fmtDateTime, ago, label, millis } from '../core/format.js';
import { options } from '../components/ui.js';

const catLabel = (k) => (COMPLAINT_CATS.find(([v]) => v === k) || [, k])[1];
const OVERDUE_DAYS = 7;
const overdue = (c) => ['open', 'assigned', 'in_progress'].includes(c.status) && Date.now() - millis(c.createdAt) > OVERDUE_DAYS * 86400000;

export default async function complaints({ el }) {
  const { avenues } = await content();
  const scope = scopeAvenue();
  let rows = []; let tab = 'active'; let cat = '';
  mount(el, html`
    ${pageHead({ title: 'Complaints & requests', icon: 'message-square', lede: `Reported by residents. Anything open more than ${OVERDUE_DAYS} days is flagged for escalation.` })}
    <div class="row row-wrap" style="justify-content:space-between"><div data-tabs></div><select class="select" data-cat style="width:auto"><option value="">All categories</option>${COMPLAINT_CATS.map(([k, l]) => html`<option value="${k}">${l}</option>`)}</select></div>
    <div data-list class="mt"><div class="loading"><div class="spinner"></div></div></div>`);
  const groups = { active: ['open', 'assigned', 'in_progress'], escalated: ['escalated'], done: ['resolved', 'closed'] };
  const draw = () => {
    const n = (k) => rows.filter((r) => groups[k].includes(r.status)).length;
    mount($('[data-tabs]', el), tabs([['active', 'Active', n('active')], ['escalated', 'Escalated', n('escalated')], ['done', 'Resolved', n('done')]], tab));
    const s = rows.filter((r) => groups[tab].includes(r.status) && (!cat || r.category === cat));
    mount($('[data-list]', el), s.length ? html`<section class="card card-flush"><div class="table-wrap"><table class="table"><thead><tr><th>Issue</th><th>From</th><th>Category</th><th>Priority</th><th>Assigned to</th><th>Age</th><th>Status</th></tr></thead><tbody>
      ${s.map((c) => html`<tr class="clickable" data-open="${c.id}"><td><b>${c.title}</b>${c.photo ? html` ${icon('image')}` : ''}</td><td>${c.name}<br><small class="muted">House ${c.house} · ${avenueName(avenues, c.avenue)}</small></td><td>${catLabel(c.category)}</td><td>${status(c.priority || 'medium')}</td><td>${c.assignedTo || html`<span class="muted">Unassigned</span>`}</td><td>${ago(c.createdAt)} ${overdue(c) ? status('overdue') : ''}</td><td>${status(c.status)}</td></tr>`)}
    </tbody></table></div></section>` : empty({ icon: 'message-square', title: 'Nothing here', text: tab === 'active' ? 'No open complaints. 🎉' : '' }));
  };
  const open = (c) => {
    const m = openModal({
      title: c.title, size: 'lg',
      body: html`<div class="grid grid-2">
        <div>${kv([['From', `${c.name} · House ${c.house} · ${avenueName(avenues, c.avenue)}`], ['Category', catLabel(c.category)], ['Priority', label(c.priority || 'medium')], ['Where', c.location], ['Reported', fmtDateTime(c.createdAt)], ['Status', status(c.status)]])}
          <p class="mt pre">${c.description}</p>${c.photo ? html`<img src="${c.photo}" alt="" style="margin-top:10px;border-radius:12px;max-height:240px;object-fit:cover">` : ''}</div>
        <div><h4 class="form-section">History</h4><div class="timeline">${(c.updates || []).slice().reverse().map((u) => html`<div class="tl-item"><b>${u.text}</b><div class="tl-meta">${u.by} · ${fmtDateTime(u.at)}${u.status ? ` · ${label(u.status)}` : ''}</div></div>`)}<div class="tl-item"><b>Reported</b><div class="tl-meta">${fmtDateTime(c.createdAt)}</div></div></div></div>
      </div>
      <h4 class="form-section">Update</h4>
      <div class="form-grid">
        <div class="field span-4"><label>Status</label><select class="select" data-st>${options([['open', 'Open'], ['assigned', 'Assigned'], ['in_progress', 'In progress'], ['resolved', 'Resolved'], ['closed', 'Closed'], ...(isAvenueAdmin() ? [['escalated', 'Escalate to estate office']] : [['escalated', 'Escalated']])], c.status)}</select></div>
        <div class="field span-8"><label>Assigned to</label><input class="input" data-to value="${c.assignedTo || ''}" placeholder="Name of the person or contractor responsible"></div>
        <div class="field span-12"><label>Message to the resident</label><textarea class="textarea" data-note rows="2" placeholder="e.g. The electrician will replace the bulb tomorrow morning."></textarea></div>
        <div class="field span-12"><label class="check"><input type="checkbox" data-wo><span>Also create a maintenance work order</span></label></div>
      </div>`,
      foot: html`<button class="btn" data-close>Close</button><button class="btn btn-primary" data-save>${icon('save')}Save update</button>`,
    });
    $('[data-save]', m.el).addEventListener('click', async () => {
      try {
        await api.patch(`/admin/complaints/${c.id}`, { status: $('[data-st]', m.el).value, assignedTo: $('[data-to]', m.el).value, note: $('[data-note]', m.el).value, workOrder: $('[data-wo]', m.el).checked });
        m.close(); toast('Updated. The resident sees it in their portal.');
      } catch (err) { toastError(err); }
    });
  };
  el.addEventListener('click', (e) => { const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; draw(); return; } const o = e.target.closest('[data-open]'); if (o) open(rows.find((r) => r.id === o.dataset.open)); });
  $('[data-cat]', el).addEventListener('change', (e) => { cat = e.target.value; draw(); });
  return db.watch('complaints', scope ? { where: [['avenue', '==', scope]] } : { orderBy: ['createdAt', 'desc'], limit: 1000 }, (r) => { rows = r.sort((a, b) => millis(b.createdAt) - millis(a.createdAt)); draw(); }, (e) => mount($('[data-list]', el), empty({ icon: 'triangle-alert', title: 'Could not load', text: e.message })));
}
