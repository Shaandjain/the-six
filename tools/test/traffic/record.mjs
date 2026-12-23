/** How something went wrong: a driver's mind in one line, the last seconds of everybody involved, and the place from
 *  above. */
import { Sheet } from './draw.mjs';

const WHY = ['free', 'red', 'sign', 'yield', 'room', 'halt', 'end', 'doors'],
  f1 = x => (Math.abs(x) > 1e5 ? '-' : +x.toFixed(1)),
  f2 = x => +x.toFixed(2);

/** where it is, what it does and why, whom it follows, which way it goes */
export function tell(sim, v) {
  const { net } = sim,
    t = v.track,
    l = t.way[v.k],
    n = t.way[v.k + 1],
    who = v.ahead < 0 ? (['', 'player', 'thing', 'person'][-v.ahead] ?? 'nobody') : sim.vs[v.ahead]?.id;
  return `${v.id} ${v.kind} ${f1(v.pos[0])},${f1(v.pos[2])} v ${f1(v.v)} acc ${f1(v.acc)} cmd ${f1(v.cmd)} ${WHY[v.why]}${v.cause === v.why ? '' : '/' + WHY[v.cause]} auth ${f1(v.auth - v.s)} lane ${l}${net.conn[l] ? 'c' : ''} ${f1(v.s - t.from[v.k])}/${f1(net.len[l])} to ${n}${'SRLU'[net.turn[n]] ?? ''} rank ${f1(v.rank[v.k + 1] ?? 0)} gap ${f1(v.gapA)} to ${who} off ${f2(v.off)}/${f2(v.offT)}${v.stuck > 1 ? ` stuck ${f1(v.stuck)}` : ''}${v.side ? ' side ' + v.side : ''}${v.back ? ' back ' + f1(v.back) : ''}${v.s < v.round.b ? ` round ${f1(v.round.b - v.s)}` : ''}${v.halt.s >= 0 ? ` halt ${f1(v.halt.s - v.s)}${v.halt.on ? ' on' : ''}` : ''}${v.hazard > 0 ? ' hazard' : ''}${v.mode ? ' mode ' + v.mode : ''}${v.kept ? ' kept' : ''}`;
}

/** Keeps the last seconds of everybody. */
export class Recorder {
  constructor(sim, seconds = 9, step = 0.5) {
    this.sim = sim;
    this.n = Math.ceil(seconds / step);
    this.step = step;
    this.next = 0;
    this.past = new Map();
  }

  sample() {
    const { sim, past } = this;
    if (sim.time < this.next && this.next - sim.time < 2 * this.step) return;
    this.next = sim.time + this.step;
    for (const v of sim.vs) {
      let l = past.get(v.id);
      if (!l) past.set(v.id, (l = []));
      l.push(`${sim.time.toFixed(1)} ${tell(sim, v)}`);
      if (l.length > this.n) l.shift();
    }
  }

  /** only the moments at which something had changed */
  story(ids) {
    for (const id of ids) {
      console.log(`-- ${id}`);
      let was = '';
      for (const l of this.past.get(id) ?? ['unknown']) {
        const now = l.replace(/^\S+ /, '').replace(/ stuck \S+/, '');
        if (now !== was) console.log(l.replace(` ${id} `, ' '));
        was = now;
      }
    }
  }
}

/** streets, lights, houses and vehicles around a point */
export function picture(file, sim, buildings, x, z, half = 90, me) {
  const S = new Sheet(x, z, half, 1400, 1050),
    b = buildings,
    { net, world } = sim;
  for (let i = 0; i + 1 < b.at.length; i++) {
    const a = b.at[i] * 2;
    if (Math.hypot(b.xz[a] * b.unit - x, b.xz[a + 1] * b.unit - z) > half * 3) continue;
    for (let k = b.at[i], e = b.at[i + 1]; k < e; k++) {
      const m = k + 1 < e ? k + 1 : b.at[i];
      S.line(
        b.xz[k * 2] * b.unit,
        b.xz[k * 2 + 1] * b.unit,
        b.xz[m * 2] * b.unit,
        b.xz[m * 2 + 1] * b.unit,
        [80, 80, 90],
      );
    }
  }
  for (let i = 0; i < net.n; i++) {
    net.locate(i, net.len[i] / 2);
    if (Math.hypot(net.x - x, net.z - z) > half * 2 + net.len[i]) continue;
    const P = net.P.subarray(net.at[i] * 4, net.at[i + 1] * 4),
      c = [
        [52, 62, 84],
        [92, 62, 40],
        [100, 40, 40],
        [40, 84, 56],
        [60, 60, 60],
      ][net.kind[i]];
    S.path(P, c, 0, 1, 4);
    if (net.stop[i] >= 0) {
      net.locate(i, net.stop[i]);
      const g =
        net.sig[i] < 0
          ? [180, 80, 200]
          : [
              [230, 40, 40],
              [240, 200, 40],
              [60, 220, 80],
            ][world.light(net.sig[i], net.grp[i])];
      S.line(net.x - net.dz * -1.4, net.z + net.dx * -1.4, net.x - net.dz * 1.4, net.z + net.dx * 1.4, g, 0.5);
    }
  }
  for (const v of sim.vs) {
    for (let m = 0; m < v.mods; m++) {
      const o = m * 5;
      S.box(
        v.box[o],
        v.box[o + 2],
        v.box[o + 3],
        v.hw,
        v.box[o + 4],
        v.mode ? [255, 170, 40] : v.braking ? [255, 120, 100] : [120, 200, 255],
      );
    }
    if (half < 130) S.text(v.pos[0] + 1.5, v.pos[2], v.id, [255, 255, 255], half < 40 ? 2 : 1);
  }
  if (me) S.box(me.pos[0], me.pos[2], me.yaw, 1, 2.3, [255, 255, 0]);
  return S.save(file);
}

/** `--catch stuck,overlap,hard,off,red --nth n`: whenever the audit notes such a thing, tells how the vehicles got
 *  there and draws the place; true after the nth */
export function caught(audit, recorder, buildings, what, nth, file, me) {
  const { sim } = recorder;
  for (recorder.read ??= 0; recorder.read < audit.notes.length; recorder.read++) {
    const hit = audit.notes[recorder.read];
    if (!what.split(',').some(w => hit.what.startsWith(w))) continue;
    recorder.found = (recorder.found ?? 0) + 1;
    console.log(`#${recorder.found} ${JSON.stringify(hit)}`);
    recorder.story(hit.ids.slice(0, 2));
    for (const v of sim.vs) if (hit.ids.includes(v.id)) console.log('now', tell(sim, v));
    console.log(
      '-- near',
      picture(file.replace('.png', `_${recorder.found}.png`), sim, buildings, hit.x, hit.z, 32, me),
    );
    if (me && Math.hypot(me.pos[0] - hit.x, me.pos[2] - hit.z) < 60)
      console.log(
        `-- he stands or drives at ${f1(me.pos[0])},${f1(me.pos[2])}, ${f1(me.speed)} m/s, in the way for ${f1(sim.idle)} s${sim.ghost ? `, seen as ${tell(sim, sim.ghost)}` : ''}`,
      );
    for (const v of sim.vs)
      if (!hit.ids.includes(v.id) && Math.hypot(v.pos[0] - hit.x, v.pos[2] - hit.z) < 18) console.log(tell(sim, v));
    if (recorder.found >= nth) return true;
  }
  return false;
}
