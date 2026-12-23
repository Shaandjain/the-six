/** The studio. Composes and renders the station that is on, a few seconds ahead of the speakers, and sends it straight
 *  to the audio thread. Every station has its own endless programme by the clock: tuning in lands in the middle of
 *  whatever is on, like a real radio. */
import { SR } from '../dsp/util';
import { renderTalk } from '../dsp/babble';
import { BASEMENT } from './basement';
import { HOUSE } from './house';
import { JAZZ } from './jazz';
import { FINE, IDENT, report, rush, sting, type World } from './jingles';
import { OFFPEAK } from './offpeak';
import { Player, seconds, type Song } from './song';
import { THIRTYFIVE } from './thirtyfive';
import { TITLE } from './title';

export type ToStudio =
  | { t: 'port'; port: MessagePort }
  | { t: 'tune'; station: number | 'title' | 'off'; swish: boolean }
  | { t: 'world'; world: World }
  | { t: 'rush'; seconds: number };

/** `wait` = seconds until it can be heard */
export type FromStudio =
  | {
      t: 'now';
      station: number;
      kind: 'song' | 'ident' | 'report' | 'title' | 'rush';
      title: string;
      artist: string;
      wait: number;
      tunedIn: boolean;
    }
  | { t: 'rush'; on: boolean; wait: number; seconds: number }
  | { t: 'talk'; data: Float32Array };

type Item = { kind: 'song' | 'ident' | 'report'; make: (take: number) => Song; sec: number };

const BOOKS = [HOUSE, OFFPEAK, BASEMENT, THIRTYFIVE, JAZZ],
  CHUNK = 4096,
  AHEAD = 2.7 * SR,
  LAP = 1.4;

let world: World = FINE,
  port: MessagePort | null = null,
  fill = 0,
  deck: Deck | null = null;

const say = (m: FromStudio, move: Transferable[] = []) => (self as unknown as Worker).postMessage(m, move);
const shelf = new Map<number, Item[]>();

function programme(st: number): Item[] {
  let p = shelf.get(st);
  if (p) return p;
  p = [];
  for (const make of BOOKS[st]) {
    p.push({ kind: 'song', make, sec: seconds(make()) });
    if (st === 0) p.push({ kind: 'report', make: () => report(world), sec: seconds(report(FINE)) });
    p.push({ kind: 'ident', make: IDENT[st], sec: seconds(IDENT[st]()) });
  }
  shelf.set(st, p);
  return p;
}

/** what is playing now and what comes next, overlapped so that there is never a hole */
class Deck {
  private st: number;
  private title: boolean;
  private list: Item[];
  private i = 0;
  private now: Player;
  private next: Player | null = null;
  private gone: Player | null = null;
  private goneG = 1;
  private x = new Float32Array(128);
  private y = new Float32Array(128);
  private rushAt = -1;
  private rushSec = 90;
  private take: number;

  constructor(st: number, title: boolean) {
    this.st = st;
    this.title = title;
    this.list = title ? [] : programme(st);
    this.take = Math.floor(Date.now() / 4e6) % 50;
    if (title) {
      this.now = new Player(TITLE[0]());
      say({
        t: 'now',
        station: -1,
        kind: 'title',
        title: this.now.song.title,
        artist: this.now.song.artist,
        wait: 0,
        tunedIn: true,
      });
      return;
    }
    const total = this.list.reduce((a, b) => a + b.sec - LAP, 0);
    let s = (Date.now() / 1000 + st * 517) % total;
    while (s > this.list[this.i].sec - LAP - 6) {
      s -= this.list[this.i].sec - LAP;
      this.i = (this.i + 1) % this.list.length;
    }
    if (s < 0) s = 0;
    const it = this.list[this.i];
    this.now = new Player(it.make(this.take));
    if (s > 1) this.now.seek(Math.floor(s * SR), 1.6);
    this.tell(it, true);
  }

  private tell(it: Item, tunedIn = false) {
    say({
      t: 'now',
      station: this.st,
      kind: it.kind,
      title: this.now.song.title,
      artist: this.now.song.artist,
      wait: fill / SR,
      tunedIn,
    });
  }

  private advance() {
    if (this.title) {
      this.gone = this.now;
      this.now = new Player(TITLE[0]());
      return;
    }
    this.gone = this.now;
    this.goneG = 1;
    if (this.i + 1 === this.list.length) this.take++;
    this.i = (this.i + 1) % this.list.length;
    const it = this.list[this.i];
    this.now = this.next ?? new Player(it.make(this.take));
    this.next = null;
    this.tell(it);
  }

  /** jingle first, then the best stretch of another song */
  rush(sec: number) {
    if (this.title) return;
    this.gone = this.now;
    this.goneG = 0.999;
    this.now = new Player(rush());
    this.rushSec = sec;
    this.rushAt = 0;
    say({ t: 'rush', on: true, wait: fill / SR + this.now.length / SR - LAP, seconds: sec });
  }

  private step() {
    const left = (this.now.length - this.now.at) / SR;
    if (this.rushAt === 0 && left < LAP) {
      const b = BOOKS[this.st],
        make = b[Math.floor(Math.random() * b.length) % b.length],
        s = make(this.take + 7);
      this.gone = this.now;
      this.goneG = 1;
      this.now = new Player(s);
      this.now.seek(Math.floor((((s.peak ?? 0) * 60) / s.bpm) * SR), 0.02);
      this.rushAt = this.rushSec * SR;
      say({
        t: 'now',
        station: this.st,
        kind: 'rush',
        title: s.title,
        artist: s.artist,
        wait: fill / SR,
        tunedIn: false,
      });
    } else if (this.rushAt > 0) {
      this.rushAt -= 128;
      if (this.rushAt <= 0 || left < LAP) {
        this.rushAt = -1;
        this.gone = this.now;
        this.goneG = 0.999;
        this.now = new Player(sting());
        say({ t: 'rush', on: false, wait: fill / SR, seconds: 0 });
      }
    } else if (left < LAP) this.advance();
  }

  render(L: Float32Array, R: Float32Array) {
    const { x, y } = this;
    for (let o = 0; o < L.length; o += 128) {
      this.step();
      this.now.block(x, y);
      L.set(x, o);
      R.set(y, o);
      const g = this.gone;
      if (g) {
        g.block(x, y);
        if (this.goneG < 1) this.goneG *= 0.988;
        const q = this.goneG;
        for (let i = 0; i < 128; i++) {
          L[o + i] += x[i] * q;
          R[o + i] += y[i] * q;
        }
        if (g.done || q < 0.004) this.gone = null;
      }
    }
  }
}

function pump() {
  if (!deck || !port) return;
  for (let n = 0; fill < AHEAD && n < 7; n++) {
    const l = new Float32Array(CHUNK),
      r = new Float32Array(CHUNK);
    deck.render(l, r);
    port.postMessage({ l, r }, [l.buffer, r.buffer]);
    fill += CHUNK;
  }
}

self.onmessage = (e: MessageEvent<ToStudio>) => {
  const m = e.data;
  if (m.t === 'port') {
    port = m.port;
    port.onmessage = q => {
      fill = q.data.fill;
      pump();
    };
    const data = renderTalk();
    say({ t: 'talk', data }, [data.buffer as ArrayBuffer]);
  } else if (m.t === 'world') world = m.world;
  else if (m.t === 'rush') deck?.rush(m.seconds);
  else {
    deck = null;
    fill = 0;
    port?.postMessage({ flush: m.swish });
    if (m.station !== 'off') {
      deck = new Deck(m.station === 'title' ? 0 : m.station, m.station === 'title');
      pump();
    }
  }
};
