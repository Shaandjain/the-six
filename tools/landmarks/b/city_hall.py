"""New City Hall (1965) and Nathan Phillips Square: two curved towers round the white council saucer, the podium with its ramp, raised walkways, the arches over the rink, stage, TORONTO sign and the December tree.
World-aligned frame: x, z are world metres, y = elevation - 75. Outlines come from the City massing (3786, 2935, 2933), storeys and details from docs/research/landmarks.md 5.2 and its photos."""

from kit import *

b = Landmark(
    'city_hall',
    'New City Hall',
    group='b',
    near=420,
    ao=6,
    ground=14.3,
    replaces=[3786, 2935, 2933],
    osm=[198500761, 237583956, 25822671, 366530364],
    footprints=[[(-216, -134), (-93, -134), (-93, 9), (-216, 9)]],
)
for n, c, nits in (
    ('soffit', '#fff1dc', 900),
    ('garland', '#ffd27a', 9000),
    ('tree', '#ffe2a8', 7000),
    ('slot', '#f2f6ff', 26000),
    ('rink', '#eaf2ff', 700),
):
    b.channel(n, c, on='night', nits=nits)
b.channel('fins', (1.9, 0.06, 0.04), on='night', show='city_hall')
b.channel('col_a', (0.75, 0.06, 0.05), on='night')
b.channel('col_b', (0.62, 0.6, 0.55), on='night')
SIGN = [
    'wheel',
    'T1',
    'O1',
    'R',
    'O2',
    'N',
    'T2',
    'O3',
    'leaf',
]  # src/landmarks/b/shows.ts animates these and the horns
for n in SIGN:
    b.channel('sg_' + n, (1.6, 1.6, 1.7), on='night')

pre = fin('precast', '#b3ada1', streaks=0.5, grime=0.6, macro=0.13, macro_size=11, hue=0.4)
rib = pre(
    rib=0.17, rib_shape=1, rib_slope=0.42, block=(0, 3.45), joint=0.014, joint_dark=0.22, flood='fins', streaks=0.6
)
face = pre(color='#a69f92', block=(0, 3.45), joint=0.012, joint_dark=0.2, streaks=0.35)
slab = pre(color='#aaa395')
hoop = pre(color='#b9b3a6', streaks=0.7, flood='fins')
edge = pre(color='#8f897d', streaks=0.2, flood='flood')
deck = fin('concrete', '#9a958a', block=(1.5, 1.5), joint=0.02, streaks=0.0, grime=0.5)
void = fin('metal_dark', '#141312')
roof = fin('roof_gravel', '#6d6a63')
alu = fin('metal_panel', '#8c8880', rough=0.45)
dark = fin('metal_dark', '#3a2f27', rough=0.55)
louvre = fin('metal_dark', '#4a3c31', rib=0.33, rib_shape=1, rib_slope=0.9, rough=0.5)
office = glazing(
    grid=(2.0, 3.45),
    frame='#6f6b64',
    frame_w=0.05,
    glass='#7f8f8b',
    reflect=0.3,
    room=1,
    room_bays=2,
    room_depth=6.5,
    lit=1.3,
    blinds=0.5,
    lamp='#eef5ff',
    lamp_nits=1.7,
    wobble=0.35,
)
stair = glazing(
    grid=(2.0, 1.725),
    frame='#8f9189',
    frame_w=0.04,
    mull_w=0.07,
    glass='#66756f',
    reflect=0.22,
    room=4,
    lit=1.0,
    lamp='#eef4ff',
    lamp_nits=1.7,
    spandrel_h=0.3,
    spandrel='#2f3331',
)
white = fin('metal_panel', '#d9d7d0', rough=0.5, streaks=0.2, block=(2.4, 2.4), joint=0.02, joint_dark=0.25)
steel = fin('metal_panel', '#d6d8d8', rough=0.4, streaks=0.1)

# ---- towers: outlines run left to right as seen from outside; tips = sharp corners of the horns before rounding
E_OUT = [
    (-117.5, -140.2),
    (-114.7, -145.6),
    (-110.9, -153.6),
    (-108.6, -159.3),
    (-107.3, -163.6),
    (-106.4, -168),
    (-105.9, -172.5),
    (-105.9, -176.6),
    (-106.4, -180),
    (-107.2, -183.4),
    (-108.5, -186.6),
    (-110.3, -190),
    (-112.7, -193.2),
    (-115.3, -196.1),
    (-118.3, -198.7),
    (-121.5, -201.1),
    (-125, -203.4),
    (-129.9, -206.3),
    (-135, -208.8),
    (-140.2, -210.9),
    (-144.5, -212.5),
]
E_IN = [
    (-146.5, -202.6),
    (-140.7, -199.6),
    (-137.7, -198),
    (-134.2, -195.6),
    (-130.9, -193),
    (-128, -190.1),
    (-125.3, -186.9),
    (-123.1, -183.4),
    (-121.6, -180.3),
    (-120.6, -177),
    (-119.9, -173.6),
    (-119.6, -170.1),
    (-119.7, -166.9),
    (-120.5, -162),
    (-121.7, -157.2),
    (-123.2, -152.5),
    (-126.1, -145.6),
]
W_OUT = [
    (-161.1, -208.7),
    (-164.1, -207.1),
    (-168.8, -204.3),
    (-173, -201.5),
    (-176.9, -198.4),
    (-180.6, -195),
    (-184, -191.3),
    (-186.2, -187.8),
    (-187.7, -184.7),
    (-188.7, -181.5),
    (-189.4, -178.2),
    (-189.7, -174.9),
    (-189.7, -172.2),
    (-189.1, -167.6),
    (-188.2, -163.1),
    (-186.9, -158.6),
    (-183, -147.1),
]
W_IN = [
    (-174.3, -152.4),
    (-176.5, -161.2),
    (-177.1, -163.5),
    (-177.6, -166.9),
    (-177.7, -170.3),
    (-177.4, -173.7),
    (-176.7, -177.1),
    (-175.6, -180.3),
    (-173.6, -184.5),
    (-171.6, -187.5),
    (-169.3, -190.3),
    (-166.7, -192.7),
    (-162.3, -195.9),
    (-157.9, -199.3),
]
# top    shell start       its corner        outside its corner        shell end         inner face  back corners
# before and after it    blank ends  storeys from the top: louvres, offices, louvres, offices
TOWERS = [
    (
        115.8,
        (-124.1, -142.3),
        (-119.04, -137.24),
        E_OUT,
        (-146.4, -213.2),
        (-147.0, -206.1),
        E_IN,
        (-145.1, -205.0),
        (-123.2, -144.5),
        (6.2, 1.2),
        (2.5, 12, 2, 9),
    ),
    (
        95.7,
        (-157.7, -203.2),
        (-159.6, -209.5),
        W_OUT,
        (-182.3, -145.1),
        (-176.7, -149.2),
        W_IN,
        (-177.2, -151.8),
        (-159.6, -201.8),
        (1.2, 6.0),
        (2.5, 8, 2, 7),
    ),
]
F, POD, FOOT = 3.45, 23.1, 22.8  # storey, podium roof, foot of the walls just under it


def post(p, line, y0, y1, w, d, f):
    """mullion on a curved face: three quads between the glass and the slab edge"""
    i = min(max(int(np.argmin(np.hypot(*(line - p).T))), 1), len(line) - 2)
    t = unit(line[i + 1] - line[i - 1])
    n = A3((-t[1], t[0]))
    a, c = p - t * w / 2 - n * 0.34, p + t * w / 2 - n * 0.34
    q = [a, a + n * d, c + n * d, c]
    for u, v in zip(q, q[1:]):
        b.quad((u[0], y0, u[1]), (v[0], y0, v[1]), (v[0], y1, v[1]), (u[0], y1, u[1]), f)


def shell_lod0(q, H):
    """precast units 1.36 m wide with a deep groove between them, in three lifts"""
    L0 = run_len(q)
    L = L0[-1]
    n = round(L / 1.36)
    P = L / n
    s = np.append((np.arange(n)[:, None] * P + [0, 0.29, 0.34, P - 0.05]).ravel(), L)
    d = np.append(np.tile([-0.16, -0.16, 0, 0], n), -0.16)
    nn = normals(q)
    g = sample(q, s) + unit(np.c_[np.interp(s, L0, nn[:, 0]), np.interp(s, L0, nn[:, 1])]) * d[:, None]
    rings = [POD + k * (H - POD) for k in (0.27, 0.62)]
    e = [FOOT] + [y + o for y in rings for o in (-0.5, 0.5)] + [H]
    for y0, y1 in zip(e[::2], e[1::2]):
        Y = [y0, y0 + 0.7, *np.linspace(y0, y1, max(2, round((y1 - y0) / 7)) + 1)[1:-1], y1 - 0.7, y1]
        b.patch(
            np.stack([up3(g, y) for y in Y]), rib, crease=20, uv=np.stack([np.c_[s, np.full(len(s), y)] for y in Y])
        )  # rows for the light bake
    for y in rings:
        band(b, q, y - 0.5, y + 0.5, 0.06, hoop, back=-0.17)


def skin(q, y0, y1, f, w):
    b.patch(
        np.stack([up3(q, y0), up3(q, y1)]),
        f,
        crease=20,
        uv=np.stack([np.c_[np.arange(len(q)) * w, np.full(len(q), v)] for v in (0, y1 - y0)]),
    )  # uv starts at a floor line and a mullion


def tower(top, a, ta, out, tc, c, inn, ba, bc, blank, stack, lod):
    east = out is E_OUT
    o = spline(out, 1.5 if lod == 0 else 4.0)
    shell = np.concatenate([[a], round_corner(a, ta, o[1], 1.9), o[2:-2], round_corner(o[-2], tc, c, 1.9), [c]])
    inner = spline(inn, 2.0)
    H = top - 2.1
    with b.part('shell', lod=lod, refine=False):
        shell_lod0(shell, H) if lod == 0 else b.patch(
            np.stack([up3(shell, y) for y in np.linspace(FOOT, H, 9)]), rib(rib=1.36, rib_slope=0.5), crease=20
        )
    with b.part('inner', lod=lod, refine=4.0 if lod == 0 else False):
        L = run_len(inner)[-1]
        s0, s1 = blank[0], L - blank[1]
        n = max(1, round((s1 - s0) / 2))
        w = (s1 - s0) / n
        q = sample(inner, np.linspace(s0, s1, n + 1))
        for lo, hi in ((0, s0), (s1, L)):
            strip(b, sample(inner, np.linspace(lo, hi, 5)), FOOT, H, face, u0=lo)
        south, north = ((inn[-1], bc), (ba, inn[0])) if east else ((ba, inn[0]), (inn[-1], bc))
        strip(b, north, FOOT, H, face)  # end walls; the southern one is a pier and the glazed stair
        S = run_len(south)[-1]
        pier, slot = ((0, 1.25), (1.25, S)) if east else ((S - 1.25, S), (0, S - 1.25))
        strip(b, sample(south, pier), FOOT, H, face)
        g = sample(south, slot)
        strip(b, push(g, -0.3), FOOT, H, stair(grid=(slot[1] - slot[0], F / 2), mull=(2, 1)))
        for k in (0, 1):
            e = [g[k], push(g, -0.3)[k]]
            strip(b, e if k == 0 else e[::-1], FOOT, H, face)
        for p, f in zip(((bc, a), (c, ba)) if east else ((c, ba), (bc, a)), (face, stair(grid=(2.3, F / 2)))):
            strip(b, p, FOOT, H, f)  # returns between inner face and shell: south, north
        y = H
        gl = office(grid=(w, F))
        for i, m in enumerate(stack):
            y1 = y
            y = y - m * F if lod == 0 or i < 3 else FOOT
            back = push(q, -0.34)
            if lod:
                skin(
                    q,
                    y,
                    y1,
                    gl(spandrel_h=1.0, spandrel='#a69f92', spandrel_rough=0.8, spandrel_reflect=0.0)
                    if i % 2
                    else louvre,
                    w,
                )
                continue
            if i % 2:
                skin(back, y, y1, gl, w)
                [post(p, inner, y, y1, 0.09, 0.16, alu) for p in q[1:-1]]
            else:
                strip(b, back, y, y1, louvre)
                [
                    post(p, inner, y, y1, 0.1, 0.2, dark if j % 2 else slab)
                    for j, p in enumerate(sample(inner, np.linspace(s0, s1, 2 * n + 1))[1:-1])
                ]
            for f in range(int(m) if i % 2 else 1):
                band(b, q, y + f * F, y + f * F + 1.0, 0, slab, back=-0.34)
        if lod == 0:
            strip(b, q, FOOT, y, face)
    plan = Polygon(np.concatenate([shell, [ba], inner, [bc]])).buffer(0)
    plan = max(polys(plan), key=lambda p: p.area)
    with b.part('roof', lod=lod, refine=False):
        e = plan.buffer(0.5, join_style='mitre', mitre_limit=2).simplify(0.06 if lod == 0 else 0.3)
        b.cap(plan, H, void)
        b.prism(plan.buffer(-0.8).simplify(0.1), H, top - 0.9, void)
        b.prism(e, top - 0.9, top, edge, bottom=edge)
        i = e.buffer(-0.7).simplify(0.1)
        b.cap(e.difference(i), top, slab)
        b.cap(i, top - 0.05, roof)
        for t in (-14, -4, 9) if lod == 0 else ():
            p = sample(inner, [run_len(inner)[-1] / 2 + t])[0]
            p = p + unit(p - (-148.7, -169.75)) * 6.2
            b.box((p[0] - 2, top - 0.05, p[1] - 1.6), (p[0] + 2, top + 1.9, p[1] + 1.6), alu(color='#7d7a74'))
    if lod:
        b.solid(plan, H, face, inset=0.6)


for lod in (0, 1):
    [tower(*t, lod) for t in TOWERS]
with b.part('lamps', lod=0, bake=False, refine=False):  # flood lamp at the head of each glazed stair, shining down it
    for x, z, y in ((-124.1, -144.2, 112.9), (-176.3, -151.3, 92.8)):
        b.box((x - 0.45, y - 0.3, z - 0.25), (x + 0.45, y + 0.3, z + 0.25), led('slot', bright=0.6))
        b.spark((x, y, z + 0.4), 'slot', 0.7, dir=(0, -0.35, 1))
        b.flood((x, y - 0.3, z + 1.4), (0, -1, -0.12), 4500, 26, 45, 85)
for x, z, cx, cz, cd in (
    (-124.5, -133.4, -121.6, -139.8, 1.0),
    (-118.2, -131.6, -119.2, -138.4, 1.0),
    (-111.8, -136.2, -116.4, -142.2, 1.0),
    (-185.6, -139.6, -181.6, -146.2, 1.0),
    (-178.2, -141.2, -178.6, -147.8, 1.0),
    (-191.5, -144.8, -184.2, -150.6, 1.0),
    (-196.0, -154.0, -186.7, -158.1, 0.9),
    (-197.5, -165, -188.6, -165.1, 0.8),
):
    d = unit(A3((cx - x, 0, cz - z)))
    b.flood((x, POD + 0.4, z), d * 0.13 + (0, 1, 0), 1.7e5 * cd, 95, 8, 30)
    b.flood(
        (x, POD + 0.4, z), d * 0.75 + (0, 1, 0), 5.5e3 * cd, 40, 22, 40
    )  # coloured wash on the horns: a narrow beam up, a wide one for the foot

# ---- saucer
CX, CZ, h = -148.7, -169.75, 15.4


def saucer(lod):
    L = lambda p, f, **k: b.lathe(p, f, 72 if lod == 0 else 28, cx=CX, cz=CZ, **k)
    L(
        [(13, FOOT), (13, h + 13)],
        glazing(
            grid=(1.7, 2.6),
            frame='#4b473f',
            frame_w=0.05,
            glass='#56645f',
            reflect=0.25,
            room=3,
            storey=4,
            lit=0.8,
            lamp_nits=0.7,
        ),
        radius_uv=13,
    )
    L(
        [
            (13, h + 13),
            (13.6, h + 13.05),
            (15.6, h + 13.5),
            (17.6, h + 14.2),
            (18.9, h + 14.7),
            (18.9, h + 14.95),
            (18.3, h + 15),
        ],
        slab(streaks=0.3, color='#8e877a'),
    )
    L(
        [(18.3, h + 15), (20.4, h + 17.5)],
        glazing(
            grid=(2.55, 9),
            frame='#3b382f',
            frame_w=0.06,
            glass='#59645e',
            reflect=0.25,
            room=4,
            lit=0.55,
            lamp='#fff2dd',
            lamp_nits=0.8,
        ),
        radius_uv=19,
    )
    L(
        [(20.2, h + 17.5), (23.35, h + 17.35), (23.7, h + 17.5), (23.7, h + 17.95), (23.4, h + 18.02)],
        white(block=(0, 0), color='#c9c5ba'),
    )
    r = np.linspace(23.4, 0.05, 16 if lod == 0 else 7)
    L([(x, h + 18.02 + 6.2 * (1 - (x / 23.4) ** 2) ** 0.92) for x in r], white, radius_uv=16)
    if lod:
        return
    for k in range(46):
        a0, a1 = math.pi * (k // 2) / 11.5, math.pi * (k // 2) / 11.5 + (k % 2 * 2 - 1) * math.pi / 23
        b.sweep(
            [
                (CX + 18.6 * math.cos(a0), h + 14.85, CZ + 18.6 * math.sin(a0)),
                (CX + 23.2 * math.cos(a1), h + 17.45, CZ + 23.2 * math.sin(a1)),
            ],
            [(-0.16, -0.2), (0.16, -0.2), (0.16, 0.2), (-0.16, 0.2)],
            slab(color='#6d675c'),
            caps=False,
        )
    b.lathe([(0.35, h + 24), (0.35, h + 26), (0.05, h + 26.2)], alu, 10, cx=CX, cz=CZ)


for lod in (0, 1):
    with b.part('saucer', lod=lod, refine=False):
        saucer(lod)
b.solid(ngon(40, 19.5, cx=CX, cz=CZ), h + 17.6, white)

# ---- podium: overhang line, glass wall 4.2 m behind it, round columns; the ramp climbs along the curved edge from the
# square to the roof
FRONT = A3([(-206.3, -128.5), (-126.8, -109)])
ARC = [
    (-126.7, -118.8),
    (-122.5, -117.9),
    (-118.5, -116.6),
    (-114.7, -114.9),
    (-111, -112.9),
    (-106.4, -109.6),
    (-103.3, -106.7),
    (-100.4, -103.5),
    (-97.8, -100.1),
    (-95.5, -96.5),
    (-93.6, -92.6),
    (-92.6, -90),
]
PO = Polygon(
    [
        *FRONT,
        *spline(ARC, 3.0, 0.05),
        (-92.5, -110.7),
        (-92.8, -137.1),
        (-90.6, -137.2),
        (-90.8, -227.7),
        (-206.5, -227.9),
    ]
)
SO, TOP, BASE = 20.5, 23.7, 13.2
hall = PO.buffer(-4.2, join_style='mitre').simplify(0.05)
lobby = glazing(
    grid=(1.7, 3.1),
    frame='#3d3a34',
    frame_w=0.05,
    mull_w=0.05,
    glass='#6d7a76',
    reflect=0.2,
    room=3,
    storey=6.2,
    room_bays=5,
    room_depth=14,
    lit=1.15,
    lamp='#fff0dc',
    lamp_nits=1.15,
)
door = glazing(
    grid=(0.95, 2.5),
    frame='#6b2c17',
    frame_w=0.2,
    glass='#6b4a38',
    reflect=0.12,
    room=4,
    lit=1.0,
    lamp='#ffc98a',
    lamp_nits=1.0,
)


def fascia(lod):
    b.prism(
        PO.simplify(0.03 if lod == 0 else 0.5),
        SO,
        TOP,
        pre(streaks=0.75),
        bottom=slab(color='#a7a092', streaks=0.0, grime=0.35),
    )
    parapet(b, PO, POD, TOP, 0.45, pre)
    b.cap(PO.buffer(-0.45, join_style='mitre'), POD, deck(block=(3.0, 3.0)))
    for g, c in (
        (
            [
                (-201.5, -143.8),
                (-183.8, -144),
                (-179.4, -135.3),
                (-185.9, -135.1),
                (-186, -132.8),
                (-177.8, -132.6),
                (-175.1, -127.2),
                (-201.9, -134),
            ],
            '#5b5a3e',
        ),
        (
            [
                (-176, -144.4),
                (-168.3, -137.9),
                (-159.1, -133.8),
                (-149.2, -132.3),
                (-139.2, -133.6),
                (-139.3, -118.9),
                (-171.8, -126.6),
            ],
            '#6a5f42',
        ),
    ):
        b.cap(ring(g), POD + 0.25, fin('grass', c, macro=0.4, macro_size=4.0, streaks=0.0))  # beds of the roof garden
    b.lathe(
        [(6, POD), (6, POD + 0.5), (5.6, POD + 0.5), (0.05, POD + 0.45)],
        fin('soil', '#5a5140'),
        24,
        cx=-114.7,
        cz=-126.9,
    )


def along(d, step, sides='SAWE'):
    """points at equal steps on the overhang line moved inward by d: S = straight front, A = curved edge, W and E = the ends"""
    out = []
    lines = dict(S=FRONT, A=ARC, W=[(-206.45, -222), (-206.3, -128.5)], E=[(-92.6, -113), (-90.8, -224)])
    for k in sides:
        q = push(lines[k], -d)
        L = run_len(q)[-1]
        out += [(k, p) for p in sample(q, np.linspace(d, L - d, max(1, round((L - 2 * d) / step)) + 1))]
    return out


def podium(lod):
    b.prism(hall, BASE, SO, lobby if lod == 0 else lobby(grid=(3.4, 6.2)))
    b.wall((hall.bounds[2], -223.6), (hall.bounds[0], -223.7), BASE, SO, pre)
    if lod:
        return
    q = push(FRONT, -4.1)
    band(b, sample(q, [22, 70]), 17.1, 18.05, 0.15, slab, back=-0.1)  # gallery edge over the doors
    for i in range(9):
        p = sample(q, 38 + i * 2.05 + i // 3 * 1.6 + A3((0, 1.9)))
        yb = gy(*p[0]) - 0.1
        b.patch(
            np.stack([up3(push(p, 0.08), yb), up3(push(p, 0.08), yb + 2.5)]),
            door,
            uv=A3([[(0, 0), (1.9, 0)], [(0, 2.5), (1.9, 2.5)]]),
        )
    for i, (k, p) in enumerate(
        along(1.05, 7.6) + along(4.55, 7.6, 'SA')
    ):  # lit from below, alternately red and white in December
        y = gy(*p) - 0.3
        b.lathe(
            [(0.375, y), (0.375, SO)],
            pre(color='#aca598', streaks=0.3, flood='col_a' if i % 2 else 'col_b'),
            18,
            cx=p[0],
            cz=p[1],
        )
        b.collide(ngon(6, 0.4, cx=p[0], cz=p[1]), y, y + 3)
        if k in 'SA':
            b.flood((p[0] - 0.3, y + 0.4, p[1] + 2.2), (0, 2.0, -1), 5000, 9, 16, 40)


for lod in (0, 1):
    with b.part('podium', lod=lod, refine=1.6 if lod == 0 else 5.0, ao=5):
        fascia(lod)
        podium(lod)
b.solid(hall, POD, pre, inset=0.2)
b.collide(ring(hall.simplify(0.8)), 13, SO)
with b.part(
    'rail', lod=0, bake=False, refine=False
):  # rail and December garland on the front, downlights in groups of three under it
    P = up3(sample(FRONT + (0.15, -0.1), np.linspace(0.2, run_len(FRONT)[-1] - 0.2, 42)), TOP + 1.05)
    b.tube(P, 0.025, alu, seg=5)
    [b.box((p[0] - 0.02, TOP, p[2] - 0.02), (p[0] + 0.02, TOP + 1.05, p[2] + 0.02), alu, faces='xXzZ') for p in P[::2]]
for line, a, c, n, s in ((FRONT, 0.6, 0.6, 17, 1), (ARC, 6, 3, 7, 2)):
    q = push(line, 0.12)
    garland(
        b,
        up3(sample(q, np.linspace(a, run_len(q)[-1] - c, n + 1)), TOP - 0.35),
        'garland',
        step=0.21,
        sag=0.75,
        drop=0.55,
        size=0.035,
        seed=s,
    )
for k, p in along(1.9, 3.8, 'SA') + along(3.3, 3.8, 'SA'):
    [b.spark((p[0] + i * 0.55, SO - 0.02, p[1]), 'soffit', 0.15, dir=(0, -1, 0)) for i in (-1, 0, 1)]
for k, p in along(2.6, 13.0, 'SA'):
    b.light('spot', (p[0], SO - 0.1, p[1]), '#fff1dc', 2600, 13, channel='soffit', inner=35, outer=68)
for k, p in along(3.6, 5.2, 'SA'):
    b.flood((p[0], 15.2, p[1]), (0, 1, 0), 1800, 12, 60, 88)  # light from the hall on the soffit

# ramp: 9.8 m wide, falls 9 m on 85 m from the podium roof to the gate at (-96.6, -46.4)
RC = spline(np.concatenate([push(ARC, 4.9)[:-1], [(-95.9, -82), (-95.5, -70), (-96.1, -58), (-96.6, -46.4)]]), 3.0, 0.1)
RC[0] = (-126.78, -113.9)
rs = run_len(RC)
yd = POD + (gy(-96.6, -46.4) + 0.02 - POD) * np.clip((rs - 2) / (rs[-1] - 2), 0, 1)
FLOOR = np.array([gy(*p) for p in RC])


def ramp(lod):
    k = slice(None, None, 1 if lod == 0 else 4)
    q, y = RC[k], yd[k]
    b.sweep(
        up3(q, y),
        [
            (-4.9, -1.35),
            (4.9, -1.35),
            (4.9, 1.0),
            (4.62, 1.0),
            (4.62, -0.02),
            (-4.62, -0.02),
            (-4.62, 1.0),
            (-4.9, 1.0),
        ],
        pre(streaks=0.75),
    )
    b.patch(np.stack([up3(push(q, 4.62), y), up3(push(q, -4.62), y)]), deck(block=(0, 3.0), color='#8d887d'), crease=40)
    if lod:
        return
    for i in range(3, len(q), 3):
        if y[i] - FLOOR[i] > 3.4:
            t = unit(q[i] - q[i - 1])
            n = A3((-t[1], t[0]))
            p = [q[i] + t * u + n * v for u, v in ((-0.3, -2.2), (0.3, -2.2), (0.3, 2.2), (-0.3, 2.2))]
            b.prism(p, FLOOR[i] - 0.3, y[i] - 1.3, slab)
            b.collide(p, FLOOR[i] - 0.3, FLOOR[i] + 4)


for lod in (0, 1):
    with b.part('ramp', lod=lod, refine=2.0 if lod == 0 else False, ao=4):
        ramp(lod)
l, r, m = push(RC, 4.9), push(RC, -4.9), len(RC)
V = np.concatenate([up3(l, yd), up3(r, yd), up3(l, yd + 1), up3(r, yd + 1), up3(l, yd - 1.35), up3(r, yd - 1.35)])
i = np.arange(m - 1)
Q = lambda u, v: np.concatenate([np.c_[u + i, u + i + 1, v + i + 1], np.c_[u + i, v + i + 1, v + i]])
o = sum(map(len, b.cv))
b.cv.append(V)
b.ci.append(
    np.concatenate([Q(0, m), Q(0, 2 * m), Q(3 * m, m), Q(4 * m, 0), Q(m, 5 * m)]) + o
)  # deck, parapets and sides: you can drive up
pr = np.asarray(PO.simplify(0.6).exterior.coords)[:-1]
b.cv.append(up3(pr, POD))
b.ci.append(tri2d([pr]) + o + 6 * m)  # and onto the roof

# ---- raised walkways round the square, bridge to the hotel over Queen Street
WALK = (
    Polygon(
        [
            (-215.6, -108.8),
            (-209.6, -108.8),
            (-209.6, 1.9),
            (-87.6, 1.9),
            (-87.6, -134.7),
            (-81, -134.7),
            (-81, 8.5),
            (-215.6, 8.5),
        ]
    )
    .union(sbox(-90.7, -126, -87.5, -119.8))
    .union(sbox(-209.7, -37.8, -201.5, -33.3))
)
wc = pre(color='#a59f93', streaks=0.8)
under = slab(color='#9a9487')


def walkway(lod):
    b.prism(WALK, 18.6, 20.7, wc, bottom=under)
    parapet(b, WALK, 19.7, 20.7, 0.25, wc)
    b.cap(WALK.buffer(-0.25, join_style='mitre'), 19.7, deck)
    b.sweep(
        [(-207.55, 19.7, 8.4), (-207.55, 19.7, 23.6), (-207.55, 23.4, 29.8), (-207.55, 23.4, 63.9)],
        [(-1.45, -1.05), (1.45, -1.05), (1.45, 1.0), (1.2, 1.0), (1.2, 0), (-1.2, 0), (-1.2, 1.0), (-1.45, 1.0)],
        wc,
    )
    if lod:
        return
    for x, z, turn in (
        [(-212.6, z, 0) for z in np.arange(-105, -2, 9.4)]
        + [(x, 5.2, 1) for x in np.arange(-212.6, -84, 9.18)]
        + [(-84.3, z, 0) for z in np.arange(-131, -2, 9.2)]
        + [(-207.55, 20.5, 0), (-207.55, 31.5, 0)]
    ):
        g = gy(x, z) - 0.4
        w, d = (0.32, 0.95) if turn else (0.95, 0.32)
        q = rect(x - w, z - d, x + w, z + d)
        b.prism(q, g, 18.65 if z < 25 else 22.4, wc)
        b.collide(q, g, g + 4)


for lod in (0, 1):
    with b.part('walkway', lod=lod, refine=2.5 if lod == 0 else False, ao=5):
        walkway(lod)

# ---- rink: kerb with a line of light, three arches, the pavilion with skate rental and snack bar
X0, Z0, X1, Z1 = -167.35, -39.9, -112.55, -9.9
g0 = gy(-140, -25)
granite = fin('granite', '#8b8a86', rough=0.5)


def arches(lod):
    for x in (-135.55, -127.05, -118.65):
        z0, z1, y0 = -43.8, -5.2, gy(x, -43) - 0.35
        r, s = 23.1 - y0, (z1 - z0) / 2
        R = (s * s + r * r) / (2 * r)
        a = math.asin(s / R)
        t = np.linspace(-a, a, 41 if lod == 0 else 13)
        G = []
        mid = A3((x, y0 + r - R, (z0 + z1) / 2))
        for k in t:
            e, w, n = 0.42 + 0.22 * abs(k / a) ** 3, 0.72 + 0.12 * abs(k / a) ** 3, A3((0, math.cos(k), math.sin(k)))
            m = mid + n * (R - 0.45)
            G.append([m + (-w, 0, 0) - n * e, m + (w, 0, 0) - n * e, m + (w, 0, 0) + n * e, m + (-w, 0, 0) + n * e])
        b.patch(np.stack(G).transpose(1, 0, 2), slab(streaks=0.3), wrap_v=True, crease=30)
        for k in t[3:-3:2] if lod == 0 else ():
            n, u = A3((0, math.cos(k), math.sin(k))), A3((0, -math.sin(k), math.cos(k)))
            m = mid + n * (R - 0.45 - 0.435)
            [
                b.quad(
                    m + (c - 0.16, 0, 0) - u * 0.17,
                    m + (c + 0.16, 0, 0) - u * 0.17,
                    m + (c + 0.16, 0, 0) + u * 0.17,
                    m + (c - 0.16, 0, 0) + u * 0.17,
                    void,
                    n=[-n] * 4,
                )
                for c in (-0.3, 0.3)
            ]  # lamp pockets in the soffit
        for z in (z0, z1) if lod == 0 else ():
            g = gy(x, z)
            b.collide(rect(x - 0.9, z - 1.6, x + 0.9, z + 1.6), g - 0.5, g + 4)


def kerb():
    o, i = sbox(X0 - 0.55, Z0 - 0.55, X1 + 0.55, Z1 + 0.55), sbox(X0, Z0, X1, Z1)
    b.prism(o, g0 - 0.5, g0 + 0.34, granite)
    parapet(b, o, g0 - 0.5, g0 + 0.34, 0.55, granite)
    for x0, x1 in ((-166.6, -149), (-147.6, -137.6), (-133.6, -129), (-125, -120.6), (-116.8, -113.2)):
        b.box((x0, g0 + 0.2, Z0 - 0.01), (x1, g0 + 0.27, Z0 + 0.03), led('rink', color='#d8dce0'), faces='xXYyZ')
    for z0, z1 in ((-38.6, -26), (-24.6, -11)):
        b.box((X0 - 0.01, g0 + 0.2, z0), (X0 + 0.03, g0 + 0.27, z1), led('rink', color='#d8dce0'), faces='zZYyX')


for lod in (0, 1):
    with b.part('rink', lod=lod, refine=False, ao=4):
        arches(lod)
        kerb() if lod == 0 else None
for q in (
    rect(X0 - 0.55, Z0 - 0.55, X1 + 0.55, Z0),
    rect(X0 - 0.55, Z1, X1 + 0.55, Z1 + 0.55),
    rect(X0 - 0.55, Z0, X0, Z1),
    rect(X1, Z0, X1 + 0.55, Z1),
):
    b.collide(q, g0 - 0.5, g0 + 0.34)
for x in (-157, -141, -123):
    b.light('tube', (x, g0 + 0.6, Z0 + 0.8), '#eaf2ff', 420, 12, channel='rink', dir=(1, 0, 0), half=5.0)


def pavilion(lod):
    gl = glazing(
        grid=(1.9, 2.9),
        frame='#3a3833',
        frame_w=0.07,
        glass='#6d7a76',
        reflect=0.2,
        room=3,
        storey=3.2,
        room_bays=3,
        room_depth=6,
        lit=1.1,
        lamp='#ffe9c8',
        lamp_nits=1.2,
    )
    for x0, z0, x1, z1 in ((-201.6, -38, -184.4, -28.8), (-201.7, -22.9, -182.7, -11.7)):
        [
            b.wall(p, q, 13.6, 18.7, f)
            for p, q, f in (
                ((x0, z1), (x1, z1), gl),
                ((x1, z1), (x1, z0), gl),
                ((x1, z0), (x0, z0), slab),
                ((x0, z0), (x0, z1), slab),
            )
        ]
        b.collide(rect(x0, z0, x1, z1), 13, 19)
    p = sbox(-201.8, -38.1, -182.6, -11.5)
    b.prism(p, 18.6, 20.7, wc, bottom=under)
    parapet(b, p, 19.7, 20.7, 0.25, wc)
    b.cap(p, 19.7, deck)
    b.box(
        (-198.9, 19.7, -22.9),
        (-187.5, 22.6, -17.3),
        glazing(grid=(1.9, 2.9), glass='#6d7a76', reflect=0.25, room=4, lit=0.5, lamp_nits=0.8),
        faces='xXzZY',
        top=roof,
    )


for lod in (0, 1):
    with b.part('pavilion', lod=lod, refine=2.0 if lod == 0 else False):
        pavilion(lod)


# ---- stage: glass roof on white tubes bent into triangles
def stage(lod):
    tube = [(-0.34, -0.34), (0.34, -0.34), (0.34, 0.34), (-0.34, 0.34)]
    b.prism(rect(-208, -89.6, -183.4, -71), 13.8, 17.0, slab, top=fin('wood', '#5c4a38', block=(0, 0.16), joint=0.01))
    parapet(b, sbox(-202.3, -88.6, -180, -72.1), 24.6, 25.7, 0.5, steel)
    b.prism(rect(-202.3, -88.6, -180, -72.1), 24.6, 25.7, steel)
    b.cap(
        rect(-202.3, -88.6, -180.2, -72.1),
        25.9,
        fin('metal_panel', '#a9b4b2', rough=0.2, sheen=0.3, block=(1.1, 1.1), joint=0.09, joint_dark=-0.6),
    )
    b.cap(
        rect(-202.3, -88.6, -180.2, -72.1),
        25.68,
        fin('metal_panel', '#8f9996', block=(1.1, 1.1), joint=0.12, joint_dark=-0.7),
        down=True,
    )
    for z in (-88.3, -72.4) if lod == 0 else (-72.4,):
        for p, q in (
            ((-201.6, 25.1), (-194.2, 14.0)),
            ((-190.8, 14.0), (-180.6, 25.1)),
            ((-194.2, 14.0), (-190.8, 14.0)),
        ):
            b.sweep([(*p, z), (*q, z)], tube, steel)
    if lod:
        return
    for z in (-88.3, -72.4):
        b.collide(rect(-195, z - 0.6, -190, z + 0.6), 13.5, 18)
        [
            b.sweep([(xa, 25.0, z), (xc, 14.6, -80.2)], A3(tube) * 0.6, steel)
            for xa, xc in ((-201.6, -196.0), (-180.6, -186.0))
        ]
    b.collide(rect(-208, -89.6, -183.4, -71), 13, 17)


for lod in (0, 1):
    with b.part('stage', lod=lod, refine=False):
        stage(lod)

# ---- the sign: medicine wheel, seven letters of 3 m, maple leaf; every piece has its own colour channel, the sides
# wear coloured vinyl
SX, SZ = -168.0, -45.2
sy = gy(-152, -45) + 0.42
vinyl = lambda c: fin('metal_panel', c, rough=0.35, streaks=0.1, macro=0.5, macro_size=1.2)
lit = lambda n: sign('sg_' + n, '#dcdcda', rough=0.3)
LEAF = [
    (0, -0.95),
    (0.055, -0.95),
    (0.04, -0.42),
    (0.38, -0.5),
    (0.32, -0.36),
    (0.78, -0.02),
    (0.68, 0.05),
    (0.76, 0.32),
    (0.52, 0.27),
    (0.46, 0.4),
    (0.24, 0.16),
    (0.32, 0.66),
    (0.17, 0.57),
    (0, 0.95),
]


def torontosign(lod):
    for n, x, c in zip(
        SIGN[1:8],
        (4.98, 8.05, 11.25, 14.38, 17.78, 20.9, 24.13),
        ('#3b2f7a', '#223f8f', '#a3223c', '#c0283f', '#26408f', '#9c2036', '#3d3c86'),
    ):
        with b.at(SX, sy, SZ):
            b.text(n[0], lit(n), size=3.0, depth=0.9, font='Archivo', weight=800, side=vinyl(c), x=x, back=lod == 0)
    with b.at(SX + 1.65, sy + 1.62, SZ):
        n = 40 if lod == 0 else 16
        t = np.radians(np.linspace(0, 360, n + 1))
        b.patch(
            np.stack([np.c_[1.6 * np.cos(t), 1.6 * np.sin(t), np.full(n + 1, z)] for z in (0, 0.9)]),
            vinyl('#e6e6e2'),
            crease=40,
        )
        for k, c in enumerate(('#c8a000', '#e8e8e4', '#101010', '#b01818')):
            t = np.radians(np.linspace(k * 90 - 45, k * 90 + 45, n // 4 + 1))
            b.poly(
                [(0, 0, 0.9), *np.c_[1.6 * np.cos(t), 1.6 * np.sin(t), np.full(len(t), 0.9)]],
                led('sg_wheel', color='#e0e0dc').t(c),
                up=(0, 0, 1),
            )
    with b.at(SX + 28.4, sy, SZ):
        q = [(u * 2.3, (v + 0.95) * 1.78) for u, v in LEAF]
        q += [(-u, v) for u, v in q[-2:0:-1]]
        b.poly([(u, v, 0.9) for u, v in q], lit('leaf'), up=(0, 0, 1))
        r = closed(q)
        b.patch(np.stack([np.c_[r, np.full(len(r), z)] for z in (0, 0.9)]), vinyl('#a3223c'), crease=30)


for lod in (0, 1):
    with b.part('sign', lod=lod, bake=False, refine=False):
        torontosign(lod)
with b.part('plinth', lod=0):
    b.box((SX - 0.5, sy - 0.9, SZ - 0.5), (SX + 31, sy, SZ + 1.5), fin('concrete', '#83807a'), faces='xXzZY')
b.collide(rect(SX - 0.5, SZ - 0.5, SX + 31, SZ + 1.5), sy - 1, sy + 3)
for x, n in ((SX + 5, 'T1'), (SX + 14.4, 'O2'), (SX + 24, 'O3')):
    b.light('point', (x, sy + 1.3, SZ + 3.2), '#ffffff', 1500, 26, channel='sg_' + n, size=1.5)

# ---- December tree and Henry Moore's Archer
tx, tz = -145.0, -74.2
ty = gy(tx, tz)
needles = fin('grass', '#22381f', rough=0.8, streaks=0.0, macro=0.3)
red, silver = (
    fin('metal_panel', '#a01218', rough=0.22, sheen=0.3, streaks=0.0),
    fin('steel', '#b9bcc0', rough=0.2, streaks=0.0),
)
with b.part('tree', lod=0, refine=False, ao=1.6):
    spruce(b, tx, ty, tz, 17, needles, lights='tree', balls=(red, silver, silver), per_m2=4.2)
    with b.at(tx, ty + 17, tz):
        b.lathe(
            [(0.02, -0.6), (0.14, -0.2), (0.09, 0.1), (0.2, 0.5), (0.02, 1.6)],
            fin('steel', '#c9a24a', rough=0.25, streaks=0.0),
            8,
        )
    b.prism(
        ngon(12, 5.2, cx=tx, cz=tz),
        ty - 0.3,
        ty + 1.0,
        fin('wood_painted', '#8f959a', block=(0, 0.34), joint=0.05),
        top=fin('concrete', '#7d7a74'),
        crease=10,
    )
with b.part('tree', lod=1, refine=False):
    b.lathe([(3.9, ty + 1), (2.7, ty + 5.5), (1.3, ty + 11.5), (0.05, ty + 17)], needles, 9, cx=tx, cz=tz)
b.collide(ngon(12, 5.2, cx=tx, cz=tz), ty - 0.5, ty + 2)
b.light('point', (tx, ty + 3, tz + 4.6), '#ffe2a8', 260, 16, channel='tree', size=1.0)
with b.part('archer', lod=0):
    x, z = -174.2, -101.4
    g = gy(x, z)
    bronze = fin('steel', '#3f3a2e', rough=0.38, streaks=0.2, macro=0.3)
    b.prism(rect(x - 2, z - 1.1, x + 2, z + 1.1), g - 0.3, g + 0.75, fin('granite', '#4a4845'), top=granite)
    b.collide(rect(x - 2, z - 1.1, x + 2, z + 1.1), g - 0.3, g + 3)
    for cx, cy, cz, sx, sy_, s_z, bend, seed in (
        (-1.05, 2.05, 0, 0.72, 1.3, 0.62, -0.5, 0.4),
        (1.0, 1.95, 0.1, 0.66, 1.2, 0.55, 0.55, 2.0),
        (0, 2.9, 0, 1.25, 0.45, 0.5, 0, 1.0),
    ):
        U, V = np.meshgrid(-np.linspace(0, 2 * np.pi, 21), np.linspace(-np.pi / 2, np.pi / 2, 13))
        r = 1 + 0.16 * np.sin(2 * U + seed) * np.cos(V) + 0.1 * np.sin(3 * V + seed)
        X, Y, Z = np.cos(V) * np.cos(U) * r, np.sin(V) * r, np.cos(V) * np.sin(U) * r
        b.patch(
            np.stack([x + cx + sx * X + bend * (Y * Y - 0.3), g + cy + sy_ * Y, z + cz + s_z * Z], 2), bronze, crease=80
        )
finish(b)
