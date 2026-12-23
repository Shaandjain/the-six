/** lab/traffic.html: traffic on the streets of the city, without the rest of the game.
 *  ?city=test             synthetic test city
 *  ?at=<poi>|x,z[,yaw]    where to stand; up=metres above the road (1.5), tilt=degrees (-3), or the usual cam=x,y,z,tx,ty,tz
 *  ?map=1                 only the plan, quick to load; map=2 picture with the plan in the corner (key M changes it); zoom=pixels per metre
 *  ?ahead=60              seconds of traffic before the first picture
 *  ?rate=1                time lapse, 1 4 16 64 (keys 1 to 4, 0 stops the clock)
 *  ?density=0.6  hour=  doy=  weather=
 *  ?look=streetcar        the camera stands beside the nearest one: dist=metres, az=degrees from its nose, high=metres; ride=1 goes along with it
 *  Drag the plan, zoom with the wheel, click a vehicle to read its driver's mind. window.__traffic = { T, audit };
 *  statistics in window.__report */
import { gamelab } from './gamelab';
import { num, params } from './harness';
import { createCity } from '../city/index';
import type { Vec3 } from '../core/math';
import { Audit } from '../traffic/audit';
import { PARKED_KINDS, pickModel, VEHICLE_SPECS, type VehicleModels } from '../traffic/models';
import { createTraffic, type Parts, trafficWith } from '../traffic/module';
import { BIKE, PARK } from '../traffic/net';
import { calm, DRIVE, type Veh } from '../traffic/veh';

const RENDER = import.meta.glob([
  '../materials/index.ts',
  '../sky/index.ts',
  '../gi/index.ts',
  '../reflections/index.ts',
  '../post/index.ts',
  '../city/facades/index.ts',
  '../city/kit/index.ts',
  '../landmarks/index.ts',
  '../props/index.ts',
  '../vegetation/index.ts',
]) as Record<string, () => Promise<Record<string, (...a: unknown[]) => unknown>>>;

const ORDER = [
    'materials',
    'sky',
    'gi',
    'reflections',
    'post',
    'city/facades',
    'city/kit',
    'landmarks',
    'props',
    'vegetation',
  ],
  without = (params.get('without') ?? '').split(','),
  RATES = [0, 1, 4, 16, 64],
  WHY = [
    'free road',
    'red light',
    'stop sign',
    'gives way',
    'no room behind the junction',
    'stops here',
    'the road ends',
    'open doors',
  ];

let map = num('map', 0),
  rate = num('rate', 1),
  zoom = num('zoom', 3);

params.set('town', '0');
if (rate !== 1 || params.has('ride')) params.set('seq', '1');

const start = () =>
  gamelab(async (ctx, { r }) => {
    if (map !== 1)
      for (const path of ORDER) {
        const name = path.split('/').pop()!,
          load = RENDER[`../${path}/index.ts`];
        if (!load || without.includes(name)) continue;
        try {
          r.modules[name] = await (await load())['install' + name[0].toUpperCase() + name.slice(1)](r, ctx);
        } catch (e) {
          console.error(`[lab] ${name}: ${(e as Error).stack ?? e}`);
        }
      }
    const none = { set() {}, visible() {}, remove() {} },
      boxes = {
        specs: VEHICLE_SPECS,
        parkedKinds: PARKED_KINDS,
        signs: ['501', '504', '510', '505', '506', '511', '509', '503', '6', '97'],
        pick: pickModel,
        create: (k: string, s: number) => ({ ...none, model: pickModel(k, s), spec: VEHICLE_SPECS[pickModel(k, s)] }),
        parked() {},
        removeParked() {},
      } as unknown as VehicleModels;
    const T = (ctx.traffic = map === 1 ? trafficWith(ctx, boxes) : await createTraffic(ctx)),
      city = (ctx.city = await createCity(ctx)),
      c = r.camera;
    T.density = num('density', 0.6);
    await city.init!();
    const spot = params.get('at') ?? '',
      p = city.poi(spot),
      n = spot.split(',').map(Number),
      at: Vec3 = p
        ? [...p.pos]
        : n.length > 1
          ? [n[0], city.ground(n[0], n[1]).y, n[1]]
          : [...city.data.index.spawn.pos],
      yaw = p ? p.yaw : (n[2] ?? city.data.index.spawn.yaw),
      tilt = (num('tilt', -3) * Math.PI) / 180;
    if (map !== 1) await city.prefetch(at);
    const y = city.ground(at[0], at[2], at[1]).y + num('up', 1.5);
    c.pos = [at[0], y, at[2]];
    c.target = [
      at[0] - Math.sin(yaw) * Math.cos(tilt) * 10,
      y + Math.sin(tilt) * 10,
      at[2] - Math.cos(yaw) * Math.cos(tilt) * 10,
    ];
    c.cut = true;
    // whoever looks is no car: too high for the lanes, too thin for a crash
    const me = ctx.player,
      ghost = () => {
        me.pos = [c.pos[0], c.pos[1] + 60, c.pos[2]];
      };
    me.dims.width = 0;
    ghost();
    ctx.bus.emit('teleport', { pos: me.pos, yaw });
    T.update!(1 / 60, 1 / 60);
    const parts = T.parts!,
      audit = new Audit(parts.sim),
      plan = new Plan(parts, city.map.buildings, audit, q => {
        c.pos = [q[0], c.pos[1], q[1]];
      }),
      kind = params.get('look');
    let acc = 0,
      star: Veh | null = null;
    (window as any).__traffic = { T, audit };
    const step = (dt: number) => {
      ctx.time += dt;
      T.update!(dt, dt);
      if ((acc += dt) >= 0.25) {
        audit.sample(acc);
        acc = 0;
      }
    };
    for (let t = num('ahead', 0); t > 0; t -= 0.05) step(0.05);
    const view = () => {
      if (!kind) return;
      const far = (v: Veh) => Math.hypot(v.pos[0] - at[0], v.pos[2] - at[2]);
      if (!star || !parts.sim.vs.includes(star))
        star = parts.sim.vs.filter(v => v.kind === kind || v.model === kind).sort((a, b) => far(a) - far(b))[0] ?? null;
      else if (!params.has('ride')) return;
      if (!star) return;
      const a = star.yaw + (num('az', 35) * Math.PI) / 180,
        d = num('dist', 9) + star.half[2] * Math.abs(Math.cos((num('az', 35) * Math.PI) / 180)),
        [x, h, z] = star.pos;
      c.pos = [x - Math.sin(a) * d, h + num('high', 1.6), z - Math.cos(a) * d];
      c.target = [x, h + star.half[1], z];
    };
    addEventListener('keydown', e => {
      if (e.code === 'KeyM') map = (map + 1) % 3;
      const k = '01234'.indexOf(e.key);
      if (k >= 0) rate = RATES[k];
    });
    view();
    return [
      { name: 'city', update: city.update },
      {
        name: 'lab',
        update(dt) {
          if (map === 1) c.pos = [plan.x, c.pos[1], plan.z];
          else {
            plan.x = c.pos[0];
            plan.z = c.pos[2];
          }
          ghost();
          if (rate) {
            T.update!(dt, dt);
            if ((acc += dt) >= 0.25) {
              audit.sample(acc);
              acc = 0;
            }
            for (let i = 1; i < rate; i++) step(dt);
          }
          view();
          plan.draw(map, T.ms, T.density);
          (window as any).__report = { ...audit.report(), ms: +T.ms.toFixed(3), parked: parts.parked.count };
        },
      },
    ];
  });

/** The street from above. */
class Plan {
  private cv = document.createElement('canvas');
  private g = this.cv.getContext('2d')!;
  private box = document.createElement('div');
  private houses: Float32Array;
  private pick: Veh | null = null;
  private k = 0;
  x = 0;
  z = 0;

  constructor(
    private P: Parts,
    private B: { unit: number; at: ArrayLike<number>; xz: ArrayLike<number> },
    private audit: Audit,
    private go: (q: [number, number]) => void,
  ) {
    this.x = P.eye.pos[0];
    this.z = P.eye.pos[2];
    this.cv.style.cssText = 'position:fixed;z-index:3;border-radius:10px;touch-action:none';
    this.box.style.cssText =
      'position:fixed;z-index:4;left:14px;top:12px;font:13px/1.45 system-ui;color:#e8edf2;white-space:pre;text-shadow:0 1px 2px #000;pointer-events:none;font-variant-numeric:tabular-nums';
    document.body.append(this.cv, this.box);
    const n = B.at.length - 1;
    this.houses = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      let a = 1e9,
        b = 1e9,
        c = -1e9,
        d = -1e9;
      for (let k = B.at[i]; k < B.at[i + 1]; k++) {
        const x = B.xz[k * 2] * B.unit,
          z = B.xz[k * 2 + 1] * B.unit;
        a = Math.min(a, x);
        b = Math.min(b, z);
        c = Math.max(c, x);
        d = Math.max(d, z);
      }
      this.houses.set([a, b, c, d], i * 4);
    }
    let down = false,
      moved = 0;
    const { cv } = this;
    cv.addEventListener('pointerdown', () => {
      down = true;
      moved = 0;
    });
    addEventListener('pointerup', () => {
      down = false;
    });
    cv.addEventListener('pointermove', e => {
      if (!down) return;
      moved += Math.abs(e.movementX) + Math.abs(e.movementY);
      this.x -= e.movementX / zoom;
      this.z -= e.movementY / zoom;
      this.go([this.x, this.z]);
    });
    cv.addEventListener(
      'wheel',
      e => {
        e.preventDefault();
        zoom = Math.min(24, Math.max(0.4, zoom * Math.exp(-e.deltaY * 0.0015)));
      },
      { passive: false },
    );
    cv.addEventListener('click', e => {
      if (moved > 6) return;
      const q = cv.getBoundingClientRect(),
        x = this.x + (e.clientX - q.left - q.width / 2) / zoom,
        z = this.z + (e.clientY - q.top - q.height / 2) / zoom,
        d = (v: Veh) => Math.hypot(v.pos[0] - x, v.pos[2] - z);
      this.pick = P.sim.vs.filter(v => d(v) < v.half[2] + 3).sort((a, b) => d(a) - d(b))[0] ?? null;
    });
  }

  draw(mode: number, ms: number, density: number) {
    const { cv, g, P } = this,
      { net, sim } = P,
      full = mode === 1,
      W = full ? innerWidth : Math.round(innerWidth * 0.3),
      H = full ? innerHeight : Math.round(innerHeight * 0.42);
    cv.style.display = mode ? '' : 'none';
    if (++this.k % 12 === 1) this.words(ms, density);
    if (!mode) return;
    if (cv.width !== W || cv.height !== H) {
      cv.width = W;
      cv.height = H;
      cv.style.left = full ? '0' : '';
      cv.style.right = full ? '' : '14px';
      cv.style.bottom = full ? '' : '14px';
      cv.style.top = full ? '0' : '';
    }
    const w = W / 2 / zoom + 8,
      h = H / 2 / zoom + 8,
      X = (x: number) => (x - this.x) * zoom + W / 2,
      Z = (z: number) => (z - this.z) * zoom + H / 2,
      inside = (x: number, z: number, pad = 0) => Math.abs(x - this.x) < w + pad && Math.abs(z - this.z) < h + pad;
    g.fillStyle = '#12161c';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#252c35';
    const { houses, B } = this;
    g.beginPath();
    for (let i = 0; i * 4 < houses.length; i++) {
      if (
        houses[i * 4] > this.x + w ||
        houses[i * 4 + 2] < this.x - w ||
        houses[i * 4 + 1] > this.z + h ||
        houses[i * 4 + 3] < this.z - h
      )
        continue;
      for (let k = B.at[i]; k < B.at[i + 1]; k++) {
        const x = X(B.xz[k * 2] * B.unit),
          z = Z(B.xz[k * 2 + 1] * B.unit);
        if (k === B.at[i]) g.moveTo(x, z);
        else g.lineTo(x, z);
      }
      g.closePath();
    }
    g.fill();
    for (let pass = 0; pass < 5; pass++) {
      g.beginPath();
      g.strokeStyle = ['#3b444f', '#6e4b26', '#8a3030', '#2c6b41', '#3a3558'][pass];
      g.lineWidth = Math.max(1, zoom * (pass === BIKE ? 0.5 : pass === PARK ? 1.8 : 0.25));
      for (let i = 0; i < net.n; i++) {
        if (net.kind[i] !== pass) continue;
        const a = net.at[i],
          b = net.at[i + 1],
          m = ((a + b) >> 1) * 4;
        if (!inside(net.P[m], net.P[m + 2], net.len[i] / 2)) continue;
        for (let k = a; k < b; k++) {
          const x = X(net.P[k * 4]),
            z = Z(net.P[k * 4 + 2]);
          if (k === a) g.moveTo(x, z);
          else g.lineTo(x, z);
        }
      }
      g.stroke();
    }
    if (zoom > 1.2)
      for (let i = 0; i < net.n; i++) {
        if (net.stop[i] < 0) continue;
        const e = (net.at[i + 1] - 1) * 4;
        if (!inside(net.P[e], net.P[e + 2])) continue;
        net.locate(i, net.stop[i]);
        g.strokeStyle =
          net.sig[i] < 0 ? '#fff' : ['#ff3b30', '#ffcc00', '#34c759'][sim.world.light(net.sig[i], net.grp[i])];
        g.lineWidth = Math.max(1.5, zoom * 0.5);
        g.beginPath();
        g.moveTo(X(net.x - net.dz * 1.3), Z(net.z + net.dx * 1.3));
        g.lineTo(X(net.x + net.dz * 1.3), Z(net.z - net.dx * 1.3));
        g.stroke();
      }
    for (const row of P.parked.rows.values())
      for (let i = 0; i < row.kinds.length; i++)
        if (inside(row.xf[i * 4], row.xf[i * 4 + 2])) {
          const s = VEHICLE_SPECS[PARKED_KINDS[row.kinds[i]]];
          this.body(X(row.xf[i * 4]), Z(row.xf[i * 4 + 2]), row.xf[i * 4 + 3], s.half[2], s.half[0], '#565f6b');
        }
    for (const v of sim.vs) {
      if (!inside(v.pos[0], v.pos[2], 20)) continue;
      const color =
        v.mode !== DRIVE
          ? '#ff9f0a'
          : v.stuck > 20
            ? '#ff2d87'
            : v.rail
              ? '#e8332a'
              : v.kind === 'bus'
                ? '#ff7a6b'
                : v.bike
                  ? '#7dff9b'
                  : calm(v.why) && v.v < 1
                    ? '#aab4bf'
                    : v.braking
                      ? '#ffb199'
                      : '#7cc7ff';
      for (let m = 0; m < v.mods; m++)
        this.body(X(v.box[m * 5]), Z(v.box[m * 5 + 2]), v.box[m * 5 + 3], v.box[m * 5 + 4], v.hw, color);
      const fx = -Math.sin(v.box[3]),
        fz = -Math.cos(v.box[3]),
        nx = v.box[0] + fx * v.box[4],
        nz = v.box[2] + fz * v.box[4];
      if (v.braking)
        this.dot(X(v.pos[0] - Math.sin(v.yaw) * -v.half[2]), Z(v.pos[2] + Math.cos(v.yaw) * v.half[2]), '#ff2a1f');
      if ((v.indicator || v.hazard > 0) && sim.time % 0.8 < 0.45)
        for (const q of v.hazard > 0 ? [-1, 1] : [v.indicator])
          this.dot(X(nx - fz * q * v.hw), Z(nz + fx * q * v.hw), '#ffb300');
      if (v.door > 0.1) {
        g.strokeStyle = '#fff';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(X(nx - fz * 1.6), Z(nz + fx * 1.6));
        g.lineTo(X(nx - fz * 1.6 - fx * v.L), Z(nz + fx * 1.6 - fz * v.L));
        g.stroke();
      }
      if (zoom > 7 && !v.bike) {
        g.fillStyle = '#000';
        g.font = `${zoom * 1.1}px system-ui`;
        g.fillText(`${Math.round(v.v * 3.6)}`, X(v.pos[0]) - zoom * 0.6, Z(v.pos[2]) + zoom * 0.4);
      }
    }
    g.strokeStyle = '#ff2d87';
    g.lineWidth = 1.5;
    for (const q of this.audit.notes)
      if (inside(q.x, q.z) && sim.time - q.t < 60) {
        g.beginPath();
        g.arc(X(q.x), Z(q.z), 14, 0, 7);
        g.stroke();
      }
    const v = this.pick;
    if (v && sim.vs.includes(v)) {
      g.strokeStyle = '#fff';
      g.lineWidth = 1.5;
      g.beginPath();
      for (let s = v.s; s < Math.min(v.track.end, v.s + 60); s += 2) {
        v.track.at(s);
        const x = X(v.track.x),
          z = Z(v.track.z);
        if (s === v.s) g.moveTo(x, z);
        else g.lineTo(x, z);
      }
      g.stroke();
      if (v.auth < v.s + 60) {
        v.track.at(v.auth);
        this.dot(X(v.track.x), Z(v.track.z), '#fff');
      }
    }
  }

  private body(x: number, z: number, yaw: number, l: number, w: number, color: string) {
    const { g } = this,
      fx = -Math.sin(yaw) * zoom,
      fz = -Math.cos(yaw) * zoom;
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(x + fx * l * 0.7 - fz * w, z + fz * l * 0.7 + fx * w);
    g.lineTo(x + fx * l - fz * w * 0.5, z + fz * l + fx * w * 0.5);
    g.lineTo(x + fx * l + fz * w * 0.5, z + fz * l - fx * w * 0.5);
    g.lineTo(x + fx * l * 0.7 + fz * w, z + fz * l * 0.7 - fx * w);
    g.lineTo(x - fx * l + fz * w, z - fz * l - fx * w);
    g.lineTo(x - fx * l - fz * w, z - fz * l + fx * w);
    g.fill();
  }

  private dot(x: number, z: number, color: string) {
    const { g } = this;
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, z, Math.max(1.5, zoom * 0.45), 0, 7);
    g.fill();
  }

  private words(ms: number, density: number) {
    if (params.has('quiet')) return;
    const { sim, parked, habits, crowd } = this.P,
      q = this.audit.report(),
      v = this.pick,
      h = Math.floor(sim.time / 60),
      kinds = new Map<string, number>();
    for (const u of sim.vs) kinds.set(u.kind, (kinds.get(u.kind) ?? 0) + 1);
    this.box.textContent = [
      `${sim.vs.length} vehicles (wanted ${Math.round(crowd.want)} within ${Math.round(crowd.range)} m, density ${density}), ${parked.count} parked`,
      [...kinds].map(([k, n]) => `${n} ${k}`).join('  '),
      `mean speed ${(q.meanSpeed * 3.6).toFixed(0)} km/h, ${Math.round(q.movingShare * 100)} % moving`,
      `red lights run ${q.red}   overlaps ${q.overlaps} (${q.overlapSeconds} s)   off lane ${q.offLane}`,
      `stuck over 120 s ${q.stuck}, longest wait ${q.longest} s   hard braking ${q.hardBrakes}   lane changes ${q.shifts}`,
      `${ms.toFixed(2)} ms per frame   ${h}:${String(Math.floor(sim.time % 60)).padStart(2, '0')} at ${rate}x   ${habits.last}`,
      ...(v && sim.vs.includes(v)
        ? [
            '',
            `${v.model} ${v.id}${v.route ? ` line ${v.route}` : ''}: ${(v.v * 3.6).toFixed(0)} km/h, ${v.acc.toFixed(1)} m/s2`,
            `${WHY[v.why]}${v.auth < 1e6 ? ` in ${(v.auth - v.s).toFixed(1)} m` : ''}, ${v.gapA < 900 ? `${v.gapA.toFixed(1)} m behind ${v.ahead >= 0 ? sim.vs[v.ahead]?.kind : ['', 'the player', 'something', 'somebody'][-v.ahead]}` : 'nobody ahead'}`,
            `off the middle ${v.off.toFixed(2)} m, stands ${v.still.toFixed(0)} s, stuck ${v.stuck.toFixed(0)} s, pushy ${v.push.toFixed(2)}`,
          ]
        : []),
      '',
      ...this.audit.notes.slice(-6).map(n => `${n.t.toFixed(0)} s  ${n.what}  ${n.x}, ${n.z}`),
    ].join('\n');
  }
}

await start();
