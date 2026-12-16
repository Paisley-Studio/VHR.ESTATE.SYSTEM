// A step-by-step form: one small screen at a time, a progress bar of numbered steps, Back / Next,
// and a review screen at the end with "Edit" links back to each step. Used by the onboarding link
// (/join) and the console's "Add a resident".
//
// wizard({ host, steps, values, finishLabel, onFinish(values, button), onChange })
// step: { key, short, title, lead, icon,
//         choice?: { name, options: [[value, title, text, icon]] }   big tap cards above the fields
//         fields?: (values) => fields                                   schema fields (form.js)
//         skip?: (values) => boolean                                    leave the step out
//         review?: (values) => html (use reviewCards)                   the review screen body
//         check?: (values) => message                                   extra validation }
import { html, mount, $, $$, busy } from '../core/dom.js';
import { icon, alert } from './ui.js';
import { renderFields, readForm, bindForm } from './form.js';

export function wizard({ host, steps: all, values = {}, finishLabel = 'Send', finishIcon = 'send', onFinish }) {
  let at = 0; let dir = 1;
  const steps = () => all.filter((s) => !s.skip?.(values));
  const cur = () => steps()[at];

  const capture = (validate) => {
    const s = cur(); const form = $('[data-wz-form]', host);
    if (!form || !s.fields) return true;
    const { values: v, valid } = readForm(form, s.fields(values));
    Object.assign(values, v);
    if (!validate) { $$('.field-error', form).forEach((e) => e.remove()); $$('.invalid', form).forEach((e) => e.classList.remove('invalid')); return true; }
    if (!valid) return false;
    const msg = s.check?.(values);
    if (msg) { mount($('[data-wz-msg]', host), alert(msg, 'warn', 'info')); return false; }
    return true;
  };

  const draw = () => {
    const list = steps(); const s = list[at]; const last = at === list.length - 1;
    const choice = s.choice;
    mount(host, html`<div class="wz">
      <ol class="wz-steps" style="--n:${list.length}">${list.map((x, i) => html`<li class="${i < at ? 'done' : i === at ? 'now' : ''}"><span>${i < at ? icon('check') : i + 1}</span><b>${x.short}</b></li>`)}<i class="wz-bar" style="--p:${list.length > 1 ? at / (list.length - 1) : 1}"></i></ol>
      <div class="wz-pane ${dir > 0 ? 'from-right' : 'from-left'}">
        <header class="wz-head"><span class="wz-count">Step ${at + 1} of ${list.length}</span><h2>${typeof s.title === 'function' ? s.title(values) : s.title}</h2>${s.lead ? html`<p>${typeof s.lead === 'function' ? s.lead(values) : s.lead}</p>` : ''}</header>
        ${choice ? html`<div class="wz-choices" role="radiogroup">${choice.options.map(([v, t, d, ic]) => html`<button type="button" class="wz-choice ${values[choice.name] === v ? 'on' : ''}" role="radio" aria-checked="${values[choice.name] === v}" data-wz-choice="${v}">
          <span class="wz-ci">${icon(ic || 'circle')}</span><span><b>${t}</b><small>${d}</small></span><span class="wz-tick">${icon('check')}</span></button>`)}</div>` : ''}
        ${s.review ? s.review(values) : ''}
        ${s.fields ? html`<form novalidate data-wz-form>${renderFields(s.fields(values), values)}<button type="submit" hidden></button></form>` : ''}
        ${s.after ? s.after(values) : ''}
      </div>
      <div data-wz-msg></div>
      <footer class="wz-foot">
        ${at ? html`<button type="button" class="btn btn-ghost" data-wz-back>${icon('arrow-left')}Back</button>` : ''}
        <span class="grow"></span>
        ${last ? html`<button type="button" class="btn btn-primary btn-lg" data-wz-finish>${icon(finishIcon)}${finishLabel}</button>`
          : html`<button type="button" class="btn btn-primary btn-lg" data-wz-next>Next${icon('arrow-right')}</button>`}
      </footer></div>`);
    const form = $('[data-wz-form]', host);
    if (form) {
      bindForm(form, s.fields(values));
      form.addEventListener('submit', (e) => { e.preventDefault(); $('[data-wz-next], [data-wz-finish]', host)?.click(); });
      const first = $('input:not([type=checkbox]):not([readonly]), select', form);
      if (first && !matchMedia('(pointer: coarse)').matches) first.focus({ preventScroll: true });
    }
  };
  const go = (to) => { dir = to > at ? 1 : -1; at = Math.max(0, Math.min(to, steps().length - 1)); draw(); host.scrollIntoView?.({ behavior: 'smooth', block: 'start' }); };

  host.addEventListener('click', (e) => {
    const c = e.target.closest('[data-wz-choice]');
    if (c) { capture(false); values[cur().choice.name] = c.dataset.wzChoice; draw(); return; }
    if (e.target.closest('[data-wz-back]')) { capture(false); go(at - 1); return; }
    const ed = e.target.closest('[data-wz-go]');
    if (ed) { const i = steps().findIndex((x) => x.key === ed.dataset.wzGo); if (i >= 0) go(i); return; }
    if (e.target.closest('[data-wz-next]')) {
      const s = cur();
      if (s.choice && !values[s.choice.name]) { mount($('[data-wz-msg]', host), alert('Choose one of the options to continue.', 'warn', 'info')); return; }
      if (capture(true)) go(at + 1);
      return;
    }
    const fin = e.target.closest('[data-wz-finish]');
    if (fin) {
      if (!capture(true)) return;
      busy(fin, async () => {
        try { await onFinish(values, fin, (msg) => mount($('[data-wz-msg]', host), alert(msg, 'bad', 'circle-x'))); } catch (err) { mount($('[data-wz-msg]', host), alert(err.message, 'bad', 'circle-x')); }
      }, finishLabel);
    }
  });
  draw();
  return { go, values, redraw: draw };
}

/** Review blocks: [[stepKey, title, [[label, value], …]], …] → summary cards with Edit links. */
export const reviewCards = (blocks) => html`<div class="wz-review">${blocks.filter(Boolean).map(([key, title, rows]) => html`
  <section class="wz-sum"><header><b>${title}</b><button type="button" class="link-btn" data-wz-go="${key}">${icon('pencil')}Edit</button></header>
  <dl>${rows.filter(Boolean).map(([k, v]) => html`<div><dt>${k}</dt><dd>${v === '' || v === null || v === undefined ? '-' : v}</dd></div>`)}</dl></section>`)}</div>`;
