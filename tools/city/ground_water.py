"""Water bodies: level, bed and banks. The lake, the harbour and the slips lie at the level of Lake Ontario, the Don rises towards its source, ponds and pools lie just below the lowest point of their rim.
The surface itself (wv, wi) uses the triangles of the lake bed, so it meets the shore exactly."""

import numpy as np, shapely
from config import *
from packing import world

DEPTH = (2.6, 2.6, 1.3, 0.6)  # lake, harbour, river, pool
BANK = 12.0  # natural shores slope down over this distance
CHANNEL = 250.0  # south of this z the Don runs between sheet-pile walls


class Water:
    def __init__(s, wet, H):
        s.g = np.array([p for p, _ in wet], dtype=object)
        s.kind = np.array([k for _, k in wet], int)
        s.tree = shapely.STRtree(s.g)
        rim = lambda p: np.concatenate(
            [
                shapely.get_coordinates(shapely.segmentize(q.exterior, 6.0))
                for q in shapely.get_parts(p)
                if q.geom_type == 'Polygon'
            ]
        )
        frame = MAP.buffer(-1.0, join_style='mitre')
        inside = lambda q: q[shapely.contains_xy(frame, q[:, 0], q[:, 1])]
        area = shapely.area(s.g)
        s.knots, s.depth = [], np.array(DEPTH)[s.kind]
        s.soft = []
        big = [i for i in range(len(wet)) if s.kind[i] == 2 and area[i] > 8000]
        if big:  # the river never runs uphill and never stands above its banks
            q = np.concatenate([inside(rim(s.g[i])) for i in big])
            y = H(q[:, 0], q[:, 1]) - 0.5
            b = np.floor(q[:, 1] / 120).astype(int)
            z = np.unique(b)
            low = np.minimum.accumulate([np.percentile(y[b == k], 4) for k in z])
            river = (z * 120.0 + 60, np.maximum(low, LAKE_Y))
        for i, (p, k) in enumerate(wet):
            if i in big:
                s.knots.append(river)
                s.soft.append(i)
                continue
            q = inside(rim(p)) if k > 1 else ()
            s.knots.append(
                (
                    np.zeros(1),
                    np.array(
                        [
                            max(LAKE_Y, np.percentile(H(q[:, 0], q[:, 1]), 2) - (0.12 if area[i] < 400 else 0.3))
                            if len(q)
                            else LAKE_Y
                        ]
                    ),
                )
            )
            if k > 1 and area[i] > 1500 and p.centroid.y < -300:
                s.soft.append(i)  # ponds of the valley
        s.near = shapely.STRtree(s.g[s.soft])

    def level(s, i, z):
        """Surface level of body i[k] at z[k]."""
        out = np.zeros(len(z))
        for k in np.unique(i):
            m = i == k
            out[m] = np.interp(z[m], *s.knots[k])
        return out

    def of(s, mid):
        """The body each face middle lies in."""
        a, b = s.tree.query(mid, predicate='intersects')
        out = np.zeros(len(mid), int)
        out[a[::-1]] = b[::-1]
        return out

    def shores(s, env):
        """Mesh lines beside natural shores."""
        g = s.g[s.soft][s.near.query(env, predicate='dwithin', distance=BANK)]
        return [shapely.boundary(shapely.buffer(g, d, quad_segs=3)) for d in (2.5, 6.0, BANK)] if len(g) else []

    def bank(s, V, top, cd):
        """Land beside natural water runs down to it; streets and sidewalks stay as they are."""
        k = np.flatnonzero(cd > 4.5)
        if not len(k) or not len(s.soft):
            return top
        (a, b), d = s.near.query_nearest(
            shapely.points(V[k]), max_distance=BANK, return_distance=True, all_matches=False
        )
        k = k[a]
        low = s.level(np.array(s.soft)[b], V[k, 1]) + 0.25 + 0.5 * d
        w = np.clip((cd[k] - 4.5) / 4, 0, 1)
        top = top.copy()
        top[k] = np.where(low < top[k], top[k] + (low - top[k]) * w * np.clip((BANK - d) / 4, 0, 1), top[k])
        return top


def surface(w, V, T, own, body):
    """Packed vertices and triangles of the water over the faces that lie in body[face] >= 0."""
    t = np.flatnonzero(body[own] >= 0)
    c = T[t].ravel()
    b = np.repeat(body[own[t]], 3)
    return world(np.c_[V[c, 0], w.level(b, V[c, 1]), V[c, 1]], [0, 1, 0], V[c], w.kind[b].astype(np.uint32)), np.arange(
        len(c)
    ).reshape(-1, 3)
