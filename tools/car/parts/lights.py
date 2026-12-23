"""Lamps of the GT3 RS (type 992.1), modelled from the measured curves in data/car and from the readings in lights_read.py and lights_cams.py.
    .cache/venv/bin/python tools/car/parts/lights.py [--fresh]      writes .cache/car/parts/lights.npz and data/car/lights.json; --fresh solves the readings again (needed when curves or cameras have moved)
Car space, metres. The right-hand lamps are built (x > 0) and mirrored; lettering is built for each side. Every light function has a slot of its own, every lamp is a group of triangles (ranges in lights.json)."""

import json, os, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '..')]
from lights_kit import *
import lights_read, lights_cams

OUT = path('.cache', 'car', 'parts')
DIR = os.path.join(OUT, 'lights')
smooth = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1))
FRONT, REAR = (
    (1.4, 1.5, -5.0),
    (0.6, 1.3, 6.0),
)  # places the lamps are looked at from: they decide which side of an open sheet is its front


# ================================================================ headlamp
def headlamp(K, R):
    h, c, w = lights_read.dome_frame()
    q = R['dome']
    n = 88
    th = np.linspace(0, 2 * np.pi, n, endpoint=False)

    def polar(P):
        a = np.arctan2((P - c) @ w[1], (P - c) @ w[0])
        return np.stack([np.interp(th, a, P[:, k], period=2 * np.pi) for k in range(3)], 1)

    H, B = polar(h), polar(np.array(R['bezel']))
    flat = H - c - ((H - c) @ w[2])[:, None] * w[2]
    size = np.linalg.norm(flat, axis=1)
    G = 'head'
    surf = lambda rho: lights_read.dome(q, rho, H, c, w)  # rho [m, n]: 0 middle, 1 paint edge
    e = 1 - 0.00175 / size
    E = surf(e[None])[0]
    tr = unit(E - surf((e - 0.03)[None])[0])
    tt = unit(np.roll(E, -1, 0) - np.roll(E, 1, 0))
    N = np.cross(tr, tt)
    N *= np.sign(N @ w[2])[:, None]
    # clear cover: dome, rolled edge, skirt down into the gap
    r = 0.0016
    mid = E - r * tr - r * N
    roll = [mid + r * (np.sin(a) * tr + np.cos(a) * N) for a in (0.0, 0.8, 1.57)]
    rows = [surf(np.outer(np.r_[np.linspace(0, 0.9, 8), 0.97], 1 - (0.00175 + r) / size))]
    v, f, uv = sheet(np.concatenate(rows + [np.stack(roll + [roll[-1] - 0.011 * N])]), True)
    K.add(v, f, 'lens_clear', G, np.stack([(v - c) @ w[1], (v - c) @ w[0]], 1), see=c + w[2] * 3, deg=50)
    # black flange under the paint: nothing can be seen through the gap
    a = roll[-1] - 0.0105 * N
    v, f, uv = sheet(np.stack([a - 0.001 * tr, a + 0.006 * tr, a + 0.006 * tr + 0.004 * N]), True)
    K.add(v, f, 'rubber', G, uv, see=c + w[2] * 3)
    # surround: black band printed under the edge of the cover, a step, then gloss black down to the bright bezel
    bn = unit(np.cross(np.roll(B, -1, 0) - np.roll(B, 1, 0), B - B.mean(0))).mean(0)
    bn = unit(bn * np.sign(bn @ w[2]))
    bt = unit(np.roll(B, -1, 0) - np.roll(B, 1, 0))
    bo = np.cross(bt, bn)
    bo *= np.sign((bo * (B - B.mean(0))).sum(1))[:, None]
    under = lambda d, k: surf((1 - d / size)[None])[0] - k * N
    s0, s1 = under(0.0035, 0.0032), under(0.0095, 0.0036)
    s2 = s1 - 0.0022 * N - 0.0006 * tr
    s4 = B + 0.0022 * bo + 0.0002 * bn
    s3 = s2 * 0.45 + s4 * 0.55 + 0.0012 * bn
    v, f, uv = sheet(
        np.stack(
            [roll[-1] - 0.009 * N, s0 - 0.0004 * N, s0 + 0.0008 * -tr, s1, s2, s3, s4, B + 0.0016 * bo - 0.002 * bn]
        ),
        True,
    )
    K.add(v, f, 'paint_black', G, uv, see=c + w[2] * 3, deg=40)
    a = np.linspace(-0.35, np.pi + 0.35, 6)
    v, f, uv = sheet(np.stack([B + 0.0016 * (np.cos(t) * bo + np.sin(t) * bn) for t in a]), True)
    K.add(v, f, 'chrome', G, uv, see=c + w[2] * 3, deg=60)
    # bowl: straight back from the bezel to the rear wall
    zb, yc = -1.642, 0.690
    d = np.maximum(zb - B[:, 2], 0.006)
    M = np.stack(
        [c[0] + 0.94 * (B[:, 0] - c[0]), yc + (B[:, 1] - yc) * np.where(B[:, 1] < yc, 0.56, 0.78), B[:, 2] + d], 1
    )
    b0 = B - 0.0016 * bo - 0.0006 * bn
    o = np.array([c[0], yc, zb + 0.004])
    wall = (
        [b0 + (M - b0) * t for t in (0, 0.2, 0.45, 0.72, 0.93)]
        + [M + (o - M) * 0.05 + [0, 0, 0.0015]]
        + [M + (o - M) * t + [0, 0, 0.003] for t in (0.3, 0.65, 1)]
    )
    v, f, uv = sheet(np.stack(wall), True)
    K.add(v, f, 'lamp_body', G, np.stack([v[:, 0], v[:, 1] - v[:, 2]], 1), see=(0.70, 0.74, -1.80), deg=45)
    bowl = (v, f)
    clear = min(float(((surf(np.array([[t] * n]))[0] - B) @ bn).min()) for t in (0.85, 0.9))
    print(
        'headlamp: outline to bezel %.1f..%.1f mm, cover above the bezel plane at least %.1f mm'
        % (np.linalg.norm(H - B, axis=1).min() * 1e3, np.linalg.norm(H - B, axis=1).max() * 1e3, clear * 1e3)
    )
    module(K, R, G)
    floor(K, bowl, G)
    return dict(c=c, w=w, B=B, bowl=bowl, surf=surf)


BARREL = [
    (0, 31.2),
    (14, 31.2),
    (24, 31),
    (29.5, 28),
    (33, 20),
    (35.8, 9),
    (36.6, -1),
    (35.4, -11),
    (32, -20),
    (27.5, -27),
    (21, -30.8),
    (12, -31.2),
    (0, -31.2),
]  # front edge of the projector, right half, mm


def barrel(n=56):
    p = np.array(BARREL, float)
    p = np.concatenate([p, p[-2:0:-1] * [-1, 1]])
    return ccw(resample(p, n, closed=True))


def module(K, R, G):
    """projector, cup above it, four crystal windows: local frame in mm, origin in the middle of the projector, u outwards, v up, w forwards"""
    P = {k: np.array(v) for k, v in R['points'].items()}
    O = np.mean([P[k] for k in ('proj_low_o', 'proj_low_i', 'waist_low_o', 'waist_low_i')], 0)
    F = Frame(O, [[1, 0, 0], [0, 1, 0], [0, 0, -1]])
    L = {k: F.back(p) for k, p in P.items()}
    ring = barrel()
    lay = lambda p, z: F(np.c_[p, np.broadcast_to(np.asarray(z, float), len(p))])
    see = F([0, 60, 900])
    put = lambda S, slot, deg=32, uv=None, closed=True: (
        lambda v, f, t: K.add(v, f, slot, G, t if uv is None else uv, see=see, deg=deg)
    )(*sheet(S, closed))
    # projector: barrel, black frame, thin bright ring, convex lens
    put(
        np.stack(
            [
                lay(ring * 0.96, -52),
                lay(ring, -14),
                lay(ring, -1.2),
                lay(inset(ring, 0.5), -0.2),
                lay(inset(ring, 1), 0),
                lay(inset(ring, 2.3), -0.3),
                lay(inset(ring, 2.6), -1.5),
            ]
        ),
        'paint_black',
    )
    put(
        np.stack(
            [
                lay(inset(ring, 2.5), -1.4),
                lay(inset(ring, 2.7), -0.4),
                lay(inset(ring, 3.1), -0.4),
                lay(inset(ring, 3.4), -2.5),
            ]
        ),
        'chrome',
        50,
    )
    q = inset(ring, 3.3)
    rho = np.array([1, 0.93, 0.82, 0.68, 0.5, 0.27, 0])
    S = np.stack([lay(q * r, -1.8 + 11.5 * (1 - r**2.3)) for r in rho])
    v, f, _ = sheet(S, True)
    K.add(v, f, 'lamp_low', G, (F.back(v)[:, :2] / [73, 62.4]) + 0.5, see=see, deg=60)
    for y, half in ((32.0, 28), (-32.0, 21)):
        v, f = prism(F, [(-half, y - 0.7), (half, y - 0.7), (half, y + 0.7), (-half, y + 0.7)], -3, 1.2, 0.25)
        K.add(v, f, 'chrome', G, solid=True)
    # waist and cup: an open tray that rises to the back between two polished flanks
    v, f = prism(F, [(-28, 32.8), (28, 32.8), (21.2, 42.4), (-21.2, 42.4)], -40, 0.4, 0.8)
    K.add(v, f, 'paint_black', G, solid=True)
    for s in (1, -1):
        A, Bk, Cb, Ct = (
            np.array([s * 21, 42.6, 0]),
            np.array([s * 27, 56.5, -46]),
            np.array([s * 40.5, 69.7, -51]),
            np.array([s * 51, 62.7, -53.5]),
        )
        put(
            F(np.stack([np.stack([A, Bk]), np.stack([A + [s * 0.9, 0.5, 0.4], Ct])]).transpose(1, 0, 2)),
            'chrome',
            closed=False,
        )
        put(
            F(
                np.stack(
                    [
                        np.stack([A + [s * 0.9, 0.5, 0.4], Ct]),
                        np.stack([A + [s * 2.2, -0.6, -1], Ct + [s * 1.5, -6, -2]]),
                    ]
                )
            ),
            'lamp_body',
            closed=False,
        )
        put(F(np.stack([np.stack([Bk, Ct]), np.stack([np.array([s * 27, 68, -50]), Cb])])), 'lamp_body', closed=False)
        for k in (7, 13):
            a, b = A + [s * k, -2.5 - k * 0.2, -4], A + (Ct - A) * 0.74 + [s * k, -2.5 - k * 0.3, -4]
            v, f, uv = sweep(F(np.stack([a, b])), [(-1.6, -1), (1.6, -1), (1.3, 1), (-1.3, 1), (-1.6, -1)], (0, 1, 0))
            K.add(v, f, 'chrome', G, solid=True)
    put(
        F(
            np.array(
                [
                    [(-21, 42.6, 0), (0, 42.6, 0.5), (21, 42.6, 0)],
                    [(-23, 47.5, -15), (0, 47.3, -15), (23, 47.5, -15)],
                    [(-27, 56.5, -46), (0, 56.3, -46), (27, 56.5, -46)],
                    [(-27, 68, -50), (0, 68, -50), (27, 68, -50)],
                    [(-40.5, 69.7, -51), (0, 70.5, -51), (40.5, 69.7, -51)],
                ],
                float,
            )
        ),
        'lamp_body',
        closed=False,
    )
    tilt = lambda p: F(np.c_[p[:, 0], 57.6 + (p[:, 1] - 57.6) * 0.97, -46.4 - (p[:, 1] - 57.6) * 0.35 + p[:, 2]])
    poly = round_poly([(-25, 58.4), (25, 58.4), (25, 66.8), (-25, 66.8)], 2.5, 3)
    v, f = prism(tilt, poly, -1, 1.2, 0.4)
    K.add(v, f, 'chrome', G, solid=True)
    v, f = prism(tilt, inset(ccw(poly), 1.2), 0, 1.9, 0.5)
    K.add(v, f, 'lamp_high', G, solid=True)
    # windows: crystal wedges, upper pair from the readings, lower pair their mirror images below the projector
    for s, up, Q in (
        (1, 1, [(38, 34.8, 2), (69, 39.8, -40), (75, 23, -36), (51, 22.5, 1)]),
        (1, -1, None),
        (-1, 1, [(38, 34.8, 2), (66, 39.8, -8), (72, 23, -5), (51, 22.5, 2)]),
        (-1, -1, None),
    ):
        Q = np.array(Q, float) if Q else last
        last = Q
        q = Q * [s, up, 1]
        window(K, F, q, G, see)


def window(K, F, q, G, see):
    """one point of the running light: chrome frame, crystal with upright prisms, side walls running back. q: apex, outer top, outer bottom, inner bottom"""
    m = 15
    t = np.linspace(0, 1, m)
    mid = q.mean(0)
    nrm = unit(np.cross(q[1] - q[0], q[3] - q[0]))
    nrm = nrm * np.sign(nrm[2])
    g = q + (mid - q) / np.linalg.norm(mid - q, axis=1, keepdims=True) * 2.2
    a, b = g[0] + (g[1] - g[0]) * t[:, None], g[3] + (g[2] - g[3]) * t[:, None]
    ridge = np.where(np.arange(m) % 2, 1.7, 0.5)[:, None] * nrm
    v, f, uv = sheet(
        F(
            np.stack(
                [
                    a + ridge * 0.1,
                    a * 0.93 + b * 0.07 + ridge,
                    a * 0.5 + b * 0.5 + ridge * 1.15,
                    a * 0.07 + b * 0.93 + ridge,
                    b + ridge * 0.1,
                ]
            )
        )
    )
    K.add(v, f, 'lamp_drl', G, uv, see=see, deg=20)
    out = np.stack([q + [0, 0, -1.5], q, q + nrm * 0.9, g + nrm * 0.9, g])
    v, f, uv = sheet(F(out), True)
    K.add(v, f, 'chrome', G, uv, see=see, deg=20)
    skirt = np.stack([q, np.c_[q[:, :2] * 0.985, np.minimum(q[:, 2] - 14, -58)]])
    v, f, uv = sheet(F(skirt), True)
    K.add(v, f, 'lamp_body', G, uv, solid=True, deg=20)


def floor(K, bowl, G):
    """rows of short raised dashes fanning out on the floor of the bowl"""
    v, f = bowl
    V, Q, k = [], [], 0
    ground = lambda p: p + np.array([0, -1.0, 0]) * cast(p, [0, -1, 0], v, f)[:, None]
    for i in range(-9, 9):
        for j in range(7):
            t = (j + 0.5 * (i % 2)) / 7
            z = -1.716 - 0.128 * t
            x = 0.6985 + (i + 0.5) * (0.0046 + 0.0019 * t)
            p = np.array([[x, 0.655, z + 0.0055], [x + (i + 0.5) * 0.0019 * 0.011 / 0.128, 0.655, z - 0.0055]])
            g = ground(p)
            if np.isnan(g).any() or np.abs(np.diff(g[:, 1])) > 0.006 or g[:, 1].max() > 0.628 or g[0, 1] > 0.655:
                continue
            s = np.array([0.0009, 0, 0])
            u = np.array([0, 0.0010, 0])
            V.append(
                np.stack(
                    [
                        g[0] - s,
                        g[0] + s,
                        g[1] + s,
                        g[1] - s,
                        g[0] + u + (g[1] - g[0]) * 0.1,
                        g[1] + u - (g[1] - g[0]) * 0.1,
                    ]
                )
            )
            Q.append(np.array([(0, 1, 4), (1, 2, 5), (1, 5, 4), (2, 3, 5), (3, 0, 4), (3, 4, 5)]) + k)
            k += 6
    if V:
        K.add(np.concatenate(V), np.concatenate(Q), 'lamp_body', G, see=(0.70, 1.2, -1.9), deg=15)


# ================================================================ lamps in the front bumper
def filled(outline, nu, nv, bulge, out, shrink=0.0):
    """lens on a long closed outline: columns between its lower and upper edge, bulging by so many metres -> (grid [nv, nu, 3], normal)"""
    p = resample(outline, 400, closed=True)
    c = p.mean(0)
    A = np.linalg.svd(p - c)[2]
    L, N = A[0], A[2] * np.sign(A[2] @ out)
    S = np.cross(N, L)
    l = (p - c) @ L
    lo, hi = l.min(), l.max()
    u = (lo + hi) / 2 - np.cos(np.linspace(0, np.pi, nu)) * (hi - lo) / 2 * (1 - 1e-6)
    q = np.roll(p, -1, 0)
    top, bot = [], []
    for x in u:
        a, b = l, np.roll(l, -1)
        k = np.flatnonzero((a - x) * (b - x) <= 0)
        r = p[k] + (q[k] - p[k]) * ((x - a[k]) / np.where(b[k] == a[k], 1, b[k] - a[k]))[:, None]
        y = (r - c) @ S
        top.append(r[y.argmax()])
        bot.append(r[y.argmin()])
    top, bot = np.array(top), np.array(bot)
    w = np.linalg.norm(top - bot, axis=1)
    k = np.minimum(shrink / np.maximum(w, 1e-6), 0.5)[:, None]
    top, bot = top + (bot - top) * k, bot + (top - bot) * k
    t = np.linspace(0, 1, nv)[:, None, None]
    return bot + (top - bot) * t + N * (
        bulge * (1 - np.abs(2 * t - 1) ** 2.4) * np.minimum(w / w.max() * 1.6, 1)[None, :, None]
    ), N


def marker(K, C):
    p = resample(C['marker'], 72, closed=True)
    g, N = filled(C['marker'], 30, 7, 0.0025, (1, 0.1, -0.2), 0.0032)
    c = p.mean(0)
    G = 'marker'
    e = unit(np.cross(np.roll(p, -1, 0) - np.roll(p, 1, 0), N))
    e *= np.sign((e * (p - c)).sum(1))[:, None]
    v, f, uv = sheet(
        np.stack(
            [
                p + e * 0.004 - N * 0.010,
                p - e * 0.0008 - N * 0.010,
                p - e * 0.0008 - N * 0.0008,
                p - e * 0.0016,
                p - e * 0.0036 - N * 0.0001,
                p - e * 0.0040 - N * 0.0012,
            ]
        ),
        True,
    )
    K.add(v, f, 'rubber', G, uv, see=c + N * 2, deg=40)
    v, f, uv = sheet(g)
    K.add(v, f, 'lamp_ind_r', G, uv, see=c + N * 2, deg=60)
    return g[3, 15] + N * 0.01, N


def slot(K, C):
    """light strip under the paint edge of the front bumper: gloss black bar, light guide, clear cover"""
    p = resample(C['drl'], 300)
    G = 'slot'
    T = unit(np.gradient(p[:, [0, 2]], axis=0))
    n = np.stack([-T[:, 1], np.zeros(len(p)), T[:, 0]], 1)
    n *= np.sign(n @ np.array([0.3, 0, -1]))[:, None]

    def loft(x0, x1, prof, m):
        i = np.interp(np.linspace(x0, x1, m), p[::-1, 0], np.arange(len(p))[::-1])
        at = lambda q: np.stack([np.interp(i, np.arange(len(p)), q[:, k]) for k in range(3)], 1)
        a, y = np.array(prof, float).T * 1e-3
        base = at(p)
        return np.stack([base + at(n) * s + [0, 1, 0] * np.array(t) for s, t in zip(a, y)])

    see = (1.0, 0.6, -4.0)
    box = [(-28, -1.8), (-2.6, -1.8), (-1.2, -2.8), (-0.6, -14), (-2.4, -20), (-3.6, -22), (-28, -22)]
    S = loft(0.722, 0.492, box, 30)
    v, f, uv = sheet(S)
    K.add(v, f, 'paint_black', G, uv, see=see, deg=40)
    for k in (0, -1):
        r = S[:, k]
        K.add(
            r,
            [(0, i, i + 1) for i in range(1, len(r) - 1)],
            'paint_black',
            G,
            see=r.mean(0) + (S[:, k] - S[:, 1 if k == 0 else -2]).mean(0) * 100,
        )
    guide = [(-3, -4.2), (-0.4, -4.6), (0.2, -6.5), (0.5, -10), (0.2, -13.6), (-0.4, -15.4), (-3, -15.8)]
    v, f, uv = sheet(loft(0.690, 0.521, guide, 26))
    K.add(v, f, 'lamp_ind_r', G, uv, see=see, deg=60)
    cover = [(-2, -3.6), (0.6, -4.0), (1.6, -6.2), (2.0, -10), (1.6, -14), (0.6, -16.2), (-2, -16.6)]
    v, f, uv = sheet(loft(0.693, 0.518, cover, 26))
    K.add(v, f, 'lens_clear', G, uv * [0.17, 0.02], see=see, deg=60)
    v, f, uv = sheet(loft(0.700, 0.510, [(-2, -17.4), (-0.2, -17.6), (-0.2, -18.6), (-2, -18.8)], 20))
    K.add(v, f, 'chrome', G, uv, see=see)
    m = loft(0.605, 0.605, [(12, -10)], 1)[0, 0]
    j = np.abs(p[:, 0] - 0.605).argmin()
    return m, n[j]


# ================================================================ rear lamps
class Tail:
    """cross-section frame that runs along the painted edge above the rear lamps: station s (arc length from the middle), a = outwards across that edge, y = height, both in mm"""

    def __init__(t, C):
        U = resample(C['lamp_up'], 900)
        t.U, t.s = U, np.r_[0, np.cumsum(np.linalg.norm(np.diff(U, axis=0), axis=1))]
        T = unit(np.gradient(U[:, [0, 2]], axis=0))
        t.T, t.N = T, np.stack([-T[:, 1], np.zeros(len(T)), T[:, 0]], 1)
        t.end = t.s[-1]
        g = np.arange(0, t.end, 0.004)
        t.g = g
        t.yu = np.interp(g, t.s, U[:, 1]) * 1000

        def line(name, hold):
            p = np.concatenate([mirror(C[name][5:0:-1]), C[name]]) if C.info[name]['side'] == 'C' else C[name]
            r = np.array([t.cut(p, x) for x in g])
            ok = np.isfinite(r[:, 0]) & (g < hold)
            return np.interp(g, g[ok], r[ok, 0]), np.interp(
                g, g[ok], (r[ok, 1] - t.yu[ok])
            ) + t.yu  # beyond its measured end a line keeps its distance to the paint edge

        t.up, t.low, t.edge = line('bar_red_up', 0.44), line('bar_red_low', 0.60), line('lamp_low', 9)

    def i(t, x):
        return np.clip(np.searchsorted(t.s, x), 0, len(t.s) - 1)

    def cut(t, p, x):
        o, T, N = (np.array([np.interp(x, t.s, q[:, k]) for k in range(q.shape[1])]) for q in (t.U, t.T, t.N))
        d = (p[:, [0, 2]] - o[[0, 2]]) @ T
        j = np.flatnonzero(d[:-1] * d[1:] <= 0)
        if not len(j):
            return np.nan, np.nan
        q = p[j] + (p[j + 1] - p[j]) * (d[j] / np.where(d[j] == d[j + 1], 1, d[j] - d[j + 1]))[:, None]
        a = (q - o) @ N * 1000
        k = np.abs(a).argmin()
        return a[k], q[k, 1] * 1000

    def __call__(t, s, a, y):
        """stations [m], a and y [..., m] in mm -> points [..., m, 3]"""
        s = np.asarray(s, float)
        g = np.abs(s)
        o, N = (np.stack([np.interp(g, t.s, q[:, k]) for k in range(3)], -1) for q in (t.U, t.N))
        a, y = np.broadcast_arrays(np.asarray(a, float), np.asarray(y, float))
        P = o + N * a[..., None] * 1e-3
        P[..., 1] = y * 1e-3
        P[..., 0] *= np.where(s < 0, -1, 1)
        return P

    def at(t, s, q):
        return np.interp(np.abs(s), t.g, q)


STEP, TIP = 0.4617, 0.800  # station where the outer lamp unit begins, station of the rounded end of the red bar


def tail(K, C, R):
    t = Tail(C)
    G = 'tail'
    s = np.r_[
        np.linspace(0, STEP, 24),
        np.linspace(STEP, TIP - 0.03, 18)[1:],
        TIP - 0.03 + 0.03 * np.sin(np.linspace(0, np.pi / 2, 7))[1:],
    ]
    yu, a1, y1, a2, y2 = t.at(s, t.yu), t.at(s, t.up[0]), t.at(s, t.up[1]), t.at(s, t.low[0]), t.at(s, t.low[1])
    see = lambda x: REAR
    # dark recess between the painted lid edge and the bar
    j = s <= TIP
    v, f, uv = sheet(
        t(
            s,
            np.stack([-18 + 0 * s, -2.2 + 0 * s, -1.4 + 0 * s, a1 - 0.5, a1 - 6]),
            np.stack([yu - 1.9, yu - 1.9, yu - 3, y1 + 0.4, y1 - 3]),
        )
    )
    K.add(v, f, 'paint_black', G, uv, see=REAR, deg=40)
    # red lens: a shelf that runs outwards, a round nose, a ribbed face below; the end is rounded off
    e = np.sqrt(np.clip(1 - np.clip((s - (TIP - 0.03)) / 0.03, 0, 1) ** 2, 0, 1))
    k = np.linspace(0, 1, 7)
    prof = [(a1 * (1 - q) + a2 * q, y1 * (1 - q) + y2 * q + 2.4 * np.sin(np.pi * q) * (1 - 0.3 * q)) for q in k] + [
        (a2 + 1.6, y2 - 1.4),
        (a2 + 2.2, y2 - 3.4),
        (a2 + 1.5, y2 - 5.8),
        (a2 - 1.2, y2 - 10),
        (a2 - 4.5, y2 - 15.6),
        (a2 - 6.5, y2 - 16.4),
        (a2 - 12, y2 - 16.4),
    ]
    ca, cy = (a1 + a2) / 2 + 1, (y1 + y2) / 2 - 5
    A, Y = np.stack([p[0] for p in prof]), np.stack([p[1] for p in prof])
    A, Y = ca + (A - ca) * e, cy + (Y - cy) * e
    S = np.sum(t(s, A, Y) * 0, 0) if False else t(s, A, Y)
    v, f, uv = sheet(S)
    L = t.s[-1]
    K.add(
        v,
        f,
        'lens_red',
        G,
        np.stack([np.tile(s, len(A)), np.repeat(np.linspace(0, 0.05, len(A)), len(s))], 1),
        see=REAR,
        deg=50,
    )
    # two light guides inside: a thick lower one, a thin upper one
    m = s <= TIP - 0.006
    q = s[m]
    a_, b_ = A[:, m], Y[:, m]
    for fa, dy, r in ((0.70, -5.5, 2.6), (0.22, -4.6, 1.3)):
        ph = np.linspace(0, 2 * np.pi, 9)
        ax = a_[0] + (a_[6] - a_[0]) * fa
        yx = b_[0] + (b_[6] - b_[0]) * fa + dy
        v, f, uv = sheet(t(q, ax + r * np.cos(ph)[:, None], yx + r * np.sin(ph)[:, None]))
        K.add(v, f, 'lamp_tail', G, uv, solid=True, deg=80)
    m = (s >= 0.165) & (s <= TIP - 0.02)
    q = s[m]
    v, f, uv = sheet(
        t(
            q,
            np.stack([A[1, m] + 1, A[5, m], A[8, m] - 2.6, A[10, m] - 2.4]),
            np.stack([Y[1, m] - 9.5, Y[5, m] - 9.2, Y[8, m] - 7, Y[10, m] - 0.5]),
        )
    )
    K.add(v, f, 'lamp_brake', G, uv, see=REAR)
    middle(K, t, G)
    unit_outer(K, C, t, G, R)
    return t


def middle(K, t, G):
    """gloss black strip under the bar between the two lamp units, with its bright lip line; it carries the lettering"""
    s = np.linspace(0, STEP + 0.004, 26)
    a2, y2, a3, y3 = (
        t.at(s, t.low[0]),
        t.at(s, t.low[1]),
        t.at(np.minimum(s, 0.445), t.edge[0]),
        t.at(np.minimum(s, 0.445), t.edge[1]),
    )
    v, f, uv = sheet(
        t(s, np.stack([a2 - 8, a2 - 4.6, a2 - 4.4, a2 - 7]), np.stack([y2 - 16.2, y2 - 16.6, y2 - 17.6, y2 - 18]))
    )
    K.add(v, f, 'chrome', G, uv, see=REAR)
    v, f, uv = sheet(
        t(
            s,
            np.stack([a2 - 12, a2 - 7, a2 - 6.8, a2 - 8.4, a3 - 1, a3 - 2.5, a3 - 14]),
            np.stack([y2 - 17.6, y2 - 18, y2 - 19.2, y2 - 28, y3 + 3.6, y3 - 3, y3 - 4]),
        )
    )
    K.add(v, f, 'paint_black', G, uv, see=REAR, deg=40)


def unit_outer(K, C, t, G, R):
    """lamp unit outside the step: window strip under the bar, ledge with the indicator guide, dark border, clear outer end"""
    low = C['lamp_low']
    P = Points()
    i0 = np.linalg.norm(low - P['lamp_step'], axis=1).argmin()
    i1 = i0 + np.linalg.norm(low[i0 : i0 + 60] - P['tl_in'], axis=1).argmin()
    L = low[i1:]
    n = 60
    u = np.r_[0, np.cumsum(np.linalg.norm(np.diff(L, axis=0), axis=1))]
    k = np.interp(np.linspace(0, 1, n) ** 1.0, u / u[-1], np.arange(len(L)))
    E = np.stack([np.interp(k, np.arange(len(L)), L[:, d]) for d in range(3)], 1)
    d = np.linalg.norm(E[:, None, [0, 2]] - t.U[None, :, [0, 2]], axis=2)
    st = np.maximum.accumulate(t.s[d.argmin(1)])
    st = np.maximum(st, STEP + np.arange(n) * 0.0012)
    st = np.minimum(st, t.end - 1e-4)
    N = np.stack([np.interp(st, t.s, t.N[:, j]) for j in range(3)], 1)
    T = np.stack([-N[:, 2] * -1, 0 * st, -N[:, 0]], 1)
    o = np.stack([np.interp(st, t.s, t.U[:, j]) for j in range(3)], 1)
    ea, ey, es = ((E - o) * N).sum(1) * 1e3, E[:, 1] * 1e3, (E - o)
    yu, a2, y2 = t.at(st, t.yu), t.at(st, t.low[0]), t.at(st, t.low[1])
    m = smooth(st, 0.775, 0.875)
    # section from top to bottom: behind the bar, strip, corner, ledge, dark border, edge; it turns into a plain convex
    # cover outside the bar
    ys = yu - 53.5
    lead = [
        (-1.4 + 0 * st, yu - 2.2),
        (-6 + 0 * st, yu - 14),
        (-2 + 0 * st, y2 - 15),
        (2.2 + 0 * st, y2 - 17.5),
        (2.2 + 0 * st, ys + 2),
        (3.4 + 0 * st, ys),
    ]
    led = [
        (3.4 + (ea - 3.4) * q, ys + (ey - ys) * q + 2.2 * np.sin(np.pi * q))
        for q in (0.14, 0.3, 0.46, 0.60, 0.72, 0.86, 0.985)
    ]
    rows = lead + led
    w = np.r_[np.linspace(0, 0.45, 6), 0.52, 0.60, 0.68, 0.76, 0.84, 0.92, 0.99]
    A, Y = [], []
    for (a, y), q in zip(rows, w):
        b = 5 * np.sin(np.pi * q) * smooth(t.end - st, 0, 0.10)
        A.append(a * (1 - m) + m * (-1.2 + (ea - 0.8 + 1.2) * q + b))
        Y.append(y * (1 - m) + m * (yu - 1.6 + (ey + 0.8 - yu + 1.6) * q))
    A, Y = np.stack(A), np.stack(Y)
    S = t(st, A, Y)
    corner = E - t(st, ea, ey)
    q = np.r_[np.zeros(6), 0.14, 0.3, 0.46, 0.60, 0.72, 0.86, 0.985]
    S = S + corner[None] * q[:, None, None]
    v, f, uv = sheet(S[2:11])
    K.add(v, f, 'lens_clear', G, uv * [0.6, 0.08], see=REAR, deg=50)
    v, f, uv = sheet(np.concatenate([S[10:], S[-1:] - N[None] * 0.012]))
    K.add(v, f, 'paint_black', G, uv, see=REAR, deg=50)
    H = S[1:11] - N[None] * 0.007 + np.array([0, 0.003, 0])
    v, f, uv = sheet(H)
    K.add(v, f, 'lamp_body', G, uv, see=REAR, deg=50)
    t.S, t.st, t.H = S, st, H


# ================================================================ reflectors, lamp in the engine lid, plate lamps,
# letters
def reflector(K, C):
    g, N = filled(C['reflector'], 34, 7, 0.002, (0.5, 0.1, 1), 0.0026)
    p = resample(C['reflector'], 72, closed=True)
    c = p.mean(0)
    e = unit(np.cross(np.roll(p, -1, 0) - np.roll(p, 1, 0), N))
    e *= np.sign((e * (p - c)).sum(1))[:, None]
    v, f, uv = sheet(
        np.stack(
            [
                p + e * 0.003 - N * 0.008,
                p - e * 0.0006 - N * 0.008,
                p - e * 0.0006 - N * 0.0006,
                p - e * 0.0014,
                p - e * 0.003 - N * 0.001,
            ]
        ),
        True,
    )
    K.add(v, f, 'plastic_black', 'reflector', uv, see=c + N * 2, deg=40)
    v, f, uv = sheet(g, size=(0.24, 0.03))
    K.add(v, f, 'lamp_reflector', 'reflector', uv, see=c + N * 2, deg=60)


LID = [(1.006, 1.6485), (0.967, 1.7715), (0.905, 1.9785)]  # height and z of the black louvred cover along the middle


def lid(K, C):
    """third brake lamp: two half-round red capsules lying in the louvred cover, clear black ends, dark strip between them"""
    G = 'lid'
    q = np.array(LID)
    y = lambda z: np.polyval(np.polyfit(q[:, 1], q[:, 0], 2), z)
    z0, z1 = 1.6855, 1.9615
    z = np.r_[
        z0 + (z1 - z0) * np.array([0, 0.012, 0.035, 0.07]), np.linspace(1.72, 1.95, 14), z1 - 0.006, z1 - 0.002, z1
    ]
    end = np.sqrt(np.clip(np.minimum((z - z0 + 1e-5) / 0.014, 1), 0, 1)) * np.sqrt(
        np.clip(np.minimum((z1 - z + 1e-5) / 0.010, 1), 0, 1)
    )
    ph = np.linspace(-0.25, np.pi + 0.25, 11)
    P = np.stack(
        [
            np.stack(
                [0.028 + 0.0145 * np.cos(a) * (0.35 + 0.65 * end), y(z) + 0.002 + (0.0145 * np.sin(a)) * end, z], 1
            )
            for a in ph
        ]
    )
    top = (0.028, 3, 2.4)
    for lo, hi, slot in ((0, 14, 'lens_red'), (13, 21, 'glass_dark')):
        v, f, uv = sheet(P[:, lo:hi])
        K.add(v, f, slot, G, uv, see=top, deg=60)
    m = slice(3, 14)
    core = np.stack(
        [
            np.stack([0.028 + 0.010 * np.cos(a) + 0 * z[m], y(z[m]) + 0.001 + 0.0095 * np.sin(a), z[m]], 1)
            for a in np.linspace(0.2, np.pi - 0.2, 6)
        ]
    )
    v, f, uv = sheet(core)
    K.add(v, f, 'lamp_brake', G, uv, see=top)
    zz = np.linspace(1.672, 1.975, 12)
    hw = np.interp(zz, [1.672, 1.975], [0.053, 0.062])
    rows = [
        (-1, -0.006),
        (-1, 0.004),
        (-0.95, 0.0055),
        (-0.86, 0.0055),
        (-0.82, 0.001),
        (0.82, 0.001),
        (0.86, 0.0055),
        (0.95, 0.0055),
        (1, 0.004),
        (1, -0.006),
    ]
    v, f, uv = sheet(np.stack([np.stack([hw * a, y(zz) + b, zz], 1) for a, b in rows]))
    K.add(v, f, 'paint_black', G, uv, see=(0, 3, 2.4), both=False, deg=30)
    v, f, uv = sheet(
        np.stack(
            [
                np.stack([0 * zz + a, y(zz) + b, zz], 1)
                for a, b in ((-0.012, 0.0015), (-0.0105, 0.006), (0.0105, 0.006), (0.012, 0.0015))
            ]
        )
    )
    K.add(v, f, 'plastic_black', G, uv, see=(0, 3, 2.4), both=False)
    return np.array([0.028, y(1.80) + 0.028, 1.80]), unit(np.array([0, 0.30, 1.0]))


def plate(K, C):
    """two small lamps in the lip above the number plate"""
    p = C['plate_side']
    top = p[p[:, 1].argmax()]
    c = np.array([0.092, top[1] - 0.008, top[2] + 0.004])
    F = Frame(c, [[1, 0, 0], [0, 0, -1], [0, -1, 0]])
    v, f = prism(F, round_poly([(-22, -7), (22, -7), (22, 7), (-22, 7)], 3, 3), -6, 1.2, 0.8)
    K.add(v, f, 'plastic_black', 'plate', solid=True)
    v, f = prism(F, round_poly([(-17, -4.5), (17, -4.5), (17, 4.5), (-17, 4.5)], 2, 3), 0, 2.4, 0.8)
    K.add(v, f, 'lamp_plate', 'plate', solid=True, uv=np.clip(F.back(v)[:, :2] / [34, 9] + 0.5, 0, 1))
    return c + [0, -0.012, 0]


def letters(K, t):
    """PORSCHE as deep dark blocks under the light bar"""
    w, h, step = 45.0, 25.0, (530.0 - 45) / 6
    for i, ch in enumerate('PORSCHE'):
        x = (-242.5 + i * step) * 1e-3
        j = np.interp(abs(x), t.U[:, 0], t.s)
        T = np.array([np.interp(j, t.s, t.T[:, k]) for k in (0, 1)])
        T = T * [1, np.sign(x) if x else 0]
        o = t(np.array([j * (1 if x >= 0 else -1)]), 33 - 26 * 0, 744)[0]
        u = unit(np.array([T[0], 0, T[1]]))
        F = Frame(o, [u, [0, 1, 0], np.cross(u, [0, 1, 0])])
        F0 = lambda p, F=F: F(np.asarray(p) - [w / 2, 0, 0])
        v, f = raise_shape(letter(ch, w, h, 6.4), F0, -26, 0, 0.7)
        K.add(v, f, 'paint_black', 'letters', solid=False, both=False, deg=30)


# ================================================================ assembly
def build(fresh=False):
    if fresh or not os.path.exists(os.path.join(DIR, 'cams.json')):
        lights_cams.main([])
    if fresh or not os.path.exists(os.path.join(DIR, 'read.json')):
        lights_read.main()
    R = json.load(open(os.path.join(DIR, 'read.json')))
    C = Curves()
    K = Kit()
    info = {}
    info['head'] = headlamp(K, R)
    info['marker'] = marker(K, C)
    info['slot'] = slot(K, C)
    info['tail'] = tail(K, C, R)
    reflector(K, C)
    info['lid'] = lid(K, C)
    info['plate'] = plate(K, C)
    letters(K, info['tail'])
    m, groups = K.mesh()
    return m, groups, info


def main():
    m, groups, info = build('--fresh' in sys.argv)
    os.makedirs(DIR, exist_ok=True)
    m.save(os.path.join(OUT, 'lights.npz'))
    print(len(m.f), 'triangles,', len(m.v), 'vertices')
    print({k: v[1] for k, v in groups.items()})
    print({n: int((m.mat == i).sum()) for i, n in enumerate(m.names)})


if __name__ == '__main__':
    main()
