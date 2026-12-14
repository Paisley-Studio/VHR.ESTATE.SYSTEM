// /admin/signin: estate administrators, officials and avenue admins (email + password; accounts are
// created by an administrator in Admin → Team & avenue admins, or once at /setup), then two-step
// verification: a 6-digit code sent by SMS to the number on record (or by email once the server has
// an email provider). The code is checked by the Worker; nothing opens until it is confirmed.
import { html, mount, $, busy } from '../core/dom.js';
import { icon, alert } from '../components/ui.js';
import { renderFields, readForm } from '../components/form.js';
import { toast } from '../components/toast.js';
import { signIn, signOutUser, authMessage, refreshSession } from '../services/auth.js';
import { available } from '../services/firebase.js';
import { session, isStaff } from '../core/session.js';
import { api } from '../services/api.js';
import { gate } from './gate.js';

const safeNext = (n) => (typeof n === 'string' && /^\/admin[\w\-/?=&.%]*$/.test(n) ? n : '');

export default async function teamSignin({ el, query, navigate }) {
  const fields = [
    { name: 'email', label: 'Email address', type: 'email', required: true, autocomplete: 'username', maxlength: 120 },
    { name: 'password', label: 'Password', type: 'password', required: true, autocomplete: 'current-password', maxlength: 128 },
  ];
  mount(el, gate({
    headline: 'Run the estate, beautifully.',
    copy: 'Avenues, households, levies, security, garbage, maintenance and every notice, in one calm console.',
    points: [['hand-coins', 'Approve payments & issue receipts'], ['user-check', 'Confirm access applications'], ['chart-column', 'Estate & avenue reports'], ['shield-check', 'Two-step verification, signs out after 30 minutes idle']],
    title: 'Estate team sign-in',
    lede: 'For estate officials and avenue admins. Use the account your administrator created for you.',
    body: html`${query.next && !query.reason ? alert('That page is part of the estate console. Sign in to continue; it opens straight after.', 'info', 'lock') : ''}<div data-note></div><div data-step></div>`,
  }));
  const note = $('[data-note]', el); const step = $('[data-step]', el);
  const title = $('.gate-form h1', el); const lede = $('.gate-form .lede', el);
  const say = (msg, tone = 'bad', ic = 'circle-x') => mount(note, msg ? alert(msg, tone, ic) : '');
  let timer = null;
  const finish = () => { toast(`Welcome, ${session.name.split(' ')[0]}.`); navigate(safeNext(query.next) || '/admin', { replace: true }); };

  // ── Step 1: email + password ──
  const passwordStep = () => {
    title.textContent = 'Estate team sign-in';
    lede.textContent = 'For estate officials and avenue admins. Use the account your administrator created for you.';
    say(query.reason === 'idle' ? 'You were signed out after 30 minutes without activity.' : !available ? 'Sign-in opens once the site is connected to Firebase.' : '', 'warn', 'timer');
    mount(step, html`
      <form novalidate class="stack mt">${renderFields(fields, { email: query.email || '' })}<button class="btn btn-primary btn-lg btn-block" type="submit">${icon('log-in')}Continue</button></form>
      <p class="gate-switch">${icon('shield-check')}After your password we send a one-time code to your phone. Forgotten your password or lost your phone? Ask an estate administrator to reset it.</p>
      <p class="gate-switch small"><a href="/signin">${icon('house')}Residents sign in here with their serial number</a></p>
      <p class="gate-switch small">${icon('file-text')}<span>By signing in you agree to the <a href="/terms">Terms and Conditions</a> and acknowledge the <a href="/privacy">Privacy Notice</a>.</span></p>`);
    const form = $('form', step);
    if (available) api.get('/setup/status').then((s) => { if (!s.bootstrapped && !s.disabled) mount(note, alert(html`The estate system has not been set up yet. <a href="/setup">Create the first administrator</a>.`, 'info')); }).catch(() => {});
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const { values, valid } = readForm(form, fields);
      if (!valid || !available) return;
      busy($('button[type=submit]', form), async () => {
        try {
          await signIn(values.email, values.password);
          if (session.mfaPending) { verifyStep(); return; }
          if (!isStaff()) { await signOutUser(); throw Object.assign(new Error('This entrance is for estate officials and avenue admins. Residents sign in at /signin with their serial number.'), { code: 'wrong-door' }); }
          finish();
        } catch (err) { $('[data-field="password"]', form).value = ''; say(authMessage(err)); }
      });
    });
  };

  // ── Step 2: two-step verification ──
  const verifyStep = async () => {
    clearInterval(timer);
    title.textContent = 'Verify it is you';
    lede.textContent = 'Estate team accounts use two-step verification: your password, then a one-time code.';
    say('');
    mount(step, html`<div class="stack mt center"><div class="loading"><div class="spinner"></div></div></div>`);
    let st;
    try { st = await api.get('/auth/mfa/status'); } catch (err) { say(err.message); mount(step, cancelLink()); bindCancel(); return; }
    if (st.verified) { await refreshSession(); finish(); return; }
    if (st.blocked || (!st.methods.length && !st.needsPhone)) {
      say(st.smsReady === false ? 'Codes cannot be sent because text messages are not set up on the server. Please contact the system administrator.' : 'There is no mobile number on your account for sign-in codes. Ask an estate administrator to record your number in Team & avenue admins, then sign in again.', 'warn', 'phone');
      mount(step, cancelLink()); bindCancel(); return;
    }
    let method = st.methods[0]?.id || 'sms';
    const choose = st.methods.length > 1 ? html`<div class="field"><span class="label">Send my code by</span><div class="stack" style="gap:6px">${st.methods.map((m, i) => html`<label class="check"><input type="radio" name="method" value="${m.id}" ${i ? '' : 'checked'}><span>${m.label} to <b>${m.to}</b></span></label>`)}</div></div>` : '';
    const target = st.needsPhone
      ? html`<div class="field"><label for="mfaphone">Your mobile number</label><input id="mfaphone" class="input" name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="07XX XXX XXX" required><small class="hint">First time: this number will receive your sign-in codes from now on. Only an estate administrator can change it later.</small></div>`
      : st.methods.length === 1 ? html`<p class="small">We will send a 6-digit code by ${st.methods[0].label.toLowerCase()} to <b>${st.methods[0].to}</b>.</p>` : '';
    mount(step, html`
      <form novalidate class="stack mt" data-send>${choose}${target}<button class="btn btn-primary btn-lg btn-block" type="submit">${icon('message-square')}Send my code</button></form>
      ${cancelLink()}`);
    bindCancel();
    const sendForm = $('[data-send]', step);
    sendForm.addEventListener('change', (e) => { if (e.target.name === 'method') method = e.target.value; });
    sendForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const phone = sendForm.phone?.value.trim();
      if (st.needsPhone && !phone) { sendForm.phone.focus(); return; }
      busy($('button[type=submit]', sendForm), async () => {
        try { codeStep(await api.post('/auth/mfa/send', { method, ...(st.needsPhone ? { phone } : {}) }), method, phone); } catch (err) { say(err.message); }
      }, 'Sending');
    });
  };

  const codeStep = (sent, method, phone) => {
    say(html`We sent a 6-digit code to <b>${sent.to}</b>. It expires in ${Math.round(sent.expiresIn / 60)} minutes.`, 'ok', 'circle-check');
    mount(step, html`
      <form novalidate class="stack mt" data-code>
        <div class="field"><label for="otp">Verification code</label>
          <input id="otp" class="input otp" name="code" inputmode="numeric" pattern="[0-9]*" autocomplete="one-time-code" maxlength="6" placeholder="••••••" required aria-describedby="otphint">
          <small class="hint" id="otphint">Enter the 6 digits from the message. Never share this code with anyone.</small></div>
        <button class="btn btn-primary btn-lg btn-block" type="submit">${icon('shield-check')}Verify and open the console</button>
      </form>
      <p class="small center">Nothing arrived? <button class="link-btn" type="button" data-resend disabled>Send a new code</button> <span class="muted" data-wait></span></p>
      ${cancelLink()}`);
    bindCancel();
    const form = $('[data-code]', step); const input = $('#otp', form);
    input.focus();
    input.addEventListener('input', () => { input.value = input.value.replace(/\D/g, '').slice(0, 6); if (input.value.length === 6) form.requestSubmit(); });
    let left = sent.resendIn;
    const resend = $('[data-resend]', step); const wait = $('[data-wait]', step);
    const tick = () => { left -= 1; if (left <= 0) { clearInterval(timer); resend.disabled = false; wait.textContent = ''; } else wait.textContent = `(in ${left}s)`; };
    clearInterval(timer); wait.textContent = `(in ${left}s)`; timer = setInterval(tick, 1000);
    resend.addEventListener('click', () => busy(resend, async () => {
      try { codeStep(await api.post('/auth/mfa/send', { method, ...(phone ? { phone } : {}) }), method, phone); } catch (err) { say(err.message); }
    }, 'Sending'));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (input.value.length !== 6) { input.focus(); return; }
      busy($('button[type=submit]', form), async () => {
        try {
          await api.post('/auth/mfa/verify', { challenge: sent.challenge, code: input.value });
          clearInterval(timer);
          await refreshSession(); // the token now carries the verification
          if (!isStaff()) throw new Error('Verification did not complete. Please sign in again.');
          finish();
        } catch (err) { input.value = ''; input.focus(); say(err.message); }
      }, 'Checking');
    });
  };

  const cancelLink = () => html`<p class="small center"><button class="link-btn" type="button" data-cancel>Sign out and start again</button></p>`;
  const bindCancel = () => $('[data-cancel]', step)?.addEventListener('click', async () => { clearInterval(timer); await signOutUser(); say(''); passwordStep(); });

  if (session.user && session.mfaPending) verifyStep(); else passwordStep();
  return () => clearInterval(timer);
}
