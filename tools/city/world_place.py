"""Placing things in the city: the curb line of every street, tests against pavement, walls and other things, and the list of everything placed. Used by props.py and its parts."""

import cv2
from world_common import *
from packing import PROP, PROPS
import pack

# room a model needs, as circles (x, z, r) in its own frame; anything else is one circle of the registry radius
ROW = lambda half, r, z=0.0: [(x, z, r) for x in np.linspace(-half + r, half - r, max(2, math.ceil(half / r)))]
SIZE = {
    'shelter': ROW(2.1, 0.8),
    'patio': ROW(3.6, 1.5, -0.3),
    'food_truck': ROW(3.7, 1.35, -0.2),
    'bikeshare_station': ROW(3.9, 0.8, -0.55),
    'hoarding': ROW(2.45, 0.5, 0.4),
    'barrier_jersey': ROW(1.5, 0.3),
    'fence_construction': ROW(1.6, 0.3),
    'guardrail': ROW(2.0, 0.25),
    'fence_iron': ROW(1.5, 0.15),
    'fence_wood': ROW(1.5, 0.15),
    'hedge': ROW(1.05, 0.4),
    'bench': ROW(0.95, 0.4),
    'bin': ROW(0.85, 0.4),
    'news_box': ROW(0.6, 0.3),
    'mailbox': ROW(0.55, 0.32),
    'bike_parked': [(-0.5, 0, 0.3), (0.5, 0, 0.3)],
    'planter': ROW(0.8, 0.5),
    'barrier_wood': ROW(1.2, 0.4),
    'billboard': [(0, 0, 0.5)],
    'hydro_box': [(0, 0, 0.85)],
    'signal_cabinet': ROW(0.55, 0.4),
    'hotdog_cart': ROW(1.5, 0.9),
    'picnic_table': [(0, 0, 1.0)],
    'bags': [(0, 0, 0.5)],
    'gantry': [(0, 0, 0.6)],
    'steam_vent': [(0, 0, 0.1)],
    'pigeons': [(0, 0, 0.3)],
    'tree_guard': [(0, 0, 0.5)],
    'crowd_barrier': ROW(1.15, 0.25),
    'rolloff_bin': ROW(3.35, 1.2),
    'toilet_portable': [(0, 0, 0.62)],
    'crane': [(0, 0, 2.5)],
    'road_plate': ROW(1.5, 0.8),
}
REACH = {p['name']: SIZE.get(p['name'], [(0.0, 0.0, max(p['radius'], 0.08))]) for p in PROPS}
PAVED = [
    v for k, v in MATS.items() if k.startswith('asphalt')
]  # not the concrete beside the tracks of Spadina and Queens Quay: rows of trees stand there
u32 = lambda x: np.asarray(x).astype(np.uint64).astype(np.uint32)


def hash_u32(x):
    """hashU32 of src/core/rng.ts"""
    x = u32(np.asarray(x, np.int64) & 0xFFFFFFFF).astype(np.uint64)
    x = ((x ^ (x >> np.uint64(16))) * np.uint64(0x7FEB352D)) & np.uint64(0xFFFFFFFF)
    x = ((x ^ (x >> np.uint64(15))) * np.uint64(0x846CA68B)) & np.uint64(0xFFFFFFFF)
    return (x ^ (x >> np.uint64(16))).astype(np.uint32)


def hash2(a, b):
    return hash_u32(
        hash_u32(a).astype(np.uint64)
        ^ (
            (u32(np.asarray(b, np.int64) & 0xFFFFFFFF).astype(np.uint64) * np.uint64(0x9E3779B1))
            & np.uint64(0xFFFFFFFF)
        )
    )


def fwd(yaw):
    return np.c_[-np.sin(yaw), -np.cos(yaw)]  # where a model looks


def side(yaw):
    return np.c_[np.cos(yaw), -np.sin(yaw)]  # its local +x


def facing(d):
    d = np.atleast_2d(d)
    return np.arctan2(-d[:, 0], -d[:, 1])  # yaw of a model that looks along d


def thin(p, key, rank, gap):
    """Things of one street side (same key) at least `gap` metres apart, a number or one per thing; low ranks are served first. -> mask"""
    near = cKDTree(p).query_ball_point(p, gap) if len(p) else ()
    keep = np.zeros(len(p), bool)
    for a in np.argsort(rank, kind='stable'):
        keep[a] = not any(keep[b] and key[b] == key[a] for b in near[a])
    return keep


class Models:
    """The baked models of the street kit, for the few places where it matters which variant stands there: the runtime draws it from the seed by weight, so here we look for seeds that draw the wanted one."""

    def __init__(s):
        f = f'{ROOT}/public/props/props.pack'
        s.of = (
            {
                m['name']: (i, np.array([v['weight'] for v in m['variants']], float))
                for i, m in enumerate(pack.read(f)[0]['models'])
            }
            if os.path.exists(f)
            else {}
        )

    def seeds(s, name, want, p):
        """Seeds for things at places p that show variant `want` (a number, or one per place); see pick() in src/props/index.ts."""
        p = np.asarray(p, float).reshape(-1, 2)
        raw = hash2(*np.round(p * 100).astype(int).T)[:, None] + np.arange(160, dtype=np.uint32)
        if name not in s.of:
            return raw[:, 0]
        i, w = s.of[name]
        x = hash_u32(hash_u32(raw ^ np.uint32((i * 0x9E37) & 0xFFFFFFFF)) ^ np.uint32(0x7A11)) / 2**32 * w.sum()
        return raw[
            np.arange(len(p)), np.argmax(np.searchsorted(np.cumsum(w), x) == np.broadcast_to(want, len(p))[:, None], 1)
        ]


class Cover:
    """Material of the finished ground under any point: one picture per tile with 25 cm pixels, kept on disk until the tile changes."""

    def __init__(s, keep=80):
        s.keep, s.tiles = keep, {}
        os.makedirs(f'{WORLD}/cover', exist_ok=True)

    def tile(s, ix, iz):
        if (ix, iz) in s.tiles:
            return s.tiles[ix, iz]
        f, g = f'{TILES_DIR}/{ix}_{iz}.ground.npz', f'{WORLD}/cover/{ix}_{iz}.npz'
        key = f'{os.path.getmtime(f):.2f} {os.path.getsize(f)}' if os.path.exists(f) else ''
        d = load(g) if key else {}
        im = d.get('im') if str(d.get('key')) == key else None
        if key and im is None:
            d = load(f)
            v = d.get('gv', np.zeros(0, np.uint32)).reshape(-1, 8)
            t = d.get('gi', np.zeros(0, np.uint32)).reshape(-1, 3).astype(np.int64)
            p = (
                np.ascontiguousarray(v[:, :3]).view(np.float32).reshape(-1, 3)[:, [0, 2]] - (ix * TILE, iz * TILE)
            ) * 4 - 0.5
            q = np.round(p[t] * 16).astype(np.int32)
            m = v[t[:, 0], 6]
            im = np.full((1024, 1024), 255, np.uint8)
            for a, col in zip(q, m.tolist()):
                cv2.fillConvexPoly(im, a, col, 8, 4)
            np.savez_compressed(g, im=im, key=np.array(key))
        if len(s.tiles) >= s.keep:
            s.tiles.pop(next(iter(s.tiles)))
        s.tiles[ix, iz] = im
        return im

    def __call__(s, p):
        """-> index into MATS for every point, 255 where there is no ground"""
        i = np.floor(p / TILE).astype(int)
        out = np.full(len(p), 255)
        k = (i[:, 0] + 4096) * 8192 + i[:, 1] + 4096
        o = np.argsort(k, kind='stable')
        for q in np.split(o, np.flatnonzero(np.diff(k[o])) + 1) if len(p) else ():
            im = s.tile(*i[q[0]].tolist())
            if im is not None:
                a = np.clip(((p[q] - i[q[0]] * TILE) * 4).astype(int), 0, 1023)
                out[q] = im[a[:, 1], a[:, 0]]
        return out


class Driven:
    """The middle of every lane of cars and streetcars, metre by metre, with its height and the room it wants on either side: nothing solid comes closer than half a lane and a bit."""

    def __init__(s, g):
        at_, P, e, n = (
            g['lane_pts_at'].astype(int),
            g['lane_pts'].astype(float),
            g['lane_edge'].astype(int),
            g['lane_next'].astype(int),
        )
        cls = g['edge_cls'][
            np.where(e < 0, e[n[np.minimum(g['lane_next_at'][:-1].astype(int), len(n) - 1)]], e)
        ]  # a connector counts like the lane it leads to
        room = np.where(cls <= C_RAMP, 2.2, np.where(cls > C_LOCAL, 1.1, np.where(g['lane_dir'] == 0, 1.35, 1.6)))
        k = np.flatnonzero(g['lane_kind'] <= 2)
        Q = [resample(P[at_[i] : at_[i + 1]][:, [0, 2, 1]], 1.0) for i in k]
        q = np.concatenate(Q)
        s.tree, s.y, s.room = cKDTree(q[:, :2]), q[:, 2], np.repeat(room[k], [len(a) for a in Q])

    def clear(s, p, r, y, gap=None):
        """Which circles of radius r at height y leave that room, or `gap` metres when given, beside every lane of their own level."""
        r, y = (np.broadcast_to(np.asarray(v, float), len(p)) for v in (r, y))
        ok = np.ones(len(p), bool)
        if not len(p):
            return ok
        m = cKDTree(p).sparse_distance_matrix(
            s.tree, float(r.max()) + (s.room.max() if gap is None else gap) + 0.3, output_type='ndarray'
        )
        i, j = m['i'], m['j']
        d = np.sqrt(np.maximum(m['v'] ** 2 - 0.25, 0))
        ok[i[(d < r[i] + (s.room[j] if gap is None else gap)) & (np.abs(s.y[j] - y[i]) < 2.2)]] = False
        return ok  # samples are a metre apart, the lane itself may be nearer than the nearest of them


class Curbs:
    """The curb of every street of the ground plan as a dense row of samples: p position, n unit normal away from the road, e street (edge of net), sg side (+1 right of a -> b), u station along it, end metres to the nearer mouth,
    wall metres to the next building, drive and walk: a drive or a crosswalk opens here, strip: free land behind (0 on a narrow median), mid: the median side of a divided street, flank: like sg, but the same all along a street."""

    STEP = 2.0

    def __init__(s, n, plan, B):
        """The samples are kept in curbs.npz until the network or the ground plan changes."""
        f = f'{WORLD}/curbs.npz'
        key = json.dumps(
            [
                [os.path.getmtime(q), os.path.getsize(q)]
                for q in (f'{ROADS_DIR}/plan.pkl', f'{STAGE}/net.npz', f'{WORLD}/footprints.npz')
            ]
        )
        d = dict(np.load(f)) if os.path.exists(f) else {}
        if str(d.pop('key', '')) != key:
            s.sample(n, plan, B)
            d = {k: v for k, v in vars(s).items() if isinstance(v, np.ndarray)}
            np.savez(f, key=np.array(key), **d)
        vars(s).update(d)
        order = np.argsort(s.e, kind='stable')
        cut_ = np.searchsorted(s.e[order], np.arange(len(n.edges) + 1))
        s.rows = lambda e: order[cut_[e] : cut_[e + 1]]
        s.tree = cKDTree(s.p)
        s.mid = np.array([e.pair >= 0 for e in n.edges])[s.e] & (s.sg < 0)
        s.flank = s.sg * np.where(np.where(np.abs(s.t[:, 0]) > np.abs(s.t[:, 1]), s.t[:, 0], s.t[:, 1]) < 0, -1, 1)

    def sample(s, n, plan, B):
        P, N = [], []
        for g in shapely.get_parts(plan.S):
            g = shapely.geometry.polygon.orient(g, 1.0)
            for r in (g.exterior, *g.interiors):
                q = shapely.get_coordinates(r)
                S = cum(q)
                k = max(4, round(S[-1] / s.STEP))
                u = (np.arange(k) + 0.5) * S[-1] / k
                p = at(q, u, S)
                t = at(q, u + 0.4, S) - at(q, np.maximum(u - 0.4, 0), S)
                t /= np.maximum(np.hypot(*t.T), 1e-6)[:, None]
                P.append(p)
                N.append(np.c_[t[:, 1], -t[:, 0]])
        s.p, s.n = np.concatenate(P), np.concatenate(N)
        E = [e for e in n.edges if e.cls <= C_LOCAL and not e.deck and e.id in plan.length]
        lines = np.array([shapely.LineString(e.xz) for e in E], dtype=object)
        pt = shapely.points(s.p + s.n * -1.0)
        k = shapely.STRtree(lines).nearest(pt)
        s.e = np.array([e.id for e in E])[k]
        s.u = shapely.line_locate_point(lines[k], pt)
        o = shapely.get_coordinates(shapely.line_interpolate_point(lines[k], s.u))
        f = shapely.get_coordinates(shapely.line_interpolate_point(lines[k], np.maximum(s.u - 0.5, 0)))
        g = shapely.get_coordinates(shapely.line_interpolate_point(lines[k], s.u + 0.5))
        t = g - f
        d = s.p - o
        s.sg = np.where(t[:, 0] * d[:, 1] - t[:, 1] * d[:, 0] > 0, 1, -1).astype(np.int8)
        s.t = t / np.maximum(np.hypot(*t.T), 1e-6)[:, None]
        L = np.array([e.length for e in E])[k]
        ta, tb = np.array([plan.trim.get(e.id, (0.0, 0.0)) for e in E])[k].T
        s.end = np.minimum(s.u - ta, L - tb - s.u)
        s.cls = np.array([e.cls for e in E])[k]
        s.off = np.hypot(*d.T)
        i, dist = shapely.STRtree(B).query_nearest(
            shapely.points(s.p), max_distance=14.0, return_distance=True, all_matches=False
        )
        s.wall = np.full(len(s.p), 14.0)
        s.wall[i[0]] = dist
        S = Area(plan.S)
        s.strip = np.full(len(s.p), 9.0)
        for w in (6.0, 4.0, 2.5, 1.2, 0.6):
            q = s.p + s.n * w
            s.strip[S.has(*q.T)] = w
        s.drive = np.zeros(len(s.p), bool)
        s.walk = np.zeros(len(s.p), bool)
        order = np.argsort(s.e, kind='stable')
        cut_ = np.searchsorted(s.e[order], np.arange(len(n.edges) + 1))
        s.rows = lambda e: order[cut_[e] : cut_[e + 1]]
        for e, v in plan.drives.items():
            if e >= 0:
                i = s.rows(e)
                [s.drive.__setitem__(i[(s.sg[i] == g) & (np.abs(s.u[i] - u) < w + 1.4)], True) for u, g, w in v]
        for e, v in plan.cross.items():
            if e >= 0:
                i = s.rows(e)
                [s.walk.__setitem__(i[np.abs(s.u[i] - x['u']) < x['w'] / 2 + 0.9], True) for x in v]

    def near(s, p, reach=9.0):
        """Nearest sample per point: index (-1 none), signed distance behind the curb (negative: on the road)."""
        d, i = s.tree.query(p, distance_upper_bound=reach)
        ok = np.isfinite(d)
        i = np.where(ok, i, -1)
        q = s.p[i]
        return i, np.where(ok, ((p - q) * s.n[i]).sum(1), np.inf)

    def every(s, mask, gap, rng, first=0.5):
        """Samples `gap` metres apart (a number, or one per sample) along every street side, only where mask holds."""
        i = np.flatnonzero(mask)
        o = np.lexsort((s.u[i], s.sg[i], s.e[i]))
        i = i[o]
        g = np.broadcast_to(gap, len(s.p))[i]
        out = []
        last = None
        free = -1e9
        for j, e, sg, u, w in zip(i.tolist(), s.e[i].tolist(), s.sg[i].tolist(), s.u[i].tolist(), g.tolist()):
            if (e, sg) != last:
                last = (e, sg)
                free = u + rng.random() * w * first
            if u >= free:
                out.append(j)
                free = u + w * rng.uniform(0.85, 1.15)
        return np.array(out, int)


class Kit:
    """Everything placed so far. put() keeps a thing only where it stands clear of the pavement, of walls and of what is already there."""

    def __init__(s, n, plan, H):
        s.n, s.plan, s.H = n, plan, H
        s.B, _ = footprints()
        s.btree = shapely.STRtree(s.B)
        lanes = [
            shapely.LineString(e.xz).buffer(e.width / 2 + 0.1, cap_style='flat')
            for e in n.edges
            if C_LOCAL < e.cls <= C_AISLE and not e.deck
        ]
        s.road = Area(plan.S)
        s.lanes = shapely.STRtree(np.array(lanes, dtype=object))
        s.rows = collections.defaultdict(list)
        s.xy, s.r = [np.zeros((0, 2))], [np.zeros(0)]
        s.trees, s.wires, s.stalls = [], [], []
        s.lost = collections.Counter()
        s.big = None
        s.region = shapely.buffer(REGION, -1.0)
        shapely.prepare(s.region)
        s.M = Models()
        s.ground = Cover()
        s.paths = s.rails = (
            None  # paths: Driven; rails: points on every streetcar track, kept clear like a thing of 1.15 m
        )

    # ---- tests
    def off_road(s, p, d, lanes=True):
        g = shapely.points(p)
        ok = np.ones(len(p), bool)
        ok[s.road.tree.query(g, predicate='dwithin', distance=d)[0]] = False
        if lanes:
            ok[s.lanes.query(g, predicate='dwithin', distance=max(np.min(d) - 0.2, 0.01))[0]] = False
        return ok

    def off_wall(s, p, d):
        ok = np.ones(len(p), bool)
        ok[s.btree.query(shapely.points(p), predicate='dwithin', distance=d)[0]] = False
        return ok

    def dodge(s, p, n, r, road=0.15, far=1.6):
        """Posts of radius r that must stand somewhere: moved along n, away from the road, until they are clear of the pavement and of every lane that cuts the corner."""
        p = np.asarray(p, float).reshape(-1, 2).copy()
        n = np.broadcast_to(n, p.shape)
        for _ in range(round(far / 0.2)):
            bad = ~(s.paths.clear(p, r, s.H(*p.T)) & s.off_road(p, r + road))
            if not bad.any():
                break
            p[bad] += n[bad] * 0.2
        return p

    def free(s, q, r, slack=0.05):
        """Clear of everything placed before. Most of it sits in one big index, the latest additions in a small one."""
        if sum(map(len, s.r)) > 1500 or s.big is None:
            xy, R = ([] if s.big is None else [s.big[1]]) + s.xy, ([] if s.big is None else [s.big[2]]) + s.r
            xy, R = np.concatenate(xy), np.concatenate(R)
            s.big = cKDTree(xy), xy, R
            s.xy, s.r = [], []
        ok = np.ones(len(q), bool) if s.rails is None else s.rails.query(q)[0] > r + 1.15
        new = [(cKDTree(np.concatenate(s.xy)), None, np.concatenate(s.r))] if s.xy else []
        for tree, _, R in (s.big, *new):
            if len(R):
                d, i = tree.query(q, k=8, distance_upper_bound=float(np.max(r) + R.max()))
                ok &= ~(d + slack < np.asarray(r).reshape(-1, 1) + np.r_[R, 0.0][i]).any(1)
        return ok

    def block(s, p, r):
        s.xy.append(np.asarray(p, float).reshape(-1, 2))
        s.r.append(np.broadcast_to(np.asarray(r, float), len(s.xy[-1])).copy())

    # ---- placing
    def put(
        s,
        name,
        p,
        yaw,
        pv=None,
        a=0,
        b=0,
        y=None,
        road=0.3,
        wall=0.15,
        free=True,
        lanes=True,
        room=None,
        path=True,
        own=True,
        look=None,
    ):
        """name: type; p [n, 2]; yaw. road, wall, path: clearance of every circle of the model from pavement, walls and the middle of lanes, None = no test, path True = the room each lane wants. free: must fit between what stands there (None: it stays where it is and only later things give way, False: it takes no room at all).
        own: things of this call must not touch each other (False: panels of a row). look: wanted variant. -> mask of what was kept"""
        p = np.asarray(p, float).reshape(-1, 2)
        n = len(p)
        yaw = np.broadcast_to(np.asarray(yaw, float), n)
        if not n:
            return np.zeros(0, bool)
        if look is not None:
            pv = s.M.seeds(name, look, p)
        C = np.array(room or REACH[name], float)
        m = len(C)
        f, x = fwd(yaw), side(yaw)
        q = (p[:, None] + x[:, None] * C[None, :, :1] - f[:, None] * C[None, :, 1:2]).reshape(-1, 2)
        r = np.tile(C[:, 2], n)
        ok = shapely.contains_xy(s.region, *q.T).reshape(n, m).all(1)
        Y = s.H(*p.T) if y is None else np.broadcast_to(np.asarray(y, float), n)
        for why, test in (
            ('road', road is not None and (lambda: s.off_road(q, r + road, lanes))),
            (
                'path',
                path is not None
                and s.paths
                and (lambda: s.paths.clear(q, r, np.repeat(Y, m), None if path is True else path)),
            ),
            ('wall', wall is not None and (lambda: s.off_wall(q, r + wall))),
            ('taken', free and (lambda: s.free(q, r))),
        ):
            if test:
                o = test().reshape(n, m).all(1)
                s.lost[name, why] += int((ok & ~o).sum())
                ok &= o
        if free and own and ok.sum() > 1:  # among themselves: first come, first served
            k = np.flatnonzero(ok)
            own = np.repeat(np.arange(len(k)), m)
            Q = q.reshape(n, m, 2)[k].reshape(-1, 2)
            rr = np.tile(C[:, 2], len(k))
            pairs = cKDTree(Q).query_pairs(2 * C[:, 2].max(), output_type='ndarray')
            if len(pairs):
                i, j = pairs.T
                hit = (own[i] != own[j]) & (np.hypot(*(Q[i] - Q[j]).T) < rr[i] + rr[j])
                bad = np.zeros(len(k), bool)
                for u, v in sorted({(max(x), min(x)) for x in zip(own[i[hit]].tolist(), own[j[hit]].tolist())}):
                    bad[u] |= not bad[v]
                ok[k[bad]] = False
                s.lost[name, 'taken'] += int(bad.sum())
        k = np.flatnonzero(ok)
        if len(k):
            pick = lambda v: np.broadcast_to(np.asarray(v), n)[k]
            h = (
                hash2(np.round(p[k, 0] * 100).astype(int), np.round(p[k, 1] * 100).astype(int))
                if pv is None
                else u32(pick(pv))
            )
            s.rows[name].append(np.c_[p[k, 0], Y[k], p[k, 1], yaw[k], h, pick(a), pick(b)])
            if free is not False:
                K = np.repeat(ok, m)
                s.block(q[K], r[K])
        return ok

    def tree(s, p, sp, h, r, trunk=0.25, road=0.45, wall=0.5, free=True, y=None):
        """Trees: species index, height, crown radius."""
        p = np.asarray(p, float).reshape(-1, 2)
        rr = np.broadcast_to(trunk, len(p))
        Y = s.H(*p.T) if y is None else np.asarray(y, float)
        ok = shapely.contains_xy(s.region, *p.T) & s.paths.clear(p, rr, Y)
        if road is not None:
            ok &= s.off_road(p, rr + road)
        if wall is not None:
            ok &= s.off_wall(p, rr + wall)
        if free:
            ok &= s.free(p, rr + 0.25)
        ok[ok] = ~np.isin(s.ground(p[ok]), PAVED)  # nor out of the asphalt of a yard or a parking lot
        k = np.flatnonzero(ok)
        s.trees.append(
            np.c_[
                p[k, 0],
                Y[k],
                p[k, 1],
                np.broadcast_to(h, len(p))[k],
                np.broadcast_to(r, len(p))[k],
                np.broadcast_to(sp, len(p))[k],
            ]
        )
        s.block(p[k], rr[k])
        return ok

    def nearest_tree(s, p):
        return cKDTree(np.concatenate(s.trees)[:, [0, 2]]).query(p) if s.trees else (np.full(len(p), 1e9), None)

    def wire(s, a, b, kind):
        """a, b [n, 4] x y z yaw; nothing between poles that stand side by side"""
        if len(a):
            q = np.c_[a, b, np.full(len(a), kind)]
            s.wires.append(q[np.linalg.norm(q[:, :3] - q[:, 4:7], axis=1) > 2.0])

    def stall(s, p, yaw):
        p = np.asarray(p, float).reshape(-1, 2)
        s.stalls.append(np.c_[p[:, 0], s.H(p[:, 0], p[:, 1]), p[:, 1], np.broadcast_to(yaw, len(p))])

    # ---- output
    def write(s, folder, tiles):
        """One file per tile with the arrays of docs/modules/world-format.md. Heights are those of the terrain; pack_city.py sets everything on the finished mesh."""
        os.makedirs(folder, exist_ok=True)
        A = np.concatenate([np.c_[np.full(len(q), PROP[k]), q] for k, v in s.rows.items() for q in v])
        T = np.concatenate(s.trees) if s.trees else np.zeros((0, 6))
        W = np.concatenate(s.wires) if s.wires else np.zeros((0, 9))
        K = np.concatenate(s.stalls) if s.stalls else np.zeros((0, 4))
        key = lambda x, z: np.floor(x / TILE).astype(int) * 4096 + np.floor(z / TILE).astype(int)
        ka, kt, kw, kk = key(A[:, 1], A[:, 3]), key(T[:, 0], T[:, 2]), key(W[:, 0], W[:, 2]), key(K[:, 0], K[:, 2])
        num = 0
        for ix, iz in tiles:
            k = ix * 4096 + iz
            a, t, w, q = A[ka == k], T[kt == k], W[kw == k], K[kk == k]
            a = a[np.argsort(a[:, 0], kind='stable')]
            f = np.float32
            num += len(a)
            d = {
                'pt': a[:, 0].astype(np.uint16),
                'pp': a[:, 1:5].astype(f),
                'pv': u32(a[:, 5]),
                'pn': u32(a[:, 6]) | u32(a[:, 7]) << np.uint32(16),
                'tt': t[:, 5].astype(np.uint8),
                'tp': t[:, :5].astype(f),
                'wl': w[:, :8].astype(f),
                'wk': w[:, 8].astype(np.uint8),
                'kp': q.astype(f),
            }
            fn = f'{folder}/{ix}_{iz}.npz'
            if os.path.exists(fn):  # untouched tiles keep their time stamp, so they are not packed again
                try:
                    old = np.load(fn)
                    same = all(np.array_equal(old[k], v) for k, v in d.items())
                except Exception:
                    same = False
                if same:
                    continue
            np.savez_compressed(fn + '.tmp.npz', **d)
            os.replace(fn + '.tmp.npz', fn)
        return num, len(T), len(W), len(K)
