// The gate, on the gateman's phone. Signed in once with name + phone, the phone stays signed in.
//   /gate/signin  name + phone (gatemen are added by the estate team in Admin → Gatemen)
//   /g/<token>    the link inside every pass QR code: a signed-in gateman lands on the pass straight away,
//                 the estate team lands in the console, anyone else signs in first and then lands on it.
//   /gate         scan a pass, type a gate code, today's expected visitors and who is inside now.
// Opening a pass shows the visitors, the host and the check-in (or check-out) panel: time + initials.
import { html, mount, $, $$, busy } from '../core/dom.js';
import { icon, status, alert, empty } from '../components/ui.js';
import { openModal, confirmDialog } from '../components/modal.js';
import { toast, toastError } from '../components/toast.js';
import { api } from '../services/api.js';
import { session, isGateman, isEstateStaff, isStaff } from '../core/session.js';
import { signInGate, signOutUser } from '../services/auth.js';
import { content, avenueName } from '../services/content.js';
import { fmtDateTime, fmtPhone, initials as initialsOf } from '../core/format.js';
import { themeIcon } from '../core/theme.js';
import { gate as gateLayout } from '../site/gate.js';

const LIVE = ['expected', 'arrived'];
const PURPOSE = { guest: 'Family / friends', delivery: 'Delivery', service: 'Service / repair', domestic: 'Domestic help', event: 'Event / party', other: 'Other' };
const at = (s) => new Date(`${s}:00+03:00`);
const span = (v) => (v.arriveAt ? `${fmtDateTime(at(v.arriveAt))} → ${v.leaveAt?.slice(0, 10) === v.arriveAt.slice(0, 10) ? v.leaveAt.slice(11) : fmtDateTime(at(v.leaveAt))}` : v.date || '');
const hhmm = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(11, 16);
const canGate = () => isGateman() || isEstateStaff();
const safeNext = (n) => (typeof n === 'string' && /^\/(gate|g\/)[\w\-/?=&.%]*$/.test(n) ? n : '/gate');

/** The token inside a scanned QR code (the /g/<token> link, or the bare token). */
export const tokenOf = (text) => { const m = /\/g\/([A-Za-z0-9]{16,32})/.exec(String(text)) || /^([A-Za-z0-9]{16,32})$/.exec(String(text).trim()); return m ? m[1] : ''; };
export const canScan = () => 'BarcodeDetector' in window && Boolean(navigator.mediaDevices?.getUserMedia);

/** Scans a pass QR code with the camera (browsers that read QR codes). Resolves with the token or ''. */
export function scanQr() {
  return new Promise((resolve) => {
    let stream = null; let stop = false; let found = '';
    const m = openModal({ title: 'Scan a visitor pass', size: 'sm', body: html`<div class="scan-box"><video playsinline muted data-video></video><span class="scan-frame" aria-hidden="true"></span></div><p class="small muted center" data-scan-msg>Point the camera at the QR code on the pass.</p>` });
    const end = () => { stop = true; stream?.getTracks().forEach((t) => t.stop()); };
    m.closed.then(() => { end(); resolve(found); });
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        const video = $('[data-video]', m.el); video.srcObject = stream; await video.play();
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        while (!stop) {
          const hit = (await detector.detect(video).catch(() => [])).map((c) => tokenOf(c.rawValue)).find(Boolean);
          if (hit) { found = hit; m.close(); return; }
          await new Promise((r) => { setTimeout(r, 250); });
        }
      } catch { mount($('[data-scan-msg]', m.el), alert('The camera could not be opened. Allow camera access, or type the gate code instead.', 'bad')); }
    })();
  });
}

/** The pass at the gate: who, for whom, valid when, and check in / out with time + initials. Resolves true when it changed. */
export function gatePass(v, avenues = []) {
  return new Promise((resolve) => {
    let changed = false;
    const guests = v.guests?.length ? v.guests : [{ name: v.name, phone: v.phone, vehicle: v.vehicle }];
    const next = v.status === 'expected' ? 'checkin' : v.status === 'arrived' ? 'checkout' : '';
    const m = openModal({
      title: `Pass ${v.code}`, size: 'lg',
      body: html`<div class="gp">
        <div class="gp-head"><span class="gp-code">${v.code}</span><div><b>${guests.length} visitor${guests.length > 1 ? 's' : ''}</b> ${status(v.status)}<br><small class="muted">${span(v)}</small></div></div>
        ${next ? html`<form class="gp-gate" data-gate novalidate>
          <b>${icon(next === 'checkin' ? 'log-in' : 'log-out')}${next === 'checkin' ? 'Check in' : 'Check out'}</b>
          <label><small>Time</small><input class="input" type="time" name="time" value="${hhmm()}" required></label>
          <label><small>Your initials</small><input class="input" name="initials" maxlength="4" value="${initialsOf(session.name).replace("?", "")}" autocapitalize="characters" required></label>
          <button class="btn btn-primary btn-lg" type="submit">${icon('circle-check')}${next === 'checkin' ? 'Let them in' : 'They have left'}</button>
          <div data-gate-msg></div></form>`
          : html`<p class="gp-note">${icon('ban')}${{ left: 'These visitors have already left.', expired: 'This pass has expired. It is not valid any more.', cancelled: 'This pass was cancelled by the host or the estate office.' }[v.status] || 'This pass cannot be used.'}</p>`}
        <dl class="kv"><dt>Host</dt><dd>${v.hostName || '-'}${v.hostPhone ? html` · <a href="tel:${v.hostPhone}">${fmtPhone(v.hostPhone)}</a>` : ''}</dd>
          <dt>No.</dt><dd>${v.house || '-'}${v.avenue ? ` · ${avenueName(avenues, v.avenue)}` : ''}</dd>
          <dt>Purpose</dt><dd>${PURPOSE[v.purpose] || v.purpose || '-'}</dd>${v.note ? html`<dt>Note</dt><dd>${v.note}</dd>` : ''}
          <dt>Signed</dt><dd>${v.signature ? html`<img class="gp-sig" src="${v.signature}" alt="Host signature"><br><small class="muted">${v.signedBy || v.hostName}</small>` : 'Not signed by the host'}</dd>
          ${v.gateIn?.time ? html`<dt>Time in</dt><dd>${v.gateIn.time} · ${v.gateIn.initials}</dd>` : ''}${v.gateOut?.time ? html`<dt>Time out</dt><dd>${v.gateOut.time} · ${v.gateOut.initials}</dd>` : ''}</dl>
        <ol class="gp-guests">${guests.map((g) => html`<li><b>${g.name}</b><small>${[g.idNo && `ID ${g.idNo}`, g.phone && fmtPhone(g.phone), g.vehicle && html`${icon('car')} ${g.vehicle}`].filter(Boolean).map((x, i) => html`${i ? ' · ' : ''}${x}`)}</small></li>`)}</ol>
        ${isEstateStaff() && v.status === 'expected' ? html`<button class="btn btn-ghost btn-sm" data-cancel>${icon('ban')}Cancel this pass</button>` : ''}
      </div>`,
    });
    const done = () => { changed = true; m.close(); };
    m.closed.then(() => resolve(changed));
    const form = $('[data-gate]', m.el);
    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      busy($('button[type=submit]', form), async () => {
        try {
          const r = await api.post(`/gate/visitors/${v.id}/${next}`, { time: form.time.value, initials: form.initials.value });
          toast(next === 'checkin' ? `Checked in at ${r.gateIn.time}.` : `Checked out at ${r.gateOut.time}.`); done();
        } catch (err) { mount($('[data-gate-msg]', form), alert(err.message, 'bad')); }
      });
    });
    $('[data-cancel]', m.el)?.addEventListener('click', async () => {
      if (!await confirmDialog({ title: 'Cancel this pass?', text: 'The gate code and QR code stop working.', confirmLabel: 'Cancel pass', danger: true })) return;
      try { await api.post(`/gate/visitors/${v.id}/cancel`, {}); toast('Pass cancelled.'); done(); } catch (err) { toastError(err); }
    });
  });
}

/** /g/<token>: send whoever scanned the pass to the right place. */
export async function resolve({ params, navigate }) {
  const t = encodeURIComponent(params.token);
  if (canGate()) return navigate(`/gate?pass=${t}`, { replace: true });
  if (isStaff()) return navigate(`/admin/visitors?qr=${t}`, { replace: true });
  return navigate(`/gate/signin?next=${encodeURIComponent(`/g/${params.token}`)}`, { replace: true });
}

/** /gate/signin: name + phone. */
export async function signin({ el, query, navigate }) {
  if (canGate()) { navigate(safeNext(query.next), { replace: true }); return; }
  mount(el, gateLayout({
    headline: 'The gate, on your phone.',
    copy: 'Scan a visitor’s pass or type their gate code, then check them in and out with the time and your initials.',
    points: [['qr-code', 'Scan the QR code on the pass'], ['log-in', 'Check visitors in and out'], ['users', 'See who is expected and who is inside']],
    title: 'Gate sign-in',
    lede: 'For the estate’s gatemen. Use your name and the phone number the estate office registered.',
    body: html`<div data-note></div>
      <form novalidate class="stack mt">
        <label class="field"><span class="label">Your name</span><input class="input" name="name" autocomplete="name" maxlength="80" required></label>
        <label class="field"><span class="label">Phone number</span><input class="input" name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="07XX XXX XXX" maxlength="16" required></label>
        <button class="btn btn-primary btn-lg btn-block" type="submit">${icon('log-in')}Open the gate app</button></form>
      <p class="gate-switch small">${icon('shield-check')}Not registered? Ask the estate office to add you as a gateman.</p>`,
  }));
  const form = $('form', el);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!form.name.value.trim() || !form.phone.value.trim()) { mount($('[data-note]', el), alert('Enter your name and phone number.', 'bad')); return; }
    busy($('button[type=submit]', form), async () => {
      try { await signInGate(form.name.value, form.phone.value); navigate(safeNext(query.next), { replace: true }); } catch (err) { mount($('[data-note]', el), alert(err.message, 'bad', 'circle-x')); }
    });
  });
}

/** /gate: the gate app. */
export default async function gateApp({ el, query, navigate }) {
  if (!canGate()) {
    if (!session.user) { navigate(`/gate/signin?next=${encodeURIComponent(location.pathname + location.search)}`, { replace: true }); return undefined; }
    mount(el, html`<div class="ga-shell"><main class="ga-main">${empty({ icon: 'shield', title: 'This page is for the gate', text: 'Sign in with a gateman account to check visitors in and out.', action: html`<button class="btn" data-out>${icon('log-out')}Sign out</button>` })}</main></div>`);
    $('[data-out]', el).addEventListener('click', async () => { await signOutUser(); navigate('/gate/signin'); });
    return undefined;
  }
  const { avenues = [] } = await content().catch(() => ({}));
  let rows = []; let tab = 'expected'; let timer = 0;
  mount(el, html`<div class="ga-shell">
    <header class="ga-top">
      <a class="ga-brand" href="/gate"><img src="/assets/brand/mark.png" alt="" width="34" height="34"><div><b>GATE</b><small>Vigilance Homes</small></div></a>
      <span class="grow"></span>
      <button class="icon-btn" data-theme-toggle aria-label="Switch theme">${icon(themeIcon())}</button>
      <button class="ga-me" data-menu aria-label="Account"><span>${initialsOf(session.name)}</span></button>
      <div class="ga-menu" data-menu-box hidden><b>${session.name}</b><small>${isGateman() ? 'Gateman' : 'Estate office'}</small>${isGateman() ? '' : html`<a class="btn btn-sm" href="/admin/visitors">${icon('layout-dashboard')}Console</a>`}<button class="btn btn-sm btn-ghost" data-out>${icon('log-out')}Sign out</button></div>
    </header>
    <main class="ga-main">
      <section class="ga-hero">
        <span class="ga-hello">Hello ${String(session.name).split(' ')[0]}</span>
        <h1>Who’s at the gate?</h1>
        ${canScan() ? html`<button class="btn btn-primary btn-lg ga-scan" data-scan>${icon('qr-code')}Scan the visitor’s QR code</button>` : html`<p class="ga-tip">${icon('qr-code')}<span>Scan the QR code on the visitor’s pass with your phone camera. It opens here.</span></p>`}
        <form class="ga-code" data-code novalidate>
          <input class="input" name="code" inputmode="numeric" maxlength="6" placeholder="Gate code" autocomplete="off" aria-label="6-digit gate code">
          <button class="btn btn-lg" type="submit">${icon('search')}Find</button>
        </form>
        <div data-msg></div>
      </section>
      <section>
        <div class="ga-tabs" role="tablist"><button data-tab="expected" class="on">Expected today <em data-n="expected"></em></button><button data-tab="inside">Inside now <em data-n="inside"></em></button></div>
        <div data-rows><div class="loading"><div class="spinner"></div></div></div>
      </section>
    </main>
  </div>`);

  const today = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
  const lists = () => ({
    expected: rows.filter((v) => v.status === 'expected' && v.date <= today() && (v.until || v.date) >= today()).sort((a, b) => String(a.arriveAt).localeCompare(String(b.arriveAt))),
    inside: rows.filter((v) => v.status === 'arrived').sort((a, b) => String(b.gateIn?.time || '').localeCompare(String(a.gateIn?.time || ''))),
  });
  const draw = () => {
    const l = lists();
    $$('[data-n]', el).forEach((n) => { n.textContent = l[n.dataset.n].length || ''; });
    $$('[data-tab]', el).forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    const list = l[tab];
    mount($('[data-rows]', el), list.length ? html`<div class="ga-cards">${list.map((v, i) => html`<button class="ga-card" data-open="${v.id}" style="--i:${Math.min(i, 10)}">
        <span class="gc-code">${v.code}</span>
        <span class="gc-main"><b>${v.name}</b><small>${v.hostName} · No. ${v.house}${v.avenue ? `, ${avenueName(avenues, v.avenue)}` : ''}</small><small>${icon('clock')}${tab === 'inside' && v.gateIn?.time ? `In at ${v.gateIn.time} (${v.gateIn.initials})` : span(v)}</small></span>
        <span class="gc-go">${icon('chevron-right')}</span>
      </button>`)}</div>`
      : html`<div class="ga-empty">${icon(tab === 'expected' ? 'calendar-check' : 'users-round')}<p>${tab === 'expected' ? 'No more visitors expected today.' : 'No visitors inside right now.'}</p></div>`);
  };
  const load = async () => { try { rows = (await api.get('/gate/visitors')).passes; draw(); } catch (e) { mount($('[data-rows]', el), alert(e.message, 'bad')); } };
  const open = (v) => v && gatePass(v, avenues).then((changed) => { if (changed) load(); });
  const openToken = async (t) => { try { open(await api.get(`/gate/visitors/qr/${encodeURIComponent(t)}`)); } catch (e) { mount($('[data-msg]', el), alert(e.message, 'bad')); } };

  $('[data-code]', el).addEventListener('submit', (e) => {
    e.preventDefault();
    const code = e.target.code.value.replace(/\D/g, ''); const msg = $('[data-msg]', el);
    if (code.length !== 6) { mount(msg, alert('A gate code has 6 digits.', 'bad')); return; }
    busy($('button[type=submit]', e.target), async () => {
      try {
        const { passes } = await api.get(`/gate/visitors?code=${code}`);
        const v = passes.find((x) => LIVE.includes(x.status)) || passes[passes.length - 1];
        if (!v) { mount(msg, alert(`No pass with gate code ${code}.`, 'bad')); return; }
        mount(msg, ''); e.target.reset(); open(v);
      } catch (err) { mount(msg, alert(err.message, 'bad')); }
    });
  });
  const onClick = async (e) => {
    const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; draw(); return; }
    const o = e.target.closest('[data-open]'); if (o) { open(rows.find((v) => v.id === o.dataset.open)); return; }
    if (e.target.closest('[data-scan]')) { const tk = await scanQr(); if (tk) openToken(tk); return; }
    if (e.target.closest('[data-menu]')) { $('[data-menu-box]', el).hidden = !$('[data-menu-box]', el).hidden; return; }
    if (e.target.closest('[data-out]')) { await signOutUser(); navigate('/gate/signin'); }
  };
  el.addEventListener('click', onClick);

  await load();
  if (query.pass) { history.replaceState({}, '', '/gate'); openToken(query.pass); }
  timer = setInterval(() => { if (document.visibilityState === 'visible' && !document.querySelector('.modal')) load(); }, 60000);
  return () => { clearInterval(timer); el.removeEventListener('click', onClick); };
}
