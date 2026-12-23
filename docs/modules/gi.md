# Global illumination

This module computes the indirect light of every pixel: sky seen between towers, sun bounced off a brick wall, shop windows, lamp pools, with any number of bounces and nothing baked. The entry point is `installGi(r): GiApi` in `src/gi/index.ts`, reached as `r.modules.gi`. With `TOGGLE.GI` off the built-in pass draws flat ambient light, and `TOGGLE.SPLIT_GI` shows flat on the left and GI on the right. `giSpecular` gets only a stand-in here: the [reflections](reflections.md) module overwrites it.

## How it works
1. Height clipmap (`clipmap.ts`): the city seen from above, 4 levels of 512² at 0.25, 1, 4 and 16 m per texel, drawn from every static with `hf: true`. Statics tagged `deck` become slabs with air below. Rays walk a pyramid of maximum heights (`trace.wgsl`).
2. Sun-height map (`hf_sun.wgsl`): the height below which each column is in shadow, so sun visibility anywhere is one look-up, `sunHeightVisibility(p)` in `src/shaders/common/heightfield.wgsl`.
3. World probes (`probes.ts`, `world.wgsl`): 43,000 probes in three nested grids (4, 12 and 40 m) with 64 rays each, about 1,500 refreshed per frame. They carry the second and all later bounces, light glass, particles and fog, and answer `probeIrradiance(p, n)` in `src/shaders/common/probes.wgsl`. When the light doubles or halves from one frame to the next, as when a mission starts at night, `hurry` in `index.ts` starts all probes again and makes the frame a camera cut, because the old daylight would take ten seconds to fade.
4. Screen probes (`gather.ts`, `sp*.wgsl`): one probe per 12 × 12 pixels on the visible surface, 64 stratified rays per frame (32 once it has settled), stored as spherical harmonics, reprojected, blurred along surfaces and evaluated with each pixel's own normal. A shop front or window reveal below an overhang lies inside a solid column, so its rays start from the open air in front (`hfOpen`). Rays that run out of steps along a wall take their light from the world probes (`hfGather`).
5. Contact detail: screen-space occlusion at half resolution (`ao.wgsl`) for things too small for the clipmap, exact occlusion and tinted bounce of `r.boxes` (`boxes.wgsl`) for cars.
6. Lamps and trees: `lamps.ts` draws all lights into top-down maps so that lit pavement glows back on to walls. `crowns.ts` keeps tree crowns as soft clouds, which dim the sky, shade the ground and tint what comes through.

## Look at it
```
lab/gi.html?view=bay_north|king_west|bay_queen|yonge_south|aerial|car|canopy&hour=13&weather=overcast
...&dbg=giDiffuse     indirect light only      ...&dbg=heightfield   the city as the rays see it
...&split=1           with and without         ...&trees=1&traffic=1 maples, moving cars
...&ref=200           path-traced reference
...&err=96            compares the two, prints numbers, draws a map (red too bright, blue too dark, full colour = 40%)
...&move=30           drives up at 30 m/s and compares the last moving frame with the settled picture
...&furnace=1         white world test         ...&bench=1 with --perf: milliseconds per step
```
The page shows a massing model of downtown, `public/lab/downtown.pack`, which `tools/lab/testbed.py` makes from the city compiler's working files. In the finished city: `lab/city.html?at=city-hall&dbg=giDiffuse`.

## Rules for other modules
- Statics: `hf: true` for everything that shades a street, `tag: 'deck'` for what one can drive or walk under. The `hf` pass of a surface writes building index + 1 and average albedo (`surfaceHf`).
- Cars: push one or two boxes per car into `r.boxes` every frame, as traffic and the player's car do. A car without a box has no contact shadow and no colour on the road. 128 per frame, nearest first.
- Buildings: walls take colour, window share and night glow from `facadeLite()`. Shop fronts light the pavement through `night.a`, which has no colour: `HF_SHOP` in `hit.wgsl` makes it warm white. LED walls light the street only if they are registered as lights.
- Trees: `r.modules.gi.trees.place(tileKey, tp)` and `.remove(tileKey)` with the same `tp` as for the vegetation module.
- Lamps: anything in `r.lights.groups`. `r.lights.dynamic` (headlights) lights surfaces directly but does not bounce.
- Reading it: `probeIrradiance(p, n)` is irradiance / π, `n = 0` gives mean radiance. Rays: `hfTrace(hfStart(p, n), d, 1000., 128., 0)`, then `hfRadiance(o, d, hit, lod)` from `/src/gi/hit.wgsl`. `boxTrace` for cars.

## Knobs
`gather.ts`: `PRESET` (pixels per probe and occlusion steps per quality), `history`, `ao.radius`. `probes.ts`: `BUDGET` (probes per frame), `GRIDS`. `clipmap.ts`: `PATIENCE` (how often streaming may redraw a level).

## Measured
M3 Pro, 1360 × 880, `high`. The GPU was shared, so the timings are noisy and rather too high.

| What | Result | Target |
|---|---|---|
| Whole module, streamed city: Bay St 12.5 h, King & Bathurst 21.5 h | 3.3 ms, 3.4 ms | 3.5 ms |
| Whole module, lab page: bay_north 13 h, king_west 22 h | 4.0 ms, 4.0 ms | 3.5 ms |
| Redraw of clipmap level 0, 1, 2, 3 in the city, higher of the two places | 1.3, 2.2, 3.8, 2.4 ms | |
| Clipmap per frame, computed from redraw cost and distance: 30 m/s, worst streaming | 0.12 ms, 0.55 ms | 0.6 ms |
| Furnace: mean, 1st and 99th percentile | 0.991, 0.987, 0.997 | 1 ± 0.03 |
| Moving at 30 m/s against the settled picture, 13 h clear, overcast, overcast with traffic | 2.2%, 2.9%, 3.0% | no trails |

Mean error (bias) against 96 samples per pixel of the reference, 8 × 8 pixel blocks, no cars, no screen-space occlusion:

| Hour | bay_north | king_west | bay_queen | yonge_south |
|---|---|---|---|---|
| 13 | 3.9% (+0.3) | 2.7% (-0.1) | 3.1% (-0.3) | 3.2% (-0.3) |
| 17.5 | 5.5% (-1.5) | 4.0% (+2.2) | | |
| 17.5 overcast | 4.4% (-1.7) | 3.3% (-1.3) | | |
| 20.3 | 5.0% (+1.9) | 4.0% (+2.7) | 3.1% (-1.0) | 3.8% (+1.7) |
| 22 | 3.0% (-2.8) | 3.6% (-3.5) | | |

With cars and occlusion: bay_north 13 h 7.3% (-1.7), overcast 6.7% (-3.5), next to a parked car under an overcast sky 4.9% (+3.0). Part of that is real: the reference knows cars only as boxes, so it misses the shade in the corners of a car body.

Furnace, motion and the table without cars were taken before the code had half rays for settled probes, hue-preserving harmonics, `hfOpen` and `hfGather`, the timings before the probe grids took turns (cheaper) and before `hfOpen` (one more look-up per ray from a wall). Repeat `furnace=1`, `err=96`, `move=30` and `bench=1` before quoting them.

## Known gaps
1. People push no boxes, so they have no contact shadow.
2. Every change of the render size (dynamic resolution) throws the history away: about a quarter of a second of noisier light.
3. The city is made of columns. The pavement below an overhang that is not tagged `deck` counts as indoors: at night it gets roughly twice the shop light it should.
4. Thin strips are off by up to 40% in the error maps: the lowest half metre of walls and the side faces of piers, both too bright.
5. Headlights light surfaces but do not bounce.
6. `src/city/layers.ts` hands shrubs to `trees.place` along with the trees, so they dim the light as well.
