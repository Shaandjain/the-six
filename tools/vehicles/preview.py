"""Contact sheet of built packs without a GPU: point-splat z-buffer in a studio environment, or zebra stripes to judge highlights.

.cache/venv/bin/python tools/vehicles/preview.py out.png sedan_mid pickup:side,q1,rear bus:q3:1 [--zebra]      model[:views[:level of detail]]"""

import os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path[:0] = [HERE, os.path.dirname(HERE)]
import numpy as np
from PIL import Image
import pack
from core import M, norm

VIEWS = {
    'side': ((-1, 0, 0), 0),
    'sideR': ((1, 0, 0), 0),
    'front': ((0, 0, -1), 0),
    'rear': ((0, 0, 1), 0),
    'top': ((0, 1, 0.0001), 0),
    'q1': ((-0.72, 0.22, -0.70), 1),
    'q2': ((-0.70, 0.25, 0.72), 1),
    'q3': ((0.72, 0.2, -0.9), 1),
    'q4': ((0.6, 0.5, 0.8), 1),
    'low': ((-0.8, 0.02, -0.45), 1),
    'under': ((-0.6, -0.5, -0.5), 1),
}


def env(d, zebra):
    """reflected studio: soft overhead panel, bright horizon, dark floor"""
    y = d[:, 1]
    if zebra:
        return np.where(np.sin(np.arctan2(np.hypot(d[:, 0], d[:, 2]), y) * 34) > 0, 1.0, 0.05)
    return np.where(
        y > 0,
        0.35 + 0.9 * np.exp(-np.maximum(y, 0) * 5) + 1.6 / (1 + np.exp(-(y - 0.72) * 40)),
        0.10 + 0.35 * np.exp(y * 9),
    )


def render(P, N, C, I, view, size=(640, 340), zebra=False, ss=2):
    """P, N per vertex, C rgba (alpha = baked occlusion), I triangles"""
    d, persp = VIEWS[view]
    d = norm(np.array(d, float))
    W, H = size[0] * ss, size[1] * ss
    c = np.array([0, np.ptp(P[:, 1]) / 2, 0])
    dist = np.ptp(P[:, 2]) * 1.9
    r = norm(np.cross([0, 1, 0], d))
    u = np.cross(d, r)
    V = P - c
    x, y, z = V @ r, V @ u, V @ d
    if persp:
        k = dist / (dist - z)
        x, y = x * k, y * k
    sc = min(W / (np.ptp(x) * 1.04), H / (np.ptp(y) * 1.08))
    X = (x - (x.max() + x.min()) / 2) * sc + W / 2
    Y = H / 2 - (y - (y.max() + y.min()) / 2) * sc
    a, b, e = I.T
    ar = (X[b] - X[a]) * (Y[e] - Y[a]) - (X[e] - X[a]) * (Y[b] - Y[a])
    eye = c + d * (dist if persp else 1e4)
    face = np.sum(np.cross(P[b] - P[a], P[e] - P[a]) * (eye - P[a]), 1) > 0
    I = I[face]
    n = np.ceil(np.abs(ar[face]) * 1.1 + 1).astype(int)
    t = np.repeat(np.arange(len(I)), n)
    q = np.random.default_rng(0).random((len(t), 2))
    f = q.sum(1) > 1
    q[f] = 1 - q[f]
    w = np.stack([1 - q.sum(1), q[:, 0], q[:, 1]], 1)
    T = I[t]  # random points on every facet
    sx, sy, sz = np.sum(X[T] * w, 1).astype(int), np.sum(Y[T] * w, 1).astype(int), np.sum(z[T] * w, 1)
    ok = (sx >= 0) & (sx < W) & (sy >= 0) & (sy < H)
    sx, sy, sz, T, w = sx[ok], sy[ok], sz[ok], T[ok], w[ok]
    o = np.argsort(sz)
    buf = np.full(W * H, -1)
    buf[(sy * W + sx)[o]] = o
    for _ in range(3):  # close pin holes
        B = buf.reshape(H, W)
        m = B < 0
        for ax, s in ((0, 1), (0, -1), (1, 1), (1, -1)):
            R = np.roll(B, s, ax)
            B = np.where(m & (B < 0) & (R >= 0), R, B)
        buf = B.ravel()
    hit = buf >= 0
    k = buf[hit]
    mix = lambda A: np.einsum('ij,ijk->ik', w[k], A[T[k]])
    Nn, col, vd = norm(mix(N)), mix(C), norm(eye - mix(P))
    nv = np.clip(np.sum(Nn * vd, 1), 0, 1)
    e = env(2 * nv[:, None] * Nn - vd, zebra)
    dif = 0.42 + 0.5 * np.clip(Nn[:, 1], 0, 1) + 0.18 * np.clip(Nn @ norm(np.array([-0.6, 0.3, -0.5])), 0, 1)
    img = np.full((H * W, 3), 0.62) * np.linspace(0.75, 0.5, H).repeat(W)[:, None]
    img[hit] = (
        e[:, None] * 0.9
        if zebra
        else col[:, :3] ** 2.2 * dif[:, None] * col[:, 3:4] + ((0.045 + 0.955 * (1 - nv) ** 5) * e)[:, None]
    )
    img = np.clip(img / (1 + img * 0.25) * 1.25, 0, 1) ** (1 / 2.2)
    return Image.fromarray((img.reshape(H, W, 3) * 255).astype(np.uint8)).resize(size, Image.LANCZOS)


def load(name, lod=0, paint=(0.45, 0.47, 0.50)):
    """opaque body and windows of a pack, all modules in a straight line"""
    meta, arr = pack.read(os.path.join(ROOT, f'public/vehicles/{name}.pack'))
    out = []
    k0 = 0
    for m, md in enumerate(meta['modules']):
        for g in 'bg':
            if f'm{m}l{lod}{g}v' not in arr:
                continue
            V = np.asarray(arr[f'm{m}l{lod}{g}v'], np.uint32).reshape(-1, 8)
            I = np.asarray(arr[f'm{m}l{lod}{g}i'], np.int64).reshape(-1, 3)
            n = V[:, 3:4].copy().view(np.int16).reshape(-1, 2) / 32767.0
            z = 1 - np.abs(n).sum(1)
            n = np.concatenate([n - np.sign(n) * np.maximum(-z, 0)[:, None], z[:, None]], 1)
            C = V[:, 6:7].copy().view(np.uint8).reshape(-1, 4) / 255.0
            k = V[:, 7] & 63
            C[k == M['PAINT'], :3] *= paint
            I = I if g == 'b' else I[np.isin(k[I[:, 0]], (M['GLASS'], M['GLASSDARK']))]
            out.append((V[:, :3].copy().view(np.float32).astype(float) + [0, 0, md['z0']], norm(n), C, I + k0))
            k0 += len(V)
    return tuple(map(np.concatenate, zip(*out)))


if __name__ == '__main__':
    zebra = '--zebra' in sys.argv
    out, *names = [a for a in sys.argv[1:] if a != '--zebra']
    rows = []
    for a in names:
        n, v, l = (a.split(':') + ['', ''])[:3]
        g = load(n, int(l or 0))
        rows.append([render(*g, x, zebra=zebra) for x in (v or 'side,q1,q2').split(',')])
    S = Image.new('RGB', (640 * max(map(len, rows)), 340 * len(rows)))
    [S.paste(im, (640 * i, 340 * j)) for j, r in enumerate(rows) for i, im in enumerate(r)]
    S.save(out)
