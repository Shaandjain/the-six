"""Solves the cameras of the four interior photos (054-057, one car) in car space and triangulates what is picked in them.
  .cache/venv/bin/python tools/car/parts/interior_cal.py        -> data/car/interior.json (keys 'cameras', 'points', 'wheel', 'layout')
The photos carry no lens data, so position, focal length and distortion are unknown. What ties them down: one focal length for all four, features seen from both doors, the two doors being mirror images, both seats
being the same object, the window sill lying a fixed step inside the measured curve 'dlo', the outline of the steering wheel's rim (published 360 mm across), and cabin features seen through the glass of the exterior photos whose cameras are known.
Picks are (crop, u, v): pixels of the enlarged crop they were read in, so that they can be checked against the same picture again."""

import json, os, sys
import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from common import *

# crop: (photo, x0, y0, enlargement, v offset inside a stacked picture)
CROP = {
    'a1': ('054', 0, 0, 1500 / 640, 0),
    'a2': ('054', 420, 0, 1500 / 680, 0),
    'a3': ('054', 1000, 0, 1500 / 920, 0),
    'a4': ('054', 0, 500, 1500 / 960, 0),
    'a5': ('054', 880, 400, 1500 / 1040, 0),
    'b1': ('056', 0, 0, 1500 / 680, 0),
    'b2': ('056', 360, 0, 2.5, 0),
    'b3': ('056', 760, 60, 2.5, 0),
    'b4': ('056', 1100, 60, 1500 / 820, 0),
    'b5': ('056', 400, 400, 1500 / 840, 0),
    'b6': ('056', 0, 400, 1500 / 960, 0),
    'c1': ('055', 820, 0, 1500 / 820, 0),
    'c2': ('055', 480, 0, 1500 / 620, 0),
    'c3': ('055', 640, 480, 1.5, 0),
    'c4': ('055', 0, 240, 1500 / 840, 0),
    'c5': ('055', 1400, 0, 963 / 520, 0),
    'd1': ('057', 180, 0, 1500 / 780, 0),
    'd2': ('057', 180, 480, 1500 / 980, 0),
    'd3': ('057', 840, 0, 1500 / 1080, 0),
    'd4': ('057', 880, 540, 1500 / 1040, 0),
    'd5': ('057', 0, 0, 852 / 460, 0),
    'e1': ('070', 640, 200, 3.75, 0),
    'e1b': ('070', 380, 200, 3.75, 450),
    'e2': ('070', 460, 90, 3.0, 0),
    'e3': ('168', 190, 1040, 1500 / 370, 0),
    'e4': ('168', 430, 920, 1500 / 370, 0),
    'e5': ('130', 400, 260, 1500 / 460, 0),
    'e6': ('130', 200, 180, 1500 / 440, 0),
    'e7': ('141', 560, 100, 1500 / 340, 0),
    'e8': ('143', 1300, 190, 1500 / 660, 0),
    'f1': ('054', 420, 0, 1000 / 340, 0),
    'f2': ('054', 880, 0, 3.125, 0),
    'f3': ('056', 360, 0, 1100 / 320, 0),
}
TILT = np.radians(24.8)
W0 = np.array([-0.343, 0.794, -0.270])
RIM, TUBE = (
    0.180,
    0.0165,
)  # steering wheel read through the side glass: tilt, centre; published diameter, half thickness of the rim
frame = lambda t: (
    np.array([0, np.sin(t), np.cos(t)]),
    np.array([0, np.cos(t), -np.sin(t)]),
)  # normal to the driver, up in the wheel's plane
WN, WU = frame(TILT)
wheel = lambda x, u, n=0.0: W0 + np.array([x, 0, 0]) + WU * u + WN * n
# name: (kind, first guess, sigma px, picks). kind F = fixed place in the car, S = on both sides (pick 'R' or 'L'), Q =
# on both seats, x from the seat's middle (pick 'D' driver or 'P' passenger, '-' = its mirrored twin)
PTS = {
    'crest_tl': ('F', wheel(-0.022, 0.03, 0.03), 2, [('a2', 798, 822), ('b2', 299, 489)]),
    'crest_tr': ('F', wheel(0.022, 0.03, 0.03), 2, [('a2', 926, 790), ('b2', 350, 492)]),
    'crest_tip': ('F', wheel(0, -0.03, 0.03), 2, [('a2', 893, 970), ('b2', 291, 617)]),
    'dial_pasm': ('F', wheel(-0.085, -0.05), 2, [('a2', 515, 1133), ('b2', 194, 655)]),
    'dial_ptv': ('F', wheel(-0.06, -0.09), 2, [('a4', 1122, 116), ('b2', 208, 770)]),
    'dial_mode': ('F', wheel(0.085, -0.04), 2, [('a2', 1194, 956), ('b2', 489, 703)]),
    'dial_esc': ('F', wheel(0.065, -0.08), 2, [('a2', 1138, 1131), ('b2', 417, 808)]),
    'spoke_end_l': ('F', wheel(-0.012, -0.15), 4, [('a4', 1325, 302), ('b2', 190, 998)]),
    'spoke_end_r': ('F', wheel(0.02, -0.15), 4, [('a4', 1407, 275), ('b2', 243, 1013)]),
    'mark12': ('F', wheel(0, 0.165, 0.01), 4, [('a2', 703, 133), ('b2', 468, 45), ('e4', 795, 275), ('e5', 928, 118)]),
    'tach_hub': ('F', (-0.343, 0.82, -0.50), 2, [('a2', 368, 493), ('b2', 1021, 411)]),
    'tach_zero': ('F', (-0.343, 0.79, -0.50), 2, [('a2', 371, 565), ('b2', 1048, 480)]),
    'tach_6': ('F', (-0.33, 0.87, -0.51), 2, [('a2', 400, 357), ('b2', 1072, 318)]),
    'tach_low': ('F', (-0.343, 0.76, -0.50), 2.5, [('a2', 383, 669), ('b2', 1015, 553)]),
    'disp_r_a': ('F', (-0.24, 0.82, -0.50), 2, [('a2', 633, 487), ('b2', 1176, 460)]),
    'disp_r_b': ('F', (-0.20, 0.82, -0.50), 2, [('a2', 805, 472), ('b2', 1234, 463)]),
    'disp_l_car': ('F', (-0.48, 0.82, -0.49), 2.5, [('a1', 883, 608), ('b2', 769, 397)]),
    'tog3': ('F', (0.0, 0.69, -0.50), 2, [('a3', 173, 607), ('b3', 489, 805)]),
    'tog4': ('F', (0.035, 0.69, -0.50), 2, [('a3', 225, 603), ('b3', 571, 826)]),
    'tog5': ('F', (0.07, 0.69, -0.50), 2, [('a3', 280, 597), ('b3', 650, 848)]),
    'screen_rb': ('F', (0.19, 0.73, -0.55), 2.5, [('a3', 422, 462), ('b3', 1214, 831)]),
    'screen_rt': ('F', (0.19, 0.77, -0.55), 3, [('a3', 425, 397), ('b3', 1231, 714)]),
    'cvent_rt': ('F', (0.10, 0.66, -0.52), 4, [('a3', 338, 640), ('b3', 833, 1016)]),
    'pod_top': ('F', (0, 0.930, -0.6465), 5, [('a2', 1090, 27), ('b3', 1100, 31), ('e1', 265, 231)]),
    'hood_rear': ('F', (-0.345, 0.922, -0.44), 6, [('b2', 830, 130), ('e4', 885, 531)]),
    'knob_top': ('F', (0.02, 0.68, -0.22), 2.5, [('a5', 437, 68), ('b3', 260, 937), ('d4', 1458, 271)]),
    'knob': ('F', (0.02, 0.66, -0.21), 3, [('a5', 430, 103), ('b5', 826, 112), ('d4', 1436, 318)]),
    'plate_fl': ('F', (-0.05, 0.57, -0.26), 4, [('a5', 297, 262), ('d4', 1452, 418)]),
    'plate_fr': ('F', (0.05, 0.57, -0.26), 4, [('a5', 497, 206), ('b5', 965, 321), ('d4', 1415, 550)]),
    'plate_rr': ('F', (0.05, 0.54, -0.13), 4, [('a5', 652, 357), ('b5', 717, 460), ('d4', 1100, 486)]),
    'plate_rl': ('F', (-0.05, 0.54, -0.13), 4, [('a5', 487, 416), ('b5', 540, 373), ('d4', 1150, 396)]),
    'tray_a': ('F', (-0.02, 0.53, -0.12), 2.5, [('a5', 548, 431), ('b5', 563, 437)]),
    'tray_b': ('F', (0.02, 0.53, -0.12), 2.5, [('a5', 613, 407), ('b5', 637, 464)]),
    'pbrake': ('F', (0, 0.49, 0.08), 2.5, [('a5', 889, 709), ('b5', 175, 711), ('d4', 702, 417)]),
    'btn1': ('F', (-0.03, 0.60, -0.30), 2.5, [('a5', 300, 192), ('b5', 882, 210)]),
    'btn2': ('F', (0, 0.60, -0.30), 2.5, [('a5', 347, 183), ('b5', 928, 227)]),
    'btn3': ('F', (0.03, 0.60, -0.30), 2.5, [('a5', 393, 175), ('b5', 978, 245)]),
    'cdial_r': ('F', (0.07, 0.60, -0.30), 3, [('a5', 493, 157), ('b5', 1035, 281)]),
    'carb_tip': ('S', (0.06, 0.53, -0.10), 3, [('a5', 730, 393, 'R'), ('b5', 432, 405, 'L'), ('d4', 1095, 380, 'L')]),
    'knee_t': ('S', (0.10, 0.55, -0.15), 4, [('a5', 315, 452, 'L'), ('b5', 903, 490, 'R')]),
    'knee_b': ('S', (0.10, 0.51, -0.14), 4, [('a5', 280, 508, 'L'), ('b5', 975, 626, 'R')]),
    'door_badge': ('S', (0.655, 0.52, -0.42), 2.5, [('a3', 861, 724, 'R'), ('b1', 1281, 965, 'L')]),
    'net_f': ('S', (0.655, 0.49, -0.45), 4, [('a3', 815, 757, 'R'), ('b1', 1345, 1010, 'L')]),
    'net_r': ('S', (0.655, 0.47, -0.17), 4, [('a3', 1257, 857, 'R'), ('b1', 770, 1045, 'L'), ('d4', 1332, 157, 'L')]),
    'grip_rear': ('S', (0.645, 0.52, -0.08), 4, [('a3', 1384, 812, 'R'), ('b1', 614, 967, 'L')]),
    'loop_r': ('S', (0.68, 0.74, -0.05), 3, [('a3', 1419, 378, 'R'), ('b1', 663, 446, 'L')]),
    'door_screw': ('S', (0.69, 0.78, -0.15), 2.5, [('a3', 1328, 287, 'R'), ('b1', 785, 325, 'L')]),
    'stitch_f': ('S', (0.665, 0.56, -0.48), 3, [('a3', 727, 671, 'R'), ('b1', 1463, 931, 'L')]),
    'rest_f': ('S', (0.645, 0.52, -0.13), 4, [('a3', 1284, 834, 'R'), ('b1', 733, 1003, 'L'), ('d4', 1338, 119, 'L')]),
    'cloth_t': ('S', (0.67, 0.66, -0.02), 3, [('a3', 1430, 549, 'R'), ('b1', 617, 629, 'L'), ('d3', 1338, 621, 'L')]),
    'cloth_b': ('S', (0.67, 0.55, 0.08), 3, [('b1', 355, 938, 'L'), ('d3', 1190, 753, 'L')]),
    'script_a': (
        'Q',
        (0.05, 1.06, 0.42),
        2,
        [('c1', 650, 322, 'D'), ('c2', 617, 430, 'P'), ('d1', 507, 45, 'P'), ('d3', 508, 76, 'D')],
    ),
    'script_b': (
        'Q',
        (-0.05, 1.07, 0.42),
        2,
        [('c1', 1004, 291, 'D'), ('c2', 821, 404, 'P'), ('d1', 844, 24, 'P'), ('d3', 600, 62, 'D')],
    ),
    'slot_low': (
        'Q',
        (0.02, 0.87, 0.45),
        3,
        [('c1', 790, 985, 'D'), ('c1', 868, 1005, 'D-'), ('d1', 590, 709, 'P'), ('d1', 663, 692, 'P-')],
    ),
    'shoulder': ('Q', (0.24, 0.85, 0.40), 3, [('c1', 35, 985, 'D'), ('d1', 1388, 778, 'P-'), ('d3', 779, 440, 'D-')]),
}
BELT = [
    ('b1', 100, 170, 'L'),
    ('b1', 400, 177, 'L'),
    ('b1', 800, 185, 'L'),
    ('d3', 700, 229, 'L'),
    ('d3', 900, 268, 'L'),
    ('d3', 1150, 313, 'L'),
    ('a3', 1200, 152, 'R'),
    ('a3', 1450, 180, 'R'),
    ('c4', 760, 50, 'R'),
    ('c4', 940, 40, 'R'),
]  # inner edge of the door top against the window
OUTLINE = {
    'f1': [
        (470, 140),
        (375, 215),
        (300, 290),
        (240, 360),
        (180, 440),
        (120, 560),
        (70, 690),
        (40, 810),
        (22, 930),
        (17, 1030),
        (20, 1130),
        (35, 1250),
        (60, 1360),
        (90, 1460),
    ],  # outer edge of the steering wheel
    'f2': [
        (195, 190),
        (310, 300),
        (410, 400),
        (482, 500),
        (535, 600),
        (580, 700),
        (615, 800),
        (640, 900),
        (655, 1000),
        (664, 1100),
        (666, 1200),
        (660, 1300),
        (648, 1400),
        (625, 1500),
        (595, 1600),
        (552, 1700),
        (495, 1800),
        (425, 1900),
    ],
    'f3': [
        (240, 180),
        (180, 310),
        (130, 460),
        (95, 580),
        (70, 700),
        (50, 830),
        (45, 960),
        (55, 1080),
        (80, 1180),
        (120, 1270),
        (180, 1350),
        (250, 1420),
        (330, 1465),
        (410, 1487),
        (480, 1480),
        (560, 1450),
        (640, 1400),
        (720, 1330),
        (790, 1240),
        (850, 1130),
        (900, 1020),
        (940, 900),
        (1012, 440),
        (1005, 340),
        (985, 240),
        (950, 150),
        (900, 70),
    ],
}
PHOTOS = ('054', '055', '056', '057')
GUESS = {
    '054': ((-0.75, 1.05, 0.42), (0.15, 0.66, -0.50)),
    '056': ((0.81, 0.97, 0.39), (-0.05, 0.62, -0.42)),
    '055': ((-0.96, 1.03, -0.41), (-0.2, 0.80, 0.50)),
    '057': ((1.04, 1.03, -0.38), (0.05, 0.78, 0.50)),
}
XS, DOOR = (
    0.3475,
    0.018,
    # first guess of the seats' distance from the middle; how far the door points may be from their guessed x (both photos
    # see them under almost the same angle, so depth is weak)
)


def full(pick):
    k, x0, y0, s, dv = CROP[pick[0]]
    return k, np.array([pick[1] / s + x0, (pick[2] - dv) / s + y0]), pick[3] if len(pick) > 3 else ''


def look(pos, at):
    p, t = np.array(pos, float), np.array(at, float)
    d = t - p
    d /= np.linalg.norm(d)
    r = np.cross(d, [0, 1, 0])
    r /= np.linalg.norm(r)
    return np.stack([r, np.cross(d, r), d])


def rim_outline(cam, c, tilt, n=72):
    """outer silhouette of the rim (a torus) in a photo"""
    N, U = frame(tilt)
    a = np.linspace(0, 2 * np.pi, n, endpoint=False)[:, None]
    rad = np.cos(a) * U + np.sin(a) * np.array([1.0, 0, 0])
    q = c + rad * (RIM - TUBE)
    t = -np.sin(a) * U + np.cos(a) * np.array([1.0, 0, 0])
    d = cam.C - q
    s = np.cross(t, d)
    s /= np.linalg.norm(s, axis=1, keepdims=True)
    s *= np.sign((s * rad).sum(1, keepdims=True))
    return cam.project(q + s * TUBE)


def solve(verbose=1):
    from scipy.optimize import least_squares

    ext = cameras()
    dlo = Curves()['dlo']
    low = dlo[dlo[:, 1] < np.interp(dlo[:, 2], [-0.6, 1.2], [0.90, 1.0])]
    low = low[np.argsort(low[:, 2])]  # belt line: lower half of the window outline
    names = list(PTS)
    R0 = {k: look(*GUESS[k]) for k in PHOTOS}
    n = len(names)
    obs = [(*full(p), i, PTS[k][2]) for i, k in enumerate(names) for p in PTS[k][3]]
    ph = np.array([o[0] for o in obs])
    uv = np.array([o[1] for o in obs])
    tag = [o[2] for o in obs]
    idx = np.array([o[3] for o in obs])
    sg = np.array([o[4] for o in obs], float)
    kind = [PTS[k][0] for k in names]
    g3 = np.array([PTS[k][1] for k in names], float)
    flip = np.array(
        [-1.0 if (kind[i] == 'S' and t == 'L') or (kind[i] == 'Q' and '-' in t) else 1.0 for i, t in zip(idx, tag)]
    )
    seat = np.array([0.0 if kind[i] != 'Q' else 1.0 if t[0] == 'P' else -1.0 for i, t in zip(idx, tag)])
    drv = (seat < 0).astype(float)
    belt = [(*full(p)[:2], -1.0 if p[3] == 'L' else 1.0) for p in BELT]
    use = sorted(set(ph))
    rim = {}
    for c, q in OUTLINE.items():
        k = CROP[c][0]
        rim.setdefault(k, []).extend(full((c, *p))[1] for p in q)
    # unknowns: 4 x (rotation 3, position 3, log f, k1), points, seat half distance, driver seat's shift (y, z) against
    # the passenger's, belt offsets (x, y), one z per belt pick, wheel centre and tilt, common log f
    off = 32 + 3 * n
    nb = len(belt)
    wh = off + 5 + nb
    x0 = np.concatenate(
        [
            np.concatenate([np.r_[0, 0, 0, GUESS[k][0], np.log(1640), -0.02] for k in PHOTOS]),
            g3.ravel(),
            [XS, 0, -0.1, 0.04, 0.02],
            [{'b1': 0.2, 'd3': 0.1, 'a3': -0.2, 'c4': 0.3}[b[0]] for b in BELT],
            W0,
            [TILT, np.log(1640)],
        ]
    )

    def cams(x):
        return {
            k: Cam(
                np.exp(x[8 * i + 6]),
                960,
                540,
                1920,
                1080,
                rodrigues(x[8 * i : 8 * i + 3]) @ R0[k],
                x[8 * i + 3 : 8 * i + 6],
                x[8 * i + 7],
                k,
            )
            for i, k in enumerate(PHOTOS)
        }

    def place(x):
        P = x[32:off].reshape(-1, 3)[idx].copy()
        P[:, 0] = P[:, 0] * flip + x[off] * seat
        P[:, 1:] += drv[:, None] * x[off + 1 : off + 3]
        return P

    def belt_at(x, z, side):
        return np.array(
            [
                side * (np.interp(z, low[:, 2], low[:, 0]) - x[off + 3]),
                np.interp(z, low[:, 2], low[:, 1]) + x[off + 4],
                z,
            ]
        )

    def near(cam, x, q):
        s = rim_outline(cam, x[wh : wh + 3], x[wh + 3])
        e = np.roll(s, -1, 0) - s
        w = np.asarray(q)[:, None] - s
        t = np.clip((w * e).sum(2) / np.maximum((e * e).sum(1), 1e-9), 0, 1)
        d = w - t[..., None] * e
        j = np.linalg.norm(d, axis=2).argmin(1)
        r = np.arange(len(j))
        nrm = np.stack([e[j, 1], -e[j, 0]], 1)
        return (d[r, j] * nrm).sum(1) / np.linalg.norm(nrm, axis=1)

    def res(x, detail=False):
        mine = cams(x)
        cs = {**ext, **mine}
        P = place(x)
        r = np.zeros((len(obs), 2))
        for k in use:
            m = ph == k
            r[m] = (cs[k].project(P[m]) - uv[m]) / sg[m, None]
        rb = []
        for j, (k, q, side) in enumerate(belt):  # only across the line, sliding along it is free
            z = x[off + 5 + j]
            a, b = cs[k].project(np.stack([belt_at(x, z, side), belt_at(x, z + 0.01, side)]))
            t = (b - a) / max(np.linalg.norm(b - a), 1e-9)
            rb.append([np.dot(a - q, [-t[1], t[0]]) / 2.5, np.dot(a - q, t) / 25])
        rr = np.concatenate([near(cs[k], x, q) for k, q in rim.items()]) / 2.5
        if detail:
            return r, np.array(rb), rr * 2.5
        p = x[32:off].reshape(-1, 3)
        w = {k: p[i] for i, k in enumerate(names)}
        soft = (
            [(x[8 * i + 7] + 0.02) / 0.02 for i in range(4)]
            + [(x[8 * i + 6] - x[wh + 4]) / 0.008 for i in range(4)]
            + [(x[wh + 4] - np.log(1640)) / 0.08]
        )
        soft += [
            (w['pod_top'][0]) / 0.004,
            (w['tach_hub'][0] - x[wh]) / 0.015,
            (w['dial_pasm'][0] + w['dial_mode'][0] - 2 * x[wh]) / 0.012,
            (w['spoke_end_l'][0] + w['spoke_end_r'][0] - 2 * x[wh]) / 0.008,
            (w['crest_tl'][0] + w['crest_tr'][0] - 2 * x[wh]) / 0.006,
            (w['tray_a'][0] + w['tray_b'][0]) / 0.01,
            (w['pbrake'][0]) / 0.012,
            (w['tog3'][0]) / 0.012,
        ]
        soft += (
            [
                (w['plate_fl'][0] + w['plate_fr'][0]) / 0.01,
                (w['plate_rl'][0] + w['plate_rr'][0]) / 0.01,
                (w['script_a'][0] + w['script_b'][0]) / 0.006,
                x[off + 1] / 0.03,
                x[off + 2] / 0.10,
                (x[off + 3] - 0.035) / 0.015,
                x[off + 4] / 0.015,
            ]
            + list((x[wh : wh + 3] - W0) / 0.012)
            + [(x[wh + 3] - TILT) / 0.03]
            + [(w[k][0] - PTS[k][1][0]) / DOOR for k in names if PTS[k][0] == 'S' and PTS[k][1][0] > 0.4]
        )
        return np.concatenate([r.ravel(), np.ravel(rb), rr, np.array(soft), ((p - g3) / 0.25).ravel()])

    xs = np.concatenate(
        [
            np.tile([0.05] * 6 + [0.02, 0.02], 4),
            np.full(3 * n, 0.05),
            np.full(5, 0.02),
            np.full(nb, 0.1),
            np.full(3, 0.02),
            [0.05, 0.05],
        ]
    )
    x = x0
    fix = lambda q: res(np.concatenate([q, x0[32:]]))
    x = np.concatenate(
        [least_squares(fix, x[:32], loss='soft_l1', f_scale=20, x_scale=xs[:32], max_nfev=80).x, x[32:]]
    )  # cameras first with the guessed points held, then everything
    for fs in (20, 6, 3):
        x = least_squares(res, x, loss='soft_l1', f_scale=fs, x_scale=xs, max_nfev=120).x
    r, rb, rr = res(x, True)
    cs = cams(x)
    px = np.linalg.norm(r, axis=1) * sg
    J = least_squares(res, x, loss='soft_l1', f_scale=3, max_nfev=1).jac
    sd = np.sqrt(np.diag(np.linalg.pinv(J.T @ J)))
    mm = lambda a: np.round(a * 1000, 1).tolist()
    if verbose:
        for i, k in enumerate(PHOTOS):
            c = cs[k]
            print(
                k,
                'f',
                round(c.f),
                'k1 %.3f' % c.k1,
                'pos',
                np.round(c.C, 3).tolist(),
                'fwd',
                np.round(c.R[2], 3).tolist(),
                'pos sd mm',
                mm(sd[8 * i + 3 : 8 * i + 6]),
                'median px',
                round(float(np.median(px[ph == k])), 1),
            )
        print(
            'seat x %.4f  driver shift y %.3f z %.3f  belt dx %.3f dy %.3f' % tuple(x[off : off + 5]),
            ' belt px',
            np.round(np.abs(rb[:, 0]) * 2.5, 1).tolist(),
        )
        print(
            'wheel centre',
            np.round(x[wh : wh + 3], 4).tolist(),
            'sd',
            mm(sd[wh : wh + 3]),
            'tilt %.2f' % np.degrees(x[wh + 3]),
            'rim px mean %.1f worst %.1f' % (np.abs(rr).mean(), np.abs(rr).max()),
        )
        for i, k in enumerate(names):
            print(
                f'{k:12s} {kind[i]}',
                np.round(x[32 + 3 * i : 35 + 3 * i], 4).tolist(),
                'sd mm',
                mm(sd[32 + 3 * i : 35 + 3 * i]),
                'px',
                [(ph[j] + tag[j], round(float(px[j]), 1)) for j in np.flatnonzero(idx == i)],
            )
    pts = {
        k: dict(p=np.round(x[32 + 3 * i : 35 + 3 * i], 4).tolist(), kind=kind[i], sd_mm=mm(sd[32 + 3 * i : 35 + 3 * i]))
        for i, k in enumerate(names)
    }
    cam = {
        k: dict(
            f=round(c.f, 2),
            cx=960,
            cy=540,
            w=1920,
            h=1080,
            k1=round(c.k1, 5),
            R=np.round(c.R, 6).tolist(),
            C=np.round(c.C, 5).tolist(),
        )
        for k, c in cs.items()
    }
    return (
        cam,
        pts,
        dict(
            x=round(float(x[off]), 4),
            driver_shift=np.round(x[off + 1 : off + 3], 4).tolist(),
            belt_inset=round(float(x[off + 3]), 4),
            belt_up=round(float(x[off + 4]), 4),
        ),
        dict(
            centre=np.round(x[wh : wh + 3], 4).tolist(), tilt=round(float(np.degrees(x[wh + 3])), 2), diameter=2 * RIM
        ),
        float(np.median(px)),
    )


if __name__ == '__main__':
    cam, pts, seat, whl, med = solve()
    f = os.path.join(DATA, 'interior.json')
    d = json.load(open(f)) if os.path.exists(f) else {}
    d.update(
        cameras=cam,
        points=pts,
        layout=seat,
        wheel=whl,
        cameras_note=f'interior photos .cache/car/study/hi/<id>_1920.jpg, median error {med:.1f} px, by tools/car/parts/interior_cal.py; points: F place in the car, S right-hand one of a pair, Q from the seat middle',
    )
    json.dump(d, open(f, 'w'), indent=1)
    print('median', round(med, 2), 'px')
