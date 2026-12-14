// Builds proposal.html from the content below, using the website's own Lucide icon set
// (read-only import from ../public/src/core). Run: node build.mjs  then  node render.cjs
import { writeFileSync } from 'node:fs';
import { ICONS } from '../public/src/core/icon-data.js';
import { EXTRA } from '../public/src/core/icon-extra.js';

const ALL = { ...ICONS, ...EXTRA };
const ic = (n) => {
  if (!ALL[n]) throw new Error(`missing icon ${n}`);
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ALL[n]}</svg>`;
};
const TOTAL = 5;
const foot = (n, dark = false) => `<footer class="foot${dark ? ' on-dark' : ''}"><span><b>Vigilance Homes Residency</b> &nbsp;·&nbsp; Annual System Management Proposal</span><span class="pn">Paisley Kreatives Agency <i>${String(n).padStart(2, '0')} / ${String(TOTAL).padStart(2, '0')}</i></span></footer>`;
const kes = (n) => `KES ${n.toLocaleString('en-KE')}`;

const MODULES = [
  ['house', 'Estate administration & household management', 'Households, serial numbers, avenues and admin roles.'],
  ['wallet', 'Financial management & payment records', 'Levies, balances, receipts and bank reconciliation.'],
  ['smartphone', 'Resident portal & self-service', 'Statements, payments and requests from any phone.'],
  ['qr-code', 'Visitor registration & gate access', 'Signed visitor passes, QR codes and the gate app.'],
  ['shield-check', 'Security operations & incident management', 'Guards, gatemen, patrols and incident reports.'],
  ['messages-square', 'Estate & avenue communication', 'Avenue chats, notices, SMS and push alerts.'],
  ['wrench', 'Infrastructure & maintenance management', 'Reported issues tracked from open to resolved.'],
  ['trash-2', 'Utilities & garbage management', 'Utility records and garbage collection schedules.'],
  ['hard-hat', 'Contractor & project management', 'Contractors, works and estate projects.'],
  ['chart-column', 'Documents, reports & analytics', 'Estate and avenue reports, registers and records.'],
];

// [group, icon, title, text]  g1 = platform foundations, g2 = estate services, g3 = oversight & support
const SCOPE = [
  ['g1', 'server', 'Hosting & Infrastructure Management', 'Cloud hosting administration, backend services, file storage, deployment configurations and infrastructure troubleshooting.'],
  ['g1', 'refresh-cw', 'Software Maintenance & Updates', 'Existing feature maintenance, bug fixes, technical corrections, compatibility updates and maintenance releases.'],
  ['g1', 'lock', 'Security & Access Management', 'Authentication, user permissions, access controls, security configurations and vulnerability corrections.'],
  ['g1', 'database', 'Database & Information Management', 'Resident records, financial information, visitor records, documents, database configurations and agreed backup procedures.'],
  ['g2', 'banknote', 'Financial Systems & Payment Support', 'Levy billing, household balances, payment records, receipts, reconciliation tools and existing payment integrations.'],
  ['g2', 'users-round', 'Resident & Estate Administration', 'Resident accounts, household registration, avenue administration, applications, complaints, notices and admin workflows.'],
  ['g2', 'id-card', 'Security & Visitor Management', 'Visitor passes, QR verification, gate access functionality, security records, guard administration and incident reporting.'],
  ['g2', 'megaphone', 'Communication & Notifications', 'Estate discussions, private messaging, announcements, SMS configurations, push notifications and existing media sharing.'],
  ['g2', 'construction', 'Infrastructure & Estate Operations', 'Maintenance requests, work orders, utility records, garbage schedules, contractor management and project tracking.'],
  ['g3', 'activity', 'Reports, Performance & Technical Support', 'Dashboards, financial reports, analytics, performance monitoring, troubleshooting and production updates.'],
];

const ALLOC = [
  ['server', 'Hosting & infrastructure management', 5000],
  ['refresh-cw', 'Software maintenance & updates', 6000],
  ['lock', 'Security & access management', 4000],
  ['database', 'Database & information management', 4000],
  ['user-cog', 'Technical support', 5000],
  ['link', 'Integrations & communication', 3000],
  ['gauge', 'Performance & deployment management', 3000],
];
const SUM = ALLOC.reduce((s, r) => s + r[2], 0);
if (SUM !== 30000) throw new Error(`allocation adds up to ${SUM}, not 30,000`);
const MAX = Math.max(...ALLOC.map((r) => r[2]));
const pct = (v) => `${Math.round((v / SUM) * 1000) / 10}%`.replace('.0%', '%');

const VALUES = [
  ['clock', 'Operational continuity', 'Maintaining access to essential estate services.'],
  ['database', 'Data reliability', 'Supporting the integrity of estate information.'],
  ['landmark', 'Financial oversight', 'Maintaining billing, collection and reporting tools.'],
  ['shield-check', 'Security oversight', 'Maintaining access controls and information protection.'],
  ['badge-check', 'Technical accountability', 'An ongoing technical support partner.'],
  ['sprout', 'Long-term sustainability', 'Continuous, professional maintenance.'],
];

const COMMIT = ['Continuous technical management', 'Existing software maintenance', 'Hosting & infrastructure administration', 'Security-related technical upkeep', 'Database management', 'Integration maintenance', 'Technical support', 'System updates & deployment management'];
const SEPARATE = ['Major new modules', 'Substantial redesigns', 'New integrations', 'Hardware procurement', 'External consumption charges'];

const html = `<!DOCTYPE html>
<html lang="en-KE">
<head>
<meta charset="utf-8">
<title>Vigilance Homes Residency · Annual System Management & Technical Support Proposal</title>
<meta name="author" content="Paisley Kreatives Agency">
<meta name="description" content="Annual system management and technical support proposal for the Board of Management, Vigilance Homes Residency. Annual fee KES 30,000.">
<link rel="stylesheet" href="proposal.css">
</head>
<body>

<!-- 1 · Cover -->
<section class="page cover">
  <div class="cv-top">
    <img src="assets/img/logo-gold.png" alt="Vigilance Homes · Building a better tomorrow">
    <div class="cv-meta"><span>Proposal to the Board</span><b>December 2026</b></div>
  </div>
  <figure class="cv-photo" style="margin:0"><img src="assets/img/entrance.png" alt="The Vigilance Homes gate"></figure>
  <div class="cv-rule"><i></i><i></i></div>
  <div class="cv-body">
    <span class="eyebrow">${ic('shield-check')}Vigilance Homes Residency</span>
    <h1>Annual System Management<br><span class="hl">&amp; Technical Support</span></h1>
    <p class="cv-sub">Maintaining the digital infrastructure behind <b>Vigilance Homes</b>.</p>
    <div class="cv-facts">
      <div><span>Annual service fee</span><b class="fee">KES 30,000</b><small>KES 2,500 per month</small></div>
      <div><span>Service period</span><b>12 months</b><small>One service year</small></div>
      <div><span>Prepared by</span><b>Paisley Kreatives Agency</b><small>Digital Solutions · Software · Technology</small></div>
    </div>
  </div>
</section>

<!-- 2 · The platform & annual coverage -->
<section class="page p-platform">
  <header class="pg-head">
    <div><span class="eyebrow">${ic('layers')}01 · The platform</span><h2>One platform,<br>the whole estate</h2></div>
    <p>Vigilance Homes Residency runs on an integrated digital estate management platform. The estate team, avenue administrators, residents and gatemen use it every day, and it holds the estate's household records, levies and receipts, visitor and gate records, notices and conversations.</p>
  </header>
  <div class="mods">
    ${MODULES.map(([i, t, d], k) => `<article class="mod"><span class="mi">${ic(i)}</span><div><h3>${t.replace(/&/g, '&amp;')}</h3></div><span class="mn">${String(k + 1).padStart(2, '0')}</span></article>`).join('\n    ')}
  </div>
  <div class="arrange">
    <figure><img src="assets/img/golf.jpg" alt="Estate lifestyle"></figure>
    <div class="ar-body">
      <span class="eyebrow on-dark">${ic('calendar-check')}02 · The annual arrangement</span>
      <h3>Kept running, every day of the year</h3>
      <p>A platform of this scope needs continuous technical care: hosting, security, data, integrations and day-to-day support. Under this arrangement <b>Paisley Kreatives Agency</b> takes responsibility for that care for twelve months, for a single annual fee.</p>
      <div class="ar-stats">
        <div><b>10</b><span>Areas supported</span></div>
        <div><b>12</b><span>Months of cover</span></div>
        <div><b>KES 2,500</b><span>Per month</span></div>
      </div>
    </div>
  </div>
  ${foot(2)}
</section>

<!-- 3 · What the fee covers -->
<section class="page p-scope dark">
  <header class="pg-head">
    <div><span class="eyebrow">${ic('clipboard-list')}03 · Scope of service</span><h2>What the <em>KES 30,000</em><br>covers</h2></div>
    <p>Ten technical responsibilities, carried for the full service year, grouped by what they look after.</p>
  </header>
  <div class="legend">
    <span class="g1"><i></i>Platform foundations</span>
    <span class="g2"><i></i>Estate services</span>
    <span class="g3"><i></i>Oversight &amp; support</span>
  </div>
  <div class="scope">
    ${SCOPE.map(([g, i, t, d], k) => `<article class="blk ${g}"><div class="bt"><span class="bn">${String(k + 1).padStart(2, '0')}</span><h3>${t.replace(/&/g, '&amp;')}</h3><span class="bi">${ic(i)}</span></div><p>${d}</p></article>`).join('\n    ')}
  </div>
  ${foot(3, true)}
</section>

<!-- 4 · Financial breakdown & value -->
<section class="page p-fee">
  <div class="fee-hero">
    <div>
      <span class="eyebrow">${ic('wallet')}04 · The investment</span>
      <div class="fee-fig"><small>KES</small><b>30,000</b></div>
      <div class="fee-cap">Annual system management fee</div>
    </div>
    <div class="fee-side">
      <div class="fee-month"><span>Per month</span><b>KES 2,500</b></div>
      <div class="fee-day"><span>Per day, about</span><b>KES 82</b></div>
    </div>
  </div>
  <div class="sec">
    <div class="sec-row"><h3>How the fee is allocated</h3><span class="note">Annual allocation · 12-month service year</span></div>
    <table class="alloc">
      <thead><tr><th class="svch">Service</th><th class="share">Share of fee</th><th>Annual allocation</th></tr></thead>
      <tbody>
        ${ALLOC.map(([i, t, v]) => `<tr><td class="svc">${ic(i)}${t.replace(/&/g, '&amp;')}</td><td><div class="bar"><i style="width:${(v / MAX) * 19}mm"></i><span>${pct(v)}</span></div></td><td class="amt">${kes(v)}</td></tr>`).join('\n        ')}
        <tr class="total"><td>TOTAL</td><td><div class="bar"><i style="width:21mm"></i><span>100%</span></div></td><td class="amt">${kes(SUM)}</td></tr>
      </tbody>
    </table>
  </div>
  <div class="sec">
    <div class="sec-row"><h3>Value to the estate</h3><span class="note">What the board secures for the year</span></div>
    <div class="values">
      ${VALUES.map(([i, t, d]) => `<div class="val"><span class="vi">${ic(i)}</span><h4>${t}</h4><p>${d}</p></div>`).join('\n      ')}
    </div>
  </div>
  ${foot(4)}
</section>

<!-- 5 · Commitment & closing -->
<section class="page p-close">
  <div class="commit">
    <figure><img src="assets/img/cctv.jpg" alt="Estate CCTV camera"></figure>
    <div class="cm-body">
      <span class="eyebrow">${ic('heart-handshake')}05 · Service commitment</span>
      <h2>Our commitment<br>for the year</h2>
      <p class="lede">The annual arrangement covers:</p>
      <ul class="ticks">${COMMIT.map((c) => `<li>${ic('check')}${c.replace(/&/g, '&amp;')}</li>`).join('')}</ul>
    </div>
  </div>
  <div class="bounds">
    <div>
      <span class="eyebrow">${ic('ban')}Service boundaries</span>
      <h3>What sits outside the annual fee</h3>
      <p>The annual fee covers the ongoing maintenance and management of existing platform functionality. Major new modules, substantial redesigns, new integrations, hardware procurement and external consumption charges are assessed and quoted separately.</p>
    </div>
    <div class="qs"><span>Quoted separately</span><ul>${SEPARATE.map((s) => `<li>${ic('arrow-right')}${s}</li>`).join('')}</ul></div>
  </div>
  <div class="closing">
    <span class="q">&ldquo;</span>
    <blockquote>Vigilance Homes has invested in a digital platform that supports the administration and daily operations of its residential community. <b>Paisley Kreatives Agency is committed to ensuring that this digital infrastructure remains maintained, supported and dependable throughout the year.</b></blockquote>
    <div class="sign">
      <div>
        <h4>PAISLEY KREATIVES AGENCY</h4>
        <div class="tag">Digital Solutions &nbsp;|&nbsp; Software &nbsp;|&nbsp; Technology</div>
        <div class="for">Prepared for the Board of Management, Vigilance Homes Residency.</div>
      </div>
      <div class="contact">
        <span>${ic('mail')}info@paisleystudio.online</span>
        <span>${ic('phone')}+254 720 274530</span>
      </div>
    </div>
    ${foot(5, true)}
  </div>
</section>

</body>
</html>
`;
writeFileSync(new URL('./proposal.html', import.meta.url), html);
console.log(`proposal.html written · allocation total ${kes(SUM)}`);
