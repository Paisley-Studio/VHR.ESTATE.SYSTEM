// /join/<token>: a new resident fills in their details from the onboarding link the office sent,
// one short step at a time: 1 Your home (avenue, house number if any) → 2 Your household (new, or
// joining one already registered) → 3 About you → 4 Emergency contact → 5 Cars → 6 Review & send.
// The form arrives under Access applications; once approved they get their serial number by SMS.
import { html, mount, $ } from '../core/dom.js';
import { icon, empty } from '../components/ui.js';
import { api } from '../services/api.js';
import { content, avenueName } from '../services/content.js';
import { gate } from './gate.js';
import { formatSerial } from './signin.js';
import { consentBox, consentGiven } from '../components/consent.js';
import { TERMS_VERSION } from '../config/legal.js';
import { today, fmtPhone, fmtDate } from '../core/format.js';
import { relLabel } from '../config/estate.js';
import { wizard, reviewCards } from '../components/wizard.js';
import { personFields, emergencyField, vehiclesField, personBody, OWNERSHIP, MEMBER_RELS } from '../components/resident-fields.js';

export default async function join({ el, params }) {
  const [{ avenues }, link] = await Promise.all([content(), api.get(`/join/${encodeURIComponent(params.token)}`).catch((e) => ({ error: e.message }))]);
  const shell = (body, lede = '') => gate({
    wide: true,
    headline: 'Welcome to Vigilance Homes.',
    copy: 'Tell the estate office who you are and where you live. Once they confirm it you get your own serial number to sign in to the resident portal.',
    points: [['clipboard-list', 'Six short steps'], ['user-check', 'The office confirms your details'], ['bell', 'Your serial number by SMS'], ['key-round', 'Pay levies, chat with your avenue and more']],
    title: link.label || 'Resident onboarding', lede, body,
  });
  if (link.error) { mount(el, shell(empty({ icon: 'link', title: 'This link does not work', text: link.error }), html`Already applied? <a href="/apply/status">Check your status</a>.`)); return; }

  const fixedAvenue = link.avenue && avenues.some((a) => a.id === link.avenue) ? link.avenue : '';
  const values = { avenue: fixedAvenue, house: link.house || '', joining: '', ownership: 'owner', relationship: '', emergency: [{}] };
  const first = () => String(values.name || '').split(' ')[0];

  mount(el, shell(html`<div data-host></div>`, html`Already sent your details? <a href="/apply/status">Check your status</a>.`));
  const host = $('[data-host]', el);

  const steps = [
    { key: 'home', short: 'Home', title: 'Where do you live?', lead: 'Your avenue, and your house number if your home has one.',
      fields: () => [
        fixedAvenue ? { type: 'static', label: 'Avenue', span: 6, content: html`<b>${avenueName(avenues, fixedAvenue)}</b>` } : { name: 'avenue', label: 'Avenue', type: 'select', required: true, span: 6, options: avenues.map((a) => [a.id, `${a.number}. ${a.name}`]) },
        link.house ? { type: 'static', label: 'House number', span: 6, content: html`<b>${link.house}</b>` } : { name: 'house', label: 'House number (optional)', span: 6, maxlength: 12, hint: 'Leave it blank if your home has no number.' },
      ] },
    { key: 'household', short: 'Household', title: 'Your household', lead: 'Are you registering a new household, or joining one that is already registered?',
      choice: { name: 'joining', options: [
        ['new', 'A new household', 'I am the owner or main tenant. I receive and pay the levy bills.', 'house'],
        ['existing', 'Joining a household', 'I am a spouse, child, relative, tenant or caretaker in a home that is already registered.', 'users-round'],
      ] },
      fields: (v) => (v.joining === 'new' ? [
        { name: 'ownership', label: 'You are the home\'s', type: 'select', span: 6, options: OWNERSHIP },
        { name: 'moveIn', label: 'Living here since (optional)', type: 'date', span: 6, max: today() },
        { name: 'ownerName', label: 'Owner\'s name (if you rent)', span: 12, maxlength: 100 },
      ] : v.joining === 'existing' ? [
        { name: 'relationship', label: 'Your relationship to the account holder', type: 'select', required: true, span: 12, options: MEMBER_RELS },
        { name: 'holderName', label: 'Account holder\'s name', required: true, span: 6, maxlength: 100 },
        { name: 'holderSerial', label: 'Their serial number (if you know it)', span: 6, placeholder: 'VHR-03-47JM' },
      ] : []) },
    { key: 'you', short: 'You', title: 'About you', lead: 'These go onto your resident record. Your serial number is sent to this phone.', fields: () => personFields({ idRequired: true }) },
    { key: 'contact', short: 'Emergency', title: 'Emergency contact', lead: 'Someone the estate can call if something happens and they cannot reach you.', fields: () => [emergencyField({ required: true })] },
    { key: 'cars', short: 'Cars', title: 'Your cars', lead: 'Optional. It helps the gate recognise your cars. Tap Next if you have none.',
      fields: () => [vehiclesField(), { name: 'note', label: 'Anything the office should know (optional)', type: 'textarea', rows: 2, maxlength: 600 }] },
    { key: 'review', short: 'Send', title: 'Check and send', lead: 'Check everything once. Tap Edit to change anything.',
      review: (v) => reviewCards([
        ['home', 'Home', [['Avenue', avenueName(avenues, v.avenue)], ['House number', v.house || 'None']]],
        ['household', 'Household', v.joining === 'new'
          ? [['You are', 'Account holder (new household)'], ['Occupy as', v.ownership === 'tenant' ? 'Tenant' : 'Owner'], v.ownerName ? ['Owner', v.ownerName] : null, v.moveIn ? ['Since', fmtDate(v.moveIn)] : null]
          : [['You are the', relLabel(v.relationship)], ['Account holder', v.holderName], v.holderSerial ? ['Their serial', v.holderSerial] : null]],
        ['you', 'About you', [['Name', v.name], ['Phone', fmtPhone(v.phone)], v.altPhone ? ['Other phone', fmtPhone(v.altPhone)] : null, ['ID / passport', v.idNo], ['Email', v.email]]],
        ['contact', 'Emergency', (v.emergency || []).map((x) => [x.name + (x.relation ? ` (${x.relation})` : ''), fmtPhone(x.phone) || x.phone])],
        ['cars', 'Cars', (v.vehicles || []).length ? v.vehicles.map((x) => [x.plate, [x.make, x.color].filter(Boolean).join(', ')]) : [['Cars', 'None']]],
      ]),
      after: () => html`<div class="mt">${consentBox('join-consent')}</div><input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" data-hp>` },
  ];

  wizard({
    host, steps, values, finishLabel: 'Send my details',
    onFinish: async (v, btn, fail) => {
      if (!consentGiven(host)) { fail('Please tick the box to accept the Terms and Conditions and acknowledge the Privacy Notice.'); return; }
      if ($('[data-hp]', host)?.value) return;
      const r = await api.post(`/join/${encodeURIComponent(params.token)}`, { ...personBody(v), consent: true, termsVersion: TERMS_VERSION });
      mount(host, html`<div class="wz-done"><div class="wz-ring">${icon('circle-check')}</div><h2>Thank you, ${first()}!</h2>
        <p>Your details are with the estate office. When they approve them you get your serial number by SMS on <b>${fmtPhone(v.phone)}</b>.</p>
        <span class="ref-big">${r.ref}</span><p class="small muted">Keep this reference. Check your status any time with it and your phone number.</p>
        <div class="row row-wrap mt" style="justify-content:center"><a class="btn btn-primary" href="/apply/status?ref=${r.ref}">${icon('search')}Check status</a><a class="btn" href="/">${icon('house')}Estate website</a></div></div>`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
  });
  host.addEventListener('input', (e) => { if (e.target.matches('[data-field="holderSerial"]') && e.target.value.length > 2) e.target.value = formatSerial(e.target.value); });
}
