"""CN Tower, 553.3 m. Heights count like the published ones from the level of the old rail yard (y -3); the plaza of today lies PLAZA metres higher and hides the foot of the legs, so the tip stands at y 550.
Plan and profile were measured on the City massing (building 2612). Pod floors agree with the published 346 m (LookOut), 351 m (restaurant), 356 m (EdgeWalk), 447 m (SkyPod)."""

import os, sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
from common import *
from scipy.interpolate import PchipInterpolator

b = Landmark(
    'cn_tower',
    'CN Tower',
    at=(-731.85, -3, 921.15),
    yaw=1.25,
    footprints=[rect(-803, 877, -676, 957)],
    osm=[32742038, 237587646, 237587647, 931239825],
    near=750,
    ao=7,
)
b.lods[1] = 2600.0
for n in ('shaft', 'pod', 'sky'):
    b.channel(n, (0, 0, 0), on='neon', show='cn_tower')  # colours come from the show
b.channel('crown', '#ffd08a', nits=16000, on='street')
b.channel('dot', '#fff2dc', nits=2600, on='street')
b.channel('rim', '#e6ecff', nits=240, on='street')
b.channel('red', '#ff1a08', nits=900, on='night')
b.channel('beacon', '#ff1a08', nits=60000, on='night')
b.channel('sign', '#ffe9e0', nits=45)
b.channel('screen', '#ff2410', nits=5)

conc = group_mode(17, fin('concrete', '#a0988a', streaks=0.12, grime=0.55, macro=0.07, macro_size=13, detail=0.8))
pour = fin('concrete', '#a0988a', streaks=0.3, grime=0.6)
shaftup = conc(flood='sky')
band = fin('metal_panel', '#bcbab2', rib=0.17, rib_shape=1, rib_slope=0.5, streaks=0.16, grime=0.3, rough=0.42)
drum = band(rib=0.34, rib_slope=0.7)
boxes = fin('metal_panel', '#a0a2a3', rib=0.36, rib_shape=1, rib_slope=0.7)
edge = fin('metal_dark', '#26272a', streaks=0.0)
rail = fin('steel', '#a9acae', streaks=0.0, rough=0.45)
grey = fin('metal_panel', '#7f8385', detail=0.4, flood='sky')
slats = fin('metal_dark', '#1b1a19', rib=0.42, rib_shape=1, rib_slope=0.8, streaks=0.1, rough=0.6)
red = fin('metal_panel', '#b0141c', detail=0.35, streaks=0.1, rough=0.4)
membrane = fin('roof_membrane', '#6f6e6a')
fabric = fin(
    'stucco',
    '#ebe6da',
    rib=1.585,
    rib_shape=3,
    rib_slope=0.13,
    detail=0.2,
    normal=0.3,
    streaks=0.12,
    macro=0.03,
    rough=0.5,
    flood='pod',
)
soffit = fin('metal_panel', '#8f908d', block=(1.5, 0.95), joint=0.05, tone=0.1, joint_depth=0.7, flood='rim')
white = fin(
    'metal_panel',
    '#d6d4cc',
    block=(2.1, 1.25),
    joint=0.025,
    tone=0.05,
    stagger=0,
    streaks=0.25,
    detail=0.4,
    flood='sky',
)
flare = white(block=(1.2, 0.9), color='#a4a5a3')
whitered = fin('metal_panel', '#a81a1a', detail=0.4, flood='sky')
glass = glazing(
    grid=(1.71, 0),
    frame='#5b4c3a',
    frame_w=0.03,
    reflect=0.16,
    glass='#2c3336',
    room_bays=4,
    room_depth=9,
    lit=1.0,
    lamp='#ffd6a0',
    lamp_nits=1.6,
    blinds=0.0,
    wobble=0.12,
)
terrace = fin(
    'concrete', '#625c51', block=(1.31, 2.35), joint=0.07, joint_dark=0.85, stagger=0, tone=0.02, flood='pod'
)  # wire mesh in front of the sloping floor of the terrace
lift = group_mode(16, fin('concrete', '#8f897c', streaks=0.0, grime=0.3, macro=0.0), channel='shaft')

PLAZA = 11.2
TIP = PchipInterpolator(
    [0, 12.2, 28.2, 78.2, 128.2, 188.2, 248.2, 303.2, 321.2, 345],
    [26.4, 25.3, 23.8, 19.25, 15.3, 12.0, 9.65, 8.62, 8.3, 8.05],
)  # distance from the axis to the end of a leg
D2 = lambda a: (np.array([math.cos(rad(a)), math.sin(rad(a))]), np.array([-math.sin(rad(a)), math.cos(rad(a))]))
LEGS, LIFTS, SW = (
    (90, 210, 330),
    (30, 150, 270),
    1.62,
)  # directions (0 = +x, 90 = south) of the legs and of the lift shafts between them, half width of the glass
circle = lambda n, off=0.0: [(math.cos(a), math.sin(a)) for a in np.radians(np.arange(n) * 360 / n + off)]


def shaft(h, recess):
    """Three tapered legs round a hexagonal core, with a lift shaft in each notch."""
    one = np.ones(len(h))
    t2 = TIP(h)
    t1 = t2 - 1.62

    def strip(p, q, up, uq, f):
        b.patch(
            np.stack([np.c_[p[:, 0], h, p[:, 1]], np.c_[q[:, 0], h, q[:, 1]]], 1),
            f,
            uv=np.stack([np.c_[up * one, h], np.c_[uq * one, h]], 1),
        )

    for a in LEGS:
        (d, t), (e, s) = D2(a), D2(a + 60)
        L = lambda lat, out: (out * one)[:, None] * d + lat * t
        E = lambda lat, out: (out * e + lat * s) * one[:, None]
        strip(L(3.5, 6.06), L(3.5, t1), -6.06, -t1, conc)
        strip(L(3.5, t1), L(2.66, t2), 0, 1.85, conc)
        strip(L(2.66, t2), L(-2.66, t2), -2.66, 2.66, conc)
        strip(L(-2.66, t2), L(-3.5, t1), 1.85, 0, conc)
        strip(L(-3.5, t1), L(-3.5, 6.06), t1, 6.06, conc)
        strip(E(3.5, 6.06), E(2.66, 7.5), 0, 1.67, conc)
        strip(E(-2.66, 7.5), E(-3.5, 6.06), 1.67, 0, conc)
        strip(E(2.66, 7.5), E(SW, 7.5), 0, 2.66 - SW, conc)
        strip(E(-SW, 7.5), E(-2.66, 7.5), 0, 2.66 - SW, conc)
        k = 7.1 if recess else 7.5
        if recess:
            strip(E(SW, 7.5), E(SW, k), 0, 0.4, conc)
            strip(E(-SW, k), E(-SW, 7.5), 0, 0.4, conc)
        strip(E(SW, k), E(-SW, k), -SW, SW, lift)


def pod(lod):
    """Heights and radii read from a telephoto from below, one from far away and the massing. The windows of the lower floor were made taller on the south-west side in 2018."""
    S = (96, 60, 28)[lod]
    c = lambda p, f, **k: b.lathe(p, f, S, **k)
    R, R2 = 21.95, 22.7
    win = dict(f=glass, radius_uv=80 * 1.71 / math.tau)  # 80 panes round the pod
    c(
        [
            (18.25 + 3.2 * max(0.0, math.sin(x)) ** 0.8, 336.95 - 3.95 * math.cos(x))
            for x in np.radians([0, *np.linspace(4, 176, (14, 8, 5)[lod]), 180])
        ],
        fabric(rib_slope=0.13),
    )  # inflated fabric ring over the microwave dishes
    if lod:
        c([(6.0, 335.7), (16.2, 332.9), (18.4, 332.8)], soffit)
        c([(18.2, 340.8), (18.4, 341.5), (R, 344.3)], terrace)
        c([(R, 344.25), (R, 345.55)], pour)
        c([(R + 0.03, 345.55), (R + 0.03, 347.0)], band)
        c([(R, 347.0), (R, 348.7)], **win)
        c([(R + 0.03, 348.7), (R + 0.03, 350.7)], band)
        c([(R, 350.7), (R2, 353.3)], **win)
        c([(R2 + 0.03, 353.3), (R2 + 0.15, 355.25), (21.3, 355.3)], band)
        c([(21.3, 355.4), (16.2, 361.7)], slats)
        c([(16.2, 361.7), (16.2, 363.1)], red)
        c([(16.55, 363.1), (16.55, 368.3), (0, 368.3)], drum)
        return
    c([(16.2, 341.0), (16.2, 332.95)], boxes(color='#484947'))
    c([(16.2, 332.95), (18.5, 332.75), (18.5, 333.05), (18.2, 333.05)], soffit)
    c([(6.0, 341.0), (18.4, 341.0)], pour(grime=0.9))
    c([(12.4, 341.0), (12.4, 339.5), (13.4, 339.5), (13.4, 341.0)], pour)

    def slab(q, w, f):  # upright plate, outline q in (out, up), thickness 2 w
        b.poly([(r, h, w) for r, h in q], f, up=None)
        b.poly([(r, h, -w) for r, h in q[::-1]], f)
        for (r0, h0), (r1, h1) in zip(q, q[1:] + q[:1]):
            b.quad((r0, h0, w), (r0, h0, -w), (r1, h1, -w), (r1, h1, w), f)

    for k in range(12):  # brackets under the pod floor, leaning struts with haunches in front of the terrace
        with b.at(yaw=30 * k + 15):
            slab([(7.0, 333.2), (16.1, 339.8), (16.1, 341.0), (7.0, 341.0)], 0.28, pour)
        with b.at(yaw=30 * k):
            with b.at(18.72, 341.5, 0, R=np.array([[0.6595, 0.7517, 0], [-0.7517, 0.6595, 0], [0, 0, 1.0]])):
                L = 4.2
                b.sweep(
                    [(-0.62, 0, 0), (0, 0, 0)],
                    [
                        (-0.95, 0),
                        (0.95, 0),
                        (0.3, 0.7),
                        (0.24, L - 0.75),
                        (0.8, L),
                        (-0.8, L),
                        (-0.24, L - 0.75),
                        (-0.3, 0.7),
                    ],
                    pour,
                    crease=5,
                )
    c([(18.3, 340.9), (18.8, 341.1), (18.8, 341.5), (18.05, 341.6)], pour)
    c([(18.0, 341.55), (21.2, 344.3)], terrace)
    c([(21.0, 344.25), (R, 344.25), (R, 345.5), (R - 0.12, 345.5)], pour)
    c([(R - 0.12, 345.5), (R - 0.12, 345.6)], edge)
    c([(R - 0.12, 345.6), (R + 0.03, 345.6), (R + 0.03, 347.0), (R - 0.1, 347.0)], band)
    c([(R - 0.1, 347.0), (R - 0.1, 348.7)], **win)
    c([(R - 0.1, 348.7), (R + 0.03, 348.7), (R + 0.03, 350.7), (R - 0.06, 350.7)], band)
    c([(R - 0.08, 350.7), (R2 - 0.1, 353.3)], **win)
    c([(R2 - 0.1, 353.3), (R2 + 0.03, 353.3), (R2 + 0.15, 355.15)], band)
    c([(R2 + 0.15, 355.15), (R2 + 0.15, 355.27)], sign('rim', '#d8dade', bright=0.4))
    c([(R2 + 0.15, 355.27), (21.2, 355.3)], membrane)
    b.lathe([(R + 0.05, 345.62), (R + 0.05, 348.68)], glass(grid=(1.92, 0)), 24, 125, 185)
    for t in (125, 185):
        with b.at(yaw=-t):
            b.box((21.8, 345.6, -0.16), (22.14, 348.7, 0.16), white, faces='XzZ')
    c([(21.3, 355.3), (16.2, 361.7)], slats)
    c([(16.2, 361.7), (16.2, 363.05)], red)
    c([(16.2, 363.05), (16.55, 363.05), (16.55, 363.2)], edge)
    c([(16.55, 363.2), (16.55, 368.3), (16.25, 368.3), (16.25, 367.5)], drum)
    c([(16.25, 367.6), (4.0, 367.8)], membrane)
    for k in range(36):  # EdgeWalk: people hang from an overhead rail on arms, the ledge itself has no railing
        with b.at(yaw=10 * k + 5):
            b.tube([(20.3, 356.5, 0), (20.75, 358.2, 0), (21.5, 359.1, 0), (22.8, 359.12, 0)], 0.055, rail, 5)
            b.tube([(21.5, 359.1, 0), (19.3, 357.8, 0)], 0.035, rail, 4)
    for r, h, w in ((22.8, 359.0, 0.07), (20.75, 358.2, 0.04)):
        b.tube([(r * x, h, r * z) for x, z in circle(96)], w, rail, 4, closed=True)
    with b.at(yaw=-150):  # window cleaners' ladder frame, parked
        for z in (-1.05, 1.05):
            b.tube([(23.0, 341.5, z), (23.0, 355.6, z)], 0.06, rail, 5)
        for i in range(11):
            h = 341.5 + 1.41 * i
            b.tube([(23.0, h, -1.05), (23.0, h, 1.05)], 0.04, rail, 4)
            b.tube([(23.0, h, -1.05), (23.0, min(h + 1.41, 355.6), 1.05)][:: 1 if i % 2 else -1], 0.03, rail, 4)


def top(lod):
    S = (32, 18, 10)[lod]
    b.prism(ngon(6, 5.5, 30), 366, 442.8, shaftup)
    for a in LIFTS:  # the notches go on above the pod and carry the machine rooms
        with b.at(yaw=90 - a):
            b.prism([(-2.66, 5.0), (2.66, 5.0), (2.66, 7.5), (-2.66, 7.5)], 367, 376.6, pour)
            b.prism(
                [(-3.3, 4.6), (3.3, 4.6), (3.3, 7.1), (2.2, 8.7), (-2.2, 8.7), (-3.3, 7.1)],
                376.4,
                382.5,
                boxes,
                top=boxes(rib=0.0),
                bottom=edge,
            )
            if lod == 0:
                b.box((-0.9, 378.0, 8.7), (0.9, 381.0, 8.76), slats(rib_axis=1, rib=0.12))
                b.box((1.0, 379.0, 8.7), (1.7, 379.6, 8.76), edge)
    port = white(
        kind='windows',
        grid=(1.152, 1.5),
        win=(0.62, 1.05),
        sill=0.2,
        reveal=0.12,
        block=(0, 0),
        glass='#1d2225',
        reflect=0.25,
        frame='#d6d4cc',
        frame_w=0.03,
        room=0,
    )  # 42 small windows round the upper deck
    b.lathe([(5.4, 442.5), (7.6, 445.0), (7.75, 445.1), (7.75, 445.5)], flare, S)
    b.lathe([(7.7, 445.5), (7.7, 447.0)], port, S)
    b.lathe(
        [
            (7.7, 447.0),
            (7.82, 447.05),
            (7.82, 447.5),
            (7.2, 448.3),
            (6.3, 449.4),
            (5.3, 450.6),
            (4.5, 451.8),
            (4.05, 453.2),
        ],
        white(block=(1.3, 0.9)),
        S,
        crease=50,
    )
    A = ((4.02, 453.2, 488.2), (2.75, 491.2, 504.4), (1.35, 507.4, 524.4), (1.2, 527.4, 541.2))
    N = lambda r: (
        S if r > 2 else max(8, S // 2)
    )  # antenna: white tubes, at every step a grey band, a black collar and a red band
    for r, y0, y1 in A:
        b.lathe([(r, y0), (r, y1)], white(block=(2.1, 1.25 if r > 2 else 1.7)), N(r))
    for (r, _, y), (r1, y1) in zip(A, ((2.75, 492.9), (1.35, 509.7), (1.2, 529.0), (0.9, 551.8))):
        b.lathe([(r, y), (r, y + 1.45)], grey, N(r))
        b.lathe([(r + 0.1, y + 1.45), (r + 0.1, y + 2.9), (r1, y + 3.0)], edge, N(r))
        b.lathe([(r1 + 0.04, y + 3.0), (r1 + 0.04, y1)], whitered, N(r1))
    b.lathe([(0.94, 551.8), (0.55, 551.85), (0.55, 552.5), (0.05, 552.6), (0.03, 553.3)], white, 8)


def clutter():
    """Aerials and dishes on the drum roof and the upper shaft."""
    rng = np.random.default_rng(3)
    pipe = fin('steel', '#9a9a96', metal=0.4, rough=0.5)
    g = fin('metal_panel', '#d8d6cf')
    for k in range(34):
        a, r, h = rng.uniform(0, 360), rng.uniform(12, 16), rng.uniform(1.5, 6.5)
        with b.at(r * math.cos(rad(a)), 367.8, r * math.sin(rad(a)), yaw=-a):
            b.tube([(0, 0, 0), (0, h, 0)], 0.05, pipe, 5)
            if k % 3 == 0:
                b.lathe([(0.11, h * 0.4), (0.11, h)], g, 6)
            if k % 4 == 1:
                [b.tube([(-0.5, h * q, 0), (0.5, h * q, 0)], 0.025, pipe, 4) for q in (0.6, 0.75, 0.9)]
            if k % 7 == 2:
                with b.at(0, h * 0.7, 0, yaw=rng.uniform(0, 360)):
                    b.lathe([(0, 0), (0.55, 0), (0.6, 0.05), (0.6, 0.5), (0, 0.52)], g, 12)
    for a, h in ((52, 384.0), (70, 392), (47, 398), (170, 386), (290, 390)):
        with b.at(5.6 * math.cos(rad(a)), h, 5.6 * math.sin(rad(a)), yaw=-a):
            b.box((0, 0, -0.7), (1.6, 0.12, 0.7), edge)
            b.lathe([(0.55, 0.12), (0.55, 1.7), (0.4, 1.8), (0, 1.8)], g, 12, cx=0.9)
            b.tube([(1.4, 0.1, 0), (0.1, -1.2, 0)], 0.05, edge, 4)


HALL = [
    (-70.6, -40.4),
    (53.6, -40.4),
    (48.0, -29.5),
    (41.0, -29.5),
    (30.0, -24.0),
    (-24.0, -24.0),
    (-46.0, -24.0),
    (-57.0, -24.0),
    (-65.0, -23.0),
    (-70.6, -31.0),
]


def foot():
    """Ticket hall on the north side, podium between the legs and the entrance pavilion to the west."""
    wall = pour(block=(3.2, 1.6), joint=0.02, tone=0.05)
    roof = fin('roof_gravel', '#8a867e')
    shop = glazing(
        grid=(1.6, 3.2),
        frame='#d8d8d6',
        frame_w=0.05,
        reflect=0.3,
        room=3,
        lit=1.2,
        lamp_nits=0.22,
        glass=(0.8, 0.8, 0.77),
    )
    trim = fin('metal_panel', '#dfdfdb', detail=0.3, streaks=0.12)
    hexa = ngon(6, 16.6, 0)
    b.prism(hexa, -2, 6.6, wall, top=roof)
    b.prism(offset(hexa, 0.25), 6.2, 7.3, pour)
    b.prism(hexa, 6.6, 7.3, None, top=pour, holes=[offset(hexa, -0.4)], hole_f=pour)
    drum_ = Polygon(
        [(-29.6 * math.cos(rad(t)), -29.6 * math.sin(rad(t))) for t in np.linspace(24, 156, 37)]
        + [(23.0, -8.0), (-23.0, -8.0)]
    )
    b.prism(
        drum_,
        -2,
        9.1,
        wall(
            kind='windows',
            grid=(3.1, 11.1),
            win=(2.7, 4.4),
            sill=2.2,
            mull=(2, 2),
            frame='#33363a',
            room=3,
            lamp_nits=0.22,
        ),
        top=roof,
    )
    b.prism(
        HALL,
        -2,
        5.8,
        wall(
            kind='windows',
            grid=(4.0, 7.8),
            win=(3.6, 3.6),
            sill=2.1,
            mull=(3, 1),
            frame='#3a3d40',
            room=3,
            lamp_nits=0.22,
        ),
        top=roof,
    )
    for x0 in (-19.3, 7.0, 32.2):
        b.box((x0, 5.8, -39.3), (x0 + 12.6, 9.1, -33.4), slats(rib_axis=1), top=roof)
    b.prism(
        [(-22.9, 10.2), (-23.2, 0), (-19.6, -14.7), (-24, -23.9), (-46, -23.9), (-56, -23.6)], -2, 4.8, shop, top=roof
    )  # lobby between the entrance and the ticket hall
    for x, z, r in ((-42.2, -24.4, 6.6), (22.0, -25.0, 9.2)):
        b.lathe([(r, -2), (r, 5.4)], shop, 32, cx=x, cz=z)
        b.lathe([(r + 0.5, 5.4), (r + 0.5, 6.4), (0, 6.6)], trim, 32, cx=x, cz=z)
    with b.at(-37, 0, 5, yaw=-45):  # white canopy on raking columns, red glass screen, entrance hall
        b.prism(
            [(-9.4, -6.6), (7.2, -6.6), (7.2, 6.4), (-9.4, 6.4)],
            5.0,
            6.6,
            trim,
            top=roof,
            bottom=trim(rib=0.6, rib_shape=1, rib_slope=0.2),
        )
        b.box((-8.5, -1, -5.8), (5.4, 5.0, 2.6), shop, faces='xXzZ')
        for x, z in ((1.4, 5.7), (5.9, 5.7), (5.9, -0.5), (-9.0, 5.7)):
            b.tube([(x, -1, z), (x + 0.45, 5.1, z)], 0.14, trim, 12)
        b.box(
            (-9.3, 0.7, 4.8),
            (-0.6, 4.6, 4.95),
            sign('screen', '#a3120f', sheen=0.3, block=(1.45, 1.3), joint=0.05, stagger=0, rough=0.15, detail=0.0),
        )
        with b.at(-4.0, 1.1, 4.98):
            b.text('CN TOWER', sign('sign', '#ececec'), size=0.85, depth=0.07, font='Archivo', weight=700)
    cols = [
        '#d9d9d6',
        '#d9c81e',
        '#8a2028',
        '#1b1c1e',
        '#cfd2d0',
        '#2b2d30',
        '#3a7f86',
        '#c22a86',
        '#20343c',
        '#d2b51c',
        '#e4e4e0',
        '#56201c',
    ]
    A = np.linspace(122, 178, 29)
    tile = fin(
        'tile_white', '#808080', sheen=0.35, detail=0.0, streaks=0.05, rough=0.15
    )  # low roof with coloured glass below the western lift
    for k in range(28):
        (x0, z0), (x1, z1) = D2(A[k + 1])[0], D2(A[k])[0]
        b.quad(
            (24.6 * x0, 2.5, 24.6 * z0),
            (24.6 * x1, 2.5, 24.6 * z1),
            (23.1 * x1, 3.7, 23.1 * z1),
            (23.1 * x0, 3.7, 23.1 * z0),
            tile.t(cols[(k * 7 + k // 5) % 12]),
        )
    b.prism(np.r_[[D2(a)[0] * 24.4 for a in A], [D2(a)[0] * 14 for a in A[::-1]]], -2, 2.5, shop)
    b.prism(np.r_[[D2(a)[0] * 23.1 for a in A], [D2(a)[0] * 14 for a in A[::-1]]], 3.6, 3.75, trim, top=roof)
    for a in LEGS:  # maintenance walkway round each leg
        d, t = D2(a)
        path = [
            (*(d * o + t * l)[:1], 6.55, (d * o + t * l)[1])
            for l, o in ((3.5, 15.0), (3.5, 23.9), (2.66, 25.6), (-2.66, 25.6), (-3.5, 23.9), (-3.5, 15.0))
        ]
        b.sweep(path, [(0, 0), (1.15, 0), (1.15, 0.16), (0, 0.16)], trim)
        for h in (0.65, 1.2):
            b.sweep([(x, h + y, z) for x, y, z in path], [(1.08, 0), (1.12, 0), (1.12, 0.04), (1.08, 0.04)], edge)


for lod, h in (
    (0, np.r_[np.arange(6, 342, 6.0), 341.4]),
    (1, np.r_[8, np.arange(22, 330, 22.0), 341.4]),
    (2, np.r_[8, 30, 70, 120, 180, 250, 341.4]),
):
    k = dict(refine=lod == 0)
    with b.part('shaft', lod, **k):
        shaft(h, lod == 0)
    with b.part('pod', lod, hf=False, ao=9, **k):
        pod(lod)
    with b.part('top', lod, **k):
        top(lod)
    with b.part('foot', lod, **k), b.at(0, PLAZA, 0):
        foot() if lod < 2 else b.prism(
            [(-70.6, -40.4), (53.6, -40.4), (41.0, -29.5), (29.0, -8.0), (-29.0, -8.0), (-70.6, -31.0)],
            -2,
            6.5,
            pour,
            top=pour,
        )
with b.part('clutter', 0):
    clutter()

for x, z in circle(24):
    b.flood((21.9 * x, 343.3, 21.9 * z), (-0.25 * x, -1, -0.25 * z), 420, 16, 40, 80)
    b.flood((26 * x, 332.5, 26 * z), (-0.75 * x, 0.7, -0.75 * z), 620, 16, 35, 70)
    b.flood(
        (20.9 * x, 341.4, 20.9 * z), (-0.35 * x, 1, -0.35 * z), 150, 9, 50, 80
    )  # wash on the fabric ring from both sides and on the terrace
for x, z in circle(24, 7):
    b.flood((17.3 * x, 330.6, 17.3 * z), (0, 1, 0), 120, 6, 40, 70)
    b.spark((16.2 * x, 368.6, 16.2 * z), 'crown', 0.5)
for x, z in circle(12):
    b.flood((13.5 * x, 368.6, 13.5 * z), (-0.3 * x, 1, -0.3 * z), 34000, 190, 10, 30)
    b.flood((7.6 * x, 448.3, 7.6 * z), (-0.08 * x, 1, -0.08 * z), 16000, 150, 12, 32)  # upper shaft and SkyPod, aerial
for x, z in circle(6):
    b.flood((160 * x, PLAZA + 12, 160 * z), (-x, 0.7, -z), 90000, 700, 50, 80)  # glow of the city on the concrete
for x, z in circle(64):
    b.spark((22.6 * x, 352.7, 22.6 * z), 'dot', 0.09, dir=(x, -0.2, z))  # ceiling lamps of the restaurant
for x, z in circle(18, 5):
    b.spark((19.4 * x, 342.2, 19.4 * z), 'dot', 0.11, dir=(x, 0, z))  # and of the terrace
for h, r in ((400, 5.7), (424, 5.7), (490, 4.1), (506, 3.0), (527, 1.6)):
    [b.spark((r * x, h, r * z), 'dot', 0.3, dir=(x, 0, z)) for x, z in circle(5)]
b.spark((0, 553.5, 0), 'beacon', 0.5, blink=0.67)
for a in LEGS:
    d, t = D2(a)
    b.collide(
        [
            tuple(d * o + t * l)
            for l, o in ((-3.5, 0), (-3.5, 24.8), (-2.66, 26.4), (2.66, 26.4), (3.5, 24.8), (3.5, 0))
        ],
        8,
        70,
    )
    for h in (92, 158, 226, 296):
        for s in (-2.5, 2.5):
            x, z = d * (float(TIP(h)) + 0.15) + t * s
            b.spark((x, h, z), 'red', 0.3, dir=(d[0], 0, d[1]))
for q, h in (
    (ngon(6, 16.6, 0), 7.3),
    (
        [(-70.6, -40.4), (53.6, -40.4), (48.0, -29.5), (29.6, -12.0), (-29.6, -12.0), (-65.0, -23.0), (-70.6, -31.0)],
        9.0,
    ),
    ([(-45, 4.8), (-36.9, -3.1), (-28.5, 6), (-36.2, 13.8)], 5.0),
    ([(-22.9, 10.2), (-24, -23.9), (-56, -23.6)], 4.8),
    ([D2(a)[0] * 24.4 for a in np.linspace(122, 178, 7)] + [D2(150)[0] * 12], 3.6),
):
    b.collide(q, PLAZA - 2, PLAZA + h)
b.save()
