"""Street network: OSM ways -> edges between real intersections, aligned to the City's pole survey, with lane layout and solved elevation.
  net.py          -> .cache/stage/net.npz + net.json      (layout documented in docs/modules/roads.md)
Use from Python:  from net import Net; n = Net.load()"""

import collections, json, math, re, sys, time
import numpy as np, shapely
from scipy.spatial import cKDTree
from scipy import ndimage
import config as c, net_sections
from config import *
from terrain import Field

HW = {
    'motorway': 0,
    'motorway_link': 1,
    'primary': 2,
    'primary_link': 2,
    'secondary': 3,
    'secondary_link': 3,
    'tertiary': 4,
    'tertiary_link': 4,
    'residential': 5,
    'unclassified': 5,
    'living_street': 5,
}
SERVICE = {'alley': C_LANE, 'parking_aisle': C_AISLE}
LIMIT = [90, 50, 50, 40, 40, 30, 15, 10, 10, 10, 20]
LANE_FAST = 3.65  # lane of an expressway
STEP = 4.0  # station spacing along centrelines


def road_class(t):
    """OSM tags -> class index, or None when it is not a surface cars or bikes roll on."""
    h = t.get('highway')
    if h == 'construction' and t.get('name'):
        h = t.get('construction')  # game Toronto has finished its construction: Ontario Line closures are open streets
    if h == 'pedestrian' and t.get('area') != 'yes':
        return C_PED
    if h == 'cycleway' or (h == 'path' and t.get('bicycle') == 'designated'):
        return C_PATH
    if h == 'service':
        return SERVICE.get(t.get('service'), C_SERVICE)
    return HW.get(h)


def first_int(s, d=0):
    m = re.match(r'\s*(\d+)', str(s))
    return int(m[1]) if m else d


def level(t):
    L = first_int(t.get('layer', '0').lstrip('-')) * (-1 if t.get('layer', '').startswith('-') else 1)
    return (
        max(L, 1)
        if t.get('bridge', 'no') not in ('no',)
        else min(L, 0)
        if t.get('tunnel', 'no') != 'no' or L < 0
        else 0
    )


# ------------------------------------------------------------------------------------------------ polylines
def seg_len(p):
    return np.hypot(*np.diff(p[:, :2], axis=0).T)


def cum(p):
    return np.r_[0, np.cumsum(seg_len(p))]


def at(p, s, S=None):
    """Points on polyline p at arc lengths s (any number of columns)."""
    S = cum(p) if S is None else S
    return np.stack([np.interp(s, S, p[:, k]) for k in range(p.shape[1])], -1)


def tangents(p):
    d = np.gradient(p[:, :2], axis=0) if len(p) > 2 else np.repeat(p[1:2, :2] - p[:1, :2], len(p), 0)
    return d / np.maximum(np.hypot(*d.T), 1e-9)[:, None]


def right(t):
    return np.c_[-t[:, 1], t[:, 0]]  # x east, z south: right of heading (dx, dz) is (-dz, dx)


def resample(p, step):
    L = cum(p)[-1]
    n = max(1, math.ceil(L / step - 1e-6))
    return at(p, np.linspace(0, L, n + 1))


def smooth(p, sigma):
    """Gaussian smoothing of a polyline with pinned ends (odd reflection keeps the end tangents)."""
    L = cum(p)[-1]
    h = 1.0 if L > 12 else L / 12
    q = resample(p, h)
    s = min(sigma, L / 5) / (L / (len(q) - 1))
    return np.stack([_odd(q[:, k], s) for k in range(2)], -1)


def _odd(v, s):
    n = len(v)
    w = np.r_[2 * v[0] - v[:0:-1], v, 2 * v[-1] - v[-2::-1]]
    return ndimage.gaussian_filter1d(w, s, mode='nearest')[n - 1 : 2 * n - 1]


def offset(p, o):
    return p[:, :2] + right(tangents(p)) * np.reshape(o, (-1, 1))


class Edge:
    __slots__ = (
        'id',
        'a',
        'b',
        'name',
        'cls',
        'link',
        'oneway',
        'layer',
        'p',
        'sec',
        'length',
        'limit',
        'curb',
        'L',
        'R',
        'measured',
        'pair',
        'tram',
        'y',
        'walk',
        'nodes',
        'tags',
        'strips',
        'stop',
        'cross',
    )

    def __init__(s, **k):
        for a in s.__slots__:
            setattr(s, a, k.get(a))


# ------------------------------------------------------------------------------------------------ topology
def build_topology(area):
    """Split ways at shared nodes, then join pieces through every node that is not a real intersection."""
    W = []
    use = collections.Counter()
    shapely.prepare(area)
    for wid, t, q, nd in c.ways('roads'):
        k = road_class(t)
        if (
            k is None
            or t.get('area') == 'yes'
            or t.get('indoor') == 'yes'
            or first_int(t.get('level', '0').lstrip('-')) > 0
        ):
            continue
        if t.get('tunnel') == 'yes' and k >= C_LANE:
            continue  # underground parking ramps
        if not (len(q) > 1 and shapely.intersects(area, shapely.LineString(q))):
            continue
        if t.get('oneway') == '-1':
            q, nd, t = q[::-1], nd[::-1], {**t, 'oneway': 'yes'}
        W.append((wid, t, q, nd, k))
    street = lambda k: k <= C_LOCAL
    for wid, t, q, nd, k in W:
        for i, n in enumerate(nd):
            use[n, street(k)] += 1 if i in (0, len(nd) - 1) else 2
    pos = {}
    P = []  # pieces: (a, b, xz, tags, class)
    for wid, t, q, nd, k in W:
        cut = [i for i, n in enumerate(nd) if i in (0, len(nd) - 1) or use[n, street(k)] > 2]
        for i, j in zip(cut, cut[1:]):
            if nd[i] == nd[j] and j - i < 3:
                continue
            P.append((nd[i], nd[j], q[i : j + 1], t, k, nd[i : j + 1]))
            pos[nd[i]] = q[i]
            pos[nd[j]] = q[j]
    inc = collections.defaultdict(list)
    for i, p in enumerate(P):
        inc[p[0], street(p[4])].append(i)
        inc[p[1], street(p[4])].append(i)
    key = lambda p: (
        p[3].get('name', ''),
        p[4],
        p[3].get('oneway') in ('yes', 'true', '1'),
        level(p[3]),
        'link' in p[3].get('highway', ''),
    )
    through = lambda n, st: (
        len(inc[n, st]) == 2
        and inc[n, st][0] != inc[n, st][1]
        and key(P[inc[n, st][0]]) == key(P[inc[n, st][1]])
        and (
            not key(P[inc[n, st][0]])[2]
            or P[inc[n, st][0]][1] == P[inc[n, st][1]][0]
            or P[inc[n, st][1]][1] == P[inc[n, st][0]][0]
        )
    )
    seen = [False] * len(P)
    E = []
    for i0 in range(len(P)):
        if seen[i0]:
            continue
        st = street(P[i0][4])
        chain = [(i0, False)]
        seen[i0] = True
        for end in (1, 0):  # grow forward, then backward
            while True:
                i, rev = chain[-1] if end else chain[0]
                n = P[i][1 - rev] if end else P[i][rev]
                if not through(n, st):
                    break
                j = inc[n, st][0] if inc[n, st][1] == i else inc[n, st][1]
                if seen[j]:
                    break
                seen[j] = True
                r = (P[j][0] != n) if end else (P[j][1] != n)
                chain.insert(len(chain) if end else 0, (j, r))
        pts, sec, s, ids = None, [], 0.0, []
        for i, rev in chain:
            q, nn = (P[i][2][::-1], P[i][5][::-1]) if rev else (P[i][2], P[i][5])
            L = seg_len(q).sum()
            ids += list(zip(s + cum(q), nn))
            sec.append((s, s + L, P[i][3], rev))
            s += L
            pts = q if pts is None else np.r_[pts, q[1:]]
        i, rev = chain[0]
        j, rj = chain[-1]
        t = P[i0][3]
        k = P[i0][4]
        ow = t.get('oneway') in ('yes', 'true', '1')
        e = Edge(
            a=P[i][rev],
            b=P[j][1 - rj],
            name=t.get('name', ''),
            cls=k,
            link='link' in t.get('highway', ''),
            oneway=ow,
            layer=level(t),
            p=pts,
            sec=sec,
            nodes=ids,
            tags=t,
        )
        if ow and chain[0][1]:
            e.a, e.b, e.p = e.b, e.a, pts[::-1]
            e.sec = [(s - s1, s - s0, tt, not rv) for s0, s1, tt, rv in sec[::-1]]
            e.nodes = [(s - u, v) for u, v in ids[::-1]]
        e.limit = first_int(
            max((x[3].get('maxspeed', '') for x in [P[i] for i, _ in chain]), key=lambda v: first_int(v)), LIMIT[k]
        )
        E.append(e)
    # drop specks that are not connected to anything
    return [e for e in E if cum(e.p)[-1] > 0.5], pos


# ------------------------------------------------------------------------------------------------ lanes
def side_tag(t, base, side, rev):
    """OSM side tags (left/right of the way) -> side of the edge."""
    s = {'left': 'right', 'right': 'left'}[side] if rev else side
    return t.get(f'{base}:{s}', t.get(f'{base}:both', t.get(base, 'no')))


def section_lanes(e, t, rev):
    """-> dict of lane counts and extras for one tag set, seen in edge direction."""
    n = first_int(t.get('lanes'), 0)
    f, b = first_int(t.get('lanes:forward')), first_int(t.get('lanes:backward'))
    tf, tb = t.get('turn:lanes:forward', ''), t.get('turn:lanes:backward', '')
    if e.oneway:
        f, b = n or f or (2 if e.cls in (C_MOTORWAY, C_PRIMARY) else 1), 0
        tf, tb = t.get('turn:lanes', tf), ''
    else:
        if not n:
            n = f + b or {C_PRIMARY: 4, C_SECONDARY: 4, C_TERTIARY: 2, C_LOCAL: 2}.get(
                e.cls, 1 if e.cls >= C_LANE else 2
            )
        if not f and not b:
            f = n - n // 2
            b = n // 2
        elif not b:
            b = max(0, n - f)
        elif not f:
            f = max(0, n - b)
        if rev:
            f, b, tf, tb = b, f, tb, tf

    def turns(v):  # a lone 'left' in the curb lane is a typing error for 'right'
        v = v.split('|') if v else []
        if len(v) > 1 and v[-1] == 'left' and v[0] in ('', 'none', 'through'):
            v[-1] = 'right'
        return ['' if x == 'none' else x for x in v]

    o = {'f': f, 'b': b, 'tf': turns(tf), 'tb': turns(tb), 'rev': min(1, first_int(t.get('lanes:reversible')))}
    for sd in ('left', 'right'):
        cy = side_tag(t, 'cycleway', sd, rev)
        o['bike_' + sd[0]] = {'lane': 1, 'track': 2, 'separate': 0}.get(cy, 0)
        if cy == 'separate':
            o['bike_' + sd[0]] = 3
        pk = side_tag(t, 'parking', sd, rev)
        o['park_' + sd[0]] = 1 if pk in ('lane', 'yes', 'parallel') else 2 if pk == 'street_side' else 0
        o['contra_' + sd[0]] = bool(t.get(f'cycleway:{sd}:oneway') == '-1')
    rl = t.get('embedded_rails:lanes', '').split('|')
    o['tram_at'] = rl.index('tram') if 'tram' in rl else -1
    o['marks'] = {'no': 0, 'yes': 1}.get(t.get('lane_markings'), 1 if e.cls <= C_TERTIARY else 0)
    return o


def nominal(o, e):
    """Sum of comfortable strip widths: the prior for the pavement width."""
    lw = (
        3.65
        if e.cls == C_MOTORWAY
        else 3.6
        if e.cls == C_RAMP and o['f'] > 1
        else 4.6
        if e.cls == C_RAMP
        else LANE_W
        if e.cls <= C_TERTIARY
        else 3.1
    )
    n = o['f'] + o['b'] + o['rev']
    w = lw * n + sum((0, 1.6, 2.3, 1.8)[o['bike_' + s]] for s in 'lr') + sum(PARK_W for s in 'lr' if o['park_' + s])
    if e.cls in (C_SECONDARY, C_TERTIARY) and n < 4:
        w = max(
            w, 4.8 if n < 2 else 6.6 if e.oneway else 10.5 if n < 3 else 12.5
        )  # room for parked cars or bikes that the map does not mention
    if e.cls == C_LOCAL and not o['park_l'] and not o['park_r']:
        w = max(w + (2.0 if o['f'] + o['b'] < 3 else 0), 7.2)
    if e.cls in (C_MOTORWAY, C_RAMP):
        w += 1.2 if e.cls == C_RAMP else 2.4
    if e.cls == C_LANE:
        w = 4.4
    if e.cls in (C_SERVICE, C_AISLE):
        w = 6.0 if e.cls == C_AISLE else 5.5 if o['f'] + o['b'] > 1 and first_int(e.tags.get('lanes')) > 1 else 3.6
    if e.cls == C_PED:
        w = 6.5
    if e.cls == C_PATH:
        w = first_int(e.tags.get('width'), 3) or 3.0
    return w


# ------------------------------------------------------------------------------------------------ alignment to the
# pole survey
def measure(E, pos):
    """Curb offsets from the City poles. Every street edge gets L, R = distance centreline -> curb face on each side (metres) and a lateral correction of its centreline.
    On main streets the poles stand between curb and sidewalk; on old side streets the sidewalk lies at the curb and the pole behind it, so there the traced sidewalk gives the curb."""
    px, pz, _, kind = c.poles()
    T = cKDTree(np.c_[px, pz])
    deg = collections.Counter()
    wk = [resample(q, 3.0) for _, t, q, _ in c.ways('roads') if t.get('footway') == 'sidewalk']
    WP, WD = np.concatenate(wk), np.concatenate([tangents(q) for q in wk])
    WT = cKDTree(WP)
    for e in E:
        if e.cls <= C_LOCAL:
            deg[e.a] += 1
            deg[e.b] += 1
    obs = {}
    for e in E:
        o = [section_lanes(e, t, r) for _, _, t, r in e.sec]
        Ls = np.array([s1 - s0 for s0, s1, _, _ in e.sec])
        W0 = float(np.average([nominal(x, e) for x in o], weights=Ls))
        e.L = e.R = W0 / 2
        e.measured = 0
        if e.cls > C_LOCAL or e.cls in (C_MOTORWAY, C_RAMP):
            continue
        L = Ls.sum()
        q = resample(e.p, 2.0)
        S = cum(q)
        t = tangents(q)
        n = right(t)
        mid = q[len(q) // 2]
        idx = np.array(T.query_ball_point(q[::6], 17), dtype=object)
        idx = np.unique(np.concatenate([np.asarray(i, int) for i in idx])) if len(idx) else np.zeros(0, int)
        pp = np.c_[px[idx], pz[idx]] if len(idx) else np.full((1, 2), 1e6)
        d, j = cKDTree(q).query(pp)
        s = S[j]
        off = ((pp - q[j]) * n[j]).sum(1)
        m0, m1 = min(14.0, L * 0.2) if deg[e.a] > 2 else 1, min(14.0, L * 0.2) if deg[e.b] > 2 else 1
        k = (s > m0) & (s < L - m1) & (d < 16) & (np.abs(np.abs(off) - d) < 0.6)
        off = off[k]
        for sg in (1, -1):
            v = []
            for a, b, r in zip(q[2:-2:2], t[2:-2:2], n[2:-2:2]):
                i = WT.query_ball_point(a, 12.0)
                w = (WP[i] - a) @ r * sg if i else np.zeros(0)
                w = w[(np.abs((WP[i] - a) @ b) < 1.8) & (np.abs(WD[i] @ b) > 0.95) & (w > 2)] if i else w
                if len(w):
                    v.append(w.min())
            if len(v) < 4:
                continue
            w = float(np.median(v))
            far = off * sg > w + 0.25
            off = np.where(far, sg * (w - 0.95 + POLE_TO_CURB), off)
            if e.cls == C_LOCAL and not (off * sg > 0).any():
                off = np.r_[off, np.full(2, sg * (w - 0.95 + POLE_TO_CURB))]
        obs[id(e)] = (off, None, W0, L)

    def peak(a, prior, sig):
        """Densest offset near the prior: poles line up behind the curb to about 0.2 m."""
        if not len(a):
            return None
        g = np.arange(2.2, 15, 0.05)
        den = np.exp(-0.5 * ((g[:, None] - a) / 0.3) ** 2).sum(1) * np.exp(-0.5 * ((g - prior) / sig) ** 2)
        i = den.argmax()
        near = a[np.abs(a - g[i]) < 0.6]
        return (float(np.median(near)), len(near)) if len(near) else None

    street = collections.defaultdict(list)
    for e in E:
        if id(e) not in obs:
            continue
        off, s, W0, L = obs[id(e)]
        ow = e.oneway and e.pair is not None
        r, l = peak(off[off > 0] - POLE_TO_CURB, W0 / 2, 1.7), peak(-off[off < 0] - POLE_TO_CURB, W0 / 2, 1.7)
        obs[id(e)] = (r, l, W0, L)
        mid = at(e.p, [L / 2])[0]
        if r and l and r[1] >= 2 and l[1] >= 2 and 0.72 * W0 < r[0] + l[0] < 1.45 * W0 + 2:
            street[e.name, e.oneway].append(
                (mid[0], mid[1], (r[0] + l[0]), (r[0] - l[0]) / 2, math.log(1 + min(r[1], l[1])) * math.sqrt(L))
            )
    for e in E:
        if id(e) not in obs:
            continue
        r, l, W0, L = obs[id(e)]
        mid = at(e.p, [L / 2])[0]
        near = (
            [
                (w * math.exp(-math.hypot(x - mid[0], z - mid[1]) / 350), W, sh)
                for x, z, W, sh, w in street[e.name, e.oneway]
            ]
            if e.name
            else []
        )
        near = [q for q in near if q[0] > 0.5]
        both = r and l and 0.72 * W0 < r[0] + l[0] < 1.45 * W0 + 2
        if both and (r[1] >= 2 and l[1] >= 2 or not near):
            e.R, e.L, e.measured = r[0], l[0], 2
        elif near:
            w = np.array(near)
            Wn = _wmed(w[:, 1], w[:, 0])
            if abs(Wn - W0) > 3.2 and not both:
                Wn = W0
            if r and (not l or r[1] >= l[1]) and abs(r[0] - Wn / 2) < 1.6:
                e.R = r[0]
                e.L = Wn - r[0]
                e.measured = 1
            elif l and abs(l[0] - Wn / 2) < 1.6:
                e.L = l[0]
                e.R = Wn - l[0]
                e.measured = 1
            else:
                sh = _wmed(w[:, 2], w[:, 0])
                e.R, e.L = Wn / 2 + sh, Wn / 2 - sh
        elif r and r[1] >= 2 and abs(r[0] - W0 / 2) < 1.3:
            e.R, e.L, e.measured = r[0], W0 - r[0], 1
        elif l and l[1] >= 2 and abs(l[0] - W0 / 2) < 1.3:
            e.L, e.R, e.measured = l[0], W0 - l[0], 1
    return E


def _wmed(v, w):
    o = np.argsort(v)
    k = np.cumsum(w[o])
    return float(v[o][np.searchsorted(k, k[-1] / 2)])


def finish(e, pos, sigma):
    """Smooth, pin the ends to their nodes (or keep them where they are: pos None), resample to stations; everything measured along the edge is stretched with it."""
    q = smooth(e.p, sigma)
    q[0], q[-1] = (pos[e.a], pos[e.b]) if pos else (e.p[0], e.p[-1])
    e.p = resample(q, STEP)
    e.length = float(cum(e.p)[-1])
    k = e.length / max(e.sec[-1][1], 1e-6)
    e.sec = [(a * k, b * k, t, r) for a, b, t, r in e.sec]
    e.nodes = [(u * k, v) for u, v in e.nodes]


def straighten(E, pos):
    """Shift centrelines to the middle of the measured curbs, move intersections with them, smooth the traced kinks, resample to stations. -> Warp for everything else in OSM"""
    A = collections.defaultdict(lambda: [np.zeros((2, 2)), np.zeros(2)])
    streets = [e for e in E if e.cls <= C_LOCAL]
    for e in streets:
        sh = (e.R - e.L) / 2
        L = cum(e.p)[-1]
        q = at(e.p, [0, min(12.0, L / 2), max(L - 12.0, L / 2), L])
        w = (1.0 if e.measured else 0.15) * (1 if e.cls <= C_TERTIARY else 0.6)
        for n, d in ((e.a, q[1] - q[0]), (e.b, q[3] - q[2])):
            d = d / max(np.hypot(*d), 1e-9)
            r = np.array([-d[1], d[0]])
            A[n][0] += w * np.outer(r, r)
            A[n][1] += w * r * sh
    move = {n: np.linalg.solve(M + np.eye(2) * 0.05, b) for n, (M, b) in A.items()}
    raw = []
    for e in streets:
        L = cum(e.p)[-1]
        a, b = move[e.a], move[e.b]
        q = resample(e.p, 2.0)
        S = cum(q)
        r = right(tangents(q))
        sh = np.clip((e.R - e.L) / 2, -2.5, 2.5)
        reach = min(18.0, L / 2)
        wa, wb = np.clip(1 - S / reach, 0, 1), np.clip(1 - (S[-1] - S) / reach, 0, 1)
        wa, wb = wa * wa * (3 - 2 * wa), wb * wb * (3 - 2 * wb)
        old = e.p
        e.p = q + r * sh * (1 - np.clip(wa + wb, 0, 1))[:, None] + a * wa[:, None] + b * wb[:, None]
        e.L = e.R = (e.L + e.R) / 2
        e.cross = (old, L)
    for n, m in move.items():
        pos[n] = pos[n] + m
    for e in streets:
        finish(e, pos, 7.0 if e.cls <= C_RAMP else 5.0)
        old, L = e.cross
        q = at(old, np.linspace(0, L, len(e.p)))
        raw.append((q, e.p - q))
        e.cross = None
    W = Warp(raw)
    done = set(move)
    for e in E:
        if e.cls <= C_LOCAL:
            continue
        for n in (e.a, e.b):
            if n not in done:
                pos[n] = W(pos[n][None])[0]
                done.add(n)
        e.p = W(resample(e.p, 3.0))
        finish(e, pos, 2.0)
    return W


# ------------------------------------------------------------------------------------------------ junctions
def pair_carriageways(E):
    """One-way streets that run beside an opposite one-way street of the same name: e.pair = the other edge (Spadina, University, Lake Shore, ...)."""
    X = [e for e in E if e.oneway and e.name and e.cls <= C_LOCAL and e.cls != C_RAMP]
    if not X:
        return
    P, O, D = (
        np.concatenate([e.p for e in X]),
        np.concatenate([np.full(len(e.p), i) for i, e in enumerate(X)]),
        np.concatenate([tangents(e.p) for e in X]),
    )
    T = cKDTree(P)
    for i, e in enumerate(X):
        m = at(np.c_[e.p, tangents(e.p)], np.linspace(0.2, 0.8, 5) * cum(e.p)[-1])
        votes = collections.Counter()
        for q in m:
            for j in T.query_ball_point(q[:2], 48):
                if O[j] != i and X[O[j]].name == e.name and X[O[j]].layer == e.layer and D[j] @ q[2:] < -0.9:
                    votes[O[j]] += 1 / (3 + np.hypot(*(P[j] - q[:2])))
        if votes:
            e.pair = X[votes.most_common(1)[0][0]]


def separate(E, pos, gap=1.0):
    """Lane counts make some carriageways of the expressways overlap. Move them apart until a median barrier fits, ramps follow at their ends."""
    M = [e for e in E if e.cls == C_MOTORWAY and e.oneway]
    if not M:
        return
    P, D = np.concatenate([e.p for e in M]), np.concatenate([tangents(e.p) for e in M])
    hw = np.concatenate([np.full(len(e.p), (e.L + e.R) / 2) for e in M])
    nm = np.concatenate([np.full(len(e.p), hash(e.name)) for e in M])
    T = cKDTree(P)
    at_node, S = collections.defaultdict(list), []
    for e in M:
        t = tangents(e.p)
        r = right(t)
        w = (e.L + e.R) / 2
        s = np.zeros(len(e.p))
        for i, l in enumerate(T.query_ball_point(e.p, 30)):
            l = np.array(l)
            l = l[(D[l] @ t[i] < -0.9) & (nm[l] == hash(e.name))]
            if len(l):
                q = P[l] - e.p[i]
                d = -(q @ r[i])
                k = np.abs(q @ t[i]) < 6
                d, l = d[k], l[k]
                s[i] = np.max(gap - (d - w - hw[l]), initial=0) / 2 if len(d) and d.min() > 0 else 0
        s = ndimage.gaussian_filter1d(ndimage.maximum_filter1d(np.minimum(s, 3.0), 15), 12, mode='nearest')
        S.append(s)
        at_node[e.a].append((r[0] * s[0]))
        at_node[e.b].append(r[-1] * s[-1])
    move = {n: np.mean(v, 0) for n, v in at_node.items()}
    for e, s in zip(M, S):
        u = cum(e.p)
        r = right(tangents(e.p))
        L = u[-1]
        fix = lambda n, k, d: (move[n] - r[k] * s[k]) * np.clip(1 - d / min(60, L), 0, 1)[:, None] ** 2
        e.p = e.p + r * s[:, None] + fix(e.a, 0, u) + fix(e.b, -1, L - u)
    for e in E:
        if e.cls == C_MOTORWAY and e.oneway:
            continue
        u = cum(e.p)
        L = u[-1]
        for n, d in ((e.a, u), (e.b, L - u)):
            if n in move:
                e.p = e.p + move[n] * np.clip(1 - d / min(60, L), 0, 1)[:, None] ** 2
    for n, v in move.items():
        pos[n] = np.asarray(pos[n]) + v
    for e in E:
        if e.a in move or e.b in move:
            finish(e, pos, 2.0)
    # a ramp that has left the expressway keeps clear of it, so that both can have their own wall and level
    P, D, W = (
        np.concatenate([e.p for e in M]),
        np.concatenate([tangents(e.p) for e in M]),
        np.concatenate([np.full(len(e.p), (e.L + e.R) / 2) for e in M]),
    )
    T = cKDTree(P)
    ends = {n for e in M for n in (e.a, e.b)}
    for e in E:
        if e.cls != C_RAMP:
            continue
        t = tangents(e.p)
        r = right(t)
        k = len(e.p)
        d, i = T.query(e.p)
        q = P[i] - e.p
        x = (q * r).sum(1)
        full = W[i] + (e.L + e.R) / 2
        ratio = np.where((np.abs((D[i] * t).sum(1)) > 0.94) & (np.abs((q * t).sum(1)) < 6), np.abs(x) / full, 9.0)
        s = np.zeros(k)
        lab, m = ndimage.label(ratio < 1.12)
        for j in range(1, m + 1):
            l = np.flatnonzero(lab == j)
            at_end = l[0] == 0 and e.a in ends or l[-1] == k - 1 and e.b in ends
            if ratio[l].min() < 0.7 and not at_end:
                continue  # it crosses above or below
            w = l[ratio[l] > 0.72]
            s[w] = -np.sign(x[w]) * np.maximum(full[w] + gap - np.abs(x[w]), 0)
        if np.abs(s).max() > 0.05:
            s = ndimage.gaussian_filter1d(s, 5, mode='nearest')
            e.p = e.p + r * s[:, None]
            finish(e, pos, 2.0)


def align(E):
    """Expressways gain and lose lanes on the right: the left edge runs straight on through every joint, and a ramp ends in the lane that it becomes. For that the ends of edges move sideways from their node."""
    at_ = collections.defaultdict(list)
    [at_[n].append((e, k)) for e in E for k, n in ((0, e.a), (1, e.b))]
    lanes = lambda e, k: max(1, section_lanes(e, *e.sec[-1 if k else 0][2:])['f'])
    W = lambda e: e.L + e.R
    done = set()

    def ahead(e, k, d):
        S = cum(e.p)
        return at(e.p, [max(S[-1] - d, 0) if k else min(d, S[-1])], S)[0]

    def push(e, k, v, reach):
        u = cum(e.p)
        d = u[-1] - u if k else u
        w = np.clip(1 - d / min(reach, u[-1] * 0.8), 0, 1)[:, None]
        e.p = e.p + v * w * w * (3 - 2 * w)
        done.add(id(e))

    jobs = []
    for l in at_.values():
        if len(l) not in (2, 3) or any(e.cls > C_RAMP or not e.oneway for e, _ in l):
            continue
        come, go = [q for q in l if q[1]], [q for q in l if not q[1]]
        if not come or not go:
            continue
        (z, kz), rest = (go[0], come) if len(go) == 1 and len(come) > 1 else (come[0], go)
        t = ahead(z, kz, 12) - ahead(z, kz, 0)
        t = (-t if kz else t) / max(np.hypot(*t), 1e-6)
        r = np.array([-t[1], t[0]])
        m, km = min(rest, key=lambda q: (q[0].cls, -W(q[0])))
        side = 1
        for e, k in rest:
            if e is not m:
                far = min(70.0, cum(e.p)[-1], cum(m.p)[-1])
                x = float((ahead(e, k, far) - ahead(m, km, far)) @ r)
                side = 1 if x > 0 else -1
                jobs.append((e, k, m, r, side, (W(z) - W(m)) / 2 + LANE_FAST * (lanes(z, kz) - lanes(e, k)) / 2))
        push(z, kz, r * side * (W(z) - W(m)) / 2, 90.0)
    for e, k, m, r, side, goal in jobs:  # the ramp keeps to its lane until its own course leads farther out
        q = m.p
        T = cKDTree(q)
        n = right(tangents(q))
        i = T.query(e.p)[1]
        g = n[i] * np.sign(n[i] @ r)[:, None] * side
        lat = ((e.p - q[i]) * g).sum(1)
        u = cum(e.p)
        u = u[-1] - u if k else u
        o = np.argsort(u)
        v = np.maximum(goal - lat[o], 0)
        stop = np.flatnonzero(v <= 0)
        v[stop[0] if len(stop) else len(v) :] = 0
        v = ndimage.gaussian_filter1d(np.r_[2 * v[0] - v[:0:-1], v], 3.0)[len(v) - 1 :]
        v[0] = goal - lat[o[0]]
        w = np.clip((u.max() - u[o]) / 40, 0, 1)
        s = np.zeros(len(v))
        s[o] = v * w
        e.p = e.p + g * s[:, None]
        done.add(id(e))
    for e in E:
        if id(e) in done:
            finish(e, None, 2.0)


def lengthen(E, pos, room=12.0):
    """A street bridge that ends right beside the road below gets a longer deck, taken from the street it joins, so that the bank under its end has room to come down."""
    legs = collections.defaultdict(list)
    [legs[v].append(e) for e in E if e.cls <= C_LOCAL for v in (e.a, e.b)]
    low = [e for e in E if e.cls <= C_LOCAL and e.layer <= 0]
    body = np.array([shapely.LineString(e.p).buffer((e.L + e.R) / 2, cap_style='flat') for e in low], dtype=object)
    T = shapely.STRtree(body)
    done = 0
    for e in E:
        if e.layer <= 0 or not C_RAMP < e.cls <= C_LOCAL:
            continue
        for k in (0, 1):
            v = e.b if k else e.a
            o = [x for x in legs[v] if x is not e]
            if len(legs[v]) != 2 or not o or o[0].layer or o[0].cls <= C_RAMP:
                continue
            o = o[0]
            L, M = cum(e.p)[-1], cum(o.p)[-1]
            q = at(e.p, [max(L - 30.0, 0), L] if k else [min(30.0, L), 0])
            under = [
                i
                for i in T.query(shapely.LineString(q), predicate='intersects')
                if not {e.a, e.b} & {low[i].a, low[i].b}
            ]
            if not under:
                continue
            d = min(room - min(shapely.distance(body[i], shapely.Point(q[1])) for i in under), 14.0, M - 14.0)
            if d < 1:
                continue
            fwd = o.a == v
            p = o.p if fwd else o.p[::-1]
            u = cum(p)
            cut = at(p, [d], u)
            piece = np.r_[p[(u > 0.3) & (u < d - 0.3)], cut]
            o.p = np.r_[cut, p[u > d + 0.3]]
            o.p = o.p if fwd else o.p[::-1]
            pos[v] = cut[0]
            done += 1
            seen = [(w if fwd else M - w, i) for w, i in o.nodes]
            o.sec = (
                [(max(a - d, 0.0), b - d, t, r) for a, b, t, r in o.sec if b > d]
                if fwd
                else [(a, min(b, M - d), t, r) for a, b, t, r in o.sec if a < M - d]
            )
            o.nodes = [(w - d if fwd else w, i) for w, i in o.nodes if (w > d if fwd else w < M - d)]
            if k:
                e.p = np.r_[e.p, piece]
                a, b, t, r = e.sec[-1]
                e.sec[-1] = (a, b + d, t, r)
                e.nodes += [(L + w, i) for w, i in seen if w <= d]
            else:
                e.p = np.r_[piece[::-1], e.p]
                e.sec = [(a + d if n else 0.0, b + d, t, r) for n, (a, b, t, r) in enumerate(e.sec)]
                e.nodes = [(d - w, i) for w, i in seen[::-1] if w <= d] + [(w + d, i) for w, i in e.nodes]
            for x in (e, o):
                finish(x, None, 1.0)
    return done


def halve(e, u, v, pos):
    """Cuts an edge at arc length u. v: id of the new node. -> the second half"""
    S = cum(e.p)
    x = at(e.p, [u], S)
    i = np.searchsorted(S, u)
    f = Edge(**{k: getattr(e, k) for k in Edge.__slots__})
    pos[v] = x[0]
    e.p, f.p = np.r_[e.p[:i], x], np.r_[x, e.p[i:]]
    e.b = f.a = v
    f.sec, e.sec = (
        [(max(a - u, 0.0), b - u, t, r) for a, b, t, r in e.sec if b > u],
        [(a, min(b, u), t, r) for a, b, t, r in e.sec if a < u],
    )
    f.nodes, e.nodes = [(w - u, q) for w, q in e.nodes if w > u], [(w, q) for w, q in e.nodes if w <= u]
    for q in (e, f):
        finish(q, None, 1.0)
    return f


def part(E, pos):
    """A ramp that leaves an elevated road and later runs below it is cut in two where it is farthest from it: decks are drawn as sheets, and no sheet may cover itself. -> the new edges"""
    legs = collections.defaultdict(list)
    [legs[v].append(e) for e in E if e.cls <= C_RAMP and e.layer > 0 for v in (e.a, e.b)]
    new = []
    for e in [e for e in E if e.cls == C_RAMP and e.layer > 0]:
        for v, k in ((e.a, 0), (e.b, 1)):
            for f in legs[v]:
                if f is e or f.cls == C_RAMP:
                    continue
                L = cum(e.p)[-1]
                u = np.arange(0.0, L, 2.0)
                gap = (
                    shapely.distance(shapely.LineString(f.p), shapely.points(at(e.p, L - u if k else u)))
                    - (e.L + e.R + f.L + f.R) / 2
                )
                out = np.flatnonzero(gap > 0.9)
                back = np.flatnonzero(gap[out[0] :] < 0) if len(out) else out
                if len(back):
                    i = out[0] + int(gap[out[0] : out[0] + back[0]].argmax())
                    new.append(halve(e, L - u[i] if k else u[i], -1 - len(new), pos))
                    break
            else:
                continue
            break
    return new


def clusters(E, pos):
    """Nodes that make up one physical intersection (both halves of a divided street, short offsets) share a cluster. -> {node: cluster id}"""
    deg = collections.Counter()
    up = {}
    for e in E:
        if e.cls <= C_LOCAL:
            deg[e.a] += 1
            deg[e.b] += 1
    find = lambda n: n if up.setdefault(n, n) == n else find(up[n])
    for e in sorted(
        (e for e in E if e.cls <= C_LOCAL and e.cls not in (C_MOTORWAY, C_RAMP) and e.a != e.b), key=lambda e: e.length
    ):
        if e.length < 32 and deg[e.a] > 2 and deg[e.b] > 2 and (e.length < 14 or e.pair is None):
            up[find(e.a)] = find(e.b)
    ids = {}
    return {n: ids.setdefault(find(n), len(ids)) for n in deg}, deg


def signals(E, pos, cl, deg):
    """City traffic signals and pedestrian crossovers -> intersections or mid-block positions."""
    out = []
    ns = [n for n in cl if deg[n] > 2]
    T = cKDTree(np.array([pos[n] for n in ns]))
    X = [e for e in E if C_PRIMARY <= e.cls <= C_LOCAL]
    L = shapely.STRtree([shapely.LineString(e.p) for e in X])
    for kind, f in (('signal', 'signals'), ('crossover', 'crossovers')):
        for g in json.load(open(f'{RAW}/city/{f}.geojson'))['features']:
            a = g['properties']
            lo, la = g['geometry']['coordinates'][0]
            if not (-79.47 < lo < -79.31 and 43.60 < la < 43.705):
                continue
            q = np.array([float(v) for v in ll2w(la, lo)])
            d, i = T.query(q)
            r = {
                'px': a['PX'],
                'kind': kind,
                'main': a['MAIN_STREET'],
                'side': a['SIDE1_STREET'],
                'x': round(float(q[0]), 2),
                'z': round(float(q[1]), 2),
                'cluster': -1,
                'edge': -1,
                's': 0.0,
            }
            mid = kind == 'crossover' or a.get('MIDBLOCK_ROUTE') not in (None, 'None')
            if d < (12 if mid else 34):
                r['cluster'] = cl[ns[i]]
            else:
                j = L.query_nearest(shapely.Point(q), max_distance=22)
                if not len(j):
                    continue
                r['edge'] = X[j[0]]
                r['s'] = shapely.LineString(X[j[0]].p).project(shapely.Point(q))
            out.append(r)
    return out


def stop_control(E, cl, deg, sig):
    """e.stop = (control at a, control at b): 0 none, 1 stop sign, 2 yield, 3 signal."""
    tag = {e['id']: e['tags'] for e in osm('nodes') if e['tags'].get('highway') in ('stop', 'give_way')}
    lit = {r['cluster'] for r in sig if r['cluster'] >= 0}
    for e in E:
        o = [0, 0]
        for u, n in e.nodes:
            t = tag.get(n)
            if t is None:
                continue
            v = 1 if t['highway'] == 'stop' else 2
            if t.get('stop') == 'all' and u in (0, e.length):
                o[0 if u == 0 else 1] = v
            elif u > 0 and u < e.length:
                o[0 if u < min(e.length / 2, 30) and not e.oneway else 1] = v
        if e.cls <= C_LOCAL:
            if cl.get(e.a) in lit and deg[e.a] > 2:
                o[0] = 3
            if cl.get(e.b) in lit and deg[e.b] > 2:
                o[1] = 3
        e.stop = o


# ------------------------------------------------------------------------------------------------ cross-section
def strips(e, o, W, tram_x=()):
    """Fit the lane layout of one section into pavement width W. -> [[kind, dir, turn, x0, x1]] from the left curb to the right curb, x relative to the pavement centre.
    kinds: D drive, T drive lane with streetcar track, B bike, b painted buffer, P parking, S shoulder. A strip under construction is [kind, dir, turn, comfortable width, least width]."""
    lw = LANE_W if e.cls <= C_TERTIARY else 3.1
    D = lambda d, turns, i: ['D', d, turns[i] if i < len(turns) else '', lw, 2.75]
    back, ahead = [D(-1, o['tb'], i) for i in reversed(range(o['b']))], [D(1, o['tf'], i) for i in range(o['f'])]

    def curb(sd):  # what lies between the curb and the drive lanes, curb first
        d = -1 if sd == 'l' and not e.oneway else 1
        bk = o['bike_' + sd]
        bd = -d if o['contra_' + sd] else d
        q = (
            [['B', bd, '', 1.8, 1.5], ['b', 0, '', 0.7, 0.3]]
            if bk == 2
            else [['B', bd, '', 2.0, 2.0], ['b', 0, '', 0.5, 0.5]]
            if bk == 3
            else []
        )  # a track that is mapped on its own only where it fits between the curbs
        if o['park_' + sd] == 1:
            q += [['P', d, '', PARK_W, 1.9]]
        return q + ([['B', bd, '', 1.6, 1.4]] if bk == 1 else [])

    def fit(S, w, free):
        """Make strips S fill width w. free: sides ('l', 'r') where a curb lane may gain or lose parking."""
        need = lambda k: sum(q[k] for q in S)
        while S and need(4) > w + 0.35 and any(q[0] in 'PbB' for q in S):
            S.pop(max((i for i, q in enumerate(S) if q[0] in 'PbB'), key=lambda i: 'BbP'.index(S[i][0])))
        while len(S) > 1 and need(4) > w + 0.35 and free != 'lr':
            S.pop(0 if free == 'l' else -1)
        for sd in ('r', 'l'):  # room for parked cars that OSM does not mention
            if sd in free and w - need(3) > 1.8 and not any(q[0] == 'P' for q in S) and C_RAMP < e.cls <= C_LOCAL:
                n = {0: 0, 1: 1, 2: 2, 3: 2}[o['bike_' + sd]] if S and S[0 if sd == 'l' else -1][0] == 'B' else 0
                S.insert(
                    n if sd == 'l' else len(S) - n,
                    ['P', -1 if sd == 'l' and not e.oneway else 1, '', min(w - need(3), PARK_W), 1.9],
                )
        if not S:
            return S
        rem = w - need(3)
        if rem < 0:  # squeeze everything toward its least width, then uniformly
            f = min(1, -rem / max(need(3) - need(4), 1e-6))
            for q in S:
                q[3] -= (q[3] - q[4]) * f
            k = w / need(3)
            for q in S:
                q[3] *= k
        else:  # spare width goes to the lanes at the curb, a little to the rest
            v = np.array(
                [
                    1.0
                    if q[0] == 'P'
                    else (2.0 if i in (0, len(S) - 1) else 0.6)
                    if q[0] == 'D'
                    else 0.25
                    if q[0] == 'B'
                    else 0.5
                    if q[0] == 'S'
                    else 0.1
                    for i, q in enumerate(S)
                ]
            )
            for q, k in zip(S, v / v.sum()):
                q[3] += rem * k
        return S

    if e.cls in (C_MOTORWAY, C_RAMP):  # where a lane ends the others run straight on: spare width lies on the right
        S = back + ahead
        k = LANE_FAST if len(S) > 1 else 4.2
        free = W - k * len(S)
        l = max(0.3, min(free / 2, 1.2 if e.cls == C_MOTORWAY else 0.8) if e.oneway else free / 2)
        for q in S:
            q[3] = k
        S = fit([['S', 0, '', l, 0.2]] + S + [['S', 0, '', max(0.3, free - l), 0.2]], W, '')
    elif len(tram_x):  # lanes with tracks sit exactly on their tracks, the rest fills the two sides
        x = sorted(tram_x)[:2]
        w = float(np.clip(x[1] - x[0], 2.9, 3.5)) if len(x) > 1 else TRACK_LANE_W
        m = sum(x) / len(x) - w * len(x) / 2
        wl, wr = m + W / 2, W / 2 - m - w * len(x)
        if e.oneway:
            nl = (
                o['tram_at']
                if o['tram_at'] >= 0 and len(x) == 1
                else max(0, round((wl - sum(q[3] for q in curb('l'))) / 3.2))
            )
            L, R = ahead[:nl], ahead[nl + len(x) :]
            T = [['T', 1, a[2], w, w] for a in (ahead[nl : nl + len(x)] + [D(1, [], 0)] * 2)[: len(x)]]
        else:
            L, R = back, ahead
            T = []
            if len(x) > 1 or x[0] < 0:
                T += [['T', -1, L.pop()[2] if L else '', w, w]]
            if len(x) > 1 or x[0] >= 0:
                T += [['T', 1, R.pop(0)[2] if R else '', w, w]]
        L, R = fit(curb('l') + L, wl, 'l') if wl > 1.5 else [], fit(R + curb('r')[::-1], wr, 'r') if wr > 1.5 else []
        if not L:
            T[0][3] += wl
        if not R:
            T[-1][3] += wr
        S = L + T + R
    else:
        S = fit(
            curb('l') + back + [D(1, [], 0)] * o['rev'] + ahead + curb('r')[::-1], W, 'lr'
        )  # rev: the middle lane of Jarvis Street changes its direction during the day
    x = np.cumsum([0] + [q[3] for q in S]) - W / 2
    return [[q[0], q[1], q[2], round(float(x[i]), 3), round(float(x[i + 1]), 3)] for i, q in enumerate(S)]


def closed_tram(t):
    """Streetcar track out of service (Queen Street during the Ontario Line works, old sidings) or not open yet: it lies in the pavement like any other."""
    return t.get('railway') in ('disused', 'construction') and 'tram' in (
        t.get('disused:railway'),
        t.get('construction:railway'),
        t.get('construction'),
    )


def tram_tracks(area, warp):
    """Streetcar track, moved with the street it runs in and smoothed as whole lines through every switch, so rails do not wiggle with the tracing. -> [(xz polyline, tags)]"""
    P = []
    pos = {}
    shapely.prepare(area)
    W = []
    use = collections.Counter()
    for wid, t, q, nd in c.ways('rail'):
        if (
            t.get('railway') != 'tram'
            and not closed_tram(t)
            or t.get('tunnel')
            or level(t) < 0
            or t.get('layer', '0').startswith('-')
            or t.get('covered') == 'yes'
            or not shapely.intersects(area, shapely.LineString(q))
        ):
            continue
        W.append((t, warp(q), nd))
        for i, n in enumerate(nd):
            use[n] += 1 if i in (0, len(nd) - 1) else 2
    for t, q, nd in W:  # pieces between switches
        cut = [i for i, n in enumerate(nd) if i in (0, len(nd) - 1) or use[n] > 2]
        for i, j in zip(cut, cut[1:]):
            if seg_len(q[i : j + 1]).sum() > 0.3:
                P.append([nd[i], nd[j], q[i : j + 1], t])
                pos[nd[i]] = q[i]
                pos[nd[j]] = q[j]
    ends = collections.defaultdict(list)
    for i, (a, b, q, _) in enumerate(P):
        r = at(q, [min(3.0, seg_len(q).sum() / 2)])[0] - q[0]
        ends[a].append((i, 0, r / np.hypot(*r)))
        r = at(q[::-1], [min(3.0, seg_len(q).sum() / 2)])[0] - q[-1]
        ends[b].append((i, 1, r / np.hypot(*r)))
    link = {}  # the straightest pairs run through a switch
    for n, X in ends.items():
        for d, a, b in sorted((float(X[i][2] @ X[j][2]), i, j) for i in range(len(X)) for j in range(i)):
            if d < -0.93 and X[a][:2] not in link and X[b][:2] not in link and X[a][0] != X[b][0]:
                link[X[a][:2]] = X[b][:2]
                link[X[b][:2]] = X[a][:2]
    seen = set()
    chains = []
    for i0 in range(len(P)):
        if i0 in seen:
            continue
        chain = [(i0, 0)]
        seen.add(i0)
        for fwd in (1, 0):
            while True:
                i, rev = chain[-1] if fwd else chain[0]
                nx = link.get((i, 1 - rev if fwd else rev))
                if nx is None or nx[0] in seen:
                    break
                seen.add(nx[0])
                chain.insert(len(chain) if fwd else 0, (nx[0], nx[1] if fwd else 1 - nx[1]))
        chains.append(chain)
    fixed = {}
    out = []
    size = lambda ch: sum(seg_len(P[i][2]).sum() for i, _ in ch)
    for ch in sorted(chains, key=size, reverse=True):
        q, s, marks = None, 0.0, []
        for i, rev in ch:
            a, b, p, t = P[i]
            p = p[::-1] if rev else p
            n0, n1 = (b, a) if rev else (a, b)
            L = seg_len(p).sum()
            marks.append((s, s + L, n0, n1, t, rev))
            s += L
            q = p if q is None else np.r_[q, p[1:]]
        d = resample(q, 1.0)
        S = np.linspace(0, s, len(d))
        for n, u in ((marks[0][2], S), (marks[-1][3], s - S)):  # a branch starts where the smoothed main line now is
            if n in fixed:
                k = np.clip(1 - u / 12, 0, 1)
                d = d + (fixed[n] - pos[n]) * (k * k * (3 - 2 * k))[:, None]
        if len(d) > 4:
            h = s / (len(d) - 1)
            g = lambda sg: np.stack([_odd(d[:, k], min(sg / h, len(d) / 5)) for k in range(2)], -1)
            m = g(3.0)
            t = tangents(m)
            bend = np.abs(np.gradient(np.unwrap(np.arctan2(t[:, 1], t[:, 0])))) / h
            bend = ndimage.maximum_filter1d(bend, 9)
            w = ndimage.gaussian_filter1d(np.clip((1 / bend.clip(1e-6) - 60) / 200, 0, 1), 4, mode='nearest')[:, None]
            e0, e1 = d[0].copy(), d[-1].copy()
            d = g(1.6) * (1 - w) + g(11.0) * w
            d[0], d[-1] = e0, e1
        for a, b, n0, n1, t, rev in marks:
            fixed.setdefault(n0, at(d, [a], S)[0])
            fixed.setdefault(n1, at(d, [b], S)[0])
            k = (S > a + 0.3) & (S < b - 0.3)
            p = np.r_[at(d, [a], S), d[k], at(d, [b], S)]
            out.append((p[::-1] if rev else p, t))
    return out


class Warp:
    """Local correction from raw OSM (already on the City frame) to the straightened streets: moves tracks, sidewalks and crossings with their street."""

    def __init__(s, raw):
        s.p, s.d = np.concatenate([a for a, _ in raw]), np.concatenate([b for _, b in raw])
        s.T = cKDTree(s.p)

    @staticmethod
    def load():
        d = np.load(f'{ROADS_DIR}/warp.npz')
        return Warp([(d['p'].astype(np.float64), d['d'].astype(np.float64))])

    def __call__(s, q):
        d, i = s.T.query(q, k=10)
        w = 1 / (d + 1.0) ** 2 * np.clip(1.2 - d / 45, 0, 1) + 1e-12
        w /= w.sum(1, keepdims=True)
        return q + (s.d[i] * w[..., None]).sum(1) * np.clip(1.6 - d[:, :1] / 25, 0, 1)


# ------------------------------------------------------------------------------------------------ build and storage
def build(area, log=True):
    t0 = time.time()
    say = lambda *a: log and print(*a, f'{time.time() - t0:.1f}s', flush=True)
    E, pos = build_topology(area)
    pair_carriageways(E)
    measure(E, pos)
    net_sections.apply(E, c.ways('rail'))
    warp = straighten(E, pos)
    separate(E, pos)
    align(E)
    k = lengthen(E, pos)
    cut = part(E, pos)
    E += cut
    say(
        len(E),
        'edges',
        dict(collections.Counter(CLS[e.cls] for e in E)),
        k,
        'bridge ends moved out,',
        len(cut),
        'ramps cut in two',
    )
    cl, deg = clusters(E, pos)
    sig = signals(E, pos, cl, deg)
    stop_control(E, cl, deg, sig)
    trams = tram_tracks(area, warp)
    say(len(sig), 'signals and crossovers,', len(trams), 'streetcar track pieces')
    # lane layout: streetcar lanes follow the measured track position
    run = [q for q, t in trams if not closed_tram(t)]
    TT = np.concatenate(run) if run else np.zeros((1, 2))
    TD = np.concatenate([tangents(q) for q in run]) if run else np.zeros((1, 2))
    KT = cKDTree(TT)
    for e in E:
        W = e.L + e.R
        out = []
        e.tram = False
        for s0, s1, t, rev in e.sec:
            o = section_lanes(e, t, rev)
            xs = []
            if e.cls <= C_LOCAL and e.layer <= 1 and s1 > s0:
                for q in at(
                    np.c_[e.p, tangents(e.p)], np.linspace(s0, s1, max(3, int((s1 - s0) / 12)) + 2)[1:-1], cum(e.p)
                ):
                    for j in KT.query_ball_point(q[:2], W / 2 - 0.7):
                        if abs(TD[j] @ q[2:]) > 0.985:
                            xs.append((TT[j] - q[:2]) @ np.array([-q[3], q[2]]))
            tx = []
            if len(xs) > 4:
                xs = np.sort(xs)
                g = np.split(xs, np.flatnonzero(np.diff(xs) > 1.2) + 1)
                tx = [float(np.median(v)) for v in g if len(v) > max(3, 0.2 * len(xs))]
            e.tram |= bool(tx)
            st = strips(e, o, W, tx) if e.cls <= C_LOCAL else [['D', 0, '', -W / 2, W / 2]]
            rev = (
                {'rev': sum(q[0] in 'DT' and q[1] < 0 for q in st) + next(i for i, q in enumerate(st) if q[0] in 'DT')}
                if o['rev']
                else {}
            )
            out.append(
                {
                    's0': round(s0, 2),
                    's1': round(s1, 2),
                    'marks': o['marks'] and (o['f'] + o['b'] > 1 or o['bike_l'] or o['bike_r']) and 1 or 0,
                    'strips': st,
                    'surface': t.get('surface', ''),
                }
                | rev
            )
        e.strips = _merge(out)
    from terrain_profiles import rail_tracks, solve, report

    rails = rail_tracks(area)
    H0 = Field.load(f'{ROADS_DIR}/h0.npz')
    solve(E, rails, H0, pos, log)
    if log:
        report(E)
    return E, pos, cl, deg, sig, trams, rails, warp


def _merge(sec):
    """Consecutive sections with the same strips become one; crumbs under 6 m join their neighbour."""
    out = []
    for q in sec:
        if out and (out[-1]['strips'] == q['strips'] and out[-1]['marks'] == q['marks'] or q['s1'] - q['s0'] < 6):
            out[-1]['s1'] = q['s1']
        elif len(out) == 1 and out[0]['s1'] - out[0]['s0'] < 6:
            q['s0'] = out[0]['s0']
            out[0] = q
        else:
            out.append(q)
    return out


class Net:
    """What save() wrote, with the arrays as attributes. e = net.edges[i] gives a light view with p (xyz), strips, name, ..."""

    def __init__(s, d, j):
        s.__dict__.update({k: d[k] for k in d})
        s.meta = j
        s.names = j['names']
        s.signals = j['signals']
        s.edges = [_View(s, i, j['edges'][i]) for i in range(len(s.edge_a))]

    @staticmethod
    def load(design=False):
        """design: with the heights the solver gave the streets, not those of the ground that was bent to them."""
        d = dict(np.load(f'{STAGE}/net.npz'))
        if design:
            d['pts'] = np.c_[d['pts'][:, 0], d['design'], d['pts'][:, 2]]
        return Net(d, json.load(open(f'{STAGE}/net.json')))

    def tram(s, i):
        return s.trk_pts[s.trk_ptr[i] : s.trk_ptr[i + 1]]

    def all_tracks(s):
        return [
            p[a:b] for p, q in ((s.trk_pts, s.trk_ptr), (s.old_pts, s.old_ptr)) for a, b in zip(q[:-1], q[1:])
        ]  # also the streetcar tracks out of service

    def rail(s, i):
        return s.rail_pts[s.rail_ptr[i] : s.rail_ptr[i + 1]]


class _View:
    def __init__(s, n, i, j):
        s.id = i
        s.p = n.pts[n.edge_ptr[i] : n.edge_ptr[i + 1]].astype(np.float64)
        s.a, s.b, s.cls, s.layer, s.oneway = (
            int(n.edge_a[i]),
            int(n.edge_b[i]),
            int(n.edge_cls[i]),
            int(n.edge_layer[i]),
            bool(n.edge_oneway[i]),
        )
        s.width, s.length, s.name, s.pair, s.stop, s.link = (
            float(n.edge_width[i]),
            float(n.edge_len[i]),
            n.names[n.edge_name[i]],
            int(n.edge_pair[i]),
            n.edge_stop[i],
            bool(n.edge_link[i]),
        )
        s.sections = j['sections']
        s.tags = j.get('tags', {})
        s.marked = j['nodes']
        s.deck = bool(n.edge_deck[i])

    @property
    def xz(s):
        return s.p[:, [0, 2]]

    @property
    def y(s):
        return s.p[:, 1]


def on_deck(e, y, H0):
    """A structure with something under it, as opposed to a street on the ground (many OSM bridges only cross a buried trench)."""
    return e.layer > 0 and np.abs(y - H0(e.p[:, 0], e.p[:, 1])).max() > (1.2 if e.cls <= C_LOCAL else 2.0)


def save(E, pos, cl, deg, sig, trams, rails, H, H0):
    """Everything downstream reads net.npz + net.json. H = conformed ground, used for the height of lanes, drives and tracks."""
    ids = {}
    [ids.setdefault(n, len(ids)) for e in E for n in (e.a, e.b)]
    P = np.array([pos[n] for n in ids])
    eid = {id(e): i for i, e in enumerate(E)}
    names = {}
    nid = lambda s: names.setdefault(s, len(names))
    nid('')
    minor = collections.Counter(n for e in E if e.cls > C_LOCAL for n in (e.a, e.b))
    lit = {}
    [lit.setdefault(r['cluster'], i) for i, r in enumerate(sig) if r['cluster'] >= 0]
    kind = [
        0 if deg.get(n, 0) > 2 else 1 if deg.get(n, 0) == 2 else 2 if deg.get(n, 0) == 1 and not minor[n] else 3
        for n in ids
    ]
    y = [e.y if e.y is not None else H(e.p[:, 0], e.p[:, 1]) for e in E]
    ny = np.zeros(len(ids))
    nw = np.zeros(len(ids))
    for e, v in zip(E, y):
        for n, h in ((e.a, v[0]), (e.b, v[-1])):
            w = 1e3 if e.cls <= C_LOCAL else 1.0
            ny[ids[n]] += h * w
            nw[ids[n]] += w
    ny /= np.maximum(nw, 1e-9)
    f32 = lambda a: np.asarray(a, np.float32)
    ptr = lambda L: np.r_[0, np.cumsum([len(q) for q in L])].astype(np.int32)
    cat = lambda L: f32(np.concatenate(L)) if L else np.zeros((0, 3), np.float32)
    ty, old = (
        [np.c_[q[:, 0], H(q[:, 0], q[:, 1]), q[:, 1]] for q, t in trams if closed_tram(t) == k] for k in (False, True)
    )
    trams = [q for q in trams if not closed_tram(q[1])]
    ry = [np.c_[r.p[:, 0], r.y, r.p[:, 1]] for r in rails]
    np.savez_compressed(
        f'{STAGE}/net.npz',
        node_pos=f32(np.c_[P[:, 0], ny, P[:, 1]]),
        node_osm=np.array(list(ids)),
        node_deg=np.array([deg.get(n, 0) for n in ids], np.uint8),
        node_kind=np.array(kind, np.uint8),
        node_cluster=np.array([cl.get(n, -1) for n in ids], np.int32),
        node_signal=np.array([lit.get(cl.get(n, -1), -1) if deg.get(n, 0) > 2 else -1 for n in ids], np.int32),
        edge_a=np.array([ids[e.a] for e in E], np.int32),
        edge_b=np.array([ids[e.b] for e in E], np.int32),
        edge_cls=np.array([e.cls for e in E], np.uint8),
        edge_layer=np.array([e.layer for e in E], np.int8),
        edge_deck=np.array([on_deck(e, v, H0) for e, v in zip(E, y)], np.uint8),
        edge_oneway=np.array([e.oneway for e in E], np.uint8),
        edge_link=np.array([e.link for e in E], np.uint8),
        edge_limit=np.array([e.limit for e in E], np.uint8),
        edge_width=f32([e.L + e.R for e in E]),
        edge_len=f32([e.length for e in E]),
        edge_name=np.array([nid(e.name) for e in E], np.int32),
        edge_pair=np.array([eid[id(e.pair)] if e.pair is not None else -1 for e in E], np.int32),
        edge_stop=np.array([e.stop for e in E], np.uint8),
        edge_measured=np.array([e.measured or 0 for e in E], np.uint8),
        edge_lanes=np.array(
            [[max(sum(q[0] in 'DT' and q[1] == d for q in s['strips']) for s in e.strips) for d in (1, -1)] for e in E],
            np.uint8,
        ),
        edge_ptr=ptr([e.p for e in E]),
        pts=cat([np.c_[e.p[:, 0], v, e.p[:, 1]] for e, v in zip(E, y)]),
        design=f32(np.concatenate(y)),
        old_ptr=ptr(old),
        old_pts=cat(old),
        trk_ptr=ptr(ty),
        trk_pts=cat(ty),
        trk_name=np.array([nid(t.get('name', '')) for _, t in trams], np.int32),
        trk_service=np.array([t.get('service') in ('yard', 'siding', 'spur') for _, t in trams], np.uint8),
        rail_ptr=ptr(ry),
        rail_pts=cat(ry),
        rail_layer=np.array([r.layer for r in rails], np.int8),
        rail_service=np.array(
            [{'': 0, 'crossover': 1, 'siding': 2, 'yard': 3, 'spur': 4}.get(r.service, 2) for r in rails], np.uint8
        ),
    )
    for r in sig:
        r['edge'] = eid[id(r['edge'])] if r['edge'] != -1 else -1
    keep = ('surface', 'service', 'access', 'maxheight', 'junction', 'bridge', 'tunnel', 'covered', 'width')
    J = {
        'version': 1,
        'classes': CLS,
        'names': None,
        'signals': sig,
        'edges': [
            {
                'sections': e.strips,
                'nodes': [[round(float(u), 1), int(n)] for u, n in e.nodes if 0 < u < e.length and n in _SPECIAL()],
                'tags': {k: e.tags[k] for k in keep if k in e.tags},
            }
            for e in E
        ],
    }
    J['names'] = list(names)
    json.dump(J, open(f'{STAGE}/net.json', 'w'), separators=(',', ':'))
    return ids


_sp = None


def _SPECIAL():
    """OSM nodes worth remembering along an edge: crossings, stop signs, tram stops, gates."""
    global _sp
    if _sp is None:
        _sp = {
            e['id']
            for e in osm('nodes')
            if e['tags'].get('highway') in ('crossing', 'stop', 'give_way', 'bus_stop', 'traffic_signals')
            or e['tags'].get('railway') in ('tram_stop', 'stop')
        }
    return _sp


if __name__ == '__main__':
    area = window(sys.argv[1] if len(sys.argv) > 1 else 'all').buffer(140)
    E, pos, cl, deg, sig, trams, rails, warp = build(area)
    np.savez_compressed(f'{ROADS_DIR}/warp.npz', p=warp.p.astype(np.float32), d=warp.d.astype(np.float32))
    H0 = Field.load(f'{ROADS_DIR}/h0.npz')
    save(E, pos, cl, deg, sig, trams, rails, H0, H0)
    net_sections.stages()
    n = Net.load()
    print(
        'net.npz',
        len(n.edges),
        'edges',
        len(n.node_pos),
        'nodes',
        round(os.path.getsize(f'{STAGE}/net.npz') / 1e6, 1),
        'MB',
        round(os.path.getsize(f'{STAGE}/net.json') / 1e6, 1),
        'MB json',
    )
