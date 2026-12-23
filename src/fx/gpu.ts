import { StructData } from '../gpu/layout';
import { shader, type Defines } from '../gpu/shader';
import { makeTex, TU, type Tex } from '../gpu/textures';
import { clamp, v3, type Vec3 } from '../core/math';
import type { FullscreenPipe, Renderer } from '../render/renderer';
import { CAP, FxLayout, MOVERS } from './params';
import { Pool } from './pool';
import { group, layout, OVER } from './util';

export interface Mover {
  pos: Vec3;
  yaw: number;
  vel: Vec3;
  half: Vec3;
  brake: number;
  tail: number;
}

type Compute = ReturnType<Renderer['compute']>;

const NOISE = 64,
  HDR: GPUTextureFormat = 'rgba16float',
  Z: GPUTextureFormat = 'depth32float';

/** GPU side of the module: pools, simulation, the half-resolution smoke pass and the full-resolution pass.
 *  src/fx/index.ts decides what happens, this draws it. */
export class FxGpu {
  readonly u = new StructData(FxLayout);
  readonly puffs = new Pool(CAP.puffs, CAP.emits / 2);
  readonly bits = new Pool(CAP.bits, CAP.emits / 2);
  readonly movers: Mover[] = [];
  /** share of the drops in use, by quality */
  amount = 1;
  /** what the weather asks for: rain in mm/h, snowfall 0..1; streaks: contrast of rain against the background, 1 =
   *  physical */
  rain = 0;
  snowfall = 0;
  streaks = 2.2;
  /** extra draws in the full-resolution pass (markers), after the smoke */
  readonly extra: { active(): boolean; draw(rp: GPURenderPassEncoder): void }[] = [];
  readonly noise: GPUTextureView;
  readonly ubo: GPUBuffer;
  readonly view = { layout: null as unknown as GPUBindGroupLayout, group: null as unknown as GPUBindGroup };

  private buf: Record<
    | 'puffs'
    | 'puffCmd'
    | 'lit'
    | 'keys'
    | 'bins'
    | 'order'
    | 'draws'
    | 'bits'
    | 'bitCmd'
    | 'quads'
    | 'chips'
    | 'drops'
    | 'splashes',
    GPUBuffer
  >;

  private c: Record<'fly' | 'light' | 'sum' | 'sort' | 'bits' | 'drops' | 'splash', Compute>;
  private L;

  private g!: Record<
    'fly' | 'light' | 'sum' | 'sort' | 'bits' | 'drops' | 'splash' | 'half' | 'smoke' | 'lay' | 'quads' | 'chips',
    GPUBindGroup
  >;

  private p: Record<'half' | 'smoke' | 'lay' | 'quads' | 'chips', FullscreenPipe>;
  private halfDepth?: Tex;
  private smoke?: Tex;

  private prev = {
    pos: [0, 0, 0] as Vec3,
    f: [0, 0, -1] as Vec3,
    r: [1, 0, 0] as Vec3,
    u: [0, 1, 0] as Vec3,
    vel: [0, 0, 0] as Vec3,
    spin: [0, 0, 0] as Vec3,
    ok: false,
  };

  private wetFor = 0;
  private seconds = 0;

  constructor(private r: Renderer) {
    const d = r.gpu.device,
      B = GPUBufferUsage,
      C = GPUShaderStage.COMPUTE,
      F = GPUShaderStage.FRAGMENT,
      VF = GPUShaderStage.VERTEX | F;
    this.ubo = d.createBuffer({ label: 'fx', size: FxLayout.size, usage: B.UNIFORM | B.COPY_DST });
    this.noise = this.makeNoise();
    const mk = (label: string, size: number, usage = 0) =>
      d.createBuffer({ label: 'fx-' + label, size, usage: B.STORAGE | B.COPY_DST | usage });
    this.buf = {
      puffs: mk('puffs', CAP.puffs * 64),
      puffCmd: mk('puffCmd', CAP.emits * 64),
      lit: mk('lit', CAP.puffs * 128),
      keys: mk('keys', CAP.puffs * 4),
      bins: mk('bins', CAP.bins * 4),
      order: mk('order', CAP.puffs * 4),
      draws: mk('draws', 48, B.INDIRECT),
      bits: mk('bits', CAP.bits * 48),
      bitCmd: mk('bitCmd', CAP.emits * 64),
      quads: mk('quads', (CAP.bits + CAP.drops + CAP.splashes) * 48),
      chips: mk('chips', 8192 * 64),
      drops: mk('drops', CAP.drops * 16),
      splashes: mk('splashes', CAP.splashes * 32),
    };
    const L = (this.L = {
      fly: layout(d, 'u t3 r w', C),
      light: layout(d, 'u t3 r w w w w', C),
      sum: layout(d, 'u t3 w', C),
      sort: layout(d, 'u t3 r w w w', C),
      small: layout(d, 'u t3 d x w w w', C),
      bits: layout(d, 'u t3 d x w w w r w', C),
      half: layout(d, 'u t3 d', F),
      smoke: layout(d, 'u t3 d r r', VF),
      lay: layout(d, 'u t3 d d x', F),
      one: layout(d, 'u t3 r', VF),
      base: layout(d, 'u t3', VF),
    });
    const def = { CAP_PUFFS: CAP.puffs, CAP_BINS: CAP.bins, CAP_BITS: CAP.bits },
      puffs = (STEP: number, l: GPUBindGroupLayout) => r.compute('/src/fx/puffs.wgsl', [l], { ...def, STEP });
    this.c = {
      fly: puffs(0, L.fly),
      light: puffs(1, L.light),
      sum: puffs(2, L.sum),
      sort: puffs(3, L.sort),
      bits: r.compute('/src/fx/bits.wgsl', [L.bits], def),
      drops: r.compute('/src/fx/precip.wgsl', [L.small], { STEP: 0 }),
      splash: r.compute('/src/fx/precip.wgsl', [L.small], { STEP: 1 }),
    };
    const read: GPUDepthStencilState = { format: Z, depthCompare: 'greater-equal', depthWriteEnabled: false },
      over = [{ format: HDR, blend: OVER }];
    this.p = {
      half: this.pipe(
        '/src/fx/smoke.wgsl',
        L.half,
        'vsFull',
        'fs',
        [],
        { format: Z, depthCompare: 'always', depthWriteEnabled: true },
        { HALF_DEPTH: 1 },
      ),
      smoke: this.pipe('/src/fx/smoke.wgsl', L.smoke, 'vsSmoke', 'fsSmoke', over, read, { HALF_DEPTH: 0 }),
      lay: this.pipe(
        '/src/fx/draw.wgsl',
        L.lay,
        'vsFull',
        'fs',
        over,
        { ...read, depthCompare: 'always' },
        { PART: 0 },
      ),
      quads: this.pipe('/src/fx/draw.wgsl', L.one, 'vsQuad', 'fsQuad', over, read, { PART: 1 }),
      chips: this.pipe('/src/fx/draw.wgsl', L.one, 'vsChip', 'fsChip', over, read, { PART: 2 }),
    };
    this.view.layout = L.base;
    this.view.group = group(d, L.base, this.ubo, this.noise);
    r.install({
      name: 'fx-sim',
      stage: 'transparent',
      order: -20,
      update: (_, dt) => this.upload(dt),
      record: (enc, _, prof) => this.simulate(enc, prof),
      resize: () => this.resize(),
      quality: () => {
        this.amount = { low: 0.35, medium: 0.6, high: 0.85, ultra: 1 }[r.quality];
      },
    });
    r.install({
      name: 'fx-smoke',
      stage: 'transparent',
      order: -10,
      record: (enc, _, prof) => this.drawSmoke(enc, prof),
    });
    r.install({ name: 'fx', stage: 'transparent', order: 10, record: (enc, _, prof) => this.drawAll(enc, prof) });
  }

  /** Triangle strip or fullscreen pipeline into the lit scene. Group 1 = `l` */
  pipe(
    code: string,
    l: GPUBindGroupLayout,
    vs: string,
    fs: string,
    targets: GPUColorTargetState[],
    depthStencil: GPUDepthStencilState,
    defines: Defines,
    cullMode: GPUCullMode = 'none',
  ): FullscreenPipe {
    const d = this.r.gpu.device,
      s = shader(d, code, defines),
      out: FullscreenPipe = { uses: s.uses };
    this.r.track(
      d
        .createRenderPipelineAsync({
          label: `${code}:${vs}`,
          layout: d.createPipelineLayout({ bindGroupLayouts: [this.r.globals.layout(s.uses), l] }),
          vertex: { module: s.module, entryPoint: vs },
          fragment: { module: s.module, entryPoint: fs, targets },
          primitive: { topology: vs === 'vsFull' ? 'triangle-list' : 'triangle-strip', cullMode },
          depthStencil,
        })
        .then(
          p => {
            out.pipe = p;
          },
          e => console.error(`[pipeline] ${code}:${vs}: ${e.message}`),
        ),
    );
    return out;
  }

  private makeNoise() {
    const { r } = this,
      d = r.gpu.device,
      C = GPUShaderStage.COMPUTE,
      mips = 5,
      t = d.createTexture({
        label: 'fx-noise',
        size: [NOISE, NOISE, NOISE],
        dimension: '3d',
        format: 'rgba8unorm',
        mipLevelCount: mips,
        usage: TU.STORAGE_BINDING | TU.TEXTURE_BINDING,
      }),
      at = (m: number) => t.createView({ baseMipLevel: m, mipLevelCount: 1 });
    const l0 = layout(d, 's3:rgba8unorm', C),
      l1 = layout(d, 's3:rgba8unorm x3', C),
      make = r.compute('/src/fx/noise.wgsl', [l0], { STEP: 0, NOISE_N: NOISE }),
      half = r.compute('/src/fx/noise.wgsl', [l1], { STEP: 1 });
    void r.track(
      (async () => {
        while (!make.pipe || !half.pipe) await new Promise(f => setTimeout(f, 20));
        const e = d.createCommandEncoder(),
          cp = e.beginComputePass();
        cp.setPipeline(make.pipe);
        cp.setBindGroup(0, r.globals.group(make.uses));
        cp.setBindGroup(1, group(d, l0, at(0)));
        cp.dispatchWorkgroups(NOISE / 4, NOISE / 4, NOISE / 4);
        cp.setPipeline(half.pipe);
        cp.setBindGroup(0, r.globals.group(half.uses));
        for (let m = 1; m < mips; m++) {
          cp.setBindGroup(1, group(d, l1, at(m), at(m - 1)));
          const n = Math.ceil((NOISE >> m) / 4);
          cp.dispatchWorkgroups(n, n, n);
        }
        cp.end();
        d.queue.submit([e.finish()]);
      })(),
    );
    return t.createView();
  }

  private resize() {
    const { r, buf: b, L, ubo, noise } = this,
      d = r.gpu.device,
      T = r.targets;
    this.halfDepth?.tex.destroy();
    this.smoke?.tex.destroy();
    const w = Math.ceil(T.w / 2),
      h = Math.ceil(T.h / 2),
      RT = TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING,
      hd = (this.halfDepth = makeTex(d, 'fx-depth', w, h, Z, RT)),
      sm = (this.smoke = makeTex(d, 'fx-smoke', w, h, HDR, RT));
    const G = (l: GPUBindGroupLayout, ...x: (GPUBuffer | GPUTextureView)[]) => group(d, l, ubo, noise, ...x),
      z = T.depth.view,
      n = T.gNormal.view;
    this.g = {
      fly: G(L.fly, b.puffCmd, b.puffs),
      light: G(L.light, b.puffs, b.lit, b.keys, b.bins, b.draws),
      sum: G(L.sum, b.bins),
      sort: G(L.sort, b.keys, b.bins, b.order, b.draws),
      bits: G(L.bits, z, n, b.quads, b.draws, b.bits, b.bitCmd, b.chips),
      drops: G(L.small, z, n, b.quads, b.draws, b.drops),
      splash: G(L.small, z, n, b.quads, b.draws, b.splashes),
      half: G(L.half, z),
      smoke: G(L.smoke, hd.view, b.lit, b.order),
      lay: G(L.lay, z, hd.view, sm.view),
      quads: G(L.one, b.quads),
      chips: G(L.one, b.chips),
    };
  }

  private upload(dt: number) {
    const { r, u, prev: P } = this,
      c = r.camera,
      q = r.gpu.queue,
      e = r.env,
      live = dt > 2e-4,
      step = live ? dt : 0,
      f = c.fwd,
      right = v3.norm(v3.cross(f, c.up)),
      up = v3.cross(right, f);
    this.seconds += step;
    if (c.cut || !P.ok) {
      P.vel = [0, 0, 0];
      P.spin = [0, 0, 0];
      P.ok = true;
    } else if (live) {
      const k = 1 - Math.exp(-dt * 40),
        w = [P.f, P.r, P.u].map((a, i) => v3.cross(a, [f, right, up][i])).reduce((a, b) => v3.add(a, b));
      P.vel = v3.lerp(P.vel, v3.scale(v3.sub(c.pos, P.pos), 1 / dt), k);
      P.spin = v3.lerp(P.spin, v3.scale(w, 0.5 / dt), k);
    }
    P.pos = [...c.pos];
    P.f = f;
    P.r = right;
    P.u = up;
    if (v3.len(P.vel) > 140) P.vel = [0, 0, 0];
    this.puffs.advance(this.seconds);
    this.bits.advance(this.seconds);
    const W = e.wind,
      street = 0.62;
    u.set('cam', ...P.vel, 1 / 60);
    u.set('spin', ...P.spin, step);
    u.set('air', W.dir[0] * W.speed * street, 0, W.dir[1] * W.speed * street, 0.35 + 0.22 * W.speed);
    u.set('fall', this.rain, this.snowfall, this.streaks, e.weather.snow);
    // Marshall-Palmer: N(D) = 8000 exp(-s D) drops per m3 and mm. A box of volume V with n particles shows all drops
    // above the size where the integral reaches n / V
    const s = 4.1 * Math.max(this.rain, 0.05) ** -0.21,
      n = (CAP.drops / 3) * this.amount,
      edge = [7, 18, 44];
    edge.forEach((S, i) => {
      u.setAt('cell', i, [
        c.pos[0] + f[0] * S * 0.33,
        c.pos[1] + f[1] * S * 0.33 + S * 0.06,
        c.pos[2] + f[2] * S * 0.33,
        S,
      ]);
      u.setAt('size', i, [
        clamp(Math.log((8000 * S ** 3) / (s * n)) / s, 0.4, 4.5),
        s,
        [3.2, 5.5, 9][i],
        (8000 / s) * Math.exp(-s * 1.7) * 6.5,
      ]);
    });
    const p = this.puffs,
      b = this.bits;
    u.set('live', p.first, p.count, b.first, b.count);
    u.set('born', 0, p.born, 0, b.born);
    u.set(
      'count',
      Math.min(MOVERS, this.movers.length),
      p.commands,
      b.commands,
      (this.seconds * 1e4 + r.frameNo * 7919) >>> 0,
    );
    this.movers.slice(0, MOVERS).forEach((m, i) => {
      u.setAt('movers', i * 4, [...m.pos, m.yaw]);
      u.setAt('movers', i * 4 + 1, [...m.vel, v3.len(m.vel)]);
      u.setAt('movers', i * 4 + 2, [...m.half, m.brake]);
      u.setAt('movers', i * 4 + 3, [m.tail, 0, 0, 0]);
    });
    q.writeBuffer(this.ubo, 0, u.buf);
    if (p.commands) q.writeBuffer(this.buf.puffCmd, 0, p.f, 0, p.commands * 32);
    if (b.commands) q.writeBuffer(this.buf.bitCmd, 0, b.f, 0, b.commands * 32);
    q.writeBuffer(this.buf.draws, 0, new Uint32Array([4, 0, 0, 0, 4, 0, 0, 0, 4, 0, 0, 0]));
    this.wetFor = this.rain > 0 ? 0.3 : Math.max(0, this.wetFor - step);
    p.taken();
    b.taken();
  }

  private simulate(enc: GPUCommandEncoder, prof: { ts(n: string): object }) {
    const { r, c, g, puffs: p, bits: b } = this,
      drops = this.rain > 0 || this.snowfall > 0;
    if (!p.count && !b.count && !drops && this.wetFor <= 0) return;
    if (p.count) enc.clearBuffer(this.buf.bins);
    const cp = enc.beginComputePass({ label: 'fx-sim', ...prof.ts('fx') }),
      run = (k: keyof FxGpu['c'], n: number) => {
        const s = c[k];
        if (!s.pipe || n <= 0) return;
        cp.setPipeline(s.pipe);
        cp.setBindGroup(0, r.globals.group(s.uses));
        cp.setBindGroup(1, g[k]);
        cp.dispatchWorkgroups(n);
      };
    if (p.count) {
      const n = Math.ceil(p.count / 64);
      run('fly', n);
      run('light', n);
      run('sum', 1);
      run('sort', n);
    }
    run('bits', Math.ceil(b.count / 64));
    if (drops) run('drops', Math.ceil((CAP.drops * this.amount) / 64));
    if (this.wetFor > 0) run('splash', Math.ceil(CAP.splashes / 64));
    cp.end();
  }

  private drawSmoke(enc: GPUCommandEncoder, prof: { ts(n: string): object }) {
    const { p, g, r } = this;
    if (!this.puffs.count || !p.half.pipe || !p.smoke.pipe) return;
    const go = (rp: GPURenderPassEncoder, k: 'half' | 'smoke') => {
      rp.setPipeline(p[k].pipe!);
      rp.setBindGroup(0, r.globals.group(p[k].uses));
      rp.setBindGroup(1, g[k]);
    };
    const a = enc.beginRenderPass({
      label: 'fx-depth',
      colorAttachments: [],
      depthStencilAttachment: {
        view: this.halfDepth!.view,
        depthClearValue: 0,
        depthLoadOp: 'clear',
        depthStoreOp: 'store',
      },
      ...prof.ts('fx'),
    });
    go(a, 'half');
    a.draw(3);
    a.end();
    const s = enc.beginRenderPass({
      label: 'fx-smoke',
      colorAttachments: [{ view: this.smoke!.view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
      depthStencilAttachment: { view: this.halfDepth!.view, depthReadOnly: true },
      ...prof.ts('fx'),
    });
    go(s, 'smoke');
    s.drawIndirect(this.buf.draws, 0);
    s.end();
  }

  private drawAll(enc: GPUCommandEncoder, prof: { ts(n: string): object }) {
    const { p, g, r } = this,
      T = r.targets,
      small = this.bits.count > 0 || this.rain > 0 || this.snowfall > 0 || this.wetFor > 0,
      extra = this.extra.filter(e => e.active());
    if (!this.puffs.count && !small && !extra.length) return;
    const rp = enc.beginRenderPass({
        label: 'fx',
        colorAttachments: [{ view: T.hdr.view, loadOp: 'load', storeOp: 'store' }],
        depthStencilAttachment: { view: T.depth.view, depthReadOnly: true },
        ...prof.ts('fx'),
      }),
      go = (k: 'lay' | 'quads' | 'chips') => {
        if (!p[k].pipe) return false;
        rp.setPipeline(p[k].pipe!);
        rp.setBindGroup(0, r.globals.group(p[k].uses));
        rp.setBindGroup(1, g[k]);
        return true;
      };
    if (this.puffs.count && go('lay')) rp.draw(3);
    if (this.bits.count && go('chips')) rp.drawIndirect(this.buf.draws, 32);
    if (small && go('quads')) rp.drawIndirect(this.buf.draws, 16);
    for (const e of extra) e.draw(rp);
    rp.end();
  }
}
