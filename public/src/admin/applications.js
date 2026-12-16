// Access applications: family members, tenants and caretakers asking for their own serial number.
// The avenue admin compares the application with the household (account holder, family list, house)
// and approves (a serial is issued and the applicant is told by SMS and on /apply/status) or declines.
import { html, mount, $, $$, busy } from '../core/dom.js';
import { icon, empty, pageHead, status, tabs, kv, alert } from '../components/ui.js';
import { openModal } from '../components/modal.js';
import { toast, toastError } from '../components/toast.js';
import { scopeAvenue } from '../core/session.js';
import * as db from '../services/db.js';
import { api } from '../services/api.js';
import { content, avenueName } from '../services/content.js';
import { relLabel } from '../config/estate.js';
import { fmtDateTime, ago, fmtPhone } from '../core/format.js';
import { serialCard } from './households.js';
import { MEMBER_RELS } from '../components/resident-fields.js';
import { openOnboardingLinks } from './onboarding-links.js';

export default async function applications({ el }) {
  const { avenues } = await content();
  const scope = scopeAvenue();
  let rows = []; let tab = 'pending';
  const placeText = (a) => `${a.house ? `House ${a.house}` : 'No house number'} · ${avenueName(avenues, a.avenue)}`;
  mount(el, html`
    ${pageHead({ title: 'Access applications', icon: 'user-check', lede: 'Onboarding forms and access requests. Confirm each one before they get a serial number.', actions: html`<button class="btn" data-links>${icon('link')}Onboarding links</button>` })}
    <div data-tabs></div>
    <div data-list class="mt"><div class="loading"><div class="spinner"></div></div></div>`);
  const draw = () => {
    const n = (s) => rows.filter((r) => r.status === s).length;
    mount($('[data-tabs]', el), tabs([['pending', 'Waiting', n('pending')], ['approved', 'Approved', n('approved')], ['declined', 'Declined', n('declined')]], tab));
    const s = rows.filter((r) => r.status === tab);
    mount($('[data-list]', el), s.length ? html`<div class="grid grid-2">${s.map((a) => html`
      <section class="card card-hover" data-open="${a.id}" style="cursor:pointer"><div class="card-body">
        <div class="row between"><b style="font-size:1.05rem">${a.name}</b>${status(a.status)}</div>
        <p class="small muted">${a.joining === 'new' ? html`<b>New household</b>` : html`${relLabel(a.relationship)} of <b>${a.holderName}</b>`} · ${placeText(a)}</p>
        <p class="small">${icon('phone')} ${fmtPhone(a.phone)} · ${a.source === 'household' ? 'requested by the account holder' : a.source === 'onboarding' ? 'onboarding link' : 'applied online'} · ${ago(a.createdAt)}</p>
        ${a.status === 'approved' ? html`<p class="small mt">Serial <b class="mono">${a.serial}</b></p>` : ''}
      </div></section>`)}</div>` : empty({ icon: 'user-check', title: tab === 'pending' ? 'No applications waiting' : 'Nothing here', text: tab === 'pending' ? 'Forms from onboarding links, /apply and households appear here.' : '' }));
  };

  const homeText = (h) => `${h.house ? `House ${h.house}` : 'No house number'} · ${h.headName}${h.headSerial ? ` (${h.headSerial})` : ''}`;
  const review = async (a) => {
    const home = a.household ? await db.get('households', a.household).catch(() => null) : null;
    const onAvenue = (await db.list('households', { where: [['avenue', '==', a.avenue]] }).catch(() => [])).filter((h) => h.status !== 'moved_out');
    const sameHouse = (h) => a.house && String(h.house).toLowerCase() === String(a.house).toLowerCase();
    const choices = [...(home ? [home] : []), ...onAvenue.filter((h) => h.id !== home?.id).sort((x, y) => Number(sameHouse(y)) - Number(sameHouse(x)) || String(x.house || '~').localeCompare(String(y.house || '~'), undefined, { numeric: true }))];
    const taken = onAvenue.find(sameHouse);
    const famMatch = home && (home.family || []).find((f) => f.name.toLowerCase().split(' ')[0] === a.name.toLowerCase().split(' ')[0]);
    // Onboarding forms that asked for a new household start on "New household"; others join the matched home.
    let mode = a.joining === 'new' && !taken ? 'new' : choices.length ? 'existing' : 'new';
    const pending = a.status === 'pending';
    const m = openModal({
      title: `Review: ${a.name}`, size: 'lg',
      body: html`
        <div class="grid grid-2">
          <div><h4 class="form-section">Applicant</h4>${kv([['Name', a.name], ['Phone', fmtPhone(a.phone)], ['Other phone', (a.altPhones || []).map(fmtPhone).join(', ')], ['Email', a.email], ['ID / passport', a.idNo], ['Asks for', a.joining === 'new' ? 'A new household (account holder)' : `${relLabel(a.relationship)} of ${a.holderName || '-'}`], a.joining === 'new' ? ['Occupies as', a.ownership === 'tenant' ? `Tenant${a.ownerName ? ` (owner: ${a.ownerName})` : ''}` : 'Owner'] : ['Holder serial given', a.holderSerial || '-'], ['Home', placeText(a)], ['Sent', fmtDateTime(a.createdAt)], ['Reference', a.ref]])}
            ${(a.emergency || []).length ? html`<p class="small mt"><b>Emergency:</b> ${a.emergency.map((x) => `${x.name}${x.relation ? ` (${x.relation})` : ''} ${fmtPhone(x.phone)}`).join(' · ')}</p>` : ''}
            ${(a.vehicles || []).length ? html`<p class="small"><b>Cars:</b> ${a.vehicles.map((x) => [x.plate, x.make, x.color].filter(Boolean).join(' ')).join(' · ')}</p>` : ''}
            ${a.note ? html`<p class="mt small"><b>Their note:</b> ${a.note}</p>` : ''}</div>
          <div><h4 class="form-section">The household on record</h4>
            ${home ? html`${kv([['Account holder', home.headName], ['Serial', home.headSerial], ['Occupancy', home.ownership], ['Family listed', (home.family || []).map((f) => `${f.name} (${relLabel(f.relationship)})`).join(', ') || 'None']])}
              ${famMatch ? alert(html`<b>${famMatch.name}</b> is on the household's family list as ${relLabel(famMatch.relationship)}.`, 'ok', 'circle-check') : ''}
              ${a.source === 'household' ? alert('The account holder asked for this access from their portal.', 'ok', 'shield-check') : alert('Call the account holder to confirm before approving.', 'warn', 'phone')}`
              : taken ? alert(html`House ${a.house} on ${avenueName(avenues, a.avenue)} is already registered to <b>${taken.headName}</b>. Add the applicant to it, or check the house number.`, 'warn', 'triangle-alert')
                : a.joining === 'new' ? alert('A new household: the applicant becomes its account holder and gets the levy bills.', 'info', 'house') : alert('No household matched. Choose one below, or register them as a new household.', 'warn', 'triangle-alert')}
          </div>
        </div>
        ${pending ? html`<h4 class="form-section">Approve as</h4>
          <div class="seg mb" data-mode role="group"><button type="button" data-m="new">${icon('house')}New household</button><button type="button" data-m="existing" ${choices.length ? '' : 'disabled'}>${icon('users-round')}Member of an existing household</button></div>
          <div class="form-grid" data-for="new"><div class="field span-6"><label>House number (optional)</label><input class="input" data-house maxlength="12" value="${a.house || ''}"><span class="hint">Leave blank if the home has no number.</span></div></div>
          <div class="form-grid" data-for="existing"><div class="field span-8"><label>Household</label><select class="select" data-hh>${choices.map((h) => html`<option value="${h.id}">${homeText(h)}</option>`)}</select></div>
            <div class="field span-4"><label>Relationship</label><select class="select" data-rel>${MEMBER_RELS.map(([k, t]) => html`<option value="${k}" ${k === (a.relationship === 'head' ? 'relative' : a.relationship) ? 'selected' : ''}>${t}</option>`)}</select></div></div>
          <div class="field mt"><label>Reason (shown to the applicant if declined)</label><input class="input" data-reason maxlength="200"></div>` : a.reason ? html`<p class="mt"><b>Reason:</b> ${a.reason}</p>` : ''}`,
      foot: pending ? html`<button class="btn btn-danger" data-decline>${icon('circle-x')}Decline</button><span class="spacer"></span><button class="btn" data-close>Later</button><button class="btn btn-primary" data-approve>${icon('circle-check')}Approve & issue serial</button>` : html`<button class="btn btn-primary" data-close>Close</button>`,
    });
    const setMode = (k) => {
      mode = k;
      $$('[data-m]', m.el).forEach((b) => b.classList.toggle('active', b.dataset.m === k));
      $$('[data-for]', m.el).forEach((x) => { x.hidden = x.dataset.for !== k; });
    };
    if (pending) { setMode(mode); $('[data-mode]', m.el).addEventListener('click', (e) => { const b = e.target.closest('[data-m]'); if (b && !b.disabled) setMode(b.dataset.m); }); }
    m.el.addEventListener('click', async (e) => {
      const ap = e.target.closest('[data-approve]'); const de = e.target.closest('[data-decline]');
      if (!ap && !de) return;
      if (ap) {
        const body = mode === 'new' ? { mode: 'new', house: $('[data-house]', m.el).value.trim() } : { mode: 'existing', household: $('[data-hh]', m.el).value, relationship: $('[data-rel]', m.el).value };
        busy(ap, async () => { try { const r = await api.post(`/admin/applications/${a.id}/approve`, body); m.close(); serialCard(r); } catch (err) { toastError(err); } }, 'Approving');
        return;
      }
      try { await api.post(`/admin/applications/${a.id}/decline`, { reason: $('[data-reason]', m.el).value }); m.close(); toast('Declined. The applicant can see this on /apply/status.'); } catch (err) { toastError(err); }
    });
  };

  el.addEventListener('click', (e) => {
    if (e.target.closest('[data-links]')) { openOnboardingLinks({ avenues, scope }); return; }
    const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; draw(); return; }
    const o = e.target.closest('[data-open]'); if (o) review(rows.find((r) => r.id === o.dataset.open));
  });
  return db.watch('applications', scope ? { where: [['avenue', '==', scope]] } : { orderBy: ['createdAt', 'desc'], limit: 500 }, (r) => { rows = r.sort((x, y) => (y.createdAt?.seconds || 0) - (x.createdAt?.seconds || 0)); draw(); }, (e) => mount($('[data-list]', el), empty({ icon: 'triangle-alert', title: 'Could not load', text: e.message })));
}
