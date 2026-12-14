// Asks a signed-in resident or team member to accept the current Terms and Conditions when they have
// not accepted this version yet (first time after the terms were introduced, or after a material
// change raised TERMS_VERSION). The acceptance is recorded by the Worker (POST /me/terms); the browser
// cannot write it. Until they accept, the portal or console stays behind this prompt.
import { html, mount, $, busy } from '../core/dom.js';
import { icon, alert } from './ui.js';
import { session } from '../core/session.js';
import { api } from '../services/api.js';
import { signOutUser } from '../services/auth.js';
import { consentBox, consentGiven } from './consent.js';
import { TERMS_VERSION, TERMS_DATE } from '../config/legal.js';

let shownFor = '';
export function checkTerms() {
  const rec = session.role === 'resident' ? session.resident : ['admin', 'staff', 'avenue_admin'].includes(session.role) ? session.member : null;
  if (!rec || rec.terms?.version === TERMS_VERSION || shownFor === session.uid || document.querySelector('.terms-gate')) return;
  shownFor = session.uid;
  const first = !rec.terms?.version;
  const box = document.createElement('div');
  box.className = 'terms-gate';
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'tg-title');
  mount(box, html`<form class="tg-card" novalidate>
    <h2 id="tg-title">${first ? 'Our Terms and Conditions' : 'Our Terms and Conditions have changed'}</h2>
    <p>${first ? 'The estate platform now has published Terms and Conditions and an updated Privacy Notice.' : 'Please read the updated version.'} Version ${TERMS_VERSION}, effective ${TERMS_DATE}. Please read them and accept to continue.</p>
    <div data-note></div>
    ${consentBox('tg-consent')}
    <button class="btn btn-primary btn-lg btn-block" type="submit">${icon('circle-check')}Accept and continue</button>
    <p class="small center"><button class="link-btn" type="button" data-out>Not now, sign me out</button></p>
  </form>`);
  document.body.appendChild(box);
  const form = $('form', box);
  $('[data-out]', box).addEventListener('click', async () => { await signOutUser(); location.assign('/'); });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!consentGiven(form)) return;
    busy($('button[type=submit]', form), async () => {
      try {
        await api.post('/me/terms', { version: TERMS_VERSION, accept: true });
        rec.terms = { version: TERMS_VERSION, acceptedAt: new Date() };
        box.remove();
      } catch (err) { mount($('[data-note]', box), alert(err.message, 'bad', 'circle-x')); }
    }, 'Saving');
  });
}
