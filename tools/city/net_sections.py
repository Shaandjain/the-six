"""What is known about the main streets section by section, from docs/research/streetscape.md: curb-to-curb widths measured on the City's road polygons (table A), the paver band behind the curb (table B), the tone of the asphalt (7).
The widths replace the estimate from the pole survey in net.py, which finds the same ones to about 0.3 m where it has poles on both sides. Also the streetcar platforms in the road.
  net_sections.py      prints the table of target widths against the finished network"""

import json
import numpy as np, shapely
from config import C_LOCAL, C_RAMP, STAGE, ways

# street: cross street | width in metres, or width of one carriageway / outer extent of both | next cross street | ...
WIDTHS = {
    'Queen Street West': 'Dufferin Street | 13 | Ossington Avenue | 13 | Bathurst Street | 12.9 | Spadina Avenue | 13.1 | University Avenue | 13.1 | Yonge Street',
    'Queen Street East': 'Yonge Street | 12.9 | Jarvis Street | 13 | Parliament Street | 12.9 | Bayview Avenue',
    'King Street West': 'Dufferin Street | 13.2 | Strachan Avenue | 13 | Bathurst Street | 13.1 | Spadina Avenue | 12.5 | University Avenue | 12.9 | Yonge Street',
    'King Street East': 'Yonge Street | 12.9 | Jarvis Street | 12.9 | Parliament Street | 12.8 | Sumach Street',
    'Dundas Street West': 'Ossington Avenue | 12.8 | Bathurst Street | 13 | Spadina Avenue | 13 | University Avenue; Bay Street | 14.1 | Yonge Street',
    'Dundas Street East': 'Yonge Street | 12.9 | Jarvis Street | 14.1 | Parliament Street | 14.4 | River Street | 14.2 | Broadview Avenue',
    'College Street': 'Ossington Avenue | 13.1 | Bathurst Street | 16.1 | Spadina Avenue | 16.5 | University Avenue; Bay Street | 16.5 | Yonge Street',
    'Carlton Street': 'Yonge Street | 16.5 | Jarvis Street | 14.7 | Parliament Street',
    'Bloor Street West': 'Christie Street | 13 | Bathurst Street | 12.3 | Spadina Avenue | 16.5 | Avenue Road | 14.1 | Bay Street | 15.1 | Yonge Street',
    'Bloor Street East': 'Yonge Street | 14.1 | Church Street | 16.5 | Sherbourne Street | 19.9 | Parliament Street',
    'Front Street West': 'Bathurst Street | 13.4 | Spadina Avenue | 17 | Simcoe Street | 12.3 | Bay Street | 22.2 | Yonge Street',
    'Front Street East': 'Yonge Street | 12 | Church Street | 9.2/21.4 | Jarvis Street | 15.3 | Parliament Street',
    'Wellington Street West': 'Bathurst Street | 12.9 | Spadina Avenue | 13.1 | University Avenue | 12.9 | Yonge Street',
    'Wellington Street East': 'Yonge Street | 13.4 | Church Street',
    'Richmond Street West': 'Bathurst Street | 11 | Spadina Avenue | 14.1 | University Avenue | 13 | Yonge Street',
    'Richmond Street East': 'Jarvis Street | 14.7 | Parliament Street',
    'Adelaide Street West': 'Bathurst Street | 12.9 | Spadina Avenue | 12.4 | University Avenue | 12.9 | Yonge Street',
    'Queens Quay West': 'Stadium Road | 7.4/9.7 | Lower Simcoe Street | 9.4 | York Street | 6.8 | Bay Street | 18.2 | Yonge Street',
    'Queens Quay East': 'Yonge Street | 19.2 | Lower Jarvis Street',
    'Harbour Street': 'York Street | 13.4 | Yonge Street',
    'The Esplanade': 'Yonge Street | 9.9 | Church Street',
    'Fort York Boulevard': 'Bathurst Street | 8/21.2 | Spadina Avenue',
    'Spadina Avenue': 'Lake Shore Boulevard | 13.4/35.8 | Front Street | 12.7/32.5 | King Street | 11.3/29.2 | Queen Street | 7.6/25.1 | Dundas Street | 9/26 | College Street | 7.3/25.9 | Harbord Street',
    'University Avenue': 'Front Street | 20.7 | Adelaide Street | 16.1/37.2 | Queen Street | 13.7/39.9 | Dundas Street | 13.8/37.4 | College Street',
    'Avenue Road': 'Bloor Street | 19.3 | Davenport Road',
    'Bay Street': 'Queens Quay | 18.7 | Front Street | 13 | King Street | 12.9 | Queen Street | 16.6 | Dundas Street | 16.6 | College Street',
    'Yonge Street': 'Queens Quay | 17.2/19.1 | Front Street | 12.9 | King Street | 12.9 | Queen Street | 12.8 | Dundas Street | 12.8 | College Street | 12.9 | Bloor Street',
    'Church Street': 'Front Street | 12.9 | Queen Street; Carlton Street | 14.1 | Bloor Street',
    'Jarvis Street': 'Front Street | 13.3 | Queen Street | 15.3 | Dundas Street',
    'Sherbourne Street': 'Front Street | 12.3 | Queen Street; Carlton Street | 11.9 | Bloor Street',
    'Parliament Street': 'Front Street | 14.7 | Queen Street; Carlton Street | 14.1 | Bloor Street',
    'Bathurst Street': 'Fleet Street | 14.4 | Front Street | 18.5 | Queen Street; College Street | 14.7 | Bloor Street',
    'Strachan Avenue': 'Lake Shore Boulevard | 13.6 | King Street | 8.6 | Queen Street',
    'Dufferin Street': 'Queen Street | 12.9 | Dundas Street',
    'Ossington Avenue': 'Queen Street | 11.3 | Dundas Street',
    'Broadview Avenue': 'Gerrard Street | 13 | Danforth Avenue',
    'River Street': 'Queen Street | 14 | Dundas Street',
    'York Street': 'Queens Quay | 15.7 | Front Street | 13.2 | Queen Street',
    'John Street': 'King Street | 11.1 | Queen Street',
    'Lower Simcoe Street': 'Queens Quay | 16.4 | Front Street',
    'Augusta Avenue': 'Queen Street | 8.6 | Dundas Street | 7.4 | College Street',
    'Kensington Avenue': 'Dundas Street | 6.1 | Baldwin Street',
    'St. George Street': 'College Street | 9.6 | Bloor Street',
    'Albany Avenue': 'Bloor Street | 6.8 | Dupont Street',
    'Palmerston Boulevard': 'College Street | 8.6 | Bloor Street',
    'Metcalfe Street': 'Carlton Street | 5.9 | Winchester Street',
    'Yorkville Avenue': 'Avenue Road | 7.3 | Yonge Street',
    'Cumberland Street': 'Avenue Road | 6.4 | Yonge Street',
    'Atlantic Avenue': 'Liberty Street | 9.6 | King Street',
    'East Liberty Street': 'Hanna Avenue | 11.1 | Strachan Avenue',
    'Mill Street': 'Parliament Street | 10 | Cherry Street',
}


# street: cross street | code of the paver band behind the curb (City streetscape manual) | next cross street | ...
BANDS = {
    'Queen Street West': 'Dufferin Street | c1 | Bathurst Street | s3 | University Avenue | g24 | Yonge Street',
    'Queen Street East': 'Yonge Street | c3 | Parliament Street | c1 | Bayview Avenue | b7 | Broadview Avenue',
    'King Street West': 'Strachan Avenue | s49 | John Street | c1 | University Avenue | g13 | Yonge Street',
    'King Street East': 'Yonge Street | g24 | Church Street | c3 | Parliament Street',
    'Dundas Street West': 'Ossington Avenue | c1 | Bathurst Street | c3 | Yonge Street',
    'Dundas Street East': 'Yonge Street | c3 | Parliament Street',
    'College Street': 'Ossington Avenue | c3 | Yonge Street',
    'Carlton Street': 'Yonge Street | c3 | Parliament Street',
    'Bloor Street West': 'Christie Street | c3 | Bathurst Street | c1 | Spadina Avenue | g24 | Avenue Road | gM | Yonge Street',
    'Bloor Street East': 'Yonge Street | gM | Church Street | g24 | Sherbourne Street',
    'Front Street West': 'Spadina Avenue | gE | Yonge Street',
    'Front Street East': 'Yonge Street | c3 | Jarvis Street',
    'Wellington Street West': 'Bathurst Street | s66 | Spadina Avenue | g24 | University Avenue | g13 | Yonge Street',
    'Richmond Street West': 'Spadina Avenue | c15 | University Avenue | g13 | Yonge Street',
    'Adelaide Street West': 'Bathurst Street | c1 | University Avenue | g13 | Yonge Street',
    'Queens Quay West': 'Stadium Road | QQ | Yonge Street',
    'Spadina Avenue': 'Front Street | s8 | Queen Street | s9 | College Street | s10 | Bloor Street',
    'University Avenue': 'Front Street | s1 | College Street',
    'Avenue Road': 'Bloor Street | c3 | Davenport Road',
    'Bay Street': 'Front Street | g13 | Queen Street | c3 | Bloor Street',
    'Yonge Street': 'Front Street | c3 | Queen Street; Dundas Street | g24 | Bloor Street',
    'Church Street': 'Front Street | c1 | Bloor Street',
    'Jarvis Street': 'Queen Street | c1 | Bloor Street',
    'Parliament Street': 'Queen Street | c1 | Bloor Street',
    'Bathurst Street': 'Front Street | c3 | Queen Street | c1 | Bloor Street',
    'Ossington Avenue': 'Queen Street | c1 | Dundas Street',
    'Yorkville Avenue': 'Avenue Road | YV | Yonge Street',
    'Cumberland Street': 'Avenue Road | YV | Yonge Street',
    'Atlantic Avenue': 'Liberty Street | c1 | King Street',
    'Fort York Boulevard': 'Bathurst Street | s40 | Spadina Avenue',
    'Bremner Boulevard': 'Spadina Avenue | s34 | Lower Simcoe Street',
}
STYLES = (
    '',
    'c1',
    'c3',
    'c15',
    'b7',
    'g13',
    'g24',
    'gE',
    'gM',
    's1',
    's3',
    's8',
    's9',
    's10',
    's34',
    's40',
    's49',
    's66',
    'QQ',
    'YV',
)  # the band's vertices carry the index in their wheel byte

# finished albedo of the dry, driven asphalt, as street: value or cross street | value | cross street ...
TONES = {
    'Wellington Street West': '.10',
    'Wellington Street East': '.10',
    'Bay Street': 'Queens Quay | .12 | Queen Street | .143 | Bloor Street',
    'Yonge Street': '.13',
    'University Avenue': 'Front Street | .135 | Queen Street | .15 | College Street',
    'King Street West': 'Dufferin Street | .16 | University Avenue | .135 | Yonge Street',
    'King Street East': 'Yonge Street | .14 | Church Street | .178 | Sumach Street',
    'Front Street West': '.135',
    'Front Street East': '.175',
    'College Street': '.142',
    'Dufferin Street': '.142',
    'Spadina Avenue': '.143',
    'Jarvis Street': '.15',
    'Bathurst Street': '.15',
    'Adelaide Street West': '.15',
    'Queen Street West': '.158',
    'Queen Street East': '.165',
    'Dundas Street West': '.16',
    'Dundas Street East': '.16',
    'Church Street': '.163',
    'Sherbourne Street': '.17',
    'Queens Quay West': '.17',
    'Queens Quay East': '.17',
    'Kensington Avenue': '.17',
    'Carlton Street': '.18',
    'Bloor Street West': '.165',
    'Bloor Street East': '.185',
    'Strachan Avenue': '.20',
    'Adelaide Street East': '.21',
    'Mill Street': '.21',
    'Richmond Street West': '.155',
    'Richmond Street East': '.235',
    'Gardiner Expressway': '.14',
    'Don Valley Parkway': '.145',
    'Palmerston Boulevard': '.10',
    'Harbord Street': '.105',
    'Lake Shore Boulevard West': '.13',
    'Lake Shore Boulevard East': '.15',
    'Harbour Street': '.13',
}


def sections(E, table, xz=lambda e: e.p[:, :2]):
    """-> [(edges of a street between two cross streets, entry of the table)]. A plain value without cross streets holds for the whole street."""
    by = {}
    for e in E:
        if e.name and e.cls <= C_LOCAL and e.cls != C_RAMP:
            by.setdefault(e.name, []).append(e)
    pick = lambda s: [e for k, v in by.items() if k == s or k in (s + ' West', s + ' East', 'Lower ' + s) for e in v]
    lines = lambda es: shapely.MultiLineString([xz(e) for e in es])
    for street, text in table.items():
        es = pick(street)
        if not es:
            continue
        if '|' not in text:
            yield es, text
            continue
        P = np.concatenate([xz(e) for e in es])
        ax = 0 if np.ptp(P[:, 0]) > np.ptp(P[:, 1]) else 1
        line = lines(es)
        for run in text.split(';'):
            q = [x.strip() for x in run.split('|')]
            at = []
            for x in q[::2]:
                c = pick(x)
                a = shapely.get_coordinates(shapely.shortest_line(line, lines(c))) if c else None
                at.append(a[0][ax] if c and np.hypot(*(a[1] - a[0])) < 80 else None)
            for a, w, b in zip(at, q[1::2], at[1:]):
                if a is None or b is None:
                    continue
                lo, hi = sorted((a, b))
                yield [e for e in es if ((xz(e)[:, ax] > lo - 2) & (xz(e)[:, ax] < hi + 2)).mean() > 0.6], w


def by_edge(E, table):
    """{edge id: entry} for the edges of a finished network."""
    return {e.id: v for es, v in sections(E, table, lambda e: e.xz) for e in es}


CLEAR = 1.45  # from the middle of a streetcar track to a curb: half of 2.54 m and a hand


def tracks(e, lo, hi, tree, lines):
    """Offsets (right of the centreline is positive) of the streetcar tracks between lo and hi, at seven places along the edge."""
    q = shapely.get_coordinates(
        shapely.line_interpolate_point(shapely.LineString(e.p), np.linspace(0.15, 0.85, 7), normalized=True)
    )
    d = np.roll(q, -1, 0) - q
    d[-1] = d[-2]
    d /= np.hypot(*d.T)[:, None]
    n = np.c_[-d[:, 1], d[:, 0]]
    cut = shapely.linestrings(np.stack([q + n * lo, q + n * hi], 1))
    x = [[] for _ in q]
    for i, j in zip(*tree.query(cut, predicate='intersects')):
        x[i] += list((shapely.get_coordinates(shapely.intersection(cut[i], lines[j])) - q[i]) @ n[i])
    return x


def middle(*a):
    """Offset of the middle between the two streetcar tracks, or None."""
    x = [np.mean(v) for v in tracks(*a) if len(v) == 2 and 2.5 < abs(v[0] - v[1]) < 4.2]
    return float(np.median(x)) if len(x) > 2 else None


def apply(E, rails):
    """Set e.L and e.R (centreline to curb) of every listed street. The curbs lie symmetric to the streetcar tracks; without tracks the centreline keeps the offset that the poles gave it, as far as they agree with the width."""
    rails = np.array(
        [shapely.LineString(q) for _, t, q, _ in rails if t.get('railway') == 'tram' and not t.get('tunnel')],
        dtype=object,
    )
    tree = shapely.STRtree(rails)
    done = set()
    size = lambda es: sum(np.hypot(*np.diff(e.p, axis=0).T).sum() for e in es)  # the edges have no length yet

    def put(e, W, sh):
        e.L, e.R, e.measured = W / 2 - sh, W / 2 + sh, 2
        done.add(id(e))

    for es, w in sections(E, WIDTHS):
        w, _, whole = w.partition('/')
        w, whole = float(w), float(whole or 0)
        two = size(e for e in es if not e.oneway or e.pair is not None) * 2 > size(es)
        for e in es:
            r, l = e.R - w / 2, w / 2 - e.L
            sh = 0.0 if not e.measured else (r + l) / 2 if abs(e.L + e.R - w) < 1 else min(r, l, key=abs)
            sh = sh if abs(sh) < 1.0 else 0.0
            if e.pair is not None:  # one half of a divided street: its own width, or its share of the whole
                d = shapely.distance(shapely.Point(e.p[len(e.p) // 2]), shapely.LineString(e.pair.p))
                m = middle(e, -whole / 2 - 3, 2.4 - w / 2, tree, rails) if whole else None
                if whole > 1.5 * w:
                    put(e, w, float(np.clip((whole - w) / 2 + m if m is not None else (whole - w - d) / 2, -2.4, 2.4)))
                else:
                    put(e, float(np.clip((whole or w) - d, 0.95 * (e.L + e.R), 1.3 * (e.L + e.R))), sh)
            elif not (e.oneway and (whole or two)):
                m = middle(e, -w / 2, w / 2, tree, rails)
                put(e, w, sh if m is None else m)  # else a slip lane or a contraflow leg beside the street
    for e in E:  # every other street with two tracks is centred on them as well
        if id(e) in done or e.cls > C_LOCAL or e.oneway or e.cls == C_RAMP:
            continue
        w = e.L + e.R
        m = middle(e, -w / 2, w / 2, tree, rails)
        if m is not None and abs(m) < 1.6:
            put(e, w, m)
    # where a track runs just outside the road the curb keeps clear of its cars. The road gets narrower as far as its
    # lanes allow, then it moves
    for e in E:
        if id(e) in done or e.cls > C_LOCAL or e.cls <= C_RAMP:
            continue
        for s in (1, -1):
            hw = e.R if s > 0 else e.L
            d = [
                min(v)
                for v in (
                    [x * s - hw for x in q if -0.6 < x * s - hw < CLEAR]
                    for q in tracks(e, -e.L - 3, e.R + 3, tree, rails)
                )
                if v
            ]
            if len(d) < 4:
                continue
            n = max((int(t['lanes']) for _, _, t, _ in e.sec if str(t.get('lanes')).isdigit()), default=2)
            k = CLEAR - float(np.median(d))
            cut = min(k, max(e.L + e.R - 3.0 * n - 0.2, 0.0))
            if s > 0:
                e.R -= k
                e.L += k - cut
            else:
                e.L -= k
                e.R += k - cut


def carve(S, hw, x0, x1, oneway):
    """Strips of a section where a streetcar platform stands between x0 and x1 -> strips, side of the platform on which the traffic passes. The lanes there move together, parked cars go first."""
    T = [list(w) for w in S if w[0] == 'T']
    mid = (T[0][3] + T[-1][4]) / 2 if T else 0.0
    s = 1 if ((x0 + x1) / 2 > mid) == bool(T) else -1
    lo, hi = (x1, hw) if s > 0 else (-hw, x0)
    beside = [w for w in S if w[0] != 'T' and (not T or ((w[3] + w[4]) / 2 - mid) * s > 0)]
    rest = [w for w in S if w[0] != 'T' and w not in beside]
    least = {'D': 2.75, 'P': 1.9, 'B': 1.4, 'b': 0.3, 'S': 0.2}
    g = [list(w) for w in beside if hi - lo > 1 and not (T and w[0] == 'P')]
    while g and sum(least[w[0]] for w in g) > hi - lo + 0.05:
        g.pop(min(range(len(g)), key=lambda i: ('PbDBS'.index(g[i][0]), i * s)))
    if g:
        k = (hi - lo) / sum(w[4] - w[3] for w in g)
        at = lo
    for w in g:
        b = at + (w[4] - w[3]) * k
        w[3], w[4] = round(at, 3), round(b, 3)
        at = b
    p = [
        [
            'S',
            1 if oneway or x0 + x1 > 0 else -1,
            '',
            round(max(x0, -hw) if s > 0 or g else -hw, 3),
            round(min(x1, hw) if s < 0 or g else hw, 3),
        ]
    ]
    if T:
        T[-1 if s > 0 else 0][4 if s > 0 else 3] = p[0][3 if s > 0 else 4]
    return (rest + T + p + g if s > 0 else g + p + T + rest), s


def stages(ease=10.0, reach=1.33):
    """Raised streetcar platforms that stand in the road, from their outlines in OSM: the decks in the curb lane of King Street, the islands of Bathurst and College Street, the ones at the reserve of Spadina Avenue.
    net.json gets them as platforms = [[edge, from, to, x0, x1, side where cars pass], ...]. In the lane layout they are a strip S with a direction, `ease` metres longer at both ends so that lanes can swing around them. reach: from the middle of a track to the platform."""
    from net import Net, Warp, at, right, tangents

    n = Net.load()
    J = n.meta
    if 'platforms' in J:
        return
    warp = Warp.load()
    E = [e for e in n.edges if e.cls <= C_LOCAL and not e.deck]
    line = np.array([shapely.LineString(e.xz) for e in E], dtype=object)
    T = shapely.STRtree(line)
    rail = np.array([shapely.LineString(n.tram(i)[:, [0, 2]]) for i in range(len(n.trk_ptr) - 1)], dtype=object)
    R = shapely.STRtree(rail)
    J['platforms'] = []
    for q in tram_platforms():
        q = warp(q[:-1])
        found = []
        for i in T.query(shapely.Point(q.mean(0)), predicate='dwithin', distance=12.0):
            e = E[i]
            F = np.c_[e.xz, right(tangents(e.xz))]
            u = shapely.line_locate_point(line[i], shapely.points(q))
            m = at(F, u)
            x = ((q - m[:, :2]) * m[:, 2:]).sum(1)
            if np.ptp(u) > 18 and np.ptp(x) < 4.6:
                found.append(
                    (
                        not any(w[0] == 'T' for s in e.sections for w in s['strips']),
                        abs(x.mean()),
                        i,
                        F,
                        u.min(),
                        u.max(),
                        x.min(),
                        x.max(),
                    )
                )
        for turn, (_, _, i, F, u0, u1, x0, x1) in enumerate(
            sorted(found, key=lambda f: f[:3])
        ):  # the first street gets the platform, another one that it reaches into only makes room
            e = E[i]
            hw = e.width / 2
            xm = (x0 + x1) / 2
            for u in u0 + (u1 - u0) * np.array([0.1, 0.5, 0.9]):
                m = at(F, [u])[0]
                cut = shapely.LineString([m[:2] + m[2:] * (x0 - 2.6), m[:2] + m[2:] * (x1 + 2.6)])
                for j in R.query(cut, predicate='intersects'):
                    for p in shapely.get_coordinates(shapely.intersection(cut, rail[j])):
                        v = float((p - m[:2]) @ m[2:])
                        x0, x1 = (max(x0, v + reach), x1) if v < xm else (x0, min(x1, v - reach))
            if x1 - x0 < 1.4:
                break
            if min(x1, hw) - max(x0, -hw) < 0.25:
                if not turn:
                    J['platforms'].append([e.id, *(round(float(v), 2) for v in (u0, u1, x0, x1)), 1 if xm < 0 else -1])
                continue
            if x0 < 1.5 - hw:
                x0 = min(x0, -hw)
            if x1 > hw - 1.5:
                x1 = max(x1, hw)
            a, b = u0 - ease, u1 + ease
            a, b = 0.0 if a < 6 else a, e.length if b > e.length - 6 else b
            out = []
            for s in e.sections:
                for p, r in (
                    (s['s0'], min(s['s1'], a)),
                    (max(s['s0'], a), min(s['s1'], b)),
                    (max(s['s0'], b), s['s1']),
                ):
                    if r - p < 0.01:
                        continue
                    w = s['strips']
                    if p >= a - 0.01 and r <= b + 0.01:
                        w, side = carve(w, hw, x0, x1, e.oneway)
                    out.append(
                        {
                            **s,
                            's0': round(p, 2),
                            's1': round(r, 2),
                            'strips': [[*q[:1], 0, *q[2:]] if turn and q[0] == 'S' else q for q in w],
                        }
                    )
            e.sections = J['edges'][e.id]['sections'] = out
            if not turn:
                J['platforms'].append([e.id, *(round(float(v), 2) for v in (u0, u1, x0, x1)), side])
    json.dump(J, open(f'{STAGE}/net.json', 'w'), separators=(',', ':'))
    print(len(J['platforms']), 'streetcar platforms')


def tram_platforms():
    """Outlines [k,2] of the platforms at street level."""
    return [
        q
        for _, t, q, _ in ways('rail')
        if t.get('railway') == 'platform'
        and t.get('tram') == 'yes'
        and t.get('layer', '0') == '0'
        and t.get('location') != 'underground'
        and len(q) > 4
        and np.hypot(*(q[0] - q[-1])) < 0.1
    ]


def report():
    """Target against result per section, tolerance 0.3 m."""
    from net import Net

    n = Net.load()
    bad = total = 0
    print(f'{"street":26}{"target":>8}{"result":>8}{"min":>7}{"max":>7}   km')
    for es, w in sections(n.edges, WIDTHS, lambda e: e.xz):
        w, _, whole = w.partition('/')
        es = [
            e for e in es if e.pair < 0 and not e.oneway or e.pair >= 0 and whole and float(whole) > 1.5 * float(w)
        ] or [e for e in es if e.pair < 0]
        if not es:
            continue
        W, L = np.array([e.width for e in es]), np.array([e.length for e in es])
        o = np.argsort(W)
        m = W[o][np.searchsorted(np.cumsum(L[o]), L.sum() / 2)]
        off = abs(m - float(w)) > 0.3
        bad += off
        total += 1
        print(f'{es[0].name:26}{w:>8}{m:8.1f}{W.min():7.1f}{W.max():7.1f}{L.sum() / 1000:5.1f}', '<' if off else '')
    print(f'{total - bad} of {total} sections within 0.3 m')


if __name__ == '__main__':
    report()
