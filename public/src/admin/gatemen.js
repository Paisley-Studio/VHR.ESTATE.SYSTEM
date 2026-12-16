// Gatemen (estate team): add a gateman with a name and phone number; they sign in at /gate/signin with
// the same name + phone and the phone stays signed in. Switching one off locks the gate app at once.
import { html, mount, $ } from '../core/dom.js';
import { icon, empty, pageHead, status } from '../components/ui.js';
import { formModal } from '../components/form.js';
import { confirmDialog } from '../components/modal.js';
import { toast, toastError } from '../components/toast.js';
import { api } from '../services/api.js';
import { fmtPhone, fmtDateTime, phoneRule } from '../core/format.js';
import { siteOrigin } from '../config/seo.js';

export default async function gatemen({ el }) {
  let rows = [];
  const signin = `${siteOrigin()}/gate/signin`;
  mount(el, html`${pageHead({ title: 'Gatemen', icon: 'shield', lede: 'The people at the gate. They sign in on their phone with their name and phone number, scan visitor passes and check visitors in and out.', actions: html`<a class="btn" href="/gate" target="_blank" rel="noopener">${icon('qr-code')}Open the gate app</a><button class="btn btn-primary" data-new>${icon('user-plus')}Add gateman</button>` })}
    <p class="small muted">Gate sign-in link: <a href="${signin}" target="_blank" rel="noopener">${signin}</a></p>
    <section class="card card-flush" data-list><div class="loading"><div class="spinner"></div></div></section>`);
  const draw = () => mount($('[data-list]', el), rows.length ? html`<div class="table-wrap"><table class="table"><thead><tr><th>Gateman</th><th>Phone</th><th>Post</th><th>Last sign-in</th><th>Status</th><th class="right">Actions</th></tr></thead><tbody>
    ${rows.map((g) => html`<tr><td><b>${g.name}</b></td><td>${fmtPhone(g.phone)}</td><td>${g.post || '-'}</td><td>${g.lastLoginAt ? fmtDateTime(g.lastLoginAt) : html`<span class="muted">Never</span>`}</td><td>${status(g.status === 'active' ? 'active' : 'inactive', g.status === 'active' ? 'Active' : 'Switched off')}</td>
      <td class="right nowrap"><a class="btn btn-sm" target="_blank" rel="noopener" href="https://wa.me/${g.phone.replace('+', '')}?text=${encodeURIComponent(`Hello ${g.name.split(' ')[0]}, open ${signin} and sign in with your name and this phone number to use the Vigilance Homes gate app.`)}" title="Send the sign-in link on WhatsApp">${icon('messages-square')}</a>
        <button class="btn btn-sm" data-edit="${g.uid}">${icon('pencil')}Edit</button>
        <button class="btn btn-sm" data-toggle="${g.uid}">${icon('power')}${g.status === 'active' ? 'Switch off' : 'Switch on'}</button>
        <button class="btn btn-sm btn-ghost" data-del="${g.uid}" aria-label="Remove">${icon('trash-2')}</button></td></tr>`)}
  </tbody></table></div>` : empty({ icon: 'shield', title: 'No gatemen yet', text: 'Add the people who man the gate. They sign in with their name and phone number.' }));
  const load = async () => { try { rows = await api.get('/admin/gatemen'); draw(); } catch (e) { mount($('[data-list]', el), empty({ icon: 'triangle-alert', title: 'Could not load', text: e.message })); } };
  const fields = [{ name: 'name', label: 'Full name', required: true, span: 6 }, { name: 'phone', label: 'Phone number', type: 'tel', required: true, span: 6, validate: phoneRule }, { name: 'post', label: 'Post (optional)', placeholder: 'Main gate, back gate…' }];
  el.addEventListener('click', async (e) => {
    const find = (k) => rows.find((g) => g.uid === e.target.closest(`[data-${k}]`)?.dataset[k]);
    if (e.target.closest('[data-new]')) {
      formModal({ title: 'Add gateman', submitLabel: 'Add gateman', fields,
        intro: html`<p class="small muted">They sign in at <b>/gate/signin</b> with this name and phone number. We text them the link when SMS is set up.</p>`,
        onSubmit: async (v) => { const r = await api.post('/admin/gatemen', v); toast(r.sent ? `${r.name} added. The sign-in link was sent by SMS.` : `${r.name} added. Send them the sign-in link.`); load(); } });
      return;
    }
    const ed = find('edit');
    if (ed) { formModal({ title: `Edit ${ed.name}`, submitLabel: 'Save', fields, values: { ...ed, phone: ed.phone.replace(/^\+254/, '0') }, onSubmit: async (v) => { await api.patch(`/admin/gatemen/${ed.uid}`, v); toast('Saved.'); load(); } }); return; }
    const tg = find('toggle');
    if (tg) { try { await api.patch(`/admin/gatemen/${tg.uid}`, { status: tg.status === 'active' ? 'disabled' : 'active' }); toast(tg.status === 'active' ? `${tg.name} is switched off.` : `${tg.name} can sign in again.`); load(); } catch (err) { toastError(err); } return; }
    const del = find('del');
    if (del && await confirmDialog({ title: `Remove ${del.name}?`, text: 'Their gate app stops working at once. Visit records they made stay.', confirmLabel: 'Remove', danger: true })) {
      try { await api.del(`/admin/gatemen/${del.uid}`); toast('Removed.'); load(); } catch (err) { toastError(err); }
    }
  });
  load();
}
