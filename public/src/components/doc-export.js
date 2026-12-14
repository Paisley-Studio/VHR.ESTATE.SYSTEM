// Printable documents without libraries: anything the estate prints (receipts, reports, visitor
// passes) is drawn on A4 canvases with the estate letterhead, then saved as a PDF (JPEG pages written
// by hand), as PNG images, or printed. `exportBar()` gives the three buttons; `bindExport()` wires them.
import { html } from '../core/dom.js';
import { icon } from './ui.js';
import { busy } from '../core/dom.js';

export const W = 1240; export const H = 1754; export const M = 80; // A4 at 150 dpi
export const NAVY = '#01406D'; export const TEAL = '#01B4BA'; export const INK = '#0F2438'; export const MUTED = '#5B6B7B'; export const LINE = '#D5DEE6'; export const RED = '#C62828';
export const FONT = 'Inter, "Segoe UI", Roboto, Arial, sans-serif';
export const font = (ctx, size, weight = 400) => { ctx.font = `${weight} ${size}px ${FONT}`; };
export const fit = (ctx, s, w) => { s = String(s ?? ''); if (ctx.measureText(s).width <= w) return s; while (s && ctx.measureText(`${s}…`).width > w) s = s.slice(0, -1); return `${s}…`; };
export const loadImage = (src) => new Promise((res) => { if (!src) { res(null); return; } const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });

/** A new A4 page with the estate letterhead. Returns { c, ctx, y } where y is the first free line. */
export function letterhead(logo, { title, subtitle = 'Vigilance Homes Residents Association', ref = '', brand = '' }) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d'); ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = NAVY; ctx.fillRect(0, 0, W, 250);
  ctx.fillStyle = TEAL; ctx.fillRect(0, 250, W, 8);
  if (logo) ctx.drawImage(logo, M - 10, 32, 417, 187);
  else if (brand) { ctx.fillStyle = '#fff'; font(ctx, 46, 800); ctx.fillText(fit(ctx, brand, 470), M, 118); font(ctx, 22, 600); ctx.fillStyle = '#BFE9EC'; ctx.fillText('Estate management system', M, 158); }
  ctx.textAlign = 'right'; ctx.fillStyle = '#fff'; font(ctx, title.length > 18 ? 44 : 54, 800); ctx.fillText(fit(ctx, title.toUpperCase(), 640), W - M, 112);
  font(ctx, 26, 500); ctx.fillStyle = '#BFE9EC'; ctx.fillText(fit(ctx, subtitle, 640), W - M, 156);
  if (ref) { font(ctx, 24, 600); ctx.fillStyle = '#fff'; ctx.fillText(fit(ctx, ref, 640), W - M, 200); }
  ctx.textAlign = 'left';
  ctx.fillStyle = NAVY; ctx.fillRect(0, H - 36, W, 36);
  return { c, ctx, y: 300 };
}

const cellText = (v) => (v && typeof v === 'object' ? v.t : v);
function drawCell(ctx, v, x, w, y, align, base = {}) {
  const o = v && typeof v === 'object' ? v : {};
  font(ctx, o.size || base.size || 23, o.bold || base.bold ? 700 : 500);
  ctx.fillStyle = o.color || base.color || INK;
  const s = fit(ctx, cellText(v) ?? '', w - 24);
  if (align === 'right') { ctx.textAlign = 'right'; ctx.fillText(s, x + w - 12, y); ctx.textAlign = 'left'; } else ctx.fillText(s, x + 12, y);
}

/**
 * Draws a document as A4 pages.
 * spec: { title, subtitle?, ref?, meta?: [[label, value]], intro?: string,
 *         table?: { cols: [{ label, w, align }], rows: [[cell]], foot?: [cell] }   cell: string | { t, color, bold }
 *         notes?: [string], stamp?: string, footer?: string }
 */
export async function drawDocument(spec) {
  await document.fonts?.ready;
  const logo = spec.logo === false ? null : await loadImage(spec.logo || '/assets/brand/logo.png');
  const pages = [];
  const footer = spec.footer || 'Vigilance Homes Residents Association · Serene & secure living';
  const finish = (pg) => { font(pg.ctx, 19, 500); pg.ctx.fillStyle = MUTED; pg.ctx.fillText(fit(pg.ctx, footer, W - 2 * M - 160), M, H - 60); pages.push(pg); };
  let pg = letterhead(logo, spec);

  if (spec.meta?.length) {
    const cw = (W - 2 * M) / 2;
    spec.meta.filter(Boolean).forEach(([k, v], i) => {
      const x = M + (i % 2) * cw; const y = pg.y + Math.floor(i / 2) * 78;
      font(pg.ctx, 19, 700); pg.ctx.fillStyle = MUTED; pg.ctx.fillText(String(k).toUpperCase(), x, y + 20);
      font(pg.ctx, 27, 600); pg.ctx.fillStyle = INK; pg.ctx.fillText(fit(pg.ctx, v ?? '-', cw - 30), x, y + 56);
    });
    pg.y += Math.ceil(spec.meta.filter(Boolean).length / 2) * 78 + 20;
  }
  if (spec.intro) { font(pg.ctx, 22, 500); pg.ctx.fillStyle = MUTED; pg.ctx.fillText(fit(pg.ctx, spec.intro, W - 2 * M), M, pg.y + 10); pg.y += 40; }

  const t = spec.table;
  if (t) {
    const total = t.cols.reduce((s, c) => s + (c.w || 1), 0);
    const xs = []; let x = M; t.cols.forEach((c) => { xs.push(x); x += ((c.w || 1) / total) * (W - 2 * M); });
    const ws = t.cols.map((c) => ((c.w || 1) / total) * (W - 2 * M));
    const head = () => {
      pg.ctx.fillStyle = NAVY; pg.ctx.fillRect(M, pg.y, W - 2 * M, 54);
      t.cols.forEach((c, i) => drawCell(pg.ctx, { t: c.label, color: '#fff', bold: true, size: 19 }, xs[i], ws[i], pg.y + 35, c.align));
      pg.y += 54;
    };
    const ROW = 46; const LIMIT = H - 170;
    head();
    t.rows.forEach((r, n) => {
      if (pg.y + ROW > LIMIT) { finish(pg); pg = letterhead(logo, { ...spec, ref: `${spec.ref ? `${spec.ref} · ` : ''}continued` }); head(); }
      if (n % 2) { pg.ctx.fillStyle = '#F3F7FA'; pg.ctx.fillRect(M, pg.y, W - 2 * M, ROW); }
      r.forEach((v, i) => drawCell(pg.ctx, v, xs[i], ws[i], pg.y + 31, t.cols[i].align));
      pg.y += ROW;
    });
    if (t.foot) {
      if (pg.y + 56 > LIMIT) { finish(pg); pg = letterhead(logo, spec); }
      pg.ctx.fillStyle = '#E6F7F8'; pg.ctx.fillRect(M, pg.y, W - 2 * M, 56);
      pg.ctx.fillStyle = NAVY; pg.ctx.fillRect(M, pg.y, W - 2 * M, 3);
      t.foot.forEach((v, i) => drawCell(pg.ctx, v, xs[i], ws[i], pg.y + 37, t.cols[i].align, { bold: true }));
      pg.y += 56;
    }
    pg.y += 24;
  }
  const notes = (spec.notes || []).filter(Boolean);
  if (notes.length) {
    if (pg.y + notes.length * 32 + 20 > H - 170) { finish(pg); pg = letterhead(logo, spec); }
    font(pg.ctx, 21, 500); pg.ctx.fillStyle = MUTED;
    notes.forEach((l) => { pg.ctx.fillText(fit(pg.ctx, l, W - 2 * M), M, pg.y + 16); pg.y += 32; });
  }
  if (spec.stamp) {
    const ctx = pg.ctx; ctx.save(); ctx.translate(W - M - 170, Math.min(pg.y + 110, H - 260)); ctx.rotate(-0.2);
    ctx.strokeStyle = '#1E8E5A'; ctx.lineWidth = 7; ctx.strokeRect(-150, -62, 300, 124);
    font(ctx, 76, 800); ctx.fillStyle = '#1E8E5A'; ctx.textAlign = 'center'; ctx.fillText(spec.stamp, 0, 28); ctx.restore();
  }
  finish(pg);
  if (pages.length > 1) pages.forEach((p, i) => { font(p.ctx, 19, 600); p.ctx.fillStyle = MUTED; p.ctx.textAlign = 'right'; p.ctx.fillText(`Page ${i + 1} of ${pages.length}`, W - M, H - 60); p.ctx.textAlign = 'left'; });
  return pages.map((p) => p.c);
}

const bytesOf = (dataUrl) => { const b = atob(dataUrl.split(',')[1]); const a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; };

/** A PDF with each canvas as one A4 page (JPEG). */
export function toPdf(canvases) {
  const enc = new TextEncoder(); const parts = []; const offsets = []; let len = 0;
  const push = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  push('%PDF-1.4\n'); push(new Uint8Array([37, 226, 227, 207, 211, 10]));
  const n = canvases.length; const total = 2 + 3 * n;
  const kids = canvases.map((_, i) => `${3 + 3 * i} 0 R`).join(' ');
  offsets[1] = len; push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  offsets[2] = len; push(`2 0 obj\n<< /Type /Pages /Kids [${kids}] /Count ${n} >>\nendobj\n`);
  canvases.forEach((c, i) => {
    const page = 3 + 3 * i; const content = page + 1; const image = page + 2;
    const jpg = bytesOf(c.toDataURL('image/jpeg', 0.9));
    const draw = 'q 595.28 0 0 841.89 0 0 cm /Im0 Do Q';
    offsets[page] = len; push(`${page} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 ${image} 0 R >> >> /Contents ${content} 0 R >>\nendobj\n`);
    offsets[content] = len; push(`${content} 0 obj\n<< /Length ${draw.length} >>\nstream\n${draw}\nendstream\nendobj\n`);
    offsets[image] = len; push(`${image} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`); push(jpg); push('\nendstream\nendobj\n');
  });
  const xref = len;
  push(`xref\n0 ${total + 1}\n0000000000 65535 f \n${offsets.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
  push(`trailer\n<< /Size ${total + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}

export const toPng = (c) => new Promise((res) => c.toBlob(res, 'image/png'));

export function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = filename; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/** Prints the pages (one A4 sheet each) without leaving the page. */
export function printPages(canvases) {
  document.getElementById('print-pass')?.remove();
  const box = document.createElement('div'); box.id = 'print-pass';
  canvases.forEach((c) => { const i = new Image(); i.src = c.toDataURL('image/png'); i.alt = 'Document page'; box.append(i); });
  document.body.append(box); document.body.classList.add('printing-pass');
  const done = () => { document.body.classList.remove('printing-pass'); box.remove(); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  Promise.all([...box.querySelectorAll('img')].map((i) => i.decode?.().catch(() => {}))).then(() => window.print());
}

/** Saves pages as one PDF, as PNG image(s), or prints them. */
export async function exportPages(kind, pages, name) {
  if (kind === 'pdf') saveBlob(toPdf(pages), `${name}.pdf`);
  if (kind === 'png') for (let i = 0; i < pages.length; i++) saveBlob(await toPng(pages[i]), `${name}${pages.length > 1 ? `-page-${i + 1}` : ''}.png`);
  if (kind === 'print') printPages(pages);
}

/** Print · Download PDF · Download image buttons. */
export const exportBar = (cls = '') => html`<span class="export-bar ${cls}"><button class="btn" type="button" data-export="print">${icon('printer')}Print</button><button class="btn" type="button" data-export="pdf">${icon('file-down')}PDF</button><button class="btn" type="button" data-export="png">${icon('image')}Image</button></span>`;

/** Wires every [data-export] button inside `root`: getDoc() returns { spec, name } (or null). */
export function bindExport(root, getDoc) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-export]'); if (!b || !root.contains(b)) return;
    busy(b, async () => {
      const d = await getDoc(); if (!d) return;
      const pages = await drawDocument(d.spec);
      await exportPages(b.dataset.export, pages, d.name);
    }, b.dataset.export === 'print' ? 'Preparing' : 'Saving');
  });
}
