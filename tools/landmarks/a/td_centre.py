"""Toronto-Dominion Centre (Mies van der Rohe, 1967-91): five black steel towers on a granite plaza, the single-storey banking pavilion with its glowing ceiling grid, and the old Stock Exchange front on Bay Street.
World coordinates; outlines and levels from the City massing (2607, 2618, 2609, 2657). Module 1.524 m (5 ft) for mullions, 3.05 m for the pavilion."""

import os, sys

sys.path[:0] = [os.path.join(os.path.dirname(__file__), '..'), os.path.dirname(__file__)]
from common import *
from towers import *

b = Landmark(
    'td_centre',
    'Toronto-Dominion Centre',
    osm=[27767631, 27767634, 110166031, 141693728, 141693739, 141693951, 141693952, 301736355],
    footprints=[rect(-230, 445, -22, 575), rect(-270, 512, -229, 563), rect(-183, 603, -125, 648)],
    near=380,
    ao=7,
    ground=7.5,
)
b.channel('ceiling', '#ffc46a', nits=95, on='windows')
b.channel('soffit', '#ffe2b4', nits=240, on='windows')
b.channel('sign', '#eaf6ea', nits=26)

M, F, PLAZA = 1.524, 3.72, 9.5
steel = fin('metal_dark', '#17181a', rough=0.4, streaks=0.1, sheen=0.05)
louvre = steel(color='#1b1c1e', rib=0.3, rib_shape=1, rib_slope=0.9, rib_axis=1, sheen=0.0)
glass = glazing(
    glass='#4a453d',
    reflect=0.21,
    grid=(M, F),
    frame='#121314',
    frame_w=0.05,
    mull_w=0.09,
    spandrel_h=1.05,
    spandrel='#191a1c',
    spandrel_rough=0.3,
    spandrel_reflect=0.1,
    wobble=0.3,
    room=1,
    room_bays=5,
    room_depth=11,
    lit=1.0,
    lamp='#ffe0ac',
    lamp_nits=0.95,
    blinds=0.22,
)
lobby = glazing(
    glass='#8a8c88',
    reflect=0.16,
    grid=(3.05, 6.2),
    frame='#101112',
    frame_w=0.05,
    room=3,
    storey=6.8,
    ceiling=1,
    room_depth=11,
    lit=1.2,
    lamp='#ffdcae',
    lamp_nits=0.55,
)
clear = glazing(glass='#c9d0cc', reflect=0.12, grid=(3.05, 7.6), frame='#101112', frame_w=0.04, opacity=0.16, room=0)
granite = fin('granite', '#8f8b84', block=(1.52, 1.52), joint=0.008, tone=0.08, streaks=0.05, grime=0.3)
bench = granite(block=(0, 0), color='#97918a')
travertine = fin('limestone', '#b9ab92', block=(1.5, 0.75), joint=0.005, joint_dark=0.2, streaks=0.05)
roof = fin('roof_membrane', '#b9b9b4')
gravel = fin('roof_gravel', '#7d7a72')
lime = fin('limestone', '#a89c85', block=(1.6, 0.8), joint=0.006, joint_dark=0.2, streaks=0.3, grime=0.5)


def tower(lod, x0, z0, x1, z1, y0, y1, bands, ground, lob=None, name=None):
    """y0 = underside of the first floor, bands = mechanical storeys as (low, high)."""
    R = rect(x0, z0, x1, z1)
    lob = lob or (x0 + 5.2, z0 + 5.2, x1 - 5.2, z1 - 5.2)
    ys = [y0] + [v for q in sorted(bands) for v in q] + [y1]
    for i, (a, c) in enumerate(zip(ys, ys[1:])):
        if c - a < 0.05:
            continue
        f = glass(grid=(M, round((c - a) / max(1, round((c - a) / F)), 3)))
        for p, q in sides(R):
            if i % 2:
                skin(b, [p, q], a, c, louvre, closed=False)
            else:  # floors counted from the bottom of each stretch
                n = round(math.dist(p, q) / M)
                L = n * M
                b.quad(
                    (p[0], a, p[1]),
                    (q[0], a, q[1]),
                    (q[0], c, q[1]),
                    (p[0], c, p[1]),
                    f,
                    uv=[(0, 0), (L, 0), (L, c - a), (0, c - a)],
                )
    skin(b, rect(*lob), ground, y0, lobby(storey=round(y0 - ground + 0.5, 2)), v0=ground)
    if lod:
        b.cap(Polygon(R), y1, roof)
        return b.cap(Polygon(R, [rect(*lob)]), y0, steel, down=True)
    flat_roof(b, R, y1, roof, steel, h=1.4, t=0.4)
    w, d = x1 - x0, z1 - z0
    b.box((x0 + w * 0.3, y1 - 1.4, z0 + d * 0.3), (x1 - w * 0.3, y1 + 1.2, z1 - d * 0.3), louvre, top=roof)
    with b.part('mullions', 0, bake=False, refine=False):
        for p, q in sides(R):
            fins(b, p, q, y0 - 0.35, y1, M, 0.1, 0.22, steel, ends=False)
    for p, q in sides(R):
        rails(b, p, q, [y0 - 0.1], 0.75, 0.1, steel)
    for x, z in R:
        b.box((x - 0.28, y0 - 0.35, z - 0.28), (x + 0.28, y1, z + 0.28), steel, faces='xXzZ')
    b.cap(Polygon(R, [rect(*lob)]), y0 - 0.35, steel, down=True)
    nx, nz = max(2, round(w / 9.144)), max(2, round(d / 9.144))
    P = [(x0 + 0.55 + (w - 1.1) * i / nx, z) for i in range(nx + 1) for z in (z0 + 0.55, z1 - 0.55)] + [
        (x, z0 + 0.55 + (d - 1.1) * i / nz) for i in range(1, nz) for x in (x0 + 0.55, x1 - 0.55)
    ]
    for x, z in P:
        b.box((x - 0.5, ground, z - 0.5), (x + 0.5, y0 - 0.3, z + 0.5), steel, faces='xXzZ')
    c = Polygon(rect(x0 + 2.4, z0 + 2.4, x1 - 2.4, z1 - 2.4)).exterior
    n = int(c.length / 3.05)
    for i in range(n):
        q = c.interpolate(i / n, normalized=True)
        b.box(
            (q.x - 0.16, y0 - 0.37, q.y - 0.16),
            (q.x + 0.16, y0 - 0.36, q.y + 0.16),
            sign('soffit', '#d8d4c8'),
            faces='y',
        )


def pavilion(lod):
    X0, Z0, X1, Z1, T, Y = -88.1, 448.4, -42.4, 494.1, 17.0, PLAZA
    n = 15
    s = (X1 - X0) / n
    g = 0.75
    R = rect(X0, Z0, X1, Z1)
    b.prism(R, T - 1.75, T, steel, top=gravel, bottom=None if lod == 0 else steel)
    G_ = rect(X0 + g, Z0 + g, X1 - g, Z1 - g)
    if lod:
        skin(b, G_, Y, T - 1.75, lobby(lamp='#ffc46a', lamp_nits=0.9), v0=Y)
        return
    b.cap(Polygon(R, [G_]), T - 1.75, steel, down=True)
    for p, q in sides(R):
        fins(b, p, q, Y, T, s, 0.32, 0.02, steel, n=n, back=0.34)
        fins(b, p, q, Y, T, s, 0.06, -0.1, steel, n=n, back=0.6)
    for i in range(n + 1):  # roof beams under the slab, luminous panels between them
        for a, c in (
            ((X0 + s * i - 0.15, Z0 + g), (X0 + s * i + 0.15, Z1 - g)),
            ((X0 + g, Z0 + s * i - 0.15), (X1 - g, Z0 + s * i + 0.15)),
        ):
            b.box(
                (max(a[0], X0 + g), T - 1.95, max(a[1], Z0 + g)),
                (min(c[0], X1 - g), T - 1.2, min(c[1], Z1 - g)),
                steel,
                faces='xXzZy',
            )
    lamp = sign('ceiling', '#cfc2a2', block=(0.508, 0.508), joint=0.05, joint_dark=0.9)
    for i in range(n):
        for j in range(n):
            x, z = X0 + s * i, Z0 + s * j
            b.box((x + 0.15, T - 1.25, z + 0.15), (x + s - 0.15, T - 1.24, z + s - 0.15), lamp, faces='y')
    wood = fin('wood', '#6b4128', rough=0.5, streaks=0.0)
    marble = fin('marble', '#38503f', rough=0.25, streaks=0.0)
    b.cap(Polygon(G_), Y + 0.02, granite)
    for q in ((-78, 478, -54, 478.5), (-78, 466, -77.5, 478), (-54.5, 466, -54, 478)):
        b.box((q[0], Y, q[1]), (q[2], Y + 3.1, q[3]), wood)
    for q in ((-74, 463, -58, 464.2), (-84, 455, -82.8, 470), (-49, 455, -47.8, 470)):
        b.box((q[0], Y, q[1]), (q[2], Y + 1.15, q[3]), marble)
    for x, z in ((-66, 486), (-80, 486), (-52, 486)):
        b.box((x - 1.2, Y, z - 1.2), (x + 1.2, T - 1.9, z + 1.2), travertine)


def pavilion_glass():
    g = 0.75
    X0, Z0, X1, Z1 = -88.1 + g, 448.4 + g, -42.4 - g, 494.1 - g
    skin(b, rect(X0, Z0, X1, Z1), PLAZA, 15.25, clear, 3.05)


LINK = [
    (-59.2, 527.6),
    (-59.2, 503.2),
    (-77.3, 503.3),
    (-77.0, 494.2),
    (-83.4, 494.2),
    (-83.3, 512.3),
    (-74.5, 512.2),
    (-74.4, 527.7),
]
LY = 42.1


def link(lod):
    """Low wing between the pavilion, the tallest tower and 222 Bay."""
    f = (LY - PLAZA) / 9
    skin(b, LINK, PLAZA, LY, glass(grid=(M, round(f, 4))), v0=PLAZA)
    if lod:
        b.cap(LINK, LY, roof)
        return
    flat_roof(b, LINK, LY, roof, steel, h=0.9, t=0.3)
    with b.part('mullions', 0, bake=False, refine=False):
        [fins(b, p, q, PLAZA, LY, M, 0.1, 0.22, steel) for p, q in sides(LINK) if math.dist(p, q) > 7]


def bay_street(lod):
    """222 Bay: tower over a steel and glass base that keeps the 1937 Stock Exchange front; 220 Bay on the corner of Wellington."""
    X0, Z0, X1, Z1 = -58.1, 496.2, -23.2, 552.0
    tower_y = 34.8
    big = glass(grid=(3.17, 3.64), spandrel_h=0.5, frame_w=0.09, room_bays=2, mull_w=0.12, lamp_nits=0.8)
    skin(b, rect(X0, Z0, X1, Z1), 16.6, tower_y, big, 3.17)
    b.prism(
        rect(X0 + 0.3, Z0 + 0.3, X1 - 0.3, Z1 - 0.3), 6, 16.6, travertine(color='#a3967f', block=(3.1, 1.3), joint=0.02)
    )
    for p, q in sides(rect(X0, Z0, X1, Z1)):
        L = round(math.dist(p, q) / M) * M
        a, c = tower_y, 132.8
        f = glass(grid=(M, (c - a) / 26))
        b.quad(
            (p[0], a, p[1]),
            (q[0], a, q[1]),
            (q[0], c, q[1]),
            (p[0], c, p[1]),
            f,
            uv=[(0, 0), (L, 0), (L, c - a), (0, c - a)],
        )
        skin(b, [p, q], c, 140.2, louvre, closed=False)
    E = X1 + 0.12  # exchange front, seen from Bay Street
    corner = fin('limestone', '#aaa08d', block=(1.5, 0.75), joint=0.006, streaks=0.25)
    cw = windows(
        corner,
        grid=(3.56, 4.05),
        win=(2.5, 1.9),
        sill=0.95,
        reveal=0.18,
        mull=(2, 1),
        frame='#2a2c2e',
        glass='#59605f',
        reflect=0.28,
        room=1,
        lit=0.9,
        lamp='#ffe0ac',
        lamp_nits=0.8,
    )
    b.prism(rect(-58.2, 554.4, -23.2, 573.4), 12.2, 72.9, cw(sill=0.75), top=gravel)
    skin(b, rect(-57.8, 554.7, -23.6, 573.0), 5, 12.2, lobby(grid=(3.56, 3.8), lamp_nits=0.8), v0=6.0)
    b.prism(rect(-58.4, 554.2, -23.0, 573.6), 11.2, 12.5, corner, bottom=corner)
    b.prism(rect(-58.4, 554.2, -23.0, 573.6), 72.6, 73.5, corner, top=gravel, bottom=corner)
    b.prism(rect(-50, 558, -31, 570), 73.4, 77, corner, top=gravel)
    if lod:
        b.cap(Polygon(rect(X0, Z0, X1, Z1)), 140.2, roof)
        b.box(
            (-25, 6, 503.2),
            (E + 0.3, 24.4, 533.2),
            lime(kind='windows', grid=(6, 18.4), win=(1.3, 9.0), sill=6, room=0, glass='#3a3f42'),
        )
        return
    flat_roof(b, rect(X0, Z0, X1, Z1), 140.2, roof, steel, h=1.4, t=0.4)
    for p, q in sides(rect(X0, Z0, X1, Z1)):
        with b.part('mullions', 0, bake=False, refine=False):
            fins(b, p, q, tower_y, 140.2, M, 0.1, 0.22, steel, ends=False)
        fins(b, p, q, 6, tower_y, 6.34, 0.55, 0.3, steel, ends=False)
        rails(b, p, q, [16.6, 20.2, tower_y], 0.7, 0.34, steel)
        L = math.dist(p, q)
        n = max(1, round(L / 6.34))
        t = (A3(q) - p) / L
        nrm = np.array([-t[1], t[0]])
        for i in range(n):  # trusses across the third floor
            a, c = A3(p) + t * L * i / n + nrm * 0.16, A3(p) + t * L * (i + 1) / n + nrm * 0.16
            h = (a + c) / 2
            for u, v in (((a[0], 20.2, a[1]), (h[0], 16.7, h[1])), ((c[0], 20.2, c[1]), (h[0], 16.7, h[1]))):
                b.tube([u, v], 0.13, steel, seg=4)
    for x in (X0, X1):
        for z in (Z0, Z1):
            b.box((x - 0.3, 6, z - 0.3), (x + 0.3, 140.2, z + 0.3), steel, faces='xXzZ')
    b.box((X1 - 0.5, 6, 503.2), (E + 0.3, 24.4, 533.2), lime, faces='yYzZ', top=lime)
    D = (E + 0.3, 533.2), (E + 0.3, 503.2)
    dk = glazing(
        glass='#4b4f4c',
        reflect=0.2,
        grid=(0.62, 1.1),
        frame='#3c3a33',
        frame_w=0.05,
        room=1,
        lamp='#ffd9a0',
        lamp_nits=0.6,
    )
    b.wall(
        *D,
        6,
        24.4,
        lime,
        [Opening(3.1 + 5.2 * i, 11.9, 1.24, 8.8, depth=0.6, glass=dk) for i in range(5)]
        + [Opening(27.2, 6.4, 1.4, 3.4, depth=0.7, glass=dk), Opening(1.3, 6.4, 1.4, 3.4, depth=0.7, glass=dk)],
    )
    fr = group_mode(18, lime(block=(0, 0)), grid=(1.9, 1.7), flags=4, joint_depth=0.8)
    b.quad(
        (E + 0.36, 9.95, 531.6),
        (E + 0.36, 9.95, 504.8),
        (E + 0.36, 11.5, 504.8),
        (E + 0.36, 11.5, 531.6),
        fr,
        uv=[(0, 0), (26.8, 0), (26.8, 1.55), (0, 1.55)],
    )
    [
        b.sweep(
            [(E + 0.3, y, 533.2), (E + 0.3, y, 503.2)],
            [(0, -0.12), (0.14, -0.12), (0.14, 0.12), (0, 0.12)],
            lime(block=(0, 0)),
        )
        for y in (9.8, 11.65, 24.2)
    ]
    with b.at(E + 0.3, 22.1, 518.2, yaw=90):
        b.text(
            'TORONTO STOCK EXCHANGE',
            lime(block=(0, 0), color='#7c725f'),
            size=0.95,
            depth=0.05,
            font='LibreFranklin',
            weight=500,
            tracking=0.22,
        )


def plaza(lod):
    P = [
        (-228.6, 446.4),
        (-61, 446.4),
        (-61, 449.6),
        (-39.2, 449.6),
        (-39.2, 495.6),
        (-58.4, 495.6),
        (-58.4, 553.6),
        (-228.6, 553.6),
    ]
    b.prism(P, 5.5, PLAZA, granite, top=granite)
    if lod:
        return
    for k in range(1, 4):
        o, i = offset(P, 0.42 * k), offset(P, 0.42 * k - 0.42) if k > 1 else ring(P)
        b.prism(o, 5.5, PLAZA - 0.16 * k, granite)
        b.cap(Polygon(o).difference(Polygon(i)), PLAZA - 0.16 * k, granite)  # low steps on the street sides
    for k in range(1, 15):
        b.box((-214, 5.5, 553.6), (-92, PLAZA - 0.17 * k, 553.6 + 0.36 * k), granite, faces='xXYZ')
    for x, z, w, d in (
        [(-40.6, 452 + 7.6 * i, 0.0, 5.6) for i in range(5)]
        + [(-96 - 8.2 * i, 449, 6.0, 0.0) for i in range(5)]
        + [(-104 - 9 * i, 500.4, 6.4, 0) for i in range(8)]
    ):
        b.box(
            (x - max(w, 1.3) / 2, PLAZA, z - max(d, 1.3) / 2),
            (x + max(w, 1.3) / 2, PLAZA + 0.46, z + max(d, 1.3) / 2),
            bench,
        )


CAFE = rect(-163.4, 561.6, -146.6, 572.4)


def cafe(lod):
    """Glass pavilion of the restaurant on the lawn towards Wellington Street."""
    skin(b, offset(CAFE, -0.5), 6.5, 10.6, lobby(grid=(1.52, 3.6), storey=3.9, lamp_nits=0.7), v0=7.1)
    b.prism(CAFE, 10.5, 11.1, steel, top=gravel, bottom=steel)
    if not lod:
        [
            b.box((x - 0.11, 6.5, z - 0.11), (x + 0.11, 10.6, z + 0.11), steel, faces='xXzZ')
            for x in np.linspace(-163.2, -146.8, 4)
            for z in (561.8, 572.2)
        ]


def all_(lod):
    tower(lod, -149.4, 513.4, -75.0, 551.3, 15.6, 230.4, [(53.0, 60.4), (160.8, 168.2), (219.4, 230.4)], PLAZA)
    tower(lod, -204.5, 452.7, -139.3, 490.6, 15.8, 191.0, [(50.0, 57.4), (180.0, 191.0)], PLAZA)
    tower(lod, -181.3, 605.0, -126.4, 643.4, 14.4, 161.0, [(150.2, 161.0)], 4.6)
    tower(lod, -268.4, 514.1, -230.4, 561.1, 16.2, 137.2, [(127.0, 137.2)], 6.4)


for lod in (0, 1):
    k = dict(refine=4.0 if lod == 0 else False)
    with b.part('towers', lod, refine=9.0 if lod == 0 else False):
        all_(lod)
    with b.part('bay', lod, **k):
        bay_street(lod)
        link(lod)
        cafe(lod)
    with b.part('pavilion', lod, refine=3.0 if lod == 0 else False, hf=False):
        pavilion(lod)
    with b.part('plaza', lod, **k):
        plaza(lod)
with b.part('pavglass', 0, surface='landmark_clear', refine=False):
    pavilion_glass()
with b.part('names', 0, bake=False, refine=False):
    for x, z, yaw in ((-41.6, 447.6, 135), (-92, 447.4, 180)):
        with b.at(x, PLAZA, z, yaw=yaw):
            b.box((-2.1, 0, -0.2), (2.1, 1.05, 0.2), steel)
            with b.at(0, 0.45, 0.2):
                b.text(
                    'TORONTO-DOMINION CENTRE',
                    sign('sign', '#dfe3e0'),
                    size=0.19,
                    depth=0.02,
                    font='LibreFranklin',
                    weight=600,
                )
for q, y in (
    ((-144.2, 518.6, -80.2, 546.1), 230.4),
    ((-199.3, 457.9, -144.5, 485.4), 191.0),
    ((-176.1, 610.2, -131.6, 638.2), 161.0),
    ((-263.2, 519.3, -235.6, 555.9), 137.2),
    ((-58.1, 496.2, -23.2, 552.0), 140.2),
    ((-58.2, 554.4, -23.2, 573.4), 73.2),
):
    b.solid(rect(*q), y, steel(color='#222326'))
b.solid(LINK, LY, steel(color='#222326'))
b.collide(LINK, 9, 14)
b.collide(offset(CAFE, -0.4), 6, 11)
b.solid(
    [(-228.6, 446.4), (-39.2, 446.4), (-39.2, 495.6), (-58.4, 495.6), (-58.4, 553.6), (-228.6, 553.6)], PLAZA, granite
)
for q, y0, y1 in (
    ((-149.4, 513.4, -75.0, 551.3), 9, 16),
    ((-204.5, 452.7, -139.3, 490.6), 9, 16),
    ((-181.3, 605.0, -126.4, 643.4), 4, 15),
    ((-268.4, 514.1, -230.4, 561.1), 6, 16),
    ((-88.1, 448.4, -42.4, 494.1), 9, 17),
    ((-58.4, 496.0, -22.8, 573.6), 5, 20),
):
    b.collide(rect(*q), y0, y1)
b.collide(
    [(-228.6, 446.4), (-61, 446.4), (-39.2, 449.6), (-39.2, 495.6), (-58.4, 495.6), (-58.4, 553.6), (-228.6, 553.6)],
    4,
    PLAZA,
)
for x, z in ((-65, 446), (-41, 471), (-112, 549), (-172, 455)):
    b.light('spot', (x, 15.4, z), '#ffd9a0', 1400, 16, channel='soffit', inner=45, outer=80)
b.save()
