"""Zoomed crops of the reference photos, for reading the shape of the trim parts by eye.
  .cache/venv/bin/python tools/car/parts/aero_crop.py out.png 145:1100,60,1700,420,2[,gamma[,clahe]] 144@up_apex-L:.25,900[,gamma[,clahe]] ... [--cols 2] [--curves neck_front,neck_in] [--grid]
Two kinds of place: id:x0,y0,x1,y1,scale in pixels, or id@point:radius,width around a named 3D point (-L = left side of the car) or around x/y/z in metres; radius may be rx x ry (.3x.1).
Ids with a solved camera use the undistorted picture .cache/car/ref/<id>.jpg, so that --curves can draw measured curves; h002 means the untouched file in .cache/car/study/hi."""

import argparse, glob, os, sys
import numpy as np, cv2

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from common import *

COL = [
    (60, 60, 255),
    (60, 220, 60),
    (255, 140, 40),
    (0, 220, 255),
    (255, 60, 255),
    (255, 255, 0),
    (0, 128, 255),
    (180, 105, 255),
]
_cams, _pts, _cur = {}, None, None


def cams():
    if not _cams:
        _cams.update(cameras())
    return _cams


def place(s):
    """'up_apex-L' or 'x/y/z' -> position in car space"""
    global _pts
    if '/' in s:
        return np.array([float(a) for a in s.split('/')])
    if _pts is None:
        _pts = Points()
    return _pts[s[:-2], 'L'] if s.endswith('-L') else _pts[s]


def source(k):
    if k[0] == 'h':
        return cv2.imread(sorted(glob.glob(path('.cache', 'car', 'study', 'hi', k[1:] + '_*')))[-1]), None
    if os.path.exists(ref_image(k)):
        return cv2.imread(ref_image(k)), cams()[k]
    return cv2.imread(path('.cache', 'refs', 'car-shape', k + '.jpg')), None


def parse(spec):
    """-> photo id, box in its pixels, scale, further numbers (gamma, clahe)"""
    if '@' in spec:
        k, r = spec.split('@')
        p, r = r.split(':')
        r = r.split(',')
        P = place(p)
        cam = cams()[k]
        (u, v), z = [a[0] for a in cam.project(P, True)]
        q = [float(a) for a in r[0].split('x')]
        rx, ry = q[0], q[-1] if len(q) > 1 else q[0] * 0.75
        f = cam.f / z
        w = float(r[1]) if len(r) > 1 else 900
        return k, (int(u - rx * f), int(v - ry * f), int(u + rx * f), int(v + ry * f)), w / max(2 * rx * f, 1), r[2:]
    k, r = spec.split(':')
    r = r.split(',')
    return k, tuple(int(float(a)) for a in r[:4]), float(r[4]) if len(r) > 4 else 1.0, r[5:]


def tone(c, extra):
    if len(extra) > 1 and float(extra[1]) > 0:
        l = cv2.cvtColor(c, cv2.COLOR_BGR2LAB)
        l[..., 0] = cv2.createCLAHE(float(extra[1]), (6, 6)).apply(l[..., 0])
        c = cv2.cvtColor(l, cv2.COLOR_LAB2BGR)
    if extra and float(extra[0]) != 1:
        c = (np.clip(c / 255.0, 0, 1) ** (1 / float(extra[0])) * 255).astype(np.uint8)
    return c


def crop(spec, curves=(), grid=False, name=True):
    global _cur
    k, (x0, y0, x1, y1), s, extra = parse(spec)
    im, cam = source(k)
    H, W = im.shape[:2]
    x0, y0, x1, y1 = max(0, x0), max(0, y0), min(W, x1), min(H, y1)
    c = tone(
        cv2.resize(im[y0:y1, x0:x1], None, fx=s, fy=s, interpolation=cv2.INTER_CUBIC if s > 1 else cv2.INTER_AREA),
        extra,
    )
    if cam is not None and curves:
        _cur = _cur or Curves()
        cc = cam.crop(x0, y0, x1, y1, s)
        for i, n in enumerate(curves):
            for q in _cur.sides(n):
                q = np.concatenate([q, q[:1]]) if _cur.closed(n) else q
                uv = cc.project(q)
                cv2.polylines(c, [np.round(uv * 16).astype(np.int32)], False, COL[i % 8], 1, cv2.LINE_AA, 4)
    if grid:
        st = next(q for q in (5, 10, 20, 25, 50, 100, 200, 500) if q * s >= 60)
        for q in range((x0 // st + 1) * st, x1, st):
            cv2.putText(c, str(q), (int((q - x0) * s), 10), 0, 0.35, (0, 255, 255), 1)
            cv2.line(c, (int((q - x0) * s), 0), (int((q - x0) * s), c.shape[0]), (0, 200, 200), 1)
        for q in range((y0 // st + 1) * st, y1, st):
            cv2.putText(c, str(q), (0, int((q - y0) * s)), 0, 0.35, (0, 255, 255), 1)
            cv2.line(c, (0, int((q - y0) * s)), (c.shape[1], int((q - y0) * s)), (0, 200, 200), 1)
    if name:
        cv2.putText(c, spec, (6, c.shape[0] - 6), 0, 0.42, (0, 0, 0), 3, cv2.LINE_AA)
        cv2.putText(c, spec, (6, c.shape[0] - 6), 0, 0.42, (0, 255, 255), 1, cv2.LINE_AA)
    return c


def tile(ims, cols):
    rows = []
    for i in range(0, len(ims), cols):
        r = ims[i : i + cols]
        h = max(x.shape[0] for x in r)
        rows.append(np.hstack([cv2.copyMakeBorder(x, 0, h - x.shape[0], 0, 6, cv2.BORDER_CONSTANT) for x in r]))
    w = max(r.shape[1] for r in rows)
    return np.vstack([cv2.copyMakeBorder(r, 0, 6, 0, w - r.shape[1], cv2.BORDER_CONSTANT) for r in rows])


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('out')
    ap.add_argument('specs', nargs='+')
    ap.add_argument('--cols', type=int, default=2)
    ap.add_argument('--curves', default='')
    ap.add_argument('--grid', action='store_true')
    a = ap.parse_args()
    for i, out in enumerate(
        a.out.split(',')
    ):  # several sheets in one run: out1,out2 and the specs separated by a plain /
        groups = ' '.join(a.specs).split(' / ')
        out = out if '/' in out else path('.cache', 'car', 'parts', 'aero_work', out)
        os.makedirs(os.path.dirname(out), exist_ok=True)
        im = tile([crop(s, a.curves.split(',') if a.curves else (), a.grid) for s in groups[i].split()], a.cols)
        cv2.imwrite(out, im)
        print(os.path.relpath(out, ROOT), im.shape[1::-1])
