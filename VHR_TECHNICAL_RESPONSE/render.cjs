// Prints response.html to the PDF with Chrome, with a page-number footer.
// Usage: node render.cjs [path-to-playwright-core]
const path = require('path');
const { chromium } = require(process.argv[2] || 'playwright-core');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const OUT = 'Vigilance_Homes_Response_to_Platform_Review.pdf';

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME });
  const page = await browser.newPage();
  await page.goto('file:///' + path.join(__dirname, 'response.html').replace(/\\/g, '/'), { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  // Figure images for the Word version (make_docx.py).
  await page.setViewportSize({ width: 900, height: 1200 });
  const figs = await page.$$('figure.fig');
  for (let i = 0; i < figs.length; i++) await figs[i].screenshot({ path: path.join(__dirname, `assets/fig-${i + 1}.png`), scale: 'device' });
  await page.emulateMedia({ media: 'print' });
  const f = 'font-family:Arial,sans-serif;font-size:7.5pt;color:#4D6F86;width:100%;padding:0 16mm;display:flex;justify-content:space-between';
  await page.pdf({
    path: path.join(__dirname, OUT), format: 'A4', printBackground: true,
    margin: { top: '14mm', right: '16mm', bottom: '16mm', left: '16mm' },
    displayHeaderFooter: true, headerTemplate: '<span></span>',
    footerTemplate: `<div style="${f}"><span>Paisley Kreatives Agency · Response to the Platform Review · Vigilance Homes Residency</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`,
  });
  await browser.close();
  console.log(`${OUT} written`);
})();
