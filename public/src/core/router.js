// History-API router with clean URLs (/services, /book, /portal …, never .html), lazy-loaded views,
// route guards, per-view cleanup and in-page anchors (/#services works from any page).
// A view module default-exports `async (ctx) => cleanup?` and renders into ctx.el.

let routes = [];
let config = { guard: async () => null, outlet: () => document.getElementById('app'), notFound: null, after: null };
let cleanup = null;
let seq = 0;
let lastPath = null;

const compile = (path) => new RegExp(`^${path.replace(/\/:(\w+)/g, '/(?<$1>[^/]+)')}/?$`);

export function configure(list, options) {
  routes = list.map((r) => ({ ...r, re: compile(r.path) }));
  config = { ...config, ...options };
}

export function scrollToHash(hash, smooth = true) {
  if (!hash || hash === '#') return false;
  let target = null;
  try { target = document.getElementById(decodeURIComponent(hash.slice(1))); } catch { /* bad hash */ }
  if (!target) return false;
  const head = document.querySelector('[data-head]');
  window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - (head ? head.offsetHeight + 8 : 70), behavior: smooth ? 'smooth' : 'auto' });
  return true;
}

export function navigate(to, { replace = false } = {}) {
  const url = new URL(to, location.origin);
  const samePage = url.pathname.replace(/\/+$/, '') === location.pathname.replace(/\/+$/, '') && url.search === location.search;
  if (samePage && url.hash) {
    history[replace ? 'replaceState' : 'pushState']({}, '', to);
    scrollToHash(url.hash);
    return Promise.resolve();
  }
  if (to !== location.pathname + location.search + location.hash) history[replace ? 'replaceState' : 'pushState']({}, '', to);
  return render();
}

export async function render() {
  const token = ++seq;
  const path = location.pathname.replace(/\/+$/, '') || '/';
  if (path === lastPath && location.hash && scrollToHash(location.hash)) return; // back/forward within a page
  let params = {};
  const route = routes.find((r) => { const m = r.re.exec(path); if (m) params = { ...m.groups }; return Boolean(m); }) || config.notFound;

  const redirect = await config.guard(route, params);
  if (token !== seq) return;
  if (redirect) { navigate(redirect, { replace: true }); return; }

  let view;
  try {
    view = (await route.load()).default;
  } catch (e) {
    console.error('Failed to load view', e);
    view = (await config.notFound.load()).default;
  }
  if (token !== seq) return;

  if (typeof cleanup === 'function') { try { cleanup(); } catch (e) { console.error(e); } }
  cleanup = null;

  const el = await config.outlet(route);
  if (token !== seq) return;
  // The first page keeps the boot splash on screen until it renders (it replaces it via mount()).
  if (!el.querySelector(':scope > .boot')) el.innerHTML = '';
  el.classList.remove('view-enter');
  void el.offsetWidth; // restart the enter animation
  el.classList.add('view-enter');
  clearTimeout(el._enterTimer);
  el._enterTimer = setTimeout(() => el.classList.remove('view-enter'), 1400);
  window.scrollTo(0, 0);

  const ctx = {
    el, params, route, path,
    query: Object.fromEntries(new URLSearchParams(location.search)),
    base: route.base || '',
    navigate,
  };
  try {
    const result = await view(ctx);
    if (token === seq) cleanup = result; else if (typeof result === 'function') result();
  } catch (e) {
    console.error(e);
    if (token === seq) el.innerHTML = `<div class="empty" style="margin:120px auto"><h3>This page could not be loaded</h3><p>${String(e.message || e).replace(/[<>&]/g, '')}</p></div>`;
  }
  lastPath = path;
  if (location.hash) setTimeout(() => scrollToHash(location.hash, false), 60);
  config.after?.(route, path);
}

export function start() {
  window.addEventListener('popstate', render);
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest('a[href]');
    if (!a || a.target || a.hasAttribute('download')) return;
    const href = a.getAttribute('href');
    if (href.startsWith('#')) { e.preventDefault(); navigate(location.pathname + location.search + href); return; }
    if (!href.startsWith('/') || href.startsWith('//') || href.startsWith('/api/')) return;
    e.preventDefault();
    navigate(href);
  });
  return render();
}
