// /paisley/demo: anyone can create their own estate and use the system the way Vigilance Homes does:
// the admin console, residents' portals, the treasurer's office (bank reconciliation and reports) and
// the gate. Everything lives in this browser only (localStorage) and is deleted after one hour; nothing
// is sent to the estate's servers, so the real estate's data and quotas are never touched.
import { html, mount, $, $$, busy } from '../core/dom.js';
import { icon, stat, badge, empty, tabs, alert } from '../components/ui.js';
import { openModal, confirmDialog } from '../components/modal.js';
import { formModal } from '../components/form.js';
import { toast, toastError } from '../components/toast.js';
import { money, fmtDate, fmtDateTime, sum, dayKey, initials } from '../core/format.js';
import { shrinkImage, pickFiles } from '../services/files.js';
import { openStatement } from '../components/statement-unlock.js';
import { drawDocument, exportPages, saveBlob } from '../components/doc-export.js';
import { DEMO } from '../config/offices.js';

const { POSITION_LIST, POSITIONS, OFFICES, positionLabel } = DEMO; // the demo always uses the standard positions

const KEY = 'vhr.demo.v1';
const LIFE = 60 * 60 * 1000;
const FIRST = ['Amina', 'Brian', 'Wanjiru', 'Peter', 'Achieng', 'Grace', 'Njeri', 'Daniel', 'Chebet', 'Kevin', 'Akinyi', 'Faith', 'Halima', 'Samuel', 'Wambui', 'Joseph', 'Nekesa', 'Mercy', 'Atieno', 'Kibet', 'Zawadi', 'Juma', 'Moraa', 'David'];
const LAST = ['Mwangi', 'Otieno', 'Kamau', 'Wanjiku', 'Ochieng', 'Kiptoo', 'Njoroge', 'Wekesa', 'Mutiso', 'Odhiambo', 'Chege', 'Koech', 'Nyambura', 'Barasa', 'Ruto', 'Kilonzo'];
const ORD = (n) => `${n}${['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : Math.min(n % 10, 4) % 4] || 'th'}`;
const pick = (a, i) => a[i % a.length];
const id = () => Math.random().toString(36).slice(2, 10);
const code = () => { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; const D = '0123456789'; const r = (s) => s[Math.floor(Math.random() * s.length)]; return `T${r(A)}${r(A)}${r(D)}${r(A)}${r(D)}${r(A)}${r(A)}${r(D)}${r(A)}`; };
const month = (d = new Date()) => dayKey(d).slice(0, 7);
const prevMonth = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return month(d); };
const monthName = (p) => new Date(`${p}-15T12:00:00Z`).toLocaleDateString('en-KE', { month: 'long', year: 'numeric' });

// ── The sandbox ───────────────────────────────────────────────────────────────────────────────────
let S = null;
const load = () => { try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (d && d.expiresAt > Date.now()) return d; localStorage.removeItem(KEY); } catch { /* private mode */ } return null; };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { toast('This browser is out of room for the demo. Remove some screenshots or start over.', 'bad'); } };
const wipe = () => { try { localStorage.removeItem(KEY); } catch { /* private mode */ } S = null; };
const log = (who, text, role = '') => { S.log.unshift({ at: Date.now(), who, role, text }); S.log = S.log.slice(0, 400); };
const levyLabel = (lv) => (lv === 'estate' ? 'Estate levy' : lv === 'avenue' ? 'Avenue levy' : lv.slice(8));
const residentOf = (rid) => S.residents.find((r) => r.id === rid);
const homeOf = (hh) => S.households.find((h) => h.id === hh);
const avName = (av) => S.estate.avenues.find((a) => a.id === av)?.name || av;
const owedBy = (hh, lv) => sum(S.bills.filter((b) => b.hh === hh && (!lv || b.type === lv) && b.paid < b.amount), (b) => b.amount - b.paid);

function seed({ name, avenues, homes, levy, avenueLevy, me }) {
  const short = name.split(/\s+/).map((w) => w[0]).join('').toUpperCase().slice(0, 3) || 'EST';
  const now = Date.now();
  S = { v: 1, createdAt: now, expiresAt: now + LIFE, me, receiptN: 100,
    estate: { name, short, levy, avenueLevy, avenues: Array.from({ length: avenues }, (_, i) => ({ id: `av${i + 1}`, name: `${ORD(i + 1)} Avenue` })), bank: { name: 'Equity Bank', account: '0170 2xx xxx 451' } },
    households: [], residents: [], bills: [], payments: [], bank: [], statements: [], passes: [], notices: [], log: [] };
  let n = 0;
  for (const av of S.estate.avenues) {
    for (let h = 1; h <= homes; h++) {
      const fn = pick(FIRST, n * 7 + 3); const ln = pick(LAST, n * 5 + 1);
      const phone = `07${String(10 + ((n * 37) % 89)).padStart(2, '0')} ${String(100 + ((n * 113) % 899))} ${String(100 + ((n * 71) % 899))}`;
      const hh = `hh${id()}`; const rid = `r${id()}`;
      const serial = `${short}-${av.id.slice(2).padStart(2, '0')}-${String(h * 3 + 10).slice(-2)}${fn[0]}${ln[0]}`;
      S.households.push({ id: hh, avenue: av.id, house: String(h * 2 + 1), head: `${fn} ${ln}` });
      S.residents.push({ id: rid, hh, name: `${fn} ${ln}`, phone, serial, avenue: av.id, house: String(h * 2 + 1), positions: [] });
      for (const p of [prevMonth(), month()]) {
        S.bills.push({ id: `${p}_${hh}_estate`, hh, period: p, type: 'estate', label: 'Estate levy', amount: levy, paid: 0 });
        if (avenueLevy) S.bills.push({ id: `${p}_${hh}_avenue`, hh, period: p, type: 'avenue', label: `${av.name} levy`, amount: avenueLevy, paid: 0 });
      }
      n++;
    }
  }
  // Last month: most homes paid and were receipted.
  S.residents.forEach((r, i) => {
    if (i % 4 === 3) return;
    const amount = levy + (avenueLevy || 0);
    const p = { id: `p${id()}`, hh: r.hh, rid: r.id, payerName: r.name, house: r.house, avenue: r.avenue, levy: 'estate', levyLabel: 'Estate levy', amount: levy, ref: code(), proofs: [], status: 'pending', createdAt: now - 20 * 864e5 };
    S.payments.push(p); approveLocal(p, p.amount, 'Estate office', now - 18 * 864e5, true);
    if (avenueLevy) { const q = { ...p, id: `p${id()}`, levy: 'avenue', levyLabel: 'Avenue levy', amount: avenueLevy, ref: code(), status: 'pending' }; S.payments.push(q); approveLocal(q, q.amount, 'Estate office', now - 18 * 864e5, true); }
    void amount;
  });
  // This month: some residents already sent payments for review (codes + screenshots).
  S.residents.slice(0, Math.min(7, S.residents.length)).forEach((r, i) => {
    S.payments.push({ id: `p${id()}`, hh: r.hh, rid: r.id, payerName: r.name, house: r.house, avenue: r.avenue, levy: 'estate', levyLabel: 'Estate levy', amount: levy, ref: code(), proofs: [], status: 'pending', createdAt: now - (6 - i) * 36e5, scenario: i === 2 ? 'amount' : i === 4 ? 'missing' : 'ok' });
  });
  const [t, ...rest] = S.residents;
  t.positions = ['treasurer'];
  if (rest[2]) rest[2].positions = ['chair_security'];
  if (rest[4]) rest[4].positions = ['secretary'];
  S.notices.push({ id: id(), title: `Welcome to ${name}'s new system`, body: 'Pay your levies from your portal: choose the levy, enter the amount and the payment code, and add screenshots if you like. The treasurer confirms them against the bank statement.', at: now, by: me });
  log(me, `Created the estate ${name}: ${avenues} avenue(s), ${S.households.length} households, levy ${money(levy)}${avenueLevy ? ` + avenue levy ${money(avenueLevy)}` : ''}`, 'Administrator');
  log(me, `Appointed ${t.name} Treasurer${rest[2] ? `, ${rest[2].name} Chairperson – Security` : ''}${rest[4] ? `, ${rest[4].name} Secretary` : ''}`, 'Administrator');
  save();
}

/** Applies money to the household's bills of that levy (oldest first) and issues a receipt. */
function approveLocal(p, amount, by, at = Date.now(), quiet = false) {
  let left = amount;
  const bills = S.bills.filter((b) => b.hh === p.hh && (p.levy === 'avenue' ? b.type === 'avenue' : b.type !== 'avenue') && b.paid < b.amount).sort((a, b) => a.period.localeCompare(b.period));
  for (const b of bills) { if (left <= 0) break; const take = Math.min(left, b.amount - b.paid); b.paid += take; left -= take; }
  S.receiptN += 1;
  Object.assign(p, { status: 'confirmed', amount, receiptNo: `${S.estate.short}-RCP-${String(S.receiptN).padStart(5, '0')}`, confirmedAt: at, confirmedBy: by });
  if (p.recon?.line) { const l = S.bank.find((x) => x.id === p.recon.line); if (l) Object.assign(l, { status: 'allocated', receiptNo: p.receiptNo }); }
  if (!quiet) log(by, `Approved ${money(amount)} from ${p.payerName} (House ${p.house}, ${p.ref}) · receipt ${p.receiptNo}`, 'Treasurer');
}

// The bank: a statement with this month's money in, built from what residents actually paid.
function bankStatement() {
  const lines = []; let bal = 184_300; const d = dayKey();
  const pend = S.payments.filter((p) => p.status === 'pending' && !S.bank.some((l) => (l.codes || []).includes(p.ref)));
  for (const p of pend) {
    if (p.scenario === 'missing') continue;
    const amt = p.scenario === 'amount' ? p.amount - 200 : p.amount;
    bal += amt; lines.push([d, `MPESA C2B ${p.ref} ${p.payerName.toUpperCase()}`, p.ref, '', amt, bal]);
  }
  bal += 3500; lines.push([d, 'CASH DEPOSIT KIOSK BRANCH', `FT${Math.floor(10000 + Math.random() * 89999)}`, '', 3500, bal]);
  bal -= 250; lines.push([d, 'LEDGER FEE', '', 250, '', bal]);
  return lines;
}
const csvOf = (lines) => ['Date,Description,Reference,Debit,Credit,Balance', ...lines.map((r) => r.map((c) => (/[",]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : c)).join(','))].join('\n');
const codesIn = (...parts) => [...new Set([...parts.join(' ').toUpperCase().matchAll(/\b[A-Z0-9]{8,14}\b/g)].map((m) => m[0]).filter((w) => /[A-Z]/.test(w) && /\d/.test(w)))];

function importLines(rows, fileName) {
  let added = 0;
  for (const r of rows) {
    const key = `${r.date}|${r.description}|${r.credit}|${r.debit}`;
    if (S.bank.some((l) => l.key === key)) continue;
    S.bank.push({ id: `b${id()}`, key, date: r.date, description: r.description, reference: r.reference || '', credit: r.credit || 0, debit: r.debit || 0, codes: codesIn(r.description, r.reference || ''), status: r.credit ? 'unclaimed' : 'out' });
    added++;
  }
  S.statements.unshift({ id: id(), name: fileName, at: Date.now(), lines: rows.length, added });
  return { added, ...reconcileLocal() };
}

function reconcileLocal() {
  const t = { match: 0, amount: 0, missing: 0, duplicate: 0 };
  const seen = new Set();
  for (const p of S.payments.filter((x) => x.status === 'pending').sort((a, b) => a.createdAt - b.createdAt)) {
    const l = S.bank.find((x) => x.credit > 0 && x.codes.includes(p.ref));
    if (seen.has(p.ref)) p.recon = { state: 'duplicate', note: 'Another payment sent the same code.' };
    else if (!l) p.recon = { state: 'missing', note: 'This code is not on any bank statement uploaded so far.' };
    else if (l.status === 'allocated' || (l.claimedBy && l.claimedBy !== p.id)) p.recon = { state: 'duplicate', line: l.id, bankAmount: l.credit, note: 'This statement line was already used by another payment.' };
    else if (Math.abs(l.credit - p.amount) <= 1) p.recon = { state: 'match', line: l.id, bankAmount: l.credit, bankDate: l.date, note: `Found on the statement of ${fmtDate(l.date)}.` };
    else p.recon = { state: 'amount', line: l.id, bankAmount: l.credit, bankDate: l.date, note: `The statement shows ${money(l.credit)}; the resident entered ${money(p.amount)}.` };
    if (l && ['match', 'amount'].includes(p.recon.state)) Object.assign(l, { status: 'claimed', claimedBy: p.id });
    seen.add(p.ref); t[p.recon.state]++;
  }
  return t;
}

// ── The page ──────────────────────────────────────────────────────────────────────────────────────
export default async function demo({ el }) {
  document.title = 'Create your demo estate · Paisley Kreatives';
  S = load();
  let view = 'admin'; let as = ''; let rtab = 'ready'; let timer = 0;
  const cleanup = () => clearInterval(timer);

  const setup = () => {
    clearInterval(timer);
    mount(el, html`<div class="dm-setup">
      <a class="dm-back" href="/paisley">${icon('arrow-left')}Paisley Kreatives</a>
      <div class="dm-setup-card">
        <div class="dm-setup-copy">
          <span class="dm-eyebrow">${icon('wand-sparkles')}Live demo</span>
          <h1>Create your estate.<br><em>Run it in a minute.</em></h1>
          <p>We build you a working estate system with sample households and payments. You are the administrator: appoint leaders, open any resident's portal, pay a levy, play the treasurer reconciling a bank statement, and download the reports.</p>
          <ul>${[['shield-check', 'Stays in this browser: nothing is sent anywhere'], ['timer', 'Deleted automatically after one hour'], ['repeat', 'Start over any time']].map(([i, t]) => html`<li>${icon(i)}${t}</li>`)}</ul>
        </div>
        <form class="dm-form" novalidate>
          <div class="field"><label>Estate name</label><input class="input" name="name" placeholder="e.g. Green Park Estate" maxlength="40" required></div>
          <div class="dm-two">
            <div class="field"><label>Avenues / courts</label><select class="select" name="avenues">${[1, 2, 3, 4, 5, 6].map((n) => html`<option ${n === 3 ? 'selected' : ''}>${n}</option>`)}</select></div>
            <div class="field"><label>Homes per avenue</label><select class="select" name="homes">${[4, 6, 8, 10, 12].map((n) => html`<option ${n === 6 ? 'selected' : ''}>${n}</option>`)}</select></div>
            <div class="field"><label>Monthly estate levy (KES)</label><input class="input" name="levy" type="number" value="1000" min="100" step="50"></div>
            <div class="field"><label>Avenue levy (KES, 0 = none)</label><input class="input" name="avenueLevy" type="number" value="500" min="0" step="50"></div>
          </div>
          <div class="field"><label>Your name</label><input class="input" name="me" placeholder="You are the estate administrator" maxlength="40"></div>
          <div class="dm-go"><button class="btn btn-primary btn-lg btn-block" type="submit">${icon('wand-sparkles')}Create my estate</button>
          <p class="tiny muted center">Sample names and numbers are made up.</p></div>
        </form>
      </div></div>`);
    $('form', el).addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      const name = f.name.value.trim();
      if (name.length < 3) { f.name.focus(); toast('Give your estate a name.', 'bad'); return; }
      const opts = { name, avenues: Number(f.avenues.value), homes: Number(f.homes.value), levy: Math.max(100, Number(f.levy.value) || 1000), avenueLevy: Math.max(0, Number(f.avenueLevy.value) || 0), me: f.me.value.trim() || 'You' };
      await building(opts);
      seed(opts); view = 'admin'; app();
    });
  };

  const building = async (o) => {
    const steps = [`Creating ${o.name}`, `Laying out ${o.avenues} avenue${o.avenues > 1 ? 's' : ''}`, `Registering ${o.avenues * o.homes} households`, 'Issuing serial numbers', `Billing ${money(o.levy)} a month`, 'Appointing your treasurer', 'Opening the console'];
    mount(el, html`<div class="dm-build"><img src="/assets/brand/mark.png" alt="" width="70" height="70"><h2>${o.name}</h2><ol>${steps.map((s) => html`<li>${icon('circle-check')}${s}</li>`)}</ol></div>`);
    for (const li of $$('.dm-build li', el)) { await new Promise((r) => setTimeout(r, 330)); li.classList.add('on'); }
    await new Promise((r) => setTimeout(r, 350));
  };

  const expired = () => { wipe(); clearInterval(timer); mount(el, html`<div class="dm-build"><span class="dm-gone">${icon('trash-2')}</span><h2>Your demo estate was deleted</h2><p class="muted">Demos last one hour. Create another any time, or talk to us about a real one.</p><div class="row" style="justify-content:center;gap:8px"><button class="btn btn-primary" data-new>${icon('wand-sparkles')}Create another</button><a class="btn" href="/paisley">${icon('arrow-left')}Paisley Kreatives</a></div></div>`); $('[data-new]', el).addEventListener('click', setup); };

  // ── The app (looks and works like the real console and portals) ──
  const NAV = [
    ['Estate console', [['admin', 'layout-dashboard', 'Dashboard'], ['residents', 'users-round', 'Residents'], ['leaders', 'crown', 'Estate leaders'], ['notices', 'megaphone', 'Notices']]],
    ['Portals', [['portal', 'house', 'Resident portal'], ['finance', 'landmark', 'Treasurer’s office'], ['security', 'shield-check', 'Security & gate']]],
    ['Records', [['log', 'history', 'Activity log']]],
  ];
  const app = () => {
    if (!S) { setup(); return; }
    mount(el, html`<div class="shell dm-shell">
      <aside class="side">
        <div class="side-top"><a class="side-brand" href="/paisley/demo"><i class="dm-crest">${S.estate.short}</i><div><strong>${S.estate.name.toUpperCase()}</strong><span>Demo estate</span></div></a><button class="side-close" data-act="menu" aria-label="Close menu">${icon('x')}</button></div>
        <div class="side-ws">${icon('wand-sparkles')}<div><span>Live demo</span><b>${S.me} · Administrator</b></div></div>
        <nav class="side-nav">${NAV.map(([g, items]) => html`<div class="side-group">${g}</div>${items.map(([k, i, l]) => html`<a class="side-link ${view === k ? 'active' : ''}" href="#" data-view="${k}">${icon(i)}<span>${l}</span>${k === 'finance' ? html`<b class="count ${S.payments.some((p) => p.status === 'pending') ? '' : 'hidden'}">${S.payments.filter((p) => p.status === 'pending').length}</b>` : ''}</a>`)}`)}</nav>
        <div class="side-foot"><a class="side-link" href="/paisley">${icon('globe')}<span>Paisley Kreatives</span></a></div>
      </aside>
      <div class="main">
        <header class="top"><button class="icon-btn menu-toggle" data-act="menu" aria-label="Menu">${icon('menu')}</button><span class="crumb">${S.estate.name}</span><span class="grow"></span>
          <span class="dm-timer" title="This demo deletes itself after one hour">${icon('timer')}<span data-left></span></span>
          <button class="btn btn-sm" data-act="restart">${icon('repeat')}<span class="hide-sm">Start over</span></button>
          <a class="btn btn-sm btn-primary dm-talk" href="/paisley#contact">${icon('phone')}<span class="hide-sm">Get it for your estate</span></a></header>
        <main class="content" data-out></main>
      </div></div>`);
    const tick = () => { const left = S.expiresAt - Date.now(); if (left <= 0) { expired(); return; } const m = Math.floor(left / 60000); const s = Math.floor((left % 60000) / 1000); const t = $('[data-left]', el); if (t) t.textContent = `Deletes in ${m}:${String(s).padStart(2, '0')}`; };
    clearInterval(timer); tick(); timer = setInterval(tick, 1000);
    draw();
  };
  const out = () => $('[data-out]', el);
  const go = (v, who = '') => { view = v; if (who) as = who; save(); app(); window.scrollTo(0, 0); };

  const draw = () => {
    const o = out(); if (!o) return;
    ({ admin, residents, leaders, notices, portal, finance, security, log: logView })[view]?.(o);
  };

  // Admin: dashboard
  const admin = (o) => {
    const cur = month(); const billsNow = S.bills.filter((b) => b.period === cur);
    const collected = sum(S.payments.filter((p) => p.status === 'confirmed' && new Date(p.confirmedAt).toISOString().slice(0, 7) === cur), (p) => p.amount);
    const pend = S.payments.filter((p) => p.status === 'pending');
    mount(o, html`
      <section class="dm-welcome"><div><span>${icon('sparkles')}Estate console</span><h1>Welcome, ${S.me}.</h1><p>This is ${S.estate.name}: ${S.households.length} households across ${S.estate.avenues.length} avenue${S.estate.avenues.length > 1 ? 's' : ''}. Try the tour on the right, or explore on your own.</p></div>
        <ol class="dm-tour">${[['portal', 'Open a resident’s portal and pay a levy'], ['finance', 'Be the treasurer: reconcile the bank statement'], ['leaders', 'Appoint a leader to an office'], ['security', 'Create a visitor pass and check the guest in']].map(([v, t], i) => html`<li><button data-go="${v}"><span>${i + 1}</span>${t}${icon('arrow-right')}</button></li>`)}</ol></section>
      <div class="stats">
        ${stat({ label: 'Households', value: S.households.length, icon: 'house', hint: `${S.residents.length} residents` })}
        ${stat({ label: `Billed ${monthName(cur)}`, value: money(sum(billsNow, (b) => b.amount)), icon: 'receipt', hint: `${money(S.estate.levy)} estate levy each` })}
        ${stat({ label: 'Collected this month', value: money(collected), icon: 'circle-check', hint: 'Approved and receipted' })}
        ${stat({ label: 'Waiting for the treasurer', value: pend.length, icon: 'hourglass', hint: money(sum(pend, (p) => p.amount)), tone: pend.length ? 'warn' : '' })}
        ${stat({ label: 'Owed across the estate', value: money(sum(S.bills, (b) => b.amount - b.paid)), icon: 'chart-pie', hint: 'All unpaid bills' })}
      </div>
      <section class="card"><div class="card-head"><h3>${icon('history')}Latest activity</h3><button class="btn btn-sm" data-go="log">See all</button></div>${logList(S.log.slice(0, 6))}</section>`);
  };
  const logList = (list) => (list.length ? html`<ul class="dm-log">${list.map((l) => html`<li><span class="avatar">${initials(l.who)}</span><div><b>${l.who}</b>${l.role ? html` <small class="muted">· ${l.role}</small>` : ''}<p>${l.text}</p></div><time>${fmtDateTime(l.at)}</time></li>`)}</ul>` : empty({ icon: 'history', title: 'Nothing yet' }));

  // Admin: residents (with the Position column)
  const residents = (o) => {
    mount(o, html`<div class="page-head"><div><h1><span class="page-icon">${icon('users-round')}</span>Residents</h1><p class="lede">Everyone who can sign in to the resident portal, with their serial number and position.</p></div><div class="row row-wrap"><button class="btn btn-primary" data-act="add-res">${icon('user-plus')}Add resident</button></div></div>
      <section class="card card-flush"><div class="table-wrap"><table class="table"><thead><tr><th>Resident</th><th>Serial</th><th>Phone</th><th>House</th><th>Position</th><th>Balance</th><th class="right"></th></tr></thead><tbody>
      ${S.residents.map((r) => html`<tr><td><span class="row"><span class="avatar" style="border-radius:50%">${initials(r.name)}</span><b>${r.name}</b></span></td><td class="mono"><b>${r.serial}</b></td><td>${r.phone}</td><td>${r.house} · ${avName(r.avenue)}</td>
        <td>${r.positions.length ? html`<span class="pos-tag" style="--office:${OFFICES[POSITIONS[r.positions[0]].office].tone}">${icon('crown')}${r.positions.map(positionLabel).join(', ')}</span>` : html`<button class="link-btn" data-lead="${r.id}">Make leader</button>`}</td>
        <td class="mono">${money(owedBy(r.hh))}</td>
        <td class="right nowrap"><button class="btn btn-sm" data-as="${r.id}">${icon('house')}Open portal</button></td></tr>`)}
      </tbody></table></div></section>`);
  };

  const appoint = (rid = '', preset = '') => {
    formModal({ title: 'Appoint a leader', size: 'md', submitLabel: 'Appoint', values: { rid, pos: preset || 'treasurer' },
      fields: [{ name: 'rid', label: 'Resident', type: 'select', required: true, options: S.residents.map((r) => [r.id, `${r.name} · House ${r.house}, ${avName(r.avenue)}`]) }, { name: 'pos', label: 'Position', type: 'select', required: true, options: POSITION_LIST.map((p) => [p.id, `${p.label} (${OFFICES[p.office].name})`]) }],
      onSubmit: (v) => { const r = residentOf(v.rid); if (!r.positions.includes(v.pos)) r.positions.push(v.pos); log(S.me, `Appointed ${r.name} ${positionLabel(v.pos)}. A "${OFFICES[POSITIONS[v.pos].office].short}" tab appeared in their portal`, 'Administrator'); save(); toast(`${r.name} is now ${positionLabel(v.pos)}. Open their portal to see the new tab.`); draw(); } });
  };

  const leaders = (o) => {
    mount(o, html`<div class="page-head"><div><h1><span class="page-icon">${icon('crown')}</span>Estate leaders</h1><p class="lede">Each position opens an office. The leader gets a tab in their resident portal that switches straight to it, and sees only what that office needs.</p></div><div class="row"><button class="btn btn-primary" data-act="appoint">${icon('user-plus')}Appoint a leader</button></div></div>
      <div class="leader-grid">${POSITION_LIST.map((p) => { const holders = S.residents.filter((r) => r.positions.includes(p.id)); return html`<section class="leader-card" style="--office:${OFFICES[p.office].tone}"><header>${icon(OFFICES[p.office].icon)}<div><b>${p.label}</b><small>${OFFICES[p.office].name}</small></div></header>
        ${holders.length ? holders.map((r) => html`<div class="leader-row"><span class="avatar">${initials(r.name)}</span><div><b>${r.name}</b><small>House ${r.house} · ${avName(r.avenue)}</small></div><button class="btn btn-sm" data-as="${r.id}">${icon('house')}Portal</button></div>`) : html`<p class="muted small leader-empty">Vacant · <button class="link-btn" data-appoint="${p.id}">appoint someone</button></p>`}</section>`; })}</div>`);
  };

  const notices = (o) => {
    mount(o, html`<div class="page-head"><div><h1><span class="page-icon">${icon('megaphone')}</span>Notices</h1><p class="lede">Post a notice: it appears in every resident's portal at once.</p></div><div class="row"><button class="btn btn-primary" data-act="notice">${icon('plus')}New notice</button></div></div>
      <div class="dm-notices">${S.notices.map((n) => html`<article class="card"><h3>${n.title}</h3><p>${n.body}</p><small class="muted">${n.by} · ${fmtDateTime(n.at)}</small></article>`)}</div>`);
  };

  // Resident portal (view as any resident)
  const portal = (o) => {
    const r = residentOf(as) || S.residents[1] || S.residents[0]; as = r.id;
    const mine = S.payments.filter((p) => p.hh === r.hh).sort((a, b) => b.createdAt - a.createdAt);
    const bills = S.bills.filter((b) => b.hh === r.hh).sort((a, b) => b.period.localeCompare(a.period) || a.type.localeCompare(b.type));
    const offices = [...new Set(r.positions.map((p) => POSITIONS[p].office))];
    mount(o, html`
      <div class="dm-viewas">${icon('eye')}<span>Viewing the portal as</span><select class="select" data-viewas>${S.residents.map((x) => html`<option value="${x.id}" ${x.id === r.id ? 'selected' : ''}>${x.name} · House ${x.house}, ${avName(x.avenue)}${x.positions.length ? ` · ${x.positions.map(positionLabel).join(', ')}` : ''}</option>`)}</select></div>
      <section class="dm-res-head"><span class="avatar">${initials(r.name)}</span><div><h1>Hi, ${r.name.split(' ')[0]}</h1><p>House ${r.house} · ${avName(r.avenue)} · serial <b class="mono">${r.serial}</b></p></div>
        <div class="row row-wrap">${offices.map((x) => html`<button class="btn dm-office-tab" style="--office:${OFFICES[x].tone}" data-office="${x}" data-rid="${r.id}">${icon(OFFICES[x].icon)}${OFFICES[x].short}</button>`)}<button class="btn btn-primary" data-pay="${r.id}">${icon('wallet')}Pay</button></div></section>
      ${offices.length ? alert(html`${r.name.split(' ')[0]} is <b>${r.positions.map(positionLabel).join(' and ')}</b>: the <b>${offices.map((x) => OFFICES[x].short).join(' / ')}</b> tab above switches straight to that office, no second sign-in. On the real system they can also sign in at <span class="mono">/admin/${offices[0]}</span> with their serial, phone and an SMS code.`, 'info', 'crown') : ''}
      <div class="kpi-band">
        <div class="kpi dark"><small>${icon('wallet')}Balance now</small><b>${money(owedBy(r.hh))}</b><span>${owedBy(r.hh) ? 'Tap Pay any time' : 'All paid up'}</span></div>
        <div class="kpi" style="--k:#FFF0E2"><small>${icon('hourglass')}Under review</small><b>${mine.filter((p) => p.status === 'pending').length}</b><span>With the treasurer</span></div>
        <div class="kpi" style="--k:#E3F4EC"><small>${icon('receipt')}Receipts</small><b>${mine.filter((p) => p.status === 'confirmed').length}</b><span>Approved payments</span></div>
      </div>
      <div class="grid grid-2">
        <section class="card card-flush"><div class="card-head" style="padding:14px 16px 0"><h3>${icon('calendar-days')}Levies</h3></div><div class="table-wrap"><table class="table"><thead><tr><th>Month</th><th>Levy</th><th class="right">Amount</th><th class="right">Paid</th><th>Status</th></tr></thead><tbody>
          ${bills.map((b) => html`<tr><td>${monthName(b.period)}</td><td>${b.label}</td><td class="right mono">${money(b.amount)}</td><td class="right mono">${money(b.paid)}</td><td>${badge(b.paid >= b.amount ? 'Paid' : b.paid ? 'Part paid' : 'Unpaid', b.paid >= b.amount ? 'ok' : b.paid ? 'warn' : 'bad')}</td></tr>`)}</tbody></table></div></section>
        <section class="card card-flush"><div class="card-head" style="padding:14px 16px 0"><h3>${icon('hand-coins')}Payments & receipts</h3></div>${mine.length ? html`<div class="table-wrap"><table class="table"><thead><tr><th>Sent</th><th>Levy</th><th>Code</th><th class="right">Amount</th><th>Status</th></tr></thead><tbody>
          ${mine.map((p) => html`<tr><td>${fmtDate(p.createdAt)}</td><td>${p.levyLabel}</td><td class="mono small">${p.ref}</td><td class="right mono">${money(p.amount)}</td><td>${p.status === 'confirmed' ? html`<button class="link-btn" data-receipt="${p.id}">${icon('receipt')} ${p.receiptNo}</button>` : p.status === 'rejected' ? badge('Not approved', 'bad') : badge(p.recon?.state === 'match' ? 'On the statement' : 'Under review', p.recon?.state === 'match' ? 'ok' : 'warn')}</td></tr>`)}</tbody></table></div>` : html`<div style="padding:16px">${empty({ icon: 'hand-coins', title: 'No payments yet' })}</div>`}</section>
      </div>
      <div class="grid grid-2 mt">
        <section class="card"><div class="card-head"><h3>${icon('megaphone')}Notices</h3></div>${S.notices.slice(0, 3).map((n) => html`<div class="dm-note"><b>${n.title}</b><p>${n.body}</p><small class="muted">${fmtDate(n.at)}</small></div>`)}</section>
        <section class="card"><div class="card-head"><h3>${icon('id-card')}Visitors</h3><button class="btn btn-sm" data-pass="${r.id}">${icon('plus')}Visitor pass</button></div>
          ${S.passes.filter((v) => v.rid === r.id).slice(0, 4).map((v) => html`<div class="dm-note"><b>${v.guest}</b> <span class="mono">${v.code}</span> ${badge(v.status, v.status === 'inside' ? 'ok' : 'mute')}<small class="muted"> · ${fmtDate(v.date)}</small></div>`)}
          ${S.passes.some((v) => v.rid === r.id) ? '' : html`<p class="muted small">Expecting a guest? Create a pass: the gate checks them in by code.</p>`}</section>
      </div>`);
  };

  const payModal = (r) => {
    const choices = [['estate', `Estate levy · owing ${money(owedBy(r.hh, 'estate'))}`], ...(S.estate.avenueLevy ? [['avenue', `${avName(r.avenue)} levy · owing ${money(owedBy(r.hh, 'avenue'))}`]] : [])];
    const items = [{ levy: 'estate', amount: owedBy(r.hh, 'estate') || S.estate.levy, ref: code(), proofs: [] }];
    const m = openModal({ title: 'Pay levies', size: 'md', body: html`<p class="small muted">Pay to <b>${S.estate.bank.name}</b>, account <b class="mono">${S.estate.bank.account}</b>, reference <b class="mono">${r.serial}</b>. Then tell us here. <i>(Demo: we filled in a made-up payment code for you.)</i></p><div data-items></div><button class="btn btn-block mt" data-more>${icon('plus')}Add another payment</button><div class="pay-total"><span>Total to review</span><b data-total></b></div>`,
      foot: html`<button class="btn" data-close>Cancel</button><button class="btn btn-primary" data-send>${icon('send')}Submit for review</button>` });
    const box = $('[data-items]', m.el);
    const drawItems = () => {
      mount(box, items.map((it, i) => html`<section class="pay-item" data-i="${i}"><header><span class="pay-n">${i + 1}</span><b>Payment ${i + 1}</b>${items.length > 1 ? html`<button class="icon-btn" data-drop="${i}">${icon('x')}</button>` : ''}</header>
        <div class="field"><label>Which levy are you paying?</label><select class="select" data-k="levy">${choices.map(([k, l]) => html`<option value="${k}" ${k === it.levy ? 'selected' : ''}>${l}</option>`)}</select></div>
        <div class="form-grid"><div class="field span-6"><label>Amount paid (KES)</label><input class="input" type="number" data-k="amount" value="${it.amount}"></div><div class="field span-6"><label>Payment code</label><input class="input mono" data-k="ref" value="${it.ref}" maxlength="14"></div></div>
        <div class="shots">${it.proofs.map((u, k) => html`<span class="shot"><img src="${u}" alt=""><button type="button" data-unshot="${i}:${k}">${icon('x')}</button></span>`)}<button type="button" class="shot add" data-shot="${i}">${icon('image-plus')}<span>${it.proofs.length ? 'Add more' : 'Screenshots (optional)'}</span></button></div></section>`));
      $('[data-total]', m.el).textContent = money(sum(items, (x) => Number(x.amount) || 0));
    };
    drawItems();
    box.addEventListener('input', (e) => { const f = e.target.closest('[data-k]'); if (!f || f.dataset.k === 'levy') return; const it = items[Number(f.closest('[data-i]').dataset.i)]; it[f.dataset.k] = f.dataset.k === 'ref' ? f.value.toUpperCase().replace(/[^A-Z0-9]/g, '') : f.value; $('[data-total]', m.el).textContent = money(sum(items, (x) => Number(x.amount) || 0)); });
    box.addEventListener('change', (e) => { const f = e.target.closest('[data-k="levy"]'); if (f) { const it = items[Number(f.closest('[data-i]').dataset.i)]; it.levy = f.value; it.amount = owedBy(r.hh, f.value) || (f.value === 'avenue' ? S.estate.avenueLevy : S.estate.levy); drawItems(); } });
    m.el.addEventListener('click', async (e) => {
      if (e.target.closest('[data-more]')) { items.push({ levy: S.estate.avenueLevy ? 'avenue' : 'estate', amount: S.estate.avenueLevy || S.estate.levy, ref: code(), proofs: [] }); drawItems(); return; }
      const d = e.target.closest('[data-drop]'); if (d) { items.splice(Number(d.dataset.drop), 1); drawItems(); return; }
      const un = e.target.closest('[data-unshot]'); if (un) { const [i, k] = un.dataset.unshot.split(':').map(Number); items[i].proofs.splice(k, 1); drawItems(); return; }
      const sh = e.target.closest('[data-shot]');
      if (sh) {
        const i = Number(sh.dataset.shot); const files = await pickFiles({ accept: 'image/*', multiple: true });
        for (const f of files.slice(0, 3 - items[i].proofs.length)) { try { const small = await shrinkImage(f, 360, 0.6); items[i].proofs.push(await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(small); })); } catch (err) { toastError(err); } }
        drawItems(); return;
      }
      if (!e.target.closest('[data-send]')) return;
      for (const it of items) if (!(Number(it.amount) > 0) || !/^[A-Z0-9]{6,14}$/.test(it.ref)) { toast('Each payment needs an amount and a payment code.', 'bad'); return; }
      if (new Set(items.map((x) => x.ref)).size !== items.length || items.some((x) => S.payments.some((p) => p.ref === x.ref && p.status !== 'rejected'))) { toast('Each payment code can be used once.', 'bad'); return; }
      for (const it of items) S.payments.push({ id: `p${id()}`, hh: r.hh, rid: r.id, payerName: r.name, house: r.house, avenue: r.avenue, levy: it.levy, levyLabel: levyLabel(it.levy), amount: Number(it.amount), ref: it.ref, proofs: it.proofs, status: 'pending', createdAt: Date.now(), mine: true });
      log(r.name, `Sent ${items.length} payment${items.length > 1 ? 's' : ''} for review: ${items.map((x) => `${levyLabel(x.levy)} ${money(x.amount)} (${x.ref})`).join(', ')}`, 'Resident');
      save();
      mount($('.modal-body', m.el), html`<div class="pay-sent"><svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24"/><path d="M15 27l7 7 15-16"/></svg><h3>Sent for review</h3><p>${items.length} payment${items.length > 1 ? 's' : ''} · <b>${money(sum(items, (x) => Number(x.amount)))}</b></p><p class="muted small">Now be the treasurer: open the Treasurer's office, get the bank statement and approve it.</p></div>`);
      mount($('.modal-foot', m.el), html`<button class="btn" data-close>Stay here</button><button class="btn btn-primary" data-close data-go-finance>${icon('landmark')}Open the Treasurer's office</button>`);
      $('[data-go-finance]', m.el).addEventListener('click', () => { rtab = 'missing'; go('finance'); });
      draw();
    });
  };

  const receipt = (p) => {
    const r = residentOf(p.rid) || {};
    const m = openModal({ title: `Receipt ${p.receiptNo}`, size: 'sm', body: html`<div class="dm-receipt"><i class="dm-crest lg">${S.estate.short}</i><h3>${S.estate.name}</h3><p class="muted small">Official receipt</p>
      <dl class="kv-mini"><dt>Receipt</dt><dd class="mono">${p.receiptNo}</dd><dt>Received from</dt><dd>${p.payerName}</dd><dt>House</dt><dd>${p.house} · ${avName(p.avenue)}</dd><dt>For</dt><dd>${p.levyLabel}</dd><dt>Payment code</dt><dd class="mono">${p.ref}</dd><dt>Amount</dt><dd><b>${money(p.amount)}</b></dd><dt>Approved</dt><dd>${fmtDateTime(p.confirmedAt)} · ${p.confirmedBy}</dd></dl></div>`,
      foot: html`<button class="btn" data-close>Close</button><button class="btn btn-primary" data-pdf>${icon('file-down')}PDF</button>` });
    $('[data-pdf]', m.el).addEventListener('click', (e) => busy(e.target.closest('button'), async () => {
      const pages = await drawDocument({ logo: false, brand: S.estate.name, title: 'Receipt', subtitle: S.estate.name, ref: p.receiptNo, meta: [['Received from', p.payerName], ['House', `${p.house} · ${avName(p.avenue)}`], ['Serial', r.serial || ''], ['Date', fmtDateTime(p.confirmedAt)]],
        table: { cols: [{ label: 'For', w: 3 }, { label: 'Payment code', w: 2 }, { label: 'Amount', w: 1.5, align: 'right' }], rows: [[p.levyLabel, p.ref, money(p.amount)]], foot: ['', 'Total', money(p.amount)] }, stamp: 'PAID', footer: `${S.estate.name} · demo receipt by Paisley Kreatives` });
      await exportPages('pdf', pages, `${p.receiptNo}`);
    }, 'Saving'));
  };

  // Treasurer's office: review & reconcile
  const finance = (o) => {
    const t = S.residents.find((r) => r.positions.some((p) => POSITIONS[p].office === 'finance'));
    const pend = S.payments.filter((p) => p.status === 'pending');
    const st = (s) => pend.filter((p) => p.recon?.state === s);
    const ready = st('match'); const issues = [...st('amount'), ...st('duplicate')]; const waiting = pend.filter((p) => !p.recon || p.recon.state === 'missing');
    const unclaimed = S.bank.filter((l) => l.status === 'unclaimed');
    const approved = S.payments.filter((p) => p.status === 'confirmed').sort((a, b) => b.confirmedAt - a.confirmedAt);
    const rows = { ready, issues, missing: waiting, bank: unclaimed, approved }[rtab] || ready;
    mount(o, html`
      <section class="office-hero" style="--office:${OFFICES.finance.tone}"><div><span class="office-kicker">${icon('landmark')}Finance & Treasury</span><h1>${t ? `${t.name.split(' ')[0]}’s office` : 'The Treasurer’s office'}</h1><p>Residents’ payments waiting for review are checked against the bank statement. Approve what reconciles, resolve the rest, then download the remittance report.</p><span class="office-role">${icon('crown')}${t ? `${t.name} · Treasurer` : 'No treasurer yet: appoint one under Estate leaders'}</span></div><i class="dm-crest lg">${S.estate.short}</i></section>
      <div class="recon-flow">${[['upload', 'Get the statement', 'Download it, or let the bank send it'], ['scan-line', 'Codes are scanned', 'Each payment code is looked up'], ['check-check', 'Approve what matches', 'Receipts go to residents'], ['file-down', 'Send the report', 'PDF or Excel']].map(([i, tt, s], k) => html`<div><span>${k + 1}</span>${icon(i)}<b>${tt}</b><small>${s}</small></div>`)}</div>
      <div class="row row-wrap mt"><button class="btn btn-primary" data-act="bank-sim">${icon('scan-line')}Get this month’s bank statement and reconcile</button><button class="btn" data-act="bank-csv">${icon('download')}Download statement (CSV)</button><button class="btn" data-act="bank-up">${icon('upload')}Upload a statement</button><button class="btn" data-act="report">${icon('file-down')}Reconciliation report</button></div>
      <div class="stats mt">${stat({ label: 'Sent for review', value: pend.length, icon: 'inbox', hint: money(sum(pend, (p) => p.amount)) })}${stat({ label: 'Ready to approve', value: ready.length, icon: 'circle-check', tone: ready.length ? 'ok' : '', hint: money(sum(ready, (p) => p.amount)) })}${stat({ label: 'Discrepancies', value: issues.length, icon: 'triangle-alert', tone: issues.length ? 'bad' : '', hint: 'Need a decision' })}${stat({ label: 'Not on a statement', value: waiting.length, icon: 'hourglass', hint: 'Waiting for the bank' })}${stat({ label: 'Bank money nobody claimed', value: money(sum(unclaimed, (l) => l.credit)), icon: 'landmark', hint: `${unclaimed.length} line${unclaimed.length === 1 ? '' : 's'}` })}</div>
      <div class="row row-wrap mt" style="justify-content:space-between">${tabs([['ready', 'Ready to approve', ready.length], ['issues', 'Discrepancies', issues.length], ['missing', 'Not on statement', waiting.length], ['bank', 'Unclaimed bank money', unclaimed.length], ['approved', 'Approved', approved.length]], rtab)}
        ${rtab === 'ready' && ready.length ? html`<button class="btn btn-primary" data-act="approve-all">${icon('check-check')}Approve all ${ready.length} · ${money(sum(ready, (p) => p.amount))}</button>` : ''}</div>
      <div class="mt">${rtab === 'bank' ? (rows.length ? html`<section class="card card-flush"><div class="table-wrap"><table class="table"><thead><tr><th>Date</th><th>Narration</th><th class="right">Amount</th></tr></thead><tbody>${rows.map((l) => html`<tr><td>${fmtDate(l.date)}</td><td class="small">${l.description}</td><td class="right mono">${money(l.credit)}</td></tr>`)}</tbody></table></div><div class="table-foot small muted">Money that arrived but no resident sent a code for: the treasurer assigns it to the right household.</div></section>` : empty({ icon: 'landmark', title: 'Every bank credit is accounted for' }))
        : rtab === 'approved' ? (rows.length ? html`<section class="card card-flush"><div class="table-wrap"><table class="table"><thead><tr><th>Approved</th><th>Resident</th><th>Levy</th><th>Code</th><th class="right">Amount</th><th>Receipt</th></tr></thead><tbody>${rows.slice(0, 80).map((p) => html`<tr><td>${fmtDateTime(p.confirmedAt)}</td><td><b>${p.payerName}</b><br><small class="muted">House ${p.house}</small></td><td>${p.levyLabel}</td><td class="mono small">${p.ref}</td><td class="right mono">${money(p.amount)}</td><td><button class="link-btn mono" data-receipt="${p.id}">${p.receiptNo}</button></td></tr>`)}</tbody></table></div></section>` : empty({ icon: 'receipt', title: 'Nothing approved yet' }))
        : rows.length ? (rtab === 'ready' ? html`<section class="card card-flush"><div class="table-wrap"><table class="table recon-table"><thead><tr><th>Sent</th><th>Resident</th><th>Levy</th><th>Code</th><th class="right">Amount</th><th>Bank</th><th>Proof</th><th></th></tr></thead><tbody>${rows.map((p) => html`<tr class="ok-row"><td>${fmtDateTime(p.createdAt)}</td><td><b>${p.payerName}</b><br><small class="muted">House ${p.house} · ${avName(p.avenue)}</small></td><td>${p.levyLabel}</td><td class="mono"><b>${p.ref}</b></td><td class="right mono"><b>${money(p.amount)}</b></td><td class="mono">${money(p.recon.bankAmount)}</td><td>${proofs(p)}</td><td class="right"><button class="btn btn-sm btn-primary" data-approve="${p.id}">${icon('check')}Approve</button></td></tr>`)}</tbody></table></div></section>`
          : html`<div class="rc-list">${rows.map((p) => { const s = { amount: ['Amount differs', 'warn', 'triangle-alert'], duplicate: ['Code already used', 'bad', 'copy'], missing: ['Not on a statement yet', 'mute', 'hourglass'] }[p.recon?.state] || ['Waiting for a statement', 'mute', 'hourglass']; return html`<article class="rc-issue tone-${s[1]}"><div class="rc-head">${icon(s[2])}<b>${s[0]}</b><span class="muted small">${p.recon?.note || 'Get the bank statement to check it.'}</span></div>
            <div class="rc-body"><div><b>${p.payerName}</b><small class="muted">House ${p.house}</small></div><div><small class="muted">Levy</small><b>${p.levyLabel}</b></div><div><small class="muted">Code</small><b class="mono">${p.ref}</b></div><div><small class="muted">Resident says</small><b class="mono">${money(p.amount)}</b></div><div><small class="muted">Bank shows</small><b class="mono ${p.recon?.state === 'amount' ? 'text-bad' : ''}">${p.recon?.bankAmount ? money(p.recon.bankAmount) : '-'}</b></div><div>${proofs(p)}</div></div>
            <div class="rc-actions">${p.recon?.state === 'amount' ? html`<button class="btn btn-sm btn-primary" data-approve-bank="${p.id}">${icon('check')}Approve ${money(p.recon.bankAmount)} (bank amount)</button>` : ''}${p.recon?.state !== 'duplicate' ? html`<button class="btn btn-sm" data-approve="${p.id}">${icon('check')}Approve ${money(p.amount)}${p.recon?.state === 'amount' ? '' : ' anyway'}</button>` : ''}<button class="btn btn-sm btn-danger" data-reject="${p.id}">${icon('x')}Reject</button></div></article>`; })}</div>`)
        : empty({ icon: 'scan-line', title: rtab === 'ready' ? 'Nothing ready yet' : 'Nothing here', text: rtab === 'ready' ? 'Press "Get this month’s bank statement and reconcile": the codes residents sent are checked against it.' : '' })}</div>`);
  };
  const proofs = (p) => (p.proofs?.length ? html`<button class="proof-thumbs" data-proofs="${p.id}">${p.proofs.slice(0, 3).map((u) => html`<img src="${u}" alt="">`)}</button>` : html`<span class="muted small">None</span>`);

  const afterImport = (res) => {
    log(S.residents.find((r) => r.positions.includes('treasurer'))?.name || S.me, `Uploaded the bank statement: ${res.added} lines, ${res.match} ready, ${res.amount + res.duplicate} discrepancies, ${res.missing} not on the statement`, 'Treasurer');
    save(); rtab = res.match ? 'ready' : res.amount ? 'issues' : rtab; draw();
    openModal({ title: 'Statement reconciled', size: 'md', body: html`<div class="recon-result"><div class="ok">${icon('circle-check')}<b>${res.match}</b><span>ready to approve</span></div><div class="warn">${icon('triangle-alert')}<b>${res.amount + res.duplicate}</b><span>discrepancies</span></div><div class="mute">${icon('hourglass')}<b>${res.missing}</b><span>not on this statement</span></div></div><p class="small muted mt">Every payment code on the statement was looked up against what residents sent. Approve the matches in one tap; each resident sees their receipt at once.</p>` });
  };

  const report = async (format) => {
    const paid = S.payments.filter((p) => p.status === 'confirmed').sort((a, b) => a.confirmedAt - b.confirmedAt);
    const open = S.payments.filter((p) => p.status === 'pending'); const total = sum(paid, (p) => p.amount);
    const byLevy = {}; paid.forEach((p) => { byLevy[p.levyLabel] = (byLevy[p.levyLabel] || 0) + p.amount; });
    const t = S.residents.find((r) => r.positions.includes('treasurer'));
    const name = `${S.estate.short}-Remittance-${dayKey()}`;
    if (format !== 'xlsx') {
      const pages = await drawDocument({ logo: false, brand: S.estate.name, title: 'Remittance Report', subtitle: `${S.estate.name} · reconciled against the bank statement`, ref: monthName(month()),
        meta: [['Prepared by', t ? `${t.name}, Treasurer` : S.me], ['Payments approved', String(paid.length)], ['Total remitted', money(total)], ...Object.entries(byLevy).slice(0, 3).map(([k, v]) => [k, money(v)]), ['Still being resolved', `${open.length} · ${money(sum(open, (p) => p.amount))}`]],
        table: { cols: [{ label: 'Date', w: 1.3 }, { label: 'Receipt', w: 1.8 }, { label: 'House', w: 0.9 }, { label: 'Resident', w: 2.3 }, { label: 'Levy', w: 1.6 }, { label: 'Code', w: 1.6 }, { label: 'Amount', w: 1.4, align: 'right' }], rows: paid.map((p) => [fmtDate(p.confirmedAt), p.receiptNo, p.house, p.payerName, p.levyLabel, p.ref, money(p.amount)]), foot: ['', '', '', `${paid.length} payments`, '', 'Total', money(total)] },
        notes: [open.length ? `Still being resolved: ${open.length} payment(s), ${money(sum(open, (p) => p.amount))}.` : 'Every payment sent for review has been resolved.', '', 'Treasurer: ______________________      Chairperson: ______________________'],
        footer: `${S.estate.name} · Remittance report · demo by Paisley Kreatives` });
      await exportPages('pdf', pages, name);
    }
    if (format !== 'pdf') {
      const XLSX = await import('/vendor/sheetjs/xlsx.mjs');
      const wb = XLSX.utils.book_new(); const head = [[S.estate.name.toUpperCase()], ['Remittance & Reconciliation Report'], [`Prepared ${fmtDateTime(Date.now())}`], []];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([...head, ['Item', 'Value'], ['Payments approved', paid.length], ['Total remitted (KES)', total], ...Object.entries(byLevy).map(([k, v]) => [`${k} (KES)`, v]), ['Still being resolved', open.length]]), 'Summary');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([...head, ['Approved', 'Receipt', 'Avenue', 'House', 'Resident', 'Levy', 'Code', 'Amount (KES)', 'Approved by'], ...paid.map((p) => [fmtDateTime(p.confirmedAt), p.receiptNo, avName(p.avenue), p.house, p.payerName, p.levyLabel, p.ref, p.amount, p.confirmedBy]), [], ['', '', '', '', '', '', 'TOTAL', total]]), 'Approved payments');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([...head, ['Sent', 'House', 'Resident', 'Levy', 'Code', 'Amount (KES)', 'Status', 'Note'], ...open.map((p) => [fmtDateTime(p.createdAt), p.house, p.payerName, p.levyLabel, p.ref, p.amount, p.recon?.state || 'not checked', p.recon?.note || ''])]), 'Being resolved');
      saveBlob(new Blob([XLSX.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${name}.xlsx`);
    }
    log(t?.name || S.me, `Downloaded the remittance report (${format === 'both' ? 'PDF + Excel' : format.toUpperCase()})`, 'Treasurer'); save();
  };

  // Security & gate
  const security = (o) => {
    const today = S.passes.slice().sort((a, b) => b.createdAt - a.createdAt);
    const chair = S.residents.find((r) => r.positions.includes('chair_security'));
    mount(o, html`
      <section class="office-hero" style="--office:${OFFICES.security.tone}"><div><span class="office-kicker">${icon('shield-check')}Security</span><h1>The gate</h1><p>Residents create visitor passes from their portal; the gateman checks each guest in and out by code. ${chair ? `${chair.name} (Chairperson – Security) manages the gatemen and every pass.` : ''}</p></div><i class="dm-crest lg">${S.estate.short}</i></section>
      <div class="row row-wrap"><button class="btn btn-primary" data-pass="">${icon('plus')}New visitor pass</button></div>
      <div class="stats mt">${stat({ label: 'Passes', value: today.length, icon: 'id-card' })}${stat({ label: 'Inside now', value: today.filter((v) => v.status === 'inside').length, icon: 'log-in' })}${stat({ label: 'Left', value: today.filter((v) => v.status === 'left').length, icon: 'log-out' })}</div>
      <section class="card card-flush mt">${today.length ? html`<div class="table-wrap"><table class="table"><thead><tr><th>Guest</th><th>Host</th><th>Code</th><th>Status</th><th>In / out</th><th class="right"></th></tr></thead><tbody>${today.map((v) => { const r = residentOf(v.rid); return html`<tr><td><b>${v.guest}</b></td><td>${r?.name || ''}<br><small class="muted">House ${r?.house || ''}</small></td><td class="mono"><b>${v.code}</b></td><td>${badge(v.status, v.status === 'inside' ? 'ok' : v.status === 'left' ? 'mute' : 'info')}</td><td class="small">${v.inAt ? fmtDateTime(v.inAt) : '-'}${v.outAt ? html`<br>${fmtDateTime(v.outAt)}` : ''}</td><td class="right">${v.status === 'expected' ? html`<button class="btn btn-sm btn-primary" data-in="${v.id}">${icon('log-in')}Check in</button>` : v.status === 'inside' ? html`<button class="btn btn-sm" data-outp="${v.id}">${icon('log-out')}Check out</button>` : ''}</td></tr>`; })}</tbody></table></div>` : html`<div style="padding:18px">${empty({ icon: 'id-card', title: 'No passes yet', text: 'Create one: it gets a gate code like the real system.' })}</div>`}</section>`);
  };

  const logView = (o) => mount(o, html`<div class="page-head"><div><h1><span class="page-icon">${icon('history')}</span>Activity log</h1><p class="lede">Every action, by whom and when. On the real system this is permanent and the Compliance & Audit team can read it.</p></div></div><section class="card">${logList(S.log)}</section>`);

  const newPass = (rid) => formModal({ title: 'New visitor pass', size: 'sm', submitLabel: 'Create pass', values: { rid: rid || S.residents[0].id, date: dayKey() },
    fields: [{ name: 'rid', label: 'Host (resident)', type: 'select', options: S.residents.map((r) => [r.id, `${r.name} · House ${r.house}`]) }, { name: 'guest', label: 'Guest name', required: true, placeholder: 'e.g. Kevin Ouma' }, { name: 'date', label: 'Date', type: 'date', required: true }],
    onSubmit: (v) => { const c = String(Math.floor(100000 + Math.random() * 899999)); S.passes.unshift({ id: id(), rid: v.rid, guest: v.guest, date: v.date, code: c, status: 'expected', createdAt: Date.now() }); log(residentOf(v.rid).name, `Created a visitor pass for ${v.guest} (code ${c})`, 'Resident'); save(); toast(`Pass created. Gate code ${c}.`); draw(); } });

  // ── Events ──
  el.addEventListener('click', async (e) => {
    if (!S) return;
    const nav = e.target.closest('[data-view]'); if (nav) { e.preventDefault(); go(nav.dataset.view); $('.shell', el)?.classList.remove('nav-open'); return; }
    const g = e.target.closest('[data-go]'); if (g) { go(g.dataset.go); return; }
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'menu') { $('.shell', el).classList.toggle('nav-open'); return; }
    if (a === 'restart') { if (await confirmDialog({ title: 'Delete this demo estate?', text: 'Everything you created is removed from this browser. You can create a new one straight away.', confirmLabel: 'Delete and start over', danger: true })) { wipe(); setup(); } return; }
    if (a === 'appoint') { appoint(); return; }
    if (a === 'notice') { formModal({ title: 'New notice', size: 'md', submitLabel: 'Post', fields: [{ name: 'title', label: 'Title', required: true }, { name: 'body', label: 'Message', type: 'textarea', rows: 4, required: true }], onSubmit: (v) => { S.notices.unshift({ id: id(), ...v, at: Date.now(), by: S.me }); log(S.me, `Posted the notice "${v.title}" to every resident`, 'Administrator'); save(); toast('Posted. Every resident sees it in their portal.'); draw(); } }); return; }
    if (a === 'add-res') {
      formModal({ title: 'Add resident', size: 'md', submitLabel: 'Add and issue serial', values: { avenue: S.estate.avenues[0].id },
        fields: [{ name: 'name', label: 'Full name', required: true, span: 6 }, { name: 'phone', label: 'Phone', required: true, span: 6, placeholder: '07XX XXX XXX' }, { name: 'avenue', label: 'Avenue', type: 'select', span: 6, options: S.estate.avenues.map((x) => [x.id, x.name]) }, { name: 'house', label: 'House number', required: true, span: 6 }],
        onSubmit: (v) => {
          const hh = `hh${id()}`; const ini = v.name.split(/\s+/).map((w) => w[0]).join('').toUpperCase().slice(0, 2);
          const serial = `${S.estate.short}-${v.avenue.slice(2).padStart(2, '0')}-${String(v.phone).replace(/\D/g, '').slice(-2)}${ini}`;
          S.households.push({ id: hh, avenue: v.avenue, house: v.house, head: v.name });
          S.residents.push({ id: `r${id()}`, hh, name: v.name, phone: v.phone, serial, avenue: v.avenue, house: v.house, positions: [] });
          S.bills.push({ id: `${month()}_${hh}_estate`, hh, period: month(), type: 'estate', label: 'Estate levy', amount: S.estate.levy, paid: 0 });
          if (S.estate.avenueLevy) S.bills.push({ id: `${month()}_${hh}_avenue`, hh, period: month(), type: 'avenue', label: `${avName(v.avenue)} levy`, amount: S.estate.avenueLevy, paid: 0 });
          log(S.me, `Registered ${v.name} (House ${v.house}, ${avName(v.avenue)}) and issued serial ${serial}`, 'Administrator'); save();
          toast(`Serial ${serial} issued. On the real system it goes to their phone by SMS.`); draw();
        } });
      return;
    }
    if (a === 'bank-sim' || a === 'bank-csv') {
      const lines = bankStatement();
      if (a === 'bank-csv') { saveBlob(new Blob([csvOf(lines)], { type: 'text/csv' }), `${S.estate.short}-bank-statement-${dayKey()}.csv`); toast('Downloaded. Upload it with "Upload a statement" to see it reconciled.', 'info'); return; }
      busy(e.target.closest('button'), async () => { await new Promise((r) => setTimeout(r, 700)); afterImport(importLines(lines.map(([date, description, reference, debit, credit]) => ({ date, description, reference, debit: Number(debit) || 0, credit: Number(credit) || 0 })), `${S.estate.bank.name} statement ${dayKey()}`)); }, 'Reconciling');
      return;
    }
    if (a === 'bank-up') {
      const [f] = await pickFiles({ accept: '.csv,.xlsx,.xls,.pdf,.txt' }); if (!f) return;
      try { const read = await openStatement(f); if (!read) return; if (!read.lines.length) throw new Error('No statement lines were found in that file.'); afterImport(importLines(read.lines, f.name)); } catch (err) { toastError(err); }
      return;
    }
    if (a === 'report') { formModal({ title: 'Remittance & reconciliation report', size: 'sm', submitLabel: 'Download', values: { format: 'pdf' }, fields: [{ name: 'format', label: 'Format', type: 'select', options: [['pdf', 'PDF (letterhead)'], ['xlsx', 'Excel workbook'], ['both', 'Both']] }], onSubmit: (v) => report(v.format) }); return; }
    if (a === 'approve-all') {
      const ready = S.payments.filter((p) => p.status === 'pending' && p.recon?.state === 'match');
      const who = S.residents.find((r) => r.positions.includes('treasurer'));
      ready.forEach((p) => approveLocal(p, p.amount, who ? `${who.name} (Treasurer)` : S.me, Date.now(), true));
      log(who?.name || S.me, `Approved ${ready.length} payments that matched the bank statement · ${money(sum(ready, (p) => p.amount))}. Every resident got their receipt`, 'Treasurer');
      save(); toast(`Approved ${ready.length} payments. Each resident sees the receipt in their portal.`); rtab = S.payments.some((p) => p.status === 'pending' && ['amount', 'duplicate'].includes(p.recon?.state)) ? 'issues' : 'approved'; draw(); return;
    }
    const by = (attr) => { const b = e.target.closest(`[${attr}]`); return b ? b.getAttribute(attr) : null; };
    const treasurer = () => { const w = S.residents.find((r) => r.positions.includes('treasurer')); return w ? `${w.name} (Treasurer)` : S.me; };
    let v;
    if ((v = by('data-tab'))) { rtab = v; draw(); return; }
    if ((v = by('data-approve'))) { approveLocal(S.payments.find((p) => p.id === v), S.payments.find((p) => p.id === v).amount, treasurer()); save(); toast('Approved. Receipt issued.'); draw(); return; }
    if ((v = by('data-approve-bank'))) { const p = S.payments.find((x) => x.id === v); approveLocal(p, p.recon.bankAmount, treasurer()); save(); toast(`Approved at the bank amount, ${money(p.recon.bankAmount)}.`); draw(); return; }
    if ((v = by('data-reject'))) { const p = S.payments.find((x) => x.id === v); formModal({ title: 'Reject payment', size: 'sm', submitLabel: 'Reject', values: { reason: p.recon?.state === 'missing' ? 'Not found on the estate bank statement.' : 'The amount does not match the bank.' }, fields: [{ name: 'reason', label: 'Reason (the resident sees this)', required: true }], onSubmit: (x) => { p.status = 'rejected'; p.failReason = x.reason; const l = S.bank.find((b) => b.claimedBy === p.id); if (l) { l.status = 'unclaimed'; l.claimedBy = null; } log(treasurer(), `Rejected ${money(p.amount)} from ${p.payerName} (${p.ref}): ${x.reason}`, 'Treasurer'); save(); draw(); } }); return; }
    if ((v = by('data-proofs'))) { const p = S.payments.find((x) => x.id === v); openModal({ title: `${p.payerName} · ${p.ref}`, size: 'md', body: html`<div class="proof-gallery">${p.proofs.map((u) => html`<img src="${u}" alt="">`)}</div>` }); return; }
    if ((v = by('data-receipt'))) { receipt(S.payments.find((p) => p.id === v)); return; }
    if ((v = by('data-as'))) { go('portal', v); return; }
    if ((v = by('data-lead'))) { appoint(v); return; }
    if ((v = by('data-appoint'))) { appoint('', v); return; }
    if ((v = by('data-pay'))) { payModal(residentOf(v)); return; }
    if ((v = by('data-office'))) { const r = residentOf(by('data-rid')); log(r.name, `Opened ${OFFICES[v].name} from their portal tab`, positionLabel(r.positions[0])); go(v === 'finance' ? 'finance' : v === 'security' ? 'security' : 'notices'); return; }
    const pass = e.target.closest('[data-pass]'); if (pass) { newPass(pass.dataset.pass); return; }
    if ((v = by('data-in'))) { const p = S.passes.find((x) => x.id === v); Object.assign(p, { status: 'inside', inAt: Date.now() }); log('Gateman', `Checked in ${p.guest} (code ${p.code}) for ${residentOf(p.rid)?.name}`, 'Gate'); save(); draw(); return; }
    if ((v = by('data-outp'))) { const p = S.passes.find((x) => x.id === v); Object.assign(p, { status: 'left', outAt: Date.now() }); log('Gateman', `Checked out ${p.guest}`, 'Gate'); save(); draw(); }
  });
  el.addEventListener('change', (e) => { if (e.target.matches('[data-viewas]')) { as = e.target.value; draw(); } });

  if (S) app(); else setup();
  return cleanup;
}
