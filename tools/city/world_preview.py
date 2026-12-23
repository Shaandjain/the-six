"""Look at the world data from above.
  world_preview.py out.png x0,z0,x1,z1 [px per metre] [layers]     window also as 'Queen/Spadina:60' (corner of two streets, half size). layers: any of roads,curb,lanes,turns,bikes,rails,park,walk,signals,props,trees,wires,stalls,names (default: all)
Props: a dot (or the circles of long things) with a tick where they look, coloured by group. Lanes: car grey-blue, shared with streetcars cyan, streetcar only magenta, bike green, parking amber dashes. Movements: straight white, left orange, right yellow, U red. Walking: sidewalk brown, crosswalk white, path olive."""

import sys
import cv2
from world_common import *

KIND = {0: (170, 130, 90), 1: (220, 60, 220), 2: (230, 200, 40), 3: (90, 200, 90), 4: (40, 170, 240)}
TURN = {0: (235, 235, 235), 1: (50, 140, 255), 2: (60, 230, 250), 3: (60, 60, 240)}
WALK = {0: (70, 110, 160), 1: (255, 255, 255), 2: (60, 140, 120), 3: (110, 140, 170)}


class Canvas:
    def __init__(s, win, k, bg=(46, 48, 50)):
        s.x0, s.z0, s.x1, s.z1 = win
        s.k = k
        s.im = np.full((round((s.z1 - s.z0) * k), round((s.x1 - s.x0) * k), 3), bg, np.uint8)

    def px(s, q):
        return np.round((np.asarray(q, float)[:, :2] - [s.x0, s.z0]) * s.k * 16).astype(np.int32)

    def see(s, q, m=10):
        q = np.asarray(q)
        return (
            q[:, 0].max() > s.x0 - m
            and q[:, 0].min() < s.x1 + m
            and q[:, 1].max() > s.z0 - m
            and q[:, 1].min() < s.z1 + m
        )

    def poly(s, q, col):
        cv2.fillPoly(s.im, [s.px(q)], col, cv2.LINE_AA, 4)

    def line(s, q, col, w=1, closed=False):
        cv2.polylines(s.im, [s.px(q)], closed, col, w, cv2.LINE_AA, 4)

    def dot(s, q, col, r=3.0):
        a = s.px(np.asarray(q)[None])[0]
        cv2.circle(s.im, (int(a[0]), int(a[1])), int(r * 16), col, -1, cv2.LINE_AA, 4)

    def text(s, q, t, col=(255, 255, 255), size=0.4):
        a = s.px(np.asarray(q)[None])[0] >> 4
        [
            cv2.putText(s.im, t, (int(a[0]), int(a[1])), 0, size, c_, w, cv2.LINE_AA)
            for c_, w in (((0, 0, 0), 3), (col, 1))
        ]

    def arrow(s, p, h, col, r=1.2):
        n = rot(h)
        s.poly([p + h * r, p - h * r * 0.6 + n * r * 0.6, p - h * r * 0.6 - n * r * 0.6], col)


def draw(out, win, k, layers, props=f'{WORLD}/props'):
    a = dict(np.load(f'{WORLD}/graph.npz'))
    st = json.load(open(f'{WORLD}/graph.json'))
    names = st['strings']
    C = Canvas(win, k)
    on = lambda n: not layers or n in layers
    F, _ = footprints()
    T = shapely.STRtree(F)
    for i in T.query(shapely.box(*win)):
        for g in getattr(F[i], 'geoms', [F[i]]):
            if g.geom_type == 'Polygon':
                C.poly(np.array(g.exterior.coords), (78, 74, 72))
    row = lambda n, i: a[n][a[n + '_at'][i] : a[n + '_at'][i + 1]][:, [0, 2]]
    n = Net.load()
    lk, lt, le = a['lane_kind'], a['lane_turn'], a['lane_edge']
    if on('roads'):
        for e in range(len(a['edge_ab'])):
            q = row('edge_pts', e)
            if C.see(q, 30):
                g = shapely.LineString(q).buffer(a['edge_width'][e] / 2, cap_style='flat')
                [
                    C.poly(np.array(h.exterior.coords), (66, 66, 66) if a['edge_cls'][e] <= C_LOCAL else (58, 62, 72))
                    for h in getattr(g, 'geoms', [g])
                    if h.geom_type == 'Polygon'
                ]
    if on('curb'):
        for g in shapely.get_parts(shapely.clip_by_rect(Plan(n).S, *win)):
            if g.geom_type == 'Polygon':
                [C.line(np.array(r.coords), (120, 120, 120), 1) for r in (g.exterior, *g.interiors)]
    if on('walk') and 'walk_pos' in a:
        W = a['walk_pos'][:, [0, 2]]
        for (i, j), kd in zip(a['walk_ab'], a['walk_kind']):
            if C.see(W[[i, j]]):
                C.line(W[[i, j]], WALK[int(kd)], 2 if kd == 1 else 1)
        for p in W:
            if win[0] < p[0] < win[2] and win[1] < p[1] < win[3]:
                C.dot(p, (60, 90, 200), 1.4)
    for i in range(len(lk)):
        q = row('lane_pts', i)
        if not C.see(q):
            continue
        con = le[i] < 0 and lk[i] != 4
        if con and (
            lk[i] == 3 and not on('bikes') or lk[i] == 1 and not on('rails') or lk[i] in (0, 2) and not on('turns')
        ):
            continue
        if not con and not on({0: 'lanes', 1: 'rails', 2: 'lanes', 3: 'bikes', 4: 'park'}[int(lk[i])]):
            continue
        C.line(q, KIND[int(lk[i])] if not con or lk[i] in (1, 3) else TURN[int(lt[i])], 1)
        if lk[i] == 4:
            L = seg_len(q).sum()
            S = cum(q)
            for u in np.arange(3.1, L - 2.9, 6.2):
                p = at(q, [u - 2.3, u + 2.3], S)
                C.line(p, KIND[4], max(1, int(1.7 * k)))
        elif not con and k >= 3:
            m = len(q) // 2
            h = unit(q[m] - q[m - 1])
            C.arrow((q[m] + q[m - 1]) / 2, h, KIND[int(lk[i])], 4 / k)
        if a['lane_stop'][i] >= 0:
            S = cum(q)
            p = at(q, [max(S[-1] - a['lane_stop'][i], 0)], S)[0]
            h = unit(q[-1] - q[-2])
            C.line([p - rot(h) * 1.4, p + rot(h) * 1.4], (60, 60, 255), 2)
    if on('signals'):
        for i, p in enumerate(a['sig_pos'][:, [0, 2]]):
            if C.see(p[None]):
                C.dot(p, (80, 230, 80), 4)
                C.text(p + 2, f'S{i} C{a["sig_time"][i][0]:.0f} o{a["sig_time"][i][1]:.0f}', (120, 255, 120), 0.38)
        for i, p in enumerate(a['node_pos'][:, [0, 2]]):
            if C.see(p[None]) and a['node_ctrl'][i] != 1:
                C.dot(p, [(200, 200, 200), 0, (40, 40, 230), (40, 120, 230), (0, 0, 0)][a['node_ctrl'][i]], 2.4)
    if on('names'):
        seen = {}
        for e in range(len(a['edge_ab'])):
            q = row('edge_pts', e)
            nm = names[a['edge_name'][e]]
            p = q[len(q) // 2]
            if nm and C.see(p[None], 0) and all(math.hypot(*(p - w)) > 180 for w in seen.get(nm, [])):
                seen.setdefault(nm, []).append(p)
                C.text(p, nm, (220, 220, 160), 0.4)
    if 'stop_pos' in a and on('signals'):
        for i, p in enumerate(a['stop_pos']):
            if C.see(p[None, [0, 2]]):
                C.dot(p[[0, 2]], (0, 0, 255), 3)
                C.arrow(p[[0, 2]], heading(p[3]), (0, 0, 255), 6 / k)
    things(C, win, k, on, props)
    cv2.imwrite(out, C.im)
    print(out, C.im.shape)


GROUP = [
    (('lamp',), (90, 230, 255)),
    (('hydro_pole', 'catenary'), (60, 110, 190)),
    (('signal',), (0, 200, 255)),
    (('sign',), (255, 255, 255)),
    (('shelter', 'bench', 'bin', 'bike', 'mail', 'relay', 'news', 'hydrant', 'pay', 'phone'), (255, 170, 80)),
    (('patio', 'hotdog', 'food'), (120, 90, 255)),
    (('cone', 'barrel', 'barrier', 'fence_con', 'hoarding'), (0, 120, 255)),
    (('fence', 'hedge', 'planter', 'tree'), (90, 190, 90)),
]


def things(C, win, k, on, folder):
    """Everything props.py placed."""
    from world_place import REACH, PROPS, fwd, side

    for ix in range(math.floor(win[0] / TILE), math.ceil(win[2] / TILE)):
        for iz in range(math.floor(win[1] / TILE), math.ceil(win[3] / TILE)):
            f = f'{folder}/{ix}_{iz}.npz'
            if not os.path.exists(f):
                continue
            d = dict(np.load(f))
            if on('trees'):
                [
                    cv2.circle(
                        C.im,
                        tuple(int(v) for v in C.px(np.array([[x, z]]))[0]),
                        int(r * k * 16),
                        (70, 150, 70),
                        1,
                        cv2.LINE_AA,
                        4,
                    )
                    for x, _, z, h, r in d['tp']
                ]
            if on('stalls'):
                [
                    C.poly(
                        np.array([p + s * 0.9 * a + t * 2.3 * b for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]),
                        (120, 100, 60),
                    )
                    for p, s, t in zip(d['kp'][:, [0, 2]], side(d['kp'][:, 3]), fwd(d['kp'][:, 3]))
                ]
            if on('wires'):
                [
                    C.line(
                        np.array([w[[0, 2]], w[[4, 6]]]),
                        [(110, 140, 200), (200, 120, 200), (230, 230, 90), (90, 90, 90)][t],
                        1,
                    )
                    for w, t in zip(d['wl'], d['wk'])
                ]
            if on('props'):
                for t, p in zip(d['pt'], d['pp']):
                    name = PROPS[t]['name']
                    col = next((c_ for q, c_ in GROUP if name.startswith(q)), (200, 200, 200))
                    o = p[[0, 2]].astype(float)
                    x, h = side(p[3:4])[0], fwd(p[3:4])[0]
                    R = REACH[name]
                    [C.dot(o + x * a - h * b, col, max(r * k, 1.8)) for a, b, r in R]
                    C.line(np.array([o, o + h * (R[0][2] + 5 / k)]), col, 1)
                    k >= 14 and C.text(o + 0.3, name, col, 0.33)


def window(w):
    if '/' not in w:
        return tuple(map(float, w.split(',')))
    (a, b), h = w.split(':')[0].split('/'), float(w.split(':')[1])
    x, z = crossing(Net.load(), a, b)
    return x - h, z - h, x + h, z + h


if __name__ == '__main__':
    draw(
        sys.argv[1],
        window(sys.argv[2]),
        float(sys.argv[3]) if len(sys.argv) > 3 else 5.0,
        set(sys.argv[4].split(',')) if len(sys.argv) > 4 else set(),
    )
