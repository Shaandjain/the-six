"""Street furniture, lamps, signals, wires, trees, parked-car stalls and construction sites of the whole city.
  props.py            .cache/stage/world/graph.*, global.*, ground plan, city open data, OSM -> .cache/stage/world/props/{ix}_{iz}.npz     (arrays pt pp pv pn tt tp wl wk kp of docs/modules/world-format.md)
Real positions first (pole survey, tree inventory, OSM furniture), then rules a local would accept. Order matters: what comes first keeps its place, later things must fit in between. Same input, same city."""

import time
from importlib import import_module
from world_place import *
from ground_cover import areas
from terrain import Field
from net import Warp
from packing import MATS
from world_roads import CLOSED
import world_curb, world_furniture, world_green, world_highway, world_poles, world_signs, world_table, world_works, world_yards


class City:
    """What the parts share."""

    SOFT = [MATS[k] for k in ('grass', 'soil')]

    def __init__(s):
        s.n = Net.load()
        s.plan = Plan(s.n)
        s.uses = world_curb.uses(s.n, s.plan)
        world_curb.close(
            s.n, s.uses
        )  # the same choice graph.py makes: patios, trucks and works stand where it shut the curb lane
        s.H = Field.load()
        s.K = Kit(s.n, s.plan, s.H)
        s.C = Curbs(s.n, s.plan, s.K.B)
        J, a = json.load(open(f'{WORLD}/global.json')), np.load(f'{WORLD}/global.npz')
        at_ = a['hood_at'].astype(int)
        s.hood = import_module('global').Hoods(
            [(q, shapely.Polygon(a['hood_pts'][i:j])) for q, i, j in zip(J['hoods'], at_, at_[1:])]
        )
        s.g = dict(np.load(f'{WORLD}/graph.npz'))
        s.K.paths = Driven(s.g)
        p = np.concatenate([resample(q[:, :2], 1.0) for q in world_poles.tracks(s.n)])
        s.K.rails = cKDTree(p[~np.any([shapely.contains_xy(zone, *p.T) for _, zone in CLOSED], 0)])
        s.names = json.load(open(f'{WORLD}/graph.json'))['strings']
        s.ids = {q: i for i, q in enumerate(s.names)}
        s.B = {k: v for k, v in np.load(f'{STAGE}/buildings.npz').items() if k != 'strings'}
        s.warp = Warp.load()
        s.ground = s.K.ground
        s.land = areas('land', s.warp)
        s._nodes = None  # land: tags and polygons of OSM areas, moved like the streets

    def nodes(s, *kinds):
        """OSM points moved like their street: (tags, x, z) for natural=, amenity=, highway=, emergency=, man_made=, tourism=, leisure=, historic= one of kinds."""
        if s._nodes is None:
            E = [e for e in c.osm('nodes') if e['type'] == 'node' and e.get('tags')]
            p = s.warp(osm_xz(np.array([(e['lat'], e['lon']) for e in E])))
            s._nodes = collections.defaultdict(list)
            for e, q in zip(E, p):
                for v in {
                    e['tags'].get(k)
                    for k in (
                        'natural',
                        'amenity',
                        'highway',
                        'emergency',
                        'man_made',
                        'tourism',
                        'leisure',
                        'historic',
                        'barrier',
                        'vending',
                        'railway',
                    )
                } - {None}:
                    s._nodes[v].append((e['tags'], *q))
        return [q for k in kinds for q in s._nodes.get(k, ())]


def main():
    t0 = time.time()
    say = lambda *a: print(f'{time.time() - t0:5.1f}s', *a, flush=True)
    X = City()
    rng = np.random.default_rng(416)
    say(len(X.C.p), 'curb samples')
    A = world_signs.lights(X, rng, say)
    world_furniture.prepare(X)
    world_poles.build(X.K, X.C, X.hood, rng, X.B, lambda p: world_furniture.look(X, p), say)
    world_works.build(X, rng, say)
    world_signs.signs(X, A, rng, say)
    world_furniture.build(X, rng, say)
    world_highway.build(X, rng, say)
    world_green.mapped(X, rng, say)
    world_yards.build(X, rng, say)
    world_green.planted(X, rng, say)
    world_furniture.life(X, rng)
    n = X.K.write(f'{WORLD}/props', tiles_of(REGION))
    say('%d props, %d trees, %d wires, %d stalls' % n)
    say(sorted(((t, sum(map(len, v))) for t, v in X.K.rows.items()), key=lambda q: -q[1]))
    say(
        'did not fit',
        {t: {w: X.K.lost[t, w] for w in ('road', 'path', 'wall', 'taken') if X.K.lost[t, w]} for t in X.K.rows},
    )
    rows, mean = world_table.report(
        X.n, X.C, {t: np.concatenate(v) for t, v in X.K.rows.items()}, np.concatenate(X.K.trees)
    )
    print('\n'.join(rows))
    say('result / target of lamps, poles, trees along main streets', mean)


if __name__ == '__main__':
    main()
