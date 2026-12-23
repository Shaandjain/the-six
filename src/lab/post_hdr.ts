import { lab, params } from './harness';
import { installPost, type PostApi } from '../post';
import type { Renderer } from '../render/renderer';
import { makeTex, TU } from '../gpu/textures';
import { bgl, FRAG } from '../post/kit';

/** lab/hdr.html?hdr=on: test pattern for the display transform. On an HDR screen the patches 2, 4 and 8 must be visibly brighter than the page background white.
 *  peak=<x paper white>  paper=<x SDR white>
 *  check=1   reads the final pass back in SDR and HDR and reports how far they agree in the mid-tones, the brightest output, and the tint of greys
 */
const LABELS = [
  ['raw screen value, x SDR white', 0.002],
  ['grey card -3 .. +6 stops, through the display transform', 0.2],
  ['ramp, one tick per stop', 0.34],
  ['colours, -6 .. +5 stops', 0.44],
  ['dusk sky, stretched: no bands should show', 0.86],
] as const;

async function readback(r: Renderer, post: PostApi, hdr: boolean, peak: number) {
  const d = r.gpu.device,
    W = r.outW,
    H = r.outH,
    f: GPUTextureFormat = 'rgba16float',
    t = makeTex(d, 'check', W, H, f, TU.RENDER_ATTACHMENT | TU.COPY_SRC),
    bpr = Math.ceil((W * 8) / 256) * 256,
    b = d.createBuffer({ size: bpr * H, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const shoot = () => {
    const e = d.createCommandEncoder();
    post.display.peak = peak;
    post.display.record(e, t.view, f, hdr);
    e.copyTextureToBuffer({ texture: t.tex }, { buffer: b, bytesPerRow: bpr }, [W, H]);
    d.queue.submit([e.finish()]);
  };
  shoot();
  while (r.loading > 1) await new Promise(x => setTimeout(x, 20));
  shoot();
  await b.mapAsync(GPUMapMode.READ);
  const s = new Float16Array(b.getMappedRange()).slice();
  b.destroy();
  t.tex.destroy();
  const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return (u: number, v: number) => {
    const x = Math.floor(u * W),
      y = Math.floor(v * H),
      a = [0, 0, 0];
    let n = 0;
    for (let j = -3; j <= 3; j++)
      for (let i = -3; i <= 3; i++) {
        const o = ((y + j) * bpr) / 2 + (x + i) * 4;
        for (let k = 0; k < 3; k++) a[k] += lin(s[o + k]);
        n++;
      }
    return a.map(c => c / n);
  };
}

lab(async ({ r }) => {
  const post = installPost(r),
    d = r.gpu.device,
    none = bgl(d, FRAG, 'ub'),
    pad = d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM }),
    g = d.createBindGroup({ layout: none, entries: [{ binding: 0, resource: { buffer: pad } }] });
  Object.assign(post.look, { bloom: 0, grain: 0, vignette: 0, fringe: 0, sharpen: 0 });
  for (const k of ['peak', 'paper'] as const) if (params.has(k)) post.look[k] = Number(params.get(k));
  r.exposure.auto = false;
  r.exposure.value = 1;
  (window as any).__post = post;
  const pat = r.fullscreen('/src/lab/post_hdr.wgsl', none, ['rgba16float']),
    raw = r.fullscreen('/src/lab/post_hdr.wgsl', none, [r.gpu.canvasFormat], {}, { fs: 'raw' });
  const pass = (enc: GPUCommandEncoder, p: typeof pat, view: GPUTextureView, loadOp: 'clear' | 'load') => {
    if (!p.pipe) return;
    const rp = enc.beginRenderPass({ colorAttachments: [{ view, loadOp, storeOp: 'store' }] });
    rp.setPipeline(p.pipe);
    rp.setBindGroup(0, r.globals.group(p.uses));
    rp.setBindGroup(1, g);
    rp.draw(3);
    rp.end();
  };
  r.install({
    name: 'pattern',
    stage: 'transparent',
    order: 99,
    record: enc => pass(enc, pat, r.targets.hdr.view, 'clear'),
  });
  r.install({ name: 'raw', stage: 'overlay', record: enc => pass(enc, raw, r.canvasView(), 'load') });
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;inset:0;font:12px system-ui;color:#fff;pointer-events:none';
  document.body.append(box);
  const text = (s: string, x: number, y: number) => {
    const e = document.createElement('div');
    e.textContent = s;
    e.style.cssText = `position:absolute;left:calc(${x * 100}% + 4px);top:calc(${y * 100}% + 2px);background:#000a;padding:0 4px`;
    box.append(e);
  };
  LABELS.forEach(([s, y]) => text(s, 0, y));
  [0.5, 1, 2, 4, 8].forEach((v, i) => text(`${v}`, i / 5 + 0.02, 0.165));
  text(`${r.gpu.output} canvas, peak ${r.gpu.output === 'hdr' ? post.look.peak : 1} x paper white`, 0.72, 0.002);
  if (!params.has('check')) return;
  let done = () => {},
    begun = false;
  r.track(new Promise<void>(f => (done = f)));
  return (_dt, n) => {
    if (begun || r.loading > 1 || n < 40) return;
    begun = true;
    void (async () => {
      const at = (stop: number) => (stop - 2 + 8) / 14,
        sdr = await readback(r, post, false, 1),
        out: any = { mid: {} };
      for (const peak of [2, 3, 4]) {
        const hdr = await readback(r, post, true, peak),
          rows = [-6, -5, -4, -3, -2, -1, 0, 0.5, 1, 1.5, 2, 3, 4, 5].map(s => {
            const a = sdr(at(s) + 0.002, 0.4),
              b = hdr(at(s) + 0.002, 0.4);
            return [
              +(0.18 * 2 ** s).toFixed(3),
              +a[1].toFixed(4),
              +b[1].toFixed(4),
              +(((b[1] - a[1]) / a[1]) * 100).toFixed(1),
            ];
          });
        out[`peak ${peak}`] = rows.map(x => x.join('/')).join(' ');
        out.top = { ...out.top, [peak]: +hdr(0.998, 0.4)[1].toFixed(3) };
      }
      const tint = Array.from({ length: 60 }, (_, i) => sdr(0.01 + i / 61, 0.41)).map(
        c => (Math.max(...c) - Math.min(...c)) / Math.max(c[1], 1e-4),
      );
      out.greyTint = +(Math.max(...tint) * 100).toFixed(2) + '%';
      console.log('[lab] ' + JSON.stringify(out));
      done();
    })();
  };
});
