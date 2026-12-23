"""Road graph, lanes, signals, walking network, streetcar lines and stops of the real city, from the street network of the roads module.
  graph.py            .cache/stage/net.* -> .cache/stage/world/graph.npz + graph.json     (arrays of global.pack, docs/modules/world-format.md)
Steps: world_roads (road graph, intersections, lanes) -> world_lanes (movements, rails) -> world_signals -> world_walk -> world_transit. Takes 40 s for the whole city on a quiet machine."""

import sys, time
from world_roads import *
from world_lanes import *
from packing import Strings, csr
import world_curb, world_highway, world_park, world_signals, world_transit, world_walk
from terrain import Field

KINDS = {'S': 0, 'L': 1, 'R': 2, 'U': 3}


def switch_cuts(spans, R):
    """Shared lanes are cut where a track leaves or joins them: switches between intersections, and curves that begin before the stop line."""
    T = [s for s in spans if s.src and any(q[0] == 'T' for sec in s.e.sections for q in sec['strips'])]
    if not T:
        return
    P = R.switches()
    i, j = shapely.STRtree([shapely.LineString(s.e.xz) for s in T]).query(
        shapely.points(P), predicate='dwithin', distance=4.0
    )
    add = lambda s, u: (
        s.cuts.append(u)
        if s.m[0] + 1.6 < u < s.L - s.m[1] - 1.6 and all(abs(u - w) > 1.6 for w in [*s.cuts, *s.u])
        else None
    )
    for a, b in zip(i, j):
        add(T[b], shapely.LineString(T[b].e.xz).project(shapely.Point(P[a])) - T[b].r.s0)
    for s in T:
        u = np.arange(s.m[0], s.L - s.m[1], 1.0)
        if len(u) < 8:
            continue
        g = s.pose(u)
        t = unit(g[:, 3:5])
        for dr in (1, -1):
            c_ = [
                ((q['s0'] + q['s1']) / 2 - s.r.s0, (w[3] + w[4]) / 2)
                for q in s.e.sections
                for w in q['strips']
                if w[0] == 'T' and w[1] == dr
            ]
            if not c_:
                continue
            on = np.zeros(len(u), bool)
            R.hold(g[:, :2], t * dr, np.c_[-t[:, 1], t[:, 0]] * dr, np.interp(u, *zip(*c_)) * dr, u, on)
            for i in np.flatnonzero(on[1:] != on[:-1]):
                add(s, float(u[i] + 0.5))


def build(n, region, say=print):
    G = type('Graph', (), {})()
    G.n = n
    G.plan = Plan(n)
    G.plan.missing and say(G.plan.missing, 'streets of the ground plan are out of date')
    G.uses = world_curb.uses(n, G.plan)
    world_curb.close(n, G.uses)
    say(
        'curb lanes shut on',
        len(G.uses.closed),
        'streets,',
        dict(collections.Counter(q['what'] for q in G.uses.things)),
    )
    G.nodes, G.roads = build_roads(n, region)
    G.J = build_junctions(G.nodes, G.roads, n, G.plan)
    G.spans = build_spans(n, G.roads, G.J)
    say(len(G.nodes), 'nodes', len(G.roads), 'roads', sum(q.real for q in G.J), 'intersections')
    G.rails = Rails(n, region)
    switch_cuts(G.spans, G.rails)
    twins = Twins(n)
    lanes = [l for s in G.spans for l in lay(s, n, G.rails, twins)]
    for l in lanes:
        l.p = tidy(l.p)
    extra, moves = rail_lanes(G.rails, [l for l in lanes if l.kind == 2], G.J, region)
    say(len(lanes), 'lanes,', len(extra), 'streetcar pieces')
    curb = Curbline(G.plan.S)
    lanes += extra
    lanes += [l for q in G.J for l in connect(q, moves, curb)]
    G.lanes = prune(lanes, region, G.rails.portals)
    close_rim(G.lanes, region)
    say(len(G.lanes), 'lanes with movements')
    say('%d turns kept off the curb, %d still touch it, %d dropped' % off_curbs(G.lanes, curb))
    world_transit.build(n, G, say)
    park, G.hydrants = world_park.parking(n, G.plan, G.roads, world_transit.reserve(G), G.uses, G.lanes)
    G.lanes += park
    say(
        len(park),
        'parking lanes,',
        sum(int(l.L // 6.2 + 0.01) for l in park),
        'places,',
        sum(map(len, G.hydrants.values())),
        'hydrants',
    )
    G.signals = world_signals.make(G.J)
    b, a, k = world_signals.coordinate(G.signals, G.lanes, G.J)
    say(len(G.signals), f'signals, platoons that meet a green: {b * 100:.0f}% -> {a * 100:.0f}% on {k} links')
    for i, l in enumerate(G.lanes):
        l.id = i
    return G


def prune(lanes, region, portals):
    """Drop what leads nowhere inside the city, and movements that lost an end. Streetcars may leave by a tunnel."""
    rim = shapely.union_all([shapely.boundary(region), *(shapely.Point(p) for p in portals)])
    shapely.prepare(rim)
    while True:
        bad = {
            id(l)
            for l in lanes
            if not l.nxt
            and rim.distance(shapely.Point(l.p[-1, :2])) > 25
            and (l.kind in (1, 3) or l.from_ is not None or l.road is not None and l.road.cls > C_LOCAL)
        }
        if not bad:
            return lanes
        for l in lanes:
            l.nxt = [t for t in l.nxt if id(t) not in bad]
            l.left = None if id(l.left) in bad else l.left
            l.right = None if id(l.right) in bad else l.right
        lanes = [l for l in lanes if id(l) not in bad]


def close_rim(lanes, region):
    """Traffic comes and goes a dozen metres in front of the barriers that props.py puts across every street at the edge of the map."""
    inner = region.buffer(-1.8)
    shapely.prepare(inner)
    fed = {id(t) for l in lanes for t in l.nxt}
    memo = {}

    def gap(r, end):
        if (r.id, end) not in memo:
            q = r.p[:, [0, 2]]
            memo[r.id, end] = rim_row(q[::-1] if end else q, r.W, inner) + 11.8
        return memo[r.id, end]

    for l in lanes:
        r = l.road
        if r is None:
            continue
        i, j = (0, 1) if l.dir > 0 else (1, 0)
        s0 = gap(r, i) if (r.a, r.b)[i].edge and id(l) not in fed else 0.0
        s1 = gap(r, j) if (r.a, r.b)[j].edge and not l.nxt else 0.0
        if s0 + s1:
            L = l.L
            k = min(1.0, max(L - 2.0, L / 2) / (s0 + s1))
            l.p = cut(l.p, s0 * k, L - s1 * k)


def arrays(G):
    """Everything as the flat arrays of global.pack. String ids point into the returned table."""
    st = Strings()
    a = {}
    f = np.float32
    N, E, L = G.nodes, G.roads, G.lanes
    cls3 = lambda r: any(q[0] == 'T' for sec in G.n.edges[r.src].sections for q in sec['strips'])
    a['node_pos'] = np.array([o.p for o in N], f)
    a['node_signal'] = np.array([o.signal for o in N], np.int32)
    a['node_ctrl'] = np.array([o.ctrl for o in N], np.uint8)
    a['edge_ab'] = np.array([(r.a.id, r.b.id) for r in E], np.uint32)
    a['edge_name'] = np.array([st(r.name) for r in E], np.uint32)
    a['edge_cls'] = np.array([r.cls for r in E], np.uint8)
    a['edge_limit'] = np.array([r.limit for r in E], np.uint8)
    a['edge_width'] = np.array([r.W for r in E], f)
    a['edge_layer'] = np.array([r.layer for r in E], np.int8)
    across = np.zeros((len(E), 2), np.uint8)
    live = {id(l) for l in L}
    for s in G.spans:
        for d in (0, 1):
            for row in s.rows[d]:
                if row:
                    i = row[0].road.id
                    across[i, d] = max(across[i, d], sum(id(l) in live for l in CARS(row)))
    fl = []
    for r in E:
        S = {(q[0], q[3] < 0) for sec in G.n.edges[r.src].sections for q in sec['strips']}
        k = {q for q, _ in S}
        fl.append(
            r.oneway
            | (r.layer > 0) << 1
            | (r.layer < 0 or 'tunnel' in r_tags(G, r) or 'covered' in r_tags(G, r)) << 2
            | ('T' in k) << 3
            | ('B' in k) << 4
            | (('P', True) in S) << 5
            | (('P', False) in S) << 6
            | bool(r.closed) << 7
        )
    a['edge_lanes'] = across
    a['edge_flags'] = np.array(fl, np.uint16)
    a['edge_pts_at'], a['edge_pts'] = csr([road_line(r) for r in E], f, 3)
    ix = lambda l: -1 if l is None else l.id
    a['lane_edge'] = np.array([l.road.id if l.road else -1 for l in L], np.int32)
    a['lane_dir'] = np.array([l.dir if l.road else 0 for l in L], np.int8)
    a['lane_kind'] = np.array([l.kind for l in L], np.uint8)
    a['lane_turn'] = np.array([KINDS[l.turn] if not l.road else 0 for l in L], np.uint8)
    a['lane_limit'] = np.array([l.limit for l in L], np.uint8)
    a['lane_side'] = np.array([(ix(l.left), ix(l.right)) for l in L], np.int32).reshape(-1, 2)
    a['lane_stop'] = np.array([l.stop for l in L], f)
    a['lane_signal'] = np.array([l.signal for l in L], np.int32)
    a['lane_group'] = np.array([max(l.group, 0) for l in L], np.uint8)
    a['lane_pts_at'], a['lane_pts'] = csr([l.p[:, [0, 2, 1]] for l in L], f, 3)
    a['lane_next_at'], a['lane_next'] = csr([[t.id for t in l.nxt] for l in L], np.uint32)
    S = G.signals
    a['sig_pos'] = np.array([s.c for s in S], f)
    a['sig_time'] = np.array([(s.cycle, s.offset) for s in S], f)
    a['sig_groups_at'], g = csr([s.groups for s in S], np.float64, 5)
    a['sig_groups'] = g[:, :3].astype(f)
    a['sig_group_kind'] = g[:, 3].astype(np.uint8)
    a['sig_group_yaw'] = g[:, 4].astype(f)
    return a, st


def r_tags(G, r):
    return G.n.edges[r.src].tags


def road_line(r):
    p = simplify(r.p[:, [0, 2, 1]], 0.04, 24.0)[:, [0, 2, 1]]
    p[0], p[-1] = r.a.p, r.b.p
    return p


def soften(lanes):
    """Short pieces, mostly of rail, often meet at an angle: there both lanes are drawn again as one smooth curve from a few metres before the joint to a few metres behind it. Everything else that begins or ends at the joint follows."""
    idx = {id(l): i for i, l in enumerate(lanes)}
    up = list(range(2 * len(lanes)))
    joint = collections.defaultdict(list)  # 2 i = start of lane i, 2 i + 1 = its end

    def find(i):
        while up[i] != i:
            up[i] = up[up[i]]
            i = up[i]
        return i

    def pose(p, S, s):
        a, b, c_ = at(p[:, :2], [s, max(s - 0.4, 0.0), min(s + 0.4, S[-1])], S)
        return a, unit(c_ - b)

    def redraw(p, S, q, s):
        a, b = min(0.3, s[0] / 2), min(0.3, (S[-1] - s[-1]) / 2)
        return np.r_[
            p[S < s[0] - a], np.c_[q, np.interp(s, S, p[:, 2])], p[S > s[-1] + b]
        ]  # p with a new plan q between the arc lengths s[0] and s[-1]

    for i, l in enumerate(lanes):
        for t in l.nxt:
            up[find(2 * i + 1)] = find(2 * idx[id(t)])
    for i, l in enumerate(lanes):
        joint[find(2 * i)].append((l, 0))
        joint[find(2 * i + 1)].append((l, 1))
    for reach in (5.0, 5.0, 9.0, 3.0):
        for i, l in enumerate(lanes):
            for t in l.nxt:
                if not 0.1 < abs(angle(l.h1, t.h0)) < 1.0:
                    continue
                S, T = cum(l.p[:, :2]), cum(t.p[:, :2])
                u, v = min(reach, S[-1] / 2), min(reach, T[-1] / 2)
                (a, h), (b, k) = pose(l.p, S, S[-1] - u), pose(t.p, T, v)
                if abs(angle(h, k)) > 0.7 or (b - a) @ h < 0.5 * (u + v):
                    continue  # a corner, not a flaw
                q = hermite(a, h, b, k, 0.36, 0.6)
                W = cum(q)
                m = W[-1] * u / (u + v)
                o = at(q, [m], W)
                d = o[0] - l.p[-1, :2]
                if d @ d > 0.5:
                    continue
                x, y = W < m - 0.2, W > m + 0.2
                J = joint[find(2 * i + 1)]
                new = {
                    id(l): redraw(l.p, S, np.r_[q[x], o], S[-1] - u + np.r_[W[x], m] / m * u),
                    id(t): redraw(t.p, T, np.r_[o, q[y]], (np.r_[m, W[y]] - m) / (W[-1] - m) * v),
                }
                for w, e in J:
                    if w is not l and w is not t:
                        R = cum(w.p[:, :2])
                        R = R[-1] - R if e else R
                        new[id(w)] = w.p + np.c_[d * (1 - ease(R / min(6.0, R.max() / 2)))[:, None], np.zeros(len(R))]
                pairs = [(f, g) for f, e in J if e for g in f.nxt]
                if max(sharpest(new[id(f)], new[id(g)]) for f, g in pairs) < 0.8 * max(
                    sharpest(f.p, g.p) for f, g in pairs
                ):
                    for w, _ in J:
                        w.p = new[id(w)]


def sharpest(p, q, near=6.0):
    """Largest change of direction from one segment to the next where lane p runs on into lane q."""
    p, q = p[-1 - np.searchsorted(cum(p[::-1, :2]), near) :], q[: 1 + np.searchsorted(cum(q[:, :2]), near)]
    d = np.r_[np.diff(p[:, :2], axis=0), np.diff(q[:, :2], axis=0)]
    d = d[np.hypot(*d.T) > 0.02]
    a = np.arctan2(d[:, 1], d[:, 0])
    return float(np.abs((np.diff(a) + np.pi) % (2 * np.pi) - np.pi).max(initial=0.0))


def finish(G):
    """Stop lines, tidy polylines."""
    soften(G.lanes)
    for q in G.J:
        for l in q.legs:
            if l.r.st[l.end] is not None:
                for a in arriving(l):
                    a.stop = l.r.st[l.end] - l.r.m[l.end] - a.trim
    for c in G.lanes:  # streetcars that leave the lane at a switch before the stop line stop beside it
        if c.kind != 1 or c.from_ is None or c.from_.stop >= 0:
            continue
        q, d = c.from_, 0.0
        for _ in range(3):
            q = next((t for t in q.nxt if t.from_ is None and t.road is c.from_.road and t.dir == c.from_.dir), None)
            if q is None:
                break
            d += q.L
            if q.stop >= 0:
                if 1 < d - q.stop < c.L:
                    c.stop, c.signal, c.group = c.L - (d - q.stop), q.signal, q.group
                break
    for l in G.lanes:
        l.p = simplify(l.p, 0.01, 20.0)


if __name__ == '__main__':
    t0 = time.time()
    say = lambda *a: print(*a, f'{time.time() - t0:.1f}s', flush=True)
    n = Net.load()
    G = build(n, REGION, say)
    finish(G)
    a, st = arrays(G)
    w = world_walk.build(n, G, G.plan, Field.load())
    a |= w
    t, lines = world_transit.arrays(G, G.stops + world_transit.entrances(w), st)
    a |= t
    say(
        len(w['walk_pos']),
        'walk nodes',
        len(w['walk_ab']),
        'segments,',
        int((w['walk_kind'] == 1).sum()),
        'crosswalks,',
        int((w['walk_signal'] >= 0).sum()),
        'with signal',
    )
    [st(q) for q in world_highway.texts()]
    np.savez_compressed(f'{WORLD}/graph.npz', **a)
    json.dump({'strings': st.list, 'lines': lines}, open(f'{WORLD}/graph.json', 'w'), separators=(',', ':'))
    say('graph.npz', round(os.path.getsize(f'{WORLD}/graph.npz') / 1e6, 1), 'MB')
