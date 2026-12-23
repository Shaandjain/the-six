"""Fast extraction of the City of Toronto 3D Massing shapefile (3.2M polygons, 2 GB)
into a compact regional .npz, using memory-mapped record headers.
Source: City of Toronto Open Data, "3D Massing" 2026, Open Government Licence - Toronto."""

import struct, sys, time
import numpy as np

sys.path.insert(0, 'tools/city')
import proj

B = '.cache/raw/city/massing/3DMassingShapefile_2026_WGS84'
t0 = time.time()
shx = np.fromfile(B + '.shx', dtype='>i4', offset=100).reshape(-1, 2)
off = shx[:, 0].astype(np.int64) * 2
shp = np.memmap(B + '.shp', dtype=np.uint8, mode='r')
n = len(off)
# bbox of each record lives 12 bytes after the record header start (8 hdr + 4 type)
bb = np.empty((n, 4), np.float64)
CH = 400_000
for i in range(0, n, CH):
    o = off[i : i + CH, None] + 12 + np.arange(32)[None, :]
    bb[i : i + CH] = np.ascontiguousarray(shp[o]).view('<f8').reshape(-1, 4)
lat0, lon0 = proj.merc2ll(bb[:, 0], bb[:, 1])
lat1, lon1 = proj.merc2ll(bb[:, 2], bb[:, 3])
region = (lon1 > -79.447) & (lon0 < -79.328) & (lat1 > 43.608) & (lat0 < 43.694)
print('records', n, 'in region', int(region.sum()), f'{time.time() - t0:.1f}s', flush=True)

f = open(B + '.dbf', 'rb')
h = f.read(32)
cnt, hl, rl = struct.unpack('<IHH', h[4:12])
dbf = np.memmap(B + '.dbf', dtype=np.uint8, mode='r', offset=hl, shape=(cnt * rl,)).reshape(cnt, rl)


def col(idx, o, L):
    return np.ascontiguousarray(dbf[idx, o : o + L]).view(f'S{L}').ravel()


def fcol(idx, o, L):
    s = np.char.strip(col(idx, o, L))
    s[s == b''] = b'nan'
    return s.astype(np.float64)


# far skyline: tall buildings anywhere in the city (oriented box approximations later)
hall = np.empty(n)
for i in range(0, n, CH):
    hall[i : i + CH] = fcol(slice(i, min(n, i + CH)), 73, 31)
area = (bb[:, 2] - bb[:, 0]) * (bb[:, 3] - bb[:, 1])
far = (~region) & (hall > 45) & (area > 250)
print('heights read', f'{time.time() - t0:.1f}s', 'far tall', int(far.sum()), flush=True)


def polys(idx):
    pts, starts, owner = [], [0], []
    for k, i in enumerate(idx):
        o = off[i] + 8 + 4 + 32
        np_, npt = struct.unpack('<ii', shp[o : o + 8].tobytes())
        parts = np.frombuffer(shp[o + 8 : o + 8 + 4 * np_].tobytes(), '<i4')
        P = np.frombuffer(shp[o + 8 + 4 * np_ : o + 8 + 4 * np_ + 16 * npt].tobytes(), '<f8').reshape(-1, 2)
        la, lo = proj.merc2ll(P[:, 0], P[:, 1])
        x, z = proj.ll2w(la, lo)
        W = np.stack([x, z], 1).astype(np.float32)
        e = list(parts[1:]) + [npt]
        for a, b in zip(parts, e):
            pts.append(W[a:b])
            starts.append(starts[-1] + (b - a))
            owner.append(k)
    return np.concatenate(pts), np.array(starts, np.int32), np.array(owner, np.int32)


for name, mask in (('region', region), ('far', far)):
    idx = np.nonzero(mask)[0]
    P, S, O = polys(idx)
    np.savez_compressed(
        f'.cache/stage/massing_{name}.npz',
        pts=P,
        starts=S,
        owner=O,
        id=np.char.strip(col(idx, 1, 11)).astype(np.int64),
        base=fcol(idx, 42, 31).astype(np.float32),
        height=hall[idx].astype(np.float32),
        src=col(idx, 12, 30),
    )
    print(name, len(idx), 'polys', len(S) - 1, 'rings', len(P), 'pts', f'{time.time() - t0:.1f}s', flush=True)
