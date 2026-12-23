"""Shapes that bridges are made of, collected in one triangle soup in world space: sweeps along a street, bars, beams between two points, posts, thick polygons, riveted members.
Sizes in metres. The helpers below give points and side vectors in the frame of a deck street."""

import numpy as np
import mapbox_earcut as earcut
from config import *
from ground_cover import COVER, NONE
from packing import Soup
from terrain import crown

UP = np.array([0.0, 1.0, 0.0])


class Steel(Soup):
    """Points are world x y z, M are unit vectors; shadowed = out of the rain."""

    def quads(s, P, N, uv, mat, shadowed):
        """Four corners each [n,4,3], counter-clockwise seen from the side of the normal N."""
        s.add(
            P.reshape(-1, 3),
            np.repeat(N, 4, 0),
            uv.reshape(-1, 2),
            (np.arange(len(P))[:, None, None] * 4 + [[0, 1, 2], [0, 2, 3]]).reshape(-1, 3),
            MATS[mat],
            cls=NONE,
            flags=COVER if shadowed else 0,
        )

    def strip(s, A, B, mat, face, shadowed=True):
        """Quads between two polylines of equal length; face = a direction the front side looks towards."""
        n = len(A)
        if n < 2:
            return
        L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(A, axis=0), axis=1))]
        w = np.linalg.norm(B - A, axis=1)
        P = np.stack([A[:-1], A[1:], B[1:], B[:-1]], 1)
        uv = np.stack(
            [np.c_[L[:-1], np.zeros(n - 1)], np.c_[L[1:], np.zeros(n - 1)], np.c_[L[1:], w[1:]], np.c_[L[:-1], w[:-1]]],
            1,
        )
        N = np.cross(P[:, 2] - P[:, 0], P[:, 3] - P[:, 1])
        flip = (N * np.broadcast_to(face, (n, 3))[:-1]).sum(1) < 0
        N[flip] *= -1
        N /= np.maximum(np.linalg.norm(N, axis=1), 1e-9)[:, None]
        P[flip], uv[flip] = P[flip][:, ::-1], uv[flip][:, ::-1]
        s.quads(P, N, uv, mat, shadowed)

    def bar(s, P, M, w, h, mat, shadowed=True, bottom=True):
        """Rectangular bar along points P (its top centre line): w wide along M, h deep."""
        a, b = P - M * w / 2, P + M * w / 2
        d = UP * h
        s.strip(a, b, mat, UP, shadowed)
        s.strip(a, a - d, mat, -M, shadowed)
        s.strip(b, b - d, mat, M, shadowed)
        if bottom:
            s.strip(a - d, b - d, mat, -UP, True)

    def beams(s, A, B, M, w, h, mat, shadowed=True):
        """Straight bars from points A to points B [n,3]: w wide along M, h deep across it. w = 0: a flat strip that is seen from both sides."""
        A, B = np.atleast_2d(A).astype(float), np.atleast_2d(B).astype(float)
        M = np.broadcast_to(M, A.shape)
        L = np.linalg.norm(B - A, axis=1)
        ok = L > 0.02
        if not ok.any():
            return
        A, B, M, L = A[ok], B[ok], M[ok], L[ok]
        N = np.cross((B - A) / L[:, None], M)
        N /= np.maximum(np.linalg.norm(N, axis=1), 1e-9)[:, None]
        a, b, o = M * w / 2, N * h / 2, np.zeros(len(L))
        for e, f, n, v in ((a, b, M, h), (b, -a, N, w), (-a, -b, -M, h), (-b, a, -N, w)):
            if v:
                t = np.full(len(L), v)
                s.quads(
                    np.stack([A + e + f, B + e + f, B + e - f, A + e - f], 1),
                    n,
                    np.stack([np.c_[o, o], np.c_[L, o], np.c_[L, t], np.c_[o, t]], 1),
                    mat,
                    shadowed,
                )

    def laced(s, A, B, M, w, h, mat, pitch=0.6, cross=False, shadowed=False):
        """Riveted member from A to B: two plates h apart, held together by flat lacing bars on both faces (w apart along M)."""
        d = B - A
        L = np.linalg.norm(d)
        d = d / L
        N = np.cross(d, M)
        off = N / np.linalg.norm(N) * (h / 2 - 0.05)
        s.beams([A - off, A + off], [B - off, B + off], M, w, 0.1, mat, shadowed)
        k = max(2, int(L / pitch))
        q = A + d * np.linspace(0.1, L - 0.1, k + 1)[:, None]
        z = np.where(np.arange(k + 1) % 2, 1.0, -1.0)[:, None] * off
        for f in (-w / 2, w / 2):
            for g in (1, -1)[: 1 + cross]:
                s.beams(q[:-1] + z[:-1] * g + M * f, q[1:] + z[1:] * g + M * f, M, 0.0, 0.08, mat, shadowed)

    def prism(s, q, O, A, B, C, mat, shadowed=True):
        """Polygon q [k,2] in the plane through O spanned by A and B, thickened by +-C. It may be concave."""
        q = np.asarray(q, float)
        k = len(q)
        P = O + q[:, :1] * A + q[:, 1:] * B
        e = np.roll(q, -1, 0) - q
        turn = np.sign((q[:, 0] * np.roll(q[:, 1], -1) - q[:, 1] * np.roll(q[:, 0], -1)).sum())
        t = earcut.triangulate_float64(q, np.array([k], np.uint32)).reshape(-1, 3).astype(int)
        for sg in (-1, 1):
            f = (np.cross(P[t[:, 1]] - P[t[:, 0]], P[t[:, 2]] - P[t[:, 0]]) @ C) * sg < 0
            s.add(
                P + C * sg,
                C * sg / np.linalg.norm(C),
                q,
                np.where(f[:, None], t[:, ::-1], t),
                MATS[mat],
                cls=NONE,
                flags=COVER if shadowed else 0,
            )
        for i in range(k):
            a, b = P[i], P[(i + 1) % k]
            s.strip(
                np.stack([a - C, a + C]), np.stack([b - C, b + C]), mat, (A * e[i, 1] - B * e[i, 0]) * turn, shadowed
            )

    def post(s, p, m, half, y0, y1, mat, shadowed=True):
        """Upright box around p: half extents along the unit vector m (x, z) and across it."""
        A, B = np.array([p[0], y0, p[2]]), np.array([p[0], y1, p[2]])
        s.beams(A, B, np.array([m[0], 0.0, m[1]]), 2 * half[0], 2 * half[1], mat, shadowed)


def line3(s, u, x, dy):
    """Points at arc lengths u of street s, x metres right of the centre, dy above the gutter line."""
    p, m = s.frame(u)
    q = p + m * (np.reshape(x, (-1, 1)) if np.ndim(x) else x)
    return np.c_[q[:, 0], s.level(u) - crown(s.half(u)) + dy, q[:, 1]]


def sides3(s, u):
    _, m = s.frame(u)
    return np.c_[m[:, 0], np.zeros(len(u)), m[:, 1]]


def rungs(s, a, b, step=12.0, tol=0.02):
    """Arc lengths from a to b where a sweep needs a cross-section."""
    u = np.unique(np.r_[a, s.S[(s.S > a + 0.5) & (s.S < b - 0.5)], b])
    q = line3(s, u, 0.0, 0.0)
    out = [0]
    i = 0
    while i < len(u) - 1:
        j = i + 1
        while j < len(u) - 1 and u[j + 1] - u[i] <= step:
            k = ((u[i + 1 : j + 1] - u[i]) / (u[j + 1] - u[i]))[:, None]
            if np.abs(q[i] + (q[j + 1] - q[i]) * k - q[i + 1 : j + 1]).max() > tol:
                break
            j += 1
        out.append(j)
        i = j
    return u[out]
