"""Cameras of the lamp close-ups that the measuring kit has not solved (.cache/car/study/hi/<id>_1920.jpg): fitted to the measured curves and points, from readings in pixels of those files.
.cache/venv/bin/python tools/car/parts/lights_cams.py [id ...]      solves, prints the misses and writes .cache/car/parts/lights/cams.json"""

import json, os, sys
import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from common import *

HI, OUT = path('.cache', 'car', 'study', 'hi'), path('.cache', 'car', 'parts', 'lights')
# start: azimuth (0 = ahead of the nose, 90 = right side of the car), height of the camera, distance, focal length in
# pixels, target. Lines: curve, side, readings on it, their accuracy in pixels
SHOTS = {
    '193': dict(
        size=(1920, 1086),
        start=(
            -28,
            1.7,
            9,
            5000,
            (-0.2, 0.6, -1.0),
            # running lights on, daylight. The far lamp is left out: its visible outline is the clear dome, not the paint
            # edge
        ),
        lines=[
            (
                'head',
                'L',
                [
                    (1037.6, 568.5),
                    (1048, 541),
                    (1063.6, 531.9),
                    (1192.9, 454.7),
                    (1216, 470.1),
                    (1229.5, 489.4),
                    (1235.7, 512.6),
                    (1233.4, 535.7),
                    (1224.7, 555),
                    (1210.2, 572.4),
                    (1190.9, 587.8),
                    (1167.8, 601.3),
                    (1142.7, 611.9),
                    (1115.7, 618.6),
                    (1090.6, 619.2),
                    (1067.5, 610.9),
                    (1050.1, 597.4),
                    (1040.5, 583.9),
                ],
                1,
            ),
            ('hood_front', 'R', [(384, 612), (492, 624), (615, 631)], 3),
            ('hood_front', 'L', [(738, 636), (838, 636)], 3),
            (
                'seam_front',
                'L',
                [(914, 635.8), (971.9, 638), (1080, 638), (1158, 635.4), (1233, 626), (1300, 615.5)],
                1.5,
            ),
            ('drl', 'L', [(934.3, 730.7), (990.3, 728.1), (1046.3, 727)], 2),
            (
                'intake',
                'L',
                [
                    (1635.2, 396.3),
                    (1641.5, 381.4),
                    (1658.3, 375.1),
                    (1677, 383.3),
                    (1684.4, 407.5),
                    (1683.7, 441.1),
                    (1677, 478.5),
                    (1667.6, 504.6),
                    (1654.6, 523.3),
                    (1645.2, 524.4),
                    (1640, 508.3),
                    (1640, 467.3),
                    (1638.5, 429.9),
                ],
                2,
            ),
            ('door_front', 'L', [(1397, 411.3), (1415.7, 448.6), (1430.6, 497.1), (1439.9, 538.2)], 2),
            (
                'door_rear',
                'L',
                [(1594.9, 407.5), (1606, 444.9), (1606.8, 485.9), (1598.6, 541.9), (1583.6, 597.9), (1563.1, 661.4)],
                2,
            ),
        ],
        points=[
            ('crest', 'R', (624, 592), 3),
            ('tow_f', 'R', (370.5, 691.7), 3),
            ('hub_f', 'L', (1353, 746), 6),
            ('hub_r', 'L', (1727, 640), 6),
        ],
    ),
    '091': dict(
        size=(1920, 1440),
        start=(165, 1.25, 1.7, 1390, (0.35, 0.75, 2.0)),  # right tail lamp from close by, tail light on
        lines=[
            (
                'lamp_up',
                'R',
                [
                    (950, 830.6),
                    (1071.3, 838.5),
                    (1192.5, 844.8),
                    (1313.7, 847.9),
                    (1435, 846.2),
                    (1556.2, 839.1),
                    (1640, 831),
                    (1701.7, 823.3),
                    (1762.4, 815.5),
                    (1798.7, 810.6),
                    (1835, 805.5),
                ],
                1.5,
            ),
            (
                'lamp_low',
                'R',
                [
                    (950, 953.1),
                    (990, 958.5),
                    (975.5, 990.1),
                    (977.3, 1003.4),
                    (986.4, 1024.6),
                    (1001.5, 1039.8),
                    (1028.8, 1051.9),
                    (1071.3, 1059.2),
                    (1131.9, 1064.6),
                    (1192.5, 1067.1),
                    (1253.1, 1067.7),
                    (1313.7, 1066.5),
                    (1374.4, 1063.4),
                    (1435, 1058),
                    (1495.6, 1051.3),
                    (1556.2, 1042.8),
                    (1616.9, 1033.1),
                    (1677.5, 1019.2),
                    (1738.1, 999.2),
                    (1774.5, 979.2),
                    (1804.8, 951.9),
                    (1826, 924.6),
                    (1840, 888.2),
                    (1847.2, 848.8),
                ],
                2,
            ),
            (
                'lidseam',
                'R',
                [
                    (1283.6, 588.5),
                    (1304, 592.5),
                    (1326.3, 602.6),
                    (1352.3, 615.6),
                    (1378.3, 628.6),
                    (1404.3, 642.3),
                    (1437.7, 658.3),
                    (1474.9, 673.1),
                    (1508.3, 688),
                    (1538, 704.7),
                    (1571.4, 727),
                    (1593.7, 745.6),
                    (1612.3, 766),
                    (1629, 786.4),
                    (1636.4, 799.4),
                    (1642, 827.3),
                ],
                1.5,
            ),
            ('duck_edge', 'L', [(180, 587), (300, 591.2)], 4),
            ('duck_edge', 'R', [(660, 621.8), (780, 630.8), (900, 641)], 4),
            (
                'panel_rear',
                'R',
                [(780, 608), (900, 612.8), (1020, 615.2), (1200, 612.6), (1222.3, 604.4), (1246.4, 591.4)],
                3,
            ),
            ('seam_rear', 'R', [(1860, 801), (1885, 796), (1918, 789.6)], 3),
            ('dlo', 'R', [(1650, 333), (1622, 375), (1617, 425), (1635, 480), (1680, 515), (1730, 533)], 5),
        ],
        points=[],
    ),
    '106': dict(
        size=(1920, 942),
        start=(152, 1.75, 7, 2600, (0, 0.7, 1.2)),  # whole tail in daylight, braking
        lines=[
            ('lamp_up', 'L', [(311.6, 395), (370.6, 403), (455, 412.5)], 2),
            ('lamp_up', 'R', [(680, 430.4), (792.5, 435.4), (905, 438), (1000.6, 438), (1080, 435)], 2),
            ('lamp_low', 'L', [(455, 446.4), (291.9, 442.5), (314.4, 450.9), (336.9, 451.5), (350.9, 445.3)], 2),
            (
                'lamp_low',
                'R',
                [
                    (680, 463.3),
                    (790, 470.5),
                    (809.4, 477.4),
                    (815, 487.5),
                    (834.7, 493.7),
                    (865.6, 495.9),
                    (905, 494.8),
                    (961.3, 492),
                    (1017.5, 486.4),
                    (1056.9, 477.4),
                    (1079.4, 462.2),
                    (1090.6, 445.3),
                ],
                2,
            ),
            (
                'lidseam',
                'R',
                [
                    (894.4, 357.3),
                    (916.3, 364.7),
                    (938.1, 376.5),
                    (960, 387.9),
                    (977.5, 397.5),
                    (990.6, 408.4),
                    (997.2, 419.4),
                    (1001.6, 436.9),
                ],
                1.5,
            ),
            ('panel_rear', 'L', [(435, 341.5), (505, 346.3), (592.5, 354.6)], 2),
            ('panel_rear', 'R', [(680, 361.6), (767.5, 367.3), (811.3, 369.9), (855, 370.4), (879.1, 366)], 2),
            ('duck_edge', 'L', [(417.5, 355.1), (505, 359.9)], 3),
            ('duck_edge', 'R', [(680, 372.1), (767.5, 378.7)], 3),
            (
                'reflector',
                'R',
                [(861, 647), (905, 647.5), (960, 646.5), (1012, 645), (1021, 661), (960, 665), (905, 667)],
                2.5,
            ),
            (
                'endplate',
                'R',
                [
                    (996, 160),
                    (1010, 149),
                    (1050, 152),
                    (1090, 160),
                    (1103, 185),
                    (1111, 215),
                    (1075, 250),
                    (1055, 246),
                    (1030, 218),
                    (1000, 180),
                ],
                3,
            ),
        ],
        points=[('hub_r', 'R', (1236, 630), 6)],
    ),
    '092': dict(
        size=(1920, 1440),
        start=(168, 1.4, 1.3, 1400, (0.1, 0.8, 1.95)),  # letters, light bar and brake lamp in the lid
        lines=[
            ('lamp_up', 'L', [(0, 705.6), (120, 741.6), (240, 768), (360, 790.8), (480, 810), (600, 826.8)], 2),
            (
                'lamp_up',
                'R',
                [
                    (840, 856.8),
                    (960, 870),
                    (1080, 879.6),
                    (1200, 886.8),
                    (1320, 891.6),
                    (1440, 894),
                    (1560, 895.2),
                    (1680, 894),
                    (1800, 890.4),
                    (1910, 883.8),
                ],
                2,
            ),
            ('lamp_low', 'L', [(10, 801), (120, 834), (204, 858)], 4),
            ('lamp_low', 'R', [(1440, 1027.2), (1560, 1029), (1680, 1028.4), (1800, 1023.6)], 4),
            ('panel_rear', 'L', [(601.8, 448), (800, 459.1)], 3),
            (
                'panel_rear',
                'R',
                [(1000.6, 470.2), (1200, 477.8), (1400.6, 480.6), (1560, 480.6), (1700, 477), (1800, 457)],
                3,
            ),
            ('duck_edge', 'L', [(246, 563.7), (492, 594.5)], 5),
            ('duck_edge', 'R', [(984.6, 642.5), (1230.8, 657.2), (1476.9, 665.8)], 5),
        ],
        points=[],
    ),
}


def residuals(q, shot, C, P, full=False):
    W, H = shot['size']
    cam = Cam(np.exp(q[6]), W / 2 + q[8] * W, H / 2 + q[9] * W, W, H, rodrigues(q[:3]) @ shot['R0'], q[3:6], q[7])
    out, rep = [], []
    for n, sd, uv, s in shot['lines']:
        p = resample(C[n, sd] if sd == 'L' else C[n], 400, closed=C.closed(n))
        a = cam.project(p)
        b = np.roll(a, -1, 0) if C.closed(n) else a[1:]
        a = a if C.closed(n) else a[:-1]
        uv = np.array(uv, float)
        d = b - a
        t = np.clip(((uv[:, None] - a) * d).sum(-1) / np.maximum((d * d).sum(-1), 1e-9), 0, 1)
        e = uv[:, None] - (a + d * t[..., None])
        j = np.linalg.norm(e, axis=-1).argmin(1)
        e = e[np.arange(len(uv)), j]
        out.append((e / s).ravel())
        rep.append((n + sd, np.linalg.norm(e, axis=1).mean()))
    for n, sd, uv, s in shot['points']:
        e = cam.project(P[n, sd] if sd == 'L' else P[n])[0] - uv
        out.append(e / s)
        rep.append((n + sd, np.linalg.norm(e)))
    return (
        (cam, rep)
        if full
        else np.concatenate(
            out + [[q[7] / shot.get('k', 0.05), q[8] / shot.get('pp', 0.15), q[9] / shot.get('pp', 0.15)]]
        )
    )  # weak wishes: little distortion, optical axis near the middle


def solve(name):
    from scipy.optimize import least_squares

    C, P, S = Curves(), Points(), dict(SHOTS[name])
    best = None
    az0, h, dist, f, tgt = S['start']
    for az in (az0 - 10, az0, az0 + 10):
        for k in (0.6, 1, 1.5, 2.2):
            a = np.radians(az)
            t = np.array(tgt, float)
            c = np.array([np.sin(a) * dist * k, h, -np.cos(a) * dist * k]) * [1, 1, 1] + [t[0], 0, t[2]]
            d = (t - c) / np.linalg.norm(t - c)
            r = np.cross(d, [0, 1, 0])
            r /= np.linalg.norm(r)
            S['R0'] = np.stack([r, np.cross(d, r), d])
            s = least_squares(
                residuals,
                np.r_[0, 0, 0, c, np.log(f * k), 0, 0, 0],
                args=(S, C, P),
                loss='soft_l1',
                x_scale=np.r_[0.05, 0.05, 0.05, 0.3, 0.3, 0.3, 0.1, 0.05, 0.05, 0.05],
                max_nfev=400,
            )
            if best is None or s.cost < best[0]:
                best = (s.cost, s.x, S['R0'])
    S['R0'] = best[2]
    cam, rep = residuals(best[1], S, C, P, True)
    return cam, rep, best[0]


def cams(ids=None):
    """solved close-up cameras {id: Cam}, from the cache when it is there"""
    file = os.path.join(OUT, 'cams.json')
    if not os.path.exists(file):
        main([])
    return {
        k: Cam(v['f'], v['cx'], v['cy'], v['w'], v['h'], v['R'], v['C'], v['k1'], k)
        for k, v in json.load(open(file)).items()
        if not ids or k in ids
    }


def main(ids):
    file = os.path.join(OUT, 'cams.json')
    os.makedirs(OUT, exist_ok=True)
    done = json.load(open(file)) if ids and os.path.exists(file) else {}
    for k in ids or SHOTS:
        cam, rep, cost = solve(k)
        print(
            k,
            'f %.0f px, axis at %.0f %.0f, k1 %.3f, camera at %s, cost %.1f'
            % (cam.f, cam.cx, cam.cy, cam.k1, np.round(cam.C, 3), cost),
        )
        print('   ', ', '.join('%s %.1f' % r for r in rep), 'px')
        done[k] = dict(f=cam.f, cx=cam.cx, cy=cam.cy, w=cam.w, h=cam.h, k1=cam.k1, R=cam.R.tolist(), C=cam.C.tolist())
    json.dump(done, open(file, 'w'), indent=1)


if __name__ == '__main__':
    main(sys.argv[1:])
