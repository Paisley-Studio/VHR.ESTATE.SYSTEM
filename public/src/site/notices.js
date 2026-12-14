// Public notice board: announcements the estate marked "show on the website".
import { html } from '../core/dom.js';
import { icon, empty } from '../components/ui.js';
import { sitePage, pageHero, ctaBand } from './layout.js';
import { fmtDate } from '../core/format.js';
import { NOTICE_CATS } from '../config/estate.js';

const cat = (k) => NOTICE_CATS.find(([v]) => v === k) || NOTICE_CATS[0];

export default async function notices({ el, path }) {
  const page = await sitePage(el, path, ({ notices: list }) => html`
    ${pageHero({ eyebrow: 'Notice board', title: 'Estate Notices', text: 'Public notices from the estate office. Residents see every estate and avenue notice in their portal.', crumbs: [[null, 'Notices']] })}
    <section class="site-sec"><div class="site-wrap" style="max-width:860px">
      ${list.length ? list.map((n) => html`<article class="notice cat-${n.category} reveal" id="${n.id}"><span class="nic">${icon(cat(n.category)[2])}</span><div><small>${fmtDate(n.createdAt)} · ${cat(n.category)[1]}</small><b>${n.title}</b><p>${n.body}</p></div></article>`)
        : empty({ icon: 'megaphone', title: 'No public notices right now', text: 'Residents: sign in to see estate and avenue notices.', action: html`<a class="pill" href="/signin">${icon('log-in')}Resident sign-in</a>` })}
    </div></section>
    ${ctaBand()}`);
  return page.cleanup;
}
