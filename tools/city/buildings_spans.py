"""What hangs over open ground: glazed footbridges from building to building, and roofs on posts (petrol stations, markets, stages).
The City draws both as solid blocks down to the street or leaves them out; OpenStreetMap knows where they are.
  spans(U, W)     cuts the bridges out of the buildings they were drawn with and adds them as records of their own, u['span']
  span_solids(u)  deck, glass, roof and piers, the same in one piece, facts"""

import numpy as np, shapely
from shapely import STRtree
from shapely.affinity import translate
import config as c
from buildings_lib import polys
from buildings_mesh import BODY, ORNAMENT, Facet, flat

MIT = dict(join_style='mitre', mitre_limit=2.0)
GLASS = ('glass_office', 'glass')
# OSM id: width (None = the outline is mapped), floor above the road, storeys, height of one, class and wall. An empty
# entry is only cut out of its building: the landmark next to it has the bridge
SPANS = {
    944284842: (None, 5.6, 1, 3.8, *GLASS),
    945630472: (None, 5.6, 1, 3.8, *GLASS),
    298015462: (4.0, 5.2, 1, 3.1, *GLASS),
    721210226: (5.6, 6.2, 1, 4.6, *GLASS),
    1214828673: (None, 5.6, 1, 4.4, *GLASS),
    951773297: (None, 8.6, 1, 4.0, *GLASS),  # PATH: Harbour, Bremner, Lake Shore, Bay, York, Simcoe
    951764160: (None, 5.6, 1, 4.6, *GLASS),
    1364392693: (6.4, 7.0, 2, 4.2, *GLASS),
    965120943: (4.0, 9.2, 1, 3.8, *GLASS),
    25823162: (4.0, 5.6, 1, 3.4, *GLASS),
    44669127: (4.0, 5.6, 1, 3.6, *GLASS),  # Queen at the Eaton Centre, SickKids, St Michael's, Lower Jarvis, Rogers
    204340752: (None, 8.4, 1, 3.9, *GLASS),
    888561800: (None, 8.2, 1, 3.8, 'industrial', 'metal_panel'),
    300880286: (None, 81.0, 2, 3.0, 'glass_condo', 'glass'),
    27944799: (),
}  # University, Carpet Factory, CityPlace Parade, Sheraton Centre
SLAB, ROOF, POST, REACH = (
    0.45,
    0.3,
    0.35,
    17.0,
)  # thickness of deck and roof, half the width of a post, how far a bridge is carried on to its building
union = lambda g: shapely.union_all(g, grid_size=0.001)


def plan(u, y):
    """Outline of a building y metres up."""
    return union(
        [p for a, b, ps in u['tower']['zones'] if a <= y < b for p in ps]
        if u['src'] == 2
        else [p for p, h in u['parts'] if h > y]
    )


def without(ps, q, w):
    """Storey outlines ps without the arm that was drawn along the bridge q: whatever is as narrow as the bridge and lies on it goes, the wall it leans on stays."""
    out = []
    for p in ps:
        if p.intersection(q).area < 2.0:
            out.append(p)
            continue
        r = w / 2 + 0.8
        arm = [
            x
            for x in polys(p.difference(p.buffer(-r, **MIT).buffer(r + 0.01, **MIT)), 0.5)
            if x.intersection(q.buffer(0.6)).area > 0.5 * x.area
        ]
        out += [x for x in polys(p.difference(union(arm))) if not x.buffer(-1.0).is_empty] if arm else [p]
    return out


def ends(g):
    """Both ends of a bridge: middle of the short side, direction outwards."""
    e = np.array(shapely.oriented_envelope(g).exterior.coords)
    a, b = e[1] - e[0], e[2] - e[1]
    (a, L), W = ((a, np.hypot(*a)), np.hypot(*b)) if np.hypot(*a) > np.hypot(*b) else ((b, np.hypot(*b)), np.hypot(*a))
    a = a / L
    m = e[:4].mean(0)
    q = shapely.get_coordinates(g)
    t = (q - m) @ a
    return a, W, [(q[t * s > (t * s).max() - 1.0].mean(0), a * s) for s in (1, -1)]


def tips(g, w):
    """Both end faces of a bridge w wide, straight or bent: middle, direction outwards. Of all sides about that long the two farthest apart."""
    q = shapely.get_coordinates(shapely.orient_polygons(g.simplify(0.05), exterior_cw=False).exterior)
    e = np.diff(q, axis=0)
    L = np.hypot(*e.T)
    m = (q[1:] + q[:-1]) / 2
    k = np.flatnonzero(abs(L - w) < 0.5 * w)
    if len(k) < 2:
        k = np.arange(len(L))
    d = np.hypot(*(m[k, None] - m[None, k]).transpose(2, 0, 1))
    return [(m[i], np.array([e[i, 1], -e[i, 0]]) / L[i]) for i in k[list(np.unravel_index(d.argmax(), d.shape))]]


def bridge(q, w, solid, low, road):
    """Carries the outline q on to buildings it stops short of, straight if that meets one, else with a bend, and looks for places for its piers. solid = buildings at the height of the deck, low = on the ground. -> outline, [(x, z)]"""
    more = []
    for p, d in tips(q, w):
        gap = solid.distance(shapely.Point(p))
        s = next((s for s in np.arange(0.1, 10.0, 0.1) if solid.contains(shapely.Point(p + d * s))), None)
        if s or gap < 2.0:
            more.append([p - d * 0.1, p + d * (s + w / 2 if s else gap + 0.4)])
        elif gap < REACH:
            t = shapely.get_coordinates(shapely.shortest_line(shapely.Point(p), solid))[1]
            more.append([p - d * w, p - d * w / 2, t + (t - p) / gap * 0.5])
    q = max(
        polys(
            union(
                [q, *(shapely.LineString(l).buffer(w / 2, cap_style='flat', join_style='mitre') for l in more)]
            ).difference(solid.buffer(-0.03, **MIT)),
            1.0,
        ),
        key=lambda p: p.area,
    )
    posts = []
    rim = max(polys(q.buffer(-POST - 0.15, **MIT)), key=lambda p: p.area).exterior
    P = shapely.get_coordinates(shapely.line_interpolate_point(rim, np.arange(0, rim.length, 0.3)))
    far = lambda g: np.nan_to_num(shapely.distance(g, shapely.points(P)), nan=99.0)
    free = (far(road) > POST + 0.3) & (far(low) > POST + 0.4)
    for p, _ in tips(q, w):  # the first free pair from the end inwards, one post on each side
        k = np.flatnonzero(free & (np.hypot(*(P - p).T) < 12.0))
        for i in k[np.argsort(np.hypot(*(P[k] - p).T))]:
            j = k[
                (shapely.distance(rim, shapely.points((P[k] + P[i]) / 2)) > 0.35 * (w - 2 * POST - 0.3))
                & (np.hypot(*(P[k] - P[i]).T) < 1.15 * (w - 2 * POST - 0.3) + 0.2)
            ]
            if len(j):
                j = j[np.argmin(np.hypot(*(P[j] - P[i]).T))]
                posts += [P[i], P[j]] if w > 3.4 else [(P[i] + P[j]) / 2]
                break
    return q, posts


def spans(U, W):
    """W = Ways of buildings_roads."""
    from buildings_plan import osm_buildings

    P, T, I = osm_buildings()
    G = {i: p for p, i in zip(P, I) if i in SPANS}
    line = {i: xy for i, _, xy, *_ in c.ways('roads') if i in SPANS}
    F = np.array([u['foot'] for u in U], dtype=object)
    tr, wt = STRtree(F), STRtree(W.strip)
    new, said = [], []
    for k, v in SPANS.items():
        if k not in G and k not in line:
            said.append(f'{k} is not in OSM')
            continue
        q = G.get(k)
        w = v[0] if v else 4.2
        q = (
            shapely.LineString(line[k]).buffer(w / 2, cap_style='flat', join_style='mitre')
            if q is None
            else max(polys(shapely.make_valid(q)), key=lambda p: p.area)
        )
        w = ends(q)[1] if q.area > 0.8 * shapely.oriented_envelope(q).area else w or 2 * q.area / q.length * 1.15
        near = tr.query(q.buffer(REACH + 1.0), predicate='intersects').tolist()
        top = v[1] + v[2] * v[3] + 4.0 if v else 12.0
        for b in near:  # the block that stands in its place
            u = U[b]
            if F[b].intersection(q).area < 4.0:
                continue
            if u['src'] == 2:
                u['tower'] = dict(
                    u['tower'],
                    zones=[
                        z
                        for z in ((a, e, without(ps, q, w) if a < top else ps) for a, e, ps in u['tower']['zones'])
                        if z[2]
                    ],
                )
                u['parts'] = [(union([p for *_, ps in u['tower']['zones'] for p in ps]), u['tower']['height'])]
            else:
                u['parts'] = [(p, h) for g, h in u['parts'] for p in without([g], q, w)]
            u['foot'] = F[b] = union([p for p, _ in u['parts']]) if u['parts'] else shapely.Polygon()
        if not v:
            continue
        _, deck, n, fh, cls, wall = v
        level = {
            int(r): W.p[r][
                np.argmin(
                    np.hypot(*(W.p[r][:, [0, 2]] - shapely.get_coordinates(W.strip[r].intersection(q).centroid)[0]).T)
                ),
                1,
            ]
            for r in wt.query(q, predicate='intersects')
            if W.strip[r].intersection(q).area > 3
        }
        below = [r for r in level if level[r] < min(level.values()) + 4.0]  # not the expressway above it
        near = [b for b in near if not F[b].is_empty]
        g, posts = bridge(
            q, w, *(union([plan(U[b], y) for b in near]) for y in (deck + 1.5, 1.0)), union([W.strip[r] for r in below])
        )
        r = min(below, key=lambda r: (not W.street[r], -W.strip[r].intersection(g).area), default=None)
        posts = posts if deck < 20.0 else []
        a = ends(g)[0]
        n_ = np.array([-a[1], a[0]])
        name = W.name[r] if r is not None else ''
        new.append(
            dict(
                sub='Bridge',
                src=1,
                ground=np.nan,
                parcel=-1,
                osm=-1,
                row=-1,
                parts=[(g, deck + n * fh + ROOF)],
                foot=g,
                c=shapely.get_coordinates(g.centroid)[0],
                tags={'building': 'bridge'},
                street=name,
                street_key='',
                road='bridge',
                front=n_ if n_[1] > 0 else -n_,
                setback=0.0,
                num=0,
                nums=[],
                place=None,
                streets={},
                span=dict(
                    deck=deck,
                    road=max((level[r] for r in below), default=None),
                    storeys=n,
                    fh=fh,
                    look=(cls, wall),
                    posts=posts,
                    id=k,
                ),
            )
        )
        said.append(
            f'{name or k} at {g.centroid.x:.0f}, {g.centroid.y:.0f}: {w:.1f} x {g.area / w:.0f} m, posts {len(posts)}'
        )
    roofs = 0
    for u in U:  # a roof on posts, as wide as OSM says
        H = max((h for _, h in u['parts']), default=0.0)
        H = (
            4.8 if abs(H - 10.0) < 1e-6 else H
        )  # exactly 10: the City wrote down the tower beside it (buildings_heights.judge)
        if u['tags'].get('building') != 'roof' or u['src'] == 2 or not 40 < u['foot'].area < 3000 or not 3.0 < H < 17:
            continue
        g = max(polys(u['foot']), key=lambda p: p.area)
        a, w, E = ends(g)
        L = np.ptp(shapely.get_coordinates(g) @ a)
        v = np.array([-a[1], a[0]])
        m = shapely.get_coordinates(shapely.oriented_envelope(g).centroid)[0]
        nx, nz = max(2, round(L / 8.5)), 2 if w > 6.5 else 1
        at = [m + a * L * ((i + 0.5) / nx - 0.5) + v * w * ((j + 0.5) / nz - 0.5) for i in range(nx) for j in range(nz)]
        road = W.strip[wt.query(g, predicate='intersects')]
        at = [
            p
            for p in at
            if g.buffer(-0.5).contains(shapely.Point(p)) and not any(s.distance(shapely.Point(p)) < 0.6 for s in road)
        ]
        u.update(parts=[(g, H)], foot=g)
        if at:
            u.update(
                sub='Canopy',
                span=dict(deck=H - 0.8, road=None, storeys=0, fh=0.8, look=('utility', 'metal_panel'), posts=at, id=0),
            )
            roofs += 1
    print('   footbridges', len(new), *(f'\n      {s}' for s in said), '\n   roofs on posts', roofs)
    return [u for u in U if not u['foot'].is_empty] + new


def span_solids(u, base):
    """-> detailed, coarse, facts. World axes around u['c'], heights above the ground under its middle."""
    s = u['span']
    up = max(0.0, s['road'] - base) if s['road'] is not None else 0.0
    y = s['deck'] + up
    top = y + max(1, s['storeys']) * s['fh']
    o = u['c']
    mv = lambda p: shapely.transform(p, lambda q: q - o)
    g = [mv(p) for p in polys(u['foot'])]
    post = [shapely.box(*(p - o - POST), *(p - o + POST)) for p in s['posts']]
    foot = y if not s['storeys'] else y - SLAB
    P = [Facet(p, 0.0, flat(foot), ORNAMENT) for p in post]
    if not s['storeys']:
        F = [Facet(p, y, flat(top), ORNAMENT) for p in g]
        return F + P, F + P, dict(eave=top, plinth=0.0, gf=y, fh=s['fh'], levels=1, flags=0, anchors=[])
    F = [
        f
        for p in g
        for f in (
            Facet(p.buffer(0.12, **MIT), y - SLAB, flat(y), ORNAMENT),
            Facet(p, y, flat(top), BODY),
            Facet(p.buffer(0.18, **MIT), top, flat(top + ROOF), ORNAMENT),
        )
    ]
    return (
        F + P,
        [Facet(p, y - SLAB, flat(top + ROOF), BODY) for p in g] + P,
        dict(eave=top, plinth=0.0, gf=y, fh=s['fh'], levels=1 + s['storeys'], flags=0, anchors=[]),
    )
