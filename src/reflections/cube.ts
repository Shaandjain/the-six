/** Environment cube around the player's car (around the camera when no car is near). One face per frame is drawn with
 *  the `cube` pass of every surface and filtered into mips, mip = roughness * 5. Every texel knows how far away it is
 *  and every face where it was drawn from, so that reflections stay in place while the car moves: read it through
 *  envReflect() in env.wgsl. */
import { mat4, v3, type Vec3 } from '../core/math';
import type { Profiler } from '../gpu/profiler';
import type { Quality, Renderer } from '../render/renderer';
import { makeTex, TU, type Tex } from '../gpu/textures';
import { layout, group, mipView } from './kit';

const NEAR = 0.3,
  MIPS = 6,
  F = 'rgba16float' as const;

const FACE: { dir: Vec3; up: Vec3; /** how urgently this face wants to be fresh */ want: number }[] = [
  { dir: [1, 0, 0], up: [0, 1, 0], want: 1 },
  { dir: [-1, 0, 0], up: [0, 1, 0], want: 1 },
  { dir: [0, 1, 0], up: [0, 0, -1], want: 0.7 },
  { dir: [0, -1, 0], up: [0, 0, 1], want: 0.4 },
  { dir: [0, 0, 1], up: [0, 1, 0], want: 1 },
  { dir: [0, 0, -1], up: [0, 1, 0], want: 1 },
];

const SIZE: Record<Quality, number> = { low: 128, medium: 256, high: 256, ultra: 256 },
  FACES: Record<Quality, number> = { low: 0.5, medium: 1, high: 1, ultra: 2 };

export class EnvCube {
  /** faces drawn per frame (0.5 = every other frame), 0 = frozen */
  rate = 1;
  size = 0;
  raw!: GPUTexture;
  out!: GPUTexture;
  readonly faces: GPUBuffer;
  private at = new Float32Array(24);
  private age = new Float32Array(6);
  private due = 0;
  private col!: Tex;
  private depth!: Tex;
  private params: GPUBuffer[];
  private l;
  private p;
  private bg!: { face: GPUBindGroup[]; mip: GPUBindGroup[][]; ggx: GPUBindGroup[][] };

  constructor(private r: Renderer) {
    const d = r.gpu.device,
      B = GPUBufferUsage;
    this.faces = d.createBuffer({ label: 'envFaces', size: 96, usage: B.UNIFORM | B.COPY_DST });
    this.l = { face: layout(d, `ub f d w:${F}`), mip: layout(d, `f w:${F}`), ggx: layout(d, `ub c w:${F}`) };
    const file = '/src/reflections/cube.wgsl';
    this.p = {
      face: r.compute(file, [this.l.face], { FACE: 1 }),
      mip: r.compute(file, [this.l.mip], { MIP: 1 }),
      ggx: r.compute(file, [this.l.ggx], { GGX: 1 }),
    };
    this.params = Array.from({ length: 6 * MIPS }, (_, k) => {
      const b = d.createBuffer({ size: 16, usage: B.UNIFORM | B.COPY_DST });
      d.queue.writeBuffer(
        b,
        0,
        new Float32Array([Math.floor(k / MIPS), (k % MIPS) / (MIPS - 1), NEAR, k % MIPS < 3 ? 32 : 160]),
      );
      return b;
    });
  }

  quality(q: Quality) {
    this.rate = FACES[q];
    if (this.size !== SIZE[q]) this.allocate(SIZE[q]);
  }

  private allocate(n: number) {
    const d = this.r.gpu.device;
    this.destroy();
    this.size = n;
    this.at.fill(0);
    const cube = (label: string) =>
      d.createTexture({
        label,
        size: [n, n, 6],
        format: F,
        mipLevelCount: MIPS,
        usage: TU.TEXTURE_BINDING | TU.STORAGE_BINDING | TU.COPY_SRC | TU.COPY_DST,
      });
    this.raw = cube('env-raw');
    this.out = cube('envCube');
    this.col = makeTex(d, 'env-col', n, n, F, TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING);
    this.depth = makeTex(d, 'env-depth', n, n, 'depth32float', TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING);
    const six = <T>(f: (i: number) => T) => Array.from({ length: 6 }, (_, i) => f(i)),
      mips = <T>(f: (m: number) => T) => Array.from({ length: MIPS - 1 }, (_, m) => f(m + 1)),
      all = this.raw.createView({ dimension: 'cube' });
    this.bg = {
      face: six(i => group(d, this.l.face, this.params[i * MIPS], this.col, this.depth, mipView(this.raw, 0, i))),
      mip: six(i => mips(m => group(d, this.l.mip, mipView(this.raw, m - 1, i), mipView(this.raw, m, i)))),
      ggx: six(i => mips(m => group(d, this.l.ggx, this.params[i * MIPS + m], all, mipView(this.out, m, i)))),
    };
    this.r.globals.set('envCube', this.out.createView({ dimension: 'cube' }));
  }

  /** Where the car is, or the camera if that is far from any car. */
  centre(): Vec3 {
    const r = this.r,
      o = r.frame.layout.offsets.carPos / 4,
      [x, y, z] = r.frame.f.subarray(o, o + 3),
      c = r.camera.pos;
    return Math.hypot(x - c[0], y - c[1], z - c[2]) < 40 ? [x, y + 0.9, z] : [...c];
  }

  record(enc: GPUCommandEncoder, prof: Profiler) {
    const { r, at, age } = this,
      { face, mip, ggx } = this.p,
      ts = () => prof.ts('env-cube');
    if (!face.pipe || !mip.pipe || !ggx.pipe) return;
    const c = this.centre(),
      far = (i: number) =>
        !at[i * 4 + 3] || Math.hypot(at[i * 4] - c[0], at[i * 4 + 1] - c[1], at[i * 4 + 2] - c[2]) > 25;
    for (let i = 0; i < 6; i++) age[i] += FACE[i].want;
    this.due += this.rate;
    const stale = [0, 1, 2, 3, 4, 5].filter(far),
      todo = stale.length ? stale : [0, 1, 2, 3, 4, 5].sort((a, b) => age[b] - age[a]).slice(0, Math.floor(this.due));
    this.due %= 1;
    if (!todo.length) return;
    for (const i of todo) {
      at.set([...c, 1], i * 4);
      age[i] = 0;
    }
    r.gpu.queue.writeBuffer(this.faces, 0, at);
    const proj = mat4.perspective(Math.PI / 2, 1, NEAR),
      run = (cp: GPUComputePassEncoder, p: typeof face, b: GPUBindGroup, n: number) => {
        cp.setPipeline(p.pipe!);
        cp.setBindGroup(0, r.globals.group(p.uses));
        cp.setBindGroup(1, b);
        cp.dispatchWorkgroups(Math.ceil(n / 8), Math.ceil(n / 8));
      };
    for (const i of todo) {
      const f = FACE[i],
        v = r.view(mat4.mul(proj, mat4.lookAt(c, v3.add(c, f.dir), f.up)), c, 3);
      const rp = enc.beginRenderPass({
        label: 'env-cube',
        colorAttachments: [{ view: this.col.view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
        depthStencilAttachment: {
          view: this.depth.view,
          depthClearValue: 0,
          depthLoadOp: 'clear',
          depthStoreOp: 'store',
        },
        ...ts(),
      });
      r.draw(rp, 'cube', v, 5, m => {
        if (!m.cube) return false;
        const D = Math.hypot(
          Math.max(m.min[0] - c[0], 0, c[0] - m.max[0]),
          Math.max(m.min[2] - c[2], 0, c[2] - m.max[2]),
        );
        return D < 350 || m.max[1] - c[1] > 0.12 * D;
      });
      rp.end();
      const cp = enc.beginComputePass({ label: 'env-mips', ...ts() });
      run(cp, face, this.bg.face[i], this.size);
      this.bg.mip[i].forEach((b, m) => run(cp, mip, b, this.size >> (m + 1)));
      cp.end();
    }
    const cp = enc.beginComputePass({ label: 'env-ggx', ...ts() });
    for (const i of todo) this.bg.ggx[i].forEach((b, m) => run(cp, ggx, b, this.size >> (m + 1)));
    cp.end();
    for (const i of todo)
      enc.copyTextureToTexture({ texture: this.raw, origin: [0, 0, i] }, { texture: this.out, origin: [0, 0, i] }, [
        this.size,
        this.size,
        1,
      ]);
  }

  destroy() {
    for (const t of [this.raw, this.out, this.col?.tex, this.depth?.tex]) t?.destroy();
  }
}
