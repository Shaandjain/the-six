"""First Canadian Place (1975, new glass skin 2012): 72 storeys of white glass bands, a square with its corners cut back, two masts, and the white podium at King and Bay.
World coordinates; plan and podium levels from the City massing (2620, shared with other buildings of the block, so only footprints are replaced). Heights above King Street were solved from two photos (docs/research/landmarks.md 5.7): roof 285 m, plant 290 m, masts 350 and 348 m; the published 298 and 355 count from below the street."""

import os, sys

sys.path[:0] = [os.path.join(os.path.dirname(__file__), '..'), os.path.dirname(__file__)]
from common import *
from towers import *

FOOT = [
    (-212.5, 345.5),
    (-175.5, 345.5),
    (-175.5, 294.6),
    (-74.2, 294.6),
    (-74.2, 317.6),
    (-57.4, 337.8),
    (-57.4, 356.2),
    (-24, 356.2),
    (-24, 421),
    (-212.5, 421),
]
b = Landmark(
    'first_canadian_place',
    'First Canadian Place',
    osm=[27767627, 289330446, 61429747],
    footprints=[FOOT],
    near=420,
    ao=8,
    ground=9.0,
)
b.channel('letters', '#4f86ff', nits=70)
b.channel('beacon', '#ff2a12', nits=9000, on='night')
b.channel('soffit', '#fff0d4', nits=200, on='windows')

X0, Z0, X1, Z1, C = -150.7, 357.4, -92.3, 412.8, 4.85
BASE, ROOF, PLANT, F = 18.7, 294.3, 299.5, 4.0
BLANK = 12.3
T = [
    (X0 + C, Z0),
    (X1 - C, Z0),
    (X1 - C, Z0 + C),
    (X1, Z0 + C),
    (X1, Z1 - C),
    (X1 - C, Z1 - C),
    (X1 - C, Z1),
    (X0 + C, Z1),
    (X0 + C, Z1 - C),
    (X0, Z1 - C),
    (X0, Z0 + C),
    (X0 + C, Z0 + C),
]
white = '#d8dcdd'
band = glazing(
    glass='#5d5247',
    reflect=0.3,
    grid=(1.524, F),
    frame='#c5c9ca',
    frame_w=0.022,
    frame_rough=0.3,
    mull_w=0.05,
    spandrel_h=2.42,
    spandrel=white,
    spandrel_rough=0.14,
    spandrel_reflect=0.16,
    wobble=0.25,
    room=1,
    room_bays=5,
    room_depth=12,
    lit=1.0,
    lamp='#ffe4b8',
    lamp_nits=1.0,
    blinds=0.25,
)
bronze = glazing(
    glass='#51463a',
    reflect=0.26,
    grid=(1.62, F),
    frame='#1d1a17',
    frame_w=0.05,
    mull_w=0.08,
    spandrel_h=1.2,
    spandrel='#211d19',
    spandrel_rough=0.15,
    spandrel_reflect=0.2,
    room=1,
    room_bays=3,
    room_depth=8,
    lit=1.0,
    lamp='#ffdfae',
    lamp_nits=1.1,
    blinds=0.1,
)
panel = fin(
    'marble',
    white,
    block=(1.524, 1.33),
    joint=0.018,
    joint_dark=0.35,
    tone=0.03,
    rough=0.2,
    sheen=0.1,
    streaks=0.08,
    macro=0.04,
)
plain = panel(block=(0, 0))
louvre = fin('metal_dark', '#34302b', rib=0.25, rib_shape=1, rib_axis=1, rib_slope=0.9)
roof = fin('roof_gravel', '#a29e95')
mast = fin('steel', '#8d9194', rough=0.5)
MASTS = ((-129, 392, 359.3), (-113.5, 378, 357.3))
reds, whites = (fin('metal_panel', c, rough=0.5, detail=0.3, streaks=0.0) for c in ('#a3322a', '#d5d5d0'))
shop = glazing(
    glass='#6d6a62',
    reflect=0.2,
    grid=(3.048, 5.6),
    frame='#2a2520',
    frame_w=0.05,
    room=3,
    storey=6.1,
    ceiling=1,
    room_depth=12,
    lit=1.0,
    lamp='#ffe2b4',
    lamp_nits=0.7,
)
low = glazing(
    glass='#5d564d',
    reflect=0.24,
    grid=(3.048, 4.2),
    frame='#2a2520',
    frame_w=0.04,
    mull=(2, 1),
    mull_w=0.05,
    spandrel_h=2.0,
    spandrel=white,
    spandrel_rough=0.2,
    spandrel_reflect=0.1,
    room=1,
    lit=1.0,
    lamp='#ffe2b4',
    lamp_nits=0.9,
)


def tower(lod):
    top = ROOF - BLANK
    n = round((top - BASE) / F)
    f = (top - BASE) / n
    for i, (p, q) in enumerate(sides(T)):
        notch = math.dist(p, q) < 6
        L = math.dist(p, q)
        g = bronze if notch else band
        g = g(grid=(g.st['grid'][0], round(f, 4)))
        m = g.st['grid'][0]
        U = round(L / m) * m
        y1 = ROOF if notch else top
        b.quad(
            (p[0], BASE, p[1]),
            (q[0], BASE, q[1]),
            (q[0], y1, q[1]),
            (p[0], y1, p[1]),
            g,
            uv=[(0, 0), (U, 0), (U, y1 - BASE), (0, y1 - BASE)],
        )
        if not notch:
            skin(b, [p, q], top, ROOF, panel, closed=False)
            skin(b, [p, q], 7.9, BASE, shop(grid=(3.048, 5.4), storey=11.3), closed=False, v0=7.9)
        else:
            skin(b, [p, q], 8, BASE, bronze, closed=False)
    P = Polygon(T)
    if lod:
        b.cap(P, ROOF, roof)
    else:
        flat_roof(b, T, ROOF, roof, plain, h=1.6, t=0.5)
        for i, (p, q) in enumerate(sides(T)):  # slim white edges where the bands stop at the cut corners
            if math.dist(p, q) > 6:
                t = (A3(q) - p) / math.dist(p, q)
                [
                    b.box((e[0] - 0.16, BASE, e[1] - 0.16), (e[0] + 0.16, ROOF, e[1] + 0.16), plain, faces='xXzZ')
                    for e in (A3(p) + t * 0.12, A3(q) - t * 0.12)
                ]
    b.prism(
        rect(-136.6, 371.0, -106.3, 399.2),
        ROOF - 1.6,
        PLANT,
        plain(color='#c9ccca') if lod else panel(color='#c9ccca'),
        top=roof,
    )
    for x, z, h in MASTS:
        lattice(b, x, z, PLANT, h - 9, 1.7, 1.0, (reds, whites), band=4, lod=lod)
        b.lathe([(0.16, h - 9.2), (0.13, h - 1), (0.02, h)], whites, 4 if lod else 6, cx=x, cz=z)
    b.lathe([(0.3, PLANT), (0.24, 330), (0.05, 347)], whites, 4 if lod else 8, cx=MASTS[1][0] + 2.6, cz=MASTS[1][1])
    if lod:
        return
    for x, z, w, d, y in (
        (-133, 366, 5, 3, 1.6),
        (-120, 404, 8, 3.4, 2.4),
        (-100, 386, 3, 9, 2.0),
        (-143, 385, 3, 8, 2.2),
        (-110, 362.5, 7, 3, 1.4),
    ):
        b.box((x - w / 2, ROOF - 1.6, z - d / 2), (x + w / 2, ROOF + y, z + d / 2), louvre)
    for x, z, h in MASTS:
        for dx, dz in ((1, 0), (-0.5, 0.87), (-0.5, -0.87)):
            b.tube([(x + 7 * dx, PLANT, z + 7 * dz), (x, PLANT + 34, z)], 0.035, mast, seg=3)
        for y, a in ((311, 40), (318, 200), (326, 120), (334, 300)):
            b.lathe(
                [(0.05, y), (0.75, y), (0.8, y + 0.1), (0.8, y + 0.5), (0.05, y + 0.55)],
                whites,
                10,
                cx=x + 1.5 * math.cos(rad(a)),
                cz=z + 1.5 * math.sin(rad(a)),
            )  # dishes
    y = PLANT + 1.1
    b.sweep(
        [(-137, y, 371), (-137, y, 399.6), (-106, y, 399.6), (-106, y, 370.6), (-137, y, 370.6)],
        [(-0.03, -0.03), (0.03, -0.03), (0.03, 0.03), (-0.03, 0.03)],
        mast,
    )


P1 = [(-75.1, 414.1), (-177.0, 414.1), (-177.0, 379.3), (-210.8, 379.3), (-210.8, 347.0), (-75.1, 347.0)]
P2 = [
    (-174.8, 354.0),
    (-174.8, 295.0),
    (-131.7, 295.0),
    (-131.7, 311.4),
    (-110.8, 311.4),
    (-110.8, 296.7),
    (-73.7, 296.7),
    (-73.7, 306.4),
    (-72.2, 306.4),
    (-72.2, 338.2),
    (-56.8, 338.2),
    (-56.8, 357.2),
    (-77.3, 357.2),
    (-77.3, 413.0),
    (-86.0, 413.0),
    (-92, 403.6),
    (-92, 357.0),
    (-146.4, 357.0),
    (-146.4, 354.0),
]
P3 = [
    (-215.8, 306.5),
    (-225.1, 306.6),
    (-225.1, 355.4),
    (-236.8, 355.4),
    (-236.7, 373.1),
    (-227.3, 373.1),
    (-227.1, 401.4),
    (-236.5, 401.8),
    (-236.4, 413.7),
    (-222.7, 413.6),
    (-223.0, 376.6),
    (-212.8, 376.5),
    (-212.8, 382.4),
    (-184.9, 382.2),
    (-184.7, 414.1),
    (-176.9, 414.1),
    (-176.9, 379.4),
    (-210.7, 379.4),
    (-210.7, 347.1),
    (-211.8, 352.5),
    (-215.6, 352.5),
]
P4 = (-131.6, 300.5, -110.9, 311.5)
K = (-77.1, 357.1, -28.7, 416.6)
O = (-77.3, 357.0, -24.6, 420.4)


def podium(lod):
    Tp = Polygon(T)
    for P, y1 in ((P1, 18.7), (P2, 21.4), (P3, 18.7)):
        g = Polygon(P).difference(Tp.buffer(0.05, join_style='mitre'))
        g = max(polys(g), key=lambda p: p.area)
        R = ring(g)
        skin(b, R, 7.5, 14.1, shop, 3.048, v0=8.5)
        skin(b, R, 14.1, y1, panel(block=(1.524, y1 / 2 - 7.05)), 1.524)
        b.cap(g, y1 - (0.9 if lod == 0 else 0), roof)
        if lod == 0:
            I = max(polys(g.buffer(-0.4, join_style='mitre')), key=lambda p: p.area)
            b.cap(Polygon(R, [ring(I)]), y1, plain)
            G = np.r_[ring(I), ring(I)[:1]][::-1]
            b.patch(np.stack([np.c_[G[:, 0], np.full(len(G), v), G[:, 1]] for v in (y1 - 0.9, y1)]), plain, crease=10)
            for y in (14.1,):
                b.sweep(
                    np.c_[R[:, 0], np.full(len(R), y), R[:, 1]],
                    [(-0.02, -0.35), (0.28, -0.35), (0.28, 0.1), (-0.02, 0.1)],
                    plain,
                    closed=True,
                    crease=10,
                )
    # banking hall at the corner of King and Bay: glass set back under a white slab
    skin(
        b,
        rect(*K),
        7.5,
        21.4,
        low(grid=(3.048, 13.4), spandrel_h=0.0, room=3, storey=13.9, ceiling=1, room_depth=18, mull=(2, 3)),
        v0=8.0,
    )
    b.prism(rect(*O), 21.4, 25.0, panel(block=(1.524, 1.8)), bottom=plain, top=None if lod == 0 else roof)
    skin(b, rect(*P4), 8.5, 19.2, shop(grid=(3.048, 5.0), storey=10.0), v0=9.2)
    b.prism(rect(*P4), 19.2, 20.2, panel, top=roof)  # glass entrance in the notch on Adelaide Street
    if lod:
        return
    flat_roof(b, rect(*O), 25.0, roof, plain, h=0.8, t=0.4)
    for i in range(7):
        z = 360 + 9.6 * i
        b.box((-26.4, 7.5, z - 0.55), (-25.2, 21.4, z + 0.55), panel(block=(0, 1.4)), faces='xXzZ')
    for i in range(1, 6):
        x = -77.3 + 8.78 * i
        b.box((x - 0.55, 7.5, 418.6), (x + 0.55, 21.4, 419.8), panel(block=(0, 1.4)), faces='xXzZ')
    for i in range(13):
        for x, z in (((-26.6, 359 + 4.8 * i),) if i < 13 else ()) + (((-74 + 4.1 * i, 418.5),) if i < 12 else ()):
            b.box((x - 0.15, 21.37, z - 0.15), (x + 0.15, 21.38, z + 0.15), sign('soffit', '#dcdcd6'), faces='y')
    b.box(
        (-118.0, 13.2, 414.1), (-104.0, 13.9, 419.5), bronze(kind='solid', color='#2a2520'), top=roof
    )  # canopy over the King Street doors


for lod in (0, 1):
    with b.part('tower', lod, refine=5.0 if lod == 0 else False):
        tower(lod)
    with b.part('podium', lod, refine=3.0 if lod == 0 else False):
        podium(lod)
    with b.part('letters', lod, bake=False, refine=False):  # plain letters, no emblem
        ink = sign('letters', '#1b4fa0')
        for x, z, yaw in (
            (X0 + C + 9.3, Z1, 0),
            (X1, Z1 - C - 9.3, 90),
            (X1 - C - 9.3, Z0, 180),
            (X0, Z0 + C + 9.3, 270),
        ):
            with b.at(x, ROOF - 8.4, z, yaw=yaw):
                b.text('BMO', ink, size=5.6, depth=0.3, font='LibreFranklin', weight=700, tracking=0.02)
for x, z, h in MASTS:
    b.spark((x, h + 0.1, z), 'beacon', 0.3, blink=0.67)
    b.spark((x, (PLANT + h) / 2, z + 1.0), 'beacon', 0.2)
b.solid(T, ROOF, band(kind='solid', color='#a9a9a4'))
b.solid(rect(-136.6, 371.0, -106.3, 399.2), PLANT, plain)
b.solid(P1, 18.7, plain)
b.solid(P2, 21.4, plain)
b.solid(P3, 18.7, plain, inset=0.2)
b.collide(P3, 5, 18)
b.solid(rect(*K), 25, plain)
b.collide(
    [
        (-210.8, 347),
        (-174.8, 347),
        (-174.8, 295),
        (-73.7, 295),
        (-73.7, 338.2),
        (-56.8, 338.2),
        (-56.8, 357.1),
        (-28.7, 357.1),
        (-28.7, 416.6),
        (-77.1, 416.6),
        (-77.1, 414.1),
        (-177, 414.1),
        (-177, 379.3),
        (-210.8, 379.3),
    ],
    5,
    22,
)
for i in range(7):
    z = 360 + 9.6 * i
    b.collide(rect(-26.4, z - 0.55, -25.2, z + 0.55), 6, 21)
for i in range(1, 6):
    x = -77.3 + 8.78 * i
    b.collide(rect(x - 0.55, 418.6, x + 0.55, 419.8), 6, 21)
b.save()
