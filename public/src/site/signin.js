// /signin for residents. No accounts or passwords: a resident proves who they are with the serial
// number the estate issued them plus their phone number, and this phone then remembers them.
//
//  Default ("signin"): serial number + phone; a new device gets a one-time SMS code ("otp").
//  1. Forgot the serial ("activate"): they enter their name (one name is enough) and phone. When
//     both match the estate register, their serial number is sent to that phone by SMS (Mobilesasa).
//  2. "code": they type the serial from the SMS (phones offer it from the message: one-time-code)
//     and they are in.
//  3. After that the device remembers them for good: coming back opens the portal by itself (no
//     typing). After signing out on purpose it is one tap ("Continue as Jane"). The activation page is
//     never shown again on that device unless they choose "Not Jane? Use another serial number".
//     While the sign-in session is still alive they skip this page entirely (see main.js guard).
//  Someone who already knows their serial can type it with their phone ("signin").
import { html, mount, $, busy } from '../core/dom.js';
import { icon, alert } from '../components/ui.js';
import { api } from '../services/api.js';
import { toast } from '../components/toast.js';
import { signInWithSerial, verifySerialCode, authMessage } from '../services/auth.js';
import { device } from '../services/device.js';
import { available } from '../services/firebase.js';
import { session } from '../core/session.js';
import { gate } from './gate.js';
import { consentBox, consentGiven } from '../components/consent.js';
import { TERMS_VERSION } from '../config/legal.js';

/** Formats as the resident types: "vhr0347jm" → "VHR-03-47JM". */
export function formatSerial(v) {
  let s = String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  // The serial body always starts with the avenue's digits, so any leading V/H/R letters are the
  // "VHR" prefix, typed in full or one letter at a time ("v", "vh", "vhr0…").
  s = s.replace(/^[VHR]+/, '');
  const av = s.slice(0, 2); const rest = s.slice(2, 8);
  return `VHR${av ? `-${av}` : ''}${rest ? `-${rest}` : ''}`;
}
const SERIAL = /^VHR-\d{2}-\d{2}[A-Z]{1,3}\d?$/;
const safeNext = (n) => (typeof n === 'string' && /^\/portal[\w\-/?=&.%]*$/.test(n) ? n : '');

// What this device remembers about its resident: serial, first name and phone (only on their own device).
const KEY = 'vhr.resident';
export const remembered = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); return v && SERIAL.test(v.serial) ? v : null; } catch { return null; } };
const remember = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* private mode: they will type it next time */ } };
const forget = () => { try { localStorage.removeItem(KEY); localStorage.removeItem(OUT); } catch { /* nothing stored */ } };
// Set when the resident signs out on purpose: next time it is one tap instead of opening by itself.
const OUT = 'vhr.resident.out';
const signedOut = () => { try { return localStorage.getItem(OUT) === '1'; } catch { return false; } };

const phoneField = (id, value = '') => html`<div class="field"><label for="${id}">Phone number</label><input id="${id}" class="input" name="phone" type="tel" inputmode="tel" placeholder="07XX XXX XXX" autocomplete="tel" value="${value}" required></div>`;
const serialField = (label, otp) => html`<div class="field"><label for="serial">${label}</label>
  <input id="serial" class="input serial-input" name="serial" placeholder="VHR-03-47JM" autocomplete="${otp ? 'one-time-code' : 'username'}" autocapitalize="characters" spellcheck="false" maxlength="14" required>
  <div class="serial-hint"><span>VHR</span><span>avenue</span><span>phone ##</span><span>initials</span></div></div>`;
const keep = '';

export default async function signin({ el, query, navigate }) {
  document.title = 'Resident sign-in · Vigilance Homes';
  const me = remembered();
  let mode = query.activate ? 'activate' : query.serial ? 'signin' : me ? (me.phone && !signedOut() ? 'auto' : 'welcome') : 'signin';
  let sent = null; // { to, count, name, phone } after the SMS went out
  let pending = null; // { serial, phone, challenge, to, resendIn } while a new device enters its SMS code
  mount(el, gate({
    headline: 'Welcome home.',
    copy: 'Your levies, receipts, notices, avenue group and every request you have made, in one place.',
    points: [['smartphone', 'Pay levies by M-Pesa'], ['messages-square', 'Chat with your avenue'], ['receipt', 'Download receipts'], ['shield-check', 'Register visitors at the gate']],
    title: 'Resident sign-in', lede: '',
    body: html`${query.next ? alert('The page you opened is part of the resident portal. Sign in below and it opens straight after.', 'info', 'lock') : ''}<div data-note></div><div data-step></div>
      <div class="gate-switch"><a class="btn btn-sm btn-ghost" href="/apply">${icon('user-plus')}Not on the register? Apply for access</a><a class="btn btn-sm btn-ghost" href="/apply/status">${icon('search')}Check my application</a></div>
      <p class="gate-switch small muted">${icon('heart-handshake')}No smartphone, or need help? Your avenue admin or the estate office can register you and help you sign in.</p>
      <p class="gate-switch small muted">${icon('shield-check')}Estate officials and avenue admins sign in at <a href="/admin/signin">/admin/signin</a>.</p>
      <p class="gate-switch small muted">${icon('file-text')}<span><a href="/terms">Terms and Conditions</a> · <a href="/privacy">Privacy Notice</a></span></p>`,
  }));
  const note = $('[data-note]', el); const step = $('[data-step]', el); const lede = $('.gate-card .lede, .lede', el);
  const say = (msg, tone = 'bad', ic = 'circle-x') => mount(note, msg ? alert(msg, tone, ic) : '');

  const draw = () => {
    say(!available ? 'Sign-in opens once the estate system is connected.' : '', 'warn', 'info');
    const texts = {
      welcome: me?.phone ? `Welcome back${me.name ? `, ${me.name}` : ''}. This device remembers you.` : `Welcome back${me?.name ? `, ${me.name}` : ''}. Enter your phone number to open your portal.`,
      auto: `Welcome back${me?.name ? `, ${me.name}` : ''}. Opening your portal…`,
      activate: 'Forgot your serial number? Tell us who you are and we will text it to the phone the estate has on record.',
      code: 'Enter the serial number we just sent you by SMS.',
      signin: 'Enter your serial number and the phone number the estate has on record. We text a one-time code to that phone to confirm it is you.',
      otp: 'New device: enter the 6-digit code we sent by SMS. You only do this once on each phone or computer.',
    };
    if (lede) lede.textContent = texts[mode];
    if (mode === 'auto') mount(step, html`<div class="stack mt center"><div class="loading"><div class="spinner"></div></div></div>`);
    if (mode === 'welcome') mount(step, html`<form novalidate class="stack mt" data-form="welcome">
        <div class="remembered">${icon('key-round')}<span><small>Remembered on this device</small><b class="mono">${me.serial}</b></span></div>
        ${me.phone && !draw.askPhone ? html`<input type="hidden" name="phone" value="${me.phone}">` : phoneField('phone')}
        <button class="btn btn-primary btn-lg btn-block" type="submit">${icon('log-in')}${me.phone && !draw.askPhone ? `Continue as ${me.name || 'me'}` : 'Open my portal'}</button>
        ${me.phone && !draw.askPhone ? html`<p class="small center"><button class="link-btn" type="button" data-go="newphone">My phone number changed</button></p>` : ''}
        <p class="small center"><button class="link-btn" type="button" data-go="forget">Not ${me.name || 'you'}? Use another serial number</button></p></form>`);
    if (mode === 'activate') mount(step, html`<form novalidate class="stack mt" data-form="activate">
        <div class="field"><label for="aname">Your name</label><input id="aname" class="input" name="name" autocomplete="name" placeholder="e.g. Wanjiku or Peter Kamau" required><small class="hint">One of your names is enough, as the estate knows you.</small></div>
        ${phoneField('aphone')}
        ${consentBox('aconsent')}
        <button class="btn btn-primary btn-lg btn-block" type="submit">${icon('message-square')}Text me my serial number</button>
        <p class="small center"><button class="link-btn" type="button" data-go="signin">Back: sign in with my serial number</button></p></form>`);
    if (mode === 'code') mount(step, html`<form novalidate class="stack mt" data-form="code">
        ${serialField('Serial number from the SMS', true)}
        <input type="hidden" name="phone" value="${sent.phone}">
        ${keep}
        <button class="btn btn-primary btn-lg btn-block" type="submit">${icon('log-in')}Open my portal</button>
        <p class="small center">No SMS after a minute? <button class="link-btn" type="button" data-go="resend">Send it again</button> · <button class="link-btn" type="button" data-go="activate">Change the number</button></p></form>`);
    if (mode === 'otp') mount(step, html`<form novalidate class="stack mt" data-form="otp">
        <div class="remembered">${icon('message-square')}<span><small>Code sent by SMS to</small><b class="mono">${pending.to}</b></span></div>
        <div class="field"><label for="otp">6-digit code</label><input id="otp" class="input otp" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="6" placeholder="••••••" required></div>
        <button class="btn btn-primary btn-lg btn-block" type="submit">${icon('shield-check')}Verify and open my portal</button>
        <p class="small center">No SMS after a minute? <button class="link-btn" type="button" data-go="otpresend">Send a new code</button> · <button class="link-btn" type="button" data-go="signin">Back</button></p>
        <p class="tiny muted center">${icon('lock')} This device is then remembered: you can see and remove it under Security in your portal.</p></form>`);
    if (mode === 'signin') mount(step, html`<form novalidate class="stack mt" data-form="signin">
        ${serialField('Serial number', false)}
        ${phoneField('phone')}
        ${keep}
        <button class="btn btn-primary btn-lg btn-block" type="submit">${icon('log-in')}Open my portal</button>
        <p class="small center"><button class="link-btn" type="button" data-go="activate">Forgot your serial number? Send it to my phone</button></p></form>`);
    const s = $('#serial', step);
    if (s) {
      if (mode === 'signin' && query.serial && SERIAL.test(formatSerial(query.serial))) s.value = formatSerial(query.serial);
      s.addEventListener('input', () => { const end = s.selectionStart === s.value.length; s.value = formatSerial(s.value) === 'VHR' && s.value.length < 3 ? s.value.toUpperCase() : formatSerial(s.value); if (end) s.selectionStart = s.selectionEnd = s.value.length; });
    }
    if (mode === 'otp') { const o = $('#otp', step); o.addEventListener('input', () => { o.value = o.value.replace(/\D/g, '').slice(0, 6); if (o.value.length === 6) o.form.requestSubmit(); }); o.focus(); return; }
    ($('#aname', step) || (s && !s.value ? s : null) || $('input[name=phone]:not([type=hidden])', step) || s)?.focus();
  };

  const open = async (serial, phone, keepMe, resend = false) => {
    const r = await signInWithSerial(serial, phone, true, { resend });
    if (r?.otp) {
      pending = { serial, phone, ...r.otp }; mode = 'otp'; draw();
      say(html`For your security, we sent a sign-in code to <b>${r.otp.to}</b>. This is a new device for your account.`, 'ok', 'message-square');
      return;
    }
    finish(serial, phone);
  };
  const finish = (serial, phone) => {
    remember({ serial, name: session.name.split(' ')[0], phone }); // always: this device remembers them
    try { localStorage.removeItem(OUT); } catch { /* private mode */ }
    toast(`Karibu nyumbani, ${session.name.split(' ')[0]}!`);
    navigate(safeNext(query.next) || '/portal', { replace: true });
  };
  const sendSerial = async (name, phone) => {
    const r = await api.post('/auth/activate', { name, phone, terms: TERMS_VERSION, device: device() });
    sent = { ...r, phone, nameTyped: name };
    mode = 'code'; draw();
    say(html`We found you${r.name ? `, ${r.name}` : ''}. Your serial number${r.count > 1 ? 's were' : ' was'} sent by SMS to <b>${r.to}</b>.${r.count > 1 ? ' You own more than one home: enter any of them.' : ''}`, 'ok', 'circle-check');
  };

  step.addEventListener('click', (e) => {
    const go = e.target.closest('[data-go]')?.dataset.go; if (!go) return;
    if (go === 'forget') { forget(); mode = 'signin'; draw(); return; }
    if (go === 'newphone') { draw.askPhone = true; draw(); return; }
    if (go === 'otpresend') { busy(e.target, async () => { try { await open(pending.serial, pending.phone, true, true); } catch (err) { say(authMessage(err)); } }, 'Sending'); return; }
    if (go === 'resend') { busy(e.target, async () => { try { await sendSerial(sent.nameTyped, sent.phone); } catch (err) { say(err.message); } }, 'Sending'); return; }
    mode = go; draw();
  });
  step.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!available) return;
    const f = e.target; const kind = f.dataset.form; const btn = $('button[type=submit]', f);
    const phone = f.phone?.value.trim();
    if (kind === 'activate') {
      if (!f.name.value.trim()) { f.name.focus(); return; }
      if (!phone) { f.phone.focus(); return; }
      if (!consentGiven(f)) { say('Please tick the box to accept the Terms and Conditions and acknowledge the Privacy Notice.', 'warn', 'info'); return; }
      busy(btn, async () => { try { await sendSerial(f.name.value.trim(), phone); } catch (err) { say(err.message || 'Something went wrong. Please try again.'); } }, 'Checking');
      return;
    }
    if (kind === 'otp') {
      const code = f.code.value.replace(/\D/g, '');
      if (code.length !== 6) { say('Enter the 6 digits from the SMS.', 'warn', 'info'); f.code.focus(); return; }
      busy(btn, async () => { try { await verifySerialCode(pending.challenge, code, true); finish(pending.serial, pending.phone); } catch (err) { say(authMessage(err)); f.code.value = ''; f.code.focus(); } }, 'Checking');
      return;
    }
    const serial = kind === 'welcome' ? me.serial : formatSerial(f.serial.value);
    if (!SERIAL.test(serial)) { say('Enter the full serial number, for example VHR-03-47JM.', 'warn', 'info'); f.serial.focus(); return; }
    if (!phone) { f.phone.focus(); return; }
    busy(btn, async () => {
      try { await open(serial, phone, true); } catch (err) {
        say(kind === 'welcome' ? html`${authMessage(err)} If your number changed, <button class="link-btn" type="button" data-relink>get your serial again</button>.` : authMessage(err));
        $('[data-relink]', note)?.addEventListener('click', () => { forget(); mode = 'activate'; draw(); });
      }
    }, 'Signing in');
  });
  draw();
  // A returning device: open the portal by itself with what it remembers.
  if (mode === 'auto') {
    if (!available) { mode = 'welcome'; draw(); return; }
    open(me.serial, me.phone, true).catch((err) => {
      mode = 'welcome'; draw.askPhone = true; draw();
      say(html`${authMessage(err)} Enter your phone number again, or <button class="link-btn" type="button" data-relink>get your serial again</button>.`);
      $('[data-relink]', note)?.addEventListener('click', () => { forget(); mode = 'activate'; draw(); });
    });
  }
}
