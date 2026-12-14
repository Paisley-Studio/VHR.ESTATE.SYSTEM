// The door of a leadership office (/admin/finance, /admin/security …) for a leader who is not signed in:
// serial number → phone number → a 6-digit SMS code → straight into the office. Leaders already in their
// resident portal never see this: their portal has a tab that opens the office directly.
import { html, mount, $, busy } from '../core/dom.js';
import { icon, alert } from '../components/ui.js';
import { toast } from '../components/toast.js';
import { api } from '../services/api.js';
import { signInOffice, signOutUser } from '../services/auth.js';
import { session } from '../core/session.js';
import { OFFICES, holdsOffice } from '../config/offices.js';
import { gate } from './gate.js';

const POINTS = {
  finance: [['scan-line', 'Bank statement scanned against every payment code'], ['check-check', 'Approve all that reconcile in one tap'], ['file-down', 'Remittance reports in PDF and Excel']],
  security: [['shield', 'Gatemen and their sign-ins'], ['id-card', 'Every visitor pass and gate record'], ['siren', 'Guards, patrols and incidents']],
};

export default async function officeSignin({ el, route, navigate }) {
  const id = route.office; const o = OFFICES[id];
  const remembered = (() => { try { return JSON.parse(localStorage.getItem('vhr.resident') || 'null')?.serial || ''; } catch { return ''; } })();
  mount(el, gate({
    headline: `${o.name}.`,
    copy: o.blurb,
    points: POINTS[id] || [['crown', 'For appointed estate leaders'], ['smartphone', 'A code to your phone every sign-in'], ['lock', 'You see only this office']],
    title: `${o.short} sign-in`,
    lede: 'For the estate leaders appointed to this office. Use your resident serial number and phone number.',
    body: html`<div data-note></div><div data-step></div>`,
  }));
  const note = $('[data-note]', el); const step = $('[data-step]', el);
  const say = (msg, tone = 'bad', ic = 'circle-x') => mount(note, msg ? alert(msg, tone, ic) : '');
  let timer = null; let who = { serial: remembered, phone: '' };

  // A resident who is signed in but holds no position here.
  if (session.user && session.role === 'resident' && !holdsOffice(session.resident?.positions, id)) {
    say(html`You are signed in as <b>${session.name}</b>, who does not hold a position in ${o.name}. <a href="/portal">Back to your portal</a>.`, 'warn', 'lock');
  }

  const serialStep = () => {
    clearInterval(timer);
    mount(step, html`<form novalidate class="stack mt" data-s>
        <div class="field"><label for="oserial">Serial number</label><input id="oserial" class="input serial-input" name="serial" value="${who.serial}" placeholder="VHR-08-44AK" autocomplete="username" required style="height:50px!important;font-size:1.1rem!important;text-transform:uppercase"></div>
        <div class="field"><label for="ophone">Phone number</label><input id="ophone" class="input" name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="07XX XXX XXX" value="${who.phone}" required><small class="hint">The number the estate has on record for you. Your code goes there.</small></div>
        <button class="btn btn-primary btn-lg btn-block" type="submit">${icon('message-square')}Send my code</button>
      </form>
      <p class="gate-switch">${icon('house')}<span>Already in your resident portal? Tap <b>${o.short}</b> in the menu: no sign-in needed.</span></p>
      <p class="gate-switch small"><a href="/admin/signin">${icon('shield-check')}Estate administrators sign in here</a></p>`);
    const f = $('[data-s]', step);
    f.serial.addEventListener('input', () => { f.serial.value = f.serial.value.toUpperCase(); });
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      who = { serial: f.serial.value.trim(), phone: f.phone.value.trim() };
      if (!who.serial) { f.serial.focus(); return; }
      if (!who.phone) { f.phone.focus(); return; }
      busy($('button', f), async () => {
        try { say(''); codeStep(await api.post('/auth/office/start', { office: id, ...who })); } catch (err) { say(err.message); }
      }, 'Sending');
    });
  };

  const codeStep = (sent) => {
    say(html`Hello ${sent.name}, we sent a 6-digit code to <b>${sent.to}</b>. It expires in ${Math.round(sent.expiresIn / 60)} minutes.`, 'ok', 'circle-check');
    mount(step, html`<form novalidate class="stack mt" data-c>
        <div class="field"><label for="ootp">Verification code</label><input id="ootp" class="input otp" name="code" inputmode="numeric" pattern="[0-9]*" autocomplete="one-time-code" maxlength="6" placeholder="••••••" required><small class="hint">Never share this code with anyone.</small></div>
        <button class="btn btn-primary btn-lg btn-block" type="submit">${icon('shield-check')}Open ${o.name}</button>
      </form>
      <p class="small center">Nothing arrived? <button class="link-btn" type="button" data-resend disabled>Send a new code</button> <span class="muted" data-wait></span></p>
      <p class="small center"><button class="link-btn" type="button" data-back>Use another serial number</button></p>`);
    const f = $('[data-c]', step); const input = f.code; input.focus();
    input.addEventListener('input', () => { input.value = input.value.replace(/\D/g, '').slice(0, 6); if (input.value.length === 6) f.requestSubmit(); });
    let left = sent.resendIn; const resend = $('[data-resend]', step); const wait = $('[data-wait]', step);
    clearInterval(timer); wait.textContent = `(in ${left}s)`;
    timer = setInterval(() => { left -= 1; if (left <= 0) { clearInterval(timer); resend.disabled = false; wait.textContent = ''; } else wait.textContent = `(in ${left}s)`; }, 1000);
    resend.addEventListener('click', () => busy(resend, async () => { try { codeStep(await api.post('/auth/office/start', { office: id, ...who })); } catch (err) { say(err.message); } }, 'Sending'));
    $('[data-back]', step).addEventListener('click', () => { say(''); serialStep(); });
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      if (input.value.length !== 6) { input.focus(); return; }
      busy($('button', f), async () => {
        try {
          const { token } = await api.post('/auth/office/verify', { challenge: sent.challenge, code: input.value });
          clearInterval(timer);
          if (session.user) await signOutUser();
          await signInOffice(token);
          toast(`Welcome to ${o.name}, ${session.name.split(' ')[0]}.`);
          navigate(`/admin/${id}`, { replace: true });
        } catch (err) { input.value = ''; input.focus(); say(err.message); }
      }, 'Checking');
    });
  };

  serialStep();
  return () => clearInterval(timer);
}
