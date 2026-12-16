// Households & properties. Registering a household creates the account holder as a resident and
// issues their serial number (VHR-<avenue>-<last 2 phone digits><initials>), sent to them by SMS.
import { html, mount, $, debounce } from '../core/dom.js';
import { icon, empty, pageHead, status, badge, kv } from '../components/ui.js';
import { formModal } from '../components/form.js';
import { openModal, confirmDialog } from '../components/modal.js';
import { toast, toastError } from '../components/toast.js';
import { session, scopeAvenue, isAvenueAdmin } from '../core/session.js';
import * as db from '../services/db.js';
import { api } from '../services/api.js';
import { content, avenueName } from '../services/content.js';
import { fmtDate, today, phoneRule, downloadCsv, fmtPhone } from '../core/format.js';
import { relLabel } from '../config/estate.js';
import { emergencyField, vehiclesField, personBody } from '../components/resident-fields.js';

export function serialCard(r) {
  return openModal({ title: 'Serial number issued', size: 'sm', body: html`<div class="center"><span class="empty-icon" style="margin:0 auto 10px;background:#E3F4EC;color:#157A55">${icon('key-round')}</span><p><b>${r.name}</b> can now sign in at <b>/signin</b> with:</p><span class="ref-big">${r.serial}</span><p class="muted small">and their phone number ${fmtPhone(r.phone)}. ${r.sms ? 'We sent it to them by SMS.' : 'SMS is not configured: share it with them directly.'}</p></div>` });
}

export default async function households({ el }) {
  const { avenues } = await content();
  const scope = scopeAvenue();
  const AVO = (scope ? avenues.filter((a) => a.id === scope) : avenues).map((a) => [a.id, a.name]);
  let rows = []; let q = ''; let av = scope || ''; let showOut = false;
  mount(el, html`
    ${pageHead({ title: 'Households & properties', icon: 'house', lede: scope ? `Every home on ${avenueName(avenues, scope)}.` : 'Every home in the estate, its account holder and its people.', actions: html`<button class="btn" data-csv>${icon('download')}CSV</button><button class="btn btn-primary" data-new>${icon('plus')}Register household</button>` })}
    <section class="card card-flush">
      <div class="toolbar"><label class="search">${icon('search')}<input class="input" placeholder="House, name or serial" data-q></label>
        ${scope ? '' : html`<select class="select" data-av style="width:auto"><option value="">All avenues</option>${avenues.map((a) => html`<option value="${a.id}">${a.name}</option>`)}</select>`}
        <label class="check"><input type="checkbox" data-out><span>Show moved out</span></label><span class="grow"></span><span class="small muted" data-count></span></div>
      <div data-list><div class="loading"><div class="spinner"></div></div></div>
    </section>`);
  const shown = () => rows.filter((h) => (!av || h.avenue === av) && (showOut || h.status !== 'moved_out') && (!q || `${h.house} ${h.headName} ${h.headSerial} ${h.plot || ''}`.toLowerCase().includes(q)))
    .sort((a, b) => a.avenue.localeCompare(b.avenue) || String(a.house).localeCompare(String(b.house), undefined, { numeric: true }));
  const draw = () => {
    const s = shown(); $('[data-count]', el).textContent = `${s.length} households`;
    mount($('[data-list]', el), s.length ? html`<div class="table-wrap"><table class="table"><thead><tr><th>House</th><th>Avenue</th><th>Account holder</th><th>Serial</th><th>Occupancy</th><th>Family</th><th>Status</th><th class="right">Actions</th></tr></thead><tbody>
      ${s.map((h) => html`<tr class="clickable" data-view="${h.id}"><td><b>${h.house || html`<span class="muted">No number</span>`}</b>${h.plot ? html`<br><small class="muted">Plot ${h.plot}</small>` : ''}</td><td>${avenueName(avenues, h.avenue)}</td><td>${h.headName}</td><td class="mono">${h.headSerial || '-'}</td><td>${h.ownership === 'tenant' ? badge('Tenant', 'info') : badge('Owner', 'brand')}</td><td>${(h.family || []).length}</td><td>${status(h.status || 'active')}</td>
        <td class="right nowrap"><button class="btn btn-sm" data-edit="${h.id}">${icon('pencil')}</button></td></tr>`)}
    </tbody></table></div>` : empty({ icon: 'house', title: rows.length ? 'Nothing matches' : 'No households yet', text: 'Register the first household to issue its serial number.', action: html`<button class="btn btn-primary" data-new>${icon('plus')}Register household</button>` }));
  };

  const register = () => formModal({
    title: 'Register household', size: 'lg', submitLabel: 'Register & issue serial',
    intro: html`<p class="muted">The account holder gets a serial number made from their avenue, phone and initials, e.g. <b>VHR-03-47JM</b>.</p>`,
    values: { avenue: scope || av || avenues[0]?.id, ownership: 'owner', moveIn: today(), sendSms: true },
    fields: [
      { type: 'section', label: 'The property' },
      { name: 'avenue', label: 'Avenue', type: 'select', required: true, span: 4, options: AVO },
      { name: 'house', label: 'House number (optional)', span: 4, maxlength: 12, hint: 'Leave blank if the home has no number.' },
      { name: 'plot', label: 'Plot / LR number', span: 4 },
      { name: 'ownership', label: 'Occupied by', type: 'select', span: 4, options: [['owner', 'Owner'], ['tenant', 'Tenant']] },
      { name: 'ownerName', label: 'Owner name (if tenant-occupied)', span: 4 },
      { name: 'moveIn', label: 'Move-in date', type: 'date', span: 4 },
      { type: 'section', label: 'Account holder (pays the levies)' },
      { name: 'name', label: 'Full name', required: true, span: 6 },
      { name: 'phone', label: 'Phone', type: 'tel', required: true, span: 6, validate: phoneRule },
      { name: 'email', label: 'Email (optional)', type: 'email', span: 6 },
      { name: 'idNo', label: 'ID number (optional)', span: 6 },
      { name: 'openingBalance', label: 'Opening arrears (KES, if any)', type: 'number', span: 6, min: 0 },
      { name: 'altPhone', label: 'Other phone number (optional)', type: 'tel', span: 6, validate: phoneRule },
      { name: 'sendSms', label: 'Send the serial number to their phone by SMS', type: 'checkbox', span: 6 },
      { type: 'section', label: 'Emergency contacts & vehicles' }, emergencyField(), vehiclesField(),
    ],
    onSubmit: async (v) => { const r = await api.post('/admin/households', personBody(v)); serialCard(r); },
  });

  const edit = (h) => formModal({
    title: h.house ? `House ${h.house}` : `${h.headName}'s home`, size: 'lg', values: h,
    fields: [
      { name: 'house', label: 'House number (optional)', span: 4 }, { name: 'plot', label: 'Plot / LR number', span: 4 },
      { name: 'ownership', label: 'Occupied by', type: 'select', span: 4, options: [['owner', 'Owner'], ['tenant', 'Tenant']] },
      { name: 'ownerName', label: 'Owner name', span: 6 }, { name: 'ownerPhone', label: 'Owner phone', type: 'tel', span: 6 },
      { name: 'moveIn', label: 'Moved in', type: 'date', span: 4 }, { name: 'moveOut', label: 'Moved out', type: 'date', span: 4 },
      { name: 'status', label: 'Status', type: 'select', span: 4, options: [['active', 'Occupied'], ['vacant', 'Vacant']], hint: 'To move a household out, use the Move out button.' },
      { name: 'notes', label: 'Office notes', type: 'textarea', rows: 2 },
      isAvenueAdmin() ? null : { name: 'noEstateLevy', label: 'Not billed the estate levy (not on the estate kitty register)', type: 'checkbox', span: 6 },
      { name: 'noAvenueLevy', label: 'Not billed the avenue levy', type: 'checkbox', span: 6 },
    ],
    extraFoot: html`<button class="btn btn-danger" data-moveout type="button">${icon('door-open')}Move out</button>`,
    onMount: (form, m) => $('[data-moveout]', m.el).addEventListener('click', async () => {
      if (!(await confirmDialog({ title: `Move out House ${h.house}?`, text: 'All its residents lose portal access. Bills and payment history are kept.', confirmLabel: 'Move out', danger: true }))) return;
      try { await api.post(`/admin/households/${h.id}/moveout`, {}); m.close(); toast('Household moved out.'); } catch (e) { toastError(e); }
    }),
    onSubmit: async (v) => { await db.save('households', h.id, v, `Updated household ${v.house}`); toast('Saved.'); },
  });

  const view = async (h) => {
    const people = await db.list('residents', { where: [['household', '==', h.id]] }).catch(() => []);
    openModal({ title: `${h.house ? `House ${h.house}` : h.headName} · ${avenueName(avenues, h.avenue)}`, size: 'lg', body: html`
      <div class="grid grid-2">
        <div>${kv([['Account holder', h.headName], ['Serial', h.headSerial], ['Occupancy', h.ownership === 'tenant' ? `Tenant (owner: ${h.ownerName || '-'})` : 'Owner-occupied'], ['Moved in', fmtDate(h.moveIn)], ['Vehicles', (h.vehicles || []).map((x) => x.plate).join(', ') || '-'], ['Emergency', (h.emergency || []).map((x) => `${x.name} ${x.phone}`).join(' · ') || '-']])}</div>
        <div><h4 class="form-section">With portal access</h4>${people.map((p) => html`<div class="list-item" style="display:flex;justify-content:space-between;gap:8px"><span><b>${p.name}</b><br><small class="muted">${relLabel(p.relationship)} · ${fmtPhone(p.phone)}</small></span><span class="mono">${p.serial} ${p.active ? '' : badge('Inactive', 'bad')}</span></div>`)}
        <h4 class="form-section">Family (profile only)</h4>${(h.family || []).filter((f) => !f.rid).map((f) => html`<div class="small">${f.name} · ${relLabel(f.relationship)}</div>`)}</div>
      </div>`, foot: html`<a class="btn" href="/admin/residents?hh=${h.id}">${icon('users-round')}Residents</a><a class="btn" href="/admin/arrears?hh=${h.id}">${icon('wallet')}Statement</a><button class="btn btn-primary" data-close>Close</button>` });
  };

  el.addEventListener('click', (e) => {
    if (e.target.closest('[data-new]')) { register(); return; }
    if (e.target.closest('[data-csv]')) { downloadCsv('VHR-households.csv', ['Avenue', 'House', 'Plot', 'Account holder', 'Serial', 'Occupancy', 'Status', 'Moved in'], shown().map((h) => [avenueName(avenues, h.avenue), h.house, h.plot || '', h.headName, h.headSerial, h.ownership, h.status || 'active', h.moveIn || ''])); return; }
    const ed = e.target.closest('[data-edit]'); if (ed) { e.stopPropagation(); edit(rows.find((h) => h.id === ed.dataset.edit)); return; }
    const v = e.target.closest('[data-view]'); if (v) view(rows.find((h) => h.id === v.dataset.view));
  });
  $('[data-q]', el).addEventListener('input', debounce((e) => { q = e.target.value.toLowerCase(); draw(); }, 150));
  $('[data-av]', el)?.addEventListener('change', (e) => { av = e.target.value; draw(); });
  $('[data-out]', el).addEventListener('change', (e) => { showOut = e.target.checked; draw(); });
  void session;
  return db.watch('households', scope ? { where: [['avenue', '==', scope]] } : { limit: 3000 }, (r) => { rows = r; draw(); }, (e) => mount($('[data-list]', el), empty({ icon: 'triangle-alert', title: 'Could not load', text: e.message })));
}
