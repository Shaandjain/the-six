"""Settings and small helpers shared by the road compiler (net, terrain, ground, marks, decks) and by anyone who needs the region, the tile grid or OSM in world space.
World space: x grid-east, z grid-south, y = elevation above sea level - 75 m. Everything here is (x, z) in metres."""

import csv, functools, json, math, os, sys
import numpy as np, shapely
from shapely.geometry import Polygon, box

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
for p in ('tools', 'tools/city'):
    if os.path.join(ROOT, p) not in sys.path:
        sys.path.insert(0, os.path.join(ROOT, p))
from proj import ll2w, w2ll

RAW, STAGE = (
    os.path.join(ROOT, '.cache/raw'),
    os.environ.get('CITY_STAGE') or os.path.join(ROOT, '.cache/stage'),
)  # CITY_STAGE=folder: a trial build that leaves everybody's data alone
TILES_DIR, ROADS_DIR = os.path.join(STAGE, 'tiles'), os.path.join(STAGE, 'roads')
for d in (TILES_DIR, ROADS_DIR):
    os.makedirs(d, exist_ok=True)

TILE, Y0 = 256.0, 75.0  # tile side; metres above sea level of y = 0
LAKE_Y = -0.2  # mean Lake Ontario level (74.8 m)
# OSM is traced from imagery that sits about 0.8 m north of the City's survey (poles, signals, massing). Everything OSM
# is moved onto the City frame.
OSM_SHIFT = (0.0, 0.8)

# Play area: Dufferin to Broadview, lake to Bloor / Davenport, plus Casa Loma hill, the Don valley up to the viaduct
# and the harbour. Strips that only the missions need: Dunn and Lake Shore ramps (west), Dupont and Christie, Avenue Rd
# and Poplar Plains, DVP and Bloor ramps. Must be drivable: (-4349, 1136) (-4222, 989) (1966, -2536) (2456, -2777)
# (-457, -3624) (-2485, -2960).
# After a change here rerun the building plan and units, ground plan, land cover and world graph before the full pack.
REGION = Polygon(
    [
        (-4090, 2040),
        (-4090, 1290),
        (-4460, 1290),
        (-4460, 820),
        (-4090, 820),
        (-4090, -2170),
        (-2620, -2170),
        (-2620, -3130),
        (-2010, -3130),
        (-2010, -3540),
        (-1010, -3540),
        (-1010, -3830),
        (-290, -3830),
        (-290, -2970),
        (330, -2900),
        (420, -2300),
        (1500, -2300),
        (1680, -2420),
        (1680, -2900),
        (2640, -2900),
        (2640, -2420),
        (2790, -2420),
        (2790, -300),
        (2840, 1040),
        (2800, 1760),
        (1900, 2040),
    ]
)
MAP = REGION.envelope.buffer(
    300, join_style='mitre'
)  # frame around every tile that touches the region: water is cut here
CORE = box(-1536, -1280, 1024, 1536)  # Spadina to Jarvis, Queens Quay to College, on tile borders
WINDOWS = {
    'mini': box(-256, 0, 256, 512),
    'core': CORE,
    'all': REGION,
    'spadina': box(-1536, -256, -1024, 256),
    'union': box(-512, 512, 256, 1280),
    'lakeshore': box(-768, 1024, 0, 1536),
}

# ---- street standards (metres). Toronto practice; docs/research/streetscape.md where available
LANE_W, TRACK_LANE_W, BIKE_W, PARK_W = 3.3, 3.2, 1.6, 2.2
CURB_H, CURB_W, CURB_BATTER = (
    0.15,
    0.16,
    0.025,
)  # exposed curb face, concrete curb top width, horizontal lean of the face
GUTTER_W, CROWN = 0.42, 0.02
POLE_TO_CURB = 0.5  # City street-light poles stand about half a metre behind the curb face
GAUGE = 1.495  # TTC track gauge

# road classes (u8 in the vertex 'extra' word and in net.npz)
CLS = [
    'motorway',
    'ramp',
    'primary',
    'secondary',
    'tertiary',
    'local',
    'lane',
    'service',
    'aisle',
    'pedestrian',
    'path',
]
C_MOTORWAY, C_RAMP, C_PRIMARY, C_SECONDARY, C_TERTIARY, C_LOCAL, C_LANE, C_SERVICE, C_AISLE, C_PED, C_PATH = range(11)

MATS = {m['name']: i for i, m in enumerate(json.load(open(os.path.join(ROOT, 'data/materials.json')))['materials'])}


def window(name):
    """'core', 'all', a named window, or 'x0,z0,x1,z1'."""
    return WINDOWS[name] if name in WINDOWS else box(*map(float, name.split(',')))


def tiles_of(area, region=REGION):
    """(ix, iz) of every tile that touches `area` inside the region."""
    x0, z0, x1, z1 = area.bounds
    out = []
    for ix in range(math.floor(x0 / TILE), math.ceil(x1 / TILE)):
        for iz in range(math.floor(z0 / TILE), math.ceil(z1 / TILE)):
            b = tile_box(ix, iz)
            if b.intersection(area).area > 1 and b.intersects(region):
                out.append((ix, iz))
    return out


def tile_box(ix, iz, m=0.0):
    return box(ix * TILE - m, iz * TILE - m, (ix + 1) * TILE + m, (iz + 1) * TILE + m)


def chance(p, salt=0):
    """Repeatable random numbers 0..1 for places p [n,2]: the same spot gets the same value in every build, whatever else is built with it."""
    q = np.round(np.atleast_2d(p) * 8).astype(np.int64)
    h = (q[:, 0] * 73856093 ^ q[:, 1] * 19349663 ^ (salt * 83492791 + 12345)) & 0xFFFFFFFF
    for k in (0x45D9F3B, 0x45D9F3B, 0x119DE1F3):
        h = ((h >> 16) ^ h) * k & 0xFFFFFFFF
    return ((h >> 16) ^ h) / 2**32


def osm(name):
    """One raw extract as a list of elements. roads.json carries its node positions separately, the others inline: ways() hides the difference."""
    return json.load(open(f'{RAW}/osm/{name}.json'))['elements']


@functools.lru_cache(None)
def ways(name):
    """[(id, tags, xz [N,2], node ids)] with every way in world space on the City frame. Shared, do not change the arrays."""
    els = osm(name)
    nodes = {e['id']: (e['lat'], e['lon']) for e in els if e['type'] == 'node'}
    out = []
    for e in els:
        if e['type'] != 'way':
            continue
        g = (
            [(p['lat'], p['lon']) for p in e['geometry']]
            if 'geometry' in e
            else [nodes[n] for n in e['nodes'] if n in nodes]
        )
        if len(g) < 2:
            continue
        out.append((e['id'], e.get('tags', {}), osm_xz(np.array(g)), e.get('nodes', [])))
    return out


def ways_in(name, zone=None):
    """The ways whose bounding box touches the box of zone."""
    if zone is None:
        return ways(name)
    x0, z0, x1, z1 = zone.bounds
    return [
        w
        for w in ways(name)
        if w[2][:, 0].max() > x0 and w[2][:, 0].min() < x1 and w[2][:, 1].max() > z0 and w[2][:, 1].min() < z1
    ]


def osm_xz(ll):
    x, z = ll2w(ll[:, 0], ll[:, 1])
    return np.c_[x + OSM_SHIFT[0], z + OSM_SHIFT[1]]


def poles():
    """City pole survey: x, z, ground elevation as y, kind (0 street light, 1 light + signal, 2 signal, 3 pedestrian light, 4 other). Cached."""
    f = f'{ROADS_DIR}/poles.npz'
    if not os.path.exists(f):
        K = {
            'Street Light Pole': 0,
            'Street Light and Traffic Signal Pole': 1,
            'Traffic Signal Pole': 2,
            'Pedestrian Light Pole': 3,
            'Miscellaneous Pole': 4,
        }
        R = []
        csv.field_size_limit(10**9)
        for r in csv.DictReader(open(f'{RAW}/city/poles.csv')):
            lo, la = json.loads(r['geometry'])['coordinates'][0]
            if (
                -79.47 < lo < -79.31
                and 43.60 < la < 43.705
                and r['SUBTYPE_DESC'] in K
                and r['ELEVATION'] not in ('None', '')
            ):
                R.append((la, lo, float(r['ELEVATION']), K[r['SUBTYPE_DESC']]))
        R = np.array(R)
        x, z = ll2w(R[:, 0], R[:, 1])
        np.savez_compressed(f, x=x, z=z, y=R[:, 2] - Y0, kind=R[:, 3].astype(np.uint8))
    d = np.load(f)
    return d['x'], d['z'], d['y'], d['kind']


def building_bases():
    """City massing: centre x, z, lowest point as y, plan bounding box (x0, z0, x1, z1) per building. Cached."""
    f = f'{ROADS_DIR}/bases.npy'
    if not os.path.exists(f):
        import glob

        out = []
        for p in sorted(glob.glob(f'{STAGE}/mp/*.npz')):
            m = np.load(p)
            v, fb = m['v'].astype(np.float64), m['fb']
            n = len(m['id'])
            o = np.repeat(fb, np.diff(m['fs']))
            lo = np.full((n, 3), 1e9)
            hi = np.full((n, 3), -1e9)
            np.minimum.at(lo, o, v)
            np.maximum.at(hi, o, v)
            out.append(
                np.c_[
                    (lo[:, 0] + hi[:, 0]) / 2,
                    (lo[:, 2] + hi[:, 2]) / 2,
                    lo[:, 1] - Y0,
                    lo[:, 0],
                    lo[:, 2],
                    hi[:, 0],
                    hi[:, 2],
                ]
            )
        np.save(f, np.concatenate(out))
    return np.load(f)
