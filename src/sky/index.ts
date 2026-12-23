/** Sky module: atmosphere, clouds, sun and moon light, froxel fog. See docs/modules/sky.md. */
import { StructData } from '../gpu/layout';
import { makeTex, TU } from '../gpu/textures';
import { clamp, lerp, smoothstep, v3, type Vec3 } from '../core/math';
import { hash01 } from '../core/rng';
import { TOGGLE } from '../render/frame';
import type { Renderer } from '../render/renderer';
import {
  air,
  clearSkyMean,
  elevOf,
  HM,
  moonRatio,
  SEA,
  seasonalHaze,
  SUN0,
  TO_RGB,
  toRgb,
  transmittance,
  vividness,
} from './atmosphere';
import { bind, HDR, layout, sampled, store, type Shader } from './bind';
import { installClouds, layerFor } from './clouds';
import { FOG_FAR, FOG_NEAR, installFog } from './fog';
import { installPano } from './pano';
import { SkyLayout } from './params';
import { installStars, moonPole } from './stars';

export interface SkyApi {
  /** multiplies the seasonal haze (optical depth 0.042 in January, 0.125 in July) */
  haze: number;
  /** multiplies the glow of the city on the night sky */
  glow: number;
  /** the moon's disc is drawn this much larger than life: a game window shows the world at about half its real angular
   *  size */
  moonSize: number;
  /** 0..1 thunderstorm: towering, dark, ragged clouds. Rises by itself in heavy rain */
  storm: number;
  /** clear-air numbers of this frame, for tools and tests */
  readonly info: { aod: number; elev: number };
  /** pano, dome, shadow maps and noise, for readback in tests */
  readonly textures: Record<string, GPUTexture>;
}

/** colour of lightning, and how bright the full moon may get on screen (1 = paper white) */
const FLASH: Vec3 = [0.82, 0.88, 1],
  MOON_WHITE = 1.2;

const tinted = (a: Vec3, b: Vec3): Vec3 => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];

export function installSky(r: Renderer): SkyApi {
  const d = r.gpu.device,
    g = r.globals,
    S = new StructData(SkyLayout),
    ST = TU.STORAGE_BINDING | TU.TEXTURE_BINDING;
  const api = {
    haze: 1,
    glow: 1,
    moonSize: 1.6,
    storm: 0,
    info: { aod: 0, elev: 0 },
    textures: {} as Record<string, GPUTexture>,
  };
  const buf = d.createBuffer({
    label: 'sky',
    size: SkyLayout.size,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  });
  g.set('sky', { buffer: buf });

  // ---- tables
  const trans = makeTex(d, 'sky-transmittance', 256, 64, HDR, ST),
    multi = makeTex(d, 'sky-multi', 32, 32, HDR, ST),
    view = makeTex(d, 'sky-view', 192, 128, HDR, ST, { layers: 4, view: { dimension: '2d-array' } });
  g.set('transmittanceLut', trans.view);
  g.set('skyLut', view.view);
  const l0 = layout(d, store(0)),
    l2 = layout(d, store(0, '2d-array'), sampled(1));
  const p0 = r.compute('/src/sky/luts.wgsl', [l0], { STEP: 0 }),
    p1 = r.compute('/src/sky/luts.wgsl', [l0], { STEP: 1 }),
    p2 = [0, 1].map(LIGHT => r.compute('/src/sky/luts.wgsl', [l2], { STEP: 2, LIGHT }));
  const b0 = bind(d, l0, trans.view),
    b1 = bind(d, l0, multi.view),
    b2 = bind(d, l2, view.view, multi.view);
  let airKey = -1,
    airDone = -1;

  const clouds = installClouds(r),
    pano = installPano(r);
  Object.assign(api.textures, clouds.textures);
  const fog = installFog(r, clouds.textures.body.createView());
  installStars(r);

  let quiet = 1,
    strokes = 0,
    bolt: Vec3 = [0, 0, 0];
  const set4 = (k: keyof typeof SkyLayout.fields, v: ArrayLike<number>, w: number) => S.set(k, v[0], v[1], v[2], w),
    lum = (c: Vec3) => v3.dot(c, [0.2126, 0.7152, 0.0722]);
  const update = (_: Renderer, dt: number) => {
    const e = r.env,
      w = e.weather,
      pos = r.camera.pos,
      el = elevOf(e.sunDir),
      night = e.streetLights,
      showClouds = (r.toggles & TOGGLE.CLOUDS) !== 0;
    const aod = clamp(seasonalHaze(e.doy) * api.haze, 0.02, 0.6),
      A = air(aod);
    api.info = { aod, elev: el };
    const storm = Math.max(api.storm, smoothstep(0.6, 1.1, w.rain)),
      L = layerFor(e, storm),
      deck = L.deck,
      albedo = lerp(0.17, 0.55, w.snow),
      eye = vividness(el);

    // ---- light above the clouds
    const moonK = moonRatio(e.moonPhase),
      byMoon = el < -3 && e.moonDir[1] > -0.12,
      light = byMoon ? e.moonDir : e.sunDir,
      m = Math.max(light[1], 0),
      direct = (alt: number, mu: number) => toRgb(transmittance(A, alt, mu));
    const dome = (v: typeof eye) =>
        v3.add(clearSkyMean(el, aod, v), byMoon ? v3.scale(clearSkyMean(elevOf(e.moonDir), aod, v), moonK) : [0, 0, 0]),
      clear = dome(eye),
      // the deepest blue of dusk belongs to the sky, not to the clouds that stand in its light
      above = dome(vividness(Math.max(el, 0)));
    const top = v3.scale(direct(L.base + 300, light[1]), byMoon ? moonK : 1);
    // ---- light below a closed deck: a diffusing slab, the same solution the cloud shader uses, with light going back
    // and forth between ground and cloud.
    // drawn = what the waves of the deck and the haze in front of it make of that, fitted to the picture itself
    // (window.__mean in the lab)
    const od = 0.15 * L.ext * 0.62 * L.thick * (L.thick / 760) ** 0.3,
      tr = 1.333 / (1.333 + od),
      F = m * Math.min(1, (0.667 + m) / (1.333 + od)),
      cool: Vec3 = [lerp(0.97, 0.88, storm), 1, lerp(1.05, 1.09, storm)];
    const drawn =
        lerp(0.78 + 0.16 * smoothstep(0.5, 1, m), 0.98 - 0.16 * m, smoothstep(760, 1800, L.thick)) *
        (1 + storm * (0.22 + 0.7 * storm)),
      under = tinted(
        v3.scale(v3.add(v3.scale(top, F / Math.PI), v3.scale(above, tr)), (0.55 * drawn) / (1 - albedo * (1 - tr))),
        cool,
      );
    const city: Vec3 = v3.scale([1, 0.79, 0.65], 0.012 * api.glow * night),
      glow = v3.scale([0.88, 0.88, 1.04], 3.6e-3 * api.glow * night * (1 - deck)),
      open = 1 - deck;
    e.sunE = v3.scale(direct(100, e.sunDir[1]), open);
    e.moonE = v3.scale(direct(100, e.moonDir[1]), moonK * open);
    // broken clouds, fitted the same way: a low sun lights the sides of a few heaps, a high one shines through a sky
    // full of them
    const c = w.clouds,
      some = lerp(
        0.037 * smoothstep(0.1, 0.5, c) * (1 - 0.75 * smoothstep(0.6, 0.85, c)),
        0.155 * smoothstep(0.25, 0.6, c) ** 1.6 * (1 - 0.3 * smoothstep(0.7, 1, c)),
        smoothstep(0.15, 0.95, m),
      ),
      lit = tinted(byMoon ? e.moonE : e.sunE, [1.06 * some, some, 0.9 * some]);
    e.skyAvg = v3.add(
      v3.add(v3.add(v3.lerp(clear, under, deck), lit), tinted(glow, [1.55, 1.36, 1.22])),
      v3.scale(
        city,
        (lerp(0.75, 0.9, smoothstep(760, 2400, L.thick)) / (1 - 0.85 * albedo)) *
          Math.max(deck, (0.8 + 0.2 * deck) * smoothstep(0.3, 0.9, c)),
      ),
    );
    const ground = v3.add(v3.scale(v3.add(v3.scale(byMoon ? e.moonE : e.sunE, m / Math.PI), e.skyAvg), albedo), city);

    // ---- lightning. The game gives the strength, which flickers; where it strikes is decided when a flash begins.
    // Stronger means nearer, as the thunder in src/audio assumes
    const flash = w.lightning,
      spark = flash * (0.35 + 0.6 * lum(e.skyAvg));
    if (flash > 0.3 && quiet > 0.5) {
      const f = r.camera.fwd,
        a = Math.atan2(f[2], f[0]) + (hash01(++strokes) - 0.5) * 2,
        D = lerp(6000, 1200, clamp(flash));
      bolt = [pos[0] + Math.cos(a) * D, L.base - SEA, pos[2] + Math.sin(a) * D];
    }
    quiet = flash > 0.3 ? 0 : quiet + dt;

    clouds.update(dt, L, light, !byMoon);
    const D = clouds.display(),
      sh = clouds.shadow(),
      C = D.layer ?? L,
      hi = showClouds ? 1 - deck : 0;
    if (sh && showClouds) r.frame.set('cloudMap', sh[0], sh[1], sh[2], 1 - deck);
    S.set('betaR', A.r);
    S.set('betaMs', A.ms);
    S.set('betaMe', A.me);
    S.set('betaO', A.o);
    S.set('toR', TO_RGB[0]);
    S.set('toG', TO_RGB[1]);
    S.set('toB', TO_RGB[2]);
    S.set('vivid', eye);
    S.set('atmo', HM, albedo, clamp(pos[1] + SEA, 2, 5000), 1);
    set4('sun', e.sunDir, 0);
    set4('moon', e.moonDir, byMoon ? moonK : 0);
    set4('glow', glow, 4);
    set4('moonN', moonPole(e.hour, e.doy), 0.00452 * api.moonSize);
    set4('moonL', v3.scale(SUN0, moonK / 4.5e-5 / Math.max(0.5 - 0.5 * v3.dot(e.moonDir, e.sunDir), 0.02)), MOON_WHITE);
    // on photos of grey days the skyline is clearer than on fine ones: the haze of summer goes with sunshine
    set4(
      'haze',
      [0.62, 0.545, 0.463].map(l => ((aod * (1 - 0.4 * deck)) / HM) * Math.pow(l / 0.55, -1.3)),
      0,
    );
    set4('hazeOc', v3.add(v3.scale(v3.add(under, v3.scale(city, 0.8)), 0.62), v3.scale(FLASH, spark * 0.1)), deck);
    set4('ambTop', above, showClouds ? spark : 0);
    set4('ambLow', ground, 0);
    set4('cool', cool, 0);
    set4('bolt', [bolt[0], bolt[2], bolt[1]], strokes);
    S.set(
      'layer',
      C.base,
      C.base + C.thick,
      hi * 0.06 * smoothstep(0.35, 0.6, w.clouds) * smoothstep(0, 0.2, m),
      storm * deck,
    );
    S.set('dome', D.older, D.newer, D.blend, D.ready && showClouds ? 1280 : 0);
    S.set('capA', D.a);
    S.set('capB', D.b);
    S.set('drift', clouds.drift[0], clouds.drift[1], clouds.clock, 0);
    S.set('high', hi * clamp(0.3 + w.clouds * 0.35), hi * smoothstep(0.42, 0.8, w.clouds) * 0.5, 9200, 4300);
    S.set('highOff', -clouds.high[0], -clouds.high[1], -clouds.high[2], -clouds.high[3]);
    const G = fog.grid,
      falling = Math.max(w.rain, w.snowfall) > 0.05;
    S.set(
      'fogA',
      w.fog * lerp(1, 0.5, storm),
      falling ? 700 : lerp(260, 85, smoothstep(0.002, 0.008, w.fog)),
      0,
      falling ? 0.35 : smoothstep(0.0008, 0.004, w.fog) * 0.8,
    );
    S.set('fogB', G[0], G[1], G[2], fog.live ? 1 : 0);
    S.set('fogC', FOG_NEAR, FOG_FAR, lum(e.sunE) > 0.5 && deck < 0.98 ? 1 : 0, w.fog > 1e-4 ? night : 0);
    airKey = aod + w.snow * 10;
    r.gpu.queue.writeBuffer(buf, 0, S.buf);
    // a stroke at night takes over the light that casts shadows
    if (flash > 0 && el < -1.2) {
      e.moonDir = v3.norm([bolt[0] - pos[0], 1500, bolt[2] - pos[2]]);
      e.moonE = v3.add(e.moonE, v3.scale(FLASH, 1.8 * flash));
    }
  };
  r.install({
    name: 'sky',
    stage: 'sky',
    update,
    record: (enc, _, prof) => {
      if (!p0.pipe || !p1.pipe || p2.some(p => !p.pipe)) return;
      const pass = (label: string, f: (cp: GPUComputePassEncoder) => void) => {
        const cp = enc.beginComputePass({ label, ...prof.ts(label) });
        f(cp);
        cp.end();
      };
      pass('clouds', cp => clouds.record(cp));
      // what a jump of the sky must reach at once is otherwise done a little at a time
      const now = clouds.jumped || r.camera.cut,
        turn = r.frameNo & 1;
      pass('sky', cp => {
        const run = (p: Shader, b: GPUBindGroup, x: number, y: number) => {
          cp.setPipeline(p.pipe!);
          cp.setBindGroup(0, g.group(p.uses));
          cp.setBindGroup(1, b);
          cp.dispatchWorkgroups(x, y);
        };
        if (Math.abs(airKey - airDone) > 1e-3) {
          run(p0, b0, 32, 8);
          run(p1, b1, 4, 4);
          airDone = airKey;
        }
        for (const i of [0, 1]) if ((now || turn === i) && (i === 0 || S.get('moon', 3) > 0)) run(p2[i], b2, 24, 16);
      });
      pass('pano', cp => pano.record(cp, now));
      api.textures.pano = pano.tex;
    },
  });
  return api;
}
