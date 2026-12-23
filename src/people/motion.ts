/** From what the simulation says (speed, stance, act) to what the skeleton plays: two clips and their blend, a pose for
 *  busy arms, and where the eyes go. Steps always cover the ground that was walked: the phase follows the distance, and
 *  below a comfortable speed the stride shrinks instead of slowing down. */
import { clamp, damp } from '../core/math';
import type { Assets, Clip } from './assets';
import { FLEE, type Person } from './sim';

/** metres per second of a clip at its own rhythm */
const natural = (c: Clip) => c.stride / c.sec;

export class Motion {
  private gait = 'walk';
  private old = '';
  private fade = 0;
  private ph = 0;
  private stance = 'idle';
  private was = '';
  private wasT = 0;
  private swap = 0;
  private ts = 0;
  private act = '';
  private ta = 0;
  private wa = 0;
  private arm = '';
  private arms = 0;
  private aw = 0;
  private still = 1;
  /** slips of the standing foot are measured in the lab with this: metres of body travel per cycle */
  stride = 1;

  get phase() {
    return this.ph;
  }

  reset(p: Person) {
    this.gait = p.look.gait;
    this.old = this.act = this.was = this.arm = '';
    this.fade = this.wa = this.aw = this.swap = 0;
    this.ph = (p.seed & 1023) / 1024;
    this.ts = (p.seed & 255) / 16;
    this.stance = p.stance;
    this.still = p.v > 0.3 ? 0 : 1;
  }

  /** writes clips, arms and head of the record at `o`; root, size and tilt are the caller's */
  write(p: Person, A: Assets, dt: number, rec: Float32Array, o: number) {
    const C = A.clips,
      body = p.look.body * A.frames,
      u = p.v / p.look.size[0],
      own = p.look.gait,
      dog = p.look.body === 2,
      flip = dog ? 0 : p.look.right === null && !p.open && !p.look.pockets && p.seed & 2 ? 1 : 0;
    let flipB = flip;
    const row = (at: number, c: Clip, t: number) => {
      const f = c.loop ? (t - Math.floor(t)) * c.n : clamp(t) * (c.n - 1),
        i = Math.floor(f),
        j = c.loop ? (i + 1) % c.n : Math.min(i + 1, c.n - 1);
      rec[at] = body + c.first + (c.loop ? i % c.n : i);
      rec[at + 1] = body + c.first + j;
      rec[at + 2] = f - i;
    };
    // gait for this speed, with some reluctance to change
    const n = natural(C[own]),
      fast = dog
        ? u > (this.gait === 'dog_trot' ? 1.4 : 1.7)
          ? 'dog_trot'
          : 'dog_walk'
        : own === 'jog'
          ? 'jog'
          : u > (this.gait === 'jog' ? 1.95 : 2.2)
            ? 'jog'
            : u > n * (this.gait === 'brisk' ? 1.18 : 1.3) && natural(C.brisk) > n
              ? 'brisk'
              : own;
    if (fast !== this.gait && this.fade <= 0) {
      this.old = this.gait;
      this.gait = fast;
      this.fade = 1;
    }
    if (this.fade > 0) this.fade -= dt / 0.35;
    const c = C[this.gait],
      amp = clamp(u / (0.55 * natural(c)));
    this.stride = c.stride * p.look.size[0] * Math.max(amp, 0.05);
    if (amp > 0.01) this.ph += (dt * u) / (c.stride * Math.max(amp, 0.05));
    this.ph -= Math.floor(this.ph);
    this.still = damp(this.still, 1 - amp, 14, dt);
    // standing: slow change from one stance to the next
    if (p.stance !== this.stance && this.swap <= 0) {
      this.was = this.stance;
      this.wasT = this.ts;
      this.stance = p.stance;
      this.swap = this.still > 0.05 ? 1 : 0;
      this.ts = p.seed % 7;
    }
    if (this.swap > 0) this.swap -= dt / 0.45;
    const st = C[this.stance] ?? C[dog ? 'dog_stand' : 'idle'];
    this.ts += dt / st.sec;
    // one-shots: into the clip fast, out of it slowly
    if (p.act !== this.act && p.act) {
      this.act = p.act;
      this.ta = 0;
    }
    if (this.act) {
      const loud = p.act === this.act;
      this.ta += dt;
      this.wa = loud ? Math.min(1, this.wa + dt / 0.09) : this.wa - dt / 0.35;
      if (this.wa <= 0) {
        this.wa = 0;
        this.act = '';
      }
    }
    if (this.act) {
      if (this.still > 0.5) row(o + 8, st, this.ts);
      else row(o + 8, c, this.ph);
      const a = C[this.act];
      row(o + 12, a, this.ta / a.sec);
      rec[o + 15] = this.wa;
      flipB = p.flip;
    } else if (this.fade > 0 && this.still < 0.5) {
      row(o + 8, C[this.old], this.ph);
      row(o + 12, c, this.ph);
      rec[o + 15] = 1 - this.fade;
    } else if (this.swap > 0 && this.still > 0.5) {
      row(o + 8, C[this.was] ?? st, this.wasT);
      row(o + 12, st, this.ts);
      rec[o + 15] = 1 - this.swap;
    } else {
      row(o + 8, c, this.ph);
      row(o + 12, st, this.ts);
      rec[o + 15] = this.still;
    }
    // arms: what is carried decides; a stance that needs the hand itself wins while standing
    const busy = this.still > 0.5 && (this.stance === 'phone' || this.stance === 'call'),
      r = p.look.right,
      want = p.open
        ? 'o_umbrella'
        : p.arms
          ? p.arms
          : r === 'cup'
            ? 'o_cup'
            : r === 'bag'
              ? 'o_bag'
              : r === 'phone' && !busy
                ? p.seed & 12
                  ? 'o_phone'
                  : 'o_call'
                : p.look.pockets && u < 1.9 && !this.act
                  ? 'o_pocket'
                  : '';
    if (want !== this.arm) {
      this.aw -= dt / 0.25;
      if (this.aw <= 0 || !this.arm) {
        this.arm = want;
        this.arms = want === 'o_pocket' || want === 'o_push' ? 3 : 1;
        this.aw = 0;
      }
    } else this.aw = damp(this.aw, busy && !p.open ? 0 : this.act && !p.open ? 0.35 : 1, 8, dt);
    rec[o + 16] = body + (C[this.arm] ?? C.o_cup).first;
    rec[o + 17] = this.arm ? Math.max(0, this.aw) : 0;
    rec[o + 18] = this.arms;
    rec[o + 7] = this.ph;
    const deep = this.act
      ? 0
      : this.arm === 'o_pocket' && this.aw > 0.5
        ? 3
        : this.stance === 'wait' && this.still > 0.75 && this.swap < 0.15
          ? 3 & ~(this.aw > 0.5 ? this.arms : 0)
          : 0; // hands in the pockets are not drawn
    p.lookX = damp(p.lookX, p.wantX, 5, dt);
    p.lookY = damp(p.lookY, p.wantY, 5, dt);
    const free = p.mode === FLEE ? 0.4 : 1;
    rec[o + 20] = p.lookX * free;
    rec[o + 21] = p.lookY * free;
    rec[o + 22] = p.look.body;
    rec[o + 11] = flip;
    rec[o + 23] = (rec[o + 23] & 1) | (flipB << 1) | (deep << 2);
  }
}
