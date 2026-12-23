"""SkyWalk (1989): the glass passage that carries people from Union Station over York Street, along the rail corridor and across the tracks to the CN Tower.
World coordinates. Outlines from OpenStreetMap, levels from the City massing (50G_SOUTH_2 no. 6), the look of the tubes and piers from a photo taken above the tracks."""

import os, sys

sys.path[:0] = [os.path.join(os.path.dirname(__file__), '..'), os.path.dirname(__file__)]
from common import *
from towers import *

CROSS = [(-476.1, 830.4), (-476.1, 871.0), (-521.5, 901.0), (-555.0, 901.0)]
UND, EAVE = 16.2, 21.0  # middle line of the tube over the tracks, its underside and roof edge
b = Landmark(
    'skywalk',
    'SkyWalk',
    osm=[366983679, 660356046, 951773296, 951773300, 1558392492, 1558392493, 1558392494, 1558392495, 1558392501],
    near=280,
    ao=5,
    ground=4.6,
    footprints=[
        [
            (-491.5, 795.5),
            (-343, 795.5),
            (-326, 803.6),
            (-299.6, 803.6),
            (-299.6, 822),
            (-343, 823.4),
            (-438.6, 830.6),
            (-491.5, 830.6),
        ],
        ring(LineString(CROSS).buffer(5.6, cap_style='flat', join_style='mitre')),
    ],
)
b.lods[1] = 1100.0
b.channel('glow', '#ffe4bf', nits=7, on='street')
b.channel('sign', '#eaf2ff', nits=22)
b.channel('flood', '#ffe2ba', on='street')
b.channel('lamp', '#ffe2ba', nits=1500, on='street')

alu = fin('metal_panel', '#b9bcba', detail=0.3, streaks=0.3, grime=0.5, rough=0.45)
sill = fin('precast', '#b3aea2', block=(4.5, 0), joint=0.025, joint_dark=0.4, stagger=0.0, streaks=0.5, grime=0.5)
girder = fin('concrete', '#6f6d68', block=(4.5, 0), joint=0.03, joint_dark=0.3, stagger=0.0, streaks=0.2)
conc = fin('concrete', '#a9a498', lift=1.5, joint=0.012, joint_dark=0.16, streaks=0.5, grime=0.5)
base = fin('concrete_rough', '#a29c8f', streaks=0.45)
ribbed = fin('metal_panel', '#33373a', rib=0.3, rib_shape=1, rib_slope=0.6, streaks=0.25)
dark = fin('metal_dark', '#26282a', rib=0.14, rib_axis=1, rib_shape=1, rib_slope=0.7)
roof = fin('roof_membrane', '#a3a39e', block=(2.4, 40), joint=0.04, joint_dark=0.15)
stone = fin('precast', '#b5ae9f', block=(1.5, 1.0), joint=0.015, joint_dark=0.35, streaks=0.3)
g = dict(
    frame='#b4b8b6',
    frame_w=0.0,
    mull_w=0.075,
    frame_rough=0.4,
    room=3,
    room_bays=3,
    lamp='#ffe6c4',
    lamp_nits=0.75,
    lit=1.0,
    wobble=0.35,
)
side = glazing(grid=(1.5, 1.68), glass='#57656d', reflect=0.22, room_depth=9.0, storey=5.2, ceiling=1, **g)
tall = glazing(grid=(1.6, 1.9), glass='#6c7d82', reflect=0.2, room_depth=12.0, storey=9.8, **g)
drum = glazing(grid=(1.5, 1.7), glass='#5f7076', reflect=0.22, room_depth=6.0, storey=5.1, **(g | dict(lamp_nits=0.5)))
vault = sign(
    'glow',
    '#8d9593',
    block=(1.5, 1.18),
    joint=0.075,
    joint_dark=-0.55,
    stagger=0.0,
    detail=0.25,
    streaks=0.15,
    grime=0.5,
    rough=0.3,
    sheen=0.25,
    tone=0.05,
)
shell = sign(
    'glow',
    '#b2b7b5',
    block=(1.5, 0),
    joint=0.06,
    joint_dark=0.35,
    stagger=0.0,
    detail=0.25,
    streaks=0.4,
    grime=0.5,
    rough=0.38,
    sheen=0.15,
    tone=0.02,
    bright=0.7,
)


def dome(w, y0, h, n, e=0.0):
    """Half ellipse as an open section, right to left, e = overhang."""
    return [((w + e) * math.cos(a), y0 + h * math.sin(a)) for a in np.linspace(0, math.pi, n + 1)]


def passage(path, wl, wr, lod, y0=UND, ys=17.35, ye=EAVE, rise=1.75, top=shell, bay=4.5):
    """Tube along a plan path: girder with a concrete sill, two rows of panes between slim posts, a curved roof. wl/wr = half widths left and right of the path."""
    P = [(x, 0, z) for x, z in path]
    k = dict(closed=False, sec_closed=False, caps=False)
    c, w = (wr - wl) / 2, (wl + wr) / 2
    b.sweep(P, [(-wl, y0 + 0.35), (-wl + 0.5, y0), (wr - 0.5, y0), (wr, y0 + 0.35)], girder, **k)
    b.sweep(P, [(wr, y0 + 0.35), (wr, ys)], sill, **k)
    b.sweep(P, [(-wl, ys), (-wl, y0 + 0.35)], sill, **k)
    b.sweep(P, [(wr - 0.06, ys), (wr - 0.06, ye)], side, **k)
    b.sweep(P, [(-wl + 0.06, ye), (-wl + 0.06, ys)], side, **k)
    b.sweep(P, [(c + a, y) for a, y in dome(w, ye + 0.22, rise, 10 if lod == 0 else 4, 0.12)], top, **k)
    for s, o in ((1, wr), (-1, wl)):
        q = [
            (s * (o - 0.1), ye - 0.1),
            (s * (o + 0.16), ye - 0.1),
            (s * (o + 0.16), ye + 0.24),
            (s * (o - 0.1), ye + 0.24),
        ]
        b.sweep(P, q if s > 0 else q[::-1], alu)
    if lod:
        return
    L = LineString(path)
    for i in range(1, round(L.length / bay)):  # posts and the arched ribs above them
        q, r = A3(L.interpolate(i * bay).coords[0]), A3(L.interpolate(i * bay + 0.05).coords[0])
        d = unit(r - q)
        yaw = deg(math.atan2(-d[1], d[0]))
        with b.at(q[0], 0, q[1], yaw=yaw):
            b.box((-0.07, ys, wr - 0.1), (0.07, ye, wr + 0.05), alu, faces='xXZ')
            b.box((-0.07, ys, -wl - 0.05), (0.07, ye, -wl + 0.1), alu, faces='xXz')
            b.sweep(
                [(0, y, c + a) for a, y in dome(w, ye + 0.24, rise + 0.05, 10, 0.12)],
                [(-0.05, -0.03), (0.05, -0.03), (0.05, 0.06), (-0.05, 0.06)],
                alu,
                caps=False,
                up=(1, 0, 0),
            )


def gable(x, z0, z1, y0, ye, h, f, s, lod, n=14):
    """Arched glass end wall of the vault, s = side it faces along x."""
    c, w = (z0 + z1) / 2, (z1 - z0) / 2
    q = [(x, y0, z0), (x, y0, z1)] + [
        (x, ye + h * math.sin(a), c + w * math.cos(a)) for a in np.linspace(0, math.pi, n + 1 if lod == 0 else 7)
    ]
    P = A3(q)
    u = (P[:, 2] - z0) * s
    b.emit(P, np.tile((s, 0, 0), (len(P), 1)), np.c_[u, P[:, 1] - y0], tri2d([np.c_[P[:, 2], P[:, 1]]]), f)
    if lod == 0:
        a = [
            (x + s * 0.06, ye + (h + 0.05) * math.sin(t), c + (w + 0.05) * math.cos(t))
            for t in np.linspace(0, math.pi, n + 1)
        ]
        b.tube(a, 0.16, alu, seg=6)
        b.box((x - 0.1, ye - 0.12, z0), (x + 0.1, ye + 0.12, z1), alu)


TRACKS = [
    (-476.1, 845.5, 90, 9.0),
    (-476.1, 869.5, 73, 8.86),
    (-501.0, 887.5, 57, 8.85),
    (-523.0, 901.0, 16, 8.89),
    # x, z, yaw and level of the rail deck under each pier; the third one stands on the bridge over Lower Simcoe Street,
    # not in its lanes
]
SIMCOE = [(-514.2, 820.3, 0, 4.9), (-491.4, 820.3, 0, 4.3)]  # on both pavements of that street


def pier(x, z, yaw, lod, g0=8.6, top=UND, w=6.6):
    """Concrete T: flared head, slim shaft, heavier foot with bevelled shoulders."""
    with b.at(x, 0, z, yaw=yaw):
        s = lambda y, a, c: [(-c, y, a), (c, y, a), (c, y, -a), (-c, y, -a)]
        b.loft(
            [
                s(g0 - 0.8, 1.75, 1.45),
                s(g0 + 1.9, 1.75, 1.45),
                s(g0 + 2.35, 1.2, 0.95),
                s(top - 2.1, 1.2, 0.95),
                s(top - 2.1, 1.3, 1.1),
                s(top - 0.95, w / 2, 1.1),
                s(top, w / 2, 1.1),
            ],
            conc,
            crease=12,
        )


def main(lod):
    """Passage beside the rail corridor: tall glazed vault to the north, flat-roofed aisle to the south, service rooms below."""
    X0, X1 = -488.3, -325.0
    Z0, Z1, Z2 = 804.9, 816.2, 821.6
    k = dict(closed=False, sec_closed=False, caps=False)
    mid, w = (Z0 + Z1) / 2, (Z1 - Z0) / 2
    P = [(X0, 0, mid), (X1, 0, mid)]
    b.box((X0, 14.3, Z0), (X1, 15.3, Z2), girder, faces='xXyzZ')
    for a, c in (((X1, Z0), (X0, Z0)), ((X0, Z2), (X1, Z2)), ((X0, Z0), (X0, Z2))):
        skin(b, [a, c], 15.3, 16.4, sill, closed=False)
        skin(b, [a, c], 16.4, 20.6, side(grid=(1.5, 2.1)), closed=False, v0=16.4)
    b.sweep(P, dome(w, 20.7, 5.8, 14 if lod == 0 else 6), vault, **k)
    gable(X0, Z0, Z1, 20.6, 20.7, 5.8, side(grid=(1.5, 1.45), storey=9.0), -1, lod)
    gable(X1, Z0, Z1, 20.6, 20.7, 5.8, side(grid=(1.5, 1.45), storey=9.0), 1, lod)
    b.quad((X0, 20.75, Z2), (X1, 20.75, Z2), (X1, 20.75, Z1), (X0, 20.75, Z1), roof)
    for z, s in ((Z0, -1), (Z2, 1)):
        b.box((X0 - 0.1, 20.5, z - 0.12), (X1, 20.85, z + 0.12), alu)
    b.box((X0 - 0.12, 20.5, Z0), (X0 + 0.1, 20.85, Z2), alu)
    b.box((-470.0, 2.0, 808.4), (X1, 14.3, Z2 - 0.1), ribbed if lod else base, faces='xXzZ')  # what stands below
    if lod == 0:
        for i, x in enumerate(np.arange(-466.0, X1 - 4, 11.5)):
            pier(x, 806.6, 90, 0, g0=max(3.0, ground_y(x, 803.0)), top=14.3, w=4.0)
            d = 808.38
            y = 3.0
            b.quad((x + 8.6, y, d), (x + 3.0, y, d), (x + 3.0, 8.4, d), (x + 8.6, 8.4, d), dark if i % 3 else stone)
            b.quad((x + 8.6, 9.6, d), (x + 3.0, 9.6, d), (x + 3.0, 11.6, d), (x + 8.6, 11.6, d), dark)
        for i in range(1, round((X1 - X0) / 4.5)):
            x = X0 + i * 4.5
            b.sweep(
                [(x, 20.7 + y, mid + a) for a, y in dome(w, 0, 5.85, 14, 0.04)],
                [(-0.05, -0.03), (0.05, -0.03), (0.05, 0.07), (-0.05, 0.07)],
                alu,
                caps=False,
                up=(1, 0, 0),
            )
            for z, s in ((Z0, -1), (Z2, 1)):
                b.box((x - 0.07, 16.4, z - 0.05), (x + 0.07, 20.5, z + 0.05), alu, faces='xXZ' if s > 0 else 'xXz')


def stairs(lod):
    """Glass stair drums towards Station Street, the three-storey one at the west end and the entrance on York Street."""
    n = 6 if lod == 0 else 3
    for x0, x1, s in ((-440.5, -431.5, -1), (-353.0, -344.0, 1)):
        c = (x0 + 4.2 if s < 0 else x1 - 4.2, 801.2)
        r = [(c[0] + s * 4.2 * math.sin(t), c[1] - 4.2 * math.cos(t)) for t in np.linspace(0, math.pi / 2, n + 1)]
        q = r + [(r[-1][0], 805.0), (x1 if s < 0 else x0, 805.0), (x1 if s < 0 else x0, 797.0)]
        y = ground_y((x0 + x1) / 2, 796.0) - 0.4
        b.prism(q, 1.5, y + 1.0, stone)
        skin(b, q, y + 1.0, 16.6, drum, v0=y + 1.0)
        b.prism(offset(q, 0.15), 16.6, 17.0, alu, top=roof, bottom=alu)
    q = rect(-482.9, 797.9, -471.8, 805.4)
    y = ground_y(-477, 796.0) - 0.4
    b.prism(q, 1.5, y + 1.2, stone)
    skin(b, q, y + 1.2, 24.9, tall, v0=y + 1.2)
    b.prism(offset(q, 0.2), 24.9, 25.6, alu, top=roof, bottom=alu)
    b.prism(rect(-482, 821.6, -470.3, 830.5), 14.2, 16.4, girder, bottom=girder)
    skin(b, rect(-482, 821.6, -470.3, 830.5), 16.4, 23.6, tall, v0=16.4)
    b.prism(
        rect(-482.2, 821.4, -470.1, 830.7), 23.6, 24.2, alu, top=roof, bottom=alu
    )  # taller joint between the two tubes
    b.prism(rect(-516.0, 815.8, -488.2, 824.8), 9.6, 11.6, conc, bottom=conc, top=roof)
    skin(b, rect(-516.0, 815.8, -488.2, 824.8), 11.6, 15.2, side, v0=11.6)
    b.prism(rect(-516.2, 815.6, -488.2, 825.0), 15.2, 15.7, alu, top=roof, bottom=alu)
    [pier(x, z, a, lod, g0=y, top=9.6, w=5.0) for x, z, a, y in SIMCOE]
    q = rect(-325.0, 804.2, -299.9, 821.3)
    y = 2.6
    b.prism(q, 1.0, y + 0.9, stone)
    skin(b, q, y + 0.9, 25.4, tall(grid=(1.8, 2.05)), v0=y + 0.9)
    flat_roof(b, q, 26.0, roof, alu, h=0.5)
    b.prism(offset(q, 0.02), 25.4, 26.0, alu)
    c = [(-321, 806.7), (-305.7, 806.7), (-305.7, 817.0), (-321, 817.0)]
    t = [(-314.8, 28.8, 811.8), (-311.9, 28.8, 811.8)]
    P = [(x, 25.7, z) for x, z in c]
    sky = vault(block=(1.9, 1.6))
    for f in ([P[3], P[2], t[1], t[0]], [P[1], P[0], t[0], t[1]], [P[2], P[1], t[1]], [P[0], P[3], t[0]]):
        b.poly(f, sky, up=(0, 1, 0))


def landing(lod):
    """Way out to the CN Tower plaza at the far end of the tube."""
    y = ground_y(-557.0, 901.0)
    q = rect(-559.8, 895.2, -554.9, 906.8)
    b.prism(q, y - 1, UND, stone)
    skin(b, q, UND, 22.6, tall(grid=(1.65, 2.13)), v0=UND)
    b.prism(offset(q, 0.2), 22.6, 23.2, alu, top=roof, bottom=alu)
    if lod == 0:
        skin(b, [(-559.86, 899.0), (-559.86, 903.0)], y, y + 3.0, drum(grid=(1.0, 3.0), storey=3.5), closed=False, v0=y)


def york(lod):
    """The span over York Street with a pitched glass roof."""
    x0, x1, z0, z1 = -299.9, -261.6, 808.1, 818.0
    b.box((x0, 12.9, z0), (x1, 14.3, z1), girder, faces='yzZ')
    mid = (z0 + z1) / 2
    for a, c in (((x1, z0), (x0, z0)), ((x0, z1), (x1, z1))):
        skin(b, [a, c], 14.3, 15.6, sill, closed=False)
        skin(b, [a, c], 15.6, 20.9, side(grid=(1.55, 1.77)), closed=False, v0=15.6)
    b.quad((x0, 21.0, z1 + 0.2), (x1, 21.0, z1 + 0.2), (x1, 24.8, mid), (x0, 24.8, mid), vault)
    b.quad((x1, 21.0, z0 - 0.2), (x0, 21.0, z0 - 0.2), (x0, 24.8, mid), (x1, 24.8, mid), vault)
    [b.box((x0, 20.75, z - 0.15), (x1, 21.05, z + 0.15), alu) for z in (z0, z1)]
    b.tube([(x0, 24.85, mid), (x1, 24.85, mid)], 0.16, alu, seg=6)
    if lod == 0:
        for x in np.linspace(x0 + 4.2, x1 - 4.2, 8):
            for z, s in ((z0, -1), (z1, 1)):
                b.box((x - 0.08, 14.3, z - 0.06), (x + 0.08, 20.8, z + 0.06), alu, faces='xXZ' if s > 0 else 'xXz')
                b.sweep(
                    [(x, 21.05, z + s * 0.2), (x, 24.85, mid)],
                    [(-0.05, -0.03), (0.05, -0.03), (0.05, 0.07), (-0.05, 0.07)],
                    alu,
                    caps=False,
                )


def airport(lod):
    """Dark ribbed platform hall of the airport train under the passage."""
    q = [
        (-435.1, 821.4),
        (-435.1, 823.2),
        (-438.4, 823.3),
        (-438.3, 830.3),
        (-432.9, 829.7),
        (-343.8, 822.7),
        (-343.8, 821.4),
    ]
    b.prism(q, 7.5, 13.6, ribbed, top=roof)
    skin(
        b,
        [(-438.2, 830.42), (-432.9, 829.82), (-343.8, 822.82)],
        8.9,
        10.9,
        drum(grid=(1.8, 2.0), storey=3.5),
        closed=False,
        v0=8.9,
    )


for lod in (0, 1):
    with b.part('west', lod, refine=2.5 if lod == 0 else False):
        passage(CROSS, 5.3, 5.3, lod)
        [pier(x, z, a, lod, g0=y) for x, z, a, y in TRACKS]
    with b.part('main', lod, refine=2.5 if lod == 0 else False):
        main(lod)
        airport(lod)
    with b.part('ends', lod, refine=2.5 if lod == 0 else False):
        stairs(lod)
        york(lod)
        landing(lod)
with b.part('names', 0, refine=False, bake=False):
    s = sign('sign', '#dfe3e6')
    with b.at(-299.75, 17.4, 806.1, yaw=90):
        b.box((-1.6, -0.5, 0), (1.6, 1.3, 0.12), fin('metal_panel', '#1d4f86', detail=0.2))
        b.text('SkyWalk', s, size=0.62, depth=0.05, font='LibreFranklin', weight=700, y=0.08)
    with b.at(-477.4, 21.6, 797.75, yaw=180):
        b.text('SkyWalk', s, size=1.1, depth=0.08, font='LibreFranklin', weight=700)

for x in (-292.0, -281.0, -270.0):
    for z in (810.2, 815.9):
        b.flood((x, 12.6, z), (0, -1, 0), 1300, reach=18, inner=40, outer=78)
        b.spark((x, 12.7, z), 'lamp', 0.2, dir=(0, -1, 0))
for i, x in enumerate(np.arange(-460.0, -330.0, 11.5)):
    b.flood((x, 13.9, 805.6), (0, -1, 0.15), 620, reach=14, inner=35, outer=76)
    b.spark((x, 14.0, 805.6), 'lamp', 0.18, dir=(0, -1, 0))
b.solid(
    [(-488, 805), (-300, 804.4), (-300, 821.4), (-343.8, 822.6), (-438, 830), (-438, 821.6), (-488, 821.6)], 14.3, base
)
b.solid([(-488, 805), (-300, 804.4), (-300, 821.4), (-488, 821.6)], 21.0, vault)
b.collide(rect(-470, 808.4, -325, 821.6), 1, 14)
b.collide(rect(-325.0, 804.2, -299.9, 821.3), 1, 20)
b.collide(rect(-482.9, 797.9, -471.8, 805.4), 1, 20)
b.collide([(-440.5, 799), (-438, 797), (-431.5, 797), (-431.5, 808), (-440.5, 808)], 1, 16)
b.collide([(-353, 797), (-346, 797), (-344, 799), (-344, 808), (-353, 808)], 1, 16)
for x in np.arange(-466.0, -329, 11.5):
    b.collide(rect(x - 1.1, 805.4, x + 1.1, 807.8), 1, 12)
for x, z, a, y in TRACKS + SIMCOE:
    with b.at(x, 0, z, yaw=a):
        b.collide(rect(-1.45, -1.75, 1.45, 1.75), y - 0.8, 14 if y > 8 else 9.6)
b.save()
