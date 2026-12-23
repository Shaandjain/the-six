"""Scotia Plaza (1988): 275 m of red granite with stepped corners and a V cut out of the crown on the Bay and Yonge sides, brown steel porches on King and Adelaide, and the limestone Bank of Nova Scotia tower of 1951 at King and Bay.
World coordinates; outlines and levels from the City massing (50G_NORTH_3, 2568 and 3504, shared with neighbours, so only footprints are replaced)."""

import os, sys

sys.path[:0] = [os.path.join(os.path.dirname(__file__), '..'), os.path.dirname(__file__)]
from common import *
from towers import *

b = Landmark(
    'scotia_plaza',
    'Scotia Plaza',
    osm=[141694075, 366234303, 43417401, 366568729, 366570218],
    footprints=[
        [(47.2, 298.2), (92.8, 298.2), (92.8, 329.1), (85.9, 329.1), (86.1, 416.2), (47.2, 416.2)],
        [(-4.8, 348.7), (47.2, 348.7), (47.2, 420.4), (-4.8, 420.4)],
    ],
    near=420,
    ao=7,
    ground=8.8,
)
b.channel('letter', '#ff2413', nits=30)
b.channel('beacon', '#ff2a12', nits=9000, on='night')
b.channel('soffit', '#ffdca8', nits=220, on='windows')
b.channel('warm', '#ffc98a', on='street')

F, P, TOP = 4.0, 3.06, 284.0  # floors stand on multiples of 4 m
red = fin(
    'granite',
    '#783b2e',
    block=(P, 2.0),
    joint=0.012,
    joint_dark=0.35,
    rough=0.5,
    sheen=0.05,
    tone=0.1,
    hue=0.5,
    streaks=0.08,
    macro=0.12,
    macro_size=14.0,
)
plain = red(block=(0, 0))
wk = dict(
    reveal=0.28,
    frame='#3a241c',
    frame_w=0.05,
    mull_w=0.045,
    glass='#5f564b',
    reflect=0.27,
    wobble=0.3,
    room=1,
    room_bays=3,
    room_depth=9,
    lit=1.0,
    lamp='#ffdfae',
    lamp_nits=1.0,
    blinds=0.3,
)
one = windows(red, grid=(P, F), win=(1.95, 2.6), sill=0.72, **wk)
two = windows(red, grid=(P, 2 * F), win=(1.95, 6.6), sill=0.72, mull=(1, 3), **wk)
curtain = glazing(
    glass='#3a2a25',
    reflect=0.17,
    grid=(1.5, 2.0),
    frame='#7b4632',
    frame_w=0.045,
    mull_w=0.09,
    wobble=0.3,
    room=1,
    room_bays=4,
    room_depth=9,
    lit=1.0,
    lamp='#ffdfae',
    lamp_nits=0.9,
    blinds=0.1,
)
roof = fin('roof_gravel', '#8f857b')
dark = fin('metal_dark', '#2b2320', rib=0.25, rib_shape=1, rib_axis=1, rib_slope=0.9)
SE = [
    (82.0, 371.4),
    (82.0, 375.5),
    (78.1, 375.5),
    (78.1, 379.6),
    (74.2, 379.6),
    (74.2, 383.5),
    (70.2, 383.5),
    (70.2, 387.5),
    (66.2, 387.5),
    (66.2, 391.7),
    (62.1, 391.7),
    (62.1, 395.5),
    (52.3, 395.5),
    (52.3, 391.7),
    (47.8, 391.7),
]
NW = [
    (47.8, 342.8),
    (51.8, 342.8),
    (51.8, 338.8),
    (55.8, 338.8),
    (55.8, 334.7),
    (59.7, 334.7),
    (59.7, 330.7),
    (63.7, 330.7),
    (63.7, 326.6),
    (67.7, 326.6),
    (67.7, 322.6),
    (71.7, 322.6),
    (71.7, 318.5),
    (81.6, 318.5),
    (81.6, 322.5),
    (85.7, 322.5),
]
STEP = [TOP, TOP, 276, 268, 260, 252, 244, 236]
STEP += STEP[::-1]
DOUBLE = [{i - 1, i} | {15 - i, 16 - i} for i in range(1, 7)] + [
    {6, 7, 8, 9},
    {7, 8},
]  # two-storey windows follow the V: one set of bays per pair of floors, from the top


def quad(p, q, y0, y1, f, n=1, v0=0.0):
    b.quad(
        (p[0], y0, p[1]),
        (q[0], y0, q[1]),
        (q[0], y1, q[1]),
        (p[0], y1, p[1]),
        f,
        uv=[(0, y0 + v0), (n * f.st['grid'][0], y0 + v0), (n * f.st['grid'][0], y1 + v0), (0, y1 + v0)],
    )


def broad(p, q, back, lod):
    """The two wide faces. p to q is left to right seen from outside; back = inward shift of the glass inside the V."""
    p, q = A3(p), A3(q)
    at = lambda k: p + (q - p) * k / 16
    n = A3(back)
    if lod:
        for i, y in enumerate(STEP):
            quad(at(i), at(i + 1), 220, y, one)
        quad(p, q, 8, 220, one, 16)
    else:
        quad(p, q, 8, 220, one, 16)
        for i, y in enumerate(STEP):
            for k in range(8):
                y0 = 276 - 8 * k
                if y0 + 8 <= y:
                    quad(
                        at(i), at(i + 1), y0, y0 + 8, two if i in DOUBLE[k] else one, 1, 4.0 if i in DOUBLE[k] else 0.0
                    )
    a, c = at(2) + n, at(14) + n
    U = 24 * 1.5
    b.quad(
        (a[0], 236, a[1]),
        (c[0], 236, c[1]),
        (c[0], TOP, c[1]),
        (a[0], TOP, a[1]),
        curtain,
        uv=[(0, 236), (U, 236), (U, TOP), (0, TOP)],
    )
    for i in range(1, 15):
        y0, y1 = sorted((STEP[i], STEP[i + 1]))
        e = at(i + 1)
        if y1 > y0:
            quad(e, e + n, y0, y1, two, 1, 4.0) if STEP[i] > STEP[i + 1] else quad(e + n, e, y0, y1, two, 1, 4.0)
        if STEP[i] < TOP:
            b.quad(
                (at(i)[0], STEP[i], at(i)[1]),
                (at(i + 1)[0], STEP[i], at(i + 1)[1]),
                (*(at(i + 1) + n)[:1], STEP[i], (at(i + 1) + n)[1]),
                (*(at(i) + n)[:1], STEP[i], (at(i) + n)[1]),
                plain,
            )


def tower(lod):
    broad((47.8, 342.8), (47.8, 391.7), (4.1, 0), lod)
    broad((85.7, 371.4), (85.7, 322.5), (-3.7, 0), lod)
    for path in (
        [
            (47.8, 391.7),
            (52.3, 391.7),
            (52.3, 395.5),
            (62.1, 395.5),
            (62.1, 391.7),
            (66.2, 391.7),
            (66.2, 387.5),
            (70.2, 387.5),
            (70.2, 383.5),
            (74.2, 383.5),
            (74.2, 379.6),
            (78.1, 379.6),
            (78.1, 375.5),
            (82, 375.5),
            (82, 371.4),
            (85.7, 371.4),
        ],
        [
            (85.7, 322.5),
            (81.6, 322.5),
            (81.6, 318.5),
            (71.7, 318.5),
            (71.7, 322.6),
            (67.7, 322.6),
            (67.7, 326.6),
            (63.7, 326.6),
            (63.7, 330.7),
            (59.7, 330.7),
            (59.7, 334.7),
            (55.8, 334.7),
            (55.8, 338.8),
            (51.8, 338.8),
            (51.8, 342.8),
            (47.8, 342.8),
        ],
    ):
        for p, q in zip(path, path[1:]):
            wide = math.dist(p, q) > 6
            n = 3 if wide else 1
            if lod:
                quad(p, q, 8, 276, one, n)
                quad(p, q, 276, TOP, red(grid=(P, 8.0)) if wide else two, n, 4.0)
                continue
            quad(p, q, 8, 268, one, n)
            quad(p, q, 268, 276, two if wide else one, n, 4.0 if wide else 0.0)
            quad(p, q, 276, TOP, red(grid=(P, 8.0)) if wide else two, n, 4.0)
    # roof: the outline without the two V cuts
    R = [
        (51.9, 349.0),
        (47.8, 349.0),
        *NW,
        (85.7, 328.6),
        (82.0, 328.6),
        (82.0, 365.3),
        (85.7, 365.3),
        (85.7, 371.4),
        *SE,
        (47.8, 385.6),
        (51.9, 385.6),
    ]
    if lod:
        b.cap(Polygon(R), TOP, roof)
    else:
        flat_roof(b, R, TOP, roof, plain, h=1.4, t=0.45)
    b.box((61, TOP - 1.4, 341), (73, 287.4, 369.5), dark, faces='xXzZY', top=roof)
    b.box((56.3, TOP - 1.4, 379.6), (64, 286.6, 383.5), plain, faces='xXzZY', top=roof)
    if lod:
        return
    b.box((62.8, 287.4, 354.7), (66.6, 289.2, 358.9), dark, faces='xXzZY')
    rig = fin('metal_panel', '#a86a4c')
    b.box((55, TOP - 1.4, 372.4), (58.4, 288.2, 375.4), rig, faces='xXzZY')
    b.tube([(56.7, 288, 373.9), (68, 289.3, 389.5)], 0.28, rig, seg=6, caps=True)
    b.tube([(56.7, 290.4, 373.9), (68, 289.5, 389.5)], 0.09, rig, seg=4)
    b.tube([(56.7, 288, 373.9), (56.7, 290.6, 373.9)], 0.16, rig, seg=5)
    for x, y, z, k in (
        (57.2, 280, 395.5, 0),
        (76.65, 280, 318.5, 180),
    ):  # a plain capital in place of the bank's emblem
        with b.at(x, y - 3.0, z, yaw=k):
            b.text('S', sign('letter', '#c0261c'), size=6.0, depth=0.35, font='LibreFranklin', weight=700)


# ------------------------------------------------------------------------------------------------ porches and
# six-storey wings
steel = fin('metal_panel', '#5b3f37', rough=0.5, streaks=0.15, detail=0.4)
wing = windows(red(block=(P, 1.8)), grid=(P, 3.6), win=(2.1, 2.2), sill=0.7, **wk)
lane = steel(rib=0.6, rib_shape=1, rib_slope=0.5)
hall = glazing(
    glass='#9fb0ac',
    reflect=0.2,
    grid=(1.6, 2.4),
    frame='#5b3f37',
    frame_w=0.06,
    mull_w=0.07,
    room=3,
    storey=21.9,
    ceiling=1,
    room_depth=14,
    lit=1.0,
    lamp='#ffdcab',
    lamp_nits=0.55,
    wobble=0.35,
)
box_glass = hall(glass='#7fb0b8', reflect=0.3, room=4, lamp_nits=0.12)


def porch(x0, x1, zf, zb, y0, y1, lod, stair, s):
    """Steel porch on the street line zf with a glass hall at zb behind it. s = +1 opens to the south, -1 to the north. stair = (x0, x1) of the glazed stair at one end."""
    zi = zf - s * 11.5
    top, low = y1 - 0.35, y1 - 4.6
    lo, hi = min(zf, zb), max(zf, zb)
    T = lambda *pts: [(p if s > 0 else p) for p in pts]
    W = [(x0, zi), (x1, zi)] if s > 0 else [(x1, zi), (x0, zi)]
    skin(b, W, y0, y1 - 0.4, hall, closed=False, v0=y0)
    b.box((x0, y1 - 0.4, min(zi, zb)), (x1, y1, max(zi, zb)), steel, top=roof)
    a, c = stair
    z0, z1 = min(zi, zf - s * 0.4), max(zi, zf - s * 0.4)
    b.prism(rect(a + 0.3, z0, c - 0.3, z1), y0, y1 - 0.5, box_glass)
    b.box((a, y1 - 0.5, min(zi, zf)), (c, y1, max(zi, zf)), steel, top=roof)
    if lod:
        b.box((x0, low, zf - s * 0.4), (x1, low + 0.5, zf), steel)
        b.box((x0, y1 - 0.7, zf - s * 0.4), (x1, y1, zf), steel)
        return
    for y in (low, top):
        b.box((x0, y - 0.35, min(zf, zf - s * 0.6)), (x1, y + 0.35, max(zf, zf - s * 0.6)), steel)
    n = round((x1 - x0) / 4.1)
    X = np.linspace(x0 + 0.3, x1 - 0.3, n + 1)
    for i, x in enumerate(X):
        b.box(
            (x - 0.22, low, min(zf - s * 0.05, zf - s * 0.5)),
            (x + 0.22, top, max(zf - s * 0.05, zf - s * 0.5)),
            steel,
            faces='xXzZ',
        )
        for y in (low, top):
            b.box(
                (x - 0.2, y - 0.28, min(zi, zf - s * 0.6)),
                (x + 0.2, y + 0.22, max(zi, zf - s * 0.6)),
                steel,
                faces='xXyY',
            )
        for k in range(1, 3):
            z = zf - s * 3.85 * k
            b.box((x - 0.15, low, z - 0.15), (x + 0.15, top, z + 0.15), steel, faces='xXzZ')
    for k in range(1, 3):
        for y in (low, top):
            z = zf - s * 3.85 * k
            b.box((x0, y - 0.25, z - 0.16), (x1, y + 0.18, z + 0.16), steel, faces='zZyY')
    free = x1 if a < (x0 + x1) / 2 else x0
    for x in {a + 0.3, c - 0.3, free - 0.3 if free == x1 else free + 0.3}:
        b.box((x - 0.35, y0, min(zf, zf - s * 0.7)), (x + 0.35, top, max(zf, zf - s * 0.7)), steel, faces='xXzZ')
    for y in (y0 + 5.0, y0 + 9.6, y0 + 14.2):
        b.box((a, y - 0.25, min(zf + s * 0.02, zf - s * 0.4)), (c, y + 0.25, max(zf + s * 0.02, zf - s * 0.4)), steel)
    for k in range(5):
        x = x0 + 1.5 + (x1 - x0 - 3) * k / 4
        b.tube([(x, top + 0.3, zf - s * 0.3), (x, top + 1.35, zf - s * 0.3)], 0.03, steel, seg=4)
    b.box((x0, top + 1.33, zf - s * 0.33), (x1, top + 1.38, zf - s * 0.27), steel)
    b.box((x0, top + 0.85, zf - s * 0.32), (x1, top + 0.88, zf - s * 0.28), steel)
    for i in range(n):
        x = (X[i] + X[i + 1]) / 2
        b.box(
            (x - 0.2, low - 0.36, zf - s * 5.9),
            (x + 0.2, low - 0.3, zf - s * 5.5),
            sign('soffit', '#d8d4c8'),
            faces='yxXzZ',
        )


def wings(lod):
    b.prism([(47.2, 299), (51.4, 299), (51.4, 339.6), (47.8, 342.8), (47.2, 342.8)], 8, 30.2, lane, top=roof)
    b.prism(
        [
            (47.8, 330.6),
            (59.7, 330.7),
            (59.7, 334.7),
            (55.8, 334.7),
            (55.8, 338.8),
            (51.8, 338.8),
            (51.8, 342.8),
            (47.8, 342.8),
        ],
        8,
        30.2,
        wing,
        top=roof,
    )
    b.prism(
        [
            (66.2, 389),
            (66.2, 387.5),
            (70.2, 387.5),
            (70.2, 383.5),
            (74.2, 383.5),
            (74.2, 379.6),
            (78.1, 379.6),
            (78.1, 375.5),
            (82, 375.5),
            (82, 371.4),
            (86, 371.4),
            (86, 407.8),
            (82.2, 407.8),
            (82.2, 404),
        ],
        8,
        30.2,
        wing,
        top=roof,
    )
    porch(48.4, 82.2, 415.9, 395.5, 8.4, 30.6, lod, (48.4, 53.6), 1)
    porch(47.2, 92.7, 298.4, 318.5, 9.4, 30.2, lod, (47.2, 52.4), -1)


# ------------------------------------------------------------------------------------------------ Bank of Nova Scotia
buff = fin('limestone', '#a3998a', block=(1.3, 0.62), joint=0.007, joint_dark=0.25, tone=0.07, streaks=0.35, grime=0.45)
smooth = buff(block=(0, 0))
green = fin('copper', '#46544a', rough=0.6)
plinth = fin('granite', '#4a4642', rough=0.35, block=(1.3, 1.2))
deck = fin('roof_gravel', '#aaa294')
bw = dict(
    reveal=0.14,
    frame='#d6d2c6',
    frame_w=0.05,
    mull=(1, 2),
    mull_w=0.05,
    glass='#66747c',
    reflect=0.24,
    wobble=0.5,
    room=1,
    room_bays=2,
    room_depth=6,
    lit=1.0,
    lamp='#ffdca4',
    lamp_nits=1.0,
    blinds=0.4,
)
FL = 3.62
strip = windows(
    fin('limestone', '#71675a', block=(1.5, FL / 2), joint=0.05, joint_dark=0.5, streaks=0.2),
    grid=(1.5, FL),
    win=(1.26, 1.9),
    sill=1.1,
    **bw,
)
small = windows(buff, grid=(3.4, FL), win=(1.26, 1.85), sill=1.1, **bw)
bronze = glazing(
    glass='#55585a',
    reflect=0.24,
    grid=(1.15, 1.7),
    frame='#3d3222',
    frame_w=0.05,
    mull_w=0.07,
    room=3,
    storey=11.4,
    ceiling=1,
    room_depth=14,
    lit=1.0,
    lamp='#ffd79c',
    lamp_nits=0.7,
)
relief = group_mode(18, smooth, grid=(3.4, 3.2), flags=4, joint_depth=0.6)


def slots(p, q, y0, y1, xs, w, lod, depth=0.34, head=0.0):
    """Wall with full-height window strips between stone piers. xs = left edges in wall metres, head = height of the dark opening that ends each strip."""
    y0 = float(y0)
    if lod:
        skin(b, [p, q], y0, y1, small, closed=False)
        return
    ops = [
        Opening(x, y0 + 0.3, w, y1 - y0 - 0.3 - 0.9 - (head + 0.5 if head else 0), depth=depth, glass=strip) for x in xs
    ]
    ops += (
        [Opening(x, y1 - 0.9 - head, w, head, depth=1.1, glass=fin('limestone', '#5b5348', streaks=0.0)) for x in xs]
        if head
        else []
    )
    b.wall(p, q, y0, y1, buff, ops)


def ledge(poly, y, k=1.0):
    b.cornice(
        poly,
        y,
        [
            (-0.02, -0.45 * k),
            (0.12 * k, -0.4 * k),
            (0.2 * k, -0.12 * k),
            (0.26 * k, -0.1 * k),
            (0.26 * k, 0),
            (-0.02, 0.03),
        ],
        green,
    )


def bank(lod):
    Y0, Y1 = 8.4, 29.8
    # shaft with its two set-back corner blocks per street
    west = lambda x, a, c: ((x, a), (x, c))
    S = 77.1
    TOPS = (99.1, 102.9, 107.3)
    slots(
        (3.4, 369.8), (3.4, 401.7), Y1, 99.1, [1.25 + 3.5 * i for i in range(9)], 1.5, lod, head=6.4
    )  # middle of the Bay Street side
    slots(
        (8.2, 420.2), (33.4, 420.2), Y1, 99.1, [1.1 + 3.58 * i for i in range(7)], 1.5, lod, head=6.4
    )  # middle of the King Street side
    for (p, q), n in ((((-0.7, 352.4), (-0.7, 369.8)), 4), (((-0.3, 401.7), (-0.3, 419.2)), 4)):
        slots(p, q, Y1, S, [2.3 + 3.75 * i for i in range(n)], 1.5, lod)
    for p, q in (((-0.3, 419.2), (4.0, 419.2)), ((36.6, 418.9), (40.8, 418.9))):
        slots(p, q, Y1, S, [1.4], 1.5, lod)
    for x0, z0, x1, z1 in (
        (-0.7, 352.4, 3.4, 369.8),
        (-0.3, 401.7, 4.0, 419.2),
        (36.6, 401.4, 40.8, 418.9),
        (22.9, 352.3, 27.1, 369.6),
    ):
        R = rect(x0, z0, x1, z1)
        b.cap(Polygon(R), S, deck)
        for p, q in sides(R):
            if (p[0] == q[0] == x0 and x0 < 0) or (p[1] == q[1] == z1 and z1 > 415):
                continue
            skin(b, [p, q], Y1, S, small, closed=False)
        if not lod:
            ledge(R, S + 0.1)
    body = [
        (3.4, 352.6),
        (23.9, 352.6),
        (23.9, 401.8),
        (37.1, 401.8),
        (37.1, 419.0),
        (33.4, 419.0),
        (33.4, 420.2),
        (8.2, 420.2),
        (8.2, 419.0),
        (3.4, 419.0),
    ]
    for p, q in sides(body):
        if p[0] == q[0] == 3.4:
            skin(b, [(3.4, 352.6), (3.4, 369.8)], Y1, 99.1, small, closed=False)
            skin(b, [(3.4, 401.7), (3.4, 419.0)], Y1, 99.1, small, closed=False)
        elif p[1] == q[1] == 420.2:
            continue
        else:
            skin(b, [p, q], Y1, 99.1, small, closed=False)
    prev = body
    for y0, y1, d in ((99.1, 102.9, 1.2), (102.9, 107.3, 1.3)):
        R = offset(prev, -d)
        b.cap(Polygon(prev, [R]), y0, deck)
        skin(b, R, y0, y1, small(grid=(3.4, y1 - y0), sill=1.2))
        prev = R
        if not lod:
            ledge(body if y0 == 99.1 else offset(body, -1.2), y0 + 0.1)
    if lod:
        b.cap(Polygon(prev), 107.3, deck)
    else:
        ledge(prev, 107.4)
        flat_roof(b, prev, 107.3, deck, smooth, h=1.0, t=0.4)
    b.box((9, 106.3, 357.8), (18.6, 112.5, 369.4), dark, top=roof)
    b.box((13.1, 106.3, 402.4), (17.9, 110, 408.7), dark, top=roof)
    if not lod:
        b.box((17.9, 106.3, 405.1), (27.1, 109.4, 411.2), dark, top=roof)
        b.tube([(29, 106.3, 412), (29, 122, 412)], 0.09, fin('metal_panel', '#d8d8d4'), seg=6)
    for x0, z0, x1, z1, y in (
        (23.5, 369.7, 27.3, 401.5, 58.3),
        (27.0, 348.7, 47.8, 355.3, 31.2),
        (27.1, 355.3, 47.8, 361.2, 39.1),
        (27.2, 361.2, 47.8, 367.3, 46.4),
        (27.3, 367.3, 47.8, 401.4, 55.2),
    ):
        b.prism(rect(x0, z0, x1, z1), 8.4, y, small, top=deck)
    # banking base
    base = [
        (-4.2, 351.8),
        (-4.2, 348.7),
        (27.0, 348.7),
        (27.0, 401.4),
        (47.6, 401.4),
        (47.6, 404),
        (40.9, 404),
        (40.9, 419.6),
        (33.2, 419.6),
        (33.2, 420.2),
        (7.4, 420.2),
        (7.4, 419.6),
        (-4.3, 419.6),
        (-4.3, 401.2),
        (-3.8, 401.2),
        (-3.8, 370.3),
        (-4.7, 370.3),
        (-4.7, 351.8),
    ]
    b.cap(Polygon(ring(base)).difference(Polygon(body)), Y1, deck)
    tall = lambda x, w=3.3: [
        Opening(x, 11.4, w, 10.2, depth=0.7, glass=bronze, reveal=smooth, floor=11.2),
        Opening(x, 23.2, w, 3.2, depth=0.12, glass=relief),
    ]
    for p, q in sides(base):
        L = math.dist(p, q)
        w = p[0] == q[0] and p[0] < 0
        s_ = p[1] == q[1] and p[1] > 419
        if lod:
            skin(
                b,
                [p, q],
                Y0,
                Y1,
                buff(
                    kind='windows',
                    grid=(5.5, 21.4),
                    win=(3.3, 10.2),
                    sill=3.0,
                    reveal=0.4,
                    glass='#55585a',
                    room=3,
                    storey=0,
                    lit=1.0,
                    lamp='#ffd79c',
                    lamp_nits=0.7,
                    mull=(3, 6),
                )
                if (w or s_) and L > 6
                else buff,
                closed=False,
            )
            continue
        ops = []
        if w and L > 25:
            ops = sum((tall(1.5 + 5.03 * i) for i in range(6)), [])
        elif w and L > 15 and p[1] < 360:
            ops = [
                Opening(5.4, 8.9, 5.6, 11.0, depth=3.2, glass=bronze, reveal=buff, floor=8.8),
                Opening(
                    14.0,
                    13.8,
                    1.5,
                    3.1,
                    depth=0.3,
                    glass=strip(grid=(1.5, 3.1), sill=0.05, win=(1.4, 3.0), mull=(1, 2)),
                    sill=smooth,
                ),
                Opening(
                    2.0,
                    13.8,
                    1.5,
                    3.1,
                    depth=0.3,
                    glass=strip(grid=(1.5, 3.1), sill=0.05, win=(1.4, 3.0), mull=(1, 2)),
                    sill=smooth,
                ),
            ]
        elif w and L > 15:
            ops = [
                Opening(
                    x,
                    13.8,
                    1.5,
                    3.1,
                    depth=0.3,
                    glass=strip(grid=(1.5, 3.1), sill=0.05, win=(1.4, 3.0), mull=(1, 2)),
                    sill=smooth,
                )
                for x in (4.0, 8.5, 13.0)
            ]
        elif s_ and L > 20:
            ops = (
                tall(1.2)
                + tall(5.9)
                + [
                    Opening(10.6, 8.9, 4.6, 12.7, depth=3.2, glass=bronze(storey=13.4), reveal=buff, floor=8.8),
                    Opening(10.6, 23.2, 4.6, 3.2, depth=0.12, glass=relief),
                ]
                + tall(16.6)
                + tall(21.3)
            )
        elif s_:
            ops = [
                Opening(
                    L / 2 - 0.75,
                    13.8,
                    1.5,
                    3.1,
                    depth=0.3,
                    glass=strip(grid=(1.5, 3.1), sill=0.05, win=(1.4, 3.0), mull=(1, 2)),
                    sill=smooth,
                )
            ]
        b.wall(p, q, Y0, Y1, buff, ops)
        if ops and not lod:
            d = unit(A3(q) - p)
            n = np.array([-d[1], d[0]])
            e = A3(p) + n * 0.12
            hole = [(o.x, o.x + o.w) for o in ops if o.y < 10]
            xs = [0] + sum(([a, c] for a, c in hole), []) + [L]
            for a, c in zip(xs[::2], xs[1::2]):
                u, v = A3(p) + d * a, A3(p) + d * c
                b.poly(
                    [
                        (*(u + n * 0.12)[:1], Y0, (u + n * 0.12)[1]),
                        (*(v + n * 0.12)[:1], Y0, (v + n * 0.12)[1]),
                        (*(v + n * 0.12)[:1], 9.7, (v + n * 0.12)[1]),
                        (*(u + n * 0.12)[:1], 9.7, (u + n * 0.12)[1]),
                    ],
                    plinth,
                )
                b.poly(
                    [
                        (*(u + n * 0.12)[:1], 9.7, (u + n * 0.12)[1]),
                        (*(v + n * 0.12)[:1], 9.7, (v + n * 0.12)[1]),
                        (*v[:1], 9.75, v[1]),
                        (*u[:1], 9.75, u[1]),
                    ],
                    plinth,
                )
    if lod:
        return
    b.cornice(base, 28.7, [(-0.02, -0.25), (0.16, -0.2), (0.22, 0), (0.3, 0.06), (0.3, 0.3), (-0.02, 0.34)], smooth)
    R = ring(offset(base, -0.4))
    rail = fin('metal_dark', '#26221d')
    for y in (30.5, 30.85):
        b.sweep(
            np.c_[R[:, 0], np.full(len(R), y), R[:, 1]],
            [(-0.025, -0.025), (0.025, -0.025), (0.025, 0.025), (-0.025, 0.025)],
            rail,
            closed=True,
            crease=10,
        )
    ink = fin('metal_dark', '#2c2720', rough=0.45, streaks=0.0)
    for x, y, z, k, s in ((-4.7, 26.0, 361.0, -90, 0.95), (20.3, 27.25, 420.2, 0, 0.85)):
        with b.at(x, y, z, yaw=k):
            b.text('THE BANK OF NOVA SCOTIA', ink, size=s, depth=0.05, font='Cinzel', weight=600, tracking=0.06)
    for z in (354.2, 366.8):
        lamp(-4.95, 16.5, z)
    for x in (17.2, 23.4):
        lamp(x, 17.2, 420.45)


def lamp(x, y, z):
    b.box((x - 0.18, y - 0.8, z - 0.18), (x + 0.18, y + 0.8, z + 0.18), sign('soffit', '#e6dcc2'))
    m = fin('metal_dark', '#4a3b22')
    b.box((x - 0.24, y + 0.8, z - 0.24), (x + 0.24, y + 1.05, z + 0.24), m)
    b.box((x - 0.24, y - 1.05, z - 0.24), (x + 0.24, y - 0.8, z + 0.24), m)


for lod in (0, 1):
    with b.part('tower', lod, refine=6.0 if lod == 0 else False):
        tower(lod)
    with b.part('low', lod, refine=2.5 if lod == 0 else False):
        wings(lod)
    with b.part('bank', lod, refine=2.5 if lod == 0 else False):
        bank(lod)
b.spark((62, 290.2, 341.2), 'beacon', 0.25, blink=0.6)
b.spark((64.7, 289.5, 356.8), 'beacon', 0.2)
for z in (373, 378, 383.1, 388.1, 393.2, 398.2):
    b.flood((-5.6, 9.2, z), (0.18, 1, 0), 9000, reach=26, inner=25, outer=55)
for x in (13.8, 18.4, 23.5, 28.2):
    b.flood((x, 9.2, 421.6), (0, 1, -0.18), 9000, reach=26, inner=25, outer=55)
OUT_ = [(47.8, 342.8), *NW[1:], (85.7, 371.4), *SE]
b.solid(OUT_, 236, plain)
b.solid(
    [(51.9, 349.0), (47.8, 349.0), *NW, (82.0, 328.6), (82.0, 365.3), (85.7, 371.4), *SE, (47.8, 385.6), (51.9, 385.6)],
    TOP,
    plain,
)
b.solid(
    [(47.2, 311), (92.4, 311), (92.4, 329), (86, 329), (86, 407.8), (82, 407.8), (82, 403.8), (48.4, 403.8)],
    30.2,
    plain,
)
b.solid([(-4.7, 348.7), (47.6, 348.7), (47.6, 404), (40.9, 404), (40.9, 419.6), (-4.3, 419.6)], 29.8, buff)
b.solid([(3.4, 352.6), (23.9, 352.6), (23.9, 401.8), (37.1, 401.8), (37.1, 420), (3.4, 420)], 107, buff)
b.solid(rect(-0.5, 352.4, 27, 369.8), 77, buff)
b.solid(rect(-0.3, 401.7, 40.8, 419.1), 77, buff)
b.solid(rect(27.3, 367.3, 47.6, 401.4), 55, buff)
b.collide(
    [
        (-4.7, 348.7),
        (47.2, 348.7),
        (47.2, 299),
        (52.4, 299),
        (52.4, 310),
        (92.7, 310),
        (92.7, 329.1),
        (86, 329.1),
        (86, 407.8),
        (82.2, 407.8),
        (82.2, 404.4),
        (53.6, 404.4),
        (53.6, 415.6),
        (47.6, 415.6),
        (47.6, 404),
        (40.9, 404),
        (40.9, 419.6),
        (33.2, 420.3),
        (7.4, 420.3),
        (-4.3, 419.6),
        (-4.7, 401.2),
    ],
    5,
    30,
)
b.collide(rect(81.5, 415.2, 82.2, 415.9), 6, 30)
b.collide(rect(92, 298.4, 92.7, 299.1), 6, 30)
b.save()
