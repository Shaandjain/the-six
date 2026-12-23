"""Lamps, hydro poles, streetcar poles and all wires. Real poles stand where the City surveyed them; gaps are filled at the spacing of the street. Used by props.py."""

from world_place import *
from world_lanes import YARD, portals, bridges
import world_table

# wires are underground and lamps are modern or decorative here, unless world_table.STREETS knows better
NEW = {
    'CityPlace',
    'Fort York',
    'South Core',
    'Harbourfront',
    'East Bayfront',
    'Ookwemin Minising',
    'Canary District',
    'Liberty Village',
    'Inner Harbour',
    'Port Lands',
    'Distillery District',
    'Ontario Place',
    'Exhibition Place',
    'Toronto Islands',
}
CORE_HOODS = {
    'Financial District',
    'Downtown Yonge',
    'The Ward',
    'Hospital Row',
    'Entertainment District',
    'St. Lawrence',
    'Yorkville',
    'Bay-Cloverhill',
    "Queen's Park",
    'U of T',
}
BARE = (
    'Bloor Street',
    'Spadina Avenue',
    'University Avenue',
    'Queens Quay',
    'Yonge Street',
    'Bay Street',
    'Front Street',
    'Lake Shore',
    'Avenue Road',
    "Queen's Park",
    'Palmerston Boulevard',
    'Fort York',
    'Bremner',
    'Jarvis Street',
    'Gardiner',
    'Don Valley',
    'Wellington Street',
    'Hoskin',
    'Esplanade',
    'Rosedale Valley',
    'Bayview',
)
LANTERN_HOODS = {'Cabbagetown', 'Yorkville', 'Rosedale', 'Distillery District', "Queen's Park"}
ALONG = lambda t: (
    t * np.where(np.where(np.abs(t[:, 0]) > np.abs(t[:, 1]), t[:, 0], t[:, 1]) < 0, -1, 1)[:, None]
)  # one direction per street, whatever way its edges run


def has_lamp(p):
    """Hydro poles take their looks from their position in quarter metres; half of them carry a lamp."""
    return ((hash2(*np.round(p * 4).astype(int).T) >> np.uint32(2)) & np.uint32(3)) < 2


def lit_cell(p, want):
    """Move each hydro pole to the nearest quarter metre where the lamp is as surveyed."""
    q = np.round(p * 4) / 4
    out = q.copy()
    done = np.zeros(len(p), bool)
    for d in sorted(((a, b) for a in range(-2, 3) for b in range(-2, 3)), key=lambda d: d[0] ** 2 + d[1] ** 2):
        w = q + np.array(d) / 4
        k = ~done & (has_lamp(w) == want)
        out[k] = w[k]
        done |= k
    return out


def lights(K):
    """Every lamp placed so far [x, z]."""
    return np.concatenate(
        [
            w[has_lamp(w)] if t == 'hydro_pole' else w
            for t, v in K.rows.items()
            if t.startswith('lamp') or t == 'hydro_pole'
            for w in (q[:, [0, 2]] for q in v)
        ]
    )


def survey(K, C, hood):
    """The City's poles sorted by what they are: arrays with position, kind, street, side, yaw toward the road."""
    x, z, y, k = poles()
    m = shapely.contains_xy(REGION, x, z)
    p = np.c_[x, z][m]
    y, k = y[m], k[m]
    i, d = C.near(p)
    ok = i >= 0
    n = C.n[i]
    mid = (
        ok & (d < -1.6) & K.paths.clear(p, 0.14, K.H(*p.T))
        # between the lanes: a median without curb. In a lane: the mapped road is a little too wide, the pole belongs to
        # the curb
    )
    q = p.copy()
    w = ok & ~mid & (d < 0.5)
    q[w] = C.p[i[w]] + n[w] * 0.55
    D = [e for e in K.n.edges if e.deck and e.cls <= C_LOCAL or e.cls in (C_MOTORWAY, C_RAMP)]
    T = shapely.STRtree([shapely.LineString(e.xz) for e in D])
    j, dist = T.query_nearest(shapely.points(p), max_distance=24.0, return_distance=True, all_matches=False)
    road = np.full(len(p), -1)
    near = np.full(len(p), 99.0)
    road[j[0]] = j[1]
    near[j[0]] = dist
    half = np.array([e.width / 2 for e in D])[road]
    f = shapely.line_locate_point(T.geometries[road], shapely.points(p))
    foot, ahead = (
        shapely.get_coordinates(shapely.line_interpolate_point(T.geometries[road], a))
        for a in (np.maximum(f - 0.5, 0), f + 0.5)
    )
    t = unit(ahead - foot)
    foot = (foot + ahead) / 2
    across = np.c_[-t[:, 1], t[:, 0]]
    across = across * np.where(((p - foot) * across).sum(1) < 0, -1, 1)[:, None]
    deck = np.array([D[r].deck for r in road])
    beside = (road >= 0) & (near < half + 2.6)
    level = np.array([np.interp(u, cum(D[r].xz), D[r].y) for r, u in zip(road, f)])
    on = beside & deck & (np.abs(level - y) < np.abs(K.H(*p.T) - y) + 1.5)
    fast = np.array([e.cls in (C_MOTORWAY, C_RAMP) for e in D])[road]
    return {
        'p': q,
        'raw': p,
        'y': y,
        'k': k,
        'i': i,
        'd': d,
        'mid': mid,
        'yaw': facing(-n),
        'high': beside & fast & (on | ~deck),
        'under': beside & fast & deck & ~on,
        'foot': foot,
        'across': across,
        'half': half,
        'edge': np.array([D[r].id for r in road]),
        'deck': on,
        'level': level,
        'hood': np.array(hood.names(p)),
    }


def lamps(K, C, hood, rng, wires, look):
    """wires {edge: class of its overhead wires, from the street table}, look: yaw toward the nearest path -> survey, hydro pole table [x, z, yaw, survey row]"""
    P = survey(K, C, hood)
    n = K.n
    p, k, i = P['p'], P['k'], P['i']
    lit = (k == 0) | (k == 1)
    on = i >= 0
    e = np.where(on, C.e[i], -1)
    name = np.array([n.edges[a].name if a >= 0 else '' for a in e])
    cls = np.where(on, C.cls[i], 99)
    put = lambda t, m, yaw, **o: K.put(t, p[m], yaw[m], road=0.25, wall=0.02, **o)
    # expressways: davits on the parapets or behind the shoulder, on the other side where a ramp joins. Low lamps below
    # the deck
    m = np.flatnonzero(P['high'] & lit)
    d = P['deck'][m]
    for s in (1, -1):
        q = P['foot'][m] + P['across'][m] * (s * (P['half'][m] + np.where(d, 0.3, 1.4)))[:, None]
        a = K.put(
            'lamp_highway',
            q,
            facing(P['foot'][m] - q),
            y=np.where(d, P['level'][m], K.H(*q.T)),
            road=None,
            wall=None,
            free=False,
        )
        m, d = m[~a], d[~a]
    left = ~P['high'] & (k != 2)
    k = np.where(P['under'] & lit, 3, k)
    H = P['hood']
    new = np.isin(H, list(NEW))
    core = np.isin(H, list(CORE_HOODS))
    wire = np.array([wires.get(a, -1) for a in e])
    bare = np.where(wire >= 0, wire < 2, np.array([s.startswith(BARE) for s in name]) | new | core)
    wood = left & on & ~P['mid'] & ~bare & (cls > C_RAMP) & (k != 3) & (k != 1) & (P['d'] < 6)
    gs = C.flank[i]
    key = [
        (s if c_ < C_LOCAL else a) for s, c_, a in zip(name, cls, e)
    ]  # wood poles keep to one side, per street on main roads, per block elsewhere; both sides west of Spadina
    votes = collections.defaultdict(collections.Counter)
    [votes[a].update({g: 1 + (q == 4)}) for a, g, q, w in zip(key, gs, k, wood) if w]
    main = np.array([votes[a].most_common(1)[0][0] == g if a in votes else False for a, g in zip(key, gs)])
    wood &= main | (wire == 3)
    h = np.flatnonzero(wood)
    h = h[~thin(p[h], [(key[a], gs[a]) for a in h], ~lit[h], 14.0)]
    wood[h] = left[h] = False  # the survey counts every stub and brace, a street has a pole every other house
    h = np.flatnonzero(wood)
    q = lit_cell(p[h], lit[h])
    a = K.put('hydro_pole', q, P['yaw'][h], pv=lit[h].astype(int), road=0.12, wall=0.02)
    wood_rows = np.c_[q[a], P['yaw'][h][a], h[a]]
    left &= ~wood
    s = left & P['mid'] & lit
    ax = C.t[i]
    K.put('lamp_cobra_double', p[s], facing(np.c_[-ax[s, 1], ax[s, 0]]), road=None, wall=None)
    left &= ~s
    s = left & (k == 3)
    f = np.array([a.startswith('Palmerston') for a in name])
    globe = s & (f | np.isin(H, ['Downtown Yonge', 'Financial District', 'The Ward', 'Hospital Row']))
    acorn = s & ~globe & np.isin(H, list(LANTERN_HOODS) + ['U of T', 'The Annex', 'St. Lawrence'])
    any_yaw = np.where(on, P['yaw'], look(p))
    put('lamp_globe', globe, any_yaw)
    put('lamp_acorn', acorn, any_yaw)
    put('lamp_ped', s & ~globe & ~acorn, any_yaw)
    left &= ~s
    s = left & lit & on & (cls == C_LOCAL) & (f | np.isin(H, list(LANTERN_HOODS)))
    put('lamp_globe', s & f, P['yaw'])
    put('lamp_acorn', s & ~f, P['yaw'])
    left &= ~s
    b = np.flatnonzero(left & on & (k == 1) & lit)
    o = (2 * (C.u[i[b]] < np.array([K.n.edges[a].length for a in e[b]]) / 2) - 1)[:, None] * C.t[i[b]]
    p[b] += o * 2.4  # signal poles with a lamp: the lamp gets its own pole beside the mast
    s = left & lit
    put('lamp_cobra', s & on, P['yaw'], lanes=False)
    lone = np.flatnonzero(s & ~on)
    left &= ~s
    # lamps away from streets: wood poles in the back lanes, a tall lamp that looks at the nearest drive, low ones
    # along the paths of parks
    D = [e for e in n.edges if C_LOCAL < e.cls <= C_AISLE and not e.deck]
    T = shapely.STRtree([shapely.LineString(e.xz) for e in D])
    (a, j), dist = T.query_nearest(shapely.points(p[lone]), max_distance=13.0, return_distance=True, all_matches=False)
    f = shapely.get_coordinates(
        shapely.line_interpolate_point(
            T.geometries[j], shapely.line_locate_point(T.geometries[j], shapely.points(p[lone[a]]))
        )
    )
    yaw = look(p[lone])
    yaw[a] = facing(f - p[lone[a]])
    lane, drive = np.zeros((2, len(lone)), bool)
    drive[a] = True
    lane[a[(np.array([e.cls for e in D])[j] == C_LANE) & (dist < 6)]] = True
    lane &= ~new[lone] & ~core[lone]
    k_ = lone[lane]
    q = lit_cell(p[k_], np.ones(len(k_), bool))
    w = K.put('hydro_pole', q, yaw[lane], pv=1, road=0.05, wall=0.02, lanes=False)
    P['alley'] = np.c_[q[w], yaw[lane][w]]
    for t, m in (('lamp_cobra', drive & ~lane), ('lamp_ped', ~drive)):
        K.put(t, p[lone[m]], yaw[m], road=0.25, wall=0.02, lanes=False)
    P['rest'] = left & (k == 4) & on
    return P, wood_rows


def fill(K, C, hood, rng, gaps):
    """New streets and gaps of the survey. Streets of the table get their measured spacing on either side, other wide ones 32 m on both sides, side streets 27 m on one side; a stretch counts as dark where the next lamp is further away than 3/4 of that."""
    L = lights(K)
    wide = np.isin(C.cls, (C_PRIMARY, C_SECONDARY))
    one = np.array([hash_u32([e])[0] & 1 for e in range(len(K.n.edges))])[C.e] * 2 - 1
    known = np.isin(C.e, list(gaps))
    gap = np.where(wide, 32.0, np.where(C.sg == one, 27.0, 0))
    k = np.flatnonzero(known)
    gap[k] = [gaps[e][g < 0] for e, g in zip(C.e[k].tolist(), C.sg[k].tolist())]
    gap[C.mid] = 0
    d, j = cKDTree(L).query(C.p, k=8, distance_upper_bound=60.0)
    v = np.r_[L, [[1e9, 1e9]]][j] - C.p[:, None]
    same = np.abs(v[..., 0] * C.n[:, None, 0] + v[..., 1] * C.n[:, None, 1]) < 4.5
    near = np.where(same | ~(known | wide)[:, None], d, np.inf).min(
        1
    )  # on wide streets only lamps of the same side count
    i = C.every(
        (gap > 0) & (near > 0.75 * gap) & (C.end > 5) & (C.end < 1e3) & ~C.drive & ~C.walk & (C.strip > 1),
        np.maximum(gap, 1),
        rng,
    )
    H = np.array(hood.names(C.p[i]))
    t = np.where(
        np.isin(H, list(LANTERN_HOODS)) & (C.cls[i] == C_LOCAL),
        'lamp_acorn',
        np.where(
            np.isin(H, ['Harbourfront', 'East Bayfront', 'Inner Harbour', 'Distillery District'])
            & (C.cls[i] == C_LOCAL),
            'lamp_ped',
            'lamp_cobra',
        ),
    )
    num = 0
    for name in np.unique(t):
        k = i[t == name]
        num += K.put(name, C.p[k] + C.n[k] * 0.65, facing(-C.n[k])).sum()
    return num


# ------------------------------------------------------------------------------------------------ wires
def foot(K, q):
    return np.c_[q[:, 0], K.H(q[:, 0], q[:, 1]), q[:, 1], q[:, 2]]


def hydro_lines(K, C, P, W):
    """Every hydro pole to the next one down the street on the same side, across side streets too."""
    q = W[:, :2]
    i = P['i'][W[:, 3].astype(int)]
    t = ALONG(C.t[i])
    name = np.array([K.n.edges[a].name or str(a) for a in C.e[i]])
    T = cKDTree(q)
    A, B = [], []
    got = set()
    for a, near in enumerate(T.query_ball_point(q, 58.0)):
        c_ = [
            (f, b)
            for b in near
            if b != a
            and name[b] == name[a]
            and (f := float((q[b] - q[a]) @ t[a])) > 9
            and abs(float((q[b, 0] - q[a, 0]) * t[a, 1] - (q[b, 1] - q[a, 1]) * t[a, 0])) < 4 + 0.12 * f
        ]
        if c_:
            b = min(c_)[1]
            A.append(a)
            B.append(b)
    G = foot(K, W)
    K.wire(G[A], G[B], 0)
    num = len(A)
    q, yaw = P['alley'][:, :2], P['alley'][:, 2]
    t = side(yaw) * np.sign(side(yaw) @ (1.0, 0.3))[:, None]
    T = cKDTree(q)
    A, B = [], []
    wall = shapely.STRtree(K.B)  # back lanes: straight on from pole to pole, never through a house
    for a, near in enumerate(T.query_ball_point(q, 52.0)):
        c_ = [
            (f, b)
            for b in near
            if b != a and (f := float((q[b] - q[a]) @ t[a])) > 9 and abs(float(cross(t[a], q[b] - q[a]))) < 5
        ]
        if c_:
            A.append(a)
            B.append(min(c_)[1])
    if A:
        ok = np.ones(len(A), bool)
        ok[wall.query(shapely.linestrings(np.stack([q[A], q[B]], 1)), predicate='intersects')[0]] = False
        G = foot(K, P['alley'])
        A, B = np.array(A)[ok], np.array(B)[ok]
        K.wire(G[A], G[B], 0)
        num += len(A)
    return num


def drops(K, W, rng, B):
    """Service drops to the houses nearest to each hydro pole."""
    ok = (B['height'] < 13) & (B['height'] > 3.5) & (B['cls'] <= 9)
    c_ = np.c_[B['cx'], B['cz']][ok]
    ax, ez = np.c_[B['ax'], B['az']][ok], np.c_[B['ex'], B['ez']][ok]
    y = B['base'][ok] + np.minimum(B['height'][ok] * 0.8, 5.6)
    T = cKDTree(c_)
    A, O = [], []
    G = foot(K, W)
    for a, near in enumerate(T.query_ball_point(W[:, :2], 27.0)):
        if not near:
            continue
        near = np.array(near)
        r = W[a, :2] - c_[near]
        u = np.clip((r * ax[near]).sum(1), -ez[near, 0], ez[near, 0])
        v = np.clip(r[:, 0] * -ax[near, 1] + r[:, 1] * ax[near, 0], -ez[near, 1], ez[near, 1])
        h = c_[near] + ax[near] * u[:, None] + np.c_[-ax[near, 1], ax[near, 0]] * v[:, None]
        d = np.hypot(*(h - W[a, :2]).T)
        for k in np.argsort(d)[: rng.integers(1, 4)]:
            if d[k] > 4:
                A.append(G[a])
                O.append([h[k, 0], y[near[k]], h[k, 1], 0.0])
    if A:
        K.wire(np.array(A), np.array(O), 3)
    return len(A)


def tracks(n):
    """Track middle lines [x, z, y] of the lines in service."""
    Q = [n.tram(i)[:, [0, 2, 1]].astype(float) for i in range(len(n.trk_ptr) - 1)]
    Q = [
        q
        for q in Q
        if len(q) > 1 and shapely.intersects(REGION, l := shapely.LineString(q[:, :2])) and not shapely.within(l, YARD)
    ]
    return Q + bridges(Q)


def contact(K):
    """Contact wire over every track: long straight pieces, short ones in curves, lower under railway bridges."""
    low = shapely.union_all(
        [
            shapely.LineString(q).buffer(7.5)
            for _, t, q, _ in ways('rail')
            if t.get('railway') in ('rail', 'light_rail') and t.get('bridge', 'no') != 'no'
        ]
        or [shapely.Point(1e7, 0)]
    )
    low = shapely.union_all(
        [
            low,
            *(
                shapely.LineString(e.xz).buffer(e.width / 2 + 3)
                for e in K.n.edges
                if e.deck and e.layer > 0 and e.cls in (C_MOTORWAY, C_RAMP)
            ),
        ]
    )
    shapely.prepare(low)
    A = []
    for q in tracks(K.n):
        p = simplify(resample(q, 3.0), 0.1, 32.0)
        under = shapely.contains_xy(low, p[:, 0], p[:, 1])
        y = p[:, 2] + np.where(under, 4.7, 5.5)
        g = np.c_[p[:, 0], y, p[:, 1], np.zeros(len(p))]
        A.append(np.c_[g[:-1], g[1:]])
    A = np.concatenate(A)
    K.wire(A[:, :4], A[:, 4:], 2)
    return A


def spans(K, C, P):
    """Streetcar streets: a wire across the street every 30 m between poles that face each other. Lamps and hydro poles hold it wherever they can, a steel pole joins where one side has none."""
    E = [
        e
        for e in K.n.edges
        if e.cls <= C_LOCAL and not e.deck and any(q[0] == 'T' for sec in e.sections for q in sec['strips'])
    ]
    S = np.concatenate(
        [
            np.c_[q[:, 0], q[:, 2], q[:, 4]]
            for t in ('hydro_pole', 'lamp_cobra', 'lamp_acorn')
            for q in K.rows.get(t, [])
        ]
    )
    r = np.flatnonzero(P['rest'])
    r = r[np.isin(C.e[P['i'][r]], [e.id for e in E])]
    r = r[cKDTree(S[:, :2]).query(P['p'][r])[0] > 9]
    k = K.put('catenary_pole', P['p'][r], P['yaw'][r], road=0.2, wall=0.02)
    S = np.r_[S, np.c_[P['p'][r][k], P['yaw'][r][k]]]
    by = collections.defaultdict(list)
    T = shapely.STRtree(shapely.points(S[:, :2]))
    S = list(S)
    A, B = [], []
    masts = cKDTree(
        np.concatenate(
            [q[:, [0, 2]] for t in ('signal_mast', 'signal_pole') for q in K.rows.get(t, [])] or [np.full((1, 2), 1e9)]
        )
    )
    for e in E:  # the poles on either side of a street, those at its corners too, whichever street they belong to
        l = shapely.LineString(e.xz)
        k = T.query(l, predicate='dwithin', distance=e.width / 2 + 3.2)
        u = shapely.line_locate_point(l, T.geometries[k])
        f, g = (
            shapely.get_coordinates(shapely.line_interpolate_point(l, w)) for w in (np.maximum(u - 0.5, 0), u + 0.5)
        )
        d = cross(unit(g - f).T, (np.array([S[a][:2] for a in k]).reshape(-1, 2) - (f + g) / 2).T)
        for a, v, w in zip(k.tolist(), u.tolist(), d.tolist()):
            if abs(w) > e.width / 2 - 1:
                by[e.id, 1 if w > 0 else -1].append((v, *S[a]))

    def steel(e, sg, u):
        """A new pole of this side as near to station u as there is room, not beside a signal mast."""
        rows = C.rows(e.id)
        rows = rows[
            (C.sg[rows] == sg) & ~C.drive[rows] & ~C.walk[rows] & (C.strip[rows] > 1) & (np.abs(C.u[rows] - u) < 7)
        ]
        for a in rows[np.argsort(np.abs(C.u[rows] - u))]:
            p = C.p[a] + C.n[a] * 0.6
            yaw = float(facing(-C.n[a])[0])
            if masts.query(p)[0] > 4 and K.put('catenary_pole', p, yaw)[0]:
                q = (float(C.u[a]), *p, yaw)
                by[e.id, sg].append(q)
                S.append(np.array(q[1:]))
                return q

    for e in E:
        ta, tb = K.plan.trim.get(e.id, (0.0, 0.0))
        L = e.length - ta - tb
        m = max(1, round(L / 30))
        used = set()
        for u in ta + (np.arange(m) + 0.5) * L / m if L > 8 else ():
            R, Q = ([q for q in by[e.id, g] if abs(q[0] - u) < 25] for g in (1, -1))
            two = min(
                [
                    (abs((a[0] + b[0]) / 2 - u) + abs(a[0] - b[0]), a, b)
                    for a in R
                    for b in Q
                    if abs(a[0] - b[0]) < 13 and min(abs(a[0] - u), abs(b[0] - u)) < 12
                ],
                default=None,
            )
            if two:
                a, b = two[1:]
            else:
                one = min(
                    [(abs(q[0] - u), g, q) for g, o in ((1, R), (-1, Q)) for q in o if abs(q[0] - u) < 12], default=None
                )
                g, a = one[1:] if one else (1, steel(e, 1, u))
                b = a and steel(e, -g, a[0])
            if a and b and (a, b) not in used and math.hypot(a[1] - b[1], a[2] - b[2]) < 46:
                used.add((a, b))
                A.append(a[1:])
                B.append(b[1:])
    # tracks of their own in the middle of a wide street (Spadina, Queens Quay): the poles of both sidewalks hold the
    # wires
    Q = np.array(S)
    T = cKDTree(Q[:, :2])
    roads = shapely.STRtree([shapely.LineString(e.xz).buffer(e.width / 2) for e in E])
    L = [resample(q[:, :2], 30.0) for q in tracks(K.n) if cum(q)[-1] > 40]
    p, t = np.concatenate([(q[1:] + q[:-1]) / 2 for q in L]), np.concatenate([unit(np.diff(q, axis=0)) for q in L])
    own = np.ones(len(p), bool)
    own[roads.query(shapely.points(p), predicate='within')[0]] = False
    held = [np.full(2, 1e9)]
    for o, h in zip(p[own], t[own]):
        if np.hypot(*(np.array(held) - o).T).min() < 20:
            continue  # the other track of the pair has it
        near = np.array(T.query_ball_point(o, 28.0), int)
        d = Q[near, :2] - o
        u, w = d @ h, cross(h, d.T)
        i, j = (np.flatnonzero(m & (np.abs(u) < 14)) for m in (w > 3, w < -3))
        c_ = min(
            (
                (abs(u[a] + u[b]) / 2 + abs(u[a] - u[b]), near[a], near[b])
                for a in i
                for b in j
                if abs(u[a] - u[b]) < 12 and w[a] - w[b] < 44
            ),
            default=None,
        )
        if c_:
            A.append(Q[c_[1]])
            B.append(Q[c_[2]])
            held.append(o)
    # crossings of two lines: the four corner poles hold a web
    X = collections.defaultdict(set)
    [X[int(n_) if (n_ := K.n.node_cluster[v]) >= 0 else -1 - v].add((e.name, v)) for e in E for v in (e.a, e.b)]
    S = np.array(S)
    T = cKDTree(S[:, :2])
    for v in X.values():
        if len({a for a, _ in v}) < 2:
            continue
        c_ = np.mean([K.n.node_pos[b][[0, 2]] for _, b in v], 0)
        near = np.array(T.query_ball_point(c_, 34.0), int)
        if len(near) < 3:
            continue
        d = S[near, :2] - c_
        quad = (d[:, 0] > 0) * 2 + (d[:, 1] > 0)
        r = np.hypot(*d.T)
        pick = {q: near[quad == q][np.argmin(r[quad == q])] for q in range(4) if (quad == q).any()}
        for a, b in ((0, 3), (1, 2), (0, 1), (2, 3), (0, 2), (1, 3)):
            if a in pick and b in pick:
                A.append(S[pick[a]])
                B.append(S[pick[b]])
    A, B = np.array(A), np.array(B)
    ya, yb = facing(B[:, :2] - A[:, :2]), facing(A[:, :2] - B[:, :2])
    K.wire(foot(K, np.c_[A[:, :2], ya]), foot(K, np.c_[B[:, :2], yb]), 1)
    return len(A)


def build(K, C, hood, rng, B, look, say):
    wires, gaps, _ = world_table.along(K.n)
    P, W = lamps(K, C, hood, rng, wires, look)
    say(len(W), 'hydro poles,', len(lights(K)), 'lamps with those on hydro poles')
    say(fill(K, C, hood, rng, gaps), 'lamps added')
    say(
        len(contact(K)),
        'pieces of contact wire,',
        spans(K, C, P),
        'spans,',
        hydro_lines(K, C, P, W),
        'hydro spans,',
        drops(K, W, rng, B),
        'service drops',
    )
    return P
