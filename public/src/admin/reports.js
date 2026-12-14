// Reports & analytics in the console: the same estate and avenue reports residents see, plus the
// operations scorecard (security incidents, garbage collection, maintenance, complaints, residents).
import { html, mount, $ } from '../core/dom.js';
import { icon, card, bars } from '../components/ui.js';
import { scopeAvenue } from '../core/session.js';
import * as db from '../services/db.js';
import { label, groupBy, millis } from '../core/format.js';
import portalReports from '../portal/reports.js';

export default async function reports(ctx) {
  await portalReports(ctx);
  if (scopeAvenue()) return;
  const box = ctx.el.appendChild(document.createElement('div'));
  box.className = 'mt';
  mount(box, html`<h2 class="form-section" style="margin-top:24px">${icon('activity')} Operations scorecard (last 90 days)</h2><div class="grid grid-3" data-ops><div class="loading"><div class="spinner"></div></div></div>`);
  const since = Date.now() - 90 * 86400000;
  const [inc, waste, wo, comp, res] = await Promise.all(['incidents', 'waste_collections', 'work_orders', 'complaints', 'residents'].map((c) => db.list(c, { limit: 2000 }).catch(() => [])));
  const recent = (l, f = 'createdAt') => l.filter((x) => millis(x[f] || x.createdAt) >= since || (typeof x[f] === 'string' && Date.parse(x[f]) >= since));
  const kv = (o) => Object.entries(o).map(([k, v]) => ({ label: label(k), value: v.length }));
  const okRate = (l) => (l.length ? Math.round((l.filter((x) => x.status === 'collected').length / l.length) * 100) : 0);
  mount($('[data-ops]', box), [
    card({ title: 'Security incidents', icon: 'siren', body: recent(inc, 'when').length ? bars(kv(groupBy(recent(inc, 'when'), (x) => x.type || 'other'))) : html`<p class="muted small">No incidents. 🛡️</p>` }),
    card({ title: 'Garbage collection', icon: 'recycle', body: html`<b style="font-size:2rem">${okRate(recent(waste, 'date'))}%</b><p class="muted small">on-time pickups · ${recent(waste, 'date').length} logged, ${recent(waste, 'date').filter((x) => x.status === 'missed').length} missed</p>` }),
    card({ title: 'Maintenance', icon: 'wrench', body: wo.length ? bars(kv(groupBy(wo, (x) => x.status || 'open'))) : html`<p class="muted small">No work orders yet.</p>` }),
    card({ title: 'Complaints by category', icon: 'message-square', body: recent(comp).length ? bars(kv(groupBy(recent(comp), (x) => x.category))) : html`<p class="muted small">No complaints.</p>` }),
    card({ title: 'Resident statistics', icon: 'users-round', body: html`<b style="font-size:2rem">${res.filter((r) => r.active).length}</b><p class="muted small">residents with portal access</p>${bars(kv(groupBy(res.filter((r) => r.active), (x) => x.relationship)))}` }),
    card({ title: 'Complaint resolution', icon: 'circle-check', body: html`<b style="font-size:2rem">${comp.length ? Math.round((comp.filter((x) => ['resolved', 'closed'].includes(x.status)).length / comp.length) * 100) : 0}%</b><p class="muted small">resolved · ${comp.filter((x) => x.status === 'escalated').length} escalated</p>` }),
  ]);
}
