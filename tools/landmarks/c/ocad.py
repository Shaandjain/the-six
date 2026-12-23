"""OCAD University on McCaul Street: the white pixelled box of the Sharp Centre on twelve coloured pencil legs, the red stair that climbs into its belly, the brick college under it and the small grey house with orange and lime trim to the south.
Box, legs and stair are measured in the City's massing model; the photographs agree with it (14 x 112 x 42 pixels of 0.757 m). The box stands 25 m above the street, higher than some published sketches suggest. World metres."""

import random
from kit import *

b = Landmark(
    'ocad',
    'OCAD University, Sharp Centre for Design',
    'c',
    ground=18.8,
    near=560.0,
    ao=7.0,
    replaces=[2692, 3662],
    osm=[27616814, 225377144, 202903581],
)
G = 17.6
BOX, Y0, Y1, ROWS = (-739.35, -320.5, -707.95, -235.8), 45.2, 55.8, 14
PX = (Y1 - Y0) / ROWS
b.channel('wash', (0.92, 0.96, 1.0), on='street')
b.channel('signs', (1.0, 0.93, 0.82), on='street', nits=160)
white = fin(
    'metal_panel',
    '#d9dad7',
    metal=0.0,
    rough=0.42,
    rib=0.1514,
    rib_shape=1,
    rib_slope=0.6,
    streaks=0.12,
    grime=0.28,
    macro=0.06,
    detail=0.3,
    flood='wash',
)
black = white(color='#17191d', rough=0.5)
belly = white(color='#d3d3cd', grime=0.4)
glass = glazing(
    glass='#8499a3',
    reflect=0.4,
    room=1,
    room_bays=1,
    room_depth=8,
    lamp='#fff0d6',
    lamp_nits=1.2,
    blinds=0.45,
    lit=0.6,
    wobble=0.4,
)
rim = fin('metal_panel', '#c9cccc', metal=0.4, rough=0.4)
brick = fin('brick_red', '#74463a', tone=0.09, streaks=0.25, grime=0.45)
stone = fin('limestone', '#a89a85', streaks=0.3)
louvre = fin('metal_dark', '#1b1d1f', rough=0.55, metal=0.2, rib=0.3, rib_shape=1, rib_axis=1)
tar = fin('roof_gravel', '#7b7872')
red = fin('metal_panel', '#bd1f20', rough=0.45, metal=0.0, rib=0.3, rib_shape=1, streaks=0.12, flood='wash')
pane = glazing(
    grid=(1.1, 0.62),
    frame_w=0.05,
    frame='#4c5452',
    glass='#93a39f',
    reflect=0.34,
    room=1,
    room_bays=3,
    room_depth=8,
    lamp='#ffeccc',
    lamp_nits=1.3,
    blinds=0.3,
    lit=0.7,
)
hall = glazing(
    grid=(1.5, 3.1),
    frame_w=0.07,
    frame='#3b4245',
    glass='#8fa2a6',
    reflect=0.36,
    room=3,
    storey=3.3,
    room_depth=9,
    lamp='#fff0d8',
    lamp_nits=1.1,
)
dark = fin('metal_dark', '#1c1e20', rough=0.5)


# ---------------------------------------------------------------- the box
def pattern(n, m, seed, share, storeys=(), big=0.0):
    """Cells of one side, rows counted from the top: windows of 2x2, 1x2 or 1x1 cells in two loose rows, then black cells that touch each other at corners at most."""
    R = random.Random(seed)
    win, sq, used = [], [], np.zeros((n, m), bool)
    for lo, hi in storeys:
        c = R.randint(0, 2)
        while c < n - 2:
            w, h = R.choices(((2, 2), (1, 2), (1, 1)), (0.42, 0.34, 0.24))[0]
            r = R.randint(lo, hi - h)
            win.append((c, r, w, h))
            used[c : c + w, r : r + h] = True
            c += w + R.choices((1, 2, 3), (0.42, 0.4, 0.18))[0]
    on = np.zeros((n + 2, m + 2), bool)
    cells = [(c, r) for c in range(n) for r in range(m)]
    R.shuffle(cells)
    for c, r in cells:
        w, h = R.choices(((1, 1), (2, 1), (1, 2), (2, 2)), (0.9 - big, 0.06, 0.04, big))[0]
        if on.sum() > share * n * m:
            break
        if (
            c + w > n
            or r + h > m
            or used[c : c + w, r : r + h].any()
            or (storeys and r in (0, m - 1) and R.random() > 0.4)
        ):
            continue
        if (
            on[c : c + w + 2, r + 1 : r + h + 1].any()
            or on[c + 1 : c + w + 1, r : r + h + 2].any()
            or on[c : c + w + 2, r : r + h + 2].sum() > 1
        ):
            continue
        on[c + 1 : c + w + 1, r + 1 : r + h + 1] = True
        sq.append((c, r, w, h))
    return win, sq


def box(lod):
    for i, s in enumerate('sewn'):
        with side(b, BOX, s) as (lo, hi):
            n = 42 if s in 'sn' else 112
            u = (hi - lo) / n
            win, sq = pattern(n, ROWS, 11 + i, 0.15, ((2, 5), (7, 11)))
            q = lambda c, r, w, h, z: [
                (lo + c * u, Y1 - (r + h) * PX, z),
                (lo + (c + w) * u, Y1 - (r + h) * PX, z),
                (lo + (c + w) * u, Y1 - r * PX, z),
                (lo + c * u, Y1 - r * PX, z),
            ]
            wall(
                b,
                lo,
                hi,
                Y0,
                Y1,
                white,
                []
                if lod
                else [
                    Opening(
                        lo + c * u + 0.01,
                        Y1 - (r + h) * PX + 0.01,
                        w * u - 0.02,
                        h * PX - 0.02,
                        depth=0.14,
                        glass=glass,
                        frame=rim,
                        frame_w=0.05,
                        reveal=rim,
                    )
                    for c, r, w, h in win
                ],
            )
            for c in sq:
                b.poly(q(*c, 0.014), black)
            if lod:
                [b.poly(q(*c, 0.03), glass) for c in win]
            band(b, lo, hi, Y1 - 0.16, Y1 + 0.1, 0.05, white(rib=0.0))
    x0, z0, x1, z1 = BOX
    b.cap(rect(*BOX), Y0, belly, down=True)
    b.cap(rect(*BOX), Y1 - 0.3, tar)
    u, v = (x1 - x0) / 42, (z1 - z0) / 112
    for c, r, w, h in pattern(42, 112, 5, 0.135, (), 0.07)[1]:
        a = (x0 + c * u, z0 + r * v)
        b.poly(
            [
                (a[0], Y0 - 0.014, a[1]),
                (a[0] + w * u, Y0 - 0.014, a[1]),
                (a[0] + w * u, Y0 - 0.014, a[1] + h * v),
                (a[0], Y0 - 0.014, a[1] + h * v),
            ],
            black,
            up=(0, -1, 0),
        )
    for r in ((-733.0, -306.0, -716.0, -286.0), (-731.0, -262.0, -720.0, -254.0)):
        b.box((r[0], Y1 - 0.3, r[1]), (r[2], Y1 + 3.6, r[3]), louvre(color='#9a9d9e'), faces='xXzZ', top=tar)


LEGS = [
    ((-719.67, -240.14), (-716.52, -243.30), '#1d2b4c'),
    ((-712.0, -247.84), (-715.14, -244.68), '#4c2d6e'),
    ((-720.08, -265.3), (-717.45, -266.26), '#18191c'),
    ((-711.78, -268.29), (-714.41, -267.32), '#d6d5cf'),
    ((-709.61, -285.74), (-714.78, -289.04), '#5c2028'),
    ((-709.66, -293.52), (-714.74, -290.44), '#18191c'),
    ((-709.75, -308.54), (-714.91, -311.85), '#bd8720'),
    ((-709.79, -316.32), (-714.88, -313.24), '#18191c'),
    ((-735.72, -240.98), (-731.93, -243.33), '#18191c'),
    ((-726.3, -241.02), (-730.12, -243.34), '#2b7dad'),
    ((-726.39, -266.72), (-730.22, -266.70), '#dfb229'),
    ((-735.86, -266.68), (-732.04, -266.69), '#dfb229'),
]  # plan position at y 21 and y 44.5


def legs(lod):
    for a, t, c in LEGS:
        d = (A3(t) - A3(a)) / 23.5
        g = float(ground_y(*a)) - 0.15
        foot, top = (
            A3((a[0] + d[0] * (g - 21), g, a[1] + d[1] * (g - 21))),
            A3((t[0] + d[0] * 0.9, Y0 + 0.2, t[1] + d[1] * 0.9)),
        )
        L = np.linalg.norm(top - foot)
        y = (top - foot) / L
        x = unit(np.cross(y, (0, 0, 1)))
        M = np.eye(4)
        M[:3, :3] = np.c_[x, y, np.cross(x, y)]
        M[:3, 3] = foot
        paint = fin('metal_panel', c, rough=0.36, metal=0.0, streaks=0.1, grime=0.35, joint=0.0, flood='wash')
        with b.at(M=M):
            b.lathe(
                [
                    (0.26, 0),
                    (0.33, L * 0.06),
                    (0.45, L * 0.26),
                    (0.46, L * 0.5),
                    (0.44, L * 0.74),
                    (0.3, L * 0.95),
                    (0.24, L),
                ],
                paint,
                18 if not lod else 7,
                crease=60,
            )
            if not lod:
                b.lathe([(0.46, -0.05), (0.46, 0.12), (0.27, 0.2)], dark, 14)


def stair(lod):
    """Red box stair from the roof of the college up into the belly of the box."""
    x0, x1 = -726.2, -723.2
    S = [(-269.5, 33.4), (-246.1, 45.3), (-253.4, 45.3), (-269.5, 37.1)]
    P = [[(x, y, z) for z, y in S] for x in (x0, x1)]
    b.poly(P[0], red, up=(-1, 0, 0))
    b.poly(P[1], red, up=(1, 0, 0))
    b.quad(P[0][0], P[1][0], P[1][1], P[0][1], red)
    b.quad(P[1][3], P[0][3], P[0][2], P[1][2], red)
    b.box((-731.6, 32.0, -306.4), (-723.3, Y0, -294.9), louvre, faces='xXzZ')


# ---------------------------------------------------------------- the college under it
def college(lod):
    top = 33.0
    F = lambda x0, x1, rows, f=brick: facade(b, x0, x1, G, top, f, rows, stone, pane, dark, lod)
    strip = lambda c, y, w, h, n: ([c], y, w, h, dict(mull=(n, 1), mull_w=0.09, hood=0.18, depth=0.22))
    with b.at(0, 0, -269.0):
        F(
            -752.6,
            -713.5,
            [
                strip(-737.5, 23.2, 24.0, 1.3, 10),
                strip(-732.5, 26.2, 30.0, 2.4, 12),
                ([-716.0], 26.2, 3.6, 4.4, dict(mull=(2, 3), hood=0)),
                strip(-733.0, 29.3, 29.0, 1.1, 12),
                ([-716.6, -721.6, -726.4], 19.3, 3.7, 3.6, dict(mull=(2, 1), glass=hall, hood=0.3)),
            ],
        )
    with b.at(-713.5, 0, 0, 90):  # street front, x in this frame = -z
        F(
            269.1,
            371.1,
            [
                strip(351.0, 21.2, 33.0, 2.3, 14),
                strip(351.0, 24.7, 33.0, 2.3, 14),
                ([335.5, 340.0, 344.5, 349.0], 28.2, 2.0, 2.3, {}),
                strip(280.1, 22.2, 8.8, 2.0, 4),
                strip(320.5, 21.6, 13.0, 2.4, 6),
            ],
        )
        b.box((291.4, G, 0), (311.6, 33.6, 0.5), dark, faces='xXY')
        b.poly(
            [(291.4, G, 0.5), (311.6, G, 0.5), (311.6, 33.6, 0.5), (291.4, 33.6, 0.5)],
            hall(grid=(3.36, 3.1), frame_w=0.13),
        )
        if not lod:
            for x in np.linspace(291.4, 311.6, 7):
                b.box((x - 0.09, G, 0.5), (x + 0.09, 33.6, 0.72), dark, faces='xXZ')
            for y in (23.4, 26.7, 30.0):
                b.box((291.4, y - 0.12, 0.5), (311.6, y + 0.12, 0.66), dark, faces='yYZ')
            b.box((296.0, 22.6, 0.5), (307.0, 22.9, 3.0), dark)
            with b.part('letters', 0, bake=False), b.at(301.5, 22.95, 2.85):
                b.text('OCAD UNIVERSITY', sign('signs', '#e9e6df'), 0.62, 0.08, weight=700, tracking=0.06)
    with b.at(-752.6, 0, 0, -90):
        F(-333.4, -268.8, [strip(-300.0, 23.4, 60.0, 1.5, 20)])
    with b.at(-750.6, 0, 0, -90):
        F(-371.0, -333.4, [strip(-352.0, 23.4, 33.0, 1.5, 11), strip(-352.0, 28.0, 33.0, 1.7, 11)])
    with b.at(0, 0, -371.1, 180):
        F(
            713.6,
            750.6,
            [strip(732.0, 21.6, 32.0, 2.0, 11), strip(732.0, 25.4, 32.0, 2.0, 11), strip(732.0, 29.2, 32.0, 2.0, 11)],
        )
    R = [(-752.6, -268.9), (-713.5, -269.0), (-713.5, -371.1), (-750.6, -371.0), (-750.6, -333.4), (-752.6, -333.4)]
    b.cap(R, top - 0.35, tar)
    b.cornice(R, top - 0.25, [(-0.35, -0.2), (0.06, 0), (0.06, 0.3), (-0.35, 0.3)], stone)
    b.box((-752.6, top - 0.4, -278.4), (-713.5, 37.8, -269.2), louvre, faces='xXzZ', top=tar)
    b.quad((-713.45, G, -269.05), (-713.45, G, -269.0), (-713.45, top, -269.0), (-713.45, top, -269.05), brick)
    for x0, x1, z0, z1, y in ((-793.0, -753.0, -329.2, -316.2, 27.8),):  # low wing towards the park
        for s in 'snw':
            with side(b, (x0, z0, x1, z1), s) as (lo, hi):
                facade(
                    b,
                    lo,
                    hi,
                    G,
                    y,
                    brick,
                    [(even(lo, hi, 9 if s != 'w' else 3, 1.0), h, 1.5, 2.1) for h in (20.4, 24.4)],
                    stone,
                    pane,
                    dark,
                    lod,
                )
        gable(b, x0, x1, z0, z1, y, 31.0, fin('roof_metal', '#5d6466', rib=0.45, rib_shape=2), brick, 0.4, 'x', (1, 0))
    if not lod:
        for x, z, w, d, h in (
            (-745, -352, 5, 7, 2.2),
            (-733, -345, 4, 4, 1.7),
            (-743, -300, 3, 8, 2.6),
            (-722, -340, 6, 3, 1.4),
        ):
            b.box(
                (x, top - 0.4, z),
                (x + w, top + h, z + d),
                fin('metal_panel', '#8f9293', rib=0.2, rib_shape=1),
                faces='xXYzZ',
            )


# ---------------------------------------------------------------- the little house
grey = fin('brick_buff', '#8d8a7f', tone=0.03, hue=0.1, streaks=0.2)
orange = fin('wood_painted', '#c8452a', rough=0.6)
lime = fin('wood_painted', '#93a13a', rough=0.55)
blue = fin('wood_painted', '#434963', rough=0.55)
roof = fin('roof_shingle', '#4a4645')
navy = fin('fabric', '#16203f', rough=0.8)
hpane = panes(1.3, 1.5, frame_w=0.03, frame='#93a13a', room=2, lamp_nits=1.3)


def barge(w, h, y, z, lod):
    """Decorated top of a gable w wide and h high: blue bargeboards, a lime sunburst panel over a row of small squares."""
    b.sweep(
        [(-w / 2 - 0.35, y - 0.3, z), (0, y + h + 0.12, z), (w / 2 + 0.35, y - 0.3, z)],
        [(-0.1, -0.12), (0.14, -0.12), (0.14, 0.22), (-0.1, 0.22)],
        blue,
        up=(0, 0, 1),
    )
    k = 0.62
    b.poly(
        [
            (-w / 2 * k, y + h * (1 - k) - 0.1, z + 0.05),
            (w / 2 * k, y + h * (1 - k) - 0.1, z + 0.05),
            (0, y + h - 0.2, z + 0.05),
        ],
        lime,
    )
    if lod:
        return
    c = y + h * (1 - k) + 0.12
    r = w * 0.17
    for a in np.linspace(20, 160, 11):
        t = rad(a)
        b.poly(
            [
                (math.cos(t - 0.05) * 0.2, c + math.sin(t - 0.05) * 0.2, z + 0.06),
                (math.cos(t - 0.06) * r, c + math.sin(t - 0.06) * r, z + 0.06),
                (math.cos(t + 0.06) * r, c + math.sin(t + 0.06) * r, z + 0.06),
                (math.cos(t + 0.05) * 0.2, c + math.sin(t + 0.05) * 0.2, z + 0.06),
            ],
            blue,
        )
    for x in np.linspace(-w * 0.3, w * 0.3, 5):
        b.box((x - 0.16, y + h * (1 - k) - 0.62, z), (x + 0.16, y + h * (1 - k) - 0.24, z + 0.06), blue, faces='xXyYZ')


def house(lod):
    g, e = 17.4, 26.4
    L = dict(arch=0.18, hood=0.42, hoodf=orange, frame=lime, mull=(1, 2), mull_w=0.07, reveal=grey, depth=0.16)
    W = lambda xs, w=1.05: [(xs, 19.9, w, 2.4, L), (xs, 23.1, w, 2.4, L)]

    def stripes(lo, hi):
        for y in (21.75, 24.95):
            band(b, lo, hi, y, y + 0.16, 0.03, orange)
            band(b, lo, hi, y - 0.32, y - 0.22, 0.025, orange)
        if not lod:
            band(b, lo, hi, g, 19.2, 0.05, fin('limestone', '#6e6c66', block=(0.6, 0.3)))

    def wall_(frame, lo, hi, y1, rows):
        with b.at(*frame):
            facade(b, lo, hi, g, y1, grey, rows, lime, hpane, lime, lod)
            stripes(lo, hi)

    wall_((-711.5, 0, 0, 90), 217.2, 222.2, e, W([218.7, 220.7], 0.95))
    wall_((-712.4, 0, 0, 90), 222.2, 227.2, e, [([223.4, 225.6], 23.1, 1.05, 2.4, L), ([224.5], 26.6, 1.9, 0.01, {})])
    wall_((-711.9, 0, 0, 90), 227.2, 230.9, e, W([229.05], 1.15))
    wall_((0, 0, -217.2, 0), -727.8, -711.5, e, W([-725.6, -721.8, -717.2, -713.6]))
    wall_((-727.8, 0, 0, -90), -230.9, -217.2, e, W([-228.6, -224.0, -219.6]))
    wall_((0, 0, -230.9, 180), 711.9, 727.8, e, W([714.4, 719.5, 724.8]))
    b.box((-712.4, g, -222.2), (-711.5, e, -222.19), grey, faces='z')
    b.box((-712.4, g, -227.2), (-711.9, e, -227.19), grey, faces='Z')
    for z, w, h, x in ((-219.7, 5.4, 5.1, -711.5), (-229.05, 4.2, 4.1, -711.9)):
        gable(b, -727.8, x, z - w / 2, z + w / 2, e, e + h, roof, grey, 0.35, 'x', (1, 1))
    gable(b, -724.0, -715.8, -230.9, -217.2, e, e + 4.6, roof, grey, 0.35, 'z', (0, 1))
    gable(b, -727.9, -723.9, -230.0, -217.3, e, e + 3.6, roof, grey, 0.35, 'z', (0, 1))
    hip(b, -727.8, -230.9, -712.4, -217.2, e, e + 3.4, roof, over=0.4, eave=blue)
    with b.at(-711.5, 0, 219.7 * -1, 90):
        barge(5.4, 5.1, e, 0.37, lod)
        b.box((-0.5, e + 0.3, 0), (0.5, e + 2.0, 0.03), hpane, faces='Z')
    with b.at(-711.9, 0, -229.05, 90):
        barge(4.2, 4.1, e, 0.37, lod)
    with b.at(-719.9, 0, -217.2, 0):
        barge(8.2, 4.6, e, 0.37, lod)
        b.box((-0.5, e + 0.4, 0), (0.5, e + 2.0, 0.03), hpane, faces='Z')
    with b.at(-725.9, 0, -217.3, 0):
        barge(4.0, 3.6, e, 0.37, lod)
    with b.at(-712.4, 0, -224.6, 90):
        b.box((-1.5, e - 0.5, -0.3), (1.5, e + 1.5, 0.02), grey, faces='xXZ')
        b.box((-1.1, e - 0.3, 0), (1.1, e + 1.3, 0.05), hpane(grid=(1.1, 0.8)), faces='Z')
        gable(b, -1.7, 1.7, -4.0, 0.1, e + 1.5, e + 3.6, roof, lime, 0.2, 'z', (0, 1))
        barge(3.2, 2.1, e + 1.5, 0.32, lod)
    for x, z in ((-724.6, -224.0), (-716.6, -227.5)):
        b.box((x - 0.5, e + 1.0, z - 0.7), (x + 0.5, e + 6.2, z + 0.7), fin('brick_buff', '#a9a498'), faces='xXzZY')
    if not lod:  # awning, porch, stair with blue rails
        with b.at(-712.4, 0, -224.7, 90):
            b.poly([(-2.3, 22.9, 0.05), (2.3, 22.9, 0.05), (2.3, 21.9, 1.5), (-2.3, 21.9, 1.5)], navy, up=(0, 1, 1))
            b.poly([(-2.3, 21.6, 1.5), (2.3, 21.6, 1.5), (2.3, 21.9, 1.5), (-2.3, 21.9, 1.5)], navy, up=(0, 0, 1))
            b.poly([(-2.3, 22.9, 0.05), (2.3, 22.9, 0.05), (2.3, 21.9, 1.5), (-2.3, 21.9, 1.5)], navy, up=(0, -1, -1))
            b.box((-1.9, 19.3, 0), (1.9, 21.6, 0.04), blue, faces='Z')
            b.box((-2.4, G, 0), (2.4, 19.3, 2.2), stone, faces='xXYZ')
            steps(b, 2.4, 2.41, 0, 1, G, 19.3, 0.3, stone, side=False)
            for i in range(6):
                b.box((-2.4 - 0.3 * (i + 1), G, 0.3), (-2.4 - 0.3 * i, 19.3 - (i + 1) * 0.22, 2.2), stone, faces='xYzZ')
            for p, q in (
                ((-4.2, 18.9, 2.15), (-2.4, 20.3, 2.15)),
                ((-2.4, 20.3, 2.15), (2.4, 20.3, 2.15)),
                ((-4.2, 18.4, 2.15), (-2.4, 19.8, 2.15)),
                ((-2.4, 19.8, 2.15), (2.4, 19.8, 2.15)),
            ):
                b.tube([p, q], 0.03, blue, 5)
            for x in np.linspace(-2.4, 2.4, 7):
                b.tube([(x, 19.3, 2.15), (x, 20.3, 2.15)], 0.03, blue, 5)


for lod in (0, 1):
    with b.part('box', lod, refine=2.5 if not lod else False, surface='landmark'):
        box(lod)
    with b.part('under', lod, refine=2.0 if not lod else False):
        legs(lod)
        stair(lod)
    with b.part('college', lod, refine=2.0 if not lod else False):
        college(lod)
        house(lod)

for x, z in ((-716.0, -255.0), (-731.0, -254.0), (-715.0, -279.0), (-711.5, -300.0), (-732.0, -262.0)):
    b.flood((x, float(ground_y(x, z)) + 0.3, z), (0, 1.0, 0.02), 15000, 42, 30, 68)
x0, z0, x1, z1 = BOX
b.solid(rect(*BOX), Y1, white)
C = [(-752.6, -268.9), (-713.5, -269.0), (-713.5, -371.1), (-752.6, -371.1)]
b.solid(C, 33.0, brick)
b.solid(rect(-727.8, -230.9, -711.7, -217.2), 29.5, roof)
b.collide(C, G, 40.0)
b.collide(rect(-793.0, -329.2, -752.6, -316.2), G, 31.0)
b.collide(rect(-727.8, -230.9, -711.5, -217.2), G, 31.0)
for a, t, c in LEGS:
    b.collide(ngon(6, 0.55, 0, a[0] - (t[0] - a[0]) / 23.5 * 2, a[1] - (t[1] - a[1]) / 23.5 * 2), G, 24.0)
b.save()
