"""Judge a car mesh against the measurements in data/car/: photo overlays, silhouette scores, distance to the measured curves, judging sheet.
  .cache/venv/bin/python tools/car/eval.py car.npz [more.npz part.blend ...] [--out DIR] [--photos 143,144] [--only photos,ortho,curves,judge] [--add tyres,wing,mirrors] [--focus lamp_front:.35] [--curves head,drl] [--flap up]
Inputs are Mesh files (common.Mesh.save) or .blend files (visible objects, modifiers applied, car in Blender axes); several inputs make one car. The word guide stands for the stored guide car.
Writes to .cache/car/eval/<name>/ :
  photo_<id>.jpg   photo | model / overlay (red: outline of the model, green: outline of the real car, cyan: material borders, yellow: creases) | alternating strips of both
  photos.jpg       all overlays small        judge_clay.jpg, judge_zebra.jpg, judge_paint.jpg   six directions, whole car from 9 m and details from 3 m
  ortho.jpg        silhouettes in parallel projection      report.json   all numbers: IoU, outline distance, distance of every measured curve to the surface and to the nearest modelled edge
--add completes an unfinished car with parts of the guide mesh (data/car/guide/*.npz) so that the silhouettes can be compared. --focus NAME[:radius] or x,y,z[:radius] zooms every photo to one place; meshes smaller than half a car are zoomed to by themselves.
The wing flap lies flat on some of the photographed cars and is raised on others: say which one the model has (--flap, default flat); photos with the other position are scored without the flap.
Everything is drawn by a small software renderer (numpy): no Blender, no noise, the same picture every time. Only .blend inputs start Blender, to convert them."""

import json, os, subprocess, sys, time
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *

LOOKS = ('clay', 'zebra', 'paint')
CLEAR = {'glass': 0.55, 'lamp_lens': 0.9, 'glass_dark': 0.08}  # share of light that passes straight through


def aim(pos, target, f, w, h):
    """camera at pos looking at target; f in image widths"""
    p, t = np.asarray(pos, float), np.asarray(target, float)
    d = (t - p) / np.linalg.norm(t - p)
    r = np.cross(d, [0, 1, 0])
    r /= np.linalg.norm(r)
    return Cam(f * w, w / 2, h / 2, w, h, np.stack([r, np.cross(d, r), d]), p)


def orbit(target, az, el, dist):
    """position around target; az 0 = ahead of the nose, 90 = the car's right side, degrees"""
    a, e = np.radians(az), np.radians(el)
    return np.asarray(target, float) + dist * np.array([np.sin(a) * np.cos(e), np.sin(e), -np.cos(a) * np.cos(e)])


# judging views: azimuth, elevation, focal length for the whole car from 9 m; target and elevation for the look from 3 m
VIEWS = {
    'front left': (-38, 6, 1.95, (-0.62, 0.58, -1.60), 11),
    'left side': (-90, 4, 1.78, (-0.88, 0.60, 0.35), 7),
    'rear right': (142, 8, 1.95, (0.70, 0.70, 1.65), 12),
    'front': (0, 3, 3.0, (0, 0.52, -2.10), 11),
    'rear': (180, 5, 3.0, (0, 0.62, 2.15), 9),
    'high right': (35, 32, 1.75, (0.25, 0.80, -1.10), 36),
}


def judge_views(w=660, h=412):
    out = {}
    for k, (az, el, f, t, e2) in VIEWS.items():
        c = (0, 0.62, 0)
        out[k + ' 9 m'] = aim(orbit(c, az, el, 9), c, f, w, h)
        out[k + ' 3 m'] = aim(orbit(t, az, e2, 3), t, 1.35, w, h)
    return out


# orthographic views: image right, down, viewing direction; range along right and down; coordinates used in
# outlines.json
ORTHO = {
    'side': ((0, 0, 1), (0, -1, 0), (1, 0, 0), (-2.42, 2.42), (-1.42, 0.06)),
    'front': ((-1, 0, 0), (0, -1, 0), (0, 0, 1), (-1.12, 1.12), (-1.42, 0.06)),
    'rear': ((1, 0, 0), (0, -1, 0), (0, 0, -1), (-1.12, 1.12), (-1.42, 0.06)),
    'top': ((0, 0, 1), (-1, 0, 0), (0, -1, 0), (-2.42, 2.42), (-1.12, 1.12)),
}
RES = 0.002  # metres per pixel of the orthographic silhouettes


def ortho_px(view, P):
    """car space -> pixels of an orthographic view"""
    r, d, _, a, b = ORTHO[view]
    P = np.asarray(P, float)
    return np.stack([(P @ np.array(r, float) - a[0]) / RES, (P @ np.array(d, float) - b[0]) / RES], -1)


def ortho_size(view):
    _, _, _, a, b = ORTHO[view]
    return round((a[1] - a[0]) / RES), round((b[1] - b[0]) / RES)


def plane_px(view, q):
    """outlines.json coordinates (side: z, y; front and rear: x, y; top: x, z) -> pixels of the orthographic view"""
    q = np.asarray(q, float)
    z = np.zeros(len(q))
    P = {'side': np.stack([z, q[:, 1], q[:, 0]], 1), 'top': np.stack([q[:, 0], z, q[:, 1]], 1)}.get(
        view, np.stack([q[:, 0], q[:, 1], z], 1)
    )
    return ortho_px(view, P)


# ================================================================ software renderer (rasterise() in common.py finds
# the visible triangle of every pixel, the rest is numpy)
class Shot:
    """what a camera sees of a mesh: per hit pixel (supersampled ss times) position, normal towards the viewer, material number. cam: Cam or the name of an orthographic view"""

    def __init__(s, cam, m, ss=2):
        s.ss = ss
        if isinstance(cam, str):
            W, H = ortho_size(cam)
            s.W, s.H = W, H
            q = ortho_px(cam, m.v)
            fwd = np.array(ORTHO[cam][2], float)
            z = m.v @ fwd
            near = 20 - z
            s.ss = ss = 1
        else:
            s.W, s.H = cam.w * ss, cam.h * ss
            q, z = cam.project(m.v, True)
            q = q * ss
            near = np.where(z > 0.05, 1 / np.maximum(z, 0.05), -1)
        s.hit, s.tri, w = rasterise(q, near, m.f, s.W, s.H)
        c = m.f[s.tri]
        if not isinstance(cam, str):
            w = w * near[c]
            w = w / w.sum(1, keepdims=True)
        s.P = np.einsum('ij,ijk->ik', w, m.v[c]).astype(np.float32)
        N = np.einsum('ij,ijk->ik', w, m.n[c])
        s.slot = m.mat[s.tri]
        V = np.broadcast_to(-fwd, s.P.shape) if isinstance(cam, str) else cam.C - s.P
        s.z = np.linalg.norm(V, axis=1).astype(np.float32)
        s.V = V / s.z[:, None]
        N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
        s.N = np.where((N * s.V).sum(1, keepdims=True) < 0, -N, N).astype(np.float32)
        s.f = getattr(cam, 'f', 1 / RES) * ss

    def image(s, v, bg=0):
        """per-pixel values -> picture at full size"""
        v = np.asarray(v)
        im = np.full((s.W * s.H, *v.shape[1:]), bg, v.dtype)
        im[s.hit] = v
        return im.reshape(s.H, s.W, *v.shape[1:])

    @property
    def mask(s):
        return s.image(np.ones(len(s.hit), bool), False)

    def light_left(s):
        """darkening in hollows: how far a pixel lies behind its surroundings, at three sizes"""
        import cv2

        hit = s.mask.astype(np.float32)
        Z = s.image(s.z)
        ao = np.ones(len(s.hit), np.float32)
        far = float(np.median(s.z)) if len(s.z) else 1
        for r, k in ((0.025, 0.45), (0.08, 0.55), (0.25, 0.55)):
            q = int(r * s.f / far)
            if q < 1:
                continue
            q = 2 * q + 1
            blur = lambda a: cv2.blur(
                cv2.blur(a, (q, q), borderType=cv2.BORDER_CONSTANT), (q, q), borderType=cv2.BORDER_CONSTANT
            )
            b = blur(Z) / np.maximum(blur(hit), 1e-3)
            ao *= 1 - k * np.clip((s.z - b.ravel()[s.hit]) / r - 0.10, 0, 1)
        return ao

    def lines(s, turn=0.80):
        """(material borders, creases) as pictures"""
        slot = s.image(s.slot.astype(np.int32), -1)
        N = s.image(s.N)
        hit = slot >= 0
        border, crease = np.zeros(hit.shape, bool), np.zeros(hit.shape, bool)
        for ax in (0, 1):
            both = hit & np.roll(hit, -1, ax)
            border |= both & (slot != np.roll(slot, -1, ax))
            crease |= both & np.roll(hit, -2, ax) & ((N * np.roll(N, -2, ax)).sum(2) < turn)
        return border, crease & ~border


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def shade(s, look, names, paint=None, ao=None):
    """linear colour per hit pixel; the light is a function of normal and mirror direction only.
    clay: grey under a soft sky with one broad key light. zebra: stripes of long light tubes, along the car, or across it (zebra_t). paint: dark clear coat in a light tent. photo: real colours under an overcast sky"""
    N, V = s.N, s.V
    nv = np.clip((N * V).sum(1), 0, 1)
    R = 2 * nv[:, None] * N - V
    ao = s.light_left() if ao is None else ao
    ny, ry = N[:, 1], R[:, 1]
    grey = lambda x: np.repeat(np.asarray(x, np.float32)[:, None], 3, 1)
    if look == 'clay':
        return grey(
            ((ny * 0.5 + 0.5) * 0.30 + np.maximum(N @ np.array([-0.42, 0.82, -0.38], np.float32), 0) * 0.42 + 0.05)
            * ao**1.3
        )
    if look.startswith('zebra'):
        return grey(
            smooth(np.sin(np.arctan2(R[:, 2] if look.endswith('t') else R[:, 0], ry) * 13), -0.12, 0.12) * 0.80 + 0.03
        )
    M = [MATS.get(n, ((0.5, 0, 0.5), 0.5, 0, '')) for n in names]
    col = np.array([m[0] for m in M], np.float32)
    rough, metal = (np.array([m[i] for m in M], np.float32)[s.slot] for i in (1, 2))
    if 'paint' in names:
        col[names.index('paint')] = (paint or col[names.index('paint')]) if look == 'photo' else (0.010, 0.014, 0.022)
    col = col[s.slot]
    soft = 0.04 + rough * 0.9
    F = 0.045 + (1 - nv) ** 5 * np.maximum(0, 0.95 - rough)
    if look == 'photo':
        g = smooth(ry, -soft * 0.5, soft * 0.5)
        light = 0.16 * (1 - g) + g * (np.maximum(ry, 0) * 0.45 + 0.55)
        irr = ny * 0.38 + 0.52
    else:
        x = np.abs(R[:, 0]) / np.maximum(ry, 0.05)
        e = soft * 0.3
        up = smooth(ry, 0.05, 0.3)
        roof = (1 - smooth(x, 0.30 - e, 0.30 + e)) + smooth(x, 0.72 - e, 0.72 + e) * (1 - smooth(x, 0.92 - e, 0.92 + e))
        band = smooth(ry, 0.08 - e, 0.08 + e) * (1 - smooth(ry, 0.24 - e, 0.24 + e))
        light = (roof * up + band * 0.75) * 11 + ry * 0.25 + 0.30
        irr = ny * 0.30 + 0.42
    return col * ((1 - metal) * irr * ao)[:, None] + (light * np.sqrt(ao) * np.where(metal > 0, 0.9 * metal + 0.05, F))[
        :, None
    ] * (1 - metal[:, None] + metal[:, None] * col)


def picture(cam, m, looks, paint=None, bg=(118, 118, 118), ss=2, want_lines=False):
    """{look: 8-bit BGR picture}, and with want_lines (car mask, borders, creases) at ss times the size. Glass is a second layer in front of what lies behind it"""
    import cv2

    clear = np.array([CLEAR.get(n, 0) for n in m.names], np.float32)
    glassy = clear[m.mat] > 0.1
    part = lambda k: Mesh(m.v, m.f[k], m.n, m.uv, m.mat[k], m.names)
    a, b = Shot(cam, part(~glassy), ss), Shot(cam, part(glassy), ss) if glassy.any() else None
    ao = a.light_left()
    aob = b.light_left() if b else None
    out = {}
    if b:
        za = a.image(a.z, np.float32(1e9)).ravel()[b.hit]
        front = b.z < za
    for look in looks:
        im = np.zeros((a.W * a.H, 3), np.float32)
        al = np.zeros(a.W * a.H, np.float32)
        im[a.hit] = shade(a, look, m.names, paint, ao)
        al[a.hit] = 1
        if b:
            c = shade(b, look, m.names, paint, aob)
            t = np.where(look in ('clay', 'zebra', 'zebra_t'), 0, clear[b.slot])[:, None]
            p = b.hit[front]
            im[p] = c[front] * (1 - t[front]) + im[p] * t[front] + (al[p] == 0)[:, None] * t[front] * 0.012
            al[p] = 1
        g = (np.array(bg[::-1], np.float32) / 255) ** 2.2
        im = im + (1 - al)[:, None] * g
        im = cv2.resize(np.minimum(im, 1).reshape(a.H, a.W, 3), (a.W // ss, a.H // ss), interpolation=cv2.INTER_AREA)
        im = np.where(im < 0.0031308, im * 12.92, 1.055 * np.maximum(im, 1e-9) ** (1 / 2.4) - 0.055)
        out[look] = (np.clip(im, 0, 1)[..., ::-1] * 255 + 0.5).astype(np.uint8)
    if not want_lines:
        return out
    if b:  # nearest of both layers
        c = Shot.__new__(Shot)
        c.W, c.H, c.ss, c.f = a.W, a.H, ss, a.f
        keep = np.ones(a.W * a.H, bool)
        keep[b.hit[front]] = False
        k = keep[a.hit]
        c.hit = np.r_[a.hit[k], b.hit[front]]
        c.slot = np.r_[a.slot[k], b.slot[front]]
        c.N = np.concatenate([a.N[k], b.N[front]])
        a = c
    return out, (a.mask, *a.lines())


# ================================================================ measuring
def closest(m, P, k=12, step=0.02):
    """nearest surface point for every point: (distance, position, side: + when P lies outside the surface)"""
    from scipy.spatial import cKDTree

    v = m.v.astype(float)
    A, B, C = v[m.f[:, 0]], v[m.f[:, 1]], v[m.f[:, 2]]
    L = np.maximum(
        np.maximum(np.linalg.norm(B - A, axis=1), np.linalg.norm(C - B, axis=1)), np.linalg.norm(A - C, axis=1)
    )
    n = np.clip(np.ceil(L / step), 1, 80).astype(int)
    S, T = [], []
    for q in np.unique(n):  # a lattice of sample points on every triangle, finer than step
        i = np.flatnonzero(n == q)
        a, b = np.meshgrid(np.arange(q), np.arange(q))
        ok = a + b < q
        u, w = (a[ok] + 1 / 3) / q, (b[ok] + 1 / 3) / q
        S.append((A[i, None] * (1 - u - w)[:, None] + B[i, None] * u[:, None] + C[i, None] * w[:, None]).reshape(-1, 3))
        T.append(np.repeat(i, len(u)))
    S, T = np.concatenate(S), np.concatenate(T)
    _, j = cKDTree(S).query(P, min(k, len(S)))
    t = T[np.atleast_2d(j).reshape(len(P), -1)]
    Q = tri_nearest(P[:, None], A[t], B[t], C[t])
    d = np.linalg.norm(Q - P[:, None], axis=2)
    b = d.argmin(1)
    r = np.arange(len(P))
    t = t[r, b]
    Q = Q[r, b]
    N = np.cross(B[t] - A[t], C[t] - A[t])
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-20)
    return d[r, b], Q, ((P - Q) * N).sum(1)


def tri_nearest(p, a, b, c):
    """closest point of triangles abc to p, any leading shape"""
    ab, ac, ap = b - a, c - a, p - a
    dot = lambda x, y: (x * y).sum(-1, keepdims=True)
    seg = lambda o, e: o + e * np.clip(dot(p - o, e) / np.maximum(dot(e, e), 1e-24), 0, 1)
    d00, d01, d11, d20, d21 = dot(ab, ab), dot(ab, ac), dot(ac, ac), dot(ap, ab), dot(ap, ac)
    q = d00 * d11 - d01 * d01
    q = np.where(np.abs(q) < 1e-24, 1e-24, q)
    v, w = (d11 * d20 - d01 * d21) / q, (d00 * d21 - d01 * d20) / q
    inside = (v >= 0) & (w >= 0) & (v + w <= 1)
    best = np.where(inside, a + v * ab + w * ac, seg(a, ab))
    for o, e in ((b, c - b), (a, ac)):
        x = seg(o, e)
        best = np.where(~inside & (dot(p - x, p - x) < dot(p - best, p - best)), x, best)
    return best


def feature_edges(m, deg=28):
    """points every 4 mm on the edges a viewer sees as lines: material borders, open borders, creases sharper than deg"""
    q = np.round(m.v.astype(float) * 1e5).astype(np.int64) + (1 << 20)
    _, w = np.unique(q[:, 0] << 42 | q[:, 1] << 21 | q[:, 2], return_inverse=True)
    F = w.reshape(-1)[m.f].astype(np.int64)
    v = m.v.astype(float)
    fn = np.cross(v[m.f[:, 1]] - v[m.f[:, 0]], v[m.f[:, 2]] - v[m.f[:, 0]])
    fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-20)
    e = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]])
    idx = np.concatenate([m.f[:, [0, 1]], m.f[:, [1, 2]], m.f[:, [2, 0]]])
    t = np.tile(np.arange(len(F)), 3)
    key = e.min(1) * (F.max() + 1) + e.max(1)
    o = np.argsort(key, kind='stable')
    key, idx, t = key[o], idx[o], t[o]
    first = np.r_[True, key[1:] != key[:-1]]
    s = np.flatnonzero(first)
    c = np.diff(np.r_[s, len(key)])
    t0, t1 = t[s], t[np.minimum(s + 1, len(t) - 1)]
    ok = (c == 1) | (c == 2) & ((m.mat[t0] != m.mat[t1]) | ((fn[t0] * fn[t1]).sum(1) < np.cos(np.radians(deg))))
    a, b = v[idx[s[ok], 0]], v[idx[s[ok], 1]]
    n = np.maximum(1, np.ceil(np.linalg.norm(b - a, axis=1) / 0.004)).astype(int)
    r = np.repeat(np.arange(len(a)), n)
    f = (np.arange(len(r)) - np.repeat(np.cumsum(n) - n, n) + 0.5) / n[r]
    return a[r] + (b - a)[r] * f[:, None]


def curve_scores(m, only=None, whole=True):
    """{curve: mean, worst distance to the surface in mm, mean offset (+ = the measured curve lies outside the mesh), mean and worst distance to the nearest modelled edge}"""
    from scipy.spatial import cKDTree

    C = Curves()
    names = [n for n in C if (only is None or n in only) and C.info[n].get('kind') != 'derived']
    P, tag = [], []
    for n in names:
        q = resample(C[n], step=0.01, closed=C.closed(n))
        half = [q] if C.info[n]['side'] in 'RL' or m.v[:, 0].min() > -0.02 else [q, mirror(q)]
        half = [mirror(q)] if C.info[n]['side'] in 'SC' and m.v[:, 0].max() < 0.02 else half
        for h in half:
            P.append(h)
            tag += [n] * len(h)
    P, tag = np.concatenate(P), np.array(tag)
    d, _, s = closest(m, P)
    e = feature_edges(m)
    de = cKDTree(e).query(P)[0] if len(e) else np.full(len(P), np.nan)
    out = {}
    for n in names:
        i = tag == n
        if only is None and not whole and (d[i] < 0.06).mean() < 0.6:
            continue  # not part of this mesh
        out[n] = dict(
            mean=round(d[i].mean() * 1000, 1),
            max=round(d[i].max() * 1000, 1),
            offset=round(s[i].mean() * 1000, 1),
            edge=round(float(de[i].mean() * 1000), 1),
            edge_max=round(float(de[i].max() * 1000), 1),
        )
    return out


def silhouette_score(a, b, skip=None):
    """(IoU, mean, 95 % and worst distance between the outlines in pixels, both ways) of two bool masks; skip: pixels to leave out"""
    import cv2

    ok = np.ones(a.shape, bool) if skip is None else ~skip
    iou = (a & b & ok).sum() / max(1, ((a | b) & ok).sum())
    k = np.ones((3, 3), np.uint8)
    edge = lambda m: (cv2.erode(m.astype(np.uint8), k, borderValue=1) == 0) & m
    far = cv2.dilate((~ok).astype(np.uint8), np.ones((9, 9), np.uint8)) == 0 if skip is not None else ok
    ea, eb = edge(a), edge(b)
    if not ea.any() or not eb.any():
        return float(iou), np.nan, np.nan, np.nan
    D = lambda e: cv2.distanceTransform((~e).astype(np.uint8), cv2.DIST_L2, 5)
    d = np.concatenate([D(eb)[ea & far], D(ea)[eb & far]])
    return float(iou), float(d.mean()), float(np.percentile(d, 95)), float(d.max())


# ================================================================ sheets
def text(im, s, x, y, col=(255, 255, 255), size=0.5):
    import cv2

    cv2.putText(im, s, (int(x), int(y)), cv2.FONT_HERSHEY_SIMPLEX, size, (0, 0, 0), 3, cv2.LINE_AA)
    cv2.putText(im, s, (int(x), int(y)), cv2.FONT_HERSHEY_SIMPLEX, size, col, 1, cv2.LINE_AA)


def ink(im, a, col, k=1.0):
    """draw a supersampled line picture in one colour"""
    import cv2

    a = (
        np.minimum(cv2.resize(a.astype(np.float32), im.shape[1::-1], interpolation=cv2.INTER_AREA) * 1.6, 1)[..., None]
        * k
    )
    im[:] = (im * (1 - a) + np.array(col, np.float32) * a).astype(np.uint8)


def rim(a):
    """outline pixels of a mask"""
    import cv2

    a = a.astype(np.uint8)
    return cv2.morphologyEx(a, cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8)) > 0


def focus_box(cam, c, r):
    """part of a photo around a place on the car (both sides are tried), or None when it is hidden or outside"""
    best = None
    for sd in (1, -1) if c[0] > 0.1 else (1,):
        q = c * [sd, 1, 1]
        n = (q - [0, 0.45, np.clip(q[2], -1.5, 1.7)]) * [1.4, 1.1, 1.8]
        view = cam.C - q
        f = n @ view / np.linalg.norm(n) / np.linalg.norm(view)
        (uv,), (z,) = cam.project(q, True)
        rad = cam.f * r / max(z, 0.5)
        if (best is None or f > best[0]) and f > 0.12 and 0 < uv[0] < cam.w and 0 < uv[1] < cam.h:
            best = (f, uv, rad)
    if best is None:
        return None
    (u, w), q = best[1], best[2]
    return max(0, int(u - q * 1.25)), max(0, int(w - q)), min(cam.w, int(u + q * 1.25)), min(cam.h, int(w + q))


def photo_sheet(k, cam, box, m, whole, px, out, paint, flaps=None):
    """compare one photo -> (scores, small overlay). flaps: the wing flap in both positions, given when it stands differently in this photo; the score leaves that zone out"""
    import cv2

    x0, y0, x1, y1 = box
    s = min(px / (x1 - x0), 3.0)
    c = cam.crop(x0, y0, x1, y1, s)
    W, H = c.w, c.h
    pic, (car, border, crease) = picture(c, m, ['photo'], paint, want_lines=True)
    model = pic['photo']
    ph = cv2.imread(ref_image(k))[y0:y1, x0:x1]
    ph = cv2.resize(ph, (W, H), interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC)
    ov = (ph * 0.62).astype(np.uint8)
    row = None
    ink(ov, crease, (0, 220, 255), 0.6)
    ink(ov, border, (255, 220, 0), 0.9)
    if os.path.exists(ref_mask(k)):
        g = cv2.resize(cv2.imread(ref_mask(k), 0)[y0:y1, x0:x1], car.shape[::-1], interpolation=cv2.INTER_NEAREST)
        ink(ov, rim(g == 255), (70, 255, 70))
        if whole:
            skip = (
                g == 128
                if flaps is None
                else (g == 128) | (cv2.dilate(Shot(c, flaps).mask.astype(np.uint8), np.ones((19, 19), np.uint8)) > 0)
            )
            iou, d, d95, dm = silhouette_score(car, g == 255, skip)
            mm = np.linalg.norm(c.C - [0, 0.6, 0]) / (c.f * 2) * 1000
            row = dict(
                iou=round(iou, 4),
                px=round(d / 2, 2),
                mm=round(d * mm, 1),
                mm95=round(d95 * mm, 1),
                mm_max=round(dm * mm, 1),
            )
    ink(ov, rim(car), (60, 60, 255))
    n = max(4, W // 125)
    wipe = ph.copy()
    for i in range(0, n, 2):
        wipe[:, W * i // n : W * (i + 1) // n] = model[:, W * i // n : W * (i + 1) // n]
    ph = ph.copy()
    text(ph, k, 8, 18)
    text(model, 'model', 8, 18)
    text(
        ov,
        'overlay' + (f'  IoU {row["iou"]:.3f}  outline {row["mm"]:.0f} mm (95% {row["mm95"]:.0f})' if row else ''),
        8,
        18,
    )
    cv2.imwrite(
        os.path.join(out, f'photo_{k}.jpg'),
        np.vstack([np.hstack([ph, model]), np.hstack([ov, wipe])]),
        [cv2.IMWRITE_JPEG_QUALITY, 90],
    )
    return row, ov


def ortho_sheet(view, m, O):
    """silhouette in parallel projection against outlines.json -> (scores, picture)"""
    import cv2

    s = Shot(view, m)
    car = s.mask
    border, crease = s.lines()
    g = np.zeros(car.shape, np.uint8)
    poly = lambda q: [np.round((plane_px(view, np.array(r)) - 0.5) * 16).astype(np.int32) for r in q]
    cv2.fillPoly(g, poly(O['outer']), 1, cv2.LINE_8, 4)
    O.get('holes') and cv2.fillPoly(g, poly(O['holes']), 0, cv2.LINE_8, 4)
    g = g > 0
    iou, d, d95, dm = silhouette_score(car, g)
    r = dict(
        iou=round(iou, 4),
        mm=round(d * RES * 1000, 1),
        mm95=round(d95 * RES * 1000, 1),
        mm_max=round(dm * RES * 1000, 1),
    )
    im = np.full((*car.shape, 3), 245, np.uint8)
    im[car & g] = (205, 205, 205)
    im[border | crease] = (150, 150, 150)
    im[car & ~g] = (90, 90, 235)
    im[~car & g] = (90, 200, 90)
    text(
        im,
        f'{view}  IoU {iou:.4f}  outline {r["mm"]} mm, 95% {r["mm95"]}, worst {r["mm_max"]}   red: model sticks out, green: model missing',
        12,
        26,
        size=0.7,
    )
    return r, im


def convert(files, out):
    """.blend files -> one Mesh file, through Blender"""
    job = os.path.join(out, 'convert.json')
    json.dump(dict(files=[os.path.abspath(f) for f in files], out=os.path.join(out, 'mesh.npz')), open(job, 'w'))
    p = subprocess.run(
        [
            'node',
            path('tools', 'slot.mjs'),
            'blender',
            '--',
            BLENDER,
            '-b',
            '--factory-startup',
            '-P',
            os.path.abspath(__file__),
            '--',
            job,
        ],
        capture_output=True,
        text=True,
        cwd=ROOT,
    )
    os.remove(job)
    if 'converted' not in p.stdout:
        raise SystemExit('Blender failed:\n' + p.stdout[-3000:] + p.stderr[-3000:])
    m = Mesh.load(os.path.join(out, 'mesh.npz'))
    os.remove(os.path.join(out, 'mesh.npz'))
    return m


def worker(job):
    import bpy

    parts = []
    for f in job['files']:
        bpy.ops.wm.open_mainfile(filepath=f)
        parts.append(bl_mesh(weld=False))
    Mesh.join(parts).save(job['out'], fast=True)
    print('converted')


def main(argv):
    import argparse, cv2
    from concurrent.futures import ThreadPoolExecutor

    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('mesh', nargs='+')
    ap.add_argument('--out')
    ap.add_argument('--photos', default='')
    ap.add_argument('--only', default='photos,ortho,curves,judge')
    ap.add_argument('--add', default='')
    ap.add_argument('--focus', default='')
    ap.add_argument('--curves', default='')
    ap.add_argument('--flap', default='flat', choices=('flat', 'up'), help='position of the wing flap in this model')
    ap.add_argument('--px', type=int, default=1000, help='width of the photo pictures')
    ap.add_argument(
        '--paint',
        default='',
        help='r,g,b linear body colour in the photo pictures instead of the colour of the photographed car',
    )
    a = ap.parse_args(argv)
    t0 = time.time()
    only = a.only.split(',')
    cv2.setNumThreads(1)
    out = os.path.abspath(a.out or path('.cache', 'car', 'eval', os.path.splitext(os.path.basename(a.mesh[0]))[0]))
    os.makedirs(out, exist_ok=True)
    part = lambda x: path('data', 'car', 'guide', x + '.npz')
    flap = {'flat': 'flap', 'up': 'flap_up'}
    add = [x for x in a.add.split(',') if x]
    add = [part(x) for x in add + [flap[a.flap]] * ('wing' in add and not {'flap', 'flap_up'} & set(add))]
    if a.mesh == ['guide']:
        a.mesh = [
            part(x[:-4])
            for x in sorted(os.listdir(path('data', 'car', 'guide')))
            if x.endswith('.npz') and x[:-4] != flap['up' if a.flap == 'flat' else 'flat']
        ]
    missing = [f for f in list(a.mesh) + add if not os.path.exists(f)]
    if missing:
        raise SystemExit('not found: ' + ', '.join(missing))
    blends = [f for f in a.mesh if f.endswith('.blend')]
    own = Mesh.join(
        [Mesh.load(f) for f in a.mesh if not f.endswith('.blend')] + ([convert(blends, out)] if blends else [])
    )
    m = Mesh.join([own] + [Mesh.load(f) for f in add]) if add else own
    size = np.ptp(own.v, axis=0)
    whole = bool(np.ptp(m.v[:, 2]) > 3)
    P = Points()
    rep = dict(
        mesh=a.mesh, add=a.add, triangles=len(own.f), size=np.round(size, 4).tolist(), photos={}, ortho={}, curves={}
    )
    print(f'{len(own.f)} triangles, size {rep["size"]} m, loaded in {time.time() - t0:.1f} s', flush=True)
    focus = None
    if a.focus:
        n, _, r = a.focus.partition(':')
        focus = (P[n] if n in P else np.array([float(x) for x in n.split(',')]), float(r or 0.4))
    elif not whole:
        v = own.v * [1 if own.v[:, 0].max() > -own.v[:, 0].min() - 1e-3 else -1, 1, 1]
        v = v[v[:, 0] >= -1e-3]
        c = (v.min(0) + v.max(0)) / 2
        focus = (c, float(np.linalg.norm(v - c, axis=1).max()) * 1.1)
    pool = ThreadPoolExecutor(3)
    jobs, info = {}, load('photos')
    paint = tuple(float(x) for x in a.paint.split(',')) if a.paint else None
    if 'photos' in only:
        both = Mesh.join([Mesh.load(part(x)) for x in flap.values()]) if whole else None
        for k, cam in cameras().items():
            box = focus_box(cam, *focus) if focus else (0, 0, cam.w, cam.h)
            if (not a.photos or k in a.photos.split(',')) and box:
                jobs[k] = pool.submit(
                    photo_sheet,
                    k,
                    cam,
                    box,
                    m,
                    whole and not focus,
                    a.px,
                    out,
                    paint or tuple(info[k].get('paint', (0.8, 0.8, 0.8))),
                    both if info[k].get('flap', 'flat') != a.flap else None,
                )
    O = (
        load('outlines')['views']
        if 'ortho' in only and whole and os.path.exists(os.path.join(DATA, 'outlines.json'))
        else {}
    )
    ortho = {k: pool.submit(ortho_sheet, k, m, O[k]) for k in O}
    side = lambda k: 'zebra_t' if k.startswith(('front 9', 'front 3', 'rear 9', 'rear 3')) else 'zebra'
    J = judge_views() if 'judge' in only else {}
    judge = {k: pool.submit(picture, c, m, ['clay', side(k), 'paint'], None, (70, 68, 66)) for k, c in J.items()}
    curves = (
        pool.submit(curve_scores, own, a.curves.split(',') if a.curves else None, whole) if 'curves' in only else None
    )
    # ---- photos
    tiles = []
    for k, j in jobs.items():
        r, ov = j.result()
        tiles.append(ov)
        rep['photos'].update({k: r} if r else {})
    if tiles:
        w = 660
        t = [cv2.resize(x, (w, round(x.shape[0] * w / x.shape[1])), interpolation=cv2.INTER_AREA) for x in tiles]
        rows = []
        for i in range(0, len(t), 3):
            h = max(x.shape[0] for x in t[i : i + 3])
            rows.append(
                np.hstack(
                    [cv2.copyMakeBorder(x, 0, h - x.shape[0], 0, 0, cv2.BORDER_CONSTANT) for x in t[i : i + 3]]
                    + [np.zeros((h, w * (3 - len(t[i : i + 3])), 3), np.uint8)]
                )
            )
        cv2.imwrite(os.path.join(out, 'photos.jpg'), np.vstack(rows), [cv2.IMWRITE_JPEG_QUALITY, 88])
    # ---- silhouettes and judging sheets (far views on top, near views below)
    if ortho:
        im = {}
        [(rep['ortho'].__setitem__(k, j.result()[0]), im.__setitem__(k, j.result()[1])) for k, j in ortho.items()]
        w = 2420
        row = np.hstack([im['front'], np.full((im['front'].shape[0], 40, 3), 245, np.uint8), im['rear']])
        cv2.imwrite(
            os.path.join(out, 'ortho.jpg'),
            np.vstack(
                [
                    cv2.resize(x, (w, round(x.shape[0] * w / x.shape[1])), interpolation=cv2.INTER_AREA)
                    for x in (im['side'], row, im['top'])
                ]
            ),
            [cv2.IMWRITE_JPEG_QUALITY, 88],
        )
    if judge:
        order = [k for k in J if k.endswith('9 m')] + [k for k in J if k.endswith('3 m')]
        for look in LOOKS:
            t = {k: j.result()[side(k) if look == 'zebra' else look].copy() for k, j in judge.items()}
            [text(x, k, 8, 18) for k, x in t.items()]
            cv2.imwrite(
                os.path.join(out, f'judge_{look}.jpg'),
                np.vstack([np.hstack([t[k] for k in order[i : i + 3]]) for i in range(0, 12, 3)]),
                [cv2.IMWRITE_JPEG_QUALITY, 90],
            )
    if curves:
        rep['curves'] = curves.result()
    # ---- report
    table = lambda q, w: (
        print(f'{w:6s}  IoU    outline mm: mean  95%  worst'),
        [
            print(f'{k:6s} {v["iou"]:.4f}          {v["mm"]:6.1f} {v["mm95"]:5.0f} {v["mm_max"]:6.0f}')
            for k, v in q.items()
        ],
    )
    if rep['photos']:
        table(rep['photos'], 'photo')
        rep['photo_iou'] = round(float(np.mean([v['iou'] for v in rep['photos'].values()])), 4)
        rep['photo_mm'] = round(float(np.mean([v['mm'] for v in rep['photos'].values()])), 1)
        print('mean  ', rep['photo_iou'], '        ', rep['photo_mm'], 'mm')
    if rep['ortho']:
        table(rep['ortho'], 'view')
    if rep['curves']:
        c = rep['curves']
        print('curve           to surface: mean  worst  offset   to modelled edge: mean  worst   (mm, worst first)')
        [
            print(
                f'{k:16s}        {v["mean"]:8.1f} {v["max"]:6.0f} {v["offset"]:+7.1f}              {v["edge"]:9.1f} {v["edge_max"]:6.0f}'
            )
            for k, v in sorted(c.items(), key=lambda t: -t[1]['mean'])[: None if a.curves or not whole else 30]
        ]
        rep['curve_mm'] = round(float(np.mean([v['mean'] for v in c.values()])), 1)
        rep['edge_mm'] = round(float(np.mean([v['edge'] for v in c.values()])), 1)
        print(f'all {len(c)} curves: {rep["curve_mm"]} mm to the surface, {rep["edge_mm"]} mm to modelled edges')
    json.dump(rep, open(os.path.join(out, 'report.json'), 'w'), indent=1)
    print(f'{time.time() - t0:.0f} s, pictures and report.json in {os.path.relpath(out, ROOT)}')


if __name__ == '__main__':
    try:
        import bpy
    except ImportError:
        bpy = None
    if bpy and '--' in sys.argv:
        worker(json.load(open(sys.argv[sys.argv.index('--') + 1])))
    else:
        main(sys.argv[1:])
