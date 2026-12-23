"""Royal Bank Plaza (1976-79): two triangular towers in folded gold mirror glass, granite slab ends, and the glazed banking hall between them.
World coordinates. Fold pattern from the OSM outlines (ways 27767624/5): small folds 3.05 m wide, big ones 6.1 m, every face at 45 degrees; levels from the City massing."""

import os, sys

sys.path[:0] = [os.path.join(os.path.dirname(__file__), '..'), os.path.dirname(__file__)]
from common import *
from towers import *

b = Landmark(
    'royal_bank_plaza',
    'Royal Bank Plaza',
    osm=[27767624, 27767625, 151519194],
    footprints=[[(-117, 592), (-29, 592), (-29, 723), (-117, 723)]],
    near=420,
    ao=6,
    ground=5.6,
)
b.channel('sign', '#ffe9c0', nits=22)

G = 1.0783
F = 3.9
S = 1.525
BASE = 17.6
gold = glazing(
    metal=0.95,
    glass='#f2ae68',
    reflect=0.42,
    grid=(G, F),
    frame='#c3c5c4',
    frame_w=0.045,
    frame_rough=0.35,
    mull_w=0.11,
    spandrel_h=0.95,
    spandrel='#e6a25a',
    spandrel_rough=0.06,
    spandrel_reflect=0.42,
    wobble=0.45,
    room=1,
    room_bays=4,
    room_depth=9,
    lit=1.0,
    blinds=0.2,
    **glow('#f2ae68', '#ffd9a4', 0.7, 0.8),
)  # redder than it looks: a pure gold turns olive where it mirrors blue sky
cap = gold(glass='#aab4b8', metal=0.5, room=0, spandrel='#99a3a8')
hall = glazing(
    glass='#56666a',
    reflect=0.24,
    grid=(1.5, 2.1),
    frame='#17191a',
    frame_w=0.05,
    room=3,
    storey=4.2,
    room_depth=16,
    lit=1.0,
    lamp='#ffe2b8',
    lamp_nits=0.42,
)
dark = glazing(
    glass='#23282a',
    reflect=0.2,
    grid=(1.52, 3.9),
    frame='#0e0f10',
    frame_w=0.05,
    room=3,
    storey=8.9,
    ceiling=1,
    room_depth=12,
    lit=1.0,
    lamp='#ffd9a6',
    lamp_nits=0.4,
)
slab = fin(
    'granite', '#b8ada4', block=(2.4, 1.95), joint=0.02, joint_dark=0.3, tone=0.05, streaks=0.3, macro=0.08, sheen=0.03
)
black = fin('granite', '#1b1b1d', block=(1.5, 1.2), joint=0.008, sheen=0.12, streaks=0.1)
steel = fin('metal_dark', '#16181a', rough=0.42)
trim = fin('steel', '#a9acac', rough=0.35)
roof = fin('roof_gravel', '#75726b')
pale = slab(block=(0, 0))


def leg(p, d, n, seq):
    out = [A3(p)]
    d, n = A3(d), A3(n)
    for c in seq:
        w = S * (2 if c == 'b' else 1)
        out += [out[-1] + (d + n) * w]
        out += [out[-1] + (d - n) * w]
    return out


def tip(p, v, w):
    v, w = A3(v) * 2 * S, A3(w) * S
    a = A3(p) + v
    return [a, a + w, a + w - v]  # corner blade: out along v, across w, back


def stairs(p, q, inner_first):  # the side toward the hall steps along both axes
    pat = [1.5, 1.5, 1.5, 2.3, 1.5, 1.5, 3.6] * 3
    p, q = A3(p), A3(q)
    n = 18
    s = np.array(pat[:n])
    s = s / s.sum()
    out = [p]
    dx, dz = q - p
    for k in s:
        out += [out[-1] + ((0, dz * k) if inner_first == 'z' else (dx * k, 0))]
        out += [out[-1] + ((dx * k, 0) if inner_first == 'z' else (0, dz * k))]
    return out


south = leg((-73.9, 714.9), (1, 0), (0, 1), 'ssbssbssbss')
south += tip(south[-1], (1, 1), (1, -1))
south += leg(south[-1], (0, -1), (1, 0), 'ssbssbssbssbss')[1:]
south += tip(south[-1], (1, -1), (-1, -1))
south += (
    [A3((-33.5, 657.2)), A3((-38.6, 658.6))]
    + stairs((-41.2, 656.4), (-76.8, 692.3), 'z')
    + [A3((-75.6, 697.6)), A3((-76.7, 700.2))]
)
south += leg((-75.4, 701.2), (0, 1), (-1, 0), 'bss')
south += tip(south[-1], (-1, 1), (1, 1))[:2]
north = leg((-98.6, 608.8), (1, 0), (0, -1), 'ssbssbssbss')
north += tip(north[-1], (1, -1), (1, 1))
north += (
    [A3((-52.4, 611.9)), A3((-54.6, 618.6))]
    + stairs((-53.9, 620.9), (-88.0, 655.3), 'x')
    + [A3((-92.6, 656.4)), A3((-96.4, 656.6))]
)
q = leg((-100.1, 653.0), (0, -1), (-1, 0), 'ssbssbssbss')
north += tip((-98.6, 654.5), (-1, 1), (-1, -1)) + q[1:] + tip(q[-1], (-1, -1), (1, -1))[:2]
FINS = [
    ([(-32.7, 655.8), (-32.7, 649.5), (-34.4, 649.5), (-41.4, 656.6), (-39.2, 658.8), (-34, 657)], 180.2, 1),
    ([(-76.9, 692.2), (-83.0, 698.7), (-83.0, 700.7), (-77.3, 700.7), (-75.2, 698.6), (-74.9, 694.2)], 180.2, -1),
    ([(-51.4, 610.6), (-45.9, 610.6), (-45.9, 612.4), (-53.7, 621.1), (-55.8, 619.0), (-53, 612.2)], 117.6, 1),
    ([(-88.2, 655.1), (-96.1, 663.5), (-97.4, 663.5), (-97.4, 657.8), (-95.3, 655.7), (-90.2, 653.1)], 117.6, -1),
]  # outline, roof of the tower, which end points outward (1 = north-east)


def core(R):
    return Polygon(ring(R)).buffer(-2.6, join_style='mitre').buffer(1.1, join_style='mitre')  # behind the folds


def towers(lod):
    for R, top, seg in ((south, 180.2, 1), (north, 117.6, 1)):
        R = ring(R)
        C = [p for p in polys(core(R))]
        C = max(C, key=lambda p: p.area)
        y0 = BASE
        skin(b, R, y0, top - 2.4, gold, G)
        skin(b, R, top - 2.4, top, cap, G)
        b.cap(Polygon(R), top - 0.05, roof) if lod else None
        if lod:
            skin(b, C, 4, y0, dark, 1.52, v0=5.2)
            continue
        I = Polygon(R).buffer(-0.35, join_style='mitre')
        I = max(polys(I), key=lambda p: p.area)
        b.cap(Polygon(R, [ring(I)]), top, trim)
        G_ = np.r_[ring(I), ring(I)[:1]][::-1]
        b.patch(np.stack([np.c_[G_[:, 0], np.full(len(G_), v), G_[:, 1]] for v in (top - 2.2, top)]), steel, crease=10)
        b.cap(I, top - 2.2, roof)
        pen = C.buffer(-7, join_style='mitre')
        b.prism(max(polys(pen), key=lambda p: p.area), top - 2.2, top + 1.6, steel, top=roof)
        b.cap(Polygon(R, [ring(C)]), y0, steel, down=True)
        b.sweep(
            np.c_[ring(R)[:, 0], np.full(len(R), y0), ring(R)[:, 1]],
            [(-0.02, -0.28), (0.1, -0.28), (0.1, 0.05), (-0.02, 0.05)],
            trim,
            closed=True,
            crease=10,
        )
        skin(b, C, 4, 13.4, dark, 1.52, v0=5.2)
        skin(b, C, 13.4, y0, black)
        # the big folds go on down to the ground as gold columns, black granite piers carry the valleys
        E = np.asarray(R)
        K = [
            k
            for k in range(len(E))
            if any(abs(np.hypot(*(E[k] - E[(k + s) % len(E)])) - 2 * S * 2**0.5) < 0.1 for s in (-1, 1))
        ]
        for k in K:
            a, m, c = E[k - 1], E[k], E[(k + 1) % len(E)]
            if min(np.hypot(*(a - m)), np.hypot(*(c - m))) > 2 * S * 2**0.5 - 0.1 and Polygon([a, m, c]).area > 5:
                skin(b, [a, m, c], 4, y0, gold, G, closed=False)
        for k in range(len(E)):  # valleys on the street sides
            a, m, c = E[k - 1], E[k], E[(k + 1) % len(E)]
            cr = np.cross(np.r_[m - a, 0], np.r_[c - m, 0])[2]
            if (
                cr > 0
                and min(np.hypot(*(a - m)), np.hypot(*(c - m))) > 2
                and (
                    abs(m[1] - 714.9) < 0.6
                    or abs(m[0] + 30.1) < 1.2
                    or abs(m[1] - 608.8) < 0.6
                    or abs(m[0] + 100.1) < 0.6
                )
            ):
                b.prism(ngon(4, 0.62, 45, *m), 4, y0, black)
    for P, top, s in FINS:  # granite blades, cut off at 60 degrees from the outer edge down to the roof
        R = ring(P)
        d = R @ (A3((1, -1)) / 2**0.5) * s
        b.prism(R, 4, np.maximum(top, top + 5.3 - 1.73 * np.maximum(d.max() - d - 1.0, 0)), slab, top=pale)


e1, e2 = A3((1, 1)) / 2**0.5, A3((-1, 1)) / 2**0.5
A0 = A3((-49.3, 616.1))
C0 = A3((-65.75, 657.45))
W0, W1, D = 17.96, 3.7, 4.3
TOP = 54.4
DROP = 4.2
Y = lambda k: 39.6 - DROP * k
sc, tc = (C0 - A0) @ e1, (C0 - A0) @ e2
P2 = lambda s, t: (
    A0 + e1 * s + e2 * t - C0
)  # hall coordinates: s along the north-east front from the north tower, t into the building


def half(lod):
    L = lambda k: W0 + W1 * k
    Rk = [0, 8.5, 12.2, 15.9, 19.6, L(4)]
    V = lambda s, t, y: (P2(s, t)[0], y, P2(s, t)[1])
    GR = 5.4 - 1.5

    def face(p, q, y0, y1):
        skin(b, [p, q], y0, y1, hall, closed=False)  # p left, q right seen from outside

    for k in range(5):
        s0, s1 = (0 if k == 0 else L(k - 1)), L(k)
        face(P2(s1, D * k), P2(s0, D * k), Y(k), TOP)
        if k < 4:
            face(P2(s1, D * (k + 1)), P2(s1, D * k), Y(k), TOP)
        a, c = Rk[k], L(k)
        n = max(1, round((c - a) / 1.5))
        h = math.hypot(D, DROP)
        b.quad(
            V(a, D * k, Y(k)),
            V(c, D * k, Y(k)),
            V(c, D * (k + 1), Y(k + 1)),
            V(a, D * (k + 1), Y(k + 1)),
            hall,
            uv=[(0, h), (n * 1.5, h), (n * 1.5, 0), (0, 0)],
        )
        if (
            np.cross(A3(V(c, D * k, Y(k))) - V(a, D * k, Y(k)), A3(V(c, D * (k + 1), Y(k + 1))) - V(a, D * k, Y(k)))[1]
            > 0
        ):
            raise SystemExit('soffit faces up')
        face(P2(Rk[k + 1], D * (k + 1)), P2(a, D * (k + 1)), GR, Y(k + 1))
        if k < 4:
            b.poly(
                [
                    V(Rk[k + 1], D * (k + 1), Y(k + 1)),
                    V(Rk[k + 1], D * (k + 2), Y(k + 2)),
                    V(Rk[k + 1], D * (k + 2), GR),
                    V(Rk[k + 1], D * (k + 1), GR),
                ],
                hall,
                up=(e1[0], 0, e1[1]),
            )
        if lod == 0:  # steel edges
            for p, q, y in ((P2(s0, D * k), P2(s1, D * k), Y(k)), (P2(s0, D * k), P2(s1, D * k), TOP)):
                b.sweep(
                    [(p[0], y, p[1]), (q[0], y, q[1])],
                    [(-0.05, -0.2), (0.16, -0.2), (0.16, 0.2), (-0.05, 0.2)],
                    steel,
                    up=(0, 1, 0),
                )
    if lod == 0:  # doors under a dark lintel
        p, q = P2(Rk[1], D - 0.06), P2(0, D - 0.06)
        skin(b, [p, q], 9.2, 10.1, steel, closed=False)
        p, q = P2(L(4), D * 5 - 0.06), P2(0 + 19.6, D * 5 - 0.06)
        skin(b, [p, q], 9.2, 10.1, steel, closed=False)


def atrium(lod):
    for yaw in (0, 180):
        with b.at(C0[0], 0, C0[1], yaw=yaw):
            half(lod)
    tN = lambda s: 0 if s < W0 else D * min(4, 1 + int((s - W0) / W1))
    cuts = sorted(
        {
            round(v, 3)
            for v in [W0 / 4 * i for i in range(5)]
            + [W0 + W1 * i for i in range(1, 5)]
            + [2 * sc - W0 + W0 / 4 * i for i in range(5)]
            if v < W0 + 0.01 or v <= 2 * sc + 0.01
        }
    )
    cuts = [c for i, c in enumerate(cuts) if i == 0 or c - cuts[i - 1] > 0.9]
    with b.at(C0[0], 0, C0[1]):
        for a, c in zip(cuts, cuts[1:]):
            m = (a + c) / 2
            t0, t1 = tN(m), 2 * tc - tN(2 * sc - m)
            V = lambda s, t, y: (P2(s, t)[0], y, P2(s, t)[1])
            H = TOP + (3.3 if c - a > 2 else 1.6)
            b.poly([V(a, t0, TOP), V(c, t0, H), V(c, t1, H), V(a, t1, TOP)], hall(room=0), up=(0, 1, 0))
            b.poly([V(c, t0, TOP), V(c, t0, H), V(c, t1, H), V(c, t1, TOP)], hall(room=0), up=(e1[0], 0, e1[1]))
            for t, s_ in ((t0, -1), (t1, 1)):
                b.poly([V(a, t, TOP), V(c, t, TOP), V(c, t, H)], hall(room=0), up=(s_ * e2[0], 0, s_ * e2[1]))
            if lod == 0:
                for t in (t0, t1):
                    for i, j in (
                        (V(a, t, TOP + 0.1), V(c, t, H)),
                        (V(c, t, H), V(c, t, TOP)),
                        (V(a, t, TOP + 0.1), V(c, t, TOP + 0.1)),
                    ):
                        b.tube([i, j], 0.16, steel, seg=4)
                b.tube([V(c, t0 - 0.6, H + 0.15), V(c, t1 + 0.6, H + 0.15)], 0.12, steel, seg=4)


DRIVE = [(-114.4, z, -113.0) for z in (597.0, 606.7, 616.4, 626.1, 635.8, 645.5, 663.0)] + [
    (-105.6, z, -104.4) for z in np.arange(597, 666, 9.7)
]  # piers of the covered drive: cars come in from Piper Street at z 654-658 and leave north


def street():
    b.box((-114.6, 12.2, 594), (-103.6, 14.2, 666.8), slab, top=roof)  # covered drive on the west side
    for x0, z, x1 in DRIVE:
        b.box((x0, 5, z), (x1, 12.2, z + 2.6), slab, faces='xXzZ')
    b.box((-104.8, 5, 593.9), (-98.1, 7.9, 601.1), slab, top=pale)
    for P, y0, y1 in (
        ([(-115.7, 718.4), (-106.3, 708.9), (-103.1, 712.2), (-112.5, 721.6)], 10.9, 12.4),
        ([(-106.3, 708.9), (-92.2, 708.9), (-95.4, 712.1), (-103.1, 712.2)], 8.2, 9.4),
    ):  # canopies of the concourse stairs
        b.prism(P, y0, y1, steel, top=roof, bottom=steel)
        [b.prism(ngon(4, 0.3, 45, *(A3(p) * 0.9 + np.mean(P, 0) * 0.1)), 4, y0, steel) for p in P]
        skin(b, offset(P, -0.7), 4.6, y0, hall, 1.5)
    for x, z, h in ((-25.6, 652.8, 11.5), (-24.2, 651.2, 11.5), (-22.8, 649.6, 11.5)):
        b.lathe([(0.09, 5.8), (0.05, 5.8 + h), (0.09, 5.85 + h), (0, 5.95 + h)], trim, 6, cx=x, cz=z)
    for x, z, yaw in ((-43.2, 606.8, 135), (-90.2, 706.4, -45)):  # name stones at the two entrances
        with b.at(x, 5.2, z, yaw=yaw):
            b.box((-1.3, 0, -0.35), (1.3, 4.6, 0.35), black)
    for k in range(9):
        c = P2(1.5 + 2.3 * k, -5.5) + C0
        b.lathe(
            [(0.62, 6), (0.8, 7), (0.72, 7), (0.66, 6.8), (0, 6.85)], black if k % 2 else pale, 10, cx=c[0], cz=c[1]
        )


for lod in (0, 1):
    with b.part('towers', lod, refine=3.0 if lod == 0 else False):
        towers(lod)
    with b.part('atrium', lod, refine=3.0 if lod == 0 else False):
        atrium(lod)
with b.part('street', 0):
    street()
with b.part('names', 0, bake=False):
    for x, z, yaw in ((-43.2, 606.8, 135), (-90.2, 706.4, -45)):
        with b.at(x, 5.2, z, yaw=yaw):
            for i, w in enumerate(('ROYAL', 'BANK', 'PLAZA')):
                with b.at(0, 3.6 - 0.42 * i, 0.35):
                    b.text(w, sign('sign', '#d9c08a'), size=0.27, depth=0.03, font='Archivo', weight=600)
for R, top in ((south, 180.2), (north, 117.6)):
    b.solid(max(polys(core(R)), key=lambda p: p.area), top, gold(kind='solid', color='#7a6a48'), inset=0)
b.solid(
    [
        tuple(P2(s, t) + C0)
        for s, t in (
            (0, 9),
            (W0, 9),
            (W0 + 14.8, 25),
            (2 * sc, 2 * tc - 9),
            (2 * sc - W0, 2 * tc - 9),
            (2 * sc - W0 - 14.8, 2 * tc - 25),
        )
    ],
    TOP,
    hall(kind='solid', color='#30383a'),
    inset=0,
)
for P, top, _ in FINS:
    b.solid(P, top, pale)
for R in (south, north):
    b.collide(
        max(
            polys(Polygon(ring(R)).buffer(1.6, join_style='mitre').buffer(-2.2, join_style='mitre').simplify(1.2)),
            key=lambda p: p.area,
        ),
        3,
        15,
    )
b.collide(
    [
        tuple(P2(s, t) + C0)
        for s, t in ((0, D), (W0 + W1 * 4, D * 5), (2 * sc, 2 * tc - D), (2 * sc - W0 - W1 * 4, 2 * tc - D * 5))
    ],
    3,
    15,
)
for P, *_ in FINS:
    b.collide(P, 3, 15)
for x0, z, x1 in DRIVE:
    b.collide(rect(x0, z, x1, z + 2.6), 4, 12)
b.save()
