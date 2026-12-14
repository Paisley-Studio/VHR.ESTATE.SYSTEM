// A small QR code encoder (ISO/IEC 18004): byte mode, error correction level M, versions 1–10
// (up to 213 bytes, plenty for a pass link). No libraries. Level M survives ~15% damage, which suits
// a printed pass or a phone screen with glare at the gate.
//   qrMatrix(text) → { size, get(row, col) → boolean (dark) }
//   qrSvg(text, { margin, dark, light }) → SVG markup string
//   drawQr(ctx, text, x, y, size, { dark, light }) → draws on a canvas, quiet zone included
const CAPS = [ // per version (level M): [ec codewords per block, [blocks, data codewords]...]
  null,
  [10, [1, 16]], [16, [1, 28]], [26, [1, 44]], [18, [2, 32]], [24, [2, 43]],
  [16, [4, 27]], [18, [4, 31]], [22, [2, 38], [2, 39]], [22, [3, 36], [2, 37]], [26, [4, 43], [1, 44]],
];
const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
const EC_M = 0; // format bits for level M

// ── GF(256) arithmetic and Reed–Solomon (generator 0x11D) ──
const mul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z & 0xFF; };
function rsDivisor(degree) {
  const r = new Array(degree).fill(0); r[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < r.length; j++) { r[j] = mul(r[j], root); if (j + 1 < r.length) r[j] ^= r[j + 1]; }
    root = mul(root, 0x02);
  }
  return r;
}
export function rsRemainder(data, degree) {
  const div = rsDivisor(degree); const r = new Array(degree).fill(0);
  for (const b of data) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= mul(c, f); }); }
  return r;
}

const capacity = (v) => { const [, ...groups] = CAPS[v]; return groups.reduce((s, [n, k]) => s + n * k, 0); };
const countBits = (v) => (v < 10 ? 8 : 16);

/** BCH-coded 15-bit format information for level M and a mask. */
export function formatBits(mask) {
  const data = (EC_M << 3) | mask;
  let rem = data; for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}
function versionBits(v) { let rem = v; for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25); return (v << 12) | rem; }

const MASKS = [
  (r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

/** Data codewords followed by error-correction codewords, interleaved by block. */
function codewords(bytes, v) {
  const cap = capacity(v); const bits = [];
  const put = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  put(0b0100, 4); put(bytes.length, countBits(v)); bytes.forEach((b) => put(b, 8));
  put(0, Math.min(4, cap * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  for (let p = 0; data.length < cap; p++) data.push(p % 2 ? 0x11 : 0xEC);
  const [ecLen, ...groups] = CAPS[v];
  const blocks = []; let at = 0;
  groups.forEach(([n, k]) => { for (let i = 0; i < n; i++) { const d = data.slice(at, at + k); at += k; blocks.push({ d, e: rsRemainder(d, ecLen) }); } });
  const out = []; const maxD = Math.max(...blocks.map((b) => b.d.length));
  for (let i = 0; i < maxD; i++) blocks.forEach((b) => { if (i < b.d.length) out.push(b.d[i]); });
  for (let i = 0; i < ecLen; i++) blocks.forEach((b) => out.push(b.e[i]));
  return out;
}

function penalty(m, n) {
  let p = 0;
  const line = (get) => {
    for (let a = 0; a < n; a++) {
      let run = 1; let s = '';
      for (let b = 0; b < n; b++) {
        const x = get(a, b); s += x ? '1' : '0';
        if (b > 0 && x === get(a, b - 1)) { run++; if (run === 5) p += 3; else if (run > 5) p += 1; } else run = 1;
      }
      const t = `0000${s}0000`;
      for (let i = t.indexOf('1011101'); i !== -1; i = t.indexOf('1011101', i + 1)) { if (t.slice(i - 4, i) === '0000' || t.slice(i + 7, i + 11) === '0000') p += 40; }
    }
  };
  line((r, c) => m[r][c]); line((c, r) => m[r][c]);
  for (let r = 0; r < n - 1; r++) for (let c = 0; c < n - 1; c++) { const x = m[r][c]; if (x === m[r][c + 1] && x === m[r + 1][c] && x === m[r + 1][c + 1]) p += 3; }
  let dark = 0; m.forEach((row) => row.forEach((x) => { if (x) dark++; }));
  p += Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10;
  return p;
}

export function qrMatrix(text) {
  const bytes = [...new TextEncoder().encode(String(text))];
  let v = 1; while (v <= 10 && capacity(v) - Math.ceil((4 + countBits(v)) / 8) < bytes.length) v++;
  if (v > 10) throw new Error('Text is too long for a QR code.');
  const n = v * 4 + 17;
  const m = Array.from({ length: n }, () => new Array(n).fill(false));
  const fn = Array.from({ length: n }, () => new Array(n).fill(false));
  const set = (r, c, dark) => { m[r][c] = dark; fn[r][c] = true; };

  // Finder patterns with separators, timing patterns, alignment patterns.
  [[0, 0], [0, n - 7], [n - 7, 0]].forEach(([r0, c0]) => {
    for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
      const rr = r0 + r; const cc = c0 + c; if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
      const d = Math.max(Math.abs(r - 3), Math.abs(c - 3));
      set(rr, cc, d !== 2 && d !== 4);
    }
  });
  for (let i = 8; i < n - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  const al = ALIGN[v];
  al.forEach((r) => al.forEach((c) => {
    if ((r === 6 && c === 6) || (r === 6 && c === al[al.length - 1]) || (r === al[al.length - 1] && c === 6)) return;
    for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) set(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
  }));
  // Reserve format areas (filled per mask below) and the dark module; version information (v7+).
  const drawFormat = (bits, put = set) => {
    const b = (i) => ((bits >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) put(i, 8, b(i));
    put(7, 8, b(6)); put(8, 8, b(7)); put(8, 7, b(8));
    for (let i = 9; i < 15; i++) put(8, 14 - i, b(i));
    for (let i = 0; i < 8; i++) put(8, n - 1 - i, b(i));
    for (let i = 8; i < 15; i++) put(n - 15 + i, 8, b(i));
    put(n - 8, 8, true);
  };
  drawFormat(0);
  if (v >= 7) {
    const bits = versionBits(v);
    for (let i = 0; i < 18; i++) { const dark = ((bits >>> i) & 1) === 1; const a = n - 11 + (i % 3); const b = Math.floor(i / 3); set(b, a, dark); set(a, b, dark); }
  }

  // Data, in the standard two-column zigzag from the bottom-right corner.
  const cw = codewords(bytes, v); let k = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < n; vert++) {
      for (let j = 0; j < 2; j++) {
        const c = right - j; const up = ((right + 1) & 2) === 0; const r = up ? n - 1 - vert : vert;
        if (!fn[r][c] && k < cw.length * 8) { m[r][c] = ((cw[k >>> 3] >>> (7 - (k & 7))) & 1) === 1; k++; }
      }
    }
  }

  // Pick the mask with the lowest penalty.
  let best = null;
  for (let mask = 0; mask < 8; mask++) {
    const t = m.map((row, r) => row.map((x, c) => (fn[r][c] ? x : x !== MASKS[mask](r, c))));
    drawFormat(formatBits(mask), (r, c, dark) => { t[r][c] = dark; });
    const score = penalty(t, n);
    if (!best || score < best.score) best = { score, grid: t, mask };
  }
  const g = best.grid;
  return { size: n, version: v, mask: best.mask, get: (r, c) => g[r][c] };
}

export function qrSvg(text, { margin = 4, dark = '#051A2D', light = '#ffffff' } = {}) {
  const q = qrMatrix(text); const s = q.size + margin * 2; let d = '';
  for (let r = 0; r < q.size; r++) for (let c = 0; c < q.size; c++) if (q.get(r, c)) d += `M${c + margin} ${r + margin}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s} ${s}" shape-rendering="crispEdges"><rect width="${s}" height="${s}" fill="${light}"/><path d="${d}" fill="${dark}"/></svg>`;
}

export function drawQr(ctx, text, x, y, size, { dark = '#051A2D', light = '#ffffff', margin = 4 } = {}) {
  const q = qrMatrix(text); const cells = q.size + margin * 2; const u = size / cells;
  ctx.fillStyle = light; ctx.fillRect(x, y, size, size);
  ctx.fillStyle = dark;
  for (let r = 0; r < q.size; r++) for (let c = 0; c < q.size; c++) if (q.get(r, c)) ctx.fillRect(Math.floor(x + (c + margin) * u), Math.floor(y + (r + margin) * u), Math.ceil(u), Math.ceil(u));
  return q;
}
