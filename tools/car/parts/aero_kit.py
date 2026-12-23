"""Modelling kit of the aero and trim parts: plates, lofts, tubes and turned pieces from measured curves. Numpy in, Mesh out, car space, metres.
A Geo is one piece with shared vertices. finish() gives it normals: smooth over edges flatter than its crease angle and weighted by area, so that large faces stay flat and their rounded edges catch the light."""

import os, sys
import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from common import *

# uv islands are moved by whole multiples of this (a common multiple of the 2, 8, 12, 16 mm patterns) so that they stay
# near 0, where half floats are fine enough
GRAIN = 0.096


# ---------------------------------------------------------------- small maths
def unit(v):
    v = np.asarray(v, float)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def mix(a, b, t):
    return np.asarray(a, float) + (np.asarray(b, float) - np.asarray(a, float)) * t


def ease(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def length(p):
    return np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]


def at(p, t):
    """points of a polyline at fractions t of its length"""
    p = np.asarray(p, float)
    s = length(p)
    return np.stack([np.interp(np.asarray(t) * s[-1], s, p[:, k]) for k in range(p.shape[1])], -1)


def cut(p, a, b, n=None, axis=None):
    """piece of a polyline between fractions a and b of its length, or between two values of one coordinate"""
    p = np.asarray(p, float)
    s = length(p) / length(p)[-1]
    if axis is not None:
        x = p[:, axis]
        o = np.argsort(x)
        a, b = np.interp([a, b], x[o], s[o])
    if n:
        return at(p, np.linspace(a, b, n))
    lo, hi = min(a, b), max(a, b)
    q = np.concatenate([at(p, [lo]), p[(s > lo + 1e-6) & (s < hi - 1e-6)], at(p, [hi])])
    return q if a < b else q[::-1]


def curve(p, n, closed=False, ends='natural'):
    """smooth curve through the points p, n points even in length"""
    from scipy.interpolate import CubicSpline

    p = np.asarray(p, float)
    q = np.concatenate([p, p[:1]]) if closed else p
    t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1) ** 0.5)]
    c = CubicSpline(t, q, bc_type='periodic' if closed else ends)
    return resample(c(np.linspace(0, t[-1], max(200, 12 * len(p))))[: -1 if closed else None], n, closed=closed)


def fillet(p, r, seg=5, closed=True):
    """polygon with rounded corners; r: one radius or one per corner (0 keeps the corner). Works in 2D and 3D"""
    p = np.asarray(p, float)
    n = len(p)
    r = np.broadcast_to(np.asarray(r, float), n)
    out = []
    for i in range(n):
        if not closed and i in (0, n - 1) or r[i] <= 0:
            out.append(p[i][None])
            continue
        a, b, c = p[i - 1], p[i], p[(i + 1) % n]
        u, v = unit(a - b), unit(c - b)
        w = np.arccos(np.clip(u @ v, -1, 1))
        d = r[i] / max(np.tan(w / 2), 1e-6)
        d = min(d, 0.499 * np.linalg.norm(a - b), 0.499 * np.linalg.norm(c - b))
        q = d * np.tan(w / 2)
        if w > np.pi - 0.02:
            out.append(b[None])
            continue
        m = b + unit(u + v) * q / np.sin(w / 2)
        e = unit(b - m)
        t = unit(v - u)
        h = (np.pi - w) / 2
        k = max(1, int(np.ceil(seg * (np.pi - w) / (np.pi / 2))))
        g = np.linspace(-h, h, k + 1)[:, None]
        out.append(m + q * (np.cos(g) * e + np.sin(g) * t))
    return np.concatenate(out)


def oval(c, a, b, n=24, turn=0.0, power=2.0):
    """closed ellipse (power 2) or rounded rectangle (power 4 and more), 2D, counter-clockwise"""
    w = np.linspace(0, 2 * np.pi, n, endpoint=False)
    x, y = (
        np.sign(np.cos(w)) * np.abs(np.cos(w)) ** (2 / power) * a,
        np.sign(np.sin(w)) * np.abs(np.sin(w)) ** (2 / power) * b,
    )
    g = np.radians(turn)
    return np.stack([c[0] + x * np.cos(g) - y * np.sin(g), c[1] + x * np.sin(g) + y * np.cos(g)], 1)


def area2(p):
    x, y = p[:, 0], p[:, 1]
    return 0.5 * float((x * np.roll(y, -1) - np.roll(x, -1) * y).sum())


def turn2(Q, T):
    a, b = Q[T[:, 1]] - Q[T[:, 0]], Q[T[:, 2]] - Q[T[:, 0]]
    return a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]


def ccw(p):
    return p if area2(p) > 0 else p[::-1]


def inset(p, d):
    """closed 2D ring moved inwards by d (scalar or per point; inwards = to the left when it runs counter-clockwise)"""
    e = unit(np.roll(p, -1, 0) - p)
    m = np.stack([-e[:, 1], e[:, 0]], 1)
    a, b = np.roll(m, 1, 0), m
    h = unit(a + b)
    c = np.maximum((h * b).sum(1), 0.45)
    return p + h * (np.broadcast_to(d, len(p)) / c)[:, None]


# ---------------------------------------------------------------- pieces
class Geo:
    def __init__(g, v, f, uv=None, slot='plastic_black', crease=40):
        g.v = np.asarray(v, float).reshape(-1, 3)
        g.f = np.asarray(f, np.int64).reshape(-1, 3)
        g.uv = None if uv is None else np.asarray(uv, float).reshape(-1, 2)
        g.slot, g.crease = slot, crease

    def copy(g, v=None, flip=False, slot=None):
        return Geo(g.v if v is None else v, g.f[:, ::-1] if flip else g.f, g.uv, slot or g.slot, g.crease)

    def mirrored(g):
        return g.copy(g.v * [-1, 1, 1], True)

    def moved(g, d):
        return g.copy(g.v + np.asarray(d, float))

    def turned(g, p, axis, a):
        R = rodrigues(unit(axis) * a)
        return g.copy((g.v - p) @ R.T + p)

    def flipped(g):
        return g.copy(flip=True)


def grid(X, slot='plastic_black', uv=None, wrap=(False, False), flip=False, crease=40):
    """surface through rows of points [n, m, 3]; wrap closes a direction. Quads are cut along their shorter diagonal. Seen from outside, rows and columns turn counter-clockwise (row direction x column direction = outwards)"""
    X = np.asarray(X, float)
    n, m = X.shape[:2]
    i = np.arange(n * m).reshape(n, m)
    if wrap[0]:
        i = np.concatenate([i, i[:1]])
    if wrap[1]:
        i = np.concatenate([i, i[:, :1]], 1)
    a, b, c, d = i[:-1, :-1].ravel(), i[1:, :-1].ravel(), i[1:, 1:].ravel(), i[:-1, 1:].ravel()
    P = X.reshape(-1, 3)
    s = np.linalg.norm(P[a] - P[c], axis=1) <= np.linalg.norm(P[b] - P[d], axis=1)
    f = np.concatenate(
        [
            np.where(s[:, None], np.stack([a, b, c], 1), np.stack([a, b, d], 1)),
            np.where(s[:, None], np.stack([a, c, d], 1), np.stack([b, c, d], 1)),
        ]
    )
    return Geo(P, f[:, ::-1] if flip else f, uv, slot, crease)


def fill2(rings, step=None):
    """triangles of a 2D region: rings = [outline counter-clockwise, holes ...]. Inner points on a lattice of width step let the face follow a curved surface. -> (points: rings first, triangles)"""
    import shapely
    from scipy.spatial import Delaunay

    P = np.concatenate(rings)
    poly = shapely.Polygon(rings[0], rings[1:])
    o = np.cumsum([0] + [len(r) for r in rings])
    e = np.concatenate([np.stack([np.arange(a, b), np.r_[np.arange(a + 1, b), a]], 1) for a, b in zip(o[:-1], o[1:])])
    Q = P
    if step:
        lo, hi = P.min(0), P.max(0)
        y = np.arange(lo[1] + step * 0.4, hi[1], step * 0.866)
        g = (
            np.concatenate(
                [
                    np.stack(
                        [
                            np.arange(lo[0] + step * (0.3 + 0.5 * (k % 2)), hi[0], step),
                            np.full(len(np.arange(lo[0] + step * (0.3 + 0.5 * (k % 2)), hi[0], step)), v),
                        ],
                        1,
                    )
                    for k, v in enumerate(y)
                ]
            )
            if len(y)
            else np.zeros((0, 2))
        )
        inner = poly.buffer(-0.55 * step)
        g = g[shapely.contains_xy(inner, g[:, 0], g[:, 1])] if len(g) and not inner.is_empty else g[:0]
        Q = np.concatenate([P, g])
    s = np.ptp(Q, axis=0).max()
    T = Delaunay(Q / s, qhull_options='QJ Pp' if len(Q) < 5 else 'Qbb Qc Qz Pp').simplices
    c = Q[T].mean(1)
    a = turn2(Q, T)
    T = T[shapely.contains_xy(poly, c[:, 0], c[:, 1]) & (np.abs(a) > 1e-13)]
    k = lambda x: np.minimum(x[:, 0], x[:, 1]) * len(Q) + np.maximum(x[:, 0], x[:, 1])
    have = np.concatenate([k(T[:, [0, 1]]), k(T[:, [1, 2]]), k(T[:, [2, 0]])])
    if (
        not np.isin(k(e), have).all() or abs(np.abs(turn2(Q, T)).sum() / 2 - poly.area) > 1e-6 * s * s
    ):  # the outline is not respected: constrained triangulation, inner points dropped
        from scipy.spatial import cKDTree

        t = np.array([np.array(x.exterior.coords)[:3] for x in shapely.constrained_delaunay_triangles(poly).geoms])
        T = cKDTree(P).query(t.reshape(-1, 2))[1].reshape(-1, 3)
        Q = P
        T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])]
    a = turn2(Q, T)
    T = np.where(a[:, None] < 0, T[:, ::-1], T)
    return Q, T


def outward(g, d, centre=None):
    """turns an open surface so that its faces look along d on the whole, or towards a place"""
    n = np.cross(g.v[g.f[:, 1]] - g.v[g.f[:, 0]], g.v[g.f[:, 2]] - g.v[g.f[:, 0]])
    e = (
        np.broadcast_to(np.asarray(d, float), n.shape)
        if centre is None
        else np.asarray(centre, float) - g.v[g.f].mean(1)
    )
    return g if (n * e).sum() >= 0 else g.flipped()


class Flat:
    """plane with two axes: S(p, h) = o + p0 u + p1 v + h n"""

    def __init__(s, o, u, v):
        s.o, s.u = np.asarray(o, float), unit(u)
        s.n = unit(np.cross(s.u, v))
        s.v = np.cross(s.n, s.u)

    def __call__(s, p, h=0.0):
        p = np.atleast_2d(p)
        return s.o + p[:, :1] * s.u + p[:, 1:2] * s.v + np.broadcast_to(h, len(p))[:, None] * s.n

    def to(s, P):
        d = np.atleast_2d(P) - s.o
        return np.stack([d @ s.u, d @ s.v], 1)


class Sheet:
    """curved sheet: one coordinate as a smooth function of the two others, through (or near) given points. axes 'zy' -> p = (z, y), height along x. out: +1 or -1, the side of that axis the normal looks to.
    dish: optional function p -> extra height"""

    def __init__(s, P, axes='zy', smooth=1e-6, out=1, dish=None):
        from scipy.interpolate import RBFInterpolator

        s.i = ['xyz'.index(a) for a in axes]
        s.k = 3 - sum(s.i)
        P = np.asarray(P, float).reshape(-1, 3)
        q = P[:, s.i]
        _, u = np.unique(np.round(q, 4), axis=0, return_index=True)
        s.F = RBFInterpolator(q[u], P[u, s.k], kernel='thin_plate_spline', smoothing=smooth, degree=1)
        s.out, s.dish = out, dish

    def height(s, p):
        p = np.atleast_2d(np.asarray(p, float))
        return s.F(p) + (s.dish(p) if s.dish else 0)

    def __call__(s, p, h=0.0):
        p = np.atleast_2d(np.asarray(p, float))
        X = np.zeros((len(p), 3))
        X[:, s.i] = p
        X[:, s.k] = s.height(p)
        return X + np.broadcast_to(h, len(p))[:, None] * s.normal(p)

    def normal(s, p, e=0.002):
        p = np.atleast_2d(np.asarray(p, float))
        a, b = ((s.height(p + d) - s.height(p - d)) / (2 * e) for d in ([e, 0], [0, e]))
        n = np.zeros((len(p), 3))
        n[:, s.k] = 1
        n[:, s.i[0]], n[:, s.i[1]] = -a, -b
        return unit(n) * s.out

    def to(s, P):
        return np.atleast_2d(np.asarray(P, float))[:, s.i]


BEVEL = np.array(
    [(0, 0), (0.03, 0.11), (0.12, 0.22), (0.84, 0.90), (0.92, 0.97), (1, 1)]
)  # flat chamfer whose two edges are softened


def plate(
    outer,
    S,
    t,
    r=0.003,
    holes=(),
    step=None,
    seg=2,
    slot='plastic_black',
    crease=40,
    lift=0.0,
    back=True,
    rb=None,
    edge=None,
):
    """plate with rounded edges on a surface S: outline (and holes) in the coordinates of S, thickness t (number or function of p) centred on S + lift, edge radius r on the side S.n looks to and rb on the other
    (number, one value per point of the outline, or a function of the outline points), edge: BEVEL or None for a quarter circle. back=False leaves the rear face out"""
    rings = [np.asarray(outer, float)] + [np.asarray(h, float) for h in holes]
    T = t if callable(t) else (lambda p: np.full(len(p), float(t)))
    flip = S.out < 0 if isinstance(S, Sheet) else False
    rb = r if rb is None else rb

    def radius(r, R, k):
        x = r(R) if callable(r) else r if np.ndim(r) == 0 or k == 0 else np.min(r)
        return np.broadcast_to(np.asarray(x, float), len(R))

    rad = {s: [radius(x, R, k) for k, R in enumerate(rings)] for s, x in ((1, r), (-1, rb))}
    for k, R in enumerate(rings):
        if (area2(R) > 0) != (k == 0):
            rings[k] = R[::-1]
            rad = {s: [x[::-1] if i == k else x for i, x in enumerate(v)] for s, v in rad.items()}
    if isinstance(S, Sheet):
        u = np.zeros((3, 3))
        u[0, S.i[0]] = u[1, S.i[1]] = 1
        flip = flip != (np.linalg.det(np.stack([u[0], u[1], np.eye(3)[S.k]])) < 0)
    g = np.linspace(0, np.pi / 2, seg + 1)
    pr = np.stack([1 - np.cos(g), np.sin(g)], 1) if edge is None else edge
    V, F, U, o = [], [], [], 0
    caps = {}
    for sgn in (-1, 1):
        for a in range(len(pr) - 1, -1, -1) if sgn < 0 else range(len(pr)):
            q, z = [], []
            for R, x in zip(rings, rad[sgn]):
                h = T(R) / 2
                rr = np.minimum(x, h * 0.999)
                q.append(inset(R, rr * pr[a, 0]))
                z.append(sgn * (h - rr + rr * pr[a, 1]))
            if V and sgn > 0 and a == 0 and max(np.abs(x - y).max() for x, y in zip(z, last)) < 1e-5:
                continue  # full round edge: the two arcs share their middle ring
            V.append(S(np.concatenate(q), np.concatenate(z) + lift))
            U.append(np.concatenate(q))
            last = z
            m = len(V[-1])
            if len(V) > 1:
                b = 0
                for R in rings:
                    i = np.arange(len(R))
                    j = np.roll(i, -1)
                    A, B, C, D = o - m + b + i, o - m + b + j, o + b + j, o + b + i
                    F += [np.stack([A, B, C], 1), np.stack([A, C, D], 1)]
                    b += len(R)
            if a == len(pr) - 1:
                caps[sgn] = (q, z, o)
            o += m
    for sgn in (1, -1) if back else (1,):
        q, z, b = caps[sgn]
        Q, tri = fill2(q, step)
        n = sum(len(x) for x in q)
        k = np.r_[np.arange(n) + b, np.arange(len(Q) - n) + o]
        if len(Q) > n:
            h = T(Q[n:]) / 2
            V.append(S(Q[n:], sgn * h + lift))
            U.append(Q[n:])
            o += len(Q) - n
        F.append(k[tri] if sgn > 0 else k[tri][:, ::-1])
    F = np.concatenate(F)
    return Geo(np.concatenate(V), F[:, ::-1] if flip else F, np.concatenate(U), slot, crease)


def skin(outer, S, holes=(), step=None, slot='decal', lift=0.0, crease=40):
    """one-sided face on a surface (decals, glass, mesh panels); no thickness"""
    rings = [ccw(np.asarray(outer, float))] + [ccw(np.asarray(h, float))[::-1] for h in holes]
    Q, tri = fill2(rings, step)
    flip = False
    if isinstance(S, Sheet):
        u = np.zeros((3, 3))
        u[0, S.i[0]] = u[1, S.i[1]] = 1
        flip = (S.out < 0) != (np.linalg.det(np.stack([u[0], u[1], np.eye(3)[S.k]])) < 0)
    return Geo(S(Q, lift), tri[:, ::-1] if flip else tri, Q, slot, crease)


def frames(p, up=None, closed=False):
    """tangent, side and up vectors along a path; up: fixed direction to lean on, or None for a frame that turns as little as possible"""
    p = np.asarray(p, float)
    t = unit(np.roll(p, -1, 0) - np.roll(p, 1, 0)) if closed else unit(np.gradient(p, axis=0))
    if up is not None:
        s = unit(np.cross(t, np.broadcast_to(up, p.shape)))
        return t, s, np.cross(s, t)
    a = np.eye(3)[np.argmin(np.abs(t[0]))]
    s = [unit(np.cross(t[0], a))]
    for k in range(1, len(p)):
        x = np.cross(t[k - 1], t[k])
        l = np.linalg.norm(x)
        s.append(unit(s[-1] if l < 1e-9 else rodrigues(x / l * np.arctan2(l, t[k - 1] @ t[k])) @ s[-1]))
    s = np.array(s)
    s = unit(s - t * (s * t).sum(1, keepdims=True))
    return t, s, np.cross(s, t)


def sweep(path, sec, up=None, scale=1.0, caps=True, closed=False, slot='plastic_black', crease=40, turn=None):
    """section [m, 2] (side, up; counter-clockwise seen against the direction of travel) carried along a path; scale: number, [n] or [n, 2]"""
    path, sec = np.asarray(path, float), ccw(np.asarray(sec, float))
    n, m = len(path), len(sec)
    t, s, u = frames(path, up, closed)
    k = np.broadcast_to(np.asarray(scale, float).reshape(-1, 1) if np.ndim(scale) == 1 else scale, (n, 2))
    q = sec[None] * k[:, None]
    if turn is not None:
        c, d = np.cos(turn)[:, None], np.sin(turn)[:, None]
        q = np.stack([q[..., 0] * c - q[..., 1] * d, q[..., 0] * d + q[..., 1] * c], 2)
    X = path[:, None] + q[..., :1] * s[:, None] + q[..., 1:] * u[:, None]
    L = length(path)
    M = length(np.concatenate([sec, sec[:1]]))[:-1]
    uv = np.stack(np.broadcast_arrays(L[:, None], M[None]), 2).reshape(-1, 2)
    g = grid(X, slot, uv, (closed, True), False, crease)
    if caps and not closed:
        Q, tri = fill2([sec])
        f = [g.f]
        if len(Q) == m:
            f += [tri, tri[:, ::-1] + (n - 1) * m]
        g.f = np.concatenate(f)
    return g


def rod(a, b, r, n=10, slot='metal_dark', bevel=0.0008, r2=None):
    """straight round bar from a to b with slightly broken edges"""
    a, b = np.asarray(a, float), np.asarray(b, float)
    l = np.linalg.norm(b - a)
    r2 = r if r2 is None else r2
    e = min(bevel, r * 0.4, l * 0.3)
    return turned([(0, 0), (r - e, 0), (r, e), (r2, l - e), (r2 - e, l), (0, l)], a, b - a, n, slot)


def turned(prof, o, axis, n=24, slot='metal_dark', crease=40, wrap=False):
    """body of revolution: profile [(radius, height)] from the bottom centre over the outside to the top centre"""
    prof = np.asarray(prof, float)
    ax = unit(axis)
    s = unit(np.cross(ax, np.eye(3)[np.argmin(np.abs(ax))]))
    u = np.cross(ax, s)
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    X = (
        np.asarray(o, float)
        + prof[:, None, 1:] * ax
        + prof[:, None, :1] * (np.cos(a)[None, :, None] * s + np.sin(a)[None, :, None] * u)
    )
    L = length(prof)
    uv = np.stack(np.broadcast_arrays(a[None] * max(prof[:, 0].max(), 1e-3), L[:, None]), 2).reshape(-1, 2)
    g = grid(X, slot, uv, (wrap, True), True, crease)
    w = weld(g.v)
    g.f = g.f[(w[g.f[:, 0]] != w[g.f[:, 1]]) & (w[g.f[:, 1]] != w[g.f[:, 2]]) & (w[g.f[:, 0]] != w[g.f[:, 2]])]
    return g


def bolt(p, n, r=0.005, h=0.003, slot='metal_dark', seg=14, socket=0.45):
    """round-headed screw with a socket, seat at p, looking along n"""
    s = r * socket
    return turned(
        [
            (r * 1.02, -0.001),
            (r, h * 0.55),
            (r * 0.88, h * 0.88),
            (r * 0.70, h),
            (s, h),
            (s * 0.92, h * 0.25),
            (0, h * 0.22),
        ],
        p,
        n,
        seg,
        slot,
        35,
    )


# ---------------------------------------------------------------- normals, output
def weld(v, e=1e-5):
    """index of the shared place of every vertex"""
    q = np.round(np.asarray(v, float) / e).astype(np.int64) + (1 << 20)
    return np.unique(q[:, 0] << 42 | q[:, 1] << 21 | q[:, 2], return_inverse=True)[1].reshape(-1)


def shaded(g):
    """Geo -> (v, n, uv, f) with vertices split where neighbouring faces meet at more than the crease angle"""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components

    w = weld(g.v)
    f = g.f
    fw = w[f]
    ok = (fw[:, 0] != fw[:, 1]) & (fw[:, 1] != fw[:, 2]) & (fw[:, 0] != fw[:, 2])
    f, fw = f[ok], fw[ok]
    v = g.v
    e1, e2 = v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]
    N = np.cross(e1, e2)
    A = np.linalg.norm(N, axis=1)
    ok = A > 1e-13
    f, fw, N, A = f[ok], fw[ok], N[ok], A[ok]
    N = N / A[:, None]
    m = len(f)
    # corners that share an edge flatter than the crease angle belong to one smoothing group
    ea = np.concatenate([fw[:, [0, 1]], fw[:, [1, 2]], fw[:, [2, 0]]])
    ca = np.concatenate(
        [np.stack([np.arange(m) * 3 + i, np.arange(m) * 3 + j], 1) for i, j in ((0, 1), (1, 2), (2, 0))]
    )
    sw = ea[:, 0] > ea[:, 1]
    ea[sw] = ea[sw][:, ::-1]
    ca[sw] = ca[sw][:, ::-1]
    key = ea[:, 0] * (w.max() + 1) + ea[:, 1]
    o = np.argsort(key, kind='stable')
    k = key[o]
    s = np.flatnonzero(np.r_[True, k[1:] != k[:-1]])
    c = np.diff(np.r_[s, len(k)])
    two = s[c == 2]
    a, b = ca[o[two]], ca[o[two + 1]]
    flat = (N[a[:, 0] // 3] * N[b[:, 0] // 3]).sum(1) > np.cos(np.radians(g.crease))
    a, b = a[flat], b[flat]
    i, j = np.r_[a[:, 0], a[:, 1]], np.r_[b[:, 0], b[:, 1]]
    comp = connected_components(coo_matrix((np.ones(len(i)), (i, j)), (3 * m, 3 * m)), False)[1]
    P = v[f]
    W = np.zeros((m, 3))
    for q in range(3):
        x, y = unit(P[:, (q + 1) % 3] - P[:, q]), unit(P[:, (q + 2) % 3] - P[:, q])
        W[:, q] = np.arccos(np.clip((x * y).sum(1), -1, 1)) * A
    nn = np.zeros((comp.max() + 1, 3))
    np.add.at(nn, comp, (W[..., None] * N[:, None]).reshape(-1, 3))
    nn = unit(nn)
    fl = f.ravel()
    uv = g.uv if g.uv is not None else box_uv(v, nn, comp, fl)
    _, first, inv = np.unique(
        np.stack([comp, fl], 1) if g.uv is not None else np.stack([comp, w[fl]], 1),
        axis=0,
        return_index=True,
        return_inverse=True,
    )
    u = uv[fl[first]] if g.uv is not None else uv[comp[first]]
    return v[fl[first]], nn[comp[first]], u, inv.reshape(-1, 3)


def box_uv(v, nn, comp, fl):
    """metres on the car, from the direction the normal looks to: good enough for a grain"""
    p = np.zeros((len(nn), 3))
    p[comp] = v[fl]
    k = np.abs(nn).argmax(1)
    return np.where((k == 0)[:, None], p[:, [2, 1]], np.where((k == 1)[:, None], p[:, [2, 0]], p[:, [0, 1]]))


def finish(pieces):
    """[(group, Geo)] -> (Mesh, group number per triangle, group names)"""
    V, N, U, F, M, G, names, groups, o = [], [], [], [], [], [], [], [], 0
    for g, p in pieces:
        if g not in groups:
            groups.append(g)
        if p.slot not in names:
            names.append(p.slot)
        v, n, u, f = shaded(p)
        u = u - np.round(u.mean(0) / GRAIN) * GRAIN if p.slot not in ('decal',) else u
        V.append(v)
        N.append(n)
        U.append(u)
        F.append(f + o)
        M.append(np.full(len(f), names.index(p.slot)))
        G.append(np.full(len(f), groups.index(g)))
        o += len(v)
    return (
        Mesh(np.concatenate(V), np.concatenate(F), np.concatenate(N), np.concatenate(U), np.concatenate(M), names),
        np.concatenate(G).astype(np.uint16),
        groups,
    )


def both(pieces):
    """right-hand pieces and their mirror images"""
    return pieces + [(g, p.mirrored()) for g, p in pieces]
