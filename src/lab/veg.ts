import { lab, num, params, WEATHER } from './harness';
import { packOct } from '../core/math';
import { hash2 } from '../core/rng';
import { WorldMeshBuilder } from '../render/statics';
import { residentialStreet } from './veg_street';
import { MAT } from '../materials/table';
import { installVegetation, type VegetationApi } from '../vegetation';
import { SPECIES, SPECIES_INDEX } from '../vegetation/species';
import type { Renderer } from '../render/renderer';

/** ?scene=species (four sizes of ?sp=name) | lineup (every species) | street (residential street) | wood (the Don
 *  Valley from a bridge: a road through 100 000 trees) */
const up = packOct(0, 1, 0);

/** Averages many jittered frames with time standing still: clean stills without the post module. */
function accumulate(r: Renderer) {
  const d = r.gpu.device,
    l = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: {} }] }),
    mix: GPUBlendComponent = { srcFactor: 'constant', dstFactor: 'one-minus-constant' };
  const add = r.fullscreen('/src/render/blit.wgsl', l, [{ format: 'rgba16float', blend: { color: mix, alpha: mix } }]),
    out = r.fullscreen('/src/render/blit.wgsl', l, ['rgba16float']);
  let acc: GPUTexture,
    a: GPUBindGroup,
    b: GPUBindGroup,
    n = 0;
  r.install({
    name: 'taa',
    stage: 'taa',
    resize: () => {
      const T = r.targets;
      acc?.destroy();
      acc = d.createTexture({
        size: [T.w, T.h],
        format: 'rgba16float',
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      });
      a = d.createBindGroup({ layout: l, entries: [{ binding: 0, resource: T.hdr.view }] });
      b = d.createBindGroup({ layout: l, entries: [{ binding: 0, resource: acc.createView() }] });
      n = 0;
    },
    update: () => {
      r.env.seconds = num('t', 20);
    },
    record: enc => {
      if (!add.pipe || !out.pipe) return;
      n = r.loading ? 0 : n + 1;
      const k = 1 / Math.max(1, n);
      for (const [p, g, v, load] of [
        [add, a, acc.createView(), 'load'],
        [out, b, r.targets.resolved.view, 'clear'],
      ] as const) {
        const rp = enc.beginRenderPass({ colorAttachments: [{ view: v, loadOp: load, storeOp: 'store' }] });
        rp.setPipeline(p.pipe!);
        rp.setBlendConstant([k, k, k, k]);
        rp.setBindGroup(0, r.globals.group(p.uses));
        rp.setBindGroup(1, g);
        rp.draw(3);
        rp.end();
      }
    },
  });
}

/** Other render modules, so that plants are judged in the light of the real game. ?without=gi,post leaves some out */
const MODS = import.meta.glob(['../materials/index.ts', '../sky/index.ts', '../gi/index.ts', '../post/index.ts']);

async function modules(r: Renderer) {
  const skip = new Set((params.get('without') ?? '').split(','));
  for (const [k, f] of [
    ['materials', 'installMaterials'],
    ['sky', 'installSky'],
    ['gi', 'installGi'],
    ['post', 'installPost'],
  ]) {
    const m = MODS[`../${k}/index.ts`];
    if (!m || skip.has(k)) continue;
    try {
      const x: any = await m();
      if (x[f]) r.modules[k] = await x[f](r);
    } catch (e) {
      console.warn(`[veg lab] without ${k}: ${(e as Error).message}`);
      skip.add(k);
    }
  }
  if (skip.has('post') && num('acc', 1)) accumulate(r);
}

function ground(
  b: WorldMeshBuilder,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  y: number,
  mat: number,
  extra = 0,
) {
  const g = [
    [x0, z1],
    [x1, z1],
    [x1, z0],
    [x0, z0],
  ].map(([x, z]) => b.vert(x, y, z, up, x, z, mat, extra));
  b.quad(g[0], g[1], g[2], g[3]);
}

const sizeOf = (name: string, dbh: number): [number, number] => {
  const s = SPECIES[SPECIES_INDEX[name]],
    [a, b, c, d] = s.allo;
  return s.kind ? [s.h, s.crown / 2] : [1.3 + a * (1 - Math.exp(-b * dbh)), (c * dbh ** d) / 2];
};

lab(async ({ r }) => {
  await modules(r);
  const ctx: any = {},
    veg: VegetationApi = await installVegetation(r, ctx),
    scene = params.get('scene') ?? 'species',
    b = new WorldMeshBuilder(),
    sp: number[] = [],
    tp: number[] = [];
  const plant = (name: string, x: number, z: number, h: number, cr: number, y = 0.15) => {
    sp.push(SPECIES_INDEX[name]);
    tp.push(x, y, z, h, cr);
  };
  if (scene === 'species') {
    const name = params.get('sp') ?? 'norway_maple';
    ground(b, -400, -400, 400, 400, 0.15, MAT.grass);
    ground(b, -400, 6, 400, 14, 0.152, MAT.asphalt);
    const D = params.get('dbh')?.split(',').map(Number) ??
      {
        crabapple: [6, 13, 20, 30],
        cherry: [6, 14, 24, 36],
        ivory_silk_lilac: [5, 9, 14, 20],
        white_cedar: [5, 9, 15, 24],
      }[name] ?? [9, 24, 42, 60];
    let x = 0;
    const S = D.map(k => sizeOf(name, k)),
      W = S.reduce((s, [, c]) => s + c * 2 + 1.5, 0);
    S.forEach(([h, c]) => {
      x += c + 0.75;
      plant(name, x - W / 2, 0, h, c);
      x += c + 0.75;
    });
    const H = Math.max(...S.map(s => s[0]));
    r.camera.pos = [0, 1.65, Math.max(W * 0.62, H * 1.35)];
    r.camera.target = [0, H * 0.46, 0];
  } else if (scene === 'lineup') {
    ground(b, -400, -400, 400, 400, 0.15, MAT.grass);
    let x = -84;
    for (const s of SPECIES) {
      const [h, c] = s.kind
        ? [s.h, s.crown / 2]
        : sizeOf(
            s.name,
            s.name === 'silver_maple'
              ? 55
              : ['crabapple', 'cherry', 'ivory_silk_lilac', 'white_cedar'].includes(s.name)
                ? 18
                : 36,
          );
      x += c + 0.6;
      plant(s.name, x, 0, h, c);
      x += c + 0.6;
    }
    r.camera.pos = [0, 1.65, 62];
    r.camera.target = [0, 7, 0];
  } else if (scene === 'street') {
    const S = await residentialStreet(r);
    ctx.city = { data: { buildings: S.records }, ground: () => ({ y: 0.13 }) };
    ctx.physics = { ray: S.ray };
    S.plant((name, x, z, dbh) => plant(name, x, z, ...sizeOf(name, dbh), 0));
    r.camera.pos = [-70, 1.25, 1.9];
    r.camera.target = [0, 2.6, 0.6];
  } else if (scene === 'wood') {
    ground(b, -1300, -1300, 1300, 1300, 0.15, MAT.grass);
    ground(b, -12, -1300, 12, 1300, 0.152, MAT.asphalt);
    const kinds = ['silver_maple', 'norway_maple', 'oak', 'ash', 'elm', 'birch', 'white_cedar', 'white_pine'],
      u = (h: number, s: number) => ((h >>> s) & 255) / 255;
    for (let i = 0; i < 380; i++)
      for (let k = 0; k < 275; k++) {
        const h = hash2(i, k),
          x = (i - 190 + u(h, 0)) * 6.7,
          z = (k - 137 + u(h, 8)) * 6.7;
        if (Math.abs(x) > 17)
          plant(kinds[Math.min(7, Math.floor(u(h, 16) ** 1.3 * 8))], x, z, 11 + u(h, 24) * 8, 3.2 + u(h, 4) * 1.6);
      }
    r.camera.pos = [6, 40, 300];
    r.camera.target = [0, 12, 0];
  }
  if (b.n) r.statics.add({ surface: 'world_basic', ...b.build(), hf: true, tag: 'ground' });
  veg.farScale = num('imp', veg.farScale);
  veg.fullDist = num('full', veg.fullDist);
  veg.place('lab', sp, new Float32Array(tp));
  Object.assign(window, {
    __bench: (n?: number, setups?: string[]) => bench(r, veg, n, setups),
    __sheet: (list: Shot[], cols = 2) => sheet(r, veg, list, cols),
    __match: () =>
      match(
        r,
        veg,
        sp.map((s, i) => ({ name: SPECIES[s].name, x: tp[i * 5], h: tp[i * 5 + 3], c: tp[i * 5 + 4] })),
      ),
  });
});

/** GPU time of the passes that draw plants, for several set-ups taken in turns: __bench(6, ['', 'veg.on = false',
 *  'veg.ground.grass = 0', 'mute(1)']). The second one is what the others are compared with. mute(view, ...slots)
 *  leaves draw lists out (all of the view without slots); views and slots as in cull.wgsl. The fast tenth of the
 *  samples counts, the rest was slowed down by other programs.
 *  node tools/shot.mjs "lab/veg.html?scene=street&acc=0" out.png --perf --eval "__bench()" */
const SLOTS = 13;

async function bench(r: Renderer, veg: VegetationApi, rounds = 6, setups = ['', 'veg.on = false']) {
  const G = veg.ground,
    { on, cardShadows, fullDist, farScale } = veg,
    lawn = [G.grass, G.leaves],
    P = ['veg-cull', 'veg-ground', 'shadow', 'gbuffer'],
    S = setups.map(() => P.map(() => [] as number[])),
    ms = r.prof.ms,
    to = r.camera.target,
    list: string[] = [];
  const lists = veg as unknown as { args: GPUBuffer; args0: GPUBuffer },
    full = await read(r, lists.args0),
    now = full.slice(),
    send = () => r.gpu.queue.writeBuffer(lists.args0, 0, now),
    mute = (view: number, ...slots: number[]) => {
      for (let s = 0; s < SLOTS; s++) if (!slots.length || slots.includes(s)) now[(view * SLOTS + s) * 5] = 0;
      send();
    };
  const frames = async (n: number) => {
      for (let i = 0; i < n; i++) {
        r.camera.target = to;
        r.render(1 / 60);
      }
      await r.gpu.queue.onSubmittedWorkDone();
      for (let w = 0; w < 60 && ms.gbuffer === undefined; w++) await new Promise(f => setTimeout(f, 1));
    },
    usual = () => {
      Object.assign(veg, { on, cardShadows, fullDist, farScale });
      [G.grass, G.leaves] = lawn;
      now.set(full);
      send();
    };
  // entries in the draw lists: picture | three cascades | cube
  const drawn = async () => {
    const u = await read(r, lists.args);
    return [0, 1, 2, 3, 5]
      .map(v => Array.from({ length: SLOTS }, (_, s) => u[(v * SLOTS + s) * 5 + 1]).join(' '))
      .join(' | ');
  };
  for (let k = 0; k < rounds; k++)
    for (const [i, js] of setups.entries()) {
      usual();
      new Function('r', 'veg', 'mute', js)(r, veg, mute);
      await frames(4);
      if (!k) list.push(await drawn());
      for (let q = 0; q < 14; q++) {
        for (const n in ms) delete ms[n];
        await frames(3);
        P.forEach((n, p) => S[i][p].push(ms[n] ?? 0));
      }
    }
  usual();
  const low = S.map(s => s.map(a => a.sort((x, y) => x - y)[Math.floor(a.length * 0.12)])),
    sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  return (
    `jobs ${veg.stats.jobs}\n` +
    setups
      .map(
        (js, i) =>
          `  ${(sum(low[i]) - sum(low[1])).toFixed(2)} ms  ${P.map((n, p) => `${n} ${low[i][p].toFixed(2)}`).join(' ')}  ${js || 'as is'}  ${i && list[i] === list[0] ? '' : `[${list[i]}]`}`,
      )
      .join('\n')
  );
}

async function read(r: Renderer, a: GPUBuffer) {
  const d = r.gpu.device,
    b = d.createBuffer({ size: a.size, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }),
    e = d.createCommandEncoder();
  e.copyBufferToBuffer(a, 0, b, 0, a.size);
  d.queue.submit([e.finish()]);
  await b.mapAsync(GPUMapMode.READ);
  const u = new Uint32Array(b.getMappedRange().slice(0));
  b.destroy();
  return u;
}

/** Compares the baked pictures of far plants with their leaf cards, in ?scene=lineup: share of the crown's outline that
 *  is covered, and brightness (linear, red green blue) of what covers it, cards : picture. Both should agree, or trees
 *  change colour at the hand-over. */
async function match(r: Renderer, veg: VegetationApi, plants: { name: string; x: number; h: number; c: number }[]) {
  const out: string[] = [],
    lin = (v: number) => (v / 255) ** 2.2,
    tan = Math.tan((25 * Math.PI) / 180);
  for (let x = -66; x < 170; x += 40) {
    const cam = [x, 1.65, 60, x, 7, 0];
    await sheet(
      r,
      veg,
      ['veg.farScale = 100', 'veg.farScale = .01'].map(js => ({ cam, fov: 50, js })),
      2,
    );
    const c = [...document.querySelectorAll('canvas')].pop()!,
      W = c.width / 2,
      H = c.height,
      g = c.getContext('2d')!,
      len = Math.hypot(5.35, 60);
    for (const p of plants) {
      if (Math.abs(p.x - x) > 20) continue;
      const half = [0, 1].map(k => {
        const s = [0, 0, 0, 0, 0];
        for (let y = p.h * 0.4; y < p.h * 0.86; y += 0.1)
          for (let u = -0.6; u < 0.6; u += 0.1 / p.c) {
            const dx = p.x + u * p.c - x,
              dy = y - 1.65,
              z = (60 * 60 + dy * 5.35) / len,
              v = (dy * 60 - 60 * 5.35) / len,
              d = g.getImageData(
                Math.round(W * k + W / 2 + (dx / z / tan) * (H / 2)),
                Math.round(H / 2 - (v / z / tan) * (H / 2)),
                1,
                1,
              ).data,
              q = [lin(d[0]), lin(d[1]), lin(d[2])];
            s[4]++;
            if (q[2] > q[1] && q[1] > 0.12) continue;
            s[3]++;
            q.forEach((a, i) => {
              s[i] += a;
            });
          }
        return [...s.slice(0, 3).map(a => a / s[3]), s[3] / s[4]];
      });
      out.push(
        `${p.name.padEnd(20)} covered ${half.map(a => a[3].toFixed(2)).join(' : ')}   ${[0, 1, 2].map(i => half.map(a => a[i].toFixed(3)).join(' : ')).join('   ')}   green x ${(half[1][1] / half[0][1]).toFixed(2)}`,
      );
    }
    c.remove();
  }
  return '\n' + out.join('\n');
}

/** Several pictures from one page load, pasted into a grid over the page. Load with &dpr=.5 and --size 2720x1760 for a
 *  2 x 2 sheet of full-size pictures: --eval "__sheet([{ cam: [x, y, z, tx, ty, tz], hour: 15, doy: 293, weather:
 *  'overcast', fov: 50, frames: 40, js: 'veg.on = false' }, ...], 2)" */
interface Shot {
  cam?: number[];
  hour?: number;
  doy?: number;
  weather?: string;
  fov?: number;
  frames?: number;
  js?: string;
  label?: string;
}

async function sheet(r: Renderer, veg: VegetationApi, list: Shot[], cols: number) {
  const c = document.querySelector('canvas')!,
    W = c.width,
    H = c.height,
    out = document.createElement('canvas'),
    g = out.getContext('2d')!,
    w0 = { ...r.env.weather },
    first: Shot = { cam: [...r.camera.pos, ...r.camera.target], hour: r.env.hour, doy: r.env.doy };
  out.width = W * cols;
  out.height = H * Math.ceil(list.length / cols);
  out.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh';
  g.font = '20px sans-serif';
  for (const [i, q] of list.entries()) {
    const s = { ...first, ...q },
      cam = s.cam!;
    r.env.hour = s.hour!;
    r.env.doy = s.doy!;
    Object.assign(r.env.weather, w0, WEATHER[s.weather ?? ''] ?? {});
    if (s.js) new Function('r', 'veg', s.js)(r, veg);
    // the fly control of the harness turns the camera back between frames, so it is aimed anew for every one
    const draw = () => {
      r.camera.pos = [cam[0], cam[1], cam[2]];
      r.camera.target = [cam[3], cam[4], cam[5]];
      r.render(1 / 60);
    };
    r.camera.fovY = ((s.fov ?? num('fov', 50)) * Math.PI) / 180;
    r.camera.cut = true;
    for (let k = 0; k < (s.frames ?? 40) || r.loading; k++) {
      draw();
      if (k % 4 === 3) await r.gpu.queue.onSubmittedWorkDone();
      if (r.loading) await new Promise(f => setTimeout(f, 30));
    }
    draw();
    const x = (i % cols) * W,
      y = Math.floor(i / cols) * H,
      t = s.label ?? [s.hour + ' h', 'day ' + s.doy, s.weather ?? '', s.js ?? ''].join('  ');
    g.drawImage(c, x, y);
    g.fillStyle = '#000a';
    g.fillRect(x, y, 14 + g.measureText(t).width, 28);
    g.fillStyle = '#fff';
    g.fillText(t, x + 7, y + 21);
  }
  document.body.append(out);
  return `${list.length} pictures of ${W} x ${H}`;
}
