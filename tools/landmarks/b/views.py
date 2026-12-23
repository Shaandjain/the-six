"""Viewpoints of group B, most of them solved from reference photos, so that picture and photo can be laid side by side.
  views.py city_hall [view ...]           quick CPU look (preview.py) next to the photo  -> .cache/shots/landmarks-b/<id>-<view>.png
  views.py city_hall och:south ... --gpu  the same cameras in lab/landmarks.html, then sheets with the photo; id:view picks one view
  --lod 1, --ao: passed on to the CPU look.  --mods none, --q '&dbg=albedo': extra parameters of the lab page.  --city: lab/city.html instead
A view: camera x,y,z, target x,y,z, vertical field of view | photo, hour, night (from the hour), ground height for the CPU look, sun (bearing, height)."""

import os, subprocess, sys
import cv2, numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../..'))
OUT = '.cache/shots/landmarks-b'
REF = '.cache/refs/landmarks/'
PY = '.cache/venv/bin/python'


def v(cam, photo=None, hour=14.0, g=None, sun=None, ctx='b'):
    return dict(cam=cam, photo=photo and (photo if '/' in photo else REF + photo), hour=hour, g=g, sun=sun, ctx=ctx)


VIEWS = dict(
    city_hall=dict(
        podium=v((-155, 15.9, -75, -147, 41.3, -125, 62.6), 'city-hall-front-podium-saucer.jpg', 15.6, 14.4, (235, 18)),
        sign=v(
            (-150.7, 15.6, -6, -150.7, 37.6, -106, 60), 'city-hall-toronto-sign-pool-arches.jpg', 13, 14.2, (205, 25)
        ),
        night=v((-160, 16, -72, -150, 48, -140, 68), 'city-hall-night-red-fins-podium.jpg', 19.5, 14.4),
        queen=v((-150, 14.8, 49, -150, 34, -110, 58), None, 14, 14.3, (205, 25)),
        queen_night=v((-128, 14.8, 40, -150, 30, -110, 58), None, 20, 14.3),
        bay=v((-62, 15.6, -50, -120, 40, -150, 64), None, 14, 14.8, (205, 25)),
        bay_night=v((-66, 15.6, -20, -120, 34, -100, 62), None, 20, 14.8),
        air=v((-330, 150, 60, -150, 50, -165, 38), 'city-hall-aerial-from-southwest.jpg', 13, 14.3, (215, 25)),
    ),
    old_city_hall=dict(
        se=v((62, 15.4, 62, 5, 48, -2, 58), 'old-city-hall-southwest-corner-day.jpg', 13.5, 13.9, (215, 28)),
        top=v((-28, 108, 100, -16, 72, 0, 27), 'old-city-hall-clock-tower-closeup.jpg', 13, 13.9, (215, 28)),
        air=v((-24, 128, 118, -4, 48, 0, 42), 'old-city-hall-aerial-front.jpg', 13, 13.9, (225, 25)),
        night=v((22, 14.6, 34, -10, 50, 6, 62), 'old-city-hall-night-floodlit.jpg', 21, 13.9),
        queen=v((-52, 14.6, 40, -20, 38, 6, 62), None, 14, 13.9, (205, 25)),
        bay=v((-61, 14.8, 60, -44, 34, -30, 60), None, 15, 13.9, (225, 25)),
        street=v((-60, 14.4, 150, -20, 50, 0, 40), None, 17.2, 13.9),
    ),
)


def frame(p, W, H):
    """photo scaled to height H"""
    im = cv2.imread(p)
    return cv2.resize(im, (round(im.shape[1] * H / im.shape[0]), H), interpolation=cv2.INTER_AREA)


def main():
    a = sys.argv[1:]
    opt = lambda n, d=None: a.pop(a.index(n) + 1) if n in a else d
    lod, mods, q = opt('--lod', '0'), opt('--mods'), opt('--q', '')
    flags = {x for x in a if x.startswith('--')}
    a = [x for x in a if not x.startswith('--')]
    jobs = []
    for x in a:
        i, _, n = x.partition(':')
        jobs += (
            [(i, k, w) for k, w in VIEWS[i].items() if k == n]
            if n
            else [(i, x, VIEWS[i][x]) for x in a if x in VIEWS[i]] or [(i, k, w) for k, w in VIEWS[i].items()]
            if i in VIEWS
            else []
        )
    os.makedirs(f'{ROOT}/{OUT}', exist_ok=True)
    if '--gpu' not in flags:
        for i, n, w in jobs:
            W, H = 1000, 750
            if w['photo']:
                h, ww = cv2.imread(w['photo']).shape[:2]
                W, H = (1000, round(1000 * h / ww)) if ww >= h else (round(900 * ww / h), 900)
            cmd = (
                [
                    PY,
                    'tools/landmarks/preview.py',
                    f'{OUT}/{i}-{n}.png',
                    i,
                    '--cam',
                    ','.join(map(str, w['cam'])),
                    '--size',
                    f'{W}x{H}',
                    '--ctx',
                    w['ctx'],
                    '--lod',
                    lod,
                ]
                + (['--photo', w['photo']] if w['photo'] else [])
                + (['--ground', str(w['g'])] if w['g'] is not None else [])
                + (['--sun', '%g,%g' % w['sun']] if w['sun'] else [])
                + (['--night'] if not 7.8 < w['hour'] < 16.7 else [])
                + (['--ao'] if '--ao' in flags else [])
            )
            subprocess.run(cmd, cwd=ROOT, check=True)
        return
    W, H, args = 1500, 1000, []
    page = (
        (
            lambda i, w: (
                f'lab/city.html?hour={w["hour"]}&doy=356&cam={",".join(map(str, w["cam"][:6]))}&fov={w["cam"][6]}{q}'
            )
        )
        if '--city' in flags
        else lambda i, w: (
            f'lab/landmarks.html?groups=b&ctx={w["ctx"]}&doy=356&hour={w["hour"]}&cam={",".join(map(str, w["cam"]))}&fov={w["cam"][6]}'
            + (f'&mods={mods}' if mods else '')
            + q
        )
    )
    for i, n, w in jobs:
        args += [page(i, w), f'{OUT}/gpu-{i}-{n}.png']
    subprocess.run(['node', 'tools/shot.mjs', *args, '--size', f'{W}x{H}'], cwd=ROOT)
    for i, n, w in jobs:
        f = f'{OUT}/gpu-{i}-{n}.png'
        if not w['photo'] or not os.path.exists(f):
            continue
        p, s = frame(w['photo'], W, H), cv2.imread(f)
        k = min(p.shape[1], s.shape[1])
        x = (s.shape[1] - k) // 2
        s = s[:, x : x + k]
        g = min(H, s.shape[0])
        cv2.imwrite(f, np.hstack([p[:g], np.zeros((g, 8, 3), np.uint8), s[:g]]))


if __name__ == '__main__':
    os.chdir(ROOT)
    main()
