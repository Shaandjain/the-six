"""City tree inventory -> plants of the game, for checking the names. The tile compiler has its own rules in tools/city/world_green.py.
  from species import classify, size          (sys.path needs tools/vegetation)
  i = classify('Maple, Norway Crimson King')  index into data/trees.json for the `tt` array, -1 = nothing stands there
  h, r = size(i, dbh, seed)                   height and crown radius in metres for `tp`; numbers or arrays, trunk diameter in cm
  xz = clear(x, z, r)                         crown radii shrunk until neighbours only overlap a little
.cache/venv/bin/python tools/vegetation/species.py            prints how the inventory maps to species"""

import json, os
import numpy as np

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
SPECIES = json.load(open(f'{ROOT}/data/trees.json'))['species']
NAMES = [s['name'] for s in SPECIES]
MATCH = sorted(((m, i) for i, s in enumerate(SPECIES) for m in s['match']), key=lambda q: -len(q[0]))
ALLO = np.array([s['allo'] for s in SPECIES], float)
NOTHING = ('stump', 'vacant', 'unknown', 'no tree', 'dead')
OTHER = NAMES.index('little_leaf_linden')  # a tree nobody named still is a tree


def classify(name):
    n = (name or '').lower()
    if any(k in n for k in NOTHING):
        return -1
    return next((i for m, i in MATCH if m in n), OTHER)


def size(i, dbh, seed=0):
    """dbh 0 = not measured: a young street tree. Height varies by 10 %, crowns by 14 %, as in the field."""
    i = np.asarray(i)
    d = np.asarray(dbh, float)
    d = np.where(d < 2, 9.0, np.minimum(d, 140.0))
    a, b, c, e = ALLO[i].T if i.ndim else ALLO[i]
    r = np.random.default_rng(seed).normal(size=(2,) + d.shape).clip(-1.8, 1.8)
    return (1.3 + a * (1 - np.exp(-b * d))) * (1 + 0.1 * r[0]), 0.5 * c * d**e * (1 + 0.14 * r[1])


def clear(x, z, r, overlap=0.25):
    from scipy.spatial import cKDTree

    x, z, r = (np.asarray(q, float) for q in (x, z, r))
    r = r.copy()
    if len(r) < 2:
        return r
    d, j = cKDTree(np.c_[x, z]).query(np.c_[x, z], k=2)
    d = d[:, 1]
    s = r + r[j[:, 1]]
    return np.where(s * (1 - overlap) > d, np.maximum(r * d / np.maximum(s * (1 - overlap), 1e-3), 0.45 * r), r)


if __name__ == '__main__':
    import csv, collections

    C = collections.defaultdict(collections.Counter)
    with open(f'{ROOT}/.cache/raw/city/trees.csv', newline='', encoding='utf-8', errors='replace') as f:
        for q in csv.DictReader(f):
            C[classify(q['SPECIES_COMMON_NAME'])][q['SPECIES_COMMON_NAME']] += 1
    n = sum(sum(c.values()) for c in C.values())
    for i, c in sorted(C.items(), key=lambda q: -sum(q[1].values())):
        print(
            f'{NAMES[i] if i >= 0 else "nothing":20s} {100 * sum(c.values()) / n:5.1f}%  '
            + ', '.join(f'{k} {v}' for k, v in c.most_common(9))
        )
