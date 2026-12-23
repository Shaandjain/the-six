"""Draws the capital letters of THE SIX: our own geometric station face, proportioned after photographs of the 1950s-60s lettering on Toronto subway walls
(Pape, Royal York, High Park, Summerhill, St Clair). Skeletons and polygons only, one stroke width, no outlines taken from any font.
Needs fonttools, brotli, skia-pathops:   python tools/ui/stationfont.py public/fonts/six-station.woff2"""

import math, sys
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from pathops import LineCap, LineJoin, Path, PathPen, difference, intersection, union

H, T, OV = 700, 113, 9  # cap height, stroke (0.16 H on the walls), overshoot of rounds and points
R = H / 2 + OV - T / 2  # centre-line radius of the round letters


class Shape:
    def __init__(s):
        s.p = Path()

    def add(s, *paths):
        o = Path()
        union([p for p in (s.p, *paths) if len(list(p.segments))], o.getPen(glyphSet=None))
        s.p = o
        return s

    def cut(s, *paths):
        o = Path()
        difference([s.p], paths, o.getPen(glyphSet=None))
        s.p = o
        return s

    def clip(s, path):
        o = Path()
        intersection([s.p], [path], o.getPen(glyphSet=None))
        s.p = o
        return s


def poly(*pts):
    if sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(pts, (*pts[1:], pts[0]))) < 0:
        pts = pts[::-1]  # one winding for all, or unions leave holes
    q = Path()
    q.moveTo(*pts[0])
    [q.lineTo(*p) for p in pts[1:]]
    q.close()
    return q


def rect(x0, y0, x1, y1):
    return poly((x0, y0), (x1, y0), (x1, y1), (x0, y1))


def arc_to(q, cx, cy, rx, ry, a0, a1, move=False):
    n = max(1, math.ceil(abs(a1 - a0) / 45))
    d = math.radians(a1 - a0) / n
    k = 4 / 3 * math.tan(d / 4)
    a = math.radians(a0)
    if move:
        q.moveTo(cx + rx * math.cos(a), cy + ry * math.sin(a))
    for _ in range(n):
        b = a + d
        q.cubicTo(
            cx + rx * (math.cos(a) - k * math.sin(a)),
            cy + ry * (math.sin(a) + k * math.cos(a)),
            cx + rx * (math.cos(b) + k * math.sin(b)),
            cy + ry * (math.sin(b) - k * math.cos(b)),
            cx + rx * math.cos(b),
            cy + ry * math.sin(b),
        )
        a = b


def pen(*steps, t=T):
    """Centre line -> stroke with square-cut ends and sharp corners. steps: (x, y) points or ('arc', cx, cy, rx, ry, a0, a1)."""
    q = Path()
    first = True
    for s in steps:
        if s[0] == 'arc':
            arc_to(q, *s[1:], move=first)
        elif first:
            q.moveTo(*s)
        else:
            q.lineTo(*s)
        first = False
    q.stroke(t, LineCap.BUTT_CAP, LineJoin.MITER_JOIN, 20)
    return q


def ellipse(cx, cy, rx, ry):
    q = Path()
    arc_to(q, cx, cy, rx, ry, 0, 360, True)
    q.close()
    return q


def wedge(w, up=True):
    """Outer triangle of A (or V) and the same triangle moved in by one stroke."""
    tip, base, s = (H + OV + 4, 0, 1) if up else (-OV - 4, H, -1)
    h = abs(tip - base)
    g = T / math.sin(math.atan2(h, w / 2))
    c = w / 2
    return poly((0, base), (c, tip), (w, base)), poly((g, base), (c, tip - s * g * h / (w / 2)), (w - g, base))


def zig(xs, first_up):
    """Zigzag with sharp corners that end on the cap line and the base line (M, N, W)."""
    top, bot = H + OV, -OV
    n = len(xs)
    ys = [(bot if (i % 2 == 0) == first_up else top) for i in range(n)]
    for _ in range(30):
        for i in range(1, n - 1):
            a, b = (math.atan2(xs[j] - xs[i], ys[j] - ys[i]) for j in (i - 1, i + 1))
            half = abs((a - b + math.pi) % (2 * math.pi) - math.pi) / 2
            m = T / 2 / max(0.12, math.sin(half))
            s = 1 if ys[i] > H / 2 else -1
            mid = math.atan2(math.sin(a) + math.sin(b), math.cos(a) + math.cos(b)) + math.pi
            ys[i] = (top if s > 0 else bot) - m * math.cos(mid)
    pts = list(zip(xs, ys))
    ext = lambda p, q: (p[0] + (p[0] - q[0]) * 0.4, p[1] + (p[1] - q[1]) * 0.4)
    return (
        Shape()
        .add(pen(ext(pts[0], pts[1]), *pts[1:-1], ext(pts[-1], pts[-2])))
        .clip(rect(-900, -OV if first_up else -OV, 1900, H + OV))
        .cut(rect(-900, -99, 1900, 0) if first_up else rect(-900, H, 1900, 999))
    )


def bowl(x, y0, y1, w):
    """Closed half-round on a stem: straight run, then a true semicircle."""
    r = (y1 - y0 - T) / 2
    cx = x + w - T / 2 - r
    return pen((x, y1 - T / 2), (cx, y1 - T / 2), ('arc', cx, (y0 + y1) / 2, r, r, 90, -90), (x, y0 + T / 2))


def leg(x0, y0, ang, x_end=None):
    """45 degree style leg from (x0, y0) down to the base line, end cut square to the stroke so that its corner stands on the line."""
    a = math.radians(ang)
    y1 = T / 2 * math.cos(a) - 2
    return pen((x0, y0), (x0 + (y0 - y1) / math.tan(a), y1))


G = {}


def glyph(ch, shape, lsb, w, rsb):
    G[ch] = (shape, lsb, w, rsb)


ST, RD, DG = 74, 42, 16  # side bearings: stem, round, diagonal
stem = lambda x=0, y0=0, y1=H: rect(x, y0, x + T, y1)

o, i = wedge(664)
glyph('A', Shape().add(o).cut(i).add(Shape().add(rect(0, 122, 664, 122 + T * 0.97)).clip(o).p), DG, 664, DG)
glyph('B', Shape().add(stem(), bowl(T / 2, 322, H, 372), bowl(T / 2, 0, 322 + T, 428)), ST, 484, RD)
glyph('C', Shape().add(pen(('arc', H / 2, H / 2, R, R, 46, 314))), RD, 610, 26)
glyph('D', Shape().add(stem(), bowl(T / 2, 0, H, 526)), ST, 582, RD)
glyph(
    'E',
    Shape().add(stem(), rect(0, 0, 432, T), rect(0, H - T, 432, H), rect(0, H / 2 - T / 2, 392, H / 2 + T / 2)),
    ST,
    432,
    44,
)
glyph('F', Shape().add(stem(), rect(0, H - T, 424, H), rect(0, 292, 376, 292 + T)), ST, 424, 30)
gx = H / 2 + R * 0.78
gy = H / 2 - math.sqrt((R + T / 2) ** 2 - (gx + T / 2 - H / 2) ** 2)
glyph(
    'G',
    Shape().add(
        Shape().add(pen(('arc', H / 2, H / 2, R, R, 44, 332))).cut(rect(gx + T / 2, -50, 999, 372)).p,
        rect(gx - T / 2, gy, gx + T / 2, 372),
        rect(H / 2 + 26, 372 - T, gx + T / 2, 372),
    ),
    RD,
    gx + T / 2,
    62,
)
glyph('H', Shape().add(stem(), stem(496 - T), rect(0, 312, 496, 312 + T)), ST, 496, ST)
glyph('I', Shape().add(stem()), ST, T, ST)
glyph(
    'J',
    Shape().add(pen(('arc', 158, 178, 178 - T / 2 + OV, 178 - T / 2 + OV, 206, 360), (158 + 178 - T / 2 + OV, H))),
    20,
    345,
    ST,
)
ka = math.radians(47)
ky, kx = 262, T * 0.7
ex = kx + (H - T / 2 * math.cos(ka) - ky) / math.tan(ka)
glyph(
    'K',
    Shape().add(
        stem(),
        Shape()
        .add(
            pen((kx - 90 * math.cos(ka), ky - 90 * math.sin(ka)), (ex, H - T / 2 * math.cos(ka) + 2)),
        )
        .cut(rect(-300, -99, 0, 999))
        .p,
        leg(kx + 118, ky + 118 * math.tan(ka), 46),
    ),
    ST,
    508,
    DG,
)
glyph('L', Shape().add(stem(), rect(0, 0, 404, T)), ST, 404, 26)
glyph('M', zig([36, 214, 376, 538, 716], True), 6, 752, 6)
ng = T / math.sin(math.atan2(H, 540 - T * 1.3))
glyph('N', Shape().add(stem(), stem(540 - T), poly((0, H), (ng, H), (540, 0), (540 - ng, 0))), ST, 540, ST)
glyph(
    'O',
    Shape().add(ellipse(H / 2, H / 2, R + T / 2, R + T / 2)).cut(ellipse(H / 2, H / 2, R - T / 2, R - T / 2)),
    RD,
    H,
    RD,
)
glyph('P', Shape().add(stem(), bowl(T / 2, 168, H, 388)), ST, 444, 26)
glyph(
    'Q',
    Shape()
    .add(ellipse(H / 2, H / 2, R + T / 2, R + T / 2))
    .cut(ellipse(H / 2, H / 2, R - T / 2, R - T / 2))
    .add(pen((H / 2 + 52, 248), (H / 2 + 330, -30), t=T * 0.94)),
    RD,
    H + 6,
    RD - 6,
)
glyph('R', Shape().add(stem(), bowl(T / 2, 258, H, 366), leg(196, 330, 45)), ST, 486, DG)
# S: two circles joined by their common inner tangent, then widened; the tangent keeps the spine free of corners
r1, r2, wide = 131, 149, 1.17
c1, c2 = H + OV - T / 2 - r1, r2 + T / 2 - OV
ta = 270 - math.degrees(math.acos((r1 + r2) / (c1 - c2)))
sx = r2 * wide + T / 2
spine = pen(('arc', sx, c1, r1 * wide, r1, 38, ta), ('arc', sx, c2, r2 * wide, r2, ta - 180, -148))
glyph('S', Shape().add(spine), 36, 2 * sx, 40)
glyph('T', Shape().add(rect(0, H - T, 500, H), stem(250 - T / 2)), 18, 500, 18)
ur = 248 - T / 2
glyph(
    'U',
    Shape().add(pen((T / 2, H), (T / 2, 248 - OV), ('arc', 248, 248 - OV, ur, ur, 180, 360), (496 - T / 2, H))),
    ST - 4,
    496,
    ST - 4,
)
o, i = wedge(628, False)
glyph('V', Shape().add(o).cut(i), DG, 628, DG)
glyph('W', zig([34, 206, 392, 578, 750], False), 6, 784, 6)


def cross(w, y0=0, y1=H):
    g = T / math.sin(math.atan2(y1 - y0, w - T * 1.2))
    return poly((0, y0), (g, y0), (w, y1), (w - g, y1)), poly((0, y1), (g, y1), (w, y0), (w - g, y0))


glyph('X', Shape().add(*cross(560)), DG, 560, DG)
yg = T / math.sin(math.atan2(H - 300, 292 - T / 2))
glyph(
    'Y',
    Shape().add(
        poly((0, H), (yg, H), (292 + T / 2, 268), (292 + T / 2, 0), (292 - T / 2, 0), (292 - T / 2, 292)),
        poly((584, H), (584 - yg, H), (292 - T / 2, 268), (292 - T / 2, 100), (292 + T / 2, 100), (292 + T / 2, 292)),
    ),
    DG - 4,
    584,
    DG - 4,
)
zg = T / math.sin(math.atan2(H - T, 380))
glyph(
    'Z',
    Shape().add(
        rect(10, H - T, 500, H),
        rect(0, 0, 510, T),
        poly((0, T), (500 - zg, H - T), (500, H - T), (zg, T)),
        rect(0, T * 0.5, zg, T),
        rect(500 - zg, H - T, 500, H - T * 0.5),
    ),
    30,
    510,
    30,
)
glyph(
    '&',
    Shape().add(
        pen(
            (560, 0),
            (196, 452),
            ('arc', 262, 536, 106, 108, 205, -25),
            (150, 262),
            ('arc', 210, 172, 158, 126, 138, 300),
            (520, 330),
        )
    ),
    40,
    580,
    10,
)
dot = lambda x=0, y=0: rect(x, y, x + T * 1.06, y + T * 1.06)
glyph('.', Shape().add(dot()), 40, T * 1.06, 40)
glyph(',', Shape().add(poly((26, T * 1.06), (26 + T * 1.06, T * 1.06), (T * 0.7, -96), (0, -96))), 22, T * 1.3, 40)
glyph("'", Shape().add(poly((0, H), (T, H), (T * 0.82, H - 230), (T * 0.18, H - 230))), 36, T, 36)
glyph('-', Shape().add(rect(0, 270, 250, 270 + T * 0.92)), 46, 250, 46)
glyph('/', Shape().add(poly((0, -60), (T * 1.08, -60), (400, H + 40), (400 - T * 1.08, H + 40))), 12, 400, 12)
glyph('!', Shape().add(dot(), poly((-4, H), (T + 10, H), (T * 0.86, 206), (T * 0.2, 206))), 60, T, 60)
glyph(
    '?',
    Shape().add(
        dot(120),
        pen(('arc', 176, H + OV - T / 2 - 142, 142, 142, 176, -52), (120 + T * 0.53, 350), (120 + T * 0.53, 204)),
    ),
    26,
    370,
    30,
)
glyph('+', Shape().add(rect(0, 294, 420, 294 + T), rect(210 - T / 2, 140, 210 + T / 2, 560)), 40, 420, 40)

glyph('(', Shape().add(pen(('arc', 330, H / 2, 270, 520, 128, 232))), 50, 170, 20)
glyph(')', Shape().add(pen(('arc', -160, H / 2, 270, 520, 52, -52))), 20, 170, 50)
glyph(
    '"',
    Shape().add(*(poly((x, H), (x + T, H), (x + T * 0.82, H - 230), (x + T * 0.18, H - 230)) for x in (0, 170))),
    36,
    170 + T,
    36,
)
glyph('\u00b0', Shape().add(pen(('arc', 128, H - 118, 86, 86, 90, 450), t=T * 0.74)), 30, 256, 40)
glyph('$', Shape().add(spine, *(rect(sx - T * 0.42, y, sx + T * 0.42, y + 130) for y in (-88, H - 42))), 36, 2 * sx, 40)
glyph(
    '#',
    Shape().add(
        rect(0, 178, 560, 178 + T * 0.8),
        rect(30, 432, 590, 432 + T * 0.8),
        *(poly((x, 0), (x + T * 0.84, 0), (x + 90 + T * 0.84, H), (x + 90, H)) for x in (112, 306)),
    ),
    40,
    590,
    40,
)
e = G['E']
glyph('\u00c9', Shape().add(e[0].p, poly((150, H + 48), (258, H + 48), (356, H + 196), (222, H + 196))), *e[1:])


# numerals: every advance is 556 so that gauges and timers never jitter
def num(ch, shape, w):
    glyph(ch, shape, (556 - w) / 2, w, (556 - w) / 2)


top, bot = H + OV - T / 2, T / 2 - OV
num('0', Shape().add(pen(('arc', 230, H / 2, 230 - T / 2, R, 90, 450), t=T)), 460)
num(
    '1',
    Shape().add(stem(150), poly((150, H), (150 + T, H), (150 + T, H - 40), (0, H - 178), (0, H - 178 + T * 1.02))),
    300,
)
r = 172
te = -38
px, py = 222 + r * 1.06 * math.cos(math.radians(te)), top - r + r * math.sin(math.radians(te))
num(
    '2',
    Shape()
    .add(
        pen(
            ('arc', 222, top - r, r * 1.06, r, 168, te), (px - (py - T * 0.5) / math.tan(math.radians(52)), T * 0.5 - 1)
        ),
        rect(8, 0, 442, T),
    )
    .clip(rect(-99, 0, 999, 999)),
    446,
)
r1, r2 = 139, (top - bot) / 2 - 139
num(
    '3',
    Shape().add(
        pen(('arc', 208, top - r1, r1 * 1.14, r1, 152, -90), (160, top - 2 * r1)),
        pen((160, bot + 2 * r2), ('arc', 208, bot + r2, r2 * 1.14, r2, 90, -150)),
    ),
    440,
)
num(
    '4',
    Shape()
    .add(poly((0, 138), (0, 200), (262, H), (288 + T, H), (288 + T, 138)))
    .cut(poly((154, 138 + T), (288, 138 + T), (288, 506)))
    .add(stem(288), rect(0, 138, 482, 138 + T)),
    482,
)
r = 208
num(
    '5',
    Shape().add(
        rect(76, H - T, 412, H),
        poly((76, H), (76 + T, H), (58 + T, 356), (52, 356)),
        pen(('arc', 214, bot + r, r * 1.02, r, 117, -146)),
    ),
    446,
)
r = 194
f = 153
x0, y0 = 236 + r * 1.04 * math.cos(math.radians(f)), bot + r + r * math.sin(math.radians(f))
g6 = Shape().add(
    pen(('arc', 236, bot + r, r * 1.04, r, 90, 450)),
    Shape()
    .add(pen((x0 - 8, y0 - 14), (x0 + 340, y0 + 340 * math.tan(math.radians(f - 91.5)))))
    .clip(rect(-99, 0, 999, H))
    .p,
)
num('6', g6, 476)
num('9', Shape().add(g6.p.transform(-1, 0, 0, -1, 476, H)), 476)
sg = T / math.sin(math.atan2(H - T, 300))
num(
    '7',
    Shape().add(
        rect(0, H - T, 446, H),
        poly((104, 0), (104 + sg, 0), (446, H - T), (446, H - T * 0.8), (446 - sg, H - T * 0.8), (446 - sg, H - T)),
    ),
    446,
)
r1 = 138
r2 = (top - bot) / 2 - r1
num(
    '8',
    Shape().add(
        pen(('arc', 230, top - r1, r1 * 1.12, r1, 90, 450)), pen(('arc', 230, bot + r2, r2 * 1.12, r2, 90, 450))
    ),
    460,
)
glyph(':', Shape().add(dot(), dot(0, 360)), 66, T * 1.06, 66)
glyph('\u00d7', Shape().add(pen((0, 180), (330, 510)), pen((0, 510), (330, 180))), 50, 330, 50)
glyph(
    '%',
    Shape().add(
        pen(('arc', 128, 548, 100, 104, 90, 450), t=T * 0.82),
        pen(('arc', 560, 152, 100, 104, 90, 450), t=T * 0.82),
        poly((128, 0), (128 + T * 0.98, 0), (560, H), (560 - T * 0.98, H)),
    ),
    40,
    700,
    40,
)

NAME = {
    '&': 'ampersand',
    '.': 'period',
    ',': 'comma',
    "'": 'quotesingle',
    '-': 'hyphen',
    '/': 'slash',
    '!': 'exclam',
    '?': 'question',
    '+': 'plus',
    ':': 'colon',
    '\u00d7': 'multiply',
    '%': 'percent',
    '(': 'parenleft',
    ')': 'parenright',
    '"': 'quotedbl',
    '\u00b0': 'degree',
    '$': 'dollar',
    '#': 'numbersign',
    '\u00c9': 'Eacute',
    **dict(zip('0123456789', 'zero one two three four five six seven eight nine'.split())),
}
order = ['.notdef', 'space'] + [NAME.get(c, c) for c in G]
cmap = {
    32: 'space',
    0xA0: 'space',
    0x2019: 'quotesingle',
    0x2013: 'hyphen',
    0x201C: 'quotedbl',
    0x201D: 'quotedbl',
    0xE9: 'Eacute',
}
gl, mt = {}, {}
for c, (s, l, w, r) in G.items():
    n = NAME.get(c, c)
    cmap[ord(c)] = n
    if c.isalpha():
        cmap[ord(c.lower())] = n
    tt = TTGlyphPen(None)
    q = Path()
    s.p.simplify(fix_winding=True, keep_starting_points=False)
    s.p.draw(Cu2QuPen(tt, 0.6, reverse_direction=False))
    g = tt.glyph()
    from_x = l
    for k in range(len(g.coordinates) if hasattr(g, 'coordinates') else 0):
        g.coordinates[k] = (round(g.coordinates[k][0] + from_x), round(g.coordinates[k][1]))
    gl[n] = g
    mt[n] = (round(l + w + r), 0)
e = TTGlyphPen(None)
gl['.notdef'] = gl['space'] = e.glyph()
mt['.notdef'] = (400, 0)
mt['space'] = (300, 0)
fb = FontBuilder(1000, isTTF=True)
fb.setupGlyphOrder(order)
fb.setupCharacterMap(cmap)
fb.setupGlyf(gl)
g = fb.font['glyf']
fb.setupHorizontalMetrics({n: (mt[n][0], getattr(g[n], 'xMin', 0) or 0) for n in order})
fb.setupHorizontalHeader(ascent=900, descent=-200)
fb.setupNameTable(
    dict(
        familyName='Six Station',
        styleName='Regular',
        copyright='Drawn for THE SIX',
    )
)
fb.setupOS2(
    sTypoAscender=900,
    sTypoDescender=-200,
    sTypoLineGap=0,
    usWinAscent=900,
    usWinDescent=200,
    sCapHeight=H,
    sxHeight=H,
    usWeightClass=600,
)
fb.setupPost()
pairs = {
    ('A', 'V W Y T'): -66,
    ('V W Y T', 'A'): -66,
    ('P F', 'A'): -78,
    ('L', 'T V Y W'): -84,
    ('L', 'O C G Q'): -26,
    ('A', 'O C G Q'): -22,
    ('O D Q', 'A V W Y T'): -26,
    ('R K X', 'O C G Q'): -28,
    ('T Y V W', 'O C G Q'): -28,
    ('R', 'T V W Y'): -20,
    ('T V W Y F P', 'period comma'): -92,
}
addOpenTypeFeaturesFromString(
    fb.font, 'feature kern {\n' + ''.join(f'pos [{a}] [{b}] {v};\n' for (a, b), v in pairs.items()) + '} kern;'
)
fb.font.flavor = 'woff2'
fb.save(sys.argv[1])
print(sys.argv[1], len(order), 'glyphs')
