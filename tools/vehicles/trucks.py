"""Trucks: a cab-over cab (city delivery truck, refuse truck) and an ambulance on a van cab. Boxes are flat, so they are built from slabs and frames."""

import numpy as np
from core import *
from carbody import SPECS, CarBody
from carbuild import Car, Plane, both, flank, poly
from coach import Coach, INK, RUBBER
from streetcar import Q, QE, _sheet
import cars
import parts as pt

BLACK, GREY, WHITE = ('BLACK', (26, 26, 27)), ('BLACK', (128, 130, 132)), ('PAINT', (255, 255, 255))
STEEL = dict(rim=0.60, steel=True, holes=8, web=0.52, hub=0.40, color=(196, 198, 200))
TAIL = 0.15  # the solid runs on behind the cab, so its back wall is cut where the section is still full


def cab_body(W, L, H, y0, low, rake, rF=0.16, bow=(0.07, 0.05)):
    w = W / 2
    return dict(
        y0=y0,
        axis=(0.4, H * 0.7),
        edge=0.05,
        crown_p=2.4,
        rF=rF,
        rR=0.06,
        rT=[(0, 0.12), (L, 0.10)],
        plan=[(0, w - 0.075), (0.3, w - 0.02), (0.8, w - 0.005), (L, w - 0.005)],
        belt=[(0.1, H - 0.06), (L, H - 0.06)],
        sect={
            0.3: [(0, 0.03), (0.1, 0.008), (0.3, 0), (0.46, 0.006), (0.75, 0.055), (0.95, 0.11), (1, 0.13)],
            L: [(0, 0.03), (0.1, 0.008), (0.3, 0), (0.46, 0.006), (0.75, 0.055), (0.95, 0.11), (1, 0.13)],
        },
        shoulder=[(0, H - 0.12), (0.6, H - 0.06), (L, H - 0.05)],
        centre=[(0, H - 0.05), (0.6, H - 0.005), (L, H)],
        nose=[
            (y0 - 0.1, 0.06),
            (y0 + 0.06, 0.02),
            (y0 + 0.3, 0),
            (low - 0.1, 0.012),
            (low + 0.1, 0.05),
            (H - 0.5, rake * 0.72),
            (H - 0.15, rake),
            (H, rake + 0.10),
        ],
        tail=[(0, 0), (H, 0.02)],
        nose_bow=bow,
        tail_bow=(0.002, 0.001),
    )


def cab(C, m, k):
    """k: win (low, high, half width low, high), side window polygon, door (s0, s1, y0), step polygon under the door, arch (s, y, R), deck (height and front of the floor over the wheels), grille polygons and its bright bars (y, half width),
    band (y0, y1, half width) of black trim under the windscreen, lamp (x0, x1, y0, y1), bumper (y0, y1, finish), driver (x, y, s)"""
    b, lod = C.b, C.lod
    n0, sd, L = b.nose0, b.side, b.L - TAIL
    q = QE if lod == 0 else C.q
    F = lambda pts: C.line(pts, 'f')
    H = Mesh()
    y0 = b.y0
    top = b.H
    paint = k.get('paint', WHITE)
    ye = top - 0.16
    nz = np.array(C.p['nose'])
    fs = lambda y: 0.24 + np.interp(y, nz[:, 0], nz[:, 1])
    Se = float(fs(ye))  # the front panel ends .24 m behind the nose line, so its edge leans with the windscreen
    ys = np.unique(np.concatenate([np.linspace(y0, ye, 18), nz[(nz[:, 0] > y0) & (nz[:, 0] < ye), 0]]))
    seam = np.stack([fs(ys), ys], 1)
    zone = poly(
        np.concatenate([[[0, y0]], b.move(sd, seam, n0), [[0, ye]]])
    )  # front and side share the points of their seam
    w0, w1, xa, xb = k['win']
    W = C.shape(
        [(0, w0), (xa - 0.05, w0), (xa, w0 + 0.05), (xb, w1 - 0.03), (xb - 0.05, w1), (0, w1 + 0.015)], 'f', 0.05, True
    )
    by0, by1, bm = k['bumper']
    bump = both(zone.intersection(box(-1, by0, 9, by1)))
    x0, x1, l0, l1 = k['lamp']
    lamp = C.shape(
        [
            (x0, l0),
            (x1, l0 + 0.01),
            (fs(l0) - 0.04, l0 + 0.02, 's'),
            (fs(l1) - 0.03, l1 - 0.02, 's'),
            (x1, l1),
            (x0, l1),
        ],
        'f',
        0.02,
    )
    G = unary_union([C.shape(g, 'f', 0.025, True) for g in k['grille']])
    d0, d1, dx_ = k['band']
    band = C.shape([(0, d0), (dx_ - 0.03, d0), (dx_, d1), (0, d1)], 'f', 0.02, True).difference(W.buffer(0.004))
    skin = both(zone).difference(unary_union([W, bump, both(lamp), G, band]))
    C.flat(m, n0, skin, paint, q=q)
    C.flat(m, n0, band, INK, q=q)
    C.flat(m, n0, bump, bm, q=q, off=0.012 if bm[0] == 'BLACK' else 0.004)
    for y, x in k.get('bars', ()) if lod < 2 else ():
        P, _ = b.front0.lift(np.stack([np.linspace(-x, x, 7), np.full(7, y)], 1))
        sweep(
            m,
            P + [0, 0, 0.006],
            [(-0.004, -0.010), (0.004, -0.010), (0.004, 0.010), (-0.004, 0.010)],
            matword('CHROME'),
            (176, 178, 181),
            up=(0, 0, -1),
        )
    if lod == 0:
        panel(m, n0, W.difference(W.buffer(-0.030)), q, matword('RUBBER'), (12, 12, 13))
        pt.recess(
            m,
            n0,
            G,
            0.035,
            C.q,
            matword('BLACK'),
            matword('GRILLE', var=0),
            bcol=(34, 34, 35),
            uv=lambda U, P: np.stack([P[:, 0], P[:, 1]], 1),
        )
        pt.recess(
            H,
            n0,
            shrink(lamp, 0.002, 0.003),
            0.05,
            q,
            matword('GLOSSBLACK'),
            matword('REFLECTOR'),
            wcol=(40, 40, 42),
            bcol=(120, 122, 126),
        )
        panel(H, n0, shrink(lamp, 0.001, 0.004), q, matword('LENSCLEAR'), (200, 205, 210), group='glass')
    else:
        C.flat(m, n0, G, ('GRILLE', (34, 34, 35)), q=q)
        C.flat(
            H,
            n0,
            lamp,
            ('LAMP', (200, 204, 210), dict(lamp='LOW')) if lod == 2 else ('REFLECTOR', (150, 153, 158)),
            q=q,
        )
    C.pane(m, n0, W.buffer(-0.030) if lod == 0 else W, q=q)
    yl = (l0 + l1) / 2
    r = (l1 - l0) * 0.36
    for x, ch in ((x0 + r * 1.35, 'LOW'), (x0 + r * 3.6, 'HIGH')) if lod < 2 else ():
        P, N = b.front0.lift([[x, yl]])
        (
            pt.bowl(H, P[0] + [0, 0, 0.028], (0.05, 0, -1), r, 0.045, 'LAMP', (214, 217, 222), ch, seg=12)
            if lod == 0
            else C.lamp(H, P[0], N[0], r, ch, (214, 217, 222))
        )
    if lod < 2:
        uv = C.wrap([(x1 + 0.01, l0 + 0.04), (x1 + 0.02, l1 - 0.04)], 'f')
        C.strip(H, n0, uv, 0.020, 'INDR', (232, 140, 44), off=-0.006)
        C.strip(
            H, n0, C.wrap([(x0 + 0.01, l0 + 0.012), (x1, l0 + 0.018)], 'f'), 0.007, 'DRL', (232, 235, 238), off=-0.008
        )
    # side: door, window, wheel opening, entry step
    sa, sy, sR = k['arch']
    A = C.openings([sa], sy, sR)
    side = poly(np.concatenate([seam, [[L, ye], [L, y0]]])).difference(A)
    win = fillet(poly(spline2(k['side'], closed=True)), 0.035)
    a, z, yd = k['door']
    door = fillet(box(a, yd, z, ye - 0.10).intersection(side.buffer(-0.028)), 0.05)
    line = door.buffer(0.003).difference(door.buffer(-0.003)) if lod == 0 else Polygon()
    if lod == 0:
        step = fillet(poly(k['step']), 0.02)
        side = side.difference(step)
        pt.recess(H, sd, step, 0.13, q, matword('BLACK'), matword('BLACK'), (24, 24, 25), (20, 20, 21), axis=(1, 0, 0))
        (p0, u0, p1, u1), X = step.bounds, sd.lift([step.centroid.coords[0]])[0][0, 0]
        rbox(
            H,
            (X - 0.07, u0 + 0.012, (p0 + p1) / 2),
            (0.062, 0.010, (p1 - p0) / 2 - 0.008),
            matword('STEP'),
            (92, 93, 95),
            0.003,
        )
    C.flat(H, sd, side.difference(win).difference(line), paint, q=q)
    C.pane(H, sd, win.buffer(-0.014) if lod == 0 else win, q=q)
    if lod == 0:
        C.flat(H, sd, line, ('BLACK', (6, 6, 6)), off=-0.004, q=q)
        panel(H, sd, win.difference(win.buffer(-0.014)), q, matword('RUBBER'), (13, 13, 14))
        pt.handle(H, sd, (z - 0.14, yd + (ye - yd) * 0.40), paint='BLACK', col=(22, 22, 23))
        g = win.buffer(0.08)
        C.flat(
            H,
            sd,
            side.buffer(-0.02).difference(win).difference(A),
            ('CABIN', (62, 63, 66)),
            off=-0.05,
            flip=True,
            q=C.q,
        )
    # roof: top panel, rounded edge along the side, brow over the windscreen; each border is sampled once and carried
    # into both views, so no slot opens between them
    po, tp, ns = b.polar, b.top, b.nose
    xr = b.W / 2 - 0.22
    s = np.linspace(Se, L, 14)
    C.flat(
        H,
        po,
        poly(
            np.concatenate(
                [
                    b.move(tp, np.stack([s, np.full(14, xr)], 1), po),
                    b.move(sd, np.stack([s[::-1], np.full(14, ye)], 1), po),
                ]
            )
        ),
        paint,
        q=q,
    )
    sf = float(b.front0.lift([[0, w1 + 0.02]])[0][0, 2]) + 0.10
    sc = max(Se, sf) + 0.12
    xs = np.linspace(0, xr, 14)
    brow = np.stack([sf + (sc - sf) * (xs / xr) ** 4, xs], 1)
    C.flat(m, tp, flank(poly(np.concatenate([brow, [[L, xr], [L, 0]]]))), paint, q=q)
    va, vb = b.move(tp, [[Se, xr]], po)[0, 1], b.move(sd, [[Se, ye]], po)[0, 1]
    turn = b.move(po, np.stack([np.full(9, Se), np.linspace(va, vb, 9)], 1), ns)
    low = b.move(n0, F([(Se, ye, 's'), (Se - 0.12, ye, 's'), (xr, ye), (0.4, ye), (0, ye)]), ns)
    C.flat(
        m,
        ns,
        both(
            poly(
                np.concatenate(
                    [
                        b.move(tp, brow, ns),
                        b.move(tp, [[v, xr] for v in np.linspace(sc, Se, 6)[1:-1]], ns),
                        turn[:-1],
                        low,
                    ]
                )
            )
        ),
        paint,
        q=q,
    )
    if lod < 2:  # tall mirrors on tube arms
        x = b.W / 2 + 0.17
        my = k.get('mirror', (w0 + w1) / 2 + 0.05)
        rbox(H, (x, my, 0.10), (0.095, 0.20, 0.055), matword('BLACK'), (23, 23, 24), 0.03 if lod == 0 else 0)
        plate(
            H,
            [
                (x - 0.075, my - 0.17, 0.158),
                (x + 0.075, my - 0.17, 0.158),
                (x + 0.075, my + 0.17, 0.158),
                (x - 0.075, my + 0.17, 0.158),
            ],
            (0, 0, 1),
            matword('CHROME'),
            (180, 186, 190),
        )
        lod == 0 and [
            sweep(
                H,
                np.array([(b.W / 2 - 0.06, my + e, 0.34), (x - 0.02, my + e, 0.12), (x, my + e * 0.7, 0.10)]),
                circle(0.012, 5),
                matword('BLACK'),
                (22, 22, 23),
                up=(0, 1, 0),
            )
            for e in (-0.24, 0.26)
        ]
    if lod == 0:
        dx, dy, ds = k['driver']
        t = np.linspace(-b.W / 2 + 0.12, b.W / 2 - 0.12, 9)
        zf = b.front0.lift(np.stack([t, np.full(9, w0 - 0.02)], 1))[0][:, 2] + 0.05
        r0 = np.stack([t, np.full(9, w0 - 0.03), zf], 1)
        r1 = np.stack([t, np.full(9, w0 - 0.05), zf + 0.34], 1)
        _sheet(m, r0, r1, (0, 1, 0), matword('CABIN'), (38, 39, 41))
        _sheet(m, r1, r1 * [1, 0, 1] + [0, dy - 0.3, 0.02], (0, 0, 1), matword('CABIN'), (42, 43, 45))
        wc = np.array([dx, dy + 0.24, ds - 0.36])
        ax = norm(np.array([0, 0.72, 0.69]))
        th = np.linspace(0, 2 * np.pi, 18, endpoint=False)
        sweep(
            m,
            wc + np.stack([np.cos(th), np.sin(th), 0 * th], 1) @ frame(ax).T * 0.215,
            circle(0.016, 5),
            matword('CABIN'),
            (18, 18, 19),
            up=ax,
            closed=True,
        )
        rbox(m, wc - ax * 0.03, (0.05, 0.05, 0.03), matword('CABIN'), (22, 22, 23), 0.01, R=frame(ax))
        pt.driver(m, (dx, dy, ds), wc, 0, cloth=(200, 205, 215))
        for x in (dx, -dx):
            pt.seat(m, (x, dy, ds), h=0.60, lod=0, col=(46, 48, 54))
        plate(
            m,
            [
                (-b.W / 2 + 0.1, dy - 0.3, L - 0.05),
                (b.W / 2 - 0.1, dy - 0.3, L - 0.05),
                (b.W / 2 - 0.2, top - 0.1, L - 0.05),
                (-b.W / 2 + 0.2, top - 0.1, L - 0.05),
            ],
            (0, 0, -1),
            matword('CABIN'),
            (84, 85, 88),
        )
        plate(
            m,
            [
                (-b.W / 2 + 0.1, dy - 0.3, 0.3),
                (b.W / 2 - 0.1, dy - 0.3, 0.3),
                (b.W / 2 - 0.1, dy - 0.3, L),
                (-b.W / 2 + 0.1, dy - 0.3, L),
            ],
            (0, 1, 0),
            matword('CABIN'),
            (30, 30, 31),
        )
        hw, (yt, sw) = b.W / 2 - 0.16, k['deck']
        plate(
            m,
            [
                (-hw, top - 0.13, sf + 0.12),
                (hw, top - 0.13, sf + 0.12),
                (hw, top - 0.13, L - 0.05),
                (-hw, top - 0.13, L - 0.05),
            ],
            (0, -1, 0),
            matword('CABIN'),
            (96, 94, 90),
        )
        rbox(
            m,
            (0, (yt + dy) / 2 - 0.15, (sw + L) / 2 - 0.03),
            (hw + 0.05, (yt - dy) / 2 + 0.15, (L - sw) / 2 - 0.03),
            matword('CABIN'),
            (30, 30, 31),
            0,
            faces='Yz',
        )  # headliner, floor over the wheels
        C.info['wipers'] = pt.wipers(
            m,
            b.front0,
            [
                ((-0.74 * xa, w0 - 0.05), (-0.60 * xa, w0 + 0.06), (0.10 * xa, w0 + 0.06), 1.4),
                ((0.04 * xa, w0 - 0.05), (0.18 * xa, w0 + 0.06), (0.80 * xa, w0 + 0.07), 1.35),
            ],
            [(x, y) for x in np.linspace(-0.9, 0.9, 7) * xb for y in np.linspace(w0 + 0.05, w1 - 0.05, 5)],
        )
        P, _ = b.front0.lift([[0, k.get('plate', by0 + 0.10)]])
        pt.number_plate(m, P[0] + [0, 0, -0.022], (0, 0, -1), lod=lod)
    C.cap_end(m, L - 0.004, 1, Polygon(), paint, a0=-np.arctan((1.75 - y0) / (b.W / 2)))
    m.extend(H)
    m.extend(H, mirror=True, remap=swap_sides)
    P = b.front0.lift([[x0 + 0.1, yl]])[0][0]
    C.info['head'] = [P.tolist()]


def _ladder(m, s0, s1, y, lod, w=0.40):
    """frame rails, drive shaft and a dark floor under the load"""
    for sg in (-1, 1):
        rbox(m, (sg * w, y, (s0 + s1) / 2), (0.035, 0.11, (s1 - s0) / 2), matword('UNDER'), (26, 26, 27), 0)
    if lod == 0:
        sweep(
            m,
            np.array([(0, y - 0.10, s0 + 0.6), (0, y - 0.16, s1 - 1.7)]),
            circle(0.05, 7),
            matword('UNDER'),
            (40, 40, 41),
        )
        [
            rbox(m, (0, y, s), (w, 0.06, 0.04), matword('UNDER'), (26, 26, 27), 0)
            for s in np.linspace(s0 + 0.3, s1 - 0.2, 5)
        ]


def _taillights(m, C, x, y, s, w=0.055, gap=0.12, order=('TAIL', 'BRAKE', 'INDR', 'REVERSE')):
    col = dict(
        TAIL=(196, 22, 16), BRAKE=(196, 22, 16), INDR=(224, 116, 28), REVERSE=(206, 208, 210), TAILBRAKE=(196, 22, 16)
    )
    E = Mesh()
    n = (0, 0, 1)
    rbox(
        E,
        (x - (len(order) - 1) * gap / 2, y, s - 0.02),
        (len(order) * gap / 2 + 0.01, w + 0.02, 0.02),
        matword('BLACK'),
        (22, 22, 23),
        0.006 if C.lod == 0 else 0,
    )
    for i, ch in enumerate(order if C.lod < 2 else order[:1]):
        Coach.lamp(C, E, (x - i * gap, y, s), n, w, ch if C.lod < 2 else 'TAILBRAKE', col[ch], glass=col[ch], seg=12)
    m.extend(E)
    m.extend(E, mirror=True, remap=swap_sides)
    C.info['tail'] = [[x, y, s]]


def boxtruck(lod):
    d = SPECS['boxtruck']
    L = d['L']
    Lc = 1.92 + TAIL
    C = Coach(
        'npr',
        cab_body(2.04, Lc, 2.30, 0.48, 1.26, 0.36, 0.12, (0.05, 0.03)),
        lod,
        Q,
        dims={**d, 'L': Lc, 'W': 2.04, 'H': 2.30},
        ylow=0.5,
    )
    C.info = {}
    m = Mesh()
    s0, s1, w, y0, y1 = 2.04, L - 0.08, d['W'] / 2, 1.02, d['H']
    bv = lambda v: v if lod == 0 else 0
    cab(
        C,
        m,
        dict(
            win=(1.27, 2.03, 0.92, 0.82),
            side=[(0.42, 1.32, 'c'), (1.0, 1.28), (1.50, 1.30, 'c'), (1.48, 1.94, 'c'), (1.0, 1.96), (0.70, 1.94, 'c')],
            door=(0.30, 1.62, 0.62),
            step=[(0.33, 0.51), (0.54, 0.51), (0.54, 0.605), (0.33, 0.605)],
            arch=(1.10, 0.43, 0.53),
            deck=(0.985, 0.56),
            band=(1.17, 1.275, 0.95),
            grille=[[(0, 0.79), (0.50, 0.79), (0.55, 0.90), (0.52, 1.03), (0, 1.03)]],
            bars=((0.87, 0.50), (0.95, 0.51)),
            lamp=(0.60, 0.92, 0.76, 0.98),
            bumper=(0.48, 0.70, WHITE),
            driver=(-0.52, 1.02, 1.02),
            plate=0.58,
        ),
    )
    rbox(
        m,
        (0, (y0 + y1) / 2, (s0 + s1) / 2),
        (w - 0.012, (y1 - y0) / 2 - 0.012, (s1 - s0) / 2 - 0.012),
        matword('PAINT3'),
        (238, 239, 238),
        0,
    )
    ed = lambda c, h: rbox(m, c, h, matword('ALU'), (176, 178, 181), bv(0.012))
    yc, sc, hy, hs = (y0 + y1) / 2, (s0 + s1) / 2, (y1 - y0) / 2, (s1 - s0) / 2
    for sg in (-1, 1):
        [ed((sg * (w - 0.03), y, sc), (0.034, 0.045 if y > 2 else 0.06, hs)) for y in (y0 + 0.06, y1 - 0.045)]
        [ed((sg * (w - 0.03), yc, s), (0.034, hy, 0.034)) for s in (s0 + 0.034, s1 - 0.034)]
        if lod == 0:
            [
                rbox(m, (sg * (w - 0.010), yc, s), (0.004, hy - 0.1, 0.012), matword('PAINT3'), (222, 223, 222), 0)
                for s in np.arange(s0 + 0.62, s1 - 0.3, 0.61)
            ]
            [
                rbox(
                    m,
                    (sg * w, y, s),
                    (0.008, 0.016, 0.035),
                    matword('LAMP', 'MARKER'),
                    (226, 120, 30) if s < 6 else (196, 24, 18),
                    0.004,
                )
                for y in (y1 - 0.045, y0 + 0.02)
                for s in (s0 + 0.15, sc, s1 - 0.12)
            ]
    [ed((0, y, s), (w - 0.04, 0.045, 0.034)) for y in (y0 + 0.045, y1 - 0.045) for s in (s0 + 0.034, s1 - 0.034)]
    if lod == 0:  # roll-up door, grab handles, bumper with steps
        rbox(m, (0, yc, s1 - 0.006), (w - 0.15, hy - 0.10, 0.012), matword('PAINT3'), (228, 230, 229), 0.003)
        [
            rbox(m, (0, y, s1 + 0.0065), (w - 0.152, 0.0035, 0.0008), matword('BLACK'), (74, 75, 76), 0, faces='Z')
            for y in np.arange(y0 + 0.32, y1 - 0.15, 0.24)
        ]
        for sg in (-1, 1):
            sweep(
                m,
                np.array(
                    [
                        (sg * (w - 0.09), 1.45, s1 + 0.02),
                        (sg * (w - 0.09), 1.45, s1 + 0.055),
                        (sg * (w - 0.09), 2.0, s1 + 0.055),
                        (sg * (w - 0.09), 2.0, s1 + 0.02),
                    ]
                ),
                circle(0.011, 5),
                matword('ALU'),
                (170, 172, 175),
                up=(1, 0, 0),
            )
        rbox(m, (0, 1.12, s1 + 0.02), (0.10, 0.035, 0.02), matword('STEEL'), (110, 112, 114), 0.006)
        [
            C.word(
                m,
                Plane((sg * (w - 0.004), 0, 0), (0, 0, -sg), (0, 1, 0), (sg, 0, 0)),
                -sg * (sc - 0.1),
                2.38,
                0.62,
                'mover',
                (24, 52, 110),
            )
            for sg in (-1, 1)
        ]
        [
            C.word(
                m,
                Plane((sg * (w - 0.004), 0, 0), (0, 0, -sg), (0, 1, 0), (sg, 0, 0)),
                -sg * (sc - 0.1),
                1.86,
                0.30,
                'phone',
                (24, 52, 110),
            )
            for sg in (-1, 1)
        ]
        C.word(m, Plane((0, 0, s1 + 0.008), (1, 0, 0), (0, 1, 0), (0, 0, 1)), 0, 2.36, 0.27, 'mover', (24, 52, 110))
    _ladder(m, 1.6, s1 - 0.1, 0.78, lod)
    rbox(m, (0, 0.995, sc), (w - 0.05, 0.03, hs), matword('UNDER'), (30, 30, 31), 0)
    rbox(m, (0, 0.60, s1 - 0.02), (1.02, 0.06, 0.05), matword('BLACK'), (24, 24, 25), bv(0.01))
    [rbox(m, (x, 0.78, s1 - 0.08), (0.04, 0.18, 0.04), matword('BLACK'), (24, 24, 25), 0) for x in (-0.5, 0.5)]
    _taillights(m, C, 1.04, 0.86, s1 + 0.005)
    for sg in (-1, 1):
        rbox(m, (sg * 0.98, 0.42, d['fo'] + d['wb'] + 0.62), (0.22, 0.24, 0.008), matword('RUBBER'), (18, 18, 19), 0)
    if lod < 2:
        lathe(
            m,
            [(0.24, -0.42), (0.24, 0.42), (0.20, 0.45), (0, 0.45)],
            16 if lod == 0 else 8,
            matword('ALU'),
            (150, 152, 155),
            c=(0.82, 0.66, 3.1),
            axis=(0, 0, 1),
        )
        lathe(
            m,
            [(0.24, 0.42), (0.24, -0.42), (0.20, -0.45), (0, -0.45)],
            16 if lod == 0 else 8,
            matword('ALU'),
            (150, 152, 155),
            c=(0.82, 0.66, 3.1),
            axis=(0, 0, 1),
        )
        rbox(m, (-0.84, 0.66, 2.95), (0.20, 0.20, 0.34), matword('BLACK'), (24, 24, 25), bv(0.02))
        pt.number_plate(m, (-0.55, 0.74, s1 + 0.01), (0, 0, 1), lod=lod)
    C.axle(m, d['fo'], d['tf'], d['r'], d['tw'], 1, STEEL, 0.53, lip=0.02)
    C.axle(m, d['fo'] + d['wb'], d['tr'], d['r'], d['tw'], 3, {**STEEL, 'dish': 0.06}, 0.5, dual=0.27, well=False)
    return [m], C.info


def garbage(lod):
    d = SPECS['garbage']
    L = d['L']
    Lc = 2.05 + TAIL
    C = Coach(
        'lcf',
        cab_body(2.42, Lc, 2.92, 0.62, 1.62, 0.20, 0.10, (0.035, 0.02)),
        lod,
        Q,
        dims={**d, 'L': Lc, 'W': 2.42, 'H': 2.92},
        ylow=0.64,
    )
    C.info = {}
    m = Mesh()
    bv = lambda v: v if lod == 0 else 0
    w = d['W'] / 2
    ax = d['axles']
    GRN = ('PAINT3', (236, 238, 236))
    K = matword('BLACK')
    cab(
        C,
        m,
        dict(
            win=(1.66, 2.60, 1.06, 1.00),
            side=[(0.32, 1.62, 'c'), (0.9, 1.60), (1.42, 1.62, 'c'), (1.40, 2.52, 'c'), (0.9, 2.55), (0.42, 2.52, 'c')],
            door=(0.26, 1.56, 0.86),
            step=[(0.29, 0.65), (0.72, 0.65), (0.72, 0.84), (0.29, 0.84)],
            arch=(ax[0], 0.52, 0.64),
            deck=(1.19, 0.74),
            band=(1.56, 1.665, 1.08),
            grille=[[(0, 0.98), (0.62, 0.98), (0.62, 1.34), (0, 1.34)]],
            bars=((1.07, 0.60), (1.16, 0.60), (1.25, 0.60)),
            lamp=(0.74, 1.06, 0.78, 0.98),
            bumper=(0.62, 0.94, ('BLACK', (40, 41, 42))),
            driver=(-0.62, 1.36, 1.10),
            mirror=2.1,
            plate=0.72,
        ),
    )
    C.word(m, C.b.front0, 0, 1.45, 0.13, 'city', (28, 60, 120), off=0.002)
    # hopper body: ribbed box, arched roof, tailgate with a slanted rear loader
    s0, s1, y0, y1 = 2.30, 7.75, 1.12, 3.38
    ribs = np.arange(s0 + 0.10, s1, 0.885)
    sg_ = (0.5, 2, 9)[lod]
    sec = Polygon(
        [
            (-w + 0.06, y0),
            (w - 0.06, y0),
            (w - 0.045, y0 + 0.16),
            (w - 0.01, y0 + 0.5),
            (w - 0.01, y1 - 0.42),
            (w - 0.16, y1 - 0.12),
            (w - 0.5, y1),
            (-w + 0.5, y1),
            (-w + 0.16, y1 - 0.12),
            (-w + 0.01, y1 - 0.42),
            (-w + 0.01, y0 + 0.5),
            (-w + 0.045, y0 + 0.16),
        ]
    )
    slab(
        m,
        sec,
        lambda uv: np.stack([-uv[:, 0], uv[:, 1], np.full(len(uv), s0)], 1),
        s1 - s0,
        matword(GRN[0]),
        GRN[1],
        bv(0.03),
        back=True,
        seg=sg_,
        rows=[v for r in ribs for v in (r - 0.10 - s0, r + 0.10 - s0) if 0.05 < v < s1 - s0 - 0.05]
        if lod == 0
        else None,
    )
    if lod < 2:
        for s in ribs:
            r = np.array(sec.buffer(0.015, join_style='mitre').exterior.coords)[:-1]
            i = np.arange(1, len(r))
            path = np.stack([r[:, 0], r[:, 1], np.full(len(r), s)], 1)[1:]
            sweep(
                m,
                path,
                [(-0.045, -0.03), (0.045, -0.03), (0.045, 0.03), (-0.045, 0.03)],
                matword(GRN[0]),
                (226, 229, 226),
                up=(0, 0, 1),
            )
        for sg in (-1, 1):
            rbox(
                m,
                (sg * (w - 0.02), y0 + 0.06, (s0 + s1) / 2),
                (0.045, 0.07, (s1 - s0) / 2),
                matword(GRN[0]),
                (214, 217, 214),
                bv(0.01),
            )
            [
                rbox(
                    m,
                    (sg * (w + 0.028), y0 + 0.06, s),
                    (0.008, 0.02, 0.04),
                    matword('LAMP', 'MARKER'),
                    (226, 120, 30),
                    0.004,
                )
                for s in (s0 + 0.3, 5.0, s1 - 0.3)
            ] if lod == 0 else 0
    tg = Polygon(
        [
            (s1 + 0.03, y1 + 0.02),
            (8.55, y1 - 0.02),
            (8.95, y1 - 0.30),
            (9.42, 2.30),
            (9.62, 1.72),
            (9.62, 1.55),
            (9.12, 1.42),
            (8.75, 1.50),
            (8.62, 1.30),
            (9.35, 1.02),
            (9.62, 1.02),
            (9.62, 0.70),
            (9.0, 0.56),
            (8.2, 0.62),
            (s1 + 0.03, 0.98),
        ]
    )
    side = Polygon([p for p in tg.exterior.coords][:-1])
    slab(
        m,
        side,
        lambda uv: np.stack([np.full(len(uv), w - 0.10), uv[:, 1], uv[:, 0]], 1),
        0.07,
        matword(GRN[0]),
        GRN[1],
        bv(0.012),
        back=True,
        seg=sg_,
    )
    E = Mesh()
    slab(
        E,
        side,
        lambda uv: np.stack([np.full(len(uv), w - 0.10), uv[:, 1], uv[:, 0]], 1),
        0.07,
        matword(GRN[0]),
        GRN[1],
        bv(0.012),
        back=True,
        seg=sg_,
    )
    m.extend(E, mirror=True)
    p = np.array(tg.exterior.coords)[:-1]
    for i in range(len(p) - 1):  # shell between the two side plates, dark inside the loading hopper
        a, b = p[i], p[i + 1]
        dark = 5 <= i <= 9
        n = np.array([0, (b - a)[0], -(b - a)[1]])
        n = -n if n[1] * ((a + b)[1] / 2 - 2.0) + n[2] * ((a + b)[0] / 2 - 8.4) < 0 and not dark else n
        x = w - 0.13
        plate(
            m,
            [(-x, a[1], a[0]), (x, a[1], a[0]), (x, b[1], b[0]), (-x, b[1], b[0])],
            n if not dark else (0, 0.4, 1),
            matword('STEEL') if dark else matword(GRN[0]),
            (70, 66, 60) if dark else GRN[1],
            ao=0.45 if dark else 1,
        )
    if lod < 2:
        for sg in (-1, 1):  # lift cylinders, hazard plates, beacons, grab rails and rider steps
            sweep(
                m,
                np.array([(sg * (w - 0.03), 2.95, 7.95), (sg * (w - 0.03), 2.1, 8.75)]),
                circle(0.045, 8 if lod == 0 else 4),
                matword('BLACK'),
                (44, 45, 46),
            )
            sweep(
                m,
                np.array([(sg * (w - 0.03), 2.1, 8.75), (sg * (w - 0.03), 1.62, 9.22)]),
                circle(0.026, 6 if lod == 0 else 4),
                matword('CHROME'),
                (190, 192, 195),
            )
            rbox(m, (sg * (w - 0.22), 0.62, 9.55), (0.17, 0.02, 0.16), matword('STEP'), (90, 91, 92), 0)
            lod == 0 and sweep(
                m,
                np.array(
                    [
                        (sg * (w - 0.02), 1.75, 9.50),
                        (sg * (w + 0.05), 1.78, 9.50),
                        (sg * (w + 0.05), 2.55, 9.22),
                        (sg * (w - 0.02), 2.58, 9.20),
                    ]
                ),
                circle(0.013, 5),
                matword('BLACK'),
                (232, 178, 28),
                up=(0, 0, 1),
            )
        for i in range(12):
            x = -w + 0.15 + (i + 0.5) * (2 * w - 0.3) / 12
            plate(
                m,
                [(x - 0.1, 0.74, 9.632), (x + 0.02, 0.74, 9.632), (x + 0.1, 0.98, 9.632), (x - 0.02, 0.98, 9.632)],
                (0, 0, 1),
                matword('PAINT3'),
                (236, 178, 20) if i % 2 else (26, 26, 27),
            )
        for sg in (-1, 1):
            lathe(
                m,
                [(0.075, 0), (0.070, 0.10), (0.045, 0.14), (0, 0.145)],
                10 if lod == 0 else 6,
                matword('LAMP', 'EMERG'),
                (240, 140, 30),
                c=(sg * (w - 0.25), y1 + 0.02, 8.3),
                axis=(0, 1, 0),
            )
            lathe(
                m,
                [(0.06, 0), (0.055, 0.08), (0.035, 0.11), (0, 0.115)],
                10 if lod == 0 else 6,
                matword('LAMP', 'EMERG'),
                (240, 140, 30),
                c=(sg * 0.7, 2.92, 0.75),
                axis=(0, 1, 0),
            )
    if lod == 0:
        for sg in (-1, 1):  # lettering on a flat board across the ribs
            x = sg * (w + 0.060)
            slab(
                m,
                Polygon(rrect(1.66, 0.46, 0.05, 3) + [-sg * 5.0, 2.28]),
                lambda uv, x=x, sg=sg: np.stack([np.full(len(uv), x), uv[:, 1], -sg * uv[:, 0]], 1),
                0.07,
                matword(GRN[0]),
                (240, 241, 240),
                0.008,
            )
            pl = Plane((x, 0, 0), (0, 0, -sg), (0, 1, 0), (sg, 0, 0))
            C.word(m, pl, -sg * 5.0, 2.45, 0.48, 'city', (28, 60, 120))
            C.word(m, pl, -sg * 5.0, 2.05, 0.27, 'waste', (28, 60, 120))
        rbox(m, (0, 2.98, 2.17), (0.95, 0.10, 0.11), K, (60, 61, 62), 0.02)
        rbox(m, (0.55, 2.2, 2.17), (0.16, 0.75, 0.12), K, (52, 53, 54), 0.03)
        lathe(
            m,
            [(0.07, -1.1), (0.07, 0.95), (0.062, 0.95), (0.06, 0.8)],
            12,
            matword('CHROME'),
            (150, 152, 155),
            c=(-0.72, 2.2, 2.17),
            axis=(0, 1, 0),
        )
    _ladder(m, 1.7, 8.0, 0.92, lod, 0.42)
    rbox(m, (0, y0 - 0.03, (s0 + s1) / 2), (w - 0.1, 0.03, (s1 - s0) / 2), matword('UNDER'), (28, 28, 29), 0)
    [
        rbox(
            m,
            (sg * 0.98, 0.72, 3.75),
            (0.20, 0.26, 0.60),
            K if sg < 0 else matword('ALU'),
            (30, 30, 31) if sg < 0 else (150, 152, 155),
            bv(0.05),
        )
        for sg in (-1, 1)
    ]
    [rbox(m, (sg * 1.02, 0.50, 7.88), (0.25, 0.30, 0.008), matword('RUBBER'), (18, 18, 19), 0) for sg in (-1, 1)]
    _taillights(m, C, 1.08, 0.88, 9.63)
    lod < 2 and pt.number_plate(m, (0.0, 0.66, 9.62), (0, 0, 1), lod=lod)
    C.axle(m, ax[0], d['tf'], d['r'], d['tw'], 1, STEEL, 0.64, lip=0.03)
    [
        C.axle(m, s, d['tr'], d['r'], d['tw'], 3 + 2 * i, {**STEEL, 'dish': 0.07}, 0.5, dual=0.33, well=False)
        for i, s in enumerate(ax[1:])
    ]
    return [m], C.info


def ambulance(lod):
    """box on the cab of the cargo van: everything of the van behind the doors is cut away"""
    d = SPECS['ambulance']
    L = d['L']
    base = Coach.bodies.get('cargovan') or Coach.bodies.setdefault(
        'cargovan', CarBody('cargovan', cars.CARS['cargovan'])
    )
    van = Car(base, lod)
    src = van.run()
    m = Mesh()
    bv = lambda v: v if lod == 0 else 0
    C = van
    for g, parts_ in src.g.items():
        m.g[g] = [q for q in (clip(p, p[0][:, 2] - 2.39) for p in parts_) if len(q[6])]
    C.m = m
    s0, s1, w, y0, y1 = 2.38, L - 0.16, d['W'] / 2, 0.52, d['H']
    sc, hs, yc, hy = (s0 + s1) / 2, (s1 - s0) / 2, (y0 + y1) / 2, (y1 - y0) / 2
    W_, BLUE = ('PAINT', (255, 255, 255)), (24, 62, 156)
    ra = d['fo'] + d['wb']
    side = Polygon(rrect(hs, hy, 0.10, 4) + [sc, yc]).difference(Polygon(circle(0.47, 28) + [ra, 0.40])).buffer(0)
    for sg in (-1, 1):
        to3 = lambda uv, sg=sg: np.stack([np.full(len(uv), sg * w), uv[:, 1], -sg * uv[:, 0]], 1)
        f = lambda pg, sg=sg: shapely.affinity.scale(pg, -sg, 1, origin=(0, 0))
        slab(m, f(side), to3, w, matword(W_[0]), W_[1], bv(0.035), seg=(0.5, 2, 9)[lod])
        pl = Plane((sg * w, 0, 0), (0, 0, -sg), (0, 1, 0), (sg, 0, 0))
        on = lambda pg, mc, o, sg=sg: slab(
            m, f(pg), lambda uv: to3(uv) + [sg * o, 0, 0], 0.012, matword(mc[0]), mc[1], 0
        )
        tri = Polygon([(s0 + 0.10, 0.60), (s0 + 1.05, 2.42), (s0 + 1.22, 2.42), (s1 - 0.15, 0.60)]).intersection(
            side.buffer(-0.03)
        )
        on(tri, ('PAINT2', BLUE), (0.003, 0.006, 0.010)[lod])
        hub = Point(ra, 0.40)
        lathe(
            m,
            [(0.468, w - 0.012), (0.468, 0.54)],
            (14, 8, 5)[lod],
            matword('UNDER'),
            (15, 15, 15),
            c=(0, 0.40, ra),
            axis=(sg, 0, 0),
            phase=-0.1,
            arc=np.pi + 0.2,
            ao=0.6,
        )
        lod < 2 and on(
            hub.buffer(0.535).difference(hub.buffer(0.465)).intersection(box(0, 0.53, 99, 9)),
            ('BLACK', (22, 22, 23)),
            0.012,
        )  # wheel well and its black rubber fender
        if lod:
            continue
        ring = lambda pg: pg.buffer(0.004).difference(pg.buffer(-0.003))
        dr = fillet(box(s0 + 0.28, 0.62, s0 + 1.08, 2.52), 0.05)
        doors = (
            [dr]
            if sg > 0
            else [
                fillet(box(a, 0.62, b, t), 0.04)
                for a, b, t in ((s0 + 0.15, s0 + 0.85, 2.5), (s0 + 0.95, s0 + 1.75, 1.55), (s0 + 3.0, s0 + 3.85, 1.9))
            ]
        )
        for g in doors:
            on(ring(g), ('BLACK', (8, 8, 9)), 0.005)
            cx = g.bounds[2] - 0.10
            cy = (g.bounds[1] + g.bounds[3]) / 2
            rbox(m, (sg * (w + 0.010), cy, cx), (0.012, 0.055, 0.040), matword('CHROME'), (150, 152, 155), 0.006)
        if sg > 0:
            g = fillet(box(s0 + 0.48, 1.62, s0 + 0.88, 2.28), 0.05)
            on(g, ('GLASSOPAQUE', (14, 16, 18)), 0.006)
            on(g.buffer(0.02).difference(g.buffer(-0.002)), ('RUBBER', (14, 14, 15)), 0.009)
        g = fillet(box(s0 + 1.62, 2.02, s0 + 2.32, 2.36), 0.04)
        on(g, ('GLASSOPAQUE', (14, 16, 18)), 0.006)
        on(g.buffer(0.02).difference(g.buffer(-0.002)), ('RUBBER', (14, 14, 15)), 0.009)
        C.word(m, pl, -sg * (s0 + 3.24), 2.17, 0.22, 'ambulance', BLUE, off=0.005)
        C.word(m, pl, -sg * (s0 + 1.62), 1.10, 0.26, 'paramedic', (242, 243, 242), off=0.005)
        C.number(m, pl, -sg * (s1 - 0.42), 1.84, 0.13, BLUE, n=3, off=0.005)
        for s, col, ch in (
            (s0 + 0.35, (222, 26, 20), 'EMERG'),
            (s0 + 1.55, (225, 227, 230), 'NONE'),
            (s0 + 2.85, (225, 227, 230), 'NONE'),
            (s1 - 0.30, (222, 26, 20), 'EMERG'),
        ):
            rbox(m, (sg * (w + 0.014), 2.665, s), (0.018, 0.055, 0.10), matword('CHROME'), (180, 182, 186), 0.006)
            rbox(m, (sg * (w + 0.026), 2.665, s), (0.010, 0.042, 0.086), matword('LAMP', ch), col, 0.004)
        rbox(m, (sg * (w + 0.010), 2.76, sc), (0.014, 0.010, hs - 0.12), matword('ALU'), (190, 192, 195), 0.003)
        [
            rbox(
                m,
                (sg * (w + 0.008), 0.60, (p + q) / 2),
                (0.012, 0.05, (q - p) / 2),
                matword('ALU'),
                (150, 152, 155),
                0.004,
            )
            for p, q in ((s0 + 0.10, ra - 0.50), (ra + 0.50, s1 - 0.10))
        ]
    rbox(m, (0, 0.66, ra), (0.54, 0.35, 0.50), matword('UNDER'), (15, 15, 15), 0)  # between the rear wheels
    for i, x in enumerate(np.linspace(-0.88, 0.88, 7)):
        (lod == 0 or i % 3 == 0) and (
            rbox(m, (x, 2.64, s0 + 0.004), (0.115, 0.058, 0.02), matword('CHROME'), (170, 172, 176), bv(0.006)),
            rbox(
                m,
                (x, 2.64, s0 - 0.012),
                (0.100, 0.044, 0.012),
                matword('LAMP', 'EMERG'),
                (228, 26, 20) if i in (0, 2, 4, 6) else (232, 236, 240),
                bv(0.004),
            ),
        )
    # rear: two doors with windows, lamps, step bumper
    z = s1 + 0.001
    back = Plane((0, 0, z), (1, 0, 0), (0, 1, 0), (0, 0, 1))
    bk = lambda pg, mc, o: slab(
        m, pg, lambda uv: np.stack([uv[:, 0], uv[:, 1], np.full(len(uv), z + o)], 1), 0.012, matword(mc[0]), mc[1], 0
    )
    if lod < 2:
        for sg in (-1, 1):
            g = fillet(Polygon([(sg * 0.02, 0.62), (sg * 0.02, 2.48), (sg * 0.80, 2.48), (sg * 0.80, 0.62)]), 0.04)
            lod == 0 and bk(g.buffer(0.004).difference(g.buffer(-0.003)), ('BLACK', (8, 8, 9)), 0.002)
            wn = fillet(Polygon([(sg * 0.14, 1.62), (sg * 0.14, 2.28), (sg * 0.66, 2.28), (sg * 0.66, 1.62)]), 0.05)
            bk(wn, ('GLASSOPAQUE', (14, 16, 18)), 0.004)
            for y, ch, col in (
                (2.62, 'EMERG', (228, 26, 20)),
                (1.95, 'EMERG', (228, 26, 20)),
                (1.62, 'INDR' if sg > 0 else 'INDL', (230, 124, 30)),
            ):
                rbox(m, (sg * 0.97, y, z + 0.012), (0.10, 0.045, 0.012), matword('LAMP', ch), col, bv(0.004))
        for i in range(10):
            x = -1.0 + (i + 0.5) * 0.2
            plate(
                m,
                [(x - 0.1, 0.66, z + 0.004), (x, 0.66, z + 0.004), (x + 0.1, 1.10, z + 0.004), (x, 1.10, z + 0.004)],
                (0, 0, 1),
                matword('PAINT3'),
                (214, 30, 28) if i % 2 else (236, 200, 30),
            )
        C.word(m, back, 0, 1.36, 0.30, 'ambulance', BLUE, off=0.003)
    rbox(m, (0, 0.52, s1 + 0.08), (1.08, 0.045, 0.10), matword('STEP'), (130, 132, 134), bv(0.012))
    C.info = {k: v for k, v in C.info.items() if k in ('head', 'wipers')}
    _taillights(m, C, 0.98, 0.74, z + 0.012, w=0.05, gap=0.115, order=('TAIL', 'BRAKE', 'REVERSE'))
    lod < 2 and pt.number_plate(m, (-0.45, 0.74, z + 0.02), (0, 0, 1), lod=lod)
    _ladder(m, 2.2, s1 - 0.1, 0.52, lod)
    rbox(m, (0, 0.50, sc), (w - 0.1, 0.03, hs - 0.05), matword('UNDER'), (24, 24, 25), 0)
    for i, sg in enumerate((-1, 1)):
        pt.wheel(
            m,
            (sg * 0.95, d['r'], ra),
            d['r'],
            d['tw'],
            sg,
            3 + i,
            {**cars.CARS['cargovan']['wheel'], 'dish': 0.05},
            lod,
            dual=0.27,
        )
    return [m], C.info
