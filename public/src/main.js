// Vigilance Homes Residency: application entry point and route table.
// Every page has a clean URL; Cloudflare Pages serves index.html for all of them.
import { available, startAnalytics } from './services/firebase.js';
import { initAuth, onSessionChange, authReady } from './services/auth.js';
import { content } from './services/content.js';
import { configure, start, render } from './core/router.js';
import { session, isStaff, isResident, isAdmin, isAvenueAdmin, homeFor, positions } from './core/session.js';
import { OFFICES, holdsOffice, powersIn } from './config/offices.js';
import { loadLeadership } from './services/leadership.js';
import { toggleTheme, themeIcon } from './core/theme.js';
import { icon } from './components/ui.js';
import { mount } from './core/dom.js';
import { initPwa } from './services/pwa.js';
import { applySeo } from './core/seo.js';

const site = (name) => () => import(`./site/${name}.js`);
const admin = (name) => () => import(`./admin/${name}.js`);
const portal = (name) => () => import(`./portal/${name}.js`);
const gateApp = (name = 'default') => () => import('./gate/app.js').then((m) => ({ default: m[name] }));

// area: 'portal' (residents) | 'admin' (estate team + avenue admins)
// estate: estate team only (not avenue admins) · adminOnly: estate administrators only
const routes = [
  // Public website
  { path: '/', load: site('home') },
  { path: '/estate', load: site('estate') },
  { path: '/community', load: site('community') },
  { path: '/notices', load: site('notices') },
  { path: '/stars', load: site('stars'), title: 'Our Stars · VHR Hall of Fame' },
  { path: '/flow', load: site('flow'), title: 'How the system works · Vigilance Homes' },
  { path: '/contact', load: site('contact') },
  { path: '/paisley', load: site('paisley'), title: 'Paisley Kreatives Agency · Estate management systems & more' },
  { path: '/paisley/demo', load: site('demo'), title: 'Create your demo estate · Paisley Kreatives' },
  { path: '/demo', load: site('demo'), title: 'Create your demo estate · Paisley Kreatives' },
  { path: '/privacy', load: site('legal') },
  { path: '/terms', load: site('terms') },
  { path: '/signin', load: site('signin'), guestOnly: true },
  { path: '/apply', load: site('apply') },
  { path: '/apply/status', load: site('apply-status') },
  { path: '/join/:token', load: site('join'), title: 'Resident onboarding' },
  { path: '/setup', load: site('setup'), title: 'Set up' },

  // The gate (gatemen sign in with name + phone; a pass QR code links to /g/<token>)
  { path: '/gate/signin', load: gateApp('signin'), title: 'Gate sign-in', gateDoor: true },
  { path: '/gate', load: gateApp(), title: 'Gate', gateDoor: true },
  { path: '/g/:token', load: gateApp('resolve'), title: 'Visitor pass', gateDoor: true },

  // Resident portal
  { path: '/portal', load: portal('home'), area: 'portal', nav: '', title: 'My home' },
  { path: '/portal/payments', load: portal('payments'), area: 'portal', nav: 'payments', title: 'Levies & payments' },
  { path: '/portal/receipts/:id', load: site('receipt'), area: 'portal', nav: 'payments', title: 'Receipt' },
  { path: '/portal/reports', load: portal('reports'), area: 'portal', nav: 'reports', title: 'Reports' },
  { path: '/portal/chat', load: portal('chat'), area: 'portal', nav: 'chat', title: 'Avenue chat', full: true },
  { path: '/portal/chat/:id', load: portal('chat'), area: 'portal', nav: 'chat', title: 'Avenue chat', full: true },
  { path: '/portal/notices', load: portal('notices'), area: 'portal', nav: 'notices', title: 'Notices' },
  { path: '/portal/requests', load: portal('requests'), area: 'portal', nav: 'requests', title: 'Issues & requests' },
  { path: '/portal/visitors', load: portal('visitors'), area: 'portal', nav: 'visitors', title: 'Visitors & vehicles' },
  { path: '/portal/household', load: portal('household'), area: 'portal', nav: 'household', title: 'My household' },
  { path: '/portal/directory', load: portal('directory'), area: 'portal', nav: 'directory', title: 'Neighbours' },
  { path: '/portal/profile', load: portal('profile'), area: 'portal', nav: 'profile', title: 'My profile' },
  { path: '/portal/security', load: portal('security'), area: 'portal', nav: 'security', title: 'Security' },

  // Administration (estate team and avenue admins)
  { path: '/admin/signin', load: site('team-signin'), title: 'Team sign-in', teamDoor: true },
  { path: '/admin', load: admin('dashboard'), area: 'admin', nav: '', title: 'Dashboard' },
  { path: '/admin/reports', load: admin('reports'), area: 'admin', nav: 'reports', title: 'Reports & analytics' },
  { path: '/admin/website', load: admin('website'), area: 'admin', nav: 'website', title: 'Website', adminOnly: true },
  { path: '/admin/avenues', load: admin('avenues'), area: 'admin', nav: 'avenues', title: 'Avenues', estate: true },
  { path: '/admin/households', load: admin('households'), area: 'admin', nav: 'households', title: 'Households & properties' },
  { path: '/admin/residents', load: admin('residents'), area: 'admin', nav: 'residents', title: 'Residents' },
  { path: '/admin/applications', load: admin('applications'), area: 'admin', nav: 'applications', title: 'Access applications' },
  { path: '/admin/billing', load: admin('billing'), area: 'admin', nav: 'billing', title: 'Billing & levies', estate: true },
  { path: '/admin/payments', load: admin('payments'), area: 'admin', nav: 'payments', title: 'Payments & receipts' },
  { path: '/admin/receipts/:id', load: site('receipt'), area: 'admin', nav: 'payments', title: 'Receipt' },
  { path: '/admin/bank', load: admin('bank'), area: 'admin', nav: 'bank', title: 'Bank statements', estate: true },
  { path: '/admin/arrears', load: admin('arrears'), area: 'admin', nav: 'arrears', title: 'Balances & arrears' },
  { path: '/admin/opening-balances', load: admin('opening'), area: 'admin', nav: 'opening-balances', title: 'Opening balances', estate: true },
  { path: '/admin/expenses', load: admin('finance'), area: 'admin', nav: 'expenses', title: 'Expenses & budgets' },
  { path: '/admin/security-ops', load: admin('security'), area: 'admin', nav: 'security-ops', title: 'Guards & incidents', estate: true },
  { path: '/admin/leaders', load: admin('leaders'), area: 'admin', nav: 'leaders', title: 'Estate leaders', estate: true },
  { path: '/admin/waste', load: admin('waste'), area: 'admin', nav: 'waste', title: 'Garbage & waste', estate: true },
  { path: '/admin/maintenance', load: admin('maintenance'), area: 'admin', nav: 'maintenance', title: 'Maintenance', estate: true },
  { path: '/admin/utilities', load: admin('utilities'), area: 'admin', nav: 'utilities', title: 'Utilities', estate: true },
  { path: '/admin/projects', load: admin('projects'), area: 'admin', nav: 'projects', title: 'Estate projects', estate: true },
  { path: '/admin/contractors', load: admin('contractors'), area: 'admin', nav: 'contractors', title: 'Contractors & contracts', estate: true },
  { path: '/admin/visitors', load: admin('visitors'), area: 'admin', nav: 'visitors', title: 'Visitor passes' },
  { path: '/admin/visit-records', load: admin('visit-records'), area: 'admin', nav: 'visit-records', title: 'Visit records' },
  { path: '/admin/gatemen', load: admin('gatemen'), area: 'admin', nav: 'gatemen', title: 'Gatemen', estate: true },
  { path: '/admin/complaints', load: admin('complaints'), area: 'admin', nav: 'complaints', title: 'Complaints & requests' },
  { path: '/admin/announcements', load: admin('announcements'), area: 'admin', nav: 'announcements', title: 'Announcements' },
  { path: '/admin/outbox', load: admin('outbox'), area: 'admin', nav: 'outbox', title: 'SMS outbox', estate: true },
  { path: '/admin/stars', load: admin('stars'), area: 'admin', nav: 'stars', title: 'Hall of Fame', estate: true },
  { path: '/admin/documents', load: admin('documents'), area: 'admin', nav: 'documents', title: 'Documents & records', estate: true },
  { path: '/admin/chat', load: admin('chat'), area: 'admin', nav: 'chat', title: 'Avenue chat', full: true },
  { path: '/admin/chat/:id', load: admin('chat'), area: 'admin', nav: 'chat', title: 'Avenue chat', full: true },
  { path: '/admin/team', load: admin('team'), area: 'admin', nav: 'team', title: 'Team & avenue admins', adminOnly: true },
  { path: '/admin/dataset', load: admin('dataset'), area: 'admin', nav: 'dataset', title: 'Data on show', adminOnly: true },
  { path: '/admin/settings', load: admin('settings'), area: 'admin', nav: 'settings', title: 'Estate settings', adminOnly: true },
  { path: '/admin/site-security', load: admin('security-site'), area: 'admin', nav: 'site-security', title: 'Site security', adminOnly: true },
  { path: '/admin/activity', load: admin('activity'), area: 'admin', nav: 'activity', title: 'Activity log', adminOnly: true },
  { path: '/admin/account', load: admin('account'), area: 'admin', nav: 'account', title: 'My account' },
];

// Estate leaders' offices: /admin/<office> and /admin/<office>/<page>, built from the positions the
// administrator set up (config/offices.js, loaded from the Worker). A leader who is not signed in sees the
// office sign-in (serial + phone + SMS code) at the same address. Console addresses always come first.
let officeDoor = false;
const officeView = (page) => () => (officeDoor ? import('./site/office-signin.js') : import(`./${page.module}.js`));
function officeRoutes() {
  const list = [];
  for (const [id, o] of Object.entries(OFFICES)) {
    for (const p of o.pages) list.push({ path: `/admin/${id}${p.key ? `/${p.key}` : ''}`, load: officeView(p), area: 'office', office: id, nav: p.key, area2: p.area || '', title: p.key ? p.label : o.name });
    if (o.read.includes('payments')) list.push({ path: `/admin/${id}/receipt/:id`, load: officeView({ module: 'site/receipt' }), area: 'office', office: id, nav: 'payments', area2: 'payments', title: 'Receipt' });
  }
  return list;
}
const notFound = { path: '*', load: site('not-found') };

const next = () => encodeURIComponent(location.pathname + location.search);

async function guard(route) {
  // Pages that depend on who is signed in wait for the full session; public pages render at once.
  if (route.area || route.teamDoor || route.guestOnly || route.gateDoor) { initAuth(); await authReady; }
  officeDoor = false;
  if (route.area !== 'office') session.acting = '';
  if (route.area === 'office') {
    session.acting = '';
    if (!available) return '/';
    if (session.mfaPending) return `/admin/signin?next=${next()}`;
    if (session.role === 'admin' || session.role === 'staff') return null; // the estate team opens every office
    if (isAvenueAdmin()) return '/admin';
    if (isResident() && holdsOffice(positions(), route.office)) {
      // Only the pages this leader's own positions allow (an office can hold positions with different powers).
      if (route.nav && !powersIn(positions(), route.office).pages.some((p) => p.key === route.nav || (route.area2 && p.area === route.area2))) return `/admin/${route.office}`;
      session.acting = route.office; return null;
    }
    if (route.nav) return `/admin/${route.office}`; // a page inside the office: sign in at the office door first
    officeDoor = true;
    return null;
  }
  if (route.area === 'admin') {
    if (!available || !session.user || !isStaff()) return `/admin/signin?next=${next()}`;
    if (route.adminOnly && !isAdmin()) return '/admin';
    if (route.estate && isAvenueAdmin()) return '/admin';
  }
  if (route.area === 'portal') {
    if (!available || !session.user) return `/signin?next=${next()}`;
    if (isStaff()) return '/admin';
    if (!isResident()) return '/signin';
  }
  if (route.teamDoor && isStaff()) return '/admin';
  if (route.guestOnly && session.user && session.role) return homeFor();
  return null;
}

let shellModule = null; // the portal / console layout loads only when those areas are opened
async function outlet(route) {
  // The website assistant belongs to the public site only (not the portal, console or sign-in pages).
  if (route.area || /^\/(signin|setup|apply|join|admin\/signin|paisley|demo|gate|g\/)/.test(route.path || '')) import('./site/chatbot.js').then((m) => m.hideBot()).catch(() => {});
  if (route.area && !officeDoor) { shellModule ||= await import('./components/shell.js'); return shellModule.shellOutlet(route); }
  shellModule?.destroyShell();
  return document.getElementById('app');
}

function track(route, path) {
  applySeo(path, route);
  if (route.area) return;
  startAnalytics();
}

// Theme switches on public pages and sign-in screens (the workspace shell has its own).
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-theme-toggle]');
  if (!b) return;
  toggleTheme();
  document.querySelectorAll('[data-theme-toggle]').forEach((x) => mount(x, icon(themeIcon())));
});

// Phones show tables as stacked cards: each cell carries its column name (read by the CSS).
function labelTables(root) {
  root.querySelectorAll?.('table.table:not([data-labelled])').forEach((t) => {
    const heads = [...t.querySelectorAll('thead th')].map((th) => th.textContent.trim());
    t.querySelectorAll('tbody tr').forEach((tr) => [...tr.children].forEach((td, i) => { if (heads[i] && !td.dataset.label) td.dataset.label = heads[i]; }));
    t.dataset.labelled = '1';
  });
}
new MutationObserver((list) => {
  for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1) { labelTables(n.matches?.('table') ? n.parentElement : n); }
}).observe(document.getElementById('app'), { childList: true, subtree: true });

// The loading splash: when the first page replaces it, it fades out over the page instead of vanishing.
// It stays on screen for 5 s from the moment the page opened (the page loads underneath), then fades.
(() => {
  const SHOW_MS = 5000;
  const app = document.getElementById('app');
  const splash = app?.querySelector(':scope > .boot');
  if (!splash) return;
  let gone = false;
  const leave = () => { if (gone) return; gone = true; mo.disconnect(); splash.classList.add('boot-out'); setTimeout(() => splash.remove(), 400); };
  // When the first page replaces it, put it straight back over the page (no replay of its rise-in).
  const mo = new MutationObserver(() => { if (!splash.isConnected && !gone) { splash.classList.add('boot-held'); document.body.append(splash); } });
  mo.observe(app, { childList: true });
  setTimeout(leave, Math.max(0, SHOW_MS - performance.now()));
})();

async function boot() {
  initPwa();
  content(); // start loading the estate content now, in parallel with sign-in
  // Sign-in loads at once for the portal, console and sign-in pages; on public pages just after they
  // appear, so the first paint never waits for it.
  if (/^\/(admin|portal|signin|setup|apply)/.test(location.pathname)) initAuth();
  else (window.requestIdleCallback || ((f) => setTimeout(f, 300)))(() => initAuth(), { timeout: 1500 });
  // Leadership offices: the console and portal wait for the estate's positions; public pages do not.
  const lead = loadLeadership();
  if (/^\/(admin|portal)/.test(location.pathname)) await lead;
  configure([...routes, ...officeRoutes()], { guard, outlet, notFound, after: track });
  window.addEventListener('vhr-leadership', () => configure([...routes, ...officeRoutes()], { guard, outlet, notFound, after: track }));
  // Fresher website content arrived after a saved copy was shown: redraw a public page (never a form in a portal).
  window.addEventListener('vhr-content-updated', () => { if (!/^\/(admin|portal|gate|g|signin|apply|join|setup)(\/|$)/.test(location.pathname)) render(); });
  onSessionChange(() => { if (!session.user && /^\/(admin|portal)/.test(location.pathname)) render(); });
  // A signed-in visitor on a public page: refresh once the session is known (header shows "My portal").
  authReady.then(() => { if (session.user && !/^\/(admin|portal)/.test(location.pathname)) render(); });
  await start();
  performance.mark('vhr-first-view');
  try { sessionStorage.removeItem('vhr.retried'); } catch { /* private mode */ }
}

boot().catch((e) => {
  window.__bootError = e;
  console.error('VHR failed to start:', e?.message || e?.type || e, e?.stack || JSON.stringify(e));
  // A file that failed to download (weak connection) is the usual cause: retry once, quietly.
  try { if (!sessionStorage.getItem('vhr.retried')) { sessionStorage.setItem('vhr.retried', '1'); location.reload(); return; } } catch { /* private mode */ }
  document.getElementById('app').innerHTML = '<div style="padding:3rem;font-family:sans-serif;text-align:center"><h2>Something went wrong</h2><p>Please refresh the page, or contact the estate office.</p></div>';
});
