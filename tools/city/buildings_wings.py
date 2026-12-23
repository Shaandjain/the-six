"""Pitched roofs over outlines that are not a rectangle: the outline is read as crossing wings (nave, transept, hall), each with its own ridge, and the higher roof wins where they meet."""

import numpy as np, shapely
from shapely.geometry import Polygon, box
from buildings_lib import polys, turn
from buildings_mesh import split_planes


def wings(p, most=3, narrow=4.0):
    """Largest rectangles inside an outline, each mostly outside the ones before. -> [(rectangle, unit vector along the ridge, length, width)]"""
    e = np.array(shapely.oriented_envelope(p).exterior.coords)
    a, b = e[1] - e[0], e[2] - e[1]
    a = a if np.hypot(*a) > np.hypot(*b) else b
    a = a / np.hypot(*a)
    M = np.array([a, [-a[1], a[0]]])
    q = turn(p, M)
    out = []
    xy = shapely.get_coordinates(q)

    def lines(v):
        v = np.unique(np.round(v, 1))
        return v[np.r_[True, np.diff(v) > 0.35]]

    X, Y = lines(xy[:, 0]), lines(xy[:, 1])
    X, Y = [v if len(v) < 28 else np.linspace(v[0], v[-1], 28) for v in (X, Y)]
    cx, cy = np.meshgrid((X[:-1] + X[1:]) / 2, (Y[:-1] + Y[1:]) / 2)
    ok = shapely.contains_xy(q, cx.ravel(), cy.ravel()).reshape(cx.shape)
    A = np.outer(np.diff(Y), np.diff(X))
    new = np.where(ok, A, 0.0)
    for _ in range(most):
        best = (0,)
        for i in range(len(X) - 1):
            row = np.ones(len(Y) - 1, bool)
            for j in range(i, len(X) - 1):
                row &= ok[:, j]
                if not row.any():
                    break
                w = X[j + 1] - X[i]
                gain = np.r_[0, np.cumsum(new[:, i : j + 1].sum(1))]
                k = 0
                while k < len(row):
                    if not row[k]:
                        k += 1
                        continue
                    m = k
                    while m < len(row) and row[m]:
                        m += 1
                    g = gain[m] - gain[k]
                    h = Y[m] - Y[k]
                    if min(w, h) >= narrow and g > 0.35 * w * h and g > best[0]:
                        best = (g, i, j + 1, k, m)
                    k = m
        if best[0] < 40 or out and best[0] < 0.12 * p.area:
            break
        _, i, j, k, m = best
        new[k:m, i:j] = 0
        r = box(X[i], Y[k], X[j], Y[m])
        w, h = X[j] - X[i], Y[m] - Y[k]
        along = w >= h if not out or max(w, h) > 1.25 * min(w, h) else abs(out[0][1] @ M[0]) < 0.5
        out.append((r, M[0], w, h) if along else (r, M[1], h, w))
    first = out[0][0] if out else None
    for n, (r, ax, l, w) in enumerate(out[1:], 1):  # a wing runs on under the main roof until its ridge meets the slope
        x0, y0, x1, y1 = r.bounds
        X0, Y0, X1, Y1 = first.bounds
        along = abs(ax @ M[0]) > 0.5
        if along and min(y1, Y1) - max(y0, Y0) > 0.6 * (y1 - y0):
            x0, x1 = (
                (min(x0, (X0 + X1) / 2), max(x1, X0))
                if x0 >= X1 - 0.5
                else (x0, max(x1, (X0 + X1) / 2))
                if x1 <= X0 + 0.5
                else (x0, x1)
            )
        if not along and min(x1, X1) - max(x0, X0) > 0.6 * (x1 - x0):
            y0, y1 = (
                (min(y0, (Y0 + Y1) / 2), y1)
                if y0 >= Y1 - 0.5
                else (y0, max(y1, (Y0 + Y1) / 2))
                if y1 <= Y0 + 0.5
                else (y0, y1)
            )
        out[n] = (box(x0, y0, x1, y1), ax, l, w)
    return [(turn(r, M.T), ax, l, w) for r, ax, l, w in out]


def higher(p, a, b):
    """The part of p where plane a lies above plane b."""
    d = np.subtract(a, b)
    n = np.hypot(d[0], d[1])
    c = np.array(p.centroid.coords[0])
    if n < 1e-6:
        return p if d[2] > 1e-3 else None
    u = d[:2] / n
    o = c - u * ((d[:2] @ c + d[2]) / n)
    t = np.array([-u[1], u[0]])
    K = 400.0
    g = p.intersection(Polygon([o - t * K, o + t * K, o + t * K + u * K, o - t * K + u * K]))
    return g if g.area > 0.02 else None


def gables(W, eave, ridges, within):
    """Union of the gabled roofs of several wings. -> [(polygon, plane)], polygons do not overlap"""
    out = []
    for (r, ax, _, w), top in zip(W, ridges):
        v = np.array([-ax[1], ax[0]])
        c = np.array(r.centroid.coords[0]) @ v
        k = (top - eave) / (w / 2)
        new = [
            (f, pl)
            for q in polys(r.intersection(within, grid_size=0.001), 1.0)
            for f, pl in split_planes(q, [(k * v[0], k * v[1], top - k * c), (-k * v[0], -k * v[1], top + k * c)])
        ]
        had = shapely.union_all([g for g, _ in out], grid_size=0.001)
        keep = []
        for g, q in out:
            up = [
                (h, pl)
                for f, pl in new
                for x in polys(g.intersection(f, grid_size=0.001), 0.05)
                for h in [higher(x, pl, q)]
                if h is not None
            ]
            keep += [(y, pl) for h, pl in up for y in polys(h, 0.05)]
            keep += [
                (y, q)
                for y in polys(
                    g.difference(shapely.union_all([h for h, _ in up], grid_size=0.001), grid_size=0.001), 0.05
                )
            ]
        out = keep + [(y, pl) for f, pl in new for y in polys(f.difference(had, grid_size=0.001), 0.05)]
    return out
