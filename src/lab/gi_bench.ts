import { lab, params } from './harness';
import { addDowntown, VIEWS } from './downtown';
import { installGi } from '../gi';
import { group, layout } from '../gi/util';
import { bench, readback, report } from '../gi/lab/measure';

lab(async ({ r }) => {
  await addDowntown(r);
  installGi(r);
  const v = VIEWS[params.get('view') ?? 'bay_north'] ?? VIEWS.bay_north;
  r.camera.pos = [v[0], v[1], v[2]];
  r.camera.target = [v[3], v[4], v[5]];
  const d = r.gpu.device,
    l = layout(d, 's:rgba16float d x'),
    mk = (RAYS: number, LOD: number, HF_STEPS = 64, COH = 'vec2u(1u, 1u)') =>
      r.compute('/src/gi/lab/bench.wgsl', [l], { RAYS, LOD: LOD + '.', HF_STEPS, COH }),
    P = {
      none: mk(0, 128),
      ray1: mk(1, 128),
      ray4: mk(4, 128),
      coh8x8: mk(4, 128, 64, 'vec2u(8u, 8u)'),
      coh32: mk(4, 128, 64, 'vec2u(32u, 32u)'),
    },
    count = r.compute('/src/gi/lab/bench.wgsl', [l], {
      RAYS: 4,
      LOD: '128.',
      HF_STEPS: 64,
      HF_COUNT: true,
      COH: 'vec2u(1u, 1u)',
    });
  let bg: GPUBindGroup,
    p = P.none;
  r.install({
    name: 'bench',
    stage: 'transparent',
    order: 60,
    resize: () => {
      bg = group(d, l, r.targets.hdr.view, r.targets.depth.view, r.targets.gNormal.view);
    },
    record: enc => {
      if (!p.pipe) return;
      const cp = enc.beginComputePass();
      cp.setPipeline(p.pipe);
      cp.setBindGroup(0, r.globals.group(p.uses));
      cp.setBindGroup(1, bg);
      cp.dispatchWorkgroups(Math.ceil(r.targets.w / 8), Math.ceil(r.targets.h / 8));
      cp.end();
    },
  });
  let done = false;
  r.track(
    new Promise<void>(f => {
      const i = setInterval(() => {
        if (done) {
          clearInterval(i);
          f();
        }
      }, 50);
    }),
  );
  return (_, n) => {
    if (n === 5)
      void (async () => {
        while (r.loading > 1) await new Promise(f => setTimeout(f, 20));
        p = count;
        r.render(1 / 60);
        const c = await readback(r, r.targets.hdr.tex);
        let s = 0,
          k = 0,
          mx = 0;
        const hist = new Array(8).fill(0);
        for (let i = 0; i < c.length; i += 4)
          if (c[i] > 0) {
            s += c[i];
            k++;
            mx = Math.max(mx, c[i]);
            hist[Math.min(7, Math.floor(c[i] / 9))]++;
          }
        console.log(
          `[lab] steps mean ${(s / k).toFixed(1)} max ${mx} hist/9 ${hist.map(x => (x / k).toFixed(2)).join(' ')}`,
        );
      })()
        .then(() =>
          bench(
            r,
            Object.fromEntries(
              Object.entries(P).map(([k, x]) => [
                k,
                () => {
                  p = x;
                },
              ]),
            ),
          ),
        )
        .then(b => {
          report(params.get('view') ?? 'bay_north', b);
          done = true;
        });
  };
});
