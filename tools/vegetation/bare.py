"""Draws leafless trees on the CPU, to judge their branches against winter photos without the game.

  node tools/vegetation/grow.ts norway_maple,elm --lines .cache/bare.json && .cache/venv/bin/python tools/vegetation/bare.py .cache/bare.json out.png [--variants 2,3] [--near] [--no-twigs]

--near looks up into the crown from the foot of the tree, else the whole tree is seen from the other side of the street."""

import json, math, sys
import numpy as np, cv2
from leaves import LAYERS, RNG, spray

PAIRS = {'norway_maple', 'silver_maple', 'red_maple', 'ivory_silk_lilac', 'hydrangea'}
W, H, SS = 900, 1000, 2


def draw(t, near, twigs):
    wood = np.array(t['wood'])
    cards = np.array(t['cards'])
    eye = np.array([0, 1.5, 7.0 if near else max(10.0, 1.15 * t['H'])])
    at = np.array([1.2 if near else 0, t['H'] * (0.72 if near else 0.5), 0 if not near else 1.0])
    f = at - eye
    f /= np.linalg.norm(f)
    side = np.cross(f, [0, 1, 0])
    side /= np.linalg.norm(side)
    up = np.cross(side, f)
    k = SS * W * (0.75 if near else 0.92)
    P = lambda p: (p - eye) @ np.stack([side, up, f], 1)
    img = np.ones((H * SS, W * SS), np.float32)
    S = [(wood[:, :3], wood[:, 4:7], np.maximum(wood[:, 3] * 0.5 + wood[:, 7] * 0.5, 0.001))]
    if twigs:
        o = LAYERS['bare_pairs' if t['name'] in PAIRS else 'bare_turns']
        Q = [
            np.array(
                spray(1.0, o[0] / o[1], RNG(77 + c), {**o[4], 'gap': o[4]['gap'] / o[1], 'twig': o[4]['twig'] / o[1]})
            )
            for c in range(4)
        ]
        r = RNG(5)
        for c in cards[r.random(len(cards)) < 0.5]:
            p, d, n, ln, wid, cell, flip = c[:3], c[3:6], c[6:9], c[9] * 1.32, c[10] * 1.32, int(c[11]), c[12]
            b = np.cross(d, n) * (1 if flip else -1)
            q = Q[cell]
            X = wid / (o[0] / o[1])
            at3 = lambda x, y: p + np.outer(x * X, b) + np.outer(y * ln, d) - np.outer(ln * y * y * 0.1, [0, 1, 0])
            S.append((at3(q[:, 0], q[:, 1]), at3(q[:, 2], q[:, 3]), (q[:, 4] + q[:, 5]) * 0.5 * ln / 1.32))
    A, B, R = (np.concatenate([s[i] for s in S]) for i in range(3))
    A, B = P(A), P(B)
    ok = (A[:, 2] > 0.4) & (B[:, 2] > 0.4)
    A, B, R = A[ok], B[ok], R[ok]
    z = (A[:, 2] + B[:, 2]) / 2
    w = 2 * R * k / z
    xy = lambda q: np.stack(
        [W * SS / 2 + q[:, 0] / q[:, 2] * k, H * SS * (0.5 if near else 0.52) - q[:, 1] / q[:, 2] * k], 1
    )
    seg = np.round(np.stack([xy(A), xy(B)], 1) * 16).astype(np.int32)
    seg = np.clip(seg, -400000, 400000)
    # sticks thinner than a pixel darken it by the share they cover
    for lo, hi in ((0, 0.2), (0.2, 0.4), (0.4, 0.7), (0.7, 1.0)):
        i = (w >= lo) & (w < hi)
        m = np.zeros(img.shape, np.uint8)
        cv2.polylines(m, list(seg[i]), False, 255, 1, cv2.LINE_AA, 4)
        img *= 1 - m / 255.0 * float(w[i].mean() if i.any() else 0)
    m = np.zeros(img.shape, np.uint8)
    for s, q in zip(seg[w >= 1], w[w >= 1]):
        cv2.line(m, tuple(int(v) for v in s[0]), tuple(int(v) for v in s[1]), 255, max(1, round(q)), cv2.LINE_AA, 4)
    img *= 1 - m / 255.0
    img = cv2.resize(img, (W, H), interpolation=cv2.INTER_AREA)
    out = (np.clip(0.12 + 0.76 * img, 0, 1) ** (1 / 1.4) * 255).astype(np.uint8)
    cv2.putText(
        out,
        f'{t["name"]} v{t["variant"]} {t["H"]:.1f} m, {len(wood)} sticks, {len(cards)} cards',
        (10, 24),
        0,
        0.6,
        0,
        1,
        cv2.LINE_AA,
    )
    return out


if __name__ == '__main__':
    a = sys.argv[1:]
    v = [int(x) for x in a[a.index('--variants') + 1].split(',')] if '--variants' in a else [0, 1, 2, 3]
    T = [draw(t, '--near' in a, '--no-twigs' not in a) for t in json.load(open(a[0])) if t['variant'] in v]
    c = min(3, len(T))
    T += [np.full_like(T[0], 255)] * (-len(T) % c)
    cv2.imwrite(a[1], np.concatenate([np.concatenate(T[i : i + c], 1) for i in range(0, len(T), c)]))
    print(a[1])
