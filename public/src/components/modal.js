import { html, mount, $ } from '../core/dom.js';
import { icon } from './ui.js';

/**
 * Opens a modal. `foot` is optional footer markup. Returns { el, body, close, closed }
 * where `closed` resolves with the value passed to close().
 */
export function openModal({ title, body, foot, size = '', dismissable = true }) {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  mount(backdrop, html`
    <div class="modal ${size}" role="dialog" aria-modal="true" aria-label="${title}">
      <div class="modal-head"><h2>${title}</h2><button class="icon-btn" data-close aria-label="Close">${icon('x')}</button></div>
      <div class="modal-body">${body}</div>
      ${foot ? html`<div class="modal-foot">${foot}</div>` : ''}
    </div>`);
  let resolve;
  const closed = new Promise((r) => { resolve = r; });
  const previous = document.activeElement;
  let done = false;
  const close = (value) => {
    if (done) return;
    done = true;
    document.removeEventListener('keydown', onKey);
    backdrop.classList.add('closing');
    setTimeout(() => backdrop.remove(), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 140);
    previous?.focus?.();
    resolve(value);
  };
  const onKey = (e) => { if (e.key === 'Escape' && dismissable && backdrop === document.getElementById('overlays').lastElementChild) close(); };
  document.addEventListener('keydown', onKey);
  backdrop.addEventListener('mousedown', (e) => { if (e.target === backdrop && dismissable) close(); });
  backdrop.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) close(); });
  document.getElementById('overlays').append(backdrop);
  setTimeout(() => ($('[autofocus], input:not([type=hidden]), select, textarea', backdrop) || $('.modal', backdrop)).focus?.(), 30);
  return { el: backdrop, body: $('.modal-body', backdrop), close, closed };
}

export function confirmDialog({ title, text, confirmLabel = 'Confirm', danger = false }) {
  const m = openModal({
    title, size: 'sm',
    body: html`<p>${text}</p>`,
    foot: html`<button class="btn" data-close>Cancel</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${confirmLabel}</button>`,
  });
  $('[data-ok]', m.el).addEventListener('click', () => m.close(true));
  return m.closed.then(Boolean);
}
