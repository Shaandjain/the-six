"""Shared by the landmarks of group C: flat facets with windows cut along any line, arches, carving, steps, battlements, hipped roofs, poles.
Walls are built in a local frame: `with b.at(x, 0, z, yaw)` puts +x to the right as seen from outside and +z towards the viewer (yaw 0 faces south, 90 east, 180 north, -90 west)."""

import os, sys

sys.path[:0] = [os.path.join(os.path.dirname(os.path.abspath(__file__)), p) for p in ('..', '../a')]
from common import *
from towers import skin, fins, rails, sides, lattice, flag, flat_roof
from shapely.geometry.polygon import orient
from shapely.ops import split as _split_geom


# ---- finishes several of these landmarks share
def rubble(color, l=0.62, h=0.27, relief=0.6, mat='limestone', **k):
    """Stone walling in courses of uneven height and length (l, h = mean size). relief 0 = sawn face, 1 = rock face."""
    return group_mode(
        48,
        fin(mat, color),
        **dict(
            grid=(l, h),
            joint_depth=relief,
            joint=0.014,
            joint_dark=0.4,
            tone=0.16,
            hue=0.8,
            streaks=0.25,
            grime=0.5,
            macro=0.12,
        )
        | k,
    )


def carved(f, size=0.5, motif=2, depth=0.5, **k):
    return group_mode(
        18,
        f,
        **dict(grid=(size, size) if np.ndim(size) == 0 else size, flags=motif, joint_depth=depth, block=(0, 0)) | k,
    )  # 0 Greek key, 1 rosettes, 2 scrolling leaves, 3 upright leaves, 4 figures (src/landmarks/a/modes.wgsl)


def panes(w=0.36, h=0.45, **k):
    """Old window with small panes. The lights inside follow the hours of old offices (room=1) or of flats (room=2)."""
    return glazing(
        **dict(
            grid=(w, h),
            frame_w=0.014,
            frame='#24231f',
            glass='#aab0a4',
            reflect=0.32,
            wobble=1.1,
            room=1,
            room_bays=8,
            room_depth=7,
            blinds=0.35,
            lamp='#ffdca8',
            lamp_nits=1.0,
        )
        | k
    )


# ---- planes in space
def plane(a, c, d):
    a = A3(a)
    return a, unit(np.cross(A3(c) - a, A3(d) - a))


def drop(p, q):
    p = A3(p)
    return p - q[1] * ((p - q[0]) @ q[1])  # nearest point of a plane


def slide(p, q):
    p = A3(p)
    h = q[1] * (1, 0, 1)
    return p - h * (((p - q[0]) @ q[1]) / (h @ h))  # the same without a change of height


def meet(q, r, y):
    A = np.stack([q[1], r[1], (0, 1, 0)])
    return np.linalg.solve(A, [q[1] @ q[0], r[1] @ r[0], y])  # common point of two planes at height y


def lower(p, top, y):
    p, top = A3(p), A3(top)
    return p + (p - top) * (p[1] - y) / (top[1] - p[1])  # run an edge further down to height y


class Face:
    """A flat facet with its own drawing board. pts = corners in space (the first is the origin), out = rough outward direction, run = direction of the panel joints (default: up the slope)."""

    def __init__(s, pts, out, run=None):
        P = A3(pts)
        e = np.roll(P, -1, 0)
        n = unit(np.cross(P - P[0], e - P[0]).sum(0))
        s.n = n if n @ A3(out) >= 0 else -n
        s.o = P[0]
        h = np.cross((0, 1, 0), s.n)
        s.h = unit(h) if np.linalg.norm(h) > 1e-3 else A3((1, 0, 0))
        s.w = np.cross(s.n, s.h)
        s._aim(run)
        s.poly = Polygon(s.uv(P)).buffer(0)

    def _aim(s, run):
        r = A3(run) if run is not None else s.w
        s.v = unit(r - s.n * (r @ s.n))
        s.u = np.cross(s.v, s.n)

    def turned(s, run):
        """The same facet with another joint direction; outlines move over with to()."""
        f = object.__new__(Face)
        f.__dict__.update(s.__dict__)
        f._aim(run)
        f.poly = s.to(f, s.poly)
        return f

    def uv(s, P):
        q = np.atleast_2d(A3(P)) - s.o
        return np.c_[q @ s.u, q @ s.v]

    def at(s, q, k=0.0):
        q = np.atleast_2d(A3(q))
        return s.o + np.outer(q[:, 0], s.u) + np.outer(q[:, 1], s.v) + s.n * k

    def frame(s, p, k=0.0):
        """Matrix for b.at(M=...): origin at p (moved onto the facet, k in front of it), x to the right, y up the slope, z outwards."""
        M = np.eye(4)
        M[:3, :3] = np.c_[s.h, s.w, s.n]
        M[:3, 3] = drop(p, (s.o, s.n)) + s.n * k
        return M

    def to(s, f, g):
        return shapely.transform(g, lambda q: f.uv(s.at(q)))

    def shape(s, pts):
        return Polygon(s.uv(pts)).buffer(0)

    def strip(s, p, q, w, ext=0.0):
        a, c = s.uv([p, q])
        d = unit(c - a) * ext
        return LineString([a - d, c + d]).buffer(w / 2, cap_style='flat')

    def lines(s, g, d, pitch, w, off=0.0):
        """Parallel strips across the outline g, d = direction in space."""
        a = s.uv([s.o + unit(d) * 200, s.o - unit(d) * 200])
        t = unit(a[0] - a[1])
        n = A3((-t[1], t[0]))
        c = np.asarray(g.envelope.exterior.coords) @ n
        m = A3(g.centroid.coords[0]) @ t
        return unary_union(
            [
                LineString([n * k + t * (m - 99), n * k + t * (m + 99)]).buffer(w / 2, cap_style='flat')
                for k in np.arange(math.ceil((c.min() - off) / pitch) * pitch + off, c.max(), pitch)
            ]
        )

    def draw(s, b, g, f, k=0.0, glass=False):
        """Flat outline k in front of the facet. glass=True keeps the texture upright so that rooms behind it stand straight."""
        for p in polys(g):
            p = orient(p)
            R = [np.asarray(r.coords)[:-1] for r in (p.exterior, *p.interiors)]
            q = np.concatenate(R)
            P = s.at(q, k)
            b.emit(P, np.tile(s.n, (len(P), 1)), np.c_[P @ s.h, P @ s.w] if glass else q, tri2d(R), f)

    def raised(s, b, g, k0, k1, f):
        """Extrude an outline from depth k0 to height k1 above the facet."""
        s.draw(b, g, f, k1)
        for p in polys(g):
            p = orient(p)
            for r in (p.exterior, *p.interiors):
                a = np.asarray(r.coords)[:-1]
                c = np.roll(a, -1, 0)
                d = c - a
                L = np.hypot(*d.T)
                m = L > 1e-4
                a, c, d, L = a[m], c[m], d[m], L[m]
                n = (d[:, 1:] * s.u - d[:, :1] * s.v) / L[:, None]
                o = np.arange(len(a))[:, None] * 4
                z = 0 * L
                b.emit(
                    np.stack([s.at(a, k0), s.at(c, k0), s.at(c, k1), s.at(a, k1)], 1).reshape(-1, 3),
                    np.repeat(n, 4, 0),
                    np.stack([np.c_[z, z], np.c_[L, z], np.c_[L, z + k1 - k0], np.c_[z, z + k1 - k0]], 1).reshape(
                        -1, 2
                    ),
                    np.concatenate([o + [0, 1, 2], o + [0, 2, 3]]),
                    f,
                )

    def pane(s, b, g, glass, frame, fw=0.16, bars=None, back=0.12, proud=0.06, lod=0):
        """Window of any outline: glass set back, frame round it and bars standing out of it. bars = shapely area. From far away the outline is simply glass."""
        if lod:
            s.draw(b, g, glass, 0.0, glass=True)
            return
        inner = g.buffer(-fw, join_style='mitre')
        fr = g.difference(inner)
        fr = fr.union(bars.intersection(g)) if bars is not None else fr
        s.raised(b, fr, -back, proud, frame)
        s.draw(b, g.difference(fr).buffer(0.01), glass, -back + 0.03, glass=True)


def cut(g, line):
    """Split a polygon along a line; returns the pieces, largest first."""
    return sorted((q for p in polys(g) for q in polys(_split_geom(p, LineString(line)))), key=lambda p: -p.area)


# ---- stone details in a wall frame (x right, y up, z out)
def wall(b, x0, x1, y0, y1, f, openings=()):
    """Landmark.wall on the plane z = 0 of the frame; openings count from x = 0 of the frame, not from the end of the wall."""
    for o in openings:
        o.x -= x0
    b.wall((x0, 0), (x1, 0), y0, y1, f, openings, u0=x0)


@contextmanager
def side(b, r, which):
    """Frame of one side ('s', 'e', 'n', 'w') of the rectangle r = (x0, z0, x1, z1); yields the range of x in it. In 'n' and 'e' frames x = minus the world coordinate."""
    x0, z0, x1, z1 = r
    x, z, yaw, lo, hi = dict(
        s=(0, z1, 0, x0, x1), n=(0, z0, 180, -x1, -x0), e=(x1, 0, 90, -z1, -z0), w=(x0, 0, -90, z0, z1)
    )[which]
    with b.at(x, 0, z, yaw):
        yield lo, hi


def even(lo, hi, n, margin=0.0):
    p = (hi - lo - 2 * margin) / n
    return [lo + margin + p * (i + 0.5) for i in range(n)]


def pairs(xs, d):
    return [x + s * d / 2 for x in xs for s in (-1, 1)]


def triples(xs, d):
    return [x + s * d for x in xs for s in (-1, 0, 1)]


def facade(b, x0, x1, y0, y1, f, rows=(), trim=None, glass=None, frame=None, lod=0):
    """Wall with rows of windows: (centres, sill height, width, height, options). Options: arch = True (round head) or rise, hood = width of the stones over it, sill = False, mull, depth, glass, frame, frame_w, reveal.
    From far away (lod 1) the windows are flat panes in front of a plain wall."""
    ops, late, tr = [], [], trim or f
    for xs, y, w, h, *o in rows:
        o = o[0] if o else {}
        rise = w / 2 - 0.004 if o.get('arch') is True else o.get('arch', 0.0)
        g = o.get('glass', glass)
        hood = o.get('hood', 0.22)
        for x in np.atleast_1d(xs):
            if x - w / 2 < x0 or x + w / 2 > x1:
                continue
            op = Opening(
                x - w / 2,
                y,
                w,
                h,
                arch=rise,
                depth=o.get('depth', 0.3),
                glass=g,
                frame=o.get('frame', frame),
                frame_w=o.get('frame_w', 0.06),
                mull=o.get('mull', (1, 1)),
                mull_w=o.get('mull_w', 0.05),
                reveal=o.get('reveal', tr),
                seg=o.get('seg', 8 if w > 1.5 else 6),
            )
            if lod:
                op.seg = 4
                q = op.outline()
                b.poly([(u, v, 0.03) for u, v in q], g or tr, up=(0, 0, 1))
                continue
            ops.append(op)
            late.append((x, y, w, h, rise, hood, o))
    wall(b, x0, x1, y0, y1, f, ops)
    for x, y, w, h, rise, hood, o in late:
        if o.get('sill', True):
            b.box((x - w / 2 - 0.12, y - 0.16, 0), (x + w / 2 + 0.12, y, 0.1), tr, faces='xXyYZ')
        if hood and rise:
            r = (w * w / 4 + rise * rise) / (2 * rise)
            a = deg(math.asin(min(1, w / 2 / r)))
            arch(b, x, y + h - r, r, r + hood, 0.06, o.get('hoodf', tr), max(6, int(w * 5)), a0=90 - a, a1=90 + a)
        elif hood:
            b.box((x - w / 2 - 0.14, y + h, 0), (x + w / 2 + 0.14, y + h + hood, 0.05), tr, faces='xXyYZ')


def arch(b, cx, y, r0, r1, d, f, seg=16, z=0.0, a0=0.0, a1=180.0, rise=1.0, soffit=False):
    """Band of an arch between two radii, standing d in front of the wall. rise stretches it upwards."""
    a = np.radians(np.linspace(a1, a0, seg + 1))
    c, s = np.cos(a), np.sin(a) * rise
    P = lambda r, k: np.c_[cx + r * c, y + r * s, np.full(len(a), z + k)]
    L = a[::-1] * (r0 + r1) / 2
    uv = lambda v: np.stack([np.c_[L, np.full(len(a), q)] for q in v])
    b.patch(np.stack([P(r0, d), P(r1, d)]), f, crease=30, uv=uv((0, r1 - r0)))
    b.patch(np.stack([P(r1, d), P(r1, 0)]), f, crease=30, uv=uv((0, d)))
    if soffit:
        b.patch(np.stack([P(r0, 0), P(r0, d)]), f, crease=30, uv=uv((0, d)))


def disc(b, cx, y, r, f, z=0.0, seg=16, a0=0.0, a1=360.0):
    a = np.radians(np.linspace(a0, a1, seg + 1))
    q = np.r_[[(cx, y)], np.c_[cx + r * np.cos(a), y + r * np.sin(a)]]
    i = np.arange(1, seg + 1)
    b.emit(np.c_[q, np.full(len(q), z)], np.tile((0, 0, 1), (len(q), 1)), q, np.c_[0 * i, i, i + 1], f)


def dentils(b, x0, x1, y, h, d, w, pitch, f, z=0.0):
    n = max(1, int((x1 - x0) / pitch))
    m = b.capture(lambda: b.box((-w / 2, 0, 0), (w / 2, h, d), f, faces='xXyZ'))
    for i in range(n):
        b.paste(m, x0 + (x1 - x0) * (i + 0.5) / n, y, z)


def band(b, x0, x1, y0, y1, d, f, z=0.0, ends=True):
    b.box((x0, y0, z), (x1, y1, z + d), f, faces='yYZ' + ('xX' if ends else ''))


def steps(b, x0, x1, z0, n, y0, y1, tread, f, side=True):
    """Flight of steps down from y1 at z0 to y0, open to the front and (side) to both sides."""
    for i in range(n):
        k = i * tread if side else 0.0
        b.box((x0 - k, y0 - 0.3, z0 - 0.5), (x1 + k, y1 - (y1 - y0) * i / n, z0 + (i + 1) * tread), f, faces='xXYZ')


def merlons(b, path, y, f, w=0.9, gap=0.7, h=0.8, t=0.4, closed=True, cap=None):
    """Battlements along a footprint line."""
    P = ring(path) if closed else A3(path)
    n = len(P) if closed else len(P) - 1
    for i in range(n):
        p, q = P[i], P[(i + 1) % len(P)]
        L = np.hypot(*(q - p))
        d = (q - p) / max(L, 1e-6)
        yaw = deg(math.atan2(-d[1], d[0]))
        k = max(1, round((L + gap) / (w + gap)))
        ww = L / k - gap

        def one():
            b.box((-ww / 2, 0, -t), (ww / 2, h, 0), f, faces='xXYzZ')
            if cap:
                b.box((-ww / 2 - 0.06, h, -t - 0.06), (ww / 2 + 0.06, h + 0.12, 0.06), cap)

        m = b.capture(one)
        for j in range(k):
            c = p + d * L * (j + 0.5) / k
            b.paste(m, c[0], y, c[1], yaw=yaw)


# ---- roofs
def hip(b, x0, z0, x1, z1, y0, y1, f, ridge=None, over=0.4, eave=None, finial=None):
    """Hipped roof over a rectangle, a pyramid over a square. ridge = (x0, z0, x1, z1), default as for equal slopes. over = overhang of the eaves, eave = finish of a small cornice under them."""
    X0, Z0, X1, Z1 = x0 - over, z0 - over, x1 + over, z1 + over
    if ridge is None:
        k = min(X1 - X0, Z1 - Z0) / 2
        ridge = (X0 + k, Z0 + k, X1 - k, Z1 - k)
    a, c = (ridge[0], y1, ridge[1]), (ridge[2], y1, ridge[3])
    A, B, C, D = (X0, y0, Z1), (X1, y0, Z1), (X1, y0, Z0), (X0, y0, Z0)
    along_x = abs(ridge[2] - ridge[0]) >= abs(ridge[3] - ridge[1])
    for q in (
        ([A, B, c, a], [C, D, a, c], [B, C, c], [D, A, a])
        if along_x
        else ([A, B, c], [C, D, a], [B, C, a, c], [D, A, c, a])
    ):
        b.poly([p for i, p in enumerate(q) if np.linalg.norm(A3(p) - A3(q[i - 1])) > 0.01], f, up=(0, 1, 0))
    if eave:
        b.sweep([A, B, C, D], [(-0.1, -0.35), (0.02, -0.3), (0.06, 0.02), (-0.1, 0.02)], eave, closed=True)
        b.cap(Polygon(rect(X0, Z0, X1, Z1), [rect(x0, z0, x1, z1)]), y0 - 0.33, eave, down=True)
    if finial:
        for p in {a, c}:
            b.lathe(
                [
                    (0.09, p[1] - 0.2),
                    (0.06, p[1] + 0.5),
                    (0.16, p[1] + 0.7),
                    (0.16, p[1] + 0.85),
                    (0.03, p[1] + 1.0),
                    (0, p[1] + 2.0),
                ],
                finial,
                8,
                cx=p[0],
                cz=p[2],
            )


def gable(b, x0, x1, z0, z1, y0, y1, roof, wall=None, over=0.4, along='x', ends=(1, 1), thick=0.22):
    """Pitched roof with its ridge along x or z; wall = finish of the triangular end walls, ends = which ends are free."""
    if along == 'z':
        with b.at(yaw=90):
            gable(b, -z1, -z0, x0, x1, y0, y1, roof, wall, over, 'x', ends, thick)
        return
    zm = (z0 + z1) / 2
    s = (y1 - y0) / (zm - z0)
    a, c = x0 - over * ends[0], x1 + over * ends[1]
    y = y0 - over * s
    for e, sg in ((z1 + over, 1), (z0 - over, -1)):
        b.poly([(a, y, e), (c, y, e), (c, y1, zm), (a, y1, zm)], roof, up=(0, 1, 0))
        b.poly([(a, y - thick, e), (c, y - thick, e), (c, y, e), (a, y, e)], roof, up=(0, 0, sg))
    for x, sg, on in ((x0, -1, ends[0]), (x1, 1, ends[1])):
        if not on:
            continue
        if wall:
            b.poly([(x, y0, z0), (x, y0, z1), (x, y1, zm)], wall, up=(sg, 0, 0))
        q = x + sg * over
        b.poly(
            [
                (q, y, z0 - over),
                (q, y1, zm),
                (q, y, z1 + over),
                (q, y - thick, z1 + over),
                (q, y1 - thick, zm),
                (q, y - thick, z0 - over),
            ],
            roof,
            up=(sg, 0, 0),
        )


# ---- posts
def pole(b, x, z, y0, y1, f, r=0.09, lod=0, ball=True):
    b.lathe(
        [
            (r, y0),
            (r * 0.55, y1),
            *([(r * 1.3, y1 + 0.05), (r * 1.3, y1 + 0.2), (0, y1 + 0.28)] if ball else [(0, y1)]),
        ],
        f,
        8 if lod == 0 else 4,
        cx=x,
        cz=z,
    )


def column(b, x, z, y0, y1, r, f, seg=20, cap=None, shaft=None, base=True):
    """Round column with entasis, moulded base, capital and square abacus. shaft = other finish for the shaft (flutes)."""
    h = y1 - y0
    k = 0.36 if base else 0.0
    c = cap or f
    if base:
        b.lathe(
            [(r * 1.25, y0), (r * 1.25, y0 + 0.12), (r * 1.12, y0 + 0.2), (r * 1.16, y0 + 0.28), (r, y0 + 0.36)],
            f,
            seg,
            cx=x,
            cz=z,
        )
    b.lathe([(r, y0 + k), (r * 0.985, y0 + h * 0.4), (r * 0.86, y1 - r)], shaft or f, seg, cx=x, cz=z, crease=60)
    b.lathe(
        [(r * 0.86, y1 - r), (r * 0.92, y1 - r * 0.9), (r * 0.9, y1 - r * 0.75), (r * 1.2, y1 - r * 0.3)],
        c,
        seg,
        cx=x,
        cz=z,
    )
    b.box((x - r * 1.25, y1 - r * 0.3, z - r * 1.25), (x + r * 1.25, y1, z + r * 1.25), c)
