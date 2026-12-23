"""Steering wheel of the cabin in its own frame: origin in the middle of the rim, x right, y up in the wheel's plane, z towards the driver. Shape traced from photos 054 and 056 (both sides averaged)."""

from interior_kit import *

RO, TR, TN = 0.180, 0.01525, 0.0158  # outer radius, half thickness across and along the axis
HUB = V(0, -0.0175)  # the airbag boss sits below the middle of the rim
# inner edge of the suede against the angle from the horizontal, degrees: thumb rests at 30..45, web of the spoke at
# -8..16
INNER = np.array(
    [
        (-90, 149.5),
        (-22, 149.5),
        (-14, 147),
        (-9.5, 142),
        (-7, 131),
        (-5, 126),
        (14, 126),
        (16.5, 131),
        (19, 142.5),
        (22.5, 146),
        (27, 141),
        (32, 137),
        (39, 137.5),
        (46, 141),
        (55, 146.5),
        (63, 149.3),
        (90, 149.5),
    ]
) * [1, 0.001]
PAD = fillet(
    [(0.050, 0.0268), (0.1315, 0.0247), (0.1485, -0.0060), (0.1420, -0.0148), (0.056, -0.0205)],
    [0, 0.007, 0.006, 0.006, 0],
    4,
)  # outline of a switch pad (right-hand one)
KNOBS = [
    (0.0887, -0.0516, 'MODE', 'metal_bright'),
    (0.0635, -0.0879, 'ESC', 'interior_belt'),
    (-0.0887, -0.0516, 'PASM', 'reflector'),
    (-0.0635, -0.0879, 'PTV', 'interior_metal'),
]


def ri(phi):
    d = np.degrees(np.arcsin(np.sin(phi)))
    return through(d, *INNER.T)  # same on both sides


def rim(phi, psi, lift=0.0):
    """point of the rim: phi around the wheel, psi around the section (0 outside, 90 degrees to the driver, 180 inside)"""
    phi, psi = np.broadcast_arrays(np.asarray(phi, float), np.asarray(psi, float))
    c = RO - TR
    co, si = np.cos(psi), np.sin(psi)
    a = np.where(co > 0, TR, c - ri(phi))
    r = c + (a + lift) * co
    return np.stack([r * np.cos(phi), r * np.sin(phi), (TN + lift) * si], -1)


def on_rim(phi, psi, e=1e-3):
    p = rim(phi, psi)
    return p, unit(np.cross(rim(phi + e, psi) - p, rim(phi, psi + e) - p))


def build(K):
    with K.name('steering'):
        _rim(K)
        _hub(K)
        _spokes(K)
        _knobs(K)
    paddles(K)


def _rim(K):
    d = np.radians(
        np.array(
            [
                -90,
                -78,
                -66,
                -54,
                -42,
                -30,
                -22,
                -17,
                -14,
                -11.5,
                -9.5,
                -8,
                -6.5,
                -5,
                0,
                5,
                10,
                14,
                15.5,
                17,
                18.5,
                20.5,
                23,
                26,
                29,
                33,
                38,
                43,
                48,
                54,
                60,
                68,
                78,
            ]
        )
    )
    d = d if not K.level else d[::2]
    phi = np.concatenate([d, np.pi - d[::-1]])
    psi = np.arange(K.n(16, 6)) * 2 * np.pi / K.n(16, 6)
    K.grid(rim(phi[:, None], psi[None]), 'interior_suede', cu=True, cv=True, solid=True)
    b = np.pi / 2 + np.linspace(-1, 1, 3) * 0.0056 / 0.165
    K.grid(
        rim(b[:, None], psi[None], 0.0004), 'interior_belt', cv=True, away=(0, 0.165, 0)
    )  # yellow mark at 12 o'clock
    if K.level:
        return
    for y in (0.121, -0.0995):  # seams of the suede run level across the grips
        for sd in K.sides():
            s = np.linspace(-20, 200, 15) * np.pi / 180
            f = np.arcsin(y / np.linalg.norm(rim(np.full(15, 0.7 if y > 0 else -0.6), s)[:, :2], axis=1))
            p, n = on_rim(f, s)
            K.strip(p, 0.0011, 'interior_black', n, 0.00012, away=(0.165 * np.cos(f.mean()), y, 0), ao=0.5)
    # baseball stitch along the inside: crossing threads between two rows of holes
    for sd in K.sides():
        for a0, a1 in ((-83.5, -13), (19, 90)):
            m = int(np.radians(a1 - a0) * 0.149 / 0.0066)
            f = np.radians(np.linspace(a0, a1, m + 1))
            s0, s1 = np.radians(133), np.radians(166)
            A, nA = on_rim(f, s0)
            B, nB = on_rim(f, s1)
            for P, Q, h in ((A[:-1], B[1:], 0.0006), (B[:-1], A[1:], 0.0010)):
                n = unit(nA[1:] + nB[1:])
                t = unit(Q - P)
                w = np.cross(t, n) * 0.00055
                mid = (P + Q) / 2 + n * (h + 0.0007)
                lo = n * 0.0001
                v = np.stack(
                    [P - w - lo, P + w - lo, Q - w - lo, Q + w - lo, lerp(P, mid, 0.75), lerp(Q, mid, 0.75)], 1
                )
                q = np.array([[2, 0, 5], [5, 0, 4], [1, 3, 4], [4, 3, 5]])
                K.put(
                    v.reshape(-1, 3),
                    (np.arange(m)[:, None, None] * 6 + q).reshape(-1, 3),
                    'interior_fabric',
                    ang=85,
                    face=n.mean(0),
                )


def _hub(K):
    c = (HUB[0], HUB[1], 0)
    prof = [
        (0, 0.0140),
        (0.020, 0.0138),
        (0.036, 0.0130),
        (0.0432, 0.0124),
        (0.0440, 0.0116),
        (0.0441, 0.0104),
        (0.0458, 0.0104),
        (0.0460, 0.0118),
        (0.0470, 0.0124),
        (0.0525, 0.0110),
        (0.0580, 0.0072),
        (0.0620, 0.0016),
        (0.0645, -0.0060),
        (0.0655, -0.0165),
        (0.0650, -0.0210),
    ]
    if K.level:
        prof = [prof[i] for i in (0, 2, 9, 11, 13)]
    K.lathe(prof, 'interior_black', 56, c, solid=False, face=Z, ang=32)
    K.lathe(
        [(0.0665, -0.0150), (0.0668, -0.0158), (0.0668, -0.0400)],
        'interior_black',
        40,
        c,
        solid=False,
        away=(0, HUB[1], -0.03),
    )
    K.lathe([(0.0640, -0.0195), (0.0668, -0.0195)], 'mesh_black', 40, c, face=Z, solid=False, ao=0.1)
    K.lathe(
        [(0.0668, -0.0400), (0.045, -0.052), (0.030, -0.056), (0.030, -0.075)],
        'plastic_black',
        24,
        c,
        solid=False,
        away=(0, HUB[1], -0.02),
        fine=True,
    )
    if not K.level:
        K.text('PORSCHE', 0.0052, 'metal_bright', (0, HUB[1], 0.01405), width=0.19, gap=0.30)
        K.lathe([(0.0437, 0.0119), (0.0441, 0.0121), (0.0445, 0.0117)], 'interior_metal', 56, c, solid=False, face=Z)


def top_edge(x):
    """upper outline of the grey carrier: over the boss and down along the spokes"""
    return through(
        np.abs(x),
        [0, 0.02, 0.04, 0.055, 0.075, 0.10, 0.125, 0.142],
        [0.0535, 0.0520, 0.0482, 0.0452, 0.0420, 0.0385, 0.0342, 0.0305],
    )


def _spokes(K):
    x = np.r_[0, 0.012, 0.024, 0.034, 0.043, 0.050, 0.058, 0.070, 0.085, 0.100, 0.115, 0.128, 0.137]
    x = x if not K.level else x[::3]
    x = np.r_[-x[:0:-1], x]
    ax = np.abs(x)
    circ = HUB[1] + np.sqrt(np.maximum(0.0672**2 - x**2, 0))
    py = 0.0268 - (ax - 0.05) * 0.0258
    s = ease(ax, 0.040, 0.062)
    fy = np.where(ax < 0.050, np.maximum(circ, 0.0268), py + 0.0004)
    fz = lerp(-0.0150, 0.0055, s)
    by = top_edge(x)
    bz = np.full(len(x), -0.0225)
    t = np.array([0, 0.12, 0.55, 0.9, 1.0])
    y_ = fy[:, None] + (by - fy)[:, None] * np.array([0, 0.10, 0.62, 0.97, 0.97])
    z_ = fz[:, None] + (bz - fz)[:, None] * np.array([0, 0.04, 0.45, 0.93, 1.6])
    K.grid(
        np.stack([np.broadcast_to(x[:, None], y_.shape), y_, z_], -1), 'interior_metal', face=Y
    )  # light satin upper flanks
    for sd in K.sides():
        inner = inset(ccw(PAD), 0.0042)
        k = len(PAD)
        outer = ccw(PAD)
        outer = np.concatenate([outer])
        zb = -0.020
        # frame with its opening; the inner end disappears under the boss
        K.frame(outer, inner, zb, 0.0072, 'paint_black', 0.0011, zi=0.0006)
        K.flat(inner, 0.0006, 'plastic_black', ao=0.35)
        if K.level:
            continue

        # switch module: a slanted block with two keys, the knurled roller and the round key outside
        def bar(pts, z0, z1, mat, b=0.0006, r=0.0012, **q):
            K.slab(fillet(pts, r, 2, True), z0, z1, mat, b, **q)

        sk = lambda x, y: (x, y + 0.10 * (x - 0.105))  # the module follows the slope of the spoke
        bar(
            [sk(0.0745, -0.0105), sk(0.1360, -0.0075), sk(0.1335, 0.0125), sk(0.1290, 0.0155), sk(0.0745, 0.0145)],
            0.0006,
            0.0034,
            'plastic_black',
            r=0.002,
        )
        for y0, y1 in ((-0.0085, 0.0015), (0.0030, 0.0130)):
            bar([sk(0.0765, y0), sk(0.0885, y0), sk(0.0885, y1), sk(0.0765, y1)], 0.003, 0.0052, 'paint_black')
        bar(
            [sk(0.1115, -0.0050), sk(0.1325, -0.0040), sk(0.1310, 0.0115), sk(0.1115, 0.0120)],
            0.003,
            0.0050,
            'paint_black',
            r=0.003,
        )
        a, b = V(*sk(0.0905, 0.0020), 0.0036), V(*sk(0.1095, 0.0020), 0.0036)
        n = 22
        ang = np.arange(n) * 2 * np.pi / n
        rr = np.where(np.arange(n) % 2, 0.0060, 0.0056)
        ends = np.linspace(0, 1, 2)
        axd = unit(b - a)
        u = np.cross(Z, axd)
        ring = lambda c, k: c + (u * np.cos(ang)[:, None] + Z * np.sin(ang)[:, None]) * rr[:, None] * k
        K.loops(
            [ring(a, 0.86), ring(a + axd * 0.0010, 1), ring(b - axd * 0.0010, 1), ring(b, 0.86)],
            'plastic_black',
            True,
            True,
            ang=25,
        )
        for px_, py_, w in ((0.0825, -0.0035, 0.0040), (0.0825, 0.0080, 0.0046), (0.1255, 0.0050, 0.0052)):
            q = sk(px_, py_)
            K.lathe(
                [(w / 2 - 0.0006, 0.00006), (w / 2, 0.00006)],
                'metal_bright',
                12,
                (*q, 0.0050 if px_ > 0.1 else 0.0052),
                solid=False,
                face=Z,
            )
        K.put(
            [
                (*sk(0.0975, 0.0112), 0.0036),
                (*sk(0.1025, 0.0112), 0.0036),
                (*sk(0.1025, 0.0120), 0.0036),
                (*sk(0.0975, 0.0120), 0.0036),
            ],
            [[0, 1, 2], [0, 2, 3]],
            'metal_bright',
            face=Z,
        )
        # back of the spoke
        K.rbox((0.085, 0.040, 0.010), 0.004, 'plastic_black', (0.0980, 0.008, -0.0205), 1)
    # lower spoke: two satin legs with a gap that end in a common foot on the rim
    leg = lambda t: (
        lerp(0.0285, 0.0165, t),
        lerp(0.0115, 0.0050, t),
        lerp(-0.078, -0.1535, t),
        lerp(-0.0145, 0.0148, ease(t, 0.05, 1.0) * 0.35 + t * 0.65),
    )
    T = np.linspace(0, 1, K.n(9, 3))
    for sd in K.sides():
        R = []
        for t in T:
            xo, xi, y, z = leg(t)
            d = unit(V(0, -0.0755, 0.0293))
            nn = np.cross(d, X) * -1
            c = V(0, y, z)
            w = 0.0014
            R.append(
                [
                    c + X * xi - nn * 0.0060,
                    c + X * (xi - 0.0002) - nn * w,
                    c + X * (xi + w),
                    c + X * (xo - w),
                    c + X * xo - nn * w,
                    c + X * (xo + 0.001) - nn * 0.0085,
                ]
            )
        K.loops(np.array(R), 'interior_metal', ang=50)
    foot = fillet(
        [
            (-0.0166, -0.1470),
            (0.0166, -0.1470),
            (0.0160, -0.1660),
            (0.0105, -0.1705),
            (-0.0105, -0.1705),
            (-0.0160, -0.1660),
        ],
        [0.001, 0.001, 0.003, 0.004, 0.004, 0.003],
        3,
        True,
    )

    def on(q, h):
        r = np.hypot(q[:, 0], q[:, 1])
        c = RO - TR
        z = TN * np.sqrt(np.maximum(1 - ((r - c) / TR) ** 2, 0.05))
        z = np.where(r < c, np.maximum(z, TN * 0.93), z)
        return np.c_[q, z + 0.0016 + h]

    K.panel(foot, on, 'interior_metal', step=0.006, roll=0.0012, seg=1, thick=0.0035, face=Z)
    K.rbox((0.026, 0.016, 0.006), 0.002, 'plastic_black', (0, -0.0835, -0.0230), 1, fine=True)


def _knobs(K):
    for x, y, txt, ring in KNOBS:
        sd = np.sign(x)
        c = V(x, y, 0)
        h = V(HUB[0], HUB[1], 0)
        d = unit(h - c)
        n = V(-d[1], d[0], 0)
        a, b = h - d * 0.054, c
        out = np.concatenate(
            [
                [(b + (n * np.cos(t) - d * np.sin(t)) * 0.0142)[:2] for t in np.linspace(0, np.pi, K.n(9, 4))],
                [(a - n * 0.0125)[:2], (a + n * 0.0125)[:2]],
            ]
        )
        K.slab(out, -0.034, -0.0185, 'plastic_black', 0.002, 2)  # arm that carries the knob
        m = K.n(40, 10)
        t = np.arange(m) * 2 * np.pi / m
        k = 1 + 0.012 * (np.arange(m) % 2) * (not K.level)
        C = lambda r, z, kn=False: np.stack(
            [x + r * (k if kn else 1) * np.cos(t), y + r * (k if kn else 1) * np.sin(t), np.full(m, z)], 1
        )
        prof = [
            C(0.0140, -0.0186),
            C(0.0150, -0.0180),
            C(0.0152, -0.0150, True),
            C(0.0152, -0.0060, True),
            C(0.0146, -0.0042),
            C(0.0128, -0.0036),
            C(0.0122, -0.0044),
            C(0.0078, -0.0048),
            C(0.0072, -0.0036),
            C(0.0060, -0.0030),
        ]
        K.loops(prof if not K.level else [prof[i] for i in (1, 3, 5)], 'plastic_black', cap1=True, ang=35)
        if K.level:
            continue
        K.lathe(
            [(0.0098, 0.0001), (0.0110, 0.0001)],
            ring,
            30,
            (x, y, -0.00464),
            arc=(-0.9 * np.pi / 2 + 0.35, 1.5 * np.pi - 0.55) if txt != 'MODE' else None,
            solid=False,
            face=Z,
        )
        w = {'MODE': 0.0088, 'ESC': 0.0092, 'PASM': 0.0104, 'PTV': 0.0082}[txt]
        K.text(txt, 0.0024, 'metal_bright', (x, y - 0.0100, -0.0042), width=0.20, lift=0.0002)


def paddles(K):
    """gear paddles turn with the wheel; each its own object so that a pull can be shown (pivot: inner edge, axis along the edge)"""
    out = spline(
        [
            (0.0800, 0.0420),
            (0.0960, 0.0500),
            (0.1130, 0.0545),
            (0.1260, 0.0530),
            (0.1330, 0.0440),
            (0.1370, 0.0200),
            (0.1360, -0.0080),
            (0.1300, -0.0330),
            (0.1180, -0.0450),
            (0.1050, -0.0400),
            (0.0900, -0.0220),
            (0.0800, 0.0000),
        ],
        K.n(34, 10),
        True,
    )
    for sd, name in ((1, 'paddle_right'), (-1, 'paddle_left')):
        with K.name(name):
            q = out * [sd, 1]

            def on(p, h):
                return np.c_[p, -0.0440 + 0.16 * (np.abs(p[:, 0]) - 0.08) - 3.0 * (np.abs(p[:, 0]) - 0.08) ** 2 + h]

            K.panel(q, on, 'interior_metal', step=0.022, roll=0.0016, seg=2, thick=0.0022, face=Z, back=True)
            K.rbox((0.030, 0.018, 0.012), 0.003, 'plastic_black', (sd * 0.078, 0.010, -0.046), 1)
            if not K.level:
                K.text(
                    '+' if sd > 0 else '-',
                    0.010,
                    'plastic_black',
                    (sd * 0.1180, 0.0425, -0.0395),
                    width=0.14,
                    lift=0.0003,
                )


PIVOTS = {
    'paddle_right': dict(point=[0.078, 0.010, -0.046], axis=[0, 1, 0], range=[0, 0.10]),
    'paddle_left': dict(point=[-0.078, 0.010, -0.046], axis=[0, -1, 0], range=[0, 0.10]),
}
