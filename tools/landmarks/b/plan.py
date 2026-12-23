"""Measured plan of a site: roofs of the City massing coloured by height with their y, OSM outlines with way ids, a metre grid. For looking up outlines and heights, writes nothing into the game.
  .cache/venv/bin/python tools/landmarks/b/plan.py out.png x0,z0,x1,z1 [px per metre=8] [--ids 3786,2651] [--cut 30 --cut 60] [--dump]
--ids only these massing buildings   --cut y: outline of the massing at this level   --dump: print ids, roof levels and OSM outlines"""

import argparse, glob, os, sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))
from common import *
from proj import ll2w
import cv2


def buildings(x0, z0, x1, z1, ids=None):
    """(massing id, faces) of every City massing building that touches the window"""
    seen = {}
    for t in sorted(glob.glob(f'{ROOT}/.cache/stage/mp/*.npz')):
        d = np.load(t)
        v = d['v']
        if v[:, 0].max() < x0 or v[:, 0].min() > x1 or v[:, 2].max() < z0 or v[:, 2].min() > z1:
            continue
        fs, fb = d['fs'], d['fb']
        fe = np.append(fs[1:], len(v))[: len(fb)]
        c = np.stack([np.minimum.reduceat(v, fs[: len(fb)]), np.maximum.reduceat(v, fs[: len(fb)])])
        hit = (c[1, :, 0] > x0) & (c[0, :, 0] < x1) & (c[1, :, 2] > z0) & (c[0, :, 2] < z1)
        for i in np.unique(fb[hit]):
            bid = int(d['id'][i])
            if bid in seen or ids and bid not in ids:
                continue
            seen[bid] = [v[fs[g] : fe[g]].astype(float) - (0, 75, 0) for g in np.flatnonzero(fb == i)]
    return seen


def osm(x0, z0, x1, z1):
    """[(way id, tags, ring)]"""
    out = []
    for e in json.load(open(f'{ROOT}/.cache/raw/osm/buildings.json'))['elements']:
        for g, i in (
            [(e['geometry'], e['id'])]
            if e['type'] == 'way' and 'geometry' in e
            else [(m['geometry'], -e['id']) for m in e.get('members', []) if 'geometry' in m]
        ):
            x, z = ll2w(np.array([p['lat'] for p in g]), np.array([p['lon'] for p in g]))
            if x.max() > x0 and x.min() < x1 and z.max() > z0 and z.min() < z1:
                out.append((i, e.get('tags', {}), np.c_[x, z]))
    return out


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('out')
    ap.add_argument('box')
    ap.add_argument('scale', nargs='?', type=float, default=8.0)
    ap.add_argument('--ids')
    ap.add_argument('--cut', type=float, action='append', default=[])
    ap.add_argument('--dump', action='store_true')
    ap.add_argument('--noosm', action='store_true')
    a = ap.parse_args([' ' + x if x.startswith('-') and x[1:2].isdigit() else x for x in sys.argv[1:]])
    x0, z0, x1, z1 = map(float, a.box.split(','))
    k = a.scale
    ids = {int(i) for i in a.ids.split(',')} if a.ids else None
    im = np.full((int((z1 - z0) * k), int((x1 - x0) * k), 3), 245, np.uint8)
    px = lambda q: np.round((np.asarray(q, float)[:, :2] - (x0, z0)) * k * 16).astype(np.int32)
    f = cv2.FONT_HERSHEY_SIMPLEX

    def put(t, x, z, c, s=0.38):
        cv2.putText(im, t, (int((x - x0) * k), int((z - z0) * k)), f, s, (255, 255, 255), 3, cv2.LINE_AA)
        cv2.putText(im, t, (int((x - x0) * k), int((z - z0) * k)), f, s, c, 1, cv2.LINE_AA)

    B = buildings(x0, z0, x1, z1, ids)
    roofs = []
    for bid, F in B.items():
        lo = min(q[:, 1].min() for q in F)
        top = max(q[:, 1].max() for q in F)
        for q in F:
            n = np.zeros(3)
            for i in range(1, len(q) - 1):
                n += np.cross(q[i] - q[0], q[i + 1] - q[0])
            if abs(n[1]) > 0.15 * np.linalg.norm(n) and q[:, 1].max() > lo + 0.5:
                roofs.append((q[:, 1].mean(), q, bid, abs(n[1]) / 2))
        if a.dump:
            ys = [(round(q[:, 1].mean(), 1), round(ar)) for y, q, b_, ar in roofs if b_ == bid and ar > 12]
            A = np.concatenate(F)
            print(
                f'massing {bid}: x[{A[:, 0].min():.1f},{A[:, 0].max():.1f}] z[{A[:, 2].min():.1f},{A[:, 2].max():.1f}] y[{lo:.1f},{top:.1f}] roofs(y, area) {sorted(ys, reverse=True)[:14]}'
            )
    roofs.sort(key=lambda r: r[0])
    lut = cv2.applyColorMap(np.arange(256, dtype=np.uint8)[:, None], cv2.COLORMAP_TURBO)[:, 0]
    hi = max((r[0] for r in roofs), default=1)
    lo_ = min((r[0] for r in roofs), default=0)
    for y, q, bid, ar in roofs:
        c = lut[int(255 * ((y - lo_) / max(hi - lo_, 1)) ** 0.6)].astype(float) * 0.55 + 110
        cv2.fillPoly(im, [px(q[:, [0, 2]])], tuple(float(v) for v in np.clip(c, 0, 255)), cv2.LINE_AA, 4)
        cv2.polylines(im, [px(q[:, [0, 2]])], True, (90, 90, 90), 1, cv2.LINE_AA, 4)
    for y, q, bid, ar in roofs:
        if ar * k * k > 900:
            m = q.mean(0)
            put(f'{y:.1f}', m[0] - 14 / k, m[2], (0, 0, 0))
    for y in a.cut:
        for F in B.values():
            for l in section(F, y).geoms:
                cv2.polylines(im, [px(np.asarray(l.coords))], False, (0, 0, 255), 2, cv2.LINE_AA, 4)
    if not a.noosm:
        for i, t, r in osm(x0, z0, x1, z1):
            cv2.polylines(im, [px(r)], False, (200, 60, 0), 2, cv2.LINE_AA, 4)
            m = r.mean(0)
            put(
                ('r' if i < 0 else 'w') + str(abs(i)) + (' ' + t.get('name', '') if t.get('name') else ''),
                m[0] - 30 / k,
                m[1] + 12 / k,
                (200, 60, 0),
                0.33,
            )
            if a.dump:
                print(
                    f'osm {i} {t.get("name", "")} h={t.get("height", "")} min={t.get("min_height", "")} part={t.get("building:part", "")}: {" ".join(f"({x:.1f},{z:.1f})" for x, z in r)}'
                )
    st = 10 if k >= 5 else 20 if k >= 2.5 else 50
    for x in np.arange(math.ceil(x0 / st) * st, x1, st):
        cv2.line(
            im,
            (int((x - x0) * k), 0),
            (int((x - x0) * k), im.shape[0]),
            (0, 0, 0) if x % (5 * st) == 0 else (190, 190, 190),
            1,
        )
        put(f'{x:.0f}', x, z0 + 12 / k, (0, 0, 160))
    for z in np.arange(math.ceil(z0 / st) * st, z1, st):
        cv2.line(
            im,
            (0, int((z - z0) * k)),
            (im.shape[1], int((z - z0) * k)),
            (0, 0, 0) if z % (5 * st) == 0 else (190, 190, 190),
            1,
        )
        put(f'{z:.0f}', x0, z, (0, 0, 160))
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    cv2.imwrite(a.out, im)
    print(
        a.out,
        im.shape[1::-1],
        'street y at the corners and centre',
        [round(ground_y(x, z), 1) for x, z in ((x0, z0), (x1, z0), (x1, z1), (x0, z1), ((x0 + x1) / 2, (z0 + z1) / 2))],
    )
