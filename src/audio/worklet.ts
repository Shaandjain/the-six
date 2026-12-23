/** The audio thread: owns the mixer, takes messages between blocks, reports meters ten times a second. */
import { Mixer } from './dsp/mixer';
import type { ToAudio } from './dsp/protocol';

declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}

declare function registerProcessor(name: string, c: unknown): void;
declare const currentTime: number;

/** `score` replays recorded messages at exact times: that is how the lab measures cost and renders clips faster than
 *  real time */
interface Options {
  processorOptions?: { score?: { t: number; m: ToAudio }[] };
}

class SixMixer extends AudioWorkletProcessor {
  private m = new Mixer();
  private n = 0;
  private radio: MessagePort | null = null;
  private spare = new Float32Array(128);
  private score: { t: number; m: ToAudio }[];

  constructor(o: Options) {
    super();
    this.score = o.processorOptions?.score ?? [];
    this.port.onmessage = e => this.take(e.data);
  }

  private take(d: ToAudio) {
    if (d.cmds) for (const c of d.cmds) this.m.cmd(c);
    if (d.ops) this.m.ops(d.ops);
    if (d.frame) this.m.frame(d.frame);
    if (d.solo !== undefined) this.m.solo = d.solo;
    if (d.radio) {
      this.radio = d.radio;
      d.radio.onmessage = e => {
        const q = e.data;
        if (q.flush !== undefined) this.m.radio.flush(q.flush);
        if (q.l) this.m.radio.push(q.l, q.r);
      };
    }
  }

  process(_in: Float32Array[][], out: Float32Array[][]) {
    while (this.score.length && this.score[0].t <= currentTime) this.take(this.score.shift()!.m);
    const o = out[0],
      L = o[0],
      R = o[1] ?? this.spare;
    this.m.process(L, R, L.length);
    if (++this.n % 37 === 0) {
      this.port.postMessage(this.m.meter());
      this.radio?.postMessage({ fill: this.m.radio.fill });
    }
    return true;
  }
}

registerProcessor('six-mixer', SixMixer);
