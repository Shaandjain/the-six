"""Piano rolls of the radio songs, and a check for notes that fight the harmony.
node tools/audio/radio.mjs DIR --roll          writes DIR/<station>_<n>.json
roll.py out.png a.json [b.json ...] [--t 0,64] [--w 1500] [--h 420]
roll.py --lint a.json [...]                    long notes a semitone above a chord tone that sounds at the same time"""

import argparse, json, sys
from PIL import Image, ImageDraw

COL = [
    (120, 200, 255),
    (255, 170, 90),
    (130, 230, 130),
    (250, 110, 130),
    (210, 150, 255),
    (255, 230, 110),
    (110, 230, 220),
    (230, 130, 200),
    (190, 190, 190),
    (160, 120, 90),
]
NAMES = 'C C# D Eb E F F# G Ab A Bb B'.split()
nm = lambda n: f'{NAMES[n % 12]}{n // 12 - 1}'


def roll(f, a):
    s = json.load(open(f))
    t0, t1 = map(float, a.t.split(',')) if a.t else (0, s['beats'])
    P = Image.new('RGB', (a.w, a.h), (18, 18, 20))
    d = ImageDraw.Draw(P)
    X = lambda t: 30 + (t - t0) / (t1 - t0) * (a.w - 36)
    dh = 70
    lo, hi = 24, 100
    Y = lambda n: a.h - dh - 14 - (n - lo) / (hi - lo) * (a.h - dh - 34)
    for n in range(24, 101, 12):
        d.line((30, Y(n), a.w, Y(n)), fill=(50, 50, 56))
        d.text((2, Y(n) - 6), nm(n), fill=(150, 150, 150))
    b = 0
    while b <= s['beats']:
        if t0 <= b <= t1:
            d.line((X(b), 16, X(b), a.h - 12), fill=(70, 70, 78) if b % 16 == 0 else (34, 34, 38))
            (b % 32 == 0) and d.text((X(b) + 2, a.h - 12), f'{b // 4 + 1}', fill=(170, 170, 170))
        b += 4
    d.text((34, 2), f'{f.split("/")[-1]}  {s["title"]}  {s["bpm"]} bpm', fill=(235, 235, 235))
    x = 420
    for k, p in enumerate(s['parts']):
        c = COL[k % 10]
        dr = p['i'] in ('Drums',)
        d.text((x, 2), p['i'], fill=c)
        x += 8 * len(p['i']) + 8
        if p['i'] in ('Air',):
            continue
        for t, l, n, v in p['ev']:
            if t + l < t0 or t > t1 or n < 0:
                continue
            g = tuple(int(q * (0.35 + 0.65 * v)) for q in c)
            if dr:
                y = a.h - 16 - (n - 35) % 48 / 48 * dh
                d.line((X(t), y, X(t) + 2, y), fill=g, width=2)
            else:
                d.line((X(t), Y(n), max(X(t) + 1, X(min(t + l, t1)) - 1), Y(n)), fill=g, width=3)
    return P


def lint(f):
    s = json.load(open(f))
    H = []
    pitched = [(k, p) for k, p in enumerate(s['parts']) if p['i'] not in ('Drums', 'Air', 'Loon')]
    bad = []
    tot = 0
    for k, p in pitched:
        for t, l, n, v in p['ev']:
            if l < 0.7 or n < 52:
                continue
            tot += 1
            for j, q in pitched:
                if j == k:
                    continue
                for T, L, N, V in q['ev']:
                    ov = min(t + l, T + L) - max(t, T)
                    if ov > 0.6 and n - N in (1, 13, 25) and V > 0.12:
                        bad.append((round(t, 2), nm(n), p['i'], nm(N), q['i'], round(ov, 2)))
    print(f'{f.split("/")[-1]:20} {s["title"]:32} {len(bad):4} clashes of {tot} long notes')
    seen = {}
    for b in bad:
        seen.setdefault((b[1][:-1], b[2], b[3][:-1], b[4]), []).append(b[0])
    for k, v in sorted(seen.items(), key=lambda x: -len(x[1]))[:8]:
        print('     ', k[0], k[1], 'over', k[2], k[3], len(v), 'x, first at beats', v[:5])


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('args', nargs='+')
    p.add_argument('--lint', action='store_true')
    p.add_argument('--t', default='')
    p.add_argument('--w', type=int, default=1500)
    p.add_argument('--h', type=int, default=420)
    a = p.parse_args()
    if a.lint:
        [lint(f) for f in a.args]
        sys.exit()
    Q = [roll(f, a) for f in a.args[1:]]
    S = Image.new('RGB', (a.w, sum(q.height for q in Q)))
    y = 0
    for q in Q:
        S.paste(q, (0, y))
        y += q.height
    S.save(a.args[0])
    print(a.args[0], S.size)
