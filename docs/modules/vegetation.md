# Vegetation

This module draws trees, shrubs, hedges, flowers, ivy, grass and fallen leaves through all seasons. Plants are grown and leaves are painted by code in `tools/vegetation`, stored in `public/veg` and drawn by `installVegetation(r, ctx)` in `src/vegetation/index.ts`. There are no bought or scanned models.

| File | Job |
|---|---|
| `data/trees.json` | 38 species: size, growth curve (`allo`), names in the city inventory (`match`). Append only, because the tiles store the index |
| `tools/vegetation/leaves.py` | paints twigs with real leaf shapes, bare winter twigs, blossom and fallen leaves into `public/veg/*_a.webp`, `*_b.webp` and `atlas.json` |
| `tools/vegetation/grow.ts`, `species.ts` | grow four sizes of each of the 21 species with a model of their own into `public/veg/plants.pack` (run after `leaves.py`) |
| `tools/vegetation/bare.py`, `species.py` | checks: leafless trees drawn without the game; which species the names in the inventory lead to |
| `src/vegetation/index.ts`, `cull.wgsl` | placement by tile; one compute thread per plant picks level of detail and visible parts for the picture and each shadow cascade |
| `species.ts`, `plant.wgsl` | how each species looks through the year (colours, calendar, bark, translucency); seasons, wind and leaf colour in the shaders |
| `leaf.surface.wgsl`, `wood.surface.wgsl` | near plants: leaf cards and tapered branches, snow on both |
| `impostors.ts`, `bake.wgsl`, `impostor*.wgsl` | far plants: a quad that blends the three nearest of 36 pictures, which are baked while the game loads; season and colour are added when it is drawn |
| `ground.ts`, `groundmap.wgsl`, `scatter.wgsl`, `grass.surface.wgsl`, `litter.surface.wgsl` | lawns and fallen leaves around the camera |
| `ivy.ts` | climbers on free side walls of old houses, found through the building records and a ray against the wall |

## Placement
`tools/city/world_green.py` plants about 80,200 trees, shrubs and flower beds. Street trees come from the City's inventory with species and trunk diameter and are thinned to the number that street photos show. Woods and ravines get about one tree per 50 m², parks, yards and front gardens follow rules. Height and crown come from the growth curve of the species. The lod tiles hold the result as `tt` and `tp` (see [world-format](world-format.md)). After a change of `match` or `allo` run `tools/city/props.py` and pack the tiles again, after a change of `allo` also `grow.ts`.

```ts
const veg = await installVegetation(r, ctx)   // ctx lets ivy find walls
veg.place(tileKey, species, tp, yaw?)         // everything of one tile; the same key replaces. yaw only for ivy (looks away from its wall)
veg.remove(tileKey)
```
Trees are passed on to `r.modules.gi.trees`, so crowns dim the sky below them. Grass and fallen leaves need no call: they grow on static meshes of the surface `ground` (or tagged so) where the material is `grass`, leaves also in gutters, and read the curb distance from `extra`. At most 4096 groups of plants (48 m cells, 64 plants each) are drawn per frame, nearest first. The densest part of the city has about 4,400 groups within the drawing range of 1,800 m in all directions together, so one view stays below the limit.

## Lab page
```
lab/veg.html?scene=species&sp=oak&dbh=9,24,42,60       four trunk sizes (cm) of one species
lab/veg.html?scene=lineup    every species    ?scene=street   residential street    ?scene=wood   100,000 trees from a bridge
... &hour=18.5 &doy=293 &weather=overcast &without=gi,post
node tools/shot.mjs "lab/veg.html?scene=street&acc=0" out.png --perf --eval "__bench()"        cost with and without plants
node tools/shot.mjs "lab/veg.html?scene=lineup" out.png --eval "__match()"                     leaf cards against far pictures, per species
```
`__sheet([{cam:[x,y,z,tx,ty,tz], hour, doy, weather, fov, label}, ...], columns)` in `--eval` draws many pictures in one page load. `__bench(rounds, ['', 'veg.on = false', 'mute(1)'])` compares set-ups, `mute(view, ...lists)` leaves draw lists out. Use one page load per season: lawns in the height clipmap keep the season they were drawn in.

Tree-lined places for `lab/city.html?at=x,z,0`: Palmerston Boulevard -2099,-1617, Annex -1406,-2244, Cabbagetown 1701,-1117, Don Valley 2072,-1933, Queen's Park -438,-1409, Trinity Bellwoods -2623,-150.

## Knobs
- `veg.farScale` (distance of the hand-over to pictures), `veg.fullDist` (up to here no leaf card is dropped), `veg.cardShadows` (false: near shadows come from a picture of the crown too, as in the preset `low`), `veg.ground.grass`, `veg.ground.leaves`; presets: `PRESET` in `index.ts`. `FOREST` there: trees per cell from which it counts as a wood (thinner, no card shadows).
- `cull.wgsl`: `SHADOW_SET` (share of cards that cast near shadows: 0 all, 1 half, 2 a quarter), `NEAR` (front-to-back order), `TRUNKS`, `FOREST` (distance from which a wood is drawn with fewer, wider trees).
- `impostor.surface.wgsl` `SUNLIT`: brightness of far crowns against near ones. `plant.wgsl` `sail`, `thinLine`: wind and darkness of bare twigs. `species.ts`: everything about colour and dates.

## Measured
M3 Pro, 1360 x 880, `high`, residential street with closed canopy, with plants minus without, shadows included, GPU shared with other programs: July 2.68 ms (culling and grass scatter 0.41, shadows 1.0, G-buffer 1.28), low camera 2.34, December 2.63. The target is 2.0. The wood of 100,000 trees takes 6.7 ms from above and 6.3 ms from the road through it.

## Known gaps
- A tree-lined street costs about 0.7 ms more than its target. Ideas that have not been tried: culling per view, a quarter instead of half of the cards in near shadows (`SHADOW_SET`), grass cells kept from frame to frame, fewer thin branches from 16 m on.
- Far pictures do not match near plants for some species: white pine and white cedar are 1.5 to 1.65 times too bright, hedge, boxwood and flowers less than half as bright. The small ones hand over at 26 m, so it can be seen.
- Bare crowns without snow are a little sparser than in December photos, and thin twigs look pinkish against blue sky. Lawns are brown in December (`grassSeason` in `src/materials/ground_parts.wgsl`), while a photo of 5 December shows green ones.
- Sunlit lawn far away is paler than in photos, October reds are a little too strong, and pine clumps look like leaves in January.
- 17 of the 38 species borrow the shape and leaves of a relative (`like`): an ash has linden leaves in ash colours.
- Only the player's car stirs leaves, traffic does not. Planters and clipped hedges are props (`planter`, `hedge`) and do not follow the seasons.
- Ivy on real houses, the wooded ravines and leaves behind the moving car have not been checked in the running city.
