# Technical Response & Software Services Agreement (Vigilance Homes, 9 December 2026)

- `Vigilance_Homes_Response_to_Platform_Review.pdf`: the response for the Board (4 pages)
- `Vigilance_Homes_Response_to_Platform_Review.docx`: the editable Word version 
- `content.mjs`: all the text, in one place; edit here, then rebuild
- `build.mjs` → `response.html` + `content.json`; `render.cjs` → PDF; `make_docx.py` → Word
- `evidence/`: raw header captures of both websites, security.txt and health checks, and the 60 automated test results

Rebuild: `node build.mjs && node render.cjs [path/to/playwright-core] && python -I make_docx.py`
