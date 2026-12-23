"""Print the roof faces of one City massing building: level, area, outline. For measuring.
.cache/venv/bin/python tools/landmarks/b/faces.py 3786 [min area=20] [x0,z0,x1,z1]"""

import os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from plan import *

bid, mn = int(sys.argv[1]), float(sys.argv[2]) if len(sys.argv) > 2 else 20.0
bx = [float(v) for v in sys.argv[3].split(',')] if len(sys.argv) > 3 else (-1e5, -1e5, 1e5, 1e5)
seen = set()
for q in sorted(buildings(*bx, {bid})[bid], key=lambda q: -q[:, 1].mean()):
    n = sum(np.cross(q[i] - q[0], q[i + 1] - q[0]) for i in range(1, len(q) - 1))
    ar = np.linalg.norm(n) / 2
    c = q.mean(0)
    k = tuple(np.round(c, 1))
    if (
        ar < mn
        or abs(n[1]) < 0.3 * np.linalg.norm(n)
        or not (bx[0] < c[0] < bx[2] and bx[1] < c[2] < bx[3])
        or k in seen
    ):
        continue
    seen.add(k)
    flat = np.ptp(q[:, 1]) < 0.1
    print(
        f'y {q[:, 1].min():.1f}' + ('' if flat else f'-{q[:, 1].max():.1f}'),
        f'area {ar:.0f}',
        ' '.join(f'({x:.1f},{z:.1f})' if flat else f'({x:.1f},{z:.1f};{y:.1f})' for x, y, z in q),
    )
