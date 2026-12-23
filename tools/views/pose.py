"""Workbook of matched photos: tools/views/shots.json holds what a person decided (source, start pose, picks, light), the solver adds the pose, `export` writes data/views.json.
  pose.py add <id> <site:key> [name=json ...]   new shot; key may be the first letters of the source id; time and light defaults come from the metadata
  pose.py load <list.json>                  the same for a prepared list, such as tools/views/candidates.json; shots that exist already stay as they are
  pose.py solve <id> ... [--fresh]          fetch the picture if needed, find the pose, store pose + fit figures, write an overlay to .cache/shots/views/<id>.png
  pose.py show <id> [--crop x,y,w,h] [--zoom 3] [--plain]     overlay (or the plain photo) as a zoomed crop with a pixel grid
  pose.py pick <id> --crop x,y,w,h          same crop with numbered corners of the massing; the list under it is ready to paste into "picks": [[u, v, X, Y, Z], ...]
  pose.py photo <id>                        the photo alone with a coarse grid; without ids: only fetch all pictures that are still missing
  pose.py set <id> name=json ...            change entries of a shot, e.g. note='"..."'; name=null removes one
  pose.py accept <id>[:weather[:wet]] ...   the overlay is good: this shot is exported
  pose.py export                            crop and undistort the photos to .cache/refs/views/<id>.jpg and write data/views.json, together with the driving lanes of viewpoints.json
  pose.py ids x,z,radius                    building numbers of the massing around a point, for "skip" (a tower the photo was taken from, a building that is gone)
  pose.py work <file>                       run the lines of a job file (`solve bay-king-north --fresh`, ...) one after the other; more lines can be added while it runs
Photos whose author has straightened the verticals need "centre": [u, v] (the middle of the width, and the height at which the street vanishes) and a start with pitch 0, roll 0 and a loose lens (s_f 0.1).
Pixels are those of the working photo (.cache/refs/views/src/<id>.jpg after `prep`, long side at most 1920). Angles in shots.json are degrees, in data/views.json radians."""

import datetime, fcntl, hashlib, json, math, os, re, shlex, subprocess, sys, time
import cv2, numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import geom as G, masks as L, photo as P, solve as S, sun
from fetch import get
from scipy.optimize import least_squares

REF, OUT, BOOK, LANES = (
    '.cache/refs/views',
    '.cache/shots/views',
    'tools/views/shots.json',
    'tools/views/viewpoints.json',
)
rad, deg = math.radians, math.degrees


def book():
    return json.load(open(BOOK)) if os.path.exists(BOOK) else {}


def save(b):
    """One shot per block, short lists on one line: the file is meant to be read and edited by hand."""

    def f(v):
        return json.dumps(v, ensure_ascii=False)

    t = (
        '{\n'
        + ',\n'.join(
            f' {f(k)}: {{\n' + ',\n'.join(f'  {f(a)}: {f(x)}' for a, x in v.items()) + '\n }' for k, v in b.items()
        )
        + '\n}\n'
    )
    put(BOOK, t)


def put(f, t):
    """Replace a file in one step; a full disk must not leave half of it behind."""
    json.loads(t)
    with open(f + '.tmp', 'w') as h:
        h.write(t)
        h.flush()
        os.fsync(h.fileno())
    os.replace(f + '.tmp', f)


def update(id, **k):
    """Change a shot (None removes an entry). Locked: solvers and hand edits run side by side."""
    with open(f'{REF}/.lock', 'w') as h:
        fcntl.flock(h, fcntl.LOCK_EX)
        b = book()
        b[id] = {a: v for a, v in {**b.get(id, {}), **k}.items() if v is not None}
        save(b)


_meta = {}


def meta(src):
    """Source record by 'site:id' (the id may be shortened to its first letters)."""
    if src not in _meta:
        site, key = src.split(':', 1)
        q = json.dumps(key, ensure_ascii=False)[1:-1]
        hit = {}
        for l in open(f'{REF}/api/{site}.jsonl'):
            if q in l or json.dumps(key)[1:-1] in l:
                r = json.loads(l)
                r['id'].startswith(key) and hit.__setitem__(r['id'], r)
        assert len(hit) == 1 or key in hit, f'{src}: {len(hit)} matches'
        _meta[src] = hit.get(key) or next(iter(hit.values()))
    return _meta[src]


def when(m):
    """Local clock hour and day of year of a source record."""
    t = m.get('tz') or m.get('shotDate') or m.get('exif', {}).get('DateTimeOriginal') or m.get('date') or ''
    q = re.search(r'(\d{4})[:-](\d\d)[:-](\d\d)[ T](\d\d):(\d\d):?(\d\d)?', t)
    if not q:
        return None
    y, mo, d, h, mi, se = (int(v or 0) for v in q.groups())
    return (
        f'{y}-{mo:02d}-{d:02d} {h:02d}:{mi:02d}',
        round(h + mi / 60 + se / 3600, 3),
        datetime.date(y, mo, d).timetuple().tm_yday,
    )


def add(id, src, **k):
    site = src.split(':')[0]
    src = f'{site}:{meta(src)["id"]}'
    m = meta(src)
    w = when(m)
    d = book().get(id, {})
    d.update(src=src, title=k.pop('title', d.get('title', id)), **(dict(taken=w[0], hour=w[1], doy=w[2]) if w else {}))
    if site == 'panoramax' and m.get('fov') == 360 and 'look' not in d and 'look' not in k:
        d['look'] = [round((-(m['az'] + 16.45) + 180) % 360 - 180, 1), 4, 75, 1800, 1200]
    d.update(k)
    update(id, **d)
    print(id, d)


def load(f):
    """Take over the shots of a prepared list {id: {src, title, start, ...}} that the workbook does not have yet."""
    for id, d in json.load(open(f)).items():
        if id in book():
            continue
        try:
            add(id, d.pop('src'), **d)
        except AssertionError as e:
            print('  left out:', id, e)


def frac(v):
    if v is None:
        return None
    try:
        a, _, b = str(v).partition('/')
        return float(a) / float(b or 1)
    except (ValueError, ZeroDivisionError):
        return None


def picture(id, s):
    """Working copy of the photo (or the full panorama), upright."""
    f = f'{REF}/src/{id}.jpg'
    if not os.path.exists(f):
        os.makedirs(f'{REF}/src', exist_ok=True)
        m = meta(s['src'])
        url = m.get('hd') or m.get('fileurlProc') or m['url'].split('?')[0]
        if s['src'].startswith('commons') and m['w'] > 2400:
            a, b = url.split('/commons/')
            n = url.rsplit('/', 1)[1]
            url = f'{a}/commons/thumb/{b}/1920px-{n}' + ('' if n.lower().endswith(('jpg', 'jpeg')) else '.jpg')
        b = get(url, 240)
        im = cv2.imdecode(np.frombuffer(b, np.uint8), cv2.IMREAD_COLOR)
        assert im is not None, f'{url} is not a picture'
        k = 1920 / max(im.shape[:2])
        if m.get('fov') != 360:
            b = cv2.imencode(
                '.jpg',
                cv2.resize(im, None, fx=k, fy=k, interpolation=cv2.INTER_AREA) if k < 0.98 else im,
                [cv2.IMWRITE_JPEG_QUALITY, 95],
            )[1].tobytes()
        with open(f'{f}.{os.getpid()}', 'wb') as h:
            h.write(b)
        os.replace(h.name, f)  # in one step: two solvers may fetch the same picture
    im = cv2.imread(f)
    if s.get('trim'):
        x, y, w, h = s['trim']
        im = im[y : y + h, x : x + w]  # cut a frame or a caption; the optical centre is given by "centre" then
    return im


def start(s):
    """First guess: position, yaw, pitch, roll, focal length / width (or None) and how much each is trusted."""
    q = dict(s.get('start', {}))
    m = meta(s['src']) if s.get('src') else {}
    lat, lon = q.get('lat', m.get('lat')), q.get('lon', m.get('lon', m.get('lng')))
    if 'x' in q:
        x, z = q['x'], q['z']
    else:
        x, z = map(float, G.ll2w(float(lat), float(lon)))
    e = m.get('exif', {})
    head = q.get('heading', m.get('az', m.get('heading') or frac(e.get('GPSImgDirection'))))
    yaw = q['yaw'] if 'yaw' in q else (-(float(head) + 16.45) if head not in (None, '') else 0.0)
    f = None
    if q.get('fovx'):
        f = 0.5 / math.tan(rad(q['fovx']) / 2)
    else:
        f35 = q.get('f35') or 'pxmm' not in q and frac(e.get('FocalLengthIn35mmFilm'))
        if f35 and 'w' in m:
            f = (
                f35 * math.hypot(m['w'], m['h']) / 43.267 / m['w']
            )  # the 35 mm figure refers to the diagonal of the whole sensor
        elif q.get('pxmm') and e.get('FocalLength') and 'w' in m:
            f = (
                frac(e['FocalLength']) * q['pxmm'] / m['w']
            )  # pixels per millimetre of the sensor: also right for files that were cropped later
    if f and s.get('trim'):
        f *= m['w'] * min(1, 1920 / max(m['w'], m['h'])) / s['trim'][2]
    pin = str(s.get('src')).startswith('commons')  # set by hand on a map, not by a GPS
    return dict(
        x=x,
        z=z,
        yaw=rad(yaw),
        pitch=rad(q.get('pitch', 0)),
        roll=rad(q.get('roll', 0)),
        f=f,
        eye=q.get('eye', 1.6),
        s_eye=q.get('s_eye', 0.45),
        y=q.get('y'),
        gps=q.get('s_gps', 20.0 if pin else 8.0),
        reach=[q['reach']] if 'reach' in q else [28] if pin else [8, 16],
        s_f=q.get('s_f', 0.025),
        k1=q.get('k1', 0.0),
    )


def both(r):
    return (
        r if isinstance(r, (list, tuple)) else (r, r)
    )  # search area: metres each way, or [along x, along z] for a strip of street


class Shot:
    """Everything needed to solve or draw one shot. A photo becomes a rig of one, a panorama a rig of eight."""

    def __init__(s, id, pose=True, bare=False):
        s.id, s.d = id, book()[id]
        s.pano = s.d['src'].startswith('panoramax') and meta(s.d['src']).get('fov') == 360
        s.img = picture(id, s.d)
        s.st = q = start(s.d)
        gy = float(G.ground(np.array([q['x']]), np.array([q['z']]))[0])
        y = q['y'] if q['y'] is not None else gy + q['eye']
        p = s.d.get('pose') if pose else None
        c = (
            p
            and (p['pos'], rad(p['yaw']), rad(p['pitch']), rad(p['roll']))
            or ([q['x'], y, q['z']], q['yaw'], q['pitch'], q['roll'])
        )
        if s.pano and bare:
            s.cams = [G.Cam(*c, 700, 700, 1260)]
        elif s.pano:
            sm = cv2.resize(s.img, (2048, 1024), interpolation=cv2.INTER_AREA)
            sk = S.sky_mask(np.concatenate([sm[:, -128:], sm, sm[:, :128]], 1), horizon=600, **s.d.get('sky', {}))[
                :, 128:-128
            ]  # wrapped, so that the seam is not a border
            s.cams = P.rig(*c, f=700)
            a, b = P.Pano(s.img, 700), P.Pano(sk, 700)
            s.crops = G.pmap(lambda k: a.crop(k.rel, k.f, k.w, k.h), s.cams)
            s.sky = G.pmap(lambda k: (b.crop(k.rel, k.f, k.w, k.h) > 127).astype(np.uint8) * 255, s.cams)
        else:
            h, w = s.img.shape[:2]
            f = (p['f'] if p else q['f'] or 0.75) * w
            cx, cy = s.d.get('centre', (w / 2, h / 2))
            s.cams = [G.Cam(*c, f, w, h, k1=p.get('k1', 0.0) if p else q['k1'], cx=cx, cy=cy)]
            s.crops = [s.img]
            s.sky = [] if bare else [S.sky_mask(s.img, **s.d.get('sky', {}))]
        s._scene = s._key = None

    @property
    def scene(s):
        """Massing and ground that can be seen from the present pose; kept until the pose has moved by a metre or a degree."""
        c = s.cams[0]
        key = np.array([*c.pos, c.yaw * 57, c.pitch * 57])
        if s._scene is None or np.abs(key - s._key).max() > 1:
            s._key = key
            s._scene = G.Scene(
                c.pos[0],
                c.pos[2],
                s.d.get('radius', 1600),
                skip=s.d.get('skip', ()),
                cams=[
                    k.with_(pos=k.pos + np.array(o), **({} if s.pano else dict(f=k.f * 0.85, k1=0.0)))
                    for k in s.cams
                    for o in ((0, 0, 0), (0.8, 0, 0.8), (-0.8, 0.2, -0.8))
                ],
            )
        return s._scene

    def near(s, reach):
        """Light scene for the search: medium distance, no slivers, only faces visible from somewhere within reach."""
        c = s.cams[0]
        R = both(reach)
        gx, gz = (np.arange(-r, r + 0.1, 7.0) if r >= 7 else np.array([-r, 0, r]) for r in R)
        P_ = [
            np.array(
                [
                    x,
                    float(G.ground(np.array([x]), np.array([z]))[0])
                    + c.pos[1]
                    - float(G.ground(c.pos[:1], c.pos[2:])[0]),
                    z,
                ]
            )
            for i, x in enumerate(c.pos[0] + gx)
            for j, z in enumerate(c.pos[2] + gz)
            if (i + j) % 2 == 0 or min(R) < 7
        ]
        return G.Scene(
            c.pos[0],
            c.pos[2],
            s.d.get('near', 600 if s.pano else 1000),
            px=600,
            terrain=0,
            skip=s.d.get('skip', ()),
            cams=[G.Cam(p, a * math.pi / 2, 0.35, 0, 210, 430, 430) for p in P_ for a in range(4)],
        )

    def edges(s):
        def one(im, sky):
            ig = None
            if s.d.get('ignore') and not s.pano:
                ig = np.zeros(im.shape[:2], np.uint8)
                [cv2.fillPoly(ig, [np.array(p, np.int32).reshape(-1, 2)], 255) for p in s.d['ignore']]
            return S.Edges(im, sky, ig)

        return G.pmap(one, s.crops, s.sky)

    def prior(s):
        q = s.st
        return S.make_prior(
            gps=(q['x'], q['z']) if q['gps'] else None,
            s_gps=q['gps'] or 1,
            eye=q['eye'],
            s_eye=q['s_eye'],
            y=q['y'],
            s_y=q['s_eye'],
            f=None if s.pano or not q['f'] else q['f'] * s.cams[0].w,
            s_f=q['s_f'],
            s_roll=10.0 if s.pano else s.d.get('s_roll', 3.0),
        )


def buildings(ids):
    """Corners of single buildings {number: [n,3]}, straight from the massing tiles."""
    out = {}
    for n in G.tiles()[0]:
        m = np.load(f'{G.STAGE}/mp/{n}')
        hit = np.isin(ids, m['id'])
        if hit.any():
            own = np.repeat(m['id'][m['fb']], np.diff(m['fs']))
            v = m['v']
            for b in np.asarray(ids)[hit]:
                out[int(b)] = np.concatenate([out.get(int(b), np.zeros((0, 3))), v[own == b] - [0, G.Y0, 0]])
    return out


COMPASS = dict(n=(0, -1), e=(1, 0), s=(0, 1), w=(-1, 0), ne=(1, -1), nw=(-1, -1), se=(1, 1), sw=(-1, 1))


def named(p, c, B):
    """A hand pick as (weights of u and v, world point) for camera c. [u, v, X, Y, Z] is a point. [u, v, building, side] names one: l, r = the upright edge of that building farthest left or right from the camera, counted
    sideways only, so that any height will do; ne, s, ... = the top of that corner (street compass); t = its highest point. A fifth value leaves out everything below that height (the tower, not its podium)."""
    if not isinstance(p[3], str):
        return (1, 1), np.array(p[2:5], float)
    V = B[p[2]]
    V = V[V[:, 1] > p[4]] if len(p) > 4 else V
    q, z = c.project(V)
    if p[3] == 't':
        return (1, 1), V[np.argmax(V[:, 1])]
    if p[3] in COMPASS:
        P_ = V[np.argmax(V[:, [0, 2]] @ np.array(COMPASS[p[3]]) + 1e-3 * V[:, 1])]
        near = V[np.hypot(*(V - P_)[:, [0, 2]].T) < 0.7]
        return (1, 1), near[np.argmax(near[:, 1])]
    P_ = V[np.argmin(np.where(z > 1, q[:, 0] * (1 if p[3] == 'l' else -1), 1e9))]
    a, b = (np.array([P_[0], 0, P_[2]]) - c.pos) @ c.M, c.M[1]
    t = c.cy - p[1]
    y = -(t * a[2] + c.f * a[1]) / (c.f * b[1] + t * b[2])
    return (1, 0), np.array([P_[0], y, P_[2]])


def resect(s, say):
    """Pose from hand picks alone, started from places all over the search area; the edge fit takes over from there. Prints what every pick is off by: one wrong name stands out."""
    P_ = s.d['picks']
    B = buildings([p[2] for p in P_ if isinstance(p[3], str)])
    prior = s.prior()
    uv = np.array([p[:2] for p in P_], float)
    k = np.arange(7)
    sc = np.array([1, 1, 1, 0.02, 0.02, 0.02, 0.02])
    c0 = s.cams[0]
    best = []
    R = both(max(s.st['reach'], key=lambda r: max(both(r))))
    u = c0.w / 1920

    def res(t, cam, W, X):
        c = S.moved([cam], np.r_[t * sc, 0])
        q, z = c[0].project(X)
        e = (q - uv) * W / np.hypot(2 * u, S.NOISE * c0.f / np.maximum(z, 3))[:, None]
        return np.r_[np.where(z[:, None] > 0.5, e, 200.0).ravel(), prior(c)[0] * 0.5]

    for x in np.linspace(-1, 1, 2 * math.ceil(R[0] / 9) + 1) * R[0]:
        for z in np.linspace(-1, 1, 2 * math.ceil(R[1] / 9) + 1) * R[1]:
            c = c0.with_(pos=c0.pos + [x, 0, z])
            for _ in range(3):
                W, X = map(np.array, zip(*[named(p, c, B) for p in P_]))
                o = least_squares(res, np.zeros(7), loss='soft_l1', x_scale='jac', max_nfev=60, args=(c, W, X))
                c = S.moved([c], np.r_[o.x * sc, 0])[0]
            best.append((o.cost, c, W, X))
    best.sort(key=lambda b: b[0])
    cost, c, W, X = best[0]
    e = (c.project(X)[0] - uv) * W
    say(
        f'  picks: cost {cost:.1f} at {c.pos.round(1).tolist()} yaw {deg(c.yaw):.2f} pitch {deg(c.pitch):.2f} f {c.f / c.w:.4f}',
        '  next',
        [(round(b[0], 1), b[1].pos.round(0).tolist()) for b in best[1:] if np.hypot(*(b[1].pos - c.pos)[[0, 2]]) > 2][
            :2
        ],
    )
    for p, a, x in zip(P_, e, X):
        say('    ', p, 'off by', a.round(1).tolist(), 'depth', round(float(c.project(x[None])[1][0])))
    return c, [(0, *p[:2], x, w) for p, x, w in zip(P_, X, W)]


def look_around(s, near, ed, say, turn):
    """Start poses for a photo from high up or of a far skyline, where there are no streets to go by: the place is known, the direction only roughly. Tries every direction within `turn` = (degrees to the sides, degrees up and down)."""
    c0 = s.cams[0]
    a, b = map(rad, turn)
    sig = 7.0 * c0.w / 1600
    st = sig / c0.f
    half = math.atan(0.5 * c0.w / c0.f) / 3
    n = math.ceil(a / half / 2)
    T = []
    for y0 in c0.yaw + np.arange(-n, n + 1) * 2 * half:
        m = S.Model(near, [c0.with_(yaw=y0).scaled(c0.w // 2, c0.h // 2)], 2500, kinds=(0, 1, 2))
        T += (
            [
                (float(S.match([k], m, ed, sig)[0]), k)
                for y in np.arange(y0 - half, y0 + half, st)
                if abs(y - c0.yaw) <= a
                for p in np.arange(-b, b + st / 2, st)
                for k in [c0.with_(yaw=y, pitch=c0.pitch + p)]
            ]
            if len(m.parts[0][0])
            else []
        )
    T.sort(key=lambda t: -t[0])
    out = []
    for g, c in T:
        if all(math.hypot(c.yaw - k.yaw, c.pitch - k.pitch) > 3 * st for _, k in out):
            out.append((g, c))
        if len(out) == 8:
            break
    say('  directions', [(round(g, 3), round(deg(c.yaw), 1), round(deg(c.pitch), 1)) for g, c in out])
    return [[c] for _, c in out]


def first_guess(s, near, ed, say, reach):
    """Start poses without picks: tilt from the vertical lines, heading from the street grid (nearest to the compass), then a search over positions around the GPS fix."""
    d = s.d.get('start', {})
    if 'turn' in d:
        return look_around(s, near, ed, say, d['turn'])
    c0 = s.cams[0]
    N, W = S.lines(s.cams, s.crops)
    p, r, q = (
        (c0.pitch, c0.roll, 0)
        if 'pitch' in d
        else S.upright(N, W, 0.0 if s.pano else c0.pitch, 0.0, 26 if s.pano else 20)
    )
    H = S.headings(N, W, p, r)
    say(
        f'  lines: pitch {deg(p):.1f} roll {deg(r):.1f} (peak {q:.1f}), headings mod 90',
        [(round(deg(a), 1), round(b, 1)) for a, b in H],
    )
    span = rad(d.get('span', 32))
    quarter = lambda A: [
        ((a + k * math.pi / 2 - c0.yaw + math.pi) % (2 * math.pi) - math.pi + c0.yaw, g) for a, g in A for k in range(4)
    ]
    Y = quarter([(a, 1.0) for a, b in H if b > 0.45 * H[0][1]])
    if 'vanish' in s.d:
        Y = quarter(
            [(math.atan((s.d['vanish'] - c0.cx) / (c0.f * g)), g) for g in (1.0, 1.05, 1.1)]
            # straightened by its author: the street shows the heading, and filling the frame again has enlarged the
            # picture by an unknown amount
        )
    Y = [(c0.yaw, 1.0)] if d.get('keep_yaw') else [(y, g) for y, g in Y if abs(y - c0.yaw) < span] or [(c0.yaw, 1.0)]
    node = 4.0
    X, Z = (np.arange(-math.ceil(r / node), math.ceil(r / node) + 1) * node for r in both(reach))
    fine = np.arange(-node / 2, node / 2, 0.5)
    off = np.array([(i, 0, j) for i in fine for j in fine]) if max(both(reach)) else np.zeros((1, 3))
    best = []
    sig = 7.0 if s.pano else 7.0 * c0.w / 1600
    small = [k.scaled(k.w // 2, k.h // 2) for k in s.cams]
    for y, g in Y:
        for gx in X:
            for gz in Z:
                x, z = c0.pos[0] + gx, c0.pos[2] + gz
                yy = (
                    c0.pos[1]
                    if s.st['y'] is not None
                    else float(G.ground(np.array([x]), np.array([z]))[0]) + s.st['eye']
                )
                at = dict(yaw=y, pitch=p, roll=r, pos=np.array([x, yy, z]))
                c = [k.with_(**at, f=k.f * g) for k in s.cams]
                m = S.Model(near, [k.with_(**at, f=k.f * g) for k in small], 500 if s.pano else 2500, kinds=(0, 1, 2))
                e = S.match(c, m, ed, sig, off) - (0 if s.pano else S.SKY * S.sky_error(m, ed))
                far = np.hypot(gx + off[:, 0], gz + off[:, 2]) / (s.st['gps'] or 1e9)
                e = e - 0.02 * far**2
                for i in np.argsort(-e)[:3]:
                    best.append((float(e[i]), [k.with_(pos=k.pos + off[i]) for k in c]))
    best.sort(key=lambda a: -a[0])
    out = []
    for a, c in best:
        if all(abs(c[0].yaw - k[0].yaw) > rad(3) or np.hypot(*(c[0].pos - k[0].pos)[[0, 2]]) > 1.1 for _, k in out):
            out.append((a, c))
        if len(out) == (12 if s.pano else 8):
            break
    say(
        '  starts',
        [
            (round(a, 3), (c[0].pos - c0.pos).round(1).tolist(), round(deg(c[0].yaw), 1), round(c[0].f / c0.f, 2))
            for a, c in out[:6]
        ],
    )
    return [c for _, c in out]


def focus(s, cams, m):
    """Weights that let the exported part of a panorama lead (the massing is off by up to half a metre from house to house); the rest still steadies the position."""
    if not s.pano:
        return
    v = view_cam(s).with_(pos=cams[0].pos)
    m.focus = []
    for p in m.parts:
        q, z = v.project(p[0])
        m.focus.append(
            np.where(
                (z > 0.5)
                & (q[:, 0] > -0.05 * v.w)
                & (q[:, 0] < 1.05 * v.w)
                & (q[:, 1] > -0.05 * v.h)
                & (q[:, 1] < 1.05 * v.h),
                1.0,
                0.3,
            )
        )


def refine(s, scene, cams, ed, plan, picks, free, seed=0, n=None):
    """Rounds of (visible edges of the model, alignment) with the given windows. n = edge points per crop; a small n also means a half-size model, good enough for searching."""
    half = n is not None
    pr = s.prior()
    u = cams[0].w / 1600.0
    n = n or (2500 if s.pano else 9000)
    size = lambda cams: [k.scaled(k.w // 2, k.h // 2) for k in cams] if half else cams
    for i, (a, b) in enumerate(plan):
        m = S.Model(scene, size(cams), n, seed=seed + i)
        focus(s, cams, m)
        cams, _ = S.align(cams, m, ed, pr, a * u, b * u, 12, picks, free if s.pano or i > 1 else free[:7] + [0])
    m = S.Model(scene, size(cams), n, seed=99)
    focus(s, cams, m)
    return cams, m, S.score(cams, m, ed)


def hop(s, scene, best, ed, picks, free, say, reach=3.0):
    """Rows of equal windows give local optima about a bay apart. Map the score over positions and small turns around the best pose, restart from the other peaks until nothing beats it."""
    g = np.arange(-reach, reach + 0.1, 0.25)
    off = np.array([(i, 0, j) for i in g for j in g])
    sig = 4.0 * best[0][0].f / 700
    seen = []
    for r in range(6):
        c = best[0]
        m = S.Model(scene, [k.scaled(k.w // 2, k.h // 2) for k in c], 1200 if s.pano else 4000, seed=5, kinds=(0, 1, 2))
        focus(s, c, m)
        P_ = []
        for dy in (-0.4, 0, 0.4):
            k = [q.with_(yaw=q.yaw + rad(dy)) for q in c]
            e = S.match(k, m, ed, sig, off) + (S.match(k, m, ed, sig, off, view=True) if s.pano else 0)
            P_ += [(float(e[i]), off[i], dy) for i in np.argsort(-e)[:60]]
        P_.sort(key=lambda p: -p[0])
        top = []
        for v, o, dy in P_:
            x = c[0].pos + o
            if np.hypot(o[0], o[2]) > 0.4 and all(
                np.hypot(*(x - y)[[0, 2]]) > 0.45 for y in seen + [t[0] for t in top]
            ):
                top.append((x, dy))
            if len(top) == 4:
                break
        if not top:
            break
        seen += [x for x, _ in top]
        T = [
            refine(
                s,
                scene,
                [q.with_(pos=x, yaw=q.yaw + rad(dy)) for q in c],
                ed,
                ((12, 5), (8, 3)),
                picks,
                free,
                11,
                1200 if s.pano else 4000,
            )
            for x, dy in top
        ]
        new = max(T, key=lambda t: t[2]['gain'])
        if new[2]['gain'] <= best[2]['gain'] + 0.001:
            break
        say(
            f'  hop: gain {best[2]["gain"]:.4f} -> {new[2]["gain"]:.4f}, moved {np.hypot(*(new[0][0].pos - c[0].pos)[[0, 2]]):.2f} m'
        )
        best = new
    return best


def split_error(s, cams, m, ed, free):
    """Repeatability: two poses from two disjoint halves of the buildings, compared where the exported picture shows edges. 90th percentile of half the shift, as a share of its width."""
    bid = np.unique(np.concatenate([p[3] for p in m.parts]))
    side = np.random.default_rng(5).permutation(len(bid)) % 2
    u = cams[0].w / 1600.0
    out = []
    for h in (0, 1):
        mm = object.__new__(type(m))
        mm.parts = [tuple(a[side[np.searchsorted(bid, p[3])] == h] for a in p) for p in m.parts]
        focus(s, cams, mm)
        s.cams = S.align(cams, mm, ed, s.prior(), 8 * u, 3 * u, 10, (), free)[0]
        out.append(view_cam(s) if not s.pano else s.cams[0])
    s.cams = cams
    v = view_cam(s)
    X = G.ModelEdges(s.scene, v.with_(k1=0.0)).X[::7]
    if s.pano:
        R0 = G.rot(cams[0].yaw, cams[0].pitch, cams[0].roll)
        px = [
            v.with_(pos=c.pos).project(((X - c.pos) @ G.rot(c.yaw, c.pitch, c.roll)) @ R0.T + c.pos)[0] for c in out
        ]  # same crop of the panorama under each pose
    else:
        px = [c.project(X)[0] for c in out]
    return float(np.percentile(np.hypot(*(px[0] - px[1]).T) / 2, 90)) / v.w


def view_fit(s):
    """How far the massing is off the exported picture, block by block: median and 80th percentile of the shift (% of the width) over the blocks with a clear answer, and the agreement score there."""
    im, v = flat(s)
    ed = S.Edges(im, S.sky_mask(im, **s.d.get('sky', {})))
    m = S.Model(s.scene, [v], 9000, seed=3)
    u = v.f / 700
    Q = [
        q
        for q in S.blocks([v], m, [ed], 2.5 * u, 2 * u, 12, noise=0.0)
        if q[5] > 2.6 and np.sqrt(np.trace(q[2])) < 0.012 * v.w
    ]
    r = np.array([np.hypot(*q[1]) for q in Q]) / v.w * 100
    return dict(
        off_pct=round(float(np.median(r)), 2) if len(r) else None,
        off80_pct=round(float(np.percentile(r, 80)), 2) if len(r) else None,
        blocks=len(r),
        view_gain=round(float(S.match([v], m, [ed], 3 * u)[0]), 4),
    )


def check_centre(id, say):
    """Notice a photo that was straightened by its author and write into the workbook what that means for the solver."""
    d = book()[id]
    if d['src'].startswith('panoramax') or 'vanish' in d or 'centre' not in d and 'pitch' in d.get('start', {}):
        return
    im = picture(id, d)
    h, w = im.shape[:2]
    v, u, lean, tilt = S.straightened(im, start(d)['f'] or 0.75)
    say(
        f'  the street vanishes at {u:.0f}, {v:.0f} of {w} x {h}; the verticals lean {deg(lean):.1f} degrees, a tilted camera would give {deg(tilt):.1f}'
    )
    if -0.1 * w < u < 1.1 * w and abs(v - h / 2) > 0.025 * w and abs(lean) < 0.65 * abs(tilt):
        update(
            id,
            centre=[w // 2, round(v)],
            vanish=round(u),
            distort=False,
            start={**d.get('start', {}), 'pitch': 0, 'roll': 0, 's_f': 0.1},
        )  # tried on 31 photos: at most .54 for the straightened ones, at least .8 for the others


def solve(id, fresh=False, log=True, rough=False):
    t0 = time.time()
    say = print if log else (lambda *a: None)
    d = book()[id]
    if fresh and 'picks' not in d:
        check_centre(id, say)
    s = Shot(id, pose=not fresh, bare=rough)
    d = s.d
    picks = []
    free = [1] * 6 + ([0, 0] if s.pano else [1, 1 if d.get('distort', True) else 0])
    if 'picks' in d:
        c, picks = resect(s, say)
    if rough:
        s.cams = [c]
        update(
            id,
            pose=dict(
                pos=[round(float(v), 3) for v in c.pos],
                yaw=round(deg(c.yaw), 3),
                pitch=round(deg(c.pitch), 3),
                roll=round(deg(c.roll), 3),
                f=round(c.f / c.w, 5),
                k1=0.0,
            ),
        )
        draw(s, f'{OUT}/{id}.png')
        return
    ed = s.edges()
    if fresh or 'pose' not in d:
        if picks:
            s.cams = [c]
            best = refine(s, s.near(3), s.cams, ed, ((16, 6), (10, 4), (7, 3)), picks, free)
        else:
            c0, n = s.cams, 0
            for reach in s.st['reach']:  # the wide search only when the near one has found nothing convincing
                near = s.near(reach)
                tries = [
                    refine(s, near, c, ed, ((26, 8), (12, 4)), picks, free, 0, 1200 if s.pano else 4000)
                    for c in first_guess(s, near, ed, say, reach)
                ]
                tries.sort(key=lambda t: -t[2]['gain'])
                say(
                    f'  {time.time() - t0:.0f}s refined',
                    [
                        (round(t[2]['gain'], 4), t[0][0].pos.round(1).tolist(), round(deg(t[0][0].yaw), 1))
                        for t in tries[:6]
                    ],
                )
                best, n = hop(s, near, tries[0], ed, picks, free, say), 1
                for x in tries[1:]:  # a second and third start from elsewhere: agreement ends the search
                    if n == 3 or x[2]['gain'] < tries[0][2]['gain'] - 0.09:
                        break
                    if np.hypot(*(x[0][0].pos - best[0][0].pos)[[0, 2]]) < 0.6:
                        continue
                    y = hop(s, near, x, ed, picks, free, say)
                    n += 1
                    same = np.hypot(*(y[0][0].pos - best[0][0].pos)[[0, 2]]) < 0.35
                    best = max(best, y, key=lambda t: t[2]['gain'])
                    if same:
                        break
                if best[2]['gain'] > 0.15:
                    break
                s.cams = c0
        s.cams = best[0]
    cams, m, q = refine(s, s.scene, s.cams, ed, ((8, 4), (7, 3), (6, 2.5)), picks, free, 7)
    s.cams = cams
    c = cams[0]
    sh = split_error(s, cams, m, ed, free)
    pose = dict(
        pos=[round(float(v), 3) for v in c.pos],
        yaw=round(deg(c.yaw), 3),
        pitch=round(deg(c.pitch), 3),
        roll=round(deg(c.roll), 3),
        **({} if s.pano else dict(f=round(c.f / c.w, 5), k1=round(c.k1, 5))),
    )
    e = (
        np.hypot(
            *(
                (c.project(np.array([p[3] for p in picks], float))[0] - np.array([p[1:3] for p in picks], float))
                * [p[4] for p in picks]
            ).T
        )
        if picks
        else []
    )
    fit = dict(
        gain=round(q['gain'], 4),
        sky_pct=round(q['sky_pct'], 2),
        **view_fit(s),
        split_pct=round(sh * 100, 2),
        eye=round(float(c.pos[1] - G.ground(c.pos[:1], c.pos[2:])[0]), 2),
        moved=round(float(math.hypot(c.pos[0] - s.st['x'], c.pos[2] - s.st['z'])), 1),
        **({'picks_pct': [round(float(v) / c.w * 100, 2) for v in e]} if len(e) else {}),
    )
    update(id, pose=pose, fit=fit)
    say(id, pose, fit, f'{time.time() - t0:.0f}s')
    draw(s, f'{OUT}/{id}.png')
    return pose, fit


def view_cam(s):
    """The camera that is exported: a panorama gives a level crop in the direction of "look": [yaw, pitch, horizontal fov, w, h]; a photo keeps its own."""
    c = s.cams[0]
    if not s.pano:
        return c
    yaw, pitch, fovx, w, h = s.d['look']
    return G.Cam(c.pos, rad(yaw), rad(pitch), 0.0, w / 2 / math.tan(rad(fovx) / 2), w, h)


def final_cam(s):
    """Camera of the finished photo: true pinhole, optical centre in the middle. A photo that its author has straightened ("centre") has it far down or far up: there the picture gets an empty band instead of losing a third of its height."""
    v = view_cam(s)
    if s.pano:
        return v
    side = max if s.d.get('centre') else min
    cw, ch = int(2 * side(v.cx, v.w - v.cx)), int(2 * side(v.cy, v.h - v.cy))
    if s.d.get('cut'):
        cw, ch = min(cw, s.d['cut'][0]), min(ch, s.d['cut'][1])  # drop black borders after undistortion
    return v.with_(w=cw, h=ch, cx=cw / 2, cy=ch / 2, k1=0.0)


def frame(v, o):
    """The part [x, y, w, h] of the finished photo (camera v) that is covered by the original (camera o)."""
    x, y = round(v.w / 2 - o.cx), round(v.h / 2 - o.cy)
    a, b = max(x, 0), max(y, 0)
    return [a, b, min(x + o.w, v.w) - a, min(y + o.h, v.h) - b]


def final(s):
    """Finished photo and its camera."""
    v, o = final_cam(s), view_cam(s)
    if s.pano:
        c = s.cams[0]
        return P.Pano(s.img, v.f).crop(G.rot(c.yaw, c.pitch, c.roll).T @ v.M, v.f, v.w, v.h), v
    x, y, w, h = frame(v, o)
    a, b = x - round(v.w / 2 - o.cx), y - round(v.h / 2 - o.cy)
    im = np.zeros((v.h, v.w, 3), np.uint8)
    im[y : y + h, x : x + w] = P.undistort(s.img, o)[b : b + h, a : a + w]
    return im, v


def flat(s):
    """The picture that was solved, without lens distortion, and its camera: the exported crop of a panorama, a photo in full."""
    if s.pano:
        return final(s)
    v = s.cams[0]
    return P.undistort(s.img, v), v.with_(k1=0.0)


def draw(s, f, crop=None, zoom=1.0, grid=False, plain=False, dim=0.8):
    if s.pano and 'look' not in s.d:
        rows = [
            cv2.resize(P.overlay(i, s.scene, c), None, fx=0.6, fy=0.6, interpolation=cv2.INTER_AREA)
            for c, i in zip(s.cams, s.crops)
        ]
        cv2.imwrite(f, np.vstack([np.hstack(rows[:4]), np.hstack(rows[4:])]))
        return
    im, v = flat(s)
    o = im if plain else P.overlay(im, s.scene, v, dim)
    if crop:
        o = P.grid_crop(o, *crop, zoom)
    elif grid:
        o = P.grid_crop(o, 0, 0, o.shape[1], o.shape[0], 1, 100)
    cv2.imwrite(f, o)


def corners(s, v, box, n=60):
    """Visible corners of the massing inside a box of the picture: vertices on the model's edges where the edge turns."""
    e = G.ModelEdges(s.scene, v)
    K, U, iz = e.K, e.U, e.iz
    q, z = v.project(s.scene.v)
    x, y, w, h = box
    k = (z > 0.5) & (q[:, 0] > x) & (q[:, 0] < x + w) & (q[:, 1] > y) & (q[:, 1] < y + h)
    P_, q, z = s.scene.v[k], q[k], z[k]
    m = np.zeros((v.h, v.w), np.uint8)
    i = K != 3
    m[np.clip(U[i, 1].astype(int), 0, v.h - 1), np.clip(U[i, 0].astype(int), 0, v.w - 1)] = 255
    near = cv2.dilate(m, np.ones((3, 3), np.uint8))
    cr = cv2.cornerMinEigenVal(cv2.GaussianBlur(m, (0, 0), 1.2), 7, 3)
    a, b = np.clip(q[:, 0].astype(int), 1, v.w - 2), np.clip(q[:, 1].astype(int), 1, v.h - 2)
    zn = np.stack([iz[b + j, a + i_] for j in (-1, 0, 1) for i_ in (-1, 0, 1)]).max(0)
    ok = (near[b, a] > 0) & (1 / z > zn * 0.985)
    P_, q, c = P_[ok], q[ok], cr[b, a][ok]
    out = []
    for i in np.argsort(-c):
        if all(math.hypot(*(q[i] - q[j])) > 0.035 * w for j in out):
            out.append(i)
        if len(out) >= n:
            break
    return [(q[i], P_[i]) for i in sorted(out, key=lambda i: (q[i][1] // (h / 6), q[i][0]))]


def massing(id):
    """The massing from the present pose in flat shades with a pixel grid and the building numbers, to name picks with: [u, v, building, side]."""
    s = Shot(id, bare=True)
    v = view_cam(s).with_(k1=0.0)
    _, fid, _ = s.scene.render(v)
    b = np.where(fid < 0, -1, s.scene.b[fid])
    N = s.scene.N
    tint = np.random.default_rng(3).uniform(0.75, 1.1, (997, 3))
    im = (
        (np.clip(0.45 + 0.5 * np.abs(N @ [0.36, 0.8, 0.48]), 0, 1)[fid][..., None] * tint[b % 997] * 200)
        .clip(0, 255)
        .astype(np.uint8)
    )
    im[fid < 0] = 245, 235, 225
    im = P.grid_crop(im, 0, 0, v.w, v.h, 1, 100)
    own = np.repeat(s.scene.b, np.diff(s.scene.fs))
    for i, n in zip(*np.unique(b[b > 0], return_counts=True)):
        if n < 5e-4 * v.w * v.h:
            continue
        y, x = np.nonzero(b == i)
        j = np.argmin(np.abs(x - np.median(x)) + np.abs(y - np.median(y)))
        a = (int(np.clip(x[j] - 25, 0, v.w - 60)), int(y[j]))
        t = f'{i}:{s.scene.v[own == i, 1].max():.0f}'
        (tw, th), _ = cv2.getTextSize(t, 0, 0.45, 1)
        cv2.rectangle(im, (a[0] - 2, a[1] - th - 3), (a[0] + tw + 1, a[1] + 3), (250, 250, 250), -1)
        cv2.putText(im, t, a, 0, 0.45, (0, 0, 130), 1, cv2.LINE_AA)
    cv2.imwrite(f'{OUT}/{id}_massing.png', im)


def pick(id, crop, zoom):
    if not crop:
        return massing(id)
    s = Shot(id)
    v = s.cams[0]
    im = P.undistort(s.img, v)
    v = v.with_(k1=0.0)
    o = P.overlay(im, s.scene, v, 0.9)
    C = corners(s, v, crop)
    o = P.grid_crop(o, *crop, zoom)
    for i, (q, X) in enumerate(C):
        a = (int((q[0] - int(crop[0])) * zoom), int((q[1] - int(crop[1])) * zoom))
        cv2.circle(o, a, 5, (0, 255, 255), 1)
        cv2.putText(o, str(i), (a[0] + 6, a[1] - 5), 0, 0.5, (0, 0, 0), 3)
        cv2.putText(o, str(i), (a[0] + 6, a[1] - 5), 0, 0.5, (120, 255, 255), 1)
        print(f'{i:3d}  model at ({q[0]:.0f},{q[1]:.0f})  X = {X[0]:.2f}, {X[1]:.2f}, {X[2]:.2f}')
    cv2.imwrite(f'{OUT}/{id}_pick.png', o)


LIGHT = (
    'day',
    'low-sun',
    'dusk',
    'night',
    'winter',
    'spring',
    'summer',
    'fall',
    'clear',
    'cloudy',
    'overcast',
    'wet',
    'rain',
    'fog',
    'snow',
)


def accept(id, weather=None, wet=None):
    """The overlay has been looked at and is good. Time of day, season and weather become tags."""
    d = book()[id]
    w = weather or d.get('weather', 'clear')
    wet = float(wet if wet is not None else d.get('wet', 0))
    e, n = sun.elevation(d['hour'], d['doy']), d['doy']
    assert d.get('pose'), 'no pose yet'
    t = (
        [t for t in d.get('tags', []) if t not in LIGHT]
        + (['night'] if e < -7 else ['dusk'] if e < 0 else ['day', 'low-sun'] if e < 14 else ['day'])
        + ['winter' if n < 79 or n > 354 else 'spring' if n < 172 else 'summer' if n < 265 else 'fall', w]
        + ['wet'] * (wet > 0.3)
        + ['snow'] * (d.get('env', {}).get('snow', 0) > 0)
    )
    update(id, ok=True, weather=w, wet=wet, tags=list(dict.fromkeys(t)))
    print(id, d['title'], t)


def lanes():
    """The test viewpoints in driving lanes (viewpoints.json) as views. Nobody took a photo exactly there: their pictures come from nearby, for looking and not for measuring. The game puts the camera on its own road."""
    out = []
    w, h = 1920, 1080
    for id, d in json.load(open(LANES)).items():
        x, z = map(float, G.ll2w(*d['at']))
        eye = d.get('eye', 1.15)
        hh, mm = map(int, d['clock'].split(':'))
        ph = [f'.cache/refs/streetscape/{p}.jpg' for p in d['photos']]
        out.append(
            dict(
                id=id,
                title=d['title'],
                file=ph[0] if ph else '',
                credit='listed in docs/research/streetscape.md, section 12',
                licence='free licences',
                w=w,
                h=h,
                pos=[round(x, 3), round(float(G.ground(np.array([x]), np.array([z]))[0]) + eye, 3), round(z, 3)],
                yaw=round(rad((180 - d['heading'] - 16.45) % 360 - 180), 5),
                pitch=round(rad(d.get('pitch', 0)), 5),
                roll=0,
                fovY=round(2 * math.atan(math.tan(rad(75 / 2)) * h / w), 5),
                eye=eye,
                hour=round(hh + mm / 60, 3),
                doy=datetime.date(2026, *map(int, d['date'].split('-'))).timetuple().tm_yday,
                weather=d['weather'],
                wet=d.get('wet', 0),
                note=d['see'],
                tags=d['tags'],
                exact=False,
                photos=ph,
                marks=d['marks'],
                **({'deck': True} if d.get('deck') else {}),
            )
        )
    return out


def export():
    """Finished photos, label maps and data/views.json. Only shots that have changed are worked out again."""
    out, log = [], f'{REF}/export.json'
    seen = json.load(open(log)) if os.path.exists(log) else {}
    for id, d in book().items():
        if not d.get('ok'):
            continue
        f, fm = f'{REF}/{id}.jpg', f'{REF}/{id}_mask.png'
        key = hashlib.md5(
            json.dumps(
                [
                    d.get(k)
                    for k in (
                        'src',
                        'pose',
                        'look',
                        'trim',
                        'centre',
                        'cut',
                        'sky',
                        'skip',
                        'hour',
                        'doy',
                        'weather',
                        'nosun',
                    )
                ]
            ).encode()
        ).hexdigest()
        s = Shot(id, bare=True)
        v = final_cam(s)
        x, y, w, h = part = frame(v, view_cam(s))
        if seen.get(id) != key or not os.path.exists(f) or not os.path.exists(fm):
            im = final(s)[0]
            sky = np.zeros(im.shape[:2], np.uint8)
            sky[y : y + h, x : x + w] = S.sky_mask(im[y : y + h, x : x + w], **d.get('sky', {}))
            cv2.imwrite(f, im, [cv2.IMWRITE_JPEG_QUALITY, 93])
            L.write(
                fm,
                L.labels(
                    im,
                    v,
                    d['hour'],
                    d['doy'],
                    d.get('weather', 'clear') in ('clear', 'cloudy', 'wet') and not d.get('nosun'),
                    sky,
                    d.get('skip', ()),
                    part,
                ),
            )
            seen[id] = key
        m = meta(d['src'])
        site = d['src'].split(':')[0]
        r = lambda a, n=5: round(float(a), n)
        out.append(
            dict(
                id=id,
                title=d['title'],
                file=f,
                credit=d.get('credit')
                or m.get('artist')
                or m.get('who')
                or m.get('username')
                or 'KartaView contributor',
                licence=d.get('licence') or m.get('lic') or 'CC BY-SA 4.0',
                source={
                    'commons': lambda: 'https://commons.wikimedia.org/wiki/' + m['id'].replace(' ', '_'),
                    'panoramax': lambda: 'https://api.panoramax.xyz/#focus=pic&pic=' + m['id'],
                    'kartaview': lambda: (
                        f'https://kartaview.org/details/{m.get("sequenceId")}/{m.get("sequenceIndex")}'
                    ),
                }[site](),
                taken=d.get('taken'),
                w=v.w,
                h=v.h,
                pos=[r(a, 3) for a in v.pos],
                yaw=r(v.yaw),
                pitch=r(v.pitch),
                roll=r(v.roll),
                fovY=r(2 * math.atan(v.h / 2 / v.f)),
                eye=d['fit']['eye'],
                hour=d['hour'],
                doy=d['doy'],
                weather=d.get('weather', 'clear'),
                wet=d.get('wet', 0),
                **({'env': d['env']} if d.get('env') else {}),
                note=d.get('note', ''),
                tags=d.get('tags', []),
                masks=fm,
                **({'frame': part} if part != [0, 0, v.w, v.h] else {}),
                fit=d['fit'],
            )
        )
    out += lanes()
    put(log, json.dumps(seen))
    put('data/views.json', '[\n' + ',\n'.join(' ' + json.dumps(v, ensure_ascii=False) for v in out) + '\n]\n')
    print(len(out), 'views')


def work(f):
    """Runs the lines of a job file one after the other, each in its own process. Lines added meanwhile are taken up; 'end' or 20 minutes without work stops it."""
    n, t = 0, time.time()
    while time.time() - t < 1200:
        q = open(f).read().split('\n')[:-1]  # finished lines only
        if n == len(q):
            time.sleep(1)
            continue
        a = shlex.split(q[n], comments=True)
        n += 1
        if a == ['end']:
            break
        if a:
            print('>', *a, flush=True)
            subprocess.run([sys.executable, '-u', __file__, *a])
            t = time.time()


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    a = sys.argv[1:]
    opt = {}
    pos = []
    i = 1
    while i < len(a):
        if a[i].startswith('--'):
            opt[a[i][2:]] = (
                a[i + 1]
                if i + 1 < len(a) and not a[i + 1].startswith('--') and a[i][2:] in ('crop', 'zoom', 'out')
                else True
            )
            i += 2 if opt[a[i][2:]] is not True else 1
        else:
            pos.append(a[i])
            i += 1
    crop = tuple(int(float(v)) for v in opt['crop'].split(',')) if 'crop' in opt else None
    zoom = float(opt.get('zoom', 3))
    if a[0] == 'add':
        add(pos[0], pos[1], **{p.split('=', 1)[0]: json.loads(p.split('=', 1)[1]) for p in pos[2:]})
    elif a[0] == 'load':
        load(pos[0])
    elif a[0] == 'accept':
        [accept(*p.split(':')) for p in pos]
    elif a[0] == 'set':
        [update(pos[0], **{p.split('=', 1)[0]: json.loads(p.split('=', 1)[1])}) for p in pos[1:]]
    elif a[0] == 'solve':
        for id in pos:
            try:
                solve(id, 'fresh' in opt or 'rough' in opt, rough='rough' in opt)
            except Exception as e:
                print(id, 'FAILED', repr(e)[:300])
                ('trace' in opt) and __import__('traceback').print_exc()
    elif a[0] == 'show':
        for id in pos:
            draw(
                Shot(id),
                opt.get('out', f'{OUT}/{id}_crop.png'),
                crop,
                zoom,
                grid=not crop,
                plain='plain' in opt,
                dim=1.0,
            )
    elif a[0] == 'pick':
        [pick(id, crop, zoom) for id in pos]
    elif a[0] == 'photo':
        for id in pos:
            im = picture(id, book()[id])
            cv2.imwrite(f'{OUT}/{id}_photo.png', P.grid_crop(im, 0, 0, im.shape[1], im.shape[0], 1, 100))
        for id in [] if pos else [k for k in book() if not os.path.exists(f'{REF}/src/{k}.jpg')]:
            try:
                print(id, picture(id, book()[id]).shape, flush=True)
                time.sleep(4)
            except Exception as e:
                print(id, 'FAILED', repr(e)[:200], flush=True)
    elif a[0] == 'export':
        export()
    elif a[0] == 'work':
        work(pos[0])
    elif a[0] == 'ids':
        x, z, r = map(float, pos[0].split(','))
        s = G.Scene(x, z, r, terrain=0)
        own = np.repeat(s.b, np.diff(s.fs))
        print(f'ground {float(G.ground(np.array([x]), np.array([z]))[0]):.1f}')
        for b in np.unique(s.b):
            v = s.v[own == b]
            print(
                f'{b}  y {v[:, 1].min():.1f} to {v[:, 1].max():.1f}, x {v[:, 0].min():.0f} to {v[:, 0].max():.0f}, z {v[:, 2].min():.0f} to {v[:, 2].max():.0f}'
            )
