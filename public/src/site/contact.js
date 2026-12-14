// Contact: estate office, security and an enquiry form (prospective residents, visitors, suppliers).
import { html, $, busy, mount } from '../core/dom.js';
import { icon, alert } from '../components/ui.js';
import { renderFields, readForm } from '../components/form.js';
import { sitePage, pageHero, faqList } from './layout.js';
import { telHref } from '../services/content.js';
import { api } from '../services/api.js';
import { phoneRule } from '../core/format.js';

const FIELDS = [
  { name: 'name', label: 'Your name', required: true, span: 6, maxlength: 100 },
  { name: 'phone', label: 'Phone', type: 'tel', required: true, span: 6, validate: phoneRule },
  { name: 'email', label: 'Email (optional)', type: 'email', span: 6 },
  { name: 'topic', label: 'About', type: 'select', span: 6, required: true, options: [['enquiry', 'General enquiry'], ['housing', 'Buying or renting a home'], ['supplier', 'I am a service provider'], ['nomination', 'Hall of Fame nomination'], ['security', 'Security concern'], ['other', 'Other']] },
  { name: 'message', label: 'Message', type: 'textarea', rows: 5, required: true, maxlength: 2000 },
];

export default async function contact({ el, path, query = {} }) {
  const page = await sitePage(el, path, ({ estate: e, faqs }) => html`
    ${pageHero({ eyebrow: 'Get in touch', title: 'Contact the Estate', text: 'Residents: report issues from your portal so you can track them. Everyone else, the estate office replies within one working day.', crumbs: [[null, 'Contact']],
      aside: html`<div class="hours-mini"><h3>${icon('clock')}Office hours</h3><p><span>Mon – Fri</span>8:00 – 17:00</p><p><span>Saturday</span>9:00 – 13:00</p><p><span>Gate &amp; security</span>24 / 7</p></div>` })}
    <section class="site-sec" style="padding-top:12px">
      <div class="site-wrap contact-grid">
        <form class="form-card reveal-left" novalidate>
          <h2>Send a message</h2>
          <p class="lede">Questions about living here, deliveries, suppliers or anything else.</p>
          <div data-note></div>
          ${renderFields(FIELDS, FIELDS[3].options.some(([v]) => v === query.topic) ? { topic: query.topic, message: query.topic === 'nomination' ? 'I would like to nominate (name, avenue) for the Hall of Fame because…' : '' } : {})}
          <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
          <button class="pill pill-shine" type="submit" style="margin-top:18px;width:100%">${icon('send')}Send message</button>
        </form>
        <div class="contact-cards reveal-right">
          <div class="connect-card">
            <h3>${icon('heart-handshake')}Residents</h3>
            <a class="cc-row" href="/signin">${icon('wrench')}<div><b>Report an issue</b><span>Streetlights, water, roads or garbage: track it from your portal</span></div></a>
            <a class="cc-row" href="/signin">${icon('smartphone')}<div><b>Pay levies</b><span>M-Pesa from your portal, receipted instantly</span></div></a>
            <a class="cc-row" href="/apply">${icon('user-plus')}<div><b>Family or tenant access</b><span>Apply and your avenue admin confirms</span></div></a>
          </div>
          <a class="c-card" href="${telHref(e.phone)}"><span class="q-icon">${icon('phone')}</span><div><b>${e.phone}</b><span>Estate office</span></div></a>
          <a class="c-card" href="${telHref(e.security)}"><span class="q-icon">${icon('siren')}</span><div><b>${e.security}</b><span>Security, day and night</span></div></a>
          <a class="c-card" href="mailto:${e.email}"><span class="q-icon">${icon('mail')}</span><div><b>${e.email}</b><span>Replies within one working day</span></div></a>
          <a class="c-card" href="/estate"><span class="q-icon">${icon('map-pin')}</span><div><b>${e.location}</b><span>Vigilance Homes Residency</span></div></a>
        </div>
      </div>
    </section>
    <section class="site-sec tint"><div class="site-wrap"><div class="sec-head reveal"><span class="eyebrow">Questions</span><h2>Residents Ask</h2></div>${faqList(faqs)}</div></section>`);
  const form = $('form', page.root);
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const { values, valid } = readForm(form, FIELDS);
    if (!valid || form.website.value) return;
    busy($('button[type=submit]', form), async () => {
      try { await api.post('/enquiries', values); mount($('[data-note]', form), alert('Thank you. The estate office will get back to you.', 'ok', 'circle-check')); form.reset(); } catch (err) { mount($('[data-note]', form), alert(err.message, 'bad', 'circle-x')); }
    });
  });
  return page.cleanup;
}
