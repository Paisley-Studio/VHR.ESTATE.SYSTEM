// Records engine for the estate's operational modules (Pamela's crudPage, grown up): tabbed record
// types, search, status filter, avenue filter, CSV export, add / edit / delete in a modal, every save
// with an audit entry. Writes go straight to Firestore; Security Rules allow them for estate officials.
//
// modulePage(el, { title, icon, lede, tabs: [tab…], extra(root) })
// tab: { key, label, icon, collection, noun, columns: [{ label, render(row), cls }], fields(row) → [field],
//        defaults, toDoc(values, row), order: { orderBy, limit }, statusField, statuses, search(row),
//        summary(rows) → html (optional KPI strip), rowActions(row) → html, onAction(name, row) }
import { html, mount, $, $$, debounce } from '../core/dom.js';
import { icon, empty, pageHead, status as statusBadge } from '../components/ui.js';
import { formModal } from '../components/form.js';
import { confirmDialog } from '../components/modal.js';
import { toast, toastError } from '../components/toast.js';
import * as db from '../services/db.js';
import { downloadCsv, label } from '../core/format.js';
import { isAdmin } from '../core/session.js';

export function modulePage(el, cfg) {
  const root = el.appendChild(document.createElement('div'));
  let tab = cfg.tabs.find((t) => t.key === new URLSearchParams(location.search).get('tab')) || cfg.tabs[0];
  let rows = []; let search = ''; let st = ''; let off = null;
  const counts = {};

  mount(root, html`
    ${pageHead({ title: cfg.title, icon: cfg.icon, lede: cfg.lede, actions: html`${cfg.headActions || ''}<button class="btn" data-csv>${icon('download')}Export CSV</button><button class="btn btn-primary" data-new>${icon('plus')}<span data-noun></span></button>` })}
    ${cfg.tabs.length > 1 ? html`<div class="module-tabs">${cfg.tabs.map((t) => html`<button data-tab="${t.key}">${icon(t.icon || cfg.icon)}${t.label}<span class="count" data-n="${t.key}">·</span></button>`)}</div>` : ''}
    <div data-summary></div>
    <section class="card card-flush">
      <div class="toolbar"><label class="search">${icon('search')}<input class="input" placeholder="Search" data-search></label><select class="select" data-status style="width:auto"></select><span class="grow"></span><span class="small muted" data-count></span></div>
      <div data-list><div class="loading"><div class="spinner"></div></div></div>
    </section>
    <div data-extra></div>`);
  const list = $('[data-list]', root);

  const shown = () => rows.filter((r) => (!st || r[tab.statusField || 'status'] === st) && (!search || (tab.search ? tab.search(r) : JSON.stringify(r)).toLowerCase().includes(search)));
  const render = () => {
    const s = shown();
    $('[data-count]', root).textContent = `${s.length} ${tab.noun}${s.length === 1 ? '' : 's'}`;
    mount($('[data-summary]', root), tab.summary ? tab.summary(rows) : '');
    mount(list, s.length ? html`<div class="table-wrap"><table class="table"><thead><tr>${tab.columns.map((c) => html`<th class="${c.cls || ''}">${c.label}</th>`)}<th class="right">Actions</th></tr></thead><tbody>
      ${s.map((r) => html`<tr class="clickable" data-edit="${r.id}">${tab.columns.map((c) => html`<td class="${c.cls || ''}">${c.render(r)}</td>`)}
        <td class="right nowrap">${tab.rowActions ? tab.rowActions(r) : ''}<button class="btn btn-sm" data-edit="${r.id}">${icon('pencil')}</button>${tab.canDelete === false || (tab.adminDelete && !isAdmin()) ? '' : html`<button class="btn btn-sm btn-danger" data-del="${r.id}" aria-label="Delete">${icon('trash-2')}</button>`}</td></tr>`)}
    </tbody></table></div>` : empty({ icon: tab.icon || cfg.icon, title: rows.length ? 'Nothing matches' : `No ${tab.noun}s yet`, text: tab.emptyText || '', action: html`<button class="btn btn-primary" data-new>${icon('plus')}Add ${tab.noun}</button>` }));
  };
  const load = () => {
    off?.(); rows = []; st = ''; search = ''; $('[data-search]', root).value = '';
    $$('[data-tab]', root).forEach((b) => b.classList.toggle('on', b.dataset.tab === tab.key));
    $('[data-noun]', root).textContent = `Add ${tab.noun}`;
    const sts = tab.statuses || [];
    const sel = $('[data-status]', root); sel.hidden = !sts.length;
    mount(sel, html`<option value="">All statuses</option>${sts.map((x) => html`<option value="${x}">${label(x)}</option>`)}`);
    mount(list, html`<div class="loading"><div class="spinner"></div></div>`);
    off = db.watch(tab.collection, tab.order || { orderBy: ['createdAt', 'desc'], limit: 500 }, (r) => { rows = r; counts[tab.key] = r.length; const n = $(`[data-n="${tab.key}"]`, root); if (n) n.textContent = r.length; render(); }, (e) => mount(list, empty({ icon: 'triangle-alert', title: 'Could not load', text: e.message })));
    history.replaceState({}, '', `${location.pathname}?tab=${tab.key}`);
  };

  const edit = (row = null) => formModal({
    title: row ? `Edit ${tab.noun}` : `New ${tab.noun}`, size: tab.size || 'lg', submitLabel: row ? 'Save changes' : `Add ${tab.noun}`,
    fields: tab.fields(row), values: row ? (tab.toForm ? tab.toForm(row) : row) : (typeof tab.defaults === 'function' ? tab.defaults() : tab.defaults || {}),
    onSubmit: async (v) => {
      const data = tab.toDoc ? tab.toDoc(v, row) : v;
      if (!row) data.createdAt = db.serverTimestamp();
      await db.save(tab.collection, row?.id || null, data, `${row ? 'Updated' : 'Added'} ${tab.noun}: ${data.name || data.title || data.ref || ''}`);
      toast(row ? 'Saved.' : `${tab.noun[0].toUpperCase()}${tab.noun.slice(1)} added.`);
    },
  });

  root.addEventListener('click', async (e) => {
    if (cfg.onClick && await cfg.onClick(e, { tab, rows })) return;
    const t = e.target.closest('[data-tab]'); if (t) { tab = cfg.tabs.find((x) => x.key === t.dataset.tab); load(); return; }
    if (e.target.closest('[data-new]')) { edit(); return; }
    if (e.target.closest('[data-csv]')) {
      const s = shown();
      downloadCsv(`VHR-${tab.key}-${new Date().toISOString().slice(0, 10)}.csv`, tab.columns.map((c) => c.label), s.map((r) => tab.columns.map((c) => { const d = document.createElement('div'); d.innerHTML = String(c.render(r)); return d.textContent.trim(); })));
      return;
    }
    const act = e.target.closest('[data-act]');
    if (act) { e.stopPropagation(); const row = rows.find((r) => r.id === act.dataset.id); try { await tab.onAction?.(act.dataset.act, row); } catch (err) { toastError(err); } return; }
    const del = e.target.closest('[data-del]');
    if (del) {
      e.stopPropagation();
      const row = rows.find((r) => r.id === del.dataset.del);
      if (await confirmDialog({ title: `Delete this ${tab.noun}?`, text: 'This cannot be undone. The deletion is recorded in the activity log.', confirmLabel: 'Delete', danger: true })) {
        try { await db.remove(tab.collection, row.id, `Deleted ${tab.noun}: ${row.name || row.title || row.id}`); toast('Deleted.'); } catch (err) { toastError(err); }
      }
      return;
    }
    const ed = e.target.closest('[data-edit]'); if (ed) edit(rows.find((r) => r.id === ed.dataset.edit));
  });
  $('[data-search]', root).addEventListener('input', debounce((e) => { search = e.target.value.toLowerCase(); render(); }, 150));
  $('[data-status]', root).addEventListener('change', (e) => { st = e.target.value; render(); });
  cfg.extra?.($('[data-extra]', root));
  load();
  // Background counts for the other tabs.
  cfg.tabs.filter((t) => t !== tab).forEach((t) => db.count(t.collection).then((n) => { const b = $(`[data-n="${t.key}"]`, root); if (b) b.textContent = n; }).catch(() => {}));
  return () => off?.();
}

// Small helpers for column renderers and fields.
export const st = (v) => statusBadge(v);
export const strong = (a, b) => html`<b>${a || '-'}</b>${b ? html`<br><small class="muted">${b}</small>` : ''}`;
export const sel = (name, labelText, options, extra = {}) => ({ name, label: labelText, type: 'select', options, ...extra });
export const avenueOptions = (avenues, all = true) => [...(all ? [['all', 'Whole estate']] : []), ...avenues.map((a) => [a.id, a.name])];
export const STATUS_OPTS = (list) => list.map((s) => [s, label(s)]);
