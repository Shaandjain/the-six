"""Transit: over which lanes every streetcar line runs, where vehicles stop and people wait, and the lines for the map. Used by graph.py.
Stops are OpenStreetMap's, moved with their street. Which buses stop where is known for some; the rest take the routes of the street they stand on."""

import heapq
from world_common import *
from net import Warp

RED = '#da291c'
# ref, name, colour, the way there as points on the track with the direction of travel. The way back runs through the
# same points the other way round.
STREETCARS = [
    (
        '501',
        'Queen',
        [(-4060, 9, 'E'), (-2660, 32, 'E'), (-1100, 53, 'E'), (900, 47, 'E'), (2080, 42, 'E'), (2720, 40, 'E')],
    ),
    ('503', 'Kingston Rd', [(-250, 425, 'E'), (900, 427, 'E'), (2100, 60, 'E'), (2720, 40, 'E')]),
    ('504', 'King', [(-4060, 385, 'E'), (-2600, 408, 'E'), (-1100, 398, 'E'), (900, 427, 'E'), (1830, 600, 'S')]),
    (
        '504',
        'King',
        [
            (-4060, 385, 'E'),
            (-1100, 398, 'E'),
            (900, 427, 'E'),
            (2100, 60, 'E'),
            (2650, -300, 'N'),
            (2700, -1290, 'N'),
            (2540, -1900, 'N'),
        ],
    ),
    (
        '505',
        'Dundas',
        [
            (-4010, -875, 'E'),
            (-3126, -567, 'E'),
            (-1100, -430, 'E'),
            (900, -370, 'E'),
            (2400, -330, 'E'),
            (2700, -1290, 'N'),
            (2540, -1900, 'N'),
        ],
    ),
    (
        '506',
        'Carlton',
        [(-4060, -1190, 'E'), (-1100, -1020, 'E'), (900, -955, 'E'), (1900, -745, 'E'), (2740, -733, 'E')],
    ),
    ('509', 'Harbourfront', [(-150, 1335, 'W'), (-1500, 1337, 'W'), (-2300, 1200, 'W'), (-3200, 940, 'W')]),
    (
        '510',
        'Spadina',
        [(-150, 1335, 'W'), (-1000, 1333, 'W'), (-1255, 600, 'N'), (-1252, -800, 'N'), (-1250, -1800, 'N')],
    ),
    ('511', 'Bathurst', [(-1888, -1950, 'S'), (-1899, 300, 'S'), (-2300, 1200, 'W'), (-3200, 940, 'W')]),
]
FLIP = {'E': 'W', 'W': 'E', 'N': 'S', 'S': 'N'}
DIR = {'N': (0, -1), 'S': (0, 1), 'E': (1, 0), 'W': (-1, 0)}
# bus routes by the street their stops stand on, night routes last
BUSES = {
    'Bathurst Street': '7',
    'Bay Street': '19',
    'Dufferin Street': '29 929',
    'Ossington Avenue': '63',
    'Avenue Road': '13',
    "Queen's Park": '13',
    "Queen's Park Crescent East": '13',
    "Queen's Park Crescent West": '13',
    'University Avenue': '13',
    'Wellesley Street East': '94',
    'Wellesley Street West': '94',
    'Harbord Street': '94',
    'Sherbourne Street': '75',
    'Parliament Street': '65',
    'Dupont Street': '26',
    'Davenport Road': '127',
    'Spadina Road': '127',
    'Christie Street': '126',
    'Mount Pleasant Road': '74',
    'Jarvis Street': '141',
    'Broadview Avenue': '8 62',
    'Queens Quay East': '114',
    'River Street': '121',
    'Cherry Street': '121',
    'The Esplanade': '121',
    'Front Street East': '121',
    'Commissioners Street': '121',
    'Strachan Avenue': '63',
    'Yonge Street': '97 320',
    'Church Street': '320',
    'Bloor Street West': '300',
    'Bloor Street East': '300',
    'Danforth Avenue': '300',
    'Queen Street West': '301',
    'Queen Street East': '301',
    'King Street West': '304',
    'King Street East': '304',
    'College Street': '306',
    'Carlton Street': '306',
    'Spadina Avenue': '310',
    'Rosedale Valley Road': '82',
    'Glen Road': '82',
    'South Drive': '82',
    'Pape Avenue': '72',
    'Gerrard Street East': '306',
}


class Network:
    """Streetcar lanes as a graph for shortest paths."""

    def __init__(s, lanes):
        s.L = [l for l in lanes if l.kind in (1, 2)]
        s.i = {id(l): k for k, l in enumerate(s.L)}
        s.line = [shapely.LineString(l.p[:, :2]) for l in s.L]
        s.tree = shapely.STRtree(s.line)
        s.len = [q.length for q in s.line]
        s.nxt = [[s.i[id(t)] for t in l.nxt if id(t) in s.i] for l in s.L]

    def near(s, x, z, dir, reach=60.0):
        """Lane that passes the point in this direction."""
        P = shapely.Point(x, z)
        d = np.array(DIR[dir])
        best = None
        for k in s.tree.query(P, predicate='dwithin', distance=reach):
            u = s.line[k].project(P)
            g = at(s.L[k].p[:, :2], [max(u - 1, 0), min(u + 1, s.len[k])])
            f = unit(g[1] - g[0]) @ d
            q = s.line[k].distance(P) + 40 * (1 - f)
            if f > 0.5 and (best is None or q < best[0]):
                best = q, k
        return None if best is None else best[1]

    def path(s, a, b):
        D, prev, todo = {a: 0.0}, {}, [(0.0, a)]
        while todo:
            d, k = heapq.heappop(todo)
            if k == b:
                out = [b]
                [out.append(prev[out[-1]]) for _ in iter(lambda: out[-1] != a, False)]
                return out[::-1]
            if d > D[k]:
                continue
            for t in s.nxt[k]:
                e = d + s.len[t]
                if e < D.get(t, 1e9):
                    D[t] = e
                    prev[t] = k
                    heapq.heappush(todo, (e, t))

    def run(s, pts, say=lambda *a: None):
        K = [s.near(*p) for p in pts]
        out = []
        for p, k in zip(pts, K):
            k is None and say('  no track at', p)
        K = [k for k in K if k is not None]
        for a, b in zip(K, K[1:]):
            q = s.path(a, b)
            if q is None:
                say('  no way from', s.line[a].centroid, 'to', s.line[b].centroid)
                return out
            out += q[len(out) > 0 :]
        if not out:
            return out
        while len(s.nxt[out[-1]]) == 1 and s.nxt[out[-1]][0] not in out:
            out.append(s.nxt[out[-1]][0])  # on to the end of the map
        back = {}
        [back.setdefault(t, []).append(k) for k, v in enumerate(s.nxt) for t in v]
        while len(back.get(out[0], ())) == 1 and back[out[0]][0] not in out:
            out.insert(0, back[out[0]][0])
        return out


def subway(warp):
    """Lines 1 and 2, the rail corridor and the ferries as plain polylines."""
    out = []
    G = collections.defaultdict(list)
    near = shapely.box(*np.array(REGION.bounds) + (-900, -900, 900, 900))
    for _, t, q, _ in ways('rail'):
        nm = t.get('name', '')
        if t.get('railway') == 'subway' and nm.startswith('Line') and not t.get('service'):
            G[nm[:6]].append(q)
        elif (
            t.get('railway') == 'rail'
            and not t.get('service')
            and nm
            in (
                'Union Station Rail Corridor',
                'Oakville Subdivision',
                'Kingston Subdivision',
                'GO Transit - Bala Subdivision',
                'Weston Subdivision',
            )
        ):
            G[nm].append(q)

    def thin(lines, gap):
        """Two or more parallel tracks -> one line: longest first, whatever runs beside a longer one goes."""
        m = shapely.get_parts(
            shapely.line_merge(shapely.union_all([shapely.LineString(np.round(q, 2)) for q in lines]))
        )
        keep = []
        for l in sorted(m, key=lambda l: -l.length):
            r = shapely.difference(l, shapely.union_all([shapely.buffer(k, gap) for k in keep])) if keep else l
            keep += [p for p in shapely.get_parts(r) if p.length > 150]
        return [
            np.array(p.simplify(1.0).coords)
            for l in keep
            for p in shapely.get_parts(l.intersection(near))
            if p.length > 80
        ]

    out.append((dict(ref='1', name='Yonge-University', kind='subway', color='#f8c300'), thin(G['Line 1'], 30)))
    out.append((dict(ref='2', name='Bloor-Danforth', kind='subway', color='#00923f'), thin(G['Line 2'], 30)))
    rail = [q for k, v in G.items() if not k.startswith('Line') for q in v]
    out.append((dict(ref='GO', name='GO Transit', kind='rail', color='#3d8b37'), thin(rail, 45)))
    from importlib import import_module

    out.append(
        (dict(ref='Ferry', name='Toronto Islands', kind='ferry', color='#2f7fb5'), import_module('global').ferry())
    )
    return out


def curb(road, p, t, reach=26.0):
    """From a point on the street to the right-hand curb: distance along the right normal to where the pavement ends."""
    r = rot(t)
    ray = shapely.LineString([p, p + r * reach])
    out = [road.q[k].intersection(ray) for k in road.tree.query(ray, predicate='intersects')]
    ivs = sorted(
        (ray.project(shapely.Point(g.coords[0])), ray.project(shapely.Point(g.coords[-1])))
        for q in out
        for g in getattr(q, 'geoms', [q])
        if g.geom_type == 'LineString'
    )
    d = 0.0
    for a, b in ivs:
        a, b = sorted((a, b))
        if a > d + 0.3:
            break
        d = max(d, b)
    return d


def build(n, G, say=print):
    """Fills G.runs {ref: [there, back]}, G.stops and G.lines."""
    warp = Warp.load()
    net = Network(G.lanes)
    road = Area(G.plan.S)
    G.stops = []
    on = collections.defaultdict(set)
    G.lines = []
    for ref, name, pts in STREETCARS:
        runs = [net.run(pts, say), net.run([(x, z, FLIP[d]) for x, z, d in pts[::-1]], say)]
        [on[k].add(ref) for r in runs for k in r]
        same = next((v for q, v in G.lines if q['ref'] == ref), None)
        new = [[net.L[k] for k in r] for r in runs if r]
        if same is None:
            G.lines.append((dict(ref=ref, name=name, kind='streetcar', color=RED), new))
        else:
            same += new
    nodes = [(e['tags'], osm_xz(np.array([[e['lat'], e['lon']]]))[0]) for e in osm('nodes') if e.get('tags')]
    plat = [
        shapely.LineString(warp(q))
        for _, t, q, _ in ways('rail')
        if t.get('railway') == 'platform' and t.get('layer', '0') == '0'
    ]
    ptree = shapely.STRtree(plat)
    done = []
    edges = [e for e in n.edges if e.cls <= C_LOCAL]
    etree = shapely.STRtree([shapely.LineString(e.xz) for e in edges])

    def side(P):
        e = edges[int(etree.nearest(shapely.Point(P)))]
        l = shapely.LineString(e.xz)
        u = l.project(shapely.Point(P))
        g = at(e.xz, [max(u - 1, 0), min(u + 1, l.length)])
        return e, float(u), 1 if cross(g[1] - g[0], P - g[0]) > 0 else -1

    for t, p in nodes:  # streetcars
        if t.get('railway') != 'tram_stop' or t.get('layer', '0')[0] == '-' or t.get('level', '0')[0] == '-':
            continue
        p = warp(p[None])[0]
        q = shapely.Point(p)
        k = net.tree.query_nearest(q, max_distance=4.5, all_matches=False)
        if not len(k):
            continue
        k = int(k[0])
        l = net.L[k]
        s = net.line[k].project(q) + 1.5
        if l.stop >= 0 and 0 < net.len[k] - l.stop - s < 24:
            s = net.len[k] - l.stop - 0.6
        if l.from_ is not None and l.from_.stop >= 0 and s < 16:
            l = l.from_
            k = net.i[id(l)]
            s = net.len[k] - l.stop - 0.6  # marked just past the line: the car waits before it
        s = float(np.clip(s, 0.5, net.len[k] - 0.3))
        if any(a is l and abs(b - s) < 24 for a, b in done) or not on[k]:
            continue
        done.append((l, s))
        g = at(l.p[:, :2], [max(s - 4.5, 0), max(s - 3.5, 1)])
        d = unit(g[1] - g[0])
        f = g[0]
        w = ptree.query(shapely.Point(f), predicate='dwithin', distance=6.0) if len(plat) else []
        own = l.kind == 1
        off = 2.2 if own and len(w) else curb(road, f, d) + 0.9
        pos = f + rot(d) * off
        e, u, sg = side(f + rot(d) * 1.0)
        G.stops.append(
            dict(
                pos=pos,
                y=float(np.interp(s, cum(l.p[:, :2]), l.p[:, 2])) + 0.15,
                yaw=yaw_of(-rot(d)),
                name=t.get('name', ''),
                refs=' '.join(sorted(on[k])),
                kind=0,
                lane=l,
                s=s,
                edge=e.id,
                u=u,
                side=sg,
                own=own and len(w) > 0,
                shelter=t.get('shelter') == 'yes',
                id=t.get('ref', ''),
            )
        )
    cars = [l for l in G.lanes if l.kind in (0, 2) and l.from_ is None and l.road.cls > C_RAMP]
    line = [shapely.LineString(l.p[:, :2]) for l in cars]
    tree = shapely.STRtree(line)
    for t, p in nodes:  # buses: the pole stands on the sidewalk to the right of the lane
        if (
            t.get('highway') != 'bus_stop'
            or t.get('layer', '0')[0] == '-'
            or t.get('covered') == 'yes'
            and 'Station' in t.get('name', '')
        ):
            continue
        p = warp(p[None])[0]
        P = shapely.Point(p)
        best = None
        if any(shapely.Point(q['pos']).distance(P) < 9 for q in G.stops):
            continue
        for k in tree.query(P, predicate='dwithin', distance=11.0):
            s = line[k].project(P)
            g = at(cars[k].p[:, :2], [max(s - 1, 0), min(s + 1, line[k].length)])
            d = unit(g[1] - g[0])
            far = line[k].distance(P)
            if cross(d, p - g[0]) > 0.3 and (best is None or far < best[0]):
                best = far, k, s, d, g.mean(0)
        if best is None:
            continue
        _, k, s, d, f = best
        l = cars[k]
        s = (
            min(s + 1.2, line[k].length - max(l.stop, 0) - 1.0)
            if l.stop < 0 or line[k].length - l.stop - s > 0
            else line[k].length - l.stop - 0.6
        )
        if s < 2:
            continue
        off = max(curb(road, f, d) + 0.9, float((p - f) @ rot(d)))
        e, u, sg = side(f + rot(d) * 1.0)
        refs = (
            ' '.join(t['route_ref'].replace(',', ';').replace(' ', '').split(';'))
            if t.get('route_ref')
            else BUSES.get(l.road.name, BUSES.get(e.name, ''))
        )
        G.stops.append(
            dict(
                pos=f + rot(d) * off,
                y=float(np.interp(s, cum(l.p[:, :2]), l.p[:, 2])) + 0.15,
                yaw=yaw_of(-rot(d)),
                name=t.get('name', ''),
                refs=refs,
                kind=1,
                lane=l,
                s=float(s),
                edge=e.id,
                u=u,
                side=sg,
                own=False,
                shelter=t.get('shelter') == 'yes',
                id=t.get('ref', ''),
            )
        )
    G.lines += subway(warp)
    say(
        len(G.stops),
        'stops,',
        ', '.join(
            f'{q["ref"]} {" + ".join(str(round(sum(l.L for l in r) / 1e3, 1)) for r in v)} km'
            for q, v in G.lines
            if q['kind'] == 'streetcar'
        ),
    )


def reserve(G):
    return [
        (q['edge'], q['u'], q['side'], 33.0 if q['kind'] == 0 else 24.0) for q in G.stops if not q['own']
    ]  # curb to keep free of parked cars


def entrances(walk):
    """Subway and GO entrances on the corners beside each station, facing the street. walk = arrays of world_walk."""
    P = walk['walk_pos'].astype(float)
    side = np.unique(walk['walk_ab'][walk['walk_kind'] == 0])
    T = cKDTree(P[side][:, [0, 2]])
    out = []
    for e in osm('nodes'):
        t = e.get('tags', {})
        go = t.get('network') == 'GO Transit' or 'Union Station' in t.get('name', '')
        if t.get('railway') != 'station' or not (t.get('station') == 'subway' or go) or not t.get('name'):
            continue
        x = osm_xz(np.array([[e['lat'], e['lon']]]))[0]
        if not REGION.contains(shapely.Point(x)):
            continue
        k = [side[i] for i in T.query_ball_point(x, 75.0)] or [side[T.query(x)[1]]]
        pick = []
        for i in sorted(k, key=lambda i: math.hypot(*(P[i][[0, 2]] - x))):
            if all(math.hypot(*(P[i][[0, 2]] - P[j][[0, 2]])) > 24 for j in pick):
                pick.append(i)
            if len(pick) == (4 if -760 < x[0] < 300 and -1100 < x[1] < 800 else 2):
                break
        for i in pick:
            d = x - P[i][[0, 2]]
            out.append(
                dict(
                    pos=P[i][[0, 2]],
                    y=P[i][1],
                    yaw=yaw_of(d / max(math.hypot(*d), 1e-6)),
                    name=t['name'] + ('' if 'Station' in t['name'] else ' Station'),
                    refs='GO'
                    if go
                    else '1 2'
                    if t['name'] in ('St. George', 'Spadina', 'Bloor-Yonge')
                    else '2'
                    if t['name']
                    in (
                        'Bay',
                        'Sherbourne',
                        'Castle Frank',
                        'Broadview',
                        'Christie',
                        'Ossington',
                        'Dufferin',
                        'Bathurst',
                    )
                    else '1',
                    kind=3 if go else 2,
                    lane=None,
                    s=-1.0,
                )
            )
    out.append(
        dict(
            pos=np.array([96.0, 1430.0]),
            y=1.5,
            yaw=math.pi,
            name='Jack Layton Ferry Terminal',
            refs='Ferry',
            kind=4,
            lane=None,
            s=-1.0,
        )
    )
    return out


def arrays(G, stops, st):
    f = np.float32
    meta, K, rows = [], [], []
    for i, (q, v) in enumerate(G.lines):
        q = dict(q)
        if q['kind'] == 'streetcar':
            q['runs'] = [[l.id for l in r] for r in v]
            v = [simplify(np.concatenate([l.p for l in r])[:, :3], 0.3, 60.0)[:, [0, 2, 1]] for r in v]
        else:
            v = [np.c_[p[:, 0], np.zeros(len(p)), p[:, 1]] for p in v]
        meta.append(q)
        K += [i] * len(v)
        rows += v
    at_ = np.r_[0, np.cumsum([len(r) for r in rows])].astype(np.uint32)
    a = dict(track_line=np.array(K, np.uint16), track_at=at_, track_pts=np.concatenate(rows).astype(f))
    a['stop_pos'] = np.array([(*q['pos'], q['y'], q['yaw']) for q in stops], f)[:, [0, 2, 1, 3]]
    a['stop_name'] = np.array([st(q['name']) for q in stops], np.uint32)
    a['stop_refs'] = np.array([st(q['refs']) for q in stops], np.uint32)
    a['stop_kind'] = np.array([q['kind'] for q in stops], np.uint8)
    a['stop_lane'] = np.array([-1 if q['lane'] is None else q['lane'].id for q in stops], np.int32)
    a['stop_s'] = np.array([q['s'] for q in stops], f)
    a['_stop_shelter'] = np.array([q.get('shelter', False) for q in stops], np.uint8)
    return a, meta  # names with _ are for props.py only
