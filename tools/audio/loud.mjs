/** Loudness after ITU-R BS.1770-4 at 48 kHz: K weighting, 400 ms blocks every 100 ms, gates at -70 LUFS and 10 LU under
 *  the mean. */
class Bq {
  constructor(b, a) {
    this.b = b;
    this.a = a;
    this.x1 = this.x2 = this.y1 = this.y2 = 0;
  }

  run(x) {
    const { b, a } = this,
      y = b[0] * x + b[1] * this.x1 + b[2] * this.x2 - a[0] * this.y1 - a[1] * this.y2;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

const S1 = [
    [1.53512485958697, -2.69169618940638, 1.19839281085285],
    [-1.69065929318241, 0.73248077421585],
  ],
  S2 = [
    [1, -2, 1],
    [-1.99004745483398, 0.99007225036621],
  ];

export class Loud {
  constructor() {
    this.f = [0, 1].map(() => [new Bq(...S1), new Bq(...S2)]);
    this.e = 0;
    this.n = 0;
    this.h = [];
    this.peak = 0;
  }

  push(L, R, n = L.length) {
    for (let i = 0; i < n; i++) {
      const a = this.f[0][1].run(this.f[0][0].run(L[i])),
        b = this.f[1][1].run(this.f[1][0].run(R[i]));
      this.e += a * a + b * b;
      const p = Math.max(Math.abs(L[i]), Math.abs(R[i]));
      if (p > this.peak) this.peak = p;
      if (++this.n === 4800) {
        this.h.push(this.e / 4800);
        this.e = this.n = 0;
      }
    }
  }

  /** 400 ms values */
  get blocks() {
    const o = [];
    for (let i = 3; i < this.h.length; i++) o.push((this.h[i] + this.h[i - 1] + this.h[i - 2] + this.h[i - 3]) / 4);
    return o;
  }

  get lufs() {
    const l = z => -0.691 + 10 * Math.log10(z + 1e-12),
      m = a => a.reduce((x, y) => x + y, 0) / a.length;
    let g = this.blocks.filter(z => l(z) > -70);
    if (!g.length) return -99;
    const r = l(m(g)) - 10;
    g = g.filter(z => l(z) > r);
    return l(m(g));
  }

  get max() {
    return Math.max(-99, ...this.blocks.map(z => -0.691 + 10 * Math.log10(z + 1e-12)));
  }
}
