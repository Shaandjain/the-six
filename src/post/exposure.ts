import type { Renderer } from '../render/renderer';
import { clamp, damp, lerp, smoothstep, v3, type Vec3 } from '../core/math';
import { bg, bgl, COMP } from './kit';

const LUM: Vec3 = [0.2126, 0.7152, 0.0722],
  BINS = 128,
  WORDS = BINS + 1;

/** Automatic exposure. The anchor is an incident-light reading: what an 18% grey card in the open would measure under
 *  tonight's or today's light, taken from the photometry in r.env. It keeps snow white and black asphalt black. The
 *  histogram then moves the exposure away from the anchor by a damped amount, so shade, tunnels and deep canyons open
 *  up the way a camera on auto does, without ever turning night into day. */
export function createExposure(r: Renderer, params: GPUBuffer) {
  const d = r.gpu.device,
    l = bgl(d, COMP, 'f d sb ub'),
    pipe = r.compute('/src/post/histogram.wgsl', [l]);
  const buf = d.createBuffer({
    label: 'histogram',
    size: WORDS * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
  });
  let pool: GPUBuffer[] = [],
    g: GPUBindGroup,
    made = 0,
    epoch = 0;
  let metered = NaN,
    fresh = false,
    snap = true,
    eye = 0,
    last = performance.now(),
    pending: { epoch: number; b: GPUBuffer }[] = [];
  const api = {
    /** seconds to adapt by 63%: going darker is slow, coming out into light is quick */
    toDark: 1.1,
    toLight: 0.32,
    /** how far the meter moves the exposure away from the anchor, as a share of what it reads, and at most how many
     *  stops */
    open: 0.84,
    close: 0.45,
    maxOpen: 6,
    maxClose: 1.6,
    /** stops over a plain grey-card exposure in bright daylight and in the dark */
    day: 0.85,
    night: -2.3,
    /** last readings, log2 scene units */
    meter: 0,
    anchor: 0,
    target: 0,
    /** metres to whatever is at the autofocus point */
    distance: 10,
    resize() {
      g = bg(d, l, r.targets.hdr, r.targets.depth, buf, params);
    },
    update(dt: number) {
      const now = performance.now(),
        real = clamp((now - last) / 1000, 0, 0.1),
        e = r.env,
        X = r.exposure;
      last = now;
      if (r.camera.cut) {
        snap = true;
        fresh = false;
        epoch++;
      }
      const sun = v3.dot(e.lightE, LUM) * Math.max(0.12, e.lightDir[1]),
        sky = v3.dot(e.skyAvg, LUM) * Math.PI;
      const card = ((sun + sky) * 0.18) / Math.PI + 0.03 * e.streetLights,
        was = api.anchor;
      api.anchor = Math.log2(Math.max(card, 1e-4));
      // a cut may also change the hour: until the first reading of the new scene, keep the old one's distance from the
      // anchor, not its brightness
      if (snap && !fresh) metered += api.anchor - was;
      const m = Number.isFinite(metered) ? metered - api.anchor : 0;
      api.meter = metered;
      const shift =
        m > 0
          ? Math.min(api.maxClose, m * lerp(api.close, 0.12, e.weather.snow))
          : -Math.min(api.maxOpen, -m * api.open); // snow is meant to be white: do not dim for it
      const L = api.anchor + shift;
      X.ev = L + Math.log2(100 / 0.125);
      // what looks "right" falls with the light: a cloudy noon like a sunny one, blue hour more than one stop under
      // them, a lamp-lit street two
      const key = Math.log2(0.18) + lerp(api.night, api.day, smoothstep(-2, 15, X.ev));
      api.target = key - L;
      if (!X.auto) {
        eye = Math.log2(Math.max(X.value, 1e-9)) - X.comp;
        return;
      }
      eye = snap
        ? api.target
        : damp(eye, api.target, 1 / (api.target > eye ? api.toDark : api.toLight), dt > 1e-3 ? dt : real);
      if (fresh) snap = false;
      X.value = 2 ** (eye + X.comp);
    },
    /** `rest` = other work for the same compute pass */
    record(enc: GPUCommandEncoder, rest: (c: GPUComputePassEncoder) => void) {
      const b =
        pipe.pipe &&
        (pool.pop() ??
          (made < 5
            ? (made++,
              d.createBuffer({
                label: 'histogram-read',
                size: WORDS * 4,
                usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
              }))
            : undefined));
      if (b) enc.clearBuffer(buf);
      const c = enc.beginComputePass({ label: 'exposure', ...r.prof.ts('exposure') });
      if (b) {
        c.setPipeline(pipe.pipe!);
        c.setBindGroup(0, r.globals.group(pipe.uses));
        c.setBindGroup(1, g);
        c.dispatchWorkgroups(Math.ceil(r.targets.w / 40), Math.ceil(r.targets.h / 40));
      }
      rest(c);
      c.end();
      if (!b) return;
      enc.copyBufferToBuffer(buf, 0, b, 0, WORDS * 4);
      pending.push({ epoch, b });
      queueMicrotask(() => {
        for (const p of pending.splice(0))
          p.b.mapAsync(GPUMapMode.READ).then(
            () => {
              const h = new Uint32Array(p.b.getMappedRange()),
                m = meter(h.subarray(0, BINS));
              api.distance = h[BINS] / 100;
              p.b.unmap();
              pool.push(p.b);
              if (p.epoch === epoch && Number.isFinite(m)) {
                metered = m;
                fresh = true;
              }
            },
            () => {},
          );
      });
    },
    dispose() {
      buf.destroy();
      for (const b of pool) b.destroy();
    },
  };
  return api;
}

/** Mean log2 luminance between the 35th and 96th percentile: ignores tyres and deep shadow at one end, lamps and glints
 *  at the other. */
export function meter(h: Uint32Array): number {
  let t = 0;
  for (const x of h) t += x;
  if (!t) return NaN;
  const lo = t * 0.35,
    hi = t * 0.96;
  let a = 0,
    s = 0,
    n = 0;
  for (let i = 0; i < h.length; i++) {
    const k = Math.max(0, Math.min(a + h[i], hi) - Math.max(a, lo));
    a += h[i];
    s += k * ((i * 26) / 127 - 15);
    n += k;
  }
  return s / n;
}
