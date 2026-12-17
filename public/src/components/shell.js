// Workspace shell for the resident portal and the administration: charcoal sidebar + top bar.
// It persists while moving between pages of the same area; only the content outlet is replaced.
import { html, mount, $, $$, actions } from '../core/dom.js';
import { session, isAdmin, isAvenueAdmin, isStaff, positions } from '../core/session.js';
import { OFFICES, officesOf, titleIn, powersIn } from '../config/offices.js';
import { fmtClock } from '../core/format.js';
import { icon, avatar } from './ui.js';
import { signOutUser } from '../services/auth.js';
import * as db from '../services/db.js';
import { navigate } from '../core/router.js';
import { toggleTheme, themeIcon, themeLabel } from '../core/theme.js';
import { AVENUES } from '../config/estate.js';
import { watchUnread } from './chat-data.js';
import { checkTerms } from './terms-gate.js';
import { initNotifications } from '../services/notify.js';
import { api } from '../services/api.js';

const AREAS = {
  portal: {
    base: '/portal',
    nav: [
      ['My home', [
        { path: '', label: 'Overview', icon: 'house' },
        { path: 'payments', label: 'Levies & payments', icon: 'wallet' },
        { path: 'reports', label: 'Reports', icon: 'chart-column' },
        { path: 'notices', label: 'Notices', icon: 'megaphone' },
      ]],
      ['Community', [
        { path: 'chat', label: 'Avenue chat', icon: 'messages-square', badge: 'chat' },
        { path: 'directory', label: 'Neighbours', icon: 'users-round' },
      ]],
      ['Services', [
        { path: 'requests', label: 'Issues & requests', icon: 'wrench' },
        { path: 'visitors', label: 'Visitors & vehicles', icon: 'car' },
      ]],
      ['Me', [
        { path: 'household', label: 'My household', icon: 'heart-handshake' },
        { path: 'profile', label: 'My profile', icon: 'user-cog' },
        { path: 'security', label: 'Security', icon: 'shield-check' },
      ]],
    ],
  },
  admin: {
    base: '/admin',
    nav: [
      ['Overview', [
        { path: '', label: 'Dashboard', icon: 'layout-dashboard' },
        { path: 'reports', label: 'Reports & analytics', icon: 'chart-column' },
      ]],
      ['Community', [
        { path: 'avenues', label: 'Avenues', icon: 'map', estate: true },
        { path: 'households', label: 'Households & properties', icon: 'house' },
        { path: 'residents', label: 'Residents', icon: 'users-round' },
        { path: 'leaders', label: 'Estate leaders', icon: 'crown', estate: true },
        { path: 'applications', label: 'Access applications', icon: 'user-check', badge: 'apps' },
        { path: 'chat', label: 'Avenue chat', icon: 'messages-square', badge: 'chat' },
      ]],
      ['Finance', [
        // The Treasury's own dashboard and review queue: the estate team does everything the Treasurer does.
        { href: '/admin/finance', label: 'Treasury dashboard', icon: 'landmark', estate: true },
        { href: '/admin/finance/reconcile', label: 'Review & reconcile', icon: 'scan-line', badge: 'review', estate: true },
        { href: '/admin/finance/guide', label: 'Finance documentation', icon: 'book-open', estate: true },
        { path: 'billing', label: 'Billing & levies', icon: 'receipt', estate: true },
        { path: 'payments', label: 'Payments & receipts', icon: 'hand-coins', badge: 'pays' },
        { path: 'bank', label: 'Bank statements', icon: 'landmark', estate: true },
        { path: 'arrears', label: 'Balances & arrears', icon: 'scale-icon' },
        { path: 'opening-balances', label: 'Opening balances', icon: 'lock', estate: true },
        { path: 'expenses', label: 'Expenses & budgets', icon: 'banknote' },
      ]],
      ['Operations', [
        { path: 'visitors', label: 'Visitor passes', icon: 'id-card' },
        { path: 'visit-records', label: 'Visit records', icon: 'book-open' },
        { path: 'gatemen', label: 'Gatemen', icon: 'shield', estate: true },
        { path: 'security-ops', label: 'Guards & incidents', icon: 'shield-check', estate: true },
        { path: 'waste', label: 'Garbage & waste', icon: 'trash-2', estate: true },
        { path: 'maintenance', label: 'Maintenance', icon: 'wrench', estate: true },
        { path: 'utilities', label: 'Utilities', icon: 'droplet', estate: true },
        { path: 'projects', label: 'Estate projects', icon: 'construction', estate: true },
        { path: 'contractors', label: 'Contractors', icon: 'hard-hat', estate: true },
      ]],
      ['Communication', [
        { path: 'complaints', label: 'Complaints & requests', icon: 'message-square', badge: 'issues' },
        { path: 'announcements', label: 'Announcements', icon: 'megaphone' },
        { path: 'stars', label: 'Hall of Fame', icon: 'award', estate: true },
        { path: 'outbox', label: 'SMS outbox', icon: 'smartphone', estate: true },
        { path: 'documents', label: 'Documents & records', icon: 'folder-open', estate: true },
      ]],
      ['Administration', [
        { path: 'website', label: 'Website', icon: 'globe', admin: true },
        { path: 'team', label: 'Team & avenue admins', icon: 'id-card-lanyard', admin: true },
        { path: 'settings', label: 'Estate settings', icon: 'settings', admin: true },
        { path: 'dataset', label: 'Data on show', icon: 'eye', admin: true },
        { path: 'site-security', label: 'Site security', icon: 'lock', admin: true },
        { path: 'activity', label: 'Activity log', icon: 'history', admin: true },
        { path: 'account', label: 'My account', icon: 'user-cog' },
      ]],
    ],
  },
};

/** What the person may do in an office: a leader gets their own positions' powers; the estate team all. */
const officePowers = (id) => (session.role === 'resident' ? powersIn(positions(), id) : { ...OFFICES[id], can: () => true });

/** The office portal's menu (config/offices.js), plus the way back. */
function officeArea(id) {
  const o = { ...OFFICES[id], pages: officePowers(id).pages };
  const back = session.role === 'resident'
    ? [{ href: '/portal', label: 'My resident portal', icon: 'house' }]
    : [{ href: '/admin', label: 'Estate console', icon: 'shield-check' }, { href: '/admin/leaders', label: 'Estate leaders', icon: 'crown' }];
  const others = session.role === 'resident' ? officesOf(positions()).filter((x) => x !== id).map((x) => ({ href: `/admin/${x}`, label: OFFICES[x].name, icon: OFFICES[x].icon })) : [];
  return { base: `/admin/${id}`, nav: [[o.name, o.pages.map((p) => ({ path: p.key, label: p.label, icon: p.icon, badge: p.badge }))], ...(others.length ? [['My other offices', others]] : []), ['Switch', back]] };
}
/** A resident's leadership offices, shown in their portal menu: one tap opens the office. */
function leadership() {
  const mine = officesOf(positions());
  return mine.length ? [['Leadership', mine.map((x) => ({ href: `/admin/${x}`, label: OFFICES[x].short, icon: OFFICES[x].icon, office: true }))]] : [];
}

// Console addresses whose page module has another name.
const CONSOLE_MODULE = { expenses: 'finance', 'security-ops': 'security' };

let current = null;
const collapsedPref = () => { try { return localStorage.getItem('vhr.side.collapsed') === '1'; } catch { return false; } };
const avName = (id) => AVENUES.find((a) => a.id === id)?.name || id;

export function destroyShell() {
  if (!current) return;
  current.subs.forEach((off) => off());
  clearInterval(current.timer);
  current = null;
}

const visible = (it) => (!it.admin || isAdmin()) && (!it.estate || !isAvenueAdmin());

function build(areaId) {
  const officeId = areaId.startsWith('office:') ? areaId.slice(7) : '';
  const area = officeId ? officeArea(officeId) : areaId === 'portal' ? { ...AREAS.portal, nav: [...AREAS.portal.nav.slice(0, 1), ...leadership(), ...AREAS.portal.nav.slice(1)] } : AREAS[areaId];
  const app = document.getElementById('app');
  const roleName = officeId && session.role === 'resident' ? titleIn(positions(), officeId) : { admin: 'Estate administrator', staff: session.member?.title || 'Estate official', avenue_admin: `${avName(session.avenue)} admin`, resident: session.serial }[session.role] || '';
  const ws = officeId ? [OFFICES[officeId].icon, 'Leadership office', OFFICES[officeId].name] : areaId === 'admin' ? ['shield-check', isAvenueAdmin() ? 'Avenue console' : 'Estate console', isAvenueAdmin() ? avName(session.avenue) : 'Administration'] : ['house', avName(session.avenue), `Hi, ${session.name.split(' ')[0]}`];
  const photo = session.profile?.photo || '';
  mount(app, html`
    <div class="shell ${collapsedPref() ? 'collapsed' : ''}">
      <aside class="side">
        <div class="side-top"><a class="side-brand" href="/"><img src="/assets/brand/mark.png" alt="Vigilance Homes crest" width="40" height="40"><div><strong>VIGILANCE</strong><span>Homes Residency</span></div></a><button class="side-close" data-action="closeMenu" aria-label="Close menu">${icon('x')}</button></div>
        <div class="side-ws ${officeId ? 'office-ws' : ''}" ${officeId ? html`style="--office:${OFFICES[officeId].tone}"` : ''}>${icon(ws[0])}<div><span>${ws[1]}</span><b>${ws[2]}</b></div></div>
        <nav class="side-nav">
          ${area.nav.map(([group, items]) => {
            const show = items.filter(visible);
            return show.length ? html`<div class="side-group">${group}</div>${show.map((it) => html`<a class="side-link ${it.office ? 'office-link' : ''}" href="${it.href || `${area.base}${it.path ? `/${it.path}` : ''}`}" ${it.href ? '' : html`data-nav="${it.path}"`} title="${it.label}">${icon(it.icon === 'scale-icon' ? 'chart-pie' : it.icon)}<span>${it.label}</span>${it.badge ? html`<b class="count hidden" data-badge="${it.badge}"></b>` : ''}</a>`)}` : '';
          })}
        </nav>
        <div class="side-foot">
          <a class="side-link" href="/">${icon('globe')}<span>Estate website</span></a>
          <button class="side-collapse" data-action="collapse" title="Collapse menu">${icon('chevrons-left')}<span>Collapse menu</span></button>
        </div>
      </aside>
      <div class="main">
        <header class="top">
          <button class="icon-btn menu-toggle" data-action="menu" aria-label="Menu">${icon('menu')}</button>
          <span class="crumb" data-crumb></span>
          <span class="grow"></span>
          ${officeId && session.role === 'resident' ? html`<a class="site-back top-pay" href="/portal">${icon('arrow-left')}<span>My portal</span></a>` : areaId === 'portal' ? html`${officesOf(positions()).slice(0, 1).map((x) => html`<a class="site-back top-office" href="/admin/${x}">${icon(OFFICES[x].icon)}<span>${OFFICES[x].short}</span></a>`)}<a class="site-back top-pay" href="/portal/payments?pay=1">${icon('wallet')}<span>Pay levies</span></a>` : html`<span class="clock" data-clock></span>`}
          <div class="pop" data-bell></div>
          <button class="icon-btn" data-action="theme" aria-label="${themeLabel()}" title="${themeLabel()}">${icon(themeIcon())}</button>
          <div class="pop">
            <button class="top-user" data-action="user">${avatar(session.name, '', photo)}<span class="who"><b>${session.name}</b><span>${roleName}</span></span></button>
          </div>
        </header>
        <main class="content" id="outlet"></main>
      </div>
      ${areaId === 'portal' ? html`<nav class="tabbar" aria-label="Quick menu">
        ${[['', 'house', 'Home'], ['payments', 'wallet', 'Pay'], ['chat', 'messages-square', 'Chat', 'chat'], ['requests', 'wrench', 'Requests'], ['profile', 'user-round', 'Me']].map(([p, ic, l, b]) => html`<a href="/portal${p ? `/${p}` : ''}" data-nav="${p}">${icon(ic)}<span>${l}</span>${b ? html`<b class="count hidden" data-badge="${b}"></b>` : ''}</a>`)}
      </nav>` : ''}
    </div>`);

  const shell = $('.shell', app);
  const subs = [];
  const closeMenus = () => $$('.menu', shell).forEach((m) => m.remove());
  const outside = (e) => { if (!e.target.closest('.pop')) closeMenus(); };
  document.addEventListener('click', outside);
  subs.push(() => document.removeEventListener('click', outside));

  subs.push(actions(shell, {
    menu: () => shell.classList.toggle('nav-open'),
    closeMenu: () => shell.classList.remove('nav-open'),
    collapse: () => { const on = shell.classList.toggle('collapsed'); try { localStorage.setItem('vhr.side.collapsed', on ? '1' : ''); } catch { /* private mode */ } },
    user: (el) => {
      const open = $('.menu', el.parentElement);
      closeMenus();
      if (open) return;
      const menu = document.createElement('div');
      menu.className = 'menu';
      mount(menu, html`
        <div style="padding:8px 12px 10px"><b>${session.name}</b><div class="small muted">${session.serial || session.email}</div></div>
        <a class="menu-item" href="${areaId === 'admin' ? '/admin/account' : '/portal/profile'}">${icon('user-cog')}${areaId === 'admin' ? 'My account' : 'My profile'}</a>
        ${session.role === 'resident' ? officesOf(positions()).map((x) => html`<a class="menu-item" href="/admin/${x}">${icon(OFFICES[x].icon)}${OFFICES[x].name}</a>`) : ''}
        ${areaId === 'portal' ? html`<a class="menu-item" href="/portal/household">${icon('heart-handshake')}My household</a><a class="menu-item" href="/portal/security">${icon('shield-check')}Security & devices</a>` : ''}
        <a class="menu-item" href="/">${icon('globe')}Estate website</a>
        <button class="menu-item" data-action="signout">${icon('log-out')}Sign out</button>`);
      el.parentElement.append(menu);
    },
    theme: (el) => { toggleTheme(); mount(el, icon(themeIcon())); el.title = themeLabel(); el.setAttribute('aria-label', themeLabel()); },
    signout: async () => {
      // This device stops receiving this person's notifications.
      try { const reg = await Promise.race([navigator.serviceWorker?.getRegistration?.(), new Promise((r) => setTimeout(r, 1500))]); const sub = await reg?.pushManager?.getSubscription(); if (sub) { await api.post('/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe(); } } catch { /* no push */ }
      try { localStorage.removeItem(`vhr.push.${session.uid}`); if (session.role === 'resident') localStorage.setItem('vhr.resident.out', '1'); } catch { /* private mode */ }
      await signOutUser(); destroyShell(); navigate('/');
    },
  }));
  shell.addEventListener('click', (e) => { if (e.target.closest('.side-link, .menu-item')) { shell.classList.remove('nav-open'); closeMenus(); } });
  // Console pages reused inside an office link to console addresses: keep the leader in their office.
  if (officeId) shell.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="/admin/"]'); if (!a || e.defaultPrevented) return;
    const url = new URL(a.href, location.origin);
    const [, , page, ...rest] = url.pathname.split('/');
    if (OFFICES[page] || page === 'signin') return;
    let to = '';
    if (page === 'receipts' && rest[0]) to = `/admin/${officeId}/receipt/${rest[0]}`;
    else { const hit = officePowers(officeId).pages.find((p) => p.module === `admin/${CONSOLE_MODULE[page] || page}`); if (hit) to = `/admin/${officeId}${hit.key ? `/${hit.key}` : ''}${url.search}`; }
    if (to) { e.preventDefault(); navigate(to); }
  });
  // Phones: tapping the dimmed area beside the menu, or Escape, closes it.
  shell.addEventListener('click', (e) => { if (e.target === shell && shell.classList.contains('nav-open')) shell.classList.remove('nav-open'); });
  const esc = (e) => { if (e.key === 'Escape') shell.classList.remove('nav-open'); };
  document.addEventListener('keydown', esc); subs.push(() => document.removeEventListener('keydown', esc));

  const badge = (name, n) => $$(`[data-badge="${name}"]`, shell).forEach((b) => { b.textContent = n > 99 ? '99+' : n; b.classList.toggle('hidden', !n); });
  let timer = 0;
  const quiet = () => {};
  if (!officeId) subs.push(watchUnread((n) => badge('chat', n)));
  subs.push(initNotifications(shell));
  if (areaId === 'admin' && isStaff() && !session.acting) {
    const av = isAvenueAdmin() ? [['avenue', '==', session.avenue]] : [];
    subs.push(db.watch('applications', { where: [...av, ['status', '==', 'pending']] }, (r) => badge('apps', r.length), quiet));
    subs.push(db.watch('payments', { where: [...av, ['status', '==', 'pending']] }, (r) => badge('pays', r.filter((p) => !isAvenueAdmin() || p.scope === 'avenue').length), quiet));
    subs.push(db.watch('complaints', { where: [...av, ['status', 'in', ['open', 'escalated']]] }, (r) => badge('issues', r.length), quiet));
    const tick = () => { const c = $('[data-clock]', shell); if (c) c.textContent = fmtClock(new Date()); };
    tick(); timer = setInterval(tick, 20_000);
  }
  if ((officeId && officePowers(officeId).pages.some((p) => p.badge === 'review')) || (areaId === 'admin' && !officeId && (isAdmin() || session.role === 'staff'))) {
    subs.push(db.watch('payments', { where: [['status', '==', 'pending']], limit: 1500 }, (r) => badge('review', r.length), quiet));
  }
  // Presence: residents and staff mark themselves "online" while the workspace is open.
  const beat = () => { if (!document.hidden) db.touchPresence?.().catch?.(() => {}); };
  beat(); const presence = setInterval(beat, 60_000);
  subs.push(() => clearInterval(presence));
  current = { id: areaId, uid: session.uid, shell, subs, timer };
}

/** Returns the content outlet for a portal/admin route, (re)building the shell when needed. */
export function shellOutlet(route) {
  const areaId = route.area === 'office' ? `office:${route.office}` : route.area;
  if (!current || current.id !== areaId || current.uid !== session.uid || !document.body.contains(current.shell)) {
    destroyShell();
    build(areaId);
    checkTerms();
  }
  $$('[data-nav]', current.shell).forEach((a) => a.classList.toggle('active', a.dataset.nav === route.nav));
  $('[data-crumb]', current.shell).textContent = route.title;
  current.shell.classList.toggle('full-view', Boolean(route.full));
  // In an office, a page the position may only view (or not delete in) hides those buttons; the Worker
  // refuses the action either way.
  if (route.area === 'office') {
    const pw = officePowers(route.office); const page = pw.pages.find((p) => p.key === route.nav);
    const ar = page?.area || route.area2 || '';
    current.shell.dataset.canEdit = !ar || pw.can(ar, 'edit') ? '1' : '0';
    current.shell.dataset.canDel = !ar || pw.can(ar, 'delete') ? '1' : '0';
  } else { delete current.shell.dataset.canEdit; delete current.shell.dataset.canDel; }
  document.title = `${route.title} · VHR ${route.area === 'admin' ? 'console' : route.area === 'office' ? OFFICES[route.office].short : 'portal'}`;
  // A fresh content element for every page: listeners the previous page put on it go with it.
  const old = $('#outlet', current.shell);
  const fresh = old.cloneNode(false);
  old.replaceWith(fresh);
  return fresh;
}
