"""Building compiler. Stages in order, each cached in .cache/stage/bld:
  towers [layer ...]     City Planning models -> stacked prisms                                    cp_<layer>.pkl
  plan                   which buildings exist, their lots, fronts, heights and facts              units.pkl
  classes                class, era, rows, shops, flags; final order = global building index       plan.pkl
  tiles core|rest|all|0_1,0_2 [2/6]   meshes, storefronts, anchors; 2/6 = second of six shares     tiles/, rec/
  far                    city beyond the play area, high buildings once more as one mesh           far_new.npz, far_records.npz
  records                one row per building; publishes tiles, records and far together, and only when all are there:
                         .cache/stage/tiles/{ix}_{iz}.bld.npz, .cache/stage/buildings.npz, .cache/stage/bld/far.npz
  lab [site|ix_iz ...]   tiles for lab/buildings.html                                              public/lab/buildings
Stages can be chained with +, each in its own process, so the memory of one is free before the next:
  node tools/slot.mjs heavy -- .cache/venv/bin/python -W ignore tools/city/buildings.py plan + classes + tiles core"""

import os, subprocess, sys
import numpy as np
import buildings_lib as lib
from buildings_lib import Clock, Layer, save

LY = None


def one_tower(b):
    from buildings_tower import tower

    v, st = LY.soup(b)
    try:
        T = tower(v, st, float(v[:, 1].max() - LY.h[b]))
    except Exception as e:
        return b, f'{type(e).__name__}: {e}'
    return b, T


def towers(*names):
    """Models that are not in the cache yet; `towers fresh [layer ...]` does all of them again."""
    global LY
    import shapely

    fresh = names[:1] == ('fresh',)
    for n in names[fresh:] or lib.LAYERS:
        t = Clock()
        LY = Layer(n)
        mid = (LY.lo + LY.hi) / 2
        k = np.flatnonzero(LY.cp & shapely.contains_xy(lib.NEAR.buffer(60), mid[:, 0], mid[:, 2]))
        out = {} if fresh or not os.path.exists(f'{lib.OUT}/cp_{n}.pkl') else lib.load(f'cp_{n}')
        k = np.array([b for b in k if b not in out], int)
        k = k[np.argsort([-LY.faces(b) for b in k])]
        bad = []
        if not len(k):
            continue
        with lib.pool(5) as ex:
            for b, T in ex.map(one_tower, k.tolist()):
                if isinstance(T, dict):
                    T['id'] = int(LY.id[b])
                    T['ground'] = float(LY.hi[b, 1] - LY.h[b] - lib.Y0)
                    T['key'] = (n, b)
                    out[b] = T
                else:
                    bad.append((b, int(LY.id[b]), LY.faces(b), T))
        save(f'cp_{n}', out)
        tr = np.array([T['tris'] for T in out.values()] or [0])
        t(
            n,
            'new',
            len(k),
            'models',
            len(out),
            'tris median',
            int(np.median(tr)),
            'max',
            tr.max(),
            'over 1600:',
            int((tr > 1600).sum()),
            'failed',
            bad,
        )


def plan():
    import buildings_plan

    buildings_plan.run()


def classes():
    import buildings_class

    buildings_class.run()


def tiles(area='core', part='1/1'):
    import buildings_tiles

    buildings_tiles.run(area, part)


def far():
    import buildings_far

    buildings_far.run()


def records():
    import buildings_records

    buildings_records.run()


def lab(*sites):
    import buildings_lab

    buildings_lab.export(*sites)


if __name__ == '__main__':
    jobs = [j.split() for j in ' '.join(sys.argv[1:]).split('+')]
    if len(jobs) > 1:
        for j in jobs:
            subprocess.run([sys.executable, '-W', 'ignore', __file__, *j], check=True)
    else:
        {
            'towers': towers,
            'plan': plan,
            'classes': classes,
            'tiles': tiles,
            'far': far,
            'records': records,
            'lab': lab,
        }[jobs[0][0]](*jobs[0][1:])
