// Community life: field games, golf, pets and the people. Photos open in the lightbox.
import { html } from '../core/dom.js';
import { icon } from '../components/ui.js';
import { sitePage, pageHero, ctaBand } from './layout.js';

const PHOTOS = [
  ['/assets/img/football.jpg', 'Weekend football', 'Children\'s league on the field every Saturday'],
  ['/assets/img/golf.jpg', 'Golf mornings', 'Residents\' golf outings and practice days'],
  ['/assets/img/cctv.jpg', 'Safe streets', 'CCTV and lit avenues after dark'],
];

export default async function community({ el, path }) {
  const page = await sitePage(el, path, () => html`
    ${pageHero({ eyebrow: 'Life at Vigilance Homes', title: 'Community', text: 'Football on the field, golf mornings, dogs on their evening walk and neighbours who look out for each other. This is what the levies, the guards and the gate are for.', crumbs: [[null, 'Community']] })}
    <section class="site-sec">
      <div class="site-wrap serial-grid">
        <div class="pills reveal-left">
          ${PHOTOS.map(([src, t, c], i) => html`<button class="tall t${i + 1}" data-zoom="${src}" data-title="${t}" data-caption="${c}" aria-label="${t}"><img src="${src}" alt="${t}" loading="lazy"></button>`)}
          <div class="avatars" aria-hidden="true">${['JM', 'AW', 'KO', 'NM'].map((x, i) => html`<span style="--i:${i}">${x}</span>`)}<b>+ your neighbours</b></div>
        </div>
        <div class="reveal-right">
          <span class="eyebrow">Weekends at VHR</span>
          <h2 class="sec-title">Where the children play and the neighbours wave</h2>
          <p class="sec-text">Saturday football on the field, golf mornings, evening walks with the dogs and avenue get-togethers. Tap a photo to see it full size.</p>
          <ul class="check-grid">${[['trophy', 'Weekend league'], ['flag', 'Golf mornings'], ['paw-print', 'Pet-friendly avenues'], ['party-popper', 'Avenue celebrations']].map(([i, t]) => html`<li>${icon(i)}${t}</li>`)}</ul>
          <div class="row row-wrap" style="margin-top:24px"><a class="pill pill-shine" href="/signin">${icon('messages-square')}Join my avenue group</a><a class="pill pill-outline" href="/notices">${icon('megaphone')}What's on</a></div>
        </div>
      </div>
    </section>
    <section class="site-sec tint">
      <div class="site-wrap">
        <div class="sec-head reveal"><span class="eyebrow">Together</span><h2>What Brings Us Together</h2></div>
        <div class="plat-grid">${[
          ['trophy', 'Field games', 'Football, athletics and family fun days on the estate field, organised by the avenues in turn.'],
          ['flag', 'Golf & leisure', 'Golf mornings and outings for residents who love the green.'],
          ['paw-print', 'Pet-friendly', 'Dogs are family too. Keep them leashed on the avenues and enjoy the evening walks together.'],
          ['party-popper', 'Celebrations', 'End-of-year parties, children\'s days and avenue get-togethers, announced in the portal.'],
          ['messages-square', 'Avenue groups', 'Every avenue chats in its own private group, and anyone can message a neighbour directly.'],
          ['heart-handshake', 'Neighbours first', 'Lost keys, a lift to school, a hand with groceries: it is all one message away.'],
          ['sprout', 'Clean & green', 'Tree planting, clean-up days and a garbage schedule everyone can see.'],
          ['siren', 'Watching out', 'Report anything suspicious in one tap; alerts reach every phone by SMS.'],
        ].map(([i, t, p], k) => html`<div class="plat reveal" style="--d-delay:${(k % 4) * 0.06}s"><span class="plat-icon">${icon(i)}</span><h3>${t}</h3><p>${p}</p></div>`)}</div>
      </div>
    </section>
    ${ctaBand('Be part of it', 'Sign in to join your avenue group, see what is coming up and meet your neighbours.')}`);
  return page.cleanup;
}
