// Review & reconcile (Finance office; read-only for Compliance & Audit).
// Residents send payments for review (levy, amount, payment code, screenshots). Upload the bank
// statement and every payment code on it is checked against the submissions:
//   Ready         the code is on the statement with the same amount: approve them all in one tap
//   Discrepancies the amount differs, or the code was already used: correct, approve or reject
//   Not on statement yet   the code is on no statement uploaded so far
// Then download the remittance & reconciliation report (PDF with the estate letterhead, or Excel).
import { html, mount, $, $$, busy, debounce } from '../core/dom.js';
import { icon, empty, pageHead, tabs, stat, alert, badge } from '../components/ui.js';
import { openModal, confirmDialog } from '../components/modal.js';
import { formModal } from '../components/form.js';
import { toast, toastError } from '../components/toast.js';
import { session, positions } from '../core/session.js';
import * as db from '../services/db.js';
import { api } from '../services/api.js';
import { uploadFile, pickFiles, fileSize } from '../services/files.js';
import { content, avenueName } from '../services/content.js';
import { money, fmtDate, fmtDateTime, sum, millis, today, toDate } from '../core/format.js';
import { fileTypeFor } from '../admin/statement-reader.js';
import { openStatement } from '../components/statement-unlock.js';
import { drawDocument, exportPages, saveBlob } from '../components/doc-export.js';
import { powersIn } from '../config/offices.js';

const STATE = {
  match: ['On the statement', 'ok', 'circle-check'],
  amount: ['Amount differs', 'warn', 'triangle-alert'],
  duplicate: ['Code already used', 'bad', 'copy'],
  missing: ['Not on a statement yet', 'mute', 'hourglass'],
};
const levyName = (p) => p.levyLabel || (p.scope === 'avenue' ? 'Avenue levy' : 'Estate levy');

export default async function reconcile({ el, route, query }) {
  const { avenues } = await content();
  const office = route.office || 'finance';
  // A leader without "Payments: add & edit" sees the review but cannot approve, correct or upload.
  const readOnly = session.role === 'resident' && !powersIn(positions(), office).can('payments', 'edit');
  let pend = []; let recent = []; let lines = []; let tab = query.tab || 'ready'; let q = '';
  const picked = new Set();

  mount(el, html`
    ${pageHead({ title: 'Review & reconcile', icon: 'scan-line', lede: readOnly ? 'Read-only: payments residents sent, checked against the bank statement, and what Finance approved.' : 'Upload the bank statement: every payment code on it is checked against what residents sent. Approve what reconciles, resolve the rest, then send the report.',
      actions: html`${readOnly ? '' : html`<button class="btn" data-rescan>${icon('rotate-ccw')}Check again</button><button class="btn btn-primary" data-upload>${icon('upload')}Upload bank statement</button>`}<button class="btn" data-report>${icon('file-down')}Reconciliation report</button>` })}
    <div class="stats" data-stats></div>
    <div class="recon-flow">${[['upload', 'Upload the statement', 'CSV, Excel or PDF from the bank'], ['scan-line', 'Codes are scanned', 'Each payment code is looked up'], ['check-check', 'Approve what matches', 'Receipts go to residents at once'], ['file-down', 'Send the report', 'PDF or Excel with the letterhead']].map(([i, t, s], k) => html`<div><span>${k + 1}</span>${icon(i)}<b>${t}</b><small>${s}</small></div>`)}</div>
    <div class="row row-wrap mt" style="justify-content:space-between"><div data-tabs></div><div class="row row-wrap"><label class="search" style="min-width:220px">${icon('search')}<input class="input" placeholder="Name, house, code" data-q></label><span data-bulk></span></div></div>
    <div data-list class="mt"><div class="loading"><div class="spinner"></div></div></div>`);

  const groups = () => {
    const by = (s) => pend.filter((p) => p.recon?.state === s);
    return { ready: by('match'), issues: [...by('amount'), ...by('duplicate')], missing: by('missing'), unchecked: pend.filter((p) => !p.recon?.state) };
  };
  const unclaimed = () => lines.filter((t) => t.credit > 0 && ['matched', 'unmatched'].includes(t.status));
  const approved = () => recent.filter((p) => p.status === 'confirmed' && (p.levy || p.recon || p.submittedAt));
  const filt = (list) => (!q ? list : list.filter((p) => `${p.payerName} ${p.house} ${p.ref} ${p.serial} ${p.description || ''} ${p.receiptNo || ''}`.toLowerCase().includes(q)));

  const proofs = (p) => { const list = p.proofs?.length ? p.proofs : p.proof?.url ? [p.proof.url] : []; return list.length ? html`<button class="proof-thumbs" data-proofs="${p.id}" title="See the screenshots">${list.slice(0, 3).map((u) => (/\.pdf$/i.test(u) ? html`<span class="pdf">${icon('file-text')}</span>` : html`<img src="${u}" alt="" loading="lazy">`))}${list.length > 3 ? html`<em>+${list.length - 3}</em>` : ''}</button>` : html`<span class="muted small">None</span>`; };
  const who = (p) => html`<b>${p.payerName}</b><br><small class="muted">House ${p.house} · ${avenueName(avenues, p.avenue)}</small>`;
  const bankCell = (p) => (p.recon?.line ? html`<span class="mono">${money(p.recon.bankAmount)}</span><br><small class="muted">${fmtDate(p.recon.bankDate)}</small>` : html`<span class="muted">-</span>`);

  const draw = () => {
    const g = groups();
    mount($('[data-stats]', el), html`
      ${stat({ label: 'Sent for review', value: pend.length, icon: 'inbox', hint: money(sum(pend, (p) => p.amount)) })}
      ${stat({ label: 'Ready to approve', value: g.ready.length, icon: 'circle-check', hint: money(sum(g.ready, (p) => p.amount)), tone: g.ready.length ? 'ok' : '' })}
      ${stat({ label: 'Discrepancies', value: g.issues.length, icon: 'triangle-alert', hint: 'Need a decision', tone: g.issues.length ? 'bad' : '' })}
      ${stat({ label: 'Not on a statement yet', value: g.missing.length + g.unchecked.length, icon: 'hourglass', hint: 'Waiting for the next statement' })}
      ${stat({ label: 'Bank money not claimed', value: money(sum(unclaimed(), (t) => t.credit)), icon: 'landmark', hint: `${unclaimed().length} line${unclaimed().length === 1 ? '' : 's'} no one sent` })}`);
    mount($('[data-tabs]', el), tabs([['ready', 'Ready to approve', g.ready.length], ['issues', 'Discrepancies', g.issues.length], ['missing', 'Not on statement', g.missing.length + g.unchecked.length], ['bank', 'Unclaimed bank money', unclaimed().length], ['approved', 'Approved']], tab));
    const readyIds = g.ready.map((p) => p.id);
    mount($('[data-bulk]', el), !readOnly && tab === 'ready' && g.ready.length ? html`<button class="btn btn-primary" data-approve-all>${icon('check-check')}Approve ${picked.size && picked.size < g.ready.length ? picked.size : `all ${g.ready.length}`} · ${money(sum(g.ready.filter((p) => !picked.size || picked.has(p.id)), (p) => p.amount))}</button>` : '');
    const list = $('[data-list]', el);

    if (tab === 'ready') {
      const rows = filt(g.ready);
      mount(list, rows.length ? html`<section class="card card-flush"><div class="table-wrap"><table class="table recon-table"><thead><tr>${readOnly ? '' : html`<th><input type="checkbox" data-pick-all ${picked.size === readyIds.length ? 'checked' : ''}></th>`}<th>Sent</th><th>Resident</th><th>Levy</th><th>Code</th><th class="right">Amount</th><th>Bank</th><th>Proof</th>${readOnly ? '' : html`<th class="right"></th>`}</tr></thead><tbody>
        ${rows.map((p) => html`<tr class="ok-row">${readOnly ? '' : html`<td><input type="checkbox" data-pick="${p.id}" ${picked.has(p.id) ? 'checked' : ''}></td>`}<td class="nowrap">${fmtDateTime(p.submittedAt || p.createdAt)}</td><td>${who(p)}</td><td>${levyName(p)}</td><td class="mono"><b>${p.ref}</b></td><td class="right mono"><b>${money(p.amount)}</b></td><td>${bankCell(p)}</td><td>${proofs(p)}</td>${readOnly ? '' : html`<td class="right nowrap"><button class="btn btn-sm btn-primary" data-approve="${p.id}">${icon('check')}Approve</button></td>`}</tr>`)}
      </tbody></table></div><div class="table-foot small muted">${rows.length} payments · <b>${money(sum(rows, (p) => p.amount))}</b> · every code and amount found on the bank statement</div></section>`
        : empty({ icon: 'scan-line', title: 'Nothing ready yet', text: pend.length ? 'Upload the latest bank statement: payments whose code and amount appear on it show up here.' : 'When residents send payments for review they appear here.', action: readOnly ? '' : html`<button class="btn btn-primary" data-upload>${icon('upload')}Upload bank statement</button>` }));
    } else if (tab === 'issues' || tab === 'missing') {
      const rows = filt(tab === 'issues' ? g.issues : [...g.missing, ...g.unchecked]);
      mount(list, rows.length ? html`<div class="rc-list">${rows.map((p) => { const s = STATE[p.recon?.state] || ['Not checked yet', 'mute', 'hourglass']; return html`
        <article class="rc-issue tone-${s[1]}">
          <div class="rc-head">${icon(s[2])}<b>${s[0]}</b><span class="muted small">${p.recon?.note || 'Upload a statement, or press Check again.'}</span></div>
          <div class="rc-body">
            <div>${who(p)}</div>
            <div><small class="muted">Levy</small><b>${levyName(p)}</b></div>
            <div><small class="muted">Code</small><b class="mono">${p.ref}</b></div>
            <div><small class="muted">Resident says</small><b class="mono">${money(p.amount)}</b></div>
            <div><small class="muted">Bank shows</small>${p.recon?.line ? html`<b class="mono ${Math.abs((p.recon.bankAmount || 0) - p.amount) > 1 ? 'text-bad' : ''}">${money(p.recon.bankAmount)}</b><small class="muted">${fmtDate(p.recon.bankDate)}</small>` : html`<b class="muted">-</b>`}</div>
            <div>${proofs(p)}</div>
          </div>
          ${p.financeNote ? html`<p class="small muted">${icon('pencil')} ${p.financeNote}${p.correctedBy ? ` · ${p.correctedBy}` : ''}</p>` : ''}
          ${readOnly ? '' : html`<div class="rc-actions">
            ${p.recon?.state === 'amount' ? html`<button class="btn btn-sm btn-primary" data-approve-bank="${p.id}">${icon('check')}Approve ${money(p.recon.bankAmount)} (bank amount)</button>` : ''}
            ${p.recon?.state !== 'duplicate' ? html`<button class="btn btn-sm" data-approve="${p.id}">${icon('check')}Approve ${money(p.amount)}${p.recon?.state === 'missing' || !p.recon ? ' anyway' : ''}</button>` : ''}
            <button class="btn btn-sm" data-correct="${p.id}">${icon('pencil')}Correct</button>
            <button class="btn btn-sm btn-danger" data-reject="${p.id}">${icon('x')}Reject</button>
          </div>`}
        </article>`; })}</div>`
        : empty({ icon: 'circle-check', title: tab === 'issues' ? 'No discrepancies' : 'Nothing waiting', text: tab === 'issues' ? 'Every payment checked so far agrees with the bank.' : '' }));
    } else if (tab === 'bank') {
      const rows = filt(unclaimed().map((t) => ({ ...t, payerName: t.payerName || '', ref: (t.codes || [])[0] || t.reference || '' })));
      mount(list, rows.length ? html`<section class="card card-flush"><div class="table-wrap"><table class="table"><thead><tr><th>Date</th><th>Narration</th><th>Code</th><th class="right">Amount</th><th>Matched to</th><th class="right"></th></tr></thead><tbody>
        ${rows.map((t) => html`<tr><td class="nowrap">${fmtDate(t.date)}</td><td class="small" style="max-width:320px">${t.description}</td><td class="mono small">${(t.codes || []).join(', ') || '-'}</td><td class="right mono"><b>${money(t.credit)}</b></td><td>${t.household ? html`House ${t.house}<br><small class="muted">by ${t.matchBy || 'name'}</small>` : html`<span class="muted">Nobody yet</span>`}</td><td class="right"><a class="btn btn-sm" href="/admin/${office}/bank">${icon('arrow-right')}Open</a></td></tr>`)}
      </tbody></table></div><div class="table-foot small muted">Money that arrived in the bank but no resident sent a code for. Allocate it under Bank statements.</div></section>`
        : empty({ icon: 'landmark', title: 'Every bank credit is accounted for' }));
    } else {
      const rows = filt(approved()).sort((a, b) => millis(b.confirmedAt) - millis(a.confirmedAt));
      mount(list, rows.length ? html`<section class="card card-flush"><div class="table-wrap"><table class="table"><thead><tr><th>Approved</th><th>Resident</th><th>Levy</th><th>Code</th><th class="right">Amount</th><th>Receipt</th><th>By</th></tr></thead><tbody>
        ${rows.map((p) => html`<tr><td class="nowrap">${fmtDateTime(p.confirmedAt)}</td><td>${who(p)}</td><td>${levyName(p)}</td><td class="mono">${p.ref || '-'}</td><td class="right mono"><b>${money(p.amount)}</b></td><td><a href="/admin/${office}/receipt/${p.id}" class="mono">${p.receiptNo}</a></td><td class="small">${p.confirmedBy || ''}</td></tr>`)}
      </tbody></table></div></section>` : empty({ icon: 'receipt', title: 'Nothing approved yet' }));
    }
  };

  // ── Actions ──
  const find = (id) => pend.find((p) => p.id === id);
  const approve = (ids, extra = {}) => api.post('/admin/recon/approve', { ids, ...extra });
  const showProofs = (p) => {
    const list = p.proofs?.length ? p.proofs : [p.proof?.url].filter(Boolean);
    openModal({ title: `${p.payerName} · ${p.ref}`, size: 'lg', body: html`<p class="muted">${levyName(p)} · ${money(p.amount)} · sent ${fmtDateTime(p.submittedAt || p.createdAt)}${p.note ? html`<br>${icon('message-square')} ${p.note}` : ''}</p>
      <div class="proof-gallery">${list.map((u) => (/\.pdf$/i.test(u) ? html`<a class="btn" href="${u}" target="_blank" rel="noopener">${icon('file-text')}Open the PDF</a>` : html`<a href="${u}" target="_blank" rel="noopener"><img src="${u}" alt="Payment screenshot"></a>`))}</div>` });
  };

  const upload = async () => {
    const [file] = await pickFiles({ accept: '.csv,.xlsx,.xls,.pdf,.txt' });
    if (!file) return;
    let read;
    try { read = await openStatement(file); } catch (e) { toastError(e); return; }
    if (!read) return; // cancelled at the password prompt
    if (!read.lines.length) { toast('No statement lines were found in that file.', 'bad'); return; }
    const credits = read.lines.filter((l) => l.credit > 0);
    const m = openModal({ title: 'Upload bank statement', size: 'lg', body: html`
      <div class="recon-upload">${icon('file-spreadsheet')}<div><b>${file.name}</b><span>${read.kind} · ${fileSize(file.size)} · ${read.lines.length} lines · ${credits.length} payments in · ${money(sum(credits, (l) => l.credit))}</span></div></div>
      ${read.note ? alert(read.note, 'warn') : ''}
      <div class="field mt"><label>Bank and account (optional)</label><input class="input" data-bank placeholder="e.g. Equity Bank · Estate account"></div>
      <div class="table-wrap mt" style="max-height:40vh"><table class="table"><thead><tr><th>Date</th><th>Narration</th><th class="right">In</th><th class="right">Out</th></tr></thead><tbody>
        ${read.lines.slice(0, 60).map((l) => html`<tr><td class="nowrap">${fmtDate(l.date)}</td><td class="small">${l.description}</td><td class="right mono">${l.credit ? money(l.credit) : ''}</td><td class="right mono">${l.debit ? money(l.debit) : ''}</td></tr>`)}
      </tbody></table></div>${read.lines.length > 60 ? html`<p class="tiny muted">…and ${read.lines.length - 60} more lines.</p>` : ''}
      <p class="tiny muted mt">Lines already imported are skipped. Every payment code in the narrations is checked against what residents sent.</p>`,
      foot: html`<button class="btn" data-close>Cancel</button><button class="btn btn-primary" data-go>${icon('scan-line')}Upload and reconcile</button>` });
    $('[data-go]', m.el).addEventListener('click', (e) => busy(e.target.closest('button'), async () => {
      try {
        const rows = read.lines.map(({ date, description, reference, credit, debit, balance }) => ({ date, description, reference, credit, debit, balance }));
        const up = await uploadFile(new File([file], file.name, { type: fileTypeFor(file.name) }), 'statement');
        const r = await api.post('/admin/bank/import', { fileUrl: up.url, fileName: file.name, bank: $('[data-bank]', m.el).value, rows });
        m.close();
        const c = r.recon || {};
        resultModal(r, c);
        tab = c.match ? 'ready' : (c.amount || c.duplicate) ? 'issues' : tab;
        await load();
      } catch (err) { toastError(err); }
    }, 'Reconciling'));
  };

  const resultModal = (r, c) => openModal({ title: 'Statement reconciled', size: 'md', body: html`
    <div class="recon-result">
      <div class="ok">${icon('circle-check')}<b>${c.match || 0}</b><span>ready to approve</span></div>
      <div class="warn">${icon('triangle-alert')}<b>${(c.amount || 0) + (c.duplicate || 0)}</b><span>discrepancies</span></div>
      <div class="mute">${icon('hourglass')}<b>${c.missing || 0}</b><span>not on this statement</span></div>
    </div>
    <p class="small muted mt">${r.added ?? 0} new statement lines imported${r.duplicates ? `, ${r.duplicates} already imported earlier` : ''}. ${r.unmatched ? `${r.unmatched} credits nobody claimed yet.` : ''}</p>` });

  el.addEventListener('change', (e) => {
    const one = e.target.closest('[data-pick]');
    if (one) { if (one.checked) picked.add(one.dataset.pick); else picked.delete(one.dataset.pick); draw(); return; }
    if (e.target.matches('[data-pick-all]')) { picked.clear(); if (e.target.checked) groups().ready.forEach((p) => picked.add(p.id)); draw(); }
  });
  el.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; draw(); return; }
    if (e.target.closest('[data-upload]')) { upload(); return; }
    if (e.target.closest('[data-report]')) { reportModal(); return; }
    const pr = e.target.closest('[data-proofs]'); if (pr) { const p = find(pr.dataset.proofs) || recent.find((x) => x.id === pr.dataset.proofs); if (p) showProofs(p); return; }
    const rs = e.target.closest('[data-rescan]');
    if (rs) { busy(rs, async () => { try { const r = await api.post('/admin/recon/rescan', {}); toast(`Checked ${r.checked}: ${r.match} ready, ${r.amount + r.duplicate} discrepancies, ${r.missing} not on a statement.`); await load(); } catch (err) { toastError(err); } }, 'Checking'); return; }
    const all = e.target.closest('[data-approve-all]');
    if (all) {
      const ready = groups().ready.filter((p) => !picked.size || picked.has(p.id));
      if (!await confirmDialog({ title: `Approve ${ready.length} payments?`, text: `${money(sum(ready, (p) => p.amount))} in total. Each was found on the bank statement with the same amount. Every resident gets their receipt at once.`, confirmLabel: `Approve ${ready.length}` })) return;
      busy(all, async () => { try { const r = await approve(ready.map((p) => p.id)); picked.clear(); toast(`Approved ${r.done} payments · ${money(r.total)}.${r.failed.length ? ` ${r.failed.length} could not be approved.` : ''}`, r.failed.length ? 'warn' : 'ok'); await load(); } catch (err) { toastError(err); } }, 'Approving');
      return;
    }
    const ap = e.target.closest('[data-approve]');
    if (ap) { const p = find(ap.dataset.approve); busy(ap, async () => { try { const r = await approve([p.id]); if (r.failed.length) throw new Error(r.failed[0]); toast(`Approved · receipt sent to ${p.payerName.split(' ')[0]}.`); await load(); } catch (err) { toastError(err); } }, 'Approving'); return; }
    const ab = e.target.closest('[data-approve-bank]');
    if (ab) { const p = find(ab.dataset.approveBank); busy(ab, async () => { try { const r = await approve([p.id], { amounts: { [p.id]: p.recon.bankAmount } }); if (r.failed.length) throw new Error(r.failed[0]); toast(`Approved at the bank amount, ${money(p.recon.bankAmount)}.`); await load(); } catch (err) { toastError(err); } }, 'Approving'); return; }
    const co = e.target.closest('[data-correct]');
    if (co) {
      const p = find(co.dataset.correct);
      formModal({ title: `Correct ${p.payerName}'s payment`, size: 'md', submitLabel: 'Save and check again', values: { amount: p.amount, ref: p.ref, note: p.financeNote || '' },
        intro: p.recon?.note ? alert(p.recon.note, 'warn', 'triangle-alert') : '',
        fields: [{ name: 'amount', label: 'Amount (KES)', type: 'number', required: true, span: 6 }, { name: 'ref', label: 'Payment code', required: true, span: 6 }, { name: 'note', label: 'Note (kept on the record)', placeholder: 'e.g. Resident typed 0 for O; confirmed by phone' }],
        onSubmit: async (v) => { await api.post(`/admin/payments/${p.id}/correct`, v); toast('Corrected and checked against the statement again.'); await load(); } });
      return;
    }
    const rj = e.target.closest('[data-reject]');
    if (rj) {
      const p = find(rj.dataset.reject);
      formModal({ title: 'Reject payment', size: 'sm', submitLabel: 'Reject', values: { reason: p.recon?.state === 'duplicate' ? 'This payment code was already used.' : p.recon?.state === 'missing' ? 'We could not find this payment on the estate bank statement.' : '' },
        fields: [{ name: 'reason', label: 'Reason (the resident sees this)', required: true }],
        onSubmit: async (v) => { await api.post(`/admin/payments/${p.id}/reject`, v); toast('Rejected. The resident was told why.'); await load(); } });
    }
  });
  $('[data-q]', el).addEventListener('input', debounce((ev) => { q = ev.target.value.toLowerCase(); draw(); }, 150));

  // ── The report ──
  const reportModal = () => {
    const now = today();
    formModal({ title: 'Remittance & reconciliation report', size: 'md', submitLabel: 'Prepare report', values: { from: `${now.slice(0, 8)}01`, to: now, format: 'pdf' },
      intro: html`<p class="muted small">Every payment approved in the period, the totals per levy, what is still being resolved and the bank money no one has claimed, on the estate letterhead.</p>`,
      fields: [{ name: 'from', label: 'From', type: 'date', required: true, span: 6 }, { name: 'to', label: 'To', type: 'date', required: true, span: 6 }, { name: 'format', label: 'Format', type: 'select', options: [['pdf', 'PDF (letterhead)'], ['xlsx', 'Excel workbook'], ['both', 'Both']] }],
      onSubmit: async (v) => { await makeReport(v); } });
  };

  const makeReport = async ({ from, to, format }) => {
    const start = new Date(`${from}T00:00:00+03:00`); const end = new Date(`${to}T23:59:59+03:00`);
    const paid = (await db.list('payments', { where: [['confirmedAt', '>=', start], ['confirmedAt', '<=', end]], limit: 3000 })).filter((p) => p.status === 'confirmed' && p.method !== 'adjustment')
      .sort((a, b) => millis(a.confirmedAt) - millis(b.confirmedAt));
    const open = pend; const bankLeft = unclaimed();
    const byLevy = {}; paid.forEach((p) => { const k = levyName(p); byLevy[k] = (byLevy[k] || 0) + p.amount; });
    const total = sum(paid, (p) => p.amount);
    const reviewed = paid.filter((p) => p.recon?.state);
    const prepared = session.name;
    const name = `VHR-Reconciliation-${from}-to-${to}`;
    if (format === 'pdf' || format === 'both') {
      const pages = await drawDocument({
        title: 'Remittance Report', subtitle: 'Payments reconciled against the estate bank statement', ref: `${fmtDate(from)} – ${fmtDate(to)}`,
        meta: [['Period', `${fmtDate(from)} – ${fmtDate(to)}`], ['Prepared by', prepared], ['Payments approved', String(paid.length)], ['Total remitted', money(total)],
          ...Object.entries(byLevy).slice(0, 4).map(([k, v]) => [k, money(v)]), ['Checked against the bank', `${reviewed.length} of ${paid.length}`], ['Still being resolved', `${open.length} · ${money(sum(open, (p) => p.amount))}`]],
        intro: 'Each line below was received into the estate account and receipted to the household.',
        table: { cols: [{ label: 'Date', w: 1.3 }, { label: 'Receipt', w: 1.7 }, { label: 'House', w: 0.9 }, { label: 'Resident', w: 2.4 }, { label: 'Levy', w: 1.8 }, { label: 'Code', w: 1.6 }, { label: 'Amount', w: 1.4, align: 'right' }],
          rows: paid.map((p) => [fmtDate(p.receivedOn || p.confirmedAt), p.receiptNo || '', p.house || '', p.payerName || '', levyName(p), p.ref || '-', money(p.amount)]),
          foot: ['', '', '', `${paid.length} payments`, '', 'Total', money(total)] },
        notes: [
          open.length ? `Still being resolved: ${open.length} payment(s) worth ${money(sum(open, (p) => p.amount))} (${open.filter((p) => p.recon?.state === 'amount').length} amount differs, ${open.filter((p) => p.recon?.state === 'duplicate').length} code reused, ${open.filter((p) => !p.recon || p.recon.state === 'missing').length} not yet on a statement).` : 'Every payment sent for review in this period has been resolved.',
          bankLeft.length ? `Bank credits no resident has claimed yet: ${bankLeft.length}, totalling ${money(sum(bankLeft, (t) => t.credit))}.` : 'Every credit on the uploaded statements is accounted for.',
          '',
          'Treasurer: ______________________   Date: __________      Chairperson: ______________________   Date: __________',
        ],
        footer: `Vigilance Homes Residents Association · Remittance report generated ${fmtDateTime(new Date())}`,
      });
      await exportPages('pdf', pages, name);
    }
    if (format === 'xlsx' || format === 'both') {
      const XLSX = await import('/vendor/sheetjs/xlsx.mjs');
      const wb = XLSX.utils.book_new();
      const head = [['VIGILANCE HOMES RESIDENTS ASSOCIATION'], ['Remittance & Reconciliation Report'], [`Period: ${fmtDate(from)} – ${fmtDate(to)}`], [`Prepared by: ${prepared} · ${fmtDateTime(new Date())}`], []];
      const summary = XLSX.utils.aoa_to_sheet([...head, ['Item', 'Value'], ['Payments approved', paid.length], ['Total remitted (KES)', total], ...Object.entries(byLevy).map(([k, v]) => [`${k} (KES)`, v]), ['Checked against the bank', reviewed.length], ['Still being resolved', open.length], ['Value still being resolved (KES)', sum(open, (p) => p.amount)], ['Unclaimed bank credits', bankLeft.length], ['Unclaimed bank value (KES)', sum(bankLeft, (t) => t.credit)], [], ['Treasurer', ''], ['Chairperson', '']]);
      summary['!cols'] = [{ wch: 34 }, { wch: 22 }];
      XLSX.utils.book_append_sheet(wb, summary, 'Summary');
      const pay = XLSX.utils.aoa_to_sheet([...head, ['Date received', 'Approved', 'Receipt', 'Avenue', 'House', 'Resident', 'Serial', 'Levy', 'Payment code', 'Amount (KES)', 'Bank date', 'Bank amount (KES)', 'Bank check', 'Approved by'],
        ...paid.map((p) => [p.receivedOn || fmtDate(p.confirmedAt), fmtDateTime(p.confirmedAt), p.receiptNo || '', avenueName(avenues, p.avenue), p.house || '', p.payerName || '', p.serial || '', levyName(p), p.ref || '', p.amount, p.recon?.bankDate || '', p.recon?.bankAmount ?? '', p.recon?.state ? (STATE[p.recon.state]?.[0] || p.recon.state) : 'Recorded by the office', p.confirmedBy || '']),
        [], ['', '', '', '', '', '', '', '', 'TOTAL', total]]);
      pay['!cols'] = [12, 18, 16, 12, 8, 26, 14, 20, 14, 12, 12, 14, 22, 24].map((wch) => ({ wch }));
      XLSX.utils.book_append_sheet(wb, pay, 'Approved payments');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([...head, ['Sent', 'Avenue', 'House', 'Resident', 'Levy', 'Code', 'Amount (KES)', 'Bank amount (KES)', 'Status', 'Note'],
        ...open.map((p) => [fmtDateTime(p.submittedAt || p.createdAt), avenueName(avenues, p.avenue), p.house, p.payerName, levyName(p), p.ref, p.amount, p.recon?.bankAmount ?? '', STATE[p.recon?.state]?.[0] || 'Not checked yet', p.recon?.note || ''])]), 'Being resolved');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([...head, ['Date', 'Narration', 'Codes', 'Amount (KES)', 'Possible household'],
        ...bankLeft.map((t) => [t.date, t.description, (t.codes || []).join(' '), t.credit, t.house ? `House ${t.house}` : ''])]), 'Unclaimed bank money');
      const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
      saveBlob(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${name}.xlsx`);
    }
    toast('Report ready.');
  };

  async function load() {
    try {
      [pend, recent, lines] = await Promise.all([
        db.list('payments', { where: [['status', '==', 'pending']], limit: 1500 }),
        db.list('payments', { orderBy: ['createdAt', 'desc'], limit: 400 }),
        db.list('bank_txns', { where: [['status', 'in', ['matched', 'unmatched']]], limit: 1500 }).catch(() => []),
      ]);
      pend = pend.filter((p) => p.ref || p.levy).sort((a, b) => millis(a.submittedAt || a.createdAt) - millis(b.submittedAt || b.createdAt));
      for (const id of [...picked]) if (!pend.some((p) => p.id === id)) picked.delete(id);
      draw();
    } catch (err) { mount($('[data-list]', el), empty({ icon: 'triangle-alert', title: 'Could not load', text: err.message })); }
  }
  await load();
  const timer = setInterval(() => { if (!document.hidden) load(); }, 120_000);
  return () => clearInterval(timer);
}
