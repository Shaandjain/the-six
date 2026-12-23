"""What the solver cannot give: seams, pockets, plackets, ribbing, lapels, zips and wear as height and colour masks over the flat pattern, plus sewn-on parts (hoods, collars, shirt fronts, ties, cuffs).
Every function gets a D (pattern coordinates of the dense mesh) and returns h (metres), A and B (0..1, second and third colour), lum (multiplier around 1), rough (offset)."""

import numpy as np
from sdf import *
from garments import Wear, chunks, compact, largest, snap_clip, ss


def ln(d, w=0.0022):
    return np.exp(-((d / w) ** 2))


def rect(x, y, cx, cy, hx, hy, r=0.004):
    qx, qy = np.abs(x - cx) - hx + r, np.abs(y - cy) - hy + r
    return np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r


def poly(x, y, pts):
    """signed distance to a polygon, negative inside"""
    d = np.full(len(x), 1e9)
    ins = np.zeros(len(x), bool)
    n = len(pts)
    for i in range(n):
        (ax, ay), (bx, by) = pts[i], pts[(i + 1) % n]
        ex, ey = bx - ax, by - ay
        t = np.clip(((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey), 0, 1)
        d = np.minimum(d, np.hypot(x - ax - t * ex, y - ay - t * ey))
        c = (ay > y) != (by > y)
        ins ^= c & (x < (bx - ax) * (y - ay) / np.where(by == ay, 1e-9, by - ay) + ax)
    return np.where(ins, -d, d)


def plate(sd, e=0.0018):
    return ss(e, -e, sd)


class D:
    """Pattern coordinates: x y z, side flags, sleeve region and fraction, distance to seams"""

    def __init__(s, W, P, N, kind, A=None, L=None):
        s.W, s.k, s.P, s.N = W, W.k, P, N
        s.x, s.y, s.z = P.T
        s.ax = np.abs(s.x)
        s.front = N[:, 2] < 0
        s.n = len(P)
        Pf = P.astype(F32)
        if kind == 'top':
            d = {q: A[q](Pf) for q in (1, -1)}
            l = L(Pf)
            a = np.minimum(d[1], d[-1])
            s.sleeve = np.where((a < l) & (s.ax > 0.12 * s.k), np.where(s.x > 0, 1, -1), 0)
            s.arm = a - l
            s.T = np.where(s.x > 0, A[1].coord(Pf)[0], A[-1].coord(Pf)[0])
            s.len = A[1].len
            s.trunk = s.sleeve == 0
            w = W.B.j['handR']
            e = W.B.j['foreR']
            ax_ = (w - e) / np.linalg.norm(w - e)
            Mz = P.copy()
            Mz[:, 0] = s.ax
            s.wrist = (Mz - w) @ ax_
            s.theta = np.arctan2(s.x, -(s.z - 0.01))
            s.zc = 0.01
        else:
            hip, kn, an = [np.array(W.B.leg(1)[i]) for i in range(3)]
            s.lx = np.interp(s.y, [an[1], kn[1], hip[1]], [an[0], kn[0], hip[0]])
            s.lz = np.interp(s.y, [an[1], kn[1], hip[1], hip[1] + 0.15 * s.k], [an[2], kn[2], hip[2], 0.012])
            s.outer = s.ax > s.lx
            s.dz = s.z - s.lz

    def new(s):
        return dict(h=np.zeros(s.n), A=np.zeros(s.n), B=np.zeros(s.n), lum=np.ones(s.n), rough=np.zeros(s.n))


# ---------------------------------------------------------------- bottoms
def waist(d, yw):
    return yw + 0.012 * np.clip(d.z / 0.1, -1, 1) - d.y  # distance below the waist edge


def jeans(d, yw, hem, fade=1.0, stitch=0.35):
    o = d.new()
    k = d.k
    v = waist(d, yw)
    ax, x, y = d.ax, d.x, d.y
    f = d.front
    b = ~f
    st = lambda m, on: stitch * ln(m, 0.0016) * on
    h = 0.0017 * ss(0.043, 0.039, v) - 0.0016 * ln(v - 0.042)
    s = st(v - 0.004, 1) + st(v - 0.036, 1)
    for cx, on in ((0.072, f), (0.066, b), (0.0, b)):
        h += 0.0030 * plate(rect(ax, v, cx * k, 0.021, 0.0055, 0.026)) * on
    h += 0.0030 * plate(rect(d.z, v, 0.01, 0.021, 0.0055, 0.026)) * (ax > 0.12 * k)
    h -= 0.0022 * ln(x) * f * (v > 0.04) * (v < 0.30 * k)
    j = 0.030 * k * np.sqrt(np.clip(1 - ((v - 0.10) / 0.075) ** 2, 0, 1)) * (v > 0.10) + 0.030 * k * (v <= 0.10)
    s += st(x - j, f & (v > 0.042) & (v < 0.175))
    h += 0.0012 * plate(np.maximum(-x, x - j)) * f * (v > 0.04) * (v < 0.175)
    sd = (np.hypot((ax - 0.172 * k) / (0.092 * k), (v - 0.036) / (0.078 * k)) - 1) * 0.08
    pf = f & (v > 0.041) & (ax < 0.150 * k)
    h += (0.0018 * ss(0.002, -0.002, sd) * ss(-0.05, 0, sd) - 0.0024 * ln(sd)) * pf
    s += (st(sd - 0.004, 1) + st(sd - 0.010, 1)) * pf
    yk = 0.055 + 0.040 * (1 - ax / (0.15 * k))
    h -= 0.0016 * ln(v - yk) * b
    s += st(v - yk - 0.003, b) + st(v - yk - 0.008, b)
    cx = 0.076 * k
    p = poly(
        ax - cx,
        v - 0.115 * k,
        [(-0.066 * k, 0), (0.064 * k, 0), (0.060 * k, 0.110 * k), (0, 0.138 * k), (-0.060 * k, 0.110 * k)],
    )
    h += (0.0021 * plate(p) - 0.0008 * ln(p + 0.004)) * b
    s += (st(p + 0.003, 1) + st(p + 0.009, 1)) * b
    h -= 0.0016 * ln(x) * b * (v > 0.04) * (y > d.W.y(0))
    seam = 0.0022 * ln(d.dz, 0.0024) * (y < d.W.y(1.3))
    h += seam * d.outer - 0.6 * seam * ~d.outer
    s += 0.5 * st(np.abs(d.dz) - 0.004, ~d.outer) + 0.3 * st(y - hem - 0.014, 1)
    h -= 0.0010 * ln(y - hem - 0.013)
    g = lambda cy, ry, rx: np.exp(-(((y - cy) / ry) ** 2) - ((ax - d.lx) / rx) ** 2)
    wear = f * (g(d.W.y(-0.35), 0.17 * k, 0.045 * k) * 0.9 + g(d.W.y(-1), 0.06 * k, 0.04 * k) * 0.5) + b * (
        np.exp(-(((y - d.W.y(0.75)) / 0.08) ** 2) - ((ax - 0.08 * k) / 0.05) ** 2) * 0.5
        + g(d.W.y(-0.4), 0.15 * k, 0.05) * 0.35
    )
    wh = (
        f
        * ss(0.12, 0.03, np.abs(y - d.W.y(0.15)))
        * np.maximum(0, np.sin((y * 1.0 + ax * 0.45) * 190 + 3 * vnoise(d.P * 14, 5))) ** 3
    )
    grain = fbm(d.P * [95, 14, 95], 2, 6) - 0.5
    o['lum'] = 1 + fade * (0.42 * wear + 0.10 * wh + 0.16 * grain) + s + 0.10 * fade * ss(0.0, 0.0025, seam)
    o['h'] = h
    return o


def chinos(d, yw, hem):
    o = d.new()
    k = d.k
    v = waist(d, yw)
    ax, x, y = d.ax, d.x, d.y
    f = d.front
    b = ~f
    belt = plate(np.abs(v - 0.021) - 0.0165, 0.0012)
    o['A'] = belt
    h = 0.0024 * belt - 0.0014 * ln(v - 0.040)
    buckle = plate(rect(x, v, 0, 0.021, 0.020, 0.019, 0.004)) * f
    o['B'] = buckle
    h += 0.0022 * buckle
    for cx, on in ((0.080, f), (0.070, b), (0.0, b)):
        h += 0.0022 * plate(rect(ax, v, cx * k, 0.021, 0.005, 0.024)) * on
        o['A'] *= 1 - plate(rect(ax, v, cx * k, 0.021, 0.005, 0.024)) * on
    h -= 0.0018 * ln(x) * f * (v > 0.04) * (v < 0.24 * k)
    sl = ax - 0.118 * k - 0.24 * (v - 0.04)
    h -= 0.0026 * ln(sl) * f * (v > 0.042) * (v < 0.19 * k)
    w = rect(ax, v, 0.078 * k, 0.135 * k, 0.060 * k, 0.005)
    h += (0.0014 * plate(w) - 0.0022 * ln(w)) * b
    h -= 0.0016 * ln(x) * b * (y > d.W.y(0)) * (v > 0.04)
    crease = ln((ax - d.lx), 0.005) * ss(d.W.y(0.7), d.W.y(0.1), y)
    h += 0.0030 * crease + 0.0014 * ln(d.dz, 0.0024) * d.outer * (y < d.W.y(1.3))
    o['lum'] = 1 + 0.05 * (fbm(d.P * [60, 12, 60], 2, 7) - 0.5) + 0.05 * crease
    o['h'] = h - 0.0010 * ln(y - hem - 0.035) * 0.6
    return o


def joggers(d, yw, hem):
    o = d.new()
    k = d.k
    v = waist(d, yw)
    cuff = ss(hem + 0.062, hem + 0.052, d.y)
    wb = ss(0.044, 0.038, v)
    th = np.arctan2(d.dz, (d.ax - d.lx))
    o['h'] = (
        -0.0012 * ln(v - 0.044)
        + 0.0009 * np.sin(d.P[:, 0] * 900) * wb * 0.8
        + cuff * (-0.001 + 0.0010 * np.sin(th * 46))
        - 0.0022 * ln(d.y - hem - 0.058)
    )
    sl = d.ax - 0.125 * k - 0.22 * (v - 0.05)
    o['h'] -= 0.0028 * ln(sl) * d.front * (v > 0.05) * (v < 0.19 * k)
    o['A'] = plate(np.abs(d.dz) - 0.014, 0.0012) * d.outer * (cuff < 0.5) * (wb < 0.5)
    strings = (
        np.maximum(ln(d.x - 0.012 - 0.02 * v, 0.0030), ln(d.x + 0.012 + 0.012 * v, 0.0030))
        * d.front
        * (v > 0.02)
        * (v < 0.15)
    )
    o['B'] = strings
    o['h'] += 0.003 * strings
    o['lum'] = 1 + 0.05 * (fbm(d.P * 40, 2, 7) - 0.5)
    return o


def shorts(d, yw, hem):
    o = chinos(d, yw, hem)
    o['h'] -= 0.0014 * ln(d.y - d.y.min() - 0.022)
    return o


def leggings(d, yw, hem):
    o = d.new()
    v = waist(d, yw)
    o['h'] = 0.0010 * ss(0.075, 0.070, v) - 0.0009 * ln(d.dz, 0.002) * (d.y < d.W.y(1))
    o['A'] = plate(np.abs(d.dz + 0.004) - 0.012, 0.0015) * d.outer
    return o


# ---------------------------------------------------------------- tops
def ribs(t, n):
    return 0.0009 * np.sin(t * n)


def seams(d):
    return -0.0020 * ln(d.arm, 0.0026) * (d.ax > 0.1 * d.k) * (d.y > d.W.y(2.6)) - 0.0008 * ln(
        d.z - 0.012, 0.0022
    ) * d.trunk * (d.ax > 0.1)


def cufft(d):
    return np.arctan2(
        d.z - d.W.B.j['foreR'][2],
        d.y - np.interp(d.ax, [d.W.B.j['foreR'][0], d.W.B.j['handR'][0]], [d.W.B.j['foreR'][1], d.W.B.j['handR'][1]]),
    )


def hoodie(d, hem):
    o = d.new()
    k = d.k
    x, y = d.x, d.y
    hr = ss(hem + 0.058, hem + 0.050, y) * d.trunk
    cr = ss(-0.052, -0.044, d.wrist) * (d.sleeve != 0)
    h = (
        hr * ribs(d.theta, 130)
        + cr * ribs(cufft(d), 46)
        - 0.0030 * ln(y - hem - 0.056) * d.trunk
        - 0.0026 * ln(d.wrist + 0.050) * (d.sleeve != 0)
        + seams(d)
    )
    y0, y1 = hem + 0.058, hem + 0.245 * k
    p = poly(d.ax, y, [(-0.01, y0), (0.142 * k, y0), (0.142 * k, y0 + 0.055 * k), (0.085 * k, y1), (-0.01, y1)])
    f = d.front & d.trunk
    h += f * (0.0042 * plate(p, 0.0026) - 0.0016 * ln(p + 0.009))
    h += f * 0.0045 * plate(p, 0.02) * ss(0.02, 0.10, d.ax)
    o['B'] = ln(x, 0.0045) * f * (y > hem + 0.004)
    o['h'] = h
    o['lum'] = 1 + 0.06 * (fbm(d.P * 45, 2, 8) - 0.5) - 0.10 * hr - 0.10 * cr
    return o


def tee(d, hem):
    o = d.new()
    r = np.hypot(d.x / 0.084, (d.z - 0.02) / np.where(d.z < 0.02, 0.082, 0.060))
    nb = ss(1.27, 1.22, r) * (d.y > d.W.y(3))
    o['h'] = -0.0014 * ln((r - 1.24) * 0.075) + 0.0006 * nb - 0.0008 * ln(d.y - hem - 0.020) * d.trunk + seams(d)
    o['A'] = nb
    o['B'] = plate(rect(d.x, d.y, 0, d.W.y(3) - 0.01, 0.095 * d.k, 0.105 * d.k, 0.01), 0.001) * d.front * d.trunk
    return o


def shirt(d, hem):
    o = d.new()
    k = d.k
    f = d.front & d.trunk
    pl = plate(np.abs(d.x) - 0.016, 0.0014) * f
    h = 0.0013 * pl - 0.0011 * ln(np.abs(d.x) - 0.017) * f
    by = np.mod(d.W.y(5) - 0.065 - d.y, 0.088 * k) - 0.044 * k
    bt = plate(np.hypot(d.x, by) - 0.0052, 0.0012) * f
    o['B'] = bt
    h += 0.0016 * bt
    p = poly(
        d.x + 0.082 * k,
        d.y - d.W.y(3) + 0.055 * k,
        [
            (-0.054 * k, 0.06 * k),
            (0.054 * k, 0.06 * k),
            (0.054 * k, -0.048 * k),
            (0, -0.066 * k),
            (-0.054 * k, -0.048 * k),
        ],
    )
    h += (0.0014 * plate(p) - 0.0006 * ln(p + 0.004)) * f
    cu = ss(-0.062, -0.058, d.wrist) * (d.sleeve != 0)
    h += 0.0012 * cu - 0.0016 * ln(d.wrist + 0.062) * (d.sleeve != 0)
    h -= 0.0012 * ln(d.y - d.W.y(4) + 0.045 * k) * ~d.front * d.trunk
    o['h'] = h + seams(d)
    o['A'] = 0 * h
    return o


def jacket(d, hem, t0, w, lap, notch, pocket, vent, nb, dy):
    """shared by blazer and coat: lapels along the opening, overlap, buttons, pockets, vent"""
    o = d.new()
    k = d.k
    W = d.W
    x, y, ax = d.x, d.y, d.ax
    f = d.front & d.trunk
    b = ~d.front & d.trunk
    y0, y1 = W.y(t0), W.y(5)
    edge = w * k * (y - y0) / (y1 - y0)
    u = ax - edge
    t = np.clip((y - y0) / (y1 - y0), 0, 1.2)
    width = (
        lap * k * np.interp(t, [0, 0.12, notch, notch + 0.001, notch + 0.06, 1.2], [0.02, 0.35, 1.0, 0.55, 0.80, 0.80])
    )
    L = plate(u - width, 0.0022) * f * (y > y0 + 0.004)
    h = (
        0.0040 * L
        - 0.0034 * ln(u - width, 0.0030) * f * (y > y0)
        - 0.0030
        * ln((t - notch - 0.008) * (y1 - y0) - 0.25 * (u - width), 0.0022)
        * f
        * (u < width)
        * (u > width * 0.35)
    )
    ov = x + 0.010 * k
    h += 0.0018 * plate(-ov, 0.0014) * f * (y < y0 + 0.01) - 0.0040 * ln(ov, 0.0022) * f * (y < y0 + 0.012)
    bt = np.zeros(d.n)
    for i in range(nb):
        bt = np.maximum(bt, plate(np.hypot(x - 0.006 * k, y - (y0 - 0.016 - i * dy * k)) - 0.0085, 0.0014) * f)
    h += 0.0030 * bt
    o['B'] = bt
    yp = hem + pocket * k
    if pocket > 0.3:
        pk = np.minimum(
            rect(
                np.cos(0.35) * (ax - 0.115 * k) + np.sin(0.35) * (y - yp),
                -np.sin(0.35) * (ax - 0.115 * k) + np.cos(0.35) * (y - yp),
                0,
                0,
                0.013,
                0.078 * k,
            ),
            9,
        )
        h += (0.0030 * plate(pk) - 0.0020 * ln(pk)) * f
    else:
        pk = rect(ax, y, 0.105 * k, yp, 0.072 * k, 0.026 * k, 0.006)
        h += (0.0034 * plate(pk, 0.0020) - 0.0022 * ln(pk)) * f
        bw = rect(
            np.cos(0.12) * (x + 0.095 * k) - np.sin(0.12) * (y - W.y(3)),
            np.sin(0.12) * (x + 0.095 * k) + np.cos(0.12) * (y - W.y(3)),
            0,
            0,
            0.050 * k,
            0.011,
        )
        h += (0.0026 * plate(bw) - 0.0016 * ln(bw)) * f
    h -= 0.0018 * ln(x) * b * (y > hem + vent * k) + 0.0044 * ln(x - 0.004, 0.0026) * b * (y <= hem + vent * k)
    h += 0.0016 * plate(-(x - 0.004), 0.0016) * b * (y <= hem + vent * k)
    dart = ax - 0.088 * k - 0.02 * np.sin((y - hem) * 5)
    h -= 0.0012 * ln(dart) * f * (y < W.y(2.7)) * (y > yp + 0.03) + 0.0014 * ln(
        ax - 0.098 * k + 0.015 * np.cos((y - hem) * 6)
    ) * b * (y < W.y(3.2))
    sb = np.zeros(d.n)
    for i in range(3):
        sb = np.maximum(
            sb, plate(np.hypot(cufft(d) * 0.036 - 0.02, d.wrist + 0.040 + i * 0.016) - 0.0055, 0.0014) * (d.sleeve != 0)
        )
    o['B'] = np.maximum(o['B'], sb)
    o['h'] = h + 0.0022 * sb + seams(d) - 0.0010 * ln(y - hem - 0.004)
    o['lum'] = 1 + 0.05 * (fbm(d.P * [70, 30, 70], 2, 9) - 0.5)
    return o


def blazer(d, hem):
    return jacket(d, hem, 2.05, 0.064, 0.062, 0.66, 0.10, 0.20, 2, 0.105)


def coat(d, hem):
    return jacket(d, hem, 2.75, 0.070, 0.074, 0.52, 0.36, 0.34, 4, 0.115)


def parka(d, hem):
    o = d.new()
    k = d.k
    W = d.W
    x, y, ax = d.x, d.y, d.ax
    f = d.front & d.trunk
    b = ~d.front & d.trunk
    fl = plate(np.abs(x - 0.004) - 0.030 * k, 0.0024) * f
    h = 0.0046 * fl - 0.0030 * ln(np.abs(x - 0.004) - 0.031 * k) * f + 0.0012 * ln(np.abs(x - 0.004) - 0.024 * k) * f
    sn = np.zeros(d.n)
    for i in range(7):
        sn = np.maximum(
            sn, plate(np.hypot(x - 0.018 * k, y - (W.y(4) - 0.045 * k - i * 0.105 * k)) - 0.0070, 0.0012) * f
        )
    lo = rect(ax, y, 0.128 * k, hem + 0.165 * k, 0.082 * k, 0.095 * k, 0.008)
    lf = rect(ax, y, 0.128 * k, hem + 0.238 * k, 0.086 * k, 0.036 * k, 0.006)
    up = rect(ax, y, 0.108 * k, W.y(3) + 0.005, 0.062 * k, 0.070 * k, 0.008)
    uf = rect(ax, y, 0.108 * k, W.y(3) + 0.055 * k, 0.065 * k, 0.028 * k, 0.006)
    h += f * (
        0.0060 * plate(lo, 0.0040)
        - 0.0030 * ln(lo)
        + 0.0032 * plate(lf)
        - 0.0030 * ln(lf)
        + 0.0050 * plate(up, 0.0036)
        - 0.0028 * ln(up)
        + 0.0030 * plate(uf)
        - 0.0028 * ln(uf)
    )
    for cx, cy in ((0.128, hem + 0.212 * k), (0.108, W.y(3) + 0.036 * k)):
        sn = np.maximum(sn, plate(np.hypot(ax - cx * k, y - cy) - 0.0070, 0.0012) * f)
    yw = W.y(1.95)
    g = np.exp(-(((y - yw) / 0.035) ** 2))
    h += d.trunk * (
        -0.0050 * ln(y - yw, 0.006)
        + g * 0.0030 * (np.abs(vnoise(np.c_[d.theta * 22, y * 0, y * 0], 12) * 2 - 1) - 0.5) * ~(fl > 0.5)
    )
    h += -0.0022 * ln(y - hem - 0.030) * d.trunk
    cu = d.sleeve != 0
    h += cu * (
        -0.0030 * ln(d.wrist + 0.062, 0.0030)
        + 0.0032 * plate(rect(cufft(d) * 0.05, d.wrist, 0.02, -0.030, 0.040, 0.016))
    )
    h -= 0.0018 * ln(y - W.y(4) + 0.035 * k) * d.trunk * (1 - fl)
    o['B'] = sn
    o['h'] = h + 0.0022 * sn + seams(d)
    o['lum'] = 1 + 0.07 * (fbm(d.P * 30, 2, 9) - 0.5)
    return o


def puffer(d, hem):
    o = d.new()
    k = d.k
    x, y = d.x, d.y
    f = d.front & d.trunk
    z = ln(x, 0.0060) * f
    o['B'] = ss(0.35, 0.75, z)
    o['h'] = -0.0050 * ln(np.abs(x) - 0.011, 0.0035) * f
    pk = np.abs(d.ax - 0.150 * k)
    m = f * (y > hem + 0.05 * k) * (y < hem + 0.22 * k)
    o['h'] -= 0.0045 * ln(pk, 0.0030) * m
    o['A'] = 0 * x
    return o


def dress(d, hem):
    o = d.new()
    k = d.k
    o['h'] = -0.0016 * ln(d.y - d.W.y(2) - 0.01 * k) * d.trunk + 0.5 * seams(d) - 0.0008 * ln(d.y - hem - 0.016)
    r = np.hypot(d.x / 0.105, (d.z - 0.02) / np.where(d.z < 0.02, 0.120, 0.066))
    o['h'] += 0.0010 * ss(1.12, 1.09, r) * (d.y > d.W.y(2.9))
    return o


def abaya(d, hem):
    o = d.new()
    o['A'] = np.maximum(
        ss(-0.040, -0.036, d.wrist) * (d.sleeve != 0), plate(np.abs(d.x) - 0.014, 0.0014) * d.front * d.trunk
    )
    o['h'] = 0.0010 * o['A'] + 0.5 * seams(d)
    return o


# ---------------------------------------------------------------- sewn-on parts: (name, V, Q, dict of constants)
class Seat:
    """Where a ring of radius r around the neck meets the clothed shoulders: seats collars and hoods. Angle 0 = front, pi = back."""

    def __init__(s, W, grow, z0=None):
        n = W.B.j['neck']
        z0 = 0.47 * n[2] if z0 is None else z0
        s.W, s.g, s.z0 = W, grow, z0
        s.a = np.linspace(0, np.pi, 33)
        s.r = np.linspace(0.05, 0.16, 23)
        s.ys = np.linspace(n[1] + 0.09, n[1] - 0.20, 146)
        A, Rr, Y = np.meshgrid(s.a, s.r, s.ys, indexing='ij')
        P = np.stack([np.sin(A) * Rr, Y, z0 - np.cos(A) * Rr], -1).reshape(-1, 3).astype(F32)
        d = np.minimum(W.trunk(P, grow), W.neck(P, grow * 0.3)).reshape(A.shape)
        s.H = s.ys[np.argmax(d < 0, 2)]

    def __call__(s, a, r):
        from scipy.ndimage import map_coordinates as mc

        a, r = np.broadcast_arrays(np.abs(a), r)
        return mc(
            s.H, [np.clip(a / np.pi * 32, 0, 32).ravel(), np.clip((r - 0.05) / 0.005, 0, 22).ravel()], order=1
        ).reshape(a.shape)


class Edge:
    """The neck hole of a finished garment by angle: its collar stands on the seam. Same tilted frame as ring()"""

    def __init__(s, W, V, E):
        n = W.B.j['neck']
        s.z0 = 0.47 * n[2]
        p = V[np.unique(E)]
        p = p[(p[:, 1] > W.y(1.6)) & (np.abs(p[:, 0]) < 0.15 * W.k)]
        z = p[:, 2] - s.z0 + 0.20 * (p[:, 1] - n[1])
        a = np.linspace(0, np.pi, 65)
        w = np.exp(-(((a[:, None] - np.arctan2(np.abs(p[:, 0]), -z)) / 0.09) ** 2)) + 1e-12
        w /= w.sum(1, keepdims=True)
        s.y, s.r = w @ p[:, 1], w @ np.hypot(p[:, 0], z)


def oval(a):
    return np.interp(
        np.abs(a), [0, 0.8, 1.57, 2.3, np.pi], [1.12, 1.05, 1.0, 1.12, 1.26]
    )  # necks sit behind the pit of the collar


def hood_down(W, grow=0.02, big=0.0, fur=False):
    """hood resting on the back: a roll around the neck that opens into a pouch behind"""
    k = W.k
    n = W.B.j['neck']
    s = 1 + big
    S = Seat(W, grow)
    nr = W.B.neckr[0] / 0.060
    t = np.linspace(-np.pi, np.pi, 45)
    back = 0.5 - 0.5 * np.cos(t)
    R = (0.012 + 0.017 * back**0.8) * k * s
    rr = (0.078 * oval(t) * nr + R * 0.55) * s
    y = (
        np.convolve(np.pad(S(t, 0.076 * oval(t) * nr), 3, 'wrap'), np.ones(7) / 7, 'valid')
        + R * 0.45
        - 0.008 * k * back
    )
    C = np.c_[np.sin(t) * rr, y, S.z0 - np.cos(t) * rr]
    o = C[0]

    def f(P):
        P = P.astype(F32)
        d = np.full(len(P), 9.0)
        for i in range(44):
            d = smin(d, cap(P, C[i], C[i + 1], R[i], R[i + 1]), 0.004)
        q = P - (o + np.array([0, -0.080, 0.010]) * k * s).astype(F32)
        pouch = ell(q @ rot(0.10, 0, 0).T.astype(F32), (0, 0, 0), np.array([0.128, 0.112, 0.034]) * k * s)
        d = smin(d, pouch, 0.050 * k)
        d = smax(d, 0.006 - W.neck(P, 0.004), 0.012 * k)
        a = np.arctan2(P[:, 0], P[:, 1] - o[1] - 0.09 * k)
        r = length(P - o.astype(F32))
        fold = np.abs(vnoise(np.c_[a * 4.2 + 2.2 * vnoise(P * 9, 40), r * 15, 0 * a], 41) * 2 - 1) - 0.4
        sag = np.sin(r * 95 + 1.5 * vnoise(P * 11, 39)) * ss(0.03, 0.08, r)
        return d - (0.0075 * fold + 0.0028 * sag) * k * ss(-0.02, 0.06, P[:, 2]) - 0.003 * (fbm(P * 40, 2, 42) - 0.5)

    V, Q = mesh(f, o + np.array([-0.17, -0.24, -0.24]) * k * s, o + np.array([0.17, 0.10, 0.10]) * k * s, 0.0042)
    out = [('hood', V, Q, dict(w='hood'))]
    if fur:
        e = C[4:-4] + np.array([0, 0.012, 0]) * k + (C[4:-4] - [0, 0, S.z0]) * [0.10, 0, 0.06]

        def g(P):
            P = P.astype(F32)
            d = np.full(len(P), 9.0)
            for i in range(len(e) - 1):
                d = np.minimum(d, cap(P, e[i], e[i + 1], 0.017 * k, 0.017 * k))
            return d - 0.016 * k * (vnoise(P * [150, 80, 150], 43) + 0.5 * vnoise(P * 230, 44) - 0.55)

        v, q = mesh(g, e.min(0) - 0.05, e.max(0) + 0.05, 0.0042, it=1)
        v, q = chunks(v, q, 0.05)
        out.append(('fur', v, q, dict(w='hood', B=1.0)))
    return out


def ring(W, S, r0, flare, top, bot, gap, th=0.0016, h=0.0030):
    """collar band that stands on the shoulders (Seat; r0 = radius) or on a seam (Edge; r0 = offset): edges as heights above the seat line by angle, flaring outward toward the lower edge"""
    k = W.k
    aa = np.linspace(0, np.pi, 65)
    if isinstance(S, Edge):
        base, rad = S.y, S.r + r0 * k
    else:
        rad = r0 * W.B.neckr[0] / 0.060 * oval(aa)
        base = np.convolve(np.pad(S(aa, rad), 4, 'edge'), np.ones(9) / 9, 'valid')
    y0, y1 = base.min() - 0.12, base.max() + 0.10

    def f(P):
        P = P.astype(F32)
        x, y, z = P[:, 0], P[:, 1], P[:, 2] - S.z0 + 0.20 * (P[:, 1] - W.B.j['neck'][1])
        a = np.arctan2(np.abs(x), -z)
        b = np.interp(a, aa, base)
        T, Bt = b + top(a) * k, b + bot(a) * k
        u = np.clip((T - y) / np.maximum(T - Bt, 1e-4), 0, 1)
        d = np.abs(np.hypot(x, z) - np.interp(a, aa, rad) - flare(a, u) * k) - (th(a, y, u) if callable(th) else th)
        d = np.maximum(d, np.maximum(y - T, Bt - y))
        return smax(d, gap(a, y - b, np.abs(x)), 0.002)

    return mesh(f, (-0.17, y0, -0.20), (0.17, y1, 0.19), h)


def shirt_collar(W, S, r=0.066, open_=0.006):
    return ring(
        W,
        S,
        r,
        lambda a, u: -0.002 + np.interp(a, [0, 0.5, 1.2, np.pi], [0.030, 0.034, 0.018, 0.012]) * u**1.3,
        lambda a: np.interp(a, [0, 0.5, 1.6, np.pi], [0.022, 0.026, 0.032, 0.036]),
        lambda a: np.interp(a, [0, 0.28, 0.50, 0.72, 1.3, np.pi], [-0.022, -0.028, -0.034, -0.018, -0.010, -0.009]),
        lambda a, y, x: open_ + 0.45 * np.maximum(0.016 - y, 0) - x - (a > 1.4),
        0.0026,
        0.0026,
    )


def coat_collar(W, S, r=0.082, high=0.040):
    return ring(
        W,
        S,
        r,
        lambda a, u: np.interp(a, [0, 0.6, 1.3, np.pi], [0.040, 0.036, 0.022, 0.018]) * u,
        lambda a: np.interp(a, [0.3, 0.8, 1.4, np.pi], [-0.010, 0.010, 0.8 * high, high]),
        lambda a: np.interp(a, [0.3, 0.7, 1.2, 1.8, np.pi], [-0.050, -0.044, -0.016, -0.006, -0.004]),
        lambda a, y, x: 0.052 - x - (a > 1.4),
        0.0024,
        0.0034,
    )


def tube_collar(W, S, r=0.078, high=0.066, rows=2, open_=0.004):
    return ring(
        W,
        S,
        r,
        lambda a, u: 0.012 * u,
        lambda a: np.interp(a, [0, 1.5, np.pi], [high - 0.006, high - 0.010, high]),
        lambda a: np.interp(a, [0, 1.5, np.pi], [-0.034, -0.020, -0.014]),
        lambda a, y, x: open_ - x - (a > 1.0),
        lambda a, y, u: (
            (0.004 + 0.012 * np.abs(np.sin(np.pi * u * rows)) ** 0.6 + 0.003 * vnoise(np.c_[a * 12, y * 60, 0 * a], 45))
            * W.k
        ),
        0.0040,
    )


def rib_collar(W, S, r=0.072, high=0.024):
    return ring(
        W,
        S,
        r,
        lambda a, u: 0.006 * u,
        lambda a: 0 * a + high,
        lambda a: 0 * a - 0.012,
        lambda a, y, x: 0 * x - 1,
        lambda a, y, u: 0.0030 + 0.0007 * np.sin(a * 60),
        0.0032,
    )


def dickey(W, ease, y0, half):
    """what shows inside an open jacket: the front of the shirt or sweater below"""
    n = W.B.j['neck']
    f = lambda P: smin(W.trunk(P.astype(F32), ease), W.neck(P.astype(F32), ease * 0.4), 0.03)
    V, Q = mesh(f, (-half - 0.03, W.y(y0) - 0.03, -0.30), (half + 0.03, n[1] + 0.06, 0.02), 0.007)
    return largest(
        *snap_clip(
            V,
            Q,
            [
                lambda p: np.abs(p[:, 0]) - half,
                lambda p: p[:, 2] + 0.012,
                lambda p: W.y(y0) - p[:, 1],
                W.neckline(0.066, 0.074, 0.052),
            ],
            0.007,
        )
    )


def front_z(surf, x, y):
    """front surface of a draped garment (vertex cloud) at (x, y)"""
    from scipy.spatial import cKDTree as T

    V = surf[surf[:, 2] < 0.02]
    d, i = T(V[:, :2]).query(np.c_[x, y], 6)
    return V[i, 2].min(1)


def tie(W):
    k = W.k
    n = W.B.j['neck']
    y1 = n[1] - 0.006 * k
    ys = np.linspace(y1, W.y(1.75), 14)
    zs = []
    for y in ys:
        t = np.linspace(-0.30, 0, 301)
        P = np.c_[0 * t, 0 * t + y, t].astype(F32)
        d = np.minimum(W.trunk(P, 0.013), W.neck(P, 0.013))
        zs.append(t[np.argmax(d < 0)])

    def f(P):
        P = P.astype(F32)
        y = P[:, 1]
        z = np.interp(y, ys[::-1], zs[::-1])
        v = (y1 - y) / k
        w = np.interp(v, [0, 0.020, 0.032, 0.040, 0.12, 0.40], [0.021, 0.019, 0.013, 0.013, 0.026, 0.038]) * k
        knot = ss(0.040, 0.030, v)
        return smax(
            np.abs(P[:, 2] - z + 0.003 + 0.008 * knot)
            - 0.0028
            - 0.009 * knot * np.sqrt(np.clip(1 - (P[:, 0] / w) ** 2, 0, 1)),
            np.maximum(np.abs(P[:, 0]) - w, np.maximum(y - y1, ys[-1] - y)),
            0.003,
        )

    return mesh(f, (-0.06, ys[-1] - 0.01, -0.30), (0.06, y1 + 0.01, -0.02), 0.0032)


def cuffs(W, r=0.036, a0=-0.045, a1=0.012, q=1):
    a, e, w = W.B.arm(q)
    d = (w - e) / np.linalg.norm(w - e)
    f = lambda P: np.maximum(
        np.abs(length(seg(P.astype(F32), w - d * 0.2, w + d * 0.2)[1]) - r * W.k) - 0.0016,
        np.maximum((P - w) @ d - a1, a0 - (P - w) @ d),
    )
    return mesh(f, w - 0.07, w + 0.07, 0.0032)


def strings(W, surf, l=0.15):
    """hood drawstrings hanging on the chest"""
    k = W.k
    n = W.B.j['neck']
    out = []
    for q, L in ((1, l), (-1, l * 0.92)):
        t = np.linspace(0, 1, 9)
        y = n[1] - 0.062 * k - L * k * t
        x = q * (0.034 + 0.010 * t) * k
        pts = np.c_[x, y, front_z(surf, x, y) - 0.003]
        out.append(
            mesh(
                lambda P, pts=pts: np.minimum.reduce(
                    [cap(P.astype(F32), pts[i], pts[i + 1], 0.0032 if i < 7 else 0.0045) for i in range(8)]
                ),
                np.min(pts, 0) - 0.012,
                np.max(pts, 0) + 0.012,
                0.0026,
            )
        )
    v, q, _ = join(out, True)
    return v, q


def extras(name, W, surf, seam):
    """sewn-on parts per garment: (part name, V, faces, constants); surf, seam: points and open edges of the finished garment"""
    on = lambda: Edge(W, surf, seam)
    if name == 'hoodie':
        return hood_down(W) + [('strings', *strings(W, surf), dict(B=1.0, w='chest'))]
    if name == 'shirt':
        return [('collar', *shirt_collar(W, on(), -0.003), dict(w='neck'))]
    if name == 'blazer':
        return [
            ('collar', *coat_collar(W, on(), -0.004, 0.030), dict(w='neck')),
            ('front', *dickey(W, 0.010, 1.75, 0.085), dict(A=1.0, w='chest')),
            ('shirtcollar', *shirt_collar(W, Seat(W, 0.008)), dict(A=1.0, w='neck')),
            ('tie', *tie(W), dict(B=1.0, A=1.0, w='chest')),
            ('cuffs', *cuffs(W), dict(A=1.0, w='arm', mirror=True)),
        ]
    if name == 'coat':
        return [
            ('collar', *coat_collar(W, on(), -0.004, 0.042), dict(w='neck')),
            ('front', *dickey(W, 0.014, 2.4, 0.10), dict(A=1.0, w='chest')),
            ('knit', *rib_collar(W, Seat(W, 0.012), 0.070, 0.034), dict(A=1.0, w='neck')),
        ]
    if name == 'parka':
        return hood_down(W, 0.034, 0.08, True) + [('neck', *tube_collar(W, on(), -0.012, 0.058, 1), dict(w='neck'))]
    if name == 'puffer':
        return [('collar', *tube_collar(W, on(), -0.012), dict(w='neck'))]
    return []
