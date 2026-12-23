"""Quick look at built landmarks without the game or a GPU: ray-casts the packs in a few seconds with sun, sky, baked occlusion, floodlights and a rough version of the finishes. For shapes, colours and light levels; judge the final picture in lab/landmarks.html.
  .cache/venv/bin/python tools/landmarks/preview.py out.png union_station,cn_tower --cam -206,6,742,-170,14,763,62 [--cam ... more views] [--size 1200x800] [--cols 2] [--sun 235,40] [--night] [--lod 1] [--ctx a] [--ground 4.3] [--ao]
--cam x,y,z,tx,ty,tz,fov   --sun compass bearing (180 = south), height above the horizon   --ctx neighbours from context.py   --ground flat ground at this height   --ao show the baked occlusion only   --photo file: put a picture first"""

import argparse, os, sys

sys.path.insert(0, os.path.dirname(__file__))
from common import *
from common import _lib, KIND, FIELDS
import cv2


def load(ids, lod):
    P, N, UV, T, S, C, A, F, st = [], [], [], [], [], [], [], [], []
    nv = ns = 0
    ch = []
    for i in ids:
        e = next(
            e
            for g in 'abc'
            if os.path.exists(f'{OUT}/{g}.json')
            for e in json.load(open(f'{OUT}/{g}.json'))['landmarks']
            if e['id'] == i
        )
        meta, base = pack.read(f'{OUT}/{e["pack"]}')
        l = min(lod, len(e['lods']) - 1)
        d = pack.read(f'{OUT}/{e["detail"][str(l)]}')[1] if str(l) in e['detail'] else base
        for q in e['parts']:
            if q['lod'] != l or q['surface'] == 'landmark_hf':
                continue
            v = d['v_' + q['key']].reshape(-1, 8)
            f = v.view(np.float32)
            o = v[:, 3]
            n = (
                np.c_[(o & 0xFFFF).astype(np.uint16).view(np.int16), (o >> 16).astype(np.uint16).view(np.int16)]
                / 32767.0
            )
            z = 1 - np.abs(n).sum(1)
            t = np.maximum(-z, 0)
            n = np.c_[n - np.sign(n) * t[:, None], z]
            P.append(f[:, :3])
            N.append(unit(n))
            UV.append(f[:, 4:6])
            S.append(((v[:, 6] >> 8) & 1023) + ns)
            F.append(((v[:, 6] >> 25) / 127.0) ** 2 * meta['floodScale'])
            c = np.c_[v[:, 7] & 255, v[:, 7] >> 8 & 255, v[:, 7] >> 16 & 255] / 255.0
            C.append(np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4))
            A.append((v[:, 7] >> 24) / 255.0)
            T.append(d['i_' + q['key']].reshape(-1, 3) + nv)
            nv += len(v)
        w = base['st'].reshape(-1, 16, 4).copy()
        st.append(w)
        u = w.view(np.uint32)
        ch += [(meta['channels'][x[0, 1] & 0xFFFF], meta['channels'][x[0, 1] >> 16]) for x in u]
        ns += len(w)
    return *[np.concatenate(x) for x in (P, N, UV, S, C, A, F, T, st)], ch


def shoot(M, cam, W, H, a, ctx, h):
    P, N, UV, S, C, AO, FL, T, st, ch = M
    x, y, z, tx, ty, tz, fov = cam
    eye = A3((x, y, z))
    f = unit(A3((tx, ty, tz)) - eye)
    r = unit(np.cross(f, (0, 1, 0)))
    u = np.cross(r, f)
    k = math.tan(rad(fov) / 2)
    X, Y = np.meshgrid((np.arange(W) + 0.5) / W * 2 - 1, 1 - (np.arange(H) + 0.5) / H * 2)
    D = unit(f + X[..., None] * r * k * W / H + Y[..., None] * u * k).reshape(-1, 3)
    n = len(D)
    lib = _lib()
    q = np.concatenate([np.tile(eye, (n, 1)), D], 1).astype(np.float32)
    t = np.empty(n, np.float32)
    tri = np.empty(n, np.int32)
    lib.lm_hit(h, q.ctypes.data, n, 1e5, t.ctypes.data, tri.ctypes.data)
    az, el = a.sun
    L = A3((math.sin(rad(az)) * math.cos(rad(el)), math.sin(rad(el)), -math.cos(rad(az)) * math.cos(rad(el))))
    sky = lambda d: np.where(
        d[:, 1:2] > 0,
        (A3((0.55, 0.72, 1.0)) * (1 - 0.62 * np.clip(d[:, 1:2], 0, 1)) + 0.12) * (0.012 if a.night else 1.0),
        A3((0.34, 0.33, 0.31)) * (0.02 if a.night else 1.0),
    )
    out = sky(D) * 0.8
    m = tri >= 0
    pos = eye + D * t[:, None]
    own = m & (tri < len(T))
    amb = np.ones(n)
    nrm = np.tile((0.0, 1.0, 0.0), (n, 1))
    alb = np.full((n, 3), 0.3)
    emi = np.zeros((n, 3))
    spec = np.zeros(n)
    if a.ground is not None:
        g = (a.ground - y) / np.where(np.abs(D[:, 1]) < 1e-6, -1e-6, D[:, 1])
        gm = (g > 0) & (g < np.where(m, t, 1e9))
        pos[gm] = (eye + D * g[:, None])[gm]
        own &= ~gm
        m |= gm
        alb[gm] = 0.22
    else:
        gm = np.zeros(n, bool)
    c = m & ~own & ~gm
    if c.any():
        V = ctx[tri[c] - len(T)]
        w = unit(np.cross(V[:, 1] - V[:, 0], V[:, 2] - V[:, 0]))
        nrm[c] = np.where((w * D[c]).sum(1, keepdims=True) > 0, -w, w)
        alb[c] = 0.36
    o = np.flatnonzero(own)
    t3 = T[tri[o]]
    A, B, Cc = P[t3[:, 0]], P[t3[:, 1]], P[t3[:, 2]]
    e1, e2, d = B - A, Cc - A, pos[o] - A
    d11, d12, d22, dp1, dp2 = (e1 * e1).sum(1), (e1 * e2).sum(1), (e2 * e2).sum(1), (d * e1).sum(1), (d * e2).sum(1)
    de = d11 * d22 - d12**2
    b1 = (d22 * dp1 - d12 * dp2) / de
    b2 = (d11 * dp2 - d12 * dp1) / de
    bw = np.c_[1 - b1 - b2, b1, b2]
    I = lambda v: (v[t3] * (bw if v.ndim == 1 else bw[..., None])).sum(1)
    no, uv, tint, ao, fl = unit(I(N)), I(UV), I(C), I(AO), I(FL)
    back = (no * D[o]).sum(1) > 0.02
    s = st[S[t3[:, 0]]]
    kind = s.view(np.uint32)[:, 0, 0]
    col = np.where(s[:, 1, :1] < 0, 0.32, s[:, 1, :3]) * tint
    px = t[o] * k * 2 / H / np.maximum(np.abs((no * D[o]).sum(1)), 0.08)
    fade = lambda size: np.clip(1.6 - 2.2 * px / np.maximum(size, 1e-6), 0, 1)
    bl, jo = s[:, 4, :2], s[:, 4, 2:]
    row = np.floor(uv[:, 1] / np.maximum(bl[:, 1], 1e-3))
    uu = uv[:, 0] + np.where(row % 2 > 0, s[:, 5, 1] * bl[:, 0], 0)
    ln = lambda v, p, w: np.abs((v / np.maximum(p, 1e-3) + 0.5) % 1 - 0.5) * p < np.maximum(w * 0.5, px * 0.35)
    col = (
        col
        * (
            1
            - 0.6
            * jo[:, 1]
            * fade(np.maximum(bl[:, 1], 0.01))
            * ((bl[:, 1] > 0) & (ln(uv[:, 1], bl[:, 1], jo[:, 0]) | (bl[:, 0] > 0) & ln(uu, bl[:, 0], jo[:, 0])))
        )[:, None]
    )
    rb = s[:, 6]
    ph = np.where(rb[:, 3] > 0.5, uv[:, 1], uv[:, 0]) / np.maximum(rb[:, 0], 1e-3) * 2 * np.pi
    col = col * np.where(rb[:, 0] > 0, 1 + 0.3 * np.sin(ph) * fade(rb[:, 0]) - 0.06, 1)[:, None]
    g = np.where(s[:, 7, :2] > 0, s[:, 7, :2], 1e4)
    ww = np.where((kind == 1)[:, None], s[:, 7, 2:], g)
    off = np.where((kind == 1)[:, None], np.c_[(g[:, 0] - ww[:, 0]) / 2, s[:, 8, 1]], 0)
    lo = (uv - np.c_[s[:, 8, 0], np.zeros(len(uv))]) - off
    cell = np.floor(lo / g)
    lo = lo - cell * g
    gl = (kind == 1) & (lo[:, 0] < ww[:, 0]) & (lo[:, 1] < ww[:, 1]) | (kind == 2)
    fw, mw = s[:, 8, 3], s[:, 9, 2]
    mu = np.maximum(s[:, 9, :2], 1)
    e = np.minimum(lo, ww - lo).min(1) < np.maximum(fw, px * 0.3)
    bars = (
        gl
        & (
            e
            | (ln(lo[:, 0], ww[:, 0] / mu[:, 0], mw) & (mu[:, 0] > 1))
            | (ln(lo[:, 1], ww[:, 1] / mu[:, 1], mw) & (mu[:, 1] > 1))
        )
        & (s[:, 7, 0] > 0)
    )
    sp = gl & (lo[:, 1] < s[:, 15, 1])
    col = np.where(
        (gl & ~bars & ~sp)[:, None],
        s[:, 10, :3] * 0.06,
        np.where(bars[:, None], s[:, 11, :3], np.where(sp[:, None], s[:, 14, :3], col)),
    )
    rf = np.where(gl & ~bars, np.where(sp, s[:, 15, 2], s[:, 10, 3]), 0.0) + np.where(~gl, s[:, 2, 3], 0)
    H1 = np.abs(np.sin(cell[:, 0] // np.maximum(s[:, 12, 0], 1) * 12.99 + cell[:, 1] * 78.23 + 3.1) * 43758.5) % 1
    metal = np.where(gl & ~bars, np.maximum(s[:, 2, 2], 0), 0)
    em = np.zeros((len(o), 3))
    ck = np.array([[c_[0]['color'], c_[1]['color']] for c_ in ch])[S[t3[:, 0]]]
    on = np.array(
        [
            [c_[0]['on'] == 'always' or a.night and c_[0]['on'] != 'never' or 0.0, a.night and c_[1]['on'] != 'never']
            for c_ in ch
        ],
        float,
    )[S[t3[:, 0]]]
    Y_ = A3([0.2126, 0.7152, 0.0722])
    once = np.sqrt(s[:, 10, :3])
    dye = once * (s[:, 10, :3] @ Y_ / np.maximum(once @ Y_, 1e-4))[:, None]
    if a.night:
        em += np.where(
            (gl & ~bars & ~sp)[:, None],
            s[:, 13, :3]
            * (s[:, 13, 3] * np.where(s[:, 9, 3] > 2.5, 0.5, (H1 < s[:, 12, 2] * 0.55) * 0.6))[:, None]
            * dye,
            0,
        )
    em += np.where(
        ((kind >= 3) & (kind <= 5))[:, None],
        ck[:, 0] * (on[:, 0] * s[:, 15, 3])[:, None] * np.where(kind == 4, 0.4, 1)[:, None],
        0,
    )
    em += col * ck[:, 1] * (on[:, 1] * fl)[:, None] / math.pi
    nrm[o] = no
    alb[o] = col
    amb[o] = ao
    emi[o] = em
    spec[o] = rf
    if a.ao:
        out[m] = amb[m, None]
        out[o[back]] = (1, 0, 1)
        return np.clip(out, 0, 1) ** 0.8
    sh = np.zeros(n)
    idx = np.flatnonzero(m & ((nrm @ L) > 0))
    rr = np.concatenate([pos[idx] + nrm[idx] * 0.03, np.tile(L, (len(idx), 1))], 1).astype(np.float32)
    th = np.empty(len(idx), np.float32)
    lib.lm_ray(h, rr.ctypes.data, len(idx), 3000.0, th.ctypes.data)
    sh[idx] = (th > 2999) * (nrm[idx] @ L)
    hemi = 0.5 + 0.5 * nrm[:, 1:2]
    light = A3((3.0, 2.75, 2.4)) * sh[:, None] * (0 if a.night else 1) + (
        A3((0.62, 0.72, 0.9)) * hemi + A3((0.42, 0.4, 0.37)) * (1 - hemi)
    ) * (amb**1.3)[:, None] * (0.012 if a.night else 1)
    rd = D - 2 * (D * nrm).sum(1, keepdims=True) * nrm
    fr = spec + (1 - spec) * np.clip(1 + (D * nrm).sum(1), 0, 1) ** 5 * (spec > 0)
    mt = np.zeros(n)
    mt[o] = metal
    sc = np.ones((n, 3))
    sc[o] = np.where(metal[:, None] > 0, s[:, 10, :3], 1)
    res = alb * light * (1 - fr)[:, None] + sky(rd) * (fr * amb)[:, None] * sc + emi * (14 if a.night else 1)
    out[m] = res[m]
    e = 1.0
    v = out * e
    v = v * (1 + v / 9) / (1 + v)
    return np.clip(v, 0, 1) ** (1 / 2.2)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('out')
    ap.add_argument('ids')
    ap.add_argument('--cam', action='append')
    ap.add_argument('--size', default='1200x800')
    ap.add_argument('--cols', type=int, default=2)
    ap.add_argument('--sun', default='235,42')
    ap.add_argument('--night', action='store_true')
    ap.add_argument('--lod', type=int, default=0)
    ap.add_argument('--ctx')
    ap.add_argument('--ground', type=float)
    ap.add_argument('--ao', action='store_true')
    ap.add_argument('--photo', action='append', default=[])
    a = ap.parse_args([x if not (x.startswith('-') and x[1:2].isdigit()) else ' ' + x for x in sys.argv[1:]])
    a.sun = [float(v) for v in a.sun.split(',')]
    W, H = map(int, a.size.split('x'))
    M = load(a.ids.split(','), a.lod)
    tr = M[0][M[7]]
    ctx = np.zeros((0, 3, 3))
    if a.ctx:
        _, p = pack.read(f'{ROOT}/public/lab/landmarks/{a.ctx}.pack')
        v = p['v'].reshape(-1, 8).view(np.float32)[:, :3]
        I = p['i'].reshape(-1, 3)
        own = np.zeros(len(I), bool)
        es = [
            e
            for g in 'abc'
            if os.path.exists(f'{OUT}/{g}.json')
            for e in json.load(open(f'{OUT}/{g}.json'))['landmarks']
        ]
        gone = {k for e in es for k in e['replaces']['buildings']}
        for i, _, _, o, n in p['b'].reshape(-1, 5):
            own[o // 3 : (o + n) // 3] = i in gone
        q = v[I]
        ce = q.mean(1)
        pts = shapely.points(ce[:, 0], ce[:, 2])
        ln_ = np.repeat(p['b'].reshape(-1, 5)[:, 0] > 0, p['b'].reshape(-1, 5)[:, 4] // 3)
        for e in es:
            for f in e['replaces']['footprints']:
                own |= ln_ & shapely.contains(Polygon(f), pts)
        ctx = q[~own]
    al = np.ascontiguousarray(np.concatenate([tr, ctx]), np.float32)
    h = _lib().lm_open(al.ctypes.data, len(al))
    T_ = [cv2.imread(f) for f in a.photo]
    for c in a.cam:
        T_.append(
            (shoot(M, [float(x) for x in c.split(',')], W, H, a, ctx, h).reshape(H, W, 3)[..., ::-1] * 255).astype(
                np.uint8
            )
        )
    T_ = [cv2.resize(i, (W, round(i.shape[0] * W / i.shape[1])), interpolation=cv2.INTER_AREA) for i in T_]
    rows = [T_[i : i + a.cols] for i in range(0, len(T_), a.cols)]
    hh = [max(i.shape[0] for i in r) for r in rows]
    S_ = np.zeros((sum(hh) + 6 * (len(rows) - 1), min(a.cols, len(T_)) * (W + 6) - 6, 3), np.uint8)
    y = 0
    for r, rh in zip(rows, hh):
        for k, i in enumerate(r):
            S_[y : y + i.shape[0], k * (W + 6) : k * (W + 6) + W] = i
        y += rh + 6
    cv2.imwrite(a.out, S_)
    print(a.out, S_.shape[1::-1], f'{len(tr)} + {len(ctx)} tris')
