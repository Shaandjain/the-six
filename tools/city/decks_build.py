"""What carries the decks: girders or concrete soffits, bents, bearings, parapet railings, abutments. One triangle soup in world space, cut along the tile borders at the end. Sizes in metres.
The Gardiner shows three generations (docs/research/streetscape.md 6.2): west of York Street grey-green steel girders on cap beams with stepped ends, over Lake Shore Boulevard haunched concrete
portals under a flat soffit of concrete boxes, east of Jarvis Street newer steel. Bridges with a face of their own are made in decks_spans.py, the slabs of the railway in decks_rail.py."""

import collections, math
import numpy as np, shapely
from config import *
import decks_rail, decks_spans
from decks import BAR_H, PAR, SLAB, walkable
from decks_kit import UP, Steel, line3, rungs, sides3
from packing import pack_ground, split_tiles

# girder material (None: concrete boxes) and depth; gap between cap beam and girders; cap beam: depth at the columns,
# in mid span, at the tips, half thickness; column: half width at its foot, at its top, half size along the road; outer
# column to deck edge; widest distance of two columns
Look = collections.namedtuple('Look', 'steel depth gap full mid tip thick foot top along edge reach')
LOOKS = {
    'green': Look('copper', 1.15, 0.35, 1.9, 1.9, 1.15, 0.62, 0.6, 0.6, 0.6, 2.6, 8.5),
    'portal': Look(None, 0.9, 0.0, 2.3, 1.45, 1.6, 0.8, 0.78, 1.02, 0.8, 1.9, 15.0),
    'steel': Look('metal_dark', 1.3, 0.35, 1.7, 1.7, 1.1, 0.65, 0.6, 0.6, 0.6, 2.4, 11.0),
    'street': Look('metal_dark', 1.05, 0.15, 1.2, 1.2, 0.9, 0.5, 0.5, 0.5, 0.5, 1.8, 9.0),
}
GREEN_END, PORTAL_END = -290.0, 690.0  # world x where the generations meet: York Street, Jarvis Street
SPAN = 20.4  # distance of the bents


def look(s, u):
    """Which kind of structure stands at arc length u of a deck."""
    if walkable(s.e):
        return 'street'
    x = s.frame(np.array([u]))[0][0, 0]
    return 'green' if x < GREEN_END else 'portal' if x < PORTAL_END else 'steel'


def looks(s, a, b):
    """The stretch a .. b in pieces of one look each."""
    u = np.r_[np.arange(a, b, 4.0), b]
    k = [look(s, v) for v in u]
    cut = [a, *(float(u[i]) for i in range(1, len(u)) if k[i] != k[i - 1]), b]
    return [(p, q, LOOKS[look(s, (p + q) / 2)]) for p, q in zip(cut, cut[1:]) if q - p > 0.3]


def spots(s, u):
    """Lateral offsets of the girders at arc lengths u: [girder, station]."""
    h = s.half(u)
    lo, hi = PAR + 0.6 - h - s.ext[0], h + s.ext[1] - PAR - 0.6
    w = 2 * s.hw + sum(s.ext) - 2 * PAR - 1.2
    return lo + (hi - lo) * np.linspace(0, 1, max(2, round(w / 2.3) + 1))[:, None]


def girders(out, s, a, b, wide, q):
    """Underside of one open stretch: slab, girders and cross frames, or concrete boxes. wide = extra slab on the left up to the neighbour carriageway."""
    u = rungs(s, a, b)
    h = s.half(u)
    M = sides3(s, u)
    l, r = -h - s.ext[0] - wide, h + s.ext[1]
    low = -SLAB - q.depth
    if q.steel is None:
        return boxes(out, s, u, M, l, r, low, wide)
    out.strip(line3(s, u, l, -SLAB), line3(s, u, r, -SLAB), 'gardiner_concrete', -UP)
    for x in spots(s, u):
        top, bot = line3(s, u, x, -SLAB), line3(s, u, x, low)
        out.strip(top, bot, q.steel, M)
        out.strip(top, bot, q.steel, -M)
        for g in (UP, -UP):
            out.strip(line3(s, u, x - 0.19, low), line3(s, u, x + 0.19, low), q.steel, g)
    v = np.arange(a + 3.5, b - 1, 7.0)
    X = spots(s, v)
    if len(v):
        t = np.cross(sides3(s, v), UP)
        for x0, x1 in zip(X, X[1:]):
            out.beams(
                line3(s, v, x0, -SLAB - 0.55), line3(s, v, x1, -SLAB - 0.55), t, 0.0, 0.5, q.steel
            )  # a cross frame between neighbouring girders


def boxes(out, s, u, M, l, r, low, wide):
    """Soffit of the concrete section: box beams side by side with a dark joint every 1.35 m, and the outer faces of the outer ones."""
    C = 'gardiner_concrete'
    n = max(2, round(float(np.mean(r - l)) / 1.35))
    at = lambda k, o, dy: line3(s, u, l + (r - l) * k / n + o, dy)
    g = 0.025
    for k in range(n):
        out.strip(at(k, g * (k > 0), low), at(k + 1, -g * (k < n - 1), low), C, -UP)
    for k in range(1, n):
        out.strip(at(k, -g, low + 0.01), at(k, g, low + 0.01), 'rubber', -UP)
    out.strip(at(n, 0.0, -SLAB - 0.25), at(n, 0.0, low), C, M, False)
    if not wide:
        out.strip(at(0, 0.0, -SLAB - 0.25), at(0, 0.0, low), C, -M, False)


def abutment(out, s, u, d, G):
    """Concrete wall across the street where the solid ramp ends (d = +1: the bridge lies ahead)."""
    v = np.array([u])
    _, m = s.frame(v)
    h = s.half(v)[0]
    A, B = line3(s, v, -h - s.ext[0], -SLAB)[0], line3(s, v, h + s.ext[1], -SLAB)[0]
    y = min(float(G(q[0], q[2])) for q in (A, B, (A + B) / 2)) - 1.0
    out.strip(
        np.stack([A, B]), np.stack([[A[0], y, A[2]], [B[0], y, B[2]]]), 'concrete', np.array([m[0][1], 0, -m[0][0]]) * d
    )


def partner(s, above, T):
    """For a carriageway of the expressway: a function u -> (lateral offset of the far edge of the opposite carriageway, its height difference, its id), NaN where there is none."""
    near = [above[j] for j in T.query(s.line.buffer(26))]
    near = [q for q in near if q is not s and q.e.cls == C_MOTORWAY and q.e.name == s.e.name]

    def f(u):
        p, m = s.frame(u)
        x, dy, who = np.full(len(u), np.nan), np.zeros(len(u)), np.full(len(u), -1)
        for q in near:
            v = shapely.line_locate_point(q.line, shapely.points(p))
            a, n = q.frame(v)
            d = ((a - p) * m).sum(1)
            k = (np.abs(np.hypot(*(a - p).T) - np.abs(d)) < 1.0) & (d < 0) & (d > -24) & ((n * m).sum(1) < -0.9)
            x[k] = d[k] - q.half(v[k]) - q.ext[1]
            dy[k] = q.level(v[k]) - s.level(u[k])
            who[k] = q.id
        return x, dy, who

    return f


def bents(out, P, above, busy):
    """Piers of every open stretch, in step along each carriageway. They keep off the pavement, the railway tracks and the decks below. busy: {street id: [(from, to)]} spans that carry themselves.
    -> expansion joints by sheet, and the bents as they were built"""
    H = P['H']
    S = shapely.buffer(P['lanes'], 0.9)
    shapely.prepare(S)
    rail = shapely.union_all(shapely.buffer(P['rails'], 2.7)) if len(P['rails']) else shapely.Polygon()
    shapely.prepare(rail)
    T = shapely.STRtree([s.line for s in above])
    body = P['deck_body']
    TB = shapely.STRtree(body)
    done, built = [], []
    by_id = {s.id: s for s in above}
    joints = collections.defaultdict(list)
    order = sorted(above, key=lambda s: (s.e.cls, s.id))
    heads = [s for s in order if not any(q.e.b == s.e.a and q.e.cls == s.e.cls for q in above)]
    chain, seen = [], set()
    for s in heads + order:  # along each carriageway, so that the rhythm runs on across the network's joints
        while s is not None and s.id not in seen:
            seen.add(s.id)
            chain.append(s)
            nx = [q for q in above if q.e.a == s.e.b and q.e.cls == s.e.cls and q.id not in seen]
            s = nx[0] if nx else None
    main = {
        k: shapely.union_all([body[i] for i, s in enumerate(above) if s.sheet == k and s.e.cls == C_MOTORWAY])
        for k in {s.sheet for s in above}
    }
    [shapely.prepare(g) for g in main.values()]
    left = 0.0
    last = None
    for s in chain:
        left = left if last is not None and last.e.b == s.e.a else SPAN / 2
        last = s
        u = np.arange(left, s.L, SPAN)
        left = (u[-1] if len(u) else left - s.L) + (SPAN - s.L if len(u) else 0.0)
        ok = np.array(
            [
                any(a + 4 < v < b - 4 for a, b in s.open) and not any(a < v < b for a, b in busy.get(s.id, ()))
                for v in u
            ],
            bool,
        )
        u = u[ok]
        if s.e.cls == C_RAMP and len(u):
            u = u[
                ~shapely.contains(main[s.sheet], shapely.points(s.frame(u)[0]))
            ]  # beside the main road its bents carry the ramp too
        if not len(u):
            continue
        x2, dy, who = (
            partner(s, above, T)(u)
            if s.e.cls == C_MOTORWAY
            else (np.full(len(u), np.nan), np.zeros(len(u)), np.full(len(u), -1))
        )
        for i, v in enumerate(u):
            joints[s.sheet].append((s, v))
            p, m = s.frame(np.array([v]))
            p, m = p[0], m[0]
            h = float(s.half(v))
            a, b = -h - s.ext[0], h + s.ext[1]
            both = np.isfinite(x2[i]) and abs(dy[i]) < 1.2
            if both:
                a = x2[i]
            if done and both and np.hypot(*(np.array(done) - (p + m * (a + b) / 2)).T).min() < SPAN * 0.6:
                continue  # the opposite carriageway has built it
            r = bent(out, s, v, a, b, min(0.0, dy[i]) if both else 0.0, LOOKS[look(s, v)], S, rail, body, TB, above, H)
            if r:
                done.append(p + m * (a + b) / 2)
                built.append(r)
                [bearings(out, q, r) for q in (s, *([by_id[who[i]]] if both else []))]
    return joints, built


def bent(out, s, v, a, b, dy, q, S, rail, body, TB, above, H):
    """One bent between the deck edges a < b: finds ground for its columns as close as possible to an even row, then builds columns and cap beam. -> what distant() needs to repeat it"""
    w = b - a
    one = w < 8.6 or walkable(s.e) and w < 12
    want = (
        np.array([(a + b) / 2])
        if one
        else np.linspace(a + q.edge, b - q.edge, max(2, math.ceil((w - 2 * q.edge) / q.reach) + 1))
    )
    X = np.arange(a - 3.5, b + 3.6, 0.5)
    best = None
    for du in (0, 1.5, -1.5, 3, -3, 4.5, -4.5, 6, -6, 8, -8):
        if not 0.5 < v + du < s.L - 0.5:
            continue
        p, m = s.frame(np.array([v + du]))
        p, m = p[0], m[0]
        g = p + m * X[:, None]
        top = float(line3(s, np.array([v + du]), 0.0, dy)[0, 1])
        free = ~(shapely.contains_xy(S, g[:, 0], g[:, 1]) | shapely.contains_xy(rail, g[:, 0], g[:, 1])) & (
            top - H(g[:, 0], g[:, 1]) > 2.6
        )
        for i, j in zip(*TB.query(shapely.points(g), predicate='within')):
            free[i] &= (
                above[j].sheet == s.sheet
                or above[j].level(shapely.line_locate_point(above[j].line, shapely.points(g[i]))) > top - 3
            )
        F, col, cost = X[free], [], 0.3 * abs(du)
        for x in want:
            k = [y for y in F if abs(y - x) < (w * 0.32 if one else 3.6) and all(abs(y - z) > 2.6 for z in col)]
            if k:
                y = min(k, key=lambda y: abs(y - x))
                col.append(float(y))
                cost += abs(y - x)
            else:
                cost += 5.0
        if not col or not one and max(col) - min(col) < 0.38 * w:
            continue
        if best is None or cost < best[0]:
            best = cost, sorted(col), p, m, top
        if best[0] < 1.2:
            break
    if best is None:
        return None
    _, col, p, m, top = best
    M, T = np.array([m[0], 0, m[1]]), np.array([m[1], 0, -m[0]])
    y = top - SLAB - q.depth - (q.gap or -0.04)
    foot = [float(H(*(p + m * x))) for x in col]
    k = float(np.clip((y - max(foot) - 0.4) / (q.full + 1.6), 0.35, 1.0))
    full, mid, tip, half = q.full * k, q.mid * k, q.tip * k, q.top + 0.12
    lo, hi = min(a + 0.35, col[0] - half), max(b - 0.35, col[-1] + half)
    cap = [
        (lo, 0),
        (hi, 0),
        (hi, -tip),
        *([(hi - 0.6, -tip)] if hi - col[-1] - half > 1.4 else []),
    ]  # near the ground everything gets slimmer
    for i in reversed(range(len(col))):
        cap += [(col[i] + half, -full), (col[i] - half, -full)]
        if i and mid < full:
            c0, c1 = col[i - 1] + half, col[i] - half
            d = min(4.5, (c1 - c0) * 0.33)
            cap += [(c1 - d, -mid), (c0 + d, -mid)]
    cap += [*([(lo + 0.6, -tip)] if col[0] - half - lo > 1.4 else []), (lo, -tip)]
    cap = [z for i, z in enumerate(cap) if z != cap[i - 1]]
    r = dict(
        p=p,
        m=m,
        y=y,
        cap=cap,
        O=np.array([p[0], y, p[1]]),
        M=M,
        T=T,
        q=q,
        col=[(x, f - 0.6, y - full + 0.01) for x, f in zip(col, foot)],
    )
    out.prism(cap, r['O'], M, UP, T * q.thick, 'gardiner_concrete')
    for x, y0, y1 in r['col']:
        if q.foot == q.top:
            out.post(r['O'] + M * x, m, (q.foot, q.along), y0, y1, 'gardiner_concrete')
        else:
            out.prism(
                [(-q.foot, y0), (q.foot, y0), (q.top, y1), (-q.top, y1)],
                (r['O'] + M * x) * [1, 0, 1],
                M,
                UP,
                T * q.along,
                'gardiner_concrete',
            )
    return r


def bearings(out, s, r):
    """Pedestals between a cap beam and the girders of one street."""
    v = np.array([shapely.line_locate_point(s.line, shapely.Point(r['p']))])
    q = r['q']
    if not q.gap or np.abs((s.frame(v)[0][0] - r['p']) @ [r['m'][1], -r['m'][0]]) > 1.0:
        return
    for g in line3(s, v.repeat(len(spots(s, v))), spots(s, v)[:, 0], -SLAB - q.depth):
        if 0.03 < g[1] - r['y'] < 1.5:
            out.post(g, r['m'], (0.2, 0.28), r['y'] - 0.02, g[1] + 0.01, 'concrete')


def railings(out, Q):
    """Two dark steel rails on posts on top of the expressway parapets."""
    for k, g, _ in Q['layers']:
        if k != 'bar':
            continue
        g = shapely.intersection(shapely.union_all(g), shapely.buffer(shapely.boundary(Q['outline']), PAR + 0.05))
        mid = shapely.buffer(Q['outline'], -PAR / 2, join_style='mitre')
        ln = shapely.intersection(shapely.boundary(mid), shapely.buffer(g, 0.01))
        ln = shapely.line_merge(ln)
        for l in shapely.get_parts(ln):
            if l.geom_type != 'LineString' or l.length < 3:
                continue
            q = shapely.get_coordinates(shapely.segmentize(shapely.simplify(l, 0.03), 9.0))
            y = Q['H'](q[:, 0], q[:, 1]) + BAR_H
            d = np.gradient(q, axis=0)
            d /= np.maximum(np.hypot(*d.T), 1e-9)[:, None]
            M = np.c_[-d[:, 1], np.zeros(len(q)), d[:, 0]]
            for h in (0.42, 0.2):
                out.bar(np.c_[q[:, 0], y + h, q[:, 1]], M, 0.07, 0.07, 'metal_dark', False)
            u = np.arange(0.6, l.length - 0.3, 2.4)
            p = shapely.get_coordinates(shapely.line_interpolate_point(l, u))
            e = shapely.get_coordinates(shapely.line_interpolate_point(l, np.minimum(u + 0.3, l.length))) - p
            e /= np.maximum(np.hypot(*e.T), 1e-9)[:, None]
            A = np.c_[p[:, 0], Q['H'](p[:, 0], p[:, 1]) + BAR_H - 0.02, p[:, 1]]
            if len(u):
                out.beams(A, A + UP * 0.42, np.c_[e[:, 0], np.zeros(len(u)), e[:, 1]], 0.08, 0.1, 'metal_dark', False)


def build(P):
    """-> {(ix, iz): (packed vertices, triangles)}, near by and for the distance; fills in the expansion joints of the sheets, which the paint needs."""
    from ground_plan import solid

    out, far = Steel(), Steel()
    above = P['above']
    H = P['H']
    P['deck_body'] = solid([s.strip(0, s.L, 0.8) for s in above])
    T = shapely.STRtree([s.line for s in above])
    decks_rail.build(P, out)
    busy = decks_spans.build(P, out, far)
    for s in above:
        f = partner(s, above, T) if s.e.cls == C_MOTORWAY else None
        for a, b in s.open:
            gap = 0.0
            if f:
                x, dy, _ = f(np.array([(a + b) / 2]))
                gap = 1.3 if np.isfinite(x[0]) and abs(dy[0]) < 1.2 else 0.0
            for p, q, k in looks(s, a, b):
                girders(out, s, p, q, gap, k)
            if a > 1:
                abutment(out, s, a, 1, H)
            if b < s.L - 1:
                abutment(out, s, b, -1, H)
    J, built = bents(out, P, above, busy)
    decks_spans.distant(P, far, built, lambda s, u: LOOKS[look(s, u)].depth)
    for Q in P['decks']:
        Q['joints'] = J[Q['sheet']]
        railings(out, Q)
    pack = lambda o: {
        k: (lambda w: (w[0].reshape(-1, 8), w[1].reshape(-1, 3)))(pack_ground(*q))
        for k, q in split_tiles(*o.arrays()).items()
    }
    return pack(out), pack(far)
