"""Draws the cabin from the solved cameras of the photos and lays it over them, without Blender.
  .cache/venv/bin/python tools/car/parts/interior_view.py out.jpg VIEW[:x0,y0,x1,y1] [VIEW ...] [--w 900] [--mesh file.npz] [--only obj,obj] [--without obj] [--mode sheet|model|lines] [--body]
VIEW: 054 055 056 057 (inside photos), a photo id of cameras.json (outside), eye (driver's view), eye_right, rear, seat, top ... sheet: photo | model | outlines over the photo."""

import os, sys
import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from common import *
from eval import Shot, aim, ink, text, smooth

OUT = path('.cache', 'car', 'parts', 'interior')
# preview colours where the shared table is not enough to tell things apart: slot -> (colour, roughness, metal)
LOOK = {
    'interior_suede': ((0.040, 0.040, 0.042), 0.95, 0),
    'interior_fabric': ((0.20, 0.20, 0.205), 0.9, 0),
    'interior_black': ((0.020, 0.020, 0.021), 0.55, 0),
    'interior_metal': ((0.42, 0.42, 0.43), 0.38, 1),
    'plastic_black': ((0.022, 0.022, 0.023), 0.45, 0),
}


def inner_cams():
    d = load('interior')['cameras']
    return {k: Cam(c['f'], c['cx'], c['cy'], c['w'], c['h'], c['R'], c['C'], c['k1'], k) for k, c in d.items()}


def cams(w=1600, h=1000):
    eye = np.array([-0.36, 1.02, 0.22])
    out = {**cameras(), **inner_cams()}
    out.update(
        eye=aim(eye, eye + [0, -0.17, -1], 0.70, w, h),
        eye_low=aim(eye, eye + [0, -0.55, -1], 0.70, w, h),
        eye_right=aim(eye, eye + [0.75, -0.30, -1], 0.75, w, h),
        eye_left=aim(eye, eye + [-0.8, -0.25, -0.8], 0.75, w, h),
        eye_back=aim(eye + [0.1, 0.05, -0.35], eye + [0.5, -0.2, 1.0], 0.62, w, h),
        dash=aim((0, 1.05, 0.35), (0, 0.76, -0.5), 0.80, w, h),
        wheel=aim((-0.343, 0.98, 0.28), (-0.343, 0.77, -0.25), 1.15, w, h),
        console=aim((-0.05, 0.95, 0.10), (0, 0.56, -0.25), 0.95, w, h),
        side=aim((-2.6, 1.0, 0.1), (0, 0.72, 0.1), 1.5, w, h),
        side_r=aim((2.6, 1.0, 0.1), (0, 0.72, 0.1), 1.5, w, h),
        top=aim((0, 3.6, 0.15), (0, 0.6, 0.1), 1.7, w, h),
        front=aim((0, 1.45, -2.6), (0, 0.75, 0), 1.6, w, h),
        seat=aim((-0.15, 1.05, -0.62), (0.34, 0.72, 0.40), 1.0, w, h),
        seat_f=aim((0.345, 0.95, -0.75), (0.345, 0.74, 0.40), 1.25, w, h),
        rear=aim((0.0, 1.30, 2.4), (0, 0.85, 0.6), 1.5, w, h),
        door=aim((0.10, 0.95, 0.15), (0.70, 0.66, -0.15), 0.9, w, h),
        door_l=aim((-0.10, 0.95, 0.15), (-0.70, 0.66, -0.15), 0.9, w, h),
        up=aim((-0.2, 0.80, 0.1), (0.1, 1.2, 0.0), 0.5, w, h),
        floor=aim((-0.36, 0.95, 0.05), (-0.36, 0.25, -0.75), 0.9, w, h),
        tq=aim((-1.9, 1.5, -1.6), (0, 0.7, 0), 1.5, w, h),
    )
    return out


def photo(k):
    import cv2

    f = path('.cache', 'car', 'study', 'hi', k + '_1920.jpg')
    return cv2.imread(f if os.path.exists(f) else ref_image(k))


def draw(cam, m, ao=None, ss=2, gain=4.2, bg=(200, 205, 210)):
    """picture (8-bit BGR) and the shot; soft daylight from above and from behind the camera, darkened by the baked openness"""
    import cv2

    s = Shot(cam, m, ss)
    N, Vw = s.N, s.V
    nv = np.clip((N * Vw).sum(1), 0, 1)
    R = 2 * nv[:, None] * N - Vw
    M = [LOOK.get(n, MATS.get(n, ((0.5, 0, 0.5), 0.5, 0, ''))[:3]) for n in m.names]
    col, rough, metal = (
        np.array([x[0] for x in M], np.float32)[s.slot],
        np.array([x[1] for x in M], np.float32)[s.slot],
        np.array([x[2] for x in M], np.float32)[s.slot],
    )
    hollow = s.light_left() if len(s.hit) else 1
    o = hollow if ao is None else np.clip(np.asarray(ao)[m.f[s.tri]].mean(1), 0.02, 1) ** 0.55 * hollow**0.5
    key = (
        np.array([-0.30, 0.80, 0.52]) @ cam.R * [1, 1, 1] if False else unit_(cam.R.T @ np.array([-0.35, -0.75, -0.55]))
    )
    irr = (0.34 + 0.20 * N[:, 1] + 0.62 * np.maximum(N @ key, 0)) * o
    soft = 0.05 + rough * 0.8
    up = smooth(R[:, 1], -soft * 0.7, soft * 0.9 + 0.15)
    lob = np.maximum(R @ key, 0) ** (2 / np.maximum(rough, 0.08) ** 2) * (0.6 / np.maximum(rough, 0.15))
    env = (0.10 + 0.62 * up + lob) * np.sqrt(o)
    F = 0.045 + (1 - nv) ** 5 * np.maximum(0, 0.9 - rough)
    c = col * ((1 - metal) * irr)[:, None] + (env * np.where(metal > 0, 1, F))[:, None] * (
        1 - metal[:, None] + metal[:, None] * col
    )
    im = np.zeros((s.W * s.H, 3), np.float32)
    im[:] = (np.array(bg[::-1], np.float32) / 255) ** 2.2
    im[s.hit] = c * gain
    im = cv2.resize(np.minimum(im, 1).reshape(s.H, s.W, 3), (s.W // s.ss, s.H // s.ss), interpolation=cv2.INTER_AREA)
    return ((im ** (1 / 2.2))[..., ::-1] * 255 + 0.5).astype(np.uint8), s


def unit_(v):
    return v / np.linalg.norm(v)


def lines(s, objs=None):
    b, c = s.lines(0.86)
    return b, c


def tile(k, box, m, ao, w, mode, C):
    import cv2

    cam = C[k]
    x0, y0, x1, y1 = box or (0, 0, cam.w, cam.h)
    sc = w / (x1 - x0)
    c = cam.crop(x0, y0, x1, y1, sc)
    im, s = draw(c, m, ao)
    ph = None
    if k in inner_cams() or k in cameras():
        ph = photo(k)[max(0, y0) : y1, max(0, x0) : x1]
        ph = cv2.resize(ph, (c.w, c.h), interpolation=cv2.INTER_AREA if sc < 1 else cv2.INTER_CUBIC)
    if ph is None or mode == 'model':
        text(im, k, 8, 18)
        return [im]
    ov = (np.clip((ph / 255.0) ** (0.8 if k in inner_cams() else 0.55), 0, 1) * 185).astype(np.uint8)
    b, cr = lines(s)
    ink(ov, cr, (0, 225, 255), 0.75)
    ink(ov, b, (90, 255, 60), 0.8)
    text(ov, k + ' green: material borders, yellow: creases of the model', 8, 18)
    return [ov] if mode == 'lines' else [ph, im] if mode == 'pair' else [ph, im, ov]


def pick(d, only=(), without=()):
    """mesh of chosen objects out of a loaded interior.npz"""
    m = Mesh(d['v'], d['f'], d['n'], d['uv'], d['mat'], [str(x) for x in d['names']])
    ob = [str(x) for x in d['objects']]
    ok = np.array(
        [(not only or any(o.startswith(p) for p in only)) and not any(o.startswith(p) for p in without) for o in ob]
    )
    keep = ok[d['obj']]
    m.f, m.mat = m.f[keep], m.mat[keep]
    return m, d['ao'] if 'ao' in d and d['ao'].min() < 0.999 else None


if __name__ == '__main__':
    import cv2

    a = sys.argv[1:]
    opt = dict(
        w='900',
        mesh=os.path.join(OUT, 'interior.npz') if False else OUT + '.npz',
        only='',
        without='',
        mode='sheet',
        cols='1',
    )
    body = '--body' in a
    a = [x for x in a if x != '--body']
    for k in list(opt):
        if '--' + k in a:
            i = a.index('--' + k)
            opt[k] = a[i + 1]
            del a[i : i + 2]
    d = np.load(opt['mesh'])
    m, ao = pick(d, [x for x in opt['only'].split(',') if x], [x for x in opt['without'].split(',') if x])
    C = cams()
    rows = []
    if body:
        g = Mesh.load(path('data', 'car', 'guide', 'skin.npz'))
        g = g.select([n for n in g.names if n not in ('glass',)])
        m = Mesh.join([m, g])
        ao = None
    for v in a[1:]:
        k, _, b = v.partition(':')
        t = tile(k, [int(x) for x in b.split(',')] if b else None, m, ao, int(opt['w']), opt['mode'], C)
        rows.append(np.vstack(t) if t[0].shape[1] > 1.35 * t[0].shape[0] and len(t) > 1 else np.hstack(t))
    W = max(r.shape[1] for r in rows)
    n = int(opt['cols'])
    if n > 1:
        H = max(r.shape[0] for r in rows)
        rows = [cv2.copyMakeBorder(r, 0, H - r.shape[0], 0, W - r.shape[1], cv2.BORDER_CONSTANT) for r in rows]
        rows += [np.zeros_like(rows[0])] * (-len(rows) % n)
        rows = [np.hstack(rows[i : i + n]) for i in range(0, len(rows), n)]
        W = max(r.shape[1] for r in rows)
    f = a[0] if os.path.isabs(a[0]) else os.path.join(OUT, a[0])
    os.makedirs(os.path.dirname(f), exist_ok=True)
    cv2.imwrite(
        f,
        np.vstack([cv2.copyMakeBorder(r, 0, 0, 0, W - r.shape[1], cv2.BORDER_CONSTANT) for r in rows]),
        [cv2.IMWRITE_JPEG_QUALITY, 90],
    )
    print(f)
