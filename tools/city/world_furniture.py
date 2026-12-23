"""Street furniture: transit stops, hydrants, seats, bins, bikes, boxes, pay machines, patios, vendors, shop fronts, squares, beaches, marinas and small animals. Used by props.py.
Real positions from OSM first (moved into the furniture strip behind the curb when they are close to a street), the rest by rules a local would accept. Boxes, bins, carts and patios open to the sidewalk, shelters to the road."""

import zlib
from world_place import *
import world_park
from world_curb import anchor
from ground_cover import water
from packing import MATS

SHOPS, TOWERS, PUBLIC = (5, 14), (0, 1, 2, 3, 11, 12, 13, 23), (15, 16, 21, 22, 23)
DOWNTOWN = (
    'Financial District',
    'Downtown Yonge',
    'The Ward',
    'Entertainment District',
    'St. Lawrence',
    'South Core',
    'Harbourfront',
    'Hospital Row',
    'Yorkville',
)
# hot dog carts: x, z of the corner or front where they stand every day (OSM and photographs)
CARTS = (
    (143, 42),
    (-799, 445),
    (-476, -955),
    (44, -94),
    (-493, 64),
    (-40, 700),
    (10, 712),
    (-190, 742),
    (-120, 744),
    (175, -395),
    (195, -430),
    (165, -330),
    (200, -250),
    (-20, 1180),
    (-700, 850),
    (-830, 860),
    (-60, 930),
    (-410, -800),
    (-470, -870),
    (-455, -1000),
    (-50, 40),
    (-140, 38),
    (-170, 440),
    (190, 440),
    (-420, -2010),
    (150, -2030),
    (-600, 735),
    (-250, 1185),
)
CHINATOWN = {
    'Spadina Avenue': (-960, 60),
    'Dundas Street West': (-620, -380),
    'Kensington Avenue': (-900, -350),
    'Augusta Avenue': (-900, -350),
    'Baldwin Street': (-900, -350),
    'Broadview Avenue': (-600, -350),
    'Gerrard Street East': (-1000, -400),
}
PLANTED = (
    'Bloor Street West',
    'Yorkville Avenue',
    'Cumberland Street',
    'King Street West',
    'Queens Quay West',
    'College Street',
    'Danforth Avenue',
    'Yonge Street',
    'Church Street',
)
POSTERS = ('Spadina Avenue', 'College Street', 'Dundas Street West', 'Augusta Avenue', 'Queen Street West')
STEAM = ('Financial District', 'Hospital Row', 'Downtown Yonge', "Queen's Park", 'Entertainment District')
PIGEONS = (
    (215, -365),
    (240, -340),
    (190, -398),
    (-150, 742),
    (-60, 738),
    (-1258, -300),
    (-1262, -560),
    (-1240, -900),
    (-200, -40),
    (-120, -70),
    (-430, 45),
    (610, 740),
    (500, 640),
    (-1258, 60),
    (180, 60),
    (-1896, 50),
    (160, -2010),
    (-900, -390),
    (-1000, -420),
    (-640, 720),
    (60, 900),
    (-300, 905),
    (470, -1980),
    (-1250, -1000),
)
GULLS = (
    (-955, 1445),
    (-930, 1450),
    (835, 1330),
    (860, 1300),
    (-560, 1560),
    (-380, 1590),
    (-170, -50),
    (-100, 1330),
    (-700, 1330),
    (1050, 1240),
    (-2100, 1500),
    (-3500, 1500),
    (300, 1330),
)


def tick(X, name, *a, **o):
    k = X.K.put(name, *a, **o)
    X.tally[name] += int(k.sum())
    return k


def every(X, mask, gap, rng):
    return X.C.every(mask, gap, rng, 0.8)


def at_curb(X, i, back):
    return X.C.p[i] + X.C.n[i] * back


def group(rng, i, lo, hi, step):
    """lo..hi things in a row at every sample of i -> samples repeated, offsets along the curb."""
    m = rng.integers(lo, hi + 1, len(i))
    return np.repeat(i, m), np.concatenate([np.zeros(0), *(np.arange(a) * step for a in m)]), m


def prepare(X):
    """What the rules ask of a curb: shops or towers behind it, which quarter it lies in, on-street parking in front; and where people walk."""
    C, B, g = X.C, X.B, X.g
    X.tally = collections.Counter()
    X.hoods = np.array(X.hood.names(C.p))
    wall = C.p + C.n * np.minimum(C.wall, 9.0)[:, None]
    F = np.c_[B['cx'], B['cz']] + np.c_[B['fx'], B['fz']] * B['ez'][:, None]
    A = np.c_[B['ax'], B['az']]
    live = B['flags'] & 52 == 0

    def beside(m):
        k = np.flatnonzero(m & live)
        s = np.linspace(-1, 1, 9)
        q = (F[k][:, None] + A[k][:, None] * (B['ex'][k][:, None] * s)[:, :, None]).reshape(-1, 2)
        return cKDTree(q).query(wall, distance_upper_bound=4.5)[0] < 9 if len(k) else np.zeros(len(wall), bool)

    X.shop = beside(np.isin(B['cls'], SHOPS) | (B['flags'] & 8 > 0))
    X.tower = beside(np.isin(B['cls'], TOWERS))
    X.house = beside(np.isin(B['cls'], (6, 7, 8, 9, 25, 26)))
    X.front = F
    X.ok = ~C.drive & ~C.walk & ~C.mid & (C.strip > 1) & (C.end > 6) & (C.end < 1e3)
    X.main = (C.cls >= C_PRIMARY) & (C.cls <= C_TERTIARY)
    W = g['walk_pos'][:, [0, 2]].astype(float)[g['walk_ab']]
    X.walks = shapely.linestrings(W)
    X.wtree = shapely.STRtree(X.walks)
    X.down = np.isin(X.hoods, DOWNTOWN)
    X.street = np.array([e.name for e in X.n.edges])[C.e]
    at_, lp = g['lane_pts_at'].astype(int), g['lane_pts'][:, [0, 2]].astype(float)
    X.rows = [lp[at_[j] : at_[j + 1]] for j in np.flatnonzero(g['lane_kind'] == 4)]
    X.parked = cKDTree(np.concatenate([resample(q, 2.0) for q in X.rows])).query(C.p)[0] < 2.6


def look(X, p):
    """Yaw toward the nearest path."""
    q = shapely.points(p)
    k = X.wtree.nearest(q)
    f = (
        shapely.get_coordinates(shapely.line_interpolate_point(X.walks[k], shapely.line_locate_point(X.walks[k], q)))
        - p
    )
    return facing(f)


def snap(X, p, back, reach=4.0):
    """-> positions, yaw toward the people. Things near a street stand at least `back` behind the curb and open to the sidewalk, or to the road when they lean on a wall."""
    p = np.asarray(p, float).reshape(-1, 2).copy()
    i, w = X.C.near(p, 8.0)
    near = (i >= 0) & (w < reach) & (w > -7)
    n = X.C.n[i]
    push = near & (w < back)
    p[push] += n[push] * (back - w[push])[:, None]
    yaw = look(X, p)
    wallside = near & (w > 2.4) & (X.C.wall[i] < w + 1.6)
    yaw[near] = facing(n[near])
    yaw[wallside] = facing(-n[wallside])
    return p, yaw


# ------------------------------------------------------------------------------------------------ real positions
def transit(X, rng):
    """Stop poles whose blade meets the traffic; half of the stops have a shelter behind the pole."""
    g, C = X.g, X.C
    k = np.flatnonzero(g['stop_kind'] <= 1)
    p = g['stop_pos'][k][:, [0, 2]].astype(float)
    f = fwd(g['stop_pos'][k, 3].astype(float))
    d = np.c_[-f[:, 1], f[:, 0]]
    i, _ = C.near(p, 5.0)
    ok = i >= 0
    n = np.where(ok[:, None], C.n[i], -f)
    q = np.where(ok[:, None], C.p[i] + n * 0.6, p)
    tick(
        X,
        'sign_ttc',
        q,
        facing(-d),
        a=g['stop_refs'][k].astype(int),
        b=g['stop_name'][k].astype(int),
        road=0.1,
        wall=0.05,
    )
    want = (g['_stop_shelter'][k] > 0) | (rng.random(len(k)) < 0.42)
    j, _ = C.near(q - d * 3.6, 4.0)
    ok = want & (j >= 0)
    j = np.where(ok, j, 0)
    island = C.mid[j] | (C.strip[j] < 4)
    back = np.where(island, 1.2, 1.95)
    ok &= np.where(island, C.strip[j] >= 2.4, C.wall[j] > 4.7)
    tick(X, 'shelter', (C.p[j] + C.n[j] * back[:, None])[ok], facing(-C.n[j])[ok], road=0.15, wall=0.5)
    X.stops = q


def hydrants(X):
    C = X.C
    P, Y = [], []
    for e, v in world_park.hydrants(X.n, X.plan).items():
        r = C.rows(e)
        for u, sg in v:
            k = r[(C.sg[r] == sg) & ~C.drive[r] & ~C.walk[r]]
            if len(k) and abs(C.u[k] - u).min() < 5:
                j = k[np.argmin(np.abs(C.u[k] - u))]
                P.append(C.p[j] + C.n[j] * 0.7)
                Y.append(facing(-C.n[j])[0])
    tick(X, 'hydrant', P, np.array(Y), road=0.25, wall=0.05)


def crossovers(X):
    """Pedestrian crossovers: a mast with the yellow box on the right-hand curb of either direction, in front of the painted crosswalk; at a corner on the leg of the main street that has one."""
    C, n = X.C, X.n
    P, Y = [], []
    legs = collections.defaultdict(list)
    [
        legs[int(n.node_cluster[v])].append(e)
        for e in n.edges
        if C_RAMP < e.cls <= C_LOCAL
        for v in {e.a, e.b}
        if n.node_cluster[v] >= 0
    ]
    for q in n.signals:
        if q['kind'] != 'crossover' or not X.K.region.contains(shapely.Point(q['x'], q['z'])):
            continue
        if q['edge'] >= 0:
            e, u = n.edges[q['edge']], q['s']
        else:
            E = [e for e in legs[q['cluster']] if e.name == q['main']] or legs[q['cluster']]
            best = min(
                (
                    (x['kind'] == 'none', math.hypot(*(at(e.xz, [x['u']])[0] - (q['x'], q['z']))), i, x['u'])
                    for i, e in enumerate(E)
                    for x in X.plan.cross.get(e.id, ())
                ),
                default=None,
            )
            if best is None or best[1] > 30:
                continue
            e, u = E[best[2]], best[3]
        r = C.rows(e.id)
        for d in (1,) if e.oneway else (1, -1):
            k = r[(C.sg[r] == d) & ~C.walk[r]]
            if len(k):
                j = k[np.argmin(np.abs(C.u[k] - (u - d * 3.2)))]
                P.append(C.p[j] + C.n[j] * 0.75)
                Y.append(facing(-C.n[j])[0])
    tick(X, 'crossover', P, np.array(Y), road=0.15, wall=0.05)


def mapped(X, rng):
    """Everything OSM knows the place of."""
    K, C = X.K, X.C
    inside = lambda v: (lambda p: p[shapely.contains_xy(K.region, *p.T)])(
        np.array([q[1:] for q in v], float).reshape(-1, 2)
    )
    for name, kinds, back, each in (
        ('mailbox', ('post_box',), 0.75, 1),
        ('relay_box', ('letter_box',), 0.75, 1),
        ('phone_booth', ('telephone',), 0.8, 3),
        ('pay_station', ('parking_tickets',), 0.5, 1),
        ('news_box', ('newspapers',), 0.7, 1),
        ('bin', ('waste_basket', 'recycling'), 0.75, 1),
    ):
        p, y = snap(X, inside(X.nodes(*kinds))[::each], back)
        tick(X, name, p, y)  # of the phone booths on the map one in three is still there
    p = inside(X.nodes('bollard'))
    tick(X, 'bollard', p, look(X, p), road=0.05)
    ring, yaw = [], []
    for t, x, z in X.nodes('bicycle_parking'):  # rings and stands in a row along the curb or beside a building
        if (
            t.get('covered') == 'yes'
            or t.get('indoor') == 'yes'
            or t.get('bicycle_parking') in ('building', 'shed', 'lockers')
        ):
            continue
        c_ = int(t['capacity']) if t.get('capacity', '').isdigit() else 2
        m = min(8, max(1, (c_ + 1) // 2))
        q, _ = snap(X, [(x, z)], 0.7, 3.0)
        i, _ = C.near(q, 5.0)
        a = float(facing(-C.n[i])[0]) if i[0] >= 0 else float(look(X, q)[0])
        o = side(np.array([a]))[0]
        for k in range(m):
            ring.append(q[0] + o * (k - (m - 1) / 2) * 1.55)
            yaw.append(a)
    ring, yaw = np.array(ring), np.array(yaw)
    k = tick(X, 'bike_ring', ring, yaw, road=0.25, wall=0.2)
    bikes(X, ring[k], yaw[k], rng, 0.52)
    v = X.nodes('bench')
    a = np.array([float(t['direction']) if t.get('direction', '').isdigit() else np.nan for t, *_ in v])
    q, y = snap(X, np.array([w[1:] for w in v]), 0.9)
    north = np.array(ll2w(np.array([43.65, 43.651]), np.array([-79.38, -79.38]))).T
    north = unit(north[1] - north[0])
    r = np.radians(np.nan_to_num(a))
    y = np.where(np.isnan(a), y, facing(north * np.cos(r)[:, None] + rot(north) * np.sin(r)[:, None]))
    tick(X, 'bench', q, y, road=0.15, wall=0.05)
    p = inside(X.nodes('picnic_table'))
    tick(X, 'picnic_table', p, look(X, p) + math.pi / 2, wall=0.3)
    p = inside(X.nodes('fountain'))
    tick(X, 'fountain', p, rng.uniform(-3, 3, len(p)), road=1.0, wall=0.6)
    p = inside(
        [q for q in X.nodes('artwork') if q[0].get('artwork_type') in ('statue', 'bust', 'sculpture')]
        + X.nodes('monument')
    )
    tick(X, 'statue', p, look(X, p), road=0.3, wall=0.4)
    p, y = snap(
        X,
        inside(
            [q for q in X.nodes('information') if q[0].get('information') in ('map', 'board', 'stele', 'guidepost')]
        ),
        0.65,
    )
    tick(X, 'pylon_to360', p, y + math.pi / 2)


def bikes(X, p, yaw, rng, share):
    """Locked beside their ring, parallel to it."""
    for s in (1, -1):
        k = rng.random(len(p)) < share * (1 if s > 0 else 0.45)
        flip = np.where(rng.random(len(p)) < 0.5, math.pi, 0)
        q = p + fwd(yaw) * (0.3 * s) + side(yaw) * rng.normal(0, 0.08, (len(p), 1))
        tick(X, 'bike_parked', q[k], (yaw + flip + rng.normal(0, 0.06, len(p)))[k], road=0.0, wall=0.02, free=False)


def rentals(X):
    """Bike share docks that do not stand on the pavement: behind the curb, wherever nine metres are free near the mapped point."""
    C = X.C
    P = np.array([q[1:] for q in X.nodes('bicycle_rental')], float)
    P = P[shapely.contains_xy(X.K.region, *P.T)]
    used = np.array([anchor(X.n, X.plan, q)[0] for q in X.uses.things if q['what'] == 'bikes']).reshape(-1, 2)
    for p in P:
        if len(used) and np.hypot(*(used - p).T).min() < 30:
            continue
        i = np.array(C.tree.query_ball_point(p, 34.0), int)
        i = i[X.ok[i] & (C.wall[i] > 4.0) & (C.end[i] > 9)]
        for j in i[np.argsort(np.hypot(*(C.p[i] - p).T))][::2][:14]:
            if tick(
                X, 'bikeshare_station', C.p[j] + C.n[j] * np.clip(C.wall[j] - 3.0, 2.15, 3.2), facing(-C.n[j]), wall=0.5
            )[0]:
                break
        else:
            tick(X, 'bikeshare_station', p, look(X, p[None]), wall=0.5)


# ------------------------------------------------------------------------------------------------ rules
def vendors(X, rng):
    """Patios, food trucks and docks in the curb lane, hot dog carts, fruit stands in the two Chinatowns and Kensington."""
    C, B = X.C, X.B
    for q in X.uses.things:
        if q['what'] in ('patio', 'truck', 'bikes'):
            name, inset, out = {
                'patio': ('patio', 1.22, 1),
                'truck': ('food_truck', 1.5, 1),
                'bikes': ('bikeshare_station', 0.4, -1),
            }[q['what']]
            p, n, _ = anchor(X.n, X.plan, q, inset)
            tick(X, name, p, facing(n * out), road=None, wall=None, path=1.05)
    for p in np.array(CARTS, float):
        i = np.array(C.tree.query_ball_point(p, 38.0), int)
        i = i[X.ok[i] & (C.wall[i] > 5.2)]
        for j in i[np.argsort(np.hypot(*(C.p[i] - p).T))][::2][:16]:
            if tick(X, 'hotdog_cart', C.p[j] + C.n[j] * 1.85, facing(C.n[j]), wall=1.2)[0]:
                e = C.p[j] + C.n[j] * 0.5
                tick(X, 'cone', [e + C.t[j] * 2.0, e - C.t[j] * 2.0], 0.0)
                break
    f, A = np.c_[B['fx'], B['fz']].astype(float), np.c_[B['ax'], B['az']].astype(float)
    k = np.flatnonzero(np.isin(B['cls'], (5, 6, 10, 14, 26)) & (B['flags'] & 36 == 0))
    i, _ = C.near(X.front[k] + f[k] * 2.0, 9.0)
    z = X.front[k][:, 1]
    on = i >= 0
    m = on & X.shop[i] & (rng.random(len(k)) < 0.012)
    for s, (z0, z1) in CHINATOWN.items():
        m |= on & (X.street[i] == s) & (z > z0) & (z < z1) & (rng.random(len(k)) < 0.2)
    k = k[m]
    o = np.sign(rng.random(len(k)) - 0.5) * np.maximum(B['ex'][k] - 1.5, 0) * 0.7
    tick(
        X,
        'fruit_stand',
        X.front[k] + f[k] * 0.8 + A[k] * o[:, None],
        facing(f[k]),
        road=1.5,
        wall=None,
        room=[(-0.8, 0.1, 0.5), (0, 0.1, 0.5), (0.8, 0.1, 0.5)],
    )


def sidewalks(X, rng):
    """The rest of a main street: bins at corners and stops, rings and boards at shops, pay machines at paid parking, letter and news boxes at corners, planters at towers, pillars and pylons downtown."""
    C, K = X.C, X.K
    far = lambda name: cKDTree(
        np.concatenate([np.full((1, 2), 1e6), *(q[:, [0, 2]] for q in K.rows.get(name, []))])
    ).query(C.p)[0]
    busy = X.main | X.shop
    lit = np.array([X.n.node_signal[e.a] >= 0 or X.n.node_signal[e.b] >= 0 for e in X.n.edges])[C.e]
    corner = X.ok & X.main & lit & (C.end > 7) & (C.end < 13)
    some = lambda i, share: i[rng.random(len(i)) < share]
    row = lambda name, i, back, y, **o: tick(X, name, at_curb(X, i, back), y, **o)
    i = some(every(X, corner & (far('bin') > 16), 30.0, rng), 0.55)
    row('bin', i, 0.8, facing(C.n[i]))
    j, _ = C.near(X.stops, 6.0)
    own = lambda a: (r := C.rows(C.e[a]))[C.sg[r] == C.sg[a]]
    j = np.array([(r := own(a))[np.argmin(np.abs(C.u[r] - C.u[a] - 3.2))] for a in j[j >= 0]], int)
    j = j[(far('bin')[j] > 14) & X.ok[j]]
    row('bin', j, 0.8, facing(C.n[j]))
    i = every(X, X.ok & busy & (far('bin') > 42), 78.0, rng)
    row('bin', i, 0.8, facing(C.n[i]))
    i = every(X, X.ok & X.shop & X.main & (far('bike_ring') > 9), 25.0, rng)
    r, o, _ = group(rng, i, 1, 3, 1.6)
    q = at_curb(X, r, 0.7) + C.t[r] * o[:, None]
    y = facing(-C.n[r])
    k = tick(X, 'bike_ring', q, y, road=0.25, wall=1.2)
    bikes(X, q[k], y[k], rng, 0.5)
    i = every(X, X.ok & X.parked & (busy | X.down) & (far('pay_station') > 45), 72.0, rng)
    row('pay_station', i, 0.55, facing(C.n[i]))
    i = some(every(X, X.ok & X.main & (far('mailbox') > 170) & (C.end < 26), 330.0, rng), 0.5)
    row('mailbox', i, 0.75, facing(C.n[i]))
    i = some(i, 0.4)
    tick(X, 'relay_box', at_curb(X, i, 0.75) + C.t[i] * 1.3, facing(C.n[i]))
    i = some(every(X, corner & X.shop & (far('news_box') > 60), 70.0, rng), 0.4)
    row('news_box', i, 0.7, facing(C.n[i]))
    s = X.g['stop_pos'][X.g['stop_kind'] == 2][:, [0, 2]].astype(float)
    p, y = snap(X, s + rng.normal(0, 3.0, s.shape), 0.7)
    tick(X, 'news_box', p, y, wall=0.3)
    i = some(every(X, X.ok & X.shop & (C.wall > 2.8) & (C.wall < 9), 21.0, rng), 0.7)
    tick(
        X,
        'sandwich_board',
        C.p[i] + C.n[i] * (C.wall[i] - 0.7)[:, None],
        facing(C.t[i]) + math.pi * (rng.random(len(i)) < 0.5),
        wall=0.1,
    )
    i = every(X, X.ok & X.main & (C.wall > 4.0) & (far('bench') > 45), 115.0, rng)
    row('bench', i, 1.05, facing(C.n[i] * np.where(rng.random(len(i)) < 0.7, 1, -1)[:, None]))
    i = some(every(X, X.ok & X.tower & X.down & (C.wall > 6.0) & X.main, 30.0, rng), 0.5)
    r, o, _ = group(rng, i, 2, 3, 2.3)
    tick(X, 'planter', at_curb(X, r, 1.25) + C.t[r] * o[:, None], facing(-C.n[r]))
    i = some(every(X, X.ok & np.isin(X.street, PLANTED) & (C.wall > 3.6) & (far('planter') > 9), 34.0, rng), 0.6)
    row('planter', i, 0.95, facing(-C.n[i]))
    i = every(X, X.ok & X.down & X.main & (C.wall > 4.5) & (C.end < 45) & (far('pylon_to360') > 120), 210.0, rng)
    row('pylon_to360', i, 0.7, facing(C.t[i]))
    i = every(X, X.ok & X.down & X.main & (C.wall > 4.8) & (C.end > 14), 190.0, rng)
    row('info_pillar', i, 1.0, facing(C.t[i]))
    i = every(X, X.ok & np.isin(X.street, POSTERS) & X.shop & (C.wall > 3.5) & (C.end < 30), 420.0, rng)
    row('poster_column', i, 1.0, 0.0)
    i = every(
        X, X.ok & X.shop & (C.wall > 2.4) & (np.array([zlib.crc32(a.encode()) % 3 for a in X.street]) == 0), 38.0, rng
    )
    row('bags', i, 0.65, facing(C.n[i]), road=0.05)  # one street in three has its collection tonight
    i = some(every(X, X.ok & X.tower & ~X.main & (C.wall > 5.0) & ~X.down, 120.0, rng), 0.5)
    tick(X, 'hydro_box', C.p[i] + C.n[i] * (C.wall[i] - 1.3)[:, None], facing(-C.n[i]))
    i = every(X, np.isin(X.hoods, STEAM) & X.main & (C.end > 12), 170.0, rng)
    tick(
        X,
        'steam_vent',
        C.p[i] - C.n[i] * rng.uniform(1.6, 4.4, (len(i), 1)),
        facing(C.t[i]),
        road=None,
        wall=None,
        free=False,
        path=None,
    )  # covers in the street above the district heating


def lanes(X, rng):
    """Collection day: carts at the curb of one residential street in five, elsewhere beside the garages in the back lane; raccoons where the carts are."""
    C, B = X.C, X.B
    i = every(X, X.ok & X.house & ~X.main & (hash2(C.e, np.full(len(C.e), 9)) % 5 == 0), 7.5, rng)
    tick(X, 'bin_res', at_curb(X, i, 0.6), facing(-C.n[i]) + rng.normal(0, 0.25, len(i)), wall=0.4)
    f, A = np.c_[B['fx'], B['fz']].astype(float), np.c_[B['ax'], B['az']].astype(float)
    k = np.flatnonzero((B['cls'] == 19) & (rng.random(len(B['cls'])) < 0.4))
    s = np.sign(rng.random(len(k)) - 0.5)
    p = X.front[k] + f[k] * 0.5 + A[k] * (s * np.maximum(B['ex'][k] - 0.5, 0.3))[:, None]
    m = tick(X, 'bin_res', p, facing(f[k]) + rng.normal(0, 0.15, len(k)), road=0.3, wall=None, lanes=False)
    p, f = p[m], f[k][m]
    r = rng.permutation(len(p))
    a, b = r[:110], r[110:190]
    tick(X, 'raccoon', p[a] + f[a] * 1.1, rng.uniform(-3, 3, len(a)), road=None, wall=0.1, free=False, path=None)
    tick(X, 'bags', p[b] + f[b] * 0.3 + 1.0, rng.uniform(-3, 3, len(b)), wall=None, road=0.5, lanes=False)


def squares(X, rng):
    """Playgrounds, flags, beaches with their chairs, marinas and the island ferry."""
    K, B = X.K, X.B
    tags, G = X.land
    for t, g in zip(tags, G):
        if (
            t.get('leisure') == 'playground'
            and g.intersects(REGION)
            and not tick(X, 'playground', g.centroid.coords[0], rng.uniform(-3, 3), road=0.8, wall=0.8)[0]
        ):
            tick(X, 'playground', g.representative_point().coords[0], rng.uniform(-3, 3), road=0.8, wall=0.8)
    f, A = np.c_[B['fx'], B['fz']].astype(float), np.c_[B['ax'], B['az']].astype(float)
    k = np.flatnonzero(np.isin(B['cls'], PUBLIC) & (B['flags'] & 36 == 0) & (B['ex'] > 7))
    k = k[rng.random(len(k)) < 0.62]
    o = np.sign(rng.random(len(k)) - 0.5) * np.minimum(B['ex'][k] * 0.6, 9)
    tick(X, 'flag_pole', X.front[k] + f[k] * 2.4 + A[k] * o[:, None], facing(f[k]), wall=0.6)
    for t, g in zip(tags, G):  # umbrellas on the sand, two chairs under each, turned to the lake
        if t.get('name') not in ('Sugar Beach', 'HTO Beach'):
            continue
        x0, z0, x1, z1 = g.bounds
        x, z = np.meshgrid(np.arange(x0, x1, 4.8), np.arange(z0, z1, 4.2))
        x[1::2] += 2.4
        p = np.c_[x.ravel(), z.ravel()] + rng.normal(0, 0.35, (x.size, 2))
        p = p[shapely.contains_xy(g.buffer(-1.6), *p.T)]
        p = p[X.ground(p) == MATS['sand']]
        p = p[tick(X, 'umbrella_beach', p, 0.0, room=[(0, 0, 0.3)])]
        for s in (-0.95, 0.95):
            tick(X, 'muskoka_chair', p + (s, 0.9), math.pi + rng.normal(0, 0.35, len(p)), room=[(0, 0, 0.45)])
    lake = shapely.union_all([g for g, kind, *_ in water(None) if kind <= 1 and g.intersects(REGION)])
    shapely.prepare(lake)
    jetty = [
        q
        for _, t, q, _ in ways('land')
        if t.get('man_made') == 'pier' and len(q) < 14 and REGION.intersects(shapely.LineString(q))
    ]
    walls = shapely.union_all([shapely.LineString(q).buffer(1.1) for q in jetty])
    for q in jetty:  # sail boats on both sides, bow or stern to the jetty
        for a, b in zip(q[:-1], q[1:]):
            L = math.hypot(*(b - a))
            t = (b - a) / max(L, 1e-6)
            for s in (1, -1) if L > 9 else ():
                u = np.arange(2.6, L - 2, 4.3)
                u = u[rng.random(len(u)) < 0.74]
                o = rot(t) * s
                p = a + t * u[:, None] + o * 6.2
                p = p[
                    shapely.contains_xy(lake, *p.T)
                    & shapely.contains_xy(lake, *(p + o * 4.4).T)
                    & (shapely.distance(walls, shapely.points(p)) > 1.8)
                ]
                tick(
                    X,
                    'boat',
                    p,
                    facing(np.tile(o, (len(p), 1))) + math.pi * (rng.random(len(p)) < 0.3),
                    y=np.full(len(p), LAKE_Y),
                    road=None,
                    wall=None,
                    room=[(0, w, 1.6) for w in (-3, -1, 1, 3)],
                )
    tick(X, 'ferry', (104, 1472), 0.0, y=LAKE_Y, road=None, wall=None, free=False)


def life(X, rng):
    """Birds on the squares and piers, squirrels under the big trees of the parks. After the trees."""
    C = X.C
    good = np.flatnonzero(X.ok & (C.wall > 4.0))
    p = np.array(PIGEONS, float)
    d, i = cKDTree(C.p[good]).query(p)
    i = good[i]
    near = d < 16
    p[near] = (C.p[i] + C.n[i] * rng.uniform(1.6, 2.6, (len(p), 1)))[near]
    tick(X, 'pigeons', p, rng.uniform(-3, 3, len(p)), road=0.4, wall=0.4)
    p = np.array(GULLS, float)
    tick(X, 'gull', p + rng.normal(0, 2, p.shape), rng.uniform(-3, 3, len(p)), road=0.4, wall=0.4)
    T = np.concatenate(X.K.trees)
    big = T[(T[:, 3] > 9) & (T[:, 4] > 2.5)][:, [0, 2]]
    i, w = X.C.near(big, 14.0)
    park = big[(i < 0) | (w > 9)]
    q = park[rng.permutation(len(park))[:420]]
    q = q + rng.uniform(-2.5, 2.5, q.shape)
    q = q[np.isin(X.ground(q), X.SOFT)]
    tick(X, 'squirrel', q, rng.uniform(-3, 3, len(q)), wall=0.5, free=False)


def build(X, rng, say):
    transit(X, rng)
    hydrants(X)
    crossovers(X)
    mapped(X, rng)
    rentals(X)
    vendors(X, rng)
    say('stops, OSM furniture, vendors')
    sidewalks(X, rng)
    lanes(X, rng)
    squares(X, rng)
    say(dict(X.tally))
