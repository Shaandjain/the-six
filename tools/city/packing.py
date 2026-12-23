"""Building blocks for the city files of docs/modules/world-format.md: vertex packing, splitting along tile borders, LOD of the ground, string tables, writers.
Used by fake_city.py and meant for pack_city.py. Nothing here knows about Toronto."""

import datetime, glob, json, math, os, sys
import numpy as np, shapely
import mapbox_earcut as earcut

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
if os.path.join(ROOT, 'tools') not in sys.path:
    sys.path.insert(0, os.path.join(ROOT, 'tools'))
import pack

TILE = 256.0
MATS = {m['name']: i for i, m in enumerate(json.load(open(f'{ROOT}/data/materials.json'))['materials'])}
PROPS = json.load(open(f'{ROOT}/data/props.json'))['props']
PROP = {p['name']: i for i, p in enumerate(PROPS)}
LOD_PROP_RANGE = 450.0  # props drawn farther than this travel in the lod file


# ------------------------------------------------------------------------------------------------ vertices
def oct_pack(n):
    """unit normals [N,3] -> octahedral snorm16x2 as u32"""
    n = n / np.maximum(np.abs(n).sum(1, keepdims=True), 1e-9)
    u, v = n[:, 0].copy(), n[:, 1].copy()
    neg = n[:, 2] < 0
    uu, vv = (1 - np.abs(v)) * np.where(u >= 0, 1, -1), (1 - np.abs(u)) * np.where(v >= 0, 1, -1)
    u[neg], v[neg] = uu[neg], vv[neg]
    a, b = (np.round(np.clip(t, -1, 1) * 32767).astype(np.int32) & 0xFFFF for t in (u, v))
    return (a | (b << 16)).astype(np.uint32)


def oct_unpack(w):
    a, b = (
        (w & 0xFFFF).astype(np.uint16).view(np.int16) / 32767.0,
        (w >> 16).astype(np.uint16).view(np.int16) / 32767.0,
    )
    z = 1 - np.abs(a) - np.abs(b)
    t = np.maximum(-z, 0)
    n = np.stack([a - np.where(a >= 0, t, -t), b - np.where(b >= 0, t, -t), z], 1)
    return n / np.linalg.norm(n, axis=1, keepdims=True)


def world(p, n, uv, mat, extra=0):
    """-> u32 [N,8] 'world' vertices"""
    k = len(p)
    f = np.zeros((k, 8), np.float32)
    f[:, :3] = p
    f[:, 4:6] = uv
    w = f.view(np.uint32).copy()
    w[:, 3] = oct_pack(np.broadcast_to(np.asarray(n, float), (k, 3)))
    w[:, 6] = mat
    w[:, 7] = extra
    return w


def pos(v):
    return np.ascontiguousarray(v[:, :3]).view(np.float32).astype(np.float64)


def ground_extra(edge=2.55, cls=0, wheel=0.0, flags=0):
    """extra word of the ground surface (docs/modules/materials.md): edge distance in metres, wheel 0..1 across the lane"""
    e = np.clip(np.round(np.asarray(edge, float) * 100), 0, 255).astype(np.uint32)
    w = np.clip(np.round(np.asarray(wheel, float) * 255), 0, 255).astype(np.uint32)
    return e | (np.asarray(cls).astype(np.uint32) << 8) | (w << 16) | (np.asarray(flags).astype(np.uint32) << 24)


def wall_word(length, kind, shop=0, wid=0):
    return (
        np.minimum(np.round(np.asarray(length, float) * 10), 4095).astype(np.uint32)
        | (np.asarray(kind).astype(np.uint32) << 12)
        | (np.asarray(shop).astype(np.uint32) << 16)
        | ((np.asarray(wid).astype(np.uint32) & 4095) << 20)
    )


# ------------------------------------------------------------------------------------------------ triangle soups
class Soup:
    """Growing triangle soup with float attributes: x y z  nx ny nz  u v  mat  edge class wheel flags (or one raw extra word in `edge`)."""

    def __init__(s):
        s.v, s.t, s.n = [], [], 0

    def add(s, p, n, uv, tri, mat, edge=2.55, cls=0, wheel=0.0, flags=0):
        k = len(p)
        if not k or not len(tri):
            return
        a = np.zeros((k, 13))
        a[:, :3] = p
        a[:, 3:6] = n
        a[:, 6:8] = uv
        a[:, 8] = mat
        a[:, 9] = edge
        a[:, 10] = cls
        a[:, 11] = wheel
        a[:, 12] = flags
        s.v.append(a)
        s.t.append(np.asarray(tri, np.int64).reshape(-1, 3) + s.n)
        s.n += k

    def arrays(s):
        return (np.concatenate(s.v), np.concatenate(s.t)) if s.v else (np.zeros((0, 13)), np.zeros((0, 3), np.int64))


FLAT = [8, 10, 12]  # attributes that must not be interpolated


def split_plane(v, t, axis, c):
    """Cut triangles along the plane v[axis] = c. Vertices on the plane belong to both sides."""
    d = v[t, axis] - c
    side = np.where(np.abs(d) < 1e-6, 0, np.sign(d))
    cut = (side.min(1) < 0) & (side.max(1) > 0)
    if not cut.any():
        return v, t
    keep, T, S = t[~cut], t[cut], side[cut]
    NV, NT, base = [], [], len(v)

    def mid(a, b):
        nonlocal base
        k = (c - v[a, axis]) / (v[b, axis] - v[a, axis])
        m = v[a] + (v[b] - v[a]) * k[:, None]
        m[:, axis] = c
        m[:, FLAT] = v[a][:, FLAT]
        NV.append(m)
        i = np.arange(base, base + len(m))
        base += len(m)
        return i

    z = (S == 0).any(1)
    if z.any():  # one corner on the plane: two triangles
        q, s = T[z], S[z]
        r = np.argmax(s == 0, 1)
        i = np.arange(len(q))
        o, a, b = q[i, r], q[i, (r + 1) % 3], q[i, (r + 2) % 3]
        m = mid(a, b)
        NT += [np.c_[o, a, m], np.c_[o, m, b]]
    if (~z).any():  # one corner alone on its side: three triangles
        q, s = T[~z], S[~z]
        lone = np.argmax(s == np.where(s.sum(1) > 0, -1, 1)[:, None], 1)
        i = np.arange(len(q))
        o, a, b = q[i, lone], q[i, (lone + 1) % 3], q[i, (lone + 2) % 3]
        m, n = mid(o, a), mid(o, b)
        NT += [np.c_[o, m, n], np.c_[m, a, b], np.c_[m, b, n]]
    return np.concatenate([v, *NV]), np.concatenate([keep, *NT])


def split_tiles(v, t, size=TILE):
    """Cut a soup along all tile borders -> {(ix, iz): (v, t)}"""
    for ax in (0, 2):
        if not len(t):
            return {}
        lo, hi = v[t, ax].min(), v[t, ax].max()
        for k in range(math.floor(lo / size) + 1, math.ceil(hi / size)):
            v, t = split_plane(v, t, ax, k * size)
    c = v[t].mean(1)
    return bucket(v, t, np.floor(c[:, 0] / size).astype(int), np.floor(c[:, 2] / size).astype(int))


def bucket(v, t, ix, iz):
    out = {}
    key = (ix + 4096) * 8192 + iz + 4096
    for k in np.unique(key):
        q = t[key == k]
        u, inv = np.unique(q, return_inverse=True)
        out[int(k // 8192 - 4096), int(k % 8192 - 4096)] = (v[u], inv.reshape(-1, 3))
    return out


def weld(v, i):
    """Merge identical packed vertices, drop degenerate triangles. v u32 [N,8], i [T,3]"""
    u, inv = np.unique(np.ascontiguousarray(v).view(np.dtype((np.void, 32))).ravel(), return_inverse=True)
    i = inv.reshape(-1)[i].reshape(-1, 3)
    i = i[(i[:, 0] != i[:, 1]) & (i[:, 1] != i[:, 2]) & (i[:, 0] != i[:, 2])]
    p = u.view(np.uint32).reshape(-1, 8).copy()
    return p, reorder(i)


def reorder(i):
    """Neighbouring triangles next to each other: cheap vertex-cache order that also helps gzip."""
    return i[np.argsort(i.min(1), kind='stable')] if len(i) else i


def pack_ground(v, t):
    if not len(t):
        return np.zeros(0, np.uint32), np.zeros(0, np.uint32)
    w, i = weld(
        world(
            v[:, :3],
            v[:, 3:6],
            v[:, 6:8],
            v[:, 8].astype(np.uint32),
            ground_extra(v[:, 9], v[:, 10], v[:, 11], v[:, 12]),
        ),
        t,
    )
    return w.reshape(-1), i.reshape(-1).astype(np.uint32)


# ------------------------------------------------------------------------------------------------ polygons
def polys(g):
    return [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon' and p.area > 1e-4]


def triangulate(p):
    """polygon with holes -> xz [N,2], triangles facing up (counter-clockwise seen from above in x, z-down)"""
    rs = [np.array(p.exterior.coords)[:-1]] + [np.array(h.coords)[:-1] for h in p.interiors]
    q = np.concatenate(rs)
    t = earcut.triangulate_float64(q, np.cumsum([len(r) for r in rs]).astype(np.uint32)).reshape(-1, 3).astype(np.int64)
    if len(t):
        a, b, c = q[t[:, 0]], q[t[:, 1]], q[t[:, 2]]
        f = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0]) > 0
        t[f] = t[f][:, ::-1]
    return q, t


def grid_cut(g, step):
    """Pieces of a polygon inside the cells of a square grid."""
    x0, z0, x1, z1 = g.bounds
    nx, nz = range(math.floor(x0 / step), math.ceil(x1 / step)), range(math.floor(z0 / step), math.ceil(z1 / step))
    B = shapely.box(*np.array([(i * step, j * step, (i + 1) * step, (j + 1) * step) for i in nx for j in nz]).T)
    shapely.prepare(g)
    B = B[shapely.intersects(g, B)]
    ins = shapely.contains(g, B)
    return [*B[ins], *(p for c in shapely.intersection(g, B[~ins]) for p in polys(c))]


def ground_lod(gv, gi, tol=0.35, cell=32.0):
    """Simplified ground of one tile for 450 m and beyond. Curbs join the sidewalk, gutters the road, outlines are simplified together so no gaps open, one height per point."""
    from scipy.spatial import cKDTree

    V = gv.reshape(-1, 8)
    T = gi.reshape(-1, 3).astype(np.int64)
    p = pos(V)
    up = np.cross(p[T[:, 1]] - p[T[:, 0]], p[T[:, 2]] - p[T[:, 0]])
    T = T[up[:, 1] > 0.02]  # the curb face has no plan area
    a = T[:, 0]
    mat = V[a, 6].copy()
    cls = (V[a, 7] >> 8) & 255
    mat[mat == MATS['curb']] = MATS['sidewalk']
    gut = (V[a, 7] >> 24) & 32 > 0
    mat[gut] = MATS['asphalt']
    key = mat * 256 + np.where(
        np.isin(
            mat, [MATS[k] for k in ('asphalt', 'asphalt_new', 'asphalt_patch', 'asphalt_highway', 'concrete_road')]
        ),
        cls,
        0,
    )
    tri = shapely.polygons(p[T][:, :, [0, 2]])
    keys = np.unique(key)
    G = [shapely.union_all(shapely.set_precision(tri[key == k], 0.01), grid_size=0.01) for k in keys]
    P, K = [], []
    for k, g in zip(keys, G):
        for q in polys(g):
            P.append(q)
            K.append(k)
    P = np.array(P, dtype=object)
    S = shapely.coverage_simplify(P, tol, simplify_boundary=False) if len(P) else P
    tree = cKDTree(p[:, [0, 2]])
    out = Soup()
    for g, k in zip(S, K):
        for piece in grid_cut(g, cell):
            q, t = triangulate(piece)
            if not len(t):
                continue
            d, j = tree.query(q, k=4)
            w = 1 / (d + 0.02)
            y = (p[j, 1] * w).sum(1) / w.sum(1)
            out.add(np.c_[q[:, 0], y, q[:, 1]], [0, 1, 0], q, t, int(k) >> 8, cls=int(k) & 255)
    v, t = out.arrays()
    if len(t):
        n = np.cross(v[t[:, 1], :3] - v[t[:, 0], :3], v[t[:, 2], :3] - v[t[:, 0], :3])
        n *= n[:, 1:2] / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        N = np.zeros((len(v), 3))
        [np.add.at(N, t[:, c], n) for c in range(3)]
        v[:, 3:6] = N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    return pack_ground(v, t)


# ------------------------------------------------------------------------------------------------ files
class Strings:
    """String table: id 0 is the empty string."""

    def __init__(s):
        s.list, s.ids = [''], {'': 0}

    def __call__(s, name):
        if name not in s.ids:
            s.ids[name] = len(s.list)
            s.list.append(name)
        return s.ids[name]


def csr(rows, dtype, width=None):
    """list of arrays -> (offsets u32 [n+1], concatenated rows)"""
    at = np.zeros(len(rows) + 1, np.uint32)
    at[1:] = np.cumsum([len(r) for r in rows]) if rows else 0
    w = (width,) if width else ()
    return at, np.concatenate([np.asarray(r, dtype).reshape(-1, *w) for r in rows]) if rows else np.zeros(
        (0, *w), dtype
    )


def write(path, meta, arrays):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    return pack.write(path, meta, {k: np.asarray(a) for k, a in arrays.items() if np.size(a)})


def y_range(arrays):
    lo, hi = np.inf, -np.inf
    for k in ('gv', 'dv', 'bv', 'cv', 'lv', 'ev', 'wv'):
        if k in arrays and np.size(arrays[k]):
            y = np.asarray(arrays[k]).reshape(-1, 8)[:, 1].copy().view(np.float32)
            lo, hi = min(lo, float(y.min())), max(hi, float(y.max()))
    return (lo, hi) if lo <= hi else (0.0, 1.0)


class City:
    """Writes a city directory. tile(ix, iz, near, lod) as often as you like (from several processes too), finish() last."""

    def __init__(s, out):
        s.out = out
        [os.makedirs(f'{out}/{d}', exist_ok=True) for d in ('tiles', 'lod')]

    def tile(s, ix, iz, near, lod):
        """near, lod: arrays by name. Props may all come in `near`: the tall ones are moved to the lod file here."""
        near, lod = dict(near), dict(lod)
        if np.size(near.get('pt', ())):
            tall = np.array([PROPS[t]['far'] > LOD_PROP_RANGE for t in near['pt']])
            for k in ('pt', 'pp', 'pv', 'pn'):
                if k in near:
                    a = np.asarray(near[k])
                    near[k], lod[k] = a[~tall], np.concatenate([lod[k], a[tall]]) if k in lod else a[tall]
        lo, hi = y_range({**near, **lod})
        r = {'ix': int(ix), 'iz': int(iz), 'ymin': round(lo, 2), 'ymax': round(hi, 2), 'bytes': 0, 'lod': 0}
        for d, a, k in (('tiles', near, 'bytes'), ('lod', lod, 'lod')):
            f = f'{s.out}/{d}/{ix}_{iz}.pack'
            if any(np.size(x) for x in a.values()):
                r[k] = write(f, {'ix': int(ix), 'iz': int(iz), 'ymin': lo, 'ymax': hi}, a)
            elif os.path.exists(f):
                os.remove(f)
        return r

    def finish(s, rows, spawn):
        rows = sorted((r for r in rows if r['bytes'] or r['lod']), key=lambda r: (r['ix'], r['iz']))
        live = {f'{r["ix"]}_{r["iz"]}.pack' for r in rows}
        for f in glob.glob(f'{s.out}/tiles/*.pack') + glob.glob(f'{s.out}/lod/*.pack'):
            if os.path.basename(f) not in live:
                os.remove(f)  # tiles of an earlier, larger build
        x, z = [r['ix'] for r in rows], [r['iz'] for r in rows]
        b = {'min': [min(x) * TILE, min(z) * TILE], 'max': [(max(x) + 1) * TILE, (max(z) + 1) * TILE]}
        json.dump(
            {
                'version': 1,
                'stamp': datetime.datetime.now().strftime('%Y%m%d-%H%M%S'),
                'tile': 256,
                'tiles': rows,
                'propTypes': [p['name'] for p in PROPS],
                'bounds': b,
                'spawn': spawn,
            },
            open(f'{s.out}/index.json', 'w'),
            separators=(',', ':'),
        )
