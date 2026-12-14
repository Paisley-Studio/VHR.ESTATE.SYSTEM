// My account (console): profile photo for the chat, and change password.
import { html, mount, $, busy } from '../core/dom.js';
import { icon, pageHead, card, kv } from '../components/ui.js';
import { renderFields, readForm } from '../components/form.js';
import { toast, toastError } from '../components/toast.js';
import { session } from '../core/session.js';
import { changePassword, passwordProblem, authMessage, refreshSession } from '../services/auth.js';
import { uploadFile, pickFiles } from '../services/files.js';
import { api } from '../services/api.js';
import { initials, label, fmtPhone } from '../core/format.js';
import { AVENUES } from '../config/estate.js';

export default async function account({ el }) {
  const fields = [
    { name: 'current', label: 'Current password', type: 'password', required: true, autocomplete: 'current-password' },
    { name: 'next', label: 'New password', type: 'password', required: true, autocomplete: 'new-password', validate: (v) => passwordProblem(v, { email: session.email, name: session.name }) },
  ];
  const draw = () => mount(el, html`${pageHead({ title: 'My account', icon: 'user-cog' })}
    <div class="grid grid-2">
      ${card({ title: 'Profile', icon: 'user-round', body: html`<div class="center mb"><span class="photo-edit"><span class="avatar">${session.profile?.photo ? html`<img src="${session.profile.photo}" alt="">` : initials(session.name)}</span><button data-photo aria-label="Change photo">${icon('camera')}</button></span></div>
        ${kv([['Name', session.name], ['Email', session.email], ['Role', label(session.role)], session.avenue ? ['Avenue', AVENUES.find((a) => a.id === session.avenue)?.name || session.avenue] : null, ['Title', session.member?.title]])}` })}
      ${card({ title: 'Change password', icon: 'key-round', body: html`<form novalidate>${renderFields(fields)}<button class="btn btn-primary mt" type="submit">${icon('save')}Update password</button></form>` })}
      ${card({ title: 'Phone for sign-in codes', icon: 'smartphone', body: html`<p class="small muted">Your two-step sign-in codes for the console go to <b class="mono">${fmtPhone(session.member?.mfa?.phone || session.member?.phone || '') || 'no number yet'}</b>. To use another phone, enter it here: we text a code to the new number to confirm you hold it.</p>
        <div data-mfaphone><div class="row row-wrap mt"><input class="input" data-newphone type="tel" inputmode="tel" placeholder="07XX XXX XXX" style="max-width:220px"><button class="btn btn-primary" data-sendphone>${icon('message-square')}Send code to the new number</button></div></div>` })}
    </div>`);
  draw();
  el.addEventListener('click', async (e) => {
    const sp = e.target.closest('[data-sendphone]');
    if (sp) {
      const phone = $('[data-newphone]', el).value.trim();
      if (!phone) { $('[data-newphone]', el).focus(); return; }
      busy(sp, async () => {
        try {
          const sent = await api.post('/auth/mfa/send', { method: 'sms', newPhone: phone });
          const box = $('[data-mfaphone]', el);
          mount(box, html`<p class="small mt">We sent a 6-digit code to <b>${sent.to}</b>.</p><div class="row row-wrap"><input class="input otp" data-newcode inputmode="numeric" maxlength="6" placeholder="••••••" style="max-width:160px"><button class="btn btn-primary" data-confirmphone>${icon('shield-check')}Confirm</button></div>`);
          $('[data-confirmphone]', el).addEventListener('click', (ev) => busy(ev.target.closest('button'), async () => {
            try { const r = await api.post('/auth/mfa/verify', { challenge: sent.challenge, code: $('[data-newcode]', el).value.replace(/\D/g, '') }); await refreshSession(); draw(); toast(`Done. Your sign-in codes now go to ${r.to}.`); } catch (err) { toastError(err); }
          }, 'Checking'));
        } catch (err) { toastError(err); }
      }, 'Sending');
      return;
    }
    if (!e.target.closest('[data-photo]')) return;
    const [f] = await pickFiles({ accept: 'image/*' }); if (!f) return;
    try { const up = await uploadFile(f, 'profile'); await api.post('/me/profile', { photo: up.url }); await refreshSession(); draw(); toast('Photo updated.'); } catch (err) { toastError(err); }
  });
  el.addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.target; const { values, valid } = readForm(form, fields);
    if (!valid) return;
    busy($('button[type=submit]', form), async () => { try { await changePassword(values.current, values.next); form.reset(); toast('Password updated.'); } catch (err) { toastError(new Error(authMessage(err))); } });
  });
}
