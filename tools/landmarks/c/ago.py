"""Art Gallery of Ontario: 130 m of curved glass over Dundas Street with wooden ribs behind it and torn-off ends like sails, the blue titanium box with its spiral stair above the brick Grange house on the park side.
The cross-sections of the glass front were measured in the City's massing model every 3 m; windows, stair and house come from photographs. World metres."""

from scipy.interpolate import PchipInterpolator
from kit import *

b = Landmark(
    'ago', 'Art Gallery of Ontario', 'c', ground=20.0, near=560.0, ao=6.0, replaces=[459], osm=[141693334, 242550201]
)
G = 18.4
b.channel('fir', (1.0, 0.74, 0.46), on='street')
b.channel('signs', (1.0, 0.95, 0.86), on='street', nits=180)
b.channel('red', (1.0, 0.05, 0.04), on='street', nits=60)
b.channel('cool', (0.9, 0.96, 1.0), on='street')
fir = fin('wood', '#a5713f', rough=0.5, flood='fir', streaks=0.0, grime=0.1, macro=0.05)
steel = fin('metal_dark', '#3a3633', rough=0.5, metal=0.3)
sail = fin('metal_panel', '#7d8a93', metal=0.6, rough=0.35, flood='fir')
skin = glazing(
    glass='#c4d6dd',
    reflect=0.34,
    grid=(2.98, 1.62),
    frame='#5b4a3a',
    frame_w=0.028,
    mull_w=0.03,
    opacity=0.3,
    room=0,
    wobble=0.5,
)
far = glazing(
    glass='#9fb4bf',
    reflect=0.42,
    grid=(2.98, 1.62),
    frame='#5b4a3a',
    frame_w=0.05,
    room=4,
    lamp='#e2883a',
    lamp_nits=0.26,
)
band_ = glazing(
    glass='#59605c',
    reflect=0.38,
    grid=(2.98, 2.35),
    frame='#4c3a2b',
    frame_w=0.05,
    room=3,
    storey=0,
    ceiling=1,
    room_bays=2200,
    room_depth=5,
    lamp='#ffd9a4',
    lamp_nits=0.55,
)
shop = glazing(
    glass='#a9aca4',
    reflect=0.2,
    grid=(1.49, 2.9),
    frame='#2e2a27',
    frame_w=0.04,
    room=3,
    storey=0,
    ceiling=1,
    room_bays=2200,
    room_depth=8,
    lamp='#ffe0b0',
    lamp_nits=1.1,
)
conc = fin('concrete', '#a49b8b', block=(2.98, 1.4), joint=0.012, streaks=0.35, grime=0.5)
lime = fin('limestone', '#a9a08f', streaks=0.3)
tar = fin('roof_gravel', '#8a867d')
brick = fin('brick_red', '#6d3f33', tone=0.1, streaks=0.2, grime=0.5)
trim = fin('stucco', '#d6d1c4', streaks=0.2, grime=0.35)
blue = fin(
    'metal_panel',
    '#3a86b6',
    metal=1.0,
    rough=0.36,
    block=(1.35, 0.42),
    stagger=0.5,
    joint=0.012,
    joint_dark=0.35,
    tone=0.09,
    hue=0.5,
    streaks=0.1,
    grime=0.15,
    macro=0.08,
    flood='cool',
)
inox = fin('metal_panel', '#c9cbca', metal=1.0, rough=0.33, streaks=0.08, flood='cool')
panel = glazing(
    glass='#8e9894',
    reflect=0.3,
    grid=(1.9, 3.72),
    frame='#777d79',
    frame_w=0.05,
    room=3,
    storey=0,
    ceiling=1,
    room_bays=2200,
    room_depth=7,
    lamp='#fff2dc',
    lamp_nits=0.32,
)

# ---------------------------------------------------------------- the glass front: sections (z, y) from the lower edge
# to the roof, west to east
SEC = {
    -890.3: [(-416.2, 26.4), (-415.4, 27.4), (-414.3, 28.6), (-413.2, 29.8), (-412.6, 30.4)],
    -883.5: [(-417.0, 26.5), (-416.4, 28.0), (-415.4, 30.4), (-414.2, 32.6), (-412.9, 34.4)],
    -877.0: [(-417.7, 26.9), (-417.2, 30.0), (-416.2, 33.5), (-414.9, 36.9), (-413.5, 39.2), (-411.9, 40.6)],
    -869.0: [(-418.4, 27.1), (-417.9, 30.5), (-416.9, 34.5), (-415.4, 38.0), (-413.6, 41.0), (-412.4, 41.9)],
    -850.0: [(-419.4, 27.4), (-419.1, 31.0), (-418.4, 35.0), (-417.1, 38.3), (-415.2, 40.8), (-413.3, 42.4)],
    -820.0: [(-420.2, 27.5), (-419.9, 31.5), (-419.1, 35.5), (-417.6, 38.8), (-415.7, 41.0), (-413.9, 42.2)],
    -790.0: [(-420.5, 27.5), (-420.2, 31.5), (-419.3, 35.5), (-417.8, 38.7), (-415.9, 40.9), (-413.9, 42.0)],
    -760.0: [(-420.1, 27.0), (-419.3, 30.0), (-418.1, 33.0), (-416.8, 36.0), (-415.4, 38.5), (-413.1, 41.0)],
    -741.0: [(-419.0, 26.8), (-418.1, 29.3), (-417.0, 32.0), (-416.1, 35.0), (-414.9, 38.0), (-413.6, 40.3)],
    -730.0: [(-418.0, 26.5), (-417.0, 29.0), (-415.6, 31.5), (-414.6, 34.5), (-413.3, 37.5), (-411.3, 40.8)],
    -721.0: [(-417.3, 26.4), (-415.5, 28.5), (-413.7, 31.0), (-412.0, 34.0), (-410.3, 37.0), (-407.2, 40.5)],
    -715.3: [(-416.6, 26.5), (-414.3, 28.5), (-412.4, 31.0), (-410.4, 33.5), (-408.4, 36.0), (-406.0, 38.5)],
}
K = 13
XS = np.array(sorted(SEC))


def even_steps(p, n):
    p = A3(p)
    s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    t = np.linspace(0, s[-1], n)
    return np.c_[np.interp(t, s, p[:, 0]), np.interp(t, s, p[:, 1])]


_hull = PchipInterpolator(
    XS,
    np.stack(
        [
            even_steps(PchipInterpolator(np.arange(len(SEC[x])), SEC[x])(np.linspace(0, len(SEC[x]) - 1, 40)), K)
            for x in XS
        ]
    ),
)


def section(x, back=0.0):
    """The curve at x as (K, 3); back = offset into the building."""
    p = _hull(x)
    if back:
        t = np.gradient(p, axis=0)
        t /= np.linalg.norm(t, axis=1)[:, None]
        p = p + np.c_[t[:, 1], -t[:, 0]] * back
    return np.c_[np.full(len(p), x), p[:, 1], p[:, 0]]


W, E = -877.0, -746.0
BAYS = np.linspace(W, E, 45)


def hull(x0, x1, n, f, back=0.0, rev=False):
    """Glass between two x values; seen from the street x falls to the right."""
    X = np.linspace(x1, x0, n + 1)
    P = np.stack([section(x, back) for x in X], 1)
    v = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P[:, len(X) // 2], axis=0), axis=1))]
    uv = np.stack([np.c_[W - X, np.full(len(X), q)] for q in v])
    if rev:
        P, uv = P[:, ::-1], uv[:, ::-1]
    b.patch(P, f, crease=60, uv=uv)


def front(lod):
    if lod:
        hull(W, E, 12, far)
        hull(XS[0], W, 3, far)
        hull(E, XS[-1], 5, far)
        hull(XS[0], W, 3, sail, 0.05, True)
        hull(E, XS[-1], 5, sail, 0.05, True)
    else:
        for x in np.r_[
            np.linspace(XS[0] + 0.3, W - 2.6, 4), BAYS, np.linspace(E + 2.9, XS[-1] - 0.3, 10)
        ]:  # curved wooden ribs
            p, q = section(x, 0.28), section(x, 0.28 + 0.42 * (1 if W <= x <= E else 0.6))
            w = 0.09
            for s in (-1, 1):
                b.patch(np.stack([p + (s * w, 0, 0), q + (s * w, 0, 0)][::s], 1)[::-1], fir, crease=50)
            b.patch(np.stack([p + (w, 0, 0), p - (w, 0, 0)], 1), fir, crease=50)
            b.patch(np.stack([q - (w, 0, 0), q + (w, 0, 0)], 1), fir, crease=50)
        for k in (3, 6, 9):
            b.tube([section(x, 0.5)[k] for x in np.linspace(XS[0] + 0.3, XS[-1] - 0.3, 40)], 0.07, steel, 5)
        for x in (XS[0], XS[-1]):
            b.tube(section(x), 0.16, steel, 6)
        for k in (0, K - 1):
            b.tube([section(x)[k] for x in np.linspace(XS[0], XS[-1], 60)], 0.13, steel, 6)
    b.quad(
        (E, 26.7, -413.9),
        (W, 26.7, -413.9),
        (W, 41.4, -413.6),
        (E, 40.4, -413.4),
        fir(block=(1.49, 2.4), joint=0.01, tone=0.09),
    )
    top = [section(x)[-1] for x in np.linspace(W, E, 12)]
    b.patch(
        np.stack([[(x, y + 0.02, z) for x, y, z in top], [(x, 39.4, z + 3.0) for x, y, z in top]]),
        fin('metal_panel', '#a9adad', rough=0.45, metal=0.6),
    )
    b.poly(
        [(x, 26.72, section(x)[0][2] + 0.2) for x in BAYS[::4]] + [(E, 26.72, -413.6), (W, 26.72, -413.6)],
        fir,
        up=(0, 1, 0),
    )
    # outward-leaning band of windows below it, soffit, sign strip
    X = np.linspace(-722.0, W, 54 if not lod else 10)
    hi = np.array([section(x)[0] for x in X])
    lo = hi * (1, 0, 1) + np.c_[0 * X, np.full(len(X), 23.3), np.interp(X, [W, -870, -746, -722], [2.2, 2.6, 2.6, 1.8])]
    v = np.stack([np.c_[W - X, np.zeros(len(X))], np.c_[W - X, np.full(len(X), 4.7)]])
    b.patch(np.stack([lo, hi - (0, 0.15, 0)]), band_, crease=60, uv=v)
    b.patch(np.stack([hi - (0, 0.15, 0.0), hi + (0, 0.1, -0.12)]), steel, crease=60)
    b.patch(
        np.stack([np.c_[X, np.full(len(X), 22.6), lo[:, 2] + 0.02], np.c_[X, np.full(len(X), 23.32), lo[:, 2] - 0.02]]),
        steel,
        crease=60,
    )
    b.patch(
        np.stack([np.c_[X, np.full(len(X), 22.6), np.full(len(X), -412.0)], np.c_[X, np.full(len(X), 22.6), lo[:, 2]]]),
        conc(color='#8d867a'),
    )
    if not lod:
        for x in np.r_[BAYS, np.arange(E + 2.98, -722.0, 2.98)]:
            h, l = (
                section(x)[0],
                section(x)[0] * (1, 0, 1) + (0, 23.3, np.interp(x, [W, -870, -746, -722], [2.2, 2.6, 2.6, 1.8])),
            )
            b.tube([l - (0, 0, 0.05), h - (0, 0.15, 0.05)], 0.055, fin('wood', '#5b4431'), 4)
        for i, t in enumerate(('ART GALLERY OF ONTARIO', "MUSÉE DES BEAUX-ARTS DE L'ONTARIO")):
            with b.part('letters', 0, bake=False), b.at(-817.0 - i * 13.6, 22.72, -417.72, 180):
                b.text(t, sign('signs', '#e9e6df'), 0.5, 0.06, weight=600, tracking=0.03, align='right')
        with b.part('letters', 0, bake=False), b.at(-843.5, 21.0, -416.4, 180):
            b.text('AGO', sign('red', '#c51218', bright=0.6), 1.75, 0.7, weight=800, tracking=0.02)
    # ground floor: concrete piers, glass and panels between them, a few steps
    b.box((-722.0, G, -413.7), (W, 22.6, -413.6), shop, faces='z') if False else b.quad(
        (-722.0, 20.6, -413.6), (W, 20.6, -413.6), (W, 22.6, -413.6), (-722.0, 22.6, -413.6), shop
    )
    b.quad((-722.0, G, -413.7), (W, G, -413.7), (W, 20.6, -413.7), (-722.0, 20.6, -413.7), conc)
    for i, x in enumerate(np.arange(W, -721.9, 8.94)):
        b.box((x - 0.55, G, -416.2), (x + 0.55, 22.6, -413.6), conc, faces='xXz')
        if i in (2, 5, 9, 12, 14, 15):
            b.box((x + 0.55, G, -414.4), (min(x + 8.4, -722.0), 22.6, -413.6), conc, faces='xXz')
    if not lod:
        g = 19.6
        for i in range(4):
            b.box(
                (-858.0, g - 0.5, -419.3 + i * 0.38),
                (-787.0, g + 0.28 * (i + 1), -413.7),
                lime(block=(1.8, 5.0)),
                faces='xXzY',
            )
        for x in (-846.3, -834.5, -822.7, -810.9, -799.1):
            b.tube([(x, 20.75, -418.1), (x, 21.6, -418.1), (x, 21.6, -416.5), (x, 20.75, -416.5)], 0.028, inox, 6)


# ---------------------------------------------------------------- roofs behind it
def blocks(lod):
    for x0, z0, x1, z1, y, f in (
        (-862.0, -413.5, -780.6, -383.4, 39.3, lime),
        (-887.0, -412.4, -860.0, -381.8, 33.4, brick),
        (-882.0, -382.0, -844.6, -324.5, 39.3 if lod else 39.2, conc),
        (-797.0, -384.2, -768.3, -333.2, 39.3, conc),
        (-782.0, -393.4, -760.5, -383.0, 39.3, conc),
        (-780.6, -412.4, -722.2, -393.5, 33.3, conc),
        (-760.4, -394.1, -714.2, -384.0, 33.3, conc),
        (-846.0, -384.0, -796.0, -331.6, 32.0, conc),
    ):
        if y == 39.2:
            b.box((x0, G, z0), (x1, 39.3, -331.9), f, faces='xXzZ', top=tar)
            b.box((-886.7, G, -350.4), (x0, 30.5, z1), f, faces='xzZ', top=tar)
            b.box((x0, G, -331.9), (-856.8, 30.5, z1), f, faces='XZ', top=tar)
            continue
        b.box((x0, G, z0), (x1, y, z1), f, faces='xXzZ', top=tar)
    b.box((-722.3, G, -412.5), (-714.2, 33.3, -393.0), conc, faces='xXzZ', top=tar)
    glassroof = glazing(
        grid=(1.5, 1.5),
        glass='#8ea5a8',
        reflect=0.4,
        frame='#c7c9c6',
        frame_w=0.05,
        room=4,
        lamp='#ffe9c8',
        lamp_nits=0.22,
    )
    for x0, x1, y0, y1 in ((-834.6, -820.0, 34.0, 39.5), (-820.0, -805.2, 39.5, 34.0)):
        b.quad((x0, y0, -357.4), (x1, y1, -357.4), (x1, y1, -382.6), (x0, y0, -382.6), glassroof)
    b.poly(
        [
            (-834.6, 32.0, -382.6),
            (-834.6, 34.0, -382.6),
            (-820.0, 39.5, -382.6),
            (-805.2, 34.0, -382.6),
            (-805.2, 32.0, -382.6),
        ],
        conc,
        up=(0, 0, -1),
    )
    for x0, x1 in ((-850.7, -844.5), (-842.0, -835.9), (-825.0, -811.8), (-802.6, -796.6), (-794.0, -787.9)):
        b.loft(
            [
                [(x1, 39.3, -406.2), (x1, 39.3, -411.9), (x0, 39.3, -411.9), (x0, 39.3, -406.2)],
                [(x1 - 1, 41.8, -407.4), (x1 - 1, 41.8, -412.0), (x0 + 1, 41.8, -412.0), (x0 + 1, 41.8, -407.4)],
            ],
            lime,
            crease=5,
        )
        b.cap(rect(x0 + 1, -412.0, x1 - 1, -407.4), 41.8, glassroof)
    for i in range(7):
        z = -405.9 + i * 3.05
        b.poly(
            [(-884.1, 35.0, z), (-884.1, 33.4, z + 2.2), (-868.5, 33.4, z + 2.2), (-868.5, 35.0, z)],
            fin('metal_panel', '#a9adad'),
            up=(0, 1, 1),
        )
        b.quad((-868.5, 33.4, z), (-884.1, 33.4, z), (-884.1, 35.0, z), (-868.5, 35.0, z), glassroof)
    for r in ((-851.6, -395.3, -837.2, -389.3), (-803.4, -395.7, -788.9, -389.6)):
        b.box((r[0], 39.2, r[1]), (r[2], 43.7, r[3]), lime, faces='xXzZ', top=tar)
    win = glazing(
        glass='#76857f', reflect=0.34, frame='#8c8a80', room=1, room_bays=1, lamp_nits=0.8, lit=0.5, frame_w=0.04
    )
    with b.at(0, 0, -324.45):
        facade(
            b,
            -886.7,
            -856.8,
            G,
            30.5,
            conc,
            [(even(-886.7, -856.8, 8, 1.0), y, 2.0, 1.9, dict(hood=0)) for y in (20.6, 24.0, 27.3)],
            lime,
            win,
            steel,
            lod,
        )
    with b.at(-714.15, 0, 0, 90):
        facade(
            b,
            384.0,
            412.5,
            G,
            33.35,
            conc,
            [
                ([398.0], 20.2, 20.0, 2.6, dict(mull=(8, 1), hood=0, glass=shop)),
                (even(385.0, 411.0, 5), 28.6, 2.2, 2.2, dict(hood=0)),
            ],
            lime,
            win,
            steel,
            lod,
        )


# ---------------------------------------------------------------- titanium box over the Grange
def box(lod):
    x0, x1, z0, z1, y0, ym, y1 = -850.4, -789.5, -357.3, -331.5, 32.5, 40.5, 60.4
    xa, xb = -843.9, -800.9
    T = [(x0, y1), (x0, ym), (xa, ym), (xa, y0), (xb, y0), (xb, ym), (x1, ym), (x1, y1)]
    R = [
        (-834.3, 58.3),
        (-834.3, 43.9),
        (-830.6, 43.9),
        (-830.6, 36.6),
        (-810.3, 36.6),
        (-810.3, 43.9),
        (-807.2, 43.9),
        (-807.2, 58.3),
    ]
    d = 1.6
    b.poly([(x, y, z1) for x, y in T], blue, holes=[[(x, y, z1) for x, y in R]])
    b.poly([(x, y, z0) for x, y in T], blue, up=(0, 0, -1))
    for x, n in ((x0, 'x'), (x1, 'X')):
        b.box((min(x, x), ym, z0), (x, y1, z1), blue, faces=n)
    b.box((xa, y0, z0), (xb, ym, z1), blue, faces='xXy')
    b.poly([(x0, ym, z0), (xa, ym, z0), (xa, ym, z1), (x0, ym, z1)], blue, up=(0, -1, 0))
    b.poly([(xb, ym, z0), (x1, ym, z0), (x1, ym, z1), (xb, ym, z1)], blue, up=(0, -1, 0))
    b.cap(rect(x0, z0, x1, z1), y1 - 0.5, tar)
    b.box((x0, 30.5, z0), (x1, ym + 0.2, z1 - 6.0), conc, faces='xXzZ')
    n = len(R)
    for i in range(n):
        p, q = R[i], R[(i + 1) % n]
        c = A3((-820.7, 47.0, 0))
        m = A3(((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 0))
        e = (0, np.sign(47.0 - m[1]), 0) if p[1] == q[1] else (np.sign(c[0] - m[0]), 0, 0)
        b.poly([(*p, z1), (*q, z1), (*q, z1 - d), (*p, z1 - d)], blue(color='#2f6f98'), up=e)
    b.poly([(x, y, z1 - d + 0.02) for x, y in R], panel)
    for r in ((-844.6, -351.9, -836.0, -344.6), (-823.5, -352.0, -816.2, -340.8), (-803.8, -352.2, -795.1, -345.0)):
        b.box(
            (r[0], y1 - 0.5, r[1]),
            (r[2], 65.0, r[3]),
            fin('metal_panel', '#8f9596', rib=0.3, rib_shape=1),
            faces='xXzZ',
            top=tar,
        )
    # spiral stair: a steel ribbon that swings out of the recess and back in
    n = 34 if not lod else 12
    a = np.radians(np.linspace(196, -160, n))
    y = np.linspace(53.6, 43.2, n)
    rr = np.interp(np.arange(n), [0, n * 0.2, n * 0.8, n], [3.9, 4.3, 4.3, 3.4])
    cx, cz = -829.6, -331.6
    P = lambda r, h: np.c_[cx + r * np.cos(a), y + h, cz + r * np.sin(a)]
    for r0, h0, h1, f in ((0.0, -0.35, 1.55, inox),):
        b.patch(np.stack([P(rr, h0), P(rr, h1)][::-1]), f, crease=60)
        b.patch(np.stack([P(rr - 0.06, h0), P(rr - 0.06, h1)]), f, crease=60)
        b.patch(np.stack([P(rr, h0), P(rr - 1.9, h0)]), f, crease=60)
        b.patch(np.stack([P(rr, h0), P(rr - 1.9, h0)][::-1]), f, crease=60)
        b.patch(np.stack([P(rr - 1.9, h0), P(rr - 1.9, h1 - 0.3)]), f, crease=60)
        b.patch(np.stack([P(rr - 1.96, h0), P(rr - 1.96, h1 - 0.3)][::-1]), f, crease=60)
    m = n // 2
    b.patch(
        np.stack([P(rr, 1.55)[:m], P(rr, 3.3)[:m]][::-1]),
        glazing(grid=(1.4, 1.75), glass='#93a09e', reflect=0.36, room=4, lamp='#ffeed2', lamp_nits=0.3),
        crease=60,
    )
    b.patch(np.stack([P(rr + 0.25, 3.3)[:m], P(rr + 0.25, 3.75)[:m]][::-1]), inox, crease=60)
    q = P(rr + 0.25, 3.75)[:m]
    c = np.tile((cx, 57.4, cz), (m, 1))
    b.patch(np.stack([q, c * (1, 0, 1) + q * (0, 1, 0)][::-1]), inox, crease=60)
    b.patch(np.stack([q, c * (1, 0, 1) + q * (0, 1, 0)]), inox, crease=60)
    b.box((-834.2, 55.6, -333.0), (-829.5, 56.0, -328.6), inox)
    b.lathe(
        [(2.5, 44.0), (2.5, 58.0)], panel(glass='#7c8582'), 14 if not lod else 7, -10, 190, cx=cx, cz=-333.2
    ) if False else None


def grange(lod):
    """Georgian house of 1817: two floors, five bays, white pediment and porch."""
    sash = trim(color='#e2ded2')
    pane = panes(0.38, 0.46, frame='#dedacd', frame_w=0.022, room=2, lamp_nits=1.0)
    shut = fin('wood_painted', '#1f2621')
    y = 30.0
    W_ = dict(mull=(1, 2), mull_w=0.06, hood=0.26, depth=0.14)
    xs = [-821.2, -818.4, -813.5, -808.6, -805.8]
    r = (-823.3, -330.0, -803.6, -316.8)
    with side(b, r, 's') as (lo, hi):
        facade(
            b,
            lo,
            hi,
            G,
            y,
            brick,
            [([x for x in xs if x != -813.5], 21.2, 1.15, 2.35, W_), (xs, 25.9, 1.15, 2.0, W_)],
            sash,
            pane,
            sash,
            lod,
        )
        if not lod:
            for x in xs:
                for h, k in ((21.2, 2.35), (25.9, 2.0)):
                    if x != -813.5 or h > 22:
                        [
                            b.box((x + s * 0.95 - 0.27, h, 0), (x + s * 0.95 + 0.27, h + k, 0.06), shut, faces='xXyYZ')
                            for s in (-1, 1)
                        ]
            b.box((-814.4, 20.2, 0), (-812.6, 23.6, 0.08), shut, faces='xXYZ')
            band(b, lo, hi, 24.7, 24.9, 0.06, sash)
        b.poly([(-818.1, y, 0.35), (-808.9, y, 0.35), (-813.5, 32.9, 0.35)], brick)
        b.sweep(
            [(-818.7, y, 0.35), (-813.5, 33.1, 0.35), (-808.3, y, 0.35)],
            [(-0.2, -0.1), (0.2, -0.1), (0.2, 0.25), (-0.2, 0.25)],
            sash,
            up=(0, 0, 1),
        )
        b.box((-818.7, y - 0.3, 0), (-808.3, y + 0.05, 0.6), sash)
        disc(b, -813.5, 31.1, 0.55, pane, 0.4, 16)
        arch(b, -813.5, 31.1, 0.55, 0.75, 0.1, sash, 16, z=0.35, a1=360)
        for s in (-1, 1):
            b.quad(
                *[
                    (-813.5 + s * 5.3, y + 0.1, 0.75),
                    (-813.5 + s * 5.3, y + 0.1, -5.0),
                    (-813.5, 33.3, -6.5),
                    (-813.5, 33.3, 0.75),
                ][::s],
                fin('roof_shingle', '#5c6a70'),
            )
        for x in (-816.4, -814.6, -812.4, -810.6):
            column(b, x, 2.7, 20.3, 23.9, 0.2, sash, 12 if not lod else 6, base=not lod)
        b.box((-817.0, 23.9, 0), (-810.0, 24.6, 3.1), sash)
        b.box((-817.0, G, 0), (-810.0, 20.3, 3.2), lime, faces='xXYZ')
    for s in 'wen':
        with side(b, r, s) as (lo, hi):
            facade(
                b,
                lo,
                hi,
                G,
                y,
                brick,
                [(even(lo, hi, 4, 1.0), h, 1.1, k, W_) for h, k in ((21.2, 2.35), (25.9, 2.0))] if s != 'n' else (),
                sash,
                pane,
                sash,
                lod,
            )
    b.cornice(rect(*r), y - 0.35, [(0, 0), (0.3, 0.1), (0.42, 0.3), (0.42, 0.42), (0, 0.5)], sash)
    hip(b, *r, y + 0.05, 32.6, fin('roof_shingle', '#5c6a70'), over=0.35)
    r2 = (-839.2, -331.5, -823.3, -322.8)
    for s in 'swn':
        with side(b, r2, s) as (lo, hi):
            facade(
                b,
                lo,
                hi,
                G,
                29.4,
                brick,
                [(even(lo, hi, 4 if s != 'w' else 2, 0.8), h, 1.1, k, W_) for h, k in ((21.2, 2.3), (25.6, 1.9))],
                sash,
                pane,
                sash,
                lod,
            )
    b.cornice(rect(*r2), 29.1, [(0, 0), (0.3, 0.1), (0.38, 0.4), (0, 0.46)], sash)
    hip(b, *r2, 29.45, 31.2, fin('roof_shingle', '#5c6a70'), over=0.3)
    for x, z in ((-822.4, -328.0), (-804.5, -328.0), (-822.4, -318.6), (-804.5, -318.6)):
        b.box((x - 0.55, 30.0, z - 0.9), (x + 0.55, 34.4, z + 0.9), brick, faces='xXzZY')


for lod in (0, 1):
    with b.part('front', lod, refine=2.0 if not lod else False):
        front(lod)
    with b.part('house', lod, refine=2.5 if not lod else False):
        blocks(lod)
        box(lod)
        grange(lod)
with b.part('glass', 0, surface='landmark_clear', refine=False):
    hull(W, E, 44, skin)
    hull(XS[0], W, 5, skin)
    hull(E, XS[-1], 11, skin)

for x in BAYS[1::2]:
    b.flood((x, 27.1, -418.6), (0, 1.0, 0.75), 5200, 18, 35, 78)
for x in (-846.0, -794.0):
    b.flood((x, 30.9, -318.0), (0, 1.0, -0.42), 5000, 45, 20, 45)
b.flood((-829.0, 34.0, -325.0), (0, 1.0, -0.3), 3000, 30, 20, 40)
for x in (-862.0, -838.0, -814.0, -790.0, -766.0):
    b.light('point', (x, 23.6, -420.6), (1.0, 0.78, 0.5), 520, 17, channel='signs')
b.solid([(x, section(x)[K // 2][2]) for x in BAYS[::6]] + [(E, -413.4), (W, -413.4)], 34.0, far)
b.solid(rect(-887.0, -413.4, -714.2, -384.0), 34.0, tar)
b.solid(rect(-882.0, -384.0, -768.3, -331.6), 39.0, tar)
b.solid(rect(-850.4, -357.3, -789.5, -331.5), 60.4, blue)
b.solid(rect(-839.2, -331.5, -803.6, -316.8), 31.0, brick)
b.collide(
    [
        (-889.0, -412.4),
        (W, -416.3),
        (-722.0, -416.3),
        (-714.2, -412.0),
        (-714.2, -384.0),
        (-768.3, -384.0),
        (-768.3, -331.5),
        (-803.6, -316.8),
        (-839.2, -322.8),
        (-856.8, -324.5),
        (-886.7, -324.5),
    ],
    G,
    40.0,
)
b.save()
