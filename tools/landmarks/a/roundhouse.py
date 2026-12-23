"""John Street Roundhouse (1931) and its park: the brick crescent with 32 black doors round the turntable, the concrete coaling tower, a steam locomotive, the water tank and the small wooden railway buildings.
World coordinates; t = degrees clockwise from grid north round the turntable centre. Outline from OpenStreetMap, roof levels from the City massing (building 3001)."""

import os, sys

sys.path[:0] = [os.path.join(os.path.dirname(__file__), '..'), os.path.dirname(__file__)]
from common import *
from towers import *

CX, CZ = -692.0, 1108.5
T0, DT, N = 91.0, 6.65, 32
S, C = lambda t: math.sin(rad(t)), lambda t: math.cos(rad(t))
P = lambda t, r: (CX + r * S(t), CZ - r * C(t))
TS = [T0 + DT * i for i in range(N + 1)]
OUTR = lambda t: 78.0 - 0.025 * (t - 277)
WEST = [
    (-752.2, 1151.9),
    (-759.1, 1153.1),
    (-769.2, 1154.7),
    (-786.8, 1137.0),
    (-795.8, 1105.2),
    (-770.6, 1099.3),
]  # longer stalls on the west side
OUTER = [P(t, 74.0) for t in TS[:22]] + WEST + [P(t, OUTR(t)) for t in TS[28:]]  # runs clockwise
HOIST = [(-739.6, 1061.6), (-732.5, 1070.5), (-735.5, 1072.9), (-742.6, 1064.0)]
FL, RT, MT = 5.95, 13.1, 16.1  # floor, main roof, clerestory roof
b = Landmark(
    'roundhouse',
    'John Street Roundhouse',
    osm=[24008403, 1086987729, 1343024798, 183625682, 183625683, 183438655, 183438658, 1364420922],
    near=330,
    ao=6,
    ground=5.6,
    footprints=[
        OUTER + [P(330, 40), P(30, 40), P(60, 40)],
        [(-746, 1050), (-722, 1050), (-722, 1077), (-746, 1077)],
        [(-615, 1050), (-586, 1050), (-586, 1091), (-615, 1091)],
        [(-616, 1129), (-603, 1129), (-603, 1141), (-616, 1141)],
    ],
)
b.lods[1] = 1100.0
b.channel('sign', '#fff3dc', nits=22)
b.channel('flood', '#ffd2a0', on='street')
b.channel('lamp', '#ffcf96', nits=2600, on='street')
b.channel('head', '#ffe9b8', nits=140, on='street')

brick = fin('brick_red', '#7f4536', streaks=0.3, grime=0.6)
conc = fin('concrete', '#ab987b', block=(0, 1.25), joint=0.012, joint_dark=0.1, streaks=0.4, macro=0.12)
band = fin('concrete', '#b0a898', streaks=0.45, grime=0.7)
black = fin('wood_painted', '#1b1b1d', rib=0.14, rib_shape=1, rib_slope=0.25, rough=0.5, streaks=0.12)
paint = fin('metal_dark', '#17171a', rough=0.42, sheen=0.08, streaks=0.1)
plank = fin('wood', '#8d8474', block=(30, 0.22), joint=0.02, joint_dark=0.6, tone=0.12, streaks=0.0)
roof = fin('roof_membrane', '#4d4c4a', block=(3, 60), joint=0.04, joint_dark=0.2)
deck = fin('roof_gravel', '#6f6b64')
steel = fin('steel', '#8f8f8c', rough=0.35)
shingle = fin('roof_shingle', '#55585c')
white = fin('metal_panel', '#d8d6cf', detail=0.2, streaks=0.05)
gravel = fin('gravel', '#8b8374', streaks=0.0)
maroon = fin('wood_painted', '#5a1f22', streaks=0.1)
cream = fin('wood_painted', '#cfc6a6', streaks=0.1)
teal = fin('wood_painted', '#3f5a5b', rib=0.16, rib_axis=1, rib_shape=1, rib_slope=0.4)
stave = fin('wood', '#5f3b2b', rib=0.2, rib_slope=0.35, streaks=0.35)
g = dict(
    frame='#1a201e',
    glass='#7d8b89',
    reflect=0.24,
    mull_w=0.035,
    room=3,
    room_bays=5,
    room_depth=12,
    storey=6.4,
    lit=1.0,
    lamp='#ffd6a0',
    lamp_nits=0.3,
    wobble=0.5,
)
sash = glazing(grid=(0.52, 0.61), frame_w=0.02, **g)
clere = glazing(grid=(0.95, 1.29), frame_w=0.035, **(g | dict(glass='#a7b0ac', lamp_nits=0.2)))
small = glazing(
    grid=(0.47, 0.75),
    frame='#5a1f22',
    frame_w=0.03,
    glass='#aeb9b6',
    reflect=0.2,
    room=4,
    lamp='#ffd6a0',
    lamp_nits=0.25,
)


def front(p, q, lod, share=0.72, bay=8.6, up=()):
    """Brick wall between piers with one large steel window per bay, concrete lintel band and coping. up = bays that rise in front of the clerestory."""
    L = math.dist(p, q)
    n = max(1, round(L / bay))
    s = L / n
    d = (A3(q) - p) / L
    m = np.array([-d[1], d[0]])
    at = lambda u, o=0.0: tuple(A3(p) + d * u + m * o)
    w = s * share
    top = [17.05 if i in up else RT + 0.55 for i in range(n)]
    slab = lambda u0, u1, o0, o1: [at(u0, o0), at(u1, o0), at(u1, o1), at(u0, o1)]
    if lod:
        for i in range(n):
            skin(
                b,
                [at(s * i), at(s * i + s)],
                0,
                top[i],
                windows(
                    brick, grid=(s, 20), win=(w, 4.7), sill=6.9, **(g | dict(mull=(3, 2), frame_w=0.1, mull_w=0.1))
                ),
                closed=False,
            )
        return
    kw = dict(glass=sash, frame=paint, frame_w=0.08, mull_w=0.09)
    for i in range(n):
        ops = [Opening((s - w) / 2, 6.9, w, 4.7, depth=0.32, mull=(max(2, round(w / 2)), 2), sill=band, **kw)] + (
            [Opening((s - w) / 2, 13.5, w, 2.5, depth=0.3, mull=(2, 1), **kw)] if i in up else []
        )
        b.wall(at(s * i), at(s * i + s), 0, top[i], brick, ops)
        b.prism(slab(s * i, s * i + s, 0, 0.07), 11.6, 12.1, band, top=band, bottom=band)
        b.prism(slab(s * i, s * i + s, -0.35, 0.1), top[i], top[i] + 0.13, band, top=band, bottom=band)
        b.prism(slab(s * i, s * i + s, -0.33, -0.02), RT, top[i], brick)
    for i in range(n + 1):
        u = min(max(s * i, 0.45), L - 0.45)
        b.prism(
            slab(u - 0.45, u + 0.45, -0.05, 0.22), 0, max(top[max(0, i - 1)], top[min(i, n - 1)]) - 0.1, brick, top=band
        )


def crescent(lod):
    k = 1 if lod == 0 else 2
    idx = list(range(0, N + 1, k))
    doors = black(block=(1.75, 9.0), joint=0.04, joint_dark=0.8)
    lit = glazing(grid=(0.44, 0.62), frame_w=0.02, **(g | dict(lamp_nits=0.4)))
    arc_ = lambda r: [P(TS[i], r) for i in idx]
    for i in range(0, N, k):  # doors towards the turntable, every third one glazed
        p, q = P(TS[i], 37), P(TS[i + k], 37)
        z = i % 3 == 0
        b.wall(
            p,
            q,
            4.6,
            RT + 0.5,
            black,
            [
                Opening(
                    0.4,
                    FL,
                    math.dist(p, q) - 0.8,
                    4.95,
                    depth=0.38,
                    glass=lit if z else doors,
                    frame=paint,
                    frame_w=0.1,
                    mull=(4 if z else 2, 1),
                    mull_w=0.1,
                    reveal=paint,
                )
            ]
            if lod == 0
            else [],
        )
    skin(b, arc_(36.72), 12.35, RT + 0.62, paint, closed=False)
    b.cap(Polygon(arc_(36.72) + arc_(37.6)[::-1]), RT + 0.62, paint)
    b.cap(Polygon(arc_(36.72) + arc_(37.02)[::-1]), 12.35, paint, down=True)
    for p, q in zip(OUTER, OUTER[1:]):
        front(q, p, lod)
    front(P(TS[-1], 37), P(TS[-1], OUTR(TS[-1])), lod, 0.74, 5.0, up=(2, 3, 4))
    front(P(T0, 74), P(T0, 37), lod, 0.74, 5.0, up=(2, 3, 4))
    b.cap(Polygon(arc_(37.0) + OUTER[::-1]).difference(Polygon(arc_(49.5) + arc_(61.5)[::-1])), RT, roof)
    b.cap(Polygon(arc_(49.1) + arc_(61.9)[::-1]), MT + 0.32, roof)
    for r, s in ((49.5, 1), (61.5, -1)):  # clerestory with its eaves
        q, e = arc_(r)[::s], arc_(r - 0.4 * s)[::s]
        skin(b, q, RT, RT + 0.42, paint, closed=False)
        skin(b, q, RT + 0.42, MT, clere, closed=False, v0=RT + 0.42)
        skin(b, e, MT, MT + 0.32, paint, closed=False)
        b.cap(Polygon(q + e[::-1]), MT, paint, down=True)
        if lod == 0:
            [
                b.prism(
                    [
                        P(t - 0.16, r - s * 0.1),
                        P(t + 0.16, r - s * 0.1),
                        P(t + 0.16, r + s * 0.05),
                        P(t - 0.16, r + s * 0.05),
                    ],
                    RT,
                    MT,
                    paint,
                )
                for t in TS
            ]


def numbers():
    f = white(streaks=0.0)
    for i in range(N):
        t = TS[i] + DT / 2
        x, z = P(t, 36.92)
        with b.at(x, 11.28, z, yaw=-t):
            b.text(str(i + 1), f, size=0.5, depth=0.03, font='LibreFranklin', weight=600)


# ------------------------------------------------------------------------------------------------ rolling stock: x
# forward, rail top at y 0
RX = np.array([[0, 1, 0], [-1, 0, 0], [0, 0, 1.0]])
RZ = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0.0]])  # lay a turned part along x or z


def drum(x0, x1, y, z, prof, f, seg=16):
    """Turned part along x, prof = [(radius, share of the length)]."""
    with b.at(x0, y, z, R=RX):
        b.lathe([(r, u * (x1 - x0)) for r, u in prof], f, seg)


def wheel(x, r, f, w=0.14, seg=16):
    q = [
        (r, -w * 0.2),
        (r, w * 0.5),
        (r * 0.84, w * 0.5),
        (r * 0.8, w * 0.15),
        (r * 0.3, w * 0.15),
        (r * 0.26, w * 0.7),
        (0, w * 0.7),
    ]
    for s in (-1, 1):
        with b.at(x, r, s * 0.8, R=RZ):
            b.lathe(q if s > 0 else [(a, -y) for a, y in q[::-1]], f, seg)


def body(x0, x1, y, w, h, r, f, n=4):
    """Box with rounded upper edges."""
    b.sweep(
        [(x0, y, 0), (x1, y, 0)],
        [(w / 2 - r + r * math.cos(a), h - r + r * math.sin(a)) for a in np.linspace(0, math.pi / 2, n + 1)]
        + [(-w / 2 + r - r * math.cos(a), h - r + r * math.sin(a)) for a in np.linspace(math.pi / 2, 0, n + 1)]
        + [(-w / 2, 0), (w / 2, 0)],
        f,
        crease=30,
    )


def plate(q, f):
    b.quad(*q, f)
    b.quad(*q[::-1], f)


def side(s):
    return 0 if s > 0 else 180


def steam():
    """A 4-8-4 of the 1940s with its tender, 29 m long."""
    k = paint
    drum(-13.4, -4.2, 3.15, 0, [(1.2, 0), (1.2, 0.16), (1.1, 0.8), (1.04, 1.0)], k, 20)
    drum(
        -4.2,
        -1.65,
        3.15,
        0,
        [(1.1, 0), (1.1, 0.96), (1.02, 1.0), (0.86, 1.0), (0.8, 1.05), (0.3, 1.09), (0, 1.09)],
        k(color='#1d1d20'),
        20,
    )
    for x in (-12.2, -10.1, -8.0, -6.0):
        drum(x, x + 0.09, 3.15, 0, [(1.05, 0), (1.17, 0), (1.17, 1), (1.05, 1)], k, 20)  # boiler bands
    drum(-1.72, -1.3, 3.2, 0, [(0, 0), (0.25, 0), (0.25, 1.0), (0.21, 1.0), (0, 0.8)], sign('head', '#d9cfa8'), 12)
    b.box((-1.7, 2.62, -0.46), (-1.52, 2.92, 0.46), fin('metal_panel', '#9c1c1c', detail=0.2))
    with b.at(-1.5, 2.68, 0, yaw=90):
        b.text('6213', white, size=0.19, depth=0.02, font='RobotoCondensed', weight=700)
    with b.at(-2.25, 4.32, -1.05, R=RZ):
        b.lathe(
            [(0, 0), (0.32, 0), (0.34, 0.1), (0.34, 2.0), (0.32, 2.1), (0, 2.1)], k, 14
        )  # feedwater heater across the smokebox
    for x, r, h in ((-3.1, 0.36, 1.42), (-6.3, 0.52, 1.5), (-8.7, 0.56, 1.45)):
        b.lathe(
            [(r + 0.12, 4.05), (r, 4.23), (r * 0.96, 3.01 + h), (r * 0.7, 3.13 + h), (0, 3.15 + h)],
            k,
            14,
            cx=x,
            crease=50,
        )
    for s in (-1, 1):
        plate([(-4.1, 2.45, s * 1.5), (-1.35, 2.45, s * 1.5), (-1.6, 4.35, s * 1.36), (-4.1, 4.35, s * 1.36)], k)
        b.box((-13.2, 2.3, s * 1.05), (-1.3, 2.4, s * 1.62), k)
        b.box((-13.2, 2.33, s * 1.62), (-1.3, 2.39, s * 1.64), white)  # smoke deflectors, running boards
        drum(-4.05, -2.6, 1.32, s * 1.32, [(0, 0), (0.44, 0), (0.47, 0.06), (0.47, 0.94), (0.44, 1.0), (0, 1.0)], k, 14)
        b.box((-4.0, 1.7, s * 0.9), (-2.65, 2.3, s * 1.6), k)
        b.tube([(-13.0, 3.75, s * 1.27), (-2.0, 3.75, s * 1.18)], 0.025, steel, seg=4)
        b.box((-11.35, 0.72, s * 1.02), (-5.3, 0.9, s * 1.1), steel)
        b.sweep(
            [(-4.1, 1.32, s * 1.2), (-7.35, 0.82, s * 1.2)],
            [(-0.05, -0.09), (0.05, -0.09), (0.05, 0.09), (-0.05, 0.09)],
            steel,
        )
        b.box((-15.2, 3.15, s * 1.55), (-13.8, 3.85, s * 1.565), small)
        with b.at(-22.0, 2.55, s * 1.5, yaw=side(s)):
            b.text('6213', white(color='#c9b37a'), size=0.62, depth=0.015, font='RobotoCondensed', weight=600)
    for x in (-5.4, -7.35, -9.3, -11.25):
        wheel(x, 0.927, k(color='#26262a'), 0.15, 20)
    for x, r in (
        (-1.75, 0.43),
        (-3.85, 0.43),
        (-13.2, 0.5),
        (-14.75, 0.5),
        (-18.0, 0.45),
        (-19.6, 0.45),
        (-21.2, 0.45),
        (-23.4, 0.45),
        (-25.0, 0.45),
        (-26.6, 0.45),
    ):
        wheel(x, r, k, 0.13, 12)
    b.box((-15.8, 0.95, -0.55), (-0.9, 1.5, 0.55), k)
    b.box((-1.2, 1.0, -1.45), (-0.85, 1.42, 1.45), k)
    b.poly(
        [(-0.85, 1.0, -1.35), (-0.85, 1.0, 1.35), (-0.1, 0.16, 0.5), (-0.1, 0.16, -0.5)],
        k(rib=0.17, rib_shape=1, rib_slope=0.9),
        up=(1, 0.4, 0),
    )
    b.box((-0.9, 0.75, -0.16), (-0.1, 1.0, 0.16), k)
    body(-15.7, -13.2, 2.2, 3.1, 2.35, 0.7, k)
    b.box((-27.9, 1.35, -1.5), (-16.2, 4.0, 1.5), k)
    b.box((-20.7, 4.0, -1.5), (-16.2, 4.65, 1.5), k, top=fin('gravel', '#1c1b1a'))
    b.box((-27.6, 0.7, -0.75), (-16.4, 1.35, 0.75), k)


def diesel():
    """Small end-to-end switcher: maroon above, cream below, striped ends."""
    b.box((-5.0, 0.72, -1.45), (5.0, 1.08, 1.45), paint)
    red = maroon(mat='metal_panel')
    low = cream(mat='metal_panel')
    for s in (-1, 1):
        b.box((s * 1.35, 1.08, -1.05), (s * 4.8, 1.72, 1.05), low)
        body(min(s * 1.35, s * 4.8), max(s * 1.35, s * 4.8), 1.72, 2.1, 0.95, 0.22, red, 3)
        b.box(
            (s * 4.98, 0.3, -1.4),
            (s * 5.12, 1.08, 1.4),
            white(block=(0.34, 0), joint=0.17, joint_dark=0.95, joint_depth=0.0),
        )
        drum(
            min(s * 4.8, s * 4.95),
            max(s * 4.8, s * 4.95),
            2.45,
            0,
            [(0, 0), (0.17, 0), (0.17, 1), (0, 1)],
            sign('head', '#d9cfa8'),
            10,
        )
    b.box((-1.35, 1.08, -1.4), (1.35, 1.72, 1.4), low)
    body(-1.45, 1.45, 1.72, 2.9, 1.95, 0.55, red)
    for s in (-1, 1):
        for x in (-0.95, 0.1):
            b.box((x, 2.3, s * 1.45), (x + 0.8, 3.05, s * 1.465), small)
        for e in (-1, 1):
            b.tube(
                [(e * 1.5, 2.15, s * 1.5), (e * 4.9, 2.15, s * 1.42), (e * 4.95, 1.1, s * 1.42)], 0.025, white, seg=4
            )
    for x in (-3.4, -1.6, 1.6, 3.4):
        wheel(x, 0.45, fin('metal_dark', '#5d1a18'), 0.13, 12)


def boxcar():
    f = maroon(rib=0.12, rib_shape=1, rib_slope=0.4)
    b.box((-6.2, 0.75, -1.4), (6.2, 1.1, 1.4), paint)
    b.box((-6.2, 1.1, -1.48), (6.2, 3.6, 1.48), f, faces='xXzZ')
    b.loft(
        [
            [(-6.3, 3.55, 1.6), (6.3, 3.55, 1.6)],
            [(-6.3, 4.0, 0), (6.3, 4.0, 0)],
            [(-6.3, 3.55, -1.6), (6.3, 3.55, -1.6)],
        ],
        roof,
        wrap=False,
    )
    for s in (-1, 1):
        b.poly([(s * 6.21, 3.55, -1.5), (s * 6.21, 3.55, 1.5), (s * 6.21, 3.98, 0)], f, up=(s, 0, 0))
        b.box((-0.95, 1.15, s * 1.48), (0.95, 3.45, s * 1.56), f)
        for x in np.linspace(-6.0, 6.0, 9):
            b.box((x - 0.05, 1.1, s * 1.48), (x + 0.05, 3.6, s * 1.53), maroon)
    for x in (-4.9, -3.3, 3.3, 4.9):
        wheel(x, 0.42, paint, 0.13, 10)


def turntable():
    """The bridge with a small diesel and a box car on it, the concrete rim and the black guard rail. The real pit is 1.5 m deep; the ground cannot be cut here, so the floor lies just above it."""
    n = 48
    rim = [P(360 * i / n, 18.75) for i in range(n)]
    b.prism([P(360 * i / n, 19.3) for i in range(n)], 4.8, 5.5, band, holes=[rim], top=band, hole_f=conc)
    b.cap(Polygon(rim), 5.36, gravel)
    with b.at(CX, 5.66, CZ, yaw=90 - TB):
        b.box((-18.5, -0.24, -2.4), (18.5, 0, 2.4), plank)
        [b.box((-18.5, 0, s * 0.7175 - 0.035), (18.5, 0.1, s * 0.7175 + 0.035), steel) for s in (-1, 1)]
        tie = b.capture(
            lambda: [
                b.box(
                    (-0.13, -0.2, s * 2.35),
                    (0.13, 0.04, s * 2.62),
                    fin('wood', '#6b3a30'),
                    faces='xXyYZ' if s > 0 else 'xXyYz',
                )
                for s in (-1, 1)
            ]
        )
        [b.paste(tie, x) for x in np.arange(-18, 18.1, 0.9)]
        post = b.capture(lambda: [b.tube([(0, 0, s * 2.3), (0, 1.1, s * 2.3)], 0.035, paint, seg=5) for s in (-1, 1)])
        [b.paste(post, x) for x in np.linspace(-18.3, 18.3, 17)]
        [b.tube([(-18.3, y, s * 2.3), (18.3, y, s * 2.3)], 0.03, paint, seg=5) for s in (-1, 1) for y in (0.55, 1.1)]
        with b.at(7.5, 0.1, 0):
            diesel()
        with b.at(-5.5, 0.1, 0):
            boxcar()
    gap = lambda t: min(abs((t - TB + 180) % 360 - 180), abs((t - TB) % 360 - 180)) < 9
    post = b.capture(
        lambda: (
            [
                b.lathe([(0, y - 0.07), (0.06, y - 0.035), (0.06, y + 0.035), (0, y + 0.07)], paint, 6)
                for y in (1.08, 0.78)
            ]
            + [b.lathe([(0.045, 0), (0.045, 1.05)], paint, 6)]
        )
    )
    for i in range(n):
        t, u = 360 * i / n, 360 * (i + 1) / n
        if gap(t):
            continue
        x, z = P(t, 20.2)
        y = ground_y(x, z)
        b.paste(post, x, y, z)
        if not gap(u):
            x1, z1 = P(u, 20.2)
            y1 = ground_y(x1, z1)
            [b.tube([(x, y + h, z), (x1, y1 + h, z1)], 0.035, paint, seg=5) for h in (1.08, 0.78)]


def track(p, q, n):
    """Rails laid flush in the paving, following the ground."""
    p, q = A3(p), A3(q)
    d = unit(q - p)
    m = np.array([-d[1], d[0]])
    r = p + np.outer(np.linspace(0, 1, n + 1), q - p)
    for o in (-0.7175, 0.7175):
        e = r + m * o
        b.sweep(
            np.c_[e[:, 0], ground_y(*e.T) + 0.035, e[:, 1]],
            [(-0.035, -0.08), (0.035, -0.08), (0.035, 0), (-0.035, 0)],
            steel,
            caps=False,
        )


# ------------------------------------------------------------------------------------------------ coaling tower and
# water tank
A_, B_ = A3((-735.6, 1059.5)), A3((-729.7, 1066.9))
MID = (A_ + B_) / 2
U_ = unit(B_ - A_)
V_ = np.array([-U_[1], U_[0]])
LEGS = [(x, z) for x in (-7.6, 0, 7.6) for z in (-3.6, 3.6)]
T_SIGN = 118.0


def coaling(lod):
    silo = ring(LineString([A_, B_]).buffer(4.3, quad_segs=10 if lod == 0 else 3))
    on = lambda x, z: tuple(MID + U_ * x + V_ * z)
    scaled = lambda k: MID + (silo - MID) * k
    sq = lambda x, z, r: [on(x - r, z - r), on(x + r, z - r), on(x + r, z + r), on(x - r, z + r)]
    b.prism(silo, 13.4, 25.6, conc, top=deck)
    b.prism(offset(silo, 0.14), 25.15, 25.75, band, top=band, bottom=band)
    b.prism([on(-8.3, -4.2), on(8.3, -4.2), on(8.3, 4.2), on(-8.3, 4.2)], 12.1, 13.4, conc, top=band, bottom=conc)
    hop = lambda k, y: np.insert(np.r_[scaled(k), scaled(k)[:1]], 1, y, axis=1)
    b.patch([hop(0.35, 9.9), hop(0.8, 12.1)], conc, crease=60)
    b.cap(scaled(0.35), 9.9, paint, down=True)
    [b.prism(sq(x, z, 0.52), 4, 12.1, conc) for x, z in LEGS]
    b.prism(
        offset(HOIST, -0.14),
        4,
        27.4,
        brick if lod == 0 else windows(brick, grid=(3.8, 4.7), win=(1.2, 1.9), sill=1.6, **(g | dict(room=0))),
        top=deck,
    )
    b.prism(offset(HOIST, 0.4), 27.4, 28.1, band, top=deck, bottom=band)  # hoist tower: concrete frame, brick infill
    for y0, y1 in ((4, 5.6), (9.6, 10.2), (14.3, 14.9), (19.0, 19.6), (23.7, 24.3)):
        b.prism(HOIST, y0, y1, conc, top=conc, bottom=conc)
    for p, r in sides(HOIST):
        L = math.dist(p, r)
        d = (A3(r) - p) / L
        n_ = np.array([-d[1], d[0]])
        k = max(1, round(L / 3.8))
        s = L / k
        at = lambda v, o: tuple(A3(p) + d * v + n_ * o)
        for i in range(k + 1):
            v = min(max(s * i, 0.3), L - 0.3)
            b.prism([at(v - 0.3, -0.2), at(v + 0.3, -0.2), at(v + 0.3, 0), at(v - 0.3, 0)], 4, 27.4, conc)
        if lod:
            continue
        for i in range(k):
            for y in (11.4, 16.2, 20.9, 24.8):
                c0, c1 = at(s * (i + 0.5) - 0.6, -0.1), at(s * (i + 0.5) + 0.6, -0.1)
                b.quad(
                    (c0[0], y, c0[1]),
                    (c1[0], y, c1[1]),
                    (c1[0], y + 1.9, c1[1]),
                    (c0[0], y + 1.9, c0[1]),
                    sash(room=0, grid=(0.4, 0.475)),
                    uv=A3([(0, 0), (1.2, 0), (1.2, 1.9), (0, 1.9)]),
                )
    pav = [(-735.5, 1072.9), (-742.6, 1064.0), (-747.4, 1070.8), (-738.4, 1077.1)]
    b.prism(offset(pav, 0.25), 11.7, 12.6, band, top=deck, bottom=band)
    skin(b, pav, 5, 11.7, sash(grid=(1.45, 2.3), frame='#b9bcb9', mull_w=0.06, lamp_nits=0.45), v0=5.95)
    [
        b.prism(rect(x - 0.3, z - 0.3, x + 0.3, z + 0.3), 4, 11.7, band) for x, z in pav
    ]  # glass pavilion between tower and hall
    at = lambda t, r, y: (B_[0] + r * S(t), y, B_[1] - r * C(t))
    for h in (28.15, 29.6):
        b.sweep(
            [at(t, 4.35, h) for t in np.linspace(T_SIGN - 62, T_SIGN + 62, 17 if lod == 0 else 7)],
            [(-0.05, -0.05), (0.05, -0.05), (0.05, 0.05), (-0.05, 0.05)],
            paint,
        )
    if lod == 0:
        [
            b.tube([at(t, 4.3, 25.6), at(t, 4.3, 29.8)], 0.05, paint, seg=5)
            for t in np.linspace(T_SIGN - 60, T_SIGN + 60, 9)
        ]


def roundhouse_sign():
    """Lettering bent round the end of the silo: text x runs against the bearing t."""
    q, n, uv, T, F, K = b.capture(
        lambda: b.text(
            'ROUNDHOUSE',
            sign('sign', '#e6e4de'),
            size=1.15,
            depth=0.18,
            font='LibreFranklin',
            weight=700,
            tracking=0.1,
            side=white,
        )
    )
    r = 4.45 + q[:, 2]
    w = rad(T_SIGN) - q[:, 0] / 4.45
    c, s = np.cos(w), np.sin(w)
    b.paste(
        [
            np.c_[B_[0] + r * s, 28.3 + q[:, 1], B_[1] - r * c],
            np.c_[n[:, 2] * s - n[:, 0] * c, n[:, 1], -n[:, 2] * c - n[:, 0] * s],
            uv,
            T,
            F,
            K,
        ]
    )


def tank(x, z, y0, lod):
    """Wooden water tank on a timber trestle, black hoops and a filling spout."""
    seg = 24 if lod == 0 else 12
    b.lathe([(3.9, y0 + 6.2), (3.9, y0 + 11.3)], stave, seg, cx=x, cz=z)
    b.lathe([(4.35, y0 + 11.2), (4.35, y0 + 11.35), (0.3, y0 + 13.2), (0, y0 + 13.4)], shingle, seg, cx=x, cz=z)
    b.cap(ngon(seg, 4.35, cx=x, cz=z), y0 + 11.2, maroon, down=True)
    b.box((x - 4.3, y0 + 5.7, z - 4.3), (x + 4.3, y0 + 6.2, z + 4.3), plank)
    [
        b.box((x + i - 0.2, y0 - 0.5, z + j - 0.2), (x + i + 0.2, y0 + 5.7, z + j + 0.2), stave(rib=0.0), faces='xXzZ')
        for i in (-3.4, 0, 3.4)
        for j in (-3.4, 0, 3.4)
    ]
    if lod:
        return
    for y in (6.5, 7.1, 7.8, 8.6, 9.5, 10.6):
        b.lathe([(3.9, y0 + y), (3.94, y0 + y), (3.94, y0 + y + 0.1), (3.9, y0 + y + 0.1)], paint, seg, cx=x, cz=z)
    for o in (-3.4, 3.4):
        for a, c in ((-3.4, 3.4), (3.4, -3.4)):
            b.tube([(x + a, y0 + 0.3, z + o), (x + c, y0 + 5.5, z + o)], 0.08, stave(rib=0.0), seg=4)
            b.tube([(x + o, y0 + 0.3, z + a), (x + o, y0 + 5.5, z + c)], 0.08, stave(rib=0.0), seg=4)
    b.tube([(x - 3.8, y0 + 6.6, z), (x - 4.6, y0 + 6.5, z), (x - 6.6, y0 + 8.6, z)], 0.16, paint, seg=8, caps=True)


# ------------------------------------------------------------------------------------------------ wooden buildings
def cabin(
    x, z, yaw, w, d, y0, h0, h1, lod, wall=cream, trim=maroon, hip=False, base=0.55, pitch=0.6, upper=None, flue=None
):
    """Framed box on a brick base: boards up to h0, a band of windows (or boards: upper) to h1, steep shingle roof, brick chimney at flue. w along local x, the longer side."""
    with b.at(x, y0, z, yaw=yaw):
        b.box((-w / 2, -0.8, -d / 2), (w / 2, base, d / 2), brick, faces='xXYzZ')
        b.box((-w / 2 + 0.06, base, -d / 2 + 0.06), (w / 2 - 0.06, h1, d / 2 - 0.06), wall, faces='xXzZ')
        o = 0.5
        H = h1 + pitch * min(w, d) + 0.1
        for yw, L, D in ((0, w, d), (180, w, d), (90, d, w), (-90, d, w)):
            with b.at(yaw=yw):
                b.quad(
                    (-L / 2 + 0.1, h0, D / 2 - 0.03),
                    (L / 2 - 0.1, h0, D / 2 - 0.03),
                    (L / 2 - 0.1, h1, D / 2 - 0.03),
                    (-L / 2 + 0.1, h1, D / 2 - 0.03),
                    upper or small,
                    uv=A3([(0, 0), (L - 0.2, 0), (L - 0.2, h1 - h0), (0, h1 - h0)]),
                )
                if lod:
                    continue
                n = max(2, round(L / 0.95))
                [
                    b.box((-L / 2, y - 0.08, D / 2 - 0.1), (L / 2, y + 0.08, D / 2 + 0.05), trim, faces='xXyYZ')
                    for y in (base, h0, h1 - 0.06)
                ]
                [
                    b.box(
                        (max(-L / 2, -L / 2 + L / n * i - 0.07), base, D / 2 - 0.1),
                        (min(L / 2, -L / 2 + L / n * i + 0.07), h1, D / 2 + 0.03),
                        trim,
                        faces='xXZ',
                    )
                    for i in range(n + 1)
                ]
        A = [
            (-w / 2 - o, h1, d / 2 + o),
            (w / 2 + o, h1, d / 2 + o),
            (w / 2 + o, h1, -d / 2 - o),
            (-w / 2 - o, h1, -d / 2 - o),
        ]
        b.cap([(p[0], p[2]) for p in A], h1, trim, down=True)
        r = (w - d) / 2 if hip else w / 2 + o
        R = [(-r, H, 0), (r, H, 0)]
        for f in ([A[0], A[1], R[1], R[0]], [A[2], A[3], R[0], R[1]]) + (
            ([A[1], A[2], R[1]], [A[3], A[0], R[0]]) if hip else ()
        ):
            b.poly(f, shingle, up=(0, 1, 0))
        if flue:
            b.box((flue - 0.35, h1, -0.3), (flue + 0.35, H + 0.9, 0.4), brick, top=band)
        if not hip:
            for s in (-1, 1):
                b.poly([(s * w / 2, h1, d / 2), (s * w / 2, h1, -d / 2), (s * w / 2, H - 0.3, 0)], wall, up=(s, 0, 0))
                [
                    b.sweep(
                        [(s * (w / 2 + o), h1 - 0.02, t * (d / 2 + o)), (s * (w / 2 + o), H, 0)],
                        [(-0.05, -0.16), (0.05, -0.16), (0.05, 0.02), (-0.05, 0.02)],
                        trim,
                    )
                    for t in (-1, 1)
                ]


def station(lod):
    """Don Station of 1896: teal boards, maroon trim, corner turret, brick chimney."""
    cabin(-604.9, 1081.6, -68.5, 12.6, 6.6, 6.75, 1.5, 3.5, lod, wall=teal, hip=True, pitch=0.42)
    x, z, y = -610.7, 1078.6, 6.75
    seg = 16 if lod == 0 else 8
    b.lathe([(1.75, y - 0.8), (1.75, y + 1.5)], teal, seg, cx=x, cz=z)
    b.lathe([(1.75, y + 1.5), (1.75, y + 3.5)], small, seg, cx=x, cz=z)
    b.lathe([(2.3, y + 3.5), (0.12, y + 6.4), (0, y + 6.9)], shingle, seg, cx=x, cz=z)
    b.cap(ngon(seg, 2.3, cx=x, cz=z), y + 3.5, maroon, down=True)
    b.box((-605.6, y + 3.5, 1080.4), (-604.8, y + 7.2, 1081.2), brick, top=band)


TB = 330.0
LOCO = ((-703.2, 1063.2), 119.0)
for lod in (0, 1):
    with b.part('hall', lod, refine=2.5 if lod == 0 else False):
        crescent(lod)
    with b.part('coaling', lod, refine=2.0 if lod == 0 else False):
        coaling(lod)
    with b.part('park', lod, refine=False):
        cabin(-625.2, 1071.2, 25, 3.6, 2.6, 6.5, 1.6, 3.1, lod)
        cabin(-593.5, 1055.9, 21, 10.8, 5.4, 6.7, 3.7, 5.5, lod, wall=teal, hip=True, pitch=0.36, flue=-2.2)
        cabin(
            -605.1,
            1059.5,
            24,
            7.1,
            3.4,
            6.6,
            1.4,
            2.9,
            lod,
            wall=teal,
            hip=True,
            upper=maroon(rib=0.16, rib_axis=1, rib_shape=1, rib_slope=0.3),
            flue=1.2,
        )
        station(lod)
        tank(-609.3, 1135.0, 6.3, lod)
        x, z = LOCO[0]
        y = max(ground_y(x - S(LOCO[1]) * u, z + C(LOCO[1]) * u) for u in range(0, 30, 3)) + 0.12
        with b.at(x, y, z, yaw=90 - LOCO[1]):
            if lod == 0:
                steam()
                [b.box((-29.5, -0.14, s * 0.7175 - 0.035), (0.8, 0, s * 0.7175 + 0.035), steel) for s in (-1, 1)]
                b.box((-29.5, -0.5, -1.4), (0.8, -0.1, 1.4), fin('ballast', '#6d675e'), faces='xXYzZ')
            else:
                [
                    b.box(p, q, paint)
                    for p, q in (
                        ((-13.4, 2.0, -1.1), (-1.6, 4.3, 1.1)),
                        ((-15.7, 1.2, -1.5), (-13.2, 4.5, 1.5)),
                        ((-27.9, 1.0, -1.5), (-16.2, 4.3, 1.5)),
                        ((-15.8, 0.2, -0.9), (-0.3, 1.6, 0.9)),
                    )
                ]
        if lod == 0:
            turntable()
            [track(P(TS[i] + DT / 2, 20.6), P(TS[i] + DT / 2, 36.9), 3) for i in range(N)]
            track(P(TB, 20.6), P(TB, 48), 5)
with b.part('names', 0, refine=False, bake=False):
    numbers()
    roundhouse_sign()

for i in range(N):
    x, z = P(TS[i], 36.1)
    b.flood((x, 11.9, z), (0, -1, 0), 320, reach=11, inner=30, outer=75)
for i in range(0, N, 2):
    x, z = P(TS[i], 36.45)
    b.spark((x, 11.9, z), 'lamp', 0.14)
for x, z in ((9.5, -6), (9.5, 6), (-9.5, -6), (0, -8)):
    p = MID + U_ * x + V_ * z
    q = (MID - p) * 0.07
    b.flood((p[0], 6.0, p[1]), (q[0], 1.4, q[1]), 5200, reach=40, inner=15, outer=38)
b.solid([P(t, 37.4) for t in TS] + OUTER[::-1], RT, roof)
b.solid([P(t, 49.5) for t in TS] + [P(t, 61.5) for t in TS[::-1]], MT, roof)
b.solid(HOIST, 27.4, brick)
b.collide([P(t, 37) for t in TS[::2]] + (OUTER[:22:3] + OUTER[22:])[::-1], 0, 13)
b.collide([P(22.5 * i, 20.3) for i in range(16)], 4.5, 7.2)
b.collide(HOIST, 3, 26)
for x, z in LEGS:
    p = MID + U_ * x + V_ * z
    b.collide(rect(p[0] - 0.7, p[1] - 0.7, p[0] + 0.7, p[1] + 0.7), 4, 12)
with b.at(LOCO[0][0], 6, LOCO[0][1], yaw=90 - LOCO[1]):
    b.collide(rect(-28, -1.6, 0, 1.6), -0.5, 4.3)
for q in (
    rect(-627.3, 1069.4, -623.1, 1073),
    rect(-613.3, 1130.9, -605.3, 1139.1),
    [(-589.5, 1051.4), (-599.6, 1055.3), (-597.6, 1060.4), (-587.5, 1056.5)],
    [(-602.6, 1056.5), (-609.1, 1059.4), (-607.7, 1062.5), (-601.2, 1059.7)],
    [(-604.3, 1073.9), (-612.6, 1076.9), (-608.4, 1089.2), (-599.6, 1085.5)],
):
    b.collide(q, 5, 10)
b.save()
