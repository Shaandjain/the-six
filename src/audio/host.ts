/** The only file that touches Web Audio. Everything else is plain code that also runs in Node. */
import workletUrl from './worklet.ts?worker&url';
import type { Meter, ToAudio } from './dsp/protocol';

export class Host {
  ac: AudioContext | null = null;
  node: AudioWorkletNode | null = null;
  meter: Meter | null = null;
  /** why there is no sound, if so */
  problem = '';
  private loading: Promise<void> | null = null;
  private wanted = false;
  constructor(private onRun: () => void) {}

  get running() {
    return !!this.node && this.ac?.state === 'running';
  }

  /** build the graph early, so that the first click only has to say "go" */
  load() {
    return (this.loading ??= this.build().catch(e => {
      this.problem = String(e?.message ?? e);
      console.warn('[audio] no sound:', this.problem);
    }));
  }

  private async build() {
    if (typeof AudioContext === 'undefined' || typeof AudioWorkletNode === 'undefined')
      throw new Error('this browser has no AudioWorklet');
    const ac = (this.ac = new AudioContext({ sampleRate: 48000, latencyHint: 0.022 }));
    if (!this.wanted) await ac.suspend().catch(() => {});
    /* some browsers would start by themselves: nobody wants a page that makes noise before it is touched */ await ac.audioWorklet.addModule(
      workletUrl,
    );
    this.node = new AudioWorkletNode(ac, 'six-mixer', {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    });
    this.node.port.onmessage = e => {
      this.meter = e.data;
    };
    this.node.onprocessorerror = () => {
      this.problem = 'the audio thread stopped';
      console.error('[audio]', this.problem);
    };
    this.node.connect(ac.destination);
    let was = false;
    ac.onstatechange = () => {
      const now = this.running;
      if (now && !was) this.onRun();
      was = now;
    };
    if (this.wanted && ac.state !== 'running') await ac.resume().catch(() => {});
    if (this.running && !was) {
      was = true;
      this.onRun();
    }
  }

  /** allowed only after the player has clicked or pressed a key */
  async resume() {
    this.wanted = true;
    await this.load();
    if (this.ac && this.ac.state !== 'running' && this.ac.state !== 'closed') await this.ac.resume().catch(() => {});
  }

  async sleep() {
    if (this.ac?.state === 'running') await this.ac.suspend();
  }

  send(m: ToAudio, move: Transferable[] = []) {
    if (this.node) this.node.port.postMessage(m, move);
  }

  close() {
    this.node?.disconnect();
    void this.ac?.close();
    this.node = null;
    this.ac = null;
  }
}
