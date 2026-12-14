// "Our Stars": the VHR Hall of Fame. Residents of the estate (students, professionals, athletes,
// artists, volunteers) whose achievements the estate is proud of, published by the estate team from
// the console (/admin/stars). Only entries marked "Published" are readable by the public.
//
// Layout: page hero with a tally card → a rotating spotlight of featured stars → category filters
// and the wall of portrait cards (each opens a full story sheet) → a moving ribbon of names → how
// to nominate someone. With nothing published yet, an empty "pedestal" invites nominations.
import { html, mount, $, $$ } from '../core/dom.js';
import { icon } from '../components/ui.js';
import { sitePage, pageHero } from './layout.js';
import { content, avenueName, safeUrl, publicList } from '../services/content.js';
import { available } from '../services/firebase.js';
import { STAR_CATS } from '../config/estate.js';

const cat = (k) => STAR_CATS.find(([v]) => v === k) || STAR_CATS[STAR_CATS.length - 1];
const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const where = (avenues, s) => (s.avenue === 'former' ? 'Former resident' : s.avenue ? avenueName(avenues, s.avenue) : 'Vigilance Homes');
const excerpt = (t, n = 240) => { const s = String(t || '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n).replace(/\s+\S*$/, '')}…` : s; };

async function loadStars() {
  if (!available) return [];
  try {
    const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error('Hall of Fame: slow connection')), 1200));
    return sortStars(await Promise.race([timeout, publicList('honours', 'published')]));
  } catch (e) { console.warn(e); return []; }
}

export const sortStars = (rows) => [...rows].sort((a, b) => (b.featured === true) - (a.featured === true) || (Number(a.order) || 999) - (Number(b.order) || 999) || (Number(b.year) || 0) - (Number(a.year) || 0) || String(a.name).localeCompare(String(b.name)));

/** A portrait: the photo, or the person's initials on their category colour. */
const portrait = (s, cls = '') => {
  const [, , ic, color] = cat(s.category);
  return safeUrl(s.photo)
    ? html`<img class="${cls}" src="${safeUrl(s.photo)}" alt="${s.name}" loading="lazy">`
    : html`<span class="star-mono ${cls}" style="--c:${color}"><b>${initials(s.name)}</b>${icon(ic)}</span>`;
};

/** Everything below the hero, from a list of published stars (exported so it can be previewed). */
export function starsBody(stars, avenues) {
  const featured = stars.filter((s) => s.featured);
  const spot = featured.length ? featured : stars.slice(0, 1);
  const used = STAR_CATS.filter(([k]) => stars.some((s) => s.category === k));
  if (!stars.length) return emptyStage();
  return html`
    <section class="site-sec fame-spot-sec">
      <div class="site-wrap fame-spot" data-spot data-n="${spot.length}">
        ${spot.map((s, i) => { const [, label, ic, color] = cat(s.category); return html`
          <article class="spot-slide ${i ? '' : 'on'}" data-slide="${i}" style="--c:${color}">
            <div class="spot-art">
              <span class="spot-halo" aria-hidden="true"></span>
              <span class="spot-ring" aria-hidden="true"></span>
              <figure class="spot-frame">${portrait(s)}</figure>
              <span class="spot-medal">${icon('award')}<b>${s.featured ? 'Featured star' : 'Star'}</b></span>
              ${s.year ? html`<span class="spot-year"><small>Class of</small><b>${s.year}</b></span>` : ''}
            </div>
            <div class="spot-copy">
              <span class="spot-cat">${icon(ic)}${label}</span>
              <h2>${s.name}</h2>
              <p class="spot-head">${s.headline}</p>
              <p class="spot-meta">${icon('map-pin')}${where(avenues, s)}</p>
              ${s.story ? html`<p class="spot-story">${excerpt(s.story, 260)}</p>` : ''}
              ${s.quote ? html`<blockquote class="spot-quote">${icon('quote')}<span>${s.quote}</span></blockquote>` : ''}
              <div class="row row-wrap" style="margin-top:22px"><button class="pill pill-shine" data-open="${s.id}">${icon('book-open')}Read the full story</button>${spot.length > 1 ? html`<span class="spot-nav"><button class="spot-btn" data-spot-prev aria-label="Previous star">${icon('arrow-left')}</button><span class="spot-dots">${spot.map((_, k) => html`<i data-dot="${k}" class="${k ? '' : 'on'}"></i>`)}</span><button class="spot-btn dark" data-spot-next aria-label="Next star">${icon('arrow-right')}</button></span>` : ''}</div>
            </div>
          </article>`; })}
      </div>
    </section>

    <section class="site-sec tint" id="wall">
      <div class="site-wrap">
        <div class="sec-head reveal"><span class="eyebrow">The wall of honour</span><h2>Every Star, One Estate</h2><p class="sec-text">Tap a portrait for the full story.</p></div>
        ${used.length > 1 ? html`<div class="fame-filters reveal" role="tablist" aria-label="Filter by achievement"><button class="on" data-cat="">${icon('sparkles')}All <small>${stars.length}</small></button>${used.map(([k, label, ic]) => html`<button data-cat="${k}">${icon(ic)}${label} <small>${stars.filter((s) => s.category === k).length}</small></button>`)}</div>` : ''}
        <div class="fame-grid">${stars.map((s, i) => { const [, label, ic, color] = cat(s.category); return html`
          <button class="star-card reveal" data-open="${s.id}" data-c="${s.category}" style="--c:${color};--d-delay:${(i % 4) * 0.07}s">
            <span class="sc-photo">${portrait(s)}<span class="sc-cat">${icon(ic)}${label}</span>${s.year ? html`<span class="sc-year">${s.year}</span>` : ''}${s.featured ? html`<span class="sc-star" title="Featured">${icon('star')}</span>` : ''}</span>
            <span class="sc-body"><b>${s.name}</b><span class="sc-head">${s.headline}</span><small>${icon('map-pin')}${where(avenues, s)}</small></span>
          </button>`; })}</div>
      </div>
    </section>

    ${stars.length >= 4 ? html`<div class="fame-ribbon" aria-hidden="true"><div class="fr-track">${[...stars, ...stars].map((s) => html`<span>${icon('star')}${s.name}<small>${cat(s.category)[1]}</small></span>`)}</div></div>` : ''}

    ${nominate()}`;
}

const nominate = () => html`
  <section class="site-sec" id="nominate">
    <div class="site-wrap fame-nom">
      <div class="reveal-left">
        <span class="eyebrow">Know a star?</span>
        <h2 class="sec-title">Nominate a neighbour who made us proud</h2>
        <p class="sec-text">Top of the class, a national team call-up, a business that took off, a life spent serving others. If they live (or grew up) at Vigilance Homes, tell us about them.</p>
        <div class="row row-wrap" style="margin-top:24px"><a class="pill pill-shine" href="/contact?topic=nomination">${icon('award')}Nominate someone</a></div>
      </div>
      <ol class="fame-steps reveal-right">
        ${[['send', 'Send a nomination', 'Their name, avenue and what they achieved, through the contact form.'], ['shield-check', 'The estate verifies it', 'The estate team checks the details with the family and the avenue admin.'], ['sparkles', 'They join the wall', 'Their portrait and story are published here for the whole estate to celebrate.']].map(([i, t, p], k) => html`
          <li style="--k:${k}"><span class="fs-ic">${icon(i)}</span><div><small>Step ${k + 1}</small><b>${t}</b><p>${p}</p></div></li>`)}
      </ol>
    </div>
  </section>`;

const emptyStage = () => html`
  <section class="site-sec fame-empty">
    <div class="site-wrap">
      <div class="pedestal reveal-scale" aria-hidden="true">
        ${[['graduation-cap', 'Academics'], ['trophy', 'Sports'], ['briefcase', 'Business']].map(([i, t], k) => html`<span class="ped p${k + 1}"><span class="ped-frame">${icon(i)}</span><small>${t}</small></span>`)}
      </div>
      <div class="sec-head reveal" style="margin-top:34px"><span class="eyebrow">Coming soon</span><h2>The First Stars Are Being Chosen</h2><p class="sec-text">The estate is gathering the stories of residents who have done remarkable things. Know someone who belongs here?</p></div>
      <div class="see-all reveal"><a class="pill pill-shine" href="/contact?topic=nomination">${icon('award')}Nominate someone</a></div>
    </div>
  </section>
  ${nominate()}`;

/** Full story in a sheet over the page, with previous / next. */
function openSheet(list, start, avenues) {
  let i = start;
  const box = document.createElement('div');
  box.className = 'star-sheet';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  const draw = () => {
    const s = list[i]; const [, label, ic, color] = cat(s.category);
    mount(box, html`
      <div class="ss-card" style="--c:${color}">
        <button class="ss-x" data-ss="close" aria-label="Close">${icon('x')}</button>
        <div class="ss-art"><figure>${portrait(s)}</figure>${s.year ? html`<span class="spot-year"><small>Class of</small><b>${s.year}</b></span>` : ''}</div>
        <div class="ss-copy">
          <span class="spot-cat">${icon(ic)}${label}</span>
          <h2>${s.name}</h2>
          <p class="spot-head">${s.headline}</p>
          <p class="spot-meta">${icon('map-pin')}${where(avenues, s)}</p>
          ${s.quote ? html`<blockquote class="spot-quote">${icon('quote')}<span>${s.quote}</span></blockquote>` : ''}
          <div class="ss-story">${String(s.story || '').split(/\n{1,}/).filter(Boolean).map((p) => html`<p>${p}</p>`)}</div>
          ${safeUrl(s.link) ? html`<a class="pill pill-outline pill-sm" href="${safeUrl(s.link)}" target="_blank" rel="noopener">${icon('external-link')}Read more</a>` : ''}
          ${list.length > 1 ? html`<div class="ss-nav"><button class="spot-btn" data-ss="prev" aria-label="Previous">${icon('arrow-left')}</button><small>${i + 1} / ${list.length}</small><button class="spot-btn dark" data-ss="next" aria-label="Next">${icon('arrow-right')}</button></div>` : ''}
        </div>
      </div>`);
  };
  const go = (d) => { i = (i + d + list.length) % list.length; draw(); };
  const close = () => { document.removeEventListener('keydown', key); box.classList.add('closing'); document.body.classList.remove('site-lock'); setTimeout(() => box.remove(), 220); };
  const key = (e) => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); };
  box.addEventListener('click', (e) => { const b = e.target.closest('[data-ss]'); if (b) ({ close, prev: () => go(-1), next: () => go(1) })[b.dataset.ss](); else if (e.target === box) close(); });
  document.addEventListener('keydown', key);
  document.body.classList.add('site-lock');
  draw();
  (document.querySelector('.site') || document.body).append(box); // inside .site so the site colours apply
  $('.ss-x', box)?.focus();
}

/** Wires up the spotlight, the filters and the story sheets inside `root`. Returns a stop function. */
export function wireStars(root, stars, avenues, { on, reduced }) {
  const spot = $('[data-spot]', root);
  let timer = 0; let cur = 0;
  const slides = spot ? $$('[data-slide]', spot) : [];
  const show = (n) => {
    cur = (n + slides.length) % slides.length;
    slides.forEach((s, k) => s.classList.toggle('on', k === cur));
    $$('[data-dot]', spot).forEach((d, k) => d.classList.toggle('on', k === cur));
  };
  const cycle = () => { clearInterval(timer); if (!reduced && slides.length > 1) timer = setInterval(() => show(cur + 1), 8000); };
  cycle();
  on(root, 'click', (e) => {
    if (e.target.closest('[data-spot-next]')) { show(cur + 1); cycle(); return; }
    if (e.target.closest('[data-spot-prev]')) { show(cur - 1); cycle(); return; }
    const f = e.target.closest('[data-cat]');
    if (f) {
      $$('[data-cat]', root).forEach((b) => b.classList.toggle('on', b === f));
      $$('.star-card', root).forEach((c) => { const hit = !f.dataset.cat || c.dataset.c === f.dataset.cat; c.classList.toggle('out', !hit); });
      return;
    }
    const open = e.target.closest('[data-open]');
    if (open) {
      const visible = $$('.star-card:not(.out)', root).map((c) => c.dataset.open);
      const list = (visible.includes(open.dataset.open) ? visible : stars.map((s) => s.id)).map((id) => stars.find((s) => s.id === id)).filter(Boolean);
      openSheet(list, Math.max(0, list.findIndex((s) => s.id === open.dataset.open)), avenues);
    }
  });
  return () => clearInterval(timer);
}

export default async function stars({ el, path }) {
  const [list] = await Promise.all([loadStars(), content()]);
  let avenues = [];
  const page = await sitePage(el, path, (c) => {
    avenues = c.avenues;
    const cats = new Set(list.map((s) => s.category)).size;
    const avs = new Set(list.map((s) => s.avenue).filter((a) => a && a !== 'former')).size;
    return html`
      ${pageHero({ eyebrow: 'VHR Hall of Fame', title: html`Our <span class="hl">Stars</span>`, text: 'Students, professionals, athletes, artists and neighbours who serve: the people of Vigilance Homes whose achievements make the whole estate proud.', crumbs: [[null, 'Our Stars']],
        aside: list.length ? html`<div class="hours-mini fame-tally"><h3>${icon('award')}Hall of Fame</h3><p><span>Stars honoured</span>${list.length}</p><p><span>Fields of achievement</span>${cats}</p><p><span>Avenues represented</span>${avs}</p></div>` : '' })}
      ${starsBody(list, c.avenues)}`;
  });
  const stop = wireStars(page.root, list, avenues, page);
  return () => { stop(); page.cleanup(); };
}
