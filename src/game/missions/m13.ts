/** M13 NEXT YEAR: a parade for nobody that turns into one. Four people stand along the way; whoever waves back tells
 *  two more further on, so the street fills up as far as you wave. Keep 20 to 30 km/h (15 to 35 for the judge), stop
 *  for reds, one wave reaches everybody within eight metres of the car. */
import type { MissionCourse, MissionDef, MissionRun } from '../api';
import { clamp, damp, quat, type Vec3 } from '../../core/math';
import { MeshBuilder } from '../../render/instances';
import {
  aboard,
  ahead,
  around,
  chat,
  copies,
  core,
  curb,
  escort,
  figure,
  honest,
  lasting,
  onGround,
  pebble,
  place,
  readout,
  rgb,
  shots,
  sign,
  stopsAtRed,
  stuff,
  tube,
  words,
  type Draw,
} from './parts_c';
import { dress, person, walk, type Thing } from './parts_world';
import { seeded } from './run_math';
import { flat, Path } from './run_route';
import { dossier } from './run_talk';

const REACH = 8,
  LO = 15,
  HI = 35,
  PATIENCE = 5;

/** nobody yet, waiting at the curb, has waved back */
const NOBODY = 0,
  THERE = 1,
  WAVED = 2;

interface Fan {
  s: number;
  pos: Vec3;
  yaw: number;
  /** how many waves it takes, 9 = never */
  needs: number;
  look: string;
  id: number;
}

const LOOKS = [
  'runner',
  'cook',
  'worker',
  'nurse',
  'home',
  'office',
  'grandma',
  'student',
  'courier',
  'kid',
  'home',
  'shop',
];

/** Everybody who may stand along the route. The gaps close towards City Hall: a street of single people ends in a
 *  crowd. */
function parade(m: MissionRun, C: MissionCourse) {
  const { ctx } = m,
    own = lasting(m),
    rnd = seeded(1967),
    path = new Path(C.pts),
    fans: Fan[] = [],
    S = { state: [] as number[], waved: 0, strikes: 0 };
  for (let i = 0, last = 30; i < 64; i++) {
    const s0 = Math.max(last + 5, 64 + (C.length - 74) * (1 - (1 - i / 63) ** 1.7)),
      side = i % 2 && curb(m, C, s0, 1)?.oneway ? -1 : 1,
      q = curb(m, C, s0, side, 1.1 + rnd() * 0.7);
    if (!q || q.s > C.length - 6) continue; // on a two-way street the far sidewalk is out of reach
    last = q.s;
    const n = fans.length;
    fans.push({
      s: q.s,
      pos: q.pos,
      yaw: q.yaw,
      needs: n < 4 ? 1 : rnd() < 0.1 ? 9 : rnd() < 0.24 ? 2 : 1,
      look: LOOKS[Math.floor(rnd() * LOOKS.length)],
      id: 0,
    });
    S.state.push(n < 4 ? THERE : NOBODY);
  }
  let along = 0,
    waving = 0,
    rest = 0;
  const replies: { t: number; i: number }[] = [],
    asked = new Map<number, number>();
  /** word gets around: two more come out of their doors, far enough on to be there in time */
  const tell = () => {
    let n = 2;
    for (let i = 0; i < fans.length && n; i++)
      if (S.state[i] === NOBODY && fans[i].s > along + 120) {
        S.state[i] = THERE;
        n--;
      }
  };
  /** metres from the bodywork, not from the middle of the car */
  const gap = (f: Fan) => {
    const p = ctx.player,
      dx = f.pos[0] - p.pos[0],
      dz = f.pos[2] - p.pos[2],
      s = Math.sin(p.yaw),
      c = Math.cos(p.yaw);
    return Math.hypot(
      Math.max(0, Math.abs(dx * c - dz * s) - p.dims.width / 2),
      Math.max(0, Math.abs(dx * s + dz * c) - p.dims.length / 2),
    );
  };
  return m.use({
    fans,
    state: S,
    /** somebody within reach has not answered yet, and Lorne has his hand free */
    near: false,
    get there() {
      return S.state.filter(k => k !== NOBODY).length;
    },
    /** 0..1: Lorne's arm is up */
    get arm() {
      return waving;
    },
    wave() {
      if (rest > 0) return;
      rest = 1.15;
      fans.forEach((f, i) => {
        if (S.state[i] !== THERE || gap(f) > REACH) return;
        const n = (asked.get(i) ?? 0) + 1;
        asked.set(i, n);
        if (n >= f.needs) replies.push({ t: 0.25 + 0.5 * ((i * 0.618) % 1), i });
      });
    },
    update(dt: number) {
      const p = ctx.player.pos,
        at = path.find(p[0], p[2], along, 60, 120);
      along = at.d < 50 ? at.s : path.find(p[0], p[2]).s;
      if (rest > 0) rest -= dt;
      waving = damp(waving, rest > 0.2 ? 1 : 0, 7, dt);
      this.near = false;
      for (const r of [...replies])
        if ((r.t -= dt) <= 0) {
          replies.splice(replies.indexOf(r), 1);
          if (S.state[r.i] !== THERE) continue;
          S.state[r.i] = WAVED;
          S.waved++;
          const g = figure(m, fans[r.i].id);
          if (g) g.wave = true;
          tell();
          m.signal('waved', { n: S.waved });
        }
      fans.forEach((f, i) => {
        if (S.state[i] === THERE && f.needs < 9 && rest <= 0 && gap(f) < REACH - 0.4) this.near = true;
        const d = flat(p, f.pos),
          here = S.state[i] !== NOBODY;
        if (here && d < 165 && !f.id) {
          const out = f.s - along > 40 && i > 3;
          f.id = person(own, out ? around(f.pos, f.yaw)(0, 0, -3.4) : f.pos, f.yaw, { look: f.look });
          if (out) walk(m, f.id, f.pos, f.yaw);
          const g = figure(m, f.id);
          if (g) g.wave = S.state[i] === WAVED;
        } // out of a door and over to the curb
        else if (f.id && (!here || d > 190)) {
          ctx.people.despawn(f.id);
          f.id = 0;
        }
      });
    },
    save: () => structuredClone(S),
    load(s: typeof S) {
      Object.assign(S, structuredClone(s), { strikes: Math.min(1, s.strikes) });
      replies.length = 0;
      asked.clear();
      along = 0;
      fans.forEach((f, i) => {
        const g = figure(m, f.id);
        if (g) g.wave = S.state[i] === WAVED;
      });
    },
  });
}

/** A parade has a pace. Five seconds outside it and people go back to their coffee; at the third time there is no
 *  parade left. Red lights and whoever stands in the way are excuses. */
function pace(m: MissionRun, S: { strikes: number }) {
  const { ctx } = m,
    M = core(m);
  let out = 0,
    excuse = 6,
    shown = false;
  m.advice.cap = 25 / 3.6;
  stopsAtRed(m);
  const strike = (why: string) => {
    out = 0;
    excuse = 5;
    S.strikes++;
    ctx.hud.toast('The parade is breaking up', `${why} · ${S.strikes} of 3`, 4);
    ctx.audio.play('warn');
  };
  m.on({ on: 'red-light', nth: 0, when: () => m.clock.running }, () => strike('A parade stops for reds'));
  m.use({
    update(dt) {
      if (!m.clock.running) return;
      if (S.strikes >= 3) m.fail('The parade broke up');
      const p = ctx.player,
        v = Math.abs(p.speed) * 3.6,
        R = M.rules.ahead,
        queue = ctx.traffic.near(around(p.pos, p.yaw)(0, 0, 9), 7).some(a => Math.hypot(a.vel[0], a.vel[2]) < 4);
      excuse = (R && R.state !== 2 && R.dist < 75) || queue || m.left < 40 ? 5 : excuse - dt;
      const bad = v > HI || (v < LO && excuse <= 0),
        say = out > 1.2;
      out = bad ? out + dt : Math.max(0, out - 2 * dt);
      if (out >= PATIENCE) strike(v > HI ? 'Too fast' : 'Too slow');
      if (say) ctx.hud.timer(`${v > HI ? 'Slower' : 'Faster'} ${Math.ceil(PATIENCE - out)}`, true);
      else if (shown) ctx.hud.timer(null);
      shown = say;
    },
    dispose() {
      ctx.hud.timer(null);
    },
  });
}

// ---------------------------------------------------------------- what is made for it
/** The permit is real. It has been renewed `n` times since 1986, and every stamp is still on it. */
const permit =
  (n: number): Draw =>
  (c, W, H) => {
    c.fillStyle = '#f3efe2';
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#1d3f7a';
    c.fillRect(0, 0, W, H * 0.13);
    c.fillStyle = '#fff';
    words(c, ['PERMIT TO HOLD A PARADE'], W * 0.05, H * 0.02, W * 0.9, H * 0.1);
    c.fillStyle = '#22252b';
    words(c, ['CHAMPIONSHIP'], W * 0.08, H * 0.16, W * 0.84, H * 0.15);
    words(c, ['Date: to be confirmed'], W * 0.08, H * 0.31, W * 0.84, H * 0.07, { weight: 500 });
    words(c, ['Church · Wellington · Bay · City Hall'], W * 0.08, H * 0.38, W * 0.84, H * 0.05, { weight: 400 });
    const r = seeded(58);
    for (let i = 0; i < n; i++) {
      const last = i === 40;
      c.save();
      c.globalAlpha = last ? 0.95 : 0.66;
      c.strokeStyle = c.fillStyle = '#b3271e';
      c.translate(
        W * (0.13 + 0.185 * (i % 5)) + (r() - 0.5) * 3,
        H * (0.49 + 0.056 * Math.floor(i / 5)) + (r() - 0.5) * 2,
      );
      c.rotate((r() - 0.5) * 0.5);
      if (last) c.scale(1.7, 1.7);
      c.lineWidth = 0.28;
      c.strokeRect(-W * 0.082, -H * 0.022, W * 0.164, H * 0.044);
      words(c, [last ? 'NEXT YEAR' : `RENEWED ${1986 + i}`], -W * 0.078, -H * 0.02, W * 0.156, H * 0.04);
      c.restore();
    }
  };

/** felt pennant: a blue triangle, the letters sewn on */
const PENNANT: Draw = (c, W, H) => {
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(W, H / 2);
  c.lineTo(0, H);
  c.closePath();
  c.fillStyle = '#163a82';
  c.fill();
  c.fillStyle = '#f2efe6';
  c.fillRect(0, H * 0.02, W * 0.07, H * 0.96);
  words(c, ['1967, 20__'], W * 0.1, H * 0.22, W * 0.58, H * 0.56, { weight: 800 });
};

/** a tweed sleeve from the elbow up, a cuff and an open hand */
function sleeve(b: MeshBuilder) {
  const Z: Vec3 = [0, 0, 1],
    T = rgb(0x6b5a45),
    H = rgb(0xd9a98c),
    skin = stuff('skin');
  tube(
    b,
    [
      [0, -0.05, 0, 0],
      [0, -0.03, 0, 0.056],
      [0, 0.08, 0, 0.056],
      [0, 0.2, 0, 0.049],
      [0, 0.262, 0, 0.047],
      [0, 0.265, 0, 0],
    ],
    stuff('cloth', 0.9, 0.4),
    T,
    14,
    Z,
  );
  tube(
    b,
    [
      [0, 0.255, 0, 0],
      [0, 0.256, 0, 0.039],
      [0, 0.282, 0, 0.038],
      [0, 0.284, 0, 0],
    ],
    stuff('cloth', 0.8, 0.2),
    rgb(0xe9e6dd),
    14,
    Z,
  );
  tube(
    b,
    [
      [0, 0.27, 0, 0],
      [0, 0.28, 0, 0.026],
      [0, 0.31, 0, 0.025],
      [0, 0.33, 0, 0.022],
    ],
    skin,
    H,
    12,
    Z,
  );
  pebble(b, [0, 0.365, 0], [0.043, 0.05, 0.016], 0.55, skin, H);
  for (let k = 0; k < 4; k++) {
    const x = (k - 1.5) * 0.021,
      l = [0.066, 0.078, 0.072, 0.056][k];
    tube(
      b,
      [
        [x, 0.4, 0, 0.0095],
        [x * 1.12, 0.4 + l * 0.6, 0.002, 0.0092],
        [x * 1.2, 0.4 + l, 0.004, 0.0075],
        [x * 1.21, 0.406 + l, 0.004, 0],
      ],
      skin,
      H,
      8,
      Z,
    );
  }
  tube(
    b,
    [
      [0.034, 0.345, 0, 0.012],
      [0.058, 0.375, 0.004, 0.0105],
      [0.07, 0.405, 0.006, 0.008],
      [0.072, 0.411, 0.006, 0],
    ],
    skin,
    H,
    8,
    Z,
  );
}

/** a marching band's bass drum on its stand and a folding chair, waiting since 1993 */
function drum(b: MeshBuilder) {
  const n = 36,
    y = 0.98,
    R = 0.36,
    W = 0.2,
    shell = stuff('plain', 0.32),
    skin = stuff('cloth', 0.6, 0.1),
    chrome = stuff('metal', 0.22),
    cream = rgb(0xe9e4d6);
  const hoop = (r: number, x0: number, x1: number, color: number) => {
    for (let i = 0; i < n; i++) {
      const P = (k: number, x: number) => {
        const a = (k / n) * 2 * Math.PI;
        return b.vert(
          [x, y + Math.cos(a) * r, Math.sin(a) * r],
          [0, Math.cos(a), Math.sin(a)],
          [a * r, x],
          shell,
          color,
        );
      };
      b.quad(P(i, x0), P(i, x1), P(i + 1, x1), P(i + 1, x0));
    }
  };
  hoop(R, -W, W, rgb(0x163a82));
  hoop(R + 0.018, W - 0.035, W + 0.012, cream);
  hoop(R + 0.018, -W - 0.012, 0.035 - W, cream);
  for (const s of [-1, 1]) {
    const c = b.vert([s * (W + 0.004), y, 0], [s, 0, 0], [0, 0], skin, rgb(0xf0ebdc)),
      f = b.n;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * 2 * Math.PI;
      b.vert([s * (W + 0.004), y + Math.cos(a) * R, Math.sin(a) * R], [s, 0, 0], [0, 0], skin, rgb(0xe6dfcd));
    }
    for (let i = 0; i < n; i++)
      if (s > 0) b.tri(c, f + i, f + i + 1);
      else b.tri(c, f + i + 1, f + i);
  }
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * 2 * Math.PI,
      r = R + 0.03;
    tube(
      b,
      [
        [-W - 0.01, y + Math.cos(a) * r, Math.sin(a) * r, 0.004],
        [W + 0.01, y + Math.cos(a) * r, Math.sin(a) * r, 0.004],
      ],
      chrome,
      rgb(0xd8dade),
      6,
    );
  }
  for (const x of [-0.16, 0.16])
    for (const s of [-1, 1])
      tube(
        b,
        [
          [x * 1.5, 0, s * 0.3, 0.011],
          [x, 0.62, s * 0.05, 0.011],
          [x, 0.7, s * 0.2, 0.011],
        ],
        chrome,
        rgb(0xb9bcc2),
        8,
      );
  pebble(b, [0.02, 0.42, 0.62], [0.2, 0.018, 0.2], 0.3, stuff('plain', 0.5), rgb(0x8c3a2a));
  for (const x of [-0.17, 0.2])
    for (const z of [0.45, 0.79])
      tube(
        b,
        [
          [x, 0, z, 0.011],
          [x, 0.41, z, 0.011],
        ],
        chrome,
        rgb(0x9fa3a8),
        6,
      );
}

/** The sheet on its post at the curb: where it starts, and where the clerk stands with the stamp. `on` = metres further
 *  along the sidewalk. */
const posted = (m: MissionRun, C: MissionCourse, s: number, on = 0) => {
  const q = curb(m, C, s, 1, 0.5),
    a = q ? { pos: q.pos, yaw: q.yaw - Math.PI / 2 } : C.at(s, 4),
    foot = onGround(m, around(a.pos, a.yaw)(0, 0.3, on));
  return { yaw: a.yaw, foot, eye: around(foot, a.yaw) };
};

/** in front of the car where it comes to a stand at City Hall */
const finish = (m: MissionRun, C: MissionCourse) => posted(m, C, C.length - 6);

const M13: MissionDef = {
  ...dossier('M13'),
  intro(m) {
    // the permit, the empty square at the other end, and the whole parade
    const C = m.course('M13'),
      { eye } = posted(m, C, 7),
      Q = m.at('bay-queen').pos,
      n = around(Q, 0),
      up = (p: Vec3, h: number): Vec3 => {
        const g = onGround(m, p);
        return [g[0], g[1] + h, g[2]];
      };
    return shots(m, [
      { s: 1.7, from: eye(0.75, 1.62, -1.35), to: eye(0.45, 1.6, -1.05), look: eye(-0.05, 1.56, 0), fov: 34 },
      { s: 1.2, from: up(n(-9, 0, -7), 1.5), to: up(n(-12, 0, -4.5), 1.6), look: n(-128, 27, 150), fov: 50 },
      { s: 1.1, from: [3.7, 1.15, -3.5], to: [3.3, 1.25, -1.9], look: [0.5, 1.05, 0.4], fov: 40, local: true },
    ]);
  },
  outro(m) {
    // one more stamp, the street, and from higher up how much of a street it became
    const { eye } = finish(m, m.course('M13')),
      f = around(m.ctx.player.pos, m.ctx.player.yaw);
    return shots(m, [
      { s: 4, from: eye(0.62, 1.6, -1.15), to: eye(0.3, 1.58, -0.95), look: eye(-0.03, 1.53, 0), fov: 34 },
      { s: 5.5, from: [4.6, 1.0, -5.4], to: [3.2, 1.2, -6.2], look: [0.8, 1.2, 0.5], fov: 38, local: true },
      { s: 34, from: f(-4, 5, -15), to: f(-6, 11, -38), look: f(3, 1.5, 4), fov: 46 },
    ]);
  },
  async run(m) {
    honest(m);
    const { ctx } = m,
      H = ctx.hud,
      C = m.course('M13'),
      P = parade(m, C),
      S = P.state,
      rnd = seeded(5),
      show = readout(m, 'waves'),
      noise = ctx.audio.loop('crowd', { gain: 0 });
    let t = 0;
    m.cleanup(() => noise.stop());
    // the passenger's arm, his two pennants, and the constable who comes with the permit
    const arm = copies(m, 'lorne-arm', 1, sleeve),
      pole = copies(m, 'pennant-pole', 2, b =>
        tube(
          b,
          [
            [0, 0, 0, 0.004],
            [0, 0.44, 0, 0.0035],
            [0, 0.445, 0, 0],
          ],
          stuff('plain', 0.4),
          rgb(0xf4f2ea),
          6,
          [0, 0, 1],
        ),
      ),
      pennants = [-1, 1].map(() => sign(m, { w: 0.46, h: 0.27, kind: 'cloth', draw: PENNANT }));
    aboard(m, (at, q) => {
      arm.put(
        0,
        at([0.8, 0.97, 0.02]),
        quat.mul(
          q,
          quat.mul(quat.axis([0, 0, 1], -0.62 + P.arm * (0.5 + Math.sin(t * 9.5) * 0.42)), quat.axis([0, 1, 0], 1.2)),
        ),
      );
      pennants.forEach((f, i) => {
        const s = i ? 1 : -1,
          out = quat.axis([0, 0, 1], -s * 0.16),
          top = quat.rot(out, [0, 0.31, 0.23]);
        pole.put(i, at([s * 0.7, 1.13, 0.42]), quat.mul(q, out));
        f.put(
          at([s * 0.7 + top[0], 1.13 + top[1], 0.42 + top[2]]),
          quat.mul(q, quat.mul(out, quat.fromYaw(-Math.PI / 2))),
        );
      });
    });
    const police = escort(m, { kind: 'police', gap: 17, kmh: 45, seed: 5 });
    police.actor.state.beacon = true;
    // the permit is taped up at both ends of the route, with a clerk at the far one; somebody has put out barriers
    // there, in case
    const from = posted(m, C, 7),
      to = finish(m, C),
      sheets = [from, to].map(p => {
        place(
          m,
          'permit-post',
          b =>
            tube(
              b,
              [
                [0, 0, 0, 0.03],
                [0, 1.95, 0, 0.03],
                [0, 1.96, 0, 0],
              ],
              stuff('metal', 0.5),
              rgb(0x9a9d9f),
              10,
              [0, 0, 1],
            ),
          p.foot,
          0,
        );
        return sign(m, { w: 0.46, h: 0.62, draw: permit(40), pos: p.eye(0, 1.55, -0.04), yaw: p.yaw });
      });
    person(m, to.eye(0.7, 0, 0.35), to.yaw + 2.4, { look: 'office' });
    const rail: Thing[] = [];
    for (let s = C.length - 58; s < C.length - 8.5; s += 2.45) {
      const q = curb(m, C, s, 1, 0.55);
      if (q && q.s - s < 0.1) rail.push({ type: 'crowd_barrier', pos: q.pos, yaw: q.yaw });
    }
    dress(m, rail);
    // the band on hold: one man, one drum, at Bay and Wellington. He plays what he has
    const band = curb(m, C, C.near('bay-wellington') + 26, 1, 2.6);
    if (band) {
      place(m, 'band-on-hold', drum, band.pos, band.yaw + Math.PI / 2);
      person(m, around(band.pos, band.yaw)(0.65, 0, -0.2), band.yaw, { look: 'grandpa' });
      m.on({ when: () => flat(ctx.player.pos, band.pos) < 24 }, () =>
        [0, 0.62, 1.24, 1.5, 1.86].forEach((d, i) =>
          m.on({ after: d }, () => ctx.audio.play('thud', { pos: band.pos, gain: 0.9, rate: i === 3 ? 0.85 : 0.7 })),
        ),
      );
    }

    pace(m, S);
    m.on({ on: 'interact', nth: 0, when: () => m.clock.running }, () => P.wave());
    m.on({ on: 'waved', nth: 0 }, e => {
      ctx.audio.play('pickup', { gain: 0.35, rate: 0.9 + 0.012 * e.n });
      const w = (
        {
          12: 'Twelve. It counts as a parade.',
          25: 'Twenty-five. Somebody brought coffee.',
          40: 'Forty. Traffic is asking who won.',
        } as Record<number, string>
      )[e.n];
      if (w) H.toast(w, undefined, 4);
    });
    m.onUpdate(dt => {
      t += dt;
      for (const f of pennants) f.wind(Math.abs(ctx.player.speed) / 12 + 0.12);
      let n = 0;
      P.fans.forEach((f, i) => {
        if (S.state[i] === WAVED && flat(f.pos, ctx.player.pos) < 45) n++;
      });
      noise.set({ gain: clamp(n / 14) * (m.clock.running ? 0.5 : 0.9), pos: ctx.player.pos });
      if (!m.clock.running) return;
      show(`Waves ${S.waved}`, S.waved / m.def.medals.gold);
      m.advice.press = P.near ? 'interact' : null;
      m.hint(P.near ? 'interact' : null, P.near ? 'Wave' : '');
    });
    m.cue('start');
    m.cue('+10 s', { after: 14 });
    m.cue('first wave', { on: 'waved' });
    m.cue('Queen', { near: 'church-queen', r: 70 });
    m.cue('Wellington', { near: 'church-wellington', r: 48 });
    m.cue('Bay', { near: 'bay-wellington', r: 48 });
    m.cue('City Hall', { near: 'bay-queen', r: 170 });
    chat(m, 'escort', { after: 46, when: () => ahead(m, 'church-queen') > 160 }, [
      ['LORNE', "That's my escort back there. Paid duty, four hours minimum. The parade takes six minutes."],
      ['BEV', 'What does he do with the rest?'],
      ['LORNE', 'Goes round again. He says it grows on you.'],
    ]);
    await m.stage('20 to 30. Wave.', () => m.drive('church-wellington', { marker: null }));
    await m.stage('Wellington to Bay. Both sides of the street.', () => m.drive('bay-wellington', { marker: null }));
    // for the barriers there is a use after all: whoever waved has rung somebody, and they have come straight to City
    // Hall
    const own = lasting(m),
      rung: number[] = [];
    m.on({ near: 'bay-queen', r: 190 }, () => {
      for (let i = 0; i < Math.min(26, S.waved >> 1); i++) {
        const q = curb(m, C, C.length - 56 + ((i * 7) % 26) * 1.85, 1, 1.5 + (i % 3) * 0.75);
        if (q) rung.push(person(own, q.pos, q.yaw + (rnd() - 0.5) * 0.7, { look: LOOKS[(i * 5) % LOOKS.length] }));
      }
    });
    m.on({ near: 'bay-queen', r: 48 }, () => {
      for (const id of rung) {
        const g = figure(m, id);
        if (g) g.wave = true;
      }
    });
    await m.stage('Up Bay to City Hall', () =>
      m.drive('bay-queen', { stop: true, arriving: 'Stop at City Hall', radius: 10 }),
    );

    m.finish({
      score: S.waved,
      lines: [
        ['On the street', `${P.there} people`],
        ['In an ordinary year', '4'],
      ],
    });
    police.halt = true;
    m.advice.press = null;
    m.hint(null);
    show(null);
    P.fans.forEach((f, i) => {
      const g = figure(m, f.id);
      if (g && S.state[i] !== NOBODY) g.wave = true;
    }); // at the end even the shy ones
    m.on({ after: 1.7 }, () => {
      sheets[1].draw(permit(41));
      ctx.audio.play('thud', { pos: to.foot, gain: 1, rate: 1.5 });
    });
    const here = around(ctx.player.pos, ctx.player.yaw);
    let paper = 0;
    if (S.waved >= 12)
      m.onUpdate(dt => {
        if ((paper -= dt) > 0) return;
        paper = 0.16;
        ctx.fx.debris(here((rnd() - 0.4) * 14, 5.5 + rnd() * 3, (rnd() - 0.3) * 16), 'paper', 0.6, [
          rnd() - 0.5,
          -0.4,
          rnd() - 0.5,
        ]);
      });
    await m.wait(2.4);
    await m.cue('end');
  },
};

export default M13;
