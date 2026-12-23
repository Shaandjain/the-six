"""City massing ids of all buildings, and which buildings a hand-made landmark stands in for: flag landmark_replaced and data/landmark_buildings.json."""

import json
import numpy as np, shapely
from shapely import STRtree
from buildings_lib import FLAG, ROOT, WALL

LANDMARKS = {  # id: (name, OSM ways and relations)
    'cn_tower': ('CN Tower', [32742038, 237587646, 237587647, 931239825]),
    'rogers_centre': ('Rogers Centre', [7969701]),
    'city_hall': ('Toronto City Hall', [198500761, 542980]),
    'old_city_hall': ('Old City Hall', [3116]),
    'union_station': ('Union Station', [14744491]),
    'royal_york': ('Fairmont Royal York', [31728160]),
    'gooderham': ('Gooderham Building', [300884214]),
    'rom': ('Royal Ontario Museum', [4942687]),
    'ago': ('Art Gallery of Ontario', [141693334]),
    'ocad': ('Sharp Centre for Design', [27616814]),
    'casa_loma': ('Casa Loma', [198471666]),
    'st_lawrence_market': ('St Lawrence Market', [24626769]),
    'scotiabank_arena': ('Scotiabank Arena', [19882585]),
    'roundhouse': ('John Street Roundhouse', [24008403]),
    'princes_gates': ("Princes' Gates", [22952678]),
    'queens_park': ('Ontario Legislative Building', [15089986]),
    'roy_thomson_hall': ('Roy Thomson Hall', [141694015]),
    'four_seasons_centre': ('Four Seasons Centre', [6694663]),
    'td_centre': (
        'Toronto-Dominion Centre',
        [141693728, 141693739, 27767634, 27767631, 110166031, 141693951, 27767633],
    ),
    'first_canadian_place': ('First Canadian Place', [27767627]),
    'scotia_plaza': ('Scotia Plaza', [141694075, 366234303]),
    'brookfield_place': ('Brookfield Place', [34111206, 34111207, 340689683, 286525278]),
    'royal_bank_plaza': ('Royal Bank Plaza', [27767624, 27767625]),
    'commerce_court': ('Commerce Court', [27767628, 43417400, 111661581, 142739261]),
    'eaton_centre': ('Toronto Eaton Centre', [4321312]),
}

# how they look while their model is missing: class, era, wall hint
LOOK = dict(
    rogers_centre=('institutional_modern', 5, 'concrete'),
    city_hall=('institutional_modern', 4, 'concrete'),
    union_station=('institutional_stone', 2, 'limestone'),
    royal_york=('limestone_bank', 3, 'limestone'),
    rom=('institutional_stone', 2, 'sandstone'),
    td_centre=('black_steel', 4, 'dark_metal'),
    first_canadian_place=('precast_office', 5, 'granite'),
    scotia_plaza=('precast_office', 5, 'granite'),
    brookfield_place=('glass_office', 6, 'glass'),
    royal_bank_plaza=('glass_office', 5, 'glass'),
    eaton_centre=('modern_retail', 5, 'glass'),
    four_seasons_centre=('theatre', 7, 'dark_brick'),
    roy_thomson_hall=('theatre', 5, 'glass'),
    casa_loma=('institutional_stone', 2, 'sandstone'),
    cn_tower=('utility', 5, 'concrete'),
    old_city_hall=('institutional_stone', 1, 'sandstone'),
    gooderham=('warehouse', 1, 'red_brick'),
    ago=('institutional_modern', 7, 'metal_panel'),
    ocad=('institutional_modern', 7, 'metal_panel'),
    st_lawrence_market=('warehouse', 1, 'red_brick'),
    scotiabank_arena=('institutional_modern', 6, 'metal_panel'),
    roundhouse=('warehouse', 3, 'red_brick'),
    princes_gates=('institutional_stone', 3, 'limestone'),
    queens_park=('institutional_stone', 1, 'sandstone'),
)


def massing_ids(U, V):
    """u['cid'] = id of the City's 3D massing solid the building stands in (0 = none): the smallest solid with a roof face over a point inside the building."""
    P = shapely.point_on_surface([max(u['parts'], key=lambda p: p[0].area)[0] for u in U])
    i, f = STRtree(V.g).query(P, predicate='intersects')
    j = V.own[f]
    o = np.lexsort((-shapely.area(V.box[j]), i))
    for u in U:
        u['cid'] = u['tower']['id'] if u['src'] == 2 else 0
    for a, b in zip(i[o].tolist(), j[o].tolist()):
        if U[a]['src'] != 2 and U[a]['sub'] != 'Bridge':
            U[a]['cid'] = int(V.id[b])
    print('   massing ids', sum(u['cid'] > 0 for u in U), 'of', len(U))


def landmarks(U):
    """Flags the buildings of every landmark and writes the list. U must be in final order."""
    from buildings_plan import osm_buildings

    G, _, ids = osm_buildings()
    at = {k: i for i, k in enumerate(ids)}
    F = np.array([u['foot'] for u in U], dtype=object)
    tr = STRtree(F)
    out = []
    for key, (name, osm) in LANDMARKS.items():
        known = [k for k in osm if k in at]
        g = shapely.union_all([G[at[k]] for k in known]).buffer(1.0)
        i = tr.query(g, predicate='intersects')
        i = sorted(i[shapely.area(shapely.intersection(F[i], g)) > 0.5 * shapely.area(F[i])].tolist())
        x, z = shapely.get_coordinates(g.centroid)[0]
        main = max((shapely.area(F[k]), U[k]['cid']) for k in i if U[k]['cid'])[1] if any(U[k]['cid'] for k in i) else 0
        for k in i:
            U[k]['flags'] |= FLAG['landmark_replaced']
            U[k]['cid'] = U[k]['cid'] or main  # annexes that the massing does not have go with the main building
            if key in LOOK and U[k]['H'] > 6 and not U[k].get('pin'):
                U[k]['class'], U[k]['era'], w = LOOK[key]
                U[k]['wall'] = WALL[w]
        out.append(
            dict(
                id=key,
                name=name,
                pos=[round(float(x), 1), round(float(z), 1)],
                osm=known,
                massing=sorted({int(U[k]['cid']) for k in i} - {0}),
                buildings=i,
            )
        )
    json.dump(
        dict(
            about='Buildings that the hand-made landmarks replace. pos = centre x, z; osm = OpenStreetMap ids; massing = City of Toronto massing ids (cid in buildings.pack); buildings = global building indices of the current build. Written by tools/city/buildings.py classes.',
            landmarks=out,
        ),
        open(f'{ROOT}/data/landmark_buildings.json', 'w'),
        indent=1,
    )
    print(
        '   landmarks',
        len(out),
        'buildings',
        sum(len(e['buildings']) for e in out),
        'without any:',
        [e['id'] for e in out if not e['buildings']],
    )
