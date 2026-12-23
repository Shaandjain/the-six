"""Label map of a matched photo: what a pixel shows and whether the sun reaches it, so that photo and render can be compared surface by surface.
Buildings and shadows come from the City massing, roads and sidewalks from the ground mesh of the game, the sky from the photo itself.
0 unknown, 1 sky, 2 facade in the sun, 3 facade in the shade, 4 / 5 road, 6 / 7 sidewalk (sun / shade). Without direct sun only 1, 3, 5, 7 occur."""

import math, os, sys
import cv2, numpy as np
from PIL import Image
import geom as G, solve as S, sun

sys.path.insert(0, os.path.join(G.ROOT, 'tools'))
import pack

NAMES = {
    1: 'sky',
    2: 'facades, sun',
    3: 'facades, shade',
    4: 'road, sun',
    5: 'road, shade',
    6: 'sidewalk, sun',
    7: 'sidewalk, shade',
}
ROAD, WALK = range(0, 5), range(5, 9)  # material numbers of data/materials.json
WIDTH = 800


def game_ground(x, z, reach=260.0):
    """Ground triangles of the game around a point -> vertices [T*3,3], material [T]."""
    P, M = [], []
    for i in range(math.floor((x - reach) / 256), math.floor((x + reach) / 256) + 1):
        for j in range(math.floor((z - reach) / 256), math.floor((z + reach) / 256) + 1):
            f = f'{G.ROOT}/public/city/tiles/{i}_{j}.pack'
            if not os.path.exists(f):
                continue
            a = pack.read(f)[1]
            for v, t in (('gv', 'gi'), ('dv', 'di')):
                if v not in a:
                    continue
                q = a[v].reshape(-1, 8)
                k = a[t].reshape(-1, 3)
                p = q[:, :3].copy().view(np.float32)[k]
                n = np.hypot(p[..., 0] - x, p[..., 2] - z).min(1) < reach
                P.append(p[n])
                M.append((q[k[:, 0], 6][n] & 255).astype(int))
    return (
        (np.concatenate(P).reshape(-1, 3), np.concatenate(M)) if P else (np.zeros((0, 3), np.float32), np.zeros(0, int))
    )


def flat_scene(P):
    """A Scene of loose triangles."""
    s = object.__new__(G.Scene)
    n = len(P) // 3
    s.x = s.z = 0.0
    s._set([(P, np.full(n, 3), np.zeros(n, np.uint8), np.zeros((n, 3), np.float32), np.zeros(n, np.int64))])
    return s


def sun_cam(d, at, px=2048, res=0.25):
    """A camera 50 km away toward the sun: as good as parallel light. px * res metres wide around the point `at`."""
    return G.Cam(np.array(at) + np.array(d) * 5e4, math.atan2(d[0], d[2]), -math.asin(d[1]), 0.0, 5e4 / res, px, px)


def labels(img, v, hour, doy, sunny, sky=None, skip=(), frame=None):
    """Label map (WIDTH pixels wide) of the finished picture `img` with camera v. frame = [x, y, w, h], the part of it that shows something."""
    c = v.scaled(WIDTH, round(v.h * WIDTH / v.w)).with_(k1=0.0)
    d = sun.sun_dir(hour, doy)
    sunny = sunny and d[1] > 0.035
    f = -c.M[:, 2]
    k = 130 / max(0.2, math.hypot(f[0], f[2]))
    at = v.pos + np.array([f[0] * k, 0, f[2] * k])
    lamp = sun_cam(d, at)
    sc = G.Scene(v.pos[0], v.pos[2], 900, px=900, terrain=0, skip=skip, cams=[c, lamp] if sunny else [c])
    iz, fid, _ = sc.render(c)
    P, M = game_ground(v.pos[0], v.pos[2])
    gz, gid = flat_scene(P).render(c)[:2]
    out = np.zeros(iz.shape, np.uint8)
    wall = (fid >= 0) & (iz > gz) & (np.abs(sc.N[np.maximum(fid, 0), 1]) < 0.3)
    out[wall] = 3
    m = np.where(gid >= 0, M[np.maximum(gid, 0)] if len(M) else 0, 99)
    g = (gid >= 0) & (gz >= iz)
    out[g & np.isin(m, ROAD)] = 5
    out[g & np.isin(m, WALK)] = 7
    if sunny:
        y, x = np.nonzero(out)
        X = c.pos + c.rays(np.c_[x + 0.5, y + 0.5]) / np.maximum(iz, gz)[y, x][:, None]
        z, zf, _ = sc.render(lamp)
        lit = np.zeros(len(X), bool)
        q, dz = lamp.project(X)
        u, w = np.floor(q[:, 0]).astype(int), np.floor(q[:, 1]).astype(int)
        ok = (u >= 2) & (w >= 2) & (u < lamp.w - 2) & (w < lamp.h - 2)
        u, w = np.clip(u, 2, lamp.w - 3), np.clip(w, 2, lamp.h - 3)
        near = cv2.dilate(z, np.ones((3, 3), np.uint8))[w, u]
        far = cv2.erode(z, np.ones((3, 3), np.uint8))[w, u]
        free = lambda a: 1 / np.maximum(a, 1e-9) > dz - 0.8
        lit = free(near)
        mixed = lit != free(far)  # both answers within a quarter metre: a shadow edge, left out
        n = np.where((out[y, x] == 3)[:, None], sc.N[np.maximum(fid[y, x], 0)], np.array([0, 1, 0]))
        side = n * np.sign(np.einsum('ij,ij->i', n, c.pos - X))[:, None] @ np.array(d)
        lit &= side > 0.1
        out[y, x] = np.where(
            ~ok | (mixed & (side > 0.1)) | (np.abs(side - 0.05) < 0.05), 0, out[y, x] - lit
        )  # grazing light: left out as well
    top = (fid < 0) & (gid < 0)
    if frame:
        a, b, w, h = (round(q * c.w / v.w) for q in frame)
        band = np.ones_like(top)
        band[b : b + h, a : a + w] = False
        top[band] = False
        out[band] = 0
    s = cv2.resize(sky if sky is not None else S.sky_mask(img), (c.w, c.h), interpolation=cv2.INTER_AREA) > 200
    s &= top
    s = s if s.sum() > 0.2 * top.sum() else cv2.erode(top.astype(np.uint8), np.ones((15, 15), np.uint8)) > 0
    out[s] = 1
    # keep clear of borders: the massing is a few decimetres off and its walls are flat
    e = np.zeros_like(out)
    for k in NAMES:
        e[cv2.erode((out == k).astype(np.uint8), np.ones((5, 5), np.uint8), borderValue=1) > 0] = k
    return e


COLOUR = np.array(
    [
        [0, 0, 0],
        [120, 190, 235],
        [255, 200, 80],
        [60, 90, 160],
        [255, 255, 150],
        [60, 120, 120],
        [255, 170, 170],
        [160, 60, 160],
    ],
    np.uint8,
)  # RGB


def write(f, m):
    """Palette image: the pixel value is the label, and any viewer shows it in colours."""
    im = Image.fromarray(m, 'P')
    im.putpalette(COLOUR.ravel().tolist())
    im.save(f, optimize=True)


def read(f):
    return np.array(Image.open(f))


def paint(img, m, k=0.55):
    """The label map in colours over the photo, to check it by eye."""
    im = cv2.resize(img, m.shape[::-1], interpolation=cv2.INTER_AREA)
    return np.where((m > 0)[..., None], im * (1 - k) + COLOUR[m][..., ::-1] * k, im * 0.6).astype(np.uint8)
