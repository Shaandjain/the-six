"""Shared by the large vehicles (streetcar, buses, trucks): flat-sided bodies cut into colour bands, doors with moving leaves, a lit saloon with seats
and riders, lettering. Same drawing conventions as carbuild.py: (s, y) from the side, (x, y) from an end, points flagged 's' come from the side view."""

import numpy as np
from core import *
from core import _loops, _outward, _strip
from carbody import CarBody
from carbuild import Car, GAP, _polys, both, poly
import parts as pt

RED, WHITE = ('PAINT', (255, 255, 255)), ('PAINT2', (236, 237, 234))
INK, RUBBER, ALU = ('GLOSSBLACK', (15, 15, 16)), ('RUBBER', (16, 16, 17)), ('ALU', (170, 172, 175))
LIT = dict(lamp='CABINLIGHT')  # surfaces of a saloon glow with the ceiling lamps


class Coach(Car):
    """One smooth solid, cut in the side chart (long flat walls), nose0 / tail0 (upright, around the ends) and top / polar (roof)."""

    bodies = {}

    def __init__(self, name, p, lod, q, dims=None, ylow=0.24):
        self.b = b = Coach.bodies.get(name) or Coach.bodies.setdefault(name, CarBody(name, p, dims))
        self.p, self.lod, self.qs, self.q = p, lod, q, q[lod]
        self.L = b.L
        self.colors, self.clads, self.info = {}, {}, {}
        self.ylow = ylow

    def flat(self, m, ch, pg, mc, joints=(), off=0.0, gap=GAP, q=None, seeds=None, **k):
        """painted region; `joints` are the s positions of real gaps between panels, everything else is only a change of colour"""
        q = q or self.q
        mat, col = mc[:2]
        word = matword(mat, **(mc[2] if len(mc) > 2 else {}))
        if self.lod == 0 and len(joints):
            pg = pg.difference(unary_union([box(j - gap, -9, j + gap, 9) for j in joints]))
        pg = pg.buffer(
            0.0012 if self.lod == 0 else q.simp * 0.5, join_style='mitre'
        )  # colours overlap by a hair, so no crack can open between them
        J = np.asarray(joints if len(joints) else [-99.0])

        def edge(P, uv):
            near = np.min(np.abs(P[:, 2:3] - J[None, :]), 1) < gap * 1.6
            low = P[:, 1] < self.ylow
            return np.where(low, 0.06, np.where(near, 0.012, 0)), np.where(low, -0.02, 0.0045)

        for g in _polys(pg, 2e-4 if self.lod == 0 else 6e-3):
            panel(m, ch, g, q, word, col, offset=off, edge=edge if self.lod == 0 else None, seeds=seeds, **k)

    def pane(self, m, ch, pg, dark=False, off=-0.002, anim=None, q=None):
        """window: blended glass near the camera, an opaque dark pane that can glow at night further away"""
        q = q or self.q
        for g in _polys(pg, 4e-4):
            if self.lod:
                panel(m, ch, g, q, matword('GLASSOPAQUE', 'CABINLIGHT'), (12, 13, 14), offset=0.001)
            else:
                panel(
                    m,
                    ch,
                    g,
                    q,
                    matword('GLASSDARK' if dark else 'GLASS', **(anim or {})),
                    (26, 30, 30),
                    offset=off,
                    group='glass',
                )

    def door(self, m, s0, s1, y0, y1, leaves, idx, sign=1, rail=(212, 172, 40), glass0=0.10, plug=True):
        """leaves that open outward and slide along the wall; idx = row in the part table of the module. Built on the right wall."""
        w = (s1 - s0) / leaves
        ch = self.b.side
        for i in range(leaves):
            a, z = s0 + i * w + 0.005, s0 + (i + 1) * w - 0.005
            an = dict(wheel=idx, anim='DOORA' if (leaves == 2 and i == 0) or sign < 0 else 'DOORB')
            leaf = box(a, y0, z, y1)
            glass = fillet(box(a + 0.062, y0 + glass0, z - 0.062, y1 - 0.075), 0.045)
            panel(
                m,
                ch,
                leaf.difference(glass),
                self.q,
                matword('GLOSSBLACK', **an),
                (20, 20, 21),
                offset=0.003,
                edge=lambda P, uv: (0.032, 0),
            )
            self.pane(m, ch, glass, off=0, anim=an)
            for sx, c in ((a + 0.10 if i else z - 0.10, rail),):
                P, N = ch.lift([[sx, y0 + 0.75], [sx, y0 + 1.75]])
                sweep(m, P - N * 0.07, circle(0.014, 5), matword('BLACK', **an), c, up=(0, 0, 1))
            if leaves == 1 or i == 0:
                e = z if leaves == 2 else a
                P, N = ch.lift([[e - 0.004, y0 + 0.02], [e - 0.004, y1 - 0.02]])
                sweep(
                    m, P + N * 0.003, rrect(0.006, 0.010, 0.003, 1), matword('RUBBER', **an), (12, 12, 13), up=(0, 0, 1)
                )

    def walls(self, m, a, b, st, row, end_right=None):
        """Both side walls of one module between s = a and b. st: bands [(y0, y1, finish)], glass (y0, y1), door (y0, y1), line (y0, y1), roof (y, half width, finish), cut (polygon, wheel openings), wheels. row: joints, doors (right side only),
        left / right window spans, hop = windows with an opening upper light. Yields (is right side, mesh) so the caller can add to each wall before it is placed; the left one is drawn as if it were on the right and then mirrored."""
        lod, sd = self.lod, self.b.side
        y0, y1 = st['glass']
        cut = st.get('cut', Polygon())
        dy = st['door']
        for right in (True, False):
            E = Mesh()
            doors = row['doors'] if right else []
            J = [j for j in row['joints'] if a + 0.02 < j < b - 0.02]
            e = end_right if right and end_right else b
            D = (
                unary_union([box(p - 0.02, dy[0] - 0.04, q + 0.02, dy[1] + 0.04) for p, q, _ in doors])
                if doors
                else Polygon()
            )
            wins = row['right' if right else 'left']
            whole = box(a, 0, e, 9).difference(D).difference(cut)
            for lo, hi, mc in st['bands']:
                self.flat(E, sd, whole.intersection(box(a, lo, e, hi)), mc, J)
            band = whole.intersection(box(a, y0, e, y1))
            P = (
                unary_union([fillet(box(p, y0 + 0.075, q, y1 - 0.075), 0.045) for p, q in wins]).intersection(
                    box(a, 0, e, 9)
                )
                if wins
                else Polygon()
            )
            if lod == 0:
                self.flat(E, sd, band.difference(P), INK, J)
                self.pane(E, sd, P)
                for i in row.get('hop', ()):  # tilting upper light in a grey frame
                    if i < len(wins):
                        p, q = wins[i]
                        f = box(p + 0.10, y1 - 0.65, q - 0.10, y1 - 0.15)
                        self.flat(
                            E,
                            sd,
                            fillet(f, 0.03).difference(fillet(f.buffer(-0.028, join_style='mitre'), 0.02)),
                            ('BLACK', (62, 64, 67)),
                            off=0.004,
                        )
                for i, (p, q, n) in enumerate(doors):
                    self.door(E, p, q, dy[0], dy[1], n, i)
                    self.flat(
                        E,
                        sd,
                        box(p - 0.02, dy[0] - 0.04, q + 0.02, dy[1] + 0.04).difference(
                            box(p, dy[0] - 0.04, q, dy[1] + 0.02)
                        ),
                        RUBBER,
                        off=-0.004,
                    )
                    x = sd.lift([[p, dy[0] + 0.02]])[0][0, 0]
                    rbox(
                        E,
                        (x + 0.035, dy[0] - 0.028, (p + q) / 2),
                        (0.055, 0.014, (q - p) / 2 - 0.02),
                        matword('STEP'),
                        st.get('step', (120, 121, 122)),
                        0.005,
                    )
                lo, hi = st['line']
                self.flat(
                    E,
                    sd,
                    box(a, lo, e, hi).difference(P).difference(D).difference(cut),
                    ('CABIN', st.get('lining', (176, 177, 176)), LIT),
                    off=-0.055,
                    flip=True,
                )
            else:
                self.pane(E, sd, band)
                D.is_empty or self.pane(E, sd, D)
            if 'roof' in st:
                y, x, mc = st['roof']
                po, tp = self.b.polar, self.b.top
                k = max(3, int((b - a) / 0.7))
                self.flat(
                    E,
                    po,
                    poly(
                        np.concatenate(
                            [
                                self.b.move(tp, np.stack([np.linspace(a, b, k), np.full(k, x)], 1), po),
                                self.b.move(sd, np.stack([np.linspace(b, a, k), np.full(k, y)], 1), po),
                            ]
                        )
                    ),
                    mc,
                    J[1:2],
                )
            yield right, E
            m.extend(E) if right else m.extend(E, mirror=True, remap=swap_sides)

    def marker(self, m, s, y, r=0.030, col=(214, 96, 24), channel='MARKER'):
        if self.lod == 0:
            P, N = self.b.side.lift([[s, y]])
            lathe(m, [(r, -0.002), (r, 0.006), (0, 0.008)], 9, matword('LAMP', channel), col, c=P[0], axis=N[0])

    # ---- wheel openings and running gear
    def openings(self, axles, r, R, sq=1.0):
        a = np.linspace(-0.35, np.pi + 0.35, 40)
        return unary_union(
            [
                poly(
                    np.concatenate(
                        [
                            np.stack([s + np.cos(a) * R, r + np.sin(a) * R * sq], 1),
                            [[s - R * 0.94, -0.1], [s + R * 0.94, -0.1]],
                        ]
                    )
                )
                for s in axles
            ]
        )

    def axle(self, m, s, track, r, tw, idx, design, R, sq=1.0, dual=0.0, well=True, width=0.42, lip=None):
        """two wheels, their wells and the rubber lip of the opening"""
        lod, sd = self.lod, self.b.side
        for i, sg in enumerate((-1, 1)):
            pt.wheel(m, (sg * track / 2, r, s), r, tw, sg, idx + i, design, lod, dual=dual)
        if not well:
            return
        n = (14, 8, 5)[lod]
        a = np.linspace(-0.35, np.pi + 0.35, n)
        xo = float(sd.lift([[s, r + R * sq * 0.97]])[0][0, 0]) - 0.01
        xi = track / 2 - tw / 2 - width + 0.30 - dual
        H = Mesh()
        R2 = R + 0.015
        ring = lambda x: np.stack([np.full(n, x), np.maximum(r + np.sin(a) * R2 * sq, 0.30), s + np.cos(a) * R2], 1)
        N = np.stack([0 * a, -np.sin(a), -np.cos(a)], 1)
        i = np.arange(n - 1)
        mt = matword('UNDER')
        _strip(
            H, ring(xi), ring(xo), N, N, i, i + 1, mt, (15, 15, 15), ring(0)[:, 1:], ring(0)[:, 1:], 0.5, 0.7, 'body'
        )
        plate(H, ring(xi), (1, 0, 0), mt, (13, 13, 13), ao=0.5)
        if lip and lod == 0:
            g = (
                self.openings([s], r, R + lip, sq)
                .difference(self.openings([s], r, R, sq))
                .intersection(box(-1, self.ylow + 0.06, 99, 9))
            )
            self.flat(H, sd, g, RUBBER, off=0.006)
        m.extend(H)
        m.extend(H, mirror=True)

    def sign(self, m, c, w, n, h=None, up=(0, 1, 0), var=0):
        """destination blind, 160 x 20 LEDs, facing n; var 1 = small run number of two digits"""
        n = norm(np.asarray(n, float))
        x = norm(np.cross(up, n))
        y = np.cross(n, x)
        c = np.asarray(c, float)
        h = h or w / 8
        if self.lod == 0:
            rbox(
                m,
                c - n * 0.025,
                (w / 2 + 0.035, h / 2 + 0.03, 0.02),
                matword('BLACK'),
                (12, 12, 13),
                0.006,
                R=np.stack([x, y, n], 1),
            )
        plate(
            m,
            [c + x * a * w / 2 + y * b * h / 2 for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))],
            n,
            matword('SIGN', var=var),
            (255, 255, 255),
            [(0, 1), (1, 1), (1, 0), (0, 0)],
        )

    # ---- lamps
    def lamp(self, m, c, n, r, channel, col, glass=(205, 210, 216), seg=12, depth=0.03):
        """round lamp with a chrome bowl; far away only a disc"""
        c, n = np.asarray(c, float), norm(np.asarray(n, float))
        if self.lod == 0:
            pt.bowl(m, c + n * 0.004, n, r, depth, 'LAMP', glass, channel, seg=seg)
        else:
            plate(
                m,
                c + n * 0.006 + circle(r, 6 if self.lod == 1 else 4) @ frame(n)[:, :2].T,
                n,
                matword('LAMP', channel, var=2 if max(col) - min(col) > 40 else 0),
                col,
            )

    def strip(self, m, ch, pts, w, channel, col, off=0.002, thick=0.005, **k):
        l = np.array([p[:2] for p in pts], float)
        l = l if len(l) > 2 else np.linspace(l[0], l[1], 5 if self.lod == 0 else 2)
        P, N = ch.lift(l)
        sweep(
            m,
            P + N * off,
            [(-w, -thick), (w, -thick), (w * 0.8, thick), (-w * 0.8, thick)],
            matword('LAMP', channel, **k),
            col,
            normals=N,
            caps=self.lod == 0,
        )

    # ---- saloon
    def rider(self, m, c, face, k, lod=1):
        """seated passenger; face: 1 looks forward, -1 back; k picks clothes and skin"""
        E = Mesh()
        W = dict(var=2, **LIT)
        cl = [(38, 44, 58), (92, 96, 108), (128, 52, 46), (54, 58, 62), (150, 140, 120), (46, 74, 84)][k % 6]
        sk = [(158, 116, 94), (208, 164, 138), (110, 74, 56), (182, 138, 108)][k * 7 % 4]
        pt.driver(
            E,
            (0, 0, -0.13),
            (0, 0.13, -0.13),
            lod,
            0.45,
            False,
            cl,
            sk,
            [(40, 32, 27), (22, 20, 20), (96, 70, 46), (150, 148, 145)][k * 5 % 4],
            W,
        )
        for sx in (-1, 1):
            sweep(
                E,
                np.array([(sx * 0.09, -0.03, 0.20), (sx * 0.10, 0.0, -0.15), (sx * 0.10, -0.40, -0.19)]),
                circle(0.065, 5),
                matword('CLOTH', **W),
                (44, 46, 56),
                up=(0, 1, 0),
                scale=[1.1, 0.95, 0.75],
            )
        c = np.asarray(c, float)
        m.extend(E, np.array([[face, 0, 0, c[0]], [0, 1, 0, c[1]], [0, 0, face, c[2]]]))

    def seats(self, m, x, y, s, face, col, shell=(120, 122, 126), pair=0.23, riders=()):
        """two seats on one frame against the wall at |x|; s = middle of the front edge"""
        f = matword('SEAT', **LIT)
        g = matword('CABIN', **LIT)
        for i, dx in enumerate((-pair, pair)):
            rbox(m, (x + dx, y - 0.035, s + face * 0.21), (0.205, 0.035, 0.21), f, col, 0.02 if self.lod == 0 else 0)
            R = np.array([[1, 0, 0], [0, 0.985, -0.174 * face], [0, 0.174 * face, 0.985]])
            c = np.array([x + dx, y + 0.30, s + face * 0.455])
            rbox(m, c, (0.205, 0.33, 0.022), f, col, 0.02 if self.lod == 0 else 0, R=R)
            rbox(m, c + [0, -0.02, face * 0.03], (0.21, 0.33, 0.010), g, shell, 0, R=R)
            if i in riders:
                self.rider(m, (x + dx, y, s), face, int(abs(s) * 7 + i * 3 + (x > 0)))
        rbox(m, (x, y - 0.22, s + face * 0.24), (0.30, 0.15, 0.16), g, (70, 72, 76), 0)

    def pole(self, m, x, s, y0, y1, col=(212, 172, 40), r=0.017):
        sweep(
            m, np.array([[x, y0, s], [x, y1, s]]), circle(r, 6), matword('BLACK', **LIT), col, up=(0, 0, 1), caps=False
        )

    def rail(self, m, pts, col=(212, 172, 40), r=0.016):
        sweep(
            m,
            np.asarray(pts, float),
            circle(r, 5),
            matword('BLACK', **LIT),
            col,
            up=(1, 0, 0) if abs(pts[0][0] - pts[-1][0]) < 0.1 else (0, 0, 1),
        )

    def outline(self, s, n=16, a0=-1.12, y0=1.75):
        """half cross-section of the body at s, bottom to top, x >= 0"""
        ch = Chart(self.b.solid, 'polar', x0=0, y0=y0, R=1.0)
        a = np.linspace(a0, np.pi / 2, n)
        P, N = ch.lift(np.stack([np.full(n, s), a], 1))
        return P, N

    def cap_end(self, m, s, face, hole=Polygon(), mc=RUBBER, inset=0.0, a0=-0.95):
        """end wall of a module or a cab, with an opening for the gangway; face -1 looks forward, a0 = angle at which the outline starts"""
        P, _ = self.outline(s, 14 if self.lod == 0 else 8, a0)
        r = P[:, :2] * [1, 1]
        ring = np.concatenate([r, (r * [-1, 1])[::-1]])
        pg = poly(ring).buffer(-inset).difference(hole)
        P2, T, _ = delaunay_in(
            pg.simplify(0.004), [resample(l, 0.004, 0.8) for l in _loops(pg.simplify(0.004))], np.zeros((0, 2))
        )
        X = np.stack([P2[:, 0], P2[:, 1], np.full(len(P2), s)], 1)
        n = np.cross(X[T[0, 1]] - X[T[0, 0]], X[T[0, 2]] - X[T[0, 0]])[2] * face
        m.add(X, (0, 0, face), T if n > 0 else T[:, ::-1], matword(mc[0]), mc[1])

    def bellows(self, m, s0, s1, folds, lo=0.30, inset=0.035):
        """folded gangway hood; the weight of each ring says how much it follows the next module"""
        n = folds * 2 + 1 if self.lod == 0 else 3 if self.lod == 1 else 2
        k = (15, 8, 5)[self.lod]
        P, N = self.outline(s0 - 0.02, k, -1.0)
        P, N = P * [1, 1, 0], N * [1, 1, 0]
        low = smoothstep(0.95, lo, P[:, 1:2])
        P = P * (1 - low * [0.20, 0, 0])
        half = lambda A, sg: A * [sg, 1, 1]
        Q = np.concatenate([half(P, 1), half(P, -1)[::-1]])
        M_ = norm(np.concatenate([half(N, 1), half(N, -1)[::-1]]))
        c = len(Q)
        t = np.linspace(0, 1, n)
        z = np.arange(n) % 2 if self.lod == 0 else np.full(n, 0.5)
        for i in range(n - 1):
            A, B = (Q - M_ * (inset + 0.034 * z[j]) + [0, 0, s0 + (s1 - s0) * t[j]] for j in (i, i + 1))
            sl = [0, 0, (0.9 if z[i + 1] > z[i] else -0.9) if self.lod == 0 else 0]
            wa, wb = (matword('RUBBER', anim='BELLOWS', weight=t[j]) for j in (i, i + 1))
            j = np.arange(c - 1)
            T = np.concatenate([np.stack([j, j + 1, j + c], 1), np.stack([j + 1, j + 1 + c, j + c], 1)])
            V = np.concatenate([A, B])
            NN = norm(np.concatenate([M_ + sl] * 2))
            f = np.cross(V[T[0, 1]] - V[T[0, 0]], V[T[0, 2]] - V[T[0, 0]]) @ NN[0]
            m.add(
                V,
                NN,
                T if f > 0 else T[:, ::-1],
                np.concatenate([np.full(c, wa), np.full(c, wb)]),
                (44, 45, 47),
                ao=np.concatenate([np.full(c, 1 - 0.45 * z[i]), np.full(c, 1 - 0.45 * z[i + 1])]),
            )
        if self.lod == 0:  # inner lining, seen through the windows
            for i in range(2):
                A, B = (Q * [0.88, 0.93, 1] + [0, 0.06, s0 + (s1 - s0) * u] for u in (i / 2, (i + 1) / 2))
                wa, wb = (matword('CABIN', anim='BELLOWS', weight=u, **LIT) for u in (i / 2, (i + 1) / 2))
                j = np.arange(c - 1)
                T = np.concatenate([np.stack([j, j + 1, j + c], 1), np.stack([j + 1, j + 1 + c, j + c], 1)])
                V = np.concatenate([A, B])
                f = np.cross(V[T[0, 1]] - V[T[0, 0]], V[T[0, 2]] - V[T[0, 0]]) @ -M_[0]
                m.add(
                    V,
                    np.concatenate([-M_, -M_]),
                    T if f > 0 else T[:, ::-1],
                    np.concatenate([np.full(c, wa), np.full(c, wb)]),
                    (96, 97, 100),
                )
