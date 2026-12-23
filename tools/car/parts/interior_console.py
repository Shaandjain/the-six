"""Centre console and tunnel: satin frame, carbon insert, gloss panels, gaiter with the gear lever, tray, bin, parking brake, side cushions, armrest.
Most of it lives in a frame on the slope: x across, s forwards along the slope (0 at z = 0), h above the upper edge of the frame. Traced from 054 and 056, whose two views fix the heights."""

from interior_kit import *

O, F = V(0, 0.488, 0), unit(V(0, 0.275, -1))
N = np.cross(X, F)
W_IN = lambda s: through(
    s,
    [-0.004, 0.035, 0.08, 0.125, 0.195, 0.26, 0.32, 0.415],
    [0.0500, 0.0612, 0.0660, 0.0703, 0.0815, 0.0925, 0.1000, 0.1080],
)  # half width inside the frame
GLOSS = lambda s: through(
    s, [0.13, 0.137, 0.216, 0.30, 0.415], [-0.0125, -0.0125, -0.0050, -0.0035, -0.0025]
)  # height of the black panels
BOOT = V(0, 0.3164)  # where the lever comes out of the gaiter


def inner_edge(n=15):
    """upper inner edge of the frame from the front right around the rear end to the front left"""
    s = np.linspace(0.412, 0.024, n)
    R = [(W_IN(a), a) for a in s] + [(0.0556, -0.0065), (0.022, -0.0128)]
    P = np.array(R + [(-x, a) for x, a in R[::-1]])
    r = np.zeros(len(P))
    r[n], r[n + 1], r[n + 2], r[n + 3] = 0.020, 0.05, 0.05, 0.020
    return fillet(P, r, 6)


def build(K):
    with K.name('console'):
        with K.at(O, X, F):
            frame(K)
            insert(K)
            panels(K)
            gaiter(K)
            tray(K)
            bin_(K)
            brake(K)
            keys(K)
        lever(K)
        sides(K)
        armrest(K)


def frame(K):
    p = inner_edge(15 if not K.level else 6)
    t = unit(np.gradient(p, axis=0))
    out = np.stack([-t[:, 1], t[:, 0]], 1)
    out *= np.sign((out * (p - [0, 0.2])).sum(1))[:, None]
    s = p[:, 1]
    hb = through(s, [-0.02, 0.05, 0.20, 0.30], [0.0165, 0.0170, 0.0230, 0.0260])
    prof = [
        (0, -0.0130),
        (0, -0.0012),
        (0.0004, -0.0004),
        (0.0014, 0),
        (0.0060, -0.0008),
        (0.0098, -0.0026),
        (0.0118, -0.0048),
        (0.0128, -0.0080),
        (0.0136, -1),
        (0.0124, -1.12),
        (0.0060, -1.12),
    ]
    prof = prof if not K.level else [prof[i] for i in (0, 3, 5, 8, 10)]
    K.grid(
        np.stack([np.c_[p + out * o, h if h > -0.5 else -hb * -h] for o, h in prof], 1)
        if False
        else np.stack([np.c_[p + out * o, np.full(len(p), h) if h > -0.5 else hb * h] for o, h in prof], 1),
        'plastic_black',
        away=(0, 0.2, -0.03),
        ang=38,
    )


def insert(K):
    """carbon that leans from the frame down to the bin and runs around behind the parking brake"""
    a = [
        (0.1945, 0.0800, 0.1945, -0.0012),
        (0.170, 0.0695, 0.1720, -0.0060),
        (0.145, 0.0600, 0.1460, -0.0098),
        (0.125, 0.0530, 0.1300, -0.0108),
        (0.100, 0.0462, 0.1060, -0.0108),
        (0.075, 0.0402, 0.0820, -0.0108),
        (0.050, 0.0350, 0.0590, -0.0100),
        (0.024, 0.0300, 0.0380, -0.0075),
    ]
    n = len(a)
    ie = inner_edge(15)
    w = lambda s: float(W_IN(s))
    out = [(w(s), s) for s, *_ in a]
    inn = [(x, y, h) for _, x, y, h in a]
    c = fillet([out[-1], (0.0556, -0.0065), (0.022, -0.0128), (0, -0.0128)], [0, 0.020, 0.05, 0], 6)[1:]
    out = out + [tuple(q) for q in c]
    m = len(c)
    k = np.linspace(0, 1, m + 1)[1:]
    tgt = (
        resample(np.array([(0.0300, 0.0380, -0.0075), (0.0296, 0.0088, -0.0048), (0, 0.0084, -0.0048)]), m + 1)[1:]
        if m > 1
        else []
    )
    inn = inn + [tuple(q) for q in tgt]
    o3, i3 = np.array([(x, y, -0.0012) for x, y in out]), np.array(inn)
    u = np.array([0, 0.08, 0.35, 0.7, 1.0])
    G = o3[:, None] + (i3 - o3)[:, None] * u[None, :, None]
    G[..., 2] += 0.0016 * np.sin(np.pi * u) * np.minimum(1, np.linalg.norm(i3 - o3, axis=1) / 0.02)[:, None]
    for sd in K.sides():
        K.grid(G, 'interior_carbon', face=Z, uv=G.reshape(-1, 3)[:, [1, 0]])


def panels(K):
    s = np.linspace(0.1372, 0.405, 12)
    q = np.array([(W_IN(a) + 0.0008, a) for a in s])
    out = np.concatenate([q, (q * [-1, 1])[::-1]])
    K.panel(
        out,
        lambda p, h: np.c_[p, GLOSS(p[:, 1]) + h],
        'paint_black',
        [inset(TRAY, 0.0020)],
        step=0.035,
        edge=0.03,
        face=Z,
        seams=[
            ([(-0.090, 0.2160), (-0.045, 0.2160)], 0.0012, 0.0007),
            ([(0.045, 0.2160), (0.090, 0.2160)], 0.0012, 0.0007),
        ],
    )
    K.put(
        [(-0.0535, 0.1370, -0.0125), (0.0535, 0.1370, -0.0125), (0.0535, 0.1364, -0.0170), (-0.0535, 0.1364, -0.0170)],
        [[0, 2, 1], [0, 3, 2]],
        'mesh_black',
        face=(0, -1, 0),
        ao=0.2,
    )
    # the panel climbs to the vents in front of the switches; satin strip with their symbols
    K.grid(
        [
            [(x * a, 0.4040, -0.0030), (x * a * 1.05, 0.4150, 0.0040), (x * a * 1.08, 0.4180, 0.0100)]
            for a, x in zip([-1, -0.5, 0, 0.5, 1], [0.1075] * 5)
        ],
        'paint_black',
        face=(0, -1, 1),
    )
    K.rbox((0.108, 0.0150, 0.0020), 0.0008, 'plastic_black', (0, 0.3600, float(GLOSS(0.36)) + 0.0008), 1)
    if not K.level:
        [
            K.text(c, 0.0042, 'metal_bright', (x, 0.3610, float(GLOSS(0.36)) + 0.0019), lift=0)
            for x, c in ((-0.0335, 'PASM'), (0, 'II'), (0.0335, 'ESC'))
        ]


def keys(K):
    p = fillet(
        [
            (0.3705, -0.0060),
            (0.3725, -0.0022),
            (0.3880, 0.0004),
            (0.3965, 0.0006),
            (0.4010, -0.0020),
            (0.4010, -0.0100),
            (0.3705, -0.0100),
        ],
        [0.0005, 0.003, 0.01, 0.003, 0.002, 0, 0],
        3,
        True,
    )
    for x in (-0.0335, 0, 0.0335):
        with K.at((x - 0.0151, 0, 0), Y, Z):
            K.slab(p, 0, 0.0302, 'paint_black', 0.0010, 2)
    for sd in (1, -1):  # round push buttons with a bright ring
        c = (sd * 0.0785, 0.3749, float(GLOSS(0.375)))
        K.lathe(
            [(0.0112, 0), (0.0112, 0.0040), (0.0104, 0.0052), (0.0092, 0.0056), (0.0086, 0.0048)],
            'metal_bright',
            28,
            c,
            solid=False,
            face=Z,
        )
        K.lathe([(0.0086, 0.0046), (0.0060, 0.0052), (0, 0.0054)], 'paint_black', 24, c, solid=False, face=Z, fine=True)


# ---------------------------------------------------------------- gaiter and lever
PLATE = fillet(
    [(-0.0620, 0.2195), (0.0620, 0.2195), (0.0680, 0.3490), (-0.0680, 0.3490)],
    [0.0120, 0.0120, 0.0100, 0.0100],
    5,
    True,
)


def gaiter(K):
    n = len(PLATE)
    L = [
        np.c_[inset(PLATE, d), np.full(n, h)]
        for d, h in ((0, -0.0060), (0, 0.0004), (0.0008, 0.0016), (0.0022, 0.0020), (0.0034, 0.0014), (0.0036, 0.0002))
    ]
    K.loops(L, 'plastic_black', solid=False, away=(0, 0.28, -0.02))
    inn = inset(PLATE, 0.0033)
    r0 = 0.0150
    line = lambda sd, d=0.0: np.array(
        [(sd * (np.interp(s, [0.225, 0.345], [0.0445, 0.0500]) + d), s) for s in np.linspace(0.2235, 0.3450, 15)]
    )

    def lift(q, d):
        e = poly_dist(q, inn)
        r = np.linalg.norm((q - BOOT) * [1, 0.92], axis=1)
        w = np.minimum(np.interp(q[:, 1], [0.225, 0.345], [0.0445, 0.0500]) - np.abs(q[:, 0]), q[:, 1] - 0.231)
        w = np.maximum(w, 0)
        t = w / (w + np.maximum(r - r0, 0) + 1e-6)
        fold = (
            0.0016
            * np.exp(-(((np.abs(q[:, 0]) - 0.011) / 0.006) ** 2))
            * ease(q[:, 1], 0.25, 0.29)
            * (q[:, 1] < BOOT[1])
        )
        return 0.0004 + 0.0034 * ease(e, 0, 0.016) + 0.0265 * t**1.45 + fold

    K.panel(
        inn,
        lambda q, h: np.c_[q, h],
        'interior_suede',
        [BOOT + circle(r0, K.n(20, 8))],
        step=0.010 if not K.level else 0.022,
        edge=0.008,
        seams=[(line(1), 0.0009, 0.0012), (line(-1), 0.0009, 0.0012)],
        bulge=lift,
        face=Z,
    )
    if K.level:
        return
    for sd in (1, -1):
        l = line(sd)
        p = np.c_[l, lift(l, None)]
        K.stitch(p, Z, off=(-0.0024, 0.0024), pitch=0.0050, length=0.0036, w=0.0009, h=0.0007)


def lever(K):
    """satin sleeve with black inlays, suede ball, ring and cap with the shift pattern; leans forward"""
    a = unit(V(0, 0.94, -0.33))
    with K.at((0, 0.6490, -0.3178), X, np.cross(a, X)):
        K.lathe(
            [
                (0.0150, -0.0600),
                (0.0139, -0.0560),
                (0.0146, -0.0480),
                (0.0157, -0.0360),
                (0.0170, -0.0250),
                (0.0172, -0.0200),
            ],
            'interior_metal',
            32,
            solid=False,
            away=(0, 0, -0.04),
        )
        K.lathe(
            [
                (0.0160, -0.0262),
                (0.0182, -0.0238),
                (0.0212, -0.0170),
                (0.0238, -0.0090),
                (0.0250, 0),
                (0.0246, 0.0060),
                (0.0232, 0.0106),
            ],
            'interior_suede',
            32,
            solid=False,
            away=(0, 0, 0),
        )
        K.lathe(
            [(0.0226, 0.0100), (0.0236, 0.0112), (0.0234, 0.0126), (0.0222, 0.0138), (0.0208, 0.0142)],
            'interior_metal',
            32,
            solid=False,
            away=(0, 0, 0),
        )
        K.lathe(
            [(0.0210, 0.0140), (0.0196, 0.0164), (0.0150, 0.0188), (0.0080, 0.0202), (0, 0.0206)],
            'paint_black',
            28,
            solid=False,
            away=(0, 0, 0),
        )
        if K.level:
            return
        for sd in (1, -1):  # inlays left and right in the sleeve
            t = np.linspace(-0.42, 0.42, 5)
            z = np.array([-0.0500, -0.0480, -0.0380, -0.0290, -0.0270])
            r = np.interp(z, [-0.056, -0.048, -0.036, -0.025], [0.0139, 0.0146, 0.0157, 0.0170])
            w = np.array([0.45, 0.85, 1, 0.85, 0.45])
            G = np.stack(
                [
                    np.stack([sd * (r + 0.0005) * np.cos(a * w - 0.35), (r + 0.0005) * np.sin(a * w - 0.35), z], 1)
                    for a in t
                ]
            )
            K.grid(G, 'paint_black', face=(sd, -0.35, 0))
            K.tube(
                np.concatenate([G[0], G[1:-1, -1], G[-1, ::-1], G[1:-1, 0][::-1]]),
                0.0005,
                'metal_bright',
                5,
                closed=True,
            )
        z = 0.0212
        for l in (
            [(-0.0060, 0.0050), (-0.0060, -0.0050)],
            [(0, 0.0050), (0, -0.0050)],
            [(0.0060, 0.0050), (0.0060, -0.0050)],
            [(-0.0060, 0), (0.0060, 0)],
        ):
            l = np.array(l)
            K.strip(np.c_[l, np.full(2, 0.0204)], 0.0007, 'interior_belt', Z, 0.0002)
        for c, x, y in (
            ('1', -0.0060, 0.0074),
            ('3', 0, 0.0074),
            ('5', 0.0060, 0.0074),
            ('2', -0.0060, -0.0074),
            ('4', 0, -0.0074),
            ('6', 0.0060, -0.0074),
            ('R', -0.0110, 0.0062),
        ):
            K.text(c, 0.0028, 'interior_belt', (x, y, 0.0200), lift=0.0004, width=0.2)


# ---------------------------------------------------------------- tray, bin, parking brake
TRAY = fillet(
    [(-0.0288, 0.1520), (0.0288, 0.1520), (0.0390, 0.2210), (-0.0390, 0.2210)], [0.0110, 0.0110, 0.001, 0.001], 5, True
)


def tray(K):
    o = TRAY
    n = len(o)
    g = lambda p: GLOSS(p[:, 1])
    L = []
    [
        L.append(np.c_[q, z(q)])
        for q, z in (
            (o, lambda q: g(q) - 0.002),
            (o, lambda q: g(q) + 0.0018),
            (inset(o, 0.0009), lambda q: g(q) + 0.0028),
            (inset(o, 0.0042), lambda q: g(q) + 0.0028),
            (inset(o, 0.0052), lambda q: g(q) + 0.0014),
            (inset(o, 0.0066), lambda q: np.full(n, -0.0250)),
            (inset(o, 0.0085), lambda q: np.full(n, -0.0290)),
            (inset(o, 0.0110), lambda q: np.full(n, -0.0305)),
        )
    ]
    K.loops(L, 'plastic_black', cap1=True, solid=False, face=None, away=(0, 0.19, -0.09))
    K.text('GT3 RS', 0.0068, 'interior_belt', (0, 0.2140, -0.0112), X, Z, slant=0.30, width=0.17, lift=0.0008)


BIN = fillet(
    [
        (-0.0420, 0.1265),
        (0.0420, 0.1265),
        (0.0355, 0.0920),
        (0.0310, 0.0640),
        (0.0265, 0.0500),
        (-0.0265, 0.0500),
        (-0.0310, 0.0640),
        (-0.0355, 0.0920),
    ],
    [0.008, 0.008, 0.08, 0.06, 0.012, 0.012, 0.06, 0.08],
    5,
    True,
)


def bin_(K):
    b = [(0.0535, 0.1370), (0.0530, 0.1300), (0.0462, 0.1060), (0.0402, 0.0820), (0.0350, 0.0590), (0.0300, 0.0380)]
    hb = lambda s: np.interp(s, [0.030, 0.038, 0.059, 0.082], [-0.0066, -0.0078, -0.0104, -0.0110])
    out = np.array(b + [(-x, s) for x, s in b[::-1]])
    K.panel(out, lambda q, h: np.c_[q, hb(q[:, 1]) + h], 'plastic_black', [BIN], step=0.012, edge=0.010, face=Z)
    n = len(BIN)
    L = [
        np.c_[inset(ccw(BIN), d), (hb(inset(ccw(BIN), d)[:, 1]) if z is None else np.full(n, z))]
        for d, z in ((0, None), (0.0008, -0.0135), (0.0020, -0.0380), (0.0040, -0.0560), (0.0080, -0.0610))
    ]
    K.loops(L, 'plastic_black', cap1=True, solid=False, away=(0, 0.09, -0.12))
    if not K.level:
        [K.rbox((0.0024, 0.0030, 0.036), 0.0008, 'plastic_black', (x, 0.1238, -0.036), 1) for x in (-0.016, 0.016)]


def brake(K):
    p = fillet([(-0.0280, 0.0290), (-0.0265, 0.0100), (0.0265, 0.0100), (0.0280, 0.0290)], 0.0030, 3, True)
    K.slab(p, -0.0100, -0.0034, 'plastic_black', 0.0008, 2)
    K.panel(
        np.array([(-0.0300, 0.0380), (-0.0296, 0.0088), (0.0296, 0.0088), (0.0300, 0.0380)]),
        lambda q, h: np.c_[q, np.interp(q[:, 1], [0.0088, 0.038], [-0.0060, -0.0080]) + h],
        'mesh_black',
        step=0.03,
        face=Z,
        ao=0.3,
    )
    if not K.level:
        K.lathe([(0.0026, 0.0002), (0.0031, 0.0002)], 'metal_bright', 18, (0, 0.0190, -0.0034), solid=False, face=Z)
        K.text('P', 0.0032, 'metal_bright', (0, 0.0190, -0.0034))


# ---------------------------------------------------------------- flanks
ZS = np.array([0.060, -0.020, -0.100, -0.180, -0.260, -0.340, -0.420, -0.520, -0.640])
ROWS = [
    (
        [0.0690, 0.0765, 0.0860, 0.0945, 0.1020, 0.1090, 0.1180, 0.1330, 0.1500],
        [0.4770, 0.4850, 0.5010, 0.5160, 0.5330, 0.5500, 0.5620, 0.5600, 0.5600],
    ),
    ([0.0720, 0.0790, 0.0900, 0.1010, 0.1130, 0.1250, 0.1370, 0.1520, 0.1700], [0.4760] * 9),
    ([0.0750, 0.0815, 0.0925, 0.1050, 0.1180, 0.1310, 0.1430, 0.1570, 0.1750], [0.4470] * 9),
    ([0.0760, 0.0830, 0.0940, 0.1070, 0.1210, 0.1370, 0.1490, 0.1620, 0.1800], [0.4150] * 9),
    ([0.0800, 0.0850, 0.0950, 0.1080, 0.1300, 0.1500, 0.1620, 0.1760, 0.1950], [0.2000] * 9),
]


def flank(z, r):
    """point of the side of the tunnel: z along the car, r row number (0 frame, 1 lower end of the cloth, 2 of the bright band, 3 carpet edge, 4 floor)"""
    z, r = np.broadcast_arrays(np.asarray(z, float), np.asarray(r, float))
    x = np.array([through(-z, -ZS, a) for a, _ in ROWS])
    y = np.array([through(-z, -ZS, b) for _, b in ROWS])
    i = np.clip(np.floor(r).astype(int), 0, 3)
    f = r - i
    t = lambda A: np.take_along_axis(A, i[None], 0)[0] * (1 - f) + np.take_along_axis(A, i[None] + 1, 0)[0] * f
    return np.stack([t(x), t(y), z], -1)


def on_flank(q, h):
    """q = (forwards from z = 0, height of the flat pattern above the cloth's lower edge at y = .476)"""
    z, y = -q[:, 0], q[:, 1]
    top = through(-z, -ZS, ROWS[0][1])
    r = np.where(y > 0.476, 1 - (y - 0.476) / np.maximum(top - 0.476, 0.004), 1 + (0.476 - y) / 0.029)
    p = flank(z, r)
    e = 1e-3
    d1 = flank(z - e, r) - flank(z + e, r)
    d2 = flank(z, r - 0.02) - flank(z, r + 0.02)
    n = unit(np.cross(d2, d1))
    n *= np.sign(n[:, :1])
    return p + n * np.asarray(h, float)[:, None]


PAD = [
    (0.2590, 0.5270),
    (0.2750, 0.5330),
    (0.4000, 0.5600),
    (0.4250, 0.5590),
    (0.5300, 0.5080),
    (0.5400, 0.4980),
    (0.5380, 0.4900),
    (0.5150, 0.4760),
    (0.4880, 0.4690),
    (0.3050, 0.4730),
    (0.2880, 0.4790),
    (0.2720, 0.4960),
]


def sides(K):
    z = np.linspace(0.60, -0.64, 28 if not K.level else 9)
    zc = np.clip(z, -0.64, 0.06)
    for sd in K.sides():
        for a, b, n, mat in (
            (0, 1, 3, 'interior_fabric'),
            (1, 2, 3, 'interior_black'),
            (2, 3, 3, 'interior_black'),
            (3, 4, 4, 'interior_suede'),
        ):
            r = np.linspace(a, b, n if not K.level else 2)
            G = flank(zc[:, None], r[None])
            G[..., 2] = z[:, None]
            bow = 0.003 * np.sin(np.pi * (r - a) / (b - a)) * (a == 1)
            G[..., 0] += bow
            K.grid(G if a else G[z <= 0.035], mat, face=X)
        K.panel(
            fillet(PAD, [0.006, 0.008, 0.040, 0.030, 0.010, 0.006, 0.006, 0.02, 0.02, 0.010, 0.010, 0.010], 4, True),
            lambda q, h: on_flank(q, h + 0.0075),
            'interior_suede',
            step=0.022,
            edge=0.016,
            roll=0.006,
            seg=3,
            thick=0.004,
            face=X,
            bulge=lambda q, d: 0.002 * ease(d, 0.004, 0.03),
            seams=[(SEAM, 0.0010, 0.0014)],
        )
        if not K.level:
            s = resample(SEAM, step=0.006)
            q = lambda h: on_flank(s, np.full(len(s), h))
            K.stitch(q(0.0090), q(0.02) - q(0.01), off=(-0.0028, 0.0028), pitch=0.0058, length=0.0042)


SEAM = fillet([(0.2610, 0.5130), (0.4050, 0.5380), (0.4260, 0.5350), (0.5330, 0.4870)], [0, 0.03, 0.03, 0], 5)


# ---------------------------------------------------------------- armrest and the tunnel behind it
def armrest(K):
    top = lambda z: 0.4930 + 0.185 * (np.asarray(z, float) - 0.045)
    zs = np.r_[0.0020, 0.0040, 0.0090, 0.0170, 0.0280, 0.0420, 0.0600, 0.0900, 0.1400, 0.2000, 0.2700, 0.3400, 0.3480]
    zs = zs if not K.level else zs[[0, 3, 5, 8, 11]]
    w = through(
        zs,
        [0.0020, 0.0040, 0.0090, 0.0170, 0.0280, 0.0420, 0.06, 0.10, 0.34, 0.348],
        [0.0200, 0.0330, 0.0440, 0.0510, 0.0555, 0.0575, 0.0585, 0.0590, 0.0590, 0.0540],
    )
    y1 = top(zs) - through(
        zs, [0.002, 0.004, 0.009, 0.017, 0.028, 0.042, 0.06], [0.0460, 0.0380, 0.0275, 0.0160, 0.0075, 0.0025, 0]
    )
    y0 = np.interp(zs, [0.002, 0.02, 0.35], [0.4370, 0.4400, 0.4900])
    m = 9 if not K.level else 4
    R = []
    for z, a, t, b in zip(zs, w, y1, y0):
        q = [(0, t + 0.0022)]
        q += [(a * (k / m), t + 0.0022 * (1 - (k / m) ** 2)) for k in range(1, m - 1)]
        r = min(0.012, (t - b) * 0.45)
        q += [(a - r + r * np.sin(c), t - r + r * np.cos(c)) for c in np.radians([15, 45, 75, 95])] + [
            (a * 1.03, lerp(t, b, 0.6)),
            (a * 1.0, b),
        ]
        q = np.array(q)
        q = np.r_[q, (q * [-1, 1])[:0:-1]]
        R.append(np.c_[q, np.full(len(q), z)])
    K.loops(np.array(R), 'interior_suede', cap0=True, cap1=True, ang=60)
    K.grid(
        [
            [
                (sd * x, y, z)
                for x, y in ((0.052, y_ + 0.003), (0.0600, y_ - 0.0010), (0.0640, y_ - 0.0100), (0.074, y_ - 0.0220))
            ]
            for sd in (1,)
            for z, y_ in zip((0.34, 0.20, 0.08, 0.01, -0.02), (0.489, 0.466, 0.449, 0.440, 0.437))
        ],
        'interior_black',
        face=Y,
    )
    K.grid(
        [
            [
                (-x, y, z)
                for x, y in ((0.052, y_ + 0.003), (0.0600, y_ - 0.0010), (0.0640, y_ - 0.0100), (0.074, y_ - 0.0220))
            ]
            for z, y_ in zip((0.34, 0.20, 0.08, 0.01, -0.02), (0.489, 0.466, 0.449, 0.440, 0.437))
        ],
        'interior_black',
        face=Y,
    )
    K.grid(
        [[(x, y, z) for x in (-0.076, 0, 0.076)] for y, z in ((0.415, 0.345), (0.470, 0.352), (0.470, 0.60))],
        'interior_suede',
        face=(0, 0.4, 0.6),
    )
    if K.level:
        return
    zz = np.linspace(0.010, 0.335, 40)
    ww = through(zz, zs, w) - 0.0125
    yy = through(zz, zs, y1) + 0.0022 * (1 - (ww / (ww + 0.0125)) ** 2)
    for sd in (1, -1):
        p = np.c_[sd * ww, yy, zz]
        K.stitch(p, V(sd * 0.12, 1, -0.15), off=(-0.0034, 0.0034), pitch=0.0062, length=0.0046, h=0.0009)
    # recess for the thumb that lifts the lid
    a = fillet([(0.030, 0.4405), (0.040, 0.4600), (0.075, 0.4630), (0.110, 0.4530)], [0, 0.010, 0.012, 0], 5)
    K.panel(
        np.r_[a, [(0.110, 0.4500), (0.030, 0.4380)]],
        lambda q, h: np.c_[np.full(len(q), 0.0612) + h, q[:, 1], q[:, 0]],
        'plastic_black',
        step=0.02,
        face=X,
        ao=0.4,
    )
