"""What the City's massing knows about low buildings. Its solids merge houses into blocks and are a metre off in places, so the walls come from the outlines;
but it has the kind of roof, the way the ridge runs and the heights of ridge and eave, and those are taken from here.
u['roof'] = dict(flat = share without slope, top and eave above the ground, side = share that falls to the street (front) or the garden (back), across = share that falls to the left or right, cover)"""

import os
import numpy as np, shapely
from shapely import STRtree
import buildings_lib as lib

FILE = f'{lib.OUT}/survey.npz'


def read_sheets():
    """One pass over the big sheets: roof faces (plan ring, plane y = a x + b z + c, owner) and box, height, id of every solid that is not a City Planning model."""
    XZ, N, Q, OWN, LO, HI, ID, HT = [], [], [], [], [], [], [], []
    base = 0
    for n in lib.LAYERS:
        L = lib.Layer(n)
        mid = (L.lo + L.hi) / 2
        use = ~L.cp & shapely.contains_xy(lib.NEAR.buffer(40), mid[:, 0], mid[:, 2])
        new = np.cumsum(use) - 1
        c = np.diff(L.fs)
        f = np.flatnonzero(use[L.fb] & (c > 2))
        if not len(f):
            continue
        c = c[f]
        st = np.r_[0, np.cumsum(c)]
        own = np.repeat(np.arange(len(f)), c)
        v = L.v[np.arange(st[-1]) - st[own] + L.fs[f][own]].astype(np.float64)
        o = v[st[:-1]]
        r = v - o[own]
        nxt = np.minimum(np.arange(len(v)) + 1, st[own + 1] - 1)
        w = np.cross(r, r[nxt])
        S = np.stack([np.bincount(own, w[:, i], len(f)) for i in range(3)], 1)
        l = np.linalg.norm(S, axis=1)
        top = np.maximum.reduceat(v[:, 1], st[:-1])
        k = np.flatnonzero((l > 0.4) & (np.abs(S[:, 1]) > 0.12 * l) & (top > L.lo[L.fb[f], 1] + 1.4))
        good = np.zeros(len(f), bool)
        good[k] = True
        m = S[k] / S[k, 1:2]
        XZ.append(v[good[own]][:, [0, 2]].astype(np.float32))
        N.append(c[k])
        Q.append(np.c_[-m[:, 0], -m[:, 2], (m * o[k]).sum(1)])
        OWN.append(base + new[L.fb[f[k]]])
        LO.append(L.lo[use])
        HI.append(L.hi[use])
        ID.append(L.id[use])
        HT.append(L.h[use])
        base += int(use.sum())
    np.savez(
        FILE,
        xz=np.concatenate(XZ).astype(np.float32),
        n=np.concatenate(N),
        q=np.concatenate(Q),
        own=np.concatenate(OWN),
        lo=np.concatenate(LO),
        hi=np.concatenate(HI),
        id=np.concatenate(ID),
        h=np.concatenate(HT),
    )
    return len(np.concatenate(OWN)), base


class Survey:
    """faces .g (polygons) .q (planes) .own; solids .lo .hi .id .h .box; plan(b) = ground outline of a solid"""

    def __init__(s):
        if not os.path.exists(FILE):
            print('   survey: faces, solids', read_sheets())
        d = np.load(FILE)
        s.q, s.own, s.lo, s.hi, s.id, s.h = [d[k] for k in ('q', 'own', 'lo', 'hi', 'id', 'h')]
        s.g = shapely.make_valid(
            shapely.polygons(
                shapely.linearrings(d['xz'].astype(np.float64), indices=np.repeat(np.arange(len(d['n'])), d['n']))
            )
        )
        s.box = shapely.box(s.lo[:, 0], s.lo[:, 2], s.hi[:, 0], s.hi[:, 2])
        s.order = np.argsort(s.own, kind='stable')
        s.cut = np.searchsorted(s.own[s.order], np.arange(len(s.id) + 1))

    def plan(s, b):
        u = lib.polys(shapely.union_all(s.g[s.order[s.cut[b] : s.cut[b + 1]]], grid_size=0.005))
        return max(u, key=lambda p: p.area) if u else None


def roofs(U, V):
    """Adds u['roof'] to every outline-based building that a solid of the survey covers."""
    low = [i for i, u in enumerate(U) if u['src'] != 2]
    F = np.array([U[i]['foot'].buffer(-0.25) for i in low], dtype=object)
    i, j = STRtree(V.g).query(F, predicate='intersects')
    X = shapely.intersection(F[i], V.g[j])
    a = shapely.area(X)
    k = a > 0.3
    i, j, X, a = i[k], j[k], X[k], a[k]
    p, own = shapely.get_coordinates(X, return_index=True)
    q = V.q[j[own]]
    y = q[:, 0] * p[:, 0] + q[:, 1] * p[:, 1] + q[:, 2]
    hi, lo = np.full(len(X), -1e9), np.full(len(X), 1e9)
    np.maximum.at(hi, own, y)
    np.minimum.at(lo, own, y)
    foot = V.lo[V.own[j], 1]
    o = np.argsort(i, kind='stable')
    cut = np.searchsorted(i[o], np.arange(len(low) + 1))
    n = 0
    for r, (s, e) in enumerate(zip(cut[:-1], cut[1:])):
        u = U[low[r]]
        m = o[s:e]
        A = a[m].sum()
        A0 = max(shapely.area(F[r]), 1.0)
        if A < 0.3 * A0:
            continue
        g, w = V.q[j[m]][:, :2], a[m] / A
        b = np.median(foot[m])
        base = u['ground'] + lib.Y0 if np.isfinite(u['ground']) else b
        base = base if abs(base - b) < 2.5 else b
        sl = np.hypot(*g.T)
        f = np.array(u['front'])
        t = np.array([f[1], -f[0]])
        d = -g / np.maximum(sl, 1e-6)[:, None]
        pitch = sl > 0.12
        fr, ac = d @ f, d @ t
        W = w * pitch
        top = hi[m].max() - base
        eave = float(np.average(lo[m][pitch], weights=w[pitch])) - base if pitch.any() else top
        front = (W * (fr > 0.7)).sum()
        back = (W * (fr < -0.7)).sum()
        left, right = (W * (ac < -0.7)).sum(), (W * (ac > 0.7)).sum()
        u['roof'] = dict(
            flat=float(1 - W.sum()),
            top=float(top),
            eave=float(eave),
            side=float(front + back),
            across=float(left + right),
            front=float(front),
            back=float(back),
            left=float(left),
            right=float(right),
            cover=float(A / A0),
        )
        n += 1
    return n
