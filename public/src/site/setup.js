// /setup: one-time creation of the first estate administrator. It also writes the estate settings,
// the ten avenues and the avenue chat groups. It locks itself as soon as it has run.
import { html, mount, $, busy } from '../core/dom.js';
import { icon, alert } from '../components/ui.js';
import { renderFields, readForm } from '../components/form.js';
import { api } from '../services/api.js';
import { passwordProblem } from '../services/auth.js';
import { available } from '../services/firebase.js';
import { gate } from './gate.js';

export default async function setup({ el, navigate }) {
  const fields = [
    { name: 'secret', label: 'Setup secret (BOOTSTRAP_SECRET)', type: 'password', required: true },
    { name: 'fullName', label: 'Your full name', required: true, maxlength: 100 },
    { name: 'email', label: 'Email address', type: 'email', required: true },
    { name: 'password', label: 'Password', type: 'password', required: true, hint: '10+ characters with upper and lower case, a number and a symbol.', validate: (v, all) => passwordProblem(v, { email: all.email, name: all.fullName }) },
  ];
  mount(el, gate({
    headline: 'Set up Vigilance Homes.',
    copy: 'Creates the first estate administrator, the estate settings, the ten avenues and their chat groups.',
    title: 'First-time setup',
    lede: 'Only needed once. The page locks itself afterwards.',
    body: html`<div data-note></div><form novalidate class="stack mt">${renderFields(fields)}<button class="btn btn-primary btn-lg btn-block" type="submit">${icon('sparkles')}Create the administrator</button></form>`,
  }));
  const note = $('[data-note]', el); const form = $('form', el);
  if (!available) mount(note, alert('Connect Firebase first (public/src/config/firebase.config.js).', 'warn'));
  else api.get('/setup/status').then((s) => {
    // Locked (or already run): no form at all, just the way to the sign-in.
    if (s.disabled || s.bootstrapped) { form.remove(); mount(note, alert(html`${s.disabled ? 'This page is not available. Setup is disabled for security.' : 'The estate is already set up.'} <a href="/admin/signin">Team sign-in</a>.`, 'info', 'lock')); }
  }).catch((e) => mount(note, alert(e.message, 'warn')));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const { values, valid } = readForm(form, fields);
    if (!valid) return;
    busy($('button[type=submit]', form), async () => {
      try { await api.post('/setup/bootstrap', values); mount(note, alert('Done! Sign in with your new account.', 'ok', 'circle-check')); setTimeout(() => navigate(`/admin/signin?email=${encodeURIComponent(values.email)}`), 1200); } catch (err) { mount(note, alert(err.message, 'bad', 'circle-x')); }
    }, 'Creating');
  });
}
