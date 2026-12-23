"""What every wall is (street front, visible flank, party wall) and which shops stand in the ground floor. Works on a Build that has been placed in the world."""

import numpy as np, shapely
from shapely import STRtree
import config as c
from buildings_lib import FLAG, STORE, polys
from buildings_mesh import BODY, ORNAMENT, PARAPET, PLANT
from buildings_rows import Rows
from buildings_shape import rnd
from buildings_streets import Sections

PLAIN, FRONT, FLANK, BLANK = 0, 1, 2, 3
NEXT_TO = 1.25  # a wall closer than this to a neighbour has no windows
STREETS = (c.C_PRIMARY, c.C_SECONDARY, c.C_TERTIARY, c.C_LOCAL, c.C_PED)


class Town:
    """Everything a wall can look at: the other buildings and the streets."""

    def __init__(s, U):
        from net import Net

        s.U, s.F, s.H = (
            U,
            np.array([u['foot'] for u in U], dtype=object),
            np.array([0.0 if 'span' in u else u['H'] for u in U]),
        )
        shapely.prepare(s.F)
        s.rows = Rows(U, s.F)
        s.tree = s.rows.tree  # what hangs in the air hides no wall
        edges = Net.load().edges
        s.sections = Sections(edges)
        E = [e for e in edges if e.cls in STREETS and e.layer == 0 and e.name and len(e.p) > 1]
        s.road = np.array([shapely.LineString(e.p[:, [0, 2]]) for e in E], dtype=object)
        s.half = np.array([e.width / 2 for e in E])
        s.name = [e.name for e in E]
        s.rt = STRtree(s.road)

    def streets(s, i, P, N, lo, reach):
        """For rays that leave building i at points P along N: name of the street they reach within `reach` metres of its curb, None when there is none or a building stands between."""
        out = [None] * len(P)
        ray = shapely.linestrings(np.stack([P, P + N * (reach + 16)], 1))
        a, b = s.rt.query(ray, predicate='intersects')
        if not len(a):
            return out
        d = shapely.distance(shapely.points(P[a]), shapely.intersection(ray[a], s.road[b])) - s.half[b]
        o = np.argsort(d)
        a, b, d = a[o], b[o], d[o]
        near = {}
        for q, r, x in zip(a.tolist(), b.tolist(), d.tolist()):
            if x < reach:
                near.setdefault(q, (r, x))
        if not near:
            return out
        k = list(near)
        free = shapely.linestrings(np.stack([P[k], P[k] + N[k] * np.maximum([[near[q][1]] for q in k], 0.1)], 1))
        hit = {}
        for q, j in zip(*s.tree.query(free, predicate='intersects').tolist()):
            if j != i and s.H[j] > max(2.5, lo[k[q]] + 1.5):
                hit[k[q]] = True
        for q in k:
            if q not in hit:
                out[q] = s.name[near[q][0]]
        return out

    def corner(s, i):
        """Bit 1: another street on the left, bit 2: on the right, as seen from the street in front."""
        u = s.U[i]
        n = u['front']
        e = np.array([n[1], -n[0]])
        q = shapely.get_coordinates(s.F[i]) - u['c']
        a = q @ e
        d = (q @ n).max() - 2.5
        P = np.array([u['c'] + e * (a.min() - 0.3) + n * d, u['c'] + e * (a.max() + 0.3) + n * d])
        st = s.streets(i, P, np.array([-e, e]), [0.0, 0.0], 12.0)
        return sum(b for b, x in zip((1, 2), st) if x and x != u['street'])


def covered(a, b, n, area):
    """Intervals of the wall a-b that have a neighbour right in front of them (towards n), as distances from a."""
    d = b - a
    d = d / np.hypot(*d)
    p, q = a + d * 0.04, b - d * 0.04
    g = shapely.Polygon([p, q, q + n * NEXT_TO, p + n * NEXT_TO]).intersection(area)
    out = []
    for x, y in sorted(
        (float(t.min()), float(t.max()))
        for r in polys(g, 0.012)
        for t in [(shapely.get_coordinates(r) - a) @ d]
        if np.ptp(t) > 0.08
    ):
        if out and x < out[-1][1]:
            out[-1] = (out[-1][0], max(y, out[-1][1]))
        else:
            out.append((x, y))
    return out


def classify(T, i, B):
    """Sets wall.kind. Walls that a neighbour covers only partly are divided at its edge. Returns the names of the other streets the building faces."""
    u = T.U[i]
    near = [
        k
        for k in T.tree.query(T.F[i], predicate='dwithin', distance=NEXT_TO + 0.05).tolist()
        if k != i and T.H[k] > 2.6
    ]
    N = shapely.union_all(T.F[near], grid_size=0.001) if near else None
    big = u['H'] > 20
    todo = []
    front = lambda w: float((w.nrm[len(w.nrm) // 2] @ B.M) @ u['front'])
    tunnel = shapely.union_all([shapely.boundary(p) for p, *_ in u.get('cut', ())])
    for w in list(B.walls):
        if w.tag != BODY:
            w.kind = {ORNAMENT: PLAIN, PARAPET: 5, PLANT: 6}[w.tag]
            continue
        w.kind = (
            FRONT if front(w) > 0.69 or 'span' in u and front(w) < -0.69 else FLANK
        )  # the slanted sides of a bay belong to the front, a footbridge has two
        if (
            'cut' in u
            and min(w.lo) < 0
            and w.length > 0.5
            and all(
                tunnel.distance(shapely.Point(p)) < 0.06
                for p in (B.xz(w.n[0]), (B.xz(w.n[0]) + B.xz(w.n[-1])) / 2, B.xz(w.n[-1]))
            )
        ):
            w.kind = BLANK
            continue  # inside a passage
        if N is None or w.curved or w.length < 0.4:
            todo.append(w)
            continue
        n = w.nrm[0] @ B.M
        cov = covered(B.xz(w.n[0]), B.xz(w.n[-1]), n, N)
        s = sum(b - a for a, b in cov) / w.length
        mid = shapely.Point((B.xz(w.n[0]) + B.xz(w.n[-1])) / 2)
        if s < 0.1:
            todo.append(w)
            continue
        hn = max([float(T.H[k]) for k in near if T.F[k].distance(mid) < NEXT_TO + 0.3 + w.length / 2] or [0.0])
        if big and min(w.lo) >= hn - 2:
            todo.append(w)
            continue
        if big and min(w.hi) > hn + 5 > max(w.lo) + 7:
            w, up = B.cut_level(w, hn + 0.5)
            todo.append(up)  # a tower beside a low neighbour is blank only behind it
        cuts = (
            sorted({round(x, 2) for r in cov for x in r if 1.6 < x < w.length - 1.6})
            if s < 0.9 and w.length > 3.4
            else []
        )
        if not cuts:
            w.kind = BLANK if s > 0.5 else w.kind
            todo += [w] * (s <= 0.5)
            continue
        for p, a, b in zip(B.cut_at(w, cuts), [0.0, *cuts], [*cuts, w.length]):
            if any(x <= (a + b) / 2 <= y for x, y in cov):
                p.kind = BLANK
            else:
                todo.append(p)
    todo = [w for w in todo if w.kind == FLANK and w.length > 1.2]
    other = set()
    if todo:
        m = [w.n[(len(w.n) - 1) // 2 :][:2] for w in todo]
        P = np.array([(B.xz(a) + B.xz(b)) / 2 for a, b in m])
        Z = np.array([w.nrm[(len(w.n) - 1) // 2] @ B.M for w in todo])
        st = T.streets(i, P + Z * 0.3, Z, [min(w.lo) for w in todo], 26.0 if big else 13.0)
        for w, x in zip(todo, st):
            if x:
                w.kind = FRONT
                other |= {x} if x != u['street'] and w.length > 3 else set()
    return other


# ---- shops
HOUSE = ('bay_gable', 'annex_house', 'cottage', 'foursquare', 'mansard_row', 'townhouse')
OFFICE = ('glass_office', 'black_steel', 'precast_office', 'limestone_bank', 'hotel', 'hospital')
HOME = ('midrise_condo', 'podium_condo', 'glass_condo', 'slab_apartment')
PUBLIC = ('hospital', 'institutional_modern', 'institutional_stone')
TRADE = OFFICE[:5] + HOME + ('shop_row', 'modern_retail', 'small_office', 'warehouse', 'walkup', 'theatre', 'parking')
USUAL = dict(shop=24, service=18, restaurant=16, cafe=14, grocer=10, bar=6, gallery=5, vacant=7)
STILL = dict(
    service=4, lobby=4, vacant=2
)  # what stands behind a shop front that nobody has mapped, and the same on a street without shops


def pick(w, v):
    """One of the kinds in w = {kind: weight}, v = 0..1."""
    k = list(w)
    t = np.cumsum([w[q] for q in k])
    return k[min(int(np.searchsorted(t, v * t[-1])), len(k) - 1)]


def storefronts(T, i, B, info):
    """Divides the ground floor of the street walls into shops, lobbies and doors. -> [(wall, name)]; the class of the shop is wall.store
    Mapped businesses stand where OpenStreetMap has them. How much of the rest is shops, and of which kind, follows the section of the street (buildings_streets.py): on Bay, on King between the banks
    or on University there are halls and plain bases of stone or glass, and now and then a bank or a coffee bar at a corner."""
    u = T.U[i]
    k = u['class']
    poi = list(u['poi'])
    main = u['flags'] & FLAG['main_street']
    r = lambda q: rnd(u, 50 + q)
    out = []
    house = k in HOUSE
    row = house or k == 'shop_row'
    tall = u['H'] > 24
    public = k in PUBLIC
    e = T.sections.at(u['street'], *u['c'])
    trade = (
        k in TRADE
        and (poi or main or e and tall)
        or public
        and poi
        or house
        and (poi and u['setback'] < 11.0 or info.get('store'))
    )
    lobby = k in OFFICE + HOME and tall
    if 'span' in u or not trade and not lobby:
        return out
    busy = e.busy if e else 0.85 if main else 0.4
    uses = {q: USUAL.get(q, 0) * 0.4 + (e.uses.get(q, 0) if e else 0) for q in {**USUAL, **(e.uses if e else {})}}
    lot = float(np.clip(e.lot if e and e.lot else 6.8, 4.9, 9.0))
    gf = float(np.clip(info['gf'] + info['plinth'], 3.0, 7.0))
    front = lambda w: float((w.nrm[0] @ B.M) @ u['front'])
    depth = lambda w: float(-(B.xz(w.n[0]) - u['c']) @ u['front'])
    W = sorted(
        (
            w
            for w in B.walls
            if w.kind == FRONT
            and not w.curved
            and w.tag == BODY
            and min(w.lo) < 0
            and w.length > 1.5
            and min(w.hi) > 2.8
        ),
        key=lambda w: (front(w) < 0.6, -w.length),
    )
    first = min([depth(w) for w in W if front(w) > 0.6] or [0.0])
    W = [w for w in W if front(w) <= 0.6 or depth(w) - first <= (6.0 if u['H'] < 20 else 25.0)]
    ends = [(B.xz(w.n[0]), B.xz(w.n[-1]), front(w) <= 0.6) for w in W]
    mine = [[] for _ in W]
    for x, z, name, kind, size in () if row else poi:  # every business belongs to the wall it stands behind
        at = []
        for q, (a, b, _) in enumerate(ends):
            t = (b - a) / W[q].length
            s, d = np.array([x, z] - a) @ t, np.array([x, z] - a) @ -(W[q].nrm[0] @ B.M)
            if -8.0 < d < (5.0 if public else 14.0) and -3.0 < s < W[q].length + 3.0:
                at.append((abs(d), q, s))
        if at:
            _, q, s = min(at)
            mine[q].append((s, name, kind, size))
    for j, w in enumerate(W):
        if k == 'shop_row' and 0.6 < front(w) < 0.8 and w.length < 2.7 and u['corner']:
            w.store = STORE['entrance']
            out.append((w, ''))
            continue  # the cut corner
        side = ends[j][2]
        L = w.length
        if house and (side or depth(w) > first + 1.5):
            continue
        if row and side:  # on a corner the shop window turns into the side street
            head = B.P[w.n[0]][1] > B.P[w.n[-1]][1]
            x = min(6.0, 0.5 * L)
            us, what = (
                ([x if head else L - x], ['shop', None] if head else [None, 'shop'])
                if L > 8
                else ([], ['shop' if L < 6 else None])
            )
        elif row:
            n = max(1, int(round(L / lot)))
            door = 1.25 if L / n > 5.3 and info['levels'] > 1 and r(1) < 0.72 else 0.0
            us, what = [(L - door) / n * (m + 1) for m in range(n - (not door))], ['shop'] * n + ['door'] * bool(door)
            if u['unit'] % 2:
                us, what = [L - x for x in us[::-1]], what[::-1]
        else:
            turn = [
                any(o != side and min(np.hypot(*(p - a)), np.hypot(*(p - b))) < 3.5 for a, b, o in ends)
                for p in ends[j][:2]
            ]
            hall = lobby and not side and L > 8 and not any(p.store == STORE['lobby'] for p, _ in out)
            us, what = slots(
                k,
                L,
                max(lot, 6.0),
                mine[j],
                hall,
                0.0
                if public or not trade
                else max(busy, 0.7 if k == 'modern_retail' else 0.0) * (0.45 if side else 1.0),
                turn if trade and not public and not poi and busy < 0.1 and r(2) < 0.4 else (0, 0),
                uses,
                lambda q: r(100 * j + q),
            )
        h = min(gf, min(w.hi))
        w = B.cut_level(w, h)[0] if min(w.hi) > h + 0.6 else w
        t = np.array([w.nrm[0][1], -w.nrm[0][0]]) @ B.M
        for p, q in zip(B.cut_at(w, us) if us else [w], what):
            if q is None:
                continue
            kind, name = (q, '') if isinstance(q, str) else q
            if kind != 'door' and row and p.length > 2.4 and poi:
                m = B.xz(p.n[0]) + t * p.length / 2
                d, b = min((np.hypot(x - m[0], z - m[1]), b) for b, (x, z, *_) in enumerate(poi))
                if d < 14.0 + p.length / 2:
                    *_, name, kind, _ = poi.pop(b)
            if kind == 'shop' and not name:
                v = r(3 + 7 * len(out))
                kind = pick(uses if v < max(busy, 0.25) else STILL, v * 97 % 1)
            p.store = STORE[kind]
            out.append((p, name))
    if any(p.store not in (STORE['lobby'], STORE['door']) for p, _ in out):
        u['flags'] |= FLAG['has_storefront']
    return out


def slots(cls, L, lot, mine, hall, share, turn, uses, r):
    """Ground floor of a larger building, in slots one lot wide: mapped shops, the entrance hall in the middle, other shops up to `share` of the rest; turn = (left, right) end stands at a corner that gets a bank or a coffee bar.
    -> where to cut, what stands between: None = plain base, 'lobby' or (kind, name)"""
    n = max(1, int(round(L / lot)))
    s = L / n
    at = [None] * n
    for x, name, kind, size in sorted(mine):
        m = min(max(int(x / s), 0), n - 1)
        m = next((q for q in (m, m - 1, m + 1) if 0 <= q < n and at[q] is None), n)
        for q in range(m, min(m + size, n)):
            if at[q] is not None:
                break
            at[q] = (kind, name)
    free = [q for q in range(n) if at[q] is None]
    if hall and free:  # wide in an office, one lot in a block of flats
        c = min(free, key=lambda q: abs(q + 0.5 - n / 2))
        half = int(min(round((0.2 if cls in OFFICE else 0.06) * n), 24 / s))
        at[c] = 'lobby'
        for d in (-1, 1):
            for q in range(c + d, c + d * (half + 1), d):
                if q not in free:
                    break
                at[q] = 'lobby'
    if cls == 'theatre' and at[n // 2] is None:
        at[n // 2] = ('entertainment', '')
    for q, corner in ((0, turn[0]), (n - 1, turn[1])):
        if corner and at[q] is None:
            at[q] = ('bank' if r(1) < 0.4 else 'cafe', '')
    for q in range(n):
        if at[q] is None and r(3 + q) < share:
            at[q] = (pick(uses, r(40 + q)), '')
    us, what = [], []
    for q, x in enumerate(at):  # equal neighbours are one piece, but every nameless shop stays its own
        if what and x == what[-1] and (x is None or x == 'lobby' or x[1]):
            us[-1] = s * (q + 1)
        else:
            what.append(x)
            us.append(s * (q + 1))
    return us[:-1], what
