// Visit records: the permanent register of passes that are over — visited (checked out), no-shows
// (never used before they ran out) and cancelled — with the times and the guard's initials from the
// gate. Read only. Avenue admins see their avenue; the estate team sees every avenue.
import { html, mount, $, debounce } from '../core/dom.js';
import { icon, empty, pageHead, badge } from '../components/ui.js';
import { api } from '../services/api.js';
import { scopeAvenue } from '../core/session.js';
import { content, avenueName } from '../services/content.js';
import { fmtDateTime, addDays, today, downloadCsv } from '../core/format.js';
import { viewPass } from './visitors.js';

const OUTCOME = { visited: ['Visited', 'ok'], noshow: ['No-show', 'warn'], cancelled: ['Cancelled', 'mute'] };
const at = (s) => new Date(`${s}:00+03:00`);

export default async function visitRecords({ el }) {
  const { avenues } = await content();
  const scope = scopeAvenue();
  let rows = []; let q = ''; let av = scope || ''; let oc = ''; let from = addDays(today(), -30); let to = today();
  mount(el, html`${pageHead({ title: 'Visit records', icon: 'book-open', lede: 'Every visit that is over: who came, for which home, when they were let in and out, and by which guard. Nothing here can be changed.', actions: html`<button class="btn" data-csv>${icon('download')}Download CSV</button>` })}
    <section class="card card-flush">
      <div class="toolbar"><label class="search">${icon('search')}<input class="input" placeholder="Code, visitor, host, No. or plate" data-q></label>
        <input class="input" type="date" data-from value="${from}" style="width:auto" aria-label="From"><input class="input" type="date" data-to value="${to}" style="width:auto" aria-label="To">
        ${scope ? '' : html`<select class="select" data-av style="width:auto"><option value="">All avenues</option>${avenues.map((a) => html`<option value="${a.id}">${a.name}</option>`)}</select>`}
        <select class="select" data-oc style="width:auto"><option value="">All outcomes</option><option value="visited">Visited</option><option value="noshow">No-shows</option><option value="cancelled">Cancelled</option></select>
        <span class="grow"></span><span class="small muted" data-count></span></div>
      <div data-list><div class="loading"><div class="spinner"></div></div></div>
    </section>`);
  const shown = () => rows.filter((v) => (!av || v.avenue === av) && (!oc || v.outcome === oc)
    && (!q || `${v.code} ${v.name} ${(v.guests || []).map((g) => `${g.name} ${g.vehicle} ${g.idNo}`).join(' ')} ${v.hostName} ${v.house}`.toLowerCase().includes(q)));
  const inOut = (e, d) => (e?.time ? html`<b>${e.time}</b> <small class="muted">${e.initials}</small>` : d ? fmtDateTime(d) : '-');
  const draw = () => {
    const s = shown(); $('[data-count]', el).textContent = `${s.length} record${s.length === 1 ? '' : 's'}`;
    mount($('[data-list]', el), s.length ? html`<div class="table-wrap"><table class="table"><thead><tr><th>Date</th><th>Code</th><th>Visitors</th><th>Host</th><th>Time in</th><th>Time out</th><th>Outcome</th><th></th></tr></thead><tbody>
      ${s.map((v) => html`<tr><td>${v.arriveAt ? fmtDateTime(at(v.arriveAt)) : v.date}</td><td class="mono">${v.code}</td>
        <td><b>${v.name}</b>${v.vehicle ? html`<br><small class="muted">${icon('car')} ${v.vehicle}</small>` : ''}</td>
        <td>${v.hostName}<br><small class="muted">No. ${v.house} · ${avenueName(avenues, v.avenue)}</small></td>
        <td>${inOut(v.gateIn, v.arrivedAt)}</td><td>${inOut(v.gateOut, v.leftAt)}</td>
        <td>${badge(...OUTCOME[v.outcome])}</td><td class="right"><button class="btn btn-sm" data-view="${v.id}">${icon('id-card')}Pass</button></td></tr>`)}
    </tbody></table></div>` : empty({ icon: 'book-open', title: 'No records', text: 'Finished, no-show and cancelled visits in these dates appear here.' }));
  };
  const load = async () => {
    mount($('[data-list]', el), html`<div class="loading"><div class="spinner"></div></div>`);
    try { rows = (await api.get(`/admin/visitors/records?from=${from}&to=${to}`)).records; draw(); } catch (e) { mount($('[data-list]', el), empty({ icon: 'triangle-alert', title: 'Could not load', text: e.message })); }
  };
  $('[data-q]', el).addEventListener('input', debounce((e) => { q = e.target.value.toLowerCase(); draw(); }, 150));
  $('[data-av]', el)?.addEventListener('change', (e) => { av = e.target.value; draw(); });
  $('[data-oc]', el).addEventListener('change', (e) => { oc = e.target.value; draw(); });
  $('[data-from]', el).addEventListener('change', (e) => { from = e.target.value || from; load(); });
  $('[data-to]', el).addEventListener('change', (e) => { to = e.target.value || to; load(); });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-view]');
    if (b) {
      const r = rows.find((x) => x.id === b.dataset.view);
      const full = await import('../services/db.js').then((db) => db.get('visitors', r.id)).catch(() => null); // with the signature
      viewPass(full ? { ...full, id: r.id } : r, avenueName(avenues, r.avenue), false);
    }
    if (e.target.closest('[data-csv]')) {
      downloadCsv(`VHR-visit-records-${from}-to-${to}.csv`, ['Date', 'Code', 'Visitors', 'Count', 'Host', 'No.', 'Avenue', 'Time in', 'In by', 'Time out', 'Out by', 'Outcome'],
        shown().map((v) => [v.arriveAt || v.date, v.code, (v.guests || []).map((g) => g.name).join('; ') || v.name, v.count || 1, v.hostName, v.house, avenueName(avenues, v.avenue), v.gateIn?.time || '', v.gateIn?.initials || '', v.gateOut?.time || '', v.gateOut?.initials || '', OUTCOME[v.outcome][0]]));
    }
  });
  load();
}
