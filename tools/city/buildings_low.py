"""LOD1: the same building from a handful of prisms. The outline at street level stays within 0.2 m of the detailed one (cars collide with it), roofs keep their large planes.
high buildings also get a skyline version for more than 1.5 km."""

import numpy as np, shapely
from shapely.geometry import Polygon, box
from buildings_lib import polys
from buildings_mesh import Facet, flat, roof, ORNAMENT

MIT = dict(join_style='mitre', mitre_limit=2.0)


def calm(g, r, tol, least=3.0):
    """Close and open an outline by r, then straighten it; small courts are filled."""
    g = g.buffer(r, **MIT).buffer(-2 * r, **MIT).buffer(r, **MIT) if r else g
    return [
        Polygon(p.exterior, [h for h in p.interiors if Polygon(h).area > 40])
        for p in polys(shapely.make_valid(g.simplify(tol)), least)
    ]


def low_tower(T, o, most=4, close=0.16, tol=0.6):
    """At most `most` storeys of simplified outline: neighbours merge while their plans are close. World axes around o."""
    mv = lambda p: shapely.transform(p, lambda q: q - o)
    Z = [[a, b, shapely.union_all(ps)] for a, b, ps in T['zones'] if b - a > 0.3]
    while len(Z) > 1:
        A = [z[2].area for z in Z]
        c = [
            abs(A[k] - A[k + 1]) / max(A[k], A[k + 1]) + 0.013 * min(Z[k][1] - Z[k][0], Z[k + 1][1] - Z[k + 1][0])
            for k in range(len(Z) - 1)
        ]
        c[0] += 0.1 if Z[0][0] < 1 and abs(A[0] - A[1]) > 0.04 * A[0] else 0
        k = int(np.argmin(c))
        if c[k] > close and len(Z) <= most:
            break
        a, b = Z[k], Z[k + 1]
        Z[k] = [a[0], b[1], a[2] if (a[1] - a[0]) >= (b[1] - b[0]) or (a[0] < 1 and most > 2) else b[2]]
        del Z[k + 1]
    F = [
        Facet(mv(p), a, flat(b))
        for a, b, g in Z
        for p in (calm(g, 0.25, 0.2) if a < 1 and most > 2 else calm(g, 1.5 * tol, tol))
    ]
    for p, b, pl in T['caps']:
        if p.area > 40 and len(pl) < 9:
            F += roof(mv(p), b, [(x[0], x[1], x[2] + x[0] * o[0] + x[1] * o[1]) for x in pl], 0)
    return F


def low_block(F, H):
    """From the detailed solids: ordinary storeys and the large roof planes. Canted bays become square."""
    body = [f for f in F if f.tag == 0 and np.isscalar(f.y0)]
    by = {}
    out = []
    top = lambda f: f.plane[2] + f.plane[0] * f.poly.centroid.x + f.plane[1] * f.poly.centroid.y
    for f in body:
        x0, z0, x1, z1 = f.poly.bounds
        g = box(x0, z0, x1, z1) if f.poly.area < 9 and (x1 - x0) * (z1 - z0) < 1.45 * f.poly.area else f.poly
        by.setdefault(round(top(f) / 0.6), []).append((f, g))
    for fs in by.values():
        big = max(fs, key=lambda x: x[0].poly.area)[0]
        for p in calm(shapely.union_all([g for _, g in fs], grid_size=0.01), 0.06, 0.12, 1.2):
            out.append(Facet(p, 0.0, big.plane))
    dom = shapely.union_all([f.poly for f in out], grid_size=0.01) if out else Polygon()
    pitched = [
        [p, f]
        for f in F
        if f.tag == ORNAMENT and np.isscalar(f.y0) and f.poly.area > 6 and abs(f.plane[0]) + abs(f.plane[1]) > 0.05
        for p in polys(f.poly.intersection(dom, grid_size=0.01), 1.0)
    ]
    if pitched:  # under a pitched roof the walls go up to it in one piece
        cover = shapely.union_all([p for p, _ in pitched], grid_size=0.01)
        rest = []
        for g in out:
            for q in polys(g.poly.difference(cover, grid_size=0.01), 0.02):
                if q.area > 2.5 and not q.buffer(-0.35).is_empty:
                    rest.append(Facet(q, 0.0, g.plane))
                    continue
                e = [q.buffer(0.03).intersection(p).area for p, _ in pitched]
                k = int(np.argmax(e))
                if e[k] > 0:
                    pitched[k][0] = max(polys(pitched[k][0].union(q, grid_size=0.01)), key=lambda p: p.area)
        out = rest + [Facet(p, 0.0, f.plane, roof=f.roof) for p, f in pitched]
    return out or [Facet(f.poly, 0.0, flat(H)) for f in F[:1]]
