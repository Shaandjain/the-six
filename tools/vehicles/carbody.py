"""Parametric passenger-car body. A type is described the way a car is drawn: side profile, plan taper, body section, tumblehome, nose and tail.
All curves are in design space: s metres back from the front bumper, y up, x half width."""

import hashlib, json, os
import numpy as np
from scipy.ndimage import distance_transform_edt
from core import *

SPECS = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../data/vehicles.json')))['models']

CACHE = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), '.cache/vehicles')
CACHE_VERSION = 1
SHAPE = set(
    'plan belt sect ridges flare flare_f flare_r shoulder centre centre_soft nose tail y0 edge crown_p hood_ridges nose_bow tail_bow nose_ridges tail_ridges rF rR rT gprof gsoft gbow gcrown gplan gtum gtc rG gtail gtail_bow rGt blend axis top_y pads nose_tilt tail_tilt rear_tilt soft_s soft_y res'.split()
)


class CarBody:
    """Two smooth solids: the lower body and the greenhouse standing on it, blended where they meet."""

    def __init__(self, name, p, d=None):
        d = d or SPECS[name]
        self.name, self.p, self.d = name, p, d
        self.L, self.W, self.H = d['L'], d['W'], d['H']
        self.s1, self.s2, self.r = d['fo'], d['fo'] + d['wb'], d['r']
        L = self.L
        s = np.linspace(-0.4, L + 0.4, int((L + 0.8) / 0.012))
        y = np.linspace(0, 1.55 if self.H < 2.1 else self.H, 270)
        x = np.linspace(0, self.W / 2 + 0.25, 100)
        C = lambda k, soft=0.04, **o: Curve(p[k], soft, **o)
        self.belt, self.plan, self.shoulder, self.centre = (
            C('belt'),
            C('plan', 0.08),
            C('shoulder', 0.05),
            C('centre', p.get('centre_soft', 0.035)),
        )
        self.y0 = p.get('y0', 0.19)
        # side surface: plan minus the body section, plus creases and wheel arch flares
        SS, YY = np.meshgrid(s, y, indexing='ij')
        v = (YY - self.y0) / (self.belt(s)[:, None] - self.y0)
        st = sorted(p['sect'])
        prof = [PchipInterpolator(*np.array(p['sect'][k]).T, extrapolate=False) for k in st]
        V = []
        for f, k in zip(prof, st):
            a = np.array(p['sect'][k])
            lo, hi = a[0, 0], a[-1, 0]
            g = f(np.clip(v, lo, hi))
            g = np.where(
                v < lo,
                a[0, 1] + (a[1, 1] - a[0, 1]) / (a[1, 0] - a[0, 0]) * (v - lo),
                np.where(v > hi, a[-1, 1] + (a[-1, 1] - a[-2, 1]) / (a[-1, 0] - a[-2, 0]) * (v - hi), g),
            )
            V.append(g)
        V = np.array(V)
        i = np.clip(np.searchsorted(st, s) - 1, 0, len(st) - 2)
        t = smoothstep(0, 1, np.clip((s - np.array(st)[i]) / (np.array(st)[i + 1] - np.array(st)[i]), 0, 1))
        k = np.arange(len(s))
        ins = V[i, k] * (1 - t)[:, None] + V[i + 1, k] * t[:, None]
        X = self.plan(s)[:, None] - ins
        for c in p.get('ridges', []):  # character lines: a soft-topped fold along a drawn line, fading at both ends
            q = Curve(c['line'], 0.05)
            a, b = q.t0, q.t1
            f = c.get('fade', 0.35)
            e = smoothstep(a, a + f, s) * (1 - smoothstep(b - f, b, s))
            D = YY - q(s)[:, None]
            w = c['w']
            up = c.get('up', w)
            X += (
                c['amp'] * e[:, None] * np.where(D > 0, np.exp(-((D / up) ** 2) * 1.2), np.maximum(0, 1 + D / w) ** 1.5)
            )
        for sw, fl in ((self.s1, p.get('flare_f', p.get('flare'))), (self.s2, p.get('flare_r', p.get('flare')))):
            if fl:
                D = np.hypot(SS - sw, (YY - self.r) * fl.get('sq', 1.0))
                w = np.maximum(D - fl['R'], 0) / fl['w']
                X += fl['amp'] * np.exp(-(w**2) * 1.5) * smoothstep(-0.12, 0.10, YY - self.r + 0.1)
        pads = lambda S_, Y_: sum(
            d
            * smoothstep(a - e, a + e, S_)
            * (1 - smoothstep(b - e, b + e, S_))
            * smoothstep(lo - e, lo + e, Y_)
            * (1 - smoothstep(hi - e, hi + e, Y_))
            for a, b, lo, hi, d, e in p.get('pads', [])
        )  # pressed panels in van sides
        self.Xs = Map2(s, y, X - pads(SS, YY), p.get('soft_s', 0.02), p.get('soft_y', 0.0065))
        # upper surface: hood and deck, crowned between the centre line and the shoulder
        xe = self.plan(s) - p.get('edge', 0.05)
        T = x[None, :] / xe[:, None]
        cp = p.get('crown_p', 2.2)
        Y = self.shoulder(s)[:, None] + (self.centre(s) - self.shoulder(s))[:, None] * (1 - T**cp)
        for c in p.get('hood_ridges', []):  # x of the fold along s
            q = Curve(c['line'], 0.05)
            a, b = q.t0, q.t1
            f = c.get('fade', 0.25)
            e = smoothstep(a, a + f, s) * (1 - smoothstep(b - f, b, s))
            D = np.abs(x)[None, :] - q(s)[:, None]
            Y += (
                c['amp']
                * e[:, None]
                * np.where(D < 0, np.exp(-((D / c.get('inw', 0.10)) ** 2)), np.maximum(0, 1 - D / c['w']) ** 1.4)
            )
        self.Yt = Map2(s, x, Y, 0.015, 0.008)
        yy = np.linspace(-0.05, 1.6 if self.H < 2.1 else self.H + 0.1, 260)
        xx = np.linspace(0, self.W / 2 + 0.3, 90)
        XX, Y2 = np.meshgrid(xx, yy, indexing='ij')
        nb, tb = p.get('nose_bow', (0.12, 0.1)), p.get('tail_bow', (0.08, 0.05))
        n = Curve(p['nose'], 0.012)(yy)[None, :] + nb[0] * XX**2 + nb[1] * XX**4
        tl = L - Curve(p['tail'], 0.012)(yy)[None, :] - tb[0] * XX**2 - tb[1] * XX**4
        for c in p.get('nose_ridges', []):
            n -= (
                c['amp']
                * np.exp(-(((Y2 - Curve(c['line'], 0.03)(xx)[:, None]) / c['w']) ** 2))
                * (1 - smoothstep(c.get('x1', 0.6), c.get('x1', 0.6) + 0.2, XX))
            )
        for c in p.get('tail_ridges', []):
            tl += (
                c['amp']
                * np.exp(-(((Y2 - Curve(c['line'], 0.03)(xx)[:, None]) / c['w']) ** 2))
                * (1 - smoothstep(c.get('x1', 0.6), c.get('x1', 0.6) + 0.2, XX))
            )
        self.Sf, self.Sr = Map2(xx, yy, -n, 0.01, 0.006), Map2(xx, yy, tl, 0.01, 0.006)
        self.rF, self.rR = p.get('rF', 0.34), p.get('rR', 0.22)
        self.rT = Curve(p.get('rT', [(0, 0.07), (1.0, 0.05), (L, 0.05)]), 0.05)
        # greenhouse
        if 'gprof' in p:
            g = Curve(p['gprof'], p.get('gsoft', 0.05), pad=4, n=4000)
            bow, cr = Curve(p['gbow'], 0.1), Curve(p['gcrown'], 0.1)
            self.gprof, self.gplan = g, Curve(p['gplan'], 0.08)
            tm, tc = Curve(p['gtum'], 0.08), Curve(p.get('gtc', [(0, 0.5), (L, 0.5)]), 0.1)
            sh = np.clip(s[:, None] - bow(s)[:, None] * x[None, :] ** 2, -0.4, L + 0.4)
            self.Yg = Map2(s, x, np.maximum(g(sh) - cr(s)[:, None] * x[None, :] ** 2, 0.0), 0.01, 0.006)
            u = np.maximum(YY - self.belt(s)[:, None], -0.12)
            self.Xg = Map2(
                s,
                y,
                self.gplan(s)[:, None] - tm(s)[:, None] * u - tc(s)[:, None] * u * np.abs(u) - pads(SS, YY),
                0.015,
                0.006,
            )
            self.rG = Curve(p.get('rG', [(0, 0.06), (L, 0.06)]), 0.05)
            self.gt = None
            if 'gtail' in p:
                b = p.get('gtail_bow', (0.10, 0.15))
                self.gt = Map2(
                    xx, yy, L - Curve(p['gtail'], 0.02)(yy)[None, :] - b[0] * XX**2 - b[1] * XX**4, 0.01, 0.006
                )
                self.rGt = p.get('rGt', 0.09)
        self.solid = Solid(self.f, (-self.W / 2, 0, 0), (self.W / 2, self.H, L))
        c = p.get('axis', (0.22, 0.62))
        S = self.solid
        w, h, R = self.W / 2 + 0.02, self.H, 0.95
        res = p.get('res', 0.012)
        # side and polar charts prefer triangles stretched along the car, where it hardly curves
        self.side, self.top, self.polar = (
            Chart(S, 'side', res, full=(-0.02, 0.1, L + 0.02, h), stretch=1.8),
            Chart(S, 'top', res, y0=p.get('top_y', c[1]), full=(-0.02, -w, L + 0.02, w)),
            Chart(S, 'polar', res, x0=c[0], y0=c[1], R=0.7, full=(-0.02, -0.65, L + 0.02, 0.95), stretch=1.8),
        )
        end = lambda kind, tilt, top: Chart(
            S, kind, s0=R if kind == 'nose' else L - R, R=R, tilt=tilt, full=(-1.8, 0.1 - R * np.tan(tilt), 1.8, top)
        )
        face = lambda kind, tilt, d: Chart(
            S,
            kind,
            s0=d if kind == 'front' else L - d,
            tilt=tilt,
            full=(
                -w,
                0.1 - d * np.tan(tilt),
                w,
                min(h, max(1.2, float(self.centre(0.6)) + 0.2)) if kind == 'front' else h,
            ),
        )
        nt = max(1.0, float(self.centre(0.6)) + 0.1)
        self.nose, self.nose0, self.tail, self.tail0 = (
            end('nose', p.get('nose_tilt', 0.3), nt),
            end('nose', 0, nt),
            end('tail', p.get('tail_tilt', 0.2), h),
            end('tail', 0, h),
        )
        self.rear, self.front0, self.rear0 = (
            face('rear', p.get('rear_tilt', 0.6), 0.8),
            face('front', 0, 0.8),
            face('rear', 0, 0.8),
        )
        # tables of the lifted surface are kept on disk: only a change of the body shape costs the slow ray casting
        # again
        key = hashlib.md5(
            json.dumps(
                [d, {k: v for k, v in p.items() if k in SHAPE}, CACHE_VERSION], sort_keys=True, default=str
            ).encode()
        ).hexdigest()[:12]
        self.mapfile = os.path.join(CACHE, f'{name}_{key}_map.npy')
        for n in ('side', 'top', 'polar', 'nose', 'nose0', 'tail', 'tail0', 'rear', 'front0', 'rear0'):
            c = getattr(self, n)
            c.file = os.path.join(CACHE, f'{name}_{key}_{n}.npz')
            c.mapped = 'cut' in p

    def lower(self, x, y, s):
        a = smax(self.Xs.dist(x, s, y), self.Sf.dist(-s, x, y), self.rF)
        a = smax(a, self.Sr.dist(s, x, y), self.rR)
        return smax(a, self.Yt.dist(y, s, x), self.rT(s))

    def green(self, x, y, s):
        g = smax(self.Xg.dist(x, s, y), self.Yg.dist(y, s, x), self.rG(s))
        g = np.maximum(g, self.Sf.dist(-s, x, y) + 0.06)  # never pokes out of the nose or tail
        return (
            np.maximum(g, self.Sr.dist(s, x, y) + 0.06) if self.gt is None else smax(g, self.gt.dist(s, x, y), self.rGt)
        )

    def f(self, x, y, s):
        return (
            smin(self.lower(x, y, s), self.green(x, y, s), self.p.get('blend', 0.02))
            if hasattr(self, 'Yg')
            else self.lower(x, y, s)
        )

    def move(self, src, pts, dst):
        """carry a curve drawn in one view onto another chart, across the real surface"""
        return dst.uv(src.lift(np.asarray(pts, float))[0])

    def normal_map(self):
        """Normals of the smooth solid on a grid of about 1 cm, 512 x 320 texels of two half floats: rows 0-127 seen from the side (columns run along the car), 128-223 from above, 224-319 from the
        front (left half) and the rear. A mesh knows its normal only at the corners, and between them a panel that mirrors the street would show the triangles; bodyNormal() in veh_common.wgsl reads this instead."""
        if os.path.exists(self.mapfile):
            return np.load(self.mapfile)
        L, H, X = self.map_size()
        S = self.solid
        mid = lambda n, a: (np.arange(n) + 0.5) / n * a

        def tile(u, v, place, d, reach):
            A, B = np.meshgrid(u, v)
            O = np.stack(np.broadcast_arrays(*place(A.ravel(), B.ravel())), 1).astype(float)
            D = np.tile(np.array(d, float), (len(O), 1))
            out = (S(O) > 0).reshape(A.shape)
            n = S.normal(O + D * S.cast(O, D, tmax=reach)[:, None])
            p = (n[:, 1:] / np.abs(n).sum(1, keepdims=True)).reshape(*A.shape, 2)
            return p[
                tuple(distance_transform_edt(out, return_distances=False, return_indices=True))
                # where a ray starts outside the body there is nothing to see: repeat the nearest texel that has something
            ]

        s, y0 = mid(512, L), self.top.k['y0']
        ends = [tile(mid(256, X), mid(96, H), lambda x, y: (x, y, L / 2), (0, 0, g), L / 2 + 0.2) for g in (-1, 1)]
        m = np.concatenate(
            [
                tile(s, mid(128, H), lambda s, y: (0, y, s), (1, 0, 0), X * 1.3),
                tile(s, mid(96, X), lambda s, x: (x, y0, s), (0, 1, 0), H),
                np.concatenate(ends, 1),
            ]
        )
        m = (np.round(m * 8192) / 8192).astype(np.float16).view(np.uint16)
        os.makedirs(CACHE, exist_ok=True)
        np.save(self.mapfile, m)
        return m

    def map_size(self):
        return self.L, self.H, self.W / 2 * 1.04
