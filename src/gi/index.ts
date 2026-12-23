/** Global illumination. Overview, contracts and numbers: docs/modules/gi.md */
import type { Vec3 } from '../core/math';
import { DEBUG_VIEWS, TOGGLE } from '../render/frame';
import type { Renderer } from '../render/renderer';
import { HeightClipmap } from './clipmap';
import { Crowns } from './crowns';
import { Gather } from './gather';
import { LampMaps } from './lamps';
import { BUDGET, WorldProbes } from './probes';
import { Reference } from './reference';
import { group, layout } from './util';

export interface GiApi {
  clip: HeightClipmap;
  probes: WorldProbes;
  gather: Gather;
  /** trees dim and tint the light below them: hand over what you plant */
  trees: Crowns;
  /** ground truth by path tracing, created on first use: `(await gi.reference()).on = true` */
  reference(): Reference;
}

export interface GiOptions {
  /** test scene: everything is white, the sky is 1 everywhere */
  furnace?: boolean;
}

export function installGi(r: Renderer, o: GiOptions = {}): GiApi {
  const d = r.gpu.device,
    white = !!o.furnace,
    clip = new HeightClipmap(r, 512, [0.25, 1, 4, 16], LampMaps.layers + Crowns.layers),
    lamps = new LampMaps(r, clip),
    trees = new Crowns(r, clip, 2 * clip.L + LampMaps.layers),
    probes = new WorldProbes(r, clip, white),
    gather = new Gather(r, white),
    flat = r.pass('gi');
  let ref: Reference | undefined;
  // Off: nobody publishes the probe grids, so every shader in the engine falls back to flat ambient light. The probes
  // keep what they know for the moment it comes back.
  const on = () => (r.toggles & TOGGLE.GI) !== 0;
  let last: Vec3 | null = null,
    vel: [number, number] = [0, 0],
    slow = 0,
    prev = 0;
  /** 0..1, how suddenly the light of the city has changed (time dial, lamps coming on): bounce light then follows
   *  within a second instead of four. When it doubles or halves from one frame to the next (a mission that begins at
   *  night), nothing that anybody has accumulated is worth keeping. */
  const hurry = () => {
    const e = r.env,
      l = (c: number[]) => c[0] * 0.2 + c[1] * 0.7 + c[2] * 0.1,
      now = Math.log(
        l(e.skyAvg) + l(e.sunE) * Math.max(0, e.sunDir[1]) * 0.1 + 0.01 * (e.streetLights + e.litWindows) + 1e-3,
      ),
      jump = prev !== 0 && Math.abs(now - prev) > 0.7;
    prev = now;
    if (jump) {
      probes.reset();
      r.camera.cut = true;
    }
    if (!slow || r.camera.cut) slow = now;
    slow += (now - slow) * 0.03;
    return Math.min(1, Math.abs(now - slow) * 4);
  };
  r.install({
    name: 'heightfield',
    stage: 'heightfield',
    update: (_, dt) => {
      const f = r.focus ?? r.camera.pos;
      if (last && !r.camera.cut && dt > 0) {
        const k = 1 - Math.exp(-dt * 3);
        vel = [vel[0] + ((f[0] - last[0]) / dt - vel[0]) * k, vel[1] + ((f[2] - last[2]) / dt - vel[1]) * k];
      } else vel = [0, 0];
      last = [...f];
      clip.update(f, [vel[0] * 0.6, vel[1] * 0.6], r.camera.cut);
      lamps.update();
      trees.update();
      if (on()) {
        const k = hurry();
        probes.blend = 0.12 + 0.4 * k;
        gather.haste = k;
        probes.update(f);
      } else probes.pause();
    },
    record: (enc, _, prof) => {
      clip.record(enc, prof);
      lamps.record(enc, prof);
      trees.record(enc, prof);
    },
  });
  r.install({ name: 'gi-world', stage: 'gi', order: -10, record: (enc, _, prof) => probes.record(enc, prof) });
  r.install({
    name: 'gi',
    stage: 'gi',
    resize: () => {
      flat?.resize?.(r);
      gather.resize();
      ref?.resize();
    },
    quality: () => {
      probes.budget = BUDGET[r.quality];
      if (r.targets) gather.resize();
    },
    record: (enc, _, prof) => {
      if (on() && gather.ready && clip.complete) gather.record(enc, prof);
      else {
        gather.forget();
        flat?.record?.(enc, r, prof);
      }
      if (ref?.on) ref.record(enc);
    },
  });

  const dl = layout(d, 's:rgba16float'),
    dp = r.compute('/src/gi/debug.wgsl', [dl]);
  let bg: GPUBindGroup;
  r.install({
    name: 'gi-debug',
    stage: 'transparent',
    order: 50,
    resize: () => {
      bg = group(d, dl, r.targets.hdr.view);
    },
    record: enc => {
      if (DEBUG_VIEWS[r.debugView] !== 'heightfield' || !dp.pipe) return;
      const cp = enc.beginComputePass();
      cp.setPipeline(dp.pipe);
      cp.setBindGroup(0, r.globals.group(dp.uses));
      cp.setBindGroup(1, bg);
      cp.dispatchWorkgroups(Math.ceil(r.targets.w / 8), Math.ceil(r.targets.h / 8));
      cp.end();
    },
  });
  return {
    clip,
    probes,
    gather,
    trees,
    reference: () => {
      if (!ref) {
        ref = new Reference(r, white);
        if (r.targets) ref.resize();
      }
      return ref;
    },
  };
}
