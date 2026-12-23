"""City buses, rigid (12.4 m) and articulated (18.6 m): red skirt and roof edge, white bands, black glazing, big raked windscreen with the sign above it."""

import numpy as np
from core import *
from carbody import SPECS
from carbuild import both, flank, poly
from coach import Coach, INK, LIT, RED, RUBBER, WHITE
from streetcar import Q, QE, QW, _sheet
import parts as pt

SKIRT, BELT, SILL, HEAD, EDGE = 0.33, 0.80, 1.10, 2.42, 2.72
FLOOR, CEIL, XR, S1 = 0.42, 2.46, 1.0, 0.60
R_ = 0.585  # wheel openings
BLACK = ('BLACK', (27, 27, 28))
WHEEL = dict(rim=0.575, steel=True, holes=10, web=0.52, hub=0.42, color=(172, 174, 176))


def body(L):
    return dict(
        res=0.03,
        y0=0.33,
        axis=(0.6, 2.35),
        edge=0.06,
        crown_p=2.4,
        rF=0.20,
        rR=0.12,
        rT=[(0, 0.15), (L, 0.15)],
        plan=[(0, 1.20), (0.35, 1.255), (1.0, 1.29), (L - 1, 1.295), (L - 0.3, 1.285), (L, 1.26)],
        belt=[(0.1, 3.0), (L, 3.0)],
        sect={
            1: [(0, 0.025), (0.08, 0.006), (0.2, 0), (0.35, 0), (0.6, 0.018), (0.85, 0.045), (1, 0.085)],
            L - 1: [(0, 0.025), (0.08, 0.006), (0.2, 0), (0.35, 0), (0.6, 0.018), (0.85, 0.045), (1, 0.085)],
        },
        shoulder=[(0, 2.94), (1, 2.99), (L - 1, 2.99), (L, 2.94)],
        centre=[(0, 3.02), (1, 3.07), (L - 1, 3.07), (L, 3.03)],
        nose=[
            (0.25, 0.07),
            (0.45, 0.02),
            (0.62, 0),
            (0.85, 0.01),
            (1.20, 0.05),
            (1.8, 0.17),
            (2.45, 0.33),
            (2.9, 0.45),
            (3.1, 0.53),
        ],
        tail=[(0.25, 0.10), (0.45, 0.03), (0.6, 0), (1.2, 0), (2.2, 0.02), (2.8, 0.05), (3.1, 0.10)],
        nose_bow=(0.09, 0.05),
        tail_bow=(0.02, 0.01),
    )


def bus(lod, art=False):
    d = SPECS['bus_artic' if art else 'bus']
    L = d['L']
    C = Coach('bus_artic' if art else 'bus', body(L), lod, Q, ylow=0.36)
    ax = d.get('axles', [d['fo'], d['fo'] + d['wb']])
    J = d.get('hinges', [])
    c = [0, *J, L]
    out = []
    h = 0.48
    C.info = dict(parts=[], head=[[0.98, 0.93, 0.12]], tail=[[1.10, 1.0, L]])
    if art:
        rows = [
            dict(
                joints=(2.92, 4.95, 7.25),
                doors=[(0.66, 1.58, 2), (5.02, 6.30, 2)],
                left=[(0.74, 1.62), (2.98, 4.18), (4.28, 5.48), (5.58, 7.18), (7.34, 8.62), (8.72, 9.98)],
                right=[(2.98, 4.90), (6.42, 7.62), (7.72, 8.92), (9.02, 9.98)],
                hop=(1, 2),
            ),
            dict(
                joints=(12.40, 14.10),
                doors=[(12.50, 13.78, 2)],
                left=[(11.15, 12.35), (12.48, 13.70), (13.80, 15.02), (15.12, 16.40)],
                right=[(11.15, 12.40), (13.90, 15.05), (15.15, 16.40)],
                hop=(0, 2),
            ),
        ]
    else:
        rows = [
            dict(
                joints=(2.92, 5.40, 7.95),
                doors=[(0.66, 1.58, 2), (6.62, 7.90, 2)],
                left=[
                    (0.74, 1.62),
                    (2.98, 4.18),
                    (4.28, 5.48),
                    (5.58, 6.78),
                    (6.88, 8.08),
                    (8.18, 9.38),
                    (9.48, 10.60),
                ],
                right=[(2.98, 4.15), (4.25, 5.42), (5.52, 6.54), (8.02, 9.22), (9.32, 10.60)],
                hop=(1, 2, 3),
            )
        ]
    for k, (a, b) in enumerate(zip(c[:-1], c[1:])):
        m = Mesh()
        last = k == len(J)
        s0, s1 = (a + h if k else S1), (b - 0.30 if last else b - h)
        A = [s for s in ax if a <= s < b]
        style = dict(
            bands=[(SKIRT, BELT, RED), (BELT, SILL, WHITE), (HEAD, EDGE, WHITE)],
            glass=(SILL, HEAD),
            door=(0.40, 2.44),
            line=(FLOOR, 2.44),
            roof=(EDGE, XR, RED),
            cut=C.openings(A, d['r'], R_),
            step=(206, 170, 40),
        )
        for right, E in C.walls(m, s0, s1, style, rows[k]):
            [C.marker(E, s, 0.72, 0.024) for s in (s0 + 0.15, (s0 + s1) / 2 + 0.2, s1 - 0.15)]
            if k == 0:
                C.number(E, C.b.side, 2.42, 0.955, 0.13, (18, 18, 19), mir=not right)
            if lod == 0 and right and k == 0:
                C.sign(E, (C.b.side.lift([[3.55, 2.2]])[0][0, 0] - 0.06, 2.20, 3.56), 0.95, (1, 0, 0))
            if lod == 0 and last:
                g = fillet(box(L - 1.62, 1.18, L - 0.55, 2.30), 0.04)
                C.flat(E, C.b.side, g.difference(g.buffer(-0.012)), ('BLACK', (6, 6, 6)), off=0.0008)
        C.flat(
            m,
            C.b.top,
            flank(
                poly(
                    [
                        (a + (h if k else 0.85), 0),
                        (a + (h if k else 0.85), XR),
                        (b - (0.2 if last else h), XR),
                        (b - (0.2 if last else h), 0),
                    ]
                )
            ),
            ('BLACK', (196, 198, 198)),
        )
        if k == 0:
            _front(C, m, d)
        if last:
            _back(C, m, L)
        else:
            C.bellows(m, b - h, b + h, 9, lo=0.45)
        hole = fillet(box(-0.72, FLOOR, 0.72, 2.30), 0.1)
        k and C.cap_end(m, a + h, -1, hole)
        last or C.cap_end(m, b - h, 1, hole)
        for i, s in enumerate(ax):
            if a <= s < b:
                C.axle(
                    m,
                    s,
                    d['tf'] if i == 0 else d['tr'],
                    d['r'],
                    d['tw'],
                    1 + 2 * A.index(s),
                    WHEEL,
                    R_,
                    dual=0 if i == 0 else 0.33,
                    lip=0.03,
                )
        rbox(m, (0, 0.41, (s0 + s1) / 2), (0.66, 0.05, (s1 - s0) / 2 - 0.1), matword('UNDER'), (18, 18, 19), 0)
        w = 1.21
        seg = [s0, *[v for s in A for v in (s - R_, s + R_)], s1]
        [
            plate(
                m,
                [(-w, 0.36, p), (w, 0.36, p), (w, 0.36, q), (-w, 0.36, q)],
                (0, -1, 0),
                matword('UNDER'),
                (17, 17, 18),
            )
            for p, q in zip(seg[::2], seg[1::2])
        ]
        if lod < 2:  # roof boxes: air conditioning and the battery pack of the hybrid drive
            for p, q, w_, hh, col in (
                [(1.7, 4.6, 0.92, 0.24, (206, 208, 207)), (7.4, 9.7, 0.86, 0.20, (188, 190, 190))]
                if k == 0
                else [(12.4, 15.0, 0.90, 0.24, (206, 208, 207))]
            ):
                rbox(
                    m,
                    (0, 3.02 + hh / 2, (p + q) / 2),
                    (w_, hh / 2, (q - p) / 2),
                    matword('BLACK'),
                    col,
                    0.05 if lod == 0 else 0,
                )
                if lod == 0:
                    [
                        lathe(
                            m,
                            [(0.30, 0), (0.30, 0.015), (0.24, 0.02), (0, 0.02)],
                            16,
                            matword('GRILLE', var=2),
                            (70, 71, 72),
                            c=(0, 3.02 + hh, p + (q - p) * t),
                            axis=(0, 1, 0),
                        )
                        for t in (0.28, 0.72)
                    ]
        if lod == 0:
            _inside(C, m, k, s0, s1, L if last else 99)
        t = [[0.0] * 4 for _ in range(8)]
        for i, (p, q, n) in enumerate(rows[k]['doors']):
            t[i] = [0.07, 0, (q - p) / n * 0.94, 0]
        C.info['parts'].append(t)
        out.append(m)
    return out, C.info


def _front(C, m, d):
    b, lod = C.b, C.lod
    n0, sd = b.nose0, b.side
    q = QE if lod == 0 else C.q
    F = lambda pts: C.line(pts, 'f')
    H = Mesh()
    ys = np.linspace(SKIRT - 0.06, 2.95, 12)
    corner = b.move(sd, np.stack([np.full(12, S1), ys], 1), n0)
    zone = poly(np.concatenate([corner, [[0, 2.95], [0, SKIRT - 0.06]]]))
    whole = both(zone)
    B = lambda y0, y1: whole.intersection(
        box(-9, y0, 9, y1)
    )  # cut the mirrored shape: a cut on one half leaves slivers along the centre line
    W = C.shape([(0, 1.23), (0.95, 1.23), (1.075, 1.27), (1.075, 1.55), (1.045, 2.41), (0, 2.43)], 'f', 0.07, True)
    top = C.shape([(0, 2.455), (1.04, 2.44), (1.02, 2.74), (0.90, 2.80), (0, 2.825)], 'f', 0.05, True)
    post = poly(
        np.concatenate([F([(0.36, SILL, 's'), (0.50, HEAD, 's')]), b.move(sd, np.array([[S1, HEAD], [S1, SILL]]), n0)])
    )
    lamps = [(0.985, 0.925, 0.088, 'LOW'), (0.985, 1.115, 0.046, 'INDR')]
    uv = lambda x, y: C.wrap([(x, y)], 'f')[0][:2]
    holes = (
        both(unary_union([Point(uv(x, y)).buffer(r * 1.03, quad_segs=6) for x, y, r, _ in lamps]))
        if lod == 0
        else Polygon()
    )
    glass = unary_union([W, top, both(post)])
    C.flat(m, n0, B(BELT, EDGE).difference(glass).difference(holes), WHITE, q=q)
    C.flat(m, n0, B(0.60, BELT).difference(holes), RED, q=q)
    C.flat(m, n0, B(EDGE, 2.90).difference(glass), RED, q=q)
    u1 = b.move(sd, [[S1, 2.88]], n0)[0, 0]
    brow = b.move(n0, np.stack([np.linspace(0, u1, 18), np.full(18, 2.88)], 1), b.top)
    C.flat(m, b.top, flank(poly(np.concatenate([brow, [[S1, XR], [0.86, XR], [0.86, 0]]]))), RED, q=q)
    bump = zone.intersection(box(-1, SKIRT, 9, 0.62)).difference(
        poly(np.concatenate([F([(0.50, 0.2, 's'), (0.50, 0.7, 's')]), [[9, 0.7], [9, 0.2]]]))
    )
    C.flat(m, n0, B(SKIRT, 0.62), RED, q=q)
    panel(
        m,
        n0,
        both(bump),
        q,
        matword('BLACK'),
        (25, 25, 26),
        offset=0.070,
        edge=(lambda P, uv_: (np.full(len(P), 0.08), np.full(len(P), 0.004))) if lod == 0 else None,
    )
    for g in (W, top):
        if lod == 0:
            panel(m, n0, g.difference(g.buffer(-0.028)), q, matword('RUBBER'), (12, 12, 13), offset=0.002)
            C.pane(m, n0, g.buffer(-0.028), q=QW)
        else:
            C.pane(m, n0, g, q=q)
    C.flat(H, n0, post, INK, q=q)
    for x, y, r, ch in lamps:
        P, N = b.front0.lift([[x, y]])
        P, N = P[0], N[0]
        if lod == 0:
            lathe(
                H,
                [(r * 1.16, 0.001), (r * 1.14, 0.009), (r, 0.009), (r * 0.98, -0.02)],
                18,
                matword('GLOSSBLACK'),
                (20, 20, 21),
                c=P,
                axis=N,
            )
            pt.bowl(
                H,
                P - N * 0.004,
                N * 0.7 + [0, 0, -0.3],
                r,
                0.06,
                'LAMP',
                (214, 217, 222) if ch == 'LOW' else (226, 120, 30),
                ch,
                seg=16,
            )
        elif lod == 1 or ch == 'LOW':
            C.lamp(H, P, N, r, ch, (218, 220, 224) if ch == 'LOW' else (222, 120, 34))
    if lod < 2:
        C.strip(H, n0, [uv(x, 0.83) for x in np.linspace(0.90, 1.06, 4)], 0.010, 'DRL', (236, 238, 240))
        C.number(m, b.front0, 0.28, 1.01, 0.15, (18, 18, 19))
        P, _ = b.front0.lift([[-0.62, 0.98]])
        pt.number_plate(m, P[0] + [0, 0, -0.03], (0, 0, -1), lod=lod)
        P, N = b.front0.lift([[0, 2.64]])
        C.sign(m, P[0] + [0, 0, 0.10 if lod == 0 else -0.004], 1.62, (0, -0.16, -1), h=0.23)
    m.extend(H)
    m.extend(H, mirror=True, remap=swap_sides)
    if lod == 2:
        return
    for sg in (-1, 1):  # mirrors on arms in front of the corners
        x = sg * 1.42
        rbox(m, (x, 1.98, 0.06), (0.105, 0.27, 0.07), matword('BLACK'), (22, 22, 23), 0.035 if lod == 0 else 0)
        rbox(m, (x, 1.98, 0.135), (0.088, 0.24, 0.004), matword('CHROME'), (180, 186, 190), 0)
        lod == 0 and sweep(
            m,
            np.array([(sg * 1.12, 2.36, 0.42), (sg * 1.26, 2.42, 0.16), (x, 2.36, 0.06), (x, 2.24, 0.06)]),
            circle(0.016, 6),
            matword('BLACK'),
            (20, 20, 21),
            up=(0, 0, 1),
        )
    if lod:
        return
    for x in (-0.92, -0.18, 0, 0.18, 0.92):
        P, N = b.top.lift([[0.60, x]])
        rbox(m, P[0] + N[0] * 0.012, (0.055, 0.014, 0.022), matword('LAMP', 'MARKER'), (226, 132, 36), 0.006)
    for x in (-0.62, 0.62):
        rbox(m, (x, 0.47, -0.075), (0.022, 0.15, 0.012), matword('BLACK'), (20, 20, 21), 0.004)
    # bicycle rack folded up in front of the windscreen base
    tube = lambda P, r=0.013, c=(226, 227, 226): sweep(
        m, np.asarray(P, float), circle(r, 6), matword('BLACK'), c, up=(0, 0.3, 1)
    )
    z = -0.20
    for x in (-0.34, 0.34):
        tube([(x, 0.56, -0.06), (x, 0.66, z), (x, 1.24, z - 0.02)], 0.016)
    for y in (0.78, 1.12):
        tube(
            [
                (-0.62, y, z - 0.02),
                (-0.58, y + 0.06, z - 0.06),
                (0.58, y + 0.06, z - 0.06),
                (0.62, y, z - 0.02),
                (0.50, y - 0.04, z),
                (-0.50, y - 0.04, z),
                (-0.62, y, z - 0.02),
            ]
        )
        [
            tube([(x0, y + 0.06, z - 0.062), (x0 + 0.22, y + 0.06, z - 0.062)], 0.016, (232, 160, 28))
            for x0 in (-0.50, -0.12, 0.28)
        ]
    # wipers, desk, wheel, driver
    C.info['wipers'] = pt.wipers(
        m,
        b.front0,
        [((-0.86, 1.17), (-0.66, 1.33), (0.10, 1.30), 1.35), ((0.86, 1.17), (0.66, 1.37), (-0.10, 1.34), -1.35)],
        [(x, y) for x in np.linspace(-1, 1, 7) for y in np.linspace(1.3, 2.3, 5)],
    )
    t = np.linspace(-1.1, 1.1, 9)
    zf = b.front0.lift(np.stack([t, np.full(9, 1.22)], 1))[0][:, 2] + 0.06
    r0 = np.stack([t, np.full(9, 1.19), zf], 1)
    r1 = np.stack([t, np.full(9, 1.17), zf + 0.42], 1)
    r2 = r1 * [1, 0, 1] + [0, FLOOR, 0]
    _sheet(m, r0, r1, (0, 1, 0), matword('CABIN'), (44, 45, 47))
    _sheet(m, r1, r2, (0, 0, 1), matword('CABIN'), (48, 49, 51))
    dx = -0.66
    rbox(m, (dx, 1.20, 0.66), (0.36, 0.08, 0.10), matword('CABIN'), (30, 30, 32), 0.03)
    rbox(m, (dx, 1.25, 0.745), (0.26, 0.05, 0.004), matword('SCREEN'), (70, 90, 120), 0)
    wc = np.array([dx, 1.17, 1.00])
    ax = norm(np.array([0, 0.82, 0.57]))
    th = np.linspace(0, 2 * np.pi, 18, endpoint=False)
    sweep(
        m,
        wc + np.stack([np.cos(th), np.sin(th), 0 * th], 1) @ frame(ax).T * 0.235,
        circle(0.017, 5),
        matword('CABIN'),
        (20, 20, 21),
        up=ax,
        closed=True,
    )
    rbox(m, wc - ax * 0.04, (0.05, 0.05, 0.04), matword('CABIN'), (24, 24, 25), 0.01, R=frame(ax))
    pt.seat(m, (dx, 0.92, 1.28), w=0.25, h=0.64, lod=0, col=(36, 38, 44))
    rbox(m, (dx, 0.64, 1.52), (0.16, 0.24, 0.16), matword('CABIN'), (40, 41, 43), 0.02)
    pt.driver(m, (dx, 0.92, 1.28), wc, 0, cloth=(150, 160, 190))
    rbox(m, (dx - 0.02, 1.35, 1.98), (0.50, 0.92, 0.012), matword('CABIN', **LIT), (120, 122, 124), 0)
    rbox(m, (0.72, 0.86, 1.02), (0.14, 0.44, 0.12), matword('CABIN'), (110, 112, 116), 0.02)


def _back(C, m, L):
    b, lod = C.b, C.lod
    t0, sd = b.tail0, b.side
    q = QE if lod == 0 else C.q
    S = L - 0.30
    H = Mesh()
    ys = np.linspace(SKIRT - 0.06, 2.92, 12)
    corner = b.move(sd, np.stack([np.full(12, S), ys], 1), t0)
    zone = poly(np.concatenate([corner, [[0, 2.92], [0, SKIRT - 0.06]]]))
    B = lambda y0, y1: zone.intersection(box(-1, y0, 9, y1))
    W = C.shape([(0, 1.62), (0.84, 1.62), (0.82, 2.36), (0, 2.38)], 'r', 0.07, True)
    door = C.shape([(0, 0.66), (0.88, 0.66), (0.88, 1.50), (0, 1.50)], 'r', 0.03, True)
    vent = C.shape([(0, 0.72), (0.80, 0.72), (0.80, 1.02), (0, 1.02)], 'r', 0.02, True)
    line = door.buffer(0.003).difference(door.buffer(-0.003)) if lod == 0 else Polygon()
    C.flat(m, t0, both(B(0.58, BELT)).difference(line).difference(vent), RED, q=q)
    C.flat(m, t0, both(B(BELT, EDGE)).difference(W).difference(line).difference(vent), WHITE, q=q)
    C.flat(m, t0, both(B(EDGE, 2.90)), RED, q=q)
    C.flat(
        m,
        b.top,
        flank(poly([(L - 0.2, 0), (L - 0.2, XR), (S, XR), (S, 1.13), (L - 0.11, 1.0), (L - 0.085, 0)])),
        RED,
        q=q,
    )
    if lod == 0:
        pt.recess(
            m,
            t0,
            vent,
            0.02,
            C.q,
            matword('BLACK'),
            matword('GRILLE', var=0),
            bcol=(40, 41, 42),
            uv=lambda U, P: np.stack([P[:, 0], P[:, 1]], 1),
        )
        C.flat(m, t0, line, ('BLACK', (5, 5, 5)), q=q, off=-0.004)
        panel(m, t0, W, q, matword('GLOSSBLACK'), (16, 17, 18), offset=0.001)
    else:
        C.flat(m, t0, vent, ('GRILLE', (40, 41, 42)), q=q)
        C.flat(m, t0, W, INK, q=q)
    bump = zone.intersection(box(-1, SKIRT, 9, 0.60))
    panel(
        m,
        t0,
        both(bump),
        q,
        matword('BLACK'),
        (25, 25, 26),
        offset=0.055,
        edge=(lambda P, uv_: (np.full(len(P), 0.06), np.full(len(P), 0.004))) if lod == 0 else None,
    )
    for y, ch, col in (
        (0.92, 'TAIL', (196, 22, 16)),
        (1.06, 'BRAKE', (196, 22, 16)),
        (1.20, 'INDR', (224, 116, 28)),
        (1.34, 'REVERSE', (206, 208, 210)),
        (2.60, 'BRAKE', (196, 22, 16)),
    ):
        P, N = b.rear0.lift([[1.06, y]])
        (lod < 2 or y < 1) and C.lamp(H, P[0], N[0], 0.056, 'TAILBRAKE' if lod == 2 else ch, col, glass=col, seg=14)
    m.extend(H)
    m.extend(H, mirror=True, remap=swap_sides)
    C.number(m, b.rear0, 0.68, 2.56, 0.12, (18, 18, 19))
    C.word(m, b.rear0, -0.46, 1.28, 0.10, 'yield', (18, 18, 19), off=0.002)
    if lod < 2:
        P, N = b.rear0.lift([[0, 2.60]])
        C.sign(m, P[0] + N[0] * 0.035, 0.80, N[0])
        P, N = b.rear0.lift([[0.45, 1.28]])
        pt.number_plate(m, P[0] + N[0] * 0.012, N[0], lod=lod)


def _inside(C, m, k, s0, s1, L):
    g = lambda c: (matword('CABIN', **LIT), c)
    w = 1.20
    e = min(s1, L - 1.4)
    hi = e - 2.9 if L < 99 else e
    plate(m, [(-w, FLOOR, s0), (w, FLOOR, s0), (w, FLOOR, hi), (-w, FLOOR, hi)], (0, 1, 0), *g((72, 74, 80)))
    plate(m, [(-w, CEIL, s0), (w, CEIL, s0), (w, CEIL, e), (-w, CEIL, e)], (0, -1, 0), *g((204, 204, 201)))
    if L < 99:
        plate(m, [(-w, 0.82, hi), (w, 0.82, hi), (w, 0.82, e), (-w, 0.82, e)], (0, 1, 0), *g((72, 74, 80)))
        plate(m, [(-w, FLOOR, hi), (w, FLOOR, hi), (w, 0.82, hi), (-w, 0.82, hi)], (0, 0, -1), *g((212, 172, 40)))
        plate(m, [(-w, 0.82, e), (w, 0.82, e), (w, CEIL, e), (-w, CEIL, e)], (0, 0, -1), *g((150, 152, 154)))
    for x in (-0.62, 0.62):
        rbox(
            m,
            (x, CEIL - 0.012, (s0 + e) / 2 + 0.6),
            (0.07, 0.012, (e - s0) / 2 - 0.8),
            matword('LAMP', 'CABINLIGHT'),
            (255, 250, 238),
            0,
        )
        C.rail(m, [(x * 0.75, 2.05, s0 + 1.6), (x * 0.75, 2.05, e - 0.2)])
    red, blue = (120, 24, 30), (34, 58, 112)
    doors = [(5.0, 6.35), (12.4, 13.9)] if L == 18.6 or k == 0 and L == 99 else [(6.55, 7.95)]
    n = 0
    for sx in (-1, 1):
        for s in np.arange(max(s0 + 0.3, 2.2 if k == 0 else 0), e - 0.75, 0.86):
            if any(a - 0.55 < s < z for a, z in doors) and (sx > 0 or s < doors[-1][0] + 0.3):
                continue
            y = (0.82 if s > hi else FLOOR) + 0.46
            over = any(abs(s + 0.3 - a) < 0.62 for a in (2.2, 8.4, 9.4, 15.45))
            n += 1
            C.seats(
                m,
                sx * 0.73,
                y + (0.12 if over else 0),
                s,
                1,
                blue if n % 9 == 1 else red,
                riders=[(), (0,), (), (1,), (), (0, 1), (), ()][(n * 5 + k) % 8],
            )
    for x, s in (
        ((0.42, 3.2), (-0.42, 4.4), (0.45, doors[0][0] - 0.1), (0.45, doors[0][1] + 0.1), (-0.42, 8.2))
        if k == 0
        else ((0.45, 12.3), (0.45, 14.0), (-0.42, 13.2), (0.42, 15.2))
    ):
        C.pole(m, x, s, FLOOR, CEIL)
