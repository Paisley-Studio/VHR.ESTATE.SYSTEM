// Access applications: family members, tenants and caretakers asking for their own serial number.
// The avenue admin compares the application with the household (account holder, family list, house)
// and approves (a serial is issued and the applicant is told by SMS and on /apply/status) or declines.
import { html, mount, $ } from '../core/dom.js';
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

export default async function applications({ el }) {
  const { avenues } = await content();
  const scope = scopeAvenue();
  let rows = []; let tab = 'pending';
  mount(el, html`
    ${pageHead({ title: 'Access applications', icon: 'user-check', lede: 'Confirm how each applicant is related to the household before they get a serial number.' })}
    <div data-tabs></div>
    <div data-list class="mt"><div class="loading"><div class="spinner"></div></div></div>`);
  const draw = () => {
    const n = (s) => rows.filter((r) => r.status === s).length;
    mount($('[data-tabs]', el), tabs([['pending', 'Waiting', n('pending')], ['approved', 'Approved', n('approved')], ['declined', 'Declined', n('declined')]], tab));
    const s = rows.filter((r) => r.status === tab);
    mount($('[data-list]', el), s.length ? html`<div class="grid grid-2">${s.map((a) => html`
      <section class="card card-hover" data-open="${a.id}" style="cursor:pointer"><div class="card-body">
        <div class="row between"><b style="font-size:1.05rem">${a.name}</b>${status(a.status)}</div>
        <p class="small muted">${relLabel(a.relationship)} of <b>${a.holderName}</b> · House ${a.house} · ${avenueName(avenues, a.avenue)}</p>
        <p class="small">${icon('phone')} ${fmtPhone(a.phone)} · ${a.source === 'household' ? 'requested by the account holder' : 'applied online'} · ${ago(a.createdAt)}</p>
        ${a.status === 'approved' ? html`<p class="small mt">Serial <b class="mono">${a.serial}</b></p>` : ''}
      </div></section>`)}</div>` : empty({ icon: 'user-check', title: tab === 'pending' ? 'No applications waiting' : 'Nothing here', text: tab === 'pending' ? 'New applications from /apply and from households appear here.' : '' }));
  };

  const review = async (a) => {
    const home = a.household ? await db.get('households', a.household).catch(() => null) : null;
    const candidates = home ? [] : await db.list('households', { where: [['avenue', '==', a.avenue]] }).catch(() => []);
    const matches = candidates.filter((h) => String(h.house).toLowerCase() === String(a.house).toLowerCase());
    const famMatch = home && (home.family || []).find((f) => f.name.toLowerCase().split(' ')[0] === a.name.toLowerCase().split(' ')[0]);
    const m = openModal({
      title: `Review: ${a.name}`, size: 'lg',
      body: html`
        <div class="grid grid-2">
          <div><h4 class="form-section">Applicant</h4>${kv([['Name', a.name], ['Phone', fmtPhone(a.phone)], ['Email', a.email], ['Says they are', relLabel(a.relationship)], ['Account holder named', a.holderName], ['Holder serial given', a.holderSerial || '-'], ['House', `${a.house} · ${avenueName(avenues, a.avenue)}`], ['Sent', fmtDateTime(a.createdAt)], ['Reference', a.ref]])}
            ${a.note ? html`<p class="mt small"><b>Their note:</b> ${a.note}</p>` : ''}</div>
          <div><h4 class="form-section">The household on record</h4>
            ${home ? html`${kv([['Account holder', home.headName], ['Serial', home.headSerial], ['Occupancy', home.ownership], ['Family listed', (home.family || []).map((f) => `${f.name} (${relLabel(f.relationship)})`).join(', ') || 'None']])}
              ${famMatch ? alert(html`<b>${famMatch.name}</b> is on the household's family list as ${relLabel(famMatch.relationship)}.`, 'ok', 'circle-check') : ''}
              ${a.source === 'household' ? alert('The account holder asked for this access from their portal.', 'ok', 'shield-check') : alert('Call the account holder to confirm before approving.', 'warn', 'phone')}`
              : matches.length ? html`<p class="small muted">Choose the matching household:</p><select class="select" data-hh>${matches.map((h) => html`<option value="${h.id}">House ${h.house} · ${h.headName} (${h.headSerial})</option>`)}</select>`
                : alert(`No household found at House ${a.house} on ${avenueName(avenues, a.avenue)}. Register it first, or decline.`, 'bad', 'triangle-alert')}
          </div>
        </div>
        ${a.status === 'pending' ? html`<div class="field mt"><label>Reason (shown to the applicant if declined)</label><input class="input" data-reason maxlength="200"></div>` : a.reason ? html`<p class="mt"><b>Reason:</b> ${a.reason}</p>` : ''}`,
      foot: a.status === 'pending' ? html`<button class="btn btn-danger" data-decline>${icon('circle-x')}Decline</button><span class="spacer"></span><button class="btn" data-close>Later</button><button class="btn btn-primary" data-approve ${home || matches.length ? '' : 'disabled'}>${icon('circle-check')}Approve & issue serial</button>` : html`<button class="btn btn-primary" data-close>Close</button>`,
    });
    m.el.addEventListener('click', async (e) => {
      const ap = e.target.closest('[data-approve]'); const de = e.target.closest('[data-decline]');
      if (!ap && !de) return;
      try {
        if (ap) { const r = await api.post(`/admin/applications/${a.id}/approve`, { household: home?.id || $('[data-hh]', m.el)?.value }); m.close(); serialCard(r); }
        if (de) { await api.post(`/admin/applications/${a.id}/decline`, { reason: $('[data-reason]', m.el).value }); m.close(); toast('Declined. The applicant can see this on /apply/status.'); }
      } catch (err) { toastError(err); }
    });
  };

  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; draw(); return; }
    const o = e.target.closest('[data-open]'); if (o) review(rows.find((r) => r.id === o.dataset.open));
  });
  return db.watch('applications', scope ? { where: [['avenue', '==', scope]] } : { orderBy: ['createdAt', 'desc'], limit: 500 }, (r) => { rows = r.sort((x, y) => (y.createdAt?.seconds || 0) - (x.createdAt?.seconds || 0)); draw(); }, (e) => mount($('[data-list]', el), empty({ icon: 'triangle-alert', title: 'Could not load', text: e.message })));
}
