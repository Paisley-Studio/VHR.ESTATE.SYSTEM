// Residents: everyone with portal access, their serial numbers and status. Add a resident (a new
// household, house number optional, or an existing one), share onboarding links, resend or reissue a serial, deactivate / reactivate access.
import { html, mount, $, $$, debounce, busy } from '../core/dom.js';
import { icon, empty, pageHead, status, badge, alert } from '../components/ui.js';
import { formModal, bindForm } from '../components/form.js';
import { personFields, emergencyField, vehiclesField, block, readBlocks, personBody, OWNERSHIP, MEMBER_RELS } from '../components/resident-fields.js';
import { openOnboardingLinks } from './onboarding-links.js';
import { confirmDialog, openModal } from '../components/modal.js';
import { onboardingSms } from '../config/messages.js';
import { toast, toastError } from '../components/toast.js';
import { scopeAvenue } from '../core/session.js';
import * as db from '../services/db.js';
import { api } from '../services/api.js';
import { content, avenueName } from '../services/content.js';
import { RELATIONSHIPS, relLabel } from '../config/estate.js';
import { phoneRule, fmtPhone, downloadCsv, initials, fmtDate, today } from '../core/format.js';
import { serialCard } from './households.js';
import { positionLabel, POSITIONS, OFFICES } from '../config/offices.js';
import { isAdmin } from '../core/session.js';

export default async function residents({ el, query }) {
  const { avenues } = await content();
  const scope = scopeAvenue();
  // "8th", "3rd" … with the avenue colour, in place of the house number.
  const avShort = (id) => { const a = avenues.find((x) => x.id === id); if (!a) return id || '-'; const n = a.short || a.name.replace(/\s*Avenue$/i, ''); return html`<span class="foot-dot" style="background:${a.color};margin-right:6px"></span><b>${n}</b>`; };
  let rows = []; let q = ''; let pos = ''; let av = scope || ''; let hh = query.hh || ''; let ser = query.serial || '';
  mount(el, html`
    ${pageHead({ title: 'Residents', icon: 'users-round', lede: 'Everyone who can sign in to the resident portal.', actions: html`<button class="btn" data-csv>${icon('download')}CSV</button><button class="btn" data-activate>${icon('send')}Activation messages</button><button class="btn" data-links>${icon('link')}Onboarding links</button><button class="btn btn-primary" data-new>${icon('user-plus')}Add resident</button>` })}
    <section class="card card-flush">
      <div class="toolbar"><label class="search">${icon('search')}<input class="input" placeholder="Name, phone, avenue or serial" data-q></label>
        ${scope ? '' : html`<select class="select" data-av style="width:auto"><option value="">All avenues</option>${avenues.map((a) => html`<option value="${a.id}">${a.name}</option>`)}</select>`}
        <select class="select" data-pos style="width:auto"><option value="">All positions</option><option value="any">Leaders only</option>${Object.entries(POSITIONS).map(([k, p]) => html`<option value="${k}">${p.label}</option>`)}</select>
        <select class="select" data-ser style="width:auto"><option value="">All serials</option><option value="with" ${ser === 'with' ? 'selected' : ''}>With a serial</option><option value="without" ${ser === 'without' ? 'selected' : ''}>Without a serial</option></select>
        ${hh ? html`<button class="btn btn-sm" data-clearhh>${icon('x')}One household</button>` : ''}<span class="grow"></span><span class="small muted" data-count></span></div>
      <div data-list><div class="loading"><div class="spinner"></div></div></div>
    </section>`);
  const shown = () => rows.filter((r) => (!av || r.avenue === av) && (!hh || r.household === hh) && (!ser || (ser === 'with') === Boolean(r.serial)) && (!pos || (pos === 'any' ? (r.positions || []).length : (r.positions || []).includes(pos))) && (!q || `${r.name} ${r.phone} ${r.house} ${r.serial}`.toLowerCase().includes(q)))
    .sort((a, b) => a.avenue.localeCompare(b.avenue) || String(a.house).localeCompare(String(b.house), undefined, { numeric: true }) || Number(b.relationship === 'head') - Number(a.relationship === 'head'));
  const draw = () => {
    const s = shown(); $('[data-count]', el).textContent = `${s.length} residents`;
    mount($('[data-list]', el), s.length ? html`<div class="table-wrap"><table class="table"><thead><tr><th>Resident</th><th>Serial</th><th>Phone</th><th>Avenue</th><th>Relationship</th><th>Position</th><th>Status</th><th class="right">Actions</th></tr></thead><tbody>
      ${s.map((r) => html`<tr><td><span class="row"><span class="avatar" style="border-radius:50%">${r.photo ? html`<img src="${r.photo}" alt="">` : initials(r.name)}</span><b>${r.name}</b></span></td><td class="mono nowrap">${r.serial ? html`<b>${r.serial}</b>` : badge('No serial', 'warn')}${!r.serial && r.serialHistory?.length ? html`<br><small class="muted">was ${r.serialHistory[r.serialHistory.length - 1].serial}</small>` : ''}</td><td class="nowrap mono">${fmtPhone(r.phone)}</td><td class="nowrap">${avShort(r.avenue)}</td><td>${r.relationship === 'head' ? badge('Account holder', 'brand') : relLabel(r.relationship)}</td><td>${(r.positions || []).length ? html`<a class="pos-tag" href="/admin/leaders" style="--office:${OFFICES[POSITIONS[r.positions[0]]?.office]?.tone || '#01406D'}">${icon('crown')}${r.positions.map(positionLabel).join(', ')}</a>` : html`<span class="muted small">${isAdmin() ? html`<button class="link-btn" data-act="lead" data-id="${r.id}">Make leader</button>` : '-'}</span>`}</td><td>${status(r.active ? 'active' : 'inactive')}</td>
        <td class="right nowrap">${r.serial ? html`<button class="btn btn-sm" data-act="sms" data-id="${r.id}" title="Send serial by SMS">${icon('send')}</button><button class="btn btn-sm" data-act="reassign" data-id="${r.id}" title="Reassign: issue a new serial">${icon('rotate-ccw')}</button><button class="btn btn-sm btn-danger" data-act="terminate" data-id="${r.id}" title="Terminate serial (moved out)">${icon('ban')}</button>` : html`<button class="btn btn-sm btn-primary" data-act="issue" data-id="${r.id}" title="Issue a serial">${icon('key-round')}Issue serial</button>`}<button class="btn btn-sm" data-act="edit" data-id="${r.id}" title="Edit">${icon('pencil')}</button><button class="btn btn-sm ${r.active ? 'btn-danger' : ''}" data-act="toggle" data-id="${r.id}" title="${r.active ? 'Deactivate' : 'Reactivate'}">${icon(r.active ? 'user-x' : 'user-check')}</button></td></tr>`)}
    </tbody></table></div>` : empty({ icon: 'users-round', title: rows.length ? 'Nothing matches' : 'No residents yet', text: 'Register households first; account holders appear here automatically.' }));
  };

  // ── Add a resident: a new household (they become its account holder) or an existing one ──
  const add = async () => {
    const homes = (await db.list('households', scope ? { where: [['avenue', '==', scope]] } : { limit: 3000 })).filter((h) => h.status !== 'moved_out')
      .sort((a, b) => a.avenue.localeCompare(b.avenue) || String(a.house || '~').localeCompare(String(b.house || '~'), undefined, { numeric: true }) || String(a.headName).localeCompare(String(b.headName)));
    const AVO = (scope ? avenues.filter((a) => a.id === scope) : avenues).map((a) => [a.id, a.name]);
    let mode = hh || !AVO.length ? 'existing' : 'new';
    const values = { household: hh, avenue: scope || av || AVO[0]?.[0], ownership: 'owner', moveIn: today(), relationship: 'spouse', sendSms: true };
    const blocks = {
      new: [
        { type: 'section', label: 'The home' },
        { name: 'avenue', label: 'Avenue', type: 'select', required: true, span: 4, options: AVO },
        { name: 'house', label: 'House number (optional)', span: 4, maxlength: 12, hint: 'Leave blank if the home has no number.' },
        { name: 'ownership', label: 'Occupied by', type: 'select', span: 4, options: OWNERSHIP },
        { name: 'moveIn', label: 'Moved in', type: 'date', span: 4 },
        { name: 'ownerName', label: 'Owner name (if a tenant lives here)', span: 8 },
        { type: 'section', label: 'Account holder (pays the levies)' },
      ],
      existing: [
        { type: 'section', label: 'The household they join' },
        { name: 'household', label: 'Household', type: 'select', required: true, span: 8, options: homes.map((h) => [h.id, homeOption(h)]) },
        { name: 'relationship', label: 'Relationship to the account holder', type: 'select', required: true, span: 4, options: MEMBER_RELS },
        { type: 'section', label: 'The person' },
      ],
      person: personFields(),
      extras: [{ type: 'section', label: 'Emergency contacts & vehicles' }, emergencyField(), vehiclesField(), { name: 'sendSms', label: 'Send the serial number by SMS', type: 'checkbox' }],
    };
    const m = openModal({ title: 'Add a resident', size: 'lg', body: html`
      <div class="seg mb" data-mode role="group" aria-label="Household"><button type="button" data-m="new" class="${mode === 'new' ? 'active' : ''}">${icon('house')}New household</button><button type="button" data-m="existing" class="${mode === 'existing' ? 'active' : ''}">${icon('users-round')}Join an existing household</button></div>
      <p class="muted small" data-modehint></p>
      <form novalidate>${block('new', blocks.new, values, mode !== 'new')}${block('existing', blocks.existing, values, mode !== 'existing')}${block('person', blocks.person, values)}${block('extras', blocks.extras, values)}<button type="submit" class="hidden"></button></form>`,
    foot: html`<span class="spacer"></span><button class="btn" data-close>Cancel</button><button class="btn btn-primary" data-submit>${icon('key-round')}Add & issue serial</button>` });
    const form = $('form', m.el);
    bindForm(form, Object.values(blocks).flat());
    const setMode = (k) => {
      mode = k;
      $$('[data-m]', m.el).forEach((b) => b.classList.toggle('active', b.dataset.m === k));
      $('[data-block="new"]', form).hidden = k !== 'new'; $('[data-block="existing"]', form).hidden = k !== 'existing';
      $('[data-modehint]', m.el).textContent = k === 'new' ? 'They become the account holder of a new household and pay its levies. The house number is optional.' : 'A spouse, child, relative, tenant or caretaker of a household already on record. Their emergency contacts and cars are added to that household.';
    };
    setMode(mode);
    $('[data-mode]', m.el).addEventListener('click', (e) => { const b = e.target.closest('[data-m]'); if (b) setMode(b.dataset.m); });
    const submit = (e) => {
      e?.preventDefault();
      if (mode === 'existing' && !homes.length) { toast('No households yet: add this person as a new household.', 'warn'); return; }
      const { values: v, valid } = readBlocks(form, blocks);
      if (!valid) return;
      busy($('[data-submit]', m.el), async () => {
        try {
          const r = await api.post(mode === 'new' ? '/admin/households' : '/admin/residents', personBody(v));
          m.close(); serialCard(r);
        } catch (err) { toastError(err); }
      });
    };
    form.addEventListener('submit', submit);
    $('[data-submit]', m.el).addEventListener('click', submit);
  };
  const homeOption = (h) => `${avenueName(avenues, h.avenue)} · ${h.house ? `House ${h.house}` : 'No house number'} · ${h.headName || 'no account holder'}${h.headSerial ? ` (${h.headSerial})` : ''}`;

  // ── Activation messages: the serial number + the link to activate, to everyone or chosen residents ──
  const signedIn = (r) => Boolean(r.activatedAt || r.lastLogin);
  const activate = () => {
    const can = (r) => r.active !== false && r.serial && r.phone;
    const pool = rows.filter(can);
    const left = rows.filter((r) => r.active !== false && !can(r)).length;
    let who = 'new'; let avf = av; let find = ''; const picked = new Set();
    const list = () => pool.filter((r) => (who === 'all' || (who === 'new' ? !signedIn(r) : !r.activationSentAt)) && (!avf || r.avenue === avf) && (!find || `${r.name} ${r.serial} ${r.phone} ${r.house}`.toLowerCase().includes(find)))
      .sort((a, b) => a.avenue.localeCompare(b.avenue) || String(a.house).localeCompare(String(b.house), undefined, { numeric: true }));
    const m = openModal({ title: 'Send activation messages', size: 'lg', body: html`
      <div class="stack">
        <p class="muted small" style="margin:0">Each resident gets their own serial number and the link to activate their account and sign in. Choose everyone in a group, or tick people one by one.</p>
        <div class="act-filters">
          <div class="seg" data-who><button type="button" data-w="new" class="active">Not signed in yet</button><button type="button" data-w="unsent">Never sent</button><button type="button" data-w="all">Everyone</button></div>
          ${scope ? '' : html`<select class="select" data-actav style="width:auto"><option value="">All avenues</option>${avenues.map((a) => html`<option value="${a.id}" ${a.id === avf ? 'selected' : ''}>${a.name}</option>`)}</select>`}
          <label class="search" style="flex:1;min-width:180px">${icon('search')}<input class="input" placeholder="Find a resident" data-actq></label>
        </div>
        <div class="row" style="justify-content:space-between;gap:8px;flex-wrap:wrap"><label class="check"><input type="checkbox" data-all><span data-alltext>Select all</span></label><span class="small muted" data-actcount></span></div>
        <div class="act-list" data-actlist></div>
        ${left ? html`<p class="small muted" style="margin:0">${icon('info')} ${left} active resident${left === 1 ? ' has' : 's have'} no serial number or phone number yet and ${left === 1 ? 'is' : 'are'} left out. Issue a serial first.</p>` : ''}
        <div><span class="label">The message</span><div class="act-preview" data-preview></div></div>
        <div data-progress></div>
      </div>`, foot: html`<button class="btn" data-close>Close</button><button class="btn btn-primary" data-send disabled>${icon('send')}Send</button>` });
    const draw2 = () => {
      const l = list();
      mount($('[data-actlist]', m.el), l.length ? l.map((r) => html`<label class="act-row"><input type="checkbox" value="${r.id}" ${picked.has(r.id) ? 'checked' : ''}><span><b>${r.name}</b><small>${avenueName(avenues, r.avenue)} · <span class="mono">${r.serial}</span> · <span class="nowrap">${fmtPhone(r.phone)}</span></small></span>
        ${signedIn(r) ? badge('Signed in', 'ok') : r.activationSentAt ? badge(`Sent ${fmtDate(r.activationSentAt)}`, 'info') : badge('Not sent', 'warn')}</label>`)
        : html`<p class="muted small" style="padding:14px;margin:0">${who === 'new' ? 'Everyone here has already signed in.' : 'Nobody matches.'}</p>`);
      const visible = l.map((r) => r.id);
      $('[data-all]', m.el).checked = Boolean(visible.length && visible.every((id) => picked.has(id)));
      $('[data-alltext]', m.el).textContent = `Select all ${visible.length} shown`;
      $('[data-actcount]', m.el).textContent = `${picked.size} selected`;
      const n = picked.size; const send = $('[data-send]', m.el);
      send.disabled = !n; mount(send, html`${icon('send')}${n ? `Send to ${n} resident${n === 1 ? '' : 's'}` : 'Send'}`);
      const first = pool.find((r) => picked.has(r.id)) || l[0] || pool[0];
      mount($('[data-preview]', m.el), first ? onboardingSms(location.origin, first.name, first.serial) : 'Choose a resident to see their message.');
    };
    $('[data-who]', m.el).addEventListener('click', (e) => { const b = e.target.closest('[data-w]'); if (!b) return; who = b.dataset.w; $$('[data-w]', m.el).forEach((x) => x.classList.toggle('active', x === b)); draw2(); });
    $('[data-actav]', m.el)?.addEventListener('change', (e) => { avf = e.target.value; draw2(); });
    $('[data-actq]', m.el).addEventListener('input', debounce((e) => { find = e.target.value.trim().toLowerCase(); draw2(); }, 150));
    $('[data-all]', m.el).addEventListener('change', (e) => { list().forEach((r) => (e.target.checked ? picked.add(r.id) : picked.delete(r.id))); draw2(); });
    $('[data-actlist]', m.el).addEventListener('change', (e) => { const c = e.target.closest('input'); if (!c) return; if (c.checked) picked.add(c.value); else picked.delete(c.value); draw2(); });
    $('[data-send]', m.el).addEventListener('click', async (e) => {
      const ids = [...picked]; if (!ids.length) return;
      if (ids.length > 5 && !(await confirmDialog({ title: `Send the activation message to ${ids.length} residents?`, text: 'Each one gets a text message with their own serial number. This uses SMS credit.', confirmLabel: `Send ${ids.length} messages` }))) return;
      const btn = e.target.closest('button'); btn.disabled = true; $$('input, select, .seg button', m.el).forEach((x) => { x.disabled = true; });
      const prog = $('[data-progress]', m.el);
      let sent = 0; let done = 0; const problems = [];
      const show = () => mount(prog, html`<div class="stack" style="gap:6px"><div class="act-progress"><i style="width:${Math.round((done / ids.length) * 100)}%"></i></div><span class="small muted">${done < ids.length ? `Sending… ${done} of ${ids.length}.` : 'Finished.'} ${sent} sent${problems.length ? `, ${problems.length} not sent` : ''}.</span></div>`);
      show();
      for (let i = 0; i < ids.length; i += 10) {
        const chunk = ids.slice(i, i + 10);
        try { const res = await api.post('/admin/residents/activation', { ids: chunk }); sent += res.sent; problems.push(...res.skipped); } catch (err) { problems.push(...chunk.map((id) => ({ id, name: rows.find((r) => r.id === id)?.name || id, reason: err.message }))); }
        done += chunk.length; show();
      }
      mount(prog, alert(html`<b>${sent} activation message${sent === 1 ? '' : 's'} sent.</b>${problems.length ? ` Not sent: ${problems.slice(0, 8).map((p) => `${p.name || 'unknown'} (${p.reason})`).join(', ')}${problems.length > 8 ? ` and ${problems.length - 8} more` : ''}.` : ' Residents can now activate their accounts.'}`, problems.length ? 'warn' : 'ok', problems.length ? 'triangle-alert' : 'circle-check'));
      toast(`${sent} activation message${sent === 1 ? '' : 's'} sent.`, sent ? 'ok' : 'warn');
      picked.clear(); mount(btn, html`${icon('check')}Done`);
    });
    draw2();
  };

  el.addEventListener('click', async (e) => {
    if (e.target.closest('[data-activate]')) { activate(); return; }
    if (e.target.closest('[data-links]')) { openOnboardingLinks({ avenues, scope }); return; }
    if (e.target.closest('[data-new]')) { add(); return; }
    if (e.target.closest('[data-clearhh]')) { hh = ''; e.target.closest('[data-clearhh]').remove(); draw(); return; }
    if (e.target.closest('[data-csv]')) { downloadCsv('VHR-residents.csv', ['Name', 'Serial', 'Phone', 'Avenue', 'House', 'Relationship', 'Active'], shown().map((r) => [r.name, r.serial, r.phone, avenueName(avenues, r.avenue), r.house, relLabel(r.relationship), r.active ? 'yes' : 'no'])); return; }
    const b = e.target.closest('[data-act]'); if (!b) return;
    const r = rows.find((x) => x.id === b.dataset.id);
    try {
      if (b.dataset.act === 'lead') { const { navigate } = await import('../core/router.js'); navigate(`/admin/leaders?rid=${r.id}`); return; }
      if (b.dataset.act === 'sms') { const res = await api.post(`/admin/residents/${r.id}/sms`, {}); toast(res.sent ? `Serial sent to ${fmtPhone(r.phone)}.` : 'SMS is not configured; it is in the outbox.', res.sent ? 'ok' : 'info'); }
      if (b.dataset.act === 'issue' || b.dataset.act === 'reassign') {
        const issue = b.dataset.act === 'issue';
        formModal({
          title: `${issue ? 'Issue a serial to' : 'Reassign the serial of'} ${r.name}`, submitLabel: issue ? 'Issue serial' : 'Reassign serial', values: { phone: r.phone ? fmtPhone(r.phone) : '', sendSms: true },
          intro: html`<p class="muted small">${issue ? 'A new serial number is made from the phone number and sent to it by SMS.' : html`The current serial <b class="mono">${r.serial}</b> stops working at once and they are signed out. The new one is sent by SMS.`}</p>`,
          fields: [{ name: 'phone', label: 'Phone number', type: 'tel', required: true, validate: phoneRule }, { name: 'sendSms', label: 'Send the serial by SMS', type: 'checkbox' }],
          onSubmit: async (v) => { const res = await api.post(`/admin/residents/${r.id}/serial`, { action: issue ? 'issue' : 'reassign', ...v }); serialCard(res); },
        });
        return;
      }
      if (b.dataset.act === 'terminate') {
        formModal({
          title: `Terminate ${r.serial}?`, submitLabel: 'Terminate serial',
          intro: html`<p class="muted small">${r.name} is signed out and the serial number stops working. Their records and payments stay. You can issue a new serial later.</p>`,
          fields: [{ name: 'reason', label: 'Reason', type: 'select', options: [['moved out', 'Moved out'], ['sold the house', 'Sold the house'], ['tenant left', 'Tenant left'], ['lost phone', 'Lost phone / security'], ['other', 'Other']] }],
          onSubmit: async (v) => { await api.post(`/admin/residents/${r.id}/serial`, { action: 'terminate', ...v }); toast('Serial terminated.'); },
        });
        return;
      }
      if (b.dataset.act === 'toggle') {
        if (r.active && !(await confirmDialog({ title: `Deactivate ${r.name}?`, text: 'They will be signed out and cannot sign in until reactivated.', confirmLabel: 'Deactivate', danger: true }))) return;
        await api.patch(`/admin/residents/${r.id}`, { active: !r.active }); toast(r.active ? 'Deactivated.' : 'Reactivated.');
      }
      if (b.dataset.act === 'edit') formModal({
        title: `Edit ${r.name}`, values: { ...r, altPhonesText: (r.altPhones || []).map(fmtPhone).join(', '), reissue: false },
        intro: html`<p class="muted small">Current serial <b class="mono">${r.serial}</b>. Changing the name or phone keeps it unless you tick "Issue a new serial".</p>`,
        fields: [{ name: 'name', label: 'Full name', required: true, span: 6 }, { name: 'phone', label: 'Phone', type: 'tel', required: true, span: 6, validate: phoneRule }, { name: 'email', label: 'Email', type: 'email', span: 6 }, { name: 'altPhonesText', label: 'Other phone numbers', span: 6, placeholder: '07XX XXX XXX, 01XX XXX XXX', hint: 'Activation by SMS works from any of these too.' }, r.relationship === 'head' ? null : { name: 'relationship', label: 'Relationship', type: 'select', span: 6, options: RELATIONSHIPS.filter(([k]) => k !== 'head') }, { name: 'reissue', label: 'Issue a new serial number from the new details', type: 'checkbox' }],
        onSubmit: async (v) => { const { altPhonesText, ...rest } = v; const res = await api.patch(`/admin/residents/${r.id}`, { ...rest, altPhones: String(altPhonesText || '').split(/[,;/]/).map((x) => x.trim()).filter(Boolean) }); if (res.serial && res.serial !== r.serial) serialCard(res); else toast('Saved.'); },
      });
    } catch (err) { toastError(err); }
  });
  $('[data-q]', el).addEventListener('input', debounce((e) => { q = e.target.value.toLowerCase(); draw(); }, 150));
  $('[data-av]', el)?.addEventListener('change', (e) => { av = e.target.value; draw(); });
  $('[data-ser]', el).addEventListener('change', (e) => { ser = e.target.value; draw(); });
  $('[data-pos]', el).addEventListener('change', (e) => { pos = e.target.value; draw(); });
  return db.watch('residents', scope ? { where: [['avenue', '==', scope]] } : { limit: 5000 }, (r) => { rows = r; draw(); }, (e) => mount($('[data-list]', el), empty({ icon: 'triangle-alert', title: 'Could not load', text: e.message })));
}
