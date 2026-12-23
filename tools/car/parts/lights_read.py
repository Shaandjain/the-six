"""Places inside the lamps, read by eye in the reference images (.cache/car/ref/<id>.jpg, pixels) and solved with the measured cameras.
Every feature is given for the right-hand lamp; readings of the left lamp (key '138L') are mirrored before solving, so one lamp seen from both sides counts as two views.
    .cache/venv/bin/python tools/car/parts/lights_read.py      solves everything, prints the misses, writes .cache/car/parts/lights/read.json"""

import json, os, sys
import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from common import *

OUT = path('.cache', 'car', 'parts', 'lights')
# _o = outer side (away from the car's middle), _i = inner side
HEAD = {
    'waist_low_o': {
        '139R': (253, 482),
        '139L': (1512, 479.5),
        '138L': (1390, 549),
        '140R': (1360, 558.5),
        '070L': (1238, 522.5),
        '070R': (161, 529.5),
    },  # ends of the bright line on top of the projector frame
    'waist_low_i': {
        '139R': (303, 482),
        '139L': (1462.5, 479.5),
        '138L': (1343, 548),
        '140R': (1407, 556),
        '070L': (1198, 522.5),
        '070R': (199, 529.5),
    },
    'cup_low_o': {
        '139R': (260, 472),
        '139L': (1507, 469.5),
        '138L': (1385, 539),
        '070L': (1235, 513),
        '070R': (163, 521),
    },  # front lip of the cup above the projector
    'cup_low_i': {
        '139R': (297, 471.5),
        '139L': (1467, 469.5),
        '138L': (1352.5, 537.5),
        '140R': (1398, 546.5),
        '070L': (1205, 513),
        '070R': (193.5, 521),
    },
    'cup_top_o': {
        '139R': (245, 454),
        '138L': (1435, 516),
        '140R': (1316, 524),
        '070L': (1247, 488),
        '070R': (153, 500),
    },
    'cup_top_i': {
        '139R': (316, 460),
        '139L': (1453, 457.5),
        '138L': (1349, 523.5),
        '140R': (1400, 532),
        '070L': (1184.5, 495),
        '070R': (216, 504),
    },
    'cup_back_o': {'070L': (1240, 481), '070R': (163, 488.5), '139R': (250, 446)},
    'cup_back_i': {'070L': (1182, 482), '070R': (218, 490)},
    'proj_low_o': {
        '139R': (260.5, 536),
        '139L': (1506.5, 533),
        '138L': (1389, 608.5),
        '070L': (1231, 565.5),
        '070R': (170, 574),
    },  # bright lower edge of the projector lens
    'proj_low_i': {
        '139R': (296, 535.5),
        '139L': (1471.5, 533),
        '138L': (1350, 607),
        '140R': (1397, 615.5),
        '070L': (1197.5, 566.5),
        '070R': (202, 574.5),
    },
    'win_o_a': {
        '139R': (228, 474),
        '139L': (1538, 471),
        '138L': (1446, 537),
        '140R': (1305, 546),
        '070L': (1261, 511),
        '070R': (139, 520),
    },  # crystal window beside the cup: outer top, apex at the waist, lower inner, lower outer corner
    'win_o_b': {
        '139R': (245, 480),
        '139L': (1521, 478),
        '138L': (1396, 547),
        '140R': (1355, 556),
        '070L': (1250, 520.5),
        '070R': (151, 526),
    },
    'win_o_c': {
        '139R': (235, 490),
        '139L': (1533, 488),
        '138L': (1408, 559.5),
        '140R': (1344, 567),
        '070L': (1256, 528),
        '070R': (143, 535),
    },
    'win_o_d': {
        '139R': (220, 488),
        '139L': (1543, 485),
        '138L': (1448, 556),
        '140R': (1304, 565),
        '070L': (1267, 521),
        '070R': (134, 529),
    },
    'win_i_a': {'139R': (325, 477), '139L': (1443, 475), '070L': (1175, 516), '070R': (225, 522)},
    'win_i_b': {'139R': (311, 478), '139L': (1455, 479.5), '070L': (1192, 521), '070R': (205, 527)},
    'win_i_c': {'139R': (325, 490), '139L': (1443, 488), '070L': (1182, 531), '070R': (213, 538)},
    'low_o_a': {
        '139L': (1517, 538),
        '138L': (1393, 613),
        '070L': (1238, 570),
    },  # thin edge of the lower outer arm: near the projector, knee, end
    'low_o_b': {'139L': (1530, 526), '138L': (1404, 601), '070L': (1248, 562)},
    'low_o_c': {'139L': (1545, 524), '138L': (1440, 601), '070L': (1258, 558)},
    'low_i_a': {'139R': (307, 540), '140R': (1412, 621), '070R': (209, 579), '070L': (1190, 572)},
    'low_i_b': {'139R': (319, 528), '140R': (1425, 606), '070R': (220, 568), '070L': (1180, 561)},
    'text_i': {'140R': (1503.5, 609), '138L': (1244, 604)},  # ends of the lettering on the inner wall
    'text_o': {'140R': (1461, 607), '138L': (1286, 598.5)},
}
# the bright bezel line: rough readings, refined on the brightness ridge of the photos
BEZEL = {
    '130R': [
        (620, 55),
        (480, 90),
        (370, 165),
        (280, 270),
        (225, 400),
        (197, 540),
        (205, 700),
        (240, 850),
        (310, 1010),
        (400, 1170),
        (500, 1290),
        (620, 1400),
        (760, 1480),
        (910, 1497),
        (1060, 1470),
        (1190, 1400),
        (1280, 1290),
        (1325, 1150),
        (1345, 1000),
        (1335, 870),
        (1300, 700),
        (1230, 530),
        (1130, 370),
        (1010, 220),
        (880, 120),
        (750, 65),
    ],
    '138L': [
        (700, 235),
        (880, 185),
        (1050, 180),
        (1180, 215),
        (1270, 290),
        (1320, 370),
        (1330, 450),
        (1310, 560),
        (1260, 690),
        (1180, 830),
        (1080, 930),
        (960, 1020),
        (830, 1090),
        (680, 1150),
        (530, 1195),
        (400, 1215),
        (280, 1205),
        (180, 1160),
        (100, 1080),
        (55, 980),
        (50, 880),
        (80, 760),
        (140, 650),
        (230, 540),
        (350, 430),
    ],
    '140R': [
        (155, 450),
        (175, 350),
        (225, 280),
        (300, 222),
        (1150, 440),
        (1290, 580),
        (1380, 720),
        (1440, 860),
        (1455, 980),
        (1420, 1090),
        (1340, 1160),
        (1230, 1200),
        (1100, 1215),
        (960, 1205),
        (800, 1165),
        (650, 1105),
        (520, 1010),
        (400, 900),
        (290, 770),
        (210, 640),
        (165, 530),
    ],
    '070L': [
        (740, 75),
        (620, 95),
        (520, 160),
        (430, 250),
        (370, 350),
        (325, 470),
        (300, 600),
        (300, 720),
        (320, 860),
        (360, 990),
        (420, 1110),
        (510, 1230),
        (600, 1320),
        (700, 1390),
        (820, 1428),
        (940, 1410),
        (1050, 1350),
        (1140, 1250),
        (1200, 1130),
        (1240, 990),
    ],
    '139R': [
        (700, 171),
        (790, 167),
        (880, 181),
        (960, 208),
        (1040, 258),
        (1243, 689),
        (1206, 890),
        (1095, 1060),
        (940, 1180),
        (740, 1228),
        (540, 1185),
        (262, 620),
        (330, 450),
    ],
}
ENLARGED = {
    '130R': (180, 700, 20, 102, 6.07),
    '138L': (1220, 460, 67, 31, 5.087),
    '140R': (1260, 480, 47, 92, 5.083),
    '070L': (1120, 460, 103, 78, 6.47),
    '139R': (200, 420, 318, 133, 5.555),
}  # the bezel was read in enlarged crops: reference pixel, its place in the crop, scale

# outline of the clear dome against the background, where it hides its own rim
DOME = {
    '143L': [
        (494.4, 462.7),
        (464.3, 466.9),
        (438.8, 473.7),
        (420.6, 483.3),
        (400.5, 495.2),
        (380.5, 509.7),
        (369.6, 518.8),
        (358.7, 528.9),
        (344.1, 541.6),
        (333.2, 554.4),
        (322.2, 568),
        (311.3, 583.5),
        (303.1, 597.2),
        (297.6, 609),
    ],
    '142R': [
        (2682.7, 460.7),
        (2706.4, 462.6),
        (2741, 472.2),
        (2760.1, 483.1),
        (2779.3, 493.1),
        (2795.7, 503.1),
        (2841.1, 545.1),
        (2853.9, 558.7),
        (2866.7, 573.3),
        (2875.8, 587.9),
        (2882.1, 602.4),
    ],
    '140L': [
        (2366.4, 460.5),
        (2389.4, 469.2),
        (2412.5, 480.7),
        (2430.9, 493.4),
        (2447.1, 508.4),
        (2463.2, 526.8),
        (2479.4, 546.4),
        (2490.9, 564.9),
        (2502.4, 586.8),
        (2509.3, 605.2),
        (2513.9, 621.4),
        (2515.1, 639.8),
    ],
    '138R': [
        (377.5, 444.6),
        (356.8, 452.6),
        (333.8, 465.3),
        (315.4, 477.9),
        (297, 494),
        (280.9, 511.3),
        (265.9, 529.7),
        (253.3, 550.3),
        (241.8, 571.1),
        (232.6, 589.4),
        (226.8, 605.5),
        (223.4, 623.9),
    ],
}
# running lights in photo 193 (camera from lights_cams.py): centres of the four lit lenses, both lamps
DRL = {
    'drl_uo': {'193L': (1176.5, 504), '193R': (276.5, 465)},
    'drl_ui': {'193L': (1118, 502), '193R': (331, 467.5)},
    'drl_lo': {'193L': (1177, 559), '193R': (273.5, 517)},
    'drl_li': {'193L': (1117, 556.5), '193R': (326, 519.5)},
    'low_edge_o': {'193L': (1158, 550.5), '193R': (281, 509.5)},
    'low_edge_i': {'193L': (1125, 548.5), '193R': (308, 511.5)},
    'top_edge_o': {'193L': (1156, 515), '193R': (285, 476.5)},
    'top_edge_i': {'193L': (1125, 513.5), '193R': (309, 477)},
}  # corners of the projector frame again, as a check of that camera


def solve(readings=HEAD):
    """{name: (point on the right-hand side, mean miss in pixels, number of views)}"""
    cams = cameras()
    out = {}
    if readings is DRL:
        import lights_cams

        cams.update(lights_cams.cams())
    for n, obs in readings.items():
        S = np.zeros((3, 3))
        b = np.zeros(3)
        rays = []
        for k, uv in obs.items():
            c, d = cams[k[:3]].rays(np.array([uv], float))
            s = np.array([-1.0, 1, 1]) if k[3] == 'L' else np.ones(3)
            c, d = c * s, d[0] * s
            Q = np.eye(3) - np.outer(d, d)
            w = (cams[k[:3]].f / np.linalg.norm(c - [0.7, 0.7, -1.7])) ** 2
            S += Q * w
            b += Q @ c * w
            rays.append((k, uv, s))
        p = np.linalg.solve(S, b)
        miss = [np.linalg.norm(cams[k[:3]].project(p * s)[0] - uv) for k, uv, s in rays]
        out[n] = (p, float(np.mean(miss)), len(obs))
    return out


def ring(q, n=180):
    """bezel: ellipse with centre q[0:3], axes from the rotation q[3:6], half lengths q[6:8], bent out of its plane by q[8:10] and squared off by q[10]"""
    t = np.linspace(0, 2 * np.pi, n, endpoint=False)
    R = rodrigues(q[3:6]) @ FRAME
    c, s = np.cos(t), np.sin(t)
    r = (np.abs(c) ** (2 + q[10]) + np.abs(s) ** (2 + q[10])) ** (-1 / (2 + q[10]))
    return (
        q[:3]
        + (r * c * q[6])[:, None] * R[0]
        + (r * s * q[7])[:, None] * R[1]
        + (q[8] * np.cos(2 * t) + q[9] * np.sin(2 * t))[:, None] * R[2]
    )


FRAME = None


def nearest(uv, a):
    """vectors from the closed polyline a to the points uv"""
    b = np.roll(a, -1, 0)
    d = b - a
    t = np.clip(((uv[:, None] - a) * d).sum(-1) / np.maximum((d * d).sum(-1), 1e-9), 0, 1)
    e = uv[:, None] - (a + d * t[..., None])
    j = np.linalg.norm(e, axis=-1).argmin(1)
    return e[np.arange(len(uv)), j]


def ridge(im, a, reach=5.0):
    """brightest thin line near the projected ring a: (points, weights)"""
    import cv2

    t = np.roll(a, -1, 0) - np.roll(a, 1, 0)
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    m = np.stack([-t[:, 1], t[:, 0]], 1)
    s = np.linspace(-reach, reach, int(reach * 8) + 1)
    g = a[:, None] + m[:, None] * s[None, :, None]
    v = cv2.remap(im, g[..., 0].astype(np.float32) - 0.5, g[..., 1].astype(np.float32) - 0.5, cv2.INTER_CUBIC)
    k = 12
    pad = np.pad(v, ((0, 0), (k, k)), mode='edge')
    line = v - np.maximum(pad[:, : -2 * k], pad[:, 2 * k :])
    j = line.argmax(1)
    return g[np.arange(len(a)), j], np.clip(line[np.arange(len(a)), j] / 30, 0, 1)


def bezel():
    """bezel ring [180, 3] on the right-hand side, first point at the top rear, and its mean miss in pixels"""
    global FRAME
    import cv2
    from scipy.optimize import least_squares

    cams = cameras()
    h = resample(Curves()['head'], 200, closed=True)
    c = h.mean(0)
    w = np.linalg.svd(h - c)[2]
    w = w * np.sign([w[0] @ [0, 1, 1], w[1] @ [1, 0, 0], w[2] @ [0, 1, -1]])[:, None]
    w[2] = np.cross(w[0], w[1])
    FRAME = w
    obs = {
        k: np.array([(x0 + (x - px) / s, y0 + (y - py) / s) for x, y in BEZEL[k]])
        for k, (x0, y0, px, py, s) in ENLARGED.items()
    }
    sd = lambda k: np.array([-1.0, 1, 1]) if k[3] == 'L' else np.ones(3)
    wish = lambda q: np.r_[q[8:10] / 0.003, q[10] / 0.2]
    fun = lambda q: np.concatenate(
        [nearest(uv, cams[k[:3]].project(ring(q) * sd(k))).ravel() for k, uv in obs.items()] + [wish(q)]
    )
    q = least_squares(
        fun,
        np.r_[c, 0, 0, 0, 0.16, 0.105, 0, 0, 0],
        loss='soft_l1',
        x_scale=np.r_[0.01, 0.01, 0.01, 0.05, 0.05, 0.05, 0.01, 0.01, 0.002, 0.002, 0.1],
    ).x
    rough = np.abs(fun(q)[:-3]).mean()
    gray = {k: cv2.GaussianBlur(cv2.imread(ref_image(k[:3]), 0).astype(np.float32), (0, 0), 0.7) for k in obs}
    for reach in (4.0, 3.0, 2.5, 2.0, 2.0):
        hit = {k: ridge(gray[k], cams[k[:3]].project(ring(q) * sd(k)), reach) for k in obs}
        fun = lambda q: np.concatenate(
            [(nearest(uv, cams[k[:3]].project(ring(q) * sd(k))) * wt[:, None]).ravel() for k, (uv, wt) in hit.items()]
            + [wish(q)]
        )
        q = least_squares(
            fun,
            q,
            loss='soft_l1',
            f_scale=0.5,
            x_scale=np.r_[0.01, 0.01, 0.01, 0.05, 0.05, 0.05, 0.01, 0.01, 0.002, 0.002, 0.1],
        ).x
    miss = {
        k: float(
            np.average(np.linalg.norm(nearest(uv, cams[k[:3]].project(ring(q) * sd(k))), axis=1), weights=wt + 1e-6)
        )
        for k, (uv, wt) in hit.items()
    }
    return ring(q), q, rough, miss


def dome_frame():
    """headlamp outline [240, 3], its centre and the axes long (up and back), short (outwards), normal (up and forward)"""
    h = resample(Curves()['head'], 240, closed=True)
    c = h.mean(0)
    w = np.linalg.svd(h - c)[2]
    w = w * np.sign([w[0] @ [0, 1, 1], w[1] @ [1, 0, 0], 1])[:, None]
    w[2] = np.cross(w[0], w[1]) * np.sign(np.cross(w[0], w[1]) @ [0, 1, -1])
    return h, c, w


def dome(q, rho, h, c, w):
    """points of the clear cover above the outline points h [n, 3]: rho [m] or [m, n] from the middle (0) to the outline (1) -> [m, n, 3]. q: height, fullness, lean along the long and the short axis"""
    d = h - c
    out = d @ w[2]
    flat = d - out[:, None] * w[2]
    rho = np.asarray(rho, float)
    rho = rho[:, None] if rho.ndim == 1 else rho
    a, b = (flat @ w[0]) / 0.2, (flat @ w[1]) / 0.12
    return (
        c
        + rho[..., None] * flat
        + (rho**2 * out + q[0] * (1 - rho ** q[1]) * (1 + rho * (q[2] * a + q[3] * b)))[..., None] * w[2]
    )


def fit_dome():
    """height and fullness of the cover from its silhouettes -> (q, miss per view in pixels)"""
    import cv2
    from scipy.optimize import least_squares

    cams = cameras()
    f = dome_frame()
    rho = np.linspace(0, 1, 30)
    sd = lambda k: np.array([-1.0, 1, 1]) if k[3] == 'L' else np.ones(3)

    def view(q, k):
        hull = (
            cv2.convexHull(cams[k[:3]].project((dome(q, rho, *f) * sd(k)).reshape(-1, 3)).astype(np.float32))
            .reshape(-1, 2)
            .astype(float)
        )
        return np.array(
            [
                cv2.pointPolygonTest(hull.astype(np.float32).reshape(-1, 1, 2), (float(u), float(v)), True)
                for u, v in DOME[k]
            ]
        )

    fun = lambda q: np.concatenate([view(q, k) for k in DOME] + [[(q[1] - 2) / 0.5, q[2] / 0.3, q[3] / 0.3]])
    s = least_squares(fun, [0.043, 2.2, 0, 0], loss='soft_l1', x_scale=[0.01, 0.3, 0.1, 0.1], diff_step=1e-3)
    return s.x, {k: (round(float(np.abs(view(s.x, k)).mean()), 2), round(float(view(s.x, k).mean()), 2)) for k in DOME}


def main():
    os.makedirs(OUT, exist_ok=True)
    s = solve()
    s.update(solve(DRL))
    b, q, rough, miss = bezel()
    dq, dm = fit_dome()
    print('dome: height %.1f mm, fullness %.2f, lean %.2f %.2f' % (dq[0] * 1000, *dq[1:]), dm)
    for n, (p, e, k) in s.items():
        print('%-12s %7.4f %7.4f %8.4f   miss %.1f px in %d views' % (n, *p, e, k))
    print(
        'bezel: centre',
        np.round(q[:3], 4),
        'half axes',
        np.round(q[6:8], 4),
        'normal',
        np.round((rodrigues(q[3:6]) @ FRAME)[2], 3),
        'bend',
        np.round(q[8:10], 4),
        'square',
        round(q[10], 2),
        '| first fit %.1f px, refined' % rough,
        {k: round(v, 2) for k, v in miss.items()},
        'px',
    )
    print(
        '   lowest',
        np.round(b[b[:, 1].argmin()], 4),
        'highest',
        np.round(b[b[:, 1].argmax()], 4),
        'inner',
        np.round(b[b[:, 0].argmin()], 4),
        'outer',
        np.round(b[b[:, 0].argmax()], 4),
    )
    json.dump(
        dict(points={n: p.tolist() for n, (p, _, _) in s.items()}, bezel=np.round(b, 5).tolist(), dome=dq.tolist()),
        open(os.path.join(OUT, 'read.json'), 'w'),
    )


if __name__ == '__main__':
    main()
