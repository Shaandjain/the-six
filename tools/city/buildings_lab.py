"""Tiles for lab/buildings.html: the stage meshes with a plain ground under them."""

import glob, json, os
import numpy as np
import buildings_lib as lib, config as c
import pack
from buildings_mesh import oct_pack

OUT = f'{lib.ROOT}/public/lab/buildings'
SITES = dict(
    queen_west=(-1600, 40),
    king_bay=(0, 430),
    bay_north=(-20, -60),
    wellington=(-450, 580),
    chinatown=(-1260, -430),
    kensington=(-1500, -700),
    carlton=(1440, -950),
    cabbagetown=(1560, -1230),
    palmerston=(-2090, -1450),
    annex=(-1170, -2200),
    cityplace=(-1330, 1010),
    yonge=(181, -170),
    yonge_wellesley=(165, -1400),
    flatiron=(540, 590),
)
PHOTOS = {
    v['id']: (v['pos'][0] - 250 * np.sin(v['yaw']), v['pos'][2] - 250 * np.cos(v['yaw']))
    for v in json.load(open(f'{lib.ROOT}/data/views.json'))
    if v['id']
    in (
        'bay-king-north',
        'king-spadina-east',
        'college-spadina-east',
        'bloor-spadina-east',
        'kensington-bellevue',
        'richmond-portland-west',
        'university-dundas-south',
        'king-portland-west',
        'drive-r2-palmerston-north',
        'drive-r3-metcalfe-north',
        'drive-r12-kensington-south',
        'drive-04-queen-euclid-east',
        'drive-10-spadina-chinatown-south',
    )
}  # for ?photo=


def ground(ix, iz, H, road):
    """Four-metre grid coloured by distance to the curb."""
    n = 65
    g = np.linspace(0, c.TILE, n)
    x, z = np.meshgrid(ix * c.TILE + g, iz * c.TILE + g)
    y = H(x, z)
    d = road(np.c_[x.ravel(), z.ravel()]).reshape(n, n)
    y = y - 0.15 * (d < 0)
    gz, gx = np.gradient(y, g[1])
    N = np.stack([-gx, np.ones_like(gx), -gz], -1).reshape(-1, 3)
    N /= np.linalg.norm(N, axis=1)[:, None]
    v = np.zeros((n * n, 8), np.float32)
    v[:, 0], v[:, 1], v[:, 2], v[:, 4], v[:, 5] = x.ravel(), y.ravel(), z.ravel(), x.ravel(), z.ravel()
    w = v.view(np.uint32).copy()
    w[:, 3] = oct_pack(N)
    M = c.MATS
    w[:, 6] = np.where(d < 0, M['asphalt'], np.where(d < 3.5, M['sidewalk'], M['grass'])).ravel()
    i = np.arange(n * n).reshape(n, n)
    a, b, e, f = i[:-1, :-1].ravel(), i[1:, :-1].ravel(), i[1:, 1:].ravel(), i[:-1, 1:].ravel()
    t = np.r_[np.c_[a, b, e], np.c_[a, e, f]]
    k = w[t[:, 0], 6]
    q = t.ravel()
    w = w[q]
    w[:, 6] = np.repeat(k, 3)
    return w, np.arange(len(q), dtype=np.uint32)


def road_distance():
    import shapely
    from net import Net

    E = [e for e in Net.load().edges if e.layer == 0 and e.cls <= c.C_SERVICE]
    g = np.array([shapely.LineString(e.p[:, [0, 2]]) for e in E], dtype=object)
    half = np.array([e.width / 2 for e in E])
    T = shapely.STRtree(g)

    def f(q):
        i, j = T.query(shapely.points(q), predicate='dwithin', distance=16.0)
        d = shapely.distance(shapely.points(q[i]), g[j]) - half[j]
        o = np.full(len(q), 99.0)
        np.minimum.at(o, i, d)
        return o

    return f


def export(*sites, reach=2):
    from terrain import Field

    os.makedirs(OUT, exist_ok=True)
    H, road = Field.load(), road_distance()
    todo = set()
    known = {**SITES, **PHOTOS}
    for s in sites or known:
        if s in known:
            (x, z), r = known[s], reach
        else:
            (x, z), r = [(int(v) + 0.5) * c.TILE for v in s.split('_')], 0
        ix, iz = int(np.floor(x / c.TILE)), int(np.floor(z / c.TILE))
        todo |= {(ix + a, iz + b) for a in range(-r, r + 1) for b in range(-r, r + 1)}
    n = 0
    mesh = lib.meshes(lib.load('plan'))
    for f in glob.glob(f'{OUT}/*_*.pack') if not sites else []:
        os.remove(f)  # tiles of an older plan have other indices
    for ix, iz in sorted(todo):
        f = mesh.get((ix, iz))
        if not f:
            continue
        d = np.load(f)
        v, i = ground(ix, iz, H, road)
        n += pack.write(
            f'{OUT}/{ix}_{iz}.pack', {}, {**{k: d[k] for k in d.files if k[0] != 'a'}, 'gv': v.ravel(), 'gi': i}
        )
    far = next((f for f in (f'{lib.OUT}/far_new.npz', f'{lib.OUT}/far.npz') if os.path.exists(f)), None)
    if far:
        d = np.load(far)
        n += pack.write(f'{OUT}/far.pack', {}, {k: d[k] for k in ('fv', 'fi', 'sv', 'si') if k in d.files})
    r = np.load(next(f for f in (f'{lib.OUT}/buildings.npz', f'{c.STAGE}/buildings.npz') if os.path.exists(f)))
    keep = 'base height cx cz ax az ex ez eave plinth gf fh fx fz cls levels era wall hood seed flags name street num row'.split()
    pack.write(f'{OUT}/records.pack', {'count': len(r['cls'])}, {k: r[k] for k in keep})
    json.dump([os.path.basename(p)[:-5] for p in glob.glob(f'{OUT}/*_*.pack')], open(f'{OUT}/index.json', 'w'))
    print(len(todo), 'tiles', round(n / 1e6, 1), 'MB')
