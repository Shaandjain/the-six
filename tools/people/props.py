"""Shoes, bare arms and legs, and everything people carry. Right-hand things are modelled once and mirrored at build time.
Each function returns parts: (name, V, Q, constants) like detail.extras, with masks computed from position where needed."""

import numpy as np
from sdf import *
from body import hand, foot, core
from garments import Wear, compact, hems, largest, snap_clip, ss
from detail import Seat, ln, plate

LEASH, ROOT = 1, 2  # bits 8 and 9 of the vertex word


def at(x, xs, ys):
    return np.interp(x, xs, ys)


class Last:
    """shoe space: s = 0 heel .. 1 toe along the foot axis, x across (outside positive), y up"""

    def __init__(s, W, longer=1.0):
        B = W.B
        s.k = B.foot[0] / 0.268
        a, e = B.j['footR'], B.toe_end
        d = np.array([e[0] - a[0], 0, e[2] - a[2]])
        s.f = d / np.linalg.norm(d)
        s.r = np.array([-s.f[2], 0, s.f[0]])
        s.o = np.array([a[0], 0, a[2]]) - s.f * 0.058 * s.k
        s.L = 0.288 * s.k * longer

    def __call__(s, P):
        q = P - s.o
        return (q @ s.f) / s.L, q @ s.r / s.k, q[:, 1] / s.k


def shoe(W, kind):
    L = Last(W, {'sneaker': 1.0, 'boot': 1.02, 'oxford': 1.05}[kind])
    k = L.k
    w = dict(
        sneaker=[0.016, 0.029, 0.036, 0.038, 0.045, 0.050, 0.046, 0.037, 0.025, 0.004],
        boot=[0.018, 0.031, 0.038, 0.040, 0.047, 0.052, 0.049, 0.041, 0.029, 0.006],
        oxford=[0.014, 0.026, 0.033, 0.035, 0.041, 0.045, 0.039, 0.029, 0.019, 0.003],
    )[kind]
    S = [0, 0.025, 0.09, 0.3, 0.55, 0.70, 0.86, 0.94, 0.98, 1.0]
    at = lambda x, xs, ys: curve(xs, ys)(x)
    top = dict(
        sneaker=([0, 0.1, 0.30, 0.40, 0.60, 0.75, 0.90, 1.0], [0.070, 0.080, 0.078, 0.084, 0.062, 0.050, 0.044, 0.026]),
        boot=([0, 0.1, 0.30, 0.40, 0.60, 0.75, 0.90, 1.0], [0.090, 0.095, 0.100, 0.094, 0.070, 0.058, 0.052, 0.032]),
        oxford=([0, 0.1, 0.30, 0.40, 0.60, 0.75, 0.90, 1.0], [0.062, 0.068, 0.064, 0.074, 0.056, 0.043, 0.036, 0.020]),
    )[kind]

    def sole_h(s):
        return dict(
            sneaker=at(s, [0, 0.3, 0.7, 1], [0.034, 0.030, 0.024, 0.026]),
            boot=at(s, [0, 0.36, 0.40, 0.7, 1], [0.034, 0.034, 0.024, 0.024, 0.028]),
            oxford=at(s, [0, 0.27, 0.30, 1], [0.027, 0.025, 0.011, 0.010]),
        )[kind]

    def f(P):
        s, x, y = L(P.astype(np.float64))
        c = 0.006 * np.sin(np.clip(s, 0, 1) * np.pi) - 0.003
        hw = np.maximum(at(s, S, w), 0.003)
        X = x - c
        Z = (np.clip(s, 0, 1) - s) * L.L / k
        T = at(s, *top)
        p = 2.5
        u = ((np.abs(X) / hw) ** p + (np.clip(y, 0, None) / T) ** p) ** (1 / p)
        d = (u - 1) * np.minimum(hw, T)
        d = np.where(np.abs(Z) > 0, np.hypot(np.maximum(d, 0), np.abs(Z)), d)
        d = np.maximum(d, -y)
        so = np.hypot(np.maximum(np.abs(X) - hw - (0.004 if kind != 'oxford' else 0.002), 0), Z) + np.where(
            (np.abs(X) < hw + 0.002) & (Z == 0), np.maximum(np.abs(X) - hw - 0.004, -0.02), 0
        )
        spring = 0.010 * ss(0.80, 1.0, s)
        sh = sole_h(s) + spring
        so = np.maximum(so, np.maximum(y - sh, spring - y))
        arch = (y - spring < (0.012 if kind != 'sneaker' else 0.004)) & (s > 0.30) & (s < 0.46)
        so = np.where(arch, np.maximum(so, 0.004), so)
        q = np.stack([X, y, (s - 0.235) * L.L / k], 1)
        sh_ = cap(
            q, (0, 0.06, 0), (0, 0.165 if kind == 'boot' else 0.085, -0.004), 0.042, 0.049 if kind == 'boot' else 0.038
        )
        d = smin(d, sh_, 0.035)
        d = np.maximum(d, y - (0.172 if kind == 'boot' else 0.100))
        if kind != 'oxford':
            d = d - 0.003 * np.exp(-(((np.abs(X) - 0.021) / 0.006) ** 2)) * ss(0.36, 0.40, s) * ss(0.68, 0.64, s) * (
                y > 0.04
            )
        return np.minimum(smax(d, 0.008 - y, 0.004), so) * k

    lo = L.o - [0.10, 0.02, 0.30 * k]
    V, Q = mesh(f, (L.o[0] - 0.09, -0.012, L.o[2] - 0.33 * k), (L.o[0] + 0.13, 0.20 * k, L.o[2] + 0.05), 0.0036)
    V[:, 1] = np.maximum(V[:, 1], 0)
    s, x, y = L(V)
    X = x - 0.006 * np.sin(np.clip(s, 0, 1) * np.pi) + 0.003
    sole = ss(0.0012, -0.0012, y - sole_h(s) - 0.010 * ss(0.80, 1, s))
    T = at(s, *top)
    up = 1 - sole
    h = np.zeros(len(V))
    B = np.zeros(len(V))
    lace = np.abs(X) < 0.020
    th = ss(0.38, 0.40, s) * ss(0.67, 0.65, s) * up * (y > 0.035)
    if kind == 'sneaker':
        bars = np.maximum(0, np.sin((s - 0.38) * 2 * np.pi / 0.046)) ** 0.7
        B = th * lace * ss(0.25, 0.55, bars)
        h += (
            0.0022 * B
            - 0.0016 * ln(s - 0.80 + 0.5 * X**2 / 0.01, 0.008) * up
            - 0.0012 * ln(s - 0.22, 0.008) * up * (y < 0.07)
            + 0.0009 * np.sin(s * 260) * sole * (y < 0.02)
            - 0.0010 * ln(y - 0.018, 0.0018) * sole
        )
    if kind == 'boot':
        bars = np.maximum(0, np.sin((y + s * 0.06) * 2 * np.pi / 0.017)) ** 0.7
        fz = (s > 0.24) & (s < 0.66) & (np.abs(X) < 0.017) & ((s > 0.30) | (y > 0.09))
        B = fz * up * ss(0.25, 0.55, bars)
        h += (
            0.0024 * B
            - 0.0016 * ln(s - 0.74, 0.008) * up
            + 0.0011 * np.clip(3 * np.sin(s * 95), -1, 1) * sole * (y < 0.016)
            + 0.0010 * (fbm(V * 45, 2, 3) - 0.5) * up
        )
    if kind == 'oxford':
        bars = np.maximum(0, np.sin((s - 0.40) * 2 * np.pi / 0.038)) ** 0.8
        B = ss(0.40, 0.42, s) * ss(0.58, 0.56, s) * (np.abs(X) < 0.010) * ss(0.3, 0.6, bars) * up
        h += (
            0.0014 * B
            - 0.0010 * ln(s - 0.76, 0.006) * up
            - 0.0008 * ln(np.abs(X) - 0.020, 0.002) * (s > 0.40) * (s < 0.60) * up
        )
    creas = up * np.exp(-(((s - 0.70) / 0.05) ** 2)) * np.sin(s * 210 + X * 30) * 0.0008 * (kind != 'sneaker')
    sock = ss(0.001, -0.001, (0.095 if kind != 'boot' else 0.167) - y)
    lum = (
        1
        - 0.25 * sole * (y < 0.012)
        - 0.6 * sock
        + 0.06 * (fbm(V * 60, 2, 4) - 0.5)
        - 0.18 * np.exp(-(((y - sole_h(s) - 0.002) / 0.003) ** 2))
    )
    return [('shoe', V, Q, dict(w='foot', mirror=True, A=sole, B=B, h=(h + creas) * k, lum=lum))]


def hands(W, arm=False):
    """bare hand, or the whole arm from below the shoulder for short sleeves"""
    B = W.B
    k = W.k
    a, e, w = B.arm(1)
    d = (w - e) / np.linalg.norm(w - e)
    f = lambda P: smin(W.arms[1](P.astype(F32)), hand(P.astype(F32), B, 1, 0.35), 0.012 * k)
    lo, hi = (
        np.minimum(np.minimum(a if arm else w - d * 0.07, w), B.tip) - 0.07,
        np.maximum(np.maximum(a if arm else w - d * 0.07, w), B.tip) + 0.07,
    )
    V, Q = mesh(f, lo, hi, 0.0044 if arm else 0.0034)
    du = (e - a) / np.linalg.norm(e - a)
    V, Q = largest(
        *compact(V, Q[((V[Q].mean(1) - a) @ du > 0.04 * k) if arm else ((V[Q].mean(1) - w) @ d > -0.065 * k)])
    )
    hd = B.tip - w
    q = (V - w) @ hd / (hd @ hd)
    L = np.linalg.norm(hd)
    kn = np.exp(-(((q - 0.50) / 0.06) ** 2)) + 0.8 * np.exp(-(((q - 0.73) / 0.035) ** 2))
    n = normals(V, Q)
    back = np.clip(n[:, 0], 0, 1)
    nail = np.zeros(len(V))
    if arm:
        V += np.exp(-((length(V - e) / (0.050 * k)) ** 2))[:, None] * (
            smooth(V, Q, 40, 0.5, None, False) - V
        )  # two tubes meet at the elbow: melt the crease between them
    red = np.clip(0.55 * kn * back + 0.35 * ss(0.82, 0.98, q) + 0.25 * (1 - back) * (q > 0.05), 0, 1)
    el = np.exp(-((length(V - e - np.array([0, 0, 0.035])) / 0.035) ** 2)) if arm else 0
    h = -0.0012 * np.sin(q * 260) * np.exp(-(((q - 0.73) / 0.03) ** 2)) * back
    return [
        (
            'arm' if arm else 'hand',
            V,
            Q,
            dict(
                w='arm',
                mirror=True,
                A=np.clip(red + 0.6 * el, 0, 1),
                h=h,
                lum=1 + 0.10 * (fbm(V * 55, 2, 5) - 0.5) - 0.10 * el,
            ),
        )
    ]


def legs(W):
    B = W.B
    k = W.k
    hp, kn, an = B.leg(1)
    f = lambda P: smin(W.legs[1](P.astype(F32)), foot(P.astype(F32), B, 1), 0.03 * k)
    V, Q = mesh(f, (-0.03, -0.01, -0.24), (0.24, hp[1] + 0.02, 0.16), 0.0056)
    V, Q = largest(*compact(V, Q[(V[Q].mean(1)[:, 1] < hp[1] - 0.06 * k) & (V[Q].mean(1)[:, 1] > 0.078 * k)]))
    y = V[:, 1]
    pat = np.exp(-((length((V - kn - np.array([0, 0.012 * k, -0.055 * k])) * [1, 0.85, 0.8]) / (0.034 * k)) ** 2))
    h = (
        0.004 * pat
        - 0.0025 * np.exp(-((length(V - kn - np.array([0, -0.045 * k, -0.05 * k])) / 0.02) ** 2))
        + 0.0025 * np.exp(-(((V[:, 0] - an[0] + 0.008) / 0.012) ** 2)) * (V[:, 2] < an[2]) * (y < kn[1] - 0.08)
    )
    return [
        (
            'leg',
            V,
            Q,
            dict(w='leg', mirror=True, A=0.6 * pat, h=h, lum=1 + 0.08 * (fbm(V * 30, 2, 6) - 0.5) - 0.06 * pat),
        )
    ]


# ---------------------------------------------------------------- things people carry. Hand things sit at the right
# hand joint in rest pose: y down the forearm
def handframe(W):
    B = W.B
    w, t = B.j['handR'], B.tip
    y = (t - w) / np.linalg.norm(t - w)
    n = np.array([-1.0, 0, 0])
    n -= y * (n @ y)
    n /= np.linalg.norm(n)
    f = np.cross(y, n)
    f = f if f[2] < 0 else -f
    return w, np.array([f, y, n])  # f = thumb side (forward), y = to the finger tips, n = out of the palm


def to_world(W, V):
    o, R = handframe(W)
    return V @ R + o


def cup(W):
    def f(P):
        y = P[:, 1]
        r = at(y, [-0.068, 0.062], [0.030, 0.041])
        d = np.maximum(np.hypot(P[:, 0], P[:, 2]) - r, np.abs(y) - 0.066)
        lid = np.maximum(
            np.hypot(P[:, 0], P[:, 2]) - 0.0435 + np.maximum(y - 0.068, 0) * 0.5, np.abs(y - 0.068) - 0.006
        )
        lid = np.minimum(lid, np.maximum(np.hypot(P[:, 0], P[:, 2]) - 0.037, np.abs(y - 0.078) - 0.005))
        return np.minimum(d, lid)

    V, Q = mesh(f, (-0.06, -0.08, -0.06), (0.06, 0.10, 0.06), 0.0036)
    y = V[:, 1]
    sl = plate(np.abs(y + 0.006) - 0.028, 0.001)
    lid = ss(0.060, 0.062, y)
    a = np.arctan2(V[:, 0], V[:, 2])
    V = V - normals(V, Q) * -0.0006 * sl[:, None]
    hf = lambda v: to_world(W, np.stack([-v[:, 1], np.full(len(v), 0.098 * W.k) + v[:, 0], 0.050 + v[:, 2]], 1))
    return [('cup', hf(V), Q[:, ::-1], dict(w='hand', A=sl, B=lid, lum=1 + 0 * y, h=0.0006 * np.sin(a * 40) * sl))]


def phone(W):
    V, Q = mesh(
        lambda P: box(P, (0, 0, 0), (0.036, 0.074, 0.0042), 0.0040), (-0.05, -0.09, -0.02), (0.05, 0.09, 0.02), 0.0030
    )
    scr = ss(-0.0030, -0.0036, V[:, 2]) * plate(np.maximum(np.abs(V[:, 0]) - 0.033, np.abs(V[:, 1]) - 0.071), 0.001)
    v = np.stack([V[:, 0], 0.115 * W.k + V[:, 1], 0.040 - V[:, 2]], 1)
    return [('phone', to_world(W, v), Q[:, ::-1], dict(w='hand', A=scr, lum=1 + 0 * scr))]


def bag(W, size, handle, r=0.02, kind='tote', y0=0.0):
    """carried in the right hand: hangs below the fist. A tote is soft: full at the bottom, drawn together at the rim, pulled into folds by its handles"""
    hx, hy, hz = size
    G = 0.086 * W.k

    def f(P):
        P = P.astype(F32)
        b = P - np.array([0, -(handle + hy), 0], F32)
        if kind == 'tote':
            t = (b[:, 1] + hy) / (2 * hy)
            w = hz * np.interp(t, [0, 0.10, 0.35, 0.75, 1], [0.80, 1.0, 1.0, 0.62, 0.30])
            wx = hx * np.interp(t, [0, 0.3, 1], [0.93, 0.97, 1.0])
            pull = np.abs(np.abs(b[:, 0]) - hx * 0.45) / hx
            fold = (
                0.0045 * np.sin(b[:, 0] * 46 + 5 * vnoise(b * 9, 63)) * ss(0.2, 0.9, t)
                + 0.006 * np.exp(-((pull / 0.12) ** 2)) * t
            )
            q = ((np.abs(b[:, 0]) / wx) ** 5 + (np.abs(b[:, 2]) / w) ** 3) ** (1 / 4) - 1
            d = np.maximum(q * w, np.abs(b[:, 1]) - hy) * 0.8 - fold - 0.010 * (fbm(b * 11, 2, 61) - 0.5)
        else:
            d = box(b, (0, 0, 0), (hx, hy, hz), r)
        return d

    def loop(sz):
        p = np.array(
            [
                (-hx * 0.45, -handle - 0.03, sz * hz * (0.30 if kind == 'tote' else 0.55)),
                (-hx * 0.30, -0.02, sz * 0.008),
                (0, 0, sz * 0.006),
                (hx * 0.30, -0.02, sz * 0.008),
                (hx * 0.45, -handle - 0.03, sz * hz * (0.30 if kind == 'tote' else 0.55)),
            ]
        )
        q = np.stack([np.interp(np.linspace(0, 4, 17), range(5), p[:, k]) for k in range(3)], 1)
        q[1:-1] = (q[:-2] + 2 * q[1:-1] + q[2:]) / 4
        return tube(q, 0.0055, 4)

    V, Q = mesh(f, (-hx - 0.03, -handle - 2 * hy - 0.03, -hz - 0.03), (hx + 0.03, 0.03, hz + 0.03), 0.0056)
    y = V[:, 1] + handle
    o, R = handframe(W)
    X = lambda V: V[:, ::-1] + o + R[1] * G + R[2] * 0.022
    H, HQ, _ = join([loop(1), loop(-1)], True)
    lum = 1 + 0.05 * (fbm(V * 30, 2, 7) - 0.5)
    h = -0.0015 * ln(y + 0.02, 0.002) - 0.0015 * ln(np.abs(V[:, 0]) - hx * 0.92, 0.002) * (y < 0)
    return [
        ('bag', X(V), Q[:, ::-1], dict(w='hand', hang=True, lum=lum, h=h)),
        ('handles', X(H), HQ[:, ::-1], dict(w='hand', hang=True, A=1.0, tex=0.4, tris=(len(HQ) * 2, 64, 16))),
    ]


def tube(pts, r, n=5, ends=False):
    """round bar along a polyline; ends: drawn to a point instead of open"""
    p = np.asarray(pts, float)
    w = np.full(len(p), float(r))
    if ends:
        p = np.concatenate([p[:1] - 0.4 * r * norm(p[1:2] - p[:1]), p, p[-1:] + 0.4 * r * norm(p[-1:] - p[-2:-1])])
        w = np.r_[r * 0.08, w, r * 0.08]
    d = norm(np.gradient(p, axis=0))
    s = norm(np.cross(d, [0, 0, 1.0] if abs(d[len(d) // 2, 2]) < 0.9 else [1.0, 0, 0]))
    u = np.cross(s, d)
    a = np.arange(n) / n * 2 * np.pi
    V = (
        p[:, None] + w[:, None, None] * (np.cos(a)[None, :, None] * s[:, None] + np.sin(a)[None, :, None] * u[:, None])
    ).reshape(-1, 3)
    i, j = [x.ravel() for x in np.meshgrid(np.arange(len(p) - 1), np.arange(n), indexing='ij')]
    k = (j + 1) % n
    Q = np.stack([i * n + j, i * n + k, (i + 1) * n + k, (i + 1) * n + j], 1)
    c = V[Q].mean(1)
    f = np.cross(V[Q[:, 1]] - V[Q[:, 0]], V[Q[:, 3]] - V[Q[:, 0]])
    m = p[i] * 0.5 + p[i + 1] * 0.5
    return V, Q if dot(f, c - m).sum() > 0 else Q[:, ::-1]


def umbrella(W, R=0.54):
    """open umbrella; the shaft goes up from the fist, canopy bowl with eight ribs"""
    H = 0.74
    n = 8

    def can(P):
        a = np.arctan2(P[:, 0], P[:, 2])
        r = np.hypot(P[:, 0], P[:, 2])
        s = np.abs(((a / (2 * np.pi) * n) % 1) - 0.5) * 2
        rr = np.clip(r / R, 0, 1.05)
        sag = 0.045 * (1 - s**2) * rr**2.2
        y = H - 0.235 * rr**2.1 - sag
        return y, r, s

    V, Q = [], []
    nr, na = 14, 96
    rr = np.linspace(0.02, 1, nr)
    for r in rr:
        a = np.arange(na) / na * 2 * np.pi
        s = np.abs(((a / (2 * np.pi) * n) % 1) - 0.5) * 2
        e = R * (1 - 0.055 * (1 - s**2) * r**3)
        V.append(np.c_[np.sin(a) * r * e, 0 * a, np.cos(a) * r * e])
    V = np.concatenate(V)
    y, r, s = can(V)
    V[:, 1] = y
    i, j = np.meshgrid(np.arange(nr - 1), np.arange(na), indexing='ij')
    i, j = i.ravel(), j.ravel()
    j2 = (j + 1) % na
    Q = np.stack([i * na + j, (i + 1) * na + j, (i + 1) * na + j2, i * na + j2], 1)
    up = normals(V, Q)[:, 1].mean() > 0
    Q = Q if up else Q[:, ::-1]
    seam = ln((1 - s) * r * 0.39 / R * 0.5, 0.0035)
    rod = [
        ((0, -0.09, 0), (0, 0.02, 0), 0.0130),
        ((0, 0.02, 0), (0, H + 0.035, 0), 0.0048),
        ((0, H - 0.27, 0), (0, H - 0.23, 0), 0.0105),
    ]
    for t in np.arange(n) / n * 2 * np.pi:
        d = np.array([np.sin(t), 0, np.cos(t)])
        yr = lambda r: can(np.array([d * r * R]))[0][0] - 0.011
        rod += [
            (d * 0.008 + [0, H - 0.25, 0], d * R * 0.50 + [0, yr(0.50), 0], 0.0026),
            (d * 0.01 + [0, H - 0.008, 0], d * R * 0.5 + [0, yr(0.50), 0], 0.0026),
            (d * R * 0.5 + [0, yr(0.50), 0], d * R * 0.985 + [0, yr(0.985), 0], 0.0022),
        ]
    sv, sq, part = join([tube([a, b], r, 6, True) for a, b, r in rod[:3]], True)
    rv, rq, _ = join([tube([a, b], r, 3) for a, b, r in rod[3:]], True)
    o, F = handframe(W)
    w0 = o + F[1] * 0.098 * W.k + F[2] * 0.020
    return [
        ('canopy', V + w0, Q, dict(w='hand', hang=True, lum=1 - 0.10 * seam, h=0.0010 * seam, tex=1.0)),
        (
            'shaft',
            sv + w0,
            sq,
            dict(w='hand', hang=True, A=1.0 * (part == 0), B=1.0 * (part > 0), tex=0.5, tris=(108, 40, 12)),
        ),
        ('ribs', rv + w0, rq, dict(w='hand', hang=True, B=1.0, tex=0.3, tris=(len(rq) * 2, 0, 0))),
    ]


def backpack(W, ease=0.034):
    k = W.k
    yc = W.y(2.55)
    z = np.linspace(0, 0.3, 301)
    zb = z[np.argmin(W.trunk(np.c_[0 * z, 0 * z + yc + 0.05, z].astype(F32), ease) < 0)]
    hx, hy, hz = 0.150, 0.235, 0.078
    c = np.array([0, yc, zb + hz + 0.004])
    S = Seat(W, ease)

    def round_(y, a):
        """point on the clothed trunk at height y, a = 0 front, pi = back"""
        t = np.linspace(0.05, 0.32, 271)
        d = np.array([np.sin(a), 0, -np.cos(a)])
        P = np.array([0, y, 0.01]) + t[:, None] * d
        return P[np.argmax(W.trunk(P.astype(F32), ease + 0.004) > 0)]

    def strap():
        P = []
        x = 0.085 * k
        ys = np.linspace(W.y(3.95), W.y(2.45), 9)
        zf = np.array(
            [
                -(
                    np.linspace(0, 0.3, 301)[
                        np.argmax(
                            W.trunk(np.c_[0 * z + x + 0.02 * (1 - i / 8), 0 * z + y, -z].astype(F32), ease + 0.004) > 0
                        )
                    ]
                )
                for i, y in enumerate(ys)
            ]
        )
        P += [
            np.array([x - 0.02, yc + hy - 0.035, c[2] - hz + 0.012]),
            np.array([x, (S(np.array([2.6]), np.array([x]))[0] + yc + hy) / 2 + 0.012, c[2] - hz - 0.028]),
            np.array([x, S(np.array([1.6]), np.array([x]))[0] + 0.012, 0.035]),
        ]
        P += [np.array([x + 0.03 * (i / 8) ** 2 * k, y, zz]) for i, (y, zz) in enumerate(zip(ys, zf))]
        y0 = W.y(2.45)
        P += [
            round_(y0 + (yc - hy * 0.72 - y0) * t, a)
            for t, a in ((0.18, 1.05), (0.42, 1.45), (0.66, 1.85), (0.86, 2.25))
        ] + [np.array([hx * 0.82, yc - hy * 0.75, c[2] - hz * 0.5])]
        return np.array(P)

    SP = strap()

    def f(P):
        P = P.astype(F32)
        q = P - c.astype(F32)
        taper = 1 - 0.10 * ss(0, hy, q[:, 1])
        bulge = 1 + 0.20 * np.exp(-(((q[:, 1] + 0.07) / 0.16) ** 2))
        d = box(q, (0, 0, 0), (hx, hy, hz), 0.055) + (1 - taper) * 0.10
        d = smin(d, box(q, (0, -0.085, hz * 0.95), (hx * 0.74, 0.115, 0.035), 0.030), 0.012)
        d = d - 0.004 * (fbm(q * 14, 2, 62) - 0.5) - 0.01 * (bulge - 1)
        A = P.copy()
        A[:, 0] = np.abs(A[:, 0])
        s = np.full(len(P), 9.0)
        for i in range(len(SP) - 1):
            s = np.minimum(s, cap(A, SP[i], SP[i + 1], 0.008))
        wide = np.full(len(P), 9.0)
        for off in (-0.016, -0.008, 0.008, 0.016):
            for i in range(len(SP) - 1):
                o = np.array([off, 0, 0]) if i < 11 else np.array([0, off * 0.7, 0])
                wide = np.minimum(wide, cap(A, SP[i] + o, SP[i + 1] + o, 0.0062))
        return np.minimum(d, np.minimum(s, wide))

    V, Q = mesh(f, (-0.26, yc - hy - 0.06, -0.25), (0.26, W.y(5) + 0.08, c[2] + hz + 0.09), 0.0062)
    q = V - c
    main = q[:, 2] > -hz - 0.004
    zp = np.maximum(
        ln(np.abs(q[:, 1] - 0.13 + 0.12 * (np.abs(q[:, 0]) / hx) ** 4), 0.004) * (q[:, 2] > -0.02),
        ln(q[:, 1] - 0.015, 0.004) * (q[:, 2] > hz),
    )
    return [
        (
            'pack',
            V,
            Q,
            dict(
                w='chest',
                A=(~main) * 1.0 * (V[:, 2] < c[2] - hz - 0.002),
                B=zp * main,
                h=-0.002 * zp,
                lum=1 + 0.06 * (fbm(V * 28, 2, 8) - 0.5),
            ),
        )
    ]


def scarf(W, ease=0.03):
    S = Seat(W, ease)
    k = W.k
    nr = W.B.neckr[0] / 0.060
    a = np.linspace(-np.pi, np.pi, 49)
    from detail import oval

    loops = []
    for j, (g, dy, r) in enumerate([(0.016, 0.020, 0.026), (0.028, -0.012, 0.027)]):
        rr = (0.070 * oval(a) + g) * nr
        y = (
            np.convolve(np.pad(S(a, 0.078 * oval(a) * nr), 4, 'wrap'), np.ones(9) / 9, 'valid')
            + dy * k
            + 0.012 * np.sin(a + j * 2)
            + 0.018 * k
        )
        loops.append((np.c_[np.sin(a) * rr, y, S.z0 - np.cos(a) * rr], r * k))
    z = np.linspace(-0.30, 0, 301)
    ys = np.linspace(loops[1][0][24][1] - 0.01, W.y(2.35), 9)
    xs = np.linspace(0.018, 0.050, 9) * k
    tail = np.array(
        [
            (x, y, z[np.argmax(W.trunk(np.c_[0 * z + x, 0 * z + y, z].astype(F32), ease + 0.006) < 0)] - 0.012)
            for x, y in zip(xs, ys)
        ]
    )

    def f(P):
        P = P.astype(F32)
        d = np.full(len(P), 9.0)
        for C, r in loops:
            e = np.full(len(P), 9.0)
            T = np.zeros(len(P))
            for i in range(48):
                t, q = seg(P, C[i], C[i + 1])
                l = length(q)
                m = l < e
                e[m] = l[m]
                T[m] = i + t[m]
            ang = np.arctan2(
                P[:, 1] - np.interp(T, np.arange(49), C[:, 1]),
                np.hypot(P[:, 0], P[:, 2] - S.z0) - np.interp(T, np.arange(49), np.hypot(C[:, 0], C[:, 2] - S.z0)),
            )
            fold = 0.0055 * np.sin(ang * 5 + T * 0.35 + 2 * vnoise(P * 18, 71))
            d = np.minimum(d, e - r * (0.82 + 0.16 * vnoise(np.c_[T * 0.4, 0 * T, 0 * T], 72)) - fold * k)
        o = np.argsort(tail[:, 1])
        y = P[:, 1]
        xc, zc = np.interp(y, tail[o, 1], tail[o, 0]), np.interp(y, tail[o, 1], tail[o, 2])
        u = (P[:, 0] - xc) / (0.062 * k)
        dz = P[:, 2] - zc - 0.0055 * np.sin(u * 6 + y * 9) - 0.003 * np.sin(u * 13 + 1 + y * 5)
        dy = np.maximum(tail[o[0], 1] - y, y - tail[o[-1], 1])
        d = smin(
            d,
            np.maximum(
                np.hypot(np.maximum(np.abs(u) - 1, 0) * 0.062 * k, np.maximum(np.abs(dz) - 0.005, 0)) - 0.0045, dy
            ),
            0.008,
        )
        return d

    lo = np.minimum(tail.min(0), loops[1][0].min(0)) - 0.06
    hi = np.maximum(tail.max(0), loops[0][0].max(0)) + 0.06
    V, Q = mesh(f, lo, hi, 0.0048, it=1)
    y = V[:, 1]
    fr = ss(ys[-1] + 0.035, ys[-1] + 0.02, y)
    return [
        (
            'scarf',
            V,
            Q,
            dict(w='neck', B=fr, h=0.0010 * np.sin(V[:, 0] * 1500) * fr, lum=1 + 0.10 * (fbm(V * 60, 2, 9) - 0.5)),
        )
    ]


def crossbody(W, ease=0.036):
    k = W.k
    hp = np.array([-0.205 * k - ease * 0.5, W.y(1.05), -0.01])
    zs = np.linspace(-0.32, 0.32, 641)

    def surf(x, y, front):
        t = np.linspace(0, 0.32, 321) * (-1 if front else 1)
        d = W.trunk(np.c_[0 * t + x, 0 * t + y, t].astype(F32), ease)
        return t[np.argmax(d > 0)]

    top = np.array([0.105 * k, W.y(4) + 0.032 * k + ease, 0.02])
    F = [
        np.array([top[0] + (hp[0] + 0.03 - top[0]) * t, top[1] + (hp[1] + 0.07 - top[1]) * t, 0])
        for t in np.linspace(0.06, 1, 12)
    ]
    Fp = [np.array([p[0], p[1], surf(p[0], p[1], True)]) for p in F]
    Bp = [np.array([p[0], p[1], surf(p[0], p[1], False)]) for p in F]
    path = np.array(Bp[::-1] + [top] + Fp)

    def f(P):
        P = P.astype(F32)
        b = P - hp.astype(F32)
        d = box(b, (0, 0, 0), (0.030, 0.085, 0.115), 0.020)
        d = np.minimum(d, box(b, (-0.026, 0.018, 0), (0.010, 0.066, 0.117), 0.009))
        s = np.full(len(P), 9.0)
        for i in range(len(path) - 1):
            for off in (-0.010, 0, 0.010):
                o = np.array([off * 0.6, off * 0.8, 0])
                s = np.minimum(s, cap(P, path[i] + o, path[i + 1] + o, 0.0052))
        return np.minimum(d, s)

    V, Q = mesh(f, (hp[0] - 0.06, hp[1] - 0.11, -0.26), (0.20, top[1] + 0.03, 0.26), 0.0056)
    b = V - hp
    isbag = box(V, hp, (0.045, 0.095, 0.125), 0.01) < 0
    return [
        (
            'cross',
            V,
            Q,
            dict(
                w='torso',
                A=1.0 * ~isbag,
                B=plate(length(b[:, 1:] - [0.0 - 0.03, 0]) - 0.010, 0.001) * (b[:, 0] < -0.03),
                h=-0.0015 * ln(b[:, 1] + 0.045, 0.002) * isbag,
                lum=1 + 0 * V[:, 0],
            ),
        )
    ]


def vest(W):
    """high-visibility vest over whatever is below: two horizontal bands, two braces"""
    f, A, L = W.top(
        [
            (0.62, 0.034, 0.043, 0.033),
            (1.5, 0.046, 0.047, 0.042),
            (2.5, 0.046, 0.046, 0.040),
            (3.5, 0.036, 0.034, 0.032),
            (5, 0.026, 0.022, 0.022),
        ],
        [(0, 0.030), (1, 0.03)],
        0,
        sh=0.026,
        hang=0.4,
    )
    h = 0.008
    V, Q = mesh(f, (-0.34, W.y(0.4), -0.3), (0.34, W.y(5) + 0.08, 0.3), h)
    hem = W.y(0.64)
    cl = [
        W.neckline(0.092, 0.105, 0.066),
        lambda p: hem - p[:, 1],
        lambda p: np.where(p[:, 1] > W.y(2.8), np.abs(p[:, 0]) - 0.152 * W.k, np.abs(p[:, 0]) - 0.4),
        lambda p: np.where(
            np.abs(p[:, 0]) > 0.14 * W.k,
            L(p.astype(F32)) - np.minimum(A[1](p.astype(F32)), A[-1](p.astype(F32))) + 0.012,
            -1.0,
        ),
    ]
    V, Q = largest(*snap_clip(V, Q, cl, h))
    V = hems(V, Q, 12)
    y = V[:, 1]
    ax = np.abs(V[:, 0])
    band = np.maximum(plate(np.abs(y - W.y(1.35)) - 0.025, 0.001), plate(np.abs(y - W.y(2.25)) - 0.025, 0.001))
    br = plate(np.abs(ax - 0.095 * W.k) - 0.025, 0.001) * (y > W.y(2.25))
    return [
        (
            'vest',
            V,
            Q,
            dict(
                w='torso',
                B=np.maximum(band, br),
                A=ln(V[:, 0], 0.008) * (V[:, 2] < 0),
                h=0.0008 * np.maximum(band, br)
                - 0.002 * ln(V[:, 0], 0.003) * (V[:, 2] < 0)
                + 0.0030 * (fbm(V * 13, 2, 10) - 0.5),
                lum=1 + 0 * y,
            ),
        )
    ]


def stroller(W):
    """pushchair in front of the parent, in the frame of the figure: hood toward the parent, handle where the hands of o_push are"""
    k = W.k
    h = np.array([0.205, 1.015 * k, -0.405 * k])
    ax = [(0.265, 0.125, -0.66), (0.235, 0.095, -1.27)]
    hip = np.array([0.215, 0.56, -0.86])
    rods = [
        (h, hip),
        (hip, (0.225, 0.13, -1.25)),
        (hip, (0.255, 0.16, -0.66)),
        ((0.23, 0.30, -0.74), (0.225, 0.22, -1.16)),
        (h * [-1, 1, 1], h),
    ]

    def seat(A):
        q = A - np.array([0, 0.52, -0.96], F32)
        q = q @ rot(0.12, 0, 0).T.astype(F32)
        return smax(
            box(q, (0, 0, 0), (0.175, 0.135, 0.30), 0.07), -box(q, (0, 0.10, -0.02), (0.150, 0.15, 0.27), 0.05), 0.012
        )

    def hood(A):
        q = A - np.array([0, 0.60, -0.80], F32)
        e = ell(q, (0, 0, 0), (0.198, 0.31, 0.30))
        w = np.arctan2(q[:, 1], -q[:, 2])
        e = e + 0.006 * np.abs(np.sin(w * 4.2))
        return np.maximum(np.maximum(np.abs(e) - 0.0055, -q[:, 1] - 0.02), 1.15 - w)

    def wheels(A):
        d = np.full(len(A), 9.0, F32)
        return np.minimum.reduce(
            [d]
            + [
                np.minimum(
                    np.hypot(np.hypot(A[:, 1] - y, A[:, 2] - z) - y + 0.016, A[:, 0] - x) - 0.016,
                    np.minimum(
                        np.maximum(np.hypot(A[:, 1] - y, A[:, 2] - z) - y + 0.02, np.abs(A[:, 0] - x) - 0.004),
                        np.maximum(np.hypot(A[:, 1] - y, A[:, 2] - z) - 0.026, np.abs(A[:, 0] - x) - 0.020),
                    ),
                )
                for x, y, z in ax
            ]
        )

    def frame_(A):
        return np.minimum.reduce(
            [cap(A, np.array(a, F32), np.array(b, F32), 0.0105) for a, b in rods[:4]]
            + [
                cap(A, np.array([0, h[1], h[2]], F32), h.astype(F32), 0.0145),
                cap(A, np.array([0, 0.125, -0.66], F32), np.array(ax[0], F32), 0.008),
                cap(A, np.array([0, 0.20, -1.20], F32), np.array([0.225, 0.20, -1.20], F32), 0.008),
            ]
        )

    def basket(A):
        q = A - np.array([0, 0.27, -0.93], F32)
        return smax(
            box(q, (0, 0, 0), (0.165, 0.075, 0.24), 0.03), -box(q, (0, 0.05, 0), (0.150, 0.10, 0.225), 0.03), 0.008
        )

    def f(P):
        A = P.astype(F32).copy()
        A[:, 0] = np.abs(A[:, 0])
        return np.minimum.reduce([seat(A), hood(A), wheels(A), frame_(A), basket(A)])

    V, Q = mesh(f, (-0.31, -0.01, -1.42), (0.31, 1.06, -0.34), 0.0066)
    A = np.abs(V[:, 0])
    C = np.c_[A, V[:, 1:]].astype(F32)
    d = np.stack([np.abs(g(C)) for g in (seat, hood, wheels, frame_, basket)])
    i = d.argmin(0)
    inner = (i == 0) & (V[:, 1] > 0.47) & (A < 0.155)
    return [
        (
            'stroller',
            V,
            Q,
            dict(
                w='root',
                flag=ROOT,
                A=1.0 * ((i == 2) | (i == 4) | ((i == 3) & (V[:, 1] > h[1] - 0.03) & (A < 0.19)) | inner),
                B=1.0 * ((i == 3) & ~((V[:, 1] > h[1] - 0.03) & (A < 0.19))),
                lum=1 + 0.05 * (fbm(V * 30, 2, 11) - 0.5),
            ),
        )
    ]


def leash(W):
    V, Q = tube([(0, 0, z) for z in np.linspace(0, 1.2, 15)], 0.0055, 4)
    return [
        ('leash', V, Q, dict(w='root', flag=LEASH, tris=(len(Q) * 2, len(Q) * 2, 0)))
    ]  # the vertex shader hangs it between a hand and a collar
