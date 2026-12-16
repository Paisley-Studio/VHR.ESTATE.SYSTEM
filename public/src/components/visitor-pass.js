// The printable visitor gate pass: drawn on a canvas as A4 pages (estate logo, gate code, the times
// the pass is valid, every visitor, the host's signature and a box for the guard), then saved as a
// PDF, as PNG images, shared, or printed. No libraries: the PDF is a few JPEG pages written by hand.
import { fmtPhone } from '../core/format.js';
import { drawQr } from '../core/qr.js';
import { siteOrigin } from '../config/seo.js';

/** The link inside a pass QR code (/g/<token>): opens the pass in the gate app for the gateman who scans it. */
export const gateUrl = (v) => `${siteOrigin()}/g/${v.qr}`;

const W = 1240; const H = 1754; const M = 80; // A4 at 150 dpi
const NAVY = '#01406D'; const TEAL = '#01B4BA'; const INK = '#0F2438'; const MUTED = '#5B6B7B'; const LINE = '#D5DEE6';
const FONT = 'Inter, "Segoe UI", Roboto, Arial, sans-serif';
const PURPOSE = { guest: 'Family / friends', delivery: 'Delivery', service: 'Service / repair', domestic: 'Domestic help', event: 'Event / party', other: 'Other' };

const img = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
const when = (local, short = false) => {
  if (!local) return '-';
  const d = new Date(`${local}:00+03:00`);
  return new Intl.DateTimeFormat('en-KE', { timeZone: 'Africa/Nairobi', ...(short ? {} : { weekday: 'short' }), day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }).format(d);
};
const fit = (ctx, s, w) => { s = String(s ?? ''); if (ctx.measureText(s).width <= w) return s; while (s && ctx.measureText(`${s}…`).width > w) s = s.slice(0, -1); return `${s}…`; };
const font = (ctx, size, weight = 400) => { ctx.font = `${weight} ${size}px ${FONT}`; };

const FIRST_ROWS = 11; const NEXT_ROWS = 19; // rows that fit above the signature block (H - 430)
export const pageCount = (v) => { const n = (v.guests || []).length || 1; return n <= FIRST_ROWS ? 1 : 1 + Math.ceil((n - FIRST_ROWS) / NEXT_ROWS); };

/**
 * Draws the pass. v: the visitor pass; opts: { avenue, signature (data URL or ''), signedBy, signedAt }.
 * Returns an array of canvases, one per A4 page.
 */
export async function drawPass(v, { avenue = '', signature = '', signedBy = '', signedAt = null } = {}) {
  await document.fonts?.ready;
  const [logo, sig] = await Promise.all([img('/assets/brand/logo.png'), signature ? img(signature) : null]);
  const guests = v.guests?.length ? v.guests : [{ name: v.name, phone: v.phone, vehicle: v.vehicle }];
  const pages = pageCount(v); const out = [];
  let g = 0;
  for (let p = 0; p < pages; p++) {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d'); ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);

    // Header: navy band, logo, title.
    ctx.fillStyle = NAVY; ctx.fillRect(0, 0, W, 250);
    ctx.fillStyle = TEAL; ctx.fillRect(0, 250, W, 8);
    if (logo) ctx.drawImage(logo, M - 10, 32, 417, 187);
    ctx.textAlign = 'right'; ctx.fillStyle = '#fff'; font(ctx, 54, 800); ctx.fillText('VISITOR GATE PASS', W - M, 112);
    font(ctx, 26, 500); ctx.fillStyle = '#BFE9EC'; ctx.fillText('Vigilance Homes Residents Association', W - M, 156);
    font(ctx, 24, 600); ctx.fillStyle = '#fff'; ctx.fillText(`Pass No. ${String(v.id || '').slice(-8).toUpperCase()}${pages > 1 ? `  ·  Page ${p + 1} of ${pages}` : ''}`, W - M, 200);
    ctx.textAlign = 'left';

    let y = 300;
    if (p === 0) {
      // Gate code and validity.
      font(ctx, 22, 700); ctx.fillStyle = MUTED; ctx.fillText('GATE CODE', M, y + 22);
      font(ctx, 108, 800); ctx.fillStyle = NAVY; String(v.code || '').split('').forEach((d, i) => ctx.fillText(d, M + i * 82, y + 136));
      ctx.fillStyle = TEAL; ctx.fillRect(M, y + 160, 470, 6);
      // Validity in the middle; the QR code the guard scans on the right.
      const qs = v.qr ? 200 : 0; const bx = 590; const bw = W - M - bx - (qs ? qs + 30 : 0);
      font(ctx, 22, 700); ctx.fillStyle = MUTED; ctx.fillText('ARRIVES FROM', bx, y + 22);
      font(ctx, 28, 700); ctx.fillStyle = INK; ctx.fillText(fit(ctx, when(v.arriveAt, Boolean(qs)), bw), bx, y + 62);
      font(ctx, 22, 700); ctx.fillStyle = MUTED; ctx.fillText('LEAVES BY', bx, y + 112);
      font(ctx, 28, 700); ctx.fillStyle = INK; ctx.fillText(fit(ctx, when(v.leaveAt, Boolean(qs)), bw), bx, y + 152);
      if (qs) {
        const qx = W - M - qs;
        drawQr(ctx, gateUrl(v), qx, y - 12, qs, { dark: NAVY, margin: 2 });
        ctx.textAlign = 'center'; font(ctx, 16, 800); ctx.fillStyle = TEAL; ctx.fillText('SCAN AT THE GATE', qx + qs / 2, y + qs + 8); ctx.textAlign = 'left';
      }
      y += qs ? 236 : 210;

      // Host.
      ctx.fillStyle = LINE; ctx.fillRect(M, y, W - 2 * M, 2); y += 46;
      const cols = [['HOST (RESIDENT)', v.hostName || '-'], ['NO.', `${v.house || '-'}${avenue ? ` · ${avenue}` : ''}`], ['PURPOSE', PURPOSE[v.purpose] || 'Visit']];
      const cw = (W - 2 * M) / 3;
      cols.forEach(([k, val], i) => { font(ctx, 20, 700); ctx.fillStyle = MUTED; ctx.fillText(k, M + i * cw, y); font(ctx, 30, 600); ctx.fillStyle = INK; ctx.fillText(fit(ctx, val, cw - 24), M + i * cw, y + 42); });
      y += 70;
      if (v.hostPhone) { font(ctx, 22, 500); ctx.fillStyle = MUTED; ctx.fillText(`Host phone: ${fmtPhone(v.hostPhone)}`, M, y + 10); }
      if (v.note) { font(ctx, 22, 500); ctx.fillStyle = MUTED; ctx.fillText(fit(ctx, `Note: ${v.note}`, W - 2 * M - (v.hostPhone ? 440 : 0)), M + (v.hostPhone ? 440 : 0), y + 10); }
      y += 44;
    }

    // Visitors table.
    font(ctx, 24, 800); ctx.fillStyle = NAVY; ctx.fillText(`VISITORS (${guests.length})`, M, y + 10); y += 30;
    const col = [M, M + 70, M + 520, M + 780, M + 930]; // #, name, phone, ID, vehicle
    ctx.fillStyle = '#E6F7F8'; ctx.fillRect(M, y, W - 2 * M, 50);
    font(ctx, 20, 700); ctx.fillStyle = NAVY;
    ['#', 'NAME', 'PHONE', 'ID NO.', 'VEHICLE'].forEach((t, i) => ctx.fillText(t, col[i] + 14, y + 33));
    y += 50;
    const rows = p === 0 ? FIRST_ROWS : NEXT_ROWS;
    for (let r = 0; r < rows && g < guests.length; r++, g++) {
      const x = guests[g];
      if (r % 2) { ctx.fillStyle = '#F6F9FB'; ctx.fillRect(M, y, W - 2 * M, 48); }
      font(ctx, 24, 500); ctx.fillStyle = MUTED; ctx.fillText(String(g + 1), col[0] + 14, y + 33);
      font(ctx, 25, 600); ctx.fillStyle = INK; ctx.fillText(fit(ctx, x.name, col[2] - col[1] - 24), col[1] + 14, y + 33);
      font(ctx, 23, 500); ctx.fillText(fit(ctx, x.phone ? fmtPhone(x.phone).replace(/^\+254\s/, '0') : '-', col[3] - col[2] - 20), col[2] + 14, y + 33);
      ctx.fillText(fit(ctx, x.idNo || '-', col[4] - col[3] - 20), col[3] + 14, y + 33);
      ctx.fillText(fit(ctx, x.vehicle || '-', W - M - col[4] - 20), col[4] + 14, y + 33);
      y += 48;
    }
    ctx.fillStyle = LINE; ctx.fillRect(M, y, W - 2 * M, 2);

    // Signatures (every page): host on the left, the gate on the right.
    const sy = H - 400;
    ctx.fillStyle = LINE; ctx.fillRect(M, sy - 30, W - 2 * M, 2);
    font(ctx, 20, 700); ctx.fillStyle = MUTED; ctx.fillText('HOST’S SIGNATURE', M, sy + 10);
    if (sig) { const h = 130; const w = Math.min(500, (sig.width / sig.height) * h); ctx.drawImage(sig, M, sy + 24, w, h); }
    ctx.fillStyle = INK; ctx.fillRect(M, sy + 165, 500, 2);
    font(ctx, 24, 600); ctx.fillStyle = INK; ctx.fillText(fit(ctx, signedBy || v.hostName || '', 500), M, sy + 200);
    font(ctx, 20, 500); ctx.fillStyle = MUTED; ctx.fillText(signedAt ? `Signed ${new Intl.DateTimeFormat('en-KE', { timeZone: 'Africa/Nairobi', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true }).format(new Date(signedAt))}` : 'Not signed', M, sy + 230);

    const gx = 700;
    font(ctx, 20, 700); ctx.fillStyle = MUTED; ctx.fillText('FOR THE GATE', gx, sy + 10);
    font(ctx, 22, 500); ctx.fillStyle = INK;
    // Filled in once the guard checks the visitors in / out (time + initials), otherwise blank lines.
    const gi = v.gateIn || {}; const go = v.gateOut || {};
    [['Time in', sy + 70, gi.time], ['Time out', sy + 130, go.time], ['Guard', sy + 190, [gi.initials, go.initials].filter(Boolean).join(' / ')]].forEach(([t, ly, val]) => {
      font(ctx, 22, 500); ctx.fillStyle = INK; ctx.fillText(t, gx, ly);
      ctx.fillStyle = LINE; ctx.fillRect(gx + 120, ly + 6, W - M - gx - 120, 2);
      if (val) { font(ctx, 26, 700); ctx.fillStyle = NAVY; ctx.fillText(val, gx + 132, ly); }
    });

    // Fine print.
    font(ctx, 19, 500); ctx.fillStyle = MUTED;
    ctx.fillText('Valid only between the times above. Visitors show this pass (or the gate code) and an ID at the gate.', M, H - 110);
    ctx.fillText('The host is responsible for their visitors while in the estate. Issued through the Vigilance Homes resident portal.', M, H - 80);
    ctx.fillStyle = NAVY; ctx.fillRect(0, H - 36, W, 36);
    out.push(c);
  }
  return out;
}

export { toPdf, toPng, saveBlob, printPages } from './doc-export.js';

/** A signature pad on a canvas: finger, stylus or mouse. */
export function signaturePad(canvas, onChange) {
  const ratio = Math.max(1, window.devicePixelRatio || 1);
  // offsetWidth/Height: layout size, unaffected by the modal's opening animation (a CSS transform).
  const size = () => { canvas.width = Math.round((canvas.offsetWidth || 400) * ratio); canvas.height = Math.round((canvas.offsetHeight || 160) * ratio); const ctx = canvas.getContext('2d'); ctx.scale(ratio, ratio); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0B2545'; ctx.lineWidth = 2.6; return ctx; };
  let ctx = size(); let drawing = false; let last = null; let dirty = false;
  const pos = (e) => { const r = canvas.getBoundingClientRect(); const k = (canvas.offsetWidth || r.width) / (r.width || 1); return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k }; };
  let sized = canvas.offsetWidth > 0;
  canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); if (!sized || canvas.width !== Math.round(canvas.offsetWidth * ratio)) { ctx = size(); sized = true; } canvas.setPointerCapture(e.pointerId); drawing = true; last = pos(e); ctx.beginPath(); ctx.arc(last.x, last.y, 1.2, 0, Math.PI * 2); ctx.fillStyle = '#0B2545'; ctx.fill(); });
  canvas.addEventListener('pointermove', (e) => { if (!drawing) return; const p = pos(e); ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke(); last = p; dirty = true; });
  const end = () => { if (!drawing) return; drawing = false; if (dirty) onChange?.(); };
  canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end); canvas.addEventListener('pointerleave', end);
  return {
    get empty() { return !dirty; },
    clear() { ctx = size(); dirty = false; onChange?.(); },
    /** The ink cropped to its bounds, as a PNG data URL (small enough to keep on the pass). */
    toDataURL() {
      const { width: w, height: h } = canvas; const data = canvas.getContext('2d').getImageData(0, 0, w, h).data;
      let x0 = w; let y0 = h; let x1 = 0; let y1 = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 <= x0 || y1 <= y0) return '';
      const pad = 6 * ratio; x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w, x1 + pad); y1 = Math.min(h, y1 + pad);
      const scale = Math.min(1, 600 / (x1 - x0), 220 / (y1 - y0));
      const o = document.createElement('canvas'); o.width = Math.round((x1 - x0) * scale); o.height = Math.round((y1 - y0) * scale);
      o.getContext('2d').drawImage(canvas, x0, y0, x1 - x0, y1 - y0, 0, 0, o.width, o.height);
      return o.toDataURL('image/png');
    },
  };
}
