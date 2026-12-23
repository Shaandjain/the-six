"""Cabin of the GT3 RS, built from the measured curves (data/car/curves.json) and the solved interior photos (data/car/interior.json).
  .cache/venv/bin/python tools/car/parts/interior.py [--fast] [--parts wheel,dash,...]     -> .cache/car/parts/interior.npz, interior_lod1.npz (and interior.blend without --fast)
Every moving thing is an object of its own; pivots and displays are in the npz and in interior.json."""

import importlib, json, os, subprocess, sys, time
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from interior_kit import *

OUT = path('.cache', 'car', 'parts', 'interior')
PARTS = ('wheel', 'dash', 'console', 'seats', 'doors', 'shell', 'cage')


def wheel_frame(turn=0.0):
    """car-space frame of the steering wheel: origin, x, y (up in its plane), z to the driver"""
    w = load('interior')['wheel']
    t = np.radians(w['tilt'])
    x, y, z = X, V(0, np.cos(t), -np.sin(t)), V(0, np.sin(t), np.cos(t))
    a = np.radians(turn)
    return np.array(w['centre']), x * np.cos(a) + y * np.sin(a), y * np.cos(a) - x * np.sin(a), z


def build(level, parts=PARTS, turn=0.0):
    K = Kit(level, 1.0 if level == 0 else 0.42)
    piv = {}
    for p in parts:
        try:
            mod = importlib.import_module('interior_' + p)
        except ModuleNotFoundError as e:
            if 'interior_' + p in str(e):
                print('no module', p)
                continue
            raise
        if p == 'wheel':
            o, x, y, z = wheel_frame(turn)
            with K.at(o, x, y, z):
                mod.build(K)
            piv['steering'] = dict(point=o.tolist(), axis=z.tolist(), up=y.tolist(), range=[-2.4, 2.4])
            piv.update(
                {
                    k: dict(
                        point=(o + x * v['point'][0] + y * v['point'][1] + z * v['point'][2]).tolist(),
                        axis=(x * v['axis'][0] + y * v['axis'][1] + z * v['axis'][2]).tolist(),
                        range=v['range'],
                        parent='steering',
                    )
                    for k, v in mod.PIVOTS.items()
                }
            )
        else:
            mod.build(K)
            piv.update(getattr(mod, 'PIVOTS', {}))
    m, ao, obj, names = K.done()
    return m, ao, obj, names, piv


def save(file, m, ao, obj, names, piv):
    np.savez_compressed(
        file,
        v=m.v,
        n=m.n,
        uv=m.uv,
        f=m.f,
        mat=m.mat,
        names=np.array(m.names),
        crease=m.crease,
        ao=ao,
        obj=obj,
        objects=np.array(names),
        pivots=json.dumps(piv),
    )


def count(m, obj, names):
    return {n: int((obj == i).sum()) for i, n in enumerate(names)}


if __name__ == '__main__':
    a = sys.argv[1:]
    fast = '--fast' in a
    parts = a[a.index('--parts') + 1].split(',') if '--parts' in a else PARTS
    turn = float(a[a.index('--turn') + 1]) if '--turn' in a else 0.0
    t0 = time.time()
    os.makedirs(OUT, exist_ok=True)
    for lv, f in ((0, OUT + '.npz'), (1, OUT + '_lod1.npz')):
        if lv and '--lod0' in a:
            break
        r = build(lv, parts, turn)
        save(f, *r)
        print(
            f'level {lv}: {len(r[0].f)} triangles, {len(r[0].v)} vertices, {time.time() - t0:.1f} s',
            count(r[0], r[2], r[3]),
            flush=True,
        )
