"""Royal Ontario Museum: the crystal on Bloor Street, the stone wing of 1933 on Queen's Park, the older west wing and the galleries between them.
The corners of the crystal were measured in the City's massing model and in three photographs solved with photocam.py; they agree within about 0.3 m. Everything is in world metres."""

from kit import *

b = Landmark('rom', 'Royal Ontario Museum', 'c', ground=38.0, near=520.0, ao=6.0, replaces=[673], osm=[4942687])
FOOT = 36.4
b.channel('flood', (1.0, 0.80, 0.55), on='street')
b.channel('cool', (0.90, 0.96, 1.0), on='street')
b.channel('letters', (1.0, 1.0, 1.0), on='street', nits=140)

alu = fin(
    'metal_panel',
    '#bfc1c2',
    metal=1.0,
    rough=0.36,
    detail=0.3,
    normal=0.3,
    block=(0.25, 9.7),
    stagger=0.0,
    joint=0.03,
    joint_dark=0.93,
    joint_depth=0.5,
    tone=0.045,
    hue=0.15,
    streaks=0.12,
    grime=0.3,
    macro=0.05,
    flood='cool',
)
slate = alu(color='#565e66', block=(1.25, 4.85), joint_dark=0.6)
black = fin('metal_dark', '#16181a', rough=0.42, metal=0.4, streaks=0.0, flood='cool')
bar = fin('metal_dark', '#272d33', rough=0.55, metal=0.0, streaks=0.0, flood='cool')
glass = glazing(
    glass='#a7b9b5',
    reflect=0.42,
    room=3,
    storey=4.9,
    room_bays=2200,
    room_depth=14.0,
    lamp='#f2ffe6',
    lamp_nits=0.5,
    wobble=0.5,
)
thin = glazing(glass='#70848f', reflect=0.5, room=4, lamp='#dff0ff', lamp_nits=0.05)
plainstone = fin(
    'limestone', '#9c8762', block=(0.62, 0.235), stagger=0.37, tone=0.17, hue=0.9, streaks=0.25, grime=0.5, macro=0.12
)
stone = rubble('#9c8762', 0.62, 0.25, 0.4, tone=0.19, hue=0.9)
trim = fin('limestone', '#b8a582', streaks=0.35, grime=0.55, macro=0.12)
ashlar = trim(color='#ab9670', block=(1.5, 0.62), joint=0.008, tone=0.07, hue=0.4)
seam = fin('metal_panel', '#8d9293', metal=0.7, rough=0.42, rib=0.55, rib_shape=2, streaks=0.2)
tar = fin('roof_gravel', '#7d7a73')
buff = fin('brick_buff', '#b09a70', tone=0.05, streaks=0.3, grime=0.5)
win = panes(0.33, 0.42)

# ---------------------------------------------------------------- the crystal: five prisms leaning against each other
T, R, NE, S1, B0, A2 = map(
    A3,
    [
        (-513.1, 66.6, -2012.9),
        (-519.3, 75.3, -1966.7),
        (-495.5, 43.9, -2005.4),
        (-503.9, 55.0, -1973.5),
        (-523.3, 38.0, -1989.2),
        (-500.2, 38.0, -1999.3),
    ],
)
M, G, W, P, C0 = map(
    A3,
    [
        (-530.6, 61.7, -2005.2),
        (-567.0, 37.8, -1998.0),
        (-578.7, 48.8, -1996.3),
        (-556.4, 70.7, -1984.3),
        (-497.9, 47.0, -1996.5),
    ],
)
e1, e2 = plane(T, NE, S1), plane(T, NE, B0)
R, C0 = drop(R, e1), drop(C0, e1)
A2 = slide(A2, e2)
D = drop((-527.7, 56.5, -1999.5), e2)
mf = plane(M, D, B0)
D2, MF = drop((-523.8, 62.7, -1992.0), mf), slide((-528.6, 38.0, -1998.0), mf)
nf, wn = plane(M, MF, (-538.2, 38.0, -1992.2)), plane(G, W, P)
X, V = meet(nf, wn, 38.0), meet(nf, wn, 54.1)
W1, W2, W3, N1, K1 = map(
    A3,
    [
        (-569.0, 45.4, -1976.8),
        (-555.8, 57.2, -1967.6),
        (-552.5, 63.6, -1967.4),
        (-532.7, 64.2, -1983.5),
        (-561.4, 38.4, -1976.4),
    ],
)
q0, q2, q3, q4, q5, q6, q7, q8, q9 = map(
    A3,
    [
        (-531.3, 59.7, -1978.7),
        (-533.4, 63.4, -1960.3),
        (-526.5, 60.9, -1953.3),
        (-525.2, 70.3, -1963.9),
        (-541.1, 64.7, -1949.1),
        (-538.7, 67.9, -1950.5),
        (-511.3, 64.1, -1970.2),
        (-504.1, 65.1, -1963.7),
        (-506.7, 72.0, -1936.8),
    ],
)
S, S2, S3, S4, S5 = map(
    A3,
    [
        (-589.1, 58.4, -1918.3),
        (-578.3, 73.7, -1916.1),
        (-544.6, 68.4, -1925.5),
        (-544.6, 61.4, -1925.5),
        (-542.9, 60.4, -1937.0),
    ],
)
on = lambda p, q, y: p + (q - p) * (y - p[1]) / (q[1] - p[1])  # point of an edge at height y
A2g, B0g, MFg, Xg, Gg = (
    lower(A2, NE, FOOT),
    lower(B0, D, FOOT),
    lower(MF, M, FOOT),
    lower(X, V, FOOT),
    lower(G, W, FOOT),
)


def slots(f, plain, barred=(), lod=0, fw=0.1):
    """Narrow strips of glass in dark frames that run across a facet and over each other; `barred` ones hold a row of small square panes. Returns the outline to leave out of the cladding."""
    out = unary_union([f.strip(*s) for s in (*plain, *barred)]).intersection(f.poly)
    if lod:
        f.draw(b, out, thin, glass=True)
        return out
    g = unary_union([f.strip(p, q, w - 2 * fw) for p, q, w in plain] + [Polygon()]).difference(
        unary_union([f.strip(*s) for s in barred] + [Polygon()])
    )
    sq = []
    for p, q, w in barred:
        a, c = f.uv([p, q])
        L = np.hypot(*(c - a))
        d = (c - a) / L
        n = max(1, round(L / 1.12))
        for i in range(n):
            m = a + d * L * (i + 0.5) / n
            sq.append(LineString([m - d * 0.3, m + d * 0.3]).buffer(w / 2 - 0.22, cap_style='flat'))
    g = unary_union([g, *sq]).intersection(f.poly)
    f.raised(b, out.difference(g), -0.16, 0.035, bar)
    f.draw(b, g.buffer(0.01), thin, -0.1, glass=True)
    return out


def crystal(lod):
    # bright east slope: a net of slots and two windows with grey sills along the edge over Bloor Street
    f = Face([T, NE, C0, S1, R], (0.8, 0.6, 0), (-0.6, 0.8, -2.7))
    edge = lambda p, q, w: f.strip(p, q, w)
    net = slots(
        f,
        [
            ((-497.9, 47.0, -1996.7), (-514.7, 68.8, -2008.3), 0.5),
            ((-519.1, 74.7, -1965.5), (-512.0, 65.1, -2012.2), 0.45),
            ((-504.9, 56.2, -1975.3), (-516.5, 71.1, -2001.6), 0.9),
        ],
        [
            ((-518.5, 74.0, -1970.0), (-509.1, 61.6, -1985.6), 1.05),
            ((-518.5, 74.0, -1976.5), (-503.1, 53.8, -1999.8), 1.05),
            ((-517.0, 71.8, -1985.1), (-506.0, 57.5, -2000.8), 1.05),
            ((-510.8, 63.8, -1999.4), (-507.8, 59.8, -2003.8), 1.05),
        ]
        if not lod
        else [],
        lod,
    )
    wins = []
    for q, d1, d2 in (
        (
            [(-503.1, 53.8, -1999.9), (-498.6, 47.9, -2006.7), (-495.8, 44.2, -2005.6), (-500.6, 50.6, -1998.0)],
            (4.5, -5.9, -6.8),
            (-2.6, 3.2, -1.9),
        ),
        (
            [(-508.3, 60.5, -2003.2), (-504.2, 55.1, -2008.8), (-501.0, 51.0, -2007.6), (-505.3, 56.6, -2001.6)],
            (4.1, -5.4, -5.6),
            (-3.0, 3.9, -1.6),
        ),
    ):
        g = f.shape(q)
        sill = f.strip(q[1], q[2], 2.4).intersection(g)
        f.pane(
            b,
            g.difference(sill),
            glass,
            bar,
            0.12,
            None if lod else f.lines(g, d1, 1.5, 0.09, 0.4).union(f.lines(g, d2, 1.9, 0.09)),
            lod=lod,
        )
        f.draw(b, sill, slate, 0.02)
        wins.append(g)
    f.draw(b, f.poly.difference(unary_union([net, *wins])), alu)
    # face over Bloor Street, leaning far out: the long kite window, a corner window on the ground, a cut and a low
    # window beside the entrance
    f = Face([B0g, A2g, NE, T, D], (0.3, -0.3, -1.0), (0.64, 0.47, -0.6))
    K = [(-511.9, 62.3, -2010.5), (-505.5, 54.4, -2007.9), (-506.0, 43.2, -2000.1), (-515.6, 39.1, -1993.2)]
    k = f.shape(K)
    rim = f.shape([on(NE, T, 65.4), on(NE, T, 54.4), K[1], K[0]])
    L = f.shape(
        [(-502.3, 45.6, -2003.3), on(A2, NE, 41.0), A2g, lower((-509.5, 38.0, -1995.0), (-502.3, 45.6, -2003.3), FOOT)]
    )
    J = f.shape(
        [(-526.5, 49.0, -1995.2), (-517.9, 44.5, -1995.9), (-519.8, 42.1, -1993.4), (-525.8, 45.1, -1992.9)]
    ).intersection(f.poly)
    long, cross = A3(K[3]) - A3(K[0]), A3((-505.5, 47.0, -2002.0)) - A3((-513.5, 52.0, -2003.0))
    f.pane(
        b,
        k,
        glass,
        bar,
        0.16,
        None if lod else f.lines(k, long, 1.45, 0.08, 0.3).union(f.lines(k, cross, 2.3, 0.08)),
        lod=lod,
    )
    f.draw(b, rim.difference(k), slate(color='#3a4046'), 0.0)
    f.pane(
        b,
        L,
        glass,
        black,
        0.14,
        None
        if lod
        else unary_union(
            [f.strip(A2g, NE, 3.4), f.lines(L, (-0.9, 0.1, 0.5), 2.2, 0.1), f.lines(L, (-2.0, 3.4, -3.0), 2.0, 0.1)]
        ),
        lod=lod,
    )
    f.pane(
        b,
        J,
        glass,
        bar,
        0.12,
        None if lod else f.lines(J, (8.6, -4.5, -0.7), 1.2, 0.07).union(f.lines(J, (1.9, 2.4, -2.5), 1.6, 0.07)),
        lod=lod,
    )
    s = slots(f, [((-521.7, 61.0, -2005.5), (-522.6, 47.1, -1995.6), 0.5)], lod=lod)
    g = f.poly.difference(unary_union([k, rim, L, J, s]))
    line = f.uv([T + (0, 4, 0), K[0], K[3], lower(K[3], K[0], FOOT - 3)])
    right = f.turned((0.17, 0.78, -0.6))
    mid = A3(k.centroid.coords[0])
    for p in cut(g, line):
        east = (f.at(p.representative_point().coords[0]) - f.at(mid))[0] @ (1, 0, -0.15) > 0
        (f if east else right).draw(b, p if east else f.to(right, p), alu)
    f = Face([C0, NE, A2g, (A2g[0] - 0.6, FOOT, -1996.0)], (0.9, -0.4, 0.1), A2 - NE)
    f.draw(b, f.poly, alu(color='#8b8e90'))
    # west slope of the same prism, never seen from the street
    for t in (
        (T, D, D2),
        (T, D2, R),
        (D2, q0, R),
        (q0, q2, R),
        (R, q2, q4),
        (q2, q3, q4),
        (R, q4, q7),
        (R, q7, S1),
        (S1, q7, q8),
        (q7, q4, q9),
        (q7, q9, q8),
        (q4, q3, q9),
        (q2, q6, q3),
        (N1, q0, D2),
        (N1, q2, q0),
        (N1, q6, q2),
        (M, D2, N1),
        (M, N1, V),
        (V, N1, P),
        (P, N1, q6),
        (P, q6, q5),
        (P, q5, W3),
        (W3, q5, S3),
        (W3, S3, S2),
        (P, W3, W2),
        (P, W2, W),
        (W, W2, W1),
        (W2, W3, S2),
        (W2, S2, S),
    ):
        f = Face(t, (0, 1, 0))
        f.draw(b, f.poly, alu)
    for t, o in (
        ((S, S2, S3, S4), (0, 0, 1)),
        ((S3, q5, S5, S4), (1, 0, 0)),
        ((q5, q6, q3, S5), (0.3, 0, 1)),
        ((q8, q9, (-506.7, 58, -1936.8), (-504.1, 56, -1963.7)), (1, 0, 0)),
        ((q9, q3, (-526.5, 58, -1953.3), (-506.7, 58, -1936.8)), (-0.4, 0, 1)),
    ):
        b.poly(t, alu, up=o)
    # middle prism: the face over the entrance and the one that turns west
    f = Face([M, D2, D, B0g, MFg], (0.6, -0.1, -0.6), (-1.9, -2.1, -2.8))
    Q = f.shape([(-526.6, 48.9, -1996.5), (-530.2, 57.0, -2003.9), (-529.6, 49.6, -2001.6), (-527.5, 45.9, -1997.7)])
    door = f.shape(
        [
            (-524.5, 40.6, -1991.7),
            (-528.2, 40.7, -1998.0),
            lower((-527.9, 38.0, -1997.0), (-528.2, 40.7, -1998.0), FOOT),
            lower((-524.2, 38.0, -1991.0), (-524.5, 40.6, -1991.7), FOOT),
        ]
    )
    f.pane(
        b,
        Q,
        glass,
        black,
        0.14,
        None
        if lod
        else unary_union(
            [f.strip(M, MF, 2.5), f.lines(Q, (-3.6, 8.1, -7.4), 1.5, 0.08), f.lines(Q, (-1.0, -3.5, -1.5), 2.0, 0.08)]
        ),
        lod=lod,
    )
    s = slots(f, [((-527.6, 45.7, -1997.5), (-524.7, 40.4, -1992.0), 0.95)], lod=lod)
    f.pane(
        b,
        door,
        glass(lamp_nits=0.9),
        black,
        0.3,
        None
        if lod
        else f.lines(door, (0, 1, 0.1), 1.45, 0.09).union(
            f.strip((-524.4, 40.35, -1991.5), (-528.2, 40.45, -1997.8), 0.75)
        ),
        back=0.6,
        proud=0.12,
        lod=lod,
    )
    f.draw(b, f.poly.difference(unary_union([Q, s, door])), alu)
    if not lod:  # name over the doors
        with b.part('letters', 0, bake=False), b.at(M=f.frame((-526.3, 40.27, -1994.6), 0.13)):
            b.text(
                'ROYAL ONTARIO MUSEUM', sign('letters', '#e8e8e4', bright=0.6), 0.26, 0.02, weight=600, tracking=0.03
            )
    f = Face([M, MFg, Xg, V], (-0.5, -0.3, -0.8), (4.1, -7.9, 0.3))
    g = f.shape(
        [
            (-545.5, 45.8, -1991.2),
            (-535.0, 42.2, -1995.5),
            lower((-531.8, 38.3, -1996.2), (-535.0, 42.2, -1995.5), FOOT),
            lower((-538.7, 38.4, -1992.0), (-545.5, 45.8, -1991.2), FOOT),
        ]
    ).intersection(f.poly)
    f.pane(
        b,
        g,
        glass,
        bar,
        0.16,
        None if lod else f.lines(g, (10.5, -3.6, -4.3), 1.75, 0.09).union(f.lines(g, (6.8, 7.4, -0.8), 2.1, 0.09)),
        lod=lod,
    )
    s = slots(
        f,
        [
            ((-535.1, 60.1, -2001.9), (-529.8, FOOT, -1996.7), 0.5),
            ((-546.6, 55.6, -1993.3), (-535.7, 42.5, -1995.2), 0.7),
            ((-529.8, 51.7, -2002.2), (-538.7, 44.2, -1994.0), 1.0),
        ],
        lod=lod,
    )
    f.draw(b, f.poly.difference(unary_union([g, s])), alu)
    # west prism
    f = Face([Gg, Xg, V, P, W], (-0.2, 0.4, -1.0), P - W)
    q3w = f.shape(
        [
            (-545.4, 45.7, -1991.3),
            (-554.4, 55.4, -1989.5),
            (-557.1, 53.6, -1990.6),
            (-559.8, 54.7, -1990.6),
            (-551.0, 45.5, -1992.6),
        ]
    ).intersection(f.poly)
    dw = f.shape([(-563.0, 49.2, -1993.3), (-563.3, 41.7, -1996.0), (-556.0, FOOT, -1996.6), (-542.4, FOOT, -1994.4)])
    entry = f.shape(
        [(-548.8, 39.9, -1994.5), (-552.6, 39.9, -1995.0), (-551.8, FOOT, -1996.0), (-549.0, FOOT, -1995.6)]
    )
    for h, off in ((q3w, 0.3), (dw, 0.0)):
        f.pane(
            b,
            h.difference(entry),
            glass,
            bar,
            0.16,
            None if lod else f.lines(h, (-9.0, 9.7, 1.8), 1.7, 0.09, off).union(f.lines(h, (6.0, 6.0, 0.0), 1.9, 0.09)),
            lod=lod,
        )
    f.pane(
        b,
        entry,
        glass(lamp_nits=0.9),
        black,
        0.25,
        None if lod else f.lines(entry, (0, 1, 0), 1.4, 0.1),
        back=0.5,
        proud=0.25,
        lod=lod,
    )
    up = lambda x, y0, y1: ((x, y0, 0), (x - (y1 - y0) * 0.18, y1, 0))
    foot = lambda p: drop(p, wn)
    fall = [
        ((-549.2, 48.2, -1991), (-549.2, 41.6, -1993.2), 0.5),
        ((-560.8, 62.8, -1987.7), (-560.8, 48.4, -1993), 0.5),
        ((-564.1, 64.6, -1987.6), (-564.1, 49.9, -1993), 0.5),
        ((-567.4, 60.3, -1989.8), (-567.4, FOOT, -1998.5), 0.5),
        ((-571.2, 57.0, -1991.6), (-571.2, 49.1, -1994.6), 0.45),
        ((-563.0, 41.9, -1996), (-563.0, FOOT, -1998), 0.5),
    ]
    comb = [
        ((-569.1, 50.4), (-571.9, 48.7)),
        ((-569.7, 48.9), (-571.5, 48.3)),
        ((-570.1, 48.2), (-572.4, 46.6)),
        ((-569.3, 47.5), (-572.1, 46.4)),
        ((-568.6, 46.5), (-569.7, 45.5)),
        ((-570.0, 46.9), (-572.1, 45.2)),
    ]
    zw = lambda x, y: float(wn[0][2] - ((x - wn[0][0]) * wn[1][0] + (y - wn[0][1]) * wn[1][1]) / wn[1][2])
    at = lambda x, y: (x, y, zw(x, y))
    s = slots(
        f,
        [(at(*p[:2]), at(*q[:2]), w) for p, q, w in fall]
        + [(at(-559.8, 52.9), at(-570.9, 41.9), 0.5), (at(-556.6, 54.6), at(-568.2, 60.0), 0.9)]
        + ([] if lod else [(at(*p), at(*q), 0.34) for p, q in comb]),
        lod=lod,
    ).difference(unary_union([q3w, dw]))
    f.draw(b, f.poly.difference(unary_union([q3w, dw, entry, s])), alu)
    for t in ((Gg, W, W1), (Gg, W1, lower(K1, W1, FOOT))):
        f = Face(t, (-0.8, -0.4, 0.1))
        f.draw(b, f.poly, alu(color='#8b8e90'))


# ---------------------------------------------------------------- wing of 1933
E, NZ, SZ, MID = -484.7, -1996.0, -1857.2, -1927.75


def triple(b, xc, y, w, h, gap, glass, n=3, arch=0.0, frame_mull=(1, 1), depth=0.28):
    p = w + gap
    return [
        Opening(
            xc + (i - (n - 1) / 2) * p - w / 2,
            y,
            w,
            h,
            arch=arch,
            depth=depth,
            glass=glass,
            frame=black,
            frame_w=0.05,
            mull=frame_mull,
            reveal=trim,
            seg=5,
        )
        for i in range(n)
    ]


def bay():
    """One bay of the long front, origin at its middle: a deep panel with two rows of three windows and a carved slab between them."""
    with b.at(0, 0, -0.42):
        wall(
            b,
            -1.9,
            1.9,
            41.9,
            49.5,
            trim,
            triple(b, 0, 42.15, 0.98, 2.5, 0.24, win) + triple(b, 0, 46.95, 0.98, 2.42, 0.24, win),
        )
        b.box((-1.72, 45.0, 0), (1.72, 46.6, 0.05), trim, faces='xXyYZ')
        b.poly(
            [(-1.6, 45.1, 0.06), (1.6, 45.1, 0.06), (1.6, 46.5, 0.06), (-1.6, 46.5, 0.06)], carved(trim, 1.6, 4, 0.6)
        )
        for x in (-0.61, 0.61):
            b.box((x - 0.09, 42.0, 0), (x + 0.09, 49.45, 0.16), trim, faces='xXZ')
    band(b, -2.15, 2.15, 41.6, 41.9, 0.14, trim)
    band(b, -2.05, 2.05, 49.5, 49.72, 0.16, trim)
    dentils(b, -1.95, 1.95, 49.38, 0.13, 0.1, 0.12, 0.24, trim)
    band(b, -1.75, 1.75, 51.75, 51.93, 0.1, trim)


def front(z0, bays, ends):
    """Long wall between two z values given by its left (south) end; bays and end windows in metres from there."""
    L = abs(z0[0] - z0[1])
    hole = [Opening(x - 1.9, 41.9, 3.8, 7.6, depth=0.42, reveal=trim) for x in bays] + [
        o for x in bays for o in triple(b, x, 51.95, 0.74, 1.85, 0.34, win, arch=0.365)
    ]
    for x in ends:
        hole += (
            triple(b, x, 42.2, 0.9, 2.4, 0.3, win, 2)
            + triple(b, x, 46.6, 0.9, 2.8, 0.3, win, 2)
            + triple(b, x, 51.95, 0.74, 1.6, 0.34, win, 2)
        )
    wall(b, 0, L, 40.45, 57.15, stone, hole)
    b.box((-0.02, FOOT, -0.2), (L + 0.02, 40.3, 0.16), ashlar, faces='xXZ')
    b.poly([(0, 40.3, 0.16), (L, 40.3, 0.16), (L, 40.5, 0), (0, 40.5, 0)], trim)
    band(b, 0, L, 57.0, 57.35, 0.16, trim)
    m = b.capture(bay)
    for x in bays:
        b.paste(m, x)
    for x in ends:
        for y in (42.05, 46.45, 51.8):
            band(b, x - 1.25, x + 1.25, y - 0.16, y, 0.1, trim)


def north_gable(lod):
    """End wall in a frame centred on it: buttresses, giant arch with carved field over three tall windows, framed row below."""
    g = [
        (-9.9, 40.2),
        (9.9, 40.2),
        (9.9, 56.6),
        (5.9, 56.6),
        (5.9, 57.6),
        (3.9, 57.6),
        (0, 59.9),
        (-3.9, 57.6),
        (-5.9, 57.6),
        (-5.9, 56.6),
        (-9.9, 56.6),
    ]
    if lod:
        b.poly([(x, y, 0) for x, y in g], stone)
        b.box((-9.95, FOOT, -0.3), (9.95, 40.2, 0.12), ashlar, faces='xXYZ')
        b.poly(
            [(-2.6, 44.9, 0.05), (2.6, 44.9, 0.05), (2.6, 49.2, 0.05), (-2.6, 49.2, 0.05)],
            win(grid=(1.7, 4.3), frame_w=0.25, frame='#b8a582'),
        )
        arch(b, 0, 49.9, 0.05, 3.7, 0.06, trim, 10)
        return
    hole = [(3.05 * math.cos(a), 49.9 + 3.05 * math.sin(a)) for a in np.radians(np.linspace(0, 180, 21))]
    hole = [(3.05, 44.4)] + hole + [(-3.05, 44.4)]
    low = [(-2.65, 39.95), (2.65, 39.95), (2.65, 43.0), (-2.65, 43.0)]
    gg = g[:]
    gg[0], gg[1] = (-9.9, 39.9), (9.9, 39.9)
    b.poly(
        [(x, y, 0) for x, y in gg],
        stone,
        holes=[
            [(x, y, 0) for x, y in hole[::-1]],
            [(x, y, 0) for x, y in ((-2.65, 40.1), (-2.65, 43.0), (2.65, 43.0), (2.65, 40.1))],
        ],
    )
    H = A3(hole)
    H = np.r_[H, H[:1]]
    b.patch(np.stack([np.c_[H[::-1], np.full(len(H), z)] for z in (-1.0, 0.0)]), trim, crease=25)
    with b.at(0, 0, -1.0):
        wall(
            b,
            -3.05,
            3.05,
            44.4,
            49.75,
            trim,
            triple(b, 0, 44.95, 1.32, 4.25, 0.3, win(grid=(0.33, 0.43), lamp_nits=2.0, room=3, storey=6.0)),
        )
        for x in (-2.62, -0.81, 0.81, 2.62):
            b.lathe(
                [(0.2, 44.5), (0.2, 44.7), (0.13, 44.8), (0.13, 48.9), (0.2, 49.1), (0.24, 49.35)],
                trim,
                10,
                cx=x,
                cz=0.16,
            )
        b.box((-3.0, 49.35, 0), (3.0, 49.95, 0.45), carved(trim, 0.6, 2), faces='yYZ')
        disc(b, 0, 49.95, 3.04, carved(trim, (1.45, 2.2), 4, 0.9), 0.1, 20, 0, 180)
    arch(b, 0, 49.9, 3.05, 3.4, 0.12, carved(trim, 0.35, 3), 28)
    arch(b, 0, 49.9, 3.4, 3.72, 0.24, carved(trim, 0.32, 2), 28)
    for s in (-1, 1):
        b.box((s * 3.05, 48.9, 0), (s * 3.8, 49.9, 0.26), trim)
    band(b, -3.5, 3.5, 44.1, 44.4, 0.3, trim)
    dentils(b, -3.3, 3.3, 43.95, 0.15, 0.2, 0.16, 0.34, trim)
    with b.at(0, 0, -0.35):
        wall(b, -2.65, 2.65, 40.1, 43.0, trim, triple(b, 0, 40.35, 0.98, 2.45, 0.52, win(lamp_nits=1.6)))
    b.poly([(-2.65, 40.1, 0), (2.65, 40.1, 0), (2.65, 40.1, -0.35), (-2.65, 40.1, -0.35)], trim)
    b.poly([(-2.65, 43.0, 0), (2.65, 43.0, 0), (2.65, 43.0, -0.35), (-2.65, 43.0, -0.35)], trim, up=(0, -1, 0))
    band(b, -3.0, 3.0, 43.0, 43.28, 0.2, trim)
    for s in (-1, 1):
        b.box((s * 2.65, 40.1, -0.35), (s * 2.95, 43.0, 0.12), trim)
    for s in (-1, 1):  # buttress strips with a small round-headed window
        x0, x1 = sorted((s * 5.0, s * 9.8))
        with b.at(0, 0, 0.95):
            wall(
                b,
                x0,
                x1,
                40.2,
                56.5,
                stone,
                [Opening(s * 7.1 - 0.4, 51.3, 0.8, 1.75, arch=0.395, depth=0.3, glass=win, frame=black, reveal=trim)],
            )
        b.box((x0, FOOT, 0), (x1, 56.5, 0.95), stone, faces='xX')
        b.box((x0 - 0.1, 56.5, -0.3), (x1 + 0.1, 56.8, 1.05), trim, faces='xXyYZ')
    b.box((-4.9, FOOT, -0.3), (4.9, 39.9, 0.16), ashlar, faces='YZ')
    b.box((-9.9, FOOT, 0.1), (-4.9, 40.1, 1.1), ashlar, faces='xXYZ')
    b.box((4.9, FOOT, 0.1), (9.9, 40.1, 1.1), ashlar, faces='xXYZ')
    b.sweep(
        [(5.95, 57.6, 0), (3.9, 57.6, 0), (0, 59.9, 0), (-3.9, 57.6, 0), (-5.95, 57.6, 0)],
        [(-0.3, 0), (0.12, 0), (0.12, 0.24), (-0.3, 0.24)],
        trim,
    )
    hx = [(0.55 * math.cos(a), 56.0 + 0.68 * math.sin(a)) for a in np.radians(np.arange(6) * 60 + 30)]
    b.poly([(x, y, 0.08) for x, y in hx], carved(trim, 1.1, 1))
    b.tube([(4.45, 57.4, 0.12), (4.45, 48.4, 0.12)], 0.06, black, 6)


def queens_park(lod):
    for zl, zr in ((SZ, MID + 9.4), (MID - 9.4, NZ)):
        with b.at(E, 0, zl, 90):
            L = zl - zr
            if lod:
                wall(
                    b,
                    0,
                    L,
                    40.3,
                    57.3,
                    windows(
                        plainstone,
                        grid=(7.13, 5.0),
                        win=(3.4, 2.4),
                        sill=2.1,
                        off=(-1871.2 + 3.565 - zl) % 7.13 * -1,
                        mull=(3, 1),
                        mull_w=0.25,
                        frame='#b8a582',
                        room=1,
                        lamp_nits=0.8,
                    ),
                )
                b.box((0, FOOT, -0.2), (L, 40.3, 0.16), ashlar, faces='xXYZ')
                continue
            south = zl == SZ
            first = zl - (-1871.2 if south else -1941.4)
            front((zl, zr), [first + 7.13 * i for i in range(7)], [4.6] if south else [L - 5.0])
    m = (E - 504.4) / 2
    ys = 57.35
    for z0, z1 in ((SZ + 0.6, MID + 9.4), (MID - 9.4, NZ + 0.6)):
        b.quad((E + 0.1, ys, z0), (E + 0.1, ys, z1), (-494.55, 59.4, z1), (-494.55, 59.4, z0), seam)
        b.quad((-504.5, ys, z1), (-504.5, ys, z0), (-494.55, 59.4, z0), (-494.55, 59.4, z1), seam)
    b.box((-504.4, FOOT, NZ + 0.3), (E - 0.3, 57.3, SZ - 0.3), stone, faces='x')
    with b.at(-494.55, 0, NZ, 180):
        north_gable(lod)
    with b.at(-494.55, 0, SZ, 0):
        north_gable(lod)
    # entrance block with the giant arch
    b.box((-505.0, 57, MID - 9.7), (E, 63.4, MID + 9.7), stone, faces='xXzZ')
    b.box((-505.0, FOOT, MID - 9.7), (E, 57.0, MID + 9.7), stone, faces='zZ')
    flat_roof(b, rect(-505.0, MID - 9.7, E, MID + 9.7), 63.4, tar, stone, 0.5, 0.4, trim)
    X1 = -480.3
    for s in (-1, 1):
        b.box((E - 0.1, FOOT, MID + s * 9.3), (X1, 61.1, MID + s * 9.3 - s * 0.01), stone, faces='zZ')
    b.box((E, 61.1, MID - 9.3), (X1, 61.4, MID + 9.3), trim, faces='XYzZ')
    with b.at(X1, 0, MID, 90):
        r, ys = 3.8, 52.4
        if lod:
            wall(
                b,
                -9.3,
                9.3,
                FOOT,
                61.1,
                stone,
                [Opening(-r, 40.4, 2 * r, 15.8, arch=r - 0.005, depth=0.9, seg=6, reveal=trim)],
            )
            b.poly(
                [(-r, 40.4, -0.9), (r, 40.4, -0.9), (r, 50.6, -0.9), (-r, 50.6, -0.9)],
                win(grid=(2.5, 5.0), frame_w=0.4, frame='#b8a582'),
            )
            b.poly([(-r, 50.6, -0.9), (r, 50.6, -0.9), (r, 56.3, -0.9), (-r, 56.3, -0.9)], trim)
        else:
            wall(
                b,
                -9.3,
                9.3,
                43.0,
                61.1,
                stone,
                [Opening(-r, 43.0 + 0.01, 2 * r, ys + r - 43.01, arch=r - 0.005, depth=1.1, seg=28, reveal=trim)],
            )
            wall(b, -9.3, 9.3, FOOT, 43.0, ashlar, [Opening(-3.6, 40.4, 7.2, 2.59, depth=1.4, reveal=trim)])
            band(b, -9.4, 9.4, 42.95, 43.2, 0.16, trim)
            with b.at(0, 0, -1.1):
                wall(
                    b,
                    -r,
                    r,
                    43.0,
                    50.7,
                    trim,
                    triple(b, 0, 44.4, 1.62, 6.1, 0.5, win(grid=(0.27, 0.55), room=3, storey=7.0, lamp_nits=1.4)),
                )
                for x in (-3.35, -1.06, 1.06, 3.35):
                    b.lathe(
                        [(0.3, 43.4), (0.3, 43.8), (0.19, 43.95), (0.18, 49.8), (0.28, 50.05), (0.34, 50.5)],
                        trim,
                        12,
                        cx=x,
                        cz=0.3,
                    )
                b.box((-r, 50.6, 0), (r, 51.9, 0.5), carved(trim, 1.25, 4, 0.7), faces='yYZ')
                b.box((-r, 51.9, 0), (r, 52.3, 0.62), trim, faces='yYZ')
                dentils(b, -r, r, 51.72, 0.18, 0.6, 0.18, 0.36, trim)
                disc(b, 0, 52.3, r, carved(trim, (1.9, 3.2), 4, 0.9), 0.12, 28, 0, 180)
                disc(b, 0, 52.3, 1.1, carved(trim, 0.9, 1), 0.4, 18, 0, 180)
                arch(b, 0, 52.3, 1.1, 1.5, 0.5, carved(trim, 0.4, 3), 18)
            for i, (r0, r1, d, k) in enumerate(((3.8, 4.15, 0.1, 3), (4.15, 4.6, 0.2, 2), (4.6, 4.95, 0.34, 3))):
                arch(b, 0, ys, r0, r1, d, carved(trim, r1 - r0, k), 36)
            for s in (-1, 1):
                for x, w in ((4.0, 0.34), (4.5, 0.3)):
                    b.lathe(
                        [
                            (w * 0.8, 43.2),
                            (w * 0.8, 43.5),
                            (w * 0.55, 43.65),
                            (w * 0.5, 51.2),
                            (w * 0.8, 51.6),
                            (w * 0.9, 52.3),
                        ],
                        trim,
                        10,
                        cx=s * x,
                        cz=0.22,
                    )
                b.box((s * 3.8, 52.2, 0), (s * 5.0, 52.45, 0.5), trim)
            with b.at(0, 0, -1.4):
                wall(
                    b,
                    -3.6,
                    3.6,
                    40.4,
                    43.0,
                    trim,
                    [
                        Opening(
                            x - 0.85,
                            40.42,
                            1.7,
                            2.35,
                            depth=0.3,
                            glass=glazing(
                                glass='#b9b49c',
                                room=3,
                                storey=0,
                                ceiling=1,
                                room_depth=9,
                                lamp='#ffe0ac',
                                lamp_nits=1.6,
                            ),
                            frame=fin('metal_dark', '#6b4a22', metal=0.9, rough=0.4),
                            frame_w=0.12,
                            mull=(2, 1),
                            mull_w=0.1,
                        )
                        for x in (-2.35, 0, 2.35)
                    ],
                )
            for x in (-3.62, -1.2, 1.2, 3.62):
                b.box((x - 0.42, 40.0, -0.2), (x + 0.42, 43.9, 0.95), trim, faces='xXYZ')
                b.lathe(
                    [(0.3, 43.9), (0.34, 44.1), (0.22, 44.3), (0.34, 44.7), (0.2, 45.1), (0, 45.3)],
                    trim,
                    10,
                    cx=x,
                    cz=0.45,
                )
            b.box((-3.3, 42.75, -1.4), (3.3, 43.05, 0.7), trim, faces='yYZ')
            band(b, -9.35, 9.35, 58.1, 58.35, 0.12, trim)
            dentils(b, -9.2, 9.2, 60.75, 0.35, 0.16, 0.3, 0.62, trim)
            b.poly(
                [(-3.4, 58.6, 0.03), (3.4, 58.6, 0.03), (3.4, 60.1, 0.03), (-3.4, 60.1, 0.03)],
                carved(trim, 1.4, 4, 0.8),
            )
            for s in (-1, 1):
                b.box((s * 8.9, FOOT, 0), (s * 9.9, 59.9, 0.5), stone, faces='xXYZ')
                b.poly(
                    [(s * 8.85, 59.9, 0.55), (s * 9.95, 59.9, 0.55), (s * 9.95, 60.7, 0), (s * 8.85, 60.7, 0)],
                    trim,
                    up=(0, 1, 1),
                )
                x = s * 6.95
                cloth = lambda c: fin('stucco', c, detail=0.2, streaks=0.05, grime=0.1, rough=0.8)
                for y0, y1, c in ((43.6, 47.2, '#1f4e5f'), (47.2, 53.4, '#d8cfb8'), (53.4, 57.4, '#c9853a')):
                    b.box((x - 1.45, y0, 0.3), (x + 1.45, y1, 0.36), cloth(c), faces='xXZz')
                for i, (dy, rr, c) in enumerate(
                    ((49.2, 0.95, '#1f4e5f'), (51.4, 0.6, '#c9853a'), (55.4, 1.0, '#e8dfc8'))
                ):
                    disc(b, x + s * 0.1 * i, dy, rr, cloth(c), 0.375, 24)
                b.tube([(x - 1.6, 57.45, 0.34), (x + 1.6, 57.45, 0.34)], 0.05, black, 6)
        steps(b, -8.92, 8.92, 0.9, 10, 38.45, 40.4, 0.36, trim, side=False) if not lod else b.box(
            (-9, FOOT, 0), (9, 39.6, 3.5), trim, faces='xXYZ'
        )
        for s in (-1, 1):
            b.box((s * 8.9, FOOT, 0.0), (s * 10.6, 40.9, 4.6), ashlar, faces='xXYZ', top=trim)
    b.prism(ngon(8, 6.6, 22.5, -494.7, MID), 63.0, 66.2, stone)
    b.lathe([(6.8, 66.2), (6.8, 66.45), (0, 68.0)], seam, 8, cx=-494.7, cz=MID)
    if not lod:
        flag(b, -487.5, 74.5, MID, 60, 2.2, None)
        pole(b, -487.5, MID, 63.2, 75.0, fin('metal_dark', '#c9c9c4', rough=0.4))


# ---------------------------------------------------------------- older wings and roofs behind
def rest(lod):
    x0, x1, z0, z1 = -582.0, -560.4, -1976.9, -1857.0
    arches = [-1973.2, -1966.8, -1953.9, -1947.4, -1941.1, -1934.5, -1921.8, -1915.2, -1909.0]
    with b.at(x0, 0, z0, -90):  # west front on Philosopher's Walk: u runs from north to south
        L = z1 - z0
        op = (
            []
            if lod
            else [
                Opening(
                    z - z0 - 1.75,
                    43.3,
                    3.5,
                    10.0,
                    arch=1.745,
                    depth=0.5,
                    seg=10,
                    glass=win(grid=(0.45, 0.6), lamp_nits=0.7),
                    frame=trim,
                    frame_w=0.14,
                    mull=(3, 4),
                    mull_w=0.12,
                    reveal=trim,
                )
                for z in arches
            ]
        )
        wall(
            b,
            0,
            L,
            34.6,
            61.4,
            windows(
                buff, grid=(6.43, 26.0), win=(3.4, 9.6), off=z0 * -1 % 6.43, sill=17.4, mull=(3, 4), frame='#b8a582'
            )
            if lod
            else buff,
            op,
        )
        if not lod:
            for z in arches:
                arch(b, z - z0, 51.55, 1.75, 2.1, 0.1, trim, 14)
        for y, h in ((55.0, 0.35), (59.0, 0.3), (61.1, 0.4)):
            band(b, 0, L, y, y + h, 0.18, trim)
        for z in (-1960.0, -1928.0, -1896.0):
            b.prism(
                [(z - z0 - 2.1, 0), (z - z0 + 2.1, 0), (z - z0 + 1.2, 3.0), (z - z0 - 1.2, 3.0)],
                34.6,
                62.6,
                buff,
                top=trim,
            )
    b.box((x0, 34.6, z0), (x1, 61.4, z1), buff, faces='XzZ')
    b.box((-588.4, 34.6, -1871.0), (x0, 61.4, z1), buff, faces='xzZ')
    b.cap(sbox(x0, z0, x1, z1).union(sbox(-588.4, -1871.0, x0, z1)), 61.2, tar)
    b.box((-560.4, 34.6, -1960.0), (-504.4, 60.4, -1857.6), buff, faces='zZ')
    b.cap(sbox(-560.4, -1960.0, -504.4, -1857.6), 60.4, tar)
    panel = fin('metal_panel', '#a7a59d', metal=0.2, rough=0.5, block=(2.4, 1.2))
    b.box((-555.6, 60.3, -1908.9), (-510.6, 65.0, -1857.0), panel, top=tar)
    b.box((-551.5, 65, -1905.0), (-514.4, 67.0, -1861.0), panel, top=tar)
    b.box((-547.6, 67, -1899.8), (-518.2, 69.2, -1867.4), panel, top=tar)
    if not lod:
        for x, z, w, d, h in ((-540, -1890, 5, 3, 2.2), (-528, -1880, 3, 6, 1.8), (-536, -1874, 4, 4, 2.6)):
            b.box(
                (x, 69.2, z),
                (x + w, 69.2 + h, z + d),
                fin('metal_panel', '#8c8e8d', rib=0.12, rib_shape=1),
                faces='xXYzZ',
            )


def forecourt():
    """What stands on the pavement in front: a red steel blade beside the entrance and black granite blocks."""
    red = fin('metal_panel', '#6d1417', rough=0.4, streaks=0.1)
    g = 38.55
    b.loft(
        [
            [(-531.9, g, -2004.6), (-530.1, g, -2005.7), (-530.05, g, -2005.6), (-531.85, g, -2004.5)],
            [
                (-531.2, g + 6.2, -2005.6),
                (-530.5, g + 5.2, -2006.1),
                (-530.45, g + 5.2, -2006.0),
                (-531.15, g + 6.2, -2005.5),
            ],
        ],
        red,
        crease=5,
    )
    for x, z, yaw, l in (
        (-509.0, -2007.5, 25, 3.4),
        (-515.5, -2004.2, 25, 3.4),
        (-536.5, -2003.2, -18, 3.0),
        (-543.5, -2001.4, -18, 3.0),
        (-553.0, -2003.0, 4, 3.4),
    ):
        with b.at(x, float(ground_y(x, z)), z, yaw):
            b.box(
                (-l / 2, -0.2, -0.35),
                (l / 2, 0.46, 0.35),
                fin('granite', '#1d1d1f', rough=0.25, streaks=0.0),
                faces='xXYzZ',
            )


for lod in (0, 1):
    with b.part('crystal', lod, refine=2.0 if not lod else False):
        crystal(lod)
    with b.part('stone', lod, refine=2.0 if not lod else False):
        queens_park(lod)
        rest(lod)
with b.part('forecourt', 0):
    forecourt()

# ---------------------------------------------------------------- light, shadow stand-ins, collision
for x, y, z, t, cd in (
    (-486.0, 60.5, -1999.0, (-509, 62, -1996), 52000),
    (-486.0, 60.5, -1975.0, (-512, 66, -1978), 42000),
    (-478.0, 47.0, -2025.0, (-506, 50, -2003), 60000),
    (-497.0, 46.0, -2030.0, (-516, 52, -2003), 60000),
    (-541.0, 46.0, -2030.0, (-529, 48, -1999), 52000),
    (-556.0, 46.0, -2030.0, (-547, 49, -1993), 52000),
    (-578.0, 46.0, -2024.0, (-566, 52, -1993), 60000),
):
    b.flood((x, y, z), A3(t) - (x, y, z), cd, 75, 24, 50)
for x in (-490.0, -499.0):
    b.flood((x, 39.2, -2004.5), (0, 1.0, 0.75), 5200, 26, 25, 60)
for i in range(7):
    for z0 in (-1871.2, -1941.4):
        b.flood((-480.8, 39.2, z0 - 7.13 * i), (-0.55, 1.0, 0), 1500, 22, 25, 60)
for z in (MID - 6, MID + 6):
    b.flood((-472.0, 39.4, z), (-0.75, 1.0, 0), 7000, 34, 25, 55)
b.light('point', (-525.5, 41.8, -1998.5), (0.95, 1.0, 0.9), 420, 16, channel='cool')
b.light('point', (-550.6, 40.8, -1998.5), (0.95, 1.0, 0.9), 260, 13, channel='cool')
b.solid(rect(-504.4, NZ, E, SZ), 58.0, stone)
b.solid(rect(-505.0, MID - 9.7, -480.3, MID + 9.7), 62.0, stone)
b.solid(rect(-582.0, -1976.9, -560.4, -1857.0), 61.0, buff)
b.solid(rect(-560.4, -1960.0, -504.4, -1857.6), 60.5, tar)
b.solid(rect(-552.0, -1905.0, -514.0, -1861.0), 67.5, tar)
b.solid(
    [(-501.0, -1998.0), (-523.0, -1989.4), (-531.0, -1978.7), (-533.0, -1958.0), (-504.4, -1958.0), (-504.4, -1996.0)],
    63.0,
    alu,
)
b.solid([(-528.8, -1997.0), (-538.4, -1992.4), (-566.0, -1996.8), (-561.0, -1976.9), (-533.0, -1960.0)], 58.0, alu)
b.solid([(-552.5, -1967.4), (-587.0, -1918.3), (-578.3, -1917.0), (-544.6, -1925.5), (-541.1, -1949.1)], 66.0, alu)
b.collide(
    [tuple(p[[0, 2]]) for p in (A2, B0, MF, X, G)] + [(-561.4, -1976.4), (-504.4, -1976.0), (-504.4, -1996.0)],
    34.0,
    44.0,
)
b.collide(rect(-504.4, NZ - 1.0, E + 0.2, SZ + 1.0), 34.0, 50.0)
b.collide(rect(-505.0, MID - 9.9, -479.4, MID + 9.9), 34.0, 50.0)
b.collide(rect(-479.4, MID - 10.6, -475.6, MID + 10.6), 34.0, 39.7)
b.collide(rect(-588.4, -1976.9, -504.4, -1857.0), 32.0, 50.0)
b.save()
