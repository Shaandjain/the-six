"""The main streets section by section as measured in docs/research/streetscape.md, tables B and C. world_curb.py fills curb lanes with parked cars by it, props.py prints what it placed beside it.
A section runs from west to east or from south to north between two cross streets, None = to the end of the street."""

from world_common import *

QW, QE, KW, KE, DW, DE, CO, CA, BW, BE, FW, FE = (
    'Queen Street West',
    'Queen Street East',
    'King Street West',
    'King Street East',
    'Dundas Street West',
    'Dundas Street East',
    'College Street',
    'Carlton Street',
    'Bloor Street West',
    'Bloor Street East',
    'Front Street West',
    'Front Street East',
)
SP, UN, YO, BA, CH, PA, BY, JA, SH, OS, DU = (
    'Spadina Avenue',
    'University Avenue',
    'Yonge Street',
    'Bathurst Street',
    'Church Street',
    'Parliament Street',
    'Bay Street',
    'Jarvis Street',
    'Sherbourne Street',
    'Ossington Avenue',
    'Dufferin Street',
)
# street, from, to: metres between lamps on the left and on the right (0 = none), other poles per 100 m, overhead wires
# (0 none, 1 streetcar only, 2 and hydro on one side, 3 hydro on both sides), trees per 100 m of both sides
STREETS = (
    (QW, OS, BA, 30, 50, 2.7, 3, 1.0),
    (QW, BA, SP, 26, 30, 1.1, 2, 0.2),
    (QW, SP, UN, 28, 32, 1.8, 1, 1.1),
    (QW, UN, YO, 25, 30, 1.5, 1, 0.6),
    (QE, YO, PA, 25, 26, 0.6, 1, 1.3),
    (QE, 'River Street', None, 30, 30, 1.0, 2, 2.2),
    (KW, 'Strachan', BA, 28, 29, 0.6, 1, 2.5),
    (KW, BA, SP, 18, 27, 1.9, 2, 0.9),
    (KW, SP, UN, 31, 32, 1.9, 2, 0.2),
    (KW, UN, YO, 21, 25, 1.2, 1, 0),
    (KE, YO, PA, 30, 25, 1.0, 1, 0.7),
    (DW, OS, BA, 33, 30, 1.4, 2, 2.3),
    (DW, BA, SP, 30, 30, 1.2, 2, 0.9),
    (DW, SP, UN, 28, 28, 1.0, 2, 0.5),
    (DE, YO, PA, 29, 25, 1.2, 2, 1.0),
    (DE, PA, 'River Street', 27, 27, 0.4, 1, 2.0),
    (CO, OS, BA, 19, 22, 1.9, 2, 1.1),
    (CO, BA, SP, 26, 25, 0.8, 2, 2.3),
    (CO, SP, UN, 28, 27, 1.5, 2, 4.6),
    (CO, UN, YO, 25, 28, 2.3, 1, 1.9),
    (CA, JA, PA, 29, 32, 1.7, 2, 3.4),
    (BW, 'Christie', BA, 64, 66, 0.2, 0, 0.5),
    (BW, BA, SP, 57, 62, 0, 0, 0.8),
    (BW, SP, 'Avenue Road', 70, 51, 0.1, 0, 1.2),
    (BW, 'Avenue Road', YO, 36, 62, 0, 0, 0.2),
    (BE, YO, SH, 46, 62, 0.1, 0, 0.8),
    (FW, SP, 'Simcoe', 27, 36, 0, 0, 0),
    (FW, 'Simcoe', YO, 60, 75, 0.4, 0, 0.4),
    (FE, YO, JA, 16, 11, 0.9, 0, 1.9),
    ('Wellington Street West', BA, SP, 30, 30, 3.8, 1, 8.3),
    ('Wellington Street West', SP, YO, 38, 29, 0.2, 0, 0.2),
    ('Richmond Street West', SP, YO, 36, 28, 0.9, 1, 0.3),
    ('Adelaide Street West', BA, YO, 43, 33, 1.5, 1, 1.1),
    ('Queens Quay West', None, None, 27, 27, 1.0, 1, 2.7),
    ('Lake Shore Boulevard West', BA, 'York', 15, 16, 0.1, 0, 2.8),
    (SP, 'Front', 'Queen Street', 22, 19, 1.3, 1, 3.3),
    (SP, 'Queen Street', CO, 23, 21, 1.3, 1, 3.4),
    (SP, CO, 'Bloor', 22, 23, 0.8, 1, 6.7),
    (UN, 'Front', 'Queen Street', 24, 22, 0.2, 0, 1.5),
    (UN, 'Queen Street', CO, 29, 26, 0.3, 0, 7.0),
    ('Avenue Road', 'Bloor', 'Davenport', 24, 24, 0.3, 0, 0.5),
    (BY, 'Front', 'Queen Street', 34, 44, 0, 0, 0),
    (BY, 'Queen Street', 'Bloor', 29, 27, 0.4, 0, 0.4),
    (YO, 'Front', 'Queen Street', 26, 20, 0.8, 0, 0),
    (YO, 'Queen Street', 'Dundas', 19, 23, 0.2, 0, 0),
    (YO, 'Dundas', 'Bloor', 13, 32, 0.2, 0, 0.1),
    (CH, 'Queen Street', CA, 28, 29, 2.2, 2, 2.1),
    (CH, CA, 'Bloor', 59, 55, 0.9, 1, 1.1),
    (JA, 'Queen Street', 'Bloor', 30, 30, 0.2, 0, 3.3),
    (SH, 'Queen Street', 'Bloor', 34, 35, 1.5, 2, 2.1),
    (PA, 'Queen Street', 'Bloor', 30, 30, 1.7, 2, 2.5),
    (BA, 'Front', 'Queen Street', 24, 25, 3.0, 3, 2.3),
    (BA, 'Queen Street', 'Bloor', 29, 29, 0.8, 1, 2.3),
    ('Strachan Avenue', 'King Street', 'Queen Street', 28, 53, 2.3, 3, 7.6),
    (DU, 'Queen Street', 'Bloor', 34, 36, 2.2, 3, 2.6),
    (OS, 'Queen Street', 'Dundas', 27, 28, 2.0, 3, 3.4),
    ('Broadview Avenue', 'Queen Street', 'Danforth', 28, 28, 1.9, 2, 3.1),
    ('Augusta Avenue', 'Dundas', CO, 0, 28, 2.4, 3, 2.4),
    ('Kensington Avenue', None, None, 25, 25, 2.7, 3, 3.5),
    ('Albany Avenue', None, None, 0, 30, 2.2, 3, 11.8),
    ('Howland Avenue', None, None, 0, 30, 2.2, 3, 11.8),
    ('Palmerston Boulevard', None, None, 30, 30, 0.2, 1, 12.9),
    ('Metcalfe Street', None, None, 25, 19, 0.8, 1, 10.9),
    ('Yorkville Avenue', None, None, 34, 30, 0, 0, 0.9),
    ('Atlantic Avenue', None, None, 27, 40, 1.0, 1, 3.6),
    ('Fort York Boulevard', None, None, 16, 19, 0.1, 0, 1.8),
    ('Bremner Boulevard', None, None, 22, 28, 0.6, 0, 0.6),
    ('Mill Street', None, None, 29, 29, 0.2, 0, 1.0),
)
# share of the curb with parked cars outside the rush hour, on streets whose curb lane is a driving lane at other times
PARKED = (
    (QW, None, OS, 0.75),
    (QW, OS, BA, 0.8),
    (QW, BA, SP, 0.75),
    (QW, SP, UN, 0.6),
    (QE, YO, JA, 0.4),
    (QE, JA, PA, 0.6),
    (QE, 'River Street', None, 0.75),
    (KW, None, BA, 0.5),
    (KE, YO, JA, 0.05),
    (KE, JA, PA, 0.6),
    (KE, PA, None, 0.5),
    (DW, None, BA, 0.75),
    (DW, BA, SP, 0.7),
    (DW, SP, UN, 0.5),
    (DW, UN, YO, 0.1),
    (DE, YO, JA, 0.2),
    (DE, JA, PA, 0.4),
    (DE, PA, None, 0.3),
    (CO, None, BA, 0.7),
    (CO, BA, SP, 0.4),
    (CO, SP, UN, 0.05),
    (CA, None, None, 0.4),
    (BW, None, 'Christie', 0.5),
    (BW, 'Christie', BA, 0.6),
    (BW, BA, SP, 0.6),
    (BW, SP, 'Avenue Road', 0.1),
    (BW, 'Avenue Road', YO, 0.05),
    (BE, None, None, 0.3),
    (FE, YO, JA, 0.7),
    (FE, JA, PA, 0.6),
    ('Wellington Street West', BA, SP, 0.3),
    ('Wellington Street West', SP, YO, 0.05),
    ('Wellington Street East', None, None, 0.5),
    (SP, 'Front', 'Queen Street', 0.8),
    (SP, 'Queen Street', CO, 0.85),
    (SP, CO, 'Bloor', 0.4),
    (YO, CO, 'Bloor', 0.2),
    (CH, None, 'Queen Street', 0.6),
    (CH, 'Queen Street', CA, 0.6),
    (CH, CA, 'Bloor', 0.75),
    (SH, None, None, 0.1),
    (PA, None, 'Gerrard', 0.5),
    (PA, 'Gerrard', None, 0.75),
    (DU, None, None, 0.4),
    (OS, None, None, 0.75),
    ('Gerrard Street East', None, None, 0.5),
    ('Broadview Avenue', None, None, 0.5),
    ('Dupont Street', None, None, 0.5),
    ('Danforth Avenue', None, None, 0.7),
    ('Lansdowne Avenue', None, None, 0.5),
)


class Sections:
    """Which edges of the network belong to a stretch of a street between two cross streets."""

    def __init__(s, n):
        s.n = n
        s.E = collections.defaultdict(list)
        s.at = collections.defaultdict(lambda: collections.defaultdict(list))
        key = lambda v: int(n.node_cluster[v]) if n.node_cluster[v] >= 0 else -1 - int(v)
        for e in n.edges:
            if C_RAMP < e.cls <= C_LOCAL and e.name:
                s.E[e.name].append(e)
                [s.at[e.name][key(v)].append(p) for v, p in ((e.a, e.xz[0]), (e.b, e.xz[-1]))]

    def names(s, q):
        return [a for a in s.E if a.startswith(q)]

    def meet(s, a, b):
        """Where two streets cross, None when they do not."""
        P = [p for x in s.names(a) for y in s.names(b) for k in s.at[x].keys() & s.at[y].keys() for p in s.at[x][k]]
        return np.mean(P, 0) if P else None

    def edges(s, street, a, b):
        """-> edges, 'the street runs from south to north'"""
        E = [e for q in s.names(street) for e in s.E[q]]
        if not E:
            return [], False
        M = np.array([at(e.xz, [e.length / 2])[0] for e in E])
        ns = int(np.ptp(M[:, 1]) > np.ptp(M[:, 0]))
        p, q = (s.meet(street, w) if w else None for w in (a, b))
        v = M[:, ns] * (-1 if ns else 1)
        lo, hi = (d if w is None else w[ns] * (-1 if ns else 1) for w, d in ((p, -1e9), (q, 1e9)))
        return [e for e, u in zip(E, v) if lo - 2 < u < hi + 2], bool(ns)


def parked(n):
    S = Sections(n)
    return {e.id: share for street, a, b, share in PARKED for e in S.edges(street, a, b)[0]}


def along(n):
    """Table B edge by edge -> {edge: class of its overhead wires}, {edge: metres between lamps to the right and to the left of a -> b, 0 = none}, {edge: trees per 100 m}."""
    S = Sections(n)
    W, G, T = {}, {}, {}
    for street, a, b, gl, gr, _, w, trees in STREETS:
        E, ns = S.edges(street, a, b)
        for e in E:
            d = e.xz[-1] - e.xz[0]
            r, l = (gr, gl) if (-d[1] if ns else d[0]) > 0 else (gl, gr)
            W[e.id] = w
            G[e.id] = r, 0 if e.pair >= 0 else l
            T[e.id] = trees  # the left side of a carriageway is the median
    return W, G, T


def report(n, C, rows, trees):
    """Lamps, other poles and trees per 100 m of every section: measured in the real city against what stands there now. rows {prop name: [x y z ..]}, trees [x y z height ..] -> lines of text, mean of result / target for the three"""
    from world_poles import has_lamp

    S = Sections(n)
    at_ = lambda *names: np.concatenate([np.zeros((0, 2)), *(rows[t][:, [0, 2]] for t in names if t in rows)])
    wood = at_('hydro_pole')
    lit = has_lamp(wood)
    lamps = np.concatenate(
        [wood[lit], at_('lamp_cobra', 'lamp_cobra_double', 'lamp_acorn', 'lamp_globe', 'lamp_highway')]
    )
    poles_ = np.concatenate([wood[~lit], at_('catenary_pole')])

    def edge(p, reach):
        i, _ = C.near(p, reach)
        return np.where(i >= 0, C.e[i], -1)

    trees = trees[trees[:, 3] > 4.5]
    el, ep, et = (
        edge(lamps, 6.0),
        edge(poles_, 6.0),
        edge(trees[:, [0, 2]], 6.0),
    )  # the survey behind the table has no saplings and no shrubs
    out = ['per 100 m of street, target and result        lamps      poles      trees   tree height']
    R = []
    for street, a, b, gl, gr, po, _, tr in STREETS:
        E, _ = S.edges(street, a, b)
        ids = [e.id for e in E]
        L = sum(e.length * (0.5 if e.pair >= 0 else 1) for e in E) / 100
        if L < 0.6:
            continue
        want = sum(100 / g for g in (gl, gr) if g), po, tr
        m = np.isin(et, ids)
        have = np.isin(el, ids).sum() / L, np.isin(ep, ids).sum() / L, m.sum() / L
        R.append((L, *want, *have))
        out.append(
            f'{street + " " + (a or "").split(" ")[0] + "-" + (b or "").split(" ")[0]:44s}'
            + ''.join(f'{w:5.1f}{h:5.1f} ' for w, h in zip(want, have))
            + (f'{np.median(trees[m, 3]):8.0f}' if m.any() else '')
        )
    R = np.array(R)
    return out, [round(float((R[:, 0] * R[:, 4 + k]).sum() / (R[:, 0] * R[:, 1 + k]).sum()), 2) for k in range(3)]


def main():
    """The table for the props that lie in .cache/stage/world/props now."""
    from world_place import Curbs, PROPS

    n = Net.load()
    C = Curbs(n, Plan(n), footprints()[0])
    rows, trees = collections.defaultdict(list), []
    for f in glob.glob(f'{WORLD}/props/*.npz'):
        d = load(f)
        trees.append(d['tp'])
        [rows[PROPS[t]['name']].append(d['pp'][d['pt'] == t]) for t in np.unique(d['pt'])]
    out, mean = report(
        n, C, {t: np.concatenate(v).astype(float) for t, v in rows.items()}, np.concatenate(trees).astype(float)
    )
    print('\n'.join(out))
    print('result / target of lamps, poles, trees', mean)


if __name__ == '__main__':
    main()
