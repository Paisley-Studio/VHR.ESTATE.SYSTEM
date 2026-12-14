// Avenues: the ten (or more) avenues, their colours, descriptions and avenue admins.
import { html, mount } from '../core/dom.js';
import { icon, empty, pageHead } from '../components/ui.js';
import { formModal } from '../components/form.js';
import { toast } from '../components/toast.js';
import * as db from '../services/db.js';
import { api } from '../services/api.js';
import { invalidate } from '../services/content.js';
import { groupBy, money } from '../core/format.js';

export default async function avenues({ el }) {
  let rows = []; let team = []; let homes = [];
  mount(el, html`${pageHead({ title: 'Avenues', icon: 'map', lede: 'Avenues are known by number (1st … 10th Avenue). Each has its own admin, group chat, levy and payment details.', actions: html`<button class="btn btn-primary" data-new>${icon('plus')}Add avenue</button>` })}<div data-list class="av-grid" style="grid-template-columns:repeat(auto-fill,minmax(240px,1fr))"></div>`);
  const draw = () => {
    const hh = groupBy(homes, (h) => h.avenue);
    mount(el.querySelector('[data-list]'), rows.length ? rows.sort((a, b) => a.number - b.number).map((a) => {
      const admins = team.filter((t) => t.role === 'avenue_admin' && t.avenue === a.id && t.active !== false);
      return html`<button class="av-card" style="--av:${a.color};text-align:left" data-edit="${a.id}"><span class="av-num">${String(a.number).padStart(2, '0')}</span><span class="av-ic">${icon('trees')}</span><h3>${a.name}</h3><small>${(hh[a.id] || []).length} households${a.alias ? ` · ${a.alias}` : ''} · ${Number(a.levy) ? `levy ${money(a.levy)}/mo` : 'no avenue levy'}</small><p class="small muted" style="margin-top:6px">${admins.length ? html`${icon('shield-check')} ${admins.map((x) => x.name).join(', ')}` : 'No avenue admin yet'}</p><span class="ic-more">Edit${icon('pencil')}</span></button>`;
    }) : empty({ icon: 'map', title: 'No avenues yet', text: 'Run /setup to create the ten avenues.' }));
  };
  const fields = [{ name: 'name', label: 'Name', required: true, span: 8, placeholder: 'e.g. 8th Avenue' }, { name: 'number', label: 'Number', type: 'number', required: true, span: 4, min: 1, max: 99 }, { name: 'alias', label: 'Also known as', span: 4, placeholder: 'e.g. Olive' }, { name: 'color', label: 'Colour', type: 'text', span: 4, placeholder: '#01B4BA' }, { name: 'levy', label: 'Avenue levy per month (KES)', type: 'number', min: 0, span: 4, hint: '0 = this avenue does not bill a levy.' }, { name: 'description', label: 'Description', span: 12 },
    { name: 'payInfo', label: 'Payment details residents of this avenue see', type: 'textarea', rows: 3, placeholder: '8th Avenue security levy: Ksh 500 per month. Pay by M-Pesa (Send Money) to 07XX XXX XXX.' }, { name: 'active', label: 'Active', type: 'checkbox' }];
  el.addEventListener('click', (e) => {
    const ed = e.target.closest('[data-edit]');
    if (ed) { const a = rows.find((x) => x.id === ed.dataset.edit); formModal({ title: `Edit ${a.name}`, values: a, fields, onSubmit: async (v) => { await db.save('avenues', a.id, { ...v, levy: Math.max(0, Math.round(Number(v.levy) || 0)) }, `Updated avenue ${v.name}`); invalidate(); toast('Saved.'); } }); }
    if (e.target.closest('[data-new]')) formModal({ title: 'Add avenue', values: { number: rows.length + 1, active: true, color: '#01B4BA' }, fields, onSubmit: async (v) => { await api.post('/admin/avenues', v); invalidate(); toast('Avenue and its chat group created.'); } });
  });
  const subs = [
    db.watch('avenues', {}, (r) => { rows = r; draw(); }, () => {}),
    db.watch('team', {}, (r) => { team = r; draw(); }, () => {}),
    db.watch('households', { limit: 5000 }, (r) => { homes = r.filter((h) => h.status !== 'moved_out'); draw(); }, () => {}),
  ];
  return () => subs.forEach((o) => o());
}
