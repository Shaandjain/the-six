"""Ontario Legislative Building in Queen's Park, end of the view up University Avenue: brown sandstone, four domed towers round a steep slate roof, triple entrance arch, two long wings with end pavilions.
Footprint, roof lines and the windows of the south front come from the City's massing model, details from photographs. World metres."""

from kit import *

b = Landmark(
    'legislature', 'Ontario Legislative Building', 'c', ground=33.1, near=560.0, ao=6.0, replaces=[2486], osm=[15089986]
)
G, CX = 31.6, -457.9
b.channel('flood', (0.93, 0.97, 1.0), on='street')
b.channel('amber', (1.0, 0.50, 0.15), on='street')
b.channel('line', (0.12, 0.75, 1.0), on='street', nits=160)
b.channel('lamps', (1.0, 0.80, 0.52), on='street', nits=2600)
rock = rubble('#876c60', 0.62, 0.33, 0.75, streaks=0.35)
plain = rubble('#83695d', 0.8, 0.36, 0.35, tone=0.1)
dress = fin(
    'limestone', '#785d52', block=(1.1, 0.5), joint=0.008, joint_dark=0.3, tone=0.07, hue=0.4, streaks=0.35, grime=0.55
)
vous = dress(block=(0.42, 30.0), tone=0.12, joint=0.014)
low, ldress, lvous = rock(flood='amber'), dress(flood='amber'), vous(flood='amber')
slate = fin('roof_shingle', '#474a4e', flood='line')
copper = fin('copper', '#64796b', metal=0.0, rough=0.6, rib=0.52, rib_shape=2, streaks=0.45)
lead = fin('metal_dark', '#4c5250', rough=0.6, metal=0.2)
win = panes(
    0.72, 1.15, frame_w=0.022, frame='#3a2b22', room_bays=5, lamp='#ffe0ae', lamp_nits=1.1, blinds=0.55, lit=0.45
)
sash = fin('wood_painted', '#3b2c24', rough=0.5)
dark = fin('metal_dark', '#101112', rough=0.8)
W = dict(mull=(2, 2))
A = dict(arch=True, mull=(1, 2))
A2 = dict(arch=True, mull=(2, 2), hood=0.42, hoodf=vous)


def belts(r, ys, d=0.22, h=0.34, f=dress):
    for y in ys:
        b.cornice(rect(*r), y, [(0, 0), (d * 0.4, 0), (d, h * 0.45), (d, h), (0, h * 1.5)], f)


def rose(c, y, lod):
    disc(b, c, y, 2.12, win(grid=(0, 0), room=0), 0.05, 24 if not lod else 12)
    if lod:
        return
    arch(b, c, y, 2.08, 2.62, 0.2, vous, 28, a1=360, soffit=True)
    arch(b, c, y, 0.5, 0.72, 0.16, dress, 14, a1=360, soffit=True)
    for i in range(12):
        a = rad(i * 30 + 15)
        p = A3((c + 0.7 * math.cos(a), y + 0.7 * math.sin(a), 0.1))
        q = A3((c + 1.62 * math.cos(a), y + 1.62 * math.sin(a), 0.1))
        b.tube([p, q], 0.065, dress, 5)
        a += rad(15)
        arch(
            b,
            c + 1.68 * math.cos(a),
            y + 1.68 * math.sin(a),
            0.33,
            0.43,
            0.15,
            dress,
            8,
            a0=deg(a) - 105,
            a1=deg(a) + 105,
        )


def tower(r, east, sides_, lod):
    """Square below, four rock-faced corner shafts above, an octagon and a ribbed copper dome."""
    x0, z0, x1, z1 = r
    cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
    q = (x0 + 0.4, z0 + 0.4, x1 - 0.4, z1 - 0.4)
    for s in 'nesw':
        with side(b, r, s) as (lo, hi):
            c = (lo + hi) / 2
            facade(
                b,
                lo,
                hi,
                G,
                47.6,
                rock,
                [([c - 1.25, c + 1.25], 35.6, 1.02, 4.1, dict(mull=(1, 2))), ([c - 1.25, c + 1.25], 42.3, 1.02, 3.6, A)]
                if s in sides_
                else (),
                dress,
                win,
                sash,
                lod,
            )
        with side(b, q, s) as (lo, hi):
            c = (lo + hi) / 2
            on = s in sides_
            loggia = on and east
            facade(
                b,
                lo,
                hi,
                47.6,
                63.0,
                rock,
                [([c - 1.18, c, c + 1.18], 49.7, 0.66, 4.5, A)]
                + (
                    [([c], 58.2, 3.9, 3.7, dict(arch=1.94, glass=dark, sill=False, hood=0.7, hoodf=vous, depth=1.4))]
                    if loggia
                    else []
                )
                if on
                else (),
                dress,
                win,
                sash,
                lod,
            )
            if on and not east:
                rose(c, 59.3, lod)
            if loggia:
                b.box((c - 3.1, 57.2, 0), (c + 3.1, 57.6, 1.15), dress)
                b.box((c - 3.1, 58.3, 0.95), (c + 3.1, 58.5, 1.15), dress)
                if not lod:
                    for x in np.linspace(c - 2.9, c + 2.9, 15):
                        b.box((x - 0.07, 57.6, 1.0), (x + 0.07, 58.3, 1.1), dress, faces='xXzZ')
                    for x in (c - 2.6, c - 0.9, c + 0.9, c + 2.6):
                        b.box((x - 0.2, 56.5, 0), (x + 0.2, 57.2, 0.8), dress)
    belts(r, [47.5], 0.42, 0.5)
    b.cap(Polygon(rect(*r)).difference(Polygon(rect(*q))), 48.0, dress)
    b.cap(rect(*q), 63.0, dress)
    oct = ngon(8, 4.12, 22.5, cx, cz)
    b.prism(oct, 62.9, 67.6, rock)
    if not lod:
        b.box((x0 - 0.28, G, z0 - 0.28), (x1 + 0.28, 34.4, z1 + 0.28), dress, faces='xXzZY')
        belts(q, [55.3, 62.4], 0.14, 0.22)
    for sx in (q[0] + 0.15, q[2] - 0.15):
        for sz in (q[1] + 0.15, q[3] - 0.15):
            b.lathe(
                [
                    (0.2, 47.7),
                    (0.86, 48.6),
                    (0.86, 49.2),
                    (0.64, 49.8),
                    (0.62, 64.9),
                    (0.74, 65.1),
                    (0.7, 65.5),
                    (0, 66.3),
                ]
                if not lod
                else [(0.66, 47.7), (0.62, 65.0), (0, 66.2)],
                rock,
                12 if not lod else 6,
                cx=sx,
                cz=sz,
                crease=50,
            )
    for s in range(4):  # one small window in each main face of the octagon
        with b.at(cx, 0, cz, s * 90):
            z = 4.12 * math.cos(rad(22.5))
            b.box((-0.5, 64.2, z), (0.5, 66.0, z + 0.03), win, faces='Z')
            if not lod:
                for x in (-0.6, 0.6):
                    b.box((x - 0.12, 64.1, z), (x + 0.12, 66.1, z + 0.1), dress, faces='xXZ')
                b.box((-0.8, 66.0, z), (0.8, 66.35, z + 0.14), dress, faces='xXyYZ')
                b.box((-0.8, 63.95, z), (0.8, 64.2, z + 0.14), dress, faces='xXyYZ')
    b.cornice(oct, 67.4, [(0, 0), (0.12, 0.1), (0.42, 0.45), (0.42, 0.85), (0, 0.95)], dress)
    n = 32 if not lod else 12
    b.lathe(
        [
            (4.4, 68.3),
            (4.42, 69.1),
            (4.6, 69.15),
            (4.6, 69.4),
            (4.42, 69.5),
            (4.4, 70.2),
            (4.2, 71.2),
            (3.72, 72.2),
            (2.95, 73.05),
            (2.0, 73.6),
            (1.15, 73.85),
        ],
        copper,
        n,
        cx=cx,
        cz=cz,
    )
    b.lathe(
        [(1.25, 73.8), (1.25, 74.35), (1.05, 74.4), (1.05, 74.9), (0.55, 75.3), (0, 75.5)],
        copper(rib=0.0),
        n // 2,
        cx=cx,
        cz=cz,
    )


def porch(lod):
    """Entrance: three wide arches on clustered columns, balcony above, steps in front."""
    x0, x1, zf, zb = CX - 10.9, CX + 9.4, -1259.0, -1264.6
    cs, rs, tops = (CX - 6.7, CX, CX + 6.7), (1.65, 2.7, 1.65), (39.45, 40.9, 39.45)
    with b.at(0, 0, zf):
        facade(
            b,
            x0,
            x1,
            34.9,
            43.3,
            low,
            [
                (
                    [c],
                    34.92,
                    2 * r,
                    t - 34.92,
                    dict(arch=True, glass=None, sill=False, hood=0, depth=1.2, seg=18, reveal=ldress),
                )
                if not lod
                else ([c], 34.92, 2 * r, t - 34.92, dict(arch=True, glass=dark))
                for c, r, t in zip(cs, rs, tops)
            ],
            ldress,
            None,
            None,
            lod,
        )
        b.box((x0, G, -0.01), (x1, 34.9, 0.02), ldress, faces='Z')
        if not lod:
            for c, r, t in zip(cs, rs, tops):
                arch(b, c, t - r, r, r + 1.05, 0.14, lvous, 26)
                arch(b, c, t - r, r + 1.05, r + 1.22, 0.26, ldress, 26)
            for x, w, y in (
                (CX - 9.35, 1.0, 37.8),
                (CX - 3.86, 1.9, 38.2),
                (CX + 3.86, 1.9, 38.2),
                (CX + 9.0, 0.9, 37.8),
            ):
                b.box((x - w / 2 - 0.15, 34.9, -0.9), (x + w / 2 + 0.15, 35.85, 0.5), ldress, faces='xXYZ')
                b.box((x - w / 2 - 0.12, y - 0.4, -1.2), (x + w / 2 + 0.12, y + 0.02, 0.45), ldress)
                for i in range(3 if w > 1.5 else 1):
                    column(b, x + (i - 1) * 0.66 if w > 1.5 else x, 0.08, 35.85, y - 0.38, 0.27, ldress, 14)
            b.poly(
                [(CX - 3.5, 42.1, 0.02), (CX + 3.5, 42.1, 0.02), (CX + 3.5, 43.0, 0.02), (CX - 3.5, 43.0, 0.02)],
                carved(ldress, 0.9, 2),
            )
            band(b, x0, x1, 41.75, 41.95, 0.1, ldress)
        b.box((x0 - 0.2, 43.2, -3.6), (x1 + 0.2, 43.65, 0.4), dress)
        b.box((x0 - 0.1, 44.6, 0.05), (x1 + 0.1, 44.85, 0.35), dress)
        for x in (x0 + 0.35, CX - 3.6, CX + 3.6, x1 - 0.35):
            b.box((x - 0.55, 43.6, -0.1), (x + 0.55, 44.98, 0.4), dress, faces='xXyYzZ')
        if not lod:
            m = b.capture(lambda: b.lathe([(0.07, 43.65), (0.11, 43.9), (0.06, 44.25), (0.09, 44.6)], dress, 6))
            for x in np.arange(x0 + 1.1, x1 - 1.0, 0.3):
                b.paste(m, x, 0, 0.2)
            for i, c in enumerate(('#b5121f', None, '#1f6b3a', '#c9a02a')):
                for s in (-1, 1):
                    x = CX + s * (2.2 + 1.7 * i)
                    b.tube([(x, 44.2, 0.2), (x, 47.4, 1.75)], 0.035, fin('metal_panel', '#c9c4b4'), 6)
                    flag(b, x, 47.3, 1.7, 65 if s < 0 else 60, 0.95, colors=[c] if c else None)
    if not lod:
        b.quad(
            (x0, 34.95, zf),
            (x1, 34.95, zf),
            (x1, 34.95, zb),
            (x0, 34.95, zb),
            fin('granite', '#7b7068', block=(1.2, 1.2)),
        )
        b.poly(
            [(x0, 41.9, zf - 1.1), (x1, 41.9, zf - 1.1), (x1, 41.9, zb), (x0, 41.9, zb)],
            fin('wood', '#5d3b25', block=(1.4, 1.4), joint=0.06),
            up=(0, -1, 0),
        )
        hall = glazing(
            grid=(0.55, 0.9),
            frame_w=0.03,
            frame='#4a2f1f',
            glass='#d8c9a4',
            room=3,
            storey=0,
            ceiling=1,
            room_depth=9,
            lamp='#ffd89c',
            lamp_nits=2.6,
        )
        with b.at(0, 0, zb):
            facade(
                b,
                x0,
                x1,
                34.95,
                41.9,
                ldress,
                [
                    ([CX], 34.97, 3.6, 5.0, dict(arch=1.2, glass=hall, mull=(3, 2), mull_w=0.16, sill=False)),
                    (cs[::2], 35.7, 2.7, 3.7, dict(arch=1.3, glass=hall, mull=(3, 2), mull_w=0.1)),
                ],
                ldress,
                hall,
                sash,
            )
        with b.at(0, 0, 0):
            b.box((x0, 34.9, zb), (x0 + 0.02, 42, zf - 1), ldress, faces='X')
            b.box((x1 - 0.02, 34.9, zb), (x1, 42, zf - 1), ldress, faces='x')
        steps(b, CX - 9.8, CX + 8.6, zf + 0.05, 9, 33.0, 34.95, 0.4, fin('granite', '#8d827a', block=(1.6, 5.0)))
        for s in (-1, 1):  # five-armed lamp standards beside the steps
            x, z = CX + s * 9.6, zf + 2.4
            b.box((x - 0.45, G, z - 0.45), (x + 0.45, 34.6, z + 0.45), ldress, faces='xXzZY')
            b.lathe([(0.22, 34.6), (0.13, 35.0), (0.08, 36.8), (0.06, 38.6)], lead, 8, cx=x, cz=z)
            for i in range(5):
                a = i * math.pi / 2
                r = 0.55 if i < 4 else 0.0
                y = 38.2 if i < 4 else 38.75
                q = (x + r * math.cos(a), z + r * math.sin(a))
                b.lathe(
                    [(0.05, y - 0.16), (0.15, y), (0.13, y + 0.14), (0, y + 0.2)], led('lamps'), 8, cx=q[0], cz=q[1]
                )
                r and b.tube(
                    [
                        (x, 38.0, z),
                        (x + r * 0.7 * math.cos(a), 37.8, z + r * 0.7 * math.sin(a)),
                        (q[0], y - 0.14, q[1]),
                    ],
                    0.02,
                    lead,
                    4,
                )
            b.light('point', (x, 38.4, z), (1.0, 0.78, 0.5), 700, 16, channel='lamps')
        b.light('point', (CX, 40.4, -1261.8), (1.0, 0.8, 0.55), 420, 13, channel='lamps')
    else:
        b.box((CX - 11.5, G, zf), (CX + 10.3, 34.0, zf + 3.4), dress, faces='xXYZ')


def centre(lod):
    r = (-475.6, -1313.0, -440.4, -1262.6)
    xs = (CX - 6.75, CX, CX + 6.75)
    with b.at(0, 0, -1262.6):
        x0, x1 = -467.8, -447.8
        if lod:
            facade(
                b,
                x0,
                x1,
                43.2,
                62.2,
                rock,
                [(xs, 44.7, 4.4, 9.6, dict(arch=2.19)), ([CX - 8.45, CX - 4.15, CX + 4.15, CX + 8.45], 57.3, 2.2, 2.2)],
                dress,
                win,
                sash,
                lod,
            )
        else:
            facade(
                b,
                x0,
                x1,
                43.2,
                62.2,
                rock,
                [
                    (xs, 44.7, 4.3, 5.9, dict(mull=(3, 2), mull_w=0.16, sill=False, hood=0, depth=0.6)),
                    (
                        xs,
                        51.95,
                        4.5,
                        2.35,
                        dict(
                            arch=2.24, mull=(5, 1), mull_w=0.09, sill=False, hood=0.95, hoodf=vous, depth=0.45, seg=18
                        ),
                    ),
                ],
                dress,
                win,
                sash,
            )
            for x in xs:
                arch(b, x, 52.05, 3.2, 3.42, 0.16, dress, 24)
                arch(b, x, 52.0, 0.7, 0.8, 0.1, sash, 12, z=-0.4)
                b.box((x - 2.5, 50.6, -0.1), (x + 2.5, 51.1, 0.2), dress)
                b.poly(
                    [(x - 2.2, 51.12, 0.02), (x + 2.2, 51.12, 0.02), (x + 2.2, 51.85, 0.02), (x - 2.2, 51.85, 0.02)],
                    carved(dress, 0.7, 2),
                )
            for x in (CX - 9.85, CX - 3.375, CX + 3.375, CX + 9.85):
                for i in (-1, 0, 1):
                    if x0 < x + i * 0.5 < x1:
                        column(b, x + i * 0.5, 0.3, 44.7, 51.0, 0.21, dress, 10)
                b.box((max(x - 0.85, x0), 43.6, 0), (min(x + 0.85, x1), 44.7, 0.62), dress)
                b.box((max(x - 0.85, x0), 51.0, 0), (min(x + 0.85, x1), 51.9, 0.62), dress)
            b.poly(
                [(x0, 56.4, 0.02), (x1, 56.4, 0.02), (x1, 60.6, 0.02), (x0, 60.6, 0.02)],
                carved(dress, (1.5, 2.1), 2, 0.7),
            )
            band(b, x0, x1, 56.05, 56.4, 0.2, dress)
            band(b, x0, x1, 60.6, 60.95, 0.22, dress)
            for x in (CX - 8.45, CX - 4.15, CX + 4.15, CX + 8.45):
                disc(b, x, 58.45, 1.12, win(grid=(0.75, 0.75)), 0.05, 20)
                arch(b, x, 58.45, 1.05, 1.5, 0.16, vous, 22, a1=360, soffit=True)
            disc(b, CX, 58.45, 1.2, carved(dress, 1.1, 1), 0.07, 20)
            arch(b, CX, 58.45, 1.15, 1.6, 0.2, vous, 22, a1=360)
            band(b, x0, x1, 61.4, 62.2, 0.5, dress)
            dentils(b, x0, x1, 61.15, 0.25, 0.3, 0.22, 0.5, dress)
    with side(b, r, 'w') as (lo, hi):
        flank(-1301.8, -1269.2, lod)
    with side(b, r, 'e') as (lo, hi):
        flank(1269.2, 1301.8, lod)
    with side(b, r, 'n') as (lo, hi):
        facade(
            b,
            lo + 8,
            hi - 8,
            G,
            62.2,
            plain,
            [(even(lo + 9, hi - 9, 5), y, 1.3, h, o) for y, h, o in ((49.8, 4.6, A), (43.0, 3.4, A), (56.8, 2.6, {}))],
            dress,
            win,
            sash,
            lod,
        )
    hip(
        b,
        *r,
        62.2,
        88.0,
        slate,
        ridge=(-461.9, -1286.4, -455.2, -1286.4),
        over=0.25,
        eave=lead,
        finial=None if lod else copper(rib=0.0),
    )
    X0, X1, Y0, Y1, ZF = -461.1, -454.7, 62.2, 67.9, -1262.5  # dormer over the entrance
    with b.at(0, 0, ZF):
        facade(
            b,
            X0,
            X1,
            Y0,
            Y1,
            dress,
            [([CX - 1.55, CX, CX + 1.55], 63.5, 1.1, 2.5, dict(mull=(1, 2)))],
            dress,
            win,
            sash,
            lod,
        )
        b.poly([(X0, Y1, 0), (X1, Y1, 0), (CX, 71.4, 0)], carved(dress, 1.0, 2) if not lod else dress)
    b.box((X0, Y0, ZF - 6), (X1, Y1, ZF), plain, faces='xX')
    for s, xe in ((-1, X0 - 0.3), (1, X1 + 0.3)):
        b.quad(
            *[(xe, Y1 - 0.2, ZF + 0.25), (xe, Y1 - 0.2, ZF - 6), (CX, 71.7, ZF - 9), (CX, 71.7, ZF + 0.25)][::s], slate
        )
    if not lod:
        b.sweep(
            [(X0 - 0.35, Y1 - 0.2, ZF), (CX, 71.75, ZF), (X1 + 0.35, Y1 - 0.2, ZF)],
            [(-0.1, -0.05), (0.32, -0.05), (0.32, 0.28), (-0.1, 0.28)],
            dress,
            up=(0, 0, 1),
        )
        band(b, X0 - 0.3, X1 + 0.3, 67.4, 67.85, 0.3, dress, z=ZF)
        for x in (X0 - 0.1, X1 + 0.1):
            b.lathe(
                [(0.45, 62.2), (0.45, 66.8), (0.55, 67.0), (0.55, 67.6), (0.3, 68.4), (0.34, 68.7), (0, 69.4)],
                rock,
                10,
                cx=x,
                cz=ZF + 0.15,
            )
        for p, q in (
            ((-475.8, 62.3, -1262.3), (-461.9, 88.1, -1286.4)),
            ((-440.2, 62.3, -1262.3), (-455.2, 88.1, -1286.4)),
            ((-461.9, 88.1, -1286.4), (-455.2, 88.1, -1286.4)),
        ):
            b.tube([p, q], 0.13, lead, 6)
        with b.part('glow', 0, bake=False):
            b.tube([(-475.0, 64.2, -1263.3), (-462.0, 88.15, -1286.2)], 0.05, led('line'), 4)
            b.tube([(-441.0, 64.2, -1263.3), (-455.1, 88.15, -1286.2)], 0.05, led('line'), 4)


def flank(lo, hi, lod):
    xs = pairs([lo + (hi - lo) * k for k in (0.27, 0.73)], 4.4)
    facade(
        b,
        lo,
        hi,
        G,
        62.2,
        rock,
        [
            (xs, 35.6, 1.35, 4.1, dict(mull=(2, 2))),
            (xs, 42.3, 1.3, 3.7, A),
            (xs, 49.7, 1.35, 5.0, dict(arch=True, mull=(1, 3), hood=0.7, hoodf=vous)),
            (
                pairs([lo + (hi - lo) * k for k in (0.27, 0.73)], 4.4),
                57.4,
                1.9,
                1.9,
                dict(arch=0.94, hood=0.34, hoodf=vous, sill=False),
            ),
        ],
        dress,
        win,
        sash,
        lod,
    )
    if not lod:
        for y, d, h in ((47.5, 0.3, 0.45), (55.9, 0.14, 0.24), (61.4, 0.4, 0.8)):
            band(b, lo, hi, y, y + h, d, dress)


def wing(r, xs, lod, dormers):
    """Three storeys: square, round-headed and paired windows, slate roof."""
    ps = pairs(xs, 2.7)
    rows = [(xs, 35.5, 2.6, 4.2, W), (xs, 41.8, 2.6, 3.8, A2), (ps, 47.9, 1.5, 2.9, dict(mull=(1, 2)))]
    with side(b, r, 's') as (lo, hi):
        facade(b, lo, hi, G, 52.4, plain, rows, dress, win, sash, lod)
    with side(b, r, 'n') as (lo, hi):
        facade(
            b,
            lo,
            hi,
            G,
            52.4,
            plain,
            [([-x for x in xs], *q[1:]) if len(xs) == len(q[0]) else ([-x for x in ps], *q[1:]) for q in rows],
            dress,
            win,
            sash,
            lod,
        )
    if not lod:
        belts(r, [40.5, 46.6], 0.16, 0.26)
    belts(r, [51.9], 0.45, 0.6)
    for x in dormers:
        z = r[3]
        w = 1.95
        with b.at(x, 0, z + 0.02):
            facade(
                b,
                -w,
                w,
                52.6,
                57.0,
                dress,
                [([0], 53.1, 2.7, 3.5, dict(arch=1.0, mull=(2, 2), mull_w=0.16, hood=0.4, hoodf=vous))],
                dress,
                win,
                sash,
                lod,
            )
            b.poly([(-w, 57.0, 0), (w, 57.0, 0), (0, 60.3, 0)], dress)
            b.box((-w, 52.6, -5), (w, 57.0, 0), plain, faces='xX')
            for s in (-1, 1):
                b.quad(
                    *[(s * (w + 0.2), 56.8, 0.2), (s * (w + 0.2), 56.8, -4.6), (0, 60.5, -8.4), (0, 60.5, 0.2)][::s],
                    slate,
                )
            if not lod:
                b.sweep(
                    [(-w - 0.25, 56.7, 0), (0, 60.5, 0), (w + 0.25, 56.7, 0)],
                    [(-0.05, -0.05), (0.22, -0.05), (0.22, 0.2), (-0.05, 0.2)],
                    dress,
                    up=(0, 0, 1),
                )
                for s in (-1, 1):
                    b.lathe(
                        [(0.26, 55.4), (0.26, 57.2), (0.34, 57.3), (0.2, 57.9), (0, 58.3)],
                        dress,
                        8,
                        cx=s * (w + 0.05),
                        cz=0.1,
                    )
                b.lathe([(0.12, 60.4), (0.2, 60.8), (0, 61.4)], dress, 6, cz=0.1)


def pavilion(r, lod, east):
    """End pavilion: a steep hipped roof behind a tall gable flanked by finials."""
    x0, z0, x1, z1 = r
    c = (x0 + x1) / 2
    gx0, gx1 = c - 4.6, c + 4.6
    rows = lambda c: [
        (pairs([c], 2.3), 35.2, 1.3, 4.4, dict(mull=(1, 2))),
        (pairs([c], 2.3), 41.8, 1.3, 2.7, {}),
        ([c - 2.6, c, c + 2.6], 46.9, 1.35, 3.6, A),
        (pairs(pairs([c], 4.3), 1.75), 53.0, 1.15, 2.4, {}),
    ]
    for s in 'sewn':
        with side(b, r, s) as (lo, hi):
            m = (lo + hi) / 2
            more = [m - 7, m + 7] if s != 's' else []
            wide = [q for q in rows(m)] + [
                (more, y, 1.2, h, o) for y, h, o in ((35.4, 4.2, {}), (41.8, 2.9, {}), (47.2, 3.2, A), (53.0, 2.4, {}))
            ]
            facade(b, lo, hi, G, 58.9, rock, wide if s != 'n' else (), dress, win, sash, lod)
            if not lod:
                for y, d, h in ((40.6, 0.16, 0.26), (45.6, 0.16, 0.26), (51.6, 0.3, 0.4), (56.5, 0.4, 0.55)):
                    band(b, lo, hi, y, y + h, d, dress)
    ridge = (c, z0 + 7.2, c, z1 - 7.2)
    hip(b, *r, 58.9, 73.0, slate, ridge=ridge, over=0.35, eave=lead, finial=None if lod else lead)
    for s, z, yaw in (('s', z1, 0),):
        with b.at(c, 0, z + 0.5, yaw):
            facade(
                b,
                -4.6,
                4.6,
                57.05,
                60.6,
                dress,
                [([-3.0, -1.5, 0, 1.5, 3.0], 57.4, 1.0, 2.7, dict(arch=True, mull=(1, 2), hood=0.24, hoodf=vous))],
                dress,
                win,
                sash,
                lod,
            )
            b.poly([(-4.6, 60.6, 0), (4.6, 60.6, 0), (0, 68.4, 0)], rock)
            b.box((-4.6, G, -0.5), (4.6, 57.05, 0), rock, faces='xX')
            for sg in (-1, 1):
                b.quad(
                    *[(sg * 4.75, 60.4, 0.15), (sg * 4.75, 60.4, -2.2), (0, 68.6, -6.6), (0, 68.6, 0.15)][::sg], slate
                )
            for sg in (-1, 1):
                b.lathe(
                    [(0.55, 56.5), (0.55, 62.2), (0.68, 62.4), (0.62, 63.4), (0, 64.6)],
                    rock,
                    10 if not lod else 5,
                    cx=sg * 4.75,
                    cz=0,
                )
            if not lod:
                b.sweep(
                    [(-4.9, 60.2, 0), (0, 68.6, 0), (4.9, 60.2, 0)],
                    [(-0.1, -0.05), (0.25, -0.05), (0.25, 0.3), (-0.1, 0.3)],
                    dress,
                    up=(0, 0, 1),
                )
                b.lathe([(0.3, 68.4), (0.3, 69.3), (0.5, 69.6), (0.5, 70.1), (0, 70.7)], dress, 8, cz=0.05)
                b.poly([(-1.4, 61.6, 0.03), (1.4, 61.6, 0.03), (0, 64.4, 0.03)], carved(dress, 0.8, 2))


def back(lod):
    """North wings with cross roofs, library block and its apses, covered link, carriage porches."""
    grid = lambda lo, hi, n, ys, w=1.3: [(even(lo, hi, n, 1.2), y, w, h, o) for y, h, o in ys]
    three = ((35.5, 4.0, dict(mull=(1, 2))), (41.8, 3.6, A), (47.9, 2.9, dict(mull=(1, 2))))
    for x0, x1, outer in ((-520.8, -503.4, 'w'), (-414.8, -395.8, 'e')):
        r = (x0, -1333.0, x1, -1290.0)
        for s in 'we':
            with side(b, r, s) as (lo, hi):
                facade(b, lo, hi, G, 52.8, plain, grid(lo, hi, 9, three), dress, win, sash, lod)
        gable(b, x0, x1, r[1], r[3], 52.8, 62.2, slate, None, 0.3, 'z', (0, 0))
        belts(r, [52.2], 0.35, 0.5)
    for x0, z0, x1, z1 in ((-524.2, -1346.0, -500.6, -1326.0), (-418.2, -1347.5, -394.0, -1327.0)):
        for s in 'nwes':
            with side(b, (x0, z0, x1, z1), s) as (lo, hi):
                facade(b, lo, hi, G, 52.8, plain, grid(lo, hi, 5, three), dress, win, sash, lod)
        hip(b, x0, z0, x1, z1, 52.8, 63.0, slate, ridge=(x0 + 9.5, (z0 + z1) / 2, x1 - 9.5, (z0 + z1) / 2), eave=lead)
    lib = (-478.4, -1379.0, -441.2, -1336.6)
    for s in 'nwes':
        with side(b, lib, s) as (lo, hi):
            facade(
                b,
                lo,
                hi,
                G,
                57.0,
                plain,
                grid(
                    lo,
                    hi,
                    8,
                    ((35.4, 3.6, {}), (41.0, 3.8, A), (47.0, 6.4, dict(arch=True, mull=(2, 3), hood=0.5, hoodf=vous))),
                    1.9,
                ),
                dress,
                win,
                sash,
                lod,
            )
    belts(lib, [46.0, 56.2], 0.4, 0.6)
    b.cap(rect(*lib), 56.4, fin('roof_gravel', '#7c766c'))
    for x, a0, a1 in ((-480.6, 90, 270), (-441.2, -90, 90)):
        b.lathe(
            [(5.2, G), (5.2, 53.0), (5.6, 53.2), (5.6, 53.8), (0, 56.8)],
            plain,
            16 if not lod else 8,
            a0,
            a1,
            cx=x,
            cz=-1358.2,
        )
    for x0, x1 in ((-477.0, -466.0), (-453.8, -444.2)):
        b.box((x0, G, -1382.0), (x1, 54.0, -1379.0), plain, faces='xXzY')
    b.box((-463.4, G, -1337.0), (-455.4, 42.6, -1310.0), plain, faces='xXY')
    for x0, x1 in ((-533.0, -524.2), (-392.2, -383.4)):
        r = (x0, -1304.2, x1, -1292.4)
        for s in 'nwes':
            with side(b, r, s) as (lo, hi):
                facade(
                    b,
                    lo,
                    hi,
                    G,
                    41.4,
                    rock,
                    [
                        (
                            [(lo + hi) / 2],
                            33.2,
                            5.4 if hi - lo > 10 else 4.6,
                            5.8,
                            dict(arch=True, glass=dark, sill=False, hood=0.7, hoodf=vous, depth=0.7),
                        )
                    ],
                    dress,
                    dark,
                    None,
                    lod,
                )
        belts(r, [41.0], 0.3, 0.5)
        b.cap(rect(*r), 41.6, dress)
        b.cornice(rect(*r), 42.3, [(-0.3, -0.8), (0, -0.8), (0, 0.5), (-0.3, 0.5)], dress)
    for x, z, w in ((-419.8, -1280.2, 3.4), (-491.0, -1296.0, 2.0), (-405.0, -1311.0, 2.2), (-512.0, -1311.0, 2.2)):
        b.box((x - w / 2, 52, z - 0.9), (x + w / 2, 67.5, z + 0.9), rubble('#8a5a48', 0.4, 0.16, 0.3), faces='xXzZ')
        b.box((x - w / 2 - 0.15, 67.5, z - 1.05), (x + w / 2 + 0.15, 68.0, z + 1.05), dress)


SW, SE, NW, NE = (
    (-475.9, -1269.1, -467.6, -1259.4),
    (-448.2, -1269.1, -439.9, -1259.4),
    (-475.9, -1313.2, -467.6, -1303.0),
    (-448.2, -1313.2, -439.9, -1303.0),
)
for lod in (0, 1):
    with b.part('centre', lod, refine=1.4):
        centre(lod)
        porch(lod)
    with b.part('towers', lod, refine=1.4):
        tower(SW, False, 'sw', lod)
        tower(SE, True, 'se', lod)
        tower(NW, False, 'nw', lod)
        tower(NE, False, 'ne', lod)
    with b.part('wings', lod, refine=2.0):
        wing(
            (-503.0, -1309.0, -475.8, -1283.0), [-498.6, -492.4, -486.4, -480.2], lod, [-498.6, -492.4, -486.4, -480.2]
        )
        hip(
            b,
            -512.0,
            -1309.0,
            -475.0,
            -1283.0,
            52.8,
            62.2,
            slate,
            ridge=(-512.0, -1296.0, -475.0, -1296.0),
            over=0.3,
            eave=lead,
        )
        wing((-440.2, -1311.0, -413.2, -1284.0), [-435.4, -429.1, -422.8, -416.6], lod, [])
        hip(
            b,
            -440.2,
            -1311.0,
            -413.2,
            -1284.0,
            52.8,
            66.0,
            slate,
            ridge=(-426.6, -1297.4, -426.4, -1297.4),
            eave=lead,
            finial=None if lod else lead,
        )
        b.poly(
            [(-430.9, 60.35, -1290.9), (-422.4, 60.35, -1290.9), (-424.4, 63.6, -1294.9), (-428.8, 63.6, -1294.9)],
            glazing(grid=(0.62, 9.0), frame_w=0.05, frame='#5f7a70', glass='#8fa3a3', room=4, lamp_nits=0.3),
            up=(0, 1, 1),
        )
        pavilion((-519.7, -1293.9, -502.8, -1270.0), lod, False)
        pavilion((-413.2, -1293.9, -396.2, -1270.0), lod, True)
        back(lod)
with b.part('flags', 0, bake=False):
    for x, c in ((CX - 18, None), (CX + 18, ['#b5121f'])):
        g = float(ground_y(x, -1162.0))
        b.lathe(
            [
                (0.55, g - 0.1),
                (0.55, g + 0.5),
                (0.17, g + 0.7),
                (0.1, g + 21.4),
                (0.2, g + 21.5),
                (0.2, g + 21.8),
                (0, g + 21.9),
            ],
            fin('metal_panel', '#dcdcd6', rough=0.4),
            10,
            cx=x,
            cz=-1162.0,
        )
        flag(b, x, g + 21.2, -1162.0, 20, 1.9, colors=c)

for x, s in ((SW[0], -1), (SE[2], 1)):
    b.flood((x - s * 4.1, 33.8, -1243.0), (0, 1.05, -0.8), 62000, 60, 11, 24)
    b.flood((x + s * 9.0, 33.8, -1262.0), (-s * 0.36, 1.0, 0), 26000, 48, 12, 26)
for x in (CX - 9.6, CX + 9.6):
    b.flood((x, 38.6, -1256.6), (0, 0.1, -1), 900, 24, 40, 80)
for x in (-498.6, -486.4, -435.4, -422.8, -511.0, -404.7):
    b.flood((x, 33.6, -1266.0 if abs(x + 458) > 45 else -1279.0), (0, 1.0, -0.5), 1600, 28, 25, 60)
b.flood((CX, 71.6, -1261.0), (-0.3, 0.5, -1), 260, 24, 40, 80)
b.flood((CX, 71.6, -1261.0), (0.3, 0.5, -1), 260, 24, 40, 80)
for r, y in (
    ((-475.6, -1313.0, -440.4, -1262.6), 68.0),
    ((-503.0, -1309.0, -475.0, -1283.0), 57.0),
    ((-440.2, -1311.0, -413.2, -1284.0), 58.0),
    ((-519.7, -1293.9, -502.8, -1270.0), 64.0),
    ((-413.2, -1293.9, -396.2, -1270.0), 64.0),
    ((-520.8, -1346.0, -502.0, -1290.0), 57.0),
    ((-417.0, -1347.5, -395.0, -1290.0), 57.0),
    ((-478.4, -1379.0, -441.2, -1336.6), 56.6),
    ((-463.4, -1337.0, -455.4, -1310.0), 42.6),
):
    b.solid(rect(*r), y, slate if y < 69 and y != 56.6 else plain)
b.collide(rect(-475.9, -1313.2, -439.9, -1259.0), G, 48.0)
b.collide([(CX - 13.0, -1255.6), (CX + 12.0, -1255.6), (CX + 9.6, -1259.0), (CX - 10.8, -1259.0)], G, 34.4)
for r in (
    (-519.7, -1309.0, -396.2, -1283.0),
    (-519.7, -1293.9, -502.8, -1269.5),
    (-413.2, -1293.9, -396.2, -1269.5),
    (-524.2, -1346.0, -500.6, -1290.0),
    (-418.2, -1347.5, -394.0, -1290.0),
    (-478.4, -1382.0, -441.2, -1336.6),
    (-533.0, -1304.2, -524.2, -1292.4),
    (-392.2, -1304.2, -383.4, -1292.4),
):
    b.collide(rect(*r), G, 44.0)
b.save()
