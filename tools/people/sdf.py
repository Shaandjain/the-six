"""Implicit modelling in numpy: distance functions on point arrays, sparse grid evaluation, surface nets, mesh helpers, a small preview renderer.
Axes are the engine's: x = the figure's right, y up, -z forward. Metres."""

import numpy as np

F32 = np.float32


# ---------------------------------------------------------------- primitives: P is (N,3)
def dot(a, b):
    return np.einsum('...i,...i->...', a, b)


def length(a):
    return np.sqrt(dot(a, a))


def norm(a):
    return a / np.maximum(length(a), 1e-12)[..., None]


def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def smax(a, b, k):
    return -smin(-a, -b, k)


def frame(d, up=(0, 0, -1)):
    """rows = (side, up', d) for a unit direction d"""
    d = np.asarray(d, float)
    d = d / np.linalg.norm(d)
    u = np.asarray(up, float)
    s = np.cross(u, d)
    s /= np.linalg.norm(s)
    return np.array([s, np.cross(d, s), d])


def ell(P, c, r, R=None):
    q = P - np.asarray(c, F32)
    if R is not None:
        q = q @ np.asarray(R, F32).T
    r = np.asarray(r, F32)
    k0 = length(q / r)
    k1 = np.maximum(length(q / (r * r)), 1e-9)
    return k0 * (k0 - 1) / k1


def rot(ax, ay, az):
    cx, sx, cy, sy, cz, sz = np.cos(ax), np.sin(ax), np.cos(ay), np.sin(ay), np.cos(az), np.sin(az)
    return (
        np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
        @ np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
        @ np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    )


def seg(P, a, b):
    """parameter 0..1 of the nearest point on ab, vector from it"""
    a = np.asarray(a, F32)
    d = np.asarray(b, F32) - a
    q = P - a
    t = np.clip(q @ d / max(float(d @ d), 1e-12), 0, 1)
    return t, q - t[:, None] * d


def cap(P, a, b, ra, rb=None):
    t, q = seg(P, a, b)
    rb = ra if rb is None else rb
    return length(q) - (ra + (rb - ra) * t)


def box(P, c, h, r=0.0, R=None):
    q = P - np.asarray(c, F32)
    if R is not None:
        q = q @ np.asarray(R, F32).T
    q = np.abs(q) - (np.asarray(h, F32) - r)
    return length(np.maximum(q, 0)) + np.minimum(q.max(1), 0) - r


def curve(xs, ys):
    """monotone-ish cubic through control values, clamped outside; returns a vectorised function"""
    xs = np.asarray(xs, float)
    ys = np.asarray(ys, float)
    o = np.argsort(xs)
    xs, ys = xs[o], ys[o]
    h = np.diff(xs)
    s = (np.diff(ys, axis=0).T / h).T
    m = np.empty_like(ys)
    m[0] = s[0]
    m[-1] = s[-1]
    m[1:-1] = (s[:-1] + s[1:]) * 0.5
    flip = s[:-1] * s[1:] <= 0
    m[1:-1] = np.where(flip, 0, m[1:-1])

    def f(x):
        x = np.clip(np.asarray(x, float), xs[0], xs[-1])
        i = np.clip(np.searchsorted(xs, x, side='right') - 1, 0, len(h) - 1)
        t = (x - xs[i]) / h[i]
        if ys.ndim > 1:
            t = t[..., None]
            H = h[i][..., None]
        else:
            H = h[i]
        t2 = t * t
        t3 = t2 * t
        return (
            (2 * t3 - 3 * t2 + 1) * ys[i]
            + (t3 - 2 * t2 + t) * H * m[i]
            + (-2 * t3 + 3 * t2) * ys[i + 1]
            + (t3 - t2) * H * m[i + 1]
        )

    return f


class Loft:
    """Stack of super-elliptic rings along y: rows (y, half width, front depth, back depth, z centre, exponent)."""

    def __init__(s, rows):
        r = np.array(sorted(rows), float)
        s.y0, s.y1 = r[0, 0], r[-1, 0]
        s.f = curve(r[:, 0], r[:, 1:])

    def __call__(s, P, grow=0.0):
        y = np.clip(P[:, 1], s.y0, s.y1)
        a, bf, bb, zc, n = s.f(y).T.astype(F32)
        a = a + grow
        z = P[:, 2] - zc
        b = np.where(z < 0, bf, bb) + grow
        q = ((np.abs(P[:, 0]) / a) ** n + (np.abs(z) / b) ** n) ** (1 / n)
        g = np.sqrt((P[:, 0] / (a * a)) ** 2 + (z / (b * b)) ** 2) / np.maximum(
            np.sqrt((P[:, 0] / a) ** 2 + (z / b) ** 2), 1e-6
        )
        d = (q - 1) / np.maximum(g, 1e-6)
        dy = P[:, 1] - y
        out = np.maximum(d, 0)
        return np.where(dy == 0, d, np.where(d > 0, np.hypot(out, dy), np.abs(dy)))


class Tube:
    """Limb: polyline axis with radius r(t) plus a directional bulge. ts are fractions of the arc length. Rows (t, side radius, front radius, back radius)."""

    def __init__(s, pts, rows, fwd=(0, 0, -1)):
        s.p = np.asarray(pts, F32)
        L = np.linalg.norm(np.diff(s.p, axis=0), axis=1)
        s.L = L
        s.c = np.concatenate([[0], np.cumsum(L)]) / L.sum()
        r = np.array(sorted(rows), float)
        s.f = curve(r[:, 0], r[:, 1:])
        s.fwd = np.asarray(fwd, F32)
        s.len = float(L.sum())

    def coord(s, P):
        best = None
        for i in range(len(s.L)):
            t, q = seg(P, s.p[i], s.p[i + 1])
            d = length(q)
            if best is None:
                best = d.copy()
                T = s.c[i] + t * (s.c[i + 1] - s.c[i])
                Q = q.copy()
                I = np.zeros(len(P), int)
            else:
                m = d < best
                best[m] = d[m]
                T[m] = (s.c[i] + t * (s.c[i + 1] - s.c[i]))[m]
                Q[m] = q[m]
                I[m] = i
        ax = norm(np.diff(s.p, axis=0))[I]
        fw = norm(s.fwd - dot(ax, s.fwd)[:, None] * ax)
        sd = np.cross(fw, ax)
        return T, best, dot(Q, fw), dot(Q, sd), Q

    def __call__(s, P, grow=0.0):
        T, d, f, sd, _ = s.coord(P)
        rs, rf, rb = s.f(T).T.astype(F32)
        c = f / np.maximum(d, 1e-6)
        w = np.abs(c)
        w = w * w
        r = rs * (1 - w) + np.where(c > 0, rf, rb) * w
        g = grow(T) if callable(grow) else grow
        return d - r - g


# ---------------------------------------------------------------- grids and meshing
def grid(f, lo, hi, h, B=8, slack=2.2, chunk=400_000):
    """Evaluate f only near the surface. Returns the dense array and its origin; far cells hold a signed bound."""
    lo = np.asarray(lo, float)
    n = np.ceil((np.asarray(hi, float) - lo) / h / B).astype(int)
    cc = np.stack(np.meshgrid(*[np.arange(k) for k in n], indexing='ij'), -1).reshape(-1, 3)
    c = (lo + (cc * B + B / 2 - 0.5) * h).astype(F32)
    d = np.concatenate([f(c[i : i + chunk]) for i in range(0, len(c), chunk)])
    D = np.repeat(np.repeat(np.repeat(d.reshape(n), B, 0), B, 1), B, 2).astype(F32)
    act = cc[np.abs(d) < B * h * 0.87 * slack]
    o = np.stack(np.meshgrid(*[np.arange(B)] * 3, indexing='ij'), -1).reshape(-1, 3)
    for i in range(0, len(act), max(1, chunk // B**3)):
        a = act[i : i + max(1, chunk // B**3)]
        ijk = (a[:, None] * B + o).reshape(-1, 3)
        D[ijk[:, 0], ijk[:, 1], ijk[:, 2]] = f((lo + ijk * h).astype(F32))
    return D, lo


def nets(D, lo, h):
    """Naive surface nets: vertices (N,3), quads (M,4) with outward winding."""
    s = D < 0
    t = sum(
        s[a : s.shape[0] - 1 + a, b : s.shape[1] - 1 + b, c : s.shape[2] - 1 + c].astype(np.int8)
        for a in (0, 1)
        for b in (0, 1)
        for c in (0, 1)
    )
    m = (t > 0) & (t < 8)
    idx = np.full(m.shape, -1, np.int32)
    C = np.argwhere(m)
    idx[m] = np.arange(len(C))
    acc = np.zeros((len(C), 3))
    cnt = np.zeros(len(C))
    for ax in range(3):
        for u in (0, 1):
            for v in (0, 1):
                a = np.zeros(3, int)
                o = [k for k in range(3) if k != ax]
                a[o[0]] = u
                a[o[1]] = v
                b = a.copy()
                b[ax] = 1
                A, Bq = C + a, C + b
                da, db = D[A[:, 0], A[:, 1], A[:, 2]], D[Bq[:, 0], Bq[:, 1], Bq[:, 2]]
                x = (da < 0) != (db < 0)
                q = np.where(x, da / np.where(x, da - db, 1), 0)
                p = a.astype(float) * np.ones((len(C), 1))
                p[:, ax] = q
                acc += p * x[:, None]
                cnt += x
    V = lo + (C + acc / cnt[:, None]) * h
    Q = []
    for ax in range(3):
        o = [k for k in range(3) if k != ax]
        sl = [slice(None)] * 3
        sl[ax] = slice(0, -1)
        sh = [slice(None)] * 3
        sh[ax] = slice(1, None)
        a, b = s[tuple(sl)], s[tuple(sh)]
        E = np.argwhere(a != b)
        E = E[(E[:, o[0]] > 0) & (E[:, o[1]] > 0) & (E[:, o[0]] < m.shape[o[0]]) & (E[:, o[1]] < m.shape[o[1]])]

        def at(du, dv):
            e = E.copy()
            e[:, o[0]] -= du
            e[:, o[1]] -= dv
            return idx[e[:, 0], e[:, 1], e[:, 2]]

        q = np.stack([at(1, 1), at(0, 1), at(0, 0), at(1, 0)], 1)
        inside = a[E[:, 0], E[:, 1], E[:, 2]]
        fl = inside if ax != 1 else ~inside
        q[~fl] = q[~fl][:, ::-1]
        Q.append(q)
    return V, np.concatenate(Q)


def project(f, V, it=3, e=5e-4):
    """Newton steps onto the zero level set"""
    V = V.astype(F32)
    for _ in range(it):
        d = f(V)
        g = np.stack([f(V + np.eye(3, dtype=F32)[k] * e) - f(V - np.eye(3, dtype=F32)[k] * e) for k in range(3)], 1) / (
            2 * e
        )
        V = V - (np.clip(d, -0.01, 0.01) / np.maximum(dot(g, g), 0.25))[:, None] * g
    return V


def mesh(f, lo, hi, h, it=2, **k):
    D, o = grid(f, lo, hi, h, **k)
    V, Q = nets(D, o, h)
    return project(f, V, it), Q


def tris(Q):
    return Q if Q.shape[1] == 3 else np.concatenate([Q[:, [0, 1, 2]], Q[:, [0, 2, 3]]])


def normals(V, Q):
    T = tris(Q)
    n = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    N = np.zeros_like(V, float)
    for k in range(3):
        N += np.stack([np.bincount(T[:, k], n[:, c], len(V)) for c in range(3)], 1)
    return norm(N)


def edges(Q):
    e = np.concatenate([Q[:, [i, (i + 1) % Q.shape[1]]] for i in range(Q.shape[1])])
    return np.unique(np.sort(e, 1), axis=0)


def smooth(V, Q, it=4, k=0.5, fixed=None, taubin=True):
    """umbrella smoothing; Taubin pairs keep the volume"""
    import scipy.sparse as sp

    e = edges(Q)
    n = len(V)
    A = sp.coo_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (n, n)).tocsr()
    D = sp.diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1))
    W = D @ A
    V = V.astype(float).copy()
    for i in range(it):
        for s in (k, -k * 1.03) if taubin else (k,):
            d = W @ V - V
            if fixed is not None:
                d[fixed] = 0
            V += s * d
    return V


def compact(V, Q, *attrs):
    """drop unused vertices"""
    u = np.unique(Q)
    m = np.full(len(V), -1)
    m[u] = np.arange(len(u))
    return (V[u], m[Q]) + tuple(a[u] for a in attrs)


def join(parts, quads=False):
    """[(V,Q),...] -> V, triangles (or the quads as they are), part id per vertex"""
    V, Q, I, o = [], [], [], 0
    for i, (v, q) in enumerate(parts):
        V.append(v)
        Q.append((q if quads else tris(q)) + o)
        I.append(np.full(len(v), i))
        o += len(v)
    return np.concatenate(V), np.concatenate(Q), np.concatenate(I)


# ---------------------------------------------------------------- noise
def vnoise(P, seed=0):
    """3D value noise in 0..1, quintic"""
    i = np.floor(P).astype(np.int64)
    f = P - i
    u = f * f * f * (f * (f * 6 - 15) + 10)
    r = np.zeros(len(P))

    def h(a, b, c):
        x = (a * 374761393 + b * 668265263 + c * 2147483647 + seed * 144665) & 0xFFFFFFFF
        x = ((x ^ (x >> 13)) * 1274126177) & 0xFFFFFFFF
        return ((x ^ (x >> 16)) & 0xFFFFFF) / 16777215.0

    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                r += (
                    h(i[:, 0] + a, i[:, 1] + b, i[:, 2] + c)
                    * np.where(a, u[:, 0], 1 - u[:, 0])
                    * np.where(b, u[:, 1], 1 - u[:, 1])
                    * np.where(c, u[:, 2], 1 - u[:, 2])
                )
    return r


def fbm(P, o=3, seed=0):
    a, r, P = 0.5, 0, np.asarray(P, float)
    return sum(a * 0.5**k * vnoise(P * 2.03**k + 17.3 * k, seed + k) for k in range(o)) / (1 - 0.5**o)


# ---------------------------------------------------------------- preview: painter's algorithm, good enough to judge
# shape
def shot(
    V,
    Q,
    yaw=0.0,
    pitch=0.0,
    size=(500, 900),
    span=None,
    center=None,
    color=None,
    light=(-0.5, 0.75, -0.6),
    N=None,
    bg=(0.62, 0.65, 0.68),
    ss=2,
    amb=0.38,
):
    """Orthographic picture. yaw 0 looks at the face (camera in front, at -z). color: (N,3) linear albedo per vertex."""
    T = tris(Q)
    W, H = size[0] * ss, size[1] * ss
    lo, hi = V.min(0), V.max(0)
    c = np.asarray(center if center is not None else (lo + hi) / 2, float)
    span = span or (hi - lo)[1] * 1.06
    k = H / span
    cy, sy, cp, sp_ = np.cos(yaw), np.sin(yaw), np.cos(pitch), np.sin(pitch)
    fw = np.array([sy * cp, -sp_, cy * cp])
    rt = np.array([-cy, 0, sy])
    up = np.cross(fw, rt) * -1.0
    up = up if up[1] > 0 else -up
    q = V - c
    S = np.stack([q @ rt * k + W / 2, H / 2 - q @ up * k, q @ fw], 1)
    N = normals(V, Q) if N is None else N
    col = np.full((len(V), 3), 0.5) if color is None else color
    import cv2

    img = np.tile(np.asarray(bg, np.float32), (H, W, 1)).astype(np.float32)
    L = np.asarray(light, float)
    L /= np.linalg.norm(L)
    tn = norm(N[T].mean(1))
    al = col[T].mean(1)
    lit = al * (
        np.clip(tn @ L, 0, 1)[:, None] * np.array([1.0, 0.96, 0.9]) * 1.15
        + (0.5 + 0.5 * tn[:, 1])[:, None] * np.array([0.8, 0.9, 1.05]) * amb
    )
    e1, e2 = (S[T[:, k], :2] - S[T[:, 0], :2] for k in (1, 2))
    face = e1[:, 0] * e2[:, 1] < e1[:, 1] * e2[:, 0]
    vis = np.where(face)[0]
    vis = vis[np.argsort(-S[T[vis], 2].mean(1))]
    P = np.round(S[T[vis], :2] * 16).astype(np.int32)
    C = lit[vis].tolist()
    for p, c in zip(P, C):
        cv2.fillConvexPoly(img, p, c, cv2.LINE_8, 4)
    img = img.reshape(size[1], ss, size[0], ss, 3).mean((1, 3))
    return (np.clip(img, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)


def save(path, *imgs):
    from PIL import Image

    h = max(i.shape[0] for i in imgs)
    Image.fromarray(np.concatenate([np.pad(i, ((0, h - i.shape[0]), (0, 0), (0, 0))) for i in imgs], 1)).save(path)
