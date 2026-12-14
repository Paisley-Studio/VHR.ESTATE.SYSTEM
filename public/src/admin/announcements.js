// Announcements: estate-wide or one avenue; categories (payment reminder, security alert, garbage,
// maintenance, water, meeting…); pin, show on the public website, and send by SMS.
import { html, mount } from '../core/dom.js';
import { icon, empty, pageHead, badge } from '../components/ui.js';
import { formModal } from '../components/form.js';
import { confirmDialog } from '../components/modal.js';
import { toast, toastError } from '../components/toast.js';
import { scopeAvenue, isAvenueAdmin, session } from '../core/session.js';
import * as db from '../services/db.js';
import { api } from '../services/api.js';
import { content, avenueName } from '../services/content.js';
import { NOTICE_CATS } from '../config/estate.js';
import { fmtDateTime, millis } from '../core/format.js';

export default async function announcements({ el }) {
  const { avenues } = await content();
  const scope = scopeAvenue();
  let rows = [];
  mount(el, html`
    ${pageHead({ title: 'Announcements', icon: 'megaphone', lede: isAvenueAdmin() ? `Notices for ${avenueName(avenues, scope)}.` : 'Notices for the whole estate or one avenue, with SMS to every phone.', actions: html`<button class="btn btn-primary" data-new>${icon('plus')}New announcement</button>` })}
    <div data-list style="max-width:960px"><div class="loading"><div class="spinner"></div></div></div>`);
  const cat = (k) => NOTICE_CATS.find(([v]) => v === k) || NOTICE_CATS[0];
  const draw = () => mount(el.querySelector('[data-list]'), rows.length ? rows.map((n) => html`
    <article class="notice cat-${n.category} ${n.pinned ? 'pinned' : ''}"><span class="nic">${icon(cat(n.category)[2])}</span><div>
      <div class="row between"><small>${n.scope === 'avenue' ? avenueName(avenues, n.avenue) : 'Whole estate'} · ${cat(n.category)[1]} · ${fmtDateTime(n.createdAt)} · by ${n.by || '-'}</small>
        <span class="row">${n.pinned ? badge('Pinned', 'warn') : ''}${n.public ? badge('On website', 'info') : ''}${n.smsCount ? badge(`${n.smsCount} SMS`, 'ok') : ''}${!isAvenueAdmin() || n.avenue === session.avenue ? html`<button class="icon-btn" data-pin="${n.id}" title="${n.pinned ? 'Unpin' : 'Pin'}">${icon('pin')}</button><button class="icon-btn" data-del="${n.id}" title="Delete">${icon('trash-2')}</button>` : ''}</span></div>
      <b>${n.title}</b><p>${n.body}</p></div></article>`) : empty({ icon: 'megaphone', title: 'No announcements yet' }));
  el.addEventListener('click', async (e) => {
    if (e.target.closest('[data-new]')) formModal({
      title: 'New announcement', size: 'lg', submitLabel: 'Publish',
      values: { avenue: scope || 'all', category: 'general', sms: false, pinned: false, public: false },
      fields: [
        { name: 'avenue', label: 'Who', type: 'select', span: 6, options: scope ? [[scope, avenueName(avenues, scope)]] : [['all', 'Whole estate'], ...avenues.map((a) => [a.id, a.name])] },
        { name: 'category', label: 'Type', type: 'select', span: 6, options: NOTICE_CATS.map(([k, l]) => [k, l]) },
        { name: 'title', label: 'Headline', required: true, maxlength: 100 },
        { name: 'body', label: 'Message', type: 'textarea', rows: 5, required: true, maxlength: 2000 },
        { name: 'pinned', label: 'Pin to the top', type: 'checkbox', span: 4 },
        { name: 'sms', label: 'Also send by SMS', type: 'checkbox', span: 4, hint: 'Sends the headline + first 120 characters.' },
        isAvenueAdmin() ? null : { name: 'public', label: 'Show on the public website', type: 'checkbox', span: 4 },
      ],
      onSubmit: async (v) => { const r = await api.post('/announcements', { ...v, scope: v.avenue === 'all' ? 'estate' : 'avenue' }); toast(`Published${r.sms ? ` · ${r.sms} SMS` : ''}.`); },
    });
    const p = e.target.closest('[data-pin]'); if (p) { const n = rows.find((x) => x.id === p.dataset.pin); try { await db.save('announcements', n.id, { pinned: !n.pinned }, `${n.pinned ? 'Unpinned' : 'Pinned'} notice: ${n.title}`); } catch (err) { toastError(err); } }
    const d = e.target.closest('[data-del]'); if (d && await confirmDialog({ title: 'Delete announcement?', text: 'Residents will no longer see it.', confirmLabel: 'Delete', danger: true })) { try { await db.remove('announcements', d.dataset.del, 'Deleted announcement'); toast('Deleted.'); } catch (err) { toastError(err); } }
  });
  if (scope) {
    let a = []; let b = [];
    const emit = () => { rows = [...a, ...b].sort((x, y) => millis(y.createdAt) - millis(x.createdAt)); draw(); };
    const offs = [db.watch('announcements', { where: [['avenue', '==', scope]], orderBy: ['createdAt', 'desc'], limit: 100 }, (r) => { a = r; emit(); }, () => {}), db.watch('announcements', { where: [['scope', '==', 'estate']], orderBy: ['createdAt', 'desc'], limit: 50 }, (r) => { b = r; emit(); }, () => {})];
    return () => offs.forEach((o) => o());
  }
  return db.watch('announcements', { orderBy: ['createdAt', 'desc'], limit: 200 }, (r) => { rows = r; draw(); }, (err) => mount(el.querySelector('[data-list]'), empty({ icon: 'triangle-alert', title: 'Could not load', text: err.message })));
}
