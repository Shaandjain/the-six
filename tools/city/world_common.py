"""Shared by the world-data compiler (graph, global, props, pack_city): stage paths, curves for driving paths, height of the finished ground, buildings in plan."""

import collections, glob, json, math, os, pickle, sys, time
import numpy as np, shapely
from scipy.spatial import cKDTree
import config as c
from config import *
from net import Net, cum, at, tangents, right, resample, smooth, seg_len

WORLD = f'{STAGE}/world'
os.makedirs(WORLD, exist_ok=True)


# ------------------------------------------------------------------------------------------------ polylines, always
# [n, 2] xz or [n, 3] xz + y
def unit(v):
    return (
        v / np.maximum(np.hypot(*np.asarray(v).T[:2]), 1e-9).reshape(-1, 1)
        if np.ndim(v) > 1
        else v / max(math.hypot(*v[:2]), 1e-9)
    )


def rot(d):
    return np.array([-d[1], d[0]])  # right of heading d


def cross(a, b):
    return a[0] * b[1] - a[1] * b[0]  # > 0: b points to the right of a


def yaw_of(d):
    return math.atan2(-d[0], -d[1])  # yaw 0 faces -z, positive turns left


def heading(yaw):
    return np.array([-math.sin(yaw), -math.cos(yaw)])


def angle(a, b):
    return math.atan2(cross(a, b), a[0] * b[0] + a[1] * b[1])  # signed turn from a to b, positive = right


def ease(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def cut(p, s0, s1, S=None):
    """Part of polyline p between arc lengths s0 < s1."""
    S = cum(p) if S is None else S
    k = (S > s0 + 0.05) & (S < s1 - 0.05)
    return np.r_[at(p, [s0], S), p[k], at(p, [s1], S)]


def simplify(p, tol=0.02, gap=20.0):
    """Fewest vertices of a dense polyline [n, 3] that keep it within tol, spacing at most gap."""
    n = len(p)
    if n < 3:
        return p
    keep = np.zeros(n, bool)
    keep[[0, -1]] = True
    todo = [(0, n - 1)]
    while todo:
        a, b = todo.pop()
        if b - a < 2:
            continue
        d = p[b] - p[a]
        L = math.sqrt(d @ d)
        q = p[a + 1 : b] - p[a]
        t = q @ d / max(L * L, 1e-9)
        e = q - t[:, None] * d
        e = (e * e).sum(1)
        i = int(e.argmax())
        far = L > gap
        if e[i] > tol * tol or far:
            i = a + 1 + (i if e[i] > tol * tol else int(np.abs(t - 0.5).argmin()))
            keep[i] = True
            todo += [(a, i), (i, b)]
    return p[keep]


def tidy(p, R=5.0):
    """Lane polyline [n, 3] without the jitter of its construction: no points right behind its ends or on top of each other, sharp corners of laneways rounded to what a car can steer."""
    S = cum(p)
    L = S[-1]
    if L < 2.5 or len(p) < 3:
        return p[[0, -1]]
    keep = [0]
    for i in range(1, len(p) - 1):
        if S[i] > 1.0 and S[i] < L - 1.0 and S[i] - S[keep[-1]] > 0.5:
            keep.append(i)
    p = p[keep + [len(p) - 1]]
    d = np.diff(p[:, :2], axis=0)
    a = np.arctan2(d[:, 1], d[:, 0])
    th = np.abs((np.diff(a) + np.pi) % (2 * np.pi) - np.pi)
    if not len(th) or th.max() < 0.35:
        return p
    q = simplify(p, 0.12, 1e9)
    d = np.diff(q[:, :2], axis=0)
    l = np.hypot(*d.T)
    out = [q[:1]]
    for i in range(1, len(q) - 1):
        u, v = d[i - 1] / l[i - 1], d[i] / l[i]
        th = abs(angle(u, v))
        t = min(R * math.tan(min(th, 2.6) / 2), 0.47 * l[i - 1], 0.47 * l[i])
        if th < 0.2 or t < 0.2:
            out.append(q[i : i + 1])
            continue
        w = np.linspace(0, 1, max(3, math.ceil(th / 0.16) + 1))[:, None]
        A, B = q[i, :2] - u * t, q[i, :2] + v * t
        out.append(np.c_[(1 - w) ** 2 * A + 2 * (1 - w) * w * q[i, :2] + w * w * B, np.full(len(w), q[i, 2])])
    q = shapely.get_coordinates(shapely.segmentize(shapely.LineString(np.concatenate([*out, q[-1:]])[:, :2]), 18.0))
    q = np.c_[q, np.zeros(len(q))]
    line = shapely.LineString(p[:, :2])
    q[:, 2] = np.interp(shapely.line_locate_point(line, shapely.points(q[:, :2])), cum(p), p[:, 2])
    return q


# ------------------------------------------------------------------------------------------------ driving curves
_u = np.linspace(0, 1, 97)


def _bend(a=0.35):
    """Unit-length curve family: curvature ramps up over the share a of the length, holds, ramps down, the way a driver turns the wheel."""
    k = np.clip(np.minimum(_u, 1 - _u) / a, 0, 1)
    h = np.r_[0, np.cumsum((k[1:] + k[:-1]) / 2)] / 96
    return h / h[-1], float(k.max() / (h[-1]))


_H, _KMAX = _bend()


def bend(theta):
    """Curve that turns by theta (positive = right) from heading (1, 0), unit length -> points, distance start to the crossing of the end tangents."""
    a = _H * theta
    m = (a[1:] + a[:-1]) / 2
    q = np.c_[np.r_[0, np.cumsum(np.cos(m))], np.r_[0, np.cumsum(np.sin(m))]] / 96
    return q, q[-1, 0] - q[-1, 1] / math.tan(theta)


def hermite(p0, h0, p1, h1, k=0.42, step=1.5):
    """Bezier between two poses, for gentle shifts and as the fallback of turns."""
    L = math.hypot(*(p1 - p0))
    a, b = p0 + h0 * L * k, p1 - h1 * L * k
    t = np.linspace(0, 1, max(4, math.ceil(L / step) + 1))[:, None]
    return (1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t * t * b + t**3 * p1


def turn(p0, h0, p1, h1, step=1.0):
    """Path from pose to pose for a car or a bicycle. -> xz [n, 2], tightest radius"""
    q, R = corner(p0, h0, p1, h1, step)
    if R > 2.8 or abs(angle(h0, h1)) < 0.5:
        return q, R
    a = arcs(p0, h0, p1, h1, 3.0)
    return (
        (a, 3.0) if cum(a)[-1] < 1.5 * math.hypot(*(p1 - p0)) + 4 else (q, R)
    )  # the lanes meet too close to the corner: swing out first


def corner(p0, h0, p1, h1, step=1.0):
    """The usual turn: straight on, one smooth bend, straight out."""
    th = angle(h0, h1)
    d = p1 - p0
    den = cross(h0, h1)
    if abs(th) > 0.2 and abs(th) < 2.75:
        d0, d1 = cross(d, h1) / den, cross(h0, d) / den  # p0 + d0 h0 = p1 - d1 h1
        if min(d0, d1) > 2.5:
            q, T = bend(th)
            T = max(T, 1e-6)
            t = min(d0, d1)
            s = t / T
            R = np.array([h0, rot(h0)])
            m = max(5, math.ceil(s / step), math.ceil(abs(th) / 0.08))
            i = np.linspace(0, 96, m + 1).round().astype(int)
            q = p0 + h0 * (d0 - t) + q[i] * s @ R
            out = [q]
            if d0 - t > 0.3:
                out.insert(0, np.linspace(p0, q[0], max(2, math.ceil((d0 - t) / 4) + 1))[:-1])
            if d1 - t > 0.3:
                out.append(np.linspace(q[-1], p1, max(2, math.ceil((d1 - t) / 4) + 1))[1:])
            R = s / (_KMAX * abs(th))
            best = np.concatenate(out), R
            best[0][0], best[0][-1] = p0, p1
            if R < 9:  # tight corner: use the whole length, starting early or running wide
                X = p0 + h0 * d0
                u = np.linspace(0, 1, max(6, math.ceil((d0 + d1) / step) + 1, math.ceil(abs(th) / 0.05)))[:, None]
                for f in (0.5, 0.6, 0.7, 0.8):
                    a, b = p0 + (X - p0) * f, p1 + (X - p1) * f
                    q = (1 - u) ** 3 * p0 + 3 * (1 - u) ** 2 * u * a + 3 * (1 - u) * u * u * b + u**3 * p1
                    r = radius(q)
                    best = max(best, (q, r), key=lambda w: w[1])
            return best
    if abs(th) >= 2.75:
        return uturn(p0, h0, p1, h1)
    q = hermite(p0, h0, p1, h1, 0.42 if abs(th) < 0.2 else 0.36, min(step, 0.1 * math.hypot(*d) / max(abs(th), 0.1)))
    return q, radius(q)


def uturn(p0, h0, p1, h1, least=3.6):
    """Half circle between opposite headings; when the lanes are close together the bulb of a car that swings out first, of radius `least`. -> xz [n, 2], radius"""
    R = min(max(abs(float((p1 - p0) @ rot(h0))) / 2, least), 7.0)
    return arcs(p0, h0, p1, h1, R), R


def arcs(p0, h0, p1, h1, R):
    """Shortest way from pose to pose made of arcs of radius R and straight lines (Dubins). A sign +1 turns right, about a centre to the right."""
    a0, a1 = math.atan2(h0[1], h0[0]), math.atan2(h1[1], h1[0])
    W = []
    by = lambda a, b, s: t if (t := (b - a) * s % (2 * math.pi)) < 6.2831 else 0.0
    dirn = lambda w: math.atan2(-w[0], w[1])  # dirn: heading whose right-hand side is w
    for s in (1, -1):
        A = p0 + rot(h0) * s * R
        B = p1 + rot(h1) * s * R
        d = B - A
        L = math.hypot(*d)
        f = math.atan2(d[1], d[0])
        W.append((L + R * (by(a0, f, s) + by(f, a1, s)), (A, s, a0, f), (B, s, f, a1)))
        if 1e-6 < L < 4 * R:
            for k in (1, -1):
                M = (A + B) / 2 + rot(d / L) * k * math.sqrt(4 * R * R - L * L / 4)
                f, g = dirn((A - M) * s), dirn((B - M) * s)
                W.append(
                    (R * (by(a0, f, s) + by(f, g, -s) + by(g, a1, s)), (A, s, a0, f), (M, -s, f, g), (B, s, g, a1))
                )
        B = p1 - rot(h1) * s * R
        d = B - A
        L = math.hypot(*d)
        if L > 2 * R:
            t = math.asin(2 * R / L)
            f = math.atan2(d[1], d[0]) + s * t
            W.append((L * math.cos(t) + R * (by(a0, f, s) + by(f, a1, -s)), (A, s, a0, f), (B, -s, f, a1)))
    out = [p0[None]]
    for c_, s, a, b in min(W, key=lambda w: w[0])[1:]:
        t = by(a, b, s)
        a = a + s * np.linspace(0, t, max(2, math.ceil(t / 0.12) + 1))
        out.append(c_ - s * R * np.c_[-np.sin(a), np.cos(a)]) if t > 1e-3 else None
    return np.concatenate([*out, p1[None]])


def radius(p):
    """Tightest radius of a sampled curve, from headings half a sample apart."""
    if len(p) < 3:
        return 1e4
    d = np.diff(p[:, :2], axis=0)
    L = np.hypot(*d.T)
    a = np.unwrap(np.arctan2(d[:, 1], d[:, 0]))
    k = np.abs(np.diff(a)) / np.maximum((L[1:] + L[:-1]) / 2, 0.05)
    return float(1 / max(k.max(), 1e-4))


# ------------------------------------------------------------------------------------------------ large areas
def shred(g, size=96.0):
    """Cut a huge polygon into small pieces, so that an index over them answers questions fast."""
    out, todo = [], [g]
    while todo:
        g = todo.pop()
        if g.is_empty:
            continue
        x0, z0, x1, z1 = g.bounds
        if max(x1 - x0, z1 - z0) <= size:
            out.append(g)
            continue
        m = ((x0 + x1) / 2, (z0 + z1) / 2)
        todo += (
            [
                shapely.clip_by_rect(g, x0 - 1, z0 - 1, m[0], z1 + 1),
                shapely.clip_by_rect(g, m[0], z0 - 1, x1 + 1, z1 + 1),
            ]
            if x1 - x0 > z1 - z0
            else [
                shapely.clip_by_rect(g, x0 - 1, z0 - 1, x1 + 1, m[1]),
                shapely.clip_by_rect(g, x0 - 1, m[1], x1 + 1, z1 + 1),
            ]
        )
    return np.array(out, dtype=object)


class Area:
    """A large region, e.g. the pavement of the whole city, for many small questions."""

    def __init__(s, g):
        s.q = shred(g) if not isinstance(g, np.ndarray) else g
        s.tree = shapely.STRtree(s.q)

    def has(s, x, z):
        i, _ = s.tree.query(shapely.points(x, z), predicate='intersects')
        k = np.zeros(np.size(x), bool)
        k[i] = True
        return k

    def length(s, g):
        """Metres of each line that lie inside."""
        g = np.atleast_1d(g)
        i, j = s.tree.query(g, predicate='intersects')
        return (
            np.bincount(i, shapely.length(shapely.intersection(g[i], s.q[j])), len(g)) if len(i) else np.zeros(len(g))
        )


def rim_row(q, W, inner):
    """Streets end at the edge of the map behind a row of concrete. q = centreline [n, 2] from the edge inwards, W = width, inner = play area less 1.8 m -> metres along q to the first place where the whole row stands inside."""
    S = cum(q)
    for s in np.arange(4.0, min(20.0, S[-1] * 0.6), 0.5):
        g = at(q, [s - 0.5, s + 0.5], S)
        o = rot(unit(g[1] - g[0])) * (W / 2 + 1.5)
        m = g.mean(0)
        if shapely.contains(inner, shapely.LineString([m - o, m + o])):
            return float(s)
    return min(4.0, float(S[-1]) * 0.4)


# ------------------------------------------------------------------------------------------------ places by name
def crossing(n, a, b, k=0):
    """Centre (x, z) of the k-th intersection (west to east, then north to south) of two streets given by name or unambiguous prefix ('Queen', 'Spadina')."""
    ends = [], []
    for q, v in zip((a, b), ends):
        [
            v.extend((n.edge_a[i], n.edge_b[i]))
            for i, e in enumerate(n.edges)
            if e.cls <= C_LOCAL and e.name.lower().startswith(q.lower())
        ]
    cl = lambda i: int(n.node_cluster[i]) if n.node_cluster[i] >= 0 else -1 - int(i)
    G = {}
    A = {cl(i) for i in ends[0]}
    B = {cl(i) for i in ends[1]}
    for v in ends:
        for i in v:
            if cl(i) in A & B:
                G.setdefault(cl(i), set()).add(int(i))
    P = sorted(tuple(np.mean([n.node_pos[i][[0, 2]] for i in v], 0)) for v in G.values())
    if not P:
        raise KeyError(f'{a} does not meet {b}')
    return np.array(P[k])


# ------------------------------------------------------------------------------------------------ painted lines
class Plan:
    """What ground_plan.py (roads module) paints: pavement outline S, and per net edge its stop bars and crosswalks, so that cars and people use the lines one can see."""

    def __init__(s, n):
        d = pickle.load(open(f'{ROADS_DIR}/plan.pkl', 'rb'))
        s.S, s.slab = d['S'], d['slab']
        key = lambda q: tuple(np.round(q[[0, -1]].ravel()).astype(int))
        at_ = {key(e.xz): e.id for e in n.edges if e.cls <= C_LOCAL}
        ids = [
            at_.get(key(q[2]), -1 - i) for i, q in enumerate(d['streets'])
        ]  # by position: the network may have been renumbered since
        s.missing = sum(i < 0 for i in ids)
        s.length = {i: float(q[1][-1]) for i, q in zip(ids, d['streets'])}
        s.half = {i: (q[1], q[4]) for i, q in zip(ids, d['streets'])}
        s.trim = {i: (float(q[5]), float(q[6])) for i, q in zip(ids, d['streets'])}
        s.bars = {i: q[2:4] for i, q in zip(ids, d['paint'])}
        s.cross = collections.defaultdict(list)
        for x in d['cross']:
            x = {**x, 'edge': ids[x['street']]}
            s.cross[x['edge']].append(x)
        ring = np.array([r for g in shapely.get_parts(s.S) for r in (g.exterior, *g.interiors)], dtype=object)
        lines = shapely.linestrings(
            np.concatenate([q[2] for q in d['streets']]),
            indices=np.repeat(np.arange(len(ids)), [len(q[2]) for q in d['streets']]),
        )
        s.lines, s.ids = lines, np.array(ids)
        s.drives = collections.defaultdict(list)
        cuts = [q for q in d['cuts'] if q[6] == 'drive']
        p = shapely.line_interpolate_point(ring[[q[0] for q in cuts]], [q[1] for q in cuts])
        k = shapely.STRtree(lines).nearest(p)
        u = shapely.line_locate_point(lines[k], p)
        a, b = (
            shapely.get_coordinates(shapely.line_interpolate_point(lines[k], np.maximum(u + o, 0))) for o in (-0.5, 0.5)
        )
        side = np.sign((b - a)[:, 0] * (shapely.get_y(p) - a[:, 1]) - (b - a)[:, 1] * (shapely.get_x(p) - a[:, 0]))
        for q, i, v, g in zip(cuts, k, u, side):
            s.drives[ids[i]].append(
                (float(v), int(g), q[2])
            )  # curb cuts of drives: arc length, side (+1 right), half width

    def bar(s, e, end):
        """Distance of the stop bar from one end of net edge e, None without one."""
        b = s.bars.get(e, (None, None))[end]
        return None if b is None else float(b) if end == 0 else s.length[e] - float(b)

    def crossing(s, e, u, reach):
        """Crosswalk on edge e nearest to arc length u; painted ones first."""
        q = [x for x in s.cross.get(e, ()) if abs(x['u'] - u) < reach]
        return min(q, key=lambda x: (x['kind'] == 'none', abs(x['u'] - u)), default=None)


# ------------------------------------------------------------------------------------------------ height of the
# finished meshes
def load(f):
    """Arrays of a stage file, {} when it does not exist. A file that somebody is writing right now is tried again."""
    for k in range(5):
        if not os.path.exists(f):
            return {}
        try:
            return dict(np.load(f))
        except Exception:
            time.sleep(1.5 * k + 0.5)
    raise RuntimeError(f'cannot read {f}')


FLOOR = [MATS[k] for k in ('sidewalk', 'curb', 'concrete_road')]


def carries(q, t):
    """Which triangles t of a deck mesh q [n, 8] hold a car or a person: the roadway, and the sidewalks, medians and tram beds beside it, which the roads module leaves without a road class."""
    p = np.ascontiguousarray(q[:, :3]).view(np.float32).reshape(-1, 3).astype(np.float64)[t]
    g = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    return ((q[t[:, 0], 7] >> 8) & 255 < 9) | np.isin(q[t[:, 0], 6], FLOOR) & (
        g[:, 1] > 0.8 * np.linalg.norm(g, axis=1)
    )


class Drape:
    """What lies under any point: height, material and road class of the ground and of the decks one can stand on in .cache/stage/tiles. keep = remember that many tiles."""

    def __init__(s, cell=4.0, keep=1000):
        s.cell, s.keep, s.tiles = cell, keep, {}

    def _tile(s, ix, iz, d=None):
        if (ix, iz) in s.tiles:
            return s.tiles[ix, iz]
        d = load(f'{TILES_DIR}/{ix}_{iz}.ground.npz') if d is None else d
        r = None
        if 'gv' in d:
            P, W = [np.zeros((0, 3, 3))], [np.zeros((0, 2), np.uint32)]
            for v, i in (('gv', 'gi'), ('dv', 'di')):
                if v not in d or not d[v].size:
                    continue
                q = d[v].reshape(-1, 8)
                t = d[i].reshape(-1, 3).astype(np.int64)
                w = q[t[:, 0]][:, 6:8]
                if v == 'dv':
                    k = carries(q, t)
                    t, w = t[k], w[k]
                P.append(np.ascontiguousarray(q[:, :3]).view(np.float32).reshape(-1, 3).astype(np.float64)[t])
                W.append(w | np.array([0, (v == 'dv') << 31], np.uint32))
            P, W = np.concatenate(P), np.concatenate(W)
            a, b = P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]
            den = a[:, 0] * b[:, 2] - a[:, 2] * b[:, 0]
            k = np.abs(den) > 1e-6
            P, a, b, den, W = P[k], a[k], b[k], den[k], W[k]
            m = s.cell
            N = int(TILE / m)
            o = np.array([ix * TILE, iz * TILE])
            lo = np.clip(np.floor((P[:, :, [0, 2]].min(1) - o) / m - 1e-6).astype(int), 0, N - 1)
            hi = np.clip(np.floor((P[:, :, [0, 2]].max(1) - o) / m + 1e-6).astype(int), 0, N - 1)
            w = hi - lo + 1
            cnt = w[:, 0] * w[:, 1]
            tri = np.repeat(np.arange(len(P)), cnt)
            e = np.arange(cnt.sum()) - np.repeat(np.r_[0, np.cumsum(cnt)[:-1]], cnt) if len(P) else np.zeros(0, int)
            cx = lo[tri, 0] + e % w[tri, 0]
            cz = lo[tri, 1] + e // w[tri, 0]
            key = cz * N + cx
            q = np.argsort(key, kind='stable')
            r = (P[:, 0], a, b, den, tri[q], np.searchsorted(key[q], np.arange(N * N + 1)), N, W)
        if len(s.tiles) >= s.keep:
            s.tiles.pop(next(iter(s.tiles)))
        s.tiles[ix, iz] = r
        return r

    def look(s, x, z, near=1e4, reach=1e9):
        """-> height of the surface closest to height `near` (NaN: nothing within reach), material, class, 'is a deck'. The default asks for the topmost one."""
        x, z = np.asarray(x, float).ravel(), np.asarray(z, float).ravel()
        near = np.broadcast_to(np.asarray(near, float), x.shape)
        y = np.full(len(x), np.nan)
        word = np.zeros((len(x), 2), np.uint32)
        ix, iz = np.floor(x / TILE).astype(int), np.floor(z / TILE).astype(int)
        for key in {(int(a), int(b)) for a, b in zip(ix, iz)}:
            t = s._tile(*key)
            if t is None:
                continue
            P, a, b, den, tri, at_, N, W = t
            k = np.flatnonzero((ix == key[0]) & (iz == key[1]))
            u, v = x[k], z[k]
            cell = np.clip(((v - key[1] * TILE) / s.cell).astype(int), 0, N - 1) * N + np.clip(
                ((u - key[0] * TILE) / s.cell).astype(int), 0, N - 1
            )
            c0, c1 = at_[cell], at_[cell + 1]
            cnt = c1 - c0
            o = np.repeat(np.arange(len(k)), cnt)
            j = (
                tri[np.arange(cnt.sum()) - np.repeat(np.r_[0, np.cumsum(cnt)[:-1]], cnt) + np.repeat(c0, cnt)]
                if cnt.sum()
                else np.zeros(0, int)
            )
            dx, dz = u[o] - P[j, 0], v[o] - P[j, 2]
            s1 = (dx * b[j, 2] - dz * b[j, 0]) / den[j]
            s2 = (a[j, 0] * dz - a[j, 2] * dx) / den[j]
            ok = (s1 > -1e-4) & (s2 > -1e-4) & (s1 + s2 < 1.0001)
            o, j = o[ok], j[ok]
            h = P[j, 1] + a[j, 1] * s1[ok] + b[j, 1] * s2[ok]
            e = np.abs(h - near[k][o])
            q = np.lexsort((e, o))
            o, j, h, e = o[q], j[q], h[q], e[q]
            f = np.r_[True, o[1:] != o[:-1]] if len(o) else np.zeros(0, bool)
            f &= e < reach
            y[k[o[f]]] = h[f]
            word[k[o[f]]] = W[j[f]]
        return y, word[:, 0].astype(int), ((word[:, 1] >> 8) & 255).astype(int), word[:, 1] >> 31 > 0

    def __call__(s, x, z, near, reach=2.5):
        return s.look(x, z, near, reach)[0]


# ------------------------------------------------------------------------------------------------ buildings in plan
def footprints():
    """City massing -> shapely polygons of every building as seen from above, one per building part, for 'is this inside a wall' tests. Cached."""
    f = f'{WORLD}/footprints.npz'
    src = sorted(glob.glob(f'{STAGE}/mp/*.npz'))
    if not os.path.exists(f) or os.path.getmtime(f) < max(os.path.getmtime(p) for p in src):
        X, N, Y = [], [], []
        for p in src:
            d = np.load(p)
            v, fs, fh, fb = d['v'].astype(np.float64), d['fs'], d['fh'], d['fb']
            n = np.diff(fs)
            o = np.repeat(np.arange(len(n)), n)
            nx = np.r_[1 : len(v) + 1]
            nx[fs[1:] - 1] = fs[:-1]
            up = np.bincount(o, v[:, 2] * v[nx, 0] - v[:, 0] * v[nx, 2], len(n)) / 2
            k = np.flatnonzero((np.abs(up) > 0.05) & (fh == 0))
            q = (
                shapely.polygons([shapely.linearrings(v[fs[i] : fs[i + 1]][:, [0, 2]]) for i in k])
                if len(k)
                else np.zeros(0, object)
            )
            q = shapely.make_valid(q)
            b = fb[k]
            lo = np.full(fb.max() + 1, 1e9)
            np.minimum.at(lo, fb[o], v[:, 1])
            for i in np.unique(b):
                X.append(shapely.to_wkb(shapely.union_all(q[b == i], grid_size=0.01).simplify(0.05)))
                Y.append(lo[i] - Y0)
        np.savez_compressed(f, wkb=np.frombuffer(b''.join(X), np.uint8), n=np.array([len(x) for x in X]), y=np.array(Y))
    d = np.load(f)
    w = d['wkb'].tobytes()
    e = np.r_[0, np.cumsum(d['n'])]
    return shapely.from_wkb([w[a:b] for a, b in zip(e, e[1:])]), d['y']
