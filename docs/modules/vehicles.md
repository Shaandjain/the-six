# Vehicles

The models of everything that drives and parks in the streets: 18 cars, trucks, buses, streetcars and bicycles with their paint, glass, lamps and light. Shapes are written in code (`tools/vehicles`), baked into `public/vehicles/*.pack` and drawn by `installVehicleModels(r)` in `src/traffic/models.ts`. The [traffic](traffic.md) simulation decides where they go.

## Interface
- `create(kind, seed, { color, sign })` returns a visual with `set(poses, state)`, `visible(on)` and `remove()`. `parked(key, kinds, xf, seeds)` places parked cars, where `kinds` index `PARKED_KINDS`. `VEHICLE_SPECS`, `moduleSpans(spec)` and `pickModel(kind, seed)` also work without a renderer.
- The origin of every module is on the road under the middle of its span, -z forward. There is one pose per module, front to back. On the streetcar modules 0, 2 and 4 sit on the bogies (`spec.bogies`), 1 and 3 hang between them. The bellows bend by themselves.
- `set` has to be called every frame, once per vehicle, for everything that moves. `wheelSpin` is an angle that is never reset; the difference to the frame before gives the wheels their motion blur. A cyclist whose wheels stand still puts the right foot on the road.
- `pitch` and `roll` lean the body on its springs while the wheels stay down. Blinking, daytime lamps, plate light, saloon light, wipers (from `frame.weather`), beacons and the pools of light are done here.
- At most 120 dynamic lights (`NLIGHT`) go to the nearest vehicles first: head lamps within 110 m, tail, brake and reverse lamps and lit saloons within 70 m, indicators within 45 m. Rear lamps are wide spots that look backwards, so no car lights itself red. `r.boxes`, the moving occluders for indirect light and reflections, get the vehicles within 85 m and the nearest 48 parked cars within 60 m.
- Paint follows Canadian registrations. The seed decides paint, plate, dirt, salt, clothes, fleet number and rims, so the same seed gives the same car. Working vehicles never look freshly washed (`GRIME`).

## Models
| Model | Length m | Triangles LOD0, body + glass | LOD1 | LOD2 |
|---|---|---|---|---|
| sedan_compact, sedan_mid, hatch | 4.66, 4.89, 4.28 | 20.2k, 21.1k, 20.7k + 0.8k | 3.7k | 0.7k |
| suv_compact, suv_large, minivan | 4.61, 5.05, 5.17 | 23.5k, 24.4k, 24.3k + 0.9k to 1.4k | 4.0k to 4.3k | 0.7k |
| pickup, cargovan | 5.89, 5.98 | 23.6k, 24.0k + 1.0k, 0.6k | 4.9k, 4.1k | 0.7k |
| taxi (from sedan_mid), police (from suv_large) | 4.89, 5.05 | 21.1k, 24.2k + 0.8k, 1.2k, lettering 0.5k, 0.1k | 3.9k, 4.5k | 0.7k |
| boxtruck, garbage, ambulance | 7.45, 9.70, 6.60 | 14.0k, 18.3k, 22.9k + 0.4k | 2.1k, 3.5k, 4.0k | 0.8k to 1.1k |
| bus, bus_artic | 12.4, 18.6 | 28.5k, 37.7k + 1.0k, 1.2k | 2.8k, 4.0k | 0.8k, 1.3k |
| streetcar | 30.2 | 48.2k + 2.7k | 5.1k | 1.8k |
| cyclist, courier | 1.74, 1.82 | 10.5k, 11.3k | 2.7k, 2.9k | 0.7k, 0.8k |

Levels change at 30 and 105 m (heavy vehicles 1.45 times that, bikes 0.7 times), the last one ends at 650 m. When the field of view is below 50 degrees, finer levels are used further out (`zoom` in the cull pass of `src/render/renderer.ts`). Glass is a separate forward surface up to the end of LOD1, lettering a decal surface to 110 m. All packs together are 11.5 MB.

## How a vehicle is built
`cars.py` holds the shape data of ten cars: plan, belt, cross sections, glasshouse, lamp outlines and shut lines as short point lists in metres (`s` back from the front bumper, `y` up). `carbody.py` turns them into one smooth solid, `carbuild.py` cuts panels, lamps, grilles and glass out of it and adds wheels, cabin and trim (`parts.py`), `livery.py` adds taxi and police equipment. `coach.py` does the same for flat-sided vehicles; `streetcar.py`, `bus.py`, `trucks.py` and `bikes.py` have their own scripts. Dimensions, seats and shares in traffic are in `data/vehicles.json`.

Every vertex carries one word: material, lamp channel, wheel or door number, animation, variant, weight. The tables `MATS`, `LAMPS` and `ANIMS` in `core.py` are repeated in `src/traffic/veh_common.wgsl` and at the top of the runtime part of `models.ts`, so all three change together.

Triangles alone make paint look wavy. Each smooth body therefore has a map of its true normals (512 x 320, `nmap` in the pack; taxi, police and ambulance use the map of the car they are made from). Vertices with bit 23 set lie on that body and carry its rotation instead of a tangent. The median error at LOD0 is 0.01 to 0.04 degrees, against 0.2 to 0.6 for the mesh. Where the map and the mesh disagree by more than about 35 degrees (folds, window edges) the mesh normal stays.

Three traps: a `fwidth` whose value is only used after a data-dependent early `return` is moved behind that branch by the compiler and draws a line along the rim of every triangle, so multiply by a mask instead. In `lathe` profiles the outside is on the right. Rays of a panel chart must start inside the body and must not graze it.

Streetcar measurements come from photographs, fitted in perspective along roof, belt and skirt lines: joints 7.95, 13.25, 18.55 and 23.85 m from the front, bogie pivots 5.35, 15.95 and 26.50 m, bands at 0.20, 0.865, 1.215, 2.81 and 3.20 m above the rail.

## Commands and lab page
```
.cache/venv/bin/python tools/vehicles/build.py sedan_mid bus        # some models, 6 to 20 s each; longer after a change of shape, because its ray charts are made anew. --draft: rough ambient occlusion
node tools/slot.mjs heavy -- .cache/venv/bin/python tools/vehicles/build.py all --jobs 2
.cache/venv/bin/python tools/vehicles/preview.py out.png taxi:side,q1,rear     # picture without a GPU
.cache/venv/bin/python tools/vehicles/atlas.py                      # lettering, font from tools/landmarks/fonts.py
```
`lab/vehicles.html?view=one&model=streetcar&shot=q1&with=sky,gi,reflections,post`. Views: `one`, `lineup`, `street`, `load` (90 moving, 600 parked). All parameters are listed at the top of `src/lab/vehicles.ts`.

## Known gaps
- The GPU cost is only known roughly. Two runs of the game along Bay Street at 15:00, without and with traffic, took 18.2 and 19.9 ms on the GPU and 3.9 and 5.6 ms on the main thread, simulation included, on a busy machine. `view=load` with `--perf` and `frames=300` would show the full case. If traffic costs too much, shorten the distances in `models.ts` first (30 and 105 m), then lower `NLIGHT`.
- In sunlight there is a pale disc about 0.8 m wide on the white nose of the streetcar and a jagged white shape low in its windscreen, and a hard brown triangle on the bumper of `sedan_mid` under the fog lamp. The cause is not known, reflections are likely (`dbg=normal`, and the page without `reflections`).
- Head lamps cast no shadows, so their light passes through other vehicles and people. LOD1 lamps look like white spikes when a long lens shows them large. Whether the change of level shows from a moving car has not been checked.
- Nothing dents or breaks. Riders pedal and put a foot down, they never look around or signal by hand. Box truck and garbage truck follow published dimensions only, because no free photo was found.
