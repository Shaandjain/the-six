"""City of Toronto map layers used by the buildings compiler, from the public ArcGIS server (same content as the Open Data portal).
Usage: buildings_fetch.py [layer ...]      writes .cache/raw/city/bld/<layer>.npz (polygons in world x,z) or .json (points)
  outline  topographic building outlines: one ring set per roof level, ELEVATION = roof (m ASL), DERIVED_HEIGHT = above ground
  parcel   property boundaries (lot lines)        address  address points        heritage  heritage register        zoning  zoning areas
Open Government Licence - Toronto."""

import concurrent.futures as cf, json, os, sys, time, urllib.parse, urllib.request
import numpy as np, shapely

sys.path.insert(0, 'tools/city')
import config as c
from proj import ll2w, w2ll

OUT = '.cache/raw/city/bld'
BASE = 'https://gis.toronto.ca/arcgis/rest/services'
LA, LO = w2ll(*shapely.get_coordinates(c.REGION.buffer(200)).T)
S, N, W, E = LA.min(), LA.max(), LO.min(), LO.max()
NX, NY = 11, 9  # window around the play area
LAYERS = {
    'outline': ('cot_geospatial3', 2, 'SUBTYPE_DESC,ELEVATION,DERIVED_HEIGHT,OBJECTID'),
    'parcel': ('cot_geospatial27', 36, 'FEATURE_TYPE,OBJECTID'),
    'address': (
        'cot_geospatial27',
        101,
        'ADDRESS_NUMBER,LINEAR_NAME_FULL,CENTRELINE_SIDE,ADDRESS_CLASS_DESC,PLACE_NAME,LONGITUDE,LATITUDE,OBJECTID',
    ),
    'heritage': ('cot_geospatial11', 56, 'STATUS,ADDRESS,DETAILS,LONGITUDE,LATITUDE,OBJECTID'),
    'zoning': ('cot_geospatial11', 3, 'ZN_ZONE,ZN_STRING,OBJECTID'),
}
POINTS = ('address', 'heritage')


def get(url):
    for i in range(6):
        try:
            with urllib.request.urlopen(
                urllib.request.Request(url, headers={'User-Agent': 'open-world-map-tool/0.1'}), timeout=45
            ) as r:
                return json.loads(r.read())
        except Exception as e:
            err = e
            time.sleep(1.6**i)
    raise SystemExit(f'{url[:120]}: {err}')


def cell(a):
    name, i, j = a
    svc, lid, fields = LAYERS[name]
    env = (W + (E - W) * i / NX, S + (N - S) * j / NY, W + (E - W) * (i + 1) / NX, S + (N - S) * (j + 1) / NY)
    out, off = [], 0
    while True:
        q = dict(
            f='json',
            where='1=1',
            outFields=fields,
            returnGeometry='false' if name in POINTS else 'true',
            outSR=4326,
            geometryPrecision=8,
            returnTrueCurves='false',
            geometry=','.join(map(str, env)),
            geometryType='esriGeometryEnvelope',
            inSR=4326,
            spatialRel='esriSpatialRelIntersects',
            resultRecordCount=2000,
            resultOffset=off,
        )
        r = get(f'{BASE}/{svc}/MapServer/{lid}/query?' + urllib.parse.urlencode(q))
        f = r.get('features', [])
        out += f
        off += len(f)
        if not f or not r.get('exceededTransferLimit'):
            return out


def save(name, feats, w=None):
    """w maps [n,2] source coordinates to world x, z (default: lon, lat)."""
    if name in POINTS:
        json.dump([f['attributes'] for f in feats], open(f'{OUT}/{name}.json', 'w'))
        return
    w = w or (lambda p: np.stack(ll2w(p[:, 1], p[:, 0]), 1))
    P, rs, fs, at = [], [0], [0], {k: [] for k in feats[0]['attributes']}
    for f in feats:
        rings = [r for r in f.get('geometry', {}).get('rings', []) if len(r) > 3]
        if not rings:
            continue
        for r in rings:
            P.append(np.asarray(r, np.float64)[:, :2])
            rs.append(rs[-1] + len(r))
        fs.append(len(rs) - 1)
        for k, v in f['attributes'].items():
            at[k].append(v)
    arr = {
        k: np.array([np.nan if x is None else x for x in v], np.float32)
        if k in ('ELEVATION', 'DERIVED_HEIGHT')
        else np.array([str(x or '') for x in v])
        for k, v in at.items()
        if k != 'OBJECTID'
    }
    np.savez_compressed(
        f'{OUT}/{name}.npz', pts=w(np.concatenate(P)), ring=np.array(rs, np.int32), feat=np.array(fs, np.int32), **arr
    )


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for name in sys.argv[1:] or LAYERS:
        t = time.time()
        seen = {}
        with cf.ThreadPoolExecutor(5) as ex:
            for fs in ex.map(cell, [(name, i, j) for i in range(NX) for j in range(NY)]):
                for f in fs:
                    seen[f['attributes']['OBJECTID']] = f
        save(name, list(seen.values()))
        print(name, len(seen), f'{time.time() - t:.0f}s', flush=True)
