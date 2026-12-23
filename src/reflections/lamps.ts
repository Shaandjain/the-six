/** Streaks of lamps on wet ground. A lamp is far too small and bright for a handful of rays, so its highlight is
 *  computed exactly (lamps.wgsl) for every lamp in front of the viewer, near or far, on screen or not. A streak lies on
 *  the line from the viewer's feet to the lamp. That line is probed at PROBES places per frame for whether the lamp can
 *  be seen from there, which gives clean shadows of cars and corners. */
import type { LightDesc } from '../render/lights';
import type { Renderer } from '../render/renderer';
import { group, layout } from './kit';

const MAX_LAMPS = 256,
  PROBES = 16,
  BINS = 128,
  WORDS = 16,
  HEAD = 8,
  BIN_WORDS = 4,
  IN_BIN = BIN_WORDS * 4 - 1,
  REACH = 520,
  SPAN = 2.2;

/** metres from the viewer: every stretch of road has bins of its own, with the lamps that matter there (the limits are
 *  in lamps.wgsl, too) */
const STRETCH = [2, 5, 11, 25, 120];

interface Near {
  l: LightDesc;
  I: number;
  w: number;
  /** tangent of the angle to the view direction */
  x: number;
  /** distance and height above the road */
  D: number;
  H: number;
  tail: number;
  lim: number;
  s: number;
  /** light it adds to the stretch at hand */
  e: number;
}

export class Lamps {
  count = 0;
  readonly buf: GPUBuffer;
  readonly vis: GPUBuffer;
  private cpu = new ArrayBuffer((HEAD + MAX_LAMPS * WORDS + 4 * BINS * BIN_WORDS) * 4);
  private f = new Float32Array(this.cpu);
  private u = new Uint32Array(this.cpu);
  private b = new Uint8Array(this.cpu);
  private slot = new Map<LightDesc, number>();
  /** weaker lamps than this had no place last time: a city has thousands */
  private cut = 0;
  private free = Array.from({ length: MAX_LAMPS }, (_, i) => MAX_LAMPS - 1 - i);
  private l;
  private p;
  private group?: { of: GPUTexture; g: GPUBindGroup };

  constructor(
    private r: Renderer,
    private boxes: GPUBuffer,
  ) {
    const d = r.gpu.device,
      B = GPUBufferUsage;
    this.buf = d.createBuffer({ label: 'rf-lamps', size: this.cpu.byteLength, usage: B.STORAGE | B.COPY_DST });
    this.vis = d.createBuffer({ label: 'rf-lamp-vis', size: MAX_LAMPS * (PROBES + 1) * 4, usage: B.STORAGE });
    this.l = layout(d, 'sb sw d sb');
    this.p = r.compute('/src/reflections/lamps.wgsl', [this.l], { PROBE: 1 });
  }

  /** Pick the lamps that matter, sort them by stretch of road and direction, upload. */
  update() {
    const { r, f, u, b, slot, free } = this,
      c = r.camera,
      [cx, cy, cz] = c.pos,
      fl = Math.hypot(c.fwd[0], c.fwd[2]) || 1,
      fx = c.fwd[0] / fl,
      fz = c.fwd[2] / fl,
      street = r.env.streetLights,
      near: Near[] = [];
    const o = r.frame.layout.offsets.carPos / 4,
      [px, py, pz] = r.frame.f.subarray(o, o + 3),
      h = Math.max(0.3, Math.hypot(px - cx, pz - cz) < 60 ? cy - py : 1.5); // height of the eye above the road
    let weak = false;
    const add = (l: LightDesc) => {
      const I = l.on === false ? 0 : (l.intensity * (l.street ? street : 1)) / 100;
      if (I < 1e-3) return;
      const dx = l.pos[0] - cx,
        dz = l.pos[2] - cz,
        a = dx * fx + dz * fz;
      if (a < 2 || a > REACH || l.pos[1] < cy - 12) return;
      const w = I / (dx * dx + dz * dz + 60),
        x = (dz * fx - dx * fz) / a;
      if (Math.abs(x) > SPAN) return;
      if (w < this.cut) weak = true;
      else {
        const tail = Math.min(20, Math.max(3, (4e4 * w) ** 0.25));
        near.push({
          l,
          I: I * Math.min(1, (REACH - a) / 80),
          w,
          x,
          D: Math.hypot(dx, dz),
          H: Math.max(0.2, l.pos[1] - cy + h),
          tail,
          lim: 0.012 * tail ** 1.7,
          s: -1,
          e: 0,
        });
      }
    }; // GGX falls with the fourth power: 16 times the light is seen twice as far out
    for (const g of r.lights.groups) for (const l of g) add(l);
    for (const l of r.lights.dynamic) add(l);
    near.sort((p, q) => q.w - p.w);
    this.cut = near.length > MAX_LAMPS ? near[MAX_LAMPS - 1].w * 0.7 : weak ? this.cut * 0.5 : 0;
    if (near.length > MAX_LAMPS) near.length = MAX_LAMPS;
    const keep = new Set(near.map(n => n.l));
    for (const [l, s] of slot)
      if (!keep.has(l)) {
        slot.delete(l);
        free.push(s);
      }
    f.fill(0);
    this.count = near.length;
    let top = 0;
    for (const n of near) {
      const fresh = !slot.has(n.l);
      if (fresh) slot.set(n.l, free.pop()!);
      const s = (n.s = slot.get(n.l)!),
        o = HEAD + s * WORDS,
        l = n.l,
        k = l.dir ?? [0, -1, 0];
      top = Math.max(top, s + 1);
      f.set(
        [
          l.pos[0],
          l.pos[1],
          l.pos[2],
          l.radius,
          l.color[0] * n.I,
          l.color[1] * n.I,
          l.color[2] * n.I,
          l.size ?? 0.08,
          k[0],
          k[1],
          k[2],
          l.type === 'spot' ? Math.cos(l.outer ?? 0.9) : -2,
          l.type === 'spot' ? Math.cos(l.inner ?? 0.5) : -1,
          fresh ? -n.lim : n.lim,
          n.tail,
          n.x,
        ],
        o,
      );
    }
    const at = (HEAD + MAX_LAMPS * WORDS) * 4,
      bin = (x: number) => Math.min(BINS - 1, Math.max(0, Math.floor(((x + SPAN) / (2 * SPAN)) * BINS)));
    // what a lamp adds at q metres, at the roughness that shows it best: GGX is never more than 1 / (4 pi angle^2). The
    // grain of the road tilts the angle by some .07
    const adds = ({ l, I, D, H }: Near, q: number) => {
      const g = D - q;
      if (g < 0.5) return 0;
      const t = Math.max(Math.abs(Math.atan2(H, g) - Math.atan2(h, q)) / 2 - 0.07, 0.04),
        d2 = g * g + H * H,
        e = I / (12.57 * t * t * d2);
      if (l.type !== 'spot' || !l.dir) return e;
      const c = -((((l.pos[0] - cx) * l.dir[0] + (l.pos[2] - cz) * l.dir[2]) * g) / D + H * l.dir[1]) / Math.sqrt(d2),
        o = Math.cos(l.outer ?? 0.9),
        k = Math.min(1, Math.max(0, (c - o) / (Math.cos(l.inner ?? 0.5) - o)));
      return e * (k * k * (3 - 2 * k)) ** 2;
    };
    for (let j = 0; j < 4; j++) {
      const [q0, q1] = [STRETCH[j], STRETCH[j + 1]];
      for (const n of near)
        n.e = Math.max(adds(n, q0), adds(n, q1), adds(n, Math.min(q1, Math.max(q0, (n.D * h) / (h + n.H)))));
      near.sort((p, q) => q.e - p.e);
      for (const n of near) {
        if (n.e < 1e-3) break;
        const k = Math.min(n.lim, ((0.4 * n.tail + 0.25) * h) / q0 + 0.01) * (1 + n.x * n.x);
        for (let i = bin(n.x - k), e = bin(n.x + k); i <= e; i++) {
          const o = at + (j * BINS + i) * BIN_WORDS * 4,
            c = b[o];
          if (c < IN_BIN) {
            b[o + 1 + c] = n.s;
            b[o]++;
          }
        }
      }
    }
    f.set([fx, fz, SPAN], 0);
    u[3] = top;
    r.gpu.queue.writeBuffer(this.buf, 0, this.cpu);
  }

  /** Can the lamps be seen from the places where their streaks are? */
  record(cp: GPUComputePassEncoder) {
    const { r, p, l } = this,
      t = r.targets.depth;
    if (!p.pipe || !this.count) return;
    if (this.group?.of !== t.tex)
      this.group = { of: t.tex, g: group(r.gpu.device, l, this.buf, this.vis, t, this.boxes) };
    cp.setPipeline(p.pipe);
    cp.setBindGroup(0, r.globals.group(p.uses));
    cp.setBindGroup(1, this.group.g);
    cp.dispatchWorkgroups(Math.ceil((this.u[3] * PROBES) / 64));
  }

  destroy() {
    this.buf.destroy();
    this.vis.destroy();
  }
}
