// Resident portal: overview of the household (balance, bills due, notices, the avenue league table,
// recent payments and requests) with one-tap actions.
import { html, mount, $ } from '../core/dom.js';
import { icon, card, empty, status } from '../components/ui.js';
import { session } from '../core/session.js';
import * as db from '../services/db.js';
import { api } from '../services/api.js';
import { content, avenueName } from '../services/content.js';
import { money, fmtDate, ago, sum, millis } from '../core/format.js';
import { NOTICE_CATS, BILL_TYPES } from '../config/estate.js';
import { payInfo } from './payments.js';
import { paidWhen } from '../components/statement.js';

const greet = () => { const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Nairobi', hour: 'numeric', hourCycle: 'h23' }).format(new Date())); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; };
export const noticeIcon = (k) => (NOTICE_CATS.find(([v]) => v === k) || NOTICE_CATS[0])[2];

/** Live notices for this resident: estate-wide plus their avenue. */
export function watchNotices(cb) {
  let a = []; let b = [];
  const emit = () => cb([...a, ...b].sort((x, y) => Number(Boolean(y.pinned)) - Number(Boolean(x.pinned)) || millis(y.createdAt) - millis(x.createdAt)));
  const offs = [
    db.watch('announcements', { where: [['scope', '==', 'estate']], orderBy: ['createdAt', 'desc'], limit: 30 }, (r) => { a = r; emit(); }, () => {}),
    db.watch('announcements', { where: [['avenue', '==', session.avenue]], orderBy: ['createdAt', 'desc'], limit: 30 }, (r) => { b = r; emit(); }, () => {}),
  ];
  return () => offs.forEach((o) => o());
}
export const noticeHtml = (n, avenues) => html`<article class="notice cat-${n.category} ${n.pinned ? 'pinned' : ''}"><span class="nic">${icon(noticeIcon(n.category))}</span><div><small>${n.pinned ? html`${icon('pin')} Pinned · ` : ''}${n.scope === 'avenue' ? avenueName(avenues, n.avenue) : 'Estate'} · ${ago(n.createdAt)}</small><b>${n.title}</b><p>${n.body}</p></div></article>`;

export default async function home({ el }) {
  const c = await content();
  const first = session.name.split(' ')[0];
  const r = session.resident || {};
  mount(el, html`
    <section class="welcome-hero">
      <div>
        <p style="margin:0">${greet()},</p>
        <h1>${first} ${icon('sparkles')}</h1>
        <p>House ${r.house || '-'} · ${avenueName(c.avenues, session.avenue)} · Vigilance Homes Residency</p>
        <span class="serial-chip">${icon('key-round')}${session.serial}</span>
      </div>
      <div class="ring" data-ring style="--v:0"><div><b data-ring-v>…</b><small data-ring-s>this year</small></div></div>
    </section>
    <div class="qa-grid">
      ${[['/portal/payments?pay=1', 'wallet', 'Pay levies', 'pay'], ['/portal/chat', 'messages-square', 'Avenue chat'], ['/portal/visitors?new=1', 'id-card', 'Add a visitor'], ['/portal/requests?new=1', 'wrench', 'Report an issue'], ['/portal/reports', 'chart-column', 'Reports'], ['/portal/household', 'heart-handshake', 'My household']].map(([h, i, l, k]) => html`<a class="qa ${k || ''}" href="${h}"><span>${icon(i)}</span>${l}</a>`)}
    </div>
    <div class="grid grid-side">
      <div class="stack">
        ${card({ title: 'Levies due', icon: 'wallet', actions: html`<a class="btn btn-sm" href="/portal/payments">Statement</a>`, body: html`<div data-bills><div class="loading"><div class="spinner"></div></div></div>` })}
        ${payInfo(c.estate, c.avenues.find((a) => a.id === session.avenue)) ? card({ title: 'How to pay', icon: 'hand-coins', body: payInfo(c.estate, c.avenues.find((a) => a.id === session.avenue)) }) : ''}
        ${card({ title: 'Notices', icon: 'megaphone', actions: html`<a class="btn btn-sm" href="/portal/notices">All notices</a>`, body: html`<div data-notices><div class="loading"><div class="spinner"></div></div></div>` })}
      </div>
      <div class="stack">
        ${card({ title: 'Avenue league', icon: 'trophy', body: html`<div data-league><div class="loading"><div class="spinner"></div></div></div>` })}
        ${card({ title: 'Recent payments', icon: 'receipt', body: html`<div data-pays></div>` })}
        ${card({ title: 'My requests', icon: 'wrench', actions: html`<a class="btn btn-sm" href="/portal/requests">All</a>`, body: html`<div data-reqs></div>` })}
      </div>
    </div>`);

  const subs = [];
  subs.push(db.watch('bills', { where: [['household', '==', session.hh]] }, (bills) => {
    // Same order the ledger clears them in: this year's months oldest first, then older arrears.
    const open = bills.filter((b) => b.status !== 'paid').sort((a, b) => Number(Boolean(a.carried)) - Number(Boolean(b.carried)) || a.period.localeCompare(b.period));
    const owed = sum(open, (b) => b.amount - (b.paid || 0));
    // The ring: share of everything billed so far (arrears included) that has been paid.
    const billed = sum(bills, (b) => b.amount); const paid = sum(bills, (b) => b.paid || 0);
    const pct = billed ? Math.min(100, Math.floor((paid / billed) * 100)) : 100;
    const ring = $('[data-ring]', el); ring.style.setProperty('--v', owed > 0 ? pct : 100); ring.style.setProperty('--c', owed > 0 ? '#FF7A0F' : '#5CD6A5');
    $('[data-ring-v]', el).textContent = owed > 0 ? `${pct}% paid` : owed < 0 ? 'Paid ahead' : 'Paid up';
    $('[data-ring-s]', el).textContent = owed > 0 ? `${money(owed)} due` : 'all levies';
    mount($('[data-bills]', el), open.length ? html`
      ${open.slice(0, 4).map((b) => html`<div class="bill"><span class="page-icon" style="background:${b.type === 'avenue' ? '#017A80' : b.type === 'special' ? '#F08A3C' : 'var(--p)'}">${icon(b.type === 'avenue' ? 'trees' : b.type === 'special' ? 'star' : 'landmark')}</span><span><b>${b.label || BILL_TYPES[b.type]}</b><small>${b.carried ? 'From earlier years' : `${fmtDate(`${b.period}-01`).replace(/^1 /, '')} · due ${fmtDate(b.dueDate)}`}</small></span><span class="amt">${money(b.amount - (b.paid || 0))}<br>${status(b.status)}</span></div>`)}
      ${open.length > 4 ? html`<p class="small muted">and ${open.length - 4} more · <a href="/portal/payments">see every month</a></p>` : ''}
      <div class="pay-total"><span>Total outstanding</span><b>${money(owed)}</b></div>
      <a class="btn btn-primary btn-block mt" href="/portal/payments?pay=1">${icon('wallet')}Pay ${money(owed)}</a>`
      : empty({ icon: 'party-popper', title: 'All paid up!', text: 'Thank you for keeping the estate running.' }));
  }, (e) => mount($('[data-bills]', el), empty({ icon: 'triangle-alert', title: 'Could not load bills', text: e.message }))));

  subs.push(watchNotices((rows) => mount($('[data-notices]', el), rows.length ? rows.slice(0, 4).map((n) => noticeHtml(n, c.avenues)) : empty({ icon: 'megaphone', title: 'No notices yet' }))));

  subs.push(db.watch('payments', { where: [['household', '==', session.hh]], orderBy: ['createdAt', 'desc'], limit: 5 }, (rows) => mount($('[data-pays]', el), rows.length ? html`<div class="stack stack-sm">${rows.map((p) => html`<a class="list-item" href="/portal/receipts/${p.id}" style="display:flex;justify-content:space-between;gap:10px;color:inherit"><span><b>${money(p.amount)}</b><br><small class="muted">${p.scope === 'avenue' ? 'Avenue' : 'Estate'} · ${paidWhen(p)}</small></span>${status(p.status)}</a>`)}</div>` : html`<p class="muted small">No payments yet.</p>`), () => {}));

  subs.push(db.watch('complaints', { where: [['household', '==', session.hh]], orderBy: ['createdAt', 'desc'], limit: 4 }, (rows) => mount($('[data-reqs]', el), rows.length ? html`<div class="stack stack-sm">${rows.map((x) => html`<a class="list-item" href="/portal/requests" style="display:flex;justify-content:space-between;gap:10px;color:inherit"><span class="truncate"><b>${x.title}</b><br><small class="muted">${ago(x.createdAt)}</small></span>${status(x.status)}</a>`)}</div>` : html`<p class="muted small">Nothing reported. All good on your side!</p>`), () => {}));

  api.get('/reports/league').then((L) => {
    const rows = L.avenues || [];
    mount($('[data-league]', el), rows.length ? html`<div class="league">${rows.map((a, i) => html`<div class="league-row ${a.id === session.avenue ? 'me' : ''}" style="--av:${c.avenues.find((x) => x.id === a.id)?.color || 'var(--p)'}"><span class="rank">${i + 1}</span><span><span class="truncate" style="display:block;margin-bottom:3px">${a.name}${a.id === session.avenue ? ' (you)' : ''}</span><span class="bar-track" style="display:block"><span class="bar-fill" style="display:block;width:${a.rate}%"></span></span></span><span class="mono">${a.rate}%</span></div>`)}</div><p class="tiny muted mt">Share of ${new Date(`${L.period}-15T12:00:00Z`).toLocaleDateString('en-KE', { month: 'long', year: 'numeric' })} levies collected, per avenue.</p>` : html`<p class="muted small">The league appears once the month's levies are billed.</p>`);
  }).catch(() => mount($('[data-league]', el), html`<p class="muted small">League table unavailable right now.</p>`));

  return () => subs.forEach((o) => o());
}
