"""One row per building in .cache/stage/buildings.npz: the records of all tiles in global order, then the far skyline.
Strings are a JSON list in the array `strings` (0 = empty); `name`, `street` and the storefront names `sn` index it.
Once every building of the plan has its mesh, the new tile files replace the published ones in .cache/stage/tiles and the new far.npz the old one, so that meshes and records there always belong together."""

import glob, json, os, pickle
import numpy as np
import buildings_lib as lib, config as c
from buildings_lib import CLS, Clock
from buildings_streets import Sections, report
from buildings_tiles import strings

F32 = 'base height cx cz ax az ex ez eave plinth gf fh fx fz'.split()
U8 = 'cls levels era wall hood'.split()
U32 = 'seed flags name street row cid'.split()
U16 = 'num year'.split()


def shops(U):
    """{building: [(width, storefront class, has a name)]}"""
    out = {}
    for f in lib.meshes(U).values():
        d = np.load(f) if f else {}
        for b, p, n in zip(d['sb'].tolist(), d['sp'], d['sn'].tolist()) if 'sb' in d else ():
            out.setdefault(b, []).append((float(p[5]), int(p[7]), n > 0))
    return out


def run():
    t = Clock()
    U = lib.load('plan')
    S = strings(U)
    sid = {s: k for k, s in enumerate(S)}
    n = len(U)
    have = np.zeros(n, bool)
    A = {
        **{k: np.zeros(n, np.float32) for k in F32},
        **{k: np.zeros(n, np.uint8) for k in U8},
        **{k: np.zeros(n, np.uint32) for k in U32},
        **{k: np.zeros(n, np.uint16) for k in U16},
    }
    for i, u in enumerate(U):  # rough row for tiles that are not built yet
        for k, v in dict(
            base=np.nan_to_num(u['ground']),
            height=u['H'],
            cx=u['c'][0],
            cz=u['c'][1],
            ax=u['M'][0, 0],
            az=u['M'][0, 1],
            ex=u['e'][0],
            ez=u['e'][1],
            eave=u['H'],
            gf=4.0,
            fh=3.2,
            fx=u['front'][0],
            fz=u['front'][1],
            cls=CLS[u['class']],
            levels=max(1, round(u['H'] / 3.2)),
            era=u['era'],
            wall=u['wall'],
            hood=u['hood'],
            seed=u['seed'],
            flags=u['flags'],
            name=sid[u['name']],
            street=sid[u['street']],
            num=min(u['num'], 65535),
            row=u['grp'],
            cid=u.get('cid', 0),
            year=u.get('year') or 0,
        ).items():
            A[k][i] = v
    for f in glob.glob(f'{lib.REC}/*.pkl'):
        for i, r in pickle.load(open(f, 'rb')):
            have[i] = True
            for k, v in r.items():
                A[k][i] = v
    far = f'{lib.OUT}/far_records.npz'
    if os.path.exists(far):
        d = np.load(far)
        A = {
            k: np.r_[v, d[k].astype(v.dtype) if k in d.files else np.zeros(len(d['cx']), v.dtype)] for k, v in A.items()
        }
    done = have.all() and os.path.exists(far)
    out = f'{c.STAGE}/buildings.npz' if done else f'{lib.OUT}/buildings.npz'
    np.savez_compressed(out, strings=np.array(json.dumps(S)), **A)
    if done:
        now = {f'{x}_{z}.bld.npz' for x, z in lib.meshes(U)}
        [os.remove(f) for f in glob.glob(f'{c.TILES_DIR}/*.bld.npz') if os.path.basename(f) not in now]
        [os.replace(f, f'{c.TILES_DIR}/{os.path.basename(f)}') for f in glob.glob(f'{lib.MESH}/*.npz')]
        if os.path.exists(f'{lib.OUT}/far_new.npz'):
            os.replace(f'{lib.OUT}/far_new.npz', f'{lib.OUT}/far.npz')
        if os.path.exists(f'{lib.OUT}/buildings.npz'):
            os.remove(f'{lib.OUT}/buildings.npz')
    if have.all():
        report(U, Sections(), shops(U))
    t(
        'records',
        len(A['cx']),
        'far',
        len(A['cx']) - n,
        'strings',
        len(S),
        'published'
        if done
        else f'NOT published, {n - have.sum()} buildings without a mesh, far stage {"done" if os.path.exists(far) else "missing"}',
    )
