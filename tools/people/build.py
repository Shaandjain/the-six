"""From shapes to modules: dense mesh, seams and wear, chart labels, skin weights, occlusion.
  python build.py M hoodie jeans ...   writes .cache/stage/people/mod/<module>.npz for lod.py (Blender) and bake.py
A module is one draw: a list of parts that share a texture. Bodies: M, F. Names: <piece>_<body>."""

import os, sys, time
import numpy as np
from sdf import *
import detail, garments, hair, head, props
from garments import STAGE, Wear, border, chunks, ss
from skin import Skin
from skel import J, JOINTS, LIMB
from scipy.spatial import cKDTree
import scipy.sparse as sp

OUT = STAGE + 'mod/'


def cc(V, Q, *att):
    """one Catmull-Clark step on quads with borders; att are interpolated linearly"""
    n, m = len(V), len(Q)
    F = V[Q].mean(1)
    e = np.stack([Q, np.roll(Q, -1, 1)], 2).reshape(-1, 2)
    s = np.sort(e, 1)
    E, inv = np.unique(s[:, 0].astype(np.int64) * n + s[:, 1], return_inverse=True)
    inv = inv.ravel()
    a, b = E // n, E % n
    ne = len(E)
    fi = np.repeat(np.arange(m), 4)
    cnt = np.bincount(inv, minlength=ne)
    acc = np.stack([np.bincount(inv, F[fi, k], ne) for k in range(3)], 1)
    mid = (V[a] + V[b]) / 2
    bd = cnt == 1
    EP = np.where(bd[:, None], mid, (V[a] + V[b] + acc) / (2 + np.maximum(cnt, 2))[:, None])
    val = np.bincount(Q.ravel(), minlength=n)
    Fa = np.stack([np.bincount(Q.ravel(), np.repeat(F[:, k], 4), n) for k in range(3)], 1) / np.maximum(val, 1)[:, None]
    ve = np.bincount(np.r_[a, b], minlength=n)
    R = (
        np.stack([np.bincount(np.r_[a, b], np.r_[mid[:, k], mid[:, k]], n) for k in range(3)], 1)
        / np.maximum(ve, 1)[:, None]
    )
    VP = (Fa + 2 * R + (ve - 3)[:, None] * V) / np.maximum(ve, 1)[:, None]
    be = np.where(bd)[0]
    onb = np.zeros(n, bool)
    onb[a[be]] = onb[b[be]] = True
    Rb = np.stack([np.bincount(np.r_[a[be], b[be]], np.r_[V[b[be], k], V[a[be], k]], n) for k in range(3)], 1)
    nb = np.bincount(np.r_[a[be], b[be]], minlength=n)
    two = onb & (nb == 2)
    VP[onb] = V[onb]
    VP[two] = 0.75 * V[two] + 0.125 * Rb[two]
    ei = inv.reshape(m, 4) + n
    f = np.arange(m) + n + ne
    q = np.stack([np.stack([Q[:, i], ei[:, i], f, ei[:, (i + 3) % 4]], 1) for i in range(4)], 1).reshape(-1, 4)
    lin = lambda A: np.concatenate([A, (A[a] + A[b]) / 2, A[Q].mean(1)])
    return (np.concatenate([VP, EP, F]), q) + tuple(lin(np.asarray(A, float)) for A in att)


def cc_uv(uv):
    m = (uv + np.roll(uv, -1, 1)) / 2
    c = uv.mean(1)
    return np.stack([np.stack([uv[:, i], m[:, i], c, m[:, (i + 3) % 4]], 1) for i in range(4)], 1).reshape(-1, 4, 2)


def clean(Q, lab, small):
    """melt chart islands smaller than `small` faces into their neighbours"""
    import scipy.sparse as sp
    from scipy.sparse.csgraph import connected_components as cc_

    m = len(Q)
    e = np.stack([Q, np.roll(Q, -1, 1)], 2).reshape(-1, 2)
    s = np.sort(e, 1)
    k = s[:, 0].astype(np.int64) * (Q.max() + 1) + s[:, 1]
    o = np.argsort(k, kind='stable')
    f = np.repeat(np.arange(m), Q.shape[1])[o]
    same = k[o][1:] == k[o][:-1]
    A, B = f[:-1][same], f[1:][same]
    lab = lab.copy()
    for _ in range(12):
        j = lab[A] == lab[B]
        n, c = cc_(sp.coo_matrix((np.ones(j.sum()), (A[j], B[j])), (m, m)))
        sz = np.bincount(c)
        bad = sz[c] < small
        if not bad.any():
            break
        x = np.r_[A[~j], B[~j]]
        y = np.r_[B[~j], A[~j]]
        t = bad[x] & (sz[c[y]] > sz[c[x]])
        if not t.any():
            break
        h = {}
        for p, q in zip(c[x[t]], lab[y[t]]):
            h.setdefault(p, []).append(q)
        for p, q in h.items():
            lab[c == p] = np.bincount(q).argmax()
    return lab


def islands(Q, lab):
    """connected pieces of equal label, per face"""
    import scipy.sparse as sp
    from scipy.sparse.csgraph import connected_components as cc_

    m = len(Q)
    e = np.stack([Q, np.roll(Q, -1, 1)], 2).reshape(-1, 2)
    s = np.sort(e, 1)
    k = s[:, 0].astype(np.int64) * (Q.max() + 1) + s[:, 1]
    o = np.argsort(k, kind='stable')
    f = np.repeat(np.arange(m), Q.shape[1])[o]
    j = (k[o][1:] == k[o][:-1]) & (lab[f[1:]] == lab[f[:-1]])
    return cc_(sp.coo_matrix((np.ones(j.sum()), (f[1:][j], f[:-1][j])), (m, m)))[1]


def facing(V, Q, small=60, it=10):
    """charts for closed forms: dominant direction of the smoothed normal"""
    n = (
        norm(np.cross(V[Q[:, 2]] - V[Q[:, 0]], V[Q[:, 3 % Q.shape[1]]] - V[Q[:, 1]]))
        if Q.shape[1] == 4
        else norm(np.cross(V[Q[:, 1]] - V[Q[:, 0]], V[Q[:, 2]] - V[Q[:, 0]]))
    )
    N = np.zeros((len(V), 3))
    for _ in range(it):
        for k in range(3):
            N[:, k] = np.bincount(Q.ravel(), np.repeat(n[:, k], Q.shape[1]), len(V))
        n = norm(N[Q].mean(1))
    a = np.abs(n) * [1, 0.9, 1.05]
    ax = a.argmax(1)
    return clean(Q, ax * 2 + (n[np.arange(len(n)), ax] > 0), small)


def occlusion(V, N, T, extra=None, dirs=56, res=0.0045, bias=0.006, reach=0.35):
    """share of the upper hemisphere of each vertex that is open, from depth maps in many directions"""
    P = np.concatenate([V, V[T].mean(1)] + ([extra] if extra is not None else []))
    i = np.arange(dirs) + 0.5
    ph = np.arccos(1 - 2 * i / dirs)
    th = np.pi * (1 + 5**0.5) * i
    D = np.c_[np.cos(th) * np.sin(ph), np.cos(ph), np.sin(th) * np.sin(ph)]
    o = np.zeros(len(V))
    w = np.zeros(len(V))
    for d in D:
        s, u, _ = frame(d, (0, 0, -1) if abs(d[2]) < 0.9 else (0, 1, 0))
        a, b, z = P @ s, P @ u, P @ d
        ia = ((a - a.min()) / res).astype(int) + 1
        ib = ((b - b.min()) / res).astype(int) + 1
        W = ib.max() + 2
        k = ia * W + ib
        dep = np.full((ia.max() + 2) * W, -1e9)
        np.maximum.at(dep, k, z)
        n = len(V)
        c = N @ d
        m = c > 0.02
        kk = k[:n][m]
        zz = z[:n][m] + bias
        occ = np.zeros(m.sum())
        for off in (0, 1, -1, W, -W):
            dz = dep[kk + off] - zz
            occ += (dz > 0) * np.clip(1 - dz / reach, 0, 1)
        o[m] += (1 - occ / 5) * c[m]
        w[m] += c[m]
    return o / np.maximum(w, 1e-6)


def around(Q, n):
    """takes a value per vertex to the mean of its neighbours"""
    e = edges(Q)
    A = sp.coo_matrix((np.ones(2 * len(e)), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (n, n)).tocsr()
    return sp.diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A


def mush(X0, X1, Q, it=40):
    """X1 = X0 bent at the joints. Takes the dents of linear blending out: the fine shape of X0 is put back on the smoothed bent surface. Returns points and their rotations"""
    n = len(X0)
    e = np.sort(np.stack([Q, np.roll(Q, -1, 1)], 2).reshape(-1, 2), 1)
    u, c = np.unique(e[:, 0].astype(np.int64) * n + e[:, 1], return_counts=True)
    a, b = u // n, u % n
    hem = np.zeros(n, bool)
    hem[a[c == 1]] = hem[b[c == 1]] = True
    ok = c == 1
    i, j = np.r_[a, b], np.r_[b, a]
    keep = ~hem[i] | np.r_[ok, ok]
    i, j = i[keep], j[keep]
    A = sp.coo_matrix((np.ones(len(i)), (i, j)), (n, n)).tocsr()
    A = sp.diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A
    S0, S1 = X0.copy(), X1.copy()
    nb = np.zeros(n, int)
    nb[i] = j
    for _ in range(it):
        S0 += 0.5 * (A @ S0 - S0)
        S1 += 0.5 * (A @ S1 - S1)

    def frames(S):
        N = normals(S, Q)
        t = S[nb] - S
        t = norm(t - N * dot(t, N)[:, None])
        return np.stack([t, np.cross(N, t), N], 2)

    M = frames(S1) @ frames(S0).transpose(0, 2, 1)
    return S1 + np.einsum('nij,nj->ni', M, X0 - S0), M


def follow(X, V, V1, M, k=6):
    """moves the fine mesh along with the base mesh"""
    d, i = cKDTree(V).query(X, k + 1)
    w = (1 - d[:, :k] / (d[:, k:] * 1.001 + 1e-9)) ** 2 + 1e-9
    w /= w.sum(1, keepdims=True)
    return sum(w[:, [j]] * (V1[i[:, j]] + np.einsum('nij,nj->ni', M[i[:, j]], X - V[i[:, j]])) for j in range(k))


class Module:
    def __init__(s, name, W, size=512, skin=False):
        s.name, s.W, s.size, s.skin, s.parts, s.sk = name, W, size, skin, [], Skin(W.B) if hasattr(W, 'B') else None

    def weights(s, V, w, sleeve=None):
        """rule name -> weights; sleeve: see Skin"""

        def calm(X, head, neck):
            a, b = X[:, J['head']] * (1 - head), X[:, J['neck']] * (1 - neck)
            X[:, J['head']] -= a
            X[:, J['neck']] -= b
            X[:, J['chest']] += a + b
            return X  # cloth around the neck follows the head only a little

        n = len(V)
        one = lambda j: np.eye(len(JOINTS))[np.full(n, J[j])]
        if w == 'dog':
            return s.W.weights(V)
        if w == 'root':
            return one('hips')
        B, k = s.W.B, s.W.k
        if w == 'top':
            return calm(s.sk(V, 'flap', sleeve=sleeve), 0.04, 0.40)
        if w == 'legs':
            return s.sk(V, 'legs', False)
        if w == 'arm':
            return s.sk.arm(V, 1) if V[:, 1].max() < B.j['foreR'][1] + 0.02 else s.sk(V, None, sleeve=np.ones(n))
        if w == 'leg':
            return s.sk(V, 'legs', False)
        if w == 'foot':
            X = np.zeros((n, len(JOINTS)))
            d = B.toe_end - B.j['toeR']
            t = ss(-0.020 * k, 0.026 * k, (V - B.j['toeR']) @ (d / np.linalg.norm(d)))
            sh = ss(B.j['footR'][1] + 0.03 * k, B.j['footR'][1] + 0.10 * k, V[:, 1]) * 0.7
            X[:, J['toeR']] = t
            X[:, J['footR']] = (1 - t) * (1 - sh)
            X[:, J['shinR']] = (1 - t) * sh
            return X
        if w == 'hand':
            return one('handR')
        if w == 'chest':
            return calm(s.sk(V, None, 'clav'), 0.04, 0.40)
        if w == 'torso':
            return calm(s.sk(V, 'flap', True) if s.name.startswith('vest') else s.sk(V, None, 'clav'), 0.04, 0.40)
        if w == 'neck':
            return calm(s.sk(V, None, 'clav'), 0.15, 0.60)
        if w == 'hood':
            return calm(s.sk(V, None, 'clav'), 0.08, 0.35)
        if w == 'head':
            return s.sk(V, None, 'clav')
        if w == 'skull':
            return one('head')
        if w == 'hijab':
            X = s.sk(V, 'flap', 'clav')
            t = ss(B.j['neck'][1] + 0.02 * k, B.chin + 0.02 * k, V[:, 1])
            return one('head') * t[:, None] + X * (1 - t)[:, None]
        if w == 'hair':  # below the jaw hair rests on the shoulders and the back
            y = V[:, 1]
            c = ss(B.chin + 0.01 * k, B.j['neck'][1] - 0.03 * k, y)
            return one('head') * (1 - 0.8 * c)[:, None] + one('chest') * (0.8 * c)[:, None]
        raise KeyError(w)

    def add(
        s,
        name,
        V,
        Q,
        w,
        tris,
        sub=0,
        lab=None,
        mirror=False,
        scale=1.0,
        D=None,
        P0=None,
        pid=0,
        h=None,
        A=0.0,
        B=0.0,
        lum=1.0,
        rough=0.0,
        hang=False,
        flag=0,
        tex=1.0,
        keep=None,
        sleeve=None,
        **_,
    ):
        """V, Q: base mesh (quads); D: detail function applied to the dense mesh; keep: per-vertex importance for the decimator; flag: LEASH or ROOT, how the vertex shader places the part"""
        if P0 is None and not D and all(np.isscalar(a) or a is None for a in (h, A, B, lum, rough)) and lab is None:
            V, Q = chunks(V, Q)
        X, q, P = V, Q, V if P0 is None else P0
        for _ in range(sub):
            X, q, P = cc(X, q, P)
        N = normals(X, q)
        n = len(X)
        full = lambda a: np.broadcast_to(np.asarray(a, float), n).copy()
        o = dict(
            h=full(0 if h is None or sub else h),
            A=full(A if sub == 0 or np.isscalar(A) else 0),
            B=full(B if sub == 0 or np.isscalar(B) else 0),
            lum=full(lum if sub == 0 or np.isscalar(lum) else 1),
            rough=full(rough),
        )
        if D:
            o = D(P, normals(P, q) if P0 is not None else N)
        X = X + N * o['h'][:, None]
        lab = facing(V, Q) if lab is None else clean(Q, lab, 40)
        s.parts.append(
            dict(
                name=name,
                V=V,
                Q=Q,
                lab=lab,
                isl=islands(Q, lab),
                X=X,
                q=q,
                sub=sub,
                w=w,
                mirror=mirror,
                hang=hang,
                flag=flag,
                scale=scale * tex,
                tris=tris,
                pid=pid,
                sleeve=sleeve,
                keep=np.ones(len(V)) if keep is None else keep,
                **{k: o[k] for k in ('A', 'B', 'lum', 'rough')},
            )
        )

    def skinning(s, p):
        """weights of the base mesh, defined on the pattern body; at the armhole the change from trunk to sleeve is spread over a few centimetres"""
        X = s.weights(p['V'], p['w'], p['sleeve'])
        if p['sleeve'] is not None:
            A = around(p['Q'], len(X))
            for _ in range(6):
                X = (X + A @ X) / 2
        return X

    def settle(s, p):
        """from the pattern pose to the rest pose; hanging things only move with the fist"""
        B, V, X = s.W.B, p['V'], p['W']
        if p['flag']:
            return V, p['X']
        if p['hang']:
            t = B.pos[J['fingR']] - B.j['fingR']
            return V + t, p['X'] + t
        arms = X[:, [J[a + q] for a in LIMB for q in 'LR']].sum(1)
        down = lambda P, x: (B.sink(P[:, 1], P[:, 2]) * (1 - x))[:, None] * [0, 1, 0]
        own = down(V, X[:, J['head']])
        V1 = own - np.maximum(own[:, 1], arms * B.low)[:, None] * [0, 1, 0]
        for i, n in enumerate(JOINTS):
            if X[:, i].max() > 0:
                V1 = V1 + X[:, [i]] * ((V - B.j[n]) @ B.turn[i].T + B.pos[i] + [0, B.fall[i], 0])
        V1, M = mush(V, V1, p['Q'], 40 if 0.001 < arms.max() and arms.min() < 0.999 else 4)
        return B.slope(V1 - own), B.slope(
            follow(p['X'], V, V1 - own, M)
        )  # the settling of the neck is the same for all layers, so that collars stay on their coats

    def save(s, occ=None):
        for p in s.parts:
            p['W'] = s.skinning(p).astype(F32)
            if s.sk:
                p['V'], p['X'] = s.settle(p)
        off, Xs, Ts = 0, [], []
        for p in s.parts:
            Xs.append(p['X'])
            Ts.append(tris(p['q']) + off)
            off += len(p['X'])
        X, T = np.concatenate(Xs), np.concatenate(Ts)
        m = [p for p in s.parts if p['mirror']]
        ex = [occ] if occ is not None else []
        ex += [p['X'] * [-1, 1, 1] for p in m if abs(p['X'][:, 0]).min() < 0.12]
        N = np.concatenate([normals(p['X'], p['q']) for p in s.parts])
        ao = occlusion(X, N, T, np.concatenate(ex) if ex else None)
        o = dict(n=len(s.parts), size=s.size, skin=s.skin, body=s.W.name)
        off = 0
        for i, p in enumerate(s.parts):
            n = len(p['X'])
            p['ao'] = ao[off : off + n]
            p['N'] = N[off : off + n]
            off += n
            o.update({f'{k}{i}': np.asarray(v) for k, v in p.items() if k != 'sleeve'})
        os.makedirs(OUT, exist_ok=True)
        np.savez(OUT + s.name + '.npz', **o)


# ---------------------------------------------------------------- recipes
SOFT = dict(
    tee=(11, 10),
    dress=(8, 14),
    abaya=(7, 10),
    shirt=(5, 6),
    hoodie=(4, 4),
    shorts=(4, 8),
    blazer=(4, 6),
    coat=(4, 6),
    parka=(3, 4),
    # rounds of smoothing after the solver: all over, along the hems. Jersey falls in few wide folds, denim keeps its
    # creases
)
NECK = dict(
    tee=(0.084, 0.082, 0.060, 0.84, 0.64), dress=(0.105, 0.120, 0.066, 0.92, 0.80)
)  # neckline on the pattern (half width, front, back) and how far its edge is drawn in at the sides and in front
FOLDS = dict(
    tee=0.35, shirt=0.45, dress=0.75, hoodie=0.8
)  # share of the small folds that stays: the solver likes to pleat a wide tube all around


def draped(n, W):
    d = np.load(f'{STAGE}{n}_{W.name}.npz')
    Q = d['Q'].astype(int)
    if 'X' in d:
        return d['X'].astype(float), Q, None
    a, b = SOFT.get(n, (2, 10))
    V, P0 = np.load(f'{STAGE}{n}_{W.name}.out.npz')['X'].astype(float), d['V'].astype(float)
    if n in NECK:
        V = draw_in(W, V, P0, *NECK[n])
    V = smooth(V, Q, a, 0.5)
    if n in FOLDS:
        big = smooth(V, Q, 80, 0.5)
        V = big + FOLDS[n] * (V - big)
    return garments.hems(V, Q, b) if b else V, Q, P0


def draw_in(W, V, P0, a, f, b, side, front):
    """necklines sag open in the solver: pull them back toward the neck and keep every point at its height above the skin"""
    q = P0 - [0, 0, 0.02]
    r = np.hypot(q[:, 0] / a, q[:, 2] / np.where(q[:, 2] < 0, f, b)) / (W.B.neckr[0] / 0.060)
    t = ss(2.4, 1.0, r) * (P0[:, 1] > W.y(2.8))
    s = 1 - t * (1 - side - (front - side) * np.clip(-q[:, 2] / np.maximum(np.hypot(q[:, 0], q[:, 2]), 1e-6), 0, 1))
    m = t > 0
    skin = lambda P: smin(W.trunk(P.astype(F32)), W.neck(P.astype(F32)), 0.045 * W.k)
    d0 = skin(V[m])
    X = V.copy()
    X[:, 0] *= s
    X[:, 2] = (X[:, 2] - 0.02) * s + 0.02
    Y = X[m]
    e = 1e-3 * np.eye(3)
    for _ in range(5):
        g = np.stack([skin(Y + e[i]) - skin(Y - e[i]) for i in range(3)], 1) / 2e-3
        Y = Y - (np.clip(skin(Y) - d0, -0.02, 0.02) / np.maximum(dot(g, g), 0.3))[:, None] * g
    X[m] = Y
    return X


def rim(V, Q, P0, depth=0.004, turn=0.016):
    """fold every hem inside so that cloth has an edge and you do not look into a paper-thin shell"""
    e = border(Q)
    b = np.unique(e)
    N = normals(smooth(V, Q, 6, 0.5, None, False), Q)
    m = np.full(len(V), -1)
    m[b] = np.arange(len(b))
    t = np.zeros((len(b), 3))
    c = V[Q].mean(1)
    face = {}
    for i in range(4):
        for f, (a, d) in enumerate(zip(Q[:, i], Q[:, (i + 1) % 4])):
            if m[a] >= 0 and m[d] >= 0:
                face[(a, d)] = f
    for a, d in e:
        x = c[face[(a, d)]] - (V[a] + V[d]) / 2
        t[m[a]] += x
        t[m[d]] += x
    t = norm(t)
    a1 = V[b] - N[b] * depth
    a2 = a1 + t * turn - N[b] * 0.001
    n = len(V)
    k = len(b)
    q1 = np.stack([e[:, 1], e[:, 0], m[e[:, 0]] + n, m[e[:, 1]] + n], 1)
    q2 = np.stack([m[e[:, 1]] + n, m[e[:, 0]] + n, m[e[:, 0]] + n + k, m[e[:, 1]] + n + k], 1)
    P = V if P0 is None else P0
    return (
        np.concatenate([V, a1, a2]),
        np.concatenate([Q, q1, q2]),
        None if P0 is None else np.concatenate([P0, P0[b], P0[b]]),
    )


TOP = (1900, 400, 110)
BOT = (1400, 290, 84)


def top(n, W):
    V, Q, P0 = draped(n, W)
    M = Module(f'{n}_{W.name}', W)
    surf, seam = V, border(Q)
    hem = (P0 if P0 is not None else V)[:, 1].min()
    e = np.unique(seam)
    neck = cKDTree(V[e[(V if P0 is None else P0)[e, 1] > W.y(2.8)]])
    if n not in ('puffer',):
        V, Q, P0 = rim(V, Q, P0, 0.0055 if n in ('tee', 'shirt', 'dress') else 0.008)
    else:
        V, Q, _ = rim(V, Q, None, 0.012)
    W.dry = True
    garments.PIECES[n](W)
    W.dry = False
    _, A, L = W.form
    dfun = getattr(detail, n)
    D = lambda P, N: dfun(detail.D(W, P, N, 'top', A, L), hem)
    P = V if P0 is None else P0
    c = P[Q].mean(1)
    d = detail.D(W, c, np.stack([0 * c[:, 0], 0 * c[:, 0], c[:, 2] - 0.012], 1), 'top', A, L)
    front = c[:, 2] < 0.012
    lab = np.where(d.sleeve == 0, np.where(front, 0, 1), np.where(d.sleeve > 0, 2, 4) + np.where(front, 0, 1))
    long = n in ('coat', 'parka', 'dress', 'abaya')
    M.add(
        n,
        V,
        Q,
        'top',
        tuple(int(x * (1.15 if long else 1)) for x in TOP),
        sub=0 if n == 'puffer' else 2,
        lab=lab,
        D=D,
        P0=P0,
        sleeve=detail.D(W, P, P, 'top', A, L).sleeve,
        keep=0.18 + 0.82 * np.exp(-((neck.query(V)[0] / 0.014) ** 2)),
    )  # the neckline keeps its round shape
    T = dict(
        hood=(480, 90, 26),
        fur=(360, 80, 22),
        strings=(110, 0, 0),
        collar=(260, 60, 18),
        front=(120, 36, 12),
        shirtcollar=(320, 70, 0),
        tie=(110, 34, 10),
        cuffs=(100, 20, 0),
        knit=(150, 36, 0),
        neck=(200, 44, 0),
    )
    for i, (pn, v, q, o) in enumerate(detail.extras(n, W, surf, seam)):
        M.add(pn, v, q, tris=T[pn], pid=i + 1, **o)
    return M


def bottom(n, W):
    V, Q, P0 = draped(n, W)
    M = Module(f'{n}_{W.name}', W)
    P = V if P0 is None else P0
    hem = P[:, 1].min()
    yw = P[:, 1].max() - 0.012
    e = np.unique(border(Q))
    low = cKDTree(V[e[P[e, 1] < yw - 0.1]])
    if n != 'leggings':
        V, Q, P0 = rim(V, Q, P0, 0.004)
    fn = getattr(detail, {'jeans': 'jeans', 'skinny': 'jeans'}.get(n, n))
    D = lambda p, N: fn(detail.D(W, p, N, 'bottom'), yw, hem)
    P = V if P0 is None else P0
    c = P[Q].mean(1)
    d = detail.D(W, c, c, 'bottom')
    M.add(
        n,
        V,
        Q,
        'legs',
        BOT if n != 'shorts' else (900, 220, 60),
        sub=2,
        lab=np.where(d.dz < 0, 0, 1) + 2 * (c[:, 0] > 0),
        D=D,
        P0=P0,
        keep=0.18 + 0.5 * np.exp(-((low.query(V)[0] / 0.012) ** 2)),
    )
    return M


def shoe(n, W):
    M = Module(f'{n}_{W.name}', W, 256)
    [M.add(p, v, q, tris=(340, 80, 20), **o) for p, v, q, o in props.shoe(W, n)]
    return M


def limb(n, W):
    M = Module(f'{n}_{W.name}', W, 256, True)
    P = dict(hand=lambda: props.hands(W), arm=lambda: props.hands(W, True), leg=lambda: props.legs(W))[n]()
    [M.add(p, v, q, tris=dict(hand=(420, 70, 14), arm=(640, 120, 30), leg=(480, 110, 30))[n], **o) for p, v, q, o in P]
    return M


CARRY = dict(
    cup=(lambda W: props.cup(W), (220, 60, 16), 128),
    phone=(lambda W: props.phone(W), (60, 24, 12), 128),
    tote=(lambda W: props.bag(W, (0.165, 0.165, 0.055), 0.15), (620, 140, 40), 256),
    brief=(lambda W: props.bag(W, (0.19, 0.135, 0.042), 0.07, 0.016, 'case'), (480, 120, 36), 256),
    umbrella=(props.umbrella, (480, 176, 64), 256),
    backpack=(props.backpack, (1100, 260, 70), 256),
    scarf=(props.scarf, (1200, 260, 60), 256),
    cross=(props.crossbody, (460, 120, 36), 256),
    stroller=(props.stroller, (2400, 560, 130), 256),
    leash=(props.leash, (0, 0, 0), 128),
    vest=(props.vest, (1300, 300, 84), 256),
)


def carry(n, W):
    f, t, s = CARRY[n]
    M = Module(f'{n}_{W.name}', W, s)
    P = f(W)
    tot = sum(len(p[2]) for p in P)
    for p, v, q, o in P:
        r = len(q) / tot
        M.add(p, v, q, tris=o.pop('tris', None) or tuple(int(x * r) for x in t), **o)
    return M


def build(n, W):
    if n in ('jeans', 'chinos', 'skinny', 'joggers', 'shorts', 'leggings'):
        return bottom(n, W)
    if n in ('sneaker', 'boot', 'oxford'):
        return shoe(n, W)
    if n in ('hand', 'arm', 'leg'):
        return limb(n, W)
    if n in CARRY:
        return carry(n, W)
    if n in garments.PIECES:
        return top(n, W)
    import faces

    return faces.build(n, W)


if __name__ == '__main__':
    W = Wear(sys.argv[1])
    for n in sys.argv[2:]:
        t = time.time()
        M = build(n, W)
        M.save()
        print(M.name, [(p['name'], len(p['Q']), len(p['X'])) for p in M.parts], f'{time.time() - t:.1f}s', flush=True)
