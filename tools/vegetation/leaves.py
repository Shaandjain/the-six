"""Paints the leaf-card atlas: real leaf shapes on real twigs, laid out in 3D and projected on to a card.

  .cache/venv/bin/python tools/vegetation/leaves.py [names] [--sheet out.png]

Writes, per species, public/veg/<name>_a.webp (leaf coverage, leaf id, shade) and <name>_b.webp (normal x, normal y, twig coverage), blossom layers
<name>_bloom_{a,b}.webp, leafless winter twigs bare_{pairs,turns}_{a,b}.webp, leaves on the ground litter_{a,b}.webp, and public/veg/atlas.json with card sizes, tight hulls and the alpha gain every mip level needs to keep its coverage.
One layer is 1024 px with 2 x 2 different twigs. Colour is not stored: the shader tints by species, season and leaf id."""

import json, math, os, sys
import numpy as np, cv2

OUT = 'public/veg'
CELL = 512
SS = 2
N = CELL * SS
MASTER = 512
RNG = np.random.default_rng
D = math.pi / 180


# ---------------------------------------------------------------- single leaves ("masters"): coverage, height field,
# shade on a unit square, base at (0,0), tip at (0,1)
def raster(poly, res=MASTER, ext=0.62):
    """polygon in leaf space -> antialiased mask. The master covers x in -ext..ext, y in -0.2..1.04"""
    q = np.stack([(poly[:, 0] + ext) / (2 * ext), (poly[:, 1] + 0.2) / 1.24], 1) * res * 4
    m = np.zeros((res * 4, res * 4), np.uint8)
    cv2.fillPoly(m, [np.round(q * 16).astype(np.int32)], 255, cv2.LINE_AA, 4)
    return cv2.resize(m, (res, res), interpolation=cv2.INTER_AREA).astype(np.float32) / 255


def grid(res=MASTER, ext=0.62):
    x = ((np.arange(res) + 0.5) / res * 2 - 1) * ext
    y = (np.arange(res) + 0.5) / res * 1.24 - 0.2
    return np.meshgrid(x, y)


def veins(lines, X, Y):
    """distance-based grooves: lines = [(x0,y0,x1,y1,w0,w1,strength)]"""
    h = np.zeros_like(X)
    for x0, y0, x1, y1, w0, w1, s in lines:
        dx, dy = x1 - x0, y1 - y0
        t = np.clip(((X - x0) * dx + (Y - y0) * dy) / (dx * dx + dy * dy + 1e-9), 0, 1)
        d = np.hypot(X - x0 - t * dx, Y - y0 - t * dy)
        w = w0 + (w1 - w0) * t
        h = np.maximum(h, s * np.exp(-((d / w) ** 2)) * (1 - 0.4 * t))
    return h


def polar(pts, jag=0.0, seed=0):
    """half outline in (degrees from the tip direction, radius) around the petiole joint, mirrored with a little asymmetry; optional serration"""
    a = np.array(pts, float)
    r = RNG(seed)
    L = []
    for s in (1, -1):
        q = a.copy()
        q[1:-1] += r.normal(0, 1, (len(a) - 2, 2)) * [1.0, 0.012]
        seg = []
        for i in range(len(q) - 1):
            n = 7
            t = np.arange(n)[:, None] / n
            p = q[i] + (q[i + 1] - q[i]) * t
            p[:, 1] -= 0.016 * np.sin(t[:, 0] * math.pi) * (abs(q[i + 1][1] - q[i][1]) > 0.08)
            seg.append(p)
        p = np.concatenate(seg + [q[-1:]])
        n = len(p)
        p[:, 1] *= 1 + jag * (np.arange(n) % 2 * 2 - 1)
        L.append(np.stack([s * np.sin(p[:, 0] * D) * p[:, 1], np.cos(p[:, 0] * D) * p[:, 1]], 1))
    return np.concatenate([L[0], L[1][::-1]])


def simple(w, prof, teeth=0, amp=0.02, tip=0.0, asym=0.0):
    """ovate and heart shapes: half width from a profile table, saw teeth pointing to the tip"""
    n = 220
    t = np.linspace(0, 1, n)
    p = np.interp(t, np.linspace(0, 1, len(prof)), prof)
    k = np.ones(9) / 9
    p = np.convolve(np.pad(p, 4, mode='edge'), k, 'valid')
    p[0] = 0
    p[-1] = 0
    saw = amp * ((t * teeth) % 1.0 - 0.5) * np.sin(np.clip(t, 0.04, 1) * math.pi) ** 0.4 if teeth else 0
    y = t ** (1 - tip * 0.5) if tip else t
    L = []
    for s in (1, -1):
        L.append(np.stack([s * np.maximum(0, w * p * (1 + asym * s) + saw * (p > 0.02)), y], 1))
    return np.concatenate([L[0], L[1][::-1]])


MAPLE_N = [
    (0, 0.97),
    (6, 0.76),
    (12, 0.78),
    (25, 0.46),
    (34, 0.57),
    (37, 0.69),
    (43, 0.7),
    (48, 0.83),
    (54, 0.68),
    (61, 0.68),
    (72, 0.4),
    (84, 0.48),
    (90, 0.5),
    (100, 0.6),
    (110, 0.42),
    (119, 0.4),
    (140, 0.2),
    (160, 0.1),
    (180, 0.02),
]
MAPLE_S = [
    (0, 0.99),
    (3, 0.84),
    (8, 0.8),
    (6, 0.68),
    (13, 0.62),
    (11, 0.44),
    (24, 0.24),
    (34, 0.46),
    (30.5, 0.62),
    (38, 0.66),
    (37, 0.76),
    (42, 0.78),
    (45, 0.9),
    (49, 0.76),
    (55, 0.74),
    (52, 0.62),
    (60, 0.56),
    (58, 0.4),
    (71, 0.2),
    (82, 0.36),
    (83, 0.46),
    (89, 0.46),
    (94, 0.6),
    (100, 0.46),
    (107, 0.43),
    (105, 0.3),
    (140, 0.12),
    (180, 0.02),
]
MAPLE_R = [
    (0, 0.97),
    (7, 0.75),
    (15, 0.62),
    (27, 0.5),
    (36, 0.6),
    (47, 0.78),
    (55, 0.6),
    (67, 0.46),
    (82, 0.4),
    (96, 0.42),
    (112, 0.28),
    (140, 0.16),
    (180, 0.02),
]
IVY = [
    (0, 0.97),
    (12, 0.78),
    (27, 0.6),
    (40, 0.72),
    (50, 0.82),
    (62, 0.66),
    (80, 0.5),
    (100, 0.44),
    (125, 0.3),
    (150, 0.2),
    (180, 0.03),
]


def oak():
    R = [
        (0, 0),
        (0.035, 0.04),
        (0.05, 0.1),
        (0.15, 0.15),
        (0.2, 0.2),
        (0.12, 0.235),
        (0.07, 0.28),
        (0.2, 0.33),
        (0.34, 0.42),
        (0.36, 0.45),
        (0.24, 0.455),
        (0.1, 0.5),
        (0.24, 0.55),
        (0.36, 0.66),
        (0.37, 0.69),
        (0.24, 0.675),
        (0.11, 0.7),
        (0.17, 0.77),
        (0.235, 0.86),
        (0.15, 0.845),
        (0.07, 0.87),
        (0.05, 0.94),
        (0, 1.0),
    ]
    a = np.array(R, float)
    return np.concatenate([a, (a * [-1, 1] + [0, 0.012])[::-1]])


def ginkgo():
    t = np.linspace(-66, 66, 120)
    r = (
        0.98
        + 0.025 * np.sin(t * 0.31)
        + 0.015 * np.sin(t * 0.83 + 1)
        - 0.26 * np.exp(-((t / 3.2) ** 2))
        - 0.1 * (abs(t) / 66) ** 4
    )
    p = np.stack([np.sin(t * D) * r, np.cos(t * D) * r], 1) * 0.92
    return np.concatenate([[[0.02, 0]], [[-0.02, 0]], p])


def pinnate_lines(n, w, y0=0.08, y1=0.92, ang=48, s=0.55):
    L = [(0, 0, 0, 1, 0.014, 0.004, 1.0)]
    for i in range(n):
        y = y0 + (y1 - y0) * (i + 0.5) / n
        l = w * math.sin(min(1, (1 - y) * 1.6 + 0.15) * math.pi / 2)
        for q in (1, -1):
            L.append(
                (
                    0,
                    y - 0.02 * q,
                    q * l * math.sin(ang * D) * 1.25,
                    y - 0.02 * q + l * math.cos(ang * D) * 1.1,
                    0.008,
                    0.003,
                    s,
                )
            )
    return L


def palmate_lines(angs, s=0.6):
    L = [(0, 0, 0, 0.95, 0.014, 0.004, 1.0)]
    for a, l in angs:
        for q in (1, -1):
            ex, ey = q * math.sin(a * D) * l, math.cos(a * D) * l
            L.append((0, 0, ex, ey, 0.012, 0.004, 0.9))
            for k in (0.4, 0.6, 0.78):
                L.append(
                    (
                        ex * k,
                        ey * k,
                        ex * k + math.sin((a * q + 38) * D) * 0.16 * (1.1 - k),
                        ey * k + math.cos((a * q + 38) * D) * 0.16 * (1.1 - k),
                        0.006,
                        0.003,
                        s,
                    )
                )
                L.append(
                    (
                        ex * k,
                        ey * k,
                        ex * k + math.sin((a * q - 38) * D) * 0.16 * (1.1 - k),
                        ey * k + math.cos((a * q - 38) * D) * 0.16 * (1.1 - k),
                        0.006,
                        0.003,
                        s,
                    )
                )
    for k in (0.3, 0.45, 0.6, 0.75):
        for q in (1, -1):
            L.append((0, k * 0.95, q * 0.16 * (1.1 - k), k * 0.95 + 0.15 * (1.1 - k) + 0.04, 0.006, 0.003, s))
    return L


def compound(npairs, lw, ll):
    """honey locust: many small oblong leaflets along a rachis; returns mask and vein field directly"""
    m = np.zeros((MASTER * 2, MASTER * 2), np.uint8)
    S = MASTER * 2
    h = np.zeros((MASTER, MASTER), np.float32)
    X, Y = grid()
    P = lambda x, y: (int((x + 0.62) / 1.24 * S * 16), int((y + 0.2) / 1.24 * S * 16))
    r = RNG(3)
    cv2.line(m, P(0, -0.02), P(0, 0.97), 255, 5, cv2.LINE_AA, 4)
    for i in range(npairs):
        y = 0.1 + 0.86 * i / (npairs - 1)
        k = math.sin((0.25 + 0.75 * (1 - i / npairs)) * math.pi / 2) * (1 if i else 0.75)
        for q in (1, -1):
            a = q * (78 - 26 * i / npairs + r.normal(0, 5)) * D
            dx, dy = math.sin(a), math.cos(a)
            l = ll * k * r.uniform(0.88, 1.08)
            c = (q * 0.008 + dx * l * 0.5, y + dy * l * 0.5 + 0.008 * q)
            cv2.ellipse(
                m,
                P(*c),
                (int(l * 0.5 / 1.24 * S * 16), int(lw * 0.5 * k / 1.24 * S * 16)),
                90 - a / D,
                0,
                360,
                255,
                -1,
                cv2.LINE_AA,
                4,
            )
            t = np.clip((X - q * 0.008) * dx + (Y - y) * dy, 0, l)
            d = np.hypot(X - q * 0.008 - dx * t, Y - y - dy * t)
            h = np.maximum(h, np.exp(-((d / 0.006) ** 2)) * 0.8)
    return cv2.resize(m, (MASTER, MASTER), interpolation=cv2.INTER_AREA).astype(np.float32) / 255, h


def petals(n, w, gap=0.0, notch=0.0, seed=0):
    """five-petal flower seen from the front, centred on (0, .42); veins field = darker eye"""
    X, Y = grid()
    Y = Y - 0.42
    a = np.arctan2(X, Y)
    r = np.hypot(X, Y) / 0.52
    k = np.cos((a * n) % (2 * math.pi) - math.pi) * -1
    edge = 0.62 + 0.38 * np.clip(k + w, 0, 1) ** 0.55 - notch * np.clip(k - 0.9, 0, 0.1) * 10
    m = np.clip((edge - r) * 40 + 0.5, 0, 1).astype(np.float32)
    return m, np.exp(-((r / 0.2) ** 2)).astype(np.float32)


def master(name):
    X, Y = grid()
    f = dict(
        norway=lambda: (raster(polar(MAPLE_N)), veins(palmate_lines([(48, 0.8), (100, 0.56)]), X, Y)),
        silver=lambda: (raster(polar(MAPLE_S)), veins(palmate_lines([(45, 0.86), (94, 0.56)]), X, Y)),
        red=lambda: (raster(polar(MAPLE_R, 0.035)), veins(palmate_lines([(47, 0.74), (98, 0.4)]), X, Y)),
        oak=lambda: (raster(oak()), veins(pinnate_lines(5, 0.36, 0.12, 0.9), X, Y)),
        ginkgo=lambda: (
            raster(ginkgo()),
            veins(
                [
                    (0, 0, math.sin(a * D) * 0.95, math.cos(a * D) * 0.95, 0.004, 0.006, 0.5)
                    for a in np.linspace(-62, 62, 25)
                ],
                X,
                Y,
            ),
        ),
        linden=lambda: (
            raster(
                simple(0.45, [0, 0.82, 0.98, 1, 0.95, 0.86, 0.74, 0.6, 0.44, 0.28, 0.13, 0.05, 0], 26, 0.02)
                + np.array([0, -0.02])
            ),
            veins(pinnate_lines(6, 0.4, 0.02, 0.85), X, Y),
        ),
        elm=lambda: (
            raster(
                simple(0.29, [0, 0.62, 0.86, 0.97, 1, 0.98, 0.9, 0.78, 0.62, 0.42, 0.2, 0.07, 0], 30, 0.022, asym=0.1)
            ),
            veins(pinnate_lines(13, 0.27, 0.03, 0.93, 50, 0.75), X, Y),
        ),
        ovate=lambda: (
            raster(simple(0.33, [0, 0.6, 0.86, 0.98, 1, 0.95, 0.85, 0.72, 0.56, 0.38, 0.2, 0.07, 0])),
            veins(pinnate_lines(7, 0.3), X, Y),
        ),
        apple=lambda: (
            raster(simple(0.29, [0, 0.5, 0.82, 0.96, 1, 0.97, 0.9, 0.78, 0.62, 0.42, 0.22, 0.08, 0], 22, 0.018)),
            veins(pinnate_lines(6, 0.27), X, Y),
        ),
        cherry=lambda: (
            raster(simple(0.26, [0, 0.42, 0.74, 0.92, 1, 1, 0.95, 0.84, 0.68, 0.48, 0.24, 0.06, 0], 30, 0.016)),
            veins(pinnate_lines(8, 0.25), X, Y),
        ),
        birch=lambda: (
            raster(simple(0.36, [0, 0.72, 0.97, 1, 0.92, 0.8, 0.67, 0.53, 0.38, 0.25, 0.13, 0.05, 0], 18, 0.04)),
            veins(pinnate_lines(7, 0.32), X, Y),
        ),
        box=lambda: (
            raster(simple(0.27, [0, 0.55, 0.82, 0.95, 1, 1, 0.98, 0.92, 0.84, 0.7, 0.5, 0.25, 0])),
            veins([(0, 0, 0, 0.95, 0.02, 0.008, 1.0)], X, Y),
        ),
        locust=lambda: compound(12, 0.1, 0.24),
        ivy=lambda: (raster(polar(IVY, 0.02)), veins(palmate_lines([(50, 0.78), (100, 0.4)]), X, Y)),
        blossom=lambda: petals(5, 0.55, notch=0.05),
        floret=lambda: petals(4, 0.7),
        petunia=lambda: petals(5, 1.1),
    )
    return f[name]()


# ---------------------------------------------------------------- laying leaves out on a card
class Card:
    """x across, y along the twig, z toward the viewer, all in metres"""

    def __init__(s, wid, ln):
        s.w, s.l = wid, ln
        s.z = np.full((N, N), -9.0, np.float32)
        s.id = np.zeros((N, N), np.float32)
        s.sh = np.zeros((N, N), np.float32)
        s.nx = np.zeros((N, N), np.float32)
        s.ny = np.zeros((N, N), np.float32)
        s.m = np.zeros((N, N), bool)
        s.tw = np.zeros((N, N), np.uint8)
        s.pe = np.zeros((N, N), np.uint8)
        s.layers = np.zeros((N, N), np.uint8)

    def px(s, x, y):
        return (x / s.w + 0.5) * N, y / s.l * N

    def twig(s, p0, p1, r0, r1, n=6, petiole=False):
        """tapered stick; thinner than a texel gets widened, the shader never sees less than about 2 mm. Leaf stalks are painted faint: that is how the shader tells them from twigs and drops them with the leaves"""
        for i in range(n):
            a, b = i / n, (i + 1) / n
            q = [np.array(p0) + (np.array(p1) - np.array(p0)) * t for t in (a, b)]
            r = max(0.0011, r0 + (r1 - r0) * (a + b) / 2)
            A = [s.px(*v[:2]) for v in q]
            cv2.line(
                s.pe if petiole else s.tw,
                tuple(int(v * 16) for v in A[0]),
                tuple(int(v * 16) for v in A[1]),
                46 if petiole else 255,
                max(1, round(2 * r / s.w * N)),
                cv2.LINE_AA,
                4,
            )

    def leaf(s, M, p, ang, size, roll, pitch, idv, fold=0.35, droop=0.5, z0=0.0, vein=0.02, shade=1.0, wave=0.0):
        """M = (mask, veins); p = base; ang = direction in the card plane from +y; roll/pitch tilt it out of the plane; the blade is folded along the midrib and droops to the tip"""
        ca, sa, cr, sr, cp, sp = (
            math.cos(ang),
            math.sin(ang),
            math.cos(roll),
            math.sin(roll),
            math.cos(pitch),
            math.sin(pitch),
        )
        # leaf axes in card space: X across the blade, Y along it, Z its normal
        Yv = np.array([sa * cp, ca * cp, sp])
        X0 = np.array([ca, -sa, 0.0])
        Z0 = np.cross(X0, Yv)
        Xv = X0 * cr + Z0 * sr
        Zv = np.cross(Xv, Yv)
        c = [np.array(p[:3]) + size * (Xv * x + Yv * y) for x in (-0.62, 0.62) for y in (-0.2, 1.05)]
        q = np.array([s.px(v[0], v[1]) for v in c])
        x0, y0 = np.floor(q.min(0) - 14).astype(int)
        x1, y1 = np.ceil(q.max(0) + 14).astype(int)
        x0, y0, x1, y1 = max(0, x0), max(0, y0), min(N, x1), min(N, y1)
        if x1 <= x0 or y1 <= y0:
            return
        gx, gy = np.meshgrid(
            ((np.arange(x0, x1) + 0.5) / N - 0.5) * s.w - p[0], (np.arange(y0, y1) + 0.5) / N * s.l - p[1]
        )
        det = Xv[0] * Yv[1] - Xv[1] * Yv[0]
        if abs(det) < 0.3:
            return  # seen almost edge-on: the drooping blade would fold over itself
        gx, gy = gx / size, gy / size
        zz = 0.0
        H = lambda a, b: (
            fold * np.sqrt(a * a + 0.0016)
            - droop * np.maximum(b, 0) ** 2 * 0.5
            + wave * np.sin(b * 11 + a * 5) * abs(a)
        )
        for _ in range(4):
            ex, ey = gx - zz * Zv[0], gy - zz * Zv[1]
            a = (ex * Yv[1] - ey * Yv[0]) / det
            b = (ey * Xv[0] - ex * Xv[1]) / det
            zz = H(a, b)
        mx, my = (
            ((a + 0.62) / 1.24 * MASTER - 0.5).astype(np.float32),
            ((b + 0.2) / 1.24 * MASTER - 0.5).astype(np.float32),
        )
        al = cv2.remap(M[0], mx, my, cv2.INTER_LINEAR, borderValue=0)
        ve = cv2.remap(M[1], mx, my, cv2.INTER_LINEAR, borderValue=0)
        Z = p[2] + z0 + size * (a * Xv[2] + b * Yv[2] + zz * Zv[2])
        R = np.s_[y0:y1, x0:x1]
        hit = (al > 0.5) & (Z > s.z[R])
        s.layers[R] += (al > 0.5).astype(np.uint8)
        dzx = fold * a / np.sqrt(a * a + 0.0016) + wave * np.sin(b * 11 + a * 5) * np.sign(a)
        dzy = -droop * np.maximum(b, 0) + wave * 11 * np.cos(b * 11 + a * 5) * abs(a)
        gyv, gxv = np.gradient(ve)
        k = vein * 36
        nl = np.stack([-dzx - gxv * k, -dzy - gyv * k, np.ones_like(a)], -1)
        nl /= np.linalg.norm(nl, axis=-1, keepdims=True)
        n = nl[..., :1] * Xv + nl[..., 1:2] * Yv + nl[..., 2:] * Zv
        back = n[..., 2:] < 0
        n = np.where(back, -n, n)
        sh = shade * (1 + 0.16 * ve) * np.where(back[..., 0], 1.08, 1.0)
        s.z[R] = np.where(hit, Z, s.z[R])
        s.m[R] |= hit
        s.id[R] = np.where(hit, idv, s.id[R])
        s.sh[R] = np.where(hit, sh, s.sh[R])
        s.nx[R] = np.where(hit, n[..., 0], s.nx[R])
        s.ny[R] = np.where(hit, n[..., 1], s.ny[R])

    def needle(s, p0, p1, w, idv, n, shade=1.0):
        A, B = s.px(*p0[:2]), s.px(*p1[:2])
        x0, y0 = int(max(0, min(A[0], B[0]) - 4)), int(max(0, min(A[1], B[1]) - 4))
        x1, y1 = int(min(N, max(A[0], B[0]) + 5)), int(min(N, max(A[1], B[1]) + 5))
        if x1 - x0 < 2 or y1 - y0 < 2:
            return
        m = np.zeros((y1 - y0, x1 - x0), np.uint8)
        f = lambda v: (int((v[0] - x0) * 16), int((v[1] - y0) * 16))
        cv2.line(m, f(A), f(B), 255, max(1, round(w / s.w * N)), cv2.LINE_AA, 4)
        R = np.s_[y0:y1, x0:x1]
        Z = (p0[2] + p1[2]) / 2
        hit = (m > 100) & (Z > s.z[R])
        s.z[R] = np.where(hit, Z, s.z[R])
        s.m[R] |= hit
        s.id[R] = np.where(hit, idv, s.id[R])
        s.sh[R] = np.where(hit, shade, s.sh[R])
        s.nx[R] = np.where(hit, n[0], s.nx[R])
        s.ny[R] = np.where(hit, n[1], s.ny[R])

    def finish(s, depth=0.05):
        """contact shade between overlapping leaves, then a filtered downsample that never mixes in background values"""
        m = s.m.astype(np.float32)
        z = np.where(s.m, s.z, 0.0)
        occ = np.zeros_like(m)
        for sig in (5, 14, 30):
            bw = cv2.GaussianBlur(m, (0, 0), sig) + 1e-4
            bz = cv2.GaussianBlur(z * m, (0, 0), sig) / bw
            occ += np.clip((bz - s.z) / depth, 0, 1) * np.minimum(1, bw * 1.3)
        sh = s.sh * (1 - 0.5 * np.clip(occ / 1.7, 0, 1))
        d = lambda a: cv2.resize(a.astype(np.float32), (CELL, CELL), interpolation=cv2.INTER_AREA)
        A = d(m)
        q = [d(v * m) / np.maximum(A, 1e-4) for v in (s.id, sh, s.nx, s.ny)]
        tw = d(np.maximum(s.tw, s.pe) / 255.0)
        q = [spread(v, A > 0.02) for v in q]
        return A, tw, *q


def spread(v, ok):
    """push values outwards into empty texels so that filtering and small mips stay clean"""
    v, w = v * ok, ok.astype(np.float32)
    for sig in (1.5, 4, 12, 40):
        b = cv2.GaussianBlur(v * (w > 0), (0, 0), sig)
        k = cv2.GaussianBlur((w > 0).astype(np.float32), (0, 0), sig)
        f = (w <= 0) & (k > 1e-3)
        v = np.where(f, b / np.maximum(k, 1e-3), v)
        w = np.where(f, 1, w)
    return np.where(w > 0, v, 0.5)


# ---------------------------------------------------------------- twigs
def broadleaf(c, M, r, o):
    """a shoot with side shoots; leaves opposite, alternate or on spurs; petioles let them hang; big leaves outside, small at the tip"""
    ln, wid, size = c.l, c.w, o['size']
    bend = r.normal(0, 0.18)
    pts = []
    k = 9
    for i in range(k + 1):
        t = i / k
        pts.append(np.array([bend * wid * 0.5 * math.sin(t * 2.2) * t, ln * o.get('stem', 0.8) * t, 0.0]))
    for a, b, t in zip(pts, pts[1:], np.arange(k) / k):
        c.twig(a, b, o['twig'] * (1 - 0.6 * t), o['twig'] * (1 - 0.6 * (t + 1 / k)), 1)
    at = lambda t: (
        pts[min(k - 1, int(t * k))]
        + (pts[min(k - 1, int(t * k)) + 1] - pts[min(k - 1, int(t * k))]) * (t * k - min(k - 1, int(t * k)))
    )
    shoots = [(lambda t: at(t), 0.0, 1.0)]
    for i in range(o['side']):
        t0 = 0.12 + 0.72 * (i + r.uniform(0.2, 0.8)) / o['side']
        sgn = (1 if i % 2 else -1) * (1 if r.random() > 0.1 else -1)
        a = sgn * r.uniform(*o.get('sang', (38, 62))) * D
        L = ln * r.uniform(0.26, 0.42) * (1.12 - t0 * 0.6) * o.get('slen', 1)
        b0 = at(t0)
        e = b0 + np.array([math.sin(a), math.cos(a), r.normal(0, 0.15)]) * L
        e[0] = np.clip(e[0], -wid * 0.42, wid * 0.42)
        c.twig(b0, e, o['twig'] * 0.6, o['twig'] * 0.32, 4)
        shoots.append(((lambda t, b0=b0, e=e: b0 + (e - b0) * t), a, 0.5))
    # flat list of leaf positions, outer ones last so they end up on top
    J = []
    for f, a0, w in shoots:
        n = max(2, round(o['n'] * w))
        for i in range(n):
            t = (i + 0.6) / n
            sides = (1, -1) if o.get('opposite') else ((1 if i % 2 else -1),)
            for q in sides:
                J.append(
                    (f(min(1, t * (1 - 0.02))), a0 + q * r.uniform(*o.get('lang', (35, 80))) * D * (1.15 - 0.8 * t), t)
                )
        J.append((f(1.0), a0 + r.normal(0, 0.12), 1.0))
    r.shuffle(J)
    J.sort(key=lambda j: j[2] * 0.5 + r.random())
    for b, a, t in J:
        L = size * r.uniform(0.72, 1.12) * (1.08 - 0.3 * t * o.get('taper', 1))
        pl = o['petiole'] * size * r.uniform(0.6, 1.2)
        d = np.array([math.sin(a), math.cos(a), 0.0])
        e = b + d * pl + np.array([0, 0, r.uniform(-0.2, 1.0) * 0.35 * size])
        mid = e + d * L * 0.5
        # keep leaves on the card: turn them inwards instead of cutting them
        for _ in range(8):
            tip = e + d * L
            if (
                abs(tip[0]) < wid * 0.485
                and 0.01 * ln < tip[1] < ln * 0.985
                and abs(mid[0] + d[1] * L * 0.36) < wid * 0.49
                and abs(mid[0] - d[1] * L * 0.36) < wid * 0.49
            ):
                break
            to = np.array([-e[0], ln * 0.52 - e[1]])
            a += 0.3 * np.sign(math.sin(math.atan2(to[0], to[1]) - a))
            d = np.array([math.sin(a), math.cos(a), 0.0])
            e = b + d * pl + np.array([0, 0, e[2] - b[2]])
            mid = e + d * L * 0.5
        else:
            L *= 0.72
        if pl > 0.004:
            c.twig(b, e, 0.0009, 0.0009, 2, True)
        rp = o.get('roll', 28)
        c.leaf(
            M,
            e,
            a,
            L,
            r.normal(0, rp) * D,
            r.normal(-8, o.get('pitch', 26)) * D,
            r.random(),
            fold=r.uniform(*o.get('fold', (0.12, 0.5))),
            droop=r.uniform(*o.get('droop', (0.1, 0.9))),
            vein=o.get('vein', 0.03),
            shade=r.uniform(0.9, 1.08),
            wave=o.get('wave', 0.06) * r.uniform(-1, 1),
        )


def spruce(c, M, r, o):
    """flat spray: leading shoot and side shoots, needles standing all round every shoot"""
    ln, wid = c.l, c.w
    S = [((0, 0, 0), (r.normal(0, 0.02), ln * 0.93, 0), 1.0)]
    for i in range(9):
        t = 0.06 + 0.8 * i / 9
        q = 1 if i % 2 else -1
        a = q * r.uniform(40, 58) * D
        L = min(ln * 0.46 * (1.05 - t * 0.85), wid * 0.47 / abs(math.sin(a)))
        b = np.array([0, ln * 0.93 * t, 0])
        e = b + np.array([math.sin(a) * L, math.cos(a) * L, r.normal(0, 0.02)])
        S.append((b, e, 0.8))
        if L > 0.16:
            for w in (0.45, 0.72):
                bb = b + (e - b) * w
                aa = a - q * r.uniform(35, 50) * D * (1 if w < 0.6 else -1)
                S.append((bb, bb + np.array([math.sin(aa), math.cos(aa), 0]) * L * 0.36, 0.7))
    for b, e, k in S:
        b, e = np.array(b, float), np.array(e, float)
        L = np.linalg.norm(e - b)
        d = (e - b) / L
        side = np.array([d[1], -d[0], 0.0])
        c.twig(b, e, 0.0028 * k, 0.0016 * k, 3)
        up = np.array([0, 0, 1.0])
        for i in range(int(L / 0.00115)):
            t = r.random()
            ph = r.uniform(0, 2 * math.pi)
            out = side * math.cos(ph) + up * math.sin(ph)
            nl = o['needle'] * r.uniform(0.8, 1.1) * (1 if t < 0.93 else 0.85)
            p = b + d * L * t
            v = d * r.uniform(0.45, 0.75) + out * 0.8
            v = v / np.linalg.norm(v)
            q = p + v * nl
            if abs(q[0]) > wid * 0.495 or q[1] > ln * 0.995 or q[1] < 0:
                continue
            nn = out * 0.9 + up * 0.5
            nn = nn / np.linalg.norm(nn)
            c.needle(
                p,
                q,
                o['nw'],
                min(1, max(0, 0.5 + 0.22 * r.normal() + 0.25 * (t - 0.5))),
                nn,
                0.62 + 0.38 * (math.sin(ph) * 0.5 + 0.5) + (0.12 if t > 0.85 else 0),
            )


def pine(c, M, r, o):
    """brushes of long soft needles at the shoot ends"""
    ln, wid = c.l, c.w
    S = [((0, 0, 0), (0, ln * 0.6, 0))]
    for i in range(4):
        t = 0.15 + 0.55 * i / 4
        q = 1 if i % 2 else -1
        a = q * r.uniform(34, 55) * D
        b = np.array([0, ln * 0.6 * t, 0])
        S.append((b, b + np.array([math.sin(a), math.cos(a), 0]) * ln * r.uniform(0.24, 0.34)))
    for b, e in S:
        b, e = np.array(b, float), np.array(e, float)
        L = np.linalg.norm(e - b)
        d = (e - b) / L
        side = np.array([d[1], -d[0], 0.0])
        up = np.array([0, 0, 1.0])
        c.twig(b, e, 0.004, 0.0025, 3)
        for i in range(o['fasc']):
            t = 1 - 0.62 * r.random() ** 1.5
            ph = r.uniform(0, 2 * math.pi)
            out = side * math.cos(ph) + up * math.sin(ph)
            v0 = d * r.uniform(0.5, 1.5) * (1.3 if t > 0.93 else 1) + out
            p = b + d * L * t
            idv = r.random()
            for j in range(3):
                v = v0 + r.normal(0, 0.12, 3)
                v = v / np.linalg.norm(v)
                q = p + v * o['needle'] * r.uniform(0.8, 1.1)
                if abs(q[0]) > wid * 0.495 or q[1] > ln * 0.995 or q[1] < 0:
                    continue
                nn = out * 0.7 + up * 0.7
                c.needle(p, q, o['nw'], idv, nn / np.linalg.norm(nn), 0.6 + 0.4 * (math.sin(ph) * 0.5 + 0.5))


def cedar(c, M, r, o):
    """flat fans of scale-leaved twigs"""

    def go(b, a, L, w, depth):
        n = max(3, int(L / 0.012))
        p = np.array(b, float)
        aa = a
        for i in range(n):
            t = i / n
            aa += r.normal(0, 0.035)
            q = p + np.array([math.sin(aa), math.cos(aa), 0.0]) * L / n
            if abs(q[0]) > wid * 0.492 or not 0 <= q[1] < ln * 0.992:
                return
            c.needle(
                p,
                q,
                w * (1 - 0.35 * t),
                np.clip(0.5 + 0.2 * r.normal(), 0, 1),
                np.array([r.normal(0, 0.25), r.normal(0, 0.2), 0.9]),
                0.82 + 0.3 * t * (depth > 0),
            )
            p = q
            if depth < 3 and i > 0:
                s = 1 if i % 2 else -1
                go(
                    p + [0, 0, 0.001 * depth],
                    aa + s * r.uniform(28, 46) * D,
                    L * (0.52 if depth == 0 else 0.42) * (1.05 - t),
                    w * 0.86,
                    depth + 1,
                )

    ln, wid = c.l, c.w
    c.twig((0, 0, -0.01), (0, ln * 0.5, -0.01), 0.002, 0.001)
    for a, x in ((-0.5, 0), (0.5, 0), (-0.18, 0), (0.2, 0.0), (0, 0)):
        go(
            (x, ln * r.uniform(0, 0.12), r.normal(0, 0.004)),
            a + r.normal(0, 0.08),
            ln * r.uniform(0.78, 0.95),
            0.0042,
            1,
        )


def blossoms(c, M, r, o):
    """flowers in bunches along the same kind of shoot, a few young leaves between them"""
    ln, wid = c.l, c.w
    c.twig((0, 0, 0), (0, ln * 0.85, 0), o['twig'], o['twig'] * 0.5, 6)
    B = [(np.array([0, ln * t, 0.0]), 0) for t in np.linspace(0.12, 0.84, o['bunch'])]
    for i in range(4):
        t = 0.15 + 0.15 * i
        q = 1 if i % 2 else -1
        e = np.array([q * wid * r.uniform(0.24, 0.34), ln * (t + 0.2), 0.0])
        c.twig((0, ln * t, 0), e, o['twig'] * 0.6, o['twig'] * 0.4, 3)
        B += [(np.array([0, ln * t, 0.0]) + (e - np.array([0, ln * t, 0.0])) * k, 0) for k in (0.55, 1.0)]
    J = [
        (b + np.array([*r.normal(0, o['spread'], 2), r.uniform(0, 0.05)]), r.random())
        for b, _ in B
        for _ in range(o['per'])
    ]
    if 'leaf' in o:
        L = master(o['leaf'])
        for b, _ in B:
            for _ in range(o.get('leaves', 1)):
                a = r.uniform(-2, 2)
                c.leaf(
                    L,
                    (b[0], b[1], -0.02),
                    a,
                    o['lsize'] * r.uniform(0.6, 1.1),
                    r.normal(0, 25) * D,
                    r.normal(0, 25) * D,
                    r.uniform(0.0, 0.12),
                    shade=0.45,
                )
    for p, z in sorted(J, key=lambda j: j[1]):
        s = o['size'] * r.uniform(0.85, 1.1)
        a = r.uniform(0, 6.28)
        d = np.array([math.sin(a), math.cos(a)]) * s * 0.42
        if abs(p[0]) < wid * 0.47 - s * 0.5 and s * 0.5 < p[1] < ln * 0.98 - s * 0.5:
            c.leaf(
                M,
                (p[0] - d[0], p[1] - d[1], p[2]),
                a,
                s,
                r.normal(0, 24) * D,
                r.normal(0, 24) * D,
                r.uniform(0.3, 1),
                fold=0.1,
                droop=-0.2,
                vein=0.0,
                shade=r.uniform(0.92, 1.04),
                wave=0.0,
            )


def heads(c, M, r, o):
    """round flower heads (hydrangea) or cones (lilac panicles) of small florets over leaves"""
    ln, wid = c.l, c.w
    c.twig((0, 0, -0.03), (0, ln * 0.7, -0.03), 0.003, 0.002)
    if 'leaf' in o:
        L = master(o['leaf'])
        for _ in range(o['leaves']):
            a = r.uniform(-1.9, 1.9)
            b = (r.normal(0, 0.02), ln * r.uniform(0.1, 0.55), -0.04)
            c.leaf(
                L,
                b,
                a,
                o['lsize'] * r.uniform(0.8, 1.1),
                r.normal(0, 25) * D,
                r.normal(-10, 20) * D,
                r.uniform(0, 0.12),
                shade=0.5,
                droop=0.6,
            )
    for hx, hy, hr, hl in o['heads']:
        hx, hy = hx * wid + r.normal(0, 0.008), hy * ln + r.normal(0, 0.008)
        for _ in range(o['per']):
            u, v = r.uniform(-1, 1), r.uniform(-1, 1)
            k = 1 - (0.72 * (v * 0.5 + 0.5) if hl > 1.2 else 0)
            if u * u + (v * v if hl <= 1.2 else 0) > 1:
                continue
            z = math.sqrt(max(0, 1 - u * u - (v * v if hl <= 1.2 else 0)))
            p = (hx + u * hr * k, hy + v * hr * hl, z * hr)
            s = o['size'] * r.uniform(0.8, 1.15)
            a = r.uniform(0, 6.28)
            c.leaf(
                M,
                (p[0] - math.sin(a) * s * 0.42, p[1] - math.cos(a) * s * 0.42, p[2]),
                a,
                s,
                u * 0.9 + r.normal(0, 0.2),
                -v * 0.5 + r.normal(0, 0.2),
                r.uniform(0.3, 1),
                fold=0.1,
                droop=-0.1,
                vein=0.0,
                shade=0.72 + 0.3 * z,
            )


def spray(ln, wid, r, o):
    """a twig in winter as sticks (x0, y0, x1, y1, radius, radius): shoots leave in pairs (maple, ash) or by turns (elm, linden, oak), get thinner and shorter toward the tip, bend back into line and end in a bud"""
    S = []
    inside = lambda q: (
        0 <= q[1] < ln * 0.985 and abs(q[0]) / wid < min(0.485, 0.2 + q[1] / ln, 1.28 - q[1] / ln)
    )  # the outline of bare cards in src/vegetation/leaf.surface.wgsl

    def shoot(q, a, L, w, depth):
        n = max(2, round(L / (o['gap'] * (1 - 0.15 * depth))))
        k = r.integers(2)
        d = np.array([math.sin(a), math.cos(a)])
        for i in range(n):
            t = (i + 1) / n
            side = 1 if (i + k) % 2 else -1
            aim = a + (0 if o['pair'] else 0.17 * side) + r.normal(0, 0.07)
            d = np.array([math.sin(aim), math.cos(aim)])
            e = q + d * L / n
            if not inside(e):
                break
            S.append((*q, *e, w * (1 - 0.5 * i / n), w * (1 - 0.5 * t)))
            q = e
            a *= 0.94
            if depth < 3 and t < 0.96:
                for s in (1, -1) if o['pair'] else (side,):
                    l = L * r.uniform(*o['share']) * (1.12 - t)
                    if r.random() < o['fill'] and l > 0.025:
                        shoot(q, a + s * r.uniform(*o['ang']) * D, l, w * 0.72, depth + 1)
        if inside(q + d * 0.009):
            S.append((*q, *(q + d * 0.009), w * 0.95, w * 0.3))

    shoot(np.zeros(2), r.normal(0, 0.05), ln * 0.96, o['twig'], 0)
    return S


def bare(c, M, r, o):
    for x0, y0, x1, y1, r0, r1 in spray(c.l, c.w, r, o):
        c.twig((x0, y0, 0), (x1, y1, 0), r0, r1, 1)


# name: (card width, length in metres, painter, single leaf, options)
B = broadleaf
LAYERS = {
    'norway_maple': (
        0.62,
        0.66,
        B,
        'norway',
        dict(size=0.13, petiole=0.5, n=6, side=5, opposite=True, twig=0.0026, vein=0.035),
    ),
    'honey_locust': (
        0.62,
        0.72,
        B,
        'locust',
        dict(
            size=0.2,
            petiole=0.04,
            n=9,
            side=7,
            twig=0.002,
            fold=(0, 0.16),
            droop=(0.1, 0.5),
            lang=(30, 75),
            vein=0.02,
            roll=24,
        ),
    ),
    'silver_maple': (
        0.62,
        0.74,
        B,
        'silver',
        dict(size=0.125, petiole=0.6, n=7, side=5, opposite=True, twig=0.0023, vein=0.03),
    ),
    'little_leaf_linden': (0.54, 0.6, B, 'linden', dict(size=0.072, petiole=0.5, n=14, side=9, twig=0.002, vein=0.03)),
    'red_maple': (
        0.56,
        0.62,
        B,
        'red',
        dict(size=0.105, petiole=0.6, n=8, side=6, opposite=True, twig=0.0022, vein=0.03),
    ),
    'ginkgo': (
        0.34,
        0.6,
        B,
        'ginkgo',
        dict(
            size=0.066,
            petiole=0.7,
            n=46,
            side=0,
            twig=0.0036,
            lang=(20, 135),
            taper=0.3,
            stem=0.9,
            vein=0.012,
            fold=(0, 0.25),
            droop=(-0.2, 0.3),
        ),
    ),
    'elm': (
        0.5,
        0.66,
        B,
        'elm',
        dict(size=0.094, petiole=0.08, n=13, side=9, twig=0.0018, vein=0.04, lang=(45, 70), roll=20, pitch=18),
    ),
    'oak': (0.62, 0.66, B, 'oak', dict(size=0.17, petiole=0.16, n=8, side=6, twig=0.003, vein=0.03, lang=(30, 75))),
    'ivory_silk_lilac': (
        0.42,
        0.46,
        B,
        'ovate',
        dict(size=0.095, petiole=0.15, n=7, side=6, opposite=True, twig=0.0024, vein=0.025),
    ),
    'spruce': (0.46, 0.62, spruce, None, dict(needle=0.027, nw=0.0021)),
    'white_pine': (0.42, 0.42, pine, None, dict(needle=0.105, nw=0.0014, fasc=84)),
    'crabapple': (0.38, 0.44, B, 'apple', dict(size=0.066, petiole=0.3, n=14, side=10, twig=0.0022, vein=0.025)),
    'cherry': (
        0.42,
        0.5,
        B,
        'cherry',
        dict(size=0.092, petiole=0.18, n=11, side=8, twig=0.0022, vein=0.025, droop=(0.3, 1.1)),
    ),
    'white_cedar': (0.32, 0.4, cedar, None, {}),
    'birch': (
        0.42,
        0.56,
        B,
        'birch',
        dict(size=0.062, petiole=0.35, n=14, side=10, twig=0.0014, vein=0.03, droop=(0.2, 0.8)),
    ),
    'shrub': (0.32, 0.36, B, 'apple', dict(size=0.06, petiole=0.12, n=14, side=10, twig=0.002, vein=0.025)),
    'boxwood': (
        0.18,
        0.2,
        B,
        'box',
        dict(size=0.02, petiole=0.06, n=15, side=11, opposite=True, twig=0.0012, vein=0.02, fold=(0.3, 0.6), slen=1.2),
    ),
    'hydrangea': (
        0.34,
        0.34,
        B,
        'ovate',
        dict(size=0.13, petiole=0.15, n=3, side=3, opposite=True, twig=0.003, vein=0.035),
    ),
    'hedge': (
        0.24,
        0.26,
        B,
        'box',
        dict(size=0.036, petiole=0.06, n=13, side=10, opposite=True, twig=0.0014, vein=0.02, slen=1.15),
    ),
    'flowers': (0.24, 0.24, B, 'ovate', dict(size=0.054, petiole=0.2, n=10, side=7, twig=0.0018, vein=0.02)),
    'ivy': (
        0.4,
        0.42,
        B,
        'ivy',
        dict(size=0.105, petiole=0.5, n=6, side=4, twig=0.0018, vein=0.03, roll=14, pitch=12, lang=(20, 70)),
    ),
    'crabapple_bloom': (
        0.38,
        0.44,
        blossoms,
        'blossom',
        dict(size=0.034, bunch=6, per=7, spread=0.034, twig=0.0022, leaf='apple', lsize=0.035),
    ),
    'cherry_bloom': (0.42, 0.5, blossoms, 'blossom', dict(size=0.034, bunch=7, per=8, spread=0.036, twig=0.0022)),
    'ivory_silk_lilac_bloom': (
        0.42,
        0.46,
        heads,
        'floret',
        dict(
            size=0.0125,
            per=420,
            heads=[(-0.12, 0.66, 0.045, 2.9), (0.16, 0.62, 0.04, 2.8), (0, 0.4, 0.03, 2.4)],
            leaf='ovate',
            leaves=9,
            lsize=0.09,
        ),
    ),
    'hydrangea_bloom': (
        0.34,
        0.34,
        heads,
        'floret',
        dict(
            size=0.024,
            per=170,
            heads=[(-0.17, 0.62, 0.068, 1.0), (0.2, 0.7, 0.062, 1.0), (0.1, 0.3, 0.05, 1.0)],
            leaf='ovate',
            leaves=9,
            lsize=0.12,
        ),
    ),
    'flowers_bloom': (
        0.24,
        0.24,
        blossoms,
        'petunia',
        dict(size=0.044, bunch=4, per=3, spread=0.036, twig=0.0018, leaf='ovate', lsize=0.045, leaves=3),
    ),
    'bare_pairs': (
        0.62,
        0.66,
        bare,
        None,
        dict(pair=True, gap=0.085, fill=0.5, share=(0.35, 0.72), ang=(36, 52), twig=0.003),
    ),
    'bare_turns': (
        0.56,
        0.66,
        bare,
        None,
        dict(pair=False, gap=0.055, fill=0.66, share=(0.3, 0.66), ang=(32, 54), twig=0.0025),
    ),
}


def litter(meta):
    """leaves on the ground, 4 x 4 cells of 256 px: two rows of single curled leaves, a row of clumps, a row of patches. Sizes: SIDE in src/vegetation/litter.surface.wgsl"""
    KIND = ['norway', 'red', 'norway', 'silver', 'oak', 'linden', 'elm', 'ginkgo']
    REAL = dict(norway=0.13, red=0.095, silver=0.11, oak=0.14, linden=0.075, elm=0.09, ginkgo=0.07, cherry=0.08)
    M = {k: master(k) for k in REAL}
    H = CELL // 2
    A = np.zeros((CELL * 2, CELL * 2, 6), np.float32)
    mix = ['norway'] * 4 + ['red'] * 3 + ['silver', 'oak', 'linden', 'linden', 'elm', 'elm', 'cherry', 'cherry']
    for k in range(16):
        r = RNG(900 + k)
        row = k // 4
        side = (0.105, 0.105, 0.27, 0.62)[row]
        c = Card(side, side)

        def drop(kind, x, y, size, flat, z):
            a = r.uniform(0, 6.283)
            d = np.array([math.sin(a), math.cos(a)]) * size * 0.44
            c.leaf(
                M[kind],
                (x - d[0], y - d[1], z),
                a,
                size,
                r.normal(0, flat) * D,
                r.normal(0, flat) * D,
                r.random(),
                fold=r.uniform(0.1, 0.7) * (1 if r.random() < 0.6 else -1),
                droop=r.uniform(-0.7, 0.9),
                vein=0.045,
                shade=r.uniform(0.78, 1.12),
                wave=r.uniform(-0.16, 0.16),
            )
            e = np.array([x, y]) - d
            c.twig((*e, 0), (*(e - d * r.uniform(0.3, 0.7)), 0), 0.0011, 0.0008, 2)

        if row < 2:
            drop(
                KIND[k],
                0,
                side * 0.5,
                side * dict(norway=0.7, silver=0.68, red=0.8, ginkgo=0.74, oak=0.86, linden=0.82).get(KIND[k], 0.92),
                14,
                0,
            )
        else:
            n = 7 if row == 2 else 46
            R = side * 0.5
            for i in range(n):
                q = R * math.sqrt((i + 0.3) / n) * (0.56 if row == 2 else 0.8)
                th = i * 2.4 + k + r.normal(0, 0.25)
                kind = mix[r.integers(len(mix))]
                drop(
                    kind,
                    math.cos(th) * q,
                    R + math.sin(th) * q,
                    REAL[kind] * r.uniform(0.75, 1.05),
                    15,
                    r.uniform(0, 0.02),
                )
        a, tw, idv, sh, nx, ny = c.finish(depth=0.012)
        half = lambda v: v.reshape(H, 2, H, 2).mean((1, 3))
        a2 = half(a)
        w = lambda v: half(v * (a + 1e-3)) / (a2 + 1e-3)
        y, x = row * H, (k % 4) * H
        A[y : y + H, x : x + H] = np.stack(
            [a2, w(idv), w(sh) / 1.4, w(nx) * 0.5 + 0.5, w(ny) * 0.5 + 0.5, half(tw)], -1
        )
    q = np.clip(A * 255 + 0.5, 0, 255).astype(np.uint8)
    for i, s in ((0, 'a'), (3, 'b')):
        cv2.imwrite(f'{OUT}/litter_{s}.webp', q[..., i : i + 3][..., ::-1], [cv2.IMWRITE_WEBP_QUALITY, 101])
    full = [[0, 0], [1, 0], [1, 0], [1, 1], [1, 1], [0, 1], [0, 1], [0, 0]]
    meta['litter'] = dict(
        wid=0.62,
        len=0.62,
        hull=[full] * 4,
        leafGain=gains(A[..., 0]),
        twigGain=gains(A[..., 5]),
        cover=round(float((A[..., 0] > 0.5).mean()), 3),
    )


def hull(m):
    """tight octagon (u, v) around the painted area: 8 corners, counter-clockwise from bottom-left"""
    y, x = np.nonzero(m)
    u, v = (x + 0.5) / CELL, (y + 0.5) / CELL
    g = 2.5 / CELL
    x0, x1, y0, y1 = u.min() - g, u.max() + g, max(0, v.min() - g), min(1, v.max() + g)
    a, b, c, d = (u + v).min() - 2 * g, (u + v).max() + 2 * g, (u - v).min() - 2 * g, (u - v).max() + 2 * g
    P = [(a - y0, y0), (d + y0, y0), (x1, x1 - d), (x1, b - x1), (b - y1, y1), (c + y1, y1), (x0, x0 - c), (x0, a - x0)]
    q = np.clip(np.array(P), [x0, y0], [x1, y1])
    return [[round(float(k), 4) for k in p] for p in q]


def gains(a):
    """alpha multiplier per mip so that the share of texels above one half stays what it is at full size"""
    want = (a > 0.5).mean()
    out = [1.0]
    a = a.reshape(a.shape[0] // 2, 2, a.shape[1] // 2, 2).mean((1, 3))
    for _ in range(8):
        lo, hi = 0.5, 6.0
        for _ in range(18):
            g = (lo + hi) / 2
            lo, hi = (g, hi) if (a * g > 0.5).mean() < want else (lo, g)
        out.append(round(float(np.clip((lo + hi) / 2, 0.7, 4.0)), 3))
        a = a.reshape(a.shape[0] // 2, 2, a.shape[1] // 2, 2).mean((1, 3)) if a.shape[0] > 1 else a
    return out


def build(name, meta):
    wid, ln, paint, leaf, o = LAYERS[name]
    M = master(leaf) if leaf else None
    A = np.zeros((CELL * 2, CELL * 2, 6), np.float32)
    hs = []
    for k in range(4):
        c = Card(wid, ln)
        paint(c, M, RNG(sum(map(ord, name)) * 7 + k), o)
        a, tw, idv, sh, nx, ny = c.finish(depth=0.03 if paint is B or paint is blossoms else 0.018)
        y, x = (k // 2) * CELL, (k % 2) * CELL
        hs.append(hull(np.maximum(a, tw) > 0.2))
        if paint is bare:
            sh, nx, ny = np.ones_like(a), np.zeros_like(a), np.zeros_like(a)
        A[y : y + CELL, x : x + CELL] = np.stack([a, idv, sh / 1.4, nx * 0.5 + 0.5, ny * 0.5 + 0.5, tw], -1)
    q = np.clip(A * 255 + 0.5, 0, 255).astype(np.uint8)
    for i, s in ((0, 'a'), (3, 'b')):
        cv2.imwrite(f'{OUT}/{name}_{s}.webp', q[..., i : i + 3][..., ::-1], [cv2.IMWRITE_WEBP_QUALITY, 101])
    # bare twigs are always drawn as the share of a pixel that they cover, so their mips stay plain averages
    meta[name] = dict(
        wid=wid,
        len=ln,
        hull=hs,
        leafGain=gains(A[..., 0]),
        twigGain=[1.0] * 9 if paint is bare else gains(A[..., 5]),
        cover=round(float((A[..., 0] > 0.5).mean()), 3),
    )
    return q


def sheet(names, path):
    T = []
    for n in names:
        a = cv2.imread(f'{OUT}/{n}_a.webp')[..., ::-1].astype(np.float32) / 255
        b = cv2.imread(f'{OUT}/{n}_b.webp')[..., ::-1].astype(np.float32) / 255
        al, idv, sh = a[..., 0], a[..., 1], a[..., 2] * 1.4
        nx, ny = b[..., 0] * 2 - 1, b[..., 1] * 2 - 1
        nz = np.sqrt(np.maximum(0, 1 - nx * nx - ny * ny))
        lit = np.clip(nx * 0.35 + ny * 0.3 + nz * 0.85, 0, 1)
        g = (
            np.stack([0.16 + 0.12 * idv, 0.34 + 0.1 * idv, 0.07 + 0.03 * idv], -1)
            if 'bloom' not in n
            else np.stack([0.95 - 0 * idv, 0.8 + 0.1 * idv, 0.85 + 0.05 * idv], -1)
        )
        col = g * (sh * (0.35 + 0.75 * lit))[..., None]
        tw = b[..., 2:]
        bg = np.full_like(col, 0.86)
        im = bg * (1 - tw) + np.array([0.23, 0.18, 0.14]) * tw
        im = im * (1 - al[..., None]) + col ** (1 / 1.6) * al[..., None]
        im = (np.clip(im[::-1], 0, 1) * 255).astype(np.uint8).copy()
        cv2.putText(im, n, (8, 24), 0, 0.8, (0, 0, 0), 2, cv2.LINE_AA)
        T.append(im)
    c = min(4, len(T))
    T += [np.full_like(T[0], 255)] * (-len(T) % c)
    cv2.imwrite(path, np.concatenate([np.concatenate(T[i : i + c], 1) for i in range(0, len(T), c)])[..., ::-1])
    print(path)


if __name__ == '__main__':
    a = sys.argv[1:]
    sh = a[a.index('--sheet') + 1] if '--sheet' in a else None
    names = [x for x in a if x in LAYERS or x == 'litter'] or [*LAYERS, 'litter']
    os.makedirs(OUT, exist_ok=True)
    f = f'{OUT}/atlas.json'
    meta = json.load(open(f)) if os.path.exists(f) else {}
    if '--only-sheet' not in a:
        for n in names:
            litter(meta) if n == 'litter' else build(n, meta)
            print(n, 'coverage', meta[n]['cover'], 'gain', meta[n]['leafGain'][:6], flush=True)
        json.dump(meta, open(f, 'w'), separators=(',', ':'))
    if sh:
        sheet(names, sh)
