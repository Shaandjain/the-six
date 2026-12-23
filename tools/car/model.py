"""The GT3 RS of the game: the measured guide shell cut cleanly along the measured curves, simple wheels, lamps, wing and cabin.
    .cache/venv/bin/python tools/car/model.py [out.pack]      -> public/car/gt3rs.pack + gt3rs.json, format in docs/modules/car.md
Nothing is copied by hand from the measurements: curves, points, sizes and shell are read from data/car/. Finished parts of tools/car/parts (.cache/car/parts/*.npz) take the place of the simple ones; --own leaves them out."""

import json, os, sys, time
import numpy as np, shapely
from scipy.interpolate import RectBivariateSpline
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from common import *
import cal

C, P, SPEC = Curves(), Points(), load('spec')
# the unrolled shell is a plane: x = station along the car in metres, y = share of the way from the roof to the lower
# edge * KQ, so that one unit is about a metre both ways
KQ = 1.35


class Shell:
    """right half of the measured guide shell as a smooth surface over the plane"""

    def __init__(k):
        m = Mesh.load(os.path.join(DATA, 'guide', 'skin.npz'))
        s, a = m.uv[:, 0].astype(float), m.uv[:, 1].astype(float)
        na = int(np.argmax(s != s[0]))
        n = int(np.flatnonzero(np.diff(s) < -1e-6)[0]) + 1
        X = m.v[:n].reshape(n // na, na, 3).astype(float)
        k.S, k.low = s[:n:na], a[na - 1 : n : na]
        k.f = [RectBivariateSpline(k.S, np.linspace(0, 1, na), X[..., i], kx=3, ky=3) for i in range(3)]

    def plane(k, p):
        s, a, _ = cal.Skin.coords(p)
        return np.stack([s, a / np.interp(s, k.S, k.low) * KQ], -1)

    def at(k, u):
        """points and outward normals"""
        s, t = np.clip(u[:, 0], k.S[0], k.S[-1]), np.clip(u[:, 1] / KQ, 0, 1)
        X = np.stack([f.ev(s, t) for f in k.f], 1)
        s2, t2 = np.clip(s, k.S[0] + 0.02, k.S[-1] - 0.02), np.clip(t, 1e-3, 1)
        a, b = (np.stack([f.ev(s2, t2, dx=i, dy=1 - i) for f in k.f], 1) for i in (1, 0))
        n = np.cross(a, b)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        z = np.clip(s, cal.AXIS[0, 1], cal.AXIS[-1, 1])
        c = np.stack([0 * z, np.interp(z, cal.AXIS[:, 1], cal.AXIS[:, 0]), z], 1)
        n *= np.sign((n * (X - c)).sum(1, keepdims=True))
        mid = t < 1e-6
        X[mid, 0] = 0
        n[mid, 0] = 0
        X[:, 0] = np.maximum(X[:, 0], 0)
        return X, n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)

    # ---- regions: polygons in the plane
    def poly(k, names, down=False, cut=None):
        q = cal.chain(C, names.split()) if isinstance(names, str) else np.concatenate(names)
        q = q if cut is None else q[cut(q)]
        u = k.plane(q)
        if down:
            u = np.concatenate(
                [u, [[u[-1, 0], 2 * KQ], [k.S[-1] + 1, 2 * KQ], [k.S[-1] + 1, -1], [u[0, 0], -1]]]
                if u[0, 1] < 0.01 and u[0, 0] > 0
                else [u, [[u[-1, 0], 2 * KQ], [u[0, 0], 2 * KQ]]]
            )  # a line that starts above the tail end of the shell also has everything beyond that end below it
        return shapely.simplify(shapely.make_valid(shapely.Polygon(u)), 3e-4)

    def line(k, name, w, x0=None, closed=False):
        q = C[name]
        q = np.concatenate([q, q[:1]]) if closed else q
        return shapely.simplify(shapely.LineString(k.plane(q)), 3e-4).buffer(
            w / 2, cap_style='flat', join_style='mitre'
        )

    def cut(k, R, slot, grid, push=0.0, move=None):
        """the part of the shell inside polygon R: whole cells of a regular grid, the rest clipped exactly at the border. push: metres inwards; move(X, n): any other displacement"""
        xs, ys = np.linspace(k.S[0], k.S[-1], grid[0] + 1), np.linspace(0, KQ, grid[1] + 1)
        a, b = (g.ravel() for g in np.meshgrid(xs[:-1], ys[:-1], indexing='ij'))
        dx, dy = xs[1] - xs[0], ys[1] - ys[0]
        box = shapely.box(a, b, a + dx, b + dy)
        shapely.prepare(R)
        full = shapely.covers(R, box)
        part = shapely.intersects(R, box) & ~full
        a, b = a[full], b[full]
        e = lambda i, j: np.stack([a + i * dx, b + j * dy], 1)
        T = [np.stack([e(0, 0), e(1, 0), e(1, 1)], 1), np.stack([e(0, 0), e(1, 1), e(0, 1)], 1)]
        g = shapely.get_parts(shapely.intersection(box[part], R))
        g = g[(shapely.get_type_id(g) == 3) & (shapely.area(g) > 1e-9)]
        if len(g):
            t = shapely.get_parts(shapely.constrained_delaunay_triangles(g))
            T.append(shapely.get_coordinates(t).reshape(-1, 4, 2)[:, :3])
        T = np.concatenate(T)
        d1, d2 = T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]
        c = d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]
        T = np.where((c < 0)[:, None, None], T[:, ::-1], T)[np.abs(c) > 1e-10]
        u, inv = np.unique(np.round(T.reshape(-1, 2), 6), axis=0, return_inverse=True)
        f = inv.reshape(-1, 3)
        if not len(f):
            return Mesh(np.zeros((0, 3)), np.zeros((0, 3)), np.zeros((0, 3)), names=[slot])
        X, n = k.at(u)
        w = np.cross(X[f[:, 1]] - X[f[:, 0]], X[f[:, 2]] - X[f[:, 0]])
        f = f[:, ::-1] if (w * n[f[:, 0]]).sum() < 0 else f
        Y = move(X, n) if move else X - n * push
        m = Mesh(Y, f, n, u, names=[slot])
        return m

    def rim(k, R, slot, depth, start=0.0, move=None, step=0.02):
        """wall along the border of R from the shell inwards, seen from the middle of the region"""
        out = []
        for poly in shapely.get_parts(
            shapely.multipolygons(shapely.get_parts(R)) if R.geom_type == 'MultiPolygon' else R
        ):
            for r in [poly.exterior, *poly.interiors]:
                u = shapely.get_coordinates(shapely.segmentize(r, step))
                ok = (u[:, 1] > 1e-6) & (u[:, 1] < KQ - 1e-6) & (u[:, 0] < k.S[-1] - 1e-6)
                X, n = k.at(u)
                if len(u) < 4 or not ok.any():
                    continue
                A, B = (move(X, n, start), move(X, n, depth)) if move else (X - n * start, X - n * depth)
                m = cal.grid_mesh(np.stack([A, B]), slot)
                d1 = np.roll(u, -1, 0) - u
                ccw = (u[:, 0] * np.roll(u[:, 1], -1) - np.roll(u[:, 0], -1) * u[:, 1]).sum() > 0
                # the side that looks into the region: left of the border when it runs counter-clockwise
                t = np.stack([-d1[:, 1], d1[:, 0]], 1) * (1 if ccw else -1)
                t /= np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-9)
                In = np.tile((k.at(u + t * 0.004)[0] - X)[:-1], (2, 1))
                c = m.v[m.f]
                w = np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0])
                f = np.where(((w * In).sum(1) < 0)[:, None], m.f[:, ::-1], m.f)[np.tile(ok[:-1] | ok[1:], 2)]
                out.append(Mesh(m.v, f, names=[slot]))
        return Mesh.join(out) if out else Mesh(np.zeros((0, 3)), np.zeros((0, 3)), np.zeros((0, 3)), names=[slot])


def both(m):
    return Mesh.join([m, m.mirrored()])


def strips(G, slot, close=True):
    """tube through rings G [stations, m, 3] whose long edges stay sharp: every side is a strip of its own"""
    m = G.shape[1]
    return Mesh.join(
        [cal.grid_mesh(np.stack([G[:, j], G[:, (j + 1) % m]], 1), slot) for j in range(m if close else m - 1)]
    )


def revolve(p, n, slot, a0=0.0, a1=2 * np.pi, sharp=False):
    """surface of revolution about the x axis: profile of (x, radius), seen from the side to the right of its direction"""
    p = np.asarray(p, float)
    a = np.linspace(a0, a1, n + 1)
    G = np.stack([np.stack([np.full(n + 1, x), r * np.cos(a), r * np.sin(a)], 1) for x, r in p])
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    if sharp:
        return Mesh.join([revolve(p[i : i + 2], n, slot, a0, a1) for i in range(len(p) - 1)])
    m = cal.grid_mesh(G, slot)
    m.uv = np.stack([np.tile(a, len(p)), np.repeat(s, n + 1)], 1).astype(np.float32)
    if a1 - a0 > 6.28:
        i = np.arange(len(p)) * (n + 1)
        t = m.n[i] + m.n[i + n]
        t /= np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-9)
        m.n[i] = m.n[i + n] = t
    return m


def flipped(m):
    return Mesh(m.v, m.f[:, ::-1], -m.n, m.uv, m.mat, m.names)


def outside(m, drop=None):
    """guide parts come with mixed winding: closed pieces are turned so that they look away from their own middle, open sheets get a second side. drop(low corner, high corner): pieces to leave out"""
    key = np.unique(np.round(m.v, 4), axis=0, return_inverse=True)[1].reshape(-1)
    f = key[m.f]
    n = int(key.max()) + 1
    lab = connected_components(
        coo_matrix((np.ones(2 * len(f)), (np.r_[f[:, 0], f[:, 1]], np.r_[f[:, 1], f[:, 2]])), (n, n)), directed=False
    )[1][f[:, 0]]
    F = m.f.copy()
    sheet, gone = np.zeros(len(f), bool), np.zeros(len(f), bool)
    for i in np.unique(lab):
        q = lab == i
        p = m.v[F[q]].reshape(-1, 3)
        gone[q] = drop is not None and drop(p.min(0), p.max(0))
        e = np.sort(np.concatenate([f[q][:, [0, 1]], f[q][:, [1, 2]], f[q][:, [2, 0]]]), 1)
        cnt = np.unique(e, axis=0, return_counts=True)[1]
        sheet[q] = (cnt == 1).mean() > 0.02
        c = m.v[F[q]].astype(float)
        c = c - c.reshape(-1, 3).mean(0)
        if (c[:, 0] * np.cross(c[:, 1], c[:, 2])).sum() < 0:
            F[q] = F[q][:, ::-1]
    F, sheet, mat = F[~gone], sheet[~gone], m.mat[~gone]
    w = vertex_normals(m.v, F)
    a = Mesh(m.v, F, m.n * np.where((m.n * w).sum(1, keepdims=True) < 0, -1, 1), m.uv, mat, m.names)
    return Mesh.join([a, flipped(Mesh(a.v, a.f[sheet], a.n, a.uv, a.mat[sheet], a.names))]) if sheet.any() else a


def coarse(m, cell):
    """vertices that share a cell become one, faces that collapse go; the two sides of a thin part keep normals of their own"""
    out = []
    for s in m.names:
        q = m.select([s])
        if not len(q.f):
            continue
        k = np.unique(np.floor(q.v / cell).astype(int), axis=0, return_inverse=True)[1].reshape(-1)
        n = k.max() + 1
        p = np.stack([np.bincount(k, q.v[:, i], n) for i in range(3)], 1) / np.bincount(k, minlength=n)[:, None]
        ax = np.abs(q.n).argmax(1)
        side = ax * 2 + (np.take_along_axis(q.n, ax[:, None], 1)[:, 0] > 0)
        u, first, j = np.unique(k * 6 + side, return_index=True, return_inverse=True)
        j = j.reshape(-1)
        nr = np.stack([np.bincount(j, q.n[:, i], len(u)) for i in range(3)], 1)
        nr /= np.maximum(np.linalg.norm(nr, axis=1, keepdims=True), 1e-9)
        g = k[q.f]
        ok = (g[:, 0] != g[:, 1]) & (g[:, 1] != g[:, 2]) & (g[:, 0] != g[:, 2])
        f = j[q.f[ok]]
        r = np.argmin(f, 1)
        f = np.stack([f[np.arange(len(f)), (r + i) % 3] for i in range(3)], 1)
        f = np.unique(f, axis=0)
        if len(f):
            out.append(Mesh(p[k[first]], f, nr, q.uv[first], names=[s]))
    return Mesh.join(out)


# ---------------------------------------------------------------- finished parts (tools/car/parts)
def other(name):
    """(mesh, label of every face, label names, pivots) of a part file, or None"""
    f = path('.cache', 'car', 'parts', name + '.npz')
    if '--own' in sys.argv:
        return None
    if not os.path.exists(f):
        sys.exit(f'{f} is missing. Run tools/car/parts/{name}.py first, or pass --own for a car with a simpler {name}.')
    z = np.load(f, allow_pickle=True)
    k = 'obj' if 'obj' in z else 'group'
    return (
        Mesh.load(f),
        z[k],
        [str(x) for x in z['objects' if k == 'obj' else 'groups']],
        json.loads(str(z['pivots'])) if 'pivots' in z else {},
    )


def piece(o, want):
    """the faces whose label passes the test"""
    m, lab, names, _ = o
    keep = np.isin(lab, [i for i, n in enumerate(names) if want(n)])
    u, inv = np.unique(m.f[keep], return_inverse=True)
    return Mesh(m.v[u], inv.reshape(-1, 3), m.n[u], m.uv[u], m.mat[keep], m.names)


def rounded(p, r, n=4):
    """polyline of (x, y) with its inner corners rounded"""
    p = np.asarray(p, float)
    out = [p[0]]
    for i in range(1, len(p) - 1):
        a, b = p[i - 1] - p[i], p[i + 1] - p[i]
        la, lb = np.linalg.norm(a), np.linalg.norm(b)
        d = min(r, la * 0.45, lb * 0.45)
        t = np.linspace(0, 1, n + 1)[:, None]
        A, B = p[i] + a / la * d, p[i] + b / lb * d
        out += list((1 - t) ** 2 * A + 2 * t * (1 - t) * p[i] + t * t * B)
    return np.array(out + [p[-1]])


# ---------------------------------------------------------------- wheels: right-hand side, origin in the wheel centre,
# axle along x, outer face at +x
def wheel(front, lod):
    W = SPEC['wheels']['front' if front else 'rear']
    hw, rf, rb, R, w = (
        W['between_flanges'] / 2,
        W['flange'] / 2,
        W['bead_seat'] / 2,
        W['tyre_diameter'] / 2,
        W['tyre_width'] / 2,
    )
    cx = SPEC['read']['front_wheel_centre_x' if front else 'rear_wheel_centre_x']
    hub = P['hub_f' if front else 'hub_r'][0] - cx
    n = (72, 40, 20)[lod]
    q = (5, 3, 1)[lod]
    half = np.array(
        [
            [hw + 0.004, rf - 0.004],
            [hw + 0.010, rf + 0.010],
            [w - 0.002, rf + 0.040],
            [w + 0.001, R - 0.046],
            [w - 0.009, R - 0.013],
            [w - 0.030, R - 0.0035],
            [w * 0.5, R - 0.0005],
        ]
    )
    half = rounded(half, 0.012, q) if lod < 2 else half
    cuts = (
        [
            [g + a, R - d]
            for g in ((0.040, -0.010, -0.060) if front else (0.045, -0.020, -0.080))
            for a, d in ((0.0050, 0.0002), (0.0042, 0.0055), (-0.0042, 0.0055), (-0.0050, 0.0002))
        ]
        if lod == 0
        else [[0, R]]
    )  # three grooves around the tread
    t = revolve(np.concatenate([half, cuts, half[::-1] * [-1, 1]]), n, 'rubber')
    c = t.v[t.f].mean(1)
    t.mat[:] = np.hypot(c[:, 1], c[:, 2]) < R - 0.017
    t.names = ['rubber', 'rubber_wall']
    parts = [t]
    lip = [
        [hw + 0.004, rf - 0.002],
        [hw + 0.009, rf - 0.002],
        [hw + 0.009, rf - 0.010],
        [hw + 0.002, rb - 0.006],
        [hw - 0.030, rb - 0.016],
        [-hw, rb - 0.020],
        [-hw - 0.006, rf],
    ]
    parts.append(flipped(revolve(rounded(lip, 0.004, 2) if lod < 2 else lip, n, 'wheel')))
    face = lambda u: (
        hub - 0.030 + (hw + 0.002 - hub + 0.030) * u**1.9
    )  # concave: the blades rise from the hub to the rim edge
    for arm in range(5):
        for sd in (-1, 1):
            a0 = arm * 2 * np.pi / 5 + np.pi / 2
            pol = lambda r, d: np.array([r * np.cos(a0 + sd * np.radians(d)), r * np.sin(a0 + sd * np.radians(d))])
            A, B = pol(0.056, 5), pol(rb - 0.010, 20.4)
            u = np.linspace(0, 1, (12, 6, 2)[lod])
            c = A + (B - A) * u[:, None]
            t = (B - A) / np.linalg.norm(B - A)
            o = np.array([-t[1], t[0]])
            wd = np.interp(u, [0, 0.15, 0.55, 0.88, 1], [0.021, 0.0165, 0.0125, 0.0145, 0.021])
            dp = np.interp(u, [0, 0.5, 1], [0.040, 0.030, 0.026])
            prof = (
                [(-1, -0.0045), (-0.72, 0), (0.72, 0), (1, -0.0045), (0.78, None), (-0.78, None)]
                if lod < 2
                else [(-1, 0), (1, 0), (0.8, None), (-0.8, None)]
            )
            G = np.stack(
                [
                    np.stack([face(u) + (z if z is not None else -dp), *(c + o * (wd * y)[:, None]).T], 1)
                    for y, z in prof
                ],
                1,
            )
            parts.append(strips(G, 'wheel'))
    cap = [[hub - 0.050, 0.068], [hub - 0.026, 0.066], [hub - 0.022, 0.060], [hub - 0.022, 0.047]]
    parts += [
        flipped(revolve(cap, n // 2, 'wheel')),
        flipped(
            revolve(
                [
                    [hub - 0.024, 0.046],
                    [hub - 0.002, 0.044],
                    [hub, 0.040],
                    [hub, 0.030],
                    [hub - 0.008, 0.026],
                    [hub - 0.008, 0],
                ],
                n // 2,
                'metal_dark',
            )
        ),
    ]
    # brake disc turns with the wheel
    rd, th = W['disc'] / 2, W['disc_thickness'] / 2
    dx = hub - 0.095
    parts += [
        flipped(revolve([[dx + th, rd], [dx + th, rd - 0.066]], n, 'disc')),
        flipped(revolve([[dx - th, rd], [dx + th, rd]], n, 'disc')),
        flipped(
            revolve(
                [[dx + th, rd - 0.062], [dx + th + 0.012, rd - 0.070], [dx + th + 0.016, 0.055]], n // 2, 'metal_dark'
            )
        ),
    ]
    m = Mesh.join(parts)
    s = -1 if front else 1  # front caliper behind the axle, rear one ahead of it
    r0, r1, x0, x1 = rd - 0.085, rd + 0.016, dx - 0.050, dx + 0.062
    a = np.radians(34 if front else 30)
    box = rounded([[x0, r0], [x0, r1], [x1, r1], [x1, r0]], 0.012, 3)
    cal_ = flipped(revolve(box, 10, 'caliper', -a, a))
    ends = [
        cal.grid_mesh(
            np.stack(
                [
                    np.stack([box[:, 0], box[:, 1] * np.cos(b), box[:, 1] * np.sin(b)], 1),
                    np.stack([box[:, 0], np.full(len(box), r0) * np.cos(b), np.full(len(box), r0) * np.sin(b)], 1),
                ]
            ),
            'caliper',
        )
        for b in (-a, a)
    ]
    k = Mesh.join([cal_, *ends])
    k.v = np.stack([k.v[:, 0], k.v[:, 2] * 1.0, k.v[:, 1] * -s], 1)
    k = Mesh(k.v, k.f, None, k.uv, k.mat, k.names)
    c = k.v.mean(0)
    w_ = np.cross(k.v[k.f[:, 1]] - k.v[k.f[:, 0]], k.v[k.f[:, 2]] - k.v[k.f[:, 0]])
    fc = k.v[k.f].mean(1)
    fl = (w_ * (fc - c)).sum(1) < 0
    k.f[fl] = k.f[fl][:, ::-1]
    k = Mesh(k.v, k.f, None, k.uv, k.mat, k.names)
    return m, k


# ---------------------------------------------------------------- ambient occlusion: depth pictures from many
# directions, no ray tracer needed
def bake_ao(groups, place, n=96, res=640):
    """share of the sky each vertex sees, the road below included. groups {name: Mesh}; place(name) -> list of functions that put its points into the car"""
    V, F, o, own = [], [], 0, {}
    for k, m in groups.items():
        for j, g in enumerate(place(k)):
            v, nr = g(m.v, m.n)
            if j == 0:
                own[k] = (o, len(v), nr)
            V.append(v)
            F.append(m.f.astype(np.int64)[: 0 if k.split('.')[1] in ('glass', 'lamp_lens') else None] + o)
            o += len(v)  # light falls through the windows
    V, F = np.concatenate(V).astype(np.float32), np.concatenate(F).astype(np.uint32)
    N = np.zeros_like(V)
    for a, c, nr in own.values():
        N[a : a + c] = nr
    i = np.arange(n) + 0.5
    y = 1 - 1.3 * i / n
    ph = i * 2.399963
    D = np.stack([np.sqrt(np.maximum(1 - y * y, 0)) * np.cos(ph), y, np.sqrt(np.maximum(1 - y * y, 0)) * np.sin(ph)], 1)
    see, tot = np.zeros(len(V)), np.zeros(len(V))
    Q = V + N * 0.006
    for d in D:
        a = np.cross(d, [0, 0, 1.0] if abs(d[2]) < 0.9 else [1.0, 0, 0])
        a /= np.linalg.norm(a)
        b = np.cross(d, a)
        p = np.stack([V @ a, V @ b], 1)
        lo, hi = p.min(0), p.max(0)
        s = (res - 8) / (hi - lo).max()
        z = V @ d
        z0 = z.min() - 1
        hit, tri, w = rasterise((p - lo) * s + 4, z - z0, F, res, res)
        buf = np.full(res * res, -1e9, np.float32)
        buf[hit] = (z[F[tri]] * w).sum(1)
        q = np.floor((np.stack([Q @ a, Q @ b], 1) - lo) * s + 4).astype(int)
        q = np.clip(q, 0, res - 1)
        up = np.maximum(N @ d, 0) * (1 if d[1] > 0 else 0.35)
        vis = buf[q[:, 1] * res + q[:, 0]] < Q @ d + 0.008
        under = d[1] < 0
        see += up * vis * (1.0 if not under else np.clip(V[:, 1] / 0.5, 0.1, 1))
        tot += up
    ao = np.clip(see / np.maximum(tot, 1e-6), 0, 1) ** 0.9
    return {k: ao[a : a + c] for k, (a, c, _) in own.items()}


# ---------------------------------------------------------------- the car
def body(k, lod, aero):
    grid = [(236, 78), (110, 38), (34, 12)][lod]
    seam = 0.0036
    full = shapely.box(k.S[0], 0, k.S[-1], KQ)
    out = []
    f, r = k.plane(C['blade_r_front']), k.plane(C['blade_r'])[::-1]
    blade = shapely.make_valid(
        shapely.Polygon(np.concatenate([f, [[f[-1, 0], 2 * KQ], [r[0, 0], 2 * KQ]], r]))
    )  # the fin behind the rear wheel, down to the lower edge
    top, low = C['plate_side'][0], C['plate_side'][-1]
    tail = C['centre'][C['centre'][:, 2] > 2]
    tail = tail[np.argsort(tail[:, 1])]
    q = np.linspace(0, 1, 12)[:, None]
    row = lambda p: (
        p * [1, 1, 0] * np.hstack([q, q * 0 + 1, q])
        + np.hstack([q * 0, q * 0, np.interp(p[1], tail[:, 1], tail[:, 2]) * (1 - q * q) + p[2] * q * q])
    )
    u = k.plane(np.concatenate([row(top), C['plate_side'], row(low)[::-1]]))
    recess = shapely.make_valid(
        shapely.Polygon(np.concatenate([u, [[k.S[-1] + 1, u[-1, 1]], [k.S[-1] + 1, u[0, 1]]]]))
        # the shell ends in a point behind the plate: without the last two corners a round piece of bumper stays standing
        # in front of it
    )
    floor = lambda X, n, d=1.0: np.stack(
        [X[:, 0], X[:, 1], X[:, 2] + (np.interp(X[:, 1], [low[1], top[1]], [low[2], top[2]]) - X[:, 2]) * d], 1
    )  # bottom of the recess that holds the number plate
    hub = [k.poly('corner_rear arch_f blade_f_front', True), k.poly('arch_r blade_r_front', True)]
    done_ = set(aero[2]) if aero and lod == 0 else set()  # openings that a finished part fills are left open: slot None
    outlet = (
        [(None, k.poly('vent_rear vent_in vent_front vent_out'), 0, None)]
        if 'hood_outlets' in done_
        else [
            ('plastic_black', k.poly('vent_rear vent_in vent_front vent_out'), 0.010, 'plastic_black'),
            ('mesh_black', k.poly('vent_step vent_lip vent_out vent_rear'), 0.040, 'plastic_black'),
        ]
    )
    # slot, polygon, metres below the shell, slot of the wall around it
    R = [
        ('plastic_black', k.poly('band_rear', True), 0, None),
        ('plastic_black', blade, 0, None),
        ('carbon', k.poly('cowl hood_side hood_front'), 0, None),
        ('paint', k.poly('ctr_stripe vent_front stripe_in'), 0, None),
        *outlet,
        ('plastic_black', k.poly('band_low pillar_in', True), 0, None),
        ('plastic_black', k.poly('pillar_out corner_rear'), 0, None),
        ('carbon', k.poly('ws_top roof_rail roof_rear'), 0, None),
        ('glass', k.poly('ws_base ws_side ws_top'), 0.002, 'rubber'),
        ('glass_dark', k.poly('roof_rear rwin_side rglass_low'), 0.002, 'rubber'),
        ('plastic_black', k.poly('rglass_low panel_rear'), 0.003, 'plastic_black'),
        ('paint_black', k.poly('lamp_up lamp_low'), 0.004, 'paint_black'),
        ('lamp_tail', k.poly('bar_red_up bar_red_low'), 0.002, 'paint_black'),
        ('glass', k.poly('dlo'), 0.004, 'rubber'),
        ('lamp_body', k.poly('head'), 0.030, 'lamp_body'),
        ('plastic_black', k.poly('louvre'), 0.010, 'plastic_black'),
        ('mesh_black', k.poly('intake'), 0.060, 'plastic_black'),
        (None, k.poly('mesh'), 0, None)
        if 'grille' in done_
        else ('mesh_black', k.poly('mesh'), 0.030, 'plastic_black'),
        ('lamp_turn', k.poly('marker'), 0.001, 'paint_black'),
        ('lamp_turn', k.line('drl', 0.013), 0.003, 'paint_black'),
        ('reflector', k.poly('reflector'), 0.003, 'plastic_black'),
    ]
    if lod == 0:
        R += [
            ('shutline', k.line(n, seam), 0.008, 'paint')
            for n in (
                'door_front',
                'door_rear',
                'hood_side',
                'hood_front',
                'cowl',
                'seam_front',
                'lidseam',
                'seam_rear',
            )
        ] + [
            ('shutline', k.line('handle', 0.002, closed=True), 0.004, 'paint'),
            ('paint_black', k.line('bpillar', 0.030), 0, None),
        ]
    panes = [k.poly('ws_base ws_side ws_top'), k.poly('roof_rear rwin_side rglass_low'), k.poly('dlo')]
    if (
        lod < 2
    ):  # one looks through these: ceramic edge band around the panes, clear lamp cover, lining of the shell inside
        whole = lambda p: shapely.union(p, shapely.transform(p, lambda q: q * [1, -1])).buffer(
            1e-4
        )  # both halves, so that no band runs along the middle of the car
        R += [
            ('glass_dark', shapely.difference(p, whole(p).buffer(-w)), 0.0015, None)
            for p, w in zip(panes, (0.030, 0.045, 0.012))
        ]
        out += [k.cut(shapely.intersection(k.poly('head'), full), 'lamp_lens', grid)]
        zone = shapely.difference(
            shapely.union(shapely.box(-1.0, 0, 1.75, 0.74 * KQ), shapely.box(-0.72, 0, 0.81, 0.955 * KQ)),
            shapely.union_all([whole(p).buffer(-0.012) for p in panes]),
        )
        deep = shapely.intersection(shapely.union_all([k.poly('intake'), k.poly('louvre')]), zone)
        out += [
            flipped(k.cut(p, 'interior_suede', [(118, 39), (55, 19)][lod], d))
            for p, d in ((shapely.difference(zone, shapely.union_all([*hub, deep])), 0.028), (deep, 0.080))
        ]  # behind the air intakes it lies deeper
        out += [
            k.rim(shapely.intersection(whole(p).buffer(-0.012), full), 'interior_black', 0.030, 0.003) for p in panes
        ]  # sill between glass and lining
    rest = shapely.difference(full, shapely.union_all(hub))
    done = []
    if lod < 2:
        q = shapely.intersection(rest, recess)
        rest = shapely.difference(rest, recess)
        out += [k.cut(q, 'plastic_black', grid, move=floor), k.rim(q, 'plastic_black', 1.0, move=floor)]
    for slot, p, d, wall in reversed(R):  # the last one in the list lies on top
        q = shapely.intersection(rest, p)
        rest = shapely.difference(rest, p)
        done.append((slot, q, d, wall))
    done.append(('paint', rest, 0, None))
    for slot, q, d, wall in done:
        g = shapely.get_parts(q)
        g = g[(shapely.get_type_id(g) == 3)]
        q = shapely.multipolygons(g[shapely.area(g) > 2e-7])
        if q.is_empty:
            continue
        if slot is None:
            out += [
                k.cut(q, 'underbody', [(118, 39), (55, 19), (22, 8)][lod], 0.19),
                k.rim(q, 'underbody', 0.19, 0.002),
            ]
            continue  # dark well behind a finished part, or one sees the road through its joints
        out.append(k.cut(q, slot, grid, d))
        if wall and d > 0 and lod < 2:
            out.append(k.rim(q, wall, d))
    # wheel housings: straight inwards from the measured edge, the painted lip first
    inw = lambda X, n, d=0.34: np.stack([np.maximum(X[:, 0] - d, 0.30), X[:, 1], X[:, 2]], 1)
    for h in hub:
        h = shapely.intersection(h, full)
        out += (
            [flipped(k.cut(h, 'interior_black', (44, 16), move=lambda X, n: inw(X, n, 0.36)))] if lod < 2 else []
        ) + [
            k.cut(h, 'underbody', [(118, 39), (55, 19), (22, 8)][lod], move=inw),
            k.rim(h, 'paint', 0.016, move=inw),
            k.rim(h, 'underbody', 0.34, 0.016, move=inw),
        ]
    shell = both(Mesh.join(out))
    g = [
        outside(
            Mesh.load(os.path.join(DATA, 'guide', n + '.npz')),
            (lambda lo, hi: hi[2] < -1.5) if n == 'lower' and 'splitter' in done_ else None,
        )
        for n in ('wing', 'mirrors', 'fins', 'lower')
        if not (aero and lod == 0 and n == 'wing')
    ] + ([piece(aero, lambda n: n != 'flap')] if aero and lod == 0 else [])
    return Mesh.join([shell, *g, lamps(lod)])


# ---------------------------------------------------------------- cabin: enough to look through the windows at
# something
def tube(p, r, n, slot, closed=False):
    """round tube along a polyline"""
    p = np.asarray(p, float)
    t = (np.roll(p, -1, 0) - np.roll(p, 1, 0)) if closed else np.gradient(p, axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    a = np.linspace(0, 2 * np.pi, n + 1)
    u = np.cross(t, [0, 1.0, 0])
    bad = np.linalg.norm(u, axis=1) < 0.2
    u[bad] = np.cross(t[bad], [1.0, 0, 0])
    u /= np.linalg.norm(u, axis=1, keepdims=True)
    w = np.cross(t, u)
    for i in range(1, len(p)):  # no twist from ring to ring
        q = u[i - 1] - t[i] * (u[i - 1] @ t[i])
        u[i] = q / np.linalg.norm(q)
        w[i] = np.cross(t[i], u[i])
    G = p[:, None] + r * (u[:, None] * np.cos(a)[None, :, None] + w[:, None] * np.sin(a)[None, :, None])
    G = np.concatenate([G, G[:1]]) if closed else G
    return outward(cal.grid_mesh(G, slot))


def outward(m):
    """faces of a closed or tubular part turned away from its own local middle"""
    c = m.v[m.f]
    w = np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0])
    return m if (w * m.n[m.f[:, 0]]).sum() >= 0 and vol(m) >= 0 else flipped(m)


def vol(m):
    a, b, c = (m.v[m.f[:, i]].astype(float) - m.v.mean(0) for i in range(3))
    return (a * np.cross(b, c)).sum()


def slab(path, half, thick, slot, x=0.0, n=9, dish=0.0):
    """cushion along a line (z, y): half width and thickness per station, edges rolled, middle dished"""
    p = np.asarray(path, float)
    t = np.gradient(p, axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    o = np.stack([-t[:, 1], t[:, 0]], 1)
    a = np.linspace(0, 2 * np.pi, 4 * n + 1)
    c, s = np.cos(a), np.sin(a)
    e = 0.35
    cx, sy = np.sign(c) * np.abs(c) ** e, np.sign(s) * np.abs(s) ** e
    half, thick = np.broadcast_to(half, len(p)), np.broadcast_to(thick, len(p))
    G = np.stack(
        [
            np.stack(
                [
                    x + h * cx,
                    p[i, 1] + o[i, 1] * (w * sy + dish * cx**2 * (sy > 0)),
                    p[i, 0] + o[i, 0] * (w * sy + dish * cx**2 * (sy > 0)),
                ],
                1,
            )
            for i, (h, w) in enumerate(zip(half, thick))
        ]
    )
    return outward(
        Mesh.join(
            [cal.grid_mesh(G, slot)]
            + [
                cal.grid_mesh(np.stack([G[j], np.repeat(G[j].mean(0)[None], 4 * n + 1, 0)][::d]), slot)
                for j, d in ((0, 1), (-1, -1))
            ]
        )
    )


def cabin(lod, have=()):
    """have: names of the finished objects; what they stand for is left out here"""
    q = (10, 6)[lod]
    out = []
    X = 0.66
    own = lambda *w: not any(a in n for a in w for n in have)
    # the tub stands outside all finished parts, so that no gap between their parts shows the road: floor, firewall,
    # bulkhead behind the seats, all drawn in beside the wheels. Grids, because occlusion is stored per vertex
    sheet = lambda a, b, c: orient(
        m := cal.grid_mesh(
            np.stack(
                [
                    np.stack(
                        [a + np.subtract(b, a) * i + np.subtract(c, a) * j for j in np.linspace(0, 1, 4 if lod else 8)]
                    )
                    for i in np.linspace(0, 1, 4 if lod else 8)
                ]
            ),
            'interior_black',
        ),
        np.array([0, 0.5, 0]) - m.v.mean(0),
    )
    y = 0.19
    out.append(sheet([-0.56, y, -1.06], [0.56, y, -1.06], [-0.56, y, 1.0]))
    for s in (-1, 1):
        out.append(sheet([s * 0.56, y, -0.70], [s * 0.845, y, -0.70], [s * 0.56, y, 0.80]))
        for (x0, z0), (x1, z1), top in (
            ((0, -1.06), (0.56, -1.06), 0.80),
            ((0.56, -1.06), (0.56, -0.70), 0.80),
            ((0.56, -0.70), (0.845, -0.70), 0.78),
            ((0, 1.0), (0.58, 1.0), 0.88),
            ((0.58, 1.0), (0.58, 0.80), 0.88),
            ((0.58, 0.80), (0.845, 0.80), 0.80),
        ):
            out.append(sheet([s * x0, y, z0], [s * x1, y, z1], [s * x0, top, z0]))
    x = np.linspace(-0.68, 0.68, 15)
    hump = 0.045 * np.exp(-(((x + 0.343) / 0.17) ** 2))
    prof = np.array(
        [
            [-0.93, 0.80],
            [-0.70, 0.855],
            [-0.52, 0.865],
            [-0.42, 0.850],
            [-0.395, 0.80],
            [-0.41, 0.72],
            [-0.47, 0.60],
            [-0.50, 0.42],
        ]
    )
    prof = rounded(prof, 0.03, 3)
    G = np.stack(
        [np.stack([x, y + hump * np.clip((z + 0.75) / 0.3, 0, 1) * (y > 0.78), np.full(15, z)], 1) for z, y in prof]
    )
    d = cal.grid_mesh(G, 'interior_suede')
    out += [d if d.n[:, 1].mean() > 0 else flipped(d)] if own('dash') else []
    if own('console'):
        out.append(
            slab([[-0.40, 0.52], [-0.10, 0.46], [0.25, 0.44], [0.50, 0.46]], 0.085, 0.06, 'interior_black', n=q)
        )  # tunnel
    for s in (-1, 1) if own('seat') else ():  # bucket seats, head rest in the shell
        out.append(
            slab(
                [
                    [-0.16, 0.36],
                    [-0.06, 0.345],
                    [0.12, 0.32],
                    [0.28, 0.31],
                    [0.36, 0.36],
                    [0.42, 0.50],
                    [0.48, 0.70],
                    [0.535, 0.88],
                    [0.565, 1.00],
                    [0.575, 1.055],
                ],
                [0.19, 0.225, 0.235, 0.23, 0.225, 0.235, 0.25, 0.20, 0.135, 0.10],
                [0.05, 0.06, 0.06, 0.06, 0.06, 0.055, 0.05, 0.045, 0.04, 0.03],
                'interior_black',
                s * 0.36,
                q,
                0.05,
            )
        )
        out.append(
            slab(
                [[-0.10, 0.425], [0.10, 0.39], [0.27, 0.385], [0.36, 0.44], [0.41, 0.56], [0.46, 0.74]],
                0.13,
                0.02,
                'interior_fabric',
                s * 0.36,
                q,
            )
        )
    if not own('cage'):
        return Mesh.join(out)
    hoop = rounded(
        np.array(
            [
                [-0.60, 0.30, 0.66],
                [-0.585, 0.80, 0.70],
                [-0.47, 1.115, 0.74],
                [0, 1.15, 0.75],
                [0.47, 1.115, 0.74],
                [0.585, 0.80, 0.70],
                [0.60, 0.30, 0.66],
            ]
        ),
        0.14,
        6,
    )
    out += [
        tube(hoop, 0.020, q, 'interior_cage'),
        tube([[-0.55, 0.42, 0.67], [0.40, 1.12, 0.745]], 0.019, q, 'interior_cage'),
        tube([[0.55, 0.42, 0.67], [-0.40, 1.12, 0.745]], 0.019, q, 'interior_cage'),
    ] + [tube([[s * 0.50, 1.06, 0.74], [s * 0.50, 0.85, 1.25]], 0.019, q, 'interior_cage') for s in (-1, 1)]
    return Mesh.join(out)


def steering():
    """rim in the x-y plane, origin in its middle, face towards the driver (+z)"""
    R = SPEC['read']['steering_wheel']['diameter'] / 2 - 0.015
    a = np.linspace(0, 2 * np.pi, 41)[:-1]
    out = [
        tube(
            np.stack([R * np.cos(a), R * np.sin(a) * np.where(np.sin(a) < 0, 0.94, 1), 0 * a], 1),
            0.0155,
            10,
            'interior_suede',
            True,
        )
    ]
    out += [
        outward(
            slab(
                [[-0.012, -0.045], [-0.018, 0.0], [-0.012, 0.045]], [0.052, 0.062, 0.052], 0.022, 'interior_black', n=6
            )
        )
    ]
    bar = lambda p, q, w: outward(
        strips(
            np.stack(
                [
                    np.array([[-w, 0, 0.004], [w, 0, 0.004], [w, 0, -0.008], [-w, 0, -0.008]])
                    @ np.array([[-(q - p)[1], (q - p)[0], 0], [0, 0, 0], [0, 0, 1.0]])
                    / np.array([np.linalg.norm(q - p), np.linalg.norm(q - p), 1])
                    + [*c, -0.012]
                    for c in (p, q)
                ]
            ),
            'interior_metal',
        )
    )
    out += [
        bar(np.array([0.03, 0.0]), np.array([R, 0.01]), 0.016),
        bar(np.array([-0.03, 0.0]), np.array([-R, 0.01]), 0.016),
        bar(np.array([0.0, -0.03]), np.array([0.0, -R * 0.94]), 0.014),
    ]
    return Mesh.join(out)


def straight(m, piv):
    """a steering wheel as it stands in the car -> its own frame: origin in the middle, face towards +z, twelve o'clock up"""
    p, a, up = (np.array(piv[n], float) for n in ('point', 'axis', 'up'))
    t = np.arctan2(a[1], a[2])
    M = np.array([[1, 0, 0], [0, np.cos(t), -np.sin(t)], [0, np.sin(t), np.cos(t)]])
    u = M @ up
    b = np.arctan2(u[0], u[1])
    M = np.array([[np.cos(b), -np.sin(b), 0], [np.sin(b), np.cos(b), 0], [0, 0, 1.0]]) @ M
    return Mesh((m.v - p) @ M.T, m.f, m.n @ M.T, m.uv, m.mat, m.names), dict(
        part='steering', pivot=np.round(p, 4).tolist(), tilt=round(float(np.degrees(t)), 2)
    )


def frame_of(c):
    """centre and axes of a nearly flat closed curve: right, up, outward"""
    p = resample(c, 200, closed=True)
    o = p.mean(0)
    w = np.linalg.svd(p - o)[2][2]
    w = w * np.sign(w @ (o - [0.2, 0.5, 0]))
    r = np.cross([0, 1.0, 0], w)
    r /= np.linalg.norm(r)
    return o, r, np.cross(w, r), w


def lamps(lod):
    """headlamps: a projector and four daylight elements in the dark bowl; rear light clusters"""
    o, r, u, w = frame_of(C['head'])
    n = (24, 14, 8)[lod]
    out = []

    def at(a, b, d):
        return o + r * a + u * b + w * d

    a = np.linspace(0, 2 * np.pi, n + 1)

    def dome(cx, cy, rad, d0, h, slot):
        G = np.stack(
            [
                at(cx, cy, d0 + h * np.sin(t))
                + (r[None] * np.cos(a)[:, None] + u[None] * np.sin(a)[:, None]) * rad * np.cos(t)
                for t in np.linspace(0, np.pi / 2, 5)
            ]
        )
        return cal.grid_mesh(G, slot)

    out += [
        dome(0, 0.004, 0.036, -0.024, 0.012, 'lamp_low'),
        cal.grid_mesh(
            np.stack(
                [
                    at(0, 0.004, d) + (r[None] * np.cos(a)[:, None] + u[None] * np.sin(a)[:, None]) * q
                    for q, d in ((0.047, -0.030), (0.045, -0.020), (0.037, -0.018))
                ]
            ),
            'chrome',
        ),
    ]
    for sx, sy in ((-1, 1), (1, 1), (1, -1), (-1, -1)):
        c = np.array([sx * 0.062, sy * 0.037 + 0.004])
        e = np.array([0.017, 0.0085])
        q = np.array([[-1, -1], [1, -1], [1, 1], [-1, 1]]) * e
        G = np.stack(
            [np.stack([at(*(c + p * s), d) for p in q]) for s, d in ((1.06, -0.030), (1, -0.012), (0.93, -0.010))]
        )
        out += [strips(G, 'lamp_drl'), Mesh(G[-1], [[0, 1, 2], [0, 2, 3]], None, names=['lamp_drl'])]
    return both(Mesh.join([orient(m, w) for m in out]))


def orient(m, w):
    """turns the faces of a small part toward direction w where they point away on the whole"""
    t = np.cross(m.v[m.f[:, 1]] - m.v[m.f[:, 0]], m.v[m.f[:, 2]] - m.v[m.f[:, 0]]).sum(0) @ w
    return m if t >= 0 else flipped(m)


def main(out):
    t0 = time.time()
    k = Shell()
    G = {}
    cx = [SPEC['read']['front_wheel_centre_x'], SPEC['read']['rear_wheel_centre_x']]
    hubs = [np.array([cx[0], P['hub_f'][1], ZF]), np.array([cx[1], P['hub_r'][1], ZR])]
    aero, room = other('aero'), other('interior')
    W = load('interior')['wheel']
    if aero:
        h = load('aero')['flap']
        hinge, up = np.array(h['pivot'], float), h['up']
        flap = piece(aero, lambda n: n == 'flap')
    else:
        te = lambda n: C[n][0] - C['wing_flap_le'][0]
        ang = lambda v: np.arctan2(v[1], v[2])
        hinge, up = (
            C['wing_flap_le'][0] * [0, 1, 1] + [0, -0.004, 0.004],
            round(float(ang(te('wing_flap_te_up')) - ang(te('wing_flap_te'))), 4),
        )
        flap = outside(Mesh.load(os.path.join(DATA, 'guide', 'flap.npz')))
    flap.v = (flap.v - hinge).astype(np.float32)
    have = room[2] if room else ()
    steer, sinfo, needles, shows = steering(), dict(part='steering', pivot=W['centre'], tilt=W['tilt']), {}, {}
    if room:
        piv = room[3]
        steer, sinfo = straight(piece(room, lambda n: n == 'steering' or 'paddle' in n), piv['steering'])
        for n in ('rev', 'stopwatch'):
            if 'needle_' + n in piv:
                q = piece(room, lambda x: x == 'needle_' + n)
                q.v = (q.v - np.array(piv['needle_' + n]['point'])).astype(np.float32)
                needles[n] = (
                    q,
                    dict(
                        part='needle_' + n,
                        pivot=np.round(piv['needle_' + n]['point'], 5).tolist(),
                        axis=np.round(piv['needle_' + n]['axis'], 5).tolist(),
                        turn={'rev': -4.14e-4, 'stopwatch': -2 * np.pi / 60}[n],
                    ),
                )
        for n in have:
            if n.startswith('display_'):
                q = piece(room, lambda x: x == n)
                shows[n[8:]] = dict(
                    quad=[
                        np.round(q.v[((q.uv - c) ** 2).sum(1).argmin()], 5).tolist()
                        for c in ((0, 0), (1, 0), (1, 1), (0, 1))
                    ]
                )
    else:  # flat faces about the measured hub of the rev counter
        h = np.array(load('interior')['points']['tach_hub']['p'], float)
        y = np.array([0, 0.989, -0.148])
        quad = lambda c, w, h_: dict(
            quad=[
                np.round(c + np.array([a * w / 2, 0, 0]) + y * b * h_ / 2, 5).tolist()
                for a, b in ((-1, 1), (1, 1), (1, -1), (-1, -1))
            ]
        )
        shows = dict(
            rev_counter=quad(h, 0.104, 0.104),
            cluster_left=quad(h - [0.134, 0, 0], 0.120, 0.078),
            cluster_right=quad(h + [0.134, 0, 0], 0.120, 0.078),
            centre=quad(np.array([0.036, 0.779, -0.4705]), 0.256, 0.096),
        )
    for lod in range(3):
        parts = dict(body=body(k, lod, aero), flap=flap)
        parts['wheel_f'], parts['hub_f'] = wheel(True, lod)
        parts['wheel_r'], parts['hub_r'] = wheel(False, lod)
        if lod < 2:
            parts['interior'] = Mesh.join(
                [cabin(lod, have if lod == 0 else ())]
                + (
                    [piece(room, lambda n: not (n == 'steering' or n.split('_')[0] in ('paddle', 'needle', 'display')))]
                    if room and lod == 0
                    else []
                )
            )
        if lod == 0:
            parts['steering'] = steer
            parts.update({i['part']: q for q, i in needles.values()})
        for n, m in parts.items():
            m = m if lod == 0 else coarse(m, (0.011, 0.034)[lod - 1])
            parts[n] = m
            for s in m.names:
                q = m.select([s])
                if len(q.f):
                    G[f'{n}.{s}.{lod}'] = q
        print(f'  lod {lod}: ' + ', '.join(f'{n} {len(m.f)}' for n, m in parts.items()), '%.1f s' % (time.time() - t0))

    def place(name):
        p = name.split('.')[0]
        idn = lambda v, n: (v, n)
        if p in ('body', 'interior'):
            return [idn]
        if p == 'steering':
            t = np.radians(sinfo['tilt'])
            M = np.array([[1, 0, 0], [0, np.cos(t), np.sin(t)], [0, -np.sin(t), np.cos(t)]])
            c = np.array(sinfo['pivot'])
            return [lambda v, n: (v @ M.T + c, n @ M.T)]
        if p == 'flap':
            return [lambda v, n: (v + hinge, n)]
        if p.startswith('needle_'):
            c = np.array(needles[p[7:]][1]['pivot'])
            return [lambda v, n: (v + c, n)]
        h = hubs[p.endswith('_r')]
        return [lambda v, n: (v + h, n), lambda v, n: ((v + h) * [-1, 1, 1], n * [-1, 1, 1])]

    if '--npz' in sys.argv:  # the whole car as one mesh for tools/car/eval.py
        for lod in range(3):
            Mesh.join(
                [
                    Mesh(*g(m.v, m.n)[:1], m.f if i == 0 else m.f[:, ::-1], g(m.v, m.n)[1], m.uv, m.mat, m.names)
                    for n, m in G.items()
                    if n.endswith(f'.{lod}')
                    for i, g in enumerate(place(n))
                ]
            ).save(path('.cache', 'car', 'rt', f'gt3rs{lod}.npz'), True)
        if '--only' in sys.argv:
            return
    ao = {}
    for lod in range(3):
        ao.update(bake_ao({n: m for n, m in G.items() if n.endswith(f'.{lod}')}, place, (128, 64, 48)[lod]))
    o, r, u, w = frame_of(C['head'])
    lamp = lambda p, d: dict(
        pos=np.round(p, 4).tolist(), dir=np.round(np.asarray(d, float) / np.linalg.norm(d), 4).tolist()
    )
    wr = lambda j: dict(
        part='wheel_' + 'fr'[j],
        hub='hub_' + 'fr'[j],
        radius=SPEC['wheels'][['front', 'rear'][j]]['tyre_diameter'] / 2,
        width=SPEC['wheels'][['front', 'rear'][j]]['tyre_width'],
    )
    S = C['plate_side']
    nose = C['centre'][C['centre'][:, 2] < -1.9]
    nose = nose[np.argsort(nose[:, 1])]
    at = lambda y: np.interp(y, nose[:, 1], nose[:, 2])
    y0, lean = 0.428, (at(0.500) - at(0.356)) / 0.144
    back = (S[0, 2] - S[-1, 2]) / (S[0, 1] - S[-1, 1])
    front = (
        min(at(y) - lean * (y - y0) for y in np.linspace(0.352, 0.504, 9)) - 0.004
    )  # number plates: the rear one in its recess, the front one touching the bumper
    side = dict(
        version=1,
        name='GT3 RS from the measured guide shell',
        lod=[14, 45, 260],
        wheels=[dict(wr(j), pos=np.round(hubs[j] * [s, 1, 1], 4).tolist(), side=s) for j in (0, 1) for s in (-1, 1)],
        flap=dict(part='flap', pivot=np.round(hinge, 4).tolist(), axis=[1, 0, 0], up=up),
        eye=SPEC['read']['eye'],
        steering=sinfo,
        displays=shows,
        needles={n: i for n, (q, i) in needles.items()},
        lights=dict(
            low=lamp(o + w * 0.01, [0, -0.02, -1]),
            high=lamp(o + w * 0.01, [0, 0, -1]),
            drl=lamp(o + w * 0.02, w),
            tail=lamp([0.62, 0.785, 2.06], [0.15, 0, 1]),
            brake=lamp([0.66, 0.775, 2.03], [0.15, 0, 1]),
            centre_brake=lamp([0, 0.785, 2.17], [0, 0.1, 1]),
            turn_f=lamp(C['marker'].mean(0), [0.7, 0, -0.7]),
            turn_r=lamp([0.76, 0.77, 1.86], [0.6, 0, 0.8]),
            reverse=lamp([0.45, 0.775, 2.12], [0, -0.1, 1]),
        ),
        plates=[
            dict(
                pos=[0, round(float(S[:, 1].mean()), 4), round(float(S[:, 2].mean()) + 0.019, 4)],
                normal=[0, round(float(-back), 4), 1],
                size=[0.305, 0.152],
            ),
            dict(pos=[0, y0, round(float(front), 4)], normal=[0, round(float(lean), 4), -1], size=[0.305, 0.152]),
        ],
    )
    n, info = export_pack(out, {a: (m, ao[a]) for a, m in G.items()}, dict(car=side))
    json.dump(side, open(out[:-5] + '.json', 'w'), indent=1)
    tri = [sum(i['tris'] for a, i in info.items() if a.endswith(f'.{l}')) for l in range(3)]
    print(f'{out}: {n / 1e6:.2f} MB, triangles per level (each wheel once) {tri}, {time.time() - t0:.1f} s')


if __name__ == '__main__':
    main(next((os.path.abspath(a) for a in sys.argv[1:] if a.endswith('.pack')), path('public', 'car', 'gt3rs.pack')))
