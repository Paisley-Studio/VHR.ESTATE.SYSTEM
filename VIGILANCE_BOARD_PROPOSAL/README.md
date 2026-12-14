# Vigilance Homes · Annual System Management Proposal

- `Vigilance_Homes_Annual_Management_Proposal.pdf`: the deliverable (5 × A4, fonts embedded, selectable text)
- `proposal.html` + `proposal.css`: the rendering source (open the HTML in a browser to preview)
- `build.mjs`: holds the content and writes `proposal.html`. It checks that the allocation adds up to KES 30,000 and
  takes icons read-only from the website's own Lucide set in `../public/src/core/`
- `render.cjs`: prints the HTML to PDF with the installed Google Chrome and warns about anything that overflows a page
- `assets/`: copies of the site's photos and logo, plus static Quicksand weights and Great Vibes (the site's fonts)

To rebuild after editing text in `build.mjs` or styles in `proposal.css`:

```
npm i playwright-core   # once, in any folder; pass its path below if it is not here
node build.mjs
node render.cjs [path/to/node_modules/playwright-core]
```
