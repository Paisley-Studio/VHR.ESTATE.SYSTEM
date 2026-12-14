// /apply: a spouse, child, relative, tenant or caretaker asks for their own portal access under a
// household. The avenue admin reviews the relationship with the account holder and confirms; the
// applicant then sees their new serial number at /apply/status (or in the household's portal).
import { html, mount, $, busy } from '../core/dom.js';
import { icon, alert } from '../components/ui.js';
import { renderFields, readForm } from '../components/form.js';
import { api } from '../services/api.js';
import { content } from '../services/content.js';
import { RELATIONSHIPS } from '../config/estate.js';
import { phoneRule } from '../core/format.js';
import { gate } from './gate.js';
import { formatSerial } from './signin.js';
import { consentBox, consentGiven } from '../components/consent.js';
import { TERMS_VERSION } from '../config/legal.js';

export default async function apply({ el, query }) {
  document.title = 'Apply for portal access · Vigilance Homes';
  const { avenues } = await content();
  const fields = [
    { type: 'section', label: 'About you' },
    { name: 'name', label: 'Full name', required: true, span: 7, maxlength: 100, autocomplete: 'name' },
    { name: 'phone', label: 'Your phone number', type: 'tel', required: true, span: 5, validate: phoneRule },
    { name: 'email', label: 'Email (optional)', type: 'email', span: 7 },
    { name: 'relationship', label: 'Relationship to the account holder', type: 'select', required: true, span: 5, options: RELATIONSHIPS.filter(([k]) => k !== 'head') },
    { type: 'section', label: 'The household' },
    { name: 'avenue', label: 'Avenue', type: 'select', required: true, span: 6, options: avenues.map((a) => [a.id, `${a.number}. ${a.name}`]) },
    { name: 'house', label: 'House / plot number', required: true, span: 6, maxlength: 20 },
    { name: 'holderSerial', label: "Account holder's serial number (if you know it)", span: 6, placeholder: 'VHR-03-47JM' },
    { name: 'holderName', label: "Account holder's name", required: true, span: 6, maxlength: 100 },
    { name: 'note', label: 'Anything the avenue admin should know', type: 'textarea', rows: 3, maxlength: 600, placeholder: 'e.g. I am the tenant from 1 November; my landlord is Mr Otieno.' },
  ];
  mount(el, gate({
    wide: true,
    headline: 'Your own key to the family portal.',
    copy: 'Family members, tenants and caretakers get their own serial number once the avenue admin confirms how you are related to the household.',
    points: [['send', 'Apply in two minutes'], ['user-check', 'Your avenue admin reviews it'], ['bell', 'Confirmation on your phone & here'], ['key-round', 'Sign in with your new serial']],
    title: 'Apply for portal access',
    lede: html`Already applied? <a href="/apply/status">Check your status</a>.`,
    body: html`<div data-note></div><form novalidate>${renderFields(fields, { avenue: query.avenue || '', relationship: query.rel || '' })}<input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true"><p class="small muted mt">By sending this application you confirm the details are true.</p>${consentBox('apply-consent')}<button class="btn btn-primary btn-lg btn-block mt" type="submit">${icon('send')}Send application</button></form>`,
  }));
  const form = $('form', el); const note = $('[data-note]', el);
  const hs = $('[data-field="holderSerial"]', form);
  hs.addEventListener('input', () => { if (hs.value.length > 2) hs.value = formatSerial(hs.value); });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const { values, valid } = readForm(form, fields);
    if (!valid || form.website.value) return;
    if (!consentGiven(form)) { mount(note, alert('Please tick the box to accept the Terms and Conditions and acknowledge the Privacy Notice.', 'warn', 'info')); return; }
    busy($('button[type=submit]', form), async () => {
      try {
        const r = await api.post('/applications', { ...values, consent: true, termsVersion: TERMS_VERSION });
        mount($('.gate-form > div', el), html`
          <div class="success center"><span class="empty-icon" style="margin:0 auto 12px;background:#E3F4EC;color:#157A55">${icon('circle-check')}</span>
          <h1>Application sent</h1><p class="lede">Your avenue admin will review it and confirm your relationship with the household.</p>
          <span class="ref-big">${r.ref}</span>
          <p class="muted small">Keep this reference. Check your status any time with it and your phone number.</p>
          <div class="row row-wrap mt" style="justify-content:center"><a class="btn btn-primary" href="/apply/status?ref=${r.ref}">${icon('search')}Check status</a><a class="btn" href="/">${icon('house')}Estate website</a></div></div>`);
      } catch (err) { mount(note, alert(err.message, 'bad', 'circle-x')); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    }, 'Sending');
  });
}
