"""The railway corridor: its ballast bed on the ground, the tracks, and the slabs that carry it over the streets of downtown (York, Bay, Yonge, Jarvis, ..) and over the Don.
corridor(P) divides the land before the tiles are meshed; build(P, out) adds everything that is not ground to the triangle soup of decks_build.py."""

import math
import numpy as np, shapely
import config as c
from config import *
from decks_kit import sides3
from ground_cover import NONE
from packing import grid_cut, triangulate

HALF = 2.5  # ballast on each side of a track
WALK_BELOW = 3.7  # curb to retaining wall in an underpass
HIGH = 40.0  # land this far from a sunken street keeps its natural height behind a wall
THICK, EDGE = 1.25, 0.55  # slab over a street, upstand at its rim
CELLS = (
    'York Street',
    'Bay Street',
    'Yonge Street',
    'Lower Simcoe Street',
)  # underpasses with a row of piers between the two directions


def corridor(P):
    """Adds to the plan: bed (ballast lying on the ground), over (rail slabs in the air), high (land above the walls of the underpasses)."""
    n, Z = P['n'], P['zone'] or REGION.buffer(120)
    L = P['rails']
    empty = shapely.Polygon()
    dip = np.load(f'{STAGE}/terrain.npz')['dip'] > 0
    R = (
        shapely.intersection(shapely.buffer(shapely.buffer(shapely.union_all(shapely.buffer(L, HALF)), 4.0), -4.0), Z)
        if len(L)
        else empty
    )
    low = []
    for s in P['streets']:
        m = dip[n.edge_ptr[s.id] : n.edge_ptr[s.id + 1]]
        k = np.flatnonzero(np.diff(np.r_[0, m, 0]))
        low += [
            shapely.LineString(s.xz[max(a - 1, 0) : b + 1])
            for a, b in zip(k[::2], k[1::2])
            if b + 1 - max(a - 1, 0) > 1
        ]
    walk = shapely.buffer(P['S'], WALK_BELOW, quad_segs=4)
    near = shapely.union_all(shapely.buffer(low, HIGH)) if low else empty
    trench = shapely.intersection(walk, shapely.union_all(shapely.buffer(low, 14.0))) if low else empty
    wet = shapely.union_all([g for g, _ in P['wet'] if g.intersects(R)]) if P['wet'] else empty
    void = shapely.union(trench, wet)
    P['bed'] = shapely.difference(R, void)
    P['over'] = [
        g
        for g in shapely.get_parts(shapely.intersection(R, shapely.buffer(void, 0.15)))
        if g.geom_type == 'Polygon' and g.area > 8
    ]
    P['high'] = shapely.difference(near, walk)
    P['sunken'] = low


def lift(P, V, h):
    """Height of the land above the underpass walls at points V: the terrain without the trenches, back to the terrain itself at the rim of the zone."""
    if not P['sunken']:
        return h
    d = np.full(len(V), 99.0)
    T = shapely.STRtree(P['sunken'])
    (i, _), q = T.query_nearest(shapely.points(V), all_matches=False, return_distance=True, max_distance=HIGH + 1)
    d[i] = q
    w = np.clip((HIGH - 1 - d) / 14.0, 0, 1)
    return h + (P['Hp'](V[:, 0], V[:, 1]) - h) * w * w * (3 - 2 * w)


def build(P, out):
    H, Hr = P['H'], P['Hr']
    curb = shapely.boundary(shapely.buffer(P['S'], 0.75, quad_segs=3))
    shapely.prepare(P['bed'])
    T = shapely.STRtree([s.line for s in P['streets']])
    for g in P['over']:
        for piece in grid_cut(g, 12.0):
            q, t = triangulate(piece)
            y = Hr(q[:, 0], q[:, 1])
            out.add(np.c_[q[:, 0], y, q[:, 1]], [0, 1, 0], q, t, MATS['ballast'], cls=NONE)
            out.add(
                np.c_[q[:, 0], y - THICK, q[:, 1]],
                [0, -1, 0],
                q,
                t[:, ::-1],
                MATS['concrete_rough'],
                cls=NONE,
                flags=16,
            )
        rim = shapely.line_merge(shapely.difference(shapely.boundary(g), shapely.buffer(P['bed'], 0.3)))
        for l in shapely.get_parts(rim):  # outer beam with an upstand that holds the ballast
            if l.geom_type != 'LineString' or l.length < 1:
                continue
            p = shapely.get_coordinates(shapely.segmentize(shapely.simplify(l, 0.05), 10.0))
            d = np.gradient(p, axis=0)
            d /= np.maximum(np.hypot(*d.T), 1e-9)[:, None]
            M = np.c_[-d[:, 1], np.zeros(len(p)), d[:, 0]]
            y = Hr(p[:, 0], p[:, 1])
            out.bar(np.c_[p[:, 0], y + EDGE, p[:, 1]], M, 0.5, EDGE + THICK + 0.25, 'concrete', False)
        i = T.query(g, predicate='intersects')
        for s in (P['streets'][k] for k in i):  # cross beams and a column at each curb
            a, b = (
                float(
                    f(
                        shapely.line_locate_point(
                            s.line, shapely.points(shapely.get_coordinates(shapely.intersection(s.line, g)))
                        )
                    )
                )
                for f in (np.min, np.max)
            )
            if b - a < 3:
                continue
            cell = (
                next((q[3] for q in s.e.sections[0]['strips'] if q[0] in 'DT' and q[1] > 0), 0.0)
                if s.e.name.startswith(CELLS) and not s.e.oneway
                else None
            )
            if cell is not None:
                v = np.linspace(max(a - 0.5, 0), min(b + 0.5, s.L), max(2, int((b - a) / 10)))
                p, m = s.frame(v)
                q = p + m * cell
                out.bar(np.c_[q[:, 0], s.level(v) + 0.22, q[:, 1]], sides3(s, v), 0.7, 0.4, 'concrete')
            for u in np.arange(a + 1.6, b - 1, 5.6):
                p, m = s.frame(np.array([u]))
                ray = shapely.intersection(shapely.LineString([p[0] - m[0] * 40, p[0] + m[0] * 40]), g)
                ray = [
                    r
                    for r in shapely.get_parts(ray)
                    if r.geom_type == 'LineString' and r.distance(shapely.Point(p[0])) < 0.2
                ]
                if not ray:
                    continue
                e = shapely.get_coordinates(ray[0])
                y = float(Hr(*p[0])) - THICK
                M = np.c_[m[:, 1], [0.0], -m[:, 0]].repeat(2, 0)
                out.bar(np.c_[e[[0, -1], 0], [y, y], e[[0, -1], 1]], M, 0.55, 0.5, 'concrete')
                feet = [(q, 0.27) for q in shapely.get_coordinates(shapely.intersection(ray[0], curb))] + (
                    [(p[0] + m[0] * cell, 0.24)] if cell is not None else []
                )
                for q, r in feet:
                    out.post(
                        np.array([q[0], 0, q[1]]),
                        m[0],
                        (r, 0.27 if r > 0.25 else 0.45),
                        float(H(q[0], q[1])) - 0.4,
                        y - 0.45,
                        'concrete',
                    )
    tracks(P, out)


def tracks(P, out):
    """Two steel rails per track; the sleepers are paint on the ballast (marks.py), or flat boards on a slab."""
    n = P['n']
    Z = P['zone'] or REGION.buffer(120)
    shapely.prepare(Z)
    over = shapely.union_all(P['over']) if P['over'] else shapely.Polygon()
    for i in range(len(n.rail_ptr) - 1):
        q = n.rail(i).astype(float)
        q = q[shapely.contains_xy(Z, q[:, 0], q[:, 2])]
        if len(q) < 2:
            continue
        keep, a = [0], 0  # straight and level stretches need few points
        while a < len(q) - 1:
            b = a + 1
            while b < len(q) - 1 and b - a < 6:
                k = np.linspace(0, 1, b + 2 - a)[:, None]
                if np.abs(q[a] + (q[b + 1] - q[a]) * k - q[a : b + 2]).max() > 0.018:
                    break
                b += 1
            keep.append(b)
            a = b
        p = q[keep]
        d = np.gradient(p[:, [0, 2]], axis=0) if len(p) > 2 else np.repeat(p[1:, [0, 2]] - p[:1, [0, 2]], 2, 0)
        d /= np.maximum(np.hypot(*d.T), 1e-9)[:, None]
        M = np.c_[-d[:, 1], np.zeros(len(p)), d[:, 0]]
        for g in (-1, 1):
            out.bar(p + M * g * (c.GAUGE / 2 - 0.03), M, 0.075, 0.15, 'rail_steel', False, bottom=False)
        ln = shapely.intersection(shapely.LineString(q[:, [0, 2]]), over)
        if ln.length > 1:
            for l in shapely.get_parts(ln):
                u = np.arange(0.3, l.length, 0.62)
                a, b = (
                    shapely.get_coordinates(shapely.line_interpolate_point(l, np.clip(u + o, 0, l.length)))
                    for o in (-0.12, 0.12)
                )
                t = b - a
                t /= np.maximum(np.hypot(*t.T), 1e-9)[:, None]
                m = np.c_[-t[:, 1], t[:, 0]] * 1.28
                r = np.stack([a - m, b - m, b + m, a + m], 1).reshape(-1, 2)
                f = np.arange(len(u))[:, None] * 4
                out.add(
                    np.c_[r[:, 0], P['Hr'](r[:, 0], r[:, 1]) + 0.02, r[:, 1]],
                    [0, 1, 0],
                    r,
                    np.concatenate([f + [0, 2, 1], f + [0, 3, 2]]),
                    MATS['concrete'],
                    cls=NONE,
                )
