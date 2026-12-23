"""Packs finished tiles for lab/roads.html, with plain building blocks around them for scale, shade and reflections.
ground_lab.py [core | all | window] [mass]      -> public/lab/roads/{ix}_{iz}.pack, and mass_{ix}_{iz}.pack when 'mass' is given"""

import glob, os, sys
import numpy as np, mapbox_earcut as earcut
from config import *
import pack
from packing import weld, world

OUT = f'{ROOT}/public/lab/roads'
os.makedirs(OUT, exist_ok=True)
SKINS = [
    ('precast', 0x80),
    ('limestone', 0x80),
    ('brick_red', 0x80),
    ('concrete', 0x78),
    ('brick_buff', 0x80),
    ('metal_dark', 0xA0),
    ('stucco', 0x70),
    ('brick_dark', 0x80),
]


def tiles(names):
    n = 0
    for ix, iz in names:
        f = f'{TILES_DIR}/{ix}_{iz}.ground.npz'
        if os.path.exists(f):
            d = np.load(f)
            n += pack.write(
                f'{OUT}/{ix}_{iz}.pack',
                {'ix': ix, 'iz': iz},
                {k: d[k] for k in d.files if d[k].size and k in ('gv', 'gi', 'mv', 'mi', 'dv', 'di', 'wv', 'wi')},
            )
    print(f'{len(names)} tiles, {n / 1e6:.1f} MB')


def mass(names):
    """City massing as plain blocks, each building in the tile of its middle."""
    want = set(names)
    by = {}
    for f in sorted(glob.glob(f'{STAGE}/mp/*.npz')):
        m = np.load(f)
        v, fs, fh, fb = m['v'].astype(np.float64), m['fs'], m['fh'], m['fb']
        v[:, 1] -= Y0
        o = np.repeat(fb, np.diff(fs))
        k = len(m['id'])
        c = np.stack([np.bincount(o, v[:, a], k) / np.maximum(np.bincount(o, minlength=k), 1) for a in (0, 2)], 1)
        t = np.floor(c / TILE).astype(int)
        hit = np.array([tuple(q) in want for q in t])
        for i in np.flatnonzero(hit[fb] & (fh == 0)):
            r = [v[fs[i] : fs[i + 1]]]
            j = i + 1
            while j < len(fh) and fh[j]:
                r.append(v[fs[j] : fs[j + 1]])
                j += 1
            p = np.concatenate(r)
            a = r[0]
            n = np.cross(a - a[0], np.roll(a, -1, 0) - a[0]).sum(0)
            L = np.linalg.norm(n)
            if L < 0.02:
                continue
            n /= L
            if n[1] < -0.5:
                continue  # undersides
            ax = np.argmax(np.abs(n))
            q = np.delete(p, ax, 1)
            T = (
                np.array([[0, 1, 2], [0, 2, 3]][: len(p) - 2])
                if len(r) == 1 and len(p) in (3, 4)
                else earcut.triangulate_float64(q, np.cumsum([len(x) for x in r]).astype(np.uint32))
                .reshape(-1, 3)
                .astype(int)
            )
            if not len(T):
                continue
            g = np.cross(p[T[:, 1]] - p[T[:, 0]], p[T[:, 2]] - p[T[:, 0]])
            T = np.where((g @ n < 0)[:, None], T[:, ::-1], T)
            h = int(fb[i]) * 7 % 8
            mat, tint = ('roof_gravel', 0x80) if n[1] > 0.5 else SKINS[h]
            uv = p[:, [0, 2]] if n[1] > 0.5 else np.c_[p[:, 0] * -n[2] + p[:, 2] * n[0], -p[:, 1]]
            by.setdefault(tuple(t[fb[i]]), []).append((world(p, n, uv, MATS[mat], 0xFF000000 | tint * 0x10101), T))
    for key, l in by.items():
        at = np.cumsum([0] + [len(a) for a, _ in l])
        V, I = weld(np.concatenate([a for a, _ in l]), np.concatenate([b + s for (_, b), s in zip(l, at)]))
        pack.write(f'{OUT}/mass_{key[0]}_{key[1]}.pack', {}, {'v': V.reshape(-1), 'i': I.reshape(-1).astype(np.uint32)})
    print(f'blocks for {len(by)} tiles')


if __name__ == '__main__':
    names = tiles_of(window(sys.argv[1] if len(sys.argv) > 1 else 'core'))
    tiles(names)
    mass(names) if 'mass' in sys.argv else None
