/** UI lab. The whole interface over a still picture, with the real streets, a simulated drive and stand-in missions; no
 *  WebGPU needed. ?screen=boot|title|drive|pause|settings|sky|garage|missions|map|howto|credits|photo|specimen
 *  &hour=0-24 &bg=golden|day|night|snow painted streets, white|black, or a picture: &bg=/path/to/picture.png  &city=test
 *  the small test city &t=seconds of simulated driving before the shot (14)  &from= &to= place ids  &cap=m/s  &live=1
 *  the drive goes on  &step=n how far the loading map is &stations=ids found, comma between  &ride=station id: play the
 *  subway ride
 *  &scene=one or more, comma between: mission[:id] offer[:id] brief[:id] count[:n] win[:medal] fail race chain[:n] bank
 *  lost rush tape film snow drs g hood (the neighbourhood is new) stunt[:words] zone[:warn]  &all=1 every souvenir is
 *  on the shelf */
import { Env } from '../render/env';
import { Camera, TOGGLE } from '../render/frame';
import { createContext } from '../game/context';
import { createInput } from '../game/input';
import { createWeather } from '../game/weather';
import type { Ctx } from '../game/api';
import { createHud } from '../ui';
import { labCity } from './ui_city';
import { simulate } from './ui_drive';
import { paintFrame } from './ui_frame';
import { busy, mission, stubMissions, trams } from './ui_stub';

const Q = new URLSearchParams(location.search),
  screen = Q.get('screen') ?? 'drive',
  bg = Q.get('bg') ?? 'golden';

const STEPS: [string, string][] = [
  ['materials', 'Asphalt, brick and concrete'],
  ['sky', 'Sky and clouds'],
  ['gi', 'Bounce light'],
  ['reflections', 'Reflections'],
  ['post', 'Camera'],
  ['facades', 'Facades and shop fronts'],
  ['kit', 'Porches and awnings'],
  ['landmarks', 'The tower and friends'],
  ['props', 'Street furniture'],
  ['vegetation', 'Street trees'],
  ['input', 'Controls'],
  ['weather', 'Weather'],
  ['physics', 'Physics'],
  ['player', 'Suspension and tyres'],
  ['car', 'The car'],
  ['traffic', 'Traffic'],
  ['people', 'People'],
  ['missions', 'Errands'],
  ['camera', 'Chase camera'],
  ['fx', 'Rain, smoke and steam'],
  ['city', 'Streets from Dufferin to the Don'],
  ['audio', 'Engine sound'],
];

/** results of Five-Hole that fit its limits (3:43, 4:10, 4:46) */
const WON: Record<string, [time: string, next: [string, string] | null, lost: string]> = {
  gold: ['3:38.4', null, '2 s'],
  silver: ['3:58.4', ['Gold', '3:43.0'], '9 s'],
  bronze: ['4:21.7', ['Silver', '4:10.0'], '21 s'],
};

document.body.style.cssText = 'margin:0;height:100%;background:#0d1012;overflow:hidden;user-select:none';

const view = document.createElement('canvas'),
  ui = document.createElement('div');

view.style.cssText = 'position:fixed;inset:0;width:100%;height:100%';
ui.id = 'ui';
ui.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2';
document.body.append(view, ui);

const r = {
  env: new Env(),
  camera: new Camera(),
  toggles: 0xffff & ~TOGGLE.SPLIT_GI,
  exposure: { value: 1, prev: 1, ev: 12, comp: 0, auto: true },
  modules: {},
  stats: {},
  resize() {},
  setQuality() {},
} as any;

const ctx: Ctx = createContext({ output: 'sdr' } as any, r, view, ui);
(window as any).__ctx = ctx;

async function main() {
  await paintFrame(view, bg);
  ctx.input = createInput(ctx);
  ctx.input.init?.();
  ctx.weather = createWeather(ctx);
  if (Q.has('hour')) ctx.weather.setHour(Number(Q.get('hour')));
  ctx.mode = 'boot';
  const hud = (ctx.hud = await createHud(ctx));
  await hud.init?.();
  const upto = screen === 'boot' ? Number(Q.get('step') ?? 9) : STEPS.length;
  for (let i = 0; i < Math.min(upto + 1, STEPS.length); i++)
    ctx.bus.emit('boot', { step: STEPS[i][0], label: STEPS[i][1], done: i, total: STEPS.length });
  ctx.city = await labCity(ctx.city, Q.has('city') ? '/city_' + Q.get('city') : '/city');
  ctx.missions = stubMissions(ctx, Q.has('all'));
  ctx.travel = async () => {
    await hud.fade(1, 0.28);
    await hud.fade(0, 0.28);
  };
  if (screen !== 'boot') {
    ctx.mode = 'title';
    ctx.bus.emit('mode', { from: 'boot', to: 'title' });
  }
  let step: ((dt: number) => unknown) | null = null;
  if (screen !== 'boot' && screen !== 'title') {
    const place = (id: string, n: number) => (ctx.city.poi(id) ?? ctx.city.pois.at(n)!).pos;
    ctx.mode = 'drive';
    const A = place(Q.get('from') ?? 'osgoode-station', 0),
      B = place(Q.get('to') ?? 'kensington-market', -1);
    ctx.bus.emit('mode', { from: 'title', to: 'drive' });
    ctx.city = ctx.city;
    ctx.bus.emit('city', {});
    ctx.missions.setWaypoint(B);
    step = simulate(ctx, A, B, Number(Q.get('cap') ?? 24));
    for (let i = 0; i < Number(Q.get('t') ?? 14) * 60; i++) {
      step(1 / 60);
      if (i % 4 === 0) hud.update?.(4 / 60, 4 / 60);
    }
    ctx.traffic = { ...ctx.traffic, agents: trams(ctx) };
    for (const s of (Q.get('scene') ?? '').split(',').filter(Boolean)) {
      const [k, v] = s.split(':');
      if (k === 'mission') mission(ctx, v);
      if (k === 'chain') busy(ctx, Number(v ?? 4));
      if (k === 'bank' || k === 'lost') busy(ctx, 5, k);
      if (k === 'race') (hud as any).position(2, 8);
      if (k === 'rush') ctx.bus.emit('rush-hour', { on: true, seconds: 90 });
      if (k === 'offer')
        ctx.missions.offer = { def: ctx.missions.list.find(x => x.id === (v ?? 'five-hole'))!, dist: 9, hold: 0.55 };
      if (k === 'count') ctx.missions.countdown = Number(v ?? 2) as 2;
      if (k === 'brief') {
        ctx.camera.mode = 'scripted';
        void ctx.missions.start(v ?? 'five-hole');
      }
      if (k === 'win') {
        const medal = v ?? 'silver',
          [time, next, lost] = WON[medal] ?? WON.silver;
        mission(ctx, 'five-hole');
        void hud
          .results({
            title: 'The goalie is on the ice',
            medal,
            lines: [
              ['Time', time],
              ['Stopped at Church', lost],
              ['Two walls', '4 s'],
              ...(next ? [next] : []),
              ['New best, was', '4:58.7'],
              ['Experience', '+2,200'],
            ],
          })
          .then(a => console.log('[lab] results: ' + a));
      }
      if (k === 'stunt')
        ctx.bus.emit('toast', {
          title: v ? 'One move  ★★★' : '124 km/h  ★★☆',
          body: v ? 'Somebody clapped' : 'Noted. Underlined.',
          icon: 'radar',
          seconds: 5,
        });
      if (k === 'zone') ctx.hud.meter('zone', 'GARDINER, ELEVATED  87 km/h on average', 0.64, !!v);
      if (k === 'hood') ctx.bus.emit('teleport', { pos: ctx.player.pos, yaw: ctx.player.yaw });
      if (k === 'fail') {
        mission(ctx, 'double-double');
        void hud
          .results({
            title: 'Cold coffee',
            lines: [
              ['Three cars', '11 s'],
              ['Again from', 'the last stop'],
            ],
          })
          .then(a => console.log('[lab] results: ' + a));
      }
      if (k === 'tape') {
        (ctx.player as any).rewinding = 12;
        ctx.bus.emit('rewind', { on: true });
        (ctx.player as any).rewinding = 7.4;
      }
      if (k === 'film') ctx.camera.mode = 'cinematic';
      if (k === 'snow') r.env.weather.snow = 0.8;
      if (k === 'drs') {
        ctx.player.drs = 1;
        ctx.player.brake = 1;
        ctx.player.wheels[0].slipRatio = -0.2;
        ctx.player.throttle = 1;
        ctx.player.wheels[2].slipRatio = 0.2;
      }
      if (k === 'g') (await import('../ui/dom')).prefs.gMeter = true;
    }
  }
  for (let i = 0; i < 3; i++) hud.update?.(0.1, 0.1);
  if (!/^(boot|title|drive|specimen)$/.test(screen)) {
    hud.update?.(0.3, 0.3);
    (hud as any).open(screen);
  }
  if (screen === 'specimen') (await import('./ui_specimen')).specimen(ui.querySelector('.six')!);
  if (Q.has('stations')) (await import('../ui/dom')).prefs.stations = Q.get('stations')!.split(',');
  if (Q.has('ride')) (hud as any).ride(Q.get('ride'));
  let last = performance.now(),
    n = 0;
  const loop = (now: number) => {
    requestAnimationFrame(loop);
    if ((window as any).__hold) return;
    const real = Math.min(0.1, Math.max(0, now - last) / 1000);
    last = now;
    ctx.input.update?.(0, real);
    ctx.weather.update?.(0, real);
    if (Q.has('live')) step?.(real);
    hud.update?.(real, real);
    hud.late?.(real, real);
    if (++n === 50) (window as any).__ready = true;
  };
  requestAnimationFrame(loop);
}

main().catch(e => {
  console.error(e?.stack ?? e);
  (window as any).__fail = String(e);
});
