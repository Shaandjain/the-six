"""Geometry kernel of the building compiler: solids standing on plan polygons -> welded walls, roofs and soffits with facade coordinates.

A building is a list of Facet(poly, y0, plane, tag, roof): everything between y0 (a height or a plane) and the plane y = a*x + b*z + c over a plan polygon. Facets may overlap or stack; the
result is their union. All outlines and all lines where two roofs cross are noded together, every resulting plan face gets its list of solid spans, and
  walls   = difference of the spans on the two sides of a plan edge,
  roofs   = tops of the spans, soffits = bottoms that hang in the air.
Neighbouring polygons use the same nodes and the same heights (heights that meet at a node within WELD are made equal, and every vertical wall edge carries the
heights other polygons use there), so the mesh has no cracks and no T-junctions: check() counts the edges that are not shared by exactly two triangles.

Local frame: x, z in metres around the building centre, y above the building base. Looking at a wall from outside, u runs left to right."""

from collections import defaultdict, namedtuple
import numpy as np, shapely, mapbox_earcut as earcut
from shapely.geometry import Polygon, LineString

GROUND = -1.5  # walls go this far below the pavement
GRID, WELD, CRUMB = 0.01, 0.045, 0.14  # plan grid, vertical weld distance, shortest plan edge
BODY, PARAPET, PLANT, ORNAMENT = (
    0,
    5,
    6,
    8,
)  # facet tags: ordinary storeys, parapet, roof plant, gables / dormers / chimneys
Facet = namedtuple('Facet', 'poly y0 plane tag roof', defaults=(BODY, 0))
flat = lambda y: (0.0, 0.0, float(y))


class Wall:
    """A strip over a chain of plan nodes: lo[i]..hi[i] above node n[i]. kind, store and id go into the vertex word."""

    __slots__ = ('n', 'lo', 'hi', 'tag', 'curved', 'kind', 'store', 'id', 'length', 'u', 'nrm', 'smooth')

    def __init__(s, n, lo, hi, tag, curved=False):
        s.n, s.lo, s.hi, s.tag, s.curved, s.kind, s.store, s.id, s.smooth = n, lo, hi, tag, curved, 2, 0, 0, None


def parts(g):
    return [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon' and p.area > 1e-4]


def split_planes(poly, planes, floor=None):
    """Cut a plan polygon into the regions where each plane is the lowest one (gable, hip, shed and mansard roofs are all 'min of planes'), without the part below `floor`."""
    out = []
    x0, z0, x1, z1 = poly.bounds
    R = 4 * max(x1 - x0, z1 - z0) + 10
    cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
    for i, p in enumerate(planes):
        g = poly
        for j, q in enumerate([*planes, (2 * p[0], 2 * p[1], 2 * p[2] - floor)] if floor is not None else planes):
            if i == j or g.is_empty:
                continue
            a, b, c = q[0] - p[0], q[1] - p[1], q[2] - p[2]
            n = np.hypot(a, b)  # keep a*x + b*z + c >= 0
            if n < 1e-7:
                if c < -1e-9 or (abs(c) <= 1e-9 and j < i):
                    g = Polygon()
                continue
            a, b, c = a / n, b / n, c / n
            d = a * cx + b * cz + c
            ox, oz = cx - a * d, cz - b * d
            if abs(d) > R / 4:
                g = g if d > 0 else Polygon()
                continue  # the line misses the polygon
            g = g.intersection(
                Polygon(
                    [
                        (ox + b * R, oz - a * R),
                        (ox - b * R, oz + a * R),
                        (ox - b * R + a * R * 2, oz + a * R + b * R * 2),
                        (ox + b * R + a * R * 2, oz - a * R + b * R * 2),
                    ]
                )
            )
        out += [(f, p) for f in parts(g) if f.area > 0.01]
    return out


def roof(poly, y0, planes, tag=ORNAMENT, mat=0):
    return [Facet(f, y0, p, tag, mat) for f, p in split_planes(poly, planes, y0)]


def crossings(F):
    """Segments where the tops of two overlapping facets are equal."""
    out = []
    sl = [i for i, f in enumerate(F) if abs(f.plane[0]) + abs(f.plane[1]) > 1e-6]
    if not sl:
        return out
    P = np.array([f.poly for f in F], dtype=object)
    S = P[sl]
    hit = shapely.intersects(S[:, None], P[None, :])
    for k, i in enumerate(sl):
        for j in np.flatnonzero(hit[k]):
            if j == i or (j in sl and j < i):
                continue
            a, b, c = np.subtract(F[i].plane, F[j].plane)
            n = np.hypot(a, b)
            if n < 1e-5:
                continue
            g = S[k].intersection(P[j])
            if g.area < 0.02:
                continue
            x0, z0, x1, z1 = g.bounds
            cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
            R = np.hypot(x1 - x0, z1 - z0) + 1
            d = (a * cx + b * cz + c) / n
            if abs(d) > R:
                continue
            ox, oz = cx - a / n * d, cz - b / n * d
            s = LineString([(ox - b / n * R, oz + a / n * R), (ox + b / n * R, oz - a / n * R)]).intersection(g)
            if s.length > 0.02:
                out.append(s)
    return out


def _edges(faces):
    """Directed edges of oriented faces: node table, a, b, face"""
    faces = shapely.orient_polygons(faces, exterior_cw=True)
    xy, own = shapely.get_coordinates(shapely.get_rings(faces), return_index=True)
    _, rf = shapely.get_rings(faces, return_index=True)
    P, inv = np.unique(xy, axis=0, return_inverse=True)
    inv = inv.ravel()
    k = own[1:] == own[:-1]
    return P, inv[:-1][k], inv[1:][k], rf[own[:-1][k]]


def _twin(a, b, f, n):
    """Face on the other side of every directed edge, -1 = outside."""
    key = a.astype(np.int64) * n + b
    o = np.argsort(key)
    r = b.astype(np.int64) * n + a
    i = np.searchsorted(key[o], r)
    i = np.minimum(i, len(o) - 1)
    hit = key[o][i] == r
    return np.where(hit, f[o[i]], -1)


class Build:
    """Runs the kernel. After solve(): .P nodes, .walls [Wall]; roofs and soffits are kept until emit()."""

    def __init__(s, facets):
        s.F = [f for f in facets if f.poly.area > 0.02]
        s.split = {}
        s.ok = bool(s.F) and s.solve()

    def solve(s):
        F = s.F
        lines = [shapely.boundary(f.poly) for f in F] + crossings(F)
        net = shapely.union_all(lines, grid_size=GRID)
        faces = shapely.get_parts(shapely.polygonize(shapely.get_parts(net)))
        faces = faces[shapely.area(faces) > 1e-4]
        if not len(faces):
            return False
        key = s.spans(faces)
        faces, key = s.absorb(faces, key)
        for last in (False, True):
            P, a, b, f = _edges(faces)
            g = _twin(a, b, f, len(P))
            K = np.append(key, 0)  # -1 -> key 0 = open air
            k = (K[f] != K[g]) & ((a < b) | (g < 0))
            a, b, f, g = a[k], b[k], f[k], g[k]
            if not len(a):
                return False
            if last or np.hypot(*(P[a] - P[b]).T).min() > CRUMB:
                break
            faces, key = s.contract(P, a, b, faces, key)
        E = s.straighten(P, a, b, K[f], K[g])
        seg = shapely.linestrings(np.array([[P[i], P[j]] for i, j in E]))
        seg = s.split_crossed(seg, P, E, key, faces)
        faces2 = shapely.get_parts(shapely.polygonize(seg))
        rp = shapely.point_on_surface(faces2)
        i, j = shapely.STRtree(faces).query(rp, predicate='intersects')
        key2 = np.zeros(len(faces2), int)
        key2[i] = key[j]
        k = key2 > 0
        faces2, key2 = faces2[k], key2[k]
        if not len(faces2):
            return False
        s.P, a, b, f = _edges(faces2)
        g = _twin(a, b, f, len(s.P))
        s.faces, s.fkey = faces2, key2
        s.heights(a, f)
        s.wall_pieces(a, b, f, g)
        return True

    # ---- spans: every distinct stack of solids gets a key; key 0 = nothing
    def spans(s, faces):
        F = s.F
        rp = shapely.point_on_surface(faces)
        xy = shapely.get_coordinates(rp)
        poly = np.array([f.poly for f in F], dtype=object)
        shapely.prepare(poly)
        cov = shapely.intersects_xy(poly[:, None], xy[None, :, 0], xy[None, :, 1])
        PL = np.array([f.plane for f in F])
        B0 = np.array([flat(f.y0) if np.isscalar(f.y0) else f.y0 for f in F])
        at = lambda q: q[:, :1] * xy[None, :, 0] + q[:, 1:2] * xy[None, :, 1] + q[:, 2:]
        T, Y0 = at(PL), at(B0)
        s.planes, s.stacks = [flat(GROUND)], [()]
        pid, kid, key = {tuple(np.round(flat(GROUND), 5)): 0}, {(): 0}, np.zeros(len(faces), int)

        def plane(p):
            q = tuple(np.round(p, 5))
            if q not in pid:
                pid[q] = len(s.planes)
                s.planes.append(p)
            return pid[q]

        for i in range(len(faces)):
            c = np.flatnonzero(cov[:, i])
            y = Y0[:, i]
            c = c[T[c, i] > y[c] + 0.02]
            c = c[np.argsort(y[c], kind='stable')]
            st = []
            for j in c:
                if st and y[j] <= st[-1][3] + 0.05:
                    if T[j, i] > st[-1][3] + 0.004:
                        st[-1][1], st[-1][3], st[-1][4] = plane(F[j].plane), T[j, i], F[j].roof
                    st[-1][2].append((y[j], T[j, i], F[j].tag))
                else:
                    st.append(
                        [
                            0 if y[j] <= 0 else plane(tuple(B0[j])),
                            plane(F[j].plane),
                            [(y[j], T[j, i], F[j].tag)],
                            T[j, i],
                            F[j].roof,
                        ]
                    )
            t = tuple(
                (
                    q[0],
                    q[1],
                    q[4],
                    tuple(dict.fromkeys((round(y0, 2), tg) for y0, y1, tg in q[2] if y1 > y0 + 0.1))
                    or ((round(q[2][0][0], 2), q[2][0][2]),),
                )
                for q in st
            )
            if t not in kid:
                kid[t] = len(s.stacks)
                s.stacks.append(t)
            key[i] = kid[t]
        return key

    def absorb(s, faces, key):
        """Slivers from outlines that almost coincide take the stack of the neighbour with the longest common edge: ordinary storeys below 30 cm, details below 6 cm."""
        A, L = shapely.area(faces), shapely.length(faces)
        fine = np.array([any(tg != BODY for q in st for _, tg in q[3]) for st in s.stacks])
        thin = (A < 0.02) | (A / np.maximum(L, 1e-6) < np.where(fine[key], 0.03, 0.14))
        if not thin.any():
            return faces, key
        P, a, b, f = _edges(faces)
        g = _twin(a, b, f, len(P))
        ln = np.hypot(*(P[a] - P[b]).T)
        key = key.copy()
        for i in np.flatnonzero(thin)[np.argsort(A[thin])]:
            k = f == i
            w = defaultdict(float)
            for q, l in zip(g[k], ln[k]):
                w[0 if q < 0 else key[q]] += l
            key[i] = max(w, key=w.get)
        return faces, key

    def contract(s, P, a, b, faces, key):
        """Plan edges shorter than CRUMB shrink to a point (the end with the longer walls stays)."""
        ln = np.hypot(*(P[a] - P[b]).T)
        w = np.zeros(len(P))
        np.maximum.at(w, a, ln)
        np.maximum.at(w, b, ln)
        r = np.arange(len(P))
        for i in np.argsort(ln):
            if ln[i] > CRUMB:
                break
            x, y = r[a[i]], r[b[i]]
            if x != y and np.hypot(*(P[x] - P[y])) < 2 * CRUMB:
                r[r == (y if w[x] >= w[y] else x)] = x if w[x] >= w[y] else y
        e = np.unique(np.sort(np.c_[r[a], r[b]], 1), axis=0)
        e = e[e[:, 0] != e[:, 1]]
        new = shapely.get_parts(
            shapely.polygonize(shapely.get_parts(shapely.union_all(shapely.linestrings(P[e]), grid_size=GRID)))
        )
        i, j = shapely.STRtree(faces).query(shapely.point_on_surface(new), predicate='intersects')
        k2 = np.zeros(len(new), int)
        k2[i] = key[j]
        return (new, k2) if len(new) else (faces, key)

    def straighten(s, P, a, b, ka, kb):
        """Drop nodes that no longer separate anything and lie on a straight line."""
        N = defaultdict(dict)
        for i, j, p, q in zip(a.tolist(), b.tolist(), ka.tolist(), kb.tolist()):
            N[i][j] = (p, q)
            N[j][i] = (q, p)  # value: key right of travel, key left of travel
        for n in list(N):
            e = N[n]
            if len(e) != 2:
                continue
            (i, p), (j, q) = e.items()
            if i == j or p != q[::-1] or j in N[i]:
                continue
            u, v = P[j] - P[i], P[n] - P[i]
            L = np.hypot(*u)
            if L < 1e-9 or abs(u[0] * v[1] - u[1] * v[0]) / L > 0.018 or not 0 < u @ v < L * L:
                continue
            N[i][j] = q
            N[j][i] = q[::-1]
            del N[i][n], N[j][n], N[n]
        return [(i, j) for i in N for j in N[i] if i < j]

    def split_crossed(s, seg, P, E, key, faces):
        """Where two roofs that meet along an edge change order half way, put a node at the crossing."""
        if all(abs(p[0]) + abs(p[1]) < 1e-9 for p in s.planes):
            return seg
        mid = np.array([(P[i] + P[j]) / 2 for i, j in E])
        d = np.array([P[j] - P[i] for i, j in E])
        L = np.hypot(*d.T)
        n = np.c_[-d[:, 1], d[:, 0]] / L[:, None] * 0.02
        tr = shapely.STRtree(faces)
        K = np.zeros((2, len(E)), int)
        for q, m in enumerate((mid + n, mid - n)):
            i, j = tr.query(shapely.points(m), predicate='intersects')
            K[q, i] = key[j]
        out = []
        for e, (i, j) in enumerate(E):
            A = {p for t in s.stacks[K[0, e]] for p in t[:2] if p}
            B = {p for t in s.stacks[K[1, e]] for p in t[:2] if p}
            ts = set()
            for p in A:
                for q in B:
                    if p == q:
                        continue
                    r = np.subtract(s.planes[p], s.planes[q])
                    ya, yb = r[0] * P[i][0] + r[1] * P[i][1] + r[2], r[0] * P[j][0] + r[1] * P[j][1] + r[2]
                    if ya * yb < 0 and min(abs(ya), abs(yb)) > WELD:
                        ts.add(round(ya / (ya - yb), 4))
            pt = [P[i], *[P[i] + (P[j] - P[i]) * t for t in sorted(ts)], P[j]]
            out += [LineString([p, q]) for p, q in zip(pt[:-1], pt[1:])]
        return np.array(out, dtype=object)

    def heights(s, a, f):
        """Y[node, plane]: plane heights at the nodes, values that meet within WELD made equal. No solid ends below its own base."""
        s.PL = np.array(s.planes)
        n = len(s.P)
        s.Y = s.PL[:, 0] * s.P[:, :1] + s.PL[:, 1] * s.P[:, 1:] + s.PL[:, 2]
        use = [set() for _ in range(n)]
        span = [set() for _ in range(n)]
        for i, k in zip(a.tolist(), s.fkey[f].tolist()):
            for t in s.stacks[k]:
                use[i].update(t[:2])
                span[i].add(t[:2])
        for i, r in enumerate(span):
            for lo, hi in sorted(r):
                if lo and s.Y[i, hi] < s.Y[i, lo]:
                    s.Y[i, hi] = s.Y[i, lo]
        for i, u in enumerate(use):
            u = sorted((s.Y[i, p], p) for p in u if p)
            q = 0
            while q < len(u):
                e = q + 1
                while e < len(u) and u[e][0] - u[e - 1][0] < WELD:
                    e += 1
                if e - q > 1:
                    lv = [p for _, p in u[q:e] if abs(s.PL[p, 0]) + abs(s.PL[p, 1]) < 1e-9]
                    y = s.PL[lv[0], 2] if lv else np.mean([v for v, _ in u[q:e]])
                    for _, p in u[q:e]:
                        s.Y[i, p] = y
                q = e

    # ---- walls
    def wall_pieces(s, a, b, f, g):
        W = []
        Y = s.Y
        K = np.append(s.fkey, 0)
        for i, j, p, q in zip(a.tolist(), b.tolist(), K[f].tolist(), K[g].tolist()):
            m = lambda pl: (Y[i, pl] + Y[j, pl]) / 2
            G = [(m(t[0]), m(t[1]), t[0], t[1]) for t in s.stacks[q]]
            for t in s.stacks[p]:
                lo, hi = t[0], t[1]
                cur = lo
                out = []
                for g0, g1, gb, gt in G:
                    if g1 <= m(cur) + 1e-6 or g0 >= m(hi) - 1e-6:
                        continue
                    if g0 > m(cur) + 0.004:
                        out.append((cur, gb))
                    cur = gt
                    if g1 >= m(hi) - 0.004:
                        cur = None
                        break
                if cur is not None:
                    out.append((cur, hi))
                for l, h in out:
                    la, lb, ha, hb = Y[i, l], Y[j, l], Y[i, h], Y[j, h]
                    if ha - la < 0.012 and hb - lb < 0.012:
                        continue
                    cut = [
                        min(y, ha, hb) if y > min(ha, hb) + WELD else y
                        for y, tg in t[3]
                        if tg == ORNAMENT and max(la, lb) + 0.1 < y < max(ha, hb) - 0.1 and y < min(ha, hb) + 0.32
                    ]  # a gable is its own wall above the eave (or above the board that hangs over it)
                    for y in cut + [None]:
                        ta, tb = (
                            (ha, hb)
                            if y is None
                            else (ha if abs(ha - y) < WELD else y, hb if abs(hb - y) < WELD else y)
                        )
                        mid = (la + lb + ta + tb) / 4
                        tg = t[3][0][1]
                        for yy, x in t[3]:
                            if yy <= mid + 0.02:
                                tg = x
                        W.append((i, j, la, ta, lb, tb, tg))
                        la, lb = ta, tb
        s.pieces = W
        s.group()

    def group(s):
        """Join pieces that continue each other: collinear ones into one facade, gentle polygons into one curved wall."""
        P = s.P
        W = s.pieces
        D = np.array([P[w[1]] - P[w[0]] for w in W]) if W else np.zeros((0, 2))
        L = np.hypot(*D.T)
        D = D / np.maximum(L, 1e-9)[:, None]
        st = defaultdict(list)
        for k, w in enumerate(W):
            st[w[0], round(w[2], 3), round(w[3], 3)].append(k)
        nx, turn = [-1] * len(W), [0.0] * len(W)
        prv = [-1] * len(W)
        for k, w in enumerate(W):
            for q in st.get((w[1], round(w[4], 3), round(w[5], 3)), ()):
                t = np.degrees(np.arctan2(D[k, 0] * D[q, 1] - D[k, 1] * D[q, 0], D[k] @ D[q]))
                if (
                    q != k
                    and prv[q] < 0
                    and W[q][6] == w[6]
                    and w[5] > w[4] + 0.012
                    and (abs(t) < 1.2 or (abs(t) < 24 and L[k] < 7.5 and L[q] < 7.5))
                ):
                    nx[k], turn[k], prv[q] = q, t, k
                    break
        done = [False] * len(W)
        s.walls = []
        for k0 in [k for k in range(len(W)) if prv[k] < 0] + list(range(len(W))):
            if done[k0]:
                continue
            ch, k = [], k0
            while k >= 0 and not done[k]:
                done[k] = True
                ch.append(k)
                k = nx[k]
            bend = [abs(turn[k]) for k in ch[:-1]]
            curved = len(ch) > 2 and sum(bend) > 8 and sum(t > 1.2 for t in bend) > 1
            if not curved:
                runs = np.split(np.array(ch), [i + 1 for i, t in enumerate(bend) if t > 1.2])
            else:
                runs = [np.array(ch)]
            for r in runs:
                w = [W[k] for k in r]
                s.walls.append(
                    Wall(
                        [w[0][0]] + [x[1] for x in w],
                        [w[0][2]] + [x[4] for x in w],
                        [w[0][3]] + [x[5] for x in w],
                        w[0][6],
                        curved,
                    )
                )
        for w in s.walls:
            s.measure(w)

    def measure(s, w):
        q = s.P[w.n]
        d = np.diff(q, axis=0)
        l = np.hypot(*d.T)
        w.u = np.r_[0, np.cumsum(l)]
        w.length = float(w.u[-1])
        d = d / np.maximum(l, 1e-9)[:, None]
        w.nrm = np.c_[-d[:, 1], d[:, 0]]  # outward normal (x, z) per segment

    def place(s, M, o):
        s.M, s.o = np.asarray(M, float), np.asarray(o, float)
        return s  # rows of M: the x and z axis of the frame in the world

    def xz(s, n):
        return s.P[n] @ s.M + s.o

    def split_edge(s, a, b, t):
        """New node on the plan edge a-b. Everything that runs along this edge gets it in emit()."""
        s.P = np.vstack([s.P, s.P[a] * (1 - t) + s.P[b] * t])
        s.Y = np.vstack([s.Y, s.Y[a] * (1 - t) + s.Y[b] * t])
        m = len(s.P) - 1
        s.split[a, b] = s.split[b, a] = m
        return m

    def between(s, a, b):
        m = s.split.get((a, b))
        return [] if m is None else [*s.between(a, m), m, *s.between(m, b)]

    def expand(s, w):
        """Nodes, bottom and top of a wall with the nodes that later cuts put on its edges."""
        n, lo, hi = [w.n[0]], [w.lo[0]], [w.hi[0]]
        for k in range(1, len(w.n)):
            a, b = w.n[k - 1], w.n[k]
            L = np.hypot(*(s.P[b] - s.P[a]))
            for m in s.between(a, b):
                t = np.hypot(*(s.P[m] - s.P[a])) / L
                n.append(m)
                lo.append(w.lo[k - 1] * (1 - t) + w.lo[k] * t)
                hi.append(w.hi[k - 1] * (1 - t) + w.hi[k] * t)
            n.append(b)
            lo.append(w.lo[k])
            hi.append(w.hi[k])
        return n, lo, hi

    def cut_level(s, w, y):
        """Split a wall at height y. -> lower, upper"""
        a, b = (
            Wall(list(w.n), list(w.lo), [y] * len(w.n), w.tag, w.curved),
            Wall(list(w.n), [y] * len(w.n), list(w.hi), w.tag, w.curved),
        )
        a.kind = b.kind = w.kind
        s.measure(a)
        s.measure(b)
        i = s.walls.index(w)
        s.walls[i : i + 1] = [a, b]
        return a, b

    def cut_at(s, w, us):
        """Split a straight wall at the positions us (sorted, inside the wall). -> pieces from left to right"""
        w0 = w
        w = Wall(*s.expand(w), w.tag)
        s.measure(w)
        out, n, lo, hi, k, u0 = [], [w.n[0]], [w.lo[0]], [w.hi[0]], 1, 0.0
        for u in [*us, None]:
            while k < len(w.n) and (u is None or w.u[k] < u - 0.06):
                n.append(w.n[k])
                lo.append(w.lo[k])
                hi.append(w.hi[k])
                u0 = w.u[k]
                k += 1
            if u is not None:
                if k < len(w.n) and abs(w.u[k] - u) <= 0.06:
                    m, l, h, u0 = w.n[k], w.lo[k], w.hi[k], w.u[k]
                    k += 1
                else:
                    t = (u - u0) / (w.u[k] - u0)
                    l, h = lo[-1] * (1 - t) + w.lo[k] * t, hi[-1] * (1 - t) + w.hi[k] * t
                    m = s.split_edge(n[-1], w.n[k], t)
                    u0 = u
                n.append(m)
                lo.append(l)
                hi.append(h)
            x = Wall(n, lo, hi, w.tag)
            x.kind = w0.kind
            s.measure(x)
            out.append(x)
            if u is not None:
                n, lo, hi = [m], [l], [h]
        i = s.walls.index(w0)
        s.walls[i : i + 1] = out
        return out

    # ---- output
    def emit(s, axis=(1.0, 0.0)):
        """-> positions [n,3], normals [n,3], uv [n,2], extra [n], triangles [m,3]"""
        used = defaultdict(set)
        V, N, T, X, I = [], [], [], [], []
        cnt = 0
        pos = {tuple(p): i for i, p in enumerate(s.P.tolist())}

        def put(p, n, uv, x, t):
            nonlocal cnt
            if len(t):
                V.append(p)
                N.append(n)
                T.append(uv)
                X.append(np.full(len(p), x, np.uint32))
                I.append(np.asarray(t) + cnt)
                cnt += len(p)

        W = [s.expand(w) for w in s.walls]
        for w in W:
            for n, l, h in zip(*w):
                used[n].update((l, h))
        flats = []
        for up in (True, False):
            by = defaultdict(list)
            for i, k in enumerate(s.fkey.tolist()):
                for t in s.stacks[k]:
                    if up:
                        by[t[1], t[2], t[3][-1][1]].append(i)
                    elif t[0]:
                        by[t[0], 0, 0].append(i)
            for (pl, mat, tag), fs in by.items():
                for g in parts(shapely.coverage_union_all(s.faces[fs])):
                    ids = [[pos[tuple(p)] for p in r.coords[:-1]] for r in [g.exterior, *g.interiors]]
                    if s.split:
                        ids = [[x for a, b in zip(r, r[1:] + r[:1]) for x in (a, *s.between(a, b))] for r in ids]
                    ids = splice(ids)
                    rings = [s.P[r] for r in ids]
                    for r in ids:
                        for n in r:
                            used[n].add(s.Y[n, pl])
                    flats.append((up, pl, mat, tag, rings, ids))
        lv = {n: np.array(sorted(y)) for n, y in used.items()}
        for k, (w, (n_, lo_, hi_)) in enumerate(zip(s.walls, W)):
            w.id = k
            x = min(round(w.length * 10), 4095) | w.kind << 12 | w.store << 16 | min(k, 4095) << 20
            d = np.diff(s.P[n_], axis=0)
            l = np.hypot(*d.T)
            u_ = np.r_[0, np.cumsum(l)]
            d /= np.maximum(l, 1e-9)[:, None]
            nrm = np.c_[-d[:, 1], d[:, 0]]
            if w.curved:  # smooth normals, wrapped when the wall closes on itself
                e0, e1 = (nrm[-1:] + nrm[:1],) * 2 if n_[0] == n_[-1] else (nrm[:1], nrm[-1:])
                sm = np.vstack([e0, nrm[:-1] + nrm[1:], e1])
                sm /= np.hypot(*sm.T)[:, None]
            for q in range(len(n_) - 1) if w.curved else [None]:
                n, lo, hi, u = (
                    (n_, lo_, hi_, u_) if q is None else (n_[q : q + 2], lo_[q : q + 2], hi_[q : q + 2], u_[q : q + 2])
                )
                m = len(n)
                ring = []
                ring += [(i, lo[i]) for i in range(m) if i in (0, m - 1) or lo[i] > GROUND + 0.01]
                if hi[-1] > lo[-1] + 1e-6:
                    y = lv[n[-1]]
                    ring += [(m - 1, v) for v in y[(y > lo[-1] + 1e-6) & (y < hi[-1] - 1e-6)]] + [(m - 1, hi[-1])]
                ring += [(i, hi[i]) for i in range(m - 2, 0, -1) if hi[i] > lo[i] + 1e-6]
                if hi[0] > lo[0] + 1e-6:
                    y = lv[n[0]]
                    ring += [(0, hi[0])] + [(0, v) for v in y[(y > lo[0] + 1e-6) & (y < hi[0] - 1e-6)][::-1]]
                i = np.array([r[0] for r in ring])
                y = np.array([r[1] for r in ring])
                uv = np.c_[np.asarray(u)[i], y]
                t = triangulate([uv])
                if q is None:
                    nn = np.tile([w.nrm[0, 0], 0.0, w.nrm[0, 1]], (len(i), 1))
                else:
                    e = sm[q + i]
                    nn = np.c_[e[:, 0], np.zeros(len(i)), e[:, 1]]
                p = s.P[np.asarray(n)[i]]
                put(np.c_[p[:, 0], y, p[:, 1]], nn, uv, x, t)
        k0 = len(s.walls)
        for k, (up, pl, mat, tag, rings, ids) in enumerate(flats):
            r = np.concatenate(rings)
            n = np.concatenate(ids).astype(int)
            y = s.Y[n, pl]
            A, B, _ = s.planes[pl]
            g = np.hypot(A, B)
            nr = np.array([-A, 1.0, -B]) / np.sqrt(1 + g * g)
            if g > 0.02:
                e = np.array([A, B]) / g
                v = (r @ e) * np.sqrt(1 + g * g)
                u = r @ np.array([-e[1], e[0]])
            else:
                ax = np.asarray(axis)
                u = r @ ax
                v = r @ np.array([ax[1], -ax[0]])
            t = triangulate([np.c_[q[:, 0], -q[:, 1]] for q in rings])
            kind = (5 if tag == PARAPET else 4) if up else 7
            if not up:
                nr = -nr
                t = t[:, ::-1]
                u = -u
            put(
                np.c_[r[:, 0], y, r[:, 1]],
                np.tile(nr, (len(r), 1)),
                np.c_[u, v],
                kind << 12 | (mat << 16 if up else 0) | min(k0 + k, 4095) << 20,
                t,
            )
        if not V:
            return None
        return (
            np.concatenate(V),
            np.concatenate(N),
            np.concatenate(T),
            np.concatenate(X),
            np.concatenate(I).astype(np.int64),
        )


def splice(rings):
    """A hole that touches another ring in one node becomes part of that ring: the ear clipper loses triangles at such points."""
    out, todo = [rings[0]], rings[1:]
    while todo:
        k = next((k for k, h in enumerate(todo) if not set(h).isdisjoint(x for r in out for x in r)), None)
        if k is None:
            out.append(todo.pop(0))
            continue
        h = todo.pop(k)
        q, r = next((q, r) for q, r in enumerate(out) if not set(h).isdisjoint(r))
        i = next(i for i, x in enumerate(r) if x in h)
        j = h.index(r[i])
        out[q] = r[:i] + h[j:] + h[:j] + r[i:]
    return out


def triangulate(rings):
    """Counter-clockwise outer ring (and holes) -> triangles over the concatenated points. Points on straight edges are left out of the ear clipping and put
    back by splitting the triangle at that edge: ear clippers drop them, and a dropped point is a crack against the neighbour that uses it."""
    if len(rings) == 1 and len(rings[0]) == 4:
        q = rings[0]
        d = np.roll(q, -1, 0) - q
        c = d[:, 0] * np.roll(d[:, 1], -1) - d[:, 1] * np.roll(d[:, 0], -1)
        if (c > 1e-3).all():
            return (
                np.array([[0, 1, 2], [0, 2, 3]])
                if (np.square(q[0] - q[2]).sum() <= np.square(q[1] - q[3]).sum() + 1e-6)
                else np.array([[1, 2, 3], [1, 3, 0]])
            )
    keep, off = [], 0
    nxt = {}
    for q in rings:
        n = len(q)
        k = list(range(n))
        while len(k) > 3:
            p = q[k]
            a, b = np.roll(p, 1, 0), np.roll(p, -1, 0)
            e = b - a
            h = np.abs(e[:, 0] * (p[:, 1] - a[:, 1]) - e[:, 1] * (p[:, 0] - a[:, 0])) / np.maximum(np.hypot(*e.T), 1e-9)
            on = (h < 0.004) & (((p - a) * (b - p)).sum(1) > 0)
            if not on.any():
                break
            i = int(np.flatnonzero(on)[0])
            drop = [i]  # never two neighbours in one round
            for j in np.flatnonzero(on)[1:]:
                if j > drop[-1] + 1 and not (i == 0 and j == len(k) - 1):
                    drop.append(int(j))
            k = [x for j, x in enumerate(k) if j not in set(drop)]
        for x, y in zip(k, k[1:] + k[:1]):
            m = [(x + 1 + j) % n + off for j in range((y - x - 1) % n)]
            if m:
                nxt[x + off, y + off] = m
        keep.append(np.array(k) + off)
        off += n
    ids = np.concatenate(keep)
    pts = np.concatenate(rings)
    if len(rings) == 1 and len(ids) == 3:
        t = ids[None]
    else:
        t = ids[
            earcut.triangulate_float64(pts[ids], np.cumsum([len(k) for k in keep]).astype(np.uint32))
            .reshape(-1, 3)
            .astype(np.int64)
        ]
    if not len(t):
        return np.zeros((0, 3), np.int64)
    d = pts[t]
    c = (d[:, 1, 0] - d[:, 0, 0]) * (d[:, 2, 1] - d[:, 0, 1]) - (d[:, 1, 1] - d[:, 0, 1]) * (d[:, 2, 0] - d[:, 0, 0])
    t[c < 0] = t[c < 0][:, ::-1]
    if not nxt:
        return mend(t, pts, rings)
    out, todo = [], [tuple(x) for x in t.tolist()]
    while todo:
        a, b, c = todo.pop()
        for x, y, z in ((a, b, c), (b, c, a), (c, a, b)):
            m = nxt.get((x, y))
            if m:
                ch = [x, *m, y]
                todo += [(p, q, z) for p, q in zip(ch[:-1], ch[1:])]
                break
        else:
            out.append((a, b, c))
    return mend(np.array(out, np.int64), pts, rings)


def mend(t, pts, rings):
    """Around holes and at tiny steps the ear clipper may run one long edge past several points of the outline: split such triangles at the points that lie on the edge."""
    want, o = set(), 0
    for q in rings:
        n = len(q)
        want.update((o + i, o + (i + 1) % n) for i in range(n))
        o += n
    if want <= {(int(a), int(b)) for x, y in ((0, 1), (1, 2), (2, 0)) for a, b in zip(t[:, x], t[:, y])}:
        return t
    for _ in range(6):
        t = t.tolist()
        have = {e for a, b, c in t for e in ((a, b), (b, c), (c, a))}
        out, hit = [], False
        for a, b, c in t:
            for x, y, z in ((a, b, c), (b, c, a), (c, a, b)):
                if (y, x) in have or (x, y) in want:
                    continue
                e = pts[y] - pts[x]
                L2 = e @ e
                d = pts - pts[x]
                s = d @ e / max(L2, 1e-12)
                on = np.flatnonzero(
                    (np.abs(d[:, 0] * e[1] - d[:, 1] * e[0]) < 0.006 * np.sqrt(L2)) & (s > 1e-6) & (s < 1 - 1e-6)
                )
                on = [int(i) for i in on if i != z]
                if on:
                    ch = [x, *sorted(on, key=lambda i: s[i]), y]
                    out += [(p, q, z) for p, q in zip(ch[:-1], ch[1:])]
                    hit = True
                    break
            else:
                out.append((a, b, c))
        t = np.array(out, np.int64)
        if not hit:
            break
    return t


def check(p, t):
    """Edges not shared by exactly two opposite triangles, bottom rim excluded -> (open edges, open length, degenerate triangles)"""
    q = np.round(p * 1000).astype(np.int64)
    _, i = np.unique(q, axis=0, return_inverse=True)
    w = i.ravel()[t]
    e = np.concatenate([w[:, [0, 1]], w[:, [1, 2]], w[:, [2, 0]]])
    src = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
    n = e.max() + 1
    k = e[:, 0] * n + e[:, 1]
    r = e[:, 1] * n + e[:, 0]
    u, c = np.unique(k, return_counts=True)
    j = np.minimum(np.searchsorted(u, r), len(u) - 1)
    bad = np.where(u[j] == r, c[j], 0) != c[np.searchsorted(u, k)]
    rim = (p[src[:, 0], 1] < GROUND + 0.01) & (p[src[:, 1], 1] < GROUND + 0.01)
    bad &= ~rim & (e[:, 0] != e[:, 1])
    a = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
    return (
        int(bad.sum()),
        float(np.linalg.norm(p[src[bad, 0]] - p[src[bad, 1]], axis=1).sum()),
        int((np.linalg.norm(a, axis=1) < 1e-6).sum()),
    )


def oct_pack(n):
    """Unit normals -> snorm16x2 octahedral word."""
    n = n / np.maximum(np.abs(n).sum(1, keepdims=True), 1e-9)
    u, v = n[:, 0].copy(), n[:, 1].copy()
    k = n[:, 2] < 0
    uu = (1 - np.abs(v)) * np.where(u >= 0, 1, -1)
    vv = (1 - np.abs(u)) * np.where(v >= 0, 1, -1)
    u[k], v[k] = uu[k], vv[k]
    a = np.round(np.clip(u, -1, 1) * 32767).astype(np.int32) & 0xFFFF
    b = np.round(np.clip(v, -1, 1) * 32767).astype(np.int32) & 0xFFFF
    return (a | (b << 16)).astype(np.uint32)


def vertices(p, n, uv, extra, index):
    """32-byte world vertices as u32 [n*8]; p in world space."""
    f = np.zeros((len(p), 8), np.float32)
    f[:, :3] = p
    f[:, 4:6] = uv
    w = f.view(np.uint32).copy()
    w[:, 3] = oct_pack(n)
    w[:, 6] = index
    w[:, 7] = extra
    return w
