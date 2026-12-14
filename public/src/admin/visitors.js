// Visitor passes in the console: every pass residents create (group, arrival and leaving times, the
// host's signature) with the pass itself to view, print or download. Avenue admins see their avenue
// only; the estate team sees all and checks visitors in and out at the gate.
import { html, mount, $, debounce } from '../core/dom.js';
import { icon, empty, pageHead, status, badge } from '../components/ui.js';
import { openModal } from '../components/modal.js';
import { toastError } from '../components/toast.js';
import { api } from '../services/api.js';
import { scopeAvenue, isAvenueAdmin } from '../core/session.js';
import * as db from '../services/db.js';
import { content, avenueName } from '../services/content.js';
import { fmtDateTime, fmtPhone, today } from '../core/format.js';
import { drawPass } from '../components/visitor-pass.js';
import { exportPages } from '../components/doc-export.js';

const at = (s) => new Date(`${s}:00+03:00`);
const when = (v) => (v.arriveAt ? html`${fmtDateTime(at(v.arriveAt))}<br><small class="muted">until ${fmtDateTime(at(v.leaveAt))}</small>` : v.date);
const PURPOSE = { guest: 'Family / friends', delivery: 'Delivery', service: 'Service / repair', domestic: 'Domestic help', event: 'Event / party', other: 'Other' };

export async function viewPass(v, avenue, canGate) {
  const guests = v.guests?.length ? v.guests : [{ name: v.name, phone: v.phone, vehicle: v.vehicle }];
  const m = openModal({ title: `Visitor pass ${v.code}`, size: 'lg', body: html`<div class="vp">
    <div class="vp-preview" data-preview><div class="loading"><div class="spinner"></div></div></div>
    <div class="vp-side">
      <div class="vp-code"><small>Gate code</small><b>${v.code}</b><span>${guests.length} visitor${guests.length > 1 ? 's' : ''} · ${status(v.status)}</span></div>
      <dl class="kv"><dt>Host</dt><dd>${v.hostName}${v.hostPhone ? html`<br><small class="muted">${fmtPhone(v.hostPhone)}</small>` : ''}</dd><dt>No.</dt><dd>${v.house} · ${avenue}</dd><dt>Arrives</dt><dd>${v.arriveAt ? fmtDateTime(at(v.arriveAt)) : v.date}</dd><dt>Leaves by</dt><dd>${v.leaveAt ? fmtDateTime(at(v.leaveAt)) : '-'}</dd><dt>Purpose</dt><dd>${PURPOSE[v.purpose] || v.purpose || '-'}</dd>${v.note ? html`<dt>Note</dt><dd>${v.note}</dd>` : ''}<dt>Signed</dt><dd>${v.signature ? `By ${v.signedBy || v.hostName}${v.signedAt ? `, ${fmtDateTime(v.signedAt)}` : ''}` : 'Not signed yet'}</dd>${v.arrivedAt ? html`<dt>Time in</dt><dd>${v.gateIn?.time || fmtDateTime(v.arrivedAt)}${v.gateIn?.initials ? html` · guard <b>${v.gateIn.initials}</b>` : ''}</dd>` : ''}${v.leftAt ? html`<dt>Time out</dt><dd>${v.gateOut?.time || fmtDateTime(v.leftAt)}${v.gateOut?.initials ? html` · guard <b>${v.gateOut.initials}</b>` : ''}</dd>` : ''}</dl>
      <div class="vp-actions"><button class="btn btn-primary" data-x="pdf">${icon('file-down')}Download PDF</button><button class="btn" data-x="png">${icon('image')}Download image</button><button class="btn" data-x="print">${icon('printer')}Print</button>
        ${canGate && v.status === 'expected' ? html`<button class="btn" data-gate="in">${icon('log-in')}Check in</button>` : ''}${canGate && v.status === 'arrived' ? html`<button class="btn" data-gate="out">${icon('log-out')}Check out</button>` : ''}</div>
    </div></div>` });
  const pages = await drawPass(v, { avenue, signature: v.signature || '', signedBy: v.signedBy, signedAt: v.signedAt?.toDate?.() || v.signedAt || null });
  mount($('[data-preview]', m.el), html`${pages.map((c, i) => html`<img src="${c.toDataURL('image/jpeg', 0.85)}" alt="Pass page ${i + 1}">`)}`);
  m.el.addEventListener('click', async (e) => {
    const x = e.target.closest('[data-x]'); if (x) exportPages(x.dataset.x, pages, `VHR-visitor-pass-${v.code}`);
    const g = e.target.closest('[data-gate]');
    // Check in / out goes through the gate panel (time + initials), the same as the gate app.
    if (g) { m.close(); const { gatePass } = await import('../gate/app.js'); gatePass(v); }
  });
}

export default async function visitors({ el, query }) {
  const { avenues } = await content();
  const scope = scopeAvenue(); const canGate = !isAvenueAdmin();
  let rows = []; let q = ''; let av = scope || ''; let st = 'upcoming';
  mount(el, html`
    ${pageHead({ actions: canGate ? html`<a class="btn" href="/gate">${icon('qr-code')}Gate app</a>` : '', title: 'Visitor passes', icon: 'id-card', lede: scope ? `Passes residents of ${avenueName(avenues, scope)} have created for their visitors.` : 'Every pass residents create: who is coming, when they arrive and leave, and the host’s signature.' })}
    <section class="card card-flush">
      <div class="toolbar"><label class="search">${icon('search')}<input class="input" placeholder="Code, visitor, host, No. or plate" data-q></label>
        ${scope ? '' : html`<select class="select" data-av style="width:auto"><option value="">All avenues</option>${avenues.map((a) => html`<option value="${a.id}">${a.name}</option>`)}</select>`}
        <select class="select" data-st style="width:auto"><option value="upcoming">Today & upcoming</option><option value="arrived">In the estate now</option><option value="">All passes</option><option value="cancelled">Cancelled</option></select>
        <span class="grow"></span><span class="small muted" data-count></span></div>
      <div data-list><div class="loading"><div class="spinner"></div></div></div>
    </section>`);
  const shown = () => rows.filter((v) => (!av || v.avenue === av)
    && (!st || (st === 'upcoming' ? v.status === 'expected' && (v.until || v.date) >= today() : v.status === st))
    && (!q || `${v.code} ${v.name} ${(v.guests || []).map((g) => `${g.name} ${g.vehicle}`).join(' ')} ${v.hostName} ${v.house} ${v.vehicle}`.toLowerCase().includes(q)))
    .sort((a, b) => String(st === 'upcoming' ? a.arriveAt || a.date : b.arriveAt || b.date).localeCompare(String(st === 'upcoming' ? b.arriveAt || b.date : a.arriveAt || a.date)));
  const draw = () => {
    const s = shown(); $('[data-count]', el).textContent = `${s.length} pass${s.length === 1 ? '' : 'es'}`;
    mount($('[data-list]', el), s.length ? html`<div class="table-wrap"><table class="table"><thead><tr><th>Code</th><th>Visitors</th><th>Host</th><th>When</th><th>Status</th><th></th></tr></thead><tbody>
      ${s.map((v) => html`<tr><td class="mono"><b>${v.code}</b></td><td><b>${v.name}</b>${v.count > 1 ? html`<br><small class="muted">${v.count} visitors</small>` : ''}${v.vehicle ? html`<br><small class="muted">${icon('car')} ${v.vehicle}</small>` : ''}</td>
        <td>${v.hostName}<br><small class="muted">No. ${v.house} · ${avenueName(avenues, v.avenue)}</small></td><td>${when(v)}</td>
        <td>${status(v.status)}${v.signature ? html`<br>${badge('Signed', 'ok')}` : ''}</td><td class="right"><button class="btn btn-sm" data-view="${v.id}">${icon('id-card')}View pass</button></td></tr>`)}
    </tbody></table></div>` : empty({ icon: 'id-card', title: rows.length ? 'Nothing matches' : 'No visitor passes yet', text: 'Passes appear here as residents create them.' }));
  };
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-view]'); if (b) { const v = rows.find((x) => x.id === b.dataset.view); viewPass(v, avenueName(avenues, v.avenue), canGate); } });
  $('[data-q]', el).addEventListener('input', debounce((e) => { q = e.target.value.toLowerCase(); draw(); }, 150));
  $('[data-av]', el)?.addEventListener('change', (e) => { av = e.target.value; draw(); });
  $('[data-st]', el).addEventListener('change', (e) => { st = e.target.value; draw(); });
  if (query.qr && canGate) {
    history.replaceState({}, '', '/admin/visitors');
    import('../gate/app.js').then(({ gatePass }) => api.get(`/gate/visitors/qr/${encodeURIComponent(query.qr)}`).then((v) => gatePass(v, avenues))).catch(toastError);
  }
  return db.watch('visitors', scope ? { where: [['avenue', '==', scope]], limit: 500 } : { orderBy: ['date', 'desc'], limit: 500 }, (r) => { rows = r; draw(); }, (e) => mount($('[data-list]', el), empty({ icon: 'triangle-alert', title: 'Could not load', text: e.message })));
}
