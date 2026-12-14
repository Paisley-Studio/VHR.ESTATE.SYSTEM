// Reports, laid out like the committee's registers. Three levels, each printable / downloadable:
//   Whole estate → avenue cards  →  an avenue → month cards  →  a month → the register:
//   No · Name · Opening balance · Paid this year · Expected to the month end · Balance (red = deficit).
// "No" is the plot number used for identification on the register, not a verified house number.
// Residents open their own avenue first; the console uses the same page (avenue admins: their avenue).
import { html, mount, $ } from '../core/dom.js';
import { icon, card, empty, tabs, bars } from '../components/ui.js';
import { session, isResident, scopeAvenue } from '../core/session.js';
import { api } from '../services/api.js';
import { content } from '../services/content.js';
import { money, number } from '../core/format.js';
import { exportBar, bindExport, RED } from '../components/doc-export.js';

const mLabel = (p) => new Date(`${p}-15T12:00:00Z`).toLocaleDateString('en-KE', { month: 'short', year: 'numeric' });
const mLong = (p) => new Date(`${p}-15T12:00:00Z`).toLocaleDateString('en-KE', { month: 'long', year: 'numeric' });
const monthEnd = (p) => { const [y, m] = p.split('-').map(Number); return new Date(Date.UTC(y, m, 0, 12)).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }); };
const KES = new Intl.NumberFormat('en-KE', { maximumFractionDigits: 0 });
/** Register style: 12,000 · (12,000) for a deficit · 0. */
const acc = (n) => { const v = Math.round(Number(n) || 0); return v < 0 ? `(${KES.format(-v)})` : KES.format(v); };
const accHtml = (n) => html`<span class="${Number(n) < 0 ? 'neg' : ''}">${acc(n)}</span>`;
const cell = (n) => (Number(n) < 0 ? { t: acc(n), color: RED } : acc(n));

/** Kept for the console dashboard: collection rate per month as columns. */
export function trend(months, colorVar = 'var(--p)') {
  const max = Math.max(1, ...months.map((m) => m.billed || 0));
  return html`<div class="colchart">${months.map((m) => html`<div><span class="col" style="height:${Math.round(((m.collected || 0) / max) * 100)}%;--av:${colorVar}"><em>${m.billed ? Math.round(((m.collected || 0) / m.billed) * 100) : 0}%</em></span><small>${mLabel(m.period).split(' ')[0]}</small></div>`)}</div>`;
}

export default async function reports({ el, query }) {
  const c = await content();
  const locked = scopeAvenue() || (isResident() ? session.avenue : '');
  const st = { tab: query.tab || (locked ? 'avenue' : 'estate'), avenue: locked || query.avenue || '', scope: 'estate', period: '', from: '' };
  const avName = (id) => c.avenues.find((a) => a.id === id)?.name || id;
  const scopeName = (s, id) => (s === 'avenue' ? `${avName(id)} levy` : 'Estate kitty (security & roads)');
  let doc = null; // what the export buttons save for the current view

  mount(el, html`
    <div class="page-head"><div><h1><span class="page-icon">${icon('chart-column')}</span>Reports</h1><p class="lede">Open books, like the committee's registers: pick ${locked ? 'a month' : 'an avenue, then a month'} to see every account.</p></div>
      ${exportBar()}</div>
    ${tabs([['avenue', locked ? (isResident() ? 'My avenue' : avName(locked)) : 'Avenue'], ['estate', 'Whole estate']], st.tab)}
    <div data-out class="mt"><div class="loading"><div class="spinner"></div></div></div>`);
  const out = $('[data-out]', el);
  const loading = () => mount(out, html`<div class="loading"><div class="spinner"></div></div>`);
  const fail = (e) => mount(out, empty({ icon: 'triangle-alert', title: 'Report unavailable', text: e.message }));
  const crumb = (items) => html`<nav class="rp-crumb">${items.map(([label, go], i) => (go ? html`<button class="link-btn" data-go="${go}">${label}</button>` : html`<b>${label}</b>`)).reduce((a, x, i) => (i ? [...a, html`<span>›</span>`, x] : [x]), [])}</nav>`;

  // ── Whole estate: avenue cards ─────────────────────────────────────────
  const estate = async () => {
    loading();
    try {
      const r = await api.get('/reports/estate/avenues');
      doc = { name: `VHR-estate-register-${r.period}`, spec: {
        title: 'Estate levy report', subtitle: 'Estate kitty (security & road maintenance)', ref: `As at end of ${mLong(r.period)}`,
        table: { cols: [{ label: 'Avenue', w: 2.6 }, { label: 'Accounts', w: 1.1, align: 'right' }, { label: 'Opening bal.', w: 1.7, align: 'right' }, { label: `Paid ${r.year}`, w: 1.7, align: 'right' }, { label: 'Expected', w: 1.7, align: 'right' }, { label: 'Balance', w: 1.7, align: 'right' }],
          rows: r.avenues.map((a) => [a.name, String(a.households), cell(a.opening), acc(a.paid), cell(-a.expected), cell(a.balance)]),
          foot: ['Totals', String(r.totals.households), cell(r.totals.opening), acc(r.totals.paid), cell(-r.totals.expected), cell(r.totals.balance)] },
        notes: ['Figures in KSh. Brackets (red) are deficits: money owed. Expected = monthly levies billed this year to the month end.'] } };
      mount(out, html`
        ${crumb([['Whole estate']])}
        <div class="kpi-band">
          <div class="kpi dark"><small>${icon('landmark')}Paid in ${r.year}</small><b>${money(r.totals.paid)}</b><span>to end of ${mLabel(r.period)}</span></div>
          <div class="kpi"><small>${icon('calendar-days')}Expected</small><b>${money(r.totals.expected)}</b><span>levies billed this year</span></div>
          <div class="kpi"><small>${icon('wallet')}Estate balance</small><b class="${r.totals.balance < 0 ? 'neg' : ''}">${acc(r.totals.balance)}</b><span>${r.totals.balance < 0 ? 'deficit, incl. 2025 balances' : 'in credit'}</span></div>
          <div class="kpi"><small>${icon('house')}Accounts</small><b>${number(r.totals.households)}</b><span>${r.avenues.length} avenues</span></div>
        </div>
        <h2 class="rp-h">Avenues <small>tap an avenue to see its months</small></h2>
        <ul class="rp-grid">${r.avenues.map((a) => html`<li><button class="rp-card ${a.id === session.avenue ? 'mine' : ''}" data-avenue="${a.id}">
          <span class="rp-t">${a.name}${a.id === session.avenue ? html` <em>Yours</em>` : ''}</span>
          <span class="rp-l">Paid ${r.year}<b>${money(a.paid)}</b></span>
          <span class="rp-l">Balance<b>${accHtml(a.balance)}</b></span>
          <span class="rp-s">${a.households} accounts · ${a.deficit} in deficit · ${mLabel(r.period).split(' ')[0]} ${a.rate}% paid</span></button></li>`)}</ul>`);
    } catch (e) { fail(e); }
  };

  // ── One avenue: month cards ────────────────────────────────────────────
  const months = async () => {
    loading();
    try {
      const r = await api.get(`/reports/avenue/${st.avenue}/months?scope=${st.scope}`);
      if (!r.scopes.includes(st.scope)) { st.scope = 'estate'; return months(); }
      doc = { name: `VHR-${r.name.replace(/\W+/g, '-')}-${st.scope}-${r.year}`, spec: {
        title: 'Monthly collections', subtitle: `${r.name} · ${scopeName(st.scope, st.avenue)}`, ref: `Year ${r.year}`,
        table: { cols: [{ label: 'Month', w: 2 }, { label: 'Levy billed', w: 1.7, align: 'right' }, { label: 'Paid on it', w: 1.7, align: 'right' }, { label: 'Rate', w: 1, align: 'right' }, { label: 'Received', w: 1.7, align: 'right' }, { label: 'Paid up', w: 1.3, align: 'right' }, { label: 'Balance', w: 1.8, align: 'right' }],
          rows: r.months.map((m) => [mLong(m.period), acc(m.billed), acc(m.collected), `${m.rate}%`, acc(m.received), `${m.paidUp}/${m.households}`, cell(m.balance)]) },
        notes: ['Figures in KSh. Received = money that came in during the month (it may clear earlier or later months). Balance = all accounts at the month end; brackets (red) are deficits.'] } };
      mount(out, html`
        ${crumb([...(locked && st.from !== 'estate' ? [] : [['Whole estate', 'estate']]), [r.name]])}
        <div class="row row-wrap rp-bar"><h2 class="rp-h">${r.name} · ${r.year}</h2><span class="grow"></span>
          ${r.scopes.length > 1 ? html`<div class="seg">${r.scopes.map((s) => html`<button class="${s === st.scope ? 'on' : ''}" data-scope="${s}">${s === 'avenue' ? `${r.name} levy` : 'Estate kitty'}</button>`)}</div>` : ''}</div>
        <p class="muted small">${scopeName(st.scope, st.avenue)}. Tap a month to see every account.</p>
        <ul class="rp-grid months">${r.months.slice().reverse().map((m) => html`<li><button class="rp-card" data-period="${m.period}">
          <span class="rp-t">${mLong(m.period)}</span>
          <span class="rp-l">Received<b>${money(m.received)}</b></span>
          <span class="rp-l">Balance<b>${accHtml(m.balance)}</b></span>
          <span class="rp-s">${m.rate}% of the month's levy paid · ${m.paidUp} of ${m.households} paid up</span></button></li>`)}</ul>`);
    } catch (e) { fail(e); }
  };

  // ── One month: the register ────────────────────────────────────────────
  const register = async () => {
    loading();
    try {
      const r = await api.get(`/reports/avenue/${st.avenue}/register?period=${st.period}&scope=${st.scope}`);
      const exp = `Expected by ${monthEnd(r.period)}`;
      doc = { name: `VHR-${r.name.replace(/\W+/g, '-')}-${st.scope}-${r.period}`, spec: {
        title: 'Levy register', subtitle: `${r.name} · ${scopeName(st.scope, st.avenue)}`, ref: `As at ${monthEnd(r.period)}`,
        table: { cols: [{ label: 'No', w: 0.8 }, { label: 'Name', w: 3.3 }, { label: 'Opening bal.', w: 1.6, align: 'right' }, { label: `Paid ${r.period.slice(0, 4)}`, w: 1.6, align: 'right' }, { label: 'Expected', w: 1.6, align: 'right' }, { label: 'Balance', w: 1.6, align: 'right' }],
          rows: r.rows.map((x) => [String(x.no ?? ''), x.name, cell(x.opening), acc(x.paid), cell(-x.expected), cell(x.balance)]),
          foot: ['', 'Totals', cell(r.totals.opening), acc(r.totals.paid), cell(-r.totals.expected), cell(r.totals.balance)] },
        notes: [`Figures in KSh. ${exp.toLowerCase().replace(/^e/, 'E')}: levies billed from January. Red figures in brackets are deficits (amounts owed).`, '"No" is the plot number used for identification on the register.'] } };
      mount(out, html`
        ${crumb([...(locked && st.from !== 'estate' ? [] : [['Whole estate', 'estate']]), [r.name, 'months'], [mLong(r.period)]])}
        <div class="row row-wrap rp-bar"><h2 class="rp-h">${r.name} · ${mLong(r.period)}</h2><span class="grow"></span><button class="btn btn-sm" data-go="months">${icon('arrow-left')}All months</button></div>
        <p class="muted small">${scopeName(st.scope, st.avenue)} · as at ${monthEnd(r.period)}. Red figures in brackets are deficits.</p>
        <div class="kpi-band">
          <div class="kpi dark"><small>${icon('hand-coins')}Paid in ${r.period.slice(0, 4)}</small><b>${money(r.totals.paid)}</b><span>to ${monthEnd(r.period)}</span></div>
          <div class="kpi"><small>${icon('calendar-days')}Expected</small><b>${money(r.totals.expected)}</b><span>levies billed this year</span></div>
          <div class="kpi"><small>${icon('wallet')}Balance</small><b class="${r.totals.balance < 0 ? 'neg' : ''}">${acc(r.totals.balance)}</b><span>with opening balances</span></div>
          <div class="kpi"><small>${icon('circle-alert')}In deficit</small><b>${r.totals.deficit}</b><span>of ${r.rows.length} accounts</span></div>
        </div>
        ${card({ flush: true, body: r.rows.length ? html`<div class="table-wrap"><table class="table register"><thead><tr><th>No</th><th>Name</th><th class="right">Opening balance</th><th class="right">Paid ${r.period.slice(0, 4)}</th><th class="right">${exp}</th><th class="right">Balance <small>red is deficit</small></th></tr></thead><tbody>
          ${r.rows.map((x) => html`<tr class="${x.id === session.hh ? 'hl-row' : ''}"><td class="mono">${x.no}</td><td><b>${x.name}</b>${x.id === session.hh ? html` <span class="badge tone-brand">You</span>` : ''}</td><td class="right mono">${accHtml(x.opening)}</td><td class="right mono">${acc(x.paid)}</td><td class="right mono">${accHtml(-x.expected)}</td><td class="right mono"><b>${accHtml(x.balance)}</b></td></tr>`)}
          </tbody><tfoot><tr><td></td><td>Totals</td><td class="right mono">${accHtml(r.totals.opening)}</td><td class="right mono">${acc(r.totals.paid)}</td><td class="right mono">${accHtml(-r.totals.expected)}</td><td class="right mono">${accHtml(r.totals.balance)}</td></tr></tfoot></table></div>` : empty({ icon: 'house', title: 'No accounts billed in this month' }) })}`);
    } catch (e) { fail(e); }
  };

  const show = () => {
    el.querySelectorAll('[data-tab]').forEach((b) => b.classList.toggle('active', b.dataset.tab === st.tab));
    if (st.tab === 'estate' && !st.from) return estate();
    if (!st.avenue) { st.tab = 'estate'; return estate(); }
    return st.period ? register() : months();
  };
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab]');
    if (t) { st.tab = t.dataset.tab; st.period = ''; st.from = ''; if (st.tab === 'avenue') st.avenue = locked || st.avenue || session.avenue || c.avenues[0]?.id; show(); return; }
    const a = e.target.closest('[data-avenue]'); if (a) { st.avenue = a.dataset.avenue; st.scope = 'estate'; st.period = ''; st.from = st.tab === 'estate' ? 'estate' : ''; show(); return; }
    const p = e.target.closest('[data-period]'); if (p) { st.period = p.dataset.period; show(); return; }
    const s = e.target.closest('[data-scope]'); if (s) { st.scope = s.dataset.scope; show(); return; }
    const g = e.target.closest('[data-go]');
    if (g) { if (g.dataset.go === 'estate') { st.tab = 'estate'; st.from = ''; st.period = ''; } if (g.dataset.go === 'months') st.period = ''; show(); }
  });
  bindExport(el, () => doc);
  if (st.tab === 'avenue' && !st.avenue) st.avenue = session.avenue || c.avenues[0]?.id;
  show();
}

/** The console's older summary report (spending and budget), still used on the admin dashboard. */
export const spendingCard = (r) => card({ title: 'Where the estate levy goes (this year)', icon: 'chart-pie', body: r.expenses?.length ? bars(r.expenses.map((x) => ({ label: x.category, value: x.amount })), money) : html`<p class="muted small">No estate spending recorded yet.</p>` });
