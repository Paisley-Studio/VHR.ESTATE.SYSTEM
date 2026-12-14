// Notices: estate-wide and avenue announcements, filterable by category.
import { html, mount, $ } from '../core/dom.js';
import { icon, empty } from '../components/ui.js';
import { content } from '../services/content.js';
import { NOTICE_CATS } from '../config/estate.js';
import { watchNotices, noticeHtml } from './home.js';

export default async function notices({ el }) {
  const c = await content();
  let cat = ''; let rows = [];
  mount(el, html`
    <div class="page-head"><div><h1><span class="page-icon">${icon('megaphone')}</span>Notices</h1><p class="lede">From the estate office and your avenue admin. Urgent ones also arrive by SMS.</p></div></div>
    <div class="module-tabs" data-cats><button class="on" data-cat="">${icon('layers')}All</button>${NOTICE_CATS.map(([k, l, i]) => html`<button data-cat="${k}">${icon(i)}${l}</button>`)}</div>
    <div data-list style="max-width:900px"><div class="loading"><div class="spinner"></div></div></div>`);
  const draw = () => { const shown = rows.filter((n) => !cat || n.category === cat); mount($('[data-list]', el), shown.length ? shown.map((n) => noticeHtml(n, c.avenues)) : empty({ icon: 'megaphone', title: 'No notices here' })); };
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-cat]'); if (b) { cat = b.dataset.cat; el.querySelectorAll('[data-cat]').forEach((x) => x.classList.toggle('on', x === b)); draw(); } });
  return watchNotices((r) => { rows = r; draw(); });
}
