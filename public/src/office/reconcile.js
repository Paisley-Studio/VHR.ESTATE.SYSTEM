// Review & reconcile (Finance office; read-only for Compliance & Audit).
// Residents send payments for review (levy, amount, payment code, screenshots). Finance uploads the
// estate bank statement and then reconciles AGAINST ONE CHOSEN STATEMENT, optionally only between two
// dates (a statement from last November can be checked from 1 June only). For every payment the system
// checks what decides it: the payment code the resident posted is on the statement, and the CREDIT the
// bank shows for it is the amount the resident posted (the name and dates are noted, never decisive).
// Results are shown PER RESIDENT: open Tony and see every payment he posted, checked against the
// statement; approve, correct, send back or reject; once all are handled he leaves the list (until he
// posts again) and sees the result on his own dashboard.
//   Unclaimed money     money on this statement that no resident has posted a code for yet
// Then download the remittance & reconciliation report (PDF with the estate letterhead, or Excel).
import { html, mount, $, $$, busy, debounce } from '../core/dom.js';
import { icon, empty, pageHead, tabs, stat, alert, avatar } from '../components/ui.js';
import { openModal, confirmDialog } from '../components/modal.js';
import { formModal } from '../components/form.js';
import { toast, toastError } from '../components/toast.js';
import { session, positions } from '../core/session.js';
import * as db from '../services/db.js';
import { api } from '../services/api.js';
import { uploadFile, pickFiles, fileSize } from '../services/files.js';
import { content, avenueName } from '../services/content.js';
import { money, fmtDate, fmtDateTime, sum, millis, today } from '../core/format.js';
import { fileTypeFor, codesOf } from '../admin/statement-reader.js';
import { openStatement } from '../components/statement-unlock.js';
import { drawDocument, exportPages, saveBlob } from '../components/doc-export.js';
import { powersIn } from '../config/offices.js';
import { wizard, reviewCards } from '../components/wizard.js';

const STATE = {
  match: ['Code and amount agree', 'ok', 'circle-check'],
  payer: ['Code and amount agree', 'ok', 'circle-check'], // older checks: the sender's name no longer decides
  amount: ['Code found, amount differs', 'warn', 'triangle-alert'],
  duplicate: ['Code already used', 'bad', 'copy'],
  unclear: ['Statement line unclear', 'bad', 'file-search'],
  missing: ['Code not on this statement', 'mute', 'hourglass'],
};
const KIND = { match: 'ready', payer: 'ready', amount: 'issues', unclear: 'issues', duplicate: 'issues', missing: 'missing' };
const levyName = (p) => p.levyLabel || (p.scope === 'avenue' ? 'Avenue levy' : 'Estate levy');
const CHECK_ICON = (c) => (c.ok ? (c.info ? ['info', 'mute'] : ['circle-check', 'ok']) : c.warn ? ['triangle-alert', 'warn'] : ['circle-x', 'bad']);

export default async function reconcile({ el, route, query }) {
  const { avenues } = await content();
  const office = route.office || 'finance';
  // A leader without "Payments: add & edit" sees the review but cannot reconcile, approve or upload.
  const readOnly = session.role === 'resident' && !powersIn(positions(), office).can('payments', 'edit');
  const canDelete = session.role !== 'resident' || powersIn(positions(), office).can('payments', 'delete');
  let pastRuns = null; // past reconciliations (loaded when the tab opens)
  let pend = []; let recent = []; let lines = []; let imports = []; let tab = query.tab || 'people'; let q = ''; let show = 'all';
  let cur = { key: '', idx: 0, name: '' }; // the resident being worked on (one at a time)
  let imp = query.doc || ''; let from = query.from || ''; let to = query.to || '';
  let run = null; // the last reconciliation against the chosen statement

  mount(el, html`
    ${pageHead({ title: 'Review & reconcile', icon: 'scan-line', lede: readOnly ? 'Read-only: payments residents sent, checked against the bank statement, and what Finance approved.' : 'Check the payments residents sent against a bank statement, then approve what checks out and fix the rest.',
      actions: html`<button class="btn" data-report>${icon('file-down')}Report</button><a class="btn btn-ghost" href="/admin/${office}/guide">${icon('book-open')}How it works</a>` })}
    <div data-top></div>
    <div data-stats></div>
    <div class="rc-toolbar" data-toolbar><div data-tabs></div><div class="rc-tools"><span data-show></span><label class="search">${icon('search')}<input class="input" placeholder="Search name, house or code" data-q></label><span data-bulk></span></div></div>
    <div data-list class="mt"><div class="loading"><div class="spinner"></div></div></div>`);

  const current = () => imports.find((i) => i.id === imp);
  // Results for the chosen statement: from the run, or (read-only) from what Finance last recorded.
  const results = () => (run ? run.results : pend.filter((p) => p.recon?.importId === imp));
  const groups = () => {
    const r = results().filter((p) => pend.some((x) => x.id === p.id));
    const by = (k) => r.filter((p) => KIND[p.recon?.state] === k);
    return { ready: by('ready'), issues: by('issues'), missing: by('missing') };
  };
  // One entry per resident who posted payments, with every posting checked against the statement.
  const keyOf = (p) => p.rid || `${p.household}|${p.payerName}`;
  const people = () => {
    const map = new Map();
    for (const p of results().filter((x) => pend.some((y) => y.id === x.id) && KIND[x.recon?.state])) {
      const k = keyOf(p);
      if (!map.has(k)) map.set(k, { key: k, name: p.payerName || 'Resident', house: p.house, avenue: p.avenue, serial: p.serial, items: [], ready: 0, issues: 0, missing: 0, total: 0 });
      const e = map.get(k); e.items.push(p); e[KIND[p.recon.state]]++; e.total += p.amount || 0;
    }
    return [...map.values()].sort((a, b) => (b.issues - a.issues) || a.name.localeCompare(b.name));
  };
  const unclaimed = () => lines.filter((t) => t.credit > 0 && ['matched', 'unmatched'].includes(t.status));
  const docUnclaimed = () => run?.unclaimed || [];
  const pfilt = (list) => list.filter((e) => (show === 'all' || e[show] > 0) && (!q || `${e.name} ${e.house} ${e.serial} ${e.items.map((p) => p.ref).join(' ')}`.toLowerCase().includes(q)));
  const approved = () => recent.filter((p) => p.status === 'confirmed' && (p.levy || p.recon || p.submittedAt));
  const returned = () => recent.filter((p) => p.status === 'returned');
  const approvedHere = () => approved().filter((p) => p.recon?.importId && p.recon.importId === imp);
  const filt = (list) => (!q ? list : list.filter((p) => `${p.payerName} ${p.house} ${p.ref} ${p.serial} ${p.description || ''} ${p.receiptNo || ''}`.toLowerCase().includes(q)));

  const proofs = (p) => { const list = p.proofs?.length ? p.proofs : p.proof?.url ? [p.proof.url] : []; return list.length ? html`<button class="proof-thumbs" data-proofs="${p.id}" title="See the screenshots">${list.slice(0, 3).map((u) => (/\.pdf$/i.test(u) ? html`<span class="pdf">${icon('file-text')}</span>` : html`<img src="${u}" alt="" loading="lazy">`))}${list.length > 3 ? html`<em>+${list.length - 3}</em>` : ''}</button>` : html`<span class="muted small">None</span>`; };
  const where = (p) => [p.house ? `House ${p.house}` : '', avenueName(avenues, p.avenue)].filter(Boolean).join(' · ');
  const who = (p) => html`<b>${p.payerName}</b><br><small class="muted">${where(p)}${p.serial ? html` · <span class="mono">${p.serial}</span>` : ''}</small>`;
  // All passed: one calm chip (hover lists them). Otherwise only the checks that need attention.
  const chips = (p) => { const list = (p.recon?.checks || []).filter((c) => !c.info); const bad = list.filter((c) => !c.ok);
    return bad.length ? html`<span class="rc-chips">${bad.map((c) => { const [ic, tone] = CHECK_ICON(c); return html`<span class="rc-chip tone-${tone}" title="${c.detail}">${icon(ic)}${c.label}</span>`; })}</span>`
      : html`<span class="rc-chip tone-ok" title="${list.map((c) => c.label).join(' · ')}">${icon('circle-check')}All ${list.length} checks pass</span>`; };
  // What is wrong, in full; what passed, on one quiet line.
  const checkList = (p) => { const all = p.recon?.checks || []; const bad = all.filter((c) => !c.ok); const good = all.filter((c) => c.ok && !c.info);
    return html`${bad.length ? html`<ul class="rc-checks">${bad.map((c) => { const [ic, tone] = CHECK_ICON(c); return html`<li class="rc-${tone}">${icon(ic)}<b>${c.label}</b><span>${c.detail}</span></li>`; })}</ul>` : ''}
      ${good.length ? html`<p class="rc-passed">${icon('circle-check')}<span>Passed: ${good.map((c) => c.label).join(' · ')}</span></p>` : ''}
      ${all.some((c) => c.info) ? html`<p class="rc-noted">${icon('info')}<span>${all.filter((c) => c.info).map((c) => c.detail).join(' ')}</span></p>` : ''}`; };
  // One posting, checked: what the resident posted next to what the statement's credit column shows.
  const posting = (p, k = 0) => { const s = STATE[p.recon?.state] || STATE.missing; const off = p.recon?.line && Math.abs((p.recon.bankAmount || 0) - p.amount) > 1; return html`
    <article class="rc-issue rc-t-${s[1]}">
      <div class="rc-head"><span class="rc-no">${k + 1}</span>${icon(s[2])}<b>${s[0]}</b><span class="muted small">${levyName(p)} · sent ${fmtDate(p.submittedAt || p.createdAt)}</span></div>
      <div class="rc-body">
        <div><small class="muted">Code posted</small><b class="mono">${p.ref}</b></div>
        <div><small class="muted">Resident posted</small><b class="mono">${money(p.amount)}</b><small class="muted">paid ${fmtDate(p.paidOn || p.submittedAt)}</small></div>
        <div><small class="muted">Statement credit</small>${p.recon?.line ? html`<b class="mono ${off ? 'text-bad' : 'text-ok'}">${money(p.recon.bankAmount)}</b><small class="muted">${fmtDate(p.recon.bankDate)}</small>` : html`<b class="muted">Not found</b>`}</div>
        <div><small class="muted">Proof</small>${proofs(p)}</div>
      </div>
      ${p.recon?.state === 'match' || p.recon?.state === 'payer' ? '' : checkList(p)}
      ${p.recon?.bankText ? html`<p class="small muted rc-narr">${icon('landmark')}<span>On the statement: <span class="mono">${p.recon.bankText}</span></span></p>` : ''}
      ${p.financeNote ? html`<p class="small muted">${icon('pencil')} ${p.financeNote}${p.correctedBy ? ` · ${p.correctedBy}` : ''}</p>` : ''}
      ${readOnly ? '' : html`<div class="rc-actions">
        ${KIND[p.recon?.state] === 'ready' ? html`<button class="btn btn-sm btn-primary" data-approve="${p.id}">${icon('check')}Approve ${money(p.amount)}</button>` : ''}
        ${p.recon?.state === 'amount' ? html`<button class="btn btn-sm btn-primary" data-approve-bank="${p.id}">${icon('check')}Approve ${money(p.recon.bankAmount)} (the statement credit)</button>` : ''}
        ${['amount', 'missing'].includes(p.recon?.state) ? html`<button class="btn btn-sm" data-approve="${p.id}">${icon('check')}Approve ${money(p.amount)} anyway</button>` : ''}
        ${KIND[p.recon?.state] === 'ready' ? '' : html`<button class="btn btn-sm" data-correct="${p.id}">${icon('pencil')}Correct it myself</button>
        <button class="btn btn-sm" data-return="${p.id}">${icon('undo-2')}Send back to resident</button>`}
        <button class="btn btn-sm btn-danger" data-reject="${p.id}">${icon('x')}Reject</button>
      </div>`}
    </article>`; };

  // One resident at a time: pick from the list (or Previous / Next), handle every payment they posted.
  const focusView = (rows) => {
    if (!rows.length) return '';
    let idx = rows.findIndex((x) => x.key === cur.key);
    if (idx < 0) { // the one on screen was just cleared: go on with the next
      if (cur.key && !people().some((x) => x.key === cur.key)) toast(`${cur.name.split(' ')[0]} is cleared. Approved payments are on their dashboard with the receipt.`);
      idx = Math.min(cur.idx, rows.length - 1);
    }
    const e = rows[idx]; cur = { key: e.key, idx, name: e.name };
    const ready = e.items.filter((p) => KIND[p.recon.state] === 'ready');
    const tag = (x) => [x.issues ? `${x.issues} problem${x.issues > 1 ? 's' : ''}` : '', x.missing ? `${x.missing} not found` : '', x.ready ? `${x.ready} agree${x.ready > 1 ? '' : 's'}` : ''].filter(Boolean).join(', ');
    return html`<section class="rc-focus">
      <div class="rc-pick">
        <button class="rc-step" data-step="-1" ${idx === 0 ? 'disabled' : ''} aria-label="Previous resident">${icon('chevron-left')}</button>
        <label class="rc-select">${icon('users')}<select data-pick-person aria-label="Resident">${rows.map((x, k) => html`<option value="${x.key}" ${k === idx ? 'selected' : ''}>${k + 1}. ${x.name}${x.house ? ` · House ${x.house}` : ''} (${tag(x)})</option>`)}</select>${icon('chevron-down')}</label>
        <span class="rc-of"><b>${idx + 1}</b> of ${rows.length}</span>
        <button class="rc-step" data-step="1" ${idx === rows.length - 1 ? 'disabled' : ''} aria-label="Next resident">${icon('chevron-right')}</button>
      </div>
      <div class="rc-who">${avatar(e.name, 'avatar-lg')}<div><h3>${e.name}</h3><p class="muted small">${where(e) || '-'}${e.serial ? html` · <span class="mono">${e.serial}</span>` : ''}</p>
        <span class="rc-person-counts">${e.ready ? html`<span class="rc-pill ok">${icon('circle-check')}${e.ready} agree${e.ready > 1 ? '' : 's'}</span>` : ''}${e.issues ? html`<span class="rc-pill bad">${icon('triangle-alert')}${e.issues} problem${e.issues > 1 ? 's' : ''}</span>` : ''}${e.missing ? html`<span class="rc-pill mute">${icon('hourglass')}${e.missing} not found</span>` : ''}</span></div>
        <div class="rc-who-sum"><b class="mono">${money(e.total)}</b><small>${e.items.length} payment${e.items.length > 1 ? 's' : ''} posted</small></div></div>
      <div class="rc-list">${e.items.map((p, k) => posting(p, k))}</div>
      <div class="rc-focus-foot">${!readOnly && ready.length ? html`<button class="btn btn-primary" data-approve-person>${icon('check-check')}Approve ${ready.length > 1 ? `all ${ready.length} that agree` : 'the one that agrees'} · ${money(sum(ready, (p) => p.amount))}</button>` : html`<span></span>`}
        ${idx < rows.length - 1 ? html`<button class="btn" data-step="1">Next resident${icon('arrow-right')}</button>` : ''}</div>
    </section>`;
  };

  // Before reconciling: a calm start card. While reconciling: what is being checked, with Change / Finish.
  const drawTop = () => {
    const box = $('[data-top]', el); const c = current();
    if (!run) {
      mount(box, html`<section class="rc-hero">
        <div class="rc-hero-text">
          <span class="rc-hero-icon">${icon('scan-line')}</span>
          <div><h2>Reconcile payments with the bank</h2>
          <p>Choose a bank statement and, if you like, the dates to check. Every payment residents sent is compared with it: code, amount, sender name, serial number and date.</p></div>
        </div>
        <ol class="rc-hero-steps">${[['file-text', 'Choose the statement'], ['calendar-days', 'Pick the dates'], ['list-checks', 'Review the results']].map(([ic, t], k) => html`<li><span>${k + 1}</span>${icon(ic)}<b>${t}</b></li>`)}</ol>
        ${readOnly ? html`<p class="small muted">${c?.lastRun ? `Last reconciled ${fmtDateTime(c.lastRun.at)} by ${c.lastRun.by} against ${c.fileName || 'a statement'}.` : 'Finance has not reconciled yet.'}</p>` : html`<div class="rc-hero-actions">
          <button class="btn btn-primary btn-lg" data-start>${icon('play')}Start reconciliation</button>
          <button class="btn btn-lg" data-upload>${icon('upload')}Upload a new statement</button></div>`}
      </section>`);
      return;
    }
    mount(box, html`<section class="rc-run">
      <span class="rc-run-icon">${icon('file-spreadsheet')}</span>
      <div class="rc-run-text"><small>Reconciling against</small><b>${c?.fileName || 'Statement'}${c?.bank ? html` <span class="muted">· ${c.bank}</span>` : ''}</b>
        <span class="rc-run-meta"><span>${icon('calendar-days')}${fmtDate(run.window.from)} – ${fmtDate(run.window.to)}</span><span>${icon('banknote')}${run.tally.credits} payments in · ${money(run.tally.moneyIn)}</span>${c?.fileUrl ? html`<a href="${c.fileUrl}" target="_blank" rel="noopener">${icon('external-link')}Open file</a>` : ''}</span></div>
      <div class="rc-run-actions"><button class="btn btn-sm" data-start>${icon('pencil')}Change</button><button class="btn btn-sm" data-rerun>${icon('rotate-ccw')}Check again</button><button class="btn btn-sm btn-ghost" data-finish>${icon('x')}Finish</button></div>
    </section>`);
  };

  const draw = () => {
    drawTop();
    const g = groups(); const doc = docUnclaimed();
    if (!run && !['waiting', 'returned', 'approved', 'history'].includes(tab)) tab = 'waiting';
    if (run && ['waiting', 'ready', 'issues', 'missing'].includes(tab)) tab = 'people';
    const ppl = people();
    mount($('[data-stats]', el), run ? html`<div class="stats rc-stats">
      ${stat({ label: 'Code & amount agree', value: g.ready.length, icon: 'circle-check', hint: money(sum(g.ready, (p) => p.amount)), tone: g.ready.length ? 'ok' : '' })}
      ${stat({ label: 'Problems', value: g.issues.length, icon: 'triangle-alert', hint: g.issues.length ? 'Need your decision' : 'None', tone: g.issues.length ? 'bad' : '' })}
      ${stat({ label: 'Not on it', value: g.missing.length, icon: 'hourglass', hint: run.tally.outside ? `${run.tally.outside} more outside the dates` : 'Inside the chosen dates' })}
      ${stat({ label: 'Approved', value: approvedHere().length, icon: 'badge-check', hint: `${money(sum(approvedHere(), (p) => p.amount))} from this statement`, tone: approvedHere().length ? 'ok' : '' })}
      ${stat({ label: 'Unclaimed money', value: doc.length, icon: 'landmark', hint: money(sum(doc, (t) => t.credit)) })}</div>` : '');
    mount($('[data-tabs]', el), run
      ? tabs([['people', 'Residents', ppl.length], ['bank', 'Unclaimed money', doc.length], ['returned', 'Sent back', returned().length], ['approved', 'Approved', approved().length], ['history', 'Past reconciliations', pastRuns?.length]], tab)
      : tabs([['waiting', 'Waiting for review', pend.length], ['returned', 'Sent back', returned().length], ['approved', 'Approved', approved().length], ['history', 'Past reconciliations', pastRuns?.length]], tab));
    mount($('[data-show]', el), run && tab === 'people' ? html`<span class="rc-seg">${[['all', 'All', ppl.length], ['ready', 'Agree', ppl.filter((e) => e.ready).length], ['issues', 'Problems', ppl.filter((e) => e.issues).length], ['missing', 'Not found', ppl.filter((e) => e.missing).length]].map(([k, t, n]) => html`<button class="${show === k ? 'on' : ''}" data-show-k="${k}">${t}<em>${n}</em></button>`)}</span>` : '');
    mount($('[data-bulk]', el), !readOnly && run && tab === 'people' && g.ready.length ? html`<button class="btn btn-primary" data-approve-all>${icon('check-check')}Approve all that agree · ${g.ready.length}</button>` : '');
    const list = $('[data-list]', el);

    if (tab === 'waiting') {
      const rows = filt(pend);
      mount(list, rows.length ? html`<section class="card card-flush"><div class="table-wrap"><table class="table"><thead><tr><th class="rc-n">#</th><th>Sent</th><th>Resident</th><th>Levy</th><th>Code</th><th class="right">Amount</th><th>Proof</th></tr></thead><tbody>
        ${rows.map((p, k) => html`<tr><td class="rc-n">${k + 1}</td><td class="nowrap">${fmtDateTime(p.submittedAt || p.createdAt)}</td><td>${who(p)}</td><td>${levyName(p)}</td><td class="mono"><b>${p.ref}</b></td><td class="right mono nowrap"><b>${money(p.amount)}</b></td><td>${proofs(p)}</td></tr>`)}
      </tbody></table></div><div class="table-foot small muted"><span>${rows.length} payments · <b>${money(sum(rows, (p) => p.amount))}</b> · start a reconciliation to check them against a statement</span></div></section>`
        : empty({ icon: 'inbox', title: 'Nothing waiting', text: 'When residents send payments for review they appear here.' }));
    } else if (tab === 'people') {
      const rows = pfilt(ppl);
      mount(list, rows.length ? focusView(rows)
        : empty({ icon: 'users', title: ppl.length ? 'Nobody here' : 'Everyone is cleared', text: ppl.length ? 'Nobody matches this filter.' : 'Every payment residents posted inside these dates has been handled. New postings appear when you check again.' }));
    } else if (tab === 'bank') {
      const rows = filt(docUnclaimed().map((t) => ({ ...t, ref: t.codes.join(' ') || t.reference })));
      mount(list, rows.length ? html`<section class="card card-flush"><div class="table-wrap"><table class="table"><thead><tr><th class="rc-n">#</th><th>Date</th><th>Narration (as on the statement)</th><th>Code</th><th class="right">Credit</th></tr></thead><tbody>
        ${rows.map((t, k) => html`<tr><td class="rc-n">${k + 1}</td><td class="nowrap">${fmtDate(t.date)}</td><td class="small mono" style="max-width:420px">${t.description}</td><td class="mono small">${t.codes.join(', ') || t.reference || '-'}</td><td class="right mono nowrap"><b>${money(t.credit)}</b></td></tr>`)}
      </tbody></table></div><div class="table-foot small muted"><span>${rows.length} credits · <b>${money(sum(rows, (t) => t.credit))}</b> · in the order the bank printed them · money on this statement that no resident has posted a code for yet. It is linked to a house only when the resident posts the code and amount.</span></div></section>`
        : empty({ icon: 'landmark', title: 'Every credit on this statement is accounted for' }));
    } else if (tab === 'returned') {
      const rows = filt(returned());
      mount(list, rows.length ? html`<section class="card card-flush"><div class="table-wrap"><table class="table"><thead><tr><th class="rc-n">#</th><th>Sent back</th><th>Resident</th><th>Code</th><th class="right">Amount</th><th>What to correct</th></tr></thead><tbody>
        ${rows.map((p, k) => html`<tr><td class="rc-n">${k + 1}</td><td class="nowrap">${fmtDateTime(p.returnedAt)}<br><small class="muted">${p.returnedBy || ''}</small></td><td>${who(p)}</td><td class="mono">${p.ref}</td><td class="right mono">${money(p.amount)}</td><td class="small">${p.returnReason || ''}</td></tr>`)}
      </tbody></table></div><div class="table-foot small muted"><span>${rows.length} sent back · The resident corrects it in their portal; it comes back here to be checked again.</span></div></section>` : empty({ icon: 'undo-2', title: 'Nothing sent back' }));
    } else if (tab === 'history') {
      drawHistory(list);
    } else {
      const rows = filt(approved()).sort((a, b) => millis(b.confirmedAt) - millis(a.confirmedAt));
      mount(list, rows.length ? html`<section class="card card-flush"><div class="table-wrap"><table class="table"><thead><tr><th class="rc-n">#</th><th>Approved</th><th>Resident</th><th>Levy</th><th>Code</th><th class="right">Amount</th><th>Receipt</th><th>By</th></tr></thead><tbody>
        ${rows.map((p, k) => html`<tr><td class="rc-n">${k + 1}</td><td class="nowrap">${fmtDateTime(p.confirmedAt)}</td><td>${who(p)}</td><td>${levyName(p)}</td><td class="mono">${p.ref || '-'}</td><td class="right mono nowrap"><b>${money(p.amount)}</b></td><td><a href="/admin/${office}/receipt/${p.id}" class="mono">${p.receiptNo}</a></td><td class="small">${p.confirmedBy || ''}</td></tr>`)}
      </tbody></table></div><div class="table-foot small muted"><span><b>${rows.length}</b> approved · <b>${money(sum(rows, (p) => p.amount))}</b></span></div></section>` : empty({ icon: 'receipt', title: 'Nothing approved yet' }));
    }
  };

  // ── Past reconciliations: the statement used, the dates, who did it, everyone's postings and what was approved ──
  const loadHistory = async () => { try { pastRuns = (await api.get('/admin/recon/history')).runs || []; } catch (err) { pastRuns = []; toastError(err); } };
  const drawHistory = (list) => {
    if (pastRuns === null) { mount(list, html`<div class="loading"><div class="spinner"></div></div>`); loadHistory().then(() => { if (tab === 'history') draw(); }); return; }
    const rows = pastRuns.filter((r) => !q || `${r.fileName} ${r.by} ${(r.people || []).join(' ')} ${r.from} ${r.to}`.toLowerCase().includes(q));
    const t = (r) => r.tally || {};
    mount(list, html`${!readOnly && canDelete && imports.length ? html`<div class="rc-hist-tools"><span class="muted small">${imports.length} statement${imports.length > 1 ? 's' : ''} uploaded</span><button class="btn btn-sm btn-danger" data-del-all>${icon('trash-2')}Delete all statements</button></div>` : ''}
      ${rows.length ? html`<section class="card card-flush"><div class="table-wrap"><table class="table"><thead><tr><th class="rc-n">#</th><th>When</th><th style="min-width:220px">Statement used</th><th>Dates checked</th><th class="right">Residents</th><th class="right">Payments</th><th>Result</th><th class="right">Approved</th><th class="right"></th></tr></thead><tbody>
        ${rows.map((r, k) => html`<tr>
          <td class="rc-n">${k + 1}</td>
          <td class="nowrap">${fmtDateTime(r.at)}<br><small class="muted">${(r.people || [r.by]).join(', ')}${r.checks > 1 ? ` · checked ${r.checks}×` : ''}</small></td>
          <td>${r.fileUrl ? html`<a href="${r.fileUrl}" target="_blank" rel="noopener">${icon('file-text')} ${r.fileName || 'Statement'}</a>` : html`<span>${r.fileName || 'Statement (deleted)'}</span>`}<br><small class="muted">${r.bank ? `${r.bank} · ` : ''}covers ${fmtDate(r.stmtFrom)} – ${fmtDate(r.stmtTo)}</small></td>
          <td class="nowrap">${fmtDate(r.from)} – ${fmtDate(r.to)}</td>
          <td class="right">${r.residents}</td><td class="right">${r.payments}</td>
          <td class="small nowrap"><span class="rc-pill ok">${t(r).match || 0} agree</span> <span class="rc-pill bad">${(t(r).amount || 0) + (t(r).unclear || 0) + (t(r).duplicate || 0)} problems</span> <span class="rc-pill mute">${t(r).missing || 0} not found</span></td>
          <td class="right nowrap"><b>${r.approvedCount}</b><br><small class="muted mono">${money(r.approvedTotal)}</small></td>
          <td class="right nowrap"><button class="btn btn-sm" data-hist="${r.id}">${icon('eye')}Open</button>${!readOnly && canDelete && imports.some((i) => i.id === r.importId) ? html` <button class="btn btn-sm btn-danger" data-del-doc="${r.importId}" title="Delete this statement and its data">${icon('trash-2')}</button>` : ''}</td></tr>`)}
      </tbody></table></div><div class="table-foot small muted"><span><b>${rows.length}</b> reconciliation${rows.length > 1 ? 's' : ''} · <b>${sum(rows, (r) => r.approvedCount)}</b> payments approved · <b>${money(sum(rows, (r) => r.approvedTotal))}</b></span></div></section>`
        : empty({ icon: 'history', title: 'No past reconciliations yet', text: 'Each reconciliation is kept here: the statement used, the dates, everyone’s postings and what was approved.' })}`);
  };

  const statusOf = (row, r, live) => {
    const a = r.approved?.[row.id];
    if (a) return html`<span class="rc-pill ok">${icon('badge-check')}Approved ${money(a.amount)}</span>${a.receiptNo ? html`<br><a class="mono small" href="/admin/${office}/receipt/${a.receiptId || row.id}">${a.receiptNo}</a>` : ''}`;
    const p = live.get(row.id);
    if (!p) return html`<span class="muted small">Removed</span>`;
    return { pending: html`<span class="rc-pill mute">Waiting</span>`, returned: html`<span class="rc-pill warn">Sent back</span>`, rejected: html`<span class="rc-pill bad">Rejected</span>`, confirmed: html`<span class="rc-pill ok">Approved ${money(p.amount)}</span>${p.receiptNo ? html`<br><a class="mono small" href="/admin/${office}/receipt/${p.id}">${p.receiptNo}</a>` : ''}` }[p.status] || html`<span class="small">${p.status}</span>`;
  };
  const openHistory = async (id) => {
    let r;
    try { r = (await api.get(`/admin/recon/history/${encodeURIComponent(id)}`)).run; } catch (err) { toastError(err); return; }
    const live = new Map([...recent, ...pend].map((p) => [p.id, p]));
    const missing = (r.rows || []).filter((x) => !live.has(x.id) && !r.approved?.[x.id]).slice(0, 300);
    (await Promise.all(missing.map((x) => db.get('payments', x.id).catch(() => null)))).filter(Boolean).forEach((p) => live.set(p.id, p));
    const rows = [...(r.rows || [])].sort((a, b) => a.name.localeCompare(b.name) || String(a.ref).localeCompare(String(b.ref)));
    const ap = Object.values(r.approved || {});
    openModal({ title: 'Past reconciliation', size: 'xl', body: html`
      <div class="recon-upload">${icon('file-spreadsheet')}<div><b>${r.fileUrl ? html`<a href="${r.fileUrl}" target="_blank" rel="noopener">${r.fileName || 'Statement'}</a>` : r.fileName || 'Statement'}</b>
        <span>${r.bank ? `${r.bank} · ` : ''}statement covers ${fmtDate(r.stmtFrom)} – ${fmtDate(r.stmtTo)} · dates checked ${fmtDate(r.from)} – ${fmtDate(r.to)}</span>
        <span>Started ${fmtDateTime(r.startedAt)} · last checked ${fmtDateTime(r.at)} (${r.checks}×) by ${(r.people || [r.by]).join(', ')}</span></div></div>
      <div class="stats rc-stats mt">
        ${stat({ label: 'Residents', value: new Set(rows.map((x) => `${x.name}|${x.house}`)).size, icon: 'users' })}
        ${stat({ label: 'Payments checked', value: rows.length, icon: 'list-checks', hint: money(sum(rows, (x) => x.amount)) })}
        ${stat({ label: 'Approved', value: ap.length, icon: 'badge-check', hint: money(sum(ap, (x) => x.amount)), tone: ap.length ? 'ok' : '' })}
        ${stat({ label: 'Money in on the statement', value: r.tally?.credits || 0, icon: 'landmark', hint: money(r.tally?.moneyIn || 0) })}</div>
      <div class="table-wrap mt" style="max-height:52vh"><table class="table"><thead><tr><th class="rc-n">#</th><th>Resident</th><th>Code</th><th class="right">Posted</th><th class="right">Statement credit</th><th>Result</th><th>Now</th></tr></thead><tbody>
        ${rows.map((x, k) => { const st = STATE[x.state] || STATE.missing; return html`<tr><td class="rc-n">${k + 1}</td><td><b>${x.name}</b><br><small class="muted">${[x.house ? `House ${x.house}` : '', avenueName(avenues, x.avenue)].filter(Boolean).join(' · ')}${x.serial ? html` · <span class="mono">${x.serial}</span>` : ''}</small></td>
          <td class="mono">${x.ref}<br><small class="muted">${x.levy}</small></td><td class="right mono">${money(x.amount)}</td>
          <td class="right mono">${x.bank != null ? html`<b class="${Math.abs(x.bank - x.amount) > 1 ? 'text-bad' : 'text-ok'}">${money(x.bank)}</b><br><small class="muted">${fmtDate(x.bankDate)}</small>` : html`<span class="muted">Not found</span>`}</td>
          <td class="small"><span class="rc-pill ${st[1]}">${icon(st[2])}${st[0]}</span></td><td class="small">${statusOf(x, r, live)}</td></tr>`; })}
      </tbody></table></div><p class="tiny muted">${rows.length} entries · checked against the statement above; “Now” is where each payment stands today.</p>`,
      foot: html`<button class="btn btn-primary" data-close>Close</button>` });
  };

  const deleteStatements = async (target) => {
    const all = target === 'all'; const d = all ? null : imports.find((i) => i.id === target);
    if (!all && !d) return;
    const name = all ? `all ${imports.length} statements` : (d.fileName || 'this statement');
    if (!await confirmDialog({ danger: true, title: all ? 'Delete every bank statement?' : `Delete ${d.fileName || 'this statement'}?`,
      text: `This permanently deletes ${name}: the uploaded file${all ? 's' : ''}, ${all ? 'their' : 'its'} statement lines and the past reconciliations against ${all ? 'them' : 'it'}. It cannot be undone. Payments residents posted are kept and go back to “Waiting for review”; approved payments, receipts and the statement lines behind receipts are kept.`,
      confirmLabel: all ? 'Delete all statements' : 'Delete statement' })) return;
    try {
      const r = await api.post('/admin/bank/imports/delete', all ? { all: true } : { ids: [d.id] });
      toast(`Deleted ${r.statements} statement${r.statements > 1 ? 's' : ''}: ${r.lines} lines, ${r.runs} reconciliation${r.runs === 1 ? '' : 's'}, ${r.files} file${r.files === 1 ? '' : 's'}.${r.payments ? ` ${r.payments} payments are back to waiting for review.` : ''}${r.kept ? ` ${r.kept} lines with receipts were kept.` : ''}`);
      if (all || imp === d.id) { run = null; imp = ''; from = ''; to = ''; window.history.replaceState(null, '', location.pathname); }
      pastRuns = null; await load(false);
    } catch (err) { toastError(err); }
  };

  // ── Reconciling ──
  const keepUrl = () => history.replaceState(null, '', `${location.pathname}?${new URLSearchParams(Object.entries({ doc: imp, from, to, tab }).filter(([, v]) => v))}`);
  const reconcileNow = async () => {
    if (readOnly || !imp) return;
    mount($('[data-list]', el), html`<div class="loading"><div class="spinner"></div></div>`);
    keepUrl();
    try { run = await api.post('/admin/recon/run', { importId: imp, from, to }); } catch (err) { run = null; toastError(err); }
    pastRuns = null;
    await load(false);
  };

  // ── Actions ──
  const find = (id) => pend.find((p) => p.id === id) || results().find((p) => p.id === id);
  const approve = (ids, extra = {}) => api.post('/admin/recon/approve', { ids, ...extra });
  const after = async () => { await reconcileNow(); };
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
    const dates = read.lines.map((l) => l.date).filter(Boolean).sort();
    const m = openModal({ title: 'Upload bank statement', size: 'lg', body: html`
      <div class="recon-upload">${icon('file-spreadsheet')}<div><b>${file.name}</b><span>${read.kind} · ${fileSize(file.size)} · ${read.lines.length} lines · ${fmtDate(dates[0])} – ${fmtDate(dates.at(-1))} · ${credits.length} payments in · ${money(sum(credits, (l) => l.credit))}</span></div></div>
      ${read.note ? alert(read.note, 'warn') : read.proof?.checked ? alert(`Read exactly: all ${read.proof.checked + 1} lines add up with the bank's running balance. Money in is taken from the Credit column only.`, 'ok', 'circle-check') : ''}
      <div class="form-grid mt">
        <div class="field span-12"><label>Bank and account (optional)</label><input class="input" data-bank placeholder="e.g. Equity Bank · Estate account"></div>
      </div>
      <p class="small muted mt">${icon('list-checks')} Money in only (the Credit column), in the exact order the bank printed it: <b>${credits.length}</b> credits.${read.lines.length > credits.length ? ` The ${read.lines.length - credits.length} money-out lines are not used.` : ''}</p>
      <div class="table-wrap" style="max-height:40vh"><table class="table"><thead><tr><th class="rc-n">#</th><th>Date</th><th>Narration (as on the statement)</th><th>Code</th><th class="right">Credit</th><th class="right">Balance</th></tr></thead><tbody>
        ${credits.map((l, k) => html`<tr class="${l.off ? 'row-off' : ''}"><td class="rc-n">${k + 1}</td><td class="nowrap">${fmtDate(l.date)}</td><td class="small mono">${l.description}${l.off ? html` <span class="rc-pill bad">does not add up</span>` : ''}</td><td class="mono small">${codesOf(l.description, l.reference).join(', ')}</td><td class="right mono"><b>${money(l.credit)}</b></td><td class="right mono small">${l.balance != null && l.balance !== '' ? money(l.balance) : ''}</td></tr>`)}
      </tbody></table></div><p class="tiny muted">Total money in: <b>${money(sum(credits, (l) => l.credit))}</b> · ${credits.length} entries</p>
      <p class="tiny muted mt">Next you choose the dates to check, then the payments are compared with this statement only.</p>`,
      foot: html`<button class="btn" data-close>Cancel</button><button class="btn btn-primary" data-go>${icon('upload')}Upload and continue</button>` });
    $('[data-go]', m.el).addEventListener('click', (e) => busy(e.target.closest('button'), async () => {
      try {
        const rows = read.lines.map(({ date, description, reference, credit, debit, balance }) => ({ date, description, reference, credit, debit, balance }));
        const up = await uploadFile(new File([file], file.name, { type: fileTypeFor(file.name) }), 'statement');
        const r = await api.post('/admin/bank/import', { fileUrl: up.url, fileName: file.name, bank: $('[data-bank]', m.el).value, rows, reconcile: false });
        m.close();
        toast(`${r.added ? `Saved ${r.added} new lines${r.duplicates ? ` (${r.duplicates} were already saved)` : ''}.` : 'Every line was already saved from an earlier upload; this statement is ready to use.'}${r.corrected ? ` ${r.corrected} saved lines were re-read and corrected.` : ''}`);
        await load(false);
        startModal(r.id);
      } catch (err) { toastError(err); }
    }, 'Uploading'));
  };


  // Start reconciliation: a short 3-step process in a modal.
  const startModal = (preset = '') => {
    if (!imports.length) { upload(); return; }
    const recentDocs = imports.slice(0, 8);
    const values = { doc: preset || (run ? imp : '') || '', span: run && (from || to) ? 'part' : 'all', from: run ? from : '', to: run ? to : '' };
    const docOf = (v) => imports.find((i) => i.id === v.doc);
    const m = openModal({ title: 'Start reconciliation', size: 'md', body: html`<div data-wz-host></div>` });
    const host = $('[data-wz-host]', m.el);
    host.addEventListener('click', (e) => { if (e.target.closest('[data-new-doc]')) { m.close(); upload(); } }, true);
    const w = wizard({ host, values, finishLabel: 'Start checking', finishIcon: 'scan-line',
      steps: [
        { key: 'doc', short: 'Statement', title: 'Which statement?', lead: 'Payments are checked against this document only.',
          choice: { name: 'doc', options: recentDocs.map((i) => [i.id, i.fileName || 'Statement', `${fmtDate(i.from)} – ${fmtDate(i.to)} · ${money(i.credits || 0)} in · uploaded ${fmtDate(i.createdAt)}`, 'file-spreadsheet']) },
          after: () => html`<button type="button" class="rc-newdoc" data-new-doc>${icon('upload')}<span><b>Upload a new statement</b><small>CSV, Excel or PDF from the bank</small></span>${icon('arrow-right')}</button>${imports.length > recentDocs.length ? html`<p class="tiny muted">Showing the ${recentDocs.length} most recent uploads.</p>` : ''}` },
        { key: 'dates', short: 'Dates', title: 'Which dates?', lead: (v) => html`This statement covers <b>${fmtDate(docOf(v)?.from)} – ${fmtDate(docOf(v)?.to)}</b>.`,
          choice: { name: 'span', options: [['all', 'The whole statement', 'Check every line on it', 'calendar-days'], ['part', 'Only some dates', 'For example, from 1 June onwards', 'calendar-clock']] },
          fields: (v) => (v.span === 'part' ? [{ name: 'from', label: 'From', type: 'date', span: 6, min: docOf(v)?.from, max: docOf(v)?.to, hint: 'Leave empty for the start' }, { name: 'to', label: 'Up to', type: 'date', span: 6, min: docOf(v)?.from, max: docOf(v)?.to, hint: 'Leave empty for the end' }] : []),
          check: (v) => (v.span === 'part' && !v.from && !v.to ? 'Enter at least one date, or choose the whole statement.' : v.from && v.to && v.from > v.to ? 'The start date is after the end date.' : '') },
        { key: 'go', short: 'Confirm', title: 'Ready to check', lead: 'Every payment waiting for review is compared with this statement.',
          review: (v) => { const d = docOf(v); return html`${reviewCards([['doc', 'Statement', [['File', d?.fileName || 'Statement'], ['Covers', `${fmtDate(d?.from)} – ${fmtDate(d?.to)}`], ['Money in', money(d?.credits || 0)]]], ['dates', 'Dates to check', [['From', v.span === 'part' && v.from ? fmtDate(v.from) : 'The start of the statement'], ['Up to', v.span === 'part' && v.to ? fmtDate(v.to) : 'The end of the statement']]]])}
            <ul class="rc-will">${['The payment code the resident posted is on the statement', 'The statement’s credit for it is the amount they posted', 'The code is used only once', 'Then the house and name come from the resident who posted it'].map((t) => html`<li>${icon('check')}${t}</li>`)}</ul>`; } },
      ],
      onFinish: async (v) => {
        imp = v.doc; from = v.span === 'part' ? v.from || '' : ''; to = v.span === 'part' ? v.to || '' : ''; show = 'all';
        await reconcileNow();
        m.close();
        const c = run?.tally;
        if (c) { tab = c.checked ? 'people' : 'bank'; keepUrl(); draw(); resultModal(c); }
      } });
    if (preset) w.go(1);
  };

  const resultModal = (c) => openModal({ title: 'Reconciliation done', size: 'md', body: html`
    <div class="recon-result">
      <div class="ok">${icon('circle-check')}<b>${c.match || 0}</b><span>code &amp; amount agree</span></div>
      <div class="warn">${icon('triangle-alert')}<b>${(c.amount || 0) + (c.unclear || 0) + (c.duplicate || 0)}</b><span>problems</span></div>
      <div class="mute">${icon('hourglass')}<b>${c.missing || 0}</b><span>not on it</span></div>
    </div>
    <p class="small muted mt">${c.credits} payments in on the statement, ${money(c.moneyIn)}.${c.unclaimed ? ` ${c.unclaimed} of them nobody has claimed yet.` : ''}${c.outside ? ` ${c.outside} waiting payments are dated outside these dates and were not judged.` : ''}</p>`,
    foot: html`<button class="btn btn-primary" data-close>See the results</button>` });

  el.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; keepUrl(); draw(); return; }
    const sk = e.target.closest('[data-show-k]'); if (sk) { show = sk.dataset.showK; cur = { key: '', idx: 0, name: '' }; draw(); return; }
    const st = e.target.closest('[data-step]');
    if (st) { const rows = pfilt(people()); const k = Math.max(0, Math.min(rows.length - 1, cur.idx + Number(st.dataset.step))); cur = { key: rows[k]?.key || '', idx: k, name: rows[k]?.name || '' }; draw(); $('.rc-focus', el)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    const ap1 = e.target.closest('[data-approve-person]');
    if (ap1) {
      const who1 = people().find((x) => x.key === cur.key); const ready = (who1?.items || []).filter((p) => KIND[p.recon.state] === 'ready');
      busy(ap1, async () => { try { const r = await approve(ready.map((p) => p.id)); toast(`Approved ${r.done} · ${money(r.total)}. ${cur.name.split(' ')[0]} has the receipt${r.done > 1 ? 's' : ''}.${r.failed.length ? ` ${r.failed.length} could not be approved.` : ''}`, r.failed.length ? 'warn' : 'ok'); await after(); } catch (err) { toastError(err); } }, 'Approving');
      return;
    }
    const hs = e.target.closest('[data-hist]'); if (hs) { busy(hs, () => openHistory(hs.dataset.hist), 'Opening'); return; }
    const dd = e.target.closest('[data-del-doc]'); if (dd) { deleteStatements(dd.dataset.delDoc); return; }
    if (e.target.closest('[data-del-all]')) { deleteStatements('all'); return; }
    if (e.target.closest('[data-upload]')) { upload(); return; }
    if (e.target.closest('[data-start]')) { startModal(); return; }
    const rr = e.target.closest('[data-rerun]'); if (rr) { busy(rr, reconcileNow, 'Checking'); return; }
    if (e.target.closest('[data-finish]')) { run = null; from = ''; to = ''; tab = 'waiting'; show = 'all'; history.replaceState(null, '', location.pathname); draw(); return; }
    if (e.target.closest('[data-report]')) { reportModal(); return; }
    const all = e.target.closest('[data-approve-all]');
    if (all) {
      const ready = groups().ready;
      if (!await confirmDialog({ title: `Approve ${ready.length} payments?`, text: `${money(sum(ready, (p) => p.amount))} in total, from ${new Set(ready.map(keyOf)).size} residents. Each payment code is on ${current()?.fileName || 'the statement'} with the same credit amount. Every resident gets their receipt at once.`, confirmLabel: `Approve ${ready.length}` })) return;
      busy(all, async () => { try { const r = await approve(ready.map((p) => p.id)); toast(`Approved ${r.done} payments · ${money(r.total)}.${r.failed.length ? ` ${r.failed.length} could not be approved.` : ''}`, r.failed.length ? 'warn' : 'ok'); await after(); } catch (err) { toastError(err); } }, 'Approving');
      return;
    }
    await actions(e);
  });
  // Actions on one payment (on the page or inside a resident's review window).
  const actions = async (e) => {
    const pr = e.target.closest('[data-proofs]'); if (pr) { const p = find(pr.dataset.proofs) || recent.find((x) => x.id === pr.dataset.proofs); if (p) showProofs(p); return; }
    const ap = e.target.closest('[data-approve]');
    if (ap) {
      const p = find(ap.dataset.approve);
      if (p.recon?.state && KIND[p.recon.state] !== 'ready' && !await confirmDialog({ title: `Approve ${money(p.amount)} for ${p.payerName}?`, text: `${STATE[p.recon.state]?.[0] || 'Not checked'}: ${p.recon.note || ''}`, confirmLabel: 'Approve anyway' })) return;
      busy(ap, async () => { try { const r = await approve([p.id]); if (r.failed.length) throw new Error(r.failed[0]); toast(`Approved · receipt sent to ${p.payerName.split(' ')[0]}.`); await after(); } catch (err) { toastError(err); } }, 'Approving');
      return;
    }
    const ab = e.target.closest('[data-approve-bank]');
    if (ab) { const p = find(ab.dataset.approveBank); busy(ab, async () => { try { const r = await approve([p.id], { amounts: { [p.id]: p.recon.bankAmount } }); if (r.failed.length) throw new Error(r.failed[0]); toast(`Approved at the statement amount, ${money(p.recon.bankAmount)}.`); await after(); } catch (err) { toastError(err); } }, 'Approving'); return; }
    const co = e.target.closest('[data-correct]');
    if (co) {
      const p = find(co.dataset.correct);
      formModal({ title: `Correct ${p.payerName}'s payment`, size: 'md', submitLabel: 'Save and check again', values: { amount: p.amount, ref: p.ref, note: p.financeNote || '' },
        intro: p.recon?.note ? alert(p.recon.note, 'warn', 'triangle-alert') : '',
        fields: [{ name: 'amount', label: 'Amount (KES)', type: 'number', required: true, span: 6 }, { name: 'ref', label: 'Payment code', required: true, span: 6 }, { name: 'note', label: 'Note (kept on the record)', placeholder: 'e.g. Resident typed 0 for O; confirmed by phone' }],
        onSubmit: async (v) => { await api.post(`/admin/payments/${p.id}/correct`, v); toast('Corrected. Checking against the statement again.'); await after(); } });
      return;
    }
    const rt = e.target.closest('[data-return]');
    if (rt) {
      const p = find(rt.dataset.return);
      const why = { amount: `The bank statement shows ${money(p.recon?.bankAmount || 0)} for code ${p.ref}, not ${money(p.amount)}. Please check the amount on your M-Pesa or bank message and correct it.`, duplicate: 'This payment code has already been used. Please check the code on your M-Pesa or bank message.', missing: 'We could not find this payment code on the estate bank statement. Please check the code and the date you paid.' }[p.recon?.state] || '';
      formModal({ title: `Send back to ${p.payerName}`, size: 'md', submitLabel: 'Send back', values: { reason: why },
        intro: html`<p class="muted small">The resident gets a notification and sees this message on their payments page. They correct the code, amount or date and send it again; it then comes back here to be checked.</p>`,
        fields: [{ name: 'reason', label: 'What should they correct?', type: 'textarea', rows: 3, required: true }],
        onSubmit: async (v) => { await api.post(`/admin/payments/${p.id}/return`, v); toast(`Sent back to ${p.payerName.split(' ')[0]} to correct.`); await after(); } });
      return;
    }
    const rj = e.target.closest('[data-reject]');
    if (rj) {
      const p = find(rj.dataset.reject);
      formModal({ title: 'Reject payment', size: 'sm', submitLabel: 'Reject', values: { reason: p.recon?.state === 'duplicate' ? 'This payment code was already used.' : p.recon?.state === 'missing' ? 'We could not find this payment on the estate bank statement.' : '' },
        fields: [{ name: 'reason', label: 'Reason (the resident sees this)', required: true }],
        onSubmit: async (v) => { await api.post(`/admin/payments/${p.id}/reject`, v); toast('Rejected. The resident was told why.'); await after(); } });
    }
  };
  el.addEventListener('change', (e) => {
    const sel = e.target.closest('[data-pick-person]');
    if (sel) { const rows = pfilt(people()); const k = rows.findIndex((x) => x.key === sel.value); cur = { key: sel.value, idx: Math.max(0, k), name: rows[k]?.name || '' }; draw(); }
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

  async function load(first = true) {
    try {
      [pend, recent, lines, imports] = await Promise.all([
        db.list('payments', { where: [['status', '==', 'pending']], limit: 1500 }),
        db.list('payments', { orderBy: ['createdAt', 'desc'], limit: 400 }),
        db.list('bank_txns', { where: [['status', 'in', ['matched', 'unmatched']]], limit: 1500 }).catch(() => []),
        db.list('bank_imports', { orderBy: ['createdAt', 'desc'], limit: 200 }).catch(() => []),
      ]);
      pend = pend.filter((p) => p.ref || p.levy).sort((a, b) => millis(a.submittedAt || a.createdAt) - millis(b.submittedAt || b.createdAt));
      if (!imports.some((i) => i.id === imp)) { imp = ''; run = null; }
      if (run) run.results = run.results.filter((p) => pend.some((x) => x.id === p.id));
      draw();
      if (pastRuns === null) loadHistory().then(() => { if (!$('.modal')) draw(); });
      // Opened from a saved link (?doc=…): show that reconciliation again.
      if (first && query.doc && imp === query.doc && !readOnly) { await reconcileNow(); if (query.tab) { tab = query.tab; keepUrl(); draw(); } }
    } catch (err) { mount($('[data-list]', el), empty({ icon: 'triangle-alert', title: 'Could not load', text: err.message })); }
  }
  await load();
  const timer = setInterval(() => { if (!document.hidden && !$('.modal')) load(false); }, 120_000);
  return () => clearInterval(timer);
}
