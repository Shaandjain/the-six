"""Look at the network and the tiles from above, and along a street.
net_preview.py map out.png x0,z0,x1,z1 [px per metre]          lane strips, tracks, nodes, signals, stop control, poles, building footprints
net_preview.py tiles out.png x0,z0,x1,z1 [px per metre] [wire] [below]   the finished ground, deck and marking meshes from .cache/stage/tiles (below: without the decks)
net_preview.py view out.png <camera> [out.png <camera> ...]    what a camera sees of the finished meshes, without the GPU; camera = x,y,z,tx,ty,tz or "x,z,yaw[,height[,tilt]] [deck]" as in lab/roads.html
net_preview.py profile out.png "Bay Street"                    solved height, surveyed ground and poles along a named street"""

import glob, json, os, sys
import cv2, numpy as np, shapely
import config as c
from config import *

KIND = {
    'D': (96, 96, 98),
    'T': (128, 132, 134),
    'B': (110, 150, 90),
    'b': (90, 120, 80),
    'P': (84, 80, 92),
    'S': (80, 80, 80),
}


class Canvas:
    def __init__(s, win, k, bg=(52, 56, 60)):
        s.x0, s.z0, x1, z1 = win
        s.k = k
        s.im = np.full((round((z1 - s.z0) * k), round((x1 - s.x0) * k), 3), bg, np.uint8)

    def px(s, q):
        return np.round((np.asarray(q)[:, :2] - [s.x0, s.z0]) * s.k * 16).astype(np.int32)

    def poly(s, q, col):
        cv2.fillPoly(s.im, [s.px(q)], col, cv2.LINE_AA, 4)

    def line(s, q, col, w=1, closed=False):
        cv2.polylines(s.im, [s.px(q)], closed, col, w, cv2.LINE_AA, 4)

    def dot(s, q, col, r=3):
        a = s.px(np.asarray(q)[None])[0]
        cv2.circle(s.im, (int(a[0]), int(a[1])), int(r * 16), col, -1, cv2.LINE_AA, 4)

    def text(s, q, t, col=(255, 255, 255), size=0.4):
        a = s.px(np.asarray(q)[None])[0] >> 4
        cv2.putText(s.im, t, (int(a[0]), int(a[1])), 0, size, (0, 0, 0), 3, cv2.LINE_AA)
        cv2.putText(s.im, t, (int(a[0]), int(a[1])), 0, size, col, 1, cv2.LINE_AA)


def footprints(win):
    for f in glob.glob(f'{STAGE}/mp/*.npz'):
        d = np.load(f)
        v, fs, fh = d['v'], d['fs'], d['fh']
        a = v[fs[:-1]]
        k = np.flatnonzero(
            (a[:, 0] > win[0]) & (a[:, 0] < win[2]) & (a[:, 2] > win[1]) & (a[:, 2] < win[3]) & (fh == 0)
        )
        for i in k:
            q = v[fs[i] : fs[i + 1]][:, [0, 2]]
            if len(q) > 2 and abs(np.linalg.det([q[1] - q[0], q[2] - q[0]])) > 0.01:
                yield q


def draw_map(out, win, k):
    from net import Net, at, offset, tangents, cum

    n = Net.load()
    C = Canvas(win, k)
    for q in footprints(win):
        C.poly(q, (92, 84, 84))
    for e in sorted(n.edges, key=lambda e: (e.layer, -e.cls)):
        p = e.xz
        if (
            p[:, 0].max() < win[0] - 20
            or p[:, 0].min() > win[2] + 20
            or p[:, 1].max() < win[1] - 20
            or p[:, 1].min() > win[3] + 20
        ):
            continue
        for q in e.sections:
            s = np.unique(np.r_[np.arange(q['s0'], q['s1'], 3.0), q['s1']])
            s = s[s <= e.length + 0.1]
            if len(s) < 2:
                continue
            m = at(np.c_[p, tangents(p)], s)
            r = np.c_[-m[:, 3], m[:, 2]]
            r /= np.hypot(*r.T)[:, None]
            m = m[:, :2]
            for st in q['strips']:
                C.poly(
                    np.r_[m + r * st[3], (m + r * st[4])[::-1]],
                    KIND[st[0]]
                    if e.cls <= C_LOCAL
                    else {C_LANE: (100, 88, 78), C_PATH: (90, 110, 130), C_PED: (120, 100, 120)}.get(
                        e.cls, (74, 74, 78)
                    ),
                )
            for a, b in zip(q['strips'], q['strips'][1:]):
                if q['marks']:
                    C.line(
                        m + r * a[4], (60, 200, 240) if a[1] * b[1] < 0 and 'B' not in a[0] + b[0] else (235, 235, 235)
                    )
            for st in q['strips']:
                if st[2] not in ('', 'none', 'through') and q['marks']:
                    C.text(m[len(m) // 2] + r[len(m) // 2] * (st[3] + st[4]) / 2, st[2][:12], (120, 255, 255), 0.32)
        for u, ctl in ((0, e.stop[0]), (-1, e.stop[1])):
            if ctl:
                d = p[min(4, len(p) - 1)] - p[0] if u == 0 else p[-min(5, len(p))] - p[-1]
                C.dot(
                    p[u] + d / max(np.hypot(*d), 0.1) * min(9, e.length * 0.3),
                    {1: (40, 40, 230), 2: (0, 160, 255), 3: (80, 230, 80)}[int(ctl)],
                    3.5,
                )
    for i in range(len(n.trk_ptr) - 1):
        C.line(n.tram(i)[:, [0, 2]], (255, 190, 60))
    for i in range(len(n.rail_ptr) - 1):
        C.line(n.rail(i)[:, [0, 2]], (170, 120, 200))
    for p, kd in zip(n.node_pos, n.node_kind):
        if win[0] < p[0] < win[2] and win[1] < p[2] < win[3]:
            C.dot(
                p[[0, 2]],
                [(255, 255, 255), (200, 120, 200), (60, 60, 60), (120, 120, 120)][kd],
                2.5 if kd == 0 else 1.6,
            )
    for r in n.signals:
        if win[0] < r['x'] < win[2] and win[1] < r['z'] < win[3]:
            C.text(
                (r['x'], r['z']), 'PX' + r['px'], (120, 255, 120) if r['kind'] == 'signal' else (120, 200, 255), 0.36
            )
    x, z, _, kd = c.poles()
    for a, b, q in zip(x, z, kd):
        if win[0] < a < win[2] and win[1] < b < win[3]:
            C.dot((a, b), [(0, 140, 255), (0, 255, 255), (0, 220, 180), (120, 140, 255), (60, 60, 220)][q], 2)
    cv2.imwrite(out, C.im)
    print(out, C.im.shape)


# b g r of the materials seen from above
TONE = dict(
    asphalt=(70, 68, 68),
    asphalt_new=(54, 52, 52),
    asphalt_patch=(48, 47, 46),
    asphalt_highway=(88, 86, 85),
    concrete_road=(138, 142, 143),
    sidewalk=(168, 172, 174),
    curb=(190, 194, 196),
    paver=(140, 146, 158),
    cobble=(120, 124, 132),
    grass=(62, 118, 86),
    soil=(62, 84, 108),
    gravel=(120, 132, 142),
    ballast=(92, 98, 108),
    sand=(150, 186, 206),
    gardiner_concrete=(178, 184, 188),
    concrete=(160, 164, 166),
    concrete_rough=(134, 138, 142),
    rail_steel=(230, 224, 216),
    steel=(40, 40, 44),
    rust=(40, 52, 78),
    rubber=(44, 44, 46),
    wood=(90, 124, 160),
    metal_dark=(50, 48, 46),
    brick_dark=(60, 80, 150),
    paint_white=(240, 240, 240),
    paint_yellow=(40, 190, 240),
)


def draw_tiles(out, win, k, wire=False, below=False):
    """The compiled meshes themselves. Later triangles cover earlier ones: ground, its paint, then decks from low to high with theirs. below=True leaves the decks out."""
    C = Canvas(win, k)
    names = {i: n for n, i in MATS.items()}
    L = []
    for ix, iz in tiles_of(shapely.box(*win)):
        f = f'{TILES_DIR}/{ix}_{iz}.ground.npz'
        if not os.path.exists(f):
            continue
        d = np.load(f)
        for v, i, base in (('gv', 'gi', 0.0), ('wv', 'wi', 0.1), ('mv', 'mi', 0.5), ('dv', 'di', 1.0)):
            if v not in d.files or not d[v].size or base == 1.0 and below:
                continue
            w = d[v].reshape(-1, 8)
            p = np.ascontiguousarray(w[:, :3]).view(np.float32).astype(float)
            t = d[i].reshape(-1, 3).astype(int)
            q = p[t]
            n = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])
            a = w[t[:, 0], 6:8]
            keep = (
                (n[:, 1] > 1e-6)
                & (q[:, :, 0].max(1) > win[0])
                & (q[:, :, 0].min(1) < win[2])
                & (q[:, :, 2].max(1) > win[1])
                & (q[:, :, 2].min(1) < win[3])
            )
            slope = n[:, 1] / np.maximum(np.linalg.norm(n, axis=1), 1e-9)
            L += [
                (base, y, z[:, [0, 2]], int(m), int(e), s)
                for y, z, m, e, s in zip(q[keep].mean(1)[:, 1], q[keep], a[keep, 0], a[keep, 1], slope[keep])
            ]
    deck = [x for x in L if x[0] == 1.0]
    T = shapely.STRtree(shapely.polygons([x[2] for x in deck])) if deck else None
    if T:  # paint that lies on a deck is drawn after it
        mk = [i for i, x in enumerate(L) if x[0] == 0.5]
        ctr = shapely.points([L[i][2].mean(0) for i in mk]) if mk else []
        a, b = T.query(ctr, predicate='within') if mk else ((), ())
        for i, j in zip(a, b):
            if abs(deck[j][1] - L[mk[i]][1]) < 0.5:
                L[mk[i]] = (1.0, deck[j][1] + 0.3, *L[mk[i]][2:])
    for base, y, q, m, e, s in sorted(L, key=lambda x: (x[0], x[1] if x[0] == 1.0 else 0)):
        nm = names[m] if base != 0.1 else 'water'
        col = np.array(TONE.get(nm, (120, 120, 120)) if nm != 'water' else (140, 100, 60), float)
        if e >> 24 & 255 and nm.startswith('paint') and e & 0xFFFFFF != 0xFFFFFF:
            col = np.array([e >> 16 & 255, e >> 8 & 255, e & 255], float)
        elif base in (0.0, 1.0):
            col = col * (0.55 + 0.45 * s) * (0.82 if e >> 24 & 16 else 1)
        C.poly(q, col.tolist())
        C.line(q, (30, 30, 30), 1, True) if wire else None
    cv2.imwrite(out, C.im)
    print(out, C.im.shape, len(L), 'triangles')


def standing(q):
    """'x,z,yaw[,height[,tilt]]' with an optional ' deck' behind it -> x,y,z,tx,ty,tz of somebody who stands there on the ground or on the highest deck. Yaw as in lab/roads.html: 0 north, 90 west."""
    q, *deck = q.split()
    q = [*map(float, q.split(','))]
    if len(q) == 6:
        return tuple(q)
    x, z, yaw, h, tilt = *q, *(1.4, 0.0)[len(q) - 3 :]
    d = np.load(f'{TILES_DIR}/{int(x // TILE)}_{int(z // TILE)}.ground.npz')
    y = -99.0
    for v, i in (('gv', 'gi'), ('dv', 'di'))[: 1 + len(deck)]:
        a, b, k = (
            np.ascontiguousarray(d[v].reshape(-1, 8)[:, :3])
            .view(np.float32)
            .astype(float)[d[i].reshape(-1, 3).astype(int)]
            .transpose(1, 0, 2)
        )
        area = lambda p, q, r: (q[:, 0] - p[:, 0]) * (r[:, 2] - p[:, 2]) - (q[:, 2] - p[:, 2]) * (r[:, 0] - p[:, 0])
        o = np.array([[x, 0.0, z]])
        w = np.stack([area(o, b, k), area(a, o, k), area(a, b, o)], 1)
        s = area(a, b, k)
        on = (np.abs(s) > 1e-6) & (w * np.sign(s)[:, None] >= 0).all(1)
        y = max(y, *((w * np.stack([a[:, 1], b[:, 1], k[:, 1]], 1)).sum(1)[on] / s[on]), -99.0)
    r, t = np.radians(yaw), np.radians(tilt)
    return x, y + h, z, x - np.sin(r) * np.cos(t), y + h + np.sin(t), z - np.cos(r) * np.cos(t)


def draw_view(out, cam, reach=350.0, W=1280, Ht=720, fov=60.0):
    """What a camera sees, drawn without the GPU: plain colours, one sun, a depth buffer, faces seen from behind left out as in the game. For checking shapes quickly."""
    eye, f = np.array(cam[:3]), np.array(cam[3:6]) - cam[:3]
    f /= np.linalg.norm(f)
    r = np.cross(f, [0, 1.0, 0])
    r /= np.linalg.norm(r)
    M = np.stack([r, np.cross(r, f), f], 1)
    k = W / 2 / np.tan(np.radians(fov / 2))
    sun = np.array([0.45, 0.75, 0.48])
    names = {i: n for n, i in MATS.items()}
    tone = np.array([TONE.get(names[i], (128, 128, 128)) for i in range(len(MATS))], float)
    T, C, B = [], [], []
    for ix, iz in tiles_of(shapely.Point(eye[0], eye[2]).buffer(reach)):
        if not os.path.exists(g := f'{TILES_DIR}/{ix}_{iz}.ground.npz'):
            continue
        d = np.load(g)
        for v, i, near in (('gv', 'gi', 1.0), ('dv', 'di', 1.0), ('wv', 'wi', 1.0), ('mv', 'mi', 1.0012)):
            if v not in d.files or not d[v].size:
                continue
            w = d[v].reshape(-1, 8)
            p = np.ascontiguousarray(w[:, :3]).view(np.float32).astype(float)
            t = d[i].reshape(-1, 3).astype(int)
            q = p[t]
            n = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])
            L = np.linalg.norm(n, axis=1)
            keep = (((eye - q[:, 0]) * n).sum(1) > 0) & (L > 1e-9)
            q, n = q[keep], n[keep] / L[keep, None]
            m, e = w[t[keep, 0], 6].astype(int), w[t[keep, 0], 7]
            col = np.tile([150.0, 104, 62], (len(m), 1)) if v == 'wv' else tone[m]
            col = col * np.stack([e >> 16 & 255, e >> 8 & 255, e & 255], 1) / 255 if v == 'mv' else col
            T.append((q - eye) @ M)
            C.append(col * (0.42 + 0.62 * np.clip(n @ sun, 0, 1))[:, None])
            B.append(np.full(len(q), near))
    T, C, B = np.concatenate(T), np.concatenate(C), np.concatenate(B)
    lo = 0.15
    inside = (T[:, :, 2] > lo).sum(1)
    full, cut = T[inside == 3], []
    for i in np.flatnonzero((inside > 0) & (inside < 3)):  # cut at the near plane
        q = T[i]
        o = []
        for a, b in zip(q, np.roll(q, -1, 0)):
            if a[2] > lo:
                o.append(a)
            if (a[2] > lo) != (b[2] > lo):
                o.append(a + (b - a) * (lo - a[2]) / (b[2] - a[2]))
        cut += [(i, o[0], o[j], o[j + 1]) for j in range(1, len(o) - 1)]
    own = np.r_[np.flatnonzero(inside == 3), [c[0] for c in cut]].astype(int)
    T = np.concatenate([full, np.array([c[1:] for c in cut]).reshape(-1, 3, 3)])
    w = 1 / T[:, :, 2]
    X, Y = W / 2 + k * T[:, :, 0] * w, Ht / 2 - k * T[:, :, 1] * w
    w = w * B[own, None]
    a = (X[:, 1] - X[:, 0]) * (Y[:, 2] - Y[:, 0]) - (X[:, 2] - X[:, 0]) * (Y[:, 1] - Y[:, 0])
    x0, x1, y0, y1 = (
        np.clip(g, 0, s).astype(int)
        for g, s in (
            (np.ceil(X.min(1) - 0.5), W),
            (np.floor(X.max(1) + 0.5), W),
            (np.ceil(Y.min(1) - 0.5), Ht),
            (np.floor(Y.max(1) + 0.5), Ht),
        )
    )
    im, Z = np.tile(np.array([214, 190, 160], float), (Ht, W, 1)), np.zeros((Ht, W))
    for i in np.flatnonzero((x1 > x0) & (y1 > y0) & (np.abs(a) > 1e-9)):
        gx, gy = np.arange(x0[i], x1[i]) + 0.5, np.arange(y0[i], y1[i])[:, None] + 0.5
        s = ((X[i, 2] - gx) * (Y[i, 0] - gy) - (X[i, 0] - gx) * (Y[i, 2] - gy)) / a[i]
        t = ((X[i, 0] - gx) * (Y[i, 1] - gy) - (X[i, 1] - gx) * (Y[i, 0] - gy)) / a[i]
        z = w[i, 0] + s * (w[i, 1] - w[i, 0]) + t * (w[i, 2] - w[i, 0])
        P = Z[y0[i] : y1[i], x0[i] : x1[i]]
        ok = (s >= 0) & (t >= 0) & (s + t <= 1) & (z > P)
        P[ok] = z[ok]
        im[y0[i] : y1[i], x0[i] : x1[i]][ok] = C[own[i]]
    fog = np.exp(-1 / np.maximum(Z, 1e-6) / 900)[..., None]
    cv2.imwrite(out, (im * fog + np.array([214, 190, 160]) * (1 - fog)).clip(0, 255).astype(np.uint8))
    print(out, len(T), 'triangles')


def street_chain(n, name):
    """Edges of a street joined end to end into one long polyline xyz (one carriageway of divided parts), the longest chain first."""
    E = [e for e in n.edges if e.name == name and e.cls <= C_LOCAL and not e.link]
    P = np.concatenate([e.p for e in E])
    ax = np.ptp(P[:, 0]) > np.ptp(P[:, 2])
    k = 0 if ax else 2
    return np.array(
        sorted((float(q[k]), float(q[1]), float(q[0]), float(q[2]), e.layer) for e in E for q in e.p)
    ), 'x (east)' if ax else 'z (south)'


def draw_profile(out, name):
    from net import Net
    from terrain import Field

    n = Net.load()
    A, lab = street_chain(n, name)
    H0 = Field.load(f'{ROADS_DIR}/h0.npz')
    g = H0(A[:, 2], A[:, 3])
    px, pz, py, _ = c.poles()
    from scipy.spatial import cKDTree

    d, i = cKDTree(A[:, 2:4]).query(np.c_[px, pz])
    near = d < 12
    W, Ht = 1800, 620
    lo, hi = min(A[:, 1].min(), g.min()) - 2, max(A[:, 1].max(), g.max()) + 3
    u0, u1 = A[0, 0], A[-1, 0]
    im = np.full((Ht, W, 3), 250, np.uint8)
    X = lambda u: 50 + (np.asarray(u) - u0) / (u1 - u0) * (W - 70)
    Y = lambda y: Ht - 30 - (np.asarray(y) - lo) / (hi - lo) * (Ht - 60)
    for y in range(int(lo), int(hi) + 1, max(1, int((hi - lo) / 12))):
        cv2.line(im, (50, int(Y(y))), (W - 20, int(Y(y))), (225, 225, 225), 1)
        cv2.putText(im, str(y), (8, int(Y(y)) + 4), 0, 0.4, (0, 0, 0), 1, cv2.LINE_AA)
    for u in range(int(u0 // 250) * 250, int(u1), 250):
        if u > u0:
            cv2.line(im, (int(X(u)), 20), (int(X(u)), Ht - 30), (235, 235, 235), 1)
            cv2.putText(im, str(u), (int(X(u)) - 14, Ht - 12), 0, 0.38, (0, 0, 0), 1, cv2.LINE_AA)
    for a, b in zip(A[i[near], 0], py[near]):
        cv2.circle(im, (int(X(a)), int(Y(np.clip(b, lo, hi)))), 2, (0, 150, 255), -1, cv2.LINE_AA)
    for a, b in zip(A[:, 0], g):
        cv2.circle(im, (int(X(a)), int(Y(b))), 1, (160, 160, 160), -1)
    for a, b, l in zip(A[:, 0], A[:, 1], A[:, 4]):
        cv2.circle(
            im, (int(X(a)), int(Y(b))), 1, (0, 0, 0) if l == 0 else (200, 40, 40) if l > 0 else (40, 40, 200), -1
        )
    cv2.putText(
        im,
        f'{name}  {lab}, vertical x{(W - 70) / (u1 - u0) and (Ht - 60) / (hi - lo) / ((W - 70) / (u1 - u0)):.0f}   black road, blue bridge, red tunnel, grey surveyed ground, orange poles',
        (60, 16),
        0,
        0.45,
        (0, 0, 0),
        1,
        cv2.LINE_AA,
    )
    cv2.imwrite(out, im)
    print(out)


if __name__ == '__main__':
    a = sys.argv[1:]
    if a[0] == 'map':
        draw_map(a[1], tuple(map(float, a[2].split(','))), float(a[3]) if len(a) > 3 else 5.0)
    if a[0] == 'tiles':
        draw_tiles(
            a[1], tuple(map(float, a[2].split(','))), float(a[3]) if len(a) > 3 else 5.0, 'wire' in a, 'below' in a
        )
    if a[0] == 'view':
        [draw_view(o, standing(q)) for o, q in zip(a[1::2], a[2::2])]
    if a[0] == 'profile':
        draw_profile(a[1], a[2])
