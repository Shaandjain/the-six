/** Chooses the rules for a building: one call per building while its tile loads. */
import type { Kit } from './place/common';
import { washed } from './place/glow';
import { chimneys, dormers, house, HOUSES, lane } from './place/house';
import { roofs } from './place/roof';
import { cornices, mainFront, sides, storefront } from './place/shop';
import { balconies, docks, entrance, scaffold, scaffolded } from './place/tower';
import { FAMILY } from '../facades/model';
import { flagged, type Site } from './site';

const CANOPY =
  /slab_apartment|glass_condo|podium_condo|midrise_condo|hotel|hospital|glass_office|black_steel|precast_office|walkup|institutional_modern/;

export function* furnish(s: Site, k: Kit): Generator<void> {
  if (HOUSES.has(s.cls)) {
    house(s, k);
    if (!s.shops.length) return;
  } else if (s.cls === 'laneway_garage') return lane(s, k);
  yield;
  const work = scaffolded(s),
    fam = s.plan.family;
  if (work) scaffold(s, k);
  else
    for (let i = 0; i < s.shops.length; i++) {
      storefront(s, k, s.shops[i], i);
      yield;
    }
  yield;
  if (!work && fam === FAMILY.retail) yield* mainFront(s, k);
  else if (!work && fam === FAMILY.civic) yield* cornices(s, k, s.rnd);
  if (s.levels < 12) yield* sides(s, k);
  if (HOUSES.has(s.cls)) return;
  yield;
  chimneys(s, k);
  dormers(s, k);
  yield* roofs(s, k);
  yield* balconies(s, k);
  yield;
  if (CANOPY.test(s.cls) && !work && !(s.cls === 'walkup' && flagged(s, 'has_storefront'))) entrance(s, k);
  docks(s, k);
  if (!work) washed(s, k);
}
