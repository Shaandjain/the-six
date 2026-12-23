"""Shared by the office towers of group A: skins with a whole number of panes per face, real mullions near the camera, simple roofs."""

from common import *


def skin(b, path, y0, y1, f, pane=None, closed=True, inset=0.0, v0=0.0):
    """Vertical faces along a plan path, left to right seen from outside. The panes of a gridded finish are stretched a little so that every face holds a whole number of them. y0/y1: numbers or one value per face. v0 = height at which the grid starts: set it to the floor of a hall (room=3)."""
    Q = ring(path) if closed else A3(path)
    n = len(Q) if closed else len(Q) - 1
    A = Q[:n]
    B = np.roll(Q, -1, 0)[:n] if closed else Q[1:]
    d = B - A
    L = np.hypot(*d.T)
    k = L > 0.02
    A, B, d, L = A[k], B[k], d[k], L[k]
    n = len(L)
    N2 = np.c_[-d[:, 1], d[:, 0]] / L[:, None]
    Y0, Y1 = (np.broadcast_to(y, len(k)).astype(float)[k] for y in (y0, y1))
    pane = pane or (f.st.get('grid') or (0, 0))[0]
    U = np.maximum(1, np.round(L / pane)) * pane if pane else L
    A, B = A - N2 * inset, B - N2 * inset
    P = np.stack(
        [
            np.c_[A[:, 0], Y0, A[:, 1]],
            np.c_[B[:, 0], Y0, B[:, 1]],
            np.c_[B[:, 0], Y1, B[:, 1]],
            np.c_[A[:, 0], Y1, A[:, 1]],
        ],
        1,
    )
    UV = np.stack([np.c_[0 * L, Y0 - v0], np.c_[U, Y0 - v0], np.c_[U, Y1 - v0], np.c_[0 * L, Y1 - v0]], 1)
    o = np.arange(n)[:, None] * 4
    b.emit(
        P.reshape(-1, 3),
        np.repeat(np.c_[N2[:, 0], 0 * L, N2[:, 1]], 4, 0),
        UV.reshape(-1, 2),
        np.concatenate([o + [0, 1, 2], o + [0, 2, 3]]),
        f,
    )


def glow(glass, seen, nits, k=0.65):
    """Lamp style for rooms behind strongly tinted glass. The shader dyes the light of a room with the square root of the tint; this takes the share k of the full tint out (k = .5: the light looks exactly like `seen`), at the same brightness."""
    g, w, Y = lin(glass), lin(seen), A3([0.2126, 0.7152, 0.0722])
    once = np.sqrt(g)
    once = once * (g @ Y) / (once @ Y)
    t = w / (g / (g @ Y)) ** k
    t = t / t.max()
    return dict(lamp=tuple(t), lamp_nits=float(nits * (w * once @ Y) / (t * once @ Y)))


def fins(b, p0, p1, y0, y1, pitch, w, d, f, n=None, ends=True, back=0.0):
    """Upright mullions standing d in front of a wall, evenly spaced close to `pitch`. back = how far they reach behind the wall line."""
    p0, p1 = A3(p0), A3(p1)
    L = np.hypot(*(p1 - p0))
    n = n or max(1, round(L / pitch))
    t = (p1 - p0) / L
    yaw = deg(math.atan2(-t[1], t[0]))
    m = b.capture(lambda: b.box((-w / 2, y0, -back), (w / 2, y1, d), f, faces='xXZ'))
    for i in range(0 if ends else 1, n + 1 if ends else n):
        q = p0 + t * L * i / n
        b.paste(m, q[0], 0, q[1], yaw=yaw)
    return L / n


def rails(b, p0, p1, ys, h, d, f, back=0.0):
    """Horizontal bands standing in front of a wall: centre heights ys, height h, depth d."""
    p0, p1 = A3(p0), A3(p1)
    L = np.hypot(*(p1 - p0))
    t = (p1 - p0) / L
    yaw = deg(math.atan2(-t[1], t[0]))
    m = b.capture(lambda: b.box((0, -h / 2, -back), (L, h / 2, d), f, faces='yYZ'))
    for y in ys:
        b.paste(m, p0[0], y, p0[1], yaw=yaw)


def sides(poly):
    """Faces of a footprint as (p0, p1), left to right seen from outside."""
    R = ring(poly)
    return [(tuple(R[i]), tuple(R[(i + 1) % len(R)])) for i in range(len(R))]


def lattice(b, x, z, y0, y1, w0, w1, fs, step=3.0, band=2, r=0.07, lod=0):
    """Square lattice mast, w0 wide at the foot and w1 at the top. fs = finishes that alternate every `band` panels (red and white). From far away a slim closed shaft of the same tone is enough."""
    n = max(1, round((y1 - y0) / step))
    W = lambda i: (w0 + (w1 - w0) * i / n) / 2
    Y = lambda i: y0 + (y1 - y0) * i / n
    C = ((-1, -1), (1, -1), (1, 1), (-1, 1))
    if lod:
        for i in range(0, n, band):
            j = min(i + band, n)
            b.lathe([(W(i) * 0.8, Y(i)), (W(j) * 0.8, Y(j))], fs[(i // band) % len(fs)], 4, cx=x, cz=z)
        return
    for i in range(n):
        f = fs[(i // band) % len(fs)]
        P = lambda k, j: (x + C[k % 4][0] * W(j), Y(j), z + C[k % 4][1] * W(j))
        for k in range(4):
            b.tube([P(k, i), P(k, i + 1)], r, f, seg=4)
            b.tube([P(k, i + 1), P(k + 1, i + 1)], r * 0.6, f, seg=3)
            b.tube([P(k + i % 2, i), P(k + 1 - i % 2, i + 1)], r * 0.6, f, seg=3)


_LEAF = [
    (0, 2000),
    (332, 1348),
    (423, 1321),
    (750, 1510),
    (546, 458),
    (657, 401),
    (1080, 855),
    (1185, 608),
    (1258, 570),
    (1800, 685),
    (1614, 113),
    (1648, 34),
    (1860, -65),
    (919, -827),
    (899, -900),
    (1015, -1220),
    (156, -1069),
    (45, -1167),
    (90, -2030),
]


def flag(b, x, y, z, yaw=0.0, h=1.4, pole=None, lod=0, colors=None):
    """Cloth of a flag blowing along local +x, y = its upper edge. The flag of Canada, or horizontal bands of the given colours. pole = finish: draws a mast from the ground up to it."""
    if pole:
        g = ground_y(x, z)
        b.lathe(
            [(0.09, g), (0.045, y + 0.2), (0.09, y + 0.24), (0.09, y + 0.36), (0, y + 0.42)],
            pole,
            8 if lod == 0 else 4,
            cx=x,
            cz=z,
        )
    if lod:
        return
    cloth = lambda c: fin('stucco', c, detail=0.15, streaks=0.0, grime=0.0, rough=0.8, macro=0.0)
    red, white = cloth('#c4122a'), cloth('#dcdad4')
    w = 2 * h

    def flat():
        strip = lambda u0, u1, v0, v1, f, n: b.patch(
            [[(u, v, 0) for u in np.linspace(u0, u1, n + 1)] for v in (v0, v1)], f
        )
        if colors:
            [strip(0, w, -h * (i + 1) / len(colors), -h * i / len(colors), cloth(c), 14) for i, c in enumerate(colors)]
            return
        strip(0, w / 4, -h, 0, red, 4)
        strip(w / 4, w * 0.75, -h, 0, white, 8)
        strip(w * 0.75, w, -h, 0, red, 4)
        q = A3(_LEAF + [(-a, c) for a, c in _LEAF[:0:-1]]) * h / 4800 + (w / 2, -h / 2)
        b.emit(np.c_[q, np.full(len(q), 0.012)], np.tile((0, 0, 1), (len(q), 1)), q, tri2d([q]), red)

    P, N, UV, T, F, K = b.capture(flat)
    s = P[:, 0] / w
    k = 5.2
    wave = lambda s, v: 0.09 * w * s**0.7 * np.sin(k * s * 1.6 + v * 0.5)
    d = (wave(s + 0.01, P[:, 1]) - wave(np.maximum(s - 0.01, 0), P[:, 1])) / (0.02 * w)
    Q = np.c_[P[:, 0] * 0.96, P[:, 1] - 0.07 * w * s**1.5, P[:, 2] + wave(s, P[:, 1])]
    n = unit(np.c_[-d, 0 * d, 1 + 0 * d])
    b.paste([Q, n, UV, T, F, K], x, y, z, yaw=yaw)
    Q = Q - (0, 0, 2) * P[:, 2:]
    b.paste([Q, -n, UV, T[:, ::-1], F, K], x, y, z, yaw=yaw)


def flat_roof(b, poly, y, f, wall, h=1.0, t=0.35, cop=None):
    """Roof surface h below the top edge y, with the inner side of the parapet and its coping."""
    R = ring(poly)
    I = offset(R, -t)
    b.cap(Polygon(R, [I]), y, cop or wall)
    b.cap(Polygon(I), y - h, f)
    G = np.r_[I, I[:1]][::-1]
    b.patch(np.stack([np.c_[G[:, 0], np.full(len(G), v), G[:, 1]] for v in (y - h, y)]), wall, crease=10)
