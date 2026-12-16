// Onboarding links: private /join/<token> links the office sends to new residents (WhatsApp, SMS,
// QR code). A link may be for one avenue (and even one house) or the whole estate; it can expire and
// can be switched off at any time. Forms arrive under Access applications for review.
import { html, mount, $ } from '../core/dom.js';
import { icon, badge, empty, alert } from '../components/ui.js';
import { openModal, confirmDialog } from '../components/modal.js';
import { formModal } from '../components/form.js';
import { toast, toastError } from '../components/toast.js';
import { api } from '../services/api.js';
import { avenueName } from '../services/content.js';
import { fmtDate } from '../core/format.js';
import { siteOrigin } from '../config/seo.js';

const linkUrl = (l) => `${siteOrigin()}/join/${l.token}`;
const expired = (l) => l.expiresAt && new Date(l.expiresAt?.seconds ? l.expiresAt.seconds * 1000 : l.expiresAt) < new Date();
const when = (v) => fmtDate(v?.seconds ? new Date(v.seconds * 1000) : v);

export async function openOnboardingLinks({ avenues, scope }) {
  let links = [];
  const where = (l) => [l.avenue ? avenueName(avenues, l.avenue) : 'Any avenue (they choose)', l.house ? `House ${l.house}` : ''].filter(Boolean).join(' · ');
  const message = (l) => `Karibu Vigilance Homes! Please fill in your resident details here so the office can register you and send your serial number: ${linkUrl(l)}`;
  const m = openModal({ title: 'Onboarding links', size: 'lg', body: html`
    <div class="stack">
      <p class="muted small" style="margin:0">Send a link to new residents. They fill in their avenue, house number (if they have one), whether they are a new household or joining one, their details, emergency contacts and cars. Each form waits under <a href="/admin/applications">Access applications</a> for you to approve.</p>
      <div data-links><div class="loading"><div class="spinner"></div></div></div>
    </div>`, foot: html`<button class="btn" data-close>Close</button><span class="spacer"></span><button class="btn btn-primary" data-create>${icon('plus')}Create a link</button>` });

  const draw = () => mount($('[data-links]', m.el), links.length ? html`<div class="stack">${links.map((l) => {
    const live = l.enabled && !expired(l);
    return html`<section class="card"><div class="card-body stack" style="gap:10px">
      <div class="row between" style="gap:8px;flex-wrap:wrap"><span><b>${l.label || 'Onboarding link'}</b><br><small class="muted">${where(l)} · ${l.submissions} form${l.submissions === 1 ? '' : 's'} received${l.expiresAt ? ` · ${expired(l) ? 'expired' : 'expires'} ${when(l.expiresAt)}` : ''}${l.createdBy ? ` · by ${l.createdBy}` : ''}</small></span>
        ${live ? badge('Active', 'ok') : badge(expired(l) ? 'Expired' : 'Switched off', 'mute')}</div>
      ${live ? html`<div class="row" style="gap:8px"><input class="input mono" readonly value="${linkUrl(l)}" aria-label="Onboarding link"><button class="btn btn-primary" data-copy="${l.token}">${icon('copy')}Copy</button></div>
        <div class="row row-wrap" style="gap:8px">
          <a class="btn btn-sm" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(message(l))}">${icon('message-circle')}WhatsApp</a>
          <a class="btn btn-sm" href="sms:?&body=${encodeURIComponent(message(l))}">${icon('smartphone')}SMS</a>
          <button class="btn btn-sm" data-qr="${l.token}">${icon('qr-code')}QR code</button>
          <a class="btn btn-sm btn-ghost" href="${linkUrl(l)}" target="_blank" rel="noopener">${icon('eye')}Preview</a>
          <span class="grow"></span><button class="btn btn-sm btn-ghost" data-off="${l.token}">${icon('power')}Switch off</button></div>`
        : expired(l) ? '' : html`<div><button class="btn btn-sm" data-on="${l.token}">${icon('power')}Switch back on</button></div>`}
    </div></section>`;
  })}</div>` : empty({ icon: 'link', title: 'No onboarding links yet', text: 'Create one and send it to new residents by WhatsApp or SMS.' }));

  const load = async () => {
    try { links = await api.get('/admin/onboarding-links'); draw(); } catch (e) { mount($('[data-links]', m.el), alert(e.message, 'bad', 'triangle-alert')); }
  };
  const create = () => formModal({
    title: 'Create an onboarding link', size: 'sm', submitLabel: 'Create link',
    values: { avenue: scope || '', expiresDays: '30' },
    fields: [
      { name: 'label', label: 'Name (for you)', placeholder: 'e.g. New owners, December', maxlength: 80 },
      scope ? null : { name: 'avenue', label: 'Avenue', type: 'select', placeholder: 'Any avenue (the resident chooses)', options: avenues.map((a) => [a.id, a.name]) },
      { name: 'house', label: 'House number (optional)', maxlength: 12, hint: 'Only for a link meant for one home. Needs an avenue.' },
      { name: 'expiresDays', label: 'Link works for', type: 'select', options: [['7', '7 days'], ['30', '30 days'], ['90', '90 days'], ['0', 'Until switched off']] },
    ],
    onSubmit: async (v) => {
      if (v.house && !(scope || v.avenue)) throw new Error('Choose the avenue for that house.');
      const l = await api.post('/admin/onboarding-links', { ...v, expiresDays: Number(v.expiresDays) });
      links = [l, ...links]; draw(); toast('Link created. Copy it or send it by WhatsApp.');
    },
  });

  m.el.addEventListener('click', async (e) => {
    if (e.target.closest('[data-create]')) { create(); return; }
    const c = e.target.closest('[data-copy]');
    if (c) { const l = links.find((x) => x.token === c.dataset.copy); try { await navigator.clipboard.writeText(linkUrl(l)); } catch { c.previousElementSibling.select(); document.execCommand('copy'); } toast('Link copied.'); return; }
    const q = e.target.closest('[data-qr]');
    if (q) {
      const l = links.find((x) => x.token === q.dataset.qr);
      const { qrSvg } = await import('../core/qr.js');
      // An <img> of a fixed size: an inline SVG has no width of its own and collapses to nothing in a flex box.
      const src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qrSvg(linkUrl(l), { margin: 2 }))}`;
      const name = `VHR-onboarding-${(l.label || 'link').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;
      openModal({ title: 'Onboarding QR code', size: 'sm', body: html`<div class="qr-box"><img src="${src}" alt="QR code for the onboarding link" width="240" height="240">
        <b>${l.label || 'Resident onboarding'}</b><p class="small muted" style="margin:0">New residents scan this with their phone camera to open the form. Download it to print for the gate or the notice board.</p></div>`,
      foot: html`<button class="btn" data-close>Close</button><span class="spacer"></span><a class="btn btn-primary" href="${src}" download="${name}.svg">${icon('download')}Download</a>` });
      return;
    }
    const off = e.target.closest('[data-off]'); const on = e.target.closest('[data-on]');
    if (off || on) {
      const token = (off || on).dataset.off || (off || on).dataset.on;
      if (off && !(await confirmDialog({ title: 'Switch this link off?', text: 'Anyone who opens it will be told to ask the office for a new one. You can switch it back on later.', confirmLabel: 'Switch off', danger: true }))) return;
      try { const l = await api.patch(`/admin/onboarding-links/${token}`, { enabled: Boolean(on) }); links = links.map((x) => (x.token === token ? { ...x, ...l } : x)); draw(); toast(on ? 'Link switched on.' : 'Link switched off.'); } catch (err) { toastError(err); }
    }
  });
  load();
}
