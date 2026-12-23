"""Shared helpers of the GT3 RS model: measured data, axes, material slots, mesh files, export to the engine's vertex pack.
Works in Blender's Python and in .cache/venv (numpy only; cv2/scipy are imported where they are needed).
Car space: metres, origin on the ground under the middle of the wheelbase, +X right, +Y up, -Z forward (nose at negative z).
Data (data/car/): spec.json, points.json, curves.json, sections.json, cameras.json, photos.json, readings/*.txt. What was measured and how: docs/research/car-shape.md."""

import json, os, sys, threading
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
DATA, REF = os.path.join(ROOT, 'data', 'car'), os.path.join(ROOT, '.cache', 'car', 'ref')
WB = 2.457  # wheelbase, metres: the front axle is at z = -WB/2, the rear axle at z = +WB/2
ZF, ZR = -WB / 2, WB / 2
VENV = os.path.join(ROOT, '.cache', 'venv', 'bin', 'python')
BLENDER = '/Applications/Blender.app/Contents/MacOS/Blender'


def path(*p):
    return os.path.join(ROOT, *p)


def load(name):
    """load('points') -> parsed data/car/points.json"""
    with open(os.path.join(DATA, name + '.json')) as f:
        return json.load(f)


def save(name, obj, indent=None):
    with open(os.path.join(DATA, name + '.json'), 'w') as f:
        json.dump(obj, f, indent=indent, ensure_ascii=False, separators=(',', ':') if indent is None else (',', ': '))


# ---------------------------------------------------------------- axes
def to_bl(p):
    """car space -> Blender (Z up, nose to +Y): bx = x, by = -z, bz = y. Works for points, normals and arrays [..., 3]"""
    p = np.asarray(p, float)
    return np.stack([p[..., 0], -p[..., 2], p[..., 1]], -1)


def from_bl(b):
    b = np.asarray(b, float)
    return np.stack([b[..., 0], b[..., 2], -b[..., 1]], -1)


def mirror(p):
    """the same point on the other side of the car"""
    return np.asarray(p, float) * np.array([-1.0, 1, 1])


# ---------------------------------------------------------------- measured data
class Points:
    """named feature points. P = Points(); P['lamp_top'] is the right-hand one (x > 0), P['lamp_top', 'L'] its mirror image. P.info[name] holds sd, residual, photos, note"""

    def __init__(self):
        self.info = load('points')['points']

    def __contains__(self, k):
        return k in self.info

    def __iter__(self):
        return iter(self.info)

    def __len__(self):
        return len(self.info)

    def __getitem__(self, k):
        side = None
        if isinstance(k, tuple):
            k, side = k
        p = np.array(self.info[k]['p'], float)
        return mirror(p) if side == 'L' else p


class Curves:
    """named feature curves, dense 3D polylines. C['door_front'] -> [n, 3] on the right-hand side; C['door_front', 'L'] mirrored.
    C.info[name]: side 'S' = left/right pair stored once, 'C' = crosses the centre line and is stored as the x >= 0 half (C.full(name) gives both halves), 'R'/'L' = exists on that side only, 'M' = lies in the middle plane"""

    def __init__(self):
        self.info = load('curves')['curves']

    def __contains__(self, k):
        return k in self.info

    def __iter__(self):
        return iter(self.info)

    def __len__(self):
        return len(self.info)

    def __getitem__(self, k):
        side = None
        if isinstance(k, tuple):
            k, side = k
        p = np.array(self.info[k]['p'], float)
        return mirror(p) if side == 'L' else p

    def full(self, k):
        """whole curve: for a centre-crossing one the mirrored half is joined at x = 0"""
        p = self[k]
        return np.concatenate([mirror(p[::-1]), p[1:] if p[0, 0] < 1e-3 else p]) if self.info[k]['side'] == 'C' else p

    def closed(self, k):
        return bool(self.info[k].get('closed'))

    def sides(self, k):
        """every 3D polyline that this entry stands for on the real car"""
        s = self.info[k]['side']
        p = self[k]
        return [p, mirror(p)] if s in 'SC' else [p]

    def group(self, g):
        return [k for k, v in self.info.items() if v.get('group') == g]


def resample(p, n=None, step=None, closed=False):
    """polyline at n points (or about every step metres), even in arc length"""
    p = np.asarray(p, float)
    q = np.concatenate([p, p[:1]]) if closed else p
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))])
    if n is None:
        n = max(2, int(round(s[-1] / step)) + 1)
    t = np.linspace(0, s[-1], n + 1)[:-1] if closed else np.linspace(0, s[-1], n)
    return np.stack([np.interp(t, s, q[:, k]) for k in range(q.shape[1])], 1)


# ---------------------------------------------------------------- cameras
def rodrigues(r):
    r = np.asarray(r, float)
    a = np.linalg.norm(r)
    if a < 1e-12:
        return np.eye(3)
    k = r / a
    K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]])
    return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K


class Cam:
    """Solved photo camera in car space. The image it belongs to is .cache/car/ref/<id>.jpg: undistorted, cropped to the car, a pure pinhole.
    R rows = image right, image down, viewing direction. uv in pixels of that image, (0, 0) = top left corner of the top left pixel."""

    def __init__(self, f, cx, cy, w, h, R, C, k1=0.0, name=''):
        self.f, self.cx, self.cy, self.w, self.h, self.k1, self.name = (
            float(f),
            float(cx),
            float(cy),
            int(w),
            int(h),
            float(k1),
            name,
        )
        self.R, self.C = np.asarray(R, float).reshape(3, 3), np.asarray(C, float)

    def project(self, P, depth=False):
        q = (np.atleast_2d(np.asarray(P, float)) - self.C) @ self.R.T
        z = np.maximum(q[:, 2], 1e-6)
        a, b = q[:, 0] / z, q[:, 1] / z
        d = 1 + self.k1 * (a * a + b * b)
        uv = np.stack([self.f * a * d + self.cx, self.f * b * d + self.cy], 1)
        return (uv, q[:, 2]) if depth else uv

    def normalised(self, uv):
        """pixel -> undistorted ray slopes"""
        uv = np.atleast_2d(np.asarray(uv, float))
        x, y = (uv[:, 0] - self.cx) / self.f, (uv[:, 1] - self.cy) / self.f
        a, b = x.copy(), y.copy()
        for _ in range(12 if self.k1 else 0):
            d = 1 + self.k1 * (a * a + b * b)
            a, b = x / d, y / d
        return np.stack([a, b], 1)

    def rays(self, uv):
        """camera centre and unit viewing directions of pixels, car space"""
        a = self.normalised(uv)
        d = np.concatenate([a, np.ones((len(a), 1))], 1) @ self.R
        return self.C, d / np.linalg.norm(d, axis=1, keepdims=True)

    def on_plane(self, uv, axis, value):
        """where pixels meet the plane x, y or z = value (axis 0, 1, 2 or a letter)"""
        if isinstance(axis, str):
            axis = 'xyz'.index(axis)
        c, d = self.rays(uv)
        return c + d * ((value - c[axis]) / d[:, axis])[:, None]

    def crop(self, x0, y0, x1, y1, s=1.0):
        """camera of the image region [x0, x1) x [y0, y1) scaled by s"""
        return Cam(
            self.f * s,
            (self.cx - x0) * s,
            (self.cy - y0) * s,
            round((x1 - x0) * s),
            round((y1 - y0) * s),
            self.R,
            self.C,
            self.k1,
            self.name,
        )

    def blender(self):
        """dict(matrix_world 4x4, lens, sensor_width, shift_x, shift_y, w, h) for a Blender camera (sensor_fit HORIZONTAL)"""
        r, d, f = to_bl(self.R[0]), to_bl(self.R[1]), to_bl(self.R[2])
        M = np.eye(4)
        M[:3, 0], M[:3, 1], M[:3, 2], M[:3, 3] = r, -d, -f, to_bl(self.C)
        return dict(
            matrix_world=M.tolist(),
            lens=self.f / self.w * 36.0,
            sensor_width=36.0,
            shift_x=-(self.cx - self.w / 2) / self.w,
            shift_y=(self.cy - self.h / 2) / self.w,
            w=self.w,
            h=self.h,
        )


def cameras():
    """{photo id: Cam} for the undistorted reference images .cache/car/ref/<id>.jpg"""
    return {
        k: Cam(v['f'], v['cx'], v['cy'], v['w'], v['h'], v['R'], v['C'], 0, k)
        for k, v in load('cameras')['cameras'].items()
    }


def ref_image(k):
    return os.path.join(REF, k + '.jpg')


def ref_mask(k):
    return os.path.join(REF, k + '_mask.png')


# ---------------------------------------------------------------- material slots
# name: (preview base colour linear, roughness, metallic, what it is). The runtime surfaces in src/car/ key on these
# names.
MATS = {
    'paint': ((0.80, 0.80, 0.80), 0.28, 0, 'body colour, clear coat'),
    'paint_black': (
        (0.012, 0.012, 0.013),
        0.18,
        0,
        'gloss black: mirror feet, trim strips, light bar body, lamp surrounds',
    ),
    'carbon': (
        (0.022, 0.022, 0.024),
        0.16,
        0,
        'visible carbon weave under clear coat: hood panel, roof, mirror caps, wing flap',
    ),
    'glass': ((0.02, 0.03, 0.03), 0.02, 0, 'clear laminated glass: windscreen, side windows, lamp covers'),
    'glass_dark': ((0.006, 0.007, 0.008), 0.03, 0, 'tinted or fritted glass, ceramic edge band, smoked rear lamps'),
    'chrome': ((0.75, 0.75, 0.76), 0.06, 1, 'mirror glass, reflector bowls, bright trim'),
    'rubber': ((0.018, 0.018, 0.018), 0.75, 0, 'tyres, seals'),
    'rubber_wall': ((0.020, 0.020, 0.020), 0.60, 0, 'tyre side walls with raised lettering'),
    'plastic_black': (
        (0.022, 0.022, 0.023),
        0.55,
        0,
        'grained satin black: splitter, blades, skirts, diffuser, vent inserts',
    ),
    'mesh_black': ((0.010, 0.010, 0.010), 0.60, 0, 'honeycomb and grille mesh'),
    'metal_dark': ((0.09, 0.09, 0.095), 0.38, 1, 'exhaust tips, brake bells, bolts'),
    'metal_bright': ((0.62, 0.62, 0.63), 0.30, 1, 'machined metal, centre lock ring'),
    'wheel': ((0.05, 0.05, 0.055), 0.30, 0.7, 'forged wheel finish'),
    'disc': ((0.30, 0.30, 0.31), 0.34, 1, 'brake disc friction ring'),
    'caliper': ((0.55, 0.02, 0.015), 0.35, 0, 'brake caliper lacquer'),
    'shutline': ((0.004, 0.004, 0.004), 0.9, 0, 'inside of panel gaps'),
    'underbody': ((0.015, 0.015, 0.016), 0.8, 0, 'floor, wheel housings'),
    'decal': ((0.012, 0.012, 0.013), 0.4, 0, 'lettering GT3 RS, PORSCHE, side stripe'),
    'lamp_lens': ((0.9, 0.9, 0.9), 0.02, 0, 'clear headlight cover'),
    'lamp_body': ((0.02, 0.02, 0.022), 0.3, 0, 'headlight housing inside'),
    'lamp_drl': ((0.95, 0.95, 0.95), 0.2, 0, 'four-point daytime running light, bumper light slot'),
    'lamp_low': ((0.8, 0.8, 0.82), 0.05, 0, 'projector lens'),
    'lamp_tail': ((0.45, 0.008, 0.006), 0.12, 0, 'red light bar'),
    'lamp_brake': ((0.50, 0.010, 0.008), 0.12, 0, 'brake segments and the raised strips on the engine lid'),
    'lamp_turn': ((0.75, 0.28, 0.02), 0.15, 0, 'indicators, side marker'),
    'lamp_reverse': ((0.85, 0.85, 0.85), 0.12, 0, 'reversing lamp'),
    'reflector': ((0.40, 0.008, 0.006), 0.2, 0, 'red reflectors in the rear bumper'),
    'interior_black': ((0.016, 0.016, 0.017), 0.7, 0, 'leather and soft plastic'),
    'interior_suede': ((0.024, 0.024, 0.025), 0.95, 0, 'Race-Tex'),
    'interior_fabric': ((0.12, 0.12, 0.125), 0.9, 0, 'seat centre and door textile'),
    'interior_carbon': ((0.02, 0.02, 0.022), 0.25, 0, 'seat shells, dash trim'),
    'interior_metal': ((0.4, 0.4, 0.41), 0.35, 1, 'paddles, pedals, dial rings'),
    'interior_cage': ((0.02, 0.02, 0.021), 0.3, 0, 'roll cage tubes'),
    'interior_screen': ((0.005, 0.005, 0.006), 0.06, 0, 'cluster and centre screen'),
    'interior_belt': ((0.55, 0.42, 0.02), 0.8, 0, 'harness'),
}


# ---------------------------------------------------------------- meshes
class Mesh:
    """v [n,3] f32, n [n,3] f32, uv [n,2] f32, f [m,3] u32 (counter-clockwise seen from outside), mat [m] u16 into names; crease [k,2] u32 optional sharp edges.
    Vertices are split where normals or uv differ. Car space unless a function says otherwise."""

    def __init__(self, v, f, n=None, uv=None, mat=None, names=('paint',), crease=None):
        self.v = np.asarray(v, np.float32).reshape(-1, 3)
        self.f = np.asarray(f, np.uint32).reshape(-1, 3)
        self.n = np.asarray(n, np.float32) if n is not None else vertex_normals(self.v, self.f)
        self.uv = np.asarray(uv, np.float32) if uv is not None else np.zeros((len(self.v), 2), np.float32)
        self.mat = (
            np.zeros(len(self.f), np.uint16)
            if mat is None
            else np.broadcast_to(np.asarray(mat, np.uint16), len(self.f)).copy()
        )
        self.names = [str(x) for x in names]
        self.crease = np.zeros((0, 2), np.uint32) if crease is None else np.asarray(crease, np.uint32).reshape(-1, 2)

    def save(self, file, fast=False):
        (np.savez if fast else np.savez_compressed)(
            file, v=self.v, n=self.n, uv=self.uv, f=self.f, mat=self.mat, names=np.array(self.names), crease=self.crease
        )

    @staticmethod
    def load(file):
        d = np.load(file)
        return Mesh(
            d['v'],
            d['f'],
            d['n'] if 'n' in d else None,
            d['uv'] if 'uv' in d else None,
            d['mat'] if 'mat' in d else None,
            [str(x) for x in d['names']] if 'names' in d else ['paint'],
            d['crease'] if 'crease' in d else None,
        )

    @staticmethod
    def join(parts):
        parts = [p for p in parts if len(p.f)]
        names = []
        [names.append(x) for p in parts for x in p.names if x not in names]
        o = np.cumsum([0] + [len(p.v) for p in parts])
        return Mesh(
            np.concatenate([p.v for p in parts]),
            np.concatenate([p.f + k for p, k in zip(parts, o)]),
            np.concatenate([p.n for p in parts]),
            np.concatenate([p.uv for p in parts]),
            np.concatenate([np.array([names.index(x) for x in p.names], np.uint16)[p.mat] for p in parts]),
            names,
            np.concatenate([p.crease + k for p, k in zip(parts, o)]),
        )

    def mirrored(self):
        return Mesh(
            self.v * [-1, 1, 1], self.f[:, ::-1], self.n * [-1, 1, 1], self.uv, self.mat, self.names, self.crease
        )

    def select(self, names):
        """sub-mesh of the given material slots (a prefix such as 'lamp_' works too)"""
        ok = np.array(
            [
                any(
                    x == s or (s.endswith('_') and x.startswith(s))
                    for s in ([names] if isinstance(names, str) else names)
                )
                for x in self.names
            ]
        )
        keep = ok[self.mat]
        u, inv = np.unique(self.f[keep], return_inverse=True)
        return Mesh(self.v[u], inv.reshape(-1, 3), self.n[u], self.uv[u], self.mat[keep], self.names)

    def areas(self):
        a, b, c = self.v[self.f[:, 0]], self.v[self.f[:, 1]], self.v[self.f[:, 2]]
        return 0.5 * np.linalg.norm(np.cross(b - a, c - a), axis=1)


def vertex_normals(v, f):
    v = np.asarray(v, float)
    a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    w = np.cross(b - a, c - a)
    n = np.zeros_like(v)
    for k in range(3):
        np.add.at(n, f[:, k], w)
    return (n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-20)).astype(np.float32)


def tangents(m):
    """per-vertex tangent along +u, orthogonal to the normal; meshes without uv get an arbitrary but stable one"""
    v, uv, f = m.v.astype(float), m.uv.astype(float), m.f
    e1, e2 = v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]]
    d1, d2 = uv[f[:, 1]] - uv[f[:, 0]], uv[f[:, 2]] - uv[f[:, 0]]
    det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
    s = np.where(np.abs(det) > 1e-14, 1 / np.where(np.abs(det) > 1e-14, det, 1), 0)[:, None]
    T = (e1 * d2[:, 1:2] - e2 * d1[:, 1:2]) * s * np.abs(det)[:, None]
    t = np.zeros_like(v)
    for k in range(3):
        np.add.at(t, f[:, k], T)
    n = m.n.astype(float)
    t -= n * (t * n).sum(1, keepdims=True)
    bad = np.linalg.norm(t, axis=1) < 1e-12
    alt = np.cross(np.where(np.abs(n[:, 1:2]) < 0.9, [[0.0, 1, 0]], [[1.0, 0, 0]]), n)
    t[bad] = alt[bad]
    return t / np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-20)


def oct16(n):
    """unit vectors -> octahedral snorm16x2, same mapping as octEncode in src/shaders/common/math.wgsl"""
    n = np.asarray(n, float)
    n = n / np.maximum(np.abs(n).sum(1, keepdims=True), 1e-9)
    u, v, neg = n[:, 0], n[:, 1], n[:, 2] < 0
    a = np.where(neg, (1 - np.abs(v)) * np.where(u >= 0, 1, -1), u)
    b = np.where(neg, (1 - np.abs(u)) * np.where(v >= 0, 1, -1), v)
    return np.round(np.clip(np.stack([a, b], 1), -1, 1) * 32767).astype(np.int16)


VERT = np.dtype(
    [('p', '<f4', 3), ('n', '<i2', 2), ('t', '<i2', 2), ('u', '<f2', 2), ('c', 'u1', 4), ('m', '<u4')]
)  # the engine's 32-byte 'mesh' vertex (src/render/structs.ts)


def vertex_pack(m, ao=None, color=(255, 255, 255), mat_word=0):
    """(vertices u32 [n,8], indices u32 [k]) for one draw. ao [n] 0..1 goes to colour alpha; identical vertices are welded, triangles are ordered for the vertex cache by locality."""
    v = np.zeros(len(m.v), VERT)
    v['p'] = np.round(m.v, 5)
    v['n'] = oct16(m.n)
    v['t'] = oct16(tangents(m))
    v['u'] = m.uv
    v['c'][:, :3] = color
    v['c'][:, 3] = 255 if ao is None else np.round(np.clip(ao, 0, 1) * 255)
    v['m'] = mat_word
    raw = np.frombuffer(v.tobytes(), np.dtype((np.void, 32)))
    _, first, inv = np.unique(raw, return_index=True, return_inverse=True)
    f = inv.reshape(-1)[m.f]
    f = f[(f[:, 0] != f[:, 1]) & (f[:, 1] != f[:, 2]) & (f[:, 0] != f[:, 2])]
    c = v[first]['p'][f].mean(1)
    q = (
        np.clip((c - c.min(0)) / max(np.ptp(c, axis=0).max(), 1e-6) * 1023, 0, 1023).astype(np.uint64)
        if len(f)
        else np.zeros((0, 3), np.uint64)
    )
    f = f[np.argsort(sum(_spread(q[:, k]) << np.uint64(k) for k in range(3)))] if len(f) else f
    seq = f.ravel()
    u, k = np.unique(seq, return_index=True)
    order = u[np.argsort(k)]
    new = np.zeros(len(first), np.uint32)
    new[order] = np.arange(len(order))
    return np.frombuffer(v[first][order].tobytes(), np.uint32).reshape(-1, 8), new[seq].astype(np.uint32)


def _spread(x):
    x = x & np.uint64(0x3FF)
    x = (x | x << np.uint64(16)) & np.uint64(0x30000FF)
    x = (x | x << np.uint64(8)) & np.uint64(0x300F00F)
    x = (x | x << np.uint64(4)) & np.uint64(0x30C30C3)
    return (x | x << np.uint64(2)) & np.uint64(0x9249249)


def export_pack(file, groups, meta=None):
    """groups: {'body.paint.0': (Mesh, ao or None)} named {part}.{material}.{lod} -> T6PK file with arrays '<name>.v' (u32 [n,8]) and '<name>.i' (u32), meta.groups with counts and bounds"""
    sys.path.insert(0, path('tools'))
    import pack

    arr, info = {}, {}
    for k, g in groups.items():
        m, ao = g if isinstance(g, tuple) else (g, None)
        v, i = vertex_pack(m, ao)
        arr[k + '.v'], arr[k + '.i'] = v, i
        p = m.v
        info[k] = dict(
            tris=len(i) // 3, verts=len(v), min=np.round(p.min(0), 4).tolist(), max=np.round(p.max(0), 4).tolist()
        )
    os.makedirs(os.path.dirname(file), exist_ok=True)
    n = pack.write(
        file,
        dict(meta or {}, space='car: +x right, +y up, -z forward, origin on the ground at mid wheelbase', groups=info),
        arr,
    )
    return n, info


# ---------------------------------------------------------------- triangle rasteriser: a few lines of C, compiled once
# into .cache/car/ref/
RASTER_C = r"""#include <math.h>
void raster(const float *q, const float *d, const unsigned *f, int nf, int W, int H, float *best, int *tri, float *wa, float *wb) {
  for (int t = 0; t < nf; t++) {
    const unsigned a = f[3*t], b = f[3*t+1], c = f[3*t+2]; const float da = d[a], db = d[b], dc = d[c]; if (!(da > 0 && db > 0 && dc > 0)) continue;
    const double ax = q[2*a], ay = q[2*a+1], bx = q[2*b], by = q[2*b+1], cx = q[2*c], cy = q[2*c+1]; double ar = (bx-ax)*(cy-ay) - (cx-ax)*(by-ay); if (!(fabs(ar) > 1e-9)) continue; ar = 1/ar;
    const double lx = fmin(ax, fmin(bx, cx)), hx = fmax(ax, fmax(bx, cx)), ly = fmin(ay, fmin(by, cy)), hy = fmax(ay, fmax(by, cy)); if (hx < 0 || hy < 0 || lx > W || ly > H) continue;
    const int x0 = (int)fmax(0, ceil(lx - .5)), x1 = (int)fmin(W - 1, floor(hx - .5)), y0 = (int)fmax(0, ceil(ly - .5)), y1 = (int)fmin(H - 1, floor(hy - .5));
    for (int y = y0; y <= y1; y++) for (int x = x0; x <= x1; x++) {
      const double px = x + .5, py = y + .5, u = ((bx-px)*(cy-py) - (cx-px)*(by-py))*ar, v = ((cx-px)*(ay-py) - (ax-px)*(cy-py))*ar, w = 1 - u - v; if (u < -1e-7 || v < -1e-7 || w < -1e-7) continue;
      const float z = (float)(u*da + v*db + w*dc); const int i = y*W + x; if (z > best[i]) { best[i] = z; tri[i] = t; wa[i] = (float)u; wb[i] = (float)v; }
    }
  }
}"""
_raster, _lock = None, threading.Lock()


def rasterise(q, near, f, W, H):
    """nearest triangle at every pixel centre. q [n,2]: screen positions; near [n]: linear on the screen, larger = nearer (1/z), <= 0 = behind the camera.
    -> numbers of the hit pixels (row * W + column), their triangles, screen weights of the three corners [k,3]"""
    global _raster
    import ctypes, hashlib, subprocess

    with _lock:  # compiled under a name of its own and then moved: other threads and other programs may be at it too
        if _raster is None:
            so = os.path.join(REF, 'raster_%s.so' % hashlib.md5(RASTER_C.encode()).hexdigest()[:8])
            if not os.path.exists(so):
                os.makedirs(REF, exist_ok=True)
                t = so + '.%d' % os.getpid()
                open(t + '.c', 'w').write(RASTER_C)
                subprocess.run(['cc', '-O3', '-shared', '-fPIC', '-o', t, t + '.c'], check=True)
                os.replace(t, so)
                os.remove(t + '.c')
            _raster = ctypes.CDLL(so).raster
            _raster.argtypes = [ctypes.c_void_p] * 3 + [ctypes.c_int] * 3 + [ctypes.c_void_p] * 4
            _raster.restype = None
    q, near, f = (
        np.ascontiguousarray(q, np.float32),
        np.ascontiguousarray(near, np.float32),
        np.ascontiguousarray(f, np.uint32),
    )
    n = W * H
    best, tri, wa, wb = (
        np.zeros(n, np.float32),
        np.full(n, -1, np.int32),
        np.zeros(n, np.float32),
        np.zeros(n, np.float32),
    )
    _raster(
        q.ctypes.data,
        near.ctypes.data,
        f.ctypes.data,
        len(f),
        W,
        H,
        best.ctypes.data,
        tri.ctypes.data,
        wa.ctypes.data,
        wb.ctypes.data,
    )
    hit = np.flatnonzero(tri >= 0)
    return hit, tri[hit], np.stack([wa[hit], wb[hit], 1 - wa[hit] - wb[hit]], 1)


# ---------------------------------------------------------------- Blender side
def bl_object(m, name='car', smooth=True):
    """Mesh -> Blender object with material slots called like the names in MATS (only inside Blender)"""
    import bpy

    me = bpy.data.meshes.new(name)
    nv, nf = len(m.v), len(m.f)
    me.vertices.add(nv)
    me.loops.add(nf * 3)
    me.polygons.add(nf)
    me.vertices.foreach_set('co', to_bl(m.v).astype(np.float32).ravel())
    me.loops.foreach_set('vertex_index', m.f.astype(np.int32).ravel())
    me.polygons.foreach_set('loop_start', np.arange(nf, dtype=np.int32) * 3)
    for s in m.names:
        me.materials.append(bl_material(s))
    me.polygons.foreach_set('material_index', m.mat.astype(np.int32))
    me.update(calc_edges=True)
    me.polygons.foreach_set('use_smooth', np.full(nf, smooth))
    uv = me.uv_layers.new(name='uv')
    uv.data.foreach_set('uv', m.uv[m.f.ravel()].ravel().astype(np.float32))
    if smooth:
        me.normals_split_custom_set_from_vertices(to_bl(m.n).tolist())
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def bl_material(slot):
    import bpy

    if slot in bpy.data.materials:
        return bpy.data.materials[slot]
    c, rough, metal, _ = MATS.get(slot, ((0.5, 0.0, 0.5), 0.5, 0, ''))
    mt = bpy.data.materials.new(slot)
    mt.use_nodes = True
    b = mt.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*c, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    mt.diffuse_color = (*c, 1)
    return mt


def bl_mesh(objects=None, weld=True):
    """evaluated Blender mesh objects (modifiers applied) -> one Mesh in car space, split normals and uv kept; weld=False: three separate vertices per triangle, quicker"""
    import bpy

    out = []
    dg = bpy.context.evaluated_depsgraph_get()
    for ob in objects or [
        o for o in bpy.context.scene.objects if o.type in ('MESH', 'CURVE', 'SURFACE', 'FONT') and not o.hide_render
    ]:
        ev = ob.evaluated_get(dg)
        me = ev.to_mesh()
        if not me or not len(me.polygons):
            ev.to_mesh_clear()
            continue
        me.calc_loop_triangles()
        nt, nl = len(me.loop_triangles), len(me.loops)
        lt = np.zeros(nt * 3, np.int32)
        me.loop_triangles.foreach_get('loops', lt)
        lv = np.zeros(nl, np.int32)
        me.loops.foreach_get('vertex_index', lv)
        co = np.zeros(len(me.vertices) * 3, np.float32)
        me.vertices.foreach_get('co', co)
        nr = np.zeros(nl * 3, np.float32)
        me.corner_normals.foreach_get('vector', nr)
        mi = np.zeros(nt, np.int32)
        me.loop_triangles.foreach_get('material_index', mi)
        uv = np.zeros(nl * 2, np.float32)
        if me.uv_layers.active:
            me.uv_layers.active.data.foreach_get('uv', uv)
        M = np.array(ob.matrix_world)
        P = co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
        N = nr.reshape(-1, 3) @ np.linalg.inv(M[:3, :3])
        N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-20)
        uv = uv.reshape(-1, 2)
        key = np.concatenate([lv[:, None].astype(np.float64), np.round(N, 4), np.round(uv, 5)], 1)
        _, first, inv = (
            np.unique(key, axis=0, return_index=True, return_inverse=True)
            if weld
            else (0, np.arange(nl), np.arange(nl))
        )
        names = [s.material.name.split('.')[0] if s.material else 'paint' for s in ob.material_slots] or ['paint']
        f = inv.reshape(-1)[lt].reshape(-1, 3)
        f = f[:, ::-1] if np.linalg.det(M[:3, :3]) < 0 else f
        out.append(Mesh(from_bl(P[lv[first]]), f, from_bl(N[first]), uv[first], np.minimum(mi, len(names) - 1), names))
        ev.to_mesh_clear()
    return Mesh.join(out)
