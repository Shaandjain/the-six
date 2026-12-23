/** Animals, facing -Z. Every part is tied to a bone, which the vertex shader moves from a few live numbers per animal
 *  (src/props/life.ts). Bodies are skins through cross-sections. Markings are painted on by region, so both colours
 *  share their normals and show no seam. */
import { BONE, SPECIES } from '../../../src/props/format.ts';
import { add, cross, Geo, mul, norm, sub, type V3 } from '../geo.ts';
import { range, type Model } from './parts.ts';

const { PI, sin, cos, min, max } = Math;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const part = (g: Geo, sp: number, bone: number, fin: string) => g.kind(fin, 15, sp * 8 + bone);

/** z and y of the centre, half width, height above and below the centre, tilt of the axis in degrees: 0 forward, 90
 *  up */
type Section = [z: number, y: number, w: number, up: number, down: number, tilt?: number];
/** point at angle a from the top (positive toward +X) and t = 0 at the first section to 1 at the last */
type Skin = (a: number, t: number) => V3;
/** finish at an angle 0 (back) .. PI (belly), the same on both sides; r = random number of a tuft, 0.5 on the skin
 *  itself */
type Paint = (a: number, t: number, r: number) => string;

/** smooth skin through sections listed from tail to nose; swell pushes regions such as a folded wing outward */
function through(sec: Section[], swell: (a: number, t: number) => number = () => 0): Skin {
  const n = sec.length - 1;
  const at = (t: number, k: number) => {
    // Catmull-Rom
    const f = min(n - 1e-6, max(0, t * n)),
      i = Math.floor(f),
      s = f - i,
      q = (j: number) => sec[max(0, min(n, j))][k] ?? 0,
      [a, b, c, d] = [q(i - 1), q(i), q(i + 1), q(i + 2)];
    return b + 0.5 * s * (c - a + s * (2 * a - 5 * b + 4 * c - d + s * (3 * (b - c) + d - a)));
  };
  return (a, t) => {
    const b = a % (2 * PI),
      e = 1 + swell(b > PI ? 2 * PI - b : b, t),
      tilt = (at(t, 5) * PI) / 180,
      h = cos(a) * max(5e-4, at(t, cos(a) > 0 ? 3 : 4)) * e;
    return [sin(a) * max(5e-4, at(t, 2)) * e, at(t, 1) + h * cos(tilt), at(t, 0) + h * sin(tilt)];
  };
}

/** draws a skin in nu by nv faces. girth = metres around it, for the scale of the fur */
function hide(g: Geo, sp: number, bone: number, f: Skin, [nu, nv]: [number, number], paint: Paint, girth = 0.4) {
  const W = nu + 1,
    p: V3[] = [],
    n: V3[] = [],
    id = (i: number, j: number) => j * W + i,
    made = new Map<string, number>();
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      p.push(f((i / nu) * 2 * PI, j / nv));
      n.push([0, 0, 0]);
    }
  const quads = range(nu * nv).map(k => {
    const i = k % nu,
      j = (k / nu) | 0;
    return [id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)];
  });
  for (const q of quads) {
    const k = cross(sub(p[q[2]], p[q[0]]), sub(p[q[3]], p[q[1]]));
    for (const m of q) n[m] = add(n[m], k);
  }
  for (let j = 0; j <= nv; j++) n[id(0, j)] = n[id(nu, j)] = add(n[id(0, j)], n[id(nu, j)]);
  quads.forEach((q, k) => {
    const a = (((k % nu) + 0.5) / nu) * 2 * PI,
      fin = paint(a > PI ? 2 * PI - a : a, (((k / nu) | 0) + 0.5) / nv, 0.5);
    part(g, sp, bone, fin);
    const [v0, v1, v2, v3] = q.map(m => {
      let v = made.get(fin + m);
      if (v === undefined) made.set(fin + m, (v = g.v(p[m], norm(n[m]), [((m % W) / nu) * girth, p[m][2]])));
      return v;
    });
    g.quad(v0, v1, v2, v3);
  });
}

/** loose tufts lying close over a skin: they break the outline and mix the colours of the coat. Near model only */
function tufts(g: Geo, sp: number, bone: number, f: Skin, n: number, len: number, paint: Paint, lift = 0.12) {
  if (!g.hi) return;
  let s = 9;
  const R = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296,
    e = 0.01;
  for (let i = 0; i < n; i++) {
    const a = R() * 2 * PI,
      t = 0.03 + 0.94 * R(),
      p = f(a, t),
      du = norm(sub(f(a + e, t), p)),
      dv = norm(sub(f(a, t + e), f(a, t - e))),
      o = norm(cross(du, dv)),
      l = len * (0.6 + 0.8 * R()),
      w = l * 0.2,
      side = (R() - 0.5) * 0.5;
    const root = add(p, mul(o, 0.0004)),
      tip = add(root, [0, 1, 2].map(k => (o[k] * lift - dv[k] + du[k] * side) * l) as V3);
    part(g, sp, bone, paint(a > PI ? 2 * PI - a : a, t, R()));
    g.leaf([add(root, mul(du, w)), add(root, mul(du, -w)), tip], o, [], true);
  }
}

const eyes = (g: Geo, sp: number, x: number, y: number, z: number, r: number, fin = 'eye') => {
  if (g.mid) for (const k of [-1, 1]) part(g, sp, BONE.HEAD, fin).ball([k * x, y, z], r, { seg: g.L(8, 5, 4) });
};

/** The city's other mayor: hunched back, black mask between white brow and cheeks, five rings on the tail */
const raccoon: Model = {
  lod: [9, 24, 80],
  shadow: 30,
  reach: 0.25,
  build(g) {
    // grizzled: dark guard hairs along the back, paler toward the belly
    const S = SPECIES.RACCOON,
      coat: Paint = (a, _t, r) =>
        a > 2.5 ? 'fur_light' : r < 0.42 - a * 0.14 ? 'fur_ash' : r > 0.9 - a * 0.16 ? 'fur_sand' : 'fur_grey';
    const body = through([
      [0.285, 0.2, 0.004, 0.004, 0.004],
      [0.27, 0.205, 0.048, 0.05, 0.05],
      [0.225, 0.212, 0.09, 0.09, 0.08],
      [0.15, 0.215, 0.118, 0.118, 0.1],
      [0.06, 0.212, 0.124, 0.116, 0.108],
      [-0.03, 0.205, 0.114, 0.1, 0.1],
      [-0.11, 0.203, 0.098, 0.088, 0.094],
      [-0.17, 0.216, 0.082, 0.076, 0.084],
      [-0.215, 0.236, 0.062, 0.06, 0.066],
      [-0.24, 0.246, 0.02, 0.02, 0.02],
    ]);
    hide(g, S, 0, body, g.L([22, 22], [12, 10], [7, 6]), () => 'fur_grey', 0.7);
    tufts(g, S, 0, body, 1500, 0.03, coat);
    const head = through([
      [-0.165, 0.262, 0.004, 0.004, 0.004],
      [-0.182, 0.264, 0.066, 0.06, 0.056],
      [-0.21, 0.268, 0.094, 0.074, 0.066],
      [-0.235, 0.267, 0.093, 0.07, 0.064],
      [-0.262, 0.26, 0.07, 0.06, 0.054],
      [-0.285, 0.25, 0.046, 0.043, 0.042],
      [-0.306, 0.242, 0.031, 0.027, 0.03],
      [-0.33, 0.237, 0.022, 0.018, 0.021],
      [-0.346, 0.236, 0.015, 0.013, 0.013],
      [-0.351, 0.236, 0.001, 0.001, 0.001],
    ]);
    const face: Paint = (a, t) =>
      t > 0.83
        ? 'sig_black'
        : t < 0.2
          ? 'fur_grey'
          : t > 0.63
            ? a < 0.6
              ? 'fur_dark'
              : 'fur_light'
            : t > 0.34
              ? a < 0.3
                ? 'fur_dark'
                : t < 0.47 && a < 0.9
                  ? 'fur_light'
                  : a < 1.95
                    ? 'fur_black'
                    : 'fur_light'
              : t > 0.25 && a > 0.8 && a < 2.3
                ? 'fur_light'
                : 'fur_grey';
    hide(g, S, BONE.HEAD, head, g.L([24, 24], [14, 12], [8, 6]), face, 0.4);
    tufts(
      g,
      S,
      BONE.HEAD,
      (a, t) => head(a, t * 0.5),
      260,
      0.022,
      (a, t, r) => (t < 0.45 && r < 0.3 ? 'fur_ash' : face(a, t * 0.5, r)),
    );
    eyes(g, S, 0.044, 0.281, -0.276, 0.0088);
    for (const k of [-1, 1])
      g.at([k * 0.062, 0.328, -0.2], [10, 0, -k * 20], () => {
        part(g, S, BONE.HEAD, 'fur_light').ball([0, 0.016, 0.003], [0.032, 0.034, 0.011], { seg: g.L(12, 7, 4) });
        if (g.mid)
          part(g, S, BONE.HEAD, 'fur_dark').ball([0, 0.012, -0.004], [0.023, 0.026, 0.009], { seg: g.L(10, 6, 4) });
      });
    const limb = (bone: number, up: V3[], ru: number[], low: V3[], rl: number[]) => {
      part(g, S, bone, 'fur_grey').tube(up, ru, { seg: g.L(10, 6, 4) });
      part(g, S, bone, 'fur_black').tube(low, rl, { seg: g.L(8, 5, 4) });
    };
    for (const k of [-1, 1]) {
      limb(
        k > 0 ? BONE.FL : BONE.FR,
        [
          [k * 0.03, 0.24, -0.12],
          [k * 0.056, 0.185, -0.125],
          [k * 0.066, 0.12, -0.118],
          [k * 0.064, 0.06, -0.135],
        ],
        [0.02, 0.05, 0.036, 0.024],
        [
          [k * 0.064, 0.064, -0.134],
          [k * 0.064, 0.022, -0.138],
          [k * 0.066, 0.011, -0.16],
          [k * 0.068, 0.008, -0.192],
        ],
        [0.023, 0.018, 0.016, 0.01],
      );
      limb(
        k > 0 ? BONE.BL : BONE.BR,
        [
          [k * 0.02, 0.26, 0.17],
          [k * 0.062, 0.195, 0.16],
          [k * 0.084, 0.125, 0.135],
          [k * 0.08, 0.062, 0.19],
        ],
        [0.03, 0.076, 0.054, 0.024],
        [
          [k * 0.08, 0.066, 0.188],
          [k * 0.08, 0.024, 0.195],
          [k * 0.081, 0.012, 0.165],
          [k * 0.084, 0.009, 0.11],
        ],
        [0.024, 0.019, 0.017, 0.011],
      );
    }
    const tail = through(
        range(8).map((i): Section => {
          const t = 1 - i / 7,
            r = t > 0.98 ? 0.006 : 0.034 + 0.016 * sin(min(1, t * 1.2) * PI);
          return [0.25 + 0.3 * t, 0.21 - 0.14 * t + 0.05 * t * t, r, r, r, 22 - 18 * t];
        }),
      ),
      ring: Paint = (_a, t) => ((t * 11) % 2 < 1 ? 'fur_black' : 'fur_light');
    hide(g, S, BONE.TAIL, tail, g.L([12, 22], [7, 11], [5, 11]), ring, 0.24);
    tufts(g, S, BONE.TAIL, tail, 620, 0.019, ring, 0.35);
  },
};

/** black squirrel, the usual one downtown */
const squirrel: Model = {
  lod: [7, 18, 50],
  shadow: 16,
  reach: 0.15,
  build(g) {
    const S = SPECIES.SQUIRREL,
      coat: Paint = (_a, _t, r) => (r > 0.7 ? 'fur_dark' : 'fur_black'),
      F: Paint = () => 'fur_black';
    const body = through([
      [0.088, 0.052, 0.002, 0.002, 0.002],
      [0.078, 0.055, 0.025, 0.027, 0.022],
      [0.045, 0.063, 0.038, 0.041, 0.034],
      [0.008, 0.068, 0.035, 0.037, 0.035],
      [-0.027, 0.074, 0.029, 0.03, 0.03],
      [-0.055, 0.082, 0.024, 0.025, 0.026],
      [-0.074, 0.09, 0.018, 0.018, 0.019],
      [-0.086, 0.094, 0.004, 0.004, 0.004],
    ]);
    hide(g, S, 0, body, g.L([16, 14], [9, 7], [6, 4]), F, 0.22);
    tufts(g, S, 0, body, 260, 0.013, coat);
    hide(
      g,
      S,
      BONE.HEAD,
      through([
        [-0.053, 0.094, 0.002, 0.002, 0.002],
        [-0.062, 0.095, 0.017, 0.017, 0.016],
        [-0.078, 0.097, 0.022, 0.021, 0.019],
        [-0.095, 0.0955, 0.019, 0.0175, 0.0165],
        [-0.11, 0.091, 0.0115, 0.0105, 0.011],
        [-0.119, 0.088, 0.006, 0.0055, 0.006],
        [-0.1225, 0.0875, 0.001, 0.001, 0.001],
      ]),
      g.L([14, 12], [8, 6], [5, 4]),
      F,
      0.12,
    );
    for (const k of [-1, 1])
      g.at([k * 0.014, 0.112, -0.076], [4, 0, -k * 14], () =>
        part(g, S, BONE.HEAD, 'fur_black').ball([0, 0.007, 0], [0.0075, 0.012, 0.004], { seg: g.L(8, 5, 4) }),
      );
    eyes(g, S, 0.0185, 0.1, -0.095, 0.0042);
    for (const [b, x, z, h] of [
      [BONE.FL, 0.02, -0.055, 0],
      [BONE.FR, -0.02, -0.055, 0],
      [BONE.BL, 0.03, 0.045, 1],
      [BONE.BR, -0.03, 0.045, 1],
    ] as const)
      part(g, S, b, 'fur_black').tube(
        [
          [x * 0.4, h ? 0.082 : 0.078, z],
          [x, 0.055, z],
          [x * 1.15, 0.026, z + (h ? 0.012 : 0)],
          [x * 1.15, 0.005, z - 0.004],
          [x * 1.15, 0.004, z - (h ? 0.034 : 0.018)],
        ],
        h ? [0.01, 0.027, 0.015, 0.008, 0.005] : [0.006, 0.014, 0.008, 0.006, 0.004],
        { seg: g.L(8, 5, 3) },
      );
    // the tail rises behind the back and rolls over at the top
    const n = 9,
      tail = through(
        range(n).map((i): Section => {
          const t = 1 - i / (n - 1),
            a = -20 + 195 * t ** 0.8,
            r = t > 0.99 ? 0.003 : 0.012 + 0.025 * sin((0.1 + 0.82 * t) * PI);
          return [
            0.07 + 0.05 * sin(t * 1.7 * PI * 0.62) + 0.03 * t * t,
            0.055 + 0.165 * sin(t * 1.62),
            r * 1.25,
            r,
            r,
            180 - a,
          ];
        }),
      );
    hide(g, S, BONE.TAIL, tail, g.L([12, 16], [7, 8], [5, 5]), F, 0.2);
    tufts(g, S, BONE.TAIL, tail, 520, 0.026, coat, 0.55);
  },
};

/** a folded wing: 1 inside the given range of angle and t, with soft borders */
const fold = (a0: number, a1: number, t0: number, t1: number, k: number) => (a: number, t: number) => {
  const s = (x: number, w: number) => {
    const q = min(1, max(0, x / w));
    return q * q * (3 - 2 * q);
  };
  return k * s(a - a0, 0.25) * s(a1 - a, 0.12) * s(t - t0, 0.05) * s(t1 - t, 0.1);
};

/** three toes, near model only */
const toes = (g: Geo, sp: number, bone: number, x: number, z: number, l: number, r: number, fin: string) => {
  if (g.hi)
    for (const a of [-32, 0, 32])
      part(g, sp, bone, fin).rod([x, r, z], [x - sin((a * PI) / 180) * l, r, z - cos((a * PI) / 180) * l], r, {
        r1: r * 0.5,
        seg: 4,
      });
};

/** variant 0 stands with folded wings, variant 1 flies */
const pigeon: Model = {
  variants: [1, 1],
  lod: [7, 20, 80],
  shadow: 18,
  reach: 0.12,
  build(g, v) {
    const S = SPECIES.PIGEON,
      grid = g.L([18, 28], [10, 13], [6, 6]) as [number, number];
    const body = v
      ? through([
          [0.13, 0.1, 0.002, 0.002, 0.002],
          [0.115, 0.1, 0.02, 0.012, 0.012],
          [0.07, 0.1, 0.04, 0.03, 0.032],
          [0.0, 0.1, 0.053, 0.046, 0.05],
          [-0.06, 0.104, 0.046, 0.04, 0.046],
          [-0.1, 0.111, 0.03, 0.027, 0.03],
          [-0.112, 0.114, 0.012, 0.012, 0.012],
        ])
      : through(
          [
            [0.135, 0.103, 0.002, 0.002, 0.002],
            [0.118, 0.106, 0.021, 0.012, 0.013],
            [0.08, 0.113, 0.042, 0.028, 0.034, 3],
            [0.035, 0.124, 0.056, 0.044, 0.049, 8],
            [-0.012, 0.136, 0.06, 0.052, 0.058, 14],
            [-0.052, 0.152, 0.052, 0.047, 0.054, 28],
            [-0.078, 0.172, 0.037, 0.034, 0.038, 48],
            [-0.089, 0.19, 0.0265, 0.0265, 0.027, 64],
            [-0.095, 0.202, 0.008, 0.008, 0.008, 66],
          ],
          fold(0.4, 1.8, 0.05, 0.62, 0.09),
        );
    // folded wing: pale, two dark bars, dark tips over the tail
    hide(
      g,
      S,
      0,
      body,
      grid,
      (a, t) =>
        t > (v ? 0.8 : 0.76)
          ? 'feather_neck'
          : v || a < 0.45 || a > 1.75 || t > 0.6
            ? 'feather'
            : t < 0.11 || (t > 0.18 && t < 0.25) || (t > 0.3 && t < 0.37 && a > 0.7)
              ? 'feather_dark'
              : 'feather_light',
      0.3,
    );
    const head = v
      ? through([
          [-0.085, 0.108, 0.003, 0.003, 0.003],
          [-0.097, 0.111, 0.027, 0.026, 0.028],
          [-0.112, 0.117, 0.022, 0.021, 0.022],
          [-0.125, 0.122, 0.019, 0.019, 0.019],
          [-0.14, 0.123, 0.016, 0.016, 0.015],
          [-0.15, 0.121, 0.007, 0.007, 0.006],
          [-0.153, 0.12, 0.001, 0.001, 0.001],
        ])
      : through([
          [-0.076, 0.17, 0.004, 0.004, 0.004, 55],
          [-0.084, 0.181, 0.0275, 0.0275, 0.028, 62],
          [-0.092, 0.194, 0.0255, 0.0255, 0.0255, 68],
          [-0.098, 0.205, 0.021, 0.021, 0.021, 62],
          [-0.105, 0.214, 0.0195, 0.02, 0.02, 30],
          [-0.117, 0.216, 0.017, 0.017, 0.0165, 0],
          [-0.129, 0.2135, 0.0085, 0.0085, 0.0075, -8],
          [-0.133, 0.212, 0.001, 0.001, 0.001, -8],
        ]);
    hide(
      g,
      S,
      BONE.HEAD,
      head,
      g.L([14, 14], [8, 7], [5, 4]),
      (_a, t) => (t < (v ? 0.36 : 0.44) ? 'feather_neck' : 'feather'),
      0.13,
    );
    const hy = v ? 0.121 : 0.213,
      hz = v ? -0.147 : -0.126;
    part(g, S, BONE.HEAD, 'sig_black').rod([0, hy, hz], [0, hy - 0.005, hz - 0.022], 0.0052, { r1: 0.0016, seg: 6 });
    eyes(g, S, 0.0172, hy + 0.004, hz + 0.011, 0.0042, 'eye_orange');
    // tail: folded flat when standing, a fan in the air, dark band at the end
    const fan = (b0: number, b1: number, fin: string) =>
      part(g, S, 0, fin).patch(
        g.L(6, 3, 1),
        1,
        (a, b) => {
          const t = lerp(b1, b0, b),
            w = v ? lerp(0.034, 0.125, t) : lerp(0.032, 0.044, t),
            c = (a - 0.5) * 2;
          return [
            c * w * 0.5,
            (v ? 0.101 : 0.106 - 0.014 * t) + 0.004 * (1 - c * c),
            0.095 + t * (v ? 0.115 : 0.125) - (v ? 0.022 * c * c * t : 0),
          ];
        },
        { two: true, thick: 0.003 },
      );
    fan(0, 0.7, 'feather');
    fan(0.7, 1, 'feather_dark');
    for (const k of [-1, 1])
      if (v) {
        // open wing: pale coverts, two bars on the inner half, dark primaries that end in fingers. u root to tip, c
        // front to back
        const wing = (u0: number, u1: number, c0: number, c1: number, fin: string, nu: number, saw = 0) =>
          part(g, S, k > 0 ? BONE.WL : BONE.WR, fin).patch(
            nu,
            1,
            (a, b) => {
              const u = lerp(u0, u1, k > 0 ? 1 - a : a),
                t = lerp(c1, c0, b),
                chord = 0.125 * (1 - 0.35 * u) * min(1, (1.06 - u) * 4),
                i = Math.round((k > 0 ? 1 - a : a) * nu),
                end = t > 0.95 && saw ? 1 + saw * (i % 2 ? 0.28 : -0.12) : 1;
              return [
                k * (0.028 + u * 0.32),
                0.115 + 0.02 * sin(u * PI) - 0.012 * t * t,
                -0.06 - 0.03 * sin(u * 2.6) + 0.085 * u * u + t * chord * end,
              ];
            },
            { two: true, thick: 0.002 },
          );
        const n = g.L(8, 4, 2);
        wing(0, 1, 0, 0.55, 'feather_light', n);
        wing(0, 0.52, 0.55, 0.66, 'feather_dark', n >> 1);
        wing(0, 0.52, 0.66, 0.82, 'feather_light', n >> 1);
        wing(0, 0.52, 0.82, 1, 'feather_dark', n >> 1);
        wing(0.52, 1, 0.55, 1, 'feather_dark', g.L(10, 5, 2), g.mid ? 1 : 0);
      } else {
        const b = k > 0 ? BONE.FL : BONE.FR;
        part(g, S, b, 'coral').tube(
          [
            [k * 0.02, 0.085, 0.008],
            [k * 0.021, 0.045, 0.012],
            [k * 0.021, 0.005, 0],
          ],
          [0.009, 0.004, 0.0032],
          { seg: g.L(6, 4, 3) },
        );
        toes(g, S, b, k * 0.021, 0, 0.026, 0.0026, 'coral');
      }
  },
};

/** Ring-billed gull of the harbour: 0 stands, 1 sails on still wings. Grey mantle, white body and wing lining, black
 *  wing tips */
const gull: Model = {
  variants: [1, 1],
  lod: [12, 36, 170],
  shadow: 25,
  reach: 0.2,
  build(g, v) {
    const S = SPECIES.GULL,
      W = 'feather_white',
      grid = g.L([18, 20], [10, 10], [6, 6]) as [number, number];
    const body = v
      ? through([
          [0.18, 0.14, 0.002, 0.002, 0.002],
          [0.16, 0.14, 0.02, 0.016, 0.018],
          [0.09, 0.14, 0.046, 0.04, 0.044],
          [0.0, 0.14, 0.066, 0.056, 0.064],
          [-0.08, 0.145, 0.057, 0.05, 0.058],
          [-0.13, 0.151, 0.038, 0.034, 0.038],
          [-0.145, 0.153, 0.014, 0.014, 0.014],
        ])
      : through(
          [
            [0.2, 0.17, 0.002, 0.002, 0.002],
            [0.18, 0.173, 0.022, 0.014, 0.014],
            [0.12, 0.178, 0.047, 0.036, 0.04, 2],
            [0.05, 0.186, 0.068, 0.056, 0.062, 5],
            [-0.02, 0.193, 0.074, 0.063, 0.072, 8],
            [-0.075, 0.203, 0.063, 0.056, 0.066, 20],
            [-0.11, 0.222, 0.046, 0.043, 0.048, 42],
            [-0.127, 0.244, 0.036, 0.036, 0.037, 60],
            [-0.135, 0.258, 0.01, 0.01, 0.01, 62],
          ],
          fold(0.3, 1.85, 0.02, 0.62, 0.08),
        );
    hide(g, S, 0, body, grid, (a, t) => (!v && t < 0.62 && (a < 1.8 || t < 0.09) ? 'feather_light' : W), 0.36);
    const head = v
      ? through([
          [-0.11, 0.148, 0.004, 0.004, 0.004],
          [-0.13, 0.151, 0.037, 0.034, 0.037],
          [-0.155, 0.156, 0.031, 0.029, 0.031],
          [-0.178, 0.161, 0.027, 0.0275, 0.027],
          [-0.2, 0.161, 0.021, 0.022, 0.02],
          [-0.217, 0.158, 0.009, 0.009, 0.008],
          [-0.221, 0.157, 0.001, 0.001, 0.001],
        ])
      : through([
          [-0.108, 0.219, 0.006, 0.006, 0.006, 42],
          [-0.12, 0.234, 0.0385, 0.0385, 0.04, 54],
          [-0.131, 0.252, 0.0345, 0.0345, 0.0355, 62],
          [-0.14, 0.271, 0.029, 0.029, 0.03, 62],
          [-0.149, 0.287, 0.0265, 0.027, 0.0275, 38],
          [-0.165, 0.2945, 0.0245, 0.0255, 0.025, 5],
          [-0.182, 0.292, 0.015, 0.016, 0.0145, -5],
          [-0.192, 0.289, 0.001, 0.001, 0.001, -6],
        ]);
    hide(g, S, BONE.HEAD, head, g.L([14, 14], [8, 7], [5, 4]), () => W, 0.17);
    const hy = v ? 0.158 : 0.29,
      hz = v ? -0.212 : -0.182,
      tip: V3 = [0, hy - 0.007, hz - 0.05],
      bill = (t: number): V3 => [0, lerp(hy, tip[1], t), lerp(hz, tip[2], t)];
    for (const [a, b, fin] of [
      [0, 0.62, 'vinyl_yellow'],
      [0.62, 0.82, 'sig_black'],
      [0.82, 1, 'vinyl_yellow'],
    ] as const)
      if (g.mid || !a)
        part(g, S, BONE.HEAD, fin).rod(bill(a), bill(g.mid ? b : 1), 0.008 - 0.0045 * a, {
          r1: 0.008 - 0.0045 * b,
          seg: 6,
        });
    eyes(g, S, 0.0225, hy + 0.006, hz + 0.013, 0.0046);
    part(g, S, 0, W).patch(
      g.L(6, 3, 1),
      1,
      (a, b) => {
        const t = 1 - b,
          c = a * 2 - 1,
          w = lerp(0.034, v ? 0.085 : 0.03, t);
        return [c * w, (v ? 0.142 : 0.17 - 0.012 * t) - 0.006 * c * c, 0.13 + t * (v ? 0.14 : 0.1)];
      },
      { two: true, thick: 0.004 },
    );
    for (const k of [-1, 1])
      if (!v) {
        // black primaries crossed behind the tail, with white spots at the ends
        const b = k > 0 ? BONE.FL : BONE.FR;
        part(g, S, 0, 'fur_black').tube(
          [
            [k * 0.034, 0.196, 0.1],
            [k * 0.02, 0.188, 0.2],
            [-k * 0.004, 0.18, 0.285],
          ],
          [0.022, 0.016, 0.003],
          { seg: g.L(8, 5, 4), flat: 0.45 },
        );
        part(g, S, b, 'vinyl_yellow').tube(
          [
            [k * 0.024, 0.13, 0.008],
            [k * 0.026, 0.07, 0.014],
            [k * 0.026, 0.006, 0],
          ],
          [0.012, 0.005, 0.0045],
          { seg: g.L(6, 4, 3) },
        );
        toes(g, S, b, k * 0.026, 0, 0.042, 0.0034, 'vinyl_yellow');
      } else {
        // u root to tip, t leading to trailing edge: raised to the wrist, then swept back and drooping
        const at = (u: number, t: number, y: number): V3 => {
          const o = max(0, (u - 0.44) / 0.56),
            chord = 0.158 * (1 - 0.86 * o ** 1.7),
            w = sin(min(1, u / 0.44) * PI * 0.5);
          return [
            k * (0.04 + u * 0.53),
            0.152 + y + 0.055 * w - 0.075 * o ** 1.5 + 0.012 * sin(t * PI),
            -0.07 - 0.075 * w + 0.205 * o ** 1.35 + t * chord,
          ];
        };
        const skin = (up: boolean, u0: number, u1: number, t0: number, t1: number, fin: string, n: number) =>
          part(g, S, k > 0 ? BONE.WL : BONE.WR, fin).patch(n, g.L(2, 1, 1), (a, b) => {
            const c = up === k > 0 ? a : 1 - a;
            return at(lerp(u0, u1, c), lerp(t1, t0, b), up ? 0.003 : 0);
          });
        skin(true, 0, 0.8, 0, 0.86, 'feather_light', g.L(12, 6, 3));
        skin(true, 0, 0.8, 0.86, 1, W, g.L(12, 6, 3));
        skin(false, 0, 0.8, 0, 1, W, g.L(12, 6, 3));
        for (const up of [true, false]) skin(up, 0.8, 1, 0, 1, 'fur_black', g.L(5, 3, 1));
      }
  },
};

export const critters: Record<string, Model> = { raccoon, squirrel, pigeons: pigeon, gull };
