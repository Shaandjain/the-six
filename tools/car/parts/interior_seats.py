"""Carbon bucket seats with their belts. One seat is made in its own frame: a = sideways from its middle, y = height above the ground, z = rearwards, at the place of the passenger's seat in photo 057.
The numbers are the landmarks triangulated from 055 and 057 (both seats, both sides), see `seat` in data/car/interior.json."""

from interior_kit import *

SEAT_X, SHIFT = (
    load('interior')['layout']['x'],
    -0.053,
    # half the distance between the seats; both are placed so that the headrest's face is at z = .41, behind the driver's
    # eye
)
# backrest from top to bottom: middle (y, z), border of the textile (a, y, z), seam on the edge of the bolster (a, y, z)
BACK = [
    ((0.7150, 0.4545), (0.085, 0.7120, 0.4530), (0.2280, 0.8240, 0.4010)),
    ((0.680, 0.4470), (0.106, 0.685, 0.4430), (0.2500, 0.7900, 0.3850)),
    ((0.640, 0.4390), (0.116, 0.650, 0.4330), (0.2655, 0.7400, 0.3620)),
    ((0.600, 0.4320), (0.119, 0.612, 0.4250), (0.2610, 0.6900, 0.3440)),
    ((0.5635, 0.4260), (0.120, 0.572, 0.4180), (0.2510, 0.6360, 0.3260)),
    ((0.520, 0.4030), (0.117, 0.527, 0.3950), (0.2460, 0.5800, 0.2990)),
    ((0.470, 0.3590), (0.109, 0.473, 0.3520), (0.2400, 0.5100, 0.2660)),
    ((0.420, 0.3080), (0.100, 0.420, 0.3030), (0.2325, 0.4370, 0.2320)),
    ((0.380, 0.2600), (0.094, 0.380, 0.2570), (0.2100, 0.3850, 0.2280)),
    ((0.357, 0.2200), (0.090, 0.357, 0.2190), (0.1880, 0.3520, 0.2100)),
]
RIM = [
    (0, 0.7500, 0.4860),
    (0.040, 0.7505, 0.4855),
    (0.085, 0.7540, 0.4830),
    (0.120, 0.7610, 0.4790),
    (0.145, 0.7720, 0.4730),
    (0.163, 0.7880, 0.4655),
    (0.174, 0.8070, 0.4590),
    (0.181, 0.8270, 0.4520),
    (0.187, 0.8370, 0.4380),
    (0.196, 0.8420, 0.4220),
]  # where the leather meets the carbon of the neck
# cushion from the front lip to the back: the same three points
PAN = [
    ((0.318, -0.222), (0.185, 0.322, -0.205), (0.205, 0.345, -0.190)),
    ((0.352, -0.221), (0.190, 0.352, -0.204), (0.212, 0.374, -0.192)),
    ((0.374, -0.212), (0.190, 0.372, -0.197), (0.212, 0.394, -0.187)),
    ((0.3840, -0.195), (0.187, 0.3825, -0.186), (0.208, 0.4050, -0.176)),
    ((0.3835, -0.160), (0.182, 0.3850, -0.155), (0.222, 0.4130, -0.146)),
    ((0.3760, -0.105), (0.171, 0.3800, -0.100), (0.236, 0.4200, -0.084)),
    ((0.3655, -0.040), (0.156, 0.3720, -0.040), (0.2465, 0.4240, -0.020)),
    ((0.3560, 0.030), (0.139, 0.3640, 0.030), (0.2470, 0.4245, 0.035)),
    ((0.3490, 0.095), (0.121, 0.3570, 0.090), (0.2390, 0.4215, 0.075)),
    ((0.3480, 0.150), (0.106, 0.354, 0.140), (0.2050, 0.3850, 0.105)),
    ((0.3520, 0.200), (0.095, 0.354, 0.190), (0.1900, 0.3550, 0.150)),
]
ZP = lambda a, y: (
    0.4985 - 1.10 * np.asarray(a, float) ** 2 + 0.02 * (np.asarray(y, float) - 0.83)
)  # front of the carbon neck


def build(K):
    for sd, name in ((1, 'seat_right'), (-1, 'seat_left')):
        with K.name(name), K.at((sd * SEAT_X, 0, SHIFT)):
            seat(K, sd)


def seat(K, sd):
    back, pan = net(K, BACK, 0), net(K, PAN, 1)
    upholstery(K, back, 0)
    upholstery(K, pan, 1)
    textile(K)
    shell(K, back)
    neck(K)
    headrest(K)
    base(K, sd)
    belts(K, sd, back, pan)


# ---------------------------------------------------------------- leather
def net(K, T, pan):
    """right half of a padded surface: rows from T, columns from the middle over the bolster to the seam (column 9) and around the edge"""
    R = []
    t = np.array([0.14, 0.28, 0.42, 0.56, 0.70, 0.84, 1.0])
    Ee = np.array([e for _, _, e in T])
    g = np.gradient(Ee if pan else np.r_[[RIM[-1]], Ee], axis=0)
    g = g if pan else g[1:]
    i, j = (0, 2) if pan else (0, 1)
    nx, ny = (-g[:, j], g[:, i])
    n2 = unit(np.stack([nx, ny], 1))
    n2 *= np.sign(n2[:, :1] + (0.0 if pan else 0.2) * n2[:, 1:])
    for r, (c, p, e) in enumerate(T):
        c, p, e = V(0, *c), V(*p), V(*e)
        d = e - p
        up = 1 if pan else 2
        b1 = p + d * 0.42
        b1[up] = p[up] + d[up] * 0.06
        b2 = e - d * 0.26
        b2[up] = e[up] - d[up] * 0.34
        f = t[:, None]
        bz = (1 - f) ** 3 * p + 3 * (1 - f) ** 2 * f * b1 + 3 * (1 - f) * f * f * b2 + f**3 * e
        o = np.zeros(3)
        o[i], o[j] = n2[r]
        dn = -Y if pan else Z
        roll = [e + o * a + dn * b for a, b in ((0.0062, 0.0036), (0.0112, 0.0125), (0.0128, 0.0260), (0.0120, 0.0420))]
        mid = lerp(c, p, 0.5)
        mid[up] = lerp(c[up], p[up], 0.25)
        R.append(np.r_[[c, mid, p], bz, roll])
    R = np.array(R)
    if not pan:  # thick upper edge that rolls down to the carbon
        rim = resample(np.array(RIM), 10)
        rim = np.r_[
            rim,
            [
                rim[-1] + V(0.001, 0.006, 0.008),
                rim[-1] + V(0.002, 0.008, 0.018),
                rim[-1] + V(0.002, 0.006, 0.030),
                rim[-1] + V(0.001, 0.002, 0.042),
            ],
        ]
        mid = lerp(rim, R[0], 0.24)
        mid[:10, 2] -= 0.0095 * (1 - np.arange(10) / 12)
        mid[:10, 1] += 0.0020
        R = np.r_[[rim, mid], R]
    v = np.arange(len(R), dtype=float)
    vv = (
        np.interp(np.linspace(0, 1, (30 if not pan else 26) if not K.level else 9), np.linspace(0, 1, len(R)), v)
        if K.level
        else np.unique(np.r_[v, np.arange(0, len(R) - 1, 0.5)])
    )
    G = through(vv, v, R)
    cols = slice(None) if not K.level else [0, 2, 5, 9, 11, 13]
    return Sheet(G[:, cols], vv, np.arange(14.0)[cols], face=Y if pan else -Z)


def upholstery(K, S, pan):
    P = S.P
    Q = np.concatenate([(P * [-1, 1, 1])[:, :0:-1], P], 1)
    K.grid(Q, 'interior_black', face=V(0, 1, -0.2) if pan else V(0, 0.2, -1), ang=62)
    if K.level:
        return
    n = 90
    v = np.linspace(1.2, 9.1, n) if not pan else np.linspace(2.4, 8.0, n)
    for sd in K.sides():
        for o in (-0.55, 0.55):
            K.stitch(
                S(v, np.full(n, 9.0 + o * (0.32 if o < 0 else 0.60)), 0.0002),
                S.n(v, np.full(n, 9.0)),
                pitch=0.0062,
                length=0.0046,
                w=0.0012,
                h=0.0006,
            )
        K.strip(S(v, np.full(n, 9.0), 0.0003), 0.0011, 'mesh_black', S.n(v, np.full(n, 9.0)), ao=0.25)
        if not pan:
            f = np.linspace(0, 1, 16)
            K.strip(
                S(lerp(6.0, 7.35, f), lerp(8.9, 2.5, f**0.9), 0.0003),
                0.0014,
                'mesh_black',
                S.n(lerp(6.0, 7.35, f), lerp(8.9, 2.5, f)),
                ao=0.25,
            )


def textile(K):
    """woven panel of the backrest with pleats, perforated suede on the cushion"""
    c = np.array([t[0] for t in BACK])
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))]
    y, z = (lambda s: through(s, L, c[:, 0])), (lambda s: through(s, L, c[:, 1]))
    W = np.array(
        [
            (0, 0.030),
            (0.004, 0.058),
            (0.016, 0.082),
            (0.034, 0.099),
            (0.065, 0.112),
            (0.110, 0.118),
            (0.155, 0.118),
            (0.200, 0.112),
            (0.270, 0.101),
            (0.340, 0.092),
            (0.395, 0.087),
        ]
    )
    s0 = -0.010
    w = lambda s: through(s, W[:, 0], W[:, 1])
    ss = np.r_[
        0,
        0.0015,
        0.004,
        0.009,
        0.016,
        0.025,
        0.034,
        0.050,
        0.065,
        0.088,
        0.110,
        0.155,
        0.200,
        0.235,
        0.270,
        0.305,
        0.340,
        0.392,
    ]
    ss = ss if not K.level else ss[[0, 4, 8, 11, 13, 17]]
    e = np.c_[w(ss), ss]
    out = np.r_[e, (e * [-1, 1])[::-1]]
    pe = np.array([t[1] for t in BACK])

    def on(q, h):
        a, s = q[:, 0], q[:, 1] + 0 * s0
        zz = z(s) - 0.0060 * np.minimum(np.abs(a) / 0.118, 1.05) ** 2
        yy = y(s) + 0.0085 * (a / 0.118) ** 2 * (s < 0.16)
        d = 1e-3
        t = np.stack([0 * s, y(s + d) - y(s - d), z(s + d) - z(s - d)], 1)
        n = unit(np.cross(t, np.broadcast_to(X, t.shape)))
        n *= np.sign(-n[:, 2:])
        return np.stack([a, yy, zz], 1) + n * (np.asarray(h, float) + 0.0012)[:, None]

    pl = [
        ([(-0.13, s + 0.003), (-0.05, s), (0.05, s), (0.13, s + 0.003)], 0.0048, 0.0052) for s in (0.162, 0.278, 0.372)
    ]
    K.panel(
        out,
        on,
        'interior_fabric',
        step=0.020,
        edge=0.014,
        roll=0.0045,
        seg=2,
        face=V(0, 0.2, -1),
        seams=pl,
        bulge=lambda q, d: 0.0035 * ease(d, 0.002, 0.04),
    )
    # cushion
    c = np.array([t[0] for t in PAN[1:]])
    p = np.array([t[1] for t in PAN[1:]])
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))]
    yc, zc, ap = (
        (lambda s: through(s, L, c[:, 0])),
        (lambda s: through(s, L, c[:, 1])),
        (lambda s: through(s, L, p[:, 0])),
    )
    ss = np.linspace(0.002, L[-1] - 0.004, 16 if not K.level else 6)
    e = np.c_[ap(ss) - 0.001, ss]
    out = fillet(np.r_[e, (e * [-1, 1])[::-1]], 0, 1, True)

    def on2(q, h):
        a, s = q[:, 0], q[:, 1]
        k = np.clip(np.abs(a) / ap(s), 0, 1.02)
        d = 1e-3
        t = np.stack([0 * s, yc(s + d) - yc(s - d), zc(s + d) - zc(s - d)], 1)
        n = unit(np.cross(t, np.broadcast_to(X, t.shape)))
        n *= np.sign((n @ V(0, 1, -0.35)))[:, None]
        dz = through(s, L, p[:, 2]) - zc(s)
        dy = through(s, L, p[:, 1]) - yc(s)
        return np.stack([a, yc(s) + dy * k**2.6, zc(s) + dz * k**3], 1) + n * (np.asarray(h, float) + 0.0010)[:, None]

    K.panel(
        out,
        on2,
        'interior_suede',
        step=0.026,
        edge=0.018,
        roll=0.0040,
        seg=2,
        face=V(0, 1, -0.35),
        bulge=lambda q, d: 0.0040 * ease(d, 0.002, 0.05),
    )
    if K.level:
        return
    i, j = np.meshgrid(np.arange(-11, 12), np.arange(0, 17))
    q = np.stack([(i + (j % 2) * 0.5).ravel() * 0.0135, 0.055 + j.ravel() * 0.0135], 1)
    q = q[np.abs(q[:, 0]) < ap(q[:, 1]) - 0.022]
    c0 = on2(q, np.full(len(q), 0.0042))
    u, w_ = on2(q + [0.0009, 0], np.full(len(q), 0.0042)) - c0, on2(q + [0, 0.0009], np.full(len(q), 0.0042)) - c0
    v = np.stack([c0 - u - w_, c0 + u - w_, c0 + u + w_, c0 - u + w_], 1)
    k = np.arange(len(q))[:, None, None] * 4
    K.put(
        v.reshape(-1, 3),
        (k + np.array([[0, 1, 2], [0, 2, 3]])).reshape(-1, 3),
        'metal_bright',
        face=V(0, 1, -0.35),
        ang=180,
    )


# ---------------------------------------------------------------- carbon
def shell(K, S):
    """outside of the bucket: sides and back; the lower tub with its upright walls beside the cushion"""
    v = S.a[S.a >= 1.0] if not K.level else S.a[1:]
    e = S(v, np.full(len(v), 9.0 if not K.level else S.b[3]))
    e0 = S(v, np.full(len(v), 12.4))
    c = S(v, np.zeros(len(v)))
    a = e[:, 0]
    k = np.linspace(0, 1, 7) if not K.level else np.linspace(0, 1, 4)
    R = []
    for i in range(len(v)):
        zc = c[i, 2] + 0.050
        zb = min(max(zc, e0[i, 2] + 0.030), 0.540)
        p = [e0[i] - V(0.0015, 0, 0)]
        q = [
            V(a[i] + 0.010, e[i, 1] + 0.002, lerp(e0[i, 2], zb, 0.45)),
            V(a[i] - 0.004, e[i, 1], lerp(e0[i, 2], zb, 0.82)),
            V(a[i] * 0.86, lerp(e[i, 1], c[i, 1], 0.10), lerp(e0[i, 2], zb, 0.97)),
            V(a[i] * 0.60, lerp(e[i, 1], c[i, 1], 0.35), zb + 0.002),
            V(a[i] * 0.30, lerp(e[i, 1], c[i, 1], 0.75), zb + 0.004),
            V(0, c[i, 1], zb + 0.004),
        ]
        R.append(np.array(p + q)[:, :] if not K.level else np.array(p + q)[[0, 1, 3, 6]])
    R = np.array(R)
    Q = np.concatenate([R, (R * [-1, 1, 1])[:, -2::-1]], 1)
    K.grid(
        Q,
        'interior_carbon',
        face=Z,
        ang=50,
        uv=np.stack([Q[..., 1], Q[..., 0] + 1.2 * np.sign(Q[..., 0]) * 0 + Q[..., 2]], -1).reshape(-1, 2),
    )
    zs = np.array([-0.206, -0.190, -0.140, -0.060, 0.030, 0.075, 0.110, 0.180, 0.240, 0.300, 0.340])
    top = np.interp(
        zs, [-0.206, -0.19, -0.14, 0.075, 0.11, 0.24, 0.34], [0.335, 0.372, 0.395, 0.402, 0.408, 0.418, 0.440]
    )
    wd = np.interp(zs, [-0.206, -0.14, -0.02, 0.08, 0.24, 0.34], [0.214, 0.232, 0.254, 0.252, 0.250, 0.254])
    by = np.interp(zs, [-0.206, -0.10, 0.2, 0.34], [0.300, 0.268, 0.262, 0.330])
    if K.level:
        zs, top, wd, by = zs[::2], top[::2], wd[::2], by[::2]
    prof = lambda w, t, b: [
        (w, t),
        (w + 0.002, lerp(t, b, 0.4)),
        (w - 0.002, lerp(t, b, 0.72)),
        (w * 0.93, lerp(t, b, 0.94)),
        (w * 0.78, b),
        (0, b - 0.004),
    ]
    T = np.array([[(x, y, z) for x, y in prof(w, t, b)] for z, w, t, b in zip(zs, wd, top, by)])
    Q = np.concatenate([T, (T * [-1, 1, 1])[:, -2::-1]], 1)
    K.grid(
        Q,
        'interior_carbon',
        away=(0, 0.45, 0.05),
        ang=50,
        uv=np.stack([Q[..., 2], Q[..., 0] + Q[..., 1]], -1).reshape(-1, 2),
    )
    I = T[:, :3] - [0.0035, 0, 0]
    [
        K.grid(I, 'interior_carbon', face=-X, uv=I.reshape(-1, 3)[:, [2, 1]])
        or K.grid(np.stack([T[:, 0], T[:, 0] - [0.0035, 0, 0]], 1), 'interior_carbon', face=Y)
        for _ in K.sides()
    ]
    f = T[0]
    Q = np.concatenate([f, (f * [-1, 1, 1])[-2::-1]])
    K.grid(np.stack([Q, Q * [0.97, 1, 1] + [0, 0.012, 0.010]], 1), 'interior_carbon', face=-Z)


SLOT = fillet(
    [(-0.0365, 0.8610), (-0.0175, 0.7740), (0.0175, 0.7740), (0.0365, 0.8610)], [0.005, 0.006, 0.006, 0.005], 3, True
)
WIN = fillet(
    [(0.0545, 0.8670), (0.0450, 0.7715), (0.1080, 0.7640), (0.1660, 0.8060), (0.1320, 0.8955)],
    [0.0130, 0.0110, 0.0600, 0.0260, 0.0110],
    5,
    True,
)


def neck(K):
    """carbon plate between headrest and shoulders with the slot in the middle and two divided windows for the belts"""
    e = [
        (0.150, 0.945),
        (0.1520, 0.9135),
        (0.1815, 0.8310),
        (0.1835, 0.8150),
        (0.1790, 0.7980),
        (0.1680, 0.7840),
        (0.150, 0.7710),
        (0.120, 0.7590),
        (0.080, 0.7520),
    ]
    out = np.r_[e, [(-a, y) for a, y in e[::-1]]]
    on = lambda q, h: np.c_[q, ZP(q[:, 0], q[:, 1]) - h]
    m = WIN * [-1, 1]
    if K.level:
        K.panel(out, on, 'interior_carbon', [SLOT[::3], WIN[::3], m[::3]], step=0.05, face=-Z)
        K.panel(out, lambda q, h: on(q, h - 0.012), 'interior_carbon', [SLOT[::3], WIN[::3], m[::3]], step=0.05, face=Z)
        return
    K.panel(
        out,
        on,
        'interior_carbon',
        [SLOT, WIN, m],
        step=0.026,
        edge=0.013,
        roll=0.0022,
        seg=2,
        thick=0.012,
        face=-Z,
        uv=lambda q: q,
    )
    K.panel(out, lambda q, h: on(q, h - 0.0142), 'interior_carbon', [SLOT, WIN, m], step=0.045, edge=0.026, face=Z)
    n = len(SLOT)
    s = ccw(SLOT)
    K.loops(
        [on(inset(s, d), np.full(n, h)) for d, h in ((0, -0.001), (0.0010, -0.012), (0.0030, -0.034))],
        'interior_carbon',
        solid=False,
        face=None,
        away=None,
    )
    K.loops(
        [on(inset(s, d), np.full(n, h)) for d, h in ((-0.0024, -0.034), (0.0010, -0.0360), (0.0030, -0.034))],
        'interior_carbon',
        solid=False,
    )
    for _ in K.sides():
        w = ccw(WIN)
        n = len(w)
        L = [
            (0.0004, -0.0030),
            (0.0004, 0.0022),
            (0.0014, 0.0032),
            (0.0068, 0.0026),
            (0.0080, 0.0008),
            (0.0100, -0.0140),
            (0.0130, -0.0330),
            (0.0100, -0.0350),
        ]
        K.loops([on(inset(w, d), np.full(n, h)) for d, h in L], 'plastic_black', solid=False, away=(0.105, 0.83, 0.52))
        a, b = V(0.052, 0.8140), V(0.1545, 0.8420)
        d = unit(b - a)
        q = V(-d[1], d[0])
        bar = np.array([a - q * 0.0045, b - q * 0.0055, b + q * 0.0055, a + q * 0.0045])
        K.panel(
            bar, lambda p, h: on(p, h - 0.0002), 'plastic_black', step=0.02, roll=0.002, seg=2, thick=0.022, face=-Z
        )


# ---------------------------------------------------------------- headrest
HEAD = np.array(
    [
        (0.8855, 0.4860, 0.1550, 0.4830, 0.1830, 0.5060, 0.5200, 0.0495),
        (0.8880, 0.4720, 0.1555, 0.4745, 0.1845, 0.5000, 0.5200, 0.0495),
        (0.8980, 0.4650, 0.1545, 0.4700, 0.1830, 0.4970, 0.5210, 0.0480),
        (0.9200, 0.4620, 0.1515, 0.4690, 0.1780, 0.4970, 0.5230, 0.0400),
        (0.9500, 0.4605, 0.1440, 0.4700, 0.1690, 0.4990, 0.5260, 0.0260),
        (0.9850, 0.4605, 0.1320, 0.4720, 0.1550, 0.5020, 0.5290, 0.0120),
        (1.0200, 0.4625, 0.1165, 0.4755, 0.1390, 0.5060, 0.5310, 0.0040),
        (1.0500, 0.4665, 0.1000, 0.4800, 0.1210, 0.5100, 0.5320, 0),
        (1.0760, 0.4730, 0.0830, 0.4870, 0.1020, 0.5140, 0.5320, -0.0010),
        (1.0950, 0.4820, 0.0670, 0.4950, 0.0830, 0.5170, 0.5310, -0.0020),
        (1.1045, 0.4930, 0.0520, 0.5040, 0.0640, 0.5200, 0.5300, -0.0030),
        (1.1070, 0.5080, 0.0400, 0.5130, 0.0480, 0.5220, 0.5280, -0.0030),
    ]
)  # y, z in the middle, seam (a, z), side (a, z), rear edge z, droop


def headrest(K):
    t = np.arange(len(HEAD), dtype=float)
    tt = np.unique(np.r_[t, t[2:-1] - 0.5]) if not K.level else t[[0, 2, 5, 8, 11]]
    H = through(tt, t, HEAD)
    k = np.array([0, 0.3, 0.6, 0.85, 1.0]) if not K.level else np.array([0, 0.6, 1.0])
    P = []
    for y, zc, ws, zs, wo, zo, zb, A in H:
        a = np.r_[ws * k, ws + (wo - ws) * 0.55, ws + (wo - ws) * 0.92, wo, wo - 0.003]
        z = np.r_[zc + (zs - zc) * k**2.4, zs + (zo - zs) * 0.24, zs + (zo - zs) * 0.62, zo, zb]
        P.append(np.stack([a, y + A * (np.minimum(a, 0.19) / 0.18) ** 2, z], 1))
    P = np.array(P)
    K.grid(np.concatenate([(P * [-1, 1, 1])[:, :0:-1], P], 1), 'interior_black', face=-Z, ang=62)
    b = P[:, -1]
    m = np.array([1, 0.75, 0.4, 0])
    B = np.stack([b * [f, 1, 1] + [0, 0, 0.016 * (1 - f * f)] for f in m], 1)
    B[..., 1] -= (b[:, 1:2] - H[:, :1]) * (1 - m[None]) ** 1
    K.grid(np.concatenate([B, (B * [-1, 1, 1])[:, -2::-1]], 1), 'interior_carbon', face=Z)
    lo, hi = P[0], P[-1]
    u = np.concatenate([(lo * [-1, 1, 1])[:0:-1], lo])
    K.grid(
        np.stack([u, np.c_[u[:, 0] * 0.92, u[:, 1] + 0.012, np.full(len(u), 0.515)]], 1),
        'interior_black',
        face=-Y,
        ao=0.5,
    )
    u = np.concatenate([(hi * [-1, 1, 1])[:0:-1], hi])
    K.grid(np.stack([u, np.c_[u[:, 0] * 0.9, u[:, 1] + 0.001, np.full(len(u), 0.538)]], 1), 'interior_carbon', face=Y)
    if K.level:
        return
    S = Sheet(P, tt, np.arange(9.0), face=-Z)
    v = np.linspace(1.6, 9.8, 60)
    for _ in K.sides():
        [
            K.stitch(
                S(v, np.full(60, c), 0.0002), S.n(v, np.full(60, 4.0)), pitch=0.0062, length=0.0046, w=0.0012, h=0.0006
            )
            for c in (3.87, 4.42)
        ]
        K.strip(S(v, np.full(60, 4.0), 0.0003), 0.0011, 'mesh_black', S.n(v, np.full(60, 4.0)), ao=0.25)
    f = lambda a, y: (
        np.interp(y, H[2:, 0], H[2:, 1])
        + (np.interp(y, H[2:, 0], H[2:, 3]) - np.interp(y, H[2:, 0], H[2:, 1]))
        * np.minimum(np.abs(a) / np.interp(y, H[2:, 0], H[2:, 2]), 1) ** 2.4
    )
    K.text(
        'GT3 RS',
        0.0205,
        'metal_bright',
        width=0.15,
        slant=0.32,
        gap=0.26,
        where=lambda q: np.stack(
            [-(q[..., 0] * 1.28), 0.9950 + q[..., 1], f(q[..., 0] * 1.28, 0.9950 + q[..., 1]) - 0.0007], -1
        ),
        face=-Z,
    )


# ---------------------------------------------------------------- base and belts
def base(K, sd):
    for s in (1, -1):
        K.rbox((0.022, 0.030, 0.50), 0.003, 'metal_dark', (s * 0.205, 0.222, 0.070), 1)
        K.rbox((0.010, 0.070, 0.38), 0.002, 'plastic_black', (s * 0.222, 0.255, 0.060), 1)
        K.rbox((0.030, 0.012, 0.040), 0.002, 'metal_dark', (s * 0.205, 0.206, -0.170), 1, fine=True)
    K.rbox((0.40, 0.040, 0.050), 0.008, 'plastic_black', (0, 0.232, -0.120), 1)
    K.tube(
        [(-0.16, 0.240, -0.215), (-0.12, 0.222, -0.262), (0.12, 0.222, -0.262), (0.16, 0.240, -0.215)],
        0.0065,
        'plastic_black',
        8,
        fine=True,
    )


def drape(points, S, axis, gap=0.004, n=40):
    """points (a, height) or (a, z) laid on a padded surface: curve in space a little in front of it"""
    from scipy.interpolate import LinearNDInterpolator, NearestNDInterpolator

    P = S.P[:, S.b <= 9]
    P = np.concatenate([P.reshape(-1, 3), (P * [-1, 1, 1]).reshape(-1, 3)])
    uv = P[:, [0, 1]] if axis == 2 else P[:, [0, 2]]
    f, g = LinearNDInterpolator(uv, P[:, axis]), NearestNDInterpolator(uv, P[:, axis])
    q = spline(points, n)
    d = f(q)
    d = np.where(np.isnan(d), g(q), d)
    return np.c_[q, d - gap] if axis == 2 else np.stack([q[:, 0], d + gap, q[:, 1]], 1)


def webbing(K, path, up, w=0.047, mat='interior_black', t=0.0014):
    K.sweep(path, [(-w / 2, 0), (-w / 2, t), (w / 2, t), (w / 2, 0)], mat, up=up, ang=40)


def buckle(K, c, n, r=0.034):
    """round rotary buckle of the harness"""
    with K.at(c, *_plane(n)):
        K.lathe(
            [
                (r, 0),
                (r, 0.012),
                (r - 0.002, 0.0145),
                (r - 0.005, 0.0150),
                (r - 0.006, 0.0135),
                (0.012, 0.0135),
                (0.010, 0.0145),
                (0, 0.0145),
            ],
            'paint_black',
            40,
            solid=False,
            away=(0, 0, -0.02),
        )
        [
            K.lathe(
                [(0.0022, 0.0137), (0, 0.0139)],
                'metal_dark',
                8,
                (0.021 * np.cos(a), 0.021 * np.sin(a), 0),
                solid=False,
                face=Z,
                fine=True,
            )
            for a in np.arange(6) * np.pi / 3 + 0.4
        ]
        K.rbox((0.016, 0.008, 0.0008), 0.0003, 'metal_bright', (0, 0.0165, 0.0138), 1, fine=True)
        K.lathe([(0.0026, 0.0140), (0, 0.0142)], 'reflector', 10, (-0.022, 0.004, 0), solid=False, face=Z, fine=True)


def _plane(n):
    n = unit(n)
    x = unit(X - n * n[0])
    return x, np.cross(n, x)


def belts(K, sd, back, pan):
    """sd: which side of the car. Three-point belt from the pillar; the harness hangs over the passenger's backrest, on the driver's side only its buckle lies on the cushion, as in the photos"""
    if K.level:
        return
    f = -Z
    o = sd  # o: direction to the door
    # three-point belt: guide in the pillar trim, over the shoulder, tongue, down to the gap beside the cushion
    G = V(sd * 0.600 - sd * SEAT_X, 0.950, 0.470 - SHIFT)
    low = drape([(o * 0.205, 0.600), (o * 0.190, 0.520), (o * 0.178, 0.455)], back, 2, 0.006, 14)
    a = low[0] + V(0, 0.012, -0.004)
    up = np.array(
        [lerp(G, a, t) + V(0, -0.018 * np.sin(np.pi * t), 0.010 * np.sin(np.pi * t)) for t in np.linspace(0, 1, 12)]
    )
    nr = np.linspace(0, 1, 12)[:, None] * V(-o * 0.15, 0.25, -1) + (1 - np.linspace(0, 1, 12)[:, None]) * V(
        -o * 0.9, 0.2, -0.75
    )
    webbing(K, up, nr)
    tail = np.r_[
        low,
        spline(
            [
                low[-1],
                (o * 0.186, 0.405, 0.240),
                (o * 0.215, 0.382, 0.170),
                (o * 0.262, 0.372, 0.165),
                (o * 0.275, 0.300, 0.190),
            ],
            14,
        )[1:],
    ]
    webbing(K, tail, np.array([V(-o * 0.15 * (1 - t), 0.30 + t, -1 + t * 0.8) for t in np.linspace(0, 1, len(tail))]))
    with K.at(low[0] + V(0, 0.004, -0.008), unit(V(1, -o * 0.18, 0)), unit(V(o * 0.18, 1, 0.25))):
        K.rbox((0.074, 0.016, 0.014), 0.006, 'plastic_black', (0, 0, 0), 2)
        q = fillet([(-0.016, -0.044), (0.016, -0.044), (0.020, -0.004), (-0.020, -0.004)], 0.004, 3, True)
        K.frame(q, inset(ccw(q), 0.0062), -0.0012, 0.0012, 'metal_bright', 0.0004)
    # its lock on the tunnel side
    c = V(-o * 0.226, 0.398, 0.135)
    with K.at(c, *_plane(V(-o * 0.25, 0.9, -0.42))):
        K.rbox((0.030, 0.054, 0.026), 0.004, 'plastic_black', (0, 0, -0.012), 2)
        K.rbox((0.024, 0.0165, 0.004), 0.0015, 'reflector', (0, 0.0165, 0.0016), 2)
    K.sweep(
        [c + V(0, -0.02, 0.004), c + V(o * 0.004, -0.09, 0.030)],
        [(-0.012, -0.004), (0.012, -0.004), (0.012, 0.004), (-0.012, 0.004)],
        'plastic_black',
        up=X,
    )
    if sd < 0:  # driver: buckle and two straps on the cushion
        b = V(0.027, 0.403, -0.140)
        buckle(K, b, V(0.05, 1, 0.30))
        [
            webbing(K, drape(p, pan, 1, 0.008, 16), Y, 0.046)
            for p in (
                [(0.020, -0.095), (0.004, -0.020), (0.030, 0.060), (0.060, 0.150)],
                [(0.055, -0.105), (0.110, -0.030), (0.170, 0.050), (0.205, 0.100)],
            )
        ]
        q = fillet([(-0.027, -0.014), (0.027, -0.014), (0.022, 0.010), (-0.022, 0.010)], 0.004, 3, True)
        with K.at(b + V(-0.002, -0.002, 0.046), X, V(0, 0.2, -1)):
            K.frame(q, inset(ccw(q), 0.005), -0.0015, 0.0015, 'metal_bright', 0.0005)
        return
    b = V(0.0, 0.372, 0.120)
    buckle(K, b, V(0, 1, -0.45))
    for s in (1, -1):
        p = drape(
            [(s * 0.092, 0.735), (s * 0.084, 0.640), (s * 0.073, 0.560), (s * 0.060, 0.480), (s * 0.046, 0.410)],
            back,
            2,
            0.010,
            34,
        )
        top = spline([(s * 0.100, 0.800, 0.520), (s * 0.098, 0.796, 0.485), (s * 0.095, 0.775, 0.458), p[0]], 9)[:-1]
        path = np.r_[top, p, spline([p[-1], (s * 0.030, 0.380, 0.205), (s * 0.018, 0.374, 0.150)], 7)[1:]]
        nr = unit(np.array([V(0, 0.35, -1)] * len(path)))
        nr[:6] = unit(np.array([V(0, 1, -0.35 * i) for i in range(6)]))
        webbing(K, path, nr, 0.049, t=0.0018)
        i = len(top)
        j = lambda y: i + int(np.abs(p[:, 1] - y).argmin())
        u = path[j(0.640) : j(0.535)]
        webbing(K, u + V(0, 0, -0.0022), nr[j(0.640) : j(0.535)], 0.046, 'plastic_black', 0.0008)
        t, sdv, nn = frames(u + V(0, 0, -0.0036), nr[j(0.640) : j(0.535)])
        K.strip(u + V(0, 0, -0.0036) + sdv * 0.0150, 0.0030, 'interior_belt', nn)
        m = np.linspace(0.08, 0.92, 9)
        for a_, w_ in zip(m, (0.007, 0.006, 0.008, 0.006, 0.007, 0.007, 0.005, 0.008, 0.006)):
            x = np.array([np.interp(a_, np.linspace(0, 1, len(u)), u[:, k]) for k in range(3)]) + V(0, 0, -0.0036)
            K.rbox((0.0120, w_, 0.0006), 0.0002, 'interior_belt', x + sdv[0] * 0.0040, 1)
        c = path[j(0.505)]  # adjuster
        with K.at(c + V(0, 0, -0.0060), X, unit(V(0, 1, 0.55))):
            K.rbox((0.058, 0.020, 0.010), 0.003, 'metal_dark', (0, 0, 0), 2)
            K.rbox((0.052, 0.0040, 0.013), 0.0015, 'metal_bright', (0, -0.0130, 0.001), 1)
            [K.rbox((0.0035, 0.034, 0.013), 0.001, 'metal_dark', (e * 0.0300, -0.004, 0), 1) for e in (1, -1)]
        lap = drape([(s * 0.030, 0.125), (s * 0.110, 0.100), (s * 0.180, 0.090), (s * 0.215, 0.092)], pan, 1, 0.010, 12)
        webbing(K, np.r_[lap, [(s * 0.245, 0.372, 0.120), (s * 0.262, 0.310, 0.165)]], Y, 0.046)
