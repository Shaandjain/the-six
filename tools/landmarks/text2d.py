"""Text -> shapely glyph outlines in metres (cap height = size, baseline y = 0). Glyphs are traced from a large raster, so any TTF works."""

import functools, numpy as np, cv2
from PIL import Image, ImageDraw, ImageFont
from shapely.geometry import Polygon, MultiPolygon
import fonts

EM = 640


@functools.lru_cache(None)
def _font(family, weight):
    f = ImageFont.truetype(fonts.path(family), EM)
    try:
        f.set_variation_by_axes(
            [weight if a['name'] in (b'Weight', 'Weight') else a['default'] for a in f.get_variation_axes()]
        )
    except OSError:
        pass
    return f


@functools.lru_cache(None)
def _cap(family, weight):
    b = _font(family, weight).getbbox('H', anchor='ls')
    return -b[1]


@functools.lru_cache(None)
def glyph(ch, family, weight):
    f = _font(family, weight)
    b = f.getbbox(ch, anchor='ls')
    w, h = b[2] - b[0] + 8, b[3] - b[1] + 8
    if w <= 8 or h <= 8:
        return MultiPolygon(), f.getlength(ch)
    im = Image.new('L', (w, h))
    ImageDraw.Draw(im).text((4 - b[0], 4 - b[1]), ch, font=f, fill=255, anchor='ls')
    cs, hi = cv2.findContours((np.asarray(im) > 127).astype(np.uint8), cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    P = []
    pts = lambda c: np.asarray(cv2.approxPolyDP(c, 1.3, True)[:, 0], float) * (1, -1) + (b[0] - 4, -(b[1] - 4))
    for i, c in enumerate(cs):
        if hi[0][i][3] >= 0 or len(c) < 8:
            continue
        holes, j = [], hi[0][i][2]
        while j >= 0:
            holes.append(pts(cs[j]))
            j = hi[0][j][0]
        g = Polygon(pts(c), [q for q in holes if len(q) >= 3]).buffer(0)
        P += [g] if g.geom_type == 'Polygon' else list(g.geoms)
    return MultiPolygon(P), f.getlength(ch)


def layout(text, family='Archivo', weight=700, size=1.0, tracking=0.0, align='center'):
    """[(outline, x offset)] ready to extrude. tracking = extra space between letters in cap heights."""
    from shapely import transform

    k = size / _cap(family, weight)
    f = _font(family, weight)
    x, out = 0.0, []
    for i, ch in enumerate(text):
        g, a = glyph(ch, family, weight)
        if not g.is_empty:
            out.append((transform(g, lambda q: q * k), x))
        x += (
            f.getlength(text[i : i + 2]) - f.getlength(text[i + 1 : i + 2]) if i + 1 < len(text) else a
        ) * k + tracking * size * (i + 1 < len(text))
    dx = {'left': 0.0, 'center': -x / 2, 'right': -x}[align]
    return [(g, o + dx) for g, o in out]


def width(text, family='Archivo', weight=700, size=1.0, tracking=0.0):
    r = layout(text, family, weight, size, tracking, 'left')
    return max((g.bounds[2] + o for g, o in r), default=0.0)
