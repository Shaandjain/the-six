"""Skin weights as smooth functions of the rest position, so every garment, LOD and body part bends the same way without any painting."""

import numpy as np
from sdf import *
from skel import J, JOINTS


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class Skin:
    def __init__(s, B):
        s.B, s.k = B, B.H / 1.76

    def limb(s, P, pts, names, soft):
        """weights along a chain of joints: pts[i] -> pts[i+1] is bone names[i]; soft[i] = half width of the blend at joint i+1"""
        W = np.zeros((len(P), len(JOINTS)))
        rest = np.ones(len(P))
        for i in range(len(names) - 1, 0, -1):
            d = pts[i + 1] - pts[i]
            p = pts[i] - pts[i - 1]
            n = d / np.linalg.norm(d) + p / np.linalg.norm(p)
            n /= np.linalg.norm(n)
            w = ss(-soft[i - 1], soft[i - 1], (P - pts[i]) @ n)
            W[:, J[names[i]]] = rest * w
            rest = rest * (1 - w)
        W[:, J[names[0]]] = rest
        return W

    def arm(s, P, q):
        j, k, c = s.B.j, s.k, 'R' if q > 0 else 'L'
        m = np.array([q, 1, 1])
        return s.limb(
            P,
            [j['arm' + c], j['fore' + c], j['hand' + c], j['fing' + c], s.B.tip * m],
            ['arm' + c, 'fore' + c, 'hand' + c, 'fing' + c],
            [0.050 * k, 0.024 * k, 0.020 * k],
        )

    def leg(s, P, q):
        j, k, c = s.B.j, s.k, 'R' if q > 0 else 'L'
        m = np.array([q, 1, 1])
        return s.limb(
            P,
            [j['thigh' + c], j['shin' + c], j['foot' + c], j['toe' + c], s.B.toe_end * m],
            ['thigh' + c, 'shin' + c, 'foot' + c, 'toe' + c],
            [0.062 * k, 0.035 * k, 0.018 * k],
        )

    def spine(s, P):
        j, k = s.B.j, s.k
        W = np.zeros((len(P), len(JOINTS)))
        rest = np.ones(len(P))
        y = P[:, 1]
        f = -P[:, 2]
        head = ss(
            0.22,
            0.74,
            (y - j['neck'][1]) / (j['head'][1] - j['neck'][1])
            + np.maximum(f - 0.02 * k, 0) * 6 / k
            - np.maximum(-f - 0.05 * k, 0) * 2 / k,
        )
        for n, w in [
            ('head', head),
            ('neck', ss(-0.030 * k, 0.030 * k, y - j['neck'][1] - 0.02 * k + 0.35 * f)),
            ('chest', ss(-0.075 * k, 0.065 * k, y - j['chest'][1])),
            ('waist', ss(-0.065 * k, 0.065 * k, y - j['waist'][1])),
            ('spine', ss(-0.055 * k, 0.055 * k, y - j['spine'][1])),
        ]:
            W[:, J[n]] = rest * w
            rest = rest * (1 - w)
        W[:, J['hips']] = rest
        return W

    def __call__(s, P, legs='legs', arms=True, sleeve=None):
        """legs: 'legs' (trousers, skin), 'flap' (anything that hangs from the hips and is shared by both legs), None. sleeve: optional -1/0/1 per point: left sleeve, trunk, right sleeve. arms: 'clav' = lies on the shoulders but has no sleeves"""
        B, j, k = s.B, s.B.j, s.k
        P = np.asarray(P, float)
        W = s.spine(P)
        x, y, z = P.T
        th = j['thighR'][1]
        if arms:
            for q in (1, -1):
                c = 'R' if q > 0 else 'L'
                a, e, w = B.arm(q)
                d = (e - a) / np.linalg.norm(e - a)
                u = (P - a) @ d
                dist = np.minimum(
                    length(seg(P.astype(F32), a, e)[1]), length(seg(P.astype(F32), e, B.tip * [q, 1, 1])[1])
                )
                near = (
                    ss(0.150 * k, 0.070 * k, dist)
                    if sleeve is None
                    else np.where(sleeve == q, 1.0, 0.6 * ss(0.17 * k, 0.08 * k, length(P - a)) * (sleeve == 0))
                )  # the side of a wide top hangs close to the arm but does not go up with it
                A = ss(-0.055 * k, 0.080 * k, u) * near * (x * q > 0) * (arms != 'clav')
                C = (
                    0.75
                    * ss(0.02 * k, 0.13 * k, x * q)
                    * ss(j['chest'][1] - 0.01 * k, a[1] - 0.02 * k, y)
                    * (1 - A)
                    * (1 - W[:, J['head']] - W[:, J['neck']])
                )
                W *= (1 - A - C)[:, None]
                W += A[:, None] * s.arm(P, q)
                W[:, J['clav' + c]] += C
        if legs == 'legs':
            L = ss(
                th + 0.075 * k,
                th - 0.115 * k,
                y + np.where(z > 0, 0.025, -0.01) * k - 0.15 * np.maximum(np.abs(x) - 0.10 * k, 0),
            )
            R = (
                ss(-0.008, 0.008, x) * (y < B.y0) + ss(-0.04 * k, 0.04 * k, x) * (y >= B.y0)
                if hasattr(B, 'y0')
                else ss(-0.012, 0.012, x)
            )
            W = W * (1 - L)[:, None] + (L * R)[:, None] * s.leg(P, 1) + (L * (1 - R))[:, None] * s.leg(P, -1)
        elif legs == 'flap':
            L = ss(th + 0.055 * k, th - 0.20 * k, y)
            R = ss(-0.075 * k, 0.075 * k, x)
            Fr = ss(0.06 * k, -0.05 * k, z)
            W = W * (1 - L)[:, None]
            for n, w in (
                ('flapFR', R * Fr),
                ('flapFL', (1 - R) * Fr),
                ('flapBR', R * (1 - Fr)),
                ('flapBL', (1 - R) * (1 - Fr)),
            ):
                W[:, J[n]] += L * w
        return W


def top4(W):
    """four strongest joints and their weights as bytes that add up to 255"""
    i = np.argsort(-W, 1)[:, :4]
    w = np.take_along_axis(W, i, 1)
    w /= w.sum(1, keepdims=True)
    b = np.floor(w * 255).astype(int)
    b[:, 0] += 255 - b.sum(1)
    return i.astype(np.uint8), b.astype(np.uint8)
