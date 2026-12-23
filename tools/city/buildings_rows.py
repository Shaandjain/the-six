"""What neighbours share. Surveyed outlines of a row leave slits of a few centimetres between houses and little steps between fronts that are one plane in reality:
fronts of a row that nearly line up become flush, and side walls move until they touch the neighbour."""

import functools
from collections import defaultdict
import numpy as np, shapely
from shapely import STRtree
from buildings_lib import polys
from buildings_shape import Site

STEP, SLIT, REACH, LAP = (
    0.2,
    0.42,
    0.62,
    0.012,
    # fronts closer than STEP are one plane; gaps that start below SLIT are closed as far as they stay below REACH; overlap
    # that hides rounding to 1 cm on both sides
)


def fronts_of(g):
    """Street-facing edges of a straightened outline: (depth, from, to)"""
    out = []
    for p in polys(g):
        q = np.array(shapely.orient_polygons(p).exterior.coords)
        for a, b in zip(q[:-1], q[1:]):
            if abs(a[1] - b[1]) < 0.012 and b[0] - a[0] > 0.5:
                out.append((a[1], a[0], b[0]))
    return out


def moved(parts, f):
    """Parts with their vertices moved by f, unless that spoils the outline."""
    out = []
    for p, h in parts:
        g = polys(shapely.make_valid(shapely.transform(p, f)), 0.5)
        out += [(x, h) for x in g] if g and abs(sum(x.area for x in g) - p.area) < 0.2 * p.area + 1 else [(p, h)]
    return out


class Rows:
    def __init__(s, U, F):
        s.U, s.F, s.tree, s.row = U, F, STRtree(F), defaultdict(list)
        for i, u in enumerate(U):
            s.row[u['row']].append(i)
        for m in s.row.values():
            m.sort(key=lambda i: U[i]['unit'])
        s.raw, s.fronts, s.world = (functools.lru_cache(4096)(f) for f in (s._raw, s._fronts, s._world))

    def _raw(s, i):
        u = {k: v for k, v in s.U[i].items() if k != 'shape'}
        return Site(u).parts

    def _fronts(s, i):
        """Depth of the street-facing edges near the front, on an axis the whole row shares."""
        g = shapely.union_all([p for p, _ in s.raw(i)], grid_size=0.01)
        u = s.U[i]
        return [(v - u['c'] @ u['front'], v, lo, hi) for v, lo, hi in fronts_of(g) if v < g.bounds[1] + 3.5]

    def _world(s, i):
        if s.U[i]['src'] == 2:
            return s.F[i]
        u = s.U[i]
        M, o = u['M'], u['c']
        return shapely.transform(
            shapely.union_all([p for p, _ in s.raw(i)], grid_size=0.01), lambda q: q[:, :1] * M[0] - q[:, 1:] * M[1] + o
        )

    def shape(s, i):
        """Parts of building i, in its street frame, fitted to the neighbours."""
        P = s.flush(i, s.raw(i))
        near = [j for j in s.tree.query(s.F[i], predicate='dwithin', distance=REACH + 0.1).tolist() if j != i]
        return s.meet(i, P, near)

    def flush(s, i, P):
        u = s.U[i]
        row = s.row[u['row']]
        k0 = u['unit']
        by = []
        if len(row) < 2:
            return P
        for y, v, lo, hi in s.fronts(i):
            ys = [y]
            for step in (-1, 1):
                k, at = k0 + step, y
                while 0 <= k < len(row) and s.U[row[k]]['src'] != 2 and s.U[row[k]]['front'] @ u['front'] > 0.999999:
                    c = [w for w, *_ in s.fronts(row[k]) if abs(w - at) < STEP]
                    if not c:
                        break
                    at = min(c, key=lambda w: abs(w - at))
                    ys.append(at)
                    k += step
            d = float(np.mean(ys)) - y
            if 0.004 < abs(d) < 0.3:
                by.append((v, lo, hi, d))

        def f(q):
            r = q.copy()
            for v, lo, hi, d in by:
                r[(np.abs(q[:, 1] - v) < 0.015) & (q[:, 0] > lo - 0.03) & (q[:, 0] < hi + 0.03), 1] = v + d
            return r

        return moved(P, f) if by else P

    def meet(s, i, P, near):
        """Side walls move onto the neighbour, each end by its own distance because lots are not quite parallel. Of two parallel neighbours only the first one moves."""
        u = s.U[i]
        M, o = u['M'], u['c']
        at = lambda x, d: x * M[0] - d * M[1] + o
        near = [j for j in near if j > i or s.U[j]['src'] == 2 or abs(s.U[j]['M'][0] @ M[0]) < 0.7]
        by = []
        if not near:
            return P
        W = np.array([s.world(j) for j in near], dtype=object)
        for p in polys(shapely.union_all([p for p, _ in P], grid_size=0.01)):
            q = np.array(shapely.orient_polygons(p).exterior.coords)
            for a, b in zip(q[:-1], q[1:]):
                e = b - a
                L = np.hypot(*e)
                if L < 1.2 or abs(e[0]) > 0.35 * L:
                    continue
                side = np.sign(e[1])
                t0 = 0.25 / L
                g = []
                for t in (t0, 0.5, 1 - t0):
                    x, d = a + e * t
                    c = at(x - side * 0.3, d)
                    r = shapely.intersection(shapely.LineString([c, at(x + side * REACH, d)]), W)
                    y = float(np.where(shapely.is_empty(r), 9.0, shapely.distance(shapely.Point(c), r)).min()) - 0.3
                    g.append(y if -0.15 < y < 8 else None)
                known = [y for y in g if y is not None]
                if not known or min(known) > SLIT:
                    continue
                g0, g1 = [next(y for y in o_ if y is not None) for o_ in (g, g[::-1])]
                k = (g1 - g0) / (1 - 2 * t0)
                g0, g1 = g0 - k * t0, g1 + k * t0
                if max(g0, g1) > -LAP:
                    by.append((a, e, side, max(0.0, g0) + LAP, max(0.0, g1) + LAP))

        def f(q):
            r = q.copy()
            for a, e, side, g0, g1 in by:
                t = (q - a) @ e / (e @ e)
                on = (np.abs((q - a) @ [e[1], -e[0]]) < 0.02 * np.hypot(*e)) & (t > -0.004) & (t < 1.004)
                r[on, 0] = q[on, 0] + side * (g0 + (g1 - g0) * np.clip(t[on], 0, 1))
            return r

        return moved(P, f) if by else P
