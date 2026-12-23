/** The car's lamps: which ones burn, how bright (for the lenses, 0..1), and the light they throw on the street
 *  (candela, through r.lights.dynamic). */
import { damp, quat, v3, type Quat, type Vec3 } from '../core/math';
import { preprocess } from '../gpu/shader';
import type { LightDesc } from '../render/lights';
import type { Renderer } from '../render/renderer';
import type { PlayerApi } from '../game/api';
import type { CarInfo, Lamp } from './model';

const WHITE: Vec3 = [1, 0.97, 0.93],
  RED: Vec3 = [1, 0.022, 0.012],
  AMBER: Vec3 = [1, 0.36, 0.03];

type Level = 'drl' | 'low' | 'high' | 'tail' | 'brake' | 'left' | 'right' | 'reverse';

interface Source {
  l: LightDesc;
  p: Vec3;
  d: Vec3;
  candela: () => number;
}

/** Does the light list know the low beam with its cut-off (`headlamp` in common/lights.wgsl, asked for by a negative
 *  halfLength)? Otherwise a fan of round spots stands in, see docs/modules/car.md */
const shaped = () => preprocess('common/lights').code.includes('fn headlamp');

export class Lamps {
  readonly on: Record<Level, number> = { drl: 0, low: 0, high: 0, tail: 0, brake: 0, left: 0, right: 0, reverse: 0 };
  private src: Source[] = [];
  /** brightness of the instruments' light in the cabin, candela */
  cabin = 0;

  constructor(
    private r: Renderer,
    info: CarInfo,
  ) {
    const L = info.lights,
      o = this.on,
      out = (l: Lamp, m: number): Vec3 => v3.mad(l.pos, l.dir, m);
    if (shaped())
      this.pair(
        out(L.low, 0.02),
        [0, 0, -1],
        { type: 'spot', halfLength: -0.01, inner: 0.3, outer: 0.95, radius: 110, color: WHITE, size: 0.05 },
        () => o.low * 4000,
      );
    else {
      this.pair(
        out(L.low, 0.02),
        [0, 0, -1],
        { type: 'spot', inner: 0.12, outer: 0.66, radius: 34, color: WHITE, size: 0.05 },
        () => o.low * 3800,
        -0.17,
      );
      for (const yaw of [-0.115, 0, 0.115])
        this.add(
          [yaw < 0 ? -L.low.pos[0] : yaw > 0 ? L.low.pos[0] : 0, L.low.pos[1], L.low.pos[2]],
          [yaw, -0.052, -1],
          { type: 'spot', inner: 0.012, outer: 0.078, radius: 95, color: WHITE, size: 0.05 },
          () => o.low * 21000,
        );
    }
    this.pair(
      out(L.high, 0.02),
      [0, 0, -1],
      { type: 'spot', inner: 0.03, outer: 0.2, radius: 280, color: WHITE, size: 0.05 },
      () => o.high * 62000,
      -0.004,
    );
    // they shine backwards only: as points they painted the wing above and the road under the car red, even by day
    const back = { type: 'spot' as const, inner: 0.35, outer: 1.5, color: RED };
    this.pair(out(L.tail, 0.12), L.tail.dir, { ...back, radius: 6, size: 0.12 }, () => o.tail * 5 + o.brake * 55);
    this.add(
      out(L.centre_brake, 0.1),
      L.centre_brake.dir,
      { ...back, radius: 7, size: 0.1 },
      () => o.tail * 3 + o.brake * 45,
    );
    this.pair(
      out(L.reverse, 0.08),
      [0, -0.3, 1],
      { type: 'spot', inner: 0.3, outer: 1.15, radius: 16, color: [1, 0.96, 0.9] },
      () => o.reverse * 240,
    );
    for (const k of ['turn_f', 'turn_r'] as const)
      for (const s of [-1, 1])
        this.add(
          [(L[k].pos[0] + L[k].dir[0] * 0.08) * s, L[k].pos[1], L[k].pos[2] + L[k].dir[2] * 0.08],
          [L[k].dir[0] * s, L[k].dir[1], L[k].dir[2]],
          { type: 'point', radius: 5, color: AMBER },
          () => (s < 0 ? o.left : o.right) * 70,
        );
    this.add(
      [info.steering.pivot[0], info.steering.pivot[1] + 0.02, info.steering.pivot[2] - 0.05],
      [0, 0, 1],
      { type: 'point', radius: 1.1, color: [0.95, 0.97, 1], size: 0.12 },
      () => this.cabin,
    );
  }

  private add(p: Vec3, d: Vec3, o: Partial<LightDesc>, candela: () => number) {
    const l: LightDesc = {
      type: 'point',
      pos: [0, -99, 0],
      color: WHITE,
      intensity: 0,
      radius: 6,
      on: false,
      dir: [0, 0, -1],
      ...o,
    };
    this.r.lights.dynamic.add(l);
    this.src.push({ l, p, d: v3.norm(d), candela });
  }

  /** right-hand lamp and its mirror image; dip: slope of the beam */
  private pair(p: Vec3, d: Vec3, o: Partial<LightDesc>, candela: () => number, dip = 0) {
    for (const s of [-1, 1]) this.add([p[0] * s, p[1], p[2]], [d[0] * s, d[1] + dip, d[2]], o, candela);
  }

  update(p: PlayerApi, time: number, real: number, pos: Vec3, q: Quat) {
    const blink = (time * 1.5) % 1 < 0.5 ? 1 : 0,
      o = this.on,
      to = (k: Level, v: number, rate = 60) => {
        o[k] = damp(o[k], v, rate, real);
        if (Math.abs(o[k] - v) < 0.002) o[k] = v;
      };
    // with the headlamps on, the daylight elements turn into position lights
    to('drl', p.engineOn ? (p.lights > 0 ? 0.12 : 1) : 0);
    to('low', p.lights > 0 ? 1 : 0, 25);
    to('high', p.lights > 1 ? 1 : 0, 25);
    to('tail', p.lights > 0 ? 1 : 0);
    to('brake', p.brake > 0.02 || p.handbrake > 0.3 ? 1 : 0);
    to('left', p.indicators > 0 ? blink : 0, 30);
    to('right', p.indicators < 0 ? blink : 0, 30);
    to('reverse', p.reversing ? 1 : 0, 30);
    for (const s of this.src) {
      const c = s.candela();
      s.l.on = c > 0.02;
      if (!s.l.on) continue;
      s.l.pos = v3.add(pos, quat.rot(q, s.p));
      s.l.dir = quat.rot(q, s.d);
      s.l.intensity = c;
    }
  }

  dispose() {
    for (const s of this.src) this.r.lights.dynamic.delete(s.l);
  }
}
