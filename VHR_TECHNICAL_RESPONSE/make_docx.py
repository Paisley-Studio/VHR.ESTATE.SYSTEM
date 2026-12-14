# Builds the editable Word version from content.json (written by build.mjs) and the figure images
# saved by render.cjs.  Usage: python make_docx.py
import json, re
from docx import Document
from docx.shared import Pt, Mm, RGBColor
from docx.enum.text import WD_COLOR_INDEX
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

C = json.load(open('content.json', encoding='utf-8'))
NAVY = RGBColor(0x01, 0x40, 0x6D); INK = RGBColor(0x0B, 0x22, 0x36)
doc = Document()
for s in doc.sections:
    s.page_width, s.page_height = Mm(210), Mm(297)
    s.left_margin = s.right_margin = Mm(18); s.top_margin = s.bottom_margin = Mm(18)
st = doc.styles['Normal']; st.font.name = 'Quicksand'; st.font.size = Pt(10.5); st.font.color.rgb = INK
st.element.rPr.rFonts.set(qn('w:eastAsia'), 'Quicksand')
for name, size in (('Heading 1', 18), ('Heading 2', 13), ('Heading 3', 11.5)):
    h = doc.styles[name]; h.font.name = 'Quicksand'; h.font.size = Pt(size); h.font.color.rgb = NAVY; h.font.bold = True

TOKEN = re.compile(r'(\*\*.+?\*\*|\[\[.+?\]\]|`.+?`)')
def runs(par, text, bold=False):
    for part in TOKEN.split(text):
        if not part: continue
        if part.startswith('**'): r = par.add_run(part[2:-2]); r.bold = True
        elif part.startswith('[['):
            r = par.add_run(part[2:-2]); r.font.highlight_color = WD_COLOR_INDEX.YELLOW  # legacy marker, unused
        elif part.startswith('`'): r = par.add_run(part[1:-1]); r.font.name = 'Consolas'
        else: r = par.add_run(part)
        if bold: r.bold = True

def shade(cell, hex_):
    tcPr = cell._tc.get_or_add_tcPr(); sh = OxmlElement('w:shd')
    sh.set(qn('w:val'), 'clear'); sh.set(qn('w:color'), 'auto'); sh.set(qn('w:fill'), hex_); tcPr.append(sh)

def table(t):
    tb = doc.add_table(rows=1, cols=len(t['head'])); tb.style = 'Table Grid'
    total = 174
    for i, h in enumerate(t['head']):
        c = tb.rows[0].cells[i]; c.text = ''; p = c.paragraphs[0]; r = p.add_run(re.sub(r'\*\*|\[\[|\]\]', '', h)); r.bold = True; r.font.color.rgb = RGBColor(255, 255, 255); r.font.size = Pt(9.5); shade(c, '01406D')
    for row in t['rows']:
        cells = tb.add_row().cells
        for i, v in enumerate(row):
            cells[i].text = ''; runs(cells[i].paragraphs[0], v)
            for r in cells[i].paragraphs[0].runs: r.font.size = Pt(9.5)
    for row in tb.rows:
        for i, w in enumerate(t['widths']): row.cells[i].width = Mm(total * w / 100)
    if t.get('caption'):
        p = doc.add_paragraph(); r = p.add_run(re.sub(r'\*\*', '', t['caption'])); r.italic = True; r.font.size = Pt(9)
    doc.add_paragraph()

M = C['META']
doc.add_heading(M['title'], 0)
p = doc.add_paragraph(); runs(p, f"**To:** {M['to']}   **From:** {M['from']}   **Date:** {M['date']}   **Platform:** {M['site']}")

fig = 0
for sec in C['SECTIONS']:
    doc.add_heading(re.sub(r'\*\*', '', sec['h2']), 1)
    for b in sec['blocks']:
        if 'p' in b: runs(doc.add_paragraph(), b['p'])
        elif 'h3' in b: doc.add_heading(b['h3'], 2)
        elif 'ul' in b:
            for x in b['ul']: runs(doc.add_paragraph(style='List Bullet'), x)
        elif 'diagram' in b:
            fig += 1
            doc.add_picture(f'assets/fig-{fig}.png', width=Mm(170))
            r = doc.add_paragraph().add_run(b['caption']); r.italic = True; r.font.size = Pt(9)
        elif 'callout' in b:
            runs(doc.add_paragraph(), f"**{b['title']}**"); runs(doc.add_paragraph(), b['text'])
        elif 'fee' in b:
            p = doc.add_paragraph(); r = p.add_run(b['fee']['amount']); r.bold = True; r.font.size = Pt(18); r.font.color.rgb = NAVY
            doc.add_paragraph(b['fee']['sub'])
        elif 'table' in b: table(b['table'])
        elif 'signatures' in b:
            for who in ('For Paisley Kreatives Agency', 'For Vigilance Homes Residency'):
                doc.add_paragraph().add_run(who).bold = True
                doc.add_paragraph('Name and title: ______________________________')
                doc.add_paragraph('Signature and date: ___________________________')

out = 'Vigilance_Homes_Response_to_Platform_Review.docx'
doc.save(out); print(out, 'written')
