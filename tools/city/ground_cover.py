"""What lies beside the streets: sidewalks and boulevards up to the property line, yards, lots, plazas, parks, lanes, parking, medians, water.
Lot lines and building outlines are City of Toronto open data (.cache/raw/city/bld/{parcel,outline}.npz, fetched by buildings_fetch.py), the rest is OSM moved with its street.
cover(P) returns painted layers from bottom to top: [(index into KINDS, polygons)]; the mesh compiler gives every face the topmost one."""

import collections, math
import numpy as np, shapely
from scipy import ndimage
from scipy.spatial import cKDTree
import config as c
from config import *
from ground_water import CHANNEL
from net import at, cum, resample, tangents
from net_sections import tram_platforms

BAND = {
    'c1': (0.8, 'band_brick'),
    'c3': (1.2, 'band_brick'),
    'c15': (0.8, 'band'),
    'b7': (1.0, 'band_brick'),
    'g13': (1.0, 'band_granite'),
    'g24': (1.2, 'band_granite'),
    'gE': (1.4, 'band_granite'),
    'gM': (99.0, 'band_granite'),
    's1': (1.2, 'band_granite'),
    's3': (1.2, 'band'),
    's8': (1.8, 'band'),
    's9': (1.8, 'band_brick'),
    's10': (1.8, 'band'),
    's34': (1.2, 'band'),
    's40': (1.2, 'band'),
    's49': (1.2, 'band'),
    's66': (1.4, 'band'),
    'QQ': (2.4, 'band_granite'),
    'YV': (1.2, 'band_brick'),
}  # paver band behind the curb: width with the curb, kind
NONE = 255  # class byte of land that is no kind of road
WALK_W = 1.7  # Toronto residential sidewalk
RESERVE = 'Spadina Avenue'  # its streetcars run on patterned concrete, sunk between raised curbs


def city_polygons(name):
    d = np.load(f'{RAW}/city/bld/{name}.npz', allow_pickle=True)
    ring, feat = d['ring'], d['feat']
    g = shapely.polygons(
        shapely.linearrings(d['pts'][:, :2], indices=np.repeat(np.arange(len(ring) - 1), np.diff(ring)))
    )
    bad = ~shapely.is_valid(g)
    g[bad] = shapely.buffer(g[bad], 0)
    return g, d, np.repeat(np.arange(len(feat) - 1), np.diff(feat))


def _spread(q, n):
    (i, _), d = q
    o = np.full(n, 99.0)
    o[i] = d
    return o


def lots(P):
    """Property lots with a use: 0 house, 1 urban (paved around the building), 2 grounds (lawn around large buildings), 3 empty."""
    L, _, _ = city_polygons('parcel')
    B, d, f = city_polygons('outline')
    garage = d['SUBTYPE_DESC'][f] == 'Garage'
    Z = P['zone'] or REGION.buffer(60)
    shapely.prepare(Z)
    ok = (shapely.area(L) > 25) & shapely.intersects(L, Z)
    L = L[ok]
    A = shapely.area(L)
    T = shapely.STRtree(L)
    ok = shapely.intersects(B, Z)
    B, garage = B[ok], garage[ok]
    i, j = T.query(B, predicate='intersects')
    a = shapely.area(shapely.intersection(B[i], L[j]))
    k = a > np.minimum(6, shapely.area(B[i]) * 0.3)
    i, j, a = i[k], j[k], a[k]
    main = ~garage[i]
    cov = np.bincount(j[main], a[main], len(L)) / A
    big = np.zeros(len(L))
    np.maximum.at(big, j[main], shapely.area(B[i[main]]))
    to_curb = lambda g: _spread(
        P['curb'].tree.query_nearest(g, all_matches=False, return_distance=True, max_distance=60.0), len(g)
    )
    dl = to_curb(L)
    db = np.full(len(L), 99.0)
    np.minimum.at(db, j[main], to_curb(B[i[main]]))
    st = shapely.STRtree(np.array([s.line for s in P['streets']], dtype=object))
    near = st.nearest(shapely.centroid(L))
    cls = np.array([s.e.cls for s in P['streets']])[near]
    ctr = shapely.get_coordinates(shapely.centroid(L))
    setback = db - dl
    core = (ctr[:, 0] > -1330) & (ctr[:, 0] < 760) & (ctr[:, 1] > -1000) & (ctr[:, 1] < 1400)
    house = (
        (A < 900)
        & (cov < 0.8)
        & (cov > 0.08)
        & (big < 330)
        & ~((cls <= C_TERTIARY) & (setback < 1.2))
        & ~(core & (ctr[:, 0] > -900) & (ctr[:, 0] < 420))
    )
    empty = cov <= 0.08
    grounds = ~house & ~empty & (A > 1500) & (cov < 0.42) & ~core
    return L, np.where(house, 0, np.where(empty, 3, np.where(grounds, 2, 1))), A, B, garage


def sides(P, L, use):
    """Per street side: how far the lots are, where the traced sidewalk runs -> strips of sidewalk, boulevard and verge."""
    streets, warp = P['streets'], P['warp']
    T = shapely.STRtree(L)
    wk = [warp(resample(q, 3.0)) for _, t, q, _ in c.ways_in('roads', P['zone']) if t.get('footway') == 'sidewalk']
    WP, WD = np.concatenate(wk), np.concatenate([tangents(q) for q in wk])
    WT = cKDTree(WP)
    out = {k: [] for k in ('walk', 'verge', 'lawn', 'band', 'band_brick', 'band_granite')}
    info = []
    code = P['bands']
    for si, s in enumerate(streets):
        u = s.S
        p, n = s.frame(u)
        m = (u >= min(s.ta, s.L * 0.45)) & (u <= max(s.L - s.tb, s.L * 0.55))
        idx = np.flatnonzero(m) if m.any() else np.array([len(u) // 2])
        for sg in (-1, 1):
            if s.e.pair >= 0 and sg < 0:
                continue  # the median side of a divided street
            h = s.hs
            q0 = p + n * (sg * h)[:, None]
            ray = shapely.linestrings(np.stack([q0[idx], q0[idx] + n[idx] * sg * 14], 1))
            i, j = T.query(ray, predicate='intersects')
            Q = np.full(len(idx), np.nan)
            lot = np.full(len(idx), -1)
            if len(i):
                d = shapely.distance(shapely.points(q0[idx][i]), L[j])
                o = np.lexsort((d, i))
                i, j, d = i[o], j[o], d[o]
                f = np.r_[True, i[1:] != i[:-1]]
                Q[i[f]] = d[f]
                lot[i[f]] = j[f]
            C = np.full(len(idx), np.nan)
            nb = WT.query_ball_point(q0[idx] + n[idx] * sg * 4, 5.5)
            for k, l in enumerate(nb):
                if l:
                    l = np.array(l)
                    r = WP[l] - q0[idx[k]]
                    la = r @ n[idx[k]] * sg
                    g = (
                        (np.abs(r @ np.array([n[idx[k], 1], -n[idx[k], 0]])) < 2.2)
                        & (np.abs(WD[l] @ n[idx[k]]) < 0.35)
                        & (la > -0.8)
                    )
                    C[k] = la[g].min() if g.any() else np.nan
            has = np.isfinite(C).mean()
            U = np.where(lot >= 0, use[lot], -1)
            paved = np.isin(U, (1, 3)).mean() > 0.5 if (U >= 0).any() else s.e.cls <= C_TERTIARY and has > 0.4
            cm = np.nanmedian(C) if has > 0.25 else None
            if cm is None and not (s.e.cls == C_LOCAL and (U >= 0).mean() > 0.4):
                info.append((si, sg, 0.0, 0.0, 'none'))
                continue

            def fill(v, d):  # gaps take their neighbours, single outliers go, bends stay smooth
                g = np.isfinite(v)
                if not g.any():
                    return np.full(len(u), d)
                w = np.interp(np.arange(len(v)), np.flatnonzero(g), v[g])
                w = (
                    ndimage.gaussian_filter1d(ndimage.median_filter(w, 7, mode='nearest'), 1.6, mode='nearest')
                    if len(w) > 6
                    else np.full(len(w), np.median(w))
                )
                return np.interp(np.arange(len(u)), idx, w)

            back = np.clip(
                fill(Q, np.nan if cm is None else cm + 1.4)
                if np.isfinite(Q).mean() > 0.3
                else np.full(len(u), (cm or 0.85) + 1.3),
                0.6,
                13.0,
            )
            f = lambda x: lambda a: np.interp(a, u, x)
            lo, hi = lambda a, x=h: np.interp(a, u, x), None

            def strip(kind, a, b):  # between offsets a < b from the curb
                if np.max(b - a) > 0.25:
                    r = s.band(0, s.L, f(sg * (h + a)), f(sg * (h + np.maximum(b, a + 0.02))))
                    out[kind].append(r)

            if paved:
                w = np.clip(back, 1.7, 8.5) if np.isfinite(Q).mean() > 0.3 else np.full(len(u), 2 * (cm or 1.7))
                w = np.maximum(w, 1.7)
                strip('walk', np.zeros(len(u)), w + 0.3)
                if s.id in code and np.median(w) > 2.1:
                    b, kind = BAND[code[s.id]]
                    strip(kind, np.zeros(len(u)), np.minimum(b, w * 0.45) if b < 9 else w + 0.3)
                info.append((si, sg, 0.0, float(np.median(w)), 'paved'))
            else:
                b = 0.0 if cm is None or cm < 1.55 else min(cm - WALK_W / 2, 5.0)
                a0 = np.full(len(u), b)
                w = min(WALK_W, 2 * cm) if cm and cm > 0.8 and b == 0 else WALK_W
                w = max(w, 1.4)
                if b:
                    strip('lawn', np.zeros(len(u)), a0)
                strip('walk', a0, a0 + w)
                strip('verge', a0 + w, np.maximum(back + 0.3, a0 + w))
                info.append((si, sg, b, b + w, 'yard'))
    return out, info


# ------------------------------------------------------------------------------------------------ painted layers
SLABF, COVER, FRAME = 2, 16, 64  # flag bits of the ground vertex: track slab, under a deck, street-frame uv
KINDS = [  # name, material, class byte, flags. The index is the type of a region in the mesh compiler
    ('grass', 'grass', NONE, 0),
    ('soil', 'soil', NONE, 0),
    ('sand', 'sand', NONE, 0),
    ('gravel', 'gravel', NONE, 0),
    ('wood', 'wood', C_PED, 0),
    ('paver', 'paver', C_PED, 0),
    ('cobble', 'cobble', C_PED, 0),
    ('concrete', 'concrete', C_PED, 0),
    ('plaza', 'sidewalk', C_PED, 0),
    ('lot', 'asphalt', C_AISLE, 0),
    ('drive', 'asphalt', C_SERVICE, 0),
    ('lane', 'asphalt', C_LANE, 0),
    ('lane_concrete', 'concrete_rough', C_LANE, 0),
    ('path', 'asphalt', C_PATH, 0),
    ('walk', 'sidewalk', C_PED, 0),
    ('band', 'paver', C_PED, 0),
    ('band_brick', 'brick_dark', C_PED, 0),
    ('band_granite', 'granite', C_PED, 0),
    ('stage', 'concrete', C_PED, 0),
    ('ribbed', 'metal_dark', C_PED, 0),
    ('slab', 'concrete_road', C_PED, SLABF),
    ('reserve', 'cobble', C_PED, SLABF),
    ('ballast', 'ballast', NONE, 0),
    ('rubber', 'rubber', NONE, 0),
]
LAND = len(
    KINDS
)  # below are the kinds that only the mesh compiler lays: pavement, curb, water, and what goes with decks
KINDS += [
    ('road', 'asphalt', C_LOCAL, 0),
    ('curb', 'curb', C_PED, 0),
    ('water', 'sand', NONE, 0),
    ('under', 'gravel', NONE, COVER),
    ('bar', 'gardiner_concrete', NONE, 0),
    ('par', 'concrete', NONE, 0),
    ('bed', 'ballast', NONE, 0),
]
K = {k[0]: i for i, k in enumerate(KINDS)}


PAVED = {
    'asphalt': 'asphalt',
    'concrete': 'lane_concrete',
    'concrete:plates': 'lane_concrete',
    'concrete:lanes': 'lane_concrete',
    'paving_stones': 'paver',
    'sett': 'cobble',
    'cobblestone': 'cobble',
    'brick': 'cobble',
    'gravel': 'gravel',
    'fine_gravel': 'gravel',
    'compacted': 'gravel',
    'unpaved': 'gravel',
    'dirt': 'gravel',
    'ground': 'gravel',
}  # surface of lanes and drives where it is mapped


def areas(name, warp=None):
    """Closed ways and multipolygon relations of an extract as (tags, polygon)."""
    out = []
    E = c.osm(name)
    f = lambda g: (lambda q: warp(q) if warp else q)(c.osm_xz(np.array([(p['lat'], p['lon']) for p in g])))
    for e in E:
        t = e.get('tags', {})
        if e['type'] == 'way' and 'geometry' in e and len(e['geometry']) > 3 and e['geometry'][0] == e['geometry'][-1]:
            out.append((t, shapely.Polygon(f(e['geometry']))))
        elif e['type'] == 'relation' and t.get('type') in ('multipolygon', 'boundary', None):
            m = {
                r: [
                    shapely.LineString(c.osm_xz(np.array([(p['lat'], p['lon']) for p in x['geometry']])))
                    for x in e['members']
                    if len(x.get('geometry') or ()) > 1 and (x.get('role') or 'outer') == r
                ]
                for r in ('outer', 'inner')
            }
            if not m['outer']:
                continue
            poly = lambda L: (
                shapely.union_all(shapely.get_parts(shapely.polygonize([shapely.unary_union(L)])))
                if L
                else shapely.Polygon()
            )
            out.append((t, shapely.difference(poly(m['outer']), poly(m['inner']))))
    g = np.array([p for _, p in out], dtype=object)
    bad = ~shapely.is_valid(g)
    g[bad] = shapely.buffer(g[bad], 0)
    return [t for t, _ in out], g


def land_kind(t):
    """OSM tags of an area -> kind, or None when it says nothing about the ground."""
    s = t.get('surface', '')
    lu, le, na = t.get('landuse'), t.get('leisure'), t.get('natural')
    if t.get('amenity') == 'parking' and t.get('parking', 'surface') not in ('surface', 'street_side', 'lane'):
        return None
    if (
        t.get('building')
        or t.get('building:part')
        or t.get('indoor')
        or t.get('level', '0') not in ('0', '')
        or t.get('location') == 'underground'
    ):
        return None
    by = {
        'grass': 'grass',
        'artificial_turf': 'grass',
        'sand': 'sand',
        'gravel': 'gravel',
        'fine_gravel': 'gravel',
        'compacted': 'gravel',
        'woodchips': 'soil',
        'dirt': 'soil',
        'wood': 'wood',
        'asphalt': 'lot',
        'concrete': 'concrete',
        'paving_stones': 'paver',
        'sett': 'cobble',
        'cobblestone': 'cobble',
        'tartan': 'rubber',
        'rubber': 'rubber',
        'clay': 'sand',
        'paved': 'plaza',
        'concrete:plates': 'plaza',
    }.get(s)
    if le == 'pitch':
        return by or {
            'tennis': 'lot',
            'basketball': 'lot',
            'ice_hockey': 'lot',
            'skateboard': 'concrete',
            'beachvolleyball': 'sand',
            'volleyball': 'sand',
        }.get(t.get('sport', ''), 'grass')
    if le == 'playground':
        return by or 'soil'
    if le == 'track':
        return by or 'rubber'
    if (
        le in ('park', 'garden', 'dog_park', 'golf_course', 'nature_reserve')
        or lu in ('grass', 'meadow', 'village_green', 'recreation_ground', 'cemetery', 'allotments', 'greenfield')
        or na in ('grassland', 'scrub', 'wood', 'heath', 'wetland', 'shrubbery')
    ):
        return by or ('soil' if le == 'dog_park' else 'grass')
    if lu == 'flowerbed':
        return 'soil'
    if na in ('beach', 'sand', 'shingle'):
        return 'sand'
    if t.get('amenity') == 'parking':
        return by if by in ('gravel', 'paver', 'concrete') else 'lot'
    if t.get('highway') in ('pedestrian', 'footway') or t.get('place') == 'square' or le == 'outdoor_seating':
        return by if by and by != 'lot' else 'paver'
    if lu in ('construction', 'brownfield'):
        return 'gravel'
    if t.get('man_made') == 'pier':
        return by or 'wood'
    if t.get('man_made') == 'planter':
        return 'soil'
    if t.get('railway') == 'platform':
        return 'concrete'
    return None


def water(P):
    """Open water as (polygon, kind): 0 lake, 1 harbour and slips, 2 river, 3 pool."""
    tags, g = areas('land')
    out = []
    shapely.prepare(MAP)
    for t, p in zip(tags, g):
        if (
            t.get('natural') != 'water'
            and t.get('leisure') not in ('swimming_pool',)
            and t.get('amenity') != 'fountain'
        ):
            continue
        if (
            t.get('building')
            or t.get('indoor')
            or t.get('location') in ('roof', 'indoor', 'underground')
            or t.get('covered') == 'yes'
            or t.get('level', '0') not in ('0', '')
        ):
            continue
        p = shapely.intersection(p, MAP)
        if p.is_empty or p.area < 6:
            continue
        w, nm = t.get('water', ''), t.get('name', '')
        out.append(
            (
                p,
                0
                if nm == 'Lake Ontario'
                else 1
                if 'Slip' in nm or nm in ('Ship Channel', 'Police Basin') or w == 'canal'
                else 2
                if w == 'river'
                else 3,
            )
        )
    river = shapely.union_all([p for p, k in out if k == 2])
    arc = lambda g, d: shapely.buffer(g, d, quad_segs=4)
    wild = shapely.box(
        MAP.bounds[0], MAP.bounds[1], MAP.bounds[2], CHANNEL
    )  # the traced bends of the Don become round where it runs between natural banks
    river = shapely.union(
        shapely.intersection(shapely.simplify(arc(arc(arc(river, 7.0), -9.5), 2.5), 0.1), wild),
        shapely.difference(river, wild),
    )
    return [q for q in out if q[1] != 2] + [(g, 2) for g in shapely.get_parts(river) if g.area > 6]


def cover(P):
    """The whole region as painted layers, bottom first: a list of (kind index, polygons). Later layers win."""
    t = P
    L, use, A, B, garage = lots(P)
    strips, info = sides(P, L, use)
    warp = P['warp']
    S = P['S']
    u = c.chance(shapely.get_coordinates(shapely.centroid(L)), 1)
    out = []
    add = lambda k, g: out.append((K[k], np.asarray(g, dtype=object))) if len(g) else None
    solid = lambda rings: np.array(
        [q if q.is_valid else shapely.buffer(q, 0) for q in map(shapely.Polygon, rings)], dtype=object
    )
    ctr = shapely.get_coordinates(shapely.centroid(L))
    core = (ctr[:, 0] > -1330) & (ctr[:, 0] < 760) & (ctr[:, 1] > -1000) & (ctr[:, 1] < 1400)
    small = A < 700
    house, urban, grounds, empty = (use == i for i in range(4))
    # lots
    add('grass', L[(house & (u < 0.74)) | grounds | (empty & ~core)])
    add('soil', L[house & (u >= 0.74) & (u < 0.84)])
    add('paver', L[(house & (u >= 0.84) & (u < 0.93)) | (urban & ~small & (u < 0.4))])
    add('concrete', L[(house & (u >= 0.93)) | (urban & small & (u < 0.45))])
    add('lot', L[(urban & small & (u >= 0.45)) | (empty & core)])
    add('plaza', L[urban & ~small & (u >= 0.4)])
    # mapped land, large areas first so that a lawn inside a park or a court inside a school yard stays on top
    tags, g = areas('land', warp)
    kinds = [land_kind(x) for x in tags]
    ok = np.array([k is not None for k in kinds]) & shapely.intersects(g, P['zone'] or REGION.buffer(200))
    idx = np.flatnonzero(ok)
    idx = idx[np.argsort(-shapely.area(g[idx]))]
    big = shapely.area(g) > 20000
    for band in (True, False):
        for k in dict.fromkeys(kinds[i] for i in idx if big[i] == band):
            add(k, g[[i for i in idx if kinds[i] == k and big[i] == band]])
    # footpaths and squares
    W = collections.defaultdict(list)
    for _, x, q, nd in c.ways_in('roads', P['zone']):
        h = x.get('highway')
        if (
            h not in ('footway', 'path', 'steps', 'pedestrian', 'cycleway', 'track')
            or x.get('footway') in ('sidewalk', 'crossing', 'traffic_island')
            or x.get('tunnel')
            or x.get('indoor') == 'yes'
            or x.get('covered') == 'yes'
            or x.get('bridge', 'no') != 'no'
            or x.get('level', '0') != '0'
            or x.get('layer', '0') != '0'
        ):
            continue
        k = {
            'concrete': 'plaza',
            'concrete:plates': 'plaza',
            'paved': 'plaza',
            'paving_stones': 'paver',
            'sett': 'cobble',
            'asphalt': 'path',
            'dirt': 'soil',
            'ground': 'soil',
            'earth': 'soil',
            'wood': 'wood',
            'gravel': 'gravel',
            'fine_gravel': 'gravel',
            'compacted': 'gravel',
            'woodchips': 'soil',
        }.get(x.get('surface', ''), 'path' if h in ('cycleway', 'path') else 'plaza')
        if x.get('area') == 'yes':
            W['paver' if k in ('path',) else k].append(shapely.buffer(shapely.Polygon(warp(q)), 0)) if len(
                q
            ) > 3 else None
        elif h != 'pedestrian' and h != 'cycleway':
            W[k].append(
                shapely.buffer(
                    shapely.LineString(rounded(warp(q))),
                    min(float(''.join(ch for ch in x.get('width', '2.2') if ch in '0123456789.') or 2.2), 6) / 2,
                    cap_style='square',
                    join_style='mitre',
                    mitre_limit=2,
                )
            )
    for k, v in W.items():
        add(k, v)
    # front walks: a strip of concrete from the sidewalk to the porch of every house
    T = shapely.STRtree(L[house])
    hb = np.flatnonzero(~garage & (shapely.area(B) > 25))
    i, j = T.query(shapely.centroid(B[hb]), predicate='within')
    b = B[hb[i]]
    lot = L[house][j]
    ln = shapely.get_coordinates(shapely.shortest_line(b, _near_curb(P, b))).reshape(-1, 2, 2)
    d = ln[:, 1] - ln[:, 0]
    D = np.hypot(*d.T)
    ok = (D > 1.5) & (D < 16)
    d, ln, b, lot = d[ok] / D[ok, None], ln[ok], b[ok], lot[ok]
    m = np.c_[-d[:, 1], d[:, 0]]
    cen = shapely.get_coordinates(shapely.centroid(b))
    wide = np.sqrt(shapely.area(b)) * 0.5
    off = ((cen - ln[:, 0]) * m).sum(1) + np.where(c.chance(cen, 2) < 0.5, -1, 1) * (0.8 + 0.8 * c.chance(cen, 3))
    a = ln[:, 0] + m * off[:, None]
    add(
        'plaza',
        shapely.intersection(
            shapely.buffer(
                shapely.linestrings(np.stack([a - d * 1.5, a + d * (D[ok, None] - 0.3)], 1)), 0.55, cap_style='flat'
            ),
            shapely.buffer(lot, 4.0),
        ),
    )
    # lanes run from lot line to lot line, drives keep their width
    TL = shapely.STRtree(L)
    E = P['edges']
    lane = [e for e in E if e.cls == C_LANE and not e.layer > 0]
    g = shapely.buffer(np.array([shapely.LineString(e.xz) for e in lane], dtype=object), 4.2, cap_style='flat')
    i, j = TL.query(g, predicate='intersects')
    cutters = collections.defaultdict(list)
    for a_, b_ in zip(i, j):
        cutters[a_].append(L[b_])
    thin = shapely.buffer(np.array([shapely.LineString(e.xz) for e in lane], dtype=object), 1.7, cap_style='flat')
    g = np.array(
        [
            shapely.union(shapely.difference(p, shapely.union_all(cutters[q])) if q in cutters else p, thin[q])
            for q, p in enumerate(g)
        ],
        dtype=object,
    )
    drive = [e for e in E if e.cls in (C_SERVICE, C_AISLE) and not e.layer > 0]
    for es, shape, plain in (
        (
            drive,
            shapely.buffer(
                np.array([shapely.LineString(e.xz) for e in drive], dtype=object),
                np.array([e.width / 2 for e in drive]),
                cap_style='flat',
                join_style='mitre',
                mitre_limit=2.0,
            ),
            'drive',
        ),
        (lane, g, 'lane'),
    ):
        kind = np.array(
            [
                PAVED.get(e.sections[0]['surface'])
                or (plain if plain == 'drive' or hash_name(e) % 100 >= 42 else 'lane_concrete')
                for e in es
            ],
            dtype=object,
        )
        for k in dict.fromkeys([plain, *kind]):
            add('drive' if k == 'asphalt' and plain == 'drive' else 'lane' if k == 'asphalt' else k, shape[kind == k])
    ped = [e for e in E if e.cls == C_PED and not e.layer]
    add(
        'paver',
        shapely.buffer(np.array([shapely.LineString(e.xz) for e in ped], dtype=object), 3.4, cap_style='square'),
    )
    trail = [e for e in E if e.cls == C_PATH and not e.layer]
    add(
        'path',
        shapely.buffer(
            np.array([shapely.LineString(mellow(e.xz)) for e in trail], dtype=object),
            np.array([max(e.width, 3.0) / 2 for e in trail]),
            cap_style='round',
            quad_segs=4,
        ),
    )
    # islands and medians: narrow holes of the pavement without lots
    hole = np.array([shapely.Polygon(x) for p in shapely.get_parts(S) for x in p.interiors], dtype=object)
    hole = hole[(shapely.area(hole) < 30000)]
    hole = hole[shapely.is_empty(shapely.buffer(hole, -9.0))]
    i, j = TL.query(hole, predicate='intersects')
    inside = np.bincount(i, shapely.area(shapely.intersection(hole[i], L[j])), len(hole)) / shapely.area(hole)
    hole = hole[inside < 0.15]
    slim = shapely.is_empty(shapely.buffer(hole, -1.3))
    rails = shapely.area(shapely.intersection(hole, P['slab'])) > 0.3 * shapely.area(hole)
    sunk = (
        rails
        & (
            np.array([s.e.name for s in P['streets']])[
                shapely.STRtree([s.line for s in P['streets']]).nearest(shapely.centroid(hole))
            ]
            == RESERVE
        )
        if len(hole)
        else rails
    )
    add('grass', hole[~slim & ~rails])
    add('walk', hole[slim & ~rails])
    add('slab', hole[rails & ~sunk])
    # street sides on top
    for k, v in (
        ('grass', 'verge'),
        ('grass', 'lawn'),
        ('walk', 'walk'),
        *((k, k) for k in ('band', 'band_brick', 'band_granite')),
    ):
        add(k, solid(strips[v]))
    add('walk', shapely.buffer(P['fillets'], 2.3, quad_segs=4))
    add('slab', shapely.get_parts(P['slab']))
    add('reserve', hole[sunk])
    # streetcar platforms: the modular decks of King Street, concrete elsewhere, and those that lie beside no street
    king = np.array([P['streets'][q[0]].e.name.startswith('King Street') for q in P['platforms']], bool)
    add('stage', P['raised'][~king])
    add('ribbed', P['raised'][king])
    loose = [shapely.Polygon(warp(q)) for q in tram_platforms()]
    add(
        'stage',
        np.array(
            [
                p
                for p in loose
                if p.is_valid
                and p.intersects(P['zone'] or REGION)
                and not shapely.dwithin(P['raised'], shapely.centroid(p), 2.0).any()
            ],
            dtype=object,
        ),
    )
    P['sides'] = info
    return out


def mellow(q):
    """A trail with a station every few metres, its traced corners eased into bends."""
    k = np.minimum(np.arange(len(q)), np.arange(len(q))[::-1])[:, None]
    w = np.minimum(k / 3, 1)
    return q * (1 - w) + ndimage.gaussian_filter1d(q, 1.7, axis=0, mode='nearest') * w


def rounded(q, r=2.4):
    """A traced footpath with short arcs for corners, which start at most r metres before the corner."""
    q = q[np.r_[True, np.hypot(*np.diff(q, axis=0).T) > 0.05]]
    for r in (r, r * 0.4):
        if len(q) < 3:
            break
        d = np.diff(q, axis=0)
        L = np.hypot(*d.T)
        t = d / L[:, None]
        k = np.minimum(r, L * 0.4)[:, None]
        q = np.r_[q[:1], np.stack([q[1:-1] - t[:-1] * k[:-1], q[1:-1] + t[1:] * k[1:]], 1).reshape(-1, 2), q[-1:]]
    return q if len(q) > 1 else np.r_[q, q + 0.1]


def _near_curb(P, g):
    """For each geometry the curb segment nearest to it."""
    i, j = P['curb'].tree.query_nearest(g, all_matches=False)
    o = np.zeros(len(g), int)
    o[i] = j
    return P['curb'].seg[o]


def hash_name(e):
    return sum(ord(ch) * (i + 7) for i, ch in enumerate(e.name)) + (0 if e.name else e.id * 37)
