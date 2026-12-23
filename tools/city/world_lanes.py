"""Second half of the lane graph: the paths through intersections and the streetcar network. Used by graph.py.
Every movement is one polyline from the end of a lane to the start of another, tangent at both ends, the way a driver (or a rail) takes it."""

import collections
from world_common import *
from world_roads import Lane

TAGS = {
    'left': 'L',
    'sharp_left': 'L',
    'through': 'S',
    'right': 'R',
    'sharp_right': 'R',
    'merge_to_left': 'S',
    'merge_to_right': 'S',
    'slight_left': 'LS',
    'slight_right': 'RS',
    'reverse': 'U',
}
# King Street transit priority corridor: cars must leave King at these crossings, only streetcars go straight
YARD = box(-2160, -3400, -1940, -3100)  # Hillcrest works: sidings, no service
KING_STOPS = (
    'Bathurst Street',
    'Spadina Avenue',
    'University Avenue',
    'Bay Street',
    'Yonge Street',
    'Church Street',
    'Jarvis Street',
)


def cornering(R, *limits):
    return max(8, min(*limits, int(3.6 * math.sqrt(2.6 * R))))  # km/h for a calm 0.27 g


# ------------------------------------------------------------------------------------------------ rails
class Rails:
    """The directed streetcar track network of net.npz."""

    def __init__(s, n, region):
        s.q = [n.tram(i)[:, [0, 2, 1]].astype(float) for i in range(len(n.trk_ptr) - 1)]
        s.q = [
            q
            for q in s.q
            if shapely.intersects(region, l := shapely.LineString(q[:, :2])) and not shapely.within(l, YARD)
        ]
        s.portals = portals()
        s.q += bridges(s.q)
        s.S = [cum(q) for q in s.q]
        E = np.array([q[k, :2] for q in s.q for k in (0, -1)]).reshape(-1, 2)
        ids = {}
        I = [ids.setdefault(min(v), len(ids)) for v in cKDTree(E).query_ball_point(E, 0.4)]
        s.a, s.b = I[::2], I[1::2]
        s.start = collections.defaultdict(list)
        [s.start[a].append(i) for i, a in enumerate(s.a)]
        s.deg = collections.Counter(s.a + s.b)
        s.pts = np.concatenate([q[:, :2] for q in s.q]) if s.q else np.zeros((1, 2))
        s.t = np.concatenate([tangents(q) for q in s.q]) if s.q else np.zeros((1, 2))
        s.tree = cKDTree(s.pts)
        s.line = [shapely.LineString(q[:, :2]) for q in s.q]

    def hold(s, base, t, nr, o, v, on=None):
        """Lateral offsets o of a shared lane along stations v, moved onto the rail of the same direction; soft hand-over where there is none. Where tracks branch, the one that keeps the line of the 25 m around it wins."""
        d, j = s.tree.query(base + nr * o[:, None], k=8, distance_upper_bound=2.2)
        lat = np.full(d.shape, np.nan)
        for c_ in range(8):
            ok = np.isfinite(d[:, c_])
            q = j[ok, c_]
            w = s.t[q]
            e = s.pts[q] - base[ok]
            al = (w * t[ok]).sum(1)
            g = al > 0.97
            k = np.flatnonzero(ok)[g]
            lat[k, c_] = ((e[g] - w[g] * ((e[g] * t[k]).sum(1) / al[g])[:, None]) * nr[k]).sum(1)
        i = np.flatnonzero(~np.isnan(lat).all(1))
        m = np.arange(len(i))
        lat = lat[i] - o[i, None]
        if not len(i):
            return o
        near = lat[m, (~np.isnan(lat)).argmax(1)]
        trend = np.array([np.median(near[np.abs(v[i] - u) < 13]) for u in v[i]])
        lat = lat[m, np.nanargmin(np.abs(lat - trend[:, None]), 1)]
        k = np.ones(len(i), bool)  # near its ends the rail may turn away: from there the lane keeps straight on
        for q in (range(len(i)), range(len(i) - 1, -1, -1)):
            for a in q:
                if abs(lat[a] - trend[a]) < 0.05:
                    break
                k[a] = False
        i, lat = i[k], lat[k]
        if on is not None:
            on[i] = True
        return o + np.interp(v, v[i], lat) * (1 - ease(np.abs(v[:, None] - v[i][None]).min(1) / 40)) if len(i) else o

    def switches(s):
        return np.array(
            [
                next(q[0 if a == k else -1, :2] for q, a, b in zip(s.q, s.a, s.b) if k in (a, b))
                for k, c_ in s.deg.items()
                if c_ > 2
            ]
        ).reshape(-1, 2)


def portals():
    """Where streetcars go underground (Queens Quay at Bay, Spadina below Bloor): their lanes begin and end there as they do at the edge of the map."""
    W = [(t, q) for _, t, q, _ in ways('rail') if t.get('railway') == 'tram']
    low = lambda t: t.get('tunnel') == 'yes' and t.get('service') != 'yard'
    top = {tuple(np.round(p, 1)) for t, q in W if not low(t) for p in q[[0, -1]]}
    return np.array([p for t, q in W if low(t) for p in q[[0, -1]] if tuple(np.round(p, 1)) in top]).reshape(-1, 2)


def bridges(Q, reach=40.0):
    """Straight pieces over gaps in a track, such as the one below the expressway at Lower Spadina: an end that faces a beginning in the same line."""
    A = np.array([q[0, :2] for q in Q])
    B = np.array([q[-1, :2] for q in Q])
    loose = [i for i in range(len(Q)) if np.hypot(*(A - B[i]).T).min() > 0.4]
    free = [i for i in range(len(Q)) if np.hypot(*(B - A[i]).T).min() > 0.4]
    out = []
    for i in loose:
        h = unit(Q[i][-1, :2] - Q[i][max(-4, -len(Q[i])), :2])
        for j in free:
            d = A[j] - B[i]
            L = math.hypot(*d)
            k = unit(Q[j][min(3, len(Q[j]) - 1), :2] - A[j])
            if 1 < L < reach and h @ d > 0.985 * L and h @ k > 0.97:
                u = np.linspace(0, 1, max(2, int(L / 2) + 1))[:, None]
                out.append(Q[i][-1] * (1 - u) + Q[j][0] * u)
                break
    return out


def rail_lanes(R, mixed, junctions, region):
    """Streetcar-only lanes on reserved track, loops and curves, and every streetcar movement through an intersection. mixed = lanes shared with cars, which already lie on the rails.
    -> new lanes, {(from lane, to lane): connector}"""
    zones = [
        (q, shapely.MultiPoint(z).convex_hull)
        for q, z in ((q, zone(q)) for q in junctions if q.real and len(q.legs) > 1)
        if len(z) > 2
    ]
    ztree = shapely.STRtree([z for _, z in zones])
    mtree = shapely.STRtree([shapely.LineString(l.p[:, :2]) for l in mixed])
    parts = []
    first, last = {}, {}
    railed = set()
    for i, line in enumerate(R.line):  # cut every piece of track into: on a shared lane, inside an intersection, free
        L = line.length
        M, Z = [], []
        for j in mtree.query(line, predicate='dwithin', distance=0.3) if len(mixed) else ():
            l = mixed[j]
            a, b = line.project(shapely.Point(l.p[0, :2])), line.project(shapely.Point(l.p[-1, :2]))
            if (
                b - a > 0.3
                and max(
                    shapely.LineString(l.p[:, :2]).distance(line.interpolate(a + (b - a) * w)) for w in (0.25, 0.5, 0.8)
                )
                < 0.13
            ):
                M.append((a, b, l))
                railed.add(id(l))
        for j in ztree.query(line, predicate='intersects') if zones else ():
            g = shapely.intersection(line, zones[j][1])
            for h in getattr(g, 'geoms', [g]):
                if h.geom_type == 'LineString' and h.length > 0.5:
                    a, b = sorted((line.project(shapely.Point(h.coords[0])), line.project(shapely.Point(h.coords[-1]))))
                    Z.append((a, b, zones[j][0]))
        g = shapely.intersection(line, region)
        In = [
            sorted((line.project(shapely.Point(h.coords[0])), line.project(shapely.Point(h.coords[-1]))))
            for h in getattr(g, 'geoms', [g])
            if h.geom_type == 'LineString'
        ]
        B = [0.0]
        row = []
        for x in sorted(x for q in (*M, *Z, *In) for x in q[:2]):
            if x - B[-1] > 0.3 and 0.8 < x < L - 0.8:
                B.append(x)
        B.append(L)
        for a, b in zip(B, B[1:]):
            m = (a + b) / 2
            hit = next((q for q in M if q[0] < m < q[1]), None)
            z = next((q for q in Z if q[0] < m < q[1]), None)
            if not any(p < m < q for p, q in In):
                continue
            row.append([i, a, b, 'M' if hit else 'J' if z else 'F', (hit or z or (0, 0, None))[2]])
        k = 0
        while k < len(row):  # slivers join the intersection or the track beside them
            q = row[k]
            if q[3] != 'M' and q[2] - q[1] < 1.2:
                nb = [
                    w
                    for w in (row[k - 1] if k else None, row[k + 1] if k + 1 < len(row) else None)
                    if w and w[3] != 'M'
                ]
                if nb:
                    w = next((w for w in nb if w[3] == 'J'), nb[0])
                    w[1], w[2] = min(w[1], q[1]), max(w[2], q[2])
                    row.pop(k)
                    continue
            k += 1
        parts += row
        if row and row[0][1] < 0.01:
            first[i] = row[0]
        if row and row[-1][2] > L - 0.01:
            last[i] = row[-1]
    for l in mixed:
        if id(l) not in railed:
            l.kind = 0  # the last metres before a stop line after the rails have turned off
    P = [tuple(q[:3]) + (q[3], q[4]) for q in parts]
    at_start = {}
    [at_start.setdefault((q[0], round(q[1], 3)), k) for k, q in enumerate(P)]
    nxt = [[] for _ in P]
    head = lambda i, u: unit(
        at(R.q[i][:, :2], [min(u + 0.8, R.S[i][-1])], R.S[i])[0] - at(R.q[i][:, :2], [max(u - 0.8, 0)], R.S[i])[0]
    )
    for k, q in enumerate(P):
        i, _, b, _, _ = q
        e = at_start.get((i, round(b, 3)))
        if e is not None:
            nxt[k].append(e)
        elif b > R.S[i][-1] - 0.01:
            nxt[k] = [
                at_start[j, 0.0] for j in R.start[R.b[i]] if (j, 0.0) in at_start and head(i, b) @ head(j, 0.0) > 0.8
            ]
    prv = [[] for _ in P]
    [prv[e].append(k) for k, v in enumerate(nxt) for e in v]
    P = [
        q[:3] + ('F', None) if q[3] == 'J' and not (prv[k] and nxt[k]) else q for k, q in enumerate(P)
    ]  # a tunnel mouth in the middle of an intersection is track like any other
    poly = lambda k: cut(R.q[P[k][0]], P[k][1], P[k][2], R.S[P[k][0]])

    def join(ks):
        q = [poly(k) for k in ks]
        return np.concatenate([q[0]] + [p[1:] for p in q[1:]])

    out, lane = [], {}
    for k, q in enumerate(P):
        if q[3] == 'M':
            lane[k] = q[4]
    for k, q in enumerate(P):  # free track: one lane from branch to branch
        if q[3] != 'F' or len(prv[k]) == 1 and P[prv[k][0]][3] == 'F' and len(nxt[prv[k][0]]) == 1:
            continue
        ks = [k]
        while (
            len(nxt[ks[-1]]) == 1
            and P[nxt[ks[-1]][0]][3] == 'F'
            and len(prv[nxt[ks[-1]][0]]) == 1
            and nxt[ks[-1]][0] not in ks
        ):
            ks.append(nxt[ks[-1]][0])
        p = join(ks)
        l = Lane(
            kind=1,
            p=p,
            track=[P[x][:3] for x in ks],
            limit=min(40, max(10, int(3.6 * math.sqrt(1.0 * radius(p[::2] if len(p) > 6 else p))))),
        )
        out.append(l)
        for x in ks:
            lane[x] = l
    came = {id(w): l for l in mixed for w in l.nxt if w.from_ is None and w.road is not None}
    spot = lambda k, e: at(R.q[P[k][0]], [P[k][e]], R.S[P[k][0]])[0, :2]
    off = lambda l, i, p: math.hypot(*(l.p[i, :2] - p))

    def enter(
        k,
    ):  # a rail may join or leave a shared lane beyond its first piece: take the piece that begins (ends) there
        l, p = lane[k], spot(k, 1)
        while (
            l.road is not None
            and (w := next((w for w in l.nxt if w.from_ is None and w.road is not None and w.kind == 2), None))
            and off(w, 0, p) < off(l, 0, p)
        ):
            l = w
        return l

    def leave(k):
        l, p = lane[k], spot(k, 2)
        while (w := came.get(id(l))) and off(w, -1, p) < off(l, -1, p):
            l = w
        return l

    moves = {}
    for k, l in list(lane.items()):
        if P[k][3] == 'F' and any(lane.get(e) is l for e in nxt[k]):
            continue
        if P[k][3] == 'M' and any(e not in lane or P[e][3] == 'F' for e in nxt[k]):
            l = leave(k)
        for e in nxt[k]:
            if e in lane:
                t = enter(e) if P[k][3] == 'F' else lane[e]
                if t is not l and t not in l.nxt:
                    l.nxt.append(t)
                continue
            todo = [[e]]
            while todo:  # every way through the intersection along the rails
                ks = todo.pop()
                ends = nxt[ks[-1]]
                if len(ks) > 14:
                    continue
                for f in ends:
                    if f in lane:
                        t = enter(f)
                        if (id(l), id(t)) in moves or t is l:
                            continue
                        p = join(ks)
                        th = angle(l.h1, t.h0)
                        turn = 'S' if abs(th) < 0.45 else 'R' if th > 0 else 'L'
                        both = l.kind == t.kind == 2 and turn == 'S'
                        c_ = Lane(
                            kind=2 if both else 1,
                            p=p,
                            turn=turn,
                            from_=l,
                            to=t,
                            j=P[ks[0]][4],
                            track=[P[x][:3] for x in ks],
                            limit=min(l.limit, t.limit) if turn == 'S' else 15,
                        )
                        c_.nxt = [t]
                        l.nxt.append(c_)
                        moves[id(l), id(t)] = c_
                        out.append(c_)
                    elif f not in ks:
                        todo.append(ks + [f])
    before = collections.defaultdict(list)
    [before[id(t)].append(l) for l in [*mixed, *out] for t in l.nxt]
    for l in [
        l
        for l in out
        if l.from_ is None
        and len(before[id(l)]) == 1
        and l.nxt
        and (l.L < 1.5 or l.L < 6 and off(l, -1, before[id(l)][0].p[-1, :2]) < 1.2)
    ]:  # slivers between a shared lane and a switch: whoever follows starts at the lane
        q = before[id(l)][0]
        q.nxt = [t for t in q.nxt if t is not l] + [t for t in l.nxt if t not in q.nxt]
        out.remove(l)
        for t in l.nxt:
            before[id(t)] = [q if w is l else w for w in before[id(t)]]
            t.from_ = q if t.from_ is l else t.from_
        if q.to is l:
            q.to = l.nxt[0]
    new = {id(l) for l in out}
    head = {
        id(t): l.p[-1] for l in mixed for t in l.nxt if id(t) in new and t.from_ is None
    }  # joints exact to the millimetre: shared lanes stay, free track gives way, movements follow both
    for l in out:
        if l.from_ is None:
            t = next((t for t in l.nxt if t.from_ is None), None)
            l.p = pull(resample(l.p, 1.5), head.get(id(l), l.p[0]), l.p[-1] if t is None else head.get(id(t), t.p[0]))
    for l in out:
        for t in l.nxt:
            if l.from_ is None and t.from_ is None and id(t) in new and id(t) not in head:
                t.p[0] = l.p[-1]
    for l in out:
        if l.from_ is not None:
            l.p = pull(resample(l.p, 1.5), l.from_.p[-1], l.to.p[0])
    return out, moves


def pull(p, a, b, reach=8.0):
    """Bend the ends of polyline p onto the points a and b."""
    l = shapely.LineString(p[:, :2])
    u, v = l.project(shapely.Point(a[:2])), l.project(shapely.Point(b[:2]))
    p = cut(p, u, v) if v - u > 0.5 else np.array([a, (a + b) / 2, b])  # the ends may overlap: no turning back
    S = cum(p)
    r = min(reach, S[-1] * 0.45)
    p = p + (a - p[0]) * (1 - ease(S / r))[:, None] + (b - p[-1]) * (1 - ease((S[-1] - S) / r))[:, None]
    p[0], p[-1] = a, b
    return p


def zone(J):
    """Corners of the area that belongs to an intersection: the lane ends on both curbs of every leg."""
    out = []
    for l in J.legs:
        p = l.r.pt(l.r.out(l.end, min(l.r.m[l.end], l.r.L)))
        d = l.r.dirn(l.end, l.r.m[l.end])
        out += [p + rot(d) * l.hw, p - rot(d) * l.hw]
    return np.array(out)


# ------------------------------------------------------------------------------------------------ cars and bikes
def arriving(l):
    s = l.r.span
    rows = s.rows[0] if l.end == 1 and s.parts[-1] is l.r else s.rows[1] if l.end == 0 and s.parts[0] is l.r else []
    return rows[-1] if rows else []


def leaving(l):
    s = l.r.span
    rows = s.rows[0] if l.end == 0 and s.parts[0] is l.r else s.rows[1] if l.end == 1 and s.parts[-1] is l.r else []
    return rows[0] if rows else []


CARS = lambda row: [q for q in row if q.kind in (0, 2)]
BIKES = lambda row: [q for q in row if q.kind == 3]


def straight(A, B):
    """Which lane continues in which across an intersection: order kept, least sideways movement, everybody gets somewhere and every lane gets somebody. -> [(a, b)]"""
    if len(A) > len(B):
        return [(a, b) for b, a in _pair(B, A, lambda q: (q.p[0, :2], q.h0), lambda q: (q.p[-1, :2], q.h1))]
    return _pair(A, B, lambda q: (q.p[-1, :2], q.h1), lambda q: (q.p[0, :2], q.h0))


def _pair(A, B, pa, pb):
    """Every b gets one a, in order, no a left out. Sideways positions are compared on the line through the ends of A."""
    h = unit(sum(pa(a)[1] for a in A))
    o = pa(A[0])[0]
    la = [float((pa(a)[0] - o) @ rot(h)) for a in A]
    lb = []
    for b in B:
        q, d = pb(b)
        q = q - o
        lb.append(float((q - d * (q @ h) / max(d @ h, 0.3)) @ rot(h)))
    n, m = len(A), len(B)
    D = np.full((n, m), 1e9)
    up = np.zeros((n, m), bool)
    for j in range(m):
        for i in range(min(j + 1, n)):
            k = abs(la[i] - lb[j]) ** 1.5
            if not j:
                D[i, j] = k if not i else 1e9
                continue
            stay, step = D[i, j - 1], D[i - 1, j - 1] if i else 1e9
            up[i, j] = step <= stay
            D[i, j] = k + min(stay, step)
    i, out = n - 1, []
    for j in range(m - 1, -1, -1):
        out.append((A[i], B[j]))
        i -= int(up[i, j])
    return out[::-1]


def moves_of(row, have, one, king):
    """Allowed movements per car lane, from the painted arrows where OSM knows them, else by custom: left from the left lane, right from the right lane."""
    out = []
    k = len(row)
    for i, a in enumerate(row):
        t = {
            m
            for w in (a.tags or '').split(';')
            if w in TAGS
            for m in (TAGS[w][:1] if TAGS[w][0] in have else TAGS[w][-1:])
        } & have
        if not t:
            if 'S' in have:
                t = {'S'} | ({'L'} if i == 0 else set()) | ({'R'} if i == k - 1 else set())
            elif 'L' in have and 'R' in have:
                t = {'L', 'R'} if k == 1 else {'L'} if i < (k + 1) // 2 else {'R'}
            else:
                t = {'L', 'R'}
            t &= have
        out.append(t)
    for m in ('L', 'R'):  # arrows may leave a turn without any lane
        if m in have and not any(m in t for t in out) and row and not king and not any((a.tags or '') for a in row):
            out[0 if m == 'L' else -1].add(m)
    if king and 'R' in have:
        out[-1].add('R')
        out = [t - {'S', 'L'} if i == k - 1 or row[i].kind == 2 else t for i, t in enumerate(out)]
    return out


def spare(cars, allow, far, room):
    """More lanes than the far side takes: the outer ones only turn, as long as the side street has a lane for each of them."""
    for m, seq in (('L', 1), ('R', -1)):
        for i, (a, t) in enumerate(list(zip(cars, allow))[::seq]):
            if sum('S' in q for q in allow) <= far or i >= room[m] or a.tags or a.kind != 0:
                break
            t.discard('S')
            t.add(m)


_th = np.linspace(0.3, 2.7, 25)
NEED = np.array(
    [
        5
        / corner(
            np.zeros(2),
            np.array([1.0, 0]),
            5 * np.array([1 + math.cos(t), math.sin(t)]),
            np.array([math.cos(t), math.sin(t)]),
        )[1]
        for t in _th
    ]
)  # how far before the corner a turn by _th begins, per metre of radius


def connect(J, moves, curb):
    """All car and bicycle movements of one intersection. curb = Curbline of the ground plan."""
    joined = set()
    out = movements(J, moves, joined)
    widen(out, joined)
    for l in out:
        a, b = l.from_, l.to
        p0, p1 = a.p[-1], b.p[0]
        way = turn if l.turn != 'U' else curb.around if a.road.layer <= 0 and a.road.cls <= C_LOCAL else uturn
        q, R = way(p0[:2], a.h1, p1[:2], b.h0)
        S = cum(q)
        keep = [0]
        [keep.append(i) for i in range(1, len(q) - 1) if S[i] - S[keep[-1]] > 0.35 and S[-1] - S[i] > 0.35]
        q, S = q[[*keep, -1]], S[[*keep, -1]]
        l.p = np.c_[q, p0[2] + (p1[2] - p0[2]) * S / max(S[-1], 1e-6)]
        l.limit = cornering(R, a.limit, b.limit) if l.limit is None else l.limit
    return out


def widen(out, joined):
    """Lanes that end too near to a corner for a car to get round it are cut back, unless something holds that end: a stop line, rails, or a lane that simply runs on."""
    trim = {}

    def room(l, end, most=7.0):
        if l.kind not in (0, 3) or (id(l) in joined if end == 0 else any(t.from_ is None for t in l.nxt)):
            return 0.0
        s = min(most, l.L - max(1.5, 0.5 * l.L))
        e = end if l.dir > 0 else 1 - end
        return max(0.0, min(s, l.road.st[e] - l.road.m[e] - 0.4)) if end and l.road.st[e] is not None else max(0.0, s)

    for l in out:
        a, b = l.from_, l.to
        h, k = a.h1, b.h0
        th = abs(angle(h, k))
        d = b.p[0, :2] - a.p[-1, :2]
        if l.turn == 'U' or th > 2.7:
            continue
        if th < 0.35:  # a lane that begins beside the one it comes from: room to drift over
            m = unit(h + k)
            w = abs(cross(m, d))
            short = min(4.5 * w, 24.0) - d @ m
            if w > 0.8 and short > 0.3:
                x = min(short, room(b, 0, 16.0))
                y = min(short - x, room(a, 1, 10.0))
                for q, end, s in ((b, 0, x), (a, 1, y)):
                    if s > 0.05:
                        trim[id(q), end] = max(s, trim.get((id(q), end), (0.0,))[0]), q
            continue
        den = cross(h, k)
        d0, d1 = cross(d, k) / den, cross(h, d) / den
        t = min(
            float(np.interp(th, _th, NEED))
            * (2.4 if l.kind == 3 else 4.6 if max(a.road.cls, b.road.cls) <= C_LOCAL else 3.8),
            d0 + room(a, 1),
            d1 + room(b, 0),
        )
        for q, end, short in ((a, 1, t - d0), (b, 0, t - d1)):
            if short > 0.05:
                trim[id(q), end] = max(short, trim.get((id(q), end), (0.0,))[0]), q
    for (_, end), (s, l) in trim.items():
        L = l.L
        l.p = cut(l.p, 0.0 if end else s, L - s if end else L)
        if end:
            l.trim = s


def movements(J, moves, joined):
    """Who may go where: connectors without a path yet. joined = lanes that follow directly on another one, without a connector."""
    out = []
    I = [(l, arriving(l)) for l in J.legs]
    O = [(l, leaving(l)) for l in J.legs]

    def add(a, b, turn_, kind=0, limit=None):
        if any(t is b or t.to is b for t in a.nxt) or a.road is b.road and turn_ != 'U':
            return
        if (id(a), id(b)) in moves and kind == 0:
            return
        d = (b.p[0] - a.p[-1])[:2]
        if math.hypot(*d) < 0.04:
            a.nxt.append(b)
            joined.add(id(b))
            return
        if turn_ != 'U' and max(d @ a.h1, d @ b.h0) < -1.5:
            return  # both ends of a loop in one intersection
        l = Lane(kind=kind, turn=turn_, from_=a, to=b, j=J.id, limit=limit)
        l.nxt = [b]
        a.nxt.append(l)
        out.append(l)

    def stuck():
        """Who finds only one-way streets that come towards him turns round."""
        for l, row in I:
            for a in CARS(row):
                if not a.nxt and not any(o.edge for o in J.nodes):
                    [add(a, b, 'U', limit=6) for b in CARS(leaving(l))[:1]]
        return out

    fast = J.signal < 0 and sum(l.r.cls <= C_RAMP for l in J.legs) >= 2
    if len(J.legs) == 1:  # dead end: turn around (never at the map edge)
        a, b = CARS(I[0][1]), CARS(O[0][1])
        if a and b and not any(o.edge for o in J.nodes):
            [add(q, b[0], 'U', limit=6) for q in a]
        return out
    if not J.real or fast:  # same street under a new name, merges and exits: lanes keep their order from left to right
        side = lambda q, first: float((q.p[0 if first else -1, :2]) @ r)
        done = set()
        for l, row in I:
            if not row or id(l) in done:
                continue
            ex = [(m, w) for m, w in O if w and m is not l and abs(angle(-l.d, m.d)) < 1.1]
            if not ex:
                ex = [(m, w) for m, w in O if w and m is not l]
            if not ex:
                continue
            same = [
                (m, w)
                for m, w in I
                if w and id(m) not in done and abs(angle(l.d, m.d)) < 0.8 and any(m2 is not m for m2, _ in ex)
            ]
            done |= {id(m) for m, _ in same}
            r = rot(unit(sum(-m.d for m, _ in same)))
            for pick, kind in ((CARS, 0), (BIKES, 3)):
                A = sorted((q for _, w in same for q in pick(w)), key=lambda q: side(q, False))
                B = sorted(
                    (q for _, w in ex for q in pick(w)),
                    key=lambda q: float((q.p[0, :2] + q.h0 * 40) @ r) if fast else side(q, True),
                )
                if kind == 3 and A and not B:
                    B = CARS([q for _, w in ex for q in w])[-1:]
                if kind == 3 and B and not A:
                    A = CARS([q for _, w in same for q in w])[-1:]
                if A and B:
                    [
                        add(a, b, 'S' if abs(angle(a.h1, b.h0)) < 0.6 else 'R' if angle(a.h1, b.h0) > 0 else 'L', kind)
                        for a, b in straight(A, B)
                    ]
        return stuck()
    ahead = lambda l, m: abs(angle(-l.d, m.d)) < 0.5
    side = lambda l, m: abs(float((m.o - l.o) @ rot(l.d)))
    for l, row in I:
        if not row:
            continue
        king = (
            l.r.name.startswith('King Street')
            and -1900 < J.c[0] < 640
            and J.signal >= 0
            and any(m.r.name in KING_STOPS for m in J.legs)
        )
        ex = {'S': [], 'L': [], 'R': [], 'U': []}
        phi = {id(m): angle(-l.d, m.d) for m, w in O if w and m is not l}
        best = min(phi.values(), key=abs, default=9)
        for m, w in O:
            if not w or m is l:
                continue
            a = phi[id(m)]
            twin = m.r.name == l.r.name and m.r.pair >= 0
            ex[
                'U'
                if abs(a) > 2.6 and twin
                else 'S'
                if abs(a) < 0.5 or a == best and abs(a) < 0.75
                else 'R'
                if a > 0
                else 'L'
            ].append((m, w))
        if len(ex['S']) > 1:  # parallel carriageways: everybody stays on his own
            ex['S'].sort(key=lambda q: side(l, q[0]))
            ex['S'] = [
                q
                for i, q in enumerate(ex['S'])
                if not i or not any(w and k is not l and ahead(k, q[0]) and side(k, q[0]) < side(l, q[0]) for k, w in I)
            ]
        if ex['S'] or ex['L'] and ex['R']:
            ex = {
                k: [q for q in v if k == 'U' or abs(phi[id(q[0])]) < 2.3] for k, v in ex.items()
            }  # nobody doubles back into a slip road
        cars = CARS(row)
        have = {k for k in 'SLR' if any(CARS(w) for _, w in ex[k])}
        allow = moves_of(cars, have, l.r.oneway, king)
        B = [b for _, w in sorted(ex['S'], key=lambda q: phi[id(q[0])]) for b in CARS(w)]
        if B and not king:
            spare(cars, allow, len(B), {k: max((len(CARS(w)) for _, w in ex[k]), default=0) for k in 'LR'})
        S = [a for a, t in zip(cars, allow) if 'S' in t]
        if king and any(
            (id(a), id(b)) in moves for a in cars for b in B
        ):  # through movements on King belong to the streetcar
            for a in cars:
                for b in B:
                    if (id(a), id(b)) in moves:
                        moves[id(a), id(b)].kind = 1
        elif S and B:
            for a, b in straight(S, B):
                add(a, b, 'S')
        for k, seq in (('L', 1), ('R', -1)):
            T = [a for a, t in zip(cars, allow) if k in t][::seq]
            for m, w in ex[k]:
                b = CARS(w)[::seq]
                for i, a in enumerate(T):
                    if b:
                        add(a, b[min(i, len(b) - 1)], k)
        if ex['U'] and cars and J.signal >= 0 and not king:
            b = CARS(ex['U'][0][1])
            b and math.hypot(*(b[0].p[0, :2] - cars[0].p[-1, :2])) > 7 and add(cars[0], b[0], 'U', limit=14)
        # bicycles: own lane to own lane, else into or out of the curb lane
        bk = BIKES(row)
        any_exit = False
        for k in ('S', 'R', 'L'):
            for m, w in ex[k]:
                b = BIKES(w)[-1:] or (CARS(w)[-1:] if bk else [])
                a = bk[-1:] or (cars[-1:] if BIKES(w) else [])
                if a and b and not (k == 'L' and any_exit):
                    add(a[0], b[0], k, 3)
                    any_exit = True
        for a in bk[:-1]:
            t = [b for k in 'SRL' for m, w in ex[k] for b in BIKES(w)[:1] or CARS(w)[-1:]]
            if t:
                add(a, min(t, key=lambda b: abs(angle(a.h1, unit(b.p[0, :2] - a.p[-1, :2])))), 'S', 3)
    fed = {id(c_.to) for c_ in out} | {id(t) for l, w in I for a in w for t in a.nxt} | {k[1] for k in moves}
    for m, w in O:  # exit lanes nobody turns into yet: the neighbour's turn fans out
        cars = CARS(w)
        for i, b in enumerate(cars):
            if id(b) in fed:
                continue
            near = sorted((abs(cars.index(c_.to) - i), k) for k, c_ in enumerate(out) if c_.kind == 0 and c_.to in cars)
            if near:
                c_ = out[near[0][1]]
                add(c_.from_, b, c_.turn)
                fed.add(id(b))
    return stuck()


# ------------------------------------------------------------------------------------------------ curbs
class Curbline:
    """Signed distance to the nearest curb, positive on the pavement, and the direction that leads away from it into the road."""

    def __init__(s, S):
        s.area = Area(S)
        s.tree = shapely.STRtree(
            [
                shapely.LineString(q[a : a + 25])
                for g in shapely.get_parts(S)
                for r in (g.exterior, *g.interiors)
                if len(q := shapely.get_coordinates(r))
                for a in range(0, len(q) - 1, 24)
            ]
        )

    def __call__(s, p, reach=30.0):
        g = shapely.points(p)
        (i, j), d = s.tree.query_nearest(g, max_distance=reach, return_distance=True, all_matches=False)
        dist, away = np.full(len(p), reach), np.zeros((len(p), 2))
        sign = np.where(s.area.has(*p[i].T), 1, -1)
        f = s.tree.geometries[j]
        v = p[i] - shapely.get_coordinates(shapely.line_interpolate_point(f, shapely.line_locate_point(f, g[i])))
        dist[i] = d * sign
        away[i] = v / np.maximum(d, 1e-6)[:, None] * sign[:, None]
        return dist, away

    def around(s, p0, h0, p1, h1):
        """The widest U-turn between two poses that stays on the pavement, if need be a few metres further on: at the end of the street, round the nose of a median."""
        best = (-99.0,)
        for ahead in (0.0, 3.0, 6.0, 9.0):
            for least in (3.6, 2.9, 2.3):
                q, R = uturn(p0 + h0 * ahead, h0, p1 - h1 * ahead, h1, least)
                q = np.r_[p0[None], q, p1[None]] if ahead else q
                room = min(0.75, float(s(resample(q, 0.8))[0].min()))
                if room > best[0] + 0.1:
                    best = room, q, R
                if room >= 0.75 or R > least:
                    break
            if best[0] >= 0.75:
                break
        return best[1:]


def off_curbs(lanes, curb, room=0.95, steps=30):
    """Turns drawn from lane to lane cut some corners over the curb: there the path is pushed back onto the pavement. Only the shift is smoothed, so that it still leaves and meets its lanes in their direction. -> number of paths changed, still too close, dropped"""
    street = lambda l: l.road is not None and l.road.cls <= C_LOCAL and l.road.layer <= 0
    C = [
        l
        for l in lanes
        if l.kind in (0, 3) and l.from_ is not None and l.turn != 'U' and street(l.from_) and street(l.to) and l.L > 3
    ]
    P = [resample(l.p, 0.8) for l in C]
    own = np.repeat(np.arange(len(P)), [len(p) for p in P])
    d, _ = curb(np.concatenate(P)[:, :2])
    want = np.array([room if l.kind == 0 else 0.6 for l in C])
    first = np.r_[0, np.cumsum([len(p) for p in P])]
    ends = np.minimum(d[first[:-1]], d[first[1:] - 1])
    low = np.full(len(P), 99.0)
    np.minimum.at(low, own, d)
    k = np.flatnonzero((low < want - 0.1) & (ends > 0.4))
    P = [P[i] for i in k]
    C = [C[i] for i in k]
    if not C:
        return 0, 0, 0
    n = np.array([len(p) for p in P])
    first = np.r_[0, np.cumsum(n)]
    own = np.repeat(np.arange(len(P)), n)
    Q = np.concatenate(P)[:, :2]
    S = np.concatenate([cum(p) for p in P])
    L = S[first[1:] - 1][own]
    soft = ease(np.minimum(S, L - S) / np.minimum(2.5, L / 3))
    U = np.zeros_like(Q)
    inner = (S > 1e-6) & (S < L - 1e-6) & ((L < 5) | (S > 0.9) & (S < L - 0.9))
    m = np.flatnonzero(inner)
    soft = soft * inner
    need = want[k][own]  # the first and the last step keep the heading of the lanes
    for i in range(steps):
        d, away = curb(Q + U)
        U += (away * np.clip(need - d, 0, 0.5)[:, None]) * soft[:, None]
        for _ in range(3 if i < steps - 4 else 2):
            U[m] += 0.5 * ((U[m - 1] + U[m + 1]) / 2 - U[m])
    for l, p, a, b in zip(C, P, first, first[1:]):  # as far as the path stays one that can be driven
        r = min(2.6, 0.8 * radius(Q[a:b]))
        Q[a:b] = next(q for f in (1.0, 0.8, 0.6, 0.4, 0.2, 0.0) if radius(q := Q[a:b] + f * U[a:b]) > r or not f)
        l.p = np.c_[Q[a:b], p[:, 2]]
        l.limit = min(l.limit, cornering(radius(l.p), l.limit)) if l.kind == 0 else l.limit
    d, _ = curb(Q)
    low = np.full(len(P), 99.0)
    np.minimum.at(low, own, d)
    fed = collections.Counter(id(t) for l in lanes for t in l.nxt)
    gone = set()
    for i in np.flatnonzero(
        low < -0.5
    ):  # no such turn in the large irregular intersections, as long as both lanes have another way out and in
        l = C[i]
        if len(l.from_.nxt) > 1 and fed[id(l.to)] > 1:
            l.from_.nxt.remove(l)
            fed[id(l.to)] -= 1
            gone.add(id(l))
    lanes[:] = [l for l in lanes if id(l) not in gone]
    return len(C), int((low < 0.5).sum()), len(gone)
