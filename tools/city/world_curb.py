"""Who uses the curb lane: cars parked outside the rush hour, cafe patios, food trucks, bike share docks and road works. graph.py takes the lane out of the traffic there and keeps parking places away from the rest, props.py puts the things up.
Same network, same answer: both call uses()."""

from world_common import *
from world_table import parked
from net import Warp

# streets with patios: share of the restaurants, cafes and bars that have one at the curb
PATIOS = {
    'King Street West': 0.85,
    'Queen Street West': 0.6,
    'Ossington Avenue': 0.85,
    'College Street': 0.7,
    'Dundas Street West': 0.5,
    'Church Street': 0.8,
    'Yorkville Avenue': 0.5,
    'Cumberland Street': 0.4,
    'Baldwin Street': 0.6,
    'Elm Street': 0.5,
    'Augusta Avenue': 0.5,
    'Kensington Avenue': 0.4,
    'Bloor Street West': 0.3,
    'Danforth Avenue': 0.5,
    'Front Street East': 0.4,
    'Wellington Street East': 0.4,
    'The Esplanade': 0.5,
    'Queen Street East': 0.4,
    'Parliament Street': 0.35,
    'Harbord Street': 0.5,
    'Portland Street': 0.5,
    'John Street': 0.4,
    'Mercer Street': 0.5,
    'Duncan Street': 0.4,
    'Peter Street': 0.3,
    'Carlton Street': 0.35,
    'Gerrard Street East': 0.3,
    'King Street East': 0.4,
    'Liberty Street': 0.4,
    'Market Street': 0.5,
    'Wellesley Street East': 0.3,
    'Broadview Avenue': 0.3,
}
EAT = ('restaurant', 'cafe', 'bar', 'pub')
# rows of food trucks: street, a point on the side where they stand, how many
TRUCKS = (
    ('Queen Street West', -110, 40, 4),
    ('University Avenue', -470, -820, 2),
    ('University Avenue', -408, -880, 2),
    ('University Avenue', -470, -640, 1),
    ('Front Street West', -640, 700, 2),
    ('Bremner Boulevard', -700, 880, 1),
    ('Bay Street', -30, 900, 1),
    ('Queens Quay West', -330, 1190, 1),
    ('Hoskin Avenue', -900, -1500, 1),
    ('St. George Street', -960, -1320, 3),
    ('Wellesley Street West', -480, -1330, 1),
)
OPEN_IN, OPEN_OUT, TAPER = (
    27.0,
    35.0,
    13.0,
)  # metres of curb lane left to the traffic behind and before a signal; length over which it merges
WORKS = 44  # road works in the whole city
CORE_BOX = box(-1950, -1100, 1000, 1250)
HALF = {'patio': 4.4, 'truck': 5.2, 'bikes': 4.8}


class Uses:
    """closed {edge: [(side, u0, u1)]}: the lane at that curb is not for driving. things: dicts what ('patio', 'truck', 'bikes', 'works'), edge, side (+1 right of a -> b), u0, u1, own (works that close a lane which is open elsewhere)."""

    def __init__(s):
        s.closed, s.things = collections.defaultdict(list), []

    def at(s, e, sg, what=None):
        return [q for q in s.things if q['edge'] == e and q['side'] == sg and what in (None, q['what'])]


def outer(q, sg):
    """The strip at one curb of a section."""
    return q['strips'][-1 if sg > 0 else 0] if q['strips'] else ['', 0, '', 0.0, 0.0]


def parks(q, sg):
    """The parking strip on one side: at the curb, or floating outside a cycle track. None without one."""
    w = next((w for w in (q['strips'][::-1] if sg > 0 else q['strips']) if w[0] not in 'bB'), None)
    return w if w and w[0] == 'P' else None


def shuts(q, sg):
    """Is the strip at this curb an ordinary lane with another one beside it?"""
    w = outer(q, sg)
    return w[0] == 'D' and sum(v[0] in 'DT' and v[1] == w[1] for v in q['strips']) > 1


def runs(e, test):
    """Stretches of an edge whose sections pass a test."""
    out = []
    for q in e.sections:
        if test(q):
            out[-1:] = (
                [(out[-1][0], q['s1'])] if out and q['s0'] - out[-1][1] < 0.01 else [*out[-1:], (q['s0'], q['s1'])]
            )
    return out


def uses(n, plan):
    U = Uses()
    key = lambda v: int(n.node_cluster[v]) if n.node_cluster[v] >= 0 else -1 - int(v)
    lit = {
        key(v)
        for v in range(len(n.node_pos))
        if n.node_signal[v] >= 0 and n.signals[int(n.node_signal[v])]['kind'] == 'signal'
    }
    E = [e for e in n.edges if C_RAMP < e.cls <= C_LOCAL and not e.deck and e.id in plan.length]
    warp = Warp.load()
    ln = [shapely.LineString(e.xz) for e in E]
    tree = shapely.STRtree(ln)

    def where(p):
        """Street beside a point: edge, station, side."""
        P = shapely.Point(p)
        k = tree.query_nearest(P, max_distance=24.0, all_matches=False)
        if not len(k):
            return None
        e, l = E[int(k[0])], ln[int(k[0])]
        u = l.project(P)
        g = at(e.xz, [max(u - 1, 0), min(u + 1, l.length)])
        return e, u, 1 if cross(g[1] - g[0], p - g[0]) > 0 else -1

    # blocks from signal to signal behave alike
    up = {e.id: e.id for e in E}

    def find(i):
        while up[i] != i:
            up[i] = i = up[up[i]]
        return i

    ends = collections.defaultdict(list)
    [ends[key(v), e.name].append(e.id) for e in E for v in (e.a, e.b) if key(v) not in lit and e.name]
    for v in ends.values():
        for i in v[1:]:
            up[find(i)] = find(v[0])
    dr = lambda e, sg: 1 if e.oneway else sg

    def shut(e, sg):
        """Where the curb lane can go: up to the corners, but open behind and before a signal."""
        ta, tb = plan.trim.get(e.id, (0.0, 0.0))
        L = e.length
        first = dr(e, sg) > 0
        a = ta + (OPEN_IN if first else OPEN_OUT) if key(e.a) in lit else -9.0
        b = L - tb - (OPEN_OUT if first else OPEN_IN) if key(e.b) in lit else L + 9.0
        return [
            (p, q)
            for p, q in (
                (max(a, p if p > 0.1 else -9.0), min(b, q if q < L - 0.1 else L + 9.0))
                for p, q in runs(e, lambda q: shuts(q, sg))
            )
            if min(q, L) - max(p, 0) > (42 if p > 0 or q < L else 12)
        ]

    share = parked(n)
    for e in E:
        if (
            e.id in share and not e.oneway
        ):  # a block with parked cars has them along most of its curb, the next one may have none
            for sg in (1, -1):
                if np.random.default_rng((find(e.id), sg + 1, 5)).random() < share[e.id] * 1.12 and (q := shut(e, sg)):
                    U.closed[e.id] += [(sg, *w) for w in q]
    # what must stay clear: corners, crosswalks, drives, stops
    nodes = [e for e in osm('nodes') if e.get('tags')]
    stops = collections.defaultdict(list)

    def pick(f):
        k = [e for e in nodes if f(e['tags'])]
        return [(e['tags'], q) for e, q in zip(k, warp(osm_xz(np.array([(e['lat'], e['lon']) for e in k]))))]

    for t, p in pick(lambda t: t.get('railway') == 'tram_stop' or t.get('highway') == 'bus_stop'):
        if w := where(p):
            e, u, sg = w
            stops[e.id].append((u, sg, dr(e, sg)))

    def room(e, sg):
        """Free stretches of parking strip or closed curb lane."""
        ta, tb = plan.trim.get(e.id, (0.0, 0.0))
        L = e.length
        R = [(p, q) for p, q in runs(e, lambda q: parks(q, sg))] + [
            (p + TAPER if p > 0 else p, q - TAPER if q < L else q) for g, p, q in U.closed.get(e.id, ()) if g == sg
        ]
        bad = (
            [(-99, ta + 8), (L - tb - 8, L + 99)]
            + [(x['u'] - x['w'] / 2 - 3, x['u'] + x['w'] / 2 + 3) for x in plan.cross.get(e.id, ())]
            + [(u - w - 1.5, u + w + 1.5) for u, g, w in plan.drives.get(e.id, ()) if g == sg]
            + [(u - 26, u + 9) if d > 0 else (u - 9, u + 26) for u, g, d in stops[e.id] if g == sg]
            + [(q['u0'] - 1, q['u1'] + 1) for q in U.at(e.id, sg)]
        )
        for a, b in bad:
            R = [w for p, q in R for w in ((p, min(q, a)), (max(p, b), q)) if w[1] - w[0] > 2]
        return R

    add = lambda what, e, sg, a, b, **o: U.things.append(
        dict(what=what, edge=e.id, side=sg, u0=float(a), u1=float(b), **o)
    )
    # road works: in the curb lane, or with a lane closure of their own on wider streets
    rng = np.random.default_rng(1834)
    cand = []
    for e in E:
        if e.cls > C_TERTIARY or e.length < 75:
            continue
        for sg in (1, -1):
            free = [(a, b, False) for a, b in room(e, sg)] + (
                [(a + TAPER + 14, b - TAPER - 6, True) for a, b in shut(e, sg) if a > 0 and b < e.length]
                if e.id not in U.closed and e.cls <= C_SECONDARY and e.length > 130
                else []
            )
            for a, b, own in free:
                if b - a > 27:
                    w = min(b - a, rng.uniform(27, 56))
                    m = a + w / 2 + rng.random() * (b - a - w)
                    p = at(e.xz, [m])[0]
                    cand.append(
                        (
                            rng.random() + (0 if CORE_BOX.contains(shapely.Point(p)) else 0.55) - 0.03 * own,
                            e,
                            sg,
                            m - w / 2,
                            m + w / 2,
                            own,
                            p,
                        )
                    )
    done = []
    for _, e, sg, a, b, own, p in sorted(cand, key=lambda q: q[0]):
        if len(done) == WORKS:
            break
        if any(math.hypot(*(p - q)) < (340 if CORE_BOX.contains(shapely.Point(p)) else 800) for q in done):
            continue
        done.append(p)
        add('works', e, sg, a, b, own=own)
        if own:
            U.closed[e.id].append((sg, a - TAPER - 1, b + TAPER + 1))

    def slot(what, e, sg, u, reach):
        """The free place nearest to station u."""
        h = HALF[what]
        best = min(
            (
                (abs(np.clip(u, a + h, b - h) - u), float(np.clip(u, a + h, b - h)))
                for a, b in room(e, sg)
                if b - a >= 2 * h
            ),
            default=None,
        )
        if best and best[0] <= reach:
            add(what, e, sg, best[1] - h, best[1] + h)
            return True

    for name, x, z, k in TRUCKS:
        near = sorted((l.distance(shapely.Point(x, z)), i) for i, l in enumerate(ln) if E[i].name == name)[:1]
        if not near or near[0][0] > 60:
            continue
        e = E[near[0][1]]
        u = ln[near[0][1]].project(shapely.Point(x, z))
        g = at(e.xz, [max(u - 1, 0), min(u + 1, e.length)])
        sg = 1 if cross(g[1] - g[0], np.array([x, z]) - g[0]) > 0 else -1
        if not any(parks(q, sg) for q in e.sections) and e.id not in U.closed:
            U.closed[e.id] += [(sg, *q) for q in shut(e, sg)]
        for _ in range(k):
            slot('truck', e, sg, u, 45.0)
    shapely.prepare(plan.S)
    for t, p in pick(lambda t: t.get('amenity') == 'bicycle_rental'):  # docks that the City put on the pavement
        w = where(p)
        if w and shapely.intersects_xy(plan.S, *p):
            slot('bikes', w[0], w[2], w[1], 12.0)
    for t, p in pick(lambda t: t.get('amenity') in EAT):
        w = where(p)
        if (
            w
            and w[0].name in PATIOS
            and np.random.default_rng(abs(hash((round(p[0] * 2), round(p[1] * 2))))).random()
            < PATIOS[w[0].name] * (1.35 if t.get('outdoor_seating') == 'yes' else 1)
        ):
            slot('patio', w[0], w[2], w[1], 9.0)
    return U


def close(n, U):
    """The network as the traffic finds it: a closed curb lane becomes a strip for parking (in memory only)."""
    for i, v in U.closed.items():
        e = n.edges[i]
        for sg, u0, u1 in v:
            out = []
            for q in e.sections:
                for a, b in (
                    (q['s0'], min(q['s1'], u0)),
                    (max(q['s0'], u0), min(q['s1'], u1)),
                    (max(q['s0'], u1), q['s1']),
                ):
                    if b - a < 0.01:
                        continue
                    st = [list(w) for w in q['strips']]
                    if a >= u0 - 0.01 and b <= u1 + 0.01 and shuts(q, sg):
                        w = st[-1 if sg > 0 else 0]
                        w[0], w[2] = 'P', ''
                    out.append({**q, 's0': a, 's1': b, 'strips': st})
            e.sections = out


def anchor(n, plan, q, inset=1.2):
    """Middle of a thing in the curb lane: position `inset` metres from the curb face and unit normal away from the road."""
    e = n.edges[q['edge']]
    u = (q['u0'] + q['u1']) / 2
    g = at(e.xz, [max(u - 1, 0), min(u + 1, e.length)])
    t = unit(g[1] - g[0])
    s = next((s for s in e.sections if s['s0'] <= u <= s['s1']), e.sections[-1])
    x = (parks(s, q['side']) or outer(s, q['side']))[4 if q['side'] > 0 else 3]
    return at(e.xz, [u])[0] + rot(t) * (x - q['side'] * inset), rot(t) * q['side'], t
