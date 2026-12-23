"""Union Station (1927): 230 m of limestone on Front Street with 22 columns, the Great Hall behind them, office wings round two courts, and the train shed over the tracks.
Local frame: x along Front Street (+ = east), z = 0 the front wall of the wings (+ = lake side), y = 0 the sidewalk. Heights and outlines measured on the City massing, which stands 3.6 m too high here."""

import os, sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
from common import *

b = Landmark(
    'union_station',
    'Union Station',
    at=(-146.4, 4.35, 770.75),
    yaw=-0.216,
    osm=[14744491],
    footprints=[[(-327, 755), (31, 755), (31, 916), (-327, 916)]],
    near=360,
    ao=6,
)  # the massing id (2942) is shared with the SkyWalk and the old bus terminal
b.channel('hall', '#ffdfae', nits=40, on='street')

stone = fin(
    'limestone',
    '#b1a48b',
    block=(1.9, 0.82),
    joint=0.007,
    joint_dark=0.2,
    tone=0.05,
    streaks=0.25,
    grime=0.6,
    macro=0.09,
    hue=0.5,
)
plain = stone(block=(0, 0))
drum = stone(block=(0, 2.2), joint=0.006, streaks=0.15)
dent = plain(rib=0.34, rib_shape=1, rib_slope=1.1)
eggs = group_mode(18, plain, grid=(0.2, 0.24), flags=3, joint_depth=0.6)
key = group_mode(18, plain, grid=(0.62, 0.62), flags=0, joint_depth=0.5)
base = fin('granite', '#7d766c', block=(1.6, 0.7), streaks=0.3, grime=0.5)
cut = plain(color='#5f564a', streaks=0.0)
ceil = plain(color='#8d8371', block=(2.2, 2.2), joint=0.05)
roof = fin('roof_gravel', '#77736a')
copper = fin('copper', '#5f6b63', rib=0.62, rib_shape=2, rib_slope=0.5, streaks=0.4, rough=0.6)
sash = fin('metal_dark', '#24231f')
pane = glazing(
    glass='#59666a',
    reflect=0.32,
    room=1,
    room_bays=1,
    grid=(1.5, 2.6),
    room_depth=5,
    lit=1.0,
    lamp_nits=0.45,
    blinds=0.4,
    win=(1, 1),
)
hall = glazing(
    glass='#5d6a66',
    reflect=0.22,
    grid=(0.62, 0.8),
    frame='#23231f',
    frame_w=0.03,
    mull_w=0.03,
    room=3,
    storey=12.6,
    ceiling=1,
    room_bays=8,
    room_depth=16,
    lit=1.2,
    lamp='#ffdca8',
    lamp_nits=0.28,
)
door = glazing(
    glass='#59605c',
    reflect=0.2,
    grid=(1.1, 2.6),
    frame='#6b5a3a',
    frame_w=0.09,
    room=3,
    ceiling=1,
    room_depth=12,
    lit=1.3,
    lamp_nits=0.45,
    lamp='#ffdca8',
)
faced = lambda **k: stone(
    kind='windows',
    **dict(
        dict(
            grid=(3.98, 4.1),
            win=(1.5, 2.3),
            sill=1.9,
            frame='#24231f',
            glass='#59666a',
            room=1,
            room_bays=1,
            room_depth=5,
            mull=(1, 2),
            lit=1.0,
            lamp_nits=0.45,
            reveal=0.3,
        ),
        **k,
    ),
)
win = lambda x, y, h, w=1.5: Opening(
    x - w / 2, y, w, h, depth=0.42, glass=pane, frame=sash, frame_w=0.07, mull=(1, 2), sill=plain
)
arch = lambda x, y, w, h, f=hall, d=0.7: Opening(x - w / 2, y, w, h, arch=w / 2, depth=d, glass=f, seg=14, floor=0.0)

CORN = [(0, 0), (0.18, 0.04), (0.22, 0.18), (0.62, 0.24), (0.7, 0.3), (0.7, 0.5), (0.82, 0.62), (0.82, 0.7), (0, 0.78)]
LIP = [(0, 0), (0.1, 0.03), (0.26, 0.14), (0.3, 0.2), (0.3, 0.36), (0, 0.42)]


def column(seg):
    b.box((-0.9, 0, -0.9), (0.9, 1.4, 0.9), base, faces='xXzZY')
    if seg < 12:
        b.prism(ngon(seg, 0.77), 1.4, 12.15, drum, crease=80)
        b.box((-0.97, 12.1, -0.97), (0.97, 12.5, 0.97), plain)
        return
    b.lathe(
        [
            (0.87, 1.4),
            (0.87, 1.54),
            (0.8, 1.64),
            (0.79, 2.4),
            (0.785, 5),
            (0.755, 7.6),
            (0.715, 9.8),
            (0.685, 11.05),
            (0.735, 11.09),
            (0.735, 11.17),
            (0.685, 11.2),
            (0.685, 11.42),
        ],
        drum,
        seg,
        crease=40,
    )
    b.lathe([(0.685, 11.42), (0.74, 11.72)], eggs(grid=(0.215, 0.3)), seg)
    b.lathe([(0.745, 11.72), (0.76, 11.78), (0.86, 11.9), (0.93, 12.04), (0.95, 12.14)], plain, seg, crease=50)
    b.box((-0.98, 12.14, -0.98), (0.98, 12.5, 0.98), plain)


def wreath(x, y, z, r=0.42):
    with b.at(x, y, z):
        a = np.linspace(0, 2 * np.pi, 17)[:-1]
        b.tube(np.c_[r * np.cos(a), r * np.sin(a), 0 * a], 0.12, plain, seg=6, closed=True)


FRONT = [
    (0, -1.4),
    (23.85, -1.4),
    (23.85, -2.6),
    (24.6, -2.6),
    (24.6, -3.9),
    (39.85, -3.9),
    (39.85, -1.35),
    (40.6, -1.35),
]  # face of the entablature over the columns, one half, from the middle eastward
COLS = [(2.21 + 4.42 * k, -0.42) for k in range(5)] + [
    (25.55, -2.85),
    (29.35, -2.85),
    (34.6, -2.85),
    (38.42, -2.85),
    (29.35, -0.42),
    (34.6, -0.42),
]


def half(lod):
    """East half; the west half is its mirror image."""
    fr = lambda x1, x0, z, y0, y1, f, ops=(): b.wall(
        (x1, z),
        (x0, z),
        y0,
        y1,
        f,
        [Opening(**{**{k: v for k, v in o.__dict__.items()}, 'x': x1 - o.x - o.w}) for o in ops],
    )  # openings given by their true x
    band = lambda y0, y1, f, q=FRONT: b.patch(
        np.stack([[(x, y0, z) for x, z in q[::-1]], [(x, y1, z) for x, z in q[::-1]]]), f, crease=10
    )
    run = lambda q, y, sec: b.sweep([(x, y, z) for x, z in q[::-1]], sec, plain, crease=20, caps=False)
    # portico
    col = b.capture(lambda: column(22 if lod == 0 else 8))
    for x, z in COLS if lod == 0 else COLS[:9]:
        b.paste(col, x, 0, z)
    for x0, x1 in ((23.2, 26.4), (37.4, 40.6)):
        b.box((x0, 0, -1.3), (x1, 12.5, 1.0), stone, faces='xXzZ')
    band(12.5, 13.55, plain)
    band(13.55, 14.5, plain)
    band(14.5, 14.74, eggs)
    band(15.4, 19.0, stone)
    band(19.0, 19.24, dent)
    band(19.5, 20.4, plain)
    if lod == 0:
        run(FRONT, 13.5, [(0, 0), (0.07, 0.02), (0.07, 0.09), (0, 0.12)])
        run(FRONT, 14.74, CORN)
        run(FRONT, 19.2, LIP)
        run(FRONT, 20.2, [(0, 0), (0.1, 0.04), (0.1, 0.2), (-0.5, 0.2), (-0.5, 0)])
        for x in (25.55, 29.35, 34.6, 38.42):
            wreath(x, 14.0, -3.95)
        for x0, x1 in ((25.3, 28.6), (29.9, 34.3), (35.6, 38.9)):
            b.box((x0, 16.3, -3.98), (x1, 18.4, -3.9), plain)  # panels between the axes of the attic
    else:
        run(FRONT, 14.74, [(0, 0), (0.8, 0.3), (0.8, 0.7), (0, 0.78)])
        run(FRONT, 19.2, [(0, 0), (0.3, 0.2), (0, 0.4)])
    soff = [(0, -1.4), (23.85, -1.4), (23.85, -2.6), (24.6, -2.6), (24.6, -3.9), (39.85, -3.9), (39.85, 0.6), (0, 0.6)]
    b.cap(Polygon(soff), 12.5, plain, down=True)
    if lod == 0:
        for k in range(5):
            b.quad(
                *[
                    (2.21 + 4.42 * k + x, 12.485, -0.42 + z)
                    for x, z in ((1.12, -0.62), (3.3, -0.62), (3.3, 0.62), (1.12, 0.62))
                ],
                key,
                n=[(0, -1, 0)] * 4,
                uv=[(0, 0), (2.48, 0), (2.48, 1.24), (0, 1.24)],
            )
        for x0, x1 in ((26.6, 28.3), (30.5, 33.4), (35.7, 37.4)):
            b.quad(
                *[(x, 12.485, z) for x, z in ((x0, -3.47), (x1, -3.47), (x1, -2.23), (x0, -2.23))],
                key,
                n=[(0, -1, 0)] * 4,
                uv=[(0, 0), (x1 - x0, 0), (x1 - x0, 1.24), (0, 1.24)],
            )
    b.quad((0, 12.9, 0.6), (40.6, 12.9, 0.6), (40.6, 12.9, 5.5), (0, 12.9, 5.5), ceil, n=[(0, -1, 0)] * 4)
    b.quad((40.6, 12.5, 0.6), (0, 12.5, 0.6), (0, 12.9, 0.6), (40.6, 12.9, 0.6), plain, n=[(0, 0, 1)] * 4)
    b.quad(
        (0, 0.02, -4.4),
        (40.6, 0.02, -4.4),
        (40.6, 0.02, 5.5),
        (0, 0.02, 5.5),
        base(block=(1.2, 1.2)),
        n=[(0, 1, 0)] * 4,
    )
    ops = (
        [
            Opening(
                4.42 * k + 0.55 - (0 if k else 0.55 + 1.66),
                3.6,
                3.32,
                7.6,
                depth=0.6,
                glass=hall,
                reveal=plain,
                floor=0.0,
            )
            for k in range(5)
        ]
        + [Opening(4.42 * k + 0.55 - (0 if k else 2.21), 0, 3.32, 2.95, depth=0.6, glass=door) for k in range(5)]
        if lod == 0
        else []
    )
    ops = [o for o in ops if o.x > 0]
    ar = (
        [arch(x, 2.95, 4.3, 7.9) for x in (28.6, 35.2)]
        + [Opening(x - 2.1, 0, 4.2, 2.85, depth=0.7, glass=door) for x in (28.6, 35.2)]
        if lod == 0
        else []
    )
    if lod == 0:
        fr(40.6, 0, 5.5, 0, 12.9, stone, ops + ar)
        for x in (28.6, 35.2):
            a = np.radians(np.linspace(180, 0, 15))
            b.sweep(
                [(x + 2.35 * math.cos(t), 8.7 + 2.35 * math.sin(t), 5.5) for t in a],
                [(-0.2, 0), (0.3, 0), (0.3, 0.12), (-0.2, 0.12)],
                plain,
                up=(0, 0, -1),
                crease=25,
            )
    else:
        fr(
            40.6,
            0,
            5.5,
            0,
            12.9,
            faced(grid=(4.42, 12.9), win=(3.3, 9.5), sill=0.8, mull=(5, 11), room=3, lamp_nits=0.3, lamp='#ffdca8'),
        )
    b.quad((40.6, 0, 5.5), (40.6, 0, 0.9), (40.6, 12.9, 0.9), (40.6, 12.9, 5.5), stone, n=[(-1, 0, 0)] * 4)
    b.cap(Polygon([(0, -0.9), (24.3, -0.9), (24.3, -3.4), (39.35, -3.4), (39.35, 8), (0, 8)]), 19.9, roof)
    b.quad((39.85, 17.8, 8), (39.85, 17.8, -1.35), (39.85, 20.4, -1.35), (39.85, 20.4, 8), stone, n=[(1, 0, 0)] * 4)
    b.quad((40.6, 0, 0.9), (40.6, 0, -1.35), (40.6, 20.4, -1.35), (40.6, 20.4, 0.9), stone, n=[(1, 0, 0)] * 4)
    # Great Hall
    fr(39.9, 0, 8.0, 19.8, 28.1, stone)
    b.wall(
        (39.9, 36.4),
        (39.9, 8),
        3,
        28.1,
        stone,
        [Opening(8.6, 5, 11.2, 18.6, arch=5.6, depth=1.1, glass=hall(grid=(1.4, 1.9), storey=25), seg=16, floor=0.0)]
        if lod == 0
        else [],
    )
    ow = [Opening(3.2 + 7.4 * k, 20.6, 3.0, 5.2, arch=1.5, depth=0.6, glass=hall) for k in range(5)] if lod == 0 else []
    b.wall((0, 36.4), (39.9, 36.4), 17.8, 28.1, stone, ow)
    hq = [(0, 8), (39.9, 8), (39.9, 36.4), (0, 36.4)]
    e = [(x, z) for x, z in hq]
    band(28.1, 28.34, dent, e[:2])
    run(e, 28.3, LIP)
    b.patch(np.stack([[(x, y, z) for x, z in e[::-1]] for y in (28.34, 29.2)]), plain, crease=10)
    R0 = [(0, 29.2, 8), (39.9, 29.2, 8), (39.9, 29.2, 36.4), (0, 29.2, 36.4)]
    I = [(0, 28.9, 10.9), (37.4, 28.9, 10.9), (37.4, 28.9, 33.4), (0, 28.9, 33.4)]
    for i, j in ((0, 1), (1, 2), (2, 3)):
        b.poly([R0[i], R0[j], I[j], I[i]], plain, up=(0, 1, 0))
    r0, r1 = (0, 34.3, 22.15), (27.0, 34.3, 22.15)
    b.poly([I[0], I[1], r1, r0], copper, up=(0, 1, 0))
    b.poly([I[1], I[2], r1], copper, up=(0, 1, 0))
    b.poly([I[2], I[3], r0, r1], copper, up=(0, 1, 0))
    # wing
    ROWS = ((1.3, 2.9), (6.0, 2.5), (10.2, 2.3))
    W0, W1 = 40.6, 99.3
    Z1 = 48.5
    XE = 114.15
    if lod == 0:
        fr(W1, W0, 0, -1.2, 14.74, stone, [win(42.1 + 3.99 * k, y, h) for k in range(15) for y, h in ROWS])
    else:
        fr(W1, W0, 0, -1.2, 14.74, faced(sill=1.9))
    q = [(W0, 0), (W1, 0)]
    band(14.5, 14.74, eggs, [(W0, -0.03), (W1, -0.03)]) if lod == 0 else None
    run(q, 14.74, CORN if lod == 0 else [(0, 0), (0.8, 0.4), (0, 0.78)])
    fr(W1, W0, 0.35, 15.4, 18.5, stone)
    run([(W0, 0.35), (W1, 0.35)], 18.15, LIP)
    run([(W0, 0.35), (W1, 0.35)], 16.2, [(0, 0), (0.12, 0.03), (0.12, 0.12), (0, 0.16)]) if lod == 0 else None
    # corner pavilion
    X0, X1, Z0, ZB = 99.3, 115.2, -2.5, 9.3
    C = [(X0, 0), (X0, Z0), (X1, Z0), (X1, ZB), (XE, ZB)]
    if lod == 0:
        pv = lambda m: [arch(m, 1.3, 2.7, 7.4, d=0.6)] + [win(m + s * 1.3, 10.2, 2.3) for s in (-1, 1)]
        fr(X1, X0, Z0, -1.2, 14.5, stone, pv(107.25))
        L = ZB - Z0
        b.wall((X1, ZB), (X1, Z0), -3.2, 14.5, stone, pv(L / 2))
        b.wall((X0, Z0), (X0, 0), -1.2, 14.5, stone)
        b.wall((XE, ZB), (X1, ZB), -3.2, 14.5, stone)
        for x in (99.45, 101.6, 110.75, 112.95):
            b.box((x, -0.6, Z0 - 0.22), (x + 2.05, 12.1, Z0), stone, faces='xXz')
            b.box((x - 0.12, 12.1, Z0 - 0.4), (x + 2.17, 12.5, Z0), plain)
            b.box((x + 0.25, 11.35, Z0 - 0.28), (x + 1.8, 11.45, Z0), plain)
        for z in (Z0 + 0.1, Z0 + 2.25, ZB - 4.3, ZB - 2.15):
            b.box((X1, -2.5, z), (X1 + 0.22, 12.1, z + 2.05), stone, faces='zZX')
            b.box((X1, 12.1, z - 0.12), (X1 + 0.4, 12.5, z + 2.17), plain)
        for x in (100.5, 102.6, 111.8, 114.0):
            wreath(x, 13.95, Z0 - 0.04)
        for z in (Z0 + 1.1, Z0 + 3.3, ZB - 3.3, ZB - 1.1):
            with b.at(X1 + 0.04, 13.95, z, yaw=90):
                wreath(0, 0, 0)
        run(C, 13.2, [(0, 0), (0.08, 0.02), (0.08, 0.1), (0, 0.13)])
        band(14.5, 14.74, eggs, C)
    else:
        fr(
            X1,
            X0,
            Z0,
            -1.2,
            14.74,
            stone(
                kind='windows',
                grid=(15.9, 15),
                win=(3, 9),
                sill=1.5,
                mull=(4, 8),
                frame='#24231f',
                glass='#59666a',
                room=3,
                lamp_nits=0.3,
            ),
        )
        b.wall((X1, ZB), (X1, Z0), -3.2, 14.74, stone)
        b.wall((X0, Z0), (X0, 0), -1.2, 14.74, stone)
        b.wall((XE, ZB), (X1, ZB), -3.2, 14.74, stone)
    run(C, 14.74, CORN if lod == 0 else [(0, 0), (0.8, 0.4), (0, 0.78)])
    A = [(X0 + 0.3, 0.35), (X0 + 0.3, Z0 + 0.3), (X1 - 0.3, Z0 + 0.3), (X1 - 0.3, ZB), (XE, ZB)]
    band(15.4, 18.5, stone, A)
    run(A, 18.15, LIP)
    p = [(100.8, -1.2), (114.0, -1.2), (114.0, 8.7), (100.8, 8.7)]
    b.prism(p, 17.8, 19.4, plain)
    for i in range(4):
        b.poly(
            [(p[i][0], 19.4, p[i][1]), (p[(i + 1) % 4][0], 19.4, p[(i + 1) % 4][1]), (107.4, 22.3, 3.75)],
            copper,
            up=(0, 1, 0),
        )
    # side on Bay or York Street, rear over the shed, courts, roofs
    R4 = ROWS + ((14.2, 2.0),)
    LS = Z1 - ZB
    if lod == 0:
        b.wall(
            (XE, Z1),
            (XE, ZB),
            -4.5,
            17.3,
            stone,
            [win(2.0 + 3.9 * k, y, h, 1.4) for k in range(10) for y, h in R4 + ((-3.3, 2.6),)],
        )
        b.wall(
            (0, 46.0), (40.6, 46.0), 7, 17.3, stone, [win(2.2 + 3.98 * k, y, h) for k in range(10) for y, h in R4[2:]]
        )
        b.wall((40.6, Z1), (XE, Z1), 7, 17.3, stone, [win(2.2 + 3.98 * k, y, h) for k in range(18) for y, h in R4[2:]])
        b.wall((40.6, 46), (40.6, Z1), 7, 17.3, stone)
    else:
        b.wall((XE, Z1), (XE, ZB), -4.5, 17.3, faced())
        b.wall((0, 46.0), (40.6, 46), 7, 17.3, faced())
        b.wall((40.6, Z1), (XE, Z1), 7, 17.3, faced())
        b.wall((40.6, 46), (40.6, Z1), 7, 17.3, stone)
    S = [(XE, ZB), (XE, Z1), (40.6, Z1), (40.6, 46), (0, 46)]
    band(17.3, 17.54, dent, S[::-1][::-1])
    run(S, 17.5, LIP)
    band(17.54, 18.5, plain, S)
    ct = [(39.9, 15.7), (90.4, 15.7), (90.4, 28.9), (39.9, 28.9)]
    b.prism([(40, 15.7), (90.4, 15.7), (90.4, 28.9), (40, 28.9)], 0, 17.8, None, bottom=None)
    for p0, p1 in ((ct[1], ct[0]), (ct[2], ct[1]), (ct[3], ct[2])):
        b.wall(p1, p0, 0.5, 17.8, faced())
    b.cap(Polygon(ct), 0.5, roof)
    outer = Polygon(
        [
            (39.9, 0.8),
            (W1, 0.8),
            (X0 + 0.7, Z0 + 0.8),
            (X1 - 0.7, Z0 + 0.8),
            (X1 - 0.7, ZB),
            (XE - 0.4, ZB),
            (XE - 0.4, Z1 - 0.4),
            (40.6, Z1 - 0.4),
            (40.6, 45.6),
            (0, 45.6),
            (0, 36.4),
            (39.9, 36.4),
        ]
    )
    b.cap(outer.difference(Polygon(ct)), 17.8, roof)
    inn = [
        (W0, 0.8),
        (X0 + 0.7, 0.8),
        (X0 + 0.7, Z0 + 0.8),
        (X1 - 0.7, Z0 + 0.8),
        (X1 - 0.7, ZB),
        (XE - 0.4, ZB),
        (XE - 0.4, Z1 - 0.4),
        (40.6, Z1 - 0.4),
        (40.6, 45.6),
        (0, 45.6),
    ]
    b.patch(np.stack([[(x, y, z) for x, z in inn] for y in (17.8, 18.5)]), plain, crease=10)
    out_ = [
        (W0, 0.35),
        (X0 + 0.3, 0.35),
        (X0 + 0.3, Z0 + 0.3),
        (X1 - 0.3, Z0 + 0.3),
        (X1 - 0.3, ZB),
        (XE, ZB),
        (XE, Z1),
        (40.6, Z1),
        (40.6, 46),
        (0, 46),
    ]
    for i in range(len(inn) - 1):
        b.poly(
            [
                (*[inn[i][0], 18.5, inn[i][1]],),
                (inn[i + 1][0], 18.5, inn[i + 1][1]),
                (out_[i + 1][0], 18.5, out_[i + 1][1]),
                (out_[i][0], 18.5, out_[i][1]),
            ],
            plain,
            up=(0, 1, 0),
        )
    if lod == 0:
        rng = np.random.default_rng(5)
        unit_ = fin('metal_panel', '#9a9b98', block=(1.2, 1.2), streaks=0.3)
        for k in range(9):
            x, z = rng.uniform(44, 96), rng.choice([8.0, 38.0]) + rng.uniform(-3, 3)
            w = rng.uniform(1, 2.8)
            b.box((x - w, 17.8, z - 1.3), (x + w, 17.8 + rng.uniform(1.2, 2.6), z + 1.3), unit_, faces='xXzZY')
        # glass roof over the moat behind its parapet
        b.box((43.7, -0.6, -14.7), (102.3, 1.15, -14.1), stone, faces='xXzZY')
        b.box((43.7, -0.6, -14.1), (44.3, 1.15, -0.5), stone, faces='xXY')
        b.box((101.7, -0.6, -14.1), (102.3, 1.15, -2.9), stone, faces='xXY')
        b.quad(
            (101.7, 0.95, -14.1),
            (44.3, 0.95, -14.1),
            (44.3, 1.6, -0.2),
            (101.7, 1.6, -0.2),
            glazing(
                grid=(1.95, 2.4), frame='#8f9496', frame_w=0.06, glass='#6d7b7c', reflect=0.3, room=4, lamp_nits=0.12
            ),
            n=[(0, 1, -0.05)] * 4,
        )
    else:
        b.box((43.7, -0.6, -14.7), (102.3, 1.2, -0.3), stone, faces='xXzY')


def shed(lod):
    """Bush train shed: low concrete vaults with a smoke slot over every track, steel portals at both ends, and the glass box of 2015 across the middle."""
    y0, y1 = 9.3, 10.5
    memb = fin(
        'roof_membrane',
        '#a9a59b',
        block=(3.0, 60),
        stagger=0,
        joint=0.05,
        joint_dark=0.2,
        streaks=0.0,
        grime=0.3,
        macro=0.22,
        macro_size=6,
    )
    slot = fin('metal_dark', '#1c1c1c', block=(0.3, 0.3), stagger=0, joint=0.06, joint_dark=0.6)
    curb = fin('concrete', '#8f8b82')
    steel = fin('steel', '#7f8683', streaks=0.4, rough=0.6)
    zs = np.array([53.2, 69, 84.9, 100.8, 116.6, 132.6])
    void = fin(
        'metal_dark',
        '#0c0c0c',
        kind='windows',
        grid=(9.1, 10.0),
        win=(8.5, 7.7),
        sill=1.3,
        glass='#202422',
        room=3,
        storey=10,
        ceiling=1,
        room_depth=30,
        lit=0.8,
        lamp_nits=0.18,
        frame='#5a605d',
    )
    n = (10, 4)[lod]
    t = np.linspace(0, 1, n + 1)
    Z = np.concatenate([zs[i] + (zs[i + 1] - zs[i]) * t[:-1] for i in range(5)] + [[132.6]])
    Y = np.concatenate([y0 + (y1 - y0) * np.sqrt(np.sin(np.pi * t[:-1])) for _ in range(5)] + [[y0]])
    b.patch(
        np.stack([[(x, y, z) for x in np.linspace(-179, 179.6, 2 if lod else 25)] for y, z in list(zip(Y, Z))[::-1]]),
        memb,
        crease=60,
    )
    b.patch(
        np.stack([[(x, y, z) for x in (-179, 64)] for y, z in zip((y0, y1, y1, y0), (144.6, 142, 136, 132.7))]),
        memb,
        crease=60,
    )
    b.wall((-179, 144.6), (64, 144.6), 1.0, 9.3, void)
    b.wall((64, 132.6), (179.6, 132.6), 1.0, 9.3, void)
    b.wall((179.6, 132.6), (179.6, 53.2), 3.0, 9.3, void)
    b.wall((-179, 53.2), (-179, 144.6), 3.0, 9.3, void)
    b.wall((-114, 53.2), (-179, 53.2), 1, 9.3, void)
    b.wall((179.6, 53.2), (114.2, 53.2), 3, 9.3, void)
    b.quad((64, 1, 144.6), (64, 1, 132.6), (64, 9.6, 132.6), (64, 9.6, 144.6), void)
    for x, sg in ((-179, -1), (179.6, 1)):
        b.poly([(x, y, z) for y, z in zip(Y, Z)], curb, up=(sg, 0, 0))
    b.poly([(-179, y, z) for y, z in zip((y0, y1, y1, y0), (144.6, 142, 136, 132.7))], curb, up=(-1, 0, 0))
    b.poly([(64, y, z) for y, z in zip((y0, y1, y1, y0), (144.6, 142, 136, 132.7))], curb, up=(1, 0, 0))
    B = [(-39, 55), (16, 55), (16, 143.5), (-39, 143.5)]
    clear = glazing(
        grid=(3.05, 1.55),
        frame='#6f7678',
        frame_w=0.05,
        glass='#aab4b3',
        reflect=0.25,
        room=4,
        lit=0.9,
        lamp='#eef2ff',
        lamp_nits=0.12,
    )
    b.prism(B, 9, 14.6, clear)
    b.prism(
        offset(B, 0.4),
        14.6,
        15.3,
        fin('metal_panel', '#b9bdbd', block=(6, 3)),
        top=glazing(
            grid=(1.9, 1.9),
            frame='#4a5053',
            frame_w=0.05,
            glass='#c3cac8',
            reflect=0.22,
            room=4,
            lit=0.9,
            lamp='#eef2ff',
            lamp_nits=0.1,
        ),
        bottom=curb,
    )
    if lod:
        return
    for z in (55.4, 59.4, 67.4, 75.4, 82.9, 91.4, 98.6, 106.6, 114.0, 122.5, 131.3, 138.6):
        x1 = 64 if z > 133 else 179.6
        i = min(np.searchsorted(zs, z) - 1, 4)
        y = y0 + (y1 - y0) * math.sqrt(max(0, math.sin(math.pi * (z - zs[i]) / (zs[i + 1] - zs[i])))) if z < 133 else y1
        for a, c in ((-179, -39.5), (16.5, x1)):
            b.box((a, y - 0.3, z - 0.62), (c, y + 0.28, z + 0.62), curb, faces='xXzZ', top=slot)
    for xe, s in ((-179.05, -1), (179.65, 1)):  # portals: lattice girders with curved brackets on steel posts
        E = list(zs) + ([144.6] if s < 0 else [])
        for z0, z1 in zip(E, E[1:]):
            b.box((xe, 8.6, z0), (xe + s * 0.3, 8.9, z1), steel)
            b.box((xe, 7.35, z0), (xe + s * 0.3, 7.6, z1), steel)
            m = 9
            w = (z1 - z0) / m
            for k in range(m):
                b.tube(
                    [
                        (xe + s * 0.15, 7.5, z0 + w * k),
                        (xe + s * 0.15, 8.75, z0 + w * (k + 0.5)),
                        (xe + s * 0.15, 7.5, z0 + w * (k + 1)),
                    ],
                    0.07,
                    steel,
                    seg=4,
                )
            for z, d in ((z0, 1), (z1, -1)):
                b.sweep(
                    [
                        (xe + s * 0.15, 7.4 - 2.6 * math.cos(t), z + d * 2.9 * (1 - math.sin(t)))
                        for t in np.linspace(0, math.pi / 2, 6)[::-1]
                    ],
                    [(-0.12, -0.12), (0.12, -0.12), (0.12, 0.12), (-0.12, 0.12)],
                    steel,
                    up=(1, 0, 0),
                )
        for z in E:
            b.box((xe - 0.1, 2.5, z - 0.25), (xe + s * 0.4 + 0.1, 9.3, z + 0.25), steel)
    rng = np.random.default_rng(3)
    hatch = fin('metal_panel', '#7f8c96', block=(2.4, 1.6), stagger=0)
    for k in range(16):
        x = rng.uniform(25, 172) * rng.choice([-1, 1])
        i = rng.integers(0, 5)
        z = (zs[i] + zs[i + 1]) / 2 + rng.uniform(-2, 2)
        if k % 2:
            b.box((x - 2, 10.3, z - 1), (x + 2, 11.9, z + 1), hatch, faces='xXzZY')
        else:
            b.poly(
                [(x - 4, 10.4, z + 1.5), (x + 4, 10.4, z + 1.5), (x + 4, 11.3, z - 1.2), (x - 4, 11.3, z - 1.2)],
                hatch,
                up=(0, 1, 0),
            )
            b.box((x - 4, 10.2, z - 1.25), (x + 4, 11.3, z - 1.2), hatch)


for lod in (0, 1):
    for s, n in ((1, 'east'), (-1, 'west')):
        with b.part(n, lod, refine=1.3 if lod == 0 else False), b.at(scale=(s, 1, 1)):
            half(lod)
    with b.part('shed', lod, refine=4.0 if lod == 0 else False):
        shed(lod)


def frieze(x, y, z, t, size, f=cut, **k):
    with b.at(x, y, z - 0.006, yaw=180):
        b.text(t, f, size=size, depth=0.008, font='Cinzel', weight=500, tracking=k.pop('tracking', 0.35), **k)


with b.part('names', 0, refine=False, bake=False):
    frieze(0, 17.35, -1.4, 'UNION STATION', 1.0, tracking=0.9)
    frieze(0, 16.6, -1.4, 'ERECTED BY THE TORONTO TERMINALS RAILWAY COMPANY', 0.36, tracking=0.3)
    frieze(0, 15.95, -1.4, 'ANNO DOMINI MCMXIX', 0.36, tracking=0.9)
    for s, t in ((1, ('CANADIAN', 'PACIFIC', 'RAILWAY')), (-1, ('GRAND', 'TRUNK', 'RAILWAY'))):
        for k, w in enumerate(t):
            frieze(s * 18.8, 17.6 - 0.85 * k, -1.4, w, 0.5, tracking=0.5)
    frieze(107.25, 13.75, -2.5, 'OFFICES', 0.5)
    frieze(-107.25, 13.75, -2.5, 'OFFICES', 0.5)
with b.part(
    'corner', 0, refine=False
):  # parapets round the stairs at Bay and York Street, the western one carries the station name
    for s in (1, -1):
        with b.at(scale=(s, 1, 1)):
            b.prism(
                [
                    (102.9, -14.5),
                    (122.2, -14.5),
                    (124.3, -13.5),
                    (125.1, -11.5),
                    (125.1, 23.6),
                    (124.5, 23.6),
                    (124.5, -11.3),
                    (123.9, -13),
                    (122, -13.9),
                    (102.9, -13.9),
                ],
                -5,
                1.25,
                fin('concrete', '#9a968c', lift=1.2, streaks=0.5),
                top=plain,
            )
    with b.at(-114.2, 0.4, -14.78, yaw=180):
        b.text(
            'UNION STATION',
            fin('metal_dark', '#4b4e4f', streaks=0.1),
            size=1.35,
            depth=0.28,
            font='Archivo',
            weight=700,
            tracking=0.08,
        )
for s in (1, -1):
    b.solid(
        [
            (s * x, z)
            for x, z in [
                (0, 5.5),
                (40.6, 5.5),
                (40.6, 0),
                (99.3, 0),
                (99.3, -2.4),
                (115, -2.4),
                (115, 9.3),
                (114.1, 9.3),
                (114.1, 48.4),
                (90.4, 48.4),
                (90.4, 15.7),
                (39.9, 15.7),
                (39.9, 8),
                (0, 8),
            ]
        ],
        18.5,
        stone,
    )
    b.solid(
        [
            (s * x, z)
            for x, z in [
                (39.9, 28.9),
                (90.4, 28.9),
                (90.4, 48.4),
                (40.6, 48.4),
                (40.6, 46),
                (0, 46),
                (0, 36.4),
                (39.9, 36.4),
            ]
        ],
        18.5,
        stone,
    )
    b.solid([(s * x, z) for x, z in [(0, 8), (39.9, 8), (39.9, 36.4), (0, 36.4)]], 30, stone)
b.solid(
    [(-179, 53.2), (179.6, 53.2), (179.6, 132.6), (64, 132.6), (64, 144.6), (-179, 144.6)],
    10,
    fin('roof_membrane', '#a9a59b'),
)

for x, z in COLS[:9]:
    for s in (1, -1):
        b.flood((s * x, 0.4, z - 2.4), (0, 1, 0.22), 5200, 26, 16, 44)
for k in range(9):
    b.flood((-17.7 + 4.42 * k, 0.5, 1.2), (0, 1, 0.75), 2600, 18, 25, 75)
for s in (1, -1):
    for x in (28.6, 35.2):
        b.flood((s * x, 0.5, 1.6), (0, 1, 0.6), 2600, 18, 25, 75)
    for k in range(7):
        b.flood((s * (44 + 8.6 * k), 1.8, -4.4), (0, 1, 0.5), 2400, 28, 22, 85)
    for x in (101.5, 107.2, 113):
        b.flood((s * x, 0.6, -6.4), (0, 1, 0.3), 2600, 28, 20, 82)
for x in (-32, -11, 11, 32):
    b.light('point', (x, 7.5, 2.6), '#ffdfae', 700, 16, channel='hall')
b.collide(
    [
        (-40.6, -4.4),
        (40.6, -4.4),
        (40.6, -1.3),
        (99.3, 0),
        (99.3, -2.7),
        (115.4, -2.7),
        (115.4, 9.3),
        (114.2, 48.5),
        (-114.2, 48.5),
        (-115.4, 9.3),
        (-115.4, -2.7),
        (-99.3, -2.7),
        (-99.3, 0),
        (-40.6, -1.3),
    ],
    -5,
    13,
)
for s in (1, -1):
    b.collide([(s * 43.7, -14.7), (s * 102.3, -14.7), (s * 102.3, -1), (s * 43.7, -1)], -1, 1.2)
for s in (1, -1):
    b.collide(
        [
            (s * x, z)
            for x, z in [
                (102.9, -14.5),
                (122.2, -14.5),
                (125.1, -11.5),
                (125.1, 23.6),
                (124.5, 23.6),
                (122, -13.9),
                (102.9, -13.9),
            ]
        ],
        -5,
        1.3,
    )
b.save()
