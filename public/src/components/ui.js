// Small presentational building blocks shared by every module.
import { html, raw } from '../core/dom.js';
import { ICONS as BASE } from '../core/icon-data.js';
import { EXTRA } from '../core/icon-extra.js';
import { initials, label } from '../core/format.js';

export const ICONS = { ...BASE, ...EXTRA };
export const icon = (name, cls = '') =>
  raw(`<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ICONS.info || ''}</svg>`);

const TONES = {
  ok: ['paid', 'confirmed', 'approved', 'active', 'done', 'resolved', 'completed', 'closed', 'published', 'collected', 'present', 'valid', 'operational', 'on_duty'],
  warn: ['pending', 'returned', 'new', 'open', 'partial', 'draft', 'scheduled', 'in_progress', 'expiring', 'planned', 'acknowledged', 'maintenance'],
  bad: ['unpaid', 'overdue', 'declined', 'rejected', 'escalated', 'missed', 'inactive', 'deactivated', 'expired', 'critical', 'high', 'faulty', 'cancelled'],
  info: ['assigned', 'reviewing', 'medium', 'ongoing', 'on_hold', 'low'],
};
const toneOf = (status) => Object.keys(TONES).find((t) => TONES[t].includes(status)) || 'mute';

export const badge = (text, tone = 'mute') => html`<span class="badge tone-${tone}">${text}</span>`;
export const status = (value, text) => (value ? badge(text || label(value), toneOf(value)) : '');
export const avatar = (name, cls = '', photo = '') => html`<span class="avatar ${cls}">${photo ? html`<img src="${photo}" alt="" loading="lazy">` : initials(name)}</span>`;
export const spinner = () => html`<div class="loading"><div class="spinner"></div></div>`;

export const pageHead = ({ title, lede, icon: i, actions }) => html`
  <div class="page-head">
    <div>
      <h1>${i ? html`<span class="page-icon">${icon(i)}</span>` : ''}${title}</h1>
      ${lede ? html`<p class="lede">${lede}</p>` : ''}
    </div>
    ${actions ? html`<div class="row row-wrap">${actions}</div>` : ''}
  </div>`;

export const stat = ({ label: l, value, icon: i, hint, tone = '', href }) => html`
  <${raw(href ? 'a' : 'div')} class="stat ${tone ? `tone-${tone}` : ''} ${href ? 'card-hover' : ''}" ${href ? raw(`href="${href}" style="color:inherit"`) : ''}>
    <div class="stat-label">${i ? icon(i) : ''}${l}</div>
    <div class="stat-value">${value}</div>
    ${hint ? html`<div class="stat-hint">${hint}</div>` : ''}
  </${raw(href ? 'a' : 'div')}>`;

export const empty = ({ icon: i = 'folder-open', title, text, action }) => html`
  <div class="empty">
    <div class="empty-icon">${icon(i)}</div>
    <h3>${title}</h3>
    ${text ? html`<p>${text}</p>` : ''}
    ${action || ''}
  </div>`;

export const card = ({ title, icon: i, actions, body, flush = false, cls = '' }) => html`
  <section class="card ${flush ? 'card-flush' : ''} ${cls}">
    ${title ? html`<div class="card-head"><h3>${i ? icon(i) : ''}${title}</h3>${actions ? html`<div class="row">${actions}</div>` : ''}</div>` : ''}
    <div class="card-body">${body}</div>
  </section>`;

export const kv = (pairs) => html`<dl class="kv">${pairs.filter(Boolean).map(([k, v]) => html`<dt>${k}</dt><dd>${v === '' || v === null || v === undefined ? '-' : v}</dd>`)}</dl>`;

export const alert = (text, tone = 'info', i = 'info') => html`<div class="alert tone-${tone}">${icon(i)}<div>${text}</div></div>`;

export const tabs = (items, active) => html`
  <div class="tabs" role="tablist">
    ${items.map(([id, text, n]) => html`<button class="tab ${id === active ? 'active' : ''}" data-tab="${id}" role="tab">${text}${n !== undefined ? html`<span class="count">${n}</span>` : ''}</button>`)}
  </div>`;

export const bars = (rows, format = (v) => v) => {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return html`<div class="bars">${rows.map((r) => html`
    <div class="bar-row"><span class="truncate">${r.label}</span>
      <div class="bar-track"><div class="bar-fill" style="width:${Math.round((r.value / max) * 100)}%"></div></div>
      <span class="strong mono">${format(r.value)}</span></div>`)}</div>`;
};

export const options = (list, selected, placeholder) => html`
  ${placeholder !== undefined ? html`<option value="">${placeholder}</option>` : ''}
  ${list.map((o) => { const [v, t] = Array.isArray(o) ? o : [o, label(o)]; return html`<option value="${v}" ${String(v) === String(selected ?? '') ? raw('selected') : ''}>${t}</option>`; })}`;
