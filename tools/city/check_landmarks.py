"""Does the game hide the ordinary buildings that stand where a hand-built landmark is?
  .cache/venv/bin/python tools/city/check_landmarks.py [public/city]
Applies the rule of src/city/index.ts (`replaced`) to the published pack: a record goes when its massing id is listed or its centre lies in a footprint.
Prints what else stands inside the landmark's box, so that a forgotten part is easy to spot. Exit code 1 when a landmark that names something hides nothing."""

import json, os, sys
import numpy as np

os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..'))
sys.path[:0] = ['tools']
import pack

base = sys.argv[1] if len(sys.argv) > 1 else 'public/city'
A = pack.load(f'{base}/buildings.pack')[1] if hasattr(pack, 'load') else pack.read(f'{base}/buildings.pack')
A = A[1] if isinstance(A, tuple) else A
cid, cx, cz, h, fl = (np.asarray(A[k]) for k in ('cid', 'cx', 'cz', 'height', 'flags'))
bad = 0


def inside(ring, x, z):
    c, r = np.zeros(len(x), bool), np.asarray(ring, float)
    for i in range(len(r)):
        a, b = r[i], r[i - 1]
        with np.errstate(divide='ignore', invalid='ignore'):
            c ^= ((a[1] > z) != (b[1] > z)) & (x < a[0] + (z - a[1]) / (b[1] - a[1]) * (b[0] - a[0]))
    return c


if not cid.any():
    print('cid is 0 for every record: landmarks that go by massing id cannot hide anything')
for g in 'abc':
    if not os.path.exists(f := f'{base}/landmarks/{g}.json'):
        continue
    for l in json.load(open(f))['landmarks']:
        q, lo, hi = l['replaces'], l['bounds']['min'], l['bounds']['max']
        gone = np.isin(cid, q['buildings']) & (cid != 0)
        for r in q['footprints']:
            gone |= inside(r, cx, cz)
        rest = np.flatnonzero((cx > lo[0]) & (cx < hi[0]) & (cz > lo[2]) & (cz < hi[2]) & ~gone & (fl & 32 == 0))
        fail = not gone.any() and (q['buildings'] or q['footprints'])
        bad += bool(fail)
        print(
            f'{"FAIL" if fail else "ok  "} {l["id"]:24} hides {int(gone.sum()):3}, still drawn in its box: '
            + (
                ', '.join(f'#{k} {h[k]:.0f} m at {cx[k]:.0f},{cz[k]:.0f}' for k in rest[np.argsort(-h[rest])][:6])
                or 'nothing'
            )
        )
sys.exit(1 if bad else 0)
