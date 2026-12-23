"""Modelling kit of the cabin: numpy mesh generators, no Blender. Pieces are made in car space or in a local frame (Kit.at), with real bevels and with uv in metres.
Normals are area-weighted within a smoothing angle, so one bevel strip already shades like a rounded edge."""

import os, sys
import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from common import *

V = lambda *a: np.array(a, float)
X, Y, Z = np.eye(3)
unit = lambda v: np.asarray(v, float) / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)
lerp = lambda a, b, t: a + (b - a) * t
ease = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1))


# ================================================================ curves
def spline(P, n=None, closed=False, step=None):
    """smooth curve through points, n points even in arc length"""
    from scipy.interpolate import CubicSpline

    P = np.asarray(P, float)
    Q = np.concatenate([P, P[:1]]) if closed else P
    s = np.r_[0, np.cumsum(np.sqrt(np.linalg.norm(np.diff(Q, axis=0), axis=1)))]
    c = CubicSpline(s, Q, bc_type='periodic' if closed else 'natural')
    return resample(c(np.linspace(0, s[-1], 40 * len(Q)))[: -1 if closed else None], n, step, closed)


def through(x, xs, ys):
    """monotone smooth interpolation of table values (scalars or vectors)"""
    from scipy.interpolate import PchipInterpolator

    xs = np.asarray(xs, float)
    return PchipInterpolator(xs, np.asarray(ys, float), axis=0)(np.clip(x, xs[0], xs[-1]))


def fillet(P, r, seg=5, closed=False):
    """polyline with rounded corners. r: one radius or one per corner; works in 2D and 3D"""
    P = np.asarray(P, float)
    n = len(P)
    r = np.broadcast_to(np.asarray(r, float), n)
    out = []
    for i in range(n):
        if not closed and i in (0, n - 1):
            out.append(P[i])
            continue
        a, b, c = P[i - 1], P[i], P[(i + 1) % n]
        u, w = a - b, c - b
        lu, lw = np.linalg.norm(u), np.linalg.norm(w)
        u, w = u / max(lu, 1e-12), w / max(lw, 1e-12)
        co = np.clip(u @ w, -1, 1)
        half = np.arccos(co) / 2
        if r[i] < 1e-6 or half > np.pi / 2 - 0.02:
            out.append(b)
            continue
        t = min(r[i] / np.tan(half), 0.49 * lu, 0.49 * lw)
        rr = t * np.tan(half)
        m = unit(u + w)
        ce = b + m * rr / np.sin(half)
        p, q = b + u * t - ce, b + w * t - ce
        ang = np.arccos(np.clip(p @ q / max(np.linalg.norm(p) * np.linalg.norm(q), 1e-18), -1, 1))
        k = max(1, int(np.ceil(seg * ang / (np.pi / 2) - 1e-4)))
        for j in range(k + 1):
            f = j / k
            out.append(
                ce + (p * np.sin((1 - f) * ang) + q * np.sin(f * ang)) / max(np.sin(ang), 1e-9) if ang > 1e-4 else b
            )
    return np.array(out)


def rrect(w, h, r, seg=4, cx=0, cy=0):
    x, y = w / 2, h / 2
    return fillet(
        [(cx - x, cy - y), (cx + x, cy - y), (cx + x, cy + y), (cx - x, cy + y)], r, seg, True
    )  # counter-clockwise


def circle(r, n, cx=0, cy=0, a0=0):
    a = np.arange(n) * 2 * np.pi / n + a0
    return np.stack([cx + r * np.cos(a), cy + r * np.sin(a)], 1)


def ellipse(a, b, n):
    t = np.arange(n) * 2 * np.pi / n
    return np.stack([a * np.cos(t), b * np.sin(t)], 1)


def area2(p):
    x, y = p[:, 0], p[:, 1]
    return 0.5 * float((x * np.roll(y, -1) - np.roll(x, -1) * y).sum())


def ccw(p):
    p = np.asarray(p, float)
    return p if area2(p) > 0 else p[::-1]


def inset(p, d):
    """closed counter-clockwise outline moved inwards by d, same number of points"""
    p = np.asarray(p, float)
    e = unit(np.roll(p, -1, 0) - p)
    e0 = np.roll(e, 1, 0)
    n = np.stack([-e[:, 1], e[:, 0]], 1)
    n0 = np.roll(n, 1, 0)
    m = n + n0
    k = 1 + (n * n0).sum(1)
    return p + m / np.maximum(k, 0.35)[:, None] * d


def seg_dist(q, a, b):
    """distances of points q [n,2] to segments a-b [m,2]: [n,m]"""
    e = b - a
    w = q[:, None] - a
    t = np.clip((w * e).sum(2) / np.maximum((e * e).sum(1), 1e-18), 0, 1)
    return np.linalg.norm(w - t[..., None] * e, axis=2)


def poly_dist(q, p, closed=True):
    p = np.asarray(p, float)
    a, b = (p, np.roll(p, -1, 0)) if closed else (p[:-1], p[1:])
    return np.concatenate(
        [seg_dist(c, a, b).min(1) for c in np.array_split(np.asarray(q, float), max(1, len(q) * len(p) // 2000000 + 1))]
    )


def inside(q, p):
    a, b = np.asarray(p, float), np.roll(p, -1, 0)
    y = q[:, 1:2]
    c = (a[:, 1] > y) != (b[:, 1] > y)
    d = np.where(np.abs(b[:, 1] - a[:, 1]) < 1e-15, 1e-15, b[:, 1] - a[:, 1])
    return ((c & (q[:, :1] < (b[:, 0] - a[:, 0]) * (y - a[:, 1]) / d + a[:, 0])).sum(1) % 2) == 1


def earclip(p):
    """triangles of a simple polygon"""
    p = np.asarray(p, float)
    idx = list(range(len(p)))
    s = 1 if area2(p) > 0 else -1
    out = []
    cr = lambda a, b, c: ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) * s
    guard = 0
    while len(idx) > 3 and guard < 10000:
        guard += 1
        best = None
        for k in range(len(idx)):
            i, j, l = idx[k - 1], idx[k], idx[(k + 1) % len(idx)]
            a, b, c = p[i], p[j], p[l]
            w = cr(a, b, c)
            if w <= 1e-14:
                continue
            o = np.array([m for m in idx if m not in (i, j, l)])
            q = p[o]
            t = lambda u, v: ((v[0] - u[0]) * (q[:, 1] - u[1]) - (v[1] - u[1]) * (q[:, 0] - u[0])) * s
            if ((t(a, b) > -1e-13) & (t(b, c) > -1e-13) & (t(c, a) > -1e-13)).any():
                continue
            e = max(np.linalg.norm(a - b), np.linalg.norm(b - c), np.linalg.norm(c - a))
            sc = w / (e * e)
            if best is None or sc > best[0]:
                best = (sc, k, (i, j, l))
        if best is None:
            k = min(range(len(idx)), key=lambda k: abs(cr(p[idx[k - 1]], p[idx[k]], p[idx[(k + 1) % len(idx)]])))
            idx.pop(k)
            continue
        out.append(best[2])
        idx.pop(best[1])
    out.append(tuple(idx))
    return np.array(out if s > 0 else [t[::-1] for t in out])


def mesh2d(outline, holes=(), step=0.02, rows=(), lines=(), edge=None):
    """triangulated flat region. rows: distances from the edge at which the mesh gets a row of points of its own; lines: (polyline, half widths) that it must follow.
    -> points [n,2], triangles, [loops of point numbers: outline first, then holes], distance to the edge"""
    from scipy.spatial import Delaunay

    edge = edge or step
    out = ccw(outline)
    hs = [ccw(h) for h in holes]

    def dense(p):
        q = []
        [
            q.extend(
                p[i]
                + (p[(i + 1) % len(p)] - p[i])
                * np.linspace(0, 1, max(1, int(np.ceil(np.linalg.norm(p[(i + 1) % len(p)] - p[i]) / edge))) + 1)[
                    :-1, None
                ]
            )
            for i in range(len(p))
        ]
        return np.array(q)

    B = [dense(out)] + [dense(h) for h in hs]
    far = lambda q: np.min([poly_dist(q, b) for b in B], 0)
    ok = lambda q: inside(q, B[0]) & ~np.any([inside(q, b) for b in B[1:]] or [np.zeros(len(q), bool)], 0)
    pts = list(B)
    keep = np.zeros((0, 2))
    for d in rows:
        for k, b in enumerate(B):
            r = inset(b, d if k == 0 else -d)
            r = r[ok(r) & (far(r) > d * 0.93)]
            pts.append(r)
            keep = np.concatenate([keep, r])
    last = max(rows, default=0)
    L = []
    for pl, ws in lines:
        pl = resample(pl, step=edge)
        t = np.gradient(pl, axis=0)
        nr = unit(np.stack([-t[:, 1], t[:, 0]], 1))
        for w in ws:
            r = pl + nr * w
            r = r[ok(r)]
            r = r[far(r) > last + edge * 0.25] if len(r) else r
            L.append(r)
    fixed = np.concatenate(pts + L)
    lo, hi = B[0].min(0), B[0].max(0)
    g = np.stack(np.meshgrid(np.arange(lo[0], hi[0] + step, step), np.arange(lo[1], hi[1] + step, step * 0.866)), -1)
    g[1::2, :, 0] += step / 2
    g = g.reshape(-1, 2)
    g = g[ok(g)]
    g = g[far(g) > last + step * 0.5] if len(g) else g
    if len(g):
        from scipy.spatial import cKDTree

        g = g[cKDTree(fixed).query(g)[0] > step * 0.62]
    q = np.concatenate([fixed, g])
    _, first = np.unique(np.round(q * 2e4).astype(int), axis=0, return_index=True)
    drop = np.setdiff1d(np.arange(sum(len(b) for b in B), len(q)), first)
    q = np.delete(q, drop, 0)
    t = Delaunay(q).simplices
    t = t[ok(q[t].mean(1))]
    e, g = q[t[:, 1]] - q[t[:, 0]], q[t[:, 2]] - q[t[:, 0]]
    a = e[:, 0] * g[:, 1] - e[:, 1] * g[:, 0]
    t, a = t[np.abs(a) > 1e-12], a[np.abs(a) > 1e-12]
    t[a < 0] = t[a < 0][:, ::-1]
    o = np.cumsum([0] + [len(b) for b in B])
    return q, t, [np.arange(o[i], o[i + 1]) for i in range(len(B))], far(q)


def frames(path, up=None, closed=False):
    """tangent, side, normal along a path; up: wanted normal direction (one or one per point), None = without twist"""
    p = np.asarray(path, float)
    d = unit(np.roll(p, -1, 0) - p) if closed else unit(np.diff(p, axis=0))
    t = unit(d + np.roll(d, 1, 0)) if closed else unit(np.concatenate([d[:1], d[1:] + d[:-1], d[-1:]]))
    if up is not None:
        u = np.broadcast_to(np.asarray(up, float), p.shape)
        n = unit(u - t * (u * t).sum(1, keepdims=True))
        return t, np.cross(t, n), n
    a = np.eye(3)[np.abs(t[0]).argmin()]
    n = [unit(a - t[0] * (a @ t[0]))]
    for i in range(1, len(p)):
        m = n[-1] - t[i] * (n[-1] @ t[i])
        n.append(unit(m))
    n = np.array(n)
    return t, np.cross(t, n), n


class Sheet:
    """a net of points that can be asked for positions and normals between its nodes, to put seams and parts onto it. a, b: values of the rows and columns (any rising numbers), face: side its normals look to"""

    def __init__(s, P, a=None, b=None, face=Y):
        from scipy.interpolate import RegularGridInterpolator as G

        s.P = np.asarray(P, float)
        s.a = np.arange(s.P.shape[0], dtype=float) if a is None else np.asarray(a, float)
        s.b = np.arange(s.P.shape[1], dtype=float) if b is None else np.asarray(b, float)
        da, db = np.gradient(s.P, s.a, axis=0), np.gradient(s.P, s.b, axis=1)
        N = unit(np.cross(da, db))
        N *= np.sign((N @ np.asarray(face, float)).sum()) or 1
        g = dict(bounds_error=False, fill_value=None)
        s._p, s._n = G((s.a, s.b), s.P, **g), G((s.a, s.b), N, **g)

    def _q(s, a, b):
        return np.stack(np.broadcast_arrays(np.asarray(a, float), np.asarray(b, float)), -1)

    def n(s, a, b):
        q = s._q(a, b)
        return unit(s._n(q.reshape(-1, 2)).reshape(*q.shape[:-1], 3))

    def __call__(s, a, b, h=0.0):
        q = s._q(a, b)
        p = s._p(q.reshape(-1, 2)).reshape(*q.shape[:-1], 3)
        return p + s.n(a, b) * (np.asarray(h, float)[..., None] if np.ndim(h) else h)


# ================================================================ finished surfaces
def corner_normals(v, f, ang):
    """one normal per triangle corner: area-weighted over the neighbours that differ less than ang degrees"""
    a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    cr = np.cross(b - a, c - a)
    ar = np.linalg.norm(cr, axis=1)
    fn = cr / np.maximum(ar, 1e-20)[:, None]
    _, w = np.unique(np.round(v * 2e5).astype(np.int64), axis=0, return_inverse=True)
    w = w.reshape(-1)[f].ravel()
    o = np.argsort(w, kind='stable')
    ws = w[o]
    st = np.flatnonzero(np.r_[True, ws[1:] != ws[:-1]])
    ct = np.diff(np.r_[st, len(ws)])
    g = np.repeat(np.arange(len(st)), ct)
    n1 = ct[g]
    i = np.repeat(np.arange(len(ws)), n1)
    j = np.repeat(st[g], n1) + np.arange(len(i)) - np.repeat(np.cumsum(n1) - n1, n1)
    fi, fj = o[i] // 3, o[j] // 3
    ok = (fn[fi] * fn[fj]).sum(1) > np.cos(np.radians(ang))
    k, w = o[i[ok]], fn[fj[ok]] * ar[fj[ok]][:, None]
    N = np.stack([np.bincount(k, w[:, q], len(ws)) for q in range(3)], 1)
    return unit(np.where(np.linalg.norm(N, axis=1, keepdims=True) > 0, N, np.repeat(fn, 3, 0)))


def box_uv(v, f):
    """metres, projected along the main axis of every triangle -> uv per corner"""
    a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    k = np.abs(np.cross(b - a, c - a)).argmax(1)
    p = v[f]
    r = np.arange(len(f))
    ax = np.array([[2, 1], [2, 0], [0, 1]])[k]
    return np.stack([p[r[:, None], np.arange(3), ax[:, 0:1]], p[r[:, None], np.arange(3), ax[:, 1:2]]], -1)


class Kit:
    """collects pieces. level 1 is the coarse model for outside views: q scales segment counts, pieces marked fine are left out"""

    def __init__(s, level=0, q=1.0):
        s.level, s.q, s.out, s.obj, s.M = level, q, [], 'cabin', np.eye(4)

    def n(s, k, lo=3):
        return max(lo, int(round(k * s.q)))

    def step(s, d):
        return d / s.q

    def put(s, v, f, mat, uv=None, ang=50, ao=1.0, face=None, away=None, solid=False, fine=False):
        """face: direction the piece looks to, away: point it turns its back on, solid: closed body, its volume decides"""
        if fine and s.level:
            return
        v, f = np.asarray(v, float).reshape(-1, 3), np.asarray(f, int).reshape(-1, 3)
        a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
        cr = np.cross(b - a, c - a)
        ok = np.linalg.norm(cr, axis=1) > 1e-11
        f, cr, a = f[ok], cr[ok], ((a + b + c) / 3)[ok]
        if not len(f):
            return
        w = (
            (cr @ np.asarray(face, float)).sum()
            if face is not None
            else (cr * (a - np.asarray(away, float))).sum()
            if away is not None
            else (cr * (a - v.mean(0))).sum()
            if solid
            else 1
        )
        cuv = box_uv(v, f) if uv is None else np.asarray(uv, float)[f]
        if w < 0:
            f, cuv = f[:, ::-1], cuv[:, ::-1]
        v = v @ s.M[:3, :3].T + s.M[:3, 3]
        if np.linalg.det(s.M[:3, :3]) < 0:
            f, cuv = f[:, ::-1], cuv[:, ::-1]
        s.out.append((v, f, cuv, mat, ang, ao, s.obj))

    # ---- frames
    def at(s, o=(0, 0, 0), x=X, y=Y, z=None):
        M = np.eye(4)
        M[:3, 0], M[:3, 1], M[:3, 2], M[:3, 3] = x, y, np.cross(x, y) if z is None else z, o
        return _Frame(s, M)

    def sides(s):
        """for sd in K.sides(): the piece and its mirror image"""
        keep = s.M.copy()
        for sd in (1, -1):
            s.M = keep @ np.diag([sd, 1.0, 1, 1])
            yield sd
        s.M = keep

    def name(s, obj):
        return _Name(s, obj)

    # ---- surfaces
    def grid(s, P, mat, cu=False, cv=False, uv=None, **k):
        """surface through a net of points [nu, nv, 3]; uv = arc lengths"""
        P = np.asarray(P, float)
        P = np.concatenate([P, P[:1]]) if cu else P
        P = np.concatenate([P, P[:, :1]], 1) if cv else P
        nu, nv = P.shape[:2]
        i = np.arange(nu * nv).reshape(nu, nv)
        a, b, c, d = i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]
        if uv is None:
            lu = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=2).mean(1))]
            lv = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=1), axis=2).mean(0))]
            uv = np.stack(np.broadcast_arrays(lu[:, None], lv[None]), -1)
        s.put(P, np.stack([a, b, c, a, c, d], -1), mat, np.asarray(uv).reshape(-1, 2), **k)

    def loops(s, R, mat, cap0=False, cap1=False, **k):
        """closed rings of equal length joined one after the other, ends optionally closed"""
        R = np.asarray(R, float)
        k.setdefault('solid', True)
        n = R.shape[1]
        P = np.concatenate([R, R[:, :1]], 1)
        nu, nv = P.shape[:2]
        i = np.arange(nu * nv).reshape(nu, nv)
        a, b, c, d = i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]
        f = [np.stack([a, b, c, a, c, d], -1).reshape(-1, 3)]
        lu = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=2).mean(1))]
        lv = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=1), axis=2).mean(0))]
        uv = np.stack(np.broadcast_arrays(lu[:, None], lv[None]), -1).reshape(-1, 2)
        v = P.reshape(-1, 3)
        for on, r, sg in (
            (cap0, 0, 1),
            (cap1, nu - 1, -1),
        ):  # a lid must run along the ring against the sides' direction
            if on:
                q = R[r]
                c0 = q.mean(0)
                fl = (q - c0) @ np.linalg.svd(q - c0, full_matrices=False)[2][:2].T
                t = earclip(fl)
                lid = np.cross(q[t[:, 1]] - q[t[:, 0]], q[t[:, 2]] - q[t[:, 0]]).sum(0)
                ring = np.cross(q - c0, np.roll(q, -1, 0) - c0).sum(0)
                t = t if (lid @ ring) * sg > 0 else t[:, ::-1]
                f.append(t + len(v))
                v = np.concatenate([v, q])
                uv = np.concatenate([uv, fl])
        s.put(v, np.concatenate(f), mat, uv, **k)

    def sweep(s, path, prof, mat, up=None, closed=False, cap=True, scale=1.0, **k):
        """closed profile (side, normal) carried along a path. scale: one, one per point or [n,2]"""
        path, prof = np.asarray(path, float), np.asarray(prof, float)
        t, sd, nr = frames(path, up, closed)
        sc = np.broadcast_to(
            np.asarray(scale, float).reshape(-1, 1) if np.ndim(scale) == 1 else np.asarray(scale, float), (len(path), 2)
        )
        R = (
            path[:, None]
            + sd[:, None] * (prof[None, :, :1] * sc[:, None, :1])
            + nr[:, None] * (prof[None, :, 1:] * sc[:, None, 1:])
        )
        s.loops(np.concatenate([R, R[:1]]) if closed else R, mat, cap and not closed, cap and not closed, **k)

    def tube(s, path, r, mat, seg=10, **k):
        s.sweep(path, circle(1, s.n(seg, 4)), mat, scale=r, **k)

    def strip(s, path, w, mat, up, h=0.0, **k):
        """flat ribbon of width w along a path, h above it"""
        t, sd, nr = frames(path, up, k.pop('closed', False))
        w = np.broadcast_to(np.asarray(w, float), len(path))[:, None]
        p = np.asarray(path, float) + nr * h
        s.grid(
            np.stack([p - sd * w / 2, p + sd * w / 2], 1),
            mat,
            face=nr.mean(0) if np.linalg.norm(nr.mean(0)) > 0.3 else None,
            **k,
        )

    def lathe(s, prof, mat, seg=24, o=(0, 0, 0), axis=Z, arc=None, **k):
        """profile (radius, height) turned about an axis"""
        a = np.asarray(axis, float)
        a = unit(a)
        u = unit(np.cross(a, X if abs(a[0]) < 0.8 else Y))
        w = np.cross(a, u)
        n = s.n(seg, 5)
        t = np.arange(n) * 2 * np.pi / n if arc is None else np.linspace(*arc, n)
        c = np.cos(t)[:, None] * u + np.sin(t)[:, None] * w
        prof = np.asarray(prof, float)
        k.setdefault('solid', True)
        k.setdefault('ang', 40)
        P = np.asarray(o, float) + c[:, None] * prof[None, :, :1] + a * prof[None, :, 1:]
        s.grid(P, mat, cu=arc is None, **k)

    def rbox(s, size, r, mat, o=(0, 0, 0), seg=2, **k):
        """box with rounded edges, centred at o"""
        h = np.asarray(size, float) / 2
        r = min(r, h.min() * 0.999)
        seg = max(1, int(round(seg * min(1, s.q * 1.4))))
        e = np.r_[0, np.tan(np.linspace(0, np.pi / 4, seg + 1))[1:]] if seg > 1 else np.array([0, 1.0])
        V_, F_, m = [], [], 0
        k.setdefault('solid', True)
        for ax in range(3):
            i, j = (ax + 1) % 3, (ax + 2) % 3
            g = [np.concatenate([-(h[q] - r) - r * e[::-1], (h[q] - r) + r * e]) for q in (i, j)]
            g = [np.array(x)[np.r_[True, np.diff(x) > 1e-9]] for x in g]
            A, B = np.meshgrid(*g, indexing='ij')
            for sg in (1, -1):
                p = np.zeros((*A.shape, 3))
                p[..., i], p[..., j], p[..., ax] = A, B, sg * h[ax]
                c = np.clip(p, -(h - r), h - r)
                d = p - c
                p = c + unit(d) * r * (np.linalg.norm(d, axis=-1, keepdims=True) > 1e-12)
                n = np.arange(A.size).reshape(A.shape) + m
                a, b, c_, d_ = n[:-1, :-1], n[1:, :-1], n[1:, 1:], n[:-1, 1:]
                f = np.stack([a, b, c_, a, c_, d_], -1).reshape(-1, 3)
                V_.append(p.reshape(-1, 3))
                F_.append(f if sg > 0 else f[:, ::-1])
                m += A.size
        v = np.concatenate(V_) + np.asarray(o, float)
        s.put(v, np.concatenate(F_), mat, **k)

    def slab(s, p, z0, z1, mat, bevel=0.001, seg=1, back=False, side=None, **k):
        """flat outline (local x, y) from z0 to z1 with a rounded front rim; side: material of the walls"""
        p = ccw(p)
        seg = max(1, int(round(seg * min(1, s.q * 1.5))))
        L = [np.c_[p, np.full(len(p), z0)]]
        for t in np.linspace(0, np.pi / 2, seg + 1):
            q = inset(p, bevel * (1 - np.cos(t))) if t > 0 else p
            L.append(np.c_[q, np.full(len(p), z1 - bevel * (1 - np.sin(t)))])
        s.loops(L, mat, back, True, **k)

    def frame(s, outer, inner, z0, z1, mat, bevel=0.0008, zi=None, **k):
        """bezel between two outlines of equal length: outer wall, bevels, face, inner wall down to zi"""
        a, b = ccw(outer), ccw(inner)
        zi = z0 if zi is None else zi
        L = [
            np.c_[a, np.full(len(a), z0)],
            np.c_[a, np.full(len(a), z1 - bevel)],
            np.c_[inset(a, bevel), np.full(len(a), z1)],
            np.c_[inset(b, -bevel), np.full(len(a), z1)],
            np.c_[b, np.full(len(a), z1 - bevel)],
            np.c_[b, np.full(len(a), zi)],
        ]
        s.loops(L, mat, **k)

    def flat(s, p, z, mat, uv=None, face=Z, **k):
        p = np.asarray(p, float)
        s.put(np.c_[p, np.full(len(p), z)], earclip(p), mat, p if uv is None else uv, face=face, **k)

    def panel(
        s,
        outline,
        where,
        mat,
        holes=(),
        step=0.02,
        roll=0.0,
        seg=3,
        seams=(),
        bulge=None,
        thick=0.0,
        face=None,
        uv=None,
        edge=None,
        back=False,
        wall=None,
        hole_roll=None,
        **k,
    ):
        """upholstered or moulded panel: a flat region bent by where(q [n,2], h [n]) -> points at height h over it. roll: radius of its rim, seams: (polyline, depth, half width) pressed in, bulge(q, d): extra height, thick: depth of the walls below the rim"""
        step, seg = s.step(step), max(1, int(round(seg * min(1, s.q * 1.4))))
        seams = [] if s.level else seams
        th = np.linspace(0, np.pi / 2, seg + 1)
        rows = [roll * (1 - np.cos(t)) for t in th[1:]] if roll else []
        q, t, lp, d = mesh2d(
            outline,
            holes,
            step,
            rows,
            [(l, (-w * 1.6, -w * 0.55, 0, w * 0.55, w * 1.6)) for l, _, w in seams],
            edge and s.step(edge),
        )
        h = np.zeros(len(q))
        if roll:
            e = np.clip(d / roll, 0, 1)
            h -= roll * (1 - np.sqrt(np.maximum(0, 1 - (1 - e) ** 2)))
        if bulge is not None:
            h += bulge(q, d)
        for l, dep, w in seams:
            h -= dep * np.exp(-((poly_dist(q, l, False) / w) ** 2))
        P = where(q, h)
        s.put(P, t, mat, q if uv is None else uv(q), face=face, **k)
        if thick:
            top = np.cross(P[t[:, 1]] - P[t[:, 0]], P[t[:, 2]] - P[t[:, 0]]).sum(0)
            flip = face is not None and top @ np.asarray(face, float) < 0
            for j, l in enumerate(lp):
                a, b = P[l], where(q[l], h[l] - thick)
                G = np.stack([b, a], 1)
                ln = np.r_[0, np.cumsum(np.linalg.norm(np.diff(np.r_[a, a[:1]], axis=0), axis=1))]
                i = np.arange(2 * len(l)).reshape(-1, 2)
                i = np.r_[i, i[:1]]
                m = len(l)
                W = np.r_[G, G[:1]].reshape(-1, 3)
                i = np.arange(2 * m + 2).reshape(-1, 2)
                f = np.stack([i[:-1, 0], i[1:, 0], i[1:, 1], i[:-1, 0], i[1:, 1], i[:-1, 1]], -1).reshape(-1, 3)
                f = f if (j == 0) != flip else f[:, ::-1]
                s.put(
                    W,
                    f,
                    wall or mat,
                    np.stack([np.repeat(ln, 2), np.tile([0, thick], m + 1)], 1),
                    **{**k, 'face': None},
                )
            if back:
                s.put(
                    where(q, np.minimum(h, 0) * 0 - thick - roll),
                    t[:, ::-1] if not flip else t,
                    wall or mat,
                    q,
                    **{**k, 'face': None if face is None else -np.asarray(face, float)},
                )
        return q, h

    # ---- upholstery details
    def stitch(s, path, up, mat='interior_fabric', pitch=0.0062, length=0.0044, w=0.0011, h=0.0007, off=0.0, **k):
        """row of single stitches on a surface; off: sideways shift, a pair (a, b) makes twin seams"""
        if s.level:
            return
        path = np.asarray(path, float)
        L = np.linalg.norm(np.diff(path, axis=0), axis=1).sum()
        n = max(1, int(L / pitch))
        u = np.linspace(0, L, n * 4 + 1)
        cu = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
        at = lambda A: np.stack([np.interp(u, cu, A[:, j]) for j in range(3)], 1)
        up = np.broadcast_to(np.asarray(up, float), path.shape)
        p, nr = at(path), unit(at(up))
        t = unit(np.gradient(p, axis=0))
        sd = unit(np.cross(t, nr))
        for o in np.atleast_1d(off):
            i = np.arange(n) * 4 + 2
            c = p[i] + sd[i] * o
            a, m = t[i] * length / 2, sd[i] * w / 2
            up_ = nr[i] * h
            lo = nr[i] * -0.0002
            v = np.stack(
                [
                    c - a - m + lo,
                    c - a + m + lo,
                    c + a - m + lo,
                    c + a + m + lo,
                    c - a * 0.75 + up_,
                    c + a * 0.75 + up_,
                ],
                1,
            )
            f = np.array([[0, 2, 5], [0, 5, 4], [3, 1, 4], [3, 4, 5]])
            f = (np.arange(n)[:, None, None] * 6 + f).reshape(-1, 3)
            cr = np.cross(v[0, 2] - v[0, 0], v[0, 5] - v[0, 0]) @ nr[i[0]]
            s.put(v.reshape(-1, 3), f if cr > 0 else f[:, ::-1], mat, ang=85, **k)

    def cord(s, path, r, mat, up, seg=6, **k):
        s.sweep(path, circle(r, s.n(seg, 4)), mat, up=up, **k)

    def text(s, txt, h, mat, o=(0, 0, 0), x=X, y=Y, lift=0.0003, width=0.16, slant=0.0, gap=0.22, where=None, **k):
        """lettering made of strokes, centred on o; h = height of the capitals"""
        if s.level:
            return
        x, y = np.asarray(x, float), np.asarray(y, float)
        z = np.cross(x, y)
        cur, G = 0.0, []
        for ch in txt:
            if ch == ' ':
                cur += 0.45
                continue
            wd, st = GLYPH[ch]
            G += [np.asarray(l, float) + [cur, 0] for l in st]
            cur += wd + gap
        cur -= gap
        for l in G:
            l = l + np.c_[l[:, 1] * slant, 0 * l[:, 1]] - [cur / 2 + slant / 2, 0.5]
            cl = np.allclose(l[0], l[-1])
            l = l[:-1] if cl else l
            e = unit(np.diff(np.r_[l, l[:1]] if cl else l, axis=0))
            d0 = np.roll(e, 1, 0) if cl else np.r_[e[:1], e]
            d1 = e if cl else np.r_[e, e[-1:]]
            n0, n1 = np.stack([-d0[:, 1], d0[:, 0]], 1), np.stack([-d1[:, 1], d1[:, 0]], 1)
            m = (n0 + n1) / np.maximum(1 + (n0 * n1).sum(1), 0.5)[:, None] * width / 2
            q = np.stack([l - m, l + m], 1)
            q = np.r_[q, q[:1]] if cl else q
            q = q * h
            P = np.asarray(o, float) + q[..., :1] * x + q[..., 1:] * y + z * lift if where is None else where(q)
            s.grid(P, mat, face=z if where is None else k.get('face', z), **{a: b for a, b in k.items() if a != 'face'})

    # ---- result
    def done(s):
        """-> Mesh, ao factor per vertex, object number per triangle, object names"""
        names, objs = [], []
        [names.append(p[3]) for p in s.out if p[3] not in names]
        [objs.append(p[6]) for p in s.out if p[6] not in objs]
        vs, ns, us, fs, ms, os_, ao = [], [], [], [], [], [], []
        o = 0
        for v, f, cuv, mat, ang, a, ob in s.out:
            N = corner_normals(v, f, ang)
            P = v[f].reshape(-1, 3)
            uv = cuv.reshape(-1, 2)
            key = np.concatenate([np.round(P * 1e5), np.round(N * 500), np.round(uv * 1e5)], 1).astype(np.int64)
            _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
            vs.append(P[first])
            ns.append(N[first])
            us.append(uv[first])
            fs.append(inv.reshape(-1, 3) + o)
            ms.append(np.full(len(f), names.index(mat)))
            os_.append(np.full(len(f), objs.index(ob)))
            ao.append(np.full(len(first), a))
            o += len(first)
        return (
            Mesh(
                np.concatenate(vs),
                np.concatenate(fs),
                np.concatenate(ns),
                np.concatenate(us),
                np.concatenate(ms),
                names,
            ),
            np.concatenate(ao).astype(np.float32),
            np.concatenate(os_).astype(np.uint16),
            objs,
        )


class _Frame:
    def __init__(s, K, M):
        s.K, s.M = K, M

    def __enter__(s):
        s.keep = s.K.M.copy()
        s.K.M = s.keep @ s.M
        return s.K

    def __exit__(s, *a):
        s.K.M = s.keep


class _Name:
    def __init__(s, K, n):
        s.K, s.n = K, n

    def __enter__(s):
        s.keep = s.K.obj
        s.K.obj = s.n
        return s.K

    def __exit__(s, *a):
        s.K.obj = s.keep


def _arc(cx, cy, rx, ry, a0, a1, n=7):
    t = np.radians(np.linspace(a0, a1, n))
    return [(cx + rx * np.cos(x), cy + ry * np.sin(x)) for x in t]


# plain block letters: strokes in a box 1 high; (advance, strokes)
GLYPH = {
    'G': (0.72, [_arc(0.36, 0.5, 0.36, 0.5, 40, 335, 12) + [(0.70, 0.47), (0.42, 0.47)]]),
    'T': (0.66, [[(0, 1), (0.66, 1)], [(0.33, 1), (0.33, 0)]]),
    '3': (0.58, [_arc(0.27, 0.75, 0.29, 0.25, 150, -90, 8) + _arc(0.27, 0.25, 0.31, 0.25, 90, -150, 8)]),
    'R': (
        0.64,
        [[(0, 0), (0, 1), (0.36, 1), (0.58, 0.88), (0.58, 0.62), (0.36, 0.48), (0, 0.48)], [(0.34, 0.48), (0.64, 0)]],
    ),
    'S': (0.60, [_arc(0.30, 0.75, 0.29, 0.25, 30, 270, 8) + _arc(0.30, 0.25, 0.30, 0.25, 90, -150, 8)]),
    'P': (0.62, [[(0, 0), (0, 1), (0.38, 1), (0.60, 0.88), (0.60, 0.56), (0.38, 0.43), (0, 0.43)]]),
    'O': (0.78, [_arc(0.39, 0.5, 0.39, 0.5, 90, 450, 17)]),
    'C': (0.70, [_arc(0.38, 0.5, 0.38, 0.5, 45, 315, 12)]),
    'H': (0.66, [[(0, 0), (0, 1)], [(0.66, 0), (0.66, 1)], [(0, 0.5), (0.66, 0.5)]]),
    'E': (0.56, [[(0.56, 1), (0, 1), (0, 0), (0.56, 0)], [(0, 0.5), (0.50, 0.5)]]),
    '1': (0.26, [[(0, 0.78), (0.22, 1), (0.22, 0)]]),
    '2': (0.58, [_arc(0.28, 0.72, 0.28, 0.28, 160, -30, 8) + [(0, 0), (0.58, 0)]]),
    '4': (0.62, [[(0.46, 0), (0.46, 1), (0, 0.28), (0.62, 0.28)]]),
    '5': (0.58, [[(0.54, 1), (0.08, 1), (0.04, 0.56)] + _arc(0.27, 0.32, 0.30, 0.32, 110, -150, 9)]),
    '6': (0.60, [_arc(0.30, 0.31, 0.30, 0.31, 90, 450, 13), [(0.02, 0.36), (0.10, 0.74), (0.44, 1)]]),
    'M': (0.80, [[(0, 0), (0, 1), (0.40, 0.30), (0.80, 1), (0.80, 0)]]),
    'D': (0.68, [[(0, 0), (0, 1), (0.36, 1), (0.66, 0.74), (0.66, 0.26), (0.36, 0), (0, 0)]]),
    'A': (0.72, [[(0, 0), (0.36, 1), (0.72, 0)], [(0.14, 0.34), (0.58, 0.34)]]),
    'I': (0.02, [[(0.01, 0), (0.01, 1)]]),
    'V': (0.72, [[(0, 1), (0.36, 0), (0.72, 1)]]),
    '-': (0.40, [[(0, 0.5), (0.40, 0.5)]]),
    '+': (0.5, [[(0, 0.5), (0.5, 0.5)], [(0.25, 0.25), (0.25, 0.75)]]),
}
