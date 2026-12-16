// Schema-driven forms with validation.
//
// field: { name, label, type, required, options, span, hint, placeholder, min, max, step, rows,
//          readonly, fields (for type 'lines'), validate(value, all) → message }
// types: text | email | tel | number | date | time | datetime-local | password | select | textarea |
//        checkbox | tags | lines | section | static
// Names may be dotted paths ("insurance.provider"); values are read back as nested objects.
import { html, raw, mount, $, $$, busy } from '../core/dom.js';
import { icon, options } from './ui.js';
import { openModal } from './modal.js';
import { toastError } from './toast.js';

// Show / hide for every password field (one delegated listener for the whole app). Passwords are
// hidden again automatically after 20 seconds so they are never left readable on screen.
if (typeof document !== 'undefined' && !document.__pwToggle) {
  document.__pwToggle = true;
  const setShown = (btn, shown) => {
    const input = btn.parentElement.querySelector('input');
    input.type = shown ? 'text' : 'password';
    btn.setAttribute('aria-pressed', String(shown));
    btn.setAttribute('aria-label', shown ? 'Hide password' : 'Show password');
    btn.title = shown ? 'Hide password' : 'Show password';
    mount(btn, icon(shown ? 'eye-off' : 'eye'));
    clearTimeout(btn._hide);
    if (shown) btn._hide = setTimeout(() => btn.isConnected && setShown(btn, false), 20000);
  };
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pw-toggle]');
    if (!btn) return;
    e.preventDefault();
    setShown(btn, btn.getAttribute('aria-pressed') !== 'true');
    btn.parentElement.querySelector('input').focus();
  });
  // Never submit a form with a password still visible (keeps it out of form history/autofill as text).
  document.addEventListener('submit', (e) => {
    e.target.querySelectorAll?.('[data-pw-toggle][aria-pressed="true"]').forEach((b) => setShown(b, false));
  }, true);
}

export const getPath =(obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
export function setPath(obj, path, value) {
  const keys = path.split('.');
  keys.slice(0, -1).reduce((o, k) => (o[k] ??= {}), obj)[keys.at(-1)] = value;
}

const attrs = (f) => raw([
  f.required ? 'required' : '', f.readonly ? 'readonly' : '',
  f.placeholder ? `placeholder="${String(f.placeholder).replace(/"/g, '&quot;')}"` : '',
  f.min !== undefined ? `min="${f.min}"` : '', f.max !== undefined ? `max="${f.max}"` : '',
  f.step !== undefined ? `step="${f.step}"` : f.type === 'number' ? 'step="any"' : '',
  f.maxlength ? `maxlength="${f.maxlength}"` : '', f.autocomplete ? `autocomplete="${f.autocomplete}"` : '',
].filter(Boolean).join(' '));

function control(f, value, dataAttr) {
  const d = raw(dataAttr);
  if (f.type === 'select') return html`<select class="select" ${d} ${attrs(f)}>${options(f.options || [], value, f.placeholder ?? (f.required ? 'Select…' : '-'))}</select>`;
  if (f.type === 'textarea') return html`<textarea class="textarea" ${d} rows="${f.rows || 3}" ${attrs(f)}>${value ?? ''}</textarea>`;
  if (f.type === 'tags') return html`<input class="input" type="text" ${d} value="${Array.isArray(value) ? value.join(', ') : value ?? ''}" ${attrs(f)}>`;
  if (f.type === 'password') return html`<div class="pw-wrap"><input class="input" type="password" ${d} autocapitalize="off" autocorrect="off" spellcheck="false" ${attrs(f)}><button type="button" class="pw-eye" data-pw-toggle aria-label="Show password" aria-pressed="false" title="Show password">${icon('eye')}</button></div>`;
  if (f.type === 'image') return html`<div class="img-field"><span class="prev" data-prev>${value ? html`<img src="${value}" alt="">` : icon('image')}</span><input class="input" type="text" ${d} value="${value ?? ''}" placeholder="Choose from the media library or paste an image link" ${attrs(f)}><button type="button" class="btn" data-pick-image="${f.kind || 'document'}">${icon('image')}Choose</button></div>`;
  if (f.type === 'file') return html`<div class="img-field"><span class="prev">${icon('file-text')}</span><input class="input" type="text" ${d} value="${value ?? ''}" placeholder="${f.kind === 'video' ? 'Choose a video' : 'Choose a PDF'} from the media library or paste a link" ${attrs(f)}><button type="button" class="btn" data-pick-file="${f.kind || 'pdf'}">${icon('upload')}Choose</button></div>`;
  if (f.type === 'list') return html`<textarea class="textarea" ${d} rows="${f.rows || 4}" ${attrs(f)}>${Array.isArray(value) ? value.join('\n') : value ?? ''}</textarea>`;
  if (f.type === 'checks') {
    const on = new Set(Array.isArray(value) ? value.map(String) : []);
    return html`<div class="checks" ${d}>${(f.options || []).map(([v, t]) => html`<label class="check"><input type="checkbox" value="${v}" ${on.has(String(v)) ? raw('checked') : ''}><span>${t}</span></label>`)}${(f.options || []).length ? '' : html`<span class="hint">${f.emptyText || 'Nothing to choose from yet.'}</span>`}</div>`;
  }
  return html`<input class="input" type="${f.type || 'text'}" ${d} value="${value ?? ''}" ${attrs(f)}>`;
}

function lineRow(f, row = {}) {
  return html`<div class="line-row" style="--cols:${f.fields.map((s) => s.width || '1fr').join(' ')}">
    ${f.fields.map((s) => control({ ...s, placeholder: s.placeholder ?? s.label }, row[s.name] ?? s.default, `data-sub="${s.name}" aria-label="${s.label}"`))}
    <button type="button" class="icon-btn" data-line-remove aria-label="Remove line">${icon('x')}</button>
  </div>`;
}

function fieldHtml(f, values) {
  const value = f.name ? getPath(values, f.name) ?? f.default : undefined;
  const span = `span-${f.span || 12}`;
  if (f.type === 'section') return html`<h4 class="form-section">${f.label}</h4>`;
  if (f.type === 'static') return html`<div class="field ${span}">${f.label ? html`<span class="label">${f.label}</span>` : ''}<div>${f.content}</div></div>`;
  if (f.type === 'checkbox') {
    return html`<div class="field ${span}" data-wrap="${f.name}"><label class="check"><input type="checkbox" data-field="${f.name}" ${value ? raw('checked') : ''}><span>${f.label}${f.required ? html` <span class="req">*</span>` : ''}${f.hint ? html`<br><span class="hint">${f.hint}</span>` : ''}</span></label></div>`;
  }
  if (f.type === 'lines') {
    const rows = Array.isArray(value) && value.length ? value : f.startEmpty ? [] : [{}];
    return html`<div class="field ${span}" data-wrap="${f.name}">
      ${f.label ? html`<span class="label">${f.label}</span>` : ''}
      <div class="line-row line-head" style="--cols:${f.fields.map((s) => s.width || '1fr').join(' ')}">${f.fields.map((s) => html`<span>${s.label}</span>`)}<span></span></div>
      <div class="lines" data-lines="${f.name}">${rows.map((r) => lineRow(f, r))}</div>
      <div><button type="button" class="btn btn-sm btn-ghost" data-line-add="${f.name}">${icon('plus')}${f.addLabel || 'Add line'}</button></div>
    </div>`;
  }
  return html`<div class="field ${span}" data-wrap="${f.name}">
    <label>${f.label}${f.required ? html` <span class="req">*</span>` : ''}</label>
    ${control(f, value, `data-field="${f.name}"`)}
    ${f.hint ? html`<span class="hint">${f.hint}</span>` : ''}
  </div>`;
}

export const renderFields = (fields, values = {}) => html`<div class="form-grid">${fields.filter(Boolean).map((f) => fieldHtml(f, values))}</div>`;

/** Wires add/remove for repeating lines. Call once after the form is in the DOM. */
export function bindForm(root, fields) {
  root.addEventListener('click', (e) => {
    const pick = e.target.closest('[data-pick-image]');
    if (pick) {
      const wrap = pick.closest('.img-field');
      import('./media-picker.js').then((m) => m.pickImage(pick.dataset.pickImage || 'document')).then((url) => {
        if (!url) return;
        $('input', wrap).value = url;
        mount($('[data-prev]', wrap), html`<img src="${url}" alt="">`);
        $('input', wrap).dispatchEvent(new Event('input', { bubbles: true }));
      });
      return;
    }
    const pickPdf = e.target.closest('[data-pick-file]');
    if (pickPdf) {
      const wrap = pickPdf.closest('.img-field');
      import('./media-picker.js').then((m) => m.pickFile(pickPdf.dataset.pickFile || 'pdf')).then((url) => { if (url) { $('input', wrap).value = url; $('input', wrap).dispatchEvent(new Event('input', { bubbles: true })); } });
      return;
    }
    const add = e.target.closest('[data-line-add]');
    const remove = e.target.closest('[data-line-remove]');
    if (add) {
      const f = fields.find((x) => x && x.name === add.dataset.lineAdd);
      const holder = document.createElement('div');
      mount(holder, lineRow(f));
      $(`[data-lines="${f.name}"]`, root).append(holder.firstElementChild);
      root.dispatchEvent(new CustomEvent('lines-change'));
    }
    if (remove) { remove.closest('.line-row').remove(); root.dispatchEvent(new CustomEvent('lines-change')); }
  });
}

const coerce = (f, el) => {
  if (f.type === 'checkbox') return el.checked;
  if (f.type === 'checks') return $$('input:checked', el).map((i) => i.value);
  const v = el.value.trim();
  if (f.type === 'number') return v === '' ? null : Number(v);
  if (f.type === 'tags') return v.split(',').map((s) => s.trim()).filter(Boolean);
  if (f.type === 'list') return v.split('\n').map((s) => s.trim()).filter(Boolean);
  return v;
};

/** Reads and validates. Returns { values, valid }. Invalid fields are marked in place. */
export function readForm(root, fields) {
  const values = {};
  let valid = true;
  $$('.field-error', root).forEach((e) => e.remove());
  $$('.invalid', root).forEach((e) => e.classList.remove('invalid'));
  const fail = (f, message) => {
    valid = false;
    const wrap = $(`[data-wrap="${f.name}"]`, root);
    if (!wrap) return;
    wrap.classList.add('invalid');
    const note = document.createElement('span');
    note.className = 'field-error';
    note.textContent = message;
    wrap.append(note);
  };

  for (const f of fields.filter((x) => x && x.name && x.type !== 'static')) {
    let value;
    if (f.type === 'lines') {
      value = $$(`[data-lines="${f.name}"] .line-row`, root).map((row) => {
        const item = {};
        f.fields.forEach((s) => { item[s.name] = coerce(s, $(`[data-sub="${s.name}"]`, row)); });
        return item;
      }).filter((item) => f.fields.some((s) => item[s.name] !== '' && item[s.name] !== null && item[s.name] !== s.default));
      const incomplete = value.some((item) => f.fields.some((s) => s.required && (item[s.name] === '' || item[s.name] === null)));
      if (incomplete) fail(f, 'Complete or remove unfinished lines.');
      else if (f.required && !value.length) fail(f, 'Add at least one line.');
    } else {
      const el = $(`[data-field="${f.name}"]`, root);
      if (!el) continue;
      value = coerce(f, el);
      const blank = value === '' || value === null || value === false || (Array.isArray(value) && !value.length);
      if (f.required && blank) fail(f, f.type === 'checkbox' ? 'This is required.' : 'Required.');
      else if (!blank && f.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) fail(f, 'Enter a valid email address.');
      else if (!blank && f.type === 'number' && (Number.isNaN(value) || (f.min !== undefined && value < f.min) || (f.max !== undefined && value > f.max))) fail(f, `Enter a number${f.min !== undefined ? ` from ${f.min}` : ''}${f.max !== undefined ? ` to ${f.max}` : ''}.`);
      else if (!blank && f.type === 'password' && f.minLength && value.length < f.minLength) fail(f, `At least ${f.minLength} characters.`);
    }
    setPath(values, f.name, value);
  }
  for (const f of fields.filter((x) => x && x.validate && x.name)) {
    const message = f.validate(getPath(values, f.name), values);
    if (message) fail(f, message);
  }
  if (!valid) $('.invalid input, .invalid select, .invalid textarea', root)?.focus();
  return { values, valid };
}

export function setOptions(select, list, value, placeholder = 'Select…') {
  mount(select, options(list, value, placeholder));
}

/**
 * A form in a modal. onSubmit(values, modal) may throw to keep the modal open with an error.
 * Resolves with onSubmit's return value (or true), or null when dismissed.
 */
export function formModal({ title, fields, values = {}, submitLabel = 'Save', size = '', intro, onSubmit, onMount, extraFoot }) {
  fields = fields.filter(Boolean);
  const m = openModal({
    title, size,
    body: html`<form novalidate>${intro ? html`<div class="mb">${intro}</div>` : ''}${renderFields(fields, values)}<button type="submit" class="hidden"></button></form>`,
    foot: html`${extraFoot || ''}<span class="spacer"></span><button class="btn" data-close>Cancel</button><button class="btn btn-primary" data-submit>${submitLabel}</button>`,
  });
  const form = $('form', m.el);
  const button = $('[data-submit]', m.el);
  bindForm(form, fields);
  onMount?.(form, m);
  const submit = (e) => {
    e?.preventDefault();
    const { values: v, valid } = readForm(form, fields);
    if (!valid) return;
    busy(button, async () => {
      try {
        const result = await onSubmit(v, m);
        if (result !== false) m.close(result ?? true);
      } catch (err) { toastError(err); }
    });
  };
  form.addEventListener('submit', submit);
  button.addEventListener('click', submit);
  return m.closed.then((v) => v ?? null);
}
