"""Dogs: body, coat, skeleton and gaits. They use the same 28 joint slots as people: arms = front legs, legs = hind legs, flapBL = tail.
  python dog.py            writes mod/dog_D.npz and mod/doodle_D.npz (for lod.py and bake.py); anim.py asks for clips()
Size 1 is a Labrador, 0.57 m at the withers; the game scales from 0.5 to 1.1."""

import sys
import numpy as np
from sdf import *
from anim import RAD, Rx, Ry, Rz, bump, nrm, quat
from skel import J, JOINTS, PARENT

SP = np.array(
    [
        (0, 0.505, 0.24),
        (0, 0.515, 0.13),
        (0, 0.52, 0.01),
        (0, 0.505, -0.11),
        (0, 0.53, -0.215),
        (0, 0.675, -0.315),
        (0, 0.655, -0.50),
    ]
)  # hips spine waist chest neck head nose
FRONT = np.array([(0.066, 0.425, -0.185), (0.076, 0.315, -0.130), (0.074, 0.110, -0.150), (0.074, 0.030, -0.160)])
HIND = np.array([(0.060, 0.445, 0.215), (0.078, 0.295, 0.150), (0.072, 0.150, 0.280), (0.072, 0.030, 0.250)])
TAIL = np.array([(0, 0.515, 0.295), (0, 0.480, 0.385), (0, 0.425, 0.475), (0, 0.400, 0.550)])


class Dog:
    name, H = 'D', 0.57

    def __init__(s):
        j = {n: SP[i] for i, n in enumerate(('hips', 'spine', 'waist', 'chest', 'neck', 'head'))}
        j.update(
            clavR=(0.04, 0.50, -0.15),
            armR=FRONT[0],
            foreR=FRONT[1],
            handR=FRONT[2],
            fingR=FRONT[3],
            thighR=HIND[0],
            shinR=HIND[1],
            footR=HIND[2],
            toeR=HIND[3],
            flapBR=TAIL[0],
            flapFR=TAIL[0],
        )
        s.j = {}
        for k, v in j.items():
            s.j[k] = np.array(v, float)
            if k.endswith('R'):
                s.j[k[:-1] + 'L'] = s.j[k] * [-1, 1, 1]
        s.pos = np.array([s.j[n] for n in JOINTS])

    def weights(s, P):
        """nearest bones, each with its own reach"""
        W = np.zeros((len(P), len(JOINTS)))
        e = {
            'hips': (SP[0] + [0, 0, 0.05], SP[1], 0.115),
            'spine': (SP[1], SP[2], 0.12),
            'waist': (SP[2], SP[3], 0.125),
            'chest': (SP[3], SP[4], 0.13),
            'neck': (SP[4], SP[5], 0.080),
            'head': (SP[5], SP[6], 0.090),
            'flapBL': (TAIL[0] + [0, 0, 0.03], TAIL[3], 0.045),
        }
        for q, m in (('R', 1), ('L', -1)):
            for chain, names, r in (
                (FRONT, ('arm', 'fore', 'hand'), (0.058, 0.036, 0.032)),
                (HIND, ('thigh', 'shin', 'foot'), (0.074, 0.040, 0.032)),
            ):
                for i, n in enumerate(names):
                    e[n + q] = (chain[i] * [m, 1, 1], chain[i + 1] * [m, 1, 1], r[i])
        for n, (a, b, r) in e.items():
            d = length(seg(P.astype(F32), a, b)[1]) / r
            W[:, J[n]] = np.exp(-2.2 * d * d) * (
                1 if n[-1] not in 'LR' or n == 'flapBL' else P[:, 0] * (1 if n[-1] == 'R' else -1) > -0.004
            )
        for q in 'LR':
            t = np.clip((0.052 - P[:, 1]) / 0.03, 0, 1) * 0.8
            W[:, J['fing' + q]] = W[:, J['hand' + q]] * t
            W[:, J['hand' + q]] *= 1 - t
            W[:, J['toe' + q]] = W[:, J['foot' + q]] * t
            W[:, J['foot' + q]] *= 1 - t
        return W / np.maximum(W.sum(1, keepdims=True), 1e-9)


def coat(kind):
    """distance function of a dog; kind: 'dog' smooth coat with hanging ears, 'doodle' curls and a round head"""
    curl = kind == 'doodle'
    g = 0.010 if curl else 0.0
    paw = 0.016 if curl else 0.0
    rows = [
        (-0.272, 0.486, 0.022, 0.030),
        (-0.235, 0.475, 0.062, 0.085),
        (-0.17, 0.445, 0.092, 0.140),
        (-0.10, 0.425, 0.106, 0.160),
        (0, 0.440, 0.106, 0.138),
        (0.10, 0.465, 0.090, 0.104),
        (0.20, 0.472, 0.086, 0.092),
        (0.275, 0.472, 0.062, 0.074),
        (0.305, 0.475, 0.035, 0.045),
    ]
    f_ = curve([r[0] for r in rows], [r[1:] for r in rows])

    def f(P):
        P = P.astype(F32)
        A = P.copy()
        A[:, 0] = np.abs(A[:, 0])
        z = np.clip(P[:, 2], rows[0][0], rows[-1][0])
        y, w, h = f_(z).T
        u = np.hypot(P[:, 0] / w, (P[:, 1] - y) / h)
        d = (
            np.hypot(np.maximum((u - 1) * np.minimum(w, h), 0), P[:, 2] - z)
            + np.minimum((u - 1) * np.minimum(w, h), 0)
            - g * 1.3
        )
        d = smin(d, cap(P, (0, 0.490, -0.175), (0, 0.660, -0.310), 0.088 + g, 0.064 + g), 0.07)
        d = smin(d, cap(A, FRONT[0] + [-0.012, 0.035, 0.02], FRONT[1], 0.056, 0.038 + g), 0.05)
        d = smin(d, cap(A, FRONT[1], FRONT[2], 0.035 + g, 0.021 + paw), 0.02)
        d = smin(d, cap(A, FRONT[2], FRONT[3], 0.021 + paw, 0.022 + paw), 0.01)
        d = smin(
            d,
            np.maximum(
                ell(A, FRONT[3] + [0, -0.006, -0.016], (0.029 + g * 0.7, 0.026 + g * 0.5, 0.040 + g * 0.7)),
                0.001 - A[:, 1],
            ),
            0.012,
        )
        d = smin(d, cap(A, HIND[0] + [-0.006, 0, 0.005], HIND[1], 0.078, 0.050 + g), 0.05)
        d = smin(d, cap(A, HIND[1], HIND[2] + [0, 0.012, -0.004], 0.043 + g, 0.020 + paw), 0.025)
        d = smin(d, cap(A, HIND[2], HIND[3], 0.020 + paw, 0.020 + paw), 0.012)
        d = smin(
            d,
            np.maximum(
                ell(A, HIND[3] + [0, -0.008, -0.018], (0.027 + g * 0.7, 0.024 + g * 0.5, 0.040 + g * 0.7)),
                0.001 - A[:, 1],
            ),
            0.012,
        )
        for i in range(3):
            r = ((0.027, 0.023), (0.023, 0.017), (0.017, 0.007))[i]
            d = smin(d, cap(P, TAIL[i], TAIL[i + 1], r[0] + g * 1.6, r[1] + g * 1.6), 0.025 if not i else 0.01)
        sk = ell(P, (0, 0.705, -0.345), np.array([0.063, 0.058, 0.076]) + g * 1.6)
        mz = cap(P, (0, 0.682, -0.395), (0, 0.668, -0.470 if not curl else -0.450), 0.041 + g * 0.8, 0.029 + g * 1.4)
        jaw = cap(P, (0, 0.652, -0.36), (0, 0.644, -0.452), 0.026 + g, 0.018 + g)
        head = smin(smin(sk, mz, 0.035), jaw, 0.02)
        head = smax(head, -cap(A, (0.004, 0.657, -0.480), (0.034, 0.650, -0.415), 0.0030), 0.004) if not curl else head
        head = np.minimum(head, ell(P, (0, 0.676, -0.4965 if not curl else -0.4830), (0.0135, 0.0105, 0.0105)))
        q = (A - np.array([0.067 + g, 0.712, -0.322], F32)) @ rot(0.25, 0, 0.16).T.astype(F32)
        ear = np.maximum(ell(q, (0.004, -0.030, 0), (0.0100 + g * 0.8, 0.054 + g, 0.036 + g)), q[:, 1] - 0.022)
        head = smin(head, ear, 0.010)
        d = smin(d, head, 0.04)
        d = d - (0.007 * (vnoise(P * 26, 3) - 0.5) if curl else 0.0035 * (vnoise(P * [40, 24, 16], 5) - 0.5)) * np.clip(
            (P[:, 1] - 0.01) / 0.05, 0, 1
        )
        eye = length(A - np.array([0.031, 0.720, -0.402 - g * 0.4], F32)) - 0.0088
        return (
            np.minimum(d, eye)
            if not curl
            else np.minimum(smax(d, -(length(A - np.array([0.031, 0.720, -0.418], F32)) - 0.017), 0.006), eye)
        )

    return f


def curls(P):
    """a doodle's coat: small whorls a thumb wide with finer hair in them. Points -> height, brightness"""
    q = P + 0.011 * np.stack([vnoise(P * 48, k) - 0.5 for k in (11, 12, 13)], 1)
    lock = 0.5 + 0.5 * np.cos(vnoise(q * 37, 5) * 2 * np.pi * 2.3)
    hair = vnoise(q * 120, 7)
    tuft = vnoise(P * 22, 9)
    return 0.0040 * lock + 0.0016 * hair + 0.006 * (tuft - 0.5), 0.52 + 0.34 * lock + 0.22 * hair + 0.40 * (tuft - 0.4)


def body(kind):
    """mesh and detail function for build.Module: coat masks A = lighter hair on chest, belly, muzzle and paws, B = collar"""
    f = coat(kind)
    V, Q = mesh(f, (-0.16, -0.004, -0.53), (0.16, 0.82, 0.60), 0.0046)
    from garments import largest, chunks

    V, Q = chunks(V, Q, 0.01)
    curly = kind == 'doodle'
    V = smooth(V, Q, 8, 0.5, V[:, 2] < -0.29)
    nk = SP[4] + (SP[5] - SP[4]) * 0.50
    ax = nrm(SP[5] - SP[4])

    def D(P, n):
        A, y = np.abs(P[:, 0]), P[:, 1]
        dark = (length(np.c_[A, P[:, 1:]] - [0.031, 0.720, -0.402]) < 0.0125) | (
            length(P - [0, 0.676, -0.4830 if curly else -0.4965]) < 0.0145
        )
        ring = (np.abs((P - nk) @ ax) < 0.011) & (P[:, 2] < -0.18) & (y < 0.70) & (length(P - nk) < 0.13)
        bare = ~dark & ~ring
        pale = np.clip(
            np.clip(-n[:, 1] * 1.2 - 0.1, 0, 1) * np.clip((0.54 - y) / 0.08, 0, 1)
            + np.clip((-0.17 - P[:, 2]) / 0.05, 0, 1) * np.clip((0.56 - y) / 0.10, 0, 1) * np.clip(-n[:, 2] * 1.5, 0, 1)
            + np.clip((0.11 - y) / 0.06, 0, 1)
            + np.clip((-0.415 - P[:, 2]) / 0.03, 0, 1) * (y > 0.6),
            0,
            1,
        ) * (0.7 + 0.6 * vnoise(P * 30, 7))
        h, lum = curls(P) if curly else (0 * y, 1 + 0.45 * (fbm(P * [55, 40, 22], 3, 6) - 0.5))
        return dict(
            h=np.where(ring, 0.0035, h * bare * np.clip((y - 0.01) / 0.05, 0, 1)),
            A=np.clip(pale, 0, 1) * bare,
            B=1.0 * ring,
            lum=np.where(dark, 0.06, lum),
            rough=0 * y,
        )

    return V, Q, D


# ---------------------------------------------------------------- motion
class Pose:
    def __init__(s, D):
        s.D, s.r = D, D.pos
        s.G = [np.eye(3) for _ in JOINTS]
        s.P = D.pos.copy()

    def chain(s, n, R):
        i = J[n]
        p = PARENT[i]
        s.G[i] = R
        s.P[i] = s.P[p] + s.G[p] @ (s.r[i] - s.r[p])

    def trunk(s, off=(0, 0, 0), pitch=0.0, yaw=0.0, roll=0.0, bend=0.0, neck=(0, 0), head=(0, 0, 0), tail=(0, 0)):
        """pitch: + = front end up; bend: hips against chest around y; neck pitch/yaw, head pitch/yaw/roll are absolute; tail lift/swing"""
        E = lambda p, y, r=0.0: Ry(y * RAD) @ Rx(p * RAD) @ Rz(r * RAD)
        H = E(pitch, yaw - bend, roll)
        s.off = np.array(off, float)
        s.G[0] = H
        s.P[0] = s.r[0] + s.off
        for n, k in (('spine', -0.4), ('waist', 0.3), ('chest', 1.0)):
            s.chain(n, E(pitch, yaw + bend * k, roll))
        s.chain('neck', E(neck[0], neck[1]))
        s.chain('head', E(*head))
        [s.chain('clav' + q, s.G[J['chest']]) for q in 'LR']
        [s.chain(n, H @ E(*tail)) for n in ('flapBL', 'flapBR', 'flapFL', 'flapFR')]
        return s

    def leg(s, front, q, paw, ang, toe=0.0):
        """paw position on the ground plane, ang = lean of the lowest bone (+ = paw behind the joint above it)"""
        m = 1 if q == 'R' else -1
        a, b, c, d = [n + q for n in (('arm', 'fore', 'hand', 'fing') if front else ('thigh', 'shin', 'foot', 'toe'))]
        R = Rx(ang * RAD)
        u3 = s.r[J[d]] - s.r[J[c]]
        end = np.asarray(paw, float) - R @ u3
        s.chain(a, np.eye(3))
        A = s.P[J[a]]
        u, v = s.r[J[b]] - s.r[J[a]], s.r[J[c]] - s.r[J[b]]
        l1, l2 = np.linalg.norm(u), np.linalg.norm(v)
        D = end - A
        L = np.clip(np.linalg.norm(D), abs(l1 - l2) + 1e-3, (l1 + l2) * 0.999)
        D = nrm(D)
        x = (l1 * l1 - l2 * l2 + L * L) / (2 * L)
        h = np.sqrt(max(l1 * l1 - x * x, 0))
        pole = np.array([0, 0, 1.0 if front else -1.0])
        p = nrm(pole - D * (D @ pole))
        M = A + D * x + p * h
        E = A + D * L

        def turn(v0, v1):
            v0, v1 = nrm(v0), nrm(v1)
            w = np.cross(v0, v1)
            c_ = v0 @ v1
            K = np.array([[0, -w[2], w[1]], [w[2], 0, -w[0]], [-w[1], w[0], 0]])
            return np.eye(3) + K + K @ K / (1 + c_)

        s.G[J[a]] = turn(u, M - A)
        s.chain(b, turn(v, E - M))
        s.chain(c, R)
        s.chain(d, Rx(toe * RAD))
        return s

    def out(s):
        return np.array(
            [quat(s.G[i] if PARENT[i] < 0 else s.G[PARENT[i]].T @ s.G[i]) for i in range(len(JOINTS))]
        ), s.P[0] - s.r[0]


def gait(D, n, stride, duty, phase, lift, bob, pitch=0.0, wag=8, head=(6, 0)):
    """paws pushed back by the ground during stance; phase = start of stance for LH, LF, RH, RF"""
    out = []
    for i in range(n):
        t = i / n
        w2 = 2 * np.pi * t
        r = Pose(D).trunk(
            (0.006 * np.sin(w2), bob * np.cos(2 * w2 + 0.6) - 0.012, 0),
            pitch + 1.2 * np.sin(2 * w2),
            0,
            2 * np.sin(w2),
            4 * np.sin(w2 + 0.5),
            (6 + 3 * np.cos(2 * w2), 0),
            (head[0] + 2 * np.cos(2 * w2 + 0.5), 0, 0),
            (24 + 4 * np.sin(2 * w2), wag * np.sin(w2)),
        )
        for (front, q), ph in zip(((0, 'L'), (1, 'L'), (0, 'R'), (1, 'R')), phase):
            u = (t - ph) % 1
            rest = (FRONT if front else HIND)[3] * [1 if q == 'R' else -1, 1, 1]
            z0 = rest[2] + (0.02 if front else -0.01)
            reach = stride * duty / 2
            if u < duty:
                z = z0 - reach + stride * u
                y = rest[1]
                k = u / duty
                ang = -14 + 34 * k if front else -6 + 40 * k
                y += 0.018 * bump(k, 0.78, 1)
                toe = -25 * bump(k, 0.75, 1)
            else:
                k = (u - duty) / (1 - duty)
                z = z0 + reach - 2 * reach * bump(k, -0.05, 1.0)
                y = rest[1] + 0.018 * (1 - k) ** 3 + lift * np.sin(np.pi * k**0.8) ** 1.2
                ang = (
                    20 + 75 * np.sin(np.pi * min(1, k * 1.15)) - 34 * k
                    if front
                    else 34 + 26 * np.sin(np.pi * k) - 40 * k
                )
                toe = -25 * (1 - k)
            r.leg(front, q, (rest[0] * 0.92, y, z), ang, toe)
        out.append(r.out())
    return out, stride


def clips():
    """name -> (frames, seconds, loop, stride)"""
    D = Dog()
    osc = lambda t, *a: sum(A * np.sin(2 * np.pi * (n * t + p)) for A, n, p in a)

    def still(n, fn):
        return [fn(i / n).out() for i in range(n)]

    def four(r, df=(0, 0), dh=(0, 0), af=(0, 0), ah=(0, 0)):
        for k, (q, m) in enumerate((('R', 1), ('L', -1))):
            r.leg(1, q, FRONT[3] * [m, 1, 1] + [0, 0, df[k]], af[k])
            r.leg(0, q, HIND[3] * [m, 1, 1] + [0, 0, dh[k]], ah[k])
        return r

    stand = lambda t: four(
        Pose(D).trunk(
            (osc(t, (0.006, 1, 0)), -0.004 + osc(t, (0.002, 4, 0)), 0),
            osc(t, (0.5, 4, 0)),
            0,
            osc(t, (1.5, 1, 0)),
            osc(t, (4, 1, 0.2)),
            (osc(t, (4, 2, 0.1)), osc(t, (16, 1, 0.1), (6, 3, 0))),
            (4 + osc(t, (5, 2, 0.3)), osc(t, (30, 1, 0.1), (12, 3, 0)), osc(t, (6, 1, 0.4))),
            (34, osc(t, (24, 12, 0))),
        ),
        (0.01, -0.02),
        (-0.03, 0.02),
    )

    def sit(t):
        r = Pose(D).trunk(
            (0, -0.245, 0.035),
            38,
            0,
            0,
            osc(t, (3, 1, 0)),
            (14, osc(t, (10, 1, 0))),
            (6 + osc(t, (4, 2, 0)), osc(t, (28, 1, 0.1), (10, 3, 0.2)), osc(t, (7, 1, 0.4))),
            (-62, osc(t, (16, 8, 0))),
        )
        [r.leg(1, q, FRONT[3] * [m, 1, 1] + [0, 0, 0.06], 0) for q, m in (('R', 1), ('L', -1))]
        [r.leg(0, q, HIND[3] * [m * 1.35, 1, 1] + [0, 0.004, -0.055], 72, -72) for q, m in (('R', 1), ('L', -1))]
        return r

    sniff = lambda t: four(
        Pose(D).trunk(
            (0, -0.030, -0.01),
            -9,
            0,
            0,
            osc(t, (5, 1, 0)),
            (-66 + osc(t, (3, 3, 0)), osc(t, (16, 1, 0))),
            (-52 + osc(t, (5, 5, 0)), osc(t, (22, 1, 0.05), (6, 4, 0)), 0),
            (30, osc(t, (18, 9, 0))),
        ),
        (-0.03, 0.03),
        (0.02, -0.02),
    )
    w, sw = gait(D, 28, 0.86, 0.62, (0.0, 0.22, 0.5, 0.72), 0.045, 0.005)
    tr, st_ = gait(D, 20, 1.12, 0.46, (0.0, 0.5, 0.5, 0.0), 0.07, 0.014, 1.0, 6, (10, 0))
    return dict(
        dog_walk=(w, 0.72, 1, sw),
        dog_trot=(tr, 0.46, 1, st_),
        dog_stand=(still(60, stand), 7.0, 1, 0.0),
        dog_sit=(still(48, sit), 7.0, 1, 0.0),
        dog_sniff=(still(48, sniff), 5.0, 1, 0.0),
    )


if __name__ == '__main__':
    from build import Module

    for kind in sys.argv[1:] or ('dog', 'doodle'):
        V, Q, D = body(kind)
        M = Module(kind + '_D', Dog(), 512 if kind == 'doodle' else 256)
        M.add('coat', V, Q, 'dog', (1900, 430, 120), sub=1, D=D)
        M.save()
        print(kind, len(V), 'verts')
