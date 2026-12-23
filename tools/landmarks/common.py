"""Shared toolkit for hand-built landmarks: finishes, mesh building, AO and floodlight bake, export. Guide: docs/modules/landmarks.md.
World: metres, +x grid east, +y up, +z toward the lake, y = elevation above sea level - 75. Yaw is in degrees, positive turns left (counter-clockwise seen from above).
Footprint rings are lists of (x, z). Any orientation is accepted. A wall runs from its left end to its right end as seen from outside.

  from common import *
  b = Landmark('cn_tower', 'CN Tower', group='a', at=(-731.85, 7.5, 921.15), yaw=0, replaces=[2612])
  conc = fin('concrete', '#a59a86', lift=1.5, streaks=.4)
  with b.part('shaft', lod=0): b.prism(ring, 0, 330, conc)
  b.save()"""

import ctypes, glob, hashlib, json, math, os, subprocess, sys, time
import numpy as np, shapely, mapbox_earcut as _earcut
from contextlib import contextmanager
from shapely.geometry import Polygon, MultiPolygon, LineString, box as sbox
from shapely.ops import unary_union

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
sys.path[:0] = [os.path.join(ROOT, 'tools'), os.path.join(ROOT, 'tools/city')]
import pack

OUT = os.environ.get('LM_OUT') or os.path.join(ROOT, 'public/city/landmarks')
FAST = (
    '--fast' in sys.argv
)  # LM_OUT: write drafts elsewhere (preview.py reads them there), --fast: no refinement, few rays
rad, deg = math.radians, math.degrees
A3 = lambda v: np.asarray(v, dtype=np.float64)


# ------------------------------------------------------------------------------------------------ colours and finishes
def lin(c):
    """'#rrggbb' (sRGB) or linear (r, g, b) -> linear triple"""
    if isinstance(c, str):
        v = np.array([int(c[i : i + 2], 16) for i in (1, 3, 5)]) / 255.0
        return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)
    return A3(c)


def srgb8(c):
    c = np.clip(lin(c), 0, 1)
    return np.round(np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055) * 255).astype(int)


KIND = dict(
    solid=0, windows=1, glass=2, led=3, screen=4, sign=5, cut=6, water=7
)  # 16-31 group a, 32-47 group b, 48-63 group c (src/landmarks/<group>/modes.wgsl)
# name -> (vec4 row, first component, count, default). Rows match struct LmStyle in src/landmarks/landmark.surface.wgsl
FIELDS = dict(
    rough=(1, 3, 1, -1.0),  # < 0: from the texture
    detail=(2, 0, 1, 1.0),
    normal=(2, 1, 1, 1.0),
    metal=(2, 2, 1, -1.0),
    sheen=(
        2,
        3,
        1,
        0.0,
    ),  # texture contrast, normal strength, metalness (<0 table), clear-coat like extra reflectance 0..1
    streaks=(3, 0, 1, 0.25),
    grime=(3, 1, 1, 0.4),
    macro=(3, 2, 1, 0.15),
    macro_size=(3, 3, 1, 9.0),  # rain streaks, dirt in occluded places, large tone variation and its size
    block=(4, 0, 2, (0.0, 0.0)),
    joint=(4, 2, 1, 0.01),
    joint_dark=(4, 3, 1, 0.45),  # stone blocks / panels: width, height (0 = none), joint width, darkness
    tone=(5, 0, 1, 0.06),
    stagger=(5, 1, 1, 0.5),
    joint_depth=(5, 2, 1, 0.5),
    hue=(5, 3, 1, 0.3),
    rib=(6, 0, 1, 0.0),
    rib_slope=(6, 1, 1, 0.8),
    rib_shape=(6, 2, 1, 0.0),
    rib_axis=(
        6,
        3,
        1,
        0.0,
    ),  # pitch m, slope, 0 sine 1 trapezoid 2 standing seam 3 half-round, 0 ribs run up / 1 ribs run sideways
    grid=(7, 0, 2, (0.0, 0.0)),
    win=(7, 2, 2, (1.0, 1.0)),  # window grid: bay, floor height | window width, height (metres)
    off=(8, 0, 1, 0.0),
    sill=(8, 1, 1, 0.0),
    reveal=(8, 2, 1, 0.15),
    frame_w=(8, 3, 1, 0.06),  # first bay offset, sill height above floor, glass set-back, frame width
    mull=(9, 0, 2, (1.0, 1.0)),
    mull_w=(9, 2, 1, 0.05),
    room=(
        9,
        3,
        1,
        1.0,
        # panes across, up; bar width; interior kind 0 none 1 office 2 hotel or flat 3 lobby or hall (open, always lit,
        # storey=height, ceiling=1 for a single storey) 4 plain glow
    ),
    glass=(10, 0, 3, (0.72, 0.77, 0.75)),
    reflect=(10, 3, 1, 0.35),
    frame=(11, 0, 3, (0.05, 0.05, 0.05)),
    frame_rough=(11, 3, 1, 0.4),
    room_bays=(12, 0, 1, 2.0),
    room_depth=(12, 1, 1, 7.0),
    lit=(12, 2, 1, 1.0),
    blinds=(12, 3, 1, 0.3),
    lamp=(13, 0, 3, (1.0, 0.86, 0.68)),
    lamp_nits=(13, 3, 1, 2.2),  # colour and radiance of lit rooms (1 = 100 cd/m2)
    spandrel=(14, 0, 3, (0.1, 0.1, 0.1)),
    spandrel_rough=(14, 3, 1, 0.3),
    wobble=(15, 0, 1, 0.25),
    spandrel_h=(15, 1, 1, 0.0),
    spandrel_reflect=(15, 2, 1, 0.2),
    bright=(15, 3, 1, 1.0),
)  # pane waviness in degrees, opaque glass band above each floor line, led/sign gain
_COLOR3 = {'glass', 'frame', 'lamp', 'spandrel'}


class Fin:
    """A finish: material name + tint + style parameters. Make variants with f(**changes); f.t('#c0c0c0') multiplies the vertex tint."""

    __slots__ = ('mat', 'tint', 'st', 'key')

    def __init__(s, mat, tint, st):
        s.mat, s.tint, s.st = mat, tint, st
        s.key = json.dumps([mat, st], sort_keys=True, default=lambda x: list(map(float, x)))

    def __call__(s, **k):
        st = dict(s.st)
        mat = k.pop('mat', s.mat)
        tint = k.pop('tint', s.tint)
        st.update(k)
        return Fin(mat, tint, _norm(st))

    def t(s, c):
        return Fin(s.mat, tuple(srgb8(c)), s.st)


def _norm(st):
    for k in list(st):
        if k == 'lift':
            st['block'] = (0.0, st.pop('lift'))
            continue  # horizontal pour lines only
        if k == 'opacity':
            st['bright'] = st.pop('opacity')
            continue  # see-through glass (surface landmark_clear)
        if k == 'storey':
            st['blinds'] = float(st.pop('storey'))
            continue  # floor to floor height inside a hall (room=3), 0 = from the glazing grid
        if k == 'ceiling':
            st['flags'] = int(st.pop('ceiling'))
            # hall of one storey: its ceiling starts at the glass. Without it floors end a few metres back as in an
            # atrium
            continue
        if k in _COLOR3 or k == 'color':
            st[k] = tuple(np.round(lin(st[k]), 5)) if st[k] is not None else None
        elif k not in FIELDS and k not in ('kind', 'channel', 'flood', 'seed', 'flags'):
            raise KeyError(f'unknown style field {k}')
    return st


def fin(mat='concrete', color=None, **k):
    """color = average albedo the finish must have (sRGB hex or linear); None keeps the colour of the texture. mat = name in data/materials.json."""
    return Fin(mat, (255, 255, 255), _norm(dict(kind='solid', color=color) | k))


def windows(wall, **k):
    return wall(kind='windows', **k)  # window grid drawn by the shader on a wall finish


def glazing(**k):
    return fin(
        'metal_dark', k.pop('color', '#101214'), **dict(kind='glass', streaks=0.0) | k
    )  # the whole face is glass; grid/mull draw bars on it


def led(channel, **k):
    return fin('metal_dark', k.pop('color', '#15161a'), kind='led', channel=channel, **k)


def sign(channel, color='#c8c8c8', **k):
    return fin('metal_panel', color, **dict(kind='sign', channel=channel, detail=0.3, streaks=0.1) | k)


def group_mode(n, wall, **k):
    return wall(kind=n, **k)


def _style_row(f, chan):
    r = np.zeros((16, 4), np.float32)
    st = f.st
    kind = st.get('kind', 'solid')
    u = r.view(np.uint32)
    u[0] = [
        KIND.get(kind, kind),
        chan(st.get('channel')) | chan(st.get('flood', 'flood')) << 16,
        int(st.get('flags', 0)),
        int(st.get('seed', int(hashlib.md5(f.key.encode()).hexdigest()[:6], 16))),
    ]
    r[1, :3] = st['color'] if st.get('color') is not None else (-1, -1, -1)
    for k, (row, c, n, d) in FIELDS.items():
        r[row, c : c + n] = st.get(k, d)
    return r


# ------------------------------------------------------------------------------------------------ geometry helpers
def ring(poly):
    """list of (x, z) or shapely polygon -> (n, 2) array ordered so that walls face outward (counter-clockwise seen from above)"""
    q = np.asarray(poly.exterior.coords if hasattr(poly, 'exterior') else poly, float)[:, :2]
    if np.allclose(q[0], q[-1]):
        q = q[:-1]
    x, z = q.T
    return q if (x * np.roll(z, -1) - np.roll(x, -1) * z).sum() < 0 else q[::-1]


def rect(x0, z0, x1, z1):
    return ring([(x0, z0), (x1, z0), (x1, z1), (x0, z1)])


def ngon(n, r, a0=0.0, cx=0.0, cz=0.0):
    a = np.radians(a0) + np.arange(n) * 2 * np.pi / n
    return ring(np.c_[cx + r * np.cos(a), cz + r * np.sin(a)])


def arc(cx, cz, r, a0, a1, n):
    a = np.radians(np.linspace(a0, a1, n + 1))
    return np.c_[cx + r * np.cos(a), cz + r * np.sin(a)]  # degrees, 0 = +x, 90 = +z


def offset(poly, d, join='mitre'):
    g = Polygon(ring(poly)).buffer(d, join_style=join, mitre_limit=6)
    return ring(max(getattr(g, 'geoms', [g]), key=lambda p: p.area))


def polys(g):
    return [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon' and p.area > 1e-6]


def tri2d(rings):
    q = np.concatenate(rings).astype(np.float64)
    return (
        _earcut.triangulate_float64(q, np.cumsum([len(r) for r in rings]).astype(np.uint32))
        .reshape(-1, 3)
        .astype(np.int64)
    )


def unit(v):
    v = A3(v)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def mat4(pos=(0, 0, 0), yaw=0.0, scale=1.0, R=None):
    M = np.eye(4)
    c, s = math.cos(rad(yaw)), math.sin(rad(yaw))
    M[:3, :3] = (A3(R) if R is not None else np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])) * (
        A3(scale) if np.ndim(scale) else scale
    )
    M[:3, 3] = pos
    return M


class Opening:
    """Hole in Landmark.wall: x = left edge and y = bottom edge in wall metres, arch = rise of the curved head (w / 2 = round). glass=None leaves it open. floor = height of the floor behind it, for halls (room=3) that do not start at a multiple of their storey."""

    def __init__(
        s,
        x,
        y,
        w,
        h,
        arch=0.0,
        depth=0.25,
        glass=None,
        frame=None,
        frame_w=0.07,
        mull=(1, 1),
        mull_w=0.05,
        reveal=None,
        sill=None,
        seg=8,
        back=None,
        floor=None,
    ):
        s.__dict__.update(locals())
        del s.__dict__['s']

    def outline(s, inset=0.0):
        x0, x1, y0, y1 = s.x + inset, s.x + s.w - inset, s.y + inset, s.y + s.h - s.arch
        q = [(x0, y0), (x1, y0)]
        if s.arch <= 0:
            return np.array(q + [(x1, y1 - inset), (x0, y1 - inset)])
        w = (x1 - x0) / 2
        r = max(s.arch - inset, 0.01)
        R = (w * w + r * r) / (2 * r)
        a = math.asin(min(1, w / R)) if r <= w else math.pi - math.asin(w / R)
        t = np.linspace(-a, a, s.seg + 1)[::-1]
        return np.array(q + [((x0 + x1) / 2 + R * math.sin(k), y1 + r - R + R * math.cos(k)) for k in t])


class Mesh:
    """Loose triangle soup with attributes, used by capture/paste."""

    def __init__(s):
        s.P, s.N, s.UV, s.T, s.F, s.C, s.n = [], [], [], [], [], [], 0

    def add(s, P, N, UV, T, f, tint):
        s.P.append(P)
        s.N.append(N)
        s.UV.append(UV)
        s.T.append(T + s.n)
        s.F.append(np.full(len(P), f, np.int32))
        s.C.append(np.tile(np.array(tint, np.uint8), (len(P), 1)))
        s.n += len(P)

    def cat(s):
        if not s.P:
            return None
        return [np.concatenate(x) for x in (s.P, s.N, s.UV, s.T, s.F, s.C)]


class Landmark:
    def __init__(
        s,
        id,
        name,
        group='a',
        at=(0, 0, 0),
        yaw=0.0,
        replaces=(),
        osm=(),
        footprints=None,
        near=650.0,
        ao=5.0,
        ground=0.0,
        rays=96,
        flood_gain=1.0,
    ):
        """at/yaw place the local frame in the world. near = distance at which LOD0 hands over to LOD1. ao = occlusion reach in metres. ground = local height of the ground plane for the bake (None = no plane)."""
        s.id, s.name, s.group, s.M, s.ground, s.ao, s.near, s.rays = (
            id,
            name,
            group,
            [mat4(at, yaw)],
            ground,
            ao,
            near,
            rays if not FAST else 24,
        )
        s.replaces = dict(
            buildings=[int(i) for i in replaces],
            osm=[int(i) for i in osm],
            footprints=[ring(f).round(2).tolist() for f in footprints or []],
        )
        s.parts, s.fins, s.cur, s.cv, s.ci, s.channels, s.lights, s.sparks, s.floods, s.blockers, s.lods, s.meta = (
            {},
            {},
            None,
            [],
            [],
            {},
            [],
            [],
            [],
            [],
            {},
            {},
        )
        s.t0 = time.time()
        s.world_yaw = yaw
        s.fontcache = {}
        s.channel('off', (0, 0, 0), on='never')
        s.channel('flood', (1.0, 0.82, 0.6), on='street')

    # ---- state
    @contextmanager
    def part(
        s,
        name,
        lod=0,
        hf=None,
        shadow=True,
        cube=None,
        surface='landmark',
        refine=True,
        bake=True,
        ao=None,
        near=None,
        far=None,
    ):
        """Geometry goes to the open part. hf: draw into the height clipmap that drives GI and far shadows (default: only the coarsest LOD does, everything the sky can see from above; pass False for overhangs, or use surface='landmark_hf' for a stand-in seen by nothing else).
        bake=False: no occlusion and no floodlight, and it casts none on others (lettering, glowing signs). refine: True, False or the shortest edge in metres that the bake may still split (large buildings: 1.5 to 3).
        surface: landmark (opaque) | landmark_cut (alpha-tested) | landmark_clear (see-through glass, lit forward) | landmark_hf."""
        old = s.cur
        s.cur = s.parts.setdefault(
            (name, lod),
            dict(
                mesh=Mesh(),
                name=name,
                lod=lod,
                hf=hf,
                shadow=shadow and surface != 'landmark_clear',
                cube=cube,
                surface=surface,
                refine=refine,
                bake=bake and surface != 'landmark_hf',
                ao=ao,
                near=near,
                far=far,
            ),
        )
        try:
            yield s
        finally:
            s.cur = old

    @contextmanager
    def at(s, x=0.0, y=0.0, z=0.0, yaw=0.0, scale=1.0, R=None, M=None):
        s.M.append(s.M[-1] @ (M if M is not None else mat4((x, y, z), yaw, scale, R)))
        try:
            yield s
        finally:
            s.M.pop()

    def capture(s, fn):
        """Run fn() with an identity frame and return its mesh for repeated paste()."""
        old, s.cur, M = s.cur, dict(mesh=Mesh()), s.M
        s.M = [np.eye(4)]
        try:
            fn()
            return s.cur['mesh'].cat()
        finally:
            s.cur = old
            s.M = M

    def paste(s, m, x=0.0, y=0.0, z=0.0, yaw=0.0, scale=1.0, R=None, M=None):
        if m is None:
            return
        W = s.M[-1] @ (M if M is not None else mat4((x, y, z), yaw, scale, R))
        P, N, UV, T, F, C = m
        L = W[:3, :3]
        Ni = unit(N @ np.linalg.inv(L))
        k = s.cur['mesh']
        k.P.append(P @ L.T + W[:3, 3])
        k.N.append(Ni)
        k.UV.append(UV)
        k.T.append((T if np.linalg.det(L) > 0 else T[:, ::-1]) + k.n)
        k.F.append(F)
        k.C.append(C)
        k.n += len(P)

    def channel(s, name, color, on='neon', nits=None, **k):
        """Light channel driven at run time. color: scene radiance (1 = 100 cd/m2), or nits = peak luminance of a normalised colour. on: neon | street | windows | night | always | never | screen (nits is the level at night, brighter by day like real boards). Extra keys (show='...') reach the runtime show functions."""
        c = lin(color)
        c = c / max(c @ [0.2126, 0.7152, 0.0722], 1e-4) * nits / 100 if nits else c
        s.channels[name] = dict(name=name, color=[round(float(x), 5) for x in c], on=on, **k)
        return name

    def _fin(s, f):
        if f.key not in s.fins:
            s.fins[f.key] = (len(s.fins), f)
        return s.fins[f.key][0]

    def emit(s, P, N, UV, T, f):
        P, N, UV, T = A3(P), A3(N), A3(UV), np.asarray(T, np.int64)
        if not len(T):
            return
        c = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
        k = (c * N[T].sum(1)).sum(1) < 0
        T = np.where(k[:, None], T[:, ::-1], T)
        T = T[np.linalg.norm(c, axis=1) > 1e-9]
        W = s.M[-1]
        L = W[:3, :3]
        T = T if np.linalg.det(L) > 0 else T[:, ::-1]
        s.cur['mesh'].add(P @ L.T + W[:3, 3], unit(N @ np.linalg.inv(L)), UV, T, s._fin(f), f.tint)

    # ---- primitives (all in the local frame)
    def poly(s, pts, f, holes=(), up=None, uv0=(0.0, 0.0)):
        """Flat polygon in space (first three points must not be collinear), normal by the right-hand rule. u runs horizontally, v up the slope."""
        R = [A3(pts)] + [A3(h) for h in holes]
        q = R[0]
        n = sum(np.cross(q[i] - q[0], q[(i + 1) % len(q)] - q[0]) for i in range(1, len(q) - 1))
        n = unit(n)
        if up is not None and n @ A3(up) < 0:
            n = -n
        t = np.cross((0, 1, 0), n)
        t = unit(t) if np.linalg.norm(t) > 1e-3 else A3((1, 0, 0))
        bt = np.cross(n, t) if abs(n[1]) < 0.999 else A3((0, 0, 1))
        al = np.concatenate(R)
        uv = np.c_[al @ t, al @ bt]
        s.emit(al, np.tile(n, (len(al), 1)), uv + uv0, tri2d([np.c_[r @ t, r @ bt] for r in R]), f)

    def quad(s, a, b_, c, d, f, uv=None, n=None):
        P = A3([a, b_, c, d])
        m = unit(np.cross(P[2] - P[0], P[3] - P[1]))
        N = np.tile(m, (4, 1)) if n is None else A3(n)
        if uv is None:
            t = np.cross((0, 1, 0), m)
            t = unit(t) if np.linalg.norm(t) > 1e-3 else A3((1, 0, 0))
            bt = np.cross(m, t)
            uv = np.c_[P @ t, P @ bt]
        s.emit(P, N, uv, [[0, 1, 2], [0, 2, 3]], f)

    def box(s, lo, hi, f, faces='xXyYzZ', top=None):
        """faces: lower case = the negative side. e.g. 'xXYzZ' leaves the bottom out."""
        (x0, y0, z0), (x1, y1, z1) = np.minimum(lo, hi), np.maximum(lo, hi)
        if 'Z' in faces:
            s.quad((x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1), f)
        if 'z' in faces:
            s.quad((x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0), f)
        if 'X' in faces:
            s.quad((x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1), f)
        if 'x' in faces:
            s.quad((x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0), f)
        if 'Y' in faces:
            s.quad((x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0), top or f)
        if 'y' in faces:
            s.quad((x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1), f)

    def patch(s, G, f, wrap_u=False, wrap_v=False, crease=35.0, uv=None, uscale=None):
        """Smooth surface through a grid of points G[v][u]. Normals average across edges flatter than `crease` degrees. Seen from outside, u runs right and v runs up. uv: (nv, nu, 2) or None = arc length in metres."""
        G = A3(G)
        nv, nu = G.shape[:2]
        iu = np.arange(nu if wrap_u else nu - 1)
        iv = np.arange(nv if wrap_v else nv - 1)

        def at(j, i):
            return G[np.asarray(j) % nv][:, np.asarray(i) % nu]

        a, b_, c, d = at(iv, iu), at(iv, iu + 1), at(iv + 1, iu + 1), at(iv + 1, iu)
        fn = np.cross(c - a, d - b_)
        ar = np.linalg.norm(fn, axis=2, keepdims=True)
        fu = fn / np.maximum(ar, 1e-12)
        if uv is None:
            du = np.linalg.norm(np.diff(np.concatenate([G, G[:, :1]], 1) if wrap_u else G, axis=1), axis=2)
            u = np.concatenate([np.zeros((nv, 1)), np.cumsum(du, 1)], 1)
            u = (
                np.tile(u[np.argmax(u[:, -1])], (nv, 1))
                if uscale is None
                else np.tile(u[0] / max(u[0, -1], 1e-9) * uscale, (nv, 1))
            )
            dv = np.linalg.norm(np.diff(np.concatenate([G, G[:1]], 0) if wrap_v else G, axis=0), axis=2).mean(1)
            v = np.concatenate([[0], np.cumsum(dv)])
            v = np.tile(v[:, None], (1, u.shape[1]))
            u = u if len(u) == len(v) else np.concatenate([u, u[:1]])
            uv = np.stack([u, v], 2)
        cc = math.cos(rad(crease))
        mv, mu = len(iv), len(iu)
        Q = np.zeros((mv, mu, 4, 3))
        for k, (oj, oi) in enumerate([(0, 0), (0, 1), (1, 1), (1, 0)]):
            acc = np.zeros((mv, mu, 3))
            for dj in (-1, 0):
                for di in (-1, 0):
                    j, i = iv[:, None] + oj + dj, iu[None] + oi + di
                    ok = ((j >= 0) & (j < mv) | wrap_v) & ((i >= 0) & (i < mu) | wrap_u)
                    j, i = np.broadcast_arrays(j % mv, i % mu)
                    m = fu[j, i]
                    w = ok & ((m * fu).sum(2) > cc) & (ar[j, i, 0] > 1e-9)
                    acc += np.where(w[..., None], fn[j, i], 0)
            Q[:, :, k] = unit(np.where(np.linalg.norm(acc, axis=2, keepdims=True) > 1e-9, acc, fu))
        U = np.stack([uv[iv][:, iu], uv[iv][:, iu + 1], uv[iv + 1][:, iu + 1], uv[iv + 1][:, iu]], 2)
        P = np.stack([a, b_, c, d], 2)
        n = mv * mu
        o = np.arange(n)[:, None] * 4
        s.emit(P.reshape(-1, 3), Q.reshape(-1, 3), U.reshape(-1, 2), np.concatenate([o + [0, 1, 2], o + [0, 2, 3]]), f)

    def lathe(s, prof, f, seg=48, a0=0.0, a1=360.0, crease=35.0, cx=0.0, cz=0.0, radius_uv=None):
        """prof: [(radius, y)] from bottom to top for an outside skin (reverse it for an inside skin)."""
        full = abs(a1 - a0) >= 359.999
        a = np.radians(np.linspace(a1, a0, seg + 1)[: seg if full else None])
        p = A3(prof)
        G = np.stack([cx + p[:, :1] * np.cos(a), np.tile(p[:, 1:], (1, len(a))), cz + p[:, :1] * np.sin(a)], 2)
        s.patch(G, f, wrap_u=full, crease=crease, uscale=None if radius_uv is None else abs(rad(a1 - a0)) * radius_uv)

    def prism(s, poly, y0, y1, f, top=None, bottom=None, crease=20.0, holes=(), hole_f=None, top_y=None):
        """Vertical walls round a footprint. y0/y1 numbers or per-corner arrays. u is continuous round the ring."""
        R = ring(poly)
        n = len(R)
        Y0, Y1 = np.broadcast_to(y0, n).astype(float), np.broadcast_to(y1, n).astype(float)

        def walls(R, Y0, Y1, f):
            L = np.r_[0, np.cumsum(np.hypot(*(np.roll(R, -1, 0) - R).T))]
            j = np.arange(len(R) + 1) % len(R)
            Q = R[j]
            G = np.stack([np.c_[Q[:, 0], Y0[j], Q[:, 1]], np.c_[Q[:, 0], Y1[j], Q[:, 1]]])
            s.patch(G[:, :-1], f, wrap_u=True, crease=crease, uv=np.stack([np.c_[L, Y0[j]], np.c_[L, Y1[j]]]))

        if f:
            walls(R, Y0, Y1, f)
        H = [ring(h)[::-1] for h in holes]
        for h in H:
            if hole_f or f:
                walls(h, np.full(len(h), Y0.min()), np.full(len(h), Y1.max()), hole_f or f)
        al = np.concatenate([R] + H)
        for g, y, ny in ((top, Y1, 1.0), (bottom, Y0, -1.0)):
            if g:
                s.emit(
                    np.c_[al[:, 0], np.r_[y, np.full(len(al) - n, y.mean())], al[:, 1]],
                    np.tile((0, ny, 0), (len(al), 1)),
                    al,
                    tri2d([R] + H),
                    g,
                )

    def cap(s, g, y, f, down=False):
        """Flat shapely polygon / ring at height y."""
        for p in polys(g) if hasattr(g, 'geom_type') else [Polygon(g)]:
            R = [np.asarray(p.exterior.coords)[:-1]] + [np.asarray(h.coords)[:-1] for h in p.interiors]
            al = np.concatenate(R)
            s.emit(
                np.c_[al[:, 0], np.full(len(al), y), al[:, 1]],
                np.tile((0, -1.0 if down else 1.0, 0), (len(al), 1)),
                al,
                tri2d(R),
                f,
            )

    def loft(s, sections, f, crease=25.0, wrap=True, uv=None):
        s.patch(sections, f, wrap_u=wrap, crease=crease, uv=uv)

    def sweep(s, path, sec, f, closed=False, caps=True, crease=30.0, up=(0, 1, 0), sec_closed=True):
        """Sweep a section [(out, up)] along a 3D path with mitred corners. 'out' points to the right-hand side of the travel direction (outward when the path is a footprint ring)."""
        P = A3(path)
        n = len(P)
        up = A3(up)
        d = np.roll(P, -1, 0) - P if closed else np.diff(P, axis=0)
        d = unit(d)
        sec = A3(sec)
        rows = []
        for i in range(n):
            d1 = d[i] if closed or i < n - 1 else d[-1]
            d0 = d[i - 1] if closed or i > 0 else d1
            t = unit(d0 + d1) if np.linalg.norm(d0 + d1) > 1e-6 else d1
            o1 = unit(np.cross(d1, up))
            o = unit(np.cross(t, up))
            k = 1 / max(0.25, o @ o1)
            v = unit(np.cross(o, t))
            rows.append(P[i] + sec[:, :1] * o * k + sec[:, 1:] * v)
        G = np.stack(rows)  # [path][section]
        x, z = sec.T
        ccw = not sec_closed or (x * np.roll(z, -1) - np.roll(x, -1) * z).sum() > 0
        G = G if ccw else G[:, ::-1]
        s.patch(G.transpose(1, 0, 2), f, wrap_u=closed, wrap_v=sec_closed, crease=crease)
        if caps and sec_closed and not closed:
            for i, sg in ((0, -1), (n - 1, 1)):
                nrm = unit(d[0] if i == 0 else d[-1]) * sg
                s.emit(G[i], np.tile(nrm, (len(sec), 1)), sec, tri2d([sec if ccw else sec[::-1]]), f)

    def tube(s, path, r, f, seg=8, closed=False, caps=False):
        a = np.arange(seg) * 2 * np.pi / seg
        P = A3(path)
        d = unit(P[-1] - P[0]) if not closed else A3((1, 0, 0))
        s.sweep(
            P,
            np.c_[np.cos(a), np.sin(a)] * r,
            f,
            closed=closed,
            caps=caps,
            crease=80,
            up=(0, 1, 0) if abs(d[1]) < 0.95 else (1, 0, 0),
        )

    def cornice(s, poly, y, prof, f, closed=True):
        R = ring(poly) if closed else A3(poly)
        s.sweep(np.c_[R[:, 0], np.full(len(R), y), R[:, 1]], prof, f, closed=closed, crease=20)

    def wall(s, p0, p1, y0, y1, f, openings=(), u0=0.0):
        """Vertical wall from p0 to p1 (x, z; left to right seen from outside) with real openings: reveals, frames, mullions, glass. Strip long walls into storeys yourself when each storey repeats."""
        p0, p1 = A3(p0), A3(p1)
        L = np.hypot(*(p1 - p0))
        t = np.array([(p1[0] - p0[0]) / L, 0, (p1[1] - p0[1]) / L])
        n = np.cross(t, (0, 1, 0))
        o = np.array([p0[0], 0, p0[1]])
        W = lambda q, k=0.0: o + np.outer(q[:, 0], t) + np.outer(q[:, 1], (0, 1, 0)) - n * k
        hs = [op.outline() for op in openings]

        def cuts(iv, lo, hi):  # cut the wall between rows and columns of openings: well-shaped triangles bake better
            e, out = lo, [lo]
            for a, c in sorted(iv):
                if a - e > 0.02 and e > lo:
                    out.append((a + e) / 2)
                e = max(e, c)
            return out + [hi]

        X = cuts([(op.x, op.x + op.w) for op in openings], 0, L)
        Y = cuts([(op.y, op.y + op.h) for op in openings], y0, y1)
        for xa, xb in zip(X, X[1:]):
            for ya, yb in zip(Y, Y[1:]):
                hh = [h for op, h in zip(openings, hs) if xa <= op.x + op.w / 2 <= xb and ya <= op.y + op.h / 2 <= yb]
                q = np.concatenate([np.array([(xa, ya), (xb, ya), (xb, yb), (xa, yb)])] + hh)
                s.emit(W(q), np.tile(n, (len(q), 1)), q + (u0, 0), tri2d([q[:4]] + hh), f)
        for op, h in zip(openings, hs):
            m = len(h)
            nx = np.roll(h, -1, 0)
            G = np.stack([W(h, op.depth), W(h)])
            LL = np.r_[0, np.cumsum(np.hypot(*(nx - h).T))]
            j = np.arange(m + 1) % m
            s.patch(
                G[:, j][:, ::-1],
                op.reveal or f,
                crease=25,
                uv=np.stack([np.c_[LL, np.zeros(m + 1)], np.c_[LL, np.full(m + 1, op.depth)]])[:, ::-1],
            )
            if op.sill:
                s.sweep(
                    o + np.outer([op.x - 0.08, op.x + op.w + 0.08], t) + (0, op.y - 0.06, 0),
                    [(-0.02, -0.06), (0.09, -0.06), (0.09, 0.03), (-0.02, 0.06)],
                    op.sill,
                    up=(0, 1, 0),
                )
            if op.glass:
                gr = np.maximum(A3(op.glass.st.get('grid', (0, 0))), 0)
                sh = [q - round(q / g_) * g_ if g_ > 0 else 0.0 for q, g_ in zip((op.x + u0, op.y), gr)]
                sh = (
                    sh if op.floor is None else [sh[0], op.floor]
                )  # the bars of a gridded glass finish line up with every opening
                s.emit(W(h, op.depth), np.tile(n, (m, 1)), h + (u0, 0) - sh, tri2d([h]), op.glass)
                if op.frame:
                    fw = op.frame_w
                    hi = op.outline(fw)
                    d0, d1 = op.depth - 0.06, op.depth - 0.002
                    s.emit(
                        W(np.concatenate([h, hi]), d0),
                        np.tile(n, (2 * m, 1)),
                        np.concatenate([h, hi]),
                        np.concatenate(
                            [[[i, (i + 1) % m, m + (i + 1) % m], [i, m + (i + 1) % m, m + i]] for i in range(m)]
                        ),
                        op.frame,
                    )
                    G = np.stack([W(hi, d1), W(hi, d0)])
                    s.patch(G[:, j][:, ::-1], op.frame, crease=20)
                    nx_, ny_ = op.mull
                    mw = op.mull_w / 2
                    for i in range(1, nx_):
                        x = op.x + op.w * i / nx_
                        s._bar(
                            W,
                            x - mw,
                            op.y + fw,
                            x + mw,
                            op.y + op.h - op.arch * (abs(2 * i / nx_ - 1) ** 2) - fw * 0.5,
                            d0 + 0.01,
                            op.depth,
                            n,
                            t,
                            op.frame,
                        )
                    for i in range(1, ny_):
                        y = op.y + (op.h - op.arch) * i / ny_
                        s._bar(W, op.x + fw, y - mw, op.x + op.w - fw, y + mw, d0 + 0.015, op.depth, n, t, op.frame)

    def _bar(s, W, x0, y0, x1, y1, d0, d1, n, t, f):
        q = np.array([(x0, y0), (x1, y0), (x1, y1), (x0, y1)])
        a, b_ = W(q, d0), W(q, d1)
        s.quad(*a, f)
        if x1 - x0 < y1 - y0:
            s.quad(b_[0], a[0], a[3], b_[3], f)
            s.quad(a[1], b_[1], b_[2], a[2], f)
        else:
            s.quad(a[3], a[2], b_[2], b_[3], f)
            s.quad(b_[0], b_[1], a[1], a[0], f)

    def text(
        s,
        string,
        f,
        size=1.0,
        depth=0.12,
        font='Archivo',
        weight=700,
        align='center',
        tracking=0.0,
        side=None,
        x=0.0,
        y=0.0,
        back=False,
    ):
        """Extruded lettering in the local XY plane facing +z, cap height = size. font: a family downloaded by tools/landmarks/fonts.py (open licences only)."""
        import text2d

        for P, x0 in text2d.layout(string, font, weight, size, tracking, align):
            for p in polys(P.simplify(size * (0.012 if size < 0.8 else 0.004))):
                R = [np.asarray(p.exterior.coords)[:-1]] + [np.asarray(h.coords)[:-1] for h in p.interiors]
                q = np.concatenate(R) + (x + x0, y)
                T = tri2d(R)
                s.emit(np.c_[q, np.full(len(q), depth)], np.tile((0, 0, 1), (len(q), 1)), q, T, f)
                if back:
                    s.emit(np.c_[q, np.zeros(len(q))], np.tile((0, 0, -1), (len(q), 1)), q, T, side or f)
                for i, r in enumerate(R):
                    r = r + (x + x0, y)
                    ccw = (r[:, 0] * np.roll(r[:, 1], -1) - np.roll(r[:, 0], -1) * r[:, 1]).sum() > 0
                    r = r if ccw == (i == 0) else r[::-1]
                    r = np.r_[r, r[:1]]
                    s.patch(
                        np.stack([np.c_[r, np.zeros(len(r))], np.c_[r, np.full(len(r), depth)]]), side or f, crease=40
                    )

    # ---- things that are not visible geometry
    def collide(s, poly, y0, y1):
        """Prism for physics, local frame. Only what a car can touch: keep it to a few dozen triangles."""
        R = ring(poly)
        n = len(R)
        V = np.concatenate([np.c_[R[:, 0], np.full(n, y0), R[:, 1]], np.c_[R[:, 0], np.full(n, y1), R[:, 1]]])
        i = np.arange(n)
        j = (i + 1) % n
        T = np.concatenate([np.c_[i, j, j + n], np.c_[i, j + n, i + n], tri2d([R]) + n])
        W = s.M[-1]
        o = sum(map(len, s.cv))
        s.cv.append(V @ W[:3, :3].T + W[:3, 3])
        s.ci.append(T + o)

    def flood(s, pos, dir, candela, reach=40.0, inner=20.0, outer=45.0, tube=0.0):
        """Floodlight baked into the mesh (seen from any distance, casts shadows). Lights whose reach matters to streets can also be added with light()."""
        W = s.M[-1]
        p = W[:3, :3] @ A3(pos) + W[:3, 3]
        d = unit(W[:3, :3] @ A3(dir))
        s.floods.append([*p, reach, *d, math.cos(rad(outer)), math.cos(rad(inner)), candela / 100, tube, 0])

    def light(
        s,
        kind,
        pos,
        color,
        candela,
        radius,
        channel='flood',
        dir=(0, -1, 0),
        inner=30.0,
        outer=60.0,
        size=0.1,
        half=0.0,
    ):
        """Real-time local light (spot | point | tube) that follows a channel."""
        W = s.M[-1]
        p = W[:3, :3] @ A3(pos) + W[:3, 3]
        d = unit(W[:3, :3] @ A3(dir))
        s.lights.append(
            dict(
                type=kind,
                pos=p.round(3).tolist(),
                color=[round(float(c), 4) for c in lin(color)],
                intensity=candela,
                radius=radius,
                dir=d.round(4).tolist(),
                inner=rad(inner),
                outer=rad(outer),
                size=size,
                halfLength=half,
                channel=channel,
            )
        )

    def spark(s, pos, channel, size=0.12, dir=None, gain=1.0, blink=0.0):
        """A small bare lamp seen as a point of light from any distance (never thinner than a pixel, energy kept): obstruction lights, bulbs, strings. size = diameter in m, channel gives colour and luminance, dir limits it to a half space, blink = flashes per second."""
        W = s.M[-1]
        p = W[:3, :3] @ A3(pos) + W[:3, 3]
        d = unit(W[:3, :3] @ A3(dir)) if dir is not None else np.zeros(3)
        s.sparks.append((p, size, d, gain, channel, blink))

    def solid(s, poly, y, f, inset=0.35):
        """Stand-in for the height clipmap that drives GI and far shadows: everything below y inside the outline counts as solid. As soon as a landmark has one, its visible parts stay out of the clipmap.
        Draw it to the wall line and leave out colonnades, canopies and cornices: walls under a solid overhang would get no light at all. f gives the bounce colour (take the wall finish). Later solids may stand on earlier ones."""
        with s.part('hf', max(s.lods_used() or [0]), surface='landmark_hf', refine=False, bake=False):
            s.cap(Polygon(ring(poly)).buffer(-inset, join_style='mitre'), y, f)

    def lods_used(s):
        return [l for n, l in s.parts if n != 'hf']

    def block(s, verts, tris):
        s.blockers.append((A3(verts), np.asarray(tris)))  # extra occluders for the bake (neighbours), world space

    # ---- bake and export
    def _bake(s, part, tris):
        """tris = occluders of this LOD. Refines the mesh where occlusion changes, then stores AO and flood per vertex."""
        P, N, UV, T, F, C = weld(*part['mesh'].cat())
        lib = _lib()
        t32 = np.ascontiguousarray(tris, np.float32)
        h = lib.lm_open(t32.ctypes.data, len(tris))
        g = float('nan') if s.ground is None else float((s.M[0] @ [0, s.ground, 0, 1])[1])
        reach = part['ao'] or s.ao
        fl = np.array(s.floods, np.float32).reshape(-1, 12)
        step = (
            max(0.5, reach * 0.12) if part['refine'] is True else float(part['refine'] or 0.6)
        )  # shortest edge that may still be split

        def lamps(p, n):
            q = np.concatenate([p, n], 1).astype(np.float32)
            e = np.zeros(len(q), np.float32)
            if len(fl) and len(q):
                lib.lm_flood2(h, q.ctypes.data, len(q), fl.ctypes.data, len(fl), min(1.0, 0.45 * step), e.ctypes.data)
            return e

        def ev(p, n, rays=s.rays):
            q = np.concatenate([p, n], 1).astype(np.float32)
            a = np.empty(len(q), np.float32)
            lib.lm_ao(h, q.ctypes.data, len(q), rays, reach, g, a.ctypes.data)
            return np.c_[a, lamps(p, n)]

        c = np.repeat(P[T].mean(1), 3, 0)
        o, w = np.zeros_like(P), np.zeros((len(P), 1))
        np.add.at(o, T.ravel(), c)
        np.add.at(w, T.ravel(), 1.0)
        nudge = lambda p, q: (
            p
            + (q - p)
            / np.maximum(np.linalg.norm(q - p, axis=1, keepdims=True), 1e-9)
            * np.minimum(0.12, 0.12 * np.linalg.norm(q - p, axis=1, keepdims=True))
        )  # sample slightly inside the faces so that corners buried in other geometry do not go black
        mid = o / np.maximum(w, 1)
        X = ev(nudge(P, mid), N)
        bad = np.flatnonzero(X[:, 0] < 0.05)  # corners inside a thin beam or frame: look again further in
        if len(bad):
            d_ = mid[bad] - P[bad]
            L_ = np.linalg.norm(d_, axis=1, keepdims=True)
            X[bad] = np.maximum(X[bad], ev(P[bad] + d_ / np.maximum(L_, 1e-9) * np.minimum(0.9, 0.3 * L_), N[bad]))
        e_ref = max(1e-6, np.percentile(X[:, 1], 99)) if len(fl) else 1.0
        if part['refine'] and not FAST:
            for it in range(5):
                E = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])
                L = np.linalg.norm(P[E[:, 0]] - P[E[:, 1]], axis=1)
                cand = np.flatnonzero(L > step)
                if not len(cand):
                    break
                Es = np.sort(E[cand], 1)
                ue, inv = np.unique(Es, axis=0, return_inverse=True)
                mp = (P[ue[:, 0]] + P[ue[:, 1]]) / 2
                mn = unit(N[ue[:, 0]] + N[ue[:, 1]])
                opp = np.zeros_like(mp)
                opp[inv.ravel()] = P[np.concatenate([T[:, 2], T[:, 0], T[:, 1]])[cand]]
                m = ev(nudge(mp, opp), mn, max(32, s.rays // 2))
                err = np.abs(m - (X[ue[:, 0]] + X[ue[:, 1]]) / 2) / [1, e_ref]
                long = np.zeros(len(ue))
                np.maximum.at(long, inv.ravel(), L[cand])
                lg = np.flatnonzero(long > max(4.0, 2 * step)) if len(fl) else np.zeros(0, int)
                u0, u1 = ue[lg].T
                for t in (0.2, 0.8):
                    err[lg, 1] = np.maximum(
                        err[lg, 1],
                        np.abs(
                            lamps(nudge(P[u0] * (1 - t) + P[u1] * t, opp[lg]), mn[lg])
                            - X[u0, 1] * (1 - t)
                            - X[u1, 1] * t
                        )
                        / e_ref,
                    )  # pools of light between the ends of a long edge
                bad = (
                    (err[:, 0] > 0.07 + 0.02 * it)
                    | (err[:, 1] > 0.1 + 0.03 * it)
                    | (long > 3 * reach) & (np.minimum(X[ue[:, 0], 0], X[ue[:, 1], 0]) < 0.8)
                )  # long edges between two hidden ends: look again in the middle
                if not bad.any() or len(T) > 260000:
                    break
                bs = _eid(P, ue[bad, 0], ue[bad, 1])
                fl3 = np.stack([np.isin(_eid(P, T[:, a], T[:, b_]), bs) for a, b_ in ((0, 1), (1, 2), (2, 0))], 1)
                P, N, UV, F, C, X, T = _split(P, N, UV, F, C, X, T, fl3, lambda p, n: ev(p, n))
        E = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])
        E = np.concatenate(
            [E, E[:, ::-1]]
            # corners buried in other geometry take the value of their visible neighbours, or thin things standing on a
            # wall would leave black stains
        )
        for _ in range(4):
            bad = X[:, 0] < 0.05
            k = bad[E[:, 0]] & ~bad[E[:, 1]]
            if not k.any():
                break
            a, w = np.zeros_like(X), np.zeros(len(X))
            np.add.at(a, E[k, 0], X[E[k, 1]])
            np.add.at(w, E[k, 0], 1.0)
            X[w > 0] = a[w > 0] / w[w > 0, None]
        lib.lm_close(h)
        return P, N, UV, T, F, C, X

    def save(s, style_check=True):
        occ = {}
        lods = sorted({l for _, l in s.parts})
        res = {}
        for (n, l), p in s.parts.items():
            m = p['mesh'].cat()
            if m is not None and p['surface'] in ('landmark', 'landmark_cut') and p['bake']:
                occ.setdefault(l, []).append(m[0][m[3]])
        for (n, l), p in s.parts.items():
            if not p['mesh'].P:
                continue
            if p['bake']:
                tr = (
                    np.concatenate(occ.get(l, []) + [v[t] for v, t in s.blockers])
                    if occ.get(l) or s.blockers
                    else np.zeros((1, 3, 3))
                )
                res[n, l] = s._bake(p, tr)
            else:
                m = weld(*p['mesh'].cat())
                res[n, l] = (*m, np.tile([1.0, 0.0], (len(m[0]), 1)))
        mats, chans = [], list(s.channels)
        order = [f for _, f in sorted(s.fins.values(), key=lambda x: x[0])]

        def chan(n):
            if n is None:
                return 0
            if n not in chans:
                raise KeyError(f'{s.id}: style uses channel {n} that was never declared with channel()')
            return chans.index(n)

        for f in order:
            if f.mat not in mats:
                mats.append(f.mat)
        st = np.stack([_style_row(f, chan) for f in order])
        fm = np.array([mats.index(f.mat) for f in order], np.uint32)
        allx = np.concatenate([r[6][:, 1] for r in res.values()])
        fmax = float(np.percentile(allx[allx > 0], 99.7)) if (allx > 0).any() else 0.0
        d = f'{OUT}/{s.group}'
        os.makedirs(d, exist_ok=True)
        files, parts, bb = {}, [], []
        lodmin = max(lods)
        for (n, l), (P, N, UV, T, F, C, X) in res.items():
            p = s.parts[n, l]
            P32 = P.astype(np.float32)
            fl = (
                np.round(np.sqrt(np.clip(X[:, 1] / fmax, 0, 1)) * 127).astype(np.uint32)
                if fmax
                else np.zeros(len(P), np.uint32)
            )
            v = np.zeros((len(P), 8), np.uint32)
            f = v.view(np.float32)
            f[:, :3] = P32
            v[:, 3] = oct_pack(N)
            f[:, 4:6] = UV
            v[:, 6] = fm[F] | F.astype(np.uint32) << 8 | fl << 25
            v[:, 7] = (
                C[:, 0].astype(np.uint32)
                | C[:, 1].astype(np.uint32) << 8
                | C[:, 2].astype(np.uint32) << 16
                | np.round(np.clip(X[:, 0], 0, 1) * 255).astype(np.uint32) << 24
            )
            k = f'{n}{l}'
            files.setdefault(l, {})
            stand = any(q['surface'] == 'landmark_hf' for q in s.parts.values())
            files[l]['v_' + k] = v.ravel()
            files[l]['i_' + k] = T.astype(np.uint32).ravel()
            mn, mx = P32.min(0), P32.max(0)
            bb += [mn, mx]
            parts.append(
                dict(
                    key=k,
                    lod=l,
                    surface=p['surface'],
                    hf=p['surface'] == 'landmark_hf'
                    or (l == lodmin and not stand if p['hf'] is None else p['hf'])
                    and p['surface'] == 'landmark',
                    shadow=p['shadow'],
                    cube=l == lodmin if p['cube'] is None else p['cube'],
                    near=p['near'],
                    far=p['far'],
                    min=mn.astype(float).round(3).tolist(),
                    max=mx.astype(float).round(3).tolist(),
                    tris=len(T),
                    verts=len(P),
                )
            )
        mn, mx = np.min(bb, 0), np.max(bb, 0)
        meta = dict(
            id=s.id,
            materials=mats,
            channels=[s.channels[c] for c in chans],
            floodScale=round(fmax, 5),
            lights=s.lights,
            **s.meta,
        )
        size = 0
        lod_ranges = [
            dict(
                lod=l,
                near=0.0 if l == lods[0] else s.lod_far(l - 1),
                far=None if l == lodmin else s.lod_far(l),
                tris=sum(p['tris'] for p in parts if p['lod'] == l and p['surface'] != 'landmark_hf'),
            )
            for l in lods
        ]
        base = dict(files[lodmin])
        base['st'] = st.ravel()
        if s.sparks:
            q = np.zeros((len(s.sparks), 12), np.float32)
            q[:] = [[*p, sz, *d, g, 0, bl, 0, 0] for p, sz, d, g, _, bl in s.sparks]
            q.view(np.uint32)[:, 8] = [chan(c) for *_, c, _ in s.sparks]
            base['sp'] = q.ravel()
        if s.cv:
            base['cv'] = np.concatenate(s.cv).astype(np.float32).ravel()
            base['ci'] = np.concatenate(s.ci).astype(np.uint32).ravel()
        e = dict(
            id=s.id,
            name=s.name,
            pack=f'{s.group}/{s.id}.pack',
            detail={},
            bounds=dict(min=mn.astype(float).round(2).tolist(), max=mx.astype(float).round(2).tolist()),
            lods=lod_ranges,
            parts=parts,
            replaces=s.replaces,
            collider=int(sum(map(len, s.ci))),
            night=dict(channels=[c for c in chans if c != 'off'], lights=len(s.lights)),
        )
        size += pack.write(f'{d}/{s.id}.pack', meta, base)
        for l in lods:
            if l != lodmin:
                size += pack.write(f'{d}/{s.id}.{l}.pack', dict(id=s.id, lod=l), files[l])
                e['detail'][str(l)] = f'{s.group}/{s.id}.{l}.pack'
        update_index(s.group, e)
        print(
            f'{s.id}: '
            + ', '.join(f'LOD{r["lod"]} {r["tris"]} tris' for r in lod_ranges)
            + f', {len(order)} styles, {len(mats)} materials, collider {e["collider"]} tris, {size / 1e6:.2f} MB, {time.time() - s.t0:.1f} s'
        )
        return e

    def lod_far(s, l):
        return s.lods.get(l, s.near * 3.2**l)


def update_index(group, entry):
    import fcntl

    f = f'{OUT}/{group}.json'
    lock = open(f'{OUT}/.{group}.lock', 'w')
    fcntl.flock(lock, fcntl.LOCK_EX)
    try:
        d = json.load(open(f))
    except Exception:
        d = dict(group=group, landmarks=[])
    d['landmarks'] = sorted([e for e in d['landmarks'] if e['id'] != entry['id']] + [entry], key=lambda e: e['id'])
    tmp = f + '.tmp'
    json.dump(d, open(tmp, 'w'), separators=(',', ':'))
    os.replace(tmp, f)
    lock.close()


# ------------------------------------------------------------------------------------------------ mesh plumbing
def oct_pack(n):
    n = n / np.maximum(np.abs(n).sum(1, keepdims=True), 1e-9)
    u, v = n[:, 0].copy(), n[:, 1].copy()
    neg = n[:, 2] < 0
    uu = (1 - np.abs(v)) * np.where(u >= 0, 1, -1)
    vv = (1 - np.abs(u)) * np.where(v >= 0, 1, -1)
    u[neg], v[neg] = uu[neg], vv[neg]
    return (
        np.round(np.clip(u, -1, 1) * 32767).astype(np.int32) & 0xFFFF
        | (np.round(np.clip(v, -1, 1) * 32767).astype(np.int32) & 0xFFFF) << 16
    ).astype(np.uint32)


def weld(P, N, UV, T, F, C):
    k = np.c_[np.round(P * 1000), np.round(N * 200), np.round(UV * 500), F, C].astype(np.int64)
    _, i, inv = np.unique(k, axis=0, return_index=True, return_inverse=True)
    inv = inv.ravel()
    o = np.argsort(i)
    r = np.empty_like(o)
    r[o] = np.arange(len(o))
    i = i[o]
    T = r[inv][T]
    T = T[(T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 2] != T[:, 0])]
    return P[i], N[i], UV[i], T, F[i], C[i]


def _eid(P, a, b_):
    """edge id from the two end positions, so both sides of a crease agree and no cracks open when an edge is split"""
    i, j = (np.dot(np.round(P[k] * 500).astype(np.int64), np.array([73856093, 19349663, 83492791])) for k in (a, b_))
    return np.minimum(i, j) * 1000003 + np.maximum(i, j)


def _split(P, N, UV, F, C, X, T, fl, ev):
    a = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])[fl.T.ravel()]
    ue, inv = np.unique(np.sort(a, 1), axis=0, return_inverse=True)
    n0 = len(P)
    mid = np.full((3, len(T)), -1)
    mid[fl.T] = inv.ravel() + n0
    p = (P[ue[:, 0]] + P[ue[:, 1]]) / 2
    n = unit(N[ue[:, 0]] + N[ue[:, 1]])
    P, N, UV, F, C, X = (
        np.r_[P, p],
        np.r_[N, n],
        np.r_[UV, (UV[ue[:, 0]] + UV[ue[:, 1]]) / 2],
        np.r_[F, F[ue[:, 0]]],
        np.r_[C, C[ue[:, 0]]],
        np.r_[X, ev(p, n)],
    )
    out = []
    cnt = fl.sum(1)
    out.append(T[cnt == 0])
    for k in range(3):  # one edge split
        m = (cnt == 1) & fl[:, k]
        t = T[m]
        e = mid[k][m]
        i, j, o = t[:, k], t[:, (k + 1) % 3], t[:, (k + 2) % 3]
        out += [np.c_[i, e, o], np.c_[e, j, o]]
        m = (cnt == 2) & ~fl[:, k]
        t = T[m]
        i, j, o = t[:, k], t[:, (k + 1) % 3], t[:, (k + 2) % 3]
        e1, e2 = mid[(k + 1) % 3][m], mid[(k + 2) % 3][m]
        out += [np.c_[i, j, e1], np.c_[i, e1, e2], np.c_[e2, e1, o]]
    m = cnt == 3
    t = T[m]
    a, b_, c = mid[:, m]
    out += [np.c_[t[:, 0], a, c], np.c_[a, t[:, 1], b_], np.c_[c, b_, t[:, 2]], np.c_[a, b_, c]]
    return P, N, UV, F, C, X, np.concatenate(out)


_L = None


def _lib():
    global _L
    if _L:
        return _L
    src, so = os.path.join(ROOT, 'tools/landmarks/bake.c'), os.path.join(ROOT, '.cache/bin/liblmbake.dylib')
    os.makedirs(os.path.dirname(so), exist_ok=True)
    if not os.path.exists(so) or os.path.getmtime(so) < os.path.getmtime(src):
        tmp = f'{so}.{os.getpid()}'
        subprocess.check_call(['cc', '-O3', '-ffast-math', '-fno-finite-math-only', '-shared', '-fPIC', src, '-o', tmp])
        os.replace(tmp, so)
    _L = ctypes.CDLL(so)
    p, i, f = ctypes.c_void_p, ctypes.c_int, ctypes.c_float
    _L.lm_open.restype = p
    _L.lm_open.argtypes = [p, i]
    _L.lm_close.argtypes = [p]
    _L.lm_ao.argtypes = [p, p, i, i, f, f, p]
    _L.lm_flood2.argtypes = [p, p, i, p, i, f, p]
    _L.lm_ray.argtypes = [p, p, i, f, p]
    _L.lm_hit.argtypes = [p, p, i, f, p, p]
    return _L


# ------------------------------------------------------------------------------------------------ city data
def massing(tile, idx):
    """Faces of one City of Toronto massing building: list of (n, 3) world arrays with y = ASL - 75. Use it to measure, not to copy."""
    d = np.load(f'{ROOT}/.cache/stage/mp/Multipatch_{tile}.npz')
    v = d['v'].astype(float) - (0, 75, 0)
    fs = d['fs']
    return [v[fs[g] : fs[g + 1]] for g in np.flatnonzero(d['fb'] == idx)]


def section(faces, y):
    """Horizontal cut through massing faces -> shapely MultiLineString"""
    S = []
    for a in faces:
        b_ = np.roll(a, -1, 0)
        k = (a[:, 1] > y) != (b_[:, 1] > y)
        if k.sum() < 2:
            continue
        A, B = a[k], b_[k]
        q = (A + (B - A) * ((y - A[:, 1]) / (B[:, 1] - A[:, 1]))[:, None])[:, [0, 2]]
        q = q[np.argsort(q @ (q[-1] - q[0]))]
        S += [q[i : i + 2] for i in range(0, len(q) - 1, 2)]
    return shapely.MultiLineString(S)


def osm_way(i):
    """Outline of an OSM building way in world (x, z)."""
    global _OSM
    from proj import ll2w

    if '_OSM' not in globals():
        _OSM = {
            e['id']: e
            for e in json.load(open(f'{ROOT}/.cache/raw/osm/buildings.json'))['elements']
            if e['type'] == 'way'
        }
    g = _OSM[i]['geometry']
    x, z = ll2w(np.array([p['lat'] for p in g]), np.array([p['lon'] for p in g]))
    return ring(np.c_[x, z])


_GROUND = None


def ground_y(x, z):
    """Finished ground height (sidewalk level, y = ASL - 75) at world x, z, scalars or arrays. Comes from the roads module's terrain."""
    global _GROUND
    from terrain import Field

    f = f'{ROOT}/.cache/stage/terrain.npz'
    if _GROUND is None:
        _GROUND = Field.load(f if os.path.exists(f) else f'{ROOT}/.cache/stage/roads/h0.npz')
    y = _GROUND(x, z)
    return y if np.ndim(y) else float(y)
