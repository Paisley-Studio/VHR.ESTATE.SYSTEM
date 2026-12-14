// Balances & arrears: what each household owes across all months, oldest debt, and a one-click
// reminder. Avenue admins see their avenue only.
import { html, mount, $, debounce } from '../core/dom.js';
import { icon, empty, pageHead, badge } from '../components/ui.js';
import { toast, toastError } from '../components/toast.js';
import { scopeAvenue } from '../core/session.js';
import * as db from '../services/db.js';
import { api } from '../services/api.js';
import { content, avenueName } from '../services/content.js';
import { money, sum, groupBy, downloadCsv, dayKey } from '../core/format.js';
import { yearStatement, calendar, bindCalendars, statementRows, paidWhen, METHOD } from '../components/statement.js';
import { editBill, addBill, deleteBill, editPayment, voidPayment, editCredit } from '../components/ledger-edit.js';

const mLabel = (p) => new Date(`${p}-15T12:00:00Z`).toLocaleDateString('en-KE', { month: 'short', year: 'numeric' });

export default async function arrears({ el, query }) {
  const { avenues } = await content();
  const scope = scopeAvenue();
  let bills = []; let homes = []; let q = ''; let av = scope || ''; let only = query.hh || '';
  mount(el, html`
    ${pageHead({ title: 'Balances & arrears', icon: 'chart-pie', lede: 'Every household with something still to pay, oldest debt first.', actions: html`<button class="btn" data-csv>${icon('download')}CSV</button>` })}
    <div data-stmt></div>
    <div class="kpi-band" data-kpis></div>
    <section class="card card-flush">
      <div class="toolbar"><label class="search">${icon('search')}<input class="input" placeholder="House or name" data-q></label>${scope ? '' : html`<select class="select" data-av style="width:auto"><option value="">All avenues</option>${avenues.map((a) => html`<option value="${a.id}">${a.name}</option>`)}</select>`}<span class="grow"></span></div>
      <div data-list><div class="loading"><div class="spinner"></div></div></div>
    </section>`);
  const compute = () => {
    const open = bills.filter((b) => b.status !== 'paid');
    const by = groupBy(open, (b) => b.household);
    return homes.map((h) => {
      const l = (by[h.id] || []).sort((a, b) => a.period.localeCompare(b.period));
      return { ...h, owed: sum(l, (b) => b.amount - (b.paid || 0)), estate: sum(l.filter((b) => b.type !== 'avenue'), (b) => b.amount - (b.paid || 0)), avenueOwed: sum(l.filter((b) => b.type === 'avenue'), (b) => b.amount - (b.paid || 0)), oldest: l.find((b) => !b.carried)?.period, months: new Set(l.filter((b) => !b.carried).map((b) => b.period)).size, earlier: sum(l.filter((b) => b.carried), (b) => b.amount - (b.paid || 0)) };
    }).filter((h) => h.owed > 0 && (!av || h.avenue === av) && (!only || h.id === only) && (!q || `${h.house} ${h.headName}`.toLowerCase().includes(q))).sort((a, b) => b.months - a.months || b.owed - a.owed);
  };
  const draw = () => {
    const list = compute();
    mount($('[data-kpis]', el), html`<div class="kpi dark"><small>${icon('wallet')}Total outstanding</small><b>${money(sum(list, (h) => h.owed))}</b><span>${list.length} households</span></div>
      <div class="kpi" style="--k:#FBE9E9"><small>3+ months behind</small><b>${list.filter((h) => h.months >= 3).length}</b><span>households</span></div>
      <div class="kpi"><small>Estate levy owed</small><b>${money(sum(list, (h) => h.estate))}</b></div><div class="kpi"><small>Avenue levy owed</small><b>${money(sum(list, (h) => h.avenueOwed))}</b></div>`);
    mount($('[data-list]', el), list.length ? html`<div class="table-wrap"><table class="table"><thead><tr><th>House</th><th>Account holder</th><th>Behind since</th><th class="right">Estate</th><th class="right">Avenue</th><th class="right">Total</th><th class="right"></th></tr></thead><tbody>
      ${list.map((h) => html`<tr><td><b>${h.house}</b><br><small class="muted">${avenueName(avenues, h.avenue)}</small></td><td>${h.headName}<br><small class="mono muted">${h.headSerial}</small></td><td>${h.oldest ? html`${mLabel(h.oldest)} ${h.months >= 3 ? badge(`${h.months} months`, 'bad') : badge(`${h.months} month${h.months > 1 ? 's' : ''}`, 'warn')}` : ''}${h.earlier ? html`${h.oldest ? html`<br>` : ''}<small class="muted">+ ${money(h.earlier)} from earlier years</small>` : ''}</td><td class="right mono">${money(h.estate)}</td><td class="right mono">${money(h.avenueOwed)}</td><td class="right mono"><b>${money(h.owed)}</b></td><td class="right nowrap"><a class="btn btn-sm" href="/admin/arrears?hh=${h.id}">${icon('calendar-days')}Months</a> <button class="btn btn-sm" data-remind="${h.id}">${icon('bell')}Remind</button></td></tr>`)}
    </tbody></table></div>` : empty({ icon: 'party-popper', title: 'No arrears', text: 'Every household is paid up.' }));
  };
  // One household's month-by-month statement (opened from Households → Statement, or "Months").
  let st = {}; const titles = {}; let rec = { h: null, bills: [], pays: [] };
  const statement = async () => {
    if (!only) return;
    const box = $('[data-stmt]', el);
    mount(box, html`<div class="loading"><div class="spinner"></div></div>`);
    try {
      const w = [['household', '==', only], ...(scope ? [['avenue', '==', scope]] : [])];
      const [h, hb, hp] = await Promise.all([db.get('households', only), db.list('bills', { where: w }), db.list('payments', { where: w })]);
      if (!h) { mount(box, ''); return; }
      const av = avenues.find((a) => a.id === h.avenue);
      const year = dayKey().slice(0, 4);
      titles.estate = 'Estate kitty'; titles.avenue = `${av?.name || 'Avenue'} levy`;
      st = { estate: yearStatement({ bills: hb, pays: hp, scope: 'estate', year, household: h }) };
      if (hb.some((b) => b.type === 'avenue')) st.avenue = yearStatement({ bills: hb, pays: hp, scope: 'avenue', year, household: h });
      mount(box, html`<section class="stmt-house">
        <div class="row row-wrap mb" style="justify-content:space-between;align-items:center"><h2 style="margin:0;font-size:1.15rem">House ${h.house} · ${avenueName(avenues, h.avenue)} · ${h.headName} <span class="mono muted small">${h.headSerial || ''}</span></h2>
          <span class="row"><button class="btn btn-sm" data-stmt-csv>${icon('download')}Statement CSV</button><a class="btn btn-sm" href="/admin/arrears">${icon('x')}All households</a></span></div>
        ${h.sheetName ? html`<p class="small muted mb">In the registers as "${h.sheetName}"${h.sheetRow ? `, row ${h.sheetRow} of the contributions register` : ''}${h.kittyRow ? `, row ${h.kittyRow} of the security kitty` : ''}.</p>` : ''}
        ${calendar(st.estate, { title: titles.estate, rate: h.noEstateLevy ? 0 : 1000 })}
        ${st.avenue ? calendar(st.avenue, { title: titles.avenue, rate: Number(av?.levy) || 0 }) : ''}
        ${scope ? '' : records(h, hb, hp)}
      </section>`);
      rec = { h, bills: hb, pays: hp };
      $('[data-stmt-csv]', box).addEventListener('click', () => downloadCsv(`VHR-statement-${h.headSerial || h.id}.csv`, ['Account', 'Month', 'Levy (KES)', 'Paid in month (KES)', 'Balance at month end (KES)', 'Month status'], Object.entries(st).flatMap(([k, s]) => statementRows(s, titles[k]))));
    } catch (err) { mount(box, empty({ icon: 'triangle-alert', title: 'Could not load the statement', text: err.message })); }
  };
  // The household's records, every number editable (estate team and Finance leaders with edit rights).
  const records = (h, hb, hp) => {
    const bills = [...hb].sort((a, b) => b.period.localeCompare(a.period) || a.type.localeCompare(b.type));
    const pays = hp.filter((p) => ['confirmed', 'void'].includes(p.status)).sort((a, b) => String(paidWhen(b)).localeCompare(String(paidWhen(a))) || (b.receiptNo || '').localeCompare(a.receiptNo || ''));
    const acct = (t) => (t === 'avenue' ? 'Avenue' : 'Estate');
    return html`<div class="ledger-edit">
      <div class="row row-wrap" style="justify-content:space-between;align-items:center;margin-top:28px"><h3 style="margin:0">${icon('pencil')} Records</h3>
        <span class="row"><span class="small muted">Credit: estate <b>${money(h.creditEstate || 0)}</b> · avenue <b>${money(h.creditAvenue || 0)}</b></span><button class="btn btn-sm" data-edit="credit">${icon('pencil')}Credit</button><button class="btn btn-sm" data-add="bill">${icon('plus')}Add a bill</button></span></div>
      <h4 class="mt">Bills</h4>
      <div class="table-wrap"><table class="table"><thead><tr><th>Month</th><th>Bill</th><th class="right">Billed</th><th class="right">Paid</th><th>Status</th><th class="right"></th></tr></thead><tbody>
        ${bills.map((b) => html`<tr><td class="nowrap">${b.carried ? 'Brought forward' : mLabel(b.period)}</td><td>${b.label || acct(b.type)}${b.type === 'special' ? html` <small class="muted">estate account</small>` : ''}${b.editedBy ? html`<br><small class="muted">edited by ${b.editedBy}</small>` : ''}</td><td class="right mono">${money(b.amount)}</td><td class="right mono">${money(b.paid || 0)}</td><td>${badge(b.status === 'paid' ? 'Paid' : b.status === 'partial' ? 'Part paid' : 'Not paid', b.status === 'paid' ? 'ok' : b.status === 'partial' ? 'warn' : 'bad')}</td>
          <td class="right nowrap"><button class="btn btn-sm" data-edit="bill:${b.id}">${icon('pencil')}Edit</button> <button class="btn btn-sm" data-del="bill:${b.id}" title="Remove bill">${icon('trash-2')}</button></td></tr>`)}
      </tbody></table></div>
      <h4 class="mt">Payments</h4>
      ${pays.length ? html`<div class="table-wrap"><table class="table"><thead><tr><th>Received</th><th>To</th><th>Method</th><th class="right">Amount</th><th>Receipt</th><th class="right"></th></tr></thead><tbody>
        ${pays.map((p) => html`<tr${p.status === 'void' ? ' style="opacity:.55"' : ''}><td class="nowrap">${paidWhen(p)}</td><td>${p.scope === 'avenue' ? 'Avenue levy' : 'Estate levy'}</td><td>${METHOD[p.method] || p.method}${p.ref ? html`<br><small class="mono">${p.ref}</small>` : ''}</td><td class="right mono">${p.status === 'void' ? html`<s>${money(p.original?.amount ?? p.amount)}</s>` : money(p.amount)}</td><td><small class="mono">${p.receiptNo || ''}</small>${p.status === 'void' ? html`<br>${badge('Cancelled', 'bad')}` : p.editedBy ? html`<br><small class="muted">edited by ${p.editedBy}</small>` : ''}</td>
          <td class="right nowrap">${p.status === 'confirmed' ? html`<button class="btn btn-sm" data-edit="pay:${p.id}">${icon('pencil')}Edit</button> <button class="btn btn-sm" data-del="pay:${p.id}" title="Cancel payment">${icon('trash-2')}</button>` : ''}</td></tr>`)}
      </tbody></table></div>` : html`<p class="muted small">No payments recorded.</p>`}
    </div>`;
  };
  const editRecord = async (t) => {
    const [kind, id] = t.split(':');
    const bill = rec.bills.find((b) => b.id === id); const pay = rec.pays.find((p) => p.id === id);
    const done = kind === 'credit' ? await editCredit(rec.h) : kind === 'add' ? await addBill(rec.h)
      : kind === 'bill' ? await editBill(bill) : kind === 'delbill' ? await deleteBill(bill) : kind === 'pay' ? await editPayment(pay) : kind === 'delpay' ? await voidPayment(pay) : null;
    if (done) statement();
  };
  bindCalendars(el, () => st, titles, '/admin/receipts');
  statement();
  el.addEventListener('click', async (e) => {
    const r = e.target.closest('[data-remind]');
    const ed = e.target.closest('.ledger-edit [data-edit], .ledger-edit [data-del], .ledger-edit [data-add]');
    if (ed) { const d = ed.dataset; editRecord(d.add ? 'add' : d.edit ? d.edit : `del${d.del}`); return; }
    if (r) { try { const res = await api.post('/admin/billing/remind', { household: r.dataset.remind }); toast(res.sent ? 'Reminder sent by SMS.' : 'Reminder queued in the SMS outbox.'); } catch (err) { toastError(err); } }
    if (e.target.closest('[data-csv]')) downloadCsv('VHR-arrears.csv', ['Avenue', 'House', 'Account holder', 'Serial', 'Behind since', 'Months', 'Estate', 'Avenue', 'Total'], compute().map((h) => [avenueName(avenues, h.avenue), h.house, h.headName, h.headSerial, h.oldest, h.months, h.estate, h.avenueOwed, h.owed]));
  });
  $('[data-q]', el).addEventListener('input', debounce((e) => { q = e.target.value.toLowerCase(); draw(); }, 150));
  $('[data-av]', el)?.addEventListener('change', (e) => { av = e.target.value; draw(); });
  const w = scope ? { where: [['avenue', '==', scope]] } : { limit: 5000 };
  const subs = [
    db.watch('households', w, (r) => { homes = r.filter((h) => h.status !== 'moved_out'); draw(); }, () => {}),
    db.watch('bills', scope ? { where: [['avenue', '==', scope], ['status', 'in', ['unpaid', 'partial']]] } : { where: [['status', 'in', ['unpaid', 'partial']]] }, (r) => { bills = r; draw(); }, (e) => mount($('[data-list]', el), empty({ icon: 'triangle-alert', title: 'Could not load', text: e.message }))),
  ];
  return () => subs.forEach((o) => o());
}
