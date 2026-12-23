"""Assembles a passenger car: shut lines, glass, lamps, trim, interior, wheels. One function per area; every measure that shapes a type comes from cars.py.

Drawings of the front and rear use natural coordinates: (x, y) as seen from that end, (s, y, 's') as seen from the side, 'c' marks a hard corner.
wrap() carries them onto nose0 / tail0, upright cylinder charts around each end; on() carries regions between charts."""

import json, os
import numpy as np
from core import *
from core import _strip, _loops, _outward
import parts as pt

GAP = 0.0031  # from the middle of a shut line to where the sheet starts to turn in
BLK, GLS = (24, 24, 25), (13, 13, 14)
WORDS = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'atlas.json')))['words']


def poly(p):
    p = Polygon(p)
    return p if p.is_valid else p.buffer(0)


def _join(p, sx, sy):
    """mirror and weld across the centre line; the hair-thin buffer closes rounding gaps there"""
    e = 3e-4
    q = p.buffer(e, join_style='mitre')
    return unary_union([q, shapely.affinity.scale(q, sx, sy, origin=(0, 0))]).buffer(-e, join_style='mitre')


def both(p):
    return _join(p, -1, 1)


def flank(p):
    return _join(p, 1, -1)


def _polys(g, least=1e-4):
    return [x for x in (g.geoms if hasattr(g, 'geoms') else [g]) if isinstance(x, Polygon) and x.area > least]


def tint(c, k):
    return tuple(int(v * k) for v in c)


def T_(l):
    return spline2(l)


class Plane:
    """flat stand-in for a chart, so lettering and strips can sit on truck boxes: u runs along U, v along V"""

    def __init__(self, o, U, V, N):
        self.o, self.U, self.V, self.N = (np.asarray(v, float) for v in (o, U, V, N))

    def lift(self, uv):
        uv = np.asarray(uv, float)
        return self.o + uv[:, :1] * self.U + uv[:, 1:2] * self.V, np.broadcast_to(self.N, (len(uv), 3))

    def __call__(self, uv):
        return self.lift(uv)[0]


class Car:
    def __init__(self, body, lod):
        self.b = b = body
        self.p = p = b.p
        self.lod = lod
        self.q = (HI, MID, LOW)[lod]
        self.m, self.half = Mesh(), Mesh()
        self.L = b.L
        self.cut = c = p['cut']
        self.F, self.R = p['front'], p['rear']
        self.colors = p.get('colors', {})
        self.info = {}
        T = lambda k: spline2(c[k])
        self.kind = self.R.get('kind', 'sedan')
        self.seam = p.get('seam', b.L - 0.56)
        self.sill = c.get('sill', b.y0)
        self.ylow = max(self.sill, self.R['lip'][0][1], self.F['lip'][0][1]) + 0.02
        # everything above this line belongs to hood, screens, roof and deck (top view, s and x)
        self.upper = np.concatenate(
            [
                T(k)
                for k in (
                    'hood_side',
                    'ws_side',
                    'ditch',
                    *(
                        ('bl_side', 'deck_side')
                        if self.kind == 'sedan'
                        else ('roof_side',)
                        if 'roof_side' in c
                        else ('rail',)
                        if 'rail' in c
                        else ()
                    ),
                )
            ]
        )
        self.R1, self.R2 = c.get('arch', (b.r + 0.045, b.r + 0.040))
        self.sq = c.get('arch_sq', 1.0)
        self.dlo = fillet(Polygon(spline2(p['dlo'], closed=True)), c.get('dlo_r', 0.012))
        self.headlamp = self.shape(self.F['lamp'], 'f')
        self.lamps = [self.shape(l['p'], 'r') for l in self.R['lamps']]
        self.clads = {}

    # ---- drawings and the views they live in
    def wrap(self, pts, end):
        b = self.b
        dst = b.nose0 if end == 'f' else b.tail0
        P = np.array([q[:2] for q in pts], float)
        fl = [q[2] if len(q) > 2 else '' for q in pts]
        side = np.array(['s' in f for f in fl])
        X = np.zeros((len(P), 3))
        for k, ch in ((side, b.side), (~side, b.front0 if end == 'f' else b.rear0)):
            if k.any():
                X[k] = ch.lift(P[k])[0]
        return [(u, v, 'c') if 'c' in f else (u, v) for (u, v), f in zip(dst.uv(X), fl)]

    def line(self, pts, end):
        return spline2(self.wrap(pts, end))

    def shape(self, pts, end, r=0.0, full=False):
        """closed outline: a spline, or straight sides with rounded corners when r is given; full = mirrored and joined across the centre line"""
        w = self.wrap(pts, end)
        pg = poly([q[:2] for q in w]).segmentize(0.03) if r else poly(spline2(w, closed=True))
        pg = both(pg) if full else pg
        return fillet(pg, r) if r else pg

    def on(self, pg, src, dst, seg=0.02):
        """carry a region from one chart to another across the real surface"""
        out = []
        for q in _polys(pg, 0):
            p = Polygon(*(lambda l: (l[0], l[1:]))([self.b.move(src, l, dst) for l in _loops(q.segmentize(seg))]))
            out.append(p if p.is_valid else p.buffer(0))
        return unary_union(out)

    def arch(self, ch, extra=0.0, which=(1, 2)):
        """wheel openings, open at the bottom"""
        b = self.b
        out = []
        for k in which:
            s, R = ((b.s1, self.R1), (b.s2, self.R2))[k - 1]
            R += extra
            a = np.linspace(-0.1, np.pi + 0.1, 64)
            out.append(
                poly(
                    b.move(
                        b.side,
                        np.concatenate(
                            [
                                np.stack([s + np.cos(a) * R, b.r + 0.008 + np.sin(a) * R * self.sq], 1),
                                [[s - R * 1.0, 0.02], [s + R * 1.0, 0.02]],
                            ]
                        ),
                        ch,
                    )
                )
            )
        return unary_union(out)

    # ---- adding panels
    def rim(self, P, uv):
        """how panel edges turn in: deep at wheel openings and along the bottom, none where two panels continue each other"""
        b = self.b
        d = lambda s, R: np.abs(np.hypot(P[:, 2] - s, (P[:, 1] - b.r - 0.008) / self.sq) - R) < 0.014
        a = d(b.s1, self.R1) | d(b.s2, self.R2)
        low = P[:, 1] < self.ylow
        seam = np.abs(P[:, 2] - self.seam) < 0.014
        return np.where(seam & ~low, 0, np.where(a, 0.030, np.where(low, 0.05, 0.011))), np.where(
            a, -0.004, np.where(low, -0.03, 0.0045)
        )

    def add(self, mesh, chart, pg, mat, color=(255, 255, 255), gap=GAP, r=0.004, edge='rim', **k):
        if pg.is_empty:
            return
        if self.q.gap and gap:
            pg = shrink(pg, gap, r)
        elif self.lod:
            pg = pg.buffer(
                self.q.simp * 0.6, join_style='mitre'
            )  # neighbours overlap a little, so simplified borders cannot open cracks
        for g in _polys(pg, 6e-5 if self.lod == 0 else 4e-3):
            panel(
                mesh,
                chart,
                g,
                self.q,
                matword(mat) if isinstance(mat, str) else mat,
                color,
                edge=self.rim if edge == 'rim' else edge,
                **k,
            )

    def skin(self, mesh, ch, pg, part, **k):
        """painted panel; parts of it that lie in a zone of another finish are split off"""
        mat, col = self.colors.get(part, ('PAINT', (255, 255, 255)))
        for z, m_, c_, off in self.zones(ch) if self.lod < 2 else []:
            low = pg.intersection(z)
            pg = pg.difference(z)
            self.add(mesh, ch, low, m_, c_, **{**k, 'offset': off, 'gap': GAP * 0.6 if self.lod == 0 else 0})
        self.add(mesh, ch, pg, mat, col, **k)

    def zones(self, ch):
        """black plastic below the valance line, on SUVs also around the arches and along the sills; pickups have a chrome bumper bar"""
        b = self.b
        k = id(ch)
        w = self.p.get('clad_arch', 0)
        if k in self.clads:
            return self.clads[k]

        def below(end, pts, z0):
            l = b.move(z0, self.line(pts, end), ch)
            return both(poly(np.concatenate([l, [[0, -2], [l[0, 0], -2]]])))

        end, z, z0 = (
            ('f', self.F, b.nose0) if ch is b.nose else ('r', self.R, b.tail0) if ch is b.tail else ('', {}, None)
        )
        P = [below(end, z['valance'], z0)] if 'valance' in z else []
        if w and ch in (b.polar, b.nose, b.tail):
            a = self.arch(ch, w, (1, 2) if ch is b.polar else (1,) if ch is b.nose else (2,))
            P.append(both(a) if ch is not b.polar else a)
        if ch is b.polar and 'clad_sill' in self.p:
            l = b.move(b.side, spline2(self.p['clad_sill']), ch)
            P.append(poly(np.concatenate([l, [[l[-1, 0], -2], [l[0, 0], -2]]])))
        if ch is b.polar:
            P += [self.on(poly(z_), b.side, ch) for z_ in self.p.get('clad_band', [])]
        black = unary_union(P) if P else Polygon()
        out = [(black, 'BLACK', self.p.get('cladcol', (33, 33, 34)), 0.003)] if P else []
        if 'bar' in z:
            l, m_, c_, off = z['bar']
            out.append((below(end, l, z0).difference(black), m_, c_, off))
        self.clads[k] = out
        return out

    # ---- lettering
    def word(self, m, ch, u, v, h, name, col, mir=False, off=0.004, stretch=1.0, turn=0.0):
        """a word of the atlas, centred at chart position (u, v), h = height of its cell in metres"""
        if self.lod:
            return
        x, y, w, hh = WORDS[name]
        W = h * w / hh * stretch
        self.sticker(
            m, ch, u, v, W, h, matword('DECAL', var=0), col, [x / 1024, y / 1024, w / 1024, hh / 1024], mir, off, turn
        )

    def number(self, m, ch, u, v, h, col, n=4, mir=False, off=0.004):
        if self.lod:
            return
        self.sticker(m, ch, u, v, h * n * 52 / 84, h, matword('DECAL', wheel=n, var=1), col, [0, 0, 1, 1], mir, off)

    def sticker(self, m, ch, u, v, w, h, word, col, r, mir=False, off=0.004, turn=0.0, group='decal'):
        """mir: the mesh is going to be mirrored, so the text runs the other way here. The direction of u on the wall decides which end is the start. On a body the lattice is fine enough to follow its creases."""
        nx, ny = (2, 2) if isinstance(ch, Plane) else (int(w / 0.05) + 2, int(h / 0.05) + 2)
        a, b = np.meshgrid(np.linspace(-0.5, 0.5, nx), np.linspace(-0.5, 0.5, ny))
        a, b = a.ravel(), b.ravel()
        P, N = ch.lift(np.stack([u + a * w + b * turn * h, v + b * h], 1))
        X = P[1] - P[0]
        right = np.cross([0, 1, 0], N[0])
        start = 1 if (X @ right > 0) != mir else -1
        i = (np.arange(ny - 1)[:, None] * nx + np.arange(nx - 1)).ravel()
        T = np.concatenate([np.stack([i, i + 1, i + nx], 1), np.stack([i + 1, i + nx + 1, i + nx], 1)])
        f = np.cross(P[T[0, 1]] - P[T[0, 0]], P[T[0, 2]] - P[T[0, 0]]) @ N[0]
        m.add(
            P + N * off,
            N,
            T if f > 0 else T[:, ::-1],
            word,
            col,
            np.stack([r[0] + (a * start + 0.5) * r[2], r[1] + (0.5 - b) * r[3]], 1),
            group=group,
        )

    def flanksign(self, name, s, y, h, col, **k):
        """the same word on both sides of the body, readable on both"""
        for mir in (False, True):
            E = Mesh()
            (self.number if name == '#' else self.word)(
                E, self.b.side, s, y, h, *(() if name == '#' else (name,)), col, mir=mir, **k
            )
            self.m.extend(E, mirror=mir)

    # ---- body side: fender, doors and quarter, all cut from one surface
    def flanks(self):
        b, c, H = self.b, self.cut, self.half
        cx = b.polar
        mv = b.move
        up = mv(b.top, self.upper[::3], cx)
        s0, s1 = c['bump_f'][0][0] - 0.12, self.seam + 0.010
        if 'cab_end' in c:
            e = cx.uv(self.cab_corner())
            i = np.searchsorted(up[:, 0], e[0, 0])
            up = np.concatenate([up[:i], e, up[i:][up[i:, 0] > e[-1, 0]]])
        up = np.concatenate([up[(up[:, 0] > s0) & (up[:, 0] < s1)], [[s1, np.interp(s1, up[:, 0], up[:, 1])]]])
        low = mv(b.side, np.stack([np.linspace(s1, s0, 90), np.full(90, self.sill)], 1), cx)
        all_ = poly(np.concatenate([up, low]))

        def ahead(line):
            l = np.concatenate([[[line[0, 0], 3]], line, [[line[-1, 0], -3]]])
            return poly(np.concatenate([l, [[-9, -3], [-9, 3]]]))

        ln = lambda k: mv(b.side, spline2(c[k]), cx)
        near = lambda pg, ch: pg.intersection(box(0.62, -9, 9, 9))
        cuts = [
            ahead(ln('bump_f')),
            self.arch(cx),
            self.on(near(self.bumper, b.tail), b.tail, cx),
            self.on(self.headlamp, b.nose0, cx),
        ] + [self.on(near(l, b.tail0), b.tail0, cx) for l in self.lamps]
        if 'extra' in c:
            cuts.append(self.on(poly(c['extra']), b.side, cx))
        all_ = all_.difference(unary_union(cuts))
        dlo = self.dlo
        hole = self.on(dlo.buffer(0.011), b.side, cx)
        sd = flow_seeds(cx, all_.bounds, *self.q.flow) if self.q.flow else None
        if self.lod:
            self.skin(H, cx, all_.difference(hole), 'side', seeds=sd)
            return
        for a, z, lo, hi, _, e in self.p.get(
            'pads',
            [],
            # pressed panels: a square lattice with rows before, on and after each bend, or the light would break in a
            # zigzag
        ):
            k = e * np.array([-1.05, -0.35, 0.35, 1.05])
            u, v = np.meshgrid(
                np.concatenate([a + k, np.arange(a + 0.16, z - 0.12, 0.15), z + k]),
                np.concatenate([lo + k, np.arange(lo + 0.15, hi - 0.12, 0.16), hi + k]),
            )
            g = mv(b.side, np.stack([u.ravel(), v.ravel()], 1), cx)
            w = 0.04
            m0, m1 = g.min(0) - w, g.max(0) + w
            sd = np.concatenate([sd[((sd < m0) | (sd > m1)).any(1)], g])
        # doors: the band between the shut lines below the belt, joined with a frame around the windows
        frame = dlo.buffer(c.get('frame', 0.036))
        L = [spline2(l) for l in c['doors']]
        yb = c['door_low']
        a, z = L[0], L[-1]
        doors = fillet(
            unary_union(
                [
                    poly(np.concatenate([a[a[:, 1] > yb], [[a[-1, 0], yb]], [[z[-1, 0], yb]], z[z[:, 1] > yb][::-1]])),
                    frame,
                ]
            ),
            0.02,
        )
        doors = doors.difference(ahead(a)) if c.get('sail') else doors
        cutline = lambda l: ahead(l)
        rest = all_
        out = []
        if c.get('door_end'):
            doors = doors.intersection(cutline(z))
        for l in L[1:-1]:
            k = cutline(l)
            out.append(doors.intersection(k))
            doors = doors.difference(k)
        out = [self.on(d, b.side, cx).intersection(all_) for d in out + [doors]]
        fen = all_.intersection(ahead(mv(b.side, np.concatenate([[c['fender_tip']], a]), cx)))
        fen = fen.difference(unary_union(out))
        rest = all_.difference(unary_union([fen, *out]))
        for pg, part in [(fen, 'fender')] + [(o, 'door') for o in out] + [(rest, 'quarter')]:
            for g in _polys(pg, 0.0015):
                self.skin(H, cx, g.difference(hole), part, seeds=sd)

    # ---- side windows with their black frame, pillars and belt moulding
    def windows(self):
        b, c, H, p, q = self.b, self.cut, self.half, self.p, self.q
        dlo = self.dlo
        bands = (
            unary_union(
                [
                    poly([(a - w / 2, 0.5), (a + w / 2, 0.5), (t + w / 2, 1.9), (t - w / 2, 1.9)])
                    for a, t, w in p['pillars']
                ]
            )
            if p['pillars']
            else Polygon()
        )
        trim = p.get('trim', ('GLOSSBLACK', (16, 16, 17)))
        if self.lod == 0:
            panel(
                H, b.side, dlo.buffer(0.011).difference(dlo.buffer(-0.002)), q, matword(trim[0]), trim[1], offset=0.0008
            )
        for g in _polys(dlo.intersection(bands)):
            panel(
                H,
                b.side,
                shrink(g, 0.0012) if q.gap else g,
                q,
                matword('GLOSSBLACK'),
                GLS,
                offset=-0.001,
                edge=lambda P, uv: (0.008, 0.001),
            )
        for g in _polys(dlo.difference(bands)):
            self.glass(H, b.side, g, dark=g.centroid.x > p.get('privacy', 99))
        if self.lod < 2:  # belt moulding covers the joint between door skin and glass
            x = np.linspace(dlo.bounds[0] + 0.01, dlo.bounds[2] - 0.03, 20 if self.lod == 0 else 6)
            lowy = np.array([dlo.intersection(LineString([(v, 0.3), (v, 2.6)])).bounds[1] for v in x])
            P, N = b.side.lift(np.stack([x, lowy - 0.004], 1))
            sweep(
                H,
                P + N * 0.004,
                [(-0.007, -0.010), (0.007, -0.008), (0.006, 0.010), (-0.006, 0.010)],
                matword(trim[0]),
                trim[1],
                normals=np.cross(np.gradient(P, axis=0), N) * -1,
            )

    def glass(self, H, ch, pg, dark=False, off=-0.0035):
        if self.lod == 2:
            return panel(H, ch, pg.simplify(0.03), self.q, matword('GLASSOPAQUE'), (10, 11, 12))
        panel(H, ch, pg, self.q, matword('GLASSDARK' if dark else 'GLASS'), (26, 30, 30), offset=off, group='glass')

    # ---- hood, screens, roof
    def tops(self):
        b, c, M_, p = self.b, self.cut, self.m, self.p
        T = lambda k: spline2(c[k])
        top = b.top
        hood = flank(poly(np.concatenate([T('hood_front'), T('hood_side'), T('cowl')[::-1]]))).difference(
            flank(self.on(self.headlamp, b.nose0, top))
        )
        for e in c.get('hood_cut', []):
            hood = hood.difference(flank(poly(e)))
        self.skin(M_, top, hood, 'hood')
        ws = flank(poly(np.concatenate([T('ws_low'), T('ws_side'), T('ws_top')[::-1]])))
        edge_ = [T('roof_side')] if 'roof_side' in c else []
        roof = flank(poly(np.concatenate([T('ws_top'), T('ditch'), *edge_, T('bl_top')[::-1]])))
        cowl = flank(poly(np.concatenate([T('cowl'), T('ws_low')[::-1]])))
        self.add(M_, top, cowl, 'BLACK', (22, 22, 23), offset=-0.012, edge=None, gap=0)
        self.skin(M_, top, roof, 'roof', gap=0.003)
        screens = [(ws, top)]
        if self.kind == 'sedan':
            screens.append((flank(poly(np.concatenate([T('bl_top'), T('bl_side'), T('bl_low')[::-1]]))), top))
        for g, ch in screens:
            self.screen(g, ch)
        self.ws = ws
        self.roof = roof

    def screen(self, g, ch, dark=False):
        if self.lod == 0:
            panel(
                self.m,
                ch,
                shrink(g, 0.003, 0.03).difference(shrink(g, 0.008, 0.03)),
                self.q,
                matword('RUBBER'),
                (12, 12, 12),
                offset=-0.002,
            )
        self.glass(self.m, ch, shrink(g, 0.008, 0.03) if self.lod == 0 else g, dark)

    # ---- nose: bumper skin, grilles, pockets, lamps
    def front(self):
        b, c, F, H, M_, q = self.b, self.cut, self.F, self.half, self.m, self.q
        n, n0, mv = b.nose, b.nose0, b.move
        hs = spline2(c['hood_side'])
        bf = spline2(c['bump_f'])
        hs = hs[hs[:, 0] < bf[0, 0]]
        bf = bf[bf[:, 1] > F['lip'][0][1]]
        face = both(
            poly(
                np.concatenate(
                    [
                        mv(b.top, spline2(c['hood_front']), n),
                        mv(b.top, hs, n),
                        mv(b.side, bf, n),
                        mv(n0, self.line(F['lip'], 'f'), n),
                    ]
                )
            )
        ).difference(both(self.arch(n, 0, (1,))))
        lamp = self.on(self.headlamp, n0, n)
        G = [(g, self.shape(g['p'], 'f', g.get('r', 0.02), True)) for g in F.get('grilles', [])]
        K = [(g, self.shape(g['p'], 'f', g.get('r', 0.015))) for g in F.get('pockets', [])]
        if self.lod < 2:
            face = face.difference(
                unary_union(
                    [both(lamp)] + [self.on(g0, n0, n) for _, g0 in G] + [both(self.on(g0, n0, n)) for _, g0 in K]
                )
            )
        self.skin(M_, n, face, 'bumper', seeds=flow_seeds(n, face.bounds, *q.flow) if q.flow else None)
        for g, g0 in G:
            self.grille(g, g0)
        for g, g0 in K:
            self.pocket(H, n, self.on(g0, n0, n), g)
        if 'plate' in F and self.lod < 2:
            P, N = b.front0.lift([[0, F['plate']]])
            pt.number_plate(
                M_,
                P[0] + [0, 0, -0.012 - 0.5 * abs(P[0, 2] - b.front0.lift([[0.15, F['plate']]])[0][0, 2])],
                (0, -F.get('plate_tilt', 0.06), -1),
                lod=self.lod,
            )
        if 'skid' in F and self.lod < 2:
            g = F['skid']
            panel(
                M_,
                n,
                self.on(self.shape(g['p'], 'f', g.get('r', 0.02), True), n0, n),
                q,
                matword(g['mat']),
                g['col'],
                offset=0.007,
                edge=lambda P, uv: (0.014, 0),
            )
        self.emblem(b.front0, F.get('emblem'), F.get('emblem_off', 0.004))
        self.headlight(lamp)

    def emblem(self, ch, spot, off):
        """a badge that belongs to nobody: chrome ring, dark face, a faceted lozenge"""
        if self.lod or not spot:
            return
        x, y, w, h = spot
        n = ch.lift([[x, y]])[1][0]
        at = lambda u, v, d: ch.lift(np.stack([x + np.multiply(u, w), y + np.multiply(v, h)], 1))[0] + n * (off + d)
        a = np.linspace(0, 2 * np.pi, 20, endpoint=False)
        c, s = np.cos(a), np.sin(a)
        K = matword('CHROME')
        plate(self.m, at(c * 0.92, s * 0.92, 0), n, matword('GLOSSBLACK'), (34, 35, 38))
        sweep(self.m, at(c, s, 0), rrect(0.004, 0.004, 0.002, 1), K, (215, 217, 220), up=n, closed=True)
        D = np.concatenate([at([0, 0.40, 0, -0.40], [0.80, 0, -0.80, 0], 0.001), at([0], [0], 0.008)])
        for i in range(4):
            q = D[[i, (i + 1) % 4, 4]]
            f = norm(np.cross(q[1] - q[0], q[2] - q[0]))
            plate(self.m, q, f if f @ n > 0 else -f, K, (212, 214, 218))

    def grille(self, g, g0):
        b, M_, q = self.b, self.m, self.q
        n, n0 = b.nose, b.nose0
        pg = self.on(g0, n0, n)
        w = g.get('rim', 0)
        mat, col = g.get('rimmat', ('CHROME', (200, 202, 205)))
        back = matword('GRILLE', var=g.get('var', 1))
        uv = lambda U, P: np.stack([P[:, 0], P[:, 1]], 1)
        if self.lod == 2:
            panel(M_, n, pg.simplify(0.03), q, back, (16, 16, 17), offset=0.006, uv=uv)
            return
        inner = pg.buffer(-w, join_style='mitre') if w else pg
        if w:
            panel(M_, n, pg.difference(inner), q, matword(mat), col, offset=0.004, edge=lambda P, uv: (0.022, 0.0))
        if self.lod:
            panel(M_, n, inner, q, back, (16, 16, 17), offset=-0.008, uv=uv)
            return
        pt.recess(M_, n, inner, g.get('depth', 0.045), q, matword('BLACK'), back, uv=uv, draft=0.004)
        lo, hi = g0.bounds[1] + w, g0.bounds[3] - w
        nb = g.get('bars', 0)
        bw, bt = g.get('bar', (0.011, 0.007))
        core = g0.buffer(-(w + 0.001))
        for y in np.linspace(lo, hi, nb + 2)[1:-1] if nb else []:
            for l in [core.intersection(LineString([(-2, y), (2, y)]))]:
                for s in l.geoms if hasattr(l, 'geoms') else [l]:
                    if s.length < 0.04:
                        continue
                    x = np.array(s.coords)
                    x = np.linspace(x[0], x[-1], max(3, int(s.length / 0.15) + 1))
                    P, N = n0.lift(x)
                    sweep(
                        M_,
                        P - N * g.get('inset', 0.012),
                        [(-bt, -bw * 0.7), (bt, -bw), (bt, bw), (-bt, bw * 0.7)],
                        matword(g.get('barmat', 'GLOSSBLACK')),
                        g.get('barcol', (24, 24, 25)),
                        normals=np.cross(np.gradient(P, axis=0), N) * -1,
                    )
        for x0, x1, wd in g.get('posts', []):
            P, N = n0.lift(np.array([[x0, lo], [(x0 + x1) / 2, (lo + hi) / 2], [x1, hi]]))
            [
                sweep(
                    M_,
                    (P - N * 0.010) * [k, 1, 1],
                    rrect(wd, 0.008, 0.004, 1),
                    matword(g.get('barmat', 'GLOSSBLACK')),
                    g.get('barcol', (24, 24, 25)),
                    normals=N * [k, 1, 1],
                )
                for k in ((1, -1) if x0 else (1,))
            ]

    def pocket(self, H, ch, pg, g):
        """dark recess in a bumper, with a fog lamp or a reflector in it"""
        if self.lod == 2:
            return
        if self.lod:
            panel(H, ch, pg, self.q, matword('BLACK'), (18, 18, 19), offset=-0.004)
        else:
            pt.recess(
                H,
                ch,
                pg,
                g.get('depth', 0.035),
                self.q,
                matword('BLACK'),
                matword(g.get('mat', 'BLACK')),
                bcol=g.get('col', (16, 16, 17)),
            )
        for x, y, r in g.get('fog', []):
            P, N = self.b.front0.lift([[x, y]])
            c = P[0] + [0, 0, g.get('depth', 0.035) * 0.5]
            (
                pt.bowl(H, c, (0.10, 0, -1), r, 0.03, 'LAMP', (205, 208, 212), 'NONE', seg=10)
                if self.lod == 0
                else plate(H, c + np.pad(circle(r, 6), ((0, 0), (0, 1))), (0, 0, -1), matword('LAMP'), (170, 172, 176))
            )

    def headlight(self, lamp):
        b, F, H, q = self.b, self.F, self.half, self.q
        n, n0 = b.nose, b.nose0
        ch = lambda p: self.wrap(p, 'f')
        self.info['head'] = [P.tolist() for P in b.front0.lift(np.array([r[:2] for r in F['proj'][:1]]))[0]]
        if self.lod == 2:
            panel(H, n, lamp.simplify(0.03), q, matword('LAMP', 'DRL'), (196, 200, 205), offset=0.007)
            return
        if self.lod == 1:
            panel(H, n, lamp, q, matword('REFLECTOR'), F.get('bezel1', (92, 95, 99)), offset=-0.001)
            for l, w in F['drl']:
                s = LineString([a[:2] for a in ch(l)]).buffer(max(w, 0.010), cap_style='flat')
                panel(
                    H,
                    n,
                    self.on(s.intersection(self.headlamp), n0, n),
                    q,
                    matword('LAMP', 'DRL'),
                    (215, 218, 222),
                    offset=0.003,
                )
            for x, y, r, k in F['proj']:
                s = Point(ch([(x, y)])[0][:2]).buffer(r, quad_segs=2)
                panel(H, n, self.on(s, n0, n), q, matword('LAMP', k), (200, 204, 210), offset=0.004)
            return
        dep = F.get('depth', 0.07)
        pt.recess(
            H,
            n,
            shrink(lamp, 0.002, 0.003),
            dep,
            q,
            matword('GLOSSBLACK'),
            matword('REFLECTOR'),
            wcol=(26, 26, 28),
            bcol=F.get('bezel', (46, 47, 50)),
        )
        for x, y, r, k in F['proj']:
            P, N = b.front0.lift([[x, y]])
            pt.bowl(
                H,
                P[0] + [0, 0, 0.030 + (N[0, 0] ** 2) * 0.03],
                (0.06, 0, -1),
                r,
                0.045,
                'LAMP',
                (214, 217, 222),
                k,
                seg=12,
            )
        for l, w in F['drl']:
            pt.light_strip(H, n0, ch(l), F.get('drl_off', 0.016), w * 0.62, 'DRL', (225, 228, 232), thick=0.004)
        for l, w in F.get('ind', []):
            pt.light_strip(H, n0, ch(l), 0.02, w, 'INDR', (232, 176, 104))
        for x, y in F.get('marker', []):
            P, N = b.side.lift([[x, y]])
            rbox(H, P[0] - N[0] * 0.02, (0.006, 0.014, 0.03), matword('LAMP', 'MARKER'), (240, 140, 40), 0.004)
        panel(
            H, n, shrink(lamp, 0.0014, 0.004), q, matword('LENSCLEAR'), (200, 205, 210), offset=-0.0004, group='glass'
        )

    # ---- tail: lid or gate, quarter tips, bumper, lamps
    def rear_zones(self):
        """regions behind the seam, in the tail chart; flanks() needs the bumper before it can cut the quarters"""
        b, c, R = self.b, self.cut, self.R
        t, t0, mv = b.tail, b.tail0, b.move
        T = lambda k: spline2(c[k])
        r = b.rear
        bl = mv(t0, self.line(R['bumper'], 'r'), t)
        lip = mv(t0, self.line(R['lip'], 'r'), t)
        self.bumper = (
            both(poly(np.concatenate([bl, lip[::-1]]))).difference(both(self.arch(t, 0, (2,))))
            if R['bumper']
            else Polygon()
        )
        s = R['lid']
        head = (
            [mv(b.top, T('bl_low'), r), mv(b.top, T('deck_side'), r)]
            if self.kind == 'sedan'
            else []
            if self.kind == 'pickup'
            else [mv(b.top, T('bl_top'), r)]
        )
        self.lid = both(poly(np.concatenate(head + [mv(t0, self.line(s, 'r'), r)])))
        up = self.upper[self.upper[:, 0] > self.seam - 0.010]
        if self.kind == 'pickup':
            up = np.concatenate(
                [up, [[up[-1, 0], x] for x in (0.91, 0.86, 0.81)]]
            )  # the rail on top of the box ends square to the car
        y = np.array(
            [
                b.top.lift([[self.seam - 0.010, np.interp(self.seam - 0.010, self.upper[:, 0], self.upper[:, 1])]])[0][
                    0, 1
                ],
                bl[0, 1] - 0.1,
            ]
        )
        seam = mv(
            b.side,
            np.stack([np.full(12, self.seam - 0.010), np.linspace(R['bumper'][0][1] - 0.03, y[0] - 0.002, 12)], 1),
            t,
        )
        ut = mv(b.top, up, t)
        lid = self.on(self.lid, r, t)
        zone = poly(np.concatenate([seam, ut, [[0, ut[-1, 1]], [0, bl[-1, 1]]], bl[::-1]]))
        self.lamp_t = [self.on(l, t0, t) for l in self.lamps]
        self.tip = zone.difference(unary_union([lid, self.bumper] + self.lamp_t)).intersection(box(0.05, -9, 9, 9))
        if self.kind == 'pickup':
            e = mv(t0, self.line(s[1:3], 'r'), t)
            self.tip = self.tip.difference(
                poly([(-1, 9), (e[0, 0], 9), *e, (e[-1, 0], -9), (-1, -9)])
            )  # only the corner posts beside the tailgate
        self.lid = self.lid.difference(both(unary_union([self.on(l, t0, r) for l in self.lamps]))).difference(
            self.on(self.bumper, t, r)
        )

    def back(self):
        b, c, R, H, M_, q = self.b, self.cut, self.R, self.half, self.m, self.q
        r, t, t0 = b.rear, b.tail, b.tail0
        lid, bump = self.lid, self.bumper
        for g in _polys(self.tip, 0.0012 if self.lod == 0 else 0.006):
            self.skin(H, t, g, 'quarter')
        if 'glass' in R:
            g = self.on(self.shape(R['glass'], 'r', R.get('glass_r', 0.04), True), t0, r)
            lid = lid.difference(g)
            self.screen(g, r, dark=self.p.get('privacy', 99) < 9)
        zone = {'lid': (r, lid), 'bumper': (t, bump)}
        if 'plate' in R and self.lod < 2:  # number plate sits in a shallow recess
            k = R['plate']
            ch, pg = zone[k.get('on', 'lid')]
            w = self.on(self.shape(k['p'], 'r', k.get('r', 0.02), True), t0, ch)
            zone[k.get('on', 'lid')] = (ch, pg.difference(w))
            m_, col = ('PAINT', (255, 255, 255)) if k.get('paint', True) else ('BLACK', (22, 22, 23))
            d = k.get('depth', 0.022)
            if self.lod == 0:
                pt.recess(M_, ch, w, d, q, matword(m_), matword(m_), col, col, draft=0.010)
            else:
                panel(M_, ch, w, q, matword(m_), tint(col, 0.8), offset=-d * 0.5)
            P, N = b.rear0.lift([[0, k['y']], [0.15, k['y']]])
            pos = P[0] * [0, 1, 1] + [0, 0, (-d * 0.5 + 0.016 if self.lod else -d + 0.012) + max(0, P[1, 2] - P[0, 2])]
            pt.number_plate(M_, pos, (0, N[0, 1], N[0, 2]), lod=self.lod)
            self.info['plate'] = pos.tolist()
            if self.lod == 0:
                [
                    rbox(
                        M_,
                        pos + [x, 0.098, 0.006],
                        (0.018, 0.006, 0.010),
                        matword('LAMP', 'PLATELAMP'),
                        (220, 222, 225),
                        0.003,
                    )
                    for x in (-0.07, 0.07)
                ]
        for part, (ch, pg) in zone.items():
            pieces = _polys(pg, 2e-3)
            for e in R.get('splits', []) if self.lod == 0 and part == 'lid' else []:
                l = LineString(b.move(t0, self.line(e, 'r'), ch))
                pieces = [x for g in pieces for x in _polys(g.difference(l.buffer(0.0001)), 2e-3)]
            sd = flow_seeds(ch, pg.bounds, *q.flow) if q.flow and part == 'bumper' else None
            for g in pieces:
                self.skin(M_, ch, g, part, seeds=sd)
        for g in R.get('garnish', []):
            pg = self.on(self.shape(g['p'], 'r', g.get('r', 0.006), True), t0, r)
            self.lod < 2 and panel(
                M_, r, pg, q, matword(g['mat'][0]), g['mat'][1], offset=0.004, edge=lambda P, uv: (0.008, 0)
            )
        for g in R.get('pockets', []):
            self.pocket(H, t, self.on(self.shape(g['p'], 'r', g.get('r', 0.012)), t0, t), g)
        for g in R.get('reflectors', []):
            pg = self.on(self.shape(g, 'r', 0.006), t0, t)
            self.lod < 2 and panel(
                H, t, pg, q, matword('REFLECTOR'), (150, 12, 10), offset=0.0045, edge=lambda P, uv: (0.006, 0)
            )
        for x, y, r_ in R.get('pipes', []):
            P, _ = b.rear0.lift([[x, y]])
            pt.exhaust(H, P[0] + [0, 0, 0.012], r_, lod=self.lod)
        self.emblem(b.rear0, R.get('emblem'), 0.003)
        if 'chmsl' in R:  # high brake lamp
            x, y, h = R['chmsl']
            w = np.linspace(-x, x, 4)
            P, N = (
                b.top.lift(np.stack([np.full(4, y), w], 1))
                if self.kind == 'sedan'
                else b.rear0.lift(np.stack([w, np.full(4, y)], 1))
            )
            off = R.get('chmsl_off', 0.002)
            sweep(
                M_,
                P + N * off,
                rrect(h, 0.004, 0.002, 1) if self.lod == 0 else [(-h, -0.004), (h, -0.004), (h, 0.004), (-h, 0.004)],
                matword('LAMP', 'BRAKE'),
                (120, 14, 12),
                normals=N,
            )
        for l, g in zip(R['lamps'], self.lamp_t):
            self.taillight(l, g)

    def taillight(self, l, pg):
        b, H, q = self.b, self.half, self.q
        t, t0 = b.tail, b.tail0
        red = l.get('base', (120, 10, 9))
        cells = [
            (k, self.on(self.shape(k['p'], 'r', k.get('r', 0.008)), t0, t).intersection(pg)) for k in l.get('cells', [])
        ]
        if self.lod == 0:
            self.info.setdefault('tail', []).append(
                b.tail.lift(np.array([[pg.representative_point().x, pg.representative_point().y]]))[0][0].tolist()
            )
        if self.lod == 2:
            panel(H, t, pg.simplify(0.03), q, matword('LAMP', 'TAILBRAKE'), (140, 12, 10), offset=0.006)
            return
        rest = pg.difference(unary_union([g for _, g in cells])) if cells else pg
        if self.lod == 1:
            for g in _polys(rest, 4e-4):
                panel(H, t, g, q, matword('LAMP', l.get('lamp', 'TAIL')), red)
            for k, g in cells:
                [panel(H, t, x, q, matword('LAMP', k['lamp']), k['col'], offset=0.0015) for x in _polys(g, 4e-4)]
            return
        dep = l.get('depth', 0.042)
        pt.recess(
            H,
            t,
            shrink(pg, 0.0018, 0.003),
            dep,
            q,
            matword('GLOSSBLACK'),
            matword('REFLECTOR'),
            wcol=l.get('wall', (60, 6, 6)),
            bcol=red,
        )
        for k, g in cells:
            [
                panel(
                    H,
                    t,
                    shrink(x, 0.003, 0.003),
                    q,
                    matword('LAMP', k['lamp']),
                    k['col'],
                    offset=-k.get('in', 0.026),
                    edge=lambda P, uv: (0.012, -0.002),
                )
                for x in _polys(g, 4e-4)
            ]
        for g in l.get('guides', []):
            pt.light_strip(
                H,
                t0,
                self.wrap(g['p'], 'r'),
                g.get('off', 0.012),
                g.get('w', 0.006),
                g.get('lamp', 'TAIL'),
                g.get('col', (205, 30, 26)),
                thick=0.006,
            )
        panel(
            H,
            t,
            shrink(pg, 0.0012, 0.004),
            q,
            matword('LENSRED' if l.get('lens', 'red') == 'red' else 'LENSCLEAR'),
            l.get('lenscol', (120, 8, 8)),
            offset=-0.0004,
            group='glass',
        )

    # ---- mirrors, handles, wipers, rails, moulding
    def hardware(self):
        b, p, H, M_, lod = self.b, self.p, self.half, self.m, self.lod
        if lod < 2:
            s, y = p['mirror'][:2]
            o = p['mirror'][2] if len(p['mirror']) > 2 else {}
            P, N = b.side.lift([[s, y]])
            mc = self.colors.get('mirror', ('PAINT', (255, 255, 255)))
            pt.mirror(H, P[0], paint=mc[0], cap=mc[1], lod=lod, **o)
            for h in p['handles']:
                pt.handle(H, b.side, h, lod=lod, paint=p.get('handle', 'PAINT'), **p.get('handle_o', {}))
        if lod == 0:
            f = T_(self.cut['ws_low'])
            w = f[-1, 1]
            at = lambda x, d: (float(np.interp(abs(x), f[:, 1], f[:, 0])) + d, x)
            x, y = np.meshgrid(np.linspace(-0.85, 0.85, 7) * w, np.linspace(0.03, 0.50, 5))
            self.info['wipers'] = pt.wipers(
                M_,
                b.top,
                [
                    (at(-0.76 * w, -0.03), at(-0.64 * w, 0.045), at(0.20 * w, 0.045), 1.45),
                    (at(0.06 * w, -0.03), at(0.20 * w, 0.045), at(0.84 * w, 0.05), 1.40),
                ],
                [at(u, v) for u, v in zip(x.ravel(), y.ravel())],
            )
            for k in p.get('fin', []):
                self.fin(k)
        if 'rails' in p and lod < 2:  # roof rails on feet
            o = p['rails']
            l = np.stack(
                [
                    np.linspace(o['s'][0], o['s'][1], 14 if lod == 0 else 5),
                    np.interp(np.linspace(o['s'][0], o['s'][1], 14 if lod == 0 else 5), *o['x']),
                ],
                1,
            )
            P, N = b.top.lift(l)
            u = np.linspace(-1, 1, len(P))
            h = o.get('h', 0.035) * np.clip(1.02 - np.abs(u) ** 9, 0.1, 1)
            sweep(
                H,
                P + [0, 1, 0] * h[:, None],
                rrect(0.014, 0.009, 0.006, 2)
                if lod == 0
                else [(-0.013, -0.009), (0.013, -0.009), (0.013, 0.009), (-0.013, 0.009)],
                matword(*o.get('mat', ('BLACK',))),
                o.get('col', (28, 28, 29)),
            )
            if lod == 0:
                [
                    rbox(
                        H,
                        P[k] + [0, 0.010, 0],
                        (0.012, 0.022, 0.045),
                        matword(*o.get('mat', ('BLACK',))),
                        o.get('col', (28, 28, 29)),
                        0.006,
                    )
                    for k in (0, len(P) // 2, -1)
                ]
        for m_ in p.get('mouldings', []):  # strips along the doors, chrome lines
            if lod < 2:
                l = spline2(m_['p'], n=26 if lod == 0 else 8)
                P, N = b.side.lift(l)
                sweep(
                    H,
                    P + N * 0.002,
                    rrect(m_['w'], 0.005, 0.003, 1),
                    matword(m_.get('mat', 'BLACK')),
                    m_.get('col', BLK),
                    normals=N,
                )
        if 'spoiler' in p and lod < 2:  # lip that carries the roof line on over the tailgate glass
            o = p['spoiler']
            f = spline2(self.cut['bl_top'])
            x = np.linspace(-1, 1, 11 if lod == 0 else 5) * o['w']
            se = np.interp(np.abs(x), f[:, 1], f[:, 0])
            P, N = b.top.lift(np.stack([se - 0.035, x], 1))
            ln = o['len'] * (1 - 0.35 * np.abs(x / o['w']) ** 5)
            mc = self.colors.get('roof', ('PAINT', (255, 255, 255)))
            R = [
                P + N * 0.003,
                P + np.stack([0 * x, -o['drop'] + 0 * x, ln], 1),
                P + np.stack([0 * x, -o['drop'] - o['th'] + 0 * x, ln - 0.008], 1),
                P + np.stack([0 * x, -o['th'] - 0.05 + 0 * x, 0.02 + 0 * x], 1),
            ]
            i = np.arange(len(x) - 1)
            for r0, r1 in zip(R[:-1], R[1:]):
                d = norm(np.cross(np.gradient(r0, axis=0), r1 - r0))
                d = d * (
                    1
                    if d[len(x) // 2] @ ([0, 1, 0] if r0 is R[0] else [0, 0, 1] if r0 is R[1] else [0, -1, 0]) > 0
                    else -1
                )
                _strip(
                    M_,
                    r0,
                    r1,
                    d,
                    d,
                    i,
                    i + 1,
                    matword(mc[0]),
                    mc[1],
                    r0[:, ::2],
                    r1[:, ::2],
                    1,
                    1 if r0 is not R[2] else 0.5,
                    'body',
                )
            for k, sg in ((0, -1), (-1, 1)):
                plate(M_, np.array([r[k] for r in R]), (sg, 0, 0), matword(mc[0]), mc[1])
        if lod == 0 and 'fuel' in p:  # filler door on the left side only: a dark joint line
            s, y, w, h, side = p['fuel']
            g = Polygon(rrect(w, h, 0.035, 4) + [s, y])
            E = Mesh()
            panel(
                E,
                b.side,
                g.buffer(0.0018).difference(g.buffer(-0.0018)),
                self.q,
                matword('BLACK'),
                (6, 6, 6),
                offset=0.0006,
            )
            M_.extend(E, mirror=side < 0)

    def fin(self, k):
        s, h = k
        P, _ = self.b.top.lift([[s, 0]])
        a = np.array([[-0.060, 0], [0.075, 0], [0.070, h * 0.6], [0.045, h], [0.020, h * 0.92]])
        w = np.array([0.020, 0.022, 0.008, 0.003, 0.003])
        for sg in (-1, 1):
            q = np.stack([sg * w, a[:, 1], a[:, 0]], 1) + P[0] - [0, 0.004, 0]
            plate(
                self.m,
                q,
                (sg, 0.35, 0),
                matword(*[self.colors.get('roof', ('PAINT',))[0]]),
                self.colors.get('roof', ('', (255, 255, 255)))[1],
            )

    # ---- pickup: back wall of the cab, open box, running boards
    def cab_corner(self):
        """rear corner of the cab from the roof down to the bed, as points on the body: side, roof and back wall are all cut along it"""
        b, c = self.b, self.cut
        return np.concatenate([b.top.lift(spline2(c['cab_top']))[0], b.side.lift(spline2(c['cab_end']))[0]])

    def bed(self):
        b, c, p, H, M_, q, lod = self.b, self.cut, self.p, self.half, self.m, self.q, self.lod
        k = p['bed']
        mv = b.move
        ch = Chart(b.solid, 'rear', s0=3.3, tilt=0)
        s0, s1, xi, y0 = k['s0'], k['s1'], k['x'], k['floor']
        high = lambda s, x: float(b.top.lift([[s, x]])[0][0, 1])
        y1, y2 = high(s0 + 0.1, xi) + 0.003, high(s1, 0) + 0.002
        dark, liner = matword('BLACK'), (30, 30, 31)
        mat, col = self.colors.get('quarter', ('PAINT', (255, 255, 255)))
        e = ch.uv(self.cab_corner())
        wall = both(poly(np.concatenate([mv(b.top, spline2(c['bl_top']), ch), e, [[0, e[-1, 1]]]])))
        win = fillet(both(poly(k['window'])), 0.05)
        if lod < 2:
            self.add(M_, ch, wall.difference(win), mat, col, gap=0.0015 if lod == 0 else 0, edge=None)
            self.screen(win, ch, dark=True)
            panel(M_, ch, wall.difference(win), LOW, matword('CABIN'), (40, 40, 41), offset=-0.05, flip=True)
        else:
            self.add(M_, ch, wall, mat, col, gap=0, edge=None)
            panel(M_, ch, win, LOW, matword('GLASSOPAQUE'), (10, 11, 12), offset=0.01)
        if lod == 2:
            plate(
                M_,
                [(-xi, y1 - 0.10, s0), (xi, y1 - 0.10, s0), (xi, y1 - 0.10, s1), (-xi, y1 - 0.10, s1)],
                (0, 1, 0),
                dark,
                liner,
                ao=0.5,
            )
            return
        x, yw = np.linspace(-1, 1, 13 if lod == 0 else 5) * e[-1, 0], e[-1, 1]
        A = ch.lift(np.stack([x, np.full(len(x), yw)], 1))[0]
        B = np.stack([x, np.full(len(x), yw - 0.056), np.maximum(A[:, 2] + 0.002, c['extra'][0][0] + 0.002)], 1)
        i = np.arange(
            len(x) - 1
        )  # below the back wall: a sloping ledge, then the lower wall in the slot between cab and box
        for P, Q, n in ((A, B, (0, 0.7, 0.7)), (B, B * [1, 0, 1] + [0, y0, 0], (0, 0, 1))):
            N = np.tile(norm(np.array(n, float)), (len(x), 1))
            _strip(M_, P, Q, N, N, i, i + 1, matword(mat), col, P[:, :2], Q[:, :2], 1, 1, 'body')
        rail = spline2(c['rail'])
        cap = poly(np.concatenate([rail, [[rail[-1, 0], xi], [s0, xi]]]))
        panel(H, b.top, cap, q, dark, (26, 26, 27), offset=0.004, edge=lambda P, uv: (0.012, 0))
        lid = mv(b.tail0, self.line(self.R['lid'][:3], 'r'), b.top)
        self.add(
            M_,
            b.top,
            flank(poly(np.concatenate([[[s1, 0]], lid, [[s1, lid[-1, 1]]]]))),
            'BLACK',
            (26, 26, 27),
            gap=0,
            edge=None,
        )
        quad = lambda m, P, N, u=(1, 1), **o: plate(
            m, P, N, dark, liner, np.array([[0, 0], [u[0], 0], [u[0], u[1]], [0, u[1]]]), **o
        )
        ws, wr, wx, wy = k['well']
        plate(
            M_,
            [(-0.92, y0 + 0.02, s1), (0.92, y0 + 0.02, s1), (0.92, 0.64, s1), (-0.92, 0.64, s1)],
            (0, 0, 1),
            matword('UNDER'),
            (14, 14, 14),
            ao=0.5,
        )  # behind the joint under the tailgate
        quad(H, [(xi, y0, s0), (xi, y0, s1), (xi, y1, s1), (xi, y1, s0)], (-1, 0, 0))
        plate(M_, [(-xi, y0, s0), (xi, y0, s0), (xi, y0, s1), (-xi, y0, s1)], (0, 1, 0), dark, liner)
        quad(M_, [(-xi, y0, s1), (xi, y0, s1), (xi, y2, s1), (-xi, y2, s1)], (0, 0, -1))
        slab(
            M_,
            poly(
                [
                    (-0.945, y0),
                    (0.945, y0),
                    (0.945, y1 - 0.012),
                    (0.80, y1 + 0.008),
                    (-0.80, y1 + 0.008),
                    (-0.945, y1 - 0.012),
                ]
            ),
            lambda uv: np.column_stack([uv, np.full(len(uv), s0)]),
            0.026,
            matword(mat),
            col,
            bevel=0.006 if lod == 0 else 0,
            back=True,
        )  # headboard
        rbox(
            H,
            ((wx + xi) / 2, (y0 + wy) / 2, ws),
            ((xi - wx) / 2, (wy - y0) / 2, wr),
            dark,
            liner,
            0.05 if lod == 0 else 0,
        )
        panel(H, b.side, poly(c['extra']), LOW, matword('UNDER'), (8, 8, 8), offset=-0.05)
        a, z = p['steps']['s']
        rbox(
            H,
            (p['steps']['x'] - 0.04, p['steps']['y'], (a + z) / 2),
            (0.075, 0.028, (z - a) / 2),
            dark,
            (24, 24, 25),
            0.018 if lod == 0 else 0,
        )
        if lod == 0:
            for x in np.linspace(-0.66, 0.66, 12):
                rbox(
                    M_,
                    (x, y0 + 0.004, (s0 + s1) / 2),
                    (0.028, 0.006, (s1 - s0) / 2 - 0.01),
                    dark,
                    liner,
                    0.003,
                    faces='Y',
                )
            P, N = b.rear0.lift([[0, k['handle']]])
            rbox(M_, P[0], (0.12, 0.030, 0.010), dark, (18, 18, 19), 0.008)

    # ---- van: sliding door joint and its rail, bulkhead behind the seats
    def slider(self):
        b, k = self.b, self.p['slide']
        if self.lod:
            return
        g = fillet(poly(k['p']), 0.06)
        E = Mesh()
        panel(
            E,
            b.side,
            g.buffer(0.0022).difference(g.buffer(-0.0022)),
            self.q,
            matword('BLACK'),
            (5, 5, 5),
            offset=0.0008,
        )
        (s0, y), (s1, _) = k['rail']
        panel(E, b.side, box(s0, y - 0.013, s1, y + 0.013), self.q, matword('BLACK'), (14, 14, 15), offset=0.0008)
        self.m.extend(E)

    # ---- underside, wheel wells, wheels
    def chassis(self):
        b, d, p, m, lod = self.b, self.b.d, self.p, self.m, self.lod
        L = self.L
        mt = matword('UNDER')
        s = np.linspace(0.16, L - 0.14, 24)
        w = b.plan(s) - 0.07
        yb = lambda s: np.interp(
            s,
            [0, 0.5, b.s1, b.s2, b.s2 + 0.5, L],
            [
                self.F['lip'][-1][1] + 0.03,
                self.sill + 0.01,
                self.sill,
                self.sill + 0.02,
                self.sill + 0.06,
                self.R['lip'][-1][1] + 0.04,
            ],
        )
        hub = p.get('design', {})
        pg = poly(np.concatenate([np.stack([s, w], 1), np.stack([s, -w], 1)[::-1]]))
        wells = []
        for sa, t, R in ((b.s1, d['tf'], self.R1), (b.s2, d['tr'], self.R2)):
            xi = t / 2 - d['tw'] / 2 - (0.09 if sa == b.s1 else 0.05)
            wells.append((sa, xi, R + 0.012))
            pg = pg.difference(flank(box(sa - R - 0.01, xi, sa + R + 0.01, 2)))
        P, T, _ = delaunay_in(
            pg.simplify(0.02), [resample(l, 0.02, 0.9) for l in _loops(pg.simplify(0.02))], np.zeros((0, 2))
        )
        X = np.stack([P[:, 1], yb(P[:, 0]), P[:, 0]], 1)
        a = np.cross(X[T[0, 1]] - X[T[0, 0]], X[T[0, 2]] - X[T[0, 0]])[1]
        m.add(X, (0, -1, 0), T if a < 0 else T[:, ::-1], mt, (18, 18, 18))
        lod < 2 and m.add(X + [0, 0.10, 0], (0, 1, 0), T[:, ::-1] if a < 0 else T, matword('CABIN'), (16, 16, 17))
        for sa, xi, R in wells:  # liner: half a drum around the wheel, closed on the inside
            n = (14, 8, 5)[lod]
            a = np.linspace(-0.42, np.pi + 0.42, n)
            y0 = b.r + 0.008
            arc = np.stack([np.cos(a) * R, np.sin(a) * R * self.sq], 1)
            xo = b.side.lift(np.array([[sa, y0 + R * self.sq * 0.98]]))[0][0, 0] - 0.012
            ring = lambda x: np.stack([np.full(n, x), np.maximum(arc[:, 1] + y0, self.ylow - 0.005), arc[:, 0] + sa], 1)
            N = np.stack([np.zeros(n), -np.sin(a), -np.cos(a)], 1)
            H = self.half
            i = np.arange(n - 1)
            _strip(H, ring(xi), ring(xo), N, N, i, i + 1, mt, (15, 15, 15), arc, arc, 0.5, 0.7, 'body')
            plate(H, ring(xi), (1, 0, 0), mt, (13, 13, 13), ao=0.5)
        des = p.get('wheel', {})
        idx = 1
        for sa, t in ((b.s1, d['tf']), (b.s2, d['tr'])):
            for sd in (-1, 1):
                pt.wheel(m, (sd * t / 2, b.r, sa), b.r, d['tw'], sd, idx, des, lod)
                idx += 1

    # ---- interior: lining with window openings, headliner, dash, seats, wheel, driver
    def cabin(self):
        if self.lod == 2:
            return
        b, p, c, H, M_, lod = self.b, self.p, self.cut, self.half, self.m, self.lod
        k = p['cabin']
        q = LOW
        mt = matword('CABIN')
        s0, s1 = k.get('from', c['ws_low'][-1][0] + 0.06), k.get('to', self.dlo.bounds[2] + 0.10)
        cx = b.polar
        up = b.move(b.top, self.upper, cx)
        up = up[(up[:, 0] > s0) & (up[:, 0] < s1)]
        low = b.move(b.side, np.stack([np.linspace(s1, s0, 12), np.full(12, self.sill + 0.12)], 1), cx)
        bands = (
            unary_union(
                [
                    poly([(a - w / 2, 0.5), (a + w / 2, 0.5), (t + w / 2, 1.9), (t - w / 2, 1.9)])
                    for a, t, w in p['pillars']
                ]
            )
            if p['pillars']
            else Polygon()
        )
        lin = poly(np.concatenate([up, low])).difference(
            unary_union([self.on(self.dlo.buffer(0.006).difference(bands), b.side, cx), self.arch(cx, 0.03)])
        )
        off = lambda P: np.where(P[:, 1] > b.belt(P[:, 2]) + 0.02, -0.035, -0.085)
        [panel(H, cx, g, q, mt, (30, 30, 31), offset=off, flip=True) for g in _polys(lin, 0.004)]
        panel(M_, b.top, self.roof.buffer(-0.01), q, mt, k.get('liner', (92, 90, 86)), offset=-0.040, flip=True)
        yb = float(b.belt(k['dash']))
        w = float(b.plan(k['dash'])) - 0.11
        sd = k['dash']
        a = k.get('dash_y', yb + 0.015)  # dash: a soft bridge under the windscreen, falling toward the knees
        x = np.linspace(-w, w, 9 if lod == 0 else 5)
        f = T_(c['ws_low'])
        sf = np.interp(np.abs(x), f[:, 1], f[:, 0]) + 0.015
        yf = b.top.lift(np.stack([sf, x], 1))[0][:, 1] - 0.025
        bow = -0.035 * (1 - (x / w) ** 2)
        rows = [(sf, yf)] + [
            (np.maximum(sd + bow + ds, sf + 0.01 * i), np.full_like(x, a + dy))
            for i, (ds, dy) in enumerate([(-0.10, 0.0), (0.08, -0.015), (0.15, -0.09), (0.12, -0.20), (0.08, -0.46)], 1)
        ]
        P = np.stack([np.stack([x, y_, s_], 1) for s_, y_ in rows])
        n = len(x)
        for r0, r1 in zip(P[:-1], P[1:]):
            i = np.arange(n - 1)
            N = norm(np.cross(np.gradient(r0, axis=0), r1 - r0))
            N = N * np.where(N[:, 1:2] + 0.4 * N[:, 2:] < 0, -1, 1)
            _strip(M_, r0, r1, N, N, i, i + 1, matword('CABIN'), (34, 34, 36), r0[:, ::2], r1[:, ::2], 1, 1, 'body')
        dx = k.get('driver', -0.37)
        if lod == 0:
            rbox(M_, (dx, a + 0.012, sd + 0.09), (0.17, 0.05, 0.05), mt, (22, 22, 23), 0.02)
            rbox(M_, (dx, a + 0.020, sd + 0.143), (0.14, 0.042, 0.004), matword('SCREEN'), (70, 90, 120), 0.003)
            rbox(
                M_,
                (0.0, a + 0.035, sd + 0.10),
                (0.13, 0.075, 0.010),
                matword('SCREEN'),
                (60, 80, 110),
                0.006,
                R=np.array([[1, 0, 0], [0, 0.97, 0.24], [0, -0.24, 0.97]]),
            )
            rbox(M_, (0, k['y'] - 0.02, k['rows'][0][0] + 0.12), (0.10, 0.10, 0.42), mt, (28, 28, 30), 0.03)
        wc = np.array([dx, a + 0.035, sd + 0.34])
        ax = norm(np.array([0, 0.42, 1.0]))
        R_ = frame(ax)
        n = 18 if lod == 0 else 8
        th = np.linspace(0, 2 * np.pi, n, endpoint=False)
        ring = wc + (np.stack([np.cos(th), np.sin(th), 0 * th], 1) * 0.185) @ R_.T
        sweep(M_, ring, circle(0.0155, 5 if lod == 0 else 3), matword('CABIN'), (18, 18, 19), up=ax, closed=True)
        if lod == 0:
            rbox(M_, wc - ax * 0.02, (0.075, 0.06, 0.02), mt, (20, 20, 21), 0.015, R=R_)
            [
                rbox(
                    M_,
                    wc + R_ @ np.array([x, y, -0.01]),
                    (0.06 if x else 0.015, 0.012 if x else 0.06, 0.006),
                    mt,
                    (30, 30, 31),
                    0.004,
                    R=R_,
                )
                for x, y in ((-0.11, 0), (0.11, 0), (0, -0.11))
            ]
        col = k.get('seat', (40, 40, 42))
        y = k['y']
        for s, kind in k['rows']:
            if kind == 'bench':
                pt.seat(M_, (0, y - 0.01, s), h=k.get('back', 0.56), lod=lod, col=col, bench=w - 0.10)
            else:
                [pt.seat(M_, (x, y, s), h=k.get('back', 0.60), lod=lod, col=col) for x in (dx, -dx)]
        if k.get('wall'):
            z = k['wall']
            h = b.top.lift([[z, 0]])[0][0, 1] - 0.06
            plate(
                M_,
                [
                    (-w, self.sill + 0.1, z),
                    (w, self.sill + 0.1, z),
                    (w - 0.04, h * 0.72, z),
                    (w - 0.14, h, z),
                    (-w + 0.14, h, z),
                    (-w + 0.04, h * 0.72, z),
                ],
                (0, 0, -1),
                mt,
                (60, 60, 61),
            )
        if k.get('shelf'):
            a0, a1 = k['shelf']
            ys = float(b.belt(a0)) - 0.005
            m = plate
            m(
                M_,
                [(-w + 0.08, ys, a0), (w - 0.08, ys, a0), (w - 0.16, ys + 0.02, a1), (-w + 0.16, ys + 0.02, a1)],
                (0, 1, 0),
                mt,
                (30, 30, 31),
            )
        pt.driver(M_, (dx, y, k['rows'][0][0]), wc, lod)

    def run(self):
        self.rear_zones()
        self.flanks()
        self.windows()
        self.tops()
        self.front()
        self.back()
        self.hardware()
        self.cabin()
        self.chassis()
        m = self.m
        if 'bed' in self.p:
            self.bed()
        if 'slide' in self.p:
            self.slider()
        for f in self.p.get('extras', []):
            f(self)
        m.extend(self.half)
        m.extend(self.half, mirror=True, remap=swap_sides)
        return m
