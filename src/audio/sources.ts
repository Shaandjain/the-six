/** Book-keeping between "this should sound here" and the operations the audio thread understands. Loops are declared
 *  again and again; what is no longer declared fades out. */
import type { Vec3 } from '../core/math';
import { SOUND_IDS, SOUNDS, soundIndex } from './catalogue';
import { OP_SET, OP_SIZE, OP_START, OP_STOP } from './dsp/protocol';

export interface Opts {
  gain?: number;
  rate?: number;
  vel?: Vec3;
  /** voice parameters */
  p?: number[];
  /** seconds this declaration holds */
  ttl?: number;
}

interface Rec {
  h: number;
  s: number;
  pos: Vec3 | null;
  vel: Vec3;
  gain: number;
  rate: number;
  p: number[];
  occ: number;
  /** looked at before */
  seen: boolean;
  until: number;
  sent: boolean;
  dirty: boolean;
  once: number[] | null;
}

const ZERO: Vec3 = [0, 0, 0];

export class Sources {
  now = 0;
  private live = new Map<string, Rec>();
  private out: number[] = [];
  private h = 1;
  private probe = 0;
  private warned = new Set<string>();

  get count() {
    return this.live.size;
  }

  private index(id: string) {
    const s = soundIndex(id);
    if (s < 0 && !this.warned.has(id)) {
      this.warned.add(id);
      console.warn(`[audio] no sound called "${id}". See src/audio/catalogue.ts`);
    }
    return s;
  }

  private write(op: number, r: Rec, loop: boolean) {
    const a = r.pos ?? ZERO,
      p = [0, 1, 2, 3].map(k => r.p[k] ?? (op === OP_START ? 0 : NaN));
    this.out.push(op, r.h, r.s, (loop ? 1 : 0) | (r.pos ? 2 : 0), ...a, ...r.vel, r.gain, r.rate, ...p, r.occ, 0);
  }

  /** does a building stand between the ear and this place? The director knows. */
  hidden: (at: Vec3) => boolean = () => false;

  /** one-shot. From behind a corner it comes by way of the walls opposite: duller, not gone */
  play(id: string, pos: Vec3 | null, o: Opts = {}) {
    const s = this.index(id);
    if (s < 0) return;
    const d = SOUNDS[SOUND_IDS[s]],
      at: Vec3 | null = d.bus === 'ui' ? null : pos && [...pos];
    this.write(
      OP_START,
      {
        h: this.h++,
        s,
        pos: at,
        vel: o.vel ?? ZERO,
        gain: o.gain ?? 1,
        rate: o.rate ?? 1,
        p: merge(d.p, o.p),
        occ: at && d.bus === 'city' && this.hidden(at) ? 0.6 : 0,
        seen: true,
        until: 0,
        sent: true,
        dirty: false,
        once: null,
      },
      false,
    );
  }

  /** declare a loop under a key. Moving sources call this every frame, places a few times a second with a longer
   *  ttl. */
  keep(key: string, id: string, pos: Vec3 | null, o: Opts = {}) {
    let r = this.live.get(key);
    const s = this.index(id);
    if (s < 0) return;
    if (r && r.s !== s) {
      this.drop(key);
      r = undefined;
    }
    if (!r) {
      r = {
        h: this.h++,
        s,
        pos: pos && [...pos],
        vel: ZERO,
        gain: 1,
        rate: 1,
        p: [...(SOUNDS[SOUND_IDS[s]].p ?? [])],
        occ: 0,
        seen: false,
        until: 0,
        sent: false,
        dirty: true,
        once: null,
      };
      this.live.set(key, r);
    }
    r.pos = pos && [pos[0], pos[1], pos[2]];
    r.vel = o.vel ?? ZERO;
    r.gain = o.gain ?? 1;
    r.rate = o.rate ?? 1;
    if (o.p) r.p = merge(r.p, o.p);
    r.until = this.now + (o.ttl ?? 0.12);
    r.dirty = true;
  }

  has(key: string) {
    return this.live.has(key);
  }

  drop(key: string) {
    const r = this.live.get(key);
    if (r) r.until = -1;
  }

  /** set parameter k for one message only (a trigger: doors, trackwork) */
  poke(key: string, k: number, v: number) {
    const r = this.live.get(key);
    if (r) {
      r.once = [k, v];
      r.dirty = true;
    }
  }

  /** once per picture: see whether a building hides the new loops, and look again at one of the others */
  look() {
    const all = [...this.live.values()].filter(r => r.pos);
    let fresh = 0;
    for (const r of all)
      if (!r.seen && fresh < 8) {
        fresh++;
        r.seen = true;
        r.occ = this.hidden(r.pos!) ? 1 : 0;
      }
    if (!fresh && all.length) {
      const r = all[this.probe++ % all.length];
      r.occ += ((this.hidden(r.pos!) ? 1 : 0) - r.occ) * 0.5;
    }
  }

  /** the audio thread starts late (first click): hand everything over again */
  resend() {
    for (const r of this.live.values()) {
      r.sent = false;
      r.dirty = true;
    }
  }

  flush(): Float32Array | undefined {
    for (const [k, r] of this.live) {
      if (r.until < this.now) {
        if (r.sent) this.out.push(OP_STOP, r.h, ...new Array(OP_SIZE - 2).fill(0));
        this.live.delete(k);
        continue;
      }
      if (!r.dirty) continue;
      const p = r.p;
      if (r.once) {
        r.p = [...p];
        r.p[r.once[0]] = r.once[1];
        r.once = null;
      }
      this.write(r.sent ? OP_SET : OP_START, r, true);
      r.p = p;
      r.sent = true;
      r.dirty = false;
    }
    if (!this.out.length) return undefined;
    const a = Float32Array.from(this.out);
    this.out.length = 0;
    return a;
  }

  clear() {
    for (const r of this.live.values()) r.until = -1;
    this.out.length = 0;
  }
}

const merge = (a: number[] = [], b: number[] = []) => {
  const o = [...a];
  b.forEach((v, i) => {
    if (v === v) o[i] = v;
  });
  return o;
};
