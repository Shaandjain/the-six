"""Lettering atlas for the vehicles: 1024 x 1024, one channel.  .cache/venv/bin/python tools/vehicles/atlas.py [preview.png]

Top: number plate characters as a distance field (cells of 52 x 84, 18 per row, A-Z 0-9 crown). Middle: words as distance fields, looked up by name in
meta.words / atlas.json (used by the decals). Bottom: destination signs as bitmaps, one texel per LED (cells of 160 x 20, 6 per row) and small digits.
Font: Archivo (SIL Open Font License), see docs/credits/vehicles.md. Plain names only, no logos."""

import json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import distance_transform_edt

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.dirname(HERE))
import pack

S, SPREAD, SS = 1024, 8.0, 4
FONT = os.path.join(ROOT, '.cache/raw/fonts/Archivo.ttf')


def font(size, wght=700, wdth=100):
    f = ImageFont.truetype(FONT, size)
    f.set_variation_by_axes([wght, wdth]) if [a['name'] for a in f.get_variation_axes()][0] in (
        b'Weight',
        'Weight',
    ) else f.set_variation_by_axes([wdth, wght])
    return f


def sdf(big):
    a = np.asarray(big, float) / 255 > 0.5
    d = distance_transform_edt(a) - distance_transform_edt(~a)
    h, w = a.shape
    d = d.reshape(h // SS, SS, w // SS, SS).mean((1, 3)) / SS
    return np.clip(0.5 + d / (2 * SPREAD), 0, 1) * 255


def text(s, w, h, cap, wght=700, wdth=100, fit=True):
    """distance field of a line of text centred in w x h texels; cap = cap height in texels"""
    f = font(int(cap * SS / 0.686), wght, wdth)
    im = Image.new('L', (w * SS, h * SS))
    d = ImageDraw.Draw(im)
    b = d.textbbox((0, 0), s, font=f)
    tw = b[2] - b[0]
    if not fit:  # plate characters keep one height, wide ones are squeezed
        g = im.crop((0, 0, tw + 2 * SS, h * SS))
        d = ImageDraw.Draw(g)
        d.text((SS - b[0], (h * SS - (b[3] - b[1])) / 2 - b[1]), s, 255, font=f)
        n = min(g.width, (w - 9) * SS)
        g = g.resize((n, h * SS), Image.LANCZOS)
        im.paste(g, ((w * SS - n) // 2, 0))
        return sdf(im)
    if tw > (w - 10) * SS:
        f = font(int(cap * SS / 0.686 * (w - 10) * SS / tw), wght, wdth)
        b = d.textbbox((0, 0), s, font=f)
        tw = b[2] - b[0]
    d.text(((w * SS - tw) / 2 - b[0], (h * SS - (b[3] - b[1])) / 2 - b[1]), s, 255, font=f)
    return sdf(im)


# route number, line 1, line 2. 0-7 streetcars, 8-15 buses
SIGNS = [
    ('501', 'QUEEN', 'to NEVILLE PARK'),
    ('501', 'QUEEN', 'to HUMBER'),
    ('504A', 'KING', 'to DUNDAS WEST'),
    ('504B', 'KING', 'to BROADVIEW STN'),
    ('510', 'SPADINA', 'to UNION STN'),
    ('510', 'SPADINA', 'to SPADINA STN'),
    ('505', 'DUNDAS', 'to BROADVIEW STN'),
    ('509', 'HARBOURFRONT', 'to EXHIBITION'),
    ('6', 'BAY', 'to DUPONT'),
    ('6', 'BAY', 'to QUEENS QUAY'),
    ('19', 'BAY', 'to DUPONT STN'),
    ('29', 'DUFFERIN', 'to WILSON STN'),
    ('63', 'OSSINGTON', 'to LIBERTY VILLAGE'),
    ('94', 'WELLESLEY', 'to CASTLE FRANK'),
    ('97', 'YONGE', 'to DAVISVILLE'),
    ('72', 'PAPE', 'to UNION STN'),
]
WORDS = {  # name: (text, width, height, cap height, weight, width axis)
    'ontario': ('ONTARIO', 260, 48, 32, 700, 112),
    'slogan': ('YOURS TO DISCOVER', 380, 40, 24, 600, 105),
    'police': ('POLICE', 330, 84, 66, 800, 118),
    'toronto_police': ('TORONTO POLICE', 420, 56, 38, 700, 100),
    'n911': ('911', 110, 56, 40, 800, 100),
    'taxi': ('TAXI', 190, 72, 54, 800, 110),
    'beck': ('BECK TAXI', 330, 72, 52, 800, 104),
    'phone': ('416 555 0142', 330, 56, 38, 700, 95),
    'ambulance': ('AMBULANCE', 460, 72, 54, 800, 108),
    'paramedic': ('PARAMEDIC SERVICES', 470, 52, 32, 700, 100),
    'toronto': ('TORONTO', 250, 56, 38, 700, 105),
    'donotpass': ('DO NOT PASS OPEN DOORS', 430, 44, 26, 700, 95),
    'waste': ('SOLID WASTE MANAGEMENT', 480, 44, 26, 600, 95),
    'city': ('CITY OF TORONTO', 330, 52, 34, 700, 100),
    'mover': ('NORTHLINE MOVING', 440, 64, 44, 800, 100),
    'transit': ('TORONTO TRANSIT', 340, 52, 34, 700, 100),
    'bakery': ('JUNCTION BREAD CO.', 420, 60, 40, 700, 95),
    'plumb': ('HARBOUR PLUMBING', 420, 60, 40, 700, 95),
    'yield': ('YIELD TO BUS', 260, 44, 28, 700, 100),
}


def build():
    A = np.zeros((S, S))
    put = lambda im, x, y: A.__setitem__(
        (slice(y, y + im.shape[0]), slice(x, x + im.shape[1])),
        np.maximum(A[y : y + im.shape[0], x : x + im.shape[1]], im),
    )
    for i, c in enumerate('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'):
        put(text(c, 52, 84, 62, 620, 72, False), i % 18 * 52, i // 18 * 84)
    im = Image.new('L', (52 * SS, 84 * SS))
    d = ImageDraw.Draw(im)
    q = lambda *p: [(x * SS, y * SS) for x, y in p]
    d.polygon(q((14, 56), (10, 34), (18, 44), (26, 26), (34, 44), (42, 34), (38, 56)), 255)
    d.rectangle(q((14, 58), (38, 62)), 255)
    [d.ellipse(q((x - 3, y - 3), (x + 3, y + 3)), 255) for x, y in ((10, 31), (26, 22), (42, 31))]
    put(sdf(im), 936, 0)
    x, y, row, words = 0, 172, 0, {}
    for k, (s, w, h, cap, wg, wd) in sorted(WORDS.items(), key=lambda e: -e[1][2]):
        if x + w > S:
            x, y, row = 0, y + row, 0
        put(text(s, w, h, cap, wg, wd), x, y)
        words[k] = [x, y, w, h]
        x += w
        row = max(row, h)
    y0 = 1024 - 3 * 20 - 10
    assert y + row <= y0, y + row

    def led(d, xy, s, f, c=255):
        d.text(xy, s, c, font=f)

    for i, (n, a, b) in enumerate(SIGNS):
        im = Image.new('L', (160, 20))
        d = ImageDraw.Draw(im)
        d.fontmode = '1'
        fn = font(23, 600, 72 if len(n) > 3 else 86)
        bb = d.textbbox((0, 0), n, font=fn)
        led(d, (1 - bb[0], 2 - bb[1]), n, fn)
        x1 = max(34, bb[2] - bb[0] + 7)
        f1 = font(13, 560, 105)
        f2 = font(11, 480, 95)
        b1 = d.textbbox((0, 0), 'H', font=f1)
        b2 = d.textbbox((0, 0), 'H', font=f2)
        led(d, (x1, 1 - b1[1]), a, f1)
        led(d, (x1, 12 - b2[1]), b, f2)
        put(np.asarray(im, float), i % 6 * 160, y0 + i // 6 * 20)
    f = font(11, 600, 100)
    for i in range(10):
        im = Image.new('L', (8, 10))
        d = ImageDraw.Draw(im)
        d.fontmode = '1'
        bb = d.textbbox((0, 0), str(i), font=f)
        d.text(((7 - bb[2] + bb[0]) // 2 - bb[0], 1 - bb[1]), str(i), 255, font=f)
        put(np.asarray(im, float), i * 8, 1014)
    return A.astype(np.uint8), dict(words=words, signs=[' '.join(s) for s in SIGNS], signY=y0)


if __name__ == '__main__':
    a, meta = build()
    n = pack.write(os.path.join(ROOT, 'public/vehicles/atlas.pack'), meta, {'img': a})
    json.dump(meta, open(os.path.join(HERE, 'atlas.json'), 'w'))
    print('atlas', n // 1024, 'KB', len(meta['words']), 'words, signs at y', meta['signY'])
    if len(sys.argv) > 1:
        Image.fromarray(a).save(sys.argv[1])
