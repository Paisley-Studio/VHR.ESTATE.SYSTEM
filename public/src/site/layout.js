// Shared chrome for every public page: header with navigation, mobile drawer, footer, back-to-top,
// scroll reveals, counters, FAQ accordions and the photo lightbox (Pamela's site system, VHR content).
import { html, mount, $, $$ } from '../core/dom.js';
import { icon } from '../components/ui.js';
import { themeIcon } from '../core/theme.js';
import { isStaff, isResident } from '../core/session.js';
import { content, safeUrl, telHref } from '../services/content.js';

const NAV = [['/', 'Home'], ['/estate', 'The estate'], ['/community', 'Community'], ['/stars', 'Our Stars'], ['/notices', 'Notices'], ['/contact', 'Contact']];

export const logo = (cls = '') => html`<a class="site-logo vhr-logo ${cls}" href="/" aria-label="Vigilance Homes Residency, home"><img class="logo-on-light" src="/assets/brand/logo-dark.png" alt="Vigilance Homes, building a better tomorrow" width="640" height="282"><img class="logo-on-dark" src="/assets/brand/logo.png" alt="" width="417" height="187"></a>`;

const isActive = (href, path) => (href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`));
const portalLink = () => (isStaff() ? ['/admin', 'Console', 'layout-dashboard'] : isResident() ? ['/portal', 'My portal', 'house'] : ['/signin', 'Resident sign-in', 'log-in']);

function header(path, estate) {
  const announce = estate.announcement?.enabled && estate.announcement.text;
  const [ph, pl, pi] = portalLink();
  return html`
    ${announce ? html`<div class="announce">${icon('megaphone')}<span>${estate.announcement.text}</span>${safeUrl(estate.announcement.link) ? html`<a href="${safeUrl(estate.announcement.link)}">Read more ${icon('arrow-right')}</a>` : ''}</div>` : ''}
    <header class="site-head ${announce ? 'with-announce' : ''}" data-head>
      <div class="site-wrap site-head-in">
        ${logo()}
        <nav class="site-nav" aria-label="Main">${NAV.map(([href, label]) => html`<a href="${href}" class="${isActive(href, path) ? 'on' : ''}">${label}</a>`)}</nav>
        <div class="site-actions">
          <button class="icon-btn site-icon" data-theme-toggle aria-label="Switch theme" title="Switch theme">${icon(themeIcon())}</button>
          <a class="site-link" href="${ph}">${icon(pi)}<span>${pl}</span></a>
          <a class="pill site-appt" href="${isResident() ? '/portal/payments?pay=1' : '/signin'}">${icon('smartphone')}Pay levies</a>
          <button class="icon-btn site-icon site-burger" data-menu aria-label="Open menu" aria-expanded="false">${icon('menu')}</button>
        </div>
      </div>
    </header>
    <div class="site-drawer" data-drawer>
      <div class="drawer-top">${logo()}<button class="icon-btn site-icon" data-menu-close aria-label="Close menu">${icon('x')}</button></div>
      ${NAV.map(([href, label]) => html`<a href="${href}" class="${isActive(href, path) ? 'on' : ''}">${label}</a>`)}
      <a href="/apply">Apply for portal access</a>
      <div class="site-drawer-cta">
        <a class="pill" href="${ph}">${icon(pi)}${pl}</a>
        <a class="pill pill-outline" href="${telHref(estate.security)}">${icon('siren')}Security: ${estate.security}</a>
        <button class="pill pill-outline install-btn" type="button" data-install>${icon('download')}Get the VHR app</button>
      </div>
    </div>`;
}

function footer(c) {
  const { estate, avenues } = c;
  return html`
    <footer class="site-foot" id="footer">
      <div class="site-wrap foot-grid">
        <div class="foot-brand">
          ${logo()}
          <p>${c.site.general.footerText} ${estate.motto}.</p>
          <a href="mailto:${estate.email}">${icon('mail')}${estate.email}</a>
          <a href="${telHref(estate.phone)}">${icon('phone')}${estate.phone}<small>Office</small></a>
          <a href="${telHref(estate.security)}">${icon('siren')}${estate.security}<small>Security 24/7</small></a>
          <span>${icon('map-pin')}${estate.location}</span>
        </div>
        <div><h6>Explore</h6><a href="/">Home</a><a href="/estate">The estate</a><a href="/estate#avenues">The ten avenues</a><a href="/community">Community life</a><a href="/stars">Our Stars · Hall of Fame</a><a href="/notices">Estate notices</a><a href="/contact">Contact the office</a></div>
        <div><h6>Residents</h6><a href="/signin">Resident sign-in</a><a href="/apply">Apply for access</a><a href="/apply/status">Application status</a><a href="/signin">Pay levies</a><a href="/signin">Report an issue</a></div>
        <div class="foot-office">
          <h6>Estate office</h6>
          <div class="fo-hours">${c.site.general.hours.map((h) => html`<p><span>${h.day}</span><b>${h.time}</b></p>`)}</div>
          <a class="pill pill-sm pill-bright" href="/signin">${icon('log-in')}Open my portal</a>
          <button class="pill pill-sm pill-outline install-btn" type="button" data-install>${icon('download')}Get the app</button>
        </div>
      </div>
      <div class="site-wrap foot-avenues">
        <h6>The avenues</h6>
        <div>${avenues.map((a) => html`<a href="/estate#avenue-${a.id}"><i class="foot-dot" style="background:${a.color}"></i>${a.name.replace(/ Avenue$/, '')}</a>`)}</div>
      </div>
      <div class="site-wrap foot-base">
        <span>© ${new Date().getFullYear()} ${estate.name}. ${estate.motto}.</span>
        <span class="foot-links"><a href="/terms">Terms</a><a href="/privacy">Privacy</a><a href="/admin/signin">Estate team sign-in</a></span>
      </div>
      <div class="site-wrap foot-credit">
        <span>${icon('heart')}${c.site.general.footerCredit}</span>
        <a class="powered" href="${estate.poweredBy?.url || '/paisley'}">Built and maintained by <b>${estate.poweredBy?.name || 'Paisley Kreatives Agency'}</b></a>
      </div>
    </footer>
    <button class="to-top" data-top aria-label="Back to top"><i class="tt-fill" aria-hidden="true"></i>${icon('arrow-up')}<small>Top</small></button>`;
}

/** A page banner for inner pages, in the style of the home hero. */
export const pageHero = ({ eyebrow, title, text, crumbs = [], aside = '' }) => html`
  <section class="page-hero">
    <div class="hero-blob" aria-hidden="true"></div>
    <div class="site-wrap page-hero-in">
      <div>
        <nav class="crumbs load-up" aria-label="Breadcrumb"><a href="/">Home</a>${crumbs.map(([href, label]) => html`<span>${icon('chevron-right')}</span>${href ? html`<a href="${href}">${label}</a>` : html`<b>${label}</b>`}`)}</nav>
        ${eyebrow ? html`<span class="eyebrow load-up" style="--d-delay:.05s">${eyebrow}</span>` : ''}
        <h1 class="load-up" style="--d-delay:.1s">${title}</h1>
        ${text ? html`<p class="load-up" style="--d-delay:.16s">${text}</p>` : ''}
      </div>
      ${aside ? html`<div class="page-hero-aside load-scale" style="--d-delay:.2s">${aside}</div>` : ''}
    </div>
  </section>`;

/** Text with line breaks where the editor typed new lines (Console → Website). */
export const nl = (text) => String(text ?? '').split('\n').map((l, i) => (i ? html`<br>${l}` : l));

let site = null; // the page being drawn's website content (Console → Website), for ctaBand()

/** Renders a full public page. `body(c)` receives the content and returns the <main> markup. */
export async function sitePage(el, path, body) {
  const c = await content();
  site = c.site;
  mount(el, html`<div class="site">${header(path, c.estate)}<main id="main">${body(c)}</main>${footer(c)}</div>`);
  if (!performance.getEntriesByName('vhr-page-shown').length) performance.mark('vhr-page-shown'); // loader replaced (speed checks)
  const root = $('.site', el);
  const subs = [];
  const on = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); subs.push(() => target.removeEventListener(type, fn, opts)); };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const head = $('[data-head]', root); const top = $('[data-top]', root);
  const onScroll = () => { const y = window.scrollY; head.classList.toggle('scrolled', y > 12); top.classList.toggle('show', y > 500); top.style.setProperty('--tt', String(Math.min(1, y / Math.max(1, document.documentElement.scrollHeight - innerHeight)))); document.documentElement.style.setProperty('--scroll', String(Math.min(1, y / 600))); };
  on(window, 'scroll', onScroll, { passive: true });
  onScroll();

  const drawer = $('[data-drawer]', root); const burger = $('[data-menu]', root);
  const setDrawer = (open) => { drawer.classList.toggle('open', open); document.body.classList.toggle('site-lock', open); burger.setAttribute('aria-expanded', String(open)); };
  on(window, 'resize', () => { if (innerWidth > 1080) setDrawer(false); });
  on(root, 'click', (e) => {
    if (e.target.closest('[data-menu]')) setDrawer(true);
    else if (e.target.closest('[data-menu-close]') || e.target.closest('.site-drawer a')) setDrawer(false);
    if (e.target.closest('[data-top]')) window.scrollTo({ top: 0, behavior: 'smooth' });
    const zoom = e.target.closest('[data-zoom]');
    if (zoom) { e.preventDefault(); lightbox($$('[data-zoom]', root), $$('[data-zoom]', root).indexOf(zoom)); }
  });

  const observe = () => {
    const reveal = new IntersectionObserver((entries) => entries.forEach((en) => en.target.classList.toggle('in', en.isIntersecting)), { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    $$('.reveal, .reveal-left, .reveal-right, .reveal-scale, .reveal-rotate', root).forEach((n) => reveal.observe(n));
    const counted = new IntersectionObserver((entries) => entries.forEach((en) => { if (en.isIntersecting) countUp(en.target, reduced); }), { threshold: 0.6 });
    $$('[data-count]', root).forEach((n) => counted.observe(n));
    subs.push(() => { reveal.disconnect(); counted.disconnect(); });
  };
  observe();
  smoothDetails(root, on);
  // The assistant loads after the page is on screen so it never delays the first paint.
  // (Not on the owners' documentation page, where it would cover the contents panel.)
  if (path === '/flow') import('./chatbot.js').then((m) => m.hideBot()).catch(() => {});
  else setTimeout(() => import('./chatbot.js').then((m) => m.mountBot(c)).catch((e) => console.warn('assistant', e)), 400);
  return { c, root, on, reduced, observe, cleanup: () => { subs.forEach((off) => off()); document.body.classList.remove('site-lock'); } };
}

/** Full-screen photo viewer with keyboard and swipe navigation. `items` are [data-zoom] elements. */
export function lightbox(items, start = 0) {
  const list = items.map((n) => ({ src: n.dataset.zoom, title: n.dataset.title || '', caption: n.dataset.caption || '' }));
  let i = start;
  const box = document.createElement('div');
  box.className = 'lightbox';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  const draw = () => mount(box, html`
    <button class="lb-btn lb-x" data-lb="close" aria-label="Close">${icon('x')}</button>
    ${list.length > 1 ? html`<button class="lb-btn lb-prev" data-lb="prev" aria-label="Previous">${icon('chevron-left')}</button><button class="lb-btn lb-next" data-lb="next" aria-label="Next">${icon('chevron-right')}</button>` : ''}
    <figure><img src="${list[i].src}" alt="${list[i].title}">${list[i].title || list.length > 1 ? html`<figcaption><b>${list[i].title}</b>${list[i].caption ? html`<span>${list[i].caption}</span>` : ''}${list.length > 1 ? html`<small>${i + 1} / ${list.length}</small>` : ''}</figcaption>` : ''}</figure>`);
  const go = (d) => { i = (i + d + list.length) % list.length; draw(); };
  const close = () => { document.removeEventListener('keydown', key); box.classList.add('closing'); setTimeout(() => box.remove(), 200); document.body.classList.remove('site-lock'); };
  const key = (e) => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); };
  box.addEventListener('click', (e) => { const b = e.target.closest('[data-lb]'); if (b) ({ close, prev: () => go(-1), next: () => go(1) })[b.dataset.lb](); else if (e.target === box) close(); });
  let x0 = null;
  box.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  box.addEventListener('touchend', (e) => { if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); x0 = null; });
  document.addEventListener('keydown', key);
  draw();
  document.body.append(box);
  document.body.classList.add('site-lock');
}

export function countUp(node, reduced) {
  const target = Number(node.dataset.count); const suffix = node.dataset.suffix || ''; const prefix = node.dataset.prefix || '';
  const fmt = (n) => `${prefix}${n.toLocaleString('en-KE')}${suffix}`;
  if (reduced || !Number.isFinite(target)) { node.textContent = fmt(target || 0); return; }
  const start = performance.now(); const dur = 1400;
  const step = (t) => {
    const p = Math.min(1, (t - start) / dur);
    node.textContent = fmt(Math.round(target * (1 - (1 - p) ** 3)));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** Closing call-to-action band. */
export const ctaBand = (title = site?.general.ctaTitle || 'Your home. Your avenue. Your estate.', text = site?.general.ctaText || 'Sign in with your serial number to pay levies, chat with your avenue and follow every shilling.') => html`
  <section class="site-wrap cta-wrap">
    <div class="cta-band reveal-scale">
      <div><h2>${title}</h2><p>${text}</p></div>
      <div class="row row-wrap"><a class="pill pill-bright pill-shine" href="/signin">${icon('log-in')}Resident sign-in</a><a class="pill pill-light" href="/apply">${icon('user-plus')}Apply for access</a></div>
    </div>
  </section>`;

/** FAQs in two columns on wide screens. */
export const faqList = (faqs) => {
  const half = Math.ceil(faqs.length / 2);
  const item = (f) => html`<details class="faq-item"><summary><span>${f.q}</span><i class="faq-sign" aria-hidden="true"></i></summary><div class="faq-body"><p>${f.a}</p></div></details>`;
  return html`<div class="faq faq-2"><div class="faq-col">${faqs.slice(0, half).map(item)}</div><div class="faq-col">${faqs.slice(half).map(item)}</div></div>`;
};

/** Smooth, unhurried open/close for <details> accordions (height + fade), one open per list. */
export function smoothDetails(root, on) {
  const DUR = 460;
  const ease = 'cubic-bezier(.33, 1, .68, 1)';
  const animate = (d, opening) => {
    const summary = d.querySelector('summary');
    d._anim?.cancel();
    const start = `${d.offsetHeight}px`;
    if (opening) d.open = true;
    const end = opening ? `${d.scrollHeight}px` : `${summary.offsetHeight + (d.offsetHeight - d.clientHeight)}px`;
    d.classList.toggle('opening', opening);
    d._closing = !opening;
    d.style.overflow = 'hidden';
    const a = d.animate({ height: [start, end] }, { duration: DUR, easing: ease });
    d._anim = a;
    a.onfinish = () => { d._anim = null; d._closing = false; d.style.overflow = ''; d.classList.remove('opening'); if (!opening) d.open = false; };
    a.oncancel = () => { d._anim = null; };
  };
  on(root, 'click', (e) => {
    const summary = e.target.closest('.faq summary');
    if (!summary) return;
    e.preventDefault();
    const d = summary.parentElement;
    const opening = !d.open || Boolean(d._closing);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { d.open = opening; return; }
    if (opening) root.querySelectorAll('.faq details[open]').forEach((o) => { if (o !== d && o.closest('.faq') === d.closest('.faq')) animate(o, false); });
    animate(d, opening);
  });
}
