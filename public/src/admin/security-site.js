// /admin/site-security: administrators control the doors into the system. The setup page creates the
// very first administrator and locks itself afterwards; here it can be checked, kept locked, or (rarely,
// with a warning) reopened. Also lists who can sign in and the recent security activity.
import { html, mount, $, busy } from '../core/dom.js';
import { icon, card, pageHead, badge, empty } from '../components/ui.js';
import { confirmDialog } from '../components/modal.js';
import { toast, toastError } from '../components/toast.js';
import * as db from '../services/db.js';
import { api } from '../services/api.js';
import { fmtDateTime } from '../core/format.js';

const SETUP = {
  key: 'setupDisabled', icon: 'lock', title: 'Setup page (/setup)',
  text: 'The setup page creates the very first administrator, the ten avenues and the chat groups. Once the estate is running it is no longer needed, and leaving it open gives attackers a door to try. Keep it disabled: the page then shows "not available" and the server refuses any setup attempt.',
  onLabel: 'Disabled (recommended)', offLabel: 'Enabled', disableText: 'Disable setup', enableText: 'Enable setup',
  warnEnable: 'Re-enabling the setup page reopens a door for creating an administrator. The setup secret is still required and setup refuses to run twice, but only do this if your developer asks you to.',
};

// Finance → Opening balances: once Finance locks them they are read-only (dark) everywhere. Unlocking is
// only here, for an administrator, when a correction is genuinely needed; lock them again afterwards.
const OPENING = {
  key: 'openingLocked', icon: 'lock', title: 'Opening balances (Finance)',
  text: 'The balances each household brought into the books. While locked, the Opening balances page is read-only with its figures still visible, and nobody can change, add or remove a brought-forward bill. Unlock only to make a correction, then lock again. Each year after the first carries its closing balances forward by itself.',
  onLabel: 'Locked (read-only)', offLabel: 'Editing enabled', disableText: 'Disable editing (lock)', enableText: 'Enable editing (unlock)',
  warnEnable: 'Unlocking lets Finance and the estate team change opening balances and brought-forward bills again. Every change is recorded in the activity log with a reason. Lock them again as soon as the correction is made.',
};
const SWITCHES = [SETUP, OPENING];

export default async function siteSecurity({ el }) {
  const root = el.appendChild(document.createElement('div'));
  mount(root, html`${pageHead({ title: 'Site security', icon: 'shield-check', lede: 'Control the doors into the estate system. Every change here is recorded in the activity log.' })}<div data-body><div class="loading"><div class="spinner"></div></div></div>`);
  const body = $('[data-body]', root);

  const render = (sec, team, events) => {
    const active = team.filter((m) => m.active !== false);
    const admins = active.filter((m) => m.role === 'admin');
    const locked = sec.setupDisabled === true;
    const score = [locked, admins.length <= 3].filter(Boolean).length;
    mount(body, html`
      <div class="welcome sec-banner ${locked ? '' : 'warn'}">
        <div><h2>${locked ? 'The system is locked down' : 'Action recommended'}</h2>
          <p>${locked ? 'The setup page is disabled. Team accounts sign in with administrator-issued passwords only; residents sign in with their serial and phone.' : 'The setup page is open. Disable it below so nobody can try to create an administrator.'}</p></div>
        <span class="sec-score">${icon(locked ? 'shield-check' : 'shield-alert')}<b>${score}/2</b><small>checks passed</small></span>
      </div>
      <div class="stack">
        ${SWITCHES.map((S) => { const on = sec[S.key] === true; return html`<section class="card sec-switch">
          <div class="card-body row" style="align-items:flex-start;gap:16px">
            <span class="page-icon">${icon(S.icon)}</span>
            <div class="grow"><h3 style="font-size:1rem">${S.title} ${on ? badge(S.onLabel, 'ok') : badge(S.offLabel, S === OPENING ? 'warn' : 'bad')}</h3><p class="small muted" style="margin-top:6px;max-width:80ch">${S.text}</p>
              ${S === OPENING && sec.openingLockedBy ? html`<p class="tiny muted">${on ? 'Locked' : 'Unlocked'} by ${sec.openingLockedBy} · ${fmtDateTime(sec.openingLockedAt)} · <a href="/admin/opening-balances">Open the opening balances</a></p>` : ''}</div>
            <button class="btn ${on ? '' : 'btn-primary'}" data-switch="${S.key}" data-to="${on ? '' : '1'}">${on ? S.enableText : S.disableText}</button>
          </div>
        </section>`; })}
        <div class="grid grid-2">
          ${card({ title: 'Who can sign in to the console', icon: 'users-round', actions: html`<a class="btn btn-sm" href="/admin/team">Manage team</a>`, body: html`
            <ul class="sec-list">
              <li>${icon('shield-check')}<span><b>${admins.length}</b> active administrator${admins.length === 1 ? '' : 's'} ${admins.length > 3 ? badge('Consider fewer', 'warn') : ''}</span></li>
              <li>${icon('users')}<span><b>${active.filter((m) => m.role === 'staff').length}</b> estate officials</span></li>
              <li>${icon('trees')}<span><b>${active.filter((m) => m.role === 'avenue_admin').length}</b> avenue admins (their own avenue only)</span></li>
              <li>${icon('user-x')}<span><b>${team.length - active.length}</b> deactivated account${team.length - active.length === 1 ? '' : 's'}</span></li>
              <li>${icon('key-round')}<span>Team passwords are issued and reset by administrators only</span></li>
              <li>${icon('timer')}<span>Team sessions end when the browser closes and after 30 minutes without activity</span></li>
              <li>${icon('fingerprint')}<span>Residents can never get console rights: their serial sign-in is a separate kind of session</span></li>
            </ul>` })}
          ${card({ title: 'Recent security activity', icon: 'history', flush: true, actions: html`<a class="btn btn-sm" href="/admin/activity">Full log</a>`,
            body: events.length ? events.map((x) => html`<div class="list-item"><div class="grow"><b class="small">${x.summary}</b><div class="tiny muted">${x.actorName} · ${fmtDateTime(x.at)}</div></div></div>`) : empty({ icon: 'history', title: 'Nothing yet' }) })}
        </div>
        <p class="tiny muted">${sec.updatedBy ? `Last changed by ${sec.updatedBy} · ${fmtDateTime(sec.updatedAt)}` : 'These settings have not been changed yet.'} Also protected by the server: rate limits on public forms, strict security headers, and Firestore rules that keep every private record private.</p>
      </div>`);
  };

  const load = async () => {
    const [sec, team, logs] = await Promise.all([
      db.get('settings', 'security').catch(() => null),
      db.list('team').catch(() => []),
      db.list('audit_logs', { orderBy: ['at', 'desc'], limit: 120 }).catch(() => []),
    ]);
    const events = logs.filter((x) => x.collection === 'team' || (x.collection === 'settings' && x.docId === 'security') || x.action === 'bootstrap').slice(0, 8);
    render(sec || { setupDisabled: false }, team, events);
  };

  root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-switch]');
    if (!b) return;
    const S = SWITCHES.find((x) => x.key === b.dataset.switch) || SETUP;
    const value = b.dataset.to === '1';
    if (!value && !await confirmDialog({ title: `${S.enableText}?`, text: S.warnEnable, confirmLabel: S.enableText, danger: true })) return;
    busy(b, async () => {
      try {
        await api.post('/admin/security', { [S.key]: value });
        toast(S === OPENING ? `Opening balances ${value ? 'locked' : 'unlocked for editing'}.` : `Setup page ${value ? 'disabled' : 'enabled'}.`);
        await load();
      } catch (err) { toastError(err); }
    });
  });
  await load();
}
