"""Neighbourhood for the landmark lab page: City massing, ground, street ribbons and lake at true height. Not used by the game.
  .cache/venv/bin/python tools/landmarks/context.py a -1300 -150 950 1750      ->  public/lab/landmarks/a.pack      (name x0 z0 x1 z1)
Buildings keep their massing id, so the page can leave out whatever a landmark replaces without a rebuild."""

import glob, multiprocessing as mp, os, sys
from concurrent.futures import ProcessPoolExecutor
from common import *
from slices import slice_building

X0, Z0, X1, Z1 = map(float, sys.argv[2:6])
CH = 256.0
MATS = {m['name']: i for i, m in enumerate(json.load(open(f'{ROOT}/data/materials.json'))['materials'])}


def verts(p, n, mat, tint=0):
    a = np.abs(n)
    up = a[:, 1] > np.maximum(a[:, 0], a[:, 2])
    xd = a[:, 0] > a[:, 2]
    f = np.zeros((len(p), 8), np.float32)
    f[:, :3] = p
    f[:, 4] = np.where(up, p[:, 0], np.where(xd, -p[:, 2] * np.sign(n[:, 0]), p[:, 0] * np.sign(n[:, 2])))
    f[:, 5] = np.where(up, p[:, 2], p[:, 1])
    w = f.view(np.uint32)
    w[:, 3] = oct_pack(n)
    w[:, 6] = mat
    w[:, 7] = tint
    return w


def prism(pg, y0, y1, out):
    R = [ring(pg)] + [ring(h.coords)[::-1] for h in pg.interiors]
    al = np.concatenate(R)
    out.append((np.c_[al[:, 0], np.full(len(al), y1), al[:, 1]], np.tile((0.0, 1.0, 0.0), (len(al), 1)), tri2d(R)))
    for r in R:
        b = np.roll(r, -1, 0)
        d = b - r
        n = np.c_[-d[:, 1], np.zeros(len(d)), d[:, 0]] / np.maximum(np.hypot(*d.T), 1e-6)[:, None]
        m = len(r)
        i = np.arange(m)
        out.append(
            (
                np.concatenate(
                    [
                        np.c_[r[:, 0], np.full(m, y0), r[:, 1]],
                        np.c_[b[:, 0], np.full(m, y0), b[:, 1]],
                        np.c_[b[:, 0], np.full(m, y1), b[:, 1]],
                        np.c_[r[:, 0], np.full(m, y1), r[:, 1]],
                    ]
                ),
                np.tile(n, (4, 1)),
                np.concatenate([np.c_[i, i + m, i + 2 * m], np.c_[i, i + 2 * m, i + 3 * m]]),
            )
        )


def tile(t):
    d = np.load(t)
    v = d['v'].astype(float) - (0, 75, 0)
    fs, fh, fb = d['fs'], d['fh'], d['fb']
    fe = np.append(fs[1:], len(v))
    fe = fe[: len(fb)]
    o = np.argsort(fb, kind='stable')
    res = []
    for grp in np.split(o, np.flatnonzero(np.diff(fb[o])) + 1):
        c = v[fs[grp[0]]]
        if not (X0 < c[0] < X1 and Z0 < c[2] < Z1):
            continue
        bid = int(d['id'][fb[grp[0]]])
        lo = min(v[fs[g] : fe[g], 1].min() for g in grp)
        out = []
        rg, el = [], []
        for g in grp:
            q = v[fs[g] : fe[g]]
            if fh[g] or len(q) < 3:
                continue
            n = np.cross(q[1] - q[0], q[2] - q[0])
            if abs(n[1]) > 0.5 * np.linalg.norm(n) + 1e-9:
                rg.append(q[:, [0, 2]])
                el.append(q[:, 1].mean())
        if not rg:
            continue
        for y0, y1, G in slice_building(rg, np.array(el), lo):
            for p in polys(G):
                prism(p, y0, y1, out)
        if not out:
            continue
        P, N, T, k = [], [], [], 0
        for p, n, tr in out:
            e = (np.cross(p[tr[:, 1]] - p[tr[:, 0]], p[tr[:, 2]] - p[tr[:, 0]]) * n[tr[:, 0]]).sum(1) < 0
            tr = np.where(e[:, None], tr[:, ::-1], tr)
            P.append(p)
            N.append(n)
            T.append(tr + k)
            k += len(p)
        P, N, T = np.concatenate(P), np.concatenate(N), np.concatenate(T)
        H = P[:, 1].max() - lo
        r = np.random.default_rng(bid).random()
        s = int(185 * (0.8 + 0.35 * np.random.default_rng(bid + 1).random()))
        wall = (
            ('brick_red' if r < 0.35 else 'brick_buff' if r < 0.6 else 'limestone' if r < 0.8 else 'precast')
            if H < 28
            else ('precast' if r < 0.5 else 'limestone' if r < 0.7 else 'metal_panel' if r < 0.85 else 'granite')
        )
        res.append(
            (
                bid,
                verts(P, N, np.where(N[:, 1] > 0.5, MATS['roof_gravel'], MATS[wall]), s | s << 8 | s << 16 | 255 << 24),
                T,
            )
        )
    return res


if __name__ == '__main__':
    seen, items = set(), []
    with ProcessPoolExecutor(5, mp_context=mp.get_context('fork')) as ex:
        for r in ex.map(tile, sorted(glob.glob(f'{ROOT}/.cache/stage/mp/*.npz'))):
            for bid, w, T in r:
                if bid not in seen:
                    seen.add(bid)
                    items.append((bid, w, T))
    # ground: 8 m grid, streets as ribbons, water where the terrain is below the lake
    gx, gz = np.arange(X0 - 400, X1 + 401, 8.0), np.arange(Z0 - 400, Z1 + 401, 8.0)
    X, Z = np.meshgrid(gx, gz)
    Y = ground_y(X, Z)
    n = len(gx)
    P = np.c_[X.ravel(), Y.ravel(), Z.ravel()]
    dx, dz = np.gradient(Y, 8.0)[::-1]
    N = unit(np.c_[-dx.ravel(), np.ones(X.size), -dz.ravel()])
    j, i = np.mgrid[: len(gz) - 1, : n - 1]
    q = (j * n + i).ravel()
    T = np.concatenate([np.c_[q, q + n, q + n + 1], np.c_[q, q + n + 1, q + 1]])
    items.append((0, verts(P, N, MATS['concrete']), T))
    d = np.load(f'{ROOT}/.cache/stage/net.npz')
    V, I, k = [], [], 0
    for e in range(len(d['edge_a'])):
        p = d['pts'][d['edge_ptr'][e] : d['edge_ptr'][e + 1]].astype(float)
        if (
            len(p) < 2
            or d['edge_layer'][e] != 0
            or not (X0 - 300 < p[0, 0] < X1 + 300 and Z0 - 300 < p[0, 2] < Z1 + 300)
        ):
            continue
        t = unit(np.gradient(p[:, [0, 2]], axis=0))
        s = np.c_[-t[:, 1], t[:, 0]] * d['edge_width'][e] / 2
        m = len(p)
        a = np.concatenate(
            [p + np.c_[s[:, 0], np.full(m, 0.06), s[:, 1]], p + np.c_[-s[:, 0], np.full(m, 0.06), -s[:, 1]]]
        )
        i = np.arange(m - 1)
        V.append(verts(a, np.tile((0.0, 1.0, 0.0), (2 * m, 1)), MATS['asphalt']))
        I.append(np.concatenate([np.c_[i, i + 1, i + m + 1], np.c_[i, i + m + 1, i + m]]) + k)
        k += 2 * m
    V, I = np.concatenate(V), np.concatenate(I)
    pv = V.view(np.float32)[:, :3]
    e = np.cross(pv[I[:, 1]] - pv[I[:, 0]], pv[I[:, 2]] - pv[I[:, 0]])[:, 1] < 0
    I = np.where(e[:, None], I[:, ::-1], I)
    items.append((0, V, I))
    chunk = lambda w: tuple(np.floor(w.view(np.float32)[:, [0, 2]].mean(0) / CH).astype(int))
    items.sort(key=lambda t: (t[0] != 0, chunk(t[1]), t[0]))
    vo = np.cumsum([0] + [len(w) for _, w, _ in items])
    io = np.cumsum([0] + [len(t) * 3 for *_, t in items])
    tab = np.array(
        [
            [
                bid & 0xFFFFFFFF,
                *(int(c) & 0xFFFFFFFF for c in (chunk(w) if bid else (99, 99))),
                io[k],
                io[k + 1] - io[k],
            ]
            for k, (bid, w, _) in enumerate(items)
        ],
        np.uint32,
    )
    os.makedirs(f'{ROOT}/public/lab/landmarks', exist_ok=True)
    size = pack.write(
        f'{ROOT}/public/lab/landmarks/{sys.argv[1]}.pack',
        dict(box=[X0, Z0, X1, Z1]),
        dict(
            v=np.concatenate([w for _, w, _ in items]).ravel(),
            i=np.concatenate([(t + vo[k]).astype(np.uint32) for k, (*_, t) in enumerate(items)]).ravel(),
            b=tab.ravel(),
        ),
    )
    print(len(items), 'buildings', io[-1] // 3, 'tris', round(size / 1e6, 2), 'MB')
