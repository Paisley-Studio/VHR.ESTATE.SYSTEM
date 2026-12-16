// /join/<token>: a new resident fills in their details from the onboarding link the office sent.
// Avenue (fixed when the link is for one avenue), house number if they have one, and whether they
// are starting a new household (they become its account holder) or joining one already registered
// (spouse, child, tenant, caretaker…). Then their details, emergency contacts and cars. The form
// arrives under Access applications; once approved they get their serial number by SMS.
import { html, mount, $, $$, busy } from '../core/dom.js';
import { icon, alert, empty } from '../components/ui.js';
import { bindForm } from '../components/form.js';
import { api } from '../services/api.js';
import { content, avenueName } from '../services/content.js';
import { gate } from './gate.js';
import { formatSerial } from './signin.js';
import { consentBox, consentGiven } from '../components/consent.js';
import { TERMS_VERSION } from '../config/legal.js';
import { today } from '../core/format.js';
import { personFields, emergencyField, vehiclesField, block, readBlocks, personBody, OWNERSHIP, MEMBER_RELS } from '../components/resident-fields.js';

export default async function join({ el, params }) {
  document.title = 'Resident onboarding · Vigilance Homes';
  const [{ avenues }, link] = await Promise.all([content(), api.get(`/join/${encodeURIComponent(params.token)}`).catch((e) => ({ error: e.message }))]);
  const shell = (body, title = 'Resident onboarding', lede = '') => gate({
    wide: true,
    headline: 'Welcome to Vigilance Homes.',
    copy: 'Tell the estate office who you are and where you live. Once they confirm it you get your own serial number to sign in to the resident portal.',
    points: [['clipboard-list', 'A few minutes to fill in'], ['user-check', 'The office confirms your details'], ['bell', 'Your serial number by SMS'], ['key-round', 'Pay levies, chat with your avenue and more']],
    title, lede, body,
  });
  if (link.error) { mount(el, shell(empty({ icon: 'link', title: 'This link does not work', text: link.error }), 'Resident onboarding', html`Already applied? <a href="/apply/status">Check your status</a>.`)); return; }

  const fixedAvenue = link.avenue && avenues.some((a) => a.id === link.avenue) ? link.avenue : '';
  let joining = 'new';
  const values = { avenue: fixedAvenue, house: link.house || '', ownership: 'owner', moveIn: '', relationship: '', emergency: [{}] };
  const blocks = {
    home: [
      { type: 'section', label: 'Your home' },
      fixedAvenue ? { type: 'static', label: 'Avenue', span: 6, content: html`<b>${avenueName(avenues, fixedAvenue)}</b>` } : { name: 'avenue', label: 'Avenue', type: 'select', required: true, span: 6, options: avenues.map((a) => [a.id, `${a.number}. ${a.name}`]) },
      link.house ? { type: 'static', label: 'House number', span: 6, content: html`<b>${link.house}</b>` } : { name: 'house', label: 'House number (if your home has one)', span: 6, maxlength: 12, hint: 'Leave it blank if your home has no number.' },
    ],
    new: [
      { name: 'ownership', label: 'You are the home\'s', type: 'select', span: 4, options: OWNERSHIP },
      { name: 'moveIn', label: 'Living here since', type: 'date', span: 4, max: today() },
      { name: 'ownerName', label: 'Owner\'s name (if you rent)', span: 4, maxlength: 100 },
    ],
    existing: [
      { name: 'relationship', label: 'Your relationship to the account holder', type: 'select', required: true, span: 6, options: MEMBER_RELS },
      { name: 'holderName', label: 'Account holder\'s name', required: true, span: 6, maxlength: 100 },
      { name: 'holderSerial', label: 'Their serial number (if you know it)', span: 6, placeholder: 'VHR-03-47JM' },
    ],
    person: [{ type: 'section', label: 'About you' }, ...personFields({ idRequired: true })],
    extras: [
      { type: 'section', label: 'Emergency contact' }, emergencyField({ required: true }),
      { type: 'section', label: 'Your cars' }, vehiclesField(),
      { name: 'note', label: 'Anything the office should know (optional)', type: 'textarea', rows: 3, maxlength: 600 },
    ],
  };

  mount(el, shell(html`<div data-note></div>
    <form novalidate>
      ${block('home', blocks.home, values)}
      <div class="field mt"><span class="label">Your household</span>
        <div class="seg" data-joining role="group" aria-label="Your household" style="flex-wrap:wrap">
          <button type="button" data-j="new" class="active">${icon('house')}New household: I pay the levies</button>
          <button type="button" data-j="existing">${icon('users-round')}Joining a household already registered</button>
        </div>
        <span class="hint" data-jhint></span></div>
      ${block('new', blocks.new, values)}${block('existing', blocks.existing, values, true)}
      ${block('person', blocks.person, values)}${block('extras', blocks.extras, values)}
      <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
      <p class="small muted mt">By sending this form you confirm the details are true.</p>${consentBox('join-consent')}
      <button class="btn btn-primary btn-lg btn-block mt" type="submit">${icon('send')}Send my details</button>
    </form>`, link.label || 'Resident onboarding', html`Already sent it? <a href="/apply/status">Check your status</a>.`));

  const form = $('form', el); const note = $('[data-note]', el);
  bindForm(form, Object.values(blocks).flat());
  const setJoining = (k) => {
    joining = k;
    $$('[data-j]', form).forEach((b) => b.classList.toggle('active', b.dataset.j === k));
    $('[data-block="new"]', form).hidden = k !== 'new'; $('[data-block="existing"]', form).hidden = k !== 'existing';
    $('[data-jhint]', form).textContent = k === 'new' ? 'You become the account holder of this home and receive its levy bills.' : 'For a spouse, child, relative, tenant or caretaker of a home whose account holder is already registered.';
  };
  setJoining('new');
  $('[data-joining]', form).addEventListener('click', (e) => { const b = e.target.closest('[data-j]'); if (b) setJoining(b.dataset.j); });
  const hs = $('[data-field="holderSerial"]', form);
  hs?.addEventListener('input', () => { if (hs.value.length > 2) hs.value = formatSerial(hs.value); });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const { values: v, valid } = readBlocks(form, blocks);
    if (!valid || form.website.value) return;
    if (!consentGiven(form)) { mount(note, alert('Please tick the box to accept the Terms and Conditions and acknowledge the Privacy Notice.', 'warn', 'info')); return; }
    busy($('button[type=submit]', form), async () => {
      try {
        const r = await api.post(`/join/${encodeURIComponent(params.token)}`, { ...personBody(v), joining, consent: true, termsVersion: TERMS_VERSION });
        mount($('.gate-form > div', el), html`
          <div class="success center"><span class="empty-icon" style="margin:0 auto 12px;background:#E3F4EC;color:#157A55">${icon('circle-check')}</span>
          <h1>Thank you, ${String(v.name || '').split(' ')[0]}!</h1><p class="lede">Your details are with the estate office. When they approve them you get your serial number by SMS.</p>
          <span class="ref-big">${r.ref}</span>
          <p class="muted small">Keep this reference. Check your status any time with it and your phone number.</p>
          <div class="row row-wrap mt" style="justify-content:center"><a class="btn btn-primary" href="/apply/status?ref=${r.ref}">${icon('search')}Check status</a><a class="btn" href="/">${icon('house')}Estate website</a></div></div>`);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch (err) { mount(note, alert(err.message, 'bad', 'circle-x')); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    }, 'Sending');
  });
}
