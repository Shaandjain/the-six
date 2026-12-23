"""Inputs of the building compiler in world space (x east, z south, metres) and small helpers. Heights are metres above sea level - 75 unless noted."""

import glob, json, os, pickle, sys, time
import numpy as np, shapely

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import config as c
from config import RAW, ROOT, STAGE, TILE, Y0

CITY, OUT = f'{RAW}/city/bld', f'{STAGE}/bld'
REC, MESH = f'{OUT}/rec', f'{OUT}/tiles'
os.makedirs(REC, exist_ok=True)
os.makedirs(MESH, exist_ok=True)  # records and meshes of the current plan, tile by tile
NEAR = c.REGION.buffer(90)  # full buildings up to here: both sides of the border streets
VOCAB = json.load(open(f'{ROOT}/data/building_classes.json'))
CLS = {k['name']: k['id'] for k in VOCAB['classes']}
WALL = {k['name']: k['id'] for k in VOCAB['walls']}
FLAG = {n: 1 << i for i, n in enumerate(VOCAB['flags'])}
STORE = {k['name']: k['id'] for k in VOCAB['storefronts']}
LAYERS = [os.path.basename(p)[len('Multipatch_') : -4] for p in sorted(glob.glob(f'{STAGE}/mp/Multipatch_*.npz'))]


class Layer:
    """One sheet of the City's 3D multipatch: soup(i) gives the faces of building i (vertices x, elevation above sea level, z)."""

    def __init__(s, name):
        m = np.load(f'{STAGE}/mp/Multipatch_{name}.npz')
        s.name = name
        s.v, s.fs, s.fb, s.id, s.h, s.src = [m[k] for k in ('v', 'fs', 'fb', 'id', 'height', 'src')]
        s.n = len(s.id)
        s.o = np.argsort(s.fb, kind='stable')
        s.c = np.searchsorted(s.fb[s.o], np.arange(s.n + 1))
        s.cp = np.char.startswith(s.src, b'City Planning')
        own = np.repeat(s.fb, np.diff(s.fs))
        s.lo, s.hi = np.full((s.n, 3), 1e9), np.full((s.n, 3), -1e9)
        np.minimum.at(s.lo, own, s.v)
        np.maximum.at(s.hi, own, s.v)

    def soup(s, b):
        f = s.o[s.c[b] : s.c[b + 1]]
        n = s.fs[f + 1] - s.fs[f]
        st = np.r_[0, np.cumsum(n)]
        i = np.arange(st[-1]) - np.repeat(st[:-1], n) + np.repeat(s.fs[f], n)
        return s.v[i].astype(np.float64), st

    def faces(s, b):
        return int(s.c[b + 1] - s.c[b])


def rings(name):
    """Polygons of a City GIS extract -> (polygons, record of attribute arrays)"""
    d = np.load(f'{CITY}/{name}.npz', allow_pickle=True)
    pts, ring, feat = d['pts'], d['ring'], d['feat']
    at = {k: d[k] for k in d.files if k not in ('pts', 'ring', 'feat')}
    n = len(feat) - 1
    lr = shapely.linearrings(pts, indices=np.repeat(np.arange(len(ring) - 1), np.diff(ring)))
    first = feat[:-1]
    own = np.repeat(np.arange(n), np.diff(feat))
    hole = np.ones(len(lr), bool)
    hole[first] = False
    out = shapely.polygons(lr[first])
    k = np.unique(own[hole])
    for i in k:
        out[i] = shapely.Polygon(lr[feat[i]], list(lr[feat[i] + 1 : feat[i + 1]]))
    return shapely.make_valid(out), at


def points(name):
    """Point extract as list of dicts with x, z added."""
    d = json.load(open(f'{CITY}/{name}.json'))
    x, z = c.ll2w(np.array([p['LATITUDE'] for p in d], float), np.array([p['LONGITUDE'] for p in d], float))
    for p, a, b in zip(d, x, z):
        p['x'], p['z'] = float(a), float(b)
    return d


def save(name, obj):
    with open(f'{OUT}/{name}.pkl.tmp', 'wb') as f:
        pickle.dump(obj, f, protocol=5)
    os.replace(f'{OUT}/{name}.pkl.tmp', f'{OUT}/{name}.pkl')


def load(name):
    return pickle.load(open(f'{OUT}/{name}.pkl', 'rb'))


def turn(p, M, o=(0.0, 0.0)):
    """Linear map of a polygon, element by element: a matrix product may round the first and last point of a ring differently."""
    return shapely.transform(
        p,
        lambda q: np.stack(
            [
                (q[:, 0] - o[0]) * M[0, 0] + (q[:, 1] - o[1]) * M[0, 1],
                (q[:, 0] - o[0]) * M[1, 0] + (q[:, 1] - o[1]) * M[1, 1],
            ],
            1,
        ),
    )


def tile_of(u):
    return tuple(np.floor(u['c'] / TILE).astype(int).tolist())


def meshes(U):
    """Mesh files of the current plan, {(ix, iz): path}: the ones not published yet come before those in .cache/stage/tiles."""
    return {
        k: next(
            (f for f in (f'{MESH}/{k[0]}_{k[1]}.bld.npz', f'{c.TILES_DIR}/{k[0]}_{k[1]}.bld.npz') if os.path.exists(f)),
            None,
        )
        for k in sorted({tile_of(u) for u in U})
    }


def polys(g, a=1e-3):
    return [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon' and p.area > a]


def pool(n=5):
    import multiprocessing as mp
    from concurrent.futures import ProcessPoolExecutor

    return ProcessPoolExecutor(n, mp_context=mp.get_context('fork'))


class Clock:
    def __init__(s):
        s.t = time.time()

    def __call__(s, *a):
        t = time.time()
        print(f'[{t - s.t:6.1f}s]', *a, flush=True)
