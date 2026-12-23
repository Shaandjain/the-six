"""On-street parking: one lane of kind 4 per unbroken stretch of curb where parking is legal, and the fire hydrants that interrupt it. Used by graph.py and props.py."""

from world_common import *
from world_roads import Lane

SLOT, CURB_GAP, PASS = (
    6.2,
    1.12,
    2.02,
    # length of one place; distance of the middle of a parked car from the curb face; least distance between the middles of
    # a parked and a passing car
)


def hydrants(n, plan):
    """One hydrant about every 95 m on one side of a street, never on a median, in front of a crosswalk or a drive. -> {edge: [(u, side)]}"""
    out = {}
    for e in n.edges:
        if not C_RAMP < e.cls <= C_LOCAL or e.deck or e.length < 45 or e.id not in plan.length:
            continue
        rng = np.random.default_rng(e.id + 7)
        L = plan.length[e.id]
        k = max(1, round(L / 95))
        side = 1 if rng.random() < 0.5 or e.pair >= 0 else -1
        row = []
        for i in range(k):
            for _ in range(12):
                u = L * (i + rng.uniform(0.18, 0.82)) / k
                sg = side if rng.random() < 0.8 or e.pair >= 0 else -side
                if (
                    14 < u < L - 14
                    and all(abs(x['u'] - u) > 5 for x in plan.cross.get(e.id, ()))
                    and all(abs(d - u) > w + 2.5 or s != sg for d, s, w in plan.drives.get(e.id, ()))
                ):
                    row.append((float(u), sg))
                    break
        if row:
            out[e.id] = row
    return out


def parking(n, plan, roads, stops, uses, lanes):
    """stops = [(edge, u, side, reach)]: where buses and streetcars board, no parking `reach` metres before it. uses: world_curb.Uses. No car parks where a moving one passes."""
    way = [resample(l.p, 1.0) for l in lanes if l.kind in (0, 2)]
    way = cKDTree(np.concatenate([q[:, :2] for q in way]))
    H = hydrants(n, plan)
    by = collections.defaultdict(list)
    [by[r.src].append(r) for r in roads]
    T = collections.defaultdict(list)
    [T[e].append((u, s, k)) for e, u, s, k in stops]
    out = []
    for e in n.edges:
        if e.cls > C_LOCAL or e.id not in plan.length or e.id not in by:
            continue
        L = plan.length[e.id]
        ta, tb = plan.trim[e.id]
        S = cum(e.xz)
        t = tangents(e.xz)
        base = np.c_[e.p[:, [0, 2, 1]], t]
        R = by[e.id]
        rim = []
        for r in R:  # the barriers at the edge of the map, and all that lies behind them
            if r.a.edge:
                rim.append((max([q.s1 for q in R if q.s1 <= r.s0], default=-9), r.s0 + 10))
            if r.b.edge:
                rim.append((r.s1 - 10, min([q.s0 for q in R if q.s0 >= r.s1], default=L + 9)))
        for sg in (1, -1):
            run = []  # stretches with a parking strip on this side, joined over changes of the layout
            for q in e.sections:
                for k, d, _, x0, x1 in q['strips']:
                    if k == 'P' and (x0 + x1) * sg > 0:
                        run.append([q['s0'], q['s1'], x1 if sg > 0 else x0, d])
            if not run:
                continue
            bad = (
                [(-9, ta + 6.5), (L - tb - 6.5, L + 9)]
                + rim
                + [(x['u'] - x['w'] / 2 - 4, x['u'] + x['w'] / 2 + 4) for x in plan.cross.get(e.id, ())]
                + [(u - w - 1.3, u + w + 1.3) for u, s, w in plan.drives.get(e.id, ()) if s == sg]
                + [(u - 3.2, u + 3.2) for u, s in H.get(e.id, ()) if s == sg]
            )
            for u, s, k in T.get(e.id, ()):
                if s == sg:
                    d = run[0][3] or sg
                    bad.append((u - k, u + 6) if d > 0 else (u - 6, u + k))
            bad += [(q['u0'] - 0.8, q['u1'] + 0.8) for q in uses.at(e.id, sg)]
            for k, end in ((0, 0.0), (1, L)):  # queues at a stop line need the curb
                b = plan.bar(e.id, k)
                if b is not None:
                    bad.append((-9, b + 11) if k == 0 else (L - b - 11, L + 9))
            for s0, s1, x, d in run:
                u = np.arange(s0 + 1, s1, 2.0)
                g = at(base, u, S)
                w = unit(g[:, 3:5])
                near, _ = way.query(g[:, :2] + np.c_[-w[:, 1], w[:, 0]] * (x - sg * CURB_GAP))
                free = [(s0, s1)]
                for a, b in bad + [(v - 3.4, v + 3.4) for v in u[near < PASS]]:
                    free = [w for p, q in free for w in ((p, min(q, a)), (max(p, b), q)) if w[1] - w[0] > 5.6]
                for a, b in free:
                    m = min(int((b - a) / SLOT), 60)
                    d = d or sg
                    if m < 1:
                        continue
                    c_ = (a + b) / 2
                    a, b = max(a, c_ - m * SLOT / 2), min(b, c_ + m * SLOT / 2)
                    road = next((r for r in by[e.id] if r.s0 <= c_ <= r.s1), None)
                    if road is None:
                        continue
                    u = np.unique(np.r_[np.arange(a, b, 3.0), b])
                    g = at(base, u, S)
                    w = unit(g[:, 3:5])
                    o = x - sg * CURB_GAP
                    p = np.c_[g[:, :2] + np.c_[-w[:, 1], w[:, 0]] * o, g[:, 2] - CROWN * abs(o)]
                    out.append(
                        Lane(
                            road=road,
                            dir=1 if d > 0 else -1,
                            kind=4,
                            p=p if d > 0 else p[::-1],
                            limit=road.limit,
                            w=2.2,
                        )
                    )
    return out, H
