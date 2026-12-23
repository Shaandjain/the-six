# People

This module puts pedestrians on the sidewalks around the player, up to 250 within 180 m: who they are, what they wear, how they walk, wait, cross, queue and board. Nobody can be hurt: whoever is in the path of a car steps or leaps aside, and the car's own box pushes out anybody who is left. In tests at 14 to 119 km/h the smallest gap was 0.32 m.

## Files
| File in `src/people` | Job |
|---|---|
| `index.ts` | `createPeople(ctx)`: who is on the street, streaming, umbrellas, eyes, the API |
| `place.ts` | how busy a street is and who is there: pedestrian counts per street section, hour, weekday, weather, season |
| `looks.ts` | a person from a seed: face, skin, hair, clothes for the temperature and the errand; dogs, pushchairs |
| `sim.ts` | walking, avoiding, waiting at the light, crossing, groups, dogs, getting clear of cars |
| `sites.ts`, `graph.ts` | stops (board, get off), benches, lines at food trucks and carts; the city's walking network joined into chains |
| `motion.ts` | speed and stance to clips, blends, arm poses; the phase follows the distance, so feet stay put |
| `gpu.ts`, `*.wgsl` | pose compute pass, one instanced surface for all clothes and heads, contact shadows |
| `assets.ts` | reads `public/people/people.pack`: modules (a jacket, a head, a pair of shoes) with three LODs, BC7 textures, clips |

## Look at it
`lab/people.html?view=` takes `line` (3, 8, 20, 50 m; `&d=3` one row), `walk` (side view, foot slip measured; `&clip=brisk&body=1`), `clips`, `wear` (`&temp=-6&style=office`), `pets`, `crossing` (`&hour=8.5&hood=Financial+District&crowd=2`; `&car=14` drives over the sidewalk) and `street`, a crowd in the real city (`&at=bay-king&hour=8.5&doy=202`; `&site=bench|line|stop` goes to the nearest one with people). Add `&with=sky,gi,post`.

`node tools/people/check.mjs early|streets|crowd|car|cross|stop|peaks|drive|all` tests in the real city without a picture: density, overlaps, gaps to cars, crossing at lights, boarding, long frames, people ahead of a moving car.

## How it works
- A person is a list of up to 14 modules. The CPU culls people per view, sorts modules into (module, LOD) bins and draws each bin once. A compute pass blends two clips and an arm pose, turns the head, and leaves 28 joints for this and the last frame (motion vectors).
- Clothes are cut from patterns in the pose of a dressmaker's dummy, draped with a cloth solver, then lowered to the pose of hanging arms. Colour, pattern and cloth type come per instance. Lower layers draw back 18 to 30 mm (`tuck`), what is worn over a jacket moves out by its thickness. The scalp under hair or a hat is not drawn.
- People pick the next street by direction and by how lively it is, wait behind the curb for the walk signal, start late with a phone in hand and hurry when the hand flashes. On Queen Street 9 % cross where they like when there is a gap. New people appear beyond 135 m or out of view.

## Knobs
- `ctx.settings.peopleDensity` (0..1; 0.6 matches the counts). `LIVELY`, `COUNTS` and `KINDS` in `place.ts`: one number for everywhere, one per street section, curves per kind of neighbourhood. `ORIGINS`, colour tables and the weights in `makeLook()`; `airTemp()` for the season.
- `CAP`, `RING` in `index.ts`; `range` (LOD distances) and `shadowRange` in `gpu.ts`. Reaction to cars: `clear()` and `scare()` in `sim.ts` (margin, seconds ahead, leap above 2.9 m/s).

## Use from other modules
`spawn`, `despawn`, `crowd`, `near` as in `src/game/api.ts`. Missions also use `make(x, y, z, yaw, style, seed, wish, temp)`, `remove(p)` and the fields `gx gz gyaw stance arms wave seat fixed` of `sim.all`: keep them. Outfits follow from the seed: another order of the random numbers in `makeLook()` gives named characters other clothes. Events: `near-miss` with `other: 'person'` (passed within 1.3 m above 6 m/s), `dodge` (somebody had to leap). Sound: `shout`.

## Rebuild
In `tools/people`, with `.cache/venv/bin/python`: `build.py M hoodie`, then `lod.py` and `bake.py` on the file it wrote in `.cache/stage/people/mod` (it deletes the dense files unless `KEEP=1` is set), `dog.py`, `anim.py` (clips), `ship.py` (the pack). Drapes come from `sim.py`, which runs in Blender.

## Known gaps
- A passer-by about 1 m in front of the lens can cover the car, as in the title shot of M01: `gpu.ts` hides people only within 0.6 m.
- A moving car meets fewer people than `place.ts` asks for. Within 50 m on Bay Street it is 71 % while the car stands, 77 % at 63 km/h on a Sunday and 40 % at 63 km/h in the morning peak.
- `check.mjs drive`, and so `all`, ends with exit code 1: on Bay Street at 100 km/h the crowd reaches 85 % of its target within 50 m ahead of the car and 77 % from 50 to 100 m.
- People have no body in the collision world. Their cost on GPU and CPU has not been measured.
