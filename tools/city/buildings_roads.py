"""Streets and lanes that run through buildings: no wall may stand across a car lane between .5 and 3.4 m above it (docs/modules/world-format.md).
passages(U, W)  a road that takes an edge or most of a building: the building gives way; one that runs through the middle of a high building: u['cut'] = [(strip, road level lowest, highest)]
carve(F, cut)   opens the solids of a high building: a passage under it, or a notch where a deck runs through"""

from collections import Counter
import numpy as np, shapely
from shapely import STRtree
import config as c
from buildings_lib import polys
from buildings_mesh import flat

CLEAR = 5.0  # m, height of a passage


class Ways:
    """Every way a car can drive: .l centre line, .strip pavement, .mid the part of it where cars are, .street or lane, .name, .p points with height, .on does it go on at its two ends"""

    def __init__(s):
        from net import Net

        E = [e for e in Net.load().edges if e.cls <= c.C_AISLE and len(e.p) > 1]
        deg = Counter(k for e in E for k in (e.a, e.b))
        s.l = np.array([shapely.LineString(e.xz) for e in E], dtype=object)
        s.street = np.array([e.cls <= c.C_LOCAL for e in E])
        w = np.where(s.street, [e.width + 0.5 for e in E], [min(max(e.width, 3.2), 6.0) + 0.4 for e in E])
        s.strip, s.mid = (shapely.buffer(s.l, x / 2, cap_style='flat') for x in (w, np.maximum(w - 3.4, 0.3)))
        s.p = [e.p for e in E]
        s.name = [e.name or '' for e in E]
        s.on = [(deg[e.a] > 1, deg[e.b] > 1) for e in E]

    def through(s, r, f):
        """Does way r cross the footprint, instead of touching it or ending in it (a ramp, a loading dock)?"""
        if s.street[r]:
            return s.mid[r].intersection(f).area > 1.0
        a, b = (f.contains(shapely.get_point(s.l[r], k)) for k in (0, -1))
        return s.l[r].intersection(f).length > 1.0 and not (a and not s.on[r][0]) and not (b and not s.on[r][1])


def passages(U, W):
    from terrain import Field

    H = Field.load()
    F = np.array([u['foot'] for u in U], dtype=object)
    i, j = STRtree(F).query(W.mid, predicate='intersects')
    said = Counter()
    lost = set()
    for r, b in zip(i.tolist(), j.tolist()):
        if b in lost or 'span' in U[b] or not W.through(r, F[b]):
            continue
        u = U[b]
        q = W.p[r][:, [0, 2]]
        d = shapely.distance(shapely.points(q), F[b]) < 4.0
        y = W.p[r][d if d.any() else slice(None), 1]
        g = float(H(*u['c']))
        top = max(h for _, h in u['parts'])
        if y.max() < g - 3.0 or y.min() > g + top + 0.5:
            continue  # a tunnel, or a deck above the roof
        rest = [q for q in polys(F[b].difference(W.strip[r]), 12.0) if not q.buffer(-0.8).is_empty]
        left = sum(q.area for q in rest) / F[b].area
        if top > 6.8 and (u['src'] == 2 or len(rest) > 1 or 0.3 < left < 0.6):
            u.setdefault('cut', []).append((W.strip[r].intersection(F[b].buffer(1.5)), float(y.min()), float(y.max())))
            said['passage' if y.min() < g + 3 else 'deck'] += 1
            continue
        ps = [
            (q, h) for p, h in u['parts'] for q in polys(p.difference(W.strip[r]), 4.0) if not q.buffer(-0.8).is_empty
        ]
        said['cut back'] += 1
        if ps:
            u['parts'] = ps
            u['foot'] = F[b] = shapely.union_all([p for p, _ in ps], grid_size=0.001)
        else:
            lost.add(b)
    print('   roads through buildings', dict(said), 'removed', len(lost))
    return [u for k, u in enumerate(U) if k not in lost]


def carve(F, cut):
    """cut = [(strip in the frame of the facets, road level lowest and highest above the base)]"""
    for strip, lo, hi in cut:
        out = []
        for f in F:
            if not np.isscalar(f.y0) or not f.poly.intersects(strip):
                out.append(f)
                continue
            out += [f._replace(poly=p) for p in polys(f.poly.difference(strip), 0.05)]
            for p in polys(f.poly.intersection(strip), 0.05):
                top = f.plane[0] * p.centroid.x + f.plane[1] * p.centroid.y + f.plane[2]
                if lo > 3.0:
                    out += (
                        [f._replace(poly=p, plane=flat(min(lo - 1.2, top)))] if f.y0 < lo - 2.0 else []
                    )  # deck: what stands under it stays
                elif top > hi + CLEAR + 1.0:
                    out.append(f._replace(poly=p, y0=max(f.y0, hi + CLEAR)))
        F = out
    return F
