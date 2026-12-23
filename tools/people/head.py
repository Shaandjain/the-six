"""Heads. The skull and face are a star-shaped surface through anthropometric landmarks (spherical spline), then nose, lids, lips and ears are blended in as distance functions.
Head space: millimetres, origin between the ear canals, x right, y up, f forward (= -z)."""

import numpy as np
from sdf import *

# landmarks of an average male head, one side: x, y, f
MID = [
    (130, -8),
    (127, 20),
    (117, 45),
    (104, 63),
    (90, 77),
    (75, 87.5),
    (60, 94),
    (46, 97.5),
    (33, 99),
    (21, 93.5),
    (6, 91),
    (-12, 92),
    (-28, 96.5),
    (-38, 102.5),
    (-46, 105.5),
    (-53, 104),
    (-61, 103),
    (-70, 98.5),
    (-79, 101.5),
    (-87, 102),
    (-95, 97.5),
    (-101, 88),
    (-105, 70),
    (-107, 50),
    (120, -40),
    (104, -66),
    (85, -84),
    (60, -95),
    (35, -98),
    (10, -93),
    (-15, -82),
    (-40, -72),
    (-72, -64),
]
SIDE = [
    (20, 126, -8),
    (20, 101, 61),
    (21, 76, 83.5),
    (22, 56, 90.5),
    (23, 38, 95),
    (17, 17, 83),
    (18, 2, 86),
    (19, -12, 89),
    (20, -25, 91.5),
    (20, -38, 96),
    (20, -50, 97.5),
    (20, -62, 95.5),
    (20, -75, 92.5),
    (20, -87, 92),
    (19, -97, 85.5),
    (18, -103, 70),
    (34, 120, -8),
    (36, 95, 52),
    (38, 75, 71),
    (38, 55, 80),
    (37, 38, 87),
    (33, 25, 80),
    (32, 14, 79),
    (33, 3, 80),
    (36, -8, 83.5),
    (36, -22, 84),
    (35, -38, 84),
    (35, -53, 82.5),
    (34, -66, 80),
    (33, -80, 76),
    (30, -92, 69),
    (28, -100, 54),
    (50, 108, -10),
    (52, 85, 35),
    (53, 65, 55),
    (53, 49, 64),
    (51, 36, 72),
    (47, 15, 68),
    (50, 2, 69),
    (53, -8, 70.5),
    (51, -22, 68.5),
    (48, -38, 66),
    (46.5, -53, 62),
    (45, -68, 57),
    (42, -82, 48),
    (37, -94, 40),
    (62, 92, -8),
    (70, 75, -8),
    (75, 55, -10),
    (76, 38, -14),
    (74, 18, -10),
    (71, 0, 0),
    (62, 63, 28),
    (62.5, 45, 42),
    (60, 30, 50),
    (59, 15, 53),
    (66, 5, 42),
    (68.5, -5, 34),
    (65, -18, 38),
    (61, -32, 38),
    (58.5, -46, 33),
    (56, -61, 21),
    (63, -25, 8),
    (60, -45, 8),
    (50, -73, 31),
    (50, -76, 10),
    (70, 40, -45),
    (60, 45, -70),
    (40, 45, -88),
    (64, 10, -40),
    (52, 10, -65),
    (30, 10, -86),
    (55, -20, -35),
    (45, -20, -58),
    (25, -20, -76),
    (55, 85, -50),
    (35, 95, -65),
    (46, -45, -36),
    (30, -45, -60),
    (40, -85, -10),
    (0, -108, 10),
]
C0 = np.array([0, 5.0, 5.0])
EYE = np.array([32.0, 14.0, 71.5])
ER = 12.2

DEF = dict(
    sx=1.0,
    sy=1.0,
    sf=1.0,
    jaw=0.0,
    chin=0.0,
    brow=0.0,
    cheek=0.0,
    nose=1.0,
    nosel=1.0,
    nosew=1.0,
    bridge=0.0,
    lips=1.0,
    eye=1.0,
    epi=0.0,
    age=0.0,
    ears=1.0,
    fem=0.0,
    fat=0.0,
)


def params(**k):
    return {**DEF, **k}


def landmarks(p):
    """Move landmarks for sex, age, build and ancestry"""
    L = np.array([(0, y, f) for y, f in MID] + SIDE, float)
    x, y, f = L.T
    low = np.clip((-y - 20) / 60, 0, 1)
    front = np.clip(f / 60, 0, 1)
    L[:, 0] += x / 56 * p['jaw'] * low
    L[:, 2] += p['chin'] * np.exp(-(((y + 86) / 14) ** 2)) * front * np.exp(-((x / 24) ** 2))
    br = np.exp(-(((y - 35) / 9) ** 2)) * front
    L[:, 2] += (p['brow'] - p['fem'] * 4.0) * br
    L[:, 2] += p['fem'] * 2.5 * np.exp(-(((y - 72) / 18) ** 2)) * front  # brow ridge, rounder female forehead
    ch = np.exp(-(((y + 8) / 15) ** 2) - ((x - 52) / 13) ** 2)
    L[:, 0] += ch * p['cheek']
    L[:, 2] += ch * p['cheek'] * 0.8
    sag = p['age']
    L[:, 2] -= sag * 2.2 * np.exp(-(((y + 38) / 12) ** 2) - ((x - 42) / 12) ** 2)
    L[:, 0] += sag * 2.5 * np.exp(-(((y + 75) / 14) ** 2) - ((x - 46) / 9) ** 2)
    L[:, 0] += p['fat'] * 6 * np.exp(-(((y + 48) / 34) ** 2)) * (x > 25)
    return L


class Head:
    def __init__(s, **k):
        from scipy.interpolate import RBFInterpolator

        s.p = p = params(**k)
        L = landmarks(p)
        M = L[L[:, 0] > 0.1] * [-1, 1, 1]
        L = np.concatenate([L, M]) - C0
        r = np.linalg.norm(L, axis=1)
        rb = RBFInterpolator(L / r[:, None], r, kernel='cubic', smoothing=0.0008)
        s.nt, s.np_ = 240, 121
        th = (np.arange(s.nt) / s.nt) * 2 * np.pi - np.pi
        ph = np.linspace(-np.pi / 2, np.pi / 2, s.np_)
        T, H = np.meshgrid(th, ph, indexing='ij')
        s.R = rb(np.stack([np.sin(T) * np.cos(H), np.sin(H), np.cos(T) * np.cos(H)], -1).reshape(-1, 3)).reshape(
            s.nt, s.np_
        )
        s.R = np.concatenate([s.R[-3:], s.R, s.R[:4]])
        s.scale = np.array([p['sx'], p['sy'], p['sf']])
        e = p['epi']
        s.eye = EYE + [0, 0, -e * 1.0]

    def to(s, P):
        """head-space mm of points given in millimetres (x, y, f) of the scaled head"""
        return P / s.scale

    def skull(s, q):
        from scipy.ndimage import map_coordinates

        v = q - C0
        r = np.maximum(length(v), 1e-6)
        t = np.arctan2(v[:, 0], v[:, 2])
        h = np.arcsin(np.clip(v[:, 1] / r, -1, 1))
        R = map_coordinates(
            s.R, [(t + np.pi) / (2 * np.pi) * s.nt + 3, (h + np.pi / 2) / np.pi * (s.np_ - 1)], order=1, mode='nearest'
        )
        return (r - R) * 0.92

    def lid(s, q):
        """almond opening of the eye in front view: < 0 inside. a = |x| from the inner corner along the slit"""
        ax = np.abs(q[:, 0])
        p = s.p
        w = 14.6
        u = (ax - s.eye[0]) / w
        tilt = (ax - s.eye[0]) * (0.05 + 0.06 * p['epi'])
        v = q[:, 1] - s.eye[1] - tilt
        o = p['eye']
        up = (5.0 - 0.9 * p['epi']) * o * np.sqrt(np.clip(1 - np.abs(u) ** 2.4, 0, 1)) * (1 - 0.10 * u)
        lo = 4.0 * o * np.sqrt(np.clip(1 - np.abs(u) ** 2.2, 0, 1)) * (1 + 0.12 * u)
        return np.maximum(np.maximum(v - up, -v - lo), (np.abs(u) - 1) * w)

    def lips(s, q):
        """(upper edge, lower edge, parting line) heights at |x|"""
        ax = np.abs(q[:, 0])
        g = s.p['lips']
        u = np.clip(ax / 25.5, 0, 1)
        part = -53 - 1.6 * u**2 - 0.8 * np.exp(-((ax / 5) ** 2))
        up = part + g * 7.2 * (1 - u**1.7) * (1 - 0.16 * np.exp(-((ax / 3.6) ** 2)))
        lo = part - g * 8.8 * (1 - u**2.3)
        return up, lo, part

    def d(s, q):
        """distance in head space (mm)"""
        p = s.p
        A = q.copy()
        A[:, 0] = np.abs(A[:, 0])
        d = s.skull(q)
        nw, nl, ns = p['nosew'], p['nosel'], p['nose']
        # nose: a solid wedge from the bridge to the wings, then ridge, tip, wings, nostrils
        y, br, tipf, ty, dip = A[:, 1], p['bridge'], 103.5 + 9.5 * ns, -21 * nl, 2.6 * p['fem']
        fr = np.interp(
            y,
            [ty - 4, ty * 0.62, 2, 18],
            [99 + 7 * ns, 97 + 8 * ns + br * 0.3 - dip, 93 + 4 * ns + br * 0.7 - dip, 88 + br],
        )
        wb = np.interp(y, [ty - 6, ty, -8, 4, 18], [14.5 * nw, 15.5 * nw, 14 * (0.4 + 0.6 * nw), 12, 9.5])
        d = smin(
            d,
            np.maximum.reduce(
                [
                    (np.hypot(A[:, 0], 2.5) - 1.5 - wb * np.sqrt(np.clip((fr - A[:, 2]) / (fr - 83), 0, 1.3))) * 0.72,
                    y - 19,
                    ty - 6 - y,
                    62 - A[:, 2],
                ]
            ),
            7.0,
        )
        d = smin(d, cap(A, (0, 17, 85 + br), (0, 0, 92.5 + 4.2 * ns + br * 0.6 - dip), 6.2, 7.0), 8.0)
        d = smin(
            d,
            cap(
                A,
                (0, 0, 92.5 + 4.2 * ns + br * 0.6 - dip),
                (0, ty * 0.7, 99.5 + 7.5 * ns - dip * 0.5),
                7.0,
                8.0 * (0.5 + 0.5 * nw),
            ),
            7.0,
        )
        d = smin(d, ell(A, (0, ty, tipf), (9.6 * nw, 8.6, 9.4)), 7.0)
        d = smin(d, ell(A, (11.4 * nw, ty - 4.5, 98.5 + 1.5 * ns), (5.8 * (0.6 + 0.4 * nw), 6.6, 10)), 6.5)
        d = smin(d, cap(A, (0, ty - 6, tipf + 0.5), (0, ty - 11.5, 99), 3.8, 4.4), 4.0)
        d = smax(d, -ell(A, (5.6 * nw, ty - 12.4, 104.5), (3.2 * nw, 4.4, 5.6), rot(0.35, 0, 0.12)), 1.4)
        # lips and mouth line
        up, lo, part = s.lips(A)
        g = p['lips']
        fx = 103.6 - (A[:, 0] / 25) ** 2 * 11.5
        m = np.clip(1 - (A[:, 0] / 27) ** 2, 0, 1)
        off = np.maximum(A[:, 0] - 23, 0) * 0.9
        d = smin(d, np.hypot((A[:, 1] - (part + 3.6 * g)) / 1.0, A[:, 2] - fx + 1.6) - 3.9 * g * m + off, 4.0)
        d = smin(d, np.hypot((A[:, 1] - (part - 4.6 * g)) / 1.05, A[:, 2] - fx + 2.8) - 5.0 * g * m + off, 4.2)
        gr = np.hypot((A[:, 1] - part) / 0.8, (A[:, 2] - fx - 2.8) / 2.6) - 1.05
        d = smax(d, -np.where(A[:, 0] < 26, gr, 9), 1.4)
        # eyes: lid shell over the ball, then the opening down to the ball
        e = s.eye
        b = length(A - e)
        d = smin(d, b - (ER + 1.55), 3.2)
        c = np.abs(b - (ER + 2.6))
        cr = np.abs(A[:, 1] - (e[1] + 8.6 + 0.08 * (A[:, 0] - e[0]) - np.abs(A[:, 0] - e[0]) ** 2 * 0.018))
        d = d + 0.9 * (1 - 0.8 * p['epi']) * np.exp(-((cr / 1.1) ** 2) - ((A[:, 0] - e[0]) / 13) ** 4) * (
            A[:, 2] > 62
        )  # lid crease
        op = s.lid(A)
        d = smax(d, -np.where(A[:, 2] > 60, op, 9.0), 0.8)
        d = np.minimum(d, b - ER)
        if p['age']:  # nasolabial fold, eye bags
            a = p['age']
            t, qv = seg(A, (15, -27, 97), (29, -56, 89))
            d = d + a * 1.5 * np.exp(-((length(qv) / 2.6) ** 2))
            t, qv = seg(A, (20, 2, 84), (42, 4, 78))
            d = d + a * 0.8 * np.exp(-((length(qv) / 2.0) ** 2))
            fl = np.sin(q[:, 1] * 0.72) * np.exp(-(((q[:, 1] - 66) / 13) ** 2)) * (A[:, 0] < 40) * (A[:, 2] > 50)
            d = d + a * 0.22 * fl * (0.4 + 1.2 * vnoise(q * [0.07, 0.2, 0], 5))
        return smin(d, s.ear(A), 2.5)

    def ear(s, A):
        k = s.p['ears']
        R = rot(0, 0.42, 0) @ rot(-0.20, 0, 0) @ rot(0, 0, -0.12)
        q = (A - [73, 2, -9]) @ R.T / k
        w = np.clip((q[:, 1] + 30) / 62, 0, 1)  # local: x out of the ear plane, y along the ear, z = forward
        out = ell(q, (0, 1, 0), (5.2, 32, 18.5))
        lobe = ell(q, (0, -24, 3), (4, 9, 9))
        d = smin(out, lobe, 5.0)
        d = smax(d, -ell(q, (5.4, -2, 1.5), (6.2, 15, 9.5)), 2.2)
        d = smax(d, -ell(q, (5.6, 17, -3.5), (3.4, 8.5, 8)), 2.0)
        d = smin(d, ell(q, (1.6, -5, 11), (3.6, 6, 3.4)), 2.0)
        return d * k

    # ---- to body space
    def place(s, B, tilt=0.0):
        """body-space function; the ear canals sit on the head joint side, the crown at the body's height"""
        o = np.array([0, B.crown - 130 * s.scale[1] / 1000, -0.004])
        s.o = o

        def f(P):
            return s.d(s.local(P)).astype(F32) * float(s.scale.min()) / 1000

        return f

    def local(s, P):
        q = (P - s.o.astype(F32)) * 1000
        q = q * np.array([1, 1, -1], F32)
        return (q / s.scale).astype(float)

    # ---- paint: masks in 0..1 from head-space points and normals
    def paint(s, q):
        A = q.copy()
        A[:, 0] = np.abs(A[:, 0])
        st = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
        up, lo, part = s.lips(A)
        fr = A[:, 2] > 60
        ax = A[:, 0]
        lip = np.where(fr, st(1.0, -0.6, np.maximum(A[:, 1] - up, lo - A[:, 1])) * st(26, 23, ax), 0.0)
        mouth = np.where(fr, np.exp(-(((A[:, 1] - part) / 1.1) ** 2)) * st(26, 22, ax), 0.0)
        e = s.eye
        op = s.lid(A)
        inn = np.where(fr, st(0.3, -0.4, op), 0.0)
        r = np.hypot(ax - e[0] + 0.6, A[:, 1] - e[1] - 0.4)
        iris = inn * st(6.1, 5.5, r)
        pupil = inn * st(2.6, 2.0, r)
        upl = A[:, 1] > e[1] + 0.5
        lash = np.where(
            fr, np.where(upl, np.exp(-(((op - 0.4) / 1.25) ** 2)), 0.45 * np.exp(-(((op - 0.3) / 0.8) ** 2))), 0.0
        ) * (np.abs(ax - e[0]) < 17)
        bx = (ax - 13) / 40
        by = 34.5 + 2 * s.p['fem'] + (3.0 + 1.4 * s.p['fem']) * np.sin(np.pi * 0.92 * np.clip(bx, 0, 1) ** 1.25)
        th = 5.0 * (1 - 0.6 * np.clip(bx, 0, 1) ** 1.4) * (1 - 0.32 * s.p['fem'])
        brow = np.where(
            (A[:, 2] > 50) & (bx > -0.05) & (bx < 1.03),
            st(1.15, 0.55, np.abs(A[:, 1] - by) / th) * st(-0.05, 0.14, bx) * st(1.03, 0.85, bx),
            0.0,
        )
        sock = np.exp(-(((ax - 24) / 14) ** 2) - ((A[:, 1] - 13) / 12) ** 2) * (A[:, 2] > 55)
        cheek = np.exp(-(((ax - 42) / 14) ** 2) - ((A[:, 1] + 15) / 15) ** 2) * (A[:, 2] > 40)
        nose = np.exp(-((ax / 14) ** 2) - ((A[:, 1] + 22) / 13) ** 2) * (A[:, 2] > 92)
        jl = np.interp(ax, [0, 20, 30, 40, 50, 58, 66, 72], [-40, -40, -42, -38, -30, -18, 0, 12])
        beard = (
            st(-4, 14, A[:, 2] + np.clip(A[:, 1] + 60, -60, 0) * 0.4)
            * st(3, -6, A[:, 1] - jl)
            * st(-122, -108, A[:, 1])
            * (1 - lip)
            * (1 - 0.55 * np.exp(-((ax / 9) ** 2) - ((A[:, 1] + 66) / 4.5) ** 2))
        )
        must = np.where(fr, st(27, 21, ax) * st(-35, -39, A[:, 1]) * st(-3, 2, A[:, 1] - up), 0.0)
        beard = np.maximum(beard, must)
        return dict(
            lip=lip,
            mouth=mouth,
            white=inn,
            iris=iris,
            pupil=pupil,
            lash=np.clip(lash, 0, 1),
            brow=brow,
            sock=sock,
            cheek=cheek,
            nose=nose,
            beard=np.clip(beard, 0, 1),
        )

    def hairline(s, q, rec=0.0):
        """signed mm: > 0 on the scalp side of the hairline"""
        A = q.copy()
        A[:, 0] = np.abs(A[:, 0])
        t = np.degrees(np.arctan2(A[:, 0], A[:, 2]))
        line = np.interp(
            t,
            [0, 12, 25, 36, 46, 55, 60, 65, 78, 85, 92, 104, 114, 130, 150, 180],
            [
                80 + rec,
                81 + rec * 1.1,
                80 + rec * 1.7,
                74 + rec * 1.9,
                58 + rec * 1.4,
                36 + rec * 0.3,
                20,
                -2,
                -10,
                2,
                28,
                36,
                20,
                -20,
                -46,
                -54,
            ],
        )
        return A[:, 1] - line
