// Estate settings: name and contacts, levies, M-Pesa paybill, homepage text and the site banner.
import { html, mount, $ } from '../core/dom.js';
import { icon, pageHead, card } from '../components/ui.js';
import { renderFields, readForm, bindForm } from '../components/form.js';
import { toast, toastError } from '../components/toast.js';
import * as db from '../services/db.js';
import { content, invalidate } from '../services/content.js';
import { busy } from '../core/dom.js';

const FIELDS = [
  { type: 'section', label: 'The estate' },
  { name: 'name', label: 'Estate name', required: true, span: 6 }, { name: 'tagline', label: 'Tagline', span: 6 },
  { name: 'email', label: 'Office email', type: 'email', span: 4 }, { name: 'phone', label: 'Office phone', span: 4 }, { name: 'security', label: 'Security phone (24/7)', span: 4 },
  { name: 'location', label: 'Location', span: 6 }, { name: 'motto', label: 'Motto', span: 6 },
  { type: 'section', label: 'Levies' },
  { name: 'levies.estate', label: 'Estate levy per month (KES)', type: 'number', min: 0, span: 6 }, { name: 'levies.dueDay', label: 'Due day of the month', type: 'number', min: 1, max: 28, span: 6, hint: 'Avenue levies are set per avenue (Console → Avenues, or Payments → Avenue levy & payment details).' },
  { type: 'section', label: 'Payments' },
  { name: 'payInfo', label: 'Estate payment details every resident sees', type: 'textarea', rows: 3, span: 12, placeholder: 'Monthly Estate kitty (Security & Road Maintenance): Ksh 1,000. Vigilance Homes Residents Association: Paybill No. …, Account No. …' },
  { name: 'mpesa.stk', label: 'M-Pesa integration is ON (automatic prompt)', type: 'checkbox', span: 12, hint: 'Leave OFF while payments are manual: residents then submit their M-Pesa message or code and the admins confirm. Switch ON only once the MPESA_* secrets are configured on the server.' },
  { name: 'paybill.number', label: 'Paybill / till number', span: 4 },
  { name: 'bank.name', label: 'Estate bank', span: 4 }, { name: 'bank.accountName', label: 'Account name', span: 4 },
  { name: 'bank.account', label: 'Account number', span: 4 }, { name: 'bank.branch', label: 'Branch', span: 4 },
  { type: 'section', label: 'Website' },
  { name: 'hero.eyebrow', label: 'Hero eyebrow', span: 6 }, { name: 'hero.title', label: 'Hero title', span: 3 }, { name: 'hero.highlight', label: 'Highlighted words', span: 3 },
  { name: 'hero.text', label: 'Hero text', type: 'textarea', rows: 3 },
  { name: 'announcement.enabled', label: 'Show a banner at the top of the website', type: 'checkbox', span: 4 }, { name: 'announcement.text', label: 'Banner text', span: 8 }, { name: 'announcement.link', label: 'Banner link', span: 12 },
  { name: 'poweredBy.name', label: 'Powered by (footer credit)', span: 6 }, { name: 'poweredBy.url', label: 'Credit link', span: 6 },
];

export default async function settings({ el }) {
  const { estate } = await content();
  mount(el, html`${pageHead({ title: 'Estate settings', icon: 'settings', lede: 'Changes show on the website and in every portal on the next page load.' })}
    ${card({ body: html`<form novalidate>${renderFields(FIELDS, estate)}<button class="btn btn-primary mt" type="submit">${icon('save')}Save settings</button></form>` })}`);
  const form = $('form', el); bindForm(form, FIELDS);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const { values, valid } = readForm(form, FIELDS);
    if (!valid) return;
    busy($('button[type=submit]', form), async () => { try { await db.save('settings', 'estate', values, 'Updated estate settings'); invalidate(); toast('Settings saved.'); } catch (err) { toastError(err); } });
  });
}
