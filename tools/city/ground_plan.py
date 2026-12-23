"""Streets in plan, for the whole region at once: pavement with corner fillets, street bodies between intersections, crosswalks, stop lines, curb cuts, sidewalks, land cover.
  ground_plan.py  -> .cache/stage/roads/plan.pkl     S pavement, streets (edge id, arc lengths, centreline, normals, half widths, trims), cross(walks), paint (lane lines from, to, stop bars), cuts, slab
Every polygon is made once here, so neighbouring tiles always see the same lines."""

import collections, math, pickle, sys, time
import numpy as np, shapely
from scipy.spatial import cKDTree
import config as c
from config import *
from net import Net, at, cum, right, tangents
from terrain import Field, crown
import decks

TAPER = 45.0  # length over which a change of width at a merge is spread
RADIUS = {
    C_MOTORWAY: 12.0,
    C_RAMP: 9.0,
    C_PRIMARY: 8.0,
    C_SECONDARY: 7.5,
    C_TERTIARY: 6.5,
    C_LOCAL: 5.0,
}  # curb return radius a street would like
MEDIAN, BARRIER = 6.0, 0.6  # expressway medians up to this width are paved around a barrier, width of the barrier


class Street:
    """One street edge with its own arc-length frame. sheet 0 lies on the ground, 1, 2, .. are decks (decks.py)."""

    __slots__ = (
        'e',
        'id',
        'xz',
        'S',
        'L',
        'n',
        'hw',
        'hs',
        'ta',
        'tb',
        'line',
        'stations',
        'sheet',
        'ext',
        'low',
        'open',
    )

    def __init__(s, e):
        s.e = e
        s.id = e.id
        s.sheet = 0
        s.xz = e.xz
        s.S = cum(s.xz)
        s.L = float(s.S[-1])
        s.n = right(tangents(s.xz))
        s.hw = e.width / 2
        s.hs = np.full(len(s.S), s.hw)
        s.ta = s.tb = 0.0
        s.line = shapely.LineString(s.xz)

    def frame(s, u):
        """Centre and unit right-hand normal at arc lengths u."""
        q = at(np.c_[s.xz, s.n], u, s.S)
        m = q[:, 2:]
        return q[:, :2], m / np.maximum(np.hypot(*m.T), 1e-9)[:, None]

    def half(s, u):
        return np.interp(u, s.S, s.hs)

    def level(s, u):
        return np.interp(u, s.S, s.e.y)  # road surface on the centreline

    def cut(s, u0, u1):
        return np.unique(np.r_[u0, s.S[(s.S > u0 + 0.05) & (s.S < u1 - 0.05)], u1])

    def band(s, u0, u1, x0, x1):
        """Ring between lateral offsets x0 < x1 (numbers or functions of arc length) from u0 to u1."""
        u = s.cut(u0, u1)
        p, m = s.frame(u)
        f = lambda x: np.reshape(x(u) if callable(x) else np.full(len(u), x), (-1, 1))
        return np.r_[p + m * f(x0), (p + m * f(x1))[::-1]]

    def strip(s, u0, u1, grow=0.0):
        return s.band(u0, u1, lambda u: -s.half(u) - grow, lambda u: s.half(u) + grow)


def solid(rings):
    """Rings -> valid polygons (tight bends can fold a strip over itself)."""
    g = np.array([shapely.Polygon(r) for r in rings], dtype=object)
    bad = ~shapely.is_valid(g)
    g[bad] = shapely.buffer(shapely.make_valid(g[bad]), 0)
    return g


def ground_streets(edges):
    return [Street(e) for e in edges if e.cls <= C_LOCAL and not e.deck]


def legs_of(streets):
    """node -> [(street, end)] with end 0 at a, 1 at b."""
    L = collections.defaultdict(list)
    for s in streets:
        L[s.e.a].append((s, 0))
        L[s.e.b].append((s, 1))
    return L


def tapers(n, legs):
    """Where a street only changes its width (joint of two edges, or a side street comes in) both parts run into each other over some metres, with a common cross-section."""
    for v, l in legs.items():
        if len(l) < 2 or max(s.e.cls for s, _ in l) <= C_RAMP:
            continue
        out = lambda s, k: (
            s.n[-1 if k else 0] * (1 if k else -1)
        )  # normal at the node, turned as if every leg arrived there
        for i, (a, p) in enumerate(l):
            for b, q in l[:i]:
                if (
                    a is b
                    or len(l) > 2
                    and (
                        a.e.name != b.e.name
                        or not a.e.name
                        or a.e.oneway != b.e.oneway
                        or out(a, p) @ out(b, q) > -0.97
                    )
                ):
                    continue
                w = (a.hw + b.hw) / 2
                ta, tb = out(a, p), -out(b, q)
                if ta @ tb < 0.5:
                    continue
                m = ta + tb
                m /= np.hypot(*m) * (ta @ (m / np.hypot(*m)))
                a.n[-1 if p else 0], b.n[-1 if q else 0] = m * (1 if p else -1), m * (-1 if q else 1)
                for s, k in ((a, p), (b, q)):
                    reach = min(max(10.0, 9 * abs(w - s.hw)), s.L * 0.5)
                    u = s.L - s.S if k else s.S
                    t = np.clip(1 - u / reach, 0, 1)
                    s.hs = s.hs + (w - s.hw) * t * t * (3 - 2 * t)


def corners(n, legs):
    """Curb returns. -> [(fillet polygon, sheet)] and the trimmed street ends (s.ta, s.tb): where the body of the street ends and the intersection begins."""
    I, J, R, V, near = [], [], [], [], {}
    for v, l in legs.items():
        l = [(s, k) for s, k in l]
        if len(l) < 2:
            continue
        D = []
        for s, k in l:
            p = s.frame(np.array([s.L, max(s.L - 9, 0)] if k else [0, min(9, s.L)]))[0]
            d = p[1] - p[0]
            D.append(d / max(np.hypot(*d), 1e-6))
        near[v] = (l, D)
        a = [math.atan2(d[1], d[0]) for d in D]
        o = np.argsort(a)
        for x, y in zip(o, np.roll(o, -1)):
            ang = (a[y] - a[x]) % (2 * math.pi)
            if len(l) == 2 and x > y and abs(ang - math.pi) < 0.3 or ang > math.radians(172) or x == y:
                continue
            s, t = l[x][0], l[y][0]
            short = min(s.L if deg0(n, s) else 99, t.L if deg0(n, t) else 99)
            r = min(RADIUS.get(s.e.cls, 3.0), RADIUS.get(t.e.cls, 3.0)) + 0.5
            if ang < math.radians(38):
                r = 1.2
            elif short < 32 and (s.e.pair >= 0 or t.e.pair >= 0):
                r = 1.0  # nose of a median
            I.append((v, x))
            J.append((v, y))
            R.append(r)
            V.append(v)
    key = {}
    P = []
    for v, (l, D) in near.items():
        for x, (s, k) in enumerate(l):
            key[v, x] = len(P)
            m = min(s.L, 48.0 if s.e.cls > C_RAMP else 170.0)
            P.append(s.strip(s.L - m, s.L) if k else s.strip(0, m))
    P = solid(P)
    own = P.copy()
    for v, (
        l,
        D,
    ) in near.items():  # a short leg runs on through the next intersection, so its corners get their full radius
        for x, (s, k) in enumerate(l):
            if s.L > 30:
                continue
            w = s.e.a if k else s.e.b
            m, d = near.get(w, ([], []))
            y = [q for q, (t, j) in enumerate(m) if t is s and j != k]
            if y:
                best = [q for q in range(len(m)) if q != y[0] and d[q] @ d[y[0]] < -0.9]
                P[key[v, x]] = shapely.union_all([own[key[v, x]], *[own[key[w, q]] for q in best]])
    i, j = np.array([key[q] for q in I]), np.array([key[q] for q in J])
    R = np.array(R)
    U = shapely.union(P[i], P[j])
    C = shapely.buffer(shapely.buffer(U, R, quad_segs=8), -R, quad_segs=8)
    F = shapely.difference(C, shapely.buffer(U, 0.002))
    parts, idx = shapely.get_parts(F, return_index=True)
    pos = n.node_pos[np.array(V)[idx]][:, [0, 2]]
    ok = (shapely.area(parts) > 0.02) & (shapely.distance(parts, shapely.points(pos)) < 40)
    parts, idx = parts[ok], idx[ok]
    fil = collections.defaultdict(list)
    for g, q in zip(parts, idx):
        fil[V[q]].append((g, I[q][1], J[q][1]))
    # trims
    for v, (l, D) in near.items():
        if len(l) == 2 and len(l[0][0].line.coords) and D[0] @ D[1] < -0.9 and not fil.get(v):
            continue  # a joint, not an intersection
        k = len(l)
        thru = set()
        for x in range(k):
            for y in range(x):
                if (
                    D[x] @ D[y] < -0.94
                    and all(abs(D[z] @ D[x]) > 0.82 for z in range(k) if z not in (x, y))
                    and max(l[x][0].e.cls, l[y][0].e.cls) <= min(l[z][0].e.cls for z in range(k))
                ):
                    thru |= {x, y}  # a merge or a split: the main road runs on
        poly = [own[key[v, x]] for x in range(k)]
        for x, (s, end) in enumerate(l):
            if x in thru:
                continue
            g = [
                q
                for q in shapely.get_parts(
                    shapely.intersection(poly[x], np.array([poly[y] for y in range(k) if y != x], dtype=object))
                )
                if q.geom_type == 'Polygon'
            ]
            pts = [shapely.get_coordinates(g)] if g else []
            for f, a, b in fil.get(v, ()):
                if x in (a, b):
                    q = shapely.get_coordinates(f)
                    pts.append(q[shapely.distance(shapely.points(q), poly[x]) < 0.02])
            pts = np.concatenate(pts) if pts else np.zeros((0, 2))
            if not len(pts):
                continue
            u = shapely.line_locate_point(s.line, shapely.points(pts))
            t = float((s.L - u).max() if end else u.max()) + 0.1
            if end:
                s.tb = max(s.tb, t)
            else:
                s.ta = max(s.ta, t)
    for v, l in legs.items():  # the piece of a cross street between two carriageways is intersection all through
        for s, k in l:
            if (
                s.L < 32
                and n.node_cluster[s.e.a] == n.node_cluster[s.e.b] >= 0
                and n.node_deg[s.e.a] > 2
                and n.node_deg[s.e.b] > 2
            ):
                s.ta = s.L
                s.tb = 0.0
    throat = []  # a street that splits into two carriageways keeps its width until there is room between them
    for v, (l, D) in near.items():
        for x in range(len(l)):
            for y in range(x):
                (s, a), (t, b) = l[x], l[y]
                back = D[x] + D[y]
                if (
                    a == b
                    or not (s.e.oneway and t.e.oneway and s.e.name)
                    or s.e.name != t.e.name
                    or s.sheet != t.sheet
                    or min(s.e.cls, t.e.cls) <= C_RAMP
                    or D[x] @ D[y] < 0.5
                ):
                    continue
                r = min(((D[z] @ back, z) for z in range(len(l)) if z not in (x, y)), default=(0, 0))
                u = np.arange(0.0, min(s.L, t.L, 40.0), 1.0)
                if r[0] > -1.2 or len(u) < 3:
                    continue
                (p, m), (q, k) = s.frame(s.L - u if a else u), t.frame(t.L - u if b else u)
                gap = np.hypot(*(p - q).T)
                far = np.flatnonzero(gap > s.hw + t.hw + 0.3)
                i = far[0] if len(far) else int(gap.argmax())
                w, e = l[r[1]]
                c0, n0 = w.frame(np.array([w.L if e else 0.0]))
                h = float(w.half(w.L if e else 0.0))
                throat.append(
                    (
                        shapely.convex_hull(
                            shapely.MultiPoint(
                                np.concatenate(
                                    [
                                        c0 - n0 * h,
                                        c0 + n0 * h,
                                        [
                                            p[i] - m[i] * s.hw,
                                            p[i] + m[i] * s.hw,
                                            q[i] - k[i] * t.hw,
                                            q[i] + k[i] * t.hw,
                                        ],
                                    ]
                                )
                            )
                        ),
                        s.sheet,
                    )
                )
                for z, end in ((s, a), (t, b)):
                    if end:
                        z.tb = max(z.tb, u[i] + 0.1)
                    else:
                        z.ta = max(z.ta, u[i] + 0.1)
    for (
        v,
        (l, D),
    ) in (
        near.items()
    ):  # expressways keep their lanes straight; where one side of the road jumps in or out a taper joins the two edges
        if max(s.e.cls for s, _ in l) > C_RAMP or len({s.sheet for s, _ in l}) > 1:
            continue
        z, i = max(l, key=lambda q: q[0].hw)
        (c0,), (n0,) = z.frame(np.array([z.L if i else 0.0]))
        t0 = D[l.index((z, i))]
        for g in (-1, 1):
            E = [
                ((s.frame(np.array([s.L if k else 0.0]))[0][0] - c0) @ n0 * g + s.hw, (D[x] @ t0 < 0), s, k)
                for x, (s, k) in enumerate(l)
            ]
            A, B = (max((e for e in E if e[1] == b), key=lambda e: e[0], default=None) for b in (False, True))
            if not A or not B or not 0.12 < abs(A[0] - B[0]) < 7:
                continue
            lo, hi = sorted((A, B), key=lambda e: e[0])
            _, _, s, k = lo
            T = min(TAPER, s.L * 0.8)
            (p,), (r,) = s.frame(np.array([s.L - T if k else T]))
            q = g * np.sign(r @ n0)
            throat.append(
                (
                    shapely.convex_hull(
                        shapely.MultiPoint(
                            [c0 + n0 * g * (lo[0] - 1), c0 + n0 * g * hi[0], p + r * q * s.hw, p + r * q * (s.hw - 1)]
                        )
                    ),
                    s.sheet,
                )
            )
    leg = lambda q: (near[V[q]][0][I[q][1]][0].sheet, near[V[q]][0][J[q][1]][0].sheet)
    return [(g, a if a == b else 0) for g, (a, b) in zip(parts, map(leg, idx))] + throat


def deg0(n, s):
    return n.node_kind[s.e.a] == 0 and n.node_kind[s.e.b] == 0


def pavement(streets, fillets, tracks):
    """Union of everything cars drive on at ground level, cleaned of slivers and of medians that are too narrow to build."""
    body = solid([s.strip(0, s.L) for s in streets])
    disc = []
    for v, l in legs_of(streets).items():
        if len(l) > 1:
            s, k = min(l, key=lambda q: q[0].hw)
            disc.append(
                shapely.Point(s.xz[-k if k else 0]).buffer(
                    min(q[0].hs[-q[1] if q[1] else 0] for q in l) - 0.02, quad_segs=8
                )
            )
    S = shapely.union_all(np.r_[body, np.array(disc, dtype=object), np.array(fillets, dtype=object)], grid_size=0.001)
    S = shapely.union_all([S, *beside_rails(S, tracks)], grid_size=0.001)
    S = shapely.buffer(shapely.buffer(S, 0.6, quad_segs=6), -0.6, quad_segs=6)
    out = []
    for g in shapely.get_parts(S):
        h = [r for r in g.interiors if not shapely.is_empty(shapely.buffer(shapely.Polygon(r), -0.55))]
        out.append(shapely.Polygon(g.exterior, h))
    return shapely.simplify(shapely.MultiPolygon(out), 0.008)


def medians(streets):
    """The gap between the two carriageways of an expressway is paved, with a concrete barrier in its middle. -> (paved strips, barriers)"""
    fast = [s for s in streets if s.e.cls == C_MOTORWAY and s.e.pair >= 0]
    T = shapely.STRtree([s.line for s in fast])
    fill, mid = [], []
    for s in fast:
        u = s.cut(0.0, s.L)
        p, m = s.frame(u)
        h = s.half(u)
        gap = np.full(len(u), np.nan)
        for q in (fast[i] for i in T.query(s.line.buffer(26)) if fast[i] is not s and fast[i].e.name == s.e.name):
            v = shapely.line_locate_point(q.line, shapely.points(p))
            a, n = q.frame(v)
            d = ((a - p) * m).sum(1)
            k = (np.abs(np.hypot(*(a - p).T) - np.abs(d)) < 1.0) & (d < 0) & ((n * m).sum(1) < -0.9)
            g = -d - h - q.half(v)
            k &= (g > -0.6) & (g < MEDIAN)
            gap[k] = g[k]
        k = np.flatnonzero(np.diff(np.r_[False, np.isfinite(gap), False].astype(int)))
        for i, j in zip(k[::2], k[1::2]):
            if j - i > 1:
                c0, e = (
                    p[i:j] - m[i:j] * (h[i:j] + gap[i:j] / 2)[:, None],
                    m[i:j] * (np.maximum(gap[i:j], 0.1) / 2 + 0.1)[:, None],
                )
                mid.append(shapely.LineString(c0))
                fill.append(np.r_[c0 - e, (c0 + e)[::-1]])
    if not fill:
        return solid(fill), shapely.Polygon()
    wall = shapely.buffer(
        shapely.buffer(
            shapely.union_all(shapely.buffer(mid, BARRIER / 2 + 0.3, cap_style='flat', join_style='mitre')),
            0.5,
            join_style='mitre',
        ),
        -0.8,
        join_style='mitre',
    )
    other = solid(
        [s.strip(0, s.L, 0.4) for s in streets if s.e.cls <= C_RAMP and (s.e.cls == C_RAMP or s.e.pair < 0)]
    )  # a ramp may run between the two sides, and the barrier makes room for it
    return solid(fill), shapely.simplify(
        shapely.buffer(
            shapely.buffer(shapely.difference(wall, shapely.union_all(other)), -0.25, join_style='mitre'),
            0.25,
            join_style='mitre',
        ),
        0.02,
    )


def platforms(n, streets):
    """Streetcar platforms of the network -> [(street, from, to, x0, x1, side where cars pass)] and their polygons, which reach under the sidewalk where they stand at the curb."""
    by = {s.id: i for i, s in enumerate(streets)}
    out = [(by[e], *q) for e, *q in n.meta.get('platforms', ()) if e in by]
    return out, solid(
        [
            streets[i].band(a, b, x0 - 0.6 * (x0 < 0.02 - streets[i].hw), x1 + 0.6 * (x1 > streets[i].hw - 0.02))
            for i, a, b, x0, x1, _ in out
        ]
    )


# ------------------------------------------------------------------------------------------------ crossings
class Curb:
    """The outline of the pavement as one arc-length frame: u along the curb, v = distance from it. Slab joints, curb joints and curb cuts all hang on it."""

    def __init__(s, S):
        R = [r for g in shapely.get_parts(S) for r in (g.exterior, *g.interiors)]
        s.rings = np.array(R, dtype=object)
        s.len = shapely.length(s.rings)
        q = [shapely.get_coordinates(r) for r in R]
        s.a = np.concatenate([p[:-1] for p in q])
        s.b = np.concatenate([p[1:] for p in q])
        s.ring = np.concatenate([np.full(len(p) - 1, i) for i, p in enumerate(q)])
        s.u0 = np.concatenate([cum(p)[:-1] for p in q])
        s.seg = shapely.linestrings(np.stack([s.a, s.b], 1))
        s.tree = shapely.STRtree(s.seg)
        d = s.b - s.a
        s.t = d / np.maximum(np.hypot(*d.T), 1e-9)[:, None]

    def near(s, p):
        """Nearest curb segment per point -> (segment, u, distance)."""
        g = shapely.points(p)
        i = np.full(len(g), -1)
        k, j = s.tree.query_nearest(g, all_matches=False)
        i[k] = j
        return i, s.u0[i] + shapely.line_locate_point(s.seg[i], g), shapely.distance(s.seg[i], g)

    def at(s, ring, u):
        """Points and unit normals (pointing off the road) at arc lengths u of one ring."""
        L = s.len[ring]
        u = np.mod(u, L)
        g = shapely.line_interpolate_point(s.rings[ring], u)
        p = shapely.get_coordinates(g)
        e = 0.2
        d = shapely.get_coordinates(
            shapely.line_interpolate_point(s.rings[ring], np.mod(u + e, L))
        ) - shapely.get_coordinates(shapely.line_interpolate_point(s.rings[ring], np.mod(u - e, L)))
        d /= np.maximum(np.hypot(*d.T), 1e-9)[:, None]
        return p, np.c_[d[:, 1], -d[:, 0]] * s.out(ring)

    def out(s, ring):
        return (
            -1.0 if shapely.is_ccw(s.rings[ring]) else 1.0
        )  # x east, z south: flips the usual handedness, and holes run the other way round


def crossings(n, streets, warp, zone):
    """Crosswalks from OSM, straightened to the street they cross. -> [dict(m middle of the street, d direction, w, kind, street index, u arc length on it)]"""
    lines = np.array([s.line for s in streets], dtype=object)
    T = shapely.STRtree(lines)
    out = []
    lit = {r['cluster'] for r in n.signals if r['cluster'] >= 0}
    for _, t, q, _ in c.ways_in('roads', zone):
        if (
            not (t.get('footway') == 'crossing' or t.get('cycleway') == 'crossing' or t.get('path') == 'crossing')
            or t.get('highway') == 'steps'
            or t.get('tunnel')
            or t.get('bridge', 'no') != 'no'
        ):
            continue
        g = shapely.LineString(warp(q))
        near = T.query(g, predicate='intersects')
        if not len(near):
            continue
        for i in near:
            s = streets[i]
            x = shapely.get_coordinates(shapely.intersection(g, lines[i]))
            if not len(x):
                continue
            u = float(shapely.line_locate_point(lines[i], shapely.Point(x[0])))
            m, r = s.frame(np.array([u]))
            m, r = m[0], r[0]
            e = shapely.get_coordinates(shapely.intersection(g, shapely.Point(m).buffer(max(s.hw, 3.0))))
            d = e[-1] - e[0]
            if np.hypot(*d) < 1:
                continue
            d /= np.hypot(*d)
            d = d * np.sign(d @ r) if d @ r else d
            if d @ r > 0.985:
                d = r  # within 10 degrees of square: painted square
            if d @ r < 0.5:
                continue
            mk = t.get('crossing:markings', '')
            node = min(((u, s.e.a), (s.L - u, s.e.b)))
            sig = node[0] < 40 and n.node_cluster[node[1]] in lit
            kind = {
                'ladder': 'ladder',
                'zebra': 'zebra',
                'zebra:bicolour': 'zebra',
                'lines': 'lines',
                'dashes': 'lines',
                'surface': 'lines',
                'no': 'none',
                'pictograms': 'none',
            }.get(mk) or (
                'none'
                if t.get('crossing') in ('unmarked', 'informal')
                else 'ladder'
                if s.e.cls <= C_SECONDARY and sig
                else 'lines'
                if sig or t.get('crossing') in ('marked', 'zebra', 'traffic_signals', 'uncontrolled')
                else 'none'
            )
            out.append(dict(m=m, d=d, w=3.0, kind=kind, street=i, u=u, sig=sig))
    keep = []
    by = collections.defaultdict(list)  # two traced lines for one crosswalk (foot and bike): the marked one stays
    for x in sorted(out, key=lambda x: x['kind'] == 'none'):
        if all(abs(x['u'] - y['u']) > 4 for y in by[x['street']]):
            keep.append(x)
            by[x['street']].append(x)
    return keep


def reach(cross, curb):
    """Adds p0 and p1, the ends of each crosswalk at the curbs on both sides. The crosswalks of two carriageways without a median between them are one: both records get its ends, the second one is marked `twin`."""

    def ends(M, D):
        i, j = curb.tree.query(shapely.linestrings(np.stack([M - D * 45, M + D * 45], 1)), predicate='intersects')
        a, e, d = curb.a[j] - M[i], curb.b[j] - curb.a[j], D[i]
        det = d[:, 0] * e[:, 1] - d[:, 1] * e[:, 0]
        k = np.abs(det) > 1e-9
        i, t = i[k], ((a[:, 0] * e[:, 1] - a[:, 1] * e[:, 0]) / np.where(k, det, 1))[k]
        lo, hi = np.full(len(M), -99.0), np.full(len(M), 99.0)
        np.maximum.at(lo, i[t < 0], t[t < 0])
        np.minimum.at(hi, i[t >= 0], t[t >= 0])
        return M + D * lo[:, None], M + D * hi[:, None], hi - lo

    if not cross:
        return []
    out = [
        x | dict(p0=a, p1=b, twin=False)
        for x, a, b, L in zip(cross, *ends(np.array([x['m'] for x in cross]), np.array([x['d'] for x in cross])))
        if 3 < L < 48
    ]
    box = np.array(
        [shapely.LineString([x['p0'], x['p1']]).buffer(x['w'] / 2, cap_style='flat') for x in out], dtype=object
    )
    I, J = shapely.STRtree(box).query(box, predicate='intersects')
    both = shapely.area(shapely.intersection(box[I], box[J])) > 0.35 * np.minimum(
        shapely.area(box[I]), shapely.area(box[J])
    )
    for a, b in sorted(zip(I[both], J[both])):
        x, y = out[a], out[b]
        s = np.sign(x['d'] @ y['d'])
        if a >= b or x['twin'] or y['twin'] or x['street'] == y['street'] or abs(x['d'] @ y['d']) < 0.94:
            continue
        e = y['m'] - x['m']
        L = np.hypot(*e)
        d = e / L * np.sign(e @ x['d']) if L > 4 and abs(e @ x['d']) > 0.9 * L else x['d']
        (p,), (q,), (L,) = ends(
            (x['m'] + y['m'])[None] / 2, d[None]
        )  # one straight line through the middle of both halves
        if not 3 < L < 48:
            continue
        x.update(p0=p, p1=q, d=d)
        y.update(twin=True, p0=p if s > 0 else q, p1=q if s > 0 else p, d=d * s)
        if x['kind'] == 'none':
            x['kind'] = y['kind']
    return out


def openings(S, cross, slab, H):
    """Crosswalks run through medians and streetcar reserves at road level, unless the roads on both sides lie at different heights, and no short nose is left between them and the cross street. -> what the pavement gains, as polygons"""
    hole = [shapely.Polygon(r) for g in shapely.get_parts(S) for r in g.interiors]
    hole = [g for g in hole if shapely.buffer(g, -9.0).is_empty]
    T = shapely.STRtree(hole)
    cut = collections.defaultdict(list)
    add = []
    tip = [(p, o, x) for x in cross for p, o in ((x['p0'], -x['d']), (x['p1'], x['d']))]
    P = np.array([p for p, _, _ in tip]).reshape(-1, 2)
    near = cKDTree(P)

    def through(i, p, o, x, reach):
        g = [
            q
            for q in shapely.get_parts(shapely.intersection(shapely.LineString([p - o * 0.1, p + o * 40]), hole[i]))
            if q.length > 0.2 and shapely.distance(q, shapely.Point(p)) < 0.1
        ]
        if (
            g
            and g[0].length < reach
            and abs(np.diff(H(*shapely.get_coordinates(g[0]).T[:, [0, -1]]))[0]) < 0.2 + 0.05 * g[0].length
        ):
            cut[i].append(
                shapely.buffer(
                    shapely.LineString([p - o * 0.4, p + o * (g[0].length + 0.4)]), x['w'] / 2 + 0.35, cap_style='flat'
                )
            )

    for k, (p, o, x) in enumerate(tip):
        inner = T.query(shapely.Point(p), predicate='dwithin', distance=0.05)
        for i in inner:
            through(i, p, o, x, 14)
        for j in (
            near.query_ball_point(p, 14.0) if not len(inner) else ()
            # a strip between two carriageways that is open at its far end, as Spadina's reserve at the bridge: it counts
            # where a crosswalk goes on beyond it
        ):
            d = P[j] - p
            l = d @ o
            if j > k and 0.6 < l and abs(d[0] * o[1] - d[1] * o[0]) < 2.5 and tip[j][1] @ o < -0.9:
                disc = shapely.Point(p + d / 2).buffer(40)
                land = [
                    g
                    for g in shapely.get_parts(shapely.difference(disc, S))
                    if g.distance(shapely.Point(p + d / 2)) < 0.3
                ]
                if land:
                    hole.append(land[0])
                    through(len(hole) - 1, p, o, x, 14)
    for i, b in cut.items():
        b = shapely.union_all(b)
        nose = 12.0 if shapely.area(shapely.intersection(hole[i], slab)) > 0.3 * hole[i].area else 4.5
        rest = []
        for g in shapely.get_parts(shapely.difference(hole[i], b)):
            if (
                g.geom_type != 'Polygon'
                or g.area < 6
                or shapely.distance(shapely.points(shapely.get_coordinates(g)), b).max() < nose
            ):
                continue
            r = next((r for r in (0.8, 0.4, 0.2) if not shapely.is_empty(shapely.buffer(g, -r * 1.2))), 0.0)
            rest.append(shapely.buffer(shapely.buffer(g, -r, quad_segs=4), r, quad_segs=4))
        g = shapely.difference(hole[i], shapely.union_all(rest)) if rest else hole[i]
        add.append(shapely.intersection(g, b.buffer(nose + 1)))
    return np.array(add, dtype=object)


def beside_rails(S, tracks):
    """No curb runs between two rails: where a track lies half in the pavement and half beside it, the pavement is widened until it holds the track. -> polygons"""
    out = []
    shapely.prepare(S)
    for q in tracks:
        l = shapely.LineString(q)
        u = np.arange(0.0, l.length, 1.0)
        if len(u) < 7:
            continue
        p = shapely.get_coordinates(shapely.line_interpolate_point(l, u))
        m = right(tangents(p))
        half = shapely.contains_xy(S, *(p - m).T) != shapely.contains_xy(S, *(p + m).T)
        k = np.flatnonzero(np.diff(np.r_[False, half, False].astype(int)))
        out += [shapely.LineString(p[a:b]).buffer(1.5, cap_style='flat') for a, b in zip(k[::2], k[1::2]) if b - a > 6]
    return out


def stops(n, streets, cross):
    """Where the paint of each street end stops. s.ma, s.mb -> list per street: (start of lane lines, end of lane lines, stop bar at a, stop bar at b); bars are None without control."""
    by = collections.defaultdict(list)
    out = []
    for x in cross:
        by[x['street']].append(x)
    for i, s in enumerate(streets):
        lo, hi, bar = s.ta, s.L - s.tb, [None, None]
        if hi - lo < 1.0:
            out.append((lo, hi, None, None))
            continue  # the short link between two carriageways is all intersection
        for k in (0, 1):
            t = s.tb if k else s.ta
            near = [x for x in by[i] if x['kind'] != 'none' and (s.L - x['u'] if k else x['u']) < max(t, 4) + 14]
            ctl = int(s.e.stop[k]) if n.node_kind[s.e.b if k else s.e.a] == 0 else 0
            far = max([(s.L - x['u'] if k else x['u']) + x['w'] / 2 for x in near], default=None)
            line = (
                far + 1.0 if far is not None else t + (1.5 if ctl else 0.0)
            )  # 1 m before the crosswalk, or 1.5 m before the cross street
            if ctl in (1, 3) and line < s.L * 0.6:
                bar[k] = s.L - line if k else line
            q = (
                min(max(line if ctl else (far or t), min(t, line)), s.L * 0.5)
                if n.node_kind[s.e.b if k else s.e.a] == 0 and t > 0
                else 0.0
            )
            if k:
                hi = s.L - q
            else:
                lo = q
        out.append((lo, hi, bar[0], bar[1]))
    return out


def curb_cuts(edges, cross, curb, S, tracks):
    """[(ring, u, half width, flare, depth, lip, kind)]: places where the curb drops: crosswalk ends, lanes and driveways, streetcar beds."""
    out = []
    edge = shapely.boundary(S)

    def add(p, half, flare, depth, lip, kind):
        i, u, d = curb.near(np.atleast_2d(p))
        out.append((int(curb.ring[i[0]]), float(u[0]), half, flare, depth, lip, kind)) if d[0] < 1.5 else None

    for x in cross:
        for p in () if x['twin'] else (x['p0'], x['p1']):
            add(p, min(1.5, x['w'] / 2), 1.1, 1.7, 0.012, 'walk')
    for e in edges:
        if e.cls not in (C_LANE, C_SERVICE, C_AISLE, C_PATH, C_PED) or e.layer:
            continue
        g = shapely.intersection(shapely.LineString(e.xz), edge)
        if g.is_empty:
            continue
        for q in shapely.get_coordinates(g):
            add(
                q,
                {C_LANE: 2.4, C_SERVICE: e.width / 2 + 0.3, C_AISLE: 3.0, C_PATH: 1.4, C_PED: 2.5}[e.cls],
                0.8,
                1.3,
                0.02,
                'drive' if e.cls <= C_AISLE else 'walk',
            )
    for q in tracks:
        g = shapely.intersection(shapely.LineString(q), edge)
        if not g.is_empty:
            for a in shapely.get_coordinates(g):
                add(a, 1.7, 0.5, 5.0, 0.0, 'track')
    return out


def track_slab(tracks):
    """Concrete bed of streetcar tracks, 56 cm beyond the outer rail; two tracks side by side share one, 5.735 m wide. A junction is concrete all through, up to its outermost curves."""
    if not tracks:
        return shapely.Polygon()
    slab = shapely.union_all(
        shapely.buffer(
            np.array([shapely.LineString(q) for q in tracks], dtype=object),
            1.3075,
            cap_style='flat',
            join_style='mitre',
        )
    )
    slab = shapely.buffer(shapely.buffer(slab, 0.45, join_style='mitre'), -0.45, join_style='mitre')
    slab = shapely.union(slab, shapely.buffer(shapely.buffer(slab, 1.1, quad_segs=4), -1.1, quad_segs=4))
    return shapely.simplify(
        shapely.MultiPolygon(
            [
                shapely.Polygon(g.exterior, [r for r in g.interiors if shapely.Polygon(r).area > 90])
                for g in shapely.get_parts(slab)
            ]
        ),
        0.01,
    )


def build(area=None, log=True):
    """area None = the whole region; a smaller one gives the same streets, 220 m further than asked for so that nothing inside changes."""
    t0 = time.time()
    say = lambda *a: log and print(*a, f'{time.time() - t0:.1f}s', flush=True)
    from net import Warp

    n = Net.load()
    H = Field.load()
    warp = Warp.load()
    zone = None if area is None or area.contains(REGION) else area.buffer(220, join_style='mitre')
    edges = (
        n.edges
        if zone is None
        else [
            n.edges[i]
            for i in np.flatnonzero(
                shapely.intersects(np.array([shapely.LineString(e.xz) for e in n.edges], dtype=object), zone)
            )
        ]
    )
    streets, above = ground_streets(edges), [Street(e) for e in edges if e.deck]
    decks.sheets(above)
    legs = legs_of(streets + above)
    tapers(n, legs)
    decks.heights(above, H, legs)
    fil = corners(n, legs)
    on_ground = [g for g, k in fil if not k]
    tracks_on = decks.split_tracks(n, above, zone)
    tracks = [q for q, k in tracks_on if not k]
    slab = track_slab(tracks)
    lanes = pavement(streets, on_ground, tracks)
    fill, bars = medians(streets)
    S = (
        shapely.simplify(
            shapely.difference(shapely.union_all([lanes, *fill], grid_size=0.001), bars, grid_size=0.001), 0.008
        )
        if len(fill)
        else lanes
    )
    stage, raised = platforms(n, streets)
    S = (
        shapely.MultiPolygon(
            [
                g
                for g in shapely.get_parts(shapely.difference(S, shapely.union_all(raised), grid_size=0.001))
                if g.area > 3
            ]
        )
        if len(raised)
        else S
    )
    walks = crossings(n, streets, warp, zone)
    gaps = openings(S, reach(walks, Curb(S)), slab, H)
    if len(gaps):
        S = shapely.simplify(shapely.union_all([S, *gaps], grid_size=0.001), 0.008)
        T = shapely.STRtree(gaps)
        raised = np.array([shapely.difference(g, shapely.union_all(gaps[T.query(g)])) for g in raised], dtype=object)
    stub = decks.stubs(legs)
    more = [g for i, g, k in stub if i and 0 in k]
    Sx = (
        shapely.buffer(shapely.buffer(shapely.union_all([S, *more]), 0.02), -0.02) if more else S
        # Sx: the pavement and the first metres of the decks that join it. It makes the curb frame, so no curb runs across
        # a joint
    )
    say(
        'pavement',
        len(shapely.get_parts(S)),
        'parts',
        round(S.area / 1e6, 3),
        'km2,',
        shapely.get_num_coordinates(S),
        'points;',
        len(above),
        'deck streets on',
        max((s.sheet for s in above), default=0),
        'sheets',
    )
    curb = Curb(Sx)
    cross = reach(walks, curb)
    paint = stops(n, streets, cross)
    say(
        len(cross),
        'crosswalks',
        dict(collections.Counter(x['kind'] for x in cross)),
        sum(x['twin'] for x in cross),
        'of them twins,',
        sum((p[2] is not None) + (p[3] is not None) for p in paint),
        'stop bars',
    )
    cuts = curb_cuts(edges, cross, curb, Sx, tracks)
    say(len(cuts), 'curb cuts', dict(collections.Counter(q[6] for q in cuts)))
    rails = np.array(
        [
            g
            for g in (shapely.LineString(n.rail(i)[:, [0, 2]]) for i in range(len(n.rail_ptr) - 1))
            if zone is None or g.intersects(zone)
        ],
        dtype=object,
    )
    P = dict(
        n=n,
        H=H,
        zone=zone,
        edges=edges,
        warp=warp,
        streets=streets,
        above=above,
        legs=legs_of(streets),
        legs_all=legs,
        stubs=stub,
        fillets=np.array(on_ground, dtype=object),
        deck_fillets=[q for q in fil if q[1]],
        S=S,
        Sx=Sx,
        lanes=lanes,
        bars=bars,
        platforms=stage,
        raised=raised,
        curb=curb,
        cross=cross,
        paint=paint,
        cuts=cuts,
        slab=slab,
        tracks=tracks,
        tracks_on=tracks_on,
        rails=rails,
    )
    if zone is None:
        pickle.dump(
            {
                'S': Sx,
                'streets': [(s.id, s.S, s.xz, s.n, s.hs, s.ta, s.tb) for s in streets],
                'cross': cross,
                'paint': paint,
                'cuts': cuts,
                'slab': slab,
            },
            open(f'{ROADS_DIR}/plan.pkl', 'wb'),
        )  # read by the world module
    return P


if __name__ == '__main__':
    build()
