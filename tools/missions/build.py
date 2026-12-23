"""Turns the content dossier (docs/research/missions.md) into the data files the game loads. Run after editing the dossier:
  .cache/venv/bin/python tools/missions/build.py      -> data/missions/*.json
Coordinates are converted once with tools/city/proj.py; the game snaps them to its own road network at run time.
  places.json   named places: world x, z, streets at the corner             (id used by missions, events and as POI id)
  routes.json   for every mission leg, race and trial the corners to drive through, solved on the compiled street network with one-ways obeyed
  events.json   races, trials, traps, zones, drift zones, jumps, errands     (tables of section 6)
  lines.json    title, blurb, light, reward, HUD texts and every line of dialogue by its cue   (section 4: the only copy the missions use)
  finds.json    finds, lost articles, development notices, art questions      (section 7)
  hoods.json    neighbourhood taglines and polygons                          (section 12)
  text.json     radio links, loading facts, ranks, street-level text"""

import heapq, json, math, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
HERE = f'{ROOT}/data/missions'
sys.path.insert(0, f'{ROOT}/tools/city')
from proj import ll2w

MD = open(f'{ROOT}/docs/research/missions.md', encoding='utf8').read()
LL = re.compile(r'(43\.\d{3,5}), ?(-79\.\d{3,5})')


def section(a, b=None):
    i = MD.index(a)
    return MD[i : MD.index(b, i + 1) if b else len(MD)]


def w(lat, lon):
    x, z = ll2w(float(lat), float(lon))
    return [round(float(x), 1), round(float(z), 1)]


def num(s):
    return float(re.sub(r'[ ,\u202f]', '', s))


def secs(s):
    m, t = s.strip().split(':')
    return int(m) * 60 + int(t)


def dump(name, d):
    p = f'{HERE}/{name}'
    open(p, 'w', encoding='utf8').write(compact(d) + '\n')
    print(f'{name:12s} {os.path.getsize(p) / 1024:6.1f} kB')


def compact(d, ind=0):
    """json with one record per line"""
    s = json.dumps(d, ensure_ascii=False)
    if len(s) < 260 or not isinstance(d, (dict, list)):
        return s
    pad = ' ' * (ind + 1)
    o, c = '{}' if isinstance(d, dict) else '[]'
    return (
        o
        + '\n'
        + ',\n'.join(
            pad
            + (
                json.dumps(k, ensure_ascii=False) + ': ' + compact(v, ind + 1)
                if isinstance(d, dict)
                else compact(v, ind + 1)
            )
            for k, v in (d.items() if isinstance(d, dict) else [(None, v) for v in d])
        )
        + '\n'
        + ' ' * ind
        + o[0].replace('{', '}').replace('[', ']')
    )


def table(text, head):
    """rows of the first markdown table after `head`"""
    t = text[text.index(head) :]
    rows = []
    for l in t.split('\n')[1:]:
        if l.startswith('|'):
            rows.append([c.strip() for c in l.strip().strip('|').split('|')])
        elif rows:
            break
    return rows[2:]


# ------------------------------------------------------------------------------------------------ places: id | name |
# lat,lon (or @x,z) | streets the car may stand on, first one preferred | driving direction, only where it matters
PLACES = """
home | Rush Lane at Portland St | 43.64735,-79.40127 | Rush Lane
bay-front | Bay & Front, outside Union | 43.64601,-79.37912 | Bay Street, Front Street West
bay-queen | Bay & Queen | 43.65189,-79.38173 | Bay Street, Queen Street West
bay-college | Bay & College | 43.66081,-79.38585 | Bay Street
bay-bloor | Bay & Bloor | 43.66972,-79.38947 | Bay Street, Bloor Street West
hoist-gate | One Bloor West, the hoist gate | 43.67000,-79.38801 | Bloor Street West
queen-strachan | Queen & Strachan | 43.64533,-79.41319 | Queen Street West
queen-spadina | Queen & Spadina | 43.64875,-79.39637 | Queen Street West, Spadina Avenue
dundas-spadina | Dundas & Spadina | 43.65294,-79.39804 | Spadina Avenue, Dundas Street West
adelaide-church | Adelaide & Church | 43.65118,-79.37492 | Adelaide Street East, Church Street
queen-river | Queen & River | 43.65738,-79.35652 | Queen Street East
yonge-bloor | Yonge & Bloor | 43.67024,-79.38676 | Yonge Street, Bloor Street East
yonge-college | Yonge & College | 43.66137,-79.38309 | Yonge Street, College Street
yonge-king | Yonge & King | 43.64917,-79.37790 | Yonge Street, King Street West
sankofa-square | Sankofa Square | 43.65616,-79.38019 | Yonge Street
yonge-theatres | The theatres on Yonge | 43.65301,-79.37930 | Yonge Street
bay-windows | The old Bay windows | 43.65185,-79.38026 | Queen Street West, Yonge Street
moss-park-arena | Moss Park Arena | 43.65618,-79.37011 | Sherbourne Street, Shuter Street
bill-bolton-arena | Bill Bolton Arena | 43.67140,-79.41495 | Rossmore Road
fort-york-dan-leckie | Fort York Blvd & Dan Leckie Way | 43.63941,-79.39800 | Fort York Boulevard, Dan Leckie Way
portland-richmond | Portland & Richmond | 43.64697,-79.40108 | Portland Street, Richmond Street West
east-liberty | East Liberty & Lynn Williams | 43.63867,-79.41719 | East Liberty Street, Lynn Williams Street
harbord-spadina | Harbord & Spadina | 43.66307,-79.40210 | Spadina Avenue, Harbord Street
ferry-slip | The ferry slip, Eireann Quay | 43.63418,-79.39700 | Eireann Quay, Queens Quay West
yonge-queen | Yonge & Queen | @177,51 | Yonge Street
york-front | Union, York & Front | 43.64529,-79.38253 | Front Street West, York Street
gardiner-spadina | The Gardiner at Spadina, eastbound | @-1270,1223 | Gardiner Expressway | E
gardiner-tower | The Gardiner, level with the tower | @-734,1214 | Gardiner Expressway | E
gardiner-jarvis | The Gardiner at Jarvis, eastbound | @690,979 | Gardiner Expressway | E
liberty-dufferin | Liberty & Dufferin | 43.63707,-79.42664 | Dufferin Street, Liberty Street
gardiner-west | The Gardiner at Dufferin, eastbound | @-4060,985 | Gardiner Expressway | E
gardiner-west-out | The Gardiner at Dufferin, westbound | @-4060,960 | Gardiner Expressway | W
dvp-viaduct | The Parkway under the Viaduct, northbound | @2375,-2390 | Don Valley Parkway | N
dvp-south | The Parkway under the Viaduct, southbound | @2352,-2330 | Don Valley Parkway | S
lake-shore-ramp | Lake Shore, the eastbound ramp | 43.63151,-79.42931 | ramp, Lake Shore Boulevard West | N
dvp-gantry | The Parkway, last gantry | 43.68263,-79.36215 | Don Valley Parkway | N
queens-quay-simcoe | Queens Quay & Lower Simcoe | 43.63959,-79.38276 | Queens Quay West, Lower Simcoe Street
bellwoods-gate | Trinity Bellwoods gate, Queen & Gore Vale | 43.64569,-79.41147 | Queen Street West
gerrard-broadview | Gerrard & Broadview | 43.66548,-79.35263 | Gerrard Street East, Broadview Avenue
gerrard-elizabeth | The staff door, Gerrard & Elizabeth | 43.65819,-79.38637 | Gerrard Street West
augusta-nassau | Augusta & Nassau | 43.65523,-79.40231 | Augusta Avenue, Nassau Street
dundas-mccaul | Dundas & McCaul, the couch elephant | 43.65408,-79.39151 | Dundas Street West
front-cherry | Front & Cherry | 43.65264,-79.35810 | Front Street East, Cherry Street
bathurst-college | Bathurst & College | 43.65647,-79.40770 | Bathurst Street, College Street
princes-gates | The Princes' Gates | 43.63479,-79.40950 | Princes' Boulevard, Strachan Avenue
princes-canada | Princes' & Canada Blvd, inside the Gates | @-2734,1244 | Princes' Boulevard, Canada Boulevard
princes-newfoundland | Princes' Blvd & Newfoundland Rd | 43.63411,-79.41191 | Princes' Boulevard
york-queen | York & Queen | 43.65121,-79.38491 | York Street, Queen Street West
church-carlton | Church & Carlton, the old Gardens | 43.66188,-79.37935 | Church Street, Carlton Street
church-wellington | Church & Wellington | 43.64863,-79.37386 | Church Street, Wellington Street East
bay-wellington | Bay & Wellington | 43.64733,-79.37970 | Bay Street, Wellington Street West
bathurst-dupont | Bathurst & Dupont | 43.67315,-79.41436 | Bathurst Street, Dupont Street
bathurst-davenport | Bathurst & Davenport, foot of the hill | 43.67670,-79.41576 | Bathurst Street, Davenport Road
avenue-edmund | Avenue Rd & Edmund | 43.68252,-79.39976 | Avenue Road
park-rosedale-valley | Park Rd & Rosedale Valley Rd | 43.67352,-79.38401 | Park Road, Rosedale Valley Road
queen-ossington | Queen & Ossington | 43.64417,-79.41885 | Queen Street West
queen-dufferin | Queen & Dufferin | 43.64223,-79.42862 | Queen Street West, Dufferin Street
bathurst-bloor | Bathurst & Bloor | 43.66513,-79.41121 | Bathurst Street, Bloor Street West
church-gerrard | Church & Gerrard | 43.65987,-79.37852 | Church Street, Gerrard Street East
wellesley-bleecker | St. James Town, Wellesley & Bleecker | 43.66728,-79.37376 | Wellesley Street East
flatiron | The Flatiron, Front & Wellington | 43.64843,-79.37419 | Front Street East, Wellington Street East
allan-gardens | The conservatory, Allan Gardens | 43.66173,-79.37487 | Carlton Street
york-queens-quay | York & Queens Quay, the lake | 43.64008,-79.38015 | Queens Quay West, York Street
ossington-argyle | Ossington & Argyle | 43.64692,-79.41982 | Ossington Avenue
city-hall | City Hall | 43.65277,-79.38384 | Bay Street, Queen Street West
parliament-carlton | Parliament & Carlton | 43.66437,-79.36801 | Parliament Street, Carlton Street
broadview-withrow | Riverdale, Broadview & Withrow | 43.66971,-79.35319 | Broadview Avenue
bloor-st-george | Bloor & St. George | 43.66753,-79.39983 | Bloor Street West
bay-queens-quay | Bay & Queens Quay, foot of Bay | 43.64118,-79.37687 | Bay Street, Queens Quay West
bay-davenport | Bay & Davenport | 43.67310,-79.39068 | Bay Street, Davenport Road
spadina-queens-quay | Spadina & Queens Quay | 43.63810,-79.39215 | Lower Spadina Avenue, Queens Quay West
casa-loma | Casa Loma | 43.67885,-79.40881 | Austin Terrace, Spadina Road
danforth-broadview | Danforth & Broadview | 43.67622,-79.35885 | Danforth Avenue, Broadview Avenue
bloor-dovercourt | Bloor & Dovercourt | 43.66117,-79.42939 | Bloor Street West
bloor-castle-frank | Bloor & Castle Frank | 43.67381,-79.36815 | Bloor Street East
dunn-off-ramp | The Dunn off-ramp | 43.63310,-79.42832 | Gardiner Expressway | W
church-davenport | Church & Davenport | 43.67287,-79.38784 | Church Street, Davenport Road
bayview-mill | Bayview & Mill | 43.65287,-79.35310 | Bayview Avenue
dupont-christie | Dupont & Christie | 43.67162,-79.42153 | Dupont Street, Christie Street
augusta-dundas | Augusta & Dundas | 43.65228,-79.40111 | Augusta Avenue, Dundas Street West
adelaide-peter | Adelaide & Peter | 43.64732,-79.39283 | Adelaide Street West
lake-shore-cherry | Lake Shore & Cherry | 43.64930,-79.35651 | Lake Shore Boulevard East
lake-shore-ontario-dr | Lake Shore & Ontario Dr | 43.63048,-79.41982 | Lake Shore Boulevard West
commissioners-cherry | Commissioners & Cherry | 43.64481,-79.35363 | Commissioners Street, Cherry Street
college-dovercourt | College & Dovercourt | 43.65361,-79.42639 | College Street
queen-dovercourt | Queen & Dovercourt | 43.64348,-79.42237 | Queen Street West, Dovercourt Road
spadina-dupont | Spadina Rd & Dupont | 43.67486,-79.40709 | Spadina Road
queens-park-west | Queen's Park Cres W | 43.66541,-79.39381 | Queen's Park Crescent West
queens-park-east | Queen's Park Cres E | @-346,-1545 | Queen's Park Crescent East
queens-park-south | Queen's Park at College | @-452,-1056 | Queen's Park
rosedale-valley-top | Rosedale Valley Rd, below Park Rd | 43.67340,-79.38252 | Rosedale Valley Road
front-bathurst | Front & Bathurst | 43.64074,-79.40141 | Front Street West
front-parliament | Front & Parliament | 43.65156,-79.36272 | Front Street East
rosedale-valley-bayview | Rosedale Valley Rd & Bayview | 43.67023,-79.36023 | Rosedale Valley Road
king-bathurst | King & Bathurst | 43.64392,-79.40268 | King Street West, Bathurst Street
king-jarvis | King & Jarvis | 43.65046,-79.37190 | King Street East, Jarvis Street
gardiner-don | The Gardiner at the Don | 43.64915,-79.35202 | Gardiner Expressway | W
gardiner-dome | The Gardiner, level with the Dome | 43.63935,-79.38879 | Gardiner Expressway | W
strachan-east-liberty | Strachan & East Liberty | 43.63927,-79.41084 | Strachan Avenue
queen-portland | Queen & Portland | 43.64772,-79.40142 | Queen Street West, Portland Street
bay-gerrard | Bay & Gerrard | 43.65851,-79.38486 | Bay Street, Gerrard Street West
adelaide-spadina | Adelaide & Spadina | 43.64675,-79.39555 | Adelaide Street West
bay-station | Bay Station, lost and found | 43.67056,-79.38983 | Bay Street, Cumberland Street
"""
# corners that only matter for a line of dialogue or a rule: id | street | street, looked up on the network
CORNERS = """
bay-dundas | Bay Street | Dundas Street West
yonge-gould | Yonge Street | Gould Street
church-queen | Church Street | Queen Street East
bathurst-queen | Bathurst Street | Queen Street West
bathurst-fort-york | Bathurst Street | Fort York Boulevard
bathurst-king | Bathurst Street | King Street West
york-harbour | York Street | Harbour Street
spadina-crescent | Spadina Crescent | Spadina Avenue
spadina-queen-w | Spadina Avenue | Queen Street West
university-dundas | University Avenue | Dundas Street West
bay-king | Bay Street | King Street West
bay-gould | Bay Street | Gerrard Street West
queen-river-corner | Queen Street East | River Street
"""
# seen, not driven to: no snapping to a road
SIGHTS = """
cn-tower-pod | The tower, pod | 43.64260,-79.38710
hanlans-point | Hanlan's Point dock | 43.62789,-79.38907
ferry-dock | Island ferry dock, foot of Bay | 43.64016,-79.37514
"""
places = {}
for l in PLACES.strip().split('\n'):
    i, name, ll, roads, *d = [s.strip() for s in l.split('|')]
    x, z = map(float, ll[1:].split(',')) if ll[0] == '@' else w(*ll.split(','))
    places[i] = {'name': name, 'x': x, 'z': z, 'roads': [r.strip() for r in roads.split(',')], '_ll': ll}
    if d:
        places[i]['dir'] = d[0]
for l in SIGHTS.strip().split('\n'):
    i, name, ll = [s.strip() for s in l.split('|')]
    x, z = w(*ll.split(','))
    places[i] = {'name': name, 'x': x, 'z': z, '_ll': ll}

# ------------------------------------------------------------------------------------------------ street network
import numpy as np
import shapely
from net import Net
from config import REGION

N = Net.load()
PEN = {
    0: 0.55,
    1: 0.8,
    2: 0.9,
    3: 0.95,
    4: 1.0,
    5: 1.25,
    6: 3.0,
    7: 4.0,
    8: 6.0,
}  # cost per metre by class: a driver prefers the big street
P = {i: (float(p[0]), float(p[2])) for i, p in enumerate(N.node_pos)}
cl = N.node_cluster
OUT, NAMED, AT = {}, {}, {}


def closed(e):
    m = e.p[len(e.p) // 2]
    return e.name.startswith('Queen Street') and -20 < m[0] < 300  # Ontario Line works, Bay to Victoria


VEC = {'N': (0, -1), 'S': (0, 1), 'E': (1, 0), 'W': (-1, 0)}


def runs(e, d):
    v = e.xz[-1] - e.xz[0]
    return not d or not e.oneway or (v[0] * VEC[d][0] + v[1] * VEC[d][1]) > 0.5 * math.hypot(*v)


def foot(e, x, z):
    """closest point of an edge: distance, arc length, point"""
    q = e.xz
    a, d = q[:-1], np.diff(q, axis=0)
    L = np.hypot(*d.T)
    t = np.clip(((x - a[:, 0]) * d[:, 0] + (z - a[:, 1]) * d[:, 1]) / np.maximum(L * L, 1e-9), 0, 1)
    f = a + d * t[:, None]
    r = np.hypot(f[:, 0] - x, f[:, 1] - z)
    i = int(r.argmin())
    return float(r[i]), float(L[:i].sum() + t[i] * L[i]), f[i]


def attach():
    """Places become nodes of the network: every street they may stand on is cut there. Then the directed graph is built. The map ends at REGION: what lies beyond is not there in the game."""
    E = [e for e in N.edges if (e.cls <= 8 or e.name.startswith("Princes'")) and not closed(e)]
    cuts = {}
    new = iter(range(len(P) + 1, 10**9))
    box = {e.id: (e.xz.min(0) - 120, e.xz.max(0) + 120) for e in E}

    def node(p):
        n = next(new)
        P[n] = (float(p[0]), float(p[1]))
        return n

    def pieces(e):
        """the parts of a street that are on the map: [(s0, node, s1, node)]"""
        L = np.r_[0, np.cumsum(np.hypot(*np.diff(e.xz, axis=0).T))]
        s = np.linspace(0, L[-1], max(3, int(L[-1] / 2) + 1))
        x, z = np.interp(s, L, e.xz[:, 0]), np.interp(s, L, e.xz[:, 1])
        ok = shapely.contains_xy(REGION, x, z)
        if ok.all():
            return [(0.0, int(e.a), float(e.length), int(e.b))]
        i = np.flatnonzero(np.diff(np.r_[False, ok, False].astype(int)))
        return [
            (
                float(s[a]),
                int(e.a) if a == 0 else node((x[a], z[a])),
                float(s[b - 1]),
                int(e.b) if b == len(s) else node((x[b - 1], z[b - 1])),
            )
            for a, b in zip(i[::2], i[1::2])
            if b - a > 1
        ]

    on = {e.id: pieces(e) for e in E}
    for i, q in places.items():
        if 'roads' not in q:
            continue
        if REGION.distance(shapely.Point(q['x'], q['z'])) > 60:
            print(f'  !! {i} is outside the play area')
            AT[i] = []
            q['out'] = 1
            continue
        c = [
            (foot(e, q['x'], q['z']), e)
            for e in E
            if on[e.id]
            and (box[e.id][0] < (q['x'], q['z'])).all()
            and (box[e.id][1] > (q['x'], q['z'])).all()
            and runs(e, q.get('dir'))
        ]
        AT[i] = []
        good = [
            (f, e)
            for f, e in c
            if (e.name or ('ramp' if e.cls == 1 else '')) in q['roads'] and f[0] < (120 if i == 'city-hall' else 45)
        ] or sorted(((f, e) for f, e in c if e.cls <= 6), key=lambda k: k[0][0])[:2]
        for (d, s, p), e in good:
            k = min(on[e.id], key=lambda k: max(k[0] - s, s - k[2]))
            s0, a, s1, b = k
            if max(s0 - s, s - s1) > 60:
                continue
            end = a if s < s0 + 12 else b if s > s1 - 12 else None
            if end is not None:
                AT[i].append(end)
                continue
            n = node(p)
            cuts.setdefault((e.id, s0), []).append((s, n))
            AT[i].append(n)
        if not AT[i]:
            print(f'  !! {i} is not on the network')
    for e in E:
        for s0, n0, s1, n1 in on[e.id]:
            c = [(s0, n0)] + sorted(cuts.get((e.id, s0), [])) + [(s1, n1)]
            for (s0_, a), (s1_, b) in zip(c, c[1:]):
                OUT.setdefault(a, []).append((b, e, s1_ - s0_))
                if not e.oneway:
                    OUT.setdefault(b, []).append((a, e, s1_ - s0_))
                for n in (a, b):
                    NAMED.setdefault(n, set()).add(e.name)


def corners():
    """the places of CORNERS, from the nodes where both streets meet"""
    for l in CORNERS.strip().split('\n'):
        i, a, b = [v.strip() for v in l.split('|')]
        hit = [P[n] for n, s in NAMED.items() if any(v.startswith(a) for v in s) and any(v.startswith(b) for v in s)]
        if not hit:
            print(f'  !! {i}: {a} and {b} do not meet')
            continue
        if i in places:
            continue
        x, z = (sum(v) / len(hit) for v in zip(*hit))
        places[i] = {
            'name': f'{re.sub(" (Street|Avenue).*", "", a)} & {re.sub(" (Street|Avenue).*", "", b)}',
            'x': round(x, 1),
            'z': round(z, 1),
            'roads': [a, b if b in NAMED else next(v for s in NAMED.values() for v in s if v.startswith(b))],
        }


def solve(ids, rx=None):
    """Cheapest legal drive through the places. With `rx` it follows these street patterns in order; short connectors and ramps are allowed between them.
    -> length, path nodes, corners [(index of the new street, (x, z))]"""
    S = [re.compile(s) for s in rx] if rx else None
    k = len(rx) if rx else 1
    goals = [set(AT[i]) for i in ids]
    legs = len(ids) - 1
    loop = ids[0] == ids[-1]
    i0 = -1 if S and loop else 0
    q = [(0.0, 0.0, n, i0, 0, None) for n in goals[0]]
    heapq.heapify(q)
    seen, prev, end = {}, {}, None
    while q:
        c, L, n, i, g, back = heapq.heappop(q)
        st = (n, i, g)
        if st in seen:
            continue
        seen[st] = L
        prev[st] = back
        if n in goals[g + 1] and (g + 1 < legs or i == k - 1) and (not loop or L > 300 or g):
            if g + 1 == legs:
                end = st
                break
            heapq.heappush(q, (c, L, n, i, g + 1, st))
            continue
        for m, e, l in OUT.get(n, []):
            if back and m == back[0] and l > 60:
                continue  # no U-turns on the spot
            if not S:
                heapq.heappush(q, (c + PEN.get(e.cls, 8) * l + 6, L + l, m, i, g, st))
                continue
            for j in range(max(i, 0), min(k, i + 2)):
                if S[j].search(e.name):
                    heapq.heappush(q, (c + l + (0 if j == i else 1), L + l, m, j, g, st))
            if e.cls <= 5 and (e.link or not e.name or l < 45 or e.cls == 1):
                heapq.heappush(q, (c + l * 1.6 + 15, L + l, m, i, g, st))
    if not end:
        return None
    st = end
    chain = []
    while st:
        chain.append(st)
        st = prev[st]
    chain.reverse()
    return (
        seen[end],
        [c[0] for c in chain],
        [(chain[j][1], P[chain[j - 1][0]]) for j in range(1, len(chain)) if chain[j][1] != chain[j - 1][1]],
    )


SHORT = [
    (r' (Street|Avenue|Road|Boulevard|Crescent|Drive|Way|Expressway|Parkway|Ramp)\b', ''),
    (r' (West|East|North)$', ''),
    (r'^Lower ', ''),
    (r"['.]", ''),
]


def slug(s):
    for a, b in SHORT:
        s = re.sub(a, b, s)
    return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')


def corner(a, b, p):
    """a corner of a route becomes a named place; an existing place within 35 m is reused, best one where the same two streets meet"""
    near = [
        (not {a, b} <= set(q['roads']), k, i)
        for k, (i, q) in enumerate(places.items())
        if 'roads' in q and math.hypot(q['x'] - p[0], q['z'] - p[1]) < 35
    ]
    if near:
        return min(near)[2]
    i = f'{slug(a)}-{slug(b)}' if slug(a) != slug(b) else slug(b)
    base, k = i, 2
    while i in places:
        i = f'{base}-{k}'
        k += 1
    show = lambda s: re.sub(r' (Street|Avenue|Road|Boulevard)( (West|East))?$', '', s)
    places[i] = {
        'name': f'{show(a)} & {show(b)}' if a != b else a,
        'x': round(p[0], 1),
        'z': round(p[1], 1),
        'roads': [a, b],
    }
    return i


def real_name(rx, p, r=60):
    """the network's own name for a street pattern near a corner"""
    c = [
        (math.hypot(P[n][0] - p[0], P[n][1] - p[1]), s)
        for n, ss in NAMED.items()
        if abs(P[n][0] - p[0]) < r and abs(P[n][1] - p[1]) < r
        for s in ss
        if s and re.search(rx, s)
    ]
    return min(c)[1] if c else 'ramp'


# id | dossier metres | places | streets in order as patterns || places | streets to use while the compiled region is
# smaller than the dossier's map
ROUTES = """
M01 | 2908 | bay-front hoist-gate | ^Bay St; ^Bloor
M02a | 1407 | queen-strachan queen-spadina | ^Queen St
M02b | 499 | queen-spadina dundas-spadina | ^Spadina
M02c | 2393 | dundas-spadina adelaide-church |
M02d | 726 | adelaide-church bay-queen |
M02e | 2574 | bay-queen queen-river |
M03a | 2928 | yonge-bloor bay-front | ^Yonge; ^Front
M03b | 1894 | bay-front yonge-college | ^Front; ^Yonge
M03c | 1421 | yonge-college yonge-king | ^Yonge
M03d | 2450 | yonge-king yonge-bloor | ^Yonge
M04 | 5563 | moss-park-arena bill-bolton-arena | ^Shuter; ^Jarvis; ^Dundas; ^Yonge; ^Bloor; ^Bathurst; ^Olive; ^Rossmore
M05a | 1330 | fort-york-dan-leckie portland-richmond |
M05b | 2137 | portland-richmond east-liberty |
M05c | 1956 | east-liberty fort-york-dan-leckie |
M06a | 3706 | harbord-spadina ferry-slip | ^Spadina|Spadina Cres; ^Lake Shore; ^Dan Leckie; ^Queens Quay|^Eireann
M06b | 2328 | ferry-slip york-front | ^Queens Quay|^Eireann; ^Dan Leckie; ^Lake Shore; ^Harbour St; ^York St
M07 | 11826 | liberty-dufferin dvp-gantry | ^Dufferin; ^British Columbia; ^Lake Shore|^Gardiner|^$; ^Gardiner; ^Don Valley || gardiner-west dvp-viaduct | ^Gardiner; ^Don Valley
M08 | 3189 | queens-quay-simcoe bellwoods-gate | ^Queens Quay|^Lower Simcoe; ^Lake Shore; ^Rees; ^Bremner; Spadina; ^Richmond; ^Bathurst; ^Queen St
M09a | 4241 | gerrard-broadview dundas-spadina | ^Gerrard; ^Parliament; ^Dundas
M09b | 1394 | dundas-spadina gerrard-elizabeth | ^Dundas; ^University; ^Gerrard
M10 | 4548 | augusta-nassau front-cherry | ^Nassau; ^Spadina; ^Dundas; ^University; ^Adelaide; ^Sherbourne|^Lower Sherbourne; ^Front
M11 | 3273 | bathurst-college princes-newfoundland | ^Bathurst; ^Fort York; ^Fleet; ^Strachan|^Fleet; ^Princes
M12 | 1675 | bay-queen bay-front york-front york-queen bay-queen | ^Bay St; ^Front; ^York St; ^Queen St
M13 | 2565 | church-carlton bay-queen | ^Church; ^Wellington; ^Bay St
M14a | 411 | bathurst-dupont bathurst-davenport | ^Bathurst
M14b | 1694 | bathurst-davenport avenue-edmund | ^Davenport|^MacPherson; ^Poplar Plains; ^Edmund || bathurst-davenport casa-loma | ^Davenport; ^Walmer; ^Austin
M14c | 2153 | avenue-edmund park-rosedale-valley | ^Avenue Road; ^Davenport; ^Church; ^Park Road || casa-loma park-rosedale-valley | ^Austin; ^Walmer; ^Davenport|^MacPherson; ^Church; ^Park Road
M15 | 2696 | queen-spadina queen-dufferin | ^Queen St
M16 | 6555 | bathurst-college bathurst-bloor yonge-bloor yonge-college church-carlton church-gerrard bay-front | ^Bathurst; ^Bloor; ^Yonge; ^Carlton; ^Church; ^Gerrard; ^Yonge; ^Front
M17a | 3366 | york-front wellesley-bleecker | ^Front; ^Lower Jarvis|^Jarvis; ^Carlton; ^Sherbourne; ^Wellesley
M17b | 4908 | york-front york-queens-quay wellesley-bleecker | ^York St; ^Queens Quay; ^Yonge; ^Wellesley
M17c | 3635 | york-front wellesley-bleecker | ^Front; ^Bay St; ^College; ^Carlton; ^Sherbourne; ^Wellesley
R01 | 7694 | bloor-st-george bloor-st-george | ^Bloor; ^Queen's Park; ^University; ^Front; ^Yonge; ^Bloor
R02 | 3747 | bay-queens-quay bay-davenport | ^Bay St
R03 | 5240 | spadina-queens-quay casa-loma | ^Lower Spadina; ^Spadina Ave|^Spadina Cres; ^Spadina Road; ^Davenport; ^Walmer; ^Austin
R04 | 6003 | danforth-broadview bloor-dovercourt | ^Danforth; ^Bloor
R05 | 11945 | bloor-castle-frank dunn-off-ramp | ^Bloor; ^Bayview; ^Don Valley; ^Gardiner || dvp-south gardiner-west-out | ^Don Valley; ^Gardiner
R06 | 4158 | rosedale-valley-top bayview-mill | ^Rosedale Valley; ^Bayview; ^River St; ^Lower River; ^Lawren; ^Bayview
R07 | 1957 | spadina-dupont spadina-dupont | ^Spadina Road; ^Davenport; ^Bathurst; ^Dupont
R08 | 1107 | augusta-dundas augusta-dundas | ^Augusta; ^Oxford; ^Bellevue; ^Denison; ^Dundas
R09 | 3984 | adelaide-peter adelaide-peter | ^Adelaide; ^Jarvis; ^Front; ^Wellington; ^Blue Jays; ^Peter
R10 | 5650 | lake-shore-cherry lake-shore-ontario-dr | ^Lake Shore
R11 | 2585 | commissioners-cherry commissioners-cherry | ^Commissioners; ^Don Roadway; ^Lake Shore; ^Cherry
R12 | 6387 | college-dovercourt gerrard-broadview | ^College; ^Carlton; ^Parliament; ^Gerrard
R13 | 21040 | queen-dovercourt queen-dovercourt | ^Dovercourt; ^Bloor; ^Bayview|^$; ^Don Valley; ^Gardiner; ^Lake Shore; ^Ontario; ^Princes; ^Saskatchewan; ^Dufferin; ^Queen St
T01 | 2939 | princes-newfoundland princes-newfoundland | ^Princes; ^Canada; ^Lake Shore; ^Ontario; ^Princes; ^Manitoba; ^Nova Scotia; ^Nunavut; ^Princes
T02 | 807 | spadina-dupont casa-loma |
T03 | 1641 | queens-park-west queens-park-south queens-park-east queens-park-west | ^Queen's Park
T04 | 3364 | front-bathurst front-parliament | ^Front
T05 | 1879 | rosedale-valley-bayview rosedale-valley-top | ^Rosedale Valley
T06 | 10876 | lake-shore-ramp dvp-gantry | ^Lake Shore|^$|^Gardiner; ^Gardiner; ^Don Valley || gardiner-west dvp-viaduct | ^Gardiner; ^Don Valley
S1 | 4938 | king-bathurst king-jarvis | ^Bathurst; ^Front; ^Spadina; ^Dundas; ^Jarvis
S2 | 5409 | danforth-broadview bay-queens-quay | ^Danforth; ^Bloor; ^Parliament; ^Queens Quay
S3 | 3200 | gardiner-don gardiner-dome | ^Gardiner
S4 | 3354 | strachan-east-liberty bay-front | ^Strachan; ^King; ^Bathurst; ^Front
S5 | 5726 | augusta-nassau queen-portland bay-gerrard wellesley-bleecker |
S6 | 1732 | adelaide-spadina adelaide-church | ^Adelaide
E-for-him | 0 | gerrard-broadview dundas-spadina |
E-patio | 0 | queen-spadina ossington-argyle |
E-starter | 0 | bloor-dovercourt parliament-carlton |
E-cat | 0 | harbord-spadina broadview-withrow |
"""


def routes():
    out = {}
    attach()
    corners()
    for l in ROUTES.strip().split('\n'):
        head, *alt = l.split('||')
        i, m, *spec = [s.strip() for s in head.split('|', 3)]
        want = float(m)
        short = False
        for pts, st in [spec] + [[s.strip() for s in a.split('|', 1)] for a in alt]:
            ids = pts.split()
            rx = [s.strip() for s in st.split(';')] if st else None
            r = solve(ids, rx) if all(AT[p] for p in ids) else None
            if r:
                break
            short = True
        if not r:
            print(f'  !! {i}: no route')
            out[i] = {'m': want, 'via': ids}
            continue
        L, path, cs = r
        via = [(0, ids[0])]
        for k, p in cs:
            c = corner(real_name(rx[k - 1], p), real_name(rx[k], p), p)
            if c != via[-1][1] and not (c == ids[-1] and ids[0] != ids[-1]):
                via.append((path.index(next(n for n in path if P[n] == p)), c))
        for p in ids[1:-1]:
            if p not in [v for _, v in via]:
                via.append((next(j for j, n in enumerate(path) if n in AT[p]), p))
        via = [v for _, v in sorted(via, key=lambda t: t[0])] + [ids[-1]]
        via = [v for j, v in enumerate(via) if not j or v != via[j - 1]]
        fast = sum(
            next(l for m_, e, l in OUT[a] if m_ == b)
            for a, b in zip(path, path[1:])
            if a != b and any(m_ == b and e.cls == 0 for m_, e, l in OUT[a])
        )
        out[i] = {'m': round(L), 'via': via}
        if fast > 200:
            out[i]['fast'] = round(fast)
        if short:  # not the dossier's route: its map is larger. Medal times are scaled with d and dfast
            out[i].update(short=1, d=round(want))
            f = {'M07': 10876, 'T06': 10876, 'R05': 9600, 'R13': 12400}.get(i, 0)
            if f:
                out[i]['dfast'] = f
        print(
            f'  {i:10s} {L:7.0f} m   dossier {want:6.0f}   {" > ".join(via)}'
            + ('' if not want or abs(L - want) < max(60, 0.04 * want) else '   <<<< dossier differs')
        )
    return out


# ------------------------------------------------------------------------------------------------ tables and texts
clean = lambda t: re.sub(r' *\(est\.\)', '', t).replace('**', '').strip()
quote = lambda t: re.sub(r'^["“]|["”]$', '', clean(t))


def stars(t):
    return [int(re.sub(r'\D', '', v)) for v in t.split('/')]


def xz(t):
    return [w(*m) for m in LL.findall(t)]


# hour, day of the year, weather: from the words of the "When" column. No day = whatever day it is
RACE_TIME = {
    'R01': (2, 0, ''),
    'R02': (9.5, 109, 'clear'),
    'R03': (23.5, 0, ''),
    'R04': (5, 0, ''),
    'R05': (3, 0, 'clear'),
    'R06': (6.5, 288, 'fog'),
    'R07': (19.6, 120, 'clear'),
    'R08': (6, 172, 'clear'),
    'R09': (22, 0, ''),
    'R10': (15, 0, ''),
    'R11': (19.4, 196, 'clear'),
    'R12': (21, 0, 'wet'),
    'R13': (20.4, 172, 'clear'),
}


def events(R, P):
    S = section('## 6. Events', '## 7. Collectibles')
    E = {}
    E['rivals'] = [
        {'name': n.split(',')[0].strip(), 'who': n, 'car': c, 'style': st, 'line': l}
        for n, c, st, l in table(S, '**Rivals**')
    ]
    E['races'] = [
        {
            'id': i,
            'name': n,
            'streets': st,
            'medals': [secs(v) for v in g.split('/')],
            'laps': int(m.split('×')[0]) if '×' in m else 1,
            'when': [v for v in RACE_TIME[i]],
            'note': note,
        }
        for i, n, _, st, m, g, note in table(S, '### Street races')
    ]
    E['trials'] = [
        {
            'id': i,
            'name': n,
            'medals': [secs(v.split('(')[0]) for v in g.split('/')[:3]],
            'laps': int(m.split('×')[0]) if '×' in m else 1,
        }
        for i, n, _, m, g in table(S, '### Time trials')
    ]
    for e in E['races'] + E['trials']:
        if e['laps'] > 1:
            R[e['id']]['laps'] = e['laps']  # the length of a route is one lap
    E['traps'] = [
        {
            'name': n,
            'x': xz(ll)[0][0],
            'z': xz(ll)[0][1],
            'dir': d,
            'runup': 0 if r == 'any' else int(num(r)),
            'stars': stars(st),
            'line': quote(l),
        }
        | ({'slow': 1} if 'reversed' in n else {})
        for n, ll, d, r, st, l in table(S, '### Speed traps')
    ]
    for t in E['traps']:
        t['name'] = clean(t['name'].replace(', **reversed**', ''))
    E['zones'] = [
        {'name': n, 'a': xz(p)[0], 'b': xz(p)[1], 'm': int(num(m)), 'stars': stars(st)}
        for n, p, m, st in table(S, '### Speed zones')
    ]
    E['drifts'] = [
        {
            'name': n,
            'where': wh,
            'at': xz(ll),
            'turn': t,
            'm': sum(int(v) for v in re.findall(r'\d+', m)),
            'r': int(re.findall(r'\d+', r)[0]),
        }
        for n, wh, ll, t, m, r, _ in table(S, '### Drift zones')
    ]
    KIND = {
        'SPOIL PILE': 'ramp',
        'GRANDSTAND, LEFT BEHIND': 'ramp',
        'PARALLEL PARKING, WITH AN AUDIENCE': 'park',
        'GREEN WAVE': 'wave',
    }
    E['jumps'] = [
        {'name': n, 'where': wh, 'at': xz(ll), 'what': clean(t), 'kind': KIND.get(n, 'crest')}
        for n, wh, ll, t, _ in table(S, '### Jumps and stunts')
    ]
    E['errands'] = [{'name': n, 'where': wh, 'job': j, 'target': t} for n, wh, j, t in table(MD, '## 5. Errands')]
    skill = section('### Skill labels', '## 7. Collectibles')
    lab = lambda k: [
        clean(re.sub(r'^\d+ ', '', v.strip().rstrip('.')))
        for v in re.search(r'\*\*' + k + r'\*\*(?: \([^)]*\))? ([^\n]*?)(?:\. \*\*|\.\n)', skill).group(1).split('·')
    ]
    E['skills'] = {k: lab(k) for k in ('drift', 'near-miss', 'speed', 'air', 'clean', 'smash', 'streetcar-slalom')}
    for k, n in (
        ('races', 13),
        ('trials', 6),
        ('traps', 16),
        ('zones', 8),
        ('drifts', 14),
        ('jumps', 10),
        ('errands', 8),
        ('rivals', 7),
    ):
        assert len(E[k]) == n, (k, len(E[k]))
    return E


def finds():
    S = section('## 7. Collectibles', '### Living jokes')
    F = {'finds': []}
    for i, n, ll, c in table(S, '### Finds'):
        x, z = xz(ll)[0]
        season = re.search(r' \*Dec–Apr: empty spot, card reads "([^"]+)"\*', c)
        F['finds'].append(
            {'id': i, 'name': n, 'x': x, 'z': z, 'card': c[: season.start()] if season else c}
            | ({'winter': season.group(1)} if season else {})
        )
    lost = S[S.index('**LOST ARTICLES.**') : S.index('**DEVELOPMENT NOTICE.**')].split('\n')[1]
    F['lost'] = [
        {'what': re.sub(r'^\s*- ', '', re.sub(LL, '', t)).strip(' .'), 'x': xz(t)[0][0], 'z': xz(t)[0][1]}
        for t in lost.split(' · ')
    ]
    F['notices'] = [
        {'n': int(n), 'where': wh, 'x': w(a, o)[0], 'z': w(a, o)[1], 'text': t}
        for n, wh, a, o, t in re.findall(r'\((\d+)\) ([^:]*?) (43\.\d+),(-79\.\d+): "([^"]+)"', S)
    ]
    assert len(F['finds']) == 58 and len(F['lost']) == 12 and len(F['notices']) == 12, [len(v) for v in F.values()]
    return F


def hoods():
    out = []
    over = 0
    for l in section('## 12. Neighbourhoods', '## 13. How').split('```')[1].strip().split('\n'):
        if l.startswith('#'):
            over = 1
            continue
        n, tag, poly = [v.strip() for v in l.split('|')]
        out.append(
            {'name': n, 'tag': tag, 'poly': [round(v) for p in LL.findall(poly) for v in w(*p)]}
            | ({'over': 1} if over else {})
        )
    assert len(out) == 65, len(out)
    return out


def text():
    S = section('## 8. Radio', '## 9. Street-level')
    T = {'stations': [], 'facts': []}
    for name, tag, head, body in re.findall(
        r'\n\*\*([A-Z][A-Z0-9 ,.-]+)\*\* · \*([^*]+)\*([^\n]*)\n(.*?)(?=\n\n)', S, re.S
    ):
        links = [m for m in re.findall(r'^\d+\. (.*)$', body, re.M)]
        sp = re.search(r'^- \*([^*]+):\*\*? ?(.*)$', body, re.M)
        T['stations'].append(
            {
                'name': name,
                'tag': tag,
                'host': re.search(r'(?:Host|Hosts) ([A-ZÀ-Ý -]+[A-ZÀ-Ý])', head).group(1),
                'links': links,
                'special': {'when': sp.group(1), 'line': sp.group(2)},
            }
        )
    T['callbacks'] = {
        m: [who, line]
        for m, who, line in re.findall(r'^- (M\d\d) ([A-Z ]+): (.*)$', S[S.index('**Callbacks**') :], re.M)
    }
    T['facts'] = [
        re.sub(r' \[[^\]]*\]$', '', m)
        for m in re.findall(r'^\d+\. (.*)$', section('## 10. Loading-screen facts', '## 11.'), re.M)
    ]
    T['fail'], T['opening'] = [
        re.findall(r'"([^"]+)"', re.search(rf'\*\*Bev on {what}\*\*[^\n]*', MD).group(0))
        for what in ('failure', 'the phone')
    ]
    assert (
        len(T['stations']) == 4
        and all(len(s['links']) == 10 for s in T['stations'])
        and len(T['callbacks']) == 8
        and len(T['facts']) == 37
        and len(T['fail']) == 6
        and len(T['opening']) == 2
    ), (
        len(T['stations']),
        [len(s['links']) for s in T['stations']],
        len(T['callbacks']),
        len(T['facts']),
        len(T['fail']),
    )
    return T


SAYS = re.compile(r"(?:^|(?<= ))((?:[A-ZÀ-Ý][A-ZÀ-Ý'.]*)(?: [A-ZÀ-Ý][A-ZÀ-Ý'.]*)*): ")
# What the runner has to know about each mission besides its words: who calls, start, routes, metric, unit, medals
# (gold, silver, bronze), how many missions open it
RULES = {
    'M01': ('Bev', 'bay-front', ['M01'], 'score', '°C', (63, 61, 58.5), 0),
    'M04': ('Chidi Okafor', 'moss-park-arena', ['M04'], 'time', '', (223, 250, 286), 0),
    'M05': (
        'Pri Sandhu-Leclair',
        'fort-york-dan-leckie',
        ['M05a', 'M05b', 'M05c'],
        'score',
        '$',
        (461000, 453000, 444000),
        0,
    ),
    'M02': ('Ms. Obi', 'queen-strachan', ['M02a', 'M02b', 'M02c', 'M02d', 'M02e'], 'score', 's', (150, 110, 0), 2),
    'M06': ('Gilles Arsenault', 'harbord-spadina', ['M06a', 'M06b'], 'time', '', (241, 272, 311), 2),
    'M12': ('Baz Fenwick', 'bay-queen', ['M12'], 'score', 's', (75, 60, 45), 2),
    'M03': ('Bev', 'yonge-bloor', ['M03a', 'M03b', 'M03c', 'M03d'], 'time', '', (360, 406, 465), 5),
    'M08': ('Yusuf at 311', 'queens-quay-simcoe', ['M08'], 'score', 'calm', (80, 60, 35), 5),
    'M10': ('Anaïs and Theo', 'augusta-nassau', ['M10'], 'time', '', (365, 405, 450), 5),
    'M07': ('Wes', 'liberty-dufferin', ['M07'], 'time', '', (234, 267, 310), 8),
    'M09': ('Mrs. Lam', 'gerrard-broadview', ['M09a', 'M09b'], 'score', 'dumplings', (18, 15, 10), 8),
    'M11': ('Marva Joseph', 'bathurst-college', ['M11'], 'score', '%', (95, 85, 70), 8),
    'M13': ('Lorne Pickersgill', 'church-carlton', ['M13'], 'score', 'waves', (40, 25, 12), 8),
    'M14': ('Shauna Kirkwood', 'bathurst-dupont', ['M14a', 'M14b', 'M14c'], 'time', '', (307, 365, 438), 11),
    'M15': ('Jun Villanueva', 'queen-spadina', ['M15'], 'time', '', (110, 128, 163), 11),
    'M16': ('Dores Medeiros', 'bathurst-college', ['M16'], 'score', 'points', (90, 75, 60), 11),
    'M17': ('Bev', 'york-front', ['M17a', 'M17b', 'M17c'], 'score', 'points', (270, 220, 160), 14),
}


def story():
    """Section 4 as data. A cue may hold several speakers; a line may hold a second cue."""
    out = {}
    for b in re.split(r'\n### (?=M\d\d )', section('## 4. Story missions', '## 5. Errands'))[1:]:
        i, sl, title = re.match(r'(M\d\d) `([^`]+)` · (.+)', b).groups()
        blurb, facts = re.search(r'^\*(.+?)\* · (.+)$', b, re.M).groups()
        num = lambda rx: (lambda m: float(m.group(1).replace('−', '-')) if m else None)(re.search(rx, facts))
        m = {
            'slug': sl,
            'title': title.strip(),
            'blurb': blurb,
            'hour': num(r'hour ([\d.]+)'),
            'doy': num(r'doy (\d+)'),
            'weather': re.search(r'\b(clear|cloudy|overcast|rain|wet|snow|fog)\b', facts).group(1),
        }
        if num(r'([−\d]+) °C') is not None:
            m['temp'] = num(r'([−\d]+) °C')
        m['reward'] = clean(re.search(r'\*\*Reward\*\* ([^\n]+)', b).group(1)).rstrip('.')
        m['hud'] = [
            t
            for h in re.findall(r'HUD(?: clock is)?:? ([^\n]*)', b)
            for t in re.findall(r'"([^"]+)"', h.split('Medals')[0])
        ]
        m['lines'] = L = {}
        for row in re.findall(r'^- (`.+)$', b, re.M):
            for cue, body in re.findall(r'`([^`]+)` ([^`]*)', row):
                parts = SAYS.split(body.strip())
                assert parts[0] == '' and len(parts) > 2, (i, cue, parts)
                assert cue not in L, (i, cue)
                L[cue] = [[w, t.strip()] for w, t in zip(parts[1::2], parts[2::2])]
        who, start, rts, metric, unit, (g, sv, b3), at = RULES[i]
        m |= {
            'giver': who,
            'start': start,
            'routes': rts,
            'metric': metric,
            'unit': unit,
            'medals': {'gold': g, 'silver': sv, 'bronze': b3},
            'unlockAt': at,
        }
        m['doy'] = int(m['doy'])
        out[i] = m
    assert len(out) == 17 and sum(len(l) for m in out.values() for c in m['lines'].values() for l in [c]) > 180, len(
        out
    )
    return out


if __name__ == '__main__':
    if sys.argv[1:] == ['words']:
        dump('hoods.json', hoods())
        dump('text.json', text())
        dump('lines.json', story())
        sys.exit()  # copy only, no streets
    R = routes()
    used = {q['_ll'].replace(' ', '') for q in places.values() if '_ll' in q}
    miss = [
        m.group(0)
        for m in LL.finditer(section('## 4. Story missions', '### Speed traps'))
        if m.group(0).replace(' ', '') not in used
    ]
    print('coordinates of sections 4-6 without a place:', miss)
    for q in places.values():
        q.pop('_ll', None)
    E = events(R, places)
    dump('places.json', places)
    dump('routes.json', R)
    dump('events.json', E)
    dump('finds.json', finds())
    dump('hoods.json', hoods())
    dump('text.json', text())
    dump('lines.json', story())
