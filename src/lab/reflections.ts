/** lab/reflections.html?set=balls|paint|wet&view=&hour=&weather=   Lab city with test shapes on Bay Street, sky, GI and post.
 *  ref=N   show the brute-force result after 2N rays per pixel     err=N  print and draw the difference between the filtered result and that
 *  drive=30  move the camera down the street at that many m/s       off=REFLECTIONS  sky lobe only */
import { lab, num, params } from './harness';
import { installGi } from '../gi';
import { addTown } from '../gi/lab/town';
import { installReflections } from '../reflections';
import { addSet } from '../reflections/lab/sets';
import { compare, heat } from '../reflections/lab/compare';
import type { Vec3 } from '../core/math';

lab(async ({ r }) => {
  const town = await addTown(r);
  for (const [m, f] of [
    ['sky', 'installSky'],
    ['post', 'installPost'],
  ])
    if (!params.has('bare'))
      try {
        r.modules[m] = await (await import(/* @vite-ignore */ `/src/${m}/index.ts`))[f](r);
      } catch (e) {
        console.log(`[lab] without ${m}: ${e}`);
      }
  r.modules.gi = installGi(r);
  const api = (r.modules.reflections = installReflections(r)),
    v = addSet(r, params.get('set') ?? 'balls', params.get('view') ?? '');
  r.camera.pos = v.slice(0, 3) as Vec3;
  r.camera.target = v.slice(3) as Vec3;
  if (params.has('ref')) {
    api.reference().on = true;
    r.toggles &= ~64;
  }
  const kmh = num('drive', 0),
    step = (dt: number) => {
      if (params.get('set') === 'paint') r.frame.set('carPos', -12, 0, 396, 0);
      town.step(params.has('traffic') ? dt : 0);
      if (kmh) {
        const k = kmh * dt;
        r.camera.pos = [r.camera.pos[0], r.camera.pos[1], r.camera.pos[2] - k];
        r.camera.target = [r.camera.target[0], r.camera.target[1], r.camera.target[2] - k];
      }
    };
  if (params.has('err')) {
    const render = r.render.bind(r),
      draw = () => {
        step(0);
        render(1 / 60);
      };
    r.track(
      (async () => {
        while (r.loading > 1 || !r.targets) await new Promise(f => setTimeout(f, 20));
        r.render = () => {};
        heat(await compare(r, api, num('err', 128), draw));
        r.render = render;
      })(),
    );
  }
  return step;
});
