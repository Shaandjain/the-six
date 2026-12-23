/** lab/missions_a.html: the scenes of M02, M03, M05, M06 and M07.
 *  ?m=M05&stage=2     the whole game at the checkpoint of that stage, as the test pilot reaches it (0: from the start, with its intro)
 *      &auto=quick      the pilot drives on: careful, quick or fast
 *      &scene=slip      one of the dressed scenes of missions_a_scenes.ts, standing still
 *      &hold=1          draws only when told to: await window.lab.run(60). For pictures (tools/test/missions_a_film.mjs)
 *  ?sim=1             no picture: window.bench.play({ id: 'M02', style: 'careful', city: '/city', breakdowns: 4 }) drives a mission in a second or two, see missions_a_play.ts
 */
import type { Action, Ctx } from '../game/api';
import type { Vec3 } from '../core/math';
import type { Missions } from '../game/missions';
import type { Session } from '../game/missions/run';
import { engageMission, MissionPilot, STYLES } from '../game/autopilot';
import { num, params } from './harness';

// the headless player gives way with setImmediate; a page in the background gets one timer a second, messages come at
// once
const { port1, port2 } = new MessageChannel(),
  late: (() => void)[] = [];

port1.onmessage = () => late.shift()?.();

(globalThis as any).setImmediate ??= (f: () => void) => {
  late.push(f);
  port2.postMessage(0);
};

const bench = await import('./missions_a_play'),
  w = window as any,
  wait = async (test: () => boolean) => {
    while (!test()) await new Promise(f => setTimeout(f, 50));
  };

export interface Lab {
  ctx: Ctx;
  M: Missions;
  log: string[];
  /** so many frames of a sixtieth of a second each, or with the clock standing still */
  run(frames: number, still?: boolean): Promise<void>;
  /** a mission from one of its checkpoints; ends as soon as it has begun */
  begin(id: string, k?: number): Promise<void>;
  /** frames until something is true; returns how many */
  until(test: () => boolean, most?: number): Promise<number>;
  /** the zero of to(): begin() sets it */
  t0: number;
  /** on to so many seconds after t0 */
  to(t: number): Promise<void>;
  /** everything around is loaded, and the picture has settled */
  settle(): Promise<void>;
  /** the camera stands there, whatever the mission wants */
  look(pos: Vec3, at: Vec3, fov?: number): void;
  /** behind the car again */
  chase(seconds?: number): Promise<void>;
  /** one press of a key */
  key(a: Action): Promise<void>;
  /** the car stands there now */
  go(pos: Vec3, yaw: number): void;
  /** the test pilot drives, or nobody */
  pilot(style: keyof typeof STYLES | null): void;
}

if (params.has('sim')) {
  w.bench = bench;
  document.body.textContent = 'missions-a bench: window.bench.play({ id, style, city, breakdowns })';
} else {
  // the frames of the game go through here, so that it can stand still between two pictures
  const raf = requestAnimationFrame.bind(window);
  let live = true,
    clock = 0,
    queue: FrameRequestCallback[] = [],
    asked = false,
    jobs: { n: number; still: boolean; done(): void }[] = [];
  const pump = () => {
    if (asked || !queue.length || !(live || jobs.length)) return;
    asked = true;
    raf(now => {
      asked = false;
      clock = live ? Math.max(clock, now) : clock + (jobs.every(j => j.still) ? 0 : 1000 / 60);
      const q = queue;
      queue = [];
      for (const f of q) f(clock);
      const all = jobs;
      jobs = [];
      for (const j of all)
        if (--j.n > 0) jobs.push(j);
        else j.done();
      pump();
    });
  };
  window.requestAnimationFrame = f => {
    queue.push(f);
    pump();
    return 0;
  };
  const run = (frames: number, still = false) =>
    new Promise<void>(done => {
      jobs.push({ n: frames, still, done });
      pump();
    });

  // where a careful driver is when every stage begins
  const snaps: Record<string, NonNullable<Session['snap']>[]> = {},
    tour = async (id: string) => {
      if (snaps[id]) return;
      const L: (typeof snaps)[string] = (snaps[id] = []);
      await bench.play({
        id,
        city: '/city',
        each(_, M) {
          const s = M.run?.ses.snap;
          if (s) L[s.k] ??= structuredClone(s);
        },
      });
    };
  const first = params.get('m') ?? 'M02',
    stage = num('stage', 0);
  if (stage) await tour(first);

  const page = new DOMParser().parseFromString(await (await fetch('/index.html')).text(), 'text/html');
  document.body.replaceChildren(...page.querySelectorAll('style, #view, #ui, #halt'));
  params.set('drive', '1');
  history.replaceState(null, '', `?${params}`);
  await import('../main');
  await wait(() => w.__ctx?.mode === 'drive' && w.__ctx.city.ready);
  const ctx: Ctx = w.__ctx,
    M = ctx.missions as Missions,
    cam = ctx.camera as Ctx['camera'] & { photo: object };
  M.save.volatile = true;
  let off: (() => void) | null = null;
  const lab: Lab = {
    ctx,
    M,
    run,
    log: [],
    t0: 0,
    async begin(id, k = 0) {
      // the way to a checkpoint leads through a start, whose intro must not be around any more when the stage has a
      // film of its own
      const d = M.def(id)!,
        { intro } = d;
      if (k) {
        await tour(id);
        d.intro = () => [{ t: 0, pos: [0, 2, 6], target: [0, 1, 0], local: true }];
      }
      if (M.active) M.quit();
      if (cam.mode === 'photo') cam.mode = 'chase';
      void M.start(id);
      await lab.until(() => !!M.run);
      d.intro = intro;
      if (k) {
        await run(4);
        M.run!.ses.snap = structuredClone(snaps[id][k]);
        M.restart();
        await run(2);
        await lab.until(() => !!M.run);
      }
      lab.t0 = ctx.time;
    },
    async until(test, most = 1200) {
      let n = 0;
      while (!test() && n < most) {
        await run(1);
        n++;
      }
      return n;
    },
    async to(t) {
      while (ctx.time - lab.t0 < t) await run(1);
    },
    async settle() {
      const end = performance.now() + 20000;
      do await run(8, true);
      while ((ctx.r.loading || !ctx.city.ready) && performance.now() < end);
      await run(24, true);
    },
    look(pos, at, fov = 40) {
      const d = [at[0] - pos[0], at[1] - pos[1], at[2] - pos[2]];
      cam.mode = 'photo';
      Object.assign(cam.photo, {
        pos: [...pos],
        yaw: Math.atan2(-d[0], -d[2]),
        pitch: Math.atan2(d[1], Math.hypot(d[0], d[2])),
        roll: 0,
        fov,
      });
      ctx.r.camera.cut = true;
    },
    async chase(seconds = 1) {
      cam.mode = 'chase';
      ctx.r.camera.cut = true;
      await run(Math.ceil(seconds * 60));
    },
    async key(a) {
      const I = ctx.input,
        was = I.pressed;
      I.pressed = b => b === a || was.call(I, b);
      await run(1);
      I.pressed = was;
      await run(1);
    },
    go(pos, yaw) {
      ctx.player.teleport([...pos], yaw);
      ctx.r.camera.cut = true;
    },
    pilot(style) {
      off?.();
      off = style && engageMission(ctx, new MissionPilot(ctx, style));
    },
  };
  w.lab = lab;
  const H = ctx.hud as any;
  for (const k of ['toast', 'subtitle', 'objective']) {
    const f = H[k].bind(H);
    H[k] = (...a: any[]) => {
      if (a[0]) lab.log.push(`${ctx.time.toFixed(1)} ${k} ${a.filter(x => typeof x === 'string').join(': ')}`);
      return f(...a);
    };
  }
  const { SCENES } = await import('./missions_a_scenes'),
    scene = params.get('scene');
  w.scenes = SCENES;
  lab.pilot(params.get('auto') as keyof typeof STYLES | null);
  live = !params.has('hold') && !scene;
  if (scene) {
    await SCENES[first][scene](lab);
    await lab.settle();
  } else if (!params.has('idle')) await lab.begin(first, stage);
  w.__ready = true;
}
