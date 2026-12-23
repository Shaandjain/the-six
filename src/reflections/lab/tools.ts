/** Console tools for any lab page, used through tools/shot.mjs --eval:
 *      "import('/src/reflections/lab/tools.ts').then(m => m.cost())"          GPU ms of this module (add --perf)
 *      "import('/src/reflections/lab/tools.ts').then(m => m.show('giSpecular'))"   one debug frame after normal ones, so that rays still see the real picture
 */
import { v3, type Vec3 } from '../../core/math';
import { readback } from '../../gi/lab/measure';
import { DEBUG_VIEWS, TOGGLE } from '../../render/frame';
import type { Quality, RenderPass } from '../../render/renderer';
import type { ReflectionsApi } from '../index';

const R = () => window.__lab!.r,
  API = () => R().modules.reflections as ReflectionsApi;

/** Stop the page's own loop and its fly camera, which would turn every view back. From now on frames are only drawn by
 *  hand. */
export const still = () => {
  window.requestAnimationFrame = () => 0;
};

/** GPU milliseconds as "quickest fifth / median" of many tries. The GPU is kept busy without a pause, because its clock
 *  drops when it has to wait, and a time stamp after each try tells how long it took. The cases take turns in random
 *  order, so that whatever else runs on this machine hits them alike: compare `yardstick`, a fixed sum that takes about
 *  half a millisecond when nobody else is there. frame - frame without: what the module costs in a whole picture.
 *  reflections, env-cube: its two passes alone. "without x": that step left out, see ReflectionsApi.parts. variants:
 *  pairs of functions that switch something on and off. */
export async function cost(
  qualities?: Quality[],
  tries = 30,
  parts = true,
  variants: Record<string, [() => void, () => void]> = {},
) {
  still();
  const r = R(),
    raw = r as any,
    d = r.gpu.device,
    api = API(),
    q = d.queue,
    q0 = r.quality,
    main = r.pass('reflections')!,
    cube = r.pass('env-cube')!,
    out: Record<string, Record<string, string>> = {},
    none = () => {};
  const code = `@group(0) @binding(0) var<storage, read_write> o: array<vec4f>; @group(0) @binding(1) var a: texture_2d<f32>; @group(0) @binding(2) var b: texture_2d<f32>;
@compute @workgroup_size(1) fn tick() { o[0] = textureLoad(a, vec2u(0u), 0) + textureLoad(b, vec2u(0u), 0); }   // waits for what the passes have written
@compute @workgroup_size(64) fn sum(@builtin(global_invocation_id) g: vec3u) { var v = vec4f(g.xyzx) * 1e-6; for (var i = 0; i < 256; i++) { v = fma(v, v.yzwx, vec4f(.1)); v = fma(v, v.zwxy, vec4f(.2)); v = fma(v, v.wxyz, vec4f(.3)); v = fma(v, v.yzwx, vec4f(.05)); } o[g.x & 1023u] = v; }`;
  const module = d.createShaderModule({ code }),
    pipe = (entryPoint: string) => d.createComputePipeline({ layout: 'auto', compute: { module, entryPoint } }),
    tick = pipe('tick'),
    sum = pipe('sum'),
    buf = d.createBuffer({ size: 16384, usage: GPUBufferUsage.STORAGE });
  const run = (
    e: GPUCommandEncoder,
    p: GPUComputePipeline,
    n: number,
    more: GPUBindGroupEntry[] = [],
    ts?: GPUComputePassTimestampWrites,
  ) => {
    const cp = e.beginComputePass({ timestampWrites: ts });
    cp.setPipeline(p);
    cp.setBindGroup(
      0,
      d.createBindGroup({
        layout: p.getBindGroupLayout(0),
        entries: [{ binding: 0, resource: { buffer: buf } }, ...more],
      }),
    );
    cp.dispatchWorkgroups(n);
    cp.end();
  };
  /** n: how often one try repeats the work */
  type Case = { n: number; go: (e: GPUCommandEncoder) => void };
  const passes = (ps: RenderPass[], on = none, off = none): Case => ({
    n: 4,
    go: e => {
      on();
      raw.viewN = 0;
      for (let i = 0; i < 4; i++) for (const p of ps) p.record!(e, r, { ts: none } as any);
      off();
    },
  });
  const frame = (whole: boolean): Case => ({
      n: 1,
      go: () => {
        main.enabled = cube.enabled = whole;
        r.render(1 / 60);
        main.enabled = cube.enabled = true;
      },
    }),
    part = (k: keyof typeof api.parts) => {
      const set = (v: boolean) => () => {
        api.parts[k] = v;
        main.update?.(r, 1 / 60);
      };
      return passes([main], set(false), set(true));
    };
  const alone: Record<string, Case> = {
    yardstick: {
      n: 4,
      go: e => {
        for (let i = 0; i < 4; i++) run(e, sum, 4096);
      },
    },
    reflections: passes([main]),
    'env-cube': passes([cube]),
    'env-cube without geometry': passes(
      [cube],
      () => {
        raw.draw = none;
      },
      () => {
        delete raw.draw;
      },
    ),
  };
  if (parts) for (const k of Object.keys(api.parts) as (keyof typeof api.parts)[]) alone['without ' + k] = part(k);
  for (const [k, [on, off]] of Object.entries(variants)) alone[k] = passes([main], on, off);
  for (const Q of qualities ?? [q0]) {
    r.setQuality(Q);
    for (let i = 0; i < 12; i++) r.render(1 / 60);
    await q.onSubmittedWorkDone();
    out[Q] = {};
    for (const cases of [{ frame: frame(true), 'frame without': frame(false) }, alone] as Record<string, Case>[]) {
      const names = Object.keys(cases),
        order = Array.from({ length: tries }, () =>
          names
            .map(k => [Math.random(), k] as const)
            .sort((a, b) => a[0] - b[0])
            .map(x => x[1]),
        ).flat(),
        N = order.length,
        set = d.createQuerySet({ type: 'timestamp', count: N }),
        flying: Promise<unknown>[] = [];
      for (const [i, k] of order.entries()) {
        const e = d.createCommandEncoder();
        cases[k].go(e);
        run(
          e,
          tick,
          1,
          [
            { binding: 1, resource: r.targets.giSpecular.view },
            {
              binding: 2,
              resource: api.cube.out.createView({ dimension: '2d', arrayLayerCount: 1, mipLevelCount: 1 }),
            },
          ],
          { querySet: set, endOfPassWriteIndex: i },
        );
        q.submit([e.finish()]);
        flying.push(q.onSubmittedWorkDone());
        if (flying.length > 2) await flying.shift();
      }
      const to = d.createBuffer({ size: N * 8, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC }),
        read = d.createBuffer({ size: N * 8, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }),
        e = d.createCommandEncoder();
      e.resolveQuerySet(set, 0, N, to, 0);
      e.copyBufferToBuffer(to, 0, read, 0, N * 8);
      q.submit([e.finish()]);
      await read.mapAsync(GPUMapMode.READ);
      const at = new BigUint64Array(read.getMappedRange()),
        t: Record<string, number[]> = {};
      order.forEach((k, i) => {
        if (i) (t[k] ??= []).push(Number(at[i] - at[i - 1]) / 1e6 / cases[k].n);
      });
      for (const b of [to, read]) b.destroy();
      set.destroy();
      for (const k of names) {
        const a = t[k].sort((x, y) => x - y),
          n = Math.ceil(a.length / 5);
        out[Q][k] = `${(a.slice(0, n).reduce((s, x) => s + x) / n).toFixed(2)} / ${a[a.length >> 1].toFixed(2)}`;
      }
    }
  }
  buf.destroy();
  r.setQuality(q0);
  return out;
}

/** All six faces of the environment cube, rgb and 1 / distance */
async function faces() {
  const r = R(),
    t = API().cube.raw,
    n = t.width,
    b = r.gpu.device.createBuffer({ size: n * n * 48, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }),
    e = r.gpu.device.createCommandEncoder();
  e.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: n * 8, rowsPerImage: n }, [n, n, 6]);
  r.gpu.queue.submit([e.finish()]);
  await b.mapAsync(GPUMapMode.READ);
  const f = Float32Array.from(new Float16Array(b.getMappedRange()));
  b.destroy();
  return f;
}

/** Floats to a canvas with a fixed simple curve. Cube faces are mirror images of what a camera would see: flip them for
 *  comparison */
function picture(a: Float32Array, w: number, h: number, k: number, first = 0, flip = false, alpha = false) {
  const c = document.createElement('canvas'),
    im = new ImageData((c.width = w), (c.height = h));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = ((first * h + y) * w + (flip ? w - 1 - x : x)) * 4,
        o = (y * w + x) * 4;
      for (let j = 0; j < 3; j++)
        im.data[o + j] = alpha
          ? 255 * Math.min(1, 4 * a[p + 3])
          : 255 * (1 - Math.exp(-a[p + j] * k * 1.6)) ** (1 / 2.2);
      im.data[o + 3] = 255;
    }
  c.getContext('2d')!.putImageData(im, 0, 0);
  return c;
}

/** The cube: +X -X +Y / -Y +Z -Z. k = brightness, alpha = show 1 / distance instead */
export async function cube(k = R().exposure.value, alpha = false) {
  const f = await faces(),
    n = API().cube.size,
    c = document.createElement('canvas'),
    g = c.getContext('2d')!;
  c.width = 3 * n;
  c.height = 2 * n;
  for (let i = 0; i < 6; i++) g.drawImage(picture(f, n, n, k, i, false, alpha), (i % 3) * n, Math.floor(i / 3) * n);
  return c;
}

/** Does the cube show what the main renderer shows? Upper row: the scene from the cube's centre toward +X -X +Z -Z,
 *  lower row: the cube, same brightness scale. The text gives the mean radiance of the upper and lower half of each
 *  picture, main renderer / cube, lamps cut off at three times white. */
export async function around(n = 320): Promise<[HTMLCanvasElement, string]> {
  still();
  const r = R(),
    cam = r.camera,
    old = { pos: cam.pos, target: cam.target, fovY: cam.fovY },
    { outW, outH } = r.targets,
    at = API().cube.centre(),
    k = r.exposure.value,
    m = API().cube.size,
    c = document.createElement('canvas'),
    g = c.getContext('2d')!,
    say: string[] = [];
  for (let i = 0; i < 24; i++) r.render(1 / 60);
  const f = await faces();
  c.width = 4 * n;
  c.height = 2 * n;
  r.resize(n, n);
  const mean = (a: Float32Array, w: number, h: number, first: number, low: number) => {
    let s = 0;
    for (let y = (h >> 1) * low; y < (h >> 1) * (low + 1); y++)
      for (let x = 0; x < w; x++) {
        const p = ((first * h + y) * w + x) * 4;
        s += Math.min(a[p] + a[p + 1] + a[p + 2], 9 / k);
      }
    return (s / (1.5 * w * h)).toPrecision(2);
  };
  for (const [x, [i, d]] of (
    [
      [0, [1, 0, 0]],
      [1, [-1, 0, 0]],
      [4, [0, 0, 1]],
      [5, [0, 0, -1]],
    ] as [number, Vec3][]
  ).entries()) {
    cam.pos = at;
    cam.target = v3.add(at, d);
    cam.fovY = Math.PI / 2;
    cam.cut = true;
    for (let j = 0; j < 40; j++) {
      r.render(1 / 60);
      if (j % 4 === 3) await r.gpu.queue.onSubmittedWorkDone();
    }
    const T = r.targets,
      a = await readback(r, T.hdr.tex);
    g.drawImage(picture(a, T.w, T.h, k), x * n, 0, n, n);
    g.drawImage(picture(f, m, m, k, i, true), x * n, n, n, n);
    say.push(
      `${'+X -X +Z -Z'.split(' ')[x]} ${[0, 1].map(l => mean(a, T.w, T.h, 0, l) + '/' + mean(f, m, m, i, l)).join(' ')}`,
    );
  }
  Object.assign(cam, old, { cut: true });
  r.resize(outW, outH);
  return [c, say.join(', ')];
}

export async function show(view: string, frames = 0) {
  const r = R(),
    keep = r.toggles;
  for (let i = 0; i < frames; i++) r.render(1 / 60);
  r.debugView = DEBUG_VIEWS.indexOf(view as never);
  r.toggles &= ~TOGGLE.TAA;
  r.render(1 / 60);
  r.debugView = 0;
  r.toggles = keep;
  await r.gpu.queue.onSubmittedWorkDone();
  return view;
}
