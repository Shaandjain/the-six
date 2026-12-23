# Architecture

How the pieces fit together, and the conventions every piece relies on. Each module has its own page in [modules](modules) with its files, lab pages, knobs, measured cost and known gaps. When a convention below changes, change this page in the same commit.

## From open data to the screen

```
open data (City of Toronto, OpenStreetMap)          scripts (car, trees, people, street furniture)
        │  tools/city/*.py                                  │  tools/<module>/
        ▼                                                   ▼
public/city/*.pack, tiles/, lod/                    public/car, veg, people, props, vehicles, tex
        │                                                   │
        └───────────── src/city (streams tiles) ────────────┤
                                                            ▼
          src/game + physics + traffic + people ──► src/render (WebGPU) ──► canvas, SDR or HDR
```

`public/` holds the finished result, so playing or changing the game needs only Node. The Python side is needed to make the city, the car, the people or the textures again. It works on about 570 MB of open data that are not in this repository; [world data](modules/world-data.md) lists them, and [roads](modules/roads.md) and [buildings](modules/buildings.md) describe the steps. Paths under `.cache/` in these pages are its working files.

## World conventions

- Right-handed, metres, +Y up. +X is grid east (along Queen), −Z is grid north (up Yonge), +Z points to the lake. The world is rotated by 16.45°, so most walls and streets are parallel to an axis. The origin is Bay and Queen. y is elevation above sea level minus 75 m: the lake is at about 0, Bloor at about 37.
- Yaw 0 looks along −Z, positive yaw turns left (`quat.fromYaw`). Matrices are column-major `Float32Array(16)`. Latitude and longitude to world and back: `tools/city/proj.py`.
- Radiance 1.0 is 100 cd/m², illuminance 1.0 is 100 lux (direct sun is about 1000). Light intensity is given in candela, the light buffer stores candela / 100.
- Reference luminances in these units: clear blue sky 30 to 80, sunlit asphalt about 40, sunlit white paint 250, overcast sky 50 to 100, home window at night 0.08 to 0.2 averaged over the opening, lit office floor 0.4 to 1.2 (its ceiling lamps 20 to 50), shop window 0.6 to 1.8, street-light pool on asphalt 0.02 to 0.06, headlamp hotspot on asphalt 0.5 to 2, signs and LED boards at most 3 at night (the city's by-law allows 300 cd/m²; the screens at Yonge and Dundas may go to about 8) and 10 to 50 by day.
- Shader colours are linear Rec. 709. Diffuse albedo as measured in reality: old bleached asphalt 0.13 to 0.20, resurfaced 0.08 to 0.10, fresh patches 0.05 to 0.07, concrete 0.25 to 0.4, red brick 0.15 to 0.25, white paint 0.75, snow 0.8. Nothing diffuse is above 0.85.
- Depth is reversed-Z with an infinite far plane: `linearDepth(d) = near / d`, the sky has depth 0. Shadow maps and the height clipmap use ordinary 0 to 1 depth.

## The frame

`src/render/renderer.ts` owns the frame. Its stages run in this order: upload, cull, heightfield, shadow, gbuffer, hzb, sky, gi, reflection, clusters, lighting, transparent, taa, post, tonemap, overlay.

### Passes
`r.install({ name, stage, order?, update?(r, dt), record?(enc, r, prof), resize?(r), dispose?() })`. A pass with an existing name replaces the old one; that is how the sky, GI, reflection and post modules take over the simple built-in versions. `update` runs before the frame uniforms are uploaded, so that is where `r.frame` fields and the photometry in `r.env` are written. `r.fullscreen(code, layout, formats, defines)` and `r.compute(code, layouts, defines, entry)` build pipelines asynchronously (check `.pipe` before use). `r.track(promise)` registers anything that loads, so that a screenshot waits for it.

### Shaders
WGSL goes through a small preprocessor (`src/gpu/shader.ts`): `#include <common/brdf>` reads from `src/shaders/`, `#include </src/gi/trace.wgsl>` from anywhere, `#use frame, skyPano, sampClamp` declares named global resources in bind group 0 (list in `src/gpu/globals.ts`), and `#if / #elif / #else / #endif / #define` work as usual. A pass that writes a global resource must not `#use` it.

### Surfaces and decals
Anything drawn is a surface: a WGSL file with `struct VIn`, `surfaceVertex`, `surfaceFragment` (optionally `surfaceAlpha`, `surfaceHf`), registered with `r.surfaces.register({ name, code, vertex: 'world' | 'mesh', instanced, passes })`. The engine generates the variants for `gbuffer`, `decal`, `shadow`, `hf`, `cube` and `forward` from it. The fragment function returns material data, lighting is deferred. See `src/shaders/surface_io.wgsl` and the examples in `src/surfaces/`.

The `decal` pass blends into the ground's G-buffer: albedo by `alpha`, roughness and metalness by `alpha * (1 - aux)`. With `aux = 1` the ground keeps its own gloss and water film, as road paint does; with 0 it is replaced, as steel does.

### Geometry
`r.statics.add({...})` takes world-space meshes in the 32-byte `world` vertex: position f32x3, octahedral normal snorm16x2, uv f32x2 in metres, material u32, extra u32. `r.instances` draws repeated meshes in the 32-byte `mesh` vertex: position, normal, tangent, uv half2, colour rgba8 with baked occlusion in alpha, material u32. Instancing is GPU-driven: `addMesh`, `defineType({ name, parts: [{ surface, lods: [{ mesh, maxDist }], shadowDist }] })`, `addBlock(type, count, dynamic)`, `set`, `commit`. Dynamic blocks (cars, people) are uploaded every frame and get motion vectors. A module with geometry of its own registers a surface with `custom(rp, kind, view)` and issues indirect draws inside the shared passes, as the vegetation does.

### G-buffer
Albedo + AO, octahedral normal, roughness / metalness / model / aux, emissive, velocity. Shading models: standard, foliage (aux = translucency), car paint (aux = flakes), glass (aux = extra reflectance, albedo = lit interior), cloth, wet road (aux = water film), skin.

`targets.hdr.a` is how much of the opaque scene is still visible through everything transparent. Forward surfaces multiply it by 1 − alpha, and the temporal pass uses it to keep rain, smoke and glass on the current frame. `targets.resolved` swaps between two textures every frame, so look it up while recording. A change of internal resolution (`r.resize(outW, outH, scale)`) keeps the history, a change of output size counts as a camera cut.

### Indirect light
`targets.giDiffuse` holds irradiance / π in rgb and AO in alpha. `targets.giSpecular` holds incoming specular radiance averaged over the lobe, and in alpha the share of the AO that the lighting pass still has to apply to it. Both have full internal resolution. Any shader can call `probeIrradiance(p, n)`, `skyRadiance(dir, lod)`, `sunHeightVisibility(p)`, `sunShadow(...)` and `clusteredLights(...)`. Reflections for forward surfaces come from `envReflect(worldPos, direction, roughness)` in `src/reflections/env.wgsl`; the cube behind it is drawn around the player's car. Fog on anything transparent comes from `applyFog` in `src/shaders/sky/apply_fog.wgsl`.

### Lights and hours
`r.lights.groups.add(LightDesc[])` is for static groups (one array per tile), `r.lights.dynamic` for moving ones. `street: true` follows `env.streetLights`. Local lights have no shadow maps, so radii are tight and spots are pointed. `r.env` holds hour, day of year, weather, wind, street lights and `lit`, the share of lit rooms, shops and signs by use. Who is awake at which hour is decided in one table, `src/render/hours.ts`; shaders read it with `litShare(USE_CONDO)` and `litOne(USE_SIGN, random)` from `common/hours`. Only the sky module writes `sunE`, `moonE` and `skyAvg`.

## City data

`tools/city/*.py` writes `public/city/` as T6PK containers (`tools/pack.py`, `src/core/pack.ts`), compressed with gzip. Tile (ix, iz) covers x in [256·ix, 256·ix + 256), z likewise.

| File | Content |
|---|---|
| `index.json` | which tiles exist |
| `global.pack` | terrain grid, road graph, lane graph, signals, walking network, streetcar lines and stops, places, neighbourhoods, map linework, all names |
| `buildings.pack` | one record per building: base, height, axes, class, levels, era, material hint, front, street and number |
| `far.pack` | skyline, land and lake to the horizon |
| `tiles/{ix}_{iz}.pack` | full detail, on screen up to 450 m |
| `lod/{ix}_{iz}.pack` | simpler buildings and ground, water, trees, tall street furniture and wires, on screen up to 1.5 km |
| `landmarks/*.pack` | landmarks modelled by hand, with the ids of the buildings they replace |

[modules/world-format.md](modules/world-format.md) is the exact specification of every file and array. `src/city/data.ts` is the only reader and exposes the types of `src/game/api.ts`. The bus event `city` says that the graph is loaded, `tile` that a tile came or went. `?city=test` runs the game in a small synthetic city that `tools/city/fake_city.py` writes to `public/city_test/`.

### Stage tiles
Between the steps of the compiler a tile is an `.npz` with these arrays (absent when empty):

| Name | Type | Content |
|---|---|---|
| `gv`, `gi` | u32 [N·8], u32 | ground: roads, gutters, curbs, sidewalks, lawns, lots, paths. `world` vertices, surface `ground`. mat = index into `data/materials.json`; extra = distance to the curb in cm, road class, wheel-path coordinate, flags (one byte each) |
| `mv`, `mi` | same | road markings, manholes, streetcar rails and the edges of their track slab: surface `marking`, decal pass |
| `dv`, `di` | same | bridge decks, the Gardiner (deck, girders, bents, parapets), retaining walls, rail corridor |
| `bv`, `bi` | same | walls and roofs, surface `facade`. mat = building index; extra = wall flags; u = metres along the wall from its left end seen from outside, v = metres above the base |
| `cv`, `ci`, `hv`, `hi` | same | simpler buildings for the distance, and the coarsest mesh of those over 25 m for the skyline |
| `pt`, `pp`, `pv` | u16 [n], f32 [n·4], u32 [n] | street furniture: type, x y z yaw, variant seed |
| `tt`, `tp` | u8 [n], f32 [n·5] | trees, shrubs and flower beds: species, x y z, height, crown radius |
| `sb`, `sp`, `sn`, `sw` | u32 [n], f32 [n·8], u32 [n], u16 [n] | storefronts: building, lower left corner, wall direction, width, height, kind; name; wall id |
| `ab`, `ak`, `ap` | u32, u8, f32 [n·8] | anchors for 3D pieces: gable, bay, porch, chimney, dormer, door, cornice, balcony stack |
| `wv`, `wi` | world | lake, harbour slips, Don, fountains: surface `water` |

Bits of the wall word: 0 to 11 wall length in decimetres, 12 to 15 wall kind (plain, street front, visible flank, party wall, roof, parapet, roof plant, soffit), 16 to 19 storefront class (on roofs the covering), 20 to 31 id of the wall inside the building. The names of all classes and flags are in `data/building_classes.json`.

## Game loop

`src/main.ts` decides which modules exist, in which order they start and when they run. It creates `Ctx` (`src/game/api.ts`, the contract between game modules) and then, per animation frame: input, N fixed steps at 120 Hz (`fixed(h)`), `update(dt, real)` in the order of registration (physics, player, traffic, people, missions, camera, effects, city streaming, audio), `r.render(dt)`, and `late()` for the HUD.

Render modules export `install<Name>(r, ctx?)`, game modules export `create<Name>(ctx)`; both may be async. A module that is missing or fails to start leaves a stand-in in place, only the city and the player are essential. Game modules talk to each other through `ctx`; only tables and small helpers (car data, vehicle models, signal timing, settings) are imported directly. The api of a render module is on `ctx.r.modules.<name>`. `?without=traffic,people` leaves modules out, which is the quickest way to isolate a fault.

| Folder | Job | Page |
|---|---|---|
| `src/gi` | height clipmap, sun-height map, world probes, screen probes, occlusion | [gi](modules/gi.md) |
| `src/reflections` | screen and world-space rays, lamp streaks on wet ground, environment cube | [reflections](modules/reflections.md) |
| `src/sky` | atmosphere, clouds, sun, moon, stars, fog | [sky](modules/sky.md) |
| `src/post` | temporal upscaling, exposure, motion blur, glow, depth of field, SDR and HDR output | [post](modules/post.md) |
| `src/materials` | textures, ground and marking surfaces, wet, snow and puddles | [materials](modules/materials.md) |
| `src/city` | tile streaming, ground queries, routes, signals | [world-runtime](modules/world-runtime.md) |
| `src/city/facades`, `kit` | walls, windows, interiors, shop fronts, signs; porches, cornices, awnings | [facades](modules/facades.md), [kit](modules/kit.md) |
| `src/landmarks` | CN Tower, stadium, both city halls, Union Station and others | [landmarks](modules/landmarks.md) |
| `src/props`, `src/vegetation` | street furniture, lamps, wires; trees, shrubs, grass, leaves | [props](modules/props.md), [vegetation](modules/vegetation.md) |
| `src/physics`, `src/camera` | tyres, suspension, drivetrain, driving aids, cameras | [vehicle](modules/vehicle.md) |
| `src/car` | the player's car: paint, glass, lamps, gauges | [car](modules/car.md) |
| `src/traffic` | cars, streetcars, buses, cyclists, parked cars | [traffic](modules/traffic.md), [vehicles](modules/vehicles.md) |
| `src/people` | pedestrians | [people](modules/people.md) |
| `src/game` | missions, races, skills, progress, settings, weather, clock | [game-core](modules/game-core.md), [missions](modules/missions.md) |
| `src/audio`, `src/ui`, `src/fx` | sound; title, HUD, map, menus, photo mode; rain, smoke, sparks | [audio](modules/audio.md), [ui](modules/ui.md), [fx](modules/fx.md) |

## Budgets

For an M3 Pro with 14 GPU cores at quality `high`, about 1360 × 880 inside and 2268 × 1473 on screen, per frame: culling and shadows 2.0 ms, G-buffer 3.0, height clipmap 0.6, GI 3.5, reflections 2.0, sky and fog 0.8, lighting 1.2, transparent and effects 0.8, temporal pass 1.2, post 1.0. Together about 16 ms. Main thread under 6 ms, GPU memory under 3.5 GB, no hitch over 30 ms at 200 km/h.

## Looking at one part

`npm run dev` serves the sources at http://localhost:5199. Every module except the effects has a page in `lab/` that shows it alone, for example `lab/city.html?at=city-hall&hour=17&weather=rain`. The shared address parameters are documented at the top of `src/lab/harness.ts`. The pages `buildings`, `roads` and `landmarks` show stages of the city compiler, so they need its data first (`tools/city/buildings_lab.py`, `tools/city/ground_lab.py`, `tools/landmarks/context.py`).

| Command | Use |
|---|---|
| `npm run check` | types |
| `npm test` | missions, traffic and driving physics in Node, without a browser |
| `node tools/shot.mjs "lab/gi.html?hour=17" out.png` | a screenshot from headless Chrome; prints console errors and exits with 1 when there are any. `--perf` prints the frame time |
| `node tools/play.mjs "at=-23,358,0" "bot=-23,60;182,51" --seconds 24` | a bot drives the real game; prints frame times, hitches, collisions and falls |
| `node tools/photo.mjs docs/images/shots.json --only <name>` | takes the pictures of the README again |
| `node tools/views/compare.mjs` | our render beside real photos of Toronto from the same spot, lens, date and hour. The photos are not in the repository, see [views](modules/views.md) |

Tools that open a page need `npm run dev` in another terminal and an installed Google Chrome; `tools/photo.mjs` needs `npm start` instead. Tools that need the GPU or a lot of memory take turns (`tools/queue.mjs`), so several can be started at once.
