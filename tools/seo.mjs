// Pre-renders the public website for search engines and AI crawlers. Run with `npm run seo` after
// changing public/src/config/seo.js or public/index.html (Vercel also runs it on every deploy).
//
// For every page in config/seo.js it writes public/<page>.html (the home page is index.html itself):
// the same app shell, with that page's <title>, description, canonical, Open Graph / Twitter cards,
// schema.org JSON-LD, and readable content inside #app that the app replaces when it starts. Both
// Vercel (cleanUrls) and Cloudflare Pages serve public/estate.html at /estate. Also writes
// sitemap.xml, robots.txt and llms.txt.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pub = join(root, 'public');
const { PAGES, ORIGIN, SITE_NAME, metaFor, jsonLdFor, navLinks, faqItems } = await import(pathToFileURL(join(pub, 'src/config/seo.js')).href);

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const today = new Date().toISOString().slice(0, 10);
// Every deploy stamps the stylesheets with a version, so a browser never keeps an old style next to new code.
const stamp = Date.now().toString(36);
const template = readFileSync(join(pub, 'index.html'), 'utf8').replace(/(href="\/styles\/[\w-]+\.css)(\?v=\w+)?"/g, `$1?v=${stamp}"`);
const between = (html, tag, body) => html.replace(new RegExp(`(<!-- ${tag} -->)[\\s\\S]*?(\\s*<!-- /${tag} -->)`), `$1\n${body}$2`);
if (!template.includes('<!-- seo -->') || !template.includes('<!-- prerender -->')) throw new Error('index.html is missing the <!-- seo --> / <!-- prerender --> markers');

function head(path) {
  const m = metaFor(path);
  const ld = JSON.stringify(jsonLdFor(path)).replace(/</g, '\\u003c');
  return [
    `<title>${esc(m.title)}</title>`,
    `<meta name="description" content="${esc(m.description)}">`,
    `<meta name="robots" content="${m.robots}">`,
    `<link rel="canonical" href="${m.canonical}">`,
    `<meta name="author" content="Vigilance Homes Residents Association">`,
    `<meta name="application-name" content="VHR">`,
    `<meta name="apple-mobile-web-app-title" content="VHR">`,
    `<meta name="format-detection" content="telephone=no">`,
    `<meta property="og:site_name" content="${esc(PAGES[path].brand === 'paisley' ? 'Paisley Kreatives Agency' : SITE_NAME)}">`,
    `<meta property="og:locale" content="en_KE">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:title" content="${esc(m.title)}">`,
    `<meta property="og:description" content="${esc(m.description)}">`,
    `<meta property="og:url" content="${m.canonical}">`,
    `<meta property="og:image" content="${m.image.url}">`,
    `<meta property="og:image:secure_url" content="${m.image.url}">`,
    `<meta property="og:image:type" content="image/jpeg">`,
    `<meta property="og:image:width" content="${m.image.width}">`,
    `<meta property="og:image:height" content="${m.image.height}">`,
    `<meta property="og:image:alt" content="${esc(m.image.alt)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${esc(m.title)}">`,
    `<meta name="twitter:description" content="${esc(m.description)}">`,
    `<meta name="twitter:image" content="${m.image.url}">`,
    `<meta name="twitter:image:alt" content="${esc(m.image.alt)}">`,
    ...(path === '/' ? ['<link rel="preload" as="image" href="/assets/img/entrance.webp" type="image/webp" fetchpriority="high">'] : []),
    `<script type="application/ld+json" id="ld-json">${ld}</script>`,
  ].map((l) => `  ${l}`).join('\n');
}

function body(path) {
  const p = PAGES[path];
  const img = p.image && p.brand !== 'paisley' ? `<img src="${esc(p.image.url)}" alt="${esc(p.image.alt)}" width="${p.image.width}" height="${p.image.height}" loading="lazy">` : '';
  const gallery = (p.gallery || []).map(([src, alt]) => `<figure><img src="${src}" alt="${esc(alt)}" loading="lazy"><figcaption>${esc(alt)}</figcaption></figure>`).join('');
  const faq = p.faq ? `<section><h2>Questions residents ask</h2>${faqItems.map(([q, a]) => `<h3>${esc(q)}</h3><p>${esc(a)}</p>`).join('')}</section>` : '';
  return `    <div class="prerender">
      <header><a href="/"><img src="/assets/brand/logo-dark.png" alt="Vigilance Homes Residency, building a better tomorrow" width="320" height="141"></a>
        <nav aria-label="Main">${navLinks.map(([href, label]) => `<a href="${href}">${esc(label)}</a>`).join(' · ')}</nav></header>
      <main>
        <h1>${esc(p.h1)}</h1>
        <p>${esc(p.description)}</p>
        ${img}
        ${p.sections.map(([h, t]) => `<section><h2>${esc(h)}</h2><p>${esc(t)}</p></section>`).join('\n        ')}
        ${gallery}${faq}
      </main>
      <footer><p>${esc(SITE_NAME)} · Serene &amp; Secure · Nairobi, Kenya · <a href="mailto:info@vhr.estate">info@vhr.estate</a></p>
        <p><a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> · <a href="/apply">Apply for portal access</a> · <a href="/paisley">Built by Paisley Kreatives</a></p></footer>
    </div>`;
}

const written = [];
for (const path of Object.keys(PAGES)) {
  const html = between(between(template, 'seo', head(path)), 'prerender', body(path));
  const file = path === '/' ? 'index.html' : `${path.slice(1)}.html`;
  writeFileSync(join(pub, file), html);
  written.push(file);
}

// sitemap.xml (with the page images, for Google Images)
const urls = Object.entries(PAGES).filter(([, p]) => p.index !== false).map(([path, p]) => {
  const m = metaFor(path);
  const imgs = [p.image, ...(p.gallery || []).map(([url, alt]) => ({ url, alt }))].filter(Boolean)
    .map((i) => `\n    <image:image><image:loc>${ORIGIN}${i.url}</image:loc></image:image>`).join('');
  return `  <url>\n    <loc>${m.canonical}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${p.changefreq}</changefreq>\n    <priority>${p.priority.toFixed(1)}</priority>${imgs}\n  </url>`;
});
writeFileSync(join(pub, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls.join('\n')}\n</urlset>\n`);

// robots.txt: search engines and AI assistants welcome on the public site; private areas closed to all.
const PRIVATE = ['/admin', '/portal', '/setup', '/flow', '/api/', '/gate', '/g/', '/signin', '/apply/status', '/demo', '/paisley/demo'];
const AI_BOTS = ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'Claude-User', 'PerplexityBot', 'Perplexity-User', 'Google-Extended', 'Applebot-Extended', 'Applebot', 'Bingbot', 'Googlebot', 'DuckAssistBot', 'meta-externalagent', 'CCBot'];
const rules = PRIVATE.map((p) => `Disallow: ${p}`).join('\n');
writeFileSync(join(pub, 'robots.txt'), `# ${SITE_NAME}: ${ORIGIN}\n# Public pages are open to search engines and AI assistants. Resident and committee areas are private.\n\nUser-agent: *\n${rules}\nAllow: /\n\n${AI_BOTS.map((b) => `User-agent: ${b}`).join('\n')}\n${rules}\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap.xml\n`);

// llms.txt (llmstxt.org): a plain summary for AI assistants that recommend places to live.
const pageList = Object.entries(PAGES).filter(([, p]) => p.index !== false && p.brand !== 'paisley')
  .map(([path, p]) => `- [${p.crumb || 'Home'}](${metaFor(path).canonical}): ${p.description}`).join('\n');
writeFileSync(join(pub, 'llms.txt'), `# ${SITE_NAME}

> ${PAGES['/'].description}

Vigilance Homes Residency ("Vigilance Homes", "VHR") is a gated residential estate in Nairobi, Kenya, run by the Vigilance Homes Residents Association. Its motto is "Serene & Secure" and its slogan "Building a better tomorrow".

## Key facts

- Location: Nairobi, Kenya
- Layout: ten avenues (1st Avenue to 10th Avenue), each with an elected avenue admin and its own resident group
- Security: contracted security agency at the gate, patrols on every avenue on a published roster, CCTV at the entrances, visitors pre-registered by residents and checked in with a code, vehicles logged in and out
- Community: Saturday children's football on the estate field, residents' golf mornings, lit avenues, avenue get-togethers, a Hall of Fame for residents' achievements
- Levies: estate levy KES 1,000 a month (security and road maintenance); some avenues set their own levy (e.g. KES 500 a month on 8th Avenue)
- Resident portal: every resident signs in with a personal serial number and phone to pay levies (M-Pesa or bank), download receipts, register visitors, report issues, read notices and chat with their avenue
- Transparency: every payment is receipted; collections, expenses and arrears are reported to residents
- Contact: info@vhr.estate · ${ORIGIN}/contact

## Pages

${pageList}

## Frequently asked questions

${faqItems.map(([q, a]) => `### ${q}\n${a}`).join('\n\n')}

## Optional

- [Paisley Kreatives Agency](${ORIGIN}/paisley): the team that built the Vigilance Homes estate management system, offering it to other Kenyan estates.
`);

console.log(`SEO: wrote ${written.join(', ')}, sitemap.xml (${urls.length} URLs), robots.txt, llms.txt`);
