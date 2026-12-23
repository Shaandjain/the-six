"""Hair and headwear as distance functions in head space (mm, see head.py), built over the skull of a Head.
Each style returns d(q). Strands finer than about 6 mm are left to the texture bake (bake.py)."""

import numpy as np
from sdf import *

st = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def az(q):
    return np.degrees(np.arctan2(np.abs(q[:, 0]), q[:, 2]))  # 0 front .. 180 back


def locks(q, w, a, seed=0, whorl=(0, 112, -38), long=6.0):
    """Clumps that run from the whorl outwards: ridged noise, w = lock width in mm"""
    v = q - np.asarray(whorl, float)
    r = np.maximum(length(v), 1)
    n = v / r[:, None]
    return a * (np.abs(vnoise(np.c_[n * 95 / w, r / (w * long)], seed) * 2 - 1) - 0.45)


def fall(q, w, a, seed=0, long=9.0):
    """Vertical locks for hanging hair"""
    t = np.arctan2(q[:, 0], q[:, 2]) * 85 / w
    return a * (np.abs(vnoise(np.c_[t, q[:, 1] / (w * long), 0 * t], seed) * 2 - 1) - 0.45)


class Style:
    def __init__(s, H):
        s.H = H
        s.hl = np.array([99.0])  # hl: distance to the hairline at the points asked for last

    def capped(s, q, top, side, back, rec=0.0, soft=1.0, front=None, lk=0.0):
        """Shell over the skull. Thickness by region plus locks lk; it grows from nothing at the hairline, slowly over the forehead (hair leaves the skin at an angle), faster at the nape."""
        t = az(q)
        up = st(42, 104, q[:, 1])
        T = side + (back - side) * st(95, 150, t)
        T = T + (top - T) * up
        T = T if front is None else T + (front - T) * st(74, 96, q[:, 1]) * st(20, 75, q[:, 2])
        s.hl = hl = s.H.hairline(q, rec) + 5 * (vnoise(q / [7, 16, 7], 30) - 0.5)
        w = np.interp(t, [0, 35, 60, 100, 180], [36, 30, 15, 13, 20]) * soft
        m = np.clip((hl + 2) / w, 0, 1)
        m = (m * (2 - m)) ** np.interp(t, [25, 65], [0.95, 0.55])
        return s.H.skull(q) - (-3 + (T + 3 + lk) * m)

    # ---- short hair
    def short(s, q):
        return s.capped(q, 21, 9, 10, 0, 1, 24, locks(q, 11, 4.5, 1))

    def crop(s, q):
        return s.capped(q, 13, 4.2, 4.5, 2, 1, 13, locks(q, 8, 2.2, 2) * st(70, 100, q[:, 1]))

    def buzz(s, q):
        return s.capped(q, 4.2, 3.4, 3.4, 2, 0.6)

    def side(s, q):
        d = np.exp(-(((q[:, 0] - 40) / 5) ** 2)) * st(72, 88, q[:, 1]) * st(-35, 5, q[:, 2])
        c = np.c_[q[:, 2] / 9 + q[:, 1] * 0.02, q[:, 0] / 70, q[:, 1] / 60]
        return s.capped(
            q,
            25,
            9,
            10,
            3,
            0.8,
            32,
            5 * (np.abs(vnoise(c, 3) * 2 - 1) - 0.45) * st(66, 92, q[:, 1])
            - 9 * d
            - 6 * st(30, 46, q[:, 0]) * st(70, 100, q[:, 1]),
        )

    def messy(s, q):
        return s.capped(q, 30, 17, 20, -6, 0.8, 31, locks(q, 16, 10, 4, long=3) + locks(q, 8, 3.5, 5, long=4))

    def thin(s, q):
        return s.capped(q, 6.5, 9, 10, 17, 1, 4, locks(q, 8, 2, 6))

    def afro(s, q):
        return s.capped(q, 38, 26, 30, 0, 0.55, 34, 8 * (fbm(q / 15, 3, 7) - 0.5))

    def bigafro(s, q):
        c = q - [0, 48, -16]
        d = length(c) - 126 - 14 * (fbm(q / 20, 3, 8) - 0.5)
        return np.maximum(smax(d, -(s.H.hairline(q) + 16) * 0.8, 40.0), -s.H.skull(q) - 4)

    # ---- longer hair: tight cap plus a hanging curtain
    def curtain(s, q, y1, a, b, th, open_=52, wide=0.0, L=0.0):
        """hanging ring: half axes a (x) and b (back), bottom y1, opening angle at the face growing by `wide` toward the bottom; tucks under the cap at the top"""
        y = q[:, 1]
        k = np.clip((20 - y) / (20 - y1), 0, 1)
        tuck = 1 - 0.30 * st(18, 74, y)
        A = a * tuck
        Bq = b * (1 - 0.12 * st(18, 74, y))
        z = q[:, 2] + 12
        Bf = np.where(z > 0, 62.0 * tuck, Bq)
        r = np.sqrt((q[:, 0] / A) ** 2 + (z / Bf) ** 2)
        d = np.abs((r - 1) * np.minimum(A, Bf) * 0.92) - (th + L) * np.sqrt(np.clip((y - y1) / 34, 0.02, 1))
        op = (open_ + wide * k - np.degrees(np.arctan2(np.abs(q[:, 0]), q[:, 2] + 18))) * 1.25
        return np.maximum(smax(d, op, 9.0), np.maximum(y - 70, y1 - y))

    def bob(s, q):
        L = fall(q, 17, 6, 11)
        end = -88 + 7 * vnoise(np.c_[q[:, 0] / 10, q[:, 2] / 10, 0 * q[:, 0]], 9)
        return smin(
            s.capped(q, 15, 12, 14, 0, 0.8, 15, locks(q, 14, 3.5, 12)), s.curtain(q, end, 82, 88, 11, 50, 2, L), 18.0
        )

    def back(s, q, y1, w=1.0, L=0.0):  # sheet that lies on the upper back, in clothed-body depth
        y = q[:, 1]
        f = np.interp(y, [-330, -260, -190, -130, -85, -40, 10, 50], [-150, -148, -138, -122, -106, -98, -96, -84])
        hw = np.interp(y, [-330, -260, -190, -120, -60, 0, 50], [60, 80, 90, 94, 90, 82, 64]) * w
        end = y1 + 34 * vnoise(np.c_[q[:, 0] / 13, 0 * y, 0 * y], 5)
        th = (np.interp(y, [-60, 40], [15, 14]) + L) * np.sqrt(np.clip((y - end) / 70, 0.02, 1))
        bow = (q[:, 0] / hw) ** 2 * np.interp(y, [-200, -90, 0], [16, 34, 62])
        d = np.abs(q[:, 2] - f - bow) - th
        return np.maximum(smax(d, np.abs(q[:, 0]) - hw, 16.0), np.maximum(y - 66, end - y) * 0.9)

    def long(s, q):
        A = q.copy()
        A[:, 0] = np.abs(A[:, 0])
        L = fall(q, 18, 7, 13, 12)
        d = smin(
            s.capped(q, 14, 12, 14, 0, 0.8, 14, locks(q, 15, 3.5, 14)),
            smin(s.back(q, -290, 1.0, L), s.curtain(q, -165, 82, 89, 10, 54, 20, L), 16.0),
            20.0,
        )
        for a, b, ra, rb in [
            ((76, -30, 6), (80, -110, 16), 15, 21),
            ((80, -110, 16), (78, -180, 58), 21, 19),
            ((78, -180, 58), (72, -262, 88), 19, 8),
        ]:
            d = smin(d, cap(A, a, b, ra, rb) - L, 18.0)
        return d

    def longback(s, q):
        L = fall(q, 18, 7, 15, 12)
        return smin(
            s.capped(q, 13, 9, 13, 2, 0.8, 13, locks(q, 15, 3.5, 16)),
            smin(s.back(q, -310, 1.05, L), s.curtain(q, -120, 80, 88, 9, 72, 16, L), 16.0),
            20.0,
        )

    def curly(s, q):
        n = 10 * (np.abs(vnoise(q / 19, 21) * 2 - 1) - 0.4) + 4 * (vnoise(q / 9, 22) * 2 - 1)
        return smin(
            s.capped(q, 34, 28, 32, 0, 0.6, 28, n),
            s.curtain(q, -125 + 14 * vnoise(q / 16, 24), 98, 102, 25, 57, 8, n),
            26.0,
        )

    def pony(s, q):
        d = s.capped(q, 7, 5.5, 6.5, 2, 0.8, 7, locks(q, 9, 1.6, 17, whorl=(0, 42, -108)))
        P = [(0, 44, -98), (0, 50, -121), (0, 20, -136), (0, -50, -134), (2, -125, -122), (6, -190, -124)]
        r = [10, 17, 23, 25, 19, 5]
        L = fall(q + [0, 0, 135], 10, 5, 18, 14)
        for i in range(5):
            d = smin(d, cap(q, P[i], P[i + 1], r[i], r[i + 1]) - L, 9.0)
        return d

    def bun(s, q):
        d = s.capped(q, 7.5, 6, 7, 2, 0.8, 7.5, locks(q, 9, 1.8, 19, whorl=(0, 64, -112)))
        v = q - [0, 66, -112]
        sw = 2.6 * np.sin(np.arctan2(v[:, 1], v[:, 0]) * 3 + length(v[:, :2]) * 0.22)
        return smin(d, ell(q, (0, 66, -112), (37, 35, 28)) - sw, 8.0)

    def topbun(s, q):
        d = s.capped(q, 7.5, 6, 7, 2, 0.8, 7.5, locks(q, 9, 1.8, 20, whorl=(0, 128, -40)))
        v = q - [0, 146, -42]
        sw = 2.6 * np.sin(np.arctan2(v[:, 2], v[:, 0]) * 3 + length(v[:, ::2]) * 0.22)
        return smin(d, ell(q, (0, 148, -42), (34, 27, 33)) - sw, 8.0)

    # ---- beard as geometry
    def beard(s, q):
        m = s.H.paint(q)['beard']
        n = 3 * (fbm(q / [7, 16, 7], 2, 23) - 0.5)
        return s.H.d(q) - (-2 + 13 * np.sqrt(m) * (0.55 + 0.45 * st(-40, -92, q[:, 1])) + n * m)

    # ---- headwear. Hair gives way under it (`tuck` in the vertex shader)
    def toque(s, q):
        t = az(q)
        line = np.interp(t, [0, 40, 70, 95, 130, 180], [47, 43, 25, 14, 2, -6])
        y = q[:, 1] - line
        tall = st(60, 135, q[:, 1])
        rib = 1.0 * np.sin(np.arctan2(q[:, 0], q[:, 2] + 8) * 62)
        base = s.H.skull(q)
        fold = 3.2 * np.sin(np.arctan2(q[:, 0], q[:, 2] + 30) * 7 + 1.3 * np.sin(q[:, 1] / 15)) * st(88, 125, q[:, 1])
        crown = np.maximum(base - 14.5 - 11 * tall - fold - 1.5 * vnoise(q / 22, 31), 20 - y)
        return smin(crown, smax(base - 17.8 - rib, np.maximum(-y, y - 50), 3.0), 2.0)

    def pompom(s, q):
        return np.minimum(s.toque(q), length(q - [0, 176, -8]) - 27 - 5 * (vnoise(q / 7, 32) * 2 - 1))

    def cap(s, q):
        t = az(q)
        line = np.interp(t, [0, 40, 80, 120, 180], [58, 53, 38, 26, 18])
        y = q[:, 1] - line
        seam = 1.0 * np.exp(-(((((np.arctan2(q[:, 0], q[:, 2] + 6) / (np.pi / 3)) % 1) - 0.5) / 0.03) ** 2))
        crown = np.maximum(s.H.skull(q) - 14.0 - 7 * st(70, 128, q[:, 1]) * st(-20, 50, q[:, 2]) + seam, -y)
        u = np.abs(q[:, 0]) / 80
        ye = 60 - 19 * np.clip(u, 0, 1.2) ** 2 - np.clip(q[:, 2] - 92, 0, 90) * 0.26
        plan = (np.hypot(q[:, 0] / 86, (q[:, 2] - 70) / 106) - 1) * 80
        vis = np.maximum.reduce([np.abs(q[:, 1] - ye) - 2.8, plan, 10 - s.H.skull(q), 40 - q[:, 2]])
        return np.minimum(smin(crown, vis, 3.0), ell(q, (0, 152, -8), (7, 4, 7)))

    def turban(s, q):
        t = az(q)
        vee = 50 + 0.5 * np.clip(36 - np.abs(q[:, 0]), 0, 36)
        line = np.interp(t, [0, 30, 60, 90, 130, 180], [0, -2, -24, -44, -60, -62]) + vee
        body = ell(q, (0, 80, -12), (103, 88, 122))
        body = smin(body, ell(q, (0, 118, 30), (62, 54, 66)), 26.0)
        w = vnoise(q / 40, 40) * 0.5
        lay = lambda k: (((q[:, 1] - 40) * 0.90 - k * q[:, 0] * 0.40 + q[:, 2] * 0.16) / 19 + w) % 1
        f = np.where(q[:, 0] > 7 * np.sin(q[:, 1] / 22), lay(-1), lay(1))
        return smax(body - 3.4 * f**1.3 + 1.2 - 1.6 * (vnoise(q / [30, 8, 30], 41) - 0.5), line - q[:, 1], 5.0)

    def hardhat(s, q):
        sh = np.maximum(ell(q, (0, 48, -4), (100, 104, 122)) - 2.2, 50.0 - q[:, 1])
        brim = np.maximum(
            np.abs(q[:, 1] - 50) - 2.4,
            (np.hypot(q[:, 0] / 108, (q[:, 2] + 4 - 14 * (q[:, 2] > 0)) / np.where(q[:, 2] > 0, 140, 128)) - 1) * 100,
        )
        r = np.minimum(np.abs(q[:, 0]), np.abs(np.abs(q[:, 0]) - 26)) - 5
        rib = np.maximum(np.maximum(ell(q, (0, 48, -4), (106, 110, 128)), r), 78 - q[:, 1])
        return smin(np.minimum(smin(sh, brim, 3.0), brim), rib, 3.0)

    def headphones(s, q):
        A = q.copy()
        A[:, 0] = np.abs(A[:, 0])
        band = np.hypot(np.hypot(q[:, 0], q[:, 1] - 42) - 99, (q[:, 2] + 6) / 2.2) - 4.5
        band = np.maximum(band, 22 - q[:, 1])
        c = ell(A, (86, 2, -8), (15, 39, 33))
        return smin(band, c, 6.0)

    def glasses(s, q):
        A = q.copy()
        A[:, 0] = np.abs(A[:, 0])
        e = (np.abs((A[:, 0] - 33) / 24.5) ** 3 + np.abs((A[:, 1] - 11) / 19.5) ** 3) ** (1 / 3) - 1
        f = 97.5 - (A[:, 0] / 60) ** 2 * 14
        rim = np.maximum(np.abs(e * 20) - 1.9, np.abs(A[:, 2] - f) - 1.8)
        arm = np.maximum.reduce(
            [np.abs(A[:, 0] - 68 - (70 - A[:, 2]) * 0.06) - 1.6, np.abs(A[:, 1] - 18) - 2.6, A[:, 2] - 88, -8 - A[:, 2]]
        )
        br = np.maximum.reduce([A[:, 0] - 10, np.abs(A[:, 1] - 16) - 2, np.abs(A[:, 2] - 98.5) - 1.8])
        hinge = cap(A, (56, 18, 86), (68.6, 18, 80), 2.6)
        return np.minimum.reduce([rim, arm, br, hinge])


STYLES_M = ['short', 'crop', 'buzz', 'side', 'messy', 'thin', 'afro']
STYLES_F = ['bob', 'long', 'longback', 'curly', 'pony', 'bun', 'topbun', 'bigafro']
HATS = ['toque', 'pompom', 'cap', 'turban', 'hardhat', 'headphones', 'glasses']
