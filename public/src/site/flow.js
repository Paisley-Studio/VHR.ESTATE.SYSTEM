// /flow: "How Vigilance Homes works", the owners' documentation. Plain-language explanation of every
// part of the system and how information and money move through it, with flow diagrams. Every rule
// described here mirrors the code (worker/src/routes/*.js, worker/src/lib/ledger.js); keep them in step.
import { html, raw, $$ } from '../core/dom.js';
import { icon } from '../components/ui.js';
import { sitePage, pageHero } from './layout.js';
import { money } from '../core/format.js';

const step = (ic, title, text, tone = '') => html`<div class="fl-step ${tone}"><span class="fl-ic">${icon(ic)}</span><b>${title}</b><p>${text}</p></div>`;
const flow = (steps, cls = '') => html`<div class="fl-flow ${cls}">${steps.map((s, i) => html`${i ? html`<span class="fl-arrow" aria-hidden="true">${icon('arrow-right')}</span>` : ''}${s}`)}</div>`;
const note = (ic, title, text, tone = '') => html`<div class="fl-note ${tone}"><span>${icon(ic)}</span><div><b>${title}</b><p>${text}</p></div></div>`;
const sec = (id, num, title, lede, body) => html`<section class="fl-sec" id="${id}"><span class="fl-num">${num}</span><h2>${title}</h2>${lede ? html`<p class="fl-lede">${lede}</p>` : ''}${body}</section>`;

const TOC = [
  ['overview', 'The system at a glance'], ['parts', 'How the parts connect'], ['roles', 'Who can do what'], ['people', 'Getting residents in'],
  ['money', 'Money: the two accounts'], ['cycle', 'The monthly cycle'], ['paying', 'How money comes in'], ['bank', 'Bank statements'], ['applying', 'How a payment is applied'],
  ['receipts', 'Receipts and credit'], ['spending', 'Spending and balances'], ['reports', 'Reports and open books'], ['safeguards', 'Money safeguards'],
  ['comms', 'Notices, chat, issues, visitors'], ['security', 'Security and privacy'], ['extras', 'Our Stars, assistant, app'], ['faq', 'Owners\' questions'],
];

export default async function flowPage({ el, path }) {
  const page = await sitePage(el, path, ({ estate: e, avenues }) => {
    // Avenue levies differ per avenue: this walkthrough uses the highest one set (e.g. 8th Avenue's KES 500).
    const L = { ...e.levies, avenue: Math.max(0, ...avenues.map((a) => Number(a.levy) || 0)) || 500 };
    const total = L.estate + L.avenue;
    return html`
      ${pageHero({ eyebrow: 'Documentation for the owners', title: html`How the system <span class="hl">works</span>`, text: 'Every part of the Vigilance Homes Residency system in plain language: who does what, how information moves, and above all how money is billed, paid, confirmed, receipted and reported.', crumbs: [[null, 'How it works']],
        aside: html`<div class="hours-mini"><h3>${icon('book-open')}In one minute</h3><p><span>Levies a month</span>${money(total)}</p><p><span>Estate account</span>${money(L.estate)}</p><p><span>Avenue account</span>${money(L.avenue)}</p><p><span>Due by</span>the ${L.dueDay}th</p></div>` })}

      <div class="site-wrap fl-layout">
        <nav class="fl-toc" aria-label="On this page"><b>On this page</b>${TOC.map(([id, t], i) => html`<a href="#${id}" data-toc="${id}"><i>${String(i + 1).padStart(2, '0')}</i>${t}</a>`)}<button class="fl-print" type="button" data-print>${icon('printer')}Print / save as PDF</button></nav>
        <div class="fl-body">

          ${sec('overview', '01', 'The system at a glance', 'One system, four doors. Everyone uses the same website address; what they see depends on who they are.', html`
            <div class="fl-cards">
              ${[['globe', 'Public website', 'The estate, its avenues, community life, Our Stars, public notices, contact form and the "Ask VHR" assistant. Open to anyone.'],
                ['house', 'Resident portal', 'Residents sign in with their serial number and phone. Levies and M-Pesa, receipts, statement, avenue chat, notices, visitors, issues, household and reports.'],
                ['layout-dashboard', 'Estate console', 'The estate team and avenue admins. Households, billing, payments, spending, reports, security, waste, maintenance, utilities, projects, notices, chat and settings.'],
                ['server', 'The server', 'Checks every important action, keeps the money ledger, talks to M-Pesa and sends SMS. Nobody can change money records any other way.']].map(([i, t, p]) => html`<div class="fl-card"><span class="fl-ic">${icon(i)}</span><b>${t}</b><p>${p}</p></div>`)}
            </div>`)}

          ${sec('parts', '02', 'How the parts connect', 'What happens behind the screen when someone uses the system.', html`
            <div class="fl-arch">
              <div class="fl-col"><small>People</small>${[['users', 'Visitors'], ['house', 'Residents & family'], ['shield-check', 'Estate team & avenue admins']].map(([i, t]) => html`<span class="fl-box">${icon(i)}${t}</span>`)}</div>
              <span class="fl-wire" aria-hidden="true">${icon('arrow-right')}</span>
              <div class="fl-col"><small>Website (Cloudflare)</small><span class="fl-box strong">${icon('globe')}Website, portal & console</span><span class="fl-box strong">${icon('server')}Server (API)</span></div>
              <span class="fl-wire" aria-hidden="true">${icon('arrow-right')}</span>
              <div class="fl-col"><small>Services</small>${[['database', 'Firebase database & sign-in'], ['smartphone', 'M-Pesa (Safaricom)'], ['message-square', 'SMS (Africa\'s Talking)'], ['folder-open', 'File storage (photos, documents)']].map(([i, t]) => html`<span class="fl-box">${icon(i)}${t}</span>`)}</div>
            </div>
            <div class="fl-grid2">
              ${note('eye', 'Reading', 'Screens read information straight from the database, but the database\'s own rules decide what each person may see (a resident only their household, an avenue admin only their avenue).')}
              ${note('lock', 'Writing money', 'Bills, payments, receipts, residents and applications can only be written by the server, after it has checked who is asking and that the numbers add up.')}
            </div>`)}

          ${sec('roles', '03', 'Who can do what', 'Five kinds of people use the system. Team accounts use email and password; residents use their serial number.', html`
            <div class="fl-table-wrap"><table class="fl-table">
              <thead><tr><th>Role</th><th>Signs in with</th><th>Can do</th><th>Money they handle</th></tr></thead>
              <tbody>
                <tr><td><b>Estate administrator</b></td><td>Email + password</td><td>Everything, including the team, estate settings, site security and the activity log</td><td>Estate and avenue money, all reports</td></tr>
                <tr><td><b>Estate official</b> (staff)</td><td>Email + password</td><td>Run the estate: households, billing, payments, spending, security, waste, maintenance, notices</td><td>Estate money and special contributions</td></tr>
                <tr><td><b>Avenue admin</b></td><td>Email + password</td><td>Their own avenue only: households, applications, notices, complaints, avenue chat</td><td>Their avenue's levy only</td></tr>
                <tr><td><b>Resident</b> (account holder)</td><td>Serial + phone</td><td>Pay, see statement and receipts, chat, notices, visitors, issues, household and family, reports</td><td>Pays their household's bills</td></tr>
                <tr><td><b>Family member / tenant</b></td><td>Their own serial + phone</td><td>The same portal as the account holder, under the same household</td><td>Can pay the household's bills</td></tr>
              </tbody></table></div>`)}

          ${sec('people', '04', 'Getting residents in', 'Residents never create accounts or passwords. The estate registers them and the system issues a serial number.', html`
            <h3>Registering a household</h3>
            ${flow([
              step('house', 'Office registers', 'The estate team or avenue admin enters avenue, house number, the account holder\'s name and phone (and any arrears from before).'),
              step('hash', 'Serial issued', 'The system creates the household and the account holder\'s serial number, unique across the estate.'),
              step('message-square', 'SMS sent', 'The resident receives their serial by SMS (when SMS is switched on), with the sign-in link.'),
              step('log-in', 'Resident signs in', 'Serial + phone at /signin. The portal opens on their household, avenue group and statement.', 'ok'),
            ])}
            <div class="fl-serial"><span><b>VHR</b><small>the estate</small></span><i>-</i><span><b>03</b><small>avenue number</small></span><i>-</i><span><b>47</b><small>last 2 phone digits</small></span><span><b>JM</b><small>initials</small></span></div>
            <p class="fl-p">Example: Jane Mwangi on Avenue 3 with a phone ending in 47 gets <b>VHR-03-47JM</b>. If two people would get the same serial, a number is added at the end.</p>
            <h3>Family members and tenants</h3>
            ${flow([
              step('user-plus', 'Applies', 'At /apply: their details, relationship (spouse, child, tenant…), avenue and house, and the account holder\'s serial if known.'),
              step('trees', 'Avenue admin reviews', 'The application waits in the console for the avenue admin (or estate team), who checks the relationship.'),
              step('circle-check', 'Approved', 'The applicant gets their own serial under the same household (and an SMS when SMS is on). Or it is declined with a reason.'),
              step('search', 'Checks status', 'At /apply/status with their reference and phone, the applicant sees the decision and their new serial.', 'ok'),
            ])}
            ${note('door-open', 'Moving out', 'When a household moves out, the office marks it "moved out": every resident in it loses portal access at once, no new bills are created for it, and its history stays in the records.')}`)}

          ${sec('money', '05', 'Money: the two accounts', 'Every household pays two levies each month. They go into two separate accounts that are never mixed.', html`
            <div class="fl-lanes">
              <div class="fl-lane estate"><span class="fl-tag">${icon('landmark')}Estate account</span><b class="fl-amt">${money(L.estate)} <small>/ month</small></b>
                <ul><li>Security, garbage collection, streetlights, roads, drainage, the estate office</li><li>Also: special contributions and opening balances (arrears from before the system)</li><li><b>Confirmed by:</b> the estate team</li><li><b>Spent and reported by:</b> the estate team</li></ul></div>
              <div class="fl-lane avenue"><span class="fl-tag">${icon('trees')}Avenue account</span><b class="fl-amt">${money(L.avenue)} <small>/ month</small></b>
                <ul><li>The avenue's own needs and projects</li><li>Each of the avenues has its own separate account</li><li><b>Confirmed by:</b> that avenue's admin (or the estate team)</li><li><b>Spent and reported by:</b> that avenue's admin</li></ul></div>
            </div>
            ${note('scale-icon', 'Why two accounts', 'Each payment record carries an account label (estate or avenue). Avenue admins can only see, confirm and report on their own avenue\'s money; the estate team runs the estate account. A resident\'s statement shows both, on one page.')}`)}

          ${sec('cycle', '06', 'The monthly cycle', 'What happens every month, in order.', html`
            <div class="fl-timeline">
              ${[['receipt', 'Start of the month', 'An estate official clicks <b>Bill this month</b>. Every occupied household gets two bills: estate and avenue. Vacant and moved-out homes are skipped; running it twice never double-bills.'],
                ['wallet', 'Credit applied', 'If a household overpaid before, its credit is used up first: the new bill starts part-paid or fully paid.'],
                ['bell', 'Reminders', 'Any time, the office can send SMS reminders to households with a balance (an avenue admin only to their own avenue).'],
                ['smartphone', 'Residents pay', 'Avenue levy by M-Pesa to the avenue, then the M-Pesa message sent in the portal; estate levy to the estate bank account. See how money comes in below.'],
                ['calendar', `Due by the ${L.dueDay}th`, 'Bills not fully paid show as unpaid or partial; they stay open (arrears) until paid, oldest first.'],
                ['chart-column', 'Reports', 'Collection rate, arrears, avenue league and spending update as payments are confirmed.']].map(([i, t, p], k) => html`<div class="fl-tl"><span class="fl-dot">${icon(i)}</span><div><small>Step ${k + 1}</small><b>${t}</b><p>${raw(p)}</p></div></div>`)}
            </div>
            ${note('sparkles', 'Special contributions', `For one-off costs (e.g. a new gate motor), the estate team can bill every household (or one avenue's households) a fixed amount with a due date and an optional SMS + notice. These are collected into the estate account.`)}`)}

          ${sec('paying', '07', 'How money comes in', 'Payments are manual for now. When M-Pesa integration is switched on later (one switch in Estate settings), the automatic M-Pesa options join these.', html`
            <div class="fl-lanes">
              <div class="fl-lane avenue"><span class="fl-tag">${icon('trees')}Avenue levy</span><b class="fl-amt">M-Pesa + proof</b>
                <ul><li>The resident pays the avenue by M-Pesa (the avenue's till, paybill or number is shown in their portal)</li><li>They paste the M-Pesa confirmation message (or type the code) and can add a screenshot</li><li>The system reads the code, amount, date and recipient from the message</li><li><b>The avenue admin</b> checks it and confirms: receipt issued, reports updated</li></ul></div>
              <div class="fl-lane estate"><span class="fl-tag">${icon('landmark')}Estate levy</span><b class="fl-amt">Bank + statement</b>
                <ul><li>The resident pays the estate bank account with their <b>serial number as the reference</b></li><li><b>The estate team</b> uploads the bank statement (Excel, CSV or PDF)</li><li>The system matches each payment to a household by serial, phone or name</li><li>The team allocates it: receipt issued, reports updated (see Bank statements)</li></ul></div>
            </div>
            <h3>${icon('smartphone')}Avenue levy: M-Pesa proof, step by step</h3>
            ${flow([
              step('smartphone', 'Pays the avenue', 'By M-Pesa to the avenue till / paybill / number shown in the portal'),
              step('clipboard-paste', 'Sends the proof', 'Pastes the confirmation SMS (or types the code) in Levies & payments; optional screenshot'),
              step('search', 'System reads it', 'Code, amount, date, recipient and account are read; a code can only be used once'),
              step('user-check', 'Avenue admin checks', 'Sees the message, the screenshot and ticks for code, amount and account; confirms or rejects with a reason'),
              step('receipt', 'Receipt + reports', 'Bills paid oldest first, receipt issued, avenue report and collection rate update at once', 'ok'),
            ])}
            <h3>${icon('banknote')}Also available</h3>
            <div class="fl-ways">
              <div class="fl-way"><span class="fl-badge warn">By the office</span><span class="fl-ic">${icon('hand-coins')}</span><b>Cash, cheque or bank deposit at the office</b><p class="fl-small">The official records amount, method, reference and date in the console; it is applied to the bills at once and a receipt is issued. An avenue admin can only record payments into their avenue's account.</p></div>
              <div class="fl-way auto"><span class="fl-badge">When switched on</span><span class="fl-ic">${icon('zap')}</span><b>Automatic M-Pesa (coming)</b><p class="fl-small">Once the estate's M-Pesa (Daraja) account is connected and the switch in Estate settings is turned on, residents also get the M-Pesa PIN prompt and paybill-with-serial payments that confirm themselves, with no checking needed. Until then these options stay hidden.</p></div>
            </div>`)}

          ${sec('bank', '08', 'Bank statements: how estate money is matched', 'The estate account is reconciled from the bank statement, connected directly to the ledger, receipts and reports.', html`
            ${flow([
              step('upload', 'Upload', 'Estate team uploads the statement: Excel or CSV from internet banking, or a PDF statement'),
              step('eye', 'Check the preview', 'Every line is shown before importing; untick anything that should not come in'),
              step('copy', 'Duplicates skipped', 'Lines already imported from an earlier statement are recognised and skipped'),
              step('git-fork', 'Matched', 'Each payment is matched to a household: serial in the narration, then a resident\'s phone, then the name'),
              step('receipt', 'Allocated', 'The team allocates (one by one or all matched at once): receipt issued, estate reports updated', 'ok'),
            ])}
            <div class="fl-table-wrap"><table class="fl-table">
              <thead><tr><th>What the system sees</th><th>What it does</th></tr></thead>
              <tbody>
                <tr><td><b>Serial number</b> in the narration (e.g. VHR0347JM)</td><td>Matched to that household: <b>Sure</b></td></tr>
                <tr><td><b>Phone number</b> of a registered resident</td><td>Matched to their household: <b>Sure</b></td></tr>
                <tr><td><b>Full name</b> of a resident</td><td>Matched: <b>Likely</b> (check before allocating)</td></tr>
                <tr><td>Part of a name, or a name shared by two households</td><td>Shown as <b>Check</b> or "to assign": the team picks the household</td></tr>
                <tr><td>Nothing recognisable</td><td>Waits in "To assign"; the team assigns the household by hand</td></tr>
                <tr><td>Money going out, bank charges, interest, reversals</td><td>Set aside automatically (never allocated to anyone)</td></tr>
              </tbody></table></div>
            <div class="fl-grid2">
              ${note('folder-open', 'Every statement is kept', 'The original file is saved with each import, together with its period, totals, how many lines were matched, assigned and set aside, and who uploaded it. Download the reconciliation as a spreadsheet any time.')}
              ${note('megaphone', 'Tell residents', raw('Ask residents to put their <b>serial number</b> (e.g. VHR0347JM) as the bank or M-Pesa reference: those payments match themselves.'), 'ok')}
            </div>`)}

          ${sec('applying', '09', 'How a payment is applied', 'The same rule is used for every payment, whichever way it came in.', html`
            <ol class="fl-rules">
              <li><b>Chosen bills first.</b> If the resident picked specific bills, those are paid first.</li>
              <li><b>Then the oldest.</b> Any remaining money pays the oldest unpaid bills, month by month.</li>
              <li><b>One receipt per account.</b> Money that went to estate bills gets an estate receipt; money that went to avenue bills gets an avenue receipt.</li>
              <li><b>Leftover becomes credit.</b> Anything left after every bill is paid is saved as credit and used automatically on the next bills.</li>
            </ol>
            <h3>Worked example</h3>
            <p class="fl-p">House 12 owes October and November: estate ${money(L.estate)} and avenue ${money(L.avenue)} each month, ${money(total * 2)} in total. They pay <b>${money(total * 2 + 500)}</b> (for example cash at the office, recorded against both accounts in turn).</p>
            <div class="fl-table-wrap"><table class="fl-table num">
              <thead><tr><th>Order</th><th>Bill</th><th>Amount due</th><th>Paid from this payment</th><th>Account</th></tr></thead>
              <tbody>
                <tr><td>1</td><td>October avenue levy</td><td>${money(L.avenue)}</td><td>${money(L.avenue)}</td><td><span class="fl-pill avenue">Avenue</span></td></tr>
                <tr><td>2</td><td>October estate levy</td><td>${money(L.estate)}</td><td>${money(L.estate)}</td><td><span class="fl-pill estate">Estate</span></td></tr>
                <tr><td>3</td><td>November avenue levy</td><td>${money(L.avenue)}</td><td>${money(L.avenue)}</td><td><span class="fl-pill avenue">Avenue</span></td></tr>
                <tr><td>4</td><td>November estate levy</td><td>${money(L.estate)}</td><td>${money(L.estate)}</td><td><span class="fl-pill estate">Estate</span></td></tr>
                <tr class="fl-sum"><td></td><td>Left over</td><td></td><td>${money(500)}</td><td>Saved as estate credit</td></tr>
              </tbody></table></div>
            <div class="fl-grid2">
              ${note('receipt', 'Receipts issued', raw(`Two receipts: an <b>estate receipt</b> for ${money(L.estate * 2 + 500)} (two estate levies + ${money(500)} credit) and an <b>avenue receipt</b> for ${money(L.avenue * 2)}.`), 'ok')}
              ${note('wallet', 'Next month', `When December is billed, the ${money(500)} credit is used first: the December estate bill starts with ${money(500)} already paid.`, 'ok')}
            </div>`)}

          ${sec('receipts', '10', 'Receipts and credit', '', html`
            <div class="fl-cards three">
              ${[['receipt', 'Numbered in order', 'Every confirmed payment gets the next number (VHR-RCP-000001, 000002, …). Numbers are issued inside the same step that marks the bills paid, so there are no gaps or duplicates.'],
                ['download', 'Always available', 'Residents open and print any receipt from their portal at any time; the office can open every receipt from the console.'],
                ['wallet', 'Credit is automatic', 'Overpayments become credit on the household (estate or avenue) and are used by the next billing run without anyone having to remember.']].map(([i, t, p]) => html`<div class="fl-card"><span class="fl-ic">${icon(i)}</span><b>${t}</b><p>${p}</p></div>`)}
            </div>`)}

          ${sec('spending', '11', 'Spending and balances', 'Money going out is recorded against the same two accounts.', html`
            ${flow([
              step('banknote', 'Expense recorded', 'Amount, category (security, garbage, lighting, repairs…), date, supplier and receipt/invoice.'),
              step('scale-icon', 'Right account', 'Estate team: estate expenses. Avenue admin: only their own avenue\'s expenses.'),
              step('chart-column', 'Budgets', 'The estate team sets yearly budgets; reports compare spending against them.'),
              step('wallet', 'Balance', 'Account balance = confirmed levies in − expenses out, shown on the dashboard and in reports.', 'ok'),
            ])}
            <div class="fl-formula"><span>${icon('landmark')}Estate balance</span><b>=</b><span>all confirmed estate payments</span><b>−</b><span>all estate expenses</span></div>
            <div class="fl-formula"><span>${icon('trees')}Avenue balance</span><b>=</b><span>that avenue's confirmed avenue payments</span><b>−</b><span>that avenue's expenses</span></div>`)}

          ${sec('reports', '12', 'Reports and open books', 'Everyone can see where the money goes, without seeing other people\'s private details.', html`
            <div class="fl-table-wrap"><table class="fl-table">
              <thead><tr><th>Report</th><th>Shows</th><th>Who sees it</th></tr></thead>
              <tbody>
                <tr><td><b>My statement</b></td><td>Every bill, payment and receipt of the household; download as a spreadsheet</td><td>The household's residents, the office</td></tr>
                <tr><td><b>Avenue report</b></td><td>Billed vs collected this month, house-by-house paid / partial / unpaid (house numbers only, no names), 6-month trend, avenue spending, avenue balance</td><td>Residents of that avenue, its admin, the estate team</td></tr>
                <tr><td><b>Estate report</b></td><td>Every avenue's collection, the 6-month trend, estate spending by category vs budget, estate balance</td><td>Every resident and the whole team</td></tr>
                <tr><td><b>Arrears</b></td><td>Households with open balances, how much and since when; send reminders from here</td><td>The office (avenue admins: their avenue)</td></tr>
                <tr><td><b>Avenue league</b></td><td>Avenues ranked by this month's collection rate</td><td>Everyone signed in</td></tr>
              </tbody></table></div>
            ${note('percent', 'Collection rate', 'Collection rate = amount paid on this month\'s bills ÷ amount billed this month. 100% means every bill for the month is fully paid.')}`)}

          ${sec('safeguards', '13', 'Money safeguards', 'What stops mistakes and fraud.', html`
            <div class="fl-cards">
              ${[['lock', 'Server-only money', 'No screen can create or edit a bill, payment or receipt directly; the database refuses. Only the server can, after checking the person and the numbers.'],
                ['copy-x', 'No duplicates', 'An M-Pesa code can only be used once, and a bank statement line already imported is skipped; nothing is counted twice.'],
                ['search', 'Proof is read, not trusted', 'The server itself reads the pasted M-Pesa message; the admin sees ticks for code, amount and account before confirming.'],
                ['shield-check', 'Right person confirms', 'Avenue money can only be confirmed by that avenue\'s admin or the estate team; estate money only by the estate team.'],
                ['message-square-warning', 'Rejections need a reason', 'A rejected payment keeps the reason and who rejected it, visible to the resident.'],
                ['key-round', 'Safaricom callbacks protected', 'The M-Pesa confirmation addresses contain a secret, so nobody can fake a "payment received" message.'],
                ['history', 'Everything logged', 'Every billing run, confirmation, rejection, recorded payment and setting change is written to the activity log with who and when.']].map(([i, t, p]) => html`<div class="fl-card"><span class="fl-ic">${icon(i)}</span><b>${t}</b><p>${p}</p></div>`)}
            </div>`)}

          ${sec('comms', '14', 'Notices, chat, issues and visitors', '', html`
            <div class="fl-grid2">
              <div class="fl-block"><h3>${icon('megaphone')}Notices</h3><p>The office posts a notice to the whole estate or one avenue (avenue admins: their avenue). It appears in residents' portals at once; optionally by SMS to every phone, and estate notices can also be shown on the public website.</p></div>
              <div class="fl-block"><h3>${icon('messages-square')}Chat</h3><p>Every avenue has a private group, plus an estate-wide group and one-to-one messages. Photos, documents, voice notes, emoji, replies and read ticks. Only verified residents and the team can read a group.</p></div>
              <div class="fl-block"><h3>${icon('wrench')}Complaints and requests</h3>${flow([step('camera', 'Reported', 'Resident reports with a photo'), step('user-cog', 'Handled', 'Assigned, updated, escalated, or turned into a work order'), step('circle-check', 'Resolved', 'Resident follows every update', 'ok')], 'mini')}</div>
              <div class="fl-block"><h3>${icon('id-card')}Visitors</h3>${flow([step('user-plus', 'Pre-registered', 'Resident adds a visitor and date'), step('hash', 'Gate code', 'A 6-digit code is issued'), step('door-open', 'Checked in/out', 'Guards check the code at the gate', 'ok')], 'mini')}</div>
            </div>`)}

          ${sec('security', '15', 'Security and privacy', '', html`
            <ul class="fl-list">
              <li>${icon('key-round')}<span><b>Team sign-in:</b> email + password issued by an administrator; sessions end when the browser closes and after 30 minutes without activity.</span></li>
              <li>${icon('fingerprint')}<span><b>Resident sign-in:</b> serial + phone; a resident session can never open the console.</span></li>
              <li>${icon('lock')}<span><b>Setup page:</b> creates the first administrator once, then locks itself. Administrators can see and control the lock in Site security.</span></li>
              <li>${icon('eye-off')}<span><b>Privacy:</b> reports show house numbers, not names or phones; phones in the directory only if the resident chooses.</span></li>
              <li>${icon('shield-check')}<span><b>Protection:</b> limits on repeated form submissions, strict browser security headers, and database rules that keep every private record private.</span></li>
            </ul>`)}

          ${sec('extras', '16', 'Our Stars, the assistant and the app', '', html`
            <div class="fl-cards three">
              ${[['award', 'Our Stars', 'The Hall of Fame. The estate team adds residents\' achievements in the console; only entries set to "Published" appear on the website. Anyone can nominate through the contact form.'],
                ['message-circle', 'Ask VHR', 'The website assistant answers questions about levies, serials, visitors, security and contacts. It never sees anyone\'s account.'],
                ['download', 'Install as an app', '"Get the app" in the footer installs VHR on phones (Android prompt; iPhone: Share → Add to Home Screen). It opens straight to the portal.']].map(([i, t, p]) => html`<div class="fl-card"><span class="fl-ic">${icon(i)}</span><b>${t}</b><p>${p}</p></div>`)}
            </div>`)}

          ${sec('faq', '17', 'Owners\' questions', '', html`
            <div class="fl-faq">
              ${[['A resident paid the estate bank without their serial as the reference. What happens?', 'The statement line is still matched by their phone or name when possible; otherwise it waits under "To assign" in Bank statements and the team picks the household. It is then allocated and receipted as usual.'],
                ['How does the avenue admin know an M-Pesa message is genuine?', 'The system reads the code, amount, date and recipient from the message and shows ticks; the admin compares them with the avenue M-Pesa account and confirms. The same code can never be used twice.'],
                ['When M-Pesa is integrated, what changes?', 'An administrator ticks one switch in Estate settings. Residents then also get the automatic M-Pesa prompt and paybill payments that confirm themselves. Everything else (receipts, reports, bank statements) stays the same.'],
                ['Someone paid too much. Is the money lost?', 'No. It is saved as credit on the household and used automatically when the next bills are created.'],
                ['Can an avenue admin touch estate money?', 'No. They can only confirm, record and report on their own avenue\'s levy. Estate money is handled by the estate team.'],
                ['Can anyone edit or delete a receipt?', 'No. Receipts are created by the server when a payment is confirmed and cannot be edited from any screen.'],
                ['A resident says they paid but there is no receipt. Where do I look?', 'Console → Payments & receipts. M-Pesa messages wait for confirmation there; estate bank payments are under Bank statements (To allocate / To assign).'],
                ['How do I see who did what?', 'Console → Activity log (administrators). Every money action, setting change and team change is listed with the person and time.'],
                ['What if we change the levy amounts?', 'An administrator changes them in Estate settings. The new amounts apply from the next billing run; bills already created keep their amounts.'],
                ['What happens when a family moves out?', 'Mark the household "moved out". Its residents lose access immediately, it stops being billed, and its past records and receipts remain.']].map(([q, a]) => html`<details class="fl-q"><summary>${q}${icon('chevron-down')}</summary><p>${a}</p></details>`)}
            </div>
            <p class="fl-p muted" style="margin-top:22px">This page describes the system as built. For anything not covered, contact the developer.</p>`)}

        </div>
      </div>`;
  });

  // Highlight the section being read in the table of contents.
  const links = $$('[data-toc]', page.root);
  const io = new IntersectionObserver((entries) => entries.forEach((en) => { if (en.isIntersecting) links.forEach((a) => a.classList.toggle('on', a.dataset.toc === en.target.id)); }), { rootMargin: '-30% 0px -60% 0px' });
  $$('.fl-sec', page.root).forEach((s) => io.observe(s));
  page.on(page.root, 'click', (e) => { if (e.target.closest('[data-print]')) window.print(); });
  return () => { io.disconnect(); page.cleanup(); };
}
