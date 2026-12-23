"""Class, era, wall hint, shops and "built together" groups of every building.
Evidence comes first: pinned buildings, heritage register, OSM tags, condominium parcels, modelled balconies. What is left open is drawn from the mix of its part of town (buildings_mix.py),
weighted by height, plan, width, year and the roof the City measured. Houses and shops of one row that share height, width and roof were built together and draw together.
  units.pkl -> plan.pkl"""

import glob, os, re
from collections import Counter, defaultdict
import numpy as np, shapely
from shapely import STRtree
import buildings_lib as lib, config as c
from buildings_lib import CLS, FLAG, WALL, Clock
from buildings_landmarks import landmarks
from buildings_mix import AREAS, FAMILY, PINS, area, shopping
from buildings_streets import Sections, dress, report as streets

SHOPS = dict(
    restaurant='restaurant',
    fast_food='cafe',
    cafe='cafe',
    ice_cream='cafe',
    bar='bar',
    pub='bar',
    nightclub='entertainment',
    cinema='entertainment',
    theatre='entertainment',
    bank='bank',
    bureau_de_change='bank',
    pharmacy='pharmacy',
    clinic='service',
    dentist='service',
    doctors='service',
    veterinary='service',
    arts_centre='gallery',
    post_office='service',
)
KINDS = dict(
    convenience='grocer',
    supermarket='grocer',
    greengrocer='grocer',
    butcher='grocer',
    seafood='grocer',
    deli='grocer',
    bakery='cafe',
    pastry='cafe',
    coffee='cafe',
    tea='cafe',
    confectionery='cafe',
    alcohol='grocer',
    cannabis='shop',
    chemist='pharmacy',
    cosmetics='shop',
    hairdresser='service',
    beauty='service',
    laundry='service',
    dry_cleaning='service',
    tattoo='service',
    tailor='service',
    massage='service',
    optician='service',
    copyshop='service',
    travel_agency='service',
    shoe_repair='service',
    estate_agent='service',
    art='gallery',
    books='gallery',
    antiques='gallery',
    furniture='gallery',
    music='gallery',
    frame='gallery',
    interior_decoration='gallery',
    vacant='vacant',
)


def shop_kind(t):
    """OSM tags of a business -> storefront name, or None when it is not one."""
    if t.get('shop') and t['shop'] not in ('no', 'mall'):
        return KINDS.get(t['shop'], 'shop')
    if t.get('amenity') in SHOPS:
        return SHOPS[t['amenity']]
    if t.get('leisure') in ('fitness_centre', 'escape_game', 'dance'):
        return 'entertainment'
    if t.get('tourism') == 'gallery':
        return 'gallery'
    return None


LARGE = dict(
    supermarket=3,
    department_store=5,
    bank=2,
    furniture=2,
    cinema=3,
    theatre=3,
    fitness_centre=2,
    nightclub=2,
    car=3,
    doityourself=3,
    hardware=2,
    chemist=2,
)


def businesses():
    """Named shops, restaurants, bars and banks: x, z, name, kind, width in ordinary shops."""
    out = []
    for e in c.osm('nodes'):
        t = e.get('tags', {})
        k = shop_kind(t) if e['type'] == 'node' else None
        n = t.get('name')
        if n and k == 'service' and re.match(r'Drs?\.? ', n):  # no doctor finds their own name on a sign
            n = 'Dental Office' if 'dent' in (n + t.get('amenity', '')).lower() else 'Medical Clinic'
        if (
            k
            and n
            and len(n) < 40
            and all(ord(ch) < 0x250 or ch in '’‘–' for ch in n)
            and str(t.get('level', '0')).split(';')[0] in ('0', '1', '0.5', 'G', '-0.5')
        ):
            x, z = c.osm_xz(np.array([[e['lat'], e['lon']]]))[0]
            out.append((x, z, n, k, LARGE.get(t.get('shop') or t.get('amenity') or t.get('leisure'), 1)))
    return out


def rows(U, F):
    """Attached neighbours left and right, lines of attached houses, position in the line."""
    A = shapely.area(F)
    i, j = STRtree(F).query(F, predicate='dwithin', distance=0.25)
    m = i < j
    i, j = i[m], j[m]
    sh = shapely.intersection(shapely.buffer(F[i], 0.25), F[j])
    l = shapely.area(sh) / 0.25
    cen = shapely.get_coordinates(shapely.centroid(sh))
    par = np.arange(len(U))
    small = np.array(
        [u['src'] != 2 and u['sub'] == 'Building Outline' and max(h for _, h in u['parts']) < 18 for u in U]
    ) & (A < 700)

    def root(x):
        while par[x] != x:
            par[x] = par[par[x]]
            x = par[x]
        return x

    for u in U:
        u['attached'] = 0
    for a, b, w, p in zip(i.tolist(), j.tolist(), l.tolist(), cen):
        if w < 2.5:
            continue
        side = []
        for q in (a, b):
            u = U[q]
            n = u['front']
            e = np.array([n[1], -n[0]])
            r = p - u['c']
            s, d = r @ e, r @ n
            side.append(0 if abs(s) < 1.2 or abs(d) > 2.2 * abs(s) + 3 else 1 if s < 0 else 2)
            u['attached'] |= side[-1]
        if small[a] and small[b] and side[0] and side[1] and U[a]['front'] @ U[b]['front'] > 0.9:
            par[root(a)] = root(b)
    g = defaultdict(list)
    for q in range(len(U)):
        g[root(q)].append(q)
    for r, m in g.items():
        n = U[m[0]]['front']
        e = np.array([n[1], -n[0]])
        m.sort(key=lambda q: U[q]['c'] @ e)
        for k, q in enumerate(m):
            U[q].update(row=r, unit=k, count=len(m))
    return g


# ---- evidence
rnd = lambda a, k: float(np.modf(np.sin((a % 100003) * 12.9898 + k * 78.233) * 43758.5453)[0] % 1)


def year_of(t):
    m = re.search(r'1[789]\d\d|20[012]\d', t.get('start_date', ''))
    return int(m.group()) if m else None


RGB = dict(
    red=(150, 60, 50),
    brown=(110, 75, 60),
    yellow=(200, 175, 120),
    beige=(205, 185, 150),
    white=(235, 235, 230),
    grey=(130, 130, 130),
    gray=(130, 130, 130),
    black=(40, 40, 40),
    maroon=(110, 40, 40),
    tan=(200, 175, 130),
)


def materials(t):
    """Wall hint from OSM tags."""
    m, col = (
        (t.get('building:material') or t.get('building:facade:material') or '').lower(),
        (t.get('building:colour') or '').lower(),
    )
    if m in ('brick', 'bricks'):
        rgb = [int(col[k : k + 2], 16) for k in (1, 3, 5)] if re.fullmatch('#[0-9a-f]{6}', col) else RGB.get(col)
        if not rgb:
            return 'red_brick'
        r, g, b = rgb
        return (
            'painted_brick'
            if min(rgb) > 200 or (max(rgb) - min(rgb) < 18 and max(rgb) > 150)
            else 'dark_brick'
            if max(rgb) < 100
            else 'buff_brick'
            if r > 150 and g > 0.74 * r
            else 'red_brick'
        )
    return dict(
        glass='glass',
        stone='limestone',
        limestone='limestone',
        sandstone='sandstone',
        granite='granite',
        marble='granite',
        concrete='concrete',
        cement_block='concrete',
        metal='metal_panel',
        steel='dark_metal',
        plaster='stucco',
        stucco='stucco',
        wood='siding',
        vinyl='siding',
        siding='siding',
        timber_framing='siding',
        copper='copper',
        tile='terracotta',
        terracotta='terracotta',
    ).get(m)


GARAGE, HOUSE_TAG = (
    ('garage', 'garages', 'carport', 'shed', 'hut'),
    ('house', 'detached', 'semidetached_house', 'terrace', 'bungalow'),
)
REGISTER = [
    ('church', r'church|synagogue|cathedral|chapel|place of worship'),
    ('theatre', r'theatre|cinema'),
    ('F06', r'warehouse|factory|foundry|brewery|distillery|loft\b'),
    ('F11', r'\bbank\b|office building|head office'),
    ('school', r'school'),
    ('F19', r'apartment'),
    ('mansard_row', r'mansard|second empire'),
    ('bay_gable', r'bay.{0,3}(and|n).{0,3}gable'),
    ('annex_house', r'annex|richardsonian|romanesque|queen anne'),
    ('foursquare', r'edwardian|foursquare|arts and crafts'),
    ('F07', r'main street commercial|commercial (row|block|building)|store|shop|tavern'),
    ('F21', r'ontario house|cottage'),
    ('row', r'terrace|row ?hous|town ?hous'),
    ('home', r'semi|detached|house\b|residence|dwelling|villa'),
]


def plausible(u, H):
    """Is this the building the register describes? No, when houses, shops or warehouses are meant and this one is a tower, or when nothing of that year is that high: then a tower has swallowed an old front."""
    y, s = u.get('year'), (u.get('heritage') or ('', ''))[1].lower()
    if (
        H > 40
        and (u['condo'] or u['bal'] > 250)
        or H > 30
        and re.search(r'hous|dwell|residen|semi|villa|cottage|store|shop|\brow\b|tavern|stable|warehouse|factory', s)
    ):
        return False
    return not y or H < (
        35 if y < 1890 else 48 if y < 1905 else 100 if y < 1926 else 150 if y < 1935 else 110 if y < 1950 else 1e3
    )


def text_says(u, H, year):
    """Reading of the heritage register: a class, a family, or None."""
    s = re.sub(r'church (st\b|street|and well|well)', '', (u.get('heritage') or ('', ''))[1].lower())
    k = next((k for k, p in REGISTER if re.search(p, s)), None)
    if (
        k == 'church'
        and (
            u['foot'].area < 150
            or H > 45
            or u['tags'].get('building') in ('apartments', 'house', 'commercial', 'office', 'retail', 'residential')
        )
        or k == 'theatre'
        and H < 7
    ):
        return None
    if k == 'school':
        return 'F10' if year and year < 1940 and u['foot'].area > 900 else 'school'
    if k == 'F11' and (H < 6 or year and year > 1945) or k == 'F07' and H > 17:
        return None
    if k == 'F19' and H > 20:
        return 'F05' if year and year > 1945 else 'F19'
    if k == 'row':
        return 'F21' if H < 7 else 'F08' if not year or year < 1912 else None
    if k == 'home':
        return 'F09' if year and year >= 1900 else 'F08' if year or H > 7.4 else 'F21'
    return k


def tags_say(u, H, A, old, main):
    """(class or family, or None; families the tags leave open, or None)"""
    t, n = u['tags'], u['name'].lower()
    b, am = t.get('building', ''), t.get('amenity', '')
    some = lambda *f: (None, set(f))
    if u['src'] == 2 and A < 70 and H < 9 and not main:
        return 'utility', None
    if (
        (u['sub'] != 'Building Outline' or b in GARAGE)
        and A < 260
        and H < 8
        or not main
        and b not in HOUSE_TAG
        and (A < 45 and H < 4.7 or A < 60 and H < 13 and not u['num'])
    ):
        return 'F20', None
    if (
        (
            b in ('church', 'cathedral', 'chapel', 'synagogue', 'temple')
            or am == 'place_of_worship'
            and b != 'mosque'
            or re.search(r'\b(church|synagogue|cathedral)\b', n)
            and not re.search(r'school|centre|street|\bst\b|condo', n)
        )
        and b not in ('apartments', 'residential', 'office')
        and A > 150
        and H < 40
    ):
        return 'church', None
    if b == 'hospital' or am == 'hospital' or 'hospital' in n:
        return 'F17', None
    if (b in ('school', 'kindergarten') or am == 'school' or re.search(r'\bschool\b', n)) and H < 40:
        return 'F10' if old and A > 1200 else 'school', None
    if (
        b == 'hotel'
        or t.get('tourism') == 'hotel'
        or t.get('tourism') == 'hostel'
        and H > 9
        or re.search(r'\bhotel\b', n)
        and H > 17
    ):
        return 'hotel', None
    if (b == 'parking' or am == 'parking' and A > 500) and H < 45:
        return 'F15', None
    if am in ('theatre', 'cinema', 'concert_hall') or b == 'theatre' or re.search(r'\btheatre\b', n) and H < 40:
        return 'theatre', None
    if (
        b in ('fire_station', 'library', 'museum', 'public', 'civic', 'government')
        or am in ('library', 'townhall', 'courthouse', 'fire_station', 'police', 'community_centre', 'arts_centre')
        or t.get('tourism') == 'museum'
    ):
        return ('F10', None) if old else some('F12', 'F17', 'F10')
    if b in ('train_station', 'transportation', 'service', 'roof', 'kiosk') or t.get('railway'):
        return 'utility', None
    if b in ('university', 'college') or am in ('university', 'college'):
        return ('F10', None) if old else some('F08', 'F10', 'F11', 'F12', 'F13', 'F17')
    if b == 'warehouse':
        return some('F06', 'F16')
    if b == 'industrial':
        return some('F16', 'F06')
    if b in ('apartments', 'residential', 'dormitory') or re.search(r'condo|residence|\blofts?\b', n):
        return (
            some('F01', 'F05', 'F06', 'F12', 'F13', 'F19', 'F22') if H > 13 else some('F08', 'F09', 'F19', 'F21', 'F22')
        )
    if b == 'office' or b == 'commercial' and H > 13 or H > 24 and re.search(r'centre|plaza|bank|office|tower\b', n):
        return some('F02', 'F03', 'F04', 'F06', 'F11', 'F12', 'F18')
    if b in HOUSE_TAG and H < 14.5:
        return some('F08', 'F09', 'F19', 'F21', 'F22')
    if b in ('retail', 'supermarket', 'mall') or t.get('shop') in ('mall', 'supermarket', 'department_store', 'car'):
        return (
            ('F14', None)
            if A > 1800 and H < 30 and not old
            else some('F14', 'F01', 'F04')
            if H > 30
            else some('F06', 'F07', 'F08', 'F11', 'F14', 'F18')
        )
    return None, None


# ---- the draw
LOW = ('F07', 'F08', 'F09', 'F18', 'F19', 'F20', 'F21', 'F22')  # families without high buildings


def form(H, A, main, house):
    """Form class of the mix tables. H = mean height of the roof, as everywhere in this file except where a height in metres above the street is meant."""
    return 'T' if H >= 30 else 'M' if H >= 13 else 'S' if main and A <= 900 and not house else 'B' if A > 620 else 'R'


def weights(u, f, H, A, W, year, keep, n, main):
    """Share of every family for this building. n = houses built together with it."""
    name, _, mix = AREAS[u['hood']]
    w = defaultdict(float, mix.get(f) or mix['R'])

    def x(k, *fam):
        for q in fam:
            w[q] *= k

    if keep:  # a tag may allow a family that the mix of the area does not have
        for q in keep:
            w[q] = max(w[q], 0.005 if q in ('F03', 'F11') else 0.04)
        for q in list(w):
            w[q] *= q in keep
    q = np.array(shapely.oriented_envelope(u['foot']).exterior.coords)
    a, b = sorted((np.hypot(*(q[1] - q[0])), np.hypot(*(q[2] - q[1]))))
    slim = b / max(a, 1.0)
    if f != 'T':
        x(0, 'F03')
    if A < 140 and not main or H < 5:
        x(0, 'F11')
    if f == 'T':
        if not year or year > 1940:
            x(0, 'F06', 'F10', 'F11')  # high buildings from before the war are all in the register
        if A < 900:
            x(1.25, 'F01', 'F13')
            x(0.5, 'F02', 'F03', 'F04', 'F11')
            x(0.15, 'F17')
        if A > 2000:
            x(1.6, 'F02', 'F03', 'F04', 'F11')
            x(2, 'F12', 'F17')
            x(0.8, 'F01')
            x(0.5, 'F05')
        if slim >= 2.2 and 13 <= a <= 24 and H <= 95:
            x(3, 'F05')
            x(0.6, 'F01')
            x(0.4, 'F02', 'F03', 'F04', 'F11')
        if slim < 1.3:
            x(1.4, 'F02', 'F03', 'F04', 'F11')
            x(0.7, 'F05')
        if H < 45:
            x(3, 'F13')
            x(2, 'F06')
            x(0.5, 'F01')
            x(0.4, 'F03')
        if H >= 60:
            x(0, 'F06', 'F13')
        if H >= 95:
            x(0.08, 'F05')
            x(0.15, 'F12', 'F17')
            x(1.3, 'F01')
        if H >= 120:
            x(0, 'F05', 'F12')
        if H >= 45 and name not in ('U of T', 'University Avenue', 'Discovery District'):
            x(0.35, 'F12')
        x(0, *LOW, 'F14', 'F16')
    elif f == 'M':
        if H >= 20:
            x(0.1, 'F07', 'F08', 'F16', 'F18', 'F19')
        if A < 350:
            x(1.6, 'F07', 'F08', 'F19')
            x(0.35, 'F02', 'F04', 'F06', 'F12', 'F15', 'F17')
        if A > 1500:
            x(1.8, 'F12', 'F15', 'F16', 'F17')
            x(0.1, 'F07', 'F08', 'F19')
        if a < 30:
            x(0, 'F15')
    elif f in 'RS':
        if W > 11:
            x(0.35, 'F08', 'F21', 'F07')
            x(1.8, 'F18', 'F19', 'F14')
        if W < 6.6:
            x(0.25, 'F19', 'F14')
        if H < 5.2:
            x(2.2, 'F21')
            x(0.15, 'F08')
            x(0.4, 'F09', 'F22')
            x(0, 'F19')
        if H > 9.4:
            x(0.15, 'F21')
            x(1.3, 'F08', 'F19')
        if A > 300:
            x(0.25, 'F08', 'F09', 'F21')
            x(2, 'F19', 'F18')
        if n == 2:
            x(1.4, 'F09')
        if n > 3:
            x(0.4, 'F09')
            x(1.3, 'F08', 'F21', 'F22')
            x(0.5, 'F18', 'F19')
        if f == 'S' and u['setback'] > 11:
            x(4, 'F08', 'F21')
            x(0.4, 'F07')
    r = u.get('roof')
    if (
        r and f in 'RSM' and A < 320
        # the survey is right about a flat roof twice as often as not (checked with OSM roof:shape); large buildings are
        # always flat in it
    ):
        if r['flat'] < 0.4:
            x(1.3, 'F08', 'F09', 'F21')
            x(0.6, 'F22', 'F07', 'F19', 'F18', 'F14', 'F06', 'F12', 'F13')
        elif r['flat'] > 0.85:
            x(0.7, 'F08', 'F09', 'F21')
            x(1.4, 'F22', 'F19', 'F18', 'F14', 'F07')
    s = u['tags'].get('roof:shape')
    if s == 'flat':
        x(0.2, 'F08', 'F09', 'F21')
        x(1.6, 'F22', 'F19', 'F18', 'F14', 'F07')
    elif s in ('gabled', 'hipped', 'half-hipped', 'pyramidal'):
        x(3, 'F08', 'F09', 'F21')
        x(0.3, 'F07', 'F22', 'F19', 'F18', 'F14', 'F12', 'F13')
    elif s == 'mansard':
        x(6, 'F21')
        x(0.1, 'F09', 'F18', 'F14', 'F19', 'F22')
    if year:
        for q in list(w):
            w[q] *= 1 if FAMILY[q][1] - 4 <= year <= FAMILY[q][2] + 4 else 0.03
    elif u.get('heritage'):
        x(0.08, 'F01', 'F02', 'F13', 'F14', 'F18', 'F22')
    if u['condo']:
        x(3, 'F01', 'F13')
        x(6, 'F22')
        x(0.12, 'F02', 'F03', 'F04', 'F11', 'F17', 'F09', 'F08', 'F21', 'F19')
    if u['bal'] > 250:
        x(4, 'F01', 'F05', 'F13')
        x(0.04, 'F02', 'F03', 'F04', 'F11', 'F12', 'F17')
    m = materials(u['tags'])
    if m == 'glass':
        x(3, 'F01', 'F02', 'F14', 'F17')
        x(0.1, 'F04', 'F05', 'F06', 'F07', 'F10', 'F11', 'F12')
    elif m == 'metal_panel':
        x(2, 'F01', 'F02')
        x(0.3, 'F04', 'F05', 'F07', 'F10', 'F11')
    elif m and 'brick' in m:
        x(0.2, 'F01', 'F02', 'F03', 'F04', 'F14')
        x(0.5, 'F11', 'F12')
    elif m in ('limestone', 'sandstone', 'granite'):
        x(3, 'F10', 'F11', 'F04')
        x(0.1, 'F05', 'F07', 'F06', 'F18')
    elif m == 'concrete':
        x(3, 'F12', 'F05', 'F04')
        x(0.1, 'F01', 'F02', 'F03', 'F07', 'F10', 'F11', 'F08', 'F09', 'F21')
    return w


def draw(w, r, other):
    k = sorted(q for q in w if w[q] > 0)
    s = np.cumsum([w[q] for q in k])
    return k[min(int(np.searchsorted(s, r * s[-1])), len(k) - 1)] if k else other


def concrete(u, fam, H, A, W):
    """Family -> class of this repo."""
    r = rnd(u['seed'], 23)
    g = rnd(u['grp'], 24)
    hd, _, mix = AREAS[u['hood']]
    roof = u.get('roof') or {}
    brick = 'brick' in (materials(u['tags']) or '')
    if fam in CLS:
        return fam
    if fam == 'F20' and sum(mix['R'].get(q, 0) for q in ('F08', 'F09', 'F21', 'F22')) < 0.5:
        return 'utility'  # sheds and kiosks where nobody lives
    if fam == 'F13' and H > 60:
        fam = 'F01'
    if fam == 'F08':
        return (
            'annex_house'
            if W > 6
            and g < dict(Annex=0.42, Yorkville=0.3).get(hd, 0.3 if hd in ('U of T', 'Rosedale/Summerhill') else 0.07)
            else 'bay_gable'
        )
    if fam == 'F21' and H > 8.6:
        return 'mansard_row' if u['attached'] else 'bay_gable'
    if fam == 'F21':
        return (
            'mansard_row'
            if H > 5.8 and u['attached'] and (g < 0.32 or roof.get('flat', 0) > 0.8 and g < 0.8)
            else 'cottage'
        )
    if fam == 'F16' and A < 260:
        return 'utility'
    if (
        fam == 'F17'
        and hd not in ('Discovery District', 'University Avenue', 'Kensington', 'Church-Wellesley')
        and 'hospital' not in u['name'].lower() + u['tags'].get('amenity', '') + u['tags'].get('building', '')
    ):
        return 'institutional_modern'
    if fam == 'F01':
        T = u.get('tower')
        pod = T and max((sum(p.area for p in ps) for a, _, ps in T['zones'] if a < 9), default=0) > 1.9 * min(
            (sum(p.area for p in ps) for a, e, ps in T['zones'] if a < 0.55 * H < e), default=1e9
        )
        return (
            'podium_condo'
            if brick or pod and materials(u['tags']) != 'glass' and hd != 'CityPlace' and r < 0.75
            else 'glass_condo'
        )
    return FAMILY[fam][0]


def together(U, m, f):
    """Splits a line of attached houses into runs that one builder put up: same form, height, width and roof."""
    out = []
    pitched = lambda u: (u.get('roof') or {}).get('flat', 0.5)
    for q in m:
        u = U[q]
        if out:
            v = U[out[-1][-1]]
            same = (
                f[q] == f[out[-1][-1]]
                and f[q] in 'RS'
                and u['src'] != 2
                and v['src'] != 2
                and abs(u['H'] - v['H']) < 0.8
                and 0.72 < u['W'] / max(v['W'], 0.1) < 1.4
                and abs(pitched(u) - pitched(v)) < 0.6
            )
            if same and (f[q] == 'R' or rnd(u['seed'], 41) < 0.62):
                out[-1].append(q)
                continue
        out.append([q])
    return out


def run():
    t = Clock()
    U = lib.load('units')
    F = np.array([u['foot'] for u in U], dtype=object)
    C = np.array([u['c'] for u in U])
    A = shapely.area(F)
    Q, at = lib.rings('parcel')
    cond = Q[np.char.startswith(at['FEATURE_TYPE'].astype(str), 'CONDO')]
    k, _ = STRtree(cond).query(shapely.point_on_surface(F), predicate='intersects')
    condo = np.zeros(len(U), bool)
    condo[k] = True
    g = rows(U, F)
    t('rows', sum(len(m) > 1 for m in g.values()))
    B = businesses()
    bp = shapely.points([(b[0], b[1]) for b in B])
    ok = np.array([u['sub'] == 'Building Outline' for u in U])
    tr = STRtree(np.where(ok, F, shapely.Point(1e7, 1e7)))
    i, j = tr.query_nearest(bp, max_distance=7, all_matches=False)
    for u in U:
        u['poi'] = []
    for a, b in zip(i.tolist(), j.tolist()):
        U[b]['poi'].append(B[a])
    st = defaultdict(list)
    for q, u in enumerate(U):
        if u['poi']:
            st[u['street_key']].append((q, len(u['poi'])))
    comm = np.zeros(len(U))  # shops on the same street within 55 m
    by = defaultdict(list)
    [by[u['street_key']].append(q) for q, u in enumerate(U)]
    for k, v in st.items():
        q = np.array(by[k])
        p = np.array([a for a, _ in v])
        w = np.array([min(b, 3) for _, b in v])
        comm[q] = ((np.hypot(*(C[q][:, None] - C[p][None]).transpose(2, 0, 1)) < 55) * w).sum(1)
    t('businesses', len(B), 'placed', len(i))
    f, main, year = [], [], []
    for q, u in enumerate(U):
        x, z = C[q]
        u['seed'] = int((int(round(x * 2)) * 73856093 ^ int(round(z * 2)) * 19349663) & 0x7FFFFFFF)
        u['hood'] = area(x, z)
        T = u['tags']
        u['name'] = (
            (T.get('name') if u.get('named') else '')
            or (u['place'] or '').strip().title() * (max(h for _, h in u['parts']) < 45)
            or ''
        )
        u['comm'] = float(comm[q])
        n = u['front']
        e = np.array([n[1], -n[0]])
        s = shapely.get_coordinates(max(u['parts'], key=lambda p: p[0].area)[0]) @ e
        u['W'] = float(np.ptp(s))
        u['H'] = max(h for _, h in u['parts'])
        u['condo'] = bool(condo[q])
        u['Hm'] = u['H'] / (
            1.12
            if A[q] < 320 and u['src'] != 2 and u.get('roof', {}).get('flat', 1) > 0.85
            else 1 + 0.3 * (1 - u.get('roof', {}).get('flat', 1.0))
        )
        u['bal'] = sum(p.length * k for p, a, e, k in u['tower']['balconies'] if k > 4) if u['src'] == 2 else 0.0
        near = 27 if u['street'] == 'Spadina Avenue' else 18.0
        m = (
            u['road'] != 'service'
            and u['sub'] == 'Building Outline'
            and (
                shopping(u['street'], x, z)
                and u['setback'] < near
                or u['comm'] >= 5
                and u['setback'] < near
                or len(u['poi']) > 0
                and u['setback'] < 14
            )
        )
        main.append(m)
        u['main'] = bool(m)
        y = u.get('year')
        ok_ = plausible(u, u['H'])
        u['heritage'] = u.get('heritage') if ok_ else None
        year.append((y if ok_ else None) or year_of(T) or (2022 if u['src'] == 1 and u['H'] >= 30 else None))
        f.append(  # towers that only OSM has are new
            form(u['Hm'], A[q], m, T.get('building') in HOUSE_TAG and not u['poi'])
        )
    pins = STRtree(F).query_nearest(shapely.points([p[:2] for p in PINS]), max_distance=25, all_matches=False)
    pin = {}
    for a, b in zip(*pins.tolist()):
        for q in g[U[b]['row']] if PINS[a][2] in ('shop_row', 'bay_gable') and U[b]['count'] < 9 else [b]:
            pin.setdefault(q, PINS[a])
    groups = [r for m in g.values() for r in together(U, m, f)]
    said = Counter()
    for r in groups:
        first = U[r[0]]
        hs, ws = np.median([U[q]['Hm'] for q in r]), np.median([U[q]['W'] for q in r])
        yr = [year[q] for q in r if year[q]]
        yr = int(np.median(yr)) if yr else None
        txt = Counter(filter(None, (text_says(U[q], U[q]['Hm'], year[q]) for q in r))).most_common(1)
        shared = None
        for q in r:
            U[q]['grp'] = r[0]
        for q in r:
            u = U[q]
            H, a, W = u['Hm'], float(A[q]), u['W']
            y = year[q] or yr
            old = bool(y and y < 1942 or not y and u.get('heritage'))
            k, keep = tags_say(u, H, a, old, main[q])
            own = 'tag'
            if q in pin:
                k, own = pin[q][2], 'pin'
                u['pin'] = True
            elif k is None and txt:
                k, own = txt[0][0], 'register'
            if (
                k == 'F07'
                and f[q] == 'R'
                and not main[q]
                and len(r) > 1
                or own != 'pin'
                and H > 24
                and k in LOW + SMALL
            ):
                k = None
            if k is None:
                if shared is None or keep:
                    v = draw(
                        weights(
                            u,
                            f[q],
                            hs if len(r) > 1 else H,
                            a if len(r) == 1 else min(a, 200.0),
                            ws,
                            y,
                            keep,
                            len(r),
                            main[q],
                        ),
                        rnd(first['seed'], 5),
                        'F18' if f[q] != 'T' else 'F01' if u['condo'] or u['bal'] > 60 else 'F04',
                    )
                    shared = shared or v
                else:
                    v = shared
                k, own = v, 'drawn'
            said[own] += 1
            u['year'] = y
            u['class'] = concrete(u, k, H, a, W)
            if (
                u['src'] == 2
                and a > 420
                and u['class']
                in ('shop_row', 'townhouse', 'walkup', 'laneway_garage', 'bay_gable', 'foursquare', 'cottage')
                or u['class'] == 'townhouse'
                and a > 420
                and a / W > 20
                and W > 20
            ):
                u['class'] = (
                    'small_office' if main[q] or H < 9 else 'midrise_condo'
                )  # a whole block or a podium is no house
            if u['class'] == 'laneway_garage' and (a > 260 or H > 8):
                u['class'] = 'utility' if a < 500 else 'industrial'
            if 'span' in u:
                u['class'], u['name'] = u['span']['look'][0], ''
    t('decided by', dict(said), 'groups', len(groups))
    for q, u in enumerate(U):
        finish(u, pin.get(q))
    U = settle(U, g)
    landmarks(U)
    S = Sections()
    t('walls that follow the street', dress(U, S, rnd))
    lib.save('plan', U)
    [os.remove(f) for q in (f'{lib.REC}/*', f'{lib.MESH}/*', f'{lib.OUT}/far_*.npz') for f in glob.glob(q)]
    t('saved')
    report(U)
    streets(U, S)  # the indices are new: old meshes and records mean other buildings


HOUSES = ('bay_gable', 'annex_house', 'cottage', 'foursquare', 'mansard_row')
SMALL = HOUSES + ('townhouse', 'laneway_garage', 'utility')
HOMES = HOUSES + ('townhouse', 'walkup', 'midrise_condo', 'podium_condo', 'glass_condo', 'slab_apartment')


def settle(U, g):
    """Frame, centre and half extents of every building; houses of one line look in exactly the same direction, houses built together share their height. Final order: by tile of the centre."""
    for m in g.values():
        n = np.array([U[q]['front'] for q in m])
        a = n.sum(0)
        a /= max(np.hypot(*a), 1e-9)
        for q, v in zip(m, n):
            if len(m) > 1 and v @ a > 0.9986:
                U[q]['front'] = a
    by = defaultdict(list)
    [by[u['grp']].append(u) for u in U]
    for m in by.values():
        if len(m) < 2:
            continue
        h = float(np.mean([u['H'] for u in m]))
        R = [u['roof'] for u in m if u.get('roof')]
        for u in m:
            u['parts'] = [(p, x * h / u['H'] if x > 0.82 * u['H'] else x) for p, x in u['parts']]
            u['H'] = h
            if R:
                u['roof'] = {
                    **{k: float(np.mean([r[k] for r in R])) for k in R[0]},
                    **{k: u['roof'][k] for k in ('left', 'right') if u.get('roof')},
                }
    for u in U:
        n = u['front']
        M = np.array([[n[1], -n[0]], n])
        if u['src'] == 2:
            a = u['tower']['axis'] + np.arange(4) * np.pi / 2
            X = np.c_[np.cos(a), np.sin(a)]
            Z = np.c_[-X[:, 1], X[:, 0]]
            k = int((Z @ n).argmax())
            M = np.array([X[k], Z[k]])
        q = shapely.get_coordinates(u['foot']) @ M.T
        lo, hi = q.min(0), q.max(0)
        u.update(M=M, c=(lo + hi) / 2 @ M, e=(hi - lo) / 2)
    return sorted(U, key=lambda u: (*lib.tile_of(u), round(float(u['c'][1]), 1), round(float(u['c'][0]), 1)))


ERA = dict(
    glass_office=(6, 7, 7),
    black_steel=(4, 5, 5),
    precast_office=(4, 5, 5),
    limestone_bank=(2, 3, 3),
    warehouse=(1, 2, 2),
    shop_row=(1, 1, 2),
    bay_gable=(1, 1, 1),
    annex_house=(1, 2, 2),
    cottage=(0, 1, 1),
    foursquare=(2, 2, 3),
    walkup=(2, 3, 4),
    slab_apartment=(4, 4, 5),
    glass_condo=(7, 7, 6),
    podium_condo=(6, 6, 7),
    modern_retail=(5, 6, 7),
    institutional_stone=(1, 2, 3),
    institutional_modern=(4, 5, 7),
    church=(1, 1, 2),
    industrial=(3, 4, 5),
    laneway_garage=(3, 4, 5),
    parking=(4, 5, 5),
    hospital=(4, 5, 7),
    school=(3, 4, 4),
    hotel=(5, 6, 7),
    theatre=(2, 3, 5),
    townhouse=(5, 6, 7),
    mansard_row=(0, 1, 1),
    midrise_condo=(6, 7, 7),
    small_office=(3, 4, 5),
    utility=(4, 5, 6),
)


def finish(u, pin):
    """Era, wall hint, flags."""
    k = u['class']
    y = u.get('year')
    low = HOUSES + ('townhouse', 'shop_row')
    if k in HOMES and not u['tags'].get('name'):
        u['name'] = ''  # an address point names the tenant, not the block of flats
    r = rnd(u['grp'] * 3 + 11, 2) if k in low else rnd(u['seed'], 2)
    u['era'] = (
        pin[3]
        if pin
        else int(np.searchsorted([1880, 1900, 1919, 1945, 1970, 1990, 2005], y, 'right'))
        if y
        else ERA[k][int(r * 3)]
    )
    if u['era'] > 4 and k in HOUSES:
        u['era'] = ERA[k][1]
    if not pin and k in (
        'glass_office',
        'glass_condo',
        'podium_condo',
        'midrise_condo',
        'precast_office',
        'slab_apartment',
        'parking',
        'modern_retail',
        'institutional_modern',
    ):
        u['era'] = max(u['era'], min(ERA[k]))  # the year of an older front
    w = pin[4] if pin and len(pin) > 4 else u['span']['look'][1] if 'span' in u else materials(u['tags'])
    u['mansard'] = w == 'mansard' or u['tags'].get('roof:shape') == 'mansard'
    u['wall'] = WALL.get(w, 0)
    u['pitched'] = k == 'townhouse' and (
        u['roof']['flat'] < 0.5 if u.get('roof') else u['era'] < 6 and rnd(u['grp'], 9) < 0.45
    )
    fl = 0
    fl |= FLAG['heritage'] if u.get('heritage') else 0
    fl |= (
        (FLAG['attached'] if u['attached'] else 0)
        | (FLAG['attached_left'] if u['attached'] & 1 else 0)
        | (FLAG['attached_right'] if u['attached'] & 2 else 0)
    )
    fl |= FLAG['main_street'] if u['main'] else 0
    fl |= FLAG['front_yard'] if u['setback'] > 7 and not u['main'] and k in HOUSES + ('townhouse', 'walkup') else 0
    fl |= FLAG['laneway'] if u['road'] == 'service' and k == 'laneway_garage' else 0
    fl |= FLAG['span'] if 'span' in u else 0
    fl |= FLAG['detailed_source'] if u['src'] == 2 else 0
    fl |= FLAG['balconies'] if u['bal'] > 60 else 0
    fl |= (
        FLAG['under_construction']
        if u['tags'].get('building') == 'construction' or 'construction' in u['tags'] or u.get('tower', {}).get('site')
        else 0
    )
    u['flags'] = fl


def report(U):
    n = Counter(u['class'] for u in U)
    print('classes', ', '.join(f'{k} {v}' for k, v in n.most_common()))
    H = defaultdict(Counter)
    for u in U:
        H[AREAS[u['hood']][0]][u['class']] += 1
    for h, v in sorted(H.items(), key=lambda x: -sum(x[1].values())):
        s = sum(v.values())
        print(f'{h:26s}{s:6d}  ', ', '.join(f'{k} {x / s:.0%}' for k, x in v.most_common(9) if x / s > 0.025))


if __name__ == '__main__':
    run()
