import { bez, Geo, type V3 } from '../geo.ts';
import { fillet, range } from './parts.ts';

export interface BikeOpt {
  style: 'road' | 'city' | 'wreck' | 'share';
  e?: boolean;
  /** sets the frame paint */
  frame: () => void;
}

/** a bicycle along +X (front), wheels on the ground, 1.75 m long. The share bike has the step-through frame, fat fork,
 *  skirt guard and front carrier of the city fleet */
export function bicycle(g: Geo, o: BikeOpt) {
  const sh = o.style === 'share',
    R = sh ? 0.335 : 0.345,
    wb = sh ? 0.56 : 0.51,
    tr = sh ? 0.022 : o.style === 'road' ? 0.013 : 0.019,
    A: V3 = [-wb, R, 0],
    F: V3 = [wb, R, 0],
    BB: V3 = [-0.09, 0.28, 0],
    seg = g.L(8, 5, 3),
    far = g.lod === 2;
  const wheel = (c: V3) => {
    g.m('tyre').torus(c, R - tr, tr, 'z', { ring: g.L(36, 20, 12), seg: g.L(8, 5, 3) });
    if (g.mid)
      g.m(sh ? 'white' : 'alu').torus(c, R - tr * 2 - 0.008, 0.009, 'z', { ring: g.L(36, 20, 12), seg: 4, flat: 1.2 });
    if (!far) {
      g.m('glass_spokes').at(c, 0, () => g.panel([0, 0, 0], (R - tr * 2) * 2, (R - tr * 2) * 2));
      g.m('steel_dark').rod([c[0], c[1], -0.055], [c[0], c[1], 0.055], sh ? 0.03 : 0.018, { seg: g.L(10, 6, 4) });
    }
  };
  wheel(A);
  const oneWheel = o.style === 'wreck';
  if (!oneWheel) wheel(F);
  const t = (a: V3, b: V3, r: number, r1 = r) => {
      o.frame();
      g.rod(a, b, r, { r1, seg, caps: false });
    },
    two = (a: V3, b: V3, r: number, w0: number, w1: number) => {
      for (const s of [-1, 1]) t([a[0], a[1], s * w0], [b[0], b[1], s * w1], r);
    };
  const S: V3 = sh ? [-0.24, 0.66, 0] : [-0.21, 0.73, 0],
    H0: V3 = [wb - 0.125, sh ? 0.66 : 0.69, 0],
    H1: V3 = [wb - 0.17, sh ? 0.86 : 0.83, 0];
  t(BB, S, 0.016);
  t(H0, H1, sh ? 0.026 : 0.02);
  two(BB, A, 0.009, 0.03, 0.055);
  two([S[0], S[1] - 0.03, 0], A, 0.008, 0.02, 0.055);
  if (sh) {
    o.frame();
    g.tube(bez([H1, [0.22, 0.62, 0], [0.12, 0.36, 0], BB], g.L(9, 5, 3)), 0.034, { seg, flat: 1.3 });
    g.tube(
      bez(
        [
          [H0[0] + 0.012, H0[1], 0],
          [0.24, 0.5, 0],
          [0.1, 0.3, 0],
          [BB[0], BB[1] - 0.03, 0],
        ],
        g.L(9, 5, 3),
      ),
      0.03,
      { seg, flat: 1.3 },
    );
  } else {
    t([S[0] + 0.01, S[1] - 0.01, 0], H1, 0.015);
    t(BB, H0, 0.018);
  }
  if (o.style !== 'wreck') {
    t([H0[0] + 0.004, H0[1] - 0.02, 0], [H0[0] + 0.02, H0[1] - 0.06, 0], 0.022);
    two([H0[0] + 0.016, H0[1] - 0.05, 0], F, sh ? 0.016 : 0.011, 0.045, 0.055);
  } else two([H0[0] + 0.016, H0[1] - 0.05, 0], [F[0], F[1], 0], 0.011, 0.045, 0.055);
  // seat, bars
  const sy = sh ? 0.97 : 0.93,
    sx = S[0] - 0.05;
  g.m('alu').rod(S, [sx, sy - 0.03, 0], 0.013, { seg, caps: false });
  g.m('sig_black');
  if (far) g.box([sx, sy, 0], [0.24, 0.05, 0.13]);
  else
    g.at([sx, sy, 0], 0, () =>
      g.patch(
        g.L(10, 6, 4),
        g.L(8, 6, 4),
        (u, v) => {
          const a = -u * 2 * Math.PI,
            k = Math.sin(v * Math.PI),
            x = 0.14 - v * 0.28,
            w = 0.02 + (0.06 * Math.max(0, v - 0.35)) / 0.65 + 0.012;
          return [x, 0.018 + Math.sin(a) * 0.028 * k ** 0.5 + 0.012 * (v - 0.4), Math.cos(a) * w * k ** 0.45];
        },
        { closed: true },
      ),
    );
  const by = sh ? 1.04 : o.style === 'road' ? 0.92 : 0.98,
    bx = H1[0] - 0.01;
  g.m('alu').rod(H1, [bx, by - 0.03, 0], 0.014, { seg, caps: false });
  if (o.style === 'road') {
    g.m('sig_black')
      .rod([bx + 0.09, by, -0.2], [bx + 0.09, by, 0.2], 0.013, { seg })
      .rod([bx, by - 0.02, 0], [bx + 0.09, by, 0], 0.013, { seg });
    if (!far)
      for (const s of [-1, 1])
        g.tube(
          fillet(
            [
              [bx + 0.09, by, s * 0.19],
              [bx + 0.2, by - 0.01, s * 0.205],
              [bx + 0.19, by - 0.15, s * 0.21],
              [bx + 0.05, by - 0.14, s * 0.21],
            ],
            0.06,
            g.L(4, 2, 1),
          ),
          0.014,
          { seg },
        );
  } else {
    g.m('sig_black').tube(
      [
        [bx - 0.09, by + 0.03, -0.31],
        [bx + 0.03, by, -0.12],
        [bx + 0.03, by, 0.12],
        [bx - 0.09, by + 0.03, 0.31],
      ],
      [0.017, 0.013, 0.013, 0.017],
      { seg },
    );
  }
  if (far) {
    if (sh) skirt(g, A, R, o);
    return;
  }
  // drivetrain
  g.m(sh ? 'sig_black' : 'steel_dark').at([BB[0], BB[1], 0.05], 0, () =>
    g.torus([0, 0, 0], 0.082, 0.006, 'z', { ring: g.L(20, 10, 8), seg: 4 }),
  );
  g.m('steel_dark');
  for (const s of [-1, 1]) {
    const a = s > 0 ? 0.6 : 0.6 + Math.PI,
      e: V3 = [BB[0] + Math.cos(a) * 0.168, BB[1] + Math.sin(a) * 0.168, s * 0.075];
    g.rod([BB[0], BB[1], s * 0.06], e, 0.0095, { seg: g.L(6, 4, 3) });
    g.m('sig_black').box([e[0], e[1], s * 0.125], [0.09, 0.022, 0.09], 0.005);
    g.m('steel_dark');
  }
  if (g.hi) {
    g.m('steel_dark');
    for (const s of [-1, 1])
      g.rod([BB[0], BB[1] + s * 0.082, 0.05], [A[0], A[1] + s * 0.04, 0.045], 0.0042, { seg: 4, caps: false });
    g.m('cable');
    if (!oneWheel)
      g.tube(
        bez(
          [
            [bx + 0.05, by, 0.14],
            [bx + 0.24, by - 0.05, 0.08],
            [H0[0] + 0.1, H0[1] + 0.05, 0.05],
            [H0[0] + 0.03, H0[1] - 0.05, 0.05],
          ],
          8,
        ),
        0.003,
        { seg: 4, caps: false },
      );
    if (o.style === 'city') {
      g.m('steel_dark');
      for (const s of [-1, 1])
        g.rod([A[0], A[1], s * 0.06], [A[0] - 0.05, 0.75, s * 0.06], 0.005, { seg: 4 }).rod(
          [A[0] - 0.2, 0.75, s * 0.06],
          [A[0] + 0.28, 0.75, s * 0.05],
          0.005,
          { seg: 4 },
        );
    }
  }
  if (o.style === 'city') {
    mudguard(g, A, R, 0, 200, 'sig_black');
    if (!oneWheel) mudguard(g, F, R, 20, 150, 'sig_black');
  }
  if (sh) {
    skirt(g, A, R, o);
    mudguard(g, F, R, 0, 150, o.e ? 'ebike_orange' : 'black'); // front carrier
    g.m('sig_black').at([H1[0] + 0.2, 0.93, 0], [0, 0, 8], () => {
      for (const s of [-1, 1])
        g.tube(
          fillet(
            [
              [-0.1, 0.12, s * 0.12],
              [0.16, 0.16, s * 0.12],
              [0.14, -0.06, s * 0.1],
              [-0.1, -0.08, s * 0.1],
            ],
            0.04,
            2,
          ),
          0.011,
          { seg: 5, closed: false },
        );
      g.box([0.02, -0.07, 0], [0.22, 0.016, 0.22], 0.004).box([0.155, 0.05, 0], [0.012, 0.18, 0.24], 0.003);
    });
    g.glow(2).at([A[0] - R * 0.78, 0.64, 0], -90, () => g.panel([0, 0, -0.03], 0.05, 0.025));
  }
}

/** arc of sheet metal over a wheel, from angle a0 to a1 (degrees, 0 = front) */
function mudguard(g: Geo, c: V3, R: number, a0: number, a1: number, fin: string) {
  const n = g.L(14, 7, 4),
    w = 0.028;
  g.m(fin).patch(
    1,
    n,
    (u, v) => {
      const a = ((a0 + (a1 - a0) * v) * Math.PI) / 180,
        r = R + 0.022 - Math.abs(u - 0.5) * 0.012;
      return [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, (0.5 - u) * w * 2];
    },
    { two: true },
  );
}

/** closed side panels over the rear wheel with the round fleet mark */
function skirt(g: Geo, c: V3, R: number, o: BikeOpt) {
  const n = g.L(12, 7, 4),
    r0 = R * 0.5,
    r1 = R + 0.012;
  for (const s of [-1, 1]) {
    const p: V3[] = [];
    for (const i of range(n + 1)) {
      const a = ((22 + (i / n) * 140) * Math.PI) / 180;
      p.push([c[0] + Math.cos(a) * r1, c[1] + Math.sin(a) * r1, s * 0.042]);
    }
    p.push([c[0] - r0 * 1.2, c[1] + r0 * 0.75, s * 0.046], [c[0] + r0 * 0.9, c[1] + r0 * 0.62, s * 0.046]);
    const uv = p.map(
      q =>
        [0.5 + (s > 0 ? 1 : -1) * ((q[0] - c[0]) / (R * 2.1)), 1.12 - (q[1] - c[1]) / (R * 1.05)] as [number, number],
    );
    o.e ? g.m('ebike_orange') : g.art('guard');
    g.flat(s > 0 ? [...p].reverse() : p, [0, 0, s], s > 0 ? [...uv].reverse() : uv);
  }
  if (g.mid) mudguard(g, c, R, 10, 175, o.e ? 'ebike_orange' : 'white');
}
