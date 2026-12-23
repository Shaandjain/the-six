"""City beyond the play area: blocks of houses along its edge, higher buildings as far as the City's data reaches (17 km), and the high buildings of the play area once more as one mesh.
  bld/far.npz          fv fi  buildings outside, mat = index after the play-area buildings        sv si st  play-area buildings from 25 m up, coarsest mesh, sorted by tile
  bld/far_records.npz  one record per outside building (flag `outside`), appended to buildings.npz by the records stage
Written as far_new.npz: the records stage puts it in the place of far.npz together with everything else."""

from collections import defaultdict
import cv2, numpy as np, shapely
from shapely import STRtree
import buildings_lib as lib, config as c
from buildings_lib import CLS, FLAG, Clock, Y0, polys
from buildings_mesh import triangulate, vertices

MIT = dict(join_style='mitre', mitre_limit=2.0)
EDGE, NEAR_RING, HIGH = (
    320.0,
    1000.0,
    25.0,
)  # houses up to EDGE metres outside, everything above 13 m up to NEAR_RING, above HIGH everywhere


class Pieces:
    """City massing footprints: every record is one or more rings; City Planning models consist of thousands."""

    def __init__(s, name):
        d = np.load(f'{c.STAGE}/massing_{name}.npz')
        s.P, s.st, s.own, s.id, s.base, s.h = d['pts'], d['starts'], d['owner'], d['id'], d['base'], d['height']
        s.cp = np.char.startswith(d['src'], b'City Pl')
        s.lo, s.hi = np.minimum.reduceat(s.P, s.st[:-1]), np.maximum.reduceat(s.P, s.st[:-1])

    def ring(s, k):
        return s.P[s.st[k] : s.st[k + 1]].astype(float)


def singles(M, keep):
    """Buildings that are one extruded outline -> polygons, ground, height"""
    k = np.flatnonzero(~M.cp[M.own] & keep)
    k = k[np.r_[True, M.own[k][1:] != M.own[k][:-1]]] if len(k) else k
    G = shapely.make_valid(np.array([shapely.Polygon(M.ring(q)) for q in k], dtype=object))
    G = np.array([max(polys(g) or [shapely.Polygon()], key=lambda p: p.area) for g in G], dtype=object)
    return G, M.base[M.own[k]] - Y0, M.h[M.own[k]]


def models(M, keep):
    """City Planning models: the part of the plan that many floors share is the tower, the rest is podium -> polygons, ground, height"""
    by = defaultdict(list)
    G, B, H = [], [], []
    for k in np.flatnonzero(M.cp[M.own] & keep).tolist():
        by[int(M.id[M.own[k]])].append(k)
    for ks in by.values():
        lo, hi = M.lo[ks].min(0), M.hi[ks].max(0)
        r = max(0.5, float((hi - lo).max()) / 160)
        n = np.ceil((hi - lo) / r).astype(int) + 3
        cnt = np.zeros(n[::-1], np.uint16)
        o = lo - r
        for k in ks:
            if (M.hi[k] - M.lo[k]).prod() > 6:
                m = np.zeros(n[::-1], np.uint8)
                cv2.fillPoly(m, [np.round((M.ring(k) - o) / r).astype(np.int32)], 1)
                cnt += m
        if not cnt.max():
            continue
        y0, h = float(M.base[M.own[ks[0]]] - Y0), float(np.nanmax(M.h[M.own[ks]]))
        for m, top in ((cnt >= max(1, 0.35 * np.percentile(cnt[cnt > 0], 95)), h), (cnt > 0, min(h, 17.0))):
            m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
            cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
            for q in cs:
                a = cv2.contourArea(q) * r * r
                if len(q) > 3 and a > 120:
                    G.append(shapely.Polygon(q[:, 0] * r + o).buffer(0))
                    B.append(y0)
                    H.append(top)
            if m.sum() * r * r > 5000 or h < 30:
                break  # no separate podium
    return np.array(G, dtype=object), np.array(B), np.array(H)


def blocks(G, B, H):
    """Houses with less than a narrow passage between them become one block."""
    par = np.arange(len(G))
    i, j = STRtree(G).query(G, predicate='dwithin', distance=2.4)
    k = (i < j) & (np.abs(H[i] - H[j]) < 2.4) & (np.abs(B[i] - B[j]) < 1.5)

    def root(x):
        while par[x] != x:
            par[x] = par[par[x]]
            x = par[x]
        return x

    for a, b in zip(i[k].tolist(), j[k].tolist()):
        par[root(a)] = root(b)
    g = defaultdict(list)
    [g[root(a)].append(a) for a in range(len(G))]
    out = []
    for m in g.values():
        u = shapely.union_all(shapely.buffer(G[m], 1.25, **MIT)).buffer(-1.25, **MIT)
        a = shapely.area(G[m])
        out += [(p, float(B[m].min()), float((H[m] * a).sum() / a.sum())) for p in polys(u, 40)]
    return out


def outline(p, far):
    """Few corners, the fewer the farther (a pixel is about 1.1 m wide per kilometre), clockwise seen from above (x right, z down): walls then run left to right seen from outside."""
    e = shapely.oriented_envelope(p)
    q = e if p.area > max(0.62, 0.86 - far / 15000) * e.area else p.simplify(float(np.clip(far / 800, 1.1, 5.0)))
    q = max(polys(shapely.make_valid(q)) or [e], key=lambda x: x.area)
    return np.array(shapely.orient_polygons(shapely.Polygon(q.exterior), exterior_cw=True).exterior.coords)[:-1]


def prism(q, y0, h, hip=False):
    """Walls and roof of one block -> positions, normals, uv, extra, triangles"""
    n = len(q)
    nx = np.roll(np.arange(n), -1)
    d = q[nx] - q
    L = np.hypot(*d.T)
    e = d / L[:, None]
    N = np.c_[-e[:, 1], e[:, 0]]
    V, NN, UV, X, T = [], [], [], [], []
    cnt = 0
    g = shapely.Polygon(q)
    top = q
    eave = h

    def put(v, nr, uv, x, t):
        nonlocal cnt
        V.append(v)
        NN.append(np.broadcast_to(nr, (len(v), 3)))
        UV.append(uv)
        X.append(np.full(len(v), x, np.uint32))
        T.append(np.asarray(t) + cnt)
        cnt += len(v)

    if hip:  # every corner moves inwards along its bisector
        w = 0.36 * min(2 * g.area / g.length, 9.0)
        m = N + np.roll(N, 1, 0)
        m = -m / np.maximum((m * m).sum(1) / 2, 0.5)[:, None]
        r = q + m * w
        ok = (
            shapely.Polygon(r).is_valid
            and shapely.Polygon(r).area > 0.02 * g.area
            and ((r[nx] - r) * d).sum(1).min() > 0
        )
        if ok:
            top, eave = r, max(h - w * 0.95, 0.6 * h)
    for k in range(n):
        a, b = q[k], q[nx[k]]
        ln = float(L[k])
        w = min(int(round(ln * 10)), 4095) | (1 if ln > 5 else 2) << 12 | min(k, 4095) << 20
        put(
            np.array([[a[0], y0 - 2, a[1]], [b[0], y0 - 2, b[1]], [b[0], y0 + eave, b[1]], [a[0], y0 + eave, a[1]]]),
            [N[k, 0], 0, N[k, 1]],
            np.array([[0, -2], [ln, -2], [ln, eave], [0, eave]]),
            w,
            [[0, 1, 2], [0, 2, 3]],
        )
        if eave < h:
            r0, r1 = top[k], top[nx[k]]
            s = (h - eave) / max((r0 - a) @ -N[k], 0.1)
            nr = np.array([N[k, 0] * s, 1.0, N[k, 1] * s])
            put(
                np.array(
                    [[a[0], y0 + eave, a[1]], [b[0], y0 + eave, b[1]], [r1[0], y0 + h, r1[1]], [r0[0], y0 + h, r0[1]]]
                ),
                nr / np.linalg.norm(nr),
                np.array([[0, 0], [ln, 0], [ln - (b - r1) @ e[k], 3], [(r0 - a) @ e[k], 3]]),
                4 << 12 | 1 << 16 | min(n + k, 4095) << 20,
                [[0, 1, 2], [0, 2, 3]],
            )
    t = triangulate([np.c_[top[:, 0], -top[:, 1]]])
    put(
        np.c_[top[:, 0], np.full(n, y0 + h), top[:, 1]], [0, 1, 0], top - q.mean(0), 4 << 12 | min(2 * n, 4095) << 20, t
    )
    return np.concatenate(V), np.concatenate(NN), np.concatenate(UV), np.concatenate(X), np.concatenate(T)


def record(q, y0, h, house, seed):
    p = shapely.Polygon(q)
    env = np.array(shapely.oriented_envelope(p).exterior.coords)
    a, b = env[1] - env[0], env[2] - env[1]
    a, b = (a, b) if np.hypot(*a) > np.hypot(*b) else (b, a)
    m = env[:4].mean(0)
    u = a / np.hypot(*a)
    r = np.modf(np.sin(seed % 100003 * 12.9898) * 43758.5453)[0] % 1
    f = np.array([-u[1], u[0]])
    if house:
        k = 'foursquare' if r < 0.55 else 'bay_gable' if r < 0.8 else 'cottage' if h < 7 else 'townhouse'
    elif h < 14:
        k = 'small_office' if r < 0.4 else 'walkup' if r < 0.8 else 'modern_retail'
    elif h < HIGH:
        k = (
            'walkup'
            if h < 18 and r < 0.5
            else 'midrise_condo'
            if r < 0.5
            else 'slab_apartment'
            if r < 0.85
            else 'small_office'
        )
    else:
        k = (
            'slab_apartment'
            if r < 0.42
            else 'glass_condo'
            if r < 0.72
            else 'podium_condo'
            if r < 0.82
            else 'precast_office'
            if r < 0.92
            else 'glass_office'
        )
    D = next(x for x in lib.VOCAB['classes'] if x['name'] == k)
    return dict(
        base=y0,
        height=h,
        cx=m[0],
        cz=m[1],
        ax=u[0],
        az=u[1],
        ex=np.hypot(*a) / 2,
        ez=np.hypot(*b) / 2,
        eave=0.75 * h if house else h,
        plinth=D['plinth'],
        gf=min(D['ground'], h),
        fh=D['floor'],
        fx=f[0],
        fz=f[1],
        cls=CLS[k],
        levels=min(255, max(1, round((h - D['ground']) / D['floor']) + 1)),
        era=dict(
            slab_apartment=4,
            glass_condo=7,
            podium_condo=6,
            midrise_condo=6,
            precast_office=5,
            glass_office=6,
            small_office=4,
            modern_retail=5,
            walkup=3,
            townhouse=5,
        ).get(k, 2),
        hood=255,
        seed=seed,
        row=0xFFFFFFFF,
        flags=FLAG['outside'],
    )


def run():
    t = Clock()
    R = Pieces('region')
    mid = shapely.points((R.lo + R.hi) / 2)
    dist = shapely.distance(mid, lib.NEAR)
    area = (R.hi - R.lo).prod(1)
    h = R.h[R.own]
    t('pieces', len(h))
    out = []
    G, B, H = singles(R, (dist > 0) & (dist < EDGE) & (area > 45) & (h > 3.5) & (h < 14))
    out += [(p, b, x, True) for p, b, x in blocks(G, B, H)]
    t('houses', len(G), 'blocks', len(out))
    G, B, H = singles(
        R,
        ((dist > 0) & (dist < EDGE) & (h >= 14))
        | ((dist >= EDGE) & (dist < NEAR_RING) & (h > 13) & (area > 150))
        | ((dist >= NEAR_RING) & (h > HIGH)),
    )
    out += [(p, b, x, False) for p, b, x in zip(G, B, H) if p.area > 60]
    inside = np.unique(R.id[R.own[dist <= 0]])
    k = (dist > 0) & (h > 12) & ~np.isin(R.id[R.own], inside)
    G, B, H = models(R, k)
    out += [(p, b, x, False) for p, b, x in zip(G, B, H)]
    t('region', len(out))
    del R
    M = Pieces('far')
    every = np.ones(len(M.own), bool)
    G, B, H = singles(M, every)
    out += [(p, b, x, False) for p, b, x in zip(G, B, H) if p.area > 200]
    G, B, H = models(M, every)
    out += [(p, b, x, False) for p, b, x in zip(G, B, H) if x > 40]
    t('far', len(out))
    U = lib.load('plan')
    first = len(U)
    V, I, rec = [], [], defaultdict(list)
    n = 0
    order = sorted(
        range(len(out)),
        key=lambda k: (
            out[k][0].distance(lib.NEAR) // 1500,
            *np.floor(np.array(out[k][0].centroid.coords[0]) / 1500).tolist(),
        ),
    )
    for k in order:
        p, y0, h_, house = out[k]
        q = outline(p, p.distance(lib.NEAR))
        if len(q) < 3 or not np.isfinite(y0 + h_):
            continue
        o = q.mean(0)
        v, nr, uv, x, tri = prism(q, y0, h_, house or h_ < 13)
        r = record(q, y0, h_, house, int(int(round(o[0])) * 73856093 ^ int(round(o[1])) * 19349663) & 0x7FFFFFFF)
        i = first + len(rec['cx'])
        [rec[a].append(b) for a, b in r.items()]
        V.append(vertices(v, nr, uv, x, i))
        I.append(tri + n)
        n += len(v)
    F = dict(fv=np.concatenate(V).ravel(), fi=np.concatenate(I).ravel().astype(np.uint32))
    np.savez_compressed(f'{lib.OUT}/far_records.npz', **{k: np.array(v) for k, v in rec.items()})
    t('outside', len(rec['cx']), 'triangles', len(F['fi']) // 3, 'MB %.1f' % (F['fv'].nbytes / 1e6))
    F.update(skyline(U))
    np.savez_compressed(f'{lib.OUT}/far_new.npz', **F)
    t('high buildings', len(F.get('si', ())) // 3, 'triangles in', len(F.get('st', ())), 'tiles')


def skyline(U):
    """Coarsest mesh of the high buildings of the play area (hv, hi of the tile files), one index range per tile."""
    V, I, st = [], [], []
    n = m = 0
    for k, f in lib.meshes(U).items():
        d = np.load(f) if f else {}
        if 'hv' in d:
            v, i = d['hv'], d['hi']
            V.append(v)
            I.append(i + n)
            st.append((*k, m, len(i)))
            n += len(v) // 8
            m += len(i)
    return dict(sv=np.concatenate(V), si=np.concatenate(I).astype(np.uint32), st=np.array(st, np.int32)) if V else {}
