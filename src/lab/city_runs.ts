/** Endurance tests of the streamer, used by lab/city.html: ?run=... drives the camera along the streets, ?tour=N jumps
 *  between POIs. Results in window.__run. */
import type { Vec3 } from '../core/math';
import type { Ctx } from '../game/api';
import type { City } from '../city/index';

const now = () => performance.now(),
  pc = (a: number[], p: number) => {
    const s = [...a].sort((x, y) => x - y);
    return +(s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? 0).toFixed(2);
  },
  nap = (ms: number) => new Promise(f => setTimeout(f, ms));

const memory = (ctx: Ctx, city: City) => ({
  staticMB: +(ctx.r.statics.bytes / 1e6).toFixed(1),
  statics: ctx.r.statics.list.size,
  instances: ctx.r.instances.numActive,
  blocks: ctx.r.instances.blocks.size,
  plants: ctx.r.modules.vegetation?.stats.plants ?? 0,
  solids: city.stream.stats.solids,
  near: city.stream.stats.near,
  lod: city.stream.stats.lod,
  heapMB: +(
    ((performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0) / 1e6
  ).toFixed(1),
});

/** Main-thread time of a whole frame: a message posted at its start arrives when it is over. */
function clock() {
  const c = new MessageChannel();
  let t0 = 0,
    last = 0;
  c.port1.onmessage = () => {
    last = now() - t0;
  };
  return {
    start() {
      t0 = now();
      c.port2.postMessage(0);
    },
    get last() {
      return last;
    },
  };
}

/** legs: POI ids or x,z separated by ; */
export function drive(ctx: Ctx, city: City, spec: string, kmh: number, show: (p: Float32Array) => void) {
  const stops = spec
      .split(';')
      .map(s => city.poi(s)?.pos ?? (([x, z]) => [x, city.ground(x, z).y, z] as Vec3)(s.split(',').map(Number))),
    pts: number[] = [];
  for (let i = 0; i + 1 < stops.length; i++) {
    const r = city.route(stops[i], stops[i + 1]);
    if (!r) {
      console.error(`[lab] no route ${spec} leg ${i}`);
      continue;
    }
    pts.push(...r.pts);
  }
  const P = Float32Array.from(pts),
    n = P.length / 3;
  show(P);
  const c = ctx.r.camera,
    tick = clock(),
    log = {
      dt: [] as number[],
      cpu: [] as number[],
      pump: [] as number[],
      hf: [] as number[],
      gpu: [] as number[],
      hitches: [] as string[],
      holes: 0,
      mem: [] as unknown[],
    };
  let k = 0,
    f = 0,
    s = 0,
    done!: () => void,
    t0 = 0;
  ctx.r.track(new Promise<void>(q => (done = q)));
  let dir: Vec3 = [0, 0, -1];
  if (n < 2) {
    done();
    return () => {};
  }
  const mark = () => log.mem.push({ km: +(s / 1000).toFixed(1), ...memory(ctx, city) }),
    Q = (a: number[]) => ({ p50: pc(a, 0.5), p95: pc(a, 0.95), p99: pc(a, 0.99), max: pc(a, 1) });
  // can be read at any time, also before the end
  Object.defineProperty(window, '__run', {
    configurable: true,
    get: () => ({
      km: +(s / 1000).toFixed(2),
      frames: log.dt.length,
      frame: Q(log.dt),
      over25ms: log.dt.filter(x => x > 25).length,
      cpu: Q(log.cpu),
      pump: Q(log.pump),
      gpuClipmap: Q(log.hf),
      gpu: Q(log.gpu),
      notReady: log.holes,
      worst: city.stream.worst,
      hitches: log.hitches,
      mem: log.mem,
    }),
  });
  return (dt: number) => {
    if (k >= n - 1) return;
    const S = city.stream;
    if (t0) {
      const gap = now() - t0;
      log.dt.push(gap);
      log.cpu.push(tick.last);
      log.pump.push(S.stats.ms);
      const g = ctx.r.prof.ms;
      log.hf.push(g.heightfield ?? 0);
      log.gpu.push(Object.values(g).reduce((x, y) => x + y, 0));
      if ((gap > 25 || tick.last > 8 || S.stats.ms > 3) && log.hitches.length < 40)
        log.hitches.push(
          `${(s / 1000).toFixed(2)} km: frame ${gap.toFixed(0)}, cpu ${tick.last.toFixed(1)}, pump ${S.stats.ms.toFixed(1)} [${S.did.join(' ')}]`,
        );
    } else {
      S.stats.maxMs = 0;
      for (const q in S.worst) delete S.worst[q];
    }
    t0 = now();
    tick.start();
    if (!city.ready) log.holes++;
    let d = (kmh / 3.6) * dt;
    const before = Math.floor(s / 2000);
    s += d;
    if (!log.mem.length || Math.floor(s / 2000) !== before) mark();
    while (k < n - 1) {
      const o = k * 3,
        L = Math.hypot(P[o + 3] - P[o], P[o + 4] - P[o + 1], P[o + 5] - P[o + 2]);
      if (f + d <= L) {
        f += d;
        const t = L ? f / L : 0,
          w = Math.min(1, dt * 6);
        dir = [dir[0] + ((P[o + 3] - P[o]) / L - dir[0]) * w, 0, dir[2] + ((P[o + 5] - P[o + 2]) / L - dir[2]) * w];
        c.pos = [
          P[o] + (P[o + 3] - P[o]) * t,
          P[o + 1] + (P[o + 4] - P[o + 1]) * t + 1.25,
          P[o + 2] + (P[o + 5] - P[o + 2]) * t,
        ];
        c.target = [c.pos[0] + dir[0] * 10, c.pos[1] - 0.2, c.pos[2] + dir[2] * 10];
        break;
      }
      d -= L - f;
      f = 0;
      k++;
    }
    if (k >= n - 1) {
      mark();
      done();
    }
  };
}

/** Jumps through N POIs, waits for each to be complete, then returns to the first and compares memory. */
export async function tour(ctx: Ctx, city: City, count: number, stand: (p: Vec3, yaw: number) => void) {
  let done!: () => void;
  const { r } = ctx,
    busy = new Promise<void>(q => (done = q)),
    list = city.pois.slice(0, count),
    rows: unknown[] = [];
  r.track(busy);
  for (const p of [...list, list[0], list[0]]) {
    const t = now();
    ctx.player.control = 0;
    await city.prefetch(p.pos);
    stand(p.pos, p.yaw);
    ctx.player.control = 1;
    const loaded = now() - t;
    await nap(60);
    while (r.loading > 1) await nap(20);
    rows.push({
      id: p.id,
      ms: Math.round(loaded),
      full: Math.round(now() - t),
      ground: +(city.ground(p.pos[0], p.pos[2], p.pos[1]).y - p.pos[1]).toFixed(2),
      ...memory(ctx, city),
    });
  }
  await nap(4500);
  (window as unknown as { __run: unknown }).__run = {
    rows,
    end: memory(ctx, city),
    worst: city.stream.worst,
    stats: city.stream.stats,
  };
  done();
}
