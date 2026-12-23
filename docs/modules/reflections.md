# Reflections

This module computes what smooth things mirror: wet asphalt, puddles, the lake, shop windows, glass towers and car paint. The entry point is `installReflections(r): ReflectionsApi` in `src/reflections/index.ts`, stage `reflection`, reached as `r.modules.reflections`. It writes `targets.giSpecular` for every pixel: rgb is incoming light averaged over the lobe, a is the share of the contact occlusion that the lighting pass still has to apply (0, but 1 on the player's own paint, because the cube does not know the car's body). With `TOGGLE.REFLECTIONS` off there is only a plain sky lobe (`off.wgsl`).

## How it works
1. Soft copies (`soft.wgsl`): last frame's picture in four sizes, for rays that stand for a wide cone.
2. Rays (`trace.wgsl`, `rays.wgsl`): one per 2 × 2 pixels, on rougher surfaces only for one quad in four. Directions follow the visible normals of the GGX lobe with blue noise. A ray first walks the depth pyramid (`screen.wgsl`). If it finds nothing there it goes into a queue, and a second dispatch follows it through the city (`world.wgsl`): moving boxes (`boxgrid.*`), the height clipmap of the [GI](gi.md) module with its facades, lamps and probes, the environment cube where it sees the same spot, and the sky.
3. Statistics (`stats.wgsl`): what the rays of a block of 8 × 8 pixels have found. They tell a true bright history from a false one.
4. Gather (`gather.wgsl`): rougher than 0.6, `rough.wgsl` leans the diffuse light of the GI module toward the mirror direction. Glossy: neighbours' rays are weighed with the pixel's own lobe. Smoother than 0.12: a neighbour lends only the shape of its ray, the colour is looked up again for the pixel's own normal, so ripples, panes and car bodies are sharp at full resolution.
5. Lamps (`lamps.*`): far too small and bright for a handful of rays. The streak of every lamp in `r.lights` in front of the viewer, on screen or not, is computed exactly on wet ground. While lamps are on, rays from surfaces rougher than 0.1 are cut at `api.limit` (12 units, that is 1200 cd/m², or 20 / exposure where that is more), so that they do not add the lamp again. Sixteen probes along each streak ask whether the lamp can be seen from there, which gives clean shadows of cars and corners. Lamps are sorted into bins by stretch of road and direction, at most 15 per bin, strongest first.
6. Environment cube (`cube.*`, `env.wgsl`): drawn around the player's car (around the camera when no car is within 40 m), one face per frame, filtered into roughness mips. Its alpha is 1 / distance and `envFaces` says where each face was drawn from, so a look-up walks to the real ground, wall or car and reflections stay in place while the car moves.

## Look at it
```
lab/reflections.html?set=balls|paint|wet&view=&hour=16&weather=rain    chrome 0-1, paint, glass; three cars (view=side|front); lanes of wet ground with signs and tail lamps (view=low)
...&ref=1        brute force                       ...&err=96     table and map of the error against it
...&drive=30     down the street at 30 m/s         ...&off=REFLECTIONS     sky lobe only
lab/city.html?at=queen-west-strip&hour=21.5&weather=rain    wet night on Queen Street with lamps (Bay Street: at=-23,358,0)
```
The first page needs the [massing model](gi.md#look-at-it). Several pictures from one page load, with `&dpr=.5` in the address and `--size 2720x1760` (settings are listed in `src/reflections/lab/sheet.ts`), and the cost of every step:
```
--eval "import('/src/reflections/lab/sheet.ts').then(m => m.sheet([{ set: 'wet', hour: 22 }, { ref: 100 }, { cube: true }, { drive: 30 }]))"
--eval "import('/src/reflections/lab/tools.ts').then(m => m.cost(['high', 'low']))"
```
Brute force knows no streaks from `lamps.ts`: set `api.parts.lamps = false` before a comparison at night, then its rays see the lamps themselves.

## Rules for other modules
- Forward surfaces: `shadeForward` already reflects through the cube. In a shader of your own: `#include </src/reflections/env.wgsl>`, then `envReflect(worldPos, reflect(-V, N), roughness)`.
- Player's car: keep `frame.carPos` up to date and leave `cube` out of its surfaces' `passes`, or the car mirrors its own inside. Body panels are `M_CARPAINT` (clear coat of roughness 0.02), windows `M_GLASS`. `api.cube.rate = 0` freezes the cube.
- Other cars: a box in `r.boxes` with a colour is what puddles see of a car that is off screen. `emit` makes it glow.
- Lamps: everything in `r.lights` gets a streak. Do not add fake glow to the ground for them. A bright lens without a `LightDesc` (traffic signals) is seen by rays only.
- Statics: `cube: true` puts a mesh into car paint and glass, `hf: true` into everything else.

## Knobs
`index.ts`: `PRESET` (roughest surface with rays, where quads begin to rest, steps, history, rays gathered). `cube.ts`: `SIZE`, `FACES` (faces per frame). `lamps.ts`: `REACH`, `STRETCH`, width of streaks (`tail`, `lim`).

## Measured
M3 Pro, wet night on Bay Street with 300 lamps, reflections and cube together. Taken on a slightly heavier variant of the code, which costs about a tenth more.
- High, quiet machine, an earlier state of the code: 3.2 ms (cube 0.6). Dry noon 2.0 ms. Fog scene: high 2.2, medium 1.9, low 1.8 ms.
- High, 1360 × 1174, other jobs running: 5.3 ms, of that the cube 0.85. Leaving out a step saves: rays 2.0, gather 1.8 (its glossy part 1.2, sharp pixels 0.3), statistics 0.3, soft copies 0.1, lamps 0.1 ms.
- Error against brute force, chrome balls by day, roughness 0 to 0.9 in percent: 8, 9, 12, 13, 13, 11, 24, 35, 35, 16.
- Compared by eye with brute force and found right: a wet night and wet noon on Queen Street, puddles, ball row, paint, lanes with signs, the lake by day, dusk and night, glass towers at 30 m/s.

## Known gaps
1. The cost is over the budget of 2.0 ms on `high`, and `medium` and `low` are hardly cheaper. Ideas: fewer steps (`steps`), smaller lamp struct, f16 in the glossy loop, cube at half rate on medium.
2. The history is lost whenever the dynamic resolution changes: one grainy frame on wet ground and glass. At 30 m/s there are scratches on wet pavements and a grainy bright cloud on asphalt that mirrors a row of lit windows.
3. Lamps sliding along the paint of the player's car at night were judged on test shapes only.
4. Roughness 0.6 to 0.8 (dry concrete, worn asphalt) is 24 to 35 percent off: 0.7 too bright, 0.8 too dark.
5. Streaks are softer and wider than in photos of wet streets, the road between them brighter. The comparison with calibrated wet [views](views.md) has not been done.
6. Tail lamps are seen by rays and drawn by `lamps.wgsl`, so their streaks can be twice too bright. Traffic signals have no `LightDesc`, so far away their streaks are grainy.
7. The cube holds trees only as flat pictures within 60 m, landmarks only as their far model, and no people or road markings.
