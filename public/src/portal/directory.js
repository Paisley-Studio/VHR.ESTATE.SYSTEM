// Neighbours: everyone in your avenue (photos, house, "online"), plus the estate office. Tap to chat.
import { html, mount, $ } from '../core/dom.js';
import { icon, empty } from '../components/ui.js';
import { session } from '../core/session.js';
import * as db from '../services/db.js';
import { content, avenueName } from '../services/content.js';
import { initials, millis } from '../core/format.js';
import { openDirect } from '../components/chat-data.js';
import { navigate } from '../core/router.js';
import { toastError } from '../components/toast.js';

export default async function directory({ el }) {
  const c = await content();
  let rows = []; let off2 = []; let q = '';
  mount(el, html`
    <div class="page-head"><div><h1><span class="page-icon">${icon('users-round')}</span>Neighbours</h1><p class="lede">${avenueName(c.avenues, session.avenue)} and the estate office. Tap anyone to start a private chat.</p></div>
      <label class="search" style="min-width:240px">${icon('search')}<input class="input" placeholder="Name or house" data-q></label></div>
    <div data-list><div class="loading"><div class="spinner"></div></div></div>`);
  const card = (p) => html`<button class="dir" data-dm="${p.id}" data-name="${p.name}"><span class="avatar">${p.photo ? html`<img src="${p.photo}" alt="">` : initials(p.name)}</span><span><b>${p.name}${Date.now() - millis(p.lastSeen) < 150_000 ? html`<i class="on-dot" title="Online"></i>` : ''}</b><small>${p.official ? (p.role === 'avenue_admin' ? 'Avenue admin' : p.title || 'Estate office') : p.house ? `House ${p.house}` : ''}${p.about ? ` · ${p.about}` : ''}</small></span></button>`;
  const draw = () => {
    const all = [...rows, ...off2].filter((p, i, a) => p.id !== session.uid && p.active !== false && a.findIndex((x) => x.id === p.id) === i && (!q || `${p.name} ${p.house || ''}`.toLowerCase().includes(q)));
    const office = all.filter((p) => p.official); const nb = all.filter((p) => !p.official).sort((a, b) => String(a.house || '').localeCompare(String(b.house || ''), undefined, { numeric: true }));
    mount($('[data-list]', el), all.length ? html`
      ${office.length ? html`<h3 class="form-section">Estate office & avenue admin</h3><div class="dir-grid">${office.map(card)}</div>` : ''}
      <h3 class="form-section">${avenueName(c.avenues, session.avenue)} · ${nb.length} neighbours</h3><div class="dir-grid">${nb.map(card)}</div>` : empty({ icon: 'users-round', title: q ? 'Nobody matches' : 'No neighbours yet' }));
  };
  const subs = [
    db.watch('profiles', { where: [['avenue', '==', session.avenue]] }, (r) => { rows = r; draw(); }, (e) => mount($('[data-list]', el), empty({ icon: 'triangle-alert', title: 'Could not load', text: e.message }))),
    db.watch('profiles', { where: [['official', '==', true]] }, (r) => { off2 = r.filter((p) => !p.avenue || p.avenue === session.avenue || p.role !== 'avenue_admin'); draw(); }, () => {}),
  ];
  el.addEventListener('input', (e) => { if (e.target.matches('[data-q]')) { q = e.target.value.toLowerCase(); draw(); } });
  el.addEventListener('click', async (e) => { const b = e.target.closest('[data-dm]'); if (!b) return; try { const id = await openDirect({ id: b.dataset.dm, name: b.dataset.name }); navigate(`/portal/chat/${id}`); } catch (err) { toastError(err); } });
  return () => subs.forEach((o) => o());
}
