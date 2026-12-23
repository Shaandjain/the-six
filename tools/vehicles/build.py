"""Builds the vehicle packs: geometry for three levels of detail, baked ambient occlusion, vertex cache order.

  .cache/venv/bin/python tools/vehicles/build.py sedan_mid pickup      only these models
  .cache/venv/bin/python tools/vehicles/build.py all --jobs 3          everything, three at a time (2 to 5 minutes)

Pack layout, read by src/traffic/models.ts: per module k and level l the arrays m{k}l{l}{b|g|d}{v|i} = vertices (32 B 'mesh' format) and indices of the
opaque body, the glass and the decals; nmap = normals of the smooth body (CarBody.normal_map), body.of = the model whose map is used.
meta: modules [{z0, lods: [...], wheels, doors, ...}], lamps, triangle counts."""

import argparse, os, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path[:0] = [HERE, os.path.dirname(HERE)]
import numpy as np
import pack
from core import bake_ao, calm_ao, samples, smooth_ao, vertex_buffer
from carbody import SPECS


BODY = {
    'taxi': 'sedan_mid',
    'police': 'suv_large',
    'ambulance': 'cargovan',
}  # models that share the sheet metal, and with it the normal map, of another one


def builder(name):
    """returns f(lod) -> ([Mesh per module], info), and the smooth body of a passenger car"""
    import cars

    if name in cars.CARS:
        from carbody import CarBody
        from carbuild import Car

        body = CarBody(name, cars.CARS[name])

        def f(lod):
            c = Car(body, lod)
            return [c.run()], c.info

        return f, body
    import special

    return special.BUILD[name], None


def spans(d):
    c = [0, *d.get('hinges', []), d['L']]
    return list(zip(c[:-1], c[1:]))


def build(name, out, draft=False):
    t0 = time.time()
    d = SPECS[name]
    f, body = builder(name)
    sp = spans(d)
    L = d['L']
    big = 2.0 if L > 7 else 1.0
    arrays, meta = {}, {'model': name, 'modules': [{'z0': (a + b) / 2 - L / 2, 'tris': [], 'lods': []} for a, b in sp]}
    if name in BODY:
        meta['body'] = {'of': BODY[name]}
    elif body:
        meta['body'] = {'of': name, 'size': body.map_size()}
        arrays['nmap'] = body.normal_map()
    for lod in range(3):
        meshes, info = f(lod)
        if lod == 0:  # everything opaque occludes, in the straight-line pose
            occl = np.concatenate(
                [samples(g[0], g[6], (0.03 if draft else 0.013) * big) for m in meshes for g in [m.merged('body')] if g]
            )
            meta['info'] = {k: v for k, v in info.items() if k not in ('parts', 'wheels', 'wipers')}
            for key in ('parts', 'wheels'):  # moving parts and extra wheels, given per module in design space
                for k, rows_ in enumerate(info.get(key, [])):
                    meta['modules'][k][key] = [list(map(float, r)) for r in rows_]
            if 'wipers' in info:
                w = np.array(info['wipers'], float)
                w[1:3, 2] -= (sp[0][0] + sp[0][1]) / 2
                T = meta['modules'][0].setdefault('parts', [[0.0] * 4 for _ in range(8)])
                T[4:8] = w.tolist()  # rows 4 to 7 of the part table
        for k, m in enumerate(meshes):
            zc = (sp[k][0] + sp[k][1]) / 2
            row = []
            for g, key in (('body', 'b'), ('glass', 'g'), ('decal', 'd')):
                a = m.merged(g)
                if a is None:
                    row.append(0)
                    continue
                P, N, t, uv, c, mt, I = a
                c = c.copy()
                if g == 'body':
                    ao = (
                        bake_ao(P, N, occl, 32, 0.026 * big)
                        if draft
                        else bake_ao(P, N, occl, 96 if lod == 0 else 48, 0.014 * big)
                    )
                    ao = calm_ao(P, I, smooth_ao(P, N, ao, mt & 63, 0.10 if lod == 0 else 0.3), (0.12, 0.25, 0.6)[lod])
                    c[:, 3] = np.clip(c[:, 3] / 255.0 * np.clip(ao * 1.06, 0.02, 1) ** 0.85 * 255, 0, 255)
                v, i = vertex_buffer(P - [0, 0, zc], N, t, uv, c, mt, I)
                arrays[f'm{k}l{lod}{key}v'] = v
                arrays[f'm{k}l{lod}{key}i'] = i.ravel()
                row.append(len(i))
            meta['modules'][k]['tris'].append(row)
    for h in ('head', 'tail'):
        if h in meta['info']:
            meta['info'][h] = [[p[0], p[1], p[2] - L / 2] for p in meta['info'][h]]
    size = pack.write(os.path.join(out, name + '.pack'), meta, arrays)
    nv = sum(len(a) for k, a in arrays.items() if k.endswith('v'))
    print(
        f'{name}: '
        + ' '.join(f'm{k}{m["tris"]}' for k, m in enumerate(meta['modules']))
        + f' verts {nv} pack {size / 1024:.0f} KB {time.time() - t0:.0f} s',
        flush=True,
    )


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('names', nargs='+')
    p.add_argument('--jobs', type=int, default=1)
    p.add_argument('--draft', action='store_true', help='rough ambient occlusion, for a quick look')
    p.add_argument('--out', default=os.path.join(ROOT, 'public/vehicles'))
    a = p.parse_args()
    names = list(SPECS) if a.names == ['all'] else a.names
    os.makedirs(a.out, exist_ok=True)
    if a.jobs == 1 or len(names) == 1:
        for n in names:
            build(n, a.out, a.draft)
    else:
        run, todo = [], list(names)
        while run or todo:
            while todo and len(run) < a.jobs:
                run.append(
                    subprocess.Popen(
                        [
                            sys.executable,
                            os.path.abspath(__file__),
                            todo.pop(0),
                            '--out',
                            a.out,
                            *(['--draft'] if a.draft else []),
                        ]
                    )
                )
            run = [q for q in run if q.poll() is None]
            time.sleep(0.5)
