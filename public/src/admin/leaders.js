// Estate leaders (Console). Two tabs:
//   Leaders                  appoint residents to positions; each position opens an office portal at
//                            /admin/<office> (a tab in the leader's portal, or sign in there by SMS code).
//   Positions & permissions  the administrator creates, edits and deletes positions, and ticks what each
//                            may do: view / add & edit / delete, area by area. Saved in settings/leadership.
import { html, mount, $, $$, busy, debounce } from '../core/dom.js';
import { icon, empty, pageHead, badge, avatar, tabs, alert } from '../components/ui.js';
import { openModal, confirmDialog } from '../components/modal.js';
import { toast, toastError } from '../components/toast.js';
import { isAdmin } from '../core/session.js';
import * as db from '../services/db.js';
import { api } from '../services/api.js';
import { useLeadership, loadLeadership } from '../services/leadership.js';
import { content, avenueName } from '../services/content.js';
import { fmtPhone } from '../core/format.js';
import { POSITION_LIST, POSITIONS, OFFICES, OFFICE_IDS, AREAS, AREA, LEVELS, levelsOf, cleanPerms, positionLabel, leadershipDoc, RESERVED, OFFICE_ICONS, OFFICE_TONES } from '../config/offices.js';

const slug = (s, sep = '-') => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, sep).replace(new RegExp(`^\\${sep}+|\\${sep}+$`, 'g'), '').slice(0, 24);
const LEVEL_WORD = { view: 'view', edit: 'add & edit', delete: 'delete' };

/** "Payments & reconciliation: view, add & edit" for each area a position has. */
function permSummary(perms) {
  const by = {};
  for (const p of perms) { const [a, l] = p.split(':'); (by[a] ||= []).push(l); }
  return AREAS.filter((a) => by[a.id]).map((a) => ({ area: a, levels: levelsOf(a).filter((l) => by[a.id].includes(l)) }));
}

export default async function leaders({ el, query }) {
  const { avenues } = await content();
  await loadLeadership();
  let rows = []; let people = null; let tab = query.tab === 'positions' ? 'positions' : 'leaders';
  const admin = isAdmin();
  mount(el, html`
    ${pageHead({ title: 'Estate leaders', icon: 'crown', lede: 'Appoint residents to the estate’s positions, and decide what each position may see and do. Each leader gets a tab in their portal that opens their office.', actions: admin ? html`<button class="btn" data-newpos>${icon('plus')}New position</button><button class="btn btn-primary" data-add>${icon('user-plus')}Appoint a leader</button>` : '' })}
    <div data-strip></div>
    <div data-tabs class="mt"></div>
    <div data-list class="mt"><div class="loading"><div class="spinner"></div></div></div>`);

  const holdersOf = (pid) => rows.filter((r) => r.positions.includes(pid));
  const drawStrip = () => mount($('[data-strip]', el), html`<div class="office-strip">${OFFICE_IDS.map((o) => html`<a class="office-chip" href="/admin/${o}" style="--office:${OFFICES[o].tone}">${icon(OFFICES[o].icon)}<span><b>${OFFICES[o].name}</b><small>/admin/${o}</small></span></a>`)}</div>`);

  const draw = () => {
    drawStrip();
    mount($('[data-tabs]', el), tabs([['leaders', 'Leaders', rows.length], ['positions', 'Positions & permissions', POSITION_LIST.length]], tab));
    const list = $('[data-list]', el);
    if (tab === 'leaders') {
      mount(list, html`<div class="leader-grid">${POSITION_LIST.map((p) => { const holders = holdersOf(p.id); const o = OFFICES[p.office]; return html`
        <section class="leader-card" style="--office:${o.tone}">
          <header>${icon(o.icon)}<div><b>${p.label}</b><small>${o.name}</small></div></header>
          ${holders.length ? holders.map((r) => html`<div class="leader-row">${avatar(r.name, '', r.photo)}<div><b>${r.name}</b><small>House ${r.house} · ${avenueName(avenues, r.avenue)} · <span class="mono">${r.serial}</span></small></div>${admin ? html`<button class="icon-btn" data-edit="${r.id}" title="Change positions">${icon('pencil')}</button>` : ''}</div>`)
            : html`<p class="muted small leader-empty">Vacant${admin ? html` · <button class="link-btn" data-add="${p.id}">appoint someone</button>` : ''}</p>`}
        </section>`; })}</div>
        ${rows.length ? '' : html`<p class="muted small mt">No leaders yet. Appoint the Treasurer first: the Finance office reviews payments and reconciles the bank statement.</p>`}`);
      return;
    }
    // Positions & permissions, office by office.
    mount(list, html`<div class="pos-admin">${OFFICE_IDS.map((oid) => { const o = OFFICES[oid]; const mine = POSITION_LIST.filter((p) => p.office === oid); return html`
      <section class="pos-office" style="--office:${o.tone}">
        <header>${icon(o.icon)}<div><b>${o.name}</b><small><span class="mono">/admin/${oid}</span> · tab “${o.short}”</small></div>
          ${admin ? html`<button class="btn btn-sm" data-office="${oid}">${icon('pencil')}Office details</button><button class="btn btn-sm" data-newpos="${oid}">${icon('plus')}Position</button>` : ''}</header>
        ${mine.map((p) => { const holders = holdersOf(p.id); return html`
          <div class="pos-row">
            <div class="pos-main"><b>${p.label}</b><small>${holders.length ? `${holders.length} holder${holders.length === 1 ? '' : 's'}: ${holders.map((r) => r.name).join(', ')}` : 'Vacant'}</small>
              <div class="perm-chips">${permSummary(p.perms).map(({ area, levels }) => html`<span class="perm-chip ${levels.length > 1 ? 'strong' : ''}" title="${area.hint}">${area.label}<i>${levels.map((l) => LEVEL_WORD[l]).join(' · ')}</i></span>`)}</div></div>
            ${admin ? html`<div class="pos-acts"><button class="btn btn-sm" data-editpos="${p.id}">${icon('pencil')}Edit</button><button class="icon-btn" data-delpos="${p.id}" title="Delete position">${icon('trash-2')}</button></div>` : ''}
          </div>`; })}
      </section>`; })}</div>
      <p class="muted small mt">${icon('info')} Every leader sees only the pages their positions allow. “Add & edit” and “Delete” always include “View”. Changes apply at once, also to leaders who are signed in.</p>`);
  };

  const load = async () => {
    try { rows = (await api.get('/admin/leaders')).leaders; draw(); } catch (err) { mount($('[data-list]', el), empty({ icon: 'triangle-alert', title: 'Could not load', text: err.message })); }
  };
  const saveSet = async (doc, done) => {
    const res = await api.post('/admin/leadership', doc);
    useLeadership(res);
    if (res.unassigned) await load(); else draw();
    toast(done);
  };

  // ── Office details (name, tab label, address, icon, colour) ──────────────────────────────────────────
  const officeFields = (o = {}, isNew = false) => html`
    <div class="grid grid-2">
      <label class="field"><span class="label">Office name</span><input class="input" data-of="name" value="${o.name || ''}" placeholder="e.g. Finance & Treasury" maxlength="60"></label>
      <label class="field"><span class="label">Tab label in the portal</span><input class="input" data-of="short" value="${o.short || ''}" placeholder="e.g. Treasury" maxlength="20"></label>
    </div>
    ${isNew ? html`<label class="field"><span class="label">Address</span><div class="addr"><span class="mono">/admin/</span><input class="input mono" data-of="slug" placeholder="finance" maxlength="24"></div></label>` : ''}
    <label class="field"><span class="label">What this office does</span><input class="input" data-of="blurb" value="${o.blurb || ''}" placeholder="One line, shown on the office’s front page" maxlength="200"></label>
    <span class="label">Icon and colour</span>
    <div class="icon-pick">${OFFICE_ICONS.map((i) => html`<label title="${i}"><input type="radio" name="of-icon" value="${i}" ${i === (o.icon || 'crown') ? 'checked' : ''}><span>${icon(i)}</span></label>`)}</div>
    <div class="tone-pick">${OFFICE_TONES.map((t) => html`<label><input type="radio" name="of-tone" value="${t}" ${t === (o.tone || OFFICE_TONES[OFFICE_IDS.length % OFFICE_TONES.length]) ? 'checked' : ''}><span style="background:${t}"></span></label>`)}</div>`;
  const readOffice = (root) => {
    const v = (k) => $(`[data-of="${k}"]`, root)?.value.trim() || '';
    return { name: v('name'), short: v('short') || v('name').split(/\s+/)[0], blurb: v('blurb'), icon: $('[name="of-icon"]:checked', root)?.value || 'crown', tone: $('[name="of-tone"]:checked', root)?.value || OFFICE_TONES[0], slug: slug(v('slug')) };
  };
  const wireSlug = (root) => {
    const name = $('[data-of="name"]', root); const s = $('[data-of="slug"]', root); if (!s) return;
    let touched = false; s.addEventListener('input', () => { touched = true; });
    name.addEventListener('input', () => { if (!touched) s.value = slug(name.value.split('&')[0]); });
  };
  const officeProblem = (o, id) => {
    if (!o.name) return 'Give the office a name.';
    if (id !== undefined) {
      if (!/^[a-z][a-z0-9-]{1,23}$/.test(id)) return 'Give the office an address: letters, numbers and dashes, starting with a letter.';
      if (RESERVED.includes(id)) return `/admin/${id} is already a console page. Choose another address.`;
      if (OFFICES[id]) return `/admin/${id} is already ${OFFICES[id].name}.`;
    }
    return '';
  };

  const editOffice = (oid) => {
    const m = openModal({ title: `Office details · ${OFFICES[oid].name}`, size: 'md', body: html`<div class="stack">${officeFields(OFFICES[oid])}<div data-err></div></div>`, foot: html`<button class="btn" data-close>Cancel</button><button class="btn btn-primary" data-save>${icon('save')}Save</button>` });
    $('[data-save]', m.el).addEventListener('click', (e) => busy(e.target.closest('button'), async () => {
      const o = readOffice(m.el); const bad = officeProblem(o);
      if (bad) { mount($('[data-err]', m.el), alert(bad, 'bad', 'circle-x')); return; }
      const doc = leadershipDoc(); const { slug: _s, ...keep } = o; doc.offices[oid] = keep;
      try { await saveSet(doc, `${o.name} saved.`); m.close(); } catch (err) { toastError(err); }
    }, 'Saving'));
  };

  // ── A position: title, office, permissions ──────────────────────────────────────────────────────────
  const editPosition = (pid = '', presetOffice = '') => {
    const p = pid ? POSITIONS[pid] : { label: '', office: presetOffice || OFFICE_IDS[0], perms: [] };
    const has = new Set(p.perms);
    const groups = [...new Set(AREAS.map((a) => a.group))];
    const m = openModal({ title: pid ? `Edit position · ${p.label}` : 'New position', size: 'lg', body: html`
      <div class="stack">
        <div class="grid grid-2">
          <label class="field"><span class="label">Position title</span><input class="input" data-title value="${p.label}" placeholder="e.g. Assistant Secretary" maxlength="60"></label>
          <label class="field"><span class="label">Office it opens</span><select class="select" data-office-pick>${OFFICE_IDS.map((o) => html`<option value="${o}" ${o === p.office ? 'selected' : ''}>${OFFICES[o].name} (/admin/${o})</option>`)}<option value="__new">＋ A new office…</option></select></label>
        </div>
        <div data-newoffice class="pos-newoffice hidden">${officeFields({}, true)}</div>
        <div class="perm-head"><span class="label">Permissions</span><span class="row" style="gap:6px"><button class="btn btn-sm" type="button" data-preset="view">${icon('eye')}View everything</button><button class="btn btn-sm" type="button" data-preset="none">${icon('x')}Clear</button></span></div>
        <div class="perm-table" role="table">
          <div class="perm-tr perm-th" role="row"><span>Area</span>${LEVELS.map(([, w]) => html`<span>${w}</span>`)}</div>
          ${groups.map((g) => html`<div class="perm-group">${g}</div>${AREAS.filter((a) => a.group === g).map((a) => html`
            <div class="perm-tr" role="row" data-area="${a.id}"><span><b>${a.label}</b><small>${a.hint}</small></span>
              ${LEVELS.map(([l, w]) => levelsOf(a).includes(l)
                ? html`<label class="perm-box" title="${a.label}: ${w}"><input type="checkbox" value="${a.id}:${l}" data-level="${l}" ${has.has(`${a.id}:${l}`) ? 'checked' : ''}><span>${icon('check')}</span></label>`
                : html`<span class="perm-na">—</span>`)}</div>`)}`)}
        </div>
        <div data-err></div>
      </div>`, foot: html`<button class="btn" data-close>Cancel</button><button class="btn btn-primary" data-save>${icon('save')}${pid ? 'Save changes' : 'Create position'}</button>` });
    const pick = $('[data-office-pick]', m.el); const nw = $('[data-newoffice]', m.el);
    pick.addEventListener('change', () => nw.classList.toggle('hidden', pick.value !== '__new'));
    wireSlug(nw);
    // "Add & edit" or "Delete" ticks "View"; unticking "View" clears the row.
    $('.perm-table', m.el).addEventListener('change', (e) => {
      const c = e.target.closest('input'); if (!c) return;
      const row = c.closest('[data-area]');
      if (c.checked && c.dataset.level !== 'view') { const v = $('[data-level="view"]', row); if (v) v.checked = true; }
      if (!c.checked && c.dataset.level === 'view') $$('input', row).forEach((x) => { x.checked = false; });
    });
    m.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-preset]'); if (!b) return;
      $$('.perm-table input', m.el).forEach((x) => { x.checked = b.dataset.preset === 'view' ? (x.dataset.level === 'view' || x.checked) : false; });
    });
    $('[data-save]', m.el).addEventListener('click', (e) => busy(e.target.closest('button'), async () => {
      const err = (msg) => mount($('[data-err]', m.el), alert(msg, 'bad', 'circle-x'));
      const label = $('[data-title]', m.el).value.trim();
      const perms = cleanPerms($$('.perm-table input:checked', m.el).map((x) => x.value));
      if (!label) return err('Give the position a title.');
      if (POSITION_LIST.some((x) => x.id !== pid && x.label.toLowerCase() === label.toLowerCase())) return err(`There is already a position called ${label}.`);
      if (!perms.length) return err('Tick at least one permission.');
      const doc = leadershipDoc();
      let office = pick.value;
      if (office === '__new') {
        const o = readOffice(nw); const bad = officeProblem(o, o.slug);
        if (bad) return err(bad);
        const { slug: id, ...keep } = o; doc.offices[id] = keep; office = id;
      }
      let id = pid;
      if (!id) { const base = slug(label, '_') || 'position'; id = /^[a-z]/.test(base) ? base : `p_${base}`; let n = 2; while (doc.positions[id]) id = `${base}_${n++}`; }
      doc.positions[id] = { label, office, perms };
      try { await saveSet(doc, pid ? `${label} saved. Leaders holding it see the change at once.` : `${label} created. Appoint someone from the Leaders tab.`); m.close(); tab = 'positions'; draw(); } catch (x) { toastError(x); }
    }, 'Saving'));
  };

  const deletePosition = async (pid) => {
    const p = POSITIONS[pid]; const holders = holdersOf(pid);
    if (POSITION_LIST.length === 1) { toast('Keep at least one position.', 'warn'); return; }
    const alone = POSITION_LIST.filter((x) => x.office === p.office).length === 1;
    if (!(await confirmDialog({ title: `Delete ${p.label}?`, text: `${holders.length ? `${holders.map((r) => r.name).join(', ')} will lose this position and its office tab at once. ` : ''}${alone ? `It is the only position in ${OFFICES[p.office].name}, so /admin/${p.office} closes too.` : ''}`.trim() || 'The position is removed.', confirmLabel: 'Delete', danger: true }))) return;
    const doc = leadershipDoc(); delete doc.positions[pid];
    try { await saveSet(doc, `${p.label} deleted.`); } catch (err) { toastError(err); }
  };

  // ── Appointing a resident ────────────────────────────────────────────────────────────────────────────
  const everyone = async () => { people ||= (await db.list('residents', { where: [['active', '==', true]], limit: 4000 })).sort((a, b) => a.name.localeCompare(b.name)); return people; };
  const appoint = async (preset = '', rid = '') => {
    if (rid && typeof rid === 'object') { const r = rid; rid = r.id; if (!rows.some((x) => x.id === r.id)) rows = [...rows, { ...r, _new: true }]; }
    const m = openModal({ title: rid ? 'Change positions' : 'Appoint a leader', size: 'md', body: html`
      <div data-pick>${rid ? '' : html`<label class="search">${icon('search')}<input class="input" placeholder="Search by name, house, serial or phone" data-find autofocus></label><div class="pick-list" data-results><p class="muted small">Start typing a resident’s name.</p></div>`}</div>
      <div data-form></div>` });
    const showForm = (r) => {
      const has = new Set(r.positions || (preset ? [preset] : []));
      if (preset) has.add(preset);
      mount($('[data-pick]', m.el), html`<div class="leader-row picked">${avatar(r.name, '', r.photo)}<div><b>${r.name}</b><small>House ${r.house} · ${avenueName(avenues, r.avenue)} · <span class="mono">${r.serial}</span> · ${fmtPhone(r.phone)}</small></div>${rid ? '' : html`<button class="link-btn" data-repick>Change</button>`}</div>`);
      mount($('[data-form]', m.el), html`
        <p class="label mt">Positions</p>
        <div class="pos-list">${POSITION_LIST.map((p) => html`<label class="pos ${has.has(p.id) ? 'on' : ''}" style="--office:${OFFICES[p.office].tone}"><input type="checkbox" value="${p.id}" ${has.has(p.id) ? 'checked' : ''}>${icon(OFFICES[p.office].icon)}<span><b>${p.label}</b><small>${OFFICES[p.office].name}</small></span></label>`)}</div>
        <label class="check mt"><input type="checkbox" data-sms checked><span>Text ${r.name.split(' ')[0]} about a new position</span></label>
        <div class="row mt" style="justify-content:flex-end;gap:8px">${(r.positions || []).length ? html`<button class="btn btn-danger" data-clear>${icon('user-x')}Remove from leadership</button>` : ''}<button class="btn btn-primary" data-save>${icon('save')}Save</button></div>`);
      $$('.pos input', m.el).forEach((c) => c.addEventListener('change', () => c.closest('.pos').classList.toggle('on', c.checked)));
      $('[data-repick]', m.el)?.addEventListener('click', () => { m.close(); appoint(preset); });
      const save = async (positions, btn) => busy(btn, async () => {
        try { const res = await api.post('/admin/leaders', { rid: r.id, positions, sms: $('[data-sms]', m.el)?.checked }); m.close(); toast(positions.length ? `${r.name} is now ${positions.map(positionLabel).join(' and ')}.${res.sms ? ' They were sent an SMS.' : ''}` : `${r.name} was removed from leadership.`); people = null; await load(); } catch (err) { toastError(err); }
      }, 'Saving');
      $('[data-save]', m.el).addEventListener('click', (e) => save($$('.pos input:checked', m.el).map((c) => c.value), e.target.closest('button')));
      $('[data-clear]', m.el)?.addEventListener('click', async (e) => { const b = e.target.closest('button'); if (await confirmDialog({ title: `Remove ${r.name} from leadership?`, text: 'Their office tabs disappear at once.', confirmLabel: 'Remove', danger: true })) save([], b); });
    };
    if (rid) { showForm(rows.find((x) => x.id === rid) || rid); return; }
    const find = $('[data-find]', m.el); const res = $('[data-results]', m.el);
    find.focus();
    find.addEventListener('input', debounce(async () => {
      const q = find.value.trim().toLowerCase();
      if (q.length < 2) { mount(res, html`<p class="muted small">Type at least two letters.</p>`); return; }
      mount(res, html`<div class="loading"><div class="spinner"></div></div>`);
      const list = (await everyone().catch(() => [])).filter((r) => `${r.name} ${r.house} ${r.serial} ${r.phone}`.toLowerCase().includes(q)).slice(0, 12);
      mount(res, list.length ? list.map((r) => html`<button class="leader-row pick" data-rid="${r.id}">${avatar(r.name)}<div><b>${r.name}</b><small>House ${r.house} · ${avenueName(avenues, r.avenue)} · <span class="mono">${r.serial}</span></small></div>${(r.positions || []).length ? badge(r.positions.map(positionLabel).join(', '), 'brand') : ''}</button>`) : html`<p class="muted small">No active resident matches.</p>`);
    }, 200));
    res.addEventListener('click', async (e) => { const b = e.target.closest('[data-rid]'); if (!b) return; const r = (await everyone()).find((x) => x.id === b.dataset.rid); showForm({ ...r, positions: r.positions || [] }); });
  };

  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; history.replaceState(null, '', tab === 'positions' ? '?tab=positions' : location.pathname); draw(); return; }
    const a = e.target.closest('[data-add]'); if (a) { appoint(a.dataset.add || ''); return; }
    const ed = e.target.closest('[data-edit]'); if (ed) { appoint('', ed.dataset.edit); return; }
    const np = e.target.closest('[data-newpos]'); if (np) { editPosition('', np.dataset.newpos || ''); return; }
    const ep = e.target.closest('[data-editpos]'); if (ep) { editPosition(ep.dataset.editpos); return; }
    const dp = e.target.closest('[data-delpos]'); if (dp) { deletePosition(dp.dataset.delpos); return; }
    const of = e.target.closest('[data-office]'); if (of) editOffice(of.dataset.office);
  });
  await load();
  // "Make leader" on the Residents page opens the appointment for that resident.
  if (query.rid && admin) {
    const r = (await everyone().catch(() => [])).find((x) => x.id === query.rid);
    if (r) appoint('', { ...r, positions: r.positions || [] });
  }
}

export { POSITIONS, AREA };
