// My profile: photo (seen by neighbours in the chat and directory), "about", whether to show my phone
// number to neighbours, and my serial / sign-in details.
import { html, mount, $, busy } from '../core/dom.js';
import { icon, card, kv } from '../components/ui.js';
import { toast, toastError } from '../components/toast.js';
import { session } from '../core/session.js';
import * as db from '../services/db.js';
import { api } from '../services/api.js';
import { uploadFile, pickFiles } from '../services/files.js';
import { refreshSession, signOutUser } from '../services/auth.js';
import { content, avenueName } from '../services/content.js';
import { relLabel } from '../config/estate.js';
import { initials, fmtPhone } from '../core/format.js';
import { navigate } from '../core/router.js';

export default async function profile({ el }) {
  const c = await content();
  const draw = () => {
    const p = session.profile || {}; const r = session.resident || {};
    mount(el, html`
      <div class="page-head"><div><h1><span class="page-icon">${icon('user-cog')}</span>My profile</h1><p class="lede">This is how neighbours see you in the avenue chat and directory.</p></div></div>
      <div class="grid grid-side">
        ${card({ title: 'Public profile', icon: 'user-round', body: html`
          <div class="center mb"><span class="photo-edit"><span class="avatar">${p.photo ? html`<img src="${p.photo}" alt="">` : initials(session.name)}</span><button data-photo aria-label="Change photo">${icon('camera')}</button></span></div>
          <div class="form-grid">
            <div class="field span-12"><label>About</label><input class="input" data-about maxlength="140" value="${p.about || ''}" placeholder="e.g. Proud dad of two · Avenue football coach ⚽"></div>
            <div class="field span-12"><label class="check"><input type="checkbox" data-showphone ${p.phonePublic ? 'checked' : ''}><span>Show my phone number to neighbours<br><span class="hint">Off by default. Only people in the estate can see it.</span></span></label></div>
          </div>
          <button class="btn btn-primary mt" data-save>${icon('save')}Save profile</button>` })}
        <div class="stack">
          ${card({ title: 'Sign-in details', icon: 'key-round', body: html`${kv([['Serial number', html`<b class="mono">${session.serial}</b>`], ['Name', session.name], ['Phone', fmtPhone(r.phone)], ['House', `${r.house || '-'} · ${avenueName(c.avenues, session.avenue)}`], ['Relationship', relLabel(r.relationship)]])}
            <p class="tiny muted mt">To change your name or phone number, ask your avenue admin: your serial number is built from them.</p>
            <a class="btn btn-block mt" href="/portal/security">${icon('shield-check')}Security & devices</a>
            <button class="btn btn-block mt" data-out>${icon('log-out')}Sign out of this device</button>` })}
        </div>
      </div>`);
  };
  draw();
  el.addEventListener('click', async (e) => {
    if (e.target.closest('[data-photo]')) {
      const [f] = await pickFiles({ accept: 'image/*' }); if (!f) return;
      try { toast('Uploading…', 'info'); const up = await uploadFile(f, 'profile'); await api.post('/me/profile', { photo: up.url }); await refreshSession(); draw(); toast('Looking good! 📸'); } catch (err) { toastError(err); }
    }
    const s = e.target.closest('[data-save]');
    if (s) busy(s, async () => { try { await api.post('/me/profile', { about: $('[data-about]', el).value, showPhone: $('[data-showphone]', el).checked }); await refreshSession(); toast('Profile saved.'); } catch (err) { toastError(err); } });
    if (e.target.closest('[data-out]')) { await signOutUser(); navigate('/'); }
  });
  void db;
}
