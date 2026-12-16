# Vigilance Homes Residency · Estate Management System

Public website, **resident portal** (serial-number sign-in), **WhatsApp-style avenue chat**, and the
**estate + avenue console**. Built on the same architecture as the Pamela web app:

HTML + CSS + vanilla JavaScript (no build step) · **Firebase** Auth + Firestore (project `vigilance-homes`) ·
**Cloudflare Pages** + Worker API (`/api/*`) · **Cloudflare R2** for files · M-Pesa Daraja · Africa's Talking SMS.

Design: Pamela's design system (Quicksand, pills, reveals, counters, ticker, capsule, phone demos, dark mode,
workspace shell) in **charcoal + ice blue**, with navy/camel and emerald/gold (the crest) accents. The homepage
follows `Design Materials/Design-Inspo.png`. The happy-dogs **pet cam** video lives in `index.html`, outside the
app, so it starts buffering immediately and never reloads: it fills the hero circle and docks into a corner bubble.

## Folders

| Folder | What it is |
|---|---|
| `public/` | The site. `src/site` public pages · `src/portal` resident portal · `src/admin` console · `src/components` (shell, chat, forms…) · `styles/` |
| `functions/` | Pages Functions: clean URLs / noindex middleware, and `/api/*` → `worker/` |
| `worker/` | The API: serial sign-in, households & residents, applications, billing, payments & M-Pesa, reports, notices & SMS, complaints, visitors, files |
| `tools/` | `check.mjs` (static checks) · `preview.mjs` (static preview, no API) |

## Who signs in, and how

| Who | Where | How |
|---|---|---|
| Residents (account holders, family, tenants) | `/signin` | **Serial number + phone number.** No account, no password |
| Estate administrator / officials | `/admin/signin` | Email + password (created in Console → Team) |
| Avenue admins | `/admin/signin` | Email + password; see and manage **their avenue only** |

**Serial numbers:** `VHR-<avenue>-<last 2 phone digits><initials>`; Jane Mwangi, Avenue 3, phone …47 → `VHR-03-47JM`.
A clash gets a digit (`VHR-03-47JM2`). Issued when the office registers a household (sent by SMS), when an
avenue admin approves an application, or when a resident is added to a household.

**Family access flow:** the account holder adds family members (with photos) in *My household* and taps
*Request access*, **or** anyone applies at `/apply`. The avenue admin reviews the relationship against the
household on record and approves → the applicant gets their serial by SMS and on `/apply/status`.

**Onboarding links:** Console → Residents (or Access applications) → *Onboarding links* creates a private
`/join/<token>` link (any avenue, one avenue, or one house; expires in 7/30/90 days or never; can be switched off).
New residents fill in their avenue, house number **if they have one**, whether they start a **new household** or join
one already registered, their ID, phones, emergency contacts and cars. Forms land in Access applications; approving
registers the new household (they become the account holder) or adds them to the chosen one, and sends the serial.
*Add resident* in the console asks the same: new household (house number optional) or an existing one.

## What's inside

- **Finance:** monthly billing (KES 1,000 estate + KES 500 avenue, editable), special contributions/emergency levies,
  M-Pesa STK push (auto-confirmed by callback), paybill C2B with the serial as account (auto-matched), or paybill + code
  (confirmed by the **avenue admin for avenue money** and the **estate team for estate money**). Payments go to the oldest bills first,
  each account gets its own numbered receipt (printable/PDF), leftovers become credit applied to the next bill.
  Arrears, reminders by SMS, expenses, budgets, and open reports.
- **Reports residents can see:** own statement, their avenue (house-by-house status, no names), the whole estate
  (avenue league, spending vs budget). The console adds an operations scorecard.
- **Avenue chat:** one group per avenue + an estate-wide group + private chats. Profile photos, online/last seen,
  typing/recording, ticks & read receipts, replies (swipe), reactions, edit, delete for everyone, `*bold*` `_italic_` `~strike~`,
  emoji picker with search, photos/videos/documents (pick, paste, drag & drop), camera, voice notes, group info, sounds.
- **Operations:** security (incidents, guards, roster, patrols, visitor book with gate codes, vehicle log, agencies, SMS alerts),
  garbage (schedule, collection log, contractors), maintenance (work orders, infrastructure register), utilities
  (readings, bills, interruptions → notices, repairs), projects, contractors (contracts with expiry warnings, payments,
  service reviews), documents & meetings, complaints (assign, update, escalate, → work order), announcements (+SMS), SMS outbox, activity log.

## Go live

1. **Firebase console → `vigilance-homes`:** Firestore Database → **Create database** (production, `eur3`/nearest).
   *Until it exists the site shows built-in content and nobody can sign in.* Authentication → Get started (no providers needed:
   team accounts use Email/Password → **enable Email/Password**). Project settings → Service accounts → **Generate new private key**.
2. `npm i -g firebase-tools wrangler`, then `firebase login`, `wrangler login`.
3. `npm run deploy:rules` (security rules + indexes).
4. `wrangler r2 bucket create vhr-files`
5. `wrangler pages project create vigilance-homes`, then set secrets (`--project-name vigilance-homes`):
   `FIREBASE_SERVICE_ACCOUNT` (the JSON), `BOOTSTRAP_SECRET` (any long random string).
   Optional: `ANTHROPIC_API_KEY` makes the "Ask VHR" website assistant answer with Claude; without it the built-in answers are used.
   Optional: `MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET`, `MPESA_SHORTCODE`, `MPESA_PASSKEY`, `MPESA_CALLBACK_SECRET`;
   `AT_USERNAME`, `AT_API_KEY`, `AT_SENDER_ID`.
6. `npm run deploy` (always publishes to production), open **https://www.vhr.estate/setup** (vigilance-homes.pages.dev and vhr.estate now redirect there; not a hash preview link: previews do not receive the secrets), enter the bootstrap secret, create the first administrator (this also creates the ten avenues and chat groups).
7. Console → Team: add avenue admins. Console → Households: register homes (serials go out by SMS). Console → Billing: bill the month.
8. M-Pesa: register C2B URLs with Safaricom: confirmation `https://<domain>/api/mpesa/c2b/<MPESA_CALLBACK_SECRET>`.
   Set `MPESA_ENV=production` in `wrangler.toml` when live, and tick *M-Pesa prompt* in Console → Settings.
9. Firebase → Authentication → Settings → Authorised domains: add your domain.

**One address:** every page is served from `https://www.vhr.estate` (`PUBLIC_ORIGIN` in `wrangler.toml`). Visitors on
`vigilance-homes.pages.dev` or `vhr.estate` are redirected (pages only, never `/api`), so the notification prompt, the
installed app and every SMS / push / copied link say vhr.estate.

## Run locally

```
npm run check            # syntax, imports, routes and icon names
node tools/preview.mjs   # static preview at http://127.0.0.1:8793 (no API)
copy .dev.vars.example .dev.vars   # fill in, then:
npm run dev              # full site + Worker API at http://127.0.0.1:8792
```

## Notes and limits

- Billing is started from the console ("Bill a month"); Pages has no cron. It is safe to run twice.
- Reports are computed on request (cached 30–60 s): fine for a few thousand households; add running totals if it grows far beyond.
- Chat files are private-by-obscurity (unguessable addresses), like WhatsApp web media links.
- Serial + phone is convenient but guessable by someone who knows both; it is rate-limited per IP. A PIN could be added later.

## Payments: manual mode and bank statements

- **M-Pesa integration** is switched in Console → Estate settings → Payments. It is OFF until the Daraja `MPESA_*` secrets are set.
- **Avenue levy (manual):** residents pay the avenue by M-Pesa (details set by the avenue admin under Payments → Avenue M-Pesa details), paste the confirmation SMS in the portal, and the avenue admin confirms it.
- **Estate levy (manual):** residents pay the estate bank account with their serial as the reference. The estate team uploads the statement (CSV, Excel or text PDF) at Console → Bank statements; lines are matched by serial, phone or name, then allocated with a receipt.
- Excel and PDF reading use SheetJS (`public/vendor/sheetjs`) and PDF.js (`public/vendor/pdfjs`), both Apache-2.0, loaded only on that page.
- After deploying this version, also run `npm run deploy:rules` (new `bank_imports` / `bank_txns` rules).

