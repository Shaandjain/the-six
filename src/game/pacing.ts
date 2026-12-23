/** Even frame pacing and dynamic resolution.
 *  - renders on every n-th display callback, never "as fast as possible": 8/17/25 ms jitter feels worse than a steady 60
 *  - keeps at most two frames in flight, so steering lag does not grow when the GPU is the limit
 *  - lowers the internal resolution when frames are missed, probes upward now and then and backs off longer after every failed probe.
 *      GPU timers cannot be used for this: the clock drops when the GPU is not saturated, so they read high exactly when there is room.
 */
import type { Ctx } from './api';

const STEPS = [0.42, 0.5, 0.56, 0.62, 0.7, 0.8, 1];

export class Pacing {
  dpr = 1;
  /** display interval, ms */
  vsync = 16.7;
  /** callbacks per frame */
  div = 1;
  private i: number;
  private flying = 0;
  private last = 0;
  private count = 0;
  private deltas: number[] = [];
  private n = 0;
  private missed = 0;
  private rough = 0;
  private calm = 0;
  private patience = 10;
  private probing = false;

  constructor(private ctx: Ctx) {
    this.i = this.nearest(ctx.settings.renderScale);
  }

  private nearest(s: number) {
    let b = 0;
    STEPS.forEach((x, i) => {
      if (Math.abs(x - s) < Math.abs(STEPS[b] - s)) b = i;
    });
    return b;
  }

  get scale() {
    return STEPS[this.i];
  }

  reset() {
    this.i = this.nearest(this.ctx.settings.renderScale);
    this.n = this.missed = this.calm = 0;
    this.patience = 10;
  }

  /** Call on every animation callback; true = render now. */
  tick(now: number): boolean {
    if (this.last) {
      this.deltas.push(now - this.last);
      if (this.deltas.length === 90) {
        const d = this.deltas.sort((a, b) => a - b)[30];
        if (d > 3 && d < 40) this.vsync = d;
        this.deltas = [];
        this.div = Math.max(1, Math.round(1000 / this.ctx.settings.fps / this.vsync));
      }
    }
    this.last = now;
    if (++this.count < this.div || this.flying >= 2) return false;
    this.count = 0;
    return true;
  }

  /** Call after submitting; real = seconds since the previous rendered frame. */
  submitted(real: number) {
    this.flying++;
    this.ctx.gpu.queue.onSubmittedWorkDone().then(
      () => {
        this.flying--;
      },
      () => {
        this.flying = 0;
      },
    );
    if (!this.ctx.settings.dynamicRes || this.ctx.mode !== 'drive' || document.hidden || navigator.webdriver) return;
    if (real > 0.12) return; // a stall or a tab switch, not a slow frame
    if (real * 1000 > this.vsync * this.div * 1.35) this.missed++;
    if (++this.n < 60) return;
    const bad = this.missed / this.n,
      top = this.nearest(this.ctx.settings.renderScale);
    this.n = this.missed = 0;
    this.rough = bad > 0.04 ? this.rough + 1 : 0;
    // a second full of missed frames, or three in a row with a few: 53 fps instead of 60 is a stutter that never ends
    if ((bad > 0.2 || this.rough > 2) && this.i > 0) {
      if (this.probing) this.patience = Math.min(120, this.patience * 2);
      this.i--;
      this.calm = this.rough = 0;
      this.probing = false;
      this.apply();
    } else if (bad < 0.03) {
      if (++this.calm > 3) this.probing = false;
      if (this.calm >= this.patience && this.i < top) {
        this.i++;
        this.calm = 0;
        this.probing = true;
        this.apply();
      }
    } else this.calm = 0;
  }

  private apply() {
    this.ctx.r.resize(innerWidth * this.dpr, innerHeight * this.dpr, this.scale);
  }
}
