# Props

Props are the furniture of the streets: lamps, signals, poles, wires, signs, benches, shop displays, building sites, boats and small animals, 77 types in 161 variants. The models are written in code (`tools/props`), baked offline into `public/props` and put into the world by `installProps(r, ctx)` in `src/props/index.ts`. Names, sizes, masses, break speeds and draw distances are in `data/props.json`. A name without a model is skipped with one warning.

```ts
const P = await installProps(r, ctx)
P.place(tileKey, types, positions /* x y z yaw */, seeds, names?)   // a key may be filled in several calls
P.wires(tileKey, links /* two feet with yaw */, kinds)              // 0 hydro line, 1 streetcar span, 2 contact wire, 3 service drop
P.remove(tileKey)
```

| File in `src/props` | Job |
|---|---|
| `index.ts` | placement, seeds, lights, lettering, groups, knocked-over props |
| `districts.ts` | the look of a street: lamp family, light source, pole paint, sign plate (table B of `docs/research/streetscape.md`) |
| `signals.ts`, `text.ts`, `tables.ts` | live signal lenses and countdown, text atlas from distance-field glyphs, the GPU tables behind both |
| `far.ts`, `far.wgsl`, `wires.ts` | everything thinner than a pixel: wires, distant poles, points of light. Coverage is turned into energy, so they do not flicker |
| `life.ts` | raccoons, squirrels, pigeons, gulls, steam, boats |
| `finishes.ts`, `format.ts`, `prop_common.wgsl`, `prop.surface.wgsl`, `prop_glass.surface.wgsl` | table of finishes, records shared with the builder, shaders |

## Placement

The city compiler places about 136,500 props: `tools/city/props.py` with `world_poles.py`, `world_signs.py`, `world_works.py`, `world_furniture.py` and `world_highway.py`. Surveyed and mapped positions come first, rules fill the rest. The tile arrays are described in [world-format](world-format.md).

- The position is the foot on the ground. The front looks along -z at yaw 0, see [world conventions](../ARCHITECTURE.md#world-conventions). Shelters open to the road, bins, boxes, carts and patios to the sidewalk, signs face the reader. The arms of `lamp_*`, `hydro_pole`, `catenary_pole`, `signal_mast` and `crossover` and the panels of `gantry` reach along -z over the road. `lamp_highway` stands on the outer parapet or shoulder and reaches over the deck.
- Seeds choose variant, colours, stickers and wear. The seed of a signal carries its signal index, vehicle group and pedestrian group. The look of a street comes from `districts.ts` through `ctx.city.nearestRoad`, so the placement does not have to know it.
- `hydro_pole` and `catenary_pole` ignore the seed. `poleSeed(x, z)` decides, so that a wire finds its ends while the tile of the other pole is still loading. A hydro pole carries a street lamp when bits 2 and 3 of that hash are 0 or 1. A span wire may end at either of them or at `lamp_cobra`. `lamp_acorn` is too low, such a wire is left out.
- Lettering: `sign_street` takes the street parallel to local x and the street parallel to local z, `signal_mast` the name on its arm, `sign_ttc` route numbers separated by spaces or commas. `gantry` takes `line, line|strip`; a strip that starts with EXIT is amber, and two panels take two strings.

| Rarer types | Where they stand | Count |
|---|---|---|
| `crossover` | one for each direction of travel at a pedestrian crossover, on the right-hand curb in front of the crosswalk | 77 |
| `crane`, `rolloff_bin`, `toilet_portable`, `crowd_barrier`, `road_plate` | building sites, with cranes at least 60 m apart; road works and the subway works on Queen Street | 24, 112, 198, 118, 204 |
| `pylon_to360`, `info_pillar`, `poster_column` | main streets downtown, about 1 m behind the curb, and mapped guideposts; poster columns by the shops of Spadina, College, Dundas West, Augusta and Queen West | 265, 120, 10 |
| `sandwich_board`, `fruit_stand` | in front of shops; fruit stands mostly in the Chinatowns and Kensington, with their back to the wall | 1,702, 129 |
| `speed_sign_flex` | in pairs on the centre line of two-lane streets in front of schools | 59 |

## Models

- A model is one function over the kernel in `tools/props/geo.ts`, run once per variant and level. `variants` are weights and `tags` name them for `districts.ts`; a variant with weight 0 appears only where a street asks for its tag. `g.L(a, b, c)`, `g.hi` and `g.mid` choose detail; `line`, `glint`, `light`, `wire`, `post` and `head` leave records for the runtime.
- Seed axis `a` is bits 2a and 2a + 1. `g.when(axis, mask, f)` shows geometry for some values only. A vertex has room for one rule, so `when` inside `when` throws. Fixed axes: 6 light source of a lamp, 7 paint of a pole (0 galvanised, 1 black with red arms, 2 teal, 3 black).
- `g.ad` is advertising on the lamp circuit, `g.board` a billboard sheet, `g.lit` and `g.litv` follow shop hours (`USE_SIGN`). Nothing lit is above 3 scene units at night.
- Road lamps throw 14,000 lm in three beams (`roadLight` in `tools/props/models/parts.ts`): 36 lx under the lamp, 0.015 units on asphalt. The two side beams burn within 150 m of the camera. One lamp in 61 is out.

```
.cache/venv/bin/python tools/props/glyphs.py             # letters -> .cache/stage/props
node tools/props/art.ts                                  # artwork of signs and posters, drawn as SVG and rendered in Chrome
node tools/props/build.ts [--quiet]                      # models and occlusion -> public/props/props.pack, 3 to 60 s
.cache/venv/bin/python tools/props/preview.py out.png hotdog_cart:1 bin:0:7 --yaw 30     # name:variant:seed, picture without a GPU
```

`build.ts` needs what the first two write to `.cache/stage/props`, so a fresh checkout has to run all three once. Later the first two are needed only when letters or artwork change. Both take their fonts from the program folder of Blender 5.2.

## At run time

Props of one variant that stand within a 64 m square form a group, which is on the GPU only while the camera can see its last mesh (`sweep` in `index.ts`). An instance type costs about 14 draws per frame wherever its instances are, and a city holds every type somewhere. Props with a `breakSpeed` report to `ctx.physics.addProp`. When one breaks, its lamp and signals go dark, its span wire comes down, its distant stand-in goes, and a moving copy follows `propPose` until it rests.

`lab/props.html?type=a,b` or `?set=lamps|signals|signs|poles|transit|furniture|boxes|works|site|crane|food|trade|way|life|park|water|road` shows models in a row (`v seeds yaw zoom at px lift bits=7:2`). `?view=queen|signals|corner|sky|walk|north|hydro|far|above|cross|shops|works|crossover|stop|lamp` shows a dressed crossing, `style=core|spadina|college|...` gives it the poles and lamps of another street (`STYLES` in `src/lab/props_street.ts`), `bare=1` takes the props away. With `tools/shot.mjs`, `--eval "gbufferCost()"` and `--eval "shimmer()"` measure cost and flicker.

## Known gaps

- The second head of a signal mast, for traffic on the near side, takes the signal group whose direction fits best (`best` in `signals.ts`, limit 0.6). Where streets meet at an angle this can be the light of the cross street: at five masts the best fit is more than 45 degrees off, two of them at Bay and Queen (x -9, z 72 and x 1, z 60).
