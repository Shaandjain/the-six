"""Where cars stand away from the curb: parking lots, driveways, pads behind the houses along the laneways, and the board fences between the garages. Used by props.py after the mapped trees and before the planted ones."""

from world_place import *

LONG, WIDE = 2.35, 0.95  # half length and half width of a parked car
STALL, DEEP, AISLE = 2.62, 5.3, 6.2


def boxes(p, yaw, grow=0.0):
    f, x = fwd(yaw) * (LONG + grow), side(yaw) * (WIDE + grow)
    return shapely.polygons(np.stack([p + f + x, p + f - x, p - f - x, p - f + x], 1))


def park(X, p, yaw, inside=None, wall=0.25):
    """Keep the stalls that are clear of walls, streets, drives, each other and of everything placed before. -> mask"""
    K = X.K
    p = np.asarray(p, float).reshape(-1, 2)
    n = len(p)
    yaw = np.broadcast_to(np.asarray(yaw, float), n)
    ok = np.zeros(n, bool)
    if not n:
        return ok
    g = boxes(p, yaw)
    ok = shapely.contains_properly(K.region, g)
    ok[K.btree.query(boxes(p, yaw, wall), predicate='intersects')[0]] = False
    ok[K.road.tree.query(g, predicate='intersects')[0]] = False
    ok[K.lanes.query(boxes(p, yaw, -0.2), predicate='intersects')[0]] = False
    if inside is not None:
        ok &= shapely.contains_xy(inside, *p.T) & (
            shapely.area(shapely.intersection(inside, g)) > 0.9 * shapely.area(g)
        )
    c_ = (p[:, None] + fwd(yaw)[:, None] * np.array([-1.4, 0, 1.4])[None, :, None]).reshape(-1, 2)
    ok &= K.free(c_, 0.85).reshape(n, 3).all(1)
    i, j = shapely.STRtree(g).query(boxes(p, yaw, -0.05), predicate='intersects')
    for a, b in sorted({(max(a, b), min(a, b)) for a, b in zip(i.tolist(), j.tolist()) if a != b}):
        ok[a] &= not ok[b]
    K.stall(p[ok], yaw[ok])
    K.block(c_[np.repeat(ok, 3)], 0.95)
    return ok


def lots(X, rng):
    """Mapped surface parking: cars square to the aisles that OSM knows, else in double rows along the longer side."""
    K, n = X.K, X.n
    tags, G = X.land
    E = [e for e in n.edges if e.cls in (C_AISLE, C_SERVICE) and not e.deck]
    T = shapely.STRtree(ln := np.array([shapely.LineString(e.xz) for e in E], dtype=object))
    num = 0
    for t, g in zip(tags, G):
        if (
            t.get('amenity') != 'parking'
            or t.get('parking', 'surface') != 'surface'
            or t.get('building')
            or t.get('covered') == 'yes'
            or t.get('level', '0') not in ('0', '')
            or t.get('location') in ('underground', 'roof')
            or g.area < 55
            or not g.intersects(K.region)
        ):
            continue
        shapely.prepare(g)
        P, Y = [], []
        for i in T.query(g, predicate='intersects'):
            q = shapely.intersection(ln[i], g)
            q = max(
                (a for a in getattr(q, 'geoms', [q]) if a.geom_type == 'LineString'),
                key=lambda a: a.length,
                default=None,
            )
            if q is None or q.length < 5 or E[i].cls == C_SERVICE and q.length < 14:
                continue
            q = shapely.get_coordinates(q)
            u = np.arange(1.4, cum(q)[-1] - 1.2, STALL)
            g_ = at(np.c_[q, tangents(q)], u)
            t_ = unit(g_[:, 2:])
            r = np.c_[-t_[:, 1], t_[:, 0]]
            for s in (1, -1):
                P.append(g_[:, :2] + r * s * (max(E[i].width / 2, 2.9) + DEEP / 2))
                Y.append(facing(r * s))
        if not P:
            b = shapely.get_coordinates(shapely.oriented_envelope(g))[:4]
            o, u, v = b[0], b[1] - b[0], b[2] - b[1]
            if u @ u < v @ v:
                o, u, v = b[1], v, -u
            Lu, Lv = math.hypot(*u), math.hypot(*v)
            u, v = u / Lu, v / Lv
            m = 2 * DEEP + AISLE
            k = max(1, int((Lv + AISLE * 0.6) // m))
            a = np.arange(STALL / 2 + 0.2, Lu - 1.2, STALL)
            rows = [
                (i * m + w, s)
                for i in range(k)
                for w, s in ((DEEP / 2, -1), (DEEP * 1.5 + AISLE, 1))
                if i * m + w + DEEP / 2 < Lv + 0.4
            ]
            pad = (Lv - max((w for w, _ in rows), default=0) - DEEP / 2) / 2
            for w, s in rows:
                P.append(o + u * a[:, None] + v * (w + max(pad, 0)))
                Y.append(np.full(len(a), yaw_of(v * s)))
        if P:
            num += int(park(X, np.concatenate(P), np.concatenate(Y), g).sum())
    return num


def drives(X, rng):
    """Front drives and parking pads of houses: the car stands between sidewalk and wall, mostly nose first."""
    C, P, Y = X.C, [], []
    at_ = [
        (e, u, g)
        for e, v in X.plan.drives.items()
        if e >= 0 and X.n.edges[e].cls in (C_LOCAL, C_TERTIARY)
        for u, g, w in v
        if w < 3.4
    ]
    for e, u, g in at_:
        i = C.rows(e)
        i = i[C.sg[i] == g]
        if not len(i):
            continue
        j = i[np.argmin(np.abs(C.u[i] - u))]
        back = (C.wall[j] - 0.8 if C.wall[j] < 13.5 else 10.2) - LONG
        if back - LONG > 3.3 and rng.random() < 0.8:
            P.append(C.p[j] + C.n[j] * back + C.t[j] * rng.normal(0, 0.12))
            Y.append(float(facing(C.n[j] * (1 if rng.random() < 0.8 else -1))[0]) + rng.normal(0, 0.02))
    return int(park(X, P, np.array(Y)).sum()), len(at_)


def laneways(X, rng):
    """Behind the houses, wherever no garage stands at the lane: a parking pad here and there, board fences else."""
    P, N = [], []
    for e in X.n.edges:
        if e.cls != C_LANE or e.deck or e.length < 12:
            continue
        u = np.arange(2.2, e.length - 1.8, 3.08)
        g = at(np.c_[e.xz, tangents(e.xz)], u)
        t = unit(g[:, 2:])
        r = np.c_[-t[:, 1], t[:, 0]]
        for s in (1, -1):
            P.append(g[:, :2] + r * s * (e.width / 2 + 0.4))
            N.append(r * s)
    P, N = np.concatenate(P), np.concatenate(N)
    i, w = X.C.near(P, 8.0)
    k = (i < 0) | (w > 4.6)
    P, N = P[k], N[k]  # not across the sidewalk at the mouth of the lane
    h = hash2(*np.round(P * 8).astype(int).T) % 100
    pad = h < 30
    a = park(
        X,
        (P + N * (LONG + 0.35))[pad],
        facing(N[pad]) + math.pi * (h[pad] < 6) + rng.normal(0, 0.03, pad.sum()),
        wall=0.3,
    )
    left = ~pad
    left[np.flatnonzero(pad)[~a]] = True
    left &= h > 9
    k = X.K.put('fence_wood', P[left], facing(-N[left]), road=0.2, wall=0.03, own=False)
    return int(a.sum()), int(k.sum())


def build(X, rng, say):
    say('cars in lots', lots(X, rng), 'on drives', drives(X, rng), 'pads and fences along laneways', laneways(X, rng))
