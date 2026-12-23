"""Bare base bodies as distance functions: torso loft, limbs, hands, feet. The head lives in head.py."""

import numpy as np
from sdf import *
from skel import BODIES


def hand(P, B, side=1, curl=0.35, detail=True):
    """Relaxed right hand (mirrored for the left): palm slab, four fingers curling toward the thigh, thumb forward. Palm faces the body."""
    m = np.array([side, 1, 1], F32)
    P = P * m
    w, k, tip = B.j['handR'], B.j['fingR'], B.tip
    L = float(np.linalg.norm(tip - w))
    y = (tip - w) / L
    n = np.array([-1, 0, 0.0])
    n = n - y * (n @ y)
    n /= np.linalg.norm(n)
    f = np.cross(y, n)
    f = f if f[2] < 0 else -f  # y down the hand, n out of the palm, f toward the thumb side
    R = np.array([f, y, n])
    q = (P - w.astype(F32)) @ R.T.astype(F32) / L  # hand space, unit = hand length
    d = box(q, (0.0, 0.27, -0.004), (0.205, 0.25, 0.070), 0.066)
    d = smin(d, ell(q, (0.10, 0.22, 0.035), (0.12, 0.20, 0.07)), 0.06)
    d = smin(d, ell(q, (-0.12, 0.27, 0.03), (0.08, 0.18, 0.055)), 0.06)
    d = smin(d, cap(q, (0, -0.12, 0), (0, 0.08, 0), 0.118, 0.128), 0.07)
    for i, (x, l, r) in enumerate(
        [(0.150, 0.43, 0.047), (0.052, 0.475, 0.049), (-0.050, 0.44, 0.047), (-0.145, 0.345, 0.041)]
    ):
        a = np.array([x, 0.48, 0.0])
        c = curl * (0.75 + 0.18 * i)
        sp = x * 0.16
        for s_, (ln, bend, ra, rb) in enumerate(
            [(0.45, 0.55, 1.0, 0.93), (0.31, 1.5, 0.93, 0.86), (0.24, 2.1, 0.86, 0.72)]
        ):
            t = c * bend
            b = a + l * ln * np.array([sp, np.cos(t), np.sin(t)])
            d = smin(d, cap(q, a, b, r * ra, r * rb), 0.022 if s_ else 0.03)
            a = b
    a = np.array([0.15, 0.10, 0.03])
    b = np.array([0.255, 0.30, 0.085])
    c = np.array([0.268, 0.44, 0.115])
    e = np.array([0.255, 0.555, 0.135])
    d = smin(d, cap(q, a, b, 0.075, 0.055), 0.07)
    d = smin(d, cap(q, b, c, 0.055, 0.049), 0.02)
    d = smin(d, cap(q, c, e, 0.049, 0.040), 0.02)
    if detail:
        d = d + 0.004 * np.exp(-(((q[:, 1] - 0.50) / 0.02) ** 2)) * (q[:, 2] < 0) * -1
    return d * L


def foot(P, B, side=1):
    """Bare foot, only used as a form inside shoes"""
    P = P * np.array([side, 1, 1], F32)
    a, b, e = B.j['footR'], B.j['toeR'], B.toe_end
    L, W = B.foot
    h = a + [0, -0.045 * L / 0.268, 0.045 * L / 0.268]
    d = ell(P, h + [0, 0, 0.004], np.array([0.032, 0.040, 0.045]) * L / 0.268)
    d = smin(d, cap(P, a + [0, 0.0, 0.0], b + [0, 0.012, 0], 0.037 * L / 0.268, 0.024 * L / 0.268), 0.03)
    d = smin(d, box(P, (b + e) / 2 + [0, 0, 0.02], np.array([W * 0.47, 0.017, L * 0.19]), 0.016), 0.03)
    return smax(d, -(P[:, 1] - 0.002), 0.01)


def core(B):
    """Torso with shoulders, chest, glutes; limbs as separate functions so garments can reuse them"""
    tor = Loft(B.torso)
    arms = {s: Tube(B.arm(s), B.armr) for s in (1, -1)}
    legs = {s: Tube(B.leg(s), B.legr) for s in (1, -1)}
    k = B.H / 1.76

    def trunk(P, grow=0.0):
        A = P.copy()
        A[:, 0] = np.abs(A[:, 0])
        d = tor(P, grow)
        d = smin(d, ell(A, B.pec[0], np.array(B.pec[1]) + grow), 0.05 * k)
        d = smin(d, ell(A, B.glute[0], np.array(B.glute[1]) + grow), 0.05 * k)
        d = smin(d, ell(A, B.delt[0], np.array(B.delt[1]) + grow), 0.055 * k)
        if B.bust:
            d = smin(d, ell(A, B.bust[0], np.array(B.bust[1]) + grow), 0.035 * k)
        n, s = B.j['neck'], B.j['armR']
        return smin(
            d,
            cap(
                A, n + [0.022 * k, 0.028 * k, 0], s + [-0.012 * k, 0.022 * k, 0.004], 0.036 * k + grow, 0.030 * k + grow
            ),
            0.06 * k,
        )

    def neck(P, grow=0.0):
        n, h = B.j['neck'], B.j['head']
        a, b = B.neckr
        d = cap(P, n + [0, -0.05 * k, 0.0], h + [0, 0.01, -0.002], a + grow, b + grow)
        A = P.copy()
        A[:, 0] = np.abs(A[:, 0])
        return smin(
            d,
            cap(
                A,
                (0.012 * k, B.torso[-1][0] - 0.038 * k, -0.030 * k),
                (0.052 * k, h[1] + 0.018 * k, 0.012 * k),
                0.011 * k + grow,
                0.013 * k + grow,
            ),
            0.022 * k,
        )  # sternomastoid

    return trunk, neck, arms, legs


def body(B, hands=True, feet=True, curl=0.35):
    trunk, neck, arms, legs = core(B)
    k = B.H / 1.76

    def f(P):
        P = P.astype(F32)
        d = smin(trunk(P), neck(P), 0.045 * k)
        for s in (1, -1):
            d = smin(d, arms[s](P), 0.045 * k)
            d = smin(d, legs[s](P), 0.045 * k)
            if hands:
                d = smin(d, hand(P, B, s, curl), 0.012 * k)
            if feet:
                d = smin(d, foot(P, B, s), 0.03 * k)
        cr = B.j['thighR'][1] - 0.055 * k  # keep the legs apart below the crotch
        return np.where((P[:, 1] < cr), smax(d, 0.004 * k - np.abs(P[:, 0]), 0.012 * k), d)

    return f
