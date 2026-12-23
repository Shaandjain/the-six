/** Medals, number formats and "what cost you time" on the results card. */
import type { Ctx, Medal, MissionDef, Settings } from '../api';

export const mmss = (t: number, tenths = false) => {
  const s = Math.max(0, tenths ? Math.round(t * 10) / 10 : Math.round(t)),
    m = Math.floor(s / 60),
    r = s - m * 60;
  return `${m}:${tenths ? r.toFixed(1).padStart(4, '0') : String(r).padStart(2, '0')}`;
};

/** A score in the mission's own words: 62.4 °C, $461,000, 18 of 18 */
export function show(def: Pick<MissionDef, 'metric' | 'unit'>, v: number): string {
  if (def.metric === 'time') return mmss(v, true);
  const u = def.unit ?? '';
  if (u === '$') return '$' + Math.round(v).toLocaleString('en-CA');
  if (u === '°C') return `${v.toFixed(1)} °C`;
  if (u === '%') return `${Math.round(v)} %`;
  if (u === 's') return `${v.toFixed(1)} s`;
  return `${Math.round(v).toLocaleString('en-CA')}${u ? ' ' + u : ''}`;
}

/** Best medal a value earns. Smaller is better when gold is below bronze. `scale` stretches times on a shorter or
 *  longer map. */
export function medalFor(def: Pick<MissionDef, 'medals' | 'metric'>, v: number, scale = 1): Medal | null {
  const m = def.medals,
    k = def.metric === 'time' ? scale : 1,
    low = m.gold < m.bronze;
  for (const n of ['gold', 'silver', 'bronze'] as const) if (low ? v <= m[n] * k + 1e-6 : v >= m[n] - 1e-6) return n;
  return null;
}

/** What the chosen preset means for the stopwatch (game-feel.md 13.3), read from the settings it writes: factor on
 *  medal times, pace of the rivals. */
export const ease = (s: Pick<Settings, 'tc' | 'stability' | 'gearbox'>): { medals: number; rivals: number } =>
  s.tc === 3 && s.stability === 2
    ? { medals: 1.15, rivals: 0.88 }
    : s.tc === 0 && s.stability === 0
      ? { medals: 1, rivals: 1 }
      : { medals: 1, rivals: s.gearbox === 'manual' ? 0.98 : 0.94 };

/** seconds a leg takes at gold pace: 90 km/h in town, 200 on the expressway (dossier section 1) */
export const goldTime = (city: number, fast = 0) => city / 25 + fast / 55.56;

interface Cost {
  why: string;
  at: string;
  s: number;
  n: number;
}

const WALLS: Record<string, [string, string]> = {
    building: ['wall', 'walls'],
    barrier: ['barrier', 'barriers'],
    pole: ['pole', 'poles'],
    car: ['car', 'cars'],
    streetcar: ['streetcar', 'streetcars'],
    prop: ['bit of street furniture', 'bits of street furniture'],
    ground: ['hard landing', 'hard landings'],
    person: ['person', 'people'],
  },
  WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];

/** Watches a run and remembers where the seconds went. */
export class Costs {
  list: Cost[] = [];
  private still = 0;
  private where = '';
  private quiet = 0;
  constructor(private ctx: Ctx) {}

  add(why: string, s: number, at = '') {
    const c = this.list.find(c => c.why === why && c.at === at);
    if (c) {
      c.s += s;
      c.n++;
    } else this.list.push({ why, at, s, n: 1 });
  }

  /** `idle`: standing still is part of the job here */
  update(dt: number, idle: boolean) {
    const p = this.ctx.player;
    this.quiet -= dt;
    if (Math.abs(p.speed) < 0.6 && !idle) {
      if (!this.still) this.where = this.corner();
      this.still += dt;
    } else {
      if (this.still > 3) this.add('Stopped', this.still, this.where);
      this.still = 0;
    }
  }

  hit(other: string, speed: number) {
    if (this.quiet > 0 || speed < 1.5) return;
    this.quiet = 0.8;
    this.add(other, speed / 5);
  }

  /** name of the street that crosses here */
  private corner(): string {
    const { city, player: p } = this.ctx,
      h = city.nearestRoad(p.pos[0], p.pos[2], p.pos[1], 40);
    if (!h) return '';
    let best = '',
      bd = 45;
    for (const id of [h.edge.a, h.edge.b]) {
      const n = city.nodes[id],
        d = n ? Math.hypot(n.pos[0] - p.pos[0], n.pos[2] - p.pos[2]) : 1e9;
      if (d < bd) {
        const x = n.edges.map(e => city.edges[e].name).find(s => s && s !== h.edge.name);
        if (x) {
          best = x;
          bd = d;
        }
      }
    }
    return short(best || h.edge.name);
  }

  /** the three that cost most, as lines for the card */
  top(n = 3): [string, string][] {
    return [...this.list]
      .filter(c => c.s >= 1)
      .sort((a, b) => b.s - a.s)
      .slice(0, n)
      .map(c => {
        const w = WALLS[c.why];
        return [
          w
            ? `${WORDS[c.n] ?? c.n} ${w[c.n > 1 ? 1 : 0]}`
            : `${c.why}${c.at ? ` at ${c.at}` : ''}${c.n > 1 ? `, ${WORDS[c.n]?.toLowerCase() ?? c.n} times` : ''}`,
          `${Math.round(c.s)} s`,
        ];
      });
  }
}

/** "Spadina Avenue" -> "Spadina" */
export const short = (road: string) =>
  road.replace(/ (Street|Avenue|Road|Boulevard|Crescent|Drive|Way)\b/, '').replace(/ (East|West)$/, '');
