"""Commerce Court: the 1931 limestone tower of the Canadian Bank of Commerce with its Romanesque arcades (Commerce Court North), the 57-storey stainless steel tower of 1972 (West), and the two precast buildings round the plaza (South, East).
World coordinates; outlines and levels from the City massing (2566, 2573, 2939, 2710)."""

import os, sys

sys.path[:0] = [os.path.join(os.path.dirname(__file__), '..'), os.path.dirname(__file__)]
from common import *
from towers import *

W = (10.7, 463.5, 46.4, 533.2)
BASE_N = [
    (56.6, 440.2),
    (70.2, 440.2),
    (70.2, 441.1),
    (88.6, 441.1),
    (88.6, 440.1),
    (101.8, 440.1),
    (101.9, 491.5),
    (57.0, 491.5),
]
SOUTH = (-1.6, 548.9, 97.0, 572.7)
EAST = (113.4, 508.3, 137.8, 572.7)
b = Landmark(
    'commerce_court',
    'Commerce Court',
    osm=[27767628, 43417400, 111661581, 142739261, 326173579, 350190676, 301736353],
    footprints=[rect(*W), BASE_N, rect(*SOUTH), rect(*EAST), rect(57, 492, 113, 548.8)],
    near=400,
    ao=7,
    ground=8.0,
)
b.channel('beacon', '#ff2a12', nits=9000, on='night')
b.channel('soffit', '#ffe2b8', nits=200, on='windows')
b.channel('sign', '#f4f1e6', nits=22)
roof = fin('roof_gravel', '#9f988a')
louvre = fin('metal_dark', '#3a3a38', rib=0.3, rib_shape=1, rib_axis=1, rib_slope=0.9)

# ------------------------------------------------------------------------------------------------ West: bands of
# stainless steel and glass, bays of 17.5 m between slim column covers
F, Y0, TOP, MAST = 4.13, 22.2, 246.4, 297.0
steel = fin(
    'steel', '#a9a49b', metal=0.85, rough=0.36, detail=0.25, streaks=0.06, block=(3.4, F), joint=0.02, tone=0.05
)
band = glazing(
    glass='#5b6167',
    reflect=0.42,
    grid=(1.62, F),
    frame='#8f8b84',
    frame_w=0.03,
    frame_rough=0.4,
    mull_w=0.05,
    spandrel_h=2.06,
    spandrel='#b3aea5',
    spandrel_rough=0.34,
    spandrel_reflect=0.45,
    metal=0.8,
    wobble=0.35,
    room=1,
    room_bays=5,
    room_depth=12,
    lit=1.0,
    lamp='#ffe6bd',
    lamp_nits=1.0,
    blinds=0.25,
)
lobby = glazing(
    glass='#7f8482',
    reflect=0.22,
    grid=(1.62, 12.4),
    frame='#6f6b65',
    frame_w=0.05,
    mull_w=0.09,
    room=3,
    storey=12.4,
    ceiling=1,
    room_depth=11,
    lit=1.0,
    lamp='#ffe2b4',
    lamp_nits=0.6,
    wobble=0.25,
)


def west(lod):
    R = rect(*W)
    n = round((TOP - 2.2 - Y0) / F)
    f = (TOP - 2.2 - Y0) / n
    g = band(grid=(1.62, round(f, 4)))
    mech = (Y0 + f * 27, Y0 + f * 29)
    for p, q in sides(R):
        L = math.dist(p, q)
        d = unit(A3(q) - p)
        k = 4 if L > 50 else 2
        edge = [0.0] + [L * i / k for i in range(1, k)] + [L]
        for i in range(k):  # one bay from column cover to column cover
            u, v = edge[i] + (1.08 if i == 0 else 0.5), edge[i + 1] - (1.08 if i == k - 1 else 0.5)
            a, c = A3(p) + d * u, A3(p) + d * v
            U = 10 * 1.62
            for y0, y1, fi in (
                (6.0, 8.2, steel),
                (8.2, 20.6, lobby),
                (20.6, Y0, steel),
                (Y0, mech[0], g),
                (*mech, louvre(color='#77736c', rib=0.45)),
                (mech[1], TOP - 2.2, g),
                (TOP - 2.2, TOP, steel),
            ):
                b.quad(
                    (a[0], y0, a[1]),
                    (c[0], y0, c[1]),
                    (c[0], y1, c[1]),
                    (a[0], y1, a[1]),
                    fi,
                    uv=[(0, 0), (U, 0), (U, y1 - y0), (0, y1 - y0)],
                )
        fins(b, p, q, 6, TOP, L / k, 1.04, 0.1, steel, n=k, ends=False)
    x0, z0, x1, z1 = W
    e = 0.1
    for x, z, sx, sz in ((x0, z0, 1, 1), (x1, z0, -1, 1), (x1, z1, -1, -1), (x0, z1, 1, -1)):
        b.box((x - sx * e, 6, z - sz * e), (x + sx * 1.1, TOP, z + sz * 1.1), steel, faces='xXzZ')
    b.lathe(
        [(0.42, TOP - 1.8), (0.36, TOP + 18), (0.24, TOP + 18.3), (0.2, TOP + 36), (0.09, TOP + 36.2), (0.03, MAST)],
        fin('metal_panel', '#c9cbca', rough=0.45, detail=0.2, streaks=0.0),
        5 if lod else 8,
        cx=28.5,
        cz=498,
    )
    if lod:
        b.cap(Polygon(R), TOP, roof)
        return
    flat_roof(b, R, TOP, roof, steel, h=1.8, t=0.5)
    b.box((17, TOP - 1.8, 478), (40, TOP + 2.8, 519), louvre, faces='xXzZY', top=roof)
    for x, z in ((20, 482), (36, 515)):
        b.box((x - 1.5, TOP + 2.8, z - 1.5), (x + 1.5, TOP + 4.6, z + 1.5), louvre, faces='xXzZY')
    for x in np.arange(13.5, 45, 3.6):
        b.box((x - 0.14, 20.58, 464.0), (x + 0.14, 20.6, 464.3), sign('soffit', '#d8d8d2'), faces='y')


# ------------------------------------------------------------------------------------------------ North: limestone,
# Romanesque
lime = fin('limestone', '#a3998a', block=(1.5, 0.72), joint=0.007, joint_dark=0.28, tone=0.09, streaks=0.4, grime=0.5)
plain = lime(block=(0, 0))
green = fin('copper', '#5a6a5c', rough=0.6)
relief = group_mode(18, plain, grid=(1.6, 1.5), flags=2, joint_depth=0.6)
nk = dict(
    reveal=0.2,
    frame='#3b362e',
    frame_w=0.05,
    mull=(1, 2),
    mull_w=0.045,
    glass='#4d5355',
    reflect=0.22,
    wobble=0.5,
    room=1,
    room_bays=2,
    room_depth=6,
    lit=1.0,
    lamp='#ffd9a2',
    lamp_nits=0.9,
    blinds=0.45,
)
FN = 3.3
pair = windows(plain(color='#93897a', rib=0.24, rib_slope=0.5), grid=(1.42, FN), win=(1.12, 1.8), sill=1.05, **nk)
single = windows(lime, grid=(3.1, FN), win=(1.15, 1.8), sill=1.05, **nk)
dim = nk | dict(room=1, mull=(2, 3))
arched = glazing(**{k: v for k, v in dim.items() if k not in ('reveal',)}, grid=(1.3, 2.6))
great = glazing(
    glass='#55585a',
    reflect=0.2,
    grid=(1.2, 1.5),
    frame='#3a3126',
    frame_w=0.05,
    mull_w=0.08,
    room=3,
    storey=14.0,
    ceiling=1,
    room_depth=18,
    lit=1.0,
    lamp='#ffcf8e',
    lamp_nits=0.7,
)


def corbels(path, y, closed=True, s=0.62, d=0.34, h=0.62, top=True):
    """Row of small brackets under a projecting course: the arched corbel tables of the building seen from the street."""
    R = np.r_[ring(path), ring(path)[:1]] if closed else A3(path)
    m = b.capture(
        lambda: (
            b.box((-s * 0.22, -h, -0.02), (s * 0.22, 0, d), plain, faces='xXZ'),
            b.quad(
                (-s * 0.22, -h, -0.02), (s * 0.22, -h, -0.02), (s * 0.22, -h * 0.7, d), (-s * 0.22, -h * 0.7, d), plain
            ),
        )
    )
    for p, q in zip(R, R[1:]):
        L = np.hypot(*(q - p))
        n = int(L / s)
        if n < 2:
            continue
        t = (q - p) / L
        yaw = deg(math.atan2(-t[1], t[0]))
        for i in range(n):
            c = p + t * L * (i + 0.5) / n
            b.paste(m, c[0], y, c[1], yaw=yaw)
    if top:
        b.sweep(
            np.c_[R[:-1] if closed else R][:, [0, 0, 1]] * (1, 0, 1) + (0, y, 0),
            [(-0.02, 0), (d + 0.06, 0), (d + 0.12, 0.1), (d + 0.12, 0.32), (d - 0.1, 0.5), (-0.02, 0.56)],
            plain,
            closed=closed,
            crease=20,
        )


def duo(x, y, w, h, arch, gap=0.42, **k):
    return [
        Opening(x - gap / 2 - w, y, w, h, arch=arch, seg=6, **k),
        Opening(x + gap / 2, y, w, h, arch=arch, seg=6, **k),
    ]


def base_face(p, q, corner, bays, great_arches, portal=False):
    L = math.dist(p, q)
    mid = L - 2 * corner
    pitch = mid / max(bays, 1)
    xs = [corner + pitch * (i + 0.5) for i in range(bays)]
    cs = [corner / 2, L - corner / 2] if corner else []
    o = dict(depth=0.45, glass=arched, reveal=plain)
    lo, hi = [], []
    for x in xs:
        if great_arches:
            lo += [Opening(x - 2.9, 9.0, 5.8, 13.2, arch=2.9, depth=1.1, glass=great, reveal=plain, seg=14, floor=8.9)]
        elif not portal:
            lo += (
                [
                    Opening(
                        x - 1.5,
                        8.6,
                        3.0,
                        4.6,
                        arch=1.5,
                        depth=0.8,
                        glass=great(storey=5.2),
                        reveal=plain,
                        seg=10,
                        floor=8.5,
                    )
                ]
                + duo(x, 15.8, 1.1, 2.9, 0, **o)
                + duo(x, 20.3, 1.1, 2.2, 0, **o)
            )
        hi += duo(x, 25.6, 1.25, 2.5, 0, **o) + duo(x, 29.2, 1.25, 4.0, 0.625, **o) + duo(x, 36.0, 1.2, 3.2, 0.6, **o)
    for x in cs:
        lo += [Opening(x - 0.62, 15.8, 1.25, 2.9, **o), Opening(x - 0.62, 20.2, 1.25, 2.3, **o)]
        hi += [
            Opening(x - 0.62, 25.6, 1.25, 2.4, **o),
            Opening(x - 0.62, 29.4, 1.25, 3.6, arch=0.62, seg=6, **o),
            Opening(x - 0.62, 36.2, 1.25, 2.9, arch=0.62, seg=6, **o),
        ]
    if portal:
        lo += [
            Opening(
                L / 2 - 3.65,
                8.4,
                7.3,
                14.0,
                arch=3.65,
                depth=2.6,
                glass=great(storey=14.7),
                reveal=relief,
                seg=18,
                floor=8.3,
            )
        ]
    b.wall(p, q, 6.0, 24.2, lime, lo)
    b.wall(p, q, 24.2, 43.6, lime, hi)
    d = unit(A3(q) - p)
    n = np.array([-d[1], d[0]])
    yaw = deg(math.atan2(-d[1], d[0]))
    for x in xs:  # slender colonnettes, balconies and roundels of the middle bays
        with b.at(*(A3(p) + d * x)[:1], 0, (A3(p) + d * x)[1], yaw=yaw):
            for y0, y1 in ((29.2, 32.4), (36.0, 38.4)):
                b.lathe([(0.2, y0), (0.2, y0 + 0.2), (0.13, y0 + 0.3), (0.12, y1), (0.22, y1 + 0.35)], plain, 8)
            b.box((-1.9, 35.1, 0), (1.9, 35.5, 0.42), plain)
            b.box((-1.9, 35.5, 0.3), (1.9, 36.1, 0.42), relief)
            for x_ in (-1.5, -0.5, 0.5, 1.5):
                b.box((x_ - 0.14, 34.6, 0), (x_ + 0.14, 35.1, 0.34), plain, faces='xXZy')
            for x_ in (-pitch / 2,) if x != xs[0] else ():
                b.box((x_ - 0.55, 24.8, -0.02), (x_ + 0.55, 40.6, 0.28), lime, faces='xXZY')
    if not great_arches and not portal:
        for x in xs[:-1]:  # carved roundels between the street arches
            c = A3(p) + d * (x + pitch / 2)
            with b.at(c[0], 14.4, c[1], R=np.stack([[d[0], 0, d[1]], [n[0], 0, n[1]], [0, 1, 0]], 1)):
                b.lathe([(0.8, 0), (0.74, 0.16), (0.52, 0.16), (0.47, 0.05), (0, 0.05)], relief, 16)


SH = [
    (63.1, 447.7),
    (65.6, 447.7),
    (65.6, 443.4),
    (71.8, 443.4),
    (71.8, 444.2),
    (87.1, 444.2),
    (87.1, 443.4),
    (93.3, 443.4),
    (93.3, 447.7),
    (95.8, 447.7),
    (95.8, 465.6),
    (93.4, 465.6),
    (93.4, 470.4),
    (87.1, 470.4),
    (87.1, 469.6),
    (71.9, 469.6),
    (71.9, 470.4),
    (65.6, 470.4),
    (65.6, 465.6),
    (63.1, 465.6),
]
T2 = [
    (65.6, 443.4),
    (71.8, 443.4),
    (71.8, 444.2),
    (87.1, 444.2),
    (87.1, 443.4),
    (93.3, 443.4),
    (93.3, 449.8),
    (92.5, 449.8),
    (92.5, 464.0),
    (93.4, 464.0),
    (93.4, 470.4),
    (87.1, 470.4),
    (87.1, 469.6),
    (71.9, 469.6),
    (71.9, 470.4),
    (65.6, 470.4),
    (65.6, 464.0),
    (66.4, 464.0),
    (66.4, 449.8),
    (65.6, 449.8),
]
T3 = [
    (66.9, 444.4),
    (71.7, 444.4),
    (71.7, 445.8),
    (87.1, 445.8),
    (87.1, 444.4),
    (91.9, 444.4),
    (91.9, 449.2),
    (90.5, 449.2),
    (90.5, 464.6),
    (91.9, 464.6),
    (91.9, 469.4),
    (87.1, 469.4),
    (87.1, 468.0),
    (71.8, 468.0),
    (71.8, 469.4),
    (66.9, 469.4),
    (66.9, 464.6),
    (68.4, 464.6),
    (68.4, 449.2),
    (66.9, 449.2),
]
T4 = rect(68.4, 445.8, 90.5, 468.0)
T5 = rect(69.8, 447.2, 89.1, 466.6)
T6 = rect(70.3, 447.7, 88.6, 466.1)


def tier(poly, y0, y1, n, w, h, arch, sill, lod, cor=True, deep=0.5, wide=8.0):
    """One storey block of the crown: broad faces get n pairs of arched windows, corner faces one."""
    if lod:
        skin(b, poly, y0, y1, single(grid=(3.1, y1 - y0), win=(1.3, h), sill=sill), v0=y0)
    else:
        for p, q in sides(poly):
            L = math.dist(p, q)
            o = dict(depth=deep, glass=arched, reveal=plain)
            k = n if L > wide else (1 if L > 4 else 0)
            ops = (
                sum((duo(L * (i + 0.5) / k, y0 + sill, w, h, arch, **o) for i in range(k)), [])
                if L > wide
                else [Opening(L / 2 - w / 2, y0 + sill, w, h, arch=arch, seg=6, **o)]
                if k
                else []
            )
            b.wall(p, q, y0, y1, lime, ops)
        if cor:
            corbels(poly, y1 - 0.3)


def north(lod):
    cap = lambda a, c, y: b.cap(Polygon(a).difference(Polygon(c)) if c is not None else Polygon(a), y, roof)
    if lod:
        skin(b, BASE_N, 6, 43.6, single(grid=(4.2, 4.6), win=(1.7, 2.6)))
    else:
        for p, q in sides(BASE_N):
            L = math.dist(p, q)
            along = abs(q[0] - p[0]) > abs(q[1] - p[1])
            north_, south, side = along and p[1] < 445, along and p[1] > 480, not along and L > 40
            if side:
                base_face(p, q, 13.2, 3, False)
            elif south:
                base_face(p, q, 10.0, 3, True)
            elif north_ and L > 16:
                base_face(p, q, 0, 3, False, portal=True)
            elif north_:
                b.wall(
                    p,
                    q,
                    6.0,
                    24.2,
                    lime,
                    [
                        Opening(x, y, 1.25, h, depth=0.45, glass=arched, reveal=plain)
                        for x in (3.2, L - 4.45)
                        for y, h in ((10.6, 3.2), (15.8, 2.9), (20.2, 2.3))
                    ],
                )
                b.wall(
                    p,
                    q,
                    24.2,
                    43.6,
                    lime,
                    [
                        Opening(x, y, 1.25, h, arch=a, seg=6, depth=0.45, glass=arched, reveal=plain)
                        for x in (3.2, L - 4.45)
                        for y, h, a in ((25.6, 2.4, 0), (29.4, 3.6, 0.62), (36.2, 2.9, 0.62))
                    ],
                )
            else:
                b.wall(p, q, 6.0, 43.6, lime)
        corbels(BASE_N, 23.6)
        corbels(BASE_N, 42.4, d=0.42, h=0.8, s=0.8)
        R = ring(BASE_N)
        b.sweep(
            np.c_[R[:, 0], np.full(len(R), 6.0), R[:, 1]],
            [(-0.02, 0), (0.22, 0), (0.22, 3.2), (0.1, 3.4), (-0.02, 3.4)],
            fin('granite', '#77716a', block=(1.6, 0.85)),
            closed=True,
            crease=10,
        )
        c = (79.4, 441.1)  # archivolts of the King Street portal
        for r, t in ((3.9, 0.2), (4.3, 0.24), (4.72, 0.18)):
            a = np.radians(np.linspace(180, 0, 25))
            P = (
                [(c[0] - r, 8.2, c[1])]
                + [(c[0] + r * math.cos(k), 18.75 + r * math.sin(k), c[1]) for k in a]
                + [(c[0] + r, 8.2, c[1])]
            )
            b.sweep(
                P,
                [(t * math.cos(k), t * math.sin(k)) for k in np.linspace(0, 2 * np.pi, 9)[:-1]],
                relief if r == 4.3 else plain,
                up=(0, 0, 1),
                crease=60,
            )
    B2 = [
        (59.1, 443.4),
        (69.7, 443.4),
        (69.7, 442.5),
        (89.1, 442.5),
        (89.1, 443.4),
        (99.6, 443.4),
        (99.6, 470.5),
        (59.1, 470.5),
    ]
    cap(BASE_N, B2, 43.6)
    skin(b, B2, 43.6, 47.9, single(grid=(3.1, 4.3)))
    cap(B2, SH, 47.9)
    b.prism(rect(69.0, 474.2, 90.0, 485.4), 43.6, 50.3, single, top=roof)
    b.box((70.9, 43.6, 470.4), (88, 47.9, 474.2), lime, faces='xXY', top=roof)
    for p, q in sides(SH):
        L = math.dist(p, q)
        if L > 12 and not lod:
            n = 4
            pitch = (L - 1.0) / n
            w = 2.84
            b.wall(
                p,
                q,
                47.9,
                103.3,
                lime,
                [Opening(0.5 + pitch * (i + 0.5) - w / 2, 50.4, w, 50.2, depth=0.42, glass=pair) for i in range(n)],
            )
            d = unit(A3(q) - p)
            yaw = deg(math.atan2(-d[1], d[0]))
            for i in range(n):
                c = A3(p) + d * (0.5 + pitch * (i + 0.5))
                m = b.capture(lambda: b.box((-0.14, 50.4, -0.42), (0.14, 100.6, -0.12), plain, faces='xXZ'))
                b.paste(m, c[0], 0, c[1], yaw=yaw)
        elif L > 12:
            skin(b, [p, q], 47.9, 103.3, pair(grid=(1.9, FN)), closed=False)
        else:
            skin(b, [p, q], 47.9, 103.3, single if L > 4 else lime, closed=False)
    if not lod:
        corbels(SH, 102.6, s=0.8)
    cap(SH, T2, 103.3)
    tier(T2, 103.3, 110.6, 4, 1.0, 3.4, 0.5, 1.9, lod, cor=False)
    tier(T2, 110.6, 114.3, 4, 0.8, 1.5, 0.4, 1.0, lod)
    cap(T2, T3, 114.3)
    tier(T3, 114.3, 125.2, 3, 1.35, 5.6, 0.67, 2.4, lod, deep=0.9)
    cap(T3, T4, 125.2)
    tier(T4, 125.2, 134.4, 4, 1.0, 3.6, 0.5, 2.0, lod)
    cap(T4, T5, 134.4)
    tier(T5, 134.4, 139.9, 0, 1, 1, 0, 1, lod, cor=False)
    cap(T5, T6, 139.9)
    tier(T6, 139.9, 147.8, 3, 1.5, 5.0, 0.75, 1.2, lod, deep=0.9)
    for i in range(4):
        R = ring(T6)
        p, q = R[i], R[(i + 1) % 4]
        a = A3((79.4, 456.9))
        r = lambda v: a + (v - a) * 0.2
        b.poly(
            [(p[0], 147.8, p[1]), (q[0], 147.8, q[1]), (*r(q)[:1], 150.6, r(q)[1]), (*r(p)[:1], 150.6, r(p)[1])],
            green,
            up=(0, 1, 0),
        )
    b.lathe([(1.9, 150.4), (1.9, 152.2), (0, 152.2)], green, 8 if lod else 16, cx=79.4, cz=456.9)
    if lod:
        return
    for y, r, poly in (
        (125.2, 1.1, T3),
        (114.3, 0.9, T2),
    ):  # carved heads that look out from the corners of the terraces
        for x in (min(p[0] for p in poly) + 0.9, max(p[0] for p in poly) - 0.9):
            for z in (min(p[1] for p in poly) + 0.9, max(p[1] for p in poly) - 0.9):
                b.box((x - 0.8, y - 0.2, z - 0.8), (x + 0.8, y + 1.4, z + 0.8), lime, faces='xXzZY')
                b.lathe(
                    [(0.7, y + 1.4), (0.75, y + 2.1), (0.55, y + 2.9), (0.6, y + 3.3), (0.3, y + 3.9), (0, y + 4.0)],
                    relief,
                    8,
                    cx=x,
                    cz=z,
                )


# ------------------------------------------------------------------------------------------------ South and East:
# precast with deep raking windows
cast = fin('precast', '#aca393', block=(3.05, 4.28), joint=0.03, tone=0.05, streaks=0.3)
under = glazing(
    glass='#6e736f',
    reflect=0.2,
    grid=(3.05, 4.6),
    frame='#3a3631',
    frame_w=0.05,
    room=3,
    storey=4.6,
    room_depth=9,
    lit=1.0,
    lamp='#ffe0b0',
    lamp_nits=0.7,
)
deep = windows(
    cast,
    grid=(3.05, 4.28),
    win=(2.45, 2.1),
    sill=1.0,
    reveal=0.75,
    frame='#3a3631',
    frame_w=0.05,
    glass='#50565a',
    reflect=0.24,
    room=1,
    room_bays=3,
    room_depth=8,
    lit=1.0,
    lamp='#ffe0b0',
    lamp_nits=1.0,
    blinds=0.3,
)


def low(q, y1, lod, inset):
    R = rect(*q)
    I = offset(R, -inset)
    skin(b, I, 5.5, 14.5, under, v0=5.3)
    n = round((y1 - 14.5) / 4.28)
    f = (y1 - 14.5) / n
    b.cap(Polygon(R), 14.5, cast(block=(0, 0)), down=True)
    if lod:
        skin(b, R, 14.5, y1, deep(grid=(3.05, round(f, 4))), v0=14.5)
        b.cap(Polygon(R), y1, roof)
        return
    for p, e in sides(R):
        L = math.dist(p, e)
        m = round(L / 3.05)
        s = L / m
        d = unit(A3(e) - p)
        nrm = np.array([-d[1], d[0]])
        W_ = lambda u, y, k: (*(A3(p) + d * u - nrm * k)[:1], y, (A3(p) + d * u - nrm * k)[1])
        gl = under(grid=(s, 9.0), room=1, storey=0, lamp_nits=1.0, room_bays=3)
        b.quad(
            W_(0, 14.5, 0.9),
            W_(L, 14.5, 0.9),
            W_(L, y1, 0.9),
            W_(0, y1, 0.9),
            glazing(
                glass='#50565a',
                reflect=0.24,
                grid=(3.05, round(f, 4)),
                frame='#3a3631',
                frame_w=0.04,
                room=1,
                room_bays=3,
                room_depth=8,
                lit=1.0,
                lamp='#ffe0b0',
                lamp_nits=1.0,
                blinds=0.3,
            ),
            uv=[(0, 0), (m * 3.05, 0), (m * 3.05, y1 - 14.5), (0, y1 - 14.5)],
        )
        for j in range(n + 1):  # floor bands with a raking sill, piers with raking sides
            y = 14.5 + f * j
            a, c = y - (0.95 if j else 0), y + (0.8 if j < n else 0)
            b.quad(W_(0, a, 0), W_(L, a, 0), W_(L, c, 0), W_(0, c, 0), cast, uv=[(0, a), (L, a), (L, c), (0, c)])
            if j < n:
                b.quad(W_(0, c, 0), W_(L, c, 0), W_(L, c + 0.5, 0.9), W_(0, c + 0.5, 0.9), cast(block=(0, 0)))
            if j:
                b.quad(W_(0, a, 0.9), W_(L, a, 0.9), W_(L, a, 0), W_(0, a, 0), cast(block=(0, 0)))
        for i in range(m + 1):
            u = s * i
            h = 0.32
            for j in range(n):
                y0_, y1_ = 14.5 + f * j + 0.8, 14.5 + f * (j + 1) - 0.95
                l, r = max(0, u - h), min(L, u + h)
                b.quad(W_(l, y0_, 0), W_(r, y0_, 0), W_(r, y1_, 0), W_(l, y1_, 0), cast(block=(0, 0)))
                if i:
                    b.quad(
                        W_(l - 0.25, y0_, 0.9), W_(l, y0_, 0), W_(l, y1_, 0), W_(l - 0.25, y1_, 0.9), cast(block=(0, 0))
                    )
                if i < m:
                    b.quad(
                        W_(r, y0_, 0), W_(r + 0.25, y0_, 0.9), W_(r + 0.25, y1_, 0.9), W_(r, y1_, 0), cast(block=(0, 0))
                    )
        if inset > 1:
            [
                b.box(
                    (*(A3(p) + d * u - nrm * 0.9 - 0.5)[:1], 5.5, (A3(p) + d * u - nrm * 0.9 - 0.5)[1]),
                    (*(A3(p) + d * u - nrm * 0.9 + 0.5)[:1], 14.5, (A3(p) + d * u - nrm * 0.9 + 0.5)[1]),
                    cast(block=(0, 1.5)),
                    faces='xXzZ',
                )
                for u in np.linspace(1.2, L - 1.2, max(2, round(L / 12.2) + 1))
            ]
    flat_roof(b, R, y1, roof, cast(block=(0, 0)), h=1.0, t=0.4)
    x0, z0, x1, z1 = q
    w, d = x1 - x0, z1 - z0
    b.box((x0 + w * 0.3, y1 - 1, z0 + d * 0.3), (x1 - w * 0.3, y1 + 3.0, z1 - d * 0.3), cast, faces='xXzZY', top=roof)


def plaza(lod):
    g = fin('granite', '#8b8379', block=(1.5, 1.5), joint=0.01, tone=0.09, grime=0.35)
    P = [(46.4, 463.5), (56.8, 463.5), (56.8, 491.5), (101.9, 491.5), (113.4, 508.3), (113.4, 548.9), (46.4, 548.9)]
    b.prism(P, 5.5, 8.05, g, top=g)
    b.quad((46.4, 8.06, 487.0), (56.8, 8.06, 487.0), (56.8, 8.42, 463.5), (46.4, 8.42, 463.5), g)
    gl = glazing(
        glass='#9fb4b8',
        reflect=0.3,
        grid=(1.5, 2.2),
        frame='#b9bcbc',
        frame_w=0.05,
        room=3,
        storey=4.0,
        room_depth=6,
        lit=1.0,
        lamp='#ffe6bd',
        lamp_nits=0.6,
    )
    skin(b, rect(46.4, 464.0, 57.0, 474.0), 8, 12.2, gl, v0=8.0)
    b.cap(rect(46.4, 464.0, 57.0, 474.0), 12.2, gl(room=4, lamp_nits=0.15))
    b.prism(rect(103.0, 508.3, 113.4, 565.4), 7, 12.2, gl, top=fin('metal_panel', '#b9bcbc'))
    b.prism(
        rect(89.0, 505.0, 93.4, 523.0), 8, 10.9, gl(storey=3.2), top=fin('metal_panel', '#b9bcbc')
    )  # glass house over the stairs to the concourse
    if lod:
        return
    dark = fin('granite', '#5d524a', rough=0.3)
    cx, cz = 76.0, 524.0
    for k, (r0, r1, y) in enumerate(((11.0, 10.3, 8.22), (10.3, 9.6, 8.4), (9.6, 8.9, 8.62))):
        b.lathe([(r0, 8.05), (r0, y), (r1, y)], dark, 48, cx=cx, cz=cz)
    b.lathe([(8.9, 8.62), (8.8, 8.3)], dark, 48, cx=cx, cz=cz)
    b.cap(ngon(48, 8.9, cx=cx, cz=cz), 8.5, dark(kind='water', rough=0.05))
    b.lathe([(2.2, 8.5), (1.9, 8.75), (0.2, 9.35), (0, 9.4)], fin('steel', '#c2c4c4', rough=0.25), 24, cx=cx, cz=cz)
    for x, z in ((58, 503), (58, 541), (93, 503), (93, 541)):
        b.box((x - 1.3, 8.05, z - 1.3), (x + 1.3, 8.9, z + 1.3), g)


for lod in (0, 1):
    with b.part('west', lod, refine=9.0 if lod == 0 else False):
        west(lod)
    with b.part('north', lod, refine=3.0 if lod == 0 else False):
        north(lod)
    with b.part('low', lod, refine=4.0 if lod == 0 else False):
        low(SOUTH, 35.9, lod, 2.6)
        low(EAST, 68.9, lod, 1.2)
    with b.part('plaza', lod, refine=4.0 if lod == 0 else False):
        plaza(lod)
with b.part('names', 0, bake=False, refine=False):
    with b.at(79.4, 24.62, 441.08, yaw=180):
        b.text(
            'CANADIAN BANK OF COMMERCE',
            fin('metal_dark', '#2f2a22', rough=0.5, streaks=0.0),
            size=0.6,
            depth=0.05,
            font='Cinzel',
            weight=700,
            tracking=0.08,
        )
    with b.at(28.5, 21.15, 463.38, yaw=180):
        b.text(
            'COMMERCE COURT',
            sign('sign', '#e6e2d6'),
            size=0.62,
            depth=0.06,
            font='LibreFranklin',
            weight=600,
            tracking=0.1,
        )
for x, z in ((20, 482), (36, 515)):
    b.spark((x, TOP + 5.0, z), 'beacon', 0.2)
b.spark((28.5, MAST + 0.1, 498), 'beacon', 0.25, blink=0.6)
for x0, z0, x1, z1, y, n, cd in (
    (63.1, 443.4, 95.8, 470.4, 48.4, 4, 26000),
    (66.9, 444.4, 91.9, 469.4, 115.0, 3, 9000),
    (68.4, 445.8, 90.5, 468.0, 126.0, 3, 8000),
):  # floods on the terraces
    for i in range(n):
        t = (i + 0.5) / n
        for p, d in (
            ((x0 + (x1 - x0) * t, y, z0 - 2.0), (0, 1, 0.16)),
            ((x0 + (x1 - x0) * t, y, z1 + 2.0), (0, 1, -0.16)),
            ((x0 - 2.0, y, z0 + (z1 - z0) * t), (0.16, 1, 0)),
            ((x1 + 2.0, y, z0 + (z1 - z0) * t), (-0.16, 1, 0)),
        ):
            b.flood(p, d, cd, reach=70 if y < 60 else 28, inner=14, outer=42)
b.solid(rect(*W), TOP, steel(metal=0))
b.solid(BASE_N, 43.6, lime)
b.solid(rect(65.6, 443.6, 93.3, 470.3), 103, lime)
b.solid(T4, 134, lime)
b.solid(T6, 148, lime)
b.solid(rect(-1.6, 551.6, 97, 570), 35.9, cast)
b.solid(rect(*EAST), 68.9, cast)
b.collide(rect(*W), 5, 24)
b.collide(BASE_N, 5, 26)
b.collide(offset(rect(*SOUTH), -2.6), 4, 20)
b.collide(offset(rect(*EAST), -1.2), 4, 20)
b.collide(
    [(46.4, 474), (57, 474), (57, 491.5), (101.9, 491.5), (113.4, 508.3), (113.4, 548.9), (46.4, 548.9)], 4.5, 8.05
)
b.collide(ngon(12, 11, cx=76, cz=524), 7, 8.6)
b.collide(rect(89.0, 505.0, 93.4, 523.0), 8, 11)
b.save()
