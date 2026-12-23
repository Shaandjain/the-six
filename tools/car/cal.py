"""Measuring the GT3 RS from photographs: cameras, named points and named curves in one bundle adjustment.
  .cache/venv/bin/python tools/car/cal.py crop 143 600 1000 1200 1500 --s 3 [--gamma 1.6] [--show read,points,curves] [--out x.png]   zoomed crop with a pixel grid, for reading positions by eye
  ... cal.py solve            readings/*.txt -> cameras.json, points.json, curves.json
  ... cal.py ref              undistorted reference images -> .cache/car/ref/<id>.jpg
  ... cal.py overlay          all curves and points drawn on every photo -> .cache/car/ref/overlay_<id>.jpg
  ... cal.py guide            smooth shell through the curves plus simple wheels, wing, mirrors -> guide/*.npz, sections.json, derived curves
  ... cal.py masks            car masks -> .cache/car/ref/<id>_mask.png
  ... cal.py fit              bends the shell to the outlines of all masks (run guide again afterwards)
  ... cal.py outlines         silhouettes in parallel projection -> outlines.json
  ... cal.py check            sizes against the published ones, accuracy per photo -> spec.json
Reading files data/car/readings/<photo>.txt, native pixels of the photo listed in photos.json, one item per line:
  P name side u v [sigma]        point; side L, R (car's own left and right) or C (on the centre line)
  T curve side kind u,v u,v ...  traced curve; kind raw (as read) or loose (seen as the outline of a rounded edge: a hint for the depth, five times the sigma)
  E curve side u v a [b [deg]]   a circle or ellipse as a traced curve: centre, half axes, tilt
  S name u,v ...                 piece of the outline of a rounded surface (tangency, no fixed curve); mirrorL, mirrorR: outline of the mirror housings
  V side curve[/kind][:t0-t1] ...  curves that are visible in this photo: the solver projects them and snaps them to the nearest edge (t0-t1: only that part, 0..1)
  O u,v ...                      polygon of something in front of the car: no snapping inside
  B u,v ...                      piece of the car's outline that only the mask needs (edges, wing, lower parts); it replaces the automatic outline between its ends, as S lines do
  M u,v ...  /  H u,v ... / G    mask corrections: polygon that belongs to the car / to the background / is to be ignored"""

import argparse, json, os, re, sys
import numpy as np, cv2

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *

PHOTOS = load('photos')
SG = {'L': np.array([-1.0, 1, 1]), 'R': np.array([1.0, 1, 1]), 'C': np.array([0.0, 1, 1])}


def photo(k, gray=False):
    im = cv2.imread(path(PHOTOS[k]['file']))
    return cv2.cvtColor(im, cv2.COLOR_BGR2GRAY) if gray else im


def readings(k):
    """parse one reading file"""
    r = dict(points={}, traces=[], sil=[], edge=[], mask=[], hole=[], skip=[], vis=[], hide=[])
    f = os.path.join(DATA, 'readings', k + '.txt')
    if not os.path.exists(f):
        return r
    uv = lambda s: np.array([[float(a) for a in t.split(',')] for t in s])
    for ln, line in enumerate(open(f), 1):
        t = line.split('#')[0].split()
        if not t:
            continue
        try:
            if t[0] == 'P':
                r['points'][t[1], t[2]] = (float(t[3]), float(t[4]), float(t[5]) if len(t) > 5 else 3.0)
            elif t[0] == 'T':
                r['traces'].append(
                    dict(name=t[1], side=t[2], kind=t[3], uv=uv(t[4:]), loose=5 if t[3] == 'loose' else 1)
                )
            elif t[0] == 'E':
                u, v, a, b, g = [float(x) for x in t[3:] + [t[5], '0'][len(t) - 6 :]]
                w = np.linspace(0, 2 * np.pi, 33)
                c, q = np.cos(np.radians(g)), np.sin(np.radians(g))
                r['traces'].append(
                    dict(
                        name=t[1],
                        side=t[2],
                        kind='raw',
                        uv=np.stack(
                            [u + a * np.cos(w) * c - b * np.sin(w) * q, v + a * np.cos(w) * q + b * np.sin(w) * c], 1
                        ),
                    )
                )
            elif t[0] == 'S':
                r['sil'].append(dict(name=t[1], uv=uv(t[2:])))
            elif t[0] in 'MHGOB':
                r[dict(M='mask', H='hole', G='skip', O='hide', B='edge')[t[0]]].append(uv(t[1:]))
            elif t[0] == 'V':
                for x in t[2:]:
                    m = re.fullmatch(r'(\w+?)(?:/(line|step))?(?::([\d.]+)-([\d.]+))?', x)
                    r['vis'].append((m[1], t[1], m[2], (float(m[3] or 0), float(m[4] or 1))))
            else:
                raise ValueError('unknown item')
        except Exception as e:
            raise SystemExit(f'{f}:{ln}: {e}: {line.strip()[:80]}')
    return r


def native_cams():
    """solved cameras of the untouched photos (with radial term)"""
    f = os.path.join(DATA, 'cameras.json')
    if not os.path.exists(f):
        return {}
    return {
        k: Cam(v['f'], v['cx'], v['cy'], PHOTOS[k]['w'], PHOTOS[k]['h'], rodrigues(v['r']), v['C'], v['k1'], k)
        for k, v in ((k, c['native']) for k, c in json.load(open(f))['cameras'].items())
    }


# ---------------------------------------------------------------- crop tool
COL = [
    (60, 60, 255),
    (60, 220, 60),
    (255, 140, 40),
    (0, 220, 255),
    (255, 60, 255),
    (255, 255, 0),
    (0, 128, 255),
    (180, 105, 255),
]


def draw_poly(im, uv, col, th=1, closed=False):
    if len(uv) > 1:
        cv2.polylines(
            im,
            [np.round((np.asarray(uv) - 0.5) * 16).astype(np.int32).reshape(-1, 1, 2)],
            closed,
            col,
            th,
            cv2.LINE_AA,
            4,
        )


def label(im, s, x, y, col=(0, 255, 255), size=0.42):
    x, y = int(x), int(y)
    cv2.putText(im, s, (x, y), cv2.FONT_HERSHEY_SIMPLEX, size, (0, 0, 0), 3, cv2.LINE_AA)
    cv2.putText(im, s, (x, y), cv2.FONT_HERSHEY_SIMPLEX, size, col, 1, cv2.LINE_AA)


def crop_view(k, x0, y0, x1, y1, s, gamma=1.0, grid=True, show=(), names=True, clahe=False, only=()):
    im = photo(k)
    H, W = im.shape[:2]
    x0, y0, x1, y1 = max(0, x0), max(0, y0), min(W, x1), min(H, y1)
    c = cv2.resize(im[y0:y1, x0:x1], None, fx=s, fy=s, interpolation=cv2.INTER_CUBIC if s > 1 else cv2.INTER_AREA)
    if clahe:
        l = cv2.cvtColor(c, cv2.COLOR_BGR2LAB)
        l[..., 0] = cv2.createCLAHE(4.0, (6, 6)).apply(l[..., 0])
        c = cv2.cvtColor(l, cv2.COLOR_LAB2BGR)
    if gamma != 1:
        c = (np.clip(c / 255.0, 0, 1) ** (1 / gamma) * 255).astype(np.uint8)
    q = lambda uv: (np.asarray(uv, float) - [x0, y0]) * s
    inside = lambda p: (
        (p[..., 0] > -40) & (p[..., 0] < c.shape[1] + 40) & (p[..., 1] > -40) & (p[..., 1] < c.shape[0] + 40)
    )
    if grid:
        step = next(g for g in (5, 10, 20, 25, 50, 100, 200, 500) if g * s >= 55)
        ov = c.copy()
        for g in range((x0 // step + 1) * step, x1, step):
            cv2.line(ov, (int((g - x0) * s), 0), (int((g - x0) * s), c.shape[0]), (255, 0, 255), 1)
        for g in range((y0 // step + 1) * step, y1, step):
            cv2.line(ov, (0, int((g - y0) * s)), (c.shape[1], int((g - y0) * s)), (255, 255, 0), 1)
        c = cv2.addWeighted(ov, 0.38, c, 0.62, 0)
        for g in range((x0 // step + 1) * step, x1, step):
            label(c, str(g), (g - x0) * s + 2, 12, size=0.4)
            label(c, str(g), (g - x0) * s + 2, c.shape[0] - 4, size=0.4)
        for g in range((y0 // step + 1) * step, y1, step):
            label(c, str(g), 1, (g - y0) * s + 4, size=0.4)
    r = readings(k)
    cams = native_cams()
    if 'read' in show:
        for i, t in enumerate(
            r['traces']
            + [dict(name='S:' + a['name'], uv=a['uv'], side='') for a in r['sil']]
            + [dict(name='mask', uv=a, side='') for a in r['mask'] + r['hole']]
        ):
            if only and t['name'] not in only:
                continue
            p = q(t['uv'])
            draw_poly(c, p, COL[i % 8])
            m = p[inside(p)]
            if names and len(m):
                label(c, t['name'], *m[len(m) // 2], COL[i % 8], 0.36)
        for (n, sd), v in r['points'].items():
            p = q(v[:2])
            if inside(p):
                cv2.drawMarker(c, tuple(int(a) for a in p), (0, 0, 255), cv2.MARKER_CROSS, 13, 1, cv2.LINE_AA)
                label(c, n if names else '', p[0] + 5, p[1] - 4, (0, 255, 255), 0.38)
    if k in cams and 'curves' in show:
        C = Curves()
        for i, n in enumerate(C):
            if only and n not in only:
                continue
            for sd, P in zip(('', '-'), C.sides(n)):
                uv, z = cams[k].project(P, True)
                p = q(uv)
                draw_poly(c, p[z > 0.3], COL[i % 8], 1, C.closed(n))
                m = p[inside(p) & (z > 0.3)]
                if names and len(m):
                    label(c, n + sd, *m[len(m) // 2], COL[i % 8], 0.36)
    if k in cams and 'points' in show:
        P = Points()
        for n in P:
            for sd in [1, -1] if P.info[n]['side'] == 'S' else [1]:
                uv, z = cams[k].project(P[n] * [sd, 1, 1], True)
                p = q(uv[0])
                if z[0] > 0.3 and inside(p):
                    cv2.circle(c, tuple(int(a) for a in p), 4, (0, 255, 0), 1, cv2.LINE_AA)
                    label(c, n + ('' if sd > 0 else '-') if names else '', p[0] + 5, p[1] + 10, (0, 255, 0), 0.36)
    return c


def cmd_crop(a):
    im = crop_view(
        a.photo,
        a.x0,
        a.y0,
        a.x1,
        a.y1,
        a.s,
        a.gamma,
        not a.nogrid,
        a.show.split(',') if a.show else (),
        not a.nonames,
        a.clahe,
        a.only.split(',') if a.only else (),
    )
    out = a.out or os.path.join(REF, 'work', f'crop_{a.photo}.png')
    cv2.imwrite(out, im)
    print(out, im.shape[1::-1])


# ---------------------------------------------------------------- bundle adjustment
# unknowns: 10 per photo (rotation vector, position, log focal length, principal point, radial term), 3 per point, 3
# per curve control point, 4 per individual car (wheel offsets).
NC = 10
WHEEL = {
    'hub_f': 0,
    'hub_r': 1,
    # these move with the suspension of the individual car: per-car height offsets, plus a steering offset of the front hub
    # faces
}


def drot(r, h=1e-6):
    """rotation matrix and its derivatives with respect to the rotation vector"""
    return rodrigues(r), [(rodrigues(r + h * e) - rodrigues(r - h * e)) / (2 * h) for e in np.eye(3)]


def proj_jac(c, w, h, X):
    """native pixel positions of X and derivatives by camera (n,2,10) and by point (n,2,3)"""
    S = max(w, h)
    R, dR = drot(c[:3])
    q = X - c[3:6]
    Y = q @ R.T
    z = np.maximum(Y[:, 2], 0.05)
    a, b = Y[:, 0] / z, Y[:, 1] / z
    r2 = a * a + b * b
    k = c[9]
    d = 1 + k * r2
    f = np.exp(c[6]) * S
    uv = np.stack([f * a * d + w / 2 + c[7] * S, f * b * d + h / 2 + c[8] * S], 1)
    n = len(X)
    A = np.zeros((n, 2, 2))
    A[:, 0, 0] = f * (d + 2 * k * a * a)
    A[:, 0, 1] = A[:, 1, 0] = f * 2 * k * a * b
    A[:, 1, 1] = f * (d + 2 * k * b * b)
    B = np.zeros((n, 2, 3))
    B[:, 0, 0] = B[:, 1, 1] = 1 / z
    B[:, 0, 2] = -a / z
    B[:, 1, 2] = -b / z
    G = A @ B
    JX = G @ R
    Jc = np.zeros((n, 2, NC))
    Jc[:, :, 3:6] = -JX
    for i in range(3):
        Jc[:, :, i] = np.einsum('nij,nj->ni', G, q @ dR[i].T)
    Jc[:, 0, 6], Jc[:, 1, 6] = f * a * d, f * b * d
    Jc[:, 0, 7] = Jc[:, 1, 8] = S
    Jc[:, 0, 9], Jc[:, 1, 9] = f * a * r2, f * b * r2
    return uv, Jc, JX


def cam_vec(cam):
    """Cam -> parameter vector"""
    S = max(cam.w, cam.h)
    return np.concatenate(
        [
            cv2.Rodrigues(cam.R)[0].ravel(),
            cam.C,
            [np.log(cam.f / S), (cam.cx - cam.w / 2) / S, (cam.cy - cam.h / 2) / S, cam.k1],
        ]
    )


def vec_cam(c, k):
    w, h = PHOTOS[k]['w'], PHOTOS[k]['h']
    S = max(w, h)
    return Cam(np.exp(c[6]) * S, w / 2 + c[7] * S, h / 2 + c[8] * S, w, h, rodrigues(c[:3]), c[3:6], c[9], k)


def look(pos, target, roll=0.0):
    """rotation vector of a camera at pos looking at target"""
    f = np.asarray(target, float) - pos
    f /= np.linalg.norm(f)
    r = np.cross(f, [0, 1, 0])
    r /= np.linalg.norm(r)
    d = np.cross(f, r)
    return cv2.Rodrigues(np.stack([r, d, f]))[0].ravel()


def resect(k, known, pos, f0=1.2, target=(0, 0.6, 0), verbose=True):
    """first camera for one photo from its P readings of already known 3D points {name: xyz (x >= 0 side)}"""
    from scipy.optimize import least_squares

    w, h = PHOTOS[k]['w'], PHOTOS[k]['h']
    r = readings(k)['points']
    it = [(n, s, v) for (n, s), v in r.items() if n in known]
    X = np.array([known[n] * SG[s] for n, s, _ in it])
    U = np.array([v[:2] for _, _, v in it])
    S = max(w, h)
    pos = np.array(pos, float)

    def fun(c):
        return np.concatenate(
            [
                ((proj_jac(c, w, h, X)[0] - U) / (S * 1e-3)).ravel(),
                [c[7] / 0.06, c[8] / 0.06, c[9] / 0.05, (c[6] - np.log(f0)) / 0.7],
            ]
        )

    s = least_squares(
        fun,
        np.concatenate([look(pos, target), pos, [np.log(f0), 0, 0, 0]]),
        loss='soft_l1',
        x_scale='jac',
        max_nfev=2000,
    )
    e = np.linalg.norm(proj_jac(s.x, w, h, X)[0] - U, axis=1)
    if verbose:
        print(
            k,
            'resected from',
            len(it),
            'points, position',
            np.round(s.x[3:6], 2),
            'f/size %.2f' % np.exp(s.x[6]),
            'median error %.1f px' % np.median(e),
            'worst',
            [(it[i][0], it[i][1], round(float(e[i]), 1)) for i in np.argsort(-e)[:5]],
        )
    return s.x, e


# ---- curves are uniform cubic B-splines (control points are the unknowns)
def basis(t, n, closed, deriv=False):
    """indices [m,4] and weights [m,4] of the control points for parameters t (open: 0..n-3, closed: 0..n)"""
    t = np.asarray(t, float)
    i = np.floor(t).astype(int)
    i = i % n if closed else np.clip(i, 0, n - 4)
    u = t - np.floor(t) if closed else t - i
    w = (
        np.stack([-((1 - u) ** 2) / 2, (3 * u * u - 4 * u) / 2, (-3 * u * u + 2 * u + 1) / 2, u * u / 2], 1)
        if deriv
        else np.stack([(1 - u) ** 3, 3 * u**3 - 6 * u * u + 4, -3 * u**3 + 3 * u * u + 3 * u + 1, u**3], 1) / 6
    )
    j = i[:, None] + np.arange(4)
    return (j % n if closed else j), w


def spl(Q, t, closed):
    i, w = basis(t, len(Q), closed)
    return (Q[i] * w[..., None]).sum(1)


def spl_fit(P, n, closed, smooth=1e-3):
    """control points of the spline closest to a polyline"""
    P = resample(P, 12 * n, closed=closed)
    t = np.arange(len(P)) / len(P) * n if closed else np.linspace(0, n - 3, len(P))
    i, w = basis(t, n, closed)
    A = np.zeros((len(P), n))
    np.put_along_axis(A, i, w, 1)
    D = np.eye(n) - 2 * np.roll(np.eye(n), 1, 1) + np.roll(np.eye(n), 2, 1)
    D = D if closed else D[:-2]
    return np.linalg.solve(A.T @ A + smooth * D.T @ D, A.T @ P)


def dense(n, closed, k=10):
    return np.arange(n * k + 1) / k if closed else np.arange((n - 3) * k + 1) / k


def names_table():
    """readings/names.txt -> (curve definitions, aliases, point notes, derived points)"""
    C, A, N, E = {}, {}, {}, {}
    for line in open(os.path.join(DATA, 'readings', 'names.txt')):
        t = line.split('#')[0].split()
        if not t:
            continue
        if t[0] == 'C':
            op = dict(x.split('=') for x in t[7:] if '=' in x)
            o = t[5] == 'o'
            C[t[1]] = dict(
                side=t[2],
                kind=t[3],
                n=int(t[4]),
                closed=o and t[2] != 'C',
                loop=o and t[2] == 'C',
                ends=[None if x == '-' else x for x in t[5].split(',')] if ',' in t[5] else [None, None],
                group=t[6],
                note=' '.join(x for x in t[7:] if '=' not in x),
                init=op.get('init'),
                plane=(lambda q: ('xyz'.index(q[0]), float(q[1]), float(q[2])))(op['plane'].split(':'))
                if 'plane' in op
                else None,
                smooth=float(op.get('s', 0.25 if o else 0.05)),
                start=[[float(v) for v in p.split(',')] for p in op['start'].split(';')] if 'start' in op else None,
                wall=(lambda q: (q[0], float(q[1]), float(q[2])))(op['wall'].split(':')) if 'wall' in op else None,
            )
        elif t[0] == 'A':
            A[t[1]] = t[2]
        elif t[0] == 'N':
            N[t[1]] = dict(group=t[2], note=' '.join(t[3:]))
        elif t[0] == 'D':
            E[t[1]] = dict(curve=t[2], rule=t[3], group=t[4], note=' '.join(t[5:]))
    return C, A, N, E


def seg_dist(uv, q):
    """distance of points to a polyline: (distance, segment index, fraction along it)"""
    a, b = q[:-1], q[1:]
    d = b - a
    L = np.maximum((d * d).sum(1), 1e-12)
    s = np.clip(((uv[:, None] - a) * d).sum(2) / L, 0, 1)
    e = np.linalg.norm(uv[:, None] - a - s[..., None] * d, axis=2)
    j = e.argmin(1)
    r = np.arange(len(uv))
    return e[r, j], j, s[r, j]


class Solver:
    """One Gauss-Newton problem (Levenberg damping, exact Cholesky on the ~3000 unknowns, robust re-weighting):
    points      pixel residual / sigma, both sides of the car share one unknown
    curves      distance of traced samples to the projected curve along its normal; the matching parameter is refreshed every iteration
    priors      wheelbase and hub heights, overall size, principal point, radial term, smooth curves, curve ends on named points"""

    def __init__(s, cams, pts, ctrl, defs, obs_p, obs_c, opt=None):
        s.o = dict(point=1.0, curve=1.0, smooth=0.05, prior=0.05, cp=1.5, cc=2.0, anchor=0.003)
        s.o.update(opt or {})
        s.k = list(cams)
        s.c = {k: np.array(v, float) for k, v in cams.items()}
        s.P = {n: np.array(p, float) for n, p in pts.items()}
        s.Q = {n: np.array(q, float) for n, q in ctrl.items()}
        s.P0, s.Q0, s.c0 = (
            {n: p.copy() for n, p in s.P.items()},
            {n: q.copy() for n, q in s.Q.items()},
            {k: v.copy() for k, v in s.c.items()},
        )
        s.d, s.op, s.oc = defs, obs_p, [o for o in obs_c if o['name'] in s.Q]
        s.cars = sorted({PHOTOS[k]['car'] for k in s.k})
        s.W = {c: np.zeros(3) for c in s.cars}
        s.ic = {k: i * NC for i, k in enumerate(s.k)}
        n = NC * len(s.k)
        s.iw = {c: n + 3 * i for i, c in enumerate(s.cars)}
        n += 3 * len(s.cars)
        s.ip = {p: n + 3 * i for i, p in enumerate(s.P)}
        n += 3 * len(s.P)
        s.iq = {}
        for q in s.Q:
            s.iq[q] = n
            n += 3 * len(s.Q[q])
        s.n = n
        s.known, s.pside = list(KNOWN), {}

    def point(s, name, side, car):
        """position of a named point on one car (wheels sit at that car's own height)"""
        X = s.P[name] * SG[side]
        w = s.W[car]
        if name in WHEEL:
            X = X + [0, w[WHEEL[name]], w[2] * (1 if side == 'R' else -1) * (name == 'hub_f')]
        return X

    def match(s):
        """closest spline parameter for every curve sample, samples beyond an open end are dropped"""
        s.m = []
        for o in s.oc:
            n = o['name']
            Q, d = s.Q[n], s.d[n]
            t = dense(len(Q), d['closed'])
            X = spl(Q, t, d['closed'])
            cam = vec_cam(s.c[o['photo']], o['photo'])
            best = None
            for sd in 'RL' if d['side'] == 'C' else o['side']:
                m = (
                    len(X) if o['side'] in (sd, 'C') else max(2, int(np.argmax(np.append(X[:, 0], 9) > 0.25)))
                )  # a trace of one half may run a little past the centre line
                q = cam.project(X[:m] * SG[sd])
                e, j, f = seg_dist(o['uv'], q)
                tt = t[j] + f * (t[1] - t[0])
                T = q[j + 1] - q[j]
                T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-9)
                r = dict(e=e, t=tt, T=T, sg=np.tile(SG[sd], (len(e), 1)))
                if best is None:
                    best = r
                else:
                    w = r['e'] < best['e']
                    best = {k: np.where(w if best[k].ndim == 1 else w[:, None], r[k], best[k]) for k in r}
            ok = np.ones(len(best['t']), bool)
            if not d['closed']:
                q0, q1 = best['t'] <= 1e-6, best['t'] >= t[-1] - 1e-6
                ok &= ~((q0 & (d['side'] != 'C')) | (q1 & (not d['loop']))) | (best['e'] < 1.0 * o['sigma'])
            s.m.append(dict(best, ok=ok & (best['e'] < o.get('gate', 60) * o['sigma'])))

    def residuals(s, jac=True):
        R, I, J, V, G, K = [], [], [], [], [], []
        # residual blocks, (row, column, value) triplets, robust group: 0 none, 1 point, 2 curve; statistical weight of
        # the row
        nr = 0

        def add(r, cols, vals, g, k=1.0):
            nonlocal nr
            r = np.atleast_1d(r)
            m = len(r)
            R.append(r)
            G.append(np.full(m, g))
            K.append(np.broadcast_to(np.asarray(k, float), m))
            if jac:
                cols = np.broadcast_to(np.asarray(cols), (m, np.shape(vals)[1]))
                I.append(np.repeat(np.arange(nr, nr + m), cols.shape[1]))
                J.append(cols.ravel())
                V.append(np.asarray(vals, float).ravel())
            nr += m

        s.tag = []
        for k in s.k:
            w, h = PHOTOS[k]['w'], PHOTOS[k]['h']
            it = [(n, sd, v) for (n, sd), v in s.op[k].items() if n in s.P]
            car = PHOTOS[k]['car']
            if it:
                X = np.array([s.point(n, sd, car) for n, sd, _ in it])
                uv, Jc, JX = proj_jac(s.c[k], w, h, X)
                sig = np.array([v[2] for *_, v in it])
                r = (uv - np.array([v[:2] for *_, v in it])) / sig[:, None] * s.o['point']
                q = s.o['point'] / sig[:, None, None]
                cols = np.array(
                    [np.r_[np.arange(NC) + s.ic[k], np.arange(3) + s.ip[n], np.arange(3) + s.iw[car]] for n, _, _ in it]
                )
                S = np.array([SG[sd] for _, sd, _ in it])
                JW = np.zeros((len(it), 2, 3))
                for i, (n, sd, _) in enumerate(it):
                    if n in WHEEL:
                        JW[i, :, WHEEL[n]] = JX[i, :, 1]
                        JW[i, :, 2] = JX[i, :, 2] * (1 if sd == 'R' else -1) * (n == 'hub_f')
                full = np.concatenate([Jc, JX * S[:, None], JW], 2) * q
                s.tag += [('p', k, n, sd) for n, sd, _ in it for _ in (0, 1)]
                add(r.ravel(), np.repeat(cols, 2, 0), full.reshape(-1, NC + 6), 1)
            # weak camera priors
            p = PHOTOS[k]
            c = s.c[k]
            spp = p.get('pp', 0.02)
            add(
                [c[7] / spp, c[8] / spp, c[9] / 0.04],
                (np.array([7, 8, 9]) + s.ic[k])[:, None],
                np.array([[1 / spp], [1 / spp], [1 / 0.04]]),
                0,
            )
            s.tag += [('prior', k)] * 3
        for o, m in zip(s.oc, s.m):
            ok = m['ok']
            if not ok.any():
                continue
            k, n = o['photo'], o['name']
            Q = s.Q[n]
            i, w = basis(m['t'][ok], len(Q), s.d[n]['closed'])
            sg = m['sg'][ok]
            X = (Q[i] * w[..., None]).sum(1) * sg
            uv, Jc, JX = proj_jac(s.c[k], PHOTOS[k]['w'], PHOTOS[k]['h'], X)
            T = m['T'][ok]
            N = np.stack([-T[:, 1], T[:, 0]], 1)
            kw = s.o['curve'] * np.broadcast_to(o['w'], len(m['ok']))[ok]
            q = kw / o['sigma']
            r = ((uv - o['uv'][ok]) * N).sum(1) * q
            Jn = np.einsum('ni,nij->nj', N, JX) * sg * q[:, None]
            cols = np.concatenate(
                [
                    np.tile(np.arange(NC) + s.ic[k], (len(r), 1)),
                    (s.iq[n] + 3 * i[:, :, None] + np.arange(3)).reshape(len(r), 12),
                ],
                1,
            )
            add(
                r,
                cols,
                np.concatenate(
                    [np.einsum('ni,nij->nj', N, Jc) * q[:, None], (Jn[:, None] * w[:, :, None]).reshape(len(r), 12)], 1
                ),
                2,
                kw,
            )
            s.tag += [('c', k, n, o['side'])] * len(r)
        # curve regularity: third differences small, weak pull to the start, ends on named points, centre curves start
        # on the symmetry plane at right angles
        for n, Q in s.Q.items():
            d = s.d[n]
            m = len(Q)
            c = d['closed']
            h = np.linalg.norm(np.diff(Q, axis=0), axis=1).mean()
            i = np.arange(m if c else m - 3)
            j = np.stack([i, i + 1, i + 2, i + 3], 1) % m
            z = d.get('smooth', s.o['smooth']) * h
            w = np.array([-1, 3, -3, 1.0]) / z
            r = np.einsum('ijk,j->ik', Q[j], w)
            for a in range(3):
                add(r[:, a], s.iq[n] + 3 * j + a, np.tile(w, (len(j), 1)), 0)
                s.tag += [('smooth', n)] * len(j)
            if d['plane']:
                a, v, sg = d['plane']
                add((Q[:, a] - v) / sg, s.iq[n] + 3 * np.arange(m)[:, None] + a, np.full((m, 1), 1 / sg), 0)
                s.tag += [('plane', n)] * m
            if (
                d['wall'] and d['wall'][0] in s.Q
            ):  # stays on the vertical wall above and below another curve (inset inwards by a known amount)
                w0, off, sg = d['wall']
                W = spl(s.Q[w0], dense(len(s.Q[w0]), s.d[w0]['closed']), s.d[w0]['closed'])[:, [0, 2]]
                W = np.concatenate([W[:0:-1] * [-1, 1], W]) if s.d[w0]['side'] == 'C' else W
                t = dense(m, c, 3)
                i, w = basis(t, m, c)
                X = (Q[i] * w[..., None]).sum(1)
                e, j, f = seg_dist(X[:, [0, 2]], W)
                T = W[j + 1] - W[j]
                T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-9)
                N = np.stack([-T[:, 1], T[:, 0]], 1)
                r = ((X[:, [0, 2]] - W[j] - f[:, None] * (W[j + 1] - W[j])) * N).sum(1)
                ok = np.abs(np.abs(r) - e) < 1e-6
                k = len(t)
                add(
                    np.where(ok, r - off, 0) / sg,
                    np.concatenate([s.iq[n] + 3 * i, s.iq[n] + 3 * i + 2], 1),
                    np.concatenate([w * N[:, :1], w * N[:, 1:]], 1) * ok[:, None] / sg,
                    0,
                )
                s.tag += [('wall', n)] * k
            z = d.get('prior', s.o['prior'])
            add(((Q - s.Q0[n]) / z).ravel(), (s.iq[n] + np.arange(3 * m))[:, None], np.full((3 * m, 1), 1 / z), 0)
            s.tag += [('prior', n)] * 3 * m
            for t in [0.0] + [m - 3.0] * d['loop'] if d['side'] == 'C' else []:
                i, w = basis([t], m, False)
                _, dw = basis([t], m, False, True)
                i = i[0]
                add([w[0] @ Q[i, 0] / 1e-4], s.iq[n] + 3 * i[None], w / 1e-4, 0)
                [add([dw[0] @ Q[i, a] / (0.02 * h)], s.iq[n] + 3 * i[None] + a, dw / (0.02 * h), 0) for a in (1, 2)]
                s.tag += [('sym', n)] * 3
            for e, t in zip(d['ends'] if not c else (), (0.0, m - 3.0)):
                if e in s.P:
                    i, w = basis([t], m, False)
                    X = w[0] @ Q[i[0]]
                    for a in range(3):
                        add(
                            [(X[a] - s.P[e][a]) / 0.0015],
                            np.r_[s.iq[n] + 3 * i[0] + a, s.ip[e] + a][None],
                            np.r_[w[0], -1][None] / 0.0015,
                            0,
                        )
                        s.tag += [('end', n)]
                elif (
                    s.o['anchor'] and d['side'] != 'C' or t > 0 and s.o['anchor'] and not d['loop']
                ):  # a free end keeps its place along the curve: sliding costs nothing otherwise
                    i, w = basis([t], m, False)
                    X, X0 = w[0] @ Q[i[0]], w[0] @ s.Q0[n][i[0]]
                    T = basis([t], m, False, True)[1][0] @ s.Q0[n][i[0]]
                    T /= max(np.linalg.norm(T), 1e-9)
                    add(
                        [(X - X0) @ T / s.o['anchor']],
                        (s.iq[n] + 3 * i[0][:, None] + np.arange(3)).reshape(1, 12),
                        (w[0][:, None] * T).reshape(1, 12) / s.o['anchor'],
                        0,
                    )
                    s.tag += [('anchor', n)]

        # known dimensions and frame
        def prior(p, a, v, sg):
            add([(s.P[p][a] - v) / sg], [[s.ip[p] + a]], [[1 / sg]], 0)
            s.tag.append(('known', p, a))

        for p, q in s.P.items():
            if s.pside.get(p) == 'C':
                prior(p, 0, 0, 1e-5)
            for a in range(3):
                prior(p, a, s.P0[p][a], 0.25)
        for p, a, v, sg in s.known:
            if p in s.P:
                prior(p, a, v, sg)
        for c in s.cars:
            sg = np.array([0.0005, 0.0005, 0.012] if c == REF_CAR else [0.008, 0.008, 0.012])
            add(s.W[c] / sg, (s.iw[c] + np.arange(3))[:, None], 1 / sg[:, None], 0)
            s.tag += [('ride', c)] * 3
        R, G, s.K = np.concatenate(R), np.concatenate(G), np.concatenate(K)
        if not jac:
            return R, G, None
        from scipy.sparse import csr_matrix

        return R, G, csr_matrix((np.concatenate(V), (np.concatenate(I), np.concatenate(J))), (nr, s.n))

    def weights(s, R, G):
        w = np.ones(len(R))
        g = G == 1
        e = np.hypot(R[g][0::2], R[g][1::2])
        w[g] = np.repeat(1 / (1 + (e / s.o['cp']) ** 2 / 2), 2)
        g = G == 2
        w[g] = 1 / (1 + (R[g] / s.K[g] / s.o['cc']) ** 2)
        return w

    def cost(s, R, G):
        g = G == 1
        e = np.hypot(R[g][0::2], R[g][1::2])
        a, b = s.o['cp'], s.o['cc']
        return (
            (R[G == 0] ** 2).sum()
            + (2 * a * a * np.log1p((e / a) ** 2 / 2)).sum()
            + (b * b * s.K[G == 2] ** 2 * np.log1p((R[G == 2] / s.K[G == 2] / b) ** 2)).sum()
        )

    def get(s):
        return np.concatenate(
            [s.c[k] for k in s.k] + [s.W[c] for c in s.cars] + [s.P[p] for p in s.P] + [q.ravel() for q in s.Q.values()]
        )

    def put(s, x):
        for k in s.k:
            s.c[k] = x[s.ic[k] : s.ic[k] + NC].copy()
        for c in s.cars:
            s.W[c] = x[s.iw[c] : s.iw[c] + 3].copy()
        for p in s.P:
            s.P[p] = x[s.ip[p] : s.ip[p] + 3].copy()
        for q in s.Q:
            s.Q[q] = x[s.iq[q] : s.iq[q] + s.Q[q].size].reshape(-1, 3).copy()

    def run(s, n=30, verbose=True, tol=1e-4):
        from scipy.linalg import cho_factor, cho_solve

        lam = 1e-3
        for it in range(n):
            s.match()
            R, G, J = s.residuals()
            w = s.weights(R, G)
            f0 = s.cost(R, G)
            A = (J.T @ J.multiply(w[:, None]).tocsr()).toarray()
            g = J.T @ (w * R)
            x = s.get()
            D = np.diag(A).copy()
            for _ in range(8):
                M = A.copy()
                M[np.diag_indices(s.n)] += lam * D + 1e-9
                dx = -cho_solve(cho_factor(M, lower=True, overwrite_a=True, check_finite=False), g, check_finite=False)
                s.put(x + dx)
                f1 = s.cost(*s.residuals(False)[:2])
                if f1 < f0:
                    lam = max(lam / 5, 1e-9)
                    break
                s.put(x)
                lam *= 8
            else:
                break
            if verbose and (it % 5 == 0 or it == n - 1):
                print(f'  iteration {it:3d} cost {f0:.1f} -> {f1:.1f} lambda {lam:.0e}', flush=True)
            if f0 - f1 < tol * f0:
                break
        s.match()
        s.R, s.G, s.J = s.residuals()
        return s

    def covariance(s):
        """covariance matrix of all unknowns, scaled by the actual scatter"""
        from scipy.linalg import cho_factor, cho_solve

        w = s.weights(s.R, s.G)
        A = (s.J.T @ s.J.multiply(w[:, None]).tocsr()).toarray()
        A[np.diag_indices(s.n)] += 1e-9
        g = s.G > 0
        z = max(1.0, float((w[g] * s.R[g] ** 2).sum() / max(1, g.sum() * 0.8)))
        return cho_solve(cho_factor(A, lower=True), np.eye(s.n)) * z


# what is known beforehand: point, axis, value, sigma. Frame: hubs on z = -+WB/2, their heights and faces from
# published tracks and tyre sizes
KNOWN = [
    ('hub_f', 2, ZF, 0.001),
    ('hub_r', 2, ZR, 0.001),
    ('hub_f', 1, 0.343, 0.0015),
    ('hub_r', 1, 0.362, 0.0015),
    ('hub_f', 0, 0.904, 0.004),
    ('hub_r', 0, 0.873, 0.004),
    ('mirror_o', 0, 2.027 / 2, 0.004),
]
# nine photos show this car and only they show its hubs: the frame stands on its wheels, the bodies of the others may
# ride a little higher or lower
REF_CAR = 'white'


def car_rays(cam, uv, side):
    """viewing rays of pixels seen in the right-hand half of the car (readings of the left side are mirrored)"""
    c, d = cam.rays(uv)
    m = SG[side] if side != 'C' else np.ones(3)
    return np.tile(c * m, (len(d), 1)), d * m


def triangulate(rays, prior=None):
    """point nearest to a bundle of rays [(c, d, weight)]"""
    A, b = np.zeros((3, 3)), np.zeros(3)
    for c, d, w in rays:
        M = (np.eye(3) - np.outer(d, d)) * w
        A += M
        b += M @ c
    if prior is not None:
        A += np.eye(3) * 1e-3
        b += np.asarray(prior) * 1e-3
    return np.linalg.solve(A, b)


def start_points(cams, reads, have):
    """3D start values for every named point that is read at least twice (left and right count as two)"""
    P, side = {}, {}
    names = sorted({(n) for r in reads.values() for (n, _) in r['points']})
    for n in names:
        rays = []
        C = False
        for k, r in reads.items():
            for sd in 'LRC':
                if (n, sd) in r['points'] and k in cams:
                    v = r['points'][n, sd]
                    cam = vec_cam(cams[k], k)
                    c, d = car_rays(cam, np.array([v[:2]]), sd)
                    rays.append((c[0], d[0], (cam.f / v[2] / max(1, np.linalg.norm(c[0]))) ** 2 * 1e-4))
                    C |= sd == 'C'
                    if sd == 'C':
                        rays.append((c[0] * [-1, 1, 1], d[0] * [-1, 1, 1], rays[-1][2]))
        side[n] = 'C' if C else 'S'
        if n in have:
            P[n] = np.array(have[n], float)
            P[n][0] *= not C
        elif len(rays) > 1:
            P[n] = triangulate(rays)
            P[n][0] *= not C
            if np.abs(P[n]).max() > 3 or P[n][0] < -0.05:
                print('  start point', n, 'is off:', np.round(P[n], 2))
    return P, side


def trace_list(reads, cams, D, A, step=0.0035):
    """traces of all photos as dense samples: dict(photo, name, side, uv, sigma)"""
    out = []
    for k, r in reads.items():
        if k not in cams:
            continue
        S = max(PHOTOS[k]['w'], PHOTOS[k]['h'])
        for t in r['traces']:
            n = A.get(t['name'], t['name'])
            if n in D:
                out.append(
                    dict(
                        photo=k,
                        name=n,
                        side=t['side'],
                        uv=resample(t['uv'], step=step * S) if len(t['uv']) > 1 else t['uv'],
                        sigma=0.00095 * S * t.get('loose', 1),
                        w=0.55,
                        kind=t['kind'],
                    )
                )
    return out


def start_curve(n, d, obs, cams, fallback=None, verbose=False, ends=None):
    """3D start of one curve: every sample of its longest trace is a viewing ray; the depth along it is chosen by dynamic programming so that the point projects onto the traces of the other photos and sides"""
    T = [o for o in obs if o['name'] == n]
    if d['start']:
        return sym_ends(spl_fit(np.array(d['start']), d['n'], d['closed'], 1e-3), d)
    if not T:
        return None
    cam = {o['photo']: vec_cam(cams[o['photo']], o['photo']) for o in T}
    size = lambda o: (
        np.linalg.norm(np.diff(o['uv'], axis=0), axis=1).sum() / cam[o['photo']].f * np.linalg.norm(cam[o['photo']].C)
    )
    T.sort(key=lambda o: -size(o) - 1e3 * (o['photo'] == d['init']) + 100 * (o['kind'] == 'loose'))
    a = T[0]
    uv = a['uv'][:: max(1, len(a['uv']) // 60)]
    c, r = car_rays(cam[a['photo']], uv, a['side'])
    lo, hi = (
        np.array([-1.08 if a['side'] == 'C' else -0.3 if d['side'] == 'C' else -0.02, 0.0, -2.36]),
        np.array([1.08, 1.36, 2.36]),
    )
    t0, t1 = (lo - c) / r, (hi - c) / r
    tn, tf = np.minimum(t0, t1).max(1), np.maximum(t0, t1).min(1)
    ok = tf > tn
    c, r, tn, tf = c[ok], r[ok], tn[ok], tf[ok]
    g = np.linspace(0, 1, 420)
    z = tn[:, None] + (tf - tn)[:, None] * g
    X = c[:, None] + r[:, None] * z[..., None]
    E = np.zeros(z.shape)
    views = 0
    for o in T:
        for sd in ('R', 'L') if o['side'] == 'C' else (o['side'],):
            if o is a and not (d['side'] == 'C' and o['side'] == 'C'):
                continue
            Y = X.reshape(-1, 3).copy()
            if d['side'] == 'C':
                Y[:, 0] = np.abs(Y[:, 0])
            q = cam[o['photo']].project(Y * SG[sd])
            shut = d['closed'] and np.linalg.norm(o['uv'][0] - o['uv'][-1]) < 30
            p = np.concatenate([o['uv'], o['uv'][:1]]) if shut else o['uv']
            p = p[np.unique(np.linspace(0, len(p) - 1, 40).astype(int))]
            e, j, f = seg_dist(q, p)
            e = np.minimum(e / o['sigma'] / 2, 10) ** 2
            past = ((j == 0) & (f <= 0) | (j == len(p) - 2) & (f >= 1)) & (not shut)
            E += np.where(past, np.minimum(e, 12), e).reshape(z.shape)
            views += 1  # beyond the end of a trace there is nothing to compare with
    if d['plane']:
        E += (np.minimum(np.abs(X[..., d['plane'][0]] - d['plane'][1]) / d['plane'][2], 30) ** 2) * 0.3
        views += 1
    if fallback is not None and (views == 0):
        F = resample(fallback, 300)
        E += (np.minimum(np.linalg.norm(X[:, :, None] - F[None, None], axis=3).min(2), 0.3) / 0.02) ** 2
    elif views == 0:
        return None
    dz = np.gradient(z, axis=1).mean(1)
    cost = E[0]
    back = []
    pen = lambda i: (
        ((z[i][None] - z[i - 1][:, None]) / (2.5 * np.linalg.norm(X[i, len(g) // 2] - X[i - 1, len(g) // 2]) + 1e-3))
        ** 2
        * 1.0
    )
    for i in range(1, len(z)):
        m = cost[:, None] + pen(i)
        j = m.argmin(0)
        back.append(j)
        cost = m[j, np.arange(len(j))] + E[i]
    j = [int(cost.argmin())]
    for b in back[::-1]:
        j.append(int(b[j[-1]]))
    j = np.array(j[::-1])
    P = X[np.arange(len(j)), j]
    if d['side'] == 'C' and a['side'] != 'C':
        m = max(runs(P[:, 0] > 0, 1), key=lambda q: q[1] - q[0])
        P = P[m[0] : m[1]]  # a half trace may run past the centre line
    if verbose:
        print(
            f'  {n}: start from {a["photo"]}.{a["side"]}, {views} other views, mean cost {np.sqrt(E[np.arange(len(j)), j].mean() / max(views, 1)):.2f}'
        )
    if ends is not None and not d['closed']:
        e = [np.linalg.norm(P[i] - q) for i, q in ((0, ends[0]), (-1, ends[1])) if q is not None]
        f = [np.linalg.norm(P[i] - q) for i, q in ((-1, ends[0]), (0, ends[1])) if q is not None]
        if sum(f) < sum(e):
            P = P[::-1]
    if d['side'] == 'C' and d['loop']:
        P[:, 0] = np.abs(P[:, 0])
        P[[0, -1], 0] = 0
    elif d['side'] == 'C':  # the longer half, from the centre line outwards
        if a['side'] == 'C' and P[:, 0].min() < 0 < P[:, 0].max():
            m = int(np.argmin(np.abs(P[:, 0])))
            P = P[m:] if len(P) - m > m else P[m::-1]
        P[:, 0] = np.abs(P[:, 0])
        P = P[::-1] if P[0, 0] > P[-1, 0] else P
        P = np.concatenate([[[0, *P[:3, 1:].mean(0)]], P[P[:, 0] > 0.01]])
        P[1:-1] = (P[:-2] + 2 * P[1:-1] + P[2:]) / 4
    return sym_ends(spl_fit(P, d['n'], d['closed'], 0.02), d)


def sym_ends(Q, d):
    """control points of a centre-crossing curve continued as mirror images at x = 0"""
    if d['side'] == 'C':
        Q[0] = Q[2] * [-1, 1, 1]
        Q[1, 0] = 0
    if d['loop']:
        Q[-1] = Q[-3] * [-1, 1, 1]
        Q[-2, 0] = 0
    return Q


def point_table(s, sd):
    """residuals per photo and per point"""
    rows = {}
    i = 0
    for t, r in zip(s.tag, s.R):
        if t[0] == 'p':
            rows.setdefault(t[1:], []).append(r)
    e = {
        (k, n, x): (np.hypot(*r) * s.op[k][n, x][2] / s.o['point'], np.array(r) * s.op[k][n, x][2])
        for (k, n, x), r in rows.items()
    }
    print('photo  points  rms px   max px   worst')
    for k in s.k:
        q = sorted(((v[0], n, x, v[1]) for (kk, n, x), v in e.items() if kk == k), key=lambda t: -t[0])
        if q:
            a = np.array([t[0] for t in q])
            W = PHOTOS[k]['w']
            print(
                f'{k}   {len(q):4d}   {np.sqrt((a**2).mean()):6.2f} ({np.sqrt((a**2).mean()) / W * 100:.2f}%)  {a.max():6.1f}   '
                + ', '.join(f'{n}.{x} {d:.1f} ({r[0]:+.0f},{r[1]:+.0f})' for d, n, x, r in q[:6] if d > 1.5e-3 * W)
            )
    return e


def curve_table(s):
    """rms distance of traces to the curves, px, per photo"""
    out = {}
    for o, m in zip(s.oc, s.m):
        if m['ok'].any():
            out[o['photo'], o['name'], o['side']] = (
                float(np.sqrt((m['e'][m['ok']] ** 2).mean())),
                int(m['ok'].sum()),
                len(m['ok']),
            )
    return out


# ---------------------------------------------------------------- visibility and edge snapping
def outward(P):
    """rough outward direction of the body at points P (an ellipsoid-like hull); wing parts look every way"""
    P = np.asarray(P, float)
    a = np.stack([np.zeros(len(P)), np.full(len(P), 0.45), np.clip(P[:, 2], -1.55, 1.75)], 1)
    n = (P - a) * [1.4, 1.1, 1.8]
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def facing(cam, P, lim=0.05):
    """bool per point: seen from outside by this camera"""
    v = cam.C - P
    return (outward(P) * v / np.linalg.norm(v, axis=1, keepdims=True)).sum(1) > lim


def runs(ok, least=2):
    """index ranges of consecutive True"""
    e = np.flatnonzero(np.diff(np.r_[0, ok.astype(int), 0]))
    return [(a, b) for a, b in zip(e[::2], e[1::2]) if b - a >= least]


def overlay(k, C, D=None, gamma=1.0, names=True, only=None, th=1, scale=1.0, traces=()):
    """photo with the visible part of every curve; C: {name: dict(p, side, closed)}"""
    cam = native_cams()[k]
    im = photo(k)
    im = (np.clip(im / 255.0, 0, 1) ** (1 / gamma) * 255).astype(np.uint8) if gamma != 1 else im
    im = cv2.resize(im, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA) if scale != 1 else im
    for i, (n, c) in enumerate(C.items()):
        if only and n not in only:
            continue
        p = np.array(c['p'])
        p = np.concatenate([p, p[:1]]) if c.get('closed') else p
        for sd in {'S': 'RL', 'C': 'RL'}.get(c['side'], c['side']):
            X = p * SG[sd]
            uv, z = cam.project(X, True)
            ok = (
                (z > 0.2)
                & (facing(cam, X) | (c.get('group') == 'wing'))
                & (uv[:, 0] > 0)
                & (uv[:, 1] > 0)
                & (uv[:, 0] < cam.w)
                & (uv[:, 1] < cam.h)
            )
            for a, b in runs(ok):
                draw_poly(im, uv[a:b] * scale, COL[i % 8], th)
                m = uv[(a + b) // 2] * scale
                names and label(im, n, m[0], m[1], COL[i % 8], 0.38)
    return im


_soft = {}


def soft_image(k, sigma, ref=False):
    """slightly blurred Lab image, float; lightness and the two colour axes in comparable units"""
    if (k, sigma, ref) not in _soft:
        _soft[k, sigma, ref] = cv2.GaussianBlur(
            cv2.cvtColor((cv2.imread(ref_image(k)) if ref else photo(k)).astype(np.float32) / 255, cv2.COLOR_BGR2LAB),
            (0, 0),
            sigma,
        )
    return _soft[k, sigma, ref]


def snap(k, uv, kind, R, closed=False, step=None, ref=False):
    """pull a polyline onto the image edge that runs along it. Profiles across the line are searched within +-R px; dynamic programming keeps the offset smooth.
    kind 'step': strongest gradient, 'line': darkest thin groove; ref: positions in the reference image instead of the native photo. Returns (uv, weight 0..1, offset) per sample"""
    S = max(PHOTOS[k]['w'], PHOTOS[k]['h'])
    sg = max(0.8, S / 2400)
    step = step or max(4.0, S / 480)
    P = resample(uv, max(4, int(np.linalg.norm(np.diff(uv, axis=0), axis=1).sum() / step)), closed=closed)
    n = len(P)
    T = np.roll(P, -1, 0) - np.roll(P, 1, 0) if closed else np.gradient(P, axis=0)
    T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-9)
    N = np.stack([-T[:, 1], T[:, 0]], 1)
    h = 0.5
    o = np.arange(-R - 3, R + 3.01, h)
    q = P[:, None] + N[:, None] * o[None, :, None] - 0.5
    im = soft_image(k, sg, ref)
    A = cv2.remap(
        im,
        q[..., 0].astype(np.float32),
        q[..., 1].astype(np.float32),
        cv2.INTER_LINEAR,
        borderMode=cv2.BORDER_REPLICATE,
    )
    A = cv2.GaussianBlur(A, (1, 5), 0) if n > 6 else A  # a little averaging along the edge
    w = max(2, int(round(1.6 * sg / h)))
    if kind == 'line':
        L = A[..., 0]
        g = np.zeros(L.shape)
        g[:, w * 2 : -w * 2] = np.minimum(L[:, : -w * 4], L[:, w * 4 :]) - L[:, w * 2 : -w * 2]
        g = np.maximum(g, 0) * 1.2
        e = np.zeros(L.shape)
        e[:, w:-w] = np.abs(L[:, w * 2 :] - L[:, : -w * 2]) * 0.25
        g = np.maximum(g, e)
    else:
        g = np.zeros(A.shape[:2])
        g[:, w:-w] = np.linalg.norm((A[:, w * 2 :] - A[:, : -w * 2]) * [1, 0.7, 0.7], axis=2)
    m = 6
    g = g[:, m:-m]
    o = o[m:-m]
    ref = np.maximum(np.percentile(g.max(1), 60), 3.0 if kind == 'line' else 6.0)
    G = np.minimum(g / ref, 1.3)
    pen = 0.25 * (np.subtract.outer(o, o) / 1.0) ** 2
    pen = np.minimum(pen, 3.0)
    base = G - 0.25 * (o / R) ** 2
    C, back = base[0].copy(), []
    for i in range(1, n):
        M = C[:, None] - pen
        j = M.argmax(0)
        back.append(j)
        C = M[j, np.arange(len(o))] + base[i]
    j = [int(C.argmax())]
    for b in back[::-1]:
        j.append(int(b[j[-1]]))
    j = np.array(j[::-1])
    i = np.arange(n)
    c = np.clip(j, 1, len(o) - 2)
    a0, a1, a2 = g[i, c - 1], g[i, c], g[i, c + 1]
    d = np.where(
        np.abs(a0 - 2 * a1 + a2) > 1e-6,
        0.5 * (a0 - a2) / np.where(np.abs(a0 - 2 * a1 + a2) > 1e-6, a0 - 2 * a1 + a2, 1),
        0,
    )
    off = o[c] + np.clip(d, -1, 1) * h
    s = g[i, j]
    wt = (
        np.clip((s - 1.5) / 4 if kind == 'line' else (s - 4) / 8, 0, 1)
        * np.clip((s / ref - 0.15) / 0.35, 0, 1)
        * (np.abs(off) < R - 0.6)
    )
    return P + N * off[:, None], wt, off


def snapped(cams, Q, D, reads, R, sigma=0.00045, hand=()):
    """curve samples read automatically: every curve listed as visible (V lines) is projected and pulled to the photo's edge; for new curves (hand: their traces) the search starts at the hand trace instead"""
    out = []
    for k, r in reads.items():
        if k not in cams or not r['vis']:
            continue
        cam = vec_cam(cams[k], k)
        S = max(cam.w, cam.h)
        for n, sd, kind, part in r['vis']:
            if n not in D:
                continue
            d = D[n]
            T = (
                [o for o in hand if o['photo'] == k and o['name'] == n and o['side'] == sd and o['kind'] == 'raw']
                if part == (0, 1)
                else []
            )
            if T:
                L = [
                    (
                        o['uv'],
                        d['closed'] and np.linalg.norm(o['uv'][0] - o['uv'][-1]) < 0.01 * S,
                        max(4, min(R, 5) * S / 3000),
                    )
                    for o in T
                ]
            elif n in Q:
                X = spl(Q[n], dense(len(Q[n]), d['closed']), d['closed'])
                X = X[int(part[0] * (len(X) - 1)) : int(np.ceil(part[1] * (len(X) - 1))) + 1]
                if d['side'] == 'C' and sd == 'C':
                    X = np.concatenate([X[:0:-1] * [-1, 1, 1], X])
                elif sd == 'L':
                    X = X * [-1, 1, 1]
                uv, z = cam.project(X, True)
                ok = (z > 0.2) & (uv[:, 0] > 2) & (uv[:, 1] > 2) & (uv[:, 0] < cam.w - 2) & (uv[:, 1] < cam.h - 2)
                L = [(uv[a:b], d['closed'] and b - a == len(uv), max(4, R * S / 3000)) for a, b in runs(ok, 3)]
            else:
                continue
            for uv, closed, reach in L:
                if np.linalg.norm(np.diff(uv, axis=0), axis=1).sum() < 0.008 * S:
                    continue
                q, w, off = snap(k, uv, kind or d['kind'], reach, closed)
                hide = np.zeros(len(q), bool)
                for p in r['hide']:
                    hide |= np.array(
                        [cv2.pointPolygonTest(p.astype(np.float32), (float(x), float(y)), False) >= 0 for x, y in q]
                    )
                w = np.where(hide, 0, w)
                keep = w > 0.05
                if keep.sum() > 2:
                    out.append(
                        dict(
                            photo=k,
                            name=n,
                            side=sd,
                            uv=q[keep],
                            w=0.35 * np.sqrt(w[keep]),
                            sigma=sigma * S,
                            kind='snap',
                            cover=keep.mean(),
                            traced=bool(T),
                        )
                    )
    return out


def merge(auto, hand, cams, Q, D, reads):
    """hand traces fill in where automatic samples are missing: a hand sample is dropped when its place on the curve lies in a part that was snapped well"""
    good = {}
    for o in auto:
        if o['cover'] > 0.3:
            good.setdefault((o['photo'], o['name']), set()).add(o['side'])
    out = list(auto)
    for o in hand:
        n, k = o['name'], o['photo']
        if (k, n, o['side']) in {
            (x['photo'], x['name'], x['side']) for x in auto if x['traced'] and x['cover'] > 0.3
        } and o['kind'] == 'raw':
            continue
        sides = good.get((k, n), set())
        parts = [(sd, p) for m, sd, _, p in reads[k]['vis'] if m == n and sd in sides]
        if parts:
            X = spl(Q[n], dense(len(Q[n]), D[n]['closed']), D[n]['closed'])
            cam = vec_cam(cams[k], k)
            best = None
            for sd in 'RL' if o['side'] == 'C' else o['side']:
                e, j, f = seg_dist(o['uv'], cam.project(X * SG[sd]))
                t = (j + f) / (len(X) - 1)
                c = np.zeros(len(t), bool)
                for s2, (a, b) in parts:
                    c |= (s2 in (sd, 'C')) & (t >= a - 0.02) & (t <= b + 0.02)
                best = (e, c) if best is None else (np.minimum(e, best[0]), np.where(e < best[0], c, best[1]))
            keep = ~best[1]
            if keep.sum() < 3:
                continue
            o = dict(o, uv=o['uv'][keep])
        out.append(o)
    return out


DIRS = {s + a: (i, 1 if s == '+' else -1) for i, a in enumerate('xyz') for s in '+-'}


def on_curve(rule, d, Q):
    """spline parameter of a derived point: start, end, mid, a fraction, or the extreme in a direction such as +y"""
    m = len(Q)
    t = dense(m, d['closed'], 40)
    X = spl(Q, t, d['closed'])
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(X, axis=0), axis=1))]
    if rule in DIRS:
        a, s = DIRS[rule]
        return t[int(np.argmax(X[:, a] * s))]
    return float(
        np.interp(dict(start=0, end=1, mid=0.5)[rule] if rule in ('start', 'end', 'mid') else float(rule), L / L[-1], t)
    )


def cmd_solve(a):
    """readings -> cameras.json, points.json, curves.json. Starts from the stored solution; curves that are new in names.txt start from their traces"""
    import time

    D, A, N, E = names_table()
    reads = {k: readings(k) for k in PHOTOS}
    t0 = time.time()
    have, old = Points().info, Curves().info
    for k, r in reads.items():
        S = max(PHOTOS[k]['w'], PHOTOS[k]['h'])
        for q, v in r['points'].items():
            r['points'][q] = (v[0], v[1], v[2] if v[2] != 3.0 else 0.00095 * S)
    cams = {k: cam_vec(c) for k, c in native_cams().items()}
    pts, side = start_points(cams, reads, {n: v['p'] for n, v in have.items() if 'from' not in v})
    hand = trace_list(reads, cams, D, A)
    W = {c: np.array(w) / 1000 for c, w in load('cameras').get('ride', {}).items()}
    Q, new = {}, []
    for n, d in D.items():
        if n in old and len(old[n]['ctrl']) == d['n'] and n not in a.fresh.split(','):
            Q[n] = np.array(old[n]['ctrl'])
            continue
        q = start_curve(n, d, hand, cams, None, True, [pts.get(e) for e in d['ends']])
        if q is None:
            print('  no 3D start for', n)
        else:
            Q[n] = q
            new.append(n)
    for R in [0.0] * bool(new) + [
        float(x) for x in a.rounds.split(',')
    ]:  # new curves are first adjusted to the hand traces alone, then snapped
        auto = snapped(
            cams,
            {n: q for n, q in Q.items() if R or n not in new},
            D,
            reads,
            R or 5,
            hand=() if R else [o for o in hand if o['name'] in new],
        )
        s = Solver(cams, pts, Q, D, {k: reads[k]['points'] for k in cams}, merge(auto, hand, cams, Q, D, reads))
        s.pside = side
        s.W.update({c: w for c, w in W.items() if c in s.W})
        s.run(a.n, tol=3e-4)
        cams, pts, Q, W = s.c, s.P, s.Q, s.W
        print(
            f'  snapped within {R:.0f} px, {sum(len(o["uv"]) for o in s.oc)} samples, {time.time() - t0:.0f} s',
            flush=True,
        )
    e = point_table(s, None)
    ct = curve_table(s)
    if a.v:
        [
            print('%-14s' % n, ' '.join('%s%s:%.1f(%d/%d)' % (k, sd, *v) for (k, m, sd), v in ct.items() if m == n))
            for n in s.Q
        ]
    write_solution(s, side, e, D, N, E)


def write_solution(s, side, e, D, N, E):
    V = s.covariance()
    mm = lambda C: np.round(np.sqrt(np.maximum(np.diag(C), 0)) * 1000, 1).tolist()
    cj = load('cameras')
    native = {k: vec_cam(c, k) for k, c in s.c.items()}
    for k, c in native.items():
        cj['cameras'].setdefault(k, {})['native'] = dict(
            f=c.f, cx=c.cx, cy=c.cy, k1=c.k1, r=cv2.Rodrigues(c.R)[0].ravel().tolist(), C=c.C.tolist()
        )
    cj['ride'] = {c: np.round(w * 1000, 2).tolist() for c, w in s.W.items()}
    save('cameras', cj, 1)
    P = {}
    for n, p in s.P.items():
        r = [(k, sd, v) for (k, m, sd), v in e.items() if m == n]
        i = s.ip[n]
        if not r or max(mm(V[i : i + 3, i : i + 3])) > 15:
            continue  # seen from one direction only: no measurement
        err = [
            v[0] * np.linalg.norm(native[k].C - p) / native[k].f * 1000 for k, _, v in r
        ]  # reading error at the car, mm
        P[n] = dict(
            p=np.round(p, 4).tolist(),
            side=side.get(n, 'S'),
            group=N.get(n, {}).get('group', ''),
            sd=mm(V[i : i + 3, i : i + 3]),
            res=round(float(np.sqrt(np.mean(np.square(err)))), 1),
            views=len({k for k, _, _ in r}),
            photos=sorted({k for k, _, _ in r}),
            note=N.get(n, {}).get('note', ''),
        )
    for n, d in E.items():
        if d['curve'] not in s.Q:
            continue
        q, c = s.Q[d['curve']], D[d['curve']]
        t = on_curve(d['rule'], c, q)
        i, w = basis([t], len(q), c['closed'])
        j = s.iq[d['curve']] + 3 * i[0][:, None] + np.arange(3)
        w = w[0]
        C = sum(w[a] * w[b] * V[np.ix_(j[a], j[b])] for a in range(4) for b in range(4))
        ph = sorted({o['photo'] for o in s.oc if o['name'] == d['curve']})
        r = [
            float(np.sqrt((m['e'][m['ok']] ** 2).mean()))
            * np.linalg.norm(native[o['photo']].C - w @ q[i[0]])
            / native[o['photo']].f
            * 1000
            for o, m in zip(s.oc, s.m)
            if o['name'] == d['curve'] and m['ok'].any()
        ]
        P[n] = {
            'p': np.round(w @ q[i[0]], 4).tolist(),
            'side': 'C' if c['side'] == 'C' and abs(w @ q[i[0], 0]) < 1e-3 else 'S' if c['side'] in 'SC' else c['side'],
            'group': d['group'],
            'sd': mm(C),
            'res': round(float(np.median(r)), 1) if r else None,
            'views': len(ph),
            'photos': ph,
            'note': d['note'],
            'from': d['curve'] + ':' + d['rule'],
        }
    save(
        'points',
        dict(
            about='car space, metres; p is the right-hand point (x >= 0) of a left/right pair; sd: standard deviation mm; res: rms reading error at the car, mm; from: derived from a curve',
            points=P,
        ),
        1,
    )
    C = {}
    for n, q in s.Q.items():
        d = D[n]
        o = [(o, m) for o, m in zip(s.oc, s.m) if o['name'] == n and m['ok'].any()]
        t = dense(len(q), d['closed'], 8)
        t = t[:-1] if d['closed'] else t
        sd = []
        for u in t[
            ::6
        ]:  # spread across the curve: covariance of the point at u without its component along the tangent
            i, w = basis([u], len(q), d['closed'])
            _, dw = basis([u], len(q), d['closed'], True)
            T = dw[0] @ q[i[0]]
            T /= max(np.linalg.norm(T), 1e-9)
            M = np.eye(3) - np.outer(T, T)
            j = s.iq[n] + 3 * i[0][:, None] + np.arange(3)
            A = sum(w[0, a] * w[0, b] * V[np.ix_(j[a], j[b])] for a in range(4) for b in range(4))
            sd.append(np.sqrt(max(np.linalg.eigvalsh(M @ A @ M).max(), 0)) * 1000)
        res = {
            x['photo'] + x['side']: round(
                float(np.sqrt((m['e'][m['ok']] ** 2).mean()))
                * np.linalg.norm(native[x['photo']].C - q.mean(0))
                / native[x['photo']].f
                * 1000,
                1,
            )
            for x, m in o
        }
        C[n] = dict(
            p=np.round(spl(q, t, d['closed']), 4).tolist(),
            side=d['side'],
            closed=d['closed'],
            group=d['group'],
            kind=d['kind'],
            sd=[round(float(np.median(sd)), 1), round(float(np.max(sd)), 1)],
            res=res,
            views=len({x['photo'] for x, _ in o}),
            note=d['note'],
            ctrl=np.round(q, 5).tolist(),
        )
    save(
        'curves',
        dict(
            about='car space, metres; dense polylines. side S: right-hand one of a left/right pair; C: crosses the centre line, stored as the x >= 0 half; R, L: exists on that side only. ctrl: control points of the uniform cubic B-spline; res: rms distance to the readings per photo and side, mm at the car; sd: standard deviation across the curve, mm, median and worst place',
            curves=C,
        ),
    )
    print(len(P), 'points,', len(C), 'curves written')


# ---------------------------------------------------------------- reference images
def undistorted(cam, box):
    """pinhole image of the region box (x0, y0, x1, y1 in undistorted pixels) and its camera"""
    x0, y0, x1, y1 = box
    c = Cam(cam.f, cam.cx - x0, cam.cy - y0, x1 - x0, y1 - y0, cam.R, cam.C, 0, cam.name)
    u, v = np.meshgrid(np.arange(c.w) + 0.5, np.arange(c.h) + 0.5)
    a, b = (u - c.cx) / c.f, (v - c.cy) / c.f
    d = 1 + cam.k1 * (a * a + b * b)
    return cv2.remap(
        photo(cam.name),
        (a * d * cam.f + cam.cx - 0.5).astype(np.float32),
        (b * d * cam.f + cam.cy - 0.5).astype(np.float32),
        cv2.INTER_LANCZOS4,
        borderMode=cv2.BORDER_REPLICATE,
    ), c


def cmd_ref(a):
    """pinhole crops of all photos -> .cache/car/ref/<id>.jpg, their cameras -> cameras.json"""
    C, cj = Curves(), load('cameras')
    X = np.concatenate(
        [p for n in C for p in C.sides(n)]
        + [
            np.array(
                [
                    [s * (x + d), 0, z + e]
                    for s in (-1, 1)
                    for x, z, d in ((0.79, ZF, 0.14), (0.79, ZF, -0.14), (0.76, ZR, 0.17), (0.76, ZR, -0.17))
                    for e in (-0.2, 0, 0.2)
                ]
            )
        ]
    )
    for k, cam in native_cams().items():
        p = Cam(cam.f, cam.cx, cam.cy, cam.w, cam.h, cam.R, cam.C, 0, k)
        uv, z = p.project(X, True)
        uv = uv[z > 0.3]
        lo, hi = uv.min(0), uv.max(0)
        m = 0.04 * (hi - lo).max()
        x0, y0 = np.maximum(np.floor(lo - m), 0).astype(int)
        x1, y1 = np.minimum(np.ceil(hi + m), [cam.w, cam.h]).astype(int)
        im, c = undistorted(cam, (int(x0), int(y0), int(x1), int(y1)))
        cv2.imwrite(ref_image(k), im, [cv2.IMWRITE_JPEG_QUALITY, 93])
        cj['cameras'][k].update(f=c.f, cx=c.cx, cy=c.cy, w=c.w, h=c.h, R=c.R.tolist(), C=c.C.tolist())
        print(k, c.w, 'x', c.h)
    save('cameras', cj, 1)


def cmd_overlay(a):
    """curves (coloured, hidden sides left out) and points on the reference images -> overlay_<id>.jpg"""
    C, P = Curves(), Points()
    for k, cam in cameras().items():
        if a.photos and k not in a.photos:
            continue
        im = cv2.imread(ref_image(k))
        s = min(1, 2400 / max(cam.w, cam.h))
        c = cam.crop(0, 0, cam.w, cam.h, s)
        im = cv2.resize(im, (c.w, c.h), interpolation=cv2.INTER_AREA)
        for i, n in enumerate(C):
            for sd, p in zip('RL', C.sides(n)):
                p = np.concatenate([p, p[:1]]) if C.closed(n) else p
                uv, z = c.project(p, True)
                ok = (z > 0.2) & (facing(c, p) | (C.info[n]['group'] == 'wing'))
                for u, v in runs(ok):
                    draw_poly(im, uv[u:v], COL[i % 8], 1 if s < 1 else 1)
                    m = uv[(u + v) // 2]
                    a.names and label(im, n, m[0], m[1], COL[i % 8], 0.36)
        for n in P:
            if 'from' in P.info[n]:
                continue
            for sd in (1, -1) if P.info[n]['side'] == 'S' else (1,):
                q = P[n] * [sd, 1, 1]
                uv, z = c.project(q, True)
                if z[0] > 0.2 and (facing(c, q[None])[0] or P.info[n]['group'] == 'wing'):
                    cv2.circle(im, tuple(int(round(t * 8)) for t in uv[0]), 24, (0, 255, 255), 1, cv2.LINE_AA, 3)
        cv2.imwrite(os.path.join(REF, f'overlay_{k}.jpg'), im, [cv2.IMWRITE_JPEG_QUALITY, 90])
        print('overlay', k, im.shape[1::-1])


# ---------------------------------------------------------------- guide surface: one smooth skin through all curves on
# the outer shell
AXIS = np.array(
    [[0.36, -1.50], [0.50, -0.9], [0.55, 0], [0.55, 1.0], [0.52, 1.60]]
)  # (y, z) of a line inside the body; the skin is the distance from it as a function of direction
S0, S1 = AXIS[0, 1] - 0.75 * np.pi / 2, AXIS[-1, 1] + 0.75 * np.pi / 2
ON_SKIN = """arch_f arch_lip_f bumper_rear corner_rear arch_r arch_lip_r louvre crease_side door_front door_rear dlo bpillar sill_paint seam_rear crease_r lidseam lamp_up lamp_low head hood_side hood_front cowl seam_front stripe_in ctr_stripe
 vent_front ws_side ws_top roof_rail roof_rear rwin_side rglass_low panel_rear pillar_in pillar_out pillar_bot drl band_low marker band_rear reflector plate_side valance bumper_low split_top blade_nose""".split()
LOWER = 'split_top corner_low skirt_low bumper_low valance'.split()  # the skin ends here
REGIONS = [
    ('plastic_black', 'band_rear', 1),
    ('plastic_black', 'band_low pillar_in', 1),
    ('plastic_black', 'pillar_out corner_rear', 0),
    ('carbon', 'ws_top roof_rail roof_rear', 0),
    ('glass', 'ws_base ws_side ws_top', 0),
    ('glass_dark', 'roof_rear rwin_side rglass_low', 0),
    ('plastic_black', 'rglass_low panel_rear', 0),
    ('lamp_tail', 'lamp_up lamp_low', 0),
    ('glass', 'dlo', 0),
    ('lamp_lens', 'head', 0),
    ('plastic_black', 'louvre', 0),
    ('mesh_black', 'intake', 0),
    ('lamp_turn', 'marker', 0),
    ('reflector', 'reflector', 0),
]


class Skin:
    """Smooth shell without wheel openings, intakes, lamps and wing. Station s runs along the car, angle a from 0 (up) over pi/2 (right) to pi (down); beyond the ends of the axis the directions fan out as on a hemisphere.
    The radius is a thin-plate spline over (s, a), symmetric about the middle plane."""

    def __init__(k, P, lam):
        st, a, r = k.coords(P)
        K = k.dirs(st, a)[0]
        n = len(K)
        T = np.stack([np.ones(n), K[:, 1], K[:, 2]], 1)
        B = np.zeros((n + 3, n + 3))
        B[:n, :n] = k.phi(K, K) + k.phi(K, K * [-1, 1, 1]) + np.diag(np.broadcast_to(lam, n))
        B[:n, n:] = T
        B[n:, :n] = T.T
        x = np.linalg.solve(B, np.r_[r, 0, 0, 0])
        k.K, k.w, k.c = K, x[:n], x[n:]
        k.gs, k.ga = np.linspace(S0, S1, 300), np.linspace(0, np.pi, 127)
        s, a = np.meshgrid(k.gs, k.ga, indexing='ij')
        k.G = k.radius(k.dirs(s.ravel(), a.ravel())[0]).reshape(s.shape)

    @staticmethod
    def phi(a, b):
        d = np.sqrt(np.maximum((a * a).sum(1)[:, None] + (b * b).sum(1) - 2 * a @ b.T, 1e-18))
        return d * d * d

    @staticmethod
    def dirs(s, a):
        """place in the spline's domain, unit direction and foot on the axis"""
        z = np.clip(s, AXIS[0, 1], AXIS[-1, 1])
        b = (s - z) / 0.75
        u = np.stack([np.sin(a) * np.cos(b), np.cos(a) * np.cos(b), np.sin(b)], -1)
        A = np.stack([0 * z, np.interp(z, AXIS[:, 1], AXIS[:, 0]), z], -1)
        return A * [1, 0, 1] + 0.75 * u, u, A

    @staticmethod
    def coords(P):
        """point -> (s, a, distance from the axis)"""
        P = np.asarray(P, float)
        z = np.clip(P[..., 2], AXIS[0, 1], AXIS[-1, 1])
        y = P[..., 1] - np.interp(z, AXIS[:, 1], AXIS[:, 0])
        x = np.abs(P[..., 0])
        q = np.hypot(x, y)
        d = P[..., 2] - z
        return z + 0.75 * np.arctan2(d, q), np.arctan2(x, y), np.hypot(q, d)

    def radius(k, K):
        return np.concatenate(
            [
                (k.phi(q, k.K) + k.phi(q, k.K * [-1, 1, 1])) @ k.w + k.c[0] + q[:, 1:] @ k.c[1:]
                for q in np.array_split(K, max(1, len(K) // 4000))
            ]
        )

    def at(k, s, a):
        K, u, A = k.dirs(np.asarray(s, float), np.asarray(a, float))
        return A + u * k.radius(K.reshape(-1, 3)).reshape(K.shape[:-1])[..., None]

    def clearance(k, P):
        """how far points lie outside the skin, along the ray from the axis, m"""
        from scipy.ndimage import map_coordinates

        s, a, r = k.coords(P)
        return r - map_coordinates(k.G, [(s - S0) / (S1 - S0) * 299, a / np.pi * 126], order=1, mode='nearest')

    def section(k, z, n=121, low=None):
        """points of the cross section at z, from the top centre round to the lower edge"""
        a = np.linspace(0, np.pi, n)
        c = np.array([0, np.interp(z, AXIS[:, 1], AXIS[:, 0]), z])
        u = np.stack([np.sin(a), np.cos(a), 0 * a], 1)
        lo, hi = np.zeros(n), np.full(n, 1.4)
        for _ in range(30):
            m = (lo + hi) / 2
            out = k.clearance(c + u * m[:, None]) > 0
            hi = np.where(out, m, hi)
            lo = np.where(out, lo, m)
        P = c + u * hi[:, None]
        ok = hi > 0.02
        return P[ok & (k.coords(P)[1] <= low(k.coords(P)[0]) + 1e-3 if low else True)]


def lower_edge(C):
    """a_low(s): where the skin ends below"""
    q = np.concatenate([C[n] for n in LOWER])
    s, a, _ = Skin.coords(q)
    o = np.argsort(s)
    s, a = s[o], a[o]
    return lambda x: np.interp(x, np.r_[S0, s[0] - 1e-3, s, s[-1] + 1e-3, S1], np.r_[np.pi, np.pi, a, np.pi, np.pi])


def chain(C, names):
    """curves joined end to end, each turned the right way round"""
    q = [C[n] for n in names]
    if len(q) > 1 and min(np.linalg.norm(q[0][0] - q[1][i]) for i in (0, -1)) < min(
        np.linalg.norm(q[0][-1] - q[1][i]) for i in (0, -1)
    ):
        q[0] = q[0][::-1]
    out = [q[0]]
    for p in q[1:]:
        out.append(p if np.linalg.norm(p[0] - out[-1][-1]) <= np.linalg.norm(p[-1] - out[-1][-1]) else p[::-1])
    return np.concatenate(out)


def grid_mesh(X, slot='paint', flip=False):
    """surface through a grid of points [n, m, 3]"""
    n, m = X.shape[:2]
    i = np.arange(n * m).reshape(n, m)
    a, b, c, d = i[:-1, :-1].ravel(), i[1:, :-1].ravel(), i[1:, 1:].ravel(), i[:-1, 1:].ravel()
    f = np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, d], 1)])
    return Mesh(X.reshape(-1, 3), f[:, ::-1] if flip else f, names=[slot])


def loft(curves, slot='plastic_black', n=40):
    return grid_mesh(np.stack([resample(c, n) for c in curves]), slot)


def plate(out, t, slot='plastic_black', holes=()):
    """flat part of a 3D outline (nearly plane), thickness vector t to both sides"""
    import shapely

    q = np.concatenate([out, *holes])
    ax = int(np.argmin(np.ptp(q, axis=0)))
    keep = [i for i in range(3) if i != ax]
    T = shapely.constrained_delaunay_triangles(shapely.Polygon(out[:, keep], [h[:, keep] for h in holes])).geoms
    k = np.array([np.array(g.exterior.coords)[:3] for g in T])
    j = np.linalg.norm(q[None, :, keep] - k.reshape(-1, 1, 2), axis=2).argmin(1)
    f = j.reshape(-1, 3)
    t = np.asarray(t, float) / 2
    e = [np.stack([np.concatenate([r, r[:1]]) + t, np.concatenate([r, r[:1]]) - t]) for r in (out, *holes)]
    return Mesh.join(
        [Mesh(q + t, f, names=[slot]), Mesh(q - t, f[:, ::-1], names=[slot])] + [grid_mesh(x, slot) for x in e]
    )


def both(m):
    return Mesh.join([m, m.mirrored()])


def wheel_dummy(x, y, z, R, w, rim, camber, face):
    """tyre and a plain wheel disc: outline of the wheel, not its design"""
    p = np.array(
        [
            [-0.5 * w, rim],
            [-0.5 * w - 0.004, rim + 0.035],
            [-0.5 * w + 0.004, R - 0.035],
            [-0.5 * w + 0.016, R - 0.012],
            [-0.5 * w + 0.040, R],
            [0.5 * w - 0.040, R],
            [0.5 * w - 0.016, R - 0.012],
            [0.5 * w - 0.004, R - 0.035],
            [0.5 * w + 0.004, rim + 0.035],
            [0.5 * w, rim],
        ]
    )
    a = np.linspace(0, 2 * np.pi, 73)
    c, s = np.cos(np.radians(camber)), np.sin(np.radians(camber))

    def spin(q, slot):
        X = np.stack([np.repeat(q[:, :1], 73, 1), q[:, 1:] * np.cos(a), q[:, 1:] * np.sin(a)], 2)
        X = np.stack([X[..., 0] * c - X[..., 1] * s, X[..., 0] * s + X[..., 1] * c, X[..., 2]], 2) + [x, y, z]
        X[..., 1] = np.maximum(X[..., 1], 0)
        return grid_mesh(X, slot)

    return Mesh.join(
        [
            spin(p, 'rubber'),
            spin(np.array([[0.5 * w, rim], [0.5 * w - 0.012, rim - 0.008], [face - x, 0.05], [face - x, 0]]), 'wheel'),
            spin(np.array([[-0.5 * w, rim], [-0.5 * w + 0.05, 0]]), 'metal_dark'),
        ]
    )


def mirror_shell(C):
    """mirror housing: rings from the rim around the glass to a rounded nose; nose position and fullness are fitted to the outlines read in the photos (O lines named mirror)"""
    from scipy.optimize import least_squares

    rim = resample(C['mirror_rim'], 48, closed=True)
    c = rim.mean(0)
    t = np.linspace(0, 1, 15)
    obs = []
    for k in PHOTOS:
        for s in readings(k)['sil']:
            if s['name'].startswith('mirror'):
                obs.append((native_cams()[k], -1 if s['name'].endswith('L') else 1, s['uv']))

    def rings(x):
        w = (1 - t ** x[3]) ** (1 / x[3])
        g = c + np.multiply.outer(t, x[:3])
        return g[:, None] + (rim - c)[None] * (w * (1 + x[4] * t * (1 - t) * 4))[:, None, None]

    def fun(x):
        r = []
        for cam, sd, uv in obs:
            h = cv2.convexHull(cam.project(rings(x).reshape(-1, 3) * [sd, 1, 1]).astype(np.float32))
            m = np.linalg.norm(cam.C - c * [sd, 1, 1]) / cam.f * 1000
            r += [cv2.pointPolygonTest(h, (float(u), float(v)), True) * m for u, v in uv]
        return np.r_[r, (x - x0) / [0.03, 0.02, 0.04, 0.6, 0.1]]

    x0 = np.array([-0.03, 0.0, -0.125, 2.3, 0.03])
    s = least_squares(fun, x0, loss='soft_l1', f_scale=4, diff_step=1e-3) if obs else None
    x = s.x if s else x0
    print(
        '  mirror housing: nose offset',
        np.round(x[:3], 3),
        'fullness %.2f' % x[3],
        'bulge %.3f' % x[4],
        'mean error %.1f mm' % np.abs(fun(x)[:-5]).mean() if obs else '(no outlines)',
    )
    X = rings(x)
    X = np.concatenate([X, X[:, :1]], 1)
    return Mesh.join([grid_mesh(X, 'carbon', True), plate(rim, [0, 0, 0.002], 'chrome')]), x


# wing parts: leading and trailing edge curves, then height above and depth below the chord: a measured curve (highest
# line of the back, lowest line of the belly) or metres
WING = {
    'wing_main': ('wing_main_le', 'wing_main_te', 'wing_top', 'wing_belly'),
    'flap': ('wing_flap_le', 'wing_flap_te', 0.010, 0.006),
    'flap_up': ('wing_flap_le', 'wing_flap_te_up', 0.010, 0.006),
}


def wing_rows(C, part, x):
    """closed profile of a wing part at the stations x -> [33, len(x), 3], from the trailing edge over the top to the nose and back underneath"""
    le, te, up, low = WING[part]
    on = lambda n: np.stack([x, *[np.interp(x, C[n][:, 0], C[n][:, i]) for i in (1, 2)]], 1)
    c = (1 - np.cos(np.linspace(0, np.pi, 17))) / 2
    th = 2.97 * (0.2969 * np.sqrt(c) - 0.126 * c - 0.3516 * c**2 + 0.2843 * c**3 - 0.1015 * c**4) / 0.595
    a, b = on(le), on(te)
    M = a[None] + (b - a)[None] * c[:, None, None]
    e = np.array([0, 1.0, 0])

    def off(q):
        p = q if isinstance(q, float) else on(q)
        return (
            np.full(len(x), p)
            if isinstance(q, float)
            else np.abs(p[:, 1] - a[:, 1] - (b - a)[:, 1] * (p[:, 2] - a[:, 2]) / (b - a)[:, 2])
        )

    return np.concatenate(
        [M[::-1] + e * (off(up) * th[::-1, None])[..., None], (M - e * (off(low) * th[:, None])[..., None])[1:]]
    )


def guide_parts(k, C, P):
    """the whole car as simple meshes {part: Mesh}: skin with material regions, wheels, wing, mirrors, fins, lower parts"""
    a_low = lower_edge(C)
    s = np.linspace(S0 + 1e-4, S1 - 1e-4, 330)
    a = a_low(s)[:, None] * np.linspace(0, 1, 96)
    X = k.at(np.repeat(s[:, None], 96, 1), a)
    X[:, 0, 0] = 0
    m = grid_mesh(X)
    m.n[X.reshape(-1, 3)[:, 0] < 1e-6, 0] = 0
    m.n /= np.maximum(np.linalg.norm(m.n, axis=1, keepdims=True), 1e-9)
    m.uv = np.stack([np.repeat(s, 96), a.ravel()], 1).astype(np.float32)
    W, H = 1400, 720
    im = np.zeros((H, W), np.uint8)
    px = lambda s, a: np.stack([(s - S0) / (S1 - S0) * W, a / np.pi * H], -1)
    names = ['paint']  # material regions are painted on the unrolled skin
    for slot, cs, down in REGIONS:
        q = chain(C, cs.split())
        u, w, _ = Skin.coords(q)
        g = px(u, w)
        g = np.concatenate([g, px(np.array([u[-1], u[0]]), np.array([np.pi, np.pi]))]) if down else g
        names += [slot] * (slot not in names)
        cv2.fillPoly(im, [np.round((g - 0.5) * 16).astype(np.int32)], names.index(slot), cv2.LINE_8, 4)
    c = m.uv[m.f].mean(1)
    g = px(c[:, 0].astype(float), c[:, 1].astype(float)).astype(int)
    m.names = names
    m.mat = im[np.clip(g[:, 1], 0, H - 1), np.clip(g[:, 0], 0, W - 1)].astype(np.uint16)
    hub = np.zeros((H, W), np.uint8)
    for cs in ('corner_rear arch_f blade_f_front', 'arch_r blade_r_front'):
        q = chain(C, cs.split())
        u, w, _ = Skin.coords(q)
        g2 = np.concatenate([px(u, w), px(np.array([u[-1], u[0]]), np.array([np.pi, np.pi]))])
        cv2.fillPoly(hub, [np.round((g2 - 0.5) * 16).astype(np.int32)], 1, cv2.LINE_8, 4)
    inside = hub[np.clip(g[:, 1], 0, H - 1), np.clip(g[:, 0], 0, W - 1)] > 0
    v = m.v.copy()
    v[:, 0] = np.maximum(v[:, 0] - 0.30, 0)
    parts = dict(
        skin=both(
            Mesh.join(
                [
                    Mesh(m.v, m.f[~inside], m.n, m.uv, m.mat[~inside], names),
                    Mesh(v, m.f[inside], m.n, m.uv, 0, ['underbody']),
                ]
            )
        )
    )
    # wheels: tracks and tyre sizes are published, hub heights measured
    parts['tyres'] = both(
        Mesh.join(
            [
                wheel_dummy(0.815, P['hub_f'][1], ZF, 0.350, 0.275, 0.268, 1.8, P['hub_f'][0]),
                wheel_dummy(0.791, P['hub_r'][1], ZR, 0.367, 0.335, 0.281, 1.6, P['hub_r'][0]),
            ]
        )
    )
    # wing: end plates, main plane (belly 46 mm below the chord), swan necks whose tips reach back over the flap hinge;
    # the flap lies flat in some photos and is raised in others
    x = np.linspace(0, 0.83, 25)
    on = lambda n: np.stack([x, *[np.interp(x, C[n][:, 0], C[n][:, i]) for i in (1, 2)]], 1)
    plane = lambda part, slot: both(grid_mesh(wing_rows(C, part, x), slot))
    ep = C['endplate']
    hook = C['neck_in']
    hook = hook[hook[:, 1] > C['neck_rear'][0, 1] + 0.004]
    tip = np.array(
        [
            [0.31, 1.299, 2.160],
            [0.31, 1.283, 2.161],
            [0.31, 1.272, 2.138],
            [0.31, 1.268, 2.100],
            [0.31, 1.262, 2.072],
            [0.31, 1.257, 1.985],
            [0.31, 1.253, 1.930],
        ]
    )
    neck = np.concatenate([C['neck_front'], tip, hook[::-1], C['neck_rear'], C['neck_hole'][::-1]])
    neck[:, 0] = 0.311
    parts['wing'] = Mesh.join(
        [
            both(plate(ep, [0.008, 0, 0], 'paint_black')),
            plane('wing_main', 'paint'),
            both(loft([on('wing_main_te'), on('wing_flap_le')])),
            both(plate(resample(neck, 200, closed=True), [0.030, 0, 0], 'paint_black')),
        ]
    )
    parts['flap'], parts['flap_up'] = plane('flap', 'carbon'), plane('flap_up', 'carbon')
    sh, nose = mirror_shell(C)
    foot = P['mirror_foot'] if 'mirror_foot' in P else np.array([0.775, 0.845, -0.505])
    hip = sh.v.mean(0) + [-0.055, -0.045, 0]
    r = np.linspace(0, 2 * np.pi, 17)
    tube = np.stack(
        [
            np.stack([p[0] + 0 * r, p[1] + 0.5 * w * np.sin(r), p[2] + w * np.cos(r)], 1)
            for p, w in ((foot, 0.036), ((foot + hip) / 2, 0.030), (hip, 0.034))
        ]
    )
    parts['mirrors'] = both(Mesh.join([sh, grid_mesh(tube, 'paint')]))
    top, low = C['fin_top'], C['fin_foot']
    parts['fins'] = both(
        Mesh.join(
            [loft([top + [d, 0, 0], low + [d, -0.004, 0]], 'carbon') for d in (-0.004, 0.004)]
            + [loft([top + [-0.004, 0, 0], top + [0.004, 0, 0]], 'carbon')]
        )
    )
    # below: spoiler lip, splitter, blades behind the wheels, skirts, floor, diffuser, exhaust tips
    cut = lambda n, x1: resample(
        np.concatenate([C[n][C[n][:, 0] < x1], [[x1, *[np.interp(x1, C[n][:, 0], C[n][:, i]) for i in (1, 2)]]]]), 40
    )
    lip = both(
        Mesh.join(
            [
                loft([cut('panel_rear', 0.46), C['duck_edge']], 'paint'),
                loft([C['duck_edge'], C['duck_low']], 'paint'),
                loft([C['duck_low'], cut('lamp_up', 0.43)], 'paint'),
            ]
        )
    )
    cl = C['corner_low']
    edge, under, joint = (
        np.concatenate([C['split_edge'], [[0.925, 0.125, -1.80], [0.931, 0.115, -1.72]]]),
        np.concatenate([C['split_low'], cl[cl[:, 2] < -1.68]]),
        np.concatenate([C['split_top'], [[0.86, 0.145, -1.87], [0.90, 0.145, -1.76], [0.915, 0.13, -1.70]]]),
    )
    split = both(
        Mesh.join(
            [
                loft([joint, edge]),
                loft([edge, under]),
                loft([under, under * [0.92, 1, 1] + [0, 0.012, 0.12]], 'underbody'),
            ]
        )
    )
    ex = C['exh_ring']
    q = resample(ex, 32, closed=True)
    q = np.concatenate([q, q[:1]])
    cu = lambda n, z0: C[n][C[n][:, 2] > z0]
    blade = lambda f, r: Mesh.join(
        [loft([C[f] - [d, 0, 0], C[r] - [d, 0, 0]]) for d in (0, 0.05)]
        + [loft([C[n], C[n] - [0.05, 0, 0]]) for n in (f, r)]
    )
    floor = np.array(
        [
            [-0.80, 0.120, -1.72],
            [0.80, 0.120, -1.72],
            [0.80, 0.120, -0.9],
            [0.84, 0.120, -0.8],
            [0.86, 0.125, 0.8],
            [0.72, 0.130, 0.9],
            [0.60, 0.140, 1.75],
            [-0.60, 0.140, 1.75],
            [-0.72, 0.130, 0.9],
            [-0.86, 0.125, 0.8],
            [-0.84, 0.120, -0.8],
            [-0.80, 0.120, -0.9],
        ]
    )
    edge = np.concatenate([C['diff_edge'], C['diff_side'][-1:]])
    front = np.stack([edge[:, 0], np.full(len(edge), 0.145), np.full(len(edge), 1.75)], 1)
    side = C['diff_side']
    low = [P[f'strake{i}_low'] for i in (1, 2, 3)]  # diffuser: roof, outer lip, three fins on each side
    diff = both(
        Mesh.join(
            [
                loft([edge, front], 'underbody'),
                loft([C['valance'], np.concatenate([C['diff_edge'], side[::-1][:40]])], 'underbody'),
                loft([side, side * [0.86, 1, 1] + [0, 0.03, -0.05]], 'plastic_black'),
            ]
            + [
                plate(
                    np.array(
                        [
                            q,
                            [q[0], *[np.interp(q[0], edge[:, 0], edge[:, i]) for i in (1, 2)]],
                            [q[0], 0.145, 1.75],
                            [q[0], 0.130, 1.75],
                        ]
                    ),
                    [0.008, 0, 0],
                    'carbon',
                )
                for q in low
            ]
        )
    )
    parts['lower'] = Mesh.join(
        [
            lip,
            split,
            both(blade('blade_f_front', 'blade_f')),
            both(blade('blade_r_front', 'blade_r')),
            both(loft([cu('sill_paint', -0.67), cu('skirt_low', -0.67)])),
            plate(floor, [0, 0.012, 0], 'underbody'),
            diff,
            both(grid_mesh(np.stack([q, q - [0, 0, 0.08]]), 'metal_dark')),
        ]
    )
    return parts


def raster(cam, m, im=None, val=255):
    """filled silhouette of a mesh in a pinhole camera"""
    im = np.zeros((cam.h, cam.w), np.uint8) if im is None else im
    q, z = cam.project(m.v, True)
    im.reshape(-1)[rasterise(q, np.where(z > 0.05, 1 / np.maximum(z, 0.05), -1), m.f, cam.w, cam.h)[0]] = val
    return im


def to_ref(k, uv):
    """native pixels -> pixels of the undistorted reference image"""
    a = native_cams()[k].normalised(uv)
    c = cameras()[k]
    return a * c.f + [c.cx, c.cy]


def graze(k, cam, uv):
    """for viewing rays along an outline: the place where each ray passes closest to the skin, and its clearance there"""
    c, d = cam.rays(uv)
    t0 = ((np.array([0, 0.6, 0]) - c) * d).sum(1)
    t = t0[:, None] + np.linspace(-2.5, 2.5, 251)
    g = k.clearance(c + d[:, None] * t[..., None])
    j = g.argmin(1)
    i = np.arange(len(d))
    t1 = t[i, j][:, None] + np.linspace(-0.03, 0.03, 31)
    g = k.clearance(c + d[:, None] * t1[..., None])
    j = g.argmin(1)
    return c + d * t1[i, j][:, None], g[i, j]


def skin_data(C, P, step=0.03):
    """points every 3 cm on all shell curves, their names and a smoothing weight that follows the accuracy of the curve; readings/shell.txt adds soft points where no curve runs"""
    q, tag, w = [], [], []
    for n in ON_SKIN:
        p = resample(C[n], step=step, closed=C.closed(n))
        q.append(p)
        tag += [n] * len(p)
        w += [max(1.0, C.info[n]['sd'][0] / 2.5) ** 2] * len(p)
    for n in ('crest', 'tow_f', 'tow_r', 'sensor_i', 'sensor_o', 'fin_f'):
        q.append(P[n][None])
        tag.append(n)
        w.append(1.5)
    for t in (x.split() for x in open(os.path.join(DATA, 'readings', 'shell.txt')) if x[0] != '#'):
        p = np.array([[float(a) for a in s.split(',')] for s in t[2:]])
        q.append(p)
        tag += [t[0]] * len(p)
        w += [float(t[1])] * len(p)
    return np.concatenate(q), np.array(tag), np.array(w)


def derived(k, C):
    """lines read off the skin: centre line, fender crowns, shoulder, plan outline, cross sections"""
    low = lower_edge(C)
    cen = lambda s, a: k.at(s, np.full(len(s), a))
    sf, sr = Skin.coords(C['split_top'][:1])[0][0], Skin.coords(C['valance'][:1])[0][0]
    centre = np.concatenate(
        [cen(np.arange(sf, S0, -0.02), np.pi), cen(np.arange(S0, S1, 0.02), 0), cen(np.arange(S1, sr, -0.02), np.pi)]
    )
    centre[:, 0] = 0
    sec = {}
    crown, shoulder, plan = [], [], []
    for z in np.round(np.arange(-2.25, 2.26, 0.05), 2):
        p = k.section(z, 241, low)
        if len(p) < 20:
            continue
        sec['%.2f' % z] = np.round(p[:, :2], 4).tolist()
        x, y = p[:, 0], p[:, 1]
        plan.append(p[x.argmax()])
        t = np.gradient(p[:, :2], axis=0)
        ang = np.degrees(np.arctan2(-t[:, 1], t[:, 0]))  # 0 on top of the car, 90 on a vertical side
        i = np.flatnonzero((x[1:-1] > 0.45) & (y[1:-1] >= y[:-2]) & (y[1:-1] > y[2:])) + 1
        if len(i) and -1.95 < z < -0.7:
            crown.append(p[i[-1]])
        i = np.flatnonzero((ang[:-1] < 45) & (ang[1:] >= 45) & (y[:-1] < 0.95) & (x[:-1] > 0.5))
        if len(i):
            shoulder.append(p[i[-1]])
    return (
        centre,
        dict(
            crown_front=(crown, 'front fender: highest line'),
            shoulder=(shoulder, 'line where the shell faces 45 degrees up and out'),
            plan_outline=(
                plan,
                'outermost line of the shell: outline seen from above, without wheels, blades and mirrors',
            ),
        ),
        sec,
    )


def cmd_guide(a):
    """skin and simple parts -> data/car/guide/*.npz; centre line, crowns and cross sections -> sections.json and curves.json (kind 'derived')"""
    C, P = Curves(), Points()
    k, parts = build_guide(C, P, a.plain)
    centre, lines, sec = derived(k, C)
    cj = load('curves')
    cj['curves'] = {n: c for n, c in cj['curves'].items() if c.get('kind') != 'derived'}
    add = lambda n, p, side, note, closed=False, group='skin': cj['curves'].update(
        {
            n: dict(
                p=np.round(p, 4).tolist(),
                side=side,
                closed=closed,
                group=group,
                kind='derived',
                sd=[5, 12],
                res={},
                views=len(PHOTOS),
                note=note,
            )
        }
    )
    add(
        'centre',
        centre,
        'M',
        'middle line of the shell from the splitter joint over the roof to the rear valance, openings and spoiler lip bridged',
    )
    for n, (p, note) in lines.items():
        add(n, np.array(p), 'S', note)
    for n in WING:
        for tag, x in (('c', 0.0), ('o', 0.80)):
            add(
                f'{n}_sec_{tag}',
                wing_rows(C, n, np.array([x]))[:-1, 0],
                'M' if x == 0 else 'S',
                f'profile of the {dict(wing_main="main plane", flap="flap, flat position", flap_up="flap, raised position")[n]} at x = {x:.2f}: edges measured, thickness and shape in between assumed',
                True,
                'wing',
            )
    save('curves', cj)
    names = {
        n: np.round(C[n][0, [2, 1]], 4).tolist()
        for n in C
        if C.info[n]['side'] == 'C' and C.info[n].get('kind') != 'derived'
    }
    save(
        'sections',
        dict(
            about='cross sections of the shell (no wheel openings, lamps, intakes): [x, y] from the top centre round to the lower edge, for stations z; centre: [z, y] along the middle; centre_points: where the named centre-crossing curves pass x = 0, [z, y]',
            stations=sec,
            centre=np.round(centre[:, [2, 1]], 4).tolist(),
            centre_points=names,
        ),
    )
    print(f'  {len(sec)} cross sections, {len(centre)} points on the centre line')


def shell(C, P, extra=None, n=5):
    """skin through the curves, the hand-read outlines (S lines: every viewing ray must touch the skin) and outline points of the masks (extra: points, weights)"""
    Q, tag, w = skin_data(C, P)
    cams = cameras()
    rays = [
        (t['name'] + ' ' + k, cams[k], to_ref(k, resample(t['uv'], step=max(PHOTOS[k]['w'], PHOTOS[k]['h']) / 300)))
        for k in PHOTOS
        for t in readings(k)['sil']
        if not t['name'].startswith('mirror')
    ]
    if extra is not None:
        Q, w = np.concatenate([Q, extra[0]]), np.r_[w, extra[1]]
    k = Skin(Q, 1.5e-3 * w)
    for _ in range(n):
        X, v, gap = [], [], []
        for _, cam, uv in rays:
            p, g = graze(k, cam, uv)
            ok = np.abs(g) < 0.15
            p[:, 0] = np.abs(p[:, 0])
            X.append(p[ok])
            v.append(np.full(ok.sum(), 1.0))
            gap.append(np.abs(g) * 1000)
        k = Skin(np.concatenate([Q, *X]), 1.5e-3 * np.r_[w, *v])
    e = np.abs(k.clearance(Q)[: len(tag)]) * 1000
    rows = sorted([(e[tag == n].mean(), e[tag == n].max(), n) for n in dict.fromkeys(tag)], reverse=True)
    print(
        f'  skin through {len(Q)} points, mean distance to the curves {np.mean([r[0] for r in rows]):.1f} mm, to the hand-read outlines {np.concatenate(gap).mean():.1f} mm; largest: '
        + ', '.join('%s %.0f (%.0f)' % (n, m, x) for m, x, n in rows[:8])
        + '\n  hand-read outlines: '
        + ', '.join('%s %.0f (%.0f)' % (r[0], g.mean(), g.max()) for r, g in zip(rays, gap))
    )
    return k


def build_guide(C, P, plain=False, extra=None):
    f = os.path.join(REF, 'outline_data.npz')
    if extra is None and os.path.exists(f) and not plain:
        extra = np.load(f)
        extra = extra['P'], extra['w']
    k = shell(C, P, extra)
    parts = guide_parts(k, C, P)
    os.makedirs(os.path.join(DATA, 'guide'), exist_ok=True)
    [m.save(os.path.join(DATA, 'guide', n + '.npz')) for n, m in parts.items()]
    print('  guide parts:', ', '.join(f'{n} {len(m.f)}' for n, m in parts.items()), 'triangles')
    return k, parts


def guide(k=None):
    """the stored guide meshes, with the flap as it stands in photo k (flat without a photo)"""
    other = 'flap' if k and PHOTOS[k].get('flap') == 'up' else 'flap_up'
    return {
        f[:-4]: Mesh.load(os.path.join(DATA, 'guide', f))
        for f in sorted(os.listdir(os.path.join(DATA, 'guide')))
        if f.endswith('.npz') and f[:-4] != other
    }


# ---------------------------------------------------------------- masks and outlines
def splice(lines, h, gap):
    """closed outlines [(points, weights)] with the stretch between the ends of the hand-read piece h replaced by h"""
    d = [np.linalg.norm(p[:, None] - h[[0, -1]], axis=2) for p, _ in lines]
    c = int(np.argmin([x.min(0).max() for x in d]))
    p, w = lines[c]
    i, j = d[c].argmin(0)
    n = len(p)
    if d[c].min(0).max() > gap:
        return print(
            '    piece not on the outline:', np.round(h[0]), np.round(h[-1]), 'distance', np.round(d[c].min(0))
        )
    a, b = np.arange(i, i + (j - i) % n + 1) % n, np.arange(j, j + (i - j) % n + 1) % n
    far = lambda k: seg_dist(h, p[np.r_[k, k[-1:]]])[0].mean() + seg_dist(p[k], h)[0].mean()
    one = np.ones(len(h))  # two ways round: the one that runs along h goes
    lines[c] = (
        (np.concatenate([h, p[b[1:-1]]]), np.r_[one, w[b[1:-1]]])
        if far(a) < far(b)
        else (np.concatenate([h[::-1], p[a[1:-1]]]), np.r_[one, w[a[1:-1]]])
    )


def cmd_masks(a):
    """car masks for the reference images: outline of the guide mesh, pulled to the photo's edge, corrected with the hand polygons (M add, H cut, G ignore)"""
    for k, cam in cameras().items():
        if a.photos and k not in a.photos:
            continue
        im = np.zeros((cam.h, cam.w), np.uint8)
        [raster(cam, m, im) for m in guide(k).values()]
        S = max(cam.w, cam.h)
        R = a.reach * S / 3000
        step = max(3.0, S / 600)
        cs, tree = cv2.findContours(im, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
        M = np.zeros_like(im)
        lines, pull, holes = [], [], []
        for hole in (False, True):
            for c, t in zip(cs, tree[0]):
                if (t[3] >= 0) != hole or cv2.contourArea(c) < (S * 0.012) ** 2:
                    continue
                q = resample(c[:, 0] + 0.5, step=step, closed=True)
                q = (np.roll(q, 1, 0) + 2 * q + np.roll(q, -1, 0)) / 4
                p, w, off = snap(k, q, 'step', R, True, step, True) if R > 0 else (q, np.ones(len(q)), 0)
                lines.append((p, w))
                pull.append(np.atleast_1d(off))
                holes.append(hole)
        r = readings(k)
        [
            splice(lines, resample(to_ref(k, p), step=step), S * 0.03)
            for p in [t['uv'] for t in r['sil'] if not t['name'].startswith('mirror')] + r['edge']
        ]
        [
            cv2.fillPoly(M, [np.round((p - 0.5) * 16).astype(np.int32)], 0 if hole else 255, cv2.LINE_8, 4)
            for (p, _), hole in zip(lines, holes)
        ]
        for key, val in (('mask', 255), ('hole', 0), ('skip', 128)):
            [
                cv2.fillPoly(M, [np.round((to_ref(k, p) - 0.5) * 16).astype(np.int32)], val, cv2.LINE_8, 4)
                for p in r[key]
            ]
        cv2.imwrite(ref_mask(k), M)
        np.savez(
            os.path.join(REF, f'{k}_outline.npz'),
            uv=np.concatenate([p for p, _ in lines]),
            w=np.concatenate([w for _, w in lines]),
        )
        s = min(1, 1800 / S)
        ph = cv2.imread(ref_image(k))
        ph[M == 0] = ph[M == 0] // 4
        ph = cv2.resize(ph, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
        [
            cv2.polylines(
                ph, [np.round((c[:, 0] + 0.5) * s * 16).astype(np.int32)], True, (60, 60, 255), 1, cv2.LINE_AA, 4
            )
            for c in cv2.findContours((M == 255).astype(np.uint8), cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)[0]
            if len(c) > 20
        ]
        cv2.imwrite(os.path.join(REF, f'mask_{k}.jpg'), ph, [cv2.IMWRITE_JPEG_QUALITY, 88])
        print(
            k,
            'mask',
            '%.1f %% of the picture' % ((M == 255).mean() * 100),
            'mean pull %.1f px' % np.mean([np.abs(o).mean() for o in pull]),
        )


def cmd_fit(a):
    """bend the skin to the outlines of all masks: every outline point gives a viewing ray that must touch the skin. -> outline_data.npz, guide meshes"""
    C, P = Curves(), Points()
    cams = cameras()
    k, parts = build_guide(C, P, a.plain)
    f = os.path.join(REF, 'outline_data.npz')
    for it in range(a.n):
        X, w, log = [], [], []
        for n, cam in cams.items():
            if not os.path.exists(ref_mask(n)):
                continue
            S = max(cam.w, cam.h)
            M = cv2.imread(ref_mask(n), 0)
            other = np.zeros_like(M)
            [raster(cam, m, other) for q, m in parts.items() if q != 'skin']
            R = int(S * 0.006) | 1
            other = cv2.dilate(other, np.ones((2 * R + 1, 2 * R + 1), np.uint8))
            ig = cv2.dilate((M == 128).astype(np.uint8), np.ones((9, 9), np.uint8))
            e = cv2.findContours((M == 255).astype(np.uint8), cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)[0]
            for c in e:
                if len(c) < 0.05 * S:
                    continue
                q = resample(c[:, 0] + 0.5, step=S / 240, closed=True)
                i = np.clip(q.astype(int), 0, [cam.w - 1, cam.h - 1])
                ok = (
                    (other[i[:, 1], i[:, 0]] == 0)
                    & (ig[i[:, 1], i[:, 0]] == 0)
                    & (q > 6).all(1)
                    & (q < np.array([cam.w, cam.h]) - 6).all(1)
                )
                if ok.sum() < 4:
                    continue
                p, g = graze(k, cam, q[ok])
                good = (np.abs(g) < a.gate / 1000) & (p[:, 1] > 0.40)
                X.append(p[good])
                w.append(2.5 * (1 + (g[good] / 0.010) ** 2))
                log.append((n, np.abs(g[good]).mean() * 1000, good.sum(), (~good).sum()))
        X, w = np.concatenate(X), np.concatenate(w)
        by = {}
        for n, m, c, b in log:
            by.setdefault(n, []).append((m, c, b))
        print(
            f'round {it}: {len(X)} outline points, mean gap '
            + ' '.join(
                '%s:%.1f(%d/%d)'
                % (
                    n,
                    np.average([x[0] for x in v], weights=[x[1] + 1e-9 for x in v]),
                    sum(x[1] for x in v),
                    sum(x[2] for x in v),
                )
                for n, v in by.items()
            )
        )
        X[:, 0] = np.abs(X[:, 0])
        k, parts = build_guide(C, P, extra=(X, w))
        np.savez(f, P=X, w=w)


def cmd_outlines(a):
    """silhouettes without perspective, metres -> outlines.json"""
    from eval import ORTHO, RES, Shot

    parts = guide()
    views = {}
    back = {'side': (2, 1), 'front': (0, 1), 'rear': (0, 1), 'top': (0, 2)}

    def rings(k, ms):
        im = Shot(k, Mesh.join(list(ms))).mask.astype(np.uint8)
        r, d, _, x, y = ORTHO[k]
        cs, tree = cv2.findContours(im, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
        out = dict(outer=[], holes=[])
        for c, t in zip(cs, tree[0]):
            if cv2.contourArea(c) * RES * RES < 2e-4:
                continue
            p = cv2.approxPolyDP(c, 0.8, True)[:, 0].astype(float) + 0.5
            X = (p[:, :1] * RES + x[0]) * np.array(r, float) + (p[:, 1:] * RES + y[0]) * np.array(d, float)
            out['holes' if t[3] >= 0 else 'outer'].append(np.round(X[:, list(back[k])], 4).tolist())
        return out

    for k in ORTHO:
        views[k] = dict(rings(k, parts.values()), parts={n: rings(k, [m]) for n, m in parts.items()})
    save(
        'outlines',
        dict(
            about='silhouettes in parallel projection, metres. side: [z, y], front and rear: [x, y], top: [x, z]; outer rings and holes; parts: the same for single parts of the guide mesh',
            views=views,
        ),
    )
    [
        print(
            k,
            [len(r) for r in v['outer']],
            'holes',
            [len(r) for r in v['holes']],
            'extent',
            np.round(np.ptp(np.concatenate(v['outer']), axis=0), 3),
        )
        for k, v in views.items()
    ]


def cmd_check(a):
    """sizes out of the measured points and curves beside the published ones, and how well every photo agrees with the stored points -> spec.json, block 'measured'"""
    C, P = Curves(), Points()
    spec, ride = load('spec'), load('cameras').get('ride', {})
    X = np.concatenate([C[n] for n in ON_SKIN + ['splitter']])
    m = dict(
        length=np.ptp(X[:, 2]),
        width=2 * X[:, 0].max(),
        width_mirrors=2 * float(guide()['mirrors'].v[:, 0].max()),
        height=P['ep_top'][1],
        wheelbase=P['hub_r'][2] - P['hub_f'][2],
    )
    print('size             measured  published')
    for n, v in m.items():
        print(
            f'{n:15s} {v:9.4f} {spec["published"][n]:9.3f}  {100 * (v / spec["published"][n] - 1):+.2f} %'
            + ('  (given to the solver: it sets the scale)' if n == 'wheelbase' else '')
        )
    if 'centre' in C:
        m['roof_height'] = C['centre'][:, 1].max()
        print(f'roof height     {m["roof_height"]:9.4f}')
    rows = {}
    print('photo  points  rms px (% of the width)  worst                      curves  mean mm')
    for k, cam in native_cams().items():
        e, w = [], np.array(ride.get(PHOTOS[k]['car'], [0, 0, 0])) / 1000
        for (n, sd), v in readings(k)['points'].items():
            if n not in P or 'from' in P.info[n]:
                continue
            q = P[n] * SG[sd] + (
                [0, w[WHEEL[n]], w[2] * (1 if sd == 'R' else -1) * (n == 'hub_f')] if n in WHEEL else [0, 0, 0]
            )
            e.append((float(np.linalg.norm(cam.project(q)[0] - v[:2])), n + '.' + sd))
        d = np.array([x[0] for x in e])
        r = float(np.sqrt((d**2).mean()))
        c = [v for i in C.info.values() for q, v in (i.get('res') or {}).items() if q[:-1] == k]
        rows[k] = dict(
            points=len(d),
            rms_px=round(r, 2),
            rms_percent=round(100 * r / cam.w, 3),
            worst_px=round(max(e)[0], 1),
            worst=max(e)[1],
            curves=len(c),
            curve_mm=round(float(np.mean(c)), 1) if c else None,
        )
        print(
            f'{k}    {len(d):4d}   {r:6.2f}  ({100 * r / cam.w:.2f} %)          {max(e)[0]:5.1f} {max(e)[1]:18s} {len(c):4d}   {np.mean(c) if c else 0:5.1f}'
        )
    spec['measured'] = dict(
        {n: round(float(v), 4) for n, v in m.items()},
        note='the wheelbase was given to the solver and sets the scale; length, width and height come out of the photos',
        photos=rows,
    )
    save('spec', spec, 1)


def cmd_crops(a):
    """several crops at once: 143:600,1000,1200,1500,3[,gamma] ... -> work/c0.png, c1.png ..."""
    for i, t in enumerate(a.specs):
        k, r = t.split(':')
        r = [float(x) for x in r.split(',')]
        im = crop_view(
            k,
            *[int(x) for x in r[:4]],
            r[4],
            r[5] if len(r) > 5 else 1.0,
            not a.nogrid,
            a.show.split(',') if a.show else (),
            not a.nonames,
            a.clahe,
            a.only.split(',') if a.only else (),
        )
        f = os.path.join(REF, 'work', f'{a.prefix}{i}.png')
        cv2.imwrite(f, im)
        print(f[len(ROOT) + 1 :], im.shape[1::-1], t)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sp = ap.add_subparsers(dest='cmd', required=True)
    p = sp.add_parser('crop')
    p.add_argument('photo')
    [p.add_argument(n, type=int) for n in ('x0', 'y0', 'x1', 'y1')]
    p.add_argument('--s', type=float, default=2.0)
    p.add_argument('--gamma', type=float, default=1.0)
    p.add_argument('--show', default='')
    p.add_argument('--only', default='')
    p.add_argument('--out')
    p.add_argument('--nogrid', action='store_true')
    p.add_argument('--nonames', action='store_true')
    p.add_argument('--clahe', action='store_true')
    p.set_defaults(fn=cmd_crop)
    p = sp.add_parser('crops')
    p.add_argument('specs', nargs='+')
    p.add_argument('--prefix', default='c')
    p.add_argument('--show', default='')
    p.add_argument('--only', default='')
    p.add_argument('--nogrid', action='store_true')
    p.add_argument('--nonames', action='store_true')
    p.add_argument('--clahe', action='store_true')
    p.set_defaults(fn=cmd_crops)
    p = sp.add_parser('solve')
    p.add_argument(
        '--rounds',
        default='8,5,4',
        help='search range of the edge snapping in px of a 3000 px photo, one adjustment each',
    )
    p.add_argument('--n', type=int, default=12)
    p.add_argument('--fresh', default='', help='curves to start again from their traces')
    p.add_argument('-v', action='store_true')
    p.set_defaults(fn=cmd_solve)
    p = sp.add_parser('ref')
    p.set_defaults(fn=cmd_ref)
    p = sp.add_parser('overlay')
    p.add_argument('photos', nargs='*')
    p.add_argument('--names', action='store_true')
    p.set_defaults(fn=cmd_overlay)
    p = sp.add_parser('guide')
    p.add_argument('--plain', action='store_true', help='curves only, no outlines')
    p.set_defaults(fn=cmd_guide)
    p = sp.add_parser('masks')
    p.add_argument('photos', nargs='*')
    p.add_argument('--reach', type=float, default=12, help='how far the outline may be pulled, px of a 3000 px photo')
    p.set_defaults(fn=cmd_masks)
    p = sp.add_parser('fit')
    p.add_argument('--n', type=int, default=4)
    p.add_argument('--gate', type=float, default=40, help='mm')
    p.add_argument('--plain', action='store_true')
    p.set_defaults(fn=cmd_fit)
    p = sp.add_parser('outlines')
    p.set_defaults(fn=cmd_outlines)
    p = sp.add_parser('check')
    p.set_defaults(fn=cmd_check)
    a = ap.parse_args()
    a.fn(a)


if __name__ == '__main__':
    main()
