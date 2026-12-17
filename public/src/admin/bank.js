// Bank statements (estate account). Upload the statement (CSV, Excel or PDF), check the preview, import.
// Every line is kept exactly as the bank wrote it; money in is the statement's CREDIT column. No line is
// tied to a house by guessing: a line waits until a resident posts its payment code and amount (Review &
// reconcile claims it then). A line can still be assigned by hand and allocated, or set aside.
// Every import keeps its original file.
import { html, mount, $, $$, busy, debounce } from '../core/dom.js';
import { icon, empty, pageHead, tabs, stat, alert, badge } from '../components/ui.js';
import { openModal, confirmDialog } from '../components/modal.js';
import { formModal } from '../components/form.js';
import { toast, toastError } from '../components/toast.js';
import * as db from '../services/db.js';
import { session, positions } from '../core/session.js';
import { powersIn } from '../config/offices.js';
import { api } from '../services/api.js';
import { uploadFile, pickFiles, fileSize } from '../services/files.js';
import { content, avenueName } from '../services/content.js';
import { money, fmtDate, fmtDateTime, downloadCsv, sum } from '../core/format.js';
import { fileTypeFor, codesOf } from './statement-reader.js';
import { openStatement } from '../components/statement-unlock.js';

// Older imports guessed a household; only a resident's claim or the team's own assignment links a line.
const stateOf = (t) => (t.status === 'matched' && t.matchBy !== 'manual' ? 'unmatched' : t.status === 'allocating' ? 'matched' : t.status);

export default async function bank({ el, route }) {
  const { avenues } = await content();
  let txns = []; let imports = []; let homes = null; let tab = 'unmatched'; let q = ''; let doc = '';
  const canDelete = session.role !== 'resident' || ['bank', 'payments'].some((a) => powersIn(positions(), route?.office || session.acting).can(a, 'delete'));
  // The order the bank printed: each line's place on its statement (newest statement first).
  const posOf = () => { const m = new Map(); imports.forEach((i, r) => (i.lineIds || []).forEach((id, j) => { if (!m.has(id)) m.set(id, r * 100000 + j); })); return m; };
  mount(el, html`
    ${pageHead({ title: 'Bank statements', icon: 'landmark', lede: 'Every line exactly as the bank wrote it. Money in is the Credit column. A line is linked to a house only when the resident posts its payment code.', actions: html`<button class="btn" data-csv>${icon('download')}CSV</button><button class="btn btn-primary" data-upload>${icon('upload')}Upload statement</button>` })}
    <div class="stats" data-stats></div>
    <div class="row row-wrap" style="justify-content:space-between"><div data-tabs></div><div class="row row-wrap"><select class="select" data-doc style="width:auto;max-width:320px" aria-label="Statement"></select><label class="search" style="min-width:220px">${icon('search')}<input class="input" placeholder="Narration, code, amount" data-q></label><span data-bulk></span></div></div>
    <div data-list class="mt"><div class="loading"><div class="spinner"></div></div></div>`);

  const households = async () => { homes ||= (await db.list('households', { limit: 4000 })).filter((h) => h.status !== 'moved_out'); return homes; };
  // One statement only, or every statement: a line belongs to every statement that showed it.
  const inDoc = (t) => { if (!doc) return true; const i = imports.find((x) => x.id === doc); return i ? (Array.isArray(i.lineIds) ? i.lineIds.includes(t.id) : t.importId === i.id) : true; };
  const shown = () => { const pos = posOf(); return scoped().filter((t) => stateOf(t) === tab && (!q || `${t.description} ${t.reference} ${t.credit} ${t.claimName || ''} ${t.house || ''}`.toLowerCase().includes(q)))
    .sort((a, b) => ((pos.get(a.id) ?? 1e12) - (pos.get(b.id) ?? 1e12)) || String(a.date).localeCompare(String(b.date))); };
  let scopedCache = null;
  const scoped = () => (scopedCache ||= txns.filter(inDoc));
  const draw = () => {
    scopedCache = null;
    const sel = $('[data-doc]', el);
    if (sel) mount(sel, html`<option value="">All statements</option>${imports.map((i) => html`<option value="${i.id}" ${i.id === doc ? 'selected' : ''}>${i.fileName || 'Statement'} · ${fmtDate(i.from)} – ${fmtDate(i.to)}</option>`)}`);
    const txns = scoped();
    const n = (s) => txns.filter((t) => stateOf(t) === s).length;
    const money_ = (s) => money(sum(txns.filter((t) => stateOf(t) === s), (t) => t.credit));
    mount($('[data-stats]', el), html`
      ${stat({ label: 'Waiting to be claimed', value: n('unmatched'), icon: 'hourglass', hint: money_('unmatched') })}
      ${stat({ label: 'Claimed by residents', value: n('claimed'), icon: 'user-check', hint: `${money_('claimed')} · in Review & reconcile` })}
      ${stat({ label: 'Receipted', value: n('allocated'), icon: 'receipt', hint: money_('allocated') })}
      ${stat({ label: 'Set aside', value: n('excluded'), icon: 'ban', hint: 'Money out, charges, other' })}`);
    mount($('[data-tabs]', el), tabs([['unmatched', 'Waiting to be claimed', n('unmatched')], ['claimed', 'Claimed', n('claimed')], ...(n('matched') ? [['matched', 'Assigned by hand', n('matched')]] : []), ['allocated', 'Receipted'], ['excluded', 'Set aside'], ['imports', 'Statements', imports.length]], tab));
    mount($('[data-bulk]', el), tab === 'matched' && n('matched') ? html`<button class="btn btn-primary" data-bulk-go>${icon('check-check')}Allocate all ${n('matched')}</button>` : '');
    if (tab === 'imports') {
      mount($('[data-list]', el), imports.length ? html`<section class="card card-flush"><div class="table-wrap"><table class="table"><thead><tr><th class="rc-n">#</th><th>Imported</th><th>File</th><th>Period</th><th class="right">Money in</th><th class="right">New lines</th><th>Payments in / set aside</th><th>Duplicates</th><th></th></tr></thead><tbody>
        ${imports.map((i, k) => html`<tr><td class="rc-n">${k + 1}</td><td>${fmtDateTime(i.createdAt)}<br><small class="muted">${i.by}</small></td><td>${i.fileUrl ? html`<a href="${i.fileUrl}" target="_blank" rel="noopener">${icon('file-text')} ${i.fileName || 'statement'}</a>` : i.fileName}${i.bank ? html`<br><small class="muted">${i.bank}</small>` : ''}</td><td>${fmtDate(i.from)} – ${fmtDate(i.to)}</td><td class="right mono">${money(i.credits)}</td><td class="right">${i.added}</td><td>${(i.matched || 0) + (i.unmatched || 0)} / ${i.excluded}</td><td>${i.duplicates}</td><td class="right">${canDelete ? html`<button class="btn btn-sm btn-danger" data-del-doc="${i.id}" title="Delete this statement and its data">${icon('trash-2')}Delete</button>` : ''}</td></tr>`)}
      </tbody></table></div><div class="table-foot small muted row" style="justify-content:space-between"><span><b>${imports.length}</b> statements</span>${canDelete ? html`<button class="btn btn-sm btn-danger" data-del-all>${icon('trash-2')}Delete all statements</button>` : ''}</div></section>` : empty({ icon: 'file-spreadsheet', title: 'No statements yet', text: 'Upload the estate bank statement to begin.', action: html`<button class="btn btn-primary" data-upload>${icon('upload')}Upload statement</button>` }));
      return;
    }
    const s = shown();
    mount($('[data-list]', el), s.length ? html`<section class="card card-flush"><div class="table-wrap"><table class="table"><thead><tr><th class="rc-n">#</th><th>Date</th><th>Narration (as on the statement)</th><th>Code</th><th class="right">Credit</th><th>Linked to</th><th class="right">Actions</th></tr></thead><tbody>
      ${s.map((t, k) => { const st = stateOf(t); return html`<tr>
        <td class="rc-n">${k + 1}</td><td class="nowrap">${fmtDate(t.date)}</td>
        <td style="max-width:360px"><span class="small mono">${t.description}</span>${t.reference && !t.description.includes(t.reference) ? html`<br><small class="mono muted">${t.reference}</small>` : ''}</td>
        <td class="mono small">${(t.codes || []).join(', ') || '-'}</td>
        <td class="right mono nowrap"><b>${t.credit ? money(t.credit) : html`<span class="muted">−${money(t.debit)}</span>`}</b></td>
        <td class="small">${st === 'allocated' ? html`${t.house ? `House ${t.house}` : ''} <span class="mono">${t.receiptNo || ''}</span><br><small class="muted">${t.allocatedBy || ''}</small>`
          : st === 'claimed' ? html`<b>${t.claimName || 'A resident'}</b><br><small class="muted">${t.house ? `House ${t.house} · ` : ''}${avenueName(avenues, t.avenue)}</small>`
          : st === 'matched' ? html`<b>House ${t.house}</b><br><small class="muted">${avenueName(avenues, t.avenue)} · assigned by hand</small>`
          : st === 'excluded' ? html`<span class="muted">${t.reason}</span>` : html`<span class="muted">Waiting for the resident to post this code</span>`}</td>
        <td class="right nowrap">
          ${st === 'matched' ? html`<button class="btn btn-sm btn-primary" data-alloc="${t.id}">${icon('check')}Allocate</button>` : ''}
          ${st === 'claimed' ? html`<a class="btn btn-sm" href="/admin/finance/reconcile">${icon('scan-line')}Review</a>` : ''}
          ${['matched', 'unmatched'].includes(st) ? html`<button class="btn btn-sm" data-assign="${t.id}" title="For a resident who cannot post the code">${icon('house')}${st === 'matched' ? 'Change' : 'Assign by hand'}</button><button class="btn btn-sm" data-exclude="${t.id}" title="Set aside">${icon('ban')}</button>` : ''}
          ${st === 'excluded' && t.credit ? html`<button class="btn btn-sm" data-reopen="${t.id}">${icon('rotate-ccw')}Reopen</button>` : ''}
          ${st === 'allocated' && t.paymentId ? html`<a class="btn btn-sm" href="/admin/receipts/${t.paymentId}">${icon('receipt')}Receipt</a>` : ''}
        </td></tr>`; })}
    </tbody></table></div><div class="table-foot small muted"><span><b>${s.length}</b> entries · <b>${money(sum(s, (t) => t.credit))}</b> money in · in the order the bank printed them</span></div></section>`
      : empty({ icon: 'landmark', title: { unmatched: 'Nothing waiting', claimed: 'Nothing claimed yet', matched: 'Nothing assigned by hand', allocated: 'Nothing receipted yet', excluded: 'Nothing set aside' }[tab], text: tab === 'unmatched' ? 'Upload a statement: each payment in waits here until the resident posts its code.' : '' }));
  };

  const upload = async () => {
    const [file] = await pickFiles({ accept: '.csv,.xlsx,.xls,.pdf,.txt' });
    if (!file) return;
    let read;
    try { read = await openStatement(file); } catch (e) { toastError(e); return; }
    if (!read) return; // cancelled at the password prompt
    if (!read.lines.length) { toast('No statement lines were found in that file.', 'bad'); return; }
    const lines = read.lines.map((l, i) => ({ ...l, i, keep: true }));
    const ins = lines.filter((l) => l.credit > 0 || l.guess); // money in only, in the bank's order
    const m = openModal({ title: 'Check the statement', size: 'xl', body: html`
      <p class="muted">${icon('file-text')} <b>${file.name}</b> · ${read.kind} · ${fileSize(file.size)} · ${lines.length} lines · money in ${money(sum(lines, (l) => l.credit))}</p>
      ${read.unlocked ? alert('Unlocked with the password you entered. The password was not saved.', 'ok', 'key-round') : ''}
      ${read.note ? alert(read.note, 'warn') : read.proof?.checked ? alert(`All ${read.proof.checked + 1} lines add up with the bank's running balance.`, 'ok', 'circle-check') : ''}
      <div class="form-grid mt"><div class="field span-6"><label>Bank and account (optional)</label><input class="input" data-bank placeholder="e.g. Equity Bank · Estate account"></div></div>
      <div class="table-wrap mt" style="max-height:52vh"><table class="table"><thead><tr><th><input type="checkbox" checked data-all></th><th class="rc-n">#</th><th>Date</th><th>Narration</th><th>Code</th><th class="right">Credit (in)</th><th class="right">Balance</th></tr></thead><tbody>
        ${ins.map((l, k) => html`<tr class="${l.off ? 'row-off' : ''}"><td><input type="checkbox" checked data-keep="${l.i}"></td><td class="rc-n">${k + 1}</td><td class="nowrap">${fmtDate(l.date)}</td><td class="small mono">${l.description}${l.off ? html` ${badge('check', 'warn')}` : ''}${l.guess ? html` ${badge('check', 'warn')} <select class="select" data-dir="${l.i}" style="width:auto;height:28px;padding:0 6px"><option value="in">Money in</option><option value="out">Money out</option></select>` : ''}</td><td class="mono small">${codesOf(l.description, l.reference).join(', ')}</td><td class="right mono"><b>${money(l.credit || l.debit)}</b></td><td class="right mono small">${l.balance != null && l.balance !== '' ? money(l.balance) : ''}</td></tr>`)}
      </tbody></table></div>
      <p class="tiny muted mt"><b>${ins.length}</b> entries, money in only (the Credit column), in the exact order the bank printed them${lines.length > ins.length ? `; the ${lines.length - ins.length} money-out lines are not used for payments` : ''}. Lines already imported from an earlier statement are skipped automatically. Money going out and bank charges are set aside.</p>`,
      foot: html`<button class="btn" data-close>Cancel</button><button class="btn btn-primary" data-go>${icon('upload')}Import statement</button>` });
    m.el.addEventListener('change', (e) => {
      if (e.target.matches('[data-all]')) $$('[data-keep]', m.el).forEach((c) => { c.checked = e.target.checked; });
      if (e.target.matches('[data-dir]')) { const l = lines[Number(e.target.dataset.dir)]; const amt = l.credit || l.debit; if (e.target.value === 'out') { l.debit = amt; l.credit = 0; } else { l.credit = amt; l.debit = 0; } }
    });
    $('[data-go]', m.el).addEventListener('click', (e) => busy(e.target.closest('button'), async () => {
      try {
        const keep = new Set($$('[data-keep]:checked', m.el).map((c) => Number(c.dataset.keep)));
        const rows = lines.filter((l) => keep.has(l.i) || !(l.credit > 0 || l.guess)).map(({ date, description, reference, credit, debit, balance }) => ({ date, description, reference, credit, debit, balance }));
        if (!rows.some((l) => l.credit > 0 || l.debit > 0)) { toast('Choose at least one line.', 'bad'); return; }
        const typed = new File([file], file.name, { type: fileTypeFor(file.name) });
        const up = await uploadFile(typed, 'statement');
        const r = await api.post('/admin/bank/import', { fileUrl: up.url, fileName: file.name, bank: $('[data-bank]', m.el).value, rows });
        m.close();
        if (!r.added) { toast(`Nothing new: all ${r.duplicates} lines were already imported from an earlier statement.`, 'info'); return; }
        toast(`Imported ${r.added} new lines: ${r.unmatched} payments in waiting to be claimed, ${r.excluded} set aside${r.duplicates ? `, ${r.duplicates} duplicates skipped` : ''}.`);
        tab = r.unmatched ? 'unmatched' : 'imports'; draw();
      } catch (err) { toastError(err); }
    }, 'Importing'));
  };

  const assign = async (t) => {
    const list = await households();
    formModal({ title: 'Assign to a household', size: 'md', submitLabel: 'Assign',
      intro: html`<p class="muted">${fmtDate(t.date)} · <b>${money(t.credit)}</b><br><span class="small">${t.description}</span></p>`,
      values: { household: t.household || '' },
      fields: [{ name: 'household', label: 'Household', type: 'select', required: true, options: list.sort((a, b) => a.avenue.localeCompare(b.avenue) || String(a.house).localeCompare(String(b.house), undefined, { numeric: true })).map((h) => [h.id, `${avenueName(avenues, h.avenue)} · House ${h.house} · ${h.headName}`]) }],
      onSubmit: async (v) => { await api.post(`/admin/bank/txns/${t.id}/assign`, v); toast('Assigned. Allocate it when ready.'); } });
  };

  const delDocs = async (target) => {
    const all = target === 'all'; const d = all ? null : imports.find((i) => i.id === target);
    if (!all && !d) return;
    if (!await confirmDialog({ danger: true, title: all ? 'Delete every bank statement?' : `Delete ${d.fileName || 'this statement'}?`,
      text: `This permanently deletes ${all ? `all ${imports.length} statements` : d.fileName || 'this statement'}: the uploaded file${all ? 's' : ''}, the statement lines and the past reconciliations against ${all ? 'them' : 'it'}. It cannot be undone. Payments residents posted are kept and go back to “Waiting for review”; approved payments, receipts and the statement lines behind receipts are kept.`,
      confirmLabel: all ? 'Delete all statements' : 'Delete statement' })) return;
    try {
      const r = await api.post('/admin/bank/imports/delete', all ? { all: true } : { ids: [d.id] });
      if (all || doc === d.id) doc = '';
      window.dispatchEvent(new Event('vhr-data-changed'));
      toast(`Deleted ${r.statements} statement${r.statements > 1 ? 's' : ''}: ${r.lines} lines, ${r.runs} reconciliation${r.runs === 1 ? '' : 's'}, ${r.files} file${r.files === 1 ? '' : 's'}.${r.payments ? ` ${r.payments} payments are back to waiting for review.` : ''}${r.kept ? ` ${r.kept} lines with receipts were kept.` : ''}`);
    } catch (err) { toastError(err); }
  };

  el.addEventListener('click', async (e) => {
    const tb = e.target.closest('[data-tab]'); if (tb) { tab = tb.dataset.tab; draw(); return; }
    if (e.target.closest('[data-upload]')) { upload(); return; }
    const dd = e.target.closest('[data-del-doc]'); if (dd) { delDocs(dd.dataset.delDoc); return; }
    if (e.target.closest('[data-del-all]')) { delDocs('all'); return; }
    if (e.target.closest('[data-csv]')) { downloadCsv('VHR-bank-statement-lines.csv', ['Date', 'Narration', 'Reference', 'Codes', 'Credit (in)', 'Debit (out)', 'Status', 'Claimed by', 'Avenue', 'House', 'Receipt', 'Note'], scoped().map((t) => { const st = stateOf(t); const linked = ['claimed', 'matched', 'allocated'].includes(st); return [t.date, t.description, t.reference, (t.codes || []).join(' '), t.credit, t.debit, st, st === 'claimed' ? t.claimName || '' : '', linked ? avenueName(avenues, t.avenue) : '', linked ? t.house || '' : '', t.receiptNo || '', t.reason || '']; })); return; }
    const by = (attr) => { const b = e.target.closest(`[${attr}]`); return b ? [b, txns.find((t) => t.id === b.getAttribute(attr))] : [null, null]; };
    let [b, t] = by('data-alloc');
    if (t) { busy(b, async () => { try { const r = await api.post(`/admin/bank/txns/${t.id}/allocate`, {}); toast(`Allocated. Receipt ${r.receiptNo}.`); } catch (err) { toastError(err); } }, 'Allocating'); return; }
    [, t] = by('data-assign'); if (t) { assign(t); return; }
    [, t] = by('data-exclude');
    if (t) { formModal({ title: 'Set this line aside', size: 'sm', submitLabel: 'Set aside', fields: [{ name: 'reason', label: 'Why', required: true, placeholder: 'e.g. Not a levy payment, refund, transfer between accounts' }], onSubmit: async (v) => { await api.post(`/admin/bank/txns/${t.id}/exclude`, v); toast('Set aside.'); } }); return; }
    [b, t] = by('data-reopen'); if (t) { busy(b, async () => { try { await api.post(`/admin/bank/txns/${t.id}/reopen`, {}); toast('Reopened.'); } catch (err) { toastError(err); } }); return; }
    const bulk = e.target.closest('[data-bulk-go]');
    if (bulk) {
 const ids = scoped().filter((x) => stateOf(x) === 'matched').map((x) => x.id); const n = ids.length;
      if (!await confirmDialog({ title: `Allocate ${n} payments?`, text: 'Each line you assigned by hand is applied to that household\'s estate bills (oldest first) and a receipt is issued.', confirmLabel: 'Allocate all' })) return;
      busy(bulk, async () => { try { const r = await api.post('/admin/bank/allocate', { ids }); toast(`Allocated ${r.done} payments (${money(r.total)}).${r.failed.length ? ` ${r.failed.length} could not be allocated.` : ''}`, r.failed.length ? 'warn' : 'ok'); } catch (err) { toastError(err); } }, 'Allocating');
    }
  });
  $('[data-q]', el).addEventListener('input', debounce((ev) => { q = ev.target.value.toLowerCase(); draw(); }, 150));
  $('[data-doc]', el).addEventListener('change', (ev) => { doc = ev.target.value; draw(); });

  const subs = [
    db.watch('bank_txns', { orderBy: ['date', 'desc'], limit: 3000 }, (r) => { txns = r; draw(); }, (err) => mount($('[data-list]', el), empty({ icon: 'triangle-alert', title: 'Could not load', text: err.message }))),
    db.watch('bank_imports', { orderBy: ['createdAt', 'desc'], limit: 200 }, (r) => { imports = r; draw(); }, () => {}),
  ];
  return () => subs.forEach((o) => o());
}
