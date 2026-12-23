"""Rear wing: main plane, flap and its hinge, end plates, swan necks, brackets and actuator. Outlines and edges come from data/car/curves.json, sections and hardware from the photos (docs/research/car-shape.md 6.11)."""

from aero_kit import *

C, P = Curves(), Points()
SPAN = 0.832  # half span where the planes run into the end plates
# Flap section, (y, z) at x = .5: centre and radius of its round nose, read as tangent lines of its edges in photos
# 144, 145 (flat) and 049, 173 (raised); raised trailing edge where the lines of 049 and 173 cross.
# The curve wing_flap_te_up has the same height but lies 14 mm further forward, which would make the flap shorter when
# it is raised.
NOSE, NOSE_UP, TE_UP, ROUND = np.array([1.2535, 2.0621]), np.array([1.2297, 2.0883]), np.array([1.3059, 2.2003]), 0.0105
BOLT = np.array(
    [1.2975, 2.1505]
)  # screws in the neck tips and plugs in the end plates sit on one axis: (y, z) from photos 144, 145, 146


def even(q, k, deg):
    """coordinate k of a curve over the right half as a smooth even function of x"""
    p = np.polyfit(q[:, 0] ** 2, q[:, k], deg)
    return lambda x: np.polyval(p, np.asarray(x, float) ** 2)


def hinge():
    """axis (0, y, z) and angle that carry the flat flap section onto the raised one"""
    q = C['wing_flap_te']
    te = np.array([np.interp(0.5, q[:, 0], q[:, k]) for k in (1, 2)])
    f = lambda d: np.arctan2(d[0], d[1])
    w = f(TE_UP - NOSE_UP) - f(te - NOSE)
    R = np.array([[np.cos(w), np.sin(w)], [-np.sin(w), np.cos(w)]])
    h = np.linalg.solve(np.eye(2) - R, (TE_UP + NOSE_UP) / 2 - R @ (te + NOSE) / 2)
    return np.r_[0, h], float(w)


PIVOT, UP = hinge()
INFO = {'flap': {'pivot': np.round(PIVOT, 4).tolist(), 'axis': [1, 0, 0], 'up': round(UP, 4)}}


def foil(le, te, up, low, n=13, edge=0.003):
    """ring of a wing section, (y, z): over the top from the trailing edge to the nose and back underneath. up, low: (a, b, c) heights over the chord line as sqrt(u)(1 - u)(a + b u + c u^2)"""
    u = (0.5 - 0.5 * np.cos(np.linspace(0, np.pi, n))) ** 1.25
    h = np.sqrt(u) * (1 - u)
    a = h * np.polyval(up[::-1], u) + edge / 2 * u
    b = -h * np.polyval(low[::-1], u) - edge / 2 * u
    d = np.asarray(te, float) - le
    e = np.array([d[1], -d[0]])
    e /= np.linalg.norm(e)
    top = le + u[:, None] * d + a[:, None] * e
    bot = le + u[:, None] * d + b[:, None] * e
    return np.concatenate([top[::-1], bot[1:]])


def main_plane():
    le = [even(C['wing_main_le'], k, 3) for k in (1, 2)]
    te = [even(C['wing_main_te'], k, 2) for k in (1, 2)]

    def ring(x, grow=0.0):
        a, b = np.array([f(x) for f in le]), np.array([f(x) for f in te])
        s = ((b[1] - a[1]) / 0.284) ** 0.5
        q = foil(a, b, np.array([0.070, 0.010, 0.045]) * s, np.array([0.088, 0.090, -0.090]) * s)
        return q if not grow else inset(q[::-1], -grow)[::-1]

    def loft(xs, slot, grow=0.0):
        X = np.array([np.c_[np.full(25, x), ring(abs(x), grow)] for x in xs])
        v = length(X[len(xs) // 2])
        return grid(
            X, slot, np.stack(np.broadcast_arrays(np.asarray(xs)[:, None], v[None]), 2).reshape(-1, 2), (False, True)
        )

    x = np.r_[np.linspace(0, 0.70, 12), 0.755, 0.805]
    out = [('wing_main', loft(np.r_[-x[:0:-1], x], 'paint'))]
    for s in (1, -1):
        xs = np.array([0.8035, 0.8045, SPAN]) * s
        out.append(
            ('wing_main', loft(xs if s > 0 else xs[::-1], 'plastic_black', 0.0022))
        )  # black shoe that takes the plane over to the end plate
    return out


def flap():
    """in the flat (DRS) position. Section: round nose, slightly hollow top, belly down, square trailing edge 4.5 mm thick"""
    a, b = C['wing_flap_te'], C['wing_flap_te_up']
    ext = lambda x: (
        a[-1]
        + np.array([np.interp(x, b[:, 0], b[:, k]) - np.interp(a[-1, 0], b[:, 0], b[:, k]) for k in range(3)])
        * [0, 0.4, 1]
    )
    q = np.concatenate([a, [np.r_[x, ext(x)[1:]] for x in (0.70, 0.74, 0.78, 0.818) for _ in range(6)]])
    te = [even(q, k, 2) for k in (1, 2)]
    end = SPAN - 0.009
    x = np.r_[np.linspace(0, 0.66, 8), 0.73, 0.775, 0.790, 0.803, 0.814, end]
    xs = np.r_[-x[:0:-1], x]
    X = []
    s = np.linspace(1, 0, 8)[:-1]
    g = np.radians([90, 60, 30, 0, -30, -60, -90])
    for v in xs:
        t = np.array([f(abs(v)) for f in te])
        d = t - NOSE
        l = np.linalg.norm(d)
        d /= l
        e = np.array([d[1], -d[0]])
        k = np.clip((abs(v) - (end - 0.034)) / 0.034, 0, 1) ** 2
        up = ROUND * (1 - s) ** 1.7 + 0.009 * k * np.clip(4 * (1 - s) * s + (1 - s) ** 2, 0, 1)
        low = -(ROUND * (1 - s) ** 0.9 + 0.0045 * s + 0.0022 * 4 * s * (1 - s))
        nose = NOSE + ROUND * (np.cos(g)[:, None] * -d + np.sin(g)[:, None] * e)
        nose[:3] += 0.009 * k * np.array([1, 0.7, 0.3])[:, None] * e
        c = NOSE + (s * l)[:, None] * d
        r = np.concatenate(
            [
                (c + up[:, None] * e)[1:],
                nose,
                (c + low[:, None] * e)[:0:-1],
                [t - 0.0045 * e - 0.0008 * d, t - 0.0037 * e, t - 0.0008 * e, t - 0.0008 * d],
            ]
        )
        X.append(np.c_[np.full(len(r), v), r])  # the ends sweep up in a fillet beside the end plate
    X = np.array(X)
    v = length(X[len(xs) // 2])
    m = X.shape[1]
    g = grid(X, 'carbon', np.stack(np.broadcast_arrays(xs[:, None], v[None]), 2).reshape(-1, 2), (False, True))
    f = [g.f]
    for k, sgn in ((0, -1), (len(xs) - 1, 1)):
        p = X[k][:, [2, 1]]
        i = np.arange(m) if area2(p) > 0 else np.arange(m)[::-1]
        t = i[fill2([p[i]])[1]] + k * m
        w = np.cross(g.v[t[:, 1]] - g.v[t[:, 0]], g.v[t[:, 2]] - g.v[t[:, 0]])[:, 0].sum()
        f.append(t if w * sgn > 0 else t[:, ::-1])
    g.f = np.concatenate(f)
    out = [('flap', g)]
    S = Flat([0, 0, 0], [0, 0, 1], [0, 1, 0])
    y, z = BOLT
    arm = fillet(
        np.array([(z - 0.013, y + 0.004), (z + 0.009, y + 0.008), (z + 0.022, 1.2590), (z - 0.028, 1.2570)]),
        [0.007, 0.007, 0, 0],
        3,
    )
    top = fillet(np.array([(2.042, 1.244), (2.058, 1.232), (2.074, 1.238), (2.080, 1.249)]), 0.004, 2)
    return out + both(
        [
            ('flap', plate(arm, S, 0.008, 0.001, seg=1, lift=-0.2975)),
            ('flap', plate(top, S, 0.006, 0.001, seg=1, lift=-0.302)),
            ('flap', plate(top, S, 0.006, 0.001, seg=1, lift=-0.316)),
        ]
    )


def end_plate():
    """right-hand plate; its middle surface goes through the measured outline and is dished between a soft ridge (lower front tip to the middle) and the edges"""
    q = resample(C['endplate'], 72, closed=True)
    inner = np.array(
        [
            (1.895, 1.262, -0.007),
            (1.86, 1.235, -0.004),
            (2.00, 1.262, -0.009),
            (2.10, 1.272, -0.008),
            (1.83, 1.170, 0.004),
            (1.90, 1.198, 0.004),
            (1.97, 1.215, 0.001),
            (1.93, 1.155, -0.003),
            (2.03, 1.190, -0.004),
            (2.12, 1.235, -0.005),
        ]
    )
    S = Sheet(np.c_[q[:, 0] - 0.004, q[:, 1:]], 'zy', 2e-5)
    p = inner[:, :2]
    x = S.height(p) + inner[:, 2]
    S = Sheet(np.concatenate([np.c_[q[:, 0] - 0.004, q[:, 1:]], np.c_[x, p[:, ::-1]]]), 'zy', 2e-5)
    y, z = BOLT
    x = S.height([[z, y]])[0] - 0.0085
    return [
        ('endplates', plate(S.to(q), S, 0.017, 0.0055, step=0.024, seg=2)),
        (
            'wing_hardware',
            turned(
                [(0.0125, -0.001), (0.0125, 0.0012), (0.0118, 0.0020), (0, 0.0020)],
                [x, y, z],
                -S.normal([[z, y]])[0],
                20,
            ),
        ),
    ], S


def neck_outline():
    """(z, y) outline of the outer shell, foot to tip along the front, underside, rear leg; n = number of points on the front edge"""
    f, r, h = (C[n][:, [2, 1]] for n in ('neck_front', 'neck_rear', 'neck_hole'))
    k = C['neck_in'][:, [2, 1]]
    k = k[k[:, 1] > r[0, 1] + 0.004][::-1]
    down = 0.012
    low = np.array([0, -down])
    tip = np.array(
        [
            (2.1515, 1.3180),
            (2.1840, 1.3120),
            (2.1770, 1.3040),
            (2.1500, 1.2865),
            (2.1120, 1.2815),
            (2.0850, 1.2755),
            (2.0600, 1.2690),
            (2.0000, 1.2640),
            (1.9300, 1.2560),
        ]
    )
    f = at(f, np.linspace(0, 1, 19))
    r = at(r, np.linspace(0, 1, 7))
    m = h[:, 1].argmax()
    hole = fillet(np.concatenate([at(h[: m + 1], [0, 0.5, 1]), at(h[m:], [0.5, 1])]), [0, 0, 0.006, 0, 0], 3, False)
    foot = {k: np.array([P[k][2], P[k][1]]) for k in ('up_ff', 'up_fr', 'up_rr')}
    return np.concatenate(
        [
            [foot['up_ff'] + low],
            f,
            tip,
            at(k, [0, 0.3, 0.6, 1]),
            r,
            [foot['up_rr'] + low, hole[-1] + low + [0, -0.03]],
            hole[::-1],
            [foot['up_fr'] + low],
        ]
    ), len(f) + 1


SOFT = np.array([(0, 0), (0.05, 0.14), (0.88, 0.93), (1, 1)])  # flat bevel with softened edges


def neck():
    """right-hand swan neck: outer shell with a broad flat bevel along its front and upper edge, inner strip with the same bevel, recessed web between them"""
    o, n = neck_outline()
    S = Flat([0, 0, 0], [0, 0, 1], [0, 1, 0])
    i = np.arange(len(o))
    wide = np.where(i < n + 1, 0.0125, 0.002)
    wide[:2] = 0.006
    wide[n : n + 3] = (0.011, 0.006, 0.004)
    out = [
        ('necks', plate(o, S, 0.0195, rb=0.0125 * 0 + wide, r=0.0004, edge=SOFT, crease=28, lift=-0.31425))
    ]  # S looks to -x
    e = o[1:n]
    j = inset(o, -0.023 if area2(o) < 0 else 0.023)
    web = np.concatenate(
        [o[: n - 1], [(2.128, 1.3205), (2.140, 1.309), (2.1235, 1.2955), (2.1235, 1.2830)], o[n + 4 :]]
    )
    out.append(('necks', plate(web, S, 0.010, 0.001, seg=1, lift=-0.2995)))
    strip = np.concatenate(
        [
            [o[0]],
            e[:-1],
            [(2.128, 1.3205), (2.1415, 1.3092), (2.1225, 1.2965)],
            inset(o, -0.0235 if area2(o) < 0 else 0.0235)[1 : n - 1][::-1],
            [o[0] + [0.0235, 0]],
        ]
    )
    m = np.r_[0.006, np.full(n - 2, 0.0125), 0.0125, 0.003, 0.001, np.full(len(strip) - n - 2, 0.001)]
    out.append(('necks', plate(strip, S, 0.016, r=m, rb=0.0004, edge=SOFT, crease=28, lift=-0.2965)))
    for z, y, r in ((1.894, 1.2790, 0.0062), (2.0595, 1.2845, 0.0062), (*BOLT[::-1], 0.0068), (1.846, 1.222, 0.004)):
        out += [
            (
                'necks',
                turned(
                    [(r + 0.0022, 0.0), (r + 0.0018, 0.0006), (r + 0.0004, 0.0006), (r, -0.0012), (0, -0.0012)],
                    [0.324, y, z],
                    [1, 0, 0],
                    14,
                ),
            ),
            ('necks', bolt([0.3232, y, z], [1, 0, 0], r * 0.8, 0.0014, seg=12)),
        ]
    mid = inset(o, -0.0165 if area2(o) < 0 else 0.0165)[1:n]
    for t in (0.36, 0.52, 0.68, 0.84, 0.985):
        q = at(mid, [t])[0]
        out.append(
            (
                'necks',
                turned(
                    [(0.0044, 0), (0.0040, -0.0025), (0, -0.0025)], [0.2886, q[1], q[0]], [-1, 0, 0], 12, 'shutline'
                ),
            )
        )
    y, z = BOLT
    return out + [
        (
            'wing_hardware',
            turned(
                [(0.0092, 0), (0.0092, 0.004), (0.0080, 0.0050), (0.0056, 0.0050), (0.0050, 0.0036), (0, 0.0036)],
                [0.2935, y, z],
                [-1, 0, 0],
                18,
            ),
        ),
        ('wing_hardware', bolt([0.2900, y, z], [-1, 0, 0], 0.0036, 0.002, seg=12)),
    ]


def hardware():
    """brackets on the main plane, cylinder and lever of the flap drive (right-hand side)"""
    S = Flat([0, 0, 0], [0, 0, 1], [0, 1, 0])
    out = []
    for z, y, h, x in ((1.940, 1.234, 0.050, 0.3165), (2.018, 1.214, 0.034, 0.3165)):
        ear = fillet(
            np.array([(z - 0.0145, y), (z + 0.0145, y), (z + 0.0085, y + h), (z - 0.0085, y + h)]),
            [0, 0, 0.007, 0.007],
            3,
        )
        c = (z, y + h - 0.0145)
        out += [
            (
                'wing_hardware',
                plate(ear, S, 0.006, 0.0010, [oval(c, 0.0046, 0.0046, 12)], seg=1, slot='paint', lift=-x),
            ),
            ('wing_hardware', rod([x - 0.012, c[1], c[0]], [x + 0.0015, c[1], c[0]], 0.0044, 10)),
        ]
    out += [
        ('wing_hardware', rod([0.279, 1.284, 1.890], [0.279, 1.262, 1.985], 0.0098, 16, 'metal_bright', 0.0015)),
        ('wing_hardware', rod([0.279, 1.262, 1.985], [0.279, 1.2505, 2.034], 0.0042, 8, 'metal_bright')),
        ('wing_hardware', rod([0.272, 1.2495, 2.040], [0.322, 1.2495, 2.040], 0.0050, 10)),
    ]
    lever = fillet(np.array([(2.026, 1.226), (2.052, 1.222), (2.066, 1.238), (2.046, 1.257), (2.032, 1.246)]), 0.005, 2)
    return out + [('wing_hardware', plate(lever, S, 0.006, 0.001, seg=1, lift=-x)) for x in (0.290, 0.309)]


def build():
    return main_plane() + flap() + both(end_plate()[0] + neck() + hardware())
