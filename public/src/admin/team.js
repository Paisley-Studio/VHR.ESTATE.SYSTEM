// Team & avenue admins: estate administrators, estate officials (treasurer, security officer,
// secretary…) and one or more admins per avenue. Accounts are email + password, created here.
import { html, mount } from '../core/dom.js';
import { icon, empty, pageHead, status, badge } from '../components/ui.js';
import { formModal } from '../components/form.js';
import { confirmDialog } from '../components/modal.js';
import { toast, toastError } from '../components/toast.js';
import { session } from '../core/session.js';
import * as db from '../services/db.js';
import { api } from '../services/api.js';
import { passwordProblem } from '../services/auth.js';
import { content, avenueName } from '../services/content.js';
import { phoneRule, fmtPhone } from '../core/format.js';

const ROLES = [['admin', 'Estate administrator (everything; add as many as you need)'], ['staff', 'Estate official (operations & finance)'], ['avenue_admin', 'Avenue admin (one avenue)']];

export default async function team({ el }) {
  const { avenues } = await content();
  let rows = [];
  mount(el, html`${pageHead({ title: 'Team & avenue admins', icon: 'id-card-lanyard', lede: 'Who can sign in to the console, and what they can do.', actions: html`<button class="btn btn-primary" data-new>${icon('user-plus')}Add team member</button>` })}<section class="card card-flush" data-list></section>`);
  const draw = () => mount(el.querySelector('[data-list]'), rows.length ? html`<div class="table-wrap"><table class="table"><thead><tr><th>Name</th><th>Role</th><th>Title</th><th>Two-step sign-in</th><th>Status</th><th class="right">Actions</th></tr></thead><tbody>
    ${rows.sort((a, b) => a.role.localeCompare(b.role) || a.name.localeCompare(b.name)).map((t) => html`<tr><td><b>${t.name}</b><br><small class="muted">${t.email}</small></td><td>${t.role === 'admin' ? badge('Administrator', 'brand') : t.role === 'avenue_admin' ? badge(`Admin · ${avenueName(avenues, t.avenue)}`, 'info') : badge('Estate official', 'mute')}</td><td>${t.title || '-'}</td><td>${t.mfa?.enrolledAt ? badge(`On · ${t.mfa.method === 'email' ? 'email' : 'SMS'}`, 'ok') : t.phone ? badge('At next sign-in', 'warn') : badge('Needs a phone number', 'bad')}${t.mfa?.phone || t.phone ? html`<br><small class="muted mono">${fmtPhone(t.mfa?.phone || t.phone)}</small>` : ''}</td><td>${status(t.active === false ? 'inactive' : 'active')}</td>
      <td class="right nowrap">${t.uid === session.uid ? html`<a class="btn btn-sm" href="/admin/account">${icon('smartphone')}My code phone</a>` : html`<button class="btn btn-sm" data-edit="${t.uid}">${icon('pencil')}Edit</button><button class="btn btn-sm" data-phone="${t.uid}">${icon('smartphone')}Code phone</button><button class="btn btn-sm" data-pw="${t.uid}">${icon('key-round')}Reset password</button><button class="btn btn-sm" data-mfa="${t.uid}">${icon('smartphone')}Reset two-step</button>`}</td></tr>`)}
  </tbody></table></div>` : empty({ icon: 'id-card-lanyard', title: 'No team yet' }));
  const roleFields = [{ name: 'role', label: 'Role', type: 'select', required: true, options: ROLES, span: 6 }, { name: 'avenue', label: 'Avenue (for avenue admins)', type: 'select', span: 6, options: avenues.map((a) => [a.id, a.name]), validate: (v, all) => (all.role === 'avenue_admin' && !v ? 'Choose the avenue.' : '') }, { name: 'title', label: 'Title', span: 6, placeholder: 'Treasurer, Security officer, Chairperson…' }, { name: 'phone', label: 'Mobile (SMS and sign-in codes)', type: 'tel', span: 6, validate: phoneRule, hint: 'Sign-in codes go to this number. Once they have verified, change it with Reset two-step.' }];
  el.addEventListener('click', async (e) => {
    if (e.target.closest('[data-new]')) formModal({
      title: 'Add team member', size: 'lg', submitLabel: 'Create account', values: { role: 'avenue_admin' },
      fields: [{ name: 'name', label: 'Full name', required: true, span: 6 }, { name: 'email', label: 'Email', type: 'email', required: true, span: 6 }, ...roleFields, { name: 'password', label: 'Temporary password', type: 'password', required: true, validate: (v) => passwordProblem(v), hint: 'Share it privately; they can change it under My account.' }],
      onSubmit: async (v) => { await api.post('/admin/team', v); toast(`${v.name} can now sign in at /admin/signin.`); },
    });
    const ed = e.target.closest('[data-edit]');
    if (ed) { const t = rows.find((x) => x.uid === ed.dataset.edit); formModal({ title: `Edit ${t.name}`, values: { ...t, active: t.active !== false }, fields: [...roleFields, { name: 'active', label: 'Account active', type: 'checkbox' }], onSubmit: async (v) => { await api.patch(`/admin/team/${t.uid}`, v); toast('Saved. Role changes apply at their next sign-in.'); } }); }
    // Lost phone: record the new number; their sessions end and the next sign-in sends the code there.
    const mf = e.target.closest('[data-mfa]');
    if (mf) { const t = rows.find((x) => x.uid === mf.dataset.mfa); formModal({ title: `Reset two-step sign-in for ${t.name}`, size: 'sm', submitLabel: 'Reset', fields: [{ name: 'phone', label: 'Their new mobile number', type: 'tel', required: true, validate: phoneRule, hint: 'Confirm the number with them in person or by a call first. They are signed out everywhere.' }], onSubmit: async (v) => { try { await api.post(`/admin/team/${t.uid}/mfa-reset`, v); toast('Two-step sign-in reset. Their next code goes to the new number.'); } catch (err) { toastError(err); return false; } return true; } }); }
    // Where a member's sign-in codes go (no sign-out; for a lost phone use Reset two-step).
    const ph = e.target.closest('[data-phone]');
    if (ph) { const t = rows.find((x) => x.uid === ph.dataset.phone); formModal({ title: `Sign-in code phone for ${t.name}`, size: 'sm', submitLabel: 'Save number', values: { phone: t.mfa?.phone || t.phone || '' }, fields: [{ name: 'phone', label: 'Mobile number for their codes', type: 'tel', required: true, validate: phoneRule, hint: 'Their next sign-in code goes to this number. If their phone was lost or stolen, use Reset two-step instead: it also signs them out everywhere.' }], onSubmit: async (v) => { const r = await api.post(`/admin/team/${t.uid}/mfa-phone`, v); toast(`Codes for ${t.name} now go to ${r.to}.`); } }); }
    const pw = e.target.closest('[data-pw]');
    if (pw) { const t = rows.find((x) => x.uid === pw.dataset.pw); formModal({ title: `New password for ${t.name}`, size: 'sm', submitLabel: 'Reset password', fields: [{ name: 'password', label: 'New password', type: 'password', required: true, validate: (v) => passwordProblem(v) }], onSubmit: async (v) => { if (!(await confirmDialog({ title: 'Reset password?', text: 'They will be signed out everywhere.', confirmLabel: 'Reset' }))) return false; try { await api.patch(`/admin/team/${t.uid}`, { password: v.password }); toast('Password reset.'); } catch (err) { toastError(err); return false; } return true; } }); }
  });
  return db.watch('team', {}, (r) => { rows = r; draw(); }, (err) => mount(el.querySelector('[data-list]'), empty({ icon: 'triangle-alert', title: 'Could not load', text: err.message })));
}
