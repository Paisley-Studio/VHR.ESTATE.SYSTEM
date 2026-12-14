import { html, mount } from '../core/dom.js';
import { icon } from './ui.js';

function host() {
  let el = document.querySelector('.toasts');
  if (!el) { el = document.createElement('div'); el.className = 'toasts'; el.setAttribute('role', 'status'); document.body.append(el); }
  return el;
}

export function toast(message, tone = 'ok') {
  const el = document.createElement('div');
  el.className = `toast ${tone}`;
  mount(el, html`${icon(tone === 'bad' ? 'circle-x' : tone === 'info' ? 'info' : 'circle-check')}<div>${message}</div>`);
  host().append(el);
  setTimeout(() => el.remove(), tone === 'bad' ? 7000 : 3800);
}

/** Shows a readable message for any thrown error (Worker, Firestore rules, network). */
export function toastError(error) {
  console.error(error);
  const msg = error?.code === 'permission-denied'
    ? 'You do not have permission to do this.'
    : error?.message || 'Something went wrong.';
  toast(msg, 'bad');
}
