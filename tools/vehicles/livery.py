"""Fleet equipment on top of the passenger cars: taxi roof sign, police light bar and push bar, lettering."""

import numpy as np
from core import *


def taxi(c):
    m, b, lod = c.m, c.b, c.lod
    s = 2.42
    y = float(b.top.lift([[s, 0]])[0][0, 1])
    if lod == 2:
        rbox(m, (0, y + 0.075, s), (0.20, 0.07, 0.06), matword('LAMP', 'ROOFSIGN'), (244, 240, 228), 0)
        return
    rbox(m, (0, y + 0.012, s), (0.24, 0.012, 0.085), matword('BLACK'), (24, 24, 25), 0.006 if lod == 0 else 0)
    rbox(
        m,
        (0, y + 0.085, s),
        (0.205, 0.062, 0.062),
        matword('LAMP', 'ROOFSIGN'),
        (246, 243, 234),
        0.014 if lod == 0 else 0,
        taper=lambda P: P * np.where(P[:, 1:2] > 0, [0.84, 1, 0.55], [1, 1, 1]),
    )
    lathe(
        m,
        [(0.040, 0), (0.038, 0.030), (0.024, 0.052), (0, 0.056)],
        12 if lod == 0 else 6,
        matword('LAMP', 'ROOFSIGN'),
        (244, 128, 28),
        c=(0, y + 0.147, s),
        axis=(0, 1, 0),
    )
    if lod:
        return
    for sg in (-1, 1):
        n = norm(np.array([0, 0.225, sg]))
        u = np.array([sg, 0, 0.0])
        c.word(m, _plane((0, y + 0.085, s + sg * 0.0488), u, n), 0, 0, 0.10, 'taxi', (24, 24, 24), off=0.001)
    c.flanksign('beck', 2.98, 0.762, 0.185, (244, 244, 240))
    c.flanksign('phone', 2.98, 0.636, 0.105, (244, 244, 240))
    c.flanksign('#', 1.31, 0.800, 0.095, (244, 244, 240))
    c.word(m, b.rear0, 0, 1.0, 0.085, 'beck', (244, 244, 240))


def _plane(o, u, n):
    from carbuild import Plane

    u, n = norm(np.asarray(u, float)), norm(np.asarray(n, float))
    return Plane(o, u, np.cross(n, u), n)


def police(c):
    m, b, lod = c.m, c.b, c.lod
    s = 2.34
    y = float(b.top.lift([[s, 0]])[0][0, 1]) + 0.055
    B = matword('BLACK')
    K = (20, 20, 21)
    bv = lambda v: v if lod == 0 else 0
    seg = [
        (-0.50, 0.20, (28, 60, 235)),
        (-0.18, 0.10, (235, 238, 242)),
        (0.02, 0.08, (240, 150, 40)),
        (0.20, 0.10, (235, 238, 242)),
        (0.50, 0.18, (228, 24, 20)),
    ]
    rbox(
        m, (0, y - 0.022, s), (0.66, 0.014, 0.13), B, K, bv(0.008)
    )  # light bar: clear housing, lit segments, black end caps
    for x, w, col in seg if lod < 2 else (seg[0], seg[-1]):
        rbox(m, (x, y + 0.022, s), (w - 0.008, 0.030, 0.115), matword('LAMP', 'EMERG'), col, bv(0.012))
    if lod < 2:
        for sg in (-1, 1):
            rbox(m, (sg * 0.69, y + 0.015, s), (0.022, 0.040, 0.125), B, K, bv(0.012))
            rbox(m, (sg * 0.56, y - 0.055, s), (0.035, 0.035, 0.05), B, K, 0)
        x = np.array([0, 0.15])
        P = b.front0.lift([[0, 0.70], [0.42, 0.70]])[0]
        z = P[0, 2] - 0.16  # push bar: two uprights, two tubes, a mesh between them
        for sg in (-1, 1):
            slab(
                m,
                Polygon(
                    [
                        (-0.05, 0.40),
                        (0.05, 0.38),
                        (0.11, 0.50),
                        (0.115, 0.86),
                        (0.07, 0.98),
                        (-0.02, 0.98),
                        (-0.05, 0.86),
                    ]
                ),
                lambda uv, sg=sg: (
                    np.stack([np.full(len(uv), sg * 0.40 + sg * 0.018), uv[:, 1], z + 0.02 + uv[:, 0] * 1.0], 1)
                    if sg > 0
                    else np.stack([np.full(len(uv), -0.40 - 0.018), uv[:, 1], z + 0.02 + uv[:, 0]], 1)
                ),
                0.036,
                B,
                K,
                bv(0.006),
                back=True,
            )
            lod == 0 and rbox(m, (sg * 0.40, 0.56, z + 0.16), (0.02, 0.05, 0.12), B, K, 0)
        for yb, r in ((0.93, 0.024), (0.66, 0.024), (0.46, 0.020)):
            sweep(
                m, np.array([(-0.40, yb, z), (0, yb, z - 0.02), (0.40, yb, z)]), circle(r, 8 if lod == 0 else 4), B, K
            )
        if lod == 0:
            for sg in (-1, 1):
                rbox(m, (sg * 0.15, 0.80, z - 0.005), (0.055, 0.030, 0.022), B, K, 0.008)
                rbox(
                    m,
                    (sg * 0.15, 0.80, z - 0.028),
                    (0.045, 0.020, 0.004),
                    matword('LAMP', 'EMERG'),
                    (228, 24, 20) if sg > 0 else (28, 60, 235),
                    0.002,
                )
            P, N = b.side.lift([[1.72, 1.30]])
            lathe(
                m,
                [(0.055, -0.05), (0.060, 0.02), (0.05, 0.03), (0, 0.032)],
                12,
                matword('CHROME'),
                (170, 172, 175),
                c=P[0] * [-1, 1, 1] + [-0.08, 0, -0.02],
                axis=(0, 0.05, -1),
            )
            rbox(
                m, (0.0, 1.28, 2.86), (0.62, 0.26, 0.012), matword('CABIN'), (40, 41, 43), 0
            )  # spot lamp and prisoner cage
    if lod:
        return
    c.flanksign(
        'toronto',
        2.955,
        1.005,
        0.125,
        (18, 18, 19),
        # between the door handles c.flanksign('police', 2.86, .800, .355, (18, 18, 19)); c.flanksign('#', 4.36, 1.095,
        # .115, (236, 236, 234)); c.word(m, b.rear0, 0, 1.140, .092, 'toronto_police', (236, 236, 234)); c.number(m,
        # b.rear0, -.52, .92, .10, (236, 236, 234))      # the word fits between the lamps
    )
