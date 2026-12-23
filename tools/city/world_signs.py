"""Traffic signals on their masts, cabinets, stop signs, street names, one-way, speed and parking signs. Used by props.py."""

from world_place import *


class Approaches:
    """Street lanes grouped by street and direction at their end: heading h, right-hand and left-hand edge of the row, middle c of the lane ends."""

    def __init__(s, g):
        at_, P = g['lane_pts_at'].astype(int), g['lane_pts'][:, [0, 2]].astype(float)
        s.first, s.last = P[at_[:-1]], P[at_[1:] - 1]
        s.h1 = P[at_[1:] - 1] - P[np.maximum(at_[1:] - 2, at_[:-1])]
        s.h0 = P[np.minimum(at_[:-1] + 1, at_[1:] - 1)] - P[at_[:-1]]
        for h in (s.h0, s.h1):
            h /= np.maximum(np.hypot(*h.T), 1e-6)[:, None]
        s.g = g
        s.car = np.isin(g['lane_kind'], (0, 1, 2)) & (g['lane_edge'] >= 0)
        s.by = collections.defaultdict(list)
        [
            s.by[int(g['lane_edge'][i]), int(g['lane_dir'][i])].append(int(i))
            for i in np.flatnonzero(s.car & (g['lane_stop'] >= 0))
        ]

    def row(s, L):
        L = np.array(L)
        h = unit(s.h1[L].mean(0))
        c_ = s.last[L].mean(0)
        lat = (s.last[L] - c_) @ rot(h)
        return h, c_, float(lat.max()) + 1.6, float(-lat.min()) + 1.6


def corner(K, C, c_, h, right_, lat, ahead, reach=16.0):
    """Curb sample on the far side of a junction: beside the exit on its right (or left), else on the curb that faces the driver."""
    r = rot(h) * (1 if right_ else -1)
    i = np.array(C.tree.query_ball_point(c_ + h * ahead + r * lat, reach), int)
    if not len(i):
        return None
    q = C.p[i] - c_
    a, l = q @ h, q @ r
    along = (C.n[i] @ r) > 0.55
    cost = (
        np.abs(l - lat)
        + 0.35 * np.abs(a - ahead)
        + np.where(along, 0.0, 5.0)
        + np.where((C.n[i] @ h > 0.5) & (a > 6), 0.0, np.where(along, 0.0, 8.0))
        + 6.0 * C.drive[i]
        + 2.0 * C.walk[i]
        + np.where(a < 6, 30.0, 0.0)
    )
    return i[np.argmin(cost)]


def signals(K, C, X, A, rng):
    g, names = X.g, X.names
    x, z, _, k = poles()
    m = shapely.contains_xy(REGION, x, z) & np.isin(k, (1, 2))
    P = np.c_[x, z][m]
    T = cKDTree(P)
    taken = np.zeros(len(P), bool)
    G = g['sig_groups_at'].astype(int)
    out = collections.defaultdict(list)
    E = collections.defaultdict(list)
    for i, (a, b) in enumerate(g['edge_ab']):
        for v, o in ((a, 0), (b, 1)):
            if g['node_signal'][v] >= 0:
                E[int(g['node_signal'][v])].append((i, o))
    epts = lambda i: g['edge_pts'][int(g['edge_pts_at'][i]) : int(g['edge_pts_at'][i + 1])][:, [0, 2]].astype(float)
    S = collections.defaultdict(list)
    for (e, d), L in sorted(A.by.items(), key=lambda q: -len(q[1])):
        L = [i for i in L if g['lane_signal'][i] >= 0]
        if not L:
            continue
        rows = S[int(g['lane_signal'][L[0]])]
        h, c_, *_ = A.row(L)
        twin = next(
            (r for r in rows if (w := A.row(r[2]))[0] @ h > 0.9 and abs((w[1] - c_) @ rot(h)) < 9), None
        )  # a lane that stops a little earlier belongs to the same approach
        twin[2].extend(L) if twin else rows.append((e, d, L))
    for s, rows in S.items():
        rows.sort(key=lambda q: (int(g['edge_cls'][q[0]]), -len(q[2])))
        kind, yaw = g['sig_group_kind'][G[s] : G[s + 1]], g['sig_group_yaw'][G[s] : G[s + 1]]
        away = [
            (
                i,
                unit((p := epts(i))[min(2, len(p) - 1)] - p[0])
                if not o
                else unit((p := epts(i))[max(-3, -len(p))] - p[-1]),
            )
            for i, o in E[s]
        ]
        for e, d, L in rows:
            h, c_, wr, wl = A.row(L)
            own = names[g['edge_name'][e]]
            other = sorted(
                (int(g['edge_cls'][i]), names[g['edge_name'][i]])
                for i, v in away
                if abs(v @ h) < 0.77 and names[g['edge_name'][i]] not in ('', own) and g['edge_cls'][i] <= C_LOCAL
            )
            sign = X.ids[other[0][1]] if other else 0
            thru = collections.Counter(int(q) for q in g['lane_group'][L] if kind[q] == 0)
            vg = thru.most_common(1)[0][0] if thru else 15
            walk = [q for q in range(len(kind)) if kind[q] == 2 and abs(math.cos(yaw[q] - yaw_of(h))) > 0.8]
            word = lambda: s | vg << 16 | (walk[0] if walk else 15) << 20 | int(rng.integers(256)) << 24
            near = np.array(T.query_ball_point(c_ + h * 26, 40.0), int)
            q = P[near] - c_
            a, l = q @ h, q @ rot(h)
            ex = X.exits.get(s, np.zeros((0, 4)))
            ex = ex[ex[:, 2:] @ h > 0.85]
            ahead = float(((ex[:, :2] - c_) @ h).max()) + 1.5 if len(ex) else 24.0
            lat_r, lat_l = (
                (max(float(((ex[:, :2] - c_) @ rot(h)).max()) + 3.4, wr) if len(ex) else wr + 1.0),
                (max(float((-(ex[:, :2] - c_) @ rot(h)).max()) + 3.4, wl + 1.0) if len(ex) else wl + 3.0),
            )
            for right_ in (True, False):
                L_, sg = (lat_r, 1) if right_ else (lat_l, -1)
                cost = (
                    np.abs(l * sg - L_ - (0 if right_ else 2))
                    + 0.12 * np.abs(a - ahead)
                    + np.where(
                        (a > 7) & (a < 62) & (l * sg > L_ - 3.5) & (l * sg < L_ + (7 if right_ else 14)) & ~taken[near],
                        0,
                        99,
                    )
                )
                j = int(np.argmin(cost)) if len(cost) else -1
                yaw_ = facing(-rot(h) if right_ else -h)[0]
                name = 'signal_mast' if right_ else 'signal_pole'
                if j >= 0 and cost[j] < 12:
                    p = P[near[j]]
                    taken[near[j]] = True
                else:
                    i = corner(K, C, c_, h, right_, L_, ahead)
                    if i is None:
                        continue
                    p = C.p[i] + C.n[i] * 1.0
                i, w = C.near(p[None], 6.0)
                back = C.n[i[0]] if i[0] >= 0 else rot(h) * sg
                if i[0] >= 0 and w[0] < 0.55:
                    p = C.p[i[0]] + back * 0.8
                out[name].append((*p, yaw_, word(), sign if right_ else 0, *back))
    n = {}
    for name, v in out.items():
        v = np.array(v)
        n[name] = (
            int(
                K.put(
                    name,
                    K.dodge(v[:, :2], v[:, 5:], 0.13),
                    v[:, 2],
                    pv=v[:, 3].astype(np.int64),
                    a=v[:, 4].astype(int),
                    road=0.15,
                    wall=0.02,
                ).sum()
            ),
            len(v),
        )
    # controller cabinet at the back of the sidewalk, one per signal
    c_ = g['sig_pos'][:, [0, 2]]
    done = 0
    for p in c_:
        i = np.array(C.tree.query_ball_point(p, 42.0), int)
        i = i[
            (C.end[i] > 4)
            & (C.end[i] < 16)
            & ~C.drive[i]
            & ~C.walk[i]
            & ~C.mid[i]
            & (C.wall[i] > 3.4)
            & (C.strip[i] > 4)
        ]
        for j in rng.permutation(i)[:6]:
            if K.put('signal_cabinet', C.p[j] + C.n[j] * min(C.wall[j] - 0.7, 3.2), facing(-C.n[j]))[0]:
                done += 1
                break
    return {**n, 'cabinets': done}


def stop_signs(K, C, X, A):
    g = X.g
    p, y, m = [], [], []
    for (e, d), L in A.by.items():
        L = [i for i in L if g['lane_signal'][i] < 0]
        if not L or g['edge_cls'][e] > C_LOCAL or g['edge_cls'][e] <= C_RAMP:
            continue
        h, c_, wr, _ = A.row(L)
        i, w = C.near((c_ + rot(h) * (wr + 0.8) - h * 1.5)[None], 12.0)
        if i[0] < 0 or C.n[i[0]] @ rot(h) < 0.5:
            continue
        p.append(C.p[i[0]] + C.n[i[0]] * 0.6)
        m.append(C.n[i[0]])
        y.append(yaw_of(-h))
    return int(K.put('sign_stop', K.dodge(p, m, 0.08, 0.2), np.array(y), road=0.2, wall=0.05).sum()), len(p)


def street_names(K, C, X):
    """A post with two blades where named streets meet: one corner, two on main streets. Signals carry the names on their masts, but half of those corners have a post as well."""
    g, n = X.g, X.n
    at_ = collections.defaultdict(list)
    for e in n.edges:
        if C_RAMP < e.cls <= C_LOCAL and not e.deck and e.name:
            for v, u in ((e.a, (0, min(3, len(e.xz) - 1))), (e.b, (-1, max(-4, -len(e.xz))))):
                at_[int(n.node_cluster[v]) if n.node_cluster[v] >= 0 else -1 - v].append(
                    (e, e.xz[u[0]], unit(e.xz[u[1]] - e.xz[u[0]]), v)
                )
    P, Y, N0, N1 = [], [], [], []
    for v, row in at_.items():
        names = {}
        [names.setdefault(e.name, (e, o, d)) for e, o, d, _ in sorted(row, key=lambda q: (q[0].cls, -q[0].length))]
        if len(names) < 2:
            continue
        (a, oa, da), (b, ob, db) = list(names.values())[:2]
        if abs(da @ db) > 0.87:
            continue
        c_ = np.mean([o for _, o, _, _ in row], 0)
        i = np.array(C.tree.query_ball_point(c_, max(a.width, b.width) * 0.75 + 9), int)
        if not len(i):
            continue
        q = np.abs(C.n[i] @ da) * np.abs(C.n[i] @ db)
        i = i[q > 0.3]
        i = i[~C.walk[i] & ~C.drive[i] & ~C.mid[i]]
        if not len(i):
            continue
        quad = ((C.p[i] - c_) @ da > 0) * 2 + ((C.p[i] - c_) @ db > 0)
        order = np.random.default_rng(int(abs(c_[0] * 7 + c_[1]))).permutation(4)
        two = min(a.cls, b.cls) < C_LOCAL
        got = 0
        for w in (order[0], 3 - order[0], order[1], 3 - order[1]):
            k = i[quad == w]
            if len(k) and got < 1 + two:
                j = k[np.argmin(np.hypot(*(C.p[k] - c_).T))]
                P.append(C.p[j] + C.n[j] * 0.8)
                Y.append(math.atan2(-da[1], da[0]))
                N0.append(X.ids.get(a.name, 0))
                N1.append(X.ids.get(b.name, 0))
                got += 1
    return int(K.put('sign_street', P, np.array(Y), a=np.array(N0), b=np.array(N1), road=0.2, wall=0.02).sum()), len(P)


def one_way(K, C, X):
    """At the mouth of every one-way street, one sign on each side facing the traffic of the cross street."""
    P, Y, W = [], [], []
    for e in X.n.edges:
        if (
            not e.oneway
            or e.pair >= 0
            or not C_RAMP < e.cls <= C_LOCAL
            or e.deck
            or X.n.node_kind[e.a] != 0
            or e.length < 40
        ):
            continue
        i = C.rows(e.id)
        for sg in (1, -1):
            k = i[
                (C.sg[i] == sg) & (C.end[i] > 1.5) & (C.end[i] < 9) & (C.u[i] < e.length / 2) & ~C.walk[i] & ~C.drive[i]
            ]
            if len(k):
                j = k[np.argmin(C.u[k])]
                P.append(C.p[j] + C.n[j] * 0.6)
                Y.append(yaw_of(-C.n[j]))
                W.append(int(sg > 0))
    return int(K.put('sign_oneway', P, np.array(Y), pv=np.array(W), road=0.2, wall=0.05).sum()), len(P)


def regulatory(K, C, X, rng):
    """Speed signs along main streets, parking signs at both ends of every row of parking places and in between, no-stopping signs elsewhere on main streets."""
    g = X.g
    main = (C.cls >= C_PRIMARY) & (C.cls <= C_TERTIARY)
    ok = ~C.drive & ~C.walk & ~C.mid & (C.strip > 1) & (C.end > 9) & (C.end < 1e3)
    one = np.array([e.oneway for e in X.n.edges])
    fw = np.where(one[C.e], 1, C.sg)[:, None] * C.t
    i = C.every(ok & main & (C.end > 20) & ((C.sg > 0) | ~one[C.e]), 380.0, rng, 1.0)
    n = [int(K.put('sign_speed', C.p[i] + C.n[i] * 0.6, facing(-fw[i])).sum())]
    skew = lambda i: facing(-fw[i] * 0.85 - C.n[i] * 0.5)
    at_, lp = g['lane_pts_at'].astype(int), g['lane_pts'][:, [0, 2]].astype(float)
    P = []
    for j in np.flatnonzero(g['lane_kind'] == 4):
        p = lp[at_[j] : at_[j + 1]]
        S = cum(p)
        P.append(at(p, np.linspace(0, S[-1], max(2, round(S[-1] / 36) + 1)), S))
    i, _ = C.near(np.concatenate(P), 4.0)
    i = np.unique(i[i >= 0])
    i = i[ok[i]]
    n.append(int(K.put('sign_parking', C.p[i] + C.n[i] * 0.55, skew(i)).sum()))
    d, _ = cKDTree(C.p[i]).query(C.p)
    i = C.every(ok & main & (d > 40), 62.0, rng)
    n.append(int(K.put('sign_parking', C.p[i] + C.n[i] * 0.55, skew(i)).sum()))
    return n


def lights(X, rng, say):
    K, C, g = X.K, X.C, X.g
    A = Approaches(g)
    ok = A.car & (
        g['edge_ab'][np.maximum(g['lane_edge'], 0)][np.arange(len(A.car)), (g['lane_dir'] < 0).astype(int)] >= 0
    )
    start = np.where(
        g['lane_dir'] > 0,
        g['edge_ab'][np.maximum(g['lane_edge'], 0), 0],
        g['edge_ab'][np.maximum(g['lane_edge'], 0), 1],
    )
    s = np.where(ok, g['node_signal'][start], -1)
    X.exits = {}
    for i in np.flatnonzero(s >= 0):
        X.exits.setdefault(int(s[i]), []).append((*A.first[i], *A.h0[i]))
    X.exits = {k: np.array(v) for k, v in X.exits.items()}
    say('signals', signals(K, C, X, A, rng))
    return A


def signs(X, A, rng, say):
    K, C = X.K, X.C
    say(
        'stop signs',
        stop_signs(K, C, X, A),
        'street names',
        street_names(K, C, X),
        'one way',
        one_way(K, C, X),
        'speed, parking, no stopping',
        regulatory(K, C, X, rng),
    )
