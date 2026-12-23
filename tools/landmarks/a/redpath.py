"""Redpath sugar refinery (1958) on Queens Quay East: the white windowless block with its red name, the striped office, silos and conveyors, and the dark raw sugar shed on the slip.
World coordinates. Outlines from OpenStreetMap, levels from the City massing (51G nos. 48 and 242), heights on the street side from photos."""

import os, sys

sys.path[:0] = [os.path.join(os.path.dirname(__file__), '..'), os.path.dirname(__file__)]
from common import *
from towers import *

O, E, Q = A3((505.0, 1245.4)), A3((0.9845, -0.1753)), A3((0.1753, 0.9845))
at = lambda e, s: tuple(O + E * e + Q * s)
YW, YN = (
    -79.9,
    190.1,
)  # north-west corner of the white block, along the street, towards the lake; yaw of lettering on west and north faces
BLOCK = [
    at(*p)
    for p in (
        (0, 0),
        (44.5, 0),
        (44.5, 5.6),
        (52.1, 5.6),
        (52.1, 23),
        (44.5, 23),
        (44.5, 35.5),
        (26.6, 35.5),
        (26.6, 22.6),
        (0, 22.6),
    )
]
TOP, G = 43.6, 1.1
b = Landmark(
    'redpath',
    'Redpath Sugar Refinery',
    osm=[43804626, 43807766, 43809875, 168885985, 168885986, 286527483, 404559250],
    near=480,
    ao=8,
    ground=1.2,
    footprints=[[(464, 1236), (590, 1212), (668, 1206), (712, 1208), (716, 1396), (486, 1396), (466, 1300)]],
)
b.lods[1] = 2600.0
b.channel('sign', '#ff2014', nits=9)
b.channel('flood', '#ffc58a', on='street')
b.channel('lamp', '#ffc58a', nits=1800, on='street')
b.channel('beacon', '#ff1a10', nits=900, on='night')

white = fin(
    'brick_painted',
    '#cdcbc4',
    detail=0.7,
    streaks=0.6,
    grime=0.65,
    macro=0.13,
    macro_size=15,
    block=(11.35, 0),
    joint=0.09,
    joint_dark=0.55,
    stagger=0.0,
    tone=0.02,
)
band = fin('brick_painted', '#cbc8c1', detail=0.8, streaks=0.2)
coping = fin('metal_panel', '#8a8780', streaks=0.2)
strip = glazing(
    grid=(1.5, 1.9),
    glass='#74868a',
    reflect=0.24,
    frame='#2c3236',
    frame_w=0.03,
    mull_w=0.07,
    room=1,
    room_bays=3,
    lit=0.7,
    lamp='#ffe2b8',
    lamp_nits=0.55,
)
teal = glazing(
    grid=(1.62, 1.72),
    glass='#3c6a76',
    reflect=0.34,
    frame='#7fa39c',
    frame_w=0.0,
    mull_w=0.09,
    room=1,
    room_bays=3,
    lit=0.6,
    **glow('#3c6a76', '#ffeccb', 0.45, 0.5),
)
lobby = glazing(
    grid=(1.95, 4.2),
    mull=(1, 2),
    glass='#6b7f82',
    reflect=0.22,
    frame='#4f7f7b',
    frame_w=0.05,
    mull_w=0.07,
    room=3,
    storey=4.4,
    lit=0.7,
    lamp='#ffe0b4',
    lamp_nits=0.4,
)
pane = glazing(glass='#20282b', reflect=0.25, room=0)
louvre = fin('metal_dark', '#3a3631', rib=0.16, rib_axis=1, rib_shape=1, rib_slope=0.8)
gravel = fin('roof_gravel', '#7d786f')
membrane = fin('roof_membrane', '#8c8a85', block=(3, 60), joint=0.04, joint_dark=0.15)
conc = fin('concrete', '#b3a58c', lift=1.3, joint=0.015, joint_dark=0.16, streaks=0.45, macro=0.1)
steel = fin('steel', '#8d9091', rough=0.5)
yellow = fin('metal_panel', '#b98d1c', detail=0.3, streaks=0.2)
blue = fin('metal_panel', '#1c3a78', detail=0.4, streaks=0.3)
black = fin(
    'metal_panel',
    '#23282a',
    rib=0.27,
    rib_shape=1,
    rib_slope=0.75,
    streaks=0.35,
    grime=0.5,
    macro=0.18,
    macro_size=22,
    rough=0.55,
)
under = fin('metal_dark', '#141617', streaks=0.0)
wall_e = fin(
    'metal_panel',
    '#46525b',
    rib=0.3,
    rib_shape=1,
    rib_slope=0.5,
    block=(6.2, 0),
    joint=0.3,
    joint_dark=0.6,
    stagger=0.0,
    streaks=0.4,
    grime=0.6,
)
pale = fin('metal_panel', '#9db0b9', rib=0.3, rib_shape=1, rib_slope=0.35, streaks=0.45, grime=0.6)
grey = fin('metal_panel', '#8b9192', rib=0.25, rib_shape=1, rib_slope=0.6, streaks=0.35, block=(0, 6.0), joint=0.03)
beige = fin(
    'metal_panel', '#b9b3a4', rib=0.3, rib_shape=1, rib_slope=0.6, streaks=0.5, grime=0.5, block=(0, 7.0), joint=0.03
)
red = fin('brick_red', '#7d4234', streaks=0.35, grime=0.6)
dark = fin('brick_dark', '#6a4637', streaks=0.4, grime=0.6)
green = fin('metal_panel', '#1f6a45', detail=0.4, streaks=0.3)
box = fin('metal_panel', '#d6d6d2', rib=0.4, rib_shape=1, rib_slope=0.2, streaks=0.35, grime=0.5)
hall = red(
    kind='windows',
    grid=(5.2, 7.2),
    win=(3.4, 3.8),
    sill=0.1,
    glass=lin('#59605f'),
    frame=lin('#4b4f4e'),
    mull=(1, 5),
    mull_w=0.06,
    room=0,
    reflect=0.1,
)
grey_w = grey(
    kind='windows',
    grid=(6.0, 6.2),
    win=(1.5, 1.3),
    sill=2.6,
    glass=lin('#4a5455'),
    frame=lin('#2b2e2f'),
    mull=(2, 1),
    room=4,
    lamp='#ffd9a4',
    lamp_nits=0.3,
    lit=0.3,
)


def stain(p, d, n, u0, u1, y0, y1, u_uv, tint='#e0c7a4', nu=5, nv=6):
    """Rust running down a wall: a small grid just in front of it whose tint fades out at the sides and downwards. u_uv = where the wall's own pattern starts, so that brick and joints line up."""
    U, V = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv))
    w = np.sin(np.pi * U) ** 0.8 * np.clip(V * 1.05, 0, 1) ** 1.4 * np.where(V > 0.99, 0, 1)
    c = np.round(255 + (srgb8(tint) - 255) * w[..., None]).astype(np.uint8).reshape(-1, 3)
    u, y = u0 + (u1 - u0) * U.ravel(), y0 + (y1 - y0) * V.ravel()
    P = np.c_[p[0] + d[0] * u + n[0] * 0.006, y, p[1] + d[1] * u + n[1] * 0.006]
    i = (np.arange(nv - 1)[:, None] * nu + np.arange(nu - 1)).ravel()
    b.emit(
        P,
        np.tile((n[0], 0, n[1]), (len(P), 1)),
        np.c_[u + u_uv, y],
        np.concatenate([np.c_[i, i + 1, i + nu + 1], np.c_[i, i + nu + 1, i + nu]]),
        white,
    )
    b.cur['mesh'].C[-1] = c


def block(lod):
    """The white block: brick panels 11.35 m wide between open joints, a louvre and a handful of small windows."""
    small = lambda u, y, w=1.1, h=0.9: Opening(u - w / 2, y, w, h, depth=0.2, glass=pane, frame=steel, frame_w=0.05)
    W = (
        [Opening(7.7, 29.9, 3.4, 1.8, depth=0.3, glass=louvre)]
        + [small(15.6, y) for y in (40.0, 35.0, 29.35, 22.95)]
        + [small(2.5, 17.7), small(8.3, 17.4)]
    )
    S = {
        0: (W, 0.0),
        9: (
            [
                small(44.5 - u, y, 0.8, 0.8)
                for u, y in ((28.0, 27.6), (23.7, 21.4), (29.0, 21.0), (6.2, 17.0), (35.6, 12.0))
            ],
            1.45,
        ),
        3: ([small(6, y) for y in (12, 20, 28, 36)], 0.0),
        6: ([small(5 + 7 * k, y, 1.4) for k in range(2) for y in (24.0, 31.0, 38.0)], 0.0),
    }
    for p, q in sides(BLOCK):
        mid = (A3(p) + q) / 2 - O
        e, s = mid @ E, mid @ Q
        ops, u0 = (
            S[0]
            if abs(e) < 0.1
            else S[9]
            if abs(s) < 0.1
            else S[3]
            if abs(e - 52.1) < 0.1
            else S[6]
            if abs(s - 35.5) < 0.1
            else ((), 0.0)
        )
        if lod:
            skin(b, [p, q], 0, TOP, white, pane=0, closed=False)
        else:
            b.wall(p, q, 0, TOP, white, ops, u0=u0)
    flat_roof(b, BLOCK, TOP, gravel, white, h=0.8, cop=coping)
    b.lathe([(0.28, TOP), (0.28, 49)], steel, 10 if lod == 0 else 5, cx=510.2, cz=1250.5)
    b.prism([at(*p) for p in ((30, 8), (38, 8), (38, 15), (30, 15))], TOP - 0.8, TOP + 2.6, grey, top=membrane)


def stains():
    p = at(0, 0)
    n = (-E[0], -E[1])
    [
        stain(p, Q, n, *k, 0.0)
        for k in ((7.3, 11.3, 20.5, 29.9), (0.1, 3.2, 12.0, 24.0), (11.6, 14.4, 27.0, 43.0), (15.0, 17.0, 14.0, 23.0))
    ]
    q = at(44.5, 0)
    m = (-Q[0], -Q[1])
    [stain(q, -E, m, *k, 1.45) for k in ((30.6, 33.0, 20.0, 43.0), (40.5, 44.4, 6.0, 26.0), (14.4, 17.6, 15.0, 28.0))]


def tower():
    """Steel service tower with yellow railings behind the block."""
    x, z = 510.6, 1272.6
    with b.at(x, 0, z, yaw=-10.1 + 20):
        lattice(b, 0, 0, 17.8, 41.6, 2.7, 2.7, [steel], step=2.4, r=0.09)
        b.lathe([(0.55, 17.8), (0.55, 40.2), (0.2, 41.0)], grey(rib=0.0), 10)
        for y in (24.0, 29.2, 34.4, 39.6):
            b.box((-1.75, y, -1.75), (1.75, y + 0.12, 1.75), steel)
            for h in (0.55, 1.1):
                b.sweep(
                    [(-1.72, y + h, 1.72), (1.72, y + h, 1.72), (1.72, y + h, -1.72), (-1.72, y + h, -1.72)],
                    [(-0.04, -0.04), (0.04, -0.04), (0.04, 0.04), (-0.04, 0.04)],
                    yellow,
                    closed=True,
                )
            for i in range(12):
                a = (-1.72 + 1.147 * (i % 3), 1.72)
                c = [(a[0], a[1]), (a[1], -a[0]), (-a[0], -a[1]), (-a[1], a[0])][i // 3]
                b.box((c[0] - 0.03, y, c[1] - 0.03), (c[0] + 0.03, y + 1.1, c[1] + 0.03), yellow, faces='xXzZ')


def office(lod):
    """Three white bands over a glass ground floor, a green-glass storey set back on top and a glass stair at the south-west corner."""
    X0, S0, S1, S2 = -44.5, -1.5, 11.3, 16.1
    box_ = lambda e0, s0, e1, s1: [at(e0, s0), at(e1, s0), at(e1, s1), at(e0, s1)]
    full, inner = box_(X0, S0, 0, S1), box_(X0 + 0.35, S0 + 0.35, 0, S1)
    for y0, y1 in ((5.3, 7.0), (8.86, 10.4), (12.35, 14.45)):
        b.prism(full, y0, y1, band, top=band, bottom=band)
    flat_roof(b, full, 14.45, gravel, band, h=0.5, cop=coping)
    for y0, y1 in ((7.0, 8.86), (10.4, 12.35)):
        skin(b, inner, y0, y1, strip, v0=y0)
    skin(b, box_(X0 + 1.4, S0 + 1.3, 0, S1), 0, 5.3, lobby, v0=G)
    b.prism(box_(-39.5, S1, 0, S2), 0, 14.45, band, top=gravel)
    skin(b, box_(-43.1, S1, -39.4, S2 + 0.05), 0, 17.8, teal, v0=0.6)
    r = box_(X0 + 1.3, S0 + 1.3, -28.5, S2)
    skin(b, r, 13.9, 17.8, teal, v0=14.36)
    b.cap(r, 17.8, membrane)
    b.prism(
        [at(*p) for p in ((X0 + 1.2, S0 + 1.2), (-28.4, S0 + 1.2), (-28.4, S2 + 0.1), (X0 + 1.2, S2 + 0.1))],
        17.8,
        18.1,
        coping,
        top=membrane,
        bottom=coping,
    )
    b.prism(box_(-41.6, 10.6, -36.2, 15.9), 17.8, 21.5, box(rib=0.32, rib_axis=1), top=membrane)
    if lod:
        return
    for e in np.linspace(X0 + 1.7, -1, 8):
        x, z = at(e, S0 + 0.9)
        b.box((x - 0.2, 0, z - 0.2), (x + 0.2, 5.3, z + 0.2), band, faces='xXzZ')  # columns under the overhang
    ink = fin('metal_dark', '#1d2022', streaks=0.0)
    x, z = at(X0, S0 + 1.6)
    with b.at(x, 5.75, z, yaw=YW):
        b.text('95', ink, size=0.72, depth=0.05, font='LibreFranklin', weight=700)
    x, z = at(X0 + 1.5, S0)
    with b.at(x, 5.75, z, yaw=YN):
        b.text('95', ink, size=0.72, depth=0.05, font='LibreFranklin', weight=700)
    p, q = at(X0 + 1.33, S0 + 2.4), at(X0 + 1.33, S0 + 6.4)
    b.quad((p[0], 3.75, p[1]), (q[0], 3.75, q[1]), (q[0], 4.75, q[1]), (p[0], 4.75, p[1]), box(rib=0.0))
    x, z = at(X0 + 1.32, S0 + 4.4)
    with b.at(x, 4.1, z, yaw=YW):
        b.text('SUGAR MUSEUM', ink, size=0.3, depth=0.02, font='LibreFranklin', weight=600)


def gallery(p, q, f, w=2.7, h=3.0):
    b.sweep([p, q], [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)], f)


def trestle(x, z, y, f, spread, yaw=-1.0, lod=0):
    """Pair of legs that lean together, tied by crosses."""
    with b.at(x, 0, z, yaw=yaw):
        n = max(1, round(y / 7.0))
        at_ = lambda s, i: (0, G - 0.3 + (y - G) * i / n, s * (spread + (1.1 - spread) * i / n))
        for s in (-1, 1):
            b.tube([at_(s, 0), at_(s, n)], 0.24, f, seg=6 if lod == 0 else 4)
        if lod == 0:
            [
                (
                    b.tube([at_(-1, i + 1), at_(1, i + 1)], 0.13, f, seg=5),
                    b.tube([at_(-1, i), at_(1, i + 1)], 0.1, f, seg=5),
                )
                for i in range(n)
            ]


def yard(lod):
    """Process buildings, silos, chimney and the boxed conveyors between them."""
    for r, y, f, t in (
        ([(511.2, 1280.3), (537.4, 1275.7), (534.1, 1256.7), (507.9, 1261.3)], 17.8, grey_w, gravel),
        ([(504.7, 1312.9), (524.2, 1309.6), (520.4, 1287.5), (500.9, 1290.9)], 18.8, grey_w(color='#a9aba6'), membrane),
        (
            [(523.1, 1303.4), (532.2, 1301.8), (527.5, 1277.5), (512.6, 1280.1), (514.1, 1288.7), (520.4, 1287.6)],
            13.6,
            dark,
            gravel,
        ),
        ([(562.6, 1271.2), (559.6, 1254), (550.5, 1256), (555.0, 1272.6)], 19.3, beige, membrane),
        ([(543.0, 1291.7), (555.6, 1289.5), (552.7, 1272.9), (540.1, 1275.1)], 20.8, grey_w(color='#c3c1b8'), membrane),
        ([(558.8, 1308.6), (555.5, 1289.5), (542.9, 1291.7), (546.2, 1310.8)], 13.6, dark, gravel),
        (
            [(633.8, 1294.1), (630.1, 1271.5), (593.2, 1277.4), (595.2, 1290.2), (592.8, 1290.7), (594.4, 1300.4)],
            26.8,
            beige,
            membrane,
        ),
        (
            [
                (594.4, 1300.4),
                (599.8, 1299.4),
                (598.4, 1289.7),
                (605.1, 1288.6),
                (603.6, 1278.8),
                (593.6, 1280.4),
                (595.2, 1290.2),
                (592.8, 1290.7),
            ],
            29.8,
            grey,
            membrane,
        ),
        (
            [(600.5, 1310.0), (646.0, 1303.0), (655.5, 1378.0), (601.6, 1386.2), (590.5, 1318.0)],
            11.8,
            grey(color='#7b8280'),
            membrane,
        ),
        ([(601.6, 1386.1), (596.7, 1355.3), (567.0, 1360.1), (571.9, 1390.9)], 9.8, red, gravel),
        (
            [(542.2, 1339.7), (505.0, 1345.9), (500.3, 1317.5), (481.7, 1320.6), (491.5, 1379.4), (547.2, 1370.1)],
            8.4,
            hall,
            gravel,
        ),
        ([(503.4, 1333.9), (518.4, 1331.2), (515.3, 1313.6), (500.2, 1316.3)], 18.4, dark, gravel),
        (
            [(479.9, 1305.3), (495.1, 1302.7), (498.1, 1298.6), (497.2, 1292.8), (492.6, 1289.9), (477.4, 1292.6)],
            6.4,
            dark,
            gravel,
        ),
        (
            [
                (527.3, 1326.0),
                (525.3, 1313.4),
                (538.5, 1311.2),
                (537.0, 1302.1),
                (523.3, 1304.3),
                (524.2, 1309.6),
                (506.2, 1312.6),
                (506.6, 1315.2),
                (515.5, 1313.7),
                (517.9, 1327.6),
            ],
            13.9,
            grey(color='#90958f'),
            membrane,
        ),
        (
            [(569.2, 1331.9), (551.3, 1334.9), (549.8, 1326.3), (566.8, 1323.6), (568.3, 1326.2)],
            32.8,
            beige(color='#a9a698'),
            membrane,
        ),
        ([(541.0, 1298.4), (543.7, 1298.0), (544.1, 1300.7), (541.4, 1301.1)], 13.6, grey, membrane),
        ([(541.7, 1302.7), (544.4, 1302.3), (544.8, 1305.0), (542.1, 1305.4)], 16.4, grey, membrane),
    ):
        b.prism(r, 0, y, f, top=t)
        if lod == 0:
            b.prism(offset(r, 0.12), y - 0.1, y + 0.22, coping, top=t, bottom=coping)
    seg = 28 if lod == 0 else 12
    b.lathe([(7.6, 0), (7.6, 39.2), (7.3, 40.0), (0, 40.4)], conc, seg, cx=566.5, cz=1286.2)
    b.lathe([(7.6, 0), (7.6, 31.2), (7.3, 31.8), (0, 32.2)], conc, seg, cx=568.9, cz=1301.2)
    b.lathe(
        [(2.5, 0), (1.75, 62.6), (1.95, 63.2), (1.95, 65), (1.5, 65), (1.5, 60)],
        dark(lift=1.4, joint=0.02, joint_dark=0.2),
        18 if lod == 0 else 8,
        cx=497,
        cz=1320,
    )
    b.lathe([(1.77, 52), (1.86, 52), (1.86, 52.8), (1.77, 52.8)], conc, 18 if lod == 0 else 8, cx=497, cz=1320)
    lattice(b, 575.6, 1286.2, 20 if lod else 39.5, 60, 2.4, 2.4, [yellow], step=2.4, r=0.1, lod=lod)
    b.box((573.9, 56.4, 1284.5), (577.3, 60.4, 1287.9), grey, top=membrane)
    b.box((574.4, 0, 1285.0), (576.8, 40, 1287.4), grey)
    K = black(rib=0.5, rib_slope=0.4)
    for p, q in (
        ((559.0, 38.3, 1254.0), (641.0, 12.2, 1255.2)),
        ((553.0, 34.3, 1272.0), (564.0, 36.3, 1289.0)),
        ((566.0, 33.4, 1290.0), (595.6, 30.8, 1288.0)),
        ((569.5, 36.4, 1297.0), (569.5, 36.4, 1290.0)),
        ((604.0, 31.2, 1284.0), (664.0, 33.8, 1284.0)),
        ((542.0, 16.0, 1300.0), (596.0, 24.0, 1296.0)),
        ((676.0, 21.0, 1381.1), (640.0, 16.0, 1386.6)),
        ((594.0, 9.0, 1283.0), (561.0, 9.0, 1270.0)),
    ):
        gallery(p, q, K)
    for x, z, y, s in (
        (572.0, 1254.2, 32.6, 3.4),
        (589.0, 1254.5, 27.3, 3.0),
        (606.5, 1254.7, 21.8, 2.6),
        (623.5, 1255.0, 16.4, 2.2),
    ):
        trestle(x, z, y, blue, s, lod=lod)
    trestle(642.0, 1284.0, 31.4, steel, 3.0, lod=lod)
    if lod:
        return
    for x, z, r, y in (
        (536.0, 1296.0, 1.6, 22.0),
        (539.5, 1297.5, 1.2, 19.0),
        (584.0, 1290.0, 2.2, 17.0),
        (586.0, 1296.0, 1.8, 14.0),
        (507.0, 1300.0, 1.1, 24.5),
        (543.7, 1309.0, 2.2, 16.4),
        (544.5, 1313.8, 2.2, 16.7),
        (544.5, 1320.4, 3.2, 18.3),
        (487.6, 1307.8, 2.35, 15.2),
        (482.4, 1308.7, 2.35, 15.7),
        (484.2, 1298.7, 3.2, 8.3),
    ):
        b.lathe(
            [(r, 0), (r, y - r * 0.5), (r * 0.7, y - r * 0.12), (0, y)], grey(rib=0.0, color='#b2b7b7'), 14, cx=x, cz=z
        )  # vessels and stacks
    for p in (
        [(536, 21, 1296), (536, 24.4, 1296), (548, 24.4, 1294), (548, 20.8, 1294)],
        [(584, 16.8, 1290), (584, 21, 1290), (594, 21, 1288.6)],
        [(539.5, 9, 1298), (552, 9, 1312), (590, 9, 1306)],
        [(539.5, 10, 1298.6), (552, 10, 1312.8), (590, 10, 1306.8)],
    ):
        b.tube(p, 0.35, steel, seg=8)
    for i in range(9):  # trailers on the dock
        with b.at(499.5 + i * 5.1, G, 1385.6 - i * 0.84, yaw=-10):
            b.box((-1.27, 1.2, -6.4), (1.27, 4.0, 6.4), box)
            [b.box((-1.2, 0, z0), (1.2, 1.0, z0 + 1.0), under) for z0 in (3.6, 4.8)]
            b.box((-1.0, 0.2, -4.6), (-0.8, 1.2, -4.4), under)
            b.box((0.8, 0.2, -4.6), (1.0, 1.2, -4.4), under)


# ------------------------------------------------------------------------------------------------ raw sugar shed: c =
# metres east of its west wall, t = metres south of its north gable
W0, A_, C_, LEN = A3((632.2, 1223.3)), A3((0.1613, 0.9869)), A3((0.9884, -0.1522)), 156.2
S = lambda c, t, y: (W0[0] + C_[0] * c + A_[0] * t, y, W0[1] + C_[1] * c + A_[1] * t)


def shed(lod):
    PE = [
        ((39.6, 0), (39.6, 8.4), wall_e),
        ((39.6, 8.4), (42.2, 8.4), under),
        ((42.2, 8.4), (37.7, 13.8), black),
        ((37.7, 13.8), (37.7, 15.7), under),
        ((37.7, 15.7), (38.3, 15.7), under),
        ((38.3, 15.7), (20.9, 33.5), black),
        ((20.9, 33.5), (19.4, 33.5), black),
    ]
    PW = [
        ((0, 0), (0, 14.4), grey(color='#5d6665')),
        ((0, 14.4), (-0.5, 14.1), under),
        ((-0.5, 14.1), (19.4, 33.5), black),
    ]
    for (c0, y0), (c1, y1), f in PE:
        b.quad(S(c0, LEN, y0), S(c0, 0, y0), S(c1, 0, y1), S(c1, LEN, y1), f)
    for (c0, y0), (c1, y1), f in PW:
        b.quad(S(c0, 0, y0), S(c0, LEN, y0), S(c1, LEN, y1), S(c1, 0, y1), f)
    out = [
        (0, 0),
        (39.6, 0),
        (39.6, 8.4),
        (42.2, 8.4),
        (37.7, 13.8),
        (37.7, 15.7),
        (38.3, 15.7),
        (20.9, 33.5),
        (19.4, 33.5),
        (-0.5, 14.1),
        (0, 14.4),
    ]
    for t, s in ((0, -1), (LEN, 1)):
        b.poly([S(c, t, y) for c, y in out], black(rib=0.3, color='#262b2c'), up=(A_[0] * s, 0, A_[1] * s))
    for t in (12, 41, 50, 96, 105, 138):  # fire walls stand out as pairs of ribs on the roof
        for (c0, y0), (c1, y1) in (((38.3, 15.7), (20.9, 33.5)), ((-0.5, 14.1), (19.4, 33.5))):
            p, q = A3(S(c0, t, y0)), A3(S(c1, t, y1))
            b.sweep([p, q], [(-0.35, -0.1), (0.35, -0.1), (0.35, 0.32), (-0.35, 0.32)], under)
    e = [(692.4, 1379.5), (702.5, 1378.0), (701.3, 1370.2), (691.3, 1371.7)]
    b.prism(
        e,
        0,
        21.8,
        pale(
            kind='windows',
            grid=(3.3, 6.6),
            win=(0.9, 1.2),
            sill=3.0,
            glass=lin('#39474d'),
            frame=lin('#d7dbdb'),
            room=0,
        ),
        top=membrane,
    )
    h = [(680.4, 1380.1), (679.3, 1373.6), (673.0, 1374.7), (674.1, 1381.2)]
    b.prism(h, 25.2, 34.4, grey, top=membrane, bottom=under)
    b.prism([(635.1, 1387.5), (641.4, 1386.5), (640.3, 1380.1), (634.0, 1381.1)], 0, 17.8, pale, top=membrane)
    for p in h[:2] if lod else h:
        b.tube([(p[0], 25.2, p[1]), (p[0], 0, p[1])], 0.28, steel, seg=6)
    gallery((681.0, 27.0, 1377.0), (694.0, 20.0, 1375.0), black(rib=0.5), 2.2, 2.4)
    if lod:
        return
    for i, t in enumerate(np.arange(8, LEN - 6, 15.5)):  # loading doors under the lean-to
        p, q = S(39.62, t + 4.2, 0), S(39.62, t, 0)
        b.quad(
            (p[0], 0, p[2]),
            (q[0], 0, q[2]),
            (q[0], 6.0, q[2]),
            (p[0], 6.0, p[2]),
            under if i % 3 == 1 else grey(rib=0.2, rib_axis=1, color='#59666d'),
        )
    p, q = S(14, -0.03, 0), S(8, -0.03, 0)
    b.quad(
        (p[0], 0, p[2]),
        (q[0], 0, q[2]),
        (q[0], 6.5, q[2]),
        (p[0], 6.5, p[2]),
        grey(rib=0.2, rib_axis=1, color='#4c5557'),
    )


def crane():
    """The green grab unloader that travels along the slip."""
    x, _, z = S(46.8, 14, 0)
    with b.at(x, G, z, yaw=-9.4):
        for sx in (-3.0, 3.0):
            for sz in (-3.6, 3.6):
                b.tube([(sx, 0, sz), (sx * 0.55, 9.0, sz * 0.5)], 0.3, steel, seg=6)
                b.box((sx - 0.5, 0, sz - 0.9), (sx + 0.5, 0.7, sz + 0.9), under)
            b.tube([(sx, 0.9, -3.6), (sx, 0.9, 3.6)], 0.22, steel, seg=6)
            b.tube([(sx, 0.9, -3.6), (sx * 0.55, 9.0, 1.8)], 0.14, steel, seg=5)
            b.tube([(sx, 0.9, 3.6), (sx * 0.55, 9.0, -1.8)], 0.14, steel, seg=5)
        b.lathe([(2.3, 9.0), (2.3, 9.9), (1.6, 10.0)], under, 16)
        with b.at(0, 10, 0, yaw=128):
            b.box((-2.1, 0, -4.4), (2.1, 3.4, 2.6), green, top=grey)
            b.box((0.6, 0.6, 2.6), (2.1, 3.0, 3.9), pane(room=4, lamp='#ffe0b0', lamp_nits=0.2))
            b.box((-1.6, 0.2, -6.4), (1.6, 2.6, -4.4), under)
            arc_ = [(0, 3.0, 0.4), (0, 9.0, 2.6), (0, 15.0, 6.8), (0, 18.6, 12.0), (0, 19.4, 16.5), (0, 18.3, 20.6)]
            for s in (-0.75, 0.75):
                b.sweep([(s, y, z_) for _, y, z_ in arc_], [(-0.2, -0.6), (0.2, -0.6), (0.2, 0.6), (-0.2, 0.6)], green)
            for (_, y0, z0), (_, y1, z1) in zip(arc_, arc_[1:]):
                b.tube([(-0.75, y0, z0), (0.75, y1, z1)], 0.12, green, seg=5)
            b.sweep(
                [(0, 3.0, -3.2), (0, 14.5, -1.4), (0, 16.2, 7.2)],
                [(-0.25, -0.35), (0.25, -0.35), (0.25, 0.35), (-0.25, 0.35)],
                green,
            )
            [b.tube([(s, 18.4, 20.4), (s, 4.0, 20.4)], 0.05, under, seg=4) for s in (-0.5, 0.5)]
            b.loft(
                [
                    [(-1.2, 1.6, 21.6), (1.2, 1.6, 21.6), (1.2, 1.6, 19.2), (-1.2, 1.6, 19.2)],
                    [(-0.7, 4.0, 20.8), (0.7, 4.0, 20.8), (0.7, 4.0, 20.0), (-0.7, 4.0, 20.0)],
                ],
                grey(rib=0.0),
                crease=20,
            )
        b.loft(
            [
                [(-1.0, 5.4, 1.0), (1.0, 5.4, 1.0), (1.0, 5.4, -1.0), (-1.0, 5.4, -1.0)],
                [(-3.2, 8.8, 3.2), (3.2, 8.8, 3.2), (3.2, 8.8, -3.2), (-3.2, 8.8, -3.2)],
            ],
            green,
            crease=20,
        )


for lod in (0, 1):
    with b.part('block', lod, refine=3.0 if lod == 0 else False):
        block(lod)
        office(lod)
    with b.part('yard', lod, refine=3.5 if lod == 0 else False):
        yard(lod)
    with b.part('shed', lod, refine=5.0 if lod == 0 else False):
        shed(lod)
with b.part('steel', 0, refine=False):
    tower()
    crane()
with b.part('stains', 0, refine=False, bake=False):
    stains()
x, z = at(-0.0, 0.55 + 5.35)
with b.part('name', 0, refine=False, bake=False):
    with b.at(x, 36.9, z, yaw=YW, scale=(1, 1.65, 1)):
        b.text(
            'Redpath',
            sign('sign', '#c01a1e', rough=0.45),
            size=2.05,
            depth=0.5,
            font='PlayfairDisplay',
            weight=800,
            side=fin('metal_panel', '#8f1518', detail=0.2),
        )
with b.part('name', 1, refine=False, bake=False):
    with b.at(x, 36.9, z, yaw=YW):
        b.quad(
            (-5.1, 0.5, 0.3), (5.1, 0.5, 0.3), (5.1, 2.9, 0.3), (-5.1, 2.9, 0.3), sign('sign', '#c4777a', bright=0.45)
        )
mast = fin('metal_panel', '#c9cbca', detail=0.2, streaks=0.1)
with b.part('flags', 0, refine=False, bake=False):
    flag(b, 465.1, 13.2, 1244.9, 25, h=1.5, pole=mast)
    flag(b, 461.5, 13.2, 1245.7, 25, h=1.5, pole=mast, colors=('#c4122a', '#c4122a'))

for x, z, y, d in (
    (548.5, 1312.0, 12.8, (0.2, -1, 0.6)),
    (560.5, 1262.0, 12.0, (0.8, -1, 0)),
    (590.0, 1303.5, 11.0, (-0.6, -1, 0.3)),
    (*S(43.0, 20, 0)[::2], 8.0, (0.3, -1, 0)),
    (*S(43.0, 66, 0)[::2], 8.0, (0.3, -1, 0)),
    (*S(43.0, 112, 0)[::2], 8.0, (0.3, -1, 0)),
    (691.4, 1368.5, 14.0, (0.4, -1, -0.4)),
    (520.0, 1346.8, 8.0, (0.1, -1, 0.5)),
    (*at(-20, 17)[:], 9.0, (0, -1, 0.4)),
):
    b.flood((x, y, z), d, 1500, reach=26, inner=30, outer=74)
    b.spark((x, y, z), 'lamp', 0.3)
for e in np.linspace(-42, -3, 7):
    x, z = at(e, -0.8)
    b.flood((x, 5.2, z), (0, -1, 0), 260, reach=9, inner=30, outer=75)
for x, z, y in ((495.2, 1320, 64.9), (498.8, 1320, 64.9), (575.6, 1286.2, 60.8), (510.2, 1250.5, 49.2)):
    b.spark((x, y, z), 'beacon', 0.35)
b.solid([at(*p) for p in ((-44.5, -0.3), (0, -0.3), (0, 16.1), (-43.1, 16.1))], 14.5, band)
b.solid(BLOCK, TOP, white)
b.solid([(511.2, 1280.3), (512.0, 1310.0), (504.7, 1312.9), (500.9, 1290.9)], 18.0, grey)
b.solid([(540.0, 1275.0), (561.0, 1272.0), (558.8, 1308.6), (546.2, 1310.8)], 17.0, grey)
b.solid([(593.2, 1277.4), (630.1, 1271.5), (633.8, 1294.1), (594.4, 1300.4)], 27.4, beige)
b.solid(
    [(595.0, 1312.0), (646.0, 1303.0), (657.0, 1377.0), (571.9, 1390.9), (567.0, 1360.1), (598.0, 1355.0)], 10.8, grey
)
b.solid(
    [(542.2, 1339.7), (505.0, 1345.9), (500.3, 1317.5), (481.7, 1320.6), (491.5, 1379.4), (547.2, 1370.1)], 8.4, red
)
b.solid(ngon(12, 7.6, cx=567.7, cz=1293.0), 35.0, conc)
b.solid([(569.2, 1331.9), (551.3, 1334.9), (549.8, 1326.3), (566.8, 1323.6)], 32.0, beige)
for c0, c1, y in ((0, 39.6, 14.0), (5.5, 34.4, 19.5), (11.0, 29.0, 25.0), (16.2, 24.2, 30.5)):
    b.solid([S(c, t, 0)[::2] for c, t in ((c0, 0), (c1, 0), (c1, LEN), (c0, LEN))], y, black)
b.collide(
    [
        at(*p)
        for p in (
            (-43.2, -0.3),
            (0, -0.3),
            (0, 0),
            (44.5, 0),
            (52.1, 5.6),
            (52.1, 23),
            (44.5, 35.5),
            (0, 35),
            (-43.1, 16.1),
        )
    ],
    0,
    20,
)
b.collide([S(c, t, 0)[::2] for c, t in ((0, 0), (39.6, 0), (39.6, LEN), (0, LEN))], 0, 14)
for q in (
    [(481.7, 1320.6), (500.3, 1317.5), (547.2, 1339), (547.2, 1370.1), (491.5, 1379.4)],
    [
        (558.7, 1278.0),
        (632.0, 1271.5),
        (657.4, 1377.5),
        (571.9, 1390.9),
        (567.0, 1360.0),
        (590.0, 1355.0),
        (576.8, 1309.0),
        (558.8, 1308.6),
    ],
    [(500.9, 1290.9), (540.0, 1278.0), (546.0, 1310.8), (504.7, 1312.9)],
):
    b.collide(q, 0, 8)
for x, z in ((572.0, 1254.2), (589.0, 1254.5), (606.5, 1254.7), (623.5, 1255.0)):
    b.collide(rect(x - 0.5, z - 3.4, x + 0.5, z + 3.4), 0, 6)
b.save()
