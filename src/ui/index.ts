/** Entry of the interface: createHud(ctx). Creates the parts, connects menus with each other and with the game, and
 *  keeps the display in step with ctx.mode. */
import './ui.css';
import type { Ctx, HudApi, Poi } from '../game/api';
import { Boot } from './boot';
import { clock, fitScale, h, motion, unit } from './dom';
import { Drive } from './drive';
import type { Stop } from './linemenu';
import { MapData } from './mapdata';
import type { Panel } from './panel';
import { Nav } from './nav';
import { Pause } from './pause';
import { Photo } from './photo';
import { SettingsScreen } from './settings';
import { Shell, type Screen } from './shell';
import { Garage } from './garage';
import { Flight } from './flight';
import { Hints } from './hints';
import { Credits, HowTo } from './howto';
import { Banner } from './events';
import { BigMap } from './map';
import { Book } from './missions';
import { Results } from './results';
import { Ride } from './ride';
import { Sky } from './sky';
import { Title } from './title';
import { nearestStation, ride as pull } from './wall';

export async function createHud(ctx: Ctx): Promise<HudApi> {
  fitScale();
  const root = h('div.six', { data: { device: 'keyboard' } }),
    nav = new Nav(root),
    S = ctx.settings;
  ctx.ui.append(root);
  await Promise.all(
    ["10px 'Six Station'", "400 10px 'Six Text'", "700 10px 'Six Text'"].map(f => document.fonts.load(f)),
  );
  const shell = new Shell(ctx, root, nav),
    drive = new Drive(ctx),
    boot = new Boot(),
    banner = new Banner(ctx),
    results = new Results(ctx, () => shell.close()),
    ride = new Ride(ctx),
    hints = new Hints(
      ctx,
      drive.hints,
      () => drive.guide.next(),
      (t, b, s, i) => drive.notice(t, b, s, i),
    ),
    flight = new Flight(ctx, () => (unit.TH * 5) / innerHeight),
    back = () => shell.close(),
    play = (id: string) => ctx.audio.play(id);
  root.prepend(drive.el, banner.el, boot.el);
  shell.black.append(ride.el);
  drive.el.classList.add('gone');
  nav.onMove = () => play('move');
  nav.onConfirm = () => play('confirm');
  nav.onBack = () => play('back');
  let data: MapData | null = null,
    sheet: BigMap | null = null;
  /** to a station by subway: the map stays until the screen is black, the picture comes back when the train has
   *  arrived */
  const take = async (p: Poi) => {
    if (ride.done) return;
    const [x, , z] = ctx.player.pos,
      lane = ctx.city.nearestLane(p.pos[0], p.pos[2], undefined, undefined, 150);
    void ride.go(nearestStation(ctx, x, z)?.poi ?? null, p);
    await ctx.travel(lane ? [...lane.pos] : [...p.pos], lane ? lane.yaw : p.yaw);
    ctx.player.damage = 0; // somebody looked after the car on the way (game-feel.md 13.7)
  };

  // ---- screens, built when first opened
  const once = <T extends Screen>(f: () => T) => {
    let s: T | undefined;
    return () => (s ??= f());
  };
  const sure = (row: HTMLElement, f: () => void) => {
    const v = row.querySelector('.val')!;
    if (row.dataset.sure) {
      delete row.dataset.sure;
      v.textContent = '';
      f();
      return;
    }
    row.dataset.sure = '1';
    v.textContent = 'Press again';
    setTimeout(() => {
      if (row.dataset.sure) {
        delete row.dataset.sure;
        v.textContent = '';
      }
    }, 4000);
  };
  const settings = once(() => {
    const s = new SettingsScreen(ctx, nav, back, sure);
    return {
      el: s.panel.el,
      scope: s.panel.scope,
      enter: (again: boolean) => {
        if (!again) s.open();
        s.sync();
      },
    } as Screen;
  });
  const sky = once(() => new Sky(ctx, nav, back)),
    garage = once(() => new Garage(ctx, nav, back)),
    book = once(
      () =>
        new Book(
          ctx,
          nav,
          back,
          id => {
            shell.closeAll();
            void ctx.missions.start(id);
          },
          p => {
            ctx.missions.setWaypoint(p);
            play('waypoint');
            shell.closeAll();
          },
          () => data,
        ),
    );
  const map = once(() => {
    const m = new BigMap(ctx, nav, {
      back,
      ride: p => void take(p),
      start: id => {
        shell.closeAll();
        void ctx.missions.start(id);
      },
    });
    if (data) m.setData(data);
    sheet = m;
    return m;
  });
  const go = (s: () => Screen) => () => {
    play('open');
    shell.open(s());
  };
  const panel = (f: () => { panel: Panel }, open?: (p: Panel) => void) =>
    once(() => {
      const { panel: p } = f();
      return {
        el: p.el,
        scope: p.scope,
        enter: (again: boolean) => {
          if (!again) open?.(p);
        },
      } as Screen;
    });
  const howto = panel(
      () => new HowTo(ctx, nav, back),
      p => p.show(p.tab || 'keys'),
    ),
    credits = panel(() => new Credits(nav, back)),
    photo = once(() => new Photo(ctx, nav, back));
  const toTitle = () => {
    if (ctx.missions.active) ctx.missions.quit();
    shell.drop();
    shell.open(title());
  };
  const pause = once(
    () =>
      new Pause(
        ctx,
        nav,
        (): Stop[] => {
          const M = ctx.missions,
            on = !!M.active,
            stop = (id: string, label: string, run: () => void): Stop => ({ id, label, run }),
            again = (start: boolean) => () => {
              shell.closeAll();
              M.restart(start);
            };
          return [
            stop('resume', 'Resume', () => shell.closeAll()),
            ...(on
              ? [
                  stop('last', 'From the last stop', again(false)),
                  stop('start', 'From the start', again(true)),
                  stop('leave', 'Leave the mission', () => {
                    shell.closeAll();
                    M.quit();
                  }),
                ]
              : []),
            stop('map', 'Map', go(map)),
            ...(on ? [] : [stop('missions', 'Missions', go(book)), stop('garage', 'Garage', go(garage))]),
            stop('photo', 'Photo', go(photo)),
            ...(on ? [] : [stop('sky', 'Time and weather', go(sky))]),
            stop('settings', 'Settings', go(settings)),
            stop('howto', 'How to drive', go(howto)),
            stop('title', 'Title screen', toTitle),
          ];
        },
        back,
      ),
  );
  const title = once(() => {
    const t = new Title(
      ctx,
      [
        ['drive', 'Drive', () => shell.closeAll()],
        ['missions', 'Missions', go(book)],
        ['garage', 'Garage', go(garage)],
        ['settings', 'Settings', go(settings)],
        ['howto', 'How to drive', go(howto)],
        ['credits', 'Credits', go(credits)],
      ].map(([id, label, run]) => ({ id, label, run }) as Stop),
    );
    return {
      el: t.el,
      scope: { el: t.el },
      mode: 'title' as const,
      slow: 700,
      enter: () => t.menu.relayout(),
      frame: real => t.frame(real),
    };
  });

  // ---- keep in step with the game
  const fit = () => {
      fitScale();
      boot.layout();
      drive.resize();
    },
    calm = () => {
      motion.reduced = S.reduceMotion;
      root.classList.toggle('calm', S.reduceMotion);
    };
  calm();
  drive.resize();
  addEventListener('resize', fit);
  ctx.bus.on('boot', e => {
    boot.step(e);
    if (e.step === 'audio') flight.ahead();
  });
  ctx.bus.on('settings', ({ key }) => {
    if (key === 'hudScale') drive.resize();
    if (key === 'reduceMotion') calm();
  });
  const city = () => {
    if (ctx.city.edges.length && data?.city !== ctx.city) {
      data = new MapData(ctx.city);
      drive.setData(data);
      sheet?.setData(data);
    }
  };
  ctx.bus.on('city', city);
  let loading = true;
  const reveal = () => {
    if (loading) {
      loading = false;
      void pull(boot.el, 0, -innerWidth, 620).then(() => boot.el.classList.add('gone'));
    }
  };
  ctx.bus.on('mode', ({ from, to }) => {
    city();
    root.dataset.mode = to;
    if (!shell.own) shell.drop();
    drive.el.classList.toggle('gone', to !== 'drive' && to !== 'cutscene');
    if (to === 'title') {
      // the loading wall stays until the film has its first picture
      if (from === 'boot') boot.note('Driving out to the Gardiner');
      if (!shell.has(title())) shell.open(title());
      void flight.start(from === 'boot').finally(reveal);
    } else {
      if (to !== 'boot') reveal();
      if (to === 'drive' && flight.on) {
        flight.release();
        drive.arrive();
      }
    }
  });
  const wake = () => {
    void ctx.audio.resume();
    removeEventListener('pointerdown', wake);
    removeEventListener('keydown', wake);
  };
  addEventListener('pointerdown', wake);
  addEventListener('keydown', wake);

  // the clock at the right end of every wall's trim band
  let beat = 0;
  const tick = (real: number) => {
    if ((beat -= real) > 0) return;
    beat = 0.5;
    const t = clock(ctx.r.env.hour);
    for (const e of root.querySelectorAll('.wall:not(.gone) > .trim > .side'))
      if (e.textContent !== t) e.textContent = t;
  };

  const hud = {
    name: 'hud',
    get visible() {
      return !root.classList.contains('gone');
    },
    set visible(v: boolean) {
      root.classList.toggle('gone', !v);
    },
    toast: (t, b, s) => drive.notice(t, b, s),
    subtitle: (w, l, s) => drive.subtitle(w, l, s),
    fade: async (to, s) => {
      if (to < 0.5 && ride.done) await ride.done;
      await shell.fade(to, s);
      if (to < 0.5) ride.hide();
      else if (ride.done) {
        shell.drop();
        shell.go('drive');
      }
    },
    objective: t => drive.objective(t),
    timer: (t, w) => drive.timer(t, w),
    meter: (a, b, c, d) => drive.meter(a, b, c, d),
    position: (n: number | null, of?: number) => drive.position(n, of),
    results: o => {
      const a = results.ask(o);
      if (shell.top) shell.drop();
      shell.open(results);
      return a;
    },
    update(_dt, real) {
      nav.update(real);
      shell.frame(real);
      tick(real);
      flight.update(real);
      const I = ctx.input,
        m = ctx.mode;
      if (m === 'drive' || m === 'cutscene') {
        drive.covered = !!shell.top;
        hints.update(real);
        drive.update(real);
        banner.update(real);
      }
      if (!shell.settled) return;
      if (m === 'drive' && !shell.top) {
        if (I.pressed('pause')) go(pause)();
        else if (I.pressed('map')) go(map)();
        else if (I.pressed('photo')) go(photo)();
      } else if (m === 'map' && I.pressed('map')) back();
    },
    /** for the lab */
    ride: (id: string) => void take(ctx.city.poi(id)!),
    /** for the lab and tests: open a screen by name */
    open: (id: string) => {
      const all: Record<string, () => Screen> = {
        pause,
        settings,
        sky,
        garage,
        missions: book,
        map,
        howto,
        credits,
        photo,
      };
      if (!shell.top && id !== 'pause' && id !== 'photo') shell.open(pause());
      if (all[id] && !shell.has(all[id]())) shell.open(all[id]());
    },
  } as HudApi & { position(n: number | null, of?: number): void; open(id: string): void; ride(id: string): void };
  return hud;
}
