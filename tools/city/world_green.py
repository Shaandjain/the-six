"""Trees and gardens: the City's street trees with species and trunk size, park trees from OSM, woods and ravines, private yards, hedges, fences and flower beds in front of houses. Used by props.py."""

import csv
from world_place import *
import world_table

TREES = json.load(open(f'{ROOT}/data/trees.json'))['species']
SP = {t['name']: i for i, t in enumerate(TREES)}
ALLO = np.array([t['allo'] for t in TREES], float)
WORDS = sorted(((m, i) for i, t in enumerate(TREES) for m in t.get('match', ())), key=lambda q: -len(q[0]))
PARK = {
    'norway_maple': 16,
    'silver_maple': 10,
    'oak': 13,
    'white_oak': 5,
    'sugar_maple': 8,
    'little_leaf_linden': 9,
    'elm': 7,
    'ash': 4,
    'honey_locust': 7,
    'spruce': 6,
    'white_pine': 7,
    'birch': 3,
    'crabapple': 3,
    'coffeetree': 2,
}
WOOD = {
    'norway_maple': 24,
    'silver_maple': 26,
    'oak': 12,
    'elm': 12,
    'ash': 7,
    'sugar_maple': 9,
    'birch': 3,
    'white_pine': 3,
    'coffeetree': 4,
}
YARD = {
    'norway_maple': 19,
    'silver_maple': 13,
    'honey_locust': 7,
    'crabapple': 7,
    'spruce': 6,
    'blue_spruce': 3,
    'white_cedar': 11,
    'birch': 5,
    'elm': 7,
    'little_leaf_linden': 6,
    'coffeetree': 7,
    'cherry': 5,
    'magnolia': 2,
    'horsechestnut': 2,
}
SMALL = {'japanese_maple': 5, 'magnolia': 4, 'crabapple': 3, 'serviceberry': 4, 'ivory_silk_lilac': 2, 'cherry': 2}
ROWS = {
    'Spadina Avenue': 2.5,
    'University Avenue': 2.6,
    'Queens Quay West': 5.0,
    'Front Street East': 4.0,
}  # streets that photos show with rows of trees: times what the table says, which counts large trees only
BED = {
    'shrub': 4,
    'boxwood': 5,
    'hydrangea': 5,
    'yew': 4,
    'forsythia': 1,
    'lilac_bush': 1,
    'burning_bush': 2,
    'spirea': 3,
    'flowers': 6,
}
HOUSES = (6, 7, 8, 9, 25, 26)
FENCED = {
    'Cabbagetown',
    'The Annex',
    'Harbord Village',
    'Trinity Bellwoods',
    'Little Italy',
    'Seaton Village',
    'Kensington Market',
    'Alexandra Park',
    'Corktown',
    'Yorkville',
    'Rosedale',
    'Parkdale',
    'Riverdale',
    'Christie Pits',
    'Koreatown',
    'Dovercourt Village',
    'Brockton Village',
    'Little Portugal',
    'Queen West',
}


def species(name):
    name = name.lower()
    return next((i for m, i in WORDS if m in name), SP['norway_maple'])


def draw(rng, mix, n):
    return rng.choice([SP[k] for k in mix], n, p=np.array(list(mix.values()), float) / sum(mix.values()))


def shape(sp, dbh, rng):
    """Height and crown radius from species and trunk diameter in cm, with the scatter of real trees."""
    a, b, c_, d = ALLO[sp].T
    j = rng.normal(0, 1, (2, len(sp)))
    return (1.3 + a * (1 - np.exp(-b * dbh))) * np.exp(j[0] * 0.09), np.clip(
        c_ * dbh**d / 2 * np.exp(j[1] * 0.1), 0.5, 14
    )


def plant(K, p, sp, dbh, rng, grow=1.0, cap=40.0, **o):
    h, r = shape(sp, dbh, rng)
    g = np.minimum(grow, cap / h)
    return K.tree(p, sp, h * g, np.maximum(r * np.sqrt(g), 0.5), trunk=np.clip(dbh / 200, 0.04, 0.7), **o)


def inventory():
    """trees.csv: position, species, trunk diameter in cm of every tree the City owns."""
    P, S, D = [], [], []
    csv.field_size_limit(10**9)
    f = f'{WORLD}/citytrees.npz'
    src = f'{RAW}/city/trees.csv'
    if not os.path.exists(f) or os.path.getmtime(f) < max(
        os.path.getmtime(src), os.path.getmtime(f'{ROOT}/data/trees.json')
    ):
        for r in csv.DictReader(open(src)):
            q = (json.loads(r['geometry'] or 'null') or {}).get('coordinates')
            if q:
                q = q[0] if isinstance(q[0], list) else q
                P.append((q[1], q[0]))
                S.append(species(r['SPECIES_COMMON_NAME']))
                D.append(float(r['TREE_SIZE_DBH'] or 0))
        x, z = ll2w(*np.array(P).T)
        m = shapely.contains_xy(REGION, x, z)
        np.savez_compressed(f, p=np.c_[x, z][m], sp=np.array(S)[m], dbh=np.array(D)[m])
    d = np.load(f)
    return d['p'], d['sp'], np.clip(d['dbh'], 4, 130)


def rows(C, n, p, dbh):
    """The inventory lists every sapling in its pit, real streets look emptier. Main streets keep their largest trees, about as many as world_table.py counts there, other streets one every 10 m of a side. -> mask"""
    i, w = C.near(p, 8.0)
    T = world_table.along(n)[2]
    k = np.flatnonzero((i >= 0) & (w > -3) & (w < 4.8))
    e = C.e[i[k]].tolist()
    E = n.edges
    want = np.array(
        [
            T[a] * ROWS.get(E[a].name, 1.3) + 0.7
            if a in T
            else {C_PRIMARY: 3.0, C_SECONDARY: 3.0, C_TERTIARY: 8.0}.get(E[a].cls, 14.0)
            for a in e
        ]
    )  # per 100 m of street, both sides; picks end up about 1.35 gaps apart
    out = np.ones(len(p), bool)
    out[k] = thin(
        p[k],
        [(E[a].name or a, *q) for a, q in zip(e, zip(C.flank[i[k]].tolist(), C.mid[i[k]].tolist()))],
        -dbh[k],
        148 / want,
    )
    return out


def mapped(X, rng, say):
    """The City's trees and those only OSM knows. Trees in paved ground get a grate."""
    K, C = X.K, X.C
    p, sp, dbh = inventory()
    q, s = [], []
    for t, x, z in X.nodes('tree'):
        q.append((x, z))
        nm = ' '.join(t.get(k, '') for k in ('species:en', 'species', 'genus:en', 'genus', 'taxon')).strip()
        s.append(species(nm) if nm else -2 if t.get('leaf_type') == 'needleleaved' else -1)
    q, s = np.array(q), np.array(s)
    m = (cKDTree(p).query(q)[0] > 3.5) & shapely.contains_xy(REGION, *q.T)
    q, s = q[m], s[m]
    s = np.where(
        s == -1,
        draw(rng, PARK, len(s)),
        np.where(s == -2, rng.choice([SP['spruce'], SP['white_pine'], SP['blue_spruce']], len(s)), s),
    )
    own = np.arange(len(p) + len(q)) < len(p)
    p, sp, dbh = np.r_[p, q], np.r_[sp, s], np.r_[dbh, np.clip(rng.lognormal(3.3, 0.5, len(q)), 8, 95)]
    i, w = C.near(p, 6.0)
    push = (i >= 0) & (w > -2.5) & (w < 0.95)
    p[push] = C.p[i[push]] + C.n[i[push]] * np.maximum(0.95, dbh[push, None] / 200 + 0.55)
    _, u = np.unique(np.round(p * 2), axis=0, return_index=True)
    u = u[K.rails.query(p[u])[0] > 2.4]
    u = u[rows(C, X.n, p[u], dbh[u])]
    p, sp, dbh = p[u], sp[u], dbh[u]  # none between streetcar tracks and their curb
    i, w = C.near(p, 8.0)
    pit = (i >= 0) & (C.cls[i] <= C_SECONDARY) & ~np.isin(X.ground(p), X.SOFT)
    ok = plant(
        K,
        p,
        sp,
        dbh,
        rng,
        np.where((i >= 0) & (C.cls[i] == C_LOCAL) & (dbh > 28), 1.24, np.where(pit, 0.85, 1.1)),
        np.where(pit, rng.uniform(8.0, 13.5, len(p)), rng.uniform(20.0, 27.0, len(p))),
        road=0.35,
        wall=0.1,
        # under a closed canopy trees grow taller than their trunks tell: 17-19 m on Annex streets, 23 m for the largest;
        # in the pits of a main street they stay small
    )
    say(
        'trees of the City',
        int((ok & own[u]).sum()),
        'of',
        int(own.sum()),
        'of OSM',
        int((ok & ~own[u]).sum()),
        'of',
        len(q),
    )
    i, w = C.near(p, 3.0)
    g = ok & (i >= 0) & (w > 0.6) & (w < 2.2) & (C.wall[i] < 9) & (C.cls[i] <= C_TERTIARY)
    K.put('tree_guard', p[g], facing(-C.n[i[g]]), free=False, road=0.05, wall=0.1)


def scatter(g, step, rng):
    """Points of a jittered grid inside a polygon."""
    x0, z0, x1, z1 = g.bounds
    x, z = np.meshgrid(np.arange(x0, x1 + step, step), np.arange(z0, z1 + step, step))
    p = np.c_[x.ravel(), z.ravel()] + rng.uniform(-0.48, 0.48, (x.size, 2)) * step
    return p[shapely.contains_xy(g, *p.T)]


def woods(K, C, X, rng):
    """Ravines and groves, then parks and lawns that nobody mapped tree by tree."""
    tags, G = X.land
    In = shapely.intersects(G, REGION)
    wood = shapely.union_all(
        [g for t, g, k in zip(tags, G, In) if k and (t.get('natural') == 'wood' or t.get('landuse') == 'forest')]
    ).intersection(REGION)
    scrub = shapely.union_all(
        [g for t, g, k in zip(tags, G, In) if k and t.get('natural') in ('scrub', 'shrubbery')]
    ).intersection(REGION)
    n = []
    for g, step, mix, mean, sig in (
        (wood, 7.2, WOOD, 3.25, 0.45),
        (
            scrub,
            6.5,
            {'silver_maple': 3, 'shrub': 8, 'lilac_bush': 4, 'forsythia': 1, 'coffeetree': 2, 'birch': 1},
            2.3,
            0.4,
        ),
    ):
        p = np.concatenate([scatter(q, step, rng) for q in shred(g, 400.0)] or [np.zeros((0, 2))])
        m = X.ground(p)
        ok = np.isin(m, X.SOFT)
        p = p[ok]
        sp = draw(rng, mix, len(p))
        n.append(int(plant(K, p, sp, np.clip(rng.lognormal(mean, sig, len(p)), 6, 80), rng, road=1.2, wall=1.5).sum()))
    hard = shapely.union_all(
        [
            g.buffer(3)
            for t, g, k in zip(tags, G, In)
            if k
            and (
                t.get('leisure') in ('pitch', 'playground', 'track', 'swimming_pool', 'dog_park')
                or t.get('natural') in ('water', 'beach')
            )
        ]
    )
    park = (
        shapely.union_all(
            [
                g
                for t, g, k in zip(tags, G, In)
                if k
                and (
                    t.get('leisure') in ('park', 'garden')
                    or t.get('landuse') in ('cemetery', 'religious', 'education', 'residential', 'village_green')
                )
            ]
        )
        .intersection(REGION)
        .difference(hard)
    )
    p = np.concatenate([scatter(q, 14.5, rng) for q in shred(park, 400.0)])
    d, _ = K.nearest_tree(p)
    p = p[(d > 8.5) & (rng.random(len(p)) < 0.62)]
    p = p[np.isin(X.ground(p), X.SOFT)]
    n.append(
        int(
            plant(
                K, p, draw(rng, PARK, len(p)), np.clip(rng.lognormal(3.25, 0.5, len(p)), 6, 90), rng, road=1.6, wall=2.2
            ).sum()
        )
    )
    return n


def gardens(K, C, X, rng):
    """Behind houses a tree now and then; in front a bed along the wall, a hedge or an iron fence at the sidewalk, sometimes a small tree."""
    B = X.B
    k = np.flatnonzero(np.isin(B['cls'], HOUSES) & (B['flags'] & 32 == 0) & (B['height'] < 16))
    c_, f, a = (
        np.c_[B['cx'], B['cz']][k],
        np.c_[B['fx'], B['fz']][k].astype(float),
        np.c_[B['ax'], B['az']][k].astype(float),
    )
    ex, ez = B['ex'][k].astype(float), B['ez'][k].astype(float)
    n = len(k)
    out = {}
    m = rng.random(n) < 0.56
    p = c_ - f * (ez + rng.uniform(2.2, 9.5, n))[:, None] + a * (ex * rng.uniform(-0.9, 0.9, n))[:, None]
    sp = draw(rng, YARD, n)
    d, _ = K.nearest_tree(p)
    m &= d > 3.4
    out['yard trees'] = int(
        plant(K, p[m], sp[m], np.clip(rng.lognormal(3.1, 0.55, m.sum()), 6, 85), rng, road=1.0, wall=1.3).sum()
    )
    s = np.arange(0.5, 11.1, 0.35)
    q = c_[:, None] + f[:, None] * (ez[:, None] + s)[:, :, None] + a[:, None] * (ex * 0.55)[:, None, None]
    soft = np.isin(X.ground(q.reshape(-1, 2)), X.SOFT).reshape(n, len(s))
    depth = np.where(soft.all(1), 0.0, s[np.argmin(soft, 1)] - 0.2)  # lawn between the house and the sidewalk
    has = depth > 1.1
    bed = has & (rng.random(n) < 0.62)
    P, S = [], []
    for u in (-0.8, -0.45, 0.45, 0.8):
        t = bed & (rng.random(n) < 0.62)
        P.append((c_ + f * (ez + 0.75)[:, None] + a * (ex * u + rng.normal(0, 0.15, n))[:, None])[t])
        S.append(draw(rng, BED, t.sum()))
    P, S = np.concatenate(P), np.concatenate(S)
    ok = np.isin(X.ground(P), X.SOFT)
    out['shrubs'] = int(
        K.tree(
            P[ok],
            S[ok],
            *shape(S[ok], np.clip(rng.lognormal(1.6, 0.4, ok.sum()), 2, 14), rng),
            trunk=0.12,
            road=0.4,
            wall=0.1,
        ).sum()
    )
    small = (depth > 3.2) & (rng.random(n) < 0.2)
    p = c_ + f * (ez + depth * 0.55)[:, None] + a * (ex * rng.uniform(-0.6, 0.6, n))[:, None]
    d, _ = K.nearest_tree(p)
    small &= (d > 3.5) & np.isin(X.ground(p), X.SOFT)
    out['front trees'] = int(
        plant(
            K,
            p[small],
            draw(rng, SMALL, small.sum()),
            np.clip(rng.lognormal(2.5, 0.4, small.sum()), 5, 30),
            rng,
            road=0.8,
            wall=0.7,
        ).sum()
    )
    hood = np.array(X.hood.names(c_))
    r = rng.random(n)
    fence = (depth > 1.4) & np.isin(hood, list(FENCED)) & (r < 0.2)
    hedge = (depth > 1.6) & ~fence & (r < 0.33) & (r > 0.2)
    line = c_ + f * (ez + depth - 0.15)[:, None]
    for name, m, half in (('fence_iron', fence, 1.5), ('hedge', hedge, 1.05)):
        num = 0
        for g in (-1, 1):
            u = g * np.maximum(ex - half, 0)
            t = m & ((g < 0) | (ex > half * 1.6))
            q = line + a * u[:, None]
            ends = (
                np.isin(
                    X.ground(np.concatenate([(q + a * half * 0.8 - f * 0.3)[t], (q - a * half * 0.8 - f * 0.3)[t]])),
                    X.SOFT,
                )
                .reshape(2, -1)
                .all(0)
            )
            t = np.flatnonzero(t)[ends]
            num += int(K.put(name, q[t], facing(f[t]), road=0.4, wall=0.05).sum())
        out[name] = num
    return out


def planted(X, rng, say):
    say('woods, scrub, parks', woods(X.K, X.C, X, rng))
    say(gardens(X.K, X.C, X, rng))
