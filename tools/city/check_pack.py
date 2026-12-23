"""Checks a finished city directory against docs/modules/world-format.md.
  check_pack.py public/city            every tile (about 0.3 s each, four processes)
  check_pack.py public/city -2_1 0_0   only these tiles, plus all global files
Prints one line per kind of problem with the first examples. E = breaks the game or the picture, W = worth a look. Ends with `N errors, M warnings`; exit code 1 when N > 0."""

import collections, json, math, os, sys, time
from concurrent.futures import ProcessPoolExecutor
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from packing import MATS, PROP, PROPS, ROOT, TILE, oct_unpack, pack

U8, U16, U32, I8, I16, I32, F32 = np.uint8, np.uint16, np.uint32, np.int8, np.int16, np.int32, np.float32
found = collections.OrderedDict()  # (level, text) -> [count, examples]


def report(level, text, where, n=1):
    r = found.setdefault((level, text), [0, []])
    r[0] += int(n)
    len(r[1]) < 4 and r[1].append(str(where))


def E(bad, text, where=''):
    """bad: bool or bool array; where: example or function index -> example"""
    b = np.atleast_1d(np.asarray(bad))
    if b.any():
        i = np.flatnonzero(b)
        [report('E', text, where(int(k)) if callable(where) else where, 0) for k in i[:4]]
        found['E', text][0] += len(i)


def W(bad, text, where=''):
    b = np.atleast_1d(np.asarray(bad))
    if b.any():
        i = np.flatnonzero(b)
        [report('W', text, where(int(k)) if callable(where) else where, 0) for k in i[:4]]
        found['W', text][0] += len(i)


def shape(a, name, dtype, *dims, need=True, file=''):
    """Array present with this type and shape (None = any length)? Returns it, or an empty one."""
    x = a.get(name)
    empty = np.zeros([d or 0 for d in dims], dtype)
    if x is None:
        E(need, 'array missing', f'{file} {name}')
        return empty
    if x.dtype != dtype:
        E(True, 'wrong type', f'{file} {name}: {x.dtype}, want {np.dtype(dtype)}')
        return empty
    width = int(np.prod([d for d in dims[1:]])) if len(dims) > 1 else 1
    if x.size % width or (dims[0] is not None and x.size != dims[0] * width):
        E(True, 'wrong shape', f'{file} {name}: {x.shape}, want {dims}')
        return empty
    return x.reshape(-1, *dims[1:])


def rows(a, name, dtype, n, *width, file='global.pack'):
    """CSR pair name_at, name"""
    at = shape(a, name + '_at', U32, n + 1, file=file).astype(np.int64)
    v = shape(a, name, dtype, None, *width, need=len(at) > 0 and at[-1:].sum() > 0, file=file)
    if len(at):
        E(np.diff(at) < 0, 'CSR offsets go down', lambda i: f'{name}_at[{i}]')
        E(
            at[0] != 0 or at[-1] != len(v),
            'CSR offsets do not match the data',
            f'{name}: {at[0]}..{at[-1]}, {len(v)} rows',
        )
    return at, v


def ids(x, n, text, name, none=False):
    x = np.asarray(x).astype(np.int64)
    E(
        (x >= n) | (x < (-1 if none else 0)), text, lambda i: f'{name}[{i}] = {x.reshape(-1)[i]}, only {n}'
    ) if x.ndim == 1 else ids(x.reshape(-1), n, text, name, none)


def heading(p):
    return np.arctan2(-p[..., 0], -p[..., 2])


spot = lambda p: [round(float(v), 1) for v in p]
turn = lambda a, b: np.abs((a - b + np.pi) % (2 * np.pi) - np.pi)


# ------------------------------------------------------------------------------------------------ point queries on
# triangle meshes
class Mesh:
    """Triangles hashed into 4 m cells for vertical point queries."""

    def __init__(s, v, i, size=4.0):
        s.v = np.ascontiguousarray(v.reshape(-1, 8)[:, :3]).view(F32).astype(float)
        s.t = i.reshape(-1, 3).astype(np.int64)
        s.size = size
        p = s.v[s.t]
        lo, hi = np.floor(p.min(1)[:, [0, 2]] / size).astype(int), np.floor(p.max(1)[:, [0, 2]] / size).astype(int)
        nx, nz = (hi - lo + 1).T if len(p) else (np.zeros(0, int),) * 2
        k = nx * nz
        tri = np.repeat(np.arange(len(k)), k)
        q = np.arange(k.sum()) - np.repeat(np.cumsum(k) - k, k)
        key = (
            s.key(lo[tri, 0] + q % np.maximum(nx[tri], 1), lo[tri, 1] + q // np.maximum(nx[tri], 1))
            if len(tri)
            else np.zeros(0, np.int64)
        )
        o = np.argsort(key, kind='stable')
        s.k, s.i = key[o], tri[o]

    def key(s, x, z):
        return (np.asarray(x) + 100000) * 1000000 + np.asarray(z) + 100000

    def hits(s, xz):
        """-> point index, triangle index, height of every triangle above or below every point"""
        xz = np.asarray(xz, float).reshape(-1, 2)
        k = s.key(*np.floor(xz / s.size).astype(np.int64).T)
        a, b = np.searchsorted(s.k, k), np.searchsorted(s.k, k, 'right')
        n = b - a
        pi = np.repeat(np.arange(len(xz)), n)
        ti = s.i[np.arange(n.sum()) - np.repeat(np.cumsum(n) - n, n) + np.repeat(a, n)] if n.sum() else np.zeros(0, int)
        A, B, C = (s.v[s.t[ti, c]] for c in range(3))
        P = xz[pi]
        d = (B[:, 0] - A[:, 0]) * (C[:, 2] - A[:, 2]) - (B[:, 2] - A[:, 2]) * (C[:, 0] - A[:, 0])
        ok = np.abs(d) > 1e-9
        dd = np.where(ok, d, 1)
        u = ((P[:, 0] - A[:, 0]) * (C[:, 2] - A[:, 2]) - (P[:, 1] - A[:, 2]) * (C[:, 0] - A[:, 0])) / dd
        v = ((B[:, 0] - A[:, 0]) * (P[:, 1] - A[:, 2]) - (B[:, 2] - A[:, 2]) * (P[:, 0] - A[:, 0])) / dd
        ok &= (u >= -1e-9) & (v >= -1e-9) & (u + v <= 1 + 1e-9)
        y = A[:, 1] + (B[:, 1] - A[:, 1]) * u + (C[:, 1] - A[:, 1]) * v
        return pi[ok], ti[ok], y[ok]

    def nearest(s, p):
        """height difference to the closest surface under or over each point xyz, inf when there is none"""
        p = np.asarray(p, float).reshape(-1, 3)
        i, _, y = s.hits(p[:, [0, 2]])
        d = np.full(len(p), np.inf)
        np.minimum.at(d, i, np.abs(y - p[i, 1]))
        return d


# ------------------------------------------------------------------------------------------------ one tile
def mesh(a, v, i, file, mats=None):
    """structure of one vertex + index pair; -> (words, triangles, positions, normals, geometric normals * 2 area)"""
    if v not in a and i not in a:
        return None
    w = shape(a, v, U32, None, 8, file=file)
    t = shape(a, i, U32, None, 3, file=file).astype(np.int64)
    if not len(w) or not len(t):
        return None
    if t.max() >= len(w):
        E(True, 'index beyond the vertices', f'{file} {i}: {t.max()} of {len(w)}')
        return None
    p = np.ascontiguousarray(w[:, :3]).view(F32).astype(float)
    uv = np.ascontiguousarray(w[:, 4:6]).view(F32)
    E(~np.isfinite(p).all(1) | ~np.isfinite(uv).all(1), 'vertex is not a number', lambda k: f'{file} {v}[{k}]')
    if mats:
        E(w[:, 6] >= mats, 'material index too high', lambda k: f'{file} {v}[{k}].mat = {w[k, 6]}, only {mats}')
    g = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
    n = oct_unpack(w[:, 3])[t[:, 0]]
    area = np.linalg.norm(g, axis=1)
    W(
        file != 'far.pack' and area.max(initial=0) > 40000,
        'triangle larger than 2 ha (culling, precision)',
        f'{file} {i}',
    )
    E(
        (area > 0.02) & (i != 'li') & ((g * n).sum(1) < -0.02 * area),
        'triangle wound against its normal (invisible)',
        lambda k: f'{file} {i}[{k}] at {np.round(p[t[k, 0]], 1).tolist()}',
    )
    return w, t, p, n, g


def inside(p, box, tol):
    return (p[:, 0] < box[0] - tol) | (p[:, 0] > box[2] + tol) | (p[:, 2] < box[1] - tol) | (p[:, 2] > box[3] + tol)


def tile(job):
    d, row, G = job
    found.clear()
    ix, iz = row['ix'], row['iz']
    name = f'{ix}_{iz}'
    B = (ix * TILE, iz * TILE, (ix + 1) * TILE, (iz + 1) * TILE)
    stat = {}
    near, lod = {}, {}
    nm = len(MATS)
    at = spot
    for sub, key in (('tiles', 'bytes'), ('lod', 'lod')):
        f = f'{d}/{sub}/{name}.pack'
        if row[key]:
            if not os.path.exists(f):
                E(True, 'file listed in index.json is missing', f'{sub}/{name}.pack')
                continue
            E(os.path.getsize(f) != row[key], 'file size differs from index.json', f'{sub}/{name}.pack')
            try:
                meta, a = pack.read(f)
            except Exception as x:
                E(True, 'file cannot be read', f'{sub}/{name}.pack: {x}')
                continue
            E(meta.get('ix') != ix or meta.get('iz') != iz, 'meta.ix or meta.iz wrong', f'{sub}/{name}.pack')
            (near if sub == 'tiles' else lod).update(a)
            W(row[key] > 4e6, 'file over 4 MB', f'{sub}/{name}.pack')
        else:
            E(os.path.exists(f), 'file exists but index.json says 0 bytes', f'{sub}/{name}.pack')
    known = (
        'gv gi mv mi dv di bv bi sb sp sn pt pp pv pn kp'.split(),
        'cv ci lv li ev ei wv wi tt tp pt pp pv pn wl wk'.split(),
    )
    for a, k, sub in ((near, known[0], 'tiles'), (lod, known[1], 'lod')):
        [W(x not in k, 'array the game does not know', f'{sub}/{name} {x}') for x in a]
    M = {
        k: mesh(a, k + 'v', k + 'i', name, m)
        for a, ks in (
            (near, {'g': nm, 'm': nm, 'd': nm, 'b': G['nb']}),
            (lod, {'c': G['nb'], 'l': nm, 'e': nm, 'w': 4}),
        )
        for k, m in ks.items()
    }
    stat['tris'] = {k: len(m[1]) for k, m in M.items() if m}
    ys = [m[2][:, 1] for m in M.values() if m]
    ys and E(
        min(y.min() for y in ys) < row['ymin'] - 0.1 or max(y.max() for y in ys) > row['ymax'] + 0.1,
        'ymin/ymax do not cover the geometry',
        name,
    )
    surf = []
    # ground: inside the box, facing up, exactly one layer
    for k, tol in (('g', 0.01), ('l', 0.01)):
        if not M[k]:
            W(k == 'g' and row['bytes'] and G['region_hits'], 'tile without ground', name)
            continue
        w, t, p, n, g = M[k]
        E(inside(p, B, tol), 'ground vertex outside its tile', lambda i: f'{name} {k}v {at(p[i])}')
        area = np.linalg.norm(g, axis=1)
        E(
            (g[:, 1] < -1e-3 * area) & (area > 0.02),
            'ground triangle facing down',
            lambda i: f'{name} {k}i {at(p[t[i, 0]])}',
        )
        q = G['samples']
        hit = Mesh(w, t)
        i, _, y = hit.hits(q)
        c = np.bincount(i, minlength=len(q))
        miss = c == 0
        E(
            miss.mean() > 0.002 if len(q) else False,
            'holes in the ground' if k == 'g' else 'holes in the simple ground',
            f'{name}: {miss.mean() * 100:.1f}% of samples, first at {at(q[np.argmax(miss)])}' if miss.any() else '',
        )
        two = c > 1
        E(
            two.mean() > 0.002 if len(q) else False,
            'ground lies in two layers' if k == 'g' else 'simple ground lies in two layers',
            f'{name}: {two.mean() * 100:.1f}% of samples, first at {at(q[np.argmax(two)])}' if two.any() else '',
        )
        h = np.full(len(q), np.nan)
        h[i] = y
        if k == 'g':
            stat['ground'] = h
            surf.append(hit)
            ext = w[:, 7]
            cl = (ext >> 8) & 255
            E((cl > 12) & (cl != 255), 'road class above 12 in ground extra', lambda i: f'{name} gv[{i}]: {cl[i]}')
        elif 'ground' in stat:
            dy = np.abs(h - stat['ground'])
            W(np.nan_to_num(dy) > 0.6, 'simple ground more than 0.6 m off', lambda i: f'{at(q[i])}: {dy[i]:.1f} m')
    G_ = Mesh(near['gv'], near['gi']) if M['g'] else None
    stat.pop('ground', None)
    if M['d']:
        w, t, p, n, g = M['d']
        drive = ((w[:, 7] >> 8) & 255)[t[:, 0]] < 9
        out = inside(p, B, 0.01)[t].any(1)
        E(drive & out, 'drivable deck outside its tile', lambda i: f'{name} di[{i}] {at(p[t[i, 0]])}')
        E(
            drive & (g[:, 1] <= 0) & (np.linalg.norm(g, axis=1) > 0.02),
            'drivable deck facing down',
            lambda i: f'{name} di[{i}] {at(p[t[i, 0]])}',
        )
        surf.append(Mesh(w, t[drive])) if drive.any() else None
    if M['m'] and surf:
        w, t, p, n, g = M['m']
        c = p[t].mean(1)
        c = c[:: max(1, len(c) // 1500)]
        dy = np.min([s.nearest(c) for s in surf], 0)
        in_ = ~inside(c, B, -0.01)
        E(in_ & (dy > 0.12), 'marking not on the ground', lambda i: f'{name} {at(c[i])}: {dy[i]:.2f} m')
    # buildings
    for k in 'bc':
        if not M[k]:
            continue
        w, t, p, n, g = M[k]
        b = w[:, 6].astype(np.int64)
        if b.max() >= G['nb']:
            continue
        E((w[:, 7] >> 12) & 8 > 0, 'wall kind above 7', name)
        far = np.floor(G['bc'][b] / TILE).astype(int)
        E((far != (ix, iz)).any(1), 'building in the wrong tile (centre decides)', lambda i: f'{name}: building {b[i]}')
        y = p[:, 1] - G['bb'][b]
        E(
            (y < -6) | (y > G['bh'][b] + 25),
            'building vertex far from base or top',
            lambda i: f'{name}: building {b[i]}, {y[i]:.1f} m above base, height {G["bh"][b[i]]:.1f}',
        )
    for k, level, text in (
        ('b', E, 'building without walls: seen from afar, gone when near'),
        ('c', W, 'building without LOD1'),
    ):  # records without triangles
        gone = np.setdiff1d(G['own'], M[k][0][:, 6] if M[k] else [])
        level(gone >= 0, text, lambda i: f'{name}: building {int(gone[i])}, {len(gone)} of {len(G["own"])} here')
    if M['b'] and M['c']:
        feet = []
        for k in 'bc':
            w, _, p, *_ = M[k]
            b = w[:, 6].astype(np.int64)
            low = p[:, 1] < G['bb'][b] + 1.0
            u, j = np.unique(b[low], return_inverse=True)
            f = np.full((len(u), 4), -np.inf)
            q = p[low]
            [np.maximum.at(f[:, c], j, v) for c, v in enumerate((-q[:, 0], -q[:, 2], q[:, 0], q[:, 2]))]
            feet.append(dict(zip(u.tolist(), f)))
        both = [k for k in feet[0] if k in feet[1]]
        off = np.array([np.abs(feet[0][k] - feet[1][k]).max() for k in both])
        W(off > 0.4, 'LOD1 footprint differs from LOD0', lambda i: f'{name}: building {both[i]}, {off[i]:.1f} m')
    for k in 'bc':  # LOD0 is seen, LOD1 is what the car hits
        if M[k]:
            across(
                M[k],
                *G['cars'],
                name,
                'building stands across a ' if k == 'b' else 'LOD1 (the collider) stands across a ',
            )
    if 'sb' in near:
        sb = shape(near, 'sb', U32, None, file=name)
        sp = shape(near, 'sp', F32, len(sb), 8, file=name)
        sn = shape(near, 'sn', U32, len(sb), file=name)
        ids(sb, G['nb'], 'building index too high', f'{name} sb')
        ids(sn, G['nbs'], 'string id too high', f'{name} sn')
        E(
            np.abs(np.hypot(sp[:, 3], sp[:, 4]) - 1) > 0.01,
            'storefront direction is not a unit vector',
            lambda i: f'{name} sp[{i}]',
        )
        W(
            (sp[:, 5] < 1) | (sp[:, 5] > 60) | (sp[:, 6] < 2) | (sp[:, 6] > 12),
            'odd storefront size',
            lambda i: f'{name} sp[{i}] {sp[i, 5]:.1f} x {sp[i, 6]:.1f} m',
        )
        E((sp[:, 7] < 0) | (sp[:, 7] > 15), 'storefront kind above 15', name)
    # things standing around
    for a, sub in ((near, 'tiles'), (lod, 'lod')):
        if 'pt' not in a:
            continue
        pt = shape(a, 'pt', U16, None, file=name).astype(int)
        pp = shape(a, 'pp', F32, len(pt), 4, file=name)
        pv = shape(a, 'pv', U32, len(pt), file=name)
        pn = shape(a, 'pn', U32, len(pt), need=False, file=name)
        ids(pt, len(G['types']), 'prop type too high', f'{sub}/{name} pt')
        E(~np.isfinite(pp).all(1), 'prop position is not a number', lambda i: f'{name} pp[{i}]')
        if pt.max(initial=0) >= len(G['types']) or not len(pp):
            continue
        T = [G['types'][k] for k in pt]
        tall = np.array([PROPS[PROP[q]]['far'] > 450 if q in PROP else False for q in T])
        E(tall != (sub == 'lod'), 'prop in the wrong file (far > 450 belongs to lod)', lambda i: f'{sub}/{name} {T[i]}')
        E(
            inside(np.c_[pp[:, 0], pp[:, 1], pp[:, 2]], B, 0.01),
            'prop outside its tile',
            lambda i: f'{sub}/{name} {T[i]} {at(pp[i])}',
        )
        sig = np.array([q in ('signal_mast', 'signal_pole') for q in T])
        s = (pv & 0xFFFF).astype(int)
        if len(pv) == len(pt):
            E(sig & (s >= G['ns']), 'signal prop with a bad signal index', lambda i: f'{name} pv[{i}] = {pv[i]:#x}')
            ok = sig & (s < G['ns'])
            ng = np.where(ok, G['ng'][np.minimum(s, max(G['ns'] - 1, 0))] if G['ns'] else 0, 99)
            [
                E(ok & (q != 15) & (q >= ng), 'signal prop with a bad group', lambda i: f'{name} pv[{i}] = {pv[i]:#x}')
                for q in ((pv >> 16 & 15).astype(int), (pv >> 20 & 15).astype(int))
            ]
        len(pn) and (
            ids((pn & 0xFFFF), G['nst'], 'string id too high', f'{name} pn'),
            ids((pn >> 16), G['nst'], 'string id too high', f'{name} pn'),
        )
        if surf:
            dy = np.min([m.nearest(pp[:, :3]) for m in surf], 0)
            hi = np.array([q in FREE for q in T])
            W(
                ~hi & (dy > 0.5) & np.isfinite(dy),
                'prop floating or buried',
                lambda i: f'{name} {T[i]} {at(pp[i, :3])}: {dy[i]:.1f} m',
            )
    if 'tt' in lod:
        tt = shape(lod, 'tt', U8, None, file=name)
        tp = shape(lod, 'tp', F32, len(tt), 5, file=name)
        bush = G['bush']
        ids(tt, len(bush), 'tree species too high', f'{name} tt')
        E(inside(tp[:, :3], B, 0.01), 'tree outside its tile', lambda i: f'{name} tp[{i}] {at(tp[i])}')
        W(
            (tp[:, 3] < np.where(bush[np.minimum(tt, len(bush) - 1)], 0.2, 2))
            | (tp[:, 3] > 35)
            | (tp[:, 4] < 0.5)
            | (tp[:, 4] > 14),
            'odd tree size',
            lambda i: f'{name} tp[{i}] {tp[i, 3]:.1f} m, crown {tp[i, 4]:.1f} m',
        )
        if G_:
            i, t_, y = G_.hits(tp[:, [0, 2]])
            ex = near['gv'].reshape(-1, 8)[near['gi'].reshape(-1, 3)[t_, 0], 7]
            road = np.zeros(len(tp), bool)
            c = (ex >> 8) & 255
            e = np.zeros(len(tp))
            mat = near['gv'].reshape(-1, 8)[near['gi'].reshape(-1, 3)[t_, 0], 6]
            road[i] = np.isin(mat, ROADISH) & (c < 9) & (c > 0)
            W(road, 'tree on a road', lambda i: f'{name} {at(tp[i, :3])}')
            dy = G_.nearest(tp[:, :3])
            W(
                np.isfinite(dy) & (dy > 0.5),
                'tree floating or buried',
                lambda i: f'{name} {at(tp[i, :3])}: {dy[i]:.1f} m',
            )
    if 'wl' in lod:
        wl = shape(lod, 'wl', F32, None, 8, file=name)
        wk = shape(lod, 'wk', U8, len(wl), file=name)
        E(wk > 3, 'wire kind above 3', name)
        L = np.linalg.norm(wl[:, :3] - wl[:, 4:7], axis=1)
        W((L < 2) | (L > 90), 'odd wire length', lambda i: f'{name} wl[{i}] {L[i]:.0f} m')
        E(inside(wl[:, :3], B, 0.01), 'wire outside its tile', name)
    if 'kp' in near:
        kp = shape(near, 'kp', F32, None, 4, file=name)
        E(inside(kp[:, :3], B, 0.01), 'parking stall outside its tile', name)
        surf and W(
            np.min([m.nearest(kp[:, :3]) for m in surf], 0) > 0.5,
            'parking stall floating or buried',
            lambda i: f'{name} {at(kp[i])}',
        )
    for k, (p, who) in G['on'].items():  # lanes, walks, stops, POIs must lie on the surface
        if len(p) and surf:
            dy = np.min([m.nearest(p) for m in surf], 0)
            lim = 0.25 if k != 'walk' else 0.4
            E(
                dy > lim,
                f'{k} point not on a surface',
                lambda i: f'{k} {who[i]} {at(p[i])}: ' + (f'{dy[i]:.2f} m' if np.isfinite(dy[i]) else 'nothing there'),
            )
    return dict(found), stat


def across(m, seg, who, street, name, text):
    """Walls that a car would run into: they cross a lane somewhere between 0.5 and 3.4 m above it."""
    import shapely

    w, t, p, n, g = m
    up = np.abs(g[:, 1]) < 0.05 * np.linalg.norm(g, axis=1)
    q = p[t[up]]
    if not len(q) or not len(seg):
        return
    d = np.linalg.norm(q[:, [1, 2, 0]][:, :, [0, 2]] - q[:, :, [0, 2]], axis=2)
    a = d.argmax(1)
    r = np.arange(len(q))
    A, B = q[r, a], q[r, (a + 1) % 3]
    tree = shapely.STRtree(shapely.linestrings(np.stack([A[:, [0, 2]], B[:, [0, 2]]], 1)))
    i, j = tree.query(shapely.linestrings(seg[:, :, [0, 2]]), predicate='intersects')
    y = seg[i, :, 1].mean(1)
    hit = (q[j, :, 1].min(1) < y + 3.4) & (q[j, :, 1].max(1) > y + 0.5)
    i, j = i[hit], j[hit]
    b = w[t[up][j, 0], 6]
    seen = {}
    for k, l, c in zip(b.tolist(), who[i].tolist(), seg[i].mean(1)):
        seen.setdefault((k, bool(street[l])), (l, c))
    for on, level in ((True, E), (False, W)):
        L = [(k, *v) for (k, o), v in seen.items() if o == on]
        level(
            np.ones(len(L), bool),
            text + ('street' if on else 'lane or driveway'),
            lambda q: f'{name}: building {L[q][0]}, lane {L[q][1]} at {spot(L[q][2])}',
        ) if L else None


ROADISH = [
    MATS[k] for k in ('asphalt', 'asphalt_new', 'asphalt_patch', 'asphalt_highway') if k in MATS
]  # not concrete: rows of trees stand in it beside the tracks of Spadina and Queens Quay
FREE = {
    'lamp_highway',
    'gantry',
    'boat',
    'ferry',
    'dock',
    'billboard',
    'pigeons',
    'gull',
    'sign_overhead',
    'wire',
    'crane',
}


# ------------------------------------------------------------------------------------------------ whole city
def main(d, only):
    T0 = time.time()
    rng = np.random.default_rng(1)
    idx = json.load(open(f'{d}/index.json'))
    E(idx.get('version') != 1, 'index.json version is not 1', idx.get('version'))
    E(idx.get('tile') != 256, 'index.json tile is not 256', idx.get('tile'))
    types = idx['propTypes']
    E([t not in PROP for t in types], 'prop type not in data/props.json', lambda i: types[i])
    keys = [(r['ix'], r['iz']) for r in idx['tiles']]
    E(len(set(keys)) != len(keys), 'tile listed twice', '')
    E(
        [not set('ix iz ymin ymax bytes lod'.split()) <= set(r) for r in idx['tiles']],
        'tile row incomplete',
        lambda i: idx['tiles'][i],
    )
    g, a = pack.read(f'{d}/global.pack')
    S = g['strings']
    ns = len(S)
    E(S[0] != '', 'strings[0] must be empty', 'global.pack')
    E(ns > 65535, 'more than 65535 strings', 'global.pack')
    A = lambda n, t, *s, **k: shape(a, n, t, *s, file='global.pack', **k)
    # terrain
    h = g['H']
    H = A('H', F32, h['h'], h['w']) if a.get('H') is None else a['H']
    E(H.shape != (h['h'], h['w']) or H.dtype != F32, 'H does not match meta.H', H.shape)
    E(~np.isfinite(H).ravel(), 'hole in H', lambda i: divmod(i, h['w']))
    lc = a.get('landcls')
    E(lc is None or lc.shape != H.shape or lc.dtype != U8 or lc.max() > 7, 'landcls wrong', 'global.pack')
    # roads
    np_ = A('node_pos', F32, None, 3)
    N = len(np_)
    nsig, ctrl = A('node_signal', I32, N), A('node_ctrl', U8, N)
    ab = A('edge_ab', U32, None, 2).astype(int)
    M = len(ab)
    ids(ab, N, 'node index too high', 'edge_ab')
    en = A('edge_name', U32, M)
    ids(en, ns, 'string id too high', 'edge_name')
    cls = A('edge_cls', U8, M)
    ids(cls, len(g['classes']), 'road class too high', 'edge_cls')
    lim, el, fl, ew, lay, eh = (
        A('edge_limit', U8, M),
        A('edge_lanes', U8, M, 2),
        A('edge_flags', U16, M),
        A('edge_width', F32, M),
        A('edge_layer', I8, M),
        A('edge_hood', U8, M),
    )
    eat, ep = rows(a, 'edge_pts', F32, M, 3)
    W((lim < 5) | (lim > 110), 'odd speed limit', lambda i: f'edge {i}: {lim[i]}')
    W((ew < 2) | (ew > 60), 'odd street width', lambda i: f'edge {i} {S[en[i]]}: {ew[i]:.1f}')
    W((en == 0) & (cls < 6), 'street without a name', lambda i: f'edge {i} at {ep[eat[i]].round().tolist()}')
    W((fl & 1 > 0) & (el[:, 1] > 0), 'one-way edge with lanes against it', lambda i: f'edge {i}')
    if M:
        E(np.diff(eat) < 2, 'edge with fewer than 2 points', lambda i: f'edge {i}')
        da, db = (
            np.linalg.norm(ep[eat[:-1]] - np_[ab[:, 0]], axis=1),
            np.linalg.norm(ep[eat[1:] - 1] - np_[ab[:, 1]], axis=1),
        )
        E(
            np.maximum(da, db) > 0.05,
            'edge does not end at its nodes',
            lambda i: f'edge {i} {S[en[i]]}: {max(da[i], db[i]):.2f} m',
        )
    deg = np.bincount(ab.ravel(), minlength=N)
    W(deg == 0, 'node without edges', lambda i: f'node {i}')
    comp = components(N, ab)
    main_ = comp == np.bincount(comp[deg > 0]).argmax()
    W(
        (~main_ & (deg > 0)).sum() > 0.05 * N,
        'road graph falls apart',
        f'{(~main_ & (deg > 0)).sum()} of {N} nodes not connected to the main part',
    )
    # signals
    sp = A('sig_pos', F32, None, 3)
    nS = len(sp)
    st = A('sig_time', F32, nS, 2)
    gat, gr = rows(a, 'sig_groups', F32, nS, 3)
    gk, gy = A('sig_group_kind', U8, len(gr)), A('sig_group_yaw', F32, len(gr))
    ng = np.diff(gat)
    own = np.repeat(np.arange(nS), ng)
    ids(nsig, nS, 'signal index too high', 'node_signal', none=True)
    E(gk > 4, 'signal group kind above 4', '')
    E(st[:, 0] < 20, 'signal cycle under 20 s', lambda i: f'signal {i}: {st[i, 0]}')
    E(
        (gr[:, 0] < 0)
        | (gr[:, 0] >= st[own, 0])
        | (gr[:, 1] < 0)
        | (gr[:, 1] > st[own, 0])
        | (gr[:, 2] < 0)
        | (gr[:, 2] > 40),
        'signal window outside the cycle',
        lambda i: f'signal {own[i]}: {gr[i].tolist()} of {st[own[i], 0]}',
    )
    E(ng > 15, 'more than 15 signal groups', lambda i: f'signal {i}')
    conflicts(gat, gr, gk, gy, st)
    E(
        (ctrl == 1) != (nsig >= 0),
        'node_ctrl 1 and node_signal disagree',
        lambda i: f'node {i}: ctrl {ctrl[i]}, signal {nsig[i]}',
    )
    d_ = np.linalg.norm(sp[np.maximum(nsig, 0)] - np_, axis=1) if nS else np.zeros(N)
    W((nsig >= 0) & (d_ > 45), 'signal far from its node', lambda i: f'node {i}: {d_[i]:.0f} m')
    # lanes
    le = A('lane_edge', I32, None)
    L = len(le)
    ld, lk, lt, ll, ls, lst, lsi, lg = (
        A('lane_dir', I8, L),
        A('lane_kind', U8, L),
        A('lane_turn', U8, L),
        A('lane_limit', U8, L),
        A('lane_side', I32, L, 2),
        A('lane_stop', F32, L),
        A('lane_signal', I32, L),
        A('lane_group', U8, L),
    )
    lat, lp = rows(a, 'lane_pts', F32, L, 3)
    nat, nx = rows(a, 'lane_next', U32, L)
    ids(le, M, 'edge index too high', 'lane_edge', none=True)
    ids(ls, L, 'lane index too high', 'lane_side', none=True)
    ids(nx, L, 'lane index too high', 'lane_next')
    ids(lsi, nS, 'signal index too high', 'lane_signal', none=True)
    E(lk > 4, 'lane kind above 4', '')
    E(lt > 3, 'lane turn above 3', '')
    E((le >= 0) != (ld != 0), 'lane_dir must be 0 exactly for connectors', lambda i: f'lane {i}')
    E(np.diff(lat) < 2, 'lane with fewer than 2 points', lambda i: f'lane {i}')
    at = spot
    if L and (np.diff(lat) >= 2).all() and (nx < L).all():
        p0, p1 = lp[lat[:-1]], lp[lat[1:] - 1]
        h0, h1 = heading(lp[lat[:-1] + 1] - p0), heading(p1 - lp[lat[1:] - 2])
        src = np.repeat(np.arange(L), np.diff(nat))
        nx = nx.astype(int)
        gap = np.linalg.norm(p1[src] - p0[nx], axis=1)
        E(
            gap > 0.05,
            'gap between a lane and its successor',
            lambda i: f'lane {src[i]} -> {nx[i]} at {at(p1[src[i]])}: {gap[i]:.2f} m',
        )
        b = turn(h1[src], h0[nx])
        W(
            b > 0.18,
            'kink between a lane and its successor',
            lambda i: f'lane {src[i]} -> {nx[i]} at {at(p1[src[i]])}: {math.degrees(b[i]):.0f} deg',
        )
        seg = np.linalg.norm(np.diff(lp, axis=0), axis=1)
        inner = np.ones(len(lp) - 1, bool)
        inner[lat[1:-1] - 1] = False
        lane_of = np.repeat(np.arange(L), np.diff(lat))
        E(inner & (seg < 1e-3), 'double point in a lane', lambda i: f'lane {lane_of[i]} at {at(lp[i])}')
        W(
            inner & (seg > 26),
            'lane points more than 25 m apart',
            lambda i: f'lane {lane_of[i]} at {at(lp[i])}: {seg[i]:.0f} m',
        )
        hd = heading(np.diff(lp, axis=0))
        k = inner[:-1] & inner[1:] & (seg[:-1] > 0.01) & (seg[1:] > 0.01)
        b2 = turn(hd[:-1], hd[1:])
        W(
            k & (b2 > 0.7),
            'sharp bend inside a lane',
            lambda i: f'lane {lane_of[i + 1]} at {at(lp[i + 1])}: {math.degrees(b2[i]):.0f} deg',
        )
        ends = (np.diff(nat) == 0) & (lk != 4) & (lk != 1)
        edge_nodes = np_[ctrl == 4]
        far = np.array([np.linalg.norm(edge_nodes - p, axis=1).min() if len(edge_nodes) else 1e9 for p in p1[ends]])
        i_ = np.flatnonzero(ends)
        W(far > 45, 'lane without successor inside the city', lambda i: f'lane {i_[i]} at {at(p1[i_[i]])}')
        W(
            (np.bincount(nx, minlength=L) == 0) & (le < 0) & (lk != 1),
            'connector nobody enters',
            lambda i: f'lane {i} at {at(p0[i])}',
        )  # streetcars may come out of a tunnel
        s = ls >= 0
        o = np.where(s, ls, 0)
        back = (ls[o[:, 0], 1] == np.arange(L)) | ~s[:, 0], (ls[o[:, 1], 0] == np.arange(L)) | ~s[:, 1]
        E(~(back[0] & back[1]), 'lane_side is not mutual', lambda i: f'lane {i}: {ls[i].tolist()}')
        q = s[:, 1] & (le >= 0)
        side = np.max(
            [
                ((p[o[:, 1]] - p)[:, [0, 2]] * np.stack([np.cos(h), -np.sin(h)], 1)).sum(1)
                for p, h in ((p0, h0), (p1, h1))
            ],
            0,
        )
        W(
            q & (side < 0.5),
            'right neighbour is not on the right',
            lambda i: f'lane {i} at {at(p0[i])}: {side[i]:.1f} m',
        )  # one may split off the other or merge into it: the wider end counts
        E(
            (lsi >= 0) & (lg >= np.where(lsi >= 0, ng[np.maximum(lsi, 0)] if nS else 0, 0)),
            'lane_group too high',
            lambda i: f'lane {i}: signal {lsi[i]} group {lg[i]}',
        )
        gi = np.where(lsi >= 0, gat[np.maximum(lsi, 0)] + lg, 0)
        ok = (lsi >= 0) & (gi < len(gr))
        dy = turn(gy[np.where(ok, gi, 0)], h1) if len(gr) else np.zeros(L)
        W(
            ok & (le >= 0) & (np.minimum(dy, np.pi - dy) > 0.6),
            'lane obeys a signal group of another direction',
            lambda i: f'lane {i} at {at(p1[i])}',
        )
        W((lsi >= 0) & (lst < 0) & (le >= 0), 'lane with a signal but no stop line', lambda i: f'lane {i}')
        W((lk[src] == 4), 'parking lane with a successor', lambda i: f'lane {src[i]}')
        n_ = collections.Counter(zip(src.tolist(), nx.tolist()))
        W(max(n_.values(), default=0) > 1, 'successor listed twice', '')
        drive = (lk == 0) | (lk == 2)
        has = np.zeros((M, 2), int)
        [np.add.at(has[:, c], le[drive & (ld == s_)], 1) for c, s_ in ((0, 1), (1, -1))]
        W(
            ((el > has) | ((el > 0) != (has > 0))).any(1) & (fl & 128 == 0),
            'edge_lanes differs from the lanes',
            lambda i: f'edge {i} {S[en[i]]}: says {el[i].tolist()}, has {has[i].tolist()}',
        )
        lc_ = components(L, np.c_[src, nx])
        car = drive.copy()
        big = np.bincount(lc_[car]).argmax()
        W(
            (car & (lc_ != big)).sum() > 0.03 * car.sum(),
            'car lanes fall apart',
            f'{(car & (lc_ != big)).sum()} of {car.sum()} not connected',
        )
    # walking
    wp = A('walk_pos', F32, None, 3)
    wab = A('walk_ab', U32, None, 2).astype(int)
    K = len(wab)
    ids(wab, len(wp), 'walk node too high', 'walk_ab')
    wk, ww, wsi, wg, we = (
        A('walk_kind', U8, K),
        A('walk_width', F32, K),
        A('walk_signal', I32, K),
        A('walk_group', U8, K),
        A('walk_edge', I32, K),
    )
    E(wk > 3, 'walk kind above 3', '')
    ids(wsi, nS, 'signal index too high', 'walk_signal', none=True)
    ids(we, M, 'edge index too high', 'walk_edge', none=True)
    wl = np.linalg.norm(wp[wab[:, 0]] - wp[wab[:, 1]], axis=1)
    E(wl < 0.05, 'walk segment of no length', lambda i: f'walk {i}')
    W((wk == 1) & (wl > 45), 'crosswalk longer than 45 m', lambda i: f'walk {i}: {wl[i]:.0f} m')
    q = wsi >= 0
    bad = q & (wg >= np.where(q, ng[np.maximum(wsi, 0)] if nS else 0, 0))
    E(bad, 'walk_group too high', lambda i: f'walk {i}')
    gi = np.where(q & ~bad, gat[np.maximum(wsi, 0)] + wg, 0)
    W(
        q & ~bad & (gk[gi] != 2 if len(gk) else False),
        'crosswalk obeys a group that is not for pedestrians',
        lambda i: f'walk {i}',
    )
    wc = components(len(wp), wab)
    W(
        np.bincount(wc).max(initial=0) < 0.9 * len(wp),
        'walking network falls apart',
        f'largest part has {np.bincount(wc).max(initial=0)} of {len(wp)} nodes',
    )
    # transit
    lines = g['lines']
    tl = A('track_line', U16, None, need=False)
    ids(tl, len(lines), 'line index too high', 'track_line')
    rows(a, 'track' if 'track' in a else 'track_pts', F32, len(tl), 3) if 'track_pts_at' in a else E(
        len(tl) > 0 and (a['track_at'][-1] != len(a['track_pts'])), 'CSR offsets do not match the data', 'track_at'
    )
    so = A('stop_pos', F32, None, 4)
    K2 = len(so)
    ids(A('stop_name', U32, K2), ns, 'string id too high', 'stop_name')
    ids(A('stop_refs', U32, K2), ns, 'string id too high', 'stop_refs')
    E(A('stop_kind', U8, K2) > 4, 'stop kind above 4', '')
    sl, ss = A('stop_lane', I32, K2), A('stop_s', F32, K2)
    ids(sl, L, 'lane index too high', 'stop_lane', none=True)
    if L:
        ln = np.zeros(len(lp))
        ln[1:] = np.linalg.norm(np.diff(lp, axis=0), axis=1)
        ln[lat[:-1]] = 0
        length = np.add.reduceat(ln, lat[:-1])
        E(
            (sl >= 0) & ((ss < 0) | (ss > length[np.maximum(sl, 0)] + 0.5)),
            'stop_s beyond its lane',
            lambda i: f'stop {i}: {ss[i]:.1f} of {length[sl[i]]:.1f}',
        )
    # places
    hn = A('hood_name', U32, None)
    ids(hn, ns, 'string id too high', 'hood_name')
    hat, hp = rows(a, 'hood', F32, len(hn), 2) if 'hood' in a else (a['hood_at'].astype(int), a['hood_pts'])
    E(hat[-1] != len(hp), 'CSR offsets do not match the data', 'hood_at')
    E((eh != 255) & (eh >= len(hn)), 'neighbourhood index too high', 'edge_hood')
    region = A('region', F32, None, 2)
    car_pts = np.isin(np.repeat(lk, np.diff(lat)), (0, 2)) if L else np.zeros(0, bool)
    from scipy.spatial import cKDTree

    dense, dh = densify(lp, lat, car_pts) if L else (np.zeros((0, 3)), np.zeros(0))
    tree = cKDTree(dense) if len(dense) else None
    seen = set()
    for p in [*g['pois'], {'id': 'spawn', 'name': 'spawn', 'kind': 'landmark', **idx['spawn']}]:
        E(p['id'] in seen, 'POI id used twice', p['id'])
        seen.add(p['id'])
        E(p['id'] != p['id'].lower() or ' ' in p['id'], 'POI id must be lower-case with hyphens', p['id'])
        E(p['kind'] not in KINDS, 'unknown POI kind', f'{p["id"]}: {p["kind"]}')
        if tree:
            dd, j = tree.query(p['pos'])
            E(dd > 1.2, 'POI not on a car lane', f'{p["id"]}: {dd:.1f} m away')
            W(
                dd <= 1.2 and turn(p['yaw'], dh[j]) > 0.35,
                'POI does not face along its lane',
                f'{p["id"]}: {math.degrees(turn(p["yaw"], dh[j])):.0f} deg',
            )
    m = g['map']
    for n, k in (('mapb', None), ('mapa', 'mapa_kind'), ('mapl', 'mapl_kind')):
        at_ = A(n + '_at', U32, None).astype(int)
        v = A(n, I16, None, 2)
        E(len(at_) and (at_[-1] != len(v) or (np.diff(at_) < 0).any()), 'CSR offsets do not match the data', n)
        k and E(len(A(k, U8, None)) != len(at_) - 1, 'wrong shape', k)
    # buildings and skyline
    bm, b = pack.read(f'{d}/buildings.pack')
    nb = bm['count']
    Q = {
        k: shape(b, k, t, nb, file='buildings.pack')
        for k, t in {
            **dict.fromkeys('base height cx cz ax az ex ez'.split(), F32),
            **dict.fromkeys('cls levels era wall hood'.split(), U8),
            **dict.fromkeys('seed flags name cid street'.split(), U32),
        }.items()
    }
    E(bm['strings'][0] != '', 'strings[0] must be empty', 'buildings.pack')
    [ids(Q[k], len(bm['strings']), 'string id too high', f'buildings {k}') for k in ('name', 'street')]
    E(np.abs(np.hypot(Q['ax'], Q['az']) - 1) > 0.01, 'building axis is not a unit vector', lambda i: f'building {i}')
    E(
        (Q['height'] <= 0) | (Q['height'] > 560),
        'impossible building height',
        lambda i: f'building {i}: {Q["height"][i]}',
    )
    W((Q['ex'] < 0.4) | (Q['ez'] < 0.4) | (Q['ex'] > 250), 'odd building extent', lambda i: f'building {i}')
    bc = json.load(open(f'{ROOT}/data/building_classes.json'))
    E(Q['cls'] >= len(bc['classes']), 'building class too high', '')
    E(Q['wall'] >= len(bc['walls']), 'wall hint too high', '')
    E(Q['era'] >= len(bc['eras']), 'era too high', '')
    _, f = pack.read(f'{d}/far.pack')
    far = {k: mesh(f, k + 'v', k + 'i', 'far.pack', x) for k, x in (('s', nb), ('f', nb), ('l', len(MATS)), ('w', 4))}
    if far['s']:
        fs = shape(f, 'st', I32, None, 4, file='far.pack')
        E(
            fs[:, 3].sum() != f['si'].size or (np.diff(fs[:, 2]) < 0).any() or (fs[:, 3] % 3).any(),
            'far.pack st does not cover si',
            '',
        )
        E(
            [(x, z) not in set(keys) for x, z in fs[:, :2].tolist()],
            'far.pack st names an unknown tile',
            lambda i: fs[i, :2].tolist(),
        )
    # tiles in parallel, each with the points that must lie on it
    pts = {
        'lane': (lp, np.repeat(np.arange(L), np.diff(lat))),
        'walk': (wp, np.arange(len(wp))),
        'stop': (so[:, :3], np.arange(K2)),
        'POI': (np.array([p['pos'] for p in g['pois']], float).reshape(-1, 3), np.array([p['id'] for p in g['pois']])),
        'spawn': (np.array([idx['spawn']['pos']], float), np.array(['spawn'])),
    }
    cell = {k: np.floor(v[0][:, [0, 2]] / TILE).astype(int) for k, v in pts.items()}
    import shapely

    poly = shapely.Polygon(region) if len(region) > 2 else None
    shapely.prepare(poly) if poly else None
    have = {(r['ix'], r['iz']) for r in idx['tiles'] if r['bytes']}
    street = np.zeros(L, bool)
    street[le >= 0] = cls[le[le >= 0]] <= 5
    [np.logical_or.at(street, src[le[src] < 0], street[nx[le[src] < 0]]) for _ in range(2)]
    own_ = np.repeat(np.arange(L), np.diff(lat))
    s_ = np.flatnonzero((own_[1:] == own_[:-1]) & np.isin(lk[own_[1:]], (0, 2)))
    car_seg, car_who = np.stack([lp[s_], lp[s_ + 1]], 1).astype(float), own_[s_]
    mid = car_seg.mean(1)[:, [0, 2]]
    for k, c in cell.items():
        out = np.array([tuple(x) not in have for x in c.tolist()], bool) if len(c) else np.zeros(0, bool)
        E(out, f'{k} point where there is no tile', lambda i, k=k: f'{k} {pts[k][1][i]} {at(pts[k][0][i])}')
    jobs = []
    todo = [r for r in idx['tiles'] if not only or f'{r["ix"]}_{r["iz"]}' in only]
    home = np.floor(np.c_[Q['cx'], Q['cz']] / TILE).astype(int)
    drawn = Q['flags'] & 36 == 0  # not outside, no landmark in its place
    for r in todo:
        o = np.array([r['ix'], r['iz']]) * TILE
        q = o + rng.random((1200, 2)) * TILE
        q = q[shapely.contains_xy(poly, *q.T)] if poly else q
        wet = water_at(H, lc, h, q) if lc is not None else np.zeros(len(q), bool)
        on = {k: (pts[k][0][s], pts[k][1][s]) for k, c in cell.items() for s in [(c == (r['ix'], r['iz'])).all(1)]}
        jobs.append(
            (
                d,
                r,
                {
                    'nb': nb,
                    'nbs': len(bm['strings']),
                    'bc': np.c_[Q['cx'], Q['cz']],
                    'bb': Q['base'],
                    'bh': Q['height'],
                    'types': types,
                    'ns': nS,
                    'ng': ng,
                    'nst': ns,
                    'bush': np.array(['kind' in t for t in json.load(open(f'{ROOT}/data/trees.json'))['species']]),
                    'samples': q[~wet],
                    'region_hits': (~wet).any(),
                    'on': on,
                    'own': np.flatnonzero(drawn & (home == (r['ix'], r['iz'])).all(1)),
                    'cars': (lambda z: (car_seg[z], car_who[z], street))(
                        ((mid > o - 120) & (mid < o + TILE + 120)).all(1)
                    ),
                },
            )
        )
    tris = collections.Counter()
    worst = (0, '')
    with ProcessPoolExecutor(4) as ex:
        for r, (bad, stat) in zip(todo, ex.map(tile, jobs, chunksize=4)):
            for k, (n, w) in bad.items():
                q = found.setdefault(k, [0, []])
                q[0] += n
                q[1] = (q[1] + w)[:4]
            tris.update(stat['tris'])
            n = sum(v for k, v in stat['tris'].items() if k in 'gmdb')
            worst = max(worst, (n, f'{r["ix"]}_{r["iz"]}'))
    for (l, text), (n, w) in sorted(found.items(), key=lambda q: q[0][0]):
        print(f'{l} {n:6d}  {text}' + (f'   e.g. {"; ".join(w)}' if any(w) else ''))
    mb = lambda k: sum(r[k] for r in todo) / 1e6
    print(
        f'{len(todo)} tiles, {mb("bytes"):.1f} + {mb("lod"):.1f} MB, heaviest {worst[1]} with {worst[0] / 1e3:.0f}k triangles; triangles '
        + ' '.join(f'{k}:{v / 1e3:.0f}k' for k, v in tris.items())
    )
    print(
        f'{N} nodes {M} edges {L} lanes {nS} signals {K} walks {K2} stops {len(g["pois"])} POIs {nb} buildings, {time.time() - T0:.0f} s'
    )
    e, w = (sum(1 for k in found if k[0] == q) for q in 'EW')
    print(f'{e} errors, {w} warnings')
    return e


KINDS = {'landmark', 'hood', 'station', 'park', 'food', 'culture', 'sport', 'view', 'mission'}


def components(n, pairs):
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components

    p = np.asarray(pairs).reshape(-1, 2)
    return connected_components(coo_matrix((np.ones(len(p)), (p[:, 0], p[:, 1])), (n, n)), directed=False)[1]


def conflicts(gat, gr, gk, gy, st):
    """Crossing directions must never be green together."""
    for s in range(len(st)):
        C = st[s, 0]
        k = np.arange(gat[s], gat[s + 1])
        k = k[np.isin(gk[k], (0, 1, 3))]
        t = np.arange(0, C, 0.5)
        on = {i: ((t - gr[i, 0]) % C) < ((gr[i, 1] - gr[i, 0]) % C + gr[i, 2]) for i in k}
        for i in k:
            for j in k:
                if j > i and abs(math.sin(gy[i] - gy[j])) > 0.7 and (on[i] & on[j]).any():
                    E(True, 'crossing directions green together', f'signal {s} groups {i - gat[s]} and {j - gat[s]}')


def densify(p, at, keep):
    """points every metre on the kept lanes, with their heading"""
    i = np.arange(len(p) - 1)
    inner = np.ones(len(i), bool)
    inner[at[1:-1] - 1] = False
    i = i[inner & keep[:-1] & keep[1:]]
    d = p[i + 1] - p[i]
    n = np.maximum(1, np.ceil(np.linalg.norm(d, axis=1))).astype(int)
    k = np.repeat(np.arange(len(i)), n)
    u = (np.arange(n.sum()) - np.repeat(np.cumsum(n) - n, n)) / n[k]
    return p[i][k] + d[k] * u[:, None], heading(d)[k]


def water_at(H, lc, h, q):
    """samples within a grid step of open water: the shore is not a polygon here"""
    x, z = (
        np.clip(np.round((q[:, 0] - h['x0']) / h['step']).astype(int), 2, h['w'] - 3),
        np.clip(np.round((q[:, 1] - h['z0']) / h['step']).astype(int), 2, h['h'] - 3),
    )
    return np.any([lc[z + j, x + i] == 0 for j in (-2, 0, 2) for i in (-2, 0, 2)], 0)


if __name__ == '__main__':
    sys.exit(
        1 if main((sys.argv[1] if len(sys.argv) > 1 else f'{ROOT}/public/city').rstrip('/'), set(sys.argv[2:])) else 0
    )
