"""Traffic signals: who goes when at every signalled intersection, and offsets that let traffic roll from one green into the next. Used by graph.py.
Time inside a cycle starts with the main street. Pedestrians cross a street while its own traffic is held and get a few seconds head start."""

import collections
from world_common import *
from world_lanes import CARS, arriving, leaving

CYCLE, ALL_RED, LPI, WALK_MIN, WALK_V = 90.0, 2.0, 4.0, 7.0, 1.15
KIND = {'car': 0, 'left': 1, 'walk': 2, 'streetcar': 3, 'bike': 4}


class Signal:
    """groups: [start, end, yellow, kind, yaw]. axis_of[leg index] -> phase; walk_of[leg index] -> pedestrian group that crosses this leg."""

    def __init__(s, id, J):
        s.id, s.J, s.c, s.cycle, s.offset, s.groups, s.walk_of, s.car_of = id, J, J.c, CYCLE, 0.0, [], {}, {}

    def add(s, t0, t1, yellow, kind, yaw):
        s.groups.append([t0 % s.cycle, t1 % s.cycle if t1 != s.cycle else s.cycle, yellow, KIND[kind], yaw])
        return len(s.groups) - 1


def phases(J):
    """Legs that move together: opposite approaches share a phase, the main street comes first. -> [[leg, ...], ...]"""
    L = sorted((l for l in J.legs if l.r.cls <= C_LOCAL or len(J.legs) < 4), key=lambda l: (l.r.cls, -l.r.W))
    L += [l for l in J.legs if l not in L]
    out = []
    for l in L:
        for p in out:
            if abs(cross(p[0].d, l.d)) < 0.6:
                p.append(l)
                break
        else:
            out.append([l])
    return out


def way(c_):
    """Travel direction of the approaches [(leg, lanes), ...] that share a group, as a yaw. A street may bend at the crossing: the middle between both sides."""
    v = -c_[0][0].d
    return yaw_of(sum(l.d if l.d @ v > 0 else -l.d for l, _ in c_))


def plan(J, id):
    """Timing of one intersection."""
    s = Signal(id, J)
    P = [p for p in phases(J)]
    yellow = lambda p: 3.0 if max(l.r.limit for l in p) <= 40 else 3.6
    cars = [[(l, CARS(arriving(l))) for l in p if l.incoming and arriving(l)] for p in P]
    P = [(p, c_) for p, c_ in zip(P, cars)]
    go = [(p, c_) for p, c_ in P if c_]
    width = lambda p: (
        sum(sorted(l.r.W for l in p if any(o is l for o in J.legs))[-2:])
        if any(l.r.pair >= 0 and l.r.oneway for l in p)
        else max(l.r.W for l in p)
    )
    # protected left turns: a lane that only turns left, on a street wide enough to need them
    only_left = lambda a: (
        a.kind == 0 and a.nxt and all(t.turn == 'L' for t in a.nxt if t.kind != 3) and any(t.turn == 'L' for t in a.nxt)
    )
    lefts = [
        [(l, a) for l, row in c_ for a in row if only_left(a)] if min(l.r.cls for l in p) <= C_SECONDARY else []
        for p, c_ in go
    ]
    divided = [any(l.r.oneway and l.r.pair >= 0 for l in p) for p, _ in go]
    walkers = [p for p, _ in P if any(l.r.cw[l.end] for l in p)]
    if len(go) == 1:  # signal for people crossing between intersections
        p, c_ = go[0]
        w = width(p)
        need = WALK_MIN + w / WALK_V
        y = yellow(p)
        g = CYCLE - need - y - 2 * ALL_RED
        k = s.add(0, g, y, 'car', way(c_))
        m = s.add(g + y + ALL_RED, g + y + ALL_RED + WALK_MIN, w / WALK_V, 'walk', yaw_of(rot(p[0].d)))
        for l in p:
            s.car_of[id_(l)] = k
            s.walk_of[id_(l)] = m
        for l, row in c_:
            for a in row:
                a.signal, a.group = id, k
        return s
    n = len(go)
    need = []
    weight = []
    for i, (p, c_) in enumerate(go):
        crossed = [q for j, (q, _) in enumerate(P) if q is not p and any(l.r.cw[l.end] for l in q)]
        w = max([width(q) for q in crossed], default=0.0)
        need.append(max(10.0, (WALK_MIN + w / WALK_V - LPI) if w and n == 2 or i == 0 and w else 10.0))
        weight.append(
            max(sum(len(r) for _, r in c_), 1)
            * {C_PRIMARY: 1.5, C_SECONDARY: 1.3, C_TERTIARY: 1.0}.get(min(l.r.cls for l in p), 0.7)
        )
    left_t = [11.0 if q else 0.0 for q in lefts]
    lost = sum(yellow(p) + ALL_RED for p, _ in go) + sum(t + 3.0 + 1.0 for t in left_t if t)
    s.cycle = next((c_ for c_ in (CYCLE, 100.0, 120.0) if c_ - lost >= sum(need)), 120.0)
    room = s.cycle - lost - sum(need)
    if room < 0:
        k = (s.cycle - lost) / sum(need)
        need = [v * k for v in need]
        room = 0.0
    t = 0.0
    W = sum(weight)
    for i, (p, c_) in enumerate(go):
        y = yellow(p)
        g = need[i] + room * weight[i] / W
        yaw = way(c_)
        arrow = None
        t_left = t
        if left_t[i]:
            arrow = s.add(t, t + left_t[i], 3.0, 'left', yaw)
            t += left_t[i] + 4.0
        lead = LPI if any(l.r.cw[l.end] for q, _ in P if q is not p for l in q) and not arrow else 0.0
        k = s.add(t + lead * 0.75, t + g, y, 'car', yaw)
        both = None if arrow is None or divided[i] else s.add(t_left, t + g, y, 'car', yaw)
        for l in p:
            s.car_of[id_(l)] = k
        for l, row in c_:
            for a in row:
                left = any(a is b for _, b in lefts[i])
                a.signal, a.group = id, k if not left else arrow if both is None else both
                if left and arrow is not None:
                    for c__ in a.nxt:
                        if c__.turn == 'L' and c__.kind == 0:
                            c__.signal, c__.group = id, arrow  # while this group is green the turn is protected
        for q, _ in P:  # people crossing the other streets walk along with this phase
            if q is p or any(id_(l) in s.walk_of for l in q):
                continue
            if n > 2 and i != max(
                (j for j in range(n) if go[j][0] is not q), key=lambda j: need[j] + room * weight[j] / W
            ):
                continue
            w = width(q)
            clear = min(w / WALK_V, g - 5.0)
            m = s.add(t, t + max(g - clear, 5.0), clear, 'walk', yaw_of(rot(q[0].d)))
            for l in q:
                s.walk_of[id_(l)] = m
        t += g + y + ALL_RED
    return s


def id_(l):
    return l.r.id * 2 + l.end


def make(junctions):
    """Signals in running order; junction.signal becomes the index of its plan."""
    out = []
    for J in junctions:
        J.sig = None
        if J.signal < 0:
            continue
        if not any(CARS(arriving(l)) for l in J.legs):
            J.signal = -1
            for o in J.nodes:
                o.signal, o.ctrl = -1, 0 if o.ctrl == 1 else o.ctrl
            continue
        J.signal = len(out)
        J.sig = plan(J, len(out))
        out.append(J.sig)
        for o in J.nodes:
            o.signal, o.ctrl = J.signal, 1
    return out


# ------------------------------------------------------------------------------------------------ green waves
def links(S, junctions):
    """Pairs of signals that follow each other along a street: (from signal, group released there, to signal, group met, metres, limit, weight)"""
    out = []
    for s in S:
        for l in s.J.legs:
            row = CARS(arriving(l))
            if not row:
                continue
            a = max(row, key=lambda q: q.L)
            d = 0.0
            seen = 0
            q = a
            while seen < 60:  # walk upstream along the street
                d += q.L
                seen += 1
                up = [c_ for c_ in q_prev[id(q)] if c_.turn == 'S' and c_.kind in (0, 2)] if id(q) in q_prev else []
                if not up:
                    break
                q = up[0]
                if q.from_ is not None and q.from_.signal >= 0 and q.from_.signal != s.id:
                    d += q.L
                    f = q.from_
                    w = (
                        {C_PRIMARY: 3.0, C_SECONDARY: 2.0, C_TERTIARY: 1.0}.get(l.r.cls, 0.4)
                        * len(row)
                        * (2.2 if l.r.oneway and l.r.pair < 0 else 1.0)
                        * min(1.0, 350 / d)
                    )
                    out.append((f.signal, f.group, s.id, a.group, d, l.r.limit, w))
                    break
    return out


q_prev = {}


def coordinate(S, lanes, junctions, rounds=14):
    """Offsets by coordinate descent on the mean wait of the platoons that travel between neighbouring signals. -> share of platoon arriving on green, before and after"""
    q_prev.clear()
    for l in lanes:
        for t in l.nxt:
            q_prev.setdefault(id(t), []).append(l)
    K = links(S, junctions)
    by = collections.defaultdict(list)
    [(by[k[0]].append(k), by[k[2]].append(k)) for k in K]
    rng = np.random.default_rng(6)

    def wait(k, oa, ob):
        """Mean seconds the head of the platoon waits, offsets oa, ob (arrays broadcast)."""
        a, ga, b, gb, d, v, w = k
        A, B = S[a].groups[ga], S[b].groups[gb]
        Ca, Cb = S[a].cycle, S[b].cycle
        g = (A[1] - A[0]) % Ca
        u = np.linspace(0.05, 0.6, 8) * g
        t = np.asarray(oa)[..., None] + A[0] + u + d / (v * 0.92 / 3.6) + 1.5
        x = (t - np.asarray(ob)[..., None] - B[0]) % Cb
        gl = (B[1] - B[0]) % Cb
        return np.where(x < gl, 0.0, Cb - x + 1.0).mean(-1)

    score = lambda: (
        sum(k[6] * float(wait(k, S[k[0]].offset, S[k[2]].offset) < 6) for k in K) / max(sum(k[6] for k in K), 1e-9)
    )
    before = score()
    order = sorted(range(len(S)), key=lambda i: -sum(k[6] for k in by[i]))
    for s in S:
        s.offset = float(rng.integers(0, 45) * 2)
    for r in range(rounds):
        moved = 0
        for i in order:
            s = S[i]
            o = np.arange(0, s.cycle, 2.0)
            c_ = np.zeros(len(o))
            for k in by[i]:
                if k[0] == k[2]:
                    continue
                c_ += k[6] * (wait(k, o, S[k[2]].offset) if k[0] == i else wait(k, S[k[0]].offset, o))
            j = float(o[int(c_.argmin())])
            moved += j != s.offset
            s.offset = j
        if not moved:
            break
    return before, score(), len(K)
