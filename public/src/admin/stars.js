// Hall of Fame ("Our Stars"): the estate team publishes residents whose achievements the estate is
// proud of. Only entries set to "Published" appear on the public /stars page; "Featured" ones take
// turns in the spotlight at the top.
import { html } from '../core/dom.js';
import { modulePage, st, strong, avenueOptions } from './records.js';
import { content, avenueName, safeUrl } from '../services/content.js';
import { icon } from '../components/ui.js';
import { STAR_CATS } from '../config/estate.js';

const catLabel = (k) => (STAR_CATS.find(([v]) => v === k) || STAR_CATS[STAR_CATS.length - 1])[1];
const thumb = (r) => html`<span class="avatar" style="border-radius:50%">${safeUrl(r.photo) ? html`<img src="${safeUrl(r.photo)}" alt="">` : String(r.name || '?').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase()}</span>`;

export default async function stars({ el }) {
  const { avenues } = await content();
  const AV = [...avenueOptions(avenues, false), ['former', 'Former resident']];
  return modulePage(el, {
    title: 'Hall of Fame', icon: 'award', lede: 'Celebrate residents who have achieved great things. Published stars appear on the public "Our Stars" page.',
    headActions: html`<a class="btn" href="/stars" target="_blank" rel="noopener">${icon('external-link')}View page</a>`,
    tabs: [{
      key: 'stars', label: 'Stars', collection: 'honours', noun: 'star', statusField: 'state', statuses: ['published', 'draft'],
      search: (r) => `${r.name} ${r.headline} ${r.category} ${r.year}`,
      summary: (rows) => html`<div class="kpi-band"><div class="kpi dark"><small>${icon('award')}Published</small><b>${rows.filter((r) => r.published).length}</b><span>${rows.length} in total</span></div><div class="kpi" style="--k:#FFF0E2"><small>Featured</small><b>${rows.filter((r) => r.published && r.featured).length}</b><span>in the spotlight</span></div><div class="kpi"><small>Drafts</small><b>${rows.filter((r) => !r.published).length}</b></div><div class="kpi" style="--k:#E3F4EC"><small>Fields</small><b>${new Set(rows.map((r) => r.category)).size}</b></div></div>`,
      columns: [
        { label: 'Star', render: (r) => html`<div class="row" style="gap:10px;flex-wrap:nowrap">${thumb(r)}<div>${strong(r.name, r.headline)}</div></div>` },
        { label: 'Field', render: (r) => catLabel(r.category) },
        { label: 'Avenue', render: (r) => (r.avenue === 'former' ? 'Former resident' : avenueName(avenues, r.avenue)) },
        { label: 'Year', render: (r) => r.year || '-' },
        { label: 'Spotlight', render: (r) => (r.featured ? html`<span class="badge tone-warn">${icon('star')}Featured</span>` : '-') },
        { label: 'Status', render: (r) => st(r.published ? 'published' : 'draft') },
      ],
      defaults: { state: 'draft', featured: 'no', category: 'academics', year: new Date().getFullYear() },
      toForm: (r) => ({ ...r, state: r.published ? 'published' : 'draft', featured: r.featured ? 'yes' : 'no' }),
      toDoc: (v) => {
        const d = { ...v, published: v.state === 'published', featured: v.featured === 'yes', year: v.year ? Number(v.year) : null, order: v.order === '' || v.order == null ? null : Number(v.order) };
        return d;
      },
      fields: () => [
        { name: 'name', label: 'Full name', required: true, span: 6, maxlength: 100 },
        { name: 'category', label: 'Field of achievement', type: 'select', required: true, span: 6, options: STAR_CATS.map(([k, l]) => [k, l]) },
        { name: 'headline', label: 'Achievement (one line)', required: true, maxlength: 140, placeholder: 'e.g. Top KCSE candidate in the county, 2025' },
        { name: 'avenue', label: 'Avenue', type: 'select', span: 4, options: AV },
        { name: 'year', label: 'Year', type: 'number', span: 4, min: 1950, max: 2100 },
        { name: 'order', label: 'Order (optional)', type: 'number', span: 4, hint: 'Lower numbers show first' },
        { name: 'photo', label: 'Portrait photo', type: 'image', hint: 'A clear, well-lit portrait works best. Get the person (or a parent) to agree first.' },
        { name: 'story', label: 'Their story', type: 'textarea', rows: 6, maxlength: 4000, placeholder: 'What they achieved, how they got there, what is next…' },
        { name: 'quote', label: 'A quote from them (optional)', maxlength: 240 },
        { name: 'link', label: 'Link to read more (optional)', type: 'url', placeholder: 'https://…' },
        { name: 'featured', label: 'Spotlight', type: 'select', span: 6, options: [['no', 'Normal'], ['yes', 'Featured at the top of the page']] },
        { name: 'state', label: 'Status', type: 'select', span: 6, options: [['draft', 'Draft (hidden)'], ['published', 'Published (public)']] },
      ],
    }],
  });
}
