/** What driving and weather do to the car's skin: dust, brake dust, salt, wet spray, drops, snow, frost, hot discs,
 *  wipers. Plain numbers for the shaders, all 0..1 unless noted. */
import { clamp, damp, smoothstep } from '../core/math';
import type { Ctx } from '../game/api';

export class Wear {
  dust = 0;
  brakeDust = 0;
  salt = 0;
  spray = 0;
  rain = 0;
  snow = 0;
  frost = 0;
  /** metres the wind has pushed the drops */
  blown = 0;
  /** seconds into the wiper period, its length */
  wiper = 0;
  period = 5;
  wiping = false;
  /** degrees C, front left, front right, rear left, rear right */
  readonly disc = [40, 40, 40, 40];
  /** lab: fixed values instead of history */
  fix: Partial<Record<'dust' | 'salt' | 'spray' | 'rain' | 'snow' | 'frost', number>> = {};
  private washed = 0;
  private sinceStart = 0;
  private first = true;

  update(ctx: Ctx, dt: number) {
    const p = ctx.player,
      e = ctx.r.env,
      w = e.weather,
      v = Math.abs(p.speed),
      km = p.odometer / 1000,
      falling = Math.max(w.rain, w.snowfall),
      winter = Math.max(smoothstep(325, 345, e.doy), 1 - smoothstep(80, 105, e.doy));
    if (this.first) {
      this.first = false;
      this.rain = clamp(w.rain * 1.4);
      this.snow = w.snowfall > 0 ? 0.35 : 0;
      this.frost = winter * (w.snow > 0.2 ? 0.7 : 0);
    }
    // dust grows with the way, rain takes it off again and leaves wet spray on the lower half
    this.washed = clamp(this.washed + dt * (w.rain > 0.1 ? (w.rain * (0.3 + smoothstep(5, 20, v))) / 160 : -v / 9000));
    this.dust = (0.1 + 0.6 * (1 - Math.exp(-km / 55))) * (1 - 0.75 * this.washed);
    this.brakeDust = 0.22 + 0.6 * (1 - Math.exp(-km / 25));
    this.salt = winter * (1 - Math.exp(-(km + 2) / 14)) * (1 - 0.6 * this.washed);
    const wet = Math.max(w.wetness, w.puddles) * smoothstep(3, 16, v) * 0.75;
    this.spray = damp(this.spray, wet, wet > this.spray ? 1 / 35 : 1 / 90, dt);
    this.rain = damp(
      this.rain,
      w.rain > 0.02 ? clamp(0.3 + w.rain) : 0,
      w.rain > 0.02 ? 1 / 5 : 1 / (v > 8 ? 14 : 70),
      dt,
    );
    this.snow = clamp(
      this.snow +
        dt * (w.snowfall * (v < 3 ? 1 / 150 : 0) - (smoothstep(4, 20, v) / 9 + (w.snowfall > 0 ? 0 : 1 / 200))),
    );
    this.sinceStart += p.engineOn ? dt : 0;
    this.frost = Math.max(0, this.frost - (dt / 100) * smoothstep(8, 40, this.sinceStart));
    this.blown += dt * v * 0.045;
    // wipers finish the stroke they have begun
    this.period = 5.2 - 4 * clamp(falling * 1.2);
    const run = falling > 0.03;
    if (run || (this.wiping && this.wiper < 1.2)) {
      this.wiping = true;
      this.wiper += dt;
      if (this.wiper > this.period) this.wiper = 0;
    } else {
      this.wiping = false;
      this.wiper = 1.2;
    }
    // braking power of 1.5 t from this speed, shared 60:40, against radiation and air
    const work = p.brake * Math.min(1, v / 25) * v;
    for (let i = 0; i < 4; i++) {
      const T = this.disc[i],
        heat = work * (i < 2 ? 5.4 : 3.6) + (i > 1 ? p.handbrake * v * 1.5 : 0),
        k = (T + 273) / 1000;
      this.disc[i] = Math.max(20, T + (heat - (T - 20) * (0.006 + v * 0.0007) - 9 * (k ** 4 - 0.007)) * dt);
    }
    const f = this.fix;
    if (f.dust !== undefined) this.dust = f.dust;
    if (f.salt !== undefined) this.salt = f.salt;
    if (f.spray !== undefined) this.spray = f.spray;
    if (f.rain !== undefined) this.rain = f.rain;
    if (f.snow !== undefined) this.snow = f.snow;
    if (f.frost !== undefined) this.frost = f.frost;
  }
}
