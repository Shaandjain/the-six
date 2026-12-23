/** Grows every plant model and writes public/veg/plants.pack.
 *      node tools/vegetation/grow.ts [--stats]                             (after leaves.py: the number of cards depends on how full they are)
 *      node tools/vegetation/grow.ts elm,oak --lines out.json              only prints and dumps these species, for tools/vegetation/bare.py
 *  A plant is (1) a skeleton: scaffold limbs placed by species habit, then space colonisation (Runions 2007) toward
 *  attractors spread through the crown, radii from the pipe model so the trunk ends at the wanted diameter; (2) leaf
 *  cards on the thin twigs, each with ambient visibility and a bent normal measured by marching through the crown's own
 *  leaf density. Cards are ranked so that any prefix of the ranking is a good coarser tree. */
import { gzipSync } from 'node:zlib';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { packWrite } from '../../src/core/pack.ts';
import { rng } from '../../src/core/rng.ts';
import { HABITS, SPECIES, heightOf, radiusOf, type Habit } from './species.ts';

type V = [number, number, number];

const add = (a: V, b: V, s = 1): V => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s],
  sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul = (a: V, s: number): V => [a[0] * s, a[1] * s, a[2] * s];

const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  len = (a: V) => Math.hypot(a[0], a[1], a[2]),
  norm = (a: V): V => {
    const l = len(a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };

const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  mix = (a: number, b: number, t: number) => a + (b - a) * t,
  clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));

const rot = (v: V, ax: V, a: number): V => {
  const c = Math.cos(a),
    s = Math.sin(a),
    k = dot(ax, v) * (1 - c),
    x = cross(ax, v);
  return [v[0] * c + x[0] * s + ax[0] * k, v[1] * c + x[1] * s + ax[1] * k, v[2] * c + x[2] * s + ax[2] * k];
};

const DEG = Math.PI / 180,
  GA = 2.399963;

interface Node {
  p: V;
  parent: number;
  dir: V;
  kids: number[];
  r: number;
  limb: number;
  flex: number;
  v: number;
}

interface Card {
  p: V;
  t: V;
  n: V;
  len: number;
  wid: number;
  cell: number;
  flip: number;
  limb: number;
  flex: number;
  ao: number;
  open: number;
  bent: V;
  hue: number;
}

export interface Plant {
  nodes: Node[];
  cards: Card[];
  H: number;
  R: number;
  base: number;
  rTrunk: number;
}

function valueNoise(seed: number) {
  const h = (x: number, y: number, z: number) => {
    let n =
      (Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(seed, 1274126177)) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  return (x: number, y: number, z: number) => {
    const i = Math.floor(x),
      j = Math.floor(y),
      k = Math.floor(z),
      s = (t: number) => t * t * (3 - 2 * t),
      u = s(x - i),
      v = s(y - j),
      w = s(z - k),
      L = (a: number, b: number, t: number) => a + (b - a) * t;
    return L(
      L(L(h(i, j, k), h(i + 1, j, k), u), L(h(i, j + 1, k), h(i + 1, j + 1, k), u), v),
      L(L(h(i, j, k + 1), h(i + 1, j, k + 1), u), L(h(i, j + 1, k + 1), h(i + 1, j + 1, k + 1), u), v),
      w,
    );
  };
}

export function growPlant(
  h: Habit,
  H: number,
  R: number,
  dbh: number,
  age: number,
  seed: number,
  cover: number,
): Plant {
  const r = rng(seed),
    N = valueNoise(seed & 0xffff),
    U = (a: number, b: number) => a + (b - a) * r(),
    nodes: Node[] = [],
    rTrunk = dbh / 200;
  const base = Math.min(h.base[2], H * mix(h.base[0], h.base[1], age)),
    CH = H - base;
  const prof = (t: number) => {
    const q = clamp(t) * (h.profile.length - 1),
      i = Math.min(h.profile.length - 2, Math.floor(q));
    return mix(h.profile[i], h.profile[i + 1], q - i);
  };
  /** crown radius at height y and azimuth a, with an uneven outline */
  const env = (y: number, a: number) => {
    const t = (y - base) / CH;
    if (t < 0 || t > 1) return 0;
    return (
      R *
      prof(t) *
      (1 +
        h.ragged * 2.2 * (N(Math.cos(a) * 1.3 + 9, Math.sin(a) * 1.3 + 9, t * 2.6 + 3) - 0.5) +
        h.ragged * 1.2 * (N(Math.cos(a) * 3 + 31, Math.sin(a) * 3 + 31, t * 6) - 0.5))
    );
  };
  const push = (p: V, parent: number, dir: V, limb: number) => {
    nodes.push({ p, parent, dir, kids: [], r: 0, limb, flex: 0, v: 0 });
    if (parent >= 0) nodes[parent].kids.push(nodes.length - 1);
    return nodes.length - 1;
  };
  const cards: Card[] = [];
  const D = h.step * mix(0.72, 1, age),
    up: V = [0, 1, 0];
  let limbs = 0;

  // ---- trunk(s) and scaffold
  const lean: V = [U(-1, 1) * 0.035, 0, U(-1, 1) * 0.035],
    stems = h.form === 'shell' || h.form === 'wall' ? 0 : r() < (h.stems ? 0.5 : 0) ? h.stems! : 1;
  const trunkTop =
    h.form === 'decurrent' ? base + CH * h.limbs.fork : h.form === 'excurrent' ? base + CH * h.limbs.fork : H * 0.985;
  const trunks: number[][] = [];
  for (let s = 0; s < stems; s++) {
    const a0 = U(0, 6.28),
      sp = stems > 1 ? 0.12 : 0,
      ids: number[] = [];
    let p: V = [Math.cos(a0) * sp, 0, Math.sin(a0) * sp],
      d: V = norm([lean[0] + Math.cos(a0) * sp, 1, lean[2] + Math.sin(a0) * sp]),
      id = push(p, -1, d, 0);
    ids.push(id);
    while (p[1] < trunkTop - (s ? CH * 0.12 : 0)) {
      const q = 0.5 * (h.form === 'whorl' ? 0.25 : 1);
      d = norm([d[0] + U(-1, 1) * 0.1 * q - p[0] * 0.03, d[1] + 0.12, d[2] + U(-1, 1) * 0.1 * q - p[2] * 0.03]);
      p = add(p, d, D);
      id = push(p, id, d, 0);
      ids.push(id);
    }
    trunks.push(ids);
  }
  const at = (y: number, s: number) => {
    const T = trunks[s];
    let b = T[0];
    for (const i of T) if (Math.abs(nodes[i].p[1] - y) < Math.abs(nodes[b].p[1] - y)) b = i;
    return b;
  };
  const phase = U(0, 6.28);

  if (h.form === 'decurrent' || h.form === 'excurrent') {
    const n = Math.round(
      mix(U(h.limbs.n[0], h.limbs.n[1]), h.limbs.n[0], h.form === 'decurrent' ? 1 - age * 0.8 : 1 - age),
    );
    const grown: { ids: number[]; L: number; order: number }[] = [];
    /** one limb: follows the habit's tropism until it runs out of crown or length */
    const limb = (id: number, d: V, no: number, reach: number, max: number, order: number) => {
      const ids = [id];
      let p = nodes[id].p,
        run = 0;
      const k = order > 1 ? 0.17 : 0.13;
      while (run < max && ids.length < 60) {
        d = norm([
          d[0] + U(-1, 1) * k,
          d[1] + h.limbs.rise * D * (run > 1 ? 1 : 0.4) + U(-1, 1) * k * 0.7,
          d[2] + U(-1, 1) * k,
        ]);
        p = add(p, d, D);
        run += D;
        if (
          Math.hypot(p[0], p[2]) > env(p[1], Math.atan2(p[2], p[0])) * reach ||
          p[1] > H - 0.1 * CH ||
          p[1] < base * 0.8
        )
          break;
        id = push(p, id, d, no);
        ids.push(id);
      }
      if (ids.length > 2) grown.push({ ids, L: run, order });
    };
    for (let i = 0; i < n; i++) {
      const f = n > 1 ? i / (n - 1) : 0.5,
        y0 = mix(base, trunkTop, Math.pow(f, 0.85)) + U(-0.2, 0.1) * D,
        a = phase + i * GA + U(-0.35, 0.35),
        ang = mix(h.limbs.angle[1], h.limbs.angle[0], f) * DEG * U(0.86, 1.14);
      limb(
        at(y0, i % stems),
        norm(add(mul(up, Math.cos(ang)), [Math.cos(a), 0, Math.sin(a)], Math.sin(ang))),
        ++limbs,
        h.limbs.reach * U(0.82, 1.08),
        1e9,
        1,
      );
    }
    // side limbs leave at an acute angle, alternating left and right, shorter toward the tip and of very different
    // lengths; big trees fork twice
    const gap = mix(0.42, 0.7, age) * (h.form === 'excurrent' ? 0.85 : 1);
    for (let g = 0; g < grown.length; g++) {
      const { ids, L, order } = grown[g];
      if (order > (R > 3 ? 2 : 1) || L < gap * 1.6) continue;
      let side = r() < 0.5 ? 1 : -1;
      for (let s = L * U(0.2, 0.32); s < L * 0.92; s += gap * U(0.75, 1.3) * (order > 1 ? 0.75 : 1)) {
        side = -side;
        const q = nodes[ids[Math.min(ids.length - 1, Math.round(s / D))]],
          ax = rot(
            norm(cross(q.dir, Math.abs(q.dir[1]) > 0.96 ? [1, 0, 0] : up)),
            q.dir,
            Math.PI / 2 + U(-0.7, 0.7) + (side > 0 ? 0 : Math.PI),
          );
        limb(
          nodes.indexOf(q),
          rot(q.dir, ax, U(30, 50) * DEG),
          q.limb,
          h.limbs.reach * U(0.9, 1.16),
          ((L - s) * 0.72 + 0.5) * U(0.35, 1.1),
          order + 1,
        );
      }
    }
    // ---- attractors: denser toward the crown surface, thinned into separate foliage masses
    const vol = Math.PI * R * R * CH * 0.62,
      want = Math.round(vol * h.density * mix(1.5, 1, age)),
      A: V[] = [];
    for (let tries = 0; A.length < want && tries < want * 60; tries++) {
      const y = U(base, H),
        a = U(0, 6.283),
        rr = Math.sqrt(r()) * R * 1.25,
        e = env(y, a);
      if (rr > e) continue;
      const p: V = [Math.cos(a) * rr, y, Math.sin(a) * rr],
        q = rr / (e + 1e-6),
        under = clamp((y - base) / (0.16 * CH)),
        depth = Math.max(q, 1 - (H - y) / (CH * 0.3));
      if (r() > 0.12 + 0.88 * clamp((depth - 0.35) / 0.45)) continue;
      const f = 2.1 / Math.max(1.6, R * 0.5),
        m =
          N(p[0] * f + 50, p[1] * f * 1.25 + 50, p[2] * f + 50) * 0.7 +
          N(p[0] * f * 2.3 + 9, p[1] * f * 2.3 + 9, p[2] * f * 2.3 + 9) * 0.3;
      if (r() < h.clump * clamp((0.52 - m) * 7) || r() > 0.35 + 0.65 * under) continue;
      A.push(p);
    }
    // ---- space colonisation. Every attractor remembers its nearest node, so a step only has to look at the nodes
    // added last time.
    const near = new Int32Array(A.length),
      dist = new Float64Array(A.length).fill(1e9),
      alive = new Uint8Array(A.length).fill(1),
      influence = Math.max(3, R * 0.75);
    let from = 0;
    for (let it = 0; it < 140; it++) {
      const m = nodes.length,
        pull = new Map<number, V>();
      for (let k = 0; k < A.length; k++) {
        if (!alive[k]) continue;
        const a = A[k];
        let bd = dist[k],
          bi = near[k];
        for (let i = from; i < m; i++) {
          const nn = nodes[i];
          if (nn.limb === 0 && nn.p[1] < base * 0.92) continue;
          const dx = nn.p[0] - a[0],
            dy = nn.p[1] - a[1],
            dz = nn.p[2] - a[2],
            d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < bd) {
            bd = d2;
            bi = i;
          }
        }
        dist[k] = bd;
        near[k] = bi;
        if (bd < h.kill * h.kill) {
          alive[k] = 0;
          continue;
        }
        if (bd > influence * influence) continue;
        const q = pull.get(bi) ?? [0, 0, 0],
          v = norm(sub(a, nodes[bi].p));
        pull.set(bi, add(q as V, v));
      }
      if (!pull.size) break;
      from = m;
      for (const [i, v] of pull) {
        const nn = nodes[i];
        if (nn.kids.length > 3) continue;
        let d = norm(add(add(add(norm(v), nn.dir, 0.55), up, h.droop), [U(-1, 1), U(-1, 1), U(-1, 1)], 0.16));
        const c = dot(d, nn.dir);
        if (c < 0.6) d = norm(add(mul(norm(sub(d, mul(nn.dir, c))), 0.8), nn.dir, 0.6));
        if (nn.kids.some(k => dot(nodes[k].dir, d) > 0.94)) continue;
        push(add(nn.p, d, D), i, d, nn.limb || ++limbs);
      }
    }
  } else if (h.form === 'whorl') {
    // conifers: tiers of limbs, longest near the ground, each a flat spray of branchlets
    let y = base;
    const pine = h.limbs.n[1] <= 5;
    while (y < H * 0.965) {
      const t = (y - base) / CH,
        n = Math.round(U(h.limbs.n[0], h.limbs.n[1])),
        a0 = U(0, 6.28);
      for (let i = 0; i < n; i++) {
        const a = a0 + ((i + U(-0.22, 0.22)) / n) * 6.283,
          L = env(y, a) * U(0.8, 1.08) * (pine ? U(0.72, 1.12) : 1);
        if (L < 0.12) continue;
        const ang = mix(h.limbs.angle[1], h.limbs.angle[0] - 38, t * t) * DEG,
          out: V = [Math.cos(a), 0, Math.sin(a)],
          limb = ++limbs;
        let d = norm(add(mul(up, Math.cos(ang)), out, Math.sin(ang))),
          id = at(y + U(-0.1, 0.1), 0),
          p = nodes[id].p;
        const st = Math.min(D, L / 3),
          k = Math.max(2, Math.ceil(L / st));
        for (let j = 0; j < k; j++) {
          const s = (j + 1) / k;
          d = norm([
            d[0] + U(-1, 1) * 0.05,
            d[1] + h.limbs.rise * (s > 0.55 ? 2.4 : -0.6) * st + U(-1, 1) * 0.03,
            d[2] + U(-1, 1) * 0.05,
          ]);
          p = add(p, d, st);
          id = push(p, id, d, limb);
          // branchlets
          if (s > 0.18)
            for (const side of [-1, 1]) {
              const bl = Math.min(L * 0.42, pine ? 1 : 0.8) * (1.12 - s) * U(0.6, 1.1);
              if (bl < 0.14 || (pine && r() < 0.35)) continue;
              const bd = rot(d, up, side * U(38, 62) * DEG);
              let q = p,
                b = id,
                dd: V = norm(add(bd, up, h.droop * U(0.4, 1.4)));
              const kk = Math.max(1, Math.round(bl / 0.24));
              for (let w = 0; w < kk; w++) {
                dd = norm(add(dd, up, h.droop * 0.25 + (pine ? 0.1 : 0)));
                q = add(q, dd, bl / kk);
                b = push(q, b, dd, limb);
              }
            }
        }
      }
      y += mix(pine ? 0.75 : 0.4, 0.24, t) * mix(0.62, 1, age) * U(0.8, 1.2);
    }
  } else {
    // stems of shrubs, cedars, hedges and climbers; leaves are laid on the crown surface afterwards
    const n = Math.round(U(h.limbs.n[0], h.limbs.n[1])),
      wall = h.form === 'wall';
    for (let i = 0; i < n; i++) {
      const a = phase + i * GA,
        limb = ++limbs,
        ang = mix(h.limbs.angle[0], h.limbs.angle[1], r()) * DEG,
        s0 = wall ? U(-0.5, 0.5) * R : 0;
      let d: V = wall
          ? norm([Math.sin(ang) * (r() < 0.5 ? -1 : 1), Math.cos(ang), 0])
          : norm([Math.cos(a) * Math.sin(ang), Math.cos(ang), Math.sin(a) * Math.sin(ang)]),
        p: V = wall ? [s0, 0, 0.02] : [Math.cos(a) * R * 0.08, 0, Math.sin(a) * R * 0.08],
        id = push(p, -1, d, limb);
      for (let k = 0; k < 80; k++) {
        d = wall
          ? norm([d[0] + U(-1, 1) * 0.45, d[1] + U(-0.25, 0.35), 0])
          : norm([d[0] + U(-1, 1) * 0.12, d[1] + h.limbs.rise * D, d[2] + U(-1, 1) * 0.12]);
        p = add(p, d, D);
        const e = env(p[1], wall ? (p[0] > 0 ? 0 : Math.PI) : Math.atan2(p[2], p[0]));
        if ((wall ? Math.abs(p[0]) : Math.hypot(p[0], p[2])) > e * 0.86 || p[1] > H * 0.94) break;
        id = push(p, id, d, limb);
      }
    }
  }

  // ---- smooth zigzags out of the skeleton
  for (let it = 0; it < 1; it++) {
    const q = nodes.map(n => n.p);
    nodes.forEach((n, i) => {
      if (n.parent < 0 || !n.kids.length || h.form === 'whorl') return;
      const k = nodes[n.kids[0]].p,
        a = q[n.parent];
      n.p = add(mul(q[i], 0.5), add(a, k), 0.25);
    });
  }
  // ---- radii: pipe model r^e = sum r_child^e, with e chosen so that the trunk gets its measured diameter
  const tips = nodes.reduce((s, n) => s + (n.kids.length ? 0 : 1), 0),
    twig = h.twig * mix(0.8, 1, age),
    stemsN = Math.max(1, nodes.filter(n => n.parent < 0).length),
    target = h.form === 'shell' || h.form === 'wall' ? 0.011 : rTrunk / Math.sqrt(stems || 1);
  const e = clamp(Math.log(Math.max(2, tips / stemsN)) / Math.log(target / twig), 1.35, 3.2);
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i];
    n.r = n.kids.length
      ? Math.pow(
          n.kids.reduce((s, c) => s + Math.pow(nodes[c].r, e), 0),
          1 / e,
        )
      : twig;
  }
  if (stems) {
    const y13 = trunks.map(T => nodes[T[Math.min(T.length - 1, Math.round(1.3 / D))]].r),
      k = trunks.map((_, s) => target / y13[s]);
    nodes.forEach(n => {
      if (n.limb === 0) {
        let q = 0;
        for (let s = 0; s < stems; s++) if (trunks[s].includes(nodes.indexOf(n))) q = s;
        n.r *= k[q];
      }
    });
  }
  if (h.form === 'whorl' || h.form === 'excurrent')
    for (const T of trunks)
      for (const i of T)
        nodes[i].r = Math.max(twig * 1.2, target * Math.pow(clamp(1 - nodes[i].p[1] / (H * 1.02)), 0.82) * 1.06);
  // ---- path length and wind flexibility (0 on the trunk, growing along each limb)
  nodes.forEach(n => {
    if (n.parent < 0) return;
    const q = nodes[n.parent],
      l = len(sub(n.p, q.p));
    n.v = q.v + l;
    n.flex = n.limb === 0 ? 0 : q.flex + l * clamp(0.02 / (n.r + 0.012), 0.08, 1);
  });

  // ---- leaves
  // as many cards as the leaf area of the species asks for, given how much of a painted card is leaf
  const area = h.form === 'wall' ? R * CH * 1.6 : h.form === 'shell' ? 5.3 * R * CH + 2 * R * R : Math.PI * R * R,
    want = clamp(
      Math.round((h.card.lai * mix(0.75, 1, age) * area) / (h.card.len * h.card.wid * 0.93 * cover)),
      24,
      11000,
    ),
    cell = () => Math.floor(r() * 4),
    centre: V = [0, base + CH * 0.42, 0];
  /** lay = 1: the card keeps its normal and the twig bends into it (leaves turned to the light); 0: the card keeps its
   *  twig direction */
  const put = (p: V, t0: V, n0: V, k: number, nn: { limb: number; flex: number }, lay = 0) => {
    let t = t0,
      n = n0;
    if (lay) {
      t = sub(t0, mul(n0, dot(t0, n0) * lay));
      if (len(t) < 0.15) t = cross(n0, [r() - 0.5, r() - 0.5, r() - 0.5]);
      t = norm(t);
    }
    n = norm(sub(n, mul(t, dot(n, t))));
    cards.push({
      p,
      t,
      n,
      len: h.card.len * k,
      wid: h.card.wid * k,
      cell: cell(),
      flip: r() < 0.5 ? 1 : 0,
      limb: nn.limb,
      flex: nn.flex,
      ao: 1,
      open: 1,
      bent: up,
      hue: r(),
    });
  };
  const facing = (p: V): V => {
    const o = norm(sub(p, centre));
    return norm(add(add(mul(up, h.card.flat), o, 1 - h.card.flat), [U(-1, 1), U(-1, 1), U(-1, 1)], 0.62));
  };
  if (h.form === 'shell') {
    for (let i = 0; i < want * 3 && cards.length < want; i++) {
      const t = r(),
        a = U(0, 6.283),
        y = base + t * CH,
        e = env(y, a),
        dy = 0.02,
        sl = (env(y + dy * CH, a) - env(y - dy * CH, a)) / (2 * dy * CH);
      if (r() > ((0.3 + e / R) / 1.3) * (t > 0.86 ? 1.6 : 1) * Math.sqrt(1 + sl * sl) * 0.7) continue;
      const q = 1 - Math.pow(r(), 1.7) * 0.42,
        m = N(Math.cos(a) * e * 2.2 + 7, y * 2.2, Math.sin(a) * e * 2.2 + 7);
      if (r() < h.clump * clamp((0.42 - m) * 6)) continue;
      const L = h.card.len,
        o = norm([Math.cos(a), clamp(-sl, -1, 3) * 0.9, Math.sin(a)]),
        p: V = [
          Math.cos(a) * Math.max(0, e * q - L * 0.55),
          Math.max(0.02, y - L * 0.3),
          Math.sin(a) * Math.max(0, e * q - L * 0.55),
        ],
        td = norm(add(add(o, up, 0.55), [U(-1, 1), U(-1, 1), U(-1, 1)], 0.45));
      put(
        p,
        td,
        norm(add(add(mul(o, 1 - h.card.flat), up, h.card.flat), [U(-1, 1), U(-1, 1), U(-1, 1)], 0.4)),
        U(0.8, 1.15),
        { limb: 1 + Math.floor(r() * 6), flex: 0.2 + 0.5 * t },
      );
    }
  } else if (h.form === 'wall') {
    for (let i = 0; i < want * 4 && cards.length < want; i++) {
      const y = base + Math.pow(r(), 0.9) * CH,
        x = U(-1, 1) * R * 1.2,
        e = env(y, x > 0 ? 0 : Math.PI),
        m = N(x * 0.9 + 20, y * 0.9 + 20, 3);
      if (Math.abs(x) > e || r() < h.clump * clamp((0.45 - m) * 6)) continue;
      put(
        [x, y, U(0.03, 0.12)],
        norm([U(-0.6, 0.6), -1, U(0, 0.25)]),
        norm([U(-0.35, 0.35), U(0.05, 0.4), 1]),
        U(0.75, 1.15),
        { limb: 1, flex: 0.05 },
      );
    }
  } else {
    const thin = h.twig * (h.form === 'whorl' ? 5 : 2.6),
      sites: { p: V; d: V; n: Node; tip: boolean; k: number }[] = [];
    nodes.forEach((n, i) => {
      if (n.parent < 0 || n.limb === 0) return;
      if (n.r > thin && n.kids.length) return;
      const tip = !n.kids.length;
      sites.push({
        p: tip ? add(n.p, n.dir, -0.12 * h.card.len) : mix3(nodes[n.parent].p, n.p, r()),
        d: n.dir,
        n,
        tip,
        k: i,
      });
    });
    // each site carries one or more cards: shoot tips first, then side shoots alternating left and right
    let side = 1;
    const per = want / Math.max(1, sites.length);
    for (const s of sites) {
      let m = Math.floor(per) + (r() < per % 1 ? 1 : 0);
      if (s.tip) m = Math.max(1, m);
      for (let j = 0; j < m; j++) {
        side = -side;
        const a = s.tip && j === 0 ? U(-0.25, 0.25) : side * h.card.spread * DEG * U(0.6, 1.3),
          f = facing(s.p),
          t = norm(add(rot(s.d, f, a), up, h.droop * U(0.5, 1.6)));
        put(s.p, t, f, U(0.78, 1.14) * mix(0.86, 1, age), s.n, r() < 0.78 ? 0.92 : 0);
      }
    }
  }
  light(cards, h, H, R, base, centre);
  return { nodes, cards, H, R, base, rTrunk };
}

const mix3 = (a: V, b: V, t: number): V => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/** Leaf-area density on a grid, then for every card: how much sky it sees, its mean openness and the direction light
 *  mostly arrives from. */
function light(cards: Card[], h: Habit, H: number, R: number, base: number, centre: V) {
  const s = clamp(R / 9, 0.05, 0.5),
    X = R * 1.5 + 1,
    nx = Math.ceil((2 * X) / s),
    ny = Math.ceil((H + 2) / s),
    g = new Float32Array(nx * nx * ny),
    mid = (c: Card) => add(c.p, c.t, c.len * 0.5);
  const ix = (p: V) => {
    const i = Math.floor((p[0] + X) / s),
      j = Math.floor(p[1] / s),
      k = Math.floor((p[2] + X) / s);
    return i < 0 || k < 0 || j < 0 || i >= nx || k >= nx || j >= ny ? -1 : i + nx * (k + nx * j);
  };
  for (const c of cards)
    for (let q = 0; q < 4; q++) {
      const i = ix(add(c.p, c.t, c.len * (0.2 + 0.2 * q)));
      if (i >= 0) g[i] += (c.len * c.wid * 0.45) / 4 / (s * s * s);
    }
  const dirs: V[] = [];
  for (let i = 0; i < 64; i++) {
    const y = 1 - (2 * (i + 0.5)) / 64,
      q = Math.sqrt(1 - y * y),
      a = i * GA;
    dirs.push([Math.cos(a) * q, y, Math.sin(a) * q]);
  }
  for (const c of cards) {
    const p = mid(c);
    let sky = 0,
      sw = 0,
      open = 0;
    let b: V = [0, 0, 0];
    for (const d of dirs) {
      let od = 0,
        q = add(p, d, s * 1.1);
      for (let k = 0; k < 40 && od < 4; k++) {
        const i = ix(q);
        if (i < 0) break;
        od += g[i] * s;
        q = add(q, d, s);
      }
      const T = Math.exp(-od * 0.42),
        w = Math.max(0, d[1]) + 0.12;
      if (d[1] > -0.1) {
        sky += T * w;
        sw += w;
      }
      open += T / 64;
      b = add(b, d, T);
    }
    c.ao = sky / sw;
    c.open = open;
    const o = norm(sub(p, [centre[0], Math.min(centre[1], p[1] - 0.15 * R), centre[2]]));
    c.bent = h.form === 'wall' ? norm(add([0, 0, 1], c.n, 0.4)) : norm(add(norm(b), o, 0.7));
  }
}

// ---------------------------------------------------------------- packing for the GPU
const f32 = new Float32Array(1),
  u32 = new Uint32Array(f32.buffer),
  F = (x: number) => {
    f32[0] = x;
    return u32[0];
  },
  S16 = (x: number) => Math.round(clamp(x, -1, 1) * 32767) & 0xffff,
  S8 = (x: number) => Math.round(clamp(x, -1, 1) * 127) & 0xff,
  U8 = (x: number) => Math.round(clamp(x) * 255) & 0xff;

const oct = (v: V): [number, number] => {
  const l = Math.abs(v[0]) + Math.abs(v[1]) + Math.abs(v[2]);
  let u = v[0] / l,
    w = v[1] / l;
  if (v[2] < 0) {
    const t = (1 - Math.abs(w)) * (u >= 0 ? 1 : -1);
    w = (1 - Math.abs(u)) * (w >= 0 ? 1 : -1);
    u = t;
  }
  return [u, w];
};

const oct16 = (v: V) => {
    const [a, b] = oct(v);
    return ((S16(b) << 16) | S16(a)) >>> 0;
  },
  oct8 = (v: V) => {
    const [a, b] = oct(v);
    return (S8(b) << 8) | S8(a);
  };

export const FRACTIONS = [1, 0.5, 0.25, 0.125];

const CLUSTER = 64,
  WCLUSTER = 32;

class Out {
  u: number[] = [];

  push(...x: number[]) {
    for (const v of x) this.u.push(v >>> 0);
  }

  get n() {
    return this.u.length;
  }
}

const cardsO = new Out(),
  ccluO = new Out(),
  nodesO = new Out(),
  segsO = new Out(),
  wcluO = new Out(),
  types: any[] = [];

const sphere = (P: V[], pad: number[]): [V, number] => {
  const mn: V = [1e9, 1e9, 1e9],
    mx: V = [-1e9, -1e9, -1e9];
  for (const p of P)
    for (let k = 0; k < 3; k++) {
      mn[k] = Math.min(mn[k], p[k]);
      mx[k] = Math.max(mx[k], p[k]);
    }
  const c: V = mul(add(mn, mx), 0.5);
  let r = 0;
  P.forEach((p, i) => {
    r = Math.max(r, len(sub(p, c)) + pad[i]);
  });
  return [c, r];
};

const morton = (p: V, H: number, R: number) => {
  const q = (x: number) => {
    let v = Math.floor(clamp(x) * 1023);
    v = (v | (v << 16)) & 0x30000ff;
    v = (v | (v << 8)) & 0x300f00f;
    v = (v | (v << 4)) & 0x30c30c3;
    return (v | (v << 2)) & 0x9249249;
  };
  return q(p[0] / (2.6 * R) + 0.5) + q(p[1] / H) * 2 + q(p[2] / (2.6 * R) + 0.5) * 4;
};

function emitCards(P: Plant, r: () => number) {
  // rank: exposed leaves survive longest, inner ones go first
  const key = P.cards.map(c => Math.pow(r(), 1 / (0.12 + c.open * 1.4))),
    order = P.cards.map((_, i) => i).sort((a, b) => key[b] - key[a]),
    n = order.length,
    sets: number[][] = [];
  FRACTIONS.forEach((f, L) => {
    const m = Math.max(12, Math.round(n * f)),
      ids = order
        .slice(0, m)
        .map((id, rank) => ({ id, rank: (rank + 0.5) / n }))
        .sort((a, b) => morton(P.cards[a.id].p, P.H, P.R) - morton(P.cards[b.id].p, P.H, P.R)),
      first = ccluO.n / 8;
    for (let k = 0; k < ids.length; k += CLUSTER) {
      const g = ids.slice(k, k + CLUSTER),
        [c, rad] = sphere(
          g.map(x => add(P.cards[x.id].p, P.cards[x.id].t, P.cards[x.id].len * 0.5)),
          g.map(x => P.cards[x.id].len * 0.6),
        );
      ccluO.push(F(c[0]), F(c[1]), F(c[2]), F(rad), cardsO.n / 8, g.length, 0, 0);
      for (let j = 0; j < CLUSTER; j++) {
        const x = g[Math.min(j, g.length - 1)],
          q = P.cards[x.id],
          pad = j >= g.length;
        cardsO.push(
          F(q.p[0]),
          F(q.p[1]),
          F(q.p[2]),
          oct16(q.t),
          oct16(q.n),
          oct8(q.bent) | (U8(q.ao) << 16) | (U8(q.open) << 24),
          U8(pad ? 0 : q.len / 1.27) | (U8(q.wid / 1.27) << 8) | (Math.round(clamp(x.rank) * 65535) << 16),
          q.cell |
            (q.flip << 2) |
            ((q.limb & 31) << 3) |
            (U8(Math.min(1, q.flex / 6)) << 8) |
            (U8(q.hue) << 16) |
            (((L & 3) << 24) >>> 0),
        );
      }
    }
    sets.push([first, ccluO.n / 8 - first]);
  });
  return sets;
}

/** Skeleton -> polylines -> tube segments. The thickest child continues a branch, the others start new ones inside the
 *  parent's wood. */
function emitWood(P: Plant, h: Habit) {
  const N0 = nodesO.n / 8,
    lines: { ids: number[]; r: number }[] = [],
    stack = P.nodes
      .map((n, i) => (n.parent < 0 ? i : -1))
      .filter(i => i >= 0)
      .map(i => ({ start: i, from: -1 }));
  while (stack.length) {
    const { start, from } = stack.pop()!,
      pts: { p: V; r: number; n: Node }[] = [];
    let i = start;
    if (from >= 0) {
      const q = P.nodes[from];
      pts.push({ p: q.p, r: Math.min(P.nodes[start].r * 1.55, q.r * 0.82), n: q });
    }
    for (;;) {
      const n = P.nodes[i];
      pts.push({ p: n.p, r: n.r * (pts.length === 1 && from >= 0 ? 1.12 : 1), n });
      if (!n.kids.length) break;
      let b = n.kids[0];
      for (const k of n.kids)
        if (
          P.nodes[k].r + (P.nodes[k].limb === n.limb ? 1e-3 : 0) >
          P.nodes[b].r + (P.nodes[b].limb === n.limb ? 1e-3 : 0)
        )
          b = k;
      for (const k of n.kids) if (k !== b) stack.push({ start: k, from: i });
      i = b;
    }
    if (pts.length < 2) continue;
    // at a fork the pipe model drops the width at once; real wood swells there and tapers slowly
    for (let k = 1; k < pts.length; k++)
      pts[k].r = Math.max(pts[k].r, pts[k - 1].r - 0.16 * len(sub(pts[k].p, pts[k - 1].p)));
    // the last bit of every shoot tapers out
    pts.push({ p: add(pts[pts.length - 1].p, pts[pts.length - 1].n.dir, 0.12), r: 0.0012, n: pts[pts.length - 1].n });
    // root flare on trunks: two extra rings below and just above the ground
    if (from < 0 && P.rTrunk > 0.03 && h.form !== 'shell' && h.form !== 'wall') {
      const a = pts[0],
        b = pts[1],
        u = (t: number) => mix3(a.p, b.p, t);
      pts.splice(
        0,
        1,
        { ...a, p: add(a.p, [0, -0.25, 0]), r: a.r * 1.5 },
        { ...a, p: add(a.p, [0, 0.02, 0]), r: a.r * 1.32 },
        { ...a, p: add(u(0), [0, 0.1, 0]), r: a.r * 1.16 },
        { ...a, p: add(u(0), [0, 0.24, 0]), r: a.r * 1.05 },
      );
    }
    // parallel-transported frame
    let T = norm(sub(pts[1].p, pts[0].p)),
      X = norm(Math.abs(T[1]) < 0.9 ? cross(T, [0, 1, 0]) : cross(T, [1, 0, 0])),
      v = 0;
    const ids: number[] = [],
      rep = Math.max(1, Math.round((2 * Math.PI * pts[Math.min(1, pts.length - 1)].r) / 0.45));
    pts.forEach((q, k) => {
      const a = pts[Math.max(0, k - 1)].p,
        b = pts[Math.min(pts.length - 1, k + 1)].p,
        t = norm(sub(b, a)),
        ax = cross(T, t),
        s = len(ax);
      if (s > 1e-5) X = rot(X, norm(ax), Math.asin(clamp(s, -1, 1)));
      X = norm(sub(X, mul(t, dot(X, t))));
      T = t;
      if (k) v += len(sub(q.p, a));
      const y = q.p[1],
        ao = clamp(
          0.45 +
            0.55 * clamp((P.base - y) / Math.max(0.5, P.base) + 0.45) +
            0.4 * (Math.hypot(q.p[0], q.p[2]) / P.R) ** 2,
        );
      ids.push(nodesO.n / 8);
      nodesO.push(
        F(q.p[0]),
        F(q.p[1]),
        F(q.p[2]),
        F(q.r),
        oct16(t),
        oct16(X),
        U8(Math.min(1, (from < 0 ? 0 : q.n.flex) / 6)) |
          ((q.n.limb & 31) << 8) |
          (Math.min(255, rep) << 16) |
          (U8(ao) << 24),
        F(v),
      );
    });
    lines.push({ ids, r: pts[1].r });
  }
  const pos = (i: number): V => {
      const o = i * 8,
        g = (k: number) => {
          u32[0] = nodesO.u[o + k];
          return f32[0];
        };
      return [g(0), g(1), g(2)];
    },
    rad = (i: number) => {
      u32[0] = nodesO.u[i * 8 + 3];
      return f32[0];
    };
  // LOD sets: drop thin branches, then drop nodes that barely bend the line
  const sets = [
    [0, 0.004],
    [0.007, 0.03],
    [0.02, 0.09],
  ].map(([rmin, tol], L) => {
    const bins: [number, number][][] = [[], [], []];
    for (const l of lines) {
      if (l.r < rmin) continue;
      let k = 0;
      const I = l.ids;
      while (k < I.length - 1) {
        let j = k + 1;
        const lim = L === 0 && l.r > 0.05 ? 3 : 14;
        while (j + 1 < I.length && j + 1 - k <= lim) {
          const a = pos(I[k]),
            b = pos(I[j + 1]),
            ab = sub(b, a),
            L2 = dot(ab, ab);
          let bad = false;
          for (let q = k + 1; q <= j; q++) {
            const c = pos(I[q]),
              t = clamp(dot(sub(c, a), ab) / L2),
              d = len(sub(c, add(a, ab, t)));
            if (d > tol || Math.abs(rad(I[q]) - mix(rad(I[k]), rad(I[j + 1]), t)) > 0.012 + rad(I[q]) * 0.12) {
              bad = true;
              break;
            }
          }
          if (bad) break;
          j++;
        }
        const rm = Math.max(rad(I[k]), rad(I[j]));
        if (rm >= rmin * 0.8 || j === I.length - 1) bins[rm > 0.05 ? 0 : rm > 0.014 ? 1 : 2].push([I[k], I[j]]);
        k = j;
      }
    }
    const first = wcluO.n / 8;
    bins.forEach((B, b) => {
      for (let k = 0; k < B.length; k += WCLUSTER) {
        const g = B.slice(k, k + WCLUSTER),
          P2 = g.flatMap(s => s.map(pos)),
          [c, rr] = sphere(
            P2,
            g.flatMap(s => s.map(rad)),
          );
        wcluO.push(F(c[0]), F(c[1]), F(c[2]), F(rr), segsO.n / 2, g.length, b, 0);
        for (let j = 0; j < WCLUSTER; j++) {
          const s = g[j];
          segsO.push(s ? s[0] : 0, s ? s[1] : 0);
        }
      }
    });
    return [first, wcluO.n / 8 - first];
  });
  return { sets, nodes: nodesO.n / 8 - N0 };
}

const cover = Object.fromEntries(
  Object.entries(JSON.parse(readFileSync('public/veg/atlas.json', 'utf8'))).map(([k, v]) => [
    k,
    (v as { cover: number }).cover,
  ]),
);

const arg = (k: string) => {
    const i = process.argv.indexOf(k);
    return i < 0 ? '' : process.argv[i + 1];
  },
  only = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2].split(',') : null,
  stats = !!only || process.argv.includes('--stats'),
  lines: object[] | null = arg('--lines') ? [] : null,
  t0 = Date.now();

SPECIES.forEach((s, si) => {
  if (s.like || (only && !only.includes(s.name))) return;
  const h = HABITS[s.name];
  h.dbh.forEach((dbh, vi) => {
    const shrub = !!s.kind,
      sizeK = shrub ? 0.8 + 0.13 * vi : 1,
      H = heightOf(s, dbh) * sizeK,
      R = radiusOf(s, dbh) * sizeK,
      seed = 1000 + si * 97 + vi * 13,
      P = growPlant(h, H, R, dbh, shrub ? 1 : clamp((vi + 0.4) / 2.4), seed, cover[s.name] ?? 0.4),
      r = rng(seed + 5);
    const sets = emitCards(P, r),
      wood = emitWood(P, h),
      all = P.cards.map(c => add(c.p, c.t, c.len * 0.5)),
      [c, rad] = sphere(
        [...all, [0, 0, 0] as V, ...P.nodes.map(n => n.p)],
        [...P.cards.map(q => q.len * 0.6), 0.1, ...P.nodes.map(() => 0.05)],
      );
    types.push({
      species: si,
      name: s.name,
      variant: vi,
      dbh,
      H,
      R,
      base: P.base,
      rTrunk: P.rTrunk,
      center: c,
      radius: rad,
      cards: P.cards.length,
      cardSets: sets,
      woodSets: wood.sets,
    });
    if (lines)
      lines.push({
        name: s.name,
        variant: vi,
        H,
        R,
        wood: P.nodes.flatMap(n =>
          n.parent < 0 ? [] : [[...P.nodes[n.parent].p, P.nodes[n.parent].r, ...n.p, n.r].map(x => +x.toFixed(4))],
        ),
        cards: P.cards.map(c => [...c.p, ...c.t, ...c.n, c.len, c.wid, c.cell, c.flip].map(x => +x.toFixed(3))),
      });
    if (stats)
      console.log(
        `${s.name.padEnd(19)} v${vi} dbh ${String(dbh).padStart(3)} H ${H.toFixed(1).padStart(5)} R ${R.toFixed(1).padStart(4)} cards ${String(P.cards.length).padStart(5)} clusters ${sets.map(q => q[1]).join('/')} nodes ${String(wood.nodes).padStart(5)} segs ${wood.sets.map(q => q[1] * WCLUSTER).join('/')} ao ${(P.cards.reduce((a, q) => a + q.ao, 0) / P.cards.length).toFixed(2)}`,
      );
  });
});

if (lines) writeFileSync(arg('--lines'), JSON.stringify(lines));
mkdirSync('public/veg', { recursive: true });

const file = 'public/veg/plants.pack',
  A = (o: Out) => Uint32Array.from(o.u);

const buf = packWrite(
    { fractions: FRACTIONS, cluster: CLUSTER, wcluster: WCLUSTER, types },
    { cards: A(cardsO), cclu: A(ccluO), nodes: A(nodesO), segs: A(segsO), wclu: A(wcluO) },
  ),
  gz = gzipSync(buf, { level: 6 });

// pages may be loading the file right now: swap it in one step. A run for a few species is only for looking at them.
if (!only) {
  writeFileSync(file + '.new', gz);
  renameSync(file + '.new', file);
}

console.log(
  `${only ? 'nothing written' : file}: ${types.length} plants, ${cardsO.n / 8} cards, ${nodesO.n / 8} nodes, ${segsO.n / 2} segments, ${(buf.length / 1e6).toFixed(1)} MB raw, ${(gz.length / 1e6).toFixed(1)} MB gzip, ${((Date.now() - t0) / 1000).toFixed(1)} s`,
);
