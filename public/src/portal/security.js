// Security: the devices this resident is signed in on (the portal remembers a device after its first
// SMS code, so it does not ask again). A lost or sold phone can be disabled here: it is signed out at
// once and needs a new SMS code (sent to the resident's own number) before it can open the portal again.
import { html, mount, $, busy } from '../core/dom.js';
import { icon, card, badge, empty, alert } from '../components/ui.js';
import { confirmDialog } from '../components/modal.js';
import { toast, toastError } from '../components/toast.js';
import { api } from '../services/api.js';
import { device } from '../services/device.js';
import { residentSession, signOutUser } from '../services/auth.js';
import { session } from '../core/session.js';
import { fmtDateTime, ago, fmtPhone } from '../core/format.js';
import { navigate } from '../core/router.js';

const kindIcon = (name) => (/iPhone|Android phone/.test(name) ? 'smartphone' : /iPad|tablet/.test(name) ? 'tablet' : 'monitor');
const HOW = { 'sms code': 'with an SMS code', activation: 'with the serial sent by SMS', serial: 'with serial and phone', 'existing session': 'already signed in when devices started being kept' };

export default async function security({ el }) {
  let list = null;
  mount(el, html`
    <div class="page-head"><div><h1><span class="page-icon">${icon('shield-check')}</span>Security</h1><p class="lede">Phones and computers where your portal is open. Disable any you do not recognise, or one that was lost.</p></div></div>
    <div class="grid grid-side">
      <div data-list><div class="loading"><div class="spinner"></div></div></div>
      <div class="stack">
        ${card({ title: 'How sign-in works', icon: 'key-round', body: html`
          <ul class="sec-how">
            <li>${icon('message-square')}<span>The first time you sign in on a phone or computer, we text a <b>6-digit code</b> to ${session.resident?.phone ? html`<b class="nowrap">${fmtPhone(session.resident.phone)}</b>` : 'your number'}.</span></li>
            <li>${icon('smartphone')}<span>After that the device is <b>remembered</b>: no more codes on it.</span></li>
            <li>${icon('ban')}<span><b>Disable</b> a device and it is signed out straight away. It needs a new code, sent only to your phone, to get back in.</span></li>
          </ul>` })}
        ${card({ title: 'Lost your phone with your SIM?', icon: 'triangle-alert', body: html`<p class="small">Disable it here from any other device, then ask your avenue admin to move your account to your new number.</p>` })}
      </div>
    </div>`);
  const box = $('[data-list]', el);

  const draw = () => {
    if (!list.length) { mount(box, empty({ icon: 'smartphone', title: 'No devices yet', text: 'Devices appear here after you sign in on them.' })); return; }
    const active = list.filter((d) => !d.revokedAt); const off = list.filter((d) => d.revokedAt);
    mount(box, html`
      ${card({ title: `Signed-in devices (${active.length})`, icon: 'smartphone', flush: true, body: html`<div class="dev-list">${active.map((d) => html`
        <div class="dev-row ${d.current ? 'is-current' : ''}">
          <span class="dev-ic">${icon(kindIcon(d.name))}</span>
          <div class="dev-main"><b>${d.name}</b>${d.current ? badge('This device', 'ok') : ''}
            <small>${d.where ? html`${icon('map-pin')} ${d.where} · ` : ''}Active ${ago(d.lastAt)}</small>
            <small class="muted">First signed in ${fmtDateTime(d.firstAt)}${HOW[d.via] ? ` ${HOW[d.via]}` : ''}</small></div>
          <button class="btn btn-sm btn-danger" data-off="${d.id}">${icon('ban')}${d.current ? 'Sign out & disable' : 'Disable'}</button>
        </div>`)}</div>` })}
      ${off.length ? card({ title: `Disabled devices (${off.length})`, icon: 'ban', flush: true, body: html`<div class="dev-list">${off.map((d) => html`
        <div class="dev-row is-off">
          <span class="dev-ic">${icon(kindIcon(d.name))}</span>
          <div class="dev-main"><b>${d.name}</b>${badge('Disabled', 'bad')}<small>Disabled ${fmtDateTime(d.revokedAt)}${d.where ? ` · last seen in ${d.where}` : ''}</small></div>
          <button class="btn btn-sm" data-forget="${d.id}">${icon('trash-2')}Remove</button>
        </div>`)}</div>` }) : ''}`);
  };

  const load = async () => {
    try { list = (await api.post('/portal/devices', { device: device() })).devices; draw(); }
    catch (e) { mount(box, alert(e.message, 'bad', 'circle-x')); }
  };

  el.addEventListener('click', async (e) => {
    const off = e.target.closest('[data-off]');
    if (off) {
      const d = list.find((x) => x.id === off.dataset.off); if (!d) return;
      const ok = await confirmDialog({ title: d.current ? 'Sign out and disable this device?' : `Disable ${d.name}?`, text: d.current ? 'You will be signed out here. Signing in again on this device will need a new SMS code.' : `${d.name} is signed out straight away and needs a new SMS code, sent only to your phone, to open your portal again.`, confirmLabel: 'Disable device', danger: true });
      if (!ok) return;
      busy(off, async () => {
        try {
          const r = await api.post(`/portal/devices/${d.id}/revoke`, { device: device() });
          if (r.signedOut) { try { localStorage.removeItem('vhr.resident'); } catch { /* */ } await signOutUser(); navigate('/signin'); return; }
          if (r.token) await residentSession(r.token, true); // this device stays signed in with a fresh session
          toast(`${d.name} disabled and signed out.`);
          await load();
        } catch (err) { toastError(err); }
      }, 'Disabling');
      return;
    }
    const fg = e.target.closest('[data-forget]');
    if (fg) busy(fg, async () => { try { await api.post(`/portal/devices/${fg.dataset.forget}/forget`, {}); await load(); } catch (err) { toastError(err); } });
  });
  load();
}
