"""Geometry core for the vehicle builders: curves, smooth solids, ray charts, trimmed panels, simple solids, ambient occlusion, export.

Design space: x right, y up, s metres back from the front bumper. export() turns it into body space (z = s - L/2, -Z forward).
A body is an implicit solid f(x, y, s) < 0 made from smooth height maps, so highlights stay continuous across every panel. Panels are
2D regions cut in a chart (a field of rays from inside the body) and lifted onto the solid; that gives crisp shut lines and openings."""

import os, sys
import numpy as np
from scipy.interpolate import CubicSpline, PchipInterpolator, RectBivariateSpline
from scipy.ndimage import gaussian_filter, gaussian_filter1d, map_coordinates, minimum_filter
from scipy.spatial import Delaunay, cKDTree
import shapely
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box
from shapely.ops import polygonize, unary_union

# ---- material classes, keep in step with src/traffic/veh_common.wgsl
MATS = [
    'PAINT',
    'PAINT2',
    'PAINT3',
    'BLACK',
    'GLOSSBLACK',
    'CHROME',
    'TYRE',
    'RIM',
    'DISC',
    'CABIN',
    'SEAT',
    'UNDER',
    'LAMP',
    'REFLECTOR',
    'LENS',
    'PLATE',
    'GRILLE',
    'GLASSOPAQUE',
    'DECAL',
    'SIGN',
    'RUBBER',
    'STEEL',
    'CLOTH',
    'SKIN',
    'ALU',
    'STEP',
    'SCREEN',
    'BAG',
    'GLASS',
    'GLASSDARK',
    'LENSCLEAR',
    'LENSRED',
]
M = {n: i for i, n in enumerate(MATS)}
# ---- lamp channels: which signal lights a lamp vertex
LAMPS = [
    'NONE',
    'DRL',
    'LOW',
    'HIGH',
    'INDL',
    'INDR',
    'TAIL',
    'BRAKE',
    'REVERSE',
    'PLATELAMP',
    'CABINLIGHT',
    'MARKER',
    'ROOFSIGN',
    'EMERG',
    'TAILBRAKE',
    'CLUSTER',
]
LP = {n: i for i, n in enumerate(LAMPS)}
# ---- moving parts
ANIMS = [
    'NONE',
    'ROLL',
    'STEER',
    'DOORA',
    'DOORB',
    'PANTOLOW',
    'PANTOUP',
    'PANTOBOW',
    'BELLOWS',
    'WIPER',
    'CRANK',
    'PEDAL',
    'THIGH',
    'SHIN',
    'FOOT',
    'FORK',
]
AN = {n: i for i, n in enumerate(ANIMS)}
ONBODY, SHINY = (
    1 << 23,
    [
        M[k]
        for k in (
            'PAINT',
            'PAINT2',
            'BLACK',
            'GLOSSBLACK',
            'CHROME',
            'GLASSOPAQUE',
            'GLASS',
            'GLASSDARK',
            'LENSCLEAR',
            'LENSRED',
        )
    ],
)  # panels of these finishes read their normals from the body map


def matword(mat, lamp='NONE', wheel=0, anim='NONE', weight=0.0, var=0, driver=False):
    """mat 0-5, lamp 6-9, wheel or door index 10-13, anim 14-17, var 18-21 (pattern), driver 22 (only drawn when somebody drives), 23 lies on the smooth body (set by panel), weight 24-31"""
    return (
        M[mat]
        | LP[lamp] << 6
        | wheel << 10
        | AN[anim] << 14
        | var << 18
        | (1 << 22 if driver else 0)
        | int(round(min(max(weight, 0), 1) * 255)) << 24
    )


def norm(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def srgb(h):
    return ((h >> 16) & 255, (h >> 8) & 255, h & 255)


def smoothstep(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class Curve:
    """Smooth y(t) through control points: shape-preserving interpolation, softened by a Gaussian of `soft` metres so there are no kinks."""

    def __init__(self, pts, soft=0.0, pad=0.6, n=1400):
        p = np.array(sorted(pts), float)
        t0, t1 = p[0, 0], p[-1, 0]
        g = np.linspace(t0 - pad, t1 + pad, n)
        f = PchipInterpolator(p[:, 0], p[:, 1]) if len(p) > 2 else None
        y = f(np.clip(g, t0, t1)) if f else np.interp(g, p[:, 0], p[:, 1])
        # straight continuation past the ends, otherwise a flat shelf would show at the corners
        e = min(0.02, (t1 - t0) / 50)
        a = (
            ((f(t0 + e) - f(t0)) / e, (f(t1) - f(t1 - e)) / e)
            if f
            else ((p[1, 1] - p[0, 1]) / (p[1, 0] - p[0, 0]),) * 2
        )
        y = np.where(g < t0, p[0, 1] + a[0] * (g - t0), np.where(g > t1, p[-1, 1] + a[1] * (g - t1), y))
        if soft:
            y = gaussian_filter1d(y, soft / (g[1] - g[0]), mode='nearest')
        self.f = CubicSpline(g, y)
        self.t0, self.t1, self.g0, self.g1 = t0, t1, g[0], g[-1]

    def __call__(self, t, nu=0):
        return self.f(np.clip(t, self.g0, self.g1), nu)


class Map2:
    """Bicubic height map h(u, v) with its slope length, so h can be used as a true distance field."""

    def __init__(self, u, v, Z, su=0.0, sv=0.0):
        if su or sv:
            Z = gaussian_filter(Z, (su / (u[1] - u[0]), sv / (v[1] - v[0])), mode='nearest')
        self.u0, self.u1, self.v0, self.v1 = u[0], u[-1], v[0], v[-1]
        self.f = RectBivariateSpline(u, v, Z)
        gu, gv = np.gradient(Z, u, v)
        self.n = RectBivariateSpline(u, v, 1 / np.sqrt(1 + gu * gu + gv * gv))

    def __call__(self, a, b):
        return self.f.ev(np.clip(a, self.u0, self.u1), np.clip(b, self.v0, self.v1))

    def dist(self, h, a, b):
        a = np.clip(a, self.u0, self.u1)
        b = np.clip(b, self.v0, self.v1)
        return (h - self.f.ev(a, b)) * self.n.ev(a, b)


def smax(a, b, r, p=2.35):
    """Rounded max. An exponent above 2 makes curvature start from zero, so reflections do not break where the fillet begins."""
    A = np.maximum(a + r, 0) / r
    B = np.maximum(b + r, 0) / r
    return np.where((A > 0) | (B > 0), r * ((A**p + B**p) ** (1 / p) - 1), np.maximum(a, b))


def smin(a, b, r, p=2.35):
    return -smax(-a, -b, r, p)


class Solid:
    """Implicit body. sub-classes or callers provide f(x, y, s); x is folded to |x| because vehicles are symmetric."""

    def __init__(self, f, lo, hi):
        self.f, self.lo, self.hi = f, np.array(lo, float), np.array(hi, float)

    def __call__(self, P):
        return self.f(np.abs(P[..., 0]), P[..., 1], P[..., 2])

    def normal(self, P, h=0.0015):
        x, y, s = np.abs(P[..., 0]), P[..., 1], P[..., 2]
        f = self.f
        g = np.stack(
            [f(x + h, y, s) - f(x - h, y, s), f(x, y + h, s) - f(x, y - h, s), f(x, y, s + h) - f(x, y, s - h)], -1
        )
        g[..., 0] *= np.where(P[..., 0] < 0, -1, 1)
        g[..., 0][np.abs(P[..., 0]) < 1e-6] = 0
        return norm(g)

    def cast(self, O, D, tmax=2.4, guess=None):
        """distance along rays from inside to the surface; a good guess skips the slow outward march"""
        n = len(O)
        lo, hi = np.zeros(n), np.full(n, tmax)
        todo = np.ones(n, bool)
        F = lambda t, k=slice(None): self(O[k] + D[k] * t[:, None])
        if guess is not None:
            w = 0.006
            lo, hi = guess - w, guess + w
            flo, fhi = F(lo), F(hi)
            todo = ~((flo < 0) & (fhi > 0))
        if todo.any():  # the first crossing is wanted, so walk outward in steps
            i = np.flatnonzero(todo)
            step = tmax / 26
            t = np.zeros(len(i))
            live = np.ones(len(i), bool)
            L, H = np.full(len(i), tmax - step), np.full(len(i), tmax)
            for _ in range(26):
                t = np.where(live, t + step, t)
                k = np.flatnonzero(live)
                v = F(t[k], i[k]) > 0
                H[k[v]] = t[k[v]]
                L[k[v]] = t[k[v]] - step
                live[k[v]] = False
                if not live.any():
                    break
            lo, hi = lo.copy(), hi.copy()
            lo[i], hi[i] = L, H
            flo, fhi = F(lo), F(hi)
        for k in range(16 if todo.any() else 5):
            m = (
                0.5 * (lo + hi)
                if k < 5 and todo.any()
                else np.clip(lo - flo * (hi - lo) / np.where(np.abs(fhi - flo) < 1e-12, 1e-12, fhi - flo), lo, hi)
            )
            fm = F(m)
            up = fm > 0
            fhi, flo, hi, lo = (
                np.where(up, fm, fhi * 0.5),
                np.where(up, flo * 0.5, fm),
                np.where(up, m, hi),
                np.where(up, lo, m),
            )
        return 0.5 * (lo + hi)


class Chart:
    """Maps a flat (u, v) domain in metres to rays that leave the body, and back. mapped: the body has a normal map (CarBody.normal_map)."""

    mapped = False

    def __init__(self, solid, kind, res=0.012, **k):
        self.solid, self.kind, self.k, self.res = solid, kind, k, res
        self.cache = None
        self.file = None
        self.full = k.pop('full', None)
        self.stretch = np.array([1.0, k.pop('stretch', 1.0)])

    def rays(self, uv):
        u, v = uv[:, 0], uv[:, 1]
        k = self.k
        Z = np.zeros_like(u)
        I = np.ones_like(u)
        tl = k.get('tilt', 0.0)
        c, h = np.cos(tl), np.sin(tl)  # tilt aims end charts upward so they also see the hood edge or the deck
        if self.kind == 'side':
            return np.stack([Z, v, u], 1), np.stack([I, Z, Z], 1)  # u = s, v = y
        if self.kind == 'top':
            return np.stack([v, Z + k['y0'], u], 1), np.stack([Z, I, Z], 1)  # u = s, v = x
        if self.kind in ('front', 'rear'):
            g = -1 if self.kind == 'front' else 1
            return np.stack([u, v, Z + k['s0']], 1), np.stack([Z, Z + h, Z + g * c], 1)  # u = x, v = y at s0
        if self.kind == 'polar':
            a = v / k['R']
            return np.stack([Z + k['x0'], Z + k['y0'], u], 1), np.stack(
                [np.cos(a), np.sin(a), Z], 1
            )  # u = s, v = angle * R, 0 = sideways
        if self.kind in ('nose', 'tail'):
            a = u / k['R']
            g = -1 if self.kind == 'nose' else 1
            return np.stack([Z, v, Z + k['s0']], 1), np.stack(
                [np.sin(a) * c, Z + h, g * np.cos(a) * c], 1
            )  # u = angle * R around an upright axis
        raise ValueError(self.kind)

    def uv(self, P):
        """3D points back to chart coordinates"""
        x, y, s = P[:, 0], P[:, 1], P[:, 2]
        k = self.k
        tt = np.tan(k.get('tilt', 0.0))
        if self.kind == 'side':
            return np.stack([s, y], 1)
        if self.kind == 'top':
            return np.stack([s, x], 1)
        if self.kind == 'polar':
            return np.stack([s, np.arctan2(y - k['y0'], x - k['x0']) * k['R']], 1)
        g = -1 if self.kind in ('nose', 'front') else 1
        d = g * (s - k['s0'])
        if self.kind in ('front', 'rear'):
            return np.stack([x, y - d * tt], 1)
        return np.stack([np.arctan2(x, d) * k['R'], y - np.hypot(x, d) * tt], 1)

    def lift(self, uv):
        uv = np.asarray(uv, float)
        O, D = self.rays(uv)
        g = None
        if self.cache is not None:
            g = self._guess(uv)
        P = O + D * self.solid.cast(O, D, guess=g)[:, None]
        return P, self.solid.normal(P)

    def _guess(self, uv):
        c = self.cache
        q = np.stack([(uv[:, 0] - c[0]) / c[6], (uv[:, 1] - c[1]) / c[6]])
        return map_coordinates(c[5], q, order=1, mode='nearest')

    def grid(self, bounds):
        """table of the surface: judges triangulation error and gives ray casts a starting point"""
        u0, v0, u1, v1 = bounds
        r = self.res
        c = self.cache
        if c is None and self.full:
            f = self.full
            u0, v0, u1, v1 = min(u0, f[0]), min(v0, f[1]), max(u1, f[2]), max(v1, f[3])
        if c is None and self.file and os.path.exists(self.file):
            z = np.load(self.file)
            b = z['b'].tolist()
            self.cache = c = (*b[:4], z['T'].astype(float), z['d'].astype(float), b[4])
        if c is None or u0 < c[0] or v0 < c[1] or u1 > c[2] or v1 > c[3]:
            if c is not None:
                u0, v0, u1, v1 = min(u0, c[0]), min(v0, c[1]), max(u1, c[2]), max(v1, c[3])
            for step in (r * 4, r):  # coarse pass first, it seeds the fine one
                nu, nv = int((u1 - u0) / step) + 3, int((v1 - v0) / step) + 3
                U, V = np.meshgrid(u0 + np.arange(nu) * step, v0 + np.arange(nv) * step, indexing='ij')
                uv = np.stack([U.ravel(), V.ravel()], 1)
                O, D = self.rays(uv)
                d = self.solid.cast(O, D, guess=self._guess(uv) if step == r else None)
                self.cache = (u0, v0, u0 + (nu - 1) * step, v0 + (nv - 1) * step, None, d.reshape(nu, nv), step)
            P = O + D * d[:, None]
            self.cache = c = (
                self.cache[:4] + (np.concatenate([P, self.solid.normal(P)], 1).reshape(nu, nv, 6),) + self.cache[5:]
            )
            if self.file:
                os.makedirs(os.path.dirname(self.file), exist_ok=True)
                np.savez(self.file, b=np.array([*c[:4], c[6]]), T=c[4].astype(np.float32), d=c[5].astype(np.float32))
        return c

    def approx(self, uv):
        c = self.cache
        q = np.stack([(uv[:, 0] - c[0]) / self.res, (uv[:, 1] - c[1]) / self.res])
        T = np.stack([map_coordinates(c[4][..., i], q, order=1, mode='nearest') for i in range(6)], 1)
        return T[:, :3], norm(T[:, 3:])


# ---------------------------------------------------------------- mesh buffers
class Mesh:
    """Growing triangle soup with per-vertex material data. group: 'body' (opaque) or 'glass' (blended pass)."""

    def __init__(self):
        self.g = {}

    def add(self, P, N, I, mat, color=(255, 255, 255), uv=None, tan=None, ao=1.0, group='body'):
        P = np.asarray(P, float).reshape(-1, 3)
        n = len(P)
        if n == 0 or len(I) == 0:
            return
        N = np.broadcast_to(np.asarray(N, float), (n, 3))
        mat = np.broadcast_to(np.asarray(mat, np.uint32), (n,))
        c = np.empty((n, 4), np.uint8)
        c[:, :3] = np.broadcast_to(np.asarray(color, float), (n, 3))
        c[:, 3] = np.clip(np.broadcast_to(ao, (n,)) * 255, 0, 255)
        uv = np.zeros((n, 2)) if uv is None else np.asarray(uv, float)
        t = np.cross(N, [0, 1, 0]) if tan is None else np.broadcast_to(np.asarray(tan, float), (n, 3))
        t = np.where(np.linalg.norm(t, axis=1, keepdims=True) < 1e-4, [1.0, 0, 0], t)
        self.g.setdefault(group, []).append((P, norm(N), norm(t), uv, c, mat, np.asarray(I, np.int64).reshape(-1, 3)))

    def merged(self, group):
        L = self.g.get(group, [])
        if not L:
            return None
        off = np.cumsum([0] + [len(a[0]) for a in L[:-1]])
        return [np.concatenate([a[i] for a in L]) for i in range(6)] + [
            np.concatenate([a[6] + o for a, o in zip(L, off)])
        ]

    def tris(self, group=None):
        return sum(len(a[6]) for k, L in self.g.items() if group in (None, k) for a in L)

    def extend(self, m, M4=None, mirror=False, remap=None):
        """append another mesh, optionally transformed (3x4), mirrored in x, or with its material words changed"""
        for k, L in m.g.items():
            for P, N, t, uv, c, mt, I in L:
                if M4 is not None:
                    A = np.asarray(M4, float)
                    P = P @ A[:, :3].T + A[:, 3]
                    N = norm(N @ np.linalg.inv(A[:, :3]))
                    t = norm(t @ A[:, :3].T)
                    I = I[:, ::-1] if np.linalg.det(A[:, :3]) < 0 else I
                if mirror:
                    P, N, t = P * [-1, 1, 1], N * [-1, 1, 1], t * [-1, 1, 1]
                    I = I[:, ::-1]
                self.g.setdefault(k, []).append((P, N, t, uv, c, remap(mt) if remap else mt, I))
        return self


def clip(part, d):
    """the piece of a mesh part where the value d (one per vertex) is negative; triangles across the border are split along it"""
    P, N, t, uv, c, mt, I = part
    k = (d < 0)[I]
    n = k.sum(1)
    T = [I[n == 3]]
    A = [[v] for v in (P, N, t, uv, c.astype(float), mt)]
    o = len(P)
    for few in (1, 2):
        J, q = I[n == few], k[n == few]
        if not len(J):
            continue
        f = np.argmax(q if few == 1 else ~q, 1)[:, None]
        J = np.stack([np.take_along_axis(J, (f + i) % 3, 1)[:, 0] for i in range(3)], 1)
        i1 = np.arange(len(J)) + o
        i2 = i1 + len(J)
        o += 2 * len(J)  # the corner that is alone on its side comes first
        for b in (1, 2):
            u = (d[J[:, 0]] / (d[J[:, 0]] - d[J[:, b]]))[:, None]
            for a in A[:5]:
                a.append(a[0][J[:, 0]] * (1 - u) + a[0][J[:, b]] * u)
            A[5].append(mt[J[:, 0]])
        T += (
            [np.stack([J[:, 0], i1, i2], 1)]
            if few == 1
            else [np.stack([i1, J[:, 1], J[:, 2]], 1), np.stack([i1, J[:, 2], i2], 1)]
        )
    u, inv = np.unique(np.concatenate(T), return_inverse=True)
    P, N, t, uv, c, mt = (np.concatenate(a)[u] for a in A)
    return P, norm(N), norm(t), uv, np.round(c).astype(np.uint8), mt, inv.reshape(-1, 3)


def swap_sides(mt):
    """left lamp becomes right lamp when a part is mirrored"""
    l = mt >> 6 & 15
    l2 = np.where(l == LP['INDL'], LP['INDR'], np.where(l == LP['INDR'], LP['INDL'], l))
    return (mt & ~np.uint32(15 << 6)) | (l2 << 6).astype(np.uint32)


# ---------------------------------------------------------------- triangulation of trimmed regions
def _loops(poly):
    return [np.array(r.coords)[:-1] for r in [poly.exterior, *poly.interiors]]


def ccw(p):
    q = np.roll(p, -1, 0)
    return p if np.sum(p[:, 0] * q[:, 1] - q[:, 0] * p[:, 1]) > 0 else p[::-1]


def resample(loop, tol, seg, closed=True):
    """keep corners, drop redundant points, split long edges"""
    if closed:
        L = np.array(Polygon(loop).simplify(tol, preserve_topology=True).exterior.coords)
    else:
        L = np.array(LineString(loop).simplify(tol).coords)
    out = []
    for a, b in zip(L[:-1], L[1:]):
        n = max(1, int(np.ceil(np.linalg.norm(b - a) / seg)))
        out += [a + (b - a) * i / n for i in range(n)]
    if not closed:
        out.append(L[-1])
    return np.array(out)


def delaunay_in(poly, loops, inner, k=np.ones(2)):
    """Delaunay mesh of a polygon with holes. Missing border edges are split until they all appear, so the outline is exact."""
    loops = [l.copy() for l in loops]
    for _ in range(12):
        B = np.concatenate(loops)
        P = np.concatenate([B, inner]) if len(inner) else B
        T = Delaunay(P * k).simplices
        e = np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1)
        have = set((e[:, 0] * len(P) + e[:, 1]).tolist())
        bad = False
        o = 0
        new = []
        for l in loops:
            n = len(l)
            i = np.arange(n)
            j = (i + 1) % n
            a, b = np.minimum(i, j) + o, np.maximum(i, j) + o
            miss = np.array([int(x) not in have for x in a * len(P) + b])
            r = []
            for k in range(n):
                r.append(l[k])
                if miss[k] and np.linalg.norm(l[j[k]] - l[k]) > 0.0012:
                    r.append((l[k] + l[j[k]]) / 2)
                    bad = True
            new.append(np.array(r))
            o += n
        if not bad:
            break
        loops = new
    c = P[T].mean(1)
    keep = shapely.contains_xy(poly, c[:, 0], c[:, 1])
    T = T[keep]
    a = P[T]
    area = (a[:, 1, 0] - a[:, 0, 0]) * (a[:, 2, 1] - a[:, 0, 1]) - (a[:, 2, 0] - a[:, 0, 0]) * (a[:, 1, 1] - a[:, 0, 1])
    T = T[np.abs(area) > 1e-9]
    area = area[np.abs(area) > 1e-9]
    T[area < 0] = T[area < 0][:, ::-1]
    return P, T, loops


class Quality:
    """Tessellation targets of one LOD. tol_p metres, tol_n radians, seg longest border edge, gap: real shut lines or not, tol_b: how far a border edge may
    cut the corner in space, flow: (rows, column spacing) of the lattice that follows the body lines"""

    def __init__(self, tol_p, tol_n, seg, gap, simp, h, its, tol_b, flow):
        self.tol_p, self.tol_n, self.seg, self.gap, self.simp, self.h, self.its, self.tol_b, self.flow = (
            tol_p,
            tol_n,
            seg,
            gap,
            simp,
            h,
            its,
            tol_b,
            flow,
        )


HI = Quality(0.0022, 0.11, 0.14, True, 0.0015, 0.28, 6, 0.0013, (14, 0.14))
MID = Quality(0.009, 0.24, 0.30, False, 0.010, 0.60, 5, 0.007, (6, 0.42))
LOW = Quality(0.040, 0.60, 1.20, False, 0.045, 2.0, 3, 0.030, None)


def _fit(chart, l, tol):
    """split border edges that would cut a corner of the surface, so neighbours meet wherever their own vertices happen to lie"""
    for _ in range(5):
        n = len(l)
        m = (l + np.roll(l, -1, 0)) / 2
        X, _n = chart.approx(np.concatenate([l, m]))
        A = X[:n]
        B = np.roll(A, -1, 0)
        d = B - A
        t = np.clip(np.sum((X[n:] - A) * d, 1) / np.maximum(np.sum(d * d, 1), 1e-12), 0, 1)
        bad = np.linalg.norm(X[n:] - A - d * t[:, None], axis=1) > tol
        if not bad.any():
            break
        l = np.array([q for i in range(n) for q in ((l[i], m[i]) if bad[i] else (l[i],))])
    return l


def flow_seeds(chart, bounds, rows, du, weight=1.1):
    """Lattice whose rows bunch up where the section bends (creases, shoulders) and run along the car: long thin triangles there keep highlights clean."""
    u0, v0, u1, v1 = bounds
    chart.grid(bounds)
    U = np.linspace(u0, u1, max(3, int((u1 - u0) / 0.04)))
    V = np.linspace(v0, v1, 160)
    uu, vv = np.meshgrid(U, V, indexing='ij')
    X, N = chart.approx(np.stack([uu.ravel(), vv.ravel()], 1))
    X, N = X.reshape(len(U), -1, 3), N.reshape(len(U), -1, 3)
    m = np.cumsum(
        np.linalg.norm(np.diff(N, axis=1), axis=2)
        + weight * np.minimum(np.linalg.norm(np.diff(X, axis=1), axis=2), 0.02),
        1,
    )
    q = (np.arange(rows) + 0.5) / rows
    R = np.array([np.interp(q * a[-1], a, V[1:]) for a in m])
    R = gaussian_filter1d(R, 2.0, axis=0, mode='nearest')
    c = np.arange(u0 + du / 2, u1, du)
    return np.concatenate([np.stack([c, np.interp(c, U, R[:, k])], 1) for k in range(rows)])


def region(chart, poly, q, seeds=None):
    """Triangulate a polygon on the chart: border points, then points where flat triangles would miss the surface by more than the tolerance."""
    b = poly.bounds
    m = 3 * chart.res
    chart.grid((b[0] - m, b[1] - m, b[2] + m, b[3] + m))
    loops = [resample(l, q.simp, q.seg) for l in _loops(poly)]
    loops = [_fit(chart, l, q.tol_b) for l in loops if len(l) >= 3]
    core = poly.buffer(-min(0.4 * q.seg, 0.03))
    pts = [np.zeros((0, 2))]
    if not core.is_empty:
        u, v = np.meshgrid(np.arange(b[0] + q.h / 2, b[2], q.h), np.arange(b[1] + q.h / 2, b[3], q.h * 0.866))
        u = u + (np.arange(len(u)) % 2)[:, None] * q.h / 2
        g = np.stack([u.ravel(), v.ravel()], 1)
        pts.append(g[shapely.contains_xy(core, g[:, 0], g[:, 1])])
        if seeds is not None and len(seeds):
            s = np.asarray(seeds, float)
            s = s[shapely.contains_xy(core, s[:, 0], s[:, 1])]
            pts.append(s)
    inner = np.concatenate(pts)
    P, T, loops = delaunay_in(poly, loops, inner, chart.stretch)
    for _ in range(q.its if not core.is_empty else 0):
        X, N = chart.approx(P)
        w = np.array([[1 / 3, 1 / 3, 1 / 3], [0.6, 0.2, 0.2], [0.2, 0.6, 0.2], [0.2, 0.2, 0.6]])
        worst = np.zeros(len(T))
        at = np.zeros((len(T), 2))
        E = np.max(np.linalg.norm(X[T] - X[np.roll(T, 1, 1)], axis=2), 1)
        for k in w:
            c = np.einsum('i,nij->nj', k, P[T])
            xt, nt = chart.approx(c)
            xi = np.einsum('i,nij->nj', k, X[T])
            ni = norm(np.einsum('i,nij->nj', k, N[T]))
            e = np.maximum(
                np.abs(np.sum((xt - xi) * nt, 1)) / q.tol_p,
                np.arccos(np.clip(np.sum(ni * nt, 1), -1, 1)) / q.tol_n * np.clip(E / 0.05, 0, 1),
            )
            up = e > worst
            worst = np.where(up, e, worst)
            at[up] = c[up]
        o = np.argsort(-worst)
        o = o[worst[o] > 1]
        o = o[shapely.contains_xy(core, at[o, 0], at[o, 1])]
        if not len(o):
            break
        # spread the new points: keep a candidate only if no better one sits within its own triangle size
        pick, cell = [], {}
        h = np.clip(E * 0.45, 0.008, 1)
        for i in o[:4000]:
            p = at[i] * chart.stretch
            r = h[i]
            k = (int(p[0] / r), int(p[1] / r), int(np.log2(r) * 2))
            if all((k[0] + a, k[1] + b, k[2]) not in cell for a in (-1, 0, 1) for b in (-1, 0, 1)):
                cell[k] = 1
                pick.append(at[i])
        inner = np.concatenate([inner, np.array(pick)])
        P, T, loops = delaunay_in(poly, loops, inner, chart.stretch)
    return P, T, loops


def _outward(loop):
    """unit vectors in the chart that point away from the region at each border vertex, scaled at corners so offsets stay parallel"""
    a = loop - np.roll(loop, 1, 0)
    b = np.roll(loop, -1, 0) - loop
    a /= np.maximum(np.linalg.norm(a, axis=1, keepdims=True), 1e-9)
    b /= np.maximum(np.linalg.norm(b, axis=1, keepdims=True), 1e-9)
    na = np.stack([a[:, 1], -a[:, 0]], 1)
    nb = np.stack([b[:, 1], -b[:, 0]], 1)
    m = na + nb
    m /= np.maximum(np.linalg.norm(m, axis=1, keepdims=True), 1e-9)
    return m / np.maximum(np.sum(m * na, 1, keepdims=True), 0.45)


def panel(
    mesh,
    chart,
    poly,
    q,
    mat,
    color=(255, 255, 255),
    offset=0.0,
    edge=None,
    seeds=None,
    group='body',
    uv=None,
    flip=False,
):
    """Lift a region onto the body and give it edges.
    edge(P, uv) -> (depth, reach) per border vertex: how deep the rim turns inward and how far it reaches under the neighbour (negative = undercut inward). None = plain cut.
    offset: metres off the body along the normal, number or function of the lifted points."""
    polys = list(poly.geoms) if isinstance(poly, MultiPolygon) else [poly]
    for pg in polys:
        if pg.is_empty or pg.area < 2e-5:
            continue
        pg = shapely.geometry.polygon.orient(pg)
        P2, T, loops = region(chart, pg, q, seeds)
        P, N = chart.lift(P2)
        d = offset(P) if callable(offset) else offset
        P = P + N * np.reshape(d, (-1, 1)) if np.ndim(d) else P + N * d
        face = (
            mat | ONBODY
            if chart.mapped
            and not flip
            and np.ndim(d) == 0
            and abs(d) < 0.02
            and np.ndim(mat) == 0
            and mat & 63 in SHINY
            else mat
        )
        U = P2 if uv is None else uv(P2, P)
        sg = -1 if flip else 1
        mesh.add(P, N * sg, T[:, ::-1] if flip else T, face, color, U, group=group) if _right_handed(
            P, N, T
        ) != flip else mesh.add(P, N * sg, T if flip else T[:, ::-1], face, color, U, group=group)
        if edge is None or not q.gap:
            continue
        for l in loops:
            # loop order from shapely: exterior counter-clockwise, holes clockwise, so the outside is always on the
            # right. One strip whose normal turns from the
            # face to the side wall: it reads as the small radius of folded sheet metal
            P0, N0 = chart.lift(l)
            O = _dir3(chart, l, _outward(l), N0)
            A = P0 + N0 * (np.reshape(offset(P0), (-1, 1)) if callable(offset) else offset)
            n = len(l)
            dep, rch = edge(P0, l)
            dep, rch = (np.reshape(np.broadcast_to(v, (n,)), (-1, 1)) for v in (dep, rch))
            i = np.arange(n)
            j = (i + 1) % n
            k = ~((dep[:, 0] == 0)[i] & (dep[:, 0] == 0)[j])
            U0 = l if uv is None else uv(l, P0)
            _strip(
                mesh,
                A,
                A + O * rch - N0 * dep,
                norm(N0 + O * 0.3),
                norm(O + N0 * 0.15),
                i[k],
                j[k],
                mat,
                color,
                U0,
                U0,
                0.62,
                0.0,
                group,
            )


def _right_handed(P, N, T):
    a = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    return np.sum(a * N[T[:, 0]]) > 0


def _dir3(chart, l, out, N):
    e = 0.004
    P0, _ = chart.lift(l)
    P1, _ = chart.lift(l + out * e)
    O = P1 - P0
    return norm(O - N * np.sum(O * N, 1, keepdims=True))


def _strip(mesh, A, B, Na, Nb, i, j, mat, color, Ua, Ub, aoa, aob, group):
    if not len(i):
        return
    n = len(A)
    P = np.concatenate([A, B])
    N = np.concatenate([Na, Nb])
    T = np.concatenate([np.stack([i, i + n, j], 1), np.stack([j, i + n, j + n], 1)])
    if not _right_handed(P, N, T):
        T = T[:, ::-1]
    mesh.add(
        P,
        N,
        T,
        mat,
        color,
        np.concatenate([Ua, Ub]),
        ao=np.concatenate([np.full(n, aoa), np.full(n, aob)]),
        group=group,
    )


# ---------------------------------------------------------------- drawing helpers in the flat views
def fillet(poly, r):
    """round convex and concave corners of a polygon"""
    return poly.buffer(-r, join_style='mitre').buffer(2 * r).buffer(-r) if r > 0 else poly


def shrink(poly, d, r=0.0):
    """inset for half a shut line, with rounded corners"""
    p = poly.buffer(-(d + r), join_style='mitre')
    return p.buffer(r, quad_segs=4) if r else p


def spline2(pts, closed=False, n=160):
    """smooth curve through points; a point given as (u, v, 'c') is a hard corner"""
    segs, cur = [], []
    P = [tuple(p) for p in pts]
    if closed:
        P = P + [P[0]]
    for i, p in enumerate(P):
        cur.append(p[:2])
        if len(p) > 2 and 0 < i < len(P) - 1:
            segs.append(cur)
            cur = [p[:2]]
    segs.append(cur)
    out = []
    for s in segs:
        a = np.array(s, float)
        if len(a) == 2:
            out.append(np.linspace(a[0], a[1], 12))
            continue
        t = np.concatenate([[0], np.cumsum(np.sqrt(np.linalg.norm(np.diff(a, axis=0), axis=1)))])
        per = closed and len(segs) == 1
        out.append(
            CubicSpline(t, a, bc_type='periodic' if per else 'natural')(
                np.linspace(0, t[-1], max(min(12, n), n * len(a) // max(4, len(P))))
            )
        )
    r = [out[0]] + [o[1:] for o in out[1:]]
    r = np.concatenate(r)
    return r[:-1] if closed and np.allclose(r[0], r[-1]) else r


def region_of(lines, seed):
    """face of a line arrangement that contains a seed point"""
    for f in polygonize(unary_union([LineString(l) for l in lines])):
        if f.contains(Point(seed)):
            return f
    raise ValueError(f'no face around {seed}')


# ---------------------------------------------------------------- simple solids
def frame(d, up=(0, 1, 0)):
    d = norm(np.asarray(d, float))
    x = np.cross(up, d)
    x = norm(x) if np.linalg.norm(x) > 1e-5 else np.array([1.0, 0, 0])
    return np.stack([x, np.cross(d, x), d], 1)


def rbox(mesh, c, h, mat, color=(128, 128, 128), bevel=0.01, R=None, ao=1.0, group='body', faces='xXyYzZ', taper=None):
    """Box with bevelled edges: the bevel is what catches light and keeps it from looking like a placeholder. taper(P) may bend it."""
    h = np.asarray(h, float)
    b = min(bevel, h.min() * 0.95)
    P, N, T, U = [], [], [], []
    ax = np.eye(3)
    names = {(0, -1): 'x', (0, 1): 'X', (1, -1): 'y', (1, 1): 'Y', (2, -1): 'z', (2, 1): 'Z'}
    idx = {}
    for a in range(3):
        for sg in (-1, 1):
            u, v = (a + 1) % 3, (a + 2) % 3
            for i, (su, sv) in enumerate([(-1, -1), (1, -1), (1, 1), (-1, 1)]):
                p = np.zeros(3)
                p[a] = sg * h[a]
                p[u] = su * (h[u] - b)
                p[v] = sv * (h[v] - b)
                n = np.zeros(3)
                n[a] = sg
                n[u] = su * 0.35 * (b > 0)
                n[v] = sv * 0.35 * (b > 0)
                idx[a, sg, su, sv] = len(P)
                P.append(p)
                N.append(n)
                U.append([p[u], p[v]])
            k = [idx[a, sg, *q] for q in [(-1, -1), (1, -1), (1, 1), (-1, 1)]]
            if names[a, sg] in faces:
                T += [[k[0], k[1], k[2]], [k[0], k[2], k[3]]] if sg > 0 else [[k[0], k[2], k[1]], [k[0], k[3], k[2]]]
    if b > 1e-6:
        for a in range(3):  # edge strips and corners
            u, v = (a + 1) % 3, (a + 2) % 3
            for su in (-1, 1):
                for sv in (-1, 1):
                    q = [idx[(u, su) + ((sv, w))] for w in (-1, 1)] + [idx[(v, sv) + ((w, su))] for w in (1, -1)]
                    T += (
                        [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]
                        if su * sv > 0
                        else [[q[0], q[2], q[1]], [q[0], q[3], q[2]]]
                    )
        for sx in (-1, 1):
            for sy in (-1, 1):
                for sz in (-1, 1):
                    q = [idx[0, sx, sy, sz], idx[1, sy, sz, sx], idx[2, sz, sx, sy]]
                    T.append(q if sx * sy * sz > 0 else q[::-1])
    P, N, T = np.array(P), np.array(N), np.array(T)
    if taper:
        P = taper(P)
    a = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    fl = np.sum(a * N[T].mean(1), 1) < 0
    T[fl] = T[fl][:, ::-1]
    if R is not None:
        P, N = P @ np.asarray(R).T, N @ np.asarray(R).T
    mesh.add(P + np.asarray(c, float), N, T, mat, color, np.array(U), ao=ao, group=group)


def lathe(
    mesh,
    profile,
    seg,
    mat,
    color=(128, 128, 128),
    c=(0, 0, 0),
    axis=(1, 0, 0),
    hard=0.7,
    ao=1.0,
    group='body',
    phase=0.0,
    arc=2 * np.pi,
):
    """Revolve (radius, along-axis) points. Edges sharper than `hard` radians get split normals. The profile runs with the outside on its right (r to the right, axis up): from the inner end of a barrel to its tip, then in to the centre."""
    p = np.asarray(profile, float)
    R = frame(axis)
    full = arc > 6.28
    a = phase + np.linspace(0, arc, seg + 1)[: seg + 1]
    ca, sa = np.cos(a), np.sin(a)
    d = np.diff(p, axis=0)
    n = np.stack([d[:, 1], -d[:, 0]], 1)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    rows = []
    for i in range(len(p) - 1):
        n0 = n1 = n[i]
        if i > 0 and np.dot(n[i - 1], n[i]) > np.cos(hard):
            n0 = n[i - 1] + n[i]
        if i < len(n) - 1 and np.dot(n[i + 1], n[i]) > np.cos(hard):
            n1 = n[i + 1] + n[i]
        rows.append((p[i], p[i + 1], n0 / np.linalg.norm(n0), n1 / np.linalg.norm(n1)))
    for q0, q1, n0, n1 in rows:
        ring = lambda q, m: (
            np.stack([q[0] * ca, q[0] * sa, np.full_like(ca, q[1])], 1),
            np.stack([m[0] * ca, m[0] * sa, np.full_like(ca, m[1])], 1),
        )
        A, NA = ring(q0, n0)
        B, NB = ring(q1, n1)
        k = np.arange(seg)
        m = seg + 1
        T = np.concatenate([np.stack([k, k + 1, k + m], 1), np.stack([k + 1, k + 1 + m, k + m], 1)])
        T = T[[not (q0[0] < 1e-6 and i < seg) and not (q1[0] < 1e-6 and i >= seg) for i in range(2 * seg)]]
        P = np.concatenate([A, B])
        N = np.concatenate([NA, NB])
        w = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
        if np.sum(w * N[T[:, 0]]) < 0:
            T = T[:, ::-1]
        uv = np.concatenate([np.stack([a, np.full_like(a, q0[1])], 1), np.stack([a, np.full_like(a, q1[1])], 1)])
        tn = np.concatenate([np.stack([-sa, ca, 0 * sa], 1)] * 2)
        mesh.add(P @ R.T + np.asarray(c, float), N @ R.T, T, mat, color, uv, tn @ R.T, ao=ao, group=group)


def sweep(
    mesh,
    path,
    prof,
    mat,
    color=(128, 128, 128),
    up=(0, 1, 0),
    closed=False,
    caps=True,
    ao=1.0,
    group='body',
    scale=None,
    normals=None,
):
    """Sweep a closed 2D profile (counter-clockwise, x = sideways, y = up) along a 3D path. normals: optional up vector per path point."""
    path = np.asarray(path, float)
    prof = np.asarray(prof, float)
    n, m = len(path), len(prof)
    t = np.gradient(path, axis=0) if not closed else np.roll(path, -1, 0) - np.roll(path, 1, 0)
    t = norm(t)
    ups = np.broadcast_to(np.asarray(up, float), (n, 3)) if normals is None else normals
    x = norm(np.cross(t, ups))
    y = np.cross(x, t)
    q = np.roll(prof, -1, 0) - np.roll(prof, 1, 0)
    pn = np.stack([q[:, 1], -q[:, 0]], 1)
    pn /= np.maximum(np.linalg.norm(pn, axis=1, keepdims=True), 1e-9)
    if np.sum(prof[:, 0] * np.roll(prof[:, 1], -1) - np.roll(prof[:, 0], -1) * prof[:, 1]) < 0:
        pn = -pn
    s = np.ones(n) if scale is None else np.asarray(scale, float)
    P = path[:, None] + (x[:, None] * prof[None, :, :1] + y[:, None] * prof[None, :, 1:]) * s[:, None, None]
    N = x[:, None] * pn[None, :, :1] + y[:, None] * pn[None, :, 1:]
    r = np.arange(n if closed else n - 1)
    I = []
    for j in range(m):
        a, b, c, d = r * m + j, ((r + 1) % n) * m + j, ((r + 1) % n) * m + (j + 1) % m, r * m + (j + 1) % m
        I += [np.stack([a, b, c], 1), np.stack([a, c, d], 1)]
    I = np.concatenate(I)
    P = P.reshape(-1, 3)
    N = N.reshape(-1, 3)
    if not _right_handed(P, N, I):
        I = I[:, ::-1]
    L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    mesh.add(
        P,
        N,
        I,
        mat,
        color,
        np.stack([np.repeat(L, m), np.tile(np.arange(m) / m, n)], 1),
        np.repeat(t, m, 0),
        ao=ao,
        group=group,
    )
    if caps and not closed:
        for e, sg in ((0, -1), (n - 1, 1)):
            Q = P[e * m : (e + 1) * m]
            F = np.stack([np.zeros(m - 2, int), np.arange(1, m - 1), np.arange(2, m)], 1)
            nn = t[e] * sg
            F = F if _right_handed(Q, np.broadcast_to(nn, Q.shape), F) else F[:, ::-1]
            mesh.add(Q, nn, F, mat, color, ao=ao, group=group)


def circle(r, n=8, ry=None):
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)
    return np.stack([np.cos(a) * r, np.sin(a) * (ry or r)], 1)


def rrect(w, h, r, n=3):
    """rounded rectangle outline, half sizes w, h"""
    a = np.linspace(0, np.pi / 2, n + 1)
    o = [(sx * (w - r), sy * (h - r), k) for k, (sx, sy) in enumerate([(1, 1), (-1, 1), (-1, -1), (1, -1)])]
    return np.concatenate(
        [np.stack([cx + r * np.cos(a + k * np.pi / 2), cy + r * np.sin(a + k * np.pi / 2)], 1) for cx, cy, k in o]
    )


def plate(mesh, P, N, mat, color=(255, 255, 255), uv=None, group='body', ao=1.0):
    """flat convex polygon facing N"""
    P = np.asarray(P, float)
    n = len(P)
    F = np.stack([np.zeros(n - 2, int), np.arange(1, n - 1), np.arange(2, n)], 1)
    N = np.broadcast_to(np.asarray(N, float), P.shape)
    F = F if _right_handed(P, N, F) else F[:, ::-1]
    mesh.add(P, N, F, mat, color, uv, group=group, ao=ao)


def slab(
    mesh, poly, to3d, depth, mat, color=(128, 128, 128), bevel=0.0, group='body', ao=1.0, seg=0.5, back=False, rows=None
):
    """Extruded flat polygon, sides split every `seg` metres or at the depths `rows` (vertices carry the shading, so they should not sit under ribs). to3d(uv) -> points on the front face; the face looks along its normal, sides go back by `depth`."""
    pg = shapely.geometry.polygon.orient(poly)
    o = to3d(np.array([[0, 0], [1, 0], [0, 1.0]]))
    e1, e2 = o[1] - o[0], o[2] - o[0]
    n = norm(np.cross(e1, e2))
    inner = shapely.geometry.polygon.orient(pg.buffer(-bevel, join_style='mitre')) if bevel else pg
    P, T, loops = delaunay_in(inner, [resample(l, 0.0006, seg) for l in _loops(inner)], np.zeros((0, 2)))
    mesh.add(to3d(P), n, T, mat, color, P, group=group, ao=ao)
    for l in loops:
        out = _outward(l)
        lo = l + out * bevel
        A, B = to3d(l), to3d(lo) - n * bevel
        O = norm(to3d(lo + out) - to3d(lo))
        i = np.arange(len(l))
        cuts = (
            np.linspace(0, depth - bevel, max(1, int(np.ceil((depth - bevel) / seg))) + 1)
            if rows is None
            else np.array([0, *rows, depth - bevel])
        )
        j = (i + 1) % len(l)
        a = norm(np.roll(l, -1, 0) - l)
        sharp = np.sum(a * np.roll(a, 1, 0), 1) < 0.8  # hard corners get flat side faces
        if bevel:
            _strip(
                mesh,
                A,
                B,
                np.broadcast_to(norm(n + O * 0.3), A.shape),
                norm(n * 0.6 + O),
                i,
                j,
                mat,
                color,
                l,
                l,
                ao,
                ao,
                group,
            )
        ea = norm(to3d(np.roll(lo, -1, 0)) - to3d(lo))
        fn = np.cross(ea, np.broadcast_to(n, ea.shape))
        for k in range(len(l)):
            m = (k + 1) % len(l)
            na = fn[k] if sharp[k] else O[k]
            nb = fn[k] if sharp[m] else O[m]
            for d0, d1 in zip(cuts[:-1], cuts[1:]):
                Q = np.array([B[k] - n * d0, B[m] - n * d0, B[m] - n * d1, B[k] - n * d1])
                NN = np.array([na, nb, nb, na])
                F = np.array([[0, 1, 2], [0, 2, 3]])
                F = F if _right_handed(Q, NN, F) else F[:, ::-1]
                mesh.add(Q, NN, F, mat, color, group=group, ao=ao)
    if back:
        mesh.add(to3d(P) - n * depth, -n, T[:, ::-1], mat, color, P, group=group, ao=ao)


# ---------------------------------------------------------------- ambient occlusion
def bake_ao(P, N, occl, dirs=72, res=0.014, bias=0.02):
    """Vertex ambient occlusion from many small depth maps of the occluder samples: 1 = as open as a lone surface with this normal, so the
    engine's own large-scale occlusion is not counted twice."""
    k = np.arange(dirs) + 0.5
    z = 1 - 2 * k / dirs
    a = k * np.pi * (3 - 5**0.5)
    D = np.stack([np.sqrt(1 - z * z) * np.cos(a), z, np.sqrt(1 - z * z) * np.sin(a)], 1)
    acc = np.zeros(len(P))
    wsum = np.zeros(len(P))
    Q = P + N * 0.006
    for d in D:
        cs = N @ d
        w = np.maximum(cs, 0) * (1 if d[1] > 0 else np.clip(-0.35 / d[1] - 0.2, 0.05, 1) * 0.55)
        hit = w > 0.004  # rays that leave downward see dark road, grazing ones the lit road beside the car
        if not hit.any():
            continue
        tol = bias + np.minimum(
            2.2 * res * np.sqrt(1 - np.minimum(cs[hit], 1) ** 2) / cs[hit], 0.20
        )  # one cell of a tilted surface holds a range of depths; without this every open panel would shade itself
        F = frame(d, (0, 1, 0) if abs(d[1]) < 0.95 else (1, 0, 0))
        o = occl @ F
        q = Q[hit] @ F
        mn = np.minimum(o[:, :2].min(0), q[:, :2].min(0)) - 2 * res
        sz = np.ceil((np.maximum(o[:, :2].max(0), q[:, :2].max(0)) - mn) / res).astype(int) + 3
        i = ((o[:, :2] - mn) / res).astype(int)
        buf = np.full(sz[0] * sz[1], -1e9)
        np.maximum.at(buf, i[:, 0] * sz[1] + i[:, 1], o[:, 2])
        buf = buf.reshape(sz)
        buf = -minimum_filter(-buf, 3, mode='nearest')
        j = ((q[:, :2] - mn) / res).astype(int)
        acc[hit] += (buf[j[:, 0], j[:, 1]] < q[:, 2] + tol) * w[hit]
        wsum[hit] += w[hit]
    return acc / np.maximum(wsum, 1e-6)


def smooth_ao(P, N, ao, key, radius=0.09):
    """average over neighbours that face the same way on the same material: takes out the sampling noise, which a glossy panel would show as stains"""
    out = ao.copy()
    for k in np.unique(key):
        i = np.flatnonzero(key == k)
        t = cKDTree(np.concatenate([P[i], N[i] * radius * 2.2], 1))
        d, j = t.query(t.data, k=min(24, len(i)), distance_upper_bound=radius)
        w = np.where(np.isfinite(d), np.exp(-((np.minimum(d, radius) / radius * 1.6) ** 2)), 0)
        out[i] = np.sum(w * np.append(ao[i], 0)[np.minimum(j, len(i))], 1) / np.sum(w, 1)
    return out


def calm_ao(P, I, ao, reach):
    """a dark corner must not smear across a large facet: the wider the triangles around a vertex, the less of its occlusion is kept"""
    a, b, c = P[I[:, 0]], P[I[:, 1]], P[I[:, 2]]
    e = np.max([np.linalg.norm(d, axis=1) for d in (b - a, c - b, a - c)], 0)
    h = np.linalg.norm(np.cross(b - a, c - a), axis=1) / np.maximum(e, 1e-6)
    w = np.zeros(len(P))
    np.maximum.at(w, I.ravel(), np.repeat(h, 3))
    return 1 - (1 - ao) * np.clip(reach / np.maximum(w, 1e-6), 0.25, 1)


def samples(P, I, spacing=0.009, seed=1):
    """points spread over triangles, about one per spacing squared"""
    a, b, c = P[I[:, 0]], P[I[:, 1]], P[I[:, 2]]
    A = 0.5 * np.linalg.norm(np.cross(b - a, c - a), axis=1)
    n = np.maximum(1, np.ceil(A / spacing**2)).astype(int)
    t = np.repeat(np.arange(len(I)), n)
    r = np.random.default_rng(seed).random((len(t), 2))
    f = r.sum(1) > 1
    r[f] = 1 - r[f]
    return np.concatenate([a[t] + (b[t] - a[t]) * r[:, :1] + (c[t] - a[t]) * r[:, 1:], P])


# ---------------------------------------------------------------- export to the engine's 32-byte mesh vertex
def oct16(n):
    n = n / np.maximum(np.abs(n).sum(1, keepdims=True), 1e-9)
    u, v = n[:, 0].copy(), n[:, 1].copy()
    f = n[:, 2] < 0
    uu = (1 - np.abs(v)) * np.where(u >= 0, 1, -1)
    vv = (1 - np.abs(u)) * np.where(v >= 0, 1, -1)
    u = np.where(f, uu, u)
    v = np.where(f, vv, v)
    return np.stack([np.round(np.clip(u, -1, 1) * 32767), np.round(np.clip(v, -1, 1) * 32767)], 1).astype(np.int16)


def vertex_buffer(P, N, t, uv, c, mat, I):
    """pack, weld identical vertices, order triangles for the vertex cache"""
    v = np.zeros(
        len(P), np.dtype([('p', 'f4', 3), ('n', 'i2', 2), ('t', 'i2', 2), ('u', 'f2', 2), ('c', 'u1', 4), ('m', 'u4')])
    )
    v['p'] = np.round(P, 5)
    v['n'] = oct16(N)
    v['t'] = oct16(t)
    v['u'] = uv
    v['c'] = c
    v['m'] = mat
    raw = np.frombuffer(v.tobytes(), np.dtype((np.void, 32)))
    _, first, inv = np.unique(raw, return_index=True, return_inverse=True)
    I = inv.reshape(-1)[I]
    I = I[(I[:, 0] != I[:, 1]) & (I[:, 1] != I[:, 2]) & (I[:, 0] != I[:, 2])]
    I = cache_order(I, len(first))
    use = np.full(len(first), -1)
    seq = I.ravel()
    u, k = np.unique(seq, return_index=True)
    order = u[np.argsort(k)]
    use[order] = np.arange(len(order))
    return np.frombuffer(v[first][order].tobytes(), np.uint32).reshape(-1, 8), use[I].astype(np.uint32)


def cache_order(I, nv):
    """Greedy strip-like order: walk to a neighbour that shares recent vertices."""
    n = len(I)
    adj = [[] for _ in range(nv)]
    for t, (a, b, c) in enumerate(I.tolist()):
        adj[a].append(t)
        adj[b].append(t)
        adj[c].append(t)
    T = I.tolist()
    done = bytearray(n)
    out = []
    recent = []
    cur = 0
    while len(out) < n:
        best, bs = -1, -1
        for age, v in enumerate(reversed(recent[-14:])):
            for t in adj[v]:
                if not done[t]:
                    s = sum(1 for w in T[t] if w in recent[-14:]) * 16 - age
                    if s > bs:
                        best, bs = t, s
            if bs >= 32:
                break
        if best < 0:
            while done[cur]:
                cur += 1
            best = cur
        done[best] = 1
        out.append(best)
        for w in T[best]:
            if w in recent:
                recent.remove(w)
            recent.append(w)
        recent = recent[-16:]
    return I[out]
