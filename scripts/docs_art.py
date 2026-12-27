"""Draws the made-up vendor documents. They look like proper paperwork, but every page says SPECIMEN and TEST DOCUMENT,
and none carries a government emblem, seal, QR code or signature. Each value is drawn straight after its label, so the text can be read back."""
import math, os
from reportlab import rl_config
rl_config.useA85 = 0
from reportlab.lib.colors import HexColor as X
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas
for n in ('Sans', 'SansB', 'Serif', 'SerifB', 'Hand', 'Mono'): pdfmetrics.registerFont(TTFont(n, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fonts', n + '.ttf')))
INK, RED = X('#1d2430'), X('#b3261e')

def text(c, x, y, s, font='Sans', size=10, color=INK, align='l'):
    c.setFillColor(color); c.setFont(font, size); {'l': c.drawString, 'r': c.drawRightString, 'c': c.drawCentredString}[align](x, y, s)
def fit(c, x, y, s, font, size, width, color=INK, align='l'):
    while pdfmetrics.stringWidth(s, font, size) > width: size -= .5
    text(c, x, y, s, font, size, color, align)
def rosette(c, x, y, scale, color, R=300, r=77, d=180, width=.35):
    c.saveState(); c.translate(x, y); c.setStrokeColor(color); c.setLineWidth(width); p = c.beginPath(); k = (R - r) / r
    for i in range(r * 32 + 1):
        t = i / 32 * 2 * math.pi; q = (((R - r) * math.cos(t) + d * math.cos(k * t)) * scale, ((R - r) * math.sin(t) - d * math.sin(k * t)) * scale)
        (p.lineTo if i else p.moveTo)(*q)
    c.drawPath(p); c.restoreState()
def waves(c, x0, x1, y, rows, gap, color, amp=5, width=.35):
    c.saveState(); c.setStrokeColor(color); c.setLineWidth(width)
    for j in range(rows):
        p = c.beginPath()
        for i in range(121): x = x0 + (x1 - x0) * i / 120; v = y + j * gap + amp * math.sin(i / 7 + j * .5); (p.lineTo if i else p.moveTo)(x, v)
        c.drawPath(p)
    c.restoreState()
def specimen(c, x, y, size, angle, color):
    c.saveState(); c.translate(x, y); c.rotate(angle); text(c, 0, 0, 'SPECIMEN', 'SansB', size, color, 'c'); c.restoreState()
def tag(c, x, y):
    c.setStrokeColor(RED); c.setLineWidth(1); c.roundRect(x - 92, y - 5, 92, 18, 3, stroke=1, fill=0); text(c, x - 46, y, 'TEST DOCUMENT', 'SansB', 9, RED, 'c')
def new(path, size, title):
    c = canvas.Canvas(path, pagesize=size); c.setTitle(title + ' (test document)'); return c

def pan(path, name, no):
    w, h = 460, 290; c = new(path, (w, h), 'Permanent Account Number Card'); blue = X('#1f4e79')
    c.linearGradient(0, 0, w, h, (X('#d9eef2'), X('#f3ecd9'))); rosette(c, w * .74, h * .40, .42, X('#b6d3dc')); waves(c, 0, w, 14, 7, 5, X('#bcd6dc'))
    c.setFillColor(blue); c.rect(0, h - 56, w, 56, stroke=0, fill=1); text(c, 24, h - 35, 'Permanent Account Number Card', 'SansB', 18, X('#ffffff'))
    c.setFillColor(X('#ffffff')); c.roundRect(w - 126, h - 41, 104, 24, 3, stroke=0, fill=1); text(c, w - 74, h - 33, 'TEST DOCUMENT', 'SansB', 10, RED, 'c')
    specimen(c, w * .60, 96, 54, 14, X('#cfdcdf'))
    c.setFillColor(X('#ffffff')); c.setStrokeColor(X('#8fb0bd')); c.roundRect(24, 104, 86, 106, 4, stroke=1, fill=1)
    c.setFillColor(X('#c3d6dd'))
    if no[3] == 'P': c.circle(67, 170, 17, stroke=0, fill=1); c.saveState(); p = c.beginPath(); p.roundRect(24, 104, 86, 106, 4); c.clipPath(p, stroke=0); c.ellipse(34, 80, 100, 146, stroke=0, fill=1); c.restoreState()
    else:
        c.rect(44, 122, 46, 68, stroke=0, fill=1); c.setFillColor(X('#ffffff'))
        for i in range(3):
            for j in range(3): c.rect(50 + i * 13, 143 + j * 15, 8, 9, stroke=0, fill=1)
        c.rect(62, 122, 10, 14, stroke=0, fill=1)
    text(c, 130, 196, 'Name:', 'Sans', 10, blue); fit(c, 130, 175, name, 'SansB', 17, w - 154)
    text(c, 130, 140, 'Permanent Account Number:', 'Sans', 10, blue); text(c, 130, 110, no, 'Mono', 27)
    c.setStrokeColor(X('#8fb0bd')); c.setLineWidth(.6); c.line(24, 72, w - 24, 72)
    c.showPage(); c.save()

def cert(path, no, legal, trade, cons, addr):
    w, h = A4; c = new(path, A4, 'GST Registration Certificate'); green, pale = X('#1e6b52'), X('#eef5f1')
    c.setStrokeColor(green); c.setLineWidth(1.6); c.rect(28, 28, w - 56, h - 56); c.setLineWidth(.5); c.rect(33, 33, w - 66, h - 66)
    rosette(c, w / 2, 240, .46, X('#dcebe4')); specimen(c, w / 2, 208, 84, 24, X('#d3e2da'))
    text(c, w / 2, h - 92, 'GST Registration Certificate', 'SerifB', 23, green, 'c'); text(c, w / 2, h - 114, 'Goods and Services Tax', 'Serif', 11, INK, 'c'); tag(c, w - 48, h - 60)
    rows = [('Registration Number', no), ('Legal Name', legal), ('Trade Name', trade), ('Constitution of Business', cons), ('Address', addr), ('Date of Registration', '1 April 2019')]
    top, rh = h - 146, 44; c.setLineWidth(.6)
    for i in range(len(rows)):
        y = top - (i + 1) * rh; c.setFillColor(pale); c.rect(50, y, 200, rh, stroke=0, fill=1); c.setStrokeColor(X('#a9c8bb')); c.rect(50, y, w - 100, rh); c.line(82, y, 82, y + rh); c.line(250, y, 250, y + rh); text(c, 66, y + 17, str(i + 1), 'Sans', 11, green, 'c')
    for i, (k, v) in enumerate(rows):
        y = top - (i + 1) * rh + 17; text(c, 92, y, k + ':', 'Sans', 11, INK); fit(c, 262, y, v, 'Mono' if i == 0 else 'SansB', 13, w - 322)
    c.showPage(); c.save()

def inc(path, name, pn, state, year, n):
    w, h = A4; c = new(path, A4, 'Certificate of Incorporation'); gold, deep = X('#a5803a'), X('#3b2f63')
    c.setFillColor(X('#fdfbf4')); c.rect(0, 0, w, h, stroke=0, fill=1); c.setStrokeColor(gold); c.setLineWidth(3); c.rect(30, 30, w - 60, h - 60); c.setLineWidth(.7); c.rect(38, 38, w - 76, h - 76)
    for x in (38, w - 38):
        for y in (38, h - 38): c.setFillColor(X('#fdfbf4')); c.circle(x, y, 25, stroke=0, fill=1); rosette(c, x, y, .5, gold, 38, 7, 17, .45)
    specimen(c, w / 2, 330, 86, 24, X('#efe8d6'))
    tag(c, w - 62, h - 74); text(c, w / 2, h - 138, 'Certificate of Incorporation', 'SerifB', 27, deep, 'c'); c.setStrokeColor(gold); c.setLineWidth(1); c.line(w / 2 - 60, h - 156, w / 2 + 60, h - 156)
    text(c, w / 2, h - 196, 'The company named here is registered as a company limited by shares.', 'Serif', 11, INK, 'c')
    y = h - 246
    for k, v, f, s in [('Company Name', name, 'SerifB', 19), ('Corporate Identification Number', f'U00000{state}{year}PTC{n:06d}', 'Mono', 17), ('PAN of the Company', pn, 'Mono', 17), ('Date of Incorporation', f'14 March {year}', 'Serif', 15)]:
        text(c, w / 2, y, k + ':', 'Serif', 10, X('#75684c'), 'c'); fit(c, w / 2, y - 25, v, f, s, w - 130, INK, 'c'); y -= 70
    rosette(c, w / 2, 142, 1, gold, 48, 11, 21, .45); c.setFillColor(X('#fdfbf4')); c.circle(w / 2, 142, 27, stroke=0, fill=1); text(c, w / 2, 139, 'SPECIMEN', 'SansB', 8, gold, 'c')
    c.showPage(); c.save()

def cheque(path, bank, holder, acc, ifsc, note=None):
    w, h = 640, 292; c = new(path, (w, h), bank + ' Cheque'); line, plum = X('#8a86a8'), X('#54408f')
    c.linearGradient(0, 0, w, h, (X('#ece8f8'), X('#e3f1ee'))); rosette(c, w * .5, h * .46, .40, X('#cfc8e6')); waves(c, 0, w, 6, 5, 5, X('#cfcbe6'), 3)
    c.setFillColor(plum); c.roundRect(24, h - 54, 30, 30, 6, stroke=0, fill=1); c.setStrokeColor(X('#ffffff')); c.setLineWidth(3); c.line(32, h - 45, 32, h - 33); c.line(39, h - 45, 39, h - 33); c.line(46, h - 45, 46, h - 33)
    text(c, 64, h - 42, bank + ' Cheque', 'SansB', 17, plum); text(c, 64, h - 56, 'Made-up bank', 'Sans', 9, line)
    c.setLineWidth(.7); c.setStrokeColor(line)
    for i in range(8): c.rect(w - 24 - (8 - i) * 17, h - 44, 17, 19)
    text(c, w - 168, h - 39, 'Date', 'Sans', 10, INK, 'r')
    text(c, 24, h - 92, 'Pay', 'Sans', 11); c.line(50, h - 95, w - 90, h - 95); text(c, w - 24, h - 92, 'or bearer', 'Sans', 10, INK, 'r')
    text(c, 24, h - 124, 'Rupees', 'Sans', 11); c.line(68, h - 127, w - 170, h - 127); c.setFillColor(X('#ffffff')); c.rect(w - 156, h - 138, 132, 30, stroke=1, fill=1); text(c, w - 148, h - 128, 'Rs', 'SansB', 13)
    c.saveState(); c.setStrokeColor(X('#8c8ca3')); c.setLineWidth(1.4); c.line(w * .37, 42, w * .57, h - 62); c.line(w * .43, 42, w * .63, h - 62); c.translate(w * .497, h * .435); c.rotate(54); text(c, 0, -8, 'CANCELLED', 'SansB', 25, X('#8c8ca3'), 'c'); c.restoreState()
    specimen(c, w * .82, 104, 26, 0, X('#c4bddf'))
    c.setStrokeColor(line); c.setLineWidth(.7); c.setFillColor(X('#ffffff')); c.rect(24, 96, 196, 40, stroke=1, fill=1)
    text(c, 32, 124, 'Account Number:', 'Sans', 8.5, plum); text(c, 32, 104, acc, 'Mono', 15)
    text(c, 24, 76, 'IFSC:', 'Sans', 9, plum); text(c, 52, 75, ifsc, 'Mono', 12)
    text(c, w - 24, 82, 'Account Holder:', 'Sans', 9, plum, 'r'); fit(c, w - 24, 64, holder, 'SansB', 13, 220, INK, 'r')
    text(c, w - 24, h - 66, 'TEST DOCUMENT', 'SansB', 9, RED, 'r')
    if note: text(c, 24, 44, 'Note: ' + note, 'Hand', 15, X('#22409a'))
    c.setFillColor(X('#ffffff')); c.rect(0, 0, w, 32, stroke=0, fill=1); text(c, w / 2, 11, '000000     000000000     000000     00', 'Mono', 13, X('#7c7c88'), 'c')
    c.showPage(); c.save()

def form(path, name, typ, city, pn, g, acc, spend, ifsc, country='India'):
    w, h = A4; c = new(path, A4, 'Vendor Registration Form'); navy = X('#22335c')
    c.setFillColor(navy); c.rect(0, h - 104, w, 104, stroke=0, fill=1); waves(c, 0, w, h - 100, 8, 5, X('#3b4f80'), 4)
    text(c, 44, h - 58, 'Vendor Registration Form', 'SansB', 24, X('#ffffff')); text(c, 44, h - 80, 'To be completed by the vendor', 'Sans', 11, X('#c9d3ea'))
    c.setFillColor(X('#ffffff')); c.roundRect(w - 152, h - 66, 108, 24, 3, stroke=0, fill=1); text(c, w - 98, h - 58, 'TEST DOCUMENT', 'SansB', 10, RED, 'c')
    specimen(c, w / 2, 100, 66, 0, X('#eceff5'))
    parts = [('Business', [('Vendor Name', name), ('Business Type', typ), ('Country', country), ('City', city)]), ('Tax', [('PAN', pn), ('GST Number or Tax ID', g)]), ('Bank', [('Bank Account Number', acc), ('IFSC', ifsc)]), ('Spend', [('Expected Yearly Spend', f'Rs {spend:,}')])]
    cw, y, cells = (w - 100) / 2, h - 146, []
    for title, rows in parts:
        text(c, 44, y, title, 'SansB', 14, navy); y -= 12
        for i, (k, v) in enumerate(rows):
            x = 44 + (i % 2) * (cw + 12)
            if i % 2 == 0: y -= 48
            c.setFillColor(X('#f5f7fb')); c.setStrokeColor(X('#c3cbdc')); c.setLineWidth(.7); c.roundRect(x, y, cw, 42, 4, stroke=1, fill=1); cells.append((x, y, k, v))
        y -= 34
    for x, y, k, v in cells: text(c, x + 10, y + 28, k + ':', 'Sans', 9, X('#5a6885')); fit(c, x + 10, y + 10, v, 'SansB', 13, cw - 20)
    c.showPage(); c.save()
