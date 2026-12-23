"""True heights and terraces of the larger outlines, and towers the City data do not have (docs/research/streetscape.md 9.1).
An outline has a single height, and a podium or a shop next to a tower often carries that of the tower. Three witnesses:
  survey   the flat roofs of the City's 3D massing: they also cut an outline into podium, terraces and tower
  osm      heights and storeys of OpenStreetMap buildings and building parts
  models   the City Planning models next door
Then OpenStreetMap towers that nothing here reaches are added, and a few that no source has."""

import re
from collections import defaultdict
import numpy as np, shapely
from shapely import STRtree
from shapely.geometry import Polygon, box
import buildings_lib as lib
from buildings_lib import polys
from buildings_tower import plain

MIT = dict(join_style='mitre', mitre_limit=2.0)
FLOOR = dict(office=3.9, commercial=3.9, university=4.0, hospital=4.2)
WRONG = {
    10443759,
    41949959,
}  # OSM ids whose height is not true: Ted Rogers School (110 m written, nine floors), the low wing beside 390 Bay
TRUE = {
    (669, -2145): (14.0, 14.0),
    (2667, 664): (30.0, 30.0),
    (2752, 614): (28.0, 28.0),
    (51, -2179): (14.0, 14.0),
    (-920, 984): (30.0, 30.0),
    (500, -214): (130.0, 12.0),
    (502, -253): (130.0, 12.0),
    (503, -237): (130.0, 12.0),
    # x, z of outlines that every source has too high -> height of the tower and of what is around it, estimated from
    # photos and floors
}
UNFINISHED = {
    3165: 130.0,
    3164: 200.0,
}  # models of towers still going up in December 2026: Concord Sky (photo of 5 December), Forma East (estimate)


def rect(x0, x1, z0, z1, r=0.0):
    return box(x0 + r, z0 + r, x1 - r, z1 - r).buffer(r, quad_segs=2)


def stack(name, *zones):
    """A tower from sizes (from, to, polygon), in the form of a City Planning model."""
    return dict(
        name=name,
        zones=[(float(a), float(b), [p]) for a, b, p in zones],
        caps=[],
        posts=[],
        balconies=[],
        height=float(zones[-1][1]),
        axis=0.0,
        tris=200,
        id=0,
        ground=np.nan,
    )


W, N = (
    rect(116, 147, -2004, -1973.5),
    rect(117.4, 145.6, -2002.6, -1974.9),
)  # the hanging floors of One Bloor West and the dark belts between them
HAND = [
    stack(
        'One Bloor West',
        *[
            (a, b, (W, N)[k % 2])
            for k, (a, b) in enumerate(
                ((0, 67), (67, 76), (76, 130), (130, 140), (140, 194), (194, 203), (203, 263), (263, 272), (272, 296))
            )
        ],
        (296, 305.6, rect(122, 141, -1998, -1979.5)),
        (305.6, 308.6, W),
    ),
    dict(stack('8 Elm', (0, 134, rect(133, 164, -541, -508, 3.0))), site=True),
    stack('Mirvish Village', (0, 54, rect(-1929, -1906, -1928, -1913))),
    stack('Mirvish Village', (0, 54, rect(-1971, -1948, -1954, -1929))),
]


def num(s):
    m = re.match(r'\s*(\d+\.?\d*)', str(s or ''))
    return float(m.group(1)) if m else 0.0


def top_of(t):
    """Height above the street that the tags of a building or a part give, 0 = none."""
    h, n = num(t.get('height')), num(t.get('building:levels'))
    return h if h > 3 else n * FLOOR.get(t.get('building', t.get('building:part')), 3.1) + 3 if n else 0.0


def largest(g):
    return max(polys(g) or [Polygon()], key=lambda p: p.area)


class Osm:
    """OSM buildings .G with tops .gt and building parts .P with tops .pt; .kids = parts of a building, -1 = parts without one."""

    def __init__(s, B, P):
        k = [i for i, t in enumerate(P[1]) if top_of(t) and t['building:part'] not in ('roof', 'steps', 'column')]
        s.P, s.pt = P[0][k], np.array([top_of(P[1][i]) for i in k])
        s.G, s.tags = B[:2]
        s.gt = np.array(
            [0.0 if i in WRONG or t['building'] in ('bridge', 'roof') else top_of(t) for t, i in zip(*B[1:])]
        )
        s.p, s.g = STRtree(s.P), STRtree(s.G)
        s.kids = defaultdict(list)
        i, j = s.g.query(shapely.point_on_surface(s.P), predicate='intersects')
        own = dict(zip(i[np.argsort(-shapely.area(s.G[j]))].tolist(), j[np.argsort(-shapely.area(s.G[j]))].tolist()))
        [s.kids[own.get(q, -1)].append(q) for q in range(len(s.P))]
        s.split = np.array(
            [
                bool(q) and (s.pt[q].max() > 0.8 * h or shapely.area(s.P[q]).sum() > 0.3 * g.area)
                for g, h, q in zip(s.G, s.gt, (s.kids.get(k, []) for k in range(len(s.G))))
            ]
        )  # its parts say more than the building

    def over(s, p):
        """[(piece of p, top, building or -1, share of the building or part that lies in p)] without overlaps"""
        out = []
        rest = p
        c = s.p.query(p, predicate='intersects')
        for k in c[np.argsort(-s.pt[c])]:
            q = rest.intersection(s.P[k])
            if q.area > 1:
                out.append((q, float(s.pt[k]), -1, q.area / s.P[k].area))
                rest = rest.difference(s.P[k])
        for k in s.g.query(rest, predicate='intersects'):
            q = rest.intersection(s.G[k])
            if q.area > 1 and s.gt[k] and not s.split[k]:
                out.append((q, float(s.gt[k]), int(k), q.area / s.G[k].area))
        return out


def core(p, size=800.0):
    """Where a tower would stand on a podium: the outline drawn in until it has the plan of a tower."""
    while p.area > size:
        q = largest(p.buffer(-1.0, **MIT))
        if q.area < 60:
            break
        p = q
    return p


def terraces(p, S):
    """Flat roofs S = [(polygon, height)] over the outline p -> [(polygon, height)], first the whole outline, then what stands on it. Edges within 1.3 m of the outline go to the outline."""
    S = sorted(S, key=lambda x: -x[1])
    L = []
    seen = Polygon()
    k = 0
    while k < len(S):
        e = k + 1
        while e < len(S) and S[e][1] > S[k][1] - 2.4:
            e += 1
        g = shapely.union_all([q for q, _ in S[k:e]], grid_size=0.01)
        w = [q.area for q, _ in S[k:e]]
        y = float(np.average([y for _, y in S[k:e]], weights=w))
        k = e
        if g.difference(seen).area > max(18.0, 0.03 * p.area):
            L.append((shapely.union_all([L[-1][0], g] if L else [g], grid_size=0.01), y))
        seen = seen.union(g)
    if not L:
        return []
    out = [(p, L[-1][1])]
    rim = p.difference(p.buffer(-1.3, **MIT))
    for g, y in L[-2::-1]:
        g = g.buffer(0.3, **MIT).buffer(-0.3, **MIT)
        g = (
            g.union(rim.intersection(g.buffer(1.35, **MIT)))
            .buffer(0.3, **MIT)
            .buffer(-1.5, **MIT)
            .buffer(1.2, **MIT)
            .intersection(p)
        )
        out += [(q.simplify(0.2).buffer(0), y) for q in polys(g, 18.0)]
    return out


def judge(p, h, S, osm, near, used):
    """Levels of an outline p of height h: [(polygon, height)], the outline itself first. S = pieces of survey roof over it, near = heights of the models it touches."""
    A = p.area
    cover = shapely.union_all([g for g, _ in S]).area / A if S else 0.0
    tall = [(q, t) for q, t, k, part in osm if t > 0.6 * h and q.area > 60 and k not in used and (k >= 0 or part > 0.3)]
    if (
        A < 260
        and h > 25
        and max(near, default=0.0) > 0.6 * h
        and not any(t > 0.6 * h and part > 0.5 for *_, t, _, part in osm)
    ):  # a scrap beside a tower that carries its height: the lowest level that the survey has over a third of it
        return [
            (
                p,
                next(
                    (
                        y
                        for _, y in sorted(S, key=lambda s: s[1])
                        if y < 25 and sum(g.area for g, t in S if abs(t - y) < 1.5) > 0.3 * A
                    ),
                    10.0,
                ),
            )
        ]
    if cover > 0.4:
        L = terraces(p, S) or [(p, h)]
        top = max(y for _, y in L)
        base = L[0][1]
        if top > 0.7 * h:
            return [(g, h if y == top and abs(y / h - 1) < 0.15 else y) for g, y in L]
        up = [(q, t) for q, t in tall if t > 1.3 * top + 3]
        share = sum(q.area for q, _ in up) / A
        return (
            L
            if not up
            else L + [(largest(q), t) for q, t in up]
            if share < 0.8
            else [(p, h)]
            if A < 950
            else [(p, base), (core(p), h)]
        )
    if sum(q.area for q, *_ in osm) > 0.4 * A:
        x = sorted((t, q.area) for q, t, *_ in osm)
        w = np.cumsum([a for _, a in x])
        base = x[int(np.searchsorted(w, w[-1] / 2))][0]
        return (
            [(p, h)]
            if 0.6 * h < base < 1.35 * h
            else [(p, base), *((largest(q), t) for q, t in tall if t > 1.3 * base + 3)]
        )
    return [(p, min(h, 12.0) if any(0.85 * h < m < 1.25 * h for m in near) or A < 150 and h > 35 else h)]


def reach(T, g):
    """Height of a model over the outline g."""
    return max(
        [
            b
            for a, b, ps in T['zones']
            for u in [shapely.union_all(ps)]
            if u.intersection(g).area > 0.35 * min(u.area, g.area)
        ]
        or [0.0]
    )


def correct(O, H, lots, V, E, CP, full, say=20):
    """-> new heights of the outlines O and what stands on them [(outline, polygon, height)]. lots = parcels one house wide: rows of houses keep what they have."""
    i, j = STRtree(lots).query(O, predicate='intersects')
    k = shapely.area(shapely.intersection(O[i], lots[j])) > 12
    row = np.bincount(i[k], minlength=len(O)) > 1
    A = shapely.area(O)
    big = np.flatnonzero((H > 14) & (A > 5) | (H > 8.5) & (A > 500) & ~row)
    X = shapely.buffer(O[big], -0.4)
    X = np.where(shapely.area(X) > 1, X, O[big])
    mt = STRtree(full)
    i, j = STRtree(V.g).query(X, predicate='intersects')
    g = shapely.intersection(X[i], V.g[j])
    k = shapely.area(g) > 0.5
    i, j, g = i[k], j[k], g[k]
    m = shapely.get_coordinates(shapely.centroid(g))
    y = (V.q[j] * np.c_[m, np.ones(len(m))]).sum(1) - V.lo[V.own[j], 1]
    S, near = [[] for _ in big], [[] for _ in big]
    for p, q, r in zip(i.tolist(), g, y.tolist()):
        r > 2.6 and S[p].append((q, r))
    for p, q in zip(*mt.query(O[big], predicate='dwithin', distance=6.0).tolist()):
        near[p].append(CP[q]['height'])
    osm = [E.over(p) for p in X]
    i, j = STRtree(O).query(shapely.points(list(TRUE)), predicate='within')
    true = dict(zip(j.tolist(), np.array(list(TRUE.values()))[i].tolist()))
    for n, q in enumerate(
        big
    ):  # the massing also shows what is only planned: 23 to 60 m over some ninety shops that still stand
        if q not in true:
            S[n] = [
                (g, t)
                for g, t in S[n]
                if t < 1.35 * H[q] + 3 or sum(x.area for x, y, *_ in osm[n] if y > 0.6 * t) > 0.25 * g.area
            ]
    used = {
        int(k)
        for k in np.flatnonzero(E.gt > 25)
        if any(reach(CP[q], E.G[k]) > 0.7 * E.gt[k] for q in mt.query(E.G[k], predicate='intersects'))
    }  # OSM towers already on the map: a neighbour cannot claim their height
    for n, q in enumerate(big):
        if sum(g.area for g, y in S[n] if y > 0.7 * H[q]) > 0.5 * X[n].area:
            used |= {k for *_, t, k, part in osm[n] if k >= 0 and H[q] > 0.7 * t and part > 0.15}
    H = H.copy()
    add, log = [], []
    steps = 0
    for n, q in enumerate(big):
        L = judge(O[q], H[q], S[n], osm[n], near[n], used)
        top = max(y for _, y in L)
        steps += len(L) > 1
        if q in true:
            L = [(g, true[q][int(y < 0.85 * top)]) for g, y in L]
            top = true[q][0]
        if top < 0.7 * H[q]:
            log.append(
                (
                    (H[q] - top) * A[q],
                    f'{H[q]:.0f} -> {" ".join(f"{y:.0f}" for _, y in L)} m, {A[q]:.0f} m2 at {O[q].centroid.x:.0f}, {O[q].centroid.y:.0f}',
                )
            )
        H[q] = L[0][1]
        add += [(int(q), g, y) for g, y in L[1:] if not g.is_empty]
    print(
        '   outlines looked at',
        len(big),
        'false heights',
        len(log),
        'with terraces',
        steps,
        *(f'\n      {s}' for _, s in sorted(log, key=lambda x: -x[0])[:say]),
    )
    return H, add


def missing(G, H, E, CP, full, least=40.0):
    """Towers of OSM that neither a model nor an outline G of height H shows -> [(polygon, height)], with their podium when nothing stands there."""
    tops = defaultdict(float)
    [tops.__setitem__(T['id'], max(tops[T['id']], T['height'])) for T in CP if T['id']]
    mt, st = STRtree(full), STRtree(G)
    out = []
    A = shapely.area(G)
    for k in [k for k in range(len(E.G)) if max([E.gt[k], *E.pt[E.kids.get(k, [])]]) >= least] + [
        -1 - q for q in E.kids[-1] if E.pt[q] >= least
    ]:
        g, kids = (E.G[k], [q for q in E.kids.get(k, []) if E.pt[q] > 5]) if k >= 0 else (E.P[-1 - k], [])
        top = max([E.gt[k] if k >= 0 else E.pt[-1 - k], *E.pt[kids]])
        if not lib.NEAR.contains(g.centroid) or g.area < 150:
            continue
        q = mt.query(g, predicate='intersects')
        q = [x for x in q if max(CP[x]['height'], tops[CP[x]['id']]) > 0.5 * top]
        if q and shapely.union_all(full[q]).intersection(g).area > 0.4 * g.area:
            continue
        near = st.query(g, predicate='intersects')
        there = shapely.union_all(G[near]).intersection(g).area / g.area if len(near) else 0.0
        P = (
            [(largest(E.P[q]), float(E.pt[q])) for q in kids]
            if len(kids) and max(E.pt[kids]) > 0.8 * top
            else [(largest(g), float(top))]
        )
        have = lambda p, t: (
            any(H[q] > 0.72 * t and G[q].intersection(p).area > 0.35 * min(A[q], p.area) for q in near)
            or any(reach(CP[x], p) > 0.72 * t for x in mt.query(p, predicate='intersects'))
        )
        up = [(p, t) for p, t in P if t > 0.5 * top and p.area > 100 and not have(p, t)]
        if not up:
            continue
        slab = (
            up[0][0]
            if len(P) == 1 and (up[0][0].area > 2600 or up[0][0].area > 1500 and top > 0.9 * up[0][0].area ** 0.5)
            else None
        )
        low = (
            []
            if there > 0.4
            else [(slab, 18.0)]
            if slab
            else [(p, t) for p, t in P if t <= 0.5 * top] or [(largest(g), 12.0)] * (len(P) > 1)
        )
        out += low + ([(core(slab), up[0][1])] if slab else up)
    print(
        '   towers from OSM',
        len(out),
        [f'{t:.0f} m at {g.centroid.x:.0f}, {g.centroid.y:.0f}' for g, t in out if t >= least],
    )
    return out


def built(T):
    """A City Planning model as far as it stands, with plain walls."""
    y = UNFINISHED.get(T['id'], 1e9)
    T = dict(T, zones=[(a, b, [q for p in ps for q in plain(p)]) for a, b, ps in T['zones']])
    return (
        T
        if T['height'] <= y
        else dict(
            T,
            zones=[(a, min(b, y), ps) for a, b, ps in T['zones'] if a < y - 1],
            caps=[x for x in T['caps'] if x[1] < y - 3],
            balconies=[(p, lo, min(hi, y), n) for p, lo, hi, n in T['balconies'] if lo < y - 9],
            height=y,
            site=True,
        )
    )
