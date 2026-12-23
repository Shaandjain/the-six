"""Measuring aid: find the camera of a reference photo from known corners, then read off where a window sits on a known plane.
cam = Cam.solve([((u, v), (x, y, z)), ...], (w, h))      pixels of the photo at size w x h, world metres. Prints the reprojection error of every point.
cam.px(P)           world points -> pixels
cam.on(uv, plane)   pixels -> world points on a plane given by three points
cam.shot()          the --cam value of preview.py and the cam= value of the lab pages (x,y,z,tx,ty,tz,fov)
draw(photo, cam, [polygon, ...], out)   wireframe over the photo"""

import math
import cv2, numpy as np
from scipy.optimize import least_squares


class Cam:
    def __init__(s, pos, yaw, pitch, roll, f, c):
        s.pos, s.yaw, s.pitch, s.roll, s.f, s.c = np.asarray(pos, float), yaw, pitch, roll, f, np.asarray(c, float)

    def axes(s):
        """right, up, forward"""
        cy, sy, cp, sp = math.cos(s.yaw), math.sin(s.yaw), math.cos(s.pitch), math.sin(s.pitch)
        f = np.array([sy * cp, sp, -cy * cp])
        r = np.array([cy, 0, sy])
        u = np.cross(r, f)
        cr, sr = math.cos(s.roll), math.sin(s.roll)
        return np.stack([r * cr + u * sr, u * cr - r * sr, f])

    def px(s, P):
        q = (np.atleast_2d(np.asarray(P, float)) - s.pos) @ s.axes().T
        z = np.maximum(q[:, 2], 1e-3)
        return np.c_[s.c[0] + s.f * q[:, 0] / z, s.c[1] - s.f * q[:, 1] / z]

    def on(s, uv, plane):
        uv = np.atleast_2d(np.asarray(uv, float))
        a, b, c = np.asarray(plane, float)[:3]
        n = np.cross(b - a, c - a)
        d = np.c_[(uv[:, 0] - s.c[0]) / s.f, (s.c[1] - uv[:, 1]) / s.f, np.ones(len(uv))] @ s.axes()
        return s.pos + d * (((a - s.pos) @ n) / (d @ n))[:, None]

    def shot(s, h, dist=100.0):
        t = s.pos + s.axes()[2] * dist
        return ','.join(f'{v:.2f}' for v in (*s.pos, *t, 2 * math.degrees(math.atan(h / 2 / s.f))))

    @staticmethod
    def solve(pairs, size, pos=None, free_center=False, soft=None, quiet=False):
        """pos: rough camera position (default: tried all round). soft: weights per point."""
        uv = np.array([p[0] for p in pairs], float)
        X = np.array([p[1] for p in pairs], float)
        w, h = size
        W = np.ones(len(uv)) if soft is None else np.asarray(soft, float)
        m = X.mean(0)

        def cam(v):
            return Cam(v[:3], v[3], v[4], v[5], math.exp(v[6]), (v[7], v[8]) if free_center else (w / 2, h / 2))

        def res(v):
            c = cam(v)
            r = ((c.px(X) - uv) * W[:, None]).ravel()
            z = (X - c.pos) @ c.axes()[2]
            return np.r_[
                r,
                np.minimum(z - 2, 0) * 50,
                (v[5]) * 30,
                *(((v[7] - w / 2) * 0.02, (v[8] - h / 2) * 0.02) if free_center else ()),
            ]

        best = None
        for p0 in (
            [np.asarray(pos, float)]
            if pos is not None
            else [m + (math.cos(a) * d, 0, math.sin(a) * d) for a in np.arange(12) * math.pi / 6 for d in (40, 90)]
        ):
            for f0 in (0.7, 1.2, 2.5):
                d = m - p0
                r = least_squares(
                    res,
                    [
                        *p0,
                        math.atan2(d[0], -d[2]),
                        math.atan2(d[1], np.hypot(d[0], d[2])),
                        0,
                        math.log(f0 * w),
                        *((w / 2, h / 2) if free_center else ()),
                    ],
                    loss='soft_l1',
                    f_scale=6.0,
                    max_nfev=400,
                    x_scale='jac',
                )
                if best is None or r.cost < best.cost:
                    best = r
        c = cam(best.x)
        e = np.hypot(*(c.px(X) - uv).T)
        if not quiet:
            print(
                f'camera {c.pos.round(2)} yaw {math.degrees(c.yaw):.1f} pitch {math.degrees(c.pitch):.1f} roll {math.degrees(c.roll):.1f} focal {c.f:.0f}px vfov {2 * math.degrees(math.atan(h / 2 / c.f)):.1f} centre {c.c.round(0)} | errors px',
                ' '.join(f'{v:.0f}' for v in e),
            )
        return c


def draw(photo, cam, polys, out, size=None, labels=(), color=(0, 0, 255)):
    im = cv2.imread(photo)
    im = cv2.resize(im, size) if size else im
    for k, p in enumerate(polys):
        p = np.asarray(p, float)
        z = (p - cam.pos) @ cam.axes()[2]
        if (z < 1).any():
            continue
        q = np.round(cam.px(p) * 8).astype(np.int32)
        cv2.polylines(im, [q], True, color, 1, cv2.LINE_AA, 3)
    for P, t in labels:
        u = cam.px(P)[0].astype(int)
        cv2.circle(im, tuple(int(v) for v in u), 3, (0, 255, 255), -1)
        cv2.putText(im, t, (int(u[0]) + 4, int(u[1]) - 4), 0, 0.4, (0, 255, 255), 1, cv2.LINE_AA)
    cv2.imwrite(out, im)
