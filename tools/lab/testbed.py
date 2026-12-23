"""Quick real-geometry testbed for rendering work: downtown Toronto massing (City of Toronto 3D multipatch) over flat streets from OSM.
Not used by the game. Output public/lab/downtown.pack : chunks of 32-byte 'world' vertices for the world_basic surface."""

import json, sys, os
import numpy as np, shapely, mapbox_earcut as earcut
from shapely.geometry import LineString, Polygon, box
from shapely.ops import unary_union

sys.path.insert(0, 'tools')
sys.path.insert(0, 'tools/city')
import pack
from proj import ll2w
from slices import slice_building, polys

X0, X1, Z0, Z1, CH = -620.0, 620.0, -560.0, 900.0, 155.0
mats = {m['name']: i for i, m in enumerate(json.load(open('data/materials.json'))['materials'])}
rng = np.random.default_rng(5)


def oct_pack(n):
    n = n / np.maximum(np.abs(n).sum(1, keepdims=True), 1e-9)
    u, v = n[:, 0].copy(), n[:, 1].copy()
    neg = n[:, 2] < 0
    uu = (1 - np.abs(v)) * np.where(u >= 0, 1, -1)
    vv = (1 - np.abs(u)) * np.where(v >= 0, 1, -1)
    u[neg], v[neg] = uu[neg], vv[neg]
    a = np.round(np.clip(u, -1, 1) * 32767).astype(np.int32) & 0xFFFF
    b = np.round(np.clip(v, -1, 1) * 32767).astype(np.int32) & 0xFFFF
    return (a | (b << 16)).astype(np.uint32)


V, I, C, off = [], [], [], 0  # vertices (u32 x8), indices, chunk key per triangle


def add(p, n, mat, tint, tri):
    global off
    k = len(p)
    a = np.abs(n)
    up = (a[:, 1] > a[:, 0]) & (a[:, 1] > a[:, 2])
    xd = a[:, 0] > a[:, 2]
    u = np.where(up, p[:, 0], np.where(xd, p[:, 2] * -np.sign(n[:, 0]), p[:, 0] * np.sign(n[:, 2])))
    v = np.where(up, p[:, 2], -p[:, 1])
    f = np.zeros((k, 8), np.float32)
    f[:, :3] = p
    f[:, 4] = u
    f[:, 5] = v
    w = f.view(np.uint32).copy()
    w[:, 3] = oct_pack(n)
    w[:, 6] = mat
    w[:, 7] = tint
    V.append(w)
    I.append(tri + off)
    c = p[tri].mean(1)
    C.append((np.floor((c[:, 0] - X0) / CH).astype(int) * 64 + np.floor((c[:, 2] - Z0) / CH).astype(int)))
    off += k


TILES = ['50G_NORTH_3', '50H_SOUTH_3', '51G', '51H_SOUTH', '50G_NORTH_2', '50H_SOUTH_2', '50G_SOUTH_3']


def tile(t):
    global V, I, C, off
    V, I, C, off = [], [], [], 0
    nb = 0
    rng = np.random.default_rng(hash(t) % 1000)
    m = np.load(f'.cache/stage/mp/Multipatch_{t}.npz')
    v, fs, fh, fb = m['v'].astype(np.float64), m['fs'], m['fh'], m['fb']
    fe = np.append(fs[1:], len(v))
    ln = fe - fs
    order = np.argsort(fb, kind='stable')
    cuts = np.flatnonzero(np.diff(fb[order])) + 1
    for grp in np.split(order, cuts):
        b = fb[grp[0]]
        vi = np.concatenate([np.arange(fs[g], fe[g]) for g in grp[:400]])
        c = v[vi].mean(0)
        if not (X0 < c[0] < X1 and Z0 < c[2] < Z1):
            continue
        lo = min(v[fs[g] : fe[g], 1].min() for g in grp)
        H = max(v[fs[g] : fe[g], 1].max() for g in grp) - lo
        heavy = len(grp) > 900 and H > 14
        nb += 1
        r = rng.random()
        wall = mats[
            (
                'brick_red'
                if r < 0.45
                else 'brick_buff'
                if r < 0.6
                else 'brick_dark'
                if r < 0.7
                else 'limestone'
                if r < 0.85
                else 'stucco'
            )
            if H < 24
            else (
                'precast'
                if r < 0.4
                else 'limestone'
                if r < 0.55
                else 'metal_panel'
                if r < 0.75
                else 'granite'
                if r < 0.9
                else 'metal_dark'
            )
        ]
        P, N, T, o = [], [], [], 0
        if heavy:
            up = [g for g in grp if not fh[g] and fe[g] - fs[g] >= 3]
            pr = v[np.concatenate([fs[u] + np.arange(3) for u in up])].reshape(-1, 3, 3)
            cr = np.cross(pr[:, 1] - pr[:, 0], pr[:, 2] - pr[:, 0])
            up = [g for g, c3 in zip(up, cr) if abs(c3[1]) > 0.5 * np.linalg.norm(c3) + 1e-9]
            for y0, y1, G in slice_building(
                [v[fs[g] : fe[g]][:, [0, 2]] for g in up], np.array([v[fs[g] : fe[g], 1].mean() for g in up]), lo
            ):
                for pg in polys(G):
                    rs = [np.array(pg.exterior.coords)[:-1]] + [np.array(h.coords)[:-1] for h in pg.interiors]
                    q2 = np.concatenate(rs)
                    tr = (
                        earcut.triangulate_float64(q2, np.cumsum([len(r_) for r_ in rs]).astype(np.uint32))
                        .reshape(-1, 3)
                        .astype(np.int64)
                    )
                    if len(tr):
                        q3 = np.c_[q2[:, 0], np.full(len(q2), y1 - lo), q2[:, 1]]
                        e_ = np.cross(q3[tr[:, 1]] - q3[tr[:, 0]], q3[tr[:, 2]] - q3[tr[:, 0]])[:, 1]
                        tr[e_ < 0] = tr[e_ < 0][:, ::-1]
                        P.append(q3)
                        N.append(np.tile([0.0, 1.0, 0.0], (len(q3), 1)))
                        T.append(tr + o)
                        o += len(q3)
                    for ri, r_ in enumerate(rs):
                        ccw = ((np.roll(r_[:, 0], -1) - r_[:, 0]) * (np.roll(r_[:, 1], -1) + r_[:, 1])).sum() < 0
                        r_ = r_ if (ccw == (ri == 0)) else r_[::-1]
                        a_, b_ = r_, np.roll(r_, -1, 0)
                        d_ = b_ - a_
                        n_ = np.c_[d_[:, 1], np.zeros(len(d_)), -d_[:, 0]] / np.maximum(np.hypot(*d_.T), 1e-6)[:, None]
                        M_ = len(a_)
                        q3 = np.concatenate(
                            [
                                np.c_[a_[:, 0], np.full(M_, y0 - lo), a_[:, 1]],
                                np.c_[b_[:, 0], np.full(M_, y0 - lo), b_[:, 1]],
                                np.c_[b_[:, 0], np.full(M_, y1 - lo), b_[:, 1]],
                                np.c_[a_[:, 0], np.full(M_, y1 - lo), a_[:, 1]],
                            ]
                        )
                        i_ = np.arange(M_)
                        tr = np.concatenate([np.c_[i_, i_ + M_, i_ + 2 * M_], np.c_[i_, i_ + 2 * M_, i_ + 3 * M_]])
                        n4 = np.tile(n_, (4, 1))
                        e_ = (np.cross(q3[tr[:, 1]] - q3[tr[:, 0]], q3[tr[:, 2]] - q3[tr[:, 0]]) * n4[tr[:, 0]]).sum(1)
                        tr[e_ < 0] = tr[e_ < 0][:, ::-1]
                        P.append(q3)
                        N.append(n4)
                        T.append(tr + o)
                        o += len(q3)
            grp = grp[:0]
        for g in grp:
            if fh[g]:
                continue
            q = v[fs[g] : fe[g]]
            if np.allclose(q[0], q[-1]):
                q = q[:-1]
            if len(q) < 3:
                continue
            d = np.roll(q, -1, 0)
            n = np.array(
                [
                    ((q[:, 1] - d[:, 1]) * (q[:, 2] + d[:, 2])).sum(),
                    ((q[:, 2] - d[:, 2]) * (q[:, 0] + d[:, 0])).sum(),
                    ((q[:, 0] - d[:, 0]) * (q[:, 1] + d[:, 1])).sum(),
                ]
            )
            A = np.linalg.norm(n) / 2
            if A < (0.6 if heavy else 0.02):
                continue
            n /= 2 * A
            if n[1] < -0.9:
                continue  # undersides
            if len(q) == 3:
                tr = np.array([[0, 1, 2]])
            else:
                ax = np.argmax(np.abs(n))
                uv = np.delete(q, ax, 1)
                tr = earcut.triangulate_float64(uv, np.array([len(q)], np.uint32)).reshape(-1, 3)
                if not len(tr):
                    continue
                e = np.cross(q[tr[0][1]] - q[tr[0][0]], q[tr[0][2]] - q[tr[0][0]])
                if e @ n < 0:
                    tr = tr[:, ::-1]
            P.append(q - [0, lo, 0])
            N.append(np.repeat(n[None], len(q), 0))
            T.append(tr.astype(np.int64) + o)
            o += len(q)
        if not P:
            continue
        P, N, T = np.concatenate(P), np.concatenate(N), np.concatenate(T)
        mat = np.where(N[:, 1] > 0.5, mats['roof_gravel'], wall)
        add(P, N, mat, 0, T)
    return nb, V, I, C


if __name__ != '__main__':
    raise SystemExit
from concurrent.futures import ProcessPoolExecutor
import multiprocessing as mp

nb = 0
with ProcessPoolExecutor(6, mp_context=mp.get_context('fork')) as ex:
    for n_, V_, I_, C_ in ex.map(tile, TILES):
        nb += n_
        V += V_
        I += [i + off for i in I_]
        C += C_
        off += sum(map(len, V_))
print('buildings', nb, 'tris', sum(map(len, I)))

roads = []
lines = []
els = json.load(open('.cache/raw/osm/roads.json'))['elements']
ND = {e['id']: (e['lat'], e['lon']) for e in els if e['type'] == 'node'}
W = {
    'motorway': 14,
    'trunk': 13,
    'primary': 14,
    'secondary': 13,
    'tertiary': 11,
    'residential': 8.5,
    'unclassified': 8,
    'service': 4.5,
    'living_street': 7,
}
for e in els:
    h = e.get('tags', {}).get('highway')
    if e['type'] != 'way' or h not in W or e['tags'].get('layer', '0') not in ('0', '1') or e['tags'].get('tunnel'):
        continue
    q = np.array([ND[n] for n in e['nodes'] if n in ND])
    x, z = ll2w(q[:, 0], q[:, 1])
    if len(x) < 2:
        continue
    if x.max() < X0 or x.min() > X1 or z.max() < Z0 or z.min() > Z1:
        continue
    L = LineString(np.c_[x, z])
    lanes = int(''.join(c for c in e['tags'].get('lanes', '0').split(';')[0] if c.isdigit()) or 0)
    roads.append(L.buffer(max(W[h], lanes * 3.4 + 1) / 2, cap_style='flat' if h == 'service' else 'round'))
    if h not in ('service',) and e['tags'].get('oneway') != 'yes':
        lines.append(L)
clip = box(X0, Z0, X1, Z1)
road = unary_union(roads).buffer(5).buffer(-5).intersection(clip)
side = clip.difference(road)


def flat(poly, y, mat):
    for g in getattr(poly, 'geoms', [poly]):
        if g.geom_type != 'Polygon' or g.area < 0.05:
            continue
        rings = [np.array(g.exterior.coords)[:-1]] + [np.array(i.coords)[:-1] for i in g.interiors]
        q = np.concatenate(rings)
        tr = (
            earcut.triangulate_float64(q, np.cumsum([len(r) for r in rings]).astype(np.uint32))
            .reshape(-1, 3)
            .astype(np.int64)
        )
        if not len(tr):
            continue
        p = np.c_[q[:, 0], np.full(len(q), y), q[:, 1]]
        e = np.cross(p[tr[:, 1]] - p[tr[:, 0]], p[tr[:, 2]] - p[tr[:, 0]])[:, 1]
        tr[e < 0] = tr[e < 0][:, ::-1]
        add(p, np.tile([0.0, 1.0, 0.0], (len(p), 1)), mat, 0, tr)


def curb(poly):
    for g in getattr(poly, 'geoms', [poly]):
        if g.geom_type != 'Polygon':
            continue
        for r in [g.exterior, *g.interiors]:
            q = np.array(r.coords)
            a, b = q[:-1], q[1:]
            d = b - a
            L = np.hypot(*d.T)
            k = L > 0.05
            a, b, d, L = a[k], b[k], d[k], L[k]
            n = np.c_[d[:, 1] / L, np.zeros(len(d)), -d[:, 0] / L]
            m = (a + b) / 2 + n[:, [0, 2]] * 0.05
            s = np.where(shapely.contains_xy(road, m[:, 0], m[:, 1]), 1, -1)[:, None]
            n = n * s
            N = len(a)
            p = np.concatenate(
                [
                    np.c_[a[:, 0], np.zeros(N), a[:, 1]],
                    np.c_[b[:, 0], np.zeros(N), b[:, 1]],
                    np.c_[b[:, 0], np.full(N, 0.15), b[:, 1]],
                    np.c_[a[:, 0], np.full(N, 0.15), a[:, 1]],
                ]
            )
            i = np.arange(N)
            tr = np.concatenate([np.c_[i, i + N, i + 2 * N], np.c_[i, i + 2 * N, i + 3 * N]])
            e = (np.cross(p[tr[:, 1]] - p[tr[:, 0]], p[tr[:, 2]] - p[tr[:, 0]]) * np.tile(n, (4, 1))[tr[:, 0]]).sum(1)
            tr[e < 0] = tr[e < 0][:, ::-1]
            add(p, np.tile(n, (4, 1)), mats['curb'], 0, tr)


g = 77.5
for ix in range(int((X1 - X0) / g)):
    for iz in range(int((Z1 - Z0) / g) + 1):
        c = box(X0 + ix * g, Z0 + iz * g, X0 + ix * g + g, min(Z1, Z0 + iz * g + g))
        if c.area < 1:
            continue
        flat(road.intersection(c), 0.0, mats['asphalt'])
        flat(side.intersection(c), 0.15, mats['sidewalk'])
curb(road)
flat(
    unary_union(
        [L.buffer(0.22, cap_style='flat').difference(L.buffer(0.1, cap_style='flat')) for L in lines]
    ).intersection(road),
    0.012,
    mats['paint_yellow'],
)
V, I, C = np.concatenate(V), np.concatenate(I), np.concatenate(C)
arrays, meta = {}, []
for k, c in enumerate(np.unique(C)):
    t = I[C == c]
    u, inv = np.unique(t, return_inverse=True)
    vv = V[u]
    f = vv.view(np.float32)
    arrays[f'v{k}'] = vv.reshape(-1)
    arrays[f'i{k}'] = inv.reshape(-1).astype(np.uint32)
    meta.append({'min': f[:, :3].min(0).tolist(), 'max': f[:, :3].max(0).tolist(), 'tris': len(t)})
os.makedirs('public/lab', exist_ok=True)
n = pack.write('public/lab/downtown.pack', {'chunks': meta}, arrays)
print('chunks', len(meta), 'tris', sum(m['tris'] for m in meta), 'MB', round(n / 1e6, 1))
