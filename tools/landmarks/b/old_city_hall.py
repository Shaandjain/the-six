"""Old City Hall (1899), Queen and Bay: rock-faced buff and red-brown sandstone round a courtyard, clock tower on the axis of Bay Street south of Queen.
Plan, eaves and ridges from the City massing (2651), storeys read off rectified photos (docs/research/landmarks.md 5.12). Walls are written in a wall-local frame: x along the wall, y = elevation - 75, z outward."""

from kit import *

b = Landmark(
    'old_city_hall',
    'Old City Hall',
    group='b',
    near=330,
    ao=4.5,
    ground=13.9,
    replaces=[2651],
    osm=[178252639, *range(969693598, 969693661)],
    footprints=[[(-49.5, -74), (39.5, -74), (39.5, 13), (9, 13), (9, 21), (-15.6, 21), (-15.6, 14.5), (-49.5, 14.5)]],
)
b.channel('flood', (1.0, 0.64, 0.2), on='street')
b.channel('dial', (1.05, 1.08, 1.0), on='street', show='old_city_hall')
b.channel('porch', '#ffc98a', on='night', nits=250)
b.channel('globe', '#fff0d2', on='street', nits=2600)

buff = fin(
    'limestone',
    '#a47f5e',
    kind=33,
    grid=(0.95, 0.42),
    block=(0, 0.42),
    joint=0.035,
    joint_dark=0.5,
    tone=0.2,
    hue=1.0,
    reveal=0.055,
    streaks=0.35,
    grime=0.7,
    macro=0.16,
)
red = buff(color='#74472f', tone=0.16, grid=(1.1, 0.5), block=(0, 0.5))
dress = fin('limestone', '#aa8765', streaks=0.3, grime=0.7, macro=0.2)
rust = dress(color='#7c4a33')
vous = rust(block=(0.36, 1.6), joint=0.025, joint_dark=0.5, tone=0.14)
vbuff = vous(color='#a68160')
leaf = group_mode(18, rust, grid=(0.44, 0.44), flags=2, joint_depth=1.2)
diaper = group_mode(18, dress, grid=(0.52, 0.52), flags=1, joint_depth=1.2)
stern = dress(color='#54413a')
seam = fin(
    'metal_panel', '#5e625b', rib=0.5, rib_shape=2, rib_slope=0.8, rough=0.5, streaks=0.35, macro=0.22, macro_size=6.0
)
gutter = fin('metal_dark', '#474a44', rough=0.5)
cap = fin('metal_panel', '#c9ccca', rough=0.35)
granite = fin('granite', '#7f6a60', block=(1.6, 0.5), joint=0.02)
tiles = fin('roof_shingle', '#7a5540')
pane = glazing(
    grid=(3.7, 9.3),
    frame_w=0.0,
    glass='#7f8a83',
    reflect=0.32,
    room=1,
    room_bays=1,
    room_depth=5,
    lit=0.8,
    blinds=0.75,
    lamp='#ffe0b4',
    lamp_nits=1.5,
    wobble=0.5,
)
sash = fin('wood_painted', '#3b2a22', rough=0.5)
void = fin('metal_dark', '#120f0d', rough=0.8)
WIN = dict(glass=pane, frame=sash, depth=0.42, frame_w=0.09, mull_w=0.07, reveal=dress, seg=6)


def flat(L, y0, y1, f, n, w, y, h, u0=0.0):
    """one storey for the distance: windows drawn by the shader"""
    b.wall(
        (0, 0),
        (L, 0),
        y0,
        y1,
        windows(
            f,
            grid=(L / n, 50.0),
            win=(w, h),
            sill=y,
            reveal=0.3,
            frame='#3b2a22',
            frame_w=0.1,
            mull=(1, 2),
            glass='#7f8a83',
            reflect=0.32,
            room=1,
            room_bays=1,
            lit=0.8,
            blinds=0.75,
            lamp='#ffe0b4',
            lamp_nits=1.5,
        ),
        u0=u0,
    )


def heads(xs, w, spring, t=0.45, f=vous, d=0.09, foot=None, seg=9):
    """rings of voussoirs over round-headed windows, with colonnettes in the jambs down to foot"""
    for x in xs:
        arch(b, x, spring, w / 2, t, d, f, seg)
        if foot is not None:
            [
                shaft(b, x + s * (w / 2 + 0.15), foot, spring, 0.12, dress, rust, z=0.04, seg=6, base=False)
                for s in (-1, 1)
            ]


def cornice(L, y, h, d, f=rust, x0=0.0):
    """brackets, carved course, moulding on top"""
    b.quad((x0, y, 0), (L, y, 0), (L, y + h * 0.5, 0), (x0, y + h * 0.5, 0), stern)
    corbels(b, x0, L, y, y + h * 0.42, d * 0.55, 0.62, 0.28, f)
    course(b, x0, L, y + h * 0.42, y + h * 0.75, d * 0.62, leaf)
    course(b, x0, L, y + h * 0.75, y + h, d, stern)


# ---- wings: four storeys between the pavilions. kinds, one letter per bay on the second floor: a = one wide arch, b =
# two narrow ones
def wing(p0, p1, kinds, lod, low=buff, rich=True):
    with face(b, p0, p1) as L:
        n, u = len(kinds), p0[0] * 1.7 + p0[1]
        xs = spread(0, L, n)
        two = [x + s for x in xs for s in (-0.74, 0.74)]
        if lod:
            b.wall((0, 0), (L, 0), 12.6, 14.4, red)
            flat(L, 14.4, 19.3, low, n, 1.5, 14.9, 2.6)
            flat(L, 19.3, 25.5, low, n, 2.5, 19.6, 4.9)
            flat(L, 25.5, 32.0, buff, n, 1.8, 26.4, 4.4)
            flat(L, 32.0, 37.5, buff, n * 2, 1.05, 32.6, 2.5)
            course(b, 0, L, 37.2, 38.4, 0.7, stern)
            return
        for y0, y1, f, ops in (
            (12.6, 14.4, red, []),
            (14.4, 18.5, low, row(xs, 1.5, 14.9, 2.6, mull=(2, 2), **WIN)),
            (19.3, 24.7, low, row(two, 1.12, 19.55, 4.9, mull=(1, 3), **WIN)),
            (
                25.5,
                31.6,
                buff,
                [
                    o
                    for x, k in zip(xs, kinds)
                    for o in row(
                        [x] if k == 'a' else [x - 0.74, x + 0.74],
                        1.9 if k == 'a' else 1.1,
                        26.4,
                        4.4,
                        round_=True,
                        mull=(2, 3) if k == 'a' else (1, 2),
                        **WIN,
                    )
                ],
            ),
            (32.2, 36.6, buff, row(two, 1.1, 32.55, 2.6, mull=(1, 2), **WIN)),
        ):
            b.wall((0, 0), (L, 0), y0, y1, f, ops, u0=u)
        course(b, 0, L, 12.6, 14.1, 0.2, red)
        course(b, 0, L, 18.5, 19.3, 0.13, red)
        course(b, 0, L, 24.7, 25.5, 0.1, rust)
        course(b, 0, L, 25.3, 25.55, 0.2, rust)
        course(b, 0, L, 31.6, 32.2, 0.12, leaf)
        for x, k in zip(xs, kinds):
            heads(
                [x] if k == 'a' else [x - 0.74, x + 0.74],
                1.9 if k == 'a' else 1.1,
                29.85 if k == 'a' else 30.25,
                0.5 if k == 'a' else 0.3,
                vbuff if k == 'a' else vous,
                foot=26.45 if rich else None,
            )
            shaft(b, x, 19.35, 24.65, 0.16, dress, rust, z=0.05, seg=6, base=False)
        e = spread(0, L, 2 * n)
        [
            shaft(b, x, 32.25, 35.45, 0.15, dress, rust, z=0.08, seg=6, base=False)
            for x in [(p + q) / 2 for p, q in zip(e, e[1:])][:: 1 if rich else 2]
        ]
        course(b, 0, L, 35.5, 36.1, 0.14, rust)
        cornice(L, 36.6, 1.8, 0.75)


# ---- gabled fronts over the side entrances: tall arches through two floors
def gabled(p0, p1, lod, n=3, eaves=42.4, top=51.5, low=red):
    with face(b, p0, p1) as L:
        xs, u = spread(L * 0.06, L * 0.94, n), p0[0] + p0[1] * 1.3
        w = min(2.3, L / n * 0.62)
        m = L / 2
        five = [m + (i - 2) * 1.55 for i in range(5)]
        tri = [m - 1.45, m, m + 1.45]
        k = (top - eaves) / m
        if lod:
            b.wall((0, 0), (L, 0), 12.6, 18.5, low)
            flat(L, 18.5, 25.5, low, n, 1.7, 19.6, 4.9)
            flat(L, 25.5, 37.4, buff, n, w, 26.4, 8.6)
            b.poly(
                [(0, 37.4, 0), (L, 37.4, 0), (L, eaves, 0), (m, top, 0), (0, eaves, 0)],
                windows(buff, grid=(L / 5, 50.0), win=(1.0, 2.6), sill=38.4, reveal=0.3, lit=0.6),
            )
            return
        gate = Opening(
            m - 1.7,
            13.4,
            3.4,
            5.0,
            arch=1.6999,
            depth=1.2,
            glass=glazing(
                grid=(1.7, 5),
                frame='#3a2418',
                frame_w=0.14,
                glass='#6e6a5c',
                room=4,
                lit=1.0,
                lamp='#ffcf92',
                lamp_nits=0.9,
            ),
            reveal=rust,
            seg=12,
        )
        b.wall(
            (0, 0),
            (L, 0),
            12.6,
            18.9,
            low,
            row([x for x in xs if abs(x - m) > 2.6], 1.5, 14.9, 2.6, mull=(2, 2), **WIN) + [gate],
            u0=u,
        )
        [arch(b, m, 16.7, 1.7 + i * 0.42, 0.42, 0.1 + i * 0.08, (vous, vbuff, vous)[i], 14) for i in range(3)]
        b.wall((0, 0), (L, 0), 19.5, 24.7, low, row(xs, 1.7, 20.0, 4.4, mull=(2, 3), **WIN), u0=u)
        b.wall((0, 0), (L, 0), 25.5, 36.6, buff, row(xs, w, 26.3, 9.1, round_=True, mull=(3, 5), **WIN), u0=u)
        heads(xs, w, 35.4 - w / 2, 0.7, vous, 0.12, 26.35, 12)
        course(b, 0, L, 12.6, 14.1, 0.2, red)
        course(b, 0, L, 18.9, 19.5, 0.14, red)
        course(b, 0, L, 24.7, 25.5, 0.14, leaf)
        course(b, 0, L, 36.6, 37.5, 0.3, leaf)
        x0, x1 = m - 4.1, m + 4.1
        panel(b, x0, x1, 37.5, 41.4, buff, row(five, 1.0, 38.0, 2.7, round_=True, mull=(1, 2), **WIN), u)
        heads(five, 1.0, 40.2, 0.3, vous)
        [shaft(b, x, 38.0, 40.2, 0.13, dress, rust, z=0.05, seg=6) for x in [m + (i - 2.5) * 1.55 for i in range(6)]]
        [b.wall((p, 0), (q, 0), 37.5, 41.4, diaper, u0=p) for p, q in ((0, x0), (x1, L))]
        course(b, 0, L, 41.4, 41.9, 0.1, rust)
        y1 = 45.8
        panel(
            b,
            m - 2.2,
            m + 2.2,
            41.9,
            y1,
            buff,
            row(tri[:1] + tri[2:], 0.9, 42.4, 2.0, round_=True, mull=(1, 2), **WIN)
            + row([m], 0.95, 42.4, 2.9, round_=True, mull=(1, 2), **WIN),
        )
        heads(tri[:1] + tri[2:], 0.9, 43.95, 0.28)
        heads([m], 0.95, 44.82, 0.28)
        b.poly(
            [
                (0, 41.9, 0),
                (m - 2.2, 41.9, 0),
                (m - 2.2, y1, 0),
                (m + 2.2, y1, 0),
                (m + 2.2, 41.9, 0),
                (L, 41.9, 0),
                (L, eaves, 0),
                (m, top, 0),
                (0, eaves, 0),
            ],
            buff,
        )
        q = (top - 47.0) / k
        b.poly([(m - q, 47.0, 0.05), (m + q, 47.0, 0.05), (m, top, 0.05)], diaper)
        rake(b, [(-0.35, eaves - 0.35 * k), (m, top), (L + 0.35, eaves - 0.35 * k)], 0.28, 0.42, rust)
        b.lathe([(0.28, top - 0.1), (0.12, top + 0.5), (0.34, top + 0.8), (0.02, top + 1.2)], rust, 8, cx=m)


def dormer(x, w, y0, eaves, top, depth, op, lod, pin=True):
    """gabled stone dormer standing on the wall line"""
    h, k = w / 2, (top - eaves) / (w / 2)
    if lod:
        b.poly(
            [(x - h, y0, 0), (x + h, y0, 0), (x + h, eaves, 0), (x, top, 0), (x - h, eaves, 0)],
            windows(buff, grid=(w, 50.0), win=(w * 0.5, eaves - y0 - 0.6), sill=y0 + 0.5, off=x - h, lit=0.5),
        )
    else:
        panel(b, x - h, x + h, y0, eaves, buff, op)
        b.poly([(x - h, eaves, 0), (x + h, eaves, 0), (x, top, 0)], buff)
        q = h * 0.6
        b.poly([(x - q, top - q * k, 0.04), (x + q, top - q * k, 0.04), (x, top, 0.04)], diaper)
        rake(b, [(x - h - 0.15, eaves - 0.15 * k), (x, top), (x + h + 0.15, eaves - 0.15 * k)], 0.16, 0.26, rust)
        b.lathe([(0.16, top), (0.07, top + 0.5), (0.2, top + 0.75), (0.02, top + 1.1)], rust, 6, cx=x)
        for s in (-1, 1) if pin else ():
            shaft(b, x + s * h, y0, eaves + 0.5, 0.24, dress, rust, z=0.05)
            b.lathe(
                [(0.3, eaves + 0.5), (0.2, eaves + 1.0), (0.24, eaves + 1.1), (0.02, eaves + 1.9)],
                rust,
                8,
                cx=x + s * h,
                cz=0.05,
            )
    for s in (-1, 1):
        q = [(x + s * h, y0, 0), (x + s * h, y0, -depth), (x + s * h, eaves, -depth), (x + s * h, eaves, 0)]
        b.poly(q, buff, up=(s, 0, 0))
        b.poly(
            [(x + s * h, eaves, 0.05), (x + s * h, eaves, -depth), (x, top, -depth), (x, top, 0.05)], seam, up=(0, 1, 0)
        )


# ---- corner pavilions
def bays(xs, u, L, solo=1.55):
    """the five storeys of a plain pavilion front"""
    two = [x + s for x in xs for s in (-0.66, 0.66)]
    for y0, y1, f, ops in (
        (14.5, 17.7, buff, row(xs, solo, 15.0, 2.65, mull=(1, 2), **WIN)),
        (19.2, 24.7, buff, row(xs, solo, 19.9, 4.6, mull=(1, 3), **WIN)),
        (25.5, 30.5, buff, row(xs, solo, 26.6, 3.6, mull=(1, 2), **WIN)),
        (31.9, 37.5, buff, row(xs, solo, 32.0, 3.8, round_=True, mull=(1, 2), **WIN)),
        (38.2, 42.0, buff, row(two, 0.85, 38.4, 2.5, round_=True, mull=(1, 2), **WIN)),
    ):
        b.wall((0, 0), (L, 0), y0, y1, f, ops, u0=u)
    heads(xs, solo, 35.8 - solo / 2, 0.85, vbuff, 0.08, 32.05)
    heads(two, 0.85, 40.47, 0.24, vous)
    [arch(b, x, 40.47, 1.36, 0.36, 0.14, vous, 12) for x in xs]
    [shaft(b, x + s, 38.3, 40.45, 0.13, dress, rust, z=0.06, seg=6) for x in xs for s in (-1.3, 0, 1.3)]
    b.wall((0, 0), (L, 0), 30.5, 31.9, buff, u0=u)
    [b.box((x - solo / 2, 30.6, -0.02), (x + solo / 2, 31.85, 0.05), diaper, faces='Z') for x in xs]


def pavface(p0, p1, kind, lod):
    with face(b, p0, p1) as L:
        u = p0[0] * 1.3 + p0[1] * 0.7
        if kind == 'blank':
            b.wall((0, 0), (L, 0), 12.6, 43.5, buff, u0=u)
            return
        if lod:
            b.wall((0, 0), (L, 0), 12.6, 14.5, red)
            flat(L, 14.5, 18.4, buff, 3, 1.6, 15.0, 2.6)
            b.wall((0, 0), (L, 0), 18.4, 19.2, red)
            flat(L, 19.2, 25.5, buff, 3, 1.7, 19.9, 4.6)
            (
                flat(L, 25.5, 38.0, buff, 3, 3.2, 27.0, 8.0)
                if kind == 'grand'
                else [flat(L, 25.5, 31.2, buff, 3, 1.6, 26.6, 3.6), flat(L, 31.2, 38.0, buff, 3, 1.6, 32.0, 3.7)]
            )
            flat(L, 38.0, 42.0, buff, 6, 1.1, 38.4, 2.4)
            course(b, 0, L, 42.0, 43.5, 0.8, stern)
            return
        b.wall((0, 0), (L, 0), 12.6, 14.5, red, u0=u)
        course(b, 0, L, 12.6, 14.2, 0.24, red)
        course(b, 0, L, 17.7, 19.2, 0.14, red)
        course(b, 0, L, 24.7, 25.5, 0.1, red)
        course(b, 0, L, 26.35, 26.55, 0.1, rust)
        course(b, 0, L, 37.5, 38.2, 0.22, leaf)
        [
            cornice(p, 42.0, 1.5, 0.8, x0=q)
            for q, p in (((0, L / 2 - 3.8), (L / 2 + 3.8, L)) if kind == 'oriel' else ((0, L),))
        ]
        if kind == 'grand':
            xs = [L / 2 + i * 4.55 for i in (-1, 0, 1)]
            two = [x + s for x in xs for s in (-0.78, 0.78)]
            small = [x + s for x in xs for s in (-0.95, 0, 0.95)]
            W = 3.2
            for y0, y1, f, ops in (
                (14.5, 17.7, buff, row(xs, 1.9, 15.0, 2.6, mull=(2, 2), **WIN)),
                (19.2, 24.7, buff, row(two, 1.2, 19.9, 4.5, mull=(1, 3), **WIN)),
                (25.5, 37.5, buff, row(xs, W, 27.0, 8.2, round_=True, mull=(2, 5), **WIN)),
                (38.2, 42.0, buff, row(small, 0.72, 38.4, 2.4, round_=True, mull=(1, 2), **WIN)),
            ):
                b.wall((0, 0), (L, 0), y0, y1, f, ops, u0=u)
            heads(xs, W, 33.6, 0.62, vous, 0.1, 27.05, 14)
            [arch(b, x, 33.6, W / 2 + 0.62, 0.5, 0.2, vbuff, 16) for x in xs]
            course(b, 0, L, 25.5, 26.35, 0.06, diaper)
            heads(small, 0.72, 40.44, 0.2, vous)
            [
                shaft(b, x + s, 38.3, 40.42, 0.12, dress, rust, z=0.06, seg=6)
                for x in xs
                for s in (-1.42, -0.475, 0.475, 1.42)
            ]
            [shaft(b, x, 19.9, 24.6, 0.17, dress, rust, z=0.05) for x in xs]
            course(b, 0, L, 33.3, 33.65, 0.06, red)
        elif kind == 'plain':
            bays([L * 0.19, L * 0.5, L * 0.81], u, L)
            [
                course(b, p, q, 34.3, 34.7, 0.06, red)
                for p, q in (
                    (0, L * 0.19 - 1.1),
                    (L * 0.19 + 1.1, L * 0.5 - 1.1),
                    (L * 0.5 + 1.1, L * 0.81 - 1.1),
                    (L * 0.81 + 1.1, L),
                )
            ]
        else:
            for x in (0, L - 4.5):
                with b.at(x):
                    bays([2.25], u + x, 4.5)
            oriel(L / 2)


def oriel(m):
    """bay window with a balcony on top and an open loggia under its own gable"""
    q = [(m - 3.5, 0), (m - 2.0, 1.5), (m + 2.0, 1.5), (m + 3.5, 0)]
    for (xa, za), (xc, zc) in zip(q, q[1:]):
        with face(b, (xa, za), (xc, zc)) as L:
            big = L > 3
            w = 1.9 if big else 1.15
            X = [L / 2]
            M = (2, 2) if big else (1, 2)
            for y0, y1, f, ops in (
                (12.6, 15.0, red, []),
                (15.0, 19.2, buff, row(X, w * 0.8, 15.4, 2.2, mull=(1, 2), **WIN)),
                (19.2, 25.5, buff, row(X, w, 20.1, 4.2, mull=(M[0], 3), **WIN)),
                (25.5, 30.6, buff, row(X, w, 26.6, 3.5, mull=M, **WIN)),
                (30.6, 31.9, leaf, []),
                (31.9, 37.5, buff, row(X, w, 32.0, 3.8, round_=True, mull=M, **WIN)),
            ):
                b.wall((0, 0), (L, 0), y0, y1, f, ops, u0=xa * 2)
            heads(X, w, 35.8 - w / 2, 0.5 if big else 0.22, vbuff, 0.08, 32.05 if big else None)
            course(b, -0.12, L + 0.12, 12.6, 14.9, 0.24, red)
            course(b, -0.12, L + 0.12, 18.2, 19.3, 0.2, red)
            course(b, 0, L, 24.7, 25.5, 0.08, red)
            course(b, -0.06, L + 0.06, 30.4, 30.65, 0.12, rust)
            course(b, -0.1, L + 0.1, 37.5, 38.2, 0.28, leaf)
            course(b, 0, L, 36.7, 37.5, 0.02, diaper)
            n = max(2, round(L / 0.5))
            b.box((0, 38.2, -0.02), (L, 38.45, 0.16), rust, faces='yYZ')
            b.box((0, 39.45, -0.06), (L, 39.7, 0.2), dress, faces='yYZz')
            [b.box((x - 0.07, 38.45, 0.0), (x + 0.07, 39.45, 0.12), dress, faces='xXzZ') for x in spread(0, L, n)]
            b.box((0, 38.87, 0.02), (L, 39.03, 0.1), dress, faces='yYzZ')
    b.cap([(m - 3.5, 0), (m - 2.0, 1.6), (m + 2.0, 1.6), (m + 3.5, 0)], 38.25, stern)
    for x, z in q:
        b.lathe(
            [
                (0.05, 24.3),
                (0.3, 25.2),
                (0.24, 25.6),
                (0.24, 30.3),
                (0.34, 30.5),
                (0.24, 30.9),
                (0.24, 37.4),
                (0.4, 37.7),
                (0.4, 38.3),
                (0.27, 38.5),
                (0.27, 40.0),
            ],
            dress,
            8,
            cx=x,
            cz=z + 0.05,
            crease=40,
        )
        b.lathe([(0.36, 40.0), (0.2, 40.6), (0.26, 40.75), (0.02, 41.6)], rust, 8, cx=x, cz=z + 0.05)
    g, xs, top, k = 3.55, (m - 2.1, m, m + 2.1), 49.8, 1.32
    panel(
        b,
        m - g,
        m + g,
        38.2,
        44.6,
        buff,
        [
            *row(xs[:1] + xs[2:], 1.35, 38.4, 4.3, round_=True, **WIN | dict(depth=1.6, mull=(1, 4))),
            *row(xs[1:2], 1.55, 38.4, 5.0, round_=True, **WIN | dict(depth=1.6, mull=(1, 4))),
        ],
    )
    heads(xs[:1] + xs[2:], 1.35, 42.02, 0.5, vous, 0.16)
    heads(xs[1:2], 1.55, 42.62, 0.55, vous, 0.18)
    for x in (m - 3.05, m - 1.18, m - 0.92, m + 0.92, m + 1.18, m + 3.05):
        shaft(b, x, 38.3, 42.0, 0.16, dress, rust, z=0.08)
    b.poly([(m - g, 44.6, 0), (m + g, 44.6, 0), (m, top, 0)], buff)
    q = (top - 47.3) / ((top - 44.6) / g)
    b.poly([(m - q, 47.3, 0.05), (m + q, 47.3, 0.05), (m, top, 0.05)], diaper)
    course(b, m - 2.4, m + 2.4, 45.5, 45.95, 0.06, leaf)
    rake(b, [(m - g - 0.3, 44.15), (m, top), (m + g + 0.3, 44.15)], 0.26, 0.4, rust)
    b.lathe([(0.3, top - 0.1), (0.14, top + 0.5), (0.38, top + 0.85), (0.02, top + 1.35)], rust, 8, cx=m)
    for s in (-1, 1):
        shaft(b, m + s * (g + 0.1), 38.2, 45.0, 0.27, dress, rust, z=0.1)
        b.lathe([(0.38, 45.0), (0.22, 45.8), (0.28, 46.0), (0.02, 47.2)], rust, 8, cx=m + s * (g + 0.1), cz=0.1)
        b.poly(
            [(m + s * g, 43, 0), (m + s * g, 43, -5), (m + s * g, 44.6, -5), (m + s * g, 44.6, 0)], buff, up=(s, 0, 0)
        )
        b.poly([(m + s * g, 44.6, 0), (m + s * g, 44.6, -5.5), (m, top, -5.5), (m, top, 0)], seam, up=(0, 1, 0))


#          walls x0, z0, x1, z1                 height of cornice and ridge, ridge line     fronts S, E, N, W
PAV = [
    ((-48.5, -6.4, -32.7, 11.8), (43.5, 58.7), (-40.6, -0.2, -40.7, 5.6), ('grand', 'blank', 'blank', 'plain')),
    ((23.8, -5.9, 39.8, 12.3), (43.5, 58.7), (31.8, 0.2, 31.8, 6.1), ('oriel', 'plain', 'blank', 'blank')),
    ((-48.1, -73.1, -33.2, -55.6), (43.9, 59.1), (-41.3, -67.2, -41.3, -62.6), ('blank', 'blank', 'plain', 'plain')),
    ((23.1, -72.7, 38.3, -55.0), (43.9, 59.1), (31.1, -66.7, 31.0, -62.1), ('blank', 'plain', 'plain', 'blank')),
]


def sides(x0, z0, x1, z1):
    return ((x0, z1), (x1, z1)), ((x1, z1), (x1, z0)), ((x1, z0), (x0, z0)), ((x0, z0), (x0, z1))


def pavilion(w, ys, ridge, kinds, lod):
    for (p, q), k in zip(sides(*w), kinds):
        pavface(p, q, k, lod)
        if k in ('grand', 'plain'):
            with face(b, p, q) as L, b.at(0, 0, 0.3):
                dormer(
                    L / 2,
                    4.6,
                    43.4,
                    46.3,
                    49.6 if k == 'grand' else 49.2,
                    5.5,
                    row([L / 2 - 0.72, L / 2 + 0.72], 1.2, 43.9, 2.4, mull=(1, 2), **WIN),
                    lod,
                )
    o = offset(rect(*w), 0.12)
    y = ys[0] + 0.75
    b.prism(o, 42.9, y, dress(block=(1.1, 0.5), joint=0.02))
    b.prism(offset(o, 0.1), y - 0.05, y + 0.12, gutter, bottom=stern)
    hip(b, *o.min(0), *o.max(0), y + 0.12, ys[1], seam, ridge)
    if lod == 0:
        b.tube([(ridge[0], ys[1], ridge[1]), (ridge[2], ys[1], ridge[3])], 0.12, gutter, seg=6)
        [
            b.lathe(
                [(0.22, ys[1] - 0.1), (0.1, ys[1] + 0.5), (0.26, ys[1] + 0.8), (0.02, ys[1] + 1.4)],
                gutter,
                8,
                cx=x,
                cz=z,
            )
            for x, z in (ridge[:2], ridge[2:])
        ]


# ---- clock tower
TX, TZ, T = -15.5, 9.7, (-20.0, 5.1, -11.0, 14.3)


def tower(lod):
    fronts = sides(*T)
    h = 4.35
    C = (TX - h, TZ - h - 0.1, TX + h, TZ + h + 0.1)
    E = (TX - 4.85, TZ - 4.9, TX + 4.85, TZ + 4.9)
    for i, (p, q) in enumerate(fronts):
        with face(b, p, q) as L:
            m = L / 2
            u = i * 13.7
            s3 = (m - 2.45, m, m + 2.45)
            a3 = (m - 2.6, m, m + 2.6)
            a4 = [m + (j - 1.5) * 1.92 for j in range(4)]
            if lod:
                b.wall(
                    (0, 0),
                    (L, 0),
                    12.6,
                    36.6,
                    buff(kind='solid')
                    if i in (1, 2)
                    else windows(buff, grid=(3.0, 50.0), win=(1.0, 3.0), sill=24.6, lit=0.4),
                )
                b.wall(
                    (0, 0),
                    (L, 0),
                    36.6,
                    65.3,
                    windows(buff, grid=(2.45, 3.76), win=(0.34, 1.5), sill=2.7, off=m - 1.22, room=0, reveal=0.3),
                )
                course(b, -0.2, L + 0.2, 65.3, 66.3, 0.15, rust, ends=False)
                b.wall(
                    (0, 0),
                    (L, 0),
                    66.3,
                    76.0,
                    windows(buff, grid=(2.6, 50.0), win=(1.72, 8.2), sill=66.5, off=m - 1.3, room=0, reveal=0.3),
                )
                b.wall(
                    (0, 0),
                    (L, 0),
                    76.0,
                    80.6,
                    windows(rust, grid=(1.92, 50.0), win=(1.1, 2.3), sill=77.4, off=m - 1.92, room=0, reveal=0.3),
                )
                course(b, -0.5, L + 0.5, 80.6, 83.0, 0.5, stern, ends=False)
                continue
            if i in (0, 1, 3):  # lower part, only where it stands clear of the building
                b.wall(
                    (0, 0),
                    (L, 0),
                    12.6,
                    23.4,
                    red,
                    row([m], 1.7, 18.7, 3.2, mull=(2, 2), **WIN) + row([m], 1.2, 14.8, 1.8, mull=(1, 1), **WIN)
                    if i != 1
                    else [],
                    u0=u,
                )
                course(b, -0.25, L + 0.25, 12.6, 14.6, 0.28, red)
                course(b, 0, L, 17.6, 18.3, 0.12, red)
                course(b, 0, L, 22.1, 22.9, 0.16, rust)
                b.wall(
                    (0, 0),
                    (L, 0),
                    23.4,
                    36.6,
                    buff,
                    row([m - 0.85, m + 0.85], 1.2, 24.4, 3.4, round_=True, mull=(1, 2), **WIN)
                    + row([m - 1.05, m + 1.05], 0.6, 30.4, 2.4, **WIN | dict(glass=void, frame=None))
                    if i != 1
                    else [],
                    u0=u,
                )
                if i != 1:
                    heads([m - 0.85, m + 0.85], 1.2, 27.2, 0.42, vous, 0.1, 24.45)
                course(b, 0, L, 23.2, 23.9, 0.1, red)
                course(b, 0, L, 29.0, 29.6, 0.08, red)
            else:
                b.wall((0, 0), (L, 0), 34, 36.6, buff)
            course(b, -0.3, L + 0.3, 35.5, 36.6, 0.3, red)
            r0 = 0.82
            rows = [40.8 + 3.76 * j for j in range(7)]
            b.wall(
                (r0 * 0.6, 0),
                (L - r0 * 0.6, 0),
                36.6,
                65.3,
                buff,
                [
                    o
                    for y in rows
                    for o in row(s3, 0.34, y - 0.75, 1.5, **WIN | dict(glass=void, frame=None, depth=0.5))
                ],
                u0=u,
            )
            for x in (m - 1.22, m + 1.22):
                b.lathe(
                    [(0.34, 36.6), (0.2, 37.4)]
                    + [(r, y + o) for y in rows for r, o in ((0.2, -2.05), (0.26, -1.98), (0.26, -1.82), (0.2, -1.75))]
                    + [(0.2, 65.3)],
                    dress,
                    6,
                    0,
                    180,
                    cx=x,
                    cz=0.0,
                    crease=40,
                )
            course(b, 0, L, 65.3, 65.8, 0.16, rust)
            course(b, 0, L, 65.8, 66.4, 0.1, dress)
            b.wall(
                (r0 * 0.6, 0),
                (L - r0 * 0.6, 0),
                66.4,
                76.0,
                buff,
                row(
                    a3,
                    1.72,
                    66.5,
                    8.5,
                    round_=True,
                    mull=(2, 6),
                    **WIN | dict(glass=pane(room=0, reflect=0.2), depth=0.8),
                ),
                u0=u,
            )
            heads(a3, 1.72, 74.14, 0.42, vbuff, 0.1, None, 12)
            [shaft(b, x + s * 1.02, 66.45, 74.1, 0.15, dress, rust, z=0.08) for x in a3 for s in (-1, 1)]
            course(b, 0, L, 76.0, 76.9, 0.16, rust)
            b.wall(
                (r0 * 0.6, 0),
                (L - r0 * 0.6, 0),
                76.9,
                81.5,
                buff,
                row(a4, 1.1, 77.2, 2.6, round_=True, **WIN | dict(glass=void, frame=None, depth=0.7)),
                u0=u,
            )
            heads(a4, 1.1, 79.25, 0.34, vous, 0.12)
            [
                shaft(b, x + s * 0.14, 77.2, 79.2, 0.12, dress, rust, z=0.06, seg=6)
                for x in [m + (j - 2) * 1.92 for j in range(5)]
                for s in (-1, 1)
            ]
            corbels(b, 0, L, 80.7, 81.5, 0.4, 0.6, 0.3, rust)
            course(b, -0.35, L + 0.35, 81.5, 82.3, 0.45, leaf)
            course(b, -0.62, L + 0.62, 82.3, 83.0, 0.72, stern)
    if lod == 0:
        for x, z in (
            (T[0], T[1]),
            (T[2], T[1]),
            (T[2], T[3]),
            (T[0], T[3]),
        ):  # round shafts on the corners, gargoyles, turrets with metal caps
            sx, sz = (1 if x > TX else -1), (1 if z > TZ else -1)
            cx, cz = x - sx * 0.62, z - sz * 0.62
            b.lathe(
                [(1.05, 36.6), (0.82, 37.6)]
                + [
                    (r, y + o)
                    for y in rows + [68.9, 72.6]
                    for r, o in ((0.82, -2.1), (0.9, -2.0), (0.9, -1.72), (0.82, -1.62))
                ]
                + [(0.82, 75.9), (0.92, 76.1), (0.92, 76.9), (0.82, 77.1), (0.82, 80.8)],
                buff(grid=(0.86, 0.42)),
                14,
                cx=cx,
                cz=cz,
                crease=40,
            )
            d = unit(A3((sx, 0, sz)))
            o = A3((x, 81.9, z))
            e = A3((-d[2], 0, d[0]))
            q = [
                (0, 0.42, 0.45),
                (0.9, 0.34, 0.36),
                (1.7, 0.2, 0.22),
                (2.0, 0.3, 0.3),
                (2.5, 0.22, 0.2),
                (2.75, 0.06, 0.08),
            ]
            b.loft(
                [
                    [o + d * s + e * u * w + (0, v * t + 0.1 * s, 0) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))][
                        ::-1
                    ]
                    for s, w, t in q
                ],
                stern,
                crease=50,
            )
            x, z = TX + sx * 4.32, TZ + sz * 4.42
            b.lathe(
                [(0.78, 83.0), (0.78, 83.4), (0.68, 83.6), (0.68, 85.9), (0.82, 86.1), (0.82, 86.4)],
                dress,
                12,
                cx=x,
                cz=z,
            )
            b.lathe([(0.9, 86.4), (0.75, 86.6), (0.12, 87.7), (0.16, 87.9), (0.02, 88.2)], cap, 12, cx=x, cz=z)
    b.cap(rect(T[0] - 0.7, T[1] - 0.7, T[2] + 0.7, T[3] + 0.7), 83.0, gutter)
    for p, q in sides(*C):  # clock stage
        with face(b, p, q) as L:
            m = L / 2
            b.wall((0, 0), (L, 0), 83.0, 91.6, dress(block=(0.9, 0.42), joint=0.02))
            with b.at(m, 87.1, 0.02):
                t = np.radians(np.linspace(0, 360, 49 if lod == 0 else 17)[:-1])
                b.poly(
                    np.c_[3.05 * np.cos(t), 3.05 * np.sin(t), np.full(len(t), 0.05)],
                    group_mode(34, dress, channel='dial', grid=(3.05, 1), glass='#8fbfae', frame='#17191a'),
                    up=(0, 0, 1),
                )
            if lod:
                b.box((-0.45, 90.9, -0.1), (L + 0.45, 91.75, 0.5), stern, faces='yZ')
                continue
            arch(b, m, 87.1, 3.02, 0.24, 0.16, gutter, 40, a0=270.0, a1=-90.0)
            arch(b, m, 87.1, 3.3, 0.3, 0.1, rust(block=(0.26, 5.0)), 40, a0=215.0, a1=-35.0)
            corbels(b, -0.3, L + 0.3, 90.75, 91.35, 0.4, 0.46, 0.26, vous)
            course(b, -0.3, L + 0.3, 90.45, 90.75, 0.1, rust)
            course(b, -0.5, L + 0.5, 91.35, 91.75, 0.5, stern)
    b.prism(rect(*E), 91.55, 91.8, gutter)
    hip(b, *E, 91.8, 105.8, seam, (TX, TZ, TX, TZ))
    b.lathe(
        [(0.3, 105.4), (0.12, 106.2), (0.32, 106.5), (0.1, 106.8), (0.06, 107.4), (0.02, 108.1)],
        gutter,
        8,
        cx=TX,
        cz=TZ,
    )
    if lod == 0:
        b.box((TX - 0.35, 107.2, TZ - 0.05), (TX + 0.35, 107.3, TZ + 0.05), gutter)


# ---- entrance: porch with three deep arches, gabled front above its terrace, round turret, steps
TU, R = (8.1, 10.8), 3.8


def front(lod):
    x0, x1, zf, zg, top = -11.0, 4.8, 14.0, 12.5, 24.9
    L = x1 - x0
    F = 15.75
    xp = 6.3
    with face(b, (x0, zg), (x1, zg)):  # gabled front, apex over x = -2.5
        m = 8.45
        four = [m + (i - 1.5) * 3.05 for i in range(4)]
        two = [x + s for x in four for s in (-0.68, 0.68)]
        five = [m + (i - 2) * 2.45 for i in range(5)]
        e, a = 41.1, 54.4
        k = (a - e) / m
        tri = (m - 1.7, m, m + 1.7)
        if lod:
            flat(L, 24.9, 28.2, buff, 5, 2.0, 25.3, 2.4)
            flat(L, 28.2, 37.0, buff, 5, 2.0, 28.8, 6.2)
            b.poly(
                [(0, 37.0, 0), (L, 37.0, 0), (L, 43.6, 0), (m, a, 0), (0, e, 0)],
                windows(buff, grid=(2.45, 50.0), win=(1.2, 3.1), sill=38.6, off=m - 1.22, reveal=0.3),
            )
        else:
            for y0, y1, f, ops in (
                (24.9, 28.0, buff, row(two, 1.1, 25.2, 2.3, mull=(1, 2), **WIN)),
                (28.0, 28.7, diaper, []),
                (28.7, 31.7, buff, row(two, 1.1, 28.9, 2.5, mull=(1, 2), **WIN)),
                (32.5, 36.6, buff, row(four, 2.0, 33.4, 1.5, arch=1.0, mull=(3, 1), **WIN)),
            ):
                b.wall((0, 0), (L, 0), y0, y1, f, ops, u0=3.0)
            panel(b, 1.2, L, 37.7, 43.0, buff, row(five, 1.35, 38.8, 3.5, round_=True, mull=(1, 2), **WIN))
            [shaft(b, x + s, 24.95, 31.65, 0.2, dress, rust, z=0.12) for x in four for s in (-1.42, 0, 1.42)]
            course(b, 0, L, 31.7, 32.5, 0.3, rust)
            [arch(b, x, 33.9, 1.0, 0.55, 0.1, vous, 12) for x in four]
            course(b, 0, L, 35.9, 36.6, 0.04, diaper)
            cornice(L, 36.6, 1.1, 0.5)
            heads(five, 1.35, 41.62, 0.5, vous, 0.1)
            [shaft(b, m + (i - 2.5) * 2.45, 38.8, 41.6, 0.17, dress, rust, z=0.06) for i in range(6)]
            [b.box((x - 0.55, 38.3, -0.02), (x + 0.55, 38.8, 0.08), rust, faces='yYZ') for x in five]
            course(b, 1.2, L, 43.0, 43.6, 0.08, leaf)
            panel(
                b,
                m - 2.7,
                m + 2.7,
                43.6,
                48.4,
                buff,
                row((tri[0], tri[2]), 1.1, 44.3, 2.4, round_=True, mull=(1, 2), **WIN)
                + row([m], 1.15, 44.3, 3.4, round_=True, mull=(1, 2), **WIN),
            )
            heads((tri[0], tri[2]), 1.1, 46.15, 0.4)
            heads([m], 1.15, 47.12, 0.4)
            y = lambda x: a - abs(x - m) * k
            b.poly(
                [
                    (m - (a - 43.6) / k, 43.6, 0),
                    (m - 2.7, 43.6, 0),
                    (m - 2.7, 48.4, 0),
                    (m + 2.7, 48.4, 0),
                    (m + 2.7, 43.6, 0),
                    (m + (a - 43.6) / k, 43.6, 0),
                    (m, a, 0),
                ],
                buff,
            )
            b.poly([(0, 37.7, 0), (1.2, 37.7, 0), (1.2, 43.0, 0), (0, e, 0)], buff)
            q = (a - 50.0) / k
            b.poly([(m - q, 50.0, 0.05), (m + q, 50.0, 0.05), (m, a, 0.05)], diaper)
            course(b, m - 2.4, m + 2.4, 49.1, 49.5, 0.06, leaf)
            rake(b, [(-0.1, e - 0.1 * k), (m, a), (L + 0.3, y(L + 0.3))], 0.3, 0.45, rust)
            b.lathe([(0.32, a - 0.1), (0.14, a + 0.6), (0.4, a + 1.0), (0.02, a + 1.6)], rust, 8, cx=m)
    [
        b.poly([(x0 + i * m, e, zg), (x0 + m, a, zg), (x0 + m, a, -15.7), (x0 + i * m, e, -15.7)], seam, up=(0, 1, 0))
        for i in (0, 2)
    ]
    b.poly(
        [(x0 + 2 * m, 37.8, -15.5), (x0, 37.8, -15.5), (x0, e, -15.5), (x0 + m, a, -15.5), (x0 + 2 * m, e, -15.5)],
        dress(color='#9a6b4c'),
    )
    if lod:
        b.wall(
            (x0, zf),
            (x1, zf),
            12.6,
            25.5,
            windows(
                red,
                grid=(5.2, 50.0),
                win=(3.4, 5.6),
                sill=15.7,
                off=0.2,
                room=4,
                lamp='#ffc98a',
                lamp_nits=0.8,
                reveal=0.8,
            ),
        )
        b.cap(rect(x0, zg, x1, zf), top, gutter)
        return
    x1 = xp
    L = x1 - x0
    with face(b, (x0, zf), (x1, zf)):  # porch, its east end runs into the turret
        A = ((2.75, 3.1), (8.0, 4.0), (13.1, 3.0))
        spring = 18.9
        ops = [
            Opening(x - w / 2, F, w, spring + w / 2 - F, arch=w * 0.49999, depth=1.1, reveal=rust, seg=14) for x, w in A
        ]
        b.wall((0, 0), (L, 0), 12.6, 23.0, red, ops, u0=1.0)
        course(b, 0, L, 12.6, 15.2, 0.22, red)
        course(b, 0, L, 23.0, 23.9, 0.14, leaf)
        course(b, 0, L, 22.1, 23.0, 0.03, diaper)
        course(b, -0.1, L, 23.9, 24.3, 0.24, rust)
        b.wall((0, 0), (L, 0), 24.3, 25.3, red)
        course(b, -0.1, L, 25.3, 25.6, 0.16, dress, back=-0.5)
        for x, w in A:
            r = w / 2
            arch(b, x, spring, r, 0.34, 0.1, vous, 16)
            arch(b, x, spring, r + 0.34, 0.34, 0.22, vbuff, 16)
            arch(b, x, spring, r + 0.68, 0.2, 0.34, rust, 16)
            [shaft(b, x + s * (r + 0.18), F, spring, 0.17, dress, rust, z=0.12) for s in (-1, 1)]
            [shaft(b, x + s * (r - 0.16), F, spring, 0.15, dress, rust, z=-0.45) for s in (-1, 1)]
        for x in (5.4, 10.75):
            shaft(b, x, F, spring, 0.2, dress, rust, z=0.2)
        for x in (-0.1, L - 0.3):
            b.box((x, 25.3, -0.5), (x + 0.9, 27.0, 0.4), rust)
            b.box((x - 0.1, 27.0, -0.6), (x + 1.0, 27.2, 0.5), dress)
    b.wall(
        (x0, 10.6),
        (x1, 10.6),
        F - 0.1,
        22.3,
        rust,
        [
            Opening(
                x - 0.9,
                F,
                1.8,
                3.9,
                arch=0.8999,
                depth=0.3,
                glass=glazing(
                    grid=(0.9, 3.9),
                    frame='#4a2a18',
                    frame_w=0.16,
                    glass='#7a6a50',
                    room=4,
                    lit=1.0,
                    lamp='#ffc98a',
                    lamp_nits=1.1,
                ),
                reveal=dress,
            )
            for x, w in A
        ],
    )
    b.wall((x0, zf - 1.1), (x0, 10.6), F, 22.3, rust)
    b.wall((x1, 10.6), (x1, zf - 1.1), F, 22.3, rust)
    b.cap(rect(x0, 10.6, x1, zf), F, granite)
    b.cap(rect(x0, 10.6, x1, zf - 1.1), 22.2, dress(color='#8c6a50'), down=True)
    b.wall((x1, zf - 1.1), (x0, zf - 1.1), 20.9, 22.3, rust)
    b.cap(rect(x0, zg, x1, zf - 0.4), top, gutter)


def turret(lod):
    if lod:
        b.prism(
            ngon(10, R, cx=TU[0], cz=TU[1]),
            12.6,
            43.3,
            windows(buff, grid=(2.35, 5.4), win=(1.0, 3.0), sill=1.2, reveal=0.3),
        )
        b.lathe([(R + 0.5, 43.3), (R + 0.2, 44.6), (0.1, 52.6)], seam, 10, cx=TU[0], cz=TU[1])
        return
    n = 16
    o = ngon(n, R, 11.25, *TU)
    w = 2 * R * math.sin(math.pi / n)
    for i in range(n):
        p, q = o[i], o[(i + 1) % n]
        mid = (p + q) / 2
        if mid[1] < 9.4:
            b.quad((p[0], 36, p[1]), (q[0], 36, q[1]), (q[0], 43.3, q[1]), (p[0], 43.3, p[1]), buff)
            continue
        with face(b, p, q) as L:
            X = [L / 2]
            on = i % 2 == 0
            for y0, y1, f, ops in (
                (12.6, 20.4, red, []),
                (20.4, 25.3, buff, row(X, 0.8, 21.0, 2.4, round_=True, **WIN) if on else []),
                (25.9, 31.4, buff, row(X, 1.0, 26.3, 4.3, mull=(1, 3), **WIN) if on else []),
                (31.4, 32.4, diaper, []),
                (32.8, 38.0, buff, row(X, 1.02, 33.2, 3.5, round_=True, mull=(1, 2), **WIN) if on else []),
                (38.6, 41.9, buff, row(X, 0.8, 39.0, 2.6, mull=(1, 2), **WIN)),
            ):
                b.wall((0, 0), (L, 0), y0, y1, f, ops, u0=i * w)
            if on:
                heads(X, 1.02, 36.19, 0.32, vous, 0.1)
                heads(X, 0.8, 23.0, 0.25, vous, 0.08)
            shaft(b, 0, 38.7, 41.8, 0.13, dress, rust, z=0.05, seg=6)
    for y0, y1, d, f in (
        (12.6, 14.4, 0.25, red),
        (25.3, 25.9, 0.2, rust),
        (32.4, 32.8, 0.18, rust),
        (38.0, 38.6, 0.16, leaf),
        (41.9, 42.5, 0.2, rust),
        (42.5, 43.2, 0.42, vous),
        (43.2, 43.6, 0.62, stern),
    ):
        b.lathe([(R - 0.05, y0), (R + d, y0), (R + d, y1), (R - 0.05, y1)], f, 24, cx=TU[0], cz=TU[1], crease=25)
    b.lathe(
        [
            (R + 0.7, 43.6),
            (R + 0.75, 43.8),
            (R * 0.82, 46.2),
            (R * 0.38, 49.7),
            (0.12, 52.6),
            (0.3, 52.9),
            (0.1, 53.2),
            (0.02, 54.4),
        ],
        seam,
        28,
        cx=TU[0],
        cz=TU[1],
        crease=30,
        radius_uv=2.6,
    )


def steps():
    n = 15
    yb = 13.15
    for i in range(n):
        t = 1 - (i + 1) / n
        y = yb + (15.75 - yb) * (i + 1) / n
        b.prism(
            rect(-12.0 - 3.5 * t, 13.8, 5.7 + 3.3 * t, 16.7 + 4.1 * t),
            y - (0.6 if i == 0 else 0.19),
            y,
            granite,
            top=granite,
        )
    for x in (-12.6, -3.2, 5.9):
        b.tube([(x, 16.7, 16.5), (x, 14.15, 20.6)], 0.03, gutter, seg=5)
        [
            b.box((x - 0.025, y, z - 0.025), (x + 0.025, y + 0.95, z + 0.025), gutter, faces='xXzZ')
            for y, z in ((15.75, 16.6), (14.5, 18.6), (13.2, 20.5))
        ]


def lamp_post(x, z, base=0.0):
    """cast-iron post with five opal globes"""
    y = gy(x, z) + base
    b.lathe(
        [(0.32, y), (0.3, y + 0.5), (0.16, y + 0.7), (0.1, y + 1.2), (0.075, y + 3.0), (0.12, y + 3.1)],
        gutter,
        8,
        cx=x,
        cz=z,
    )
    for dx, dz, h in ((0, 0, 3.75), (0.55, 0, 3.2), (-0.55, 0, 3.2), (0, 0.55, 3.2), (0, -0.55, 3.2)):
        if dx or dz:
            b.tube([(x, y + 2.85, z), (x + dx, y + h - 0.2, z + dz)], 0.025, gutter, seg=5)
        b.lathe(
            [
                (0.05, y + h - 0.2),
                (0.19, y + h - 0.08),
                (0.21, y + h + 0.05),
                (0.12, y + h + 0.2),
                (0.01, y + h + 0.23),
            ],
            led('globe', color='#dcd8cc', bright=0.12),
            10,
            cx=x + dx,
            cz=z + dz,
            crease=80,
        )
        b.spark((x + dx, y + h, z + dz), 'globe', 0.16)
    b.light('point', (x, y + 3.3, z), '#ffe6bf', 420, 15, channel='globe', size=0.5)


# ---- roofs behind it all, chimneys, ventilation towers, courtyard
def roofs(lod):
    b.poly([(-41, 38.5, 9.9), (32, 38.5, 9.9), (32, 53.5, -1.2), (-41, 53.5, -1.2)], seam, up=(0, 1, 0))
    b.poly([(-33, 38.4, -15.6), (23, 38.4, -15.6), (31.8, 53.5, -1.2), (-40.6, 53.5, -1.2)], seam, up=(0, 1, 0))
    for x0, x1, xr in ((-45.1, -20.7, -33.0), (11.0, 35.3, 23.3)):
        b.poly([(x0, 38.3, -66), (x0, 38.3, 2), (xr, 51.5, 2), (xr, 51.5, -62)], seam, up=(0, 1, 0))
        b.poly([(x1, 38.3, 2), (x1, 38.3, -66), (xr, 51.5, -62), (xr, 51.5, 2)], seam, up=(0, 1, 0))
    b.poly([(23.3, 51.5, -62), (-33, 51.5, -62), (-45, 38.4, -69.9), (35, 38.4, -69.9)], seam, up=(0, 1, 0))
    b.poly([(-33, 51.5, -62), (23.3, 51.5, -62), (35, 37.8, -54.0), (-45, 37.8, -54.0)], seam, up=(0, 1, 0))
    for xf, xr, z0, z1, zr in ((-48.6, -33.0, -36.0, -24.3, -30.15), (38.4, 23.3, -35.5, -23.7, -29.6)):
        [
            b.poly([(xf, 42.3, z), (xr, 42.3, z), (xr, 51.4, zr), (xf, 51.4, zr)], seam, up=(0, 1, 0))
            for z in (z0 - 0.2, z1 + 0.2)
        ]
    [
        b.poly([(x, 42.3, -73.2), (x, 42.3, -62), (-5.6, 51.4, -62), (-5.6, 51.4, -73.2)], seam, up=(0, 1, 0))
        for x in (-14.8, 3.5)
    ]
    if lod == 0:
        [
            b.tube([p, q], 0.1, gutter, seg=5)
            for p, q in (
                ((-40, 53.55, -1.2), (31, 53.55, -1.2)),
                ((-33, 51.55, -62), (-33, 51.55, -3)),
                ((23.3, 51.55, -62), (23.3, 51.55, -3)),
                ((-33, 51.55, -62), (23.3, 51.55, -62)),
            )
        ]
    for x, z, h, w, d in (
        (-26.1, -14.3, 53.2, 0.75, 0.5),
        (-35.7, -6.6, 54.6, 0.6, 0.55),
        (-35.7, -8.4, 54.6, 0.6, 0.55),
        (-31.2, -1.2, 57.0, 0.6, 0.8),
        (21.8, -1.2, 57.0, 0.6, 0.8),
        (-35.9, -48.6, 54.4, 0.8, 0.5),
        (-32.5, -64.3, 55.0, 0.8, 0.6),
        (27.5, -20.5, 53.4, 0.5, 0.8),
        (26.0, -45.0, 54.4, 0.8, 0.5),
        (24.0, -64.0, 55.0, 0.8, 0.6),
        (16.4, -14.0, 53.2, 0.75, 0.5),
    ):
        b.box((x - w, 42, z - d), (x + w, h, z + d), buff, faces='xXzZ')
        b.box((x - w - 0.1, h, z - d - 0.1), (x + w + 0.1, h + 0.35, z + d + 0.1), cap)
    for x, z in ((-23.6, -54.5), (13.9, -54.2)):
        q = rect(x - 3.15, z - 3.35, x + 3.15, z + 3.35)
        b.prism(q, 38, 58.4, buff if lod == 0 else windows(buff, grid=(1.5, 50.0), win=(0.55, 4.6), sill=51.6, room=0))
        b.prism(offset(q, 0.12), 49.9, 50.4, rust)
        b.prism(offset(q, 0.3), 57.6, 58.4, rust, bottom=stern)
        c = ((-1, 1), (1, 1), (1, -1), (-1, -1))
        at = lambda s, r, y: (x + s[0] * r, y, z + s[1] * (r + 0.1))
        [
            b.quad(at(s, 3.7, 58.4), at(t, 3.7, 58.4), at(t, 1.0, 61.6), at(s, 1.0, 61.6), tiles)
            for s, t in zip(c, c[1:] + c[:1])
        ]
        if lod:
            continue
        b.lathe([(0.9, 61.4), (0.9, 62.6), (0.6, 62.6), (0.6, 61.4)], stern, 10, cx=x, cz=z)
        for p0, p1 in sides(x - 3.15, z - 3.35, x + 3.15, z + 3.35):
            with face(b, p0, p1) as L:
                [
                    b.box((u - 0.32, 51.6, -0.02), (u + 0.32, 56.3, 0.03), void, faces='Z')
                    for u in spread(0.7, L - 0.7, 4)
                ]
                [
                    shaft(b, u, 51.5, 56.4, 0.14, dress, rust, z=0.08, seg=6)
                    for u in [0.7 + (L - 1.4) * j / 4 for j in range(5)]
                ]
                course(b, 0.3, L - 0.3, 56.4, 57.0, 0.1, rust)


def courtyard():
    for p0, p1, n in (
        ((-20.9, -15.3), (-20.9, -54.1), 9),
        ((11.2, -54.1), (11.2, -15.3), 9),
        ((11.2, -15.3), (-20.9, -15.3), 7),
        ((-20.9, -54.1), (11.2, -54.1), 7),
    ):
        with face(b, p0, p1) as L:
            yard = dress(color='#9a6b4c', block=(0.5, 0.2), joint=0.02)
            flat(L, 15.5, 20.5, yard, n, 1.4, 16.6, 2.6)
            flat(L, 20.5, 26.0, yard, n * 2, 1.1, 21.2, 3.6)
            flat(L, 26.0, 32.0, yard, n * 2, 1.1, 27.0, 3.6)
            flat(L, 32.0, 37.9, yard, n * 2, 1.1, 33.0, 3.0)
            course(b, 0, L, 37.3, 37.9, 0.4, stern)


def towerlet(x0, z0, x1, z1, west, lod):
    for i, (p, q) in enumerate(sides(x0, z0, x1, z1)):
        with face(b, p, q) as L:
            if i != (3 if west else 1):
                b.wall((0, 0), (L, 0), 12.6, 48.4, buff, u0=i * 9.0)
                continue
            if lod:
                flat(L, 12.6, 25.5, red, 1, 1.6, 19.6, 4.6)
                flat(L, 25.5, 38.0, buff, 1, 1.6, 27.0, 6.0)
                flat(L, 38.0, 48.4, buff, 2, 1.1, 39.2, 4.0)
                continue
            m = L / 2
            b.wall(
                (0, 0),
                (L, 0),
                12.6,
                24.7,
                red,
                row([m], 1.5, 14.9, 2.6, mull=(2, 2), **WIN) + row([m], 1.6, 19.7, 4.5, mull=(2, 3), **WIN),
                u0=z0,
            )
            b.wall((0, 0), (L, 0), 25.5, 36.6, buff, row([m], 1.6, 27.0, 6.2, round_=True, mull=(2, 4), **WIN), u0=z0)
            heads([m], 1.6, 32.4, 0.8, vbuff, 0.1, 27.05, 12)
            b.wall(
                (0, 0),
                (L, 0),
                37.5,
                48.4,
                buff,
                row((m - 0.8, m + 0.8), 1.05, 39.2, 4.0, round_=True, mull=(1, 3), **WIN),
                u0=z0,
            )
            heads((m - 0.8, m + 0.8), 1.05, 42.67, 0.3, vous, 0.1)
            arch(b, m, 42.67, 1.65, 0.5, 0.16, vous, 14)
            [shaft(b, m + s, 39.2, 42.65, 0.15, dress, rust, z=0.08) for s in (-1.5, 0, 1.5)]
            course(b, 0, L, 12.6, 14.1, 0.2, red)
            course(b, 0, L, 18.5, 19.3, 0.14, red)
            course(b, 0, L, 24.7, 25.5, 0.14, rust)
            course(b, 0, L, 36.6, 37.5, 0.3, leaf)
            course(b, 0, L, 45.6, 46.2, 0.08, leaf)
    q = offset(rect(x0, z0, x1, z1), 0.4)
    b.prism(q, 47.7, 48.5, stern, bottom=stern)
    spire(b, q, 48.5, 56.1, seam)


W0, E0, N0, S0 = -44.9, 35.1, -69.7, 9.7


def building(lod):
    P = lambda n, **k: b.part(n, lod=lod, refine=3.6 if lod == 0 else False, **k)
    with P('wings'):
        wing((-32.7, S0), (-20.0, S0), 'aaaa', lod)
        wing((11.0, S0), (23.8, S0), 'bab', lod)
        wing((W0, -55.6), (W0, -42.1), 'bab', lod, red)
        wing((W0, -18.2), (W0, -6.4), 'bab', lod, red)
        wing((E0, -5.9), (E0, -17.6), 'bab', lod, red, False)
        wing((E0, -41.6), (E0, -55.0), 'bab', lod, red, False)
        wing((23.1, N0), (3.3, N0), 'babab', lod, red, False)
        wing((-14.6, N0), (-33.2, N0), 'babab', lod, red, False)
        with face(b, (-32.7, S0), (-20.0, S0)) as L, b.at(0, 0, 0.35):
            dormer(6.2, 3.0, 38.3, 41.4, 43.9, 4.6, row([6.2], 1.6, 38.7, 2.9, round_=True, mull=(2, 3), **WIN), lod)
        with face(b, (11.0, S0), (23.8, S0)) as L, b.at(0, 0, 0.35):
            dormer(
                L / 2, 3.0, 38.3, 41.4, 43.9, 4.6, row([L / 2], 1.6, 38.7, 2.9, round_=True, mull=(2, 3), **WIN), lod
            )
        courtyard()
    with P('gables'):
        gabled((-48.4, -36.0), (-48.4, -24.3), lod)
        gabled((38.2, -23.7), (38.2, -35.5), lod)
        gabled((3.3, -73.1), (-14.6, -73.1), lod, 5)
        for p, q in (((-14.6, -73.1), (-14.6, N0)), ((3.3, N0), (3.3, -73.1))):
            b.wall(p, q, 12.6, 42.4, buff)
        for t in (
            (-48.7, -42.1, -44.6, -36.0, True),
            (-48.7, -24.3, -44.6, -18.2, True),
            (35.0, -41.6, 38.6, -35.5, False),
            (35.0, -23.7, 38.6, -17.6, False),
        ):
            towerlet(*t, lod)
    with P('pavilions'):
        [pavilion(*p, lod) for p in PAV]
    with P('tower'):
        tower(lod)
    with P('front'):
        front(lod)
        turret(lod)
        steps() if lod == 0 else None
    with P('roofs'):
        roofs(lod)


for lod in (0, 1):
    building(lod)
with b.part('lamps', lod=0, bake=False, refine=False):
    [lamp_post(*p) for p in ((-17.2, 21.6), (9.9, 21.4), (-3.2, 22.2, 0.9), (20.5, 27.0), (-26.0, 25.5))]
with b.part('pedestal', lod=0):
    b.box((-4.2, 12.6, 21.2), (-2.2, gy(-3.2, 22.2) + 0.9, 23.2), granite, faces='xXzZY')
for x in (-9.0, -3.0, 2.2):
    b.light('point', (x, 20.8, 12.3), '#ffc98a', 260, 9, channel='porch', size=0.4)

# ---- amber floodlights: the south face of the tower brightest, the entrance front next, the rest from spill
b.flood((-13.5, 14.2, 37), (-0.03, 1.0, -0.42), 2.4e6, 120, 5, 15)
b.flood((-17.5, 14.2, 36), (0.03, 1.0, -0.8), 5.5e5, 90, 8, 24)
b.flood((-15.5, 14.2, 31), (0, 1.0, -1.6), 7e4, 60, 16, 40)
for x, c in ((-6.0, 1.0), (2.0, 0.9), (13.0, 0.7), (20.0, 0.55), (-27.0, 0.4), (31.0, 0.5), (-41.0, 0.45)):
    b.flood((x, 14.2, 28), (0, 1.0, -1.05), 5.2e4 * c, 60, 22, 46)
for q, y in (
    (rect(-45, -15.5, 35.2, 9.8), 45.0),
    (rect(-45, -69.8, -20.9, -15.4), 43.0),
    (rect(11.2, -69.8, 35.2, -15.4), 43.0),
    (rect(-21, -69.8, 11.3, -54.2), 43.0),
    (rect(-48.5, -36, -44.5, -24.3), 45.0),
    (rect(35, -35.5, 38.3, -23.7), 45.0),
    (rect(-14.6, -73.2, 3.3, -69.6), 45.0),
    (rect(*T), 91.0),
    (rect(-11, 9.5, 4.8, 12.5), 46.0),
    (ngon(12, R, cx=TU[0], cz=TU[1]), 43.0),
):
    b.solid(q, y, buff)
for w, *_ in PAV:
    b.solid(rect(*w), 49.0, buff)
out = max(
    polys(
        unary_union(
            [sbox(*w) for w, *_ in PAV]
            + [
                sbox(-45, -69.8, 35.2, 9.8),
                sbox(-48.8, -42.1, 38.6, -17.6),
                sbox(-14.6, -73.2, 3.3, -69),
                sbox(*T),
                Polygon(ngon(10, R, cx=TU[0], cz=TU[1])),
                sbox(-11, 9, 5, 10.6),
            ]
        )
    ),
    key=lambda p: p.area,
)
b.collide(ring(out.simplify(0.3)), 12.5, 40.0)
for x0, x1 in ((-11, -9.8), (-6.7, -5.0), (-1.0, 0.6), (3.6, 4.8)):
    b.collide(rect(x0, 12.9, x1, 14.2), 12.5, 22.0)
for i in range(4):
    t = 1 - i / 3.0
    b.collide(rect(-12.0 - 3.3 * t, 10.5, 5.7 + 3.1 * t, 16.7 + 3.9 * t), 12.5, 13.6 + i * 0.7)
finish(b)
