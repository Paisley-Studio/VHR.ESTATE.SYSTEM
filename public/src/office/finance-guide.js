// Finance documentation: how the estate system handles money, from the levy bill to the receipt and
// the remittance report, with diagrams. Read-only; opens for everyone who works on the books (the
// Treasury, Compliance & Audit, the estate team). Keep it in step with routes/recon.js and routes/bank.js.
import { html, mount, $$ } from '../core/dom.js';
import { icon, pageHead } from '../components/ui.js';

const arrow = html`<span class="fg-arrow" aria-hidden="true">${icon('arrow-right')}</span>`;
const flow = (steps) => html`<div class="fg-flow">${steps.map(([ic, t, s], i) => html`${i ? arrow : ''}<div class="fg-step"><span class="fg-n">${i + 1}</span>${icon(ic)}<b>${t}</b><small>${s}</small></div>`)}</div>`;
const table = (head, rows) => html`<div class="table-wrap"><table class="table fg-table"><thead><tr>${head.map((h) => html`<th>${h}</th>`)}</tr></thead><tbody>${rows.map((r) => html`<tr>${r.map((c, i) => (i ? html`<td>${c}</td>` : html`<td><b>${c}</b></td>`))}</tr>`)}</tbody></table></div>`;
const note = (ic, text, tone = 'info') => html`<div class="fg-note tone-${tone}">${icon(ic)}<p>${text}</p></div>`;

const SECTIONS = [
  ['big', 'The big picture', 'map'],
  ['in', 'How money comes in', 'hand-coins'],
  ['read', 'Reading a bank statement', 'file-spreadsheet'],
  ['recon', 'Reconciling against a statement', 'scan-line'],
  ['checks', 'The checks, one by one', 'list-checks'],
  ['act', 'What to do with each result', 'check-check'],
  ['life', 'The life of a payment', 'workflow'],
  ['apply', 'How approved money is applied', 'receipt'],
  ['unclaimed', 'Money nobody claimed', 'landmark'],
  ['reports', 'Reports and the audit trail', 'file-down'],
  ['who', 'Who can do what', 'users-round'],
  ['faq', 'Common questions', 'circle-help'],
];

// The decision the system makes for every payment, as a diagram (SVG, follows the theme colours).
const decision = html`<figure class="fg-figure"><svg viewBox="0 0 860 470" role="img" aria-labelledby="fg-dt-t" class="fg-svg">
  <title id="fg-dt-t">How each payment is judged against the chosen statement</title>
  <defs><marker id="fg-ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" class="fg-ah"/></marker></defs>
  <g class="fg-box start"><rect x="20" y="20" width="230" height="56" rx="12"/><text x="135" y="44">Payment sent for review</text><text x="135" y="62" class="sm">code · amount · date · serial</text></g>
  <path d="M250 48H300" class="fg-line" marker-end="url(#fg-ah)"/>
  <g class="fg-box q"><rect x="300" y="20" width="250" height="56" rx="12"/><text x="425" y="44">Is the code on this statement,</text><text x="425" y="62">within the chosen dates?</text></g>
  <path d="M550 48H600" class="fg-line" marker-end="url(#fg-ah)"/><text x="575" y="40" class="lbl">no</text>
  <g class="fg-box mute"><rect x="600" y="20" width="240" height="56" rx="12"/><text x="720" y="44">Not on this statement</text><text x="720" y="62" class="sm">check the code · send back · wait</text></g>
  <path d="M425 76V120" class="fg-line" marker-end="url(#fg-ah)"/><text x="440" y="102" class="lbl">yes</text>
  <g class="fg-box q"><rect x="300" y="120" width="250" height="56" rx="12"/><text x="425" y="144">Is the code or the bank line</text><text x="425" y="162">already used by someone else?</text></g>
  <path d="M550 148H600" class="fg-line" marker-end="url(#fg-ah)"/><text x="575" y="140" class="lbl">yes</text>
  <g class="fg-box bad"><rect x="600" y="120" width="240" height="56" rx="12"/><text x="720" y="144">Code or line already used</text><text x="720" y="162" class="sm">never approved twice: reject or fix</text></g>
  <path d="M425 176V220" class="fg-line" marker-end="url(#fg-ah)"/><text x="440" y="202" class="lbl">no</text>
  <g class="fg-box q"><rect x="300" y="220" width="250" height="56" rx="12"/><text x="425" y="244">Same amount as the statement?</text><text x="425" y="262" class="sm">(within KES 1)</text></g>
  <path d="M550 248H600" class="fg-line" marker-end="url(#fg-ah)"/><text x="575" y="240" class="lbl">no</text>
  <g class="fg-box warn"><rect x="600" y="220" width="240" height="56" rx="12"/><text x="720" y="244">Amount differs</text><text x="720" y="262" class="sm">approve bank amount · correct · send back</text></g>
  <path d="M425 276V320" class="fg-line" marker-end="url(#fg-ah)"/><text x="440" y="302" class="lbl">yes</text>
  <g class="fg-box q"><rect x="300" y="320" width="250" height="56" rx="12"/><text x="425" y="344">Do the sender's name and the</text><text x="425" y="362">serial used belong to the resident?</text></g>
  <path d="M550 348H600" class="fg-line" marker-end="url(#fg-ah)"/><text x="575" y="340" class="lbl">no</text>
  <g class="fg-box warn"><rect x="600" y="320" width="240" height="56" rx="12"/><text x="720" y="344">Confirm who paid</text><text x="720" y="362" class="sm">family/tenant? approve · else send back</text></g>
  <path d="M425 376V408" class="fg-line" marker-end="url(#fg-ah)"/><text x="440" y="396" class="lbl">yes</text>
  <g class="fg-box ok"><rect x="300" y="408" width="250" height="50" rx="12"/><text x="425" y="438">Checks out: approve</text></g>
  <g class="fg-box mute"><rect x="20" y="320" width="230" height="56" rx="12"/><text x="135" y="344">Dated outside the dates?</text><text x="135" y="362" class="sm">not judged: waits for its statement</text></g>
  <path d="M300 48H275Q262 48 262 61V335Q262 348 250 348" class="fg-line dash" marker-end="url(#fg-ah)"/>
</svg><figcaption>Every payment waiting for review goes down this ladder. It stops at the first problem found, but every check is still shown on the card.</figcaption></figure>`;

// The life of a payment: its states and who moves it.
const lifecycle = html`<figure class="fg-figure"><svg viewBox="0 0 860 250" role="img" aria-labelledby="fg-lc-t" class="fg-svg">
  <title id="fg-lc-t">The states of a payment</title>
  <defs><marker id="fg-ah2" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" class="fg-ah"/></marker></defs>
  <g class="fg-box start"><rect x="20" y="95" width="170" height="60" rx="12"/><text x="105" y="120">Resident sends</text><text x="105" y="138" class="sm">code + amount (+ proof)</text></g>
  <path d="M190 125H250" class="fg-line" marker-end="url(#fg-ah2)"/>
  <g class="fg-box warn"><rect x="250" y="95" width="170" height="60" rx="12"/><text x="335" y="120">Under review</text><text x="335" y="138" class="sm">status: pending</text></g>
  <path d="M420 110L560 45" class="fg-line" marker-end="url(#fg-ah2)"/><text x="470" y="62" class="lbl">Approve</text>
  <g class="fg-box ok"><rect x="560" y="15" width="280" height="60" rx="12"/><text x="700" y="40">Approved · receipt issued</text><text x="700" y="58" class="sm">bills paid, resident notified, line allocated</text></g>
  <path d="M420 125H560" class="fg-line" marker-end="url(#fg-ah2)"/><text x="490" y="117" class="lbl">Send back</text>
  <g class="fg-box q"><rect x="560" y="95" width="280" height="60" rx="12"/><text x="700" y="120">Sent back to the resident</text><text x="700" y="138" class="sm">status: returned, with your reason</text></g>
  <path d="M700 155V205H335V155" class="fg-line dash" marker-end="url(#fg-ah2)"/><text x="517" y="198" class="lbl">resident corrects and resends → checked again</text>
  <path d="M335 95V60Q335 40 315 40H210" class="fg-line" marker-end="url(#fg-ah2)"/><text x="262" y="32" class="lbl">Reject</text>
  <g class="fg-box bad"><rect x="20" y="15" width="190" height="50" rx="12"/><text x="115" y="45">Rejected (with reason)</text></g>
</svg><figcaption>"Correct it myself" keeps the payment under review and checks it again at once.</figcaption></figure>`;

export default function financeGuide({ el, route }) {
  const office = route.office || 'finance';
  const link = (key, text) => html`<a href="/admin/${office}/${key}">${text}</a>`;
  mount(el, html`
    ${pageHead({ title: 'Finance documentation', icon: 'book-open', lede: 'How the system handles the estate\'s money, step by step: from the monthly levy bill to the receipt, the bank statement and the remittance report. Read it once; come back whenever something looks odd.',
      actions: html`<a class="btn" href="/admin/${office}/reconcile">${icon('scan-line')}Review & reconcile</a><button class="btn btn-ghost" data-print>${icon('printer')}Print</button>` })}
    <div class="fg-grid">
      <nav class="fg-toc card" aria-label="On this page">${SECTIONS.map(([id, t, ic]) => html`<a href="#fg-${id}" data-go="${id}">${icon(ic)}<span>${t}</span></a>`)}</nav>
      <article class="fg-doc">

        <section id="fg-big" class="card fg-sec"><h2>${icon('map')}The big picture</h2>
          <p>Every shilling follows the same road. The estate bills each household, the resident pays into the estate account and tells the system the payment code, Finance checks that code against the bank statement, and only then is it receipted and counted.</p>
          ${flow([['receipt', 'Levy billed', 'Monthly bills per household (Billing & levies)'], ['smartphone', 'Resident pays', 'M-Pesa or bank, into the estate account'], ['send', 'Sends the code', 'Pay → levy, amount, code, screenshot'], ['file-spreadsheet', 'Statement uploaded', 'Finance uploads the bank statement'], ['scan-line', 'Reconciled', 'Code, amount, name, serial checked'], ['badge-check', 'Approved', 'Receipt, bills cleared, resident told'], ['file-down', 'Reported', 'Remittance report, PDF or Excel']])}
          ${note('shield-check', 'Nothing is counted as paid until Finance approves it. The bank statement is the proof; what a resident types is only a claim until it is matched.', 'ok')}
        </section>

        <section id="fg-in" class="card fg-sec"><h2>${icon('hand-coins')}How money comes in</h2>
          <p>There are four doors. All of them end in the same ledger and the same kind of receipt.</p>
          ${table(['Door', 'What happens', 'Where you handle it'], [
            ['Resident sends a code', 'The resident pays, then taps Pay in their portal and sends the levy, amount, payment code and screenshots. It waits as "under review".', link('reconcile', 'Review & reconcile')],
            ['Money on the statement with no code sent', 'A credit on the uploaded statement that no resident claimed. The system guesses the household from the serial, phone or name in the narration.', link('bank', 'Bank statements')],
            ['Cash or other payment at the office', 'The office records it directly against the household.', link('payments', 'Payments & receipts')],
            ['M-Pesa integration (only if switched on)', 'Paybill / prompt payments confirmed by Safaricom are receipted automatically.', 'Estate settings'],
          ])}
          ${note('key-round', 'Residents use their serial number (e.g. VHR-03-47JM) as the payment reference. That serial is how the system later recognises whose money it is.')}
        </section>

        <section id="fg-read" class="card fg-sec"><h2>${icon('file-spreadsheet')}Reading a bank statement</h2>
          <p>The statement is read in your browser (CSV, Excel or PDF; a password-protected PDF is unlocked with the password you type, which is never saved). Every line becomes date, narration, money in and money out. Then the server:</p>
          ${flow([['file-text', 'Saves the file', 'The original stays attached to the upload'], ['fingerprint', 'Saves each line once', 'A re-upload never duplicates a line'], ['ban', 'Sets aside', 'Money out, bank charges, interest, reversals'], ['file-search', 'Scrapes the codes', 'Every payment code in each narration'], ['user-search', 'Finds the sender', 'Serial → phone → name in the narration']])}
          ${table(['Scraped from a line', 'How', 'Used for'], [
            ['Payment code', 'Any 8–14 character mix of letters and digits (M-Pesa codes, bank references)', 'Matching the code the resident sent'],
            ['Amount', 'The money-in column', 'Checking the amount the resident typed'],
            ['Serial number', 'Anything like VHR-03-47JM (with or without dashes)', 'Knowing which household pushed the money'],
            ['Phone number', '07…, 01… or 254… numbers', 'Recognising a resident when there is no serial'],
            ['Sender name', 'The name words in the narration', 'Confirming the payer is the resident (or noticing it is someone else)'],
          ])}
          ${note('copy', 'Upload overlapping statements freely. A line saved before is not saved again, but it still belongs to the new statement too, so reconciling against the new document sees every line printed on it.')}
        </section>

        <section id="fg-recon" class="card fg-sec"><h2>${icon('scan-line')}Reconciling against a statement</h2>
          <p>On ${link('reconcile', 'Review & reconcile')} you <b>choose the statement</b> to reconcile against. Only that document is used: nothing from other statements is mixed in. You may also choose the dates to check, for example a statement that runs from last November can be checked only from 1 June. Both dates are optional.</p>
          ${flow([['file-text', 'Choose the statement', 'From every statement uploaded'], ['calendar-days', 'Dates (optional)', 'Check from … up to …'], ['scan-line', 'Press Reconcile', 'Every waiting payment is checked'], ['rows-3', 'Read the results', 'Checks out · Problems · Not on it · Unclaimed']])}
          ${decision}
          ${note('calendar-days', 'A payment the resident dated outside the chosen dates is not judged against this statement at all: it simply waits for the statement that covers it. Only payments dated inside the dates and missing from the document are listed as "Not on this statement".', 'warn')}
        </section>

        <section id="fg-checks" class="card fg-sec"><h2>${icon('list-checks')}The checks, one by one</h2>
          <p>Each payment card shows every check with a tick, a warning or a cross, and a sentence saying exactly what was compared.</p>
          ${table(['Check', 'Compares', 'Passes when', 'If it fails'], [
            ['Payment code', 'The code the resident sent with the codes scraped from the statement', 'The code is printed on a money-in line', '"Not on this statement": typo, wrong account, or paid after the statement ends'],
            ['Amount', 'What the resident typed with the money-in on that line', 'They agree within KES 1', '"Amount differs": the card shows both and the difference'],
            ['Sender name', 'The resident\'s names with the name on the bank line', 'Any of the resident\'s names appears', '"Confirm who paid": a spouse, tenant or relative may have paid'],
            ['Serial number', 'The serial pushed with the payment with the resident\'s own serial', 'Same serial, or no serial on the line', '"Confirm who paid": the money may be another household\'s'],
            ['Date', 'The day the resident said they paid with the bank date', 'Within 7 days', 'A warning only; it does not block approval'],
            ['Used once', 'Other payments and receipts', 'No one else uses this code or line', '"Code or line already used": never approve it twice'],
          ])}
        </section>

        <section id="fg-act" class="card fg-sec"><h2>${icon('check-check')}What to do with each result</h2>
          ${table(['Result', 'Usually', 'Buttons'], [
            ['Checks out', 'Approve. Tick some, or approve all in one tap.', 'Approve · Approve all'],
            ['Amount differs', 'If the bank is right, approve the statement amount. If the resident mistyped, correct it yourself or send it back.', 'Approve statement amount · Correct it myself · Send back'],
            ['Confirm who paid', 'Call or message the resident. If a family member or tenant paid for them, approve. Otherwise send back.', 'Approve · Send back · Reject'],
            ['Code or line already used', 'Find the other payment (search the code). Reject the copy with a reason.', 'Correct · Send back · Reject'],
            ['Not on this statement', 'Check the code on the screenshot. If it is a typo, correct it. If it is on a later statement, leave it waiting.', 'Correct · Send back · Approve anyway · Reject'],
          ])}
          ${table(['Button', 'What happens'], [
            ['Approve', 'The money is applied to the household\'s bills, a receipt number is issued, the resident is notified and the statement line is marked as used.'],
            ['Correct it myself', 'You change the code or amount; the original is kept on the record with your note, and the payment is checked again at once.'],
            ['Send back to resident', 'The resident is notified and sees your message on their payments page. They correct it and press "Correct and resend"; it comes back to Review & reconcile to be checked again.'],
            ['Reject', 'The payment is closed with your reason, which the resident sees. Any statement line it held is released.'],
          ])}
        </section>

        <section id="fg-life" class="card fg-sec"><h2>${icon('workflow')}The life of a payment</h2>${lifecycle}</section>

        <section id="fg-apply" class="card fg-sec"><h2>${icon('receipt')}How approved money is applied</h2>
          ${flow([['target', 'Chosen levy first', 'The bills of the levy the resident picked'], ['calendar-days', 'Oldest month first', 'This year\'s months, oldest to newest'], ['history', 'Then old arrears', 'Balances brought forward'], ['coins', 'Extra becomes credit', 'Used on the next bills automatically']])}
          <p>The estate levy and the avenue levy are separate accounts: each gets its own receipt number. The receipt shows the date the bank received the money, not the day it was approved.</p>
        </section>

        <section id="fg-unclaimed" class="card fg-sec"><h2>${icon('landmark')}Money nobody claimed</h2>
          <p>Credits on the chosen statement that no resident sent a code for are listed under <b>Unclaimed money</b>. Open ${link('bank', 'Bank statements')} (choose the same statement in its filter) and for each line:</p>
          ${table(['Action', 'When'], [['Allocate', 'The household was found (by serial, phone or name) and it is right: the money is applied and receipted like any payment.'], ['Assign', 'The system guessed wrong or found nobody: choose the household by hand, then allocate.'], ['Set aside', 'It is not a levy payment (a refund, a transfer, a donation). Give the reason.']])}
          ${note('info', 'If a resident later sends the code for a line that is still unclaimed, reconciling picks it up and the line moves to that payment.')}
        </section>

        <section id="fg-reports" class="card fg-sec"><h2>${icon('file-down')}Reports and the audit trail</h2>
          <p><b>Reconciliation report</b> (on Review & reconcile): every payment approved in a period, totals per levy, what is still being resolved and the bank money nobody claimed, as a PDF on the estate letterhead with signature lines, or as an Excel workbook.</p>
          <p><b>Activity log</b>: every upload, reconciliation, approval, correction, return and rejection is written down with who did it and when. Corrections keep the original code and amount.</p>
        </section>

        <section id="fg-who" class="card fg-sec"><h2>${icon('users-round')}Who can do what</h2>
          ${table(['Who', 'Can'], [['Treasurer and Assistant Treasurer', 'Everything on this page: upload statements, reconcile, approve, correct, send back, reject, allocate, reports.'], ['Compliance & Audit', 'See everything, change nothing.'], ['Estate administrator and team', 'Everything the Treasury can do.'], ['Avenue admins', 'Confirm payments for their own avenue\'s levy only.'], ['Residents', 'Send payments, correct the ones sent back, see their receipts.']])}
        </section>

        <section id="fg-faq" class="card fg-sec"><h2>${icon('circle-help')}Common questions</h2>
          <details><summary>I uploaded a statement and see payments that are not on it.</summary><p>Look at the tab. "Checks out" and "Problems" are only payments found on the chosen statement. "Not on this statement" lists payments dated inside your chosen dates whose code is missing from it. Narrow the dates if the statement is long, or leave them waiting for the next statement.</p></details>
          <details><summary>I uploaded the same statement twice.</summary><p>No harm: lines are saved once. Both uploads appear in the statement list; either gives the same result.</p></details>
          <details><summary>A resident paid for their neighbour.</summary><p>It shows as "Confirm who paid" because the serial or name belongs to someone else. Confirm with both, then approve it on the household it was meant for, or correct it.</p></details>
          <details><summary>The resident typed the wrong code.</summary><p>Look at their screenshot, then "Correct it myself", or "Send back" so they fix it. It is checked again straight away.</p></details>
          <details><summary>Something was approved by mistake.</summary><p>Open ${link('payments', 'Payments & receipts')} and void the payment with a reason (needs delete permission). The household's bills reopen and the activity log keeps the record.</p></details>
        </section>
      </article>
    </div>`);
  el.addEventListener('click', (e) => {
    if (e.target.closest('[data-print]')) { $$('details', el).forEach((d) => { d.open = true; }); print(); return; }
    const go = e.target.closest('[data-go]');
    if (go) { e.preventDefault(); document.getElementById(`fg-${go.dataset.go}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  });
}
