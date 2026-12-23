import type { Renderer } from '../render/renderer';
import type { Ctx } from '../game/api';
import { configureCanvas } from '../gpu/device';
import { StructData } from '../gpu/layout';
import { TOGGLE } from '../render/frame';
import { clamp, damp, wrapPi, type Vec3 } from '../core/math';
import { PostLayout } from './params';
import { createTaa } from './taa';
import { createExposure } from './exposure';
import { createBloom } from './bloom';
import { createLocal } from './local';
import { createDof } from './dof';
import { createDisplay } from './display';

export type PostApi = ReturnType<typeof installPost>;

/** The camera: anti-aliasing and upscaling, exposure, motion blur, glow, lens and display transform. Takes over the
 *  engine's `taa`, `exposure` and `tonemap`. */
export function installPost(r: Renderer, ctx?: Ctx) {
  const d = r.gpu.device,
    P = new StructData(PostLayout),
    params = d.createBuffer({
      label: 'post',
      size: PostLayout.size,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    }),
    F = r.frame,
    at = (k: 'carPos' | 'misc') => F.layout.offsets[k] / 4;
  const taa = createTaa(r, params),
    exposure = createExposure(r, params),
    dof = createDof(r, params, taa),
    sources = () => [...taa.hist, r.targets.post],
    source = () => (dof.active ? 2 : taa.k),
    bloom = createBloom(r, params, sources),
    local = createLocal(r, () => taa.mean),
    display = createDisplay(r, params, taa, bloom, local, sources, source);
  const last = { x: 0, y: 0, z: 0, yaw: 0 };
  let focus = 10;
  const post = {
    /** artistic knobs, 1 = as strong as we would ever want it. paper and peak only matter on an HDR screen: brightness
     *  of white paper and of the brightest highlight, both x SDR white */
    look: {
      motionBlur: 0.7,
      bloom: 1,
      glowStart: 3,
      glowSpread: 0.72,
      sharpen: 0.5,
      even: 1,
      grain: 0.5,
      vignette: 0.5,
      fringe: 0.3,
      paper: 1,
      peak: 3,
    },
    /** depth of field: focus distance in metres (0 = autofocus on the screen point `at`, y down), aperture as an
     *  f-number on a full-frame camera with the current field of view */
    dof: { on: false, focus: 0, fstop: 2.8, at: [0.5, 0.5] as [number, number] },
    /** panning shot for photo mode, where nothing moves any more: streaks everything but the player's car as if the
     *  camera had travelled along at `velocity` (m/s) with the shutter open for `shutter` seconds. 0 = off */
    pan: { shutter: 0, velocity: [0, 0, 0] as Vec3 },
    /** half extents of the player's car in metres; its body is never motion-blurred */
    car: null as [number, number, number] | null,
    tune: {
      cap: 14,
      move: 5,
      grow: 60,
      sigma: 1.15,
      kernel: 1.5,
      stats: 0.12,
      keep: 0.8,
      cubic: 0.52,
      sun: 60,
      lift: 0.45,
      hold: 0.8,
    },
    taa,
    exposure,
    display,
  };
  if (ctx) {
    const s = ctx.settings,
      wide = matchMedia('(dynamic-range: high)'),
      D = ctx.player.dims;
    post.car = [D.width / 2 + 0.06, D.height / 2 + 0.05, D.length / 2 + 0.08];
    const apply = () => {
      post.look.motionBlur = s.reduceMotion ? Math.min(s.motionBlur, 0.2) : s.motionBlur;
      post.look.bloom = s.bloom;
      post.look.paper = s.hdrBrightness;
    };
    const screen = () => {
      const hdr = s.hdr === 'on' || (s.hdr === 'auto' && wide.matches);
      if (hdr !== (r.gpu.output === 'hdr')) configureCanvas(r.gpu, hdr);
    };
    apply();
    ctx.bus.on('settings', ({ key }) => {
      apply();
      if (key === 'hdr') screen();
    });
    wide.addEventListener('change', screen);
  }
  r.install({
    name: 'taa',
    stage: 'taa',
    resize: () => taa.resize(),
    record: enc =>
      taa.record(enc, () =>
        exposure.record(enc, c => {
          if (post.look.even > 0 && !r.debugView) local.record(c, taa.k);
        }),
      ),
    dispose: () => taa.dispose(),
    update: (_r, dt) => {
      const L = post.look,
        t = post.tune,
        T = r.targets,
        W = r.outW,
        H = r.outH,
        hdr = r.gpu.output === 'hdr',
        c = at('carPos'),
        [x, y, z, yaw] = F.f.subarray(c, c + 4),
        cut = r.camera.cut;
      // exposure time = motionBlur x 8.3 ms whatever the frame rate, here in frames. The longest streak is 4% of the
      // picture's width. Frozen frames (menus, photo mode) have no motion
      const shutter =
          r.toggles & TOGGLE.MOTIONBLUR && dt > 1e-3 && !cut ? Math.min(2, (L.motionBlur * 0.0083) / dt) : 0,
        pan = shutter === 0 && post.pan.shutter > 0 && !cut,
        reach = Math.max(8, 0.02 * W * (pan ? 1.6 : 1)),
        blocks = Math.min(6, Math.ceil((reach * T.w) / W / 8));
      taa.blur = shutter > 0 || pan;
      P.set('taa', t.cap, t.sigma, t.kernel, t.stats);
      P.set('hist', t.cubic, t.move, t.grow, t.keep);
      P.set('lens', L.sharpen, L.grain, L.vignette, L.fringe);
      P.set('glow', L.bloom * 0.05, L.glowStart, L.glowSpread, 0);
      {
        const s = r.env.sunDir,
          m = r.camera.viewProjNJ,
          w = m[3] * s[0] + m[7] * s[1] + m[11] * s[2],
          E = r.env.sunE,
          u = 0.5 + ((m[0] * s[0] + m[4] * s[1] + m[8] * s[2]) / w) * 0.5,
          v = 0.5 - ((m[1] * s[0] + m[5] * s[1] + m[9] * s[2]) / w) * 0.5;
        P.set(
          'sun',
          u,
          v,
          w > 0.05 ? (0.0052 * H) / 2 / Math.tan(r.camera.fovY / 2) + 8 : 0,
          clamp((Math.max(...E) * 1.22) / 6.79e-5 / 60000, 1, post.tune.sun),
        );
      }
      P.set('blur', (W * (pan ? 1 : shutter)) / 2, (H * (pan ? 1 : shutter)) / 2, reach, blocks);
      {
        const [vx, vy, vz] = post.pan.velocity,
          s = post.pan.shutter;
        P.set('pan', vx * s, vy * s, vz * s, pan ? 1 : 0);
      }
      if (post.car) P.set('car', ...post.car, cut ? 0 : 1);
      else P.set('car', 0, 0, 0, 0);
      P.set('carMove', x - last.x, y - last.y, z - last.z, wrapPi(yaw - last.yaw));
      Object.assign(last, { x, y, z, yaw });
      const paper = hdr ? clamp(L.paper, 0.4, 2) : 1;
      display.peak = hdr ? Math.max(1, L.peak) : 1;
      {
        const dim = r.env.night,
          k = L.even;
        P.set('even', t.lift * k * (1 - 0.6 * dim), t.hold * k * (1 - 0.7 * r.env.weather.snow * (1 - dim)), 0.7, 0);
      }
      P.set('screen', paper, display.peak, 0.02 * (1 + 0.6 * r.env.night), 0);
      const D = post.dof,
        f = 0.012 / Math.tan(r.camera.fovY / 2);
      P.set('aim', ...D.at, 0, 0);
      focus =
        D.focus > 0 ? D.focus : cut ? exposure.distance : damp(focus, exposure.distance, 6, Math.max(dt, 1 / 120));
      const s = Math.max(focus, f * 2);
      P.set(
        'dof',
        (((0.5 * H) / 0.024) * f * f) / (Math.max(D.fstop, 0.7) * (s - f)),
        s,
        0.034 * H,
        clamp((D.fstop - 2) / 4, 0, 1),
      ); // thin lens in front of a sensor 24 mm high
      P.set(
        'flags',
        (taa.blur ? 1 : 0) | (r.toggles & TOGGLE.SPLIT_GI ? 4 : 0) | (r.toggles & TOGGLE.BLOOM ? 8 : 0),
        pan ? 24 : 7,
        0,
        0,
      );
      const m = at('misc');
      F.f[m] = paper;
      F.f[m + 1] = display.peak;
      F.f[m + 2] = paper;
      d.queue.writeBuffer(params, 0, P.buf);
    },
  });
  r.install({
    name: 'dof',
    stage: 'post',
    order: -1,
    resize: () => dof.resize(),
    record: enc => dof.record(enc, post.dof.on && !r.debugView),
    dispose: () => dof.dispose(),
  });
  r.install({
    name: 'exposure',
    stage: 'post',
    resize: () => {
      exposure.resize();
      local.resize();
    },
    update: (_r, dt) => exposure.update(dt),
    dispose: () => {
      exposure.dispose();
      local.dispose();
    },
  });
  r.install({
    name: 'bloom',
    stage: 'post',
    resize: () => bloom.resize(),
    record: enc => {
      if (r.toggles & TOGGLE.BLOOM && !r.debugView) bloom.record(enc, source());
    },
    dispose: () => bloom.dispose(),
  });
  r.install({
    name: 'tonemap',
    stage: 'tonemap',
    resize: () => display.resize(),
    record: enc => display.record(enc),
    dispose: () => display.dispose(),
  });
  return post;
}
