"""The city as the solver sees it: City of Toronto massing polygons plus terrain, a pinhole camera in game coordinates, and a z-buffer.
World: metres, x grid-east, y = elevation - 75, z grid-south. Camera angles are the game's: yaw 0 looks along -z and turns left, pitch up, roll = head tilt to the left (YXZ order)."""

import ctypes as C, glob, math, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
sys.path.insert(0, os.path.join(ROOT, 'tools/city'))
from proj import ll2w, w2ll

STAGE, Y0 = os.path.join(ROOT, '.cache/stage'), 75.0
_so, _src = os.path.join(ROOT, '.cache/bin/views_raster.dylib'), os.path.join(ROOT, 'tools/views/raster.c')
if not os.path.exists(_so) or os.path.getmtime(_so) < os.path.getmtime(_src):
    os.makedirs(os.path.dirname(_so), exist_ok=True)
    subprocess.check_call(['cc', '-O3', '-march=native', '-shared', '-fPIC', '-o', _so, _src])
_lib = C.CDLL(_so)
_P = C.c_void_p
_lib.raster.argtypes = [
    _P,
    _P,
    _P,
    C.c_int,
    _P,
    _P,
    C.c_double,
    C.c_double,
    C.c_double,
    C.c_double,
    C.c_int,
    C.c_int,
    C.c_double,
    _P,
    _P,
    C.c_int,
    _P,
]
_lib.edges.argtypes = [_P, _P, _P, _P, _P, C.c_int, C.c_int, C.c_double, C.c_double, _P, C.c_int]
_lib.normals.argtypes = [_P, C.c_int, C.c_int, _P, C.c_int, C.c_int, _P]


_pool = ThreadPoolExecutor(5)


def pmap(f, *a):
    return list(
        _pool.map(f, *a)
    )  # raster and OpenCV release the interpreter lock, so the crops of a panorama run side by side


def rot(yaw, pitch, roll):
    """Camera to world, columns = right, up, back."""
    cy, sy, cp, sp, cr, sr = (
        math.cos(yaw),
        math.sin(yaw),
        math.cos(pitch),
        math.sin(pitch),
        math.cos(roll),
        math.sin(roll),
    )
    return (
        np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
        @ np.array([[1, 0, 0], [0, cp, -sp], [0, sp, cp]])
        @ np.array([[cr, -sr, 0], [sr, cr, 0], [0, 0, 1]])
    )


def angles(M):
    """Inverse of rot()."""
    return math.atan2(M[0, 2], M[2, 2]), math.asin(max(-1, min(1, -M[1, 2]))), math.atan2(M[1, 0], M[1, 1])


class Cam:
    """Pinhole with one radial term. f in pixels of the working image; k1 acts on (r / half width)^2: distorted = undistorted * (1 + k1 r^2)."""

    def __init__(s, pos, yaw, pitch, roll, f, w, h, k1=0.0, rel=None, cx=None, cy=None):
        s.pos, s.yaw, s.pitch, s.roll, s.f, s.w, s.h, s.k1 = np.array(pos, float), yaw, pitch, roll, f, w, h, k1
        s.rel = np.eye(3) if rel is None else rel
        s.cx, s.cy = (
            w / 2 if cx is None else cx,
            h / 2 if cy is None else cy,
        )  # rel: camera inside a rig (panorama crops)

    @property
    def M(s):
        return rot(s.yaw, s.pitch, s.roll) @ s.rel

    @property
    def fov_y(s):
        return math.degrees(2 * math.atan(s.h / 2 / s.f))

    def with_(s, **k):
        c = Cam(s.pos, s.yaw, s.pitch, s.roll, s.f, s.w, s.h, s.k1, s.rel, s.cx, s.cy)
        [setattr(c, a, b) for a, b in k.items()]
        return c

    def scaled(s, w, h):
        k = w / s.w
        return s.with_(f=s.f * k, w=w, h=h, cx=s.cx * k, cy=s.cy * k)

    def project(s, X):
        """World points [N,3] -> pixels [N,2], depth [N]."""
        q = (np.asarray(X, float) - s.pos) @ s.M
        z = -q[:, 2]
        zz = np.where(np.abs(z) < 1e-6, 1e-6, z)
        x, y = q[:, 0] / zz, -q[:, 1] / zz
        if s.k1:
            r2 = (x * x + y * y) * (s.f / (s.w / 2)) ** 2
            d = 1 + s.k1 * r2
            x, y = x * d, y * d
        return np.c_[x * s.f + s.cx, y * s.f + s.cy], z

    def rays(s, uv):
        """World directions with unit depth for undistorted pixels."""
        x, y = (uv[:, 0] - s.cx) / s.f, (uv[:, 1] - s.cy) / s.f
        return np.c_[x, -y, -np.ones(len(x))] @ s.M.T


def tiles():
    """Massing tiles with their plan bounds, cached."""
    f = f'{STAGE}/views_tiles.npz'
    if not os.path.exists(f):
        N, B = [], []
        for p in sorted(glob.glob(f'{STAGE}/mp/*.npz')):
            v = np.load(p)['v']
            N.append(os.path.basename(p))
            B.append([v[:, 0].min(), v[:, 2].min(), v[:, 0].max(), v[:, 2].max()])
        np.savez(f, name=np.array(N), box=np.array(B))
    d = np.load(f)
    return d['name'], d['box']


def _pick(fs, fh, keep):
    """Rings of the marked faces, holes following their outer ring -> ring numbers, vertex numbers, vertices per ring."""
    own = np.maximum.accumulate(np.where(fh == 0, np.arange(len(fh)), 0))
    i = np.flatnonzero(keep[own])
    n = np.diff(fs)[i]
    return i, np.repeat(fs[i] - np.r_[0, np.cumsum(n)[:-1]], n) + np.arange(n.sum()), n


def _faces(name, x, z, radius, px, skip):
    """Faces of one tile around a point, without those smaller than about a pixel from there -> vertices, vertices per ring, hole flags, unit normals, building numbers."""
    m = np.load(f'{STAGE}/mp/{name}')
    v, fs, fh = m['v'], m['fs'].astype(np.int64), m['fh']
    b = m['id'][m['fb']]
    c = v[fs[:-1]]
    i, j, n = _pick(fs, fh, (np.hypot(c[:, 0] - x, c[:, 2] - z) < radius) & ~np.isin(b, skip))
    v, fh, b = v[j], fh[i], b[i]
    if not len(i):
        return v, n, fh, np.zeros((0, 3), np.float32), b
    v[:, 1] -= Y0
    f = np.r_[0, np.cumsum(n)]
    a = f[:-1]
    nxt = np.arange(1, len(v) + 1)
    nxt[f[1:] - 1] = a
    L = np.maximum.reduceat(np.linalg.norm(v[nxt] - v, axis=1), a)
    o = np.repeat(v[a], n, 0)
    v0, v1 = v - o, v[nxt] - o
    del o
    N = np.stack(
        [
            np.add.reduceat(v0[:, (k + 1) % 3] * v1[:, (k + 2) % 3] - v0[:, (k + 2) % 3] * v1[:, (k + 1) % 3], a)
            for k in range(3)
        ],
        1,
    )
    A = np.linalg.norm(N, axis=1)
    k, j, n = _pick(f, fh, (L > np.maximum(0.25, np.hypot(v[a, 0] - x, v[a, 2] - z) / px)) & (A > 0.02))
    return v[j], n, fh[k], (N[k] / np.maximum(A[k], 1e-9)[:, None]).astype(np.float32), b[k]


_ground = None


def ground(x, z):
    """Natural ground level (sidewalk), metres."""
    global _ground
    if _ground is None:
        d = np.load(f'{STAGE}/roads/h0.npz')
        _ground = (d['h'], *d['grid'])
    from scipy import ndimage

    h, x0, z0, st = _ground
    return ndimage.map_coordinates(
        h, [(np.ravel(z) - z0) / st, (np.ravel(x) - x0) / st], order=1, mode='nearest'
    ).reshape(np.shape(x))


class Scene:
    """Polygons around a point: massing plus a terrain grid. With `cams`, only the faces that show up in one of these cameras are kept (a street sees a few per cent of the city around it); tiles are read one by one, so that memory stays small."""

    def __init__(s, x, z, radius=1600.0, px=1300.0, terrain=260.0, skip=(), cams=None):
        s.x, s.z = x, z
        box = [(max(b[0] - x, x - b[2], 0) ** 2 + max(b[1] - z, z - b[3], 0) ** 2, n) for n, b in zip(*tiles())]
        s._set([])
        if terrain:
            st = 4.0 if terrain < 300 else 8.0
            g = np.arange(-terrain, terrain, st)
            gx, gz = np.meshgrid(np.round(x / st) * st + g, np.round(z / st) * st + g)
            gy = ground(gx, gz) - 0.1
            P = np.stack([gx, gy, gz], -1).astype(np.float32)
            a, b_, c, d_ = P[:-1, :-1], P[:-1, 1:], P[1:, 1:], P[1:, :-1]
            T = np.concatenate([np.stack([a, b_, c], 2).reshape(-1, 3, 3), np.stack([a, c, d_], 2).reshape(-1, 3, 3)])
            m = len(T)
            s._set(
                [
                    (
                        T.reshape(-1, 3),
                        np.full(m, 3),
                        np.zeros(m, np.uint8),
                        np.tile(np.float32([0, 1, 0]), (m, 1)),
                        np.zeros(m, np.int64),
                    )
                ]
            )
        for d, name in sorted(box):
            if d > radius**2:
                break
            s._set([s._parts(), _faces(name, x, z, radius, px, skip)])
            if cams is not None:
                q = s.seen(cams)
                s._set([q._parts()])

    def _parts(s):
        return s.v, np.diff(s.fs), s.fh, s.N, s.b

    def _set(s, parts):
        c = lambda k, dt, sh: np.ascontiguousarray(np.concatenate([p[k] for p in parts] or [np.zeros(sh)]), dt)
        s.v = c(0, np.float32, (0, 3))
        s.fs = np.r_[0, np.cumsum(c(1, np.int64, 0))].astype(np.int32)
        s.fh, s.N, s.b = c(2, np.uint8, 0), c(3, np.float32, (0, 3)), c(4, np.int64, 0)
        s.nf = len(s.fh)

    def seen(s, cams):
        """The same scene reduced to the faces that show up in any of these cameras."""

        def one(c):
            f = s.render(c)[1]
            return np.unique(f[f >= 0])

        keep = np.zeros(s.nf, bool)
        for f in pmap(one, cams):
            keep[f] = True
        i, j, n = _pick(s.fs, s.fh, keep)
        t = object.__new__(type(s))
        t.x, t.z = s.x, s.z
        t._set([(s.v[j], n, s.fh[i], s.N[i], s.b[i])])
        return t

    def render(s, cam, near=0.4):
        """-> inverse depth [h,w] (0 = sky), face id [h,w] (-1 = sky), per-face 1/z plane in the image [nf,3]. Distortion is ignored here."""
        iz = np.zeros((cam.h, cam.w), np.float32)
        fid = np.full((cam.h, cam.w), -1, np.int32)
        pl = np.zeros((s.nf, 3), np.float32)
        M = cam.M
        R = np.ascontiguousarray(np.stack([M[:, 0], -M[:, 1], -M[:, 2]]))
        q = np.ascontiguousarray(cam.pos)
        _lib.raster(
            s.v.ctypes.data,
            s.fs.ctypes.data,
            s.fh.ctypes.data,
            s.nf,
            R.ctypes.data,
            q.ctypes.data,
            cam.f,
            cam.f,
            cam.cx,
            cam.cy,
            cam.w,
            cam.h,
            near,
            iz.ctypes.data,
            fid.ctypes.data,
            0,
            pl.ctypes.data,
        )
        return iz, fid, pl


class ModelEdges:
    """Visible edges of the massing as 3D points X [N,3]: kind K 0 = against the sky, 1 = one building in front of another, 2 = crease, 3 = foot of a wall on the ground; U = pixel, F = face, B = building."""

    def __init__(s, scene, cam, crease=28.0, gap=0.02):
        s.iz, s.fid, s.pl = scene.render(cam)
        cap = cam.w * cam.h // 2
        o = np.empty((cap, 5), np.float32)
        n = _lib.edges(
            s.iz.ctypes.data,
            s.fid.ctypes.data,
            s.pl.ctypes.data,
            scene.N.ctypes.data,
            scene.b.ctypes.data,
            cam.w,
            cam.h,
            math.cos(math.radians(crease)),
            gap,
            o.ctypes.data,
            cap,
        )
        o = o[:n]
        s.U = o[:, :2].astype(float)
        s.X = cam.pos + cam.rays(s.U) / o[:, 2:3]
        s.K = o[:, 3].astype(int)
        s.F = o[:, 4].astype(int)
        s.B = scene.b[s.F]


def edge_normals(uv, kind, pick, w, h, rad=5):
    """Image normal of the edge at the points uv[pick] and how line-like the edge is there (0..1), from the neighbouring edge pixels of the same kind."""
    x, y = np.clip(uv[:, 0].astype(np.int32), 0, w - 1), np.clip(uv[:, 1].astype(np.int32), 0, h - 1)
    m = np.zeros(w * h, np.uint8)
    for k in range(4):
        i = (y * w + x)[kind == k]
        m[i] = m[i] | 1 << k
    q = np.ascontiguousarray(np.c_[x[pick], y[pick], kind[pick]], np.int32)
    o = np.empty((len(q), 3), np.float32)
    _lib.normals(m.ctypes.data, w, h, q.ctypes.data, len(q), rad, o.ctypes.data)
    return o[:, :2].astype(float), o[:, 2]
