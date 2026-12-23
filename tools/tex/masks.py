"""Authored masks for ground and weather. Run: .cache/venv/bin/python -I tools/tex/masks.py [weather] [road] [waves]
public/tex/weather.jpg  2048 x 2048 grey, four tiling 1024 planes of the `weatherMask` global, 32 m per repeat:
    r puddle height (uniform distribution: water level L floods a share L of flat ground) | g drips running down (+v) / b dirt blotches | a large-scale variation
public/tex/road.jpg     2048 x 16384 grey: 8 variants below each other, each 2 x 2 planes of 1024, x along the traffic:
    fatigue ("alligator") cracks, tiling, 5 m per repeat: distance 0..3 cm | order in which they open, 0..1
    utility cuts, 12 m per tile, never touching its border: signed distance +-32 cm | tone of the cut
    Single cracks are not in here: the shader lets them wander along lines of weather.jpg, so that no two are alike.
public/tex/waves.jpg    1024 x 1024 grey, four tiling 512 planes: slopes of one octave of wind waves (22 per tile, travelling along +u) in two phases a quarter
    period apart, A.x A.y / B.x B.y, unit variance = 1/3 of full scale. A cos(wt) + B sin(wt) are truly travelling waves."""

import os, sys
import cv2, numpy as np
from scipy.spatial import cKDTree

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../public/tex')
N = 1024


def spectral(rng, lo, hi, slope, size=32.0, stretch=(1, 1)):
    """tiling gaussian noise with wavelengths lo..hi metres, amplitude ~ wavelength^slope; zero mean, unit deviation"""
    f = np.fft.fftfreq(N, size / N)
    fx, fy = np.meshgrid(f * stretch[0], f * stretch[1])
    k = np.hypot(fx, fy)
    k[0, 0] = 1
    a = np.where((k >= 1 / hi) & (k <= 1 / lo), k ** -(slope + 1), 0)
    a[0, 0] = 0
    n = np.fft.ifft2(np.fft.fft2(rng.standard_normal((N, N))) * a).real
    return (n / n.std()).astype(np.float32)


def uniform(a):
    r = np.empty(a.size, np.float32)
    r[np.argsort(a, None)] = np.linspace(0, 1, a.size)
    return r.reshape(a.shape)


def byte(a):
    return np.clip(a * 255 + 0.5, 0, 255).astype(np.uint8)


def weather():
    rng = np.random.default_rng(416)
    puddle = uniform(spectral(rng, 0.25, 11, 1.25))
    # drips: narrow in u, long in v, starting at random heights and thinning out downwards
    d = np.zeros((N, N), np.float32)
    for _ in range(620):
        x, y, w, l = rng.integers(N), rng.integers(N), rng.uniform(0.6, 2.6), rng.uniform(40, 420)
        s = np.arange(int(l))
        a = rng.uniform(0.25, 1) * np.minimum(s / 6, 1) * (1 - s / l) ** 1.3
        cx = x + np.cumsum(rng.normal(0, 0.05, len(s)))
        for o in range(-6, 7):
            X = np.floor(cx).astype(int) + o
            np.maximum.at(d, ((y + s) % N, X % N), a * np.exp(-(((X - cx) / w) ** 2)))
    drip = np.clip(d * 0.85 + 0.12 * spectral(rng, 0.06, 2, 0.3, stretch=(1, 14)) + 0.05, 0, 1)
    dirt = np.clip(0.42 + 0.2 * spectral(rng, 0.1, 3.5, 0.75) + 0.12 * np.abs(spectral(rng, 0.5, 6, 1)), 0, 1)
    large = np.clip(0.5 + 0.19 * spectral(rng, 3, 32, 1.0), 0, 1)
    q = [byte(a) for a in (puddle, drip, dirt, large)]
    cv2.imwrite(f'{OUT}/weather.jpg', np.vstack([np.hstack(q[:2]), np.hstack(q[2:])]), [cv2.IMWRITE_JPEG_QUALITY, 94])
    print('weather', [round(float(a.mean()), 3) for a in (puddle, drip, dirt, large)])


def fatigue(rng, T=5.0, cell=(0.33, 0.13)):
    """Asphalt that gives way under the wheels: borders of a jittered point set with some points missing, cells drawn out along the traffic. The long cracks open first, the links between them later"""
    n = [round(T / c) for c in cell]
    i = np.stack(np.meshgrid(np.arange(n[0]), np.arange(n[1])), -1).reshape(-1, 2)
    p = (i + 0.5 + rng.uniform(-0.48, 0.48, i.shape)) * T / n
    p = p[rng.random(len(p)) > 0.25]
    q = np.concatenate([p + [x * T, y * T] for x in (-1, 0, 1) for y in (-1, 0, 1)])
    g = (np.arange(N) + 0.5) / N * T
    xy = np.stack([a + spectral(rng, 0.025, 0.6, 0.65, T) * 0.010 for a in np.meshgrid(g, g)], -1).reshape(-1, 2)
    _, i = cKDTree(q).query(xy, 6, workers=4)
    a, b = q[i[:, :1]], q[i[:, 1:]]
    d = b - a
    l = np.linalg.norm(d, axis=2)
    m = -((xy[:, None] - (a + b) / 2) * d).sum(2) / l
    k = m.argmin(1)
    r = np.arange(len(k))
    pair = np.sort(np.stack([i[:, 0], i[r, k + 1]], 1) % len(p), 1)
    u = np.sin(pair @ np.array([12.9898, 78.233])) * 43758.5453
    return (m[r, k] / 0.03).reshape(N, N), (
        0.02 + 0.5 * np.abs(d[r, k, 0]) / l[r, k] + 0.45 * (u - np.floor(u))
    ).reshape(N, N)


def cuts(rng, k, T=12.0):
    """Saw-cut rectangles square to the street, sometimes with a second trench joined on"""
    g = (np.arange(N) + 0.5) / N * T
    X, Y = np.meshgrid(g, g)
    S = np.full((N, N), 9.0)
    tone = np.full((N, N), 0.5)
    sizes = [
        [(2.4, 0.55)],
        [(0.6, 0.6), (0.45, 0.9)],
        [(3.4, 0.45)],
        [(0.55, 2.6)],
        [(1.5, 1.1)],
        [(0.5, 0.4), (0.7, 0.5), (0.35, 0.35)],
        [(3.0, 0.4), (0.4, 1.6)],
        [(1.1, 3.2)],
    ][k]
    for n, (hx, hy) in enumerate(sizes):
        t = rng.uniform(0.05, 0.95)
        cx, cy = rng.uniform(hx + 0.7, T - hx - 0.7), rng.uniform(hy + 0.7, T - hy - 0.7)
        a = rng.normal(0, 0.012)
        if k == 6 and n:
            cx, cy, t = c0[0] + 2.6, c0[1] + 1.9, t0  # an L-shaped trench
        c0, t0 = (cx, cy), t
        u, v = X - cx, Y - cy
        u, v = u * np.cos(a) + v * np.sin(a), v * np.cos(a) - u * np.sin(a)
        qx, qy = np.abs(u) - hx, np.abs(v) - hy
        s = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0)
        tone = np.where(s < S, t, tone)
        S = np.minimum(S, s)
    return S / 0.64 + 0.5, tone


def road():
    v = [
        [byte(a) for a in (*fatigue(np.random.default_rng(2000 + k)), *cuts(np.random.default_rng(1000 + k), k))]
        for k in range(8)
    ]
    cv2.imwrite(
        f'{OUT}/road.jpg',
        np.vstack([np.vstack([np.hstack(t[:2]), np.hstack(t[2:])]) for t in v]),
        [cv2.IMWRITE_JPEG_QUALITY, 92],
    )
    print('road', os.path.getsize(f'{OUT}/road.jpg') // 1024, 'KB')


def waves(n=512, k0=22):
    rng = np.random.default_rng(1)
    f = np.fft.fftfreq(n, 1 / n)
    kx, ky = np.meshgrid(f, f)
    k = np.hypot(kx, ky)
    k[0, 0] = 1
    c = kx / k
    a = np.where((k > k0 / 1.45) & (k < k0 * 1.45) & (c > 0.25), c**3 * (k / k0) ** -1.5, 0) * (
        rng.standard_normal((n, n)) + 1j * rng.standard_normal((n, n))
    )
    z = [np.fft.ifft2(a * 1j * q) for q in (kx, ky)]
    s = np.sqrt(sum((q.real**2).mean() for q in z))
    pl = [
        z[0].real,
        z[1].real,
        z[0].imag,
        z[1].imag,
    ]  # one-sided spectrum: real and imaginary part are 90 degrees apart
    q = [np.clip(p / s / 3 * 127.5 + 128, 0, 255).astype(np.uint8) for p in pl]
    cv2.imwrite(f'{OUT}/waves.jpg', np.vstack([np.hstack(q[:2]), np.hstack(q[2:])]), [cv2.IMWRITE_JPEG_QUALITY, 95])
    print('waves', os.path.getsize(f'{OUT}/waves.jpg') // 1024, 'KB')


if __name__ == '__main__':
    a = sys.argv[1:] or ['weather', 'road', 'waves']
    if 'weather' in a:
        weather()
    if 'road' in a:
        road()
    if 'waves' in a:
        waves()
