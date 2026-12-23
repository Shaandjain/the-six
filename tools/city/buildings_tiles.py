"""plan.pkl -> one mesh file per tile (bld/tiles/{ix}_{iz}.bld.npz) and its records (bld/rec/{ix}_{iz}.pkl); the records stage publishes them together.
bv bi  detailed buildings    cv ci  LOD1    hv hi  skyline mesh of high ones    sb sp sn sw  storefronts (sw = wall id)    ab ak ap  anchors for the kit"""

import pickle, traceback
from collections import Counter, defaultdict
import numpy as np, shapely
import buildings_lib as lib, config as c
from buildings_lib import CLS, FLAG, Clock, turn
from buildings_mesh import GROUND, BODY, Build, Facet, check, flat, vertices
from buildings_roads import carve
from buildings_shape import ANCHOR, make, storeys_of
from buildings_tower import tower_facets
from buildings_low import low_block, low_tower
from buildings_spans import span_solids
from buildings_walls import FRONT, Town, classify, storefronts

T = H = SID = None
HIGH = 25.0  # from here up a building belongs to the skyline


def frame(F, M):
    """Facets given in world axes -> in the frame whose axes are the rows of M."""
    f = lambda q: np.stack([q[:, 0] * M[0, 0] + q[:, 1] * M[0, 1], q[:, 0] * M[1, 0] + q[:, 1] * M[1, 1]], 1)
    g = lambda p: p if np.isscalar(p) else (p[0] * M[0, 0] + p[1] * M[0, 1], p[0] * M[1, 0] + p[1] * M[1, 1], p[2])
    return [Facet(shapely.transform(x.poly, f), g(x.y0), g(x.plane), x.tag, x.roof) for x in F]


def solids(u):
    """Detailed solids, coarse solids, facts."""
    if 'span' in u:
        F, F1, info = span_solids(u, float(H(*u['c'])))
        return frame(F, u['M']), frame(F1, u['M']), info
    if u['src'] == 2:
        t = u['tower']
        return frame(tower_facets(t, u['c']), u['M']), frame(low_tower(t, u['c']), u['M']), storeys_of(u)
    F, info = make(u)
    return F, low_block(F, u['H']), info


def borrow_kinds(low, B):
    """Walls of the coarse mesh take the kind of the detailed wall they stand for."""
    W = [w for w in B.walls if w.tag == BODY]
    if not W:
        [setattr(w, 'kind', 0) for w in low.walls]
        return  # a roof on posts
    m = np.array([(B.P[w.n[0]] + B.P[w.n[-1]]) / 2 for w in W])
    n = np.array([w.nrm[len(w.nrm) // 2] for w in W])
    L = np.array([w.length for w in W])
    y = np.array([(min(w.lo), max(w.hi)) for w in W])
    k = np.array([w.kind for w in W])
    for w in low.walls:
        q = (low.P[w.n[0]] + low.P[w.n[-1]]) / 2
        v = w.nrm[len(w.nrm) // 2]
        t = np.array([v[1], -v[0]])
        along = np.minimum(np.abs((m - q) @ t) + L / 2, w.length / 2) - np.maximum(
            np.abs((m - q) @ t) - L / 2, -w.length / 2
        )
        up = np.minimum(y[:, 1], max(w.hi)) - np.maximum(y[:, 0], min(w.lo))
        s = np.where((n @ v > 0.8) & (np.abs((m - q) @ v) < 1.6), np.maximum(along, 0) * np.maximum(up, 0), 0)
        w.kind = int(np.bincount(k, s, 4).argmax()) if s.max() > 0 and w.tag == BODY else 0 if w.tag != BODY else 2


def one(i):
    """Mesh, record, shops and anchors of building i."""
    u = T.U[i]
    o, M = u['c'], u['M']
    plain = u['src'] != 2 and 'span' not in u
    u['corner'] = T.corner(i) if plain and u['H'] < 40 else 0
    if plain:
        u['shape'] = T.rows.shape(i)
    F, F1, info = solids(u)

    def raise_(F):
        """-> mesh, does another side look at a street, level of the pavement at the front"""
        B = Build(F)
        if not B.ok:
            raise ValueError('empty')
        B.place(M, o)
        other = classify(T, i, B)
        fw = max(
            (w for w in B.walls if w.kind == FRONT and min(w.lo) < 0 and w.tag == BODY),
            key=lambda w: w.length * max(0.0, w.nrm[0] @ [0, 1]) ** 2,
            default=None,
        )
        at = B.xz(fw.n[0]) * 0.5 + B.xz(fw.n[-1]) * 0.5 + fw.nrm[0] @ M if fw is not None else o
        return B, other, float(H(*at))

    B, other, y = raise_(F)
    if 'cut' in u:
        cut = [(turn(p, M, o), a - y, b - y) for p, a, b in u['cut']]
        F1 = carve(F1, cut)
        B, other, y = raise_(carve(F, cut))
    shops = storefronts(T, i, B, info)
    fl = u['flags'] | info['flags']
    ring = shapely.get_coordinates(u['foot'])
    drop = min(GROUND, float(H(ring[:, 0], ring[:, 1]).min()) - y - 0.45)
    if other or u['corner']:
        fl |= FLAG['corner']

    def world(r):
        p, n, uv, x, t = r
        low = p[:, 1] < GROUND + 0.01
        p[low, 1] = drop
        uv[low & (((x >> 12) & 15) < 4), 1] = drop
        q = p[:, [0, 2]] @ M
        m = n[:, [0, 2]] @ M
        return vertices(
            np.c_[q[:, 0] + o[0], p[:, 1] + y, q[:, 1] + o[1]], np.c_[m[:, 0], n[:, 1], m[:, 1]], uv, x, i
        ), t.astype(np.uint32)

    r = B.emit()
    faults = check(r[0], r[4])
    v, t = world(r)
    B1 = Build(F1)
    r1 = None
    if B1.ok:
        borrow_kinds(B1, B)
        r1 = B1.emit()
    v1, t1 = world(r1) if r1 else (v, t)
    top = float(r[0][:, 1].max())
    sp, sn, sw = [], [], []
    sky = None
    if top >= HIGH:
        B2 = Build(frame(low_tower(u['tower'], o, 2, 0.3, 2.0), M)) if u['src'] == 2 else None
        sky = world(B2.emit()) if B2 and B2.ok else (v1, t1)
    for w, name in shops:
        a = B.xz(w.n[0])
        e = np.array([w.nrm[0][1], -w.nrm[0][0]]) @ M
        sp.append((a[0], y, a[1], *e, w.length, min(w.hi), w.store))
        sn.append(SID[name])
        sw.append(w.id)
    ak, ap = [], []
    for k, s0, d0, y0, s1, d1, y1, a, b in [*info['anchors'], *stacks(u)]:
        p, q = np.array([s0, -d0]) @ M + o, np.array([s1, -d1]) @ M + o
        ak.append(k)
        ap.append((p[0], y0 + y, p[1], q[0], y1 + y, q[1], a, b))
    rec = dict(
        base=y,
        height=top,
        cx=o[0],
        cz=o[1],
        ax=M[0, 0],
        az=M[0, 1],
        ex=u['e'][0],
        ez=u['e'][1],
        eave=min(info['eave'], top),
        plinth=info['plinth'],
        gf=info['gf'],
        fh=info['fh'],
        fx=u['front'][0],
        fz=u['front'][1],
        cls=CLS[u.get('real', u['class'])],
        levels=min(255, info['levels']),
        era=u['era'],
        wall=u['wall'],
        hood=u['hood'],
        seed=u['seed'],
        flags=fl,
        name=SID[u['name']],
        street=SID[u['street']],
        num=min(u['num'], 65535),
        row=u['grp'],
        cid=u.get('cid', 0),
        year=u.get('year') or 0,
    )
    return v, t, v1, t1, sky, sp, sn, sw, ak, ap, rec, faults


def stacks(u):
    """Balcony stacks of a City Planning model: the line at the wall seen from outside, lowest and highest slab, depth, number of slabs."""
    out = []
    M = u['M']
    for p, lo, hi, n in u['tower']['balconies'] if u['src'] == 2 else []:
        q = shapely.get_coordinates(p) - u['c']
        q = np.stack([q @ M[0], q @ M[1]], 1)
        (x0, z0), (x1, z1) = q.min(0), q.max(0)
        body = shapely.union_all([g for a, b, ps in u['tower']['zones'] if a <= (lo + hi) / 2 <= b for g in ps])
        g = shapely.transform(body, lambda a: np.stack([(a - u['c']) @ M[0], (a - u['c']) @ M[1]], 1))
        side = [
            (shapely.LineString(l).buffer(0.5).intersection(g).area / max(np.hypot(*np.subtract(*l)), 0.1), l, d)
            for l, d in (
                (((x0, z0), (x1, z0)), z1 - z0),
                (((x1, z0), (x1, z1)), x1 - x0),
                (((x1, z1), (x0, z1)), z1 - z0),
                (((x0, z1), (x0, z0)), x1 - x0),
            )
        ]
        _, (a, b), d = max(side, key=lambda s: s[0])
        out.append((ANCHOR['balconies'], a[0], -a[1], lo, b[0], -b[1], hi, d, n))
    return out


def simpler(u, box):
    """For a plan the kernel cannot mesh: its solids as plain prisms, or (box) the rectangle around the whole building."""
    P = [(g, b) for _, b, ps in u['tower']['zones'] for g in ps] if u['src'] == 2 else u['parts']
    P = sorted([(p, max(h, 2.6)) for g, h in P for p in lib.polys(g.simplify(0.1).buffer(0), 0.5)], key=lambda x: -x[1])
    if box or not P:
        P = [(shapely.oriented_envelope(u['foot'].buffer(0.1)), max(u['H'], 2.6))]
        u.pop('cut', None)
    u['parts'] = P
    u['real'] = u.get('real', u['class'])
    u['class'] = 'utility' if u['real'] == 'laneway_garage' else 'small_office'
    u['src'] = 0
    T.rows.raw.cache_clear()


def tile(job):
    (ix, iz), idx = job
    V, I, V1, I1, V2, I2, SB, SP, SN, SW, AB, AK, AP, R, bad, n0, n1, n2 = (
        [],
        [],
        [],
        [],
        [],
        [],
        [],
        [],
        [],
        [],
        [],
        [],
        [],
        [],
        [],
        0,
        0,
        0,
    )
    fault = np.zeros(3)
    st = defaultdict(list)
    for i in idx:
        got = None
        for step in range(3):
            try:
                got = one(i)
                break
            except Exception as e:
                u = T.U[i]
                bad.append(
                    (
                        i,
                        u.get('real', u['class']),
                        'LOST ' * (step == 2) + f'{type(e).__name__}: {e}'[:80],
                        traceback.format_exc(limit=-2),
                    )
                )
                simpler(u, step)
        if got is None:
            continue
        v, t, v1, t1, sky, sp, sn, sw, ak, ap, rec, f = got
        V.append(v)
        I.append(t + n0)
        n0 += len(v)
        V1.append(v1)
        I1.append(t1 + n1)
        n1 += len(v1)
        sky and (V2.append(sky[0]), I2.append(sky[1] + n2))
        n2 += len(sky[0]) if sky else 0
        fault += [f[0] > 0, f[1], f[2]]
        R.append((i, rec))
        st[T.U[i]['class']].append((len(t), len(t1), f[0]))
        if sp:
            SB += [i] * len(sp)
            SP += sp
            SN += sn
            SW += sw
        if ak:
            AB += [i] * len(ak)
            AK += ak
            AP += ap
    A = (
        dict(
            bv=np.concatenate(V).ravel(),
            bi=np.concatenate(I).ravel(),
            cv=np.concatenate(V1).ravel(),
            ci=np.concatenate(I1).ravel(),
        )
        if V
        else {}
    )
    if V2:
        A.update(hv=np.concatenate(V2).ravel(), hi=np.concatenate(I2).ravel())
    if SB:
        A.update(
            sb=np.array(SB, np.uint32),
            sp=np.array(SP, np.float32),
            sn=np.array(SN, np.uint32),
            sw=np.array(SW, np.uint16),
        )
    if AB:
        A.update(ab=np.array(AB, np.uint32), ak=np.array(AK, np.uint8), ap=np.array(AP, np.float32))
    np.savez_compressed(f'{lib.MESH}/{ix}_{iz}.bld.npz', **A)
    pickle.dump(R, open(f'{lib.REC}/{ix}_{iz}.pkl', 'wb'))
    return (ix, iz), len(R), {k: np.array(v) for k, v in st.items()}, fault, bad, len(SB)


def strings(U):
    return ['', *sorted({n for u in U for n in (u['name'], u['street'], *(p[2] for p in u['poi'])) if n})]


def prepare():
    """Loads what the workers share."""
    global T, H, SID
    from terrain import Field

    U = lib.load('plan')
    T = Town(U)
    H = Field.load()
    SID = {n: k for k, n in enumerate(strings(U))}
    return U


def run(area='core', part='1/1'):
    """area: core, rest, all, a window of config.py, x0,z0,x1,z1 or a list of tiles 0_1,0_2. part 2/6 = the second of six shares of it."""
    t = Clock()
    U = prepare()
    t('loaded', len(U))
    by = defaultdict(list)
    [by[lib.tile_of(u)].append(i) for i, u in enumerate(U)]
    k, n = map(int, part.split('/'))
    core = {*c.tiles_of(c.CORE)}
    if '_' in area:
        todo = [tuple(map(int, q.split('_'))) for q in area.split(',')]
    else:
        todo = [
            q
            for q in by
            if area == 'all' or (q not in core if area == 'rest' else c.tile_box(*q).intersects(c.window(area)))
        ]
    todo = sorted((q for q in todo if by[q]), key=lambda q: -len(by[q]))[k - 1 :: n]
    S = defaultdict(list)
    fault = np.zeros(3)
    n = shops = 0
    bad = []
    heavy = []
    with lib.pool(4) as ex:
        for k, m, st, f, b, ns in ex.map(tile, [(k, by[k]) for k in todo]):
            n += m
            fault += f
            bad += b
            shops += ns
            [S[q].append(v) for q, v in st.items()]
            heavy.append(
                (sum(int(v[:, 0].sum()) for v in st.values()), sum(int(v[:, 1].sum()) for v in st.values()), k, m)
            )
    t(
        area,
        part,
        'tiles',
        len(todo),
        'buildings',
        n,
        'shops',
        shops,
        'open meshes',
        int(fault[0]),
        'open length %.1f m' % fault[1],
        'degenerate',
        int(fault[2]),
    )
    S = {k: np.concatenate(v) for k, v in S.items()}
    for k, v in sorted(S.items(), key=lambda x: -len(x[1])):
        print(
            f'  {k:22s}{len(v):6d}   LOD0 median {np.median(v[:, 0]):5.0f}  p95 {np.percentile(v[:, 0], 95):5.0f}  max {v[:, 0].max():6d}   LOD1 median {np.median(v[:, 1]):4.0f}  p95 {np.percentile(v[:, 1], 95):4.0f}   open {int((v[:, 2] > 0).sum())}'
        )
    h = np.array([x[:2] for x in heavy])
    print(
        'triangles per tile: LOD0 median %d, max %d; LOD1 median %d, max %d; total %.2f M / %.2f M'
        % (
            np.median(h[:, 0]),
            h[:, 0].max(),
            np.median(h[:, 1]),
            h[:, 1].max(),
            h[:, 0].sum() / 1e6,
            h[:, 1].sum() / 1e6,
        ),
        'heaviest',
        max(heavy),
    )
    for e, m in Counter((b[1], b[2]) for b in bad).most_common(12):
        print('  fallback', m, *e)
    for b in bad[:3]:
        print(b[0], b[3])
