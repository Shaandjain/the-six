"""Cyclist on a city bike and a food courier on an e-bike. Legs, cranks and fork are moved by the shader (veh_common.wgsl, bikePose); this file draws the
rest pose with the right crank pointing forward and hands the joints over in info['parts']."""

import numpy as np
from scipy.interpolate import PchipInterpolator
from core import *
from carbody import SPECS
import parts as pt

BLACK, STEEL = (24, 24, 25), (176, 178, 181)
THIGH, SHIN, CRANK = 0.435, 0.425, 0.170


def loft(m, C, rx, ry, mat, col, n, rings=0, side=(1, 0, 0), sq=2.0, oy=0.0, weight=None):
    """skin over elliptical sections: C centres, rx half width along `side`, ry half depth; oy shifts a section along its depth axis"""
    C = np.asarray(C, float)
    k = len(C)
    rx, ry, oy = (np.broadcast_to(np.asarray(v, float), (k,)) for v in (rx, ry, oy))
    t = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))])
    if rings:
        u = np.linspace(0, t[-1], rings)
        C, rx, ry, oy = (PchipInterpolator(t, v)(u) for v in (C, rx, ry, oy))
        weight = None if weight is None else np.interp(u, t, weight)
        k = rings
    T = norm(np.gradient(C, axis=0))
    X = norm(np.asarray(side, float) - T * (T @ np.asarray(side, float))[:, None])
    Y = np.cross(T, X)
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    f = lambda v: np.sign(v) * np.abs(v) ** (2 / sq)
    c, s = f(np.cos(a)), f(np.sin(a))
    P = C[:, None] + X[:, None] * (rx[:, None] * c)[..., None] + Y[:, None] * (ry[:, None] * s + oy[:, None])[..., None]
    j = np.arange(n)
    i = np.arange(k - 1)[:, None]
    A, B = (i * n + j).ravel(), (i * n + (j + 1) % n).ravel()
    I = np.concatenate([np.stack([A, B, A + n], 1), np.stack([B, B + n, A + n], 1)])
    Q = P.reshape(-1, 3)
    e = len(Q), len(Q) + 1
    Q = np.concatenate([Q, P[0].mean(0)[None], P[-1].mean(0)[None]])
    I = np.concatenate(
        [
            I,
            np.stack([np.full(n, e[0]), (j + 1) % n, j], 1),
            np.stack([np.full(n, e[1]), (k - 1) * n + j, (k - 1) * n + (j + 1) % n], 1),
        ]
    )
    fn = np.cross(Q[I[:, 1]] - Q[I[:, 0]], Q[I[:, 2]] - Q[I[:, 0]])
    N = np.zeros_like(Q)
    [np.add.at(N, I[:, q], fn) for q in range(3)]
    ctr = np.concatenate([np.repeat(C, n, 0), C[:1] + T[:1], C[-1:] - T[-1:]])
    if np.sum(N * (Q - ctr)) < 0:
        N, I = -N, I[:, ::-1]
    if weight is not None:
        w = np.concatenate([np.repeat(weight, n), weight[:1], weight[-1:]])
        mat = np.array([mat | int(round(v * 255)) << 24 for v in w], np.uint32)
    m.add(
        Q,
        N,
        I,
        mat,
        col,
        np.concatenate([np.stack([np.repeat(np.arange(k), n), np.tile(j, k)], 1) * 0.05, np.zeros((2, 2))]),
    )


def tube(m, P, r, mat, col, n=8, **k):
    sweep(
        m,
        np.asarray(P, float),
        circle(r, n),
        mat,
        col,
        up=(1, 0, 0) if abs(P[0][0] - P[-1][0]) < 0.03 else (0, 0, 1),
        **k,
    )


def bike_wheel(m, s, r, tw, idx, lod, spokes=28, motor=False, rim=(30, 30, 31), depth=0.022):
    an = dict(wheel=idx, anim='ROLL')
    c = (0, r, s)
    w = tw / 2
    ro = r - tw * 0.82
    ring = lambda R, a, b, n: [(R + np.cos(t) * a, np.sin(t) * b) for t in np.linspace(0, 2 * np.pi, n + 1)]
    seg = (36, 18, 10)[lod]
    L = lambda p, mt, col, sg=seg, **k: lathe(m, p, sg, matword(mt, **an), col, c=c, axis=(1, 0, 0), **k)
    L(ring(r - w, w, w, (8, 5, 3)[lod]), 'TYRE', (30, 30, 31), hard=1.4)
    if lod == 2:
        return
    L(
        [
            (ro + 0.004, -0.011),
            (ro + 0.004, 0.011),
            (ro - depth * 0.6, 0.011),
            (ro - depth, 0.005),
            (ro - depth, -0.005),
            (ro - depth * 0.6, -0.011),
            (ro + 0.004, -0.011),
        ],
        'RIM',
        rim,
    )
    if lod == 0:
        for sg in (-1, 1):
            L(
                [(ro + 0.002, sg * 0.0112), (ro - depth * 0.55, sg * 0.0114)][::sg], 'RIM', (150, 152, 155)
            )  # bright brake track
        R = 0.098 if motor else 0.024
        h = 0.034 if motor else 0.026
        mt, col = ('BLACK', (38, 39, 41)) if motor else ('STEEL', (150, 152, 155))
        L(
            [
                (0, -h - 0.012),
                (0.012, -h - 0.012),
                (0.012, -h),
                (R * 0.86, -h),
                (R, -h * 0.75),
                (R, h * 0.75),
                (R * 0.86, h),
                (0.012, h),
                (0.012, h + 0.012),
                (0, h + 0.012),
            ],
            mt,
            col,
            20 if motor else 10,
        )
        for k in range(spokes):
            a = 2 * np.pi * k / spokes
            b = a + (0.55 if k // 2 % 2 else -0.55) * (0.6 if motor else 1)
            x = (h * 0.8) * (1 if k % 2 else -1)
            sweep(
                m,
                np.array(
                    [
                        [x, r + np.sin(b) * R * 0.95, s + np.cos(b) * R * 0.95],
                        [0, r + np.sin(a) * (ro - depth), s + np.cos(a) * (ro - depth)],
                    ]
                ),
                circle(0.0012, 3),
                matword('STEEL', **an),
                (150, 152, 156),
                up=(1, 0, 0),
                caps=False,
            )
        for q in (0.9, 0.9 + np.pi):
            rbox(
                m,
                (0, r + np.sin(q) * ro * 0.62, s + np.cos(q) * ro * 0.62),
                (0.004, 0.012, 0.030),
                matword('BLACK', **an),
                (236, 128, 28),
                0.003,
                R=np.array([[1, 0, 0], [0, np.cos(q), np.sin(q)], [0, -np.sin(q), np.cos(q)]]),
            )  # spoke reflectors
    else:
        L([(0, -0.02), (0.03, -0.02), (0.03, 0.02), (0, 0.02)], 'STEEL', (120, 122, 125), 6)


def ik(H, A, a, b):
    """knee of a leg from hip H to ankle A, bending forward (-s); same formula as in the shader"""
    D = A - H
    d = min(np.linalg.norm(D), a + b - 0.002)
    u = D / np.linalg.norm(D)
    x = (a * a - b * b + d * d) / (2 * d)
    f = np.array([0, 0, -1.0])
    f = norm(f - u * (f @ u))
    return H + u * x + f * np.sqrt(max(a * a - x * x, 0))


def rider(m, lod, hip, lean, hand, bb, look, bag=False):
    """hip: (y, s) of the hip joints, lean: angle of the back from upright, hand: (x, y, s) of the right grip. Returns the joints of the right leg"""
    n = (12, 7, 4)[lod]
    g = lambda v: v if lod == 0 else 3 if lod == 2 else 0
    J, TR = matword('CLOTH'), matword('CLOTH', var=1)
    sp = np.array([0, np.cos(lean), -np.sin(lean)])
    H0 = np.array([0, hip[0], hip[1]])
    at = lambda h, f=0.0: H0 + sp * h + np.array([0, np.sin(lean), np.cos(lean)]) * -f
    bend = lambda h: 0.035 * np.sin(np.clip(h / 0.5, 0, 1) * np.pi)  # the back is slightly round
    hs = np.array([-0.045, 0.04, 0.14, 0.26, 0.38, 0.455, 0.505, 0.545])
    loft(
        m,
        [at(h, -bend(h)) for h in hs],
        [0.182, 0.178, 0.164, 0.173, 0.192, 0.178, 0.110, 0.062],
        [0.132, 0.129, 0.114, 0.122, 0.124, 0.098, 0.072, 0.058],
        J,
        (255, 255, 255),
        n + (2, 2, 0)[lod],
        (20, 9, 4)[lod],
        sq=2.4,
    )
    loft(m, [at(h) for h in (-0.125, -0.06, 0.03)], [0.10, 0.154, 0.150], [0.06, 0.112, 0.108], TR, (255, 255, 255), n)
    if lod == 0:
        loft(
            m,
            [at(h) for h in (-0.066, -0.060, -0.020, -0.014)],
            [0.172, 0.187, 0.187, 0.180],
            [0.122, 0.137, 0.137, 0.130],
            J,
            (214, 214, 214),
            n + 2,
            sq=2.4,
        )  # the hem hangs clear of the thighs, whatever the legs do
    nk = at(0.53)
    hd = nk + [0, 0.150 * np.cos(lean * 0.4) + 0.005, -0.045 - 0.06 * np.sin(lean)]
    R = np.array([[1, 0, 0], [0, np.cos(look), np.sin(look)], [0, -np.sin(look), np.cos(look)]])
    sk, hair = matword('SKIN'), (44, 34, 28)
    W = lambda P: hd + np.asarray(P, float) @ R.T
    tilt = [((np.array([[0, h, 0]]) @ R.T)[0] + hd) for h in (-0.115, -0.095, -0.06, -0.02, 0.02, 0.06, 0.09, 0.112)]
    fr, bk = (
        np.array([0.070, 0.085, 0.092, 0.090, 0.092, 0.092, 0.075, 0.04]),
        np.array([-0.02, 0.02, 0.055, 0.080, 0.092, 0.098, 0.085, 0.045]),
    )
    loft(
        m,
        tilt,
        [0.022, 0.042, 0.058, 0.069, 0.074, 0.075, 0.064, 0.034],
        (fr + bk) / 2,
        sk,
        (190, 148, 122),
        n,
        g(14),
        oy=(bk - fr) / 2 * (1 if np.cross(R @ [0, 1, 0], [1, 0, 0])[2] > 0 else -1),
    )
    loft(
        m,
        [nk - [0, 0.03, 0], (nk + hd) / 2 - [0, 0.02, 0], hd - [0, 0.05, -0.01]],
        [0.058, 0.054, 0.050],
        [0.060, 0.056, 0.050],
        sk,
        (180, 138, 112),
        n,
    )
    if lod == 0:
        rbox(
            m,
            W([0, -0.012, -0.100]),
            (0.013, 0.024, 0.014),
            sk,
            (196, 150, 124),
            0.008,
            R=R,
            taper=lambda P: P * np.where(P[:, 1:2] > 0, [0.55, 1, 0.4], [1, 1, 1]),
        )
        rbox(m, W([0, 0.022, -0.082]), (0.068, 0.014, 0.016), matword('GLOSSBLACK'), (16, 16, 17), 0.008, R=R)
        [rbox(m, W([sg * 0.076, 0.0, 0.008]), (0.006, 0.028, 0.016), sk, (190, 146, 120), 0.005, R=R) for sg in (-1, 1)]
        loft(
            m,
            [nk + sp * q for q in (-0.035, 0.005, 0.045)],
            [0.078, 0.072, 0.066],
            [0.080, 0.074, 0.070],
            J,
            (225, 225, 225),
            n,
        )  # collar
    if lod < 2:
        loft(
            m,
            [W([0, h, 0.018]) for h in (-0.055, -0.02, 0.03, 0.07)],
            [0.052, 0.069, 0.078, 0.070],
            [0.076, 0.082, 0.088, 0.080],
            matword('CLOTH', var=2),
            hair,
            n,
            oy=0,
        )
    hm, hc = (matword('BLACK'), (34, 35, 37)) if bag else (matword('PAINT2'), (228, 230, 229))
    up = [W([0, h, 0.012]) for h in (0.030, 0.055, 0.085, 0.115, 0.140, 0.150)]
    loft(
        m,
        up,
        [0.086, 0.092, 0.090, 0.076, 0.046, 0.012],
        [0.112, 0.118, 0.114, 0.094, 0.056, 0.014],
        hm,
        hc,
        n + 2,
        g(12),
    )
    if lod == 0:  # vents and straps
        for x, w in ((0, 0.008), (-0.032, 0.008), (0.032, 0.008), (-0.060, 0.006), (0.060, 0.006)):
            h = 0.150 - 9 * x * x
            loft(
                m,
                [W([x, h - 0.034 * (abs(t) / 0.07) ** 2 + 0.001, 0.012 + t]) for t in (-0.07, -0.035, 0, 0.035, 0.07)],
                [0.002, w, w, w, 0.002],
                [0.004] * 5,
                matword('BLACK'),
                (12, 12, 13),
                6,
            )
        for sg in (-1, 1):
            tube(
                m,
                [W([sg * 0.080, 0.035, -0.02]), W([sg * 0.070, -0.05, -0.02]), W([sg * 0.02, -0.118, -0.045])],
                0.004,
                matword('BLACK'),
                BLACK,
                4,
            )
    # arms: they follow the handlebar more and more toward the wrist
    for sg in (-1, 1):
        S = at(0.415, 0.01) + [sg * 0.182, 0, 0]
        Hd = np.array(hand) * [sg, 1, 1]
        W_ = Hd + [0, 0.035, 0.055]
        D = W_ - S
        d = min(np.linalg.norm(D), 0.53)
        u = D / np.linalg.norm(D)
        x = (0.29**2 - 0.25**2 + d * d) / (2 * d)
        f = np.array([sg * 0.55, -1, 0.12])
        f = norm(f - u * (f @ u))
        E = S + u * x + f * np.sqrt(max(0.29**2 - x * x, 0))
        fk = matword('CLOTH', anim='FORK')
        loft(
            m,
            [
                S + (S - E) * 0.10,
                S,
                S * 0.6 + E * 0.4,
                E * 0.92 + S * 0.08,
                E * 0.9 + W_ * 0.1,
                E * 0.5 + W_ * 0.5,
                W_ - (W_ - E) * 0.06,
                W_,
            ],
            [0.030, 0.062, 0.056, 0.048, 0.047, 0.046, 0.038, 0.030],
            [0.030, 0.066, 0.056, 0.047, 0.046, 0.042, 0.034, 0.028],
            fk,
            (255, 255, 255),
            max(3 if lod == 2 else 5, n - 2),
            g(16),
            side=(0, 0, 1),
            weight=np.array([0, 0, 0.12, 0.35, 0.42, 0.72, 0.97, 1]),
        )
        if lod < 2:
            gl = matword('BLACK', anim='FORK', weight=1)
            c = Hd + [0, 0.012, 0.012]
            rbox(m, c, (0.046, 0.030, 0.040), gl, (30, 30, 32), 0 if lod else 0.018)
        if lod == 0:
            [
                rbox(m, Hd + [sg * (q - 0.5) * 0.066, 0.004, -0.026], (0.0085, 0.012, 0.026), gl, (30, 30, 32), 0.006)
                for q in (0.12, 0.38, 0.63, 0.88)
            ]
    # legs
    P0 = np.array([0.135, bb[0], bb[1] - CRANK])
    A = P0 + [-0.022, 0.100, 0.118]
    H = H0 + [0.092, -0.005, -0.02]
    K = ik(H, A, THIGH, SHIN)
    for sg, k in ((1, 1), (-1, 2)):
        X = np.array([sg, 1, 1])
        a = lambda n_: matword('CLOTH', wheel=k, anim=n_, var=1)
        h, kn, an = H * X, K * X, A * X
        q = 4 if lod == 2 else max(5, n - 1)
        loft(
            m,
            [
                h + (h - kn) * 0.12,
                h + (h - kn) * 0.02,
                h * 0.75 + kn * 0.25,
                h * 0.35 + kn * 0.65,
                kn,
                kn + (kn - h) * 0.10,
            ],
            [0.050, 0.078, 0.083, 0.068, 0.058, 0.030],
            [0.052, 0.086, 0.088, 0.070, 0.062, 0.032],
            a('THIGH'),
            (255, 255, 255),
            q,
            g(12),
        )
        loft(
            m,
            [
                kn - (an - kn) * 0.10,
                kn,
                kn * 0.72 + an * 0.28,
                kn * 0.35 + an * 0.65,
                an * 0.93 + kn * 0.07,
                an + (an - kn) * 0.03,
            ],
            [0.030, 0.056, 0.058, 0.047, 0.043, 0.042],
            [0.032, 0.060, 0.064, 0.052, 0.048, 0.046],
            a('SHIN'),
            (255, 255, 255),
            q,
            g(12),
        )
        if lod == 2:
            continue
        ft = lambda mt: matword(mt, wheel=k, anim='FOOT')
        o = P0 * X
        toe = lambda z, y: o + [-sg * 0.006, y, z]
        loft(
            m,
            [
                toe(0.165, 0.048),
                toe(0.150, 0.052),
                toe(0.105, 0.062),
                toe(0.04, 0.050),
                toe(-0.04, 0.036),
                toe(-0.095, 0.030),
                toe(-0.112, 0.026),
            ],
            [0.018, 0.034, 0.038, 0.042, 0.046, 0.036, 0.012],
            [0.018, 0.034, 0.046, 0.036, 0.024, 0.016, 0.006],
            ft('BLACK'),
            (46, 47, 50),
            max(6, n - 2),
            g(12),
            sq=2.6,
        )
        loft(
            m,
            [an - [0, 0.055, 0], an - [0, 0.015, 0], an + [0, 0.03, 0]],
            [0.034, 0.037, 0.036],
            [0.044, 0.042, 0.040],
            ft('BLACK'),
            (40, 41, 44),
            max(6, n - 2),
        )
        lod == 0 and rbox(
            m,
            o + [-sg * 0.006, 0.016, 0.026],
            (0.043, 0.010, 0.138),
            ft('BLACK'),
            (206, 206, 202),
            0.008,
            taper=lambda P: (
                P * np.stack([1 - 0.30 * smoothstep(0.06, 0.14, np.abs(P[:, 2])), np.ones(len(P)), np.ones(len(P))], 1)
            ),
        )
    return H, K, A


def bag(m, lod, hip, lean):
    """insulated delivery box worn as a backpack: thermal box with lid, piping, reflective tape and side pockets"""
    c, s = np.cos(lean * 0.75), np.sin(lean * 0.75)
    R = np.array([[1, 0, 0], [0, c, s], [0, -s, c]])
    o = np.array([0, hip[0], hip[1]]) + np.array([0, np.cos(lean), -np.sin(lean)]) * 0.30 + R @ [0, 0.04, 0.335]
    at = lambda p: o + R @ np.asarray(p, float)
    b = lambda v: v if lod == 0 else 0
    B = matword('BAG')
    K = matword('CLOTH', var=2)
    rbox(m, o, (0.215, 0.225, 0.195), B, (255, 255, 255), b(0.028), R=R)
    if lod == 2:
        return
    rbox(m, at([0, 0.165, 0]), (0.2175, 0.008, 0.1975), K, (26, 26, 27), b(0.004), R=R)
    rbox(m, at([0, -0.205, 0]), (0.2175, 0.022, 0.1975), K, (30, 30, 32), b(0.012), R=R)
    for sg in (-1, 1):
        rbox(m, at([sg * 0.2165, 0.02, 0]), (0.0025, 0.017, 0.165), matword('CHROME'), (196, 199, 200), 0, R=R)
    rbox(m, at([0, 0.02, 0.1965]), (0.185, 0.017, 0.0025), matword('CHROME'), (196, 199, 200), 0, R=R)
    if lod == 0:
        for x in (-0.212, 0.212):
            for z in (-0.192, 0.192):
                tube(m, [at([x, -0.20, z]), at([x, 0.20, z])], 0.006, K, (28, 28, 29), 5)
        for sg in (-1, 1):
            rbox(m, at([sg * 0.222, -0.11, 0.02]), (0.010, 0.085, 0.120), K, (34, 34, 36), 0.008, R=R)
            tube(
                m,
                [
                    at([sg * 0.11, 0.20, -0.19]),
                    at([sg * 0.13, 0.14, -0.30]),
                    at([sg * 0.14, -0.02, -0.41]),
                    at([sg * 0.15, -0.16, -0.32]),
                    at([sg * 0.14, -0.20, -0.19]),
                ],
                0.016,
                K,
                (24, 24, 26),
                6,
            )
        rbox(m, at([0, -0.10, 0.198]), (0.11, 0.055, 0.004), K, (40, 40, 42), 0.003, R=R)
        tube(
            m,
            [at([-0.06, 0.228, -0.05]), at([-0.05, 0.252, -0.05]), at([0.05, 0.252, -0.05]), at([0.06, 0.228, -0.05])],
            0.008,
            K,
            (24, 24, 26),
            6,
        )
        rbox(m, at([0, -0.03, 0.200]), (0.040, 0.016, 0.008), matword('LAMP', 'TAIL'), (200, 24, 20), 0.005, R=R)


def bike(lod, courier=False):
    d = SPECS['courier' if courier else 'cyclist']
    r, tw, L = d['r'], d['tw'], d['L']
    sf, sr = d['fo'], d['fo'] + d['wb']
    m = Mesh()
    PNT = matword('PAINT')
    K = matword('BLACK')
    n = (10, 6, 4)[lod]
    g = lambda v: v if lod == 0 else 0
    ha = np.radians(69 if courier else 71)
    ax = np.array([0, np.sin(ha), np.cos(ha)])
    o = np.array([0, r, sf + 0.045 / np.sin(ha)])
    st = lambda y: o + ax * (y - r) / np.sin(ha)
    by = 0.285 if courier else 0.280
    bb = np.array([0, by, sr - (0.46 if courier else 0.44)])
    sa = np.radians(72.5)
    seat = lambda t: bb + np.array([0, np.sin(sa), np.cos(sa)]) * t
    F = lambda mt: matword(mt, anim='FORK', weight=1)
    fat = 1.35 if courier else 1.0
    top = 0.60 if courier else 0.52
    y1, y2 = (0.66, 0.80) if courier else (0.67, 0.80)
    f = (255, 255, 255)
    tube(m, [seat(-0.01), seat(top)], 0.0165 * fat, PNT, f, n)
    tube(m, [st(y1), st(y2)], 0.021 * fat, PNT, f, n)
    tube(m, [st(y1 + 0.035), bb + [0, 0.01, 0]], 0.020 * fat, PNT, f, n)
    tube(m, [st(y2 - 0.03), seat(top * (0.60 if courier else 0.93))], 0.0165 * fat, PNT, f, n)
    if lod < 2:
        lathe(
            m, [(0, -0.045), (0.022, -0.045), (0.022, 0.045), (0, 0.045)], n, PNT, (210, 210, 210), c=bb, axis=(1, 0, 0)
        )
    for sg in (-1, 1):
        ex = np.array([sg * 0.062, r, sr])
        tube(m, [bb + [sg * 0.028, 0, 0.03], bb + [sg * 0.045, 0.004, 0.20], ex], 0.010 * fat, PNT, f, max(4, n - 2))
        tube(m, [seat(top * 0.92) + [sg * 0.018, 0, 0], ex], 0.0080 * fat, PNT, f, max(4, n - 2))
        x = 0.058 if courier else 0.050
        cr = st(y1 - 0.015)
        if courier:
            tube(
                m,
                [cr + [sg * x, 0, 0], cr * 0.45 + np.array([0, r, sf]) * 0.55 + [sg * x, 0, 0.008]],
                0.017,
                F('CHROME'),
                (170, 172, 176),
                n,
            )
            tube(
                m,
                [cr * 0.52 + np.array([0, r, sf]) * 0.48 + [sg * x, 0, 0.008], [sg * x, r, sf]],
                0.023,
                F('BLACK'),
                BLACK,
                n,
            )
        else:
            tube(
                m,
                [
                    cr + [sg * 0.030, 0, 0],
                    cr + [sg * x, -0.04, -0.012],
                    [sg * x, r + 0.10, sf + 0.022],
                    [sg * x, r, sf],
                ],
                0.0115,
                F('PAINT'),
                f,
                n,
            )
    c = st(y1 - 0.015)
    rbox(
        m,
        c,
        (0.062 if courier else 0.038, 0.017, 0.020),
        F('BLACK' if courier else 'PAINT'),
        BLACK if courier else f,
        g(0.010),
    )
    bike_wheel(m, sf, r, tw, 1, lod)
    bike_wheel(m, sr, r, tw, 2, lod, motor=courier)
    # cockpit
    by_, bs, bw = (1.05, 0.66, 0.33) if courier else (1.02, 0.60, 0.30)
    S = st(by_ - 0.035)
    tube(m, [st(y2), S], 0.0145, F('BLACK'), BLACK, n)
    C = np.array([0, by_, bs - 0.02])
    tube(m, [S, C], 0.016, F('BLACK'), BLACK, n)
    tube(
        m,
        [
            [-bw, by_ + 0.012, bs + 0.035],
            [-bw * 0.5, by_ + 0.010, bs + 0.005],
            [-0.05, by_, bs - 0.02],
            [0.05, by_, bs - 0.02],
            [bw * 0.5, by_ + 0.010, bs + 0.005],
            [bw, by_ + 0.012, bs + 0.035],
        ],
        0.0125,
        F('BLACK'),
        (40, 40, 42),
        max(5, n - 2),
    )
    hand = (bw - 0.055, by_ + 0.013, bs + 0.030)
    if lod == 0:
        for sg in (-1, 1):
            lathe(
                m,
                [(0.0165, -0.060), (0.0165, 0.062), (0.012, 0.066), (0, 0.066)],
                10,
                F('RUBBER'),
                (22, 22, 23),
                c=(sg * (bw - 0.055), by_ + 0.012, bs + 0.029),
                axis=(sg, 0.02, 0.25),
            )
            tube(
                m,
                [
                    [sg * (bw - 0.15), by_ + 0.002, bs - 0.02],
                    [sg * (bw - 0.12), by_ - 0.012, bs - 0.040],
                    [sg * (bw - 0.03), by_ - 0.020, bs - 0.018],
                ],
                0.0055,
                F('ALU'),
                (150, 152, 155),
                5,
            )
        for sg in (-1, 1):
            tube(
                m,
                [
                    [sg * (bw - 0.16), by_, bs - 0.03],
                    [sg * 0.10, by_ - 0.03, bs - 0.085],
                    [sg * 0.03, y2 + 0.03, S[2] - 0.07],
                    st(y2 - 0.06) + [sg * 0.024, 0, -0.015],
                ],
                0.0028,
                F('BLACK'),
                (18, 18, 19),
                4,
            )
        rbox(m, C + [0, 0.012, -0.055], (0.022, 0.020, 0.026), F('BLACK'), BLACK, 0.008)
        lathe(
            m,
            [(0.018, 0), (0.016, 0.010), (0, 0.013)],
            10,
            F('LAMP') | LP['LOW'] << 6,
            (226, 230, 234),
            c=C + [0, 0.012, -0.081],
            axis=(0, -0.08, -1),
        )
        lathe(
            m,
            [(0, -0.016), (0.020, -0.014), (0.020, 0.012), (0, 0.016)],
            8,
            F('CHROME'),
            (190, 192, 195),
            c=(-0.13, by_ + 0.034, bs),
            axis=(0, 1, 0),
        )
    elif lod == 1:
        rbox(m, C + [0, 0.012, -0.07], (0.018, 0.018, 0.012), F('LAMP') | LP['LOW'] << 6, (226, 230, 234), 0)
    # saddle, post, rear lamp
    sy = 1.0 if courier else 0.955
    p = seat((sy - 0.05 - by) / np.sin(sa))
    tube(m, [seat(top - 0.02), p], 0.0135, matword('ALU') if not courier else K, STEEL if not courier else BLACK, n)
    loft(
        m,
        [
            p + [0, 0.045 + dy, z]
            for z, dy in (
                (-0.150, 0.004),
                (-0.120, 0.010),
                (-0.05, 0.006),
                (0.03, 0.006),
                (0.085, 0.016),
                (0.120, 0.020),
                (0.132, 0.016),
            )
        ],
        [0.010, 0.019, 0.026, 0.052, 0.074, 0.066, 0.020],
        [0.012, 0.020, 0.022, 0.024, 0.026, 0.022, 0.010],
        K,
        (28, 28, 29),
        max(6, n - 2),
        g(14),
    )
    hip = (p[1] + 0.045 + 0.115, p[2] + 0.035)
    lamp = seat(top + 0.045) + [0, 0, 0.035]
    if lod < 2 and not courier:
        rbox(m, lamp, (0.015, 0.022, 0.010), matword('LAMP', 'TAIL'), (204, 24, 20), g(0.006))
    # drive train on the right
    A = lambda mt: matword(mt, anim='CRANK')
    cx = 0.048
    if lod < 2:
        R = 0.088
        lathe(
            m,
            [(R * 0.62, 0.001), (R * 0.62, -0.003), (R, -0.003), (R, 0.001), (R * 0.62, 0.001)][::-1],
            24 if lod == 0 else 10,
            A('STEEL'),
            (62, 63, 66),
            c=(cx, by, bb[2]),
            axis=(1, 0, 0),
        )
        [
            rbox(
                m,
                np.array([cx, by, bb[2]]) + [0, np.sin(q) * R * 0.42, np.cos(q) * R * 0.42],
                (0.003, 0.008, R * 0.30),
                A('STEEL'),
                (62, 63, 66),
                0,
                R=np.array([[1, 0, 0], [0, np.cos(q), np.sin(q)], [0, -np.sin(q), np.cos(q)]]),
            )
            for q in np.arange(5) * 2 * np.pi / 5
        ] if lod == 0 else 0
        for sg in (-1, 1):
            e = bb + [sg * 0.082, 0, -sg * CRANK]
            tube(
                m,
                [bb + [sg * 0.066, 0, 0], e],
                0.0105,
                A('ALU') if not courier else A('BLACK'),
                (140, 142, 145) if not courier else BLACK,
                max(4, n - 2),
            )
            q = np.array([sg * 0.135, by, bb[2] - CRANK])
            rbox(
                m,
                q,
                (0.045, 0.009, 0.042),
                matword('BLACK', wheel=1 if sg > 0 else 2, anim='PEDAL'),
                (26, 26, 27),
                g(0.005),
            )
            lod == 0 and [
                rbox(
                    m,
                    q + [0, 0, z],
                    (0.030, 0.006, 0.003),
                    matword('BLACK', wheel=1 if sg > 0 else 2, anim='PEDAL'),
                    (236, 130, 30),
                    0,
                )
                for z in (-0.043, 0.043)
            ]
    if lod == 0:
        cg = np.array([cx, r, sr])
        lathe(
            m,
            [(0, -0.018), (0.042, -0.018), (0.030, 0.004), (0, 0.004)],
            14,
            matword('STEEL', wheel=2, anim='ROLL'),
            (70, 70, 72),
            c=cg,
            axis=(1, 0, 0),
        )
        up_, dn = np.array([cx, by + 0.088, bb[2]]), np.array([cx, by - 0.088, bb[2]])
        [
            sweep(
                m, np.array(q), rrect(0.0035, 0.005, 0.001, 1), matword('STEEL'), (50, 48, 46), up=(1, 0, 0), caps=False
            )
            for q in ([up_, cg + [0, 0.036, 0]], [dn, cg + [0, -0.085, 0.0]])
        ]
        rbox(m, cg + [0.012, -0.062, 0.012], (0.010, 0.038, 0.012), K, BLACK, 0.005)
        for t, R0, a0, a1 in (
            (sf, r + tw * 0.42, -0.45, 1.9),
            (sr, r + tw * 0.42, 0.05, 2.5),
        ):  # mudguards, angle 0 = rear
            q = np.linspace(a0, a1, 14)
            mt = F('BLACK') if t == sf else K
            X = np.stack([0 * q, r + np.sin(q) * R0, t + np.cos(q) * R0], 1)
            sweep(
                m,
                X,
                [
                    (-tw * 0.68, -0.007),
                    (-tw * 0.35, 0.003),
                    (tw * 0.35, 0.003),
                    (tw * 0.68, -0.007),
                    (tw * 0.35, 0),
                    (-tw * 0.35, 0),
                ],
                mt,
                (28, 28, 29),
                normals=np.stack([0 * q, np.sin(q), np.cos(q)], 1),
            )
        for sg in (-1, 1):
            tube(m, [[sg * 0.06, r, sr], [sg * 0.055, r + 0.28, sr + 0.20]], 0.003, K, BLACK, 4)
    if courier:  # battery on the down tube, rack, kick stand, phone
        a_, b_ = st(y1 + 0.02), bb
        u = norm(b_ - a_)
        R = np.stack([np.array([1, 0, 0]), np.cross(u, [1, 0, 0]), u], 1)
        rbox(
            m,
            (a_ + b_) / 2 + R @ [0, 0.045 * np.sign((R @ [0, 1, 0])[1]), -0.02],
            (0.036, 0.040, 0.185),
            K,
            (34, 35, 37),
            g(0.014),
            R=R,
        )
        if lod < 2:
            for sg in (-1, 1):
                tube(m, [[sg * 0.07, r + 0.41, sr - 0.16], [sg * 0.07, r + 0.41, sr + 0.20]], 0.006, K, BLACK, 5)
                tube(m, [[sg * 0.07, r + 0.41, sr + 0.10], [sg * 0.064, r, sr]], 0.006, K, BLACK, 5)
            [
                tube(m, [[-0.07, r + 0.41, z], [0.07, r + 0.41, z]], 0.005, K, BLACK, 4)
                for z in (sr - 0.16, sr - 0.04, sr + 0.08, sr + 0.20)
            ]
            tube(m, [[-0.05, by - 0.02, sr - 0.12], [-0.11, 0.10, sr + 0.02]], 0.008, K, BLACK, 5)
        if lod == 0:
            ph = np.array([0.07, by_ + 0.045, bs - 0.015])
            R = np.array([[1, 0, 0], [0, 0.71, -0.70], [0, 0.70, 0.71]]).T
            rbox(m, ph, (0.040, 0.080, 0.006), F('BLACK'), (18, 18, 19), 0.004, R=R)
            q = [
                ph + R @ np.array([x, y, 0.0072])
                for x, y in ((-0.035, -0.072), (0.035, -0.072), (0.035, 0.072), (-0.035, 0.072))
            ]
            plate(m, q, R @ [0, 0, 1.0], F('SCREEN'), (120, 150, 170), [(0, 1), (0.5, 1), (0.5, 0), (0, 0)])
    elif lod == 0:
        b0 = st(y1 + 0.02)
        u = norm(bb - b0)
        q = b0 + u * 0.20
        nn = np.array([0, -u[2], u[1]])
        nn *= np.sign(nn[1])
        lathe(
            m,
            [
                (0, -0.095),
                (0.035, -0.095),
                (0.037, -0.08),
                (0.037, 0.05),
                (0.026, 0.075),
                (0.018, 0.078),
                (0.018, 0.098),
                (0, 0.10),
            ],
            12,
            matword('BLACK'),
            (60, 110, 160),
            c=q + nn * 0.062,
            axis=-u,
        )
    H, Kn, An = rider(
        m, lod, hip, np.radians(16 if courier else 36), hand, (by, bb[2]), 0.02 if courier else 0.10, courier
    )
    courier and bag(m, lod, hip, np.radians(16))
    zc = L / 2
    z = lambda v, w=0.0: [float(v[0]), float(v[1]), float(v[2] - zc), w]
    parts_ = [
        z(bb, CRANK),
        z(H, THIGH),
        z(Kn, SHIN),
        z(An, 0.25 if courier else 0.4),
        z(o),
        [*map(float, ax), 0],
        z((0.27, 0.115, H[2] - 0.10)),
        [0.0] * 4,
    ]
    return [m], dict(parts=[parts_], head=[[0, by_ + 0.01, bs - 0.10]], tail=[[0, 0.75, sr + 0.1]])
