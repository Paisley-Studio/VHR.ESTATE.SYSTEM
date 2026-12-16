// Community life: field games, golf, pets and the people. Photos open in the lightbox.
import { html } from '../core/dom.js';
import { icon } from '../components/ui.js';
import { sitePage, pageHero, ctaBand } from './layout.js';

const ICONS = ['trophy', 'flag', 'paw-print', 'party-popper', 'messages-square', 'heart-handshake', 'sprout', 'siren'];

export default async function community({ el, path }) {
  const page = await sitePage(el, path, ({ site }) => { const S = site.community; return html`
    ${pageHero({ eyebrow: S.heroEyebrow, title: S.heroTitle, text: S.heroText, crumbs: [[null, 'Community']] })}
    <section class="site-sec">
      <div class="site-wrap serial-grid">
        <div class="pills reveal-left">
          ${S.photos.slice(0, 3).map(({ image: src, title: t, caption: c }, i) => html`<button class="tall t${i + 1}" data-zoom="${src}" data-title="${t}" data-caption="${c}" aria-label="${t}"><img src="${src}" alt="${t}" loading="lazy"></button>`)}
          <div class="avatars" aria-hidden="true">${['JM', 'AW', 'KO', 'NM'].map((x, i) => html`<span style="--i:${i}">${x}</span>`)}<b>+ your neighbours</b></div>
        </div>
        <div class="reveal-right">
          <span class="eyebrow">${S.eyebrow}</span>
          <h2 class="sec-title">${S.title}</h2>
          <p class="sec-text">${S.text}</p>
          <ul class="check-grid">${S.list.map((t, k) => html`<li>${icon(ICONS[k % 4])}${t}</li>`)}</ul>
          <div class="row row-wrap" style="margin-top:24px"><a class="pill pill-shine" href="/signin">${icon('messages-square')}Join my avenue group</a><a class="pill pill-outline" href="/notices">${icon('megaphone')}What's on</a></div>
        </div>
      </div>
    </section>
    <section class="site-sec tint">
      <div class="site-wrap">
        <div class="sec-head reveal"><span class="eyebrow">${S.togetherEyebrow}</span><h2>${S.togetherTitle}</h2></div>
        <div class="plat-grid">${S.cards.map(({ title: t, text: p }, k) => html`<div class="plat reveal" style="--d-delay:${(k % 4) * 0.06}s"><span class="plat-icon">${icon(ICONS[k % ICONS.length])}</span><h3>${t}</h3><p>${p}</p></div>`)}</div>
      </div>
    </section>
    ${ctaBand(S.ctaTitle, S.ctaText)}`; });
  return page.cleanup;
}
