"""Puts the city together: ground, buildings, props and graphs of the stage folders -> public/city (docs/modules/world-format.md).
  node tools/slot.mjs heavy -- .cache/venv/bin/python -W ignore tools/city/pack_city.py [core|all|x0,z0,x1,z1|0_1,0_2] [force]
Only tiles whose inputs changed since the last run are written again. Tiles outside the given area keep what they have. graph.py, global.py and props.py must have run before."""

from concurrent.futures import ProcessPoolExecutor
from world_common import *
import packing
from packing import (
    MATS as M,
    City,
    Soup,
    Strings,
    grid_cut,
    ground_lod,
    pack_ground,
    polys,
    split_tiles,
    triangulate,
    write,
)

OUT = f'{ROOT}/public/city'
LOD_DIR, PROP_DIR = f'{WORLD}/lod', f'{WORLD}/props'
BOOK = f'{WORLD}/packed.json'
TALL = 25.0  # buildings from this height are part of the skyline mesh
OWN_HEIGHT = [
    packing.PROP[k] for k in ('boat', 'ferry', 'billboard', 'lamp_highway', 'gantry')
]  # stand on water, roofs and parapets, not on the ground
stamp = lambda f: [round(os.path.getmtime(f), 2), os.path.getsize(f)] if os.path.exists(f) else None


# ------------------------------------------------------------------------------------------------ tiles
def sources(ix, iz):
    return [f'{TILES_DIR}/{ix}_{iz}.ground.npz', f'{TILES_DIR}/{ix}_{iz}.bld.npz', f'{PROP_DIR}/{ix}_{iz}.npz']


def seat(D, ix, iz, p):
    """Props, trees, poles of wires and parked cars take the height of the mesh under their foot: a surface within 2.5 m of the terrain they were planned on, else the ground up to 9 m away. Without either they are left out."""
    own = np.isin(p.get('pt', ()), OWN_HEIGHT)
    for k, cols, mates in (
        ('pp', (0, 1, 2), ('pt', 'pv', 'pn')),
        ('tp', (0, 1, 2), ('tt',)),
        ('kp', (0, 1, 2), ()),
        ('wl', (0, 1, 2), None),
        ('wl', (4, 5, 6), None),
    ):
        if k not in p or not len(p[k]):
            continue
        a = p[k] = p[k].copy()
        x, y, z = a[:, cols[0]], a[:, cols[1]], a[:, cols[2]]
        m = (np.floor(x / TILE) == ix) & (np.floor(z / TILE) == iz)
        if k == 'pp':
            m &= ~own
        if k == 'wl':
            m &= np.isin(p['wk'], (0, 1) if cols[0] else (0, 1, 3))  # contact wires and wall hooks hang where they are
        i = np.flatnonzero(m)
        h = D(x[i], z[i], y[i])
        q = np.flatnonzero(np.isnan(h))
        if len(q):
            far, _, _, deck = D.look(x[i[q]], z[i[q]], y[i[q]], 9.0)
            h[q] = np.where(deck, np.nan, far)
        ok = np.isfinite(h)
        a[i[ok], cols[1]] = h[ok]
        if mates is not None and not ok.all():
            keep = np.ones(len(a), bool)
            keep[i[~ok]] = False
            p.update({w: p[w][keep] for w in (k, *mates) if w in p})
    return p


def footing(D, ix, iz, g):
    """Two loose ends of the ground files: sidewalks, medians and tram beds of bridges get a road class, so that cars and people do not fall through them; paint that hangs in the air is left out. -> triangles of paint dropped"""
    if len(g.get('di', ())):
        w, t = g['dv'].reshape(-1, 8), g['di'].reshape(-1, 3)
        i = np.unique(t[carries(w, t) & ((w[t[:, 0], 7] >> 8) & 255 > 8)])
        w[i, 7] = w[i, 7] & 0xFFFF00FF | C_LOCAL << 8
    if not len(g.get('mi', ())):
        return 0
    w, t = g['mv'].reshape(-1, 8), g['mi'].reshape(-1, 3)
    c_ = np.ascontiguousarray(w[:, :3]).view(np.float32)[t.astype(np.int64)].astype(float).mean(1)
    here = (np.floor(c_[:, [0, 2]] / TILE) == (ix, iz)).all(1)
    ok = np.ones(len(t), bool)
    ok[here] = np.abs(D(*c_[here][:, [0, 2, 1]].T, 3.0) - c_[here, 1]) < 0.12
    g['mi'] = t[ok].ravel()
    return int((~ok).sum())


def mend(a, v, i):
    """Slivers whose normal points through their back: where the ground folds (corners of curbs) they keep the side that faces up and get the normal of their plane, elsewhere they are turned round."""
    w, t = a[v].reshape(-1, 8), a[i].reshape(-1, 3)
    q = np.ascontiguousarray(w[:, :3]).view(np.float32)[t.astype(np.int64)].astype(float)
    g = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])
    L = np.linalg.norm(g, axis=1)
    k = np.flatnonzero((L > 0.015) & ((g * packing.oct_unpack(w[t[:, 0], 3])).sum(1) < -0.01 * L))
    if len(k):
        up = (g[k, 1] > 0) & (v[0] in 'gdm')
        t = t.copy()
        t[k[~up]] = t[k[~up]][:, ::-1]
        k = k[up]
        u = w[t[k]].reshape(-1, 8).copy()
        u[:, 3] = np.repeat(packing.oct_pack(g[k] / L[k, None]), 3)
        t[k] = len(w) + np.arange(3 * len(k), dtype=t.dtype).reshape(-1, 3)
        a[v], a[i] = np.concatenate([w, u]).ravel(), t.ravel()


def one_layer(v, i):
    """Simplified outlines may touch themselves: that leaves slivers standing on edge, and triangles lying over several smaller ones. -> indices without them"""
    p, i = np.ascontiguousarray(v.reshape(-1, 8)[:, :3]).view(np.float32).astype(float), i.reshape(-1, 3)
    g = np.cross(p[i[:, 1]] - p[i[:, 0]], p[i[:, 2]] - p[i[:, 0]])
    i = i[g[:, 1] > 2e-3 * np.linalg.norm(g, axis=1)]
    q = p[i][:, :, [0, 2]]
    T = shapely.polygons(q)
    tree = shapely.STRtree(T)
    a, b = tree.query(shapely.points(q.mean(1)), predicate='within')
    keep = np.ones(len(i), bool)
    for k in np.unique(b[a != b]):
        near = tree.query(T[k])
        near = near[(near != k) & keep[near]]
        keep[k] = shapely.area(shapely.intersection(T[k], T[near])).sum() < 0.97 * T[k].area
    return i[keep].ravel()


def tile(job):
    ix, iz, count = job
    g, b, p = map(load, sources(ix, iz))
    [mend(q, k + 'v', k + 'i') for q, ks in ((g, 'gmde'), (b, 'bc')) for k in ks if len(q.get(k + 'i', ()))]
    lost = 0
    if 'gv' in g:
        D = Drape()
        D._tile(ix, iz, g)
        lost = footing(D, ix, iz, g)
        if p:
            p = seat(D, ix, iz, p)
    near = {k: g[k] for k in ('gv', 'gi', 'mv', 'mi', 'dv', 'di') if k in g}
    lod = {k: g[k] for k in ('wv', 'wi', 'ev', 'ei') if k in g}
    if 'gv' in near:  # simplifying the ground takes longest, so it is kept
        f = f'{LOD_DIR}/{ix}_{iz}.npz'
        key = json.dumps([stamp(sources(ix, iz)[0]), stamp(packing.__file__)])
        if not os.path.exists(f) or str((c_ := np.load(f))['key']) != key:
            v, i = ground_lod(near['gv'], near['gi'])
            np.savez_compressed(f, lv=v, li=i, key=np.array(key))
            lod['lv'], lod['li'] = v, i
        else:
            lod['lv'], lod['li'] = c_['lv'], c_['li']
        lod['li'] = one_layer(lod['lv'], lod['li'])
    if (
        'bv' in b and int(b['bv'].reshape(-1, 8)[:, 6].max()) < count
    ):  # a tile newer than the building table waits for it
        near |= {k: b[k] for k in ('bv', 'bi', 'sb', 'sp', 'sn') if k in b}
        lod |= {k: b[k] for k in ('cv', 'ci')}
    near |= {k: p[k] for k in ('pt', 'pp', 'pv', 'pn', 'kp') if k in p}
    lod |= {k: p[k] for k in ('tt', 'tp', 'wl', 'wk') if k in p}
    return City(OUT).tile(ix, iz, near, lod), lost


# ------------------------------------------------------------------------------------------------ buildings and what
# lies beyond the streamed rings
def buildings(hood):
    d = dict(np.load(f'{STAGE}/buildings.npz'))
    S = json.loads(str(d.pop('strings')))
    n = len(d['cx'])
    P = np.c_[d['cx'], d['cz']]
    out = ~shapely.contains_xy(REGION.buffer(30), *P.T)
    d['hood'] = np.where(shapely.contains_xy(REGION, *P.T), hood(P), 255).astype(np.uint8)
    d['flags'] = (d['flags'] & ~np.uint32(32)) | (out.astype(np.uint32) << 5)
    write(f'{OUT}/buildings.pack', {'count': n, 'strings': S}, d)
    return d


def far(rows, B, H, meta):
    """Skyline and horizon: LOD1 of tall buildings, buildings outside the play area, land and lake around the tiles."""
    V, I, ST = [], [], []
    n = k = 0
    for r in rows:
        b = load(f'{TILES_DIR}/{r["ix"]}_{r["iz"]}.bld.npz')
        if not len(b.get('ci', ())):
            continue
        mend(b, 'cv', 'ci')
        v, t = b['cv'].reshape(-1, 8), b['ci'].reshape(-1, 3)
        a = v[t[:, 0], 6]
        if a.max() >= len(B['height']):
            continue
        t = t[(B['height'][a] >= TALL) & (B['flags'][a] & 36 == 0)]
        if len(t):
            u, i = np.unique(t, return_inverse=True)
            V.append(v[u])
            I.append(i.reshape(-1).astype(np.uint32) + n)
            ST.append((r['ix'], r['iz'], k, i.size))
            n += len(u)
            k += i.size
    a = {'sv': np.concatenate(V).ravel(), 'si': np.concatenate(I), 'st': np.array(ST, np.int32)} if V else {}
    f = f'{STAGE}/bld/far.npz'
    if os.path.exists(f):
        d = np.load(f)
        a['fv'], a['fi'] = d['fv'].ravel(), d['fi'].ravel()
    w, l = horizon({(r['ix'], r['iz']) for r in rows})
    a |= {'wv': w[0], 'wi': w[1], 'lv': l[0], 'li': l[1]}
    write(f'{OUT}/far.pack', {'version': 1}, a)
    return len(a.get('si', ())) // 3


def horizon(tiles):
    """Lake and land around the tiles, 20 km out. Land follows the elevation data as far as it goes, then climbs gently like the real plain does to the north."""
    from terrain import dem
    from ground_cover import areas

    D = dem()
    tags, g = areas('land')
    lake = shapely.union_all(
        [p for t, p in zip(tags, g) if t.get('name') == 'Lake Ontario' or t.get('natural') == 'water' and p.area > 2e4]
    )
    R = 20480.0
    b = shapely.box(*np.array(REGION.bounds) + (-1500, -1500, 1500, 1500))
    known = shapely.box(-6000, -6000, 5000, 4200)
    hole = shapely.union_all([tile_box(*k) for k in tiles])
    A = shapely.box(-R, -R, R, R)
    shore = shapely.Polygon(
        [(-R, 9200), (-9000, 3300), (-6000, 1700), (5000, 2300), (9000, 900), (R, -3600), (R, R), (-R, R)]
    )
    wet = shapely.union(lake.intersection(known), shore.difference(known))
    near = b.difference(hole)
    out = []
    for wetland in (True, False):
        s = Soup()
        for zone, step in ((near, 256.0 if wetland else 64.0), (A.difference(b).difference(hole), 2048.0)):
            q = zone.intersection(wet) if wetland else zone.difference(wet.buffer(-0.5))
            for p in polys(q.simplify(2.0)):
                for piece in grid_cut(p, step):
                    v, t = triangulate(piece)
                    if len(t):
                        s.add(
                            np.c_[v[:, 0], np.zeros(len(v)), v[:, 1]],
                            [0, 1, 0],
                            v,
                            t,
                            0 if wetland else M['grass'],
                            cls=0 if wetland else 9,
                        )
        v, t = s.arrays()
        if wetland:
            v[:, 1] = LAKE_Y
        else:
            d = np.maximum(0, -v[:, 2] - 3800)
            y = D(v[:, 0], v[:, 2])
            v[:, 1] = np.maximum(
                np.where(np.abs(v[:, 0]) + np.abs(v[:, 2]) > 9000, 25.0, y) + np.minimum(d * 0.012, 90), LAKE_Y + 0.3
            )
        out.append(pack_ground(v, t))
    return out


# ------------------------------------------------------------------------------------------------ graphs on the
# finished surface
def settle(a, drape):
    """Lanes, walks, stops and places take the height of the mesh they lie on; both sides of a joint get the very same point. Footpaths end where nothing carries them, over water or beside an embankment."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components

    lost = {}
    names = 'lane_pts', 'walk_pos', 'stop_pos', 'edge_pts', 'node_pos'
    p = np.concatenate([a[k][:, :3] for k in names]).astype(np.float64)
    y = drape(p[:, 0], p[:, 2], p[:, 1], 3.0)
    s = np.cumsum(
        [0, *(len(a[k]) for k in names)]
    )  # all points in one go, so that every tile is read once and forgotten
    for k, i, j in zip(names, s, s[1:]):
        m = np.isfinite(y[i:j])
        a[k][m, 1] = y[i:j][m]
        lost[k] = int((~m).sum())
    ok = np.isfinite(y[s[1] : s[2]])[a['walk_ab']].all(1)
    used, ab = np.unique(a['walk_ab'][ok], return_inverse=True)
    a.update(
        {k: a[k][ok] for k in ('walk_kind', 'walk_width', 'walk_signal', 'walk_group', 'walk_edge')},
        walk_pos=a['walk_pos'][used],
        walk_ab=ab.reshape(-1, 2).astype(np.uint32),
    )
    at_, e = a['edge_pts_at'].astype(int), a['edge_ab']
    a['edge_pts'][at_[:-1]] = a['node_pos'][e[:, 0]]
    a['edge_pts'][at_[1:] - 1] = a['node_pos'][e[:, 1]]
    L = a['lane_pts_at'].astype(int)
    n = len(L) - 1
    src = np.repeat(np.arange(n), np.diff(a['lane_next_at'].astype(int)))
    dst = a['lane_next'].astype(int)
    _, j = connected_components(coo_matrix((np.ones(len(src)), (src + n, dst)), (2 * n, 2 * n)), directed=False)
    i = np.r_[L[:-1], L[1:] - 1]
    cnt = np.bincount(j)
    a['lane_pts'][i] = np.stack([np.bincount(j, a['lane_pts'][i, c_].astype(np.float64)) / cnt for c_ in range(3)], 1)[
        j
    ]
    return lost


def main(area='core', force=''):
    t0 = time.time()
    say = lambda *a: print(f'{time.time() - t0:5.1f}s', *a, flush=True)
    os.makedirs(LOD_DIR, exist_ok=True)
    from importlib import import_module

    G = import_module('global')
    J, Q = json.load(open(f'{WORLD}/global.json')), json.load(open(f'{WORLD}/graph.json'))
    a = {k: v for k, v in {**load(f'{WORLD}/graph.npz'), **load(f'{WORLD}/global.npz')}.items() if k[0] != '_'}
    st = Strings()
    [st(q) for q in Q['strings']]
    at_ = a['hood_at'].astype(int)
    hood = G.Hoods([(q, shapely.Polygon(a['hood_pts'][i:j])) for q, i, j in zip(J['hoods'], at_, at_[1:])])
    a['hood_name'] = np.array([st(q) for q in J['hoods']], np.uint32)
    e = a['edge_pts_at'].astype(int)
    a['edge_hood'] = hood(a['edge_pts'][(e[:-1] + e[1:]) // 2][:, [0, 2]]).astype(np.uint8)
    B = buildings(hood)
    say('buildings', len(B['cx']))
    book = json.load(open(BOOK)) if os.path.exists(BOOK) and not force else {}
    todo = [tuple(map(int, k.split('_'))) for k in area.split(',')] if '_' in area else tiles_of(window(area))
    code = stamp(__file__), stamp(packing.__file__)
    key = {k: json.dumps([*map(stamp, sources(*k)), code]) for k in todo}
    new = [k for k in todo if book.get(f'{k[0]}_{k[1]}', {}).get('key') != key[k]]
    with ProcessPoolExecutor(4) as ex:
        for q, (r, lost) in zip(new, ex.map(tile, [(*k, len(B['cx'])) for k in new], chunksize=2)):
            book[f'{q[0]}_{q[1]}'] = {'key': key[q], 'row': r, 'paint': lost}
    json.dump(book, open(BOOK, 'w'))
    air = {k: q['paint'] for k, q in book.items() if q.get('paint')}
    say(
        'triangles of paint in the air',
        sum(air.values()),
        'in',
        len(air),
        'tiles',
        dict(sorted(air.items(), key=lambda q: -q[1])[:8]),
    )
    rows = [q['row'] for q in book.values() if q['row']['bytes'] or q['row']['lod']]
    say(
        len(new),
        'of',
        len(todo),
        'tiles written,',
        len(rows),
        'in all,',
        round(sum(r['bytes'] + r['lod'] for r in rows) / 1e6),
        'MB',
    )
    say('points without a surface', settle(a, Drape(keep=1)))
    P = G.pois(a, st.list, hood)
    say(len(P), 'places')
    say('skyline', far(rows, B, a['H'], J['H']), 'triangles')
    write(
        f'{OUT}/global.pack',
        {
            'version': 1,
            'strings': st.list,
            'classes': CLS,
            'H': J['H'],
            'map': J['map'],
            'pois': P,
            'lines': Q['lines'],
        },
        a,
    )
    s = next(p for p in P if p['id'] == 'bay-front')
    City(OUT).finish(rows, {'pos': s['pos'], 'yaw': s['yaw']})
    say('global.pack', round(os.path.getsize(f'{OUT}/global.pack') / 1e6, 1), 'MB, done')


if __name__ == '__main__':
    main(*sys.argv[1:])
