/** Street kit lab.
 *  ?type=lamp_cobra,hydro_pole  every variant of these types in a row. v=2 only this one, seeds=3 more of each, yaw=30
 *  turns them, bits=7:2,0:0 fixes seed axes ?set=lamps|signals|signs|... a prepared row, see SETS
 *                                 zoom=1.5 closer, at=y px=x where to look, lift=0.5 camera higher, follow=1.2 stays that near the first animal
 *  ?view=queen|signals|sky|...  the dressed crossing, see VIEWS and STYLES in props_street.ts. style=spadina poles and
 *  lamps of another street, bare=1 without the kit
 *  ?with=                       leaves out sky, GI, reflections and post, which are on by default here */
import { lab, num, params } from './harness';
import { extras } from './extras';
import { installMaterials } from '../materials';
import { installProps } from '../props';
import { WorldMeshBuilder } from '../render/statics';
import { DEG, packOct, type Vec3 } from '../core/math';
import { MAT } from '../materials/table';
import { streetScene } from './props_street';

const SETS: Record<string, string> = {
  lamps: 'lamp_cobra,lamp_cobra_double,lamp_highway,lamp_acorn,lamp_globe,lamp_ped',
  signals: 'signal_mast,signal_pole,crossover',
  signs: 'sign_street,sign_stop,sign_parking,sign_speed,sign_oneway,sign_ttc',
  poles: 'hydro_pole,catenary_pole',
  transit: 'shelter,sign_ttc,bench,bin,bikeshare_station',
  furniture: 'bench,bin,bike_ring,bike_parked,mailbox,news_box,hydrant,bollard,planter,tree_guard,pay_station',
  boxes: 'mailbox,relay_box,signal_cabinet,hydro_box,phone_booth,pay_station,bin_res,bags,steam_vent',
  works: 'cone,barrel,delineator,barrier_jersey,barrier_wood,fence_construction,crowd_barrier,hoarding',
  site: 'road_plate,toilet_portable,rolloff_bin',
  crane: 'crane',
  food: 'hotdog_cart,food_truck,patio',
  trade: 'sandwich_board,fruit_stand',
  way: 'pylon_to360,info_pillar,poster_column,speed_sign_flex',
  life: 'raccoon,pigeons,squirrel,gull',
  park: 'muskoka_chair,umbrella_beach,picnic_table,fence_iron,fence_wood,hedge,flag_pole,statue,fountain,playground',
  water: 'boat,ferry',
  road: 'guardrail,gantry,billboard',
};

const NAMES: Record<string, [string, string]> = {
  sign_street: ['Queen Street West', 'Spadina Avenue'],
  signal_mast: ['Spadina Avenue', ''],
  signal_pole: ['Queen Street West', ''],
  shelter: ['Queen Street West', ''],
  sign_ttc: ['501 301', ''],
  gantry: ['York St, Bay St, Yonge St|EXIT 1 km', 'Lake Shore Blvd|EXIT 400 m'],
};

lab(async ({ r }) => {
  if (!params.has('with')) params.set('with', 'sky,gi,reflections,post');
  await installMaterials(r);
  await extras(r);
  const P = await installProps(r),
    count = new Map(P.models);
  Object.assign(window, { __props: P });
  if (params.has('view')) return streetScene(r, P);

  const names = (SETS[params.get('set') ?? ''] ?? params.get('type') ?? SETS.lamps)
      .split(',')
      .filter(n => count.has(n)),
    yaw = num('yaw', 0) * DEG;
  const row: { name: string; v: number; x: number; seed: number }[] = [];
  let x = 0,
    top = 0;
  for (const name of names)
    for (let v = 0; v < count.get(name)!; v++) {
      if (params.has('v') && v !== num('v', 0)) continue;
      const [x0, x1, y1] = P.extent(name, v),
        w = Math.max(0.7, (x1 - x0) * 1.12 + 0.25);
      top = Math.max(top, y1);
      for (let k = 0; k < num('seeds', 1); k++) {
        row.push({ name, v, x: x + (yaw ? w / 2 : x1 * 1.06 + 0.12), seed: P.seedFor(name, v, k) });
        x += w;
      }
    }
  const bits = (params.get('bits') ?? '')
    .split(',')
    .filter(Boolean)
    .map(q => q.split(':').map(Number) as [number, number]);
  row.forEach((q, i) => {
    // one at a time, because each asks for the look of its own variant
    P.look = () => ({ tag: P.tagOf(q.name, q.v), bits });
    P.place('row' + i, [q.name], [q.x - x / 2, 0, 0, Math.PI + yaw], [q.seed], [NAMES[q.name]]);
  });

  const b = new WorldMeshBuilder(),
    up = packOct(0, 1, 0),
    front = packOct(0, 0, 1);
  b.quad(
    ...([
      [-60, 60],
      [60, 60],
      [60, -60],
      [-60, -60],
    ].map(([x, z]) => b.vert(x, 0, z, up, x, z, MAT.concrete, 0)) as [number, number, number, number]),
  );
  if (top < 30)
    b.quad(
      ...([
        [-60, 0],
        [60, 0],
        [60, 14],
        [-60, 14],
      ].map(([x, y]) => b.vert(x, y, -14, front, x, -y, MAT.brick_red, 0)) as [number, number, number, number]),
    );
  r.statics.add({ surface: 'world_basic', ...b.build(), hf: true });

  const near = num('follow', 0);
  if (near)
    return () => {
      const a = P.animals()[0];
      if (!a) return;
      const [x, y, z] = a.p,
        turn = a.yaw + yaw;
      r.camera.pos = [x - Math.sin(turn) * near, y + near * num('lift', 0.35), z - Math.cos(turn) * near];
      r.camera.target = [x, y + num('at', 0.15), z];
    };
  const t = Math.tan(r.camera.fovY / 2),
    d = (Math.max(x / 2 / t / (innerWidth / innerHeight), top / 2 / t) * 1.12) / num('zoom', 1),
    y = num('at', top * 0.5),
    px = num('px', 0);
  r.camera.pos = [px, y + d * num('lift', 0.12), d] as Vec3;
  r.camera.target = [px, y, 0];
});
