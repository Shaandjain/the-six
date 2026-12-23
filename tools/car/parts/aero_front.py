"""Front parts: splitter with the foot of the corner blades, corner blades with their slot, grille, hood outlets. All edges that meet the body lie on data/car/curves.json; depths and roundings are read from photos 138 to 143, 070, 168."""

from aero_kit import *

C, P = Curves(), Points()


def near(q, p, axes=(0, 2)):
    """for every point of p the closest place on the polyline q, measured in two axes"""
    q = resample(np.asarray(q, float), 400)
    d = ((p[:, None, axes] - q[None][:, :, axes]) ** 2).sum(-1)
    return q[d.argmin(1)]


def flat_normal(p):
    """outward normal in plan of an edge that runs from the middle of the nose round the corner"""
    t = np.gradient(p[:, [0, 2]], axis=0)
    n = np.stack([t[:, 1], np.zeros(len(p)), -t[:, 0]], 1)
    return unit(n) * [1, 1, 1]


# ---------------------------------------------------------------- splitter
def splitter():
    """one loft from corner to corner: joint line with the bumper, upper face, front face, underside. Behind the corner it is the foot of the blade and the guide vane under it"""
    top, bot, edge, low, clow = C['split_top'], C['pillar_bot'][::-1], C['split_edge'], C['split_low'], C['corner_low']
    S = blade_sheet()
    zz = np.array([-1.772, -1.74, -1.70, -1.65, -1.597])
    foot = S(np.c_[zz, np.interp(zz, [-1.772, -1.70, -1.597], [0.158, 0.166, 0.166])], 0.0015)
    fold = np.array(
        [
            (0.9255, 0.1335, -1.815),
            (0.9335, 0.1330, -1.765),
            (0.9365, 0.1310, -1.71),
            (0.9385, 0.1290, -1.65),
            (0.9395, 0.1270, -1.597),
        ]
    )
    A = np.concatenate([top, bot[1:], foot])
    B = np.concatenate([edge, fold])
    c = np.concatenate([low[low[:, 0] < 0.81], [(0.848, 0.1055, -1.9235), (0.882, 0.1050, -1.888)], clow])
    s = np.r_[np.linspace(0, 0.775, 15), 0.7772, 0.7776, 0.7784, 0.7788]
    x = resample(B, 600)
    i = [np.abs(x[:, 0] - v).argmin() for v in s]
    j = np.linspace(i[-1] + 14, 599, 15).astype(int)
    b = x[np.r_[i, j]]
    b[: len(i), 0] = s
    a, cc = near(A, b), near(c, b)
    a[0, 0] = cc[0, 0] = 0
    cc[-1] = clow[-1]
    a[-1] = foot[-1]
    n = flat_normal(x)[np.r_[i, j]]
    n[0] = [0, 0, -1]
    up = np.array([0, 1, 0])
    k = np.clip((b[:, 2:] + 1.80) / 0.06, 0, 1)
    d = np.linalg.norm(b - a, axis=1)[:, None]
    e = unit(b - a)
    f = unit(cc - b)
    h = np.linalg.norm(cc - b, axis=1)[:, None]
    r = np.minimum(0.004, h * 0.4)
    sag = (
        -up * 0.12 * d * (1 - k) + n * -0.10 * d * k
    )  # the upper face is slightly hollow, the foot of the blade a fillet
    rows = [
        a - n * 0.014 - up * 0.002,
        a,
        a + 0.3 * (b - a) + 0.8 * sag,
        a + 0.62 * (b - a) + 0.9 * sag,
        b - e * r * 1.6,
        b - e * r * 0.45 + f * r * 0.12,
        b + f * r * 0.45 - e * r * 0.12,
        b + f * r * 1.6,
        cc - f * r * 0.6,
        cc - f * r * 0.1 - n * r * 0.2,
        cc - n * r * 0.9,
        cc - n * 0.035,
        cc - n * 0.10 + up * 0.004,
    ]
    X = np.stack(rows, 1)
    g = [len(s) - 3, len(s) - 2]
    X[g, 1:10] -= (n[g] * 0.7 + up * 0.7)[:, None] * 0.0022  # joint near |x| .777: a groove
    X = np.concatenate([X[:0:-1] * [-1, 1, 1], X])
    u = length(X[:, 4])
    v = length(X[len(X) // 2])
    return [
        (
            'splitter',
            outward(
                grid(
                    X, 'plastic_black', np.stack(np.broadcast_arrays(u[:, None], v[None]), 2).reshape(-1, 2), crease=34
                ),
                [0, 0.3, -1],
            ),
        )
    ]


# ---------------------------------------------------------------- corner blade
def blade_sheet():
    q = np.concatenate([C['pillar_out'][3:], C['corner_rear'], [(0.9195, 0.478, -1.63), (0.93, 0.482, -1.60)]])
    return Sheet(q, 'zy', 4e-5)


def corner_blade():
    """outer plate in front of the wheel, 5 mm thick; behind the edge blade_nose a slot, whose rear wall is a ramp that climbs from inside to the rear edge"""
    S = blade_sheet()
    f = C['pillar_out']
    f = f[(f[:, 1] > 0.150) & (f[:, 2] < -1.612)]
    r = C['corner_rear']
    r = r[r[:, 1] > 0.150]
    o = np.concatenate([S.to(at(f, np.linspace(0, 1, 20))), S.to(at(r, np.linspace(0, 1, 12)))])
    nose = C['blade_nose']
    y = nose[:, 1]
    edge = lambda v: np.interp(v, r[::-1, 1], r[::-1, 2])
    a = S.to(at(nose[y > 0.172], np.linspace(0, 1, 9)))
    b = np.c_[edge(a[:, 1]) - 0.0065, a[:, 1]]
    hole = np.concatenate([a, b[::-1]])
    hole = fillet(hole, np.r_[0.006, np.zeros(7), 0.008, 0.004, np.zeros(7), 0.012], 3)
    thick = 0.005
    out = [('corner_blades', plate(o, S, thick, 0.0016, [hole], step=0.045, seg=2, lift=0.0018 - thick / 2))]
    y = np.linspace(0.446, 0.164, 9)
    z0 = np.interp(y, nose[::-1, 1], nose[::-1, 2])
    z1 = edge(y) - 0.0055
    rows = []  # ramp: from 26 mm inside, just behind the nose, out to the rear edge
    for t, h in ((0, -0.030), (0.25, -0.0215), (0.55, -0.0105), (0.85, -0.002), (1, 0.0002)):
        rows.append(S(np.c_[z0 + 0.007 + (z1 - z0 - 0.007) * t, y], h))
    g = outward(grid(np.stack(rows, 1), 'plastic_black', None), [1, 0, -0.6])
    out.append(('corner_blades', g))
    out.append(
        (
            'corner_blades',
            outward(grid(np.stack([rows[0], rows[0] + [-0.03, 0, -0.004]], 1), 'plastic_black'), [0, 0, -1]),
        )
    )
    p = S([[np.interp(0.392, f[:, 1], f[:, 2]), 0.392]], 0)[0]
    w = oval((0, 0), 0.013, 0.0032, 12)
    out.append(
        ('corner_blades', sweep(np.array([p + [-0.022, 0, 0.006], p + [-0.006, 0, 0.006]]), w, up=[0, 1, 0]))
    )  # strut that holds the plate off the paint
    return out


# ---------------------------------------------------------------- grille
def grille():
    """insert of the opening `mesh`: rim, walls, honeycomb 80 mm inside, recesses beside it, two bright wires, dark back"""
    m = C['mesh']
    ring = np.concatenate([m, m[-2:0:-1] * [-1, 1, 1]])
    ring = resample(ring, 96, closed=True)
    c = np.array([0, 0.226, 0])
    zm = lambda x: -2.176 + 0.020 * (np.abs(x) / 0.5) ** 2
    q = ring.copy()
    d = (ring - c)[:, :2]
    l = unit(d)

    def level(t, grow):
        p = ring.copy()
        p[:, 2] = ring[:, 2] + np.maximum(zm(ring[:, 0]) - ring[:, 2], 0.02) * t
        p[:, :2] += l * grow
        return p

    X = np.stack(
        [
            level(-0.01, 0.010),
            level(0, 0.0035),
            level(0.03, 0.0005),
            level(0.09, -0.0012),
            level(0.5, 0.002),
            level(1.0, 0.004),
            level(1.7, 0.004),
        ]
    )
    g = outward(grid(X, 'plastic_black', None, (False, True)), [0, 0, 0], c)
    out = [('grille', g)]
    y0, y1 = 0.128, 0.322
    x = np.linspace(-0.452, 0.452, 19)
    y = np.linspace(y0, y1, 5)
    M = np.array([[(a, b, zm(a) + 0.002) for b in y] for a in x])
    out.append(('grille', outward(grid(M, 'mesh_black', M[..., :2].reshape(-1, 2)), [0, 0, -1])))
    for s in (1, -1):
        out.append(
            (
                'grille',
                rod(
                    [s * 0.155, 0.13, zm(0.155) - 0.0015],
                    [s * 0.155, 0.32, zm(0.155) - 0.0015],
                    0.0011,
                    6,
                    'metal_bright',
                    0,
                ),
            )
        )
    B = M[::3].copy()
    B[..., 2] += 0.075
    out.append(('grille', outward(grid(B, 'shutline'), [0, 0, -1])))
    for s in (1, -1):  # frame bar between mesh and side recess, recess floor
        out.append(
            (
                'grille',
                plate(
                    np.array([(0.446, y0), (0.458, y0), (0.458, y1), (0.446, y1)]),
                    Flat([0, 0, 0], [s, 0, 0], [0, 1, 0]),
                    0.012,
                    0.002,
                    seg=1,
                    lift=(zm(0.45)) * s,
                ),
            )
        )
        out.append(
            (
                'grille',
                outward(
                    grid(
                        np.array(
                            [
                                [(s * 0.45, y0, zm(0.45) + 0.004), (s * 0.45, y1, zm(0.45) + 0.004)],
                                [(s * 0.53, y0, zm(0.45) + 0.055), (s * 0.53, y1, zm(0.45) + 0.055)],
                            ]
                        ),
                        'plastic_black',
                    ),
                    [0, 0, -1],
                ),
            )
        )
    return out


# ---------------------------------------------------------------- hood outlets
def hood_outlet():
    """insert of the right-hand outlet: raised flank along the centre band, three scale-like vanes under its edge, front dam, honeycomb low inside"""
    vin, vf, vr, vo, lip = (C[k] for k in ('vent_in', 'vent_front', 'vent_rear', 'vent_out', 'vent_lip'))
    ctr = np.array([0.25, 0.68, -1.70])
    Lc = np.array([0.142, 0.649, -1.898])
    Uc = np.array([0.2125, 0.6945, -1.8385])
    # flank: inner edge from the mitre round the front corner and back along the centre band, outer edge rises outboard
    corner = P['vent_fi']
    front = vf[vf[:, 0] < 0.140][::-1]
    inner = np.concatenate([[Lc], front, [corner], vin[::-1]])
    inner = fillet(
        inner[np.r_[0, len(front) // 2 + 1, len(front) + 1 : len(inner)]],
        np.r_[0, 0, 0.010, np.zeros(len(vin))],
        3,
        False,
    )
    n = 22
    t = np.linspace(0, 1, n)
    I = at(inner, np.r_[np.linspace(0, 0.16, 6), np.linspace(0.16, 1, n - 5)[1:]])
    outer = np.array(
        [
            Uc,
            (0.2105, 0.7070, -1.800),
            (0.2045, 0.7300, -1.720),
            (0.1975, 0.7560, -1.620),
            (0.1900, 0.7790, -1.545),
            (0.1830, 0.7900, -1.505),
            (0.1700, 0.7965, -1.478),
            (0.1480, 0.8010, -1.455),
            (0.1180, 0.8050, -1.4125),
        ]
    )
    O = at(curve(outer, 120), np.r_[np.linspace(0, 0.03, 6), np.linspace(0.03, 1, n - 5)[1:]])
    up = np.array([0, 1, 0])
    w = np.linalg.norm(O - I, axis=1)[:, None]
    k = np.minimum(1, w / 0.03)
    e = unit(O - I + 1e-9)
    rows = [
        I - up * 0.010,
        I + e * 0.0002,
        I + e * 0.0022 * k + up * 0.0016 * k,
        I + 0.28 * (O - I) + up * 0.0010,
        I + 0.62 * (O - I) + up * 0.0014,
        O - e * 0.004 * k + up * 0.0010 * k,
        O + e * 0.0005 - up * 0.0012 * k,
        O + e * 0.0010 - up * 0.0050 * k,
        O - e * 0.0010 - up * 0.0088 * k,
        O - e * 0.014 * k - up * 0.0100 * k,
    ]
    out = [('hood_outlets', outward(grid(np.stack(rows, 1), 'plastic_black'), up))]
    # dam: from the outer end to the mitre
    a = np.concatenate(
        [
            [P['vent_front_o'] + [0.012, 0, 0.024]],
            vf[vf[:, 0] > 0.30][::-1],
            vf[(vf[:, 0] <= 0.30) & (vf[:, 0] > 0.145)][::-1],
            [Lc],
        ]
    )
    a = at(curve(a[np.unique(np.r_[0:3, 6 : len(a) - 3 : 6, len(a) - 1])], 100), np.linspace(0, 1, 16))
    b = np.concatenate([[(0.3600, 0.6500, -1.8200)], lip, [Uc]])
    b = at(b, np.linspace(0, 1, 16) ** 0.8)
    e = unit(b - a)
    f = np.array([0, -0.35, 0.94])
    r = 0.0035
    rows = [
        a - up * 0.010,
        a,
        a + e * 0.0025 + f * -0.0012,
        a + 0.35 * (b - a) - f * -0.0030,
        a + 0.70 * (b - a) - f * -0.0020,
        b - e * r,
        b + f * r * 0.35,
        b + f * r * 1.0 - e * r * 0.2,
        b + f * r * 1.4 - e * r * 1.4,
        b + f * r * 1.6 - e * 0.030 - up * 0.02,
    ]
    out.append(('hood_outlets', outward(grid(np.stack(rows, 1), 'plastic_black'), [0, 1, -0.6])))
    # vanes: each a curved tongue that leaves the flank's underside and drops to the mesh; it opens outwards towards
    # its square rear end
    for z0, z1, x1 in ((-1.655, -1.5185, 0.2140), (-1.775, -1.6285, 0.2165), (-1.862, -1.7485, 0.2200)):
        T = []
        for u in np.linspace(0, 1, 6):
            z = z0 + (z1 - z0) * u
            yo, xo = np.interp(z, outer[:, 2], outer[:, 1]), np.interp(z, outer[:, 2], outer[:, 0])
            x = xo + (x1 - xo) * (0.25 + 0.75 * ease(u))
            base = mesh_y(z)
            T.append(
                [
                    (xo - 0.020, yo - 0.0135, z),
                    (xo - 0.006, yo - 0.0120, z),
                    (mix(xo, x, 0.55), yo - 0.0125, z),
                    (x - 0.003, yo - 0.0165 - 0.004 * (1 - u), z),
                    (x + 0.0015, yo - 0.027, z),
                    (x + 0.006, mix(yo - 0.027, base, 0.55), z),
                    (x + 0.013, base - 0.004, z),
                ]
            )
        T = np.array(T)
        V = outward(grid(T, 'plastic_black'), [1, 0.5, 0])
        back = T[:, ::-1] + [-0.0035, -0.0035, 0]
        rim = np.stack(
            [T[-1], T[-1] + [-0.0004, -0.0004, 0.0006], back[-1][::-1] + [0.0004, 0.0004, 0.0006], back[-1][::-1]]
        )
        out += [
            ('hood_outlets', V),
            ('hood_outlets', outward(grid(T + [-0.0035, -0.0035, 0], 'plastic_black'), [-1, -0.5, 0])),
            ('hood_outlets', outward(grid(rim, 'plastic_black'), [0, 0, 1])),
        ]
    # walls down from the painted edge, mesh, bright wire, dark back
    q = np.concatenate(
        [
            [(0.150, 0.735, -1.528), (0.19, 0.731, -1.528)],
            vr[::4],
            fillet(np.array([vr[-1], [0.409, 0.7225, -1.5215], vo[2]]), [0, 0.022, 0], 4, False)[1:-1],
            vo[2:],
            [(0.352, 0.640, -1.80)],
        ]
    )
    q = at(q, np.linspace(0, 1, 30))
    c2 = unit(ctr - q) * [1, 0, 1]
    low = q + c2 * 0.002
    low[:, 1] = mesh_y(low[:, 2]) - 0.004
    out.append(
        (
            'hood_outlets',
            outward(
                grid(
                    np.stack([q - c2 * 0.006 + up * 0.0, q + up * -0.0008, q - up * 0.004 + c2 * 0.0006, low], 1),
                    'plastic_black',
                ),
                [0, 0, 0],
                ctr,
            ),
        )
    )
    x, z = np.linspace(0.16, 0.415, 7), np.linspace(-1.86, -1.505, 9)
    M = np.array([[(a, mesh_y(b), b) for a in x] for b in z])
    out.append(('hood_outlets', outward(grid(M, 'mesh_black', np.c_[M[..., 2].ravel(), M[..., 0].ravel()]), up)))
    out.append(
        (
            'hood_outlets',
            rod(
                [0.302, mesh_y(-1.86) + 0.001, -1.86],
                [0.302, mesh_y(-1.51) + 0.001, -1.51],
                0.0010,
                6,
                'metal_bright',
                0,
            ),
        )
    )
    B = M[::4, ::3] - [0, 0.045, 0]
    out.append(('hood_outlets', outward(grid(B, 'shutline'), up)))
    return out


def mesh_y(z):
    return np.interp(z, [-1.87, -1.50], [0.622, 0.703])


def build():
    return splitter() + both(corner_blade()) + grille() + both(hood_outlet())
