# BILLZ CHECK (demo prototype)
Plain HTML/CSS/JS, no build step. Open `index.html` (public; its buttons lead to `track.html`) or `admin.html` (admin) in a browser. Admin login: `admin` / `demo123`.

## Files
- `index.html`: public homepage; `track.html` + `js/public.js`: separate tracking flow (demo code 123456; example resident shown on the page)
- `admin.html`, `js/admin.js`: dashboard (9 modules)
- `js/data.js`: seed data and localStorage; `js/calc.js`: balances, bank, matching (no DOM)
- `css/styles.css`, `robots.txt`, `sitemap.xml`

## Workflows
Resident lookup and report; court/resident add/edit; CSV import with duplicate detection (columns: date, description, debit, credit, balance, reference, dates as YYYY-MM-DD); approve/reject/exclude/reassign; contribution edits; Alpha Court report with print and CSV; audit trail; reset demo data in Settings.

## Limitations
- Client-side only: localStorage and the demo login are NOT secure. All data is fictional.
- Excel and PDF import are not parsed (clearly stated in the UI); no OCR.
- Resident bulk import, per-unit rules, adjustments and arrears rules are not built. Reports use pro-rata monthly assessment.
- Not tested in a real browser; logic was checked in Node only.
- No school project or reference images were supplied: logo is a text mark, report layout follows your written spec.

## Needed for production
Server-side admin auth, SMS one-time-code verification with rate limiting, protected DB, server-side statement parsing and dedupe, append-only audit log, secure file storage, backups, authorised report generation, retention controls.
