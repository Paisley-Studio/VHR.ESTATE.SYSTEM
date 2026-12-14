// Console dashboard: the estate (or, for an avenue admin, the avenue) at a glance, and what needs doing.
import { html, mount, $ } from '../core/dom.js';
import { icon, card, empty, status, stat, bars } from '../components/ui.js';
import { session, isAvenueAdmin, scopeAvenue } from '../core/session.js';
import * as db from '../services/db.js';
import { api } from '../services/api.js';
import { content, avenueName } from '../services/content.js';
import { money, ago, number } from '../core/format.js';
import { trend } from '../portal/reports.js';

export default async function dashboard({ el }) {
  const c = await content();
  const scope = scopeAvenue();
  const where = scope ? [['avenue', '==', scope]] : [];
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', hour: 'numeric', hourCycle: 'h23' }).format(new Date()));
  mount(el, html`
    <div class="welcome">
      <div><h2>${h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'}, ${session.name.split(' ')[0]}</h2>
        <p>${scope ? `${avenueName(c.avenues, scope)} · avenue console` : 'Vigilance Homes Residency · estate console'}</p></div>
      <div class="row row-wrap">
        ${scope ? '' : html`<a class="btn btn-lg" href="/admin/billing">${icon('receipt')}Bill this month</a>`}
        <a class="btn btn-lg" href="/admin/households">${icon('house')}Register household</a>
        <a class="btn btn-lg" href="/admin/announcements">${icon('megaphone')}Post a notice</a>
      </div>
    </div>
    <div class="stats" data-kpis>${Array.from({ length: 5 }, () => html`<div class="stat"><div class="sk h"></div><div class="sk w60"></div></div>`)}</div>
    <div class="grid grid-side">
      <div class="stack">
        ${card({ title: 'Needs your attention', icon: 'bell', body: html`<div data-todo><div class="loading"><div class="spinner"></div></div></div>` })}
        ${card({ title: scope ? 'Avenue collections, last 6 months' : 'Estate collections, last 6 months', icon: 'chart-column', body: html`<div data-trend><div class="loading"><div class="spinner"></div></div></div>` })}
        ${scope ? '' : card({ title: 'Avenues by collection rate · this month', icon: 'trophy', body: html`<div data-league></div>` })}
      </div>
      <div class="stack">
        ${card({ title: 'Latest payments', icon: 'hand-coins', flush: true, actions: html`<a class="btn btn-sm" href="/admin/payments">All</a>`, body: html`<div data-pays></div>` })}
        ${card({ title: 'Latest complaints', icon: 'message-square', flush: true, actions: html`<a class="btn btn-sm" href="/admin/complaints">All</a>`, body: html`<div data-issues></div>` })}
      </div>
    </div>`);

  const period = new Date().toISOString().slice(0, 7);
  const rep = scope ? api.get(`/reports/avenue/${scope}?period=${period}`) : api.get(`/reports/estate?period=${period}`);
  rep.then((r) => {
    mount($('[data-trend]', el), trend(r.months));
    if (!scope) mount($('[data-league]', el), bars(r.avenues.map((a) => ({ label: a.name, value: a.rate })), (v) => `${v}%`));
    Promise.all([db.count('households', where), db.count('residents', [...where, ['active', '==', true]])]).then(([hh, res]) => mount($('[data-kpis]', el), html`
      ${stat({ label: 'Collected · this month', value: money(r.totals.collected), icon: 'hand-coins', hint: `of ${money(r.totals.billed)} billed`, href: '/admin/payments' })}
      ${stat({ label: 'Collection rate', value: `${r.totals.rate}%`, icon: 'percent', tone: r.totals.rate >= 80 ? 'ok' : 'warn', hint: 'of this month’s bills' })}
      ${stat({ label: 'Outstanding', value: money(r.totals.billed - r.totals.collected), icon: 'clock-alert', tone: r.totals.billed > r.totals.collected ? 'warn' : '', hint: `${r.totals.unpaid ?? '-'} households not fully paid`, href: '/admin/arrears' })}
      ${stat({ label: 'Households', value: number(hh), icon: 'house', hint: `${number(res)} residents with access`, href: '/admin/households' })}
      ${stat({ label: `${scope ? 'Avenue' : 'Estate'} account`, value: money(r.balance), icon: 'wallet', hint: 'levies in − spending out' })}`)).catch(() => {});
  }).catch((e) => { mount($('[data-trend]', el), empty({ icon: 'triangle-alert', title: 'Reports unavailable', text: e.message })); mount($('[data-kpis]', el), ''); });

  Promise.all([
    db.count('applications', [...where, ['status', '==', 'pending']]).catch(() => 0),
    db.list('payments', { where: [...where, ['status', '==', 'pending']] }).then((r) => r.filter((p) => !isAvenueAdmin() || p.scope === 'avenue').length).catch(() => 0),
    db.count('complaints', [...where, ['status', 'in', ['open', 'escalated']]]).catch(() => 0),
    scope ? 0 : db.count('incidents', [['status', '==', 'open']]).catch(() => 0),
  ]).then(([apps, pays, issues, inc]) => {
    const todo = [[apps, 'user-check', 'access applications to review', '/admin/applications'], [pays, 'hand-coins', 'payments to confirm', '/admin/payments'], [issues, 'message-square', 'open or escalated complaints', '/admin/complaints'], [inc, 'siren', 'open security incidents', '/admin/security-ops?tab=incidents']].filter(([n]) => n);
    mount($('[data-todo]', el), todo.length ? html`<div class="stack stack-sm">${todo.map(([n, i, l, href]) => html`<a class="list-item row" href="${href}" style="color:inherit"><span class="page-icon">${icon(i)}</span><span class="grow"><b>${n}</b> ${l}</span>${icon('chevron-right')}</a>`)}</div>` : empty({ icon: 'party-popper', title: 'All caught up', text: 'Nothing is waiting for you.' }));
  });

  const subs = [
    db.watch('payments', { where, orderBy: scope ? undefined : ['createdAt', 'desc'], limit: scope ? 60 : 6 }, (r) => mount($('[data-pays]', el), r.length ? html`<div>${r.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)).slice(0, 6).map((p) => html`<div class="list-item" style="display:flex;justify-content:space-between;gap:8px"><span><b>${money(p.amount)}</b> · ${p.payerName}<br><small class="muted">House ${p.house} · ${ago(p.createdAt)}</small></span>${status(p.status)}</div>`)}</div>` : empty({ icon: 'hand-coins', title: 'No payments yet' })), () => {}),
    db.watch('complaints', { where, orderBy: scope ? undefined : ['createdAt', 'desc'], limit: scope ? 60 : 6 }, (r) => mount($('[data-issues]', el), r.length ? html`<div>${r.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)).slice(0, 6).map((x) => html`<div class="list-item" style="display:flex;justify-content:space-between;gap:8px"><span class="truncate"><b>${x.title}</b><br><small class="muted">House ${x.house} · ${ago(x.createdAt)}</small></span>${status(x.status)}</div>`)}</div>` : empty({ icon: 'message-square', title: 'No complaints' })), () => {}),
  ];
  return () => subs.forEach((o) => o());
}
