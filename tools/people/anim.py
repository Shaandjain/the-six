"""Motion clips made from gait data and inverse kinematics, no capture data. A clip = local joint rotations plus a hip offset per frame.
Walking: the stance foot is planted through heel, flat and forefoot rockers, the hip height follows from published knee angles, both legs are solved by IK, so feet do not slide.
  python anim.py            writes .cache/stage/people/clips.npz and prints the foot-slide check"""

import numpy as np
from skel import BODIES, J, JOINTS, PARENT

RAD = np.pi / 180


def nrm(v):
    v = np.asarray(v, float)
    return v / max(np.linalg.norm(v), 1e-12)


def Rx(a):
    c, s = np.cos(a), np.sin(a)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


def Ry(a):
    c, s = np.cos(a), np.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


def Rz(a):
    c, s = np.cos(a), np.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


def quat(R):
    w = np.sqrt(max(0, 1 + R[0, 0] + R[1, 1] + R[2, 2])) / 2
    if w > 0.1:
        q = np.array([(R[2, 1] - R[1, 2]) / (4 * w), (R[0, 2] - R[2, 0]) / (4 * w), (R[1, 0] - R[0, 1]) / (4 * w), w])
    else:
        i = int(np.argmax(np.diag(R)))
        j, k = (i + 1) % 3, (i + 2) % 3
        t = np.sqrt(max(0, 1 + R[i, i] - R[j, j] - R[k, k])) * 2
        q = np.zeros(4)
        q[i] = t / 4
        q[j] = (R[j, i] + R[i, j]) / t
        q[k] = (R[k, i] + R[i, k]) / t
        q[3] = (R[k, j] - R[j, k]) / t
    return q / np.linalg.norm(q) * (1 if q[3] >= 0 else -1)


def basis(d, n):
    y = nrm(d)
    x = nrm(np.asarray(n, float) - y * (y @ np.asarray(n, float)))
    return np.stack([x, y, np.cross(x, y)], 1)


def cyc(keys, vals):
    """periodic smooth curve through keys in 0..1"""
    from scipy.interpolate import CubicSpline

    k = np.r_[keys, keys[0] + 1]
    return CubicSpline(k, np.r_[vals, vals[0]], bc_type='periodic')


def bump(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class Rig:
    """One pose. Angles in degrees; +pitch = forward bend, +yaw = turn left, +roll = lean to the figure's right. Forward is -z."""

    def __init__(s, B):
        s.B, s.r = B, B.pos
        s.k = B.H / 1.76
        s.G = [np.eye(3)] * len(JOINTS)
        s.P = B.pos.copy()
        s.off = np.zeros(3)
        s.done = {}

    def rel(s, n, p):
        return s.r[J[n]] - s.r[J[p]]

    def body(s, off=(0, 0, 0), hips=(0, 0, 0), spine=(0, 0, 0), chest=(0, 0, 0), neck=(0, 0, 0), head=(0, 0, 0)):
        """global orientation of hips; spine/chest are added on the way up; neck and head are global gazes"""
        E = lambda a: Ry(a[1] * RAD) @ Rx(-a[0] * RAD) @ Rz(-a[2] * RAD)
        s.off = np.array(off, float) * s.k
        H = E(hips)
        s.set('hips', H, s.r[0] + s.off)
        a = np.array(spine, float)
        b = np.array(chest, float)
        S = H @ E(a * 0.5)
        s.chain('spine', S)
        W = S @ E(a * 0.5 + b * 0.35)
        s.chain('waist', W)
        C = W @ E(b * 0.65)
        s.chain('chest', C)
        h = E(head)
        n = E(neck)
        s.chain('neck', n)
        s.chain('head', h)
        for q in 'LR':
            s.chain('clav' + q, C)
            s.shrug(q)
        return s

    def set(s, n, R, p):
        s.G[J[n]] = R
        s.P[J[n]] = p

    def chain(s, n, R):
        p = JOINTS[PARENT[J[n]]]
        s.set(n, R, s.P[J[p]] + s.G[J[p]] @ s.rel(n, p))

    def shrug(s, q, up=0.0, fwd=0.0):
        m = 1 if q == 'R' else -1
        s.set('clav' + q, s.G[J['chest']] @ Rz(m * up * RAD) @ Ry(m * fwd * RAD), s.P[J['clav' + q]])

    def two(s, a, b, c, tgt, pole):
        """two-bone IK: joints a, b so that c reaches tgt, the middle joint bends toward pole"""
        A = s.P[J[a]] = s.P[J[JOINTS[PARENT[J[a]]]]] + s.G[J[JOINTS[PARENT[J[a]]]]] @ s.rel(a, JOINTS[PARENT[J[a]]])
        u, v = s.rel(b, a), s.rel(c, b)
        l1, l2 = np.linalg.norm(u), np.linalg.norm(v)
        d = np.asarray(tgt, float) - A
        L = np.clip(np.linalg.norm(d), abs(l1 - l2) + 1e-3, (l1 + l2) * 0.9995)
        d = nrm(d)
        x = (l1 * l1 - l2 * l2 + L * L) / (2 * L)
        h = np.sqrt(max(l1 * l1 - x * x, 0))
        p = nrm(np.asarray(pole, float) - d * (d @ np.asarray(pole, float)))
        M = A + d * x + p * h
        E = A + d * L
        s.aim(a, b, c, M, E, np.cross(d, p))
        return E

    def aim(s, a, b, c, M, E, n):
        """rotations that carry the rest limb a-b-c onto A-M-E with bending axis n"""
        A = s.P[J[a]]
        u, v = s.rel(b, a), s.rel(c, b)
        ref = np.array([1.0, 0, 0]) if 'thigh' in a else nrm(np.cross(np.array([0, 0, -1.0]), nrm(u + v)))
        R1 = basis(M - A, n) @ basis(u, ref).T
        R2 = basis(E - M, n) @ basis(v, ref).T
        s.set(a, R1, A)
        s.set(b, R2, A + R1 @ u)
        s.P[J[c]] = s.P[J[b]] + R2 @ v

    def leg(s, q, ankle, pitch=0.0, yaw=0.0, toe=0.0, pole=None, roll=0.0):
        """foot pitch: + = toes up; yaw: + = toes out"""
        m = 1 if q == 'R' else -1
        F = Ry(-m * yaw * RAD) @ Rx(pitch * RAD) @ Rz(m * roll * RAD)
        s.two(
            'thigh' + q,
            'shin' + q,
            'foot' + q,
            ankle,
            pole if pole is not None else Ry(-m * yaw * 0.8 * RAD) @ np.array([0, 0.0, -1.0]),
        )
        s.G[J['foot' + q]] = F
        s.set('toe' + q, F @ Rx(toe * RAD), s.P[J['foot' + q]] + F @ s.rel('toe' + q, 'foot' + q))
        return s

    def arm(s, q, flex=0.0, abd=9.0, elbow=15.0, twist=0.0, hand=0.0, curl=0.0, out=0.0):
        """FK in the frame of the relaxed shoulder: flex forward, abd sideways, elbow bend, twist = forearm swings inward (+)"""
        m = 1 if q == 'R' else -1
        C = s.G[J['clav' + q]]
        a, f, h = 'arm' + q, 'fore' + q, 'hand' + q
        s.P[J[a]] = s.P[J['clav' + q]] + C @ s.rel(a, 'clav' + q)
        ab, fl = abd * RAD, flex * RAD
        u = np.array([m * np.sin(ab), -np.cos(ab) * np.cos(fl), -np.cos(ab) * np.sin(fl)])
        fwd = np.array([-m * np.sin(twist * RAD), 0, -np.cos(twist * RAD)])
        w = nrm(fwd - u * (u @ fwd))
        v = u * np.cos(elbow * RAD) + w * np.sin(elbow * RAD)
        A = s.P[J[a]]
        l1, l2 = np.linalg.norm(s.rel(f, a)), np.linalg.norm(s.rel(h, f))
        u, v, w = C @ u, C @ v, C @ w
        s.aim(a, f, h, A + u * l1, A + u * l1 + v * l2, np.cross(w, u))
        return s.wrist(q, hand, curl, out)

    def wrist(s, q, hand=0.0, curl=0.0, out=0.0):
        m = 1 if q == 'R' else -1
        h, f = 'hand' + q, 'fore' + q
        R = s.G[J[f]]
        ax = nrm(s.rel('fing' + q, h))
        th = np.array([0, 0, -1.0])
        th = nrm(th - ax * (ax @ th))
        H = R @ rotv(th, -m * hand * RAD) @ rotv(ax, m * out * RAD)
        s.set(h, H, s.P[J[f]] + R @ s.rel(h, f))
        s.set('fing' + q, H @ rotv(th, m * curl * RAD), s.P[J[h]] + H @ s.rel('fing' + q, h))
        return s

    def reach(s, q, tgt, pole, fingers=None, palm=None, curl=20.0):
        """arm IK to a wrist position; hand from finger direction and palm normal"""
        s.two('arm' + q, 'fore' + q, 'hand' + q, tgt, pole)
        m = 1 if q == 'R' else -1
        h = 'hand' + q
        if fingers is None:
            return s.wrist(q, 0, curl)
        y = nrm(s.rel('fing' + q, h))
        n = np.array([-m, 0, 0.0])
        H = basis(fingers, palm) @ basis(y, n).T
        s.set(h, H, s.P[J[h]])
        th = nrm(np.cross(y, n))
        s.set('fing' + q, H @ rotv(th, curl * RAD), s.P[J[h]] + H @ s.rel('fing' + q, h))
        return s

    def flaps(s, f=None):
        """coat tails and skirts: pushed by the thighs, otherwise hanging straight"""
        for q in 'LR':
            d = s.P[J['shin' + q]] - s.P[J['thigh' + q]]
            p = np.arctan2(-d[2], -d[1]) / RAD
            for n, a in (('flapF' + q, max(p * 0.92, -4 + p * 0.25)), ('flapB' + q, min(p * 0.92, 3 + p * 0.25))):
                R = Rx(a * RAD) if f is None else f
                s.set(n, R, s.P[0] + s.G[0] @ s.rel(n, 'hips'))
        return s

    def out(s):
        s.flaps() if 'flaps' not in s.done else None
        Q = np.zeros((len(JOINTS), 4))
        for i in range(len(JOINTS)):
            p = PARENT[i]
            Q[i] = quat(s.G[i] if p < 0 else s.G[p].T @ s.G[i])
        return Q, (s.P[0] - s.r[0]) / s.k


def rotv(ax, a):
    x, y, z = nrm(ax)
    c, s, t = np.cos(a), np.sin(a), 1 - np.cos(a)
    return np.array(
        [
            [t * x * x + c, t * x * y - s * z, t * x * z + s * y],
            [t * x * y + s * z, t * y * y + c, t * y * z - s * x],
            [t * x * z - s * y, t * y * z + s * x, t * z * z + c],
        ]
    )


class Foot:
    """rollover of a shod foot: ankle position for a contact point and pitch"""

    def __init__(s, B):
        a, b = B.j['footR'], B.j['toeR']
        s.h = a[1]
        s.k = B.H / 1.76
        s.heel = np.array([0, -a[1], 0.040 * s.k])
        s.ball = np.array([0, -a[1] + 0.006, b[2] - a[2] - 0.008])
        s.toe = np.array([0, b[1] - a[1], b[2] - a[2]])
        s.tip = np.array([0, 0.012 - b[1], B.toe_end[2] - b[2] + 0.022 * s.k])

    def on(s, pivot, at, pitch):
        return np.array([0, 0, at]) - Rx(pitch * RAD) @ pivot

    def push(s, at, pitch, bend=34):
        """heel off the ground: first over the ball of the foot, then over the tip of the toes. at = ball position; returns ankle and toe angle"""
        a = s.on(s.ball, at, max(pitch, -bend))
        a[1] += 0.006
        if pitch >= -bend:
            return a, -pitch
        m = a + Rx(-bend * RAD) @ s.toe + s.tip
        return m - Rx((pitch + bend) * RAD) @ s.tip - Rx(pitch * RAD) @ s.toe, bend


# published sagittal angles over a gait cycle: knee flexion and thigh to the vertical
KNEE = cyc([0, 0.06, 0.14, 0.28, 0.40, 0.50, 0.60, 0.72, 0.84, 0.94], [5, 11, 17, 9, 5, 12, 36, 62, 34, 6])
THIGH = cyc(
    [0, 0.10, 0.20, 0.30, 0.40, 0.50, 0.55, 0.62, 0.70, 0.80, 0.88, 0.95],
    [24, 20, 11, 0, -10, -17, -17, -8, 8, 22, 27, 26],
)


def walk(
    B,
    n=32,
    stride=1.42,
    duty=0.62,
    strike=20,
    lift=60,
    step=0.075,
    bob=1.0,
    sway=1.0,
    armf=20,
    armb=22,
    elbow=(18, 34),
    lean=1.5,
    hipyaw=5.0,
    drop=4.0,
    stoop=0.0,
    toeout=7.0,
    clear=1.0,
    abd=9.0,
    headp=3.0,
    slouch=0.0,
):
    """one cycle, right heel strike at phase 0. stride in body units of a 1.76 m figure"""
    k = B.H / 1.76
    F = Foot(B)
    S = stride * k
    hz = -0.012 * k
    W = step * k
    amp = stride / 1.42
    z0 = -0.455 * (S / 2 - 0.06 * k)
    fl, off = 0.085, duty - 0.26
    l1, l2 = np.linalg.norm(B.j['shinR'] - B.j['thighR']), np.linalg.norm(B.j['footR'] - B.j['shinR'])
    hh = B.j['thighR'][1]
    fine = np.arange(128) / 128

    def stance(p):
        """ankle z, y relative to the point under the hip, foot pitch, toe angle; the ground runs back by one stride per cycle"""
        g = z0 + p * S
        if p < fl:
            pit = strike * (1 - bump(p, 0, fl))
            a = F.on(F.heel, g, pit)
            return np.array([a[2], a[1], pit, 0.0])
        if p < off:
            return np.array([g - F.heel[2], F.h, 0.0, 0.0])
        t = (p - off) / (duty - off)
        pit = -lift * t**1.9
        a, toe = F.push(g - F.heel[2] + F.ball[2], pit)
        return np.array([a[2], a[1], pit, toe])

    Y = np.zeros(128)
    for i, p in enumerate(fine):  # hip height that gives each stance leg its published knee angle
        w = y = 0.0
        for q in (p, (p + 0.5) % 1):
            if q < duty:
                z, ay, *_ = stance(q)
                kn = float(KNEE(q * 0.62 / duty)) * RAD
                L2 = l1 * l1 + l2 * l2 + 2 * l1 * l2 * np.cos(kn)
                g = min(bump(q, 0, 0.12), 1 - bump(q, duty - 0.14, duty)) + 1e-3
                w += g
                y += g * (ay + np.sqrt(L2 - (z - hz) ** 2 - 0.012**2))
        Y[i] = y / w
    c = np.fft.rfft(Y)
    c[5:] = 0
    c[1] = c[3] = 0
    c[2:] *= 0.5 + 0.5 * bob
    Y = np.fft.irfft(c, 128)
    far = lambda q: (lambda f: f[1] + np.sqrt((l1 + l2) ** 2 * 0.9968 - (f[0] - hz) ** 2 - 0.012**2))(stance(q))
    Y -= max(0, max(Y[i] - min(far(q) for q in (p, (p + 0.5) % 1) if q < duty) for i, p in enumerate(fine)))
    hip = lambda p: np.interp(p % 1, np.r_[fine, 1], np.r_[Y, Y[0]])

    def free(p):
        """swing leg from the joint angles, foot pitch recovers from push-off to heel strike"""
        q = 0.62 + (p - duty) / (1 - duty) * 0.38
        th = float(THIGH(q)) * RAD * amp
        kn = float(KNEE(q)) * RAD * (0.75 + 0.25 * amp) * 1.08
        t = (p - duty) / (1 - duty)
        return np.array(
            [
                hz - l1 * np.sin(th) - l2 * np.sin(th - kn),
                hip(p) - l1 * np.cos(th) - l2 * np.cos(th - kn),
                -lift
                + (lift + strike) * (0.90 * bump(t, -0.12, 0.66) + 0.10 * bump(t, 0.55, 1))
                - (lift + strike) * 0.90 * bump(0, -0.12, 0.66) * (1 - t),
                0.0,
            ]
        )

    e = 1e-3
    d0, d1 = stance(duty - 1e-6) - free(duty), stance(0.0) - free(1 - 1e-6)
    v0 = ((stance(duty - 1e-6) - stance(duty - e)) - (free(duty + e) - free(duty))) / e * (1 - duty)
    v1 = ((stance(e) - stance(0.0)) - (free(1 - 1e-6) - free(1 - e))) / e * (1 - duty)

    def foot(p):
        if p < duty:
            return stance(p)
        t = (p - duty) / (1 - duty)
        u, w = min(t / 0.65, 1), max((t - 0.35) / 0.65, 0)
        f = free(p)
        f[:2] += (
            d0 * (1 + 2 * u) * (1 - u) ** 2
            + d1 * w * w * (3 - 2 * w)
            + v0 * 0.65 * u * (1 - u) ** 2
            + v1 * 0.65 * w * w * (w - 1)
        )[:2]
        f[3] = stance(duty - 1e-6)[3] * (1 - bump(t, 0, 0.4))
        R = Rx(f[2] * RAD)
        low = min((R @ F.heel)[1], (R @ F.ball)[1], (R @ (F.toe + Rx(f[3] * RAD) @ F.tip))[1]) + f[1]
        f[1] += max(0, 0.016 * k * clear * np.sin(np.pi * t) ** 0.7 - low)
        return f

    out = []
    for p in np.arange(n) / n:
        r = Rig(B)
        side = sway * 0.020 * np.sin(2 * np.pi * (p - 0.03))
        yaw = hipyaw * np.cos(2 * np.pi * (p - 0.02))
        roll = -drop * np.sin(2 * np.pi * (p - 0.04))
        cy = -1.25 * hipyaw * np.cos(2 * np.pi * (p - 0.06))
        r.body(
            (side, (hip(p) - hh) / k, 0),
            (lean * 0.6 + 2, yaw, roll),
            (lean * 0.4 + stoop * 0.5, -yaw * 0.55 + cy * 0.4, -roll * 0.9),
            (stoop * 0.6 + slouch, -yaw * 0.45 + cy * 0.6, -roll * 0.25),
            (lean + stoop * 0.7 + slouch * 1.2 + headp * 0.5 + 0.8 * np.cos(4 * np.pi * p), cy * 0.25, 0),
            (headp + 0.9 * np.cos(4 * np.pi * (p - 0.05)), cy * 0.10, 0),
        )
        for q, o in (('R', 0.0), ('L', 0.5)):
            z, y, pit, toe = foot((p + o) % 1)
            r.leg(q, ((1 if q == 'R' else -1) * W, y, z), pit, toeout, toe)
        for q, o in (('R', 0.5), ('L', 0.0)):
            a = np.cos(2 * np.pi * (p + o - 0.03))
            r.shrug(q, 0, 2.5 * a)
            r.arm(
                q,
                (armf + armb) / 2 * a + (armf - armb) / 2,
                abd,
                elbow[0] + (elbow[1] - elbow[0]) * (0.5 + 0.5 * np.cos(2 * np.pi * (p + o - 0.08))),
                12 + 10 * max(a, 0),
                4 + 4 * a,
                6,
            )
        out.append(r.out())
    return out, S


def jog(B, n=24, stride=2.05, duty=0.36, lean=8, elb=92):
    k = B.H / 1.76
    F = Foot(B)
    S = stride * k
    hh = B.j['thighR'][1]
    out = []

    def foot(p):
        z0 = -0.44 * duty * S - 0.03 * k
        if p < duty:
            g = z0 + p * S
            off = duty * 0.42
            fz = g - F.heel[2] + F.ball[2]
            if p < off:
                return fz - F.ball[2], F.h + 0.002, 4 * (1 - p / off), 0.0
            t = (p - off) / (duty - off)
            pit = -52 * t**1.4
            a, toe = F.push(fz, pit)
            return a[2], a[1], pit, toe
        t = (p - duty) / (1 - duty)
        a0, a1 = foot(duty - 1e-6), foot(0.0)
        z = a0[0] + (a1[0] - a0[0]) * bump(t, -0.10, 0.92) + 0.07 * k * np.sin(np.pi * t) * (1 - t)
        y = (
            a0[1]
            + (a1[1] - a0[1]) * bump(t, 0, 1)
            + k
            * (0.27 * np.exp(-(((t - 0.30) / 0.23) ** 2)) + 0.10 * np.exp(-(((t - 0.66) / 0.17) ** 2)))
            * bump(t, 0, 0.12)
            * (1 - bump(t, 0.80, 1))
        )
        return z, y, a0[2] + (10 - a0[2]) * bump(t, 0.15, 0.75) - 6 * bump(t, 0.8, 1), a0[3] * (1 - bump(t, 0, 0.3))

    for p in np.arange(n) / n:
        r = Rig(B)
        y = -0.060 + 0.036 * -np.cos(4 * np.pi * (p - duty * 0.45))
        yaw = 7 * np.cos(2 * np.pi * (p - 0.02))
        cy = -11 * np.cos(2 * np.pi * (p - 0.04))
        roll = -4 * np.sin(2 * np.pi * (p + 0.06))
        r.body(
            (0.012 * np.sin(2 * np.pi * (p - 0.02)), y, 0),
            (lean, yaw, roll),
            (lean * 0.3, -yaw * 0.5 + cy * 0.4, -roll * 0.8),
            (0, -yaw * 0.5 + cy * 0.6, -roll * 0.2),
            (lean * 0.8, cy * 0.2, 0),
            (3, 0, 0),
        )
        for q, o in (('R', 0.0), ('L', 0.5)):
            m = 1 if q == 'R' else -1
            z, fy, pit, toe = foot((p + o) % 1)
            r.leg(q, (m * 0.055 * k, fy, z - 0.02 * k), pit, 5, toe)
        for q, o in (('R', 0.5), ('L', 0.0)):
            a = np.cos(2 * np.pi * (p + o - 0.02))
            r.arm(q, -8 + 34 * a, 14, elb + 10 * a, 24, 0, 55)
        out.append(r.out())
    return out, S


# ---------------------------------------------------------------- standing and everything else: poses blended over time
def stand(B, r=None, off=(0, 0, 0), w=0.0, feet=((0.10, 0, 0), (0.10, 0, 0)), toes=(12, 12), **k):
    """feet planted; w -1..1 shifts the weight to the left or right leg"""
    r = r or Rig(B)
    s = B.H / 1.76
    h = B.j['footR'][1]
    o = np.array(off, float) + [w * 0.045, -0.002 - 0.005 * abs(w), 0]
    k.setdefault('hips', (3, 0, -5 * w))
    k.setdefault('spine', (0, 0, 4.5 * w))
    k.setdefault('chest', (1, 0, 1.5 * w))
    k.setdefault('neck', (6, 0, 0))
    k.setdefault('head', (3, 0, 0))
    r.body(o, **k)
    for q, f, t in (('R', feet[0], toes[0]), ('L', feet[1], toes[1])):
        m = 1 if q == 'R' else -1
        r.leg(q, (m * f[0] * s, h + f[1] * s, f[2] * s + 0.012 * s), 0, t)
    return r


def osc(t, *a):
    return sum(A * np.sin(2 * np.pi * (n * t + p)) for A, n, p in a)


def loop(B, n, fn):
    return [fn(i / n).out() for i in range(n)], 0.0


def idle(B):
    def f(t):
        w = 0.8 * np.tanh(3 * np.sin(2 * np.pi * t))
        r = stand(
            B,
            off=(0, osc(t, (0.0015, 4, 0)), 0),
            w=w,
            feet=((0.105, 0, 0.01), (0.10, 0, -0.035)),
            chest=(1 + osc(t, (0.7, 4, 0)), osc(t, (2, 1, 0.3)), 1.5 * w),
            neck=(6, osc(t, (5, 1, 0.1), (3, 2, 0.4)), 0),
            head=(3 + osc(t, (2, 2, 0.2)), osc(t, (12, 1, 0.1), (7, 2, 0.45), (3, 3, 0.2)), 0),
        )
        [
            r.arm(q, 1 + osc(t, (1.5, 2, i * 0.3)), 9, 14 + osc(t, (2, 1, i * 0.5)), 16, 4, 10)
            for i, q in enumerate('RL')
        ]
        return r

    return loop(B, 72, f)


def wait(B):
    """hands in the pockets, looking up and down the street"""

    def f(t):
        w = -0.8 * np.tanh(3 * np.sin(2 * np.pi * (t + 0.15)))
        lk = 34 * np.tanh(2.6 * np.sin(2 * np.pi * (t + 0.02))) + osc(t, (6, 3, 0.3))
        r = stand(
            B,
            w=w,
            feet=((0.10, 0, -0.02), (0.11, 0, 0.02)),
            chest=(2 + osc(t, (0.7, 4, 0)), lk * 0.10, 1.5 * w),
            neck=(7, lk * 0.45, 0),
            head=(4, lk, 0),
        )
        s = B.H / 1.76
        for q in 'RL':
            m = 1 if q == 'R' else -1
            r.shrug(q, 3, 0)
            r.reach(
                q,
                r.P[0] + r.G[0] @ (np.array([m * 0.185, 0.035, -0.055]) * s),
                (m * 0.7, 0, 1.0),
                r.G[0] @ np.array([-m * 0.25, -1, -0.35]),
                r.G[0] @ np.array([-m, 0, 0.2]),
                12,
            )
        return r

    return loop(B, 72, f)


def phone(B):
    """reading a phone held in the right hand"""

    def f(t):
        w = 0.7 * np.tanh(3 * np.sin(2 * np.pi * (t + 0.3)))
        s = B.H / 1.76
        r = stand(
            B,
            w=w,
            hips=(2, 0, -5 * w),
            chest=(5 + osc(t, (0.6, 4, 0)), 0, 1.5 * w),
            neck=(20, 0, 0),
            head=(34 + osc(t, (2, 1, 0)), osc(t, (3, 1, 0.3)), 0),
        )
        held(r, 'R', s, osc(t, (0.008, 2, 0)))
        r.arm('L', 2, 9, 16, 14, 4, 12)
        return r

    return loop(B, 60, f)


def held(r, q, s, dy=0.0):
    """phone at chest height, screen toward the eyes"""
    m = 1 if q == 'R' else -1
    C, c = r.G[J['chest']], r.P[J['chest']]
    r.reach(
        q,
        c + C @ (np.array([m * 0.075, -0.055, -0.285]) * s) + [0, dy, 0],
        (m * 0.55, -0.6, 0.5),
        C @ np.array([-m * 0.20, 0.72, -0.62]),
        C @ np.array([-m * 0.25, 0.55, 0.75]),
        28,
    )


def call(B):
    def f(t):
        w = 0.8 * np.tanh(3 * np.sin(2 * np.pi * t))
        s = B.H / 1.76
        r = stand(
            B,
            w=w,
            chest=(2, osc(t, (6, 1, 0)), 1.5 * w),
            neck=(7, osc(t, (8, 1, 0.1)), 4),
            head=(5 + osc(t, (4, 3, 0)), osc(t, (14, 1, 0.1)), 6),
        )
        ear(r, s)
        g = osc(t, (12, 2, 0.1), (8, 5, 0.3))
        r.arm('L', 18 + g, 12, 50 + g, 30, 0, 15)
        return r

    return loop(B, 72, f)


def ear(r, s):
    H, h = r.G[J['head']], r.P[J['head']]
    r.reach(
        'R',
        h + H @ (np.array([0.105, -0.130, -0.075]) * s),
        (0.5, -1, -0.5),
        H @ np.array([-0.12, 0.95, 0.28]),
        H @ np.array([-1, -0.1, 0]),
        34,
    )


def talk(B, seed=0):
    """conversation: beats of the hands, nods"""
    a = (0, 0.37)[seed]

    def f(t):
        t = t + a
        w = 0.8 * np.tanh(3 * np.sin(2 * np.pi * t))
        e = 0.5 + 0.5 * np.sin(2 * np.pi * (t + 0.2))
        g, h = osc(t, (16, 3, 0), (9, 7, 0.2)), osc(t, (14, 3, 0.13), (8, 6, 0.4))
        r = stand(
            B,
            w=w,
            feet=((0.11, 0, -0.02), (0.10, 0, 0.03)),
            chest=(2 + osc(t, (1.5, 3, 0)), osc(t, (6, 1, 0)), 1.5 * w),
            neck=(6 + osc(t, (3, 5, 0)), osc(t, (5, 2, 0.1)), 0),
            head=(4 + osc(t, (4, 5, 0), (3, 3, 0.3)), osc(t, (9, 2, 0.1)), osc(t, (3, 1, 0.2))),
        )
        r.arm('R', 10 + 22 * e + g * 0.6, 14 + 5 * e, 30 + 55 * e + g, 25 + h, -10 * e, 14)
        r.arm(
            'L',
            8 + (18 * e if seed else 2) + h * 0.4,
            13,
            26 + (50 * e if seed else 6) + h * (0.8 if seed else 0.2),
            25 + g * 0.5,
            -8 * e * seed,
            14,
        )
        return r

    return loop(B, 84, f)


def fold(B):
    """arms folded, listening: one hand on the other upper arm, the other tucked in"""

    def f(t):
        w = 0.8 * np.tanh(3 * np.sin(2 * np.pi * (t + 0.4)))
        s = B.H / 1.76
        r = stand(
            B,
            w=w,
            chest=(1 + osc(t, (0.8, 4, 0)), osc(t, (3, 1, 0)), 1.5 * w),
            neck=(6, osc(t, (6, 1, 0.1)), 0),
            head=(5 + osc(t, (3, 4, 0)), osc(t, (10, 1, 0.1)), osc(t, (3, 1, 0.3))),
        )
        C, c = r.G[J['chest']], r.P[J['chest']]
        r.reach(
            'R',
            c + C @ (np.array([-0.040, -0.100, -0.215]) * s),
            (1, -0.35, -0.1),
            C @ np.array([-1, 0.22, 0.20]),
            C @ np.array([0, 0.15, 1.0]),
            44,
        )
        r.reach(
            'L',
            c + C @ (np.array([0.050, -0.090, -0.172]) * s),
            (-1, -0.35, -0.1),
            C @ np.array([1, -0.05, 0.55]),
            C @ np.array([0.4, 0.15, 1.0]),
            14,
        )
        return r

    return loop(B, 60, f)


def wave(B):
    def f(t):
        s = B.H / 1.76
        r = stand(B, w=0.3, chest=(-2, 4, -3), neck=(3, 6, 0), head=(-3, 8, 0))
        u = 24 * np.sin(2 * np.pi * 3 * t)
        r.shrug('R', 14, 0)
        r.arm('R', 142, 30, 34 + u * 0.7, 60, u * 0.5, 0)
        r.arm('L', 2, 9, 14, 16, 4, 10)
        return r

    return loop(B, 48, f)


def sit(B):
    """on a bench seat 0.45 m high; root is the middle of the seat edge line, back upright"""

    def f(t):
        s = B.H / 1.76
        r = Rig(B)
        hy = 0.45 / s + 0.095 - 0.965
        r.body(
            (0, hy, 0),
            (-10, 0, 0),
            (12, osc(t, (3, 1, 0)), 0),
            (8 + osc(t, (0.8, 4, 0)), osc(t, (3, 1, 0.1)), 0),
            (12, osc(t, (8, 1, 0.1)), 0),
            (8 + osc(t, (3, 2, 0)), osc(t, (18, 1, 0.1), (6, 3, 0)), 0),
        )
        [
            r.leg(
                q,
                ((1 if q == 'R' else -1) * 0.125 * s, B.j['footR'][1], (-0.44 + (0.05 if q == 'R' else 0)) * s),
                0,
                10,
            )
            for q in 'RL'
        ]
        [
            r.reach(
                q,
                r.P[J['shin' + q]] + np.array([(1 if q == 'R' else -1) * -0.02, 0.085, 0.10]) * s,
                ((1 if q == 'R' else -1) * 0.8, 0.1, 0.6),
                (0, -0.25, -1),
                (0, -1, 0.1),
                14,
            )
            for q in 'RL'
        ]
        return r

    return loop(B, 60, f)


def seq(B, n, keys):
    """one-shot action: list of (time, pose function), eased"""
    out = []
    for i in range(n):
        t = i / (n - 1)
        j = max(0, min(len(keys) - 2, int(np.searchsorted([k[0] for k in keys], t, side='right')) - 1))
        a, b = keys[j], keys[j + 1]
        u = np.clip((t - a[0]) / (b[0] - a[0]), 0, 1)
        u = u * u * (3 - 2 * u)
        out.append(blend(a[1]().out(), b[1]().out(), u))
    return out, 0.0


def blend(A, C, u):
    q0, q1 = A[0], C[0]
    d = (q0 * q1).sum(1, keepdims=True)
    q = q0 * (1 - u) + q1 * np.where(d < 0, -1, 1) * u
    return q / np.linalg.norm(q, axis=1, keepdims=True), A[1] * (1 - u) + C[1] * u


def startle(B):
    """hands up, two quick steps back: the runtime moves the root"""
    s = B.H / 1.76
    n0 = lambda: arms(stand(B), 4, 14)

    def arms(r, f, e, ab=10):
        [r.arm(q, f, ab, e, 20, 10, 5) for q in 'RL']
        return r

    k1 = lambda: arms(
        stand(
            B,
            off=(0, -0.05, 0.03),
            feet=((0.11, 0, -0.02), (0.12, 0.06, 0.22)),
            hips=(-6, 0, 0),
            chest=(8, 0, 0),
            neck=(4, 0, 0),
            head=(6, 0, 0),
        ),
        48,
        88,
        26,
    )
    k2 = lambda: arms(
        stand(
            B,
            off=(0, -0.06, 0.02),
            feet=((0.12, 0.05, 0.20), (0.11, 0, -0.03)),
            hips=(-8, 0, 0),
            chest=(9, 0, 0),
            neck=(3, 0, 0),
            head=(5, 0, 0),
        ),
        58,
        80,
        32,
    )
    k3 = lambda: arms(
        stand(B, off=(0, -0.03, 0), feet=((0.11, 0, 0.02), (0.12, 0, -0.02)), chest=(5, 0, 0)), 34, 70, 20
    )
    return seq(B, 20, [(0, n0), (0.22, k1), (0.55, k2), (0.80, k3), (1, n0)])


def leap(B):
    """sideways jump to the figure's right with a run-out; the runtime moves the root 2 to 3 m"""
    s = B.H / 1.76
    h = B.j['footR'][1]

    def pose(off, hips, R, L, armR, armL, chest=(0, 0, 0)):
        r = Rig(B)
        r.body(off, hips, (6, 0, 0), chest, (hips[0] * 0.5, 0, hips[2] * 0.3), (4, 0, 0))
        [
            r.leg(
                q,
                ((1 if q == 'R' else -1) * p[0] * s, h + p[1] * s, p[2] * s),
                p[3],
                14,
                p[4],
                pole=np.array([(1 if q == 'R' else -1) * 0.35, 0, -1]),
            )
            for q, p in (('R', R), ('L', L))
        ]
        r.arm('R', *armR)
        r.arm('L', *armL)
        return r

    k = [
        (
            0,
            lambda: pose(
                (0, -0.012, 0), (3, 0, 0), (0.10, 0, 0, 0, 0), (0.10, 0, 0, 0, 0), (4, 9, 14, 16), (4, 9, 14, 16)
            ),
        ),
        (
            0.14,
            lambda: pose(
                (0.03, -0.22, 0),
                (22, -8, 10),
                (0.17, 0, -0.04, 0, 0),
                (0.17, 0, 0.05, 0, 0),
                (-28, 24, 40, 10),
                (-20, 30, 46, 10),
            ),
        ),
        (
            0.30,
            lambda: pose(
                (0.20, 0.02, 0),
                (14, -12, 24),
                (-0.02, 0.24, -0.10, -10, 0),
                (0.40, 0.16, 0.06, -38, 24),
                (62, 62, 40, 10),
                (40, 74, 30, 10),
            ),
        ),
        (
            0.48,
            lambda: pose(
                (0.16, 0.04, 0),
                (12, -10, 14),
                (0.26, 0.20, -0.16, 4, 0),
                (0.28, 0.30, 0.14, -34, 10),
                (70, 58, 50, 10),
                (30, 70, 44, 10),
            ),
        ),
        (
            0.64,
            lambda: pose(
                (0.08, -0.20, 0),
                (26, -6, 4),
                (0.30, 0, -0.12, 0, 0),
                (0.16, 0.05, 0.20, -34, 26),
                (40, 40, 60, 10),
                (-10, 46, 50, 10),
            ),
        ),
        (
            0.82,
            lambda: pose(
                (0.03, -0.08, 0),
                (14, 0, 0),
                (0.15, 0, 0.02, 0, 0),
                (0.12, 0.04, -0.12, 6, 0),
                (10, 20, 46, 16),
                (18, 20, 46, 16),
            ),
        ),
        (
            1,
            lambda: pose(
                (0, -0.012, 0), (3, 0, 0), (0.10, 0, 0, 0, 0), (0.10, 0, 0, 0, 0), (4, 9, 14, 16), (4, 9, 14, 16)
            ),
        ),
    ]
    return seq(B, 30, k)


# overlays: only the arm joints are used, on top of any lower body
def over(B, fn):
    return [fn(stand(B)).out()], 0.0


def o_cup(r):
    s = r.k
    C, c = r.G[J['chest']], r.P[J['chest']]
    r.arm('L', 0, 9, 14, 16)
    r.reach(
        'R',
        c + C @ (np.array([0.165, -0.125, -0.265]) * s),
        (0.6, -1, 0.5),
        C @ np.array([-0.35, 0.10, -1]),
        C @ np.array([-1, 0, 0.25]),
        42,
    )
    return r


def o_phone(r):
    held(r, 'R', r.k)
    r.arm('L', 2, 9, 16, 14)
    return r


def o_call(r):
    ear(r, r.k)
    r.arm('L', 0, 9, 14, 16)
    return r


def o_umb(r):
    s = r.k
    C, c = r.G[J['chest']], r.P[J['chest']]
    r.arm('L', 0, 9, 14, 16)
    r.reach(
        'R',
        c + C @ (np.array([0.110, -0.030, -0.215]) * s),
        (0.75, -1, 0.35),
        C @ np.array([-0.75, 0.25, -0.62]),
        C @ np.array([-0.5, 0.05, 0.9]),
        96,
    )
    return r


def o_bag(r):
    r.shrug('R', -3, 0)
    r.arm('R', 2, 13, 8, 10, 0, 98)
    r.arm('L', 0, 9, 14, 16)
    return r


def o_push(r):
    s = r.k
    h = r.P[0]
    [
        r.reach(
            q,
            h + np.array([(1 if q == 'R' else -1) * 0.17, 0.055, -0.40]) * s,
            ((1 if q == 'R' else -1) * 0.8, -0.6, 0.5),
            (0, 0.05, -1),
            (0, -1, 0),
            92,
        )
        for q in 'RL'
    ]
    return r


def o_leash(r):
    r.arm('R', 26, 12, 42, 14, 0, 92)
    r.arm('L', 0, 9, 14, 16)
    return r


def o_pocket(r):
    s = r.k
    [
        (
            r.shrug(q, 3, 0),
            r.reach(
                q,
                r.P[0] + r.G[0] @ (np.array([(1 if q == 'R' else -1) * 0.185, 0.035, -0.055]) * s),
                ((1 if q == 'R' else -1) * 0.7, 0, 1.0),
                r.G[0] @ np.array([-(1 if q == 'R' else -1) * 0.25, -1, -0.35]),
                r.G[0] @ np.array([-(1 if q == 'R' else -1), 0, 0.2]),
                12,
            ),
        )
        for q in 'RL'
    ]
    return r


CLIPS = {  # name: (maker, seconds, loops)
    'walk': (lambda B: walk(B), 1.05, 1),
    'brisk': (
        lambda B: walk(B, stride=1.62, strike=24, lift=64, armf=26, armb=28, elbow=(24, 46), lean=5, hipyaw=6, headp=3),
        0.97,
        1,
    ),
    'stroll': (
        lambda B: walk(
            B, stride=1.16, strike=16, lift=52, armf=12, armb=15, elbow=(14, 24), lean=1, hipyaw=3.5, bob=0.8, headp=6
        ),
        1.17,
        1,
    ),
    'sway': (
        lambda B: walk(
            B,
            stride=1.34,
            step=0.052,
            sway=1.15,
            drop=6.5,
            hipyaw=7,
            armf=16,
            armb=22,
            elbow=(16, 30),
            toeout=4,
            abd=11,
            lean=2,
        ),
        1.0,
        1,
    ),
    'old': (
        lambda B: walk(
            B,
            stride=0.92,
            duty=0.66,
            strike=9,
            lift=36,
            armf=8,
            armb=10,
            elbow=(26, 34),
            lean=6,
            stoop=16,
            headp=8,
            hipyaw=2.5,
            drop=2.5,
            step=0.095,
            clear=0.8,
            bob=0.6,
        ),
        1.12,
        1,
    ),
    'slouch': (
        lambda B: walk(B, stride=1.38, armf=14, armb=17, slouch=9, stoop=4, sway=1.35, toeout=11, step=0.090, headp=9),
        1.10,
        1,
    ),
    'jog': (jog, 0.74, 1),
    'idle': (idle, 9.0, 1),
    'wait': (wait, 10.0, 1),
    'phone': (phone, 8.0, 1),
    'call': (call, 9.0, 1),
    'talk': (lambda B: talk(B, 0), 7.0, 1),
    'talk2': (lambda B: talk(B, 1), 8.0, 1),
    'fold': (fold, 9.0, 1),
    'wave': (wave, 2.0, 1),
    'sit': (sit, 9.0, 1),
    'startle': (startle, 0.95, 0),
    'leap': (leap, 1.15, 0),
    'o_cup': (lambda B: over(B, o_cup), 1, 1),
    'o_phone': (lambda B: over(B, o_phone), 1, 1),
    'o_call': (lambda B: over(B, o_call), 1, 1),
    'o_umbrella': (lambda B: over(B, o_umb), 1, 1),
    'o_bag': (lambda B: over(B, o_bag), 1, 1),
    'o_push': (lambda B: over(B, o_push), 1, 1),
    'o_leash': (lambda B: over(B, o_leash), 1, 1),
    'o_pocket': (lambda B: over(B, o_pocket), 1, 1),
}


def fk(B, Q, off):
    """joint positions and global rotations of a baked frame"""

    def m(q):
        x, y, z, w = q
        return np.array(
            [
                [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
            ]
        )

    G, P = [None] * len(Q), np.zeros((len(Q), 3))
    G[0] = m(Q[0])
    P[0] = B.pos[0] + off * B.H / 1.76
    for i in range(1, len(Q)):
        p = PARENT[i]
        G[i] = G[p] @ m(Q[i])
        P[i] = P[p] + G[p] @ (B.pos[i] - B.pos[p])
    return P, np.array(G)


def slide(B, frames, S, duty):
    """planted foot points against the ground that runs back at S per cycle: speed error as a share of walking speed (median, 95th percentile), lowest foot point over the cycle, clearance of the swinging foot"""
    n = len(frames)
    F = Foot(B)
    e, low, air = [], [], []
    X = [fk(B, *f) for f in frames]
    for q, o in (('R', 0), ('L', n // 2)):
        T = np.array(
            [
                [P[J['foot' + q]] + G[J['foot' + q]] @ v for v in (F.heel, F.ball)]
                + [P[J['toe' + q]] + G[J['toe' + q]] @ F.tip]
                for P, G in X
            ]
        )
        low.append(T[..., 1].min(1))
        for i in range(n):
            t = (i + o) % n / n
            if 0.06 < (t - duty) / (1 - duty) < 0.94:
                air.append(T[i, :, 1].min())
            if t + 1 / n < duty:
                j = (i + 1) % n
                d = T[j] - T[i] - [0, 0, S / n]
                h = np.maximum(T[i, :, 1], T[j, :, 1])
                k = h.argmin()
                e.append(np.hypot(d[k, 0], d[k, 2]) * n / S)
    low = np.minimum(*low) * 1000
    return f'slide median {np.median(e):.3f}, 95% {np.percentile(e, 95):.3f} of speed; lowest point {low.min():.1f}..{low.max():.1f} mm; swing clearance {min(air) * 1000:.0f} mm'


DUTY = dict(jog=0.36, old=0.66)
if __name__ == '__main__':
    out, meta = {}, {}
    for b in ('M', 'F'):
        B = BODIES[b]
        q, o, first = [], [], 0
        for name, (mk, sec, lp) in CLIPS.items():
            fr, S = mk(B)
            q.append(np.array([f[0] for f in fr]))
            o.append(np.array([f[1] for f in fr]))
            meta[name] = dict(first=first, n=len(fr), sec=sec, loop=lp, stride=round(S / (B.H / 1.76), 4))
            first += len(fr)
            if S:
                print(b, name, f'{S / sec:.2f} m/s', slide(B, fr, S, DUTY.get(name, 0.62)))
        Q = np.concatenate(q)
        for i in range(1, len(Q)):
            f = (Q[i] * Q[i - 1]).sum(1) < 0
            Q[i][f] *= -1
        out['q' + b] = np.round(Q * 32767).astype(np.int16)
        out['o' + b] = np.concatenate(o).astype(np.float32)
    import json

    np.savez('.cache/stage/people/clips.npz', meta=json.dumps(meta), **out)
    print(len(out['qM']), 'frames')
