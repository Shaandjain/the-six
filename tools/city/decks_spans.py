"""Bridges with a face of their own: the arches of the Bloor viaduct over the Don (with the subway deck and the masts of the Luminous Veil) and over Rosedale Valley Road, the riveted truss of the
Bathurst Street bridge over the railway, the truss of Queen Street over the Don. And distant(): every deck as boxes, for the view from 450 m on.
Dimensions: docs/research/landmarks.md 6.5, docs/research/streetscape.md 6.5 - 6.7. Each builder draws a full version (fine) and one for the distance."""

import numpy as np, shapely
import config as c
from config import *
from decks import BAR_H, PAR, PAR_H, SLAB, walkable
from decks_kit import UP, line3, rungs, sides3
from packing import grid_cut, triangulate

PIERS = 1947.0, 1999.0, 2078.0, 2170.0, 2249.0, 2300.0  # viaduct over the Don: abutment, four piers, abutment (world x)
ROUND = 2.75  # radius of the half-round ends of a pier, half its thickness
IRON, STONE = 'metal_dark', 'concrete'


def build(P, out, far):
    """-> {street id: [(from, to)]}: the spans that need no bents."""
    busy = {}
    shapely.prepare(P['S'])
    shapely.prepare(P['bed'])
    for s in P['above']:
        over = lambda gs: [
            float(shapely.line_locate_point(s.line, shapely.Point(q)))
            for g in gs
            for q in shapely.get_coordinates(shapely.intersection(s.line, g))
        ]
        mid = lambda u, half: float(np.clip((min(u) + max(u)) / 2, half + 1, s.L - half - 1))
        span = None
        if s.e.name.startswith('Bloor') and s.L > 100:
            don = s.L > 300
            o = np.argsort(s.xz[:, 0])
            r = [u for u in over([P['S']]) if 20 < u < s.L - 20] or [s.L / 2]
            at = sorted(np.interp(PIERS, s.xz[o, 0], s.S[o]).tolist()) if don else [mid(r, 29) - 29, mid(r, 29) + 29]
            span = at[0] - 10, at[-1] + 10
            draw = lambda to, fine: viaduct(to, P, s, at, don, fine)
        elif s.e.name.startswith('Bathurst') and (r := over(P['rails'])):
            m = mid(r, 31)
            span = m - 31, m + 31
            draw = lambda to, fine: truss(to, s, *span, 8, 8.4, fine)
        elif s.e.name.startswith('Queen Street E') and (r := over([g for g, _ in P['wet']])):
            m = mid(r, 23)
            span = m - 23, m + 23
            draw = lambda to, fine: truss(to, s, *span, 6, 7.6, fine)
        if span:
            draw(out, True)
            draw(far, False)
            busy[s.id] = [span]
    return busy


# ------------------------------------------------------------------------------------------------ viaduct
def viaduct(out, P, s, at, don, fine):
    """Steel arches between concrete piers at the arc lengths `at`. don: with the subway between road and arches and the veil on top."""
    for v in at:
        pier(out, P, s, v, fine)
    for a, b in zip(at, at[1:]):
        arch(out, P, s, a + ROUND, b - ROUND, 7.3 if don else 2.2, fine)
    if don:
        subway(out, s, at[0], at[-1], fine)
        veil(out, s, fine)


def floor(P, s, u):
    """Lowest level a structure may have over the stations u: 1 m above the land, 4.9 m above a road, 6.5 m above the railway."""
    o = np.full(len(u), -1e9)
    for x in (-11.0, 0.0, 11.0):
        q = line3(s, u, x, 0.0)
        o = np.maximum(
            o,
            P['H'](q[:, 0], q[:, 2])
            + np.where(
                shapely.contains_xy(P['S'], q[:, 0], q[:, 2]),
                4.9,
                np.where(shapely.contains_xy(P['bed'], q[:, 0], q[:, 2]), 6.5, 1.0),
            ),
        )
    return o


def arch(out, P, s, a, b, drop, fine):
    """One span: trussed ribs side by side, posts from them up to the road, struts and crosses between them. drop = from the gutter line to the crown."""
    L = b - a
    d = L / 19
    v = np.linspace(a, b, 60)
    k = (2 * (v - a) / L - 1) ** 2
    m = k > 0.03
    rise = float(np.clip(((line3(s, v, 0.0, -drop - d)[:, 1] - floor(P, s, v))[m] / k[m]).min(), 1.5, 0.24 * L))
    n = 2 * max(2, round(L / (12.2 if fine else 24.4)))
    u = np.linspace(a, b, n + 1)
    k = (2 * (u - a) / L - 1) ** 2
    M = sides3(s, u)
    T = np.cross(M, UP)
    low = -drop - d - rise * k
    W = s.hw + s.ext[1]
    X = [f * W for f in ((-0.74, -0.25, 0.25, 0.74) if fine else (-0.74, 0.74))]
    lo, hi, top = ([line3(s, u, x, y) for x in X] for y in (low, low + d * (1 - 0.5 * k), np.full(n + 1, -SLAB - 1.0)))
    left = np.arange(n)[:, None] < n / 2
    tall = low + d < -SLAB - 4.0
    for l, h, t in zip(lo, hi, top):
        out.beams(l[:-1], l[1:], M[:-1], 0.5, 0.55, IRON)
        out.beams(h[:-1], h[1:], M[:-1], 0.45, 0.45, IRON)
        out.beams(h, t, M, 0.35, 0.35, IRON)
        if fine:
            out.beams(l, h, M, 0.3, 0.3, IRON)
            out.beams(np.where(left, l[:-1], h[:-1]), np.where(left, h[1:], l[1:]), M[:-1], 0.25, 0.25, IRON)
    for i in range(len(X) - 1 if fine else 0):
        for q in (lo, hi):
            out.beams(q[i], q[i + 1], T, 0.25, 0.3, IRON)
        out.beams(hi[i][tall], top[i + 1][tall], T[tall], 0.0, 0.18, IRON)
        out.beams(top[i][tall], hi[i + 1][tall], T[tall], 0.0, 0.18, IRON)


def pier(out, P, s, v, fine):
    """Concrete pier under the full width of the deck; its half-round ends stand outside the parapets and rise to their top."""
    v = np.array([v])
    M = sides3(s, v)[0]
    T = np.cross(M, UP)
    O = line3(s, v, 0.0, 0.0)[0]
    W = s.hw + s.ext[1]
    e = np.array([W - 0.2, 0])
    y0 = min(float(P['H'](q[0], q[2])) for q in (O, O + M * W, O - M * W)) - 1.0
    t = np.linspace(-np.pi / 2, np.pi / 2, 9 if fine else 5)
    half = np.c_[np.cos(t), np.sin(t)]
    neck, deck = O[1] - 5.2, O[1] - SLAB - 1.05
    block = lambda q, a, b: out.prism(q, np.array([O[0], (a + b) / 2, O[2]]), M, T, UP * (b - a) / 2, STONE, False)
    for r, a, b in ((ROUND, y0, neck), (ROUND + 0.35, neck, neck + 0.9), (ROUND, neck + 0.9, deck)):
        block(np.r_[half * r + e, -half * r - e], a, b)
    for g in (1, -1):
        block(g * (half * (ROUND + 0.15) + [W + 0.03, 0]), deck, O[1] + 1.25)


def subway(out, s, a, b, fine):
    """The deck of the subway under the road, between lattice railings."""
    u = rungs(s, a, b, 24.0)
    M = sides3(s, u)
    y, h = -6.3, 5.0
    out.strip(line3(s, u, -h, y), line3(s, u, h, y), 'concrete_rough', UP)
    out.strip(line3(s, u, -h, y - 0.5), line3(s, u, h, y - 0.5), IRON, -UP)
    v = np.linspace(a, b, int((b - a) / 1.5) + 1)
    N = sides3(s, v)
    for g in (-1, 1):
        out.strip(line3(s, u, g * h, y - 0.5), line3(s, u, g * h, y + 0.3), IRON, M * g)
        out.beams(line3(s, u, g * h, y + 2.0)[:-1], line3(s, u, g * h, y + 2.0)[1:], M[:-1], 0.14, 0.14, IRON)
        if fine:
            lo, hi = line3(s, v, g * h, y + 0.3), line3(s, v, g * h, y + 1.95)
            out.beams(lo[:-1], hi[1:], N[:-1], 0.0, 0.08, IRON)
            out.beams(hi[:-1], lo[1:], N[:-1], 0.0, 0.08, IRON)


def veil(out, s, fine):
    """Raking masts every 6.1 m outside both parapets with one tube along their heads. The thin rods between them are narrower than a pixel and are left out."""
    u = np.arange(3.0, s.L - 2, 6.1)
    M = sides3(s, u)
    T = np.cross(M, UP)
    W = s.hw + s.ext[1]
    for g in (-1, 1):
        foot = line3(s, u, g * (W + 0.02), -0.5)
        head = foot + UP * 5.9 + M * g * 1.04
        out.beams(foot, head, T, 0.16, 0.22, 'metal_panel', False)
        out.beams(head[:-1], head[1:], M[:-1], 0.2, 0.2, 'metal_panel', False)
        if fine:
            q = foot + (head - foot) * 0.82
            out.beams(q - M * 1.1, q + M * 1.1, T, 0.1, 0.12, 'metal_panel', False)


# ------------------------------------------------------------------------------------------------ trusses
def truss(out, s, a, b, n, high, fine):
    """Riveted through truss of n panels on both sides of the road, between pavement and sidewalk: Warren with verticals, laced diagonals, lattice struts over the road."""
    u = np.linspace(a, b, n + 1)
    M = sides3(s, u)
    T = np.cross(M, UP)
    tops = []
    beams = lambda A, B, M, w, h: out.beams(A, B, M, w, h, IRON, False)
    for g in (-1, 1):
        lo = line3(s, u, g * (s.half(u) + 0.5), c.CURB_H)
        hi = lo + UP * high
        tops.append(hi)
        beams(lo[[0, -1]], hi[[1, -2]], M[[0, -1]], 0.5, 0.55)
        beams(hi[1:-2], hi[2:-1], M[1:-2], 0.5, 0.55)
        beams(lo[:-1] - UP * 0.2, lo[1:] - UP * 0.2, M[:-1], 0.5, 0.7)
        beams(lo[1:-1], hi[1:-1], M[1:-1], 0.36, 0.42)
        for i in range(1, n - 1):
            A, B = (hi[i], lo[i + 1]) if i % 2 else (lo[i], hi[i + 1])
            out.laced(A, B, M[i], 0.42, 0.46, IRON) if fine else beams(A, B, M[i], 0.4, 0.42)
        if fine:
            beams(lo + UP * 0.3 - T * 0.7, lo + UP * 0.3 + T * 0.7, M, 0.46, 0.8)  # gusset plates at the feet
    for i in range(1, n):
        A, B = tops[0][i] - UP * 0.55, tops[1][i] - UP * 0.55
        out.laced(A, B, T[i], 0.3, 1.3, IRON, 1.3, True) if fine else beams(A, B, T[i], 0.3, 1.2)
        if i < n - 1 and fine:
            beams(tops[0][i], tops[1][i + 1], UP, 0.2, 0.2)
            beams(tops[1][i], tops[0][i + 1], UP, 0.2, 0.2)


# ------------------------------------------------------------------------------------------------ the view from far
# away
def distant(P, out, built, depth):
    """Road, parapets, underside and bents of every deck, and the slabs of the railway. depth(street, u) = depth of the girders."""
    H, Hr, C = P['H'], P['Hr'], 'gardiner_concrete'
    for s in P['above']:
        town = walkable(s.e)
        high = c.CURB_H + (PAR_H if town else BAR_H)
        for a, b, solid in [(*q, True) for q in s.low] + [(*q, False) for q in s.open]:
            u = rungs(s, a, b, 40.0, 0.15)
            M = sides3(s, u)
            h = s.half(u)
            l, r = -h - s.ext[0], h + s.ext[1]
            low = -SLAB - depth(s, (a + b) / 2)
            out.strip(line3(s, u, l, 0.05), line3(s, u, r, 0.05), 'asphalt' if town else 'asphalt_highway', UP, False)
            for x, g in ((l, -1), (r, 1)):
                rim, lip = line3(s, u, x, high), line3(s, u, x - g * PAR, high)
                foot = line3(s, u, x, low)
                if solid:
                    foot[:, 1] = np.minimum(H(foot[:, 0], foot[:, 2]) - 0.5, rim[:, 1])
                out.strip(foot, rim, C, M * g, False)
                out.strip(rim, lip, C, UP, False)
                out.strip(lip, line3(s, u, x - g * PAR, 0.05), C, -M * g, False)
            if not solid:
                out.strip(line3(s, u, l, low), line3(s, u, r, low), C, -UP)
    for r in built:
        q = r['q']
        out.prism(r['cap'], r['O'], r['M'], UP, r['T'] * q.thick, C)
        for x, y0, y1 in r['col']:
            out.post(r['O'] + r['M'] * x, r['m'], (q.top, q.along), y0, y1, C)
    for g in P['over']:
        for piece in grid_cut(g, 32.0):
            q, t = triangulate(piece)
            out.add(np.c_[q[:, 0], Hr(q[:, 0], q[:, 1]), q[:, 1]], UP, q, t, MATS['ballast'], cls=255)
        for l in shapely.get_parts(shapely.boundary(g)):
            q = shapely.get_coordinates(shapely.simplify(l, 0.1))
            A = np.c_[q[:, 0], Hr(q[:, 0], q[:, 1]) - 0.4, q[:, 1]]
            d = np.diff(q, axis=0)
            d /= np.maximum(np.hypot(*d.T), 1e-9)[:, None]
            out.beams(A[:-1], A[1:], np.c_[-d[:, 1], np.zeros(len(d)), d[:, 0]], 0.0, 1.8, 'concrete', False)
