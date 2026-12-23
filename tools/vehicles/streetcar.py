"""Low-floor articulated streetcar: 30.2 m, five modules, bogies under 1, 3 and 5, doors on the right only, one cab. Measures taken from photographs
(docs/modules/vehicles.md): bands, panel joints and module lengths by projective fit along the roof, belt and skirt lines."""

import numpy as np
from core import *
from carbody import SPECS
from carbuild import both, poly, flank
from coach import Coach, INK, LIT, RED, RUBBER, WHITE
import parts as pt

SKIRT, BELT, SILL, HEAD, EDGE = 0.20, 0.865, 1.215, 2.81, 3.20  # heights of the colour bands above the rail
FLOOR, CEIL, XR = 0.36, 2.93, 0.92  # saloon floor and ceiling, half width of the flat roof
HALF = 0.30  # half length of a bellows
S1, S2 = 2.46, 0.85  # where the flat side ends at the front and before the tail
TAN, GREY, DARK = (212, 172, 40), (150, 152, 154), (52, 53, 56)
BODY = dict(
    res=0.03,
    y0=0.20,
    axis=(0.55, 2.7),
    edge=0.08,
    crown_p=2.4,
    rF=0.40,
    rR=0.30,
    rT=[(0, 0.30), (2, 0.20), (28, 0.20), (30.2, 0.26)],
    plan=[
        (0, 1.10),
        (0.5, 1.17),
        (1.2, 1.245),
        (2.2, 1.268),
        (4, 1.27),
        (26, 1.27),
        (28.4, 1.268),
        (29.4, 1.24),
        (30.2, 1.18),
    ],
    belt=[(0.1, 3.4), (30.2, 3.4)],
    sect={
        1: [(0, 0.070), (0.1, 0.030), (0.22, 0), (0.34, 0), (0.55, 0.018), (0.80, 0.055), (0.92, 0.095), (1, 0.15)],
        29: [(0, 0.070), (0.1, 0.030), (0.22, 0), (0.34, 0), (0.55, 0.018), (0.80, 0.055), (0.92, 0.095), (1, 0.15)],
    },
    shoulder=[(0, 3.02), (0.5, 3.20), (1.2, 3.36), (2.4, 3.42), (28.4, 3.42), (29.4, 3.38), (30.2, 3.25)],
    centre=[(0, 3.12), (0.5, 3.32), (1.2, 3.48), (2.4, 3.53), (28.4, 3.53), (29.4, 3.50), (30.2, 3.38)],
    nose=[
        (0.1, 0.12),
        (0.2, 0.09),
        (0.33, 0.05),
        (0.68, 0.01),
        (0.93, 0.02),
        (1.2, 0.05),
        (1.7, 0.13),
        (2.3, 0.24),
        (2.9, 0.38),
        (3.1, 0.47),
        (3.3, 0.66),
        (3.5, 1.0),
    ],
    tail=[
        (0.1, 0.12),
        (0.2, 0.08),
        (0.5, 0.03),
        (0.9, 0.01),
        (1.2, 0.02),
        (2.0, 0.07),
        (2.9, 0.16),
        (3.1, 0.22),
        (3.3, 0.36),
        (3.5, 0.7),
    ],
    nose_bow=(0.24, 0.10),
    tail_bow=(0.14, 0.06),
)
Q = (
    Quality(0.003, 0.12, 0.60, True, 0.0015, 0.9, 6, 0.0018, None),
    Quality(0.012, 0.26, 1.6, False, 0.012, 2.0, 4, 0.010, None),
    Quality(0.05, 0.7, 3.2, False, 0.05, 4.0, 2, 0.05, None),
)
QE = Quality(0.003, 0.11, 0.20, True, 0.0015, 0.30, 6, 0.0016, None)
QW = Quality(
    0.003, 0.11, 0.12, True, 0.0015, 0.125, 0, 0.0016, None
)  # large bent panes: an even lattice without extra points, or the reflections would wobble
ROWS = [  # per module: panel joints; right wall doors (from, to, leaves); windows left; windows right; hopper windows
    dict(
        joints=(S1, 3.92, 5.42),
        doors=[(2.52, 3.50, 1)],
        left=[(2.60, 3.84), (4.04, 5.34), (5.50, 7.42)],
        right=[(3.98, 5.34), (5.50, 7.42)],
        hop=(1, 2),
    ),
    dict(
        joints=(9.65, 11.45),
        doors=[(9.72, 11.38, 2)],
        left=[(8.42, 9.55), (9.77, 11.33), (11.57, 12.78)],
        right=[(8.42, 9.55), (11.57, 12.78)],
        hop=(0, 2),
    ),
    dict(
        joints=(15.90,),
        doors=[],
        left=[(13.72, 15.80), (16.02, 18.08)],
        right=[(13.72, 15.80), (16.02, 18.08)],
        hop=(0, 1),
    ),
    dict(
        joints=(20.35, 22.15),
        doors=[(20.42, 22.08, 2)],
        left=[(19.02, 20.25), (20.47, 22.03), (22.27, 23.38)],
        right=[(19.02, 20.25), (22.27, 23.38)],
        hop=(0, 2),
    ),
    dict(
        joints=(26.20, 28.18),
        doors=[(28.24, 29.16, 1)],
        left=[(24.32, 26.10), (26.32, 28.08), (28.30, 29.12)],
        right=[(24.32, 26.10), (26.32, 28.08)],
        hop=(0, 1),
    ),
]


def streetcar(lod):
    d = SPECS['streetcar']
    C = Coach('streetcar', BODY, lod, Q)
    L = d['L']
    c = [0, *d['hinges'], L]
    out = []
    C.info = dict(parts=[], head=[[0.60, 1.07, 0.10]], tail=[[0.80, 1.06, L]])
    for k, (a, b) in enumerate(zip(c[:-1], c[1:])):
        m = Mesh()
        s0, s1 = a + (HALF if k else S1), b - (HALF if k < 4 else S2)
        _walls(C, m, k, s0, s1)
        _roof(C, m, k, s0, s1)
        _under(C, m, k, a + HALF * (k > 0), b - HALF * (k < 4), d)
        if k == 0:
            _front(C, m)
        if k == 4:
            _rear(C, m, L)
        if k < 4:
            C.bellows(m, b - HALF, b + HALF, 8)
        if lod == 0:
            _saloon(C, m, k, a, b)
        hole = fillet(box(-0.68, FLOOR - 0.02, 0.68, 2.42), 0.12)
        k and C.cap_end(m, a + HALF, -1, hole)
        k < 4 and C.cap_end(m, b - HALF, 1, hole)
        zc = (a + b) / 2
        t = [[0.0] * 4 for _ in range(8)]
        for i, (p, q, n) in enumerate(ROWS[k]['doors']):
            t[i] = [0.09, 0, (q - p) / n * 0.96, 0]
        if k == 1:
            z = PZ - zc
            t[5], t[6], t[7] = [0, 3.62, z - 1.55 - 1.72, 0], [0, 3.62, z, 0], [0, 3.62, z - 1.55, 0]
        C.info['parts'].append(t)
        out.append(m)
    return out, C.info


PZ = 11.9  # pantograph pivot, metres from the front


STYLE = dict(
    bands=[(SKIRT, BELT, RED), (BELT, SILL, WHITE), (HEAD, EDGE, WHITE)],
    glass=(SILL, HEAD),
    door=(0.29, 2.84),
    line=(FLOOR, 2.90),
    roof=(EDGE, XR, RED),
)


def _walls(C, m, k, a, b):
    """both sides between the ends: skirt, white band, glazing, white band, red roof edge"""
    lod, sd = C.lod, C.b.side
    bog = {0: 5.35, 2: 15.95, 4: 26.5}.get(k)
    for right, E in C.walls(m, a, b, STYLE, ROWS[k], 29.24 if k == 4 else None):
        for p, q, n in (
            ROWS[k]['doors'] if right and lod == 0 else ()
        ):  # door camera, red light strips that glow while the doors are open
            P, N = sd.lift([[(p + q) / 2, 3.0]])
            lathe(
                E,
                [(0.075, -0.01), (0.075, 0.03), (0.055, 0.075), (0.025, 0.095), (0, 0.10)],
                10,
                matword('BLACK'),
                (226, 227, 226),
                c=P[0],
                axis=N[0],
            )
            [
                C.strip(E, sd, [(s, 0.50), (s, 2.60)], 0.006, 'NONE', (224, 30, 24), var=1)
                for s in (p - 0.011, q + 0.011)
            ]
        C.marker(E, a + 0.12, 1.05)
        C.marker(E, b - 0.12, 1.05)
        if bog and lod < 2:  # hinged cover over the bogie: flush at the top, standing out at the bottom

            def lean(P):
                t = np.clip((0.52 - P[:, 1]) / 0.28 + 1, 0, 2) / 2
                return P * [1, 1, 0.98] + np.stack([0.030 * t, 0 * t, 0.05 * np.sign(P[:, 2]) * (1 - t)], 1)

            rbox(
                E,
                (float(sd.lift([[bog, 0.55]])[0][0, 0]) + 0.008, 0.515, bog + 0.05),
                (0.045, 0.275, 1.50),
                matword('PAINT'),
                (255, 255, 255),
                0.012 if lod == 0 else 0,
                taper=lean,
            )
        if k == 0:
            C.number(E, sd, 2.18, 1.085, 0.15, (18, 18, 19), mir=not right)
        if k in (2, 3):
            C.number(E, sd, b - 0.55, 1.10, 0.11, (18, 18, 19), mir=not right)


def _roof(C, m, k, a, b):
    lod, top = C.lod, C.b.top
    x = XR
    C.flat(
        m,
        top,
        box(a if k else 1.55, -x, b if k < 4 else C.L - 1.45, x)
        if k not in (0, 4)
        else flank(
            poly(
                [(a if k else 1.42, 0), (1.50, 0.45), (1.85, 0.86), (S1, x), (b, x), (b, 0)]
                if k == 0
                else [(a, 0), (a, x), (b, x), (C.L - 1.35, 0.72), (C.L - 1.20, 0.35), (C.L - 1.15, 0)]
            )
        ),
        RED if k in (0, 4) else ('BLACK', (120, 122, 124)),
    )
    if lod == 2:
        return
    B = lambda s0, s1, w, h, col=(158, 161, 163), bev=0.03, y=3.50, mat='BLACK': rbox(
        m, (0, y + h / 2, (s0 + s1) / 2), (w, h / 2, (s1 - s0) / 2), matword(mat), col, bev if lod == 0 else 0
    )
    slope = lambda P: P * np.where(P[:, 1:2] > 0, [0.94, 1, 0.97], [1, 1, 1])
    if k == 0:  # light fairing behind the cab with antennas on it
        rbox(
            m,
            (0, 3.575, 3.05),
            (0.80, 0.085, 1.75),
            matword('BLACK'),
            (176, 179, 180),
            0.02 if lod == 0 else 0,
            taper=slope,
        )
        rbox(
            m,
            (0, 3.60, 6.2),
            (0.78, 0.13, 1.15),
            matword('BLACK'),
            (110, 112, 114),
            0.03 if lod == 0 else 0,
            taper=slope,
        )
        if lod == 0:
            for x_, s, r in ((-0.42, 1.75, 0.055), (0.05, 1.95, 0.035), (0.40, 1.70, 0.06), (0.62, 2.35, 0.045)):
                lathe(
                    m,
                    [(r, 0), (r * 0.95, 0.045), (r * 0.55, 0.075), (0, 0.08)],
                    9,
                    matword('BLACK'),
                    (214, 215, 214),
                    c=(x_, 3.655, s),
                    axis=(0, 1, 0),
                )
    if k == 1:
        B(8.45, 10.4, 0.78, 0.20, (96, 98, 101))
        _pantograph(C, m)
    if k == 2:
        B(13.8, 16.4, 0.80, 0.27)
        B(16.7, 18.1, 0.74, 0.20, (92, 94, 97))
    if k == 3:
        B(19.0, 21.3, 0.80, 0.25, (120, 122, 125))
        B(21.7, 23.4, 0.70, 0.16, (84, 86, 89))
    if k == 4:
        B(24.3, 26.6, 0.80, 0.27)
        B(26.9, 28.3, 0.72, 0.18, (110, 112, 114))
    if lod == 0:
        for x_ in (-0.86, 0.86):
            sweep(
                m,
                np.array([(x_, 3.505, a + 0.1), (x_, 3.505, b - 0.1 if k < 4 else 28.6)]),
                rrect(0.018, 0.022, 0.006, 1),
                matword('BLACK'),
                (60, 61, 63),
            )  # cable ducts along the edge
        if k in (2, 4):
            s = {2: 15.1, 4: 25.45}[k]
            for dz in (-0.62, 0.62):
                lathe(
                    m,
                    [(0.36, 0), (0.36, 0.02), (0.30, 0.03), (0, 0.03)],
                    18,
                    matword('GRILLE', var=2),
                    (60, 61, 63),
                    c=(0, 3.77, s + dz),
                    axis=(0, 1, 0),
                )


def _pantograph(C, m):
    """single-arm current collector, authored flat with both arms pointing forward; the shader folds it to the height of the wire"""
    lod = C.lod
    z, y = PZ, 3.62
    st, col = 'STEEL', (74, 76, 79)
    lo, up, bw = (matword(st, anim=a) for a in ('PANTOLOW', 'PANTOUP', 'PANTOBOW'))
    n = 6 if lod == 0 else 4
    for x in (-0.42, 0.42):
        rbox(m, (x, 3.535, z - 0.25), (0.03, 0.025, 0.80), matword(st), col, 0.006 if lod == 0 else 0)
        for s in (-0.9, 0.4):
            lathe(
                m,
                [(0.05, -0.14), (0.05, -0.02), (0.065, -0.01), (0.05, 0.0), (0.03, 0.01), (0, 0.01)],
                n + 2,
                matword('BLACK'),
                (118, 62, 46),
                c=(x, 3.55, z + s),
                axis=(0, 1, 0),
            )
    rbox(m, (0, y, z), (0.44, 0.045, 0.05), matword(st), col, 0.012 if lod == 0 else 0)
    sweep(m, np.array([(0, y, z), (0, y, z - 1.55)]), circle(0.042, n), lo, (150, 152, 154), scale=[1.15, 0.8])
    sweep(m, np.array([(0.10, y - 0.07, z + 0.02), (0.05, y - 0.05, z - 1.50)]), circle(0.016, n - 2), lo, col)
    e = z - 1.55
    lathe(m, [(0.055, -0.07), (0.055, 0.07), (0, 0.07)], n + 2, lo, col, c=(0, y, e), axis=(1, 0, 0))
    f = e - 1.72
    for sx in (-1, 1):
        sweep(
            m,
            np.array([(sx * 0.02, y, e), (sx * 0.22, y, e - 1.0), (sx * 0.30, y, f)]),
            circle(0.022, n - 1),
            up,
            (150, 152, 154),
        )
    sweep(m, np.array([(-0.28, y, e - 1.0), (0.28, y, e - 1.0)]), circle(0.014, n - 2), up, col)
    for dz in (-0.17, 0.17):  # two carbon strips on a frame with down-turned horns
        x = np.array([-0.86, -0.76, -0.62, -0.50, 0.50, 0.62, 0.76, 0.86])
        h = np.array([-0.20, -0.09, 0.02, 0.055, 0.055, 0.02, -0.09, -0.20])
        sweep(m, np.stack([x, y + 0.04 + h, np.full(8, f + dz)], 1), circle(0.013, n - 2), bw, col, up=(0, 0, 1))
        rbox(m, (0, y + 0.105, f + dz), (0.52, 0.015, 0.022), bw, (34, 34, 35), 0.004 if lod == 0 else 0)
    for sx in (-0.40, 0.40):
        rbox(m, (sx, y + 0.06, f), (0.014, 0.018, 0.18), bw, col, 0)
    rbox(m, (0, y + 0.02, f), (0.40, 0.018, 0.018), bw, col, 0)


def _under(C, m, k, a, b, d):
    lod = C.lod
    mt = matword('UNDER')
    w = 1.20
    plate(
        m,
        [
            (-w, 0.25, a + (0.5 if k == 0 else 0)),
            (w, 0.25, a + (0.5 if k == 0 else 0)),
            (w, 0.25, b - (0.35 if k == 4 else 0)),
            (-w, 0.25, b - (0.35 if k == 4 else 0)),
        ],
        (0, -1, 0),
        mt,
        (16, 16, 17),
        ao=0.6,
    )
    if k % 2:
        return
    s = d['bogies'][k // 2]
    if lod < 2:
        rbox(m, (0, 0.20, s), (0.62, 0.09, 1.35), mt, (20, 20, 21), 0)
    for i, dz in enumerate((-d['wb'] / 2, d['wb'] / 2)):
        for j, sg in enumerate((-1, 1)):
            an = dict(wheel=i * 2 + j + 1, anim='ROLL')
            r = d['r']
            lathe(
                m,
                [
                    (r + 0.012, -0.07),
                    (r + 0.010, -0.03),
                    (r, -0.02),
                    (r - 0.004, 0.055),
                    (r - 0.05, 0.06),
                    (r * 0.55, 0.035),
                    (r * 0.30, 0.05),
                    (0, 0.05),
                ][0 if lod == 0 else 2 :],
                (18, 10, 6)[lod],
                matword('STEEL', **an),
                (126, 118, 110),
                c=(sg * d['tf'] / 2, r, s + dz),
                axis=(sg, 0, 0),
            )
            if lod == 0:
                for q in range(6):
                    t = q * np.pi / 3
                    rbox(
                        m,
                        (sg * (d['tf'] / 2 + 0.05), r + np.sin(t) * 0.13, s + dz + np.cos(t) * 0.13),
                        (0.012, 0.02, 0.02),
                        matword('STEEL', **an),
                        (58, 54, 50),
                        0.004,
                    )


def _front(C, m):
    """cab end, drawn on the upright chart around the nose"""
    b, lod = C.b, C.lod
    n0, sd = b.nose0, b.side
    q = QE if lod == 0 else C.q
    F = lambda pts: C.line(pts, 'f')
    Hf = Mesh()
    ys = np.linspace(SKIRT - 0.06, 3.3, 14)
    corner = b.move(sd, np.stack([np.full(14, S1), ys], 1), n0)
    zone = poly(np.concatenate([corner, [[0, 3.3], [0, SKIRT - 0.06]]]))
    wave = F(
        [
            (S1, BELT, 's'),
            (2.15, 0.775, 's'),
            (1.80, 0.565, 's'),
            (1.45, 0.400, 's'),
            (1.05, 0.335, 's'),
            (0.85, 0.325),
            (0.45, 0.325),
            (0, 0.325),
        ]
    )
    under = poly(np.concatenate([wave, [[0, -1], [corner[0, 0] + 0.3, -1]]]))
    wb = F([(0, 1.205), (0.5, 1.205), (0.85, 1.205), (0.84, 1.205, 's')])
    ws = F([(0.84, 1.205, 's'), (0.97, 1.70, 's'), (1.16, 2.30, 's'), (1.37, 2.80, 's')])
    wt = F([(1.37, 2.80, 's'), (1.0, 2.865), (0.6, 2.915), (0, 2.935)])
    W = poly(np.concatenate([wb, ws[1:], wt[1:]]))
    arch = F(
        [
            (S1, EDGE, 's'),
            (2.20, 3.185, 's'),
            (1.95, 3.12, 's'),
            (1.70, 3.00, 's'),
            (1.50, 2.875, 's'),
            (1.37, 2.80, 's'),
        ]
    )
    CW = poly(
        C.line(
            [
                (1.01, 1.26, 'sc'),
                (1.15, 1.75, 's'),
                (1.34, 2.30, 's'),
                (1.54, 2.64, 's'),
                (1.80, 2.79, 's'),
                (2.10, HEAD, 's'),
                (S1, HEAD, 'sc'),
                (S1, 1.26, 'sc'),
            ]
            + [],
            'f',
        )
    )
    lampz = poly(
        np.concatenate(
            [
                F([(0, 0.915), (0.5, 0.915), (0.85, 0.915), (0.80, 0.915, 's')]),
                F([(0.80, 0.915, 's'), (0.80, 1.205, 's')])[1:],
                [[0, 1.205]],
            ]
        )
    )
    bar = poly(
        np.concatenate(
            [
                F([(0, 0.675), (0.5, 0.675), (0.85, 0.675), (0.93, 0.675, 's')]),
                F([(0.93, 0.675, 's'), (0.93, 0.90, 's')])[1:],
                F([(0.93, 0.90, 's'), (0.85, 0.90), (0.5, 0.90), (0, 0.90)])[1:],
            ]
        )
    )
    above = poly(np.concatenate([arch, wt, [[0, 9], [9, 9]]]))
    white = both(zone).difference(both(unary_union([under, W, CW, lampz, bar, above])))
    red = zone.intersection(under).intersection(box(-1, SKIRT, 9, 9))
    lamps = [(0.545, 1.075, 0.058, 'LOW'), (0.735, 1.072, 0.056, 'HIGH')]
    uv = lambda x, y: C.wrap([(x, y)], 'f')[0][:2]
    holes = [Point(uv(x, y)).buffer(r * 1.02, quad_segs=5) for x, y, r, _ in lamps]
    rows = np.stack([v.ravel() for v in np.meshgrid(np.arange(-1.5, 1.55, 0.1), (0.64, 0.60, 0.54, 0.46, 0.40))], 1)
    C.flat(m, n0, white, WHITE, q=q, seeds=rows if lod == 0 else None)
    C.flat(m, n0, both(red), RED, q=q)
    C.flat(m, n0, both(lampz.difference(unary_union(holes)) if lod == 0 else lampz), RED, q=q, off=0.004)
    side = lambda P, uv_: (np.full(len(P), 0.055), np.full(len(P), 0.004))
    panel(m, n0, both(bar), q, matword('PAINT'), (255, 255, 255), offset=0.050, edge=side if lod == 0 else None)
    lod == 0 and C.flat(m, n0, both(bar), RUBBER, q=C.q, off=-0.004)
    if lod == 0:
        pg = both(W)
        panel(m, n0, pg.difference(pg.buffer(-0.030)), q, matword('GLOSSBLACK'), (14, 14, 15), offset=0)
        C.pane(m, n0, pg.buffer(-0.030), off=-0.003, q=QW)
        l = F([(0.80, 1.21), (0.788, 2.0), (0.768, 2.87)])
        [
            C.flat(m, n0, LineString(l * [k, 1]).buffer(0.010, cap_style='flat'), INK, q=q, off=0.0015) for k in (1, -1)
        ]  # black seams of the bent side panes
        C.flat(Hf, n0, CW.difference(CW.buffer(-0.04)), INK, q=q)
        C.pane(Hf, n0, CW.buffer(-0.04), q=QW)
        hp = CW.buffer(-0.04).intersection(box(-1, 1.2, 9, 1.60))
        C.flat(Hf, n0, hp.difference(hp.buffer(-0.022, join_style='mitre')), ('BLACK', (30, 31, 32)), q=q, off=0.003)
        l = F([(0.62, 0.325), (0.62, 0.675)])
        [
            C.flat(m, n0, LineString(l * [k, 1]).buffer(0.0035, cap_style='flat'), ('BLACK', (8, 8, 8)), q=q, off=0.001)
            for k in (1, -1)
        ]
    else:
        C.pane(m, n0, both(W), q=q)
        C.pane(Hf, n0, CW, q=q)
    for x, y, r, ch in lamps:
        P, N = b.front0.lift([[x, y]])
        P, N = P[0], N[0]
        if lod == 0:
            lathe(
                Hf,
                [(r * 1.22, 0.002), (r * 1.20, 0.010), (r * 1.02, 0.010), (r * 0.98, -0.015)],
                16,
                matword('GLOSSBLACK'),
                (18, 18, 19),
                c=P,
                axis=N,
            )
            pt.bowl(Hf, P - N * 0.004, N * 0.75 + [0, 0, -0.25], r, 0.05, 'LAMP', (214, 217, 222), ch, seg=14)
        elif lod == 1 or ch == 'LOW':
            C.lamp(Hf, P, N, r * 1.1, ch, (222, 224, 228))
    if lod < 2:
        C.strip(Hf, n0, [uv(x, 1.078) for x in np.linspace(0.20, 0.42, 5)], 0.013, 'DRL', (236, 238, 240))
        C.strip(Hf, n0, [uv(x, 1.074) for x in np.linspace(0.84, 1.02, 5)], 0.011, 'INDR', (226, 128, 36))
        P, N = b.front0.lift([[0.74, 3.09]])
        C.lamp(Hf, P[0] - N[0] * 0.004, N[0], 0.052, 'CLUSTER', (52, 64, 236), glass=(70, 90, 255), seg=12)
    # red cap and roof front, on a chart whose rays climb from an axis behind the cab
    cp = C.__dict__.setdefault('_cap', Chart(b.solid, 'nose', s0=2.2, R=1.2, tilt=0.6))
    low = b.move(n0, np.concatenate([arch, wt[1:]]), cp)
    inner = b.move(b.top, spline2([(1.42, 0), (1.50, 0.45), (1.85, 0.86), (S1, XR)]), cp)
    back = b.move(sd, np.array([[S1, 3.30], [S1, EDGE]]), cp)
    C.flat(m, cp, both(poly(np.concatenate([inner, back, low[1:]]))), RED, q=q)
    m.extend(Hf)
    m.extend(Hf, mirror=True, remap=swap_sides)
    C.number(m, b.front0, 0, 3.10, 0.20, (240, 241, 240))
    if lod == 2:
        return
    P, N = b.front0.lift([[-0.12, 2.70]])
    C.sign(m, P[0] + [0, 0, 0.11 if lod == 0 else -0.004], 1.38, (0, -0.12, -1), h=0.21)
    if lod:
        return
    # cab: desk, screens, driver on a centre seat, back wall, wiper, run number
    t = np.linspace(-1.05, 1.05, 11)
    zf = b.front0.lift(np.stack([t, np.full(11, 1.24)], 1))[0][:, 2] + 0.05
    r0 = np.stack([t, np.full(11, 1.22), zf], 1)
    r1 = np.stack([t * 0.97, np.full(11, 1.34), np.maximum(zf + 0.28, 0.62)], 1)
    r2 = np.stack([t * 0.93, np.full(11, 1.22), np.maximum(zf + 0.55, 0.98 - 0.25 * (np.abs(t) > 0.8))], 1)
    r3 = r2 * [1, 0, 1] + [0, 0.5, 0]
    for p0, p1, n in ((r0, r1, (0, 1, -0.35)), (r1, r2, (0, 1, 0.4)), (r2, r3, (0, 0.1, 1))):
        _sheet(m, p0, p1, n, matword('CABIN'), (112, 124, 134))
    for x in (-0.42, 0.10, 0.46):
        rbox(
            m,
            (x, 1.37, 1.0),
            (0.13, 0.085, 0.02),
            matword('SCREEN'),
            (60, 90, 130),
            0.008,
            R=np.array([[1, 0, 0], [0, 0.9, 0.43], [0, -0.43, 0.9]]),
        )
    pt.seat(m, (0, 0.92, 1.42), w=0.25, h=0.66, lod=0, col=(44, 46, 52))
    rbox(m, (0, 0.62, 1.68), (0.16, 0.26, 0.16), matword('CABIN'), (50, 51, 54), 0.02)
    pt.driver(m, (0, 0.92, 1.42), (0, 1.25, 1.02), 0, cloth=(120, 126, 140))
    rbox(m, (0, 1.6, S1 - 0.03), (1.14, 1.3, 0.02), matword('CABIN'), (58, 60, 64), 0)
    rbox(m, (-0.55, 1.6, S1 - 0.055), (0.34, 0.95, 0.004), matword('GLASSOPAQUE', 'CABINLIGHT'), (24, 26, 28), 0)
    rbox(m, (0, 2.94, 1.45), (1.05, 0.02, 0.95), matword('CABIN'), (120, 121, 122), 0)
    P, N = b.front0.lift([[0.66, 1.47]])
    C.sign(m, P[0] + [0, 0, 0.09], 0.17, (0, 0, -1), h=0.085, var=1)
    C.info['wipers'] = pt.wipers(
        m,
        b.front0,
        [((-0.16, 1.23), (-0.34, 1.40), (-0.86, 2.14), -1.5)],
        [(x, y) for x in np.linspace(-0.95, 0.95, 7) for y in np.linspace(1.3, 2.7, 6)],
    )
    for sg in (-1, 1):
        P, N = sd.lift([[2.27, 2.98]])
        rbox(
            m,
            P[0] * [sg, 1, 1] + N[0] * [sg, 1, 1] * 0.07,
            (0.075, 0.062, 0.095),
            matword('BLACK'),
            (228, 229, 228),
            0.035,
        )  # mirror cameras


def _sheet(m, a, b, n, mat, col):
    k = len(a)
    j = np.arange(k - 1)
    V = np.concatenate([a, b])
    T = np.concatenate([np.stack([j, j + 1, j + k], 1), np.stack([j + 1, j + 1 + k, j + k], 1)])
    n = norm(np.asarray(n, float))
    f = np.cross(V[T[0, 1]] - V[T[0, 0]], V[T[0, 2]] - V[T[0, 0]]) @ n
    m.add(V, n, T if f > 0 else T[:, ::-1], mat, col)


def _rear(C, m, L):
    b, lod = C.b, C.lod
    t0, sd = b.tail0, b.side
    q = QE if lod == 0 else C.q
    F = lambda pts: C.line(pts, 'r')
    S = L - S2
    Hr = Mesh()
    ys = np.linspace(SKIRT - 0.06, 3.3, 14)
    corner = b.move(sd, np.stack([np.full(14, S), ys], 1), t0)
    zone = poly(np.concatenate([corner, [[0, 3.3], [0, SKIRT - 0.06]]]))
    wt = F([(L - 0.44, 2.80, 's'), (0.95, 2.90), (0.6, 2.95), (0, 2.975)])
    W = poly(
        np.concatenate(
            [
                F([(0, SILL), (0.5, SILL), (0.9, SILL), (L - 0.44, SILL, 's')]),
                F([(L - 0.44, SILL, 's'), (L - 0.45, 2.0, 's'), (L - 0.44, 2.80, 's')])[1:],
                wt[1:],
            ]
        )
    )
    arch = F([(S, EDGE, 's'), (L - 0.60, 3.20, 's'), (L - 0.40, 3.195, 's'), (0.95, 3.21), (0.5, 3.235), (0, 3.245)])
    red = zone.intersection(box(-1, SKIRT, 9, 0.905))
    bar = poly(
        np.concatenate(
            [
                F([(0, 0.665), (0.5, 0.665), (0.9, 0.665), (L - 0.50, 0.665, 's')]),
                F([(L - 0.50, 0.665, 's'), (L - 0.50, 0.900, 's')])[1:],
                F([(L - 0.50, 0.900, 's'), (0.9, 0.900), (0.5, 0.900), (0, 0.900)])[1:],
            ]
        )
    )
    sidew = zone.intersection(box(-1, SILL, 9, HEAD)).intersection(
        poly(np.concatenate([F([(L - 0.60, 0.3, 's'), (L - 0.60, 3.2, 's')]), [[9, 3.2], [9, 0.3]]]))
    )
    above = poly(np.concatenate([arch, [[0, 9], [9, 9]]]))
    white = both(zone).difference(both(unary_union([red, W, sidew, above, box(-1, -1, 9, 0.905)])))
    C.flat(m, t0, white, WHITE, q=q)
    C.flat(m, t0, both(red), RED, q=q)
    panel(
        m,
        t0,
        both(bar),
        q,
        matword('PAINT'),
        (255, 255, 255),
        offset=0.040,
        edge=(lambda P, uv: (np.full(len(P), 0.045), np.full(len(P), 0.004))) if lod == 0 else None,
    )
    if lod == 0:
        w = both(W)
        panel(m, t0, w.difference(w.buffer(-0.05)), q, matword('GLOSSBLACK'), (14, 14, 15))
        C.pane(m, t0, w.buffer(-0.05), q=QW)
        C.flat(Hr, t0, sidew, INK, q=q)
        C.word(m, b.rear0, -0.62, 1.50, 0.11, 'donotpass', (236, 236, 234), off=0.003)
    else:
        C.pane(m, t0, both(W), q=q)
        C.pane(Hr, t0, sidew, q=q)
    uv = lambda x, y: C.wrap([(x, y)], 'r')[0][:2]
    for x, ch, col, r in (
        (0.80, 'TAIL', (205, 24, 18), 0.058),
        (0.80, 'BRAKE', (205, 24, 18), 0.030),
        (0.60, 'REVERSE', (150, 152, 155), 0.056),
    ):
        P, N = b.rear0.lift([[x, 1.075]])
        (lod < 2 or ch == 'TAIL') and C.lamp(
            Hr,
            P[0] + N[0] * (0.006 if ch == 'BRAKE' else 0),
            N[0],
            r,
            'TAILBRAKE' if lod == 2 else ch,
            col,
            glass=col,
            seg=14,
        )
    if lod < 2:
        C.strip(Hr, t0, [uv(x, 1.072) for x in np.linspace(0.22, 0.46, 5)], 0.013, 'BRAKE', (190, 22, 18))
        C.strip(Hr, t0, [uv(x, 1.078) for x in np.linspace(0.92, 1.08, 5)], 0.011, 'INDR', (228, 150, 40))
        P, N = b.rear0.lift([[0.74, 3.24]])
        C.lamp(Hr, P[0], N[0], 0.034, 'TAIL', (206, 26, 20), glass=(206, 26, 20), seg=10)
        P, N = b.rear0.lift([[0.05, 2.76]])
        C.sign(m, P[0] + [0, 0, -0.10 if lod == 0 else 0.004], 1.15, (0, 0.02, 1), h=0.17)
    cp = C.__dict__.setdefault('_capr', Chart(b.solid, 'tail', s0=L - 2.0, R=1.2, tilt=0.6))
    inner = b.move(
        b.top,
        spline2(
            [(L - 1.15, 0), (L - 1.20, 0.35), (L - 1.35, 0.72), (S, XR)]
            if S < L - 1.35
            else [(L - 1.15, 0), (L - 1.13, 0.35), (L - 1.05, 0.70), (S, XR)]
        ),
        cp,
    )
    back = b.move(sd, np.array([[S, 3.30], [S, EDGE]]), cp)
    C.flat(m, cp, both(poly(np.concatenate([inner, back, b.move(t0, arch, cp)[1:]]))), RED, q=q)
    m.extend(Hr)
    m.extend(Hr, mirror=True, remap=swap_sides)
    C.number(m, b.rear0, 0, 3.10, 0.165, (18, 18, 19))


def _saloon(C, m, k, a, b):
    """floor, ceiling with two rows of lamps, red seats, yellow poles, a handful of riders"""
    s0, s1 = (S1 if k == 0 else a + HALF), (b - HALF if k < 4 else b - 0.55)
    g = lambda c: (matword('CABIN', **LIT), c)
    w = 1.17
    plate(m, [(-w, FLOOR, s0), (w, FLOOR, s0), (w, FLOOR, s1), (-w, FLOOR, s1)], (0, 1, 0), *g((66, 68, 74)))
    plate(m, [(-w, CEIL, s0), (w, CEIL, s0), (w, CEIL, s1), (-w, CEIL, s1)], (0, -1, 0), *g((206, 206, 203)))
    for x in (-0.50, 0.50):
        rbox(
            m,
            (x, CEIL - 0.012, (s0 + s1) / 2),
            (0.075, 0.012, (s1 - s0) / 2 - 0.08),
            matword('LAMP', 'CABINLIGHT'),
            (255, 250, 238),
            0,
        )
        C.rail(m, [(x * 1.35, 2.08 + 0.02, s0 + 0.1), (x * 1.35, 2.10, s1 - 0.1)])
    red, blue = (128, 22, 26), (30, 62, 120)
    X = 0.74
    plan = {
        0: [
            (-1, 4.35, 1, red),
            (-1, 5.95, -1, red),
            (-1, 6.15, 1, red),
            (1, 4.75, 1, red),
            (1, 6.30, -1, red),
            (1, 6.5, 1, red),
            (-1, 3.45, 1, blue),
        ],
        1: [(-1, 8.75, 1, blue), (-1, 11.95, 1, red), (1, 8.75, 1, blue), (1, 11.95, 1, red)],
        2: [
            (-1, 14.0, 1, red),
            (-1, 15.6, -1, red),
            (-1, 15.8, 1, red),
            (-1, 17.4, -1, red),
            (1, 14.0, 1, red),
            (1, 15.6, -1, red),
            (1, 15.8, 1, red),
            (1, 17.4, -1, red),
        ],
        3: [(-1, 19.4, 1, blue), (-1, 22.6, 1, red), (1, 19.4, 1, blue), (1, 22.6, 1, red)],
        4: [
            (-1, 24.6, 1, red),
            (-1, 26.2, -1, red),
            (-1, 26.4, 1, red),
            (-1, 28.0, -1, red),
            (1, 24.6, 1, red),
            (1, 26.2, -1, red),
            (1, 26.4, 1, red),
        ],
    }[k]
    for i, (sx, s, f, col) in enumerate(plan):
        C.seats(
            m,
            sx * X,
            FLOOR + 0.48 + (0.12 if k % 2 == 0 else 0),
            s,
            f,
            col,
            riders=[(), (0,), (), (1,), (0, 1), (), ()][(i * 3 + k) % 7],
        )
    for x, s in {
        0: ((0.42, 3.75), (-0.42, 4.9), (0.42, 5.6)),
        1: ((0.45, 9.5), (0.45, 11.6), (-0.5, 10.1), (-0.5, 11.0)),
        2: ((0.42, 14.9), (-0.42, 14.9), (0.42, 16.7), (-0.42, 16.7)),
        3: ((0.45, 20.2), (0.45, 22.3), (-0.5, 20.8), (-0.5, 21.7)),
        4: ((0.42, 25.5), (-0.42, 25.5), (0.42, 28.0), (-0.42, 27.4)),
    }[k]:
        C.pole(m, x, s, FLOOR, CEIL)
