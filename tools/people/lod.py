"""Unwraps the base meshes, packs their charts into the unit square and reduces every part to its LOD budgets (reduce.mjs).  python lod.py mod/a.npz ...
Writes <name>.lod.npz: uv (faces, 4, 2) and isl (chart of each face) in part order, v<part>_<lod>, t<part>_<lod>."""

import subprocess, sys, time
import cv2, numpy as np
from scipy.fft import irfft2, rfft2
from scipy.sparse import coo_matrix, csc_matrix, diags
from scipy.sparse.csgraph import connected_components
from scipy.sparse.linalg import splu


def tris(P, q):
    a = np.linalg.norm(P[q[:, 0]] - P[q[:, 2]], axis=1) <= np.linalg.norm(P[q[:, 1]] - P[q[:, 3]], axis=1)
    return np.concatenate(
        [np.where(a[:, None], q[:, [0, 1, 2]], q[:, [0, 1, 3]]), np.where(a[:, None], q[:, [0, 2, 3]], q[:, [1, 2, 3]])]
    )


def flat(P, q, rigid=8):
    """One chart in the plane, in metres: the most conformal map first, then a few steps towards the most rigid one"""
    e = np.sort(np.stack([q, np.roll(q, -1, 1)], 2).reshape(-1, 2), 1)
    if len(np.unique(e, axis=0)) * 2 <= len(e):
        c = P - P.mean(0)
        return c @ np.linalg.svd(c, full_matrices=False)[2][
            :2
        ].T, 0.0  # closed crumbs have no border to open: just look at them from the broad side
    t = tris(P, q)
    n = len(P)
    e1 = P[t[:, 1]] - P[t[:, 0]]
    e2 = P[t[:, 2]] - P[t[:, 0]]
    l = np.linalg.norm(e1, axis=1) + 1e-9
    x2 = (e1 * e2).sum(1) / l
    y2 = np.linalg.norm(np.cross(e1, e2), axis=1) / l
    ok = y2 * l > 1e-10
    t, l, x2, y2 = t[ok], l[ok], x2[ok], y2[ok]
    m = len(t)
    X = np.stack([np.zeros(m, complex), l + 0j, x2 + 1j * y2], 1)
    A2 = l * y2
    W = (X[:, [2, 0, 1]] - X[:, [1, 2, 0]]) / np.sqrt(A2)[:, None]
    M = csc_matrix((W.ravel(), (np.repeat(np.arange(m), 3), t.ravel())), (m, n))
    c = P - P.mean(0)
    ax = np.linalg.svd(c[:: max(1, n // 2000)], full_matrices=False)[2][0]
    s = c @ ax
    pin = np.array([s.argmin(), s.argmax()])
    free = np.setdiff1d(np.arange(n), pin)
    z = np.zeros(n, complex)
    z[pin] = [0, np.linalg.norm(P[pin[1]] - P[pin[0]])]
    H = (M.conj().T @ M).tocsc()
    z[free] = splu(H[free][:, free] + 1e-9 * diags(np.ones(len(free)))).solve(-(H[free][:, pin] @ z[pin]))
    k = np.sqrt(
        A2.sum() / max(1e-12, np.abs(np.imag(np.conj(z[t[:, 1]] - z[t[:, 0]]) * (z[t[:, 2]] - z[t[:, 0]]))).sum())
    )
    z *= k
    cot = np.stack([np.conj(X[:, (i + 1) % 3] - X[:, i]) * (X[:, (i + 2) % 3] - X[:, i]) for i in range(3)], 1)
    cot = np.clip(
        cot.real / np.maximum(np.abs(cot.imag), 1e-9), -3, 8
    )  # angle at corner i belongs to the edge opposite of it
    a, b, w = t[:, [1, 2, 0]].ravel(), t[:, [2, 0, 1]].ravel(), cot.ravel() / 2
    L = coo_matrix((np.r_[w, w, -w, -w], (np.r_[a, b, a, b], np.r_[a, b, b, a])), (n, n)).tocsc() + 1e-8 * diags(
        np.ones(n)
    )
    lu = splu(L.tocsc())
    z0 = z
    for _ in range(rigid):
        r = (cot * np.conj(X[:, [1, 2, 0]] - X[:, [2, 0, 1]]) * (z[t[:, [1, 2, 0]]] - z[t[:, [2, 0, 1]]])).sum(1)
        r /= np.abs(r) + 1e-12
        d = (cot / 2 * (r[:, None] * (X[:, [1, 2, 0]] - X[:, [2, 0, 1]]))).ravel()
        g = (
            np.bincount(a, d.real, n)
            - np.bincount(b, d.real, n)
            + 1j * (np.bincount(a, d.imag, n) - np.bincount(b, d.imag, n))
        )
        z = lu.solve(g.real) + 1j * lu.solve(g.imag)
    area = lambda z: np.imag(np.conj(z[t[:, 1]] - z[t[:, 0]]) * (z[t[:, 2]] - z[t[:, 0]]))
    f, f0 = area(z), area(z0)
    bad = lambda f: min((f < 0).mean(), (f > 0).mean())
    z = z if bad(f) <= bad(f0) + 0.01 else z0
    f = area(z)
    z = np.conj(z) if f.sum() < 0 else z
    return np.stack([z.real, z.imag], 1), np.abs(f[f < 0]).sum() / 2


def split(q, isl):
    """islands that hang together by single points only become separate charts"""
    e = np.sort(np.stack([q, np.roll(q, -1, 1)], 2).reshape(-1, 2), 1).astype(np.int64)
    k = e[:, 0] * (q.max() + 1) + e[:, 1]
    f = np.repeat(np.arange(len(q)), 4)
    o = np.lexsort((isl[f], k))
    same = (k[o][1:] == k[o][:-1]) & (isl[f[o]][1:] == isl[f[o]][:-1])
    return connected_components(
        coo_matrix((np.ones(same.sum()), (f[o][1:][same], f[o][:-1][same])), (len(q), len(q))), directed=False
    )[1]


def pack(uv, isl, margin, R=256):
    """Charts into the unit square: big ones first, each one in the turn and at the lowest free place of a raster, largest common scale that fits"""
    n = isl.max() + 1
    ar = np.array(
        [np.abs(cross2(u[:, 2] - u[:, 0], u[:, 3] - u[:, 1])).sum() / 2 for u in (uv[isl == i] for i in range(n))]
    )
    order = np.argsort(-ar)
    C = []
    for i in range(n):
        u = uv[isl == i]
        h = cv2.convexHull(u.reshape(-1, 2).astype(np.float32))[:, 0]
        best = min(np.arange(0, 90, 3.0), key=lambda a: np.ptp(h @ rot(a), 0).prod())
        C.append(
            [
                (a, u.reshape(-1, 2) @ rot(a))
                for a in (best, best + 90, best + 180, best + 270)[: 4 if ar[i] > 0.02 * ar.sum() else 2]
            ]
        )

    def fit(k, R):
        occ = np.zeros((R, R), np.float32)
        pos = [None] * n
        g = margin * R / 2
        F = rfft2(occ, (2 * R, 2 * R))
        for i in order:
            best = None
            for c, (a, p) in enumerate(C[i]):
                lo = p.min(0)
                q = (p - lo) * k * R + g
                w, h = (int(np.ceil(x + g)) + 1 for x in q.max(0))
                if w > R or h > R:
                    continue
                m = np.zeros((h, w), np.uint8)
                cv2.fillPoly(m, list(np.round(q.reshape(-1, 4, 2) * 16).astype(np.int32)), 1, cv2.LINE_8, 4)
                m = cv2.dilate(m, np.ones((3, 3), np.uint8), iterations=max(1, int(round(g)))) if g >= 0.5 else m
                hit = (
                    irfft2(F * np.conj(rfft2(m.astype(np.float32), (2 * R, 2 * R))), (2 * R, 2 * R))[
                        : R - h + 1, : R - w + 1
                    ]
                    > 0.5
                )
                free = np.argwhere(~hit)
                if len(free):
                    s = free[:, 0] * 1.0 + free[:, 1] * 0.35
                    j = s.argmin()
                    v = max(free[j][0] + h, 0) + 0.35 * (free[j][1] + w)
                    best = (v, c, free[j], m, lo) if best is None or v < best[0] else best
            if best is None:
                return None
            _, c, (y, x), m, lo = best
            occ[y : y + m.shape[0], x : x + m.shape[1]] = np.maximum(occ[y : y + m.shape[0], x : x + m.shape[1]], m)
            F = rfft2(occ, (2 * R, 2 * R))
            pos[i] = (c, np.array([x + g, y + g]) / R, lo)
        return pos

    hi = 1 / np.sqrt(ar.sum())
    lo = 0.0
    k, got = hi * 0.8, None
    for _ in range(40):  # down until it fits, then six halvings
        r = fit(k, R)
        if r is None:
            hi = k
        else:
            lo, got = k, (k, r)
        k = (lo + hi) / 2 if lo else k * 0.85
        if lo and hi / lo < 1.012:
            break
    k, pos = got
    out = uv.copy()
    for i, (c, o, lo) in enumerate(pos):
        out[isl == i] = ((C[i][c][1] - lo) * k + o).reshape(-1, 4, 2)
    return out, ar.sum() * k * k


def cross2(a, b):
    return a[..., 0] * b[..., 1] - a[..., 1] * b[..., 0]


def rot(a):
    c, s = np.cos(np.radians(a)), np.sin(np.radians(a))
    return np.array([[c, -s], [s, c]])


def reduce(V, T, keep, want):
    h = np.array([len(V), len(T), len(want), *want], np.uint32)
    r = subprocess.run(
        ['node', 'tools/people/reduce.mjs'],
        input=h.tobytes()
        + V.astype(np.float32).tobytes()
        + keep.astype(np.float32).tobytes()
        + T.astype(np.uint32).tobytes(),
        stdout=subprocess.PIPE,
        check=True,
    ).stdout
    at, out = 0, []
    for _ in want:
        a, b = np.frombuffer(r, np.uint32, 2, at)
        out.append(
            (
                np.frombuffer(r, np.float32, a * 3, at + 8).reshape(-1, 3),
                np.frombuffer(r, np.uint32, b * 3, at + 8 + a * 12).reshape(-1, 3).astype(np.int32),
            )
        )
        at += 8 + int(a + b) * 12
    return out


def run(path):
    t0 = time.time()
    D = np.load(path)
    n = int(D['n'])
    out, uv, isl, cnt, k, flip = {}, [], [], [], 0, 0.0
    for i in range(n):
        V, Q, I, lab, sc = (
            D[f'V{i}'].astype(float),
            D[f'Q{i}'],
            split(D[f'Q{i}'], D[f'isl{i}']),
            D[f'lab{i}'],
            np.atleast_1d(D[f'scale{i}']),
        )
        u = np.zeros((len(Q), 4, 2))
        for c in range(I.max() + 1):
            f = I == c
            vi, q = np.unique(Q[f], return_inverse=True)
            z, b = flat(V[vi], q.reshape(-1, 4))
            u[f] = z[q.reshape(-1, 4)] * sc[min(lab[f][0], len(sc) - 1)]
            flip += b
        uv.append(u)
        isl.append(I + k)
        k += I.max() + 1
    t1 = time.time()
    size = int(D['size'])
    flip /= sum(np.abs(cross2(u[:, 2] - u[:, 0], u[:, 3] - u[:, 1])).sum() / 2 for u in uv)
    u, fill = pack(np.concatenate(uv), np.concatenate(isl), 3.0 / size, 256 if k < 24 else 192)
    out['uv'] = u.astype(np.float32)
    out['isl'] = np.concatenate(isl)
    t2 = time.time()
    for i in range(n):
        V, Q = D[f'V{i}'], D[f'Q{i}']
        want = [int(t) for t in D[f'tris{i}']]
        j = [a for a, t in enumerate(want) if t > 0]
        for a, (v, t) in zip(j, reduce(V, tris(V, Q), np.clip(D[f'keep{i}'], 0, 1), [want[a] for a in j])):
            out[f'v{i}_{a}'], out[f't{i}_{a}'] = v, t
            cnt.append(len(t))
    np.savez(path.replace('.npz', '.lod.npz'), **out)
    print(
        'LOD',
        path.split('/')[-1],
        cnt,
        f'{k} charts, flipped {flip:.3f}, fill {fill:.2f}, unwrap {t1 - t0:.1f} pack {t2 - t1:.1f} reduce {time.time() - t2:.1f}s',
        flush=True,
    )


if __name__ == '__main__':
    for p in sys.argv[1:]:
        run(p)
