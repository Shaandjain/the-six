/** Turns wire links (pole to pole, across the street, to a house) into sagging lines. */
import { hash2 } from '../core/rng';
import { clamp, quat, type Quat, type Vec3 } from '../core/math';
import type { Rib } from './far';
import { FIN_ID } from './finishes';
import { variantOn, type Attach, type VariantRec } from './format';

export type Links = ArrayLike<number>;

/** what stands at one end of a wire */
export interface Pole {
  rec: Pick<VariantRec, 'attach'>;
  seed: number;
  q: Quat;
}

/** the pole at x, z; `name` is what to expect there while nothing is known yet */
type PoleOf = (name: string, x: number, z: number, yaw: number) => Pole;
type Kind = Attach['kind'];

const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

const len = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** sag in metres of a 35 m span */
const SAG: Record<Kind, number> = { prim: 0.42, neut: 0.5, sec: 0.55, tel: 0.75, span: 0.3, drop: 0.6, guy: 0 };

/** sag grows with the square of the span; long spans are pulled tighter, so that trucks still pass under them */
const droop = (l: number, at: number) => {
  const s = l / at;
  return s < 1 ? s * s : 1.2 * s - 0.2;
};

const CABLE = FIN_ID.cable,
  COPPER = FIN_ID.bronze,
  STEEL = FIN_ID.steel_dark,
  INSUL = FIN_ID.porcelain;

export function spanLines(L: Links, kinds: ArrayLike<number>, pole: PoleOf): Rib[] {
  const out: Rib[] = [],
    contact: [Vec3, Vec3][] = [],
    /** hooks of span wires */
    tops: Vec3[] = [],
    /** where a contact wire is held */
    held: Vec3[] = [];
  const foot = (o: number): Vec3 => [L[o], L[o + 1], L[o + 2]];
  const line = (a: Vec3, b: Vec3, r: number, sag: number, fin: number, far = 700, bright = false) =>
    out.push({ a, b, ra: r, rb: r, sag, fin, near: 0, far, bright });
  /** where wires are fixed to the pole at one end of a link */
  const ends = (o: number, name: string) => {
    const [x, y, z] = foot(o),
      { rec, seed, q } = pole(name, x, z, L[o + 3]);
    return rec.attach
      .filter(a => variantOn(a.g, seed))
      .map(a => {
        const p = quat.rot(q, a.p);
        return { kind: a.kind, r: a.r, p: [p[0] + x, p[1] + y, p[2] + z] as Vec3 };
      });
  };
  const hook = (o: number, name: string, kind: Kind) => ends(o, name).find(q => q.kind === kind);
  /** porcelain strain insulator `d` metres from p on the way to q */
  const insulator = (p: Vec3, q: Vec3, d: number) => {
    const l = Math.max(1, len(p, q)),
      t = Math.min(0.4, d / l);
    line(mix(p, q, t), mix(p, q, t + 0.16 / l), 0.03, 0, INSUL, 220);
  };
  /** hydro line: every wire goes to the same place on the next pole */
  const hydro = (o: number, rnd: (n: number) => number) => {
    const A = ends(o, 'hydro_pole'),
      B = ends(o + 4, 'hydro_pole');
    for (const kind of ['prim', 'neut', 'sec', 'tel'] as const) {
      const b = B.filter(q => q.kind === kind);
      A.filter(q => q.kind === kind).forEach((p, j) => {
        const q = b[Math.min(j, b.length - 1)];
        if (q)
          line(
            p.p,
            q.p,
            p.r,
            SAG[kind] * droop(len(p.p, q.p), 35) * (0.8 + 0.5 * rnd(j + kind.length)),
            CABLE,
            kind === 'tel' ? 700 : 520,
          );
      });
    }
  };
  /** wire across the street: hangs from both poles and is pulled down where it carries a contact wire */
  const span = (o: number) => {
    const P = hook(o, 'catenary_pole', 'span')?.p,
      Q = hook(o + 4, 'catenary_pole', 'span')?.p;
    if (!P || !Q) return;
    const dx = Q[0] - P[0],
      dz = Q[2] - P[2],
      l = Math.hypot(dx, dz),
      hold: { t: number; y: number; p: Vec3 }[] = [];
    tops.push(P, Q);
    for (const [c, d] of contact) {
      const ex = d[0] - c[0],
        ez = d[2] - c[2],
        det = dx * ez - dz * ex;
      if (Math.abs(det) < 1e-6) continue;
      const t = ((c[0] - P[0]) * ez - (c[2] - P[2]) * ex) / det,
        u = ((c[0] - P[0]) * dz - (c[2] - P[2]) * dx) / det;
      if (t < 0.04 || t > 0.96 || u < -0.02 || u > 1.02) continue;
      const p = mix(c, d, clamp(u, 0, 1));
      if (!hold.some(h => Math.abs(h.t - t) * l < 0.3)) hold.push({ t, y: p[1] + 0.16, p });
    }
    hold.sort((x, y) => x.t - y.t);
    const pts: Vec3[] = [P, ...hold.map((h): Vec3 => [P[0] + dx * h.t, h.y, P[2] + dz * h.t]), Q];
    pts.slice(1).forEach((q, j) => line(pts[j], q, 0.0055, hold.length ? 0.06 : 0.35, STEEL, 420));
    for (const { p, y } of hold) {
      held.push(p);
      line([p[0], y + 0.02, p[2]], p, 0.018, 0, STEEL, 200);
    }
    insulator(pts[0], pts[1], 0.75);
    insulator(pts[pts.length - 1], pts[pts.length - 2], 0.75);
  };
  /** service drop to a house */
  const drop = (o: number, rnd: (n: number) => number) => {
    const a = hook(o, 'hydro_pole', 'drop'),
      b = foot(o + 4);
    if (!a) return;
    line(a.p, b, a.r, SAG.drop * droop(len(a.p, b), 25) * (0.7 + 0.7 * rnd(3)) + 0.12, CABLE, 380);
  };
  // contact wires first, the spans need to know them
  for (let i = 0; i < kinds.length; i++)
    if (kinds[i] === 2) {
      const a = foot(i * 8),
        b = foot(i * 8 + 4);
      contact.push([a, b]);
      line(a, b, 0.0062, 0.05 * Math.min(1, (len(a, b) / 30) ** 2), COPPER, 650, true);
    }
  for (let i = 0; i < kinds.length; i++) {
    const o = i * 8,
      rnd = (n: number) => hash2(Math.round(L[o] * 10) + n * 131, Math.round(L[o + 2] * 10)) / 4294967296;
    if (kinds[i] === 0) hydro(o, rnd);
    else if (kinds[i] === 1) span(o);
    else if (kinds[i] === 3) drop(o, rnd);
  }
  if (!tops.length) return out;
  // where the contact wire bends it is pulled outward by wires to the poles around the crossing: the web over every
  // streetcar junction
  const joints = new Map<string, { p: Vec3; dirs: Vec3[] }>();
  for (const [a, b] of contact)
    for (const [p, q] of [
      [a, b],
      [b, a],
    ]) {
      const k = Math.round(p[0] * 5) + ',' + Math.round(p[2] * 5),
        j = joints.get(k) ?? { p, dirs: [] },
        l = Math.max(0.01, len(p, q));
      j.dirs.push([(q[0] - p[0]) / l, 0, (q[2] - p[2]) / l]);
      joints.set(k, j);
    }
  for (const {
    p,
    dirs: [d0, d1],
  } of joints.values()) {
    if (!d1) continue;
    const nx = -(d0[0] + d1[0]),
      nz = -(d0[2] + d1[2]),
      bend = Math.hypot(nx, nz);
    if (bend < 0.03 || bend > 1 || held.some(h => len(h, p) < 4.5)) continue;
    let best: Vec3 | null = null,
      q = 32;
    for (const t of tops) {
      const x = t[0] - p[0],
        z = t[2] - p[2],
        d = Math.hypot(x, z);
      if (d > 3 && d < q && (x * nx + z * nz) / (d * bend) > 0.62) {
        q = d;
        best = t;
      }
    }
    if (!best) continue;
    const w: Vec3 = [p[0], p[1] + 0.06, p[2]];
    held.push(p);
    line(best, w, 0.005, 0.02 * (q / 10) ** 2, STEEL, 420);
    insulator(best, w, 0.75);
    insulator(w, best, 0.9);
  }
  return out;
}
