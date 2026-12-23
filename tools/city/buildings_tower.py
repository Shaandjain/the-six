"""City Planning models (thousands of mullions, slabs and fins, unreliable winding, missing glass) -> clean stacked prisms.

The solid is recovered on a raster aligned to the building's own axis, one plan mask per height interval, from three independent signs:
  U  something horizontal lies above the cell             (upper bound: never build where nothing is overhead)
  P  the number of horizontal faces above is odd          (inside a closed solid)
  R  a flood fill from outside, stopped by the walls cut at that height, reaches the cell
A cell is open only when it is reached AND the count is even: a missing glass wall alone does not hollow a building, a canopy or a cornice
does not grow down to the pavement. Runs of solid thinner than MIN_RUN are slabs (balconies, canopies, cornices) and are returned apart.
Masks give the topology; the outlines are then refitted to the real wall planes, so walls stay straight and line up between storeys."""

import cv2, numpy as np, shapely
from shapely.geometry import Polygon, MultiPolygon

MIN_RUN = 1.7  # m, solid runs thinner than this are slabs, not storeys


def newell(v, st):
    """Vector area of every face (polygon soup v, starts st)."""
    n = np.diff(st)
    nx = np.arange(len(v)) + 1
    nx[st[1:] - 1] = st[:-1]
    o = np.repeat(v[st[:-1]], n, 0)
    return np.add.reduceat(np.cross(v - o, v[nx] - o), st[:-1], axis=0) / 2


def main_axis(d, w):
    """Dominant direction (rad, modulo 90 deg) of 2D vectors d with weights w."""
    if not len(d):
        return 0.0
    a = np.arctan2(d[:, 1], d[:, 0]) % (np.pi / 2)
    h = np.bincount((a / (np.pi / 2) * 180).astype(int) % 180, w, 180)
    h = h + np.roll(h, 1) + np.roll(h, -1)
    c = (h.argmax() + 0.5) * np.pi / 360
    k = np.abs((a - c + np.pi / 4) % (np.pi / 2) - np.pi / 4) < np.radians(1.5)
    z = (w[k] * np.exp(4j * a[k])).sum()
    r = np.angle(z) / 4 % (np.pi / 2)
    return r - np.pi / 2 if r > np.pi / 4 else r


class Soup:
    """Faces of one building in its own axis frame: p along the main axis, q across, y up (metres above grade)."""

    def __init__(s, v, st, grade):
        v = np.asarray(v, np.float64)
        N = newell(v, st)
        A = np.linalg.norm(N, axis=1)
        k = A > 1e-3
        if not k.all():
            n = np.diff(st)
            keep = np.repeat(k, n)
            v = v[keep]
            st = np.r_[0, np.cumsum(n[k])]
            N, A = N[k], A[k]
        s.A, ny = A, np.abs(N[:, 1]) / A
        s.flat, s.wall = ny > 0.97, ny < 0.17
        s.ny = ny
        w = s.wall
        h = np.stack([-N[w, 2], N[w, 0]], 1)
        s.th = main_axis(h, A[w])
        c, sn = np.cos(s.th), np.sin(s.th)
        s.o = v[:, [0, 2]].mean(0)
        x, z = v[:, 0] - s.o[0], v[:, 2] - s.o[1]
        s.pq = np.stack([x * c + z * sn, -x * sn + z * c], 1)
        s.y = v[:, 1] - grade
        s.st = st
        s.n = np.diff(st)
        s.N = np.stack([N[:, 0] * c + N[:, 2] * sn, N[:, 1], -N[:, 0] * sn + N[:, 2] * c], 1) / A[:, None]
        s.y0, s.y1 = np.minimum.reduceat(s.y, st[:-1]), np.maximum.reduceat(s.y, st[:-1])
        s.yc = np.add.reduceat(s.y, st[:-1]) / s.n

    def world(s, g):
        c, sn = np.cos(s.th), np.sin(s.th)
        return shapely.transform(
            g, lambda a: np.stack([a[:, 0] * c - a[:, 1] * sn + s.o[0], a[:, 0] * sn + a[:, 1] * c + s.o[1]], 1)
        )

    def face(s, i):
        return s.pq[s.st[i] : s.st[i + 1]]


def levels_of(S, top):
    """Heights where a meaningful amount of horizontal surface sits, merged within 12 cm."""
    f = np.flatnonzero(S.flat & (S.yc > -0.6))
    y, a = S.yc[f], S.A[f]
    o = np.argsort(y)
    y, a = y[o], a[o]
    L, i = [], 0
    while i < len(y):
        j = np.searchsorted(y, y[i] + 0.12, 'right')
        L.append([(y[i:j] * a[i:j]).sum() / a[i:j].sum(), a[i:j].sum()])
        i = j
    L = np.array(L).reshape(-1, 2)
    big = L[:, 1].max() if len(L) else 1
    L = L[(L[:, 1] > min(3.0, 0.004 * big))][:, 0]
    L = np.unique(np.r_[0.0, L[(L > 0.2)], top])
    out = [L[0]]
    for y in L[1:]:
        while y - out[-1] > 7.5:
            out.append(out[-1] + 5.0)  # long plain shafts still get a sample every few metres
        if y - out[-1] > 0.1:
            out.append(y)
    return np.array(out)


def cut(S, h):
    """Segments where the plane y = h crosses the non-horizontal faces: [n,2,2]."""
    f = np.flatnonzero(~S.flat & (S.y0 < h) & (S.y1 > h))
    if not len(f):
        return np.zeros((0, 2, 2))
    n = S.n[f]
    o = np.repeat(np.arange(len(f)), n)
    i = np.arange(n.sum()) - np.repeat(np.cumsum(n) - n, n)
    a = S.st[f][o] + i
    b = S.st[f][o] + (i + 1) % n[o]
    ya, yb = S.y[a] - h, S.y[b] - h
    k = (ya > 0) != (yb > 0)
    a, b, o, t = a[k], b[k], o[k], (ya[k] / (ya[k] - yb[k]))[:, None]
    p = S.pq[a] * (1 - t) + S.pq[b] * t
    d = S.N[f][:, [2, 0]] * [1, -1]
    s = (p * d[o]).sum(1)
    r = np.lexsort((s, o))
    p = p[r]
    return p[: len(p) // 2 * 2].reshape(-1, 2, 2)


def volumes(S, top, res=None):
    """Solid masks per height interval. -> levels [J+1], masks uint8 [J,H,W], origin, res"""
    k = np.repeat(S.y1 > 0.3, S.n)
    mn, mx = S.pq[k].min(0) - 1.5, S.pq[k].max(0) + 1.5
    ext = (mx - mn).max()
    r = res or (0.2 if ext < 110 else 0.25 if ext < 170 else 0.4 if ext < 320 else 0.6)
    W, H = np.ceil((mx - mn) / r).astype(int)
    L = levels_of(S, top)
    J = len(L) - 1
    M = np.zeros((J, H, W), np.uint8)
    px = lambda q: np.round((q - mn) / r * 16 - 8).astype(np.int32)
    par, any_ = np.zeros((H, W), np.uint8), np.zeros((H, W), np.uint8)
    f = np.flatnonzero((S.ny > 0.17) & (S.y1 > 0))
    f = f[np.argsort(-S.y0[f])]
    i = 0
    tmp = np.zeros((H, W), np.uint8)

    def stamp(j, h=None):
        q = S.face(j)
        P = px(q)
        x0, z0 = np.maximum(P.min(0) // 16 - 1, 0)
        x1, z1 = np.minimum(P.max(0) // 16 + 3, [W, H])
        t = tmp[z0:z1, x0:x1]
        t[:] = 0
        if t.size == 0:
            return None
        cv2.fillPoly(t, [P - [x0 * 16, z0 * 16]], 1, shift=4)
        if h is not None:  # sloped face crossing the plane: only the part above counts
            n = S.N[j]
            c = q.mean(0)
            yc = S.yc[j]
            zz, xx = np.mgrid[z0:z1, x0:x1]
            Y = yc - (n[0] * (mn[0] + (xx + 0.5) * r - c[0]) + n[2] * (mn[1] + (zz + 0.5) * r - c[1])) / n[1]
            t = t & (Y > h)
        return (slice(z0, z1), slice(x0, x1)), t

    for j in range(J - 1, -1, -1):
        h = (L[j] + L[j + 1]) / 2
        while i < len(f) and S.y0[f[i]] >= h:
            g = stamp(f[i])
            i += 1
            if g:
                par[g[0]] ^= g[1]
                any_[g[0]] |= g[1]
        P, U = par, any_
        part = [x for x in f[i:] if S.y1[x] > h and not S.flat[x]] if (S.y1[f[i:]] > h).any() else []
        if part:
            P, U = par.copy(), any_.copy()
            for x in part:
                g = stamp(x, h)
                if g:
                    P[g[0]] ^= g[1]
                    U[g[0]] |= g[1]
        wall = np.zeros((H + 2, W + 2), np.uint8)
        seg = cut(S, h)
        if len(seg):
            cv2.polylines(wall[1:-1, 1:-1], list(px(seg)), False, 1, 1, shift=4)
        cv2.floodFill(np.zeros((H, W), np.uint8), wall, (0, 0), 0, flags=4 | cv2.FLOODFILL_MASK_ONLY | (2 << 8))
        reach = wall[1:-1, 1:-1] == 2
        M[j] = (U > 0) & ~(reach & (P == 0))
    return L, M, mn, r


def split_runs(L, M, min_run=MIN_RUN):
    """Separate storeys from slabs: vertical runs of solid shorter than min_run become slabs. Gaps under .5 m inside a run are closed first."""
    dz = np.diff(L).astype(np.float32)
    J = len(dz)
    core = M.copy()
    up = np.zeros(M.shape, np.float32)
    g = np.zeros(M.shape[1:], np.float32)
    for j in range(J):
        g = np.where(M[j] > 0, 0, g + dz[j])
        up[j] = g
    g[:] = 0
    for j in range(J - 1, -1, -1):
        full = np.where(M[j] > 0, 0, np.maximum(up[j], g))
        g = full
        core[j] |= ((full > 0) & (full < 0.5) & (j > 0)).astype(np.uint8)
    g[:] = 0
    for j in range(J):
        g = np.where(core[j] > 0, g + dz[j], 0)
        up[j] = g
    g[:] = 0
    for j in range(J - 1, -1, -1):
        full = np.where(core[j] > 0, np.maximum(up[j], g), 0)
        g = full
        core[j] &= full >= min_run
    return core, M & (1 - core)


def smooth(m, r, rad=0.5):
    k = max(1, round(rad / r))
    K = np.ones((2 * k + 1, 2 * k + 1), np.uint8)
    m = cv2.copyMakeBorder(m, k + 1, k + 1, k + 1, k + 1, cv2.BORDER_CONSTANT, value=0)
    m = cv2.morphologyEx(cv2.morphologyEx(m, cv2.MORPH_CLOSE, K), cv2.MORPH_OPEN, K)
    return m[k + 1 : -k - 1, k + 1 : -k - 1]


def zones_of(L, core, r, tol=0.012):
    """Merge intervals with (nearly) the same plan. -> [[j0, j1, mask]] bottom to top"""
    dz = np.diff(L)
    a = r * r
    Z = []
    for j in range(len(dz)):
        m = core[j]
        A = m.sum() * a
        if A < 4:
            if Z and Z[-1][2] is not None:
                Z.append([j, j + 1, None, None])
            continue
        if Z and Z[-1][2] is not None:
            z = Z[-1]
            ref = z[3] * 2 > z[4]
            if (ref != (m > 0)).sum() * a < max(5.0, tol * max(A, ref.sum() * a)):
                z[1] = j + 1
                z[3] += m * dz[j]
                z[4] += dz[j]
                continue
        Z.append([j, j + 1, m, m * dz[j].astype(np.float32), dz[j]])
    return [(z[0], z[1], (z[3] * 2 > z[4]).astype(np.uint8)) for z in Z if z[2] is not None]


# ---- masks -> outlines on the real wall planes
def mask_polys(m, mn, r):
    """Exact pixel-edge polygons of a mask, simplified to the staircase tolerance."""
    if not m.any():
        return []
    e = np.diff(np.pad(m.astype(np.int8), ((0, 0), (1, 1))), axis=1)
    y, a = np.nonzero(e == 1)
    _, b = np.nonzero(e == -1)
    u = shapely.union_all(shapely.box(a, y, b, y + 1))
    out = []
    for p in getattr(u, 'geoms', [u]):
        p = shapely.transform(p.simplify(1.15), lambda q: q * r + mn)
        if p.geom_type == 'Polygon' and p.is_valid and p.area > 0:
            out.append(p)
    return out


class Planes:
    """Building-wide table of wall planes (normal angle, offset). Every outline edge is matched to one, so storeys share exact lines."""

    def __init__(s, S):
        s.S = S
        f = np.flatnonzero(S.wall & (S.A > 0.05))
        n = S.N[f][:, [0, 2]]
        n /= np.maximum(np.hypot(*n.T), 1e-9)[:, None]
        s.n = n
        s.c0 = np.add.reduceat(S.pq, S.st[:-1])[f] / S.n[f][:, None]
        s.c = (n * s.c0).sum(1)
        t = np.stack([-n[:, 1], n[:, 0]], 1)
        rep = np.repeat(np.arange(len(S.n)), S.n)
        inv = np.full(len(S.n), -1)
        inv[f] = np.arange(len(f))
        g = inv[rep]
        k = g >= 0
        q = (S.pq[k] * t[g[k]]).sum(1)
        s.t = t
        s.a, s.b = np.full(len(f), 1e9), np.full(len(f), -1e9)
        np.minimum.at(s.a, g[k], q)
        np.maximum.at(s.b, g[k], q)
        s.y0, s.y1 = S.y0[f], S.y1[f]
        s.lines = []

    def match(s, A, B, y0, y1):
        """Best plane for outline edge A->B in heights y0..y1: (unit normal, offset)"""
        d = B - A
        L = np.hypot(*d)
        d = d / L
        n = np.array([d[1], -d[0]])
        M = (A + B) / 2
        lim = np.sin(np.radians(5 if L > 2 else 12))
        k = np.flatnonzero((np.abs(s.n @ d) < lim) & (np.abs(s.n @ M - s.c) < 0.5) & (s.y0 < y1) & (s.y1 > y0))
        base = (n, float(n @ M))
        if len(k):
            ta, tb = s.t[k] @ A, s.t[k] @ B
            ov = np.minimum(s.b[k], np.maximum(ta, tb)) - np.maximum(s.a[k], np.minimum(ta, tb))
            q = ov > 0.05
            k, ov = k[q], ov[q]
        if len(k):
            sg = np.where(s.n[k] @ n > 0, 1.0, -1.0)
            nn = s.n[k] * sg[:, None]
            off = s.c[k] * sg - nn @ M
            w = ov * np.minimum(np.minimum(s.y1[k], y1) - np.maximum(s.y0[k], y0), 12.0)
            b = np.round((off + 0.6) / 0.05).astype(int)
            h = np.bincount(b, w, 26)
            h2 = h.copy()
            h2[1:] += h[:-1] * 0.6
            h2[:-1] += h[1:] * 0.6
            q = np.abs(b - h2.argmax()) <= 1
            if w[q].sum() > 0.15 * L * min(y1 - y0, 3.0):
                m = (nn[q] * w[q][:, None]).sum(0)
                m /= np.hypot(*m)
                base = (m, float((m * M).sum() + (off[q] * w[q]).sum() / w[q].sum()))
        n, c = base
        ax = np.abs(n).argmax()
        if np.abs(n[1 - ax]) < 0.03:
            n = np.where(np.arange(2) == ax, np.sign(n[ax]), 0.0)
            c = float(n @ (M + (c - base[0] @ M) * base[0]))  # within 1.7 deg of the building axis: exactly on it
        for i, (m, e, w) in enumerate(s.lines):  # reuse a known plane
            g = 1 if m @ n > 0 else -1
            if abs(m[0] * n[1] - m[1] * n[0]) < 0.012 and abs(g * (m @ M) - g * e - (n @ M - c)) < 0.22:
                s.lines[i][2] += L
                return m * g, e * g
        s.lines.append([n, c, L])
        return n, c


def fit_ring(P, q, y0, y1):
    """Snap a ring (n,2) to wall planes and rebuild its corners as plane intersections."""
    q = q[np.hypot(*(np.roll(q, -1, 0) - q).T) > 1e-3]
    if len(q) < 3:
        return q
    for _ in range(3):  # drop pixel-size edges first
        L = np.hypot(*(np.roll(q, -1, 0) - q).T)
        if len(q) <= 4 or L.min() > 0.45:
            break
        i = L.argmin()
        j = (i + 1) % len(q)
        a, b, c, d = q[i - 1], q[i], q[j], q[(j + 1) % len(q)]
        u, v = b - a, d - c
        D = u[0] * v[1] - u[1] * v[0]
        x = (
            b + u * (((c - b)[0] * v[1] - (c - b)[1] * v[0]) / D)
            if abs(D) > 0.25 * np.hypot(*u) * np.hypot(*v)
            else (b + c) / 2
        )
        q = q.copy()
        q[i] = x if np.hypot(*(x - b)) < 1.2 else (b + c) / 2
        q = np.delete(q, j, 0)
    n = len(q)
    E = [P.match(q[i], q[(i + 1) % n], y0, y1) for i in range(n)]
    out = []
    for i in range(n):
        (n0, c0), (n1, c1), v = E[i - 1], E[i], q[i]
        D = n0[0] * n1[1] - n0[1] * n1[0]
        if abs(D) > 0.17:
            x = np.array([c0 * n1[1] - c1 * n0[1], n0[0] * c1 - n1[0] * c0]) / D
            if np.hypot(*(x - v)) < 1.3:
                out.append(x)
                continue
        a, b = v - n0 * (n0 @ v - c0), v - n1 * (n1 @ v - c1)
        out += [a] if np.hypot(*(a - b)) < 0.12 else [a, b]
    return np.array(out)


def tidy(p, min_len=0.3, min_area=4.0):
    """Drop collinear and tiny vertices, keep valid polygons only."""

    def ring(q):
        q = np.asarray(q)
        while len(q) > 3:
            a, c = np.roll(q, 1, 0), np.roll(q, -1, 0)
            e = np.hypot(*(c - q).T)
            h = np.abs(
                (q[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (q[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
            ) / np.maximum(np.hypot(*(c - a).T), 1e-9)
            i = h.argmin()
            if h[i] < 0.03 or (e.min() < min_len and h[i] < min_len * 0.75):
                q = np.delete(q, i, 0)
            else:
                break
        return q

    out = []
    for g in getattr(p, 'geoms', [p]):
        if g.geom_type != 'Polygon' or g.area < min_area:
            continue
        e = ring(g.exterior.coords[:-1])
        hs = [ring(h.coords[:-1]) for h in g.interiors if Polygon(h).area > 5.0]
        if len(e) < 3:
            continue
        g = shapely.make_valid(Polygon(e, [h for h in hs if len(h) > 2]))
        out += [x for x in getattr(g, 'geoms', [g]) if x.geom_type == 'Polygon' and x.area > min_area]
    return out


def outline(P, m, mn, r, y0, y1, min_area=4.0):
    """mask -> list of polygons in the local frame"""
    out = []
    for p in mask_polys(m, mn, r):
        if p.area < min_area:
            continue
        e = fit_ring(P, np.array(p.exterior.coords)[:-1], y0, y1)
        hs = [fit_ring(P, np.array(h.coords)[:-1], y0, y1) for h in p.interiors if Polygon(h).area > 6.0]
        g = shapely.make_valid(Polygon(e, [h for h in hs if len(h) > 2])) if len(e) > 2 else Polygon()
        if abs(g.area - p.area) > max(6.0, 0.08 * p.area):
            g = p  # the fit went wrong: keep the plain outline
        out += tidy(g, min_area=min_area)
    return out


# ---- whole building
MIT = dict(join_style='mitre', mitre_limit=2.0)


def polygons(g):
    return [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon' and p.area > 1e-3]


def area(g):
    return MultiPolygon(polygons(g))  # overlays leave stray lines and points: areas only


def thin(D, w=0.42):
    """The parts of an area that are narrower than w."""
    D = area(D)
    return area(D.difference(D.buffer(-w / 2, **MIT).buffer(w / 2 + 0.004, **MIT)))


def snap(Z, tol=0.36, short=0.8):
    """Edges of all storeys that run within `tol` of each other move onto one line, the one that carries the most wall."""
    E = [
        (k, j, h, i)
        for k, z in enumerate(Z)
        for j, p in enumerate(z[2])
        for h, q in enumerate([p.exterior, *p.interiors])
        for i in range(len(q.coords) - 1)
    ]
    R = {
        (k, j, h): np.array(q.coords)[:-1]
        for k, z in enumerate(Z)
        for j, p in enumerate(z[2])
        for h, q in enumerate([p.exterior, *p.interiors])
    }
    A = np.array([R[e[:3]][e[3]] for e in E])
    B = np.array([R[e[:3]][(e[3] + 1) % len(R[e[:3]])] for e in E])
    d = B - A
    L = np.hypot(*d.T)
    d /= np.maximum(L, 1e-9)[:, None]
    n = np.c_[d[:, 1], -d[:, 0]]
    c = (n * A).sum(1)
    w = L * np.sqrt([Z[e[0]][1] - Z[e[0]][0] for e in E])
    lines = np.zeros((0, 3))
    for i in np.argsort(-w):
        if L[i] < short:
            continue
        if len(lines):
            g = np.sign(lines[:, :2] @ n[i])
            m = lines[:, :2] * g[:, None]
            mid = (A[i] + B[i]) / 2
            off = np.abs(m @ mid - lines[:, 2] * g)
            k = np.flatnonzero((np.abs(m[:, 0] * n[i, 1] - m[:, 1] * n[i, 0]) < min(0.02, 0.3 / L[i])) & (off < tol))
            if len(k):
                k = k[off[k].argmin()]
                n[i], c[i] = m[k], lines[k, 2] * g[k]
                continue
        lines = np.vstack([lines, [*n[i], c[i]]])
    new, q0 = {}, 0
    for key, q in R.items():
        m = len(q)
        N, C, out = n[q0 : q0 + m], c[q0 : q0 + m], []
        q0 += m
        for i in range(m):
            (a, b), D = (N[i - 1], N[i]), N[i - 1, 0] * N[i, 1] - N[i - 1, 1] * N[i, 0]
            x = np.array([C[i - 1] * b[1] - C[i] * a[1], a[0] * C[i] - b[0] * C[i - 1]]) / D if abs(D) > 0.17 else None
            if x is not None and np.hypot(*(x - q[i])) < 3 * tol:
                out.append(x)
            else:
                u, v = q[i] - a * (a @ q[i] - C[i - 1]), q[i] - b * (b @ q[i] - C[i])
                out += [u] if np.hypot(*(u - v)) < 0.1 else [u, v]
        new[key] = np.array(out)
    res = []
    for k, z in enumerate(Z):
        ps = []
        for j, p in enumerate(z[2]):
            g = shapely.make_valid(
                Polygon(new[k, j, 0], [new[k, j, h + 1] for h in range(len(p.interiors)) if len(new[k, j, h + 1]) > 2])
            )
            ps += tidy(g) if abs(g.area - p.area) < max(5.0, tol * p.length) else [p]
        res.append((z[0], z[1], ps))
    return res


def align(Z, w=0.42, min_len=0.3):
    """Storeys that differ by a sliver share one outline: start from the zone with the most wall, walk up and down, and hand each neighbour the strips it nearly shares."""
    U = [shapely.union_all(p) for _, _, p in Z]
    if len(U) < 2:
        return [(a, b, p) for a, b, p in Z]
    k0 = int(np.argmax([(b - a) * u.length for (a, b, _), u in zip(Z, U)]))
    for order, step in ((range(k0 + 1, len(U)), -1), (range(k0 - 1, -1, -1), 1)):
        for k in order:
            a, b = U[k], U[k + step]
            g = area(
                shapely.union_all([a.difference(thin(a.difference(b), w)), thin(b.difference(a), w)], grid_size=0.001)
            )
            d = g.symmetric_difference(a).area
            if d < 0.25 * a.area:
                U[k] = g
    return [
        (z[0], z[1], [q for p in polygons(shapely.make_valid(u).buffer(0)) for q in tidy(p, min_len)])
        for z, u in zip(Z, U)
    ]


def plain(p, w=0.35):
    """Outline without the steps under w between two stretches of wall that run on in the same direction: the wall goes through the middle of the step. -> polygons"""

    def ring(r):
        q = np.array(r.coords)[:-1]
        while len(q) > 4:
            e = np.roll(q, -1, 0) - q
            L = np.hypot(*e.T)
            d = e / np.maximum(L, 1e-9)[:, None]
            k = np.flatnonzero((L < w) & ((np.roll(d, 1, 0) * np.roll(d, -1, 0)).sum(1) > 0.98))
            if not len(k):
                break
            i = k[L[k].argmin()]
            j = (i + 1) % len(q)
            q[i] = (q[i] + q[j]) / 2
            q = np.delete(q, j, 0)
        return q

    g = shapely.make_valid(Polygon(ring(p.exterior), [ring(h) for h in p.interiors]))
    return polygons(g) if abs(g.area - p.area) < w * p.length / 2 else [p]


def ledges(Z, h=1.3):
    """Zones thinner than a storey join the neighbour they resemble; the top one may stay (roof edge)."""
    Z = [list(z) for z in Z]
    k = 1
    while 0 < k < len(Z) - 1:
        y0, y1, p = Z[k]
        if y1 - y0 < h:
            u = shapely.union_all(p)
            d = [u.symmetric_difference(shapely.union_all(Z[j][2])).area for j in (k - 1, k + 1)]
            if d[0] <= d[1]:
                Z[k - 1][1] = y1
            else:
                Z[k + 1][0] = y0
            del Z[k]
        else:
            k += 1
    return [tuple(z) for z in Z]


def caps(S, P, mn, r, shape):
    """Sloped roofs (pyramids, hips, vaults, domes) as (outline, base height, planes, footprint mask). A cap is used when the lowest of its planes reproduces the model."""
    H, W = shape
    f = np.flatnonzero((S.ny > 0.17) & (S.y1 > 2.5))
    f = f[np.argsort(S.yc[f])]
    top = np.zeros((H, W), np.int32)
    px = lambda q: np.round((q - mn) / r * 16 - 8).astype(np.int32)
    for i in f:
        cv2.fillPoly(top, [px(S.face(i))], int(i) + 1, shift=4)
    ny = np.r_[1.0, S.ny]
    sl = ((ny[top] < 0.985) & (top > 0)).astype(np.uint8)
    k = max(1, round(0.4 / r))
    sl = cv2.morphologyEx(sl, cv2.MORPH_OPEN, np.ones((2 * k + 1,) * 2, np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(sl, connectivity=4)
    out = []
    for c in range(1, n):
        if st[c, 4] * r * r < 7:
            continue
        zz, xx = np.nonzero(lab == c)
        ids, cnt = np.unique(top[zz, xx] - 1, return_counts=True)
        X = np.stack([mn[0] + (xx + 0.5) * r, mn[1] + (zz + 0.5) * r], 1)
        N = S.N[ids] * np.sign(S.N[ids, 1])[:, None]
        c0 = np.add.reduceat(S.pq, S.st[:-1])[ids] / S.n[ids][:, None]
        G = np.c_[-N[:, 0] / N[:, 1], -N[:, 2] / N[:, 1]]
        G = np.c_[G, S.yc[ids] - (G * c0).sum(1)]
        inv = np.searchsorted(ids, top[zz, xx] - 1)
        Y = (G[inv, :2] * X).sum(1) + G[inv, 2]
        o = np.argsort(-cnt)
        for tol, off in ((4, 0.25), (9, 0.5), (17, 1.0)):
            C = []
            for i in o:
                for q in C:
                    if (
                        np.degrees(np.arccos(min(1.0, N[i] @ N[q[0]]))) < tol
                        and abs(G[q[0], :2] @ c0[i] + G[q[0], 2] - S.yc[i]) < off
                    ):
                        q[1] += cnt[i]
                        break
                else:
                    C.append([i, cnt[i]])
            C = [q for q in C if q[1] > 0.02 * cnt.sum()]
            if C and len(C) <= 14 and sum(q[1] for q in C) > 0.6 * cnt.sum():
                break
        else:
            continue
        pl = G[[q[0] for q in C]]
        M = (X @ pl[:, :2].T + pl[:, 2]).min(1)
        err = np.abs(M - Y)
        if (err < 0.45).mean() < 0.85:
            continue
        m = (lab == c).astype(np.uint8)
        base = float(np.percentile(M, 1.5))
        if M.max() - base < 0.5:
            continue
        for p in outline(P, m, mn, r, base, M.max(), 5.0):
            out.append((p, base, [tuple(x) for x in pl], m))
    return out


def columns(core, L, Z, mn, r):
    """Free-standing posts under overhangs."""
    j = int(np.searchsorted(L, 1.5, 'right')) - 1
    j = min(max(j, 0), len(core) - 1)
    n, lab, st, _ = cv2.connectedComponentsWithStats(core[j], connectivity=8)
    out = []
    g0 = shapely.union_all([p for z in Z if z[0] <= 1.5 < z[1] for p in z[2]])
    for x, z, w, h, a in st[1:]:
        if not 0.1 < a * r * r < 5 or max(w, h) * r > 3:
            continue
        b = shapely.box(mn[0] + x * r, mn[1] + z * r, mn[0] + (x + w) * r, mn[1] + (z + h) * r)
        c = b.centroid
        if b.buffer(0.3).intersects(g0):
            continue
        up = [z0 for z0, _, ps in Z if z0 > 2 and any(p.contains(c) for p in ps)]
        if up:
            s = max(0.5, min(1.6, max(w, h) * r))
            out.append((shapely.box(c.x - s / 2, c.y - s / 2, c.x + s / 2, c.y + s / 2), min(up)))
    return out[:48]


def balconies(slab, core, L, mn, r):
    """Regions where thin slabs repeat floor after floor: (outline, lowest, highest, count)."""
    J = len(slab)
    e = np.diff(np.pad(slab.astype(np.int8), ((1, 1), (0, 0), (0, 0))), axis=0)
    n = (e == 1).sum(0)
    out = []
    m = smooth((n >= 3).astype(np.uint8), r, 0.25)
    if not m.any():
        return out
    y = np.array([(L[j] + L[min(j + 1, J)]) / 2 for j in range(J)])
    lo = np.where(slab > 0, y[:, None, None], 1e9).min(0)
    hi = np.where(slab > 0, y[:, None, None], -1e9).max(0)
    for p in mask_polys(m, mn, r):
        if p.area < 1.5:
            continue
        x0, z0, x1, z1 = p.bounds
        i0, k0, i1, k1 = [
            int(round(v)) for v in ((x0 - mn[0]) / r, (z0 - mn[1]) / r, (x1 - mn[0]) / r, (z1 - mn[1]) / r)
        ]
        w = m[k0:k1, i0:i1] > 0
        if w.any():
            out.append(
                (
                    p.simplify(0.3),
                    float(np.median(lo[k0:k1, i0:i1][w])),
                    float(np.median(hi[k0:k1, i0:i1][w])),
                    int(np.median(n[k0:k1, i0:i1][w])),
                )
            )
    return out


COARSE = (
    (0.012, 0.5, 0.36, 0.3, 0.0),
    (0.04, 0.8, 0.6, 0.8, 0.1),
    (0.08, 1.2, 1.0, 1.5, 0.25),
    (0.16, 2.0, 1.6, 2.6, 0.6),
)  # zone tolerance, smoothing radius, line snap, shortest edge, simplification: finest first


def tower(v, st, grade, budget=1500):
    """One City Planning model -> dict(zones [(y0, y1, polygons)], caps [(polygon, base, planes)], posts [(polygon, top)], balconies, height), plan geometry in the world frame."""
    from buildings_mesh import Build

    top = float(v[:, 1].max() - grade)
    S = Soup(v, st, grade)
    L, M, mn, r = volumes(S, top)
    core, slab = split_runs(L, M)
    P = Planes(S)
    c, sn = np.cos(S.th), np.sin(S.th)
    T = None
    turn = lambda q: (
        q[0] * c - q[1] * sn,
        q[0] * sn + q[1] * c,
        q[2] - (q[0] * c - q[1] * sn) * S.o[0] - (q[0] * sn + q[1] * c) * S.o[1],
    )  # plane coefficients follow the rotation back to world axes
    C = caps(S, P, mn, r, M.shape[1:])
    for tol, rad, sn_, ml, si in COARSE:
        Z = zones_of(L, np.stack([smooth(x, r, rad) for x in core]), r, tol)
        Z = [(float(L[a]), float(L[e]), outline(P, k, mn, r, L[a], L[e])) for a, e, k in Z]
        Z = [(a, b, [q for p in ps for q in tidy(p.simplify(si) if si else p, ml)]) for a, b, ps in Z]
        Z = [z for z in Z if z[2]]
        if not Z:
            break
        Z[0] = (0.0, *Z[0][1:]) if Z[0][0] < 1.2 else Z[0]
        Z = align(snap(ledges(Z), sn_), max(0.42, sn_), ml)
        keep = []
        Z = [z for z in Z if z[2]]
        for p, base, pl, _ in C:  # inside a cap the staircase of the raster goes
            N = []
            grow = p.buffer(0.35, **MIT)
            for y0, y1, ps in Z:
                u = shapely.union_all(ps)
                if y1 <= base + 0.15 or not u.intersects(p):
                    N.append((y0, y1, ps))
                    continue
                if y0 < base - 0.15:
                    N.append((y0, base, ps))
                N.append((max(y0, base), y1, [q for g in polygons(u.difference(grow)) for q in tidy(g)]))
            Z = [z for z in N if z[2] and z[1] > z[0] + 0.05]
            keep.append((p, base, pl))
        T = dict(
            zones=[(a, b, [S.world(p) for p in ps]) for a, b, ps in Z],
            caps=[(S.world(p), b, [turn(q) for q in pl]) for p, b, pl in keep],
            posts=[(S.world(p), y) for p, y in columns(core, L, Z, mn, r)],
            balconies=[(S.world(p), *q) for p, *q in balconies(slab, core, L, mn, r)],
            height=top,
            axis=S.th,
            faces=len(S.A),
        )
        B = Build(tower_facets(T, S.o))
        if not B.ok:
            continue
        T['tris'] = len(B.emit()[4])
        if T['tris'] <= budget:
            break
    return T


def tower_facets(T, o, parapet=True):
    """Facets around origin o. Roof boxes that sit back from the edge are plant."""
    from buildings_mesh import Facet, flat, roof, BODY, PLANT, PARAPET, ORNAMENT

    mv = lambda p: shapely.transform(p, lambda a: a - o)
    F = []
    Z = [(a, b, [mv(p) for p in ps]) for a, b, ps in T['zones']]
    big = max(sum(p.area for p in ps) for _, _, ps in Z)
    H = T['height']
    U = [shapely.union_all(ps) for *_, ps in Z]
    for k, (y0, y1, ps) in enumerate(Z):
        for p in ps:
            plant = y0 > 6 and H - y0 < 11 and p.area < 0.5 * U[k - 1].area and k and U[k - 1].buffer(-0.8).contains(p)
            F.append(Facet(p, y0, flat(y1), PLANT if plant else BODY))
            if parapet:
                up = shapely.union_all([u for (a, b, _), u in zip(Z, U) if a <= y1 + 0.2 < b] or [Polygon()])
                open_ = p.difference(up)
                if y1 > 5 and not plant and open_.buffer(-1.3).area > 12:
                    ring = p.difference(p.buffer(-0.3, **MIT)).difference(up.buffer(0.32, **MIT))
                    ring = ring.intersection(open_.buffer(-1.2, **MIT).buffer(1.25, **MIT))
                    F += [Facet(q, y1, flat(y1 + 0.9), PARAPET) for q in polygons(ring) if q.area > 0.5]
    for p, b, pl in T['caps']:
        q = mv(p)
        F += roof(q, b, [(x[0], x[1], x[2] + x[0] * o[0] + x[1] * o[1]) for x in pl], BODY)
    F += [Facet(mv(p), 0.0, flat(y + 0.05), ORNAMENT) for p, y in T['posts']]
    return F
