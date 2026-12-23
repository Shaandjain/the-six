"""Quick pictures of the lamps beside the photos, from the photographers' cameras (software renderer of eval.py, no Blender slot).
.cache/venv/bin/python tools/car/parts/lights_view.py [view ...] [--look photo|clay|lines] [--bare]      writes .cache/car/parts/lights/view_<name>.jpg; without names all views; --bare leaves the guide body out"""

import os, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '..')]
from common import *
import eval as ev, lights_cams

DIR = path('.cache', 'car', 'parts', 'lights')
SLOTS = {
    'lens_clear': ((0.9, 0.9, 0.9), 0.02, 0, 'clear cover'),
    'lens_red': ((0.30, 0.006, 0.008), 0.06, 0, 'red lens'),
    'lamp_low': ((0.03, 0.03, 0.035), 0.04, 0, 'projector lens'),
    'lamp_high': ((0.35, 0.35, 0.37), 0.15, 0, 'high beam lamps'),
    'lamp_drl': ((0.62, 0.63, 0.65), 0.12, 0, 'running light'),
    'lamp_tail': ((0.65, 0.02, 0.02), 0.2, 0, 'light guide'),
    'lamp_brake': ((0.45, 0.012, 0.012), 0.2, 0, 'brake lamp'),
    'lamp_ind_l': ((0.42, 0.30, 0.20), 0.25, 0, 'indicator left'),
    'lamp_ind_r': ((0.42, 0.30, 0.20), 0.25, 0, 'indicator right'),
    'lamp_plate': ((0.8, 0.8, 0.8), 0.2, 0, 'plate lamp'),
    'lamp_fog': ((0.4, 0.02, 0.02), 0.2, 0, 'rear fog lamp'),
    'lamp_reflector': ((0.40, 0.008, 0.006), 0.2, 0, 'red reflector'),
}
MATS.update(SLOTS)
ev.CLEAR.update(lens_clear=0.92, lens_red=0.45)
# name: photo, side of the car (+1 right, -1 left), place looked at, radius shown, width : height
VIEWS = {
    'h138': ('138', -1, (0.70, 0.67, -1.73), 0.19, 1),
    'h139': ('139', 1, (0.70, 0.67, -1.73), 0.17, 1),
    'h140': ('140', 1, (0.70, 0.67, -1.73), 0.19, 1),
    'h070': ('070', -1, (0.70, 0.67, -1.73), 0.19, 1),
    'h130': ('130', 1, (0.70, 0.67, -1.73), 0.22, 1),
    'h141': ('141', 1, (0.72, 0.67, -1.70), 0.20, 1),
    'h193': ('193', -1, (0.70, 0.67, -1.73), 0.17, 1),
    's138': ('138', -1, (0.62, 0.39, -2.09), 0.13, 1.6),
    's139': ('139', 1, (0.60, 0.39, -2.10), 0.10, 1.8),
    'm140': ('140', 1, (0.875, 0.40, -1.81), 0.10, 1.4),
    'm142': ('142', 1, (0.875, 0.40, -1.81), 0.10, 1.4),
    't091': ('091', 1, (0.66, 0.755, 1.95), 0.13, 2.4),
    't106': ('106', 1, (0.60, 0.755, 2.0), 0.13, 2.6),
    't173': ('173', 1, (0.62, 0.755, 2.0), 0.09, 2.6),
    't049': ('049', 1, (0.62, 0.755, 2.02), 0.09, 2.6),
    't069': ('069', 1, (0.62, 0.755, 2.02), 0.09, 2.4),
    't145': ('145', -1, (0.62, 0.755, 2.02), 0.11, 2.4),
    't142': ('142', 1, (0.72, 0.755, 1.80), 0.09, 2.6),
    'b173': ('173', 1, (0, 0.77, 2.17), 0.10, 4.6),
    'b092': ('092', 1, (0.05, 0.79, 2.17), 0.16, 1.6),
    'b049': ('049', 1, (0, 0.77, 2.17), 0.10, 4),
    'l092': ('092', 1, (0.0, 0.95, 1.80), 0.10, 1.4),
    'l069': ('069', 1, (0, 0.96, 1.80), 0.14, 1.4),
    'r049': ('049', 1, (0.67, 0.435, 2.09), 0.10, 2),
    'r106': ('106', 1, (0.67, 0.435, 2.09), 0.10, 2),
    'p173': ('173', 1, (0, 0.52, 2.25), 0.16, 1.8),
}


def body():
    """guide skin without its own lamps, as surroundings"""
    m = Mesh.load(path('data', 'car', 'guide', 'skin.npz'))
    drop = np.array([n.startswith('lamp') or n in ('reflector', 'glass_dark') for n in m.names])[m.mat]
    return Mesh(m.v, m.f[~drop], m.n, m.uv, m.mat[~drop], m.names)


def source(k):
    f = ref_image(k)
    return f if os.path.exists(f) else path('.cache', 'car', 'study', 'hi', k + '_1920.jpg')


def shot(cams, m, name, px=760, look='photo', paint=None):
    """photo | model of one view"""
    import cv2

    k, sd, c, r, asp = VIEWS[name]
    cam = cams[k]
    (uv,), (z,) = cam.project(np.array(c) * [sd, 1, 1], True)
    q = cam.f * r / z
    im = cv2.imread(source(k))
    x0, y0, x1, y1 = (int(round(v)) for v in (uv[0] - q * asp, uv[1] - q, uv[0] + q * asp, uv[1] + q))
    s = px / (x1 - x0)
    view = cam.crop(x0, y0, x1, y1, s)
    H, W = im.shape[:2]
    pad = max(0, -x0, -y0, x1 - W, y1 - H)
    im = cv2.copyMakeBorder(im, pad, pad, pad, pad, cv2.BORDER_CONSTANT)
    ph = cv2.resize(
        im[y0 + pad : y1 + pad, x0 + pad : x1 + pad],
        (view.w, view.h),
        interpolation=cv2.INTER_CUBIC if s > 1 else cv2.INTER_AREA,
    )
    info = load('photos')
    paint = paint or tuple(float(x) for x in info.get(k, {}).get('paint', (0.5, 0.5, 0.5)))
    if look == 'lines':
        pic, (car, border, crease) = ev.picture(view, m, ['clay'], paint, want_lines=True)
        ov = (ph * 0.7).astype(np.uint8)
        ev.ink(ov, crease, (0, 220, 255), 0.7)
        ev.ink(ov, border, (255, 220, 0), 0.9)
        return np.hstack([ph, ov])
    return np.hstack([ph, ev.picture(view, m, [look], paint)[look]])


def main(argv):
    import cv2

    look = argv[argv.index('--look') + 1] if '--look' in argv else 'photo'
    names = [a for i, a in enumerate(argv) if a in VIEWS] or list(VIEWS)
    cams = cameras()
    cams.update(lights_cams.cams())
    m = Mesh.load(path('.cache', 'car', 'parts', 'lights.npz'))
    m = m if '--bare' in argv else Mesh.join([m, body()])
    for n in names:
        cv2.imwrite(
            os.path.join(DIR, f'view_{n}.jpg'),
            shot(cams, m, n, 760 if VIEWS[n][4] <= 1.5 else 1300, look),
            [cv2.IMWRITE_JPEG_QUALITY, 90],
        )
        print(n, end=' ', flush=True)
    print()


if __name__ == '__main__':
    main(sys.argv[1:])
