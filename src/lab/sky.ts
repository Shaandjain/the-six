/** lab/sky.html?view=<name>&hour=&doy=&weather=&mode=scene|dome|pano&lod=   Views: the downtown ones plus skyline, west, east, south, up, bloor, front.
 *  town=0 empty plain with the tower only   lamps=1 a street of lamps   bare=1 without the GI and post modules   haze=, glow=, storm=, moon= the knobs of SkyApi   lightning=0..1 a frozen flash   phase=0..1
 *  __strip() draws a whole day into one picture, __mean([6, 13]) compares the CPU light with the panorama: node
 *  tools/shot.mjs "lab/sky.html?weather=cloudy" out.png --size 1360x880 --eval "__strip()" */
import { lab, num, params } from './harness';
import { PRESETS } from '../game/weather';
import type { WeatherName } from '../game/api';
import { addDowntown, VIEWS } from './downtown';
import { WorldMeshBuilder } from '../render/statics';
import { packOct, type Vec3 } from '../core/math';
import { MAT } from '../materials/table';
import { installSky, type SkyApi } from '../sky';
import type { Renderer } from '../render/renderer';
import { elevOf } from '../sky/atmosphere';

const V: Record<string, number[]> = {
  ...VIEWS,
  skyline: [-60, 30, 1500, 0, 190, 0],
  west: [-420, 90, 300, -1400, 330, 300],
  east: [420, 90, 300, 1400, 330, 300],
  south: [60, 120, 700, 60, 330, 1700],
  up: [0, 2, 78, 0, 100, 20],
  moon: [-420, 90, 300, -420, 90, 300],
  bloor: [-700, 14, -2230, -770, 170, 980],
  front: [-505, 2, 738, -770, 250, 980],
};

declare global {
  interface Window {
    __sky?: SkyApi;
    __mods?: Record<string, any>;
    __mean?: (hours?: number[]) => Promise<string[]>;
    __strip?: (hours?: number[]) => Promise<void>;
  }
}

/** Mean radiance of the upper half of the panorama as drawn, next to the CPU photometry (env.skyAvg). Used by the
 *  numeric checks in docs/modules/sky.md. */
async function panoMean(r: Renderer) {
  const N = 1024,
    d = r.gpu.device,
    b = d.createBuffer({ size: N * N * 8, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }),
    e = d.createCommandEncoder();
  e.copyTextureToBuffer({ texture: window.__sky!.textures.pano }, { buffer: b, bytesPerRow: N * 8 }, [N, N]);
  d.queue.submit([e.finish()]);
  await b.mapAsync(GPUMapMode.READ);
  const f = new Float16Array(b.getMappedRange()),
    a = [0, 0, 0],
    h = [0, 0, 0];
  let W = 0;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = ((x + 0.5) / N) * 2 - 1,
        v = ((y + 0.5) / N) * 2 - 1,
        c = 1 - Math.abs(u) - Math.abs(v);
      if (c <= 0) continue;
      const l = Math.hypot(u, v, c),
        w = 1 / l ** 3,
        o = (y * N + x) * 4;
      W += w;
      for (let k = 0; k < 3; k++) {
        a[k] += f[o + k] * w;
        h[k] += (f[o + k] * w * c) / l;
      }
    }
  b.destroy();
  return { mean: a.map(x => x / W) as Vec3, flux: h.map(x => (x / W) * 2 * Math.PI) as Vec3 };
}

lab(async ({ r }) => {
  const sky = (window.__sky = installSky(r));
  sky.haze = num('haze', 1);
  sky.glow = num('glow', 1);
  sky.storm = num('storm', 0);
  sky.moonSize = num('moon', 1.6);
  r.env.weather.lightning = num('lightning', 0);
  r.env.moonPhase = num('phase', 0.82);
  // the mist of the game, which the presets of the harness leave out
  r.env.weather.fog = PRESETS[(params.get('weather') ?? 'clear') as WeatherName]?.fog ?? 0;
  if (!params.has('bare'))
    for (const [m, f] of [
      ['gi', 'installGi'],
      ['post', 'installPost'],
    ])
      try {
        (window.__mods ??= {})[m] = await (await import(/* @vite-ignore */ `/src/${m}/index.ts`))[f](r);
      } catch (e) {
        console.log(`[lab] without ${m}: ${e}`);
      }
  const mode = params.get('mode') ?? 'scene';
  if (mode === 'scene') {
    if (params.get('town') !== '0') await addDowntown(r);
    const b = new WorldMeshBuilder(),
      up = packOct(0, 1, 0),
      q = [
        [-9e3, 9e3],
        [9e3, 9e3],
        [9e3, -9e3],
        [-9e3, -9e3],
      ].map(([x, z]) => b.vert(x, -0.3, z, up, x, z, MAT.asphalt));
    b.quad(q[0], q[1], q[2], q[3]);
    // stand-in for the CN Tower at its true place (tools/city/proj.py): tapered shaft, pod, mast
    const ring = (y0: number, r0: number, y1: number, r1: number) => {
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * 2 * Math.PI,
          c = ((i + 1) / 24) * 2 * Math.PI,
          P = (t: number, R: number, y: number): Vec3 => [-770 + Math.cos(t) * R, y, 980 + Math.sin(t) * R],
          v = [P(c, r0, y0), P(a, r0, y0), P(a, r1, y1), P(c, r1, y1)].map((p, k) =>
            b.vert(...p, packOct(Math.cos(k % 3 ? a : c), 0, Math.sin(k % 3 ? a : c)), 0, p[1], MAT.concrete_road),
          );
        b.quad(v[0], v[1], v[2], v[3]);
      }
    };
    ring(0, 27, 330, 7.5);
    ring(330, 7.5, 342, 22);
    ring(342, 22, 356, 22);
    ring(356, 22, 368, 9);
    ring(368, 5, 446, 4);
    ring(446, 6, 454, 6);
    ring(454, 3, 553, 0.8);
    r.statics.add({ surface: 'world_basic', ...b.build(), hf: true, tag: 'lab' });
    if (params.has('lamps'))
      r.lights.groups.add(
        Array.from({ length: 40 }, (_, i) => ({
          type: 'spot' as const,
          pos: [(i % 2 ? -20 : -2) as number, 8.5, 430 - Math.floor(i / 2) * 32] as Vec3,
          dir: [0, -1, 0] as Vec3,
          color: [1, 0.78, 0.52] as Vec3,
          intensity: 5200,
          radius: 42,
          inner: 0.7,
          outer: 1.35,
          street: true,
        })),
      );
  } else {
    const F = GPUShaderStage.FRAGMENT,
      l = r.gpu.device.createBindGroupLayout({ entries: [{ binding: 0, visibility: F, buffer: {} }] }),
      u = r.gpu.device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }),
      bg = r.gpu.device.createBindGroup({ layout: l, entries: [{ binding: 0, resource: { buffer: u } }] });
    r.gpu.queue.writeBuffer(u, 0, new Float32Array([mode === 'pano' ? 1 : 0, num('lod', 0), 0, 0]));
    const p = r.fullscreen('/src/sky/lab_dome.wgsl', l, ['rgba16float']);
    r.install({
      name: 'lab-dome',
      stage: 'transparent',
      order: 9,
      record: enc => {
        if (!p.pipe) return;
        const rp = enc.beginRenderPass({
          colorAttachments: [{ view: r.targets.hdr.view, loadOp: 'clear', storeOp: 'store' }],
        });
        rp.setPipeline(p.pipe);
        rp.setBindGroup(0, r.globals.group(p.uses));
        rp.setBindGroup(1, bg);
        rp.draw(3);
        rp.end();
      },
    });
  }
  window.__mean = async (hours = [r.env.hour]) => {
    const out: string[] = [],
      L = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    for (const h of hours) {
      r.env.hour = h;
      r.camera.cut = true;
      for (let i = 0; i < 40; i++) r.render(1 / 60);
      const s = r.env.sunE,
        a = r.env.skyAvg,
        m = await panoMean(r);
      out.push(
        `${h.toFixed(2)}h el ${elevOf(r.env.sunDir).toFixed(1)} sunE ${L(s).toPrecision(4)} cpu ${a.map(x => x.toPrecision(3))} gpu ${m.mean.map(x => x.toPrecision(3))} ratio ${m.mean.map((x, i) => (a[i] / x).toFixed(3))} Esky ${L(m.flux).toPrecision(3)}`,
      );
    }
    return out;
  };
  window.__strip = async (hours = [0.5, 4.5, 5.4, 6.2, 8, 11, 14, 17.5, 20.2, 21, 21.7, 23]) => {
    const c = window.__lab!.canvas,
      w = Math.floor(innerWidth / 4),
      h = Math.round((w * c.height) / c.width),
      s = document.createElement('canvas'),
      g = s.getContext('2d')!;
    s.width = w * 4;
    s.height = h * Math.ceil(hours.length / 4);
    s.style.cssText = 'position:fixed;left:0;top:0';
    document.body.append(s);
    g.font = '13px sans-serif';
    g.imageSmoothingQuality = 'high';
    for (const [i, hour] of hours.entries()) {
      r.env.hour = hour;
      r.camera.cut = true;
      window.__mods?.gi?.probes?.reset();
      for (let k = 0; k < 40; k++) {
        if (k % 4 === 3) await r.gpu.queue.onSubmittedWorkDone();
        r.render(1 / 60);
      }
      g.drawImage(c, (i % 4) * w, Math.floor(i / 4) * h, w, h);
      g.fillStyle = '#fff';
      g.fillText(`${hour} h`, (i % 4) * w + 6, Math.floor(i / 4) * h + 16);
    }
  };
  const v = V[params.get('view') ?? 'skyline'] ?? V.skyline;
  r.camera.pos = [v[0], v[1], v[2]];
  r.camera.target = [v[3], v[4], v[5]];
  if (params.get('view') === 'moon') {
    r.env.update(0);
    const q = r.env.moonDir;
    r.camera.target = [v[0] + q[0], v[1] + q[1], v[2] + q[2]];
  }
});
