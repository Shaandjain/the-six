"""Proof that the ground is closed.   ground_check.py [core | all | window]
  1 every point of a 2 m grid lies on exactly one up-facing triangle        2 the up-facing triangles add up to the area of the tile
  3 every open edge of the mesh lies on the tile border                      4 both tiles have the same border: same points, same heights
Also prints triangle counts and the steepest road triangles."""

import collections, os, sys
import numpy as np, shapely
import config as c
from config import *

SHOW = 12  # lines per list


def load(ix, iz, k=('gv', 'gi')):
    f = f'{TILES_DIR}/{ix}_{iz}.ground.npz'
    if not os.path.exists(f):
        return None
    d = np.load(f)
    if k[0] not in d.files or not len(d[k[0]]):
        return None
    w = d[k[0]].reshape(-1, 8)
    return (
        np.ascontiguousarray(w[:, :3]).view(np.float32).astype(np.float64),
        w,
        d[k[1]].reshape(-1, 3).astype(np.int64),
    )


def steep(g, limit=0.16):
    """Road triangles that are steeper than any street and wide enough (2 cm) for a tyre to notice, as rows (x, z, area, slope)."""
    p, w, t = g
    q = p[t]
    n = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])
    long = np.linalg.norm(q - np.roll(q, 1, 1), axis=2).max(1)
    k = np.flatnonzero((n[:, 1] > 0.02 * long) & ((w[t[:, 0], 7] >> 8 & 255) <= C_LOCAL))
    s = np.hypot(n[k, 0], n[k, 2]) / n[k, 1]
    bad = s > limit
    return np.c_[q[k[bad]].mean(1)[:, [0, 2]], n[k[bad], 1] / 2, s[bad]]


def places(what, S, cell=40.0):
    """Prints steep triangles gathered into places."""
    S = np.concatenate([*S, np.zeros((0, 4))])
    key, i = np.unique(np.floor(S[:, :2] / cell).astype(int), axis=0, return_inverse=True)
    i = i.reshape(-1)
    a = np.bincount(i, S[:, 2], len(key))
    top = np.zeros(len(key))
    np.maximum.at(top, i, S[:, 3])
    print(f'{what} facets steeper than 16%: {len(S)}, {a.sum():.0f} m2 at {len(key)} places')
    for j in np.argsort(-a)[:SHOW]:
        m = i == j
        x, z = S[m, :2][S[m, 3].argmax()]
        print(f'   {a[j]:7.1f} m2, up to {top[j] * 100:.0f}% near ({x:.0f}, {z:.0f})')


def check(tiles, step=2.0):
    border = {}
    out = []
    H = []
    D = []
    along = np.arange(0.05, TILE, 0.1)
    for ix, iz in tiles:
        g = load(ix, iz)
        if g is None:
            out.append((ix, iz, 'missing'))
            continue
        p, w, t = g
        q = p[t]
        n = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])
        up = n[:, 1] > 1e-7
        tri = shapely.polygons(q[up][:, :, [0, 2]])
        area = shapely.area(tri).sum()
        a = np.arange(step * 0.37, TILE, step)
        gx, gz = np.meshgrid(ix * TILE + a, iz * TILE + a)
        i, _ = shapely.STRtree(tri).query(shapely.points(gx.ravel(), gz.ravel()), predicate='intersects')
        cnt = np.bincount(i, minlength=gx.size)
        down = (n[:, 1] < -1e-7).sum()
        k = np.unique(np.round(p / 0.002).astype(np.int64), axis=0, return_inverse=True)[1].reshape(-1)[t]
        e = np.concatenate([k[:, [0, 1]], k[:, [1, 2]], k[:, [2, 0]]])
        pe = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
        sg = np.where(e[:, 0] < e[:, 1], 1, -1)
        key = np.minimum(e[:, 0], e[:, 1]) * (k.max() + 1) + np.maximum(e[:, 0], e[:, 1])
        u, inv = np.unique(key, return_inverse=True)
        bal = np.bincount(inv, sg)
        op = np.flatnonzero(bal[inv.reshape(-1)] != 0)
        m = p[pe[op]]
        on = np.zeros(len(op), bool)
        for ax, v in ((0, ix * TILE), (0, ix * TILE + TILE), (2, iz * TILE), (2, iz * TILE + TILE)):
            on |= (np.abs(m[:, :, ax] - v) < 0.003).all(1)
        ln = np.linalg.norm(m[:, 1] - m[:, 0], axis=1)
        bad = op[~on & (ln > 0.02)]
        b = {}
        for s, ax, v in (
            ('w', 0, ix * TILE),
            ('e', 0, ix * TILE + TILE),
            ('n', 2, iz * TILE),
            ('s', 2, iz * TILE + TILE),
        ):
            r = np.unique(np.round(p[np.abs(p[:, ax] - v) < 0.002][:, 2 - ax], 2))
            g_ = np.concatenate([t[up][:, [0, 1]], t[up][:, [1, 2]], t[up][:, [2, 0]]])
            g_ = p[g_[(np.abs(p[g_, ax] - v) < 0.002).all(1)]][:, :, [2 - ax, 1]]
            g_ = np.where((g_[:, 0, 0] < g_[:, 1, 0])[:, None, None], g_, g_[:, ::-1])
            g_ = g_[np.argsort(g_[:, 0, 0])]
            at = along + (iz if ax == 0 else ix) * TILE
            i = np.clip(np.searchsorted(g_[:, 0, 0], at) - 1, 0, len(g_) - 1)
            a_, b_ = g_[i, 0], g_[i, 1]
            b[s] = (
                r,
                a_[:, 1] + (b_[:, 1] - a_[:, 1]) * (at - a_[:, 0]) / np.maximum(b_[:, 0] - a_[:, 0], 1e-9),
            )  # points, heights along the border
        border[ix, iz] = b
        H.append(steep(g))
        d = load(ix, iz, ('dv', 'di'))
        D += [steep(d)] if d else []
        out.append(
            (
                ix,
                iz,
                len(t),
                int((cnt == 0).sum()),
                int((cnt > 1).sum()),
                area - TILE**2,
                len(bad),
                int(down),
                m[~on & (ln > 0.02)].mean((0, 1)).round(1) if len(bad) else None,
            )
        )
    miss = [o for o in out if o[2] == 'missing']
    o = [q for q in out if q[2] != 'missing']
    tr = np.array([q[2] for q in o])
    print(
        f'{len(o)} tiles ({len(miss)} missing): triangles p50 {np.median(tr):.0f} p95 {np.percentile(tr, 95):.0f} max {tr.max()}'
    )
    hole, dbl = sum(q[3] for q in o), sum(q[4] for q in o)
    pts = len(o) * len(np.arange(step * 0.37, TILE, step)) ** 2
    print(f'{pts} grid points: {hole} without ground, {dbl} with more than one surface (points on an edge count twice)')
    print(
        f'worst area error {max(abs(q[5]) for q in o):.4f} m2, down-facing triangles {sum(q[7] for q in o)}, tiles with open edges inside: {sum(q[6] > 0 for q in o)}'
    )
    for q in sorted(o, key=lambda q: -q[6])[:8]:
        if q[6]:
            print('   open', q[0], q[1], q[6], 'near', q[8])
    gap = []
    for (ix, iz), b in border.items():
        for s, r, d in (('e', 'w', (1, 0)), ('s', 'n', (0, 1))):
            o_ = border.get((ix + d[0], iz + d[1]))
            if o_ is None:
                continue
            (A, ya), (B, yb) = b[s], o_[r]
            dy = np.abs(ya - yb)
            k = int(dy.argmax())
            gap.append(
                (float((dy > 0.005).mean() * TILE), float(dy[k]), float(along[k]), len(set(A) ^ set(B)), ix, iz, s)
            )
    if gap:
        print(
            f'{len(gap)} shared borders ({len(gap) * TILE / 1000:.0f} km): the two sides differ by more than 5 mm over {sum(g[0] for g in gap):.1f} m; points present on one side only: {sum(g[3] for g in gap)}'
        )
        [
            print(f'   border {ix} {iz} {s}: {n:.2f} m, up to {dy * 1000:.0f} mm, {u:.1f} m along')
            for n, dy, u, _, ix, iz, s in sorted(gap, reverse=True)[:SHOW]
            if n
        ]
    places('road', H)
    places('deck', D)
    return hole + sum(q[6] for q in o)


def gathered(what, X, names, reach=30.0):
    """Prints points (x, z, size, edge, material, underside above the road) gathered into places, the most important streets first."""
    X = np.array(X, dtype=float).reshape(-1, 6)
    left = np.ones(len(X), bool)
    out = []
    mat = {v: k for k, v in MATS.items()}
    for i in np.argsort(-X[:, 2], kind='stable'):
        if left[i]:
            m = left & (np.hypot(X[:, 0] - X[i, 0], X[:, 1] - X[i, 1]) < reach)
            left &= ~m
            out.append((X[i], int(m.sum()), collections.Counter(X[m, 3].astype(int)).most_common(3)))
    print(f'{what}: {len(X)} at {len(out)} places')
    for x, n, e in sorted(out, key=lambda q: (CLS.index(names[int(q[0][3])].split()[0]), -q[0][2]))[: 4 * SHOW]:
        print(
            f'   {names[int(x[3])]} ({x[0]:.0f}, {x[1]:.0f})  {x[2]:.2f}  {n} points',
            *([f'{mat[int(x[4])]} from {x[5]:.1f} m up'] if x[4] >= 0 else []),
            'edges',
            *(k for k, _ in e),
        )


def within(t, x, z, r):
    """Lowest and highest point of the part of a triangle that lies less than r from a place (measured along both axes), or None."""
    q = [*t]
    for ax, v, s in ((0, x - r, 1), (0, x + r, -1), (2, z - r, 1), (2, z + r, -1)):
        d = [(p[ax] - v) * s for p in q]
        out = []
        for a, b, i, j in zip(q, q[1:] + q[:1], d, d[1:] + d[:1]):
            out += ([a] if i >= 0 else []) + ([a + (b - a) * (i / (i - j))] if i * j < 0 else [])
        q = out
        if not q:
            return None
    y = [p[1] for p in q]
    return min(y), max(y)


def lanes(area, width=0.9):
    """Follows every driving lane of the network over the finished meshes: is there road under it, does it jump, does anything stand in the way of a car, do the rails lie in the road?"""
    from net import Net
    from ground_plan import Street

    n = Net.load()
    by = collections.defaultdict(list)
    at_ = []
    names = [f'{CLS[e.cls]} {e.name}'.strip() for e in n.edges]
    k = 0
    for e in n.edges:
        if e.cls > C_LOCAL:
            continue
        s = Street(e)
        for q in e.sections:
            for kind, _, _, x0, x1 in q['strips']:
                a, b = max(q['s0'], 0.5), min(q['s1'], s.L - 0.5)
                if kind not in 'DT' or b - a < 2:
                    continue
                u = np.arange(a, b, 1.0)
                p, m = s.frame(u)
                x = (x0 + x1) / 2 * s.half(u) / s.hw
                p = p + m * x[:, None]
                ok = shapely.contains_xy(area, p[:, 0], p[:, 1])
                f = np.c_[m[:, 1], -m[:, 0]]
                at_.append(np.c_[p, s.level(u), np.full(len(u), e.id), np.full(len(u), k), f, ok])
                k += 1
    A = np.concatenate(at_)
    A = A[A[:, 7] > 0]
    key = np.floor(A[:, :2] / TILE).astype(int)
    y = np.full(len(A), np.nan)
    block, rail = [], []
    for ix, iz in np.unique(key, axis=0):
        i = np.flatnonzero((key == (ix, iz)).all(1))
        T, C, M = [], [], []
        for v, t in (('gv', 'gi'), ('dv', 'di')):
            g = load(ix, iz, (v, t))
            if g:
                T.append(g[0][g[2]])
                M.append(g[1][g[2][:, 0], 6] & 255)
                C.append(np.where(M[-1] == MATS['rail_steel'], 254, g[1][g[2][:, 0], 7] >> 8 & 255))
        if not T:
            continue
        T, C, M = np.concatenate(T), np.concatenate(C), np.concatenate(M)
        N = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])
        road = np.flatnonzero((C <= C_PATH) & (N[:, 1] > 1e-6) & (C != C_PED))
        other = np.flatnonzero(C >= C_PED)
        P = shapely.points(A[i, :2])
        a, j = shapely.STRtree(shapely.polygons(T[road][:, :, [0, 2]])).query(P, predicate='intersects')
        j = road[j]
        h = T[j, 0, 1] - (N[j, 0] * (A[i[a], 0] - T[j, 0, 0]) + N[j, 2] * (A[i[a], 1] - T[j, 0, 2])) / N[j, 1]
        d = np.abs(h - A[i[a], 2])
        o = np.lexsort((-d, a))
        y[i[a[o]]] = np.where(d[o] < 1.2, h[o], np.nan)
        ring = shapely.linestrings(T[other][:, [0, 1, 2, 0]][:, :, [0, 2]])
        a, j = shapely.STRtree(ring).query(P, predicate='dwithin', distance=width)
        j = other[j]
        lo, hi = T[j, :, 1].min(1), T[j, :, 1].max(1)
        g = y[i[a]]
        hit = (hi > g + 0.25) & (lo < g + 3.0)
        for q, t, z in zip(i[a[hit]], j[hit], g[hit]):
            r = within(T[t], *A[q, :2], width)
            if r and r[1] > z + 0.25 and r[0] < z + 3.0:
                block.append((*A[q, :2], r[1] - z, A[q, 3], M[t], r[0] - z))
    hole = np.isnan(y)
    same = (A[1:, 4] == A[:-1, 4]) & ~hole[1:] & ~hole[:-1] & (np.hypot(*(A[1:, :2] - A[:-1, :2]).T) < 1.5)
    step = np.abs(np.diff(y) - np.diff(A[:, 2])) * same
    k = np.flatnonzero(step > 0.1)
    print(f'{len(A) / 1000:.0f} km of driving lanes, {hole.mean() * 100:.3f}% without road under them')
    row = lambda m, size: np.c_[A[m][:, :2], size, A[m][:, 3], np.full((len(A[m]), 2), -1.0)]
    gathered('no road', row(hole, np.ones(hole.sum())), names)
    gathered('steps over 10 cm', row(k, step[k]), names)
    gathered('obstacles', block, names)


if __name__ == '__main__':
    a = sys.argv[1:]
    area = window(a[-1] if a and a[-1] != 'lanes' else 'core')
    if 'lanes' in a:
        lanes(area)
    else:
        check(tiles_of(area))
