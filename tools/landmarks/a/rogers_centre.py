"""Rogers Centre with the roof closed. Walls, bays and floor lines were measured on the City massing (building 2681, which shows the roof open); y is world height.
Roof from the published figures: 209 m span, crown 86 m above the field, panel 1 fixed in the north, 2 and 3 sliding barrels, 4 the turning quarter dome in the south."""

import os, sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
from common import *

b = Landmark(
    'rogers_centre',
    'Rogers Centre',
    at=(-924.1, 0, 980),
    yaw=0.5,
    footprints=[
        [
            (-1033, 876),
            (-815, 878),
            (-815, 1036),
            (-826, 1036),
            (-855, 1072),
            (-890, 1088),
            (-924, 1090),
            (-958, 1088),
            (-993, 1072),
            (-1022, 1036),
            (-1034, 1036),
        ]
    ],
    osm=[7969701],
    near=420,
    ao=6,
    ground=5.0,
)
b.lods[1] = 1700.0
b.channel('dome', (0, 0, 0), on='neon', show='rogers')
b.channel('sign', '#ff2414', nits=28)
b.channel('gate', '#ffe8cc', nits=14, on='street')

conc = fin(
    'concrete',
    '#b0a797',
    block=(6.8, 1.22),
    stagger=0,
    joint=0.018,
    joint_dark=0.3,
    tone=0.05,
    streaks=0.26,
    grime=0.5,
    macro=0.1,
    macro_size=14,
)
plain = conc(block=(0, 0))
ribbed = conc(block=(3.4, 2.35), joint=0.05, tone=0.07)
louvre = fin('metal_panel', '#8d8c86', rib=0.24, rib_axis=1, rib_shape=1, rib_slope=0.9, streaks=0.25)
dark = fin('metal_dark', '#2b2c2e', rib=0.2, rib_axis=1, rib_shape=1, rib_slope=0.9, streaks=0.0)
grille = louvre(color='#6b6a66')
steel = fin('metal_panel', '#c9cacb', detail=0.4)
blue = fin('metal_panel', '#2f62a6', detail=0.3, streaks=0.0)
big = glazing(
    grid=(1.55, 1.83),
    frame='#a9adb0',
    frame_w=0.03,
    glass='#73868f',
    reflect=0.42,
    room=3,
    room_bays=4,
    room_depth=9,
    lit=1.0,
    lamp='#ffe0b4',
    lamp_nits=0.1,
    blinds=0.0,
    wobble=0.2,
)
gate = big(grid=(1.7, 2.6), lamp_nits=0.3, reflect=0.25)
hotel = glazing(
    grid=(1.62, 3.12),
    mull=(1, 2),
    mull_w=0.07,
    frame='#9aa2a8',
    frame_w=0.035,
    glass='#4c5a66',
    reflect=0.42,
    room=2,
    room_bays=2.5,
    room_depth=6,
    lit=1.0,
    lamp='#ffd9a0',
    lamp_nits=0.16,
    blinds=0.75,
    spandrel_h=0.8,
    spandrel='#26323d',
    spandrel_reflect=0.42,
    wobble=0.3,
)
skin = fin(
    'roof_membrane',
    '#e4e2dc',
    rib=5.05,
    rib_shape=2,
    rib_slope=0.1,
    detail=0.35,
    streaks=0.14,
    macro=0.06,
    macro_size=25,
    rough=0.5,
    flood='dome',
)
facia = skin(rib=0.0, block=(5.05, 30), joint=0.09, joint_dark=0.35, tone=0.03, streaks=0.3)
gutter = fin('metal_panel', '#b9b8b2', detail=0.5, flood='dome')
gravel = fin('roof_gravel', '#8b8880')
letters = sign('sign', '#b3121a')

P3 = lambda x: (
    90 - 44 * np.abs(np.asarray(x, float) / 103.6) ** 2.2
)  # outer curve of the high barrel, then of the lower one
P2 = lambda x: 81.5 - 37.5 * np.minimum(np.abs(np.asarray(x, float)) / 95, 1.0) ** 2.2
S, C = lambda a: np.sin(np.radians(a)), lambda a: np.cos(np.radians(a))  # ring angles: 0 = south, 90 = east


def ringwall(a0, a1, r, y0, y1, f, n=None, r1=None):
    n = n or max(1, round(abs(a1 - a0) / STEP))
    a = np.linspace(a0, a1, n + 1)
    G = [np.c_[q * S(a), np.full(n + 1, y), q * C(a)] for q, y in ((r, y0), (r1 or r, y1))]
    b.patch(
        np.stack(G),
        f,
        uv=np.stack(
            [np.c_[np.radians(a) * 107, np.full(n + 1, v)] for v in (y0, y0 + math.hypot(y1 - y0, (r1 or r) - r))]
        ),
    )


def ringflat(a0, a1, r0, r1, y, f, down=False):
    n = max(1, round(abs(a1 - a0) / STEP))
    a = np.linspace(a0, a1, n + 1)
    q = [np.c_[r * S(a), r * C(a)] for r in (r0, r1)]
    b.cap(Polygon(np.r_[q[0], q[1][::-1]]), y, f, down)


def ringend(a, r0, r1, y0, y1, f, right):  # radial end wall, right = facing increasing angle
    p, q = (r1 * S(a), r1 * C(a)), (r0 * S(a), r0 * C(a))
    p, q = (p, q) if right else (q, p)
    b.quad((p[0], y0, p[1]), (q[0], y0, q[1]), (q[0], y1, q[1]), (p[0], y1, p[1]), f)


def pier(a0, a1, r0, r1, y0, y1, f):
    ringwall(a0, a1, r1, y0, y1, f)
    ringflat(a0, a1, r0, r1, y1, f)
    ringend(a0, r0, r1, y0, y1, f, False)
    ringend(a1, r0, r1, y0, y1, f, True)


BAYS = [(-47.6, -26), (-10.7, 10.7), (26, 47.6)]
PIERS = [(-26, -10.7), (10.7, 26)]
CORNER = [(-58.2, -47.6), (47.6, 58.2)]
Z = [58.5, 46, 33.3, 19.7, 5.7, -8, -21.8, -35.5, -49.6, -63, -77.5, -90.5, -103]


def south(lod):
    """The round south wall: glazed bays between stair towers, a band of louvres and the smooth crown that carries the name."""
    if lod:
        ringwall(
            -57,
            57,
            106.5,
            8,
            25.6,
            conc(
                kind='windows',
                grid=(13.4, 17.6),
                win=(9.4, 15.3),
                sill=2.0,
                mull=(4, 6),
                frame='#a9adb0',
                glass='#73868f',
                reflect=0.42,
                room=3,
                lamp_nits=0.1,
                lit=0.8,
            ),
        )
        ringwall(-57, 57, 106.2, 0, 8, dark)
        ringwall(-57, 57, 106.4, 25.6, 38.3, ribbed)
        ringflat(-57, 57, 96, 106.4, 38.3, gravel)
        for q in PIERS + CORNER:
            pier(*q, 104, 109.4 if q in PIERS else 114.5, -2, 25.6, conc)
        return
    for a0, a1 in BAYS:
        ringwall(a0, a1, 103.2, -2, 8, gate)
        ringflat(a0, a1, 103.2, 106.6, 8, plain, down=True)
        ringwall(a0, a1, 106.6, 8, 10.3, conc)
        ringflat(a0, a1, 104.9, 106.6, 10.3, plain)
        ringwall(a0, a1, 104.9, 10.3, 25.6, big)
        d = (a1 - a0) / 3
        for k in range(1, 3):
            pier(a0 + d * k - 0.35, a0 + d * k + 0.35, 104.8, 106.7, 8, 25.6, plain)
            pier(a0 + d * k - 0.5, a0 + d * k + 0.5, 103, 106.6, -2, 8, plain)
    for q in PIERS + CORNER:
        r = 109.4 if q in PIERS else 114.5
        pier(*q, 103.0, r, -2, 25.6, conc)
        side = -1 if abs(q[0]) > abs(q[1]) else 1
        for y in (11.2, 15.2, 19.2, 23.1):  # slit windows on the side away from the axis
            a0, a1 = sorted((side * max(map(abs, q)), side * (max(map(abs, q)) - 5.6)))
            ringwall(
                a0 - 0.05 * (side < 0),
                a1 + 0.05 * (side > 0),
                r + 0.04,
                y - 0.55,
                y + 0.55,
                big(grid=(3.4, 0), room=1, lamp_nits=0.2),
            )
    ringflat(-57, 57, 104.6, 106.9, 25.6, plain, down=True)
    ringwall(-57, 57, 106.9, 25.6, 28.5, conc)
    ringflat(-57, 57, 105.6, 106.9, 28.5, plain)
    ringwall(-57, 57, 105.6, 28.5, 33.2, ribbed)
    ringflat(-57, 57, 105.6, 107.2, 33.2, plain, down=True)
    ringwall(-57, 57, 107.2, 33.2, 38.3, conc(block=(6.8, 5.1)))
    ringflat(-57, 57, 104.4, 107.2, 38.3, plain)
    ringwall(57, -57, 104.4, 37.5, 38.3, plain)
    ringflat(-57, 57, 96, 104.4, 37.5, gravel)
    for a in np.arange(-54, 55, 3.6):
        pier(a - 0.16, a + 0.16, 105.5, 106.8, 28.5, 33.2, plain)
    for i, a in enumerate(np.arange(-52.2, 54, 3.6)):
        if i % 3 != 1:
            ringwall(a - 0.95, a + 0.95, 105.64, 29.2 + i % 2 * 2.0, 30.7 + i % 2 * 2.0, grille)
    for a in np.arange(-54, 55, 6.0):
        pier(a - 0.22, a + 0.22, 105.6, 106.8, 38.3, 39.2, dark)  # floodlights on the parapet


def canopy(a0, a1):
    """Blue space frames over the gates of one bay."""
    d = (a1 - a0) / 3
    for k in range(3):
        t = np.linspace(a0 + d * k + 1, a0 + d * (k + 1) - 1, 9)
        up = [(105.6 * S(a), 7.9, 105.6 * C(a)) for a in t]
        lo = [(110.3 * S(a), 5.9, 110.3 * C(a)) for a in (t[1:] + t[:-1]) / 2]
        hi = [(109.7 * S(a), 7.2, 109.7 * C(a)) for a in t]
        for q in (up, lo, hi):
            b.tube(q, 0.07, blue, 5)
        for i in range(8):
            b.tube([up[i], lo[i], up[i + 1]], 0.05, blue, 4)
            b.tube([hi[i], lo[i], hi[i + 1]], 0.05, blue, 4)
            b.tube([up[i], hi[i]], 0.05, blue, 4)


def names():
    """The name, twice on the ring (bent round the wall) and once on each side."""
    for a in (-35, 31):
        name = b.capture(
            lambda: b.text(
                'ROGERS  CENTRE',
                letters,
                size=3.1,
                depth=0.35,
                font='Archivo',
                weight=800,
                side=dark(rib=0.0, color='#5a0d10'),
            )
        )
        P, N, UV, T, F, K = name
        w = np.radians(a) + P[:, 0] / 107.4
        r = 107.4 + P[:, 2]
        Q = np.c_[r * np.sin(w), 34.2 + P[:, 1], r * np.cos(w)]
        M = np.c_[N[:, 0] * np.cos(w) + N[:, 2] * np.sin(w), N[:, 1], N[:, 2] * np.cos(w) - N[:, 0] * np.sin(w)]
        b.paste([Q, M, UV, T, F, K])  # bent round the wall
    for s in (-1, 1):
        with b.at(110.02 * s, 42.35, -14.6, yaw=90 * s):
            b.text(
                'ROGERS  CENTRE',
                letters,
                size=2.9,
                depth=0.4,
                font='Archivo',
                weight=800,
                side=dark(rib=0.0, color='#5a0d10'),
            )
        b.box((88 * s, 13.6, -103.25), (106 * s, 15.9, -103), sign('gate', '#e6e6e2'))
        with b.at(97 * s, 14.05, -103.27, yaw=180):
            b.text('ROGERS  CENTRE', letters, size=1.35, depth=0.12, font='Archivo', weight=800)


ROWS = [(9.4, 16.8, 'glass'), (18.3, 25.6, 'glass'), (28.6, 32, 'louvre'), (33.3, 36.7, 'louvre'), (38.2, 41.1, 'open')]


def side(s, lod):
    """East (s = 1) or west (s = -1) wall: a concrete frame of 13.6 m bays, tall glass below, louvres above."""
    x = 109.5 * s
    L = 161.5
    order = (lambda z0, z1: ((x, z0), (x, z1))) if s > 0 else (lambda z0, z1: ((x, z1), (x, z0)))
    if lod:
        b.wall(
            *order(58.5, -103),
            -4,
            46,
            conc(
                kind='windows',
                grid=(13.46, 9.1),
                win=(11.2, 6.9),
                sill=0.5,
                off=0.0,
                mull=(7, 4),
                frame='#a9adb0',
                glass='#73868f',
                reflect=0.4,
                room=3,
                lamp_nits=0.07,
                lit=0.8,
            ),
        )
        return
    ops = []
    for i in range(1, 12):
        z0, z1 = Z[i], Z[i + 1]
        w = z0 - z1 - 1.5
        u = (58.5 - z0 if s > 0 else z1 + 103) + 0.75
        north = z0 < -48
        for y0, y1, kind in ROWS:
            if north and y1 < 26:
                y0, y1 = (14.2, 19.1) if y1 < 17 else (20.7, 25.6)
            if i == 11 and kind == 'open':
                continue
            g = big if kind == 'glass' else (louvre if (i * 7 + int(y0)) % 5 else grille) if kind == 'louvre' else dark
            ops.append(Opening(u, y0, w, y1 - y0, depth=0.95 if kind == 'glass' else 0.7, glass=g, reveal=plain))
            if kind == 'louvre' and (i + int(y0)) % 2:
                q = 0.35 + 0.3 * ((i * 5) % 3) / 2
                ops_box.append((s, z0 - 0.75 - w * q, z0 - 0.75 - w * (q + 0.27), y0 + 0.7, y1 - 0.6))
    b.wall(*order(58.5, -103), -4, 46, conc, ops)
    for z in Z[1:-1]:
        b.box(
            (x, 8.4, z - 0.55), (x + 0.45 * s, 41.6, z + 0.55), plain
        )  # columns and floor beams stand proud of the wall
    for y0, y1 in ((8.2, 9.3), (16.9, 18.2), (25.8, 28.4), (41.6, 46)):
        b.box((x, y0, -103), (x + 0.5 * s, y1, 58.5), conc)
    for i in (2, 3):  # plant boxes hung below the parapet, with chamfered undersides
        z1, z0 = Z[i] - 0.9, Z[i + 1] + 0.9
        q = [(0, 34.5), (3.1, 37.2), (3.1, 43.6), (0, 43.9)]
        for (o0, y0), (o1, y1) in zip(q, q[1:]):
            b.quad(
                *[
                    (x + o * s, y, z)
                    for o, y, z in (
                        (o0, y0, z1 if s > 0 else z0),
                        (o0, y0, z0 if s > 0 else z1),
                        (o1, y1, z0 if s > 0 else z1),
                        (o1, y1, z1 if s > 0 else z0),
                    )
                ],
                louvre,
            )
        for z in (z0, z1):
            b.poly([(x + o * s, y, z) for o, y in q], steel, up=(0, 0, z - (z0 + z1) / 2))
    for z0, z1 in ((56, 34), (32, 20)):
        b.box((x + 0.1 * s, 3, z0), (x + 6.5 * s, 3.45, z1), plain)
        [b.tube([(x + 6.2 * s, 3, z), (x + 6.2 * s, 7.4, z)], 0.09, blue, 6) for z in np.linspace(z0 - 1, z1 + 1, 6)]
        b.quad(
            *(
                [(x + 6.8 * s, 7.2, z0), (x + 6.8 * s, 7.2, z1), (x + 0.2 * s, 8.3, z1), (x + 0.2 * s, 8.3, z0)]
                if s > 0
                else [(x + 6.8 * s, 7.2, z1), (x + 6.8 * s, 7.2, z0), (x + 0.2 * s, 8.3, z0), (x + 0.2 * s, 8.3, z1)]
            ),
            blue(rib=0.8, rib_shape=2, rib_slope=0.4),
        )


ops_box = []


def figure(scale, lean, arms, hat=False):
    """A gold-painted cartoon spectator from the waist up."""

    def ball(p, r):
        a = np.linspace(-90, 90, 6)
        b.lathe(
            [(max(0.0, math.cos(rad(t))) * r[0], p[1] + r[1] * math.sin(rad(t))) for t in a],
            gold,
            8,
            cx=p[0],
            cz=p[2],
            crease=70,
        )

    with b.at(
        scale=scale,
        R=mat4(yaw=lean * 20)[:3, :3]
        @ np.array([[math.cos(lean), -math.sin(lean), 0], [math.sin(lean), math.cos(lean), 0], [0, 0, 1.0]]),
    ):
        ball((0, 0.55, 0), (0.42, 0.75))
        ball((0, 1.05, 0.05), (0.5, 0.4))
        ball((0, 1.72, 0.18), (0.24, 0.31))
        if hat:
            b.lathe([(0.42, 1.86), (0.26, 1.9), (0.22, 2.1), (0, 2.14)], gold, 9, cz=0.18)
        for s, a in zip((-1, 1), arms):
            e = (s * (0.62 + 0.25 * math.cos(a)), 1.2 + 0.5 * math.sin(a), 0.35)
            h = (e[0] + s * 0.28 * math.cos(a * 1.6), e[1] + 0.5 * math.sin(a * 1.6), 0.78)
            b.sweep(
                [(s * 0.4, 1.25, 0), e, h],
                [(-0.11, -0.11), (0.11, -0.11), (0.11, 0.11), (-0.11, 0.11)],
                gold,
                crease=80,
            )
            ball(h, (0.15, 0.17))


gold = fin('steel', '#a98238', metal=0.55, rough=0.42, detail=1.1, grime=0.8)


def corner(s, lod):
    """North-east (s = 1) or north-west corner: a leaning concrete wedge with two balconies of gold spectators."""
    X = lambda x: s * x
    z = -103.0
    q = [(109.5, -4), (109.5, 46), (97, 46), (80.5, 12.5), (80.5, -4)]
    face = lambda q, z, f, n=-1: b.poly([(X(x), y, z) for x, y in q], f, up=(0, 0, n))
    if lod:
        face(q, z, conc)
        face([(97, 46), (80.5, 12.5), (80.5, -4), (97, -4)], z + 4, conc, 1)
        b.quad((X(97), 46, z), (X(80.5), 12.5, z), (X(80.5), 12.5, z + 8), (X(97), 46, z + 8), conc)
        return
    cut = lambda y: 80.5 + (y - 12.5) * 16.5 / 33.5  # the leaning edge
    face([(109.5, 36), (109.5, 46), (97, 46), (cut(36), 36)], z - 2.2, conc(block=(0, 2.4)))
    b.poly(
        [(X(109.5), 36, z - 2.2), (X(cut(36)), 36, z - 2.2), (X(cut(36)), 36, z + 0.5), (X(109.5), 36, z + 0.5)],
        plain,
        up=(0, -1, 0),
    )
    b.quad(
        *[
            (X(x), y, zz)
            for x, y, zz in ((cut(36), 36, z - 2.2), (97, 46, z - 2.2), (97, 46, z + 8), (cut(36), 36, z + 8))
        ],
        conc,
    )
    b.poly([(X(109.5), 46, z - 2.2), (X(97), 46, z - 2.2), (X(97), 46, z), (X(109.5), 46, z)], plain, up=(0, 1, 0))
    b.poly([(X(109.5), 36, z - 2.2), (X(109.5), 46, z - 2.2), (X(109.5), 46, z), (X(109.5), 36, z)], conc, up=(s, 0, 0))
    face([(107.6, 25.2), (107.6, 36), (cut(36), 36), (cut(25.2), 25.2)], z + 2.4, plain)
    face([(109.5, 25.2), (109.5, 36), (107.6, 36), (107.6, 25.2)], z, conc)
    b.box((X(107.6), 25.2, z), (X(107.7), 36, z + 2.4), plain)
    for y0, y1, x0, x1, d in ((30.2, 31.6, cut(31) + 2.2, 106.2, 2.6), (25.2, 26.9, cut(26) + 1.2, 107.4, 3.1)):
        b.box((X(x0), y0, z - d), (X(x1), y1, z + 2.4), conc(block=(0, 0)))
    face([(109.5, 25.2), (cut(25.2), 25.2), (cut(24.6), 24.6), (109.5, 24.6)], z, conc)
    face([(109.5, 24.6), (107.2, 24.6), (107.2, 19.4), (109.5, 19.4)], z, conc)
    face(
        [(107.2, 24.6), (cut(24.6) + 1.4, 24.6), (cut(19.4) + 1.4, 19.4), (107.2, 19.4)],
        z + 0.35,
        big(grid=(1.6, 1.75), lamp_nits=0.35),
    )
    face([(cut(24.6) + 1.4, 24.6), (cut(24.6), 24.6), (cut(19.4), 19.4), (cut(19.4) + 1.4, 19.4)], z, conc)
    face([(109.5, 19.4), (cut(19.4), 19.4), (cut(12.5), 12.5), (109.5, 12.5)], z, conc)
    b.quad(
        *[(X(x), y, zz) for x, y, zz in ((80.5, 12.5, z), (cut(36), 36, z), (cut(36), 36, z + 8), (80.5, 12.5, z + 8))],
        conc,
    )
    rng = np.random.default_rng(5 if s > 0 else 9)
    for y, zz, xs in ((31.3, z - 1.6, (97.5, 100.0, 102.4, 104.4)), (26.7, z - 2.1, (90.4, 93.4, 96.6, 99.6, 102.8))):
        for i, x in enumerate(xs):
            with b.at(X(x), y, zz, yaw=180):
                figure(2.05, rng.uniform(-0.35, 0.35), rng.uniform(-0.9, 1.4, 2), hat=i % 3 == 1)


HOTEL = [
    (-64.8, -96.5),
    (-51.9, -104.0),
    (-50.0, -100.6),
    (-36.6, -106.3),
    (-35.1, -103.1),
    (-21.9, -106.9),
    (-7.8, -109.0),
    (0.0, -109.2),
]
HOTEL = HOTEL + [(-x, z) for x, z in HOTEL[-2::-1]]
WING = [(-83.7, -100.7), (-83.2, -90.4), (-68.7, -101.6), (-64.8, -96.5), (-59, -88), (-83, -76)]


def north(lod):
    """The hotel: staggered bays of blue glass on a podium above the railway."""
    f = hotel if lod < 2 else hotel(lit=0.9)
    h = HOTEL + [(59, -88), (-59, -88)]
    b.prism(h, 12.5, 51.5, f, top=gravel, crease=5)
    b.prism(offset(h, 0.25), 51.1, 52.3, steel, top=steel)
    w = [WING, [(-x, z) for x, z in WING]]
    for q in w:
        b.prism(q, 12.5, 39, f, top=gravel, crease=5)
    b.prism(
        [
            (-109.5, -103),
            (-64, -104.5),
            (-22, -108),
            (22, -108),
            (64, -104.5),
            (109.5, -103),
            (109.5, -80),
            (-109.5, -80),
        ],
        -4,
        12.5,
        conc(rib=0.0),
        top=fin('paver', '#8f8a80'),
    )
    b.prism([(-98, -99), (98, -99), (98, -50), (-98, -50)], 12.5, 39.0, f, top=gravel)


STEP = 1.8


def roof(lod):
    N = (72, 40, 20)[lod]
    x = np.linspace(-103.6, 103.6, N + 1)
    L3 = np.r_[0, np.cumsum(np.hypot(np.diff(x), np.diff(P3(x))))]
    X2 = np.linspace(-95, 95, N + 1)
    L2 = np.r_[0, np.cumsum(np.hypot(np.diff(X2), np.diff(P2(X2))))]

    def barrel(x, y, L, z0, z1, f):
        b.patch(
            np.stack([np.c_[x, y, np.full(N + 1, z1)], np.c_[x, y, np.full(N + 1, z0)]]),
            f,
            uv=np.stack([np.c_[L, np.full(N + 1, 0.0)], np.c_[L, np.full(N + 1, z1 - z0)]]),
        )  # seen from above and south: x right, up = north

    barrel(x, P3(x), L3, 2, 58, skin)
    barrel(X2, P2(X2), L2, -54, 4, skin)

    def step(x, hi, lo, z, f, L, south=True):
        v = np.maximum(hi - lo, 0.02)
        G = np.stack([np.c_[x, lo, np.full(len(x), z)], np.c_[x, hi, np.full(len(x), z)]])
        uv = np.stack([np.c_[L, 0 * L], np.c_[L, v]])
        b.patch(G if south else G[:, ::-1], f, uv=uv if south else uv[:, ::-1])

    edge = lambda x: 76 - 37.5 * (np.abs(x) / 83.5) ** 2.05  # where the quarter dome meets the arch
    mid = np.maximum(P3(x) - 11.5, np.maximum(edge(x), 38.0))
    step(x, P3(x), mid, 58, facia, L3)
    lo = np.maximum(edge(x) - 0.6, 37.5)
    step(x, mid, np.minimum(lo, mid), 55.4, facia(color='#c2c0ba'), L3)
    step(x, P3(x), np.minimum(P2(np.clip(x, -95, 95)), P3(x)) - 0.5, 2, facia, L3, False)
    G = np.stack([np.c_[x, mid, np.full(N + 1, 55.4)], np.c_[x, mid, np.full(N + 1, 58.0)]])
    b.patch(G, gutter, uv=np.stack([np.c_[L3, 0 * L3], np.c_[L3, 0 * L3 + 2.6]]))
    if lod == 0:
        b.sweep(
            np.c_[x, P3(x), np.full(N + 1, 58.0)],
            [(-0.1, -0.5), (0.35, -0.5), (0.35, 0.45), (-0.1, 0.45)],
            gutter,
            crease=40,
        )
        b.sweep(
            np.c_[x[8:-8], mid[8:-8], np.full(N - 15, 58.0)],
            [(-0.2, -0.4), (0.3, -0.4), (0.3, 0.5), (-0.2, 0.5)],
            gutter,
            crease=40,
        )
    M, V = (56, 32, 16)[lod], (14, 8, 4)[lod]
    t = np.linspace(0, 1, V + 1)[:, None]  # quarter dome: seams run from the ring to one point under the arch

    def quarter(r, zc, y0, top, k, f):
        a0 = math.degrees(math.acos(zc / r))
        a = np.linspace(-a0, a0, M + 1)
        B = np.stack([r * S(a), r * C(a)], 1)
        w = 1 - (1 - t) ** 1.0
        h = top - (top - y0) * (1 - t) ** 2.05
        X = B[None, :, 0] * (1 - w)
        Zz = B[None, :, 1] * (1 - w) + zc * w
        G = np.stack([X, np.tile(h, (1, M + 1)), Zz * k], 2)
        u = np.radians(a) * 100
        ar = np.r_[0, np.cumsum(np.hypot(np.diff(h[:, 0]), np.diff(w[:, 0]) * r * 0.8))]
        uv = np.stack([np.tile(u, (V + 1, 1)), np.tile(ar[:, None], (1, M + 1))], 2)
        b.patch(G if k > 0 else G[:, ::-1], f, uv=uv if k > 0 else uv[:, ::-1])

    quarter(100.5, 55.3, 38.4, 76, 1, skin)
    quarter(99.0, 53, 40.5, 70.5, -1, skin)
    step(X2, P2(X2), np.maximum(70 - 30 * (np.abs(X2) / 83) ** 2, 40.0), -54, facia, L2, False)
    for s in (-1, 1):  # rail beams on the side walls
        b.box((s * 100.5, 40, -103), (s * 109.5, 46, 58.5), plain, faces='xXzZY', top=gravel)
        b.box((s * 103, 46, -103), (s * 104.2, 46.7, 58.5), steel) if lod < 2 else None
        b.wall((88 * s, 58.5) if s > 0 else (-109.5, 58.5), (109.5 * s, 58.5) if s > 0 else (-88, 58.5), -2, 46, conc)
        b.cap(Polygon([(s * 100.5, 58.5), (s * 80, 58.5), (s * 100.5, 0)]), 40, gravel)


for lod in (0, 1, 2):
    STEP = (1.8, 5.0, 10.0)[lod]
    k = dict(refine=2.2 if lod == 0 else False)
    with b.part('walls', lod, **k):
        south(lod)
        [side(s, lod) for s in (-1, 1)]
        [corner(s, lod) for s in (-1, 1)]
        north(lod)
    with b.part('roof', lod, ao=12, **k):
        roof(lod)
with b.part('fittings', 0, refine=False):
    [canopy(*q) for q in BAYS]
    for s, z0, z1, y0, y1 in ops_box:
        b.box((s * 108.7, y0, z1), (s * 109.05, y1, z0), grille)

with b.part('names', 0, refine=False, bake=False):
    names()

ring_ = [
    (r * S(a), r * C(a))
    for a0, a1, r in sorted(
        [(*q, 103.0) for q in BAYS] + [(*q, 109.4) for q in PIERS] + [(*q, 114.5) for q in CORNER], reverse=True
    )
    for a in np.linspace(a1, a0, 5)
]  # stand-in for the height clipmap: the gates stay open under the floor above
b.solid(
    [(-109.5, 58.5), (-109.5, -103), (-64, -104.5), (0, -109), (64, -104.5), (109.5, -103), (109.5, 58.5)] + ring_,
    38,
    conc,
)
with b.part('hf', 2, surface='landmark_hf', refine=False, bake=False):
    roof(2)
b.solid([(-64, -104.5), (0, -109), (64, -104.5), (59, -88), (-59, -88)], 51.5, hotel)

for a in np.arange(-54, 55, 6.0):
    b.flood(
        (104.5 * S(a), 40, 104.5 * C(a)), (-0.55 * S(a), 1, -0.55 * C(a)), 6000, 110, 25, 60
    )  # colour wash on the dome and the arch
for a in (-50, -30, -10, 10, 30, 50):
    b.flood((135 * S(a), 78, 135 * C(a)), (-S(a), -0.15, -C(a)), 95000, 220, 40, 75)
for a in np.arange(130, 231, 10.0):
    b.flood((101 * S(a), 53, 101 * C(a)), (-0.6 * S(a), 1, -0.6 * C(a)), 9000, 90, 25, 60)
for a in np.arange(-44, 45, 7.0):
    b.flood((111 * S(a), 7, 111 * C(a)), (0, -1, 0), 500, 9, 50, 80)
b.collide(
    [(-109.5, -103), (-64, -104.5), (0, -109), (64, -104.5), (109.5, -103), (109.5, 58.5), (88, 58.5)]
    + [
        (r * S(a), r * C(a))
        for a, r in (
            (52, 114),
            (47, 114),
            (26, 109),
            (10.7, 109),
            (0, 103.5),
            (-10.7, 109),
            (-26, 109),
            (-47, 114),
            (-52, 114),
        )
    ]
    + [(-88, 58.5), (-109.5, 58.5)],
    -4,
    40,
)
b.save()
