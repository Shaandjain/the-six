"""Turn the raw scans into calibrated game textures.
  .cache/venv/bin/python -I tools/tex/build.py [layer ...]      (all layers without arguments, 5 processes)
Per layer: public/tex/mat/<layer>.jpg    albedo, sRGB, 1024 x 1024, 4:4:4
           public/tex/mat/<layer>_d.jpg  grey sheet 3072 x 2048 of six 1024 planes: normal x, normal y, height / roughness, occlusion, (unused)
Steps: work in linear light, average 2K down to 1K, take part of the baked occlusion and all blotches wider than `flat` out of the
colour, then scale to the measured albedo of layers.json. Slope lost by the downscale goes into roughness, so gloss stays right."""

import json, os, sys
import cv2, numpy as np
from concurrent.futures import ProcessPoolExecutor
from scipy.ndimage import gaussian_filter

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '../..')
SRC = f'{ROOT}/.cache/raw/tex/src'
OUT = f'{ROOT}/public/tex/mat'
L = {k: v for k, v in json.load(open(f'{HERE}/layers.json')).items() if k[0] != '_'}
N = 1024
LUM = np.array([0.2126, 0.7152, 0.0722], np.float32)


def lin(s):
    return np.where(s <= 0.04045, s / 12.92, ((s + 0.055) / 1.055) ** 2.4).astype(np.float32)


def srgb(l):
    return np.where(l <= 0.0031308, l * 12.92, 1.055 * np.maximum(l, 1e-6) ** (1 / 2.4) - 0.055)


def blur(a, px):
    return gaussian_filter(a, px, mode='wrap') if px > 0.3 else a


def half(a):
    while a.shape[0] > N:
        a = (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4
    return a


def read(name, m, grey=True):
    p = f'{SRC}/{name}/{m}.jpg'
    if not os.path.exists(p):
        return None
    a = cv2.imread(p, cv2.IMREAD_GRAYSCALE if grey else cv2.IMREAD_COLOR).astype(np.float32) / 255
    if a.shape[0] != a.shape[1] or a.shape[0] & (a.shape[0] - 1):
        a = cv2.resize(a, (2048, 2048), interpolation=cv2.INTER_AREA)
    return a if grey else a[..., ::-1]


def stretch(a, lo=0.5, hi=99.5):
    p, q = np.percentile(a[::3, ::3], (lo, hi))
    return np.clip((a - p) / max(q - p, 1e-5), 0, 1)


def cavity(h):
    """occlusion from height for scans that ship without it: how far a texel sits below its surroundings, at three widths"""
    o = sum(np.maximum(blur(h, s) - h, 0) * w for s, w in ((2, 1.6), (6, 1.2), (20, 0.8)))
    return np.clip(1 - o, 0.25, 1)


def scan(name, c):
    px = N / c['size']
    col = half(lin(read(name, 'color', False)))
    h = stretch(half(read(name, 'height')))
    nm = read(name, 'normal', False) * 2 - 1
    nz = np.maximum(nm[..., 2], 0.2)
    sx, sy = -nm[..., 0] / nz, -nm[..., 1] / nz
    k = c['nrm']
    sx, sy = (sx - sx.mean()) * k, (sy - sy.mean()) * k
    ax, ay = half(sx), half(sy)
    var = np.maximum(half(sx * sx + sy * sy) - ax * ax - ay * ay, 0)
    r = half(read(name, 'rough'))
    ao = read(name, 'ao')
    ao = cavity(h) if ao is None else half(ao)
    # colour
    col = col / (1 + c['unao'] * (np.clip(ao / np.percentile(ao, 95), 0.15, 1) - 1))[..., None]
    lum = col @ LUM
    amt, rad = c['flat']
    col *= ((lum.mean() / np.maximum(blur(lum, rad * px), 1e-4)) ** amt)[..., None]
    rel = col / col.reshape(-1, 3).mean(0)
    l = rel @ LUM
    lc = np.clip(l, 0.02, 6) ** c['con']
    lc /= lc.mean()
    out = lc[..., None] * (1 + c['sat'] * (rel / np.maximum(l, 0.02)[..., None] - 1))
    out /= out.reshape(-1, 3).mean(0)
    col = np.clip(out * np.array(c['albedo'], np.float32), 0.006, 0.88)
    # roughness: calibrated mean and spread, plus the slope variance lost by the downscale
    mean, spread = c['rough']
    r = mean + np.clip((r - r.mean()) * min(spread * 0.5 / max(r.std(), 1e-4), 3), -2.5 * spread, 2.5 * spread)
    r = np.clip(r, 0.06, 0.98)
    r = (r**4 + np.minimum(var * 0.5, 0.25)) ** 0.25
    return col, ax, ay, h, np.clip(r, 0.06, 1), 1 + c['ao'] * (np.clip(ao / np.percentile(ao, 97), 0, 1) - 1)


def carbon(c):
    """2 x 2 twill, 2 mm tows of 8 px: warp and weft tows bulge across their width and lift where they cross over"""
    y, x = np.mgrid[0:N, 0:N].astype(np.float32)
    t = 8
    i, j = (x // t).astype(int), (y // t).astype(int)
    warp = ((i + j) // 2) % 2 == 0
    u, v = (x % t + 0.5) / t - 0.5, (y % t + 0.5) / t - 0.5
    rng = np.random.default_rng(5)
    along = np.where(
        warp, ((y + t * ((i % 4) + 0)) % (2 * t)) / (2 * t) - 0.5, ((x + t * ((j % 4) + 0)) % (2 * t)) / (2 * t) - 0.5
    )
    across = np.where(warp, u, v)
    sa, sl = across * 1.1, along * 0.55
    fibre = blur(rng.standard_normal((N, N)).astype(np.float32), 0) * 0.05
    ax, ay = np.where(warp, sa + fibre, sl), np.where(warp, sl, sa + fibre)
    h = np.clip(0.75 - across**2 * 1.6 - along**2 * 0.5, 0, 1)
    a = np.where(warp, 0.030, 0.021) * (1 + fibre * 2) * (0.55 + 0.45 * h)
    return np.repeat(a[..., None], 3, 2).astype(np.float32), ax, ay, h, np.full((N, N), 0.34, np.float32), 0.7 + 0.3 * h


def build(name):
    c = L[name]
    if c['src'].startswith('gen:'):
        col, sx, sy, h, r, ao = globals()[c['src'][4:]](c)
    elif not os.path.exists(f'{SRC}/{name}/ok'):
        return f'{name}: not downloaded'
    else:
        col, sx, sy, h, r, ao = scan(name, c)
    s = 1 / np.sqrt(1 + sx * sx + sy * sy)
    q = lambda a: np.clip(a * 255 + 0.5, 0, 255).astype(np.uint8)
    os.makedirs(OUT, exist_ok=True)
    J = cv2.IMWRITE_JPEG_QUALITY
    cv2.imwrite(
        f'{OUT}/{name}.jpg',
        q(srgb(col))[..., ::-1],
        [J, 90, cv2.IMWRITE_JPEG_SAMPLING_FACTOR, cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444],
    )
    d = np.vstack(
        [
            np.hstack([q(-sx * s * 0.5 + 0.5), q(-sy * s * 0.5 + 0.5), q(h)]),
            np.hstack([q(r), q(ao), np.full((N, N), 128, np.uint8)]),
        ]
    )
    cv2.imwrite(f'{OUT}/{name}_d.jpg', d, [J, 86])
    kb = [os.path.getsize(f'{OUT}/{name}{e}.jpg') // 1024 for e in ('', '_d')]
    m = col.reshape(-1, 3).mean(0)
    return f'{name:16s} albedo {m[0]:.3f} {m[1]:.3f} {m[2]:.3f}  rough {r.mean():.2f}  slope {np.sqrt((sx * sx + sy * sy).mean()):.2f}  {kb[0]} + {kb[1]} KB'


if __name__ == '__main__':
    cv2.setNumThreads(1)
    with ProcessPoolExecutor(5) as ex:
        for s in ex.map(build, sys.argv[1:] or L):
            print(s, flush=True)
