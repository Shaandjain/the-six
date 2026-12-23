"""A City Planning model often holds a whole city block: two towers, a hotel, an old bank and a row of shops in one solid.
divide() cuts it along the outlines OSM has for its buildings, so that each of them gets its own class, shops, height and record."""

import numpy as np, shapely
from buildings_lib import polys

MIT = dict(join_style='mitre', mitre_limit=2.0)
NOT_A_BUILDING = ('roof', 'bridge', 'terrace', 'service', 'grandstand', 'construction')
STACKED = {2692: 22.0}  # models with one building above another: OCAD's table top over the old school
union = lambda g: shapely.union_all(g, grid_size=0.001)


def members(full, G, tags, near):
    """OSM buildings inside the model, as groups of indices: outlines that lie on one another (tower and podium) are one building, but a named tower on a mall is its own."""
    a = shapely.area(shapely.intersection(G[near], full)) if len(near) else np.zeros(0)
    K = [
        int(j)
        for j, x in zip(near, a)
        if x > max(60.0, 0.5 * G[j].area) and tags[j].get('building') not in NOT_A_BUILDING
    ]
    par = {k: k for k in K}

    def root(x):
        while par[x] != x:
            x = par[x]
        return x

    for i, a in enumerate(K):
        for b in K[:i]:
            if 'building:part' not in {**tags[a], **tags[b]} and G[a].intersection(G[b]).area > 0.4 * min(
                G[a].area, G[b].area
            ):
                par[root(a)] = root(b)
    out = {}
    [out.setdefault(root(k), []).append(k) for k in K]
    return list(out.values())


def regions(full, S):
    """Grows the outlines until they cover the model: first 2.5 m each, then what is left goes to the neighbour with the longest common side."""
    o = np.argsort([-s.area for s in S])
    S = [S[k].difference(union([S[j] for j in o[n + 1 :]])) if n + 1 < len(o) else S[k] for n, k in enumerate(o)]
    R = []
    for k, s in enumerate(S):
        R.append(s.buffer(2.5, **MIT).difference(union([x for j, x in enumerate(S) if j != k] + R)))
    for p in polys(full.buffer(1.0).difference(union(R)), 0.05):
        e = [p.buffer(0.05).intersection(r).area for r in R]
        k = int(np.argmax(e))
        k = k if e[k] > 0 else int(np.argmin([p.distance(r) for r in R]))
        R[k] = union([R[k], p.buffer(0.01, **MIT)]).difference(union([x for j, x in enumerate(R) if j != k]))
    back = np.empty(len(S), object)
    back[o] = R
    return list(back)


def cut(p, R, high):
    """One storey of the model -> [(region, polygon)]. A storey that belongs to one building stays whole, high ones also when the outlines of OSM are a little off; strips under 2.4 m stay with their neighbour."""
    a = [p.intersection(r).area for r in R]
    k = int(np.argmax(a))
    if a[k] > (0.8 if high else 0.95) * p.area or p.area - a[k] < 12:
        return [(k, p)]
    out = [[g, q] for g, r in enumerate(R) if a[g] > 0.5 for q in polys(p.intersection(r), 0.2)]
    size = lambda q: q.area if not q.buffer(-1.2).is_empty else q.area * 1e-3
    while len(out) > 1:
        i = min(range(len(out)), key=lambda i: size(out[i][1]))
        if size(out[i][1]) > 12:
            break
        _, q = out.pop(i)
        e = [q.buffer(0.05).intersection(x).area for _, x in out]
        m = int(np.argmax(e))
        if e[m] > 0:
            out[m][1] = max(
                polys(union([out[m][1], q.buffer(0.01, **MIT)]).intersection(p)) or [out[m][1]], key=lambda x: x.area
            )
    return [tuple(x) for x in out]


def storeys(Z):
    """Slices of the same plan on top of each other become one again (the model was sliced at every roof of the block)."""
    out = []
    for a, b, ps in Z:
        if out and abs(out[-1][1] - a) < 0.06:
            x, y = union(out[-1][2]), union(ps)
            if x.symmetric_difference(y).area < max(1.5, 0.008 * x.area):
                q = out[-1]
                out[-1] = (q[0], b, q[2] if q[1] - q[0] >= b - a else ps)
                continue
        out.append((a, b, ps))
    return out


def divide(T, G, tags, near):
    """-> the model, or one model per building in it."""
    y = STACKED.get(T['id'])
    if y:
        return [
            dict(T, zones=[z for z in T['zones'] if z[0] < y], posts=[], height=y, id=0, part=0),
            dict(T, zones=[z for z in T['zones'] if z[0] >= y], part=1),
        ]
    full = union([p for *_, ps in T['zones'] for p in ps])
    M = members(full, G, tags, near)
    if len(M) < 2:
        return [T]
    R = regions(full, [union(G[m]) for m in M])
    part = [[] for _ in M]
    for a, b, ps in T['zones'][::-1]:  # from the top: what rises above the neighbours defines the edge below
        by = [[] for _ in M]
        for p in ps:
            c = cut(p, R, a > 20)
            [by[k].append(q) for k, q in c]
            if len(c) == 1 and a > 3:
                k = c[0][0]
                R = [union([r, p]) if j == k else r.difference(p) for j, r in enumerate(R)]
        for k, q in enumerate(by):
            if q:
                part[k].append((a, b, q))
    at = lambda p: int(np.argmin([r.distance(p.representative_point()) for r in R]))
    out = []
    own = [(kind, at(x[0]), x) for kind in ('caps', 'balconies', 'posts') for x in T[kind]]
    vol = lambda Z: sum((b - a) * sum(p.area for p in ps) for a, b, ps in Z)
    all_ = vol(T['zones'])
    for k, z in enumerate(part):
        if not z or sum(p.area for p in z[-1][2]) < 20:
            continue
        z = [
            (a, b, [q.buffer(0.006, **MIT) for q in ps]) for a, b, ps in storeys(z[::-1])
        ]  # they lap by a centimetre: no crack where one wall runs on in the next
        mine = {kind: [x for kd, i, x in own if kd == kind and i == k] for kind in ('caps', 'balconies', 'posts')}
        top = z[-1][1]
        out.append(
            dict(
                T,
                zones=z,
                **mine,
                height=T['height'] if top > T['zones'][-1][1] - 0.1 else top,
                tris=int(T['tris'] * vol(z) / all_) + 1,
                part=k,
            )
        )
    return out if len(out) > 1 else [T]
