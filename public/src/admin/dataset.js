// Data on show (estate administrators): set the imported register aside and keep only the households
// that are ticked, e.g. for a demo or a test run, then bring everyone back with one button. Nothing is
// deleted: the household ids set aside are listed in settings/dataset.hidden and every read (browser
// services/db.js and the Worker's lib/firestore.js) skips those households and every record carrying
// their id (residents, serials, bills, payments, visitors…). People set aside cannot sign in.
import { html, mount, $, busy } from '../core/dom.js';
import { icon, empty, pageHead, badge, alert } from '../components/ui.js';
import { confirmDialog } from '../components/modal.js';
import { toast, toastError } from '../components/toast.js';
import { session } from '../core/session.js';
import * as db from '../services/db.js';
import { content, avenueName } from '../services/content.js';
import { fmtDateTime } from '../core/format.js';

// Kept when nothing has been chosen before: Anthony Kariuki Ngari (8th Avenue, 44) and Edwin Kijana Odendo (8th Avenue, 12).
const DEFAULT_KEEP = [/anthony.*ngari/i, /kijana/i];
const namesOf = (h) => [h.headName, ...(h.family || []).map((f) => f.name)].filter(Boolean);

export default async function dataset({ el }) {
  const { avenues } = await content();
  let rows = []; let q = ''; const keep = new Set();
  mount(el, html`
    ${pageHead({ title: 'Data on show', icon: 'eye', lede: 'Show only the households you tick and set the rest aside. Nothing is deleted: Restore global data brings everyone back with their payments and records.', actions: html`<button class="btn" data-restore>${icon('rotate-ccw')}Restore global data</button><button class="btn btn-primary" data-apply>${icon('eye-off')}Show only the ticked households</button>` })}
    <div data-state></div>
    <section class="card card-flush">
      <div class="toolbar"><label class="search">${icon('search')}<input class="input" placeholder="Name, house or serial" data-q></label>
        <button class="btn btn-sm" data-none>Untick all</button><span class="grow"></span><span class="small muted" data-count></span></div>
      <div data-list><div class="loading"><div class="spinner"></div></div></div>
    </section>`);

  const hidden = () => db.dataset.hidden;
  const drawState = () => mount($('[data-state]', el), hidden().size
    ? alert(html`<b>${rows.length - hidden().size} of ${rows.length} households on show.</b> ${hidden().size} are set aside${db.dataset.by ? ` by ${db.dataset.by}` : ''}${db.dataset.at ? `, ${fmtDateTime(db.dataset.at)}` : ''}. Press Restore global data to bring them all back.`, 'warn', 'eye-off')
    : alert(html`<b>All ${rows.length} households are on show.</b> Tick the ones to keep, then press Show only the ticked households.`, 'info', 'eye'));
  const shown = () => rows.filter((h) => !q || `${h.house} ${namesOf(h).join(' ')} ${h.headSerial || ''} ${avenueName(avenues, h.avenue)}`.toLowerCase().includes(q));
  const draw = () => {
    const s = shown();
    $('[data-count]', el).textContent = `${keep.size} ticked · ${rows.length} households`;
    mount($('[data-list]', el), s.length ? html`<div class="table-wrap"><table class="table"><thead><tr><th style="width:40px">Keep</th><th>Account holder</th><th>Avenue</th><th>House</th><th>Serial</th><th>Now</th></tr></thead><tbody>
      ${s.map((h) => html`<tr><td><input type="checkbox" data-keep="${h.id}" ${keep.has(h.id) ? 'checked' : ''} aria-label="Keep ${h.headName}"></td>
        <td><b>${h.headName || '-'}</b>${(h.family || []).length ? html`<br><small class="muted">${(h.family || []).map((f) => f.name).join(', ')}</small>` : ''}</td>
        <td>${avenueName(avenues, h.avenue)}</td><td>${h.house}</td><td class="mono">${h.headSerial || '-'}</td>
        <td>${hidden().has(h.id) ? badge('Set aside', 'mute') : badge('On show', 'ok')}</td></tr>`)}
    </tbody></table></div>` : empty({ icon: 'house', title: rows.length ? 'Nothing matches' : 'No households yet' }));
  };

  try {
    rows = (await db.listAll('households')).sort((a, b) => String(a.avenue).localeCompare(String(b.avenue), undefined, { numeric: true }) || String(a.house).localeCompare(String(b.house), undefined, { numeric: true }));
  } catch (e) { mount($('[data-list]', el), empty({ icon: 'triangle-alert', title: 'Could not load', text: e.message })); return; }
  const ids = new Set(rows.map((h) => h.id));
  const chosen = hidden().size ? rows.filter((h) => !hidden().has(h.id)).map((h) => h.id)
    : db.dataset.keep.length ? db.dataset.keep : rows.filter((h) => namesOf(h).some((n) => DEFAULT_KEEP.some((re) => re.test(n)))).map((h) => h.id);
  chosen.filter((id) => ids.has(id)).forEach((id) => keep.add(id));
  // The households kept come first when the page opens (rows stay put while ticking).
  rows.sort((a, b) => Number(keep.has(b.id)) - Number(keep.has(a.id)));
  drawState(); draw();

  $('[data-q]', el).addEventListener('input', (e) => { q = e.target.value.trim().toLowerCase(); draw(); });
  el.addEventListener('change', (e) => { const id = e.target.dataset?.keep; if (!id) return; if (e.target.checked) keep.add(id); else keep.delete(id); draw(); });
  el.addEventListener('click', async (e) => {
    if (e.target.closest('[data-none]')) { keep.clear(); draw(); return; }
    const apply = e.target.closest('[data-apply]');
    if (apply) {
      if (!keep.size) { toast('Tick at least one household to keep.', 'info'); return; }
      const kept = rows.filter((h) => keep.has(h.id));
      const ok = await confirmDialog({ title: `Keep ${kept.length} household${kept.length === 1 ? '' : 's'} on show?`, text: `${kept.map((h) => h.headName).join(', ')} stay. The other ${rows.length - kept.length} households, their residents, bills, payments and records are set aside (not deleted) and their residents cannot sign in until you restore global data.`, confirmLabel: 'Set the rest aside' });
      if (!ok) return;
      busy(apply, async () => {
        try {
          await db.save('settings', 'dataset', { hidden: rows.filter((h) => !keep.has(h.id)).map((h) => h.id), keep: [...keep], at: new Date(), by: session.name || '' }, `Data on show: kept ${kept.map((h) => h.headName).join(', ')}; set ${rows.length - kept.length} households aside`);
          toast(`Only ${kept.length} household${kept.length === 1 ? '' : 's'} on show now.`); drawState(); draw();
        } catch (err) { toastError(err); }
      });
      return;
    }
    const restore = e.target.closest('[data-restore]');
    if (restore) {
      if (!hidden().size) { toast('Everyone is already on show.'); return; }
      busy(restore, async () => {
        try {
          await db.save('settings', 'dataset', { hidden: [], keep: [...keep], at: new Date(), by: session.name || '' }, `Data on show: restored global data (${hidden().size} households back)`);
          toast('Global data restored: every household is back.'); drawState(); draw();
        } catch (err) { toastError(err); }
      });
    }
  });
}
