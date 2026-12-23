"""Decals for marks.py: a growing list of flat convex pieces with their own uv frame, the symbols cut from paint, and the step that lays them onto the finished triangles."""

import numpy as np, shapely
from shapely.geometry import LineString, Point, Polygon, box
from config import *
from packing import weld, world


class Decals:
    """Pieces: corners [n,4,2] (triangles repeat a corner), uv = affine map of (x, z), material, tint."""

    def __init__(s):
        s.q, s.f, s.m, s.t = [], [], [], []

    def add(s, q, frame, mat, tint):
        n = len(q)
        s.q.append(np.asarray(q, float))
        s.f.append(np.broadcast_to(frame, (n, 6)).astype(float))
        s.m.append(np.full(n, MATS[mat]))
        s.t.append(np.broadcast_to(np.asarray(tint, np.uint32), n))

    def ribbon(s, a, b, m0, m1, hw, u0, mat, tint, vs=1.0):
        """Quads between points a -> b (both [n,2]), widened by hw along the unit vectors m0 at a and m1 at b (to the right). uv: u0 + metres along, metres across * vs."""
        d = b - a
        L = np.maximum(np.hypot(*d.T), 1e-9)[:, None]
        t = d / L
        r = np.c_[-t[:, 1], t[:, 0]]
        r = r * np.sign((r * m0).sum(1) + 1e-12)[:, None]
        hw = np.reshape(hw, (-1, 1)) if np.ndim(hw) else hw
        s.add(np.stack([a - m0 * hw, b - m1 * hw, b + m1 * hw, a + m0 * hw], 1), frame(a, t, r, u0, vs), mat, tint)

    def path(s, p, hw, mat, tint, u0=0.0, vs=1.0):
        """A ribbon along a polyline with mitred joints."""
        d = np.diff(p, axis=0)
        L = np.hypot(*d.T)
        k = np.r_[True, L > 1e-4]
        p = p[k]
        if len(p) < 2:
            return
        d = np.diff(p, axis=0)
        L = np.hypot(*d.T)
        t = d / L[:, None]
        n = np.c_[-t[:, 1], t[:, 0]]
        m = np.r_[n[:1], n[1:] + n[:-1], n[-1:]]
        m /= np.hypot(*m.T)[:, None]
        c = np.r_[1.0, (m[1:-1] * n[1:]).sum(1), 1.0]
        m /= np.maximum(c, 0.5)[:, None]
        s.ribbon(p[:-1], p[1:], m[:-1], m[1:], hw, u0 + np.r_[0, np.cumsum(L)[:-1]], mat, tint, vs)

    def square(s, c, t, r, mat, tint):
        """One tile of size 2r x 2r (or 2r[0] along t, 2r[1] across) around c with uv -1..1: covers and grates."""
        a, b = (r, r) if np.isscalar(r) else r
        n = np.array([-t[1], t[0]])
        s.add(
            [[c - t * a - n * b, c + t * a - n * b, c + t * a + n * b, c - t * a + n * b]],
            [-(c @ t) / a, t[0] / a, t[1] / a, -(c @ n) / b, n[0] / b, n[1] / b],
            mat,
            tint,
        )

    def patch(s, c, t, a, b, mat, tint):
        n = np.array([-t[1], t[0]])
        s.add(
            [[c - t * a - n * b, c + t * a - n * b, c + t * a + n * b, c - t * a + n * b]],
            frame(c[None], t[None], n[None], 0.0, 1.0),
            mat,
            tint,
        )

    def symbol(s, name, c, t, mat, tint, flip=False):
        """A painted symbol whose foot is at c, read by somebody travelling along t."""
        T = SYMBOLS[name]
        n = np.array([-t[1], t[0]])
        q = c + T[..., 1:] * t + T[..., :1] * (-n if flip else n)
        s.add(q[:, [0, 1, 2, 2]], frame(c[None], t[None], n[None], 0.0, 1.0), mat, tint)

    def close(s):
        s.q, s.f, s.m, s.t = (np.concatenate(x) for x in (s.q, s.f, s.m, s.t))
        s.poly = shapely.polygons(np.concatenate([s.q, s.q[:, :1]], 1))
        s.tree = shapely.STRtree(s.poly)
        return s


def frame(o, t, r, u0, vs):
    return np.c_[u0 - (o * t).sum(1), t, -(o * r).sum(1) * vs, r * vs]


# ------------------------------------------------------------------------------------------------ symbols, drawn as
# (right, ahead) in metres after the City's drawings T-310 and T-315
def _cut(g):
    return shapely.get_coordinates(
        shapely.get_parts(shapely.constrained_delaunay_triangles(shapely.simplify(g, 0.01)))
    ).reshape(-1, 4, 2)[:, :3]


def _word(text):
    """Letters 1.80 tall and 0.45 wide; strokes are twice as thick along the road as across it."""
    line = lambda *p: LineString(p).buffer(0.055, cap_style='flat', join_style='mitre')
    o = box(0.13, 0.13, 0.32, 0.77).buffer(0.13, quad_segs=3)
    w, h = 0.45, 0.9
    G = {
        'O': o - o.buffer(-0.11),
        'N': line((0.055, 0), (0.055, h))
        | line((w - 0.055, 0), (w - 0.055, h))
        | line((0.055, h - 0.03), (w - 0.055, 0.03)),
        'L': line((0.055, h), (0.055, 0.055), (w, 0.055)),
        'Y': line((w / 2, 0), (w / 2, 0.42)) | line((0.05, h), (w / 2, 0.4), (w - 0.05, h)),
    }
    return shapely.union_all(
        [
            shapely.affinity.scale(
                shapely.affinity.translate(G[ch], i * 0.6 - (len(text) * 0.6 - 0.15) / 2), 1, 2, origin=(0, 0)
            )
            for i, ch in enumerate(text)
        ]
    )


def _symbols():
    P, tr, mirror = Polygon, shapely.affinity.translate, lambda g: shapely.affinity.scale(g, -1, 1, origin=(0, 0))
    line = lambda *p, w=0.07: LineString(p).buffer(w / 2, cap_style='square', join_style='mitre')
    oval = lambda x, y, a, b: tr(shapely.affinity.scale(Point(0, 0).buffer(1, quad_segs=3), a, b), x, y)
    ahead = P([(0.13, 0), (0.13, 1.35), (0.36, 1.05), (0, 3.45), (-0.36, 1.04), (-0.13, 1.35), (-0.13, 0)])
    right = P(
        [
            (0.13, 0),
            (0.13, 1.11),
            (0.14, 1.23),
            (0.19, 1.32),
            (0.3, 1.42),
            (0.41, 1.48),
            (0.53, 1.51),
            (0.68, 1.5),
            (0.6, 0.8),
            (1.19, 1.94),
            (0.54, 2.99),
            (0.67, 2.2),
            (0.54, 2.21),
            (0.44, 2.21),
            (0.32, 2.19),
            (0.18, 2.14),
            (0.07, 2.07),
            (-0.03, 1.97),
            (-0.09, 1.86),
            (-0.13, 1.64),
            (-0.13, 0),
        ]
    )
    both = P(
        [
            (0.13, 0),
            (0.13, 0.45),
            (0.15, 0.55),
            (0.21, 0.65),
            (0.3, 0.72),
            (0.43, 0.79),
            (0.56, 0.82),
            (0.68, 0.82),
            (0.63, 0.15),
            (1.21, 1.26),
            (0.53, 2.31),
            (0.68, 1.52),
            (0.56, 1.53),
            (0.47, 1.53),
            (0.35, 1.51),
            (0.26, 1.48),
            (0.13, 1.4),
            (0.13, 2.69),
            (0.39, 2.43),
            (0.01, 4.86),
            (-0.35, 2.43),
            (-0.13, 2.69),
            (-0.13, 0),
        ]
    )
    wheel = lambda x: oval(x, 0.7, 0.195, 0.69) - oval(x, 0.7, 0.13, 0.6)
    bike = tr(
        shapely.union_all(
            [
                wheel(0.2),
                wheel(0.8),
                line((0.31, 1.87), (0.31, 1.69), (0.18, 0.7)),
                line((0.3, 1.52), (0.54, 0.75)),
                line((0.62, 1.59), (0.785, 0.75)),
                box(0.31, 1.56, 0.62, 1.70),
                P([(0.53, 1.76), (0.69, 1.76), (0.61, 1.92)]),
            ]
        ),
        -0.5,
        0,
    )
    chevron = lambda y: P([(-0.5, y), (0, y + 0.6), (0.5, y), (0.5, y + 0.16), (0, y + 0.76), (-0.5, y + 0.16)])
    diamond = lambda w, l, t: (
        P([(0, 0), (w, l), (0, 2 * l), (-w, l)])
        - tr(P([(0, 0), (w - t, l - t * l / w), (0, 2 * (l - t * l / w)), (t - w, l - t * l / w)]), 0, t * l / w)
    )
    cross = LineString([(-1.2, 0), (1.2, 6.0)]).buffer(0.05, cap_style='flat') | LineString(
        [(1.2, 0), (-1.2, 6.0)]
    ).buffer(0.05, cap_style='flat')
    small = P([(0.055, 0), (0.055, 0.92), (0.25, 0.92), (0, 1.5), (-0.25, 0.92), (-0.055, 0.92), (-0.055, 0)])
    G = {
        'through': ahead,
        'right': right,
        'left': mirror(right),
        'through_right': both,
        'through_left': mirror(both),
        'left_right': right | mirror(right),
        'only': _word('ONLY'),
        'bike': bike,
        'bike_arrow': bike | tr(small, 0, 3.5),
        'sharrow': bike | tr(chevron(0), 0, 2.25) | tr(chevron(0), 0, 2.57),
        'diamond': diamond(0.26, 1.0, 0.07),
        'reserved': diamond(0.5, 2.0, 0.13),
        'x': cross,
        'tooth': P([(-0.15, 0), (0.15, 0), (0, 0.45)]),
    }
    return {k: _cut(g) for k, g in G.items()}


SYMBOLS = _symbols()
TURNS = {
    frozenset(['left']): 'left',
    frozenset(['right']): 'right',
    frozenset(['through']): 'through',
    frozenset(['left', 'through']): 'through_left',
    frozenset(['right', 'through']): 'through_right',
    frozenset(['left', 'right']): 'left_right',
    frozenset(['left', 'right', 'through']): 'through',
}


def turn_symbol(t):
    return TURNS.get(
        frozenset(
            x.replace('slight_', '').replace('sharp_', '')
            for x in t.split(';')
            if x and 'merge' not in x and x not in ('none', 'reverse')
        )
    )


# ------------------------------------------------------------------------------------------------ laying them down
FLAT_ENOUGH = 0.003  # a piece whose middle stays this close to the ground is not cut


def drape(D, pick, tri, nrm):
    """Pieces `pick` laid onto the triangles tri [k,3,3] (y up) with corner normals nrm [k,3,3] -> world vertices, indices. What crosses a fold, a curb or the edge of the mesh is cut along the triangles."""
    flat = shapely.polygons(tri[:, :, [0, 2]])
    T = shapely.STRtree(flat)
    V, I, base = [], [], 0
    a, b, c = tri[:, 0], tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]
    den = b[:, 0] * c[:, 2] - b[:, 2] * c[:, 0]

    def bary(p, j):
        q = p - a[j][:, [0, 2]]
        return (q[:, 0] * c[j, 2] - q[:, 1] * c[j, 0]) / den[j], (b[j, 0] * q[:, 1] - b[j, 2] * q[:, 0]) / den[j]

    def emit(p, j, i, tris):
        nonlocal base
        s, t = bary(p, j)
        y = a[j, 1] + s * b[j, 1] + t * c[j, 1]
        n = nrm[j, 0] * (1 - s - t)[:, None] + nrm[j, 1] * s[:, None] + nrm[j, 2] * t[:, None]
        f = D.f[i]
        uv = np.c_[f[:, 0] + f[:, 1] * p[:, 0] + f[:, 2] * p[:, 1], f[:, 3] + f[:, 4] * p[:, 0] + f[:, 5] * p[:, 1]]
        V.append(
            world(
                np.round(np.c_[p[:, 0], y, p[:, 1]], 4),
                np.round(n / np.linalg.norm(n, axis=1)[:, None], 3),
                np.round(uv, 3),
                D.m[i].astype(np.uint32),
                D.t[i],
            )
        )
        I.append(tris + base)
        base += len(p)

    W = np.array(
        [
            [1, 0, 0, 0],
            [0, 1, 0, 0],
            [0, 0, 1, 0],
            [0, 0, 0, 1],
            [0.5, 0.5, 0, 0],
            [0, 0.5, 0.5, 0],
            [0, 0, 0.5, 0.5],
            [0.5, 0, 0, 0.5],
            [0.5, 0, 0.5, 0],
        ]
    )
    q = D.q[pick]
    cut_q, cut_i = [], []
    while len(q):  # flat enough: done. Else halve it, down to 60 cm, then cut
        p = np.einsum('kc,ncd->nkd', W, q).reshape(-1, 2)
        hit, j = T.query(shapely.points(p), predicate='intersects')
        own = np.full(len(p), -1)
        own[hit] = j
        s, t = bary(p, np.maximum(own, 0))
        y = np.where(own < 0, np.nan, a[own, 1] + s * b[own, 1] + t * c[own, 1]).reshape(-1, 9)
        with np.errstate(invalid='ignore'):
            ok = np.abs(y - y[:, :4] @ W.T).max(1) < FLAT_ENOUGH
        if ok.any():
            e = np.arange(ok.sum())[:, None] * 4
            p = q[ok].reshape(-1, 2)
            emit(
                p,
                own.reshape(-1, 9)[ok, :4].ravel(),
                np.repeat(pick[ok], 4),
                turn_up(p, np.concatenate([e + [0, 1, 2], e + [0, 2, 3]])),
            )
        q, pick = q[~ok], pick[~ok]
        la, lb = np.hypot(*(q[:, 1] - q[:, 0]).T), np.hypot(*(q[:, 2] - q[:, 1]).T)
        fine = (np.maximum(la, lb) < 1.2) | (np.hypot(*(q[:, 2] - q[:, 3]).T) < 1e-6)
        cut_q.append(q[fine])
        cut_i.append(pick[fine])
        q, pick, la, lb = q[~fine], pick[~fine], la[~fine], lb[~fine]
        q = np.where((lb > la)[:, None, None], np.roll(q, -1, 1), q)
        m, n = (q[:, 0] + q[:, 1]) / 2, (q[:, 2] + q[:, 3]) / 2
        q = np.concatenate([np.stack([q[:, 0], m, n, q[:, 3]], 1), np.stack([m, q[:, 1], q[:, 2], n], 1)])
        pick = np.r_[pick, pick]
    q, rest = np.concatenate(cut_q), np.concatenate(cut_i)
    if len(rest):
        poly = shapely.polygons(np.concatenate([q, q[:, :1]], 1))
        odd = ~shapely.is_valid(poly)
        poly[odd] = shapely.convex_hull(poly[odd])
        i, j = T.query(poly, predicate='intersects')
        g = shapely.intersection(poly[i], flat[j])
        ok = (shapely.get_type_id(g) == 3) & (shapely.area(g) > 2e-5)
        g, i, j = g[ok], rest[i[ok]], j[ok]
        p, o = shapely.get_coordinates(g, return_index=True)
        last = np.r_[o[1:] != o[:-1], True]
        p, o = p[~last], o[~last]
        cnt = np.bincount(o, minlength=len(g))
        at = np.r_[0, np.cumsum(cnt)[:-1]]
        m = np.maximum(cnt - 2, 0)
        w = np.repeat(np.arange(len(g)), m)
        e = np.arange(m.sum()) - np.repeat(np.r_[0, np.cumsum(m)[:-1]], m)
        if len(p):
            emit(p, j[o], i[o], turn_up(p, np.c_[at[w], at[w] + e + 1, at[w] + e + 2]))
    if not V:
        return np.zeros((0, 8), np.uint32), np.zeros((0, 3), np.int64)
    return stack(*weld(np.concatenate(V), np.concatenate(I)))


LAYER = {
    MATS[k]: v
    for k, v in (
        ('asphalt_patch', 0),
        ('asphalt_new', 0),
        ('concrete', 1),
        ('wood', 1),
        ('metal_dark', 3),
        ('rubber', 3),
        ('rail_steel', 4),
        ('steel', 5),
        ('rust', 5),
    )
}


def stack(v, t):
    """Triangles from bottom to top, because decals are blended in the order they are drawn: patches, coloured surfaces and sleepers, lines, joints, rails, iron covers."""
    m, k = v[t[:, 0], 6], v[t[:, 0], 7]
    white = np.minimum(np.minimum(k & 255, k >> 8 & 255), k >> 16 & 255) > 200
    r = np.where(white, 2, 1)
    for a, b in LAYER.items():
        r[m == a] = b
    return v, t[np.lexsort((t.min(1), r))]


def turn_up(p, t):
    """Counter-clockwise seen from above (x east, z south), slivers dropped."""
    a = (p[t[:, 1], 0] - p[t[:, 0], 0]) * (p[t[:, 2], 1] - p[t[:, 0], 1]) - (p[t[:, 1], 1] - p[t[:, 0], 1]) * (
        p[t[:, 2], 0] - p[t[:, 0], 0]
    )
    t = np.where((a > 0)[:, None], t[:, [0, 2, 1]], t)
    return t[np.abs(a) > 1e-6]
