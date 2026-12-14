// /privacy: the Privacy Notice (Kenya Data Protection Act, 2019). It describes only what the platform
// really does (checked against the code on 2026-12-09). Approved by the Board of Management.
// Version: config/legal.js (PRIVACY_VERSION).
import { html } from '../core/dom.js';
import { sitePage, pageHero } from './layout.js';
import { PRIVACY_VERSION, TERMS_DATE } from '../config/legal.js';

export default async function legal({ el, path }) {
  document.title = 'Privacy Notice · Vigilance Homes';
  const page = await sitePage(el, path, ({ estate: e }) => html`
    ${pageHero({ eyebrow: 'Your data', title: 'Privacy Notice', text: `How ${e.name} handles residents' and visitors' information. Version ${PRIVACY_VERSION}, ${TERMS_DATE}.`, crumbs: [[null, 'Privacy']] })}
    <section class="site-sec"><div class="site-wrap prose legal-doc" style="max-width:860px">
      <h3>Who is responsible</h3>
      <p>The data controller is ${e.name}, acting through its Board of Management. Questions about your data go to the estate office${e.email ? html` at <a href="mailto:${e.email}">${e.email}</a>` : ''}.</p>
      <p>Paisley Kreatives Agency builds and maintains the platform for the estate and processes data only on the estate's instructions, as a data processor.</p>

      <h3>What we keep</h3>
      <ul>
        <li><b>Residents and households:</b> names, phone numbers, email (optional), house and avenue, household members, tenants and caretakers you add, relationship to the account holder, profile photo and anything you choose to add to your profile.</li>
        <li><b>Levies and payments:</b> levies billed, payments recorded and balances; the M-Pesa confirmation text you paste in to report a payment; and estate bank statement lines imported by the estate team to match payments.</li>
        <li><b>Visitors and the gate:</b> visitor names, phone numbers, ID numbers (where given), vehicle registration numbers, expected arrival and departure, the host's signature on the pass, and check-in and check-out times with the gateman's initials.</li>
        <li><b>Communication:</b> messages, photos, documents and voice notes you send in avenue groups and private chats; notices; and a record of SMS sent by the estate (one-time codes and serial numbers are never kept in that record).</li>
        <li><b>Service desk:</b> issues, complaints and requests you report, with any photos.</li>
        <li><b>Security and accounts:</b> sign-in records, two-step verification events for the estate team, Terms acceptances (version, date and time) and an activity log of administrative changes.</li>
        <li><b>Devices:</b> if you allow notifications, your browser's push subscription. On the public website (not the portal or console), Google Analytics for Firebase records anonymous usage statistics.</li>
      </ul>

      <h3>Why we use it</h3>
      <p>To run the estate: billing and receipting levies, confirming payments, security at the gate and visitor management, maintenance, garbage and utilities, keeping residents informed, and the estate and avenue reports residents use to follow the money. The legal bases are the performance of the estate's obligations to its residents, its legitimate interests in operating a secure estate, compliance with law and, where asked, your consent (for example push notifications). We never sell your data or use it for marketing.</p>

      <h3>Who sees what</h3>
      <p>Estate officials see estate records. Your avenue admin sees your avenue's records. Gatemen see the passes expected at the gate. Neighbours see only your public profile (name, photo, house, and anything you choose to add) and what you post in a group. Phone numbers stay private unless you choose to show yours. Avenue and estate reports show collection totals and payment status per house, never phone numbers or personal details.</p>

      <h3>Service providers</h3>
      <p>The platform relies on these providers, which process data on the estate's behalf:</p>
      <ul>
        <li><b>Google (Firebase):</b> sign-in and the database; Google Analytics on public pages; Google Fonts.</li>
        <li><b>Cloudflare:</b> website hosting, the server that checks every request, and private file storage.</li>
        <li><b>SMS:</b> Mobilesasa, through Paisley Kreatives Agency's message relay, and Africa's Talking where configured. They receive the phone number and the message.</li>
        <li><b>Browser push services</b> (such as Google, Apple and Mozilla) deliver notifications you allow.</li>
        <li><b>Anthropic (Claude):</b> when enabled, the website assistant sends your question and the estate's public information to answer it. Do not type personal details into the assistant.</li>
        <li><b>Safaricom (M-Pesa):</b> only if the estate enables M-Pesa payment requests from the portal; this is currently switched off.</li>
      </ul>
      <p>Some of these providers process data outside Kenya. Such transfers are made only to providers bound to protect the data to the standard required by sections 48 to 50 of the Data Protection Act, 2019, and only for the purposes described in this notice.</p>

      <h3>How long we keep it</h3>
      <p>Records are kept while you are a resident and for as long as the estate needs them for its accounts, security and legal obligations. One-time sign-in codes expire within minutes and their records are cleaned up within a day. Visitor and gate records, chats and the records of closed accounts are kept only as long as they are needed for security, the estate's accounts or a dispute, and are then deleted or anonymised.</p>

      <h3>Your rights</h3>
      <p>Under the Data Protection Act, 2019 you may ask to be informed, to access your data, to object, and to have inaccurate data corrected or data deleted where the estate does not need to keep it. Contact the estate office${e.email ? html` at <a href="mailto:${e.email}">${e.email}</a>` : ''}. You may also complain to the Office of the Data Protection Commissioner (<a href="https://www.odpc.go.ke" rel="noopener" target="_blank">odpc.go.ke</a>).</p>

      <h3>Security</h3>
      <p>Access is controlled by verified sign-in, database security rules and server checks. Estate team accounts use two-step verification. Files are kept in private storage, every administrative change is logged, and the website sends strict browser security headers. Report a security concern through our <a href="/.well-known/security.txt">security contact</a>.</p>

      <h3>Related</h3>
      <p>See also the <a href="/terms">Terms and Conditions</a>.</p>
    </div></section>`);
  return page.cleanup;
}
