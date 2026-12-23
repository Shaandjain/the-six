"""Photo and model side by side, from the solved cameras, with the measured guide body as surroundings. Software renderer of eval.py: no Blender, a second per picture.
  .cache/venv/bin/python tools/car/parts/aero_preview.py out.png[,out2.png ...] SPEC SPEC / SPEC ... [--cols 1] [--mesh .cache/car/parts/aero.npz] [--only wing,flap] [--without lid] [--look photo|clay|zebra|paint] [--third edges] [--bare]
SPEC is a place as in aero_crop.py (144@up_apex:.25x.2,900[,gamma]) or a free view v@x/y/z:azimuth,elevation,distance,width[,height[,focal]] (azimuth 0 = from ahead, 90 = from the car's right).
Groups of the model that are not built are simply missing; the guide body has the measured openings cut out so that the inserts show."""

import argparse, os, sys
import numpy as np, cv2

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from common import *
import eval as ev, aero_crop as ac

OUT = path('.cache', 'car', 'parts', 'aero_work')
HEX = dict(pitch=0.008, wire=0.0014)  # honeycomb mesh: distance of the cell centres and width of the wire


def cut_skin(m, holes):
    """guide skin (its uv are the unrolled coordinates s, a) without the regions inside the closed curves [(right-hand curve, sides)]"""
    import shapely, cal

    def flat(q):
        s, a, _ = cal.Skin.coords(q)
        return np.stack([s, a], 1)

    V, F, N, U, M, o = [m.v.astype(float)], [], [m.n.astype(float)], [m.uv.astype(float)], [], len(m.v)
    f, mat = m.f.astype(int), m.mat
    for q, sides in holes:
        poly = shapely.make_valid(shapely.Polygon(flat(q)))
        shapely.prepare(poly)
        v, n, u = np.concatenate(V), np.concatenate(N), np.concatenate(U)
        c = v[f].mean(1)
        sd = np.zeros(len(f), bool)
        for s in sides:
            sd |= c[:, 0] * s > 0
        T = shapely.polygons(u[f])
        ok = shapely.is_valid(T) & sd
        hit = ok & shapely.intersects(poly, T)
        full = hit & shapely.contains(poly, T)
        part = np.flatnonzero(hit & ~full)
        nf, nm = [f[~hit]], [mat[~hit]]
        for i in part:
            d = shapely.difference(T[i], poly)
            for g in getattr(d, 'geoms', [d]):
                if g.geom_type != 'Polygon' or g.area < 1e-10:
                    continue
                for t in shapely.constrained_delaunay_triangles(g).geoms:
                    p = np.array(t.exterior.coords)[:3]
                    A = np.linalg.solve(np.vstack([u[f[i]].T, np.ones(3)]), np.vstack([p.T, np.ones(3)])).T
                    X = A @ v[f[i]]
                    w = np.cross(X[1] - X[0], X[2] - X[0]) @ np.cross(v[f[i, 1]] - v[f[i, 0]], v[f[i, 2]] - v[f[i, 0]])
                    k = [0, 1, 2] if w >= 0 else [0, 2, 1]
                    V.append(X[k])
                    N.append(A[k] @ n[f[i]])
                    U.append(p[k])
                    nf.append(np.array([[o, o + 1, o + 2]]))
                    nm.append(mat[i : i + 1])
                    o += 3
        f, mat = np.concatenate(nf), np.concatenate(nm)
    return Mesh(np.concatenate(V), f, np.concatenate(N), np.concatenate(U), mat, m.names)


def context(fresh=False):
    """guide body with openings, tyres; kept in a file until the measured curves change"""
    file = os.path.join(OUT, 'context.npz')
    src = [os.path.join(DATA, 'curves.json'), os.path.join(DATA, 'guide', 'skin.npz')]
    if not fresh and os.path.exists(file) and os.path.getmtime(file) > max(os.path.getmtime(x) for x in src):
        return Mesh.load(file)
    C = Curves()
    skin = Mesh.load(src[1])
    rev = lambda n: C[n][::-1]
    half = C['mesh']
    vent = np.concatenate([C['vent_in'], C['vent_front'], rev('vent_out'), rev('vent_rear')])
    holes = [
        (C['louvre'], (1, -1)),
        (C['intake'], (1, -1)),
        (vent, (1, -1)),
        (np.concatenate([half, half[-1:], half[:1]]), (1, -1)),
    ]
    m = Mesh.join([cut_skin(skin, holes), Mesh.load(path('data', 'car', 'guide', 'tyres.npz'))])
    m.save(file)
    return m


def wires(m, pitch=HEX['pitch'], w=HEX['wire']):
    """mesh_black faces as real wires (thin flat ribbons), from their uv in metres: only for pictures, the game draws the pattern in its shader. Rows of cells run along v"""
    from scipy.interpolate import LinearNDInterpolator
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components

    if 'mesh_black' not in m.names:
        return m
    k = m.names.index('mesh_black')
    sel = m.mat == k
    rest = Mesh(m.v, m.f[~sel], m.n, m.uv, m.mat[~sel], m.names)
    f = m.f[sel].astype(int)
    if not len(f):
        return m
    n = len(m.v)
    comp = connected_components(
        coo_matrix((np.ones(len(f) * 2), (np.r_[f[:, 0], f[:, 1]], np.r_[f[:, 1], f[:, 2]])), (n, n)), False
    )[1]
    parts = [rest]
    h = pitch * 0.75**0.5
    for c in np.unique(comp[f[:, 0]]):
        i = np.flatnonzero(comp == c)
        u = m.uv[i].astype(float)
        lo, hi = u.min(0), u.max(0)
        if len(i) < 3:
            continue
        P = LinearNDInterpolator(u, np.concatenate([m.v[i], m.n[i]], 1))
        a, b = np.meshgrid(
            np.arange(np.floor(lo[1] / pitch) - 1, np.ceil(hi[1] / pitch) + 2),
            np.arange(np.floor(lo[0] / h) - 1, np.ceil(hi[0] / h) + 2),
        )
        cx = np.stack([b * h, (a + 0.5 * (b % 2)) * pitch], -1).reshape(-1, 2)
        r = pitch / 3**0.5
        seg = []
        for q in (0, 1, 2):
            g = np.radians(60 * q + np.array([0.0, 60.0]))
            seg.append(np.stack([cx + r * np.array([np.cos(g[j]), np.sin(g[j])]) for j in (0, 1)], 1))
        s = np.concatenate(seg)
        t = unit_(s[:, 1] - s[:, 0])
        d = np.stack([-t[:, 1], t[:, 0]], 1) * w / 2
        q = np.stack([s[:, 0] - d, s[:, 1] - d, s[:, 1] + d, s[:, 0] + d], 1).reshape(-1, 2)
        X = P(q).reshape(-1, 4, 6)
        X = X[~np.isnan(X).any((1, 2))]
        e = np.arange(len(X))[:, None] * 4
        parts.append(
            Mesh(
                X[..., :3].reshape(-1, 3),
                np.concatenate([e + [0, 1, 2], e + [0, 2, 3]]),
                X[..., 3:].reshape(-1, 3),
                None,
                0,
                ['mesh_black'],
            )
        )
    return Mesh.join(parts)


def unit_(v):
    return v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-12)


def load_part(file, only=(), without=()):
    """-> function(photo id) -> Mesh of the chosen groups with the flap as it stands in that photo"""
    import json

    d = np.load(file)
    m = Mesh.load(file)
    names = [str(x) for x in d['groups']]
    g = d['group']
    keep = np.array(
        [(not only or any(n.startswith(o) for o in only)) and not any(n.startswith(o) for o in without) for n in names]
    )
    info = load('aero')['flap'] if os.path.exists(os.path.join(DATA, 'aero.json')) else None
    ph = load('photos')
    fl = names.index('flap') if 'flap' in names else -1

    def get(k, up=False):
        ok = keep[g]
        v, n = m.v.copy(), m.n.copy()
        if info and fl >= 0 and (up or ph.get(k, {}).get('flap') == 'up'):
            i = np.unique(m.f[g == fl])
            R = rodrigues(np.array(info['axis'], float) * -info['up'])
            v[i] = (v[i] - info['pivot']) @ R.T + info['pivot']
            n[i] = n[i] @ R.T
        return Mesh(v, m.f[ok], n, m.uv, m.mat[ok], m.names)

    return get


def look(spec, part, ctx, kind='photo', third='', scale=1.0):
    """-> pictures [photo, model(, edges)] for one place; free views have no photo"""
    if spec.startswith('v@'):
        t, r = spec[2:].split(':')
        r = [float(x) for x in r.split(',')]
        w = int(r[3])
        h = int(r[4]) if len(r) > 4 else int(w * 0.7)
        cam = ev.aim(ev.orbit(ac.place(t), r[0], r[1], r[2]), ac.place(t), r[5] if len(r) > 5 else 2.0, w, h)
        mm = part('', False)
        mm = Mesh.join([wires(mm)] + ([ctx] if ctx else []))
        im = ev.picture(cam, mm, [kind])[kind]
        ev.text(im, spec, 6, h - 8, size=0.4)
        return [im]
    k, (x0, y0, x1, y1), s, extra = ac.parse(spec)
    im, cam = ac.source(k)
    H, W = im.shape[:2]
    x0, y0, x1, y1 = max(0, x0), max(0, y0), min(W, x1), min(H, y1)
    ph = ac.crop(spec)
    c = cam.crop(x0, y0, x1, y1, s)
    c.w, c.h = ph.shape[1], ph.shape[0]
    mm = part(k)
    mm = Mesh.join([wires(mm)] + ([ctx] if ctx else []))
    paint = tuple(load('photos')[k].get('paint', (0.8, 0.8, 0.8)))
    pic, (car, border, crease) = ev.picture(c, mm, [kind], paint, want_lines=True)
    md = ac.tone(pic[kind], extra) if kind == 'photo' else pic[kind]
    out = [ph, md]
    if third:
        own = ev.Shot(c, part(k), 2)
        ov = (ph * 0.7).astype(np.uint8)
        b, cr = own.lines()
        ev.ink(ov, cr, (0, 220, 255), 0.7)
        ev.ink(ov, b, (255, 220, 0), 0.9)
        ev.ink(ov, ev.rim(own.mask), (60, 60, 255))
        out.append(ov)
    return out


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('out')
    ap.add_argument('specs', nargs='+')
    ap.add_argument('--cols', type=int, default=1)
    ap.add_argument('--mesh', default=path('.cache', 'car', 'parts', 'aero.npz'))
    ap.add_argument('--only', default='')
    ap.add_argument('--without', default='')
    ap.add_argument('--look', default='photo')
    ap.add_argument('--third', default='')
    ap.add_argument('--bare', action='store_true')
    a = ap.parse_args()
    from concurrent.futures import ThreadPoolExecutor

    cv2.setNumThreads(2)
    os.makedirs(OUT, exist_ok=True)
    part = load_part(a.mesh, [x for x in a.only.split(',') if x], [x for x in a.without.split(',') if x])
    ctx = None if a.bare else context()
    rows = ' '.join(a.specs).split(' / ')
    for i, out in enumerate(a.out.split(',')):
        with ThreadPoolExecutor(2) as pool:
            ims = [
                x
                for r in pool.map(lambda s: look(s, part, ctx, a.look, a.third), rows[i].split())
                for x in [np.hstack([cv2.copyMakeBorder(y, 0, 0, 0, 4, cv2.BORDER_CONSTANT) for y in r])]
            ]
        out = out if '/' in out else os.path.join(OUT, out)
        im = ac.tile(ims, a.cols)
        cv2.imwrite(out, im)
        print(os.path.relpath(out, ROOT), im.shape[1::-1])
