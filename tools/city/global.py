"""Everything of global.pack that does not move: coarse terrain with land classes, neighbourhoods, minimap shapes. Also finds the places (pois), which pack_city.py does last because they stand on lanes.
global.py       net + terrain + ground tiles + OSM -> .cache/stage/world/global.npz + global.json      about 40 s"""

import re, time
from world_common import *
from world_places import PLACES
from packing import Strings, csr
from ground_cover import areas, land_kind, water
from terrain import Field, dem

STEP = 8.0
UNIT = 0.25  # metres per grid step of H, metres per minimap unit
WATER, LAWN, ROAD, PAVED, ROOF, RAIL, TREES, SAND = range(8)  # landcls


# ------------------------------------------------------------------------------------------------ land
def land():
    """Natural surfaces of the region from OSM, moved like the streets: (tags, polygons)."""
    from net import Warp

    return areas('land', Warp.load())


def grid():
    T = tiles_of(REGION)
    x, z = np.array(T).T
    x0, z0, x1, z1 = (x.min() - 1) * TILE, (z.min() - 1) * TILE, (x.max() + 2) * TILE, (z.max() + 2) * TILE
    return x0, z0, int((x1 - x0) / STEP) + 1, int((z1 - z0) / STEP) + 1


def paint(img, polys, value, points):
    """Cells whose centre lies in a polygon."""
    if len(polys):
        i, _ = shapely.STRtree(polys).query(points, predicate='intersects')
        img.ravel()[i] = value


def terrain(n, tags, g, wet, drape):
    """H and landcls on the 8 m grid. The finished ground tiles decide where they exist, open data elsewhere."""
    x0, z0, w, h = grid()
    X, Z = np.meshgrid(x0 + np.arange(w) * STEP, z0 + np.arange(h) * STEP)
    F = Field.load()
    D = dem()
    H = D(X, Z)
    fx1, fz1 = F.x0 + (F.h.shape[1] - 1) * F.step, F.z0 + (F.h.shape[0] - 1) * F.step
    edge = np.minimum.reduce([X - F.x0, fx1 - X, Z - F.z0, fz1 - Z])
    m = edge >= 0
    t = ease(edge[m] / 200)
    H[m] = F(X[m], Z[m]) * t + H[m] * (1 - t)
    C = np.full((h, w), PAVED, np.uint8)
    K = np.array([land_kind(q) or '' for q in tags])
    pts = shapely.points(X.ravel(), Z.ravel())
    lake = np.zeros((h, w), np.uint8)
    paint(lake, np.array([p for p, k in wet if k < 3], dtype=object), 1, pts)
    tracks = shapely.buffer(
        np.array(
            [shapely.LineString(n.rail(i)[:, [0, 2]]) for i in range(len(n.rail_ptr) - 1) if n.rail_layer[i] >= 0],
            dtype=object,
        ),
        4.0,
    )
    for v, q in (
        (LAWN, g[K == 'grass']),
        (SAND, g[K == 'sand']),
        (TREES, g[[t.get('natural') == 'wood' for t in tags]]),
        (RAIL, tracks),
        (ROOF, footprints()[0]),
    ):
        paint(C, q, v, pts)
    edge_ = (X > 3200) | (X < -4480) | (Z > 2372)
    lake[edge_ & (H < LAKE_Y + 0.35)] = 1
    C[lake > 0] = WATER
    y, mat, cls, deck = drape.look(X.ravel(), Z.ravel(), H.ravel(), 4.0)
    k = np.isfinite(y).reshape(h, w)
    y, mat, cls = (q.reshape(h, w) for q in (y, mat, cls))
    name = np.array([q['name'] for q in json.load(open(f'{ROOT}/data/materials.json'))['materials']])[mat]
    G = np.where(cls < 9, ROAD, PAVED)
    G[np.isin(name, ('grass', 'grass_long', 'meadow', 'soil', 'leaves'))] = LAWN
    G[name == 'sand'] = SAND
    G[name == 'ballast'] = RAIL
    keep = np.isin(C, (ROOF, TREES, RAIL)) & (cls >= 9)
    C[k & ~keep] = G[k & ~keep]
    H[k] = y[k]
    H[C == WATER] = LAKE_Y - 3
    return H.astype(np.float32), C, dict(x0=x0, z0=z0, step=STEP, w=w, h=h)


# ------------------------------------------------------------------------------------------------ neighbourhoods
SMALL = (
    "Queen's Park",
    'Queen West',
    'Ossington',
    'Mirvish Village',
    'Graffiti Alley',
)  # drawn on top of the larger ones


def hoods():
    """Neighbourhood polygons of the mission writers, made into a partition of the play area: small ones cut out of large ones, gaps to the nearest, open water to the harbour."""
    J = json.load(open(f'{ROOT}/data/missions/hoods.json'))
    names = [q['name'] for q in J]
    P = [shapely.make_valid(shapely.Polygon(np.array(q['poly']).reshape(-1, 2))) for q in J]
    order = sorted(range(len(J)), key=lambda i: (names[i] not in SMALL, P[i].area))
    taken = shapely.Polygon()
    out = {}
    for i in order:
        out[names[i]] = [P[i].intersection(REGION).difference(taken)]
        taken = shapely.union(taken, P[i])
    harbour = box(-300, 1390, 2300, 2040).difference(taken)
    out['Inner Harbour'] = [harbour]
    for g in shapely.get_parts(REGION.difference(taken).difference(harbour.buffer(0.01))):
        if g.area > 1:
            out[
                min(
                    (n for n in names),
                    key=lambda n: (
                        shapely.union_all(out[n]).distance(g)
                        - 0.001 * shapely.union_all(out[n]).buffer(1).intersection(g).area
                    ),
                )
            ].append(g)
    R = []
    for n in [*names, 'Inner Harbour']:
        for p in sorted(shapely.get_parts(shapely.union_all(out[n], grid_size=0.01)), key=lambda p: -p.area):
            if p.geom_type == 'Polygon' and p.area > 400:
                R += [(n, q) for q in whole(p)]
    return R


def whole(p):
    """A polygon with holes -> pieces without, because rings are all the format knows."""
    if not p.interiors:
        return [p]
    x0, z0, x1, z1 = p.bounds
    m = shapely.centroid(shapely.Polygon(p.interiors[0]))
    parts = (shapely.clip_by_rect(p, x0, z0, m.x, z1), shapely.clip_by_rect(p, m.x, z0, x1, z1))
    return [r for q in parts for g in shapely.get_parts(q) if g.geom_type == 'Polygon' and g.area > 1 for r in whole(g)]


class Hoods:
    def __init__(s, R):
        s.R, s.tree = R, shapely.STRtree([p for _, p in R])

    def __call__(s, xz):
        xz = np.atleast_2d(xz)
        i, d = s.tree.query_nearest(shapely.points(xz), return_distance=True, all_matches=False)
        return i[1]

    def name(s, xz):
        return s.R[int(s(xz)[0])][0]

    def names(s, xz):
        return [s.R[i][0] for i in s(xz)]


# ------------------------------------------------------------------------------------------------ places
slug = lambda t: re.sub('[^a-z0-9]+', '-', t.lower().replace("'", '').replace('.', '')).strip('-')


class Curb:
    """Finds where to stop the car for a place: on a street lane, near the curb, clear of the corners."""

    def __init__(s, g, strings):
        s.g, s.at = g, g['lane_pts_at'].astype(int)
        e = g['lane_edge']
        ok = (e >= 0) & np.isin(g['lane_kind'], (0, 2)) & (g['edge_flags'][np.maximum(e, 0)] & 128 == 0)
        r = g['lane_side'][:, 1]
        inner = (r >= 0) & np.isin(g['lane_kind'][np.maximum(r, 0)], (0, 2))
        s.lanes = np.flatnonzero(ok)
        s.inner = inner[s.lanes]
        s.lines = [g['lane_pts'][s.at[i] : s.at[i + 1]].astype(float) for i in s.lanes]
        s.L = np.array([seg_len(p[:, [0, 2]]).sum() for p in s.lines])
        s.geo = np.array([shapely.LineString(p[:, [0, 2]]) for p in s.lines], dtype=object)
        s.tree = shapely.STRtree(s.geo)
        s.name = [strings[g['edge_name'][i]] for i in e[s.lanes]]
        s.cls = g['edge_cls'][e[s.lanes]]

    def __call__(s, x, z, roads=(), dir=None, reach=260.0):
        P = shapely.Point(x, z)
        best = None
        for i in s.tree.query(P, predicate='dwithin', distance=reach):
            L = s.L[i]
            m = min(14.0, L * 0.4)
            u = float(np.clip(s.geo[i].project(P), m, L - m))
            q = shapely.get_coordinates(s.geo[i].interpolate([max(u - 0.5, 0), u, min(u + 0.5, L)]))
            d = q[2] - q[0]
            f = unit(d)
            far = math.hypot(*(q[1] - (x, z)))
            if L < 9 or dir and f @ {'N': (0, -1), 'S': (0, 1), 'E': (1, 0), 'W': (-1, 0)}[dir] < 0.7:
                continue
            side = float(rot(f) @ ((x, z) - q[1]))
            rank = (
                roads.index(s.name[i])
                if s.name[i] in roads
                else len(roads) + (s.cls[i] >= C_LANE) + (s.cls[i] <= C_RAMP) * 2
            )
            cost = far + 45 * rank + 6 * s.inner[i] + (9 if side < 0 else 0) + (12 if L < 25 else 0)
            if best is None or cost < best[0]:
                best = cost, i, u, yaw_of(f), q[1]
        if best is None:
            return None
        _, i, u, yaw, q = best
        p = s.lines[i]
        S = cum(p[:, [0, 2]])
        return dict(
            pos=[float(q[0]), float(np.interp(u, S, p[:, 1])), float(q[1])],
            yaw=round(yaw, 4),
            road=s.name[i],
            lane=int(s.lanes[i]),
            at=(q[0] - x, q[1] - z),
        )


def pois(g, strings, H):
    """Every place of world_places.py, the stations, the middle of every neighbourhood and the places of the missions, each with a spot on a street lane. g = arrays of global.pack, H = Hoods."""
    curb = Curb(g, strings)
    M = json.load(open(f'{ROOT}/data/missions/places.json'))
    out, lost = {}, []

    def add(id_, name, kind, x, z, roads=(), dir=None, reach=420.0):
        q = curb(x, z, list(roads), dir, reach)
        if q is None:
            lost.append(id_)
            return
        far = math.hypot(*q.pop('at'))
        q.pop('lane')
        out[id_] = dict(
            id=id_,
            name=name,
            kind=kind,
            pos=[round(v, 2) for v in q['pos']],
            yaw=q['yaw'],
            road=q['road'],
            hood=H.name(q['pos'][::2]),
        )
        far > 150 and print('  far from its street:', id_, round(far), 'm', q['road'])

    for l in PLACES.strip().split('\n'):
        i, name, kind, p, roads = (q.strip() for q in l.split('|'))
        add(i, name, kind, *map(float, p.split(',')), [q.strip() for q in roads.split(',') if q.strip()])
    for e in osm('nodes'):
        t = e.get('tags', {})
        n = t.get('name', '')
        if t.get('railway') != 'station' or not (
            t.get('station') == 'subway' or t.get('network') == 'GO Transit' or 'Union Station' in n
        ):
            continue
        x, z = osm_xz(np.array([[e['lat'], e['lon']]]))[0]
        big = 'Union' in n
        i = 'union-station' if big else slug(n) + '-station'
        if REGION.buffer(60).contains(shapely.Point(x, z)) and i not in out:
            add(
                i,
                'Union Station' if big else n + (' GO' if t.get('network') == 'GO Transit' else '') + ' Station',
                'station',
                *((-160, 752) if big else (x, z)),
                ['Front Street West'] if big else [],
            )
    add('ferry-dock', 'Island Ferry Terminal', 'station', 100, 1440)
    for i, (n, p) in enumerate(H.R):
        if (
            n not in {q['name'] for q in out.values() if q['kind'] == 'hood'}
            and n not in ('Inner Harbour', 'Toronto Islands')
            and p.area > 1.5e4
        ):
            c_ = shapely.centroid(p)
            c_ = c_ if p.contains(c_) else p.representative_point()
            add('hood-' + slug(n), n, 'hood', c_.x, c_.y)
    for i, q in M.items():
        if i not in out and REGION.contains(shapely.Point(q['x'], q['z'])):
            add(i, q['name'], 'mission', q['x'], q['z'], list(dict.fromkeys(q.get('roads', ()))), q.get('dir'), 160.0)
    lost and print('  no street near', lost)
    return list(out.values())


# ------------------------------------------------------------------------------------------------ minimap
def minimap(n, tags, g, wet):
    B = box(*np.array(REGION.bounds) + (-200, -200, 200, 200))
    ring = lambda r: np.round(np.array(r.coords)[:-1] / UNIT).astype(np.int16)
    A = {}
    f = f'{STAGE}/bld/plan.pkl'
    feet = (
        np.array([u['foot'] for u in pickle.load(open(f, 'rb'))], dtype=object)
        if os.path.exists(f)
        else footprints()[0]
    )
    feet = shapely.simplify(feet, 0.7)
    rows = [
        ring(max(shapely.get_parts(p), key=lambda q: q.area).exterior)
        for p in feet[shapely.area(feet) > 28]
        if not p.is_empty
    ]
    A['mapb_at'], A['mapb'] = csr([r for r in rows if len(r) > 2], np.int16, 2)
    T = lambda f: g[[i for i, t in enumerate(tags) if f(t)]]
    rail = shapely.union_all(
        shapely.buffer(
            np.array(
                [shapely.LineString(n.rail(i)[:, [0, 2]]) for i in range(len(n.rail_ptr) - 1) if n.rail_layer[i] >= 0],
                dtype=object,
            ),
            5.0,
        )
    )
    water_ = shapely.union_all([p for p, k in wet if k < 3])
    areas_ = [
        (0, water_, 1.2, 150),
        (
            1,
            shapely.union_all(
                T(
                    lambda t: (
                        t.get('leisure') in ('park', 'garden', 'golf_course')
                        and t.get('access') != 'private'
                        or t.get('landuse') in ('cemetery', 'recreation_ground', 'village_green')
                    )
                )
            ),
            1.5,
            900,
        ),
        (2, shapely.union_all([*T(lambda t: t.get('landuse') == 'railway'), rail]), 1.5, 900),
        (
            3,
            shapely.union_all(
                T(
                    lambda t: (
                        t.get('place') == 'square'
                        or t.get('highway') == 'pedestrian'
                        or t.get('amenity') in ('university', 'college')
                    )
                )
            ),
            1.2,
            400,
        ),
        (4, shapely.union_all(T(lambda t: t.get('natural') == 'beach')), 1.2, 200),
    ]
    K, R = [], []
    for k, u, tol, least in areas_:
        for p in shapely.get_parts(shapely.simplify(shapely.intersection(u, B), tol)):
            if p.geom_type != 'Polygon' or p.area < least:
                continue
            for j, r in enumerate((p.exterior, *p.interiors)):
                if (j == 0 or shapely.Polygon(r).area > least) and len(r.coords) > 3:
                    K.append(k + 128 * (j > 0))
                    R.append(ring(r))
    A['mapa_kind'] = np.array(K, np.uint8)
    A['mapa_at'], A['mapa'] = csr(R, np.int16, 2)
    K, R = [], []

    def line(k, q, tol):
        q = shapely.get_coordinates(shapely.simplify(shapely.LineString(q), tol))
        K.append(k)
        R.append(np.round(q / UNIT).astype(np.int16))

    for i in range(len(n.rail_ptr) - 1):
        q = n.rail(i)[:, [0, 2]]
        if n.rail_service[i] == 0 and n.rail_layer[i] >= 0 and seg_len(q).sum() > 30:
            line(0, q, 0.8)
    for q in ferry():
        line(1, q, 2.0)
    parks = Area(areas_[1][1])
    for _, t, q, _ in ways('roads'):
        if (
            t.get('highway') in ('footway', 'path', 'cycleway')
            and t.get('footway') not in ('sidewalk', 'crossing')
            and not t.get('indoor')
            and seg_len(q).sum() > 45
            and q[:, 0].min() > B.bounds[0]
            and q[:, 0].max() < B.bounds[2]
            and q[:, 1].min() > B.bounds[1]
            and q[:, 1].max() < B.bounds[3]
            and parks.length(shapely.LineString(q))[0] > 0.6 * seg_len(q).sum()
        ):
            line(2, q, 1.0)
    A['mapl_kind'] = np.array(K, np.uint8)
    A['mapl_at'], A['mapl'] = csr(R, np.int16, 2)
    return A


def ferry():
    """Island ferries from the foot of Bay Street, out to where the harbour ends on our map."""
    a, t = np.array([100.0, 1475.0]), np.linspace(0, 1, 25)[:, None]
    return [
        (1 - t) ** 2 * a + 2 * (1 - t) * t * np.array(m) + t * t * np.array(e)
        for m, e in (((260, 1750), (1060, 2300)), ((60, 1800), (-420, 2300)), ((-120, 1720), (-1230, 2290)))
    ]


if __name__ == '__main__':
    t0 = time.time()
    say = lambda *a: print(*a, f'{time.time() - t0:.1f}s', flush=True)
    n = Net.load()
    tags, poly = land()
    wet = [(p, k) for p, k in water(None)]
    say('land', len(tags), 'water', len(wet))
    a = {}
    a['H'], a['landcls'], meta = terrain(n, tags, poly, wet, Drape())
    say('terrain', a['H'].shape, 'classes', np.bincount(a['landcls'].ravel(), minlength=8).tolist())
    R = hoods()
    a['hood_at'], a['hood_pts'] = csr([np.array(p.exterior.coords)[:-1] for _, p in R], np.float32, 2)
    a['region'] = np.array(REGION.exterior.coords, np.float32)[:-1]
    say('neighbourhoods', len(R))
    a |= minimap(n, tags, poly, wet)
    say('minimap', *(f'{k} {len(a[k + "_at"]) - 1}' for k in ('mapb', 'mapa', 'mapl')))
    np.savez_compressed(f'{WORLD}/global.npz', **a)
    json.dump(
        {'hoods': [q for q, _ in R], 'H': meta, 'map': {'unit': UNIT}},
        open(f'{WORLD}/global.json', 'w'),
        ensure_ascii=False,
    )
    say('global.npz', round(os.path.getsize(f'{WORLD}/global.npz') / 1e6, 1), 'MB')
