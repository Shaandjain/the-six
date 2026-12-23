"""Reusable pieces: wheels, lamps, grilles, seats, mirrors, plates and the small hardware that makes a body read as a real car."""

import numpy as np
from core import *
from core import _loops, _outward, _strip, _right_handed, _dir3

BLACK, DARK, GREY, SILVER = (22, 22, 23), (38, 38, 40), (110, 112, 114), (190, 192, 195)


# ---------------------------------------------------------------- wheels
def wheel(m, c, r, tw, side, index, design, lod, dual=0.0):
    """Tyre, rim, brake disc and caliper. c = wheel centre, side = +1 right, -1 left, index = wheel number for the shader (0 = does not turn), dual = offset of a second tyre inboard.
    design: rim (radius ratio), spokes, twin (half angle of a pair), conv (how far pairs close toward the hub), width, twist, dish, cone, color, side (colour of the
    spoke flanks), steel (pressed disc or cover with holes, web, hub), caliper (angle), ccol"""
    an, st = ('ROLL', 'STEER') if index else ('NONE', 'NONE')
    D = design.get
    ax = np.array([side, 0, 0.0])
    R = D('rim', 0.68) * r
    w = tw / 2
    W = Mesh()
    seg = (28, 14, 8)[lod]
    col = D('color', (188, 190, 194))
    F = frame(ax)
    face = w * 0.74
    dim = lambda k: tuple(int(v * k) for v in col)
    rm, ty = matword('RIM', wheel=index, anim=an), matword('TYRE', wheel=index, anim=an)
    T = lambda prof, n, mat, cl, **k: lathe(W, prof, n, mat, cl, axis=ax, **k)
    if lod == 0:  # bulged side wall with a rim protector; the shader draws lettering and tread
        T(
            [
                (r, -w * 0.72),
                (r, w * 0.60),
                (r - 0.009, w * 0.86),
                (r - 0.030, w),
                (R + 0.015, w * 0.94),
                (R + 0.003, w * 0.70),
            ],
            seg,
            ty,
            (30, 30, 31),
            hard=0.9,
        )
        T([(R, -w * 0.9), (r - 0.02, -w), (r, -w * 0.72)], seg // 2, ty, (24, 24, 25), hard=0.9)
        T(
            [
                (R + 0.008, face + 0.003),
                (R - 0.004, face + 0.005),
                (R - 0.013, face - 0.006),
                (R - 0.022, face - 0.040),
                (R - 0.034, -w * 0.8),
            ],
            seg,
            rm,
            col,
            hard=0.8,
        )  # barrel and lip
        dm = matword('DISC', wheel=index, anim=an)
        T([(R * 0.74, face - 0.082), (R * 0.24, face - 0.080)], 20, dm, (150, 150, 152))
        T([(R * 0.24, face - 0.080), (0, face - 0.055)], 9, matword('STEEL', wheel=index, anim=an), (70, 66, 62))
        T([(R * 0.97, -w * 0.55), (0, -w * 0.5)], 12, matword('UNDER', wheel=index, anim=st), (16, 16, 16), hard=0.1)
        T([(0, -w * 0.6), (R, -w * 0.6)], 10, matword('UNDER', wheel=index, anim=st), (20, 20, 20), hard=0.1)
        q = np.linspace(D('caliper', 2.6) - 0.36, D('caliper', 2.6) + 0.36, 4)
        sweep(
            W,
            np.stack([np.cos(q) * R * 0.66, np.sin(q) * R * 0.66, np.full(4, face - 0.085)], 1) @ F.T,
            [(-0.034, -0.03), (0.034, -0.03), (0.034, 0.016), (0, 0.026), (-0.034, 0.016)],
            matword('STEEL', wheel=index, anim=st),
            D('ccol', (104, 104, 106)),
            up=ax,
        )
        if D('steel'):  # pressed steel wheel or full cover: a disc with a ring of holes
            hub, nh, zi, zo = D('hub', 0.30), D('holes', 10), face - 0.004, face - 0.010
            T(
                [(R - 0.014, face - 0.010), (R * 0.86, face - 0.020), (R * 0.78, zo), (R * 0.74, zo)],
                seg,
                rm,
                col,
                hard=0.9,
            )
            T(
                [(R * 0.52, zi), (R * hub, face + 0.012), (R * hub * 0.8, face + 0.020), (0, face + 0.022)],
                20,
                rm,
                col,
                hard=0.9,
            )
            if D('cap'):
                T(
                    [
                        (R * hub * 0.74, face + 0.018),
                        (R * hub * 0.66, face + 0.040),
                        (R * hub * 0.3, face + 0.052),
                        (0, face + 0.054),
                    ],
                    16,
                    matword('CHROME', wheel=index, anim=an),
                    D('cap'),
                    hard=1.2,
                )
            for k in range(nh):
                a = 2 * np.pi * (k + 0.5) / nh
                wd = np.pi / nh * D('web', 0.5)
                P = np.array(
                    [
                        (rr * np.cos(a + d), rr * np.sin(a + d), z)
                        for rr, z in ((R * 0.745, zo), (R * 0.515, zi))
                        for d in (-wd, wd)
                    ]
                )
                plate(W, P[[0, 1, 3, 2]] @ F.T, ax, rm, col)
                for i, j, sg in ((0, 2, -1), (1, 3, 1)):
                    plate(
                        W,
                        np.array([P[i], P[j], P[j] - [0, 0, 0.02], P[i] - [0, 0, 0.02]]) @ F.T,
                        F @ (np.array([-np.sin(a), np.cos(a), 0]) * sg),
                        rm,
                        dim(0.7),
                    )
        else:
            _spokes(W, R, face, design, rm, col, ax)
    elif lod == 1:
        T([(r, -w * 0.9), (r, w * 0.7), (r - 0.02, w), (R, w * 0.80)], seg, ty, (30, 30, 31), hard=1.0)
        T([(R + 0.004, face), (R - 0.02, face - 0.03)], seg, rm, col)
        T([(R * 0.97, face - 0.06), (0, face - 0.06)], seg // 2, matword('UNDER', wheel=index, anim=an), (40, 40, 41))
        n = D('spokes', 5) * (2 if D('twin') else 1)
        if D('steel'):
            T([(R * 0.98, face - 0.01), (R * 0.5, face), (0, face + 0.012)], seg, rm, dim(0.8))
        else:
            for k in range(n):
                a = (
                    2 * np.pi * (k // 2 if D('twin') else k) / D('spokes', 5)
                    + (D('twin', 0) * (k % 2 * 2 - 1) * 0.8)
                    + D('phase', 0)
                )
                hw = R * D('width', 0.1) * (0.62 if D('twin') else 1)
                d, t = np.array([np.cos(a), np.sin(a), 0]), np.array([-np.sin(a), np.cos(a), 0])
                plate(
                    W,
                    (
                        np.array(
                            [d * R * 0.98 + t * hw, d * R * 0.98 - t * hw, d * R * 0.1 - t * hw, d * R * 0.1 + t * hw]
                        )
                        + [0, 0, face - 0.006]
                    )
                    @ F.T,
                    ax,
                    rm,
                    col,
                )
    else:
        T([(r, w * 0.8), (R, w * 0.9)], seg, ty, (30, 30, 31), hard=0.5)
        T([(R, w * 0.9), (0, w * 0.86)], seg, rm, dim(D('far', 0.6)), hard=0.1)
    if dual:  # second tyre with its dish and the brake drum, both seen from under the truck
        E = Mesh()
        lathe(
            E,
            [(R, -w * 0.9), (r - 0.01, -w), (r, -w * 0.7), (r, w * 0.7), (r - 0.01, w), (R, w * 0.9)],
            (22, 12, 8)[lod],
            ty,
            (24, 24, 25),
            axis=ax,
        )
        lathe(
            E,
            [(0, -w * 1.1), (R * 0.58, -w * 1.05), (R * 0.60, -w * 0.3), (R, -w * 0.5)]
            if lod == 0
            else [(0, -w * 0.5), (R, -w * 0.5)],
            (16, 10, 6)[lod],
            matword('UNDER', wheel=index, anim=an),
            (34, 32, 30),
            axis=ax,
            hard=0.6,
        )
        W.extend(E, np.hstack([np.eye(3), [[-side * dual], [0], [0]]]))
    m.extend(W, np.hstack([np.eye(3), np.asarray(c, float)[:, None]]))


def _spokes(W, R, face, d, rm, col, ax):
    """Alloy spokes as bevelled bars that widen toward the rim, single or in pairs, optionally two-tone (bright face, dark flanks)."""
    F = frame(ax)
    D = d.get
    ns, twin, depth, n = D('spokes', 5), D('twin'), 0.034, 4
    dark = D('side', tuple(int(v * 0.5) for v in col))
    arms = []
    for k in range(ns):
        a = 2 * np.pi * k / ns + D('phase', 0)
        arms += (
            [(a - twin, a - twin * D('conv', 0.55)), (a + twin, a + twin * D('conv', 0.55))]
            if twin
            else [(a, a + D('twist', 0))]
        )
    for a1, a0 in arms:  # a1 at the rim, a0 at the hub
        t = np.linspace(0, 1, n)
        rr = R * (0.13 + 0.858 * t)
        aa = a0 + (a1 - a0) * smoothstep(0, 1, t)
        hw = R * D('width', 0.10) * (D('hubw', 0.80) * (1 - t) + t * D('rimw', 1.15)) * (0.62 if twin else 1)
        z = face - D('dish', 0.014) * np.sin(np.pi * t) - 0.004 * t + (1 - t) * D('cone', 0.0)
        A, B = np.stack([np.cos(aa), np.sin(aa)], 1), np.stack([-np.sin(aa), np.cos(aa)], 1)
        rows = [
            np.concatenate([A * rr[:, None] + B * (hw * off)[:, None], (z + dz)[:, None]], 1)
            for off, dz in ((-1.05, -depth), (-0.94, 0), (0.94, 0), (1.05, -depth))
        ]
        for j, (nx, nz, mc) in enumerate([(-1, 0.15, dark), (0, 1, col), (1, 0.15, dark)]):
            N = np.concatenate([B * nx, np.full((n, 1), nz)], 1) @ F.T
            i = np.arange(n - 1)
            _strip(
                W,
                rows[j] @ F.T,
                rows[j + 1] @ F.T,
                N,
                N,
                i,
                i + 1,
                rm,
                mc,
                rows[j][:, :2],
                rows[j + 1][:, :2],
                0.85 if j == 0 else 1,
                0.85 if j == 2 else 1,
                'body',
            )
    h = D('cone', 0)
    lathe(
        W,
        [(R * 0.21, face - 0.03), (R * 0.20, face + 0.001 + h), (R * 0.12, face + 0.006 + h), (0, face + 0.007 + h)],
        14,
        rm,
        col,
        axis=ax,
    )
    for k in range(5):
        a = 2 * np.pi * (k + 0.5) / 5
        plate(
            W,
            (
                np.concatenate([circle(0.009, 5), np.zeros((5, 1))], 1)
                + [np.cos(a) * R * 0.155, np.sin(a) * R * 0.155, face + 0.0065 + h]
            )
            @ F.T,
            ax,
            matword('STEEL', wheel=rm >> 10 & 15, anim='ROLL' if rm >> 10 & 15 else 'NONE'),
            (46, 46, 48),
        )


# ---------------------------------------------------------------- recesses, lamps, grilles
def recess(
    m,
    ch,
    poly,
    depth,
    q,
    wall,
    back,
    wcol=(20, 20, 21),
    bcol=(14, 14, 15),
    draft=0.006,
    start=0.002,
    uv=None,
    axis=None,
):
    """Bowl behind an opening: side walls and a back that follows the body surface. axis: push straight along this direction instead of the surface normal."""
    for pg in poly.geoms if isinstance(poly, MultiPolygon) else [poly]:
        pg = shapely.geometry.polygon.orient(pg)
        out = []
        push = lambda P, N, d: P - N * d if axis is None else P - np.asarray(axis, float) * d
        for l in _loops(pg):
            l = resample(l, max(q.simp, 0.0015), q.seg)
            lb = l - _outward(l) * draft
            A, NA = ch.lift(l)
            B, NB = ch.lift(lb)
            O = norm(_dir3(ch, l, _outward(l), NA))
            n = len(l)
            i = np.arange(n)
            j = (i + 1) % n
            _strip(m, A - NA * start, push(B, NB, depth), -O, -O, i, j, wall, wcol, l, lb, 0.75, 0.35, 'body')
            out.append(lb)
        inner = Polygon(out[0], out[1:])
        inner = inner if inner.is_valid else inner.buffer(0)
        if inner.is_empty or isinstance(inner, MultiPolygon):
            continue
        P2, T, _ = region(ch, inner, q)
        P, N = ch.lift(P2)
        P = push(P, N, depth)
        T = T if _right_handed(P, N, T) else T[:, ::-1]
        m.add(P, N, T, back, bcol, P2 if uv is None else uv(P2, P), ao=0.45)


def bowl(m, c, d, r, depth, mat, col, lamp='NONE', rim=None, lens=True, seg=16):
    """Round reflector or projector: bowl, ring, and a domed lens that carries the light. A coloured bowl gets a lens of its colour with a cluster of diodes behind it (var 2), any other a clear one."""
    d = norm(np.asarray(d, float))
    R = rim or r * 1.16
    own = max(col) - min(col) > 40
    tint = col if own else (200, 205, 210)
    lathe(
        m,
        [(r, 0), (r * 0.92, -depth * 0.35), (r * 0.6, -depth * 0.8)],
        seg,
        matword('REFLECTOR'),
        col,
        c=c,
        axis=d,
        hard=1.2,
        ao=0.8,
    )
    lathe(m, [(R, -0.02), (R, 0.002), (r, 0)], seg, matword('CHROME'), (150, 152, 156), c=c, axis=d)
    if lens:
        h = r * 0.55
        lathe(
            m,
            [(r * 0.84, -depth * 0.45), (r * 0.62, -depth * 0.45 + h * 0.7), (0, -depth * 0.45 + h)],
            seg,
            matword(mat, lamp, var=2 * own),
            tint,
            c=c,
            axis=d,
            hard=1.4,
        )


def light_strip(m, ch, pts, off, w, lamp, col, mat='LAMP', thick=0.008):
    """Light guide that follows the body: a rounded bar along a line drawn on the chart."""
    p = (
        np.array(spline2(pts, n=max(4, int(LineString([q[:2] for q in pts]).length / 0.045))))
        if len(pts) > 2
        else np.linspace(
            pts[0][:2], pts[1][:2], max(3, int(np.linalg.norm(np.subtract(pts[1][:2], pts[0][:2])) / 0.06))
        )
    )
    P, N = ch.lift(p)
    P = P - N * off
    sweep(m, P, [(-w, -thick), (w, -thick), (w * 0.7, thick), (-w * 0.7, thick)], matword(mat, lamp), col, normals=N)


# ---------------------------------------------------------------- small hardware
def mirror(
    m,
    base,
    size=(0.115, 0.075),
    paint='PAINT',
    cap=(255, 255, 255),
    lod=0,
    arm='sail',
    reach=0.17,
    tilt=0.0,
    ind=True,
    glasscol=(180, 186, 190),
):
    """Door mirror on the right side. base = foot on the door, size = half width and half height of the shell."""
    b = np.asarray(base, float)
    w, h = size
    c = b + [reach, 0.055 + h * 0.3, 0.01]
    n1, n2 = (16, 7) if lod == 0 else (8, 5)
    th = np.linspace(0, 2 * np.pi, n1 + 1)
    ph = np.linspace(0, np.pi / 2, n2)
    T, F = np.meshgrid(th, ph, indexing='ij')
    e = 0.62
    sg = lambda v: np.sign(v) * np.abs(v) ** e
    x = sg(np.cos(T)) * np.sin(F) ** 0.75
    y = sg(np.sin(T)) * np.sin(F) ** 0.75
    z = -(np.cos(F) ** 0.8)  # superellipsoid shell, open at the back
    dep = 0.095 * w / 0.115
    P = (
        np.stack([x * w * (1 - 0.10 * y), y * h * (1 + 0.10 * x) - 0.10 * h * (x + 1) * tilt, z * dep], -1)
        + c
        + [0, 0, dep * 0.5]
    )
    nv = n2
    i = (np.arange(n1)[:, None] * nv + np.arange(nv - 1)).ravel()
    I = np.concatenate([np.stack([i, i + 1, i + nv], 1), np.stack([i + 1, i + nv + 1, i + nv], 1)])
    Q = P.reshape(-1, 3)
    fn = np.cross(Q[I[:, 1]] - Q[I[:, 0]], Q[I[:, 2]] - Q[I[:, 0]])
    N = np.zeros_like(Q)
    [np.add.at(N, I[:, k], fn) for k in range(3)]
    G = P.reshape(n1 + 1, nv, 3)
    N = N.reshape(n1 + 1, nv, 3)
    N[0] = N[-1] = N[0] + N[-1]
    N[:, 0] = N[:, 0].sum(0)
    N = norm(N.reshape(-1, 3))
    N = N if np.sum(N * (Q - c)) > 0 else -N
    I = I if _right_handed(Q, N, I) else I[:, ::-1]
    d = (
        Q[:, 1] - c[1] + h * (0.42 + 0.10 * (Q[:, 0] - c[0]) / w)
    )  # painted cap on a black housing, parted along a line that climbs a little toward the car
    for v, k, mt, cl in ((-d, 1, paint, cap), (d, 0.985, 'BLACK', (30, 30, 31))):
        E = Mesh()
        E.add((Q - c) * k + c, N, I, matword(mt), cl)
        m.g.setdefault('body', []).append(clip(E.g['body'][0], v))
    rim = G[:-1, -1]
    ctr = rim.mean(0)
    zb = np.array([0, 0, 1.0])
    ring = ctr + (rim - ctr) * 0.93 - zb * 0.012
    k = np.arange(n1)
    j = (k + 1) % n1
    _strip(
        m,
        rim,
        ring,
        np.broadcast_to(zb, rim.shape),
        np.broadcast_to(norm(np.array([0, 0, 1.0])), rim.shape),
        k,
        j,
        matword('BLACK'),
        (24, 24, 25),
        rim[:, :2],
        ring[:, :2],
        1,
        0.6,
        'body',
    )
    plate(m, ring[::-1] if n1 else ring, zb, matword('CHROME'), glasscol)
    if ind and lod == 0:
        A = G[n1 // 8 : 0 : -1, n2 - 3]
        A = np.concatenate([G[-4:-1, n2 - 3], G[:3, n2 - 3]])
        sweep(
            m,
            A + (A - c) * 0.02 + [0, h * 0.06, 0],
            rrect(0.004, 0.006, 0.002, 1),
            matword('LAMP', 'INDR'),
            (186, 180, 170),
            up=(0, 0, -1),
        )
    f = np.array([b + [-0.012, -0.02, 0.02], b + [reach * 0.35, 0.0, 0.012], c + [-w * 0.45, -h * 0.55, 0.02]])
    s = np.linspace(0, 1, 6)[:, None]
    path = (1 - s) ** 2 * f[0] + 2 * s * (1 - s) * f[1] + s**2 * f[2]
    sweep(
        m,
        path,
        circle(0.042, 8 if lod == 0 else 4, 0.017),
        matword('BLACK'),
        (26, 26, 27),
        up=(0, 0, 1),
        scale=np.linspace(1.25, 0.85, 6),
    )


def handle(m, ch, uv, w=0.105, paint='PAINT', col=(255, 255, 255), lod=0, h=0.016):
    """Pull handle standing off the door over a shallow dark cup."""
    u = w * np.array([-1, -0.8, -0.4, 0, 0.4, 0.8, 1]) if lod == 0 else np.linspace(-w, w, 3)
    s = np.clip(1 - np.abs(u / w) ** 5, 0, 1)
    P, N = ch.lift(np.stack([uv[0] + u, np.full_like(u, uv[1]) + u * (uv[2] if len(uv) > 2 else 0)], 1))
    sweep(
        m,
        P + N * (0.008 + 0.022 * s[:, None] ** 0.7),
        rrect(0.010, h, 0.007, 1),
        matword(paint),
        col,
        normals=np.cross(np.gradient(P, axis=0), N) * -1,
    )
    if lod == 0:
        a = np.linspace(0, 2 * np.pi, 14, endpoint=False)
        q = np.stack([uv[0] + np.cos(a) * w * 0.62, uv[1] + np.sin(a) * 0.026], 1)
        P, N = ch.lift(q)
        plate(m, P + N * 0.0015, N.mean(0), matword('GLOSSBLACK'), (12, 12, 13), ao=0.5)


def wipers(m, chart, arms, field):
    """Wipers at rest on a windscreen. arms: (pivot, blade start, blade end, sweep in radians), field: sample points of the glass, all in chart coordinates.
    Returns the rows 4 to 7 of the part table: the shader swings the arms in the plane of the glass and lifts every vertex back onto a parabolic fit of its surface.
    n.y n.z, x^2 and u^2 of the fit | pivot and sweep of each arm | u of the fit, length of each arm"""
    P, N = chart.lift(np.asarray(field, float))
    n = norm(np.array([0, *norm(N).mean(0)[1:]]))
    U = np.array([0, -n[2], n[1]])
    L = lambda q: tuple(v[0] for v in chart.lift(np.array([q], float)))
    O = L(arms[0][0])[0]
    q = P - O
    u = q @ U
    k, *_ = np.linalg.lstsq(np.stack([np.ones(len(u)), u, u * u, P[:, 0] ** 2], 1), q @ n, rcond=None)
    rows, reach = [[n[1], n[2], k[3], k[2]]], [k[1]]
    for i, (pv, a, b, sweep_) in enumerate(arms, 1):
        w = matword('BLACK', wheel=i, anim='WIPER')
        t = np.linspace(0, 1, 9)[:, None]
        B, NB = chart.lift(np.asarray(a, float) * (1 - t) + np.asarray(b, float) * t)
        c, nc = L(pv)
        mid, nm = B[4], NB[4]
        sweep(
            m,
            B + NB * 0.016,
            [(-0.004, -0.012), (0.004, -0.012), (0.007, 0.003), (0, 0.010), (-0.007, 0.003)],
            w,
            (16, 16, 17),
            normals=NB,
        )
        sweep(
            m,
            np.array([c + nc * 0.014, c + (mid - c) * 0.3 + nc * 0.036, mid + nm * 0.032]),
            rrect(0.008, 0.005, 0.003, 1),
            w,
            (18, 18, 19),
            up=nc,
        )
        lathe(m, [(0.017, -0.02), (0.017, 0.020), (0.010, 0.027), (0, 0.027)], 8, w, (20, 20, 21), c=c, axis=nc)
        rows.append([*c, sweep_])
        reach.append(np.linalg.norm(B[-1] - c))
    return rows + [[*rows[1][:3], 0.0]] * (3 - len(rows)) + [reach + [0.0] * (4 - len(reach))]


def number_plate(m, c, n, up=(0, 1, 0), lod=0, w=0.1525, h=0.076, frame_col=(28, 28, 29)):
    """Ontario plate, 30.5 x 15.2 cm; the shader writes the characters. Slightly proud of its holder."""
    n = norm(np.asarray(n, float))
    x = norm(np.cross(up, n))
    y = np.cross(n, x)
    c = np.asarray(c, float)
    q = [(-w, -h), (w, -h), (w, h), (-w, h)]
    if lod == 0:
        rbox(
            m,
            c - n * 0.006,
            (w + 0.008, h + 0.008, 0.005),
            matword('BLACK'),
            frame_col,
            0.003,
            R=np.stack([x, y, n], 1),
        )
    plate(
        m,
        [c + x * a + y * b + n * 0.0012 for a, b in q],
        n,
        matword('PLATE'),
        (255, 255, 255),
        [(0, 1), (1, 1), (1, 0), (0, 0)],
    )
    if lod == 0:
        for a in (-0.085, 0.085):
            lathe(
                m,
                [(0.006, 0), (0.005, 0.003), (0, 0.004)],
                6,
                matword('CHROME'),
                (150, 150, 150),
                c=c + x * a + y * (h - 0.012) + n * 0.001,
                axis=n,
            )


def seat(m, c, w=0.25, h=0.62, lod=0, col=(34, 34, 36), rake=0.30, head=True, bench=0.0):
    """Cushion, back rest with bolsters and head rest; c = middle of the cushion front edge on top."""
    c = np.asarray(c, float)
    W = bench or w
    mt = matword('SEAT')
    cr, sr = np.cos(rake), np.sin(rake)
    R = np.array([[1, 0, 0], [0, cr, -sr], [0, sr, cr]])
    b = 0.035 if lod == 0 else 0.0
    rbox(m, c + [0, -0.07, 0.25], (W, 0.075, 0.27), mt, col, b)
    top = c + [0, 0.01, 0.50]
    rbox(m, top + R @ [0, h / 2, 0], (W, h / 2, 0.055), mt, col, b, R=R)
    if lod == 0 and not bench:
        for s in (-1, 1):
            rbox(m, top + R @ [s * (w - 0.035), h * 0.42, -0.035], (0.035, h * 0.36, 0.06), mt, col, 0.02, R=R)
            rbox(m, c + [s * (w - 0.035), -0.02, 0.24], (0.035, 0.055, 0.24), mt, col, 0.02)
    if head:
        for x in (
            (0,) if not bench else ((-bench * 0.62, bench * 0.62) if bench < 0.75 else (-bench * 0.66, 0, bench * 0.66))
        ):
            rbox(m, top + R @ [x, h + 0.115, -0.012], (0.125, 0.085, 0.045), mt, col, 0.032 if lod == 0 else 0, R=R)


def exhaust(m, c, r=0.032, L=0.14, lod=0, col=(170, 170, 172)):
    if lod < 2:
        lathe(
            m,
            [(r, -L), (r, 0), (r * 0.9, 0.002), (r * 0.86, -0.01), (r * 0.84, -L * 0.8), (0, -L * 0.8)],
            14 if lod == 0 else 6,
            matword('CHROME'),
            col,
            c=c,
            axis=(0, 0, 1),
        )


def driver(
    m, c, wheel, lod, lean=1.0, flag=True, cloth=(255, 255, 255), skin=(158, 116, 94), hair=(40, 32, 27), word={}
):
    """Mannequin on a seat with both hands at `wheel`. lean: tilt of the back, 1 fits a car seat. flag: only drawn when the vehicle is driven. c = middle of the seat cushion's front edge.
    word: more fields for the material words; without var=2 the cloth colour is multiplied with the jacket colour the shader picks."""
    c, w = np.asarray(c, float), np.asarray(wheel, float)
    D = lambda mat, **k: matword(mat, driver=flag, **{**word, **k})
    hip = c + [0, 0.05, 0.40]
    chest = hip + [0, 0.36, 0.13 * lean]
    neck = hip + [0, 0.53, 0.17 * lean]
    head = neck + [0, 0.145, -0.015]
    n = (9, 5)[min(lod, 1)]
    sweep(
        m,
        np.array([hip, (hip + chest) / 2, chest, neck - [0, 0.03, 0], neck]),
        circle(0.175, n, 0.115),
        D('CLOTH'),
        cloth,
        up=(0, 0, 1),
        scale=[0.95, 0.96, 1.08, 0.75, 0.35],
    )
    lathe(
        m,
        [(0.0, -0.125), (0.052, -0.105), (0.072, -0.05), (0.080, 0.02), (0.074, 0.075), (0.045, 0.112), (0, 0.125)],
        n,
        D('SKIN'),
        skin,
        c=head,
        axis=(0, 1, -0.06),
        hard=3,
    )
    lathe(
        m,
        [(0.083, 0.0), (0.086, 0.04), (0.076, 0.088), (0.046, 0.122), (0, 0.132)],
        n,
        D('CLOTH', var=2),
        hair,
        c=head + [0, 0, 0.010],
        axis=(0, 1, 0.28),
        hard=3,
    )
    for s in (-1, 1):
        sh = chest + [s * 0.19, 0.08, 0]
        hand = w + [s * 0.165, 0.05, 0.01]
        el = (sh + hand) / 2 + [s * 0.06, -0.12, 0.02]
        sweep(
            m,
            np.array([sh, (sh + el) / 2, el, (el + hand) / 2, hand]),
            circle(0.048, 6 if lod == 0 else 3),
            D('CLOTH'),
            cloth,
            up=(0, 0, 1),
            scale=[1.1, 1, 0.9, 0.8, 0.6],
        )
        lod == 0 and rbox(m, hand, (0.035, 0.045, 0.03), D('SKIN'), skin, 0.015)
    if lod == 0:
        for s in (-1, 1):
            sweep(
                m,
                np.array([hip + [s * 0.10, -0.02, 0], c + [s * 0.12, 0.02, -0.02], c + [s * 0.12, -0.22, -0.18]]),
                circle(0.075, 6),
                D('CLOTH'),
                (120, 120, 130),
                up=(0, 1, 0),
                scale=[1.1, 0.95, 0.7],
            )
