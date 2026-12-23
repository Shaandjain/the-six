"""Dashboard of the cabin: leather top with the binnacle hood, cluster and centre screen, stopwatch, vents, carbon strip, suede lower dash with switches and glovebox, steering column.
Numbers are traced from photos 054, 056 (inside) and 070, 168 (through the windscreen); x = across, y = up, z = rearwards."""

from interior_kit import *

XC = -0.3425  # middle of the instrument cluster
FRONT = np.array(
    [
        (0, -0.838),
        (0.15, -0.830),
        (0.255, -0.812),
        (0.40, -0.770),
        (0.508, -0.717),
        (0.59, -0.650),
        (0.64, -0.585),
        (0.685, -0.47),
    ]
)  # front edge of the dash top at the windscreen
HUMP = np.array(
    [
        (-0.685, 0),
        (-0.63, 0.002),
        (-0.58, 0.014),
        (-0.527, 0.033),
        (-0.46, 0.0495),
        (-0.40, 0.0560),
        (-0.339, 0.0575),
        (-0.28, 0.0545),
        (-0.22, 0.0440),
        (-0.17, 0.0290),
        (-0.12, 0.0125),
        (-0.073, 0.0025),
        (-0.03, 0),
        (0.685, 0),
    ]
)  # binnacle over the dash
RIDGE = lambda x: 0.8717 - 0.0536 * np.asarray(x, float) ** 2  # height of the rear edge
R = 0.021  # rounding of the rear edge
DISPLAYS = {}


def hump(x):
    return through(x, *HUMP.T)


def zr(x):
    return -0.404 - 0.034 * np.clip(hump(x) / 0.0575, 0, 1) ** 0.8 + 0.012 * ease(np.abs(x), 0.60, 0.69)


def y_top(x, z):
    """dash top in front of the rear edge"""
    x, z = np.broadcast_arrays(np.asarray(x, float), np.asarray(z, float))
    g = np.interp(-z, [0.40, 0.44, 0.47, 0.51, 0.56, 0.62, 0.68, 0.73], [0.93, 0.985, 1.09, 1.11, 1.0, 0.62, 0.20, 0])
    return RIDGE(x) - 0.010 * ease(-z, 0.45, 0.70) - 0.004 * ease(-z, 0.7, 0.84) + hump(x) * g


def build(K):
    with K.name('dash'):
        leather(K)
        face(K)
        strips(K)
        lower(K)
        column(K)
    with K.name('dash'):
        vents_top(K)
        outer_vents(K)
        centre_vents(K)
        toggles(K)
        light_switch(K)
    cluster(K)
    stopwatch(K)


# ---------------------------------------------------------------- leather
def leather(K):
    xs = np.r_[
        -0.685,
        -0.665,
        -0.64,
        -0.61,
        -0.58,
        -0.55,
        -0.52,
        -0.49,
        -0.46,
        -0.42,
        -0.38,
        -0.34,
        -0.30,
        -0.26,
        -0.23,
        -0.20,
        -0.17,
        -0.145,
        -0.12,
        -0.095,
        -0.07,
        -0.045,
        -0.02,
        0,
        0.03,
        0.06,
        0.09,
        0.12,
        0.16,
        0.20,
        0.26,
        0.32,
        0.38,
        0.44,
        0.50,
        0.54,
        0.58,
        0.61,
        0.64,
        0.665,
        0.685,
    ]
    xs = xs if not K.level else xs[::2]
    rows = []
    th = np.linspace(0, np.radians(150), 8 if not K.level else 4)
    for x in xs:
        zf = float(through(abs(x), *FRONT.T))
        z0 = float(zr(x))
        yr = float(RIDGE(x) + hump(x) * 0.93)
        t = (
            np.array([0, 0.10, 0.22, 0.36, 0.50, 0.62, 0.74, 0.86, 1.0])
            if not K.level
            else np.array([0, 0.3, 0.62, 1.0])
        )
        z = zf + (z0 - R - zf) * t
        y = y_top(x, z)
        y[-1] = yr
        y = np.r_[y[0] - 0.030, y]
        z = np.r_[z[0] - 0.004, z]
        ys, zs = yr - R + R * np.cos(th[1:]), z0 - R + R * np.sin(th[1:])
        rows.append(np.stack([np.full(len(y) + len(ys), x), np.r_[y, ys], np.r_[z, zs]], 1))
    P = np.array(rows)
    K.grid(P, 'interior_black', face=(0, 1, 0.4))
    K.leather = S = Sheet(P, xs, face=(0, 1, 0.4))
    m = P.shape[1]
    if K.level:
        return
    x = np.linspace(-0.66, 0.66, 260)
    v = np.full(260, m - 8.0 - 0.42 + 1.0)
    K.stitch(
        S(x, v), S.n(x, v), off=(-0.0021, 0.0021), pitch=0.0052, length=0.0036, w=0.0009, h=0.0005
    )  # seam along the rear edge, over the hood as well


def face(K):
    """concave face right of the screen, the smooth panel under it, the black panel around and under the cluster"""
    xs = np.r_[-0.13, -0.10, -0.05, 0, 0.05, 0.10, 0.15, 0.2095, 0.26, 0.32, 0.38, 0.44, 0.50, 0.56, 0.62, 0.69]
    sec = [
        (None, None),
        (0.8310, -0.4270),
        (0.8180, -0.4435),
        (0.8000, -0.4620),
        (0.7820, -0.4745),
        (0.7665, -0.4805),
        (0.7555, -0.4815),
    ]
    P = []
    for x in xs:
        y0 = float(RIDGE(x)) - R + R * np.cos(np.radians(150))
        z0 = float(zr(x)) - R + R * np.sin(np.radians(150))
        s = [(y0, z0)] + sec[1:]
        k = (y0 - 0.7555) / (0.8336 - 0.7555)
        P.append([(x, 0.7555 + (a - 0.7555) * (k if i < 3 else 1), b) for i, (a, b) in enumerate(s)])
    K.grid(P, 'interior_black', face=Z)
    x1, x2 = 0.2100, 0.5245  # smooth panel between the screen and the vent
    q = np.array([(x1, 0.7236), (0.5165, 0.7258), (0.5290, 0.7478), (x1, 0.7553)])
    K.slab(fillet(q, 0.0012, 1, True), -0.4830, -0.4690, 'plastic_black', 0.0008)
    K.rbox((0.0012, 0.0315, 0.010), 0.0004, 'interior_metal', (0.2092, 0.7394, -0.4725), 1, fine=True)
    # dark panels behind and below the cluster and beside the centre screen
    K.grid(
        [
            [
                (x, 0.8450 - (0.012 if x < -0.2 else 0), -0.500),
                (x, 0.7900, -0.5080),
                (x, 0.7480, -0.5000),
                (x, 0.7180, -0.4680),
            ]
            for x in np.linspace(-0.575, -0.10, 9)
        ],
        'plastic_black',
        face=Z,
        ao=0.4,
    )


def lip(K, a, b, mat='interior_carbon'):
    """carbon strip lying almost flat over the width, with a thick rounded nose and a black gap under it"""
    n = max(2, int((b - a) / 0.05 / (1 if not K.level else 3)))
    xs = np.linspace(a, b, n + 1)
    nose = (
        [
            (-0.4305 - 0.0045 + 0.0045 * np.sin(t), 0.7137 - 0.0045 + 0.0045 * np.cos(t))
            for t in np.radians([15, 50, 90, 130, 170])
        ]
        if not K.level
        else [(-0.4305, 0.7100)]
    )
    s = [(-0.4705, 0.7246), (-0.4600, 0.7222), (-0.4450, 0.7178)] + nose + [(-0.4400, 0.7043), (-0.4600, 0.7040)]
    K.grid(
        [[(x, y + 0.011 * x * x, z) for z, y in s] for x in xs],
        mat,
        face=(0, 1, 0.5),
        uv=[[(x, w) for w in np.r_[0, np.cumsum(np.hypot(*np.diff(np.array(s), axis=0).T))]] for x in xs],
    )
    for e, f in ((a, -1), (b, 1)):
        p = np.array(s)
        K.put(np.c_[np.full(len(p), e), p[:, 1] + 0.011 * e * e, p[:, 0]], earclip(p), mat, face=(f, 0, 0))


def strips(K):
    lip(K, -0.205, 0.6430)
    lip(K, -0.6430, -0.4630)
    for a, b in ((-0.205, 0.655), (-0.655, -0.463)):
        K.grid(
            [
                [(x, y, z) for y, z in ((0.7050, -0.4550), (0.7000, -0.4480), (0.6960, -0.4200))]
                for x in (a, (a + b) / 2, b)
            ],
            'mesh_black',
            face=(0, 0.5, 1),
            ao=0.15,
        )


# ---------------------------------------------------------------- suede lower dash
LOW = [
    (0.7030, -0.4170),
    (0.7000, -0.4085),
    (0.6930, -0.4045),
    (0.6750, -0.4030),
    (0.6560, -0.4040),
    (0.6350, -0.4090),
    (0.6120, -0.4200),
    (0.5900, -0.4390),
    (0.5720, -0.4660),
    (0.5600, -0.4950),
    (0.5580, -0.5120),
    (0.5640, -0.5400),
]


def low_edge(x):
    return float(
        np.interp(
            x,
            [-0.667, -0.55, -0.43, -0.30, -0.16, 0.16, 0.34, 0.67],
            [0.024, 0.020, 0.010, 0.000, -0.002, -0.004, 0.001, 0.012],
        )
    )


def lower_sheet(xs, d=0.0):
    P = np.array([[(x, y + (low_edge(x) * ease(-z, 0.42, 0.50)), z) for y, z in LOW] for x in xs])
    return P


def lower(K):
    S = K.low = Sheet(lower_sheet(np.linspace(-0.70, 0.70, 29)), np.linspace(-0.70, 0.70, 29), face=Z)
    yv = np.array([p[0] for p in LOW])
    v = lambda y: np.interp(-np.asarray(y, float), -yv[:11], np.arange(11.0))  # height on the face -> row

    def on(q, h):
        return S(q[:, 0], v(q[:, 1]), h)

    # right: glovebox lid and small flap, separated by soft gaps; middle piece around the switches; left piece
    def piece(out, holes=(), r=0.004, **k):
        K.panel(
            fillet(out, k.pop('cr', 0.010), 4, True),
            on,
            'interior_suede',
            holes,
            step=0.030,
            edge=0.014,
            roll=r,
            seg=2,
            thick=0.010,
            face=(0, -0.2, 1),
            wall='interior_suede',
            **k,
        )

    piece(
        [
            (0.1545, 0.7015),
            (0.5145, 0.7015),
            (0.5145, 0.6830),
            (0.5290, 0.6740),
            (0.6650, 0.6745),
            (0.6650, 0.5620),
            (0.1600, 0.5590),
            (0.1400, 0.6500),
        ],
        cr=[0.006, 0.003, 0.012, 0.012, 0.003, 0.004, 0.004, 0.030],
        holes=[fillet(HANDLE, [0.004, 0.008, 0.003, 0.008], 3, True)],
    )
    piece(
        [(0.5180, 0.7015), (0.6120, 0.7015), (0.6120, 0.6785), (0.5310, 0.6780), (0.5180, 0.6860)],
        cr=[0.003, 0.003, 0.003, 0.010, 0.010],
    )
    piece([(0.6150, 0.7015), (0.6650, 0.7015), (0.6650, 0.6790), (0.6150, 0.6785)], cr=0.003)
    piece(
        [
            (-0.1950, 0.7015),
            (0.1510, 0.7015),
            (0.1370, 0.6500),
            (0.1480, 0.5950),
            (-0.1480, 0.5950),
            (-0.1800, 0.6400),
            (-0.2150, 0.6700),
        ],
        cr=[0.010, 0.004, 0.030, 0.004, 0.010, 0.03, 0.03],
        holes=[TOGPOD, CVENT],
    )
    piece(
        [(-0.6650, 0.7015), (-0.4620, 0.7015), (-0.4450, 0.6500), (-0.4350, 0.5700), (-0.6650, 0.5660)],
        cr=[0.006, 0.012, 0.030, 0.004, 0.004],
        holes=[LIGHTS],
    )
    # glovebox handle in its recess
    f = fillet(HANDLE, [0.004, 0.008, 0.003, 0.008], 3, True)
    K.panel(f, lambda q, h: on(q, h - 0.011), 'paint_black', step=0.02, face=(0, -0.2, 1), ao=0.5)
    g = fillet([(0.300, 0.6420), (0.3560, 0.6440), (0.3700, 0.6300), (0.3080, 0.6290)], 0.003, 2, True)
    K.panel(
        g,
        lambda q, h: on(q, h - 0.003),
        'paint_black',
        step=0.02,
        roll=0.003,
        seg=2,
        thick=0.006,
        face=(0, -0.2, 1),
        fine=True,
    )
    # what one sees below the lower edge: black underside, and the end caps next to the doors
    K.grid(
        [
            [(x, 0.5640 + low_edge(x), -0.538), (x, 0.5700, -0.62), (x, 0.5900, -0.80)]
            for x in np.linspace(-0.67, 0.67, 7)
        ],
        'plastic_black',
        face=(0, -1, 0.3),
        ao=0.2,
    )


HANDLE = np.array([(0.2640, 0.6500), (0.3920, 0.6500), (0.4010, 0.6260), (0.2810, 0.6260)])  # parallelogram grip
TOGPOD = fillet(
    [(-0.0980, 0.7000), (0.1030, 0.7000), (0.0930, 0.6860), (0.0760, 0.6765), (-0.0920, 0.6765), (-0.1060, 0.6880)],
    [0.004, 0.004, 0.006, 0.008, 0.008, 0.010],
    3,
    True,
)
CVENT = fillet(
    [(-0.1250, 0.6680), (0.1250, 0.6680), (0.1240, 0.6120), (-0.1240, 0.6120)], [0.010, 0.010, 0.012, 0.012], 4, True
)
LIGHTS = np.concatenate(
    [
        [(-0.6330, 0.6960), (-0.6260, 0.6760), (-0.6060, 0.6745)],
        [(-0.5650 + 0.0290 * np.cos(t), 0.6720 + 0.0290 * np.sin(t)) for t in np.radians(np.linspace(188, 352, 12))],
        [(-0.5270, 0.6745), (-0.5120, 0.6780), (-0.5060, 0.6880), (-0.5060, 0.6990), (-0.6300, 0.6990)],
    ]
)


def toggles(K):
    """gloss pod under the strip with five metal-faced toggles"""
    S = K.low
    v = lambda y: np.interp(-np.asarray(y, float), -np.array([p[0] for p in LOW[:11]]), np.arange(11.0))
    on = lambda q, h: S(q[:, 0], v(q[:, 1]), h)
    K.panel(TOGPOD, lambda q, h: on(q, h - 0.0085), 'paint_black', step=0.025, face=Z, ao=0.6)
    for i in range(5):
        x = (i - 2) * 0.0315
        q = fillet(
            [(x - 0.0125, 0.6975), (x + 0.0125, 0.6975), (x + 0.0110, 0.6835), (x - 0.0135, 0.6835)], 0.0015, 2, True
        )
        K.panel(
            q,
            lambda q, h: on(q, h - 0.0010 - (0.6975 - q[:, 1]) * 0.22),
            'interior_metal',
            step=0.02,
            roll=0.0010,
            seg=1,
            thick=0.007,
            face=Z,
            wall='paint_black',
        )
        if not K.level:
            K.text(
                ('+', '-', 'V', 'I', 'I')[i],
                0.0045,
                'plastic_black',
                on(np.array([[x - 0.0008, 0.6905]]), np.array([0.0004]))[0],
                X,
                unit(V(0, 1, 0.05)),
                lift=0,
            )


def centre_vents(K):
    """gloss air outlets above the console: two halves of slats, sliders at the outer ends"""
    y1, y0, z1, z0 = 0.6680, 0.6120, -0.4180, -0.4330
    at = lambda x, y, d=0.0: V(x, y, lerp(z0, z1, (y - y0) / (y1 - y0)) - d)
    P = CVENT
    K.loops(
        [
            [at(x, y, 0) for x, y in P],
            [at(x, y, -0.002) for x, y in inset(ccw(P), 0.0012)],
            [at(x, y, -0.002) for x, y in inset(ccw(P), 0.0042)],
            [at(x, y, 0.004) for x, y in inset(ccw(P), 0.0055)],
            [at(x, y, 0.040) for x, y in inset(ccw(P), 0.0080)],
        ],
        'paint_black',
        cap1=False,
        solid=False,
        face=None,
    ) if len(P) else 0
    q = inset(ccw(P), 0.0078)
    K.put([at(x, y, 0.040) for x, y in q], earclip(q), 'mesh_black', face=Z, ao=0.05)
    for x0, x1 in ((-0.1000, -0.0030), (0.0030, 0.1000)):
        for y in np.linspace(0.6205, 0.6600, 5 if not K.level else 3):
            c = at((x0 + x1) / 2, y, 0.006)
            K.rbox((x1 - x0, 0.0022, 0.016), 0.0008, 'plastic_black', c, 1)
        for x in np.linspace(x0 + 0.012, x1 - 0.012, 7):
            K.rbox((0.0016, 0.040, 0.008), 0.0005, 'plastic_black', at(x, 0.6400, 0.022), 1, fine=True)
        K.rbox((0.030, 0.0055, 0.006), 0.0020, 'interior_metal', at((x0 + x1) / 2, 0.6402, 0.0000), 1, fine=True)
    K.rbox((0.0050, 0.050, 0.010), 0.001, 'paint_black', at(0, 0.640, 0.004), 1)
    for sd in (-1, 1):
        K.rbox((0.0135, 0.044, 0.007), 0.003, 'paint_black', at(sd * 0.1105, 0.640, 0.001), 2)
        for i in range(4):
            K.rbox(
                (0.0042, 0.0030, 0.001),
                0.0004,
                'metal_bright',
                at(sd * (0.1105 - 0.0012 * (i - 1.5)), 0.6560 - i * 0.0105, -0.0026),
                1,
                fine=True,
            )


def light_switch(K):
    """rotary light switch in a gloss panel left of the wheel"""
    S = K.low
    v = lambda y: np.interp(-np.asarray(y, float), -np.array([p[0] for p in LOW[:11]]), np.arange(11.0))
    on = lambda q, h: S(q[:, 0], v(q[:, 1]), h)
    K.panel(LIGHTS, lambda q, h: on(q, h + 0.0008), 'paint_black', step=0.02, roll=0.0015, seg=1, thick=0.006, face=Z)
    c = on(np.array([[-0.5650, 0.6715]]), np.array([0.001]))[0]
    K.lathe(
        [(0, 0.0040), (0.0180, 0.0040), (0.0205, 0.0030), (0.0212, 0.0)],
        'plastic_black',
        28,
        c,
        axis=unit(V(0, 0.15, 1)),
        solid=False,
        face=Z,
    )
    with K.at(c + V(0, 0.0006, 0.004), unit(V(0.78, 0.62, 0)), unit(V(-0.62, 0.78, 0.1))):
        K.rbox((0.0330, 0.0100, 0.014), 0.0035, 'plastic_black', (0, 0, 0.005), 2)
        K.rbox((0.0100, 0.0016, 0.0012), 0.0004, 'metal_bright', (0.0100, 0, 0.0122), 1, fine=True)
    if not K.level:
        for x, t in ((-0.6130, 'I'), (-0.5960, 'O'), (-0.5380, 'D'), (-0.5200, 'V')):
            K.text(t, 0.0040, 'metal_bright', on(np.array([[x, 0.6890]]), np.array([0.0014]))[0], X, Y, lift=0)


# ---------------------------------------------------------------- vents
def slatted(K, out, on, n, across, wall=0.007, mat='plastic_black', rim=0.0022, depth=0.007):
    """opening with a thin rim and parallel slats. on(q, h): surface; across: unit vector in the plane along which the slats follow each other"""
    out = ccw(out)
    L = [on(out, np.full(len(out), h)) for h in (0,)]
    L = [
        on(out, np.zeros(len(out)) - 0.0010),
        on(out, np.full(len(out), 0.0009)),
        on(inset(out, rim * 0.5), np.full(len(out), 0.0012)),
        on(inset(out, rim), np.full(len(out), 0.0004)),
        on(inset(out, rim * 1.1), np.full(len(out), -0.0010)),
    ]
    K.loops(L, mat, solid=False, away=on(out.mean(0)[None], np.array([-0.05]))[0])
    inn = inset(out, rim)
    q = inset(out, rim * 0.9)
    f = earclip(q)
    K.put(
        on(q, np.full(len(q), -0.0006)), f, 'mesh_black', q, away=on(out.mean(0)[None], np.array([-0.05]))[0], ao=0.05
    )
    a = np.asarray(across, float)
    b = V(-a[1], a[0])
    s = inn @ a
    n = n if not K.level else max(3, n // 2)
    for c in np.linspace(s.min(), s.max(), n + 2)[1:-1]:
        d = s - c
        t = []
        for i in range(len(inn)):
            j = (i + 1) % len(inn)
            if d[i] * d[j] < 0:
                p = inn[i] + (inn[j] - inn[i]) * d[i] / (d[i] - d[j])
                t.append(p @ b)
        if len(t) < 2:
            continue
        lo, hi = min(t), max(t)
        w = (s.max() - s.min()) / (n + 1) * 0.27
        p = np.array([a * c + b * lo, a * c + b * (lo + hi) / 2, a * c + b * hi])
        k = 3
        e = [(-w, -0.0005), (-w * 0.7, 0.0012), (w * 0.7, 0.0012), (w, -0.0005)]
        G = [[on((p[i] + a * u)[None], np.array([h]))[0] for u, h in e] for i in range(k)]
        K.grid(G, mat, away=on(out.mean(0)[None], np.array([-0.05]))[0])


def vents_top(K):
    """defrost outlets in the leather: two pentagons beside the stopwatch, two triangles at the ends, the long slot at the windscreen"""
    on = lambda q, h: np.c_[q[:, 0], y_top(q[:, 0], -q[:, 1]) + h, -q[:, 1]]  # q = (x, forwards)
    for sd in (1, -1):
        c = np.array([(0.0600, 0.5570), (0.1330, 0.5990), (0.1560, 0.7000), (0.1420, 0.7260), (0.0640, 0.6700)]) * [
            sd,
            1,
        ]
        slatted(K, fillet(c, [0.006, 0.008, 0.010, 0.008, 0.010], 3, True), on, 12, (0, 1))
        c = np.array([(0.6040, 0.5320), (0.5250, 0.6000), (0.5230, 0.6650), (0.5360, 0.7000), (0.5520, 0.6950)]) * [
            sd,
            1,
        ]
        slatted(K, fillet(c, [0.004, 0.006, 0.006, 0.004, 0.004], 2, True), on, 11, (0, 1))
    n = 41 if not K.level else 13
    x = np.linspace(-0.535, 0.535, n)
    f = through(np.abs(x), *FRONT.T) + 0.022
    P = [
        np.stack([x, y_top(x, f + d) + h, f + d], 1)
        for d, h in (
            (0.0045, 0.0008),
            (0.0020, 0.0016),
            (0, 0.0004),
            (-0.0075, -0.0004),
            (-0.0100, 0.0012),
            (-0.0125, 0.0006),
        )
    ]
    K.grid(P[:3], 'plastic_black', face=Y)
    K.grid(P[3:], 'plastic_black', face=Y)
    K.grid([P[2] - [0, 0.0002, 0], P[3] - [0, 0.0002, 0]], 'mesh_black', face=Y, ao=0.05)
    if not K.level:
        [
            K.rbox(
                (0.0014, 0.0022, 0.0080),
                0.0004,
                'plastic_black',
                (a, float(y_top(a, b - 0.004)) + 0.0003, b - 0.004),
                1,
            )
            for a, b in zip(
                np.linspace(-0.52, 0.52, 27), through(np.abs(np.linspace(-0.52, 0.52, 27)), *FRONT.T) + 0.022
            )
        ]


OPEN = np.array(
    [
        (0.6080, 0.7985),
        (0.5975, 0.7935),
        (0.5630, 0.7415),
        (0.5640, 0.7358),
        (0.5705, 0.7337),
        (0.6430, 0.7358),
        (0.6510, 0.7410),
        (0.6665, 0.7945),
        (0.6640, 0.7990),
    ]
)
FRAME = np.array(
    [
        (0.5700, 0.8030),
        (0.5168, 0.7262),
        (0.6400, 0.7280),
        (0.6560, 0.7352),
        (0.6655, 0.7580),
        (0.6720, 0.7800),
        (0.6735, 0.8030),
    ]
)


def outer_vents(K):
    """side outlets: satin frame, slats with a knob, slider with four white marks; the outer edge of the frame bends towards the driver"""

    def on(q, h):
        x, y = q[:, 0], q[:, 1]
        z = -0.4720 - 0.34 * (y - 0.734) + 0.034 * ease(x, 0.652, 0.676) ** 1.3
        return np.stack([x, y + h * 0.32, z + h * 0.94], 1)

    for sd in K.sides():
        o = fillet(OPEN, [0.004, 0.004, 0.002, 0.002, 0.002, 0.003, 0.004, 0.004, 0.002], 2, True)
        f = fillet(FRAME, [0.002, 0.002, 0.012, 0.010, 0.010, 0.010, 0.002], 4, True)
        K.panel(f, on, 'plastic_black', [o], step=0.016, edge=0.010, roll=0.002, seg=2, thick=0.014, face=Z)
        K.panel(o, lambda q, h: on(q, h - 0.034), 'mesh_black', step=0.03, face=Z, ao=0.05)
        for i, y in enumerate(np.linspace(0.7455, 0.7885, 5 if not K.level else 3)):
            a, b = (
                np.interp(y, [0.7337, 0.7415, 0.7935], [0.5660, 0.5640, 0.5985]),
                np.interp(y, [0.7358, 0.7410, 0.7945], [0.6480, 0.6520, 0.6675]),
            )
            c = on(np.array([[a, y], [b, y]]), np.zeros(2))
            d = c[1] - c[0]
            with K.at(c.mean(0) - V(0, 0, 0.010), unit(d), unit(V(0, 1, -0.15))):
                K.rbox((np.linalg.norm(d), 0.0024, 0.017), 0.0009, 'plastic_black', (0, 0, 0), 1)
        for x in np.linspace(0.585, 0.655, 8):
            K.rbox(
                (0.0014, 0.055, 0.008),
                0.0004,
                'plastic_black',
                on(np.array([[x, 0.766]]), np.array([-0.024]))[0],
                1,
                fine=True,
            )
        K.rbox(
            (0.030, 0.0070, 0.008), 0.0025, 'plastic_black', on(np.array([[0.6200, 0.7670]]), np.array([0.001]))[0], 2
        )
        # slider along the slanted edge
        a, b = V(0.5765, 0.7880), V(0.5440, 0.7420)
        m, d = (a + b) / 2, unit(a - b)
        w = V(-d[1], d[0])
        s = np.array([m + d * u + w * t for u, t in rrect(np.linalg.norm(a - b), 0.0085, 0.004, 3)])
        K.panel(s, lambda q, h: on(q, h + 0.0006), 'paint_black', step=0.02, roll=0.0012, seg=1, thick=0.003, face=Z)
        for i in range(4):
            p = on((m + d * (i - 1.5) * 0.0098)[None], np.array([0.0012]))[0]
            K.lathe([(0.0021, 0), (0, 0.0002)], 'metal_bright', 10, p, solid=False, face=Z, fine=True)


# ---------------------------------------------------------------- instruments
GL = lambda y: -0.5050 - 0.150 * (y - 0.82)  # depth of the cluster glass, slightly leaning


def oval(w, top, bot, n, c=(XC, 0.822), p=2.35):
    t = np.arange(n) * 2 * np.pi / n
    co, si = np.cos(t), np.sin(t)
    return np.stack(
        [
            c[0] + w * np.sign(co) * np.abs(co) ** (2 / p),
            c[1] + np.where(si > 0, top, bot) * np.sign(si) * np.abs(si) ** (2 / p),
        ],
        1,
    )


def quad(K, name, c, w, h, tilt=0.0, turn=0.0, lift=0.0005):
    """flat display: object of its own, uv 0..1 from its top left corner"""
    x, y = V(np.cos(turn), 0, -np.sin(turn)), V(0, np.cos(tilt), -np.sin(tilt))
    y = unit(y - x * (x @ y))
    n = np.cross(x, y)
    o = np.asarray(c, float) + n * lift
    q = [o - x * w / 2 + y * h / 2, o + x * w / 2 + y * h / 2, o + x * w / 2 - y * h / 2, o - x * w / 2 - y * h / 2]
    with K.name('display_' + name):
        K.put(q, [[0, 3, 2], [0, 2, 1]], 'interior_screen', np.array([(0, 0), (1, 0), (1, 1), (0, 1)], float), face=n)
    DISPLAYS[name] = dict(quad=np.round(q, 5).tolist(), size=[w, h])


def cluster(K):
    n = 72 if not K.level else 20
    th = np.arctan(0.150)
    with K.name('dash'):
        o1, o2, o3 = oval(0.2230, 0.0690, 0.0760, n), oval(0.2150, 0.0610, 0.0700, n), oval(0.2120, 0.0580, 0.0670, n)
        lift = lambda p, z: np.c_[p, z]
        K.loops(
            [
                lift(o1, np.full(n, -0.4480)),
                lift(o1 * [1, 1], np.full(n, -0.4520)),
                lift(o2, GL(o2[:, 1]) + 0.004),
                lift(o3, GL(o3[:, 1]) + 0.0002),
            ],
            'interior_black',
            solid=False,
            away=None,
        )
        K.put(lift(o3, GL(o3[:, 1])), earclip(o3), 'interior_screen', face=Z)
        # rev counter: bezel ring standing proud of the glass
        c = V(-0.3410, 0.8175, GL(0.8175))
        ax = unit(V(0, np.sin(th), np.cos(th)))
        K.lathe(
            [(0.0520, 0.0003), (0.0525, 0.0070), (0.0540, 0.0088), (0.0560, 0.0085), (0.0572, 0.0060), (0.0575, 0)],
            'plastic_black',
            64,
            c,
            ax,
            solid=False,
            face=Z,
        )
        K.lathe([(0.0519, 0.0010), (0.0527, 0.0074)], 'interior_metal', 64, c, ax, solid=False, face=Z, fine=True)
        for x in (-0.2720, -0.4110):
            K.rbox((0.0007, 0.100, 0.0006), 0.0002, 'metal_bright', (x, 0.8175, GL(0.8175) + 0.0008), 1, fine=True)
        # centre screen: gloss panel with a slanted right end
        out = fillet(
            [
                (-0.1020, 0.7225),
                (0.2092, 0.7236),
                (0.2092, 0.7553),
                (0.1930, 0.7830),
                (0.1700, 0.8120),
                (0.1380, 0.8300),
                (-0.1020, 0.8330),
            ],
            [0.002, 0.001, 0.010, 0.06, 0.03, 0.03, 0.002],
            4,
            True,
        )
        K.slab(out, -0.4860, -0.4705, 'interior_screen', 0.0012, 2)
        K.rbox((0.0010, 0.104, 0.0010), 0.0003, 'metal_bright', (-0.1034, 0.7790, -0.4712), 1, fine=True)
        # smooth cover between the cluster and the carbon strip
        K.grid(
            [
                [(x, 0.7560, -0.4960), (x, 0.7520, -0.4640), (x, 0.7400, -0.4580), (x, 0.7240, -0.4640)]
                for x in np.linspace(-0.480, -0.205, 5)
            ],
            'plastic_black',
            face=(0, 0.5, 1),
        )
    quad(K, 'rev_counter', (-0.3410, 0.8175, GL(0.8175)), 0.1040, 0.1040, th)
    quad(K, 'cluster_left', (-0.4750, 0.8190, GL(0.8190)), 0.1200, 0.0780, th)
    quad(K, 'cluster_right', (-0.2070, 0.8190, GL(0.8190)), 0.1200, 0.0780, th)
    quad(K, 'centre', (0.0360, 0.7790, -0.4705), 0.2560, 0.0960)
    with K.name('needle_rev'):  # at rest: zero, lower left
        ax, up = unit(V(0, np.sin(th), np.cos(th))), unit(V(0, np.cos(th), -np.sin(th)))
        with K.at(V(-0.3410, 0.8175, GL(0.8175)) + ax * 0.0045, X, up, ax):
            a = np.radians(214)
            d, w = V(np.cos(a), np.sin(a), 0), V(-np.sin(a), np.cos(a), 0)
            K.put(
                [
                    d * -0.010 - w * 0.0012,
                    d * -0.010 + w * 0.0012,
                    d * 0.040 + w * 0.0005,
                    d * 0.040 - w * 0.0005,
                    d * -0.010 + Z * 0.0008,
                    d * 0.039 + Z * 0.0008,
                ],
                [[0, 4, 5], [0, 5, 3], [4, 1, 2], [4, 2, 5]],
                'interior_belt',
                face=Z,
            )
            K.lathe(
                [(0, 0.0032), (0.0045, 0.0030), (0.0062, 0.0018), (0.0066, -0.0010)],
                'interior_metal',
                24,
                solid=False,
                face=Z,
            )
    PIVOTS['needle_rev'] = dict(
        point=(V(-0.3410, 0.8175, GL(0.8175)) + unit(V(0, np.sin(th), np.cos(th))) * 0.0045).tolist(),
        axis=unit(V(0, np.sin(th), np.cos(th))).tolist(),
        range=[-4.14, 0],
        note='turn by -rpm / 10000 * 4.14 rad: zero at 214 degrees, 10 at -23',
    )


PIVOTS = {}


def stopwatch(K):
    """round clock on the middle of the dash: dome with a yellow dial that looks at the driver"""
    c, t = V(0, 0.8790, -0.6480), np.radians(24)
    ax, up = V(0, np.sin(t), np.cos(t)), V(0, np.cos(t), -np.sin(t))
    n = K.n(32, 12)
    with K.name('dash'), K.at(c, X, up, ax):
        a = np.arange(n) * 2 * np.pi / n
        ring = lambda r, z, d=0.0, s=1.0: np.stack([r * np.cos(a), r * np.sin(a) * s + d, np.full(n, z)], 1)
        K.loops(
            [
                ring(0.0325, -0.0030),
                ring(0.0332, 0.0060),
                ring(0.0350, 0.0085),
                ring(0.0372, 0.0070),
                ring(0.0380, 0.0),
                ring(0.0375, -0.020, -0.002),
                ring(0.0340, -0.045, -0.006, 0.92),
                ring(0.0250, -0.068, -0.013, 0.80),
                ring(0.0100, -0.082, -0.020, 0.6),
            ],
            'interior_black',
            cap1=True,
            solid=False,
            away=(0, -0.004, -0.03),
        )
        K.lathe([(0.0328, -0.0020), (0, -0.0020)], 'interior_screen', 32, solid=False, face=Z)
        K.lathe([(0.0322, -0.0010), (0.0330, 0.0050)], 'interior_metal', 40, solid=False, face=Z, fine=True)
    quad(K, 'stopwatch', c + ax * -0.0018, 0.0620, 0.0620, t)
    with K.name('needle_stopwatch'), K.at(c + ax * 0.0010, X, up, ax):
        K.put(
            [(-0.0008, -0.008, 0), (0.0008, -0.008, 0), (0.0004, 0.026, 0), (-0.0004, 0.026, 0)],
            [[0, 1, 2], [0, 2, 3]],
            'metal_bright',
            face=Z,
        )
        K.lathe([(0, 0.0012), (0.0030, 0.0010), (0.0034, -0.0008)], 'interior_metal', 14, solid=False, face=Z)
    PIVOTS['needle_stopwatch'] = dict(point=(c + ax * 0.0010).tolist(), axis=ax.tolist(), range=[-6.283, 0])


# ---------------------------------------------------------------- steering column
def column(K):
    """shroud between wheel and dash, with the two levers"""
    w = load('interior')['wheel']
    t = np.radians(w['tilt'])
    o = np.array(w['centre'])
    z = V(0, np.sin(t), np.cos(t))
    y = V(0, np.cos(t), -np.sin(t))
    with K.at(o + y * -0.0175, X, y, z):
        s = lambda h, d, z_, r: np.c_[
            rrect(h, d, r, 4 if not K.level else 2, 0, -0.004),
            np.full(len(rrect(h, d, r, 4 if not K.level else 2)), z_),
        ]
        K.loops(
            [
                s(0.080, 0.074, -0.052, 0.030),
                s(0.104, 0.092, -0.058, 0.034),
                s(0.112, 0.100, -0.080, 0.034),
                s(0.116, 0.108, -0.120, 0.034),
                s(0.122, 0.118, -0.175, 0.030),
                s(0.126, 0.124, -0.230, 0.030),
            ],
            'plastic_black',
            cap0=True,
        )
        for sd in (1, -1):  # levers: flat tapering stalk with a thick rounded end
            p = np.array(
                [
                    (sd * 0.040, 0.012, -0.080),
                    (sd * 0.070, 0.014, -0.074),
                    (sd * 0.095, 0.015, -0.068),
                    (sd * 0.118, 0.015, -0.063),
                    (sd * 0.136, 0.014, -0.060),
                ]
            )
            K.sweep(
                p,
                rrect(0.020, 0.012, 0.005, 3),
                'plastic_black',
                up=z,
                scale=np.array([(0.8, 0.9), (0.85, 0.9), (1.0, 1.05), (1.25, 1.35), (1.15, 1.2)]),
            )
            K.rbox((0.030, 0.029, 0.018), 0.006, 'plastic_black', (sd * 0.150, 0.013, -0.058), 2)
            for i in range(3):
                K.rbox(
                    (0.0040, 0.0010, 0.0004),
                    0.0001,
                    'metal_bright',
                    (sd * 0.148, 0.006 + i * 0.006, -0.0489),
                    1,
                    fine=True,
                )
        K.lathe(
            [(0.0245, 0), (0.0245, 0.006), (0.0215, 0.008), (0.0195, 0.006), (0.0180, -0.010), (0, -0.010)],
            'plastic_black',
            28,
            (0.048, -0.052, -0.150),
            axis=unit(V(0.75, 0, 0.66)),
            solid=False,
            face=(0.75, 0, 0.66),
            fine=True,
        )
