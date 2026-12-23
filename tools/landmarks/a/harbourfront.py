"""Harbourfront: Queen's Quay Terminal (cold store of 1926 with four glass floors of flats added in 1983), the Harbourfront Centre shed and the Power Plant gallery with its chimney.
World coordinates. Outlines from OpenStreetMap, levels from the City massing (50G_SOUTH_3 nos. 27, 49 and 42), the terminal's facade from a photo taken on the water."""

import os, sys

sys.path[:0] = [os.path.join(os.path.dirname(__file__), '..'), os.path.dirname(__file__)]
from common import *
from towers import *

QQ = [(-321.6, 1401.6), (-382.2, 1401.0), (-381.9, 1530.6), (-320.8, 1542.0)]
G, F1, ST, TOP = 1.8, 7.3, 25 / 7, 32.3  # terminal: outline, street, first floor, storey height, roof
MAIN = [
    (-563.2, 1361.4),
    (-535.3, 1361.5),
    (-534, 1360),
    (-507.1, 1361.7),
    (-506, 1362.8),
    (-502.5, 1364),
    (-501.5, 1435.1),
    (-506.5, 1435.2),
    (-506.6, 1459.5),
    (-522.3, 1459.4),
    (-522.4, 1465.6),
    (-539.4, 1465.4),
    (-539.4, 1435.1),
    (-543.2, 1435.1),
    (-543.4, 1380),
    (-563.3, 1380),
]
PLANT = [
    (-490.4, 1445.9),
    (-453.5, 1446.2),
    (-453.1, 1467.4),
    (-457.5, 1467.7),
    (-457.9, 1490.5),
    (-456.9, 1519.6),
    (-494.2, 1514.4),
    (-494.4, 1483.7),
    (-485.6, 1484.2),
    (-485.3, 1467.5),
    (-489.5, 1467.7),
]
b = Landmark(
    'harbourfront',
    'Harbourfront Centre',
    osm=[34615193, 146040703, 35893777, 305653118, 305653119, 305653120, 305653122],
    near=420,
    ao=7,
    ground=1.9,
    footprints=[rect(-388, 1398.5, -306, 1547), MAIN, PLANT],
)
b.lods[1] = 2200.0
b.channel('sign', '#fff2dc', nits=20)
b.channel('clock', '#fff0d2', nits=10, on='street')
b.channel('flood', '#ffd9a6', on='street')
b.channel('lamp', '#ffe0b4', nits=1700, on='street')

buff = fin('concrete', '#b49c78', detail=0.5, streaks=0.3, grime=0.5, macro=0.08)
cap_ = fin('concrete', '#bda987', streaks=0.35)
brick = fin('brick_red', '#84503f', streaks=0.3, grime=0.5)
trim = fin('concrete', '#b9b2a4', streaks=0.4)
gravel = fin('roof_gravel', '#8a857b')
membrane = fin('roof_membrane', '#a5a49f', block=(3, 60), joint=0.04, joint_dark=0.15)
plantbox = fin('metal_panel', '#8a5c4a', rib=0.3, rib_shape=1, rib_slope=0.4, streaks=0.2)
green = fin('metal_panel', '#1f3b34', detail=0.3, streaks=0.15, rough=0.4)
aqua = fin('metal_panel', '#93bdb1', detail=0.2, streaks=0.15, rough=0.35)
steel = fin('metal_panel', '#c3c7c5', detail=0.2, streaks=0.15)
dark = fin('metal_dark', '#212527', streaks=0.0)
metal = fin('metal_panel', '#a9adab', rib=0.35, rib_shape=1, rib_slope=0.5, streaks=0.35, grime=0.5)
W_ = dict(
    glass='#7fb8ad',
    reflect=0.26,
    metal=0.22,
    frame='#2f4c46',
    frame_w=0.05,
    mull=(3, 1),
    mull_w=0.06,
    room=1,
    room_bays=1,
    lit=1.0,
    **glow('#7fb8ad', '#ffe2b4', 0.65),
)
shop = dict(
    glass='#8fa09b',
    reflect=0.16,
    frame='#26403a',
    frame_w=0.05,
    mull_w=0.07,
    room=3,
    room_bays=3,
    room_depth=12,
    storey=5.4,
    ceiling=1,
    lit=1.0,
    lamp='#ffdcaa',
    lamp_nits=0.9,
)
flat = dict(
    glass='#86c4b6',
    reflect=0.3,
    metal=0.25,
    frame='#a5d3c5',
    frame_w=0.09,
    mull=(3, 1),
    mull_w=0.1,
    spandrel='#a9d8ca',
    spandrel_h=0.9,
    spandrel_reflect=0.08,
    room=2,
    room_bays=1,
    lit=1.1,
    **glow('#86c4b6', '#ffd6a0', 0.42),
)
sash = dict(
    glass='#77827f',
    reflect=0.2,
    frame='#2b3432',
    frame_w=0.06,
    mull_w=0.05,
    room=3,
    room_bays=2,
    room_depth=9,
    storey=6.2,
    lit=0.8,
    lamp='#ffdcae',
    lamp_nits=0.4,
)


def frame(p, q, y0=0.0):
    """Wall helper: at(u, o) = plan point u metres along the wall from its left end and o in front of it."""
    L = math.dist(p, q)
    d = (A3(q) - p) / L
    m = np.array([-d[1], d[0]])
    return L, lambda u, o=0.0: tuple(A3(p) + d * u + m * o), deg(math.atan2(-d[1], d[0]))


def terminal(lod):
    """Seven rows of wide teal windows between pilasters; on every third bay a dark green bay window three storeys high."""
    b.cap(Polygon(ring(QQ), [offset(QQ, -0.55)]), F1 - 0.9, buff, down=True)
    for p, q in sides(QQ):
        L, at, yaw = frame(p, q)
        n = round(L / 6.12)
        s = L / n
        skin(
            b,
            [p, q],
            F1,
            TOP,
            buff(kind='windows', grid=(s, ST), win=(s - 1.35, 2.3), sill=0.72, reveal=0.22, **W_),
            closed=False,
            v0=F1,
        )
        skin(b, [p, q], F1 - 0.9, F1, buff, closed=False)
        a, c = at(0, -0.5), at(L, -0.5)
        skin(b, [a, c], G - 0.5, F1 - 0.9, glazing(grid=(s / 4, 2.45), **shop), closed=False, v0=G + 0.1)
        for i in range(1, n - 1, 3):  # bay windows
            x0, x1 = s * i + 0.62, s * i + s - 0.62
            y0, y1 = F1 + 3 * ST - 0.1, F1 + 6 * ST + 0.05
            b.prism([at(x0, -0.05), at(x1, -0.05), at(x1, 0.62), at(x0, 0.62)], y0, y1, green, top=green, bottom=green)
            r, t = at(x0 + 0.3, 0.63), at(x1 - 0.3, 0.63)
            w = x1 - x0 - 0.6
            b.quad(
                (r[0], y0 + 0.25, r[1]),
                (t[0], y0 + 0.25, t[1]),
                (t[0], y1 - 0.3, t[1]),
                (r[0], y1 - 0.3, r[1]),
                glazing(
                    grid=(w / 3, 3.38),
                    **(
                        W_
                        | dict(
                            glass='#7fb8ad',
                            frame='#1f3b34',
                            mull=(1, 1),
                            spandrel='#24443c',
                            spandrel_h=0.75,
                            spandrel_reflect=0.12,
                        )
                    ),
                ),
                uv=A3([(0, 0), (w, 0), (w, 10.13), (0, 10.13)]),
            )
        if lod:
            continue
        for i in range(n + 1):
            u = min(max(s * i, 0.42), L - 0.42)
            x, z = at(u)
            with b.at(x, 0, z, yaw=yaw):
                b.box((-0.42, G - 0.6, -0.2), (0.42, TOP + 0.75, 0.42), buff, faces='xXZz', top=cap_)
                b.box((-0.5, TOP + 0.75, -0.3), (0.5, TOP + 0.98, 0.5), cap_)
    flat_roof(b, QQ, TOP + 0.55, gravel, buff, h=0.6, cop=cap_)


X0, X1, Z0, Z1 = -374.4, -327.2, 1414.0, 1531.0
TF = 44.3


def flats(lod):
    """Four floors of glass on the roof: projecting bays alternate with balconies, both ends step back floor by floor."""
    n = 19
    s = (Z1 - Z0) / n
    lo = lambda k: Z0 + 1.6 * k
    hi = lambda k: Z1 - 3.4 * k
    f = glazing(grid=(s, 3.0), **flat)
    if lod:
        for k in range(0, 4, 2):
            b.prism(rect(X0 + 0.7, lo(k), X1 - 0.7, hi(k)), TOP + 3 * k, TOP + 3 * k + 6, f, top=membrane)
        return
    for k in range(4):
        y = TOP + 3 * k
        z0, z1 = lo(k), hi(k)
        core = rect(X0 + 1.5, z0, X1 - 1.5, z1)
        skin(b, core, y, y + 3, f, v0=TOP)
        b.cap(core, y + 3, membrane)
        for i in range(n):
            a, c = max(Z0 + s * i, z0), min(Z0 + s * i + s, z1)
            if c - a < 2.5:
                continue
            for sg, x in ((-1, X0), (1, X1)):
                xi = x - sg * 1.5
                if i % 2 == 0:
                    bx = rect(min(x, xi), a + 0.25, max(x, xi), c - 0.25)
                    skin(b, bx, y, y + 3, glazing(grid=(1.5, 3.0), **(flat | dict(mull=(1, 1), frame_w=0.05))), v0=TOP)
                    b.cap(bx, y + 3, membrane)
                elif k:
                    xo = x + sg * 0.5
                    b.prism(rect(min(xi, xo), a, max(xi, xo), c), y - 0.12, y + 0.1, cap_, top=cap_, bottom=cap_)
    b.prism(rect(X0 + 1.3, lo(3) - 0.2, X1 - 1.3, hi(3) + 0.2), TF, TF + 0.35, aqua, top=membrane, bottom=aqua)


def rail():
    """Balcony railings and the rail on the quay side, pickets by alpha."""
    f = fin('metal_dark', '#9fbdb5', block=(0.12, 1.02), joint=0.025, streaks=0.0)
    n = 19
    s = (Z1 - Z0) / n
    for k in range(1, 4):
        for i in range(1, n, 2):
            a, c = max(Z0 + s * i, Z0 + 1.6 * k), min(Z0 + s * i + s, Z1 - 3.4 * k)
            if c - a < 2.5:
                continue
            for x, xi in ((X0 - 0.47, X0 + 1.5), (X1 + 0.47, X1 - 1.5)):
                p = [(xi, a + 0.05), (x, a + 0.05), (x, c - 0.05), (xi, c - 0.05)]
                skin(b, p, TOP + 3 * k + 0.1, TOP + 3 * k + 1.12, f, closed=False)
                skin(b, p[::-1], TOP + 3 * k + 0.1, TOP + 3 * k + 1.12, f, closed=False)


def top(lod):
    """Clock tower on the street side, plant boxes."""
    x, z = -351.7, 1405.8
    r = rect(x - 3.5, z - 3.5, x + 3.5, z + 3.5)
    b.prism(r, TOP - 0.6, 43.4, buff, top=gravel)
    b.prism(offset(r, 0.35), 43.4, 44.3, cap_, top=cap_, bottom=cap_)
    for c in (
        (-355.1, 1430.4, -350.1, 1435.3, 45.8),
        (-335.8, 1456.3, -330.8, 1462.2, 47.3),
        (-364.7, 1464.4, -359.6, 1470.4, 47.3),
        (-335.4, 1486.2, -330.3, 1492.2, 47.3),
        (-364.3, 1494.4, -359.3, 1500.4, 47.3),
    ):
        b.prism(rect(*c[:4]), 43, c[4], plantbox, top=membrane)
    if lod:
        return
    face = sign('clock', '#dedace', detail=0.1, streaks=0.0)
    for a in range(4):
        with b.at(x, 0, z, yaw=90 * a):
            for sx in (-1, 1):
                b.box(
                    (sx * 3.5 - (0.9 if sx > 0 else 0), TOP, 3.5),
                    (sx * 3.5 + (0.9 if sx < 0 else 0), 43.4, 3.72),
                    buff,
                    faces='xXZ',
                )
            with b.at(0, 39.4, 3.52, R=np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0.0]]).T):
                b.lathe([(2.1, 0.02), (2.1, 0.16), (1.86, 0.16), (1.86, 0.06), (0, 0.06)], cap_, 32)
            with b.at(0, 39.4, 3.6):
                b.poly(
                    [(1.86 * math.cos(t), 1.86 * math.sin(t), 0.0) for t in np.linspace(0, 2 * math.pi, 33)[:-1]],
                    face,
                    up=(0, 0, 1),
                )
                for h in range(12):
                    t = rad(30 * h)
                    r0, r1 = (1.35 if h % 3 == 0 else 1.5), 1.75
                    c, s_ = math.sin(t), math.cos(t)
                    w = 0.07
                    b.quad(
                        (c * r0 + s_ * w, s_ * r0 - c * w, 0.02),
                        (c * r0 - s_ * w, s_ * r0 + c * w, 0.02),
                        (c * r1 - s_ * w, s_ * r1 + c * w, 0.02),
                        (c * r1 + s_ * w, s_ * r1 - c * w, 0.02),
                        dark,
                        n=[(0, 0, 1)] * 4,
                    )
                for t, r1, w in ((rad(136), 0.95, 0.11), (rad(192), 1.5, 0.075)):
                    c, s_ = math.sin(t), math.cos(t)
                    b.quad(
                        (s_ * w - c * 0.25, -c * w - s_ * 0.25, 0.04),
                        (-s_ * w - c * 0.25, c * w - s_ * 0.25, 0.04),
                        (c * r1 - s_ * w * 0.5, s_ * r1 + c * w * 0.5, 0.04),
                        (c * r1 + s_ * w * 0.5, s_ * r1 - c * w * 0.5, 0.04),
                        dark,
                        n=[(0, 0, 1)] * 4,
                    )
            for y in (33.8, 35.2):
                b.box((-1.9, y, 3.5), (1.9, y + 0.9, 3.56), dark)


def quay_canopy():
    """Lean-to of glass along the promenade and the entrance porch on Queens Quay."""
    x, n = -381.95, 17
    s = (1521.0 - 1416.0) / n
    for i in range(n + 1):
        z = 1416.0 + s * i
        b.box((x - 4.5, G - 0.3, z - 0.07), (x - 4.36, 5.0, z + 0.07), green)
        b.sweep([(x, 7.4, z), (x - 4.6, 5.05, z)], [(-0.05, -0.1), (0.05, -0.1), (0.05, 0.1), (-0.05, 0.1)], green)
        b.box((x - 4.45, 4.9, z - 0.05), (x, 5.0, z + 0.05), green)
    b.box((x - 4.55, 4.92, 1416.0), (x - 4.35, 5.1, 1521.0), green)


def porch(lod):
    x0, x1, z = -362.2, -341.2, 1396.6
    b.box((x0, 6.6, z), (x1, 7.5, 1401.2), green, top=membrane)
    g = glazing(grid=(2.1, 2.45), **shop)
    skin(
        b,
        [(x1 - 0.3, 1401.2), (x1 - 0.3, z + 0.4), (x0 + 0.3, z + 0.4), (x0 + 0.3, 1401.2)],
        G - 0.3,
        6.6,
        g,
        closed=False,
        v0=G + 0.1,
    )
    if lod == 0:
        [
            b.box((x - 0.15, G - 0.4, z + 0.1), (x + 0.15, 6.6, z + 0.4), green, faces='xXzZ')
            for x in np.linspace(x0 + 0.3, x1 - 0.3, 6)
        ]


# ------------------------------------------------------------------------------------------------ Harbourfront Centre
# shed and Power Plant
RNG = np.random.default_rng(8)  # which rooms are in use in the evening


def shed(lod):
    """Truck depot turned arts centre: brick piers with big steel windows, a taller hall behind."""

    def side(p, q, y0, y1, pitch, w, rows, lod):
        L, at, _ = frame(p, q)
        n = max(1, round(L / pitch))
        s = L / n
        g = glazing(grid=(0.62, 0.72), **sash)
        G_ = (g, g(lit=0.32), g(lit=0.03))
        if lod or L < pitch * 0.7:
            skin(
                b,
                [p, q],
                y0,
                y1,
                brick(
                    kind='windows', grid=(s, 30), win=(w, rows[-1][1]), sill=rows[-1][0], **(sash | dict(mull=(4, 4)))
                )
                if L > pitch * 0.7
                else brick,
                closed=False,
            )
            return
        b.wall(
            p,
            q,
            y0,
            y1,
            brick,
            [
                Opening(
                    s * i + (s - w) / 2,
                    sill,
                    w,
                    h,
                    depth=0.28,
                    glass=G_[RNG.choice(3, p=(0.4, 0.25, 0.35))],
                    frame=dark,
                    frame_w=0.07,
                    mull=(2, 1),
                    mull_w=0.1,
                    sill=trim,
                )
                for i in range(n)
                for sill, h in rows
            ],
        )
        for i in range(n + 1):
            u = min(max(s * i, 0.35), L - 0.35)
            b.prism(
                [at(u - 0.35, -0.05), at(u + 0.35, -0.05), at(u + 0.35, 0.16), at(u - 0.35, 0.16)],
                y0,
                y1 - 0.5,
                brick,
                top=trim,
            )

    front = [(-535.3, 1361.5), (-534, 1360), (-507.1, 1361.7), (-506, 1362.8)]
    low = [(-563.2, 1361.4), (-535.3, 1361.5), (-535.3, 1380), (-563.3, 1380)]
    for r, y, k in (
        ([*front, (-506, 1379.8), (-539.9, 1380.0), (-539.9, 1361.5)], 13.1, (5.4, 4.0, [(2.7, 3.2), (8.1, 3.0)])),
        (low, 6.8, (4.7, 3.6, [(2.5, 2.9)])),
        (
            [(-540.2, 1379.8), (-502, 1379.7), (-501.5, 1435.1), (-540, 1435.1)],
            16.6,
            (6.2, 4.4, [(2.7, 3.4), (10.2, 4.0)]),
        ),
        ([(-525, 1434.7), (-506.5, 1434.7), (-506.6, 1459.5), (-525, 1459.4)], 10.0, (6.1, 5.0, [(2.5, 5.0)])),
        (
            [(-539.4, 1435), (-524.9, 1434.9), (-524.8, 1459.3), (-522.3, 1459.4), (-522.4, 1465.6), (-539.4, 1465.4)],
            8.0,
            (6.0, 4.8, [(2.5, 4.0)]),
        ),
        ([(-543.4, 1379.9), (-540, 1379.9), (-540, 1435.1), (-543.2, 1435.1)], 6.1, (5.5, 4.2, [(2.6, 2.8)])),
        ([(-506.1, 1363.9), (-502.6, 1364.0), (-502.5, 1379.7), (-506, 1379.8)], 5.7, (4.0, 3.0, [(2.5, 2.4)])),
    ):
        for p, q in sides(r):
            side(p, q, 0, y, *k, lod if y != 6.1 else 1)
        flat_roof(b, r, y, gravel, brick, h=0.5, cop=trim)
        b.cornice(r, y - 0.55, [(0, 0), (0.14, 0.06), (0.14, 0.3), (0, 0.36)], trim) if lod == 0 else None
    b.prism(rect(-526.0, 1398.2, -518.6, 1410.2), 16, 19.8, metal, top=membrane)
    b.prism(rect(-536.0, 1418.0, -530.0, 1428.0), 16, 18.6, metal, top=membrane)
    b.box((-528.5, 5.6, 1357.6), (-512.5, 6.1, 1361.6), steel, top=membrane)
    skin(
        b,
        [(-513.2, 1361.4), (-513.2, 1360.3), (-527.8, 1360.0), (-527.8, 1361.4)],
        0,
        5.6,
        glazing(grid=(1.82, 2.6), **(sash | dict(frame='#c3c7c5'))),
        closed=False,
        v0=G,
    )  # entrance on Queens Quay
    if lod == 0:
        [b.box((x - 0.1, G - 0.4, 1357.9), (x + 0.1, 5.6, 1358.1), steel) for x in (-528.0, -520.5, -513.0)]


def plant(lod):
    """The Power Plant of 1926: boiler house, theatre in the old ice house, tapering chimney."""
    tall = lambda h, sill, s=4.7: brick(
        kind='windows', grid=(s, 30), win=(2.6, h), sill=sill, reveal=0.3, **(sash | dict(mull=(4, 8)))
    )
    for r, y, f in (
        ([(-490.4, 1445.9), (-453.5, 1446.2), (-453.1, 1467.4), (-489.5, 1467.7)], 9.9, tall(4.8, 3.0)),
        (rect(-486, 1450.5, -457.9, 1463.5), 17.1, tall(4.2, 11.6)),
        (rect(-483.4, 1463.5, -457.7, 1484.1), 9.9, tall(4.8, 3.0)),
        (rect(-483.3, 1463.5, -465.2, 1484), 12.5, brick),
    ):
        b.prism(r, 0, y, f, top=gravel)
        b.prism(offset(r, 0.1), y - 0.25, y + 0.2, trim, top=gravel, bottom=trim)
    south = [(-494.4, 1484.0), (-457.7, 1489.5), (-457.2, 1520.0), (-494.2, 1514.4)]
    skin(b, south, 0, 9.2, glazing(grid=(2.05, 2.45), **(sash | dict(frame='#8f9896', storey=7.3))), v0=1.85)
    b.prism(offset(south, 0.25), 9.2, 9.8, steel, top=membrane, bottom=steel)
    b.prism(rect(-485.3, 1490.6, -464.6, 1505.0), 9, 13.6, metal, top=membrane)
    b.lathe(
        [(1.7, 0), (1.25, 32.9), (1.42, 33.3), (1.42, 34.4), (0.95, 34.4), (0.95, 31)],
        brick(lift=1.6, joint=0.02, joint_dark=0.15),
        20 if lod == 0 else 8,
        cx=-460.65,
        cz=1487.05,
    )
    b.lathe(
        [(1.36, 27.0), (1.42, 27.0), (1.42, 27.5), (1.36, 27.5)], trim, 20 if lod == 0 else 8, cx=-460.65, cz=1487.05
    )


for lod in (0, 1):
    with b.part('terminal', lod, refine=3.0 if lod == 0 else False):
        terminal(lod)
        porch(lod)
    with b.part('flats', lod, refine=3.0 if lod == 0 else False):
        flats(lod)
        top(lod)
    with b.part('centre', lod, refine=2.5 if lod == 0 else False):
        shed(lod)
        plant(lod)
with b.part('canopy', 0, refine=False):
    quay_canopy()
with b.part('glass', 0, surface='landmark_clear', refine=False, bake=False):
    b.quad(
        (-386.5, 5.12, 1416.0),
        (-386.5, 5.12, 1521.0),
        (-381.95, 7.45, 1521.0),
        (-381.95, 7.45, 1416.0),
        fin(
            'metal_dark',
            '#101214',
            kind='glass',
            streaks=0.0,
            glass='#b8d8cd',
            reflect=0.14,
            opacity=0.22,
            grid=(1.03, 1.28),
            frame='#2c4a42',
            frame_w=0.0,
            mull_w=0.06,
        ),
    )
with b.part('rail', 0, surface='landmark_cut', refine=False, bake=False):
    rail()
with b.part('names', 0, refine=False, bake=False):
    s = sign('sign', '#e6e2d8')
    with b.at(-351.7, 6.72, 1396.58, yaw=180):
        b.text("QUEEN'S QUAY TERMINAL", s, size=0.6, depth=0.08, font='LibreFranklin', weight=700, tracking=0.06)
    with b.at(-520.6, 13.25, 1360.75, yaw=180 - 3.6):
        b.text(
            'HARBOURFRONT CENTRE',
            s,
            size=1.35,
            depth=0.22,
            font='LibreFranklin',
            weight=700,
            tracking=0.04,
            side=steel,
            back=True,
        )
        [b.box((x - 0.04, -0.15, 0.02), (x + 0.04, 0.5, 0.14), steel) for x in np.linspace(-9.5, 9.5, 9)]
    with b.at(-472.0, 10.4, 1450.42, yaw=180):
        b.text('THE POWER PLANT', s, size=0.85, depth=0.08, font='LibreFranklin', weight=700, tracking=0.08)

for x in np.linspace(-360.5, -343.0, 6):
    b.flood((x, 6.5, 1397.6), (0, -1, -0.1), 520, reach=12, inner=35, outer=78)
    b.spark((x, 6.55, 1397.4), 'lamp', 0.16, dir=(0, -1, 0))
for i in range(0, 17, 2):
    z = 1419.0 + 6.18 * i
    b.flood((-384.2, 4.8, z), (0, -1, 0), 420, reach=10, inner=35, outer=78)
    b.spark((-384.2, 4.85, z), 'lamp', 0.16)
for a in range(4):
    c, s_ = [(0, 1), (1, 0), (0, -1), (-1, 0)][a]
    b.flood((-351.7 + c * 6.5, 33.2, 1405.8 + s_ * 6.5), (-c * 0.35, 1, -s_ * 0.35), 900, reach=16, inner=20, outer=50)
for x in np.linspace(-526.0, -515.0, 4):
    b.flood((x, 5.5, 1358.8), (0, -1, 0), 380, reach=10, inner=35, outer=78)
    b.spark((x, 5.55, 1358.4), 'lamp', 0.14, dir=(0, -1, 0))
b.solid(QQ, TOP, buff)
b.solid(rect(X0 + 1, Z0 + 3, X1 - 1, Z1 - 6), TF, aqua)
b.solid(MAIN, 9.0, brick)
b.solid(rect(-540, 1380, -502, 1435), 16.6, brick)
b.solid(rect(-539, 1362.5, -506.5, 1380), 13.1, brick)
b.solid(PLANT, 9.8, brick)
b.solid(rect(-486, 1450.5, -457.9, 1463.5), 17.1, brick)
b.collide(QQ, 0, 30)
b.collide(MAIN, 0, 14)
b.collide(PLANT, 0, 14)
b.collide(rect(-362.2, 1396.8, -341.2, 1402), 0, 7)
b.save()
