// Website: the administrator edits every word and picture of the public website, one category at a
// time (contact details, banner, each part of the home page, the Estate, Community and Contact pages,
// the FAQs and the footer). Saved into settings/estate (see config/site-content.js); visitors see the
// change on their next page view.
import { html, mount, $, $$, busy } from '../core/dom.js';
import { icon, pageHead, card } from '../components/ui.js';
import { renderFields, readForm, bindForm, getPath, setPath } from '../components/form.js';
import { confirmDialog } from '../components/modal.js';
import { toast, toastError } from '../components/toast.js';
import * as db from '../services/db.js';
import { invalidate } from '../services/content.js';
import { ESTATE, FAQS } from '../config/estate.js';
import { SITE, SITE_SECTIONS, mergeSite } from '../config/site-content.js';

const DEFAULTS = { ...ESTATE, faqs: FAQS, site: SITE };
const named = (fields) => fields.filter((f) => f && f.name);

export default async function website({ el, query }) {
  let saved = {}; let values = DEFAULTS;
  let cat = SITE_SECTIONS.find((s) => s.id === query.part) || SITE_SECTIONS[0];
  let dirty = false;

  mount(el, html`
    ${pageHead({ title: 'Website', icon: 'globe', lede: 'Edit every word and picture of the public website. Pick a part on the left, change it, and save: visitors see it on their next page view.',
      actions: html`<a class="btn" href="/" target="_blank" rel="noopener">${icon('arrow-up-right')}Open the website</a>` })}
    <div class="web-grid">
      <nav class="web-cats card" aria-label="Parts of the website">${SITE_SECTIONS.map((s) => html`
        <button class="web-cat" data-cat="${s.id}">${icon(s.icon)}<span><b>${s.label}</b><small>${s.blurb}</small></span></button>`)}</nav>
      <div data-editor><div class="loading"><div class="spinner"></div></div></div>
    </div>`);
  const editor = $('[data-editor]', el);

  const draw = () => {
    $$('.web-cat', el).forEach((b) => b.classList.toggle('on', b.dataset.cat === cat.id));
    const fields = cat.fields;
    mount(editor, card({ title: cat.label, icon: cat.icon,
      actions: html`<a class="btn btn-sm" href="${cat.page}" target="_blank" rel="noopener">${icon('eye')}See it on the site</a>`,
      body: html`<p class="muted small" style="margin-top:0">${cat.blurb}</p>
        <form novalidate data-form>${renderFields(fields, values)}
          <div class="web-save">
            <button class="btn btn-primary" type="submit">${icon('save')}Save ${cat.label.toLowerCase()}</button>
            <button class="btn btn-ghost" type="button" data-reset>${icon('rotate-ccw')}Back to the original</button>
            <span class="small muted" data-state></span>
          </div>
        </form>` }));
    const form = $('[data-form]', editor);
    bindForm(form, fields);
    dirty = false;
    // Only the first change writes the note. Writing it on every change used to loop forever: the note
    // lives inside the form, so writing it was itself a change the watcher below reacted to.
    const mark = () => { if (dirty) return; dirty = true; const s = $('[data-state]', editor); if (s) s.textContent = 'Unsaved changes'; };
    form.addEventListener('input', mark); form.addEventListener('change', mark); form.addEventListener('lines-change', mark);
    // An image chosen from the picker changes its preview without an input event: watch only the previews.
    const watch = new MutationObserver(mark);
    $$('[data-prev]', form).forEach((p) => watch.observe(p, { subtree: true, childList: true, attributes: true, attributeFilter: ['src'] }));
    dirty = false;
  };

  const load = async () => {
    saved = (await db.get('settings', 'estate')) || {};
    values = mergeSite(DEFAULTS, saved);
    draw();
  };

  const save = (form) => {
    const { values: v, valid } = readForm(form, cat.fields);
    if (!valid) return;
    busy($('button[type=submit]', form), async () => {
      try {
        await db.save('settings', 'estate', v, `Website: updated "${cat.label}"`);
        invalidate(); // this browser drops its saved copy at once; visitors get it on their next page view
        toast(`${cat.label}: saved. It is live on the website.`);
        await load();
      } catch (err) { toastError(err); }
    }, 'Saving');
  };

  el.addEventListener('submit', (e) => { e.preventDefault(); save(e.target); });
  el.addEventListener('click', async (e) => {
    const c = e.target.closest('[data-cat]');
    if (c && c.dataset.cat !== cat.id) {
      if (dirty && !(await confirmDialog({ title: 'Leave without saving?', text: `Your changes to "${cat.label}" are not saved yet.`, confirmLabel: 'Leave', danger: true }))) return;
      cat = SITE_SECTIONS.find((s) => s.id === c.dataset.cat);
      history.replaceState(null, '', `/admin/website?part=${cat.id}`);
      draw(); editor.scrollIntoView({ block: 'start', behavior: 'smooth' });
      return;
    }
    if (e.target.closest('[data-reset]')) {
      if (!(await confirmDialog({ title: `Put "${cat.label}" back to the original?`, text: 'Every field in this part goes back to the website\'s original words and pictures. Other parts are not touched.', confirmLabel: 'Restore original', danger: true }))) return;
      const v = {};
      named(cat.fields).forEach((f) => setPath(v, f.name, getPath(DEFAULTS, f.name) ?? (f.type === 'checkbox' ? false : '')));
      try { await db.save('settings', 'estate', v, `Website: restored "${cat.label}" to the original`); invalidate(); toast('Restored.'); await load(); } catch (err) { toastError(err); }
    }
  });
  const leave = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
  addEventListener('beforeunload', leave);
  try { await load(); } catch (err) { mount(editor, card({ body: html`<p class="bad">${err.message}</p>` })); }
  return () => removeEventListener('beforeunload', leave);
}
