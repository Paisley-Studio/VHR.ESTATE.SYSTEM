// Tiny rendering helpers. `html` is an auto-escaping tagged template: every interpolated value
// is HTML-escaped unless it is itself the result of `html` or explicitly wrapped in `raw`.

class Safe {
  constructor(s) { this.s = s; }
  toString() { return this.s; }
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
export const raw = (s) => new Safe(String(s ?? ''));

const out = (v) => {
  if (v === null || v === undefined || v === false) return '';
  if (v instanceof Safe) return v.s;
  if (Array.isArray(v)) return v.map(out).join('');
  return esc(v);
};

export const html = (strings, ...values) =>
  new Safe(strings.reduce((acc, s, i) => acc + s + (i < values.length ? out(values[i]) : ''), ''));

export function mount(el, content) {
  el.innerHTML = out(content);
  return el;
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** Delegated listener. Returns a function that removes it. */
export function on(root, type, selector, handler) {
  const listener = (e) => {
    const target = e.target.closest(selector);
    if (target && root.contains(target)) handler(e, target);
  };
  root.addEventListener(type, listener);
  return () => root.removeEventListener(type, listener);
}

/** Click handlers keyed by `data-action`; each receives (element, event). */
export function actions(root, map) {
  return on(root, 'click', '[data-action]', (e, el) => {
    const fn = map[el.dataset.action];
    if (fn) { e.preventDefault(); fn(el, e); }
  });
}

export function debounce(fn, ms = 250) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

// ── Button loading states ────────────────────────────────────────────────
// A busy button keeps its exact size, hides its label and shows three bubbles that fill in turn,
// with a short word saying what is happening ("Signing in", "Sending"…) and a thin progress line.
const VERBS = [
  [/sign(ing)?[\s-]?out|log ?out/i, 'Signing out'], [/sign(ing)?[\s-]?in|log ?in/i, 'Signing in'], [/google/i, 'Connecting'],
  [/^(send|reply)|send$/i, 'Sending'], [/reset|link/i, 'Sending link'], [/^(save|update|apply)/i, 'Saving'],
  [/^(create|add|new|register|set up)/i, 'Creating'], [/^(delete|remove)/i, 'Removing'], [/^(upload|attach|change photo)/i, 'Uploading'],
  [/^(book|confirm)/i, 'Confirming'], [/^cancel/i, 'Cancelling'], [/^(move|reschedule)/i, 'Moving'], [/^(search|find|look ?up|open)/i, 'Searching'],
  [/^close/i, 'Closing'], [/^reopen/i, 'Reopening'], [/^publish/i, 'Publishing'], [/^share/i, 'Preparing'], [/^(mark|check)/i, 'Updating'],
];
export const busyLabel = (text) => (VERBS.find(([re]) => re.test(String(text || '').trim())) || [, 'Working'])[1];

function startLoading(button, label) {
  if (!button || button.classList.contains('is-busy')) return null;
  const rect = button.getBoundingClientRect();
  const prev = { width: button.style.width, minWidth: button.style.minWidth };
  if (rect.width) { button.style.width = `${rect.width}px`; button.style.minWidth = `${rect.width}px`; }
  button.style.setProperty('--busy-ink', getComputedStyle(button).color);
  const text = label || button.dataset.busy || busyLabel(button.textContent);
  const overlay = document.createElement('span');
  overlay.className = `btn-busy${rect.width < 104 ? ' compact' : ''}`;
  overlay.setAttribute('aria-hidden', 'true');
  overlay.innerHTML = `<span class="bb-dots"><i></i><i></i><i></i></span><span class="bb-label"></span>`;
  overlay.lastChild.textContent = text;
  button.append(overlay);
  button.classList.add('is-busy');
  button.setAttribute('aria-busy', 'true');
  return () => {
    overlay.remove();
    button.classList.remove('is-busy');
    button.removeAttribute('aria-busy');
    button.style.width = prev.width; button.style.minWidth = prev.minWidth;
  };
}

/** Runs an async handler with the button in a loading state, guarding against double submits. */
export async function busy(button, fn, label) {
  if (button?.classList.contains('is-busy')) return undefined;
  const stop = startLoading(button, label);
  try { return await fn(); } finally { stop?.(); }
}

// Any button that starts a server call within a moment of being clicked shows the loader too,
// so every action gives feedback without each screen wiring it up.
let lastClick = { el: null, at: 0 };
if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('button, .btn, .pill');
    if (b && !b.closest('.btn-busy')) lastClick = { el: b, at: performance.now() };
  }, true);
}
/** Attaches a pending promise to the button the user just clicked (if any). Returns the promise. */
export function track(promise) {
  const { el, at } = lastClick;
  if (!el || performance.now() - at > 400 || !el.isConnected || el.classList.contains('is-busy') || el.matches('.icon-btn, .tab, .chip, [data-no-busy]')) return promise;
  lastClick = { el: null, at: 0 };
  const stop = startLoading(el);
  if (stop) promise.then(stop, stop);
  return promise;
}
