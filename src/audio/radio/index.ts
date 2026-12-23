/** Main-thread side of the radio: which station is on, the card on screen, the music of the title screen, rush-hour
 *  songs, and the news of the road for the studio in the worker. */
import type { Ctx } from '../../game/api';
import type { Director } from '../director';
import { clamp } from '../dsp/util';
import type { Host } from '../host';
import { DIAL } from './names';
import type { FromStudio, ToStudio } from './worker';

const KEY = 'six.radio',
  OFF = DIAL.length;

/** level in the car (views.ts puts that 10 dB under the engine at full cry) and alone on the title screen */
const LEVEL = 1,
  TITLE = 0.85;

export class Radio {
  station = '';
  /** what is on, for whoever wants to show it */
  song: { title: string; artist: string } | null = null;
  /** a rush-hour song is running */
  rush = false;
  private dial = 1;
  private worker: Worker | null = null;
  private on: number | 'title' | 'off' = 'off';
  private wait = 0;
  private due: { at: number; f: () => void }[] = [];
  private worldT = 0;
  private rushIn = 300;
  private level = 0;
  private swish = false;

  constructor(
    private ctx: Ctx,
    private host: Host,
    private director: Director,
  ) {
    try {
      const s = localStorage.getItem(KEY);
      if (s !== null) {
        const i = DIAL.findIndex(d => d.id === s);
        this.dial = i < 0 ? OFF : i;
      }
    } catch {
      /* private mode */
    }
    this.station = this.dial < OFF ? DIAL[this.dial].name : '';
  }

  /** the audio thread is alive: build the studio and connect it */
  attach() {
    if (this.worker) return;
    const w = (this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'radio' })),
      c = new MessageChannel();
    w.onmessage = e => this.hear(e.data as FromStudio);
    w.onerror = e => console.warn('[radio]', e.message);
    this.host.send({ radio: c.port1 }, [c.port1]);
    this.tell({ t: 'port', port: c.port2 }, [c.port2]);
    this.on = 'off';
  }

  private tell(m: ToStudio, move: Transferable[] = []) {
    this.worker?.postMessage(m, move);
  }

  /** the clock of the music: it runs on when pictures are slow and stops when the sound does */
  private get now() {
    return this.host.ac?.currentTime ?? 0;
  }

  private later(sec: number, f: () => void) {
    this.due.push({ at: this.now + sec, f });
  }

  private hear(m: FromStudio) {
    if (m.t === 'talk') {
      this.host.send({ cmds: [{ t: 'talk', data: m.data }] }, [m.data.buffer as ArrayBuffer]);
      return;
    }
    if (m.t === 'rush') {
      this.later(m.wait, () => {
        this.rush = m.on;
        this.ctx.bus.emit('rush-hour', { on: m.on, seconds: m.seconds });
        if (m.on) this.card('Rush hour', `The next ${m.seconds} seconds count for more`);
      });
      return;
    }
    if (m.kind === 'title' || m.station !== this.on) return;
    if (m.kind === 'song' || m.kind === 'rush')
      this.later(m.wait, () => {
        this.song = { title: m.title, artist: m.artist };
        if (this.station && m.kind === 'song') this.card(this.station, `${m.title}, ${m.artist}`);
      });
    else if (m.tunedIn) this.card(this.station, DIAL[m.station].line);
  }

  private card(title: string, body: string) {
    const { mode } = this.ctx;
    if (mode === 'drive' || mode === 'photo') this.ctx.bus.emit('toast', { title, body, icon: 'radio', seconds: 2.5 });
  }

  /** next station, then off, then round again */
  next() {
    return this.tune((this.dial + 1) % (OFF + 1));
  }

  /** 0..4 stations, 5 off. The name changes at once, the music when the hand leaves the dial */
  tune(dial: number) {
    this.dial = dial;
    this.station = this.dial < OFF ? DIAL[this.dial].name : '';
    this.wait = 0.22;
    this.swish = true;
    this.song = null;
    this.drop();
    this.host.send({ cmds: [{ t: 'tune' }] });
    try {
      localStorage.setItem(KEY, this.dial < OFF ? DIAL[this.dial].id : 'off');
    } catch {
      /* private mode */
    }
    if (this.dial === OFF) this.card('Radio off', 'Just the car.');
    return this.station;
  }

  /** the studio turns to something else, so nothing it has announced will come, and a rush-hour song that was on is
   *  over */
  private drop() {
    this.due = [];
    if (this.rush) {
      this.rush = false;
      this.ctx.bus.emit('rush-hour', { on: false, seconds: 0 });
    }
  }

  update(dt: number, real: number) {
    const { ctx, director } = this,
      { mode } = ctx;
    for (let i = 0; i < this.due.length; i++) if (this.due[i].at <= this.now) this.due.splice(i--, 1)[0].f();
    if (dt > 0 && ctx.input.pressed('radio')) this.next();
    // ---- who plays now: the title theme, the station, nobody
    const S = ctx.settings,
      want =
        mode === 'boot'
          ? 'off'
          : mode === 'title'
            ? S.music > 0
              ? 'title'
              : 'off'
            : this.dial < OFF && S.radio > 0
              ? this.dial
              : 'off',
      tune = this.on !== want;
    if (tune && this.on === 'title' && this.level > 0.02) this.level = Math.max(0, this.level - real * 0.75);
    else if (tune && (this.wait -= real) <= 0) {
      const from = this.on;
      this.on = want;
      this.wait = 0;
      if (from === 'title') this.level = 0;
      else if (want !== 'title') this.level = LEVEL;
      director.musicBus = want === 'title' ? 'music' : 'radio';
      this.drop();
      this.tell({ t: 'tune', station: want, swish: this.swish });
      this.swish = false;
    } else if (!tune)
      this.level += clamp(
        (mode === 'title' ? TITLE : mode === 'cutscene' ? LEVEL * 0.45 : LEVEL) - this.level,
        -real * 1.2,
        real * 0.55,
      );
    director.musicLevel = this.level;
    // ---- the newsroom looks out of the window
    if ((this.worldT -= real) <= 0 && mode !== 'boot') {
      this.worldT = 4;
      const env = ctx.r.env,
        w = env.weather,
        near = ctx.traffic.near(ctx.player.pos, 260);
      let slow = 0;
      for (const a of near) if (Math.hypot(a.vel[0], a.vel[2]) < 3) slow++;
      const jam = near.length ? slow / near.length : 0,
        yr = Math.cos(((env.doy - 201) / 365) * 6.283),
        temp = 8.5 + 14 * yr + 4.5 * Math.cos(((env.hour - 15) / 24) * 6.283) - 5 * w.snow - 3 * w.rain;
      this.tell({
        t: 'world',
        world: {
          traffic: clamp(near.length / 70 + jam * 0.7),
          rain: w.rain,
          snow: Math.max(w.snowfall, w.snow * 0.5),
          fog: clamp(w.fog * 40),
          cloud: clamp(Math.max(w.clouds, w.overcast)),
          temp,
          hour: env.hour,
        },
      });
    }
    // ---- every four to eight minutes of free driving with the radio on
    if (dt > 0 && mode === 'drive' && !ctx.missions.active && typeof this.on === 'number' && !this.rush) {
      this.rushIn -= dt;
      if (this.rushIn <= 0) this.startRush();
    }
  }

  startRush(seconds = 90) {
    this.rushIn = 240 + 240 * Math.random() + seconds;
    this.tell({ t: 'rush', seconds });
  }

  dispose() {
    this.worker?.terminate();
    this.worker = null;
  }
}
