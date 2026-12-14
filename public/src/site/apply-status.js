// /apply/status: reference + phone → pending / approved (with the new serial) / declined.
import { html, mount, $, busy } from '../core/dom.js';
import { icon, alert } from '../components/ui.js';
import { api } from '../services/api.js';
import { gate } from './gate.js';
import { relLabel } from '../config/estate.js';
import { fmtDateTime } from '../core/format.js';

export default async function applyStatus({ el, query }) {
  document.title = 'Application status · Vigilance Homes';
  mount(el, gate({
    headline: 'Almost home.',
    copy: 'Your avenue admin is confirming your relationship with the household. Once approved, your serial number appears here.',
    title: 'Check your application',
    lede: 'Enter the reference you received and the phone number you applied with.',
    body: html`<form novalidate class="stack mt">
        <div class="field"><label for="ref">Application reference</label><input id="ref" class="input serial-input" name="ref" placeholder="APP-7K3M" value="${query.ref || ''}" required maxlength="12"></div>
        <div class="field"><label for="phone">Phone number</label><input id="phone" class="input" name="phone" type="tel" placeholder="07XX XXX XXX" required></div>
        <button class="btn btn-primary btn-lg btn-block" type="submit">${icon('search')}Check status</button>
      </form><div data-out class="mt"></div>`,
  }));
  const form = $('form', el); const out = $('[data-out]', el);
  form.ref.addEventListener('input', () => { form.ref.value = form.ref.value.toUpperCase(); });
  (query.ref ? form.phone : form.ref).focus();
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!form.ref.value.trim() || !form.phone.value.trim()) return;
    busy($('button[type=submit]', form), async () => {
      try {
        const a = await api.post('/applications/status', { ref: form.ref.value.trim(), phone: form.phone.value });
        if (a.status === 'approved') {
          mount(out, html`<div class="found-card" style="display:block;text-align:center;padding:20px">
            <span class="empty-icon" style="margin:0 auto 10px;background:#E3F4EC;color:#157A55">${icon('party-popper')}</span>
            <h3>Approved! Welcome to the family portal.</h3>
            <p class="muted">${a.name} · ${relLabel(a.relationship)} · House ${a.house}</p>
            <span class="ref-big">${a.serial}</span>
            <p class="small muted">This is your serial number. Sign in with it and your phone number.</p>
            <a class="btn btn-primary btn-lg btn-block mt" href="/signin?serial=${encodeURIComponent(a.serial)}">${icon('log-in')}Sign in now</a></div>`);
        } else if (a.status === 'declined') {
          mount(out, alert(html`<b>Your application was not approved.</b>${a.reason ? html`<br>${a.reason}` : ''}<br><span class="small">Reviewed ${fmtDateTime(a.reviewedAt)}. Please talk to your avenue admin or the estate office.</span>`, 'bad', 'circle-x'));
        } else {
          mount(out, html`<div class="found-card" style="display:block"><b>${icon('hourglass')} Waiting for your avenue admin</b><div class="timeline-steps"><span class="on"></span><span></span><span></span></div><small>Sent ${fmtDateTime(a.createdAt)} · ${a.name} · ${relLabel(a.relationship)}</small></div>`);
        }
      } catch (err) { mount(out, alert(err.message, 'bad', 'circle-x')); }
    }, 'Searching');
  });
}
