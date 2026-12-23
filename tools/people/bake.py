"""Textures and LOD vertices of a module: object-space normals + occlusion, and lum / second colour / third colour / roughness masks, from the dense mesh.
  python bake.py mod/a.npz ...   -> <name>.bake.npz (nrm, msk: size x size x 4 u8; vtx: n x 8 u32; idx; lod table; part names)
The dense mesh and the unwrapped one are deleted afterwards (10 MB a piece); KEEP=1 leaves them."""

import json, os, sys, time
import cv2
import numpy as np
from scipy.ndimage import distance_transform_edt as edt
from scipy.spatial import cKDTree
from sdf import *
from build import J, JOINTS, cc_uv
from skin import top4


def bake(X, N, q, uv, att, size):
    """scatter samples of the dense triangles into the texture and average"""
    T = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    U = np.concatenate([uv[:, [0, 1, 2]], uv[:, [0, 2, 3]]])
    e1, e2 = U[:, 1] - U[:, 0], U[:, 2] - U[:, 0]
    ar = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]) / 2 * size * size
    n = np.minimum(np.ceil(ar * 3.5).astype(int) + 1, 400)
    t = np.repeat(np.arange(len(T)), n)
    i = np.arange(len(t))
    a, c = (i * 0.7548776662) % 1, (i * 0.5698402910) % 1
    fl = a + c > 1
    a[fl], c[fl] = 1 - a[fl], 1 - c[fl]
    w = np.stack([1 - a - c, a, c], 1)
    P = np.einsum('ij,ijk->ik', w, U[t])
    ix = np.clip((P * size).astype(int), 0, size - 1)
    k = ix[:, 1] * size + ix[:, 0]
    A = np.concatenate([N, att], 1)
    S = sum(w[:, [j]] * A[T[t, j]] for j in range(3))
    return k, S


def quant(a):
    return np.clip(np.round(a * 255), 0, 255).astype(np.uint8)


def oct16(n):
    n = n / np.abs(n).sum(1, keepdims=True)
    f = n[:, 2] < 0
    x, y = n[:, 0].copy(), n[:, 1].copy()
    x2 = np.where(f, (1 - np.abs(y)) * np.where(x >= 0, 1, -1), x)
    y2 = np.where(f, (1 - np.abs(x)) * np.where(y >= 0, 1, -1), y)
    return (np.round(np.clip(x2, -1, 1) * 32767).astype(np.int64) & 0xFFFF) | (
        (np.round(np.clip(y2, -1, 1) * 32767).astype(np.int64) & 0xFFFF) << 16
    )


def charts(V, Q, uv, lab):
    """per chart: vertex tree, vertex uv and the local linear map position -> uv"""
    out = {}
    N = normals(V, Q)
    for c in np.unique(lab):
        f = lab == c
        q, u = Q[f], uv[f]
        vi, inv = np.unique(q, return_inverse=True)
        inv = inv.reshape(q.shape)
        m = len(vi)
        cnt = np.bincount(inv.ravel(), minlength=m)
        uu = np.stack([np.bincount(inv.ravel(), u[..., k].ravel(), m) for k in range(2)], 1) / cnt[:, None]
        P = V[vi]
        a = np.concatenate(
            [inv[:, [0, 1, 2, 3]].ravel(), inv[:, [1, 2, 3, 0]].ravel(), inv[:, 0], inv[:, 1], inv[:, 2], inv[:, 3]]
        )
        b = np.concatenate(
            [inv[:, [1, 2, 3, 0]].ravel(), inv[:, [0, 1, 2, 3]].ravel(), inv[:, 2], inv[:, 3], inv[:, 0], inv[:, 1]]
        )
        E, dU = P[b] - P[a], uu[b] - uu[a]
        n = N[vi]
        M = np.zeros((m, 3, 3))
        B = np.zeros((m, 2, 3))
        for i in range(3):
            for j in range(3):
                M[:, i, j] = np.bincount(a, E[:, i] * E[:, j], m)
            for j in range(2):
                B[:, j, i] = np.bincount(a, dU[:, j] * E[:, i], m)
        s = np.trace(M, axis1=1, axis2=2)[:, None, None]
        M += s * n[:, :, None] * n[:, None, :] + s * 1e-4 * np.eye(3)
        out[c] = (cKDTree(P), P, uu, B @ np.linalg.inv(M), u, vi)
    return out


def inside(p, u, size):
    """a vertex that was projected beside its chart goes back to the rim: out there the colours of the neighbour begin"""
    m = np.zeros((size, size), np.uint8)
    cv2.fillPoly(m, list(np.round((u * size - 0.5) * 16).astype(np.int32)), 1, cv2.LINE_8, 4)
    i = np.clip((p * size).astype(int), 0, size - 1)
    bad = m[i[:, 1], i[:, 0]] == 0
    if bad.any():
        t = np.argwhere(m)
        p[bad] = (t[cKDTree(t).query(p[bad][:, ::-1] * size - 0.5)[1]][:, ::-1] + 0.5) / size
    return p


def lodmesh(V, T, base, C, dense, size):
    """chart per triangle, uv per corner by projection, shared vertices per (vertex, chart)"""
    bv, bq, lab, ft, fn = base
    tn = norm(np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]))
    X = V[T]
    mid = X.mean(1)
    d, i = ft.query(np.stack([mid, *(mid * 0.45 + X[:, k] * 0.55 for k in range(3))], 1).reshape(-1, 3), 8)
    s = d + 0.03 * (1 - np.einsum('ijk,ik->ij', fn[i], np.repeat(tn, 4, 0)))
    g = lab[i[np.arange(len(i)), s.argmin(1)]].reshape(-1, 4)  # the chart at the middle and towards the corners
    tc = np.where((g[:, 1] == g[:, 2]) | (g[:, 1] == g[:, 3]), g[:, 1], np.where(g[:, 2] == g[:, 3], g[:, 2], g[:, 0]))
    key = T.astype(np.int64) * 65536 + tc[:, None]
    u, inv = np.unique(key, return_inverse=True)
    vi, ci = (u // 65536).astype(int), (u % 65536).astype(int)
    P = V[vi]
    uv = np.zeros((len(u), 2))
    for c in np.unique(ci):
        m = ci == c
        t, p, uu, J, quads, _ = C[c]
        _, j = t.query(P[m])
        uv[m] = inside(uu[j] + np.einsum('ijk,ik->ij', J[j], P[m] - p[j]), quads, size)
    vn = np.zeros((len(V), 3))
    [np.add.at(vn, T[:, k], tn) for k in range(3)]
    vn = norm(vn + [0, 1e-9, 0])[vi]
    dt, dn = dense
    d, j = dt.query(P, 10)
    w = np.clip(np.einsum('ijk,ik->ij', dn[j], vn), 0, 1) ** 2 / (d + 0.002)
    n = norm(np.einsum('ij,ijk->ik', w, dn[j]) + 1e-6 * vn)
    return P, n, np.clip(uv, 0, 1), inv.reshape(T.shape), vi, ci


def weights(P, n, vi, ci, C, nV, WV):
    """from neighbours of the same chart that face the same way: a sleeve lies against the trunk. The copies of a vertex along a seam get the same"""
    W = np.zeros((len(P), WV.shape[1]))
    for c in np.unique(ci):
        m = ci == c
        at = C[c][5]
        d, a = C[c][0].query(P[m], min(8, len(at)))
        d, a = d.reshape(m.sum(), -1), at[a].reshape(m.sum(), -1)
        w = np.clip(np.einsum('ijk,ik->ij', nV[a], n[m]), 0.02, 1) ** 4 / (d + 0.002) ** 2
        W[m] = (w[..., None] * WV[a]).sum(1) / w.sum(1, keepdims=True)
    return np.stack([np.bincount(vi, x) for x in W.T], 1)[vi] / np.bincount(vi)[vi][:, None]


def run(path):
    t0 = time.time()
    D = np.load(path)
    L = np.load(path.replace('.npz', '.lod.npz'))
    n, size, skin = int(D['n']), int(D['size']), bool(D['skin'])
    off = 0
    K, S_, V_, I_, table = [], [], [[], [], []], [[], [], []], []
    vo = [0, 0, 0]
    for i in range(n):
        g = lambda k: D[f'{k}{i}']
        Q = g('Q')
        uv = L['uv'][off : off + len(Q)].astype(float)
        isl = L['isl'][off : off + len(Q)]
        off += len(Q)
        u = uv
        for _ in range(int(g('sub'))):
            u = cc_uv(u)
        X, N = g('X'), g('N')
        k, s = bake(X, N, g('q'), u, np.stack([g(a) for a in ('ao', 'lum', 'A', 'B', 'rough')], 1), size)
        K.append(k)
        S_.append(s)
        V = g('V')
        fc = V[Q].mean(1)
        fn = norm(np.cross(V[Q[:, 2]] - V[Q[:, 0]], V[Q[:, 3]] - V[Q[:, 1]]))
        base = (V, Q, isl, cKDTree(fc), fn)
        C = charts(V, Q, uv, isl)
        dense = (cKDTree(X), N)
        nV, WV = normals(V, Q), g('W')
        flags = int(g('pid')) | (int(g('hang')) << 5) | (int(skin) << 6) | (int(g('flag')) << 8)
        for j in range(3):
            if f'v{i}_{j}' not in L:
                continue
            P, nn, uu, T, vi, ci = lodmesh(
                L[f'v{i}_{j}'].astype(float), L[f't{i}_{j}'].astype(int), base, C, dense, size
            )
            w0 = weights(P, nn, vi, ci, C, nV, WV)
            for mir in (0, 1) if g('mirror') else (0,):
                p, m, tt = (P, nn, T) if not mir else (P * [-1, 1, 1], nn * [-1, 1, 1], T[:, ::-1])
                w = w0
                if mir:
                    w = w[:, [SWAP[a] for a in range(w.shape[1])]]
                ji, jw = top4(w)
                v = np.zeros((len(p), 8), np.uint32)
                v[:, :3] = p.astype(np.float32).view(np.uint32)
                v[:, 3] = oct16(m).astype(np.uint32)
                v[:, 4] = ji.astype(np.uint32) @ np.array([1, 256, 65536, 16777216], np.uint32)
                v[:, 5] = jw.astype(np.uint32) @ np.array([1, 256, 65536, 16777216], np.uint32)
                q16 = np.round(uu * 65535).astype(np.uint32)
                v[:, 6] = q16[:, 0] | (q16[:, 1] << 16)
                v[:, 7] = flags | (mir << 7)
                V_[j].append(v)
                I_[j].append(tt + vo[j])
                vo[j] += len(p)
    K, A = np.concatenate(K), np.concatenate(S_)
    c = np.bincount(K, minlength=size * size)
    A = np.stack([np.bincount(K, A[:, a], size * size) for a in range(8)], 1) / np.maximum(c, 1)[:, None]
    idx = edt(c.reshape(size, size) == 0, return_distances=False, return_indices=True)
    A = A.reshape(size, size, 8)[idx[0], idx[1]]
    nr = norm(A[..., :3])
    nrm = np.concatenate([quant(nr * 0.5 + 0.5), quant(A[..., 3:4])], 2)
    msk = np.stack([quant(A[..., 4] / 2), quant(A[..., 5]), quant(A[..., 6]), quant(A[..., 7])], 2)
    vtx = [np.concatenate(v) if v else np.zeros((0, 8), np.uint32) for v in V_]
    ix = [np.concatenate(t).astype(np.uint32) if t else np.zeros((0, 3), np.uint32) for t in I_]
    np.savez(
        path.replace('.npz', '.bake.npz'),
        nrm=nrm,
        msk=msk,
        skin=skin,
        size=size,
        parts=json.dumps({str(D[f'name{i}']): int(D[f'pid{i}']) for i in range(n)}),
        **{f'vtx{j}': vtx[j] for j in range(3)},
        **{f'idx{j}': ix[j] for j in range(3)},
    )
    print(
        'BAKE',
        path.split('/')[-1],
        'tris',
        [len(t) for t in ix],
        'verts',
        [len(v) for v in vtx],
        f'fill {(c > 0).mean():.2f}  {time.time() - t0:.1f}s',
        flush=True,
    )


SWAP = [J[n[:-1] + {'L': 'R', 'R': 'L'}[n[-1]]] if n[-1] in 'LR' and n not in ('hips',) else J[n] for n in JOINTS]
if __name__ == '__main__':
    for p in sys.argv[1:]:
        run(p)
        if not os.environ.get('KEEP'):
            os.remove(p)
            os.remove(p.replace('.npz', '.lod.npz'))
