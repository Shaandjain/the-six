"""What stands beside and above fast roads: exit signs on gantries, guardrails, billboards on roofs; the low curbs and posts beside cycle tracks and the flexible speed signs near schools. Used by props.py; graph.py takes the lettering of the signs from here."""

from world_place import *

EAST, WEST, NORTH, SOUTH = (
    'Gardiner Expwy, East',
    'Gardiner Expwy, West',
    'Don Valley Pkwy, North',
    'Don Valley Pkwy, South',
)
# exits: x, z of the nose of the ramp (z None: the Gardiner), direction of travel, street names, the same in one line,
# number, the road that goes on (left-hand panel)
EXITS = (
    (-1831, None, 'E', 'Spadina Ave', 'Spadina Ave', 153, EAST),
    (-859, None, 'E', 'York St, Bay St, Yonge St', 'York-Bay-Yonge', 154, EAST),
    (-180, None, 'E', 'Jarvis St', 'Jarvis St', 155, EAST),
    (1497, None, 'W', 'Sherbourne St, Jarvis St', 'Sherbourne-Jarvis', 155, WEST),
    (845, None, 'W', 'Yonge St, Bay St, York St', 'Yonge-Bay-York', 154, WEST),
    (-884, None, 'W', 'Spadina Ave, Lake Shore Blvd', 'Spadina-Lake Shore', 153, WEST),
    (-4221, None, 'W', 'Dunn Ave, Jameson Ave', 'Dunn-Jameson', 149, WEST),
    (2331, -226, 'S', 'Richmond St, Eastern Ave', 'Richmond St', 1, WEST),
    (2491, -2828, 'N', 'Bayview Ave, Bloor St', 'Bayview-Bloor', 3, NORTH),
    (2542, -2923, 'S', 'Bayview Ave, Bloor St', 'Bayview-Bloor', 3, SOUTH),
)
WAY = {'N': (0, -1), 'S': (0, 1), 'E': (1, 0), 'W': (-1, 0)}


def signs():
    """Every sign: exit, metres before the nose, right-hand panel, left-hand panel."""
    for k, (_, _, _, name, short, num, on) in enumerate(EXITS):
        yield k, 0.0, f'{name}|EXIT {num}', ''
        yield k, 180.0, f'{name}|EXIT {num}', on
        yield k, 560.0, f'{short}, 500 m|EXIT {num}', on


def texts():
    return list(dict.fromkeys(t for _, _, a, b in signs() for t in (a, b) if t))


def gantries(X):
    """At the nose of every exit and twice before it: a bridge where its posts fit the parapets, else an arm from the right-hand side."""
    n = X.n
    into = {e.b: e for e in n.edges if e.cls == C_MOTORWAY and e.oneway}
    nose = [
        (n.node_pos[r.a][[0, 2]].astype(float), into[r.a])
        for r in n.edges
        if r.cls == C_RAMP and r.oneway and r.a in into
    ]
    done, lost = [], []
    for k, s, a, b in signs():
        x, z, d = EXITS[k][:3]
        near = min(
            (
                (abs(p[0] - x) + (0 if z is None else abs(p[1] - z)), i)
                for i, (p, e) in enumerate(nose)
                if unit(e.xz[-1] - e.xz[-2]) @ WAY[d] > 0.5
            ),
            default=(1e9, 0),
        )
        ok = False
        for back in (
            (0.0, 20.0, 40.0, 60.0) if near[0] < 160 else ()
        ):  # further upstream where a lane passes too close to a post
            e, u = nose[near[1]][1], s + 1.0 + back
            while e is not None and u > e.length - 1:
                u -= e.length
                e = into.get(e.a)
            if e is None:
                break
            x, z, y, *t = at(np.c_[e.p[:, [0, 2, 1]], tangents(e.xz)], [e.length - max(u, 1.0)])[0]
            p, t = np.array([x, z]), unit(np.array(t))
            two = b and 13.0 < e.width < 15.8
            if any(math.hypot(*(p - q)) < 70 and t @ w > 0.5 for q, w in done):
                ok = True
                break
            if X.K.put(
                'gantry',
                p if two else p + rot(t) * (e.width / 2 + 0.35),
                facing(-t),
                a=X.ids.get(a, 0),
                b=X.ids.get(b, 0) if two else 0,
                y=y,
                look=0 if two else 1,
                road=None,
                wall=None,
                free=False,
                room=[(-7.25, 0, 0.3), (7.25, 0, 0.3)] if two else [(0, 0, 0.3)],
                path=1.3,
            )[0]:
                done.append((p, t))
                ok = True
                break
        if not ok:
            lost.append(a)
    return len(done), lost


def guardrails(X):
    """Steel rail along the outer edges of the expressways on the ground and of most ramps. Curb samples are two metres apart, a piece is four metres long."""
    C = X.C
    on = (C.cls == C_MOTORWAY) | (C.cls == C_RAMP) & (hash2(C.e, np.full(len(C.e), 77)) % 10 < 7)
    i = np.flatnonzero(on & (C.strip > 1.1) & (np.arange(len(C.p)) % 2 == 0))
    return int(X.K.put('guardrail', C.p[i] + C.n[i] * 0.75, facing(-C.n[i]), road=0.2, wall=0.3, own=False).sum())


def tracks(X):
    """Between a cycle track and the traffic: low concrete curbs with posts where the buffer has room for them, else flexible posts."""
    P, Y = {2: [], 0: []}, {2: [], 0: []}
    for e in X.n.edges:
        if not C_RAMP < e.cls <= C_LOCAL or e.deck or e.id not in X.plan.length:
            continue
        ta, tb = X.plan.trim.get(e.id, (0.0, 0.0))
        S = cum(e.xz)
        base = np.c_[e.xz, tangents(e.xz)]
        for q in e.sections:
            st = q['strips']
            for i, w in enumerate(st):
                if w[0] != 'b' or not any(v[0] == 'B' for v in st[max(i - 1, 0) : i + 2]):
                    continue
                k = 2 if w[4] - w[3] >= 0.48 else 0
                u = np.arange(max(q['s0'], ta + 7), min(q['s1'], e.length - tb - 7), 6.1 if k else 7.5)
                sg = 1 if w[3] + w[4] > 0 else -1
                for a, r in [(x['u'], x['w'] / 2 + 3) for x in X.plan.cross.get(e.id, ())] + [
                    (v, r + 3) for v, g, r in X.plan.drives.get(e.id, ()) if g == sg
                ]:
                    u = u[np.abs(u - a) > r]
                if len(u):
                    g = at(base, u, S)
                    t = unit(g[:, 2:])
                    r = np.c_[-t[:, 1], t[:, 0]]
                    P[k].append(g[:, :2] + r * (w[3] + w[4]) / 2)
                    Y[k].append(facing(r))
    put = lambda k, name, **o: (
        int(X.K.put(name, np.concatenate(P[k]), np.concatenate(Y[k]), road=None, wall=None, **o).sum()) if P[k] else 0
    )
    return {'curbs': put(2, 'barrier_jersey', look=2, path=1.25), 'posts': put(0, 'delineator', path=0.95)}


def schools(X):
    """Two flexible signs on the centre line of the two-lane street a school stands on."""
    n, B = X.n, X.B
    k = np.flatnonzero((B['cls'] == 22) & (B['flags'] & 36 == 0))
    one = lambda e: all(
        [w[1] for w in q['strips'] if w[0] == 'D'] == [-1, 1] and not any(w[0] == 'T' for w in q['strips'])
        for q in e.sections
    )
    E = [
        e
        for e in n.edges
        if C_SECONDARY <= e.cls <= C_LOCAL
        and not e.oneway
        and not e.deck
        and e.length > 70
        and e.id in X.plan.length
        and one(e)
    ]
    T = shapely.STRtree([shapely.LineString(e.xz) for e in E])
    done = set()
    P, Y = [], []
    for f in X.front[k] if len(k) else ():
        j = T.query_nearest(shapely.Point(f), max_distance=45.0, all_matches=False)
        if not len(j) or int(j[0]) in done:
            continue
        done.add(int(j[0]))
        e = E[int(j[0])]
        u0 = T.geometries[int(j[0])].project(shapely.Point(f))
        ta, tb = X.plan.trim.get(e.id, (0.0, 0.0))
        base = np.c_[e.xz, tangents(e.xz)]
        for u in np.clip([u0 - 24, u0 + 24], ta + 14, e.length - tb - 14):
            q = next((q for q in e.sections if q['s0'] <= u <= q['s1']), e.sections[-1])
            g = at(base, [u])[0]
            t = unit(g[2:])
            if all(abs(x['u'] - u) > 5 for x in X.plan.cross.get(e.id, ())):
                P.append(g[:2] + rot(t) * next(w[3] for w in q['strips'] if w[0] == 'D' and w[1] > 0))
                Y.append(yaw_of(t))
    return int(X.K.put('speed_sign_flex', P, np.array(Y), road=None, wall=None, path=1.05).sum())


def billboards(X, rng):
    """On flat roofs beside the Gardiner west of Spadina, turned to its traffic, and at crossings of main streets."""
    n, B = X.n, X.B
    k = np.flatnonzero(
        np.isin(B['cls'], (4, 5, 14, 18, 28))
        & (B['flags'] & 52 == 0)
        & (B['height'] > 6.5)
        & (B['height'] < 24)
        & (np.maximum(B['ex'], B['ez']) > 7)
        & (np.minimum(B['ex'], B['ez']) > 5)
    )
    p = np.c_[B['cx'], B['cz']][k].astype(float)
    roof = (B['base'] + np.minimum(B['eave'], B['height']))[k]
    rows = []
    G = [e for e in n.edges if e.cls == C_MOTORWAY and e.deck and -4100 < e.xz[:, 0].mean() < -1200]
    T = shapely.STRtree([shapely.LineString(e.xz) for e in G])
    (i, j), d = T.query_nearest(shapely.points(p), max_distance=85.0, return_distance=True, all_matches=False)
    for a, b, far in zip(i, j, d):  # aimed at a driver seventy metres before the board
        e = G[b]
        u = T.geometries[b].project(shapely.Point(p[a]))
        q = at(np.c_[e.p[:, [0, 2, 1]]], [max(u - 70, 0)])[0]
        if far > e.width / 2 + 9 and -3.5 < roof[a] - q[2] < 13:
            rows.append((rng.random(), a, q[:2], 150.0))
    main = [s for s in n.signals if s['kind'] == 'signal' and s['cluster'] >= 0]
    cls = collections.defaultdict(set)
    [
        cls[int(n.node_cluster[v])].add((e.cls, e.name))
        for e in n.edges
        if C_RAMP < e.cls <= C_TERTIARY
        for v in (e.a, e.b)
    ]
    main = [
        np.array([s['x'], s['z']], float)
        for s in main
        if sum(q <= C_SECONDARY for q, _ in cls[s['cluster']]) and len({m for _, m in cls[s['cluster']]}) > 1
    ]
    if main:
        d, j = cKDTree(np.array(main)).query(p)
        rows += [(1 + rng.random(), a, main[j[a]], 330.0) for a in np.flatnonzero((d > 14) & (d < 42))]
    done = []
    num = 0
    for r, a, aim, gap in sorted(rows, key=lambda q: q[0]):
        if num >= 34 or any(math.hypot(*(p[a] - q)) < gap for q in done):
            continue
        done.append(p[a])
        num += int(
            X.K.put('billboard', p[a], facing(aim - p[a]), y=roof[a], look=1, road=None, wall=None, free=False)[0]
        )
    return num


def build(X, rng, say):
    say(
        'gantries',
        gantries(X),
        'guardrails',
        guardrails(X),
        'cycle tracks',
        tracks(X),
        'school signs',
        schools(X),
        'billboards',
        billboards(X, rng),
    )
