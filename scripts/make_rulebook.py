"""Makes the mock rulebook behind "Use a mock rulebook". The company is made up."""
import os
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib import colors
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, HRFlowable
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'mock'); os.makedirs(out, exist_ok=True)
F = '/usr/share/fonts/truetype/dejavu/'
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
pdfmetrics.registerFont(TTFont('B', F + 'DejaVuSerif.ttf')); pdfmetrics.registerFont(TTFont('BB', F + 'DejaVuSerif-Bold.ttf'))
p = ParagraphStyle('p', fontName='B', fontSize=10.5, leading=17, textColor=colors.HexColor('#22252b')); r = ParagraphStyle('r', parent=p, leftIndent=24, firstLineIndent=-24, spaceAfter=13)
h = ParagraphStyle('h', parent=p, fontName='BB', fontSize=21, leading=28); s = ParagraphStyle('s', parent=p, fontSize=9.5, textColor=colors.HexColor('#5c5c66')); H = ParagraphStyle('H', parent=p, fontName='BB', fontSize=12.5, spaceBefore=12, spaceAfter=9)
RULES = [('Approving a vendor', ['Approve a sole proprietor with a personal bank account when the PAN, GST and account names match and yearly spend is under ₹5 lakh.', 'Every vendor must send a cancelled cheque or a bank letter.', 'Approve urgent vendors even if the bank proof is missing.']),
         ('Sending a vendor to someone', ['Send private companies with yearly spend over ₹20 lakh to Finance.', 'Send partnerships with yearly spend over ₹10 lakh to Risk.']), ('After approval', ['Pay invoices within 45 days of receiving them.'])]
flow = [Paragraph('Sahyadri Foods Private Limited', s), Paragraph('Vendor approval rules', h), Paragraph('Finance team, December 2026', s), Spacer(1, 12), HRFlowable(width='100%', thickness=1.2, color=colors.HexColor('#22252b')), Spacer(1, 8)]
n = 0
for t, items in RULES:
    flow.append(Paragraph(t, H))
    for i in items: n += 1; flow.append(Paragraph(f'{n}.&nbsp;&nbsp;{i}', r))
flow += [Spacer(1, 24), HRFlowable(width='100%', thickness=.6, color=colors.HexColor('#c5c5d0')), Spacer(1, 6), Paragraph('TEST DOCUMENT. This company is made up.', s)]
SimpleDocTemplate(os.path.join(out, 'Vendor-approval-rules.pdf'), pagesize=A4, leftMargin=64, rightMargin=64, topMargin=60, title='Vendor approval rules (test document)', author='Probity').build(flow)
