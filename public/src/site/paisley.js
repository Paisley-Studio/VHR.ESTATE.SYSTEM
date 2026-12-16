// /paisley: the company that built and maintains the system ("Built and maintained by Paisley Kreatives
// Agency" in the footer). What estate management systems do, a live demo anyone can create
// (/paisley/demo), and how to reach us. No prices. Its own palette (deep green, green, red, orange) so
// it reads as the agency's page, not the estate's.
import { html } from '../core/dom.js';
import { icon } from '../components/ui.js';
import { sitePage } from './layout.js';

const EMAIL = 'info@paisleystudio.online';
const PHONES = [['+254 720 274 530', '+254720274530'], ['0115 721 877', '+254115721877']];
const mail = `mailto:${EMAIL}?subject=${encodeURIComponent('Estate management system for our estate')}`;

const FEATURES = [
  ['scan-line', 'Payments that reconcile themselves', 'Residents pay, then send the code and screenshots. Upload the bank statement and every code is checked: matches are approved in one tap, discrepancies explained, receipts issued, remittance reports in PDF and Excel.', 'wide green'],
  ['shield-check', 'Security at the gate', 'Visitor passes with QR codes, a gate app for the gatemen, guards, patrols, incidents and every visit on record.', 'img', '/assets/img/cctv.jpg'],
  ['crown', 'An office for every leader', 'Treasurer, security, secretary, development, welfare: each leader gets their own portal and sees only what their role needs.', 'dark'],
  ['messages-square', 'One place the estate talks', 'Avenue chats, notices, SMS and push notifications that reach the right people, and only them.', 'plain'],
  ['chart-column', 'Open books', 'Month-by-month statements for every home, arrears, expenses and budgets, and reports residents can open and download.', 'orange'],
  ['lock', 'Bank-grade sign-in', 'Two-step verification for the committee, serial-number sign-in for residents, every action logged.', 'plain'],
  ['globe', 'Your estate website', 'A beautiful public site: the story, the avenues, notices, the Hall of Fame and an assistant that answers questions.', 'img', '/assets/img/football.jpg'],
  ['smartphone', 'A resident app', 'Installs on any phone. Residents sign in once with their serial number, then just open it.', 'img full', '/assets/img/golf.jpg'],
];

const DEMO = [
  ['layout-dashboard', 'The admin console', 'Households, residents, levies, leaders and the activity log.'],
  ['house', 'Residents’ portals', 'Pay levies with codes and screenshots, see statements and notices.'],
  ['landmark', 'The treasurer’s office', 'Upload a bank statement, reconcile, approve and export the report.'],
  ['id-card', 'The gate', 'Create visitor passes and check guests in and out.'],
];

const STEPS = [
  ['phone', 'We talk', 'Tell us about your estate: avenues, levies, how the committee works.'],
  ['database', 'We set it up', 'Your households, registers and balances imported; leaders appointed.'],
  ['key-round', 'Residents activate', 'Each home gets a serial number by SMS and opens their portal.'],
  ['rocket', 'You run the estate', 'We host, update and support it. You just use it.'],
];

const MORE = [['building-2', 'Property & rentals'], ['graduation-cap', 'Schools'], ['stethoscope', 'Clinics'], ['hand-coins', 'SACCOs & chamas'], ['calendar-days', 'Events & tickets'], ['globe', 'Shops & websites']];

export default async function paisley({ el, path }) {
  document.title = 'Paisley Kreatives Agency · Estate management systems & more';
  const page = await sitePage(el, path, () => html`
    <div class="pk">
      <section class="pk-wrap pk-hero">
        <div class="pk-hero-card">
          <span class="pk-eyebrow"><i></i>Paisley Kreatives Agency</span>
          <h1>Estate management systems that <em>run themselves.</em></h1>
          <p>The system behind Vigilance Homes: payments that reconcile against the bank, security at the gate, an office for every leader, and one place where the whole estate talks. Built for Kenyan estates. Ready for yours.</p>
          <div class="pk-cta"><a class="pk-btn pk-btn-orange" href="/paisley/demo">${icon('wand-sparkles')}Create your demo estate</a><a class="pk-btn pk-btn-ghost" href="tel:${PHONES[0][1]}">${icon('phone')}Talk to us</a></div>
          <ul class="pk-ticks"><li>${icon('check')}Ready in a minute</li><li>${icon('check')}Admin, residents & leaders</li><li>${icon('check')}Deleted after one hour</li></ul>
          <span class="pk-dot pk-dot-r" aria-hidden="true"></span><span class="pk-dot pk-dot-o" aria-hidden="true"></span>
        </div>
        <div class="pk-hero-side">
          <figure class="pk-photo"><img src="/assets/img/golf.jpg" alt="Golf course at the estate" loading="eager"></figure>
          <div class="pk-stat"><b>60s</b><span>to your own working estate system, live in your browser</span></div>
          <figure class="pk-photo pk-photo-sm"><img src="/assets/img/cctv.jpg" alt="Security camera" loading="lazy"></figure>
        </div>
      </section>

      <section class="pk-wrap pk-sec">
        <div class="pk-demo">
          <div class="pk-demo-copy">
            <span class="pk-eyebrow light"><i></i>Try it, right now</span>
            <h2>Don’t take our word for it.<br>Build your estate.</h2>
            <p>Name your estate, choose your avenues and levy, and we build you a working system in seconds, with sample residents and payments. Open the admin console, a resident’s portal, the treasurer’s office and the gate. Pay a levy, upload a bank statement, approve, download the report. Everything is deleted after one hour.</p>
            <a class="pk-btn pk-btn-orange" href="/paisley/demo">${icon('wand-sparkles')}Create my demo estate</a>
          </div>
          <div class="pk-demo-grid">${DEMO.map(([ic, t, d], i) => html`<article style="--i:${i}"><span>${icon(ic)}</span><b>${t}</b><small>${d}</small></article>`)}</div>
        </div>
      </section>

      <section class="pk-wrap pk-sec">
        <header class="pk-head"><span class="pk-eyebrow"><i></i>What it does</span><h2>Everything an estate committee juggles, in one calm place.</h2></header>
        <div class="pk-bento">${FEATURES.map(([ic, t, d, kind, img]) => html`<article class="pk-tile ${kind}">${img ? html`<img src="${img}" alt="" loading="lazy">` : ''}<span class="pk-ic">${icon(ic)}</span><h3>${t}</h3><p>${d}</p></article>`)}</div>
      </section>

      <section class="pk-wrap pk-sec">
        <header class="pk-head"><span class="pk-eyebrow"><i></i>How an estate goes live</span><h2>From first call to running estate.</h2></header>
        <ol class="pk-steps">${STEPS.map(([ic, t, d], i) => html`<li><span class="pk-step-n">${i + 1}</span>${icon(ic)}<b>${t}</b><p>${d}</p></li>`)}</ol>
      </section>

      <section class="pk-wrap pk-sec">
        <div class="pk-cloud">
          <div><span class="pk-eyebrow"><i></i>Built on the giants’ cloud</span>
            <h2>Cloudflare and Google Firebase.</h2>
            <p>The same infrastructure that serves Anthropic, OpenAI, Discord and Shopify, chosen for its stability and reliability. Your estate’s data is encrypted in transit and at rest, every sensitive action goes through checks on the server, and committee accounts use two-step verification.</p></div>
          <ul>${[['zap', 'Fast everywhere', 'Served from data centres across the world, including Nairobi.'], ['database', 'Backed-up data', 'Google’s managed database, replicated and durable.'], ['shield-check', 'Security first', 'Two-step sign-in, role-based access, a full audit log.']].map(([ic, t, d]) => html`<li>${icon(ic)}<span><b>${t}</b><small>${d}</small></span></li>`)}</ul>
        </div>
      </section>

      <section class="pk-wrap pk-sec">
        <header class="pk-head"><span class="pk-eyebrow"><i></i>And more</span><h2>Estates are where we started.</h2><p>We build systems and websites for any organisation that runs on people, money and records.</p></header>
        <div class="pk-more">${MORE.map(([ic, t]) => html`<span>${icon(ic)}${t}</span>`)}</div>
      </section>

      <section class="pk-wrap pk-sec" id="contact">
        <div class="pk-final">
          <div>
            <span class="pk-eyebrow light"><i></i>Systems · websites · more</span>
            <h2>Let’s build yours.</h2>
            <p>Try the demo, then talk to us about your estate, or any system or website you need. Same-day response.</p>
            <a class="pk-btn pk-btn-orange" href="/paisley/demo" style="margin-top:14px">${icon('wand-sparkles')}Create my demo estate</a>
          </div>
          <div class="pk-contacts">
            <a href="${mail}">${icon('mail')}<span><small>Email</small>${EMAIL}</span></a>
            ${PHONES.map(([label, tel]) => html`<a href="tel:${tel}">${icon('phone')}<span><small>Call or WhatsApp</small>${label}</span></a>`)}
          </div>
        </div>
      </section>
    </div>`);
  // The agency's own page: not part of the estate site, so no estate footer under it.
  el.querySelector('.site > footer, .site-foot')?.remove();
  return page.cleanup;
}
