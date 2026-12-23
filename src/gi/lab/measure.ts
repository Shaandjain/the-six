import type { Renderer } from '../../render/renderer';

/** GPU cost by difference: renders batches back to back, waits for the queue to drain, keeps the fastest round of each
 *  variant (other jobs share this GPU, so the minimum is the honest number). Returns milliseconds per frame. */
export async function bench(
  r: Renderer,
  variants: Record<string, () => void>,
  step = (_dt: number) => {},
  frames = 24,
  rounds = 10,
): Promise<Record<string, number>> {
  const render = r.render.bind(r),
    best: Record<string, number> = {};
  r.render = () => {}; // keep the page's own loop out of the measurement
  const run = async (n: number) => {
    const t = performance.now();
    for (let i = 0; i < n; i++) {
      step(0);
      render(1 / 60);
    }
    await r.gpu.queue.onSubmittedWorkDone();
    return (performance.now() - t) / n;
  };
  while (r.loading > 1) await new Promise(f => setTimeout(f, 20));
  await run(30);
  for (let k = 0; k < rounds; k++)
    for (const [name, set] of Object.entries(variants)) {
      set();
      await run(6);
      best[name] = Math.min(best[name] ?? 1e9, await run(frames));
    }
  r.render = render;
  return best;
}

export const report = (name: string, v: Record<string, number>) =>
  console.log(
    `[lab] ${name}: ` +
      Object.entries(v)
        .map(([k, x]) => `${k} ${x.toFixed(3)}`)
        .join('  '),
  );

const COPY = `@group(0) @binding(0) var t: texture_2d<f32>; @group(0) @binding(1) var<storage, read_write> o: array<vec4f>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) { let n = textureDimensions(t); if (all(g.xy < n)) { o[g.x + g.y * n.x] = textureLoad(t, g.xy, 0); } }`;

let copier: GPUComputePipeline | undefined;

/** Read any float texture back as float32 rgba (through a shader, since the engine's targets are not copy sources). */
export async function readback(r: Renderer, tex: GPUTexture): Promise<Float32Array> {
  const d = r.gpu.device,
    size = tex.width * tex.height * 16,
    B = GPUBufferUsage,
    a = d.createBuffer({ size, usage: B.STORAGE | B.COPY_SRC }),
    b = d.createBuffer({ size, usage: B.COPY_DST | B.MAP_READ }),
    e = d.createCommandEncoder();
  copier ??= d.createComputePipeline({ layout: 'auto', compute: { module: d.createShaderModule({ code: COPY }) } });
  const p = e.beginComputePass();
  p.setPipeline(copier);
  p.setBindGroup(
    0,
    d.createBindGroup({
      layout: copier.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: tex.createView() },
        { binding: 1, resource: { buffer: a } },
      ],
    }),
  );
  p.dispatchWorkgroups(Math.ceil(tex.width / 8), Math.ceil(tex.height / 8));
  p.end();
  e.copyBufferToBuffer(a, 0, b, 0, size);
  d.queue.submit([e.finish()]);
  await b.mapAsync(GPUMapMode.READ);
  const o = new Float32Array(b.getMappedRange()).slice();
  a.destroy();
  b.destroy();
  return o;
}
