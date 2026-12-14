// The Terms and Privacy consent box: never pre-ticked, required before an application or a first-time
// activation is sent. The Worker checks the version too and records the acceptance.
import { html } from '../core/dom.js';
import { CONSENT_TEXT } from '../config/legal.js';

export const consentBox = (id = 'consent') => html`<label class="consent" for="${id}"><input id="${id}" type="checkbox" name="consent" required>
  <span>I have read and agree to the <a href="/terms" target="_blank" rel="noopener">Terms and Conditions</a> and acknowledge the <a href="/privacy" target="_blank" rel="noopener">Privacy Notice</a>.</span></label>`;

/** True when ticked; otherwise highlights the box and returns false. */
export function consentGiven(form) {
  const box = form.querySelector('input[name=consent]');
  const ok = Boolean(box?.checked);
  box?.closest('.consent')?.classList.toggle('invalid', !ok);
  if (!ok) box?.focus();
  return ok;
}
export { CONSENT_TEXT };
