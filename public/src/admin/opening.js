// /admin/opening-balances (and the Finance office): what each household brought into the books' first
// year, per account. Finance types the figures from the registers once, saves with a reason, then locks
// them: the sheet turns dark and read-only (the figures stay visible) and the server refuses changes to
// brought-forward bills. Only an estate administrator can unlock them, in Console → Site security.
// Later years need nothing here: each year's closing balance becomes the next year's opening balance.
import { html, mount, $, busy, debounce } from '../core/dom.js';
import { icon, empty, pageHead, badge, alert } from '../components/ui.js';
import { formModal } from '../components/form.js';
import { confirmDialog } from '../components/modal.js';
import { toast, toastError } from '../components/toast.js';
import { api } from '../services/api.js';
import { content, avenueName } from '../services/content.js';
import { session, isAdmin, positions } from '../core/session.js';
import { powersIn } from '../config/offices.js';
import { money, sum, downloadCsv, fmtDateTime } from '../core/format.js';

const bal = (n) => html`<span class="${n < 0 ? 'neg' : n > 0 ? 'pos' : 'muted'}">${n < 0 ? `(${money(-n)})` : money(n)}</span>`;
const words = (n) => (n < 0 ? `${money(-n)} owed` : n > 0 ? `${money(n)} in credit` : 'nil');
const hh = (n) => `${n} household${n === 1 ? '' : 's'}`;
const kpiBal = (n) => html`<b class="${n < 0 ? 'neg' : ''}">${n < 0 ? `(${money(-n)})` : money(n)}</b>`;
const canEdit = () => !session.acting || powersIn(positions(), session.acting).routes.includes('POST /admin/opening-balances');

export default async function opening({ el }) {
  const { avenues } = await content();
  let data = { year: '', lock: { locked: false }, rows: [] };
  let q = ''; let av = '';
  const edits = new Map(); // household → { estate?, avenue? } typed but not saved

  mount(el, html`
    ${pageHead({ title: 'Opening balances', icon: 'lock', lede: 'What each household brought into the books. Negative (red, in brackets) = owed; positive = paid ahead.', actions: html`<button class="btn" data-csv>${icon('download')}CSV</button><span data-lockbtn></span>` })}
    <div data-banner></div>
    <div class="kpi-band" data-kpis></div>
    <section class="card card-flush">
      <div class="toolbar"><label class="search">${icon('search')}<input class="input" placeholder="House or name" data-q></label>
        <select class="select" data-av style="width:auto"><option value="">All avenues</option>${avenues.map((a) => html`<option value="${a.id}">${a.name}</option>`)}</select><span class="grow"></span></div>
      <div class="ob-sheet" data-sheet><div class="loading"><div class="spinner"></div></div></div>
    </section>
    <div class="ob-savebar" data-savebar hidden><span data-count></span><button class="btn" data-discard>${icon('x')}Discard</button><button class="btn btn-primary" data-save>${icon('save')}Save changes</button></div>`);

  const locked = () => data.lock.locked === true;
  const value = (r, k) => (edits.get(r.id)?.[k] ?? (k === 'estate' ? r.estate : r.avenueBal));
  const visible = () => data.rows.filter((r) => (!av || r.avenue === av) && (!q || `${r.house} ${r.name} ${r.serial}`.toLowerCase().includes(q)))
    .sort((a, b) => a.avenue.localeCompare(b.avenue) || String(a.house).localeCompare(String(b.house), undefined, { numeric: true }));

  const drawHead = () => {
    const y = data.year;
    mount($('[data-lockbtn]', el), !locked() && canEdit() ? html` <button class="btn btn-primary" data-lock>${icon('lock')}Lock opening balances</button>` : '');
    mount($('[data-banner]', el), locked()
      ? html`<div class="ob-banner">${icon('lock')}<div><b>Opening balances are locked</b><p>Locked${data.lock.by ? ` by ${data.lock.by}` : ''}${data.lock.at ? ` on ${fmtDateTime(data.lock.at)}` : ''}. The figures are read-only and the books cannot be changed from here.
          ${isAdmin() ? html`To correct one, unlock them in <a href="/admin/site-security">Site security</a>.` : 'An estate administrator can unlock them in Site security if a correction is needed.'}</p></div></div>`
      : alert(html`Enter each household’s balance at the start of <b>${y}</b> from the registers, then save. When the figures are agreed, press <b>Lock opening balances</b>. From ${Number(y) + 1} on, each year’s closing balance becomes the next year’s opening balance by itself, so this is done once.`, 'info', 'info'));
    const rows = data.rows;
    const all = rows.flatMap((r) => [value(r, 'estate'), r.hasAvenue ? value(r, 'avenue') : 0]);
    mount($('[data-kpis]', el), html`
      <div class="kpi dark"><small>${icon('wallet')}Owed into ${y}</small><b>${money(-sum(all.filter((n) => n < 0), (n) => n))}</b><span>${hh(rows.filter((r) => value(r, 'estate') < 0 || (r.hasAvenue && value(r, 'avenue') < 0)).length)}</span></div>
      <div class="kpi"><small>Paid ahead into ${y}</small><b>${money(sum(all.filter((n) => n > 0), (n) => n))}</b><span>${hh(rows.filter((r) => value(r, 'estate') > 0 || (r.hasAvenue && value(r, 'avenue') > 0)).length)}</span></div>
      <div class="kpi"><small>Estate kitty, net</small>${kpiBal(sum(rows, (r) => value(r, 'estate')))}</div>
      <div class="kpi"><small>Avenue levies, net</small>${kpiBal(sum(rows.filter((r) => r.hasAvenue), (r) => value(r, 'avenue')))}</div>`);
  };

  const input = (r, k) => {
    const v = value(r, k); const changed = edits.get(r.id)?.[k] !== undefined;
    return html`<input class="input mono ob-input ${v < 0 ? 'is-neg' : ''} ${changed ? 'is-changed' : ''}" type="number" step="any" inputmode="decimal" value="${v}" data-hh="${r.id}" data-k="${k}" aria-label="${k === 'estate' ? 'Estate kitty' : 'Avenue levy'} opening balance, House ${r.house}" ${locked() || !canEdit() ? 'disabled' : ''}>`;
  };
  const drawSheet = () => {
    const list = visible();
    const sheet = $('[data-sheet]', el);
    sheet.classList.toggle('is-locked', locked());
    mount(sheet, list.length ? html`<div class="table-wrap"><table class="table ob-table"><thead><tr><th>House</th><th>Account holder</th><th>Avenue</th><th class="right">Estate kitty</th><th class="right">Avenue levy</th></tr></thead><tbody>
      ${list.map((r) => html`<tr class="${edits.has(r.id) ? 'hl-row' : ''}"><td><b>${r.house}</b></td><td>${r.name}<br><small class="mono muted">${r.serial}</small></td><td class="small">${avenueName(avenues, r.avenue)}</td>
        <td class="right">${input(r, 'estate')}</td><td class="right">${r.hasAvenue ? input(r, 'avenue') : html`<span class="muted small">no avenue levy</span>`}</td></tr>`)}
      </tbody><tfoot><tr><td></td><td>Totals (${list.length})</td><td></td><td class="right mono">${bal(sum(list, (r) => value(r, 'estate')))}</td><td class="right mono">${bal(sum(list.filter((r) => r.hasAvenue), (r) => value(r, 'avenue')))}</td></tr></tfoot></table></div>
      ${locked() ? html`<div class="ob-lockmark" aria-hidden="true">${icon('lock')}<span>Locked</span></div>` : ''}`
      : empty({ icon: 'users', title: 'No households', text: q || av ? 'Nothing matches the search.' : 'Register households first.' }));
  };
  const drawBar = () => {
    const bar = $('[data-savebar]', el);
    bar.hidden = !edits.size || locked();
    mount($('[data-count]', el), `${hh(edits.size)} changed`);
  };
  const draw = () => { drawHead(); drawSheet(); drawBar(); };

  const load = async () => {
    try { data = await api.get('/admin/opening-balances'); } catch (err) { mount($('[data-sheet]', el), empty({ icon: 'triangle-alert', title: 'Could not load', text: err.message })); return; }
    if (locked()) edits.clear();
    draw();
  };

  el.addEventListener('input', (e) => {
    const i = e.target.closest('.ob-input');
    if (!i || locked()) return;
    const r = data.rows.find((x) => x.id === i.dataset.hh); if (!r) return;
    const k = i.dataset.k; const n = i.value === '' ? 0 : Math.round(Number(i.value) * 100) / 100;
    if (!Number.isFinite(n)) return;
    const saved = k === 'estate' ? r.estate : r.avenueBal;
    const cur = { ...(edits.get(r.id) || {}) };
    if (n === saved) delete cur[k]; else cur[k] = n;
    if (Object.keys(cur).length) edits.set(r.id, cur); else edits.delete(r.id);
    i.classList.toggle('is-neg', n < 0); i.classList.toggle('is-changed', k in cur);
    i.closest('tr').classList.toggle('hl-row', edits.has(r.id));
    drawHead(); drawBar();
  });

  el.addEventListener('click', async (e) => {
    if (e.target.closest('[data-csv]')) {
      downloadCsv(`VHR-opening-balances-${data.year}.csv`, ['Avenue', 'House', 'Account holder', 'Serial', `Estate kitty opening ${data.year} (KES)`, `Avenue levy opening ${data.year} (KES)`],
        visible().map((r) => [avenueName(avenues, r.avenue), r.house, r.name, r.serial, value(r, 'estate'), r.hasAvenue ? value(r, 'avenue') : '']));
      return;
    }
    if (e.target.closest('[data-discard]')) { edits.clear(); draw(); return; }
    if (e.target.closest('[data-save]')) {
      const changes = [...edits].map(([household, v]) => ({ household, ...v }));
      const preview = changes.slice(0, 8).map((c) => { const r = data.rows.find((x) => x.id === c.household); return html`<li>House ${r.house}: ${'estate' in c ? `estate ${words(r.estate)} → ${words(c.estate)}` : ''}${'estate' in c && 'avenue' in c ? ' · ' : ''}${'avenue' in c ? `avenue ${words(r.avenueBal)} → ${words(c.avenue)}` : ''}</li>`; });
      await formModal({
        title: 'Save opening balances', size: 'md', submitLabel: 'Save balances',
        intro: html`<p class="muted">${changes.length} household${changes.length === 1 ? '' : 's'}:</p><ul class="small">${preview}${changes.length > 8 ? html`<li>… and ${changes.length - 8} more</li>` : ''}</ul>
          <p class="small muted">Arrears go on a “Balance brought forward from ${Number(data.year) - 1}” bill; credit is added to the household’s credit and pays its oldest unpaid months.</p>`,
        fields: [{ name: 'reason', label: 'Reason for the change', required: true, maxlength: 200, placeholder: 'e.g. Opening balances from the 2025 contributions register', hint: 'Saved in the activity log with the old and new figures.' }],
        onSubmit: async (v) => {
          const res = await api.post('/admin/opening-balances', { changes, reason: v.reason });
          if (res.failed?.length) toastError(new Error(`${res.failed.length} could not be saved: ${res.failed[0].error}`));
          else toast(`Opening balances saved for ${res.saved} household${res.saved === 1 ? '' : 's'}.`);
          if (res.shortfalls?.length) toastError(new Error(`House ${res.shortfalls.map((s) => s.house).join(', ')}: part of the credit removed had already paid bills. Check those households under Balances & arrears.`));
          edits.clear();
        },
      });
      await load();
      return;
    }
    const lockBtn = e.target.closest('[data-lock]');
    if (lockBtn) {
      if (edits.size) { toastError(new Error('Save or discard your changes before locking.')); return; }
      if (!await confirmDialog({ title: 'Lock opening balances?', text: `The ${data.year} opening balances become read-only for everyone, and brought-forward bills can no longer be edited or removed. Only an estate administrator can unlock them again, in Site security.`, confirmLabel: 'Lock opening balances' })) return;
      busy(lockBtn, async () => { try { await api.post('/admin/opening-balances/lock', {}); toast('Opening balances locked.'); await load(); } catch (err) { toastError(err); } });
    }
  });
  $('[data-q]', el).addEventListener('input', debounce((e) => { q = e.target.value.toLowerCase(); drawSheet(); }, 150));
  $('[data-av]', el).addEventListener('change', (e) => { av = e.target.value; drawSheet(); });
  const beforeUnload = (e) => { if (edits.size) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', beforeUnload);
  await load();
  return () => window.removeEventListener('beforeunload', beforeUnload);
}
