"""Aero and trim parts of the car, from data/car/curves.json and points.json. One command rebuilds everything:
  .cache/venv/bin/python tools/car/parts/aero.py [--only wing,front,side,rear] [--out file.npz]
writes .cache/car/parts/aero.npz (Mesh of common.py + 'group' per triangle + 'groups' names) and data/car/aero.json (hinge of the flap, number plate, mesh pattern, triangles per group)."""

import argparse, importlib, json, os, sys, time
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from aero_kit import *

MODULES = ('wing', 'front', 'side', 'rear')


def check(pieces):
    """closed pieces must have a positive volume: finds faces that look inwards"""
    for name, g in pieces:
        w = weld(g.v)[g.f]
        w = w[(w[:, 0] != w[:, 1]) & (w[:, 1] != w[:, 2]) & (w[:, 0] != w[:, 2])]
        e = np.sort(np.concatenate([w[:, [0, 1]], w[:, [1, 2]], w[:, [2, 0]]]), 1)
        _, n = np.unique(e, axis=0, return_counts=True)
        p = g.v[g.f] - g.v.mean(0)
        vol = np.einsum('ij,ij->i', p[:, 0], np.cross(p[:, 1], p[:, 2])).sum() / 6
        if (n == 2).all() and vol < 0:
            print(f'  inside out: {name} {g.slot} at {np.round(g.v.mean(0), 3)}')
        if (n > 2).any():
            print(
                f'  edges with more than two faces: {name} {g.slot} at {np.round(g.v.mean(0), 3)}: {int((n > 2).sum())}'
            )


def save(m, tri, names, file):
    m.save(file)
    d = dict(np.load(file))
    np.savez(file, **d, group=tri, groups=np.array(names))


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--only', default=','.join(MODULES))
    ap.add_argument('--out', default=path('.cache', 'car', 'parts', 'aero.npz'))
    a = ap.parse_args()
    t = time.time()
    pieces, info = [], {}
    for k in a.only.split(','):
        try:
            mod = importlib.import_module('aero_' + k)
        except ModuleNotFoundError as e:
            if e.name != 'aero_' + k:
                raise
            continue
        pieces += mod.build()
        info.update(getattr(mod, 'INFO', {}))
    check(pieces)
    m, tri, names = finish(pieces)
    save(m, tri, names, a.out)
    n = {g: int((tri == i).sum()) for i, g in enumerate(names)}
    if a.only == ','.join(MODULES):
        json.dump(
            {
                'about': 'written by tools/car/parts/aero.py: hinge of the flap (up = radians that lift the trailing edge from flat to high downforce), place of the number plate, pattern of the mesh_black slot in uv metres, triangles per group',
                **info,
                'triangles': n,
            },
            open(os.path.join(DATA, 'aero.json'), 'w'),
            indent=1,
        )
    print(f'{len(m.f)} triangles, {len(m.v)} vertices, {time.time() - t:.1f} s')
    print('  ' + ', '.join(f'{k} {v}' for k, v in n.items()))
