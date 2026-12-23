"""Void-and-cluster blue noise (Ulichney 1993): 32 independent 128x128 threshold masks packed as 8 layers of rgba8.
Usage: python tools/noise/bluenoise.py public/tex/bluenoise.bin"""

import sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np

N, SIGMA = 128, 1.9


def kernel():
    d = np.minimum(np.arange(N), N - np.arange(N)).astype(np.float64)
    g = np.exp(-(d[:, None] ** 2 + d[None, :] ** 2) / (2 * SIGMA**2)).astype(np.float32)
    return np.tile(g, (2, 2))


def mask(seed):
    K = kernel()
    r = np.random.default_rng(seed)
    n = N * N
    at = lambda i: K[N - i // N : 2 * N - i // N, N - i % N : 2 * N - i % N]
    on = np.zeros(n, bool)
    on[r.choice(n, n // 10, replace=False)] = True
    E = np.zeros((N, N), np.float32)
    for i in np.flatnonzero(on):
        E += at(i)
    for _ in range(4000):  # relax the initial pattern
        c = np.argmax(np.where(on, E.ravel(), -1))
        on[c] = False
        E -= at(c)
        v = np.argmin(np.where(on, 1e9, E.ravel()))
        on[v] = True
        E += at(v)
        if v == c:
            break
    rank = np.zeros(n, np.int32)
    k = int(on.sum())
    P, Q = on.copy(), E.copy()
    for j in range(k - 1, -1, -1):
        c = np.argmax(np.where(P, Q.ravel(), -1))
        P[c] = False
        Q -= at(c)
        rank[c] = j
    P, Q = on.copy(), E.copy()
    e = Q.ravel()
    for j in range(k, n):
        v = np.argmin(np.where(P, 1e9, e))
        P[v] = True
        Q += at(v)
        rank[v] = j
    return (rank * 256 // n).astype(np.uint8).reshape(N, N)


if __name__ == '__main__':
    with ProcessPoolExecutor(8) as ex:
        m = np.stack(list(ex.map(mask, range(100, 132))))
    out = np.stack([m[l * 4 : l * 4 + 4].transpose(1, 2, 0) for l in range(8)])
    out.tofile(sys.argv[1])
    F = np.abs(np.fft.fft2(m[0].astype(float) - m[0].mean())) ** 2
    f = np.hypot(np.fft.fftfreq(N)[:, None], np.fft.fftfreq(N)[None])
    print(
        'bytes', out.size, 'low/high frequency power ratio', round(F[(f > 0) & (f < 0.1)].mean() / F[f > 0.3].mean(), 5)
    )
