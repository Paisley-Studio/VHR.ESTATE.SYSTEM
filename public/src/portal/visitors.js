// Visitors & vehicles: the resident creates a gate pass for one visitor or a whole group (one gate
// code for all of them) with the time they arrive and the time they leave, signs it on their phone
// and prints, downloads (PDF or image) or shares it. Also lists the household's registered vehicles.
import { html, mount, $, busy } from '../core/dom.js';
import { icon, empty, status, card } from '../components/ui.js';
import { formModal } from '../components/form.js';
import { openModal, confirmDialog } from '../components/modal.js';
import { toast, toastError } from '../components/toast.js';
import { session } from '../core/session.js';
import * as db from '../services/db.js';
import { api } from '../services/api.js';
import { content, avenueName } from '../services/content.js';
import { fmtDateTime, nairobi, phoneRule, kePhone } from '../core/format.js';
import { drawPass, toPdf, toPng, saveBlob, printPages, signaturePad, pageCount } from '../components/visitor-pass.js';

const MAX = 100;
const pad = (n) => String(n).padStart(2, '0');
const local = (d) => { const n = nairobi(d); return `${n.y}-${pad(n.m)}-${pad(n.d)}T${pad(n.h)}:${pad(n.min)}`; };
const at = (s) => new Date(`${s}:00+03:00`);
const span = (v) => (v.arriveAt ? `${fmtDateTime(at(v.arriveAt))} → ${v.leaveAt?.slice(0, 10) === v.arriveAt.slice(0, 10) ? v.leaveAt.slice(11) : fmtDateTime(at(v.leaveAt))}` : fmtDateTime(v.date));
const fileName = (v) => `VHR-visitor-pass-${v.code}`;

/** The pass: preview, the host signs, then PDF / image / print / share. */
async function passModal(v, avenue) {
  const m = openModal({
    title: 'Visitor gate pass', size: 'lg',
    body: html`<div class="vp">
      <div class="vp-preview" data-preview><div class="loading"><div class="spinner"></div></div></div>
      <div class="vp-side">
        <div class="vp-code"><small>Gate code</small><b>${v.code}</b><span>${v.count || 1} visitor${(v.count || 1) > 1 ? 's' : ''} · ${span(v)}</span></div>
        <div data-signed></div>
        <div class="vp-sign" data-signbox>
          <label for="vp-name">Signed by (host)</label>
          <input id="vp-name" class="input" value="${v.signedBy || v.hostName || session.name}" maxlength="100">
          <div class="vp-pad"><canvas data-pad aria-label="Sign here"></canvas><span class="vp-pad-hint">Sign here with your finger or mouse</span></div>
          <div class="row"><button type="button" class="btn btn-sm btn-ghost" data-clear>${icon('rotate-ccw')}Clear</button></div>
        </div>
        <p class="small muted" data-hint>Sign the pass above before you print or download it.</p>
        <div class="vp-actions">
          <button class="btn btn-primary" data-act="pdf" disabled>${icon('file-down')}Download PDF</button>
          <button class="btn" data-act="png" disabled>${icon('image')}Download image</button>
          <button class="btn" data-act="print" disabled>${icon('printer')}Print</button>
          <button class="btn hidden" data-act="share" disabled>${icon('share-2')}Share the pass</button>
          <a class="btn" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(`Hi, your Vigilance Homes gate code is ${v.code} (No. ${v.house}${avenue ? `, ${avenue}` : ''}). Valid ${span(v)}. Show it with your ID at the gate.`)}">${icon('messages-square')}Send code on WhatsApp</a>
        </div>
      </div></div>`,
  });
  const root = m.el;
  let sig = v.signature || ''; let saved = Boolean(v.signature); let editing = !v.signature;
  let signedAt = v.signedAt ? (v.signedAt.toDate?.() || new Date(v.signedAt)) : null;
  let pages = [];
  const nameIn = $('#vp-name', root);
  const render = async () => {
    pages = await drawPass(v, { avenue, signature: sig, signedBy: nameIn.value.trim() || v.hostName, signedAt });
    mount($('[data-preview]', root), html`${pages.map((c, i) => html`<img src="${c.toDataURL('image/jpeg', 0.85)}" alt="Visitor pass page ${i + 1}">`)}${pages.length > 1 ? html`<small class="muted">${pages.length} pages</small>` : ''}`);
  };
  const ready = () => {
    root.querySelectorAll('[data-act]').forEach((b) => { b.disabled = !sig; });
    $('[data-hint]', root).classList.toggle('hidden', Boolean(sig));
    $('[data-signbox]', root).classList.toggle('hidden', !editing);
    mount($('[data-signed]', root), !editing && sig ? html`<p class="vp-ok">${icon('circle-check')}<span>Signed by ${nameIn.value.trim() || v.hostName}${signedAt ? `, ${fmtDateTime(signedAt)}` : ''}. <button class="link-btn" type="button" data-resign>Sign again</button></span></p>` : '');
  };
  const pad1 = signaturePad($('[data-pad]', root), () => {
    sig = pad1.empty ? '' : pad1.toDataURL(); saved = false; signedAt = sig ? new Date() : null;
    $('.vp-pad-hint', root).classList.toggle('hidden', !pad1.empty);
    ready(); render();
  });
  // Keep the signature on the pass (once per new signature) so the gate sees the host signed it.
  const keep = async () => {
    if (saved || !sig) return;
    try { const r = await api.post(`/visitors/${v.id}/sign`, { signature: sig, signedBy: nameIn.value.trim() }); saved = true; Object.assign(v, { signature: sig, signedBy: nameIn.value.trim(), signedAt, qr: r.qr || v.qr }); } catch (e) { console.warn('signature not saved', e); }
  };
  root.addEventListener('click', async (e) => {
    if (e.target.closest('[data-clear]')) { pad1.clear(); return; }
    if (e.target.closest('[data-resign]')) { editing = true; ready(); pad1.clear(); return; }
    const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
    const act = b.dataset.act;
    busy(b, async () => {
      await keep(); await render(); // saving the signature gives older passes their QR code
      if (act === 'pdf') saveBlob(toPdf(pages), `${fileName(v)}.pdf`);
      if (act === 'png') for (let i = 0; i < pages.length; i++) saveBlob(await toPng(pages[i]), `${fileName(v)}${pages.length > 1 ? `-page-${i + 1}` : ''}.png`);
      if (act === 'print') printPages(pages);
      if (act === 'share') {
        const file = new File([toPdf(pages)], `${fileName(v)}.pdf`, { type: 'application/pdf' });
        try { await navigator.share({ files: [file], title: 'Visitor gate pass', text: `Gate code ${v.code}` }); } catch { /* cancelled */ }
      }
    }, act === 'print' ? 'Preparing' : 'Saving');
  });
  nameIn.addEventListener('input', () => { if (sig) { saved = false; render(); } });
  try { if (navigator.canShare?.({ files: [new File(['x'], 'x.pdf', { type: 'application/pdf' })] })) $('[data-act=share]', root).classList.remove('hidden'); } catch { /* not supported */ }
  ready(); render();
}

export default async function visitors({ el, query }) {
  mount(el, html`
    <div class="page-head"><div><h1><span class="page-icon">${icon('id-card')}</span>Visitors & vehicles</h1><p class="lede">Create a gate pass for one visitor or a whole group, with the time they arrive and leave. Sign it, then print, download or share it.</p></div>
      <button class="btn btn-primary" data-new>${icon('user-plus')}New visitor pass</button></div>
    <div class="grid grid-side">
      ${card({ title: 'Visitor passes', icon: 'users', flush: true, body: html`<div data-list><div class="loading"><div class="spinner"></div></div></div>` })}
      ${card({ title: 'Our vehicles', icon: 'car', actions: html`<a class="btn btn-sm" href="/portal/household#vehicles">Manage</a>`, body: html`<div data-cars></div>` })}
    </div>`);
  const c = await content().catch(() => ({ avenues: [] }));
  const avenue = avenueName(c.avenues || [], session.avenue);

  const add = (old = null) => {
    const now = new Date(Date.now() + 15 * 60e3); now.setMinutes(now.getMinutes() < 30 ? 30 : 60, 0, 0);
    const arrive = old?.arriveAt || local(now);
    const leave = old?.leaveAt || local(new Date(Math.max(now.getTime() + 4 * 3600e3, at(`${arrive.slice(0, 10)}T20:00`).getTime())));
    return formModal({
      title: old ? `Edit pass ${old.code}` : 'New visitor pass', submitLabel: old ? 'Save changes' : 'Create pass', size: 'lg',
      intro: old ? html`<p class="small muted">The gate code stays <b>${old.code}</b>. After saving, sign the pass again so the new details carry your signature.</p>` : html`<p class="small muted">Add everyone coming: one pass and one gate code covers the whole group (up to ${MAX}). Only the name is required.</p>`,
      values: { arriveAt: arrive, leaveAt: leave, purpose: old?.purpose || 'guest', note: old?.note || '', guests: old?.guests?.length ? old.guests.map((g) => ({ ...g, phone: g.phone ? g.phone.replace(/^\+254/, '0') : '' })) : old ? [{ name: old.name, phone: old.phone ? old.phone.replace(/^\+254/, '0') : '', vehicle: old.vehicle }] : [{}] },
      fields: [
        { name: 'arriveAt', label: 'Arriving', type: 'datetime-local', required: true, span: 6, ...(old ? {} : { min: local(new Date()) }) },
        { name: 'leaveAt', label: 'Leaving by', type: 'datetime-local', required: true, span: 6, validate: (x, all) => (x && all.arriveAt && x <= all.arriveAt ? 'Must be after the arrival time.' : x && all.arriveAt && at(x) - at(all.arriveAt) > 31 * 864e5 ? 'A pass can cover at most 31 days.' : '') },
        { name: 'purpose', label: 'Purpose', type: 'select', span: 6, options: [['guest', 'Family / friends'], ['event', 'Event / party'], ['delivery', 'Delivery'], ['service', 'Service / repair'], ['domestic', 'Domestic help'], ['other', 'Other']] },
        { name: 'note', label: 'Note for the gate (optional)', span: 6, maxlength: 300, placeholder: 'e.g. Birthday party, 2 cars' },
        { name: 'guests', label: 'Visitors', type: 'lines', addLabel: 'Add another visitor', required: true, fields: [
          { name: 'name', label: 'Full name', required: true, width: '2fr' },
          { name: 'phone', label: 'Phone', type: 'tel', width: '1.3fr' },
          { name: 'idNo', label: 'ID no.', width: '1fr' },
          { name: 'vehicle', label: 'Vehicle plate', width: '1fr' }],
          validate: (list) => (list.length > MAX ? `Up to ${MAX} visitors per pass.` : list.map((g, i) => (g.phone && phoneRule(g.phone) ? `Visitor ${i + 1}: check the phone number.` : '')).find(Boolean) || '') },
      ],
      extraFoot: html`<button type="button" class="btn btn-ghost" data-bulk>${icon('clipboard-paste')}Paste a list</button><span class="small muted" data-count></span>`,
      onMount: (form, m) => {
        const count = () => { const n = [...form.querySelectorAll('[data-lines="guests"] [data-sub="name"]')].filter((i) => i.value.trim()).length; $('[data-count]', m.el).textContent = n ? `${n} visitor${n > 1 ? 's' : ''}` : ''; };
        form.addEventListener('input', count); form.addEventListener('lines-change', count);
        $('[data-bulk]', m.el).addEventListener('click', () => {
          const b = openModal({ title: 'Paste a list of visitors', size: 'sm', body: html`<p class="small muted">One visitor per line. Add a phone number, ID or plate after a comma if you have them: <br><span class="mono">Jane Wanjiru, 0722 123 456, 12345678, KDA 123A</span></p><textarea class="textarea" rows="10" data-paste placeholder="Jane Wanjiru, 0722 123 456\nPeter Otieno\nMary Akinyi, , , KCB 456B"></textarea>`,
            foot: html`<span class="spacer"></span><button class="btn" data-close>Cancel</button><button class="btn btn-primary" data-ok>${icon('plus')}Add to the pass</button>` });
          $('[data-ok]', b.el).addEventListener('click', () => {
            const lines = $('[data-paste]', b.el).value.split('\n').map((l) => l.trim()).filter(Boolean);
            const add1 = $('[data-line-add="guests"]', form);
            lines.forEach((l) => {
              const parts = l.split(/[,\t;]/).map((s) => s.trim());
              let [name, phone = '', idNo = '', vehicle = ''] = parts;
              if (!kePhone(phone) && phone && !idNo) { idNo = phone; phone = ''; }
              const rows = [...form.querySelectorAll('[data-lines="guests"] .line-row')];
              let row = rows.find((r) => !$('[data-sub="name"]', r).value.trim() && !$('[data-sub="phone"]', r).value.trim());
              if (!row) { add1.click(); row = [...form.querySelectorAll('[data-lines="guests"] .line-row')].pop(); }
              $('[data-sub="name"]', row).value = name; $('[data-sub="phone"]', row).value = phone; $('[data-sub="idNo"]', row).value = idNo; $('[data-sub="vehicle"]', row).value = vehicle.toUpperCase();
            });
            count(); b.close();
          });
        });
      },
      onSubmit: async (v) => {
        const r = old ? await api.patch(`/visitors/${old.id}`, v) : await api.post('/visitors', v);
        toast(old ? 'Pass updated. Please sign it again.' : `Pass created: gate code ${r.code}.`);
        setTimeout(() => passModal(r, avenue), 160);
      },
    });
  };

  const off = db.watch('visitors', { where: [['household', '==', session.hh]], orderBy: ['date', 'desc'], limit: 60 }, (rows) => {
    mount($('[data-list]', el), rows.length ? html`<div class="table-wrap"><table class="table"><thead><tr><th>Visitors</th><th>When</th><th>Code</th><th>Status</th><th></th></tr></thead><tbody>
      ${rows.map((v) => html`<tr><td><b>${v.name}</b>${v.guests?.length > 1 ? html`<br><small class="muted">${v.guests.length} visitors${pageCount(v) > 1 ? ` · ${pageCount(v)} pages` : ''}</small>` : ''}${v.vehicle ? html`<br><small class="muted">${icon('car')} ${v.vehicle}</small>` : ''}</td>
        <td>${span(v)}${v.arrivedAt ? html`<br><small class="muted">in ${fmtDateTime(v.arrivedAt)}</small>` : ''}</td><td class="mono"><b>${v.code}</b></td>
        <td>${status(v.status)}${v.signature ? html`<br><small class="muted">${icon('circle-check')} signed</small>` : ''}</td>
        <td class="right nowrap">${v.status !== 'cancelled' ? html`<button class="btn btn-sm btn-primary" data-pass="${v.id}">${icon('printer')}Pass</button>` : ''}${v.status === 'expected' ? html` <button class="btn btn-sm" data-edit="${v.id}" aria-label="Edit pass" title="Edit">${icon('pencil')}</button><button class="btn btn-sm btn-ghost" data-cancel="${v.id}" aria-label="Cancel pass">${icon('ban')}</button>` : ''}</td></tr>`)}
    </tbody></table></div>` : empty({ icon: 'id-card', title: 'No visitor passes yet', text: 'Create a pass, sign it and share it with your visitors.' }));
    el._rows = rows;
  }, (e) => mount($('[data-list]', el), empty({ icon: 'triangle-alert', title: 'Could not load', text: e.message })));
  db.get('households', session.hh).then((h) => mount($('[data-cars]', el), (h?.vehicles || []).length ? html`<div class="stack stack-sm">${h.vehicles.map((v) => html`<div class="list-item"><b>${icon('car')} ${v.plate}</b><br><small class="muted">${[v.make, v.color].filter(Boolean).join(' · ')}</small></div>`)}</div>` : html`<p class="muted small">No vehicles registered.</p>`)).catch(() => {});
  el.addEventListener('click', async (e) => {
    if (e.target.closest('[data-new]')) add();
    const ed = e.target.closest('[data-edit]'); if (ed) add(el._rows.find((v) => v.id === ed.dataset.edit));
    const p = e.target.closest('[data-pass]'); if (p) passModal(el._rows.find((v) => v.id === p.dataset.pass), avenue);
    const x = e.target.closest('[data-cancel]');
    if (x && await confirmDialog({ title: 'Cancel this pass?', text: 'The gate code will stop working.', confirmLabel: 'Cancel pass', danger: true })) {
      try { await api.post(`/visitors/${x.dataset.cancel}/cancel`, {}); toast('Pass cancelled.'); } catch (err) { toastError(err); }
    }
  });
  if (query.new) add();
  return off;
}
