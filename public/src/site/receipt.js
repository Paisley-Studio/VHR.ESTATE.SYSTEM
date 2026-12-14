// A payment receipt, printable / saveable as PDF (portal and console).
import { html, mount } from '../core/dom.js';
import { icon, empty, kv, status } from '../components/ui.js';
import * as db from '../services/db.js';
import { money, fmtDateTime, fmtDate } from '../core/format.js';
import { content, avenueName } from '../services/content.js';
import { BILL_TYPES } from '../config/estate.js';
import { paidWhen } from '../components/statement.js';
import { exportBar, bindExport } from '../components/doc-export.js';

const METHOD = { mpesa_stk: 'M-Pesa (STK push)', mpesa_code: 'M-Pesa', bank: 'Bank transfer', cash: 'Cash', cheque: 'Cheque', register: 'Recorded in the contributions register', adjustment: 'Register correction' };

export default async function receipt({ el, params, route }) {
  const [p, c] = await Promise.all([db.get('payments', params.id).catch(() => null), content()]);
  if (!p) { mount(el, empty({ icon: 'receipt', title: 'Receipt not found', text: 'It may belong to another household.' })); return; }
  const back = route.area === 'admin' ? '/admin/payments' : route.area === 'office' ? `/admin/${route.office}/payments` : '/portal/payments';
  mount(el, html`
    <div class="row row-wrap mb" style="justify-content:space-between"><a class="btn" href="${back}">${icon('arrow-left')}Back</a>
      ${p.status === 'confirmed' ? exportBar() : ''}</div>
    <article class="receipt">
      <div class="receipt-head">
        <div><img src="/assets/brand/logo-dark.png" alt="Vigilance Homes"><p class="small" style="margin-top:8px;color:#6A7680">${c.estate.name}<br>${c.estate.location} · ${c.estate.phone}</p></div>
        <div style="text-align:right"><h2>${p.status === 'confirmed' ? 'Official receipt' : 'Payment record'}</h2><b style="font-size:1.2rem;letter-spacing:.06em">${p.receiptNo || 'Not yet issued'}</b><br>${status(p.status)}</div>
      </div>
      ${kv([
        ['Received from', p.payerName], ['No.', `${p.house || '-'} · ${avenueName(c.avenues, p.avenue)}`], ['Serial', p.serial || '-'],
        ['Method', METHOD[p.method] || p.method], ['Reference', p.ref || '-'], ['Received', paidWhen(p)], p.source === 'import-2026' ? null : ['Confirmed', fmtDateTime(p.confirmedAt || p.createdAt)],
        p.note ? ['Note', p.note] : null,
        p.scope ? ['Paid to', p.scope === 'avenue' ? `${avenueName(c.avenues, p.avenue)} (avenue account)` : 'Estate account'] : null,
      ])}
      <table><thead><tr><th>Item</th><th>Period</th><th style="text-align:right">Amount</th></tr></thead><tbody>
        ${(p.allocations || []).map((a) => html`<tr><td>${a.label || BILL_TYPES[a.type] || a.type}</td><td>${/brought forward|opening/i.test(a.label || '') ? 'Earlier years' : a.period ? fmtDate(`${a.period}-01`).replace(/^1 /, '') : '-'}</td><td style="text-align:right">${money(a.amount)}</td></tr>`)}
        ${p.unallocated ? html`<tr><td>Credit carried forward</td><td>-</td><td style="text-align:right">${money(p.unallocated)}</td></tr>` : ''}
        <tr class="tot"><td>Total received</td><td></td><td style="text-align:right">${money(p.amount)}</td></tr>
      </tbody></table>
      ${p.status === 'confirmed' ? html`<span class="stamp">PAID</span>` : ''}
      <p class="receipt-foot">${p.confirmedBy ? `Confirmed by ${p.confirmedBy}. ` : ''}Thank you for keeping Vigilance Homes serene &amp; secure. Queries: ${c.estate.email}</p>
    </article>`);
  const period = (a) => (/brought forward|opening/i.test(a.label || '') ? 'Earlier years' : a.period ? fmtDate(`${a.period}-01`).replace(/^1 /, '') : '-');
  bindExport(el, () => ({
    name: `VHR-receipt-${p.receiptNo || p.id}`,
    spec: {
      title: 'Official receipt', ref: `Receipt No. ${p.receiptNo || '-'}`,
      meta: [['Received from', p.payerName || '-'], ['No.', `${p.house || '-'} · ${avenueName(c.avenues, p.avenue)}`], ['Serial', p.serial || '-'], ['Method', METHOD[p.method] || p.method],
        ['Reference', p.ref || '-'], ['Received', paidWhen(p)], p.scope ? ['Paid to', p.scope === 'avenue' ? `${avenueName(c.avenues, p.avenue)} (avenue account)` : 'Estate account'] : null, p.note ? ['Note', p.note] : null],
      table: { cols: [{ label: 'Item', w: 5 }, { label: 'Period', w: 3 }, { label: 'Amount', w: 2.4, align: 'right' }],
        rows: [...(p.allocations || []).map((a) => [a.label || BILL_TYPES[a.type] || a.type, period(a), money(a.amount)]), ...(p.unallocated ? [['Credit carried forward', '-', money(p.unallocated)]] : [])],
        foot: ['Total received', '', money(p.amount)] },
      stamp: 'PAID',
      notes: [p.confirmedBy ? `Confirmed by ${p.confirmedBy}.` : '', `${c.estate.name} · ${c.estate.location || ''} · ${c.estate.phone || ''}`, `Thank you for keeping Vigilance Homes serene & secure. Queries: ${c.estate.email || ''}`],
    },
  }));
}
