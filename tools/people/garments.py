"""The wardrobe: for every piece of clothing the shape its pattern starts from, how much longer its fabric is than the body, where it is held and how the cloth behaves.
  python garments.py M jeans hoodie ...   writes .cache/stage/people/<name>_<body>.npz, ready for sim.py (or final when the piece needs no solver)
Heights use body landmarks t: -2 ankle, -1 knee, 0 crotch, 1 hip, 2 waist, 3 chest, 4 shoulder, 5 neck, so one pattern fits every body."""

import json, sys
import numpy as np
from sdf import *
from body import core, body
from skel import BODIES, J

STAGE = '.cache/stage/people/'
MARKS = {
    'M': [0.082, 0.498, 0.80, 0.90, 1.10, 1.31, 1.435, 1.475],
    'F': [0.076, 0.463, 0.745, 0.835, 1.055, 1.205, 1.335, 1.372],
}


def snap_clip(V, Q, clips, h):
    """Cut the closed form open along level sets c(P) = 0 (kept where c < 0), moving nearby vertices onto the cut so that hems are straight"""
    V = V.copy()
    for c in clips:
        d = c(V)
        e = 1e-3
        g = np.stack([(c(V + np.eye(3)[k] * e) - c(V - np.eye(3)[k] * e)) / (2 * e) for k in range(3)], 1)
        m = np.abs(d) < 0.62 * h
        V[m] -= (d / np.maximum(dot(g, g), 1e-6))[m, None] * g[m]
    keep = np.ones(len(Q), bool)
    for c in clips:
        keep &= c(V[Q].mean(1)) < 0
    return compact(V, Q[keep])


def largest(V, Q):
    import scipy.sparse as sp
    from scipy.sparse.csgraph import connected_components as cc

    e = edges(Q)
    n, l = cc(sp.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(V), len(V))))
    k = np.bincount(l).argmax()
    return compact(V, Q[l[Q[:, 0]] == k])


def chunks(V, Q, share=0.02):
    """drop floating crumbs: pieces with less than `share` of the faces"""
    import scipy.sparse as sp
    from scipy.sparse.csgraph import connected_components as cc

    e = edges(Q)
    n, l = cc(sp.coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(V), len(V))))
    k = np.bincount(l[Q[:, 0]], minlength=n)
    return compact(V, Q[k[l[Q[:, 0]]] >= share * len(Q)])


def border(Q):
    """directed boundary edges"""
    e = np.concatenate([Q[:, [i, (i + 1) % Q.shape[1]]] for i in range(Q.shape[1])])
    _, inv, cnt = np.unique(np.sort(e, 1), axis=0, return_inverse=True, return_counts=True)
    return e[cnt[inv.ravel()] == 1]


def hems(V, Q, it=5):
    """smooth the open edges along themselves, then let two rows of neighbours follow"""
    e = border(Q)
    b = np.unique(e)
    V = V.copy()
    far = np.setdiff1d(np.arange(len(V)), b)
    for _ in range(it):
        A = np.zeros_like(V)
        n = np.zeros(len(V))
        np.add.at(A, e[:, 0], V[e[:, 1]])
        np.add.at(A, e[:, 1], V[e[:, 0]])
        np.add.at(n, e[:, 0], 1)
        np.add.at(n, e[:, 1], 1)
        V[b] += 0.5 * (A[b] / n[b][:, None] - V[b])
    E = edges(Q)
    near = np.isin(E, b).any(1)
    ring = np.unique(E[near])
    fix = np.setdiff1d(np.arange(len(V)), np.setdiff1d(ring, b))
    return smooth(V, Q, 3, 0.5, fix, False)


def relax(f, V, Q, n=4):
    """even out the quads while staying on the surface"""
    for _ in range(n):
        V = project(f, smooth(V, Q, 1, 0.5, None, False), 1)
    return V


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class Wear:
    """Body-derived forms with ease (extra room, metres)"""

    def __init__(s, name):
        s.name = name
        s.B = B = BODIES[name]
        s.k = B.H / 1.76
        s.trunk, s.neck, s.arms, s.legs = core(B)
        s.marks = MARKS[name]
        s.dry = False  # dry: only the forms, no mesh
        ys = np.linspace(s.y(0), s.y(5), 36)
        tor = np.array(sorted(B.torso))
        zc = np.interp(ys, tor[:, 0], tor[:, 4])
        half = np.interp(ys, tor[:, 0], tor[:, 1])

        def reach(dx, dz, xs):  # farthest skin along a direction
            t = np.linspace(0.0, 0.3, 151)
            best = np.zeros(len(ys))
            for x in xs:
                P = np.stack(
                    [
                        np.repeat(x + 0 * ys, 151) + np.tile(t, len(ys)) * dx,
                        np.repeat(ys, 151),
                        np.repeat(zc, 151) + np.tile(t, len(ys)) * dz,
                    ],
                    1,
                ).astype(F32)
                best = np.maximum(best, (s.trunk(P).reshape(len(ys), -1) < 0).cumprod(1).sum(1) * 0.002)
            return best

        s.ext = (
            ys,
            half,
            np.maximum(reach(0, -1, (0, 0.04, 0.07, 0.1)), 0.03),
            np.maximum(reach(0, 1, (0, 0.04, 0.08)), 0.03),
            zc,
        )

    def y(s, t):
        return float(np.interp(t, range(-2, 6), s.marks))

    def loft(s, rows, hang=0.25, n=2.4):
        """torso form from eases (t, side, front, back). `hang`: how fast cloth may fall back toward the body below a wide spot"""
        rows = sorted(rows)
        t = np.array([r[0] for r in rows])
        y0, y1 = s.y(t[0]), s.y(t[-1])
        ys = np.linspace(y1, y0, 30)
        T = np.interp(ys, s.marks, range(-2, 6))
        e = [np.interp(T, t, [r[i] for r in rows]) for i in (1, 2, 3)]
        Y = s.ext[0]
        w, f, b = (np.interp(np.maximum(ys, s.y(0.4)), Y, s.ext[i]) + e[i - 1] for i in (1, 2, 3))
        zc = np.interp(ys, Y, s.ext[4])
        dy = (y1 - y0) / 29
        for a in (w, f, b):
            for i in range(1, 30):
                a[i] = max(a[i], a[i - 1] - hang * dy)
        return Loft([(ys[i], w[i], f[i], b[i], zc[i], n) for i in range(30)])

    def sleeve(s, side, rows, ext=0.0):
        """rows (fraction shoulder..cuff, ease)"""
        a, e, w = s.B.arm(side)
        d = (w - e) / np.linalg.norm(w - e)
        r = np.array(s.B.armr)
        T = np.linspace(0, 1, 15)
        g = np.interp(T, [q[0] for q in rows], [q[1] for q in rows])
        return Tube(
            [a, e, w + d * ext],
            [(t, *[np.interp(t, r[:, 0], r[:, i]) + g[j] for i in (1, 2, 3)]) for j, t in enumerate(T)],
        )

    def leg(s, side, rows, drop=0.055):
        """trouser leg: rows (fraction hip..hem, radius side, front, back) for a 1.76 m man"""
        a, k, f = s.B.leg(side)
        q = 0.985 * s.k**0.5
        return Tube(
            [a, k, f + [0, 0.0, -0.004], f + [0, -drop * s.k, -0.008]],
            [(r[0], r[1] * q, r[2] * q, r[3] * q) for r in rows],
        )

    def top(s, rows, arm, ext=0.0, mn=0.008, sh=0.014, hang=0.25, blend=0.055):
        """upper garment: torso loft, shoulders, sleeves. Returns the form, the sleeve tubes and a sleeve test"""
        L = s.loft(rows, hang)
        A = {q: s.sleeve(q, arm, ext) for q in (1, -1)}
        B, k = s.B, s.k

        def f(P):
            P = P.astype(F32)
            M = P.copy()
            M[:, 0] = np.abs(M[:, 0])
            d = np.minimum(L(P), s.trunk(P, mn))
            d = smin(
                d,
                ell(M, np.array(B.delt[0]) - [0.012 * k, 0.008 * k, 0], np.array(B.delt[1]) + sh * 0.7 - 0.004),
                0.10 * k,
            )
            d = smin(
                d,
                cap(
                    M,
                    B.j['neck'] + [0.03 * k, 0.02 * k, 0],
                    B.j['armR'] + [-0.012 * k, 0.022 * k, 0.004],
                    0.038 * k + sh,
                    0.032 * k + sh,
                ),
                0.09 * k,
            )
            for q in (1, -1):
                d = smin(d, A[q](P), blend * k)
            return d

        s.form = f, A, L
        return s.form

    def cuff(s, side, at):
        """clip plane across the forearm, `at` metres past the wrist"""
        a, e, w = s.B.arm(side)
        d = (w - e) / np.linalg.norm(w - e)
        return lambda p: np.where(length(seg(p.astype(F32), e, w + d * 0.1)[1]) < 0.10 * s.k, (p - w) @ d - at, -1.0)

    def upper(s, side, fr):
        a, e, w = s.B.arm(side)
        d = (e - a) / np.linalg.norm(e - a)
        L = np.linalg.norm(e - a) * fr
        return lambda p: np.where(
            np.minimum(length(seg(p.astype(F32), a, e)[1]), length(seg(p.astype(F32), e, w + d * 0.1)[1]))
            < 0.084 * s.k,
            (p - a) @ d - L,
            -1.0,
        )

    def neckline(s, a=0.079, front=0.074, back=0.060):
        """ring around the neck: half width, reach to the front and back"""
        n = s.B.neckr[0] / 0.060
        return lambda p: np.where(
            p[:, 1] > s.y(3),
            (1 - np.hypot(p[:, 0] / a, (p[:, 2] - 0.020) / np.where(p[:, 2] < 0.020, front, back)) / n) * 0.06,
            -1.0,
        )

    def collider(s, trunk=0.0, arm=0.0, leg=0.0, hands=False):
        k = s.k

        def f(P):
            P = P.astype(F32)
            d = smin(s.trunk(P, trunk), s.neck(P), 0.045 * k)
            for q in (1, -1):
                d = smin(d, s.arms[q](P, arm), 0.045 * k)
                d = smin(d, s.legs[q](P, leg), 0.045 * k)
            if leg == 0:
                d = np.minimum(d, box(P, (0, -0.02, 0), (0.3, 0.02, 0.3)))
            return np.where(
                P[:, 1] < s.B.j['thighR'][1] - 0.055 * k, smax(d, 0.004 * k - np.abs(P[:, 0]), 0.012 * k), d
            )

        H = s.B.H
        V, Q = mesh(f, (-0.62 * k, -0.03, -0.3), (0.62 * k, H - 0.18 * k, 0.3), 0.010)
        return relax(f, V, Q, 2), tris(Q)


def shoes(W):
    """rough shoe forms for the trouser hem to rest on"""
    B = W.B
    k = W.k
    out = []
    for q in (1, -1):
        m = np.array([q, 1, 1])
        f, b, e = B.j['footR'] * m, B.j['toeR'] * m, B.toe_end * m
        out.append(
            lambda P, f=f, b=b, e=e: np.minimum(
                cap(P, f + [0, -0.03 * k, 0.02 * k], b + [0, 0.025 * k, 0.02 * k], 0.050 * k, 0.047 * k),
                cap(P, b + [0, 0.022 * k, 0], e + [0, 0.012 * k, 0.02 * k], 0.047 * k, 0.04 * k),
            )
        )
    return lambda P: np.minimum(out[0](P), out[1](P))


# ---------------------------------------------------------------- bottoms
def trousers(W, rows, waist, hem=0.032, ease=0.007, crotch=0.812, stack=0.10, thigh=0.03, fr=None, **opt):
    k = W.k
    L = {q: W.leg(q, rows) for q in (1, -1)}
    yc = crotch * W.y(0) / 0.80
    yw = W.y(waist)

    def f(P):
        P = P.astype(F32)
        d = W.trunk(P, ease)
        for q in (1, -1):
            d = smin(d, L[q](P), 0.045 * k)
        return np.where(P[:, 1] < yc, smax(d, 0.003 - np.abs(P[:, 0]), 0.014), d)

    h = 0.012
    V, Q = mesh(f, (-0.3, -0.05, -0.25), (0.3, yw + 0.09, 0.25), h)
    V = relax(f, V, Q)
    lo = [lambda p: p[:, 1] - yw - 0.012 * np.clip(p[:, 2] / 0.1, -1, 1)]
    if fr:
        ylow = np.interp(fr, [0, 0.474, 1], [W.B.j['thighR'][1], W.B.j['shinR'][1], 0.03])
        lo.append(lambda p: ylow - p[:, 1])
    else:
        ylow = hem
        lo.append(
            lambda p: hem + 0.010 * np.clip(-(p[:, 2] - 0.03) / 0.1, -1, 1) - p[:, 1]
        )  # hem a little higher over the instep
    V, Q = largest(*snap_clip(V, Q, lo, h))
    V = hems(V, Q)
    y = V[:, 1]
    R = V.copy()
    yk = W.y(-1)
    R[:, 1] = y - np.clip(yc + 0.03 - y, 0, 9) * thigh - np.clip(yk - 0.04 - y, 0, 1) * stack
    pin = np.where(y > yw - 0.035, 1.0, 0.0)
    part = np.where(V[:, 0] > 0, 1, -1)
    return dict(
        V=V,
        Q=Q,
        R=R,
        pin=pin,
        collider=(0, 0, 0),
        shoe=fr is None,
        opt=dict(dict(bend=20, stiff=40, shear=20, mass=0.3, frames=36), **opt),
    )


SLIM = [
    (0, 0.100, 0.098, 0.102),
    (0.12, 0.099, 0.100, 0.102),
    (0.3, 0.086, 0.090, 0.086),
    (0.474, 0.072, 0.076, 0.072),
    (0.7, 0.067, 0.066, 0.071),
    (0.9, 0.066, 0.068, 0.070),
    (1.0, 0.068, 0.074, 0.072),
]
STRAIGHT = [
    (0, 0.106, 0.102, 0.108),
    (0.12, 0.106, 0.105, 0.110),
    (0.3, 0.096, 0.098, 0.097),
    (0.474, 0.086, 0.090, 0.086),
    (0.7, 0.082, 0.084, 0.083),
    (0.9, 0.080, 0.086, 0.080),
    (1.0, 0.082, 0.092, 0.082),
]
SKINNY = [
    (0, 0.097, 0.095, 0.100),
    (0.12, 0.096, 0.097, 0.100),
    (0.3, 0.081, 0.086, 0.082),
    (0.474, 0.063, 0.068, 0.064),
    (0.7, 0.061, 0.056, 0.073),
    (0.9, 0.047, 0.050, 0.055),
    (1.0, 0.050, 0.058, 0.056),
]
JOG = [
    (0, 0.108, 0.104, 0.110),
    (0.12, 0.108, 0.108, 0.112),
    (0.3, 0.100, 0.102, 0.100),
    (0.474, 0.092, 0.094, 0.090),
    (0.7, 0.084, 0.084, 0.086),
    (0.86, 0.068, 0.070, 0.072),
    (0.93, 0.047, 0.049, 0.052),
    (1.0, 0.046, 0.048, 0.052),
]
SHORT = [
    (0, 0.108, 0.106, 0.110),
    (0.12, 0.112, 0.112, 0.114),
    (0.3, 0.112, 0.114, 0.112),
    (0.5, 0.112, 0.114, 0.112),
    (1, 0.112, 0.114, 0.112),
]


def leggings(W):
    k = W.k
    n = lambda P: (
        0.0018
        * (fbm(P * [40, 95, 40], 2, 3) - 0.5)
        * (
            ss(0.10, 0.0, np.abs(P[:, 1] - W.y(-1) - 0.02))
            + ss(0.24, 0.1, P[:, 1])
            + ss(0.10, 0, np.abs(P[:, 1] - W.y(0)))
        )
    )

    def f(P):
        P = P.astype(F32)
        d = W.trunk(P, 0.003)
        for q in (1, -1):
            d = smin(d, W.legs[q](P, 0.003), 0.045 * k)
        return np.where(P[:, 1] < W.y(0) + 0.02, smax(d, 0.002 - np.abs(P[:, 0]), 0.012), d) - n(P)

    h = 0.011
    V, Q = mesh(f, (-0.3, 0.03, -0.25), (0.3, W.y(2) + 0.09, 0.25), h)
    V = relax(f, V, Q, 3)
    V, Q = largest(*snap_clip(V, Q, [lambda p: p[:, 1] - W.y(1.95), lambda p: W.B.j['footR'][1] + 0.012 - p[:, 1]], h))
    return dict(V=V, Q=Q, X=V)


# ---------------------------------------------------------------- tops
def finish_top(
    W,
    f,
    A,
    L,
    clips,
    h=0.0125,
    long=0.05,
    arms=0.12,
    girth=0.0,
    pins=(),
    col=(0.007, 0.0, 0.009),
    box_=(0.62, 0.30),
    low=-1.0,
    **opt,
):
    if W.dry:
        return
    k = W.k
    V, Q = mesh(f, (-box_[0] * k, W.y(low), -box_[1]), (box_[0] * k, W.y(5) + 0.09, box_[1]), h)
    V = relax(f, V, Q)
    V, Q = largest(*snap_clip(V, Q, clips, h))
    V = hems(V, Q)
    R = V.copy()
    for q in (1, -1):
        a, e, w = W.B.arm(q)
        T, *_ = A[q].coord(V.astype(F32))
        m = ss(0.10, 0.2, V[:, 0] * q / k) * (A[q](V.astype(F32), 0.03) < 0)
        R += (m * np.clip(T - 0.1, 0, 1) * A[q].len * arms)[:, None] * ((w - a) / np.linalg.norm(w - a))
    side = np.abs(V[:, 0]) < 0.23 * k
    y = V[:, 1]
    yc = W.y(3.4)
    arm_ = np.minimum(A[1](V.astype(F32)), A[-1](V.astype(F32))) < L(V.astype(F32)) - 0.01
    m = side & ~arm_
    R[:, 1] -= m * np.clip(yc - y, 0, 9) * long
    if girth:
        g = 1 + girth * ss(W.y(2.1), W.y(0.6), y) * m
        R[:, 0] *= g
        R[:, 2] = (R[:, 2] - 0.01) * g + 0.01
    pin = np.where(clips[0](V) > -0.028, 1.0, 0.0)
    for c, w in pins:
        pin = np.maximum(pin, np.where(c(V) > 0, w, 0))
    return dict(
        V=V, Q=Q, R=R, pin=pin, collider=col, opt=dict(dict(bend=8, stiff=25, shear=10, mass=0.3, frames=38), **opt)
    )


def hoodie(W):
    f, A, L = W.top(
        [
            (0.62, 0.010, 0.016, 0.014),
            (0.9, 0.020, 0.032, 0.020),
            (1.5, 0.040, 0.040, 0.034),
            (2.5, 0.032, 0.036, 0.030),
            (3.5, 0.022, 0.022, 0.018),
            (5, 0.012, 0.010, 0.008),
        ],
        [(0, 0.018), (0.3, 0.020), (0.75, 0.019), (0.9, 0.017), (0.96, 0.008), (1, 0.007)],
        0.012,
    )
    hem = W.y(0.62) + 0.002
    return finish_top(
        W,
        f,
        A,
        L,
        [W.neckline(), lambda p: hem - p[:, 1], W.cuff(1, 0.008), W.cuff(-1, 0.008)],
        long=0.075,
        arms=0.13,
        pins=[(lambda p: hem + 0.02 - p[:, 1], 0.35), (W.cuff(1, -0.02), 0.6), (W.cuff(-1, -0.02), 0.6)],
        bend=10,
        stiff=20,
    )


def tee(W):
    f, A, L = W.top(
        [
            (0.45, 0.026, 0.030, 0.022),
            (1, 0.024, 0.030, 0.020),
            (2, 0.040, 0.034, 0.034),
            (3, 0.024, 0.022, 0.022),
            (5, 0.008, 0.006, 0.006),
        ],
        [(0, 0.012), (0.3, 0.026), (1, 0.03)],
        0,
        sh=0.008,
    )
    hem = W.y(0.5)
    return finish_top(
        W,
        f,
        A,
        L,
        [W.neckline(0.084, 0.082), lambda p: hem - p[:, 1], W.upper(1, 0.60), W.upper(-1, 0.60)],
        h=0.0115,
        long=0.03,
        arms=0.03,
        girth=0.03,
        bend=2,
        stiff=15,
        mass=0.25,
    )


def shirt(W):
    f, A, L = W.top(
        [
            (0.3, 0.030, 0.034, 0.030),
            (1, 0.026, 0.030, 0.024),
            (2, 0.040, 0.036, 0.034),
            (3, 0.026, 0.026, 0.024),
            (5, 0.008, 0.008, 0.006),
        ],
        [(0, 0.012), (0.4, 0.018), (0.8, 0.017), (0.92, 0.014), (1, 0.010)],
        0.012,
        sh=0.008,
    )
    y0 = W.y(0.42)
    hem = lambda p: y0 + 0.035 * ss(0.10, 0.17, np.abs(p[:, 0]) / W.k) - p[:, 1]
    return finish_top(
        W,
        f,
        A,
        L,
        [W.neckline(0.068, 0.058, 0.056), hem, W.cuff(1, 0.006), W.cuff(-1, 0.006)],
        h=0.0115,
        long=0.03,
        arms=0.09,
        girth=0.03,
        pins=[(W.cuff(1, -0.05), 0.5), (W.cuff(-1, -0.05), 0.5)],
        bend=3,
        stiff=20,
        mass=0.25,
    )


def vee(W, t0, w, top=0.055, p=1.0):
    """front opening: |x| < w(y) above landmark t0, front side only"""
    y0, y1 = W.y(t0), W.y(5)
    return lambda q: np.where(
        q[:, 2] < 0.012,
        w * W.k * np.clip((q[:, 1] - y0) / (y1 - y0), -0.02, 1.3) ** p * np.where(q[:, 1] > y0, 1, 0)
        - np.abs(q[:, 0])
        - np.where(q[:, 1] > y0, 0, 0.01),
        -1.0,
    )


def blazer(W):
    f, A, L = W.top(
        [
            (0.25, 0.036, 0.032, 0.034),
            (1, 0.026, 0.032, 0.026),
            (2, 0.022, 0.028, 0.024),
            (3, 0.026, 0.030, 0.024),
            (4, 0.020, 0.020, 0.020),
            (5, 0.016, 0.014, 0.012),
        ],
        [(0, 0.022), (0.3, 0.022), (0.7, 0.023), (1, 0.021)],
        0.0,
        sh=0.020,
        hang=0.35,
    )
    hem = W.y(0.28)
    return finish_top(
        W,
        f,
        A,
        L,
        [
            W.neckline(0.086, 0.080, 0.062),
            lambda p: hem + 0.02 * ss(0.05, 0, np.abs(p[:, 0])) * (p[:, 2] < 0) - p[:, 1],
            W.cuff(1, -0.012),
            W.cuff(-1, -0.012),
            vee(W, 2.05, 0.064),
        ],
        long=0.012,
        arms=0.05,
        bend=40,
        stiff=40,
        shear=20,
        col=(0.012, 0.006, 0.012),
    )


def coat(W):
    f, A, L = W.top(
        [
            (-1, 0.070, 0.062, 0.072),
            (0, 0.050, 0.048, 0.052),
            (1, 0.040, 0.044, 0.040),
            (2, 0.042, 0.044, 0.042),
            (3, 0.036, 0.040, 0.034),
            (4, 0.028, 0.030, 0.026),
            (5, 0.020, 0.018, 0.016),
        ],
        [(0, 0.030), (0.3, 0.030), (0.7, 0.031), (1, 0.030)],
        0.012,
        sh=0.028,
        hang=0.2,
    )
    hem = W.y(-0.72)
    return finish_top(
        W,
        f,
        A,
        L,
        [
            W.neckline(0.092, 0.086, 0.066),
            lambda p: hem - p[:, 1],
            W.cuff(1, 0.004),
            W.cuff(-1, 0.004),
            vee(W, 2.75, 0.070),
        ],
        h=0.0145,
        long=0.012,
        arms=0.06,
        girth=0.06,
        bend=60,
        stiff=40,
        shear=25,
        mass=0.4,
        col=(0.018, 0.012, 0.014),
        low=-1.2,
    )


def parka(W):
    f, A, L = W.top(
        [
            (-0.6, 0.060, 0.060, 0.062),
            (0, 0.058, 0.060, 0.058),
            (1, 0.054, 0.062, 0.054),
            (2, 0.062, 0.062, 0.062),
            (3, 0.050, 0.056, 0.048),
            (4, 0.038, 0.038, 0.036),
            (5, 0.026, 0.024, 0.022),
        ],
        [(0, 0.040), (0.3, 0.040), (0.7, 0.038), (0.92, 0.034), (1, 0.030)],
        0.014,
        sh=0.036,
        hang=0.15,
    )
    hem = W.y(-0.42)
    return finish_top(
        W,
        f,
        A,
        L,
        [
            W.neckline(0.092, 0.086, 0.066),
            lambda p: hem + 0.025 * ss(0.06, 0.0, np.abs(p[:, 2] - 0.02)) - p[:, 1],
            W.cuff(1, 0.010),
            W.cuff(-1, 0.010),
        ],
        h=0.0145,
        long=0.035,
        arms=0.085,
        girth=0.02,
        pins=[(W.cuff(1, -0.015), 0.5), (W.cuff(-1, -0.015), 0.5)],
        bend=45,
        stiff=35,
        shear=20,
        mass=0.3,
        col=(0.030, 0.024, 0.014),
        low=-1.0,
    )


def puffer(W):
    """down jacket: baffles are blown up procedurally, the solver has nothing to add"""
    f, A, L = W.top(
        [
            (0.55, 0.034, 0.038, 0.036),
            (1, 0.038, 0.044, 0.038),
            (2, 0.054, 0.054, 0.054),
            (3, 0.046, 0.050, 0.044),
            (4, 0.034, 0.034, 0.032),
            (5, 0.026, 0.022, 0.022),
        ],
        [(0, 0.034), (0.3, 0.035), (0.7, 0.034), (0.93, 0.029), (1, 0.016)],
        0.012,
        sh=0.028,
        hang=0.12,
    )
    k = W.k
    if W.dry:
        return
    pitch = 0.082 * k
    y0 = W.y(0.62)
    hole = 0.045  # the armhole seam lies a little inside of the shoulder joint

    def g(P):
        P = P.astype(F32)
        d = f(P)
        a = np.minimum(A[1](P), A[-1](P))
        T = np.where(P[:, 0] > 0, A[1].coord(P)[0], A[-1].coord(P)[0])
        S = (T + hole) * A[1].len
        arm = (L(P) - a > 0) & (np.abs(P[:, 0]) > 0.12 * k) & (S > 0)
        u = P[:, 1] + 0.006 * (vnoise(P * 9, 5) - 0.5)
        top_ = W.y(3.62)
        s1 = np.where(u < top_, np.abs(np.sin(np.pi * (u - top_) / pitch)), np.clip((u - top_) / pitch * 3, 0, 1))
        s1 = s1 * (
            1
            - ss(top_ - 0.3 * pitch, top_ + 0.3 * pitch, u)
            * (1 - np.clip(np.maximum(np.maximum(-S, a - L(P)), 0.12 * k - np.abs(P[:, 0])) / (0.4 * pitch), 0, 1))
        )
        s2 = np.abs(np.sin(np.pi * (S + 0.006 * vnoise(P * 9, 6)) / pitch))
        b = np.where(arm, s2, s1)
        th = np.arctan2(P[:, 0], P[:, 2])
        near = np.exp(-((b / 0.42) ** 2))
        wr = np.abs(vnoise(np.c_[th * 22, u * 26, P[:, 2] * 22 + 4], 8) * 2 - 1)
        return (
            d
            - 0.0155 * k * (b + 0.03) ** 0.6
            + 0.0105 * k
            + 0.0040 * near * (wr - 0.4)
            - 0.003 * (fbm(P * 24, 2, 9) - 0.5)
        )

    h = 0.0070
    V, Q = mesh(g, (-0.66 * k, W.y(0.2), -0.32), (0.66 * k, W.y(5) + 0.09, 0.32), h)
    V = smooth(V, Q, 7, 0.55)
    V, Q = largest(
        *snap_clip(
            V, Q, [W.neckline(0.080, 0.076, 0.060), lambda p: y0 - p[:, 1], W.cuff(1, 0.010), W.cuff(-1, 0.010)], h
        )
    )
    V = hems(V, Q)
    return dict(V=V, Q=Q, X=V)


def dress(W, t0=-0.92, long=False):
    f, A, L = W.top(
        [
            (-2, 0.16, 0.14, 0.16),
            (-1, 0.105, 0.095, 0.110),
            (0, 0.062, 0.058, 0.064),
            (1, 0.020, 0.024, 0.018),
            (2, 0.006, 0.008, 0.008),
            (3, 0.006, 0.006, 0.008),
            (5, 0.004, 0.004, 0.004),
        ]
        if not long
        else [
            (-2, 0.13, 0.12, 0.13),
            (-1, 0.095, 0.085, 0.095),
            (0, 0.060, 0.055, 0.060),
            (1, 0.040, 0.040, 0.036),
            (2, 0.042, 0.040, 0.038),
            (3, 0.030, 0.028, 0.028),
            (5, 0.010, 0.008, 0.008),
        ],
        [(0, 0.008), (0.3, 0.020), (0.8, 0.020), (1, 0.026)] if not long else [(0, 0.020), (0.4, 0.026), (1, 0.034)],
        0.0 if not long else 0.02,
        sh=0.005 if not long else 0.012,
        mn=0.004,
        hang=0.38 if not long else 0.2,
    )
    hem = W.y(t0)
    cl = [W.neckline(0.105, 0.120, 0.066) if not long else W.neckline(0.080, 0.078), lambda p: hem - p[:, 1]] + (
        [W.upper(1, 0.42), W.upper(-1, 0.42)] if not long else [W.cuff(1, 0.015), W.cuff(-1, 0.015)]
    )
    return finish_top(
        W,
        f,
        A,
        L,
        cl,
        h=0.013,
        long=0.01 if not long else 0.02,
        arms=0.02 if not long else 0.08,
        girth=0.16 if not long else 0.10,
        bend=1.5,
        stiff=15,
        shear=5,
        mass=0.3,
        frames=44,
        col=(0.003, 0.0, 0.0),
        low=t0 - 0.3,
    )


PIECES = {
    'jeans': lambda W: trousers(W, SLIM, 1.68 if W.name == 'M' else 1.85),
    'chinos': lambda W: trousers(
        W, STRAIGHT, 1.72 if W.name == 'M' else 1.9, stack=0.05, thigh=0.015, ease=0.010, bend=12, stiff=35
    ),
    'skinny': lambda W: trousers(W, SKINNY, 1.68 if W.name == 'M' else 1.85, stack=0.13, hem=0.075 * W.k, bend=20),
    'joggers': lambda W: trousers(
        W, JOG, 1.7 if W.name == 'M' else 1.85, stack=0.14, thigh=0.03, hem=0.085 * W.k, ease=0.012, bend=6, stiff=20
    ),
    'shorts': lambda W: trousers(
        W,
        SHORT,
        1.68 if W.name == 'M' else 1.85,
        fr=0.40 if W.name == 'M' else 0.22,
        thigh=0.04,
        stack=0,
        ease=0.012,
        bend=8,
        stiff=25,
        frames=32,
    ),
    'leggings': leggings,
    'hoodie': hoodie,
    'tee': tee,
    'shirt': shirt,
    'blazer': blazer,
    'coat': coat,
    'parka': parka,
    'puffer': puffer,
    'dress': dress,
    'abaya': lambda W: dress(W, -1.86, True),
}
if __name__ == '__main__':
    W = Wear(sys.argv[1])
    cache = {}
    for n in sys.argv[2:]:
        d = PIECES[n](W)
        o = dict(V=d['V'].astype(F32), Q=d['Q'].astype(np.int32))
        if 'X' in d:
            o['X'] = d['X'].astype(F32)
        else:
            c = (d['collider'], d.get('shoe', False))
            if c not in cache:
                CV, CT = W.collider(*c[0])
                if c[1]:
                    v, q = mesh(shoes(W), (-0.2, -0.03, -0.26), (0.2, 0.14, 0.14), 0.010)
                    CV, CT, _ = join([(CV, CT), (v, q)])
                cache[c] = CV, CT
            o.update(
                R=d['R'].astype(F32),
                pin=d['pin'].astype(F32),
                CV=cache[c][0].astype(F32),
                CT=cache[c][1].astype(np.int32),
                opt=json.dumps(d['opt']),
            )
        np.savez(f'{STAGE}{n}_{W.name}.npz', **o)
        print(n, W.name, len(d['V']), 'verts', 'final' if 'X' in d else 'to simulate', flush=True)
