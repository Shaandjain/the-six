/** What the hosts say between two songs: one link every three to four minutes on the station that is on, as subtitles
 *  while the music ducks. The city remembers finished missions here. */
import type { Missions } from './index';
import { short } from './run_cost';
import { text, type Line } from './run_talk';

/** first names on air; the traffic desk is called by its station in the callbacks */
const VOICE: Record<string, string> = {
    'THE ONES 98.2': 'PHILIPPA',
    'NEXT YEAR RADIO, AM 1967': 'DUTCHIE',
    'THE THIRTY-FIVE 104.8': 'MARGUERITE',
    'BASEMENT 91.4': 'AUNTIE REG',
  },
  ONES = [
    'zero',
    'one',
    'two',
    'three',
    'four',
    'five',
    'six',
    'seven',
    'eight',
    'nine',
    'ten',
    'eleven',
    'twelve',
    'thirteen',
    'fourteen',
    'fifteen',
    'sixteen',
    'seventeen',
    'eighteen',
    'nineteen',
  ],
  TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

/** 0..999 as it is spoken */
export const spoken = (n: number): string =>
  n < 0
    ? `minus ${spoken(-n)}`
    : n < 20
      ? ONES[n]
      : n < 100
        ? TENS[(n / 10) | 0] + (n % 10 ? `-${ONES[n % 10]}` : '')
        : `${ONES[(n / 100) | 0]} hundred${n % 100 ? ` and ${spoken(n % 100)}` : ''}`;

/** Air temperature in Toronto: the season, the time of day, a little less under cloud. */
export const airTemp = (doy: number, hour: number, overcast = 0) =>
  Math.round(
    9.5 -
      13.5 * Math.cos(((doy - 24) / 365) * 2 * Math.PI) -
      3.6 * Math.cos(((hour - 3.5) / 24) * 2 * Math.PI) * (1 - overcast * 0.6),
  );

const carnival = 213 /* 1 August */,
  same = (a: string, b: string) => {
    const n = (x: string) => x.toUpperCase().replace(/[^A-Z0-9.]/g, '');
    return n(a) === n(b) || n(b).includes(n(a).slice(0, 8));
  };

export class Radio {
  private left = 45;
  private next = new Map<string, number>();
  private crashes = 0;
  private failed = false;
  private snowed = false;
  private ago = 0;
  private top = { road: '', kmh: 0 };

  constructor(private M: Missions) {
    const { bus } = M.ctx;
    bus.on('collision', e => {
      if (e.other !== 'prop' && e.other !== 'ground' && e.impulse / M.ctx.player.mass > 4) this.crashes++;
    });
    bus.on('mission', e => {
      if (e.phase === 'fail') this.failed = true;
    });
    bus.on('weather', e => {
      this.snowed = e.name === 'snow';
    });
  }

  /** nothing for at least so long */
  rest(seconds: number) {
    this.left = Math.max(this.left, seconds);
  }

  update(dt: number) {
    const { M } = this,
      { ctx } = M,
      v = Math.abs(ctx.player.speed) * 3.6;
    this.ago += dt;
    if (v > this.top.kmh && M.rules.road) this.top = { road: M.rules.road, kmh: v };
    if (this.ago > 240) {
      this.ago = 0;
      this.top.kmh *= 0.6;
    }
    if (!ctx.audio.station || M.talk.busy) return;
    if ((this.left -= dt) > 0) return;
    this.left = 180 + ((ctx.time * 7) % 60);
    const L = this.pick(ctx.audio.station);
    if (L) void M.talk.say(L, { prio: 0, ttl: 6 });
  }

  /** What comes next on a station: something that just happened, the city's memory of a mission, a word about the road,
   *  then the list in its order. */
  pick(station: string): Line[] | null {
    const { M } = this,
      { ctx } = M,
      S = text.stations.find(s => same(station, s.name));
    if (!S) return null;
    const who = VOICE[S.name],
      env = ctx.r.env,
      say = (t: string): Line[] => this.lines(who, this.fill(t));
    const due = {
      'THE ONES 98.2': this.crashes >= 3,
      'NEXT YEAR RADIO, AM 1967': this.failed,
      'THE THIRTY-FIVE 104.8': this.snowed,
      'BASEMENT 91.4': env.hour >= 2 && env.hour < 5 && !M.save.data.once['basement late'],
    }[S.name];
    if (due) {
      this.crashes = 0;
      this.failed = this.snowed = false;
      if (who === 'AUNTIE REG') M.save.first('basement late');
      return say(S.special.line);
    }
    for (const [id, [host, line]] of Object.entries(text.callbacks))
      if (M.done(id) && (host === who || same(host, S.name)) && M.save.first(`callback ${id}`))
        return this.lines(who, line);
    const n = this.next.get(S.name) ?? Math.floor(ctx.time) % S.links.length;
    this.next.set(S.name, n + 1);
    if (who === 'PHILIPPA' && n % 3 === 2) return [[who, this.traffic(n)]];
    return say(S.links[n % S.links.length]);
  }

  /** "DUTCHIE: ... COLLEEN: ..." is a conversation, everything else belongs to the host */
  private lines(who: string, t: string): Line[] {
    const parts = t.split(/\b([A-Z][A-Z .]{2,}):\s/);
    if (parts.length < 3) return [[who, t]];
    const out: Line[] = [];
    for (let i = 1; i + 1 < parts.length; i += 2) out.push([parts[i].trim(), parts[i + 1].trim()]);
    return out;
  }

  private traffic(n: number): string {
    const { ctx, rules } = this.M,
      near = ctx.traffic.near(ctx.player.pos, 120),
      slow = near.filter(a => Math.hypot(a.vel[0], a.vel[2]) < 3).length,
      road = short(rules.road || 'Bay Street');
    if (n % 2)
      return `Allow extra time for ${['the couch', 'a film shoot pretending to be Boston', "somebody's marathon", 'a streetcar, then two more'][n % 4]}.`;
    return `${road} is ${near.length < 3 ? "clear. I've checked twice" : slow > 12 ? 'a parking lot, but a pretty one' : slow > 5 ? 'slower' : 'slow'}.`;
  }

  private fill(t: string): string {
    const { ctx, rules } = this.M,
      e = ctx.r.env,
      days = (((carnival - Math.floor(e.doy)) % 365) + 365) % 365;
    return t
      .replace('{road}', short(this.top.road || rules.road || 'Bay Street'))
      .replace('{speed}', spoken(Math.max(40, Math.round(this.top.kmh / 5) * 5)))
      .replace('{temp}', spoken(airTemp(e.doy, e.hour, e.weather.overcast)))
      .replace('{record}', 'twelve, twenty and six')
      .replace('{days_to_carnival}', spoken(days));
  }
}
