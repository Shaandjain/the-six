"""Brookfield Place (1990-92): TD Canada Trust Tower with its stepped crown and lattice mast, Bay Wellington Tower, the granite podium with arcades on Bay and Wellington, Santiago Calatrava's Allen Lambert Galleria, and the old shop fronts kept along Yonge Street.
World coordinates; outlines and levels from the City massing (2603, 2606, 2971). The old bank at Front and Yonge (Hockey Hall of Fame) belongs to group B."""

import os, sys

sys.path[:0] = [os.path.join(os.path.dirname(__file__), '..'), os.path.dirname(__file__)]
from common import *
from towers import *

b = Landmark(
    'brookfield_place',
    'Brookfield Place',
    osm=[34111206, 34111207, 286525278, 205385072, 143490589],
    footprints=[
        [
            (4.6, 593.4),
            (177, 593),
            (177, 667.5),
            (150, 667.5),
            (150, 690),
            (126, 712),
            (117, 668),
            (67, 668),
            (67, 723.4),
            (5.6, 723.4),
            (5.6, 650),
            (-4, 650),
            (-4, 633.5),
            (4.6, 633.5),
        ]
    ],
    near=430,
    ao=7,
    ground=5.8,
)
b.channel('sign', '#f4fff0', nits=30)
b.channel('signbox', '#5f9a1e', nits=14)
b.channel('wash', '#e6ecff', on='street')
b.channel('flood', '#ffe3c0', on='street')
b.channel('beacon', '#ff2a12', nits=9000, on='night')
b.channel('soffit', '#ffe0b0', nits=220, on='windows')
b.channel('uplight', '#ffc27a', nits=500, on='street')
b.channel('floorglow', '#ffcf7a', nits=32, on='windows')

F = 4.043
stone = fin(
    'granite',
    '#b8ada4',
    block=(2.75, F / 2),
    joint=0.014,
    joint_dark=0.3,
    tone=0.05,
    rough=0.6,
    streaks=0.12,
    macro=0.07,
)
plain = stone(block=(0, 0))
roof = fin('roof_gravel', '#8f8a82')
louvre = fin('metal_dark', '#4a4a48', rib=0.3, rib_shape=1, rib_axis=1, rib_slope=0.9)
white = fin('metal_panel', '#d9dcdd', rough=0.4, detail=0.3, streaks=0.05)
gk = dict(
    glass='#6f9a94',
    reflect=0.36,
    frame='#c9c9c2',
    frame_w=0.045,
    mull_w=0.05,
    wobble=0.3,
    room=1,
    room_bays=2,
    room_depth=10,
    lit=1.0,
    blinds=0.3,
    **glow('#6f9a94', '#ffe4ba', 1.0),
)
punched = windows(stone, grid=(2.75, F), win=(2.02, 1.98), sill=1.0, reveal=0.12, mull=(2, 1), **gk)
ribbon = windows(
    stone(block=(1.5, F / 2)),
    grid=(1.5, F),
    win=(1.47, 1.98),
    sill=1.0,
    reveal=0.12,
    **(gk | dict(room_bays=4, frame_w=0.02)),
)


def shaft(path, y0, y1, v0, crown=False):
    """Punched double windows in the square faces, ribbon windows in the diagonal ones and all over the crown."""
    lit = dict(flood='wash') if crown else {}  # the top tiers are floodlit in cool white
    for p, q in sides(path):
        L = math.dist(p, q)
        a = abs(math.degrees(math.atan2(q[1] - p[1], q[0] - p[0]))) % 90
        skew = 12 < a < 78
        if L < 1.6:
            skin(b, [p, q], y0, y1, stone(**lit), closed=False, v0=v0)
        else:
            skin(b, [p, q], y0, y1, (ribbon if skew or crown else punched)(**lit), closed=False, v0=v0)


def ring_steps(tiers, lod, base, v0):
    for i, (y0, y1, R) in enumerate(tiers):
        shaft(R, y0, y1, v0 if i == 0 else y0, crown=i > base)
        nxt = tiers[i + 1][2] if i + 1 < len(tiers) else None
        P = Polygon(ring(R))
        b.cap(P.difference(Polygon(ring(nxt))) if nxt is not None else P, y1, roof)


# ------------------------------------------------------------------------------------------------ TD Canada Trust Tower
CX, CZ = 36.2, 694.2
BODY = [
    (8.8, 694.3),
    (10.3, 695.8),
    (10.3, 711.1),
    (12.3, 713.0),
    (14.5, 713.0),
    (14.5, 715.1),
    (16.4, 717.0),
    (34.7, 717.0),
    (36.2, 718.5),
    (37.7, 717.0),
    (56.1, 717.0),
    (58.0, 715.0),
    (58.0, 712.8),
    (60.2, 712.8),
    (62.0, 710.9),
    (62.0, 695.6),
    (63.5, 694.1),
    (62.0, 692.6),
    (62.0, 677.3),
    (60.1, 675.4),
    (57.9, 675.4),
    (57.9, 673.2),
    (55.9, 671.3),
    (37.6, 671.3),
    (36.1, 669.8),
    (34.6, 671.3),
    (16.3, 671.4),
    (14.4, 673.4),
    (14.4, 675.5),
    (12.2, 675.5),
    (10.3, 677.4),
    (10.3, 692.7),
]


def star(t, s, k):
    """Eight-pointed star outlines of the upper tiers: tip distance t, half side s of the square, k = where the tips start."""
    q = []
    for i in range(4):
        c, n = math.cos(i * math.pi / 2), math.sin(i * math.pi / 2)
        q += [(CX + x * c - z * n, CZ + x * n + z * c) for x, z in ((t, 0), (s, k), (s, s))]
    return q


T1 = [
    (10.3, 681.8),
    (10.3, 692.7),
    (11.9, 694.3),
    (10.3, 695.8),
    (10.3, 706.7),
    (14.5, 710.8),
    (14.5, 712.9),
    (16.6, 712.9),
    (20.8, 717.0),
    (34.7, 717.0),
    (36.2, 715.4),
    (37.8, 717.0),
    (51.8, 717.0),
    (55.9, 712.8),
    (58.0, 712.8),
    (58.0, 710.6),
    (62.0, 706.5),
    (62.0, 695.6),
    (60.4, 694.1),
    (62.0, 692.5),
    (62.0, 681.6),
    (57.9, 677.5),
    (57.9, 675.4),
    (55.8, 675.4),
    (51.6, 671.4),
    (37.6, 671.4),
    (36.1, 672.9),
    (34.5, 671.4),
    (20.5, 671.4),
    (16.4, 675.5),
    (14.4, 675.5),
    (14.4, 677.7),
]
T2 = [
    (10.3, 686.0),
    (10.3, 692.7),
    (11.9, 694.3),
    (10.3, 695.8),
    (10.3, 703.3),
    (14.5, 707.4),
    (14.5, 712.9),
    (20.1, 712.9),
    (24.2, 717.0),
    (34.7, 717.0),
    (36.2, 715.4),
    (37.8, 717.0),
    (48.3, 717.0),
    (52.4, 712.8),
    (57.9, 712.8),
    (57.9, 707.2),
    (62.0, 703.1),
    (62.0, 695.6),
    (60.4, 694.1),
    (62.0, 692.5),
    (62.0, 685.0),
    (57.9, 681.0),
    (57.9, 675.4),
    (52.3, 675.4),
    (48.2, 671.4),
    (37.6, 671.4),
    (36.1, 672.9),
    (34.5, 671.4),
    (24.0, 671.4),
    (20.1, 675.4),
    (14.4, 675.5),
    (14.4, 681.8),
]
T3 = [
    (10.3, 688.7),
    (10.3, 692.7),
    (11.9, 694.3),
    (10.3, 695.8),
    (10.3, 699.6),
    (14.5, 703.9),
    (14.5, 712.9),
    (23.5, 712.9),
    (27.8, 717.0),
    (34.7, 717.0),
    (36.2, 715.4),
    (37.8, 717.0),
    (44.8, 717.0),
    (49.0, 712.8),
    (57.9, 712.8),
    (57.9, 703.8),
    (62.0, 699.6),
    (62.0, 695.6),
    (60.4, 694.1),
    (62.0, 692.5),
    (62.0, 688.5),
    (57.9, 684.4),
    (57.9, 675.4),
    (48.8, 675.4),
    (44.6, 671.4),
    (37.6, 671.4),
    (36.1, 672.9),
    (34.5, 671.4),
    (27.5, 671.4),
    (23.5, 675.4),
    (14.4, 675.5),
    (14.4, 684.6),
]
TD = [
    (30, 157.9, BODY),
    (157.9, 170.1, T1),
    (170.1, 182.3, T2),
    (182.3, 194.5, T3),
    (194.5, 206.6, star(21.2, 15.0, 6.2)),
    (206.6, 218.8, star(17.7, 12.6, 5.2)),
    (218.8, 231.0, star(14.3, 10.1, 4.2)),
]


def mast(lod):
    white = globals()['white'](flood='wash')
    c = (CX, CZ)
    b.prism(ngon(8, 3.2, 22.5, *c), 231, 233.6, plain(flood='wash'), top=roof)
    S = 1.75
    y1 = 246.4
    if lod:
        b.prism(rect(CX - S, CZ - S, CX + S, CZ + S), 233.6, y1, white(color='#8d9090'))
    else:
        for x in (-S, S):
            for z in (-S, S):
                b.tube([(CX + x, 233.6, CZ + z), (CX + x, y1, CZ + z)], 0.17, white, seg=6)
        n = 5
        h = (y1 - 233.6) / n
        for i in range(n):
            y = 233.6 + h * i
            for k in range(4):
                a, e = [(-S, -S), (S, -S), (S, S), (-S, S)][k], [(S, -S), (S, S), (-S, S), (-S, -S)][k]
                P = lambda q, t: (CX + q[0], y + t * h, CZ + q[1])
                for u, v in ((P(a, 0), P(e, 1)), (P(e, 0), P(a, 1)), (P(a, 1), P(e, 1))):
                    b.tube([u, v], 0.085, white, seg=4)
    box_ = sign('signbox', '#7fa534', bright=1.0)
    dk = fin('metal_dark', '#1d211f')
    r = 3.7
    b.box((CX - r, y1, CZ - r), (CX + r, y1 + 7.2, CZ + r), box_, top=dk)
    b.box((CX - r - 0.4, y1 - 0.5, CZ - r - 0.4), (CX + r + 0.4, y1, CZ + r + 0.4), dk)
    b.box((CX - r - 0.4, y1 + 7.2, CZ - r - 0.4), (CX + r + 0.4, y1 + 7.6, CZ + r + 0.4), dk)
    b.lathe(
        [(2.3, y1 + 7.6), (2.3, y1 + 9.4), (1.2, y1 + 11.2), (0.35, y1 + 12.0), (0.22, y1 + 16), (0.05, 267.5)],
        white,
        6 if lod else 12,
        cx=CX,
        cz=CZ,
    )


def mast_letters():
    for k in range(4):
        with b.at(CX, 248.2, CZ, yaw=90 * k):
            with b.at(0, 0, 3.7):
                b.text('TD', sign('sign', '#e8f3ea'), size=3.6, depth=0.16, font='LibreFranklin', weight=700)


# ------------------------------------------------------------------------------------------------ Bay Wellington Tower
W0 = [
    (58.4, 601.4),
    (58.5, 626.1),
    (60.8, 628.3),
    (63.8, 628.3),
    (63.8, 631.3),
    (66.1, 633.5),
    (90.8, 633.3),
    (93.1, 631.0),
    (95.4, 633.3),
    (120.1, 633.0),
    (122.3, 630.7),
    (122.3, 627.7),
    (125.3, 627.7),
    (127.5, 625.4),
    (127.3, 600.7),
    (125.0, 598.5),
    (122.0, 598.5),
    (122.0, 595.5),
    (119.7, 593.4),
    (95.1, 593.6),
    (92.7, 595.9),
    (90.4, 593.6),
    (65.7, 593.8),
    (63.5, 596.1),
    (63.5, 599.1),
    (60.5, 599.2),
]
W1 = [
    (58.4, 606.9),
    (58.6, 621.2),
    (63.8, 626.4),
    (63.8, 628.3),
    (65.8, 628.3),
    (71.0, 633.4),
    (85.9, 633.2),
    (91.2, 627.9),
    (95.0, 627.9),
    (100.3, 633.1),
    (115.2, 632.9),
    (120.3, 627.7),
    (122.3, 627.7),
    (122.2, 625.8),
    (127.4, 620.5),
    (127.2, 605.6),
    (122.0, 600.4),
    (122.0, 598.5),
    (120.0, 598.6),
    (114.8, 593.4),
    (99.9, 593.6),
    (94.7, 598.8),
    (90.8, 598.9),
    (85.5, 593.7),
    (70.6, 593.9),
    (65.5, 599.1),
    (63.5, 599.1),
    (63.6, 601.1),
]
W2 = [
    (62.1, 607.0),
    (62.3, 621.2),
    (65.7, 624.5),
    (65.8, 626.3),
    (67.6, 626.3),
    (71.0, 629.7),
    (85.9, 629.5),
    (89.2, 626.1),
    (91.0, 626.1),
    (91.1, 624.2),
    (94.9, 624.2),
    (95.0, 626.0),
    (96.8, 626.0),
    (100.2, 629.4),
    (115.1, 629.2),
    (118.5, 625.8),
    (120.3, 625.8),
    (120.3, 624.0),
    (123.6, 620.5),
    (123.5, 605.6),
    (120.1, 602.3),
    (120.0, 600.5),
    (118.2, 600.5),
    (114.8, 597.2),
    (99.9, 597.3),
    (96.6, 600.7),
    (94.8, 600.7),
    (94.7, 602.6),
    (90.9, 602.6),
    (90.8, 600.8),
    (89.0, 600.8),
    (85.6, 597.5),
    (70.7, 597.6),
    (67.3, 601.0),
    (65.5, 601.0),
    (65.5, 602.9),
]


def twin(dx):
    return [
        (65.9 + dx, 607.0),
        (66.0 + dx, 621.1),
        (67.5 + dx, 622.6),
        (69.4 + dx, 622.6),
        (69.4 + dx, 624.5),
        (70.9 + dx, 625.8),
        (85.8 + dx, 625.7),
        (87.2 + dx, 624.3),
        (87.2 + dx, 622.4),
        (89.1 + dx, 622.3),
        (90.6 + dx, 620.9),
        (90.5 + dx, 606.0),
        (89.0 + dx, 604.5),
        (87.1 + dx, 604.5),
        (87.1 + dx, 602.6),
        (85.6 + dx, 601.2),
        (70.7 + dx, 601.3),
        (69.3 + dx, 602.8),
        (69.3 + dx, 604.7),
        (67.4 + dx, 604.7),
    ]


def crown(dx):
    return [
        (68.8 + dx, 607.2),
        (69.0 + dx, 620.0),
        (72.0 + dx, 623.0),
        (84.7 + dx, 622.9),
        (87.7 + dx, 619.8),
        (87.6 + dx, 607.0),
        (84.6 + dx, 604.0),
        (71.8 + dx, 604.1),
    ]


def bay_wellington(lod):
    ring_steps([(6.2, 173.2, W0), (173.2, 185.5, W1), (185.5, 197.9, W2)], lod, 9, 173.2 - 42 * F)
    b.cap(Polygon(W2), 197.9, roof)
    for dx in (0, 29.3):
        shaft(twin(dx), 197.9, 210.1, 197.9)
        b.cap(Polygon(twin(dx)), 210.1, roof)
        b.prism(crown(dx), 210.1, 214.7, plain, top=roof)


# ------------------------------------------------------------------------------------------------ podium with arcades
FP = 3.87
pod = windows(stone(block=(2.9, FP / 2)), grid=(2.9, FP), win=(2.3, 2.4), sill=0.6, reveal=0.3, mull=(2, 1), **gk)
shop = glazing(
    glass='#8fa39f',
    reflect=0.2,
    grid=(1.9, 5.4),
    frame='#3b3a37',
    frame_w=0.05,
    mull_w=0.07,
    room=3,
    storey=6.2,
    ceiling=1,
    room_depth=11,
    lit=1.0,
    lamp='#ffe0b4',
    lamp_nits=0.9,
)


def arcade(R, inner, y1, posts, lod):
    """Podium block on granite posts: R = outline from the first floor up, inner = glass line of the shops, posts = plan positions."""
    skin(b, R, 11.7, y1, pod, v0=13.9 - FP)
    skin(b, inner, 5.2, 11.7, shop, v0=5.75)
    g = Polygon(ring(R)).difference(Polygon(ring(inner)))
    if not g.is_empty:
        b.cap(g, 11.7, plain, down=True)
    if lod:
        b.cap(Polygon(ring(R)), y1, roof)
    else:
        flat_roof(b, R, y1, roof, plain, h=0.9, t=0.4)
    for x, z in posts:
        b.box((x - 0.6, 5.0, z - 0.6), (x + 0.6, 11.75, z + 0.6), stone(block=(0, 1.3)), faces='xXzZ')
    if lod:
        return
    b.cornice(R, y1 - 0.1, [(-0.02, -0.5), (0.22, -0.45), (0.3, 0), (0.3, 0.12), (-0.02, 0.16)], plain)
    b.cornice(R, 11.9, [(-0.02, -0.2), (0.14, -0.18), (0.14, 0.3), (-0.02, 0.36)], plain)
    for x, z in posts:
        b.box((x - 0.16, 11.66, z - 0.16), (x + 0.16, 11.68, z + 0.16), sign('soffit', '#d8d4ca'), faces='y')


def podium(lod):
    A = [(4.7, 594.3), (66.0, 593.8), (66.1, 633.5), (5.1, 634.1)]
    IA = [(9.7, 598.2), (58.2, 597.8), (58.3, 599.1), (66.0, 599.0), (66.0, 633.4), (10.0, 634.0)]
    arcade(
        A,
        IA,
        22.8,
        [
            (5.4, 594.9),
            (19.6, 594.8),
            (34.2, 594.6),
            (48.8, 594.5),
            (63.4, 594.4),
            (5.5, 608.2),
            (5.6, 620.2),
            (5.7, 633.4),
        ],
        lod,
    )
    b.prism([(8.2, 597.4), (55.0, 597.2), (55.0, 630.4), (8.2, 630.9)], 21.9, 32.6, pod, top=roof)
    B = [(5.6, 648.6), (66.5, 648.3), (66.6, 680.3), (5.7, 680.6)]
    IB = [(10.1, 649.0), (65.5, 648.8), (65.6, 680.1), (10.2, 680.4)]
    arcade(B, IB, 30.0, [(6.2, 649.2), (6.3, 664.6), (6.4, 680.0), (66.0, 648.9), (66.0, 664.4), (66.1, 679.7)], lod)
    for x0, x1 in ((5.8, 21.0), (51.5, 66.7)):
        R = rect(x0, 707.9, x1, 723.1)
        arcade(R, offset(R, -1.7), 30.0, [(x, z) for x in (x0 + 0.6, x1 - 0.6) for z in (708.5, 722.5)], lod)
    skin(b, BODY, 6.2, 30, punched(grid=(2.75, F)), v0=157.9 - 38 * F)
    lobby = shop(grid=(1.9, 6.4), storey=7.2)
    skin(b, offset(BODY, 0.06), 5.0, 12.4, lobby, v0=5.6)


# ------------------------------------------------------------------------------------------------ Allen Lambert
# Galleria
steel = fin('metal_panel', '#e3e6e6', rough=0.35, detail=0.2, streaks=0.0)
pane = glazing(
    glass='#cfe0e0', reflect=0.1, grid=(1.5, 1.7), frame='#d9dcdc', frame_w=0.03, mull_w=0.05, opacity=0.12, room=0
)
G0, G1, ZC, FL = -3.0, 128.0, 641.35, 5.75
FEET = [17.0 + 10.6 * i for i in range(11)]


def arch(z):
    return 25.2 + 5.35 * (
        1 - (min(abs(z), 3.65) / 3.65) ** 2.2
    )  # inner line of a rib over the nave, z from the centre line


def floor(x):
    return FL + 0.02 + 0.36 * max(0.0, (50.0 - x) / 38.0) ** 1.3  # the paving rises with the street towards Bay


def galleria(lod):
    paving = fin('granite', '#8f8b86', block=(1.5, 1.5), joint=0.008, rough=0.18, sheen=0.2, streaks=0.0)
    zn = lambda x: 634.0 - (x - 12.4) / 115.6
    X = [*np.linspace(12.4, 66.6, 13), *np.linspace(66.6, 128.0, 14)[1:]]
    for x0, x1 in zip(X, X[1:]):
        zs = 648.5 if x1 < 66.7 else 652.0
        b.quad(
            (x0, floor(x0), zs),
            (x1, floor(x1), zs),
            (x1, floor(x1), zn(x1)),
            (x0, floor(x0), zn(x0)),
            paving,
            uv=[(x0, zs), (x1, zs), (x1, zn(x1)), (x0, zn(x0))],
        )
    if lod:
        b.loft(
            [
                [
                    (x, 25.2, ZC + s * 3.65),
                    (x, 29.9, ZC + s * 7.05),
                    (x, 32.0, ZC),
                    (x, 29.9, ZC - s * 7.05),
                    (x, 25.2, ZC - s * 3.65),
                ]
                for x, s in ((G0, 1), (G1, 1))
            ],
            glazing(
                glass='#9fb6b6',
                reflect=0.2,
                grid=(1.5, 1.7),
                frame='#d9dcdc',
                frame_w=0.06,
                room=4,
                lamp='#ffdcaa',
                lamp_nits=0.12,
            ),
            wrap=False,
        )
        b.quad(
            (12.4, FL, 648.5),
            (12.4, FL, 634.0),
            (12.4, 30, 634.0),
            (12.4, 30, 648.5),
            shop(grid=(1.5, 24.0), storey=24.6, lamp_nits=0.4),
        )
        return
    Z = np.linspace(-3.65, 3.65, 11)
    inner = [(arch(z), z) for z in Z]
    x = G0
    while x <= G1 + 0.01:
        rib(x, 0.14, 0.32, inner)
        x += 1.55 if x < 66 else 3.1
    for s in (-1, 1):  # springing beams, crown and edge purlins
        for y, z, r in ((25.2, 3.65, 0.22), (29.9, 7.05, 0.16), (28.6, 2.6, 0.07), (27.55, 5.35, 0.07)):
            b.tube([(G0, y, ZC + s * z), (G1, y, ZC + s * z)], r, steel, seg=6, caps=True)
        feet = [5.4] + FEET
        for i, xf in enumerate(feet):  # leaning trees: one foot, two arms, a tie to the wall
            zf = ZC + s * 6.55
            top = ZC + s * 3.7
            for dx in (-5.2,) if i == 0 else (-5.3, 5.3):
                P = [
                    (xf, FL, zf),
                    (xf + dx * 0.06, 12.5, ZC + s * 5.7),
                    (xf + dx * 0.55, 19.5, ZC + s * 4.6),
                    (xf + dx, 25.0, top),
                ]
                w = (0.52, 0.46, 0.34, 0.2)
                b.loft(
                    [
                        [
                            (q[0] - k / 2, q[1], q[2] - k / 2),
                            (q[0] - k / 2, q[1], q[2] + k / 2),
                            (q[0] + k / 2, q[1], q[2] + k / 2),
                            (q[0] + k / 2, q[1], q[2] - k / 2),
                        ]
                        for q, k in zip(P, w)
                    ],
                    steel,
                    crease=30,
                )
            b.box(
                (xf - 0.5, FL - 0.1, zf - 0.5),
                (xf + 0.5, floor(xf) + 0.5, zf + 0.5),
                sign('uplight', '#cfc6b0', bright=0.05),
            )
            b.box((xf - 0.14, 11.75, ZC + s * 6.4 - 0.75), (xf + 0.14, 12.05, ZC + s * 6.4 + 0.75), steel)
    for i in range(7):
        x0 = 16 + 14 * i
        y0, y1 = floor(x0) + 0.02, floor(x0 + 9) + 0.02
        b.quad(
            (x0, y0, ZC + 1.6),
            (x0 + 9, y1, ZC + 1.6),
            (x0 + 9, y1, ZC - 1.6),
            (x0, y0, ZC - 1.6),
            sign('floorglow', '#d8c79a', block=(0.5, 0.2), stagger=0, joint=0.03, joint_dark=0.85),
            uv=[(0, 3.2), (9, 3.2), (9, 0), (0, 0)],
        )
    # ends: brick drum of the heritage square with restaurants
    brick = fin('brick_red', '#8a4a34', streaks=0.05)
    b.quad(
        (128, FL, 633),
        (128, FL, 652),
        (128, 30, 652),
        (128, 30, 633),
        shop(grid=(2.4, 4.6), storey=4.6, ceiling=0, lamp='#ffc98a', lamp_nits=1.0),
    )
    [b.box((127.5, FL, z - 0.7), (128, 30, z + 0.7), brick, faces='xzZ') for z in (633.7, 639.8, 645.6, 651.4)]


def rib(x, w, d, inner):
    """One rib of the vault: the parabola over the nave and the two wings that rise to the walls, as a flat plate w thick."""
    O = [(29.9, -7.05), (31.2, -4.2), (32.0, 0.0), (31.2, 4.2), (29.9, 7.05)]
    I = [(29.9 - d, -7.05)] + [(y, z) for y, z in inner] + [(29.9 - d, 7.05)]
    for a, c in list(zip(I, I[1:])):
        b.quad(
            (x - w / 2, a[0], ZC + a[1]),
            (x + w / 2, a[0], ZC + a[1]),
            (x + w / 2, c[0], ZC + c[1]),
            (x - w / 2, c[0], ZC + c[1]),
            steel,
        )
        [
            b.quad(
                (x + sx * w / 2, a[0], ZC + a[1]),
                (x + sx * w / 2, c[0], ZC + c[1]),
                (x + sx * w / 2, c[0] + d, ZC + c[1]),
                (x + sx * w / 2, a[0] + d, ZC + a[1]),
                steel,
                n=[(sx, 0, 0)] * 4,
            )
            for sx in (-1, 1)
        ]
    for a, c in zip(O, O[1:]):
        [
            b.quad(
                (x + sx * w / 2, a[0] - 0.22, ZC + a[1]),
                (x + sx * w / 2, c[0] - 0.22, ZC + c[1]),
                (x + sx * w / 2, c[0], ZC + c[1]),
                (x + sx * w / 2, a[0], ZC + a[1]),
                steel,
                n=[(sx, 0, 0)] * 4,
            )
            for sx in (-1, 1)
        ]


def galleria_glass():
    b.loft(
        [
            [(x, 29.92, ZC + 7.1), (x, 31.22, ZC + 4.2), (x, 32.02, ZC), (x, 31.22, ZC - 4.2), (x, 29.92, ZC - 7.1)]
            for x in np.linspace(G0, G1, 9)
        ],
        pane,
        wrap=False,
        crease=60,
    )
    b.quad(
        (12.4, FL, 634.3),
        (12.4, FL, 648.5),
        (12.4, 30.0, 648.5),
        (12.4, 30.0, 634.3),
        pane(grid=(1.45, 2.4), mull_w=0.09, frame_w=0.06),
    )


# ------------------------------------------------------------------------------------------------ old fronts on Yonge
# and Wellington
def front(p, q, y0, y1, wall, trim, floors, bays, arched=False, lod=0):
    """Late Victorian shop front: glazed ground floor, sash windows with sills and hoods, bracketed cornice."""
    L = math.dist(p, q)
    s = L / bays
    g = 4.3
    h = (y1 - 1.2 - y0 - g) / floors
    sash = glazing(
        glass='#6f7674',
        reflect=0.2,
        grid=(0.62, h * 0.33),
        frame='#d9d3c4',
        frame_w=0.05,
        mull_w=0.045,
        room=1,
        room_bays=3,
        room_depth=6,
        lit=0.8,
        lamp='#ffd8a0',
        lamp_nits=0.8,
        blinds=0.3,
    )
    if lod:
        skin(
            b,
            [p, q],
            y0,
            y1,
            windows(
                wall,
                grid=(s, h),
                win=(1.25, h * 0.62),
                sill=h * 0.2,
                room=1,
                glass='#6f7674',
                lamp='#ffd8a0',
                lamp_nits=0.6,
            ),
            closed=False,
        )
        return
    ops = [
        Opening(
            s * i + 0.3,
            y0 + 0.5,
            s - 0.6,
            g - 1.2,
            depth=0.35,
            glass=shop(grid=(1.3, 3.2), storey=4.2, room_depth=8, lamp_nits=1.0),
            reveal=trim,
            floor=y0,
        )
        for i in range(bays)
    ]
    for f in range(floors):
        ops += [
            Opening(
                s * (i + 0.5) - 0.62,
                y0 + g + h * f + h * 0.2,
                1.24,
                h * 0.64,
                arch=(0.62 if arched and f == floors - 1 else 0.16),
                seg=5,
                depth=0.28,
                glass=sash,
                sill=trim,
            )
            for i in range(bays)
        ]
    b.wall(p, q, y0 - 0.6, y1, wall, ops)
    d = (A3(q) - p) / L
    n = np.array([-d[1], d[0]])
    yaw = deg(math.atan2(-d[1], d[0]))
    b.sweep(
        [(p[0], y0 + g - 0.35, p[1]), (q[0], y0 + g - 0.35, q[1])],
        [(-0.02, -0.3), (0.18, -0.3), (0.18, 0.2), (0.36, 0.3), (0.36, 0.42), (-0.02, 0.5)],
        trim,
        crease=20,
    )
    b.sweep(
        [(p[0], y1 - 0.9, p[1]), (q[0], y1 - 0.9, q[1])],
        [(-0.02, -0.3), (0.12, -0.3), (0.2, 0.1), (0.55, 0.35), (0.6, 0.6), (-0.02, 0.75)],
        trim,
        crease=20,
    )
    m = b.capture(lambda: b.box((-0.11, -0.55, 0), (0.11, 0.1, 0.42), trim, faces='xXyZ'))
    for i in range(bays * 3 + 1):
        c = A3(p) + d * min(max(L * i / (bays * 3), 0.15), L - 0.15)
        b.paste(m, c[0], y1 - 0.75, c[1], yaw=yaw)


def heritage(lod):
    red, buffb, dark, sand = (
        fin('brick_red', '#7d4030', streaks=0.25),
        fin('brick_buff', '#a58b62', streaks=0.25),
        fin('brick_dark', '#5d3a30', streaks=0.25),
        fin('limestone', '#a3937a', block=(1.2, 0.5), joint=0.008, streaks=0.4),
    )
    cream = fin('stucco', '#c0b59c', streaks=0.3)
    tin = fin('metal_panel', '#5b6a5c', rough=0.6, detail=0.4)
    X = 177.0
    rows = [
        (592.9, 600.4, 18.3, buffb, cream, 2, 3, True),
        (600.4, 609.5, 22.8, red, cream, 3, 3, True),
        (609.5, 619.2, 22.2, sand, sand, 3, 4, False),
        (619.2, 630.9, 24.7, red, sand, 4, 4, True),
        (630.9, 643.1, 20.4, cream, cream, 3, 5, False),
        (643.1, 655.6, 19.0, dark, sand, 3, 4, True),
        (655.6, 667.9, 20.4, buffb, tin, 3, 4, False),
    ]
    for z0, z1, y1, w, t, f, n, a in rows:
        front((X, z1), (X, z0), 5.5, y1, w, t, f, n, a, lod)
        b.cap(rect(161.5, z0, X, z1), y1 - 0.5, roof)
        [b.box((161.5, 5, z - 0.02), (X - 0.02, y1, z + 0.02), w, faces=k) for z, k in ((z0, 'z'), (z1, 'Z'))]
    for x0, x1, y1, w, t, f, n, a in (
        (127.5, 144.5, 22.8, red, sand, 3, 6, False),
        (144.5, 160.7, 22.8, sand, sand, 3, 5, True),
        (160.7, X, 18.3, buffb, cream, 2, 5, True),
    ):
        front((x1, 592.9), (x0, 592.9), 6.0, y1, w, t, f, n, a, lod)
        b.cap(rect(x0, 592.9, x1, 600.4), y1 - 0.5, roof)
    b.prism([(127.6, 600.4), (161.6, 600.4), (161.6, 632.4), (127.7, 632.8)], 5.5, 24.7, red, top=roof)
    b.prism(
        rect(127.8, 632.8, 161.8, 668.0),
        5.5,
        23.4,
        windows(red, grid=(4, 6), win=(3.0, 4.0), sill=1, room=1, lamp='#ffc98a'),
        top=roof,
    )
    sky = glazing(
        glass='#a5bcbc',
        reflect=0.25,
        grid=(1.6, 1.6),
        frame='#dfe2e2',
        frame_w=0.06,
        room=4,
        lamp='#ffcf96',
        lamp_nits=0.12,
    )
    for i in range(3):  # the three glass waves over the square
        z0 = 633.2 + 11.6 * i
        P = [(z0, 23.4), (z0 + 0.9, 24.6), (z0 + 4.5, 25.0), (z0 + 9.0, 24.2), (z0 + 10.6, 24.8), (z0 + 11.5, 23.4)]
        b.loft([[(x, y, z) for z, y in P[::-1]] for x in (127.9, 161.7)], sky, wrap=False, crease=20)
    b.prism(
        [(117.6, 667.6), (128, 667.4), (146.8, 668.0), (148.6, 682.8), (142.8, 682.8), (142.8, 688.4), (121.8, 688.6)],
        5,
        18.9,
        pod(grid=(2.9, 4.2)),
        top=roof,
    )
    b.prism(
        [(146.8, 668), (157.4, 668), (157.4, 689.2), (151.0, 689.2), (151.0, 683.9), (148.7, 683.9)],
        5,
        18.3,
        pod(grid=(2.9, 4.2)),
        top=roof,
    )
    b.prism(rect(66.6, 652.0, 128, 668), 5, 18.8, pod(grid=(2.9, 4.2)), top=roof)


for lod in (0, 1):
    k = lambda r: dict(refine=r if lod == 0 else False)
    with b.part('towers', lod, **k(9.0)):
        ring_steps(TD, lod, 3, 157.9 - 32 * F)
        mast(lod)
        bay_wellington(lod)
    with b.part('podium', lod, **k(3.0)):
        podium(lod)
        heritage(lod)
    with b.part('galleria', lod, **k(4.0)):
        galleria(lod)
with b.part('letters', 0, bake=False, refine=False):
    mast_letters()
with b.part('letters', 1, bake=False, refine=False):
    mast_letters()
with b.part('gallglass', 0, surface='landmark_clear', refine=False):
    galleria_glass()
b.spark((CX, 267.6, CZ), 'beacon', 0.3, blink=0.67)
for x in (-3.72, 3.72):
    b.spark((CX + x, 254.4, CZ + x), 'beacon', 0.2)
for x in [5.4] + FEET:
    for s in (-1, 1):
        b.flood((x, floor(x) + 0.8, ZC + s * 5.9), (0, 1, -s * 0.16), 5200, reach=30, inner=20, outer=50)
for x in np.arange(10.0, 128.0, 9.4):
    b.flood((x, 23.6, ZC), (0, -1, 0), 15000, reach=26, inner=18, outer=42)  # light on the floor and the trunks
for y0, t, n in (
    (194.5, 21.2, 16),
    (206.6, 17.7, 16),
    (218.8, 14.3, 12),
):  # wash lights on the ledges of the crown, and four for the mast
    for k in range(n):
        c, s = math.cos(2 * math.pi * (k + 0.5) / n), math.sin(2 * math.pi * (k + 0.5) / n)
        b.flood(
            (CX + c * (t + 1.4), y0 + 0.5, CZ + s * (t + 1.4)),
            (-0.3 * c, 1, -0.3 * s),
            2600,
            reach=20,
            inner=25,
            outer=65,
        )
for c, s in ((1, 1), (-1, 1), (-1, -1), (1, -1)):
    b.flood((CX + c * 5.5, 231.6, CZ + s * 5.5), (-0.22 * c, 1, -0.22 * s), 9000, reach=40, inner=12, outer=30)
b.solid(BODY, 157.9, plain)
b.solid(T3, 194, plain)
b.solid(star(17.7, 12.6, 5.2), 218, plain)
b.solid(W1, 173.2, plain)
b.solid(W2, 197.9, plain)
b.solid([(9.7, 598.2), (66, 598), (66, 633.4), (10, 634)], 22.8, plain)
b.solid([(10.1, 649), (65.5, 648.8), (65.6, 680), (10.2, 680.4)], 30, plain)
for x0, x1 in ((7.5, 19.3), (53.2, 65)):
    b.solid(rect(x0, 709.6, x1, 721.4), 30, plain)
b.solid(
    [
        (66.6, 652),
        (128, 652),
        (128, 593.2),
        (176.8, 593.2),
        (176.8, 667.8),
        (157.4, 668),
        (157.4, 689),
        (121.8, 688.6),
        (117.6, 668),
        (66.6, 668),
    ],
    19,
    fin('brick_red', '#7d5a48'),
)
b.collide(
    [
        (9.7, 598.2),
        (58.2, 597.8),
        (58.3, 594),
        (177, 592.9),
        (177, 668),
        (157.4, 668),
        (157.4, 689.2),
        (142.8, 688.4),
        (121.8, 688.6),
        (117.6, 668),
        (66.6, 668),
        (66.6, 680.3),
        (62.0, 680.4),
        (62, 709.6),
        (65, 709.6),
        (65, 721.4),
        (53.2, 721.4),
        (53.2, 717),
        (19.3, 717),
        (19.3, 721.4),
        (7.5, 721.4),
        (7.5, 709.6),
        (10.3, 709.6),
        (10.3, 680.4),
        (10.1, 649),
        (12.4, 648.5),
        (12.4, 634),
        (10, 634),
    ],
    3,
    30,
)
for x, z in (
    (5.4, 594.9),
    (19.6, 594.8),
    (34.2, 594.6),
    (48.8, 594.5),
    (5.5, 608.2),
    (5.6, 620.2),
    (5.7, 633.4),
    (6.2, 649.2),
    (6.3, 664.6),
    (6.4, 680.0),
    (6.4, 708.5),
    (6.4, 722.5),
    (20.4, 722.5),
    (52.1, 722.5),
    (66.1, 722.5),
    (66.1, 708.5),
    (5.4, 634.8),
    (5.4, 647.9),
):
    b.collide(rect(x - 0.6, z - 0.6, x + 0.6, z + 0.6), 4, 12)
b.save()
