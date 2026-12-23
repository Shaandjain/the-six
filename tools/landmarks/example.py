"""Worked example and self-test of the landmark toolkit: a small stone hall that uses every building block once.
.cache/venv/bin/python tools/landmarks/example.py      ->  lab/landmarks.html?groups=example&ctx=none&at=example"""

from common import *

b = Landmark('example', 'Example hall', group='example', at=(0, 0, 0), yaw=10, near=300, ao=4)
stone = fin('limestone', '#b9ad97', block=(1.2, 0.6), joint=0.012, streaks=0.4)
base = fin('granite', '#6f6b66', block=(1.6, 0.8), joint=0.012)
bronze = fin('metal_dark', '#3a3128')
roof = fin('copper', '#5f9a80', rib=0.6, rib_shape=2, rib_slope=0.7)
slate = fin('roof_membrane', '#4a4b4c')
glass = glazing(grid=(1.0, 1.4), frame='#2a241d', frame_w=0.05, reflect=0.4, room=3, lit=1.4)
office = windows(
    stone, grid=(3.0, 3.6), win=(1.5, 2.1), sill=0.9, reveal=0.25, mull=(2, 2), mull_w=0.05, frame='#2a241d', room=1
)
b.channel('sign', (6.0, 5.2, 4.0), on='neon')
b.channel('screen', (12, 12, 12), on='always')
b.channel('lamp', '#ffd9a0', nits=900, on='street')
W, D, H = 24.0, 14.0, 9.0


def bay():  # one bay is modelled once and pasted
    b.wall(
        (-2, 0),
        (2, 0),
        1.2,
        7.2,
        stone,
        [Opening(1.0, 1.6, 2.0, 5.0, arch=1.0, depth=0.35, glass=glass, frame=bronze, mull=(2, 3), sill=stone)],
    )
    b.lathe(
        [(0.36, 1.2), (0.36, 1.35), (0.28, 1.45), (0.24, 6.6), (0.34, 6.9), (0.34, 7.2)],
        stone,
        seg=16,
        cx=-2.0,
        cz=0.45,
    )


with b.part('hall', 0):
    b.prism(rect(-W / 2 - 0.15, -D / 2 - 0.15, W / 2 + 0.15, D / 2 + 0.15), 0, 1.2, base, top=stone)
    m = b.capture(bay)
    for i in range(6):
        b.paste(m, x=-W / 2 + 2 + 4 * i, z=D / 2)
    b.wall((W / 2, D / 2), (W / 2, -D / 2), 1.2, 7.2, office)
    b.wall((W / 2, -D / 2), (-W / 2, -D / 2), 1.2, 7.2, office)
    b.wall((-W / 2, -D / 2), (-W / 2, D / 2), 1.2, 7.2, office)
    b.cornice(
        rect(-W / 2, -D / 2, W / 2, D / 2),
        7.2,
        [(0, 0), (0.12, 0), (0.2, 0.3), (0.7, 0.45), (0.7, 0.7), (0.8, 0.75), (0.8, 0.95), (0, 0.95)],
        stone,
    )
    b.prism(rect(-W / 2, -D / 2, W / 2, D / 2), 8.15, H, stone)
    e, r = 0.4, 3.2
    X, Z = W / 2 + e, D / 2 + e  # hipped copper roof
    for q in (
        [(-X, H, Z), (X, H, Z), (X - Z, H + r, 0), (-X + Z, H + r, 0)],
        [(X, H, -Z), (-X, H, -Z), (-X + Z, H + r, 0), (X - Z, H + r, 0)],
        [(X, H, Z), (X, H, -Z), (X - Z, H + r, 0)],
        [(-X, H, -Z), (-X, H, Z), (-X + Z, H + r, 0)],
    ):
        b.poly(q, roof, up=(0, 1, 0))
    with b.at(z=D / 2 + 0.8, y=7.5):
        b.text('EXAMPLE HALL', sign('sign'), size=0.55, depth=0.08, font='Cinzel', weight=700, side=bronze)
    with b.at(x=16, z=4, yaw=-25):
        b.box((-2, 1, -0.15), (2, 3.2, 0), bronze)
        b.quad(
            (-1.9, 1.1, 0.01),
            (1.9, 1.1, 0.01),
            (1.9, 3.1, 0.01),
            (-1.9, 3.1, 0.01),
            fin('metal_dark', kind='screen', channel='screen', grid=(3.8, 2.0), joint=0.02),
            uv=[(0, 0), (3.8, 0), (3.8, 2), (0, 2)],
        )
        b.tube([(-1.5, 0, -0.1), (-1.5, 1, -0.1)], 0.06, bronze)
        b.tube([(1.5, 0, -0.1), (1.5, 1, -0.1)], 0.06, bronze)
    b.tube(
        [
            (-W / 2, 0, D / 2 + 3),
            (-W / 2, 3.5, D / 2 + 3),
            (-W / 2 + 0.8, 4.1, D / 2 + 3),
            (-W / 2 + 1.6, 3.7, D / 2 + 3),
        ],
        0.05,
        bronze,
        caps=True,
    )
with b.part('fence', 0, surface='landmark_cut', shadow=True):  # pickets by coverage: joint = bar width, block = spacing
    b.quad(
        (-W / 2, 0, D / 2 + 5),
        (W / 2, 0, D / 2 + 5),
        (W / 2, 1.1, D / 2 + 5),
        (-W / 2, 1.1, D / 2 + 5),
        fin('metal_dark', '#151515', block=(0.14, 1.04), joint=0.03),
        uv=[(0, 0), (W, 0), (W, 1.1), (0, 1.1)],
    )
with b.part('canopy', 0, surface='landmark_clear'):
    b.quad(
        (-4, 3.3, D / 2 + 2.6),
        (4, 3.3, D / 2 + 2.6),
        (4, 3.9, D / 2 + 0.5),
        (-4, 3.9, D / 2 + 0.5),
        glazing(grid=(1.0, 0), opacity=0.25),
    )
with b.part('hall', 1):
    b.prism(rect(-W / 2, -D / 2, W / 2, D / 2), 0, H, office, top=slate)
    b.box((-X + Z, H, -0.5), (X - Z, H + r, 0.5), roof)
b.flood((-6, 0.3, D / 2 + 4), (0, 0.6, -1), 900, 25)
b.flood((6, 0.3, D / 2 + 4), (0, 0.6, -1), 900, 25)
b.spark((-W / 2 + 1.6, 3.62, D / 2 + 3), 'lamp', 0.12)
b.light('spot', (-W / 2 + 1.6, 3.6, D / 2 + 3), '#ffd9a0', 300, 9, channel='lamp')
b.collide(rect(-W / 2, -D / 2, W / 2, D / 2), 0, H)
b.save()
