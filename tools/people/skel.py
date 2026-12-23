"""Skeletons and body measurements. Metres, engine axes (x = the figure's right, y up, -z forward). Two poses: the pattern pose, in which bodies and clothes are modelled
(arms 30 degrees off the body, square shoulders), and the rest pose of the finished meshes, in which people stand around (arms hanging, shoulders settled).
Numbers follow published anthropometry (stature 1.76 m male, 1.64 m female; children use the smaller body): joint heights, breadths, depths and girths."""

import numpy as np

JOINTS = [
    'hips',
    'spine',
    'waist',
    'chest',
    'neck',
    'head',
    'clavL',
    'armL',
    'foreL',
    'handL',
    'fingL',
    'clavR',
    'armR',
    'foreR',
    'handR',
    'fingR',
    'thighL',
    'shinL',
    'footL',
    'toeL',
    'thighR',
    'shinR',
    'footR',
    'toeR',
    'flapFL',
    'flapFR',
    'flapBL',
    'flapBR',
]
PARENT = [-1, 0, 1, 2, 3, 4, 3, 6, 7, 8, 9, 3, 11, 12, 13, 14, 0, 16, 17, 18, 0, 20, 21, 22, 0, 0, 0, 0]
J = {n: i for i, n in enumerate(JOINTS)}
ARM, SAG, HANG = np.radians(
    [30, 6, 21]
)  # arms off the body on the pattern; from there to the rest pose: shoulder blades sink, arms come down
LIMB = ('arm', 'fore', 'hand', 'fing')


def _arm(sh, up, fo, ha, fl=np.radians(13)):
    """shoulder, elbow, wrist, knuckles, finger tips for the right side"""
    d = np.array([np.sin(ARM), -np.cos(ARM), 0.02])
    d /= np.linalg.norm(d)
    a2 = ARM * 0.9
    e = np.array([np.sin(a2) * np.cos(fl), -np.cos(a2) * np.cos(fl), -np.sin(fl)])
    a3 = ARM * 0.72
    h = np.array([np.sin(a3) * np.cos(fl * 1.15), -np.cos(a3) * np.cos(fl * 1.15), -np.sin(fl * 1.15)])
    s = np.asarray(sh, float)
    el = s + d * up
    w = el + e * fo
    return s, el, w, w + h * ha * 0.5, w + h * ha


class Body:
    """All measurements of one base body. `torso` rows: y, half width, front, back, z centre, exponent. Limb rows: fraction, side, front, back radius."""

    def __init__(
        s, name, H, hip, spine, waist, chest, neck, head, crown, chin, clav, arm, hand, leg, torso, armr, legr, **kw
    ):
        s.name, s.H, s.crown, s.chin = name, H, crown, chin
        s.torso, s.armr, s.legr = torso, armr, legr
        s.__dict__.update(kw)
        sh, el, wr, kn, tip = _arm(arm[0], arm[1], arm[2], hand)
        s.tip = tip
        th, sh_, an, ba, te = [np.array(p, float) for p in leg]
        s.toe_end = te
        j = {
            'hips': hip,
            'spine': spine,
            'waist': waist,
            'chest': chest,
            'neck': neck,
            'head': head,
            'clavR': clav,
            'armR': sh,
            'foreR': el,
            'handR': wr,
            'fingR': kn,
            'thighR': th,
            'shinR': sh_,
            'footR': an,
            'toeR': ba,
            'flapFR': (th[0] * 0.9, th[1] + 0.02, th[2] - 0.06),
            'flapBR': (th[0] * 0.9, th[1] + 0.02, th[2] + 0.07),
        }
        s.j = {}
        for k, v in j.items():
            v = np.array(v, float)
            s.j[k] = v
            if k.endswith('R'):
                s.j[k[:-1] + 'L'] = v * [-1, 1, 1]
        s.low = float(s.sink(sh[1], sh[2]))
        s.fall = np.array(
            [s.low if n[:-1] in LIMB else s.sink(*s.j[n][1:]) if n[:4] in ('neck', 'clav') else 0 for n in JOINTS]
        )
        s.turn, s.pos = [], np.array([s.j[n] for n in JOINTS])
        s.pos[:, 1] -= s.fall
        for i, n in enumerate(JOINTS):
            a = (SAG if n[:4] == 'clav' else HANG if n[:-1] in LIMB else 0) * (-1 if n[-1] == 'R' else 1)
            s.turn.append(np.array([[np.cos(a), -np.sin(a), 0], [np.sin(a), np.cos(a), 0], [0, 0, 1]]))
            if n[:-1] in LIMB:
                p = PARENT[i]
                s.pos[i] = s.pos[p] + s.turn[p] @ (s.j[n] - s.j[JOINTS[p]] - [0, s.fall[i] - s.fall[p], 0])

    def sink(s, y, z):
        """the pattern body (`j`) has a short neck. At rest (`pos`, `turn`) everything around the neck sits lower by this much (half in front), the arms by `low`, the head stays"""
        k = s.H / 1.76
        t = np.clip((y - s.j['neck'][1] + 0.118 * k) / (0.16 * k), 0, 1)
        f = np.clip((0.01 - z) / 0.08, 0, 1)
        return s.drop * t * t * (3 - 2 * t) * (1 - 0.5 * f * f * (3 - 2 * f))

    def slope(s, P):
        """rest pose: the shoulders fall off from the neck to the arms instead of standing square, the same for all layers"""
        k = s.H / 1.76
        st = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
        x, y = np.abs(P[:, 0]) / k, (P[:, 1] - s.pos[J['armR']][1]) / k
        h = np.maximum(y, 0) ** 2 / (np.maximum(y, 0) + 0.05) * k * (1 - st(0.10, 0.20, y))
        X = P.copy()
        X[:, 1] -= 0.72 * h * st(0.06, 0.19, x)
        X[:, 0] -= np.sign(P[:, 0]) * st(0.13, 0.25, x) * (0.50 * h + 0.022 * k * st(-0.12, 0.02, y))
        return X

    def arm(s, side=1):
        m = np.array([side, 1, 1])
        return [s.j['armR'] * m, s.j['foreR'] * m, s.j['handR'] * m]

    def leg(s, side=1):
        m = np.array([side, 1, 1])
        return [s.j['thighR'] * m, s.j['shinR'] * m, s.j['footR'] * m]


M = Body(
    'M',
    1.76,
    hip=(0, 0.965, 0.005),
    spine=(0, 1.045, 0.03),
    waist=(0, 1.165, 0.03),
    chest=(0, 1.31, 0.035),
    neck=(0, 1.478, 0.038),
    head=(0, 1.60, 0.004),
    crown=1.76,
    chin=1.528,
    clav=(0.022, 1.437, -0.012),
    arm=((0.176, 1.432, 0.012), 0.296, 0.256),
    hand=0.186,
    leg=(
        (0.088, 0.925, -0.003),
        (0.097, 0.498, -0.004),
        (0.100, 0.082, 0.036),
        (0.112, 0.024, -0.098),
        (0.118, 0.022, -0.166),
    ),
    torso=[
        (0.80, 0.150, 0.080, 0.100, 0.010, 2.2),
        (0.86, 0.172, 0.090, 0.112, 0.010, 2.3),
        (0.93, 0.173, 0.100, 0.112, 0.008, 2.4),
        (1.03, 0.160, 0.112, 0.088, 0.002, 2.5),
        (1.12, 0.150, 0.110, 0.083, 0.002, 2.5),
        (1.22, 0.160, 0.112, 0.098, 0.004, 2.5),
        (1.31, 0.172, 0.116, 0.106, 0.008, 2.5),
        (1.39, 0.168, 0.095, 0.098, 0.012, 2.4),
        (1.44, 0.125, 0.062, 0.074, 0.018, 2.2),
        (1.475, 0.075, 0.052, 0.055, 0.022, 2.0),
    ],
    armr=[
        (0, 0.050, 0.055, 0.055),
        (0.14, 0.052, 0.054, 0.055),
        (0.32, 0.046, 0.051, 0.049),
        (0.48, 0.040, 0.043, 0.042),
        (0.536, 0.040, 0.039, 0.042),
        (0.63, 0.0445, 0.043, 0.043),
        (0.78, 0.037, 0.036, 0.035),
        (0.92, 0.029, 0.025, 0.025),
        (1, 0.029, 0.021, 0.021),
    ],
    legr=[
        (0, 0.088, 0.086, 0.092),
        (0.12, 0.088, 0.089, 0.093),
        (0.30, 0.078, 0.083, 0.078),
        (0.43, 0.063, 0.069, 0.064),
        (0.507, 0.056, 0.061, 0.056),
        (0.56, 0.053, 0.050, 0.057),
        (0.67, 0.056, 0.046, 0.069),
        (0.79, 0.046, 0.040, 0.053),
        (0.91, 0.034, 0.035, 0.040),
        (1, 0.034, 0.037, 0.040),
    ],
    neckr=(0.060, 0.056),
    pec=((0.080, 1.300, -0.066), (0.090, 0.070, 0.046)),
    glute=((0.080, 0.885, 0.062), (0.088, 0.098, 0.078)),
    delt=((0.186, 1.416, 0.012), (0.056, 0.078, 0.060)),
    bust=None,
    foot=(0.268, 0.100),
    drop=0.060,
)

F = Body(
    'F',
    1.64,
    hip=(0, 0.905, 0.005),
    spine=(0, 0.98, 0.028),
    waist=(0, 1.09, 0.026),
    chest=(0, 1.222, 0.032),
    neck=(0, 1.376, 0.036),
    head=(0, 1.492, 0.004),
    crown=1.64,
    chin=1.422,
    clav=(0.020, 1.336, -0.010),
    arm=((0.152, 1.330, 0.012), 0.272, 0.232),
    hand=0.170,
    leg=(
        (0.086, 0.862, -0.003),
        (0.084, 0.463, -0.006),
        (0.082, 0.076, 0.034),
        (0.092, 0.022, -0.088),
        (0.096, 0.020, -0.150),
    ),
    torso=[
        (0.74, 0.150, 0.080, 0.098, 0.010, 2.2),
        (0.80, 0.176, 0.088, 0.112, 0.012, 2.3),
        (0.87, 0.178, 0.096, 0.112, 0.012, 2.4),
        (0.96, 0.156, 0.098, 0.090, 0.006, 2.4),
        (1.05, 0.131, 0.090, 0.080, 0.004, 2.4),
        (1.13, 0.138, 0.092, 0.086, 0.004, 2.4),
        (1.22, 0.148, 0.096, 0.090, 0.006, 2.4),
        (1.29, 0.144, 0.080, 0.086, 0.010, 2.3),
        (1.34, 0.108, 0.054, 0.066, 0.016, 2.2),
        (1.372, 0.064, 0.044, 0.048, 0.022, 2.0),
    ],
    armr=[
        (0, 0.043, 0.047, 0.048),
        (0.14, 0.045, 0.046, 0.049),
        (0.32, 0.040, 0.043, 0.043),
        (0.48, 0.035, 0.037, 0.037),
        (0.54, 0.035, 0.034, 0.037),
        (0.63, 0.038, 0.037, 0.037),
        (0.78, 0.032, 0.031, 0.030),
        (0.92, 0.025, 0.0215, 0.0215),
        (1, 0.0255, 0.0185, 0.0185),
    ],
    legr=[
        (0, 0.090, 0.086, 0.094),
        (0.12, 0.091, 0.089, 0.095),
        (0.30, 0.078, 0.082, 0.079),
        (0.43, 0.061, 0.066, 0.063),
        (0.508, 0.053, 0.057, 0.054),
        (0.56, 0.050, 0.047, 0.055),
        (0.67, 0.053, 0.043, 0.064),
        (0.79, 0.043, 0.037, 0.049),
        (0.91, 0.031, 0.032, 0.036),
        (1, 0.031, 0.033, 0.037),
    ],
    neckr=(0.050, 0.047),
    pec=((0.066, 1.215, -0.056), (0.072, 0.062, 0.040)),
    glute=((0.082, 0.825, 0.064), (0.090, 0.095, 0.078)),
    delt=((0.160, 1.316, 0.012), (0.047, 0.068, 0.052)),
    bust=((0.070, 1.165, -0.070), (0.066, 0.070, 0.056)),
    foot=(0.240, 0.090),
    drop=0.056,
)
BODIES = {'M': M, 'F': F}
