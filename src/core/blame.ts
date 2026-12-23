/** Who used the main thread in a frame: game modules and render passes by name. Off in normal play, switched on by the
 *  playtest bot (src/game/bot.ts). */
export const blame = {
  on: false,
  now: new Map<string, number>(),
  before: new Map<string, number>(),
  t: 0,
  /** a frame begins; the last one is kept in `before` */
  start() {
    if (!this.on) return;
    const m = this.before;
    this.before = this.now;
    this.now = m;
    m.clear();
    this.t = performance.now();
  },
  /** the time since the last call was spent by `name` */
  lap(name: string) {
    if (!this.on) return;
    const t = performance.now();
    this.now.set(name, (this.now.get(name) ?? 0) + t - this.t);
    this.t = t;
  },
  /** the last whole frame's biggest users, "city 21.3, sky 4.0" */
  top(n = 3, from = 0.8) {
    return [...this.before]
      .filter(e => e[1] >= from)
      .sort((a, b) => b[1] - a[1])
      .slice(0, n)
      .map(e => `${e[0]} ${e[1].toFixed(1)}`)
      .join(', ');
  },
};
