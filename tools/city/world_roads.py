"""First half of the lane graph: the road graph inside the play area, the shape of every intersection, and the lanes between intersections.
Used by graph.py. Everything is in driving terms: a leg looks away from its intersection, a lane runs with the traffic, offsets grow to the right."""

from scipy import ndimage
from world_common import *

STOP_BACK = 1.5  # a lane ends this far beyond its stop line, right where the crosswalk begins
CLOSED = [
    ('Queen Street', box(-20, 30, 276, 75))
]  # streets no car may enter: the subway works between Bay and Victoria


class Node:
    """A point where roads meet. j = intersection it belongs to (divided streets have several nodes in one)."""

    __slots__ = ('id', 'p', 'j', 'signal', 'ctrl', 'edge', 'net')

    def __init__(s, id, p, net=-1):
        s.id, s.p, s.j, s.signal, s.ctrl, s.edge, s.net = id, np.asarray(p, float), -1, -1, 0, False, net


class Road:
    """Stretch of a net edge between two graph nodes: one row of the road graph. p = xyz stations a -> b, S = arc length.
    m = distance of the lane ends from each end node, st = of the stop lines, T = of the crossing curb line, cw = crosswalk over each end {p0, p1 on the curbs, w, kind}."""

    __slots__ = (
        'id',
        'src',
        'a',
        'b',
        's0',
        's1',
        'p',
        'S',
        'L',
        'cls',
        'name',
        'oneway',
        'layer',
        'W',
        'limit',
        'pair',
        'stop',
        'closed',
        'ai',
        'm',
        'st',
        'cw',
        'T',
        'internal',
        'span',
    )

    def __init__(s, **k):
        for a in s.__slots__:
            setattr(s, a, k.get(a))
        s.set(s.p)
        s.m = [0.0, 0.0]
        s.st = [None, None]
        s.cw = [None, None]
        s.T = [0.0, 0.0]
        s.internal = False

    def set(s, p):
        s.p = p
        s.S = cum(p[:, [0, 2]])
        s.L = float(s.S[-1])

    def pt(s, u):
        return at(s.p[:, [0, 2]], [u], s.S)[0]

    def out(s, end, u):
        return u if end == 0 else s.L - u  # distance from an end node -> arc length

    def dirn(s, end, u=9.0):
        """Outward direction about u from an end, over a baseline that ignores kinks at the node."""
        a, b = min(max(u - 6.0, 0), s.L * 0.3), min(u + 6.0, s.L * 0.7)
        return unit(s.pt(s.out(end, b)) - s.pt(s.out(end, a)))


# ------------------------------------------------------------------------------------------------ road graph
def keep(e):
    """Which net edges become part of the road graph: everything a car may use except parking aisles and private stubs."""
    if e.cls in (C_PATH, C_AISLE) or e.tags.get('access') == 'no':
        return False
    return e.cls != C_SERVICE or e.length > (14 if e.name else 26)


def build_roads(n, region):
    nodes, roads = [], []
    of = {}
    shapely.prepare(region)
    rim = region.boundary

    def node(k):
        if k not in of:
            of[k] = Node(len(nodes), n.node_pos[k], int(k))
            nodes.append(of[k])
        return of[k]

    E = [e for e in n.edges if keep(e) and shapely.intersects(region, shapely.LineString(e.xz))]
    street = [e for e in E if e.cls <= C_LOCAL]
    tree = shapely.STRtree([shapely.LineString(e.xz) for e in street])
    cuts = collections.defaultdict(list)
    minor = {}
    for e in E:  # drives and laneways that end on a street cut it there
        if e.cls <= C_LOCAL:
            continue
        for v, p in ((e.a, e.p[0]), (e.b, e.p[-1])):
            if n.node_deg[v] or v in minor:
                continue
            minor[v] = None
            J, D = tree.query_nearest(shapely.Point(p[0], p[2]), max_distance=2.0, return_distance=True)
            for j in J:
                q = street[j]
                s = shapely.LineString(q.xz).project(shapely.Point(p[0], p[2]))
                y = np.interp(s, cum(q.xz), q.y)
                if abs(y - p[1]) < 2.5 or q.layer == e.layer == 0:
                    minor[v] = q.id
                    cuts[q.id].append((s, 'n', v))
                    break
    for i, r in enumerate(n.signals):  # signals between intersections
        if r['kind'] == 'signal' and r['cluster'] < 0 and r['edge'] >= 0 and n.edges[r['edge']].cls <= C_LOCAL:
            cuts[r['edge']].append((r['s'], 's', i))
    alias = {}
    for e in E:
        S = cum(e.xz)
        C = [(0.0, 'n', e.a), (S[-1], 'n', e.b)]
        line = shapely.LineString(e.xz)
        X = shapely.intersection(line, rim)
        for g in getattr(X, 'geoms', [X]):
            if not g.is_empty:
                C.append((float(line.project(g.representative_point())), 'x', None))
        for s, k, v in sorted(cuts.get(e.id, ()), key=lambda t: t[:2]):
            near = [t for t in C if abs(t[0] - s) < (4.5 if k == 'n' else 9.0)]
            if not near:
                C.append((s, k, v))
                continue
            t = min(near, key=lambda t: abs(t[0] - s))  # two drives face to face, or a drive at a corner: one junction
            if k == 'n' and t[1] == 'n':
                alias[v] = t[2]
            elif k == 's' and t[1] == 'n' and n.node_signal[t[2]] < 0:
                n.node_signal[t[2]] = v
        C.sort(key=lambda t: t[0])
        P = []
        for s, k, v in C:
            xyz = at(np.c_[e.p, S], [s], S)[0][:3]
            if k == 'n':
                o = node(alias.get(v, v))
                if v not in alias and minor.get(v) == e.id:
                    o.p = xyz
            else:
                o = Node(len(nodes), xyz)
                nodes.append(o)
                o.edge = k == 'x'
                o.signal = v if k == 's' else -1
            P.append((s, o))
        for (s0, a), (s1, b) in zip(P, P[1:]):
            if (
                s1 - s0 < 0.5
                or not shapely.contains_xy(region, *at(e.xz, [(s0 + s1) / 2], S)[0])
                or a is b
                and s1 - s0 < 30
            ):
                continue
            roads.append(
                Road(
                    id=len(roads),
                    src=e.id,
                    a=a,
                    b=b,
                    s0=s0,
                    s1=s1,
                    p=cut(e.p[:, [0, 2, 1]], s0, s1, S)[:, [0, 2, 1]],
                    cls=e.cls,
                    name=e.name,
                    oneway=e.oneway,
                    layer=e.layer,
                    W=e.width,
                    limit=int(n.edge_limit[e.id]),
                    pair=e.pair,
                    closed=e.cls == C_PED
                    or any(
                        e.name.startswith(q) and z.contains(shapely.Point(at(e.xz, [(s0 + s1) / 2], S)[0]))
                        for q, z in CLOSED
                    ),
                    ai=False,
                    stop=[int(e.stop[0]) if s0 == 0 else 0, int(e.stop[1]) if s1 == S[-1] else 0],
                )
            )
    for r in roads:  # nodes that moved onto a street pull the ends of their drives along
        p = r.p.copy()
        for k, o in ((0, r.a), (-1, r.b)):
            d = o.p - r.p[k]
            if np.abs(d).max() > 1e-4:
                p = p + d * np.clip(1 - (r.S if k == 0 else r.L - r.S) / max(min(12.0, r.L * 0.8), 1e-6), 0, 1)[:, None]
        p[0], p[-1] = r.a.p, r.b.p
        r.set(p)
    nodes, roads = largest(nodes, [r for r in roads if r.L > 0.4])
    mark_ai(n, roads)
    return nodes, roads


def largest(nodes, roads):
    """The connected network; islands of service road that no car can reach are dropped."""
    up = list(range(len(nodes)))

    def find(i):
        while up[i] != i:
            up[i] = up[up[i]]
            i = up[i]
        return i

    for i, o in enumerate(nodes):
        o.id = i
    for r in roads:
        up[find(r.a.id)] = find(r.b.id)
    size = collections.Counter()
    for r in roads:
        size[find(r.a.id)] += r.L
    top = size.most_common(1)[0][0]
    roads = [r for r in roads if find(r.a.id) == top]
    used = {id(o) for r in roads for o in (r.a, r.b)}
    nodes = [o for o in nodes if id(o) in used]
    for i, o in enumerate(nodes):
        o.id = i
    for i, r in enumerate(roads):
        r.id = i
    return nodes, roads


def mark_ai(n, roads):
    """r.ai: roads that get lanes. All streets, plus laneways and drives that lead somewhere: a dead end would strand a car."""
    for r in roads:
        r.ai = not r.closed and (
            r.cls <= C_LOCAL or n.edges[r.src].tags.get('access', 'yes') in ('yes', 'permissive', 'destination')
        )
    no_dead_ends(roads)


def no_dead_ends(roads):
    while True:
        deg = collections.Counter(o.id for r in roads if r.ai for o in (r.a, r.b))
        dead = [
            r
            for r in roads
            if r.ai and r.cls > C_LOCAL and (deg[r.a.id] < 2 or deg[r.b.id] < 2) and not (r.a.edge or r.b.edge)
        ]
        if not dead:
            return
        for r in dead:
            r.ai = False


# ------------------------------------------------------------------------------------------------ intersections
class Leg:
    """One road end at an intersection. d = direction away from it, ang orders the legs clockwise, tl/tr = distance along the leg to its left/right corner."""

    __slots__ = ('r', 'end', 'd', 'o', 'u', 'hw', 'ang', 'tl', 'tr', 'kl', 'kr')

    def __init__(s, r, end, centre):
        s.r, s.end = r, end
        s.u = u = min(10.0, r.L * 0.5)
        s.d = r.dirn(end)
        s.o = r.pt(r.out(end, u))
        s.hw = r.W / 2
        q = r.pt(r.out(end, min(22.0, r.L * 0.7))) - centre
        s.ang = math.atan2(q[1], q[0])
        s.tl = s.tr = s.kl = s.kr = None

    @property
    def incoming(s):
        return not s.r.oneway or s.end == 1

    @property
    def outgoing(s):
        return not s.r.oneway or s.end == 0


class Junction:
    """One physical intersection: its nodes, its legs in clockwise order, and what controls it. real = traffic streams cross here."""

    def __init__(s, id, nodes):
        s.id, s.nodes, s.legs, s.real, s.allway = id, nodes, [], False, False
        s.signal = max((o.signal for o in nodes), default=-1)
        s.c = np.mean([o.p for o in nodes], 0)

    @property
    def xz(s):
        return s.c[[0, 2]]


def corners(J):
    """Where the curb lines of neighbouring legs meet."""
    L = J.legs = sorted(J.legs, key=lambda l: l.ang)
    n = len(L)
    for i in range(n if n > 1 else 0):
        a, b = L[i], L[(i + 1) % n]
        g = angle(a.d, b.d) % (2 * math.pi)  # clockwise from a to b
        if math.radians(11) < g < math.radians(168):
            p, q = a.o + rot(a.d) * a.hw, b.o - rot(b.d) * b.hw
            den = cross(a.d, b.d)
            t = cross(q - p, b.d) / den
            a.kr = b.kl = p + a.d * t
            slip = n > 2 and g < GORE and by_size(a) != by_size(b)
            if not slip or by_size(a) < by_size(b):
                a.tr = t + a.u  # the main street does not end where a slip road parts from it
            if not slip or by_size(b) < by_size(a):
                b.tl = cross(q - p, a.d) / den + b.u


GORE = math.radians(38)


def by_size(l):
    return l.r.W, -l.r.cls


def split(J):
    """A two-way road that divides into its two carriageways: traffic simply runs on."""
    two, one = [l for l in J.legs if not l.r.oneway], [l for l in J.legs if l.r.oneway]
    return (
        J.signal < 0
        and len(two) == 1
        and len(one) == 2
        and one[0].end != one[1].end
        and all(abs(angle(-two[0].d, l.d)) < 0.5 and l.r.cls <= C_LOCAL for l in one)
    )


def gore(J):
    """Ramps and slip roads leave the street they branch from at a small angle: their own lane starts where the two pavements have parted. -> {leg index: distance}"""
    out = {}
    n = len(J.legs)
    for i in range(n if n > 2 else 0):
        a, b = J.legs[i], J.legs[(i + 1) % n]
        if not angle(a.d, b.d) % (2 * math.pi) < GORE:
            continue
        l, o = (a, b) if by_size(a) < by_size(b) else (b, a)
        u = np.arange(0, min(l.r.L * 0.6, 130.0), 2.0)
        d = shapely.distance(
            shapely.LineString(o.r.p[:, [0, 2]]),
            shapely.points(at(l.r.p[:, [0, 2]], u if l.end == 0 else l.r.L - u, l.r.S)),
        )
        k = np.flatnonzero(d > a.hw + b.hw - 0.8)
        i = J.legs.index(l)
        out[i] = max(out.get(i, 0), float(u[k[0]]) if len(k) else float(u[-1]))
    return out


def crosswalk(l, t, w):
    p, d = l.r.pt(l.r.out(l.end, t)), l.r.dirn(l.end, t)
    return {'p0': p - rot(d) * l.hw, 'p1': p + rot(d) * l.hw, 'w': w, 'kind': 'none', 'u': l.r.s0 + l.r.out(l.end, t)}


def shape(J, plan):
    """How far from its node every leg's lanes end, where its stop line and its crosswalk lie: on the paint of the ground plan where there is some."""
    corners(J)
    G = gore(J)
    J.real = J.signal >= 0 or len(J.legs) > 2 and not split(J)
    streets = [l for l in J.legs if l.r.cls <= C_LOCAL]
    J.allway = J.signal < 0 and len(streets) > 2 and all(l.r.stop[l.end] == 1 for l in streets if l.incoming)
    for l in J.legs:
        r, e = l.r, l.end
        t = [v for v in (l.tl, l.tr) if v is not None and v < 45]
        T = r.T[e] = max(t, default=0.0)
        r.st[e] = r.cw[e] = None
        if not J.real:
            r.m[e] = (
                min(4.0, r.L * 0.3) if len(J.legs) > 1 else 0.0 if any(o.edge for o in J.nodes) else min(8.5, r.L * 0.3)
            )  # a dead end: room to turn round on the pavement
        elif r.cls <= C_RAMP and J.signal < 0:
            r.m[e] = min(max(T, 6.0) + 2, r.L * 0.4)
        elif r.cls > C_LOCAL and streets:
            r.m[e] = T + 2.5
            r.st[e] = T + 4.0  # out of a lane or drive: stop before the sidewalk
        elif J.signal >= 0 or r.stop[e] == 1 or J.allway:
            w = 3.6 if J.signal >= 0 and r.cls <= C_TERTIARY else 3.0
            midblock = len(J.legs) == 2
            T = 0.0 if midblock else T + 1.1 + w / 2
            r.st[e] = T + w / 2 + 1.2
            if not midblock or l is J.legs[0]:
                r.cw[e] = crosswalk(l, T, w)
            r.m[e] = r.st[e] - STOP_BACK
        else:
            only = all(q.r.cls > C_LOCAL for q in J.legs if q is not l and abs(cross(q.d, l.d)) > 0.4)
            r.m[e] = T + (3.2 if only else 5.0)
            r.st[e] = r.m[e] + STOP_BACK if r.stop[e] == 2 else None
        end = r.s0 if e == 0 else r.s1
        x = J.real and r.cls <= C_LOCAL and plan.crossing(r.src, end + (T + 3 if e == 0 else -T - 3), 9 + T * 0.5)
        b = plan.bar(r.src, e) if J.real and abs(end - (0 if e == 0 else plan.length.get(r.src, -9))) < 0.1 else None
        if x:
            r.cw[e] = x
        if b is not None and r.L > b > T - 2:
            r.st[e] = b
            r.m[e] = b - STOP_BACK
        elif x and x['kind'] != 'none' and (J.signal >= 0 or r.stop[e] == 1):
            t = abs(x['u'] - end) + x['w'] / 2 + 1.25
            r.st[e] = t
            r.m[e] = t - STOP_BACK
        g = G.get(J.legs.index(l), 0)
        if g > r.m[e] and g < 130:
            r.m[e] = g
            r.st[e] = None if r.st[e] is None else g + STOP_BACK
            r.cw[e] = None
        if not l.incoming:
            r.st[e] = None


def minor(J):
    return J.signal < 0 and sum(l.r.cls <= C_LOCAL for l in J.legs) <= 2  # only drives and laneways join here


def lateral(l, n, h):
    """Sideways positions of the travel lanes of leg l at its node that run in direction h."""
    e = n.edges[l.r.src]
    s = l.r.s0 if l.end == 0 else l.r.s1
    q = min(e.sections, key=lambda q: max(q['s0'] - s, s - q['s1'], 0))
    d = l.d if l.end == 0 else -l.d
    k = 1 if d @ h > 0 else -1
    return sorted((q[3] + q[4]) / 2 * k for q in q['strips'] if q[0] in 'DT' and q[1] == k)


def taper(J, n):
    """Where a street that runs on without a stop changes its layout at a node, its lanes shift over a length that suits the shift."""
    if J.signal >= 0:
        return
    legs = [l for l in J.legs if l.r.st[l.end] is None and l.r.cls <= C_LOCAL]
    for a in legs:
        for b in legs:
            if a is b or abs(angle(-a.d, b.d)) > (0.6 if J.real else 1.1):
                continue
            p, q = lateral(a, n, -a.d), lateral(b, n, -a.d)
            if not (p and q):
                continue
            M = match([(x, 0) for x in p], [(x, 0) for x in q])
            w = max([abs(p[i] - q[j]) for j, i in M.items()] + [3.0] * (len(p) != len(q)))
            for l in (a, b):
                l.r.m[l.end] = max(l.r.m[l.end], min(16.0, 5.0 * w, l.r.L * 0.38, l.r.L - l.r.m[1 - l.end] - 3))


class Twins:
    """Opposite carriageways of divided streets. OSM lets them meet in one point where the street becomes undivided, so their lanes would run into each other there."""

    def __init__(s, n):
        E = [e for e in n.edges if e.oneway and C_RAMP < e.cls <= C_LOCAL]
        q = [resample(e.xz, 2.0) for e in E]
        s.p, s.t = np.concatenate(q), np.concatenate([tangents(x) for x in q])
        s.name = np.repeat([hash(e.name) for e in E], [len(x) for x in q])
        s.tree = cKDTree(s.p)

    def push(s, name, p, t, left):
        """How far lanes along stations p, heading t, whose left edge lies at offset `left`, must move right to stay on their side of the middle."""
        d, j = s.tree.query(p, k=24, distance_upper_bound=14.0)
        ok = np.isfinite(d)
        j = np.where(ok, j, 0)
        r = s.p[j] - p[:, None]
        nr = np.c_[-t[:, 1], t[:, 0]]
        lat, along = (r * nr[:, None]).sum(2), (r * t[:, None]).sum(2)
        ok &= ((s.t[j] * t[:, None]).sum(2) < -0.8) & (s.name[j] == hash(name)) & (np.abs(along) < 1.6) & (lat < 1.0)
        lat = np.where(ok, lat, -99.0).max(1)
        return np.maximum(lat / 2 + 0.15 - left, 0.0)


def build_junctions(nodes, roads, n, plan):
    """Group nodes into intersections and size them; roads too short to hold a car between two intersections melt into one."""
    up = {}

    def find(i):
        while up.setdefault(i, i) != i:
            i = up[i]
        return i

    first = {}
    for o in nodes:
        if o.net < 0:
            continue
        if n.node_cluster[o.net] >= 0:
            up[find(o.id)] = find(first.setdefault(int(n.node_cluster[o.net]), o.id))
        k = int(n.node_signal[o.net])
        if k >= 0 and n.signals[k]['kind'] == 'signal':
            o.signal = k
    for last in (0, 0, 0, 0, 0, 1):
        A = [r for r in roads if r.ai]
        G = collections.defaultdict(list)
        [G[find(o.id)].append(o) for o in nodes]
        J = [Junction(i, v) for i, v in enumerate(G.values())]
        merged = False
        for q in J:
            for o in q.nodes:
                o.j = q.id
        for r in roads:
            r.internal = r.a.j == r.b.j and r.L < 60
        for r in A:
            if not r.internal:
                for e, o in ((0, r.a), (1, r.b)):
                    J[o.j].legs.append(Leg(r, e, J[o.j].xz))
        for q in J:
            shape(q, plan)
        # a street that leaves the map right behind an intersection is closed there: no room for a lane in front of the
        # barrier
        for r in A:
            if (
                (r.a.edge or r.b.edge)
                and not r.internal
                and r.ai
                and not last
                and r.L - sum(r.m) < 18
                and sum(l.r is not r for l in J[(r.b if r.a.edge else r.a).j].legs) > 1
            ):
                r.ai = False
                merged = True
        for r in A:
            if r.internal or not r.ai or r.L - sum(r.m) >= 5 or r.a.j == r.b.j:
                continue
            two = J[r.a.j], J[r.b.j]
            small = [minor(q) for q in two]
            if (
                r.L < 9
                and not last
                and not (two[0].real and two[1].real)
                and not any(o.edge for q in two for o in q.nodes)
            ):
                up[find(r.a.id)] = find(r.b.id)
                merged = True
                continue  # a bend or a new name right behind a corner belongs to it
            if two[0].real and two[1].real and not last:
                if (
                    r.cls <= C_LOCAL and small[0] != small[1]
                ):  # a drive just behind a corner must not push the stop line away from it
                    e = small.index(True)
                    if r.L - r.m[1 - e] >= 4.7:
                        r.m[e] = min(r.m[e], r.L - r.m[1 - e] - 1.2)
                    else:
                        merged = True
                        [setattr(l.r, 'ai', False) for l in two[e].legs if l.r.cls > C_LOCAL]
                    continue
                if r.L < (9 if any(small) else 26) or r.cls > C_LOCAL and r.L < 17 and r.L - sum(r.m) < 2.5:
                    up[find(r.a.id)] = find(r.b.id)
                    merged = True
                    continue
            k = min(1.0, max(r.L - (4.0 if r.cls <= C_LOCAL else 1.2), r.L * 0.4) / max(sum(r.m), 0.1))
            r.m = [v * k for v in r.m]
            r.st = [None if s is None else min(s, m + STOP_BACK) for s, m in zip(r.st, r.m)]
        if not merged:
            break
        no_dead_ends(roads)
    for q in J:
        if len(q.legs) > 1:
            taper(q, n)
        c_ = (
            1
            if q.signal >= 0
            else 0
            if not q.real and len(q.legs) != 1
            else 4
            if len(q.legs) == 1
            else 2
            if q.allway
            else 3
            if any(l.r.st[l.end] is not None for l in q.legs)
            else 0
        )
        for o in q.nodes:
            o.signal, o.ctrl = q.signal, 4 if o.edge else c_
    return J


# ------------------------------------------------------------------------------------------------ lanes between
# intersections
class Lane:
    """One drivable polyline p [n, 3] = x z y. kind 0 car, 1 streetcar, 2 both, 3 bike, 4 parking; turn S L R U; nxt = successor lanes."""

    __slots__ = (
        'id',
        'road',
        'dir',
        'kind',
        'p',
        'limit',
        'left',
        'right',
        'stop',
        'signal',
        'group',
        'turn',
        'nxt',
        'tags',
        'off',
        'w',
        'j',
        'from_',
        'to',
        'track',
        'trim',
    )

    def __init__(s, **k):
        for a in s.__slots__:
            setattr(s, a, k.get(a))
        s.nxt = []
        s.stop = -1.0
        s.trim = 0.0
        s.signal = s.group = -1
        s.turn = s.turn or 'S'
        s.dir = s.dir or 0  # trim: metres cut off its end after it was laid

    @property
    def L(s):
        return float(seg_len(s.p).sum())

    @property
    def h0(s):
        return unit(s.p[1, :2] - s.p[0, :2])

    @property
    def h1(s):
        return unit(s.p[-1, :2] - s.p[-2, :2])


class Span:
    """A road from one real intersection to the next, through all the drives in between: lanes are laid along it in one piece and cut at the nodes afterwards."""

    ROUND = {}

    def __init__(s, n, parts):
        e = n.edges[parts[0].src]
        s.r, s.parts, s.e = parts[0], parts, e
        s.m = parts[0].m[0], parts[-1].m[1]
        s.u = np.r_[0, np.cumsum([r.L for r in parts])]
        s.L = float(s.u[-1])
        s.src = e.cls <= C_LOCAL
        s.rows = [[], []]
        s.cuts = []

    @property
    def line(s):
        """Centreline on an even grid with the corners of the mapped polyline rounded off: table of x z y and heading, stations. Streets keep one line for their whole length, so neighbouring spans agree."""
        k = ('street', s.e.id) if s.src else ('drive', s.r.id)
        if k not in s.ROUND:
            p = (
                s.e.p[:, [0, 2, 1]]
                if s.src
                else np.concatenate([s.parts[0].p] + [r.p[1:] for r in s.parts[1:]])[:, [0, 2, 1]]
            )
            q = smooth(p, 2.2)
            S = cum(p)
            u = np.linspace(0, S[-1], len(q))
            s.ROUND[k] = np.c_[q, np.interp(u, S, p[:, 2]), tangents(q)], u
        return s.ROUND[k]

    def pose(s, u):
        t, g = s.line
        return at(t, u + s.r.s0 * s.src, g)  # x z y and heading at arc lengths u

    def step(s, v0, v1):
        """How far apart the points of a lane may lie, closer together in curves."""
        t, g = s.line
        k = (g >= v0 + s.r.s0 * s.src - 1) & (g <= v1 + s.r.s0 * s.src + 1)
        h = np.unwrap(np.arctan2(t[k, 4], t[k, 3]))
        return float(np.clip(0.12 * g[1] / max(np.abs(np.diff(h)).max(initial=0.0), 1e-6), 0.6, 2.0))

    def road(s, u):
        return s.parts[min(int(np.searchsorted(s.u, u, 'right')) - 1, len(s.parts) - 1)]


def build_spans(n, roads, J):
    G = collections.defaultdict(list)
    [G[r.src].append(r) for r in roads if r.ai and not r.internal]
    out = []
    for v in G.values():
        v.sort(key=lambda r: r.s0)
        run = [v[0]]
        for a, b in zip(v, v[1:]):
            if a.b is b.a and not J[a.b.j].real:
                a.m[1] = b.m[0] = 0.0
                run.append(b)
            else:
                out.append(Span(n, run))
                run = [b]
        out.append(Span(n, run))
    for s in out:
        for r in s.parts:
            r.span = s
    return out


def match(a, b, w=1.9):
    """Order-preserving pairing of two lane rows [(offset, class)] by lateral position -> {index in b: index in a}. Leaving a lane unpaired costs w."""
    n, m = len(a), len(b)
    D = {(0, 0): (0.0, None)}
    for i in range(n + 1):
        for j in range(m + 1):
            o = [(D[i - 1, j][0] + w, (i - 1, j))] if i else []
            if j:
                o.append((D[i, j - 1][0] + w, (i, j - 1)))
            if i and j and a[i - 1][1] == b[j - 1][1]:
                o.append((D[i - 1, j - 1][0] + min(abs(a[i - 1][0] - b[j - 1][0]), 2 * w - 0.01), (i - 1, j - 1)))
            if o:
                D[i, j] = min(o)
    out, q = {}, (n, m)
    while q != (0, 0):
        p = D[q][1]
        if p[0] < q[0] and p[1] < q[1]:
            out[p[1]] = p[0]
        q = p
    return out


def sections(s):
    """Strip layouts along a span [u0, u1, strips]: crumbs dropped, the layout at a stop line kept long enough to be driven."""
    a, b = s.r.s0, s.r.s0 + s.L
    Q = [[max(q['s0'] - a, 0), min(q['s1'] - a, s.L), q['strips']] for q in s.e.sections]
    Q = [q for q in Q if q[1] - q[0] > 0.5] or [[0, s.L, s.e.sections[-1]['strips']]]
    Q[0][0], Q[-1][1] = 0.0, s.L
    lo, hi = s.m[0], s.L - s.m[1]
    while len(Q) > 1:
        use = [min(q[1], hi) - max(q[0], lo) for q in Q]
        i = int(np.argmin(use))
        last = i == len(Q) - 1
        if use[i] >= 25.9:
            break
        j = i + 1 if i == 0 else i - 1
        k = 26 - use[i]
        if (
            (last or i == 0 and not s.r.oneway) and use[i] > 3 and use[j] > 26 + k
        ):  # the layout at a stop line grows away from it, over its neighbour
            if last:
                Q[i][0] -= k
                Q[j][1] -= k
            else:
                Q[i][1] += k
                Q[j][0] += k
        elif last and use[i] > 3 or i == 0 and use[i] > 3 and not s.r.oneway:
            Q[i][0], Q[i][1] = min(Q[i][0], Q[j][0]), max(Q[i][1], Q[j][1])
            Q.pop(j)
        else:
            Q[j][0], Q[j][1] = min(Q[i][0], Q[j][0]), max(Q[i][1], Q[j][1])
            Q.pop(i)
    return Q


def columns(strips, dr, r):
    """Travel strips of one direction from left to right: [(offset, class, kind, turn tags, width)], class c car or b bike."""
    if r.cls > C_LOCAL:
        return (
            [
                (
                    0.0 if r.oneway else min(r.W / 4, 1.1 if r.cls == C_LANE else 1.5),
                    'c',
                    0,
                    '',
                    r.W / (1 if r.oneway else 2),
                )
            ]
            if dr > 0 or not r.oneway
            else []
        )
    return sorted(
        ((q[3] + q[4]) / 2 * dr, 'b' if q[0] == 'B' else 'c', {'D': 0, 'T': 2, 'B': 3}[q[0]], q[2], q[4] - q[3])
        for q in strips
        if q[0] in 'DTB' and q[1] == dr
    )


class Chain:
    """One lane through consecutive sections k0, k0 + 1, ...; it may branch off a parent and merge into a child."""

    def __init__(s, k0, c_, parent=None):
        s.k0, s.cols, s.parent, s.child = k0, [c_], parent, None

    @property
    def k1(s):
        return s.k0 + len(s.cols) - 1

    def at(s, k):
        return s.cols[min(max(k - s.k0, 0), len(s.cols) - 1)]


def lay(s, n, rails, twins):
    """Lanes of a span in both directions. s.rows[0 forward, 1 backward] = pieces in driving order, each a row of lanes from left to right."""
    Q = sections(s)
    out = []
    for di, dr in enumerate((1, -1)):
        v0, v1 = (s.m if dr > 0 else s.m[::-1])[0], s.L - (s.m if dr > 0 else s.m[::-1])[1]
        C = [(q[0] if dr > 0 else s.L - q[1], columns(q[2], dr, s.r)) for q in (Q if dr > 0 else Q[::-1])]
        while C and not C[0][1]:
            C.pop(0)
        while C and not C[-1][1]:
            v1 = min(v1, C[-1][0])
            C.pop()
        if not C or v1 - v0 < 1.0:
            continue
        v0 = max(v0, C[0][0] if C[0][0] > 1 else v0)
        live = [Chain(0, c_) for c_ in C[0][1]]
        chains = live[:]
        B = [q[0] for q in C]
        for k in range(1, len(C)):
            M = match([l.cols[-1][:2] for l in live], [c_[:2] for c_ in C[k][1]])
            near = lambda row, o: min(
                [l for l in row if l.cols[0][1] == 'c'] or row, key=lambda l: abs(l.cols[-1][0] - o), default=None
            )
            new = [live[M[j]] if j in M else Chain(k, c_, near(live, c_[0])) for j, c_ in enumerate(C[k][1])]
            for j, i in M.items():
                live[i].cols.append(C[k][1][j])
            for i, l in enumerate(live):
                if i not in M.values():
                    l.child = near(new, l.cols[-1][0])
            chains += [l for l in new if l.k0 == k]
            live = new
        half = [0.0] + [
            max(
                1.0,
                min(
                    12.0,
                    (min(B[k], v1) - max(B[k - 1], v0)) * 0.45,
                    ((min(B[k + 1], v1) if k + 1 < len(B) else v1) - max(B[k], v0)) * 0.45,
                ),
            )
            for k in range(1, len(B))
        ]
        lo = lambda l: v0 if l.parent is None else B[l.k0] - half[l.k0]
        hi = lambda l: v1 if l.child is None else B[l.k1 + 1] + half[l.k1 + 1]
        nodes = [
            u
            for w, q in ((3.0, s.u[1:-1]), (1.5, np.array(s.cuts)))
            for u in (q if dr > 0 else s.L - q)
            if v0 + w < u < v1 - w
        ]  # drives, and switches in the rails
        w0, w1 = (v0, v1) if dr > 0 else (s.L - v1, s.L - v0)
        v = np.unique(
            np.r_[
                np.linspace(v0, v1, max(2, math.ceil((v1 - v0) / s.step(w0, w1)) + 1)),
                [lo(l) for l in chains],
                [hi(l) for l in chains],
                nodes,
            ]
        )
        v = v[(v >= v0) & (v <= v1)]
        g = s.pose(v if dr > 0 else s.L - v)
        t = unit(g[:, 3:5]) * dr
        nr = np.c_[-t[:, 1], t[:, 0]]
        memo = {}

        def off(l):
            if id(l) not in memo:
                o = np.full(len(v), l.cols[0][0])
                w = lambda k: ease((v - B[k] + half[k]) / (2 * half[k]))
                for i in range(1, len(l.cols)):
                    o = o + (l.cols[i][0] - l.cols[i - 1][0]) * w(l.k0 + i)
                if any(q[2] == 2 for q in l.cols):
                    o = rails.hold(g[:, :2], t, nr, o, v)  # the rails say where a shared lane really runs
                memo[id(l)] = o
                if l.parent is not None:
                    o = off(l.parent) + (o - off(l.parent)) * w(l.k0)
                if l.child is not None:
                    o = o + (off(l.child) - o) * w(l.k1 + 1)
                memo[id(l)] = o
            return memo[id(l)]

        here = lambda l: (v >= lo(l) - 1e-6) & (v <= hi(l) + 1e-6)
        if s.r.oneway and s.src and s.r.cls > C_RAMP and not any(q[2] == 2 for l in chains for q in l.cols):
            left = np.full(len(v), 99.0)
            for l in chains:
                k = here(l)
                left[k] = np.minimum(left[k], off(l)[k] - l.cols[0][4] / 2)
            push = twins.push(s.r.name, g[:, :2], t, left)
            if push.max() > 0.1:
                push = np.maximum(push, ndimage.gaussian_filter1d(push, 3, mode='nearest'))
                for l in chains:
                    memo[id(l)] = off(l) + push
        ev = sorted({v0, v1, *nodes, *(lo(l) for l in chains), *(hi(l) for l in chains)})
        prev = {}
        for e0, e1 in zip(ev, ev[1:]):
            i = np.flatnonzero((v >= e0 - 1e-9) & (v <= e1 + 1e-9))
            k = sum(b <= max(e1 - 6, (e0 + e1) / 2) for b in B) - 1
            row = []
            road = s.road((e0 + e1) / 2 if dr > 0 else s.L - (e0 + e1) / 2)
            for l in chains:
                if lo(l) > e0 + 1e-6 or hi(l) < e1 - 1e-6 or len(i) < 2:
                    continue
                o = off(l)[i]
                q = l.at(k)
                row.append(
                    (
                        l,
                        Lane(
                            road=road,
                            dir=dr,
                            kind=q[2],
                            p=np.c_[g[i, :2] + nr[i] * o[:, None], g[i, 2] - (CROWN * np.abs(o) if s.src else 0)],
                            limit=road.limit,
                            tags=q[3],
                            off=float(o[-1]) + 1e-3 * float(o.mean()),
                            w=q[4],
                        ),
                    )
                )
            row.sort(key=lambda q: q[1].off)
            cars = [q for _, q in row if q.kind != 3]
            for a, b in zip(cars, cars[1:]):
                a.right, b.left = b, a
            now = {id(l): q for l, q in row}
            for l, q in row:
                p = prev.get(id(l)) or prev.get(id(l.parent))
                if p:
                    p.nxt.append(q)
            for l in chains:
                if (
                    id(l) in prev
                    and id(l) not in now
                    and id(l.child) in now
                    and now[id(l.child)] not in prev[id(l)].nxt
                ):
                    prev[id(l)].nxt.append(now[id(l.child)])
            if row:
                prev = now
                s.rows[di].append([q for _, q in row])
                out += s.rows[di][-1]
    return out
