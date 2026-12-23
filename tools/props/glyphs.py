"""Distance-field glyph sheet for street names, expressway signs and stop names -> .cache/stage/props/glyphs.pack (build.ts copies it into props.pack).
Letterforms: Noto Sans (SIL Open Font License), semi-bold and condensed, the closest free relative of the lettering on Toronto's street blades.
.cache/venv/bin/python tools/props/glyphs.py"""

import os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont, features
from scipy.ndimage import distance_transform_edt as edt

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, ROOT + '/tools')
import pack

FONT = '/Applications/Blender.app/Contents/Resources/5.2/datafiles/fonts/NotoSansKhmer-VariableFont_wdth,wght.woff2'
CHARS = [chr(c) for c in range(33, 127)] + list('ÀÂÇÉÈÊËÎÏÔÙÛÜàâçéèêëîïôùûüñ’–·•←→')
STAGE = ROOT + '/.cache/stage/props'
# em in sheet pixels, supersampling, distance range in sheet pixels, sheet width
EM, UP, PAD, W = 56, 8, 7, 1024

font = ImageFont.truetype(FONT, EM * UP)
font.set_variation_by_axes([630, 80])
base = font.getmetrics()[0]


def shape(c):
    m = font.getmask(c)
    return m.size, bytes(m)


def advance(s):
    return font.getlength(s) / UP / EM


def cell(c):
    """distance field of a letter with its margins, and where that sits from the pen"""
    x0, y0, x1, y1 = font.getbbox(c)
    w, h = (x1 - x0) // UP + 2 * PAD + 2, (y1 - y0) // UP + 2 * PAD + 2
    im = Image.new('L', (w * UP, h * UP))
    ImageDraw.Draw(im).text((PAD * UP - x0, PAD * UP - y0), c, font=font, fill=255)
    ink = np.asarray(im) > 127
    d = (edt(ink) - edt(~ink)).reshape(h, UP, w, UP).mean((1, 3)) / UP
    at = dict(
        w=w,
        h=h,
        adv=round(advance(c), 4),
        ox=round((x0 / UP - PAD) / EM, 4),
        oy=round(((y0 - base) / UP - PAD) / EM, 4),
    )
    return c, at, np.clip(d / PAD * 127.5 + 127.5, 0, 255).round().astype(np.uint8)


missing = shape('\uffff')
cells = [cell(c) for c in CHARS if font.getmask(c).getbbox() and shape(c) != missing]
if len(cells) < len(CHARS):
    print('no glyph for', len(CHARS) - len(cells), 'characters')
# rows by falling height
cells.sort(key=lambda q: -q[1]['h'])
x = y = row = 0
for _, at, _ in cells:
    if x + at['w'] > W:
        x, y, row = 0, y + row, 0
    at.update(x=x, y=y)
    x, row = x + at['w'], max(row, at['h'])
sheet = np.zeros((y + row, W), np.uint8)
for _, at, d in cells:
    sheet[at['y'] : at['y'] + at['h'], at['x'] : at['x'] + at['w']] = d
glyphs = {c: at for c, at, _ in cells}
glyphs[' '] = dict(x=0, y=0, w=0, h=0, adv=round(advance(' '), 4), ox=0, oy=0)
# pairs that move by more than 1/80 em
kern = {}
if features.check('raqm'):
    alone = {c: advance(c) for c in glyphs if c.isalnum()}
    for a in alone:
        for b in alone:
            k = advance(a + b) - alone[a] - alone[b]
            if abs(k) > 0.012:
                kern[a + b] = round(k, 3)
cap = round(-font.getbbox('H', anchor='ls')[1] / UP / EM, 4)
os.makedirs(STAGE, exist_ok=True)
pack.write(
    STAGE + '/glyphs.pack',
    dict(glyphs=glyphs, em=EM, range=PAD, w=W, h=int(sheet.shape[0]), kern=kern, cap=cap),
    dict(sdf=sheet),
)
Image.fromarray(sheet).save(STAGE + '/glyphs.png')
print(len(glyphs), 'glyphs', sheet.shape, len(kern), 'kerning pairs')
