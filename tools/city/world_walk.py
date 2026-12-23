"""Where people walk: sidewalk middle lines on both sides of every street, crosswalks with their signal, paths through parks and squares. Used by graph.py.
Sidewalk lines are the outline of the pavement grown to the middle of the sidewalk, minus buildings: they run on across drives and meet at every corner by themselves."""

from world_common import *
from world_roads import crosswalk, minor
from world_signals import id_

FOOT = ('footway', 'path', 'steps', 'pedestrian', 'cycleway', 'track')


def offsets(n, plan, warp):
    """Distance curb -> middle of the sidewalk for both sides of every street, from the sidewalks traced in OSM. -> {(edge, side): metres or None}"""
    wk = [warp(resample(q, 3.0)) for _, t, q, _ in c.ways('roads') if t.get('footway') == 'sidewalk']
    P, D = np.concatenate(wk), np.concatenate([tangents(q) for q in wk])
    T = cKDTree(P)
    out = {}
    for e in n.edges:
        if not C_RAMP < e.cls <= C_LOCAL:
            continue
        S = cum(e.xz)
        u = np.linspace(min(8.0, S[-1] * 0.2), max(S[-1] - 8, S[-1] * 0.8), max(3, int(S[-1] / 12)))
        p = at(np.c_[e.xz, tangents(e.xz)], u, S)
        t = unit(p[:, 2:])
        nr = right(t)
        for sg in (1, -1):
            q0 = p[:, :2] + nr * sg * e.width / 2
            row = []
            for k, near in enumerate(T.query_ball_point(q0 + nr * sg * 4, 5.5)):
                if near:
                    r = P[near] - q0[k]
                    la = r @ nr[k] * sg
                    g = (np.abs(r @ t[k]) < 2.2) & (np.abs(D[near] @ nr[k]) < 0.35) & (la > -0.8)
                    g.any() and row.append(la[g].min())
            out[e.id, sg] = (
                min(max(float(np.median(row)), 0.85), 6.0)
                if len(row) > 0.3 * len(u)
                else 0.85
                if e.cls == C_LOCAL and not e.deck
                else None
            )
        if e.pair >= 0:
            out[e.id, -1] = None  # the median side
    return out


def ribbon(e, sg, d, hw=None):
    """Half of a street from its centreline to the middle of the sidewalk."""
    q = e.xz
    nr = right(tangents(q))
    o = q + nr * sg * ((hw if hw is not None else e.width / 2) + d)
    return shapely.Polygon(np.r_[q, o[::-1]])


def sidewalks(n, plan, off, B, region):
    """-> array of LineStrings"""
    grow, corner = [], []
    streets = [e for e in n.edges if C_RAMP < e.cls <= C_LOCAL and not e.deck]
    for e in streets:
        for sg in (1, -1):
            d = off.get((e.id, sg))
            grow.append(ribbon(e, sg, d if d else 0.0))
    K = collections.Counter(int(v) for e in streets for v in (e.a, e.b))
    corner = shapely.buffer(shapely.points([n.node_pos[v][[0, 2]] for v, k in K.items() if k > 2]), 17.0)
    grow = np.array(grow, dtype=object)
    bad = ~shapely.is_valid(grow)
    grow[bad] = shapely.buffer(grow[bad], 0)
    S = plan.S
    U = shapely.simplify(
        shapely.union_all(
            np.r_[grow, [S, shapely.intersection(shapely.buffer(S, 1.7, quad_segs=4), shapely.union_all(corner))]],
            grid_size=0.001,
        ),
        0.06,
    )
    near = shapely.STRtree(B).query(U, predicate='intersects')
    U = shapely.difference(U, shapely.union_all(shapely.buffer(B[near], 0.55, join_style='mitre')))
    U = shapely.simplify(shapely.buffer(shapely.buffer(U, -0.4, quad_segs=2), 0.4, quad_segs=2), 0.1)
    L = shapely.intersection(
        shapely.difference(shapely.boundary(U), shapely.buffer(shapely.simplify(S, 0.05), 0.6, quad_segs=3)), region
    )
    L = np.array([g for g in shapely.get_parts(shapely.line_merge(L)) if g.length > 3], dtype=object)
    hole = np.array([shapely.Polygon(r) for g in shapely.get_parts(S) for r in g.interiors], dtype=object)
    hole = hole[shapely.is_empty(shapely.buffer(hole, -9.0))]
    i, _ = shapely.STRtree(hole).query(shapely.line_interpolate_point(L, 0.5, normalized=True), predicate='within')
    k = np.ones(len(L), bool)
    k[i] = False
    return L[k]  # nobody strolls on a median


def paths(warp, S, B, region):
    """Park paths, passages and squares on foot, cut where they would cross a street or run indoors."""
    out = []
    for _, t, q, _ in c.ways('roads'):
        if (
            t.get('highway') not in FOOT
            or t.get('footway') in ('sidewalk', 'crossing', 'traffic_island')
            or t.get('area') == 'yes'
            or t.get('tunnel')
            or t.get('indoor') == 'yes'
            or t.get('covered') == 'yes'
            or t.get('bridge', 'no') != 'no'
            or t.get('level', '0') != '0'
            or t.get('layer', '0') != '0'
            or t.get('access') in ('private', 'no')
            or t.get('foot') == 'no'
        ):
            continue
        out.append(shapely.LineString(warp(q)))
    g = shapely.intersection(
        shapely.difference(
            shapely.union_all(np.array(out, dtype=object), grid_size=0.01),
            shapely.buffer(shapely.simplify(S, 0.05), 0.7, quad_segs=3),
        ),
        region,
    )
    near = shapely.STRtree(B).query(g, predicate='intersects')
    g = shapely.difference(g, shapely.union_all(shapely.buffer(B[near], -0.2)))
    g = shapely.simplify(shapely.get_parts(shapely.line_merge(g)), 0.2)
    return g[(shapely.get_type_id(g) == 1) & (shapely.length(g) > 2)]


def deck_walks(n, off, region):
    """Sidewalks of the bridges that have some, both sides, as far as they lie in the play area."""
    from decks import walkable

    out = []
    for e in n.edges:
        if e.deck and walkable(e):
            for sg in (1, -1):
                if e.pair >= 0 and sg < 0:
                    continue
                q = e.p[:, [0, 2, 1]].copy()
                q[:, :2] += right(tangents(e.xz)) * sg * (e.width / 2 + min(off.get((e.id, sg)) or 1.6, 1.8))
                q[:, 2] += CURB_H
                l = shapely.LineString(q[:, :2])
                for g in shapely.get_parts(shapely.intersection(l, region)):
                    if g.length > 2:
                        a, b = sorted(l.project(shapely.Point(g.coords[k])) for k in (0, -1))
                        out.append(cut(q, a, b))
    return out


class Net2:
    """Nodes shared by position, segments with kind, width, signal group."""

    def __init__(s):
        s.id, s.p, s.seg = {}, [], {}

    def node(s, x, z, y=None):
        k = round(x * 20), round(z * 20)
        if k not in s.id:
            s.id[k] = len(s.p)
            s.p.append([x, z, y])
        return s.id[k]

    def add(s, a, b, kind, width, signal=-1, group=0, edge=-1):
        if a != b:
            s.seg.setdefault((min(a, b), max(a, b)), [a, b, kind, width, signal, group, edge])


def build(n, G, plan, H):
    """-> arrays walk_*"""
    from net import Warp

    warp = Warp.load()
    region = shapely.buffer(REGION, -2.0)
    B, _ = footprints()
    off = offsets(n, plan, warp)
    road = Area(plan.S)
    side = sidewalks(n, plan, off, B, region)
    park = paths(warp, plan.S, B, region)
    # crosswalks: on the paint where there is some, else straight over the mouth of the street
    X = []
    done = set()
    of = {}
    for J in G.J:
        for l in J.legs:
            x = l.r.cw[l.end]
            if (
                x is None
                and C_RAMP < l.r.cls <= C_LOCAL
                and not minor(J)
                and (
                    J.signal >= 0
                    or l.r.st[l.end] is not None
                    or not l.incoming
                    and all(abs(angle(-l.d, m.d)) > 0.5 for m in J.legs if m is not l)
                )
            ):
                x = crosswalk(l, l.r.T[l.end] + 2.6, 3.0)
            if x is None:
                continue
            g = J.sig.walk_of.get(id_(l)) if J.sig else None
            X.append((x, J, g, l.r.id))
            done.add((x.get('edge'), round(float(x['u']), 2)))
    for e, v in plan.cross.items():
        for x in v:
            if (e, round(float(x['u']), 2)) not in done and x['kind'] != 'none':
                X.append((x, None, None, -1))
    lines = np.r_[side, park]
    T = shapely.STRtree(lines)
    W = Net2()
    extra = []
    cross = []
    for x, J, g, r in X:  # each end runs on to the sidewalk line behind it
        d = unit(x['p1'] - x['p0'])
        ends = []
        for p, o in ((x['p0'], -d), (x['p1'], d)):
            ray = shapely.LineString([p + o * 0.15, p + o * 9])
            k = T.query(ray, predicate='intersects')
            q = [shapely.Point(w) for i in k for w in shapely.get_coordinates(shapely.intersection(lines[i], ray))]
            f = min(q, key=lambda w: w.distance(shapely.Point(p)), default=None)
            if f is None:
                k = T.query(shapely.Point(p), predicate='dwithin', distance=6.0)
                near = [
                    shapely.line_interpolate_point(lines[i], shapely.line_locate_point(lines[i], shapely.Point(p)))
                    for i in k
                ]
                f = min(near, key=lambda w: w.distance(shapely.Point(p)), default=None)
            curb = p + o * 0.5
            ends.append((curb, None if f is None else np.array([f.x, f.y])))
            f is not None and extra.append(shapely.LineString([curb, (f.x, f.y)]))
        cross.append((ends, x, J, g, r))
    ends = shapely.points(
        np.concatenate(
            [
                shapely.get_coordinates(park)[np.r_[0, np.cumsum(shapely.get_num_coordinates(park))[:-1]]],
                shapely.get_coordinates(park)[np.cumsum(shapely.get_num_coordinates(park)) - 1],
            ]
        )
    )
    TS = shapely.STRtree(side)
    i, j = TS.query_nearest(ends, max_distance=7.0, all_matches=False)  # paths reach the sidewalk
    d = shapely.shortest_line(ends[i], side[j])
    extra += list(d[(shapely.length(d) > 0.05) & (road.length(d) < 0.01)])
    N = shapely.get_parts(
        shapely.node(
            shapely.union_all(shapely.set_precision(np.r_[lines, np.array(extra, dtype=object)], 0.05), grid_size=0.05)
        )
    )
    TX = shapely.STRtree(side)
    mid = shapely.line_interpolate_point(N, 0.5, normalized=True)
    near = TX.query_nearest(mid, max_distance=0.15, all_matches=False)[0]
    walk = np.zeros(len(N), bool)
    walk[near] = True
    TB = shapely.STRtree(B)
    free = np.full(len(N), 4.0)
    i, dist = TB.query_nearest(mid, max_distance=4.0, all_matches=False, return_distance=True)
    free[i[0]] = dist
    gap = np.full(len(N), 6.0)
    i, dist = road.tree.query_nearest(mid, max_distance=6.0, all_matches=False, return_distance=True)
    gap[i[0]] = dist
    for g, w, f, k in zip(N, walk, free, gap):
        q = shapely.get_coordinates(g)
        a = [W.node(*p) for p in q]
        for u, v in zip(a, a[1:]):
            W.add(u, v, 0 if w else 2, float(np.clip(2 * min(f - 0.1, k - 0.45) if w else 2.2, 0.9, 4.0)))
    tracks = shapely.STRtree(G.rails.line) if len(G.rails.line) else None
    refuge = collections.defaultdict(list)
    for ends, x, J, g, r in cross:
        a, b = (W.node(*np.round(np.round(e[0] / 0.05) * 0.05, 3)) for e in ends)
        sig = J.sig.id if g is not None else -1
        W.add(a, b, 1, x['w'], sig, g or 0, r)
        for e, k in ((ends[0], a), (ends[1], b)):
            if J is not None:
                refuge[J.id].append((e[0], k, x, sig, g or 0, r))
    for v in refuge.values():  # medians: the way over one carriageway goes on over the other
        for i, (p, k, x, s, g, r) in enumerate(v):
            for p2, k2, x2, s2, g2, r2 in v[:i]:
                D = math.hypot(*(p - p2))
                d = unit(x['p1'] - x['p0'])
                if x is x2 or not 0.3 < D < 15 or abs(unit(p2 - p) @ d) < 0.85 or r2 == r:
                    continue
                m = shapely.LineString([p, p2])
                if road.length(m)[0] < 1.6:
                    rail = tracks is not None and len(tracks.query(m, predicate='intersects'))
                    W.add(
                        k, k2, 1 if rail else 0, x['w'], s if rail and s == s2 else -1, g if rail and s == s2 else 0, -1
                    )
    return finish(n, G, W, H, deck_walks(n, off, region))


def finish(n, G, W, H, decks):
    """Bridges, heights, the road beside every segment, no crumbs."""
    P = np.array([[x, z] for x, z, _ in W.p])
    y = H(P[:, 0], P[:, 1])
    T = cKDTree(P)
    base = len(P)
    Y = list(y)
    Q = list(map(tuple, P))
    seg = list(W.seg.values())
    for q in decks:
        q = simplify(resample3(q, 6.0), 0.05, 20.0)
        ids = []
        for p in q:
            ids.append(len(Q))
            Q.append((p[0], p[1]))
            Y.append(p[2])
        seg += [[a, b, 0, 1.8, -1, 0, -1] for a, b in zip(ids, ids[1:])]
        for k in (0, -1):
            d, j = T.query(q[k, :2], k=12, distance_upper_bound=9.0)
            j = [int(v) for v, w in zip(j, d) if np.isfinite(w) and abs(y[v] - q[k, 2]) < 1.2]
            if j:
                seg.append([ids[k], j[0], 0, 1.8, -1, 0, -1])
    P, Y = np.array(Q), np.array(Y)
    up = list(range(len(P)))

    def find(i):
        while up[i] != i:
            up[i] = up[up[i]]
            i = up[i]
        return i

    for s in seg:
        up[find(s[0])] = find(s[1])
    ln = lambda s: math.hypot(*(P[s[0]] - P[s[1]]))
    size = collections.Counter()
    for s in seg:
        size[find(s[0])] += ln(s)
    seg = [s for s in seg if size[find(s[0])] > 60 and ln(s) > 0.051]
    used = sorted({i for s in seg for i in s[:2]})
    new = {k: i for i, k in enumerate(used)}
    R = [r for r in G.roads if not r.internal]
    T = shapely.STRtree([shapely.LineString(r.p[:, [0, 2]]) for r in R])
    mid = shapely.points([(P[s[0]] + P[s[1]]) / 2 for s in seg])
    i, j = T.query_nearest(mid, max_distance=22.0, all_matches=False)
    beside = np.full(len(seg), -1)
    beside[i] = [R[k].id for k in j]
    a = {
        'walk_pos': np.c_[P[used], Y[used]][:, [0, 2, 1]].astype(np.float32),
        'walk_ab': np.array([(new[s[0]], new[s[1]]) for s in seg], np.uint32),
        'walk_kind': np.array([s[2] for s in seg], np.uint8),
        'walk_width': np.array([s[3] for s in seg], np.float32),
        'walk_signal': np.array([s[4] for s in seg], np.int32),
        'walk_group': np.array([s[5] for s in seg], np.uint8),
    }
    a['walk_edge'] = np.array([s[6] if s[6] >= 0 else b if s[2] != 2 else -1 for s, b in zip(seg, beside)], np.int32)
    return a


def resample3(p, step):
    S = cum(p)
    return at(p, np.linspace(0, S[-1], max(2, math.ceil(S[-1] / step) + 1)), S)
