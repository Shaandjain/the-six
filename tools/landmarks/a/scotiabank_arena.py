"""Scotiabank Arena: the 1941 limestone Postal Delivery Building on Bay Street and Lake Shore, the dark arena rising behind it, the glass atrium with its screen on the square
and the office block at the north-east corner. World coordinates; outlines and floor lines measured on the City massing (part of building 2610)."""

import os, sys

sys.path[:0] = [os.path.join(os.path.dirname(__file__), '..'), os.path.dirname(__file__)]
from common import *
from towers import skin

SITE = [
    (-160.5, 1000),
    (-157, 970),
    (-147.5, 948),
    (-147.5, 936.5),
    (-78, 934.8),
    (-24, 931),
    (-17.5, 953),
    (-17.5, 1052),
    (-93, 1077),
    (-135, 1079),
    (-151, 1078),
]
b = Landmark('scotiabank_arena', 'Scotiabank Arena', footprints=[SITE], osm=[19882585], near=380, ao=6, ground=1.5)
b.lods[1] = 1500.0
b.channel('screen', '#ffffff', nits=95, on='screen')
b.channel('red', '#ff1408', nits=11)
b.channel('blue', '#3aa0ff', nits=55)
b.channel('small', '#fff0dc', nits=30)

lime = fin(
    'limestone',
    '#b0a490',
    block=(1.9, 0.76),
    joint=0.008,
    joint_dark=0.22,
    tone=0.05,
    streaks=0.22,
    grime=0.55,
    macro=0.08,
)
smooth = lime(block=(0, 0))
granite = fin('granite', '#26262a', block=(1.4, 0.8), joint=0.006, sheen=0.25, rough=0.25, streaks=0.05)
black = fin(
    'metal_panel',
    '#26272b',
    block=(3.6, 1.5),
    stagger=0,
    joint=0.02,
    joint_dark=0.5,
    tone=0.05,
    streaks=0.12,
    rough=0.42,
)
silver = fin('metal_panel', '#c6c7c8', block=(3.4, 2.4), stagger=0, joint=0.015, detail=0.5, streaks=0.14)
louvre = fin('metal_panel', '#83878b', rib=0.22, rib_axis=1, rib_shape=1, rib_slope=0.8, streaks=0.1)
trim = fin('metal_panel', '#d3d5d6', detail=0.3, streaks=0.05)
roof = fin('roof_membrane', '#a4a5a5', block=(3.6, 60), stagger=0, joint=0.06, joint_dark=0.15, streaks=0.0)
deck = fin('roof_gravel', '#8a8880')
rust = fin('rust', '#4b2f22', block=(0.42, 0.42), joint=0.07, stagger=0.5, joint_dark=0.4, tone=0.1)
letters = sign('red', '#c01822')
steelw = glazing(
    grid=(0.98, 1.6),
    frame='#24282c',
    frame_w=0.045,
    glass='#46525a',
    reflect=0.3,
    room=3,
    room_bays=3,
    room_depth=8,
    lit=0.9,
    lamp_nits=0.12,
)
ribbon = steelw(grid=(1.1, 1.35), room=1, lamp_nits=0.2)
bluewall = glazing(
    grid=(1.5, 1.88),
    frame='#2d4c93',
    frame_w=0.05,
    glass='#33475a',
    reflect=0.42,
    room=3,
    room_bays=4,
    room_depth=10,
    lit=0.9,
    lamp_nits=0.12,
)
atrium = glazing(
    grid=(1.62, 2.35),
    frame='#b9bec1',
    frame_w=0.03,
    glass='#5f7a7c',
    reflect=0.38,
    room=3,
    room_bays=5,
    room_depth=12,
    lit=1.1,
    lamp='#ffe9c8',
    lamp_nits=0.2,
    wobble=0.2,
)
doors = glazing(
    grid=(1.1, 2.7),
    frame='#8f9498',
    frame_w=0.05,
    glass='#5a6668',
    reflect=0.2,
    room=3,
    storey=5.8,
    ceiling=1,
    lit=1.2,
    lamp_nits=0.45,
)
office = glazing(
    grid=(1.5, 3.55),
    mull=(1, 2),
    mull_w=0.06,
    frame='#b4b9bb',
    frame_w=0.035,
    glass='#3a4650',
    reflect=0.4,
    spandrel_h=0.8,
    spandrel='#141a1f',
    spandrel_reflect=0.42,
    room=1,
    room_bays=3,
    lit=0.9,
    lamp_nits=0.5,
)

Q = A3([(-153.4, 975.6), (-23.6, 948.0), (-23.6, 1050.0), (-132.3, 1076.0)])
AX = unit((21.1, 100.4))
MID = Q.mean(0)


def H(x, z):
    s = (np.asarray(x) - MID[0]) * AX[0] + (np.asarray(z) - MID[1]) * AX[1]
    return np.maximum(29.5, 32.8 - 3.3 * (s / 50) ** 2)  # the roof is a shallow barrel


def bowl(lod):
    nu, nv = ((22, 18), (10, 10), (5, 6))[lod]
    u, v = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(1, 0, nv + 1))
    X = (
        ((1 - u) * (1 - v))[..., None] * Q[0]
        + (u * (1 - v))[..., None] * Q[1]
        + (u * v)[..., None] * Q[2]
        + ((1 - u) * v)[..., None] * Q[3]
    )
    Y = H(X[..., 0], X[..., 1])
    b.patch(np.stack([X[..., 0], Y, X[..., 1]], 2), roof, uv=X)

    def edge(e, f, y0=21.0, top=0.35):
        L = np.r_[0, np.cumsum(np.hypot(*np.diff(e, axis=0).T))]
        y = H(*e.T)
        b.patch(
            np.stack([np.c_[e[:, 0], np.full(len(e), y0), e[:, 1]], np.c_[e[:, 0], y + top, e[:, 1]]]),
            f,
            uv=np.stack([np.c_[L, np.full(len(e), y0)], np.c_[L, y]]),
        )
        if lod == 0:
            b.sweep(
                np.c_[e[:, 0], y + top, e[:, 1]],
                [(-0.45, -0.35), (0.08, -0.35), (0.08, 0.06), (-0.45, 0.06)],
                trim if f is silver else black,
                crease=20,
            )
        return L, y

    edge(X[0], black)
    edge(X[:, -1], black)
    edge(X[-1, ::-1], black)  # south, east, north (X rows run from south to north)
    w = X[::-1, 0]
    edge(w, silver)
    return w  # west, left to right seen from the square


def west(lod, w):
    """The square: louvred band with white fins, blue curtain wall and the glass atrium."""
    d = unit(w[-1] - w[0])
    n = np.array([-d[1], d[0]])
    L = np.hypot(*(w[-1] - w[0]))
    at = lambda s, o=0.0: w[0] + d * s + n * o
    W = [(-158.5, 1002.6), (-159.9, 1028.1), (-150.1, 1075.6)]
    p0 = at(0, 2.0)
    b.wall(p0, at(29, 2.0), 5.8, 21, bluewall)
    skin(b, [p0, at(29, 2.0)], 1, 5.8, doors, closed=False, v0=1.0)
    b.prism([at(0, 2.05), at(29, 2.05), at(29, 0), at(0, 0)], 20.6, 21.3, trim, top=deck)
    b.wall(at(0, 0), p0, 1, 21, silver)
    body = W + [tuple(at(L, 0)), tuple(at(26, 0))]
    b.prism(body, 6.2, 20.2, atrium)
    skin(b, body, 1, 6.2, doors, v0=1.0)
    b.prism(offset(body, 1.5), 20.2, 21.5, trim(block=(3.2, 5), joint=0.02), top=deck, bottom=trim)
    b.prism(offset(body, 2.4), 5.6, 6.2, trim, top=trim, bottom=trim)
    a, c = A3(W[0]), A3(W[1])
    e = unit(c - a)
    m = np.array([-e[1], e[0]])
    yaw = math.degrees(math.atan2(-e[1], e[0]))
    with b.at(
        *(np.r_[(a + e * 12.75 + m * 0.55), 0][[0, 2, 1]] + (0, 14.45, 0)), yaw=yaw
    ):  # local x runs along the front, z out to the square
        b.box((-8.35, -4.95, -0.5), (8.35, 4.95, 0.02), black(block=(0, 0)))
        b.quad(
            (-8.2, -4.8, 0.05),
            (8.2, -4.8, 0.05),
            (8.2, 4.8, 0.05),
            (-8.2, 4.8, 0.05),
            fin('metal_dark', '#101114', kind='screen', channel='screen', grid=(16.4, 9.6), joint=0.02),
            uv=A3([(0, 0), (16.4, 0), (16.4, 9.6), (0, 9.6)]),
        )
        for q in (
            (-8.55, -5.15, 8.55, -4.95),
            (-8.55, 4.95, 8.55, 5.15),
            (-8.55, -4.95, -8.35, 4.95),
            (8.35, -4.95, 8.55, 4.95),
        ):
            b.box((q[0], q[1], -0.5), (q[2], q[3], 0.08), trim)
    if lod:
        return
    for k in range(15):  # fins and louvres of the upper band
        s = 1 + k * (L - 2) / 14
        p = at(s)
        y = float(H(*p))
        b.prism([at(s - 0.18), at(s - 0.18, 0.75), at(s + 0.18, 0.75), at(s + 0.18)], 21, y + 0.4, trim, top=trim)
        if k < 14:
            q0, q1 = at(s + 0.5, 0.06), at(s + (L - 2) / 14 - 0.5, 0.06)
            b.wall(q0, q1, 23.2 if k % 3 else 25.4, y - 1.1, louvre)
    for s in np.linspace(1.5, 27.5, 9):
        p = at(s, 2.35)
        b.box((p[0] - 0.12, 5.8, p[1] - 0.12), (p[0] + 0.12, 20.6, p[1] + 0.12), trim)
    for (x0, z0, x1, z1), r, h in (
        ((-163.5, 992.0, -168.0, 985.5), 1.35, 17.5),
        ((-166.5, 996.5, -166.0, 996.0), 1.5, 18.0),
        ((-161.5, 1000.5, -167.5, 991.0), 1.05, 14.5),
    ):  # the three pierced steel funnels
        P = A3([(x0 + (x1 - x0) * t, 1 + h * t, z0 + (z1 - z0) * t) for t in (0, 1)])
        d3 = unit(P[1] - P[0])
        s1 = unit(np.cross(d3, (0, 0, 1.0)))
        s2 = np.cross(d3, s1)
        a_ = np.linspace(0, 2 * np.pi, 21)[:-1]
        G = np.stack(
            [P[i] + (np.outer(np.cos(a_), s1) + np.outer(np.sin(a_), s2)) * R for i, R in ((0, r * 0.8), (1, r * 1.12))]
        )
        b.patch(
            G if np.cross(G[0][1] - G[0][0], G[1][0] - G[0][0]) @ (G[0][0] - P[0]) > 0 else G[:, ::-1],
            rust,
            wrap_u=True,
            crease=60,
        )


LX, SX = (-18.6, 1050.0), (-92.6, 1074.6)  # south-east and south-west corners of the limestone


def postal(lod):
    """Limestone front: corner bands of windows, tall recessed bays between plain piers, dark granite at the foot."""
    ring_ = [
        (-18.6, 957.5),
        (-19.4, 955.6),
        (-21.6, 954.8),
        (-33, 958),
        (-33, 1000),
        (-90, 1040),
        (-96, 1067.5),
        SX,
        (-21.2, 1051.1),
        (-19.2, 1050.7),
        LX,
    ]
    top = lambda y, f: b.cap(Polygon(ring_), y, f)
    if lod:
        f = lime(
            kind='windows',
            grid=(7.7, 24),
            win=(5.6, 14.6),
            sill=2.2,
            mull=(4, 7),
            frame='#24282c',
            glass='#46525a',
            room=3,
            lamp_nits=0.1,
        )
        b.prism(ring_, -1, 21, f)
        top(20.9, deck)
        return

    def front(p0, p1, bays, u0, rib0, rib1):
        """bays: number of tall bays from u0 on; rib0/rib1: extents (from, to) of the window bands at the two ends"""
        ops = [
            Opening(u0 + 7.7 * k + 0.95, 5.1, 5.8, 11.3, depth=1.1, glass=steelw, reveal=smooth) for k in range(bays)
        ] + [
            Opening(
                u0 + 7.7 * k + 0.95, 1.2, 5.8, 3.1, depth=0.8, glass=doors if k % 3 == 1 else granite, reveal=granite
            )
            for k in range(bays)
        ]
        for u, v in (rib0, rib1):
            if v > u:
                ops += [Opening(u, y, v - u, 2.75, depth=0.28, glass=ribbon, reveal=smooth) for y in (8.0, 13.3)]
        b.wall(p0, p1, -1, 20.2, lime, ops)
        d = unit(A3(p1) - p0)
        n = np.array([-d[1], d[0]])
        n = -n if n @ (A3(p0) - (-60, 1000)) < 0 else n
        for k in range(bays):  # bronze posts and spandrels in front of the glass, granite plinth
            q = A3(p0) + d * (u0 + 7.7 * k + 3.85) - n * 0.75
            b.box((q[0] - 0.16, 5.1, q[1] - 0.16), (q[0] + 0.16, 16.4, q[1] + 0.16), granite(sheen=0.0, rough=0.5))
        for k in range(bays + 1):
            q0 = A3(p0) + d * (u0 + 7.7 * k - 0.95)
            q1 = q0 + d * 1.9
            b.prism([q0, q1, q1 + n * 0.12, q0 + n * 0.12], -1, 3.4, granite, top=granite)
        return d, n

    front(LX, (-18.6, 957.5), 9, 12.7, (2.2, 10.6), (84.2, 91.6))
    front(SX, (-21.2, 1051.1), 6, 14.2, (2.0, 11.4), (62.6, 73.0))
    b.prism(ring_, 20.2, 21.1, smooth(block=(0, 0)), top=deck)
    c = [(0.0, 0.0), (0.22, 0.05), (0.3, 0.22), (0.3, 0.5), (0, 0.55)]
    b.cornice(ring_, 19.35, [(0, 0), (0.18, 0.06), (0.22, 0.3), (0, 0.34)], smooth)
    b.cornice(ring_, 20.75, c, smooth)
    q = ring_
    rr = [q[0], q[1], q[2], q[3]]
    b.patch(np.stack([[(x, y, z) for x, z in rr] for y in (-1, 20.2)]), lime, crease=60)
    b.patch(np.stack([[(x, y, z) for x, z in (q[8], q[9], q[10])] for y in (-1, 20.2)]), lime, crease=60)
    b.wall(
        q[6],
        q[7],
        -1,
        20.2,
        lime,
        [Opening(2.0, y, 3.4, 2.75, depth=0.28, glass=ribbon, reveal=smooth) for y in (8.0, 13.3)],
    )
    for y in (8.0, 13.3):
        b.patch(np.stack([[(x + 0.03, yy, z) for x, z in rr[:3]] for yy in (y, y + 2.75)]), ribbon, crease=60)


def rest(lod):
    """Office block over the north-east corner, the low link to the station and the loading side on Lake Shore."""
    b.wall(
        (-133.5, 1077.2),
        SX,
        -1,
        21,
        black,
        [Opening(3 + 8.2 * k, 0.6, 5.6, 4.6, depth=0.4, glass=louvre(rib=0.5)) for k in range(4)] if lod == 0 else [],
    )
    A = [(-77.6, 937.0), (-45.0, 934.4), (-43.5, 967.0), (-75.9, 961.2)]
    B = (
        [(-70.5, 947.0), (-35.5, 944.1), (-33.7, 966.8)]
        + [(-33.7 - 36.2 * k, 966.8 - 8.8 * k + 14.0 * k * (1 - k)) for k in (0.15, 0.3, 0.45, 0.6, 0.75, 0.9)]
        + [(-69.9, 958.0)]
    )
    C = [(-46.0, 934.5), (-24.3, 933.5), (-24.3, 971.0), (-43.8, 972.4)]
    for q, y0, y1 in ((A, 21, 57.1), (B, 21, 61.7), (C, 9.5, 52.3)):
        b.prism(q, y0, y1, office, top=deck, bottom=trim, crease=30)
        b.prism(offset(q, 0.06), y1 - 0.9, y1 + 0.5, trim, top=trim)
    b.box((-52, 61.7, 944.3), (-46.7, 65.4, 958), louvre, faces='xXzZY', top=deck)
    b.prism([(-77.6, 937), (-26, 934), (-26, 960), (-76, 961)], -1, 21, doors(grid=(1.5, 3.8)), top=deck)
    for x, z in ((-24.5, 935), (-24.5, 945), (-24.5, 953.6)):
        b.lathe([(0.55, -1), (0.55, 9.6)], trim, 16 if lod == 0 else 6, cx=x, cz=z)
    L = [(-146.6, 937.0), (-78.0, 935.5), (-76, 960), (-140, 969.5)]
    b.prism(L, -1, 14.6, bluewall(grid=(1.5, 3.2), frame='#8d9397'), top=deck)
    b.prism(offset(L, 0.5), 14.2, 15.1, trim, top=deck)
    b.prism([(-122, 940), (-90, 940), (-90, 955), (-122, 958)], 15, 18.2, louvre, top=deck)
    if lod == 0:
        rng = np.random.default_rng(2)
        for k in range(16):
            x, z = rng.uniform(-125, -45), rng.uniform(985, 1045)
            w = rng.uniform(1, 2.6)
            y = float(H(x, z)) - 0.1
            b.box((x - w, y, z - w * 0.7), (x + w, y + rng.uniform(0.7, 1.6), z + w * 0.7), silver(block=(0, 0)))


for lod in (0, 1, 2):
    k = dict(refine=1.6 if lod == 0 else False)
    with b.part('bowl', lod, **k):
        w = bowl(lod)
        west(lod, w)
    with b.part('postal', lod, **k):
        postal(lod)
    with b.part('rest', lod, **k):
        rest(lod)


def along(p0, p1, u, y, out, fn):
    d = unit(A3(p1) - p0)
    n = np.array([-d[1], d[0]])
    q = A3(p0) + d * u + n * out
    with b.at(q[0], y, q[1], yaw=math.degrees(math.atan2(-d[1], d[0]))):
        fn()


with b.part('names', 0, refine=False, bake=False):
    along(
        (-158.5, 1002.6),
        (-159.9, 1028.1),
        11.2,
        21.6,
        1.0,
        lambda: b.text('Scotiabank Arena', letters, size=1.95, depth=0.4, font='Archivo', weight=800, side=letters),
    )
    along(
        (-158.5, 1002.6),
        (-159.9, 1028.1),
        8.0,
        6.3,
        2.3,
        lambda: b.text('Scotiabank Arena', sign('small', '#b9bcbe'), size=0.62, depth=0.1, font='Archivo', weight=700),
    )
    along(
        LX,
        (-18.6, 957.5),
        46.5,
        17.2,
        0.02,
        lambda: b.text(
            'Scotiabank Arena',
            fin('metal_dark', '#2a251f', streaks=0.0),
            size=1.05,
            depth=0.12,
            font='Cinzel',
            weight=700,
            tracking=0.35,
        ),
    )
    along(
        (-132.3, 1076.0),
        (-23.6, 1050.0),
        14.5,
        21.4,
        1.2,
        lambda: (
            b.box((-13.2, -0.6, -1), (13.2, 9.8, 0), black(block=(0, 0))),
            b.text(
                'Scotiabank',
                sign('blue', '#cfdce6'),
                size=2.7,
                depth=0.2,
                font='Archivo',
                weight=800,
                y=5.0,
                align='center',
            ),
            b.text('Arena', sign('blue', '#cfdce6'), size=2.7, depth=0.2, font='Archivo', weight=800, y=0.9, x=-5.4),
        ),
    )
with b.part('board', 1, refine=False):
    along(
        (-132.3, 1076.0),
        (-23.6, 1050.0),
        14.5,
        21.4,
        1.2,
        lambda: b.box((-13.2, -0.6, -1), (13.2, 9.8, 0), black(block=(0, 0))),
    )

for k in range(10):
    b.flood((-16.2, 1.6, 1041.1 - 7.7 * k), (-0.35, 1, 0), 1500, 24, 25, 55)  # uplights on the piers
for k in range(7):
    d = unit(A3((-21.2, 1051.1)) - SX)
    p = A3(SX) + d * (14.2 + 7.7 * k) + np.array([-d[1], d[0]]) * 2.3
    b.flood((p[0], 1.6, p[1]), (0.12, 1, -0.35), 1500, 24, 25, 55)
b.light('point', (-162.5, 12.5, 1015.5), (0.75, 0.85, 1.0), 5200, 42, channel='screen')
for poly, y, f in (
    ([(-146.6, 937.0), (-78.0, 935.5), (-76, 960), (-140, 969.5)], 14.6, bluewall),
    ([(-158.5, 1002.6), (-159.9, 1028.1), (-150.1, 1075.6), (-132.3, 1076.0), (-148.0, 1001.0)], 20.2, atrium),
    ([LX, (-18.6, 957.5), (-21.6, 954.8), (-45, 955), (-96, 1067.5), SX], 20.2, lime),
    (Q, 29.5, roof),
    ([(-77.6, 937.0), (-46.0, 935.0), (-26, 935.0), (-26, 971.0), (-43.8, 972.0), (-75.9, 961.2)], 52.3, office),
):
    b.solid(
        poly, y, f
    )  # stand-ins for the height clipmap: the square keeps its light under the canopies, the offices stand on columns
b.collide(
    [
        (-158.5, 1002.6),
        (-159.9, 1028.1),
        (-150.1, 1075.6),
        (-134, 1077),
        SX,
        LX,
        (-18.6, 956),
        (-24, 934),
        (-78, 935),
        (-147, 937),
        (-141, 967),
        (-157, 976),
        (-153, 1001),
    ],
    -2,
    21,
)
b.save()
