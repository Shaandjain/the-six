# Effects

This module draws what flies, drifts or glows for a moment: rain, snow, smoke, sparks, steam, skid marks and mission markers. The entry point is `createFx(ctx): FxApi` in `src/fx/index.ts`, reached as `ctx.fx`. `?without=fx` in the address leaves it out.

## Files

| File | Does |
|---|---|
| `index.ts` | weather, wheels and bus events in, orders out |
| `kit.ts` | what bursts, burns and steams look like: sparks, debris, steam, flame, geyser, firework, short lights |
| `tyres.ts` | smoke, dust, drops, clods and marks of the player's wheels, drops and tracks of traffic |
| `skids.ts`, `skid.surface.wgsl` | long-lived ribbons on the ground, decal pass |
| `markers.ts`, `marker.wgsl` | mission rings and ribbons |
| `gpu.ts`, `pool.ts`, `params.ts`, `util.ts`, other `.wgsl` | particle pools, simulation, half-resolution smoke, full-resolution pass |

## What triggers what

- `r.env.weather.rain` 0..1 becomes mm/h in `index.ts` (`mmh`: 0.8 gives 14), `snowfall` goes straight through.
- `collision`: sparks (amount speed / 8), above 5 m/s plastic, against cars and streetcars also glass; dirt when the car digs into grass, gravel or dirt; nothing against people. Weak events while scraping give a few sparks by sliding speed.
- `prop-hit`: a hydrant gives a geyser, bins and newspaper boxes give paper. `backfire`: flame out of the exhaust.
- `teleport`, `reset`: skid marks, pools and running jobs are cleared. Steam sources and markers stay, their owners remove them.

## Use from other modules

- `sparks(p, n, amount)`, `fireworks(p)`, and `debris(p, kind, amount, vel?)` with `glass`, `plastic`, `leaves`, `paper`, `water`, `snow` or `dirt`.
- `steam(p, rate)` returns its stop function. A source further than 160 m from the camera rests.
- `marker(p, { kind, radius, color?, yaw? })` with `checkpoint`, `goal`, `pickup` or `gate` returns `move` and `remove`.

## Knobs

`Tyres.mist` (0 = no spray and powder puffs, 1 = full), `FxGpu.streaks` (contrast of rain, 1 = physical), `FxGpu.amount` (share of drops, by quality), `CAP` in `params.ts` (size of the pools).

## Known gaps

1. Rain and snow are hardly visible while driving, because the temporal pass removes the streaks: 4.10 % of pixels are more than 20 % brighter without it, 0.61 % with it. They need a late RGBA16F layer that [post](post.md) adds after the temporal pass and before the glow, not in `targets.resolved`, which is the history. The shutter in `gpu.ts` is fixed at 1/60 s instead of following post.
2. Flame, sparks, leaves and paper leave ghost outlines for some frames. Ideas: in post, no statistics where transparent cover is above 0.1, and the larger cover of two frames; here, a reactive mask or velocity for leaves, paper and shards.
3. Spray and powder snow are off (`Tyres.mist = 0`), because they look like glowing blue cotton balls. They need one puff every 0.1 to 0.15 m instead of per second, optical depth 0.05 to 0.1, stretched along the motion, and neutral `SPRAY`, `SPRAY2`, `POWDER`.
4. Smoke and steam are too blue and too dark, a standing burnout turns into flat fog. Ideas: add the probe's mean radiance to `o.up` and `o.down` in `puffs.wgsl`; in `fsSmoke` a sun term up to albedo / π, a floor in the self-shadow, noise in world space with one seed per trail.
5. The hydrant geyser is a faint wisp (about 35 % opaque), without curtain, splashes or water on the road. Flying glass cannot be seen, water and snow bursts are smooth balls, close flakes are hard bars, and the nearest marker ribbon looks flat up close.
6. A firework opens as a white ball. Its smoke should fade in over a second, and lamp distances in `puffs.wgsl` and `lampAt` should not go below the puff radius. Nothing in the game calls `fireworks`, although M11 announces them as a reward.
7. A broken signal cabinet throws paper: the pattern for bins in `index.ts` also matches `signal_cabinet`.
8. Missing: curb water, drops on the lens, exhaust vapour, breath, blowing snow, ambient leaves and paper, chimney smoke, fountain jets, heat haze. Lens drops and haze need a UV distortion input in post.
9. There is no lab page, and the cost in the driving game is not measured (budget 1.0 ms typical, 2.0 ms worst). The sparks of a scrape and the geyser and paper of a real `prop-hit` have not been looked at.
