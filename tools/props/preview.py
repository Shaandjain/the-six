"""Quick look at props without a GPU: a small software rasteriser over public/props/props.pack (flat sun and sky, baked occlusion, artwork, no shadows).
.cache/venv/bin/python tools/props/preview.py out.png hotdog_cart:1 shelter bin:0:7 [--yaw 30] [--pitch 12] [--px 700] [--cols 3] [--lod 0] [--zoom 1] [--at x,y,z]
A model is name[:variant[:seed]]; yaw 0 looks at the front (-Z), 90 at the left end (-X). --at and --zoom aim at a detail."""

import argparse, os, re, sys
import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, ROOT + '/tools')
import pack

ap = argparse.ArgumentParser()
ap.add_argument('out')
ap.add_argument('models', nargs='+')
for key, kind, default in (
    ('yaw', float, 30),
    ('pitch', float, 12),
    ('px', int, 700),
    ('cols', int, 0),
    ('lod', int, 0),
    ('zoom', float, 1),
    ('at', str, ''),
):
    ap.add_argument('--' + key, type=kind, default=default)
o = ap.parse_args()

meta, arrays = pack.read(ROOT + '/public/props/props.pack')
MODELS, REGIONS = {m['name']: m for m in meta['models']}, meta['regions']
VERT, INDEX, M32 = arrays['v'].reshape(-1, 8), arrays['i'], 0xFFFFFFFF
POS = VERT.view(np.float32)[:, :3]
SUN = np.array([-0.45, 0.7, -0.55]) / np.linalg.norm([-0.45, 0.7, -0.55])


def linear(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def rgb(h):
    return linear(np.array([(h >> s) & 255 for s in (16, 8, 0)]) / 255.0)


src = open(ROOT + '/src/props/finishes.ts').read()
FINISHES = [
    (name, rgb(int(c, 16)), float(metal or 0))
    for name, c, metal in re.findall(
        r'^  (\w+): \{\s*c: 0x([0-9a-f]+),\s*rough: [\d.]+(?:,\s*metal: ([\d.]+))?', src, re.M
    )
]
PALETTES = [
    [rgb(int(h, 16)) for h in re.findall(r'0x([0-9a-f]+)', row)]
    for row in re.findall(r'^  \w+: \[([^\]]+)\]', src[src.index('PALETTES') :], re.M)
]
ART = [
    np.asarray(Image.open(f'{ROOT}/public/props/art{i}.webp').convert('RGBA')).astype(np.float32) / 255
    for i in range(meta['artLayers'])
]
# what stands in for things that only the shader draws
LENS = ((0.5, 0.02, 0.02), (0.12, 0.06, 0.01), (0.2, 0.215, 0.21), (0.02, 0.02, 0.02))
GLOW = {5: (1, 0.95, 0.85), 11: (1, 0.5, 0.1), 12: (1, 0.75, 0.45)}


def mix32(x):
    """hashU32 of src/core/rng.ts"""
    x &= M32
    x = ((x ^ (x >> 16)) * 0x7FEB352D) & M32
    x = ((x ^ (x >> 15)) * 0x846CA68B) & M32
    return x ^ (x >> 16)


def halves(w, kind):
    """the two 16-bit numbers in every word"""
    return np.stack([(w & 0xFFFF).astype(np.uint16).view(kind), (w >> 16).astype(np.uint16).view(kind)], 1).astype(
        float
    )


def octahedral(w):
    u, v = (halves(w, np.int16) / 32767.0).T
    z = 1 - abs(u) - abs(v)
    t = np.clip(-z, 0, 1)
    n = np.stack([u - np.where(u >= 0, t, -t), v - np.where(v >= 0, t, -t), z], 1)
    return n / np.linalg.norm(n, axis=1, keepdims=True)


def triangles(name, variant, seed):
    """index triples of the opaque and of the glass mesh, without what this seed hides"""
    out = []
    for part in ('solid', 'glass'):
        m = MODELS[name]['variants'][variant][part][o.lod]
        if not m:
            continue
        ix = INDEX[m['first'] : m['first'] + m['count']].reshape(-1, 3) + m['base']
        group = VERT[ix[:, 0], 7] >> 24
        value = (seed >> (2 * ((group >> 4) & 7).astype(int))) & 3
        out.append((ix[(group < 128) | (((group >> value) & 1) == 1)], part == 'glass'))
    return out


def colour(word, uv, seed):
    """colour, opacity, glow and metalness at the points uv of one triangle; the cases follow prop.surface.wgsl"""
    kind, prm, n = (word >> 8) & 15, (word >> 12) & 0xFFF, len(uv)
    name, base, metal = FINISHES[word & 255]
    c, alpha, glow = np.repeat(base[None], n, 0), np.ones(n), np.zeros((n, 3))

    def palette(p, s):
        return PALETTES[p][(mix32(s ^ (p * 0x51ED + 77)) & 7) % len(PALETTES[p])]

    if kind == 1 and prm & 64:
        paint = (seed >> 14) & 3
        if paint:
            c[:], metal = (
                (0.009, 0.08, 0.076)
                if paint == 2
                else (0.445, 0.068, 0.045)
                if paint == 1 and prm & 1
                else (0.012, 0.014, 0.016),
                0,
            )
    elif kind == 1:
        c = c * palette(prm & 63, seed + (prm >> 7) * 0x9E3779)
    elif kind == 6:
        c[:] = LENS[prm & 3]
    elif kind == 4:  # letters as bars
        text = (abs(uv[:, 1:2] - 0.5) < 0.28) & (abs(uv[:, :1] - 0.5) < 0.4) & (np.sin(uv[:, :1] * 60) > -0.2)
        c = c * np.where(text, 0.05 if c[0].mean() > 0.4 else 6, 1)
    elif kind == 10 and prm & 63:
        stripe = (np.floor(uv[:, 0]).astype(int) & 1)[:, None] * bool(prm & 0x200)
        c = c * np.where(stripe == 1, 0.75, palette((prm & 63) - 1, seed))
    elif kind in (2, 3, 8, 9):
        first = prm & 255
        choices = max(REGIONS[first]['n'], 1) if kind in (3, 9) else 1
        g = REGIONS[first + (mix32(seed ^ (first * 7919)) >> 3) % choices]
        x = np.clip(g['x'] + uv[:, 0] * g['w'], g['x'], g['x'] + g['w'] - 1).astype(int)
        y = np.clip(g['y'] + uv[:, 1] * g['h'], g['y'], g['y'] + g['h'] - 1).astype(int)
        t = ART[g['layer']][y, x]
        c = c + (linear(t[:, :3]) * 0.8 - c) * t[:, 3:]
    elif kind in GLOW:
        c[:], glow[:] = 0.8, np.array(GLOW[kind]) * 0.6
    if name.startswith('glass'):
        alpha[:] = 0.28 if 'roof' in name else 0.16 if name == 'glass' else 0.5
    return c, alpha, glow, metal


def shade(c, n, ao, metal, back):
    sky = (0.5 + 0.5 * n[:, 1:2]) * np.array([0.42, 0.5, 0.62])
    lit = c * ((sky + 0.1) * ao + 1.35 * np.clip(n @ SUN, 0, 1)[:, None] * np.array([1, 0.95, 0.85]))
    if metal < 0.5:
        return lit
    mirror = 2 * (n @ back)[:, None] * n - back
    return lit * 0.45 + c * np.where(mirror[:, 1:2] > 0, 0.75, 0.3) * ao


def draw(name, variant, seed):
    W, parts = o.px * 2, triangles(name, variant, seed)  # two samples per pixel and axis
    pts = np.concatenate([POS[ix.ravel()] for ix, _ in parts])
    lo, hi = pts.min(0), pts.max(0)
    centre = np.array([float(q) for q in o.at.split(',')]) if o.at else (lo + hi) / 2
    yaw, pitch, reach = np.radians(o.yaw), np.radians(o.pitch), 4.2  # reach = distance in radii of the model
    back = np.array([-np.sin(yaw) * np.cos(pitch), np.sin(pitch), -np.cos(yaw) * np.cos(pitch)])
    right = np.cross(-back, [0, 1, 0])
    right /= np.linalg.norm(right)
    up = np.cross(right, -back)
    eye, focal = centre + back * reach * np.linalg.norm(hi - lo) / 2 / o.zoom, W / 2 * reach * 0.98
    img, depth = np.empty((W, W, 3)), np.full((W, W), 1e9)
    img[:] = np.linspace([0.62, 0.68, 0.76], [0.42, 0.42, 0.42], W)[:, None]
    for ix, glass in parts:
        flat = ix.ravel()
        P, N, U = (
            POS[flat].reshape(-1, 3, 3),
            octahedral(VERT[flat, 3]).reshape(-1, 3, 3),
            halves(VERT[flat, 5], np.float16).reshape(-1, 3, 2),
        )
        ao, word = (VERT[flat, 6] >> 24).reshape(-1, 3) / 255.0, VERT[ix[:, 0], 7]
        z = (P - eye) @ -back
        sx, sy = W / 2 + (P - eye) @ right / z * focal, W / 2 - (P - eye) @ up / z * focal
        area = (sx[:, 1] - sx[:, 0]) * (sy[:, 2] - sy[:, 0]) - (sx[:, 2] - sx[:, 0]) * (sy[:, 1] - sy[:, 0])
        for t in np.argsort(-z.mean(1)) if glass else range(len(P)):
            if abs(area[t]) < 1e-9 or (area[t] > 0 and not glass):
                continue
            x, y = sx[t], sy[t]
            x0, x1 = max(int(x.min()), 0), min(int(x.max()) + 1, W - 1)
            y0, y1 = max(int(y.min()), 0), min(int(y.max()) + 1, W - 1)
            if x1 < x0 or y1 < y0:
                continue
            gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
            b1 = ((gx - x[0]) * (y[2] - y[0]) - (x[2] - x[0]) * (gy - y[0])) / area[t]
            b2 = ((x[1] - x[0]) * (gy - y[0]) - (gx - x[0]) * (y[1] - y[0])) / area[t]
            b0 = 1 - b1 - b2
            on = (b0 >= 0) & (b1 >= 0) & (b2 >= 0)
            if not on.any():
                continue
            w = np.stack([b0[on] / z[t, 0], b1[on] / z[t, 1], b2[on] / z[t, 2]], 1)
            far = 1 / w.sum(1)
            w *= far[:, None]
            yy, xx = gy[on].astype(int), gx[on].astype(int)
            seen = far < depth[yy, xx]
            if not seen.any():
                continue
            w, yy, xx = w[seen], yy[seen], xx[seen]
            n = w @ N[t]
            n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
            if glass:
                n = np.where((n @ back)[:, None] < -0.1, -n, n)
            c, alpha, glow, metal = colour(int(word[t]), w @ U[t], seed)
            lit = shade(c, n, (w @ ao[t])[:, None], metal, back) + glow
            if glass:
                img[yy, xx] += (lit - img[yy, xx]) * alpha[:, None]
            else:
                img[yy, xx], depth[yy, xx] = lit, far[seen]
    img = 1 - np.exp(-1.5 * img.reshape(o.px, 2, o.px, 2, 3).mean((1, 3)))
    im, size = Image.fromarray((np.clip(img, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)), hi - lo
    note = f'{name}:{variant}:{seed}  {sum(len(ix) for ix, _ in parts)} tris  {size[0]:.2f} x {size[1]:.2f} x {size[2]:.2f}'
    ImageDraw.Draw(im).text((8, 8), note, fill=(255, 255, 255))
    return im


shots = []
for spec in o.models:
    name, *rest = spec.split(':')
    if rest and rest[0]:
        shots.append(draw(name, int(rest[0]), int(rest[1]) if len(rest) > 1 else 5))
    else:
        shots += [draw(name, v, 5 + v) for v in range(len(MODELS[name]['variants']))]
cols = o.cols or min(len(shots), 3)
sheet = Image.new('RGB', (cols * o.px, -(-len(shots) // cols) * o.px))
for i, im in enumerate(shots):
    sheet.paste(im, (i % cols * o.px, i // cols * o.px))
sheet.save(o.out)
print(o.out, sheet.size)
