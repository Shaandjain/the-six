/** Things to find (dossier section 7): 58 places with a card, twelve lost articles for Norma at Bay Station, twelve
 *  development notices to drive through, three elephants nobody mentions, and after M10 one question: is this art? What
 *  was found is kept in the save, the rest is not on the map. */
import type { MissionMark } from '../api';
import type { Vec3 } from '../../core/math';
import { MAT } from '../../materials/table';
import type { MeshBuilder } from '../../render/instances';
import { XP } from '../progress';
import type { Roam, RoamPart, Scene } from '../roam';
import DATA from '../../../data/missions/finds.json';
import { bar, board, model, street } from './parts_world';
import { flat } from './run_route';
import { clamp } from './run_math';

interface Find {
  id: string;
  name: string;
  x: number;
  z: number;
  card: string;
  winter?: string;
}

const up = (t: string) => t[0].toUpperCase() + t.slice(1);

/** what it is, the find it stands at (or a point), and the answer */
const ART: [what: string, at: string | [number, number], yes: boolean][] = [
  ['The Archer', 'C12', true],
  ['The couch elephant', 'C03', true],
  ['The cows', 'C15', true],
  ['The steel tree full of birds', [-458, 184], true],
  ['The Ontario Line pit', [-26, 51], false],
  ['The couch on the Gardiner shoulder', [-1270, 1223], false],
  ['The cone on the step', 'C01', false],
  ['The shopping cart in the pond', 'C34', false],
];

/** a cardboard box with a tag: whatever it is, somebody wrote down where it was found */
const box = (b: MeshBuilder) => {
  b.box([0, 0.17, 0], [0.26, 0.17, 0.19], MAT.wood_painted, 0xff6fa0c8);
  b.box([0, 0.342, 0], [0.262, 0.004, 0.03], MAT.wood_painted, 0xffb8d4e4);
  bar(b, [0.262, 0.2, 0.1], [0.3, 0.05, 0.13], 0.045, 0.003, MAT.paint_white, 0xffffffff);
};

export function create(R: Roam): RoamPart {
  const { ctx, M } = R,
    { city, bus, audio } = ctx,
    { save } = M,
    b = city.bounds,
    onMap = (x: number, z: number) => x > b.min[0] && x < b.max[0] && z > b.min[1] && z < b.max[1],
    scenes: Scene[] = [];
  const has = (id: string) => save.data.found.includes(id),
    once = (k: string) => !!save.data.once[k];

  // ---- the 58: a find may lie in a courtyard, so it counts from the nearest street too
  const finds = (DATA.finds as Find[])
    .filter(f => onMap(f.x, f.z) || (R.missing.push(f.name), false))
    .map(f => {
      const h = city.nearestRoad(f.x, f.z, undefined, 80);
      return { ...f, pos: [f.x, city.ground(f.x, f.z).y, f.z] as Vec3, r: clamp((h?.dist ?? 17) + 8, 25, 75) };
    });
  const found = (f: (typeof finds)[number]) => {
    const cold = ctx.r.env.doy > 334 || ctx.r.env.doy < 121;
    save.find(f.id);
    audio.play('pickup');
    bus.emit('toast', { title: f.name, body: f.winter && cold ? f.winter : f.card, icon: 'pin', seconds: 7 });
    if (['C03', 'C08', 'C16'].every(has)) save.souvenir('a small elephant');
    M.place();
  };

  // ---- lost articles
  const lost = (DATA.lost as { what: string; x: number; z: number }[]).flatMap((l, i) => {
      const s = R.snap(`lost: ${l.what}`, l.x, l.z);
      return s ? [{ ...l, i, s }] : [];
    }),
    norma = R.snap('Bay Station, lost and found', -65.4, -2123.1),
    carried = () => lost.filter(l => once(`lost ${l.i}`) && !once(`handed ${l.i}`));
  let desk = 0;
  for (const l of lost)
    scenes.push({
      id: `lost ${l.i}`,
      pos: l.s.curb,
      near: 150,
      when: () => !once(`lost ${l.i}`),
      make(o) {
        const f = street(o, l.s),
          at = f.put(f.width / 2 + 0.7, 0);
        model(o, 'lost-article', box, [{ pos: at, yaw: f.yaw + 0.5 }]);
        const m = ctx.fx.marker(at, { kind: 'pickup', radius: 1.1 });
        let there = true;
        o.cleanup(() => {
          if (there) m.remove();
        });
        o.onUpdate(() => {
          if (!there || M.active || flat(ctx.player.pos, at) > 8.5 || Math.abs(ctx.player.speed) > 2.5) return;
          there = false;
          m.remove();
          save.first(`lost ${l.i}`);
          audio.play('pickup');
          bus.emit('toast', {
            title: up(l.what),
            body: `Lost article ${lost.filter(q => once(`lost ${q.i}`)).length} of ${lost.length}. For the desk at Bay Station`,
            icon: 'glove',
            seconds: 6,
          });
        });
      },
    });
  const counter = (dt: number) => {
    if (!norma || (desk -= dt) > 0) return;
    desk = 0.5;
    const mine = carried();
    if (!mine.length || flat(ctx.player.pos, norma.curb) > 28 || Math.abs(ctx.player.speed) > 0.5) return;
    desk = 12;
    if (save.first('norma')) void M.talk.say([['NORMA', 'Describe it. No, before you look at it.']], { ttl: 6 });
    for (const l of mine) save.first(`handed ${l.i}`);
    save.gain(XP.find * mine.length);
    audio.play('confirm');
    const n = lost.filter(l => once(`handed ${l.i}`)).length;
    bus.emit('toast', {
      title: mine.length > 1 ? `${mine.length} articles handed in` : up(mine[0].what),
      body: n < lost.length ? `${n} of ${lost.length} on the shelf` : 'All of them. She has something for you',
      icon: 'glove',
      seconds: 5,
    });
    if (n === lost.length && save.first('norma umbrella')) {
      void M.talk.say([['NORMA', "We've nine hundred of them, dear. It'd be a kindness."]], { ttl: 20 });
      save.souvenir('an umbrella');
    }
  };

  // ---- development notices: each one falls over, except the last
  const rows = (DATA.notices as { n: number; where: string; x: number; z: number; text: string }[]).flatMap(q => {
    const s = R.snap(`notice ${q.n}, ${q.where}`, q.x, q.z);
    return s ? [{ ...q, s, down: -1e9 }] : [];
  });
  for (const q of rows)
    scenes.push({
      id: `notice ${q.n}`,
      pos: q.s.curb,
      near: 220,
      when: () => ctx.time - q.down > 900,
      make(o) {
        const f = street(o, q.s),
          at = f.put(f.width / 2 + 1.5, 0),
          times = save.data.stats[`notice ${q.n}`] ?? 0,
          stands = q.n === 12,
          face = f.yaw,
          mid: Vec3 = [at[0], at[1] + 1.55, at[2]],
          B = board(o, {
            pos: mid,
            yaw: face,
            w: 1.9,
            h: 1.7,
            post: true,
            draw: (c, W, H) => notice(c, W, H, q.text, q.n, times),
          });
        let up = true;
        if (stands)
          model(
            o,
            'notice-foot',
            b => b.box([0, 0.25, 0], [0.5, 0.25, 0.3], MAT.concrete, 0xffb0b0b0),
            [{ pos: at, yaw: face }],
            { body: [0.5, 0.8, 0.12] },
          );
        o.onUpdate(() => {
          const p = ctx.player,
            d = flat(p.pos, at);
          if (!up || d > (stands ? 5 : 2.6) || Math.abs(p.speed) < (stands ? -1 : 2.5)) return;
          up = false;
          if (stands) {
            if (Math.abs(p.speed) > 4 || !save.first('notice 12')) {
              up = !once('notice 12');
              return;
            }
          } else {
            B.remove();
            q.down = ctx.time;
            ctx.fx.debris(mid, 'paper', 1, [...p.vel]);
            audio.play('wood', { pos: mid, gain: 0.9 });
          }
          save.stat(`notice ${q.n}`);
          save.gain(XP.notice);
          bus.emit('toast', { title: `Notice ${q.n} of 12`, body: q.text, icon: 'flag', seconds: 5 });
        });
      },
    });

  // ---- is this art? One question for each of eight things, asked when the camera is put away
  const art = ART.flatMap(([what, at, yes]) => {
    const q = typeof at === 'string' ? (DATA.finds as Find[]).find(f => f.id === at)! : { x: at[0], z: at[1] };
    return onMap(q.x, q.z) ? [{ what, x: q.x, z: q.z, yes }] : [];
  });
  let ask: { q: (typeof art)[number]; left: number } | null = null;
  const off = bus.on('mode', e => {
    if (e.from !== 'photo' || M.active || !M.done('M10')) return;
    const p = ctx.player.pos,
      q = art.find(a => Math.hypot(a.x - p[0], a.z - p[2]) < 75 && !once(`art ${a.what}`));
    if (q) {
      ask = { q, left: 7 };
      bus.emit('toast', { title: q.what, body: 'Is this art?', icon: 'camera', seconds: 6 });
    }
  });
  const answer = (dt: number) => {
    if (!ask) return;
    const yes = ctx.input.pressed('interact');
    M.prompt('interact', 'Yes, this is art');
    if (!yes && (ask.left -= dt) > 0) return;
    const right = yes === ask.q.yes;
    save.first(`art ${ask.q.what}`);
    if (right) save.stat('art right');
    M.prompt(null);
    audio.play(right ? 'confirm' : 'tick');
    bus.emit('toast', { title: right ? 'Correct.' : 'Interesting.', body: ask.q.what, icon: 'camera', seconds: 3 });
    ask = null;
  };

  // ---- the first time at a subway station
  const stations = city.pois.filter(p => p.kind === 'station');
  let tick = 0;
  return {
    scenes,
    marks: () =>
      finds
        .filter(f => has(f.id))
        .map((f): MissionMark => ({ id: f.id, kind: 'find', title: f.name, pos: f.pos, done: true })),
    update(dt) {
      counter(dt);
      answer(dt);
      if ((tick -= dt) > 0) return;
      tick = 0.15;
      const p = ctx.player.pos;
      for (const f of finds)
        if (
          Math.abs(f.pos[0] - p[0]) < f.r &&
          Math.abs(f.pos[2] - p[2]) < f.r &&
          flat(f.pos, p) < f.r &&
          Math.abs(f.pos[1] - p[1]) < 7 &&
          !has(f.id)
        ) {
          found(f);
          break;
        }
      for (const s of stations)
        if (Math.abs(s.pos[0] - p[0]) < 40 && Math.abs(s.pos[2] - p[2]) < 40 && save.first(`station ${s.id}`))
          save.gain(XP.station);
    },
    pause(on) {
      if (on && ask) {
        ask = null;
        M.prompt(null);
      }
    },
    dispose: off,
  };
}

/** The white board of the city's planning department. Every time it comes back the building is taller. */
function notice(c: CanvasRenderingContext2D, W: number, H: number, text: string, n: number, times: number) {
  const F = '"Helvetica Neue", Arial, sans-serif';
  c.fillStyle = '#f6f6f2';
  c.fillRect(0, 0, W, H);
  c.fillStyle = '#1c4f9c';
  c.fillRect(0, 0, W, 26);
  c.fillStyle = '#ffffff';
  c.font = `700 15px ${F}`;
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  c.fillText('DEVELOPMENT NOTICE', 9, 14);
  c.fillStyle = '#14161a';
  let px = 21,
    L: string[] = [];
  const wrap = () => {
    c.font = `700 ${px}px ${F}`;
    L = [''];
    for (const w of text.split(' ')) {
      const t = L[L.length - 1] ? `${L[L.length - 1]} ${w}` : w;
      if (c.measureText(t).width > W - 18) L.push(w);
      else L[L.length - 1] = t;
    }
  };
  do wrap();
  while (L.length * (px + 4) > 86 && --px > 9);
  L.forEach((l, i) => c.fillText(l, 9, 46 + i * (px + 4)));
  // the building as a line drawing, a few storeys more every week
  const floors = 7 + times * 3,
    x = W - 52,
    base = H - 12,
    h = Math.min(H - 60, 24 + floors * 2.2);
  c.strokeStyle = '#1c4f9c';
  c.lineWidth = 1.4;
  c.strokeRect(x, base - h, 30, h);
  for (let y = base - h + 5; y < base - 2; y += 5) {
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + 30, y);
    c.stroke();
  }
  c.font = `500 9px ${F}`;
  c.fillStyle = '#40444c';
  c.fillText(`File ${String(26100 + n * 37)}`, 9, H - 26);
  c.fillText(times ? `Revised: ${times * 3} storeys more` : 'Comments welcome until last week', 9, H - 13);
}
