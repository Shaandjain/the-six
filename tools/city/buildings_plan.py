"""Which buildings exist, and what is known about each one.
  shape    City Planning model (cp_*.pkl), else the topographic outlines of the City, cut along the lot lines so that a row is made of houses; the multipatch fills holes
  front    the street of its address point, else the nearest street
  facts    OSM building tags (registered onto the City frame), heritage register, addresses, parcel; kind, run and height of the roof from the City's massing
Result: units.pkl = list of dicts in final order (the position is the global building index) + arrays."""

import json, re
from collections import Counter, defaultdict
import numpy as np, shapely
from shapely import STRtree
import buildings_lib as lib, config as c
from buildings_lib import Clock, polys
from buildings_blocks import divide
from buildings_heights import HAND, Osm, built, correct, missing, top_of
from buildings_landmarks import massing_ids
from buildings_roads import Ways, passages
from buildings_roofs import Survey, roofs
from buildings_spans import spans

MIT = dict(join_style='mitre', mitre_limit=2.0)
ABBR = dict(
    street='st',
    avenue='ave',
    road='rd',
    boulevard='blvd',
    crescent='cres',
    drive='dr',
    court='crt',
    place='pl',
    square='sq',
    terrace='ter',
    gardens='gdns',
    park='pk',
    gate='gt',
    circle='crcl',
    heights='hts',
    lane='lane',
    west='w',
    east='e',
    north='n',
    south='s',
    saint='st',
)


def street_key(n):
    return ' '.join(ABBR.get(t, t) for t in re.sub(r"[.'’]", '', n.lower()).replace('-', ' ').split())


ROADS = ('motorway', 'primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street', 'pedestrian')
BIG = (
    'apartments',
    'school',
    'church',
    'cathedral',
    'chapel',
    'hospital',
    'hotel',
    'office',
    'university',
    'college',
    'industrial',
    'warehouse',
    'public',
    'civic',
    'government',
    'train_station',
    'transportation',
    'parking',
    'theatre',
    'museum',
    'library',
    'stadium',
    'dormitory',
    'sports_centre',
    'arena',
    'fire_station',
)
HOUSEY = ('house', 'semidetached_house', 'detached', 'terrace', 'residential', 'yes', 'retail', 'commercial', 'shed')
USES = ('office', 'commercial', 'apartments', 'residential', 'hotel')


def osm_buildings(key='building'):
    """Polygons on the City frame, tags, ids; relations give their outer rings with holes. key 'building:part' = the parts of buildings."""
    P, T, I = [], [], []
    for e in c.osm('buildings'):
        t = e.get('tags', {})
        if t.get(key, 'no') == 'no' or t.get('location') == 'underground' or str(t.get('layer', '0')).startswith('-'):
            continue
        rings = (
            [('outer', e['geometry'])]
            if e['type'] == 'way'
            else [(m['role'], m['geometry']) for m in e['members'] if m['type'] == 'way' and 'geometry' in m]
        )
        R = {'outer': [], 'inner': []}
        for role, g in rings:
            q = c.osm_xz(np.array([(p['lat'], p['lon']) for p in g if p]))
            if len(q) > 3:
                R['inner' if role == 'inner' else 'outer'].append(shapely.make_valid(shapely.Polygon(q)))
        if not R['outer']:
            continue
        g = shapely.union_all(R['outer'])
        g = g.difference(shapely.union_all(R['inner'])) if R['inner'] else g
        if g.area > 3:
            P.append(g)
            T.append(t)
            I.append(e['id'])
    return np.array(P, dtype=object), T, I


def lots(Q):
    """Parcels one building wide."""
    b = shapely.oriented_envelope(Q)
    xy = [np.array(p.exterior.coords)[:3] if p.geom_type == 'Polygon' else np.zeros((3, 2)) for p in b]
    w = np.array([min(np.hypot(*(q[1] - q[0])), np.hypot(*(q[2] - q[1]))) for q in xy])
    return (w < 16) & (shapely.area(Q) < 1100)


def stretch(l, by=14.0):
    """A lot continued over the public strip in front of it and the lane behind it."""
    q = np.array(shapely.oriented_envelope(l).exterior.coords)[:4]
    e = q[1] - q[0], q[2] - q[1]
    a = e[0] / np.hypot(*e[0]) if np.hypot(*e[0]) > np.hypot(*e[1]) else e[1] / np.hypot(*e[1])
    c = q.mean(0)
    return shapely.Polygon([p + a * (by if (p - c) @ a > 0 else -by) for p in q])


def split_outline(o, cand, osm, n_addr):
    """One topographic outline -> pieces, one per lot. cand: lot polygons that touch it. osm: OSM footprints inside it."""
    ps = [q for l in cand for q in polys(o.intersection(l), 0.5)]
    rest = o.difference(shapely.union_all(cand).buffer(0.01)) if cand else o
    for l in cand if len(cand) > 1 else []:  # shops built out over the old front yards belong to the lot behind them
        x = stretch(l)
        for q in polys(rest.intersection(x), 0.5):
            e = [q.buffer(0.06).intersection(p).area for p in ps]
            k = int(np.argmax(e)) if e else -1
            if k >= 0 and e[k] > 0.06:
                ps[k] = max(
                    polys(shapely.union_all([ps[k], q.buffer(0.012, **MIT)]).intersection(o)) or [ps[k]],
                    key=lambda p: p.area,
                )
            else:
                ps.append(q)
        rest = rest.difference(x)
    ps += polys(rest, 0.5)
    if (
        len([p for p in ps if p.area > 18]) < 2
    ):  # one lot, several houses: cut where OSM separates them, or by address count
        q = np.array(shapely.oriented_envelope(o).exterior.coords)
        a, b = q[1] - q[0], q[2] - q[1]
        a, b = (a, b) if np.hypot(*a) > np.hypot(*b) else (b, a)
        L, D = np.hypot(*a), np.hypot(*b)
        a = a / max(L, 1e-9)
        s0 = min((q @ a))
        cuts = []
        if len(osm) > 1 and L > 8.5:
            iv = sorted((shapely.get_coordinates(p) @ a).min() - s0 for p in osm)
            ev = sorted((shapely.get_coordinates(p) @ a).max() - s0 for p in osm)
            cuts = [(x + y) / 2 for x, y in zip(iv[1:], ev[:-1]) if abs(x - y) < 1.5]
        elif n_addr > 2 and L > 1.9 * D and 4.2 < L / n_addr < 9:
            cuts = [L / n_addr * i for i in range(1, n_addr)]
        cuts = [x for x in cuts if 3.2 < x < L - 3.2]
        cuts = [x for i, x in enumerate(cuts) if not i or x - cuts[i - 1] > 3.2]
        if not cuts:
            return [o]
        nrm = np.array([-a[1], a[0]])
        org = q[0] - nrm * (q[0] @ nrm) - a * (q[0] @ a)
        K = 1e3
        edge = [-K, *[x + s0 for x in cuts], K]
        mid = q[:4].mean(0) @ nrm
        ps = [
            r
            for x, y in zip(edge[:-1], edge[1:])
            for r in polys(
                o.intersection(
                    shapely.Polygon(
                        [a * u + nrm * v for u, v in ((x, mid - K), (y, mid - K), (y, mid + K), (x, mid + K))]
                    )
                ),
                0.5,
            )
        ]
    while len(ps) > 1:  # slivers go to the piece with the longest common side
        i = min(
            range(len(ps)), key=lambda k: ps[k].area * (0 if ps[k].buffer(-1.1).is_empty else 1) or ps[k].area * 1e-3
        )
        if ps[i].area > 14 and not ps[i].buffer(-1.1).is_empty:
            break
        g = ps.pop(i)
        e = [g.buffer(0.06).intersection(p).area for p in ps]
        j = int(np.argmax(e))
        u = shapely.union_all([ps[j], g.buffer(0.012, **MIT)]).intersection(o) if e[j] > 0 else ps[j]
        ps[j] = max(polys(u) or [ps[j]], key=lambda p: p.area)
    return ps


def levels(parts):
    """Outlines of one building, highest first. A smaller one inside a larger one: higher = it stands on it, lower = it is a lower roof cut out of it (large buildings only), same height = nothing new."""
    out = []
    for p, h in sorted(parts, key=lambda x: -x[0].area):
        new = True
        for k, (g, y) in enumerate(out):
            if h > y + 0.35 or p.intersection(g).area < 0.5 * p.area:
                continue
            if y - h > 0.35 and y > 10 and p.area > 60 and g.difference(p).area > 20:
                out[k] = (g.difference(p), y)
            else:
                new = False
        if new:
            out.append((p, h))
    return sorted(out, key=lambda x: -x[1])


def tower_tags(T, G, tags, tree):
    """The OSM building that says most about a model: it covers the part at 60 % of the height, and it has a use or a name. -1 = none."""
    y = 0.6 * T['height']
    g = shapely.union_all(next((ps for a, b, ps in T['zones'] if a <= y < b), T['zones'][0][2]))
    j = tree.query(g, predicate='intersects')
    a = shapely.area(shapely.intersection(G[j], g)) / g.area
    s = [
        x
        * (
            1.0
            + 1.2 * (tags[k]['building'] not in ('yes', 'retail', 'roof', 'service', 'bridge', 'terrace'))
            + 0.5 * ('building:levels' in tags[k])
            + 0.5 * ('name' in tags[k])
        )
        if x > 0.25
        else 0
        for k, x in zip(j, a)
    ]
    return int(j[int(np.argmax(s))]) if s and max(s) > 0 else -1


def speaks_of(u, g, t):
    """Does the OSM object with outline g describe this building? Only then the building takes its name: a tower beside a theatre or on top of a garage is not called after it."""
    H = max(h for _, h in u['parts'])
    h = top_of(t)
    a, b = sorted((u['foot'].area, g.area))
    s = u['foot'].intersection(g).area
    if s < 0.5 * a:
        return False
    return (
        0.6 < h / H < 1.6
        if h
        else H < 45
        or s > 0.5 * b
        and t['building'] not in ('parking', 'garage', 'garages', 'retail', 'church', 'house')
    )


def front_normal(poly, to):
    """Unit normal of the side of a footprint that looks towards direction `to`."""
    q = np.asarray(shapely.orient_polygons(max(polys(poly), key=lambda p: p.area), exterior_cw=True).exterior.coords)
    d = np.diff(q, axis=0)
    L = np.hypot(*d.T)
    k = L > 0.4
    d, L = d[k] / L[k, None], L[k]
    n = np.c_[-d[:, 1], d[:, 0]]
    to = to / max(np.hypot(*to), 1e-9)
    cs = n @ to
    w = np.where(cs > 0.5, L * cs**2, 0)
    if not w.any():
        return to
    i = w.argmax()
    s = n @ n[i] > 0.985
    best = max(range(len(n)), key=lambda j: (w * (n @ n[j] > 0.985)).sum())
    s = n @ n[best] > 0.985
    m = (n[s] * L[s, None]).sum(0)
    return m / np.hypot(*m)


def run():
    t = Clock()
    O, at = lib.rings('outline')
    H = at['DERIVED_HEIGHT'].astype(float)
    sub = at['SUBTYPE_DESC'].astype(str)
    ground = at['ELEVATION'].astype(float) - H - lib.Y0
    ctr = shapely.centroid(O)
    k = shapely.contains(lib.NEAR, ctr) & (shapely.area(O) > 5)
    O, H, sub, ground = O[k], H[k], sub[k], ground[k]
    t('outlines', len(O))
    Q, _ = lib.rings('parcel')
    k = shapely.intersects(lib.NEAR, Q)
    Q = Q[k]
    lot = lots(Q)
    t('parcels', len(Q), 'lots', int(lot.sum()))
    # City Planning models: whole blocks into buildings, drop doubles, then remove the outlines they replace
    BP, BT, BI = osm_buildings()
    bt = STRtree(BP)
    parts = osm_buildings('building:part')
    plan = lambda T: shapely.union_all([p for *_, ps in T['zones'] for p in ps])
    k = [q for q, x in enumerate(parts[1]) if 'name' in x and x['building:part'] in USES and top_of(x) > 60]
    DP, DT = np.r_[BP, parts[0][k]], BT + [parts[1][q] for q in k]
    dt = STRtree(DP)
    t('osm buildings', len(BP), 'named towers in them', len(k))
    CP = [built(T) for n in lib.LAYERS for T in lib.load(f'cp_{n}').values() if T['zones'] and T['height'] > 2.5]
    n = len(CP)
    CP = [q for T in CP for q in divide(T, DP, DT, dt.query(plan(T), predicate='intersects'))] + HAND
    full = np.array([plan(T) for T in CP], dtype=object)
    t('models', n, 'divided into', len(CP))
    vol = np.array([sum((b - a) * sum(p.area for p in ps) for a, b, ps in T['zones']) for T in CP])
    i, j = STRtree(full).query(full, predicate='intersects')
    m = i < j
    i, j = i[m], j[m]
    ov = shapely.area(shapely.intersection(full[i], full[j])) / np.minimum(shapely.area(full[i]), shapely.area(full[j]))
    dead = set()
    for a, b, o in sorted(zip(i.tolist(), j.tolist(), ov.tolist()), key=lambda x: -x[2]):
        if o > 0.5 and a not in dead and b not in dead and (CP[a].get('key') or a) != (CP[b].get('key') or b):
            dead.add(a if vol[a] < vol[b] * 0.98 else b)  # parts of one model may stand on each other
    al = [i for i in range(len(CP)) if i not in dead and shapely.contains(lib.NEAR, shapely.centroid(full[i]))]
    CP = [CP[i] for i in al]
    full = full[al]
    t('city planning models', len(CP), 'doubles', len(dead))
    i, j = STRtree(full).query(O, predicate='intersects')
    u = defaultdict(list)
    for a, b in zip(i, j):
        u[a].append(full[b])
    drop = np.zeros(len(O), bool)
    for a, g in u.items():
        g = shapely.union_all(g)
        f = O[a].intersection(g).area / O[a].area
        if f > 0.5:
            drop[a] = True
        elif f > 0.02:
            r = max(polys(O[a].difference(g.buffer(0.02, **MIT))) or [O[a]], key=lambda p: p.area)
            O[a] = r
            drop[a] = r.area < 12 or r.buffer(-0.9).is_empty
    O, H, sub, ground = O[~drop], H[~drop], sub[~drop], ground[~drop]
    t('outlines replaced by models', int(drop.sum()), 'left', len(O))
    # massing solids that neither source has
    V = Survey()
    extra = []
    mid = (V.lo + V.hi) / 2
    b = np.flatnonzero(shapely.contains_xy(lib.NEAR, mid[:, 0], mid[:, 2]) & (shapely.area(V.box) > 10))
    bx = V.box[b]
    cov = np.zeros(len(b))
    for G in (O, full):
        i, j = STRtree(G).query(bx, predicate='intersects')
        np.add.at(cov, i, shapely.area(shapely.intersection(bx[i], G[j])))
    for q in b[cov / shapely.area(bx) < 0.15]:
        g = V.plan(q)
        if g is not None and g.area > 9 and V.h[q] > 2:
            extra.append(
                (g, float(V.h[q]), 'Building Outline' if g.area > 45 else 'Garage', float(V.lo[q, 1] - lib.Y0))
            )
    n = len(O)
    O, H, sub, ground = (
        np.array([*O, *(e[0] for e in extra)], dtype=object),
        np.r_[H, [e[1] for e in extra]],
        np.r_[sub, [e[2] for e in extra]],
        np.r_[ground, [e[3] for e in extra]],
    )
    src = np.arange(len(O)) >= n
    t('from massing only', len(extra))
    # true heights, terraces, missing towers
    E = Osm((BP, BT, BI), parts)
    H, up = correct(O, H, Q[lot], V, E, CP, full)
    own = np.r_[np.arange(len(O)), [k for k, *_ in up]].astype(int)
    O, H, sub, ground, src = (
        np.array([*O, *(g for _, g, _ in up)], dtype=object),
        np.r_[H, [y for *_, y in up]],
        sub[own],
        ground[own],
        src[own],
    )
    new = missing(O, H, E, CP, full)
    m = len(new)
    N = np.array([g for g, _ in new], dtype=object)
    Ny = np.array([y for _, y in new])

    def left(G, h):
        i, j = STRtree(G).query(N, predicate='intersects')
        k = (shapely.area(shapely.intersection(G[j], N[i])) > 0.6 * shapely.area(G[j])) & (h[j] < 0.5 * Ny[i])
        return np.setdiff1d(np.arange(len(G)), j[k])  # what did not have to make room for a new tower

    keep, stay = left(O, H), left(full, np.array([T['height'] for T in CP]))
    CP, full = [CP[q] for q in stay], full[stay]
    O, H, sub, ground, src = (
        np.array([*O[keep], *(g for g, _ in new)], dtype=object),
        np.r_[H[keep], [y for _, y in new]],
        np.r_[sub[keep], ['Building Outline'] * m],
        np.r_[ground[keep], [np.nan] * m],
        np.r_[src[keep], [True] * m],
    )
    t('terraces', len(up), 'towers and podiums from OSM', m, 'in place of', len(own) - len(keep))
    # facts to join
    A = lib.points('address')
    ap = shapely.points([(a['x'], a['z']) for a in A])
    at_ = STRtree(ap)
    qt = STRtree(Q)
    io, jq = qt.query(O, predicate='intersects')
    aq = shapely.area(shapely.intersection(O[io], Q[jq]))
    byo = defaultdict(list)
    for a, b, s in zip(io.tolist(), jq.tolist(), aq.tolist()):
        byo[a].append((s, b))
    ib, jb = bt.query(O, predicate='intersects')
    ab = shapely.area(shapely.intersection(O[ib], BP[jb]))
    obo = defaultdict(list)
    for a, b, s in zip(ib.tolist(), jb.tolist(), ab.tolist()):
        obo[a].append((s, b))
    ia, ja = at_.query(O, predicate='contains')
    na = np.bincount(ia, minlength=len(O))
    P, PH, PS, PG, PO, PL = [], [], [], [], [], []
    for i in range(len(O)):
        o, h = O[i], H[i]
        big = sorted(obo[i], reverse=True)
        tag = BT[big[0][1]].get('building') if big else None
        ps = [o]
        if (
            sub[i] == 'Building Outline'
            and not h > 17.5
            and o.area > 40
            and not (big and big[0][0] > 0.7 * o.area and tag in BIG)
        ):
            cand = [Q[b] for s, b in byo[i] if lot[b] and s > 4]
            if o.area < 450 and 2 * o.area / o.length < 7 and sum(s for s, b in byo[i] if lot[b]) < 0.45 * o.area:
                cand = [
                    Q[b] for b in qt.query(o, predicate='dwithin', distance=0.8) if lot[b]
                ]  # a strip of shop fronts on the public side of the lot line
            ins = [
                BP[b] for s, b in big if s > 0.6 * BP[b].area and BT[b].get('building') in HOUSEY and BP[b].area > 25
            ]
            if len(cand) > 1 or len(ins) > 1 or na[i] > 2:
                ps = split_outline(o, cand, ins, int(na[i]))
        for p in ps:
            P.append(p)
            PH.append(h)
            PS.append(sub[i])
            PG.append(ground[i])
            PO.append(i)
    P, PH, PS, PG, PO = np.array(P, dtype=object), np.array(PH), np.array(PS), np.array(PG), np.array(PO)
    t('pieces', len(P))
    # height gaps: median of what touches, else one storey
    for i in np.flatnonzero(~(PH > 1.5)):
        n = [PH[j] for j in np.flatnonzero(PO == PO[i]) if PH[j] > 1.5]
        PH[i] = np.median(n) if n else 3.0 if PS[i] != 'Building Outline' else 6.5
    # outlines drawn on top of each other are levels of one building; one that only laps over its neighbour takes that
    # strip from the lower one
    i, j = STRtree(P).query(P, predicate='intersects')
    m = i < j
    i, j = i[m], j[m]
    ov = shapely.area(shapely.intersection(P[i], P[j]))
    m = ov > 0.3
    AR = shapely.area(P)
    stack = []
    for a, b, s in zip(i[m].tolist(), j[m].tolist(), ov[m].tolist()):
        if s > 0.5 * min(AR[a], AR[b]):
            stack.append((a, b))
            continue
        a, b = (a, b) if (PH[a], AR[a]) < (PH[b], AR[b]) else (b, a)
        P[a] = max(polys(P[a].difference(P[b])) or [P[a]], key=lambda p: p.area)

    # pieces of one building
    def owner(G, tree, geo):
        i, j = tree.query(G, predicate='intersects')
        s = shapely.area(shapely.intersection(G[i], geo[j]))
        o = np.lexsort((s, i))
        i, j, s = i[o], j[o], s[o]
        last = np.r_[i[1:] != i[:-1], True]
        r = np.full(len(G), -1)
        f = np.zeros(len(G))
        r[i[last]] = j[last]
        f[i[last]] = s[last] / shapely.area(G[i[last]])
        return r, f

    pq, fq = owner(P, qt, Q)
    inlot = np.zeros(len(P))
    a_, b_ = qt.query(P, predicate='intersects')
    k_ = lot[b_]
    np.add.at(inlot, a_[k_], shapely.area(shapely.intersection(P[a_[k_]], Q[b_[k_]])))
    street = np.flatnonzero(
        (inlot < 0.45 * shapely.area(P)) & (shapely.area(P) < 120) & (PS == 'Building Outline')
    )  # on the public strip: the lot it leans on
    for a in street:
        e = [
            (P[a].buffer(0.9).intersection(Q[b]).area, b)
            for b in qt.query(P[a], predicate='dwithin', distance=0.8)
            if lot[b]
        ]
        pq[a] = max(e)[1] if e else pq[a]
    strip = np.zeros(len(P), bool)
    strip[street] = lot[pq[street]]
    pb, fb = owner(P, bt, BP)
    pb = np.where(fb > 0.3, pb, -1)
    par = np.arange(len(P))
    AR = shapely.area(P)

    def root(x):
        while par[x] != x:
            par[x] = par[par[x]]
            x = par[x]
        return x

    i, j = STRtree(P).query(P, predicate='dwithin', distance=0.15)
    m = (i < j) & (PS[i] == PS[j])
    i, j = i[m], j[m]
    touch = shapely.area(shapely.intersection(shapely.buffer(P[i], 0.15), P[j])) / 0.15
    for a, b, l in zip(i.tolist(), j.tolist(), touch.tolist()):
        sm = min(AR[a], AR[b])
        same = pq[a] == pq[b]
        osm = pb[a] == pb[b] and pb[a] >= 0
        h = min(PH[a], PH[b])
        slices = l > 4 and h > (25 if osm else 45) and abs(PH[a] - PH[b]) < 0.12 * h  # of one tower
        if (
            l > 1.2
            and PO[a] != PO[b]
            and (
                slices
                or (same and (strip[a] or strip[b]))
                or (osm and (same or BT[pb[a]].get('building') in BIG))
                or (same and (min(pb[a], pb[b]) < 0 or sm < 45 or sm < 0.22 * max(AR[a], AR[b])))
            )
        ):
            par[root(a)] = root(b)
    for a, b in stack:
        par[root(a)] = root(b)
    g = defaultdict(list)
    for a in range(len(P)):
        g[root(a)].append(a)
    U = []
    for a in g.values():
        big = max(a, key=lambda q: AR[q])
        U.append(
            dict(
                parts=levels([(P[q], float(PH[q])) for q in a]),
                sub=PS[big],
                ground=float(np.nanmedian(PG[a])) if np.isfinite(PG[a]).any() else np.nan,
                parcel=int(pq[big]),
                osm=int(pb[big]),
                row=int(PO[big]),
                src=int(src[PO[big]]),
            )
        )
    for T, f in zip(CP, full):
        U.append(
            dict(
                tower=T,
                sub='Building Outline',
                ground=T['ground'],
                parcel=-1,
                osm=-1,
                row=-1,
                src=2,
                parts=[(f, T['height'])],
            )
        )
    F = np.array([shapely.union_all([p for p, _ in u['parts']], grid_size=0.001) for u in U], dtype=object)
    cx = shapely.get_coordinates(shapely.centroid(F))
    n0 = len(U) - len(CP)
    q, _ = owner(F[n0:], qt, Q)
    for u, b in zip(U[n0:], q):
        u['osm'], u['parcel'] = tower_tags(u['tower'], BP, BT, bt), int(b)
    t('buildings', len(U))
    addresses(U, F, cx, A, ap)
    t('addresses')
    heritage(U, F)
    t('heritage')
    for u, f, x in zip(U, F, cx):
        u['foot'], u['c'], u['tags'] = f, x, BT[u['osm']] if u['osm'] >= 0 else {}
        u['named'] = u['osm'] >= 0 and speaks_of(u, BP[u['osm']], u['tags'])
    W = Ways()
    U = sorted(
        (u for u in passages(spans(U, W), W) if u['foot'].area > 3),
        key=lambda u: (
            int(np.floor(u['c'][0] / c.TILE)),
            int(np.floor(u['c'][1] / c.TILE)),
            round(u['c'][1], 1),
            round(u['c'][0], 1),
        ),
    )
    del A, Q, O
    t('roofs', roofs(U, V))
    massing_ids(U, V)
    lib.save('units', U)
    t('saved', len(U))


def addresses(U, F, cx, A, ap):
    """Street, number and the direction of the front."""
    W = [
        (tg, xy)
        for _, tg, xy, _ in c.ways('roads')
        if tg.get('highway', '').replace('_link', '') in ROADS and tg.get('tunnel') != 'yes'
    ]
    by = defaultdict(list)
    for tg, xy in W:
        if 'name' in tg:
            by[street_key(tg['name'])].append((shapely.LineString(xy), tg['name'], tg['highway']))
    lines = np.array(
        [shapely.LineString(xy) for tg, xy in W if tg['highway'] not in ('motorway', 'motorway_link')], dtype=object
    )
    names = [tg.get('name', '') for tg, xy in W if tg['highway'] not in ('motorway', 'motorway_link')]
    hw = [tg['highway'] for tg, xy in W if tg['highway'] not in ('motorway', 'motorway_link')]
    lt = STRtree(lines)
    i, j = STRtree(ap).query(F, predicate='dwithin', distance=0.6)
    got = defaultdict(list)
    for a, b in zip(i.tolist(), j.tolist()):
        got[a].append(b)
    lanes = [
        shapely.LineString(xy)
        for _, tg, xy, _ in c.ways('roads')
        if tg.get('highway') == 'service' and tg.get('service') != 'parking_aisle' and tg.get('tunnel') != 'yes'
    ]
    every = np.r_[lines, np.array(lanes, dtype=object)]
    le = STRtree(every)
    nl = dict(zip(*le.query_nearest(F, all_matches=False).tolist()))
    C = shapely.points(cx)
    near = lt.query_nearest(C, return_distance=False)
    nn = dict(zip(near[0].tolist(), near[1].tolist()))
    geo = {
        k: (shapely.union_all([l for l, *_ in v]), Counter(n for _, n, _ in v).most_common(1)[0][0], v[0][2])
        for k, v in by.items()
    }
    miss = Counter()
    for u, U_ in enumerate(U):
        ad = [A[b] for b in got.get(u, [])]
        st = Counter(street_key(a['LINEAR_NAME_FULL']) for a in ad)
        pick = None
        for k, _ in st.most_common():
            if k in geo:
                p = (
                    geo[k][0].interpolate(geo[k][0].project(C[u]))
                    if geo[k][0].geom_type == 'LineString'
                    else shapely.shortest_line(C[u], geo[k][0]).interpolate(1, normalized=True)
                )
                if p.distance(F[u]) < 90:
                    pick = (k, p, geo[k][1], geo[k][2])
                    break
            else:
                miss[k] += 1
        if pick is None:
            j_ = nn.get(u)
            l = lines[j_]
            p = l.interpolate(l.project(C[u]))
            pick = (street_key(names[j_]), p, names[j_], hw[j_])
        lane = U_['sub'] != 'Building Outline' and nl[u] >= len(lines) and every[nl[u]].distance(F[u]) < 14
        if lane:
            l = every[nl[u]]
            pick = (pick[0], l.interpolate(l.project(C[u])), pick[2], 'service')  # garages open to their lane
        k, p, nm, h = pick
        to = np.array([p.x, p.y]) - cx[u]
        big = max(U_['parts'], key=lambda x: x[0].area)[0]
        n = front_normal(big, to)
        nums = sorted(
            {
                int(m.group())
                for a in ad
                if street_key(a['LINEAR_NAME_FULL']) == k
                for m in [re.match(r'\d+', str(a['ADDRESS_NUMBER']))]
                if m
            }
        )
        U_.update(
            street=nm,
            street_key=k,
            road=h,
            front=n,
            setback=float(p.distance(F[u])),
            num=nums[0] if nums else 0,
            nums=nums,
            place=next((a['PLACE_NAME'] for a in ad if a.get('PLACE_NAME')), None),
            streets=dict(st),
        )
    print('   no street line for', sum(miss.values()), miss.most_common(8))


YEAR = re.compile(r'\b(1[789]\d\d|20[012]\d)\b')


def heritage(U, F):
    """Construction year and description from the register; dates of by-laws and council meetings do not count."""
    R = lib.points('heritage')
    p = shapely.points([(r['x'], r['z']) for r in R])
    i, d = STRtree(F).query_nearest(p, max_distance=9, return_distance=True)
    n = 0
    for a, b in zip(*i.tolist() if hasattr(i, 'tolist') and i.ndim == 2 else i):
        s = R[a]['DETAILS'] or ''
        core = re.split(r'adopted|enacted|designat|by-?law|council|heritage easement|registered', s, flags=re.I)[0]
        y = [int(x) for x in YEAR.findall(core) if int(x) < 1990]
        u = U[b]
        u['heritage'] = (R[a]['STATUS'], core.strip(' -,;'))
        n += bool(y)
        if y and 'year' not in u:
            u['year'] = y[0]
    print('   heritage entries matched', len(d), 'with a year', n)


if __name__ == '__main__':
    run()
