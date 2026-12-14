// My household: the home's profile, family members (with photos), who has portal access, vehicles and
// emergency contacts. The account holder adds family members and can ask the avenue admin to give any
// of them their own serial number.
import { html, mount, $ } from '../core/dom.js';
import { icon, card, empty, badge, kv } from '../components/ui.js';
import { formModal } from '../components/form.js';
import { confirmDialog } from '../components/modal.js';
import { toast, toastError } from '../components/toast.js';
import { session } from '../core/session.js';
import * as db from '../services/db.js';
import { api } from '../services/api.js';
import { content, avenueName } from '../services/content.js';
import { RELATIONSHIPS, relLabel } from '../config/estate.js';
import { fmtDate, initials, phoneRule, fmtPhone } from '../core/format.js';

const memberFields = [
  { name: 'photo', label: 'Photo', type: 'image' },
  { name: 'name', label: 'Full name', required: true, span: 7, maxlength: 100 },
  { name: 'relationship', label: 'Relationship', type: 'select', required: true, span: 5, options: RELATIONSHIPS.filter(([k]) => k !== 'head') },
  { name: 'phone', label: 'Phone (needed for portal access)', type: 'tel', span: 6, validate: phoneRule },
  { name: 'dob', label: 'Date of birth (optional)', type: 'date', span: 6 },
  { name: 'requestAccess', label: 'Ask the avenue admin to give them their own serial number', type: 'checkbox', hint: 'They will be able to sign in, see the household statement and join the avenue chat.' },
];

export default async function household({ el }) {
  const c = await content();
  const isHead = session.resident?.relationship === 'head';
  mount(el, html`
    <div class="page-head"><div><h1><span class="page-icon">${icon('heart-handshake')}</span>My household</h1><p class="lede">${isHead ? 'Your home, your family, your cars. Keep it up to date for the gate and the estate office.' : 'Only the account holder can change these details.'}</p></div></div>
    <div data-body><div class="loading"><div class="spinner"></div></div></div>`);
  const body = $('[data-body]', el);
  let hh = null; let people = []; let apps = [];

  const save = async (changes, msg) => { await api.patch('/household', changes); toast(msg || 'Saved.'); };
  const draw = () => {
    if (!hh) { mount(body, empty({ icon: 'house', title: 'Household not found', text: 'Please contact your avenue admin.' })); return; }
    const fam = hh.family || [];
    const pendingFor = (m) => apps.find((a) => a.memberId === m.id && a.status === 'pending');
    mount(body, html`
      <div class="grid grid-side">
        <div class="stack">
          ${card({ title: 'Family', icon: 'users-round', body: html`<div class="family-grid">
            ${people.map((p) => html`<div class="fam"><span class="avatar">${p.photo ? html`<img src="${p.photo}" alt="">` : initials(p.name)}</span><b>${p.name}${p.id === session.uid ? ' (you)' : ''}</b><small>${relLabel(p.relationship)}</small>${badge(html`${icon('key-round')} ${p.serial}`, 'ok')}</div>`)}
            ${fam.filter((m) => !m.rid).map((m) => html`<div class="fam">
              ${isHead ? html`<span class="fam-act"><button class="icon-btn" data-edit="${m.id}" aria-label="Edit">${icon('pencil')}</button><button class="icon-btn" data-del="${m.id}" aria-label="Remove">${icon('trash-2')}</button></span>` : ''}
              <span class="avatar">${m.photo ? html`<img src="${m.photo}" alt="">` : initials(m.name)}</span><b>${m.name}</b><small>${relLabel(m.relationship)}${m.dob ? ` · born ${fmtDate(m.dob)}` : ''}</small>
              ${pendingFor(m) ? badge('Access requested', 'warn') : isHead && m.phone ? html`<button class="btn btn-sm" data-access="${m.id}">${icon('key-round')}Request access</button>` : ''}</div>`)}
            ${isHead ? html`<button class="fam add" data-add>${icon('user-plus')}<b>Add family member</b><small>Spouse, children, relatives…</small></button>` : ''}
          </div>` })}
          ${card({ title: 'Vehicles', icon: 'car', actions: isHead ? html`<button class="btn btn-sm" data-cars>${icon('pencil')}Edit</button>` : '', body: (hh.vehicles || []).length ? html`<div class="table-wrap"><table class="table"><thead><tr><th>Plate</th><th>Make / model</th><th>Colour</th></tr></thead><tbody>${hh.vehicles.map((v) => html`<tr><td><b>${v.plate}</b></td><td>${v.make || '-'}</td><td>${v.color || '-'}</td></tr>`)}</tbody></table></div>` : html`<p class="muted small" id="vehicles">No vehicles registered. Registered cars pass the gate faster.</p>` })}
        </div>
        <div class="stack">
          ${card({ title: `House ${hh.house}`, icon: 'house', body: kv([['Avenue', avenueName(c.avenues, hh.avenue)], ['Ownership', hh.ownership === 'tenant' ? 'Tenant-occupied' : 'Owner-occupied'], ['Account holder', hh.headName], ['Moved in', fmtDate(hh.moveIn)], ['Members with access', String(people.length)]]) })}
          ${card({ title: 'Emergency contacts', icon: 'siren', actions: isHead ? html`<button class="btn btn-sm" data-sos>${icon('pencil')}Edit</button>` : '', body: (hh.emergency || []).length ? html`<div class="stack stack-sm">${hh.emergency.map((e) => html`<div class="list-item"><b>${e.name}</b> <small class="muted">${e.relation || ''}</small><br><a href="tel:${e.phone}">${icon('phone')} ${fmtPhone(e.phone)}</a></div>`)}</div>` : html`<p class="muted small">Add someone the estate can call in an emergency.</p>` })}
        </div>
      </div>`);
  };

  const editMember = (m = null) => formModal({
    title: m ? `Edit ${m.name}` : 'Add family member', values: m || { requestAccess: false }, submitLabel: m ? 'Save' : 'Add',
    fields: m ? memberFields.filter((f) => f.name !== 'requestAccess') : memberFields,
    onSubmit: async (v) => {
      if (v.requestAccess && !v.phone) throw new Error('A phone number is needed for portal access.');
      await api.post('/household/family', { ...v, id: m?.id });
      toast(v.requestAccess ? 'Added. The avenue admin will review their access.' : m ? 'Saved.' : 'Family member added.');
      await reload();
    },
  });
  const reload = async () => { hh = await db.get('households', session.hh); draw(); };

  el.addEventListener('click', async (e) => {
    if (e.target.closest('[data-add]')) editMember();
    const ed = e.target.closest('[data-edit]'); if (ed) editMember((hh.family || []).find((m) => m.id === ed.dataset.edit));
    const del = e.target.closest('[data-del]');
    if (del && await confirmDialog({ title: 'Remove family member?', text: 'They will be removed from your household profile.', confirmLabel: 'Remove', danger: true })) {
      try { await save({ family: (hh.family || []).filter((m) => m.id !== del.dataset.del) }, 'Removed.'); await reload(); } catch (err) { toastError(err); }
    }
    const acc = e.target.closest('[data-access]');
    if (acc) { try { await api.post('/household/access', { memberId: acc.dataset.access }); toast('Request sent to your avenue admin.'); } catch (err) { toastError(err); } }
    if (e.target.closest('[data-cars]')) formModal({
      title: 'Vehicles', values: { vehicles: hh.vehicles || [] },
      fields: [{ name: 'vehicles', type: 'lines', addLabel: 'Add vehicle', startEmpty: true, fields: [{ name: 'plate', label: 'Plate', required: true, width: '1fr' }, { name: 'make', label: 'Make / model', width: '1.4fr' }, { name: 'color', label: 'Colour', width: '1fr' }] }],
      onSubmit: async (v) => { await save({ vehicles: v.vehicles.map((x) => ({ ...x, plate: x.plate.toUpperCase() })) }); await reload(); },
    });
    if (e.target.closest('[data-sos]')) formModal({
      title: 'Emergency contacts', values: { emergency: hh.emergency || [] },
      fields: [{ name: 'emergency', type: 'lines', addLabel: 'Add contact', startEmpty: true, fields: [{ name: 'name', label: 'Name', required: true, width: '1.3fr' }, { name: 'relation', label: 'Relation', width: '1fr' }, { name: 'phone', label: 'Phone', required: true, width: '1.2fr' }] }],
      onSubmit: async (v) => { await save({ emergency: v.emergency }); await reload(); },
    });
  });

  const subs = [
    db.watch('residents', { where: [['household', '==', session.hh], ['active', '==', true]] }, (r) => { people = r; draw(); }, () => {}),
    db.watch('applications', { where: [['household', '==', session.hh]] }, (r) => { apps = r; draw(); }, () => {}),
  ];
  await reload().catch((err) => mount(body, empty({ icon: 'triangle-alert', title: 'Could not load', text: err.message })));
  return () => subs.forEach((o) => o());
}
