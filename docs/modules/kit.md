# Kit

[Facades](facades.md) are shaded walls. The kit adds the real shapes on and around buildings that a driver sees against the sky and in the sun: porches with steps and railings, gable boards, dormers, chimneys, cornices, awnings, blade signs, fire escapes, window units, balconies and what stands on them, entrance canopies, loading docks, scaffolding, roof plant, water tanks, billboards, patios, fences, hedges and front walks.

## How it works
- A piece fits every size. A vertex is `share * size + metres` (`format.ts`), so a porch roof can be 1.8 m or 7 m wide and its boards keep their thickness. Repeated parts (balusters, steps, brackets) carry a number k, and an instance shows the first N of them. Options (post turned or square, roof hipped or flat) are bits of the seed.
- Each set of options of a piece is an instance type of its own (`APART`, made by `cut()` in `index.ts` when first needed, about 125 at a place), so the GPU does not work through triangles that an instance does not show. In Kensington this lowers the cost from 1.29 to 0.30 ms, for 700 to 1,500 more draw calls (0.1 to 0.2 ms on the CPU).
- Placement reads the loaded mesh. `site.ts` finds walls, gables, eave boards, dormers, chimneys and flat roofs of a building in its wall vertices, so pieces sit on what is really there. Window bays, floors and doors come from `src/city/facades/layout.ts`, the same maths as the shader.
- The result is fixed by the building seed. Houses of one row share the kind of porch, gable and fence (`row`), and paint differs by owner. How often a shop has an awning or a blade sign follows its street (`place/streets.ts`, Table C of `docs/research/streetscape.md`).
- `place(tile, { words })` furnishes a tile in slices of 0.6 ms and returns true until it is done, `remove(tile)` drops it. Results stay on the CPU in cells of 64 m. Only cells within the range of a piece own instances, and at most 2,500 new ones appear per frame.
- Over the last eighth of its range a piece sinks into its wall or into the ground, and awnings roll up (`LEAVE` in `format.ts`). Balconies and cornices hand over to the painted ones (`near()` of the facades).
- Patios, umbrellas and flower boxes stand from May to October, wreaths and strings of lights from 25 November to 11 January. A tile is furnished for all seasons, and the calendar decides what is shown.
- At night a sign burns with the signs of the city (`litOne(USE_SIGN, r)`) or as long as its own shop is open, at a radiance of 3 scene units or less. The nearest 90 porch and shop lamps within 95 m are real lights. The glow on balcony ceilings and on washed stone piers is drawn by the shader.
- In the game (`solid.ts`) porch floors, stairs and scaffolds are solid. Fences, hedges, patio tables, chairs, umbrellas, planters and bins on the ground give way and tumble, and all is whole again when the cell comes back. If collision fails, `[kit] collision is off` is reported once and drawing goes on.
- A building that fails is reported once and stays bare, and its tile goes on.

## Files
| Path | What |
|---|---|
| `src/city/kit/index.ts` | `installKit(r, ctx?)`, streaming, instance types, lamps, `TUNE` |
| `format.ts`, `kit.surface.wgsl` | options, vertex layout, the one shader (compiled solid and cut-out) |
| `site.ts`, `pen.ts`, `signs.ts`, `walks.ts`, `solid.ts` | reading a building, collecting pieces, lettering records, distance to walkways, collision |
| `furnish.ts`, `place/*.ts` | the rules: `house`, `shop`, `shopsigns`, `patio`, `roof`, `tower`, `glow` (lights), `streets` (habits of a street), shared helpers in `common` |
| `tools/kit/*.ts` | models as code (`house`, `shop`, `roof`, `tower`), occlusion baker, pack writer, checks without a GPU |
| `lab/kit.html`, `src/lab/kit.ts`, `src/lab/kit_views.ts` | lab page and its list of places |

## Look at it and check
```
node tools/kit/build.ts                       writes public/kit/kit.pack (6 to 30 s); with piece names it only prints sizes
node tools/kit/run.mjs check [all | ix_iz ..] furnishes real tiles in Node: counts, odd pieces, time per step. --doy 342 = instances on that day,
                                              --streets = awnings and signs against Table C, --where awning.dome = list of places, --again 6 = shortest of six times
node tools/kit/run.mjs view kensington out.png [--sun az,el] [--kit 0] [--pick x,y] [--winter]   software picture without the GPU; b:26343,14 = one building
node tools/kit/solid.mjs                      drives the real car into fences, chairs, hedges, stoops and scaffolds, without a page; exit code 1 on a fault
lab/kit.html?view=kensington                  real tiles (places in src/lab/kit_views.ts) or cam=x,y,z,tx,ty,tz; &with=sky,gi,post,vegetation,props &doy=200 &hour=19 &kit=0
lab/kit.html?set=row&class=bay_gable&view=street     synthetic row; class=street is a main street
lab/kit.html?set=pieces&piece=awning          every option of a piece
```
City views of one `tools/shot.mjs` call share one page. With `--perf --eval "__cost()"` the page prints what the kit costs in each pass.

Knobs: `TUNE` in `index.ts` (slice, new instances per frame, lamp range and number); `far` and `shadow` of each model in `tools/kit` for draw and shadow distances, then build; `LOOK` in `place/house.ts` (porches by class) and `place/streets.ts` (awnings and signs by street) for how often things occur.

## Measured
- CPU, all 545 tiles in Node: 1,069,856 pieces and 35,035 lamps without an error. A tile takes 1.3 to 2.4 ms in the median and 13 ms at most, and 27 of 266,017 steps take over 1 ms.
- Instances near the lab places in December, upper bound: 10,400 (kensington_ave) to 32,000 (yonge_wellesley). Budget 60,000.
- GPU on an M3 Pro at 1360 x 880, shadows and G-buffer, with minus without the kit: queen_west 0.35 ms, kensington 0.30, yonge_wellesley 0.27, cityplace 0.16, culling 0.00. Budget 1.2 ms. Awnings, porches, cornices, signs and chimneys now reach 25 to 60 % further than when this was measured. Draw calls 949 to 1,851 with the kit, 158 to 377 without.
- The pack holds 31 pieces with 125,920 vertices and 84,000 triangles in 1.14 MB. `solid.mjs` passes its ten cases (chairs fly 10 m at 30 km/h, a stoop stops the car).
- Shops with an awning and signs per 10 m, target in brackets: Kensington Avenue 58 % and 3.2 (60, 3), Augusta 50 % and 2.9 (45, 2.5), Spadina in Chinatown 34 % and 3.8 (35, 4), Queen Street West 25 % and 2.8 (25, 2.5 to 3), downtown Yonge 7 % and 3.1 (5 to 10, 2.5 to 4), Front Street East 22 % and 1.6 (25, 1).

## Known gaps
- Houses without a front door in the wall data (2,495 of 27,234, see [facades](facades.md#known-gaps)) get no porch, steps or front yard.
- Levels of detail switch hard, because the engine has no cross-fade. Only the far end of a range is soft.
- One step cannot be interrupted: the Enercare Centre (building 11640, tile -12_4) takes 5 to 7 ms in one step when its tile loads.
- 35 wall units, 5 loading docks and 2 balconies lie far under the ground, and 13 downpipes are 45 to 87 m long.
- The physics takes every fence panel as 3.04 m long, so a gate is a little narrower than it looks.
- Knocking over patio furniture earns no points: `SMASH` in `src/game/skills.ts` does not know `kit_chair`, `kit_table`, `kit_umbrella`, `kit_planter` and `kit_bin_res`.
