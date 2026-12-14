// Renders proposal.html to the A4 PDF with Chrome (playwright-core).
// Usage: node render.cjs [path-to-playwright-core]   (defaults to require('playwright-core'))
const path = require('path');
const { chromium } = require(process.argv[2] || 'playwright-core');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME });
  const page = await browser.newPage();
  await page.goto('file:///' + path.join(__dirname, 'proposal.html').replace(/\\/g, '/'), { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.emulateMedia({ media: 'print' });
  // Overflow check: anything spilling past its page edge is reported.
  const issues = await page.evaluate(() => {
    const out = [];
    document.querySelectorAll('.page').forEach((p, i) => {
      const pr = p.getBoundingClientRect();
      p.querySelectorAll('*').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width && (r.bottom > pr.bottom + 0.5 || r.right > pr.right + 0.5)) out.push(`page ${i + 1}: <${el.tagName.toLowerCase()} class="${el.className.baseVal ?? el.className}"> overflows by ${Math.round(Math.max(r.bottom - pr.bottom, r.right - pr.right))}px`);
        if (el.scrollHeight > el.clientHeight + 1 && getComputedStyle(el).overflow === 'hidden' && !el.classList.contains('page')) out.push(`page ${i + 1}: clipped content in .${el.className}`);
      });
    });
    return out;
  });
  issues.forEach((x) => console.log('WARN', x));
  await page.pdf({ path: path.join(__dirname, 'Vigilance_Homes_Annual_Management_Proposal.pdf'), format: 'A4', printBackground: true, preferCSSPageSize: true, margin: { top: 0, right: 0, bottom: 0, left: 0 } });
  await browser.close();
  console.log('PDF written');
})();
