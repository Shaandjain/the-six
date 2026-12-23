"""The main streets section by section. docs/research/streetscape.md is the authority: Table C (what the walls are made of, signs, number and kind of the shops), 2.8 (width of the lots), Table A (height of the street wall).
The tables are read once per run and tied to the road network: a section ends where its street meets the cross streets it is named after.
  Sections().at(street, x, z)   the section, or None
  dress(U, S)                   wall hints of the buildings along a section, so that brick, paint, stone, glass and metal come out in the shares of the table
  report(U, S, ...)             target against result, one line per section"""

import re
from collections import defaultdict
import numpy as np, shapely
import config as c
from buildings_lib import CLS, FLAG, STORE, WALL

WORD = dict(Street='st', Avenue='av', Road='rd', Boulevard='bl')
FULL = {
    'Fort York Blvd': 'Fort York Boulevard',
    'Bremner': 'Bremner Boulevard',
    'Avenue Rd': 'Avenue Road',
    'Avenue': 'Avenue Road',
    'Esplanade': 'The Esplanade',
    'Palmerston Blvd': 'Palmerston Boulevard',
    'Lake Shore': 'Lake Shore Boulevard',
    'Queens Quay': 'Queens Quay',
    'Harbour': 'Harbour Street',
    'Liberty St': 'Liberty Street',
    'St George': 'St. George Street',
}
AVENUES = (
    'Spadina',
    'University',
    'Augusta',
    'Kensington',
    'Ossington',
    'Broadview',
    'Strachan',
    'Yorkville',
    'Albany',
    'Atlantic',
)
DON = 2240.0  # x where Queen Street crosses the river, the only section that ends at something else than a street
LOTS = {
    'Queen W Ossington-Bathurst': None,
    'Queen W Bathurst-Spadina': None,
    'Dundas W': None,
    'Koreatown': 'Bloor W Christie-Bathurst',
    'Annex Bloor': 'Bloor W Bathurst-Spadina',
    'College Little Italy': 'College Dufferin-Bathurst',
    'Spadina Chinatown': 'Spadina Queen-College',
    'Ossington': None,
    'Parliament': None,
    'Kensington Ave': 'Kensington',
    'Yonge Dundas-College': None,
    'Church Village': 'Church Carlton-Bloor',
    'King E': None,
    'Bay core': 'Bay Front-Queen',
    'King W core': 'King W University-Yonge',
}
KIND = {
    'misc shops': 'shop',
    'clothing': 'shop',
    'jewellery': 'shop',
    'restaurant': 'restaurant',
    'fast food': 'cafe',
    'cafe': 'cafe',
    'bar': 'bar',
    'hair/beauty': 'service',
    'clinic': 'service',
    'office': 'service',
    'grocery': 'grocer',
    'food shop': 'grocer',
    'pharmacy': 'pharmacy',
    'bank': 'bank',
    'vacant': 'vacant',
}


def name_of(short):
    """Queen W -> Queen Street West"""
    side = {'W': ' West', 'E': ' East'}.get(short[-1] if short[-2:-1] == ' ' else '', '')
    s = short[:-2] if side else short
    return FULL.get(s, s + (' Avenue' if s in AVENUES else ' Street')) + side


class Section:
    def __init__(s, street, part):
        s.street, s.part, s.mix, s.signs, s.shops, s.uses, s.lot, s.wall, s.lo, s.hi = (
            street,
            part,
            {},
            None,
            None,
            {},
            None,
            None,
            -1e9,
            1e9,
        )

    def __repr__(s):
        return f'{s.street} {s.part}'

    @property
    def quiet(s):
        """Lobbies, bank halls and plain stone or glass bases: the shops are in the PATH below or there are none."""
        return s.signs is not None and s.signs <= 0.5

    @property
    def busy(s):
        """Share of the ground floors that nobody has mapped which hold a shop: none up to .5 signs per 10 m, all of them from 2 on."""
        return 1.0 if s.signs is None else float(np.clip((s.signs - 0.5) / 1.5, 0, 1))


def rows(text, title):
    """Cells of the first table after a heading."""
    lines = text.split(title, 1)[1].split('\n')
    k = next(i for i, l in enumerate(lines) if l.startswith('|'))
    out = []
    for l in lines[k + 2 :]:
        if not l.startswith('|'):
            break
        out.append([q.strip() for q in l.strip('|').split('|')])
    return out


class Sections:
    def __init__(s, edges=None):
        text = open(f'{c.ROOT}/docs/research/streetscape.md').read()
        s.all, wall = [], {}
        for street, part, *q in rows(text, '### Table A'):
            wall[street, part] = [float(x) for x in re.findall(r'(?:^|/ )(\d+)', q[-1])]
        for street, part, mix, signs, _, shops, uses, *_ in rows(text, '### Table C'):
            m = re.match(r'([\d.]+) W of (\w+), ([\d.]+) E', signs)
            ends = part.split(' (')[0].split('-')
            for p, sg in [(f'{ends[0]}-{m[2]}', m[1]), (f'{m[2]}-{ends[1]}', m[3])] if m else [(part, signs)]:
                e = Section(street, p)
                e.signs = float(sg)
                e.shops = float(shops) if re.match(r'[\d.]+$', shops) else None
                tot = defaultdict(float)
                for k, v in re.findall(r'\b([RBPSGM])(\d+)', mix):
                    tot[k] += float(v)
                n = sum(tot.values())
                e.mix = {k: v / n for k, v in tot.items()}
                s.all.append(e)
                for k, v in re.findall(r'([a-z/ ]+?) (\d+)', uses):
                    k = KIND[k.strip()]
                    e.uses[k] = e.uses.get(k, 0) + float(v)
                e.wall = next(
                    (
                        np.mean(w)
                        for (a, b), w in wall.items()
                        if a == street and w and (b == part.split(' (')[0] or part == 'all')
                    ),
                    None,
                )
        for key, w in re.findall(
            r'([A-Z][A-Za-z -]*?) (\d+(?:\.\d+)?) ?(?:\(|;|\.)',
            text.split('### 2.8', 1)[1].split('Median (10th-90th percentile) frontage:', 1)[1].split('Houses:')[0],
        ):
            to = LOTS[key.strip()] or key.strip()
            for e in s.all:
                if f'{e.street} {e.part}'.startswith(to) and (len(to) > len(e.street) or to == e.street):
                    e.lot = float(w)
        if edges is None:
            from net import Net

            edges = Net.load().edges
        by = defaultdict(list)
        [by[e.name].append(e.xz) for e in edges if e.name and len(e.p) > 1]
        s.line = {k: shapely.multilinestrings([shapely.linestrings(q) for q in v]) for k, v in by.items()}
        s.by = defaultdict(list)
        for e in s.all:
            full = name_of(e.street)
            l = s.line[full]
            x0, z0, x1, z1 = l.bounds
            e.axis = 0 if x1 - x0 > z1 - z0 else 1
            ends = e.part.split(' (')[0].split('-')
            s.by[full].append(e)
            if len(ends) == 2:
                e.lo, e.hi = sorted(s.cross(l, w, e.axis) for w in ends)

    def cross(s, l, word, axis):
        """Where the cross street meets the line, along its axis. A street can have two halves (Queen Street West and East): the nearer one counts."""
        if word == 'Don R.':
            return DON
        n = name_of(word)
        got = [(shapely.distance(l, g), k) for k, g in s.line.items() if k == n or k in (n + ' West', n + ' East')]
        if not got:
            raise KeyError(f'no street for {word}')
        return float(shapely.get_coordinates(shapely.shortest_line(l, s.line[min(got)[1]]))[0][axis])

    def at(s, street, x, z):
        for e in s.by.get(street, ()):
            if e.lo - 12 <= (x, z)[e.axis] <= e.hi + 12:
                return e
        return None


# ---- what the walls are made of. R red or brown brick, B buff brick, P painted brick or stucco, S stone, precast or
# concrete, G glass, M metal, tile or panel
OF = dict(
    red_brick='R',
    dark_brick='R',
    buff_brick='B',
    painted_brick='P',
    stucco='P',
    siding='P',
    wood='M',
    limestone='S',
    sandstone='S',
    granite='S',
    precast='S',
    concrete='S',
    terracotta='S',
    metal_panel='M',
    dark_metal='M',
    copper='M',
    glass='G',
)
FIXED = dict(
    glass_office='G',
    glass_condo='G',
    black_steel='M',
    precast_office='S',
    limestone_bank='S',
    institutional_stone='S',
    institutional_modern='S',
    parking='S',
    hospital='S',
    hotel='S',
    church='B',
    theatre='S',
    school='R',
    slab_apartment='S',
    podium_condo='G',
    industrial='R',
    utility='R',
    laneway_garage='R',
)
CAN = dict(
    shop_row=dict(R=1.0, B=1.0, P=1.0, S=0.12, M=0.18),
    small_office=dict(R=0.6, B=1.0, P=1.0, S=0.8, M=0.8),
    warehouse=dict(R=1.0, B=0.7, P=0.3),
    walkup=dict(R=1.0, B=1.0),
    bay_gable=dict(R=1.0, B=0.6, P=0.9),
    annex_house=dict(R=1.0, B=0.3, P=0.2),
    cottage=dict(R=0.6, B=0.5, P=1.0),
    foursquare=dict(R=1.0, B=0.3, P=0.4),
    mansard_row=dict(R=1.0, B=0.8, P=0.9),
    townhouse=dict(R=1.0, B=0.4, P=0.5, M=0.3),
    midrise_condo=dict(R=1.0, B=0.3, S=0.5, M=0.7),
    modern_retail=dict(G=1.0, S=0.8, M=1.0, P=0.5, R=0.3),
)
HINT = dict(
    R=(('red_brick', 0.86), ('dark_brick', 1.0)),
    B=(('buff_brick', 1.0),),
    P=(('painted_brick', 0.72), ('stucco', 1.0)),
    S=(('limestone', 0.35), ('concrete', 0.6), ('precast', 1.0)),
    M=(('metal_panel', 0.55), ('dark_metal', 1.0)),
    G=(('glass', 1.0),),
)


def front_row(U, S):
    """Section -> buildings that stand along it."""
    out = defaultdict(list)
    for q, u in enumerate(U):
        e = (
            S.at(u['street'], *u['c'])
            if u['sub'] == 'Building Outline' and u['road'] != 'service' and u['H'] > 4
            else None
        )
        if e and u['setback'] < (27 if e.street in ('Spadina', 'University', 'Fort York Blvd') else 18):
            out[e].append(q)
    return out


def dress(U, S, rnd):
    """Buildings whose wall nobody knows take what the section still lacks. Rows that one builder put up share their brick, paint is up to the owner."""
    n = 0
    name = {v: k for k, v in WALL.items()}
    for e, idx in front_row(U, S).items():
        free = [q for q in idx if not U[q]['wall'] and U[q]['class'] in CAN and not U[q].get('pin')]
        w = lambda q: min(U[q]['W'], 60.0)
        need = {k: v * sum(map(w, idx)) for k, v in e.mix.items()}
        left = set(free)
        for q in idx:
            k = OF.get(name[U[q]['wall']]) or FIXED.get(U[q]['class'])
            if q not in left and k in need:
                need[k] -= w(q)
        by = defaultdict(list)
        [by[U[q]['grp']].append(q) for q in free]
        for g in sorted(by.values(), key=lambda g: (-sum(w(q) for q in g) // 30, rnd(U[g[0]]['seed'], 61))):
            can = CAN[U[g[0]]['class']]
            k = max(
                can, key=lambda k: need.get(k, -9.0) * can[k] if need.get(k, -9.0) > 0 else need.get(k, -9.0) / can[k]
            )
            brick = k if k in 'RB' else max('RB', key=lambda k: need.get(k, -9.0))
            for q in g:  # a group that wants paint gives it to some of its owners only
                m = k if k not in 'P' or len(g) < 3 or rnd(U[q]['seed'], 62) < 0.55 else brick
                m = m if m in can else k
                r = rnd(U[q]['seed'] if m in 'PSM' else U[q]['grp'], 63)
                U[q]['wall'] = WALL[next(h for h, p in HINT[m] if r <= p)]
                need[m] = need.get(m, 0.0) - w(q)
                n += 1
    return n


def report(U, S, shops=None):
    """shops: {building: [(width, storefront class, has a name)]}"""
    name = {v: k for k, v in WALL.items()}
    rows_ = front_row(U, S)
    print(
        f'{"section":34s}{"walls: table R B P S G M":>26s}{"built":>24s}   {"shops / 100 m":>14s}{"named":>7s}{"all":>6s}{"lot":>6s}{"built":>6s}{"wall height":>13s}{"built":>6s}'
    )
    off = []
    for e in S.all:
        idx = rows_.get(e, [])
        L = (min(e.hi, 1e4) - max(e.lo, -1e4)) / 100
        got = defaultdict(float)
        if not idx:
            print(f'{str(e):34s}  no buildings')
            continue
        for q in idx:
            got[OF.get(name[U[q]['wall']]) or FIXED.get(U[q]['class'], 'R')] += min(U[q]['W'], 60.0)
        n = sum(got.values())
        t = [round(100 * e.mix.get(k, 0)) for k in 'RBPSGM']
        g = [round(100 * got[k] / n) for k in 'RBPSGM']
        off.append(sum(abs(a - b) for a, b in zip(t, g)) / 2)
        f = [
            x
            for q in idx
            for x in (shops or {}).get(q, [])
            if x[1] not in (STORE['lobby'], STORE['door'], STORE['loading'])
        ]
        if L > 50:
            a = np.array([U[q]['c'][e.axis] for q in idx])
            L = max(np.ptp(a), 50.0) / 100
        print(
            f'{str(e):34s}{" ".join(f"{x:3d}" for x in t):>26s}{" ".join(f"{x:3d}" for x in g):>24s}   {e.shops or 0:14.1f}{sum(x[2] for x in f) / L:7.1f}{len(f) / L:6.1f}{e.lot or 0:6.1f}{np.median([x[0] for x in f]) if f else 0:6.1f}{e.wall or 0:13.0f}{np.median([U[q]["H"] for q in idx]):6.0f}'
        )
    print(f'walls: a section misses its mix by {np.mean(off):.0f} points on average, the worst by {max(off):.0f}')


if __name__ == '__main__':
    import sys
    import buildings_lib as lib

    U = lib.load('plan')
    report(U, Sections())
