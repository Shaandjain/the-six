"""Vertical design of streets, bridges, ramps and railway tracks: one sparse least-squares problem for the height of every centreline station.
Stay near the surveyed ground (or, on decks, near the surveyed light-pole bases), keep vertical curves gentle, keep grades legal, keep 4.6 m under every crossing."""

import collections, math, time
import numpy as np, scipy.sparse as sp, shapely
from scipy.sparse.linalg import splu
from scipy.spatial import cKDTree
import config as c
from config import *

RAIL = 99  # class code of railway tracks inside the solver
#            motorway ramp  primary second. tert.  local  lane   service aisle  ped    path   rail
CURVE = dict(
    zip((*range(11), RAIL), (2500.0, 700.0, 1000.0, 900.0, 800.0, 450.0, 200.0, 200.0, 200.0, 200.0, 200.0, 9000.0))
)  # radius a vertical curve would like to have
GRADE = dict(zip((*range(11), RAIL), (0.045, 0.07, 0.06, 0.065, 0.075, 0.095, 0.14, 0.14, 0.1, 0.1, 0.1, 0.012)))
SPAN = {'street': 1.6, 'rail': 1.2}  # deck thickness above the soffit


def clearance(lo):
    return 6.9 if lo.cls == RAIL else 4.6


class Rail:
    """A railway track piece with the attributes the solver needs."""

    __slots__ = ('a', 'b', 'p', 'layer', 'cls', 'name', 'length', 'y', 'service', 'oneway')


def rail_tracks(area):
    """Mainline, siding and yard tracks (also the ones under construction: they are the Ontario Line and the expanded corridor), split at switches."""
    from net import closed_tram, resample, smooth, cum, level

    W = []
    use = collections.Counter()
    shapely.prepare(area)
    for wid, t, q, nd in c.ways('rail'):
        k = t.get('railway')
        if (
            closed_tram(t)
            or k not in ('rail', 'construction', 'disused')
            or t.get('tunnel')
            or level(t) < 0
            or not shapely.intersects(area, shapely.LineString(q))
            or t.get('construction') == 'subway'
            or t.get('construction:railway') in ('subway', 'light_rail')
        ):
            continue
        W.append((t, q, nd))
        [use.update({n: 1 if i in (0, len(nd) - 1) else 2}) for i, n in enumerate(nd)]
    out = []
    for t, q, nd in W:
        cut = [i for i, n in enumerate(nd) if i in (0, len(nd) - 1) or use[n] > 2]
        for i, j in zip(cut, cut[1:]):
            r = Rail()
            r.a, r.b, r.layer, r.cls, r.name, r.service, r.oneway = (
                nd[i],
                nd[j],
                level(t),
                RAIL,
                t.get('name', ''),
                t.get('service', ''),
                False,
            )
            r.p = resample(q[i : j + 1], 6.0)
            r.length = float(cum(r.p)[-1])
            if r.length > 0.5:
                out.append(r)
    return out


def solve(E, rails, H0, pos, log=True):
    """Fills e.y for every street edge (class <= local, ramps, motorways) and every rail piece."""
    from net import tangents, right, cum

    t0 = time.time()
    X = [e for e in E if e.cls <= C_LOCAL or e.layer > 0 and e.cls <= C_SERVICE] + rails
    node = {}
    idx = []
    n = 0
    for e in X:
        k = 'r' if e.cls == RAIL else 's'
        for v in (e.a, e.b):
            if (k, v) not in node:
                node[k, v] = n
                n += 1
        m = len(e.p) - 2
        idx.append(np.r_[node[k, e.a], np.arange(n, n + m), node[k, e.b]])
        n += m
    R, C, V, B = [], [], [], []
    rows = 0

    def add(cols, vals, b, w):
        """cols, vals (k, m), b (k,), w (k,) : k rows with m entries."""
        nonlocal rows
        k, m = cols.shape
        R.append(np.repeat(np.arange(rows, rows + k), m))
        C.append(cols.ravel())
        V.append((vals * w[:, None]).ravel())
        B.append(b * w)
        rows += k

    px, pz, py, _ = c.poles()
    PT = cKDTree(np.c_[px, pz])
    all_p = np.concatenate([e.p for e in X])
    own = np.repeat(np.arange(len(X)), [len(e.p) for e in X])
    S = [cum(e.p) for e in X]
    g0 = H0(all_p[:, 0], all_p[:, 1])
    start = np.r_[0, np.cumsum([len(e.p) for e in X])]
    deck_i, deck_y, deck_s = [], [], []  # surveyed poles standing on decks: robust, reweighted every round
    main = [i for i, e in enumerate(X) if e.cls == C_MOTORWAY and e.layer > 0]
    MT = cKDTree(np.concatenate([X[i].p for i in main])) if main else None
    for i, e in enumerate(X):
        q, ix = e.p, idx[i]
        k = len(q)
        g = g0[start[i] : start[i + 1]]
        one = np.ones((k, 1))
        h = max(e.length / (k - 1), 0.3)
        if e.cls == RAIL:
            add(ix[:, None], one, g, np.full(k, 1 / 6.0))
        elif e.layer == 0:
            add(ix[:, None], one, g - 0.02, np.full(k, math.sqrt(h / STEP_REF) / 0.4))
        else:  # deck or tunnel: poles that stand on it
            hw = (e.L or 4.0) + 3
            nb = PT.query_ball_point(q, hw + 4)
            r = right(tangents(q))
            found = 0
            beside = MT.query(q)[0] < 17 if MT and e.cls == C_RAMP else np.zeros(k, bool)
            for j, l in enumerate(nb):
                if not l:
                    continue
                l = np.array(l)
                d = np.c_[px[l], pz[l]] - q[j]
                lat = np.abs((d * r[j]).sum(1))
                lon = np.abs(d[:, 0] * r[j, 1] - d[:, 1] * r[j, 0])
                y = py[l]
                ok = (lat < hw) & (lon < 5) & ((y > g[j] + 2.2) if e.layer > 0 else (y < g[j] + 1))
                if ok.any():
                    deck_i.append(ix[j])
                    deck_y.append(np.median(y[ok]) - 0.1)
                    deck_s.append(2.5 if beside[j] else 0.4)
                    found += 1  # beside the main deck the poles belong to the main deck
            if not found:
                add(ix[:, None], one, g + (0 if e.layer < 0 else 1.0), np.full(k, 1 / (2.0 if e.layer < 0 else 8.0)))
        if k > 2:
            add(
                np.c_[ix[:-2], ix[1:-1], ix[2:]],
                np.tile([1.0, -2.0, 1.0], (k - 2, 1)),
                np.zeros(k - 2),
                np.full(k - 2, CURVE[e.cls] / h**2 * math.sqrt(h / STEP_REF)),
            )
    # vertical curves run on through intersections along the straightest pair of legs
    legs = collections.defaultdict(list)
    for i, e in enumerate(X):
        k = 'r' if e.cls == RAIL else 's'
        for v, a, b in ((e.a, 0, 1), (e.b, -1, -2)):
            d = e.p[b] - e.p[a]
            L = max(np.hypot(*d), 0.1)
            legs[k, v].append((i, idx[i][b], d / L, L))
    cols, val, w = [], [], []
    for (k, v), l in legs.items():
        for a in range(len(l)):
            for b in range(a):
                cs = l[a][2] @ l[b][2]
                if cs < -0.75:
                    ha, hb = l[a][3], l[b][3]
                    cols.append((l[a][1], node[k, v], l[b][1]))
                    val.append((2 / (ha * (ha + hb)), -2 / (ha * hb), 2 / (hb * (ha + hb))))
                    w.append(min(CURVE[X[l[a][0]].cls], CURVE[X[l[b][0]].cls]) * (-cs) ** 4 * 0.7)
    add(np.array(cols), np.array(val), np.zeros(len(cols)), np.array(w))
    # where a ramp, or a street on a bridge, still shares the pavement of the road it leaves, both have one height,
    # until there is room for two parapets between them
    touch = collections.defaultdict(list)
    [
        touch[v].append(i)
        for i, e in enumerate(X)
        if e.cls <= C_RAMP or e.cls <= C_LOCAL and e.layer > 0
        for v in (e.a, e.b)
    ]
    for v, l in touch.items():
        for i in l:
            if X[i].cls == C_MOTORWAY:
                continue
            for j in l:
                a, b = X[i], X[j]
                if i == j or (b.cls, j) > (a.cls, i):
                    continue
                q, ix = (a.p, idx[i]) if a.a == v else (a.p[::-1], idx[i][::-1])
                m = min(len(q), 40)
                ln = shapely.LineString(b.p)
                g = shapely.points(q[:m])
                d = shapely.distance(ln, g)
                u = shapely.line_locate_point(ln, g)
                far = np.flatnonzero(
                    (d > (a.L + a.R + b.L + b.R) / 2 + 0.9) | (np.arange(m) > 1) & ((u < 0.01) | (u > ln.length - 0.01))
                )
                m = far[0] if len(far) else m
                if m < 3:
                    continue
                k = np.clip(np.searchsorted(S[j], u[1:m], 'right') - 1, 0, len(S[j]) - 2)
                f = (u[1:m] - S[j][k]) / np.maximum(S[j][k + 1] - S[j][k], 1e-6)
                add(
                    np.c_[ix[1:m], idx[j][k], idx[j][k + 1]],
                    np.c_[np.ones(m - 1), f - 1, -f],
                    np.zeros(m - 1),
                    np.full(m - 1, 12.0),
                )
    # streets side by side on one level share their land: the closer they run, the smaller the step between them. Both
    # halves of an expressway share even their deck
    road = [i for i, e in enumerate(X) if e.cls <= C_LOCAL and e.layer >= 0]
    hw = [(e.L + e.R) / 2 if e.cls != RAIL else 2.0 for e in X]
    dirs = [tangents(e.p) for e in X]
    lines = np.array([shapely.LineString(e.p) for e in X], dtype=object)
    RT = shapely.STRtree(lines[road])
    for i in road:
        for j in (road[k] for k in RT.query(lines[i], predicate='dwithin', distance=hw[i] + 14.0)):
            a, b = X[i], X[j]
            twin = a.cls == C_MOTORWAY == b.cls and a.name == b.name and (a.layer > 0) == (b.layer > 0)
            if i == j or not twin and (a.layer or b.layer):
                continue
            g = shapely.points(a.p)
            u = shapely.line_locate_point(lines[j], g)
            k = np.clip(np.searchsorted(S[j], u, 'right') - 1, 0, len(S[j]) - 2)
            gap = shapely.distance(lines[j], g) - hw[i] - hw[j]
            ok = np.flatnonzero(
                (gap < (8.0 if twin else 3.5))
                & (u > 0.01)
                & (u < S[j][-1] - 0.01)
                & (np.abs((dirs[i] * dirs[j][k]).sum(1)) > 0.9)
            )
            if len(ok):
                k, f = k[ok], (u[ok] - S[j][k[ok]]) / np.maximum(S[j][k[ok] + 1] - S[j][k[ok]], 1e-6)
                far = np.maximum(gap[ok], 0)
                add(
                    np.c_[idx[i][ok], idx[j][k], idx[j][k + 1]],
                    np.c_[np.ones(len(ok)), f - 1, -f],
                    np.zeros(len(ok)),
                    1 / (0.04 + 0.04 * far if twin else 0.05 + 0.2 * far),
                )
    # neighbouring tracks and paired carriageways lie on one bed
    for kind in ('rail', 'pair'):
        sel = [
            i
            for i, e in enumerate(X)
            if (e.cls == RAIL) == (kind == 'rail') and (kind == 'rail' or e.oneway and e.name)
        ]
        if not sel:
            continue
        P = np.concatenate([X[i].p for i in sel])
        O = np.concatenate([np.full(len(X[i].p), i) for i in sel])
        I = np.concatenate([idx[i] for i in sel])
        T = cKDTree(P)
        rad = 14 if kind == 'rail' else 24
        dd, jj = T.query(P, k=12, distance_upper_bound=rad)
        for a in range(1, 12):
            ok = np.isfinite(dd[:, a]) & (O != O[np.minimum(jj[:, a], len(P) - 1)])
            j = jj[ok, a]
            o1, o2 = O[ok], O[j]
            same = (
                np.array(
                    [X[u].layer == X[v].layer and (kind == 'rail' or X[u].name == X[v].name) for u, v in zip(o1, o2)],
                    bool,
                )
                if ok.any()
                else np.zeros(0, bool)
            )
            if same.any():
                i1, i2 = I[ok][same], I[j][same]
                add(
                    np.c_[i1, i2],
                    np.tile([1.0, -1.0], (len(i1), 1)),
                    np.zeros(len(i1)),
                    np.full(len(i1), 1 / (0.5 if kind == 'rail' else 1.2)),
                )
    # crossings on different levels
    ti = shapely.STRtree(lines)
    a, b = ti.query(lines, predicate='intersects')
    X_ = []
    for i, j in zip(a, b):
        hi, lo = X[i], X[j]
        if (
            hi.layer <= lo.layer
            or hi.cls == RAIL == lo.cls
            or {hi.a, hi.b} & {lo.a, lo.b}
            and hi.cls != RAIL
            and lo.cls != RAIL
        ):
            continue
        for g in getattr(shapely.intersection(lines[i], lines[j]), 'geoms', [shapely.intersection(lines[i], lines[j])]):
            if g.is_empty:
                continue
            q = np.array(g.coords[0])
            u = []
            for k in (i, j):
                s = lines[k].project(shapely.Point(q))
                m = min(np.searchsorted(S[k], s, 'right') - 1, len(S[k]) - 2)
                f = (s - S[k][m]) / max(S[k][m + 1] - S[k][m], 1e-6)
                u += [(idx[k][m], 1 - f), (idx[k][m + 1], f)]
            X_.append(
                (
                    np.array([x[0] for x in u]),
                    np.array([u[0][1], u[1][1], -u[2][1], -u[3][1]]),
                    clearance(lo) + SPAN['rail' if hi.cls == RAIL else 'street'],
                    i,
                    j,
                )
            )
    base = sp.csr_matrix((np.concatenate(V), (np.concatenate(R), np.concatenate(C))), shape=(rows, n))
    rhs = np.concatenate(B)
    N0 = (base.T @ base + sp.eye(n) * 1e-9).tocsc()
    r0 = base.T @ rhs
    # inequality constraints by active set: clearance, then grade
    ga = np.concatenate([ix[:-1] for ix in idx])
    gb = np.concatenate([ix[1:] for ix in idx])
    gh = np.concatenate([np.full(len(ix) - 1, max(e.length / (len(ix) - 1), 0.3)) for ix, e in zip(idx, X)])
    gm = np.concatenate([np.full(len(ix) - 1, GRADE[e.cls]) for ix, e in zip(idx, X)])
    clr = [False] * len(X_)
    steep = np.zeros(len(ga))
    y = None
    di, dv, ds = np.array(deck_i, int), np.array(deck_y), np.array(deck_s)
    for it in range(20):
        w = 1 / ds**2 / (1 + ((y[di] - dv) / (2.5 * ds)) ** 2) ** 2 if y is not None else 1 / ds**2
        D = sp.csr_matrix((w, (di, di)), shape=(n, n))
        N, r = (N0 + D).tocsc(), r0 + np.bincount(di, w * dv, n)
        if y is not None:
            Rr, Cc, Vv, Bb = [], [], [], []
            k = 0
            for u, (ix, w, C_, _, _) in enumerate(X_):
                gap = (y[ix] * w).sum()
                clr[u] = clr[u] and gap < C_ + 0.3 or gap < C_ - 0.02
                if clr[u]:
                    Rr += [k] * 4
                    Cc += list(ix)
                    Vv += list(w * 40.0)
                    Bb.append(C_ * 40.0)
                    k += 1
            g = (y[gb] - y[ga]) / gh
            over = np.abs(g) > gm * 1.01
            steep = np.where(over, np.sign(g), np.where(np.abs(g) < gm * 0.97, 0, steep))
            s = np.flatnonzero(steep)
            if len(s):
                m = len(s)
                Rr += list(np.repeat(np.arange(k, k + m), 2))
                Cc += list(np.c_[ga[s], gb[s]].ravel())
                Vv += list(np.tile([-1.0, 1.0], m) * 60.0)
                Bb += list(steep[s] * gm[s] * gh[s] * 60.0)
                k += m
            if k:
                A = sp.csr_matrix((Vv, (Rr, Cc)), shape=(k, n))
                N = (N + A.T @ A).tocsc()
                r = r + A.T @ np.array(Bb)
        y1 = splu(
            N,
            permc_spec='COLAMD' if n < 3000 else 'MMD_AT_PLUS_A',
            options={'SymmetricMode': True},
            diag_pivot_thresh=0.0,
        ).solve(r)
        dy = np.abs(y1 - y).max() if y is not None else 9
        y = y1
        if it > 3 and dy < 0.01:
            break
    for e, ix in zip(X, idx):
        e.y = y[ix]
    gap = np.array([(y[ix] * w).sum() - C_ for ix, w, C_, _, _ in X_]) if X_ else np.zeros(1)
    if log:
        print(
            f'profiles: {len(X)} edges {n} unknowns, {it + 1} rounds, {len(X_)} level crossings, worst clearance {gap.min():+.2f} m (short by > 0.1 m: {(gap < -0.1).sum()}), {time.time() - t0:.1f}s'
        )
        for u in np.argsort(gap)[:6]:
            print(
                '   ',
                X[X_[u][3]].name or CLS_(X[X_[u][3]]),
                'over',
                X[X_[u][4]].name or CLS_(X[X_[u][4]]),
                np.round(X[X_[u][3]].p.mean(0)),
                round(float(gap[u]), 2),
            )
    return X


STEP_REF = 4.0


def CLS_(e):
    return 'rail' if e.cls == RAIL else c.CLS[e.cls]


def report(E):
    """Max grade and tightest vertical curve per class."""
    from net import cum

    for k in range(6):
        g, r = [], []
        for e in E:
            if e.cls != k or e.y is None or len(e.y) < 3:
                continue
            h = e.length / (len(e.y) - 1)
            g.append(np.abs(np.diff(e.y)) / h)
            r.append(np.abs(np.diff(e.y, 2)) / h**2)
        if g:
            g, r = np.concatenate(g), np.concatenate(r)
            print(
                f'  {CLS[k]:10s} grade p50 {np.median(g) * 100:.1f}% p99 {np.percentile(g, 99) * 100:.1f}% max {g.max() * 100:.1f}%   vertical radius p1 {1 / max(np.percentile(r, 99), 1e-9):.0f} m  min {1 / max(r.max(), 1e-9):.0f} m'
            )
    bad = sorted(
        ((np.abs(np.diff(e.y)).max() / (e.length / (len(e.y) - 1)), e) for e in E if e.y is not None and len(e.y) > 1),
        key=lambda q: -q[0],
    )
    for g, e in bad[:14]:
        print(
            f'    {g * 100:5.1f}%  {CLS[e.cls]:9s} L{e.layer} {e.name[:28]:28s} {e.p[0].round()} -> {e.p[-1].round()}  {e.length:.0f} m   y {e.y[0]:.1f} .. {e.y[-1]:.1f}'
        )
