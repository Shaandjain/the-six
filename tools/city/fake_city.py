"""Test city in the exact format of docs/modules/world-format.md: straight streets at the true positions of downtown Toronto, real building massing, hand-made lanes, signals,
an elevated expressway with two ramps, harbour, parks, trees and one of every prop. For developing the runtime without waiting for the real compilers.
  fake_city.py buildings     cut the massing for the area        -> .cache/stage/fake/bld.pkl   (about a minute, cached)
  fake_city.py               everything else                     -> public/city_test/"""

import collections, json, math, os, pickle, sys, time
import numpy as np, shapely
from shapely.geometry import LineString, Polygon, box

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from packing import *

OUT, CACHE = f'{ROOT}/public/city_test', f'{ROOT}/.cache/stage/fake'
rng = np.random.default_rng(416)

# ------------------------------------------------------------------------------------------------ layout
SPA, HUR, BEV, JOH, MCC, UNI, YOR, BAY, YON, VIC, CHU, JAR, SHE = (
    -1255,
    -1093,
    -899,
    -813,
    -697,
    -450,
    -292,
    -28,
    182,
    283,
    478,
    690,
    1003,
)
GER, DUN, SHU, QUE, RIC, ADE, KIN, WEL, FRO, LAK, QUA = -724, -365, -140, 53, 142, 286, 432, 586, 735, 1060, 1315
# name, position, from, to, class, lanes (toward +axis, toward -axis), options: t tram in mixed lanes, T tram on its
# own lanes, b bike lanes, p parking, m median, s shops, g street trees
EW = [
    ('Gerrard Street', GER, SPA, SHE, 4, (1, 1), 'pg'),
    ('Dundas Street', DUN, SPA, SHE, 3, (2, 2), 'ts'),
    ('Shuter Street', SHU, YON, SHE, 4, (1, 1), 'bg'),
    ('Queen Street', QUE, SPA, SHE, 3, (2, 2), 'ts'),
    ('Richmond Street', RIC, SPA, SHE, 3, (0, 3), 'b'),
    ('Adelaide Street', ADE, SPA, SHE, 3, (3, 0), 'b'),
    ('King Street', KIN, SPA, SHE, 3, (2, 2), 'tsg'),
    ('Wellington Street', WEL, SPA, CHU, 4, (0, 2), 'pg'),
    ('Front Street', FRO, SPA, SHE, 3, (2, 2), 'g'),
    ('Lake Shore Boulevard', LAK, SPA, SHE, 2, (3, 3), ''),
    ('Queens Quay', QUA, SPA, SHE, 3, (1, 1), 'Tbg'),
]
NS = [
    ('Spadina Avenue', SPA, GER, QUA, 2, (2, 2), 'Tsg'),
    ('Huron Street', HUR, GER, QUE, 5, (0, 1), 'pgh'),
    ('Beverley Street', BEV, GER, QUE, 4, (1, 1), 'bg'),
    ('John Street', JOH, QUE, FRO, 4, (1, 1), 'pg'),
    ('McCaul Street', MCC, GER, QUE, 4, (1, 1), 'pg'),
    ('University Avenue', UNI, GER, FRO, 2, (3, 3), 'mg'),
    ('York Street', YOR, QUE, QUA, 4, (2, 1), ''),
    ('Bay Street', BAY, GER, QUA, 3, (2, 2), ''),
    ('Yonge Street', YON, GER, QUA, 2, (2, 2), 's'),
    ('Victoria Street', VIC, DUN, ADE, 5, (0, 1), 'ph'),
    ('Church Street', CHU, GER, FRO, 3, (1, 1), 'psg'),
    ('Jarvis Street', JAR, GER, QUA, 3, (3, 2), 'g'),
    ('Sherbourne Street', SHE, GER, QUA, 4, (1, 1), 'tbg'),
]
W_CAR, W_TRAM, W_BIKE, W_PARK, W_MED, GUT, CURB, WALK, FIL, REACH = (
    3.3,
    3.25,
    1.7,
    2.3,
    3.0,
    0.42,
    0.16,
    4.2,
    7.0,
    7.0,
)  # REACH: a junction covers its crossing plus this much of every arm
LAND, SHORE = (-1330.0, -800.0, 1075.0, 1352.0), 1352.0
LIMIT = {0: 90, 1: 50, 2: 50, 3: 40, 4: 40, 5: 30}
WATER_Y = -0.2


def S(x, z):
    """sidewalk level: 1% up from the lake, soft waves, a 13 m hill in the north-west"""
    x, z = np.asarray(x, float), np.asarray(z, float)
    d = SHORE - 60 - z
    up = 0.0105 * np.where(d > 0, d * d / (np.abs(d) + 60), 0)
    land = np.clip(d / 300, 0, 1)
    return (
        1.9
        + up
        + land * 0.7 * np.sin(x / 190) * np.sin(z / 160 + 1)
        + 13 * np.exp(-((x + 1010) ** 2 + (z + 560) ** 2) / 230**2)
    )


class Street:
    def __init__(s, axis, name, at, lo, hi, cls, n, opt):
        s.axis, s.base, s.at, s.lo, s.hi, s.cls, s.n, s.opt = axis, name, float(at), float(lo), float(hi), cls, n, opt
        c = lambda d, k: ('mixed' if 't' in opt and k == 0 else 'car', d, W_TRAM if 't' in opt and k == 0 else W_CAR)
        minus, plus = [c(-1, k) for k in range(n[1])][::-1], [c(1, k) for k in range(n[0])]
        mid = (
            [('tram', -1, W_TRAM), ('tram', 1, W_TRAM)] if 'T' in opt else [('median', 0, W_MED)] if 'm' in opt else []
        )
        side = lambda d: (
            ([('bike', d, W_BIKE)] if 'b' in opt and n[d < 0] else []) + ([('park', d, W_PARK)] if 'p' in opt else [])
        )
        if not n[1]:
            strips = [('park', 1, W_PARK)] * ('p' in opt) + plus + side(1)
        elif not n[0]:
            strips = side(-1)[::-1] + minus + [('park', -1, W_PARK)] * ('p' in opt)
        else:
            strips = side(-1)[::-1] + minus + mid + plus + side(1)
        s.W = sum(w for *_, w in strips)
        t = -s.W / 2
        s.strips = []  # (kind, dir, t0, t1), t = lateral, + = right of the + direction
        for k, d, w in strips:
            s.strips.append((k, d, t, t + w))
            t += w

    def name(s, u):
        return (
            s.base
            if s.base in ('Lake Shore Boulevard',) or s.axis == 'z'
            else s.base + (' West' if u < YON else ' East')
        )

    def xz(s, u, t):
        """along-coordinate u, lateral t -> x, z"""
        u, t = np.broadcast_arrays(np.asarray(u, float), np.asarray(t, float))
        return np.stack([u, s.at + t], -1) if s.axis == 'x' else np.stack([s.at - t, u], -1)

    def rect(s, a, b, t0, t1):
        p = s.xz([a, b], [t0, t1])
        return box(*np.minimum(p[0], p[1]), *np.maximum(p[0], p[1]))


STREETS = [Street('x', *a) for a in EW] + [Street('z', *a) for a in NS]
HEAD = {('x', 1): (1.0, 0.0), ('x', -1): (-1.0, 0.0), ('z', 1): (0.0, 1.0), ('z', -1): (0.0, -1.0)}
yaw_of = lambda d: math.atan2(-d[0], -d[1])
clean = lambda g: shapely.simplify(shapely.set_precision(g, 0.001), 0.002)


class Node:
    def __init__(s, i, x, z):
        s.id, s.x, s.z, s.st, s.arms, s.ctrl, s.sig = (
            i,
            x,
            z,
            {},
            {},
            0,
            -1,
        )  # arms[(axis, dir)] = edge leaving the node that way

    def half(s, axis):
        o = s.st.get('z' if axis == 'x' else 'x')
        return o.W / 2 if o else 0.0  # half width of the crossing street


class Edge:
    def __init__(me, **k):
        me.__dict__.update(k)


nodes, edges = [], []


def build_graph():
    at = {}
    for a in STREETS[: len(EW)]:
        for b in STREETS[len(EW) :]:
            if a.lo <= b.at <= a.hi and b.lo <= a.at <= b.hi:
                n = Node(len(nodes), b.at, a.at)
                n.st = {'x': a, 'z': b}
                nodes.append(n)
                at[a, b] = n
    RAMPS['off_node'], RAMPS['on_node'] = [
        Node(len(nodes) + k, x, LAK) for k, x in enumerate((RAMPS['off'][1] + 90, RAMPS['on'][1] + 10))
    ]
    nodes.extend([RAMPS['off_node'], RAMPS['on_node']])
    for s in STREETS:
        on = sorted(
            (n for n in nodes if n.st.get(s.axis) is s or (s.base.startswith('Lake') and n.st == {})),
            key=lambda n: n.x if s.axis == 'x' else n.z,
        )
        for a, b in zip(on, on[1:]):
            ua, ub = (a.x, b.x) if s.axis == 'x' else (a.z, b.z)
            e = Edge(
                id=len(edges),
                a=a,
                b=b,
                s=s,
                u0=ua,
                u1=ub,
                i0=ua + (a.half(s.axis) + REACH if a.st else 0),
                i1=ub - (b.half(s.axis) + REACH if b.st else 0),
                layer=0,
                cls=s.cls,
                name=s.name((ua + ub) / 2),
                lanes={},
            )
            edges.append(e)
            a.arms[s.axis, 1] = e
            b.arms[s.axis, -1] = e
    for n in nodes:
        c = [s.cls for s in n.st.values()]
        if len(c) == 2:
            n.ctrl = 1 if max(c) <= 4 else 3 if min(c) <= 4 else 2


# expressway: centre line z = LAK, deck level; ramps (x where they touch the deck, x where they touch the ground, z of
# the lane)
DECK_W, DECK_T, DECK_X = 27.0, 1.1, (LAND[0], LAND[2])
deck_y = lambda x: 13.6 + 0.5 * np.sin(np.asarray(x, float) / 170)
RAMPS = {'off': (-760.0, -470.0, LAK + 16.4), 'on': (330.0, 600.0, LAK - 16.4)}
RAMP_W = 5.6


# ------------------------------------------------------------------------------------------------ ground
def build_ground():
    """-> soups: road, walk (sidewalk level), and the polygons everybody else needs"""
    R = shapely.union_all([s.rect(s.lo, s.hi, -s.W / 2, s.W / 2) for s in STREETS])
    for k, side in (('off', 1), ('on', -1)):
        x0, x1, z = RAMPS[k]
        d = 1 if x1 > x0 else -1
        R = R.union(
            box(
                x1 - 14,
                min(LAK, z) - (RAMP_W / 2 if side < 0 else 0),
                x1 + 90,
                max(LAK, z) + (RAMP_W / 2 if side > 0 else 0),
            )
        )
    road = clean(R.buffer(FIL, quad_segs=6).buffer(-FIL, quad_segs=6))
    land = box(*LAND)
    for x in (-640, 60, 560):
        land = land.difference(box(x, SHORE - 19, x + 46, SHORE + 1))  # harbour slips
    curb, walk0, walk1 = (road.buffer(d, quad_segs=6) for d in (CURB, CURB + 2.4, CURB + WALK))
    inner = road.buffer(-GUT, quad_segs=4)
    soup = Soup()
    fine = lambda a, b, n: np.unique(
        np.r_[
            np.arange(a, a + 7.1, 1.75),
            np.linspace(a + 7, b - 7, max(2, int((b - a - 14) / n) + 1)),
            np.arange(b - 7, b + 0.1, 1.75),
        ]
    )
    A = {'road': MATS['asphalt'], 'gut': MATS['concrete_road'], 'slab': MATS['concrete_road']}
    strip_area = []
    for e in edges:  # lanes as strips: clean `wheel` coordinate, exact crown
        s = e.s
        us = fine(e.i0, e.i1, 14.0)
        for kind, d, t0, t1 in s.strips:
            cuts = sorted({t0, t1, *[c for c in (0.0, -s.W / 2 + GUT, s.W / 2 - GUT) if t0 < c < t1]})
            for a, b in zip(cuts, cuts[1:]):
                gut = a < -s.W / 2 + GUT - 1e-6 or b > s.W / 2 - GUT + 1e-6
                lane = kind in ('car', 'mixed', 'tram', 'bike')
                wh = [(t - t0) / (t1 - t0) for t in (a, b)]
                wh = wh if d > 0 else [1 - w for w in wh]
                p = np.concatenate([s.xz(us, a), s.xz(us, b)])
                n = len(us)
                i = np.arange(n - 1)
                tri = np.r_[np.c_[i, i + 1, i + n + 1], np.c_[i, i + n + 1, i + n]]
                near = (us > e.i1 - 25) if d > 0 else (us < e.i0 + 25)
                fl = (
                    (32 if gut else 0)
                    + (2 if kind in ('mixed', 'tram') else 0)
                    + np.tile(np.where(near & lane, 4, 0), 2)
                )
                soup.add(
                    np.c_[p[:, 0], np.zeros(2 * n), p[:, 1]],
                    [0, 1, 0],
                    p,
                    up(p, tri),
                    A['gut'] if gut else A['slab'] if kind in ('mixed', 'tram') else A['road'],
                    cls=e.cls,
                    wheel=np.repeat(wh if lane and not gut else [0, 0], n),
                    flags=fl,
                )
        strip_area.append(s.rect(e.i0, e.i1, -s.W / 2, s.W / 2))
    rest = clean(road.difference(shapely.union_all(strip_area)))
    for g, m, f in ((rest.intersection(inner), A['road'], 1), (rest.difference(inner), A['gut'], 33)):
        fill(soup, g, 5.0, m, cls=3, flags=f)
    v, t = soup.arrays()
    v[:, 1], v[:, 9] = road_level(v[:, 0], v[:, 2], road)
    W = Soup()
    con, grass = MATS['sidewalk'], MATS['grass']
    for g, m, c in (
        (curb.difference(road), MATS['curb'], 12.0),
        (walk0.difference(curb), con, 12.0),
        (walk1.difference(walk0), con, 12.0),
    ):
        fill(W, clean(g.intersection(land)), c, m, cls=3, flags=0)
    block = clean(land.difference(walk1))
    lanes = shapely.union_all(
        [
            box(-1176, GER + 20, -1171.5, QUE - 20),
            box(-996, GER + 20, -991.5, QUE - 20),
            box(383, DUN + 20, 387.5, QUE - 20),
            box(845, DUN + 20, 849.5, QUE - 20),
        ]
    ).intersection(block)
    parks = shapely.union_all(
        [
            box(-890, -350, -705, -120),
            box(-440, -20, -300, 36),
            box(-1240, 780, -900, 960),
            box(500, -120, 680, 40),
            box(-560, 1328, -360, SHORE),
        ]
    ).intersection(block)
    lots = shapely.union_all(
        [box(520, 760, 670, 900), box(-1080, 160, -960, 270), box(800, 770, 960, 960)]
    ).intersection(block)
    square = box(-280, -110, -110, 36).intersection(block)
    homes = shapely.union_all(
        [box(-1240, GER, -905, QUE), box(700, GER, SHE, QUE), box(495, GER, 680, DUN)]
    ).intersection(block)
    use = [
        ('lanes', lanes, 'concrete_rough', 6),
        ('lots', lots.difference(lanes), 'asphalt_patch', 8),
        ('parks', parks, 'grass', 9),
        ('square', square.difference(parks), 'paver', 9),
    ]
    done = shapely.union_all([g for _, g, *_ in use])
    use.append(('homes', homes.difference(done), 'grass', 9))
    use.append(('plain', block.difference(shapely.union_all([done, homes])), 'sidewalk', 9))
    Z = {}
    for k, g, m, c in use:
        Z[k] = clean(g)
        fill(W, Z[k], 12.0, MATS[m], cls=c, flags=0)
    w, tw = W.arrays()
    w[:, 1] = S(w[:, 0], w[:, 2])
    shapely.prepare(road)
    w[:, 9] = shapely.distance(shapely.points(w[:, 0], w[:, 2]), road)
    h = 0.5
    w[:, 3:6] = np.c_[
        (S(w[:, 0] - h, w[:, 2]) - S(w[:, 0] + h, w[:, 2])) / (2 * h),
        np.ones(len(w)),
        (S(w[:, 0], w[:, 2] - h) - S(w[:, 0], w[:, 2] + h)) / (2 * h),
    ]
    F = Soup()  # curb faces
    for g in polys(road):
        for r in [g.exterior, *g.interiors]:
            q = np.array(shapely.segmentize(r, 9.0).coords)
            a, b = q[:-1], q[1:]
            L = np.hypot(*(b - a).T)
            k = L > 1e-4
            a, b, L = a[k], b[k], L[k]
            m = (a + b) / 2
            n = np.c_[b[:, 1] - a[:, 1], a[:, 0] - b[:, 0]] / L[:, None]
            s = np.where(shapely.contains_xy(road, *(m + n * 0.02).T), 1, -1)
            n *= s[:, None]
            a, b = np.where(s[:, None] > 0, a, b), np.where(s[:, None] > 0, b, a)
            k = shapely.contains_xy(land, *(m - n * 0.1).T)
            a, b, n, L = a[k], b[k], n[k], L[k]
            N = len(a)
            p = np.r_[a, b, b, a]
            y = np.r_[road_level(a[:, 0], a[:, 1], road)[0], road_level(b[:, 0], b[:, 1], road)[0], S(*b.T), S(*a.T)]
            i = np.arange(N)
            u = np.r_[0 * L, L, L, 0 * L]
            F.add(
                np.c_[p[:, 0], y, p[:, 1]],
                np.tile(np.c_[n[:, 0], np.zeros(N), n[:, 1]], (4, 1)),
                np.c_[u, np.repeat([0.15, 0], 2 * N)],
                np.r_[np.c_[i, i + 2 * N, i + N], np.c_[i, i + 3 * N, i + 2 * N]],
                MATS['curb'],
                edge=0.0,
                cls=3,
            )
    fv, ft = F.arrays()
    ft = outward(fv, ft)
    V, T = np.concatenate([v, w, fv]), np.concatenate([t, tw + len(v), ft + len(v) + len(w)])
    return (V, T), Edge(road=road, land=land, walk=walk1, block=block, zones=Z, curb=curb)


def road_level(x, z, road):
    """crowned asphalt: gutter 15 cm below the sidewalk, 2% up to the middle -> y, distance to the curb"""
    b = shapely.boundary(road)
    shapely.prepare(b)
    d = shapely.distance(shapely.points(x, z), b)
    return S(x, z) - 0.15 + 0.02 * np.minimum(d, 11), d


def up(p, t):
    a, b, c = p[t[:, 0]], p[t[:, 1]], p[t[:, 2]]
    f = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0]) > 0
    t = t.copy()
    t[f] = t[f][:, ::-1]
    return t


def outward(v, t):
    f = (np.cross(v[t[:, 1], :3] - v[t[:, 0], :3], v[t[:, 2], :3] - v[t[:, 0], :3]) * v[t[:, 0], 3:6]).sum(1) < 0
    t = t.copy()
    t[f] = t[f][:, ::-1]
    return t


def fill(soup, g, cell, mat, **k):
    for piece in grid_cut(g, cell) if not g.is_empty else []:
        q, t = triangulate(piece)
        if len(t):
            soup.add(np.c_[q[:, 0], np.zeros(len(q)), q[:, 1]], [0, 1, 0], q, t, mat, **k)


# ------------------------------------------------------------------------------------------------ markings
def build_marks(G):
    M = Soup()
    W, Y, R = MATS['paint_white'], MATS['paint_yellow'], MATS['rail_steel']

    def bar(s, a, b, t0, t1, mat, lift=0.004):  # rectangle in street coordinates, cut so that it follows the ground
        us = np.linspace(a, b, max(2, int(abs(b - a) / 7) + 2))
        ts = np.linspace(t0, t1, max(2, int(abs(t1 - t0) / 3) + 2))
        u, t = np.meshgrid(us, ts)
        p = s.xz(u.ravel(), t.ravel())
        n, m = len(us), len(ts)
        rail = mat == R
        uv = np.c_[u.ravel(), (t.ravel() - (t0 + t1) / 2) * (2 / abs(t1 - t0) if rail else 1)]
        j, i = np.meshgrid(np.arange(m - 1), np.arange(n - 1), indexing='ij')
        o = (j * n + i).ravel()
        M.add(
            np.c_[p[:, 0], np.full(len(p), lift), p[:, 1]],
            [0, 1, 0],
            uv,
            up(p, np.r_[np.c_[o, o + 1, o + n + 1], np.c_[o, o + n + 1, o + n]]),
            mat,
            cls=s.cls,
        )

    for e in edges:
        s, a, b = e.s, e.i0, e.i1
        ts = s.strips
        for (k0, d0, _, t), (k1, d1, *_) in zip(ts, ts[1:]):
            if d0 != d1 and 'median' not in (k0, k1):
                [bar(s, a, b, t + o - 0.06, t + o + 0.06, Y) for o in (-0.12, 0.12)]
            elif 'median' in (k0, k1):
                bar(s, a, b, t - 0.06, t + 0.06, Y)
            elif 'park' in (k0, k1) or 'bike' in (k0, k1) or 'tram' in (k0, k1):
                bar(s, a, b, t - 0.06, t + 0.06, W)
            else:
                [bar(s, u, min(u + 3, b), t - 0.06, t + 0.06, W) for u in np.arange(a + 1, b - 2, 9.0)]
        for k, d, t0, t1 in ts:
            if k in ('mixed', 'tram'):
                [
                    bar(s, a, b, (t0 + t1) / 2 + o - 0.055, (t0 + t1) / 2 + o + 0.055, R, 0.006)
                    for o in (-0.7475, 0.7475)
                ]
            end, node = (b, e.b) if d > 0 else (a, e.a)
            if k in ('car', 'mixed', 'bike') and node.ctrl:
                bar(s, end - d * 0.5, end - d * 0.95, t0 + 0.1, t1 - 0.1, W)
        for n, c, d in ((e.a, a, 1), (e.b, b, -1)):  # ladder crosswalk over this arm
            if n.ctrl:
                [
                    bar(s, c - d * (REACH - 1.6), c - d * (REACH - 4.6), t, t + 0.5, W, 0.014)
                    for t in np.arange(-s.W / 2 + 0.5, s.W / 2 - 0.5, 1.05)
                ]
    for n in nodes:  # rails straight through the junction
        for ax, s in n.st.items():
            c = n.x if ax == 'x' else n.z
            h = n.half(ax) + REACH
            if (ax, 1) in n.arms and (ax, -1) in n.arms:
                [
                    bar(s, c - h, c + h, (t0 + t1) / 2 + o - 0.055, (t0 + t1) / 2 + o + 0.055, R, 0.016)
                    for k, d, t0, t1 in s.strips
                    if k in ('mixed', 'tram')
                    for o in (-0.7475, 0.7475)
                ]
    v, t = M.arrays()
    v[:, 1] += road_level(v[:, 0], v[:, 2], G.road)[0]
    return v, t


# ------------------------------------------------------------------------------------------------ decks and water
def build_deck():
    D = Soup()
    con, asp = MATS['gardiner_concrete'], MATS['asphalt_highway']

    def boxy(x, z0, z1, y0, y1, mat, cls=255, top=None):
        """Bar along x with a rectangular section: x stations [n], the rest scalar or [n]."""
        n = len(x)
        z0, z1, y0, y1 = (np.broadcast_to(np.asarray(q, float), (n,)) for q in (z0, z1, y0, y1))
        i = np.arange(n - 1)
        T = np.r_[np.c_[i, i + 1, i + n + 1], np.c_[i, i + n + 1, i + n]]
        for (za, ya), (zb, yb), nn, m, c in (
            ((z0, y1), (z1, y1), (0, 1, 0), mat if top is None else top, cls),
            ((z0, y0), (z1, y0), (0, -1, 0), mat, 255),
            ((z0, y0), (z0, y1), (0, 0, -1), mat, 255),
            ((z1, y0), (z1, y1), (0, 0, 1), mat, 255),
        ):
            p = np.r_[np.c_[x, ya, za], np.c_[x, yb, zb]]
            uv = np.c_[p[:, 0], p[:, 2] if nn[1] else p[:, 1]]
            v = np.c_[p, np.tile(nn, (len(p), 1))]
            D.add(p, nn, uv, outward(np.c_[v, np.zeros((len(p), 7))], T), m, cls=c, wheel=0)
        for k, nx in ((0, -1), (-1, 1)):
            p = np.array([[x[k], y0[k], z0[k]], [x[k], y0[k], z1[k]], [x[k], y1[k], z1[k]], [x[k], y1[k], z0[k]]])
            v = np.c_[p, np.tile((nx, 0, 0), (4, 1)), np.zeros((4, 7))]
            D.add(p, (nx, 0, 0), p[:, [2, 1]], outward(v, np.array([[0, 1, 2], [0, 2, 3]])), mat, cls=255)

    xs = np.linspace(*DECK_X, 161)
    y = deck_y(xs)
    lanes = [-13.5, -12, -8.35, -4.7, -1, 1, 4.7, 8.35, 12, 13.5]
    for a, b in zip(lanes, lanes[1:]):  # top surface lane by lane
        w = b - a
        lane = w > 3
        p = np.r_[np.c_[xs, y, 0 * xs + LAK + a], np.c_[xs, y, 0 * xs + LAK + b]]
        n = len(xs)
        i = np.arange(n - 1)
        T = np.r_[np.c_[i, i + 1, i + n + 1], np.c_[i, i + n + 1, i + n]]
        D.add(
            p,
            (0, 1, 0),
            p[:, [0, 2]],
            up(p[:, [0, 2]], T),
            asp,
            cls=0,
            wheel=np.repeat(([0, 1] if a > 0 else [1, 0]) if lane else [0, 0], n),
        )
    boxy(
        xs, LAK - 13.5, LAK + 13.5, y - 0.28, y - 0.02, con
    )  # slab, then girders, then parapets with openings for the ramps
    for g in (-11, -5.5, 0, 5.5, 11):
        boxy(xs, LAK + g - 0.3, LAK + g + 0.3, y - 1.75, y - 0.28, con)
    (f0, f1, fz), (o0, o1, oz) = RAMPS['off'], RAMPS['on']
    par = np.linspace(*DECK_X, 321)
    for side, (g0, g1) in ((1, (f0 - 62, f0 + 40)), (-1, (o0 - 62, o0 + 40))):
        for x in (par[par <= g0], par[par >= g1]):
            z = LAK + side * 13.5
            boxy(x, z - 0.2, z + 0.2, deck_y(x) - 0.3, deck_y(x) + 1.05, con)
    boxy(par, LAK - 0.25, LAK + 0.25, deck_y(par), deck_y(par) + 0.95, con)
    for x in np.arange(
        DECK_X[0] + 20, DECK_X[1] - 10, 33.0
    ):  # bents: cross beam on two columns beside Lake Shore, kept clear of the crossing streets
        s = [q for q in STREETS if q.axis == 'z' and q.lo <= LAK <= q.hi and abs(q.at - x) < q.W / 2 + 6]
        x = s[0].at + math.copysign(s[0].W / 2 + 6, x - s[0].at) if s else x
        yb = float(deck_y(x)) - 1.75
        X = np.array([x - 0.7, x + 0.7])
        boxy(X, LAK - 13, LAK + 13, yb - 1.3, yb, con)
        for z in (LAK - 12.6, LAK + 12.6):
            boxy(X, z - 0.6, z + 0.6, float(S(x, z)) - 0.4, yb - 1.3, con)
    for k, side in (('off', 1), ('on', -1)):
        x0, x1, z = RAMPS[k]
        d = 1 if x1 > x0 else -1
        x = np.linspace(x0 - d * 60, x1 + d * 1.0, 34)
        y = ramp_y(k, x)
        if d < 0:
            x, y = x[::-1], y[::-1]
        zin = LAK + side * 13.5
        zc = z + side * -1 * 0
        edge0, edge1 = (zin, z + side * RAMP_W / 2)[::side], None
        n = len(x)
        a, b = sorted((zin, z + side * RAMP_W / 2))
        flat = x < x0 + 6 if d > 0 else x > x0 - 6
        a_, b_ = np.where(flat, a, z - RAMP_W / 2), np.where(flat, b, z + RAMP_W / 2)
        p = np.r_[np.c_[x, y, a_], np.c_[x, y, b_]]
        i = np.arange(n - 1)
        T = np.r_[np.c_[i, i + 1, i + n + 1], np.c_[i, i + n + 1, i + n]]
        D.add(p, (0, 1, 0), p[:, [0, 2]], up(p[:, [0, 2]], T), asp, cls=1, wheel=np.repeat([0, 1], n))
        g = S(x, z)
        boxy(x, a_, b_, np.where(y - g > 3.2, y - 0.9, np.minimum(g - 0.4, y - 0.3)), y - 0.02, con)
        for zz in (z - RAMP_W / 2, z + RAMP_W / 2):
            q = ~flat if abs(zz - LAK) < abs(z - LAK) else np.ones(n, bool)
            boxy(x[q], zz - 0.2, zz + 0.2, y[q] - 0.3, y[q] + 0.95, con)
    v, t = D.arrays()
    return v, t


def ramp_y(k, x):
    """deck level at x0, road level at x1, eased at both ends"""
    x0, x1, z = RAMPS[k]
    u = np.clip((np.asarray(x, float) - x0) / (x1 - x0), 0, 1)
    e = u * u * (3 - 2 * u) * 0.5 + u * 0.5
    g = S(x, z) - 0.04
    return deck_y(x) * (1 - e) + g * e


def quay(G):
    """Shore walls: vertical concrete from the promenade into the water."""
    D = Soup()
    edge = LineString([(LAND[0], SHORE - 40), (LAND[0], SHORE), (LAND[2], SHORE), (LAND[2], SHORE - 40)])
    b = shapely.boundary(G.land).intersection(box(LAND[0] + 0.01, SHORE - 20, LAND[2] - 0.01, SHORE + 2))
    for l in shapely.get_parts(shapely.line_merge(b)):
        q = np.array(shapely.segmentize(l, 12.0).coords)
        for a, c in zip(q, q[1:]):
            d = c - a
            L = np.hypot(*d)
            n = np.array([d[1], -d[0]]) / L
            n = n if not shapely.contains_xy(G.land, *((a + c) / 2 + n * 0.1)) else -n
            ya, yc = S(*a), S(*c)
            p = np.array([[a[0], -3.5, a[1]], [c[0], -3.5, c[1]], [c[0], yc, c[1]], [a[0], ya, a[1]]])
            v = np.c_[p, np.tile((n[0], 0, n[1]), (4, 1)), np.zeros((4, 7))]
            D.add(
                p,
                (n[0], 0, n[1]),
                [[0, 0], [L, 0], [L, ya + 3.5], [0, ya + 3.5]],
                outward(v, np.array([[0, 1, 2], [0, 2, 3]])),
                MATS['concrete'],
                cls=255,
            )
    return D.arrays()


def build_water(G):
    W = Soup()
    fill(W, box(LAND[0], SHORE - 40, LAND[2], 2048).difference(G.land).buffer(0), 64.0, 1, cls=0, flags=0)
    v, t = W.arrays()
    v[:, 1] = WATER_Y
    v[:, 8] = np.where(v[:, 2] < SHORE + 200, 1, 0)
    return v, t


# ------------------------------------------------------------------------------------------------ lanes and signals
KINDS = {'car': 0, 'tram': 1, 'mixed': 2, 'bike': 3, 'park': 4}


class Lane:
    def __init__(s, pts, kind, limit, edge=-1, dir=0, turn=0, stop=-1.0, sig=-1, grp=0):
        s.p, s.kind, s.limit, s.edge, s.dir, s.turn, s.stop, s.sig, s.grp, s.next, s.side, s.id = (
            np.asarray(pts, float),
            kind,
            limit,
            edge,
            dir,
            turn,
            stop,
            sig,
            grp,
            [],
            [-1, -1],
            -1,
        )


lanes, signals = [], []


def add_lane(l):
    l.id = len(lanes)
    lanes.append(l)
    return l


def bend(p0, d0, p1, d1, n=None):
    """smooth path between two poses (cubic with circle-like handles)"""
    p0, d0, p1, d1 = (np.asarray(q, float) for q in (p0, d0, p1, d1))
    D = np.hypot(*(p1 - p0))
    c = d0 @ d1
    if c < -0.5:
        h0 = h1 = max(3.0, 0.7 * D)  # U-turn
    elif c < 0.5:
        a = abs((p1 - p0) @ d0), abs((p1 - p0) @ d1)
        h0, h1 = 0.5523 * a[0], 0.5523 * a[1]
    else:
        h0 = h1 = D * 0.4
    n = n or max(3, int(D / 1.4))
    u = np.linspace(0, 1, n + 1)[:, None]
    return (1 - u) ** 3 * p0 + 3 * (1 - u) ** 2 * u * (p0 + d0 * h0) + 3 * (1 - u) * u * u * (p1 - d1 * h1) + u**3 * p1


def curve_speed(q):
    a = np.arctan2(*np.diff(q, axis=0).T[::-1])
    d = np.abs((np.diff(a) + np.pi) % (2 * np.pi) - np.pi)
    L = np.hypot(*np.diff(q, axis=0).T)
    r = 1 / max(1e-4, float((d / np.maximum(L[1:], 0.05)).max())) if len(d) else 1e4
    return int(np.clip(math.sqrt(3.2 * r) * 3.6, 12, 60))


def build_lanes(G):
    y2 = lambda q: np.c_[q[:, 0], road_level(q[:, 0], q[:, 1], G.road)[0], q[:, 1]]
    for n in nodes:  # signals first, lanes refer to them
        if n.ctrl != 1:
            continue
        big = [ax for ax, s in n.st.items() if s.cls == 2 and s.n[0] and s.n[1]]
        C = 100.0 if big else 80.0
        left = 8.0 if big else 0.0
        gA = 34.0
        Y, AR = 3.3, 1.7
        g = [((0.0, gA), Y, 0, 'x'), ((gA + Y + AR + left + (Y + AR if left else 0), C - Y - AR), Y, 0, 'z')]
        w = lambda a, b: ((a, max(a + 7, b - 14)), max(4.0, b - max(a + 7, b - 14)), 2)
        g += [(*w(*g[0][0]), 'x'), (*w(*g[1][0]), 'z')]
        if left:
            g.append(((gA + Y + AR, gA + Y + AR + left), Y, 1, 'z' if 'z' in big else 'x'))
        n.sig = len(signals)
        signals.append(
            Edge(
                id=n.sig,
                n=n,
                cycle=C,
                offset=round((n.x * 0.6 - n.z * 0.4) / 11.5 % C, 1),
                groups=g,
                left=left and ('z' if 'z' in big else 'x'),
            )
        )
    for e in edges:
        s = e.s
        e.lanes = collections.defaultdict(list)
        for k, d, t0, t1 in s.strips:
            if k == 'median':
                continue
            t = (t0 + t1) / 2
            a, b = e.i0, e.i1
            u = np.linspace(a, b, max(2, int((b - a) / 12) + 2))[::d]
            node = e.b if d > 0 else e.a
            if k == 'park':
                cut = np.arange(a + 9, b - 9, 46.0)
                for c0, c1 in zip(cut, np.r_[cut[1:] - 7, b - 9]):
                    if c1 - c0 > 7:
                        uu = np.linspace(c0, c1, max(2, int((c1 - c0) / 14) + 1))[::d]
                        add_lane(Lane(y2(s.xz(uu, t)), 4, 10, e.id, d))
                continue
            minor = node.ctrl == 3 and s.cls > 4
            ctl = node.ctrl in (1, 2) or minor
            e.lanes[d].append(
                add_lane(
                    Lane(
                        y2(s.xz(u, t)),
                        KINDS[k],
                        LIMIT[s.cls],
                        e.id,
                        d,
                        stop=0.7 if ctl else -1,
                        sig=node.sig if node.ctrl == 1 else -1,
                        grp=0 if s.axis == 'x' else 1,
                    )
                )
            )
        for d in (1, -1):
            e.lanes[d].sort(
                key=lambda l: (l.p[0, 2] - s.at) * d if s.axis == 'x' else (s.at - l.p[0, 0]) * d
            )  # from the centre line to the curb
            c = [l for l in e.lanes[d] if l.kind in (0, 2)]
            for a, b in zip(c, c[1:]):
                a.side[1], b.side[0] = b.id, a.id
    TURN = {
        ('x', 1): [('z', 1), ('z', -1)],
        ('x', -1): [('z', -1), ('z', 1)],
        ('z', 1): [('x', -1), ('x', 1)],
        ('z', -1): [('x', 1), ('x', -1)],
    }  # heading -> right, left

    def link(a, b, ha, hb, turn, kind):
        if np.hypot(*(b.p[0] - a.p[-1])[[0, 2]]) < 0.01:
            a.next.append(b.id)
            return b  # the road just goes on (ramp nodes on Lake Shore)
        q = bend(a.p[-1][[0, 2]], HEAD[ha], b.p[0][[0, 2]], HEAD[hb])
        c = add_lane(Lane(y2(q), kind, min(a.limit, curve_speed(q)) if turn else a.limit, turn=turn))
        c.p[0], c.p[-1] = a.p[-1], b.p[0]
        c.next = [b.id]
        a.next.append(c.id)
        return c

    for n in nodes:
        for (ax, d), e in list(
            n.arms.items()
        ):  # arm (ax, d) leaves the node; traffic arriving on it heads the other way
            h = (ax, -d)
            inc = e.lanes[-d]
            car, tram, bike = ([l for l in inc if l.kind in k] for k in ((0, 2), (1, 2), (3,)))
            for turn, h2 in ((0, h), (2, TURN[h][0]), (1, TURN[h][1])):
                f = n.arms.get(h2)
                if f is None:
                    continue
                out = f.lanes[h2[1]]
                ocar, otram, obike = ([l for l in out if l.kind in k] for k in ((0, 2), (1, 2), (3,)))
                if ocar and car:
                    if turn == 0:
                        for i, l in enumerate(car):
                            link(
                                l,
                                ocar[min(i, len(ocar) - 1)],
                                h,
                                h2,
                                0,
                                2 if l.kind == 2 and ocar[min(i, len(ocar) - 1)].kind == 2 else 0,
                            )
                    else:  # the outer lane turns; where the road ends, all lanes do
                        on, other = n.arms.get(h), n.arms.get(TURN[h][2 - turn])
                        on, other = on and on.lanes[h[1]], other and other.lanes[TURN[h][2 - turn][1]]
                        k = 1 if on else (len(car) + (turn == 1)) // 2 if other else len(car)
                        use = car[: max(k, 1)] if turn == 1 else car[-max(k, 1) :][::-1]
                        for i, l in enumerate(use):
                            link(
                                l,
                                ocar[min(i, len(ocar) - 1) if turn == 1 else -1 - min(i, len(ocar) - 1)],
                                h,
                                h2,
                                turn,
                                0,
                            )
                if tram and otram and (turn or tram[0].kind == 1 or otram[0].kind == 1):
                    link(tram[0], otram[0], h, h2, turn, 1)
                if bike and turn != 1 and (obike or ocar):
                    link(bike[0], (obike or ocar[-1:])[0], h, h2, turn, 3)
    for n in nodes:  # end of the streetcar lines and bike lanes: turn back
        for (ax, d), e in n.arms.items():
            for l in e.lanes[-d]:
                back = next((q for q in e.lanes[d] if q.kind == l.kind), None)
                if not l.next and back and l.kind in (1, 3):
                    link(l, back, (ax, -d), (ax, d), 3, l.kind)
    # expressway: two one-way roads on the deck, each split where its ramp touches
    global HW
    Ln = lambda q: np.c_[q[:, 0], q[:, 1], q[:, 2]]
    HW = Edge(nodes=[], edges=[])

    def hnode(x, z, y):
        n = Node(len(nodes), x, z)
        n.y = float(y)
        n.ctrl = 4 if x in DECK_X else 0
        nodes.append(n)
        return n

    def hedge(a, b, pts, cls, name, W, k, layer):
        e = Edge(
            id=len(edges),
            a=a,
            b=b,
            s=None,
            pts=np.asarray(pts, float),
            cls=cls,
            name=name,
            W=W,
            k=k,
            layer=layer,
            lanes={1: [], -1: []},
        )
        edges.append(e)
        return e

    for d, key, side in ((1, 'off', 1), (-1, 'on', -1)):
        x0, x1, z = RAMPS[key]
        ends = DECK_X[::d]
        xs = x0 - 60
        mid = LAK + side * 6.5
        A, M, B = (hnode(x, mid, deck_y(x)) for x in (ends[0], xs, ends[1]))
        path = lambda a, b, zz: (lambda x: np.c_[x, deck_y(x), 0 * x + zz])(
            np.linspace(a, b, max(2, int(abs(b - a) / 18) + 1))
        )
        E1, E2 = (
            hedge(A, M, path(ends[0], xs, mid), 0, 'Gardiner Expressway', 11, 3, 1),
            hedge(M, B, path(xs, ends[1], mid), 0, 'Gardiner Expressway', 11, 3, 1),
        )
        L = [[], []]
        for zz in (2.85, 6.525, 10.175):
            for E, a, b, l in ((E1, ends[0], xs, L[0]), (E2, xs, ends[1], L[1])):
                l.append(add_lane(Lane(path(a, b, LAK + side * zz), 0, 90, E.id, 1)))
                E.lanes[1].append(l[-1])
        for l in L:
            for a, b in zip(l, l[1:]):
                a.side[1], b.side[0] = b.id, a.id
        for a, b in zip(*L):
            a.next.append(b.id)
        n = RAMPS[f'{key}_node']
        outer = LAK + side * 10.175
        r = np.linspace(xs, x1, 40)
        if key == 'off':  # leaves the outer lane, comes down beside the deck, joins Lake Shore eastbound
            zz = np.where(r < x0, outer + (z - outer) * smooth((r - xs) / (x0 - xs)), z)
            p = np.c_[r, ramp_y(key, r), zz]
            tgt = n.arms['x', 1].lanes[1]
            tgt = [l for l in tgt if l.kind == 0][-1]
            j = bend(p[-1][[0, 2]], (1, 0), tgt.p[0][[0, 2]], (1, 0), 40)
            yj = y2(j)
            yj[0] = p[-1]
            p = np.r_[p, yj[1:]]
            e = hedge(
                M,
                n,
                np.r_[[[M.x, M.y, M.z]], p[4:-3], [[n.x, float(road_level([n.x], [n.z], G.road)[0][0]), n.z]]],
                1,
                'York Street exit',
                RAMP_W,
                1,
                1,
            )
            l = add_lane(Lane(p, 0, 50, e.id, 1))
            e.lanes[1].append(l)
            L[0][-1].next.append(l.id)
            l.next = [tgt.id]
        else:
            src = [l for l in n.arms['x', 1].lanes[-1] if l.kind == 0][-1]
            j = bend(src.p[-1][[0, 2]], (-1, 0), (x1, z), (-1, 0), 14)
            r = np.linspace(x1, xs, 40)
            zz = np.where(r > x0, z, outer + (z - outer) * smooth((r - xs) / (x0 - xs)))
            p = np.r_[y2(j)[:-1], np.c_[r, ramp_y(key, r), zz]]
            p[0] = src.p[-1]
            e = hedge(
                n,
                M,
                np.r_[[[n.x, float(road_level([n.x], [n.z], G.road)[0][0]), n.z]], p[3:-4], [[M.x, M.y, M.z]]],
                1,
                'Jarvis Street on-ramp',
                RAMP_W,
                1,
                1,
            )
            l = add_lane(Lane(p, 0, 50, e.id, 1))
            e.lanes[1].append(l)
            src.next.append(l.id)
            l.next = [L[1][-1].id]


smooth = lambda u: (lambda c: c * c * (3 - 2 * c))(np.clip(u, 0, 1))


# ------------------------------------------------------------------------------------------------ walking, stops
def build_walks(G):
    P, E, at = [], [], {}

    def corner(n, sx, sz):
        k = (n.id, sx, sz)
        if k not in at:
            x, z = n.x + sx * (n.st['z'].W / 2 + CURB + WALK * 0.52), n.z + sz * (n.st['x'].W / 2 + CURB + WALK * 0.52)
            at[k] = len(P)
            P.append((x, float(S(x, z)), z))
        return at[k]

    for e in edges:
        if e.s is None:
            continue
        for side in (1, -1):  # skip the shared ends at the ramp nodes: their sidewalks run through
            if e.a.st and e.b.st:
                q = (
                    [corner(e.a, 1, side), corner(e.b, -1, side)]
                    if e.s.axis == 'x'
                    else [corner(e.a, side, 1), corner(e.b, side, -1)]
                )
                E.append((*q, 0, 3.2, -1, 0, e.id))
    lak = [e for e in edges if e.s and not (e.a.st and e.b.st)]
    ends = sorted({n.x: n for e in lak for n in (e.a, e.b) if n.st}.values(), key=lambda n: n.x)
    for a, b in zip(ends, ends[1:]):
        if any(e.a in (a,) for e in lak) and any(e.b is b for e in lak):
            for side in (1, -1):
                E.append((corner(a, 1, side), corner(b, -1, side), 0, 3.2, -1, 0, a.arms['x', 1].id))
    for n in nodes:
        if len(n.st) < 2:
            continue
        for (ax, d), q in {
            ('x', 1): ((1, -1), (1, 1)),
            ('x', -1): ((-1, -1), (-1, 1)),
            ('z', 1): ((-1, 1), (1, 1)),
            ('z', -1): ((-1, -1), (1, -1)),
        }.items():
            a, b = corner(n, *q[0]), corner(n, *q[1])
            arm = n.arms.get((ax, d))
            E.append((a, b, 1, 3.0, n.sig, 2 if ax == 'z' else 3, arm.id) if arm else (a, b, 0, 3.2, -1, 0, -1))
    for zone in ('parks', 'square'):  # a cross of paths, tied to the nearest corners
        for g in polys(G.zones[zone]):
            x0, z0, x1, z1 = g.bounds
            c = ((x0 + x1) / 2, (z0 + z1) / 2)
            Q = [(x0 + 1, z0 + 1), (x1 - 1, z0 + 1), (x1 - 1, z1 - 1), (x0 + 1, z1 - 1)]
            m = len(P)
            P += [(x, float(S(x, z)), z) for x, z in [c, *Q]]
            E += [(m, m + 1 + i, 2 if zone == 'parks' else 3, 2.5, -1, 0, -1) for i in range(4)]
            for i, (x, z) in enumerate(Q):
                j = min(at.values(), key=lambda j: math.hypot(P[j][0] - x, P[j][2] - z))
                E.append((m + 1 + i, j, 2, 2.0, -1, 0, -1)) if math.hypot(P[j][0] - x, P[j][2] - z) < 60 else None
    return np.array(P, np.float32), E


def build_stops():
    out = []
    REF = {
        'Queen Street': '501 301',
        'King Street': '504 304',
        'Dundas Street': '505',
        'Spadina Avenue': '510 310',
        'Queens Quay': '509',
        'Sherbourne Street': '75',
    }
    for l in lanes:
        if l.kind not in (1, 2) or l.edge < 0 or l.sig < 0:
            continue
        e = edges[l.edge]
        s, n = e.s, (e.b if l.dir > 0 else e.a)
        L = float(np.hypot(*np.diff(l.p[:, [0, 2]], axis=0).T).sum())
        if L < 60:
            continue
        u = e.i1 - 14 if l.dir > 0 else e.i0 + 14
        t = l.dir * (s.W / 2 + CURB + 1.6)
        x, z = s.xz(u, t)
        f = s.xz(u, 0) - [x, z]
        other = n.st['z' if s.axis == 'x' else 'x']
        out.append(
            (
                (x, float(S(x, z)), z, yaw_of(f / np.hypot(*f))),
                f'{e.name} at {other.name(n.x)}',
                REF.get(s.base, ''),
                l.id,
                L - 4.0,
            )
        )
    return out


# ------------------------------------------------------------------------------------------------ buildings
def cut_buildings():
    """Massing polygons of the area -> per building: id, base ring stack [(y0, y1, MultiPolygon)], height."""
    from slices import slice_building, clean as tidy

    t0 = time.time()
    d = np.load(f'{ROOT}/.cache/stage/massing_region.npz')
    P, st, own, bid, H = d['pts'].astype(np.float64), d['starts'], d['owner'], d['id'], d['height'].astype(np.float64)
    first = P[st[:-1]]
    k = (
        (first[:, 0] > LAND[0] + 5)
        & (first[:, 0] < LAND[2] - 5)
        & (first[:, 1] > LAND[1] + 5)
        & (first[:, 1] < SHORE - 25)
    )
    idx = np.flatnonzero(k)
    ids = bid[own[idx]]
    o = np.argsort(ids, kind='stable')
    idx, ids = idx[o], ids[o]
    out = []
    for grp in np.split(np.arange(len(idx)), np.flatnonzero(np.diff(ids)) + 1):
        r = idx[grp]
        n = np.diff(np.c_[st[r], st[r + 1]], axis=1).ravel()
        a = np.hypot(*(P[st[r + 1] - 1] - P[st[r]]).T)
        r = r[n >= 4]
        h = H[own[r]]
        ok = np.isfinite(h) & (h > 2.2)
        r, h = r[ok], h[ok]
        if not len(r):
            continue
        if len(r) > 6000:
            q = np.linspace(0, len(r) - 1, 6000).astype(int)
            q = np.unique(
                np.r_[
                    q,
                    np.argsort(
                        -np.array(
                            [
                                abs(
                                    np.dot(P[st[i] : st[i + 1] - 1, 0], P[st[i] + 1 : st[i + 1], 1])
                                    - np.dot(P[st[i] + 1 : st[i + 1], 0], P[st[i] : st[i + 1] - 1, 1])
                                )
                                for i in r
                            ]
                        )
                    )[:400],
                ]
            )
            r, h = r[q], h[q]
        rings = [P[st[i] : st[i + 1]] for i in r]
        try:
            segs = (
                slice_building(rings, h, 0.0)
                if len(r) > 1
                else [(0.0, float(h[0]), tidy(Polygon(rings[0]), 0.25, 0.08, 6.0))]
            )
        except Exception:
            continue
        segs = [(a, b, g) for a, b, g in segs if not g.is_empty]
        if segs:
            out.append((int(ids[grp[0]]), segs))
    os.makedirs(CACHE, exist_ok=True)
    pickle.dump(out, open(f'{CACHE}/bld.pkl', 'wb'))
    print(len(out), 'buildings', f'{time.time() - t0:.0f}s')


SHOPS = 'Corner Variety|Lucky Dumpling House|Grange Books|Queen Hardware|Maple Dry Cleaners|Nguyen Tailors|The Copper Kettle|Halifax Fish and Chips|Sunny Fruit Market|Old Town Records|Red Lantern|Harbour Coffee|Blue Door Barbers|Golden Patty|Little Lisbon Bakery|Spadina Fabrics|Roti Hut|Union Bagels|Kingbridge Pharmacy|Pho Hoa Binh|East End Cycles|Beaver Tails and More|Tortoise Toys|Moss Park Laundromat|Parkside Optical|The Night Owl|Garden Falafel|St Clair Shoes|Fourth Wall Gallery|Carnival Costumes|Velvet Lounge|Noodle Bar 88|Cheap Mondays Vintage|Ink and Paper|City Loans|Bellwoods Butcher'.split(
    '|'
)
BC = json.load(open(f'{ROOT}/data/building_classes.json'))
BCLS = {c['name']: c for c in BC['classes']}
WALLS = {w['name']: w['id'] for w in BC['walls']}


def build_buildings(G):
    """-> per building record + soups of LOD0, LOD1 in packed form"""
    src = pickle.load(open(f'{CACHE}/bld.pkl', 'rb'))
    keep = G.block
    names = Strings()
    B, shops, foot = [], [], []
    keep = keep.difference(
        shapely.union_all(
            [
                box(DECK_X[0] - 40, LAK - 17, DECK_X[1] + 40, LAK + 17),
                *(box(min(a, b) - 70, z - 4.5, max(a, b) + 20, z + 4.5) for a, b, z in (RAMPS['off'], RAMPS['on'])),
            ]
        )
    )
    parks = shapely.union_all([G.zones[k] for k in ('parks', 'square', 'lanes', 'lots')])
    shapely.prepare(keep)
    shapely.prepare(parks)
    walk = G.walk
    shapely.prepare(walk)
    raw = []
    for cid, segs in src:
        g0 = segs[0][2]
        a = g0.area
        if a < 18 or g0.intersection(keep).area < 0.72 * a or g0.intersection(parks).area > 0.25 * a:
            continue
        q = [(y0, y1, clean(g.intersection(keep))) for y0, y1, g in segs]
        q = [(y0, y1, shapely.MultiPolygon([p for p in polys(g) if p.area > 6])) for y0, y1, g in q]
        q = [s for s in q if not s[2].is_empty]
        if q:
            raw.append((cid, q))
    tree = shapely.STRtree([q[0][2] for _, q in raw])
    for bi, (cid, segs) in enumerate(raw):
        g0 = segs[0][2]
        top = segs[-1][1]
        c = g0.centroid
        y = float(min(S(*np.array(p.exterior.coords).T).min() for p in g0.geoms))
        r = np.array(shapely.minimum_rotated_rectangle(g0).exterior.coords)[:-1]
        e0, e1 = r[1] - r[0], r[2] - r[1]
        ax = e0 if np.hypot(*e0) >= np.hypot(*e1) else e1
        ex, ez = max(np.hypot(*e0), np.hypot(*e1)) / 2, max(0.5, min(np.hypot(*e0), np.hypot(*e1)) / 2)
        ax = ax / np.hypot(*ax)
        mid = r.mean(0)
        a = g0.area
        u = rng.random()
        k = (
            'laneway_garage'
            if top < 4 and a < 70
            else 'shop_row'
            if near_shop_street(c.coords[0], 26) and top < 16
            else ('bay_gable' if u < 0.6 else 'cottage' if u < 0.8 else 'annex_house')
            if top < 13 and a < 260
            else 'small_office'
            if top < 16
            else 'warehouse'
            if top < 28 and u < 0.7
            else 'precast_office'
            if top < 45
            else (
                'glass_office'
                if u < 0.4
                else 'black_steel'
                if u < 0.5
                else 'glass_condo'
                if u < 0.85
                else 'slab_apartment'
            )
            if a < 3600
            else 'limestone_bank'
        )
        near = [j for j in tree.query(g0.buffer(0.6)) if j != bi]
        party = shapely.union_all([raw[j][1][0][2] for j in near]).buffer(0.6) if near else None
        lod0, lod1, wid, shopped, front = [], [], 0, False, 0
        for si, (y0, y1, g) in enumerate(segs):
            for p in polys(shapely.simplify(g, 0.06)):
                p = shapely.geometry.polygon.orient(p, 1.0)
                for ring in [p.exterior, *p.interiors]:
                    q = np.array(ring.coords)
                    A, C = q[:-1], q[1:]
                    d = C - A
                    L = np.hypot(*d.T)
                    m = L > 0.05
                    A, C, d, L = A[m], C[m], d[m], L[m]
                    if not len(L):
                        continue
                    n = np.c_[d[:, 1], -d[:, 0]] / L[:, None]
                    mid_ = (A + C) / 2
                    dist = shapely.distance(shapely.points(mid_ + n * 1.0), walk)
                    probe = shapely.distance(shapely.points(mid_ + n * 4.0), walk)
                    st = (dist < 3.5) & (probe <= dist + 0.01)
                    kind = np.where(st, 1, 2)
                    if party is not None:
                        kind[shapely.contains_xy(party, *(mid_ + n * 0.3).T) & ~st] = 3
                    lo = np.full(len(L), y + y0 - (1.5 if si == 0 else 0))
                    hi = np.full(len(L), y + y1)
                    w = wid + np.arange(len(L))
                    wid += len(L)
                    shop = np.zeros(len(L), int)
                    if si == 0 and k in ('shop_row', 'warehouse', 'small_office', 'glass_condo') and (kind == 1).any():
                        for j in np.flatnonzero((kind == 1) & (L > 4.2)):
                            s = near_shop_street(mid_[j])
                            if s is None:
                                continue
                            m_ = max(1, round(L[j] / 6.2))
                            wd = L[j] / m_
                            kd = int(rng.integers(1, 6))
                            shop[j] = kd
                            shopped = True
                            r_ = -d[j] / L[j]
                            for q_ in range(m_):
                                o_ = C[j] + r_ * wd * q_
                                shops.append(
                                    (
                                        bi,
                                        (
                                            o_[0],
                                            float(S(*o_)),
                                            o_[1],
                                            r_[0],
                                            r_[1],
                                            wd,
                                            min(4.2, max(2.6, y1 * 0.6)),
                                            kd,
                                        ),
                                        names(SHOPS[int(rng.integers(len(SHOPS)))]),
                                    )
                                )
                    front += float(L[kind == 1].sum())
                    lod0.append(quads(A, C, n, L, lo, hi, y, bi, wall_word(L, kind, shop, w)))
            above = segs[si + 1][2] if si + 1 < len(segs) else None
            roof = clean(g.difference(above)) if above is not None else g
            for p in polys(roof):
                lod0.append(cap(p, y + y1, bi, 4, wid))
                wid += 1
        # LOD1: at most three prisms, chosen so that the silhouette survives
        cut = (
            [0]
            + sorted(
                np.argsort(
                    [-(segs[i - 1][2].area - segs[i][2].area) * (top - segs[i][0]) for i in range(1, len(segs))]
                )[:2]
                + 1
            )
            if len(segs) > 1
            else [0]
        )
        for j, i0 in enumerate(cut):
            i1 = cut[j + 1] if j + 1 < len(cut) else len(segs)
            g = shapely.simplify(segs[i0][2], 0.15 if j == 0 else 0.8)
            y0, y1 = (segs[i0][0], segs[i1 - 1][1])
            nxt = segs[i1][2] if i1 < len(segs) else None
            for p in polys(g):
                p = shapely.geometry.polygon.orient(p, 1.0)
                q = np.array(p.exterior.coords)
                A, C = q[:-1], q[1:]
                d = C - A
                L = np.hypot(*d.T)
                n = np.c_[d[:, 1], -d[:, 0]] / np.maximum(L, 1e-6)[:, None]
                lod1.append(
                    quads(
                        A,
                        C,
                        n,
                        L,
                        np.full(len(L), y + y0 - (1.5 if j == 0 else 0)),
                        np.full(len(L), y + y1),
                        y,
                        bi,
                        wall_word(L, 2, 0, np.arange(len(L))),
                    )
                )
                lod1.append(cap(Polygon(p.exterior), y + y1, bi, 4, 0))
        s = near_street(mid)
        q_ = BCLS[k]
        era = {
            'glass_office': 7,
            'glass_condo': 7,
            'black_steel': 4,
            'precast_office': 5,
            'slab_apartment': 5,
            'small_office': 4,
            'warehouse': 2,
            'limestone_bank': 3,
        }.get(k, 1)
        wall = WALLS[
            {
                'glass_office': 'glass',
                'glass_condo': 'glass',
                'black_steel': 'dark_metal',
                'precast_office': 'precast',
                'slab_apartment': 'concrete',
                'small_office': 'concrete',
                'warehouse': 'dark_brick',
                'limestone_bank': 'limestone',
                'laneway_garage': 'siding',
            }.get(k, 'red_brick' if u < 0.4 else 'buff_brick')
        ]
        gf, fh = min(q_['ground'], top), q_['floor']
        B.append(
            Edge(
                cid=cid,
                base=y,
                height=top,
                c=mid,
                ax=ax,
                e=(ex, ez),
                cls=q_['id'],
                levels=1 + max(0, round((top - gf) / fh)),
                eave=top,
                gf=gf,
                fh=fh,
                plinth=q_['plinth'],
                f=(0.0, 1.0)
                if s is None
                else (
                    (0.0, math.copysign(1, s.at - mid[1])) if s.axis == 'x' else (math.copysign(1, s.at - mid[0]), 0.0)
                ),
                num=int(rng.integers(2, 900)),
                era=era,
                seed=int(rng.integers(1 << 32)),
                flags=(2 if s and s.cls <= 3 else 0) | (8 if shopped else 0),
                wall=wall,
                name=0,
                street=s.name(mid[0]) if s else '',
                lod0=join(lod0),
                lod1=join(lod1),
                foot=g0,
            )
        )
        foot += list(g0.geoms)
    print(
        len(B),
        'buildings',
        len(shops),
        'storefronts',
        sum(len(b.lod0[1]) for b in B),
        'LOD0 tris',
        sum(len(b.lod1[1]) for b in B),
        'LOD1 tris',
    )
    return B, shops, names, shapely.STRtree(foot), foot


def near_street(p):
    d = [
        (abs((p[1] if s.axis == 'x' else p[0]) - s.at), i)
        for i, s in enumerate(STREETS)
        if s.lo - 9 <= (p[0] if s.axis == 'x' else p[1]) <= s.hi + 9
    ]
    m = min(d) if d else (1e9, 0)
    return STREETS[m[1]] if m[0] < 70 else None


def near_shop_street(p, reach=5):
    for s in STREETS:
        if (
            's' in s.opt
            and s.lo < (p[0] if s.axis == 'x' else p[1]) < s.hi
            and abs((p[1] if s.axis == 'x' else p[0]) - s.at) < s.W / 2 + WALK + reach
        ):
            return s
    return None


def quads(A, C, n, L, lo, hi, base, bi, extra):
    """walls between ring points A -> C (counter-clockwise ring in x, z): seen from outside the left end is C. The four vertices of a wall follow each other"""
    N = len(A)
    z = 0 * L
    k = lambda *q: np.stack(q, 1).reshape(4 * N, -1)
    p = k(
        np.c_[C[:, 0], lo, C[:, 1]],
        np.c_[A[:, 0], lo, A[:, 1]],
        np.c_[A[:, 0], hi, A[:, 1]],
        np.c_[C[:, 0], hi, C[:, 1]],
    )
    uv = k(np.c_[z, lo - base], np.c_[L, lo - base], np.c_[L, hi - base], np.c_[z, hi - base])
    i = 4 * np.arange(N)
    return world(p, np.repeat(np.c_[n[:, 0], z, n[:, 1]], 4, 0), uv, bi, np.repeat(extra, 4)), np.stack(
        [np.c_[i, i + 1, i + 2], np.c_[i, i + 2, i + 3]], 1
    ).reshape(-1, 3)


def cap(p, y, bi, kind, wid):
    q, t = triangulate(p)
    return world(np.c_[q[:, 0], np.full(len(q), y), q[:, 1]], [0, 1, 0], q, bi, wall_word(0, kind, 0, wid)), t


def join(parts):
    o, V, T = 0, [], []
    [(V.append(v), T.append(t + sum(map(len, V[:-1])))) for v, t in parts]
    return np.concatenate(V), np.concatenate(T)


# ------------------------------------------------------------------------------------------------ dressing
class Dress:
    def __init__(s, G, tree, foot, names):
        s.G, s.tree, s.foot, s.names, s.p, s.trees, s.links = G, tree, foot, names, [], [], []

    def free(s, x, z, r=0.3):
        return not any(s.foot[i].distance(shapely.Point(x, z)) < r for i in s.tree.query(shapely.Point(x, z).buffer(r)))

    def put(s, kind, x, z, yaw, seed=None, name=0, y=None, check=True):
        if check and not s.free(x, z):
            return False
        s.p.append(
            (
                PROP[kind],
                x,
                float(S(x, z)) if y is None else y,
                z,
                yaw,
                int(rng.integers(1 << 32)) if seed is None else seed,
                name,
            )
        )
        return True

    def tree_at(s, x, z, k=None):
        if s.free(x, z, 1.5):
            sp = SPECIES[rng.choice(len(SPECIES), p=SHARE) if k is None else k]
            f = rng.uniform(0.6, 1.2)
            s.trees.append((SPECIES.index(sp), x, float(S(x, z)), z, sp['h'] * f, sp['crown'] * f / 2))


SPECIES = json.load(open(f'{ROOT}/data/trees.json'))['species']
SHARE = np.array([s['share'] for s in SPECIES])
SHARE = SHARE / SHARE.sum()


def dress(G, D, stops, B):
    N = D.names
    side = lambda s, u, t: (
        s.xz(u, t),
        yaw_of(HEAD[s.axis, 1] if False else tuple((s.xz(u, 0) - s.xz(u, t)) / max(1e-6, abs(t)))),
    )
    for e in edges:
        s = e.s
        if s is None:
            continue
        a, b, h = e.i0 - 2, e.i1 + 2, s.W / 2 + CURB
        tram = 't' in s.opt or 'T' in s.opt
        local = s.cls >= 5
        lamp = (
            'lamp_acorn'
            if local
            else 'lamp_globe'
            if s.base.startswith('Univ')
            else 'lamp_ped'
            if s.base.startswith('Queens')
            else 'lamp_cobra'
        )
        step = 24.0 if lamp != 'lamp_cobra' else 34.0
        under = s.at == LAK and s.axis == 'x'
        for t in (1, -1):
            last = None
            for i, u in enumerate(np.arange(a + 4 + (step / 2 if t < 0 else 0), b - 3, step)):
                (x, z), yw = side(s, u, t * (h + 0.5))
                if not under:
                    D.put(lamp, x, z, yw, check=False)
                if tram and i % 1 == 0:
                    D.put('catenary_pole', *side(s, u + 1.2, t * (h + 0.5))[0], yw, check=False)
                    q, r = side(s, u + 1.2, h + 0.5), side(s, u + 1.2, -h - 0.5)
                    t > 0 and D.links.append((*pt(q[0]), q[1], *pt(r[0]), r[1], 1))
                if 'h' in s.opt and t > 0:
                    (x, z), yw = side(s, u, t * (h + 0.8))
                    D.put('hydro_pole', x, z, yw, check=False)
                    last is not None and D.links.append((*last, *pt((x, z)), yw, 0))
                    last = (*pt((x, z)), yw)
            if 'g' in s.opt:
                [
                    D.tree_at(*side(s, u + rng.uniform(-1, 1), t * (h + 1.3))[0])
                    for u in np.arange(a + 9, b - 6, 11.0 if local else 13.0)
                ]
            for u in np.arange(a + 14, b - 8, 90.0):
                D.put('hydrant', *side(s, u, t * (h + 0.7))[0], side(s, u, t)[1])
            for k, gap, o in (
                ('bin', 70, 0.8),
                ('bench', 95, 1.4),
                ('bike_ring', 28, 0.8),
                ('bike_parked', 56, 0.9),
                ('news_box', 160, 0.7),
                ('mailbox', 300, 0.8),
                ('relay_box', 260, 1.0),
                ('pay_station', 120, 0.7),
                ('planter', 85, 1.3),
                ('signal_cabinet', 400, 1.2),
                ('steam_vent', 210, 0.6),
                ('pigeons', 330, 2.4),
            ):
                if local and k not in ('bin', 'hydrant'):
                    continue
                for u in np.arange(a + 6 + rng.uniform(0, gap), b - 5, gap):
                    D.put(k, *side(s, u, t * (h + o))[0], side(s, u, t)[1])
            if 'p' in s.opt:
                [
                    D.put('sign_parking', *side(s, u, t * (h + 0.5))[0], side(s, u, t)[1])
                    for u in np.arange(a + 20, b - 10, 46.0)
                ]
            if s.cls <= 3 and b - a > 90:
                hd = HEAD[s.axis, t]
                D.put('sign_speed', *side(s, (a + b) / 2, t * (h + 0.5))[0], yaw_of((-hd[0], -hd[1])))
            if local:
                [
                    D.put(k, *side(s, u, t * (h + 4.4))[0], side(s, u, t)[1])
                    for k in ('fence_iron', 'hedge', 'fence_wood', 'bags', 'bin_res')
                    for u in np.arange(a + rng.uniform(4, 30), b - 5, 47.0)
                ]
        if 's' in s.opt and s.axis == 'x':
            [
                D.put('patio', *side(s, u, t * (h - 1.1))[0], side(s, u, t)[1])
                for t in (1, -1)
                for u in np.arange(a + 40, b - 30, 150.0)
            ]
    for n in nodes:
        if len(n.st) < 2:
            continue
        hx, hz = n.st['z'].W / 2 + CURB + 0.6, n.st['x'].W / 2 + CURB + 0.6
        nx, nz = N(n.st['x'].name(n.x)), N(n.st['z'].name(n.x))
        D.put('sign_street', n.x + hx + 2.2, n.z + hz + 1.2, 0.0, name=nx | nz << 16)
        for (ax, d), e in n.arms.items():  # traffic arriving on this arm heads (ax, -d)
            f = HEAD[ax, -d]
            r = (-f[1], f[0])
            o, w = (hx, hz) if ax == 'x' else (hz, hx)
            inc = e.lanes[-d]
            seed = int(rng.integers(256)) << 24
            if not any(l.kind in (0, 2) for l in inc):
                D.put(
                    'sign_oneway',
                    n.x - f[0] * (o + 1) + r[0] * (w + 2.4),
                    n.z - f[1] * (o + 1) + r[1] * (w + 2.4),
                    yaw_of(f),
                )
                continue
            if n.ctrl == 1:
                g, pg = (0, 2) if ax == 'x' else (1, 3)
                cross = nz if ax == 'x' else nx
                far = (n.x + f[0] * (o + 1.8) + r[0] * (w + 1.6), n.z + f[1] * (o + 1.8) + r[1] * (w + 1.6))
                D.put(
                    'signal_mast', *far, yaw_of((-r[0], -r[1])), n.sig | g << 16 | pg << 20 | seed, cross, check=False
                )
                for q in (1, -1):
                    D.put(
                        'signal_pole',
                        n.x - f[0] * (o + 1.4) + q * r[0] * (w + 1.6),
                        n.z - f[1] * (o + 1.4) + q * r[1] * (w + 1.6),
                        yaw_of((-f[0], -f[1])),
                        n.sig | (g if q > 0 else 15) << 16 | pg << 20 | seed,
                        check=False,
                    )
            elif n.ctrl == 3 and e.s.cls > 4 or n.ctrl == 2:
                D.put(
                    'sign_stop',
                    n.x - f[0] * (o + REACH + 0.5) + r[0] * (w + 0.3),
                    n.z - f[1] * (o + REACH + 0.5) + r[1] * (w + 0.3),
                    yaw_of((-f[0], -f[1])),
                    check=False,
                )
    for i, (p, name, refs, *_) in enumerate(stops):
        D.put('sign_ttc', p[0], p[2], p[3], name=N(f'{refs}|{name}'), check=False)
        f = (-math.sin(p[3]), -math.cos(p[3]))
        if i % 2 == 0:
            D.put('shelter', p[0] - f[0] * 1.2 + f[1] * 6, p[2] - f[1] * 1.2 - f[0] * 6, p[3])
    for x in np.arange(DECK_X[0] + 12, DECK_X[1], 40.0):
        D.put('lamp_highway', x, LAK, 0.0, y=float(deck_y(x)) + 0.95, check=False)
    for x, d, txt in (
        (-1000, 1, 'York St, Bay St, Yonge St|EXIT 1 km'),
        (-840, 1, 'York St|EXIT'),
        (820, -1, 'Spadina Ave, Lake Shore Blvd|2 km'),
        (0, -1, 'Gardiner Expressway West'),
    ):
        D.put('gantry', x, LAK + d * 13.6, yaw_of((-d, 0)), name=N(txt), y=float(deck_y(x)), check=False)
    for z in ('parks', 'square'):
        for g in polys(G.zones[z]):
            x0, z0, x1, z1 = g.bounds
            n = int(g.area / (150 if z == 'parks' else 700))
            q = np.c_[rng.uniform(x0 + 3, x1 - 3, 3 * n), rng.uniform(z0 + 3, z1 - 3, 3 * n)]
            [D.tree_at(*p) for p in q[shapely.contains_xy(g, *q.T)][:n]]
            for k, m in (
                (
                    ('bench', 6),
                    ('lamp_ped', 5),
                    ('picnic_table', 3),
                    ('squirrel', 3),
                    ('statue', 1),
                    ('fountain', 1),
                    ('playground', 1),
                    ('flag_pole', 2),
                    ('raccoon', 1),
                    ('bin', 3),
                )
                if z == 'parks'
                else (
                    ('fountain', 1),
                    ('bollard', 14),
                    ('flag_pole', 5),
                    ('planter', 12),
                    ('bench', 10),
                    ('lamp_globe', 8),
                    ('hotdog_cart', 2),
                    ('food_truck', 2),
                    ('pigeons', 4),
                    ('phone_booth', 1),
                )
            ):
                for _ in range(m):
                    D.put(k, rng.uniform(x0 + 4, x1 - 4), rng.uniform(z0 + 4, z1 - 4), rng.uniform(-3.1, 3.1))
    for x in np.arange(-540, -380, 7.0):
        D.put('muskoka_chair', x, SHORE - 5, math.pi + rng.uniform(-0.4, 0.4))
        rng.random() < 0.4 and D.put('umbrella_beach', x + 2, SHORE - 7, 0.0)
    for x, z in ((-630, 1343), (-610, 1343), (70, 1343), (92, 1343), (575, 1343), (590, 1343)):
        D.put('boat', x, z, rng.uniform(-0.2, 0.2), y=WATER_Y, check=False)
    D.put('ferry', -120, 1420, 1.4, y=WATER_Y, check=False)
    [
        D.put('guardrail', x, SHORE - 0.5, math.pi)
        for x in np.arange(-1320, 1070, 4.0)
        if S(x, SHORE - 0.5) > 0 and G.land.contains(shapely.Point(x, SHORE - 0.4))
    ]
    s = next(q for q in STREETS if q.base == 'Adelaide Street')
    u0, t = -240, s.strips[0][3] - 0.3  # construction zone: one lane of Adelaide closed
    [D.put('barrel', *s.xz(u0 + i * 5, t - max(0, 2.6 - i * 0.5))[:2], 0.0, check=False) for i in range(16)]
    [
        D.put(k, *s.xz(u0 + q, t - 1.7), 0.0, check=False)
        for k, q in (
            ('barrier_wood', 26),
            ('barrier_jersey', 32),
            ('barrier_jersey', 36),
            ('cone', 41),
            ('cone', 43),
            ('fence_construction', 48),
            ('hoarding', 55),
        )
    ]
    for x in (-700, 330):
        D.put('billboard', x, FRO + 40, 0.0)
    D.put('bikeshare_station', -60, QUE + 12.5, 0.0)
    D.put('bikeshare_station', 210, KIN + 13, 0.0)
    D.put('tree_guard', -90, QUE + 11.5, 0.0)
    stalls = []  # parking lots: two rows either side of an aisle
    for g in polys(G.zones['lots']):
        x0, z0, x1, z1 = g.bounds
        for z in np.arange(z0 + 4, z1 - 4, 16.0):
            stalls += [
                (x, float(S(x, zz)), zz, y)
                for x in np.arange(x0 + 3, x1 - 3, 2.8)
                for zz, y in ((z, math.pi), (z + 11, 0.0))
                if zz < z1 - 3 and D.free(x, zz, 2.6)
            ]
    return np.array(stalls, np.float32)


pt = lambda q: (float(q[0]), float(S(*q)), float(q[1]))


# ------------------------------------------------------------------------------------------------ global data
HOODS = [
    ('Kensington Market', (-1330, -800, -899, -140)),
    ('Grange Park', (-899, -800, -450, 53)),
    ('Discovery District', (-450, -800, 182, -140)),
    ('Garden District', (182, -800, 1075, 53)),
    ('Queen West', (-1330, -140, -899, 286)),
    ('City Hall', (-450, -140, 182, 53)),
    ('Entertainment District', (-899, 53, -450, 735)),
    ('Fashion District', (-1330, 286, -899, 735)),
    ('Financial District', (-450, 53, 182, 735)),
    ('St. Lawrence', (182, 53, 1075, 900)),
    ('CityPlace', (-1330, 735, -450, 1060)),
    ('Harbourfront', (-1330, 1060, 1075, 1352)),
    ('South Core', (-450, 735, 182, 1060)),
    ('Distillery', (182, 900, 1075, 1060)),
]


def write_global(G, B, stops, WP, WE, D, names):
    y = lambda x, z: road_level(np.atleast_1d(x), np.atleast_1d(z), G.road)[0]
    hood = lambda x, z: next((i for i, (_, b) in enumerate(HOODS) if b[0] <= x < b[2] and b[1] <= z < b[3]), 255)
    s = names
    a = {}
    np_ = np.array(
        [(n.x, getattr(n, 'y', None) if hasattr(n, 'y') else float(y(n.x, n.z)[0]), n.z) for n in nodes], np.float32
    )
    a['node_pos'] = np_
    a['node_signal'] = np.array([n.sig for n in nodes], np.int32)
    a['node_ctrl'] = np.array([n.ctrl for n in nodes], np.uint8)
    P = []
    for e in edges:
        if e.s:
            u = np.linspace(e.u0, e.u1, max(2, int((e.u1 - e.u0) / 12) + 1))
            q = e.s.xz(u, 0)
            P.append(np.c_[q[:, 0], y(*q.T), q[:, 1]])
            e.W, e.k = e.s.W, None
        else:
            P.append(e.pts)
        P[-1][0], P[-1][-1] = np_[e.a.id], np_[e.b.id]
    a['edge_ab'] = np.array([(e.a.id, e.b.id) for e in edges], np.uint32)
    a['edge_name'] = np.array([s(e.name) for e in edges], np.uint32)
    a['edge_cls'] = np.array([e.cls for e in edges], np.uint8)
    a['edge_limit'] = np.array([LIMIT[e.cls] for e in edges], np.uint8)
    a['edge_lanes'] = np.array([e.s.n if e.s else (e.k, 0) for e in edges], np.uint8)
    # one-way streets toward -axis: the format wants them running a -> b
    fl = [
        (1 if not e.s or 0 in e.s.n else 0)
        | (2 if e.layer else 0)
        | (8 if e.s and ('t' in e.s.opt or 'T' in e.s.opt) else 0)
        | (16 if e.s and 'b' in e.s.opt else 0)
        | (96 if e.s and 'p' in e.s.opt else 0)
        for e in edges
    ]
    flip = [bool(e.s and e.s.n[0] == 0) for e in edges]
    for i, f in enumerate(flip):
        if f:
            a['edge_ab'][i] = a['edge_ab'][i][::-1]
            a['edge_lanes'][i] = a['edge_lanes'][i][::-1]
            P[i] = P[i][::-1]
    a['edge_flags'] = np.array(fl, np.uint16)
    a['edge_width'] = np.array([e.W for e in edges], np.float32)
    a['edge_layer'] = np.array([e.layer for e in edges], np.int8)
    a['edge_hood'] = np.array([hood(*p[len(p) // 2][[0, 2]]) for p in P], np.uint8)
    a['edge_pts_at'], a['edge_pts'] = csr(P, np.float32, 3)
    L = lanes
    a['lane_edge'] = np.array([l.edge for l in L], np.int32)
    a['lane_dir'] = np.array([-l.dir if l.edge >= 0 and flip[l.edge] else l.dir for l in L], np.int8)
    a['lane_kind'] = np.array([l.kind for l in L], np.uint8)
    a['lane_turn'] = np.array([l.turn for l in L], np.uint8)
    a['lane_limit'] = np.array([l.limit for l in L], np.uint8)
    a['lane_side'] = np.array([l.side for l in L], np.int32)
    a['lane_stop'] = np.array([l.stop for l in L], np.float32)
    a['lane_signal'] = np.array([l.sig for l in L], np.int32)
    a['lane_group'] = np.array([l.grp for l in L], np.uint8)
    a['lane_pts_at'], a['lane_pts'] = csr([l.p for l in L], np.float32, 3)
    a['lane_next_at'], a['lane_next'] = csr([l.next for l in L], np.uint32)
    a['sig_pos'] = np.array([np_[g.n.id] for g in signals], np.float32)
    a['sig_time'] = np.array([(g.cycle, g.offset) for g in signals], np.float32)
    a['sig_groups_at'], a['sig_groups'] = csr([[(*t, q) for t, q, *_ in g.groups] for g in signals], np.float32, 3)
    a['sig_group_kind'] = np.array([k for g in signals for _, _, k, _ in g.groups], np.uint8)
    a['sig_group_yaw'] = np.array([yaw_of(HEAD[ax, 1]) for g in signals for *_, ax in g.groups], np.float32)
    a['walk_pos'] = WP
    a['walk_ab'] = np.array([e[:2] for e in WE], np.uint32)
    for i, (k, t) in enumerate(
        (('kind', np.uint8), ('width', np.float32), ('signal', np.int32), ('group', np.uint8), ('edge', np.int32))
    ):
        a['walk_' + k] = np.array([e[2 + i] for e in WE], t)
    a['stop_pos'] = np.array([p for p, *_ in stops], np.float32)
    a['stop_name'] = np.array([s(n) for _, n, *_ in stops], np.uint32)
    a['stop_refs'] = np.array([s(r) for _, _, r, *_ in stops], np.uint32)
    a['stop_kind'] = np.zeros(len(stops), np.uint8)
    a['stop_lane'] = np.array([l for *_, l, _ in stops], np.int32)
    a['stop_s'] = np.array([q for *_, q in stops], np.float32)
    LN = [
        ('501', 'Queen', 'Queen Street'),
        ('504', 'King', 'King Street'),
        ('505', 'Dundas', 'Dundas Street'),
        ('510', 'Spadina', 'Spadina Avenue'),
        ('509', 'Harbourfront', 'Queens Quay'),
    ]
    tr = []
    for i, (_, _, b) in enumerate(LN):
        st = next(q for q in STREETS if q.base == b)
        for k, d, t0, t1 in st.strips:
            if k in ('mixed', 'tram'):
                u = np.linspace(st.lo, st.hi, int((st.hi - st.lo) / 20))[::d]
                q = st.xz(u, (t0 + t1) / 2)
                tr.append((i, np.c_[q[:, 0], y(*q.T), q[:, 1]]))
    a['track_line'] = np.array([i for i, _ in tr], np.uint16)
    a['track_at'], a['track_pts'] = csr([p for _, p in tr], np.float32, 3)
    a['hood_name'] = np.array([s(n) for n, _ in HOODS], np.uint32)
    a['hood_at'], a['hood_pts'] = csr(
        [[(b[0], b[1]), (b[2], b[1]), (b[2], b[3]), (b[0], b[3])] for _, b in HOODS], np.float32, 2
    )
    a['region'] = np.array([(LAND[0], LAND[1]), (LAND[2], LAND[1]), (LAND[2], LAND[3]), (LAND[0], LAND[3])], np.float32)
    # coarse terrain
    st = 8.0
    X0, Z0, X1, Z1 = -1536 - 256, -1024 - 256, 1280 + 256, 2048 + 256
    w, h = int((X1 - X0) / st) + 1, int((Z1 - Z0) / st) + 1
    gx, gz = np.meshgrid(X0 + np.arange(w) * st, Z0 + np.arange(h) * st)
    wet = (gz > SHORE) | ((gz > SHORE - 40) & ~shapely.contains_xy(G.land, gx, gz) & (gx > LAND[0]) & (gx < LAND[2]))
    H = np.where(wet, WATER_Y - 3, S(gx, gz)).astype(np.float32)
    a['H'] = H
    c = np.full(H.shape, 3, np.uint8)
    for g, k in ((G.zones['homes'], 1), (G.zones['parks'], 6), (G.road, 2)):
        shapely.prepare(g)
        c[shapely.contains_xy(g, gx, gz)] = k
    out = (gx < LAND[0]) | (gx > LAND[2]) | (gz < LAND[1])
    c[out] = np.where(np.sin(gx[out] / 47) * np.sin(gz[out] / 61) > 0.1, 6, 1)
    ft = shapely.union_all(D.foot)
    shapely.prepare(ft)
    c[shapely.contains_xy(ft, gx, gz)] = 4
    c[wet] = 0
    a['landcls'] = c
    U = 0.25
    q = lambda r: np.round(np.asarray(r)[:, :2] / U).astype(np.int16)
    a['mapb_at'], a['mapb'] = csr(
        [q(np.array(shapely.simplify(p, 0.5).exterior.coords)[:-1]) for p in D.foot if p.area > 30], np.int16, 2
    )
    AR = [(0, box(LAND[0] - 2000, SHORE - 40, LAND[2] + 2000, 3400).difference(G.land))] + [
        (1, G.zones['parks']),
        (3, G.zones['square']),
    ]
    R = [
        (k + (128 if i else 0), np.array(r.coords)[:-1])
        for k, g in AR
        for p in polys(g)
        for i, r in enumerate([p.exterior, *p.interiors])
    ]
    a['mapa_kind'] = np.array([k for k, _ in R], np.uint8)
    a['mapa_at'], a['mapa'] = csr([q(r) for _, r in R], np.int16, 2)
    ML = [(0, [(LAND[0], 880), (LAND[2], 800)]), (1, [(-120, 1360), (-160, 2400)])]
    a['mapl_kind'] = np.array([k for k, _ in ML], np.uint8)
    a['mapl_at'], a['mapl'] = csr([q(r) for _, r in ML], np.int16, 2)
    pois = []
    big = [n for n in nodes if len(n.st) == 2 and n.ctrl == 1]
    KIND = ['landmark', 'food', 'park', 'culture', 'station', 'mission', 'view', 'sport']
    for i, n in enumerate(sorted(big, key=lambda n: hash((n.x * 7 + n.z * 13) % 97))[:46]):
        e = next(e for (ax, d), e in n.arms.items() if any(l.kind == 0 for l in e.lanes[-d] + e.lanes[d]))
        l = next(l for d in (1, -1) for l in e.lanes[d] if l.kind == 0)
        p = l.p[len(l.p) // 2]
        t = l.p[len(l.p) // 2 - 1] if len(l.p) > 2 else l.p[0]
        f = p - t
        f = f[[0, 2]] / max(1e-6, np.hypot(*f[[0, 2]]))
        A, C = n.st['x'], n.st['z']
        short = lambda q: q.base.rsplit(' ', 1)[0]
        pois.append(
            {
                'id': f'{short(A)}-{short(C)}'.lower().replace(' ', '-'),
                'name': f'{short(A)} and {short(C)}',
                'kind': KIND[i % len(KIND)],
                'pos': [round(float(v), 3) for v in p],
                'yaw': round(yaw_of(f), 4),
                'road': e.name,
                'hood': HOODS[h_][0] if (h_ := hood(p[0], p[2])) < 255 else '',
            }
        )
    gl = next(l for l in lanes if l.limit == 90 and l.p[0, 0] < l.p[-1, 0])
    m = len(gl.p) // 2
    pois.append(
        {
            'id': 'gardiner',
            'name': 'Gardiner Expressway',
            'kind': 'view',
            'pos': [round(float(v), 3) for v in gl.p[m]],
            'yaw': -math.pi / 2,
            'road': 'Gardiner Expressway',
            'hood': 'Harbourfront',
        }
    )
    meta = {
        'version': 1,
        'strings': s.list,
        'classes': [
            'motorway',
            'ramp',
            'primary',
            'secondary',
            'tertiary',
            'local',
            'lane',
            'service',
            'aisle',
            'pedestrian',
            'path',
        ],
        'H': {'x0': X0, 'z0': Z0, 'step': st, 'w': w, 'h': h},
        'map': {'unit': U},
        'pois': pois,
        'lines': [{'ref': r, 'name': n, 'kind': 'streetcar', 'color': '#da291c'} for r, n, _ in LN],
    }
    n = write(f'{OUT}/global.pack', meta, a)
    print(
        'global.pack',
        n >> 10,
        'kB',
        len(nodes),
        'nodes',
        len(edges),
        'edges',
        len(L),
        'lanes',
        len(signals),
        'signals',
        len(WE),
        'walks',
        len(stops),
        'stops',
        len(pois),
        'pois',
    )
    return hood


def far_buildings(n0):
    """Towers outside the area as rotated boxes, records included."""
    d = np.load(f'{ROOT}/.cache/stage/massing_far.npz')
    own = d['owner']
    ids = d['id'][own]
    st = d['starts']
    P = d['pts'].astype(np.float64)
    out = []
    big = {}
    for r in range(len(own)):
        q = P[st[r] : st[r + 1]]
        a = abs(np.dot(q[:-1, 0], q[1:, 1]) - np.dot(q[1:, 0], q[:-1, 1])) / 2
        k = ids[r]
        if k not in big or a > big[k][0]:
            big[k] = (a, q, float(d['height'][own[r]]), float(d['base'][own[r]]) - 75)
    for a, q, h, b in big.values():
        c = q.mean(0)
        if a < 260 or not np.isfinite(h + b) or h > 400 or np.hypot(*c) > 9000:
            continue
        r = np.array(shapely.minimum_rotated_rectangle(Polygon(q)).exterior.coords)
        out.append((Polygon(r), h, max(b, 0.0)))
    return out


# ------------------------------------------------------------------------------------------------ main
def main():
    T0 = time.time()
    say = lambda *a: print(f'{time.time() - T0:5.1f}s', *a, flush=True)
    build_graph()
    (gv, gt), G = build_ground()
    say('ground', len(gt), 'tris')
    mv, mt = build_marks(G)
    say('marks', len(mt))
    build_lanes(G)
    dv, dt = build_deck()
    qv, qt = quay(G)
    dt = np.concatenate([dt, qt + len(dv)])
    dv = np.concatenate([dv, qv])
    wv, wt = build_water(G)
    say('deck', len(dt), 'lanes', len(lanes))
    B, shops, bnames, tree, foot = build_buildings(G)
    say('buildings')
    names = Strings()
    [names(e.name) for e in edges]
    D = Dress(G, tree, foot, names)
    stops = build_stops()
    WP, WE = build_walks(G)
    stalls = dress(G, D, stops, B)
    say(len(D.p), 'props', len(D.trees), 'trees', len(D.links), 'wires', len(stalls), 'stalls')
    hood = write_global(G, B, stops, WP, WE, D, names)
    far = far_buildings(len(B))
    C = City(OUT)
    near, lod = collections.defaultdict(dict), collections.defaultdict(dict)
    for (v, t), k, d in (((gv, gt), 'g', near), ((mv, mt), 'm', near), ((dv, dt), 'd', near), ((wv, wt), 'w', lod)):
        for key, (a, b) in split_tiles(v, t).items():
            p = pack_ground(a, b)
            x = p[0].reshape(-1, 8)
            x[:, 7] = {'w': 0, 'm': 0xFFFFFFFF}.get(k, x[:, 7])
            d[key][k + 'v'], d[key][k + 'i'] = p
    say('split into', len(near), 'tiles')
    tile = lambda x, z: (math.floor(x / TILE), math.floor(z / TILE))
    by = collections.defaultdict(list)
    [by[tile(*b.c)].append(i) for i, b in enumerate(B)]
    sky = []
    for key, idx in by.items():
        for a, dst, k in (('lod0', near, 'b'), ('lod1', lod, 'c')):
            v, t = join([getattr(B[i], a) for i in idx])
            dst[key][k + 'v'], dst[key][k + 'i'] = v.reshape(-1), t.reshape(-1).astype(np.uint32)
        tall = [i for i in idx if B[i].height >= 25]
        tall and sky.append((key, join([B[i].lod1 for i in tall])))
    group = lambda rows, xz: (lambda m: [m[tile(*xz(r))].append(r) for r in rows] and m or m)(
        collections.defaultdict(list)
    )
    for key, r in group(shops, lambda r: B[r[0]].c).items():
        near[key].update(
            sb=np.array([q[0] for q in r], np.uint32),
            sp=np.array([q[1] for q in r], np.float32),
            sn=np.array([q[2] for q in r], np.uint32),
        )
    for key, r in group(D.p, lambda r: (r[1], r[3])).items():
        near[key].update(
            pt=np.array([q[0] for q in r], np.uint16),
            pp=np.array([q[1:5] for q in r], np.float32),
            pv=np.array([q[5] for q in r], np.uint32),
            pn=np.array([q[6] for q in r], np.uint32),
        )
    for key, r in group(stalls, lambda r: (r[0], r[2])).items():
        near[key]['kp'] = np.array(r, np.float32)
    for key, r in group(D.trees, lambda r: (r[1], r[3])).items():
        lod[key].update(tt=np.array([q[0] for q in r], np.uint8), tp=np.array([q[1:] for q in r], np.float32))
    for key, r in group(D.links, lambda r: (r[0], r[2])).items():
        lod[key].update(wl=np.array([q[:8] for q in r], np.float32), wk=np.array([q[8] for q in r], np.uint8))
    rows = []
    for key in sorted({*near, *lod}):
        n, l = near[key], lod[key]
        if 'gv' in n:
            l['lv'], l['li'] = ground_lod(n['gv'], n['gi'])
        if 'dv' in n:
            l['ev'], l['ei'] = n['dv'], n['di']
        rows.append(C.tile(*key, n, l))
    say('tiles', sum(r['bytes'] for r in rows) >> 10, 'kB near', sum(r['lod'] for r in rows) >> 10, 'kB lod')
    # skyline: tall buildings by tile, towers outside, land and lake to the horizon
    V, I, ST, o, oi = [], [], [], 0, 0
    for key, (v, t) in sky:
        V.append(v)
        I.append(t + o)
        ST.append((*key, oi, 3 * len(t)))
        o += len(v)
        oi += 3 * len(t)
    F = [
        join(
            [
                quads(
                    *(
                        lambda q: (
                            q[:-1],
                            q[1:],
                            np.c_[np.diff(q[:, 1]), -np.diff(q[:, 0])]
                            / np.maximum(np.hypot(*np.diff(q, axis=0).T), 1e-6)[:, None],
                            np.hypot(*np.diff(q, axis=0).T),
                        )
                    )(np.array(shapely.geometry.polygon.orient(p, 1.0).exterior.coords)),
                    np.full(4, b - 4),
                    np.full(4, b + h),
                    b,
                    len(B) + i,
                    wall_word(np.full(4, 30.0), 2),
                ),
                cap(p, b + h, len(B) + i, 4, 0),
            ]
        )
        for i, (p, h, b) in enumerate(far)
    ]
    fv, ft = join(F)
    lake, land = Soup(), Soup()
    hx0, hz0, hx1, hz1 = -1792, -1280, 1536, 2304
    fill(lake, box(-20480, SHORE, 20480, 20480).difference(box(LAND[0], 0, LAND[2], 2048)), 2048.0, 0, cls=0)
    lv, lt = lake.arrays()
    lv[:, 1] = WATER_Y
    fill(land, box(-12288, -12288, 12288, SHORE).difference(box(hx0, hz0, hx1, hz1)), 512.0, MATS['grass'], cls=9)
    nv, nt = land.arrays()
    nv[:, 1] = np.where(nv[:, 2] > SHORE - 5, 1.0, 2.0 + np.clip((SHORE - nv[:, 2]) * 0.012, 0, 110))
    isl = Soup()
    fill(
        isl,
        shapely.union_all([box(-900, 2700, 1500, 3100), box(-1700, 2200, -600, 2750), box(300, 2450, 700, 2600)])
        .buffer(60)
        .buffer(-30),
        256.0,
        MATS['grass'],
        cls=9,
    )
    iv, it = isl.arrays()
    iv[:, 1] = 1.2
    w = pack_ground(lv, lt)
    w[0].reshape(-1, 8)[:, 7] = 0
    l = pack_ground(np.concatenate([nv, iv]), np.concatenate([nt, it + len(nv)]))
    n = write(
        f'{OUT}/far.pack',
        {'version': 1},
        {
            'sv': np.concatenate(V).reshape(-1),
            'si': np.concatenate(I).reshape(-1).astype(np.uint32),
            'st': np.array(ST, np.int32),
            'fv': fv.reshape(-1),
            'fi': ft.reshape(-1).astype(np.uint32),
            'wv': w[0],
            'wi': w[1],
            'lv': l[0],
            'li': l[1],
        },
    )
    say('far.pack', n >> 10, 'kB', len(far), 'far towers')
    for p, h, b in far:
        q = np.array(p.exterior.coords)[:-1]
        e0, e1 = q[1] - q[0], q[2] - q[1]
        a = e0 if np.hypot(*e0) >= np.hypot(*e1) else e1
        B.append(
            Edge(
                cid=0,
                base=b,
                height=h,
                c=q.mean(0),
                ax=a / np.hypot(*a),
                e=(np.hypot(*a) / 2, min(np.hypot(*e0), np.hypot(*e1)) / 2),
                cls=BCLS['glass_condo']['id'],
                levels=round(h / 3),
                eave=h,
                gf=5.0,
                fh=3.0,
                plinth=0.0,
                f=(0.0, 1.0),
                num=0,
                era=6,
                seed=int(rng.integers(1 << 32)),
                flags=32,
                wall=WALLS['precast'],
                name=0,
                street='',
            )
        )
    A = lambda f, t: np.array([f(b) for b in B], t)
    n = write(
        f'{OUT}/buildings.pack',
        {'version': 1, 'count': len(B), 'strings': bnames.list},
        {
            'base': A(lambda b: b.base, np.float32),
            'height': A(lambda b: b.height, np.float32),
            'cx': A(lambda b: b.c[0], np.float32),
            'cz': A(lambda b: b.c[1], np.float32),
            'ax': A(lambda b: b.ax[0], np.float32),
            'az': A(lambda b: b.ax[1], np.float32),
            'ex': A(lambda b: b.e[0], np.float32),
            'ez': A(lambda b: b.e[1], np.float32),
            'cls': A(lambda b: b.cls, np.uint8),
            'levels': A(lambda b: min(b.levels, 255), np.uint8),
            'era': A(lambda b: b.era, np.uint8),
            'wall': A(lambda b: b.wall, np.uint8),
            'seed': A(lambda b: b.seed, np.uint32),
            'flags': A(lambda b: b.flags, np.uint32),
            'name': A(lambda b: b.name, np.uint32),
            'cid': A(lambda b: b.cid, np.uint32),
            'street': A(lambda b: bnames(b.street), np.uint32),
            'hood': A(lambda b: hood(*b.c), np.uint8),
            'eave': A(lambda b: b.eave, np.float32),
            'plinth': A(lambda b: b.plinth, np.float32),
            'gf': A(lambda b: b.gf, np.float32),
            'fh': A(lambda b: b.fh, np.float32),
            'fx': A(lambda b: b.f[0], np.float32),
            'fz': A(lambda b: b.f[1], np.float32),
            'num': A(lambda b: b.num, np.uint16),
        },
    )
    say('buildings.pack', n >> 10, 'kB')
    l = min(
        (l for l in lanes if l.kind == 0 and l.edge >= 0 and edges[l.edge].name == 'Bay Street' and l.dir < 0),
        key=lambda l: abs(l.p[len(l.p) // 2, 2] - 360),
    )
    p = l.p[len(l.p) // 2]
    C.finish(rows, {'pos': [round(float(v), 3) for v in p], 'yaw': 0.0})
    say('done')


if __name__ == '__main__':
    cut_buildings() if sys.argv[1:] == ['buildings'] else main()
