"""Heads with painted skin, hair, beards and headwear as modules.
Skin masks: lum, A = redness, B = follicles (0..0.5: stubble or scalp shadow, above: brows and lashes), rough channel = eye (0.35 white, 0.65 iris, 1 pupil)."""

import numpy as np
from sdf import *
from build import Module
from detail import ln
from garments import chunks, compact, largest, ss
from hair import Style, az, st
from head import Head

FEM = dict(sx=0.935, sy=0.93, sf=0.94, fem=1.0)
HEADS = dict(
    M=dict(
        h1=dict(),
        h2=dict(lips=1.45, nosew=1.32, nosel=0.97, bridge=-2, cheek=2, jaw=1),
        h3=dict(epi=1, nose=0.62, nosew=1.12, bridge=-3, cheek=4, brow=-3, lips=1.05),
        h4=dict(age=1, nosew=1.15, nosel=1.1, jaw=2, brow=1, fat=0.35),
        h5=dict(nosel=1.08, nose=1.08, bridge=1.5, lips=1.18, brow=1, eye=1.06, jaw=-1.5, fat=0.15),
    ),
    F=dict(
        h1=dict(FEM, jaw=-3, lips=1.1, nose=0.8, nosew=0.88, eye=1.07, fat=0.28),
        h2=dict(FEM, jaw=-2, lips=1.5, nose=0.7, nosew=1.25, bridge=-2, cheek=2, eye=1.05, fat=0.3),
        h3=dict(FEM, epi=1, nose=0.52, nosew=1.02, bridge=-3, cheek=3, brow=-2, lips=1.1, fat=0.32, eye=1.05),
        h4=dict(FEM, age=0.9, nosew=1.02, nosel=1.05, nose=0.9, jaw=0, lips=0.9, fat=0.4),
        h5=dict(FEM, jaw=-3, lips=1.25, nose=0.95, nosel=1.04, bridge=1, eye=1.12, fat=0.25),
    ),
)
_H = {}


def base(W):
    """the head that hair and hats are fitted to: all heads of a sex share the skull"""
    if W.name not in _H:
        _H[W.name] = Head(**(FEM if W.name == 'F' else {}))
        _H[W.name].place(W.B)
    return _H[W.name]


def face(n, W):
    H = Head(**HEADS[W.name][n])
    f0 = H.place(W.B)
    B, k = W.B, W.k
    nk = B.j['neck']

    def f(P):
        P = P.astype(F32)
        return smin(smin(f0(P), W.neck(P), 0.012), W.trunk(P), 0.035 * k)

    lo, hi = (-0.135 * k, nk[1] - 0.14 * k, -0.17), (0.135 * k, B.crown + 0.02, 0.19)
    V, Q = mesh(f, lo, hi, 0.0021)
    c = V[Q].mean(1)
    V, Q = largest(*compact(V, Q[(np.abs(c[:, 0]) < 0.128 * k) & (c[:, 1] > nk[1] - 0.13 * k)]))
    q = H.local(V)
    N = normals(V, Q)
    p = H.paint(q)
    hd = ss(-150, -100, q[:, 1])
    up = q[:, 1] > -110
    g = lambda a: a * up
    red = (
        0.92 * p['lip']
        + 0.30 * p['cheek']
        + 0.34 * p['nose']
        + 0.30 * np.exp(-(((np.abs(q[:, 0]) - 80) / 9) ** 2)) * (np.abs(q[:, 1]) < 45)
    )
    lum = (
        1
        - 0.16 * p['sock'] * (1 - p['white'])
        - 0.50 * p['mouth']
        + 0.10 * (fbm(q / 9, 3, 51) - 0.5)
        + 0.05 * (fbm(q / 28, 2, 52) - 0.5)
        - 0.05 * p['lip']
        + 0.04 * p['nose']
        - 0.35 * p['lash'] * (1 - p['white'])
    )
    if H.p['age']:
        a = H.p['age']
        lum -= a * 0.10 * p['sock'] - a * 0.05 * (fbm(q / 5, 2, 53) - 0.5)
    lum -= 0.45 * p['white'] * st(H.eye[1] + 0.5, H.eye[1] + 4.5, q[:, 1])  # the upper lid shades the ball
    hl = H.hairline(q)
    scalp = ss(-3, 12, hl)
    foll = np.maximum(0.46 * np.maximum(p['beard'], scalp), 0)
    br = p['brow'] * (
        0.62
        + 0.5
        * np.clip(vnoise(np.c_[q[:, 0] * 0.55 + q[:, 1] * 0.3, q[:, 1] * 0.28, 0 * q[:, 0]], 54) * 1.6 - 0.3, 0, 1)
    )
    foll = np.maximum(foll, np.where(br > 0.15, 0.5 + 0.5 * np.clip(br, 0, 1), 0) * (br > 0.15))
    foll = np.maximum(foll, 0.5 + 0.5 * p['lash']) * (p['lash'] > 0.35) + foll * (p['lash'] <= 0.35)
    eye = np.where(p['white'] > 0.5, 0.35, 0) + np.where(p['iris'] > 0.5, 0.30, 0) + np.where(p['pupil'] > 0.5, 0.35, 0)
    foll = np.where(p['white'] > 0.5, 0, foll)
    h = -0.00025 * (fbm(q / 2.6, 2, 55)) - 0.0004 * p['lip'] * np.abs(np.sin(q[:, 0] * 1.5 + 0.6 * q[:, 1])) * 0.5
    h += 0.0007 * p['brow'] - 0.0010 * p['mouth']
    ang = az(q)
    lab = np.where((ang[Q].mean(1) < 108), 0, 1)
    keep = np.clip(
        0.16
        + 0.84 * np.exp(-(((np.hypot(np.abs(q[:, 0]) * 0.75, (q[:, 1] + 18) * 0.85)) / 52) ** 4)) * (q[:, 2] > 45)
        + 0.55 * np.exp(-((length(np.abs(q) * [1, 1, 0] + q * [0, 0, 1] - [77, 0, -8]) / 30) ** 4)),
        0.1,
        1,
    )
    M = Module(f'{n}_{W.name}', W, 512, True)
    A, B = np.clip(red, 0, 1), np.clip(foll, 0, 1)
    for pid, (nm, f, t) in enumerate(
        [('head', ~(hl[Q] > 20).all(1), (1500, 240, 50)), ('scalp', (hl[Q] > 12).all(1), (280, 60, 16))]
    ):
        i, u = np.unique(Q[f], return_inverse=True)
        M.add(
            nm,
            V[i],
            u.reshape(-1, 4),
            'head',
            t,
            pid=pid,
            lab=lab[f],
            scale=np.array([1.55, 0.62]),
            h=h[i],
            A=A[i],
            B=B[i],
            lum=lum[i],
            rough=eye[i],
            keep=keep[i],
        )  # the scalp is left out under hair
    return M


def strands(q, hang, wav=5.5, seed=80):
    """fine relief along the hair: from the whorl over the skull, downwards where it hangs"""
    v = q - np.array([0, 112, -38.0])
    r = np.maximum(length(v), 1)
    n = v / r[:, None]
    a = vnoise(np.c_[n * 95 / wav, r / (wav * 9)], seed)
    t = np.arctan2(q[:, 0], q[:, 2]) * 85 / wav
    b = vnoise(np.c_[t, q[:, 1] / (wav * 12), 0 * t], seed + 1)
    w = st(35, -5, q[:, 1]) if hang else 0
    return a * (1 - w) + b * w


def bare(H, V, Q):
    """without what lies inside the head: coarse triangles of it would come out of the face"""
    s = H.skull(H.local(V))
    return compact(V, Q[(s[Q] > -2.4).any(1)])


LONG = ('bob', 'long', 'longback', 'curly', 'pony', 'bigafro')


def hairdo(n, W):
    H = base(W)
    s = Style(H)
    fn = getattr(s, n)
    g = float(H.scale.min()) / 1000
    f = lambda P: (fn(H.local(P)) * g).astype(F32)
    y = W.B.crown
    low = 0.52 if n in ('long', 'longback') else 0.40 if n in ('pony', 'curly') else 0.27
    V, Q = mesh(f, (-0.17, y - low, -0.18), (0.17, y + 0.10, 0.22), 0.0033, it=2)
    V, Q = bare(H, *largest(V, Q))
    q = H.local(V)
    curl = n in ('afro', 'bigafro', 'curly')
    a = fbm(q / 7, 3, 81) if curl else strands(q, n in LONG)
    b = fbm(q / 3.5, 2, 82) if curl else strands(q, n in LONG, 3.2, 84)
    M = Module(f'{n}_{W.name}', W, 256)
    t = (1050, 230, 54) if n in LONG else (760, 200, 44)
    fn(q)
    thin = st(9, 4, H.skull(q)) * (
        1 - st(-1, 10, s.hl + 9 * (b - 0.5))
    )  # skin shows between the first hairs (second colour)
    M.add(
        'hair',
        V,
        Q,
        'hair' if n in ('long', 'longback', 'curly', 'bob') else 'skull',
        t,
        A=thin,
        h=0.0016 * (a - 0.5) + 0.0010 * (b - 0.5),
        lum=1 + 0.55 * (a - 0.5) + 0.45 * (b - 0.5) - 0.25 * st(-3, 2, -np.maximum(H.skull(q), -9) + 3),
    )
    return M


def hat(n, W):
    H = base(W)
    g = float(H.scale.min()) / 1000
    y = W.B.crown
    M = Module(f'{n}_{W.name}', W, 256)
    if n in ('hijab', 'hoodup'):
        return wrap(n, W, H, M)
    if n == 'beard':
        fn = Style(H).beard
        V, Q = mesh(
            lambda P: (fn(H.local(P)) * g).astype(F32), (-0.09, y - 0.27, -0.15), (0.09, y - 0.12, 0.04), 0.0026
        )
        q = H.local(V)
        V, Q = compact(V, Q[(H.paint(q)['beard'] > 0.12)[Q].any(1)])
        q = H.local(V)
        M.add(
            'beard',
            V,
            Q,
            'skull',
            (460, 110, 0),
            A=1 - st(0.12, 0.6, H.paint(q)['beard'] + 0.35 * (vnoise(q / [3, 9, 3], 88) - 0.5)),
            h=0.0010 * (vnoise(q / [3, 12, 3], 85) - 0.5),
            lum=1 + 0.6 * (vnoise(q / [3, 12, 3], 86) - 0.5),
        )
        return M
    fn = getattr(Style(H), n)
    fine = n in ('cap', 'hardhat', 'glasses')
    V, Q = mesh(
        lambda P: (fn(H.local(P)) * g).astype(F32),
        (-0.15, y - 0.20, -0.21),
        (0.15, y + 0.085, 0.17),
        0.0021 if n == 'glasses' else 0.0026 if fine else 0.0032,
        it=1,
    )
    V, Q = bare(H, *chunks(V, Q, 0.01))
    q = H.local(V)
    A = 0.0
    h = 0.0
    lum = 1.0
    if n in ('toque', 'pompom'):
        A = (n == 'pompom') * ss(38, 34, length(q - [0, 176, -8]))
        h = 0.0007 * np.sin(np.arctan2(q[:, 0], q[:, 2] + 8) * 62) + 0.0004 * np.sin(q[:, 1] * 1.4)
        lum = 1 + 0.08 * (fbm(q / 6, 2, 87) - 0.5)
    if n == 'cap':
        A = ss(36, 42, q[:, 2]) * (q[:, 1] < 63 - 0.26 * np.clip(q[:, 2] - 92, 0, 90)) * (H.skull(q) > 12)
        h = -0.0008 * ln((q[:, 2] - 40) % 9 - 4.5, 0.8) * A
    if n == 'headphones':
        A = (np.abs(q[:, 0]) > 72) * (np.abs(q[:, 0]) < 82) * 1.0
    M.add(
        n,
        V,
        Q,
        'skull',
        dict(
            toque=(820, 190, 48),
            pompom=(1000, 230, 56),
            cap=(700, 170, 44),
            turban=(1100, 240, 60),
            hardhat=(900, 200, 46),
            headphones=(420, 110, 24),
            glasses=(420, 60, 0),
        )[n],
        A=A,
        h=h,
        lum=lum,
    )
    if n == 'glasses':
        e = []
        for sx in (1, -1):
            a = np.linspace(0, 2 * np.pi, 25)[:-1]
            r = np.array([0, 0.6, 1.0])
            X = sx * (33 + np.outer(r, np.sign(np.cos(a)) * np.abs(np.cos(a)) ** 0.67) * 24)
            Y = 11 + np.outer(r, np.sign(np.sin(a)) * np.abs(np.sin(a)) ** 0.67) * 19
            Z = 97.0 - (np.abs(X) / 60) ** 2 * 14
            v = np.stack([X, Y, Z], -1).reshape(-1, 3)
            i, j = np.meshgrid(range(2), range(24), indexing='ij')
            i, j = i.ravel(), j.ravel()
            f = np.stack([i * 24 + j, (i + 1) * 24 + j, (i + 1) * 24 + (j + 1) % 24, i * 24 + (j + 1) % 24], 1)
            e.append((v, f if sx < 0 else f[:, ::-1]))
        v, f, _ = join(e, True)
        v = v * H.scale * [1, 1, -1] / 1000 + H.o
        M.add('lens', v, f, 'skull', (90, 40, 0), pid=1, A=1.0)
    return M


def wrap(n, W, H, M):
    """hijab: scarf over hair, throat and shoulders; hoodup: hood of a sweater or parka pulled over the head"""
    k = W.k
    g = float(H.scale.min()) / 1000
    nk = W.B.j['neck']
    hij = n == 'hijab'

    def shell(q):
        t = np.arctan2(q[:, 0], q[:, 2])
        return (
            H.skull(q)
            - 27
            - 10 * st(20, 110, q[:, 1]) * st(60, -60, q[:, 2])
            - 2 * np.sin(t * 5 + q[:, 1] * 0.04) * st(110, 20, q[:, 1])
            - 2.5 * (vnoise(q / 38, 93) - 0.5)
        )

    def f(P):
        P = P.astype(F32)
        q = H.local(P)
        sk = H.skull(q)
        t = np.arctan2(q[:, 0], q[:, 2])
        up = st(20, 110, q[:, 1])
        if hij:
            fold = (
                np.sin(q[:, 1] * 0.16 + 2.2 * np.abs(q[:, 0]) / 80 + 3 * vnoise(q / 40, 90)) * 1.6
                + np.sin(t * 9 + q[:, 1] * 0.05) * 0.8
            )
            head = (sk - 15 - 3 * up - fold) * g
            r = np.interp(P[:, 1], [nk[1] - 0.02, nk[1] + 0.05, nk[1] + 0.10], [0.090, 0.078, 0.080])
            y = P[:, 1]
            cz = np.interp(y, [nk[1] - 0.02, nk[1] + 0.10], [nk[2] * 0.7, -0.012])
            tube = np.maximum(
                np.hypot(P[:, 0], (P[:, 2] - cz) * 0.92)
                - r
                - 0.005 * np.sin(y * 210 + t * 2.4 + 3 * vnoise(P * 24, 91)),
                np.maximum(y - H.o[1] + 0.035, nk[1] - 0.06 - y),
            )
            R = np.hypot(P[:, 0], P[:, 2] - 0.02)
            an = np.arctan2(P[:, 0], -(P[:, 2] - 0.02))
            ext = (
                np.interp(np.abs(an), [0, 0.9, 1.7, np.pi], [0.215, 0.200, 0.165, 0.170])
                * k
                * (1 + 0.06 * np.sin(an * 3 + 1))
            )
            dr = (
                np.minimum(W.trunk(P, 0.040), W.neck(P, 0.04))
                - 0.0060 * np.sin(an * 13 + 5 * vnoise(P * 9, 92)) * ss(0.07, 0.13, R)
                - 0.004
            )
            dr = np.maximum(np.abs(dr) - 0.0045, np.maximum(R - ext, nk[1] - 0.34 * k - y))
            d = smin(smin(head, tube, 0.035), dr, 0.035)
            op = (np.hypot(q[:, 0] / 57, (q[:, 1] + 6) / np.where(q[:, 1] > -6, 74, 92)) - 1) * 55
            return smax(d, np.where(q[:, 2] > 25, -op * g, -0.05), 0.004)
        sh = np.abs(shell(q)) * g - 0.0035
        y = P[:, 1]
        cz = np.interp(y, [nk[1] - 0.02, nk[1] + 0.12], [nk[2] * 0.6, 0.002])
        tube = (
            np.abs(np.hypot(P[:, 0], (P[:, 2] - cz) * 0.90) - 0.098 * k**0.5 - 0.006 * np.sin(t * 7 + y * 30)) - 0.004
        )
        tube = np.maximum(tube, np.maximum(y - H.o[1] + 0.02, nk[1] - 0.035 - y))
        d = smin(np.maximum(sh, H.o[1] - 0.055 - y), tube, 0.03)
        op = (np.hypot(q[:, 0] / 74, (q[:, 1] - 10) / np.where(q[:, 1] > 10, 96, 150)) - 1) * 72
        return smax(d, np.where(q[:, 2] > 42 - 0.10 * (q[:, 1] - 20), -op * g, -0.05), 0.003)

    V, Q = mesh(
        f, (-0.25 * k, nk[1] - (0.36 * k if hij else 0.06), -0.27), (0.25 * k, W.B.crown + 0.06, 0.27), 0.0044, it=1
    )
    V, Q = largest(V, Q)
    q = H.local(V)
    M.add(n, V, Q, 'hijab', (1500, 320, 80) if hij else (1100, 260, 64), lum=1 + 0.05 * (fbm(q / 12, 2, 94) - 0.5))
    if not hij:
        a = np.linspace(-2.75, 2.75, 40)
        C = (
            np.c_[
                np.sin(a) * 77,
                12 + np.where(np.cos(a) > 0, 95, 123) * np.cos(a),
                46 - 0.10 * (12 + 100 * np.cos(a) - 20) + 6 * np.cos(a),
            ]
            * H.scale
            * [1, 1, -1]
            / 1000
            + H.o
        )

        def fur(P):
            P = P.astype(F32)
            d = np.full(len(P), 9.0)
            for i in range(39):
                d = np.minimum(d, cap(P, C[i], C[i + 1], 0.013))
            d = d - 0.017 * (vnoise(P * [120, 120, 90], 95) + 0.5 * vnoise(P * 230, 96) - 0.55)
            q = H.local(P)
            return smax(
                d, np.where(q[:, 2] < 52 - 0.10 * (q[:, 1] - 20), shell(q) * g + 0.007, -0.05), 0.004
            )  # none comes out through the hood

        v, f_ = mesh(fur, C.min(0) - 0.05, C.max(0) + 0.05, 0.0042, it=1)
        v, f_ = chunks(v, f_, 0.05)
        M.add('fur', v, f_, 'hijab', (460, 110, 30), pid=1, B=1.0)
    return M


def build(n, W):
    if n in HEADS[W.name]:
        return face(n, W)
    from hair import HATS, STYLES_F, STYLES_M

    return hairdo(n, W) if n in STYLES_F + STYLES_M else hat(n, W)
