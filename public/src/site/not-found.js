import { html } from '../core/dom.js';
import { icon } from '../components/ui.js';
import { sitePage } from './layout.js';

export default async function notFound({ el, path }) {
  document.title = 'Page not found · Vigilance Homes';
  const page = await sitePage(el, path, () => html`
    <section class="site-sec" style="padding-top:160px"><div class="site-wrap center">
      <span class="eyebrow">Error 404</span>
      <h1 style="font-size:clamp(2.2rem,5vw,3.4rem);margin:10px 0">This avenue doesn't exist</h1>
      <p class="sec-text" style="margin-inline:auto">The page may have moved. Let's get you home.</p>
      <div class="row row-wrap" style="justify-content:center;margin-top:24px"><a class="pill" href="/">${icon('house')}Home</a><a class="pill pill-outline" href="/signin">${icon('log-in')}Resident sign-in</a></div>
    </div></section>`);
  return page.cleanup;
}
