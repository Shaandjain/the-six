"""Ripley's Aquarium of Canada (2013): a folded shell of white and grey metal panels whose lip floats over white precast walls; its prow shelters the glass entrance towards the CN Tower.
World coordinates. The lip follows the OpenStreetMap outline, roof levels come from the City massing (50G_SOUTH_2 no. 17), the entrance from photos."""

import os, sys

sys.path[:0] = [os.path.join(os.path.dirname(__file__), '..'), os.path.dirname(__file__)]
from common import *
from towers import *

# corner by corner, counter-clockwise from the south-east: lip of the shell, edge of the roof above it, top of the wall
# below it
L = [
    (-624.0, 13.0, 988.3),
    (-619.3, 13.0, 951.7),
    (-620.3, 13.0, 933.4),
    (-630.3, 13.0, 922.4),
    (-651.5, 13.0, 918.5),
    (-695.5, 9.3, 918.5),
    (-703.5, 8.4, 941.0),
    (-710.2, 13.6, 953.3),
    (-713.3, 15.0, 959.0),
    (-724.0, 18.0, 969.9),
    (-713.5, 18.0, 990.8),
    (-689.1, 13.6, 989.8),
    (-630.5, 13.0, 990.1),
]
R = [
    (-627.4, 17.3, 987.2),
    (-623.3, 17.3, 954.0),
    (-624.7, 18.0, 935.5),
    (-633.9, 18.2, 925.7),
    (-654.2, 17.5, 925.8),
    (-684.5, 17.2, 923.0),
    (-694.5, 17.4, 944.0),
    (-706.3, 18.7, 955.6),
    (-711.4, 20.1, 961.0),
    (-721.7, 20.5, 970.8),
    (-711.9, 20.7, 989.3),
    (-684.5, 18.0, 986.4),
    (-631.2, 17.3, 986.8),
]
T = [
    (-626.6, 13.2, 985.8),
    (-622.0, 13.2, 952.0),
    (-622.9, 13.2, 934.6),
    (-631.4, 13.2, 925.1),
    (-652.0, 13.2, 921.2),
    (-693.5, 9.6, 920.5),
    (-701.3, 9.0, 942.0),
    (-704.6, 13.4, 955.4),
    (-710.1, 14.9, 962.2),
    (-718.5, 17.3, 970.8),
    (-710.1, 17.3, 987.6),
    (-690.0, 13.7, 986.9),
    (-629.5, 13.2, 987.4),
]
GB = {
    7: (-703.0, 9.1, 957.0),
    8: (-708.7, 9.1, 963.5),
    9: (-716.2, 9.1, 971.1),
    10: (-708.8, 9.1, 985.8),
    11: (-690.0, 9.1, 985.2),
}  # foot of the leaning glass
K = [(-699.5, 13.4, 959.0), (-690.0, 13.7, 965.0)]
FL = 9.1  # back of the lobby, its floor level
EDGE = [(-720.5, 971.5), (-718.0, 984.4), (-712.1, 994.0)]
DECK = [(-706.0, 956.0), (-714.5, 967.0)] + EDGE + [(-678.7, 994.0), (-678.7, 987.4), (-690.0, 985.0), (-690.0, 960.0)]
N = len(L)
nx = lambda i: (i + 1) % N
b = Landmark(
    'ripleys_aquarium',
    "Ripley's Aquarium of Canada",
    osm=[197447638],
    footprints=[[(p[0], p[2]) for p in L], rect(-653, 906, -629, 921)],
    near=420,
    ao=6,
    ground=6.7,
)
b.lods[1] = 1500.0
b.channel('red', '#ff2a1e', nits=14)
b.channel('white', '#fff1dc', nits=24)
b.channel('flood', '#fff0dc', on='street')
b.channel('spot', '#fff0dc', nits=1500, on='street')
b.channel('aqua', '#4fa6ff', nits=45, on='always')
b.channel('screen', '#8fc4ff', nits=70, on='screen')

shell = lambda share=0.0: group_mode(
    19,
    fin(
        'metal_panel',
        '#d3d4d2',
        rough=0.38,
        detail=0.25,
        block=(3.4, 1.05),
        joint=0.022,
        joint_dark=0.55,
        tone=0.025,
        streaks=0.18,
        grime=0.3,
        macro=0.06,
    ),
    lit=share,
    spandrel='#7f8285',
)
white = shell(0.012)
prow = shell(0.24)
soffit = fin(
    'metal_panel',
    '#a9abab',
    rough=0.45,
    detail=0.25,
    block=(2.4, 1.2),
    joint=0.02,
    joint_dark=0.5,
    stagger=0.0,
    tone=0.02,
    streaks=0.0,
)
precast = fin(
    'precast', '#cfcbc1', block=(3.05, 4.2), joint=0.025, joint_dark=0.35, stagger=0.0, streaks=0.2, tone=0.02
)
conc = fin('concrete', '#a7a398', block=(3.0, 1.4), joint=0.012, joint_dark=0.25, streaks=0.35)
stair = fin('concrete', '#b2aea4', streaks=0.0)
roof = fin('roof_membrane', '#b7b8b6', block=(3.2, 40), joint=0.04, joint_dark=0.12)
steel = fin('metal_panel', '#dedfdd', detail=0.2, streaks=0.05)
silver = fin('steel', '#b3b7b9', rough=0.3)
dark = fin('metal_dark', '#2a2c2f', rib=0.09, rib_axis=1, rib_shape=1, rib_slope=0.5)
black = fin('metal_dark', '#191a1c', rough=0.4)
blue = fin('metal_panel', '#1f66a8', detail=0.3, streaks=0.0, rough=0.3)
floor = fin('marble', '#5d5b56', rough=0.18, block=(0.9, 0.9), joint=0.004, streaks=0.0)
inner = fin('stucco', '#8d8b85', streaks=0.0)
pane = dict(grid=(1.52, 2.75), frame='#d3d6d4', frame_w=0.0, mull_w=0.07, frame_rough=0.4)
clear = fin('metal_dark', '#101214', kind='glass', streaks=0.0, glass='#c8dbd6', reflect=0.12, opacity=0.16, **pane)
hall = glazing(
    glass='#9db2ad',
    reflect=0.16,
    room=3,
    room_bays=5,
    room_depth=12,
    storey=8.4,
    lit=1.0,
    lamp='#ffe9cc',
    lamp_nits=0.8,
    **pane,
)


def cap3(pts, f, down=False):
    q = A3(pts)
    b.emit(q, np.tile((0, -1.0 if down else 1.0, 0), (len(q), 1)), q[:, [0, 2]], tri2d([q[:, [0, 2]]]), f)


def on(a, c, up):
    """Rotation for lettering on a leaning face: x along its lower edge a-c, z out of it."""
    x = unit(A3(c) - a)
    z = unit(np.cross(x, A3(up) - a))
    return np.c_[x, np.cross(z, x), z]


GLASS = (7, 8, 9, 10)


def body(lod):
    for i in range(N):
        j = nx(i)
        b.quad(L[i], L[j], R[j], R[i], prow if i in (6, 7, 8, 9) else white)
        b.quad(L[j], L[i], T[i], T[j], soffit)
        if i not in GLASS and i != 5:
            b.quad((T[i][0], 5.4, T[i][2]), (T[j][0], 5.4, T[j][2]), T[j], T[i], precast)
    Q = (-694.6, 20.2, 970.3)
    V = [(-703.7, 17.8, 958.9), (-685.1, 17.8, 979.0)]  # raised roof of the prow and its slopes, then the main roof
    cap3([R[8], R[9], R[10], Q], roof)
    b.quad(R[10], R[11], V[1], Q, roof)
    b.quad(Q, V[1], V[0], R[8], roof)
    b.poly([R[8], V[0], R[7]], roof, up=(0, 1, 0))
    cap3([R[11], R[12], *R[:8], *V], roof)
    b.box((-653.6, 7, 908), (-634, 14, 924.5), precast, top=roof)


def lobby(lod):
    if lod:
        [b.quad(GB[i], GB[i + 1], T[i + 1], T[i], hall, uv=facet_uv(i)) for i in GLASS]
    b.prism(DECK, 4, FL, conc, top=stair)
    for k in range(17):
        p = ring(LineString(EDGE).buffer(0.33 * (k + 1), single_sided=True, join_style='mitre'))
        b.prism(p, 4, FL - 0.17 * (k + 1), stair, top=stair)
    if lod:
        return
    cap3([(x, FL + 0.02, z) for x, _, z in [*GB.values(), K[1], K[0]]], floor)
    cap3([*[T[i] for i in range(7, 12)], K[1], K[0]], soffit(color='#8a8b89'), down=True)
    for p, q in ((T[11], K[1]), (K[1], K[0]), (K[0], T[7])):
        b.quad((p[0], FL, p[2]), (q[0], FL, q[2]), q, p, inner)
    b.quad(
        (-690.2, FL + 0.1, 982.5), (-690.2, FL + 0.1, 968.0), (-690.2, 13.3, 968.0), (-690.2, 13.3, 982.5), led('aqua')
    )
    b.box((-697.5, FL, 971.0), (-696.3, FL + 1.1, 980.0), steel)
    b.box((-700.0, FL, 962.5), (-697.5, FL + 1.1, 963.6), steel)  # way in to the tanks, desks
    for i in GLASS:  # raking columns, main transom, edge frames
        a, c, d, e = map(A3, (GB[i], GB[i + 1], T[i + 1], T[i]))
        L_ = np.linalg.norm(c - a)
        n = max(1, round(L_ / 5.2))
        out = unit(np.cross(c - a, e - a))
        back = -out * 0.55
        for k in range(0 if i == 7 else 1, n + 1):
            s = k / n
            p, q = a + (c - a) * s + back, e + (d - e) * s + back
            b.tube([p, q], 0.2, steel, seg=10)
        m = lambda s, y: (
            (lambda p, q: p + (q - p) * (y - p[1]) / (q[1] - p[1]))(a + (c - a) * s, e + (d - e) * s) + out * 0.02
        )
        for y in (FL + 0.12, 13.2):
            b.sweep([m(0, y), m(1, y)], [(-0.1, -0.12), (0.1, -0.12), (0.1, 0.12), (-0.1, 0.12)], steel)
    a, c = A3(GB[9]), A3(GB[10])
    t = unit(c - a)
    o = np.cross(t, (0, 1, 0))
    yaw = deg(math.atan2(-t[2], t[0]))
    for s in (3.6, 12.2):  # blue portals
        p = a + t * s + o * 0.1
        with b.at(*p, yaw=yaw):
            [
                b.box(q, r, blue)
                for q, r in (
                    ((-3.0, 0, -0.4), (-2.2, 3.3, 1.5)),
                    ((2.2, 0, -0.4), (3.0, 3.3, 1.5)),
                    ((-3.0, 2.6, -0.4), (3.0, 3.4, 1.5)),
                )
            ]
            b.quad(
                (-2.2, 0, 0.1),
                (2.2, 0, 0.1),
                (2.2, 2.6, 0.1),
                (-2.2, 2.6, 0.1),
                hall(grid=(1.1, 2.6), room=0, reflect=0.1),
            )


def facet_uv(i):
    a, c, d, e = map(A3, (GB[i], GB[i + 1], T[i + 1], T[i]))
    w = np.linalg.norm(c - a)
    n = max(1, round(w / 1.52)) * 1.52
    h = lambda q: (q[1] - FL) * 1.03
    return A3([(0, 0), (n, 0), (n, h(d)), (0, h(e))])


def fins_():
    """The wall sculpture: a few hundred little steel fins on stalks whose shadows wander over the precast wall."""
    rng = np.random.default_rng(5)
    m = b.capture(
        lambda: (
            b.box((-0.45, -0.06, 0.36), (0.45, 0.06, 0.38), silver),
            b.box((-0.014, -0.014, 0), (0.014, 0.014, 0.36), silver, faces='xXyY'),
        )
    )
    for i, n in ((0, 85), (11, 95), (12, 10)):
        a, c = A3(T[i]), A3(T[nx(i)])
        t = unit(c - a)
        o = np.cross(t, (0, 1, 0))
        w = np.linalg.norm(c - a)
        for _ in range(n):
            u = rng.beta(1.1, 1.9) * w if i == 0 else w - rng.beta(1.1, 1.9) * w * 0.9 if i == 11 else rng.random() * w
            y = 12.9 - abs(rng.normal(0, 1.9))
            if y > 8.2:
                r = rng.uniform(-0.7, 0.7)
                cr, sr = math.cos(r), math.sin(r)
                b.paste(
                    m,
                    *(a[[0, 2]] + t[[0, 2]] * u)[:1],
                    y,
                    (a + t * u)[2],
                    R=np.c_[t * cr + A3((0, sr, 0)), A3((0, cr, 0)) - t * sr, o],
                )


def slots():
    a, c, up = A3(L[11]), A3(L[12]), A3(R[11])
    M = on(a, c, up)
    w = np.linalg.norm(c - a)
    with b.at(*a, R=M):
        [
            b.box(
                (w - 6 - k * 3.7, 0.7 + (k % 3) * 1.35, 0.0),
                (w - 2.7 - k * 3.7, 1.05 + (k % 3) * 1.35, 0.04),
                dark,
                faces='xXyYZ',
            )
            for k in range(14)
        ]


def pylon(lod):
    """Free-standing white screen beside the steps."""
    with b.at(-719.5, 6.1, 996.6, yaw=-68):
        s = lambda y, x0, x1, z: [(x0, y, z), (x1, y, z), (x1, y, -z), (x0, y, -z)]
        f = fin('metal_panel', '#d9dad8', detail=0.2, rough=0.35, streaks=0.12)
        b.loft(
            [s(-0.5, -0.9, 1.5, 0.75), s(3.7, 0.1, 2.6, 0.7), s(5.0, -2.4, 2.7, 0.85), s(9.6, -2.4, 2.7, 0.85)],
            f,
            crease=8,
        )
        b.quad((-2.4, 9.6, 0.85), (2.7, 9.6, 0.85), (2.7, 9.6, -0.85), (-2.4, 9.6, -0.85), f)
        b.quad(
            (-2.15, 5.3, 0.87),
            (2.2, 5.3, 0.87),
            (2.2, 9.35, 0.87),
            (-2.15, 9.35, 0.87),
            fin('metal_dark', '#0c0d10', kind='screen', channel='screen', grid=(4.35, 4.05), rough=0.25),
            uv=A3([(0, 0), (4.35, 0), (4.35, 4.05), (0, 4.05)]),
        )


def name(a, c, up, u, v, k):
    """The name as plain lettering on a face of the shell; k = scale, 1 = letters 1.9 m high."""
    with b.at(*a, R=on(a, c, up)):
        x = u
        for word, ch, col, size, y in (
            ("RIPLEY'S", 'red', '#b3221c', 1.05, 2.35),
            ('AQUARIUM', 'white', '#1b1b1e', 1.9, 0),
            ('OF', 'red', '#b3221c', 0.85, 0.05),
            ('CANADA', 'red', '#b3221c', 1.9, -0.1),
        ):
            m = b.capture(
                lambda: b.text(
                    word,
                    sign(ch, col),
                    size=size * k,
                    depth=0.16 * k**0.5,
                    font='RobotoCondensed',
                    weight=700,
                    align='left',
                    side=steel,
                )
            )
            b.paste(m, x, v + y * k, 0.05)
            x += 0 if y > 1 else m[0][:, 0].max() + 0.3 * k


def rails_():
    """Pickets on the terrace edge, handrails on the steps."""
    p = [(-712.1, 993.9), (-678.8, 993.9)]
    pick = fin('metal_dark', '#c9cbca', block=(0.115, 1.02), joint=0.02, streaks=0.0)
    skin(b, p, FL, FL + 1.06, pick, closed=False)
    skin(b, p[::-1], FL, FL + 1.06, pick, closed=False)


def hand():
    e = LineString(EDGE)
    for s in np.linspace(0.6, e.length - 0.6, 7):
        p, q = A3(e.interpolate(s).coords[0]), A3(e.interpolate(s + 0.1).coords[0])
        d = unit(q - p)
        m = np.array([-d[1], d[0]])
        g = p + m * 5.6
        P0, P1 = (p[0], FL + 0.95, p[1]), (g[0], FL - 2.89 + 0.95, g[1])
        b.tube([(p[0] - m[0] * 0.4, FL + 0.95, p[1] - m[1] * 0.4), P0, P1], 0.028, black, seg=5)
        for t in (0.0, 0.5, 1.0):
            r = p + m * 5.6 * t
            b.tube([(r[0], FL - 2.89 * t - 0.1, r[1]), (r[0], FL - 2.89 * t + 0.95, r[1])], 0.025, black, seg=5)


for lod in (0, 1):
    with b.part('shell', lod, refine=1.6 if lod == 0 else False):
        body(lod)
    with b.part('front', lod, refine=1.4 if lod == 0 else False):
        lobby(lod)
    with b.part('screen', lod, refine=False):
        pylon(lod)
with b.part('detail', 0, refine=False, bake=False):
    fins_()
    slots()
    hand()
    name(L[0], L[1], R[0], 1.6, 1.2, 1.0)
    name(L[9], L[10], R[9], 11.2, 0.75, 0.5)
    name(L[8], L[9], R[8], 2.6, 1.7, 0.5)
with b.part('glass', 0, surface='landmark_clear', refine=False, bake=False):
    [b.quad(GB[i], GB[i + 1], T[i + 1], T[i], clear, uv=facet_uv(i)) for i in GLASS]
with b.part('rail', 0, surface='landmark_cut', refine=False, bake=False):
    rails_()

for x, z in (
    (-712.0, 969.5),
    (-709.5, 977.0),
    (-706.5, 983.0),
    (-703.5, 966.0),
    (-700.5, 973.0),
    (-698.0, 981.0),
    (-694.0, 969.0),
    (-693.0, 977.0),
):
    b.flood((x, 14.2 if x < -707 else 12.9, z), (0, -1, 0), 15000, reach=18, inner=40, outer=86)
for i, n, c in (
    (9, 6, 1500),
    (10, 4, 1100),
    (8, 3, 1000),
    (0, 7, 420),
    (11, 9, 420),
    (6, 3, 420),
):  # lamps in the soffit
    for k in range(n):
        s = (k + 0.5) / n
        p = (A3(L[i]) * 0.45 + A3(T[i]) * 0.55) * (1 - s) + (A3(L[nx(i)]) * 0.45 + A3(T[nx(i)]) * 0.55) * s
        b.flood(p - (0, 0.15, 0), (0, -1, 0), c, reach=14, inner=25, outer=72)
        b.spark(p - (0, 0.06, 0), 'spot', 0.16, dir=(0, -1, 0))
wall = (
    [(T[i][0], T[i][2]) for i in range(7)]
    + [(K[0][0], K[0][2]), (K[1][0], K[1][2]), (-690.0, 985.2)]
    + [(T[12][0], T[12][2])]
)
b.solid(wall, 17.2, white)
b.collide(
    [(T[i][0], T[i][2]) for i in range(6)]
    + [(-701.3, 942.0), (-706.0, 956.0), (-690.0, 960.0), (-690.0, 985.2), (T[12][0], T[12][2])],
    5,
    13,
)
b.collide(DECK, 4, FL + 1)
b.collide(ring(LineString(EDGE).buffer(5.0, single_sided=True, join_style='mitre')), 5, 7.2)
b.collide(rect(-721.2, 995.0, -717.8, 998.2), 5, 10)
b.save()
