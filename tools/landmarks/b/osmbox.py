"""Everything OpenStreetMap knows inside a box, in world metres: paths, stairs, water, art, trees, fences. For placing details, writes nothing.
.cache/venv/bin/python tools/landmarks/b/osmbox.py x0,z0,x1,z1 [word that must appear in the tags]"""

import glob, os, sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from common import *
from proj import ll2w

x0, z0, x1, z1 = map(float, sys.argv[1].split(','))
word = sys.argv[2] if len(sys.argv) > 2 else ''
seen = set()
for f in sorted(glob.glob(f'{ROOT}/.cache/raw/osm/*.json')):
    if 'buildings' in f:
        continue
    try:
        E = json.load(open(f))['elements']
    except Exception:
        continue
    for e in E:
        k = (e['type'], e['id'])
        t = e.get('tags') or {}
        if k in seen or not t or word not in json.dumps(t):
            continue
        for g in (
            [[e]]
            if e['type'] == 'node'
            else [e['geometry']]
            if e.get('geometry')
            else [m['geometry'] for m in e.get('members', []) if m.get('geometry')]
        ):
            g = [p for p in g if p and 'lat' in p]
            if not g:
                continue
            x, z = ll2w(np.array([p['lat'] for p in g]), np.array([p['lon'] for p in g]))
            if x.max() < x0 or x.min() > x1 or z.max() < z0 or z.min() > z1:
                continue
            seen.add(k)
            print(
                os.path.basename(f),
                *k,
                {
                    a: b
                    for a, b in t.items()
                    if not a.startswith(
                        ('addr', 'source', 'check', 'survey', 'wiki', 'opening', 'phone', 'website', 'contact')
                    )
                },
                ' '.join(f'({a:.1f},{b:.1f})' for a, b in list(zip(x, z))[:40]),
            )
