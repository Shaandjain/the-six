"""Road works in the curb lane, building sites with their cranes, the closed stretch of Queen Street and the barriers at the edge of the map. Used by props.py after poles and signals and before signs and furniture, which then keep clear."""

from world_place import *
from world_curb import outer, parks
from world_roads import CLOSED

JIB = 72.0, 94.0, 61.0  # height of the jib of each crane model
CRANES = 34
STORE = {
    'rolloff_bin': [(0, 0)],
    'barrel': [(x * 0.62, z * 0.62) for x in (-1, 0, 1) for z in (0, 1)],
    'barrier_jersey': [(0, -0.62), (0, 0), (0.1, 0.62)],
    'toilet_portable': [(-0.66, 0), (0.66, 0)],
    'hydro_box': [(0, 0)],
    'bags': [(-0.6, 0), (0.5, 0.3), (0, 1.0)],
}  # what lies about on a site, metres along and across
spread = lambda half, size: (
    (np.arange(k := max(1, math.ceil(2 * half / size - 0.1))) - (k - 1) / 2) * 2 * half / k
)  # offsets of panels that fill a row
jersey = lambda rng, n: rng.choice(2, n, p=(0.75, 0.25))  # plain, or with tape and posters


class Bay:
    """The shut stretch of curb lane of one road work as its crew sees it: v metres from the upstream end, w metres from the curb."""

    def __init__(s, X, q):
        s.X, s.e, s.sg = X, X.n.edges[q['edge']], q['side']
        s.d = 1 if s.e.oneway else s.sg
        s.L = q['u1'] - q['u0']
        s.o = q['u0'] if s.d > 0 else q['u1']
        s.base, s.S = np.c_[s.e.xz, tangents(s.e.xz)], cum(s.e.xz)
        s.W = min(s.strip(s.o + s.d * v)[1] for v in np.linspace(0.5, s.L - 0.5, 9))

    def strip(s, u):
        c_ = next((a for a in s.e.sections if a['s0'] <= u <= a['s1']), s.e.sections[-1])
        w = parks(c_, s.sg) or outer(c_, s.sg)
        return w[4] if s.sg > 0 else w[3], w[4] - w[3]

    def at(s, v, w=0.0):
        """-> positions, normals away from the road, directions of travel"""
        v = np.atleast_1d(np.asarray(v, float))
        u = np.clip(s.o + s.d * v, 0.1, s.e.length - 0.1)
        g = at(s.base, u, s.S)
        t = unit(g[:, 2:])
        r = np.c_[-t[:, 1], t[:, 0]]
        x = np.array([s.strip(a)[0] for a in u]) - s.sg * np.broadcast_to(w, len(v))
        return g[:, :2] + r * x[:, None], r * s.sg, t * s.d

    def put(s, name, v, w, turn=0.0, **o):
        p, n, _ = s.at(v, w)
        return s.X.K.put(name, p, facing(n) + turn, **{'road': None, 'wall': None, 'path': 1.1, **o})

    def side(s, v, r, gap):
        """Things of radius r at stations v along the traffic, moved in from the edge of the strip until the middle of the next lane is `gap` metres away."""
        w = np.full(len(v), s.W - r)
        K = s.X.K
        for _ in range(12):
            p = s.at(v, w)[0]
            ok = K.paths.clear(p, r, K.H(*p.T), gap)
            if ok.all():
                break
            w = np.where(ok, w, w - 0.2)
        ok &= w > 0.3
        return v[ok], w[ok]


def works(X, rng):
    """Three kinds of jobs: a trench under steel plates, a rubble bin, a longer job behind concrete. All with drums, a board that closes the lane and orange signs ahead."""
    K, C = X.K, X.C
    num = collections.Counter()
    for q in X.uses.things:
        if q['what'] != 'works':
            continue
        b = Bay(X, q)
        L, W = b.L, b.W
        kind = ('trench', 'bin', 'concrete')[rng.choice(3, p=(0.45, 0.22, 0.33) if W > 2.35 else (0.6, 0, 0.4))]
        num[kind] += 1
        flat = dict(free=False, path=None)
        m = 0.5 * W
        if kind == 'trench':
            v = L * 0.3 + np.arange(3) * 3.05
            b.put('road_plate', v, m, look=0, **flat)
            b.put('crowd_barrier', np.arange(L * 0.3 - 1.4, L * 0.3 + 8, 2.35), 0.3, own=False)
            b.put('cone', [L * 0.3 - 1.8, L * 0.3 + 7.9], [m, m])
            b.put('toilet_portable', L * 0.82, 0.9)
            b.put('cone', L * 0.6 + np.arange(4) * 1.7, m + rng.uniform(-0.5, 0.5, 4))
        elif kind == 'bin':
            b.put('rolloff_bin', L * 0.5, 1.35, own=False)
            b.put('toilet_portable', L * 0.5 + 5.4, 0.85)
            b.put('cone', [L * 0.5 - 4.2, L * 0.5 + 4.3], [m + 0.6, m + 0.7])
        else:
            v, w = b.side(np.arange(1.7, L - 1.4, 3.0), 0.3, 1.65)
            b.put('barrier_jersey', v, w, look=jersey(rng, len(v)), own=False, path=None)
            b.put('fence_construction', np.arange(1.7, L - 1.4, 3.03), 0.28, own=False)
            b.put('toilet_portable', L * 0.16, 1.3)
            b.put('road_plate', [L * 0.36, L * 0.36 + 4.9], m, look=1, **flat)
            b.put('cone', L * 0.7 + np.arange(5) * 1.2, m + rng.uniform(-0.5, 0.5, 5))
        v = np.arange(0.5, L, 3.6) if kind != 'concrete' else np.array([0.3, L - 0.3])
        b.put('barrel', *b.side(v, 0.25, 1.3), path=None)
        b.put('barrel', [L + 0.4, L + 0.4], [0.5, m + 0.3])
        p, _, t = b.at(1.3, m)
        K.put('barrier_wood', p, facing(-t), look=0, road=None, wall=None, path=1.0)
        if q['own']:
            v = np.linspace(-12.6, -1.0, 7)
            b.put('barrel', v, 0.35 + (W - 0.7) * (v + 12.6) / 12.6)
        for ahead in (22, 42):  # signs stand on the sidewalk
            p, _, t = b.at(-ahead - 13.0 * q['own'], 0.0)
            i, _ = C.near(p, 6.0)
            if (
                i[0] >= 0
                and b.o - b.d * (ahead + 13 * q['own']) > 4
                and b.o - b.d * (ahead + 13 * q['own']) < b.e.length - 4
            ):
                K.put(
                    'barrier_wood',
                    C.p[i] + C.n[i] * 0.75,
                    facing(-t),
                    look=1,
                    road=0.05,
                    wall=0.1,
                    room=[(-0.3, 0, 0.35), (0.3, 0, 0.35)],
                )
    return dict(num)


# ------------------------------------------------------------------------------------------------ building sites
def grounds(X, rng):
    """Every site as (polygon, building that is going up or -1, covered walkway?): lots of the flagged buildings and the construction areas of OSM that nobody has built on yet, short of the sidewalk and of the neighbours."""
    K, B = X.K, X.B
    tags, G = X.land
    c_, a, f = (np.c_[B[u], B[v]].astype(float) for u, v in (('cx', 'cz'), ('ax', 'az'), ('fx', 'fz')))
    S = []
    for k in np.flatnonzero((B['flags'] & 16 > 0) & (B['flags'] & 36 == 0)):
        u, v = a[k] * (B['ex'][k] + 3.2), f[k] * (B['ez'][k] + 3.2)
        S.append([shapely.Polygon([c_[k] + u + v, c_[k] + u - v, c_[k] - u - v, c_[k] - u + v]), int(k)])
    for t, g in zip(tags, G):
        if t.get('landuse') != 'construction' or g.area < 250 or not g.intersects(K.region):
            continue
        same = next((q for q in S if q[0].intersects(g)), None)
        if same:
            same[0] = same[0].union(g)
            continue
        if sum(shapely.area(shapely.intersection(K.B[K.btree.query(g)], g))) < 0.3 * g.area:
            S.append([g, -1])
    out = []
    for g, k in S:
        x = np.array(g.centroid.coords[0])
        cover = (
            str(X.hood.names(x[None])[0])
            in (
                'Financial District',
                'Downtown Yonge',
                'The Ward',
                'Entertainment District',
                'St. Lawrence',
                'South Core',
                'Hospital Row',
                'Yorkville',
                'Bay-Cloverhill',
            )
            and rng.random() < 0.5
        )
        j = K.btree.query(g, predicate='intersects')
        near = K.B[j]
        own = shapely.area(shapely.intersection(near, g)) > 0.6 * shapely.area(near)
        g = (
            g.intersection(K.region)
            .difference(
                shapely.union_all(K.road.q[K.road.tree.query(g.buffer(4))]).buffer(3.5 if cover else 2.2, quad_segs=2)
            )
            .difference(shapely.union_all(near[~own]).buffer(0.3, join_style='mitre'))
            .buffer(-1.3, join_style='mitre')
            .buffer(1.3, join_style='mitre')
        )
        g = shapely.union_all([p for p in shapely.get_parts(g) if p.geom_type == 'Polygon' and p.area > 110])
        if not g.is_empty:
            out.append((g, k, cover))
    return out


def fences(X, S):
    """Hoarding toward the streets, mesh panels elsewhere as far as anybody sees them, a gate in the longest street side of every site."""
    K, C = X.K, X.C
    P, O, W = [], [], []  # W: 0 mesh, 1 hoarding, 2 covered walkway
    for g, _, cover in S:
        gate = None, 0.0
        for p in shapely.get_parts(g):
            q = shapely.get_coordinates(shapely.geometry.polygon.orient(p.simplify(0.4), 1.0).exterior)
            for a, b in zip(q[:-1], q[1:]):
                L = math.hypot(*(b - a))
                if L < 1.6:
                    continue
                t = (b - a) / L
                o = np.array([t[1], -t[0]])
                i, _ = C.near(a + t * np.arange(0.5, L, 1.5)[:, None], 9.5)
                street = np.mean((i >= 0) & (C.n[i] @ o < -0.5)) > 0.5
                u = spread(L / 2, 4.8 if street else 3.04)
                m = (a + b) / 2 + t * u[:, None] + o * (np.arange(len(u)) % 2 * 0.02)[:, None]
                P += list(m)
                O += [o] * len(u)
                W += [2 if street and cover else int(street)] * len(u)
                if street and L > max(gate[1], 14):
                    gate = len(P) - 1 - len(u) // 2, L
        if gate[0] is not None:
            k = gate[0]
            t = np.array([-O[k][1], O[k][0]])
            P += [P[k] + t * 1.2, P[k] - t * 1.2]
            O += [O[k]] * 2
            W += [0, 0]
            W[k] = -1
    if not P:
        return {}
    P, O, W = np.array(P), np.array(O), np.array(W)
    t = np.c_[-O[:, 1], O[:, 0]]
    q = shapely.points(np.concatenate([P - t * 1.3, P, P + t * 1.3]))
    hit = np.zeros(3 * len(P), bool)
    hit[X.wtree.query(q, predicate='dwithin', distance=0.35)[0]] = True
    seen = (C.tree.query(P)[0] < 34) | (
        shapely.distance(shapely.points(P), X.walks[X.wtree.nearest(shapely.points(P))]) < 14
    )
    ok = ~hit.reshape(3, -1).any(0) & seen
    o = dict(road=0.1, wall=0.02, free=None)
    put = lambda name, m, d=0.0, **v: int(
        K.put(name, P[m & ok] + O[m & ok] * d, facing(O[m & ok]) if (m & ok).any() else 0.0, **{**o, **v}).sum()
    )
    return {
        'mesh': put('fence_construction', W == 0),
        'hoarding': put('hoarding', W == 1, look=1),
        'covered': put('hoarding', W == 2, 1.05, look=0, room=ROW(2.4, 1.1), wall=None),
    }


def sites(X, rng):
    K, B = X.K, X.B
    S = grounds(X, rng)
    n = fences(X, S)
    feet = []
    wind = rng.uniform(-3, 3)
    things = collections.Counter()
    for g, k, _ in sorted(S, key=lambda q: (-(B['height'][q[1]] if q[1] >= 0 else 0), -q[0].area)):
        h = float(B['height'][k]) if k >= 0 else 0.0
        free = g.difference(shapely.union_all(K.B[K.btree.query(g)]).buffer(1.0))
        r = shapely.maximum_inscribed_circle(free, 0.5) if not free.is_empty else None
        room = r.length if r else 0.0
        foot = (
            np.array([B['cx'][k], B['cz'][k]], float)
            if h > 24
            else shapely.get_coordinates(r)[0]
            if room > 4 and g.area > 700
            else None
        )
        if foot is not None and len(feet) < CRANES and all(math.hypot(*(foot - q)) > 60 for q in feet):
            fits = [i for i, j in enumerate(JIB) if j > h + 10]
            look = int(rng.choice(fits)) if fits else 1
            if K.put(
                'crane',
                foot,
                wind + rng.normal(0, 0.35),
                y=float(K.H(*foot[:, None])[0]) + max(0.0, h + 12 - JIB[look]),
                look=look,
                road=None,
                wall=None,
                free=None,
            )[0]:
                feet.append(foot)
        inside = free.buffer(-1.6)
        for name, m in (('rolloff_bin', 1 + (g.area > 2500)), ('toilet_portable', int(rng.integers(1, 4)))):
            a = g.buffer(-4.6 if name == 'rolloff_bin' else -1.5).intersection(inside)
            if a.is_empty:
                continue
            x0, z0, x1, z1 = a.bounds
            p = rng.uniform((x0, z0), (x1, z1), (40, 2))
            p = p[shapely.contains_xy(a, *p.T)][:m]
            things[name] += int(K.put(name, p, rng.uniform(-3, 3, len(p)), road=1.0, wall=0.4).sum())
    return {'sites': len(S), **n, 'cranes': len(feet), **things}


# ------------------------------------------------------------------------------------------------ streets that end
def closure(X, rng):
    """Subway works: concrete and hoarding across both ends of every closed block, hoarding along the curbs so that people pass on the sidewalks, plant and material behind."""
    K, C, n, plan = X.K, X.C, X.n, X.plan
    key = lambda v: int(n.node_cluster[v]) if n.node_cluster[v] >= 0 else -1 - int(v)
    o = dict(road=None, wall=None, path=1.35)
    num = collections.Counter()
    put = lambda name, *a, **k: num.update({name: int(K.put(name, *a, **{**o, **k}).sum())})
    for name, zone in CLOSED:
        E = [
            e
            for e in n.edges
            if e.name.startswith(name)
            and e.id in plan.length
            and zone.contains(shapely.Point(at(e.xz, [e.length / 2])[0]))
        ]
        ids = {e.id for e in E}
        open_ = {key(v) for e in n.edges if e.cls <= C_LOCAL and e.id not in ids for v in (e.a, e.b)}
        big = max(E, key=lambda e: e.length, default=None)
        for e in E:
            base = np.c_[e.xz, tangents(e.xz)]
            ends = [0.0, e.length]
            for end, v in enumerate((e.a, e.b)):
                far = lambda u: u if end == 0 else e.length - u
                s = plan.trim.get(e.id, (0.0, 0.0))[end] + 1.5
                s = max([s] + [far(x['u']) + x['w'] / 2 + 1.2 for x in plan.cross.get(e.id, ()) if far(x['u']) < 26])
                ends[end] = far(s)
                if key(v) not in open_ or s > e.length / 2:
                    continue
                g = at(base, [far(s)])[0]
                t = unit(g[2:]) * (1 if end == 0 else -1)
                r = rot(t)
                y = facing(-t)
                u = spread(e.width / 2 - 0.2, 2.98)
                put('barrier_jersey', g[:2] + r * u[:, None], y, look=jersey(rng, len(u)), own=False)
                u = spread(e.width / 2 - 0.3, 4.8)
                put('hoarding', g[:2] + t * 1.1 + r * u[:, None], y, look=1, own=False)
                u = np.array([-0.28, 0.28]) * e.width
                put('barrier_wood', g[:2] - t * 0.75 + r * u[:, None], y, look=0, path=1.0)
                u = np.array([-0.42, 0, 0.42]) * e.width
                put('barrel', g[:2] - t * 0.7 + r * u[:, None], 0.0, path=1.0)
            for sg in (1, -1):  # along the curb, just inside the road
                i = C.rows(e.id)
                i = i[C.sg[i] == sg]
                i = i[np.argsort(C.u[i])]
                u = np.arange(ends[0] + 2.7, ends[1] - 2.2, 4.76)
                if len(i) < 2 or not len(u):
                    continue
                p, m = (np.c_[np.interp(u, C.u[i], a[i, 0]), np.interp(u, C.u[i], a[i, 1])] for a in (C.p, C.n))
                ok = np.array([all(abs(x['u'] - a) > x['w'] / 2 + 2.6 for x in plan.cross.get(e.id, ())) for a in u])
                put('hoarding', (p - m * 0.4)[ok], facing(m[ok]), look=1, own=False)
            if ends[1] - ends[0] < 24:
                continue
            if e is big:
                put('crane', at(base, [sum(ends) / 2])[0, :2] + rng.uniform(-1, 1, 2), rng.uniform(-3, 3), look=0)
            u = np.arange(ends[0] + 6, ends[1] - 6, 1.64)
            u = u[rng.random(len(u)) < 0.93]
            g = at(base, u)
            put(
                'road_plate', g[:, :2], facing(g[:, 2:]) + rng.normal(0, 0.012, len(u)), look=1, free=False, path=None
            )  # steel deck over the hole, material on both sides of it
            for sg in (1, -1):
                for j, u in enumerate(np.arange(ends[0] + (6 if sg > 0 else 9.5), ends[1] - 5, 7.8)):
                    g = at(base, [u])[0]
                    t = unit(g[2:])
                    r = rot(t) * sg
                    a = tuple(STORE)[(j * 3 + (sg > 0) + int(rng.integers(2))) % len(STORE)]
                    q = np.array(STORE[a])
                    put(
                        a,
                        g[:2] + r * (e.width / 2 - 2.5) + t * q[:, :1] + r * q[:, 1:],
                        facing(r) + rng.normal(0, 0.06, len(q)),
                        own=False,
                    )
    return dict(num)


def rim(X, rng):
    """Every road that leaves the map ends behind a row of concrete with boards, drums and, on main streets, hoarding. graph.py ends the lanes a few metres before it."""
    K, g = X.K, X.g
    inner = REGION.buffer(-1.8)
    shapely.prepare(inner)
    at_ = g['edge_pts_at'].astype(int)
    out = (g['node_ctrl'] == 4) & (
        shapely.distance(REGION.boundary, shapely.points(g['node_pos'][:, [0, 2]].astype(float))) < 1.5
    )
    num = 0
    for i, ab in enumerate(g['edge_ab']):
        for end in (0, 1):
            if not out[ab[end]]:
                continue
            p = g['edge_pts'][at_[i] : at_[i + 1]].astype(float)[:: -1 if end else 1]
            q = p[:, [0, 2]]
            W, cls = float(g['edge_width'][i]), int(g['edge_cls'][i])
            s = rim_row(q, W, inner)
            m = at(p[:, [0, 2, 1]], [s - 0.5, s, s + 0.5], cum(q))
            t = unit(m[2, :2] - m[0, :2])
            r = rot(t)
            deck = g['edge_layer'][i] > 0
            o = dict(road=None, free=None, wall=None if deck else 0.0, y=m[1, 2] if deck else None)
            half = W / 2 + (0.0 if cls <= C_RAMP or deck else 3.5 if cls <= C_LOCAL else 0.5)
            line = lambda d, u: m[1, :2] + t * d + r * np.asarray(u)[:, None]
            u = spread(half, 2.98)
            K.put('barrier_jersey', line(0, u), facing(t), look=jersey(rng, len(u)), **o)
            u = spread(W / 2, 4.2)
            K.put('barrier_wood', line(1.3, u), facing(t), look=0, **o)
            u = np.arange(-W / 2 + 0.4, W / 2, 2.6)
            K.put('barrel', line(2.2, u), 0.0, **o)
            num += 1
            if cls <= C_TERTIARY and s > 3.2:
                u = spread(half, 4.8)
                K.put('hoarding', line(-1.4, u), facing(t), look=1, **o)
    return num


def build(X, rng, say):
    say('ends of the map', rim(X, rng), 'subway works', closure(X, rng))
    say('building sites', sites(X, rng))
    say('road works', works(X, rng))
