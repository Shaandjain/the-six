"""Roads above the ground: the Gardiner and its ramps, the Don Valley interchanges, street bridges.
The deck edges of the network are sorted into sheets, so that no two edges of one sheet lie above each other. A sheet is a plan with the same keys as the ground plan
(ground_plan.build): ground.py meshes it and marks.py paints it like any street, only its height field follows the solved profiles instead of the terrain.
What carries the decks (girders, bents, piers, trusses) is made in decks_build.py."""

import collections, math
import numpy as np, shapely
import config as c
from config import *
from net import cum
from terrain import crown

WALK, PAR = 2.4, 0.36  # sidewalk of a street bridge, thickness of a parapet
BAR_H, PAR_H = 0.65, 1.05  # expressway barriers and sidewalk parapets, above curb-top level
SLAB = 0.30  # bridge deck, from the gutter down
LOW = 2.6  # less room than this below the road: solid walls instead of a bridge
STUB = 9.0  # how far a sheet looks into the street it joins
# sheets that join, and a street and its deck, overlap by this much: a gap in the paving would become a curb across the
# road
LAP = 0.012
STEP = 0.15  # strips of one sheet side by side: up to this difference in height they share their pavement
FLYOVER = ('Adelaide', 'Richmond', 'Eastern Avenue')  # city streets on expressway structures


def walkable(e):
    return C_RAMP < e.cls <= C_LOCAL and not e.name.startswith(FLYOVER)


def union(g, grid=0.001):
    return shapely.union_all(np.asarray(g, dtype=object), grid_size=grid) if len(g) else shapely.Polygon()


def close(g, d, **k):
    return shapely.buffer(shapely.buffer(g, d, **k), -d, **k)


def sheets(above):
    """Numbers the deck streets 1, 2, .. and gives each its extra width beyond the pavement: (left, right)."""
    from ground_plan import solid

    body = solid([s.strip(0, s.L) for s in above])
    T = shapely.STRtree(body)
    clash, kin = collections.defaultdict(set), collections.defaultdict(set)
    for a, b in zip(*T.query(body, predicate='intersects')):
        if a <= b:
            continue
        g = shapely.intersection(body[a], body[b])
        if g.area < 2:
            continue
        p = shapely.points(shapely.get_coordinates(shapely.segmentize(g, 4.0)))
        ya, yb = (s.level(shapely.line_locate_point(s.line, p)) for s in (above[a], above[b]))
        if np.abs(ya - yb).max() > 1.6:
            clash[a].add(b)
            clash[b].add(a)
    at_node = collections.defaultdict(list)
    [at_node[v].append(i) for i, s in enumerate(above) for v in (s.e.a, s.e.b)]
    for l in at_node.values():
        [kin[i].update(l) for i in l]
    for i in sorted(
        range(len(above)), key=lambda i: (above[i].e.cls, len(kin[i]) < 3, i)
    ):  # first the ones that share pavement with others at a fork
        s = above[i]
        bad = {above[j].sheet for j in clash[i]}
        s.sheet = next(
            k for k in (*sorted(above[j].sheet for j in kin[i] if above[j].sheet), *range(1, 99)) if k not in bad
        )
        w = WALK + c.CURB_W if walkable(s.e) else 0.0
        s.ext = (PAR + (w if s.e.pair < 0 else 0.0), PAR + w)


def heights(above, H, legs):
    """Where each deck is a bridge (s.open) and where it is a ramp between walls (s.low), as intervals of arc length. Next to the ground it is always a ramp."""
    for s in above:
        u = np.r_[np.arange(0.0, s.L, 1.0), s.L]
        p, m = s.frame(u)
        x = s.half(u) + 0.5
        gap = s.level(u) - np.max([H(*(p + m * (x * k)[:, None]).T) for k in (-1, 0, 1)], 0)
        low = gap < LOW
        e = np.flatnonzero(np.diff(low.astype(int))) + 1
        cut = [0.0, *u[e], s.L]
        runs = [[a, b, bool(low[np.searchsorted(u, (a + b) / 2)])] for a, b in zip(cut, cut[1:])]
        out = []
        for r in runs:  # short pieces join their neighbour, solid wins
            if out and (out[-1][2] == r[2] or r[1] - r[0] < 5):
                out[-1][1] = r[1]
            elif out and out[-1][1] - out[-1][0] < 5:
                out[-1][1:] = r[1:]
            else:
                out.append(r)
        foot = min(2.0, s.L / 3)
        a, b = (any(not q.sheet for q, _ in legs[v]) for v in (s.e.a, s.e.b))
        if a and not out[0][2]:
            out[0][0] = foot
            out.insert(0, [0.0, foot, True])
        if b and not out[-1][2]:
            out[-1][1] = s.L - foot
            out.append([s.L - foot, s.L, True])
        s.low, s.open = [(a, b) for a, b, l in out if l], [(a, b) for a, b, l in out if not l]


def rifts(st):
    """A ramp that sinks or climbs beside its main road has left it: between strips of different height runs a gap with a parapet on each side. -> polygons, twice a parapet wide"""
    T = shapely.STRtree(np.array([s.line for s in st], dtype=object))
    out = []
    for i, a in enumerate(st):
        u = np.linspace(0, a.L, max(2, int(a.L / 2) + 1))
        p, m = a.frame(u)
        near = shapely.points(p)
        for j in T.query(a.line, predicate='dwithin', distance=a.hw + max(s.hw for s in st) + 3.0):
            if j <= i:
                continue
            b = st[j]
            v = shapely.line_locate_point(b.line, near)
            d = b.frame(v)[0] - p
            lat = (d * m).sum(1)
            gap = np.abs(lat) - a.half(u) - b.half(v)
            one = (gap > 0.5) & (
                a.e.cls == C_MOTORWAY == b.e.cls
            )  # the barrier between two carriageways takes a step of its own
            on = (
                ((v > 0.01) & (v < b.L - 0.01) | (np.abs(d[:, 0] * m[:, 1] - d[:, 1] * m[:, 0]) < 0.6))
                & (gap < 2.8)
                & (np.abs(a.level(u) - b.level(v)) > np.where(one, 0.6, STEP))
            )
            e = np.flatnonzero(np.diff(np.r_[False, on, False].astype(int)))
            for q, r in zip(e[::2], e[1::2]):
                if r - q > 1:
                    k = slice(q, r)
                    mid = p[k] + (m * (np.sign(lat) * (a.half(u) + gap / 2))[:, None])[k]
                    out.append(shapely.LineString(mid).buffer(PAR + 0.04, cap_style='flat', join_style='mitre'))
    return union(out)


class DeckField:
    """Curb-top level of one sheet as a function of place: every strip carries its own profile, neighbours on one level are blended where they share pavement, ends are fitted to the ground they join."""

    def __init__(s, streets, ground, joints):
        s.st = streets
        s.lines = np.array([q.line for q in streets], dtype=object)
        s.tree = shapely.STRtree(s.lines)
        s.fit = {}
        for i, q in enumerate(streets):
            for k in joints[id(q)]:
                p, m = q.frame(np.array([q.L if k else 0.0]))
                x = np.linspace(-q.hw - 4, q.hw + 4, 15)
                w = p + m * x[:, None]
                s.fit[i, k] = (x, np.clip(ground(w[:, 0], w[:, 1]) - s.own(q, q.L if k else 0.0), -0.4, 0.4))

    @staticmethod
    def own(q, u):
        return q.level(u) - crown(q.half(u)) + c.CURB_H

    def place(s, x, z):
        """-> per hit (point, strip, arc length, lateral offset, how far inside the strip), every point has at least one"""
        p = np.c_[np.ravel(x), np.ravel(z)].astype(float)
        g = shapely.points(p)
        i, j = s.tree.query(g, predicate='dwithin', distance=max(q.hw for q in s.st) + 6.0)
        lost = np.setdiff1d(np.arange(len(p)), i)
        if len(lost):
            a, b = s.tree.query_nearest(g[lost], all_matches=False)
            i, j = np.r_[i, lost[a]], np.r_[j, b]
        u = shapely.line_locate_point(s.lines[j], g[i])
        lat, ins = np.zeros(len(i)), np.zeros(len(i))
        for k in np.unique(j):
            m = j == k
            q = s.st[k]
            a, n = q.frame(u[m])
            d = p[i[m]] - a
            lat[m] = (d * n).sum(1)
            ins[m] = q.half(u[m]) - np.abs(lat[m]) - 4 * np.abs(d[:, 0] * n[:, 1] - d[:, 1] * n[:, 0])
        return i, j, u, lat, ins, len(p)

    def __call__(s, x, z):
        i, j, u, lat, ins, n = s.place(x, z)
        y = np.zeros(len(i))
        for k in np.unique(j):
            m = j == k
            q = s.st[k]
            v = s.own(q, u[m])
            for e in (0, 1):
                if (k, e) in s.fit:
                    a, d = s.fit[k, e]
                    t = np.clip(1 - (q.L - u[m] if e else u[m]) / min(14.0, q.L * 0.6), 0, 1)
                    v = v + np.interp(lat[m], a, d) * t * t * (3 - 2 * t)
            y[m] = v
        lead = np.zeros(n)
        o = np.argsort(ins, kind='stable')
        lead[i[o]] = y[o]
        ins = np.minimum(ins, 3.0)
        top = np.full(n, -1e9)
        np.maximum.at(top, i, ins)
        w = np.exp((ins - top[i]) / 0.8) * np.clip(
            2 - np.abs(y - lead[i]) / (STEP / 2), 0, 1
        )  # lead: the level of the strip that a point lies in
        return (np.bincount(i, w * y, n) / np.bincount(i, w, n)).reshape(np.shape(x))

    def best(s, x, z):
        """The strip a point belongs to and its arc length there."""
        i, j, u, _, ins, n = s.place(x, z)
        o = np.lexsort((ins, i))
        last = np.r_[i[o][1:] != i[o][:-1], True]
        return j[o][last], u[o][last]

    def solid(s, x, z):
        j, u = s.best(x, z)
        out = np.zeros(len(j), bool)
        for k in np.unique(j):
            m = j == k
            out[m] = np.any([(u[m] > a) & (u[m] < b) for a, b in s.st[k].low] or [np.zeros(m.sum(), bool)], 0)
        return out


def split_tracks(n, above, zone):
    """Streetcar tracks as (points, sheet they lie on), cut where they run onto a bridge."""
    town = [s for s in above if walkable(s.e)]
    wide = [
        shapely.buffer(shapely.Polygon(s.band(0, s.L, lambda u, s=s: -s.half(u) - 8, lambda u, s=s: s.half(u) + 8)), 0)
        for s in town
    ]
    out = []
    for q in n.all_tracks():
        q = q.astype(float)
        rest = shapely.LineString(q[:, [0, 2]])
        S = cum(q[:, [0, 2]])
        if zone is not None and not rest.intersects(zone):
            continue
        for s, w in zip(town, wide):
            on = shapely.intersection(rest, w)
            if on.length < 2:
                continue
            m = shapely.line_interpolate_point(max(shapely.get_parts(on), key=lambda g: g.length), 0.5, normalized=True)
            if (
                abs(
                    np.interp(shapely.line_locate_point(shapely.LineString(q[:, [0, 2]]), m), S, q[:, 1])
                    - s.level(shapely.line_locate_point(s.line, m))
                )
                > 1.5
            ):
                continue
            out += [(shapely.get_coordinates(g), s.sheet) for g in shapely.get_parts(on) if g.length > 0.5]
            rest = shapely.difference(rest, w)
        out += [(shapely.get_coordinates(g), 0) for g in shapely.get_parts(rest) if g.length > 0.5]
    return out


def heading(s, k):
    m = s.n[-1 if k else 0]
    return np.array([m[1], -m[0]]) * (-1 if k else 1)  # unit vector from the end k of a street into it


def beyond(s, k, length, grow):
    """Box that starts at the end k of a street and leads away from it (length < 0: back into it)."""
    p, m = s.frame(np.array([s.L if k else 0.0]))
    p, m = p[0], m[0]
    t = np.array([m[1], -m[0]]) * (1 if k else -1)
    w = m * (s.half(s.L if k else 0.0) + grow)
    return shapely.Polygon([p - w, p + w, p + w + t * length, p - w + t * length])


def stubs(legs):
    """Joints between sheets (0 is the ground): the first metres of every leg as (its sheet, strip, sheets that meet). With them the outline of a pavement runs on across the joint."""
    out = []
    for v, l in legs.items():
        k = {s.sheet for s, _ in l}
        if len(k) > 1:
            for s, e in l:
                out.append(
                    (
                        s.sheet,
                        shapely.buffer(
                            shapely.Polygon(s.strip(max(s.L - STUB, 0), s.L) if e else s.strip(0, min(STUB, s.L))), 0
                        ),
                        k,
                    )
                )
    return out


def plan(P, k, st, legs, fillets, stub):
    """The plan of sheet k: S pavement, layers beside it [(kind, polygons)] top first, curb frame, paint."""
    import ground_plan as gp

    n, own = P['n'], gp.legs_of(st)
    joints = collections.defaultdict(list)
    ends, ext, tips = [], [], []
    for v, l in own.items():
        other = [(q, e) for q, e in legs[v] if q.sheet != k]
        if len(l) == 1:
            s, e = l[0]
            cut_ = [(s, e, 1)]
        else:
            cut_ = [
                (q, e, -1) for q, e in other if all(heading(q, e) @ heading(s, j) < -0.5 for s, j in l)
            ]  # several streets of this sheet end together at one street of another: its end is the joint
        for s, e, d in cut_:
            ends.append(beyond(s, e, 3.0 * d, max(max(q.ext) for q, _ in l) + 1.0))
            ext.append(beyond(s, e, STUB * d, 0.0))
            tips += [beyond(s, e, -0.3 * d, 0.0), beyond(s, e, LAP * d, 0.0)]
        if cut_ and not any(q.sheet for q, _ in other):
            [joints[id(s)].append(e) for s, e in l]
    run = gp.solid([s.strip(0, s.L) for s in st])
    fast = np.array([not walkable(s.e) for s in st])
    main = np.array([s.e.cls == C_MOTORWAY and s.e.pair >= 0 for s in st])
    disc = [
        shapely.Point(l[0][0].xz[-l[0][1]]).buffer(min(q.half(q.L if e else 0.0) for q, e in l) - 0.02, quad_segs=8)
        for v, l in own.items()
        if len(l) > 1
    ]
    body = union([*run, *disc, *fillets])
    cut = union(ends)
    mid = union(run[main])
    bar = (
        shapely.difference(
            shapely.difference(close(mid, 2.0, join_style='mitre', mitre_limit=2.0), mid), union(run[~main])
        )
        if main.any()
        else shapely.Polygon()
    )  # the concrete barrier between two carriageways
    rift = rifts(st)
    bar = shapely.difference(bar, shapely.buffer(rift, 0.15))
    bar = shapely.buffer(shapely.buffer(bar, -0.1, join_style='mitre'), 0.1, join_style='mitre')
    S = shapely.difference(
        shapely.difference(shapely.difference(close(body, 1.2, quad_segs=4), bar, grid_size=0.001), cut),
        rift,
        grid_size=0.001,
    )
    S = shapely.simplify(
        shapely.MultiPolygon([p for p in shapely.get_parts(S) if p.geom_type == 'Polygon' and p.area > 1]), 0.008
    )
    S = (
        shapely.difference(union([S, *tips]), union([bar, rift]), grid_size=0.001) if tips else S
    )  # the last cross-section exactly as the next sheet has it
    side = [s.band(0, s.L, s.half, lambda u, s=s: s.half(u) + WALK + c.CURB_W) for s in st if walkable(s.e)] + [
        s.band(0, s.L, lambda u, s=s: -s.half(u) - WALK - c.CURB_W, lambda u, s=s: -s.half(u))
        for s in st
        if walkable(s.e) and s.e.pair < 0
    ]
    foot = union(gp.solid(side)) if side else shapely.Polygon()
    if (~fast).any():
        town = union(run[~fast])
        foot = shapely.union(
            foot, shapely.difference(close(town, 7.0, join_style='mitre', mitre_limit=2.0), town)
        )  # sidewalks, and the median between two carriageways
    foot = shapely.difference(shapely.difference(foot, S, grid_size=0.001), cut)
    curb = shapely.intersection(shapely.buffer(S, c.CURB_W, quad_segs=6), foot)
    O = close(union([S, bar, foot]), 0.05)
    par = shapely.difference(
        shapely.difference(shapely.buffer(O, PAR, join_style='mitre', mitre_limit=2.0), O),
        shapely.buffer(cut, 0.03, join_style='mitre'),
    )
    par = shapely.buffer(
        shapely.buffer(par, -0.05, join_style='mitre'), 0.05, join_style='mitre'
    )  # no sliver of a parapet across the road
    high = shapely.buffer(foot, PAR + 0.4) if not foot.is_empty else shapely.Polygon()
    parts = lambda g: np.array(
        [p for q in shapely.get_parts(g) for p in shapely.get_parts(q) if p.geom_type == 'Polygon' and p.area > 1e-3],
        dtype=object,
    )
    tracks = [q for q, i in P['tracks_on'] if i == k]
    slab = gp.track_slab(tracks)
    layers = [
        ('bar', parts(bar)),
        ('curb', parts(curb)),
        ('slab', parts(shapely.intersection(slab, foot))),
        ('walk', parts(foot)),
        ('par', parts(shapely.intersection(par, high))),
        ('bar', parts(shapely.difference(par, high))),
    ]
    Sx = shapely.buffer(shapely.buffer(union([S, *ext, *[g for i, g, l in stub if i != k and k in l]]), 0.02), -0.02)
    return dict(
        P,
        sheet=k,
        streets=st,
        legs=own,
        fillets=np.array(fillets, dtype=object),
        S=S,
        Sx=Sx,
        curb=gp.Curb(Sx),
        cross=[],
        paint=gp.stops(n, st, []),
        cuts=[],
        slab=slab,
        tracks=tracks,
        ground=P['H'],
        H=DeckField(st, P['H'], joints),
        layers=[(a, g, shapely.STRtree(g)) for a, g in layers if len(g)],
        outline=union([O, par]),
        joints=[],
    )


def plans(P):
    """All sheets of a finished ground plan."""
    who = P['deck_fillets']
    out = []
    for k in sorted({s.sheet for s in P['above']}):
        st = [s for s in P['above'] if s.sheet == k]
        out.append(plan(P, k, st, P['legs_all'], [g for g, i in who if i == k], P['stubs']))
    return out
