// Builds response.html (the source of the PDF) and content.json (for the Word file) from content.mjs.
// Then: node render.cjs  and  python -I make_docx.py
import { writeFileSync } from 'node:fs';
import { META, SECTIONS } from './content.mjs';
import { DIAGRAMS } from './diagrams.mjs';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(.+?)`/g, '<code>$1</code>');

function block(b) {
  if (b.p) return `<p>${inline(b.p)}</p>`;
  if (b.h3) return `<h3>${inline(b.h3)}</h3>`;
  if (b.ul) return `<ul>${b.ul.map((x) => `<li>${inline(x)}</li>`).join('')}</ul>`;
  if (b.diagram) return `<figure class="fig">${DIAGRAMS[b.diagram]}<figcaption>${inline(b.caption)}</figcaption></figure>`;
  if (b.callout) return `<aside class="callout"><h4>${inline(b.title)}</h4><p>${inline(b.text)}</p></aside>`;
  if (b.fee) return `<div class="fee"><b>${inline(b.fee.amount)}</b><span>${inline(b.fee.sub)}</span></div>`;
  if (b.table) {
    const t = b.table;
    return `<table><colgroup>${t.widths.map((w) => `<col style="width:${w}%">`).join('')}</colgroup><thead><tr>${t.head.map((h) => `<th>${inline(h)}</th>`).join('')}</tr></thead><tbody>${t.rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }
  if (b.signatures) return `<div class="sign">${[['For Paisley Kreatives Agency', 'Director'], ['For Vigilance Homes Residency', 'Board of Management']].map(([a, r]) => `<div><h4>${a}</h4><p>Name and title: ____________________</p><p>Signature and date: _________________</p></div>`).join('')}</div>`;
  return '';
}

const html = `<!DOCTYPE html>
<html lang="en-KE">
<head>
<meta charset="utf-8">
<title>${esc(META.title)} · Vigilance Homes Residency</title>
<meta name="author" content="${esc(META.from)}">
<link rel="stylesheet" href="response.css">
</head>
<body>
<header class="top">
  <div class="top-bar"><img src="assets/img/logo-gold.png" alt="Vigilance Homes"><span>${esc(META.date)}</span></div>
  <div class="top-body">
    <span class="eyebrow">${esc(META.sub)}</span>
    <h1>${esc(META.title)}</h1>
    <dl><div><dt>To</dt><dd>${esc(META.to)}</dd></div><div><dt>From</dt><dd>${esc(META.from)}</dd></div><div><dt>Platform</dt><dd>${esc(META.site.replace('https://', ''))}</dd></div></dl>
  </div>
  <div class="rule"><i></i><i></i></div>
</header>
<main class="doc">
  ${SECTIONS.map((s) => `<section class="sec" id="${s.id}"><h2>${inline(s.h2)}</h2>${s.blocks.map(block).join('\n')}</section>`).join('\n')}
</main>
</body>
</html>`;
writeFileSync(new URL('./response.html', import.meta.url), html);
writeFileSync(new URL('./content.json', import.meta.url), JSON.stringify({ META, SECTIONS }, null, 1));
console.log('response.html and content.json written');
