"""Parts that several group B landmarks share: outlines, pitched roofs, columns, clock dials, string lights, December trees. Import instead of common: from kit import *"""

import os, sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from common import *

gy = lambda x, z: float(ground_y(x, z))


def finish(b):
    """save and say where the triangles are"""
    e = b.save()
    print(
        '  '
        + ', '.join(f'{p["key"]} {p["tris"]}' for p in sorted(e['parts'], key=lambda p: -p['tris']) if p['tris'] > 400)
    )


# ---- outlines
def run_len(q):
    return np.r_[0, np.cumsum(np.hypot(*np.diff(A3(q), axis=0).T))]


def closed(q):
    q = A3(q)
    return np.r_[q, q[:1]]


def sample(q, s):
    """points of an open polyline at distances s from its start"""
    q, L = A3(q), run_len(q)
    return np.c_[np.interp(s, L, q[:, 0]), np.interp(s, L, q[:, 1])]


def spline(q, step=1.0, slack=0.12):
    """smooth curve through digitised points; slack = how far (m) it may leave them"""
    from scipy.interpolate import splev, splprep

    q = A3(q)
    t, u = splprep(q.T, s=len(q) * slack**2, k=min(3, len(q) - 1))
    n = max(2, round(run_len(q)[-1] / step))
    f = np.stack(splev(np.linspace(0, 1, 400), t), 1)
    L = run_len(f)
    return sample(f, np.linspace(0, L[-1], n + 1))


def round_corner(a, p, c, r, n=5):
    """arc that replaces the corner p between a and c"""
    a, p, c = A3(a), A3(p), A3(c)
    u, v = unit(a - p), unit(c - p)
    h = math.acos(np.clip(u @ v, -1, 1)) / 2
    o = p + unit(u + v) * r / math.sin(h)
    s, e = p + u * r / math.tan(h), p + v * r / math.tan(h)
    t = np.linspace(0, 1, n + 1)
    w = math.pi - 2 * h
    return o + (np.sin((1 - t) * w)[:, None] * (s - o) + np.sin(t * w)[:, None] * (e - o)) / math.sin(w)


def normals(q):
    """outward normals (right of the travel direction when z points down the page) at the vertices of an open polyline, mitred"""
    d = unit(np.diff(A3(q), axis=0))
    n = np.c_[-d[:, 1], d[:, 0]]
    a = np.r_[n[:1], n]
    c = np.r_[n, n[-1:]]
    m = unit(a + c)
    return m / np.maximum((m * a).sum(1), 0.3)[:, None]


def push(q, d):
    return A3(q) + normals(q) * np.reshape(d, (-1, 1) if np.ndim(d) else ())


def up3(q, y):
    return np.c_[A3(q)[:, 0], np.broadcast_to(y, len(q)), A3(q)[:, 1]]


def strip(b, q, y0, y1, f, u0=0.0, crease=20.0, d0=0.0, d1=0.0):
    """wall along an open polyline seen from its left-to-right side; d0, d1 = distance in front of the line at the bottom and the top"""
    s = run_len(q) + u0
    a, c = push(q, d0) if np.any(d0) else A3(q), push(q, d1) if np.any(d1) else A3(q)
    y0, y1 = np.broadcast_to(y0, len(s)), np.broadcast_to(y1, len(s))
    b.patch(np.stack([up3(a, y0), up3(c, y1)]), f, crease=crease, uv=np.stack([np.c_[s, y0], np.c_[s, y1]]))


def ledge(b, q, y, d0, d1, f, down=False):
    """level band between two offsets of an open polyline"""
    a, c = up3(push(q, d0), y), up3(push(q, d1), y)
    s = run_len(q)
    n = np.tile((0.0, -1.0 if down else 1.0, 0.0), (2 * len(q), 1))
    i = np.arange(len(q) - 1)
    m = len(q)
    b.emit(
        np.concatenate([a, c]),
        n,
        np.concatenate([np.c_[s, np.zeros(m)], np.c_[s, np.full(m, abs(d1 - d0))]]),
        np.concatenate([np.c_[i, i + 1, i + m + 1], np.c_[i, i + m + 1, i + m]]),
        f,
    )


def band(b, q, y0, y1, d, f, back=0.0):
    """projecting course on an open polyline: front, top and bottom; back = depth of its foot on the wall"""
    strip(b, q, y0, y1, f, d0=d, d1=d)
    ledge(b, q, y0, back, d, f, down=True)
    ledge(b, q, y1, back, d, f)


def parapet(b, poly, y, top, t, f):
    """inner face and coping of the upstand round a flat roof; the outer face belongs to the wall"""
    i = poly.buffer(-t, join_style='mitre')
    b.cap(poly.difference(i), top, f)
    for p in polys(i):
        for k, r in enumerate([p.exterior, *p.interiors]):
            q = closed(ring(np.asarray(r.coords)))
            strip(b, q if k else q[::-1], y, top, f)


def arc3(a, m, c, n=12):
    """circular arc from a over m to c"""
    a, m, c = A3(a), A3(m), A3(c)
    M = 2 * np.stack([m - a, c - a])
    o = np.linalg.solve(M, [m @ m - a @ a, c @ c - a @ a])
    r = np.hypot(*(a - o))
    w = lambda p: math.atan2(*(p - o)[::-1])
    w0 = w(a)
    d = lambda p: (w(p) - w0) % (2 * math.pi)
    e = d(c) if d(m) < d(c) else d(c) - 2 * math.pi
    t = w0 + np.linspace(0, e, n + 1)
    return o + r * np.c_[np.cos(t), np.sin(t)]


def skin(b, q, y0, y1, f, d=0.0, base=None, u0=0.0, crease=20.0):
    """wall along a line at distance d in front of it; v counts from base (default its foot), so that panes, floors and lettering start there"""
    p = push(q, d) if d else A3(q)
    s = run_len(p) + u0
    g = y0 if base is None else base
    b.patch(
        np.stack([up3(p, y0), up3(p, y1)]),
        f,
        crease=crease,
        uv=np.stack([np.c_[s, np.full(len(s), y0 - g)], np.c_[s, np.full(len(s), y1 - g)]]),
    )


@contextmanager
def on_line(b, q, s, d=0.0, y=0.0):
    """frame at distance s along a line: x along it, z outward, d in front"""
    p, r = sample(q, [max(s - 0.05, 0), max(s - 0.05, 0) + 0.1])
    m = sample(q, [s])[0]
    with b.at(m[0], y, m[1], yaw=deg(math.atan2(p[1] - r[1], r[0] - p[0]))), b.at(0, 0, d):
        yield


def word(b, q, s, y, string, f, size, depth=0.15, d=0.3, tracking=0.0, font='Archivo', weight=700, side=None):
    """lettering that follows a line (left to right seen from outside): centre at distance s, foot of the letters at y"""
    import text2d

    for c, (g, x) in zip(string.replace(' ', ''), text2d.layout(string, font, weight, size, tracking)):
        m = (g.bounds[0] + g.bounds[2]) / 2
        with on_line(b, q, s + x + m, d, y):
            b.text(c, f, size, depth, font, weight, 'left', side=side, x=-m)


def board(b, q, y0, y1, f, frame=None, t=0.6, rim=0.25, lip=0.12, back=True):
    """screen or poster on a line, picture counted from its lower left corner; frame = finish of the box of depth t behind it"""
    s = run_len(q)
    H = y1 - y0
    b.patch(
        np.stack([up3(q, y0), up3(q, y1)]),
        f(grid=(float(s[-1]), H)),
        crease=40,
        uv=np.stack([np.c_[s * 0.9995, 0 * s], np.c_[s * 0.9995, 0 * s + H * 0.9995]]),
    )
    if frame is None:
        return
    for a, c in ((y0 - rim, y0), (y1, y1 + rim)):
        band(b, q, a, c, lip, frame, back=-t if back else 0.0)
    for i, x0, x1 in ((0, -rim, 0.0), (len(s) - 1, 0.0, rim)):
        with on_line(b, q, s[i]):
            b.box((x0, y0 - rim, -t if back else 0.0), (x1, y1 + rim, lip), frame)
    if back:
        strip(b, A3(q)[::-1], y0 - rim, y1 + rim, frame, d0=t, d1=t)


# ---- masonry in a wall-local frame: x along the wall from its left end, y up, z outward
@contextmanager
def face(b, p0, p1):
    """frame of the wall from p0 to p1 (left to right seen from outside); yields its length"""
    d = A3(p1) - A3(p0)
    with b.at(p0[0], 0, p0[1], yaw=deg(math.atan2(-d[1], d[0]))):
        yield float(np.hypot(*d))


def spread(x0, x1, n):
    return [x0 + (x1 - x0) * (i + 0.5) / n for i in range(n)]


def row(xs, w, y, h, glass, frame=None, round_=False, **k):
    """equal openings centred on xs; round_ = half-circle head"""
    return [
        Opening(
            x - w / 2,
            y,
            w,
            h,
            arch=w * 0.49999 if round_ else k.get('arch', 0.0),
            glass=glass,
            frame=frame,
            **{a: c for a, c in k.items() if a != 'arch'},
        )
        for x in xs
    ]


def panel(b, x0, x1, y0, y1, f, ops=(), u0=0.0):
    """part of a wall between x0 and x1; its openings are given in the coordinates of the whole wall"""
    for o in ops:
        o.x -= x0
    b.wall((x0, 0), (x1, 0), y0, y1, f, ops, u0=u0 + x0)


def course(b, x0, x1, y0, y1, d, f, back=-0.05, ends=True):
    """projecting band; dressed on top and underneath"""
    b.box((x0, y0, back), (x1, y1, d), f, faces='xXyYZ' if ends else 'yYZ')


def arch(b, x, y, r, t, d, f, seg=12, z=0.0, a0=180.0, a1=0.0):
    """ring of stones round an arched head: centre (x, y), clear radius r, ring width t, standing d proud of the wall at z"""
    a = np.radians(np.linspace(a0, a1, seg + 1))
    c, s = np.cos(a), np.sin(a)
    L = np.radians(a0) * (r + t / 2) - a * (r + t / 2)
    P = lambda q, k: np.c_[x + c * q, y + s * q, np.full(seg + 1, z + k)]
    b.patch(
        np.stack([P(r, 0), P(r, d), P(r + t, d), P(r + t, 0)]),
        f,
        crease=25,
        uv=np.stack([np.c_[L, np.full(seg + 1, v)] for v in (-d, 0, t, t + d)]),
    )


def shaft(b, x, y0, y1, r, f, cap=None, z=0.0, seg=8, base=True):
    """colonnette with a block capital and a foot"""
    h = min(0.16 * (y1 - y0), 3.2 * r)
    b.lathe(
        [(r * 1.45, y0), (r * 1.35, y0 + r * 0.9), (r, y0 + r * 1.3), (r, y1 - h)] if base else [(r, y0), (r, y1 - h)],
        f,
        seg,
        cx=x,
        cz=z,
        crease=30,
    )
    b.lathe(
        [(r, y1 - h), (r * 1.25, y1 - h * 0.55), (r * 1.7, y1 - h * 0.25), (r * 1.7, y1)],
        cap or f,
        seg,
        cx=x,
        cz=z,
        crease=50,
    )


def corbels(b, x0, x1, y0, y1, d, step, w, f, z=0.0):
    """row of brackets under a cornice"""
    n = max(1, round((x1 - x0) / step))
    [b.box((x - w / 2, y0, z - 0.02), (x + w / 2, y1, z + d), f, faces='xXyZ') for x in spread(x0, x1, n)]


def rake(b, pts, w, h, f, back=0.35):
    """coping that climbs over a gable: pts = (x, y) from the left foot over the top to the right foot, w = overhang in front of the wall, back = depth behind it"""
    b.sweep(
        [(x, y, 0) for x, y in pts],
        [(-h * 0.25, -w), (h * 0.75, -w), (h * 0.75, back), (-h * 0.25, back)],
        f,
        up=(0, 0, -1),
        caps=True,
    )


# ---- roofs: x0, z0, x1, z1 = eaves
def hip(b, x0, z0, x1, z1, y0, y1, f, ridge=None):
    """hipped roof; ridge = (xa, za, xb, zb), default 45 degree hips"""
    if ridge is None:
        h = min(x1 - x0, z1 - z0) / 2
        ridge = (
            (x0 + h, (z0 + z1) / 2, x1 - h, (z0 + z1) / 2)
            if x1 - x0 >= z1 - z0
            else ((x0 + x1) / 2, z0 + h, (x0 + x1) / 2, z1 - h)
        )
    xa, za, xb, zb = ridge
    A, B = (xa, y1, za), (xb, y1, zb)
    c = [(x0, y0, z1), (x1, y0, z1), (x1, y0, z0), (x0, y0, z0)]
    same = abs(xa - xb) + abs(za - zb) < 0.05
    if same:
        [b.poly([c[i], c[(i + 1) % 4], A], f, up=(0, 1, 0)) for i in range(4)]
    elif abs(xa - xb) >= abs(za - zb):
        b.poly([c[0], c[1], B, A], f, up=(0, 1, 0))
        b.poly([c[1], c[2], B], f, up=(0, 1, 0))
        b.poly([c[2], c[3], A, B], f, up=(0, 1, 0))
        b.poly([c[3], c[0], A], f, up=(0, 1, 0))
    else:
        b.poly([c[1], c[2], A, B], f, up=(0, 1, 0))
        b.poly([c[2], c[3], A], f, up=(0, 1, 0))
        b.poly([c[3], c[0], B, A], f, up=(0, 1, 0))
        b.poly([c[0], c[1], B], f, up=(0, 1, 0))


def gable(b, x0, z0, x1, z1, y0, y1, f, axis='x', over=0.0):
    """ridge along axis, open ends; over = overhang at the two ends"""
    if axis == 'x':
        m = (z0 + z1) / 2
        x0, x1 = x0 - over, x1 + over
        b.poly([(x0, y0, z1), (x1, y0, z1), (x1, y1, m), (x0, y1, m)], f, up=(0, 1, 0))
        b.poly([(x1, y0, z0), (x0, y0, z0), (x0, y1, m), (x1, y1, m)], f, up=(0, 1, 0))
    else:
        m = (x0 + x1) / 2
        z0, z1 = z0 - over, z1 + over
        b.poly([(x1, y0, z1), (x1, y0, z0), (m, y1, z0), (m, y1, z1)], f, up=(0, 1, 0))
        b.poly([(x0, y0, z0), (x0, y0, z1), (m, y1, z1), (m, y1, z0)], f, up=(0, 1, 0))


def spire(b, poly, y0, y1, f, at=None):
    """pyramid over any outline"""
    r = ring(poly)
    c = r.mean(0) if at is None else at
    [
        b.poly([(*p[:1], y0, p[1]), (*q[:1], y0, q[1]), (c[0], y1, c[1])], f, up=(0, 1, 0))
        for p, q in zip(r, np.roll(r, -1, 0))
    ]


# ---- December: lamps on a wire, trees
def garland(b, path, ch, step=0.45, sag=0.0, size=0.045, gain=1.0, drop=0.0, seed=1):
    """string lights along a 3D polyline; sag = dip between two points, drop = icicle strands hanging up to this far"""
    P = A3(path)
    r = np.random.default_rng(seed)
    for a, c in zip(P, P[1:]):
        n = max(1, round(np.linalg.norm(c - a) / step))
        for i in range(n):
            t = (i + 0.5) / n
            p = a + (c - a) * t - (0, 4 * sag * t * (1 - t), 0)
            b.spark(p, ch, size, gain=gain * r.uniform(0.7, 1.15))
            if drop:
                [
                    b.spark(p - (0, 0.16 * (k + 1), 0), ch, size * 0.9, gain=gain * r.uniform(0.5, 1.0))
                    for k in range(int(r.integers(0, max(1, round(drop / 0.16)) + 1)))
                ]


def spruce(b, x, y, z, h, leaf, lights=None, balls=(), star=None, seed=3, tiers=None, per_m2=5.0, ball_share=1.0):
    """dressed conifer: whorls of drooping boughs round a dark core. balls = finishes of the baubles, lights = channel of the lamps"""
    r = np.random.default_rng(seed)
    R = h * 0.23
    n = tiers or max(10, int(h * 2.0))
    rad_at = lambda t: R * (1 - t) ** 0.92 + 0.05
    b.lathe(
        [(R * 0.72, y + h * 0.07), (R * 0.5, y + h * 0.3), (R * 0.22, y + h * 0.68), (0.02, y + h * 0.97)],
        leaf(color='#10180f'),
        14,
    )
    b.lathe([(h * 0.017, y), (h * 0.014, y + h * 0.1)], fin('bark'), 8)
    for k in range(n):
        t = k / n * 0.97
        y0 = y + h * (0.07 + 0.9 * t)
        ro = rad_at(t)
        m = max(7, int(9 + ro * 6.5))
        a0 = r.uniform(0, 6.28)
        dy = h * 0.9 / n
        for i in range(m):
            a = a0 + (i + r.uniform(-0.3, 0.3)) * 2 * math.pi / m
            L = ro * r.uniform(0.8, 1.12)
            w = min(0.5 * L, 1.15 * math.pi * ro / m * 1.25)
            c, s = math.cos(a), math.sin(a)
            d = A3((c, 0, s))
            q = A3((-s, 0, c))
            o = A3((x, y0 + r.uniform(-0.35, 0.35) * dy, z))
            ri = L * 0.12
            root, tip = o + d * ri + (0, dy * 1.4, 0), o + d * L - (0, dy * 0.5, 0)
            mid = o + d * L * 0.62 + (0, dy * 0.6, 0)
            g = leaf.t('#%02x%02x%02x' % tuple(int(v * r.uniform(0.72, 1.12)) for v in (225, 232, 220)))
            pts = [root, mid - q * w - (0, dy * 0.5, 0), tip, mid + q * w - (0, dy * 0.5, 0), mid]
            up = unit(d * 0.75 + (0, 0.66, 0))
            N = [up, unit(up - q * 0.5), unit(d + (0, 0.15, 0)), unit(up + q * 0.5), up]
            b.emit(
                pts,
                N,
                [(0, 0), (w, L * 0.5), (0, L), (-w, L * 0.5), (0, L * 0.5)],
                [[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]],
                g,
            )
    area = math.pi * R * h
    G = 2.39996
    for i in range(int(area * per_m2) if lights else 0):
        t = 1 - math.sqrt((i + 0.5) / (area * per_m2))
        ro = rad_at(t) * r.uniform(0.88, 1.06)
        b.spark(
            (x + ro * math.cos(i * G), y + h * (0.08 + 0.88 * t), z + ro * math.sin(i * G)),
            lights,
            0.05,
            gain=r.uniform(0.6, 1.2),
        )
    if balls:
        bf = {
            f.key + str(f.tint): b.capture(
                lambda f=f: b.lathe([(0.001, -1), (0.7, -0.72), (1, 0), (0.7, 0.72), (0.001, 1)], f, 7, crease=80)
            )
            for f in balls
        }
        bf = list(bf.values())
        m = int(area * 1.1 * ball_share)
        for i in range(m):
            t = 1 - math.sqrt((i + 0.5) / m)
            ro = rad_at(t) * 0.99
            a = i * G + 1
            b.paste(
                bf[int(r.integers(len(bf)))],
                x + ro * math.cos(a),
                y + h * (0.08 + 0.88 * t),
                z + ro * math.sin(a),
                scale=r.uniform(0.07, 0.14) * (1 + h / 30),
            )
    if star:
        q = [
            (
                (0.95 if k % 2 == 0 else 0.4) * math.sin(k * math.pi / 5),
                (0.95 if k % 2 == 0 else 0.4) * math.cos(k * math.pi / 5),
            )
            for k in range(10)
        ]
        for w in (0, 90):
            with b.at(x, y + h * 1.0, z, yaw=w):
                b.poly([(u, v, 0.06) for u, v in q[::-1]], star)
                b.poly([(u, v, -0.06) for u, v in q], star)
