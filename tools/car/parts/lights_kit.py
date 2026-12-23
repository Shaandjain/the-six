"""Small modelling kit of the lamps: sheets, bevelled prisms, swept profiles, filled outlines, stroke letters, and a collector that orients the pieces, gives them crease-aware normals and mirrors them.
Everything is numpy arrays in car space (metres); a frame turns local millimetres into car space."""

import os, sys
import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from common import *

unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-20)
SWAP = {'lamp_ind_r': 'lamp_ind_l', 'lamp_ind_l': 'lamp_ind_r'}  # slots that change with the side of the car


class Frame:
    """local millimetres (u, v, w) -> car space; axes: rows u, v, w"""

    def __init__(s, o, axes):
        s.o, s.A = np.asarray(o, float), unit(np.asarray(axes, float))

    def __call__(s, p):
        return s.o + np.asarray(p, float) @ s.A * 1e-3

    def back(s, q):
        return (np.asarray(q, float) - s.o) @ np.linalg.inv(s.A) * 1e3


def crease_normals(v, f, uv, deg):
    """vertices split where neighbouring faces meet at more than deg degrees; normals weighted by corner angle and area"""
    _, w = np.unique(np.round(v * 2e5).astype(np.int64), axis=0, return_inverse=True)
    F = w.reshape(-1)[f]
    p = v[f]
    e1, e2 = p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]
    c = np.cross(e1, e2)
    fn = unit(c)
    ang = np.stack(
        [
            np.arccos(np.clip((unit(p[:, (k + 1) % 3] - p[:, k]) * unit(p[:, (k + 2) % 3] - p[:, k])).sum(1), -1, 1))
            for k in range(3)
        ],
        1,
    ).ravel()
    area = np.repeat(np.linalg.norm(c, axis=1), 3)
    face = np.repeat(np.arange(len(f)), 3)
    vert = F.ravel()
    o = np.argsort(vert, kind='stable')
    vs = vert[o]
    first = np.flatnonzero(np.r_[True, vs[1:] != vs[:-1]])
    size = np.diff(np.r_[first, len(vs)])
    n = np.repeat(size, size)
    start = np.repeat(first, size)
    i = np.repeat(np.arange(len(vs)), n)
    j = start[i] + np.arange(len(i)) - np.repeat(np.cumsum(n) - n, n)
    a, b = o[i], o[j]
    ok = (fn[face[a]] * fn[face[b]]).sum(1) > np.cos(np.radians(deg))
    a, b = a[ok], b[ok]
    W = (ang * area)[b][:, None] * fn[face[b]]
    N = unit(np.stack([np.bincount(a, W[:, k], len(vert)) for k in range(3)], 1))
    T = uv[f.ravel()]
    key = np.concatenate([vert[:, None], np.round(N * 500), np.round(T * 1e4)], 1)
    _, idx, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    return v[f.ravel()[idx]], inv.reshape(-1, 3), N[idx], T[idx]


class Kit:
    """collects pieces of the right-hand side (x > 0) or of the middle"""

    def __init__(s):
        s.parts = []

    def add(s, v, f, slot, group, uv=None, see=None, solid=False, deg=32, both=True):
        """see: a point from which the sheet is looked at (decides its front side); solid: a closed body, front side outwards; both: mirrored to the left side as well"""
        v = np.asarray(v, float).reshape(-1, 3)
        f = np.asarray(f, int).reshape(-1, 3)
        uv = np.zeros((len(v), 2)) if uv is None else np.asarray(uv, float).reshape(-1, 2)
        p = v[f]
        c = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
        keep = np.linalg.norm(c, axis=1) > 1e-11
        f, p, c = f[keep], p[keep], c[keep]
        if not len(f):
            return
        if (
            see is not None
            and (c * (np.asarray(see, float) - p.mean(1))).sum() < 0
            or solid
            and (c * (p.mean(1) - v[np.unique(f)].mean(0))).sum() < 0
        ):
            f = f[:, ::-1]
        s.parts.append((v, f, uv, slot, group, deg, both))

    def mesh(s):
        """(Mesh, {group: [first triangle, count]})"""
        out, tag = [], []
        for v, f, uv, slot, group, deg, both in s.parts:
            m = Mesh(*crease_normals(v, f, uv, deg), 0, [slot])
            for sd in 'rl' if both else 'c':
                q = m.mirrored() if sd == 'l' else m
                out.append(Mesh(q.v, q.f, q.n, q.uv, 0, [SWAP.get(slot, slot) if sd == 'l' else slot]))
                tag.append(group + ('_' + sd if both else ''))
        order = [i for n in sorted(set(tag)) for i, t in enumerate(tag) if t == n]
        m = Mesh.join([out[i] for i in order])
        rng, k = {}, 0
        for i in order:
            n = len(out[i].f)
            rng.setdefault(tag[i], [k, 0])[1] += n
            k += n
        return m, rng


def sheet(P, closed=False, size=None):
    """grid of points [n, m, 3] -> (v, f, uv); closed: the second direction runs round. uv 0..1 or, with size (metres, metres), in metres"""
    P = np.asarray(P, float)
    n, m = P.shape[:2]
    if closed:
        P = np.concatenate([P, P[:, :1]], 1)
        m += 1
    i = np.arange(n * m).reshape(n, m)
    a, b, c, d = i[:-1, :-1].ravel(), i[1:, :-1].ravel(), i[1:, 1:].ravel(), i[:-1, 1:].ravel()
    flat = (
        np.linalg.norm(P[:-1, :-1] - P[1:, 1:], axis=2).ravel()
        <= np.linalg.norm(P[1:, :-1] - P[:-1, 1:], axis=2).ravel()
    )  # the shorter diagonal
    f = np.where(
        flat[:, None, None],
        np.stack([np.stack([a, b, c], 1), np.stack([a, c, d], 1)], 1),
        np.stack([np.stack([a, b, d], 1), np.stack([b, c, d], 1)], 1),
    ).reshape(-1, 3)
    u, t = np.meshgrid(np.linspace(0, 1, m), np.linspace(0, 1, n))
    return P.reshape(-1, 3), f, np.stack([u, t], -1).reshape(-1, 2) * (size or (1, 1))


area2 = lambda p: 0.5 * np.sum(p[:, 0] * np.roll(p[:, 1], -1) - p[:, 1] * np.roll(p[:, 0], -1))
ccw = lambda p: np.asarray(p, float) if area2(np.asarray(p, float)) > 0 else np.asarray(p, float)[::-1]


def earcut(poly, holes=()):
    """2D polygon with holes -> (points, triangles running counter-clockwise)"""
    import mapbox_earcut as me

    rings = [np.asarray(poly, float)] + [np.asarray(h, float) for h in holes]
    p = np.concatenate(rings)
    t = me.triangulate_float64(p, np.cumsum([len(r) for r in rings]).astype(np.uint32)).reshape(-1, 3).astype(int)
    a, b, c = p[t[:, 0]], p[t[:, 1]], p[t[:, 2]]
    s = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
    return p, np.where((s < 0)[:, None], t[:, ::-1], t)


def inset(p, d):
    """closed counter-clockwise 2D polygon moved inwards by d (scalar or per corner), mitred"""
    p = np.asarray(p, float)
    e0, e1 = unit(p - np.roll(p, 1, 0)), unit(np.roll(p, -1, 0) - p)
    b = np.stack([-e0[:, 1] - e1[:, 1], e0[:, 0] + e1[:, 0]], 1)
    return p + b * (np.asarray(d) * 2 / np.maximum((b * b).sum(1), 0.5))[:, None]


def round_poly(poly, r, k=4):
    """polygon with its corners rounded by radius r (one number or one per corner)"""
    p = np.asarray(poly, float)
    r = np.broadcast_to(np.asarray(r, float), len(p))
    out = []
    for i in range(len(p)):
        a, b, c = p[i - 1], p[i], p[(i + 1) % len(p)]
        u, v = unit(a - b), unit(c - b)
        half = np.arccos(np.clip(u @ v, -1, 1)) / 2
        t = min(r[i] / max(np.tan(half), 1e-6), 0.48 * np.linalg.norm(a - b), 0.48 * np.linalg.norm(c - b))
        q = np.linspace(0, 1, k + 1)[:, None]
        out.append((1 - q) ** 2 * (b + u * t) + 2 * q * (1 - q) * b + q**2 * (b + v * t) if r[i] > 0 else b[None])
    return np.concatenate(out)


def prism(fr, poly, w0, w1, bevel=0.6):
    """outline (u, v) in mm raised from w0 to w1 with a bevelled front edge, open at the back -> (v, f). fr: Frame or any function local mm -> car space"""
    p = ccw(poly)
    n = len(p)
    lay = lambda q, w: np.c_[q, np.full(n, w)]
    top = lay(inset(p, bevel), w1)
    v, f, _ = sheet(
        np.stack([lay(p, w0), lay(p, w1 - bevel), lay(inset(p, bevel * 0.35), w1 - bevel * 0.3), top]), True
    )
    _, t = earcut(top[:, :2])
    return fr(np.concatenate([v, top])), np.concatenate([f[:, ::-1], t + len(v)])


def smooth_line(p, n, closed=False):
    """natural cubic through the points, n samples; works in any dimension"""
    from scipy.interpolate import CubicSpline

    p = np.asarray(p, float)
    q = np.concatenate([p, p[:1]]) if closed else p
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
    return CubicSpline(s, q, bc_type='periodic' if closed else 'natural')(np.linspace(0, s[-1], n, endpoint=not closed))


def frames_along(path, up, closed=False):
    """unit tangent, side and up vectors along a polyline; up: reference direction, one or per point"""
    p = np.asarray(path, float)
    t = unit(np.roll(p, -1, 0) - np.roll(p, 1, 0)) if closed else unit(np.gradient(p, axis=0))
    s = unit(np.cross(t, np.broadcast_to(np.asarray(up, float), p.shape)))
    return t, s, unit(np.cross(s, t))


def sweep(path, profile, up, closed=False, ends=True):
    """profile (side, up) in mm carried along the path; a closed profile is one whose first point is repeated at the end -> (v, f, uv), uv 0..1 along the path and round the profile"""
    p = np.asarray(path, float)
    t, s, u = frames_along(p, up, closed)
    q = np.asarray(profile, float) * 1e-3
    P = p[:, None] + s[:, None] * q[None, :, :1] + u[:, None] * q[None, :, 1:]
    P = np.concatenate([P, P[:1]]) if closed else P
    v, f, uv = sheet(P)
    uv = uv[:, ::-1]
    if ends and not closed and np.allclose(q[0], q[-1]):
        _, tr = earcut(q[:-1])
        k = len(q) - 1
        n = len(v)
        flip = area2(q[:-1]) > 0
        v = np.concatenate([v, P[0, :-1], P[-1, :-1]])
        uv = np.concatenate([uv, np.zeros((k, 2)), np.tile([[1.0, 0]], (k, 1))])
        f = np.concatenate([f if flip else f[:, ::-1], tr + n, tr[:, ::-1] + n + k])
    return v, f, uv


def cast(o, d, v, f):
    """rays (origins, directions) against triangles -> distance of the nearest hit, nan for none"""
    o, d = np.broadcast_arrays(np.atleast_2d(np.asarray(o, float)), np.atleast_2d(np.asarray(d, float)))
    a, e1, e2 = v[f[:, 0]], v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]
    out = np.full(len(o), np.nan)
    for i in range(len(o)):
        p = np.cross(d[i], e2)
        det = (e1 * p).sum(1)
        g = np.abs(det) > 1e-14
        inv = np.where(g, 1 / np.where(g, det, 1), 0)
        s = o[i] - a
        u = (s * p).sum(1) * inv
        q = np.cross(s, e1)
        w = (q @ d[i]) * inv
        t = (e2 * q).sum(1) * inv
        ok = g & (u >= -1e-6) & (w >= -1e-6) & (u + w <= 1 + 1e-6) & (t > 1e-6)
        if ok.any():
            out[i] = t[ok].min()
    return out


# ---------------------------------------------------------------- letters drawn with a constant stroke: centre lines
# in a box 1.6 wide, 1 high
def bent(*p, r=0.17, k=4):
    """polyline with rounded corners"""
    p = np.asarray(p, float)
    out = [p[:1]]
    q = np.linspace(0, 1, k + 1)[:, None]
    for i in range(1, len(p) - 1):
        u, v = unit(p[i - 1] - p[i]), unit(p[i + 1] - p[i])
        out.append((1 - q) ** 2 * (p[i] + u * r) + 2 * q * (1 - q) * p[i] + q**2 * (p[i] + v * r))
    return np.concatenate(out + [p[-1:]])


GLYPH = {
    'P': [bent((0, 0), (0, 1), (1.6, 1), (1.6, 0.42), (0, 0.42))],
    'O': [bent((0.8, 0), (0, 0), (0, 1), (1.6, 1), (1.6, 0), (0.8, 0))],
    'R': [bent((0, 0), (0, 1), (1.6, 1), (1.6, 0.42), (0, 0.42)), [(0.95, 0.42), (1.6, 0)]],
    'S': [bent((1.6, 1), (0, 1), (0, 0.5), (1.6, 0.5), (1.6, 0), (0, 0))],
    'C': [bent((1.6, 1), (0, 1), (0, 0), (1.6, 0))],
    'H': [[(0, 0), (0, 1)], [(1.6, 0), (1.6, 1)], [(0, 0.5), (1.6, 0.5)]],
    'E': [[(1.6, 1), (0, 1), (0, 0), (1.6, 0)], [(0, 0.5), (1.5, 0.5)]],
}


def letter(ch, w, h, stroke):
    """shapely shape of one letter, w x h mm with the given stroke, lower left corner at the origin"""
    from shapely.geometry import LineString
    from shapely.ops import unary_union

    half = stroke / 2
    sc = np.array([(w - stroke) / 1.6, h - stroke])
    return unary_union(
        [
            LineString(np.asarray(l, float) * sc + half).buffer(
                half, cap_style='square', join_style='mitre' if ch == 'E' else 'round', quad_segs=2
            )
            for l in GLYPH[ch]
        ]
    ).simplify(0.02)


def raise_shape(shape, fr, w0, w1, bevel=0.3):
    """shapely polygon(s) -> raised letters with a bevelled edge, open at the back (v, f)"""
    V, F, k = [], [], 0

    def put(v, f):
        nonlocal k
        V.append(v)
        F.append(f + k)
        k += len(v)

    for g in getattr(shape, 'geoms', [shape]):
        top = []
        for ring in [g.exterior, *g.interiors]:
            p = ccw(np.array(ring.coords)[:-1])
            hole = ring is not g.exterior
            q = inset(p, -bevel if hole else bevel)
            n = len(p)
            v, f, _ = sheet(
                np.stack([np.c_[p, np.full(n, w0)], np.c_[p, np.full(n, w1 - bevel)], np.c_[q, np.full(n, w1)]]), True
            )
            put(v, f if hole else f[:, ::-1])
            top.append(q)
        p, t = earcut(top[0], top[1:])
        put(np.c_[p, np.full(len(p), w1)], t)
    return fr(np.concatenate(V)), np.concatenate(F)
