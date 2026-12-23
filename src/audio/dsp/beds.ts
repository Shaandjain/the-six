/** Sounds that come from everywhere at once: rain outside, rain on the roof of the car, the far-off city. Stereo, no
 *  position. */
import { BLOCK, Modes, NOISE, NOISE_MASK, Rand, SR, Svf, clamp, pair, smooth } from './util';

export class Beds {
  readonly L = new Float32Array(BLOCK);
  readonly R = new Float32Array(BLOCK);
  /** sounds on the shell of the car: heard in the cabin */
  readonly roof = new Float32Array(BLOCK);
  /** 0..1 rain intensity; share of it that reaches us (0 under a bridge); 0..1 how busy the city is; snow damps; car
   *  roof exposed */
  rain = 0;
  open = 1;
  city = 0;
  snow = 0;
  private rnd = new Rand(41);
  private a = [new Svf(5200, 0.45), new Svf(5200, 0.45)];
  private b = [new Svf(900, 0.6), new Svf(900, 0.6)];
  private c = [new Svf(110, 0.6), new Svf(110, 0.6)];
  private d = [new Svf(420, 0.5), new Svf(420, 0.5)];
  private x = new Float32Array(BLOCK);
  private drip = [new Modes(6), new Modes(6)];
  private pan = new Modes(8);
  private spot = 0;
  private ex = new Float32Array(BLOCK);
  private lv = 0;
  private lc = 0;
  private g = [0, 0, 0, 0];
  private rf = new Svf(850, 0.4);

  process(n = BLOCK) {
    const { L, R, roof, x, ex, rnd, g } = this;
    L.fill(0);
    R.fill(0);
    roof.fill(0);
    this.lv += (this.rain * this.open - this.lv) * 0.004;
    this.lc += (this.city - this.lc) * 0.002;
    for (let k = 0; k < 4; k++) g[k] += (rnd.next() - g[k]) * 0.004;
    const r = this.lv,
      rf = this.rain * this.open;
    for (let s = 0; s < 2; s++) {
      const o = s ? R : L;
      if (r > 0.002) {
        const nz = rnd.int(65536),
          a = Math.pow(r, 0.8);
        for (let i = 0; i < n; i++) x[i] = NOISE[(nz + i) & NOISE_MASK];
        this.a[s].set(4200 + 1500 * r, 0.45);
        pair(this.a[s], x, 1, 0.048 * a * (1 + g[s] * 3), this.b[s], x, 1, 0.026 * a, o, n, true);
        // single drops near the ear on hoods, puddles and signs
        ex.fill(0);
        let any = false;
        if (rnd.uni() < ((30 + 160 * r) * n) / SR) {
          const k = rnd.int(6);
          this.drip[s].set(k, rnd.range(900, 5200), rnd.range(0.006, 0.02), 1);
          ex[rnd.int(n)] = 0.09 * rnd.uni() ** 3;
          any = true;
        }
        if (any || !this.drip[s].quiet) this.drip[s].block(any ? ex : null, o, n, 0.7);
      }
      // the city never quite stops: tyres and fans many blocks away
      if (this.lc > 0.002) {
        const nz = rnd.int(65536),
          a = this.lc * (1 - 0.6 * this.snow);
        for (let i = 0; i < n; i++) x[i] = NOISE[(nz + i) & NOISE_MASK];
        pair(this.c[s], x, 0, 0.3 * a * (1 + g[2 + s] * 5), this.d[s], x, 1, 0.05 * a * (1 + g[3 - s] * 6), o, n, true);
      }
    }
    // the roof has hundreds of modes and every drop wakes a few others, most of them around 450 Hz: eight resonators
    // that take new places all the time. Fixed ones would hum a chord.
    if (rf > 0.01) {
      ex.fill(0);
      const hz = 90 * Math.pow(40, rnd.uni()),
        far = Math.log(hz / 450) / 1.6;
      this.spot = (this.spot + 1) & 7;
      this.pan.set(this.spot, hz, 0.1 * Math.pow(96 / hz, 0.67), 0.75 * Math.exp(-far * far));
      const pr = (140 + 900 * rf) / SR;
      for (let i = 0; i < n; i++) if (rnd.uni() < pr) ex[i] = rnd.next() * rnd.uni() ** 2 * 0.5 * smooth(0, 0.3, rf);
      this.pan.block(ex, roof, n, 0.21);
      this.rf.block(ex, roof, n, 1, 0.6 * clamp(rf + 0.3), true);
    } else if (!this.pan.quiet) this.pan.block(null, roof, n, 0.21);
  }
}
