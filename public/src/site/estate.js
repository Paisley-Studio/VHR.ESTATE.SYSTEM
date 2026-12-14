// The estate: what it is, how the two levies work, the ten avenues (each with its own anchor) and
// security. Laid out like Pamela's About page: page hero with an "at a glance" card, a photo story,
// value cards, the avenue grid from the home page, then security and the closing band.
import { html } from '../core/dom.js';
import { icon } from '../components/ui.js';
import { sitePage, pageHero, ctaBand } from './layout.js';
import { money } from '../core/format.js';

export default async function estate({ el, path }) {
  const page = await sitePage(el, path, ({ estate: e, avenues }) => html`
    ${pageHero({ eyebrow: `${avenues.length} avenues · one family`, title: 'The Estate', text: `${e.name} is a gated, guarded residential community. Each avenue runs its own affairs through an avenue admin, and together the avenues fund and run the estate.`, crumbs: [[null, 'The estate']],
      aside: html`<div class="hours-mini"><h3>${icon('house')}At a glance</h3><p><span>Avenues</span>${avenues.length}</p><p><span>Estate levy</span>${money(e.levies.estate)} / mo</p><p><span>Avenue levy</span>Per avenue</p><p><span>Security</span>24 / 7</p></div>` })}

    <section class="site-sec" style="padding-top:12px">
      <div class="site-wrap about-grid about-story">
        <div class="about-photos reveal-left">
          <img class="ap-main" src="/assets/img/entrance.webp" alt="The Vigilance Homes gate" loading="lazy">
          <img class="ap-second" src="/assets/img/football.jpg" alt="The estate football field" loading="lazy">
          <span class="ap-badge"><b data-count="${avenues.length}">0</b><small>avenues, one community</small></span>
        </div>
        <div class="prose reveal-right">
          <span class="eyebrow">Our home</span>
          <h2 class="sec-title">Serene streets, run by the people who live on them</h2>
          <p class="sec-text">Every household belongs to two communities: its avenue and the estate. Avenues elect an admin who confirms residents, approves the avenue levy and keeps the avenue group. The estate team runs the gate, security, garbage, lighting and roads for everyone.</p>
          <ul class="check-grid">${['Gated & guarded day and night', 'Avenue admin in every avenue', 'Weekend games on the field', 'Open books for every resident'].map((t) => html`<li>${icon('circle-check')}${t}</li>`)}</ul>
          <div class="row row-wrap" style="margin-top:24px"><a class="pill pill-shine" href="/signin">${icon('log-in')}Resident sign-in</a><a class="pill pill-outline" href="/apply">${icon('user-plus')}Apply for access</a></div>
        </div>
      </div>
    </section>

    <section class="site-sec tint">
      <div class="site-wrap">
        <div class="sec-head reveal"><span class="eyebrow">How it works</span><h2>Two Levies, Full Transparency</h2></div>
        <div class="plat-grid plat-3">
          ${[['landmark', `Estate levy · ${money(e.levies.estate)}`, 'Security, garbage collection, streetlights, roads, drainage and the estate office. Confirmed by the estate treasurer.'],
            ['trees', 'Avenue levy · set per avenue', 'Some avenues run their own kitty (for example the 8th Avenue security levy). It stays with that avenue and is confirmed by its avenue admin.'],
            ['chart-column', 'Open reports', 'Every resident can open their own statement, their avenue report and the full estate report from the portal.']].map(([i, t, p], k) => html`
            <div class="plat reveal" style="--d-delay:${k * 0.08}s"><span class="plat-icon">${icon(i)}</span><h3>${t}</h3><p>${p}</p></div>`)}
        </div>
      </div>
    </section>

    <section class="site-sec" id="avenues">
      <div class="site-wrap">
        <div class="sec-head reveal"><span class="eyebrow">Ten avenues · One family</span><h2>The Avenues</h2><p class="sec-text">Each avenue has its own admin, its own group and its own levy, and together they make the estate.</p></div>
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
        <div class="about-photos reveal-left"><img class="ap-main" src="/assets/img/cctv.jpg" alt="CCTV camera" loading="lazy"><img class="ap-second" src="/assets/img/golf.jpg" alt="Estate grounds" loading="lazy"><span class="ap-badge"><b data-count="24" data-suffix="/7">0</b><small>guards, patrols and CCTV</small></span></div>
        <div class="reveal-right">
          <span class="eyebrow">Security</span>
          <h2 class="sec-title">Serene, because it is secure</h2>
          <p class="sec-text">A contracted security agency mans the gate and patrols every avenue on a published roster. Visitors are pre-registered by residents and checked in at the gate with a code; vehicles are logged in and out.</p>
          <ul class="check-grid">${['Guard shifts & patrol logs', 'Visitor codes at the gate', 'Vehicle access records', 'Incident reporting', 'SMS security alerts', 'Monthly performance review'].map((t) => html`<li>${icon('circle-check')}${t}</li>`)}</ul>
          <div class="row row-wrap" style="margin-top:24px"><a class="pill" href="tel:${e.security}">${icon('siren')}Security: ${e.security}</a></div>
        </div>
      </div>
    </section>
    ${ctaBand()}`);
  return page.cleanup;
}
