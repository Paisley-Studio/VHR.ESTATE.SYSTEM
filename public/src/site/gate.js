// Two-panel layout for sign-in, applications and setup (Pamela's gate screens, VHR colours).
import { html } from '../core/dom.js';
import { icon } from '../components/ui.js';
import { themeIcon } from '../core/theme.js';

export const gate = ({ headline, copy, points = [], title, lede, body, wide = false }) => html`
  <div class="gate">
    <div class="gate-art">
      <span class="gate-photo" aria-hidden="true"></span>
      <a class="wordmark wordmark-logo" href="/"><img src="/assets/brand/logo.png" alt="Vigilance Homes, building a better tomorrow" width="417" height="187"></a>
      <div class="gate-copy">
        <h2>${headline}</h2><p>${copy}</p>
        ${points.length ? html`<div class="gate-points">${points.map(([ic, t]) => html`<div>${icon(ic)}<span>${t}</span></div>`)}</div>` : ''}
      </div>
      <a href="/" class="row back">${icon('arrow-left')}Back to the estate website</a>
    </div>
    <div class="gate-form ${wide ? 'wide' : ''}"><button class="icon-btn gate-theme" data-theme-toggle aria-label="Switch theme" title="Switch theme">${icon(themeIcon())}</button><div>
      <h1>${title}</h1><p class="lede">${lede}</p>
      ${body}
    </div></div>
  </div>`;
