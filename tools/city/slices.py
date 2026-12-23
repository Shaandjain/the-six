"""Turn a detailed building (thousands of mullion/fin faces) into clean stacked prisms.
Footprint at height h = union of every upward-facing face at or above h, projected to plan. Consecutive levels with the same outline merge."""

import numpy as np, shapely
from shapely.geometry import Polygon, MultiPolygon


def polys(g):
    return [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon' and p.area > 0]


def clean(g, r=0.45, tol=0.08, min_area=4.0):
    g = (
        shapely.make_valid(g)
        .buffer(r, join_style='mitre', mitre_limit=2)
        .buffer(-2 * r, join_style='mitre', mitre_limit=2)
        .buffer(r, join_style='mitre', mitre_limit=2)
    )
    out = []
    for p in polys(g.simplify(tol)):
        if p.area < min_area:
            continue
        out.append(Polygon(p.exterior, [h for h in p.interiors if Polygon(h).area > 6.0]))
    return MultiPolygon(out)


def slice_building(rings, elev, base, min_step=1.2, min_area=6.0):
    """rings: list of (n,2) xz arrays of up-facing faces, elev: their mean elevation. -> [(y0, y1, MultiPolygon)], low to high"""
    P = shapely.make_valid(np.array([Polygon(r) for r in rings], dtype=object))
    A = shapely.area(P)
    k = A > 0.02
    P, elev, A = P[k], elev[k], A[k]
    if not len(P):
        return []
    o = np.argsort(elev)
    e, a = elev[o], A[o]
    levels, i = [], 0  # cluster roof heights
    while i < len(e):
        j = np.searchsorted(e, e[i] + min_step, 'right')
        m = a[i:j].sum()
        if m > min_area:
            levels.append(float((e[i:j] * a[i:j]).sum() / m))
        i = j
    if not levels:
        return []
    segs, y0 = [], base
    for L in levels:
        g = clean(shapely.union_all(P[elev >= L - min_step], grid_size=0.01))
        if g.is_empty:
            break
        if L - y0 < 0.4:
            continue
        if segs and segs[-1][2].symmetric_difference(g).area < max(4.0, 0.012 * g.area):
            segs[-1] = (segs[-1][0], L, segs[-1][2])
        else:
            segs.append((y0, L, g))
        y0 = L
    return segs
