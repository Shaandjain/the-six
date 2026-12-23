# World runtime

This module loads `public/city` ([format](world-format.md)), keeps the surroundings of the car on the GPU and in the physics world, finds routes, runs the traffic signals, and answers "what is at this point?" for everybody else. The entry point is `createCity(ctx): Promise<City>` in `src/city/index.ts`: the `CityApi` of `src/game/api.ts` plus `data`, `stream`, `router` and `tune` for lab pages.

## Files
| File | Job |
|---|---|
| `src/city/data.ts` | reads `index.json`, `global.pack` and `buildings.pack` into the types of `api.ts` |
| `src/city/stream.ts` | decides which tiles are wanted, uploads under a time budget, switches levels of detail, adds colliders, unloads, `prefetch` |
| `src/city/tile.worker.ts` | three workers: fetch, unpack, sort triangles into culling cells, query grids, paint bitmap, collider chunks, far mesh |
| `src/city/layers.ts` | adapters to facades, kit, props and vegetation; each of these may be missing |
| `src/city/query.ts` | `Ground` (height, normal, tag, `covered`), `Roads` (nearest street and lane), `Hoods` |
| `src/city/route.ts`, `signals.ts` | A* over the lanes; colours of the signals, computed from `ctx.time` alone |
| `lab/city.html`, `src/lab/city*.ts` | lab page, overlays, endurance runs |

## How a place gets on screen
There are three rings around the car, around the point three seconds ahead of it, and around the camera when it has left the car: full tiles to 450 m, LOD tiles to 1.5 km, and one far mesh beyond (land, lake, every building as a box or by its outline). LOD tiles also carry tall props, trees and wires. A finer level replaces the coarser one in the same frame, so nothing is drawn twice and no hole opens.

Workers do everything that takes time. The main thread gets typed arrays and works through small steps (create buffers, copy 256 KB, place 128 props, furnish a building) until its budget is used up. One unload per frame always runs, so memory cannot creep up. Colliders are chunks of 32 m (ground, decks) and 64 m (walls of the simple buildings), added inside 220 m and removed beyond 300 m. `stream.ready` is true when everything within 150 m is on screen and solid. `prefetch(p)` loads a place before a jump and keeps it for 4 s.

`ground()` hashes the triangles of a tile into cells of 2 m (decks 4 m) and returns results from a ring of 64 objects, so read a result at once and do not keep it. Rails and paint come from a bitmap of 12.5 cm, one for the street and one for decks. Outside the loaded tiles the 8 m terrain grid answers. Pass `y` wherever decks exist: the answer is the highest surface at or below `y + 1.2`.

## Look at it
```
lab/city.html?at=city-hall                             any POI, or at=x,z[,yaw]; up=metres, tilt=degrees, or cam=x,y,z,tx,ty,tz; fly with WASD, Q, E, Shift, mouse
lab/city.html?at=bay-queen&show=lanes,signals          also walks, props, stops, pois, roads, tiles (map of the rings)
lab/city.html?at=kensington-market&route=casa-loma     draws the way and prints its length, turns and time
lab/city.html?at=gardiner-west&run=gardiner-west;gardiner&kmh=250     drives the camera, then read window.__run (frame times, hitches with step names, memory)
lab/city.html?at=city-hall&tour=40                     jumps through 40 POIs and compares memory
...&without=gi,kit,props                               leaves modules out
...&city=test                                          the small synthetic city of the tests, see world-format.md
```
`index.html?city=test` runs the game in the synthetic city.

## Tuning
`TUNE` in `stream.ts`, live as `ctx.city.tune`: `near` and `lod` ring radii; `keepNear` and `keepLod` hysteresis; `lead` seconds looked ahead; `solid` and `solidOff` collider radii; `ms` main-thread budget while driving, `darkMs` while the screen is black; `slice` words per upload step; `workers`, `inflight`. In `route.ts`: `TURN` and `CHANGE` (seconds that a turn and a lane change cost), `PACE`.

## Measured
M3 Pro under heavy load from other jobs (load average 35 to 90), with a pack of the real city that had no props and trees in it.

| What | Result |
|---|---|
| Global data | parsed in 0.27 s |
| Worker, per tile | full 24 ms (p95 103), LOD 10 ms (p95 66), far mesh 412 ms once, 46 MB |
| Main thread at 250 km/h, whole Gardiner, 6.9 km | p50 0.1, p95 1.3, p99 2.3, worst 10.6 ms; no unloaded tile within 150 m at any time |
| Single steps at 250 km/h, 506 loads | upload, buffers, commit under 0.2 ms (p99); kit p99 5.9 ms, shops 3.2 ms, unload 1.9 ms |
| Memory, 1110 tile loads at 500 km/h | heap 17.3 to 17.8 MB, buffers 101 to 128 MB, no trend; 40 POIs with all modules: 55.2 to 57.2 MB |
| All POIs in a row, 11,578 loads, without a GPU | 302 buffers left for 150 tiles and the far mesh, so none leaked; a place is complete after 0.36 s (p50), 1.3 s (p90) |
| Across town, 20.3 km at 250 km/h, 1155 loads, without a GPU | buffers 61 to 130 MB, no trend; never an unloaded tile within 150 m; `dispose()` leaves 0 bytes |
| Lake Shore, 5.7 km at 200 km/h, without a GPU | p50 0, p95 0.4, p99 1.1 ms; `ground()` within 0.2 m of the lane except where the pack lacks a deck |
| Queries, per call | `ground` 0.11 µs and 0 bytes, `covered` 0.02, `nearestLane` 0.9 to 1.4, `nearestRoad` 0.35 to 0.6, `hoodAt` 0.03, `signalState` 0.02 µs |
| Routes, 599 random pairs | all found; p50 0.8, p95 4, worst 13 ms; 1.33 times the straight line (p50) |

## Rules for other modules
- `ctx.city.data.buildings` has every array of `buildings.pack`. In the packs `mat` of a wall vertex is the building index; in the loaded mesh the index is in its low 18 bits ([facades](facades.md)).
- `bus.on('city')` says that graph and names are ready. `bus.on('tile', { key, live, tile })` comes when both files of a tile are in, and again when it has gone. `tile` carries parking stalls and every prop, and is valid only during the call.
- A module that needs time per tile returns `true` from its place function to be called again in the next step (`layers.ts`).
- Collider tags are per triangle. Paint and rails are finer than that: ask `city.ground(x, z, y).tag`.
- `route()` runs on the main thread, so ask for one route per frame at most. `nearestRoad` allocates about 110 bytes and `hoodAt` 58 bytes per call, which is fine for AI and HUD but not for physics loops.

## Known gaps
- Levels of detail change with a hard cut at 450 m and at 1.5 km. A cross-fade needs a dither input in the shared G-buffer shaders.
- A step that has begun runs to its end: a row of shops can take 7 ms, and one building of the [kit](kit.md) takes 5 to 7 ms.
- Beyond 1.5 km there are no trees, and houses are plain boxes.
- `tile.worker.ts` calls `prepareWalls` of the [facades](facades.md) without its third argument `faces`, so a house on a corner can get its front door on the side street.
