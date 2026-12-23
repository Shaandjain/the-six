import type { Vec3 } from '../core/math';
import type { Renderer } from '../render/renderer';

/** What a tyre leaves behind: burnt rubber, a print of water, a groove in snow, a trail of dirt. Numbers are the `kind`
 *  of skid.surface.wgsl */
export const TRACK = { rubber: 0, water: 1, snow: 2, dirt: 3 } as const;

const RUN = 32,
  RUNS = 320,
  NODES = RUN * RUNS,
  WORDS = 10;

/** metres between two cross-sections: at least, and at most while neither direction nor strength change */
const NEAR = 0.3,
  FAR = 2.6;

interface Trail {
  run: number;
  at: number;
  kind: number;
  last: Vec3;
  dist: number;
  seen: number;
  dx: number;
  dz: number;
  k: number;
}

/** Long-lived ribbons on the ground, drawn in the decal pass. One buffer of cross-sections in runs of 32; every trail
 *  (one wheel) fills runs of its own, the oldest run is reused. */
export class Skids {
  private f = new Float32Array(NODES * WORDS);
  private u = new Uint32Array(this.f.buffer);
  private buf: GPUBuffer;
  private trails = new Map<number, Trail>();
  private next = 0;
  private used = 0;
  private dirty = new Set<number>();

  constructor(private r: Renderer) {
    this.buf = r.gpu.device.createBuffer({
      label: 'fx-skids',
      size: this.f.byteLength,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
    });
    const at = (o: number): GPUVertexAttribute[] => [
        { shaderLocation: o, offset: 0, format: 'float32x4' },
        { shaderLocation: o + 1, offset: 16, format: 'float32x4' },
        { shaderLocation: o + 2, offset: 32, format: 'unorm8x4' },
        { shaderLocation: o + 3, offset: 36, format: 'float32' },
      ],
      section = (o: number): GPUVertexBufferLayout => ({
        arrayStride: WORDS * 4,
        stepMode: 'instance',
        attributes: at(o),
      });
    r.surfaces.register({
      name: 'fx_skid',
      code: '/src/fx/skid.surface.wgsl',
      passes: ['decal'],
      order: 40,
      decalNormal: true,
      vertex: [section(0), section(4)],
      custom: rp => {
        if (!this.used) return;
        rp.setVertexBuffer(0, this.buf);
        rp.setVertexBuffer(1, this.buf, WORDS * 4);
        rp.draw(6, this.used * RUN - 1);
      },
    });
    r.install({
      name: 'fx-skids',
      stage: 'upload',
      update: () => {
        for (const k of this.dirty)
          r.gpu.queue.writeBuffer(this.buf, k * RUN * WORDS * 4, this.f, k * RUN * WORDS, RUN * WORDS);
        this.dirty.clear();
      },
    });
  }

  private node(t: Trail, p: Vec3, side: Vec3, half: number, strength: number, now: number, link: boolean) {
    const o = (t.run * RUN + t.at) * WORDS,
      { f, u } = this;
    f[o] = p[0];
    f[o + 1] = p[1];
    f[o + 2] = p[2];
    f[o + 3] = half;
    f[o + 4] = side[0];
    f[o + 5] = side[1];
    f[o + 6] = side[2];
    f[o + 7] = t.dist;
    u[o + 8] = Math.round(Math.min(1, strength) * 255) | (t.kind << 8) | ((link ? 255 : 0) << 16);
    f[o + 9] = now;
    this.dirty.add(t.run);
  }

  private open(t: Trail) {
    t.run = this.next;
    t.at = 0;
    this.next = (this.next + 1) % RUNS;
    this.used = Math.max(this.used, t.run + 1);
    this.f.fill(0, t.run * RUN * WORDS, (t.run + 1) * RUN * WORDS);
    this.dirty.add(t.run);
    for (const o of this.trails.values()) if (o !== t && o.run === t.run) o.at = -1;
  }

  /** Once per frame for a wheel that marks the ground. id = which wheel, side = unit vector across the ribbon, lying on
   *  the ground. strength 0 lifts the pen */
  lay(id: number, kind: number, p: Vec3, side: Vec3, half: number, strength: number, now: number) {
    let t = this.trails.get(id);
    if (strength <= 0.01) {
      if (t) this.trails.delete(id);
      return;
    }
    const x = t ? p[0] - t.last[0] : 0,
      z = t ? p[2] - t.last[2] : 0,
      far = t ? Math.hypot(x, p[1] - t.last[1], z) : 0;
    if (!t || t.kind !== kind || far > 6 || t.at < 0) {
      const on = t && far <= 6 ? t : null;
      t = {
        run: 0,
        at: 0,
        kind,
        last: [...p],
        dist: on?.dist ?? 0,
        seen: now,
        dx: on?.dx ?? 0,
        dz: on?.dz ?? 0,
        k: strength,
      };
      this.trails.set(id, t);
      this.open(t);
      this.node(t, p, side, half, on ? strength : 0, now, false);
      t.at = 1;
      this.node(t, p, side, half, strength, now, true);
      return;
    }
    // the last cross-section rides with the wheel; it is left behind when the track bends or changes, or when it has
    // become long
    const d = t.dist;
    t.dist += far;
    this.node(t, p, side, half, strength, now, true);
    t.seen = now;
    if (!t.dx && !t.dz && far > 0.1) {
      t.dx = x / far;
      t.dz = z / far;
    }
    if (far < NEAR || (far < FAR && x * t.dx + z * t.dz > far * 0.9992 && Math.abs(strength - t.k) < 0.07)) {
      t.dist = d;
      return;
    }
    t.last = [...p];
    t.dx = x / far;
    t.dz = z / far;
    t.k = strength;
    t.at++;
    if (t.at >= RUN) {
      this.open(t);
      this.node(t, p, side, half, strength, now, false);
      t.at = 1;
    }
    this.node(t, p, side, half, strength, now, true);
  }

  /** forget trails of wheels that have not been heard of (despawned traffic) */
  sweep(now: number) {
    for (const [k, t] of this.trails) if (now - t.seen > 0.5) this.trails.delete(k);
  }

  clear() {
    this.trails.clear();
    this.f.fill(0);
    this.used = this.next = 0;
  }

  dispose() {
    this.r.surfaces.all.delete('fx_skid');
    this.r.remove('fx-skids');
    this.buf.destroy();
  }
}
