"""Ground and deck meshes of the tiles: pavement, gutters, curbs, sidewalks, yards, lots, parks, lake bed.
  ground.py [core | all | mini | x0,z0,x1,z1]      -> .cache/stage/tiles/{ix}_{iz}.ground.npz
How a tile is made: all outlines and mesh lines are noded into one planar arrangement on a 4 mm grid, so faces neither overlap nor leave holes. Each face gets a kind and a height zone,
is triangulated without new points, and its corners take their height from the fields of terrain.npz. Wherever two zones meet at different heights a wall is built: that is how curbs,
quays and underpass walls come about. Neighbouring tiles see the same lines and the same 4 m points on their border. Decks (decks.py) go through the same mill, sheet by sheet."""

import collections, math, os, sys, time
import numpy as np, shapely
import config as c
from config import *
from net import at, cum
from packing import ground_extra, oct_pack, reorder, weld, world
from terrain import Field, crown
import decks, decks_build, decks_rail, ground_plan, ground_cover, ground_water, marks
from decks import BAR_H, PAR_H
from ground_cover import COVER, FRAME, K, KINDS, LAND, NONE, SLABF
from net_sections import BANDS, STYLES, TONES, by_edge

SNAP = 1 / 256.0
JUNCTION, SLAB, NEAR_STOP, CUT, GUTTER = 1, 2, 4, 8, 32  # flag bits, with COVER 16 and FRAME 64
BEVEL = 0.03
ROAD, CURB, WATER = K['road'], K['curb'], K['water']
ASPHALT = [MATS[k] for k in ('asphalt', 'asphalt_new', 'asphalt_patch', 'asphalt_highway')]
BAND_KINDS = [K['band'], K['band_brick'], K['band_granite']]
Z_ROAD, Z_LAND, Z_WATER, Z_UNDER, Z_BAR, Z_PAR, Z_BED, Z_HIGH, Z_SUNK = range(
    9
    # height zones: pavement, curb-top level, bed of the lake, below the end of a deck, concrete barrier, parapet of a
    # sidewalk, railway bed, land above underpass walls, streetcar reserve
)
ZONE = np.full(len(KINDS), Z_LAND)
ZONE[[ROAD, WATER, K['under'], K['bar'], K['par'], K['bed'], K['reserve']]] = (
    Z_ROAD,
    Z_WATER,
    Z_UNDER,
    Z_BAR,
    Z_PAR,
    Z_BED,
    Z_SUNK,
)
SUNK, REST = 0.08, -2  # how much the reserve lies below its curbs; land that no layer claims
SURFACE = {
    'paving_stones': 'paver',
    'sett': 'cobble',
    'cobblestone': 'cobble',
    'brick': 'cobble',
    'concrete': 'concrete_road',
}  # streets that are not asphalt
PLAIN = {
    'lot': (0.14, 0.7),
    'drive': (0.13, 0.6),
    'lane': (0.15, 0.9),
    'path': (0.12, 0.35),
}  # tone and wear of asphalt that is no street
JERSEY = (
    np.array([0.0, 0.17, 0.21, 0.3]),
    np.array([0.075, 0.33, 0.85, 0.85]),
    np.array([0.0, 0.31, 0.83, 0.92]),
)  # barrier between expressway carriageways: distance from its foot, height above the road, way along the profile


def stations(s, lo, hi, H, extra):
    """Arc lengths where the street needs a cross-section: dense in bends and vertical curves, 12 m apart on a straight."""
    u = np.unique(
        np.round(
            np.r_[lo, hi, s.S[(s.S > lo + 0.6) & (s.S < hi - 0.6)], [e for e in extra if lo + 1.5 < e < hi - 1.5]], 3
        )
    )
    p, _ = s.frame(u)
    q = np.c_[p, H(p[:, 0], p[:, 1]) * 0.8]
    must = {0, len(u) - 1, *(int(np.argmin(np.abs(u - e))) for e in extra)}
    out = [0]
    i = 0
    while i < len(u) - 1:
        j = i + 1
        while j < len(u) - 1 and j not in must and u[j + 1] - u[i] <= 12.5:
            k = (u[i + 1 : j + 1] - u[i]) / (u[j + 1] - u[i])
            d = q[i] + (q[j + 1] - q[i]) * k[:, None] - q[i + 1 : j + 1]
            if np.abs(d).max() > 0.009:
                break
            j += 1
        out.append(j)
        i = j
    return u[out]


def dress(P):
    """What the tiles look up again and again: street bodies between intersections with their cross-sections, curb cuts, paint."""
    st = P['streets']
    body = []
    from_, brk_ = P['H'], lambda s: [x for r in s.low for x in r] if s.sheet else []
    for s, (lo, hi, b0, b1) in zip(st, P['paint']):
        s.stations = None
        if hi - lo < 2.5:
            body.append(shapely.Polygon())
            continue
        brk = (
            brk_(s)
            + [q['s0'] for q in s.e.sections[1:]]
            + [x for x in (b0 + 25 if b0 is not None else None, b1 - 25 if b1 is not None else None) if x is not None]
        )
        s.stations = stations(s, lo, hi, from_, brk)
        r = s.band(lo, hi, lambda u: -s.half(u) - 0.06, lambda u: s.half(u) + 0.06)
        g = shapely.Polygon(r)
        body.append(g if g.is_valid else shapely.buffer(g, 0))
    P['body'] = np.array(body, dtype=object)
    P['body_tree'] = shapely.STRtree(P['body'])
    P['full_tree'] = shapely.STRtree(ground_plan.solid([s.strip(0, s.L, 0.5) for s in st]))
    r = collections.defaultdict(list)
    [r[q[0]].append(q) for q in P['cuts']]
    P['cuts_by'] = {k: np.array([x[1:6] for x in v]) for k, v in r.items()}
    P['tone'] = np.array([tone(s.e, P['tones'].get(s.id)) for s in st])
    P['style'] = np.array([STYLES.index(P['bands'].get(s.id, '')) for s in st])
    P['paved'] = np.full(len(st), -1)  # 1 built up to the sidewalk, 0 front yards, -1 nothing known
    if 'sheet' not in P:
        for i, *_, k in P['sides']:
            P['paved'][i] = max(P['paved'][i], {'paved': 1, 'yard': 0, 'none': -1}[k])
    P['cut_tree'] = (
        shapely.STRtree(shapely.points([P['curb'].at(q[0], np.array([q[1]]))[0][0] for q in P['cuts']]))
        if P['cuts']
        else shapely.STRtree([])
    )
    P['marks'] = marks.layout(P)
    return P


def prepare(area=None, log=True):
    """The plan of the whole region (or of an area for a quick look): the ground and every sheet of decks."""
    t0 = time.time()
    say = lambda *a: log and print(*a, f'{time.time() - t0:.1f}s', flush=True)
    P = ground_plan.build(area, log)
    P['tones'], P['bands'] = by_edge(P['n'].edges, TONES), by_edge(P['n'].edges, BANDS)
    P['cover'] = ground_cover.cover(P)
    say('land cover')
    P['cover_trees'] = [(k, g, shapely.STRtree(g)) for k, g in P['cover']]
    P['wet'] = ground_cover.water(P)
    P['water'] = ground_water.Water(P['wet'], P['H'])
    P['Hp'], P['Hr'] = Field.load(key='hp'), Field.load(key='hr')
    decks_rail.corridor(P)
    P['bed_parts'] = np.array(parts(P['bed']), dtype=object)
    P['bed_tree'] = shapely.STRtree(P['bed_parts'])
    shapely.prepare(P['high'])
    P['decks'] = decks.plans(P)
    P['frame'], P['far'] = decks_build.build(P)
    ramps = [s for s in P['above'] if s.low]
    P['low'] = ground_plan.solid(
        [
            s.band(a, b, lambda u, s=s: -s.half(u) - s.ext[0], lambda u, s=s: s.half(u) + s.ext[1])
            for s in ramps
            for a, b in s.low
        ]
    )
    P['low_tree'] = shapely.STRtree(P['low'])
    joint = [(s, k) for l in P['legs_all'].values() for s, k in l if not s.sheet and any(q.sheet for q, _ in l)]
    if joint:
        tips = [decks.beyond(s, k, d, 0.0) for s, k in joint for d in (-0.3, 0.3)]
        near = shapely.union_all([decks.beyond(s, k, d, 4.0) for s, k in joint for d in (-1.0, 1.0)])
        P['S'] = areal(
            shapely.difference(
                shapely.union_all([P['S'], *tips], grid_size=0.001),
                shapely.buffer(
                    shapely.intersection(shapely.union_all(P['low'][P['low_tree'].query(near)]), near),
                    -decks.LAP,
                    join_style='mitre',
                ),
                grid_size=0.001,
            )
        )  # a street ends a hair under the deck that it joins
    fast = [
        (g, any(g.intersects(s.line) for s in Q['streets'] if not decks.walkable(s.e)))
        for Q in P['decks']
        for g in parts(Q['outline'])
    ] + [(g, False) for g in parts(np.array(P['over'], dtype=object))]
    P['shade'], P['shade_fast'] = [g for g, _ in fast], np.array([f for _, f in fast], bool)
    P['shade_tree'] = shapely.STRtree(P['shade'])
    for Q in (P, *P['decks']):
        dress(Q)
    say('plan ready')
    return P


def tone(e, known):
    """(finished albedo, wear 0 .. 1) of a street's asphalt: measured on the main streets, a quarter fresh and a fifth worn out among the others."""
    r = (sum(ord(ch) * (i + 3) for i, ch in enumerate(e.name)) + (0 if e.name else e.id)) % 97 / 97
    if known:
        v = float(known)
        return v, 0.15 if v < 0.115 else min(1.0, 0.35 + r * 0.3 + (v - 0.13) * 3)
    if e.cls <= C_RAMP:
        return 0.14, 0.4
    return (
        (0.09 + r * 0.06, 0.12)
        if r < 0.22
        else (0.17 + (r - 0.8) * 0.15, 1.0)
        if r > 0.8
        else (0.14 + (r - 0.22) * 0.07, 0.4 + r * 0.4)
    )


def lane_lines(s):
    """Cross-sections and lane edges of one street body as line strings."""
    U = s.stations
    p, n = s.frame(U)
    h = s.half(U)
    l, r = s.ext if s.sheet else (0.16, 0.16)
    out = [np.stack([a - m * (w + l), a + m * (w + r)]) for a, m, w in zip(p, n, h)]
    k = h / s.hw
    for q in s.e.sections:
        m = (U >= q['s0'] - 0.02) & (U <= q['s1'] + 0.02)
        if m.sum() < 2:
            continue
        for a in q['strips'][:-1]:
            if s.hw - abs(a[4]) > 0.75:
                out.append(p[m] + n[m] * (a[4] * k[m])[:, None])
    return [shapely.LineString(q) for q in out]


def grid_lines(x0, z0, x1, z1, step):
    a, b = np.arange(x0, x1 + 0.01, step), np.arange(z0, z1 + 0.01, step)
    return np.r_[
        shapely.linestrings(np.stack([np.c_[a, np.full(len(a), z0)], np.c_[a, np.full(len(a), z1)]], 1)),
        shapely.linestrings(np.stack([np.c_[np.full(len(b), x0), b], np.c_[np.full(len(b), x1), b]], 1)),
    ]


def relief_lines(H, bx):
    """16 m grid over the land, halved where the ground curves."""
    x0, z0, x1, z1 = bx
    out = list(grid_lines(x0, z0, x1, z1, 16.0))
    g = np.arange(0, 256.1, 4.0)
    Y = H(*np.meshgrid(x0 + g, z0 + g))
    for i in range(16):
        for j in range(16):
            y = Y[j * 4 : j * 4 + 5, i * 4 : i * 4 + 5]
            a = np.linspace(0, 1, 5)
            f = (y[0, 0] * (1 - a) + y[0, 4] * a)[None] * (1 - a)[:, None] + (y[4, 0] * (1 - a) + y[4, 4] * a)[
                None
            ] * a[:, None]
            e = np.abs(y - f).max()
            if e > 0.07:
                out += list(
                    grid_lines(x0 + i * 16, z0 + j * 16, x0 + i * 16 + 16, z0 + j * 16 + 16, 8.0 if e < 0.3 else 4.0)
                )
    return np.array(out, dtype=object)


def parts(g):
    return [q for q in shapely.get_parts(shapely.get_parts(g)) if q.geom_type == 'Polygon']


def areal(g):
    """Only the polygons of a geometry: an overlay may leave stray lines where two outlines touch."""
    return (
        g
        if g.geom_type in ('Polygon', 'MultiPolygon')
        else shapely.MultiPolygon(
            [p for q in shapely.get_parts(g) for p in shapely.get_parts(q) if p.geom_type == 'Polygon']
        )
    )


def drop(P, ring, u, d):
    """How far the curb cuts lower the land at curb coordinates (ring, u, d)."""
    out = np.zeros(len(u))
    for r in np.unique(ring[d < 5.2]):
        C = P['cuts_by'].get(int(r))
        if C is None:
            continue
        k = np.flatnonzero((ring == r) & (d < 5.2))
        L = P['curb'].len[r]
        du = np.abs((u[k][:, None] - C[:, 0] + L / 2) % L - L / 2)
        v = (
            (c.CURB_H - C[:, 4])
            * np.clip((C[:, 1] + C[:, 2] - du) / C[:, 2], 0, 1)
            * np.clip(1 - d[k][:, None] / C[:, 3], 0, 1)
        )
        out[k] = v.max(1)
    return out


def beside(P, bx, env, ring):
    """What lies beside the pavement as (kind, polygon), top layer first: every spot goes to the first one that has it."""
    near = lambda g, T: shapely.union_all(g[T.query(env)], grid_size=SNAP)
    if 'sheet' in P:
        return [(K[k], near(g, T)) for k, g, T in P['layers']]
    wet = P['water'].g[P['water'].tree.query(env)]
    return [
        (K['under'], near(P['low'], P['low_tree'])),
        (K['bar'], P['bars']),
        (CURB, ring(c.CURB_W)),
        (WATER, shapely.union_all(wet)),
        (K['bed'], near(P['bed_parts'], P['bed_tree'])),
        *((k, near(g, T)) for k, g, T in reversed(P['cover_trees'])),
        (REST, env),
    ]


def tile(P, ix, iz):
    """Mesh of the ground, or of one sheet of decks, inside a tile -> dict of arrays, statistics"""
    bx = (ix * TILE, iz * TILE, (ix + 1) * TILE, (iz + 1) * TILE)
    core = shapely.box(*bx)
    m = 14.0
    env = shapely.box(bx[0] - m, bx[1] - m, bx[2] + m, bx[3] + m)
    H, deck = P['H'], 'sheet' in P
    inside = lambda g, d: areal(shapely.make_valid(shapely.clip_by_rect(g, bx[0] - d, bx[1] - d, bx[2] + d, bx[3] + d)))
    S = inside(P['S'], m)
    wide = inside(P['Sx'], 40.0)
    ring = lambda d: shapely.buffer(wide, d, quad_segs=6)
    if deck and S.is_empty:
        return None
    # ---- regions: every spot belongs to exactly one
    merged = collections.defaultdict(list)
    merged[ROAD].append(S)
    used = S
    R, RK = [], []
    for k, g in beside(P, bx, env, ring):
        a = areal(shapely.difference(areal(shapely.intersection(g, env)), used, grid_size=SNAP))
        if not a.is_empty:
            merged[k].append(a)
            used = areal(shapely.union(used, a, grid_size=SNAP))
    for k, v in merged.items():
        q = parts(shapely.union_all(v, grid_size=SNAP))
        R += q
        RK += [k] * len(q)
    R, RK = np.array(R, dtype=object), np.array(RK)
    RT = shapely.STRtree(R)
    # ---- mesh lines
    near = [P['streets'][i] for i in P['body_tree'].query(env) if P['streets'][i].stations is not None]
    bodies = shapely.union_all([P['body'][i] for i in P['body_tree'].query(env)])
    J = shapely.difference(S, bodies)
    land = shapely.difference(env, S)
    lines = [shapely.boundary(R)]
    isle = [g for g in P['raised'] if g.intersects(env)]
    if isle and not deck:
        J = areal(
            shapely.union(J, shapely.intersection(shapely.buffer(shapely.union_all(isle), 3.2), S), grid_size=SNAP)
        )  # around a platform the road needs the finer mesh of an intersection
    if near:
        lines.append(np.array([l for s in near for l in lane_lines(s)], dtype=object))
    lines.append(np.atleast_1d(shapely.intersection(shapely.boundary(ring(-c.GUTTER_W)), S)))
    lines.append(np.atleast_1d(shapely.boundary(ring(BEVEL))))
    lines.append(np.atleast_1d(shapely.intersection(shapely.boundary(ring(-2.55)), J)))
    lines.append(shapely.intersection(grid_lines(*bx, 4.0), J))
    lines.append(np.atleast_1d(shapely.intersection(shapely.boundary(P['slab']), env)))
    if not deck:
        lines += [np.atleast_1d(shapely.intersection(x, land)) for x in P['water'].shores(env)]
        lines += [
            np.atleast_1d(
                shapely.boundary(shapely.buffer(shapely.intersection(P['bars'], env), -d, join_style='mitre'))
            )
            for d in JERSEY[0][1:3]
        ]
        lines.append(shapely.intersection(relief_lines(H, bx), land))
        lines.append(shapely.boundary(np.array(P['shade'], dtype=object)[P['shade_tree'].query(env)]))
        lines.append(np.atleast_1d(shapely.intersection(shapely.boundary(P['high']), env)))
    for i in P['cut_tree'].query(env.buffer(6)):
        r, u, h, f, d, _, _ = P['cuts'][i]
        w = h + f
        q, n = P['curb'].at(r, u + np.r_[-w, -h, 0, h, w])
        lines.append(
            np.array(
                [
                    shapely.LineString(np.r_[q[:1], q + n * d, q[-1:]]),
                    shapely.LineString([q[1], q[1] + n[1] * d]),
                    shapely.LineString([q[3], q[3] + n[3] * d]),
                ],
                dtype=object,
            )
        )
    b = np.arange(0, 256.1, 4.0)
    edge = np.r_[
        np.c_[bx[0] + b, np.full(65, bx[1])],
        np.c_[np.full(65, bx[2]), bx[1] + b],
        np.c_[bx[2] - b, np.full(65, bx[3])],
        np.c_[np.full(65, bx[0]), bx[3] - b],
    ]
    lines.append(np.atleast_1d(shapely.LineString(edge)))
    L = np.concatenate([np.atleast_1d(x) for x in lines])
    L = L[~shapely.is_empty(L)]
    L = shapely.intersection(L, shapely.buffer(core, 1.0))
    net = shapely.union_all(L[~shapely.is_empty(L)], grid_size=SNAP)
    F = shapely.get_parts(shapely.polygonize([net]))
    F = F[shapely.area(F) > 1e-6]
    mid = shapely.point_on_surface(F)
    ok = shapely.contains(core, mid)
    F, mid = F[ok], mid[ok]
    # ---- what each face is. The ground has no gaps; around a deck there is nothing
    kind = np.full(len(F), -1 if deck else REST)
    a, q = RT.query(mid, predicate='intersects')
    kind[a] = RK[q]
    rest = np.flatnonzero(kind == REST)
    if len(rest) and len(P['streets']):
        p = shapely.get_coordinates(mid[rest])
        side = P['paved'][P['full_tree'].nearest(mid[rest])]
        kind[rest] = np.where(
            (side > 0) | (side < 0) & (p[:, 0] > -1330) & (p[:, 0] < 760) & (p[:, 1] > -1000) & (p[:, 1] < 1400),
            K['plaza'],
            K['grass'],
        )  # paved where the nearest street is built up to its sidewalk
    elif len(rest):
        kind[rest] = K['grass']
    F, mid, kind = F[kind >= 0], mid[kind >= 0], kind[kind >= 0]
    if not len(F):
        return None
    # ---- triangles
    D = shapely.get_parts(shapely.constrained_delaunay_triangles(F), return_index=True)
    tris, own = shapely.get_parts(D[0], return_index=True)
    own = D[1][own]
    xy = shapely.get_coordinates(tris).reshape(-1, 4, 2)[:, :3]
    V, ids = np.unique(np.round(xy.reshape(-1, 2) / SNAP).astype(np.int64), axis=0, return_inverse=True)
    T = ids.reshape(-1, 3)
    V = V * SNAP
    ar = (V[T[:, 1], 0] - V[T[:, 0], 0]) * (V[T[:, 2], 1] - V[T[:, 0], 1]) - (V[T[:, 1], 1] - V[T[:, 0], 1]) * (
        V[T[:, 2], 0] - V[T[:, 0], 0]
    )
    T = np.where((ar > 0)[:, None], T[:, [0, 2, 1]], T)
    ok = np.abs(ar) > 1e-7
    T, own = T[ok], own[ok]  # counter-clockwise seen from above (x east, z south)
    return mesh(P, V, T, own, F, mid, kind, (ix, iz))


def mesh(P, V, T, own, F, mid, kind, name):
    zone = ZONE[kind]
    deck = 'sheet' in P
    if not deck:
        zone[(zone == Z_LAND) & (kind != CURB) & shapely.contains(P['high'], mid)] = Z_HIGH
    H, curb = P['H'], P['curb']
    n = len(V)
    seg, cu, cd = curb.near(V)
    ring = curb.ring[seg]
    h = H(V[:, 0], V[:, 1])
    e = 0.5
    gx, gz = (
        (H(V[:, 0] + e, V[:, 1]) - H(V[:, 0] - e, V[:, 1])) / (2 * e),
        (H(V[:, 0], V[:, 1] + e) - H(V[:, 0], V[:, 1] - e)) / (2 * e),
    )
    dz = zone[own]
    foot = (
        curb.a[seg]
        + curb.t[seg]
        * np.clip(((V - curb.a[seg]) * curb.t[seg]).sum(1), 0, np.hypot(*(curb.b[seg] - curb.a[seg]).T))[:, None]
    )
    away = V - foot
    away /= np.maximum(np.hypot(*away.T), 1e-6)[:, None]
    dr = drop(P, ring, cu, cd)
    sink = SUNK * (1 - dr / c.CURB_H)
    sink[sink < 0.005] = 0
    on = cd < 0.006
    road = h - c.CURB_H + crown(cd)
    top = h - dr
    top = np.where(on, np.where(np.abs(top - road) < 0.006, road, road + (top - road) * 0.8), top)
    slope = 2 * c.CROWN * (1 - np.clip(cd / 6.5, 0, 1)) * (cd > 0.02)
    under, bed, high = (h, h, h) if deck else (below(P, V, h), P['Hr'](V[:, 0], V[:, 1]), decks_rail.lift(P, V, h))
    top, floor = (top, h) if deck else (P['water'].bank(V, top, cd), np.full(n, 1e9))
    body = np.full(len(F), -1)
    wet = np.flatnonzero(kind == WATER)
    if len(wet):
        W_ = P['water']
        body[wet] = W_.of(mid[wet])
        q = body[own] >= 0
        o = np.repeat(body[own[q]], 3)
        np.minimum.at(floor, T[q].ravel(), W_.level(o, V[T[q].ravel(), 1]) - W_.depth[o])
    bar = h + BAR_H if deck else h - c.CURB_H + np.interp(cd, *JERSEY[:2])
    Y = np.stack([road, top, floor, under, bar, h + PAR_H, bed, high, h - dr - sink])
    land = np.c_[-gx, np.ones(n), -gz]
    flat = np.tile([0.0, 1.0, 0.0], (n, 1))
    NRM = np.stack(
        [
            np.c_[-gx - slope * away[:, 0], np.ones(n), -gz - slope * away[:, 1]],
            land,
            flat,
            land,
            land,
            land,
            flat,
            land,
            land,
        ]
    )
    # ---- corners: every triangle corner carries its own attributes, equal ones are welded at the end
    k = len(T)
    cor = T.ravel()
    f = np.repeat(own, 3)
    z = zone[f]
    y = Y[z, cor]
    N = NRM[z, cor]
    pos = np.c_[V[cor, 0], y, V[cor, 1]]
    wheel, uv = np.zeros(3 * k), V[cor].copy()
    mat, cls, flag = np.array([[MATS[q[1]], q[2], q[3]] for q in KINDS])[kind].T
    fc = shapely.get_coordinates(mid)
    fs, fu, fd = curb.near(fc)
    if deck:
        cls[kind != ROAD] = NONE
    else:
        a, q = P['shade_tree'].query(mid, predicate='within')
        flag[a] |= COVER
        dark = a[np.isin(kind[a], (K['grass'], K['soil'])) | P['shade_fast'][q] & (kind[a] == K['plaza'])]
        mat[dark] = MATS['gravel']
        cls[dark] = NONE  # nothing grows under a bridge, river stone lies under the Gardiner
    # curb frame on everything that has a direction along the street
    framed = (
        (kind == CURB)
        | (np.isin(kind, (K['walk'], K['slab'], K['reserve'], *BAND_KINDS)) & (fd < 9))
        | (kind == ROAD) & (fd < c.GUTTER_W)
        | (kind == K['bar']) & (not deck)
    )
    u = cu[cor].reshape(k, 3)
    L = curb.len[ring[cor]].reshape(k, 3)
    wrap = np.ptp(u, 1) > L.max(1) / 2
    u = np.where(wrap[:, None] & (u < L / 2), u + L, u)
    size = np.ptp(V[T], 1).max(1)
    good = framed[own] & (np.ptp(ring[T], 1) == 0) & (np.ptp(u, 1) < 2.2 * size + 0.5)
    bad = np.zeros(len(F), bool)
    bad[own[~good]] = True
    framed &= ~bad
    fr = framed[f]
    side = np.where(z == 0, -1.0, 1.0)
    uv[fr] = np.c_[u.ravel(), np.where(z == Z_BAR, np.interp(cd[cor], JERSEY[0], JERSEY[2]), side * cd[cor])][fr]
    flag[framed] |= FRAME
    # streets
    rd = np.flatnonzero(kind == ROAD)
    a, q = P['full_tree'].query(mid[rd], predicate='within')
    sc = np.array([s.e.cls for s in P['streets']])
    owner = np.full(len(F), -1)
    o = np.lexsort((-q, -sc[q]))
    owner[rd[a[o]]] = q[o]
    far = rd[owner[rd] < 0]  # the most important street wins
    if len(far):
        owner[far] = P['full_tree'].nearest(mid[far])  # fillets and tapers belong to the street beside them
    cls[rd] = sc[owner[rd]]
    bd = np.flatnonzero(np.isin(kind, BAND_KINDS))
    wheel[np.isin(f, bd)] = P['style'][P['full_tree'].nearest(mid[f[np.isin(f, bd)]])] / 255.0
    gut = (kind == ROAD) & (fd < c.GUTTER_W) & (cls > C_RAMP)
    lane = np.full(len(F), -1)
    a, q = P['body_tree'].query(mid[rd], predicate='within')
    o = np.lexsort((sc[q], a))[::-1]
    lane[rd[a[o]]] = q[o]
    flag[(kind == ROAD) & (lane < 0)] |= JUNCTION
    own_ = np.where(lane >= 0, lane, owner)[rd]
    mat[rd] = np.where(
        cls[rd] <= C_RAMP,
        MATS['asphalt_highway'],
        np.where(P['tone'][own_, 0] < 0.115, MATS['asphalt_new'], MATS['asphalt']),
    )
    for i in np.unique(lane[lane >= 0]):
        s = P['streets'][i]
        fi = np.flatnonzero(lane == i)
        g = shapely.points(fc[fi])
        su = shapely.line_locate_point(s.line, g)
        p, nr = s.frame(su)
        x = ((fc[fi] - p) * nr).sum(1) * s.hw / s.half(su)
        m = np.isin(f, fi)
        ci = np.flatnonzero(m)
        gu = shapely.line_locate_point(s.line, shapely.points(V[cor[ci]]))
        gp, gn = s.frame(gu)
        gx_ = ((V[cor[ci]] - gp) * gn).sum(1) * s.hw / s.half(gu)
        pos_in = np.zeros(len(F), int)
        pos_in[fi] = np.arange(len(fi))
        w = np.zeros(len(ci))
        j = pos_in[f[ci]]
        bar = P['paint'][i]
        owner[fi] = i
        cls[fi] = s.e.cls
        for q in s.e.sections:
            if q['surface'] in SURFACE:
                mat[fi[(su >= q['s0'] - 0.01) & (su < q['s1'] + 0.01)]] = MATS[SURFACE[q['surface']]]
            for st in q['strips']:
                inn = (su >= q['s0'] - 0.01) & (su < q['s1'] + 0.01) & (x >= st[3]) & (x < st[4])
                if st[0] in 'DT' and s.e.cls != C_LOCAL:
                    w = np.where(inn[j], np.clip((gx_ - st[3]) / (st[4] - st[3]), 0, 1), w)
                near_stop = ((bar[3] is not None) & (st[1] > 0) & (su > (bar[3] or 0) - 25)) | (
                    (bar[2] is not None) & (st[1] < 0) & (su < (bar[2] or 0) + 25)
                )
                flag[fi[inn & near_stop & (st[0] in 'DT')]] |= NEAR_STOP
        if s.e.cls == C_LOCAL:
            w = (
                np.clip(0.5 + gx_ / 6.4, 0, 1)
                if s.e.oneway
                else np.where(x[j] < 0, np.clip((gx_ + s.hw) / s.hw, 0, 1), np.clip(gx_ / s.hw, 0, 1))
            )
        wheel[ci] = w
    sl = kind == ROAD
    if sl.any() and not P['slab'].is_empty:
        shapely.prepare(P['slab'])
        inn = np.zeros(len(F), bool)
        inn[rd] = shapely.contains(P['slab'], mid[rd]) & (fd[rd] > c.GUTTER_W)
        mat[inn] = MATS['concrete_road']
        flag[inn] |= SLAB
    mat[gut] = MATS['concrete_road']
    flag[gut] = (flag[gut] & ~JUNCTION) | GUTTER
    black = np.isin(mat, ASPHALT) & ~framed
    look = np.zeros((len(F), 2))
    look[rd] = P['tone'][owner[rd]]  # asphalt needs no uv: there it carries its tone and its wear
    for name_, v in PLAIN.items():
        look[kind == K[name_]] = v
    uv[black[f]] = look[f[black[f]]]
    # curb cuts and barriers are flat-shaded
    lo = dr[cor].reshape(k, 3).max(1) > 0.004
    ramp = lo & (dz == Z_LAND)
    plane = ramp | (dz == Z_BAR)
    q = pos.reshape(k, 3, 3)
    fn = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])
    fn /= np.maximum(np.linalg.norm(fn, axis=1), 1e-12)[:, None]
    N = N.reshape(k, 3, 3)
    N[plane] = fn[plane][:, None]
    flag_t = flag[own]
    flag_t[ramp] |= CUT
    bev = (kind[own] == CURB) & (cd[T].min(1) < 0.006)
    N[bev] = np.where(
        (cd[T[bev]] < 0.006)[..., None],
        N[bev] * 0.45
        - np.stack(
            [away_from(curb, seg[T[bev]])[..., 0], np.zeros(T[bev].shape), away_from(curb, seg[T[bev]])[..., 1]], -1
        ),
        N[bev],
    )
    N = N.reshape(-1, 3)
    N /= np.linalg.norm(N, axis=1)[:, None]
    ext = ground_extra(np.minimum(cd[cor], 2.55), cls[f], wheel, np.repeat(flag_t, 3))
    W = world(pos, N, uv, mat[f].astype(np.uint32), ext)
    I = np.arange(3 * k).reshape(-1, 3)
    wv, wi = walls(P, V, T, own, zone, Y, cu, ring, seg, np.isin(body, P['water'].soft))
    W, I = np.concatenate([W, wv]), np.concatenate([I, wi + len(W)])
    if deck:
        rv, ri = rim(P, V, T, own, zone, Y, name)
        W, I = np.concatenate([W, rv]), np.concatenate([I, ri + len(W)])
    return (
        *weld(W, I),
        *marks.tile(P, *name, pos.reshape(k, 3, 3), N.reshape(k, 3, 3)),
        *(weld(*ground_water.surface(P['water'], V, T, own, body)) if len(wet) else ()),
    )


def below(P, V, h):
    """Ground level under the low end of a deck: the terrain, or low enough to stay out of sight."""
    y = h.copy()
    for Q in P['decks']:
        g = Q['outline'].buffer(1.0)
        shapely.prepare(g)
        m = shapely.contains_xy(g, V[:, 0], V[:, 1])
        if m.any():
            y[m] = np.minimum(y[m], Q['H'](V[m, 0], V[m, 1]) - 1.4)
    return y


def away_from(curb, seg):
    """Unit vector from the road towards the land at a curb segment."""
    s = np.array([curb.out(i) for i in range(len(curb.rings))]) if not hasattr(curb, 'sgn') else curb.sgn
    curb.sgn = s
    t = curb.t[seg]
    return np.stack([t[..., 1], -t[..., 0]], -1) * s[curb.ring[seg]][..., None]


def walls(P, V, T, own, zone, Y, cu, ring, seg, soft):
    """Vertical faces between neighbouring triangles that lie at different heights on their common edge. soft: faces under water with a natural shore."""
    a = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])
    t = np.tile(np.arange(len(T)), 3)
    lo, hi = a.min(1), a.max(1)
    o = np.lexsort((hi, lo))
    lo, hi, t, a = lo[o], hi[o], t[o], a[o]
    i = np.flatnonzero((lo[1:] == lo[:-1]) & (hi[1:] == hi[:-1]))
    z = zone[own]
    i = i[z[t[i]] != z[t[i + 1]]]
    if not len(i):
        return np.zeros((0, 8), np.uint32), np.zeros((0, 3), int)
    y = Y
    p, q = a[i, 0], a[i, 1]
    t0, t1 = t[i], t[i + 1]
    y0, y1 = y[z[t0], p] + y[z[t0], q], y[z[t1], p] + y[z[t1], q]
    sw = y0 < y1
    up, dn = np.where(sw, t1, t0), np.where(sw, t0, t1)
    p, q = np.where(sw, q, p), np.where(sw, p, q)  # edge p -> q runs counter-clockwise around the upper triangle
    hp, hq, lp, lq = y[z[up], p], y[z[up], q], y[z[dn], p], y[z[dn], q]
    k = np.maximum(hp - lp, hq - lq) > 0.0008
    p, q, hp, hq, lp, lq, up, dn = (v[k] for v in (p, q, hp, hq, lp, lq, up, dn))
    lp, lq = np.minimum(lp, hp), np.minimum(lq, hq)
    m = len(p)
    if not m:
        return np.zeros((0, 8), np.uint32), np.zeros((0, 3), int)
    d = V[q] - V[p]
    L = np.hypot(*d.T)
    nrm = np.c_[-d[:, 1] / L, np.zeros(m), d[:, 0] / L]
    is_curb = (z[up] == Z_LAND) & np.isin(z[dn], (Z_ROAD, Z_SUNK))
    un = np.where(is_curb[:, None], np.c_[cu[p], cu[q]], np.c_[np.zeros(m), L])
    wr = np.abs(un[:, 0] - un[:, 1]) > 1.5 * L + 1
    un[wr] = np.c_[un[wr, 0], un[wr, 0] + L[wr]]
    if is_curb.any():
        sm = -np.stack([away_from(P['curb'], seg[p]), away_from(P['curb'], seg[q])], 1)
        smooth = np.stack([np.c_[sm[:, j, 0], np.zeros(m), sm[:, j, 1]] for j in (0, 1)], 1)
        good = is_curb & ((smooth[:, 0] * nrm).sum(1) > 0.7) & ((smooth[:, 1] * nrm).sum(1) > 0.7)
        np_, nq_ = np.where(good[:, None], smooth[:, 0], nrm), np.where(good[:, None], smooth[:, 1], nrm)
    else:
        np_ = nq_ = nrm
    pos = np.stack(
        [
            np.c_[V[p, 0], lp, V[p, 1]],
            np.c_[V[q, 0], lq, V[q, 1]],
            np.c_[V[q, 0], hq, V[q, 1]],
            np.c_[V[p, 0], hp, V[p, 1]],
        ],
        1,
    ).reshape(-1, 3)
    N = np.stack([np_, nq_, nq_, np_], 1).reshape(-1, 3)
    uv = np.stack(
        [
            np.c_[un[:, 0], np.zeros(m)],
            np.c_[un[:, 1], np.zeros(m)],
            np.c_[un[:, 1], hq - lq],
            np.c_[un[:, 0], hp - lp],
        ],
        1,
    ).reshape(-1, 2)
    mat = np.where(
        is_curb,
        MATS['curb'],
        np.where(
            soft[own[dn]],
            MATS['soil'],
            np.where(
                z[up] == Z_BAR, MATS['gardiner_concrete'], MATS['gardiner_concrete' if 'sheet' in P else 'concrete']
            ),
        ),
    )
    fl = np.where(is_curb, FRAME, 0)
    W = world(
        pos,
        N,
        uv,
        np.repeat(mat, 4).astype(np.uint32),
        ground_extra(
            np.repeat(np.where(is_curb, 0, 2.55), 4),
            np.repeat(np.where(is_curb, C_PED, NONE), 4),
            0.0,
            np.repeat(fl, 4),
        ),
    )
    b = np.arange(m)[:, None] * 4
    I = np.concatenate([b + [0, 1, 2], b + [0, 2, 3]])
    return W, I


def rim(P, V, T, own, zone, Y, name):
    """The outer faces of a deck: from every free edge down to the edge of the slab, or into the ground where it is a ramp between walls."""
    a = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])
    z = np.tile(zone[own], 3)
    lo, hi = a.min(1), a.max(1)
    _, i, n = np.unique(lo * len(V) + hi, return_index=True, return_counts=True)
    i = i[n == 1]
    a, z = a[i], z[i]
    P0, P1 = V[a[:, 0]], V[a[:, 1]]
    on = np.zeros(len(a), bool)
    for ax in (0, 1):
        for v in (name[ax] * TILE, (name[ax] + 1) * TILE):
            on |= (np.abs(P0[:, ax] - v) < 1e-6) & (np.abs(P1[:, ax] - v) < 1e-6)
    p, q, z, P0, P1 = a[~on, 0], a[~on, 1], z[~on], P0[~on], P1[~on]
    m = len(p)
    if not m:
        return np.zeros((0, 8), np.uint32), np.zeros((0, 3), int)
    d = P1 - P0
    L = np.hypot(*d.T)
    n = np.repeat(np.c_[-d[:, 1] / L, np.zeros(m), d[:, 0] / L], 4, 0)
    hp, hq = Y[z, p], Y[z, q]
    slab = Y[0] - decks.SLAB - 0.3
    solid = P['H'].solid(*((P0 + P1) / 2).T)
    G = P['ground']
    lp, lq = (
        np.where(solid, np.minimum(slab[v] - 0.8, G(V[v, 0], V[v, 1]) - 0.8), np.minimum(slab[v], h))
        for v, h in ((p, hp), (q, hq))
    )
    pos = np.stack(
        [
            np.c_[P0[:, 0], lp, P0[:, 1]],
            np.c_[P1[:, 0], lq, P1[:, 1]],
            np.c_[P1[:, 0], hq, P1[:, 1]],
            np.c_[P0[:, 0], hp, P0[:, 1]],
        ],
        1,
    ).reshape(-1, 3)
    u0 = np.abs(d / L[:, None] @ np.array([1.0, 0.0]))
    u0 = np.where(u0 > 0.7, P0[:, 0], P0[:, 1])
    uv = np.stack([np.c_[u0, lp], np.c_[u0 + L, lq], np.c_[u0 + L, hq], np.c_[u0, hp]], 1).reshape(-1, 2)
    b = np.arange(m)[:, None] * 4
    return world(pos, n, uv, MATS['gardiner_concrete'], ground_extra(2.55, NONE)), np.concatenate(
        [b + [0, 1, 2], b + [0, 2, 3]]
    )


def join(pieces):
    """[(vertices, indices)] -> one pair of flat arrays"""
    pieces = [p for p in pieces if p is not None and len(p[1])]
    if not pieces:
        return np.zeros(0, np.uint32), np.zeros(0, np.uint32)
    at_ = np.cumsum([0] + [len(v) for v, _ in pieces])
    return np.concatenate([v for v, _ in pieces]).reshape(-1), np.concatenate(
        [np.asarray(i, np.int64) + o for (_, i), o in zip(pieces, at_)]
    ).reshape(-1).astype(np.uint32)


def compile_tile(P, ix, iz):
    """Everything of one tile as named arrays."""
    ground = tile(P, ix, iz)
    sheets = [q for q in (tile(Q, ix, iz) for Q in P['decks']) if q]
    out = {}
    out['gv'], out['gi'] = join([ground[:2]])
    out['wv'], out['wi'] = join([ground[4:]] if len(ground) > 4 else [])
    out['mv'], out['mi'] = join([q[2:4] for q in (ground, *sheets)])
    out['dv'], out['di'] = join([*(q[:2] for q in sheets), P['frame'].get((ix, iz))])
    if (ix, iz) in P['far']:
        out['ev'], out['ei'] = join([P['far'][ix, iz]])
    return out


def run(P, tiles, jobs=5, log=True):
    import gc, multiprocessing as mp

    t0 = time.time()
    stats = {}
    global _P
    _P = P
    gc.collect()
    gc.freeze()  # the workers share the plan's memory as long as the collector leaves it alone
    with mp.get_context('fork').Pool(min(jobs, len(tiles))) as pool:
        for (ix, iz), st in pool.imap_unordered(_one, tiles):
            stats[ix, iz] = st
            if 'error' in st:
                print('tile', ix, iz, st['error'], flush=True)
    good = [s for s in stats.values() if 'error' not in s]
    log and good and print(
        f'{len(good)}/{len(tiles)} tiles,',
        ', '.join(
            f'{n} triangles median {np.median(v):.0f} max {v.max()}'
            for n, v in (
                (n, np.array([s.get(k, 0) for s in good]))
                for n, k in (('ground', 'gi'), ('marking', 'mi'), ('deck', 'di'), ('far deck', 'ei'))
            )
        )
        + f', {sum(s["bytes"] for s in good) / 1e6:.1f} MB, {time.time() - t0:.1f}s',
    )
    return stats


def _one(a):
    import traceback

    try:
        arrays = compile_tile(_P, *a)
        f = f'{TILES_DIR}/{a[0]}_{a[1]}.ground.npz'
        np.savez_compressed(f, **arrays)
        return a, {k: len(v) // 3 for k, v in arrays.items()} | {'bytes': os.path.getsize(f)}
    except Exception as e:
        return a, {'error': ''.join(traceback.format_exception(e)[-3:])}


if __name__ == '__main__':
    area = window(sys.argv[1] if len(sys.argv) > 1 else 'core')
    P = prepare(area)
    run(P, tiles_of(area))
