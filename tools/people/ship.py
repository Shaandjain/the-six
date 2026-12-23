"""Collects the baked modules and the clips into public/people/people.pack, the only file the game loads.
  python ship.py            all modules that have a .bake.npz
Arrays: vtx u32 [n,8] (vertex format in bake.py), idx u16 (relative to the first vertex of its LOD), rest f32 [3,28,3] (man, woman, dog),
quat i16 [rows,28,4], hip f32 [rows,4] (metres): all clips of the man, of the woman, then those of the dog,
nrm<mip>, msk<mip> u8 [layers, blocks, blocks, 16] = BC7. Modules smaller than 512 x 512 share a layer. meta: modules, clips, joints, parents, size, mips."""

import glob, json, sys, time
import numpy as np

sys.path.insert(0, 'tools')
sys.path.insert(1, 'tools/people')
import pack
from dog import Dog, clips
from skel import BODIES, J, JOINTS, LIMB, PARENT

STAGE, SIZE, MIPS, ARMS = '.cache/stage/people/', 512, 6, [J[a + q] for a in LIMB for q in 'LR']
W6 = np.array([0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64], np.float32)


def bc7(img, cw=(1, 1, 1, 1)):
    """BC7 mode 6: every 4 x 4 block is one line through rgba with 16 steps. img: h x w x 4 u8, cw: channel weights"""
    h, w = img.shape[:2]
    px = img.reshape(h // 4, 4, w // 4, 4, 4).swapaxes(1, 2).reshape(-1, 16, 4).astype(np.float32)
    n = len(px)
    cw = np.array(cw, np.float32)
    m = px.mean(1, keepdims=True)
    d = (px - m) * cw
    C = np.einsum('nki,nkj->nij', d, d)
    v = np.ptp(px, 1) * cw + 1e-3
    for _ in range(8):
        v = np.einsum('nij,nj->ni', C, v)
        v /= np.linalg.norm(v, axis=1, keepdims=True) + 1e-9
    t = np.einsum('nki,ni->nk', d, v)
    a, b = [np.clip(m[:, 0] + v / cw * f(t, 1)[:, None], 0, 255) for f in (np.min, np.max)]
    best = np.full(n, np.inf, np.float32)
    E0, E1, I = np.zeros((n, 4), np.int32), np.zeros((n, 4), np.int32), np.zeros((n, 16), np.int32)

    def snap(e):
        """7 bits per channel and one lowest bit that all four share"""
        q = [np.clip(np.round((e - p) / 2), 0, 127) * 2 + p for p in (0, 1)]
        r = [(((x - e) * cw) ** 2).sum(1) for x in q]
        return np.where((r[0] <= r[1])[:, None], q[0], q[1])

    for it in range(4):
        e0, e1 = snap(a), snap(b)
        s = (e1 - e0) * cw
        l = np.maximum((s * s).sum(1), 1e-6)
        i = np.clip(np.round(np.einsum('nki,ni->nk', (px - e0[:, None]) * cw, s) / l[:, None] * 15), 0, 15).astype(
            np.int32
        )
        w_ = W6[i][..., None]
        r = np.floor((e0[:, None] * (64 - w_) + e1[:, None] * w_ + 32) / 64)
        err = (((r - px) * cw) ** 2).sum((1, 2))
        u = err < best
        best[u] = err[u]
        E0[u], E1[u], I[u] = e0[u], e1[u], i[u]
        f = w_ / 64
        aa, ab, bb = ((1 - f) ** 2).sum(1), (f * (1 - f)).sum(1), (f * f).sum(1)
        x, y = ((1 - f) * px).sum(1), (f * px).sum(1)
        det = aa * bb - ab * ab
        ok = np.abs(det[:, 0]) > 1e-3
        det[~ok] = 1
        a, b = (
            np.where(ok[:, None], np.clip((x * bb - y * ab) / det, 0, 255), a),
            np.where(ok[:, None], np.clip((y * aa - x * ab) / det, 0, 255), b),
        )
    fl = I[:, 0] > 7
    E0[fl], E1[fl] = E1[fl], E0[fl]
    I[fl] = 15 - I[fl]  # the first index is stored without its top bit
    lo, hi, at = np.full(n, 64, np.uint64), np.zeros(n, np.uint64), 7

    def put(x, k):
        nonlocal lo, hi, at
        x = x.astype(np.uint64)
        if at < 64:
            lo |= x << np.uint64(at)
        if at + k > 64:
            hi |= (x << np.uint64(at - 64)) if at >= 64 else (x >> np.uint64(64 - at))
        at += k

    for c in range(4):
        put(E0[:, c] >> 1, 7)
        put(E1[:, c] >> 1, 7)
    put(E0[:, 0] & 1, 1)
    put(E1[:, 0] & 1, 1)
    put(I[:, 0], 3)
    [put(I[:, k], 4) for k in range(1, 16)]
    return np.stack([lo, hi], 1).view(np.uint8).reshape(h // 4, w // 4, 16), float(np.sqrt(best.sum() / (n * 64)))


def half(a, unit):
    a = a.astype(np.float32)
    a = (a[0::2, 0::2] + a[1::2, 0::2] + a[0::2, 1::2] + a[1::2, 1::2]) / 4
    if unit:
        v = a[..., :3] / 127.5 - 1
        v /= np.linalg.norm(v, axis=2, keepdims=True) + 1e-6
        a[..., :3] = (v + 1) * 127.5
    return np.clip(np.round(a), 0, 255).astype(np.uint8)


def places(items):
    """name, size -> layer, x, y; big ones first so that small ones fill up shared layers"""
    out, free, L = {}, {256: [], 128: []}, 0
    for n, s in sorted(items, key=lambda i: (-i[1], i[0])):
        if s == 512:
            out[n] = (L, 0, 0)
            L += 1
            continue
        if not free[256] and (s == 256 or not free[128]):
            free[256] = [(L, x, y) for y in (0, 256) for x in (0, 256)]
            L += 1
        if s == 128 and not free[128]:
            l, x, y = free[256].pop(0)
            free[128] = [(l, x + a, y + b) for b in (0, 128) for a in (0, 128)]
        out[n] = free[s].pop(0)
    return out, L


def dog_clips():
    q, o, meta, at = [], [], {}, 0
    for n, (fr, sec, loop, stride) in clips().items():
        q += [f[0] for f in fr]
        o += [f[1] for f in fr]
        meta[n] = dict(first=at, n=len(fr), sec=sec, loop=loop, stride=stride)
        at += len(fr)
    q = np.array(q)
    for i in range(1, len(q)):
        f = (q[i] * q[i - 1]).sum(1) < 0
        q[i][f] *= -1
    return np.round(q * 32767).astype(np.int16), np.array(o), meta


if __name__ == '__main__':
    t0 = time.time()
    files = {f.split('/')[-1][:-9]: f for f in sorted(glob.glob(STAGE + 'mod/*.bake.npz'))}
    B = {n: np.load(f) for n, f in files.items()}
    at, L = places([(n, int(b['size'])) for n, b in B.items()])
    N, K = np.zeros((L, SIZE, SIZE, 4), np.uint8), np.zeros((L, SIZE, SIZE, 4), np.uint8)
    vt, ix, mods, nv, ni = [], [], {}, 0, 0
    for n, b in B.items():
        l, x, y = at[n]
        s = int(b['size'])
        N[l, y : y + s, x : x + s] = b['nrm']
        K[l, y : y + s, x : x + s] = b['msk']
        lod = []
        for j in range(3):
            v, i = b[f'vtx{j}'], b[f'idx{j}'].ravel()
            assert len(v) < 65536
            lod.append([ni, len(i), nv])
            vt.append(v)
            ix.append(i.astype(np.uint16))
            nv += len(v)
            ni += len(i)
        p = b['vtx0'][:, :3].copy().view(np.float32)
        arm = np.isin(b['vtx0'][:, 4] & 255, ARMS)
        up = p[~arm, 1] if (~arm).any() else p[:, 1]
        mods[n] = dict(
            lod=lod,
            tex=[l, x // 128, y // 128, s // 128],
            y=[round(float(up.min()), 3), round(float(up.max()), 3)],
            cuff=round(float(p[arm, 1].min()), 3) if arm.any() else 0,
            parts=json.loads(str(b['parts'])),
            skin=int(b['skin']),
        )
    arr = dict(vtx=np.concatenate(vt), idx=np.concatenate(ix))
    arr['idx'] = np.r_[arr['idx'], np.zeros(len(arr['idx']) & 1, np.uint16)]
    rms = []
    for name, T, cw, unit in (('nrm', N, (1, 1, 1, 0.5), True), ('msk', K, (1, 1, 1, 0.7), False)):
        for m in range(MIPS):
            r = [bc7(t, cw) for t in T]
            arr[f'{name}{m}'] = np.stack([x[0] for x in r])
            rms.append(round(float(np.mean([x[1] for x in r])), 2))
            T = np.stack([half(t, unit) for t in T])
    c = np.load(STAGE + 'clips.npz')
    meta = json.loads(str(c['meta']))
    DQ, DO, dm = dog_clips()
    arr['rest'] = np.stack([BODIES[b].pos for b in 'MF'] + [Dog().pos]).astype(np.float32)
    arr['quat'] = np.concatenate([c['qM'], c['qF'], DQ])
    arr['hip'] = np.concatenate(
        [np.c_[o, 0 * o[:, :1]] for o in [c['o' + b] * BODIES[b].H / 1.76 for b in 'MF'] + [DO]]
    ).astype(np.float32)
    size = pack.write(
        'public/people/people.pack',
        dict(
            modules=mods,
            clips={**meta, **dm},
            frames=len(c['qM']),
            joints=JOINTS,
            parents=PARENT,
            size=SIZE,
            mips=MIPS,
            layers=L,
            height=[BODIES[b].H for b in 'MF'],
        ),
        arr,
    )
    print(
        f'{len(mods)} modules, {L} layers, {nv} vertices, {ni // 3} triangles, BC7 error {rms}, {size / 1e6:.1f} MB, {time.time() - t0:.0f}s'
    )
