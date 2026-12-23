/** lab/gi.html?view=&hour=&weather=  Lab city with GI, sky and post. Views: those of town.html plus car, canopy.
 *  ref=N    show the path-traced reference after N samples        traffic=1  cars drive        bare=1  without the sky and post modules
 *  split=1  left half without GI                                 trees=1    two rows of maples along Bay Street
 *  Tests, each prints one line and covers the page with a map of the error:
 *  err=N    real-time result against N samples of the reference. Add off=AO to leave out occlusion by things too small for the height clipmap
 *  move=S   drive to the view at S m/s, then compare the last moving frame with the settled picture. Add traffic=1 for trails behind cars
 *  bench=1  milliseconds per frame, measured by leaving out one step at a time (run with --perf)
 *  furnace=1  white world under a uniform sky, prints how far the result is from 1
 *  To find where an error comes from: world=1 pixels lit by the world probes alone, bounces=0 the reference reads world
 *  probes at its first hit, boxes=0 no cars in either */
import { lab, num, params } from './harness';
import { VIEWS } from './downtown';
import { installGi } from '../gi';
import { compare, furnace, heatmap, motion, pct, type Draw } from '../gi/lab/checks';
import { bench, report } from '../gi/lab/measure';
import { addTown } from '../gi/lab/town';
import type { Vec3 } from '../core/math';
import { TOGGLE } from '../render/frame';

/** close-ups for things the street views do not show */
const MORE: Record<string, number[]> = {
  car: [-5.5, 1.5, 404, -9.5, 0.4, 395],
  canopy: [-20.5, 1.7, 408, -27.5, 3, 396],
};

lab(async ({ r }) => {
  const white = params.has('furnace'),
    town = await addTown(r),
    view = params.get('view') ?? 'bay_north';
  if (!params.has('bare') && !white)
    for (const [m, f] of [
      ['sky', 'installSky'],
      ['post', 'installPost'],
    ])
      try {
        await (await import(/* @vite-ignore */ `/src/${m}/index.ts`))[f](r);
      } catch (e) {
        console.log(`[lab] without ${m}: ${e}`);
      }
  const gi = installGi(r, { furnace: white }),
    v = MORE[view] ?? VIEWS[view as 'bay_north'],
    boxes = num('boxes', 1) > 0;
  Object.assign(window, { __gi: gi, __town: town });
  if (params.has('split')) r.toggles |= TOGGLE.SPLIT_GI;
  r.camera.pos = v.slice(0, 3) as Vec3;
  r.camera.target = v.slice(3) as Vec3;
  gi.gather.worldOnly = params.has('world');
  gi.gather.boxes = boxes;
  if (params.has('ref') || params.has('err')) {
    const ref = gi.reference();
    ref.boxes = boxes;
    ref.bounces = num('bounces', 12);
    if (params.has('ref')) {
      ref.on = true;
      r.toggles &= ~(TOGGLE.TAA | TOGGLE.AO);
    }
  }
  if (params.has('trees')) {
    const tp: number[] = [];
    for (let z = 300; z < 412; z += 9) for (const x of [-6.2, -21.6]) tp.push(x, 0.15, z, 11, 4);
    const t = new Float32Array(tp);
    (await (await import('../vegetation')).installVegetation(r)).place('lab', new Uint8Array(tp.length / 5), t);
    gi.trees.place('lab', t);
  }
  if (white)
    r.install({
      name: 'furnace',
      stage: 'upload',
      update: () => {
        r.env.skyAvg = [1, 1, 1];
      },
    });
  const step = (dt: number) => town.step(params.has('traffic') ? dt : 0);
  if (!['furnace', 'err', 'move', 'bench'].some(k => params.has(k))) return step;
  // Tests draw their own frames: silence the page's loop (cars too, or they would drive on and push their boxes twice)
  // and count as loading until they are done.
  let busy = true;
  const render = r.render.bind(r),
    draw: Draw = (dt = 0) => {
      step(dt);
      render(1 / 60);
    },
    say = (s: string) => console.log(`[lab] ${view} ${r.env.hour}h ${params.get('weather') ?? 'clear'}: ${s}`);
  const run = async () => {
    while (r.loading > 1 || !r.targets) await new Promise(f => setTimeout(f, 20));
    r.render = () => {};
    if (white) say(await furnace(r, gi, draw));
    else if (params.has('bench')) {
      const G = ['place', 'trace', 'project', 'filter', 'search', 'settle', 'resolve'],
        W = ['publish', 'trace', 'blend'],
        pick =
          (g: string[], w: string[], on = true) =>
          () => {
            gi.gather.settled = 8;
            for (const n of ['gi', 'gi-world']) r.pass(n)!.enabled = on;
            for (const [api, l] of [
              [gi.gather, g],
              [gi.probes, w],
            ] as const) {
              api.skip.clear();
              l.forEach(k => api.skip.add(k));
            }
          };
      r.render = render;
      const b = await bench(
        r,
        {
          all: pick([], []),
          none: pick([], [], false),
          ...Object.fromEntries(G.map(k => [k, pick([k], [])])),
          ...Object.fromEntries(W.map(k => ['world ' + k, pick([], [k])])),
          'half the rays': () => {
            pick([], [])();
            gi.gather.settled = 1e9;
          },
        },
        step,
      );
      pick([], [])();
      gi.gather.settled = 8;
      report(
        `${view}: whole module ${(b.all - b.none).toFixed(2)} ms, of which`,
        Object.fromEntries(
          Object.keys(b)
            .slice(2)
            .map(k => [k, Math.abs(b.all - b[k])]),
        ),
      );
    } else {
      const e = params.has('move')
        ? await motion(r, num('move', 30), num('n', 90), draw)
        : await compare(r, gi, num('err', 96), draw);
      say(pct(e));
      heatmap(e);
    }
    r.render = render;
    busy = false;
  };
  r.track(run());
  return dt => {
    if (!busy) step(dt);
  };
});
