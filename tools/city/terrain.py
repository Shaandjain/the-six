"""Ground elevation for the city.
  terrain.py fuse      surveyed pole bases + lowest building corners + DEM  ->  .cache/stage/roads/h0.npz   (natural ground, bridges removed)
  terrain.py conform   h0 + solved road profiles (net.npz)                  ->  .cache/stage/terrain.npz    (what the meshes stand on), and net.npz again with heights read from it
Use from Python:  from terrain import Field;  H = Field.load();  y = H(x, z)          (arrays, metres, y = ASL - 75, sidewalk / lawn level)
terrain.npz holds three fields on one grid: h = the ground, bent to every street; hp = the same without the underpasses (land above their retaining walls);
hr = bed of the railway corridor. The road surface is h - CURB_H + crown(distance to the curb). dip marks the stations of net.pts that lie in an underpass.
fine and fine_at are corrections of h with 1 m between their nodes, at bridge ends and other places too tight for the grid of 4 m; Field.load adds them.
The public DEM is a 30 m product with buildings in it and is several metres off around Yorkville and Church. The City's pole survey gives the ground to about
0.1 m every 30 m along every street, so the DEM only decides ravines, parks and railway land."""

import collections, os, sys, time
import numpy as np, scipy.sparse as sp
from scipy import ndimage
import config as c
from config import ROADS_DIR, STAGE, Y0

X0, Z0, STEP, W, H = -4480.0, -3904.0, 4.0, 1921, 1569  # field grid, node-centred
FINE = 16  # side of a refined block in metres

ROADLIKE = (
    'motorway',
    'motorway_link',
    'primary',
    'primary_link',
    'secondary',
    'secondary_link',
    'tertiary',
    'tertiary_link',
    'residential',
    'unclassified',
    'living_street',
    'service',
    'cycleway',
    'path',
)


def ease(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


class Field:
    """Height on a regular grid, bicubic (Catmull-Rom) lookup: C1, exact at the nodes. Beyond the grid the level at its edge goes on. fine = (block index map, blocks [n, 17, 17]), see refine()."""

    def __init__(s, h, x0=X0, z0=Z0, step=STEP, fine=None):
        s.h, s.x0, s.z0, s.step, s.fine = np.asarray(h, np.float64), x0, z0, step, fine

    @staticmethod
    def load(name=f'{STAGE}/terrain.npz', key='h'):
        d = np.load(name)
        return Field(
            d[key],
            *d['grid'],
            fine=(d['fine_at'], d['fine'].astype(np.float64)) if key == 'h' and 'fine' in d.files else None,
        )

    def save(s, name, **more):
        np.savez_compressed(name, h=s.h.astype(np.float32), grid=np.array([s.x0, s.z0, s.step]), **more)

    def __call__(s, x, z):
        n, m = s.h.shape
        u = np.clip((np.asarray(x, np.float64) - s.x0) / s.step, 1, m - 2)
        v = np.clip((np.asarray(z, np.float64) - s.z0) / s.step, 1, n - 2)
        i = np.minimum(np.floor(u).astype(np.int64), m - 3)
        j = np.minimum(np.floor(v).astype(np.int64), n - 3)
        a, b = u - i, v - j
        k = lambda t: (
            ((-0.5 * t + 1.0) * t - 0.5) * t,
            (1.5 * t - 2.5) * t * t + 1.0,
            ((-1.5 * t + 2.0) * t + 0.5) * t,
            (0.5 * t - 0.5) * t * t,
        )
        A, B = k(a), k(b)
        y = sum(B[q] * sum(A[p] * s.h[j + q - 1, i + p - 1] for p in range(4)) for q in range(4))
        return y if s.fine is None else y + s.correction(x, z)

    def correction(s, x, z):
        at_, V = s.fine
        u, v = np.ravel(np.asarray(x, np.float64)) - s.x0, np.ravel(np.asarray(z, np.float64)) - s.z0
        n, m = at_.shape
        i, j = np.floor(u / FINE).astype(np.int64), np.floor(v / FINE).astype(np.int64)
        on = (i >= 0) & (j >= 0) & (i < m) & (j < n)
        b = np.full(len(u), -1)
        b[on] = at_[j[on], i[on]]
        k = np.flatnonzero(b >= 0)
        out = np.zeros(len(u))
        if len(k):
            u, v, b = u[k] - i[k] * FINE, v[k] - j[k] * FINE, b[k]
            p, q = u.astype(np.int64), v.astype(np.int64)
            f, g = u - p, v - q
            out[k] = (V[b, q, p] * (1 - f) + V[b, q, p + 1] * f) * (1 - g) + (
                V[b, q + 1, p] * (1 - f) + V[b, q + 1, p + 1] * f
            ) * g
        return out.reshape(np.shape(x))


def dem():
    """Terrarium tiles -> function (x, z) -> y."""
    from PIL import Image

    q = [tuple(map(int, l.split())) for l in open(f'{c.RAW}/terrain/list.txt')]
    tx, ty = min(a for a, _ in q), min(b for _, b in q)
    n = max(a for a, _ in q) - tx + 1
    m = max(b for _, b in q) - ty + 1
    M = np.zeros((256 * m, 256 * n))
    for a, b in q:
        p = np.asarray(Image.open(f'{c.RAW}/terrain/14_{a}_{b}.png').convert('RGB')).astype(np.float64)
        M[(b - ty) * 256 : (b - ty + 1) * 256, (a - tx) * 256 : (a - tx + 1) * 256] = (
            p[..., 0] * 256 + p[..., 1] + p[..., 2] / 256 - 32768
        )

    def f(x, z):
        la, lo = c.w2ll(x, z)
        r = np.radians(la)
        u = ((lo + 180) / 360 * 2**14 - tx) * 256 - 0.5
        v = ((1 - np.log(np.tan(r) + 1 / np.cos(r)) / np.pi) / 2 * 2**14 - ty) * 256 - 0.5
        return ndimage.map_coordinates(M, [np.ravel(v), np.ravel(u)], order=1, mode='nearest').reshape(np.shape(x)) - Y0

    return f


def _bend(h, k2):
    """Gradient of the thin-plate energy sum k2 * (hxx^2 + 2 hxz^2 + hzz^2) on the grid (k2 = weight / step^2, scalar)."""
    o = np.zeros_like(h)
    d = h[:, 2:] - 2 * h[:, 1:-1] + h[:, :-2]
    o[:, 2:] += d
    o[:, 1:-1] -= 2 * d
    o[:, :-2] += d
    d = h[2:] - 2 * h[1:-1] + h[:-2]
    o[2:] += d
    o[1:-1] -= 2 * d
    o[:-2] += d
    d = 2 * (h[1:, 1:] - h[1:, :-1] - h[:-1, 1:] + h[:-1, :-1])
    o[1:, 1:] += d
    o[1:, :-1] -= d
    o[:-1, 1:] -= d
    o[:-1, :-1] += d
    return o * k2


def fit(
    x,
    z,
    y,
    w,
    bend,
    init=None,
    levels=(64, 32, 16, 8, 4),
    robust=None,
    iters=(400, 250, 200, 160, 140),
    log=False,
    floor=0.0,
):
    """Smoothest surface through weighted samples: min sum w (h(x,z) - y)^2 + bend * integral |D2 h|^2. Coarse to fine with preconditioned conjugate gradients.
    robust = (scale in metres, rounds): Geman-McClure reweighting done on the coarser levels, never below `floor` of the given weight. Returns the field and the final weights."""
    h = None
    ww = w.copy()
    for L, step in enumerate(levels):
        k = int(step / STEP)
        m, n = (W - 1) // k + 1, (H - 1) // k + 1
        u = np.clip((x - X0) / step, 0, m - 1.001)
        v = np.clip((z - Z0) / step, 0, n - 1.001)
        i, j = u.astype(np.int64), v.astype(np.int64)
        a, b = u - i, v - j
        N = len(x)
        r = np.arange(N)
        A = sp.csr_matrix(
            (
                np.concatenate([(1 - a) * (1 - b), a * (1 - b), (1 - a) * b, a * b]),
                (np.tile(r, 4), np.concatenate([j * m + i, j * m + i + 1, (j + 1) * m + i, (j + 1) * m + i + 1])),
            ),
            shape=(N, m * n),
        )
        if h is None:
            h = (
                np.full((n, m), np.average(y, weights=w))
                if init is None
                else ndimage.zoom(init.h, (n / init.h.shape[0], m / init.h.shape[1]), order=1)
            )
        else:
            gz, gx = np.mgrid[0:n, 0:m]
            h = ndimage.map_coordinates(
                h, [gz * step / levels[L - 1], gx * step / levels[L - 1]], order=3, mode='nearest'
            )
        At = A.T.tocsr()
        k2 = bend / step**2
        rounds = robust[1] if robust and step >= 16 else 1
        for q in range(rounds):
            if robust and (q or L):
                e = A @ h.ravel() - y
                ww = w * np.maximum(floor, 1 / (1 + (e / robust[0]) ** 2) ** 2)
            rhs = At @ (ww * y)
            M = 1 / (At.power(2) @ ww + 20 * k2 + 1e-9)
            f = lambda p: (
                At @ (ww * (A @ p)) + _bend(p.reshape(n, m), k2).ravel()
            )  # the normal matrix itself would take a gigabyte at 4 m
            X = h.ravel().copy()
            R = rhs - f(X)
            S = M * R
            p = S.copy()
            rs = R @ S
            r0 = rs
            for it in range(iters[L] // (rounds if q < rounds - 1 else 1)):
                Ap = f(p)
                al = rs / (p @ Ap)
                X += al * p
                R -= al * Ap
                S = M * R
                rn = R @ S
                p = S + rn / rs * p
                rs = rn
                if rs < 1e-9 * r0:
                    break
            h = X.reshape(n, m)
        if log:
            print(
                f'  level {step} m: {it + 1} iterations, residual {np.sqrt(np.average((A @ h.ravel() - y) ** 2, weights=ww)):.3f} m',
                flush=True,
            )
    return Field(h), ww


def deck_mask():
    """Plan area under and on every bridge or elevated way (road and rail): poles there may stand on the deck. On an expressway they stand up to 18 m from the line on the map."""
    import shapely

    g = []
    half = lambda k: (
        4 if k in ('footway', 'cycleway', 'path', 'steps') else 19 if k in ('motorway', 'motorway_link') else 11
    )
    for src in ('roads', 'rail'):
        for _, t, q, _ in c.ways(src):
            if (
                (t.get('bridge', 'no') != 'no' or t.get('layer', '0') in ('1', '2', '3', '4'))
                and (t.get('highway') or t.get('railway') in ('rail', 'tram', 'construction'))
                and not t.get('indoor')
            ):
                g.append(shapely.LineString(q).buffer(half(t.get('highway')), cap_style='flat'))
    return shapely.union_all(g)


def fuse():
    import shapely

    t = time.time()
    px, pz, py, kind = c.poles()
    B = c.building_bases()
    D = dem()
    mask = deck_mask()
    shapely.prepare(mask)
    ok = (px > X0 + 8) & (px < X0 + W * STEP - 8) & (pz > Z0 + 8) & (pz < Z0 + H * STEP - 8) & (py > -3) & (py < 95)
    px, pz, py = px[ok], pz[ok], py[ok]
    amb = shapely.contains_xy(mask, px, pz)
    k = (
        (B[:, 0] > X0 + 8)
        & (B[:, 0] < X0 + W * STEP - 8)
        & (B[:, 1] > Z0 + 8)
        & (B[:, 1] < Z0 + H * STEP - 8)
        & (np.maximum(B[:, 5] - B[:, 3], B[:, 6] - B[:, 4]) < 60)
    )
    B = B[k]
    bamb = shapely.contains_xy(mask, B[:, 0], B[:, 1])
    # DEM samples every 24 m, only where the survey is silent within 45 m
    gx, gz = np.meshgrid(np.arange(X0 + 10, X0 + (W - 1) * STEP, 24.0), np.arange(Z0 + 10, Z0 + (H - 1) * STEP, 24.0))
    gx, gz = gx.ravel(), gz.ravel()
    from scipy.spatial import cKDTree

    d, _ = cKDTree(np.r_[np.c_[px, pz], B[:, :2]]).query(np.c_[gx, gz])
    far = d > 45
    gx, gz, d = gx[far], gz[far], d[far]
    gy = D(gx, gz)
    x, z, y = np.r_[px, B[:, 0], gx], np.r_[pz, B[:, 1], gz], np.r_[py, B[:, 2] + 0.3, gy]
    w = np.r_[np.where(amb, 1e-6, 1 / 0.12**2), np.where(bamb, 1e-6, 1 / 0.5**2), 1 / (1.0 + 120 / d) ** 2]
    # a low or high pole that agrees with two neighbours and stands by a road is a ravine or an embankment, not an
    # error: it keeps a third of its weight.
    # Poles on parking-garage roofs and on the Gardiner ramps east of the Don (demolished 2021) are dropped.
    T = cKDTree(np.c_[x, z])
    dd, ii = T.query(np.c_[x, z], k=9)
    sup = ((np.abs(y[ii[:, 1:]] - y[:, None]) < 0.7 + 0.03 * dd[:, 1:]) & (dd[:, 1:] < 60)).sum(1) >= 2
    pt = shapely.points(x, z)
    bl = shapely.STRtree([shapely.Polygon(q) for _, t_, q, _ in c.ways('buildings') if 'building' in t_ and len(q) > 3])
    inside = np.zeros(len(x), bool)
    inside[np.unique(bl.query(pt, predicate='within')[0])] = True
    rd = shapely.STRtree([shapely.LineString(q) for _, t_, q, _ in c.ways('roads') if t_.get('highway') in ROADLIKE])
    near = np.zeros(len(x), bool)
    near[np.unique(rd.query(pt, predicate='dwithin', distance=20.0)[0])] = True
    n = len(px)
    gone = (x > 1900) & (x < 3200) & (z > 860) & (z < 1090) & (y > 5)
    bad = (inside | gone) & (np.arange(len(x)) < n)
    w[bad] = 1e-6
    floor = np.where(sup & near & ~bad & (np.arange(len(x)) < n), 0.35, 0.0)
    F, ww = fit(x, z, y, w, 3000.0, robust=(0.9, 4), log=True, floor=floor)
    # second pass: poles inside the deck mask that agree with the ground are ground after all
    e = F(x, z) - y
    amb2 = np.r_[amb, bamb, np.zeros(len(gx), bool)]
    w2 = np.where(amb2 & ~bad & (np.abs(e) < 0.8), 1 / 0.3**2, w)
    F, ww = fit(
        x, z, y, w2, 3000.0, init=F, levels=(16, 8, 4), iters=(200, 160, 160), robust=(0.7, 3), log=True, floor=floor
    )
    e = F(x, z) - y
    g = ~amb & ~bad[:n]
    print(
        'poles',
        n,
        'residual pct 5/25/50/75/95',
        np.percentile(e[:n][g], [5, 25, 50, 75, 95]).round(3),
        ' rejected',
        int((np.abs(e[:n][g]) > 0.7).sum()),
        ' bases',
        np.percentile(e[n : n + len(B)], [5, 25, 50, 75, 95]).round(2),
        f' {time.time() - t:.0f}s',
    )
    F.save(f'{ROADS_DIR}/h0.npz')


def crown(d):
    """Height of the road surface above its gutter line, d metres from the nearest curb: a parabola, 13 cm at 6.5 m, flat beyond."""
    t = 1 - np.clip(np.asarray(d) / 6.5, 0, 1)
    return c.CROWN * 6.5 * (1 - t * t)


# ------------------------------------------------------------------------------------------------ the ground meets the
# streets
# points along streets: place, right-hand normal, half width, curb-top level, rank (the lower one rules inside an
# intersection), index of the street, slope to its left and right, in an underpass or not
Stations = collections.namedtuple('Stations', 'P R hw top rank own lean dip')
# samples across a street: offset in half widths, metres beyond the curb, how closely the ground follows
ROWS = (
    (0, 0, 0.02),
    (-0.5, 0, 0.025),
    (0.5, 0, 0.025),
    (-1, 0, 0.025),
    (1, 0, 0.025),
    (-1, 1.6, 0.05),
    (1, 1.6, 0.05),
    (-1, 3.4, 0.09),
    (1, 3.4, 0.09),
)
DENSE = *((u / 4, 0, 0.012) for u in range(-4, 5)), (-1, 1.6, 0.03), (1, 1.6, 0.03), (-1, 3.4, 0.08), (1, 3.4, 0.08)
LEAN, TWIST = (
    0.05,
    0.09,
)  # the most a street leans sideways for the smaller one that crosses it, and for the larger one that it joins


def pack(rows):
    a = np.concatenate(rows)
    return Stations(a[:, :2], a[:, 2:4], a[:, 4], a[:, 5], a[:, 6], a[:, 7], a[:, 8:10], a[:, 10] > 0.5)


def stations(G, use, lean, low, step=None):
    """The streets `use` as Stations: at the points of the network, or every `step` metres."""
    from net import at, cum, right, tangents

    out = []
    for i in use:
        e = G[i]
        q = np.c_[e.xz, right(tangents(e.xz)), e.y, lean[i], low[i]]
        hw = e.width / 2
        if step:
            S = cum(e.xz)
            q = at(q, np.linspace(0, S[-1], max(2, int(S[-1] / step) + 1)), S)
        k = np.ones(len(q))
        out.append(np.c_[q[:, :4], k * hw, q[:, 4] - crown(hw) + c.CURB_H, k * (e.cls * 1e5 + i), k * i, q[:, 5:]])
    return pack(out)


def landings(n, G):
    """The first metre of every street bridge as Stations: the ground keeps the level of the street until the deck has taken over."""
    from net import at, cum, right, tangents

    first, out = {}, []
    [first.setdefault(v, i) for i in sorted(range(len(G)), key=lambda i: G[i].cls) for v in (G[i].a, G[i].b)]
    for e in n.edges:
        for v, k in ((e.a, 0), (e.b, 1)) if e.deck and e.cls <= c.C_LOCAL else ():
            if v not in first:
                continue
            S = cum(e.xz)
            u = np.array([0.3, 0.9])
            q = at(np.c_[e.xz, right(tangents(e.xz)), e.y], S[-1] - u if k else u, S)
            o = np.ones(len(q))
            hw = e.width / 2
            out.append(
                np.c_[q[:, :4], o * hw, q[:, 4] - crown(hw) + c.CURB_H, o * 1e9, o * first[v], o * 0, o * 0, o * 0]
            )
    return pack(out)


def samples(A, B, T, rows):
    """What the ground has to meet around the stations A -> x, z, level, sigma, in an underpass or not. B: all stations, T: tree of their places."""
    out = []
    for u, extra, sig in rows:
        q = A.P + A.R * (A.hw * u + np.sign(u) * extra)[:, None]
        d, i = T.query(q, k=14, distance_upper_bound=26.0)
        ok = np.isfinite(d)
        i = np.minimum(i, len(B.P) - 1)
        room = (
            np.where(np.abs(B.top[i] - A.top[:, None]) > 0.25, 4.5, 0.6) if extra else 0
        )  # a sidewalk between two streets on different levels slopes from curb to curb
        inside = (
            ok & (B.own[i] != A.own[:, None]) & (d < B.hw[i] + room) & ((B.rank[i] < A.rank[:, None]) | (extra > 0))
        )
        k = ~inside.any(1)  # the larger street rules inside an intersection
        out.append(
            np.c_[q, A.top + 0.02 * extra + A.hw * abs(u) * A.lean[:, int(u > 0)], np.full(len(q), sig), A.dip][k]
        )
    return np.concatenate(out).T


def crossfall(G):
    """Slope to the left and to the right at every station of every street. Where a street climbs across a larger one, the larger one leans with it; without that the whole climb would fall on the few metres beside the crossing.
    And the mouth of the smaller street is twisted until it lies in the plane of the larger one, which may run downhill there."""
    from net import cum, right, tangents

    legs = collections.defaultdict(list)
    [legs[v].append((i, k)) for i, e in enumerate(G) for v, k in ((e.a, 0), (e.b, 1))]
    S = [cum(e.xz) for e in G]
    sums = [np.zeros((len(e.p), 2, 2)) for e in G]

    def leg(i, k, u):
        e, L = G[i], S[i][-1]
        u = L - min(u, L) if k else min(u, L)
        return np.array([np.interp(u, S[i], q) for q in (e.xz[:, 0], e.xz[:, 1], e.y)])

    def add(i, k, side, slope, clear):
        w = 1 - ease(((S[i][-1] - S[i] if k else S[i]) - clear - 1) / 14.0)
        sums[i][:, side] += np.c_[w * slope, w]  # full over the crossing itself, gone 14 m behind it

    for l in legs.values():
        l = sorted(l, key=lambda q: (G[q[0]].cls, q[0]))
        o = leg(*l[0], 0.0)
        F = [leg(i, k, 10.0) - o for i, k in l]
        for a, (i, k) in enumerate(l):
            f = F[a]
            L = np.hypot(*f[:2])
            done = set()
            if L < 1:
                continue
            n = right(tangents(G[i].xz))[-1 if k else 0]
            over = [
                (G[q].cls, g[2] * (g[:2] @ n) / (g[:2] @ g[:2]), G[q].width / 2)
                for (q, _), g in zip(l[:a], F)
                if abs(g[:2] @ n) > 0.5 * np.hypot(*g[:2]) > 0.5
            ]
            if over:
                top = [q for q in over if q[0] == over[0][0]]
                g = float(np.clip(np.mean([q[1] for q in top]), -TWIST, TWIST))
                [add(i, k, side, g * s, top[0][2]) for side, s in ((0, -1), (1, 1))]
            if G[i].cls == c.C_MOTORWAY:
                continue
            for j, m in l[a + 1 :]:
                b = leg(j, m, G[i].width / 2 + 3.0) - o
                off = (f[0] * b[1] - f[1] * b[0]) / L
                side = int((off > 0) == (k == 0))
                if abs(off) < max(2.0, 0.5 * np.hypot(*b[:2])) or side in done:
                    continue
                done.add(side)
                add(i, k, side, np.clip((b[2] - f[2] * (f[:2] @ b[:2]) / L**2) / abs(off), -LEAN, LEAN), G[j].width / 2)
    return [s[:, :, 0] / np.maximum(s[:, :, 1], 1.0) for s in sums]


def refine(F, s, hot, bend=420.0):
    """The grid of 4 m cannot follow a street that ends at a bridge with the next street five metres below. Around the places it misses (hot: tree of points) a correction with 1 m between its nodes is fitted to the samples s; it fades out within 14 m.
    -> (block index map, blocks)"""
    from scipy.sparse.linalg import splu

    d = hot.query(s[:2].T)[0]
    k = d < 14
    x, z, v, sg = s[:4, k]
    r = (v - F(x, z)) * (1 - ease((d[k] - 4) / 10))
    nx, nz = (int((q - 1) * STEP) // FINE for q in (W, H))
    use = np.zeros((nz, nx), bool)
    i, j = np.clip((hot.data - [X0, Z0]) // FINE, 0, [nx - 1, nz - 1]).astype(int).T
    use[j, i] = True
    use = ndimage.binary_dilation(use, np.ones((3, 3)))
    free = np.pad(np.kron(use, np.ones((FINE, FINE), bool)), 1)
    free = free[1:, 1:] & free[:-1, 1:] & free[1:, :-1] & free[:-1, :-1]  # nodes with refined ground on all four sides
    m, N = FINE, 6 * FINE + 1
    D = sp.diags([1.0, -2.0, 1.0], [0, 1, 2], shape=(N - 2, N))
    G = sp.diags([-1.0, 1.0], [0, 1], shape=(N - 1, N))
    I = sp.eye(N)
    xx, zz, xz = sp.kron(I, D), sp.kron(D, I), sp.kron(G, G)
    stiff = bend * (xx.T @ xx + zz.T @ zz + 2 * xz.T @ xz)
    at_ = np.full((nz, nx), -1, np.int32)
    out = []
    for b in range(0, nz, 4):  # windows of 4 x 4 blocks with one more all around
        for a in range(0, nx, 4):
            if not use[b : b + 4, a : a + 4].any():
                continue
            ox, oz = (a - 1) * m, (b - 1) * m
            q = np.flatnonzero((x - X0 >= ox) & (x - X0 < ox + N - 1) & (z - Z0 >= oz) & (z - Z0 < oz + N - 1))
            u, w = x[q] - X0 - ox, z[q] - Z0 - oz
            iu, iw = u.astype(int), w.astype(int)
            fu, fw = u - iu, w - iw
            A = sp.csr_matrix(
                (
                    np.r_[(1 - fu) * (1 - fw), fu * (1 - fw), (1 - fu) * fw, fu * fw],
                    (
                        np.tile(np.arange(len(q)), 4),
                        np.r_[iw * N + iu, iw * N + iu + 1, (iw + 1) * N + iu, (iw + 1) * N + iu + 1],
                    ),
                ),
                shape=(len(q), N * N),
            )
            g = sp.diags(1 / sg[q] ** 2)
            J, K = np.mgrid[oz : oz + N, ox : ox + N]
            ok = (J >= 0) & (K >= 0) & (J < free.shape[0]) & (K < free.shape[1])
            ok[ok] = free[J[ok], K[ok]]
            h = (
                splu(
                    (A.T @ g @ A + stiff + sp.diags(np.where(ok.ravel(), 1 / 0.6**2, 1e6))).tocsc(),
                    permc_spec='MMD_AT_PLUS_A',
                    options={'SymmetricMode': True},
                    diag_pivot_thresh=0.0,
                )
                .solve(A.T @ (r[q] / sg[q] ** 2))
                .reshape(N, N)
            )
            for j, i in zip(*np.nonzero(use[b : b + 4, a : a + 4])):
                at_[b + j, a + i] = len(out)
                out.append(h[m * (j + 1) : m * (j + 2) + 1, m * (i + 1) : m * (i + 2) + 1])
    return at_, np.array(out)


def worst(x, z, e, m, A, T, n=24):
    """Print the places where the ground still misses the streets most: streets that ask for two levels at one place."""
    from net import Net

    names, left = Net.load(), m > 0.06
    print(f'  {left.sum()} samples are off by > 6 cm; the worst places:')
    for _ in range(n):
        k = np.argmax(m * left)
        if not left[k]:
            break
        near = np.hypot(x - x[k], z - z[k]) < 25
        i = np.unique(A.own[T.query_ball_point([x[k], z[k]], 14)]).astype(int)
        G = [q for q in names.edges if q.cls <= c.C_LOCAL and not q.deck]
        print(
            f'    ({x[k]:.0f},{z[k]:.0f}) {e[k]:+.2f} m, {int((near & left).sum())} samples:',
            '; '.join(
                f'{G[q].name or c.CLS[G[q].cls]} {A.top[A.own == q][np.argmin(np.hypot(*(A.P[A.own == q] - [x[k], z[k]]).T))]:.2f}'
                for q in i[:5]
            ),
        )
        left &= ~near


def conform(log=True):
    """Bend the natural ground to the streets: level across the pavement at curb-top height, 2% up across the sidewalk, back to the surveyed ground behind it."""
    import shapely
    from scipy.spatial import cKDTree
    from net import Net, tangents, right

    t0 = time.time()
    n = Net.load(design=True)
    H0 = Field.load(f'{ROADS_DIR}/h0.npz')
    G = [e for e in n.edges if e.cls <= c.C_LOCAL and not e.deck]
    low, lean = underpasses(n, G, H0), crossfall(G)
    A = stations(G, range(len(G)), lean, low)
    P, hw, dip = A.P, A.hw, A.dip
    T = cKDTree(P)
    x, z, v, sg, dp = samples(A, A, T, ROWS)
    dp = dp > 0.5
    dev = A.top - H0(P[:, 0], P[:, 1])
    # the railway corridor is a flat bed too: cuts and embankments with slopes, except where a street passes below in
    # its trench
    q = n.rail_pts.astype(np.float64)
    rt = np.concatenate([tangents(q[a:b][:, [0, 2]]) for a, b in zip(n.rail_ptr[:-1], n.rail_ptr[1:])])
    B = np.concatenate([q[:, [0, 2]] + right(rt) * o for o in (-2.6, 0, 2.6)])
    by = np.tile(q[:, 1] - 0.2, 3)
    d, i = T.query(B, k=8, distance_upper_bound=30.0)
    i = np.minimum(i, len(P) - 1)
    clear = ~(np.isfinite(d) & (d < hw[i] + 5)).any(1)
    trench = (np.isfinite(d) & (d < hw[i] + 12) & dip[i]).any(1)
    # the surveyed ground away from the streets; an embankment or cut gets room for its slope (about 1 : 2.2)
    gx, gz = np.meshgrid(
        np.arange(X0 + 10, X0 + (W - 1) * STEP - 8, 8.0), np.arange(Z0 + 10, Z0 + (H - 1) * STEP - 8, 8.0)
    )
    gx, gz = gx.ravel(), gz.ravel()
    gy = H0(gx, gz)
    d, i = T.query(np.c_[gx, gz], k=6, distance_upper_bound=60.0)
    i = np.minimum(i, len(P) - 1)
    off = d - hw[i]
    rd, ri = cKDTree(B).query(np.c_[gx, gz], distance_upper_bound=40.0)
    ri = np.minimum(ri, len(B) - 1)
    bed = np.isfinite(rd) & (rd < np.maximum(4.0, 2 + 2.0 * np.abs(by[ri] - H0(B[ri, 0], B[ri, 1]))))
    keep = lambda use: ~bed & (~(np.isfinite(d) & use[i] & (off < np.maximum(5.0, 3 + 2.2 * np.abs(dev[i])))).any(1))
    out = {}
    for key, use in (('h', np.ones(len(P), bool)), ('hp', ~dip)):
        k, m, r = (
            keep(use),
            np.ones(len(x), bool) if key == 'h' else ~dp,
            clear & ~trench if key == 'h' else np.ones(len(B), bool),
        )
        F, _ = fit(
            np.r_[x[m], gx[k], B[r, 0]],
            np.r_[z[m], gz[k], B[r, 1]],
            np.r_[v[m], gy[k], by[r]],
            np.r_[1 / sg[m] ** 2, np.full(k.sum(), 1 / 0.25**2), np.full(r.sum(), 1 / 0.12**2)],
            1500.0,
            levels=(64, 32, 16, 8, 4),
            iters=(200, 200, 160, 140, 160),
        )
        out[key] = F
    rp = n.rail_pts
    F, _ = fit(
        np.r_[rp[:, 0], gx[::9]],
        np.r_[rp[:, 2], gz[::9]],
        np.r_[rp[:, 1] - 0.2, gy[::9]],
        np.r_[np.full(len(rp), 1 / 0.05**2), np.full(len(gx[::9]), 1 / 60.0**2)],
        4000.0,
        levels=(64, 32, 16, 8, 4),
        iters=(200, 160, 120, 100, 60),
    )
    out['hr'] = F
    for k in ('h', 'hp'):
        out[k].h = np.maximum(out[k].h, c.LAKE_Y + 0.5)  # no dry land below the quays
    # what the grid missed by more than 3 cm
    F = out['h']
    near = samples(landings(n, G), A, T, DENSE)
    miss = lambda s: np.abs(s[2] - F(s[0], s[1]))
    m0, m1 = miss((x, z, v)), miss(near)
    road = (sg < 0.03) & shapely.contains_xy(c.REGION.buffer(12), x, z)
    hot = cKDTree(np.r_[np.c_[x, z][(m0 > 0.03) & road], near[:2].T[m1 > 0.03]])
    k = hot.query(P)[0] < 30
    D = stations(G, np.unique(A.own[k]).astype(int), lean, low, 1.5)
    k = hot.query(D.P)[0] < 30
    D = Stations(*(q[k] for q in D))
    F.fine = refine(F, np.c_[samples(D, A, T, DENSE), near], hot)
    m2 = miss((x, z, v))
    if log:
        print(
            f'conform: {len(x)} street samples; the grid is off by > 3 cm at {(m0[road] > 0.03).mean() * 100:.2f}% of the pavement (most {m0[road].max():.2f} m), with {len(F.fine[1])} refined blocks of {FINE} m at {(m2[road] > 0.03).mean() * 100:.2f}% (p99.9 {np.percentile(m2[road], 99.9):.3f} m, most {m2[road].max():.2f} m); streets lean by up to {max(np.abs(q).max() for q in lean) * 100:.1f}%'
        )
        worst(x, z, v - F(x, z), m2 * road, A, T)
    sunk = np.zeros(len(n.pts), np.uint8)
    for i, e in enumerate(G):
        sunk[n.edge_ptr[e.id] : n.edge_ptr[e.id + 1]] = low[i]
    np.savez_compressed(
        f'{STAGE}/terrain.new.npz',
        grid=np.array([X0, Z0, STEP]),
        dip=sunk,
        fine_at=F.fine[0],
        fine=F.fine[1].astype(np.float32),
        **{k: f.h.astype(np.float32) for k, f in out.items()},
    )
    os.replace(f'{STAGE}/terrain.new.npz', f'{STAGE}/terrain.npz')  # others may be reading
    reheight(n, F)
    if log:
        print(f'terrain.npz, {time.time() - t0:.0f}s; underpass stations {int(dip.sum())}')


def reheight(n, F):
    """Put the finished surface back into net.npz: streets, lanes, nodes and streetcar tracks lie on it, decks keep their profile."""
    from scipy.spatial import cKDTree

    d = dict(np.load(f'{STAGE}/net.npz'))
    own = np.repeat(np.arange(len(n.edges)), np.diff(n.edge_ptr))
    pts = n.pts.astype(np.float64)
    deck = n.edge_deck[own] > 0
    hw = n.edge_width[own] / 2
    street = n.edge_cls[own] <= c.C_LOCAL
    y = F(pts[:, 0], pts[:, 2]) + np.where(street, crown(hw) - c.CURB_H, 0.0)
    y[deck] = pts[deck, 1]
    pts[:, 1] = y
    ny = np.zeros(len(n.node_pos))
    nw = np.zeros(len(ny))
    a, b = n.edge_ptr[:-1], n.edge_ptr[1:] - 1
    w = np.where(n.edge_cls <= c.C_LOCAL, 1e3, 1.0)
    for i, k in ((n.edge_a, a), (n.edge_b, b)):
        np.add.at(ny, i, y[k] * w)
        np.add.at(nw, i, w)
    d['node_pos'] = np.c_[n.node_pos[:, 0], ny / np.maximum(nw, 1e-9), n.node_pos[:, 2]].astype(np.float32)
    d['pts'] = pts.astype(np.float32)
    t = n.trk_pts.astype(np.float64)
    g = ~deck & street
    D, i = cKDTree(pts[g][:, [0, 2]]).query(t[:, [0, 2]])
    ty = F(t[:, 0], t[:, 2]) - np.where(
        D < hw[g][i], c.CURB_H - crown(np.maximum(hw[g][i] - D, 0)), 0
    )  # in a street, or in its own raised bed
    city = (
        deck & street & (n.edge_cls[own] > c.C_RAMP)
    )  # tracks on a street bridge: in its lanes, or between the two carriageways
    if city.any():
        from net import tangents

        dirs = lambda P, ptr: np.concatenate([tangents(P[a:b][:, [0, 2]]) for a, b in zip(ptr[:-1], ptr[1:])])
        td, pd = dirs(t, n.trk_ptr), dirs(pts, n.edge_ptr)[city]
        q = pts[city]
        D, i = cKDTree(q[:, [0, 2]]).query(t[:, [0, 2]])
        along = np.abs(((t - q[i])[:, [0, 2]] * pd[i]).sum(1))
        on = (D < hw[city][i] + 8) & (along < 3) & (np.abs((td * pd[i]).sum(1)) > 0.9)
        ty = np.where(on, q[i, 1], ty)
    d['trk_pts'] = np.c_[t[:, 0], ty, t[:, 2]].astype(np.float32)
    np.savez_compressed(f'{STAGE}/net.npz', **d)


def underpasses(n, G, H0):
    """Per ground edge a mask of the stations that lie in the trench of a railway underpass: tunnel edges, and streets under a railway bridge while they are below the land around them."""
    from scipy.spatial import cKDTree

    rail = np.concatenate([n.rail(i) for i in range(len(n.rail_ptr) - 1)]) if len(n.rail_ptr) > 1 else np.zeros((1, 3))
    T = cKDTree(rail[:, [0, 2]])
    core = []
    out = {}
    for i, e in enumerate(G):
        d, j = T.query(e.xz)
        under = (d < 5) & (rail[j, 1] - e.y > 4.0)
        core.append(e.xz[under | (np.full(len(e.p), e.layer < 0))])
    K = np.concatenate(core)
    KT = cKDTree(K) if len(K) else None
    for i, e in enumerate(G):
        near = KT.query(e.xz)[0] < 110 if KT else np.zeros(len(e.p), bool)
        out[i] = near & ((H0(e.p[:, 0], e.p[:, 2]) - e.y > 0.12) | (KT.query(e.xz)[0] < 1.0 if KT else False))
    return out


if __name__ == '__main__':
    {'fuse': fuse, 'conform': conform}[sys.argv[1]]()
