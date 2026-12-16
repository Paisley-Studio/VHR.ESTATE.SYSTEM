// The estate: what it is, how the two levies work, the ten avenues (each with its own anchor) and
// security. Laid out like Pamela's About page: page hero with an "at a glance" card, a photo story,
// value cards, the avenue grid from the home page, then security and the closing band.
import { html } from '../core/dom.js';
import { icon } from '../components/ui.js';
import { sitePage, pageHero, ctaBand } from './layout.js';
import { money } from '../core/format.js';

export default async function estate({ el, path }) {
  const page = await sitePage(el, path, ({ estate: e, avenues, site }) => { const S = site.estate; return html`
    ${pageHero({ eyebrow: S.heroEyebrow || `${avenues.length} avenues · one family`, title: S.heroTitle, text: S.heroText, crumbs: [[null, 'The estate']],
      aside: html`<div class="hours-mini"><h3>${icon('house')}At a glance</h3><p><span>Avenues</span>${avenues.length}</p><p><span>Estate levy</span>${money(e.levies.estate)} / mo</p><p><span>Avenue levy</span>Per avenue</p><p><span>Security</span>24 / 7</p></div>` })}

    <section class="site-sec" style="padding-top:12px">
      <div class="site-wrap about-grid about-story">
        <div class="about-photos reveal-left">
          <img class="ap-main" src="${S.storyImage}" alt="The Vigilance Homes gate" loading="lazy">
          <img class="ap-second" src="${S.storyImage2}" alt="The estate football field" loading="lazy">
          <span class="ap-badge"><b data-count="${avenues.length}">0</b><small>${S.storyBadge}</small></span>
        </div>
        <div class="prose reveal-right">
          <span class="eyebrow">${S.storyEyebrow}</span>
          <h2 class="sec-title">${S.storyTitle}</h2>
          <p class="sec-text">${S.storyText}</p>
          <ul class="check-grid">${S.storyList.map((t) => html`<li>${icon('circle-check')}${t}</li>`)}</ul>
          <div class="row row-wrap" style="margin-top:24px"><a class="pill pill-shine" href="/signin">${icon('log-in')}Resident sign-in</a><a class="pill pill-outline" href="/apply">${icon('user-plus')}Apply for access</a></div>
        </div>
      </div>
    </section>

    <section class="site-sec tint">
      <div class="site-wrap">
        <div class="sec-head reveal"><span class="eyebrow">${S.leviesEyebrow}</span><h2>${S.leviesTitle}</h2></div>
        <div class="plat-grid plat-3">
          ${[['landmark', `Estate levy · ${money(e.levies.estate)}`, S.estateLevyText],
            ['trees', S.avenueLevyTitle, S.avenueLevyText],
            ['chart-column', S.reportsTitle, S.reportsText]].map(([i, t, p], k) => html`
            <div class="plat reveal" style="--d-delay:${k * 0.08}s"><span class="plat-icon">${icon(i)}</span><h3>${t}</h3><p>${p}</p></div>`)}
        </div>
      </div>
    </section>

    <section class="site-sec" id="avenues">
      <div class="site-wrap">
        <div class="sec-head reveal"><span class="eyebrow">${S.avenuesEyebrow}</span><h2>${S.avenuesTitle}</h2><p class="sec-text">${S.avenuesText}</p></div>
        <div class="av-grid">${avenues.map((a, i) => html`
          <div class="av-card reveal" id="avenue-${a.id}" style="--d-delay:${(i % 5) * 0.06}s;--av:${a.color}">
            <span class="av-num">${String(a.number).padStart(2, '0')}</span>
            <span class="av-ic">${icon('trees')}</span>
            <h3>${a.name}</h3>
            <small>VHR-${String(a.number).padStart(2, '0')}-…</small>
            <span class="av-meta">${icon('messages-square')}Own group${Number(a.levy) ? ` · ${money(a.levy)} levy` : ''}</span>
          </div>`)}</div>
      </div>
    </section>

    <section class="site-sec tint" id="security">
      <div class="site-wrap about-grid">
        <div class="about-photos reveal-left"><img class="ap-main" src="${S.securityImage}" alt="CCTV camera" loading="lazy"><img class="ap-second" src="${S.securityImage2}" alt="Estate grounds" loading="lazy"><span class="ap-badge"><b data-count="24" data-suffix="/7">0</b><small>${S.securityBadge}</small></span></div>
        <div class="reveal-right">
          <span class="eyebrow">${S.securityEyebrow}</span>
          <h2 class="sec-title">${S.securityTitle}</h2>
          <p class="sec-text">${S.securityText}</p>
          <ul class="check-grid">${S.securityList.map((t) => html`<li>${icon('circle-check')}${t}</li>`)}</ul>
          <div class="row row-wrap" style="margin-top:24px"><a class="pill" href="tel:${e.security}">${icon('siren')}Security: ${e.security}</a></div>
        </div>
      </div>
    </section>
    ${ctaBand()}`; });
  return page.cleanup;
}
