"""Everything painted or set into the pavement: lane lines, stop bars, crosswalks, arrows, bike lanes, transit lanes, streetcar rails, covers, catch basins, patches.
layout(P) makes all of it once for the region (class Decals), ground.py lays it onto the triangles of each tile.
Sizes come from the City's drawings T-310, T-315 and T-216 and Ontario Traffic Manual books 11, 15 and 18, collected in docs/research/street-kit.md sections 5.2, 7 and 8."""

import collections, math
import numpy as np, shapely
import config as c
from config import *
import ground_plan
from marks_shapes import Decals, SYMBOLS, turn_symbol
from net import cum, resample, tangents

DRIVE, HW = 'DT', 0.05  # half a line
GREEN, RED, TACTILE = 0x62B05C, 0x8A3436, 0x8A5A48  # tints, written r g b
STREETCAR = [('Bathurst Street', 600.0, 1200.0)]  # track lanes for transit only, all red: street, from z, to z
CURB_BUS = [
    ('Bay Street', -2045.0, 700.0),
    ('Dufferin Street', -800.0, 390.0),
]  # curb lanes reserved for buses, taxis and bikes
SINGLE = ('Yonge Street', 'Church Street', 'Bay Street')  # four lanes, but only one yellow line in the middle


def tint(rgb, a):
    return (rgb >> 16 & 255) | (rgb & 0xFF00) | (rgb & 255) << 16 | int(np.clip(a, 0, 1) * 255) << 24


def listed(s, table):
    z = s.xz[:, 1].mean()
    return any(s.e.name.startswith(n) and a < z < b for n, a, b in table)


def layout(P):
    st = P['streets']
    deck = 'sheet' in P
    D = Decals()
    r = np.random.default_rng(11)
    age = [0.86 + 0.14 * ((sum(ord(ch) for ch in s.e.name) * 37 + i // 5 * 13) % 17) / 16 for i, s in enumerate(st)]
    by = collections.defaultdict(list)
    [by[x['street']].append(x) for x in P['cross']]
    pxo = [(q['x'], q['z']) for q in P['n'].signals if q['kind'] == 'crossover']
    pxo = np.array(pxo) if pxo else np.zeros((0, 2))
    gaps = gores(D, P)
    for i, s in enumerate(st):
        if s.stations is not None:
            street(D, P, s, P['paint'][i], age[i], gaps[i])
        for x in by[i]:
            crosswalk(D, P, s, x, age[i], pxo)
    if deck:
        joints(D, P)
    else:
        bikes_across(D, P, r)
        transit(D, P)
        plates(D, P, r)
        stages(D, P)
        sleepers(D, P)
    rails(D, P)
    iron(D, P, r, deck)
    return D.close()


# ------------------------------------------------------------------------------------------------ along the street
def runs(u0, u1, on, off, phase=0.0):
    a = np.arange(u0 - phase, u1, on + off)
    a, b = np.maximum(a, u0), np.minimum(a + on, u1)
    k = b - a > 0.3
    return a[k], b[k]


def minus(a, b, holes):
    """The interval a..b without the holes."""
    out = [(a, b)]
    for p, q in holes:
        out = [w for u, v in out for w in ((u, min(v, p)), (max(u, q), v)) if w[1] - w[0] > 0.4]
    return out


def along(D, s, x, u0, u1, hw, mat, t, dash=None):
    """A stripe at lateral offset x (metres right of the centreline on the full width) from u0 to u1, cut where the mesh has its cross-sections."""
    if u1 - u0 < 0.4:
        return
    a, b = runs(u0, u1, *dash) if dash else (np.array([u0]), np.array([u1]))
    U = s.stations
    A, B = [], []
    if not len(a):
        return
    for p, q in zip(a, b):
        v = np.r_[p, U[(U > p + 0.02) & (U < q - 0.02)], q]
        A.append(v[:-1])
        B.append(v[1:])
    A, B = np.concatenate(A), np.concatenate(B)
    off = x if callable(x) else (lambda u: np.full(len(u), x) * s.half(u) / s.hw)
    (pa, na), (pb, nb) = s.frame(A), s.frame(B)
    D.ribbon(pa + na * off(A)[:, None], pb + nb * off(B)[:, None], na, nb, hw, A, mat, t)


def right_line(P, s):
    """The right edge line of an expressway: arc lengths and lateral offsets of its bends. Where a lane is added or dropped the line swings over 70 m or less, always on the wider side."""
    q = s.e.sections
    X = [t['strips'][-1][3] for t in q]
    V = [X[0], *X, X[-1]]
    U, Y = [], []
    for i, (k, v) in (
        (0, (0, s.e.a)),
        (-1, (1, s.e.b)),
    ):  # the same across a joint of two edges, whose left edge lines meet
        g = [(o, j) for o, j in P['legs_all'][v] if o is not s]
        if len(g) == 1 and g[0][0].e.cls <= C_RAMP and g[0][0].e.oneway:
            t = g[0][0].e.sections[-1 if g[0][1] else 0]['strips']
            V[i] = q[i]['strips'][0][4] + t[-1][3] - t[0][4]
    for i, t in enumerate(q):
        a, b, x = t['s0'], t['s1'] if i < len(q) - 1 else s.L, X[i]
        T = min(70.0, 0.45 * (b - a))
        grow, shrink = V[i] < x - 0.5, V[i + 2] < x - 0.5
        U += [a, *([a + T] if grow else []), *([b - T] if shrink else []), b]
        Y += [V[i] if grow else x, *([x] if grow else []), *([x] if shrink else []), V[i + 2] if shrink else x]
    return np.array(U), np.array(Y)


def street(D, P, s, paint, age, gaps):
    """Lines between lanes, stop bars, arrows, symbols of one street body. gaps = [(side, from, to)] where the edge line of an expressway opens for a ramp."""
    lo, hi, ba, bb = paint
    white, yellow = tint(0xFFFFFF, age), tint(0xFFFFFF, min(1.0, age + 0.04))
    e = s.e
    fast = e.cls <= C_RAMP
    king = e.name.startswith('King Street') and -2085 < s.xz[0, 0] < 700
    lit = [int(k) == 3 for k in e.stop]
    red, bus = listed(s, STREETCAR), listed(s, CURB_BUS)
    leaves = lambda t: 'slight' in t or 'merge' in t

    def stripe(x, a, b, hw=HW, dash=None, mat='paint_white', holes=()):
        [along(D, s, x, u, v, hw, mat, white if mat == 'paint_white' else yellow, dash) for u, v in minus(a, b, holes)]

    if fast and e.oneway:
        U, Y = right_line(P, s)
        stripe(lambda u: np.interp(u, U, Y) * s.half(u) / s.hw, lo, hi, holes=[g[1:] for g in gaps if g[0] == 1])
    for q in e.sections:
        a, b, S = max(lo, q['s0']), min(hi, q['s1']), q['strips']
        last, first = q['s1'] >= s.L - 0.1, q['s0'] <= 0.1
        if b - a < 1.5 or not (q['marks'] or fast):
            continue
        ends = lambda d, k: (
            (a, b - k, b) if d > 0 else (a + k, b, a)
        )  # (from, to) of the running part and where the k metres before the stop line end

        def near(x, d, k, hw, dash=None):
            stripe(x, *((b - k, b) if d > 0 else (a, a + k)), hw, dash)

        lanes = [i for i, t in enumerate(S) if t[0] in DRIVE]
        double = len(lanes) > 3 and e.cls <= C_SECONDARY and not e.name.startswith(SINGLE)
        for i, (l, m) in enumerate(zip(S, S[1:])):
            x = m[3]
            pair = {l[0], m[0]}
            drive = l[0] in DRIVE and m[0] in DRIVE
            d = m[1] or l[1] or 1
            end = bb if d > 0 else ba
            close = last if d > 0 else first
            curb = bus and drive and (i == lanes[0] or i + 1 == lanes[-1])
            rev = q.get('rev', -9) in (i, i + 1)
            if (
                pair & {'D', 'T', 'B'} and l[1] * m[1] < 0 or rev
                # opposite directions: one yellow line, two on wide arterials, two broken ones beside the reversible lane
                # of Jarvis Street
            ):
                for o in (-0.1, 0.1) if rev or double and drive and 'T' not in pair else (0.0,):
                    stripe(
                        x + o, a, b, mat='paint_yellow', hw=0.1 if 'B' in pair else HW, dash=(3.0, 6.0) if rev else None
                    )
            elif drive and red and pair == {'D', 'T'}:
                stripe(x, a, b, 0.1)
            elif drive:
                k = min(
                    b - a,
                    0.0
                    if not close
                    else 30.0
                    if fast and leaves(l[2]) != leaves(m[2])
                    else 0.0
                    if end is None
                    else 30.0
                    if l[2] or m[2]
                    else 18.0
                    if e.cls <= C_SECONDARY
                    else 0.0,
                )
                u, v, _ = ends(d, k)
                if curb:
                    stripe(x, u, v, 0.1)
                    near(x, d, k, 0.1, (1.0, 1.0))
                elif fast and leaves(l[2]) != leaves(m[2]) and close:
                    w = max(u, v - 90) if d > 0 else min(v, u + 90)
                    stripe(x, *((u, w) if d > 0 else (w, v)), HW, (3.0, 9.0))
                    stripe(x, *((w, v) if d > 0 else (u, w)), 0.1, (3.0, 3.0))
                    near(x, d, k, 0.1)
                else:
                    stripe(x, u, v, HW, (3.0, 9.0) if fast else (3.0, 6.0))
                    near(x, d, k, HW)
            elif any(t[0] == 'S' and t[1] for t in (l, m)):
                stripe(
                    x,
                    a,
                    b,
                    0.1,
                    mat='paint_yellow' if e.oneway and l[0] == 'S' else 'paint_white',
                    holes=[(q[1] - 0.3, q[2] + 0.3) for q in P['platforms'] if P['streets'][q[0]] is s],
                )  # the lane beside a streetcar platform
            elif 'S' in pair:
                m[0] == 'S' and e.oneway or stripe(
                    x,
                    a,
                    b,
                    HW,
                    mat='paint_yellow' if m[0] in DRIVE and e.oneway else 'paint_white',
                    holes=[g[1:] for g in gaps if g[0] == (1 if m[0] == 'S' else -1)],
                )
            elif 'B' in pair or 'b' in pair:  # solid, broken where cars may turn across it
                d = (m if m[0] in 'Bb' else l)[1] or d
                k = min(b - a, 15.0) if lit[d > 0] and (last if d > 0 else first) and pair & {'D', 'T'} else 0.0
                u, v, _ = ends(d, k)
                w = 0.1 if 'b' in pair and pair & set(DRIVE) else HW
                stripe(x, u, v, w)
                near(x, d, k, w, (1.0, 1.0))
        for i, (kind, d, turn, x0, x1) in enumerate(S):
            mid, w = (x0 + x1) / 2, x1 - x0
            bar = bb if d > 0 else ba
            at_end = last if d > 0 else first
            go = lambda v: (b - v) if d > 0 else (a + v)
            start = lambda v: (a + v) if d > 0 else (b - v)
            L = b - a
            curb = bus and kind == 'D' and i in (lanes[0], lanes[-1])

            def put(name, u, col=0xFFFFFF, st=age):
                p, m = s.frame(np.array([u]))
                p, m = p[0], m[0]
                f = np.array([m[1], -m[0]]) * d
                D.symbol(
                    name,
                    p + m * mid * s.half(u) / s.hw - f * 0.5 * SYMBOLS[name][..., 1].max(),
                    f,
                    'paint_white',
                    tint(col, st),
                )

            def block(u, ln, wd, col, st):
                p, m = s.frame(np.array([u]))
                D.patch(
                    p[0] + m[0] * mid * s.half(u) / s.hw,
                    np.array([m[0][1], -m[0][0]]),
                    ln / 2,
                    wd / 2,
                    'paint_white',
                    tint(col, st),
                )

            if kind == 'T' and red:
                along(D, s, mid, a, b, w / 2 - 0.06, 'paint_white', tint(RED, 0.9))
                [put('reserved', start(v), st=0.95) for v in np.arange(8.0, L - 6, 50.0)]
            elif curb:
                if L > 20:
                    [put('reserved', start(v)) for v in np.arange(9.0, L - 24, 60.0)]
            if kind in DRIVE and d and bar is not None and at_end and L > 9:
                sym = turn_symbol(turn) if turn else 'right' if king and kind == 'D' and lit[d > 0] else None
                if sym:  # arrow, ONLY, arrow: read in the right order by somebody who drives over them
                    h = SYMBOLS[sym][..., 1].max()
                    [put(sym, go(v + h / 2)) for v in (3.0, 28.0) if L > v + h + 2]
                    if sym in ('left', 'right') and L > 22 and w > 2.7:
                        put('only', go(12.5))
            elif kind == 'B' and L > 14:
                [
                    put('bike_arrow' if any(t[0] == 'b' for t in S) else 'bike', start(v))
                    for v in np.arange(6.0, L - 6, 60.0)
                ]
                if not any(t[0] == 'b' for t in S):
                    [put('diamond', start(v + 3.4)) for v in np.arange(6.0, L - 9, 60.0)]
            if kind == 'B' and at_end and bar is not None and lit[d > 0] and L > 26:
                [block(go(v), 1.0, w - 0.2, GREEN, 0.93) for v in np.arange(1.0, 14.5, 2.0)]
            elif kind == 'b' and w > 0.45:  # painted buffer: a bar every 6 m
                u = np.arange(a + 2.5, b - 2, 6.0)
                p, m = s.frame(u)
                f = np.c_[m[:, 1], -m[:, 0]] * (d or 1)
                k = (s.half(u) / s.hw)[:, None]
                A, B = p + m * (x0 * k + 0.05) - f * w * 0.35, p + m * (x1 * k - 0.05) + f * w * 0.35
                t = (B - A) / np.maximum(np.hypot(*(B - A).T), 1e-6)[:, None]
                g = np.c_[-t[:, 1], t[:, 0]]
                D.ribbon(A, B, g, g, 0.07, 0.0 * u, 'paint_white', white)
    for d, bar in ((1, bb), (-1, ba)):  # stop bars: 50 cm deep, from the middle to the gutter
        if bar is None:
            continue
        q = next((q for q in e.sections if q['s0'] - 0.1 <= bar <= q['s1'] + 0.1), e.sections[-1])
        x = [(t[3], t[4]) for t in q['strips'] if t[1] == d and t[0] in 'DTB'] or (
            [(-s.hw, s.hw)] if e.oneway and d > 0 else [(0.0, s.hw)] if d > 0 else [(-s.hw, 0.0)]
        )
        x0, x1 = max(min(v[0] for v in x), -s.hw + 0.46), min(max(v[1] for v in x), s.hw - 0.46)
        if d > 0:
            x0 += 0.12 if x0 > -s.hw + 1 else 0
        else:
            x1 -= 0.12 if x1 < s.hw - 1 else 0
        if x1 - x0 < 1:
            continue
        p, m = s.frame(np.array([bar - d * 0.25]))
        k = s.half(bar) / s.hw
        D.patch(p[0] + m[0] * (x0 + x1) / 2 * k, m[0], (x1 - x0) / 2 * k, 0.25, 'paint_white', white)
        if not q['marks'] and not e.oneway and e.cls == C_LOCAL and s.hw > 3.4:
            v = min(12.0, (hi - lo) * 0.4)
            stripe(
                0.0, *((bar - v, bar) if d > 0 else (bar, bar + v)), mat='paint_yellow'
            )  # side streets have a centre line only here


def gores(D, P):
    """Where a ramp leaves or joins an expressway its own edge lines run on until they meet the edge line of the main road, which is broken in between, and the wedge is hatched. -> {street: [(side, from, to)]}"""
    out = collections.defaultdict(list)
    st = P['streets']
    index = {id(s): i for i, s in enumerate(st)}
    white, yellow = tint(0xFFFFFF, 0.95), tint(0xFFFFFF, 0.98)

    def edge(s, k, sg):
        t = s.e.sections[-1 if k else 0]['strips'][-1 if sg > 0 else 0]
        return abs(t[3] if sg > 0 else t[4]) if t[0] == 'S' else s.hw - 0.3

    for v, l in P['legs'].items():
        if len(l) != 3 or max(s.e.cls for s, _ in l) > C_RAMP or any(s.stations is None for s, _ in l):
            continue
        dirs = [
            np.diff(s.frame(np.array([s.L, max(s.L - 12, 0)] if k else [0, min(12, s.L)]))[0], axis=0)[0] for s, k in l
        ]
        dirs = [d / max(np.hypot(*d), 1e-6) for d in dirs]
        x, y = max(((i, j) for i in range(3) for j in range(3) if i != j), key=lambda q: dirs[q[0]] @ dirs[q[1]])
        if dirs[x] @ dirs[y] < 0.8:
            continue
        if (l[x][0].e.cls, -l[x][0].hw) > (l[y][0].e.cls, -l[y][0].hw):
            x, y = y, x  # x: the main road, y: the ramp beside it
        (m, j), (s, k) = l[x], l[y]
        T = s.tb if k else s.ta
        U = np.arange(0.0, min(s.L, m.L, 160.0), 1.0)
        if len(U) < 5:
            continue
        p, n = s.frame(s.L - U if k else U)
        w = shapely.line_locate_point(m.line, shapely.points(p))
        q, nm = m.frame(w)
        lat = ((p - q) * nm).sum(1)
        side = 1 if lat[min(len(U) - 1, 30) :].mean() > 0 else -1
        o = np.sign((n * nm).sum(1) * side)[len(U) // 2]
        h = (s.half(s.L - U if k else U) / s.hw)[:, None]
        e = edge(m, j, side) * m.half(w) / m.hw
        A, B = p + n * o * edge(s, k, o) * h, p - n * o * edge(s, k, -o) * h
        z, i = l[3 - x - y]
        (c0,), (n0,) = z.frame(np.array([z.L if i else 0.0]))
        g = 1 if (A[-1] - c0) @ n0 > 0 else -1
        E = edge(z, i, g)
        t = min(ground_plan.TAPER, U[-1])
        if E > edge(m, j, side) + 0.5:
            r = U < t
            b = c0 + n0 * g * E
            A[r] = (
                b + (A[int(t)] - b) * (U[r] / t)[:, None]
            )  # the ramp brings its own lane: its outer line runs on to the edge of the wider road
        da, db = (((g - q) * nm).sum(1) * side - e for g in (A, B))
        ia, ib = (np.flatnonzero(g > 0.05) for g in (da, db))
        it = int(np.searchsorted(U, T))
        if not len(ia):
            continue
        i0 = ia[0]
        i1 = ib[0] if len(ib) else len(U) - 1
        colour = lambda sg: ('paint_white', white) if sg > 0 else ('paint_yellow', yellow)
        mw = sorted((w[i0], w[min(i1, len(w) - 1)]))
        mw[0 if not j else 1] = (0.0 if not j else m.L) if i0 < 3 else mw[0 if not j else 1]
        out[index[id(m)]].append((side, *mw))
        along(
            D,
            m,
            side * edge(m, j, side),
            max(mw[0], m.ta),
            min(mw[1], m.L - m.tb),
            0.1,
            'paint_white',
            white,
            (3.0, 3.0),
        )
        for g, i, sg in ((A, i0, o), (B, i1, -o)):
            if it - i > 1:
                D.path(g[i : it + 1], HW, *colour(sg))
        for i in range(
            i1 + 3, min(it + 4, len(U) - 4), 4
        ):  # bars across the wedge, slanting away from the traffic on both sides
            r = min(int(db[i]), len(U) - 1 - i)
            if db[i] > 0.5:
                a, b = (q + nm * (e * side)[:, None])[i], B[min(i + r, len(U) - 1)]
                t = b - a
                t /= np.hypot(*t)
                g = np.array([[-t[1], t[0]]])
                D.ribbon(a[None], b[None], g, g, 0.1, np.zeros(1), 'paint_white', white)
    return out


def to_gutter(curb, M, h, gap=0.34):
    """Lines from the points M by h to both sides, cut off at the gutter -> their ends A, B."""
    k = np.ones((2, len(M)))
    L = np.hypot(*h)
    for f, sg in zip(k, (-1, 1)):
        i, j = curb.tree.query(
            shapely.linestrings(np.stack([M, M + sg * h * (1 + gap / L)], 1)), predicate='intersects'
        )
        a, e = curb.a[j] - M[i], curb.b[j] - curb.a[j]
        det = sg * (h[0] * e[:, 1] - h[1] * e[:, 0])
        t = (a[:, 0] * e[:, 1] - a[:, 1] * e[:, 0]) / np.where(np.abs(det) > 1e-9, det, 1e-9)
        np.minimum.at(f, i, np.maximum(t - gap / L, 0))
    return M - h * k[0][:, None], M + h * k[1][:, None]


def crosswalk(D, P, s, x, age, pxo):
    """Bars along the traffic, 60 cm wide with 60 cm gaps, between two 10 cm lines. Pedestrian crossovers get double lines and an X in every lane that comes towards them."""
    if x['kind'] == 'none' or x['twin']:
        return
    d, w, p0, p1 = x['d'], x['w'], x['p0'], x['p1']
    W = np.hypot(*(p1 - p0))
    c0 = (p0 + p1) / 2
    t = np.array([-d[1], d[0]])
    _, m = s.frame(np.array([x['u']]))
    f = np.array([m[0][1], -m[0][0]])
    f = f * np.sign(f @ t)
    a = tint(0xFFFFFF, age)
    over = len(pxo) and np.hypot(*(pxo - c0).T).min() < 14
    kind = 'ladder' if over else x['kind']
    inset = 0.5
    if kind in ('ladder', 'zebra'):
        n = max(1, int((W - 2 * inset + 0.6) / 1.2))
        q = (np.arange(n) - (n - 1) / 2) * 1.2
        C = c0 + d * q[:, None]
        A, B = to_gutter(P['curb'], C, f * (w / 2) / (f @ t))
        C, A, B = (v[np.hypot(*(B - A).T) > 0.5] for v in (C, A, B))
        n = len(C)
        D.add(
            np.stack([A - d * 0.3, B - d * 0.3, B + d * 0.3, A + d * 0.3], 1),
            np.c_[-(C @ f), np.tile(f, (n, 1)), -(C @ d), np.tile(d, (n, 1))],
            'paint_white',
            a,
        )
    if kind != 'zebra':
        for g, hw in ((w / 2, 0.075), (w / 2 + 0.3, 0.075)) if over else ((w / 2, HW),):
            A, B = to_gutter(P['curb'], np.array([c0 - t * g, c0 + t * g]), d * (W / 2 + 1.5))
            T = np.tile(t, (2, 1))
            D.ribbon(A, B, T, T, hw, np.zeros(2), 'paint_white', a)
    if over:
        for q in s.e.sections:
            if not q['s0'] <= x['u'] <= q['s1']:
                continue
            for kind, dr, _, x0, x1 in q['strips']:
                u = x['u'] - (dr or 1) * 36.0
                if kind in DRIVE and s.ta + 1 < u < s.L - s.tb - 1:
                    p, m = s.frame(np.array([u]))
                    fr = np.array([m[0][1], -m[0][0]]) * (dr or 1)
                    D.symbol('x', p[0] + m[0] * (x0 + x1) / 2 * s.half(u) / s.hw, fr, 'paint_white', a)


def bikes_across(D, P, r):
    """Bike lanes go on across an intersection as green bars between two rows of 40 cm squares. Along a closed curb nobody turns across them: only their line goes on."""
    n, st, paint = P['n'], P['streets'], P['paint']
    at_ = collections.defaultdict(list)
    road = P['Sx']
    shapely.prepare(road)
    for i, s in enumerate(st):
        if s.stations is None:
            continue
        for k in (0, 1):
            v = s.e.b if k else s.e.a
            cl = n.node_cluster[v] if n.node_cluster[v] >= 0 else -v - 1
            q = s.e.sections[-1 if k else 0]
            u = s.stations[-1 if k else 0]
            p, m = s.frame(np.array([u]))
            out = np.array([m[0][1], -m[0][0]]) * (-1 if k else 1)
            for kind, d, _, x0, x1 in q['strips']:
                if kind == 'B' and d:
                    at_[cl].append(
                        (s, k, (d > 0) == bool(k), p[0] + m[0] * (x0 + x1) / 2 * s.half(u) / s.hw, out, x1 - x0)
                    )
    for cl, l in at_.items():
        for a in l:
            if not a[2] or int(a[0].e.stop[a[1]]) in (1, 2):
                continue  # a: arrives here and need not stop for a sign
            g = [b for b in l if not b[2] and b[0] is not a[0] and b[4] @ a[4] < -0.9 and np.hypot(*(b[3] - a[3])) > 6]
            if not g:
                continue
            b = min(g, key=lambda b: abs((b[3] - a[3]) @ np.array([-a[4][1], a[4][0]])))
            d = b[3] - a[3]
            L = np.hypot(*d)
            f = d / L
            m = np.array([-f[1], f[0]])
            w = min(a[5], b[5])
            if abs(f @ a[4]) < 0.93 or L > 48:
                continue
            open_ = lambda q: [shapely.contains_xy(road, *(q + m * g * (w / 2 + 1.0)).T) for g in (-1, 1)]
            q = a[3] + f * (runs(0.5, L - 0.5, 1.0, 1.0)[0][:, None] + 0.5)
            [D.patch(p, f, 0.5, w / 2 - 0.25, 'paint_white', tint(GREEN, 0.92)) for p in q[np.all(open_(q), axis=0)]]
            v, _ = runs(0.4, L - 0.4, 0.4, 0.4)
            q = a[3] + f * v[:, None]
            o = open_(q)
            both = o[0] & o[1]
            for g, side in zip((-1, 1), o):
                for k, x, ln, hw in ((both, 0.1, 0.4, 0.2), (side & ~both, 0.0, 0.8, HW)):
                    p = q[k] + m * g * (w / 2 + x)
                    M = np.tile(m, (len(p), 1))
                    D.ribbon(p, p + f * ln, M, M, hw, v[k], 'paint_white', tint(0xFFFFFF, 0.95))


def transit(D, P):
    """Streetcars on their own right-of-way (Spadina, Queens Quay, St Clair): blocks of red with a diamond before every signalled intersection."""
    n = P['n']
    lines = [shapely.LineString(q) for q in P['tracks']]
    if not lines:
        return
    lit = np.array([[r['x'], r['z']] for r in n.signals if r['cluster'] >= 0])
    T = shapely.STRtree(lines)
    road = shapely.buffer(P['Sx'], 0.4)
    shapely.prepare(road)
    done = np.zeros((0, 2))
    for l in lines:
        for g in shapely.get_parts(shapely.difference(l, road)):
            if g.geom_type != 'LineString' or g.length < 25:
                continue
            for k in (0, 1):
                p = shapely.get_coordinates(shapely.line_interpolate_point(g, g.length if k else 0.0))[0]
                if np.hypot(*(lit - p).T).min() > 48:
                    continue
                for v in (1.2, 6.8, 12.4) if p[1] < 1100 else (1.2,):
                    u = np.array([v, v + 2.3, v + 4.6])
                    q = shapely.get_coordinates(shapely.line_interpolate_point(g, g.length - u if k else u))
                    if (
                        (np.hypot(*(done - q[1]).T) < 2.6).any()
                        or (np.hypot(*(done - q[0]).T) < 2.2).any()
                        or (np.hypot(*(done - q[2]).T) < 2.2).any()
                    ):
                        continue  # the tracks of a switch run side by side
                    done = np.r_[done, q[1:2]]
                    t = q[2] - q[0]
                    t /= np.hypot(*t)
                    m = np.array([-t[1], t[0]])
                    a, b = (
                        1.56
                        if T.query(shapely.Point(q[1] + m * sg * 3.12), predicate='dwithin', distance=0.6).size
                        else 1.3
                        for sg in (-1, 1)
                    )
                    D.patch(q[1] + m * (b - a) / 2, t, 2.3, (a + b) / 2, 'paint_white', tint(RED, 0.92))
                    D.symbol('reserved', q[1] - t * 2.0, t, 'paint_white', tint(0xFFFFFF, 0.93))


# ------------------------------------------------------------------------------------------------ steel
def rails(D, P):
    """Both rails of every track, 11 cm girder rail with the groove on the gauge side, and the tar joint along the concrete slab."""
    off = c.GAUGE / 2 + 0.013
    for q in P['tracks']:
        q = shapely.get_coordinates(shapely.segmentize(shapely.simplify(shapely.LineString(q), 0.004), 8.0))
        d = np.diff(q, axis=0)
        L = np.hypot(*d.T)
        q = q[np.r_[True, L > 0.02]]
        if len(q) < 2:
            continue
        d = np.diff(q, axis=0)
        L = np.hypot(*d.T)
        t = d / L[:, None]
        m = np.c_[-t[:, 1], t[:, 0]]
        m = np.r_[m[:1], m[1:] + m[:-1], m[-1:]]
        m /= np.hypot(*m.T)[:, None]
        k = np.r_[1.0, (m[1:-1] * np.c_[-t[1:, 1], t[1:, 0]]).sum(1), 1.0]
        m /= np.maximum(k, 0.7)[:, None]
        u = np.r_[0, np.cumsum(L)[:-1]]
        for g in (-1, 1):
            p = q + m * g * off
            D.ribbon(p[:-1], p[1:], m[:-1] * -g, m[1:] * -g, 0.055, u, 'rail_steel', 0xFFFFFFFF, vs=1 / 0.055)
    edge = (
        shapely.intersection(shapely.boundary(P['slab']), shapely.buffer(P['Sx'], -0.2))
        if not P['slab'].is_empty
        else None
    )
    for l in shapely.get_parts(edge) if edge is not None else ():
        if l.geom_type == 'LineString' and l.length > 1:
            D.path(
                shapely.get_coordinates(shapely.segmentize(shapely.simplify(l, 0.01), 8.0)),
                0.028,
                'asphalt_patch',
                tint(0xFFFFFF, 0.85),
            )


def sleepers(D, P):
    """Concrete ties of the main tracks, dark timber ones in yards and sidings, on the ballast."""
    n = P['n']
    bed = P['bed']
    shapely.prepare(bed)
    for i in range(len(n.rail_ptr) - 1):
        q = n.rail(i)[:, [0, 2]].astype(float)
        L = np.r_[0, np.cumsum(np.hypot(*np.diff(q, axis=0).T))]
        main = n.rail_service[i] <= 1
        u = np.arange(0.3, L[-1], 0.62 if main else 0.56)
        p = np.c_[np.interp(u, L, q[:, 0]), np.interp(u, L, q[:, 1])]
        k = np.clip(np.searchsorted(L, u) - 1, 0, len(q) - 2)
        t = (q[k + 1] - q[k]) / np.maximum(L[k + 1] - L[k], 1e-9)[:, None]
        ok = shapely.contains_xy(bed, p[:, 0], p[:, 1])
        if ok.any():
            p, t = p[ok], t[ok]
            m = np.c_[-t[:, 1], t[:, 0]]
            D.ribbon(
                p - m * 1.28,
                p + m * 1.28,
                t,
                t,
                0.125,
                0.0 * u[ok],
                'concrete' if main else 'wood',
                tint(0xE8E4DC if main else 0x6A5C50, 0.92),
            )


def joints(D, P):
    """Expansion joints of a bridge: a steel edge on both sides of a dark gap, across the whole roadway."""
    for s, u in P['joints']:
        p, m = s.frame(np.array([u]))
        h = s.half(u) - 0.02
        t = np.array([m[0][1], -m[0][0]])
        A, B = p - m * h, p + m * h
        for o, w, mat, col in (
            (0.0, 0.035, 'rubber', 0xFF303030),
            (-0.075, 0.035, 'metal_dark', 0xFFC0C0C0),
            (0.075, 0.035, 'metal_dark', 0xFFC0C0C0),
        ):
            D.ribbon(A + t * o, B + t * o, t[None], t[None], w, np.zeros(1), mat, col)


def iron(D, P, r, deck=False):
    """Manholes on the sewer lines, valve boxes, catch basins in the gutter, and the asphalt cut around some of them. A bridge has only its drains."""
    n, st = P['n'], P['streets']
    grate, spots = [], []
    stage = shapely.union_all([] if deck else P['raised']).buffer(0.5)
    shapely.prepare(stage)
    clear = lambda q: not shapely.contains_xy(stage, *q)
    for i, s in enumerate(st):
        if s.e.cls <= C_RAMP and not deck or s.stations is None:
            continue
        a, b = s.ta, s.L - s.tb
        tram = any(t[0] == 'T' for q in s.e.sections for t in q['strips'])
        w = s.hw
        for u in (
            np.arange(a + r.uniform(4, 22), b - 3, r.uniform(16, 30) if s.e.cls <= C_TERTIARY else r.uniform(35, 60))
            if not deck
            else ()
        ):
            x = r.choice([-1, 1]) * (min(w - 1.3, 4.6) if tram else r.uniform(0.2, min(1.6, w * 0.4)))
            spots.append((s, u, x, 0.33))
            if r.random() < 0.35:
                spots.append(
                    (
                        s,
                        min(u + r.uniform(1.2, 3), b),
                        x + r.choice([-1, 1]) * r.uniform(0.9, 1.4),
                        0.33 if r.random() < 0.4 else 0.09,
                    )
                )
        for u in np.arange(a + r.uniform(2, 30), b - 1, r.uniform(24, 60)) if not deck else ():
            spots.append((s, u, r.uniform(-0.8, 0.8) * (w - 0.9), 0.085))
        for sg in (-1, 1):  # drains: before the crosswalks, then every 70 m
            u = [a + 1.2, b - 1.2] if b - a > 14 else []
            u += list(np.arange(a + 50, b - 30, 70.0))
            [grate.append((s, v, sg)) for v in u if r.random() < 0.85]
    for s, u, x, R in spots:
        p, m = s.frame(np.array([u]))
        p, m = p[0] + m[0] * x, m[0]
        f = np.array([m[1], -m[0]])
        g = r.random()
        if not clear(p):
            continue
        if R > 0.2 and g < 0.42:
            k = r.uniform(0.55, 1.0)
            D.patch(
                p + f * r.uniform(-0.1, 0.1),
                f,
                k * r.uniform(1, 1.6),
                k,
                'asphalt_patch' if g < 0.3 else 'asphalt_new',
                tint(0xF4F4F4, 0.94),
            )
        D.square(p, f, R, 'steel', 0xFFFFFFFF)
    for s, u, sg in grate:
        p, m = s.frame(np.array([u]))
        m = m[0]
        p = p[0] + m * sg * (s.half(u) - 0.31)
        if clear(p):
            D.square(p, np.array([m[1], -m[0]]), 0.29, 'rust', 0xFFFFFFFF)
    for v in np.unique(
        [
            x
            for s in st
            for x in (s.e.a, s.e.b)
            if s.e.cls <= C_TERTIARY and n.node_kind[x] == 0 and n.node_deg[x] > 2 and not deck
        ]
    ):  # the knot of services under every larger intersection
        c0 = n.node_pos[v][[0, 2]].astype(float)
        for _ in range(int(r.integers(2, 8))):
            a = r.uniform(0, 2 * math.pi)
            D.square(
                c0 + np.array([math.cos(a), math.sin(a)]) * r.uniform(1.8, 6.5),
                np.array([1.0, 0.0]),
                0.33 if r.random() < 0.7 else 0.1,
                'steel',
                0xFFFFFFFF,
            )


def plates(D, P, r):
    """Tactile cast-iron plates on the curb ramps of signalled crosswalks."""
    curb = P['curb']
    for x in P['cross']:
        if not x['sig'] or x['twin'] or r.random() < 0.25:
            continue
        for p in (x['p0'], x['p1']):
            i, u, d = curb.near(p[None])
            if d[0] > 1:
                continue
            h = min(1.35, x['w'] / 2 - 0.15)
            q, n = curb.at(int(curb.ring[i[0]]), u[0] + np.linspace(-h, h, 3))
            A, B = q[:-1] + (n[:-1]) * 0.52, q[1:] + n[1:] * 0.52
            D.ribbon(A, B, n[:-1], n[1:], 0.3, np.arange(2.0) * h, 'brick_dark', tint(TACTILE, 0.96))


def stages(D, P):
    """Streetcar platforms: a yellow tactile strip along the tracks, and white teeth on both ends of the dark decks of King Street."""
    for (i, u0, u1, x0, x1, sg), stage in zip(P['platforms'], P['raised']):
        s = P['streets'][i]
        p, m = s.frame(s.cut(u0, u1))
        [
            D.path(shapely.get_coordinates(l), 0.3, 'paint_yellow', tint(0xFFFFFF, 0.95))
            for l in shapely.get_parts(
                shapely.intersection(
                    shapely.LineString(p + m * (x0 + 0.48 if sg > 0 else x1 - 0.48)), stage.buffer(-0.3)
                )
            )
            if l.length > 1
        ]
        if not s.e.name.startswith('King Street'):
            continue
        n = int((x1 - x0 - 0.4) / 0.46)
        for u, d in ((u0 + 0.17, 1), (u1 - 0.17, -1)):
            (p,), (m,) = s.frame(np.array([u]))
            f = np.array([m[1], -m[0]]) * d
            c = p + m * (x0 + 0.2 + (np.arange(n)[:, None] + 0.5) * (x1 - x0 - 0.4) / n)
            D.add(
                np.stack([c - m * 0.2, c + m * 0.2, c + f * 0.42, c + f * 0.42], 1),
                np.r_[0.0, f, 0.0, m],
                'paint_white',
                tint(0xFFFFFF, 0.95),
            )


def tile(P, ix, iz, tri, nrm):
    """Decals of one tile on its up-facing ground triangles -> vertices, indices"""
    from marks_shapes import drape

    D = P['marks']
    pick = D.tree.query(tile_box(ix, iz))
    return (
        drape(D, np.sort(pick), tri, nrm)
        if len(pick) and len(tri)
        else (np.zeros((0, 8), np.uint32), np.zeros((0, 3), np.int64))
    )
