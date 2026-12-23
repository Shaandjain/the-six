"""City of Toronto 3D Massing (Multipatch, 2026) -> per-tile .npz of true 3D faces in world space.
Talks to libgdal through ctypes because the Python wrappers refuse 'Unknown Z' layers.
Usage: extract_multipatch.py list | extract_multipatch.py <layer> [...]
Output .cache/stage/mp/<layer>.npz:
  v   float32 [N,3]  world x, elevation (m above sea level), world z
  fs  int32   [F+1]  face start offsets into v (outer rings only; holes are appended as separate faces flagged in fh)
  fh  uint8   [F]    1 = hole ring of the previous outer face
  fb  int32   [F]    index into the building arrays
  id, height, src    per building
Source: City of Toronto Open Data, Open Government Licence - Toronto."""

import ctypes as C, glob, os, sys, time
import numpy as np, shapely

sys.path.insert(0, 'tools/city')
import proj

os.environ['OGR_ORGANIZE_POLYGONS'] = 'SKIP'
lib = C.CDLL(glob.glob('.cache/venv/lib/python3.12/site-packages/pyogrio/.dylibs/libgdal*.dylib')[0])
P = C.c_void_p
for n, r, a in [
    ('GDALAllRegister', None, []),
    ('GDALOpenEx', P, [C.c_char_p, C.c_uint, P, P, P]),
    ('GDALDatasetGetLayerCount', C.c_int, [P]),
    ('GDALDatasetGetLayer', P, [P, C.c_int]),
    ('GDALDatasetGetLayerByName', P, [P, C.c_char_p]),
    ('OGR_L_GetName', C.c_char_p, [P]),
    ('OGR_L_GetExtent', C.c_int, [P, P, C.c_int]),
    ('OGR_L_GetFeatureCount', C.c_longlong, [P, C.c_int]),
    ('OGR_L_GetNextFeature', P, [P]),
    ('OGR_L_ResetReading', None, [P]),
    ('OGR_F_GetGeometryRef', P, [P]),
    ('OGR_F_Destroy', None, [P]),
    ('OGR_G_WkbSize', C.c_int, [P]),
    ('OGR_G_ExportToIsoWkb', C.c_int, [P, C.c_int, P]),
    ('OGR_G_GetGeometryName', C.c_char_p, [P]),
    ('OGR_G_GetGeometryCount', C.c_int, [P]),
    ('OGR_G_GetGeometryRef', P, [P, C.c_int]),
    ('OGR_F_GetFieldIndex', C.c_int, [P, C.c_char_p]),
    ('OGR_F_GetFieldAsDouble', C.c_double, [P, C.c_int]),
    ('OGR_F_GetFieldAsString', C.c_char_p, [P, C.c_int]),
    ('OGR_G_GetPointCount', C.c_int, [P]),
    ('OGR_G_GetPoints', C.c_int, [P, P, C.c_int, P, C.c_int, P, C.c_int]),
]:
    f = getattr(lib, n)
    f.restype = r
    f.argtypes = a
lib.GDALAllRegister()
ds = lib.GDALOpenEx(b'.cache/raw/city/mp/3DMassingMultipatch_2026_WGS84.gdb', 0x04, None, None, None)


def rings(g, out):
    n = lib.OGR_G_GetGeometryName(g)
    if n in (b'POLYGON', b'TRIANGLE'):
        for i in range(lib.OGR_G_GetGeometryCount(g)):
            r = lib.OGR_G_GetGeometryRef(g, i)
            k = lib.OGR_G_GetPointCount(r)
            if k < 4:
                continue
            b = np.empty((k, 3), np.float64)
            q = b.ctypes.data
            lib.OGR_G_GetPoints(r, q, 24, q + 8, 24, q + 16, 24)
            out.append((b[:-1], i > 0))
    else:
        for i in range(lib.OGR_G_GetGeometryCount(g)):
            rings(lib.OGR_G_GetGeometryRef(g, i), out)


if sys.argv[1] == 'list':
    for i in range(lib.GDALDatasetGetLayerCount(ds)):
        l = lib.GDALDatasetGetLayer(ds, i)
        e = (C.c_double * 4)()
        lib.OGR_L_GetExtent(l, e, 0)
        la, lo = proj.merc2ll(np.array([e[0], e[1]]), np.array([e[2], e[3]]))
        print(
            lib.OGR_L_GetName(l).decode(), lib.OGR_L_GetFeatureCount(l, 0), *np.round([la[0], la[1], lo[0], lo[1]], 4)
        )
    sys.exit()
for name in sys.argv[1:]:
    t = time.time()
    l = lib.GDALDatasetGetLayerByName(ds, name.encode())
    lib.OGR_L_ResetReading(l)
    V, FS, FH, FB, ID, HT, SR = [], [0], [], [], [], [], []
    while True:
        f = lib.OGR_L_GetNextFeature(l)
        if not f:
            break
        g = lib.OGR_F_GetGeometryRef(f)
        rr = []
        if g:
            rings(g, rr)
        if rr:
            b = len(ID)
            ID.append(int(lib.OGR_F_GetFieldAsDouble(f, lib.OGR_F_GetFieldIndex(f, b'buildingid'))))
            HT.append(lib.OGR_F_GetFieldAsDouble(f, lib.OGR_F_GetFieldIndex(f, b'bldheight')))
            SR.append(lib.OGR_F_GetFieldAsString(f, lib.OGR_F_GetFieldIndex(f, b'source')) or b'')
            for p, h in rr:
                V.append(p)
                FS.append(FS[-1] + len(p))
                FH.append(h)
                FB.append(b)
        lib.OGR_F_Destroy(f)
    if not V:
        print(name, 'empty')
        continue
    A = np.concatenate(V)
    la, lo = proj.merc2ll(A[:, 0], A[:, 1])
    x, z = proj.ll2w(la, lo)
    np.savez_compressed(
        f'.cache/stage/mp/{name}.npz',
        v=np.stack([x, A[:, 2], z], 1).astype(np.float32),
        fs=np.array(FS, np.int32),
        fh=np.array(FH, np.uint8),
        fb=np.array(FB, np.int32),
        id=np.array(ID),
        height=np.array(HT, np.float32),
        src=np.array(SR),
    )
    print(
        f'{name}: {len(ID)} buildings {len(FH)} faces {len(A)} verts, elev {A[:, 2].min():.1f}..{A[:, 2].max():.1f}  {time.time() - t:.1f}s',
        flush=True,
    )
