"""Jack Layton Ferry Terminal at the foot of Bay Street: a sloping steel canopy hung from four masts over round-ended ticket booths, behind it the low waiting hall round a courtyard.
World coordinates. Outlines from OpenStreetMap (relation 2248865), heights from a photo of the entrance."""

import os, sys

sys.path[:0] = [os.path.join(os.path.dirname(__file__), '..'), os.path.dirname(__file__)]
from common import *
from towers import *

CX, CZ, YAW, G = (
    79.25,
    1412.6,
    -124.6,
    1.3,
)  # middle of the canopy; local +x runs left to right for somebody arriving from Bay Street, +z towards them
HALL = [
    (95.9, 1413.6),
    (125.6, 1409.0),
    (126.1, 1412.3),
    (136.3, 1419.2),
    (137.6, 1426.8),
    (138.9, 1431.4),
    (135.7, 1431.9),
    (132.8, 1436.4),
    (112.9, 1439.6),
    (92.3, 1443.0),
    (80.8, 1434.9),
]
YARD = [(93.1, 1429.6), (100.9, 1418.7), (116.6, 1416.3), (127.5, 1424.1), (124.7, 1427.9), (97.4, 1432.8)]
HUT = [
    (66.7, 1435.3),
    (67.3, 1437.5),
    (62.9, 1443.9),
    (64.7, 1445.2),
    (63.1, 1447.5),
    (60.5, 1448.2),
    (57.5, 1446.0),
    (56.8, 1444.1),
    (59.5, 1439.6),
    (63.0, 1434.8),
    (65.3, 1434.3),
]
b = Landmark(
    'ferry_terminal',
    'Jack Layton Ferry Terminal',
    osm=[2248865, 894051291, 894051292],
    footprints=[
        [
            (83.4, 1398.5),
            (67.5, 1421.0),
            (80.8, 1436.0),
            (92.3, 1444.5),
            (112.0, 1455.0),
            (137.0, 1451.5),
            (140.0, 1431.4),
            (137.0, 1418.0),
            (126.0, 1407.8),
            (92.0, 1403.5),
        ],
        HUT,
    ],
    near=190,
    ao=3.5,
    ground=G,
)
b.lods[1] = 900.0
b.channel('sign', '#f4f6ff', nits=26)
b.channel('flood', '#ffe0b8', on='street')
b.channel('lamp', '#ffe0b8', nits=1500, on='street')

blue = fin('metal_panel', '#174660', detail=0.25, streaks=0.15, rough=0.4)
deck = fin('metal_panel', '#3d4c58', rib=0.2, rib_axis=1, rib_shape=1, rib_slope=0.8, streaks=0.1)
mast = fin('steel', '#8b9196', rough=0.45)
cable = fin('steel', '#6b6f72', streaks=0.0)
white = fin('metal_panel', '#d9dad6', detail=0.2, streaks=0.2)
board = fin('metal_panel', '#c2c0b6', block=(1.2, 0), joint=0.02, joint_dark=0.4, streaks=0.3)
concrete = fin('concrete', '#aaa598', streaks=0.3)
roof = fin('roof_membrane', '#a8a8a3', block=(2.4, 40), joint=0.04, joint_dark=0.15)
wood = fin('wood', '#8a6a48', block=(8, 0.14), joint=0.01, streaks=0.1)
black = fin('metal_dark', '#1b1c1e', streaks=0.0)
stone = fin('paver', '#b8b2a6', streaks=0.0)
g = dict(
    frame='#2d5a72', frame_w=0.04, mull_w=0.05, room=3, room_bays=2, room_depth=5, storey=2.9, lit=1.0, lamp='#ffe6c6'
)
booth = glazing(grid=(0.85, 1.25), glass='#8fa3a8', reflect=0.18, lamp_nits=0.9, **g)
hall = glazing(grid=(1.3, 2.7), glass='#8a9ca0', reflect=0.18, lamp_nits=0.55, **g)


def canopy(lod):
    """Folded steel deck: a steep flap from the high front edge down to the sign beam, a flatter part behind it over the booths. The masts stand just behind the beam."""
    S = [(-3.3, 5.35), (1.0, 4.8), (3.0, 7.4), (2.9, 7.47), (0.955, 4.94), (-3.28, 5.47)]
    W = 12.6
    b.sweep([(-W, 0, 0), (W, 0, 0)], S, deck, sec_closed=True, caps=True, crease=20)
    for z, y in ((3.0, 7.42), (-3.3, 5.4)):
        b.box((-W - 0.06, y - 0.17, z - 0.09), (W + 0.06, y + 0.15, z + 0.09), blue)
    b.box((-13.7, 4.42, 1.0), (13.7, 4.84, 1.2), blue)
    b.box((-11.6, 4.95, -2.9), (11.6, 5.2, -2.7), blue)
    for x in (-8.1, -2.7, 2.7, 8.1):
        b.lathe(
            [(0.15, G - 0.3), (0.15, 8.0), (0.12, 12.4), (0.12, 12.5), (0, 12.5)],
            mast,
            12 if lod == 0 else 5,
            cx=x,
            cz=0.82,
        )
        if lod == 0:
            b.lathe([(0.32, G - 0.2), (0.32, G + 0.12), (0.17, G + 0.2)], concrete, 12, cx=x, cz=0.82)
            for dx, z, y in ((-2.65, 2.95, 7.55), (2.65, 2.95, 7.55), (-2.65, -3.2, 5.55), (2.65, -3.2, 5.55)):
                b.tube([(x, 12.1, 0.82), (x + dx, y, z)], 0.018, cable, seg=4)
    if lod:
        return
    for x in np.linspace(-11.1, 11.1, 9):
        b.sweep([(x, 7.38, 2.98), (x, 4.8, 1.02)], [(-0.06, -0.26), (0.06, -0.26), (0.06, 0), (-0.06, 0)], blue)
        b.sweep([(x, 4.8, 0.98), (x, 5.35, -3.25)], [(-0.06, -0.2), (0.06, -0.2), (0.06, 0), (-0.06, 0)], blue)
    for x in (-11.55, 11.55):
        [b.box((x - 0.13, G - 0.3, z - 0.13), (x + 0.13, y, z + 0.13), blue) for z, y in ((1.1, 4.45), (-2.8, 5.0))]
    b.box((-12.75, G + 0.9, 1.02), (-11.75, G + 2.7, 1.1), blue)


def booths(lod):
    """Ticket booths, straight sides and round ends, numbered 9 to 2 from the left."""
    n = 8 if lod == 0 else 2
    r, h = 1.15, 0.65
    for k, x in enumerate((-7.75, -2.55, 2.5, 7.4)):
        p = [(x + h + r * math.sin(t), -0.75 + r * math.cos(t)) for t in np.linspace(0, math.pi, n + 1)] + [
            (x - h - r * math.sin(t), -0.75 - r * math.cos(t)) for t in np.linspace(0, math.pi, n + 1)
        ]
        b.prism(p, G - 0.2, G + 0.95, blue)
        b.prism(offset(p, 0.16), G + 0.95, G + 1.02, mast, top=mast, bottom=mast)
        skin(b, offset(p, -0.04), G + 1.02, G + 2.25, booth, v0=G + 1.0)
        b.prism(offset(p, 0.05), G + 2.25, G + 2.95, blue, top=roof, bottom=blue)
        if lod:
            continue
        for i, dx in enumerate((-0.82, 0.82)):
            with b.at(x + dx, G + 2.42, 0.47):
                b.text(str(9 - 2 * k - i), white, size=0.36, depth=0.03, font='LibreFranklin', weight=600)


def waiting(lod):
    """Low hall: a deep flat roof on slim posts, glazed towards the courtyard, boarded outside."""
    y0, y1 = G + 2.95, G + 3.65
    b.prism(HALL, y0, y1, blue, holes=[YARD], top=roof, bottom=wood, hole_f=blue)
    inner, court = offset(HALL, -1.3), offset(YARD, 2.2)
    for i, (p, q) in enumerate(sides(inner)):
        L = math.dist(p, q)
        skin(b, [p, q], G - 0.4, y0, hall if i % 3 == 1 else board, closed=False, v0=G)
    skin(b, court[::-1].tolist() + [court[-1].tolist()], G - 0.4, y0, hall, closed=False, v0=G)
    b.prism(HUT, G - 0.5, G + 3.2, board, top=roof)
    b.prism(offset(HUT, 0.25), G + 3.2, G + 3.5, blue, top=roof, bottom=blue)
    if lod:
        return
    for r, k in ((offset(HALL, -0.35), 4.6), (offset(YARD, 0.35), 4.2)):
        e = LineString(np.r_[r, r[:1]])
        [
            b.box((c[0] - 0.08, G - 0.3, c[1] - 0.08), (c[0] + 0.08, y0, c[1] + 0.08), white, faces='xXzZ')
            for c in (e.interpolate(s).coords[0] for s in np.arange(0, e.length, k))
        ]


def paving():
    """Pale wave lines in the paving, laid just above the ground."""
    c, s_ = math.cos(rad(YAW)), math.sin(rad(YAW))
    W = lambda x, z: (CX + c * x + s_ * z, CZ - s_ * x + c * z)
    for z0, x0, x1, amp, ph in ((9.0, -9.0, 6.0, 0.7, 0.4), (12.5, -5.0, 9.5, 0.9, 2.1), (17.5, -8.0, 11.0, 1.1, 3.6)):
        t = np.linspace(x0, x1, 40)
        z = z0 + amp * (np.sin(t * 0.8 + ph) + 0.45 * np.abs(np.sin(t * 1.9 + ph * 2.0)))
        L, R = np.array([W(a, q - 0.22) for a, q in zip(t, z)]), np.array([W(a, q + 0.22) for a, q in zip(t, z)])
        q = np.r_[R, L]
        P = np.c_[q[:, 0], ground_y(*q.T) + 0.025, q[:, 1]]
        i = np.arange(39)
        b.emit(
            P,
            np.tile((0, 1.0, 0), (80, 1)),
            q,
            np.concatenate([np.c_[i, i + 1, i + 41], np.c_[i, i + 41, i + 40]]),
            stone,
        )


def gates():
    """Picket gates between the booths."""
    f = fin('metal_dark', '#1b1c1e', block=(0.13, 1.95), joint=0.028, streaks=0.0)
    for x0, x1 in ((-11.4, -9.6), (-5.95, -4.4), (-0.75, 0.7), (4.3, 5.6), (9.2, 15.5)):
        for q in ([(x0, -0.75), (x1, -0.75)], [(x1, -0.75), (x0, -0.75)]):
            skin(b, q, G, G + 1.95, f, closed=False)


for lod in (0, 1):
    with b.part('entrance', lod, refine=0.9 if lod == 0 else False):
        with b.at(CX, 0, CZ, yaw=YAW):
            canopy(lod)
            booths(lod)
    with b.part('hall', lod, refine=1.5 if lod == 0 else False):
        waiting(lod)
with b.part('names', 0, refine=False, bake=False):
    with b.at(CX, 0, CZ, yaw=YAW):
        with b.at(0, 4.5, 1.24):
            b.text(
                'Jack Layton Ferry Terminal',
                sign('sign', '#e8eaec'),
                size=0.48,
                depth=0.06,
                font='LibreFranklin',
                weight=600,
                tracking=0.09,
                back=True,
            )
    paving()
with b.part('gates', 0, surface='landmark_cut', refine=False, bake=False):
    with b.at(CX, 0, CZ, yaw=YAW):
        gates()

with b.at(CX, 0, CZ, yaw=YAW):
    for x in (-11.5, -8.1, -2.7, 2.7, 8.1, 11.5):
        b.flood((x, 4.4, 1.7), (0, 1, 0.35), 300, reach=9, inner=30, outer=75)
        b.flood((x, 4.4, 1.5), (0, -1, -0.35), 520, reach=10, inner=35, outer=78)
        b.spark((x, 4.36, 1.32), 'lamp', 0.14)
for x, z in ((99, 1416), (112, 1413), (128, 1420), (130, 1430), (114, 1434.5), (96, 1438.5), (88, 1431)):
    b.flood((x, G + 2.8, z), (0, -1, 0), 420, reach=8, inner=35, outer=78)
b.solid(HALL, G + 3.4, roof, inset=1.3)
b.solid(HUT, G + 3.3, roof)
b.collide([p for p in offset(HALL, -1.3)], 0, G + 3)
b.collide(HUT, 0, G + 3)
with b.at(CX, 0, CZ, yaw=YAW):
    for x in (-7.75, -2.55, 2.5, 7.4):
        b.collide(rect(x - 1.7, -1.9, x + 1.7, 0.4), 0, G + 2.9)
    b.collide(rect(-11.5, -0.85, 15.5, -0.65), 0, G + 1.9)
b.save()
