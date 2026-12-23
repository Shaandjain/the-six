"""Fairmont Royal York (1929): limestone château in steps. Three wings on a podium along Front Street, the taller centre with its loggia, and the copper roof with the big red letters.
World coordinates; outlines and roof levels from the City massing (building 2608, shared with Royal Bank Plaza), window counts from photographs."""

import os, sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
from common import *

b = Landmark(
    'royal_york',
    'Fairmont Royal York',
    osm=[31728160],
    footprints=[rect(-273, 663, -127, 725), rect(-156, 654, -144, 664), rect(-128, 700, -103, 726)],
    near=480,
    ao=6,
    ground=4.8,
)
b.channel('red', '#ff1a0a', nits=26)
b.channel('lamps', '#ffd9a0', nits=30, on='street')

stone = fin(
    'limestone',
    '#b3aa98',
    block=(1.5, 0.62),
    joint=0.007,
    joint_dark=0.16,
    tone=0.07,
    streaks=0.28,
    grime=0.55,
    macro=0.09,
    hue=0.5,
)
plain = stone(block=(0, 0))
corb = plain(rib=0.62, rib_shape=1, rib_slope=1.3)
balus = plain(rib=0.3, rib_shape=3, rib_slope=1.0)
base = fin('granite', '#8b8377', block=(1.4, 0.8), streaks=0.3)
carve = group_mode(18, plain, grid=(1.1, 1.1), flags=1, joint_depth=0.7)
leaf = group_mode(18, plain, grid=(1.2, 0.6), flags=2, joint_depth=0.6)
copper = fin('copper', '#78a596', rib=0.55, rib_shape=2, rib_slope=0.5, streaks=0.35, rough=0.55)
trim = fin('copper', '#6f9c8e', streaks=0.3)
crest = trim(rib=0.7, rib_shape=1, rib_slope=1.0)
roof = fin('roof_gravel', '#7d7a72')
bronze = fin('metal_dark', '#3a2f22', rough=0.35)
cloth = fin('metal_panel', '#6e1622', detail=0.2, rough=0.9)
F = 3.35
look = dict(
    glass='#5d6a70',
    reflect=0.3,
    frame='#b9b4a8',
    frame_w=0.05,
    mull=(1, 2),
    mull_w=0.06,
    room=2,
    room_bays=1,
    room_depth=5,
    lit=1.0,
    lamp='#ffcf94',
    lamp_nits=0.6,
    blinds=0.45,
    reveal=0.28,
)


def W(pitch, first, win=(1.22, 1.78), **k):
    return stone(kind='windows', grid=(round(pitch, 4), F), win=win, sill=round(first % F, 3), **{**look, **k})


glass = glazing(**{k: v for k, v in look.items() if k not in ('reveal', 'frame_w')}, grid=(1.2, 2.2), frame_w=0.05)
lights = glazing(
    **{**{k: v for k, v in look.items() if k != 'reveal'}, 'frame': '#9b9282', 'frame_w': 0.13, 'mull_w': 0.1},
    grid=(1.35, F),
    spandrel_h=1.15,
    spandrel='#978e7e',
    spandrel_reflect=0.04,
    spandrel_rough=0.8,
)
ball = glazing(
    glass='#6a7276',
    reflect=0.22,
    grid=(1.5, 1.2),
    frame='#5a5348',
    frame_w=0.06,
    room=3,
    storey=9,
    ceiling=1,
    room_depth=14,
    lit=1.1,
    lamp='#ffd7a0',
    lamp_nits=0.3,
)
door = glazing(
    glass='#5a5f5c',
    reflect=0.2,
    grid=(1.2, 2.8),
    frame='#4a3a24',
    frame_w=0.1,
    room=3,
    room_depth=12,
    lit=1.3,
    lamp='#ffd7a0',
    lamp_nits=0.45,
)


def norm(p0, p1):
    d = unit(A3(p1) - p0)
    return d, np.array([-d[1], d[0]])  # direction, outward normal of a wall seen left to right


def put(p0, p1, u, y, out=0.0):
    d, n = norm(p0, p1)
    q = A3(p0) + d * u + n * out
    return b.at(q[0], y, q[1], yaw=math.degrees(math.atan2(-d[1], d[0])))


def balcony(w, d=0.75, h=1.0):  # on the wall plane, y = floor
    b.box((-w / 2, 0, 0), (w / 2, 0.18, d), plain)
    b.box((-w / 2, 0.18, d - 0.16), (w / 2, h, d), leaf)
    [
        b.box((s * w / 2 - (0.16 if s > 0 else 0), 0.18, 0), (s * w / 2 + (0 if s > 0 else 0.16), h, d), plain)
        for s in (-1, 1)
    ]
    for x in np.linspace(-w / 2 + 0.3, w / 2 - 0.3, max(2, int(w / 1.1))):
        b.poly([(x - 0.13, 0, 0), (x - 0.13, -0.75, 0), (x - 0.13, 0, d * 0.8)], plain, up=(-1, 0, 0))
        b.poly([(x + 0.13, 0, 0), (x + 0.13, -0.75, 0), (x + 0.13, 0, d * 0.8)], plain, up=(1, 0, 0))
        b.quad((x - 0.13, -0.75, 0), (x + 0.13, -0.75, 0), (x + 0.13, 0, d * 0.8), (x - 0.13, 0, d * 0.8), plain)


def hood(w, y, r=None, t=0.32, d=0.22):  # moulding round an arch of width w whose springing is at y
    a = np.radians(np.linspace(0, 180, 13))
    R = w / 2 + 0.05
    b.sweep(
        [(R * math.cos(k), y + R * math.sin(k), 0) for k in a],
        [(0, 0), (t, 0), (t, d), (0, d)],
        plain,
        up=(0, 0, 1),
        crease=25,
    )


def tall(p0, p1, u, y0, h, w, lod):
    """Opening with three storeys of lights under one arch, hood and balcony. Returns the opening."""
    if lod == 0:
        with put(p0, p1, u, 0):
            hood(w, y0 + h - w / 2)
        with put(p0, p1, u, y0 - 0.1):
            balcony(w + 0.5)
    return Opening(u - w / 2, y0, w, h, arch=w / 2, depth=0.45, glass=lights, seg=12)


def shaft(p0, p1, cols, y0, y1, lod, first=29.85, **k):
    b.wall(p0, p1, y0, y1, W(math.dist(p0, p1) / cols, first, **k))


def crown(p0, p1, y, lod):  # corbel table, cornice and copper cresting
    b.sweep(
        [(p0[0], y, p0[1]), (p1[0], y, p1[1])],
        [(0, -1.5), (0.3, -1.2), (0.3, -0.5), (0.62, -0.35), (0.62, 0), (0, 0.02)],
        corb if lod == 0 else plain,
        crease=20,
    )
    b.sweep(
        [(p0[0], y, p0[1]), (p1[0], y, p1[1])],
        [(0.3, 0), (0.62, 0), (0.55, 0.4), (0.35, 0.4)],
        crest if lod == 0 else trim,
        crease=20,
    )


def ends(p0, p1, lod, archs=(1,), n=3, y0=28.7, y1=66.2, cols=None):
    """A wing face: n strips; in the top four storeys the strips listed in archs get the tall arch."""
    L = math.dist(p0, p1)
    d = unit(A3(p1) - p0)
    ym = 52.9
    shaft(p0, p1, cols or n, y0, ym, lod)
    s = L / n
    for k in range(n):
        a, c = A3(p0) + d * s * k, A3(p0) + d * s * (k + 1)
        if k in archs:
            b.wall(
                a,
                c,
                ym,
                y1,
                stone,
                [tall(tuple(a), tuple(c), s / 2, 54.4, 10.3, min(4.0, s - 1), lod)] if lod == 0 else [],
            ) if lod == 0 else b.wall(a, c, ym, y1, W(s, 54.4, win=(3.6, 2.6), mull=(3, 1)))
        else:
            shaft(tuple(a), tuple(c), 1, ym, y1, lod)
    crown(p0, p1, y1, lod)
    if lod == 0:
        b.sweep([(p0[0], ym, p0[1]), (p1[0], ym, p1[1])], [(0, -0.3), (0.22, -0.1), (0.22, 0.1), (0, 0.25)], plain)


def tops(ring_, y, lod):
    b.prism(offset(ring_, -0.02), y - 0.6, y + 0.02, None, top=roof)
    b.prism(offset(ring_, -0.5), y, y + 0.75, plain(color='#8e8677'))


def upper(lod):
    Y = 28.7
    # west wing: York Street side, two ends, court side
    w = (-270.3, 664.4, -250.8, 723.6)
    ends((w[0], w[1]), (w[0], w[3]), lod, archs=(1, 3, 5, 7, 9), n=11, cols=14)
    ends((w[0], w[3]), (w[2], w[3]), lod)
    ends((w[2], w[1]), (w[0], w[1]), lod)
    shaft((w[2], w[3]), (w[2], 705.2), 4, Y, 66.2, lod)
    crown((w[2], w[3]), (w[2], 705.2), 66.2, lod)
    shaft((w[2], 688.4), (w[2], w[1]), 5, Y, 66.2, lod)
    crown((w[2], 688.4), (w[2], w[1]), 66.2, lod)
    b.cap(sbox(*w), 66.2, roof)
    b.prism(rect(-269.6, 676.8, -251.5, 711.8), 66.2, 68.3, plain, top=roof)
    # middle and east wing with the link between them
    for x0, x1, outer in ((-191.1, -171.6, 0), (-147.7, -127.7, 1)):
        ends((x0, 723.7), (x1, 723.7), lod)
        ends((x1, 664.6), (x0, 664.6), lod)
        for a, c, n in (((x0, 664.6), (x0, 688.5), 5), ((x0, 705.3), (x0, 723.7), 4)):
            shaft(a, c, n, Y, 66.2, lod)
            crown(a, c, 66.2, lod)
        if outer:
            ends((x1, 723.7), (x1, 664.6), lod, archs=(3, 7), n=11, cols=14)
        else:
            for a, c, n in (((x1, 723.7), (x1, 705.3), 4), ((x1, 688.5), (x1, 664.6), 5)):
                shaft(a, c, n, Y, 66.2, lod)
                crown(a, c, 66.2, lod)
        b.cap(sbox(x0, 664.6, x1, 723.7), 66.2, roof)
        b.prism(rect(x0 + 0.8, 676.6, x1 - 0.8, 712), 66.2, 68.3, plain, top=roof)
    for p0, p1 in (((-171.6, 705.3), (-147.7, 705.3)), ((-147.7, 688.5), (-171.6, 688.5))):
        shaft(p0, p1, 6, Y, 66.2, lod)
        crown(p0, p1, 66.2, lod)
    b.cap(sbox(-171.6, 688.5, -147.7, 705.3), 66.2, roof)
    b.prism(rect(-173, 690, -146, 704), 66.2, 68.3, plain, top=roof)
    b.prism(rect(-149.1, 688.8, -133.8, 703.8), 68.2, 70.4, plain, top=roof)
    # centre: shoulders, tower, north arm
    T = (-235.7, 686.8, -204.9, 706.9)
    S = 705.3
    for x0, x1 in ((-250.8, T[0]), (T[2], -191.0)):
        m = (x0 + x1) / 2
        s = (x1 - x0) / 3
        shaft((x0, S), (x1, S), 3, Y, 73.4, lod)
        shaft((x0, S), (x0 + s, S), 1, 73.4, 89.6, lod)
        shaft((x1 - s, S), (x1, S), 1, 73.4, 89.6, lod)
        b.wall(
            (x0 + s, S),
            (x1 - s, S),
            73.4,
            89.6,
            stone,
            [tall((x0 + s, S), (x1 - s, S), s / 2, 75.6, 10.2, 3.6, lod)] if lod == 0 else [],
        )
        crown((x0, S), (x1, S), 89.6, lod)
        shaft((x1, 688.4), (x0, 688.4), 3, Y, 89.6, lod)
        crown((x1, 688.4), (x0, 688.4), 89.6, lod)
        b.cap(sbox(x0, 688.4, x1, S), 89.6, roof)
        b.prism(rect(x0 + 1.5, 690, x1 - 1.5, 703.8), 89.6, 91.0, plain, top=roof)
        if lod == 0:
            b.sweep([(x0, 73.4, S), (x1, 73.4, S)], [(0, -0.3), (0.25, -0.1), (0.25, 0.1), (0, 0.25)], plain)
            b.sweep([(x0, 38.9, S), (x1, 38.9, S)], [(0, -0.25), (0.2, -0.1), (0.2, 0.1), (0, 0.2)], plain)
    for p0, p1 in (((-250.8, 688.4), (-250.8, S)), ((-191.0, S), (-191.0, 688.4))):
        shaft(p0, p1, 4, 66.2, 89.6, lod)
        crown(p0, p1, 89.6, lod)
    b.box((T[0], Y, S), (T[2], 73.4, T[3]), stone, faces='xX')
    shaft((T[0], T[3]), (T[2], T[3]), 7, Y, 73.4, lod)
    P = 30.8 / 7
    b.wall(
        (T[0], T[3]),
        (T[2], T[3]),
        73.4,
        86.4,
        stone,
        [
            Opening(
                P * k + 0.55,
                75.4,
                P - 1.1,
                8.6,
                arch=(P - 1.1) / 2,
                depth=0.9,
                glass=lights(grid=((P - 1.1) / 2, F)),
                seg=10,
            )
            for k in range(7)
        ]
        if lod == 0
        else [],
    ) if lod == 0 else b.wall((T[0], T[3]), (T[2], T[3]), 73.4, 86.4, W(P, 75.4, win=(3.1, 2.4), mull=(2, 1)))
    b.wall(
        (T[0], T[3]),
        (T[2], T[3]),
        86.4,
        100.3,
        stone,
        [Opening(30.8 / 5 * k + 2.4, 89.3, 1.35, 2.7, arch=0.675, depth=0.4, glass=glass) for k in range(5)]
        + [
            Opening(1.3 + 1.95 * k, 95.6, 1.15, 2.5, arch=0.575, depth=0.45, glass=plain(color='#4b463d'), seg=6)
            for k in range(15)
        ]
        if lod == 0
        else [],
    )
    for p0, p1 in (((T[0], T[1]), (T[0], T[3])), ((T[2], T[3]), (T[2], T[1])), ((T[2], T[1]), (T[0], T[1]))):
        b.wall(
            p0,
            p1,
            89.6,
            100.3,
            stone,
            [
                Opening(math.dist(p0, p1) / 4 * k + 1.8, 91.8, 1.35, 2.7, arch=0.675, depth=0.4, glass=glass)
                for k in range(4)
            ]
            if lod == 0
            else [],
        )
    for p0, p1 in (
        ((T[0], T[3]), (T[2], T[3])),
        ((T[2], T[3]), (T[2], T[1])),
        ((T[2], T[1]), (T[0], T[1])),
        ((T[0], T[1]), (T[0], T[3])),
    ):
        crown(p0, p1, 100.3, lod)
    b.cap(sbox(*T), 100.3, roof)
    N = (-232.5, 664.5, -208.0, 686.8)
    shaft((N[2], N[1]), (N[0], N[1]), 6, Y, 89.6, lod)
    shaft((N[0], N[1]), (N[0], 688.4), 5, Y, 89.6, lod)
    shaft((N[2], 688.4), (N[2], N[1]), 5, Y, 89.6, lod)
    b.cap(sbox(*N), 89.6, roof)
    for p0, p1 in (((N[2], N[1]), (N[0], N[1])), ((N[0], N[1]), (N[0], 688.4)), ((N[2], 688.4), (N[2], N[1]))):
        crown(p0, p1, 89.6, lod)
    # copper roof with dormers, turrets and chimney
    U = (-232.7, 689.8, -207.9, 703.9)
    b.prism(rect(*U), 100.3, 106.4, stone)
    e = 0.7
    B = [(U[0] - e, U[1] - e), (U[2] + e, U[1] - e), (U[2] + e, U[3] + e), (U[0] - e, U[3] + e)]
    b.prism(B, 105.7, 106.4, trim, bottom=plain)
    Q = [(x, 106.4, z) for x, z in B]
    r0, r1 = (-226.7, 118.5, 697.0), (-213.6, 118.5, 697.0)
    M = [
        (x + (rx - x) * 0.3, 112.0, z + (697.0 - z) * 0.52) for (x, z), rx in zip(B, (-226.7, -213.6, -213.6, -226.7))
    ]  # steep mansard below, flatter hip above
    for i in range(4):
        b.quad(Q[i], Q[(i + 1) % 4], M[(i + 1) % 4], M[i], copper) if np.cross(
            A3(Q[(i + 1) % 4]) - Q[i], A3(M[i]) - Q[i]
        ) @ (A3(Q[i]) - (-220, 100, 697)) > 0 else b.quad(Q[(i + 1) % 4], Q[i], M[i], M[(i + 1) % 4], copper)
    b.poly([M[0], M[1], r1, r0], copper, up=(0, 1, 0))
    b.poly([M[2], M[3], r0, r1], copper, up=(0, 1, 0))
    b.poly([M[1], M[2], r1], copper, up=(0, 1, 0))
    b.poly([M[3], M[0], r0], copper, up=(0, 1, 0))
    b.box((-221.8, 111, 695.4), (-218.8, 124.0, 698.5), plain)
    b.box((-222.1, 123.4, 695.1), (-218.5, 124.7, 698.8), plain)
    if lod:
        return
    for x in (-221.8, -220.6, -219.4):
        b.box((x + 0.2, 113, 698.5), (x + 0.75, 122.8, 698.62), stone(color='#6d665a'))
    b.box((-226.7, 118.4, 696.9), (-213.6, 118.9, 697.1), crest)
    for x in (-226.7, -213.6):
        b.lathe([(0.22, 118.3), (0.3, 119), (0.12, 119.5), (0.05, 121.6), (0, 121.7)], trim, 8, cx=x, cz=697.0)
    for x, z, yaw in [
        (-227.2, 703.6, 0),
        (-220.3, 703.6, 0),
        (-213.4, 703.6, 0),
        (-227.2, 690.1, 180),
        (-220.3, 690.1, 180),
        (-213.4, 690.1, 180),
        (-207.9, 697, 90),
        (-232.7, 697, 270),
    ]:
        with b.at(x, 106.4, z, yaw=yaw):
            b.wall(
                (-0.95, 0),
                (0.95, 0),
                0,
                2.7,
                trim,
                [Opening(0.4, 0.5, 1.1, 1.9, arch=0.55, depth=0.15, glass=glass, seg=6)],
            )
            b.box((-0.95, 0, -2.6), (0.95, 2.7, 0), copper, faces='xX')
            b.poly([(-1.15, 2.6, 0.15), (1.15, 2.6, 0.15), (0, 4.1, 0.15)], trim, up=(0, 0, 1))
            b.quad((1.15, 2.6, 0.15), (1.15, 2.6, -3.0), (0, 4.1, -3.0), (0, 4.1, 0.15), copper)
            b.quad((-1.15, 2.6, -3.0), (-1.15, 2.6, 0.15), (0, 4.1, 0.15), (0, 4.1, -3.0), copper)
    for x in (T[0] + 0.5, T[2] - 0.5):
        for z in (T[1] + 0.5, T[3] - 0.5):
            b.lathe(
                [(0.5, 95.2), (1.25, 97), (1.25, 103.2), (1.45, 103.5), (1.45, 103.9)], plain, 8, crease=20, cx=x, cz=z
            )
            b.lathe([(1.5, 103.9), (0.75, 106), (0.12, 109.2), (0, 109.6)], copper(rib=0.0), 8, crease=20, cx=x, cz=z)
    for k in range(1, 7):
        x = T[0] + 30.8 / 7 * k
        b.lathe(
            [(0.3, 99.6), (0.3, 101.9), (0.42, 102), (0.05, 103.4), (0, 103.4)],
            plain,
            6,
            crease=20,
            cx=x,
            cz=T[3] - 0.2,
        )
    for x in (
        -270.1,
        -251,
        -190.9,
        -171.8,
        -147.5,
        -127.9,
        -250.6,
        -191.2,
    ):  # small turrets at the corners of the wings
        for z in (723.4, 664.8) if x not in (-250.6, -191.2) else (705.1, 688.6):
            y = 66.2 if x not in (-250.6, -191.2) else 89.6
            b.lathe(
                [(0.2, y - 2.6), (0.62, y - 1.4), (0.62, y + 1.2), (0.5, y + 1.3), (0, y + 1.9)],
                plain,
                8,
                crease=20,
                cx=x,
                cz=z,
            )


def podium(lod):
    """28.7 m base: tall arcade over the entrance, balconied windows beside it, dining-room arches on York Street."""
    Z = 723.6
    YB = 3.0
    S = [(-272.3, Z), (-250.8, Z), (-240.2, Z), (-201.4, Z), (-191.1, Z), (-171.6, Z), (-147.7, Z), (-127.6, Z)]
    ring_ = [(-272.3, 664.8), (-127.6, 664.6), (-127.6, Z), (-272.3, Z)]
    if lod:
        b.prism(ring_, YB, 28.7, W(4.3, 14.2, win=(1.5, 2.2)), top=roof)
        b.prism(rect(-239.7, 722.8, -201.9, 724.2), YB, 28.7, W(4.12, 14, win=(3.2, 2.6), room=3))
        return
    b.cap(Polygon(ring_), 28.1, roof)
    inn = offset(ring_, -0.45)
    b.patch(
        np.stack(
            [
                np.c_[r[:, 0], np.full(len(r), y), r[:, 1]]
                for r, y in ((np.r_[inn, inn[:1]][::-1], 28.1), (np.r_[inn, inn[:1]][::-1], 28.7))
            ]
        ),
        plain,
        crease=10,
    )
    sq = lambda u, y, w=1.3, h=2.0: Opening(
        u - w / 2,
        y,
        w,
        h,
        depth=0.35,
        glass=glass(grid=(w, h)),
        frame=plain(color='#b9b4a8'),
        frame_w=0.06,
        mull=(1, 2),
        sill=plain,
    )
    ar = lambda u, y, w, h, g=glass, d=0.4, **k: Opening(u - w / 2, y, w, h, arch=w / 2, depth=d, glass=g, seg=10, **k)

    def awn(p0, p1, u, y, w=2.0):
        with put(p0, p1, u, y):
            b.quad((-w / 2, 0, 1.25), (w / 2, 0, 1.25), (w / 2, 1.5, 0.05), (-w / 2, 1.5, 0.05), cloth)
            b.quad((-w / 2, -0.35, 1.25), (w / 2, -0.35, 1.25), (w / 2, 0, 1.25), (-w / 2, 0, 1.25), cloth)
            [
                b.poly([(s * w / 2, 0, 0.05), (s * w / 2, 0, 1.25), (s * w / 2, 1.5, 0.05)], cloth, up=(s, 0, 0))
                for s in (-1, 1)
            ]

    def section(p0, p1, kind):
        L = math.dist(p0, p1)
        ops = []
        if kind == 'wing':
            for u in (L * 0.2, L * 0.8):
                ops += [sq(u, 7.4, 1.6, 3.2), sq(u, 15.2, 1.5, 2.8), sq(u, 20.4, 1.4, 2.0)]
            ops += [sq(L / 2, 10.4, 1.5, 2.2), ar(L / 2, 15.2, 3.0, 7.6, lights(grid=(1.5, F)))]
            [ops.append(sq(u, 5.6, 1.0, 0.9)) for u in (L * 0.32, L * 0.5, L * 0.68)]
            with put(p0, p1, L / 2, 0):
                hood(3.0, 21.3, t=0.42, d=0.3)
            with put(p0, p1, L / 2, 15.1):
                balcony(3.6, 0.9)
            for u in (L * 0.2, L * 0.8):
                with put(p0, p1, u, 0):
                    b.quad(
                        (-0.45, 12.6, 0.03),
                        (0.45, 12.6, 0.03),
                        (0.45, 13.7, 0.03),
                        (-0.45, 13.7, 0.03),
                        carve(grid=(0.9, 1.1)),
                    )
        elif kind == 'side':
            n = max(3, round(L / 3.5))
            for k in range(n):
                u = L / n * (k + 0.5)
                ops += [sq(u, 5.5, 1.0, 0.8), sq(u, 7.4, 1.35, 2.4), sq(u, 10.7, 1.35, 1.9), sq(u, 20.6, 1.25, 1.9)]
                mid = 0 < k < n - 1 or n == 3
                if mid:
                    ops.append(ar(u, 14.6, 1.5, 3.9))
                    with put(p0, p1, u, 0):
                        hood(1.5, 17.75, t=0.26)
                    with put(p0, p1, u, 14.5):
                        balcony(1.9, 0.7, 0.9)
                else:
                    ops.append(sq(u, 14.8, 1.35, 2.6))
        elif kind == 'arcade':
            n = max(5, round(L / 4.6))
            w = (L - 5) / n
            for k in range(n):
                u = 2.5 + w * (k + 0.5)
                ops += [
                    ar(u, 13.4, w - 1.1, 8.2, ball(grid=(round((w - 1.1) / 2, 2), 2.1), frame_w=0.1), 0.8, floor=13.3),
                    sq(u, 7.0, w - 1.4, 3.8),
                ]
                awn(p0, p1, u, 9.8, w - 1.1)
                with put(p0, p1, u, 0):
                    hood(w - 1.1, 21.6 - (w - 1.1) / 2, t=0.4, d=0.3)
            for k in range(n + 1):
                with put(p0, p1, 2.5 + w * k, 0, 0.1):
                    b.lathe(
                        [(0.3, 13.4), (0.3, 13.7), (0.2, 13.8), (0.18, 18.4), (0.3, 18.9), (0.3, 19.2)],
                        plain(rib=0.22, rib_shape=3),
                        8,
                    )
        b.wall(p0, p1, YB, 28.7, stone, [o for o in ops if o.x > 0.15 and o.x + o.w < L - 0.15])
        run = lambda y, sec, f=plain: b.sweep([(p0[0], y, p0[1]), (p1[0], y, p1[1])], sec, f, crease=20)
        run(
            24.6 if kind != 'arcade' else 23.2,
            [(0, -0.9), (0.25, -0.7), (0.25, -0.3), (0.5, -0.15), (0.5, 0.1), (0, 0.12)],
            corb,
        )
        run(12.9, [(0, -0.2), (0.16, -0.08), (0.16, 0.1), (0, 0.2)])
        run(28.5, [(0, -0.3), (0.3, -0.1), (0.3, 0.2), (-0.45, 0.2), (-0.45, 0)])
        d, n_ = norm(p0, p1)
        q0, q1 = A3(p0) + n_ * 0.04, A3(p1) + n_ * 0.04
        b.quad(
            (q0[0], 25.9 if kind != 'arcade' else 24.4, q0[1]),
            (q1[0], 25.9 if kind != 'arcade' else 24.4, q1[1]),
            (q1[0], 27.7, q1[1]),
            (q0[0], 27.7, q0[1]),
            balus if kind != 'arcade' else carve(grid=(4.1, 3.3)),
            uv=[(0, 0), (L, 0), (L, 3.3), (0, 3.3)],
        )

    for i, k in enumerate(('wing', 'side', 'arcade', 'side', 'wing', 'side', 'wing')):
        a, c = S[i], S[i + 1]
        if k == 'arcade':
            a, c = (a[0], Z + 0.55), (c[0], Z + 0.55)
            b.box((a[0], YB, Z), (c[0], 28.7, Z + 0.55), stone, faces='xXY')
        section(a, c, k)
    section((-272.3, 664.8), (-272.3, 675), 'wing')
    section((-272.3, 675), (-272.3, 713.4), 'arcade')
    section((-272.3, 713.4), (-272.3, Z), 'wing')
    b.wall((-127.6, 664.6), (-272.3, 664.8), YB, 28.7, W(4.3, 10.9))
    b.wall((-127.6, Z), (-127.6, 664.6), YB, 28.7, W(4.3, 10.9))
    # canopies over the doors
    b.box((-229.5, 8.9, 723.0), (-211.5, 9.7, 728.2), bronze)
    b.quad(
        (-229.3, 8.88, 724.3),
        (-211.7, 8.88, 724.3),
        (-211.7, 8.88, 728),
        (-229.3, 8.88, 728),
        sign('lamps', '#d8c9a8', bright=0.35),
        n=[(0, -1, 0)] * 4,
    )
    for x in (-229.0, -223.3, -217.6, -212.0):
        b.lathe([(0.14, 4), (0.14, 8.9)], bronze, 8, cx=x, cz=727.8)
    for k in range(5):
        x = -228 + 3.75 * k
        b.tube([(x, 9.7, 727.6), (x, 13.6, 729.6)], 0.05, plain, seg=5)


for lod in (0, 1):
    k = dict(refine=2.6 if lod == 0 else False)
    with b.part('upper', lod, **k):
        upper(lod)
    with b.part('podium', lod, refine=1.3 if lod == 0 else False):
        podium(lod)
for lod in (0, 1):
    with b.part('sign', lod, refine=False, bake=False):
        rack = fin('steel', '#6a6d6b')
        red = sign('red', '#d8cfc6')
        with b.at(-220.3, 101.2, 706.2):
            b.text('ROYAL YORK', red, size=3.5, depth=0.35, font='Oswald', weight=600, tracking=0.09)
        with b.at(M=np.array([[1, 0.24, 0, -221.2], [0, 1, 0, 105.7], [0, 0, 1, 706.0], [0, 0, 0, 1.0]])):
            b.text('Fairmont', red, size=3.6, depth=0.35, font='PlayfairDisplay', weight=700)
        if lod == 0:
            for y in (101.0, 104.7, 105.4, 109.2):
                b.tube([(-232, y, 705.7), (-208.6, y, 705.7)], 0.06, rack, seg=4)
            for x in np.linspace(-232, -208.6, 9):
                b.tube([(x, 100.3, 705.7), (x, 109.6, 705.7)], 0.06, rack, seg=4)
                b.tube([(x, 109.2, 705.7), (x, 100.4, 703.2)], 0.05, rack, seg=4)
for a, y in (
    (rect(-272.2, 664.7, -127.7, 723.5), 28.7),
    (rect(-270.3, 664.4, -250.8, 723.6), 67),
    (rect(-191.1, 664.6, -171.6, 723.7), 67),
    (rect(-147.7, 664.6, -127.7, 723.7), 67),
    (rect(-172, 688.5, -147, 705.3), 67),
    (rect(-250.8, 688.4, -191, 705.3), 90),
    (rect(-232.5, 664.5, -208, 688.6), 90),
    (rect(-235.7, 686.8, -204.9, 706.9), 101),
    (rect(-231, 691, -209.5, 703), 110),
):
    b.solid(a, y, stone, inset=0.35)

for x in np.linspace(-268, -132, 18):
    b.flood(
        (x, 5.6, 727.6), (0, 1, -0.34), 3400, 34, 20, 84
    )  # wide cones: the light fades out softly towards the foot of the wall
for z in np.linspace(668, 720, 7):
    b.flood((-276.3, 6.2, z), (0.34, 1, 0), 3400, 34, 20, 84)
for x in np.linspace(-233.5, -207, 7):
    b.flood((x, 74.2, 710.2), (0, 1, -0.42), 2500, 34, 22, 75)
for x, z in ((-234, 702), (-206.5, 702), (-234, 691.5), (-206.5, 691.5)):
    b.flood((x, 101, z), ((-220.3 - x) * 0.1, 1, (697 - z) * 0.1), 2600, 30, 25, 65)
for x in (-225, -216):
    b.light('spot', (x, 8.7, 726), '#ffd9a0', 900, 12, channel='lamps', inner=40, outer=75)
b.collide(
    [
        (-272.4, 664.5),
        (-127.6, 664.5),
        (-127.6, 723.7),
        (-201.4, 723.7),
        (-201.4, 724.3),
        (-240.2, 724.3),
        (-240.2, 723.7),
        (-272.4, 723.7),
    ],
    2,
    14,
)
b.save()
