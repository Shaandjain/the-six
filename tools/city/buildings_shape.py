"""Unit -> solids. Works in the street frame of the lot: s runs right along the front (seen from the street), d runs into the lot, y is up from the pavement.
The outline, the bays that stick out of it, the rear wings and the height of the ridge come from the City; the eave, the kind of roof and the small parts follow the house type.
make(u) -> (facets in the street frame, info: eave, plinth, gf, fh, levels, flags, anchors for the kit)"""

import numpy as np, shapely
from shapely.geometry import Polygon, LineString, box
from buildings_lib import CLS, FLAG, polys, turn
from buildings_mesh import Facet, flat, split_planes, BODY, PARAPET, PLANT, ORNAMENT
from buildings_wings import gables, wings

MIT = dict(join_style='mitre', mitre_limit=2.0)
SHINGLE, SLATE, METAL, COPPER, GLASS, GRAVEL, MEMBRANE, GREEN = (
    1,
    2,
    3,
    4,
    5,
    6,
    7,
    8,
)  # roof covering, stored where walls keep the storefront class
ANCHOR = dict(gable=1, bay=2, porch=3, chimney=4, dormer=5, door=6, cornice=7, balconies=8)
tan = lambda deg: np.tan(np.radians(deg))


def rectify(parts, tol=0.13):
    """Outlines whose long sides run along s or d get exactly straight sides; sides that nearly line up (within tol) share one line. Jogs below 13 cm disappear."""
    R = [[np.array(r.coords)[:-1] for r in (p.exterior, *p.interiors)] for p, _ in parts]
    val = ([], [])
    lab = []
    for rs in R:
        for q in rs:
            d = np.abs(np.roll(q, -1, 0) - q)
            L = np.hypot(*d.T)
            m = (q + np.roll(q, -1, 0)) / 2
            lab.append([d[:, k] <= np.minimum(0.16, 0.05 * L + 0.02) for k in (0, 1)])
            for k in (0, 1):
                val[k].extend(zip(m[lab[-1][k], k], L[lab[-1][k]]))
    line = []
    for v in val:
        v = np.array(sorted(v)).reshape(-1, 2)
        out = []
        i = 0
        while i < len(v):
            j = i + 1
            while j < len(v) and v[j, 0] - v[j - 1, 0] < tol * 0.6 and v[j, 0] - v[i, 0] < tol:
                j += 1
            out.append(round(float(np.average(v[i:j, 0], weights=v[i:j, 1] + 1e-6)), 2))
            i = j
        line.append(np.array(out or [1e9]))
    near = lambda x, l: l[np.abs(l - x[:, None]).argmin(1)]
    out = []
    it = iter(lab)
    for (p, h), rs in zip(parts, R):
        new = []
        for q in rs:
            on = next(it)
            q = q.copy()
            for k in (0, 1):
                m = on[k] | np.roll(on[k], 1)
                x = q[:, k].copy()
                e = np.where(on[k], (x + np.roll(x, -1)) / 2, (x + np.roll(x, 1)) / 2)
                q[m, k] = near(e[m], line[k])
                q[~m, k] = np.round(x[~m], 2)
            new.append(q)
        g = shapely.make_valid(Polygon(new[0], new[1:]))
        out += [(g_, h) for g_ in polys(g, 0.5)] or [(p, h)]
    return out


class Site:
    def __init__(s, u):
        n = u['front']
        s.u, s.o, s.F, s.A, s.E, s.flags, s.M = u, u['c'], [], [], [], 0, np.array([[n[1], -n[0]], -n])
        s.parts = u.get('shape') or rectify([(q, h) for p, h in u['parts'] for q in polys(turn(p, s.M, s.o))])

    def add(s, poly, y0, plane, tag=BODY, roof=0):
        for p in polys(poly, 0.02):
            s.F.append(Facet(p, y0, flat(plane) if np.isscalar(plane) else tuple(plane), tag, roof))

    def roof(s, poly, y0, planes, tag=ORNAMENT, mat=SHINGLE):
        for p in polys(poly, 0.02):
            for f, pl in split_planes(p, planes, y0 if np.isscalar(y0) else None):
                s.F.append(Facet(f, y0, pl, tag, mat))

    def eaves(s, strip, planes, t=0.16, mat=SHINGLE):
        """Roof edge that hangs over the wall: a board of thickness t under the given planes. The last one asked for wins where two overlap."""
        s.E.insert(0, (strip, planes, t, mat))

    def anchor(s, kind, p0, p1, a=0.0, b=0.0):
        s.A.append((ANCHOR[kind], *p0, *p1, a, b))

    def finish(s, **info):
        """Into the frame of the kernel: x = s, z = -d (the street lies towards +z), so world = centre + x*right + z*front."""
        full = shapely.union_all(
            [f.poly for f in s.F if f.tag == BODY and np.isscalar(f.y0) and f.y0 == 0], grid_size=0.01
        )
        for strip, planes, t, mat in s.E:
            for p in polys(strip.difference(full, grid_size=0.01), 0.02):
                for f, pl in split_planes(p, planes):
                    s.F.append(Facet(f, (pl[0], pl[1], pl[2] - t), pl, ORNAMENT, mat))
            full = full.union(strip, grid_size=0.01)
        T = lambda pl: (pl[0], -pl[1], pl[2])
        F = [
            Facet(
                shapely.transform(f.poly, lambda q: q * [1, -1]),
                f.y0 if np.isscalar(f.y0) else T(f.y0),
                T(f.plane),
                f.tag,
                f.roof,
            )
            for f in s.F
        ]
        info.update(flags=s.flags, anchors=s.A)
        return F, info


def sections(p):
    """Widths of a polygon in bands of depth: [(d0, d1, s0, s1, total width)]"""
    d = np.unique(np.round(shapely.get_coordinates(p)[:, 1], 2))
    d = d[np.r_[True, np.diff(d) > 0.15]]
    m = (d[:-1] + d[1:]) / 2
    g = shapely.intersection(shapely.linestrings([[(-500, y), (500, y)] for y in m]), p)
    b = shapely.bounds(g)
    w = shapely.length(g)
    return [(a, e, x0, x1, l) for a, e, (x0, _, x1, _), l in zip(d[:-1], d[1:], b, w) if l > 0.05]


def band(p, d0, d1):
    return shapely.union_all(polys(p.intersection(box(-500, d0, 500, d1)), 0.05) or [Polygon()])


def body(p, ratio=0.72, reach=2.7):
    """Front line, back line and width of the main block; what is in front of it is a bay or a porch, what is behind it a wing."""
    S = sections(p)
    W = max([w for a, b, *_, w in S if b - a > 1.0] or [w for *_, w in S])
    i = 0
    while i < len(S) - 1 and S[i][4] < ratio * W and S[i][1] - S[0][0] < reach:
        i += 1
    j = i
    while j + 1 < len(S) and (S[j + 1][4] > ratio * W or S[j + 1][1] - S[j + 1][0] < 0.8):
        j += 1
    return S[i][0], S[j][1], W


def front_wall(p, d, tol=0.35):
    """s-range of the wall that stands on the front line d."""
    b = p.intersection(box(-500, d - 0.02, 500, d + tol))
    return b.bounds[0], b.bounds[2]


def rnd(u, k):
    """Repeatable random number per building and purpose."""
    return float(np.modf(np.sin((u['seed'] % 100003) * 12.9898 + k * 78.233) * 43758.5453)[0] % 1)


def row(u, k):
    """The same for houses that were built together."""
    return float(np.modf(np.sin(((u['grp'] + 7) * 131 % 100003) * 12.9898 + k * 37.719) * 24634.6345)[0] % 1)


def chimney(S, s, d, base, top, w=0.5, l=0.95):
    S.add(box(s - w / 2, d - l / 2, s + w / 2, d + l / 2), base, top, ORNAMENT)
    S.anchor('chimney', (s - w / 2, d - l / 2, base), (s + w / 2, d + l / 2, top))
    S.flags |= FLAG['chimney_modelled']


def rear(S, poly, top, plinth, lean=None):
    """Kitchen wing: low roof that falls away from the house."""
    for p in polys(poly, 1.5):
        s0, d0, s1, d1 = p.bounds
        D = max(d1 - d0, 0.5)
        k = min(0.18, (top - 2.4) / D * 0.5) if lean is None else lean
        S.roof(p, 0.0, [(0, -k, top + k * d0)], BODY, MEMBRANE if k < 0.1 else SHINGLE)


def bay(S, s0, s1, d0, d1, eave, cant, y0=0.0):
    """Bay window: canted or square block between the bay front d0 and the house front d1."""
    w = s1 - s0
    c = min(d1 - d0, 0.3 * w) * cant
    p = Polygon([(s0, d1 + 0.02), (s0, d0 + c), (s0 + c, d0), (s1 - c, d0), (s1, d0 + c), (s1, d1 + 0.02)])
    S.add(p, y0, eave)
    S.anchor('bay', (s0, d0, y0), (s1, d1, eave), c)
    S.flags |= FLAG['front_bay']
    return p


def gable_front(S, dom, s0, s1, d0, eave, apex, back, over=0.28, mat=SHINGLE, tag=ORNAMENT):
    """Gabled roof over the strip s0..s1 with its triangle on the line d0, running back to depth `back`."""
    m, h = (s0 + s1) / 2, (s1 - s0) / 2
    k = (apex - eave) / h
    pl = [(k, 0, apex - k * m), (-k, 0, apex + k * m)]
    S.roof(dom.intersection(box(s0, d0, s1, back)), eave, pl, tag, mat)
    if over:
        S.eaves(box(s0, d0 - over, s1, d0), pl)
    S.anchor('gable', (s0, d0, eave), (s1, d0, apex), over)
    S.flags |= FLAG['front_gable'] | FLAG['pitched_roof']


def side_gable(S, dom, d0, d1, eave, ridge, hip=(0, 0), over=0.3, mat=SHINGLE):
    """Ridge parallel to the street. hip = (left, right): slope of a hipped end, 0 = gable or party wall. -> depth of the ridge, plane towards the street"""
    s0, _, s1, _ = dom.bounds
    m = (d0 + d1) / 2
    k = (ridge - eave) / max(m - d0, 0.5)
    pl = [(0, k, ridge - k * m), (0, -k, ridge + k * m)]
    if hip[0]:
        pl.append((hip[0], 0, eave - hip[0] * s0))
    if hip[1]:
        pl.append((-hip[1], 0, eave + hip[1] * s1))
    S.roof(dom, eave, pl, ORNAMENT, mat)
    a, b = front_wall(dom, d0)
    S.eaves(box(a - over * bool(hip[0]), d0 - over, b + over * bool(hip[1]), d0), pl[:1] + pl[2:])
    for h, x, w in ((hip[0], a, -over), (hip[1], b, over)):
        if h:
            S.eaves(box(min(x, x + w), d0, max(x, x + w), d1), pl)
    S.flags |= FLAG['pitched_roof']
    return m, pl[0]


def deep_roof(S, dom, d0, d1, eave, ridge, L, R, hip, over=0.3, mat=SHINGLE):
    """Ridge running into the lot: over the middle of a house, over the party wall of a pair. hip = hipped towards the street, otherwise a gable stands there."""
    s0, _, s1, _ = dom.bounds
    c = s0 if L else s1 if R else (s0 + s1) / 2
    k = (ridge - eave) / max(c - s0, s1 - c, 0.5)
    a, b = front_wall(dom, d0)
    pl = [(k, 0, ridge - k * c), (-k, 0, ridge + k * c), (0, -k, eave + k * d1)] + [(0, k, eave - k * d0)] * bool(hip)
    S.roof(dom, eave, pl, ORNAMENT, mat)
    if hip:
        S.eaves(box(a - over * (not L), d0 - over, b + over * (not R), d0), pl)
    else:
        S.eaves(box(a, d0 - over, b, d0), pl[:2])
        S.anchor(
            'gable', (s0 if not R else s0 - (s1 - s0), d0, eave), (s1 if not L else s1 + (s1 - s0), d0, ridge), over
        )
        S.flags |= FLAG['front_gable']
    for free, x, w in ((not L, a, -over), (not R, b, over)):
        if free:
            S.eaves(box(min(x, x + w), d0, max(x, x + w), d1), pl)
    S.flags |= FLAG['pitched_roof']
    return c, pl[-1]


def dormer(S, dom, s, d0, plane, w, h, sill, hipped=False, mat=SHINGLE):
    """Dormer whose front stands at depth d0 on the roof plane; sill = height of its front foot above the plane is found from the plane itself."""
    k, c = plane[1], plane[2]
    y0 = k * d0 + c
    top = y0 + h
    rise = w / 2 * (0.85 if not hipped else 0.7)
    back = d0 + (h + rise) / max(k, 0.2) + 0.1
    b = box(s - w / 2, d0, s + w / 2, back).intersection(dom)
    if b.is_empty:
        return
    q = 2 * rise / w
    pl = [(q, 0, top + rise - q * s), (-q, 0, top + rise + q * s)] + ([(0, q, top - q * d0)] if hipped else [])
    S.add(b, y0 - 0.3, top, ORNAMENT, mat)
    S.roof(b, top, pl, ORNAMENT, mat)
    S.anchor('dormer', (s - w / 2, d0, y0), (s + w / 2, d0, top), rise)
    S.flags |= FLAG['dormer_modelled']


SHARE = dict(
    bay_gable=0.71, annex_house=0.69, cottage=0.6, foursquare=0.72, mansard_row=0.68, townhouse=0.74
)  # eave / ridge where nothing is measured


def measured(u, H, cls):
    """Ridge, eave, whether the ridge runs into the lot and whether the street end is hipped. The height in the outlines is that of the ridge (median ratio to the massing 1.05), on flat roofs that of the roof."""
    r = u.get('roof')
    k = SHARE[cls]
    if r and r['flat'] < 0.6 and r['cover'] > 0.5:
        top = min(r['top'] if 0.84 * H < r['top'] < 1.28 * H else H, 14.8)
        return (
            top,
            float(np.clip(r['eave'] / r['top'], k - 0.1, k + 0.1)) * top,
            r['across'] > 1.15 * r['side'],
            r['front'] > 0.035,
        )
    return H, k * H, False, True


def floors(cls, eave, lo, hi):
    """Whole storeys between plinth and eave: the eave moves up to 40 cm towards the usual heights, the rest is stretched."""
    pl, gf, fh = dict(
        bay_gable=(0.85, 3.4, 3.1),
        annex_house=(0.95, 3.6, 3.3),
        cottage=(0.4, 3.1, 2.7),
        foursquare=(0.8, 3.15, 2.9),
        mansard_row=(0.8, 3.5, 3.2),
        townhouse=(0.6, 3.0, 2.9),
    )[cls]
    n = min(max(int(round((eave - pl - gf) / fh)) + 1, lo), hi)
    w = pl + gf + fh * (n - 1)
    e = float(np.clip(w, eave - 0.4, eave + 0.4))
    f = (e - pl) / (w - pl)
    return n, e, pl, gf * f, fh * f


def shopfront(S, poly, h):
    """One-storey shop that fills the old front yard."""
    for p in polys(poly, 1.0):
        S.add(p, 0.0, h, BODY, MEMBRANE)
        parapet(S, p, h, 0.45)


# ---- houses
def house(u, cls):
    S = Site(u)
    parts = [p for p in S.parts if p[1] > 1.5] or S.parts
    H = max(h for p, h in parts if p.area > 0.25 * parts[0][0].area or p.area > 18)
    main = shapely.union_all([p for p, h in parts if h > 0.82 * H], grid_size=0.01)
    low = [(p, h) for p, h in parts if h <= 0.82 * H]
    main = max(polys(main), key=lambda p: p.area)
    df, db, W = body(main)
    L, R = bool(u['attached'] & 1), bool(u['attached'] & 2)
    r = lambda k: rnd(u, k)
    q = lambda k: row(u, k)
    flip = (u['unit'] % 2 == 1 and (u['count'] < 3 or q(32) < 0.4)) ^ (q(1) < 0.5)
    # shops of Kensington, College or Baldwin fill the front yard of an older house: a flat roof up to the pavement,
    # the house behind and above it
    ahead = [i for i, (p, h) in enumerate(low) if p.area > 8 and p.bounds[1] < df - 1.5 and p.bounds[3] < df + 2.5]
    stores = [(low[i][0], min(max(low[i][1], 3.6), 4.7)) for i in ahead]
    low = [x for i, x in enumerate(low) if i not in ahead]
    F = band(main, -500, df)
    if u['main'] and not stores and u['setback'] < 12.5 and db - df > 11.0:
        cut = df + 3.2 + 1.8 * q(19)
        stores = [(band(main, -500, cut), 4.05 + 0.5 * r(18))]
        df, F = cut, Polygon()
    up = max((h for _, h in stores), default=0.0)
    yard = u['setback'] > 6.0 and not stores
    dm = min(db, df + max(7.5, min(12.5, 1.9 * W + 2))) if db - df > 14.5 else db
    M = band(main, df, dm)
    back = [p for p in polys(band(main, dm, 500), 1.0)]
    w0, w1 = front_wall(main, df)
    bays = [b for b in polys(F, 0.4)]
    # no roof steeper than people build: on a house that is much narrower than deep the ridge runs into the lot, and
    # the eave goes up until the slope is right
    ridge, eave, deep, hipped = measured(u, H, cls)
    hips = cls in ('annex_house', 'foursquare')
    across = (w1 - w0) * (1.0 if L or R else 0.5)
    deep = deep or hips and not L and not R and dm - df > 1.25 * (w1 - w0)
    eave = max(
        eave,
        ridge
        - (1.0 if cls == 'foursquare' else 1.2)
        * (
            across
            if deep and not (L and R)
            else min(across, (dm - df) / 2)
            if hips and not (L and R)
            else (dm - df) / 2
        ),
    )
    n, eave, pl, gf, fh = floors(cls, eave, 1, 2 if cls == 'cottage' else 3)
    info = dict(eave=eave, plinth=pl, gf=gf, fh=fh, levels=n + (1 if cls == 'mansard_row' else 0), store=up > 0)
    ridge = max(ridge, eave + 1.2)
    tail = eave - (0.35 if r(2) < 0.5 else 1.1) if n > 1 else max(2.7, eave - 0.4)
    if M.is_empty or M.area < 9 or W < 2.4:
        return block(u, cls, H)
    M = max(polys(M), key=lambda p: p.area)
    S.add(M, 0.0, eave)
    for p, h in stores:
        shopfront(S, p, h)
    for p in back:
        rear(S, p, tail, pl)
    for p, h in low:
        rear(S, p.difference(main), min(h, tail) if h > 2.2 else 2.6, pl)

    def pick_bay():
        """(s0, s1, d0) of the bay: from the outline, else where the type wants one and the yard has room."""
        g = [b.bounds for b in bays if 1.4 < b.bounds[2] - b.bounds[0] and df - b.bounds[1] > 0.25]
        if g:
            a = max(g, key=lambda x: x[2] - x[0])
            return w0 if abs(a[0] - w0) < 0.15 else a[0], w1 if abs(a[2] - w1) < 0.15 else a[2], a[1]
        w = min(3.3, max(2.2, 0.56 * (w1 - w0)))
        x = w0 + 0.22 if flip else w1 - 0.22 - w
        return x, x + w, df - (0.75 if yard or up else 0.0)

    def peak(s0, s1, deg, least=40.0):
        return max(min(ridge - 0.15, eave + (s1 - s0) / 2 * tan(deg)), eave + (s1 - s0) / 2 * tan(least))

    def main_roof(over, hip_front=True, side_hips=False, mat=SHINGLE):
        """-> depth at which a street gable disappears in it, plane of the slope towards the street"""
        if deep and not (L and R):
            _, f = deep_roof(S, M, df, dm, eave, ridge, L, R, hip_front, over, mat)
            return dm, f
        k = (ridge - eave) / max(min((w1 - w0) / (1 if L or R else 2), (dm - df) / 2), 1.0)
        return side_gable(
            S, M, df, dm, eave, ridge, (0 if L or not side_hips else k, 0 if R or not side_hips else k), over, mat
        )

    if cls == 'bay_gable':
        s0, s1, d0 = pick_bay()
        m, _ = main_roof(0.3)
        S.flags |= FLAG['porch'] if yard else 0
        if df - d0 > 0.25:
            b = bay(S, s0, s1, d0, df, eave, 1.0 if q(4) < 0.72 and df - d0 < 1.6 else 0.0, up)
            u_ = box(s0, d0, s1, df).difference(b)
            if u_.area > 0.1:
                S.add(u_, eave - 0.22, eave, ORNAMENT)  # gable end over the canted corners
        gable_front(
            S, shapely.union_all([M, box(s0, d0, s1, df + 0.01)]), s0, s1, d0, eave, peak(s0, s1, 55 + 8 * q(31)), m
        )
        door = (w0 + s0) / 2 if s0 - w0 > w1 - s1 else (s1 + w1) / 2
    elif cls == 'annex_house':
        s0, s1, d0 = pick_bay()
        mat = SLATE if q(5) < 0.3 else SHINGLE
        m, _ = main_roof(0.45, True, True, mat)
        w = max(s1 - s0, 0.46 * (w1 - w0))
        s1, s0 = (s0 + w, s0) if s0 - w0 < w1 - s1 else (s1, s1 - w)
        s0, s1 = max(s0, w0), min(s1, w1)
        if df - d0 > 0.25:
            bay(S, s0, s1, d0, df, eave, 1.0 if df - d0 < 1.5 and s1 - s0 < 3.6 and q(4) < 0.5 else 0.0, up)
            S.add(box(s0, d0, s1, df), eave - 0.22, eave, ORNAMENT)
        gable_front(
            S, shapely.union_all([M, box(s0, d0, s1, df + 0.01)]), s0, s1, d0, eave, peak(s0, s1, 52), m, mat=mat
        )
        door = (w0 + s0) / 2 if s0 - w0 > w1 - s1 else (s1 + w1) / 2
        side = 1 if s0 - w0 <= w1 - s1 else -1
        if (
            W > 7.2 and r(6) < 0.22 and not up and not (R if side > 0 else L)
        ):  # corner turret on the free side, eight sides, steep cone
            R_ = 1.55
            c = (w1 - 0.75, df + 0.55) if side > 0 else (w0 + 0.75, df + 0.55)
            a = np.radians(np.arange(8) * 45 + 22.5)
            t = Polygon(np.c_[c[0] + R_ * np.cos(a), c[1] + R_ * np.sin(a)])
            y = eave + 0.5
            S.add(t, 0.0, y)
            z = (ridge + 0.9 - y) / (R_ * np.cos(np.radians(22.5)))
            S.roof(
                t,
                y,
                [
                    (-z * np.cos(b), -z * np.sin(b), ridge + 0.9 + z * (np.cos(b) * c[0] + np.sin(b) * c[1]))
                    for b in np.radians(np.arange(8) * 45)
                ],
                ORNAMENT,
                mat,
            )
        S.flags |= FLAG['porch'] if yard else 0
    elif cls == 'foursquare':
        style = q(7)
        deep = deep or not u.get('roof') and dm - df > 1.1 * (w1 - w0)
        c = (w0 + w1) / 2 + 0.1 * (w1 - w0) * (R - L)
        if style < 0.22 and w1 - w0 < 8.5 and not L and not R or deep and not hipped:
            deep = True
            main_roof(0.45, False)  # gable to the street
        else:
            _, f = main_roof(0.6, True, True)
            w = min(2.6, 0.42 * (w1 - w0))
            if ridge - eave > 1.7 and M.contains(shapely.Point(c, df + 1.2)):
                dormer(S, M, c, df + 0.75, f, w, min(1.25, (ridge - eave) * 0.42), 0, style < 0.7)
        for b in bays:
            x0, y0, x1, y1 = b.bounds
            if x1 - x0 > 0.8 and y1 - y0 > 0.25:
                if x1 - x0 < 0.62 * (w1 - w0):
                    bay(
                        S,
                        x0,
                        x1,
                        y0,
                        df,
                        pl + gf if n > 1 and q(8) < 0.5 else eave - 0.3,
                        0.9 if y1 - y0 < 1.1 else 0.0,
                    )
                else:
                    S.roof(b, 0.0, [(0, 0.12, pl + gf - 0.12 * y1)], BODY)
        door = w0 + 0.9 if flip else w1 - 0.9
        S.flags |= FLAG['porch'] if yard else 0
    elif cls == 'cottage':
        if q(9) < 0.15 and H > 5.6 and not deep:
            return mansard(S, u, info, M, df, dm, w0, w1, ridge, bays, L, R, 1, up)
        m, _ = main_roof(0.3, False)
        c = (w0 + w1) / 2
        centre = not deep and q(10) < 0.6 and ridge - eave > 1.5
        if centre:
            w = min(2.4, 0.45 * (w1 - w0))
            gable_front(S, M, c - w / 2, c + w / 2, df, eave, peak(c - w / 2, c + w / 2, 50), m, 0.22)
        for b in bays:
            S.add(b, 0.0, min(eave, pl + gf))
        door = c if centre else (w0 + 1.0 if flip else w1 - 1.0)
        S.flags |= FLAG['porch'] if yard and r(11) < 0.6 else 0
    elif cls == 'mansard_row':
        return mansard(S, u, info, M, df, dm, w0, w1, max(H, eave + 2.4), bays, L, R, n, up)
    else:  # townhouse: pitched variant
        m, _ = main_roof(0.3, hipped)
        door = w0 + 1.0 if flip else w1 - 1.0
        for b in bays:
            S.add(b, 0.0, eave)
        if q(12) < 0.5 and not deep:
            w = min(3.0, 0.55 * (w1 - w0))
            x = w0 + 0.3 if flip else w1 - 0.3 - w
            gable_front(S, M, x, x + w, df, eave, peak(x, x + w, 40, 30), m, 0.2)
    if cls in ('bay_gable', 'annex_house', 'foursquare') and r(13) < 0.8 and ridge - eave > 1.0:
        x = w0 + 0.3 if (R or (flip and not L)) else w1 - 0.3
        chimney(
            S, x, min((df + dm) / 2 + (0.9 if r(14) < 0.5 else -0.9), dm - 0.7), eave - 0.4, ridge + 0.75 + 0.5 * r(15)
        )
    if not up:
        S.anchor('door', (door - 0.5, df, pl), (door + 0.5, df, pl + 2.15))
        S.anchor('porch', (w0, df, pl), (w1, df, pl + gf), door - w0, min(u['setback'], 20.0))
    if L and u['unit'] % 2 and cls == 'bay_gable' and not deep and q(16) < 0.4:
        party(S, M, w0, eave, ridge, df, dm)
    return S.finish(**info)


def party(S, M, s, eave, ridge, d0, d1):
    """Fire wall between two row houses, a brick strip that follows the roof."""
    m = (d0 + d1) / 2
    k = (ridge - eave) / max(m - d0, 0.5)
    S.roof(
        M.intersection(box(s, d0, s + 0.28, d1)),
        eave - 0.2,
        [(0, k, ridge + 0.38 - k * m), (0, -k, ridge + 0.38 + k * m)],
        ORNAMENT,
        0,
    )


def mansard(S, u, info, M, df, dm, w0, w1, H, bays, L, R, n, up=0.0):
    """Second Empire: steep slate storey with dormers, flat on top."""
    eave = info['eave'] = min(info['eave'], H - 2.3)
    f = (eave - info['plinth']) / (info['gf'] + info['fh'] * (n - 1))
    info['gf'] *= f
    info['fh'] *= f
    info['levels'] = n + 1
    k = tan(70)
    s0, _, s1, _ = M.bounds
    S.F[0] = Facet(M, 0.0, flat(eave), BODY, 0)
    pl = (
        [(0, k, eave - k * df), (0, -k, eave + k * dm), flat(H)]
        + ([] if L else [(k, 0, eave - k * s0)])
        + ([] if R else [(-k, 0, eave + k * s1)])
    )
    S.roof(M, eave, pl, ORNAMENT, SLATE)
    S.eaves(box(w0, df - 0.3, w1, df), [(0, 0.1, eave + 0.05 - 0.1 * df)], 0.3, SLATE)
    c = max(1, int(round((w1 - w0) / 2.6)))
    for i in range(c):
        x = w0 + (w1 - w0) * (i + 0.5) / c
        dormer(S, M, x, df + 0.22, (0, k, eave - k * df), 1.15, min(1.5, H - eave - 1.15), 0)
    for b in bays:
        x0, y0, x1, y1 = b.bounds
        if x1 - x0 > 0.9:
            bay(S, x0, x1, y0, df, eave - 0.35, 0.9 if y1 - y0 < 1.2 else 0.0, up)
    S.flags |= FLAG['mansard'] | FLAG['pitched_roof']
    if u['class'] != 'shop_row' and not up:
        door = w0 + 1.0 if u['unit'] % 2 else w1 - 1.0
        S.flags |= FLAG['porch'] if u['setback'] > 6.0 and rnd(u, 21) < 0.5 else 0
        S.anchor('door', (door - 0.5, df, info['plinth']), (door + 0.5, df, info['plinth'] + 2.15))
        S.anchor(
            'porch', (w0, df, info['plinth']), (w1, df, info['plinth'] + info['gf']), door - w0, min(u['setback'], 20.0)
        )
    if rnd(u, 13) < 0.8:
        chimney(S, w0 + 0.35 if L or not R else w1 - 0.35, (df + dm) / 2, eave, H + 1.1)
    return S.finish(**info)


# ---- flat roofs
def parapet(S, area, top, h, t=0.28, keep_off=None):
    """Raised rim on a flat roof."""
    for p in polys(area, 12.0):
        ring = p.difference(p.buffer(-t, **MIT))
        S.add(
            ring.difference(keep_off.buffer(t + 0.02, **MIT))
            if keep_off is not None and not keep_off.is_empty
            else ring,
            top,
            top + h,
            PARAPET,
        )
        S.flags |= FLAG['parapet_modelled']


def boxes(S, poly, y, area, seed):
    """Stair heads and mechanical rooms well behind the roof edge."""
    inner = poly.buffer(-2.6)
    if inner.is_empty:
        return
    p = max(polys(inner), key=lambda p: p.area)
    q = np.array(shapely.oriented_envelope(p).exterior.coords)
    a, b = q[1] - q[0], q[2] - q[1]
    c = shapely.get_coordinates(
        shapely.point_on_surface(
            p.buffer(-min(np.hypot(*a), np.hypot(*b)) * 0.25)
            if not p.buffer(-min(np.hypot(*a), np.hypot(*b)) * 0.25).is_empty
            else p
        )
    )[0]
    a, b = (a, b) if np.hypot(*a) > np.hypot(*b) else (b, a)
    la, lb = np.hypot(*a), np.hypot(*b)
    a, b = a / la, b / lb
    for i in range(1 if area < 900 else 2):
        w, l = min(lb * 0.55, 4 + 5 * seed(30 + i)), min(la * 0.3, 5 + 9 * seed(33 + i))
        o = c + a * la * (0.22 * (2 * i - 1) if area >= 900 else 0.15 * (seed(36) - 0.5))
        r = Polygon([o + a * l * x + b * w * z for x, z in ((-0.5, -0.5), (0.5, -0.5), (0.5, 0.5), (-0.5, 0.5))])
        if inner.contains(r) and w > 2.2 and l > 2.2:
            S.add(r, y, y + (2.7 if area < 700 else 3.6 + 1.2 * seed(39)), PLANT)


def shop(u, cls='shop_row'):
    """One main-street lot: brick front with a cornice, flat roof behind it, lower at the back; some with a mansard or a street gable."""
    S = Site(u)
    parts = S.parts
    H = max(h for p, h in parts if p.area > 15 or p.area > 0.3 * parts[0][0].area)
    main = max(polys(shapely.union_all([p for p, h in parts if h > 0.85 * H], grid_size=0.01)), key=lambda p: p.area)
    df, db, W = body(main, 0.6, 1.4)
    w0, w1 = front_wall(main, df)
    L, R = bool(u['attached'] & 1), bool(u['attached'] & 2)
    q = lambda k: row(u, k)
    H += 0.7 * (q(27) - 0.5) * (H > 6)
    n = max(1, int(round((H - 0.9 - 3.9) / 3.35)) + 1)
    par_ = 0.75 + 0.35 * q(20)
    roof_ = H - par_
    gf = 3.9 if n > 1 else min(4.6, roof_)
    fh = (roof_ - gf) / max(1, n - 1) if n > 1 else 3.3
    gf = min(gf, roof_) if fh > 2.6 else roof_ / n * 1.15
    fh = (roof_ - gf) / max(1, n - 1) if n > 1 else 3.3
    info = dict(eave=roof_, plinth=0.0, gf=gf, fh=fh, levels=n)
    for p, h in parts:
        if h <= 0.85 * H:
            p = p.difference(main)
            S.add(p, 0.0, max(2.6, h))
            parapet(S, p, max(2.6, h), 0.3, 0.2, keep_off=main)
    old = u.get('era', 1) <= 3
    if n >= 2 and (u['mansard'] or old and q(21) < 0.16) and H > 8.3 and db - df > 7:
        M = band(main, df, min(db, df + 11))
        M = max(polys(M), key=lambda p: p.area)
        S.add(M, 0.0, 1.0)
        rear(S, band(main, min(db, df + 11), 500), H - 2.9, 0.0)
        info.update(plinth=0.0, eave=H - 2.4, gf=3.9, fh=(H - 2.4 - 3.9) / max(1, n - 2) if n > 2 else 3.3)
        info['fh'] = info['fh'] if n > 2 else H - 2.4 - 3.9
        return mansard(S, u, info, M, df, min(db, df + 11), w0, w1, H, [], L, R, max(1, n - 1))
    cutd = df + 10 + 5 * q(22)
    deep = db - df > 19 and n > 1 and old
    A = band(main, -500, cutd) if deep else main
    B = band(main, cutd, 500) if deep else Polygon()
    if deep:
        S.add(B, 0.0, roof_ - fh - 0.2)
        parapet(S, B, roof_ - fh - 0.2, 0.3, 0.2, keep_off=A)
    skin = MEMBRANE if q(23) < 0.5 else GRAVEL
    side = u.get('corner', 0)
    c_ = 1.5
    if (
        old and n > 1 and side and rnd(u, 26) < 0.5 and w1 - w0 > 4.6
    ):  # corner shop: the entrance cuts the corner under the upper floors
        x, o = (w0, 1) if side & 1 else (w1, -1)
        S.add(
            A.difference(Polygon([(x - 0.02 * o, df - 0.02), (x + c_ * o, df - 0.02), (x - 0.02 * o, df + c_)])),
            0.0,
            gf,
        )
        S.add(A, gf, roof_, BODY, skin)
    else:
        S.add(A, 0.0, roof_, BODY, skin)
    front = box(w0 - 0.01, -500, w1 + 0.01, df + 0.3).intersection(A)
    S.add(front, roof_, H, PARAPET)
    ring = A.difference(A.buffer(-0.24, **MIT)).difference(front.buffer(0.01))
    S.add(ring, roof_, roof_ + 0.4, PARAPET)
    S.flags |= FLAG['parapet_modelled']
    if old and q(24) < 0.8:
        S.add(box(w0, df - 0.32, w1, df + 0.02).difference(A), H - 0.62, H - 0.12, ORNAMENT)  # projecting cornice
    S.anchor('cornice', (w0, df, H - 0.62), (w1, df, H), gf)
    if old and rnd(u, 13) < 0.55:
        chimney(S, w0 + 0.4 if L else w1 - 0.4, (df + min(db, cutd)) / 2, roof_, roof_ + 1.7, 0.5, 1.1)
    if A.area > 260:
        boxes(S, A, roof_, A.area, lambda k: rnd(u, k))
    return S.finish(**info)


def block(u, cls, H=None):
    """Everything with flat roofs: the outlines at their heights, parapets, roof plant."""
    S = Site(u)
    parts = [(p, h) for p, h in S.parts if h > 1.2] or [(S.parts[0][0], 3.0)]
    H = max(h for _, h in parts)
    top_ = {}
    r = lambda k: rnd(u, k)
    names = list(CLS)
    D = DEF[names[CLS[cls]]]
    big = max((p.area, h) for p, h in parts)[1]
    plant = [
        (p, h)
        for p, h in parts
        if h > big + 1.4
        and h - big < 9
        and p.area < 0.4 * max(p.area for p, _ in parts)
        and any(q_.buffer(0.5).contains(p) for q_, h2 in parts if h2 == big)
    ]
    pid = {id(p) for p, _ in plant}
    Hb = max([h for p, h in parts if id(p) not in pid])
    pr = 0.35 if Hb < 7 else 0.6 if Hb < 16 else 1.0
    roof_ = Hb - pr if Hb > 3.4 else Hb
    gf, fh, pl = D['ground'], D['floor'], D['plinth'] if u['setback'] > 5 and Hb > 5 else 0.0
    n = max(1, int(round((roof_ - pl - gf) / fh)) + 1)
    if n == 1:
        gf = roof_ - pl
        fh = D['floor']
    else:
        f = (roof_ - pl) / (gf + fh * (n - 1))
        gf, fh = gf * f, fh * f
    allp = [(p, (h - pr if h > 3.4 else h) if id(p) not in pid else h) for p, h in parts]
    for p, y in allp:
        higher = shapely.union_all([q_ for q_, y2 in allp if y2 > y + 0.25] or [Polygon()])
        S.add(p, 0.0, y, PLANT if id(p) in pid else BODY, GRAVEL if r(40) < 0.5 else MEMBRANE)
        if y > 3.1 and p.area > 25 and id(p) not in pid:
            parapet(S, p.difference(higher), y, pr if y > 3.4 else 0.2, keep_off=higher)
        if y > 9 and p.area > 260 and not plant and cls not in ('industrial', 'laneway_garage', 'utility'):
            boxes(S, p.difference(higher.buffer(1.0)), y, p.area, r)
    return S.finish(eave=roof_, plinth=pl, gf=gf, fh=fh, levels=n)


def storeys_of(u):
    """Ground floor, floor height and number of floors for a City Planning model: the number of levels in OSM when it fits, else the habit of the class."""
    D = DEF[u['class']]
    T = u['tower']
    A = [sum(p.area for p in ps) for *_, ps in T['zones']]
    eave = max(b for (a, b, _), s in zip(T['zones'], A) if s > 0.45 * max(A))
    gf, fh = min(D['ground'], eave), D['floor']
    n = max(1, int(round((eave - gf) / fh)) + 1)
    try:
        lv = int(float(u['tags'].get('building:levels', 0)))
    except ValueError:
        lv = 0
    if lv > 1 and 2.55 < (eave - gf) / (lv - 1) < 5.2:
        n = lv
    f = eave / (gf + fh * (n - 1)) if n > 1 else 1.0
    k = (eave - gf) / (n - 1) if n > 1 and 0.8 * fh < (eave - gf) / (n - 1) < 1.35 * fh else fh * f
    return dict(eave=eave, plinth=0.0, gf=eave - k * (n - 1) if n > 1 else eave, fh=k, levels=n, flags=0, anchors=[])


def garage(u, cls='laneway_garage'):
    S = Site(u)
    r = lambda k: rnd(u, k)
    m = u.get('roof')
    flat_ = m['flat'] if m else r(2)
    for p, h in S.parts:
        h = h if h > 2 else 2.7 + 0.6 * r(1)
        env = np.array(shapely.oriented_envelope(p).exterior.coords)
        a, b = env[1] - env[0], env[2] - env[1]
        la, lb = np.hypot(*a), np.hypot(*b)
        rect = p.area > 0.9 * la * lb
        if rect and flat_ < 0.55 and h > 2.4:
            x, l = (a / la, la) if la < lb else (b / lb, lb)
            c = env[:4].mean(0)
            h = float(np.clip(m['top'] if m else h, h, 1.3 * h))
            eave = max(2.2, h - min(l / 2 * 0.8, h * 0.4))
            k = (h - eave) / (l / 2)
            S.add(p, 0.0, eave)
            S.roof(p, eave, [(k * x[0], k * x[1], h - k * (x @ c)), (-k * x[0], -k * x[1], h + k * (x @ c))])
            S.flags |= FLAG['pitched_roof']
        else:
            s0, d0, s1, d1 = p.bounds
            k = 0.05
            S.roof(p, 0.0, [(0, -k, h + k * d0)], BODY, MEMBRANE)
            eave = h
    return S.finish(eave=eave, plinth=0.0, gf=eave, fh=2.7, levels=1)


def church(u, cls='church'):
    """Steep roofs over nave, transept and hall, lower parts as they are, a tower with a spire or a flat crown. The survey gives large buildings one flat top: near the ridge, far below a spire."""
    S = Site(u)
    parts = sorted(S.parts, key=lambda x: -x[0].area)
    nave, H = parts[0]
    r = lambda k: rnd(u, k)
    t = u.get('roof')
    top = t['top'] if t and t['cover'] > 0.5 else H
    W = wings(nave) if nave.area > 60 else []
    if not W or H < 5.5:
        return block(u, cls)
    body = 1.1 * top if top < 0.62 * H and H > 20 else min(H, 1.35 * top)
    hw = W[0][3] / 2
    ridge = min(body, 4.5 + hw * tan(58))
    eave = float(np.clip(ridge - hw * tan(52), max(3.4, 0.36 * ridge), 0.72 * ridge))
    S.flags |= FLAG['pitched_roof']
    S.add(nave, 0.0, eave)
    tower = False
    S.F += [
        Facet(f, eave, pl, ORNAMENT, SLATE)
        for f, pl in gables(
            W,
            eave,
            [ridge if not k else max(eave + 1.0, min(ridge - 0.4, eave + w[3] / 2 * tan(52))) for k, w in enumerate(W)],
            nave,
        )
    ]
    for p, h in parts[1:]:
        if h > ridge + 1 and p.area < 90 and p.length**2 / p.area < 24:
            tower = True
            spire(S, p, h, r(5) < 0.5)
        else:
            rear(S, p.difference(nave), min(max(2.8, h), ridge), 0.0, 0.15)
    if (
        not tower and nave.area > 220 and (H > ridge + 4 or r(6) < 0.55)
    ):  # no tower in the outlines: one at a front corner, as high as the City says
        (rect, ax, *_), n = W[0], np.array([0.0, -1.0])
        e = np.array(rect.exterior.coords)[:4]
        e = e[np.argsort(e @ -n)[:2]]
        c = e[0] if r(7) < 0.5 else e[1]
        w = float(np.clip(0.36 * W[0][3], 3.6, 6.0))
        m = np.array(rect.centroid.coords[0])
        c = c + (np.sign((m - c) @ ax) * ax + np.sign((m - c) @ [-ax[1], ax[0]]) * np.array([-ax[1], ax[0]])) * (
            w / 2 - 0.4
        )
        v = np.array([-ax[1], ax[0]])
        q = Polygon([c + ax * x * w / 2 + v * y * w / 2 for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
        spire(S, q, H if H > ridge + 4 else ridge + 2.5 + 2 * r(8), H > ridge + 9 or r(9) < 0.5)
    return S.finish(eave=eave, plinth=0.9, gf=eave - 0.9, fh=5.0, levels=1)


def spire(S, p, h, pointed):
    c = shapely.get_coordinates(p.centroid)[0]
    e = np.array(shapely.oriented_envelope(p).exterior.coords)
    w = min(np.hypot(*(e[1] - e[0])), np.hypot(*(e[2] - e[1])))
    if pointed:
        tip = float(np.clip(0.4 * h, 1.3 * w, 3.4 * w))
        k = 2 * tip / w
        y = h - tip
        ax = [(e[1] - e[0]) / np.hypot(*(e[1] - e[0])), (e[2] - e[1]) / np.hypot(*(e[2] - e[1]))]
        S.add(p, 0.0, y)
        S.roof(
            p,
            y,
            [(-k * s * v[0], -k * s * v[1], h + k * s * (v @ c)) for v in ax for s in (1, -1)],
            ORNAMENT,
            COPPER if rnd(S.u, 9) < 0.4 else SLATE,
        )
    else:
        S.add(p, 0.0, h - 0.9)
        parapet(S, p, h - 0.9, 0.9, 0.35)


DEF = {k['name']: k for k in __import__('buildings_lib').VOCAB['classes']}
HOUSES = ('bay_gable', 'annex_house', 'cottage', 'foursquare', 'mansard_row')


def make(u):
    """Solids of one outline-based building in the frame around u['c']."""
    cls = u['class']
    if cls in HOUSES or (cls == 'townhouse' and u.get('pitched')):
        F, i = house(u, cls)
    elif cls == 'shop_row':
        F, i = shop(u)
    elif cls == 'laneway_garage':
        F, i = garage(u)
    elif cls == 'church':
        F, i = church(u)
    else:
        F, i = block(u, cls)
    return F, i
