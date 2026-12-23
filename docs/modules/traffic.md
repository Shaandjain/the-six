# Traffic

This part of the game moves everything that drives by itself, cars, streetcars, buses, cyclists and parked cars, and decides how they treat the player. The entry point is `createTraffic` in `src/traffic/index.ts`. Models, paint and lamps are described in [vehicles](vehicles.md).

## How it works
- Every vehicle follows its lanes as one long line, thinks 15 times a second and moves every frame. A thought ends in two numbers: the metre it may roll up to (`auth`: red light, sign, somebody with priority, no room behind the junction, a stop) and an acceleration that respects it (intelligent driver model for whoever is ahead).
- There are up to 90 moving vehicles, plus bikes and streetcars. Streets the player sees or will see soon are filled first. Nobody appears or vanishes in sight within 120 m, nor in front of the camera closer than 380 m. A car that has stood for over 45 s without a light or a stop to blame is taken away, but only out of sight and more than 60 m from the player.
- After a cut (start, teleport, mission) the streets are filled at once and driven for 30 s before the picture comes back, so queues already stand at the lights.
- The player is a driver on the lane graph too: others reckon with him at junctions, brake, flash and honk, move apart when he comes up fast between two of them, and drive around him when he parks in the lane. After a hit a car slides, puts its hazards on and drives on if it still points down the road, else it stays as a wreck. A parked car that is hit becomes a vehicle of its own. A rewind takes all of that back.

| File in `src/traffic` | Job |
|---|---|
| `module.ts` | builds everything on the `city` event, frame order, cuts, rewind, `ctx.traffic` |
| `net.ts` | lane graph in flat arrays, places where two ways through a junction touch, dead ends |
| `sim.ts`, `veh.ts` | the step, car following, who is in the way; one vehicle and its track |
| `junction.ts` | lights, signs, priority, gaps, zipping, room behind the junction |
| `beside.ts` | place in the lane, lane changes, passing obstacles, indicators |
| `crowd.ts`, `streets.ts`, `sight.ts` | how many, which, where they come and go; traits of single streets; what buildings hide |
| `transit.ts`, `habits.ts`, `errands.ts` | streetcars and buses; taxis and vans that stop badly; vehicles ordered by missions |
| `parked.ts`, `walkers.ts` | cars at the kerb and in lots; people as obstacles |
| `react.ts`, `body.ts` | the player: threading, near misses, honking, hits; pictures and solid boxes |
| `audit.ts` | counts overlaps, red lights, stuck and off-lane vehicles for the lab page and the tests |

`ctx.traffic` is the `TrafficApi` of `src/game/api.ts`: `spawn` orders a vehicle that follows the lanes to a goal, `near()` recycles its arrays after 16 calls. `adopt(agent)` is missing in that type: a mission that moves a vehicle itself hands it over, then traffic keeps clear of it, waits behind its open doors and reports near misses. It returns a function that lets go.

## View and test
```
lab/traffic.html?map=1                      plan from above, quick; click a vehicle to read its mind
lab/traffic.html?at=-12,415,0&map=2         picture with the plan in the corner; keys 1 to 4: time lapse to 64x
lab/traffic.html?look=streetcar&dist=9      camera beside the nearest one; all parameters are at the top of src/lab/traffic.ts
node tools/test/traffic/game.mjs            13 staged scenes, no GPU, in the small test city public/city_test
node tools/test/traffic/game.mjs streets --city city --tour 50 --hour 13 --minutes 25      a long drive; --catch stuck --nth 1 stops at the first stuck car and tells why
node tools/test/traffic/run.mjs --city city --minutes 30      the simulation without the rest of the game; ride.mjs rides along in the running game (GPU)
```

## Measured
Five drives of 25 minutes through the real city with the command above, about 90,000 frames each. Models and crash physics are stand-ins. Stuck means standing for over two minutes without a stop to blame. CPU is the processor time of traffic alone per frame. It includes the compiler and garbage collector threads of the test process, so a peak is an upper limit.

| Player's speed, hour | Vehicles | Mean speed | Stuck | Red lights run | Overlaps | Hard brakes | CPU mean | Frames over 2 ms | Peak |
|---|---|---|---|---|---|---|---|---|---|
| 50 km/h, 13:00 | 92 | 7.0 m/s | 0 | 0 | 5 (30 s) | 26 | 0.22 ms | 187 | 6.9 ms |
| 42 km/h, 8:00 | 94 | 6.9 m/s | 10 | 0 | 3 (3 s) | 15 | 0.22 ms | 173 | 7.9 ms |
| 58 km/h, 17:30 | 94 | 7.0 m/s | 0 | 0 | 2 (1 s) | 37 | 0.23 ms | 178 | 6.7 ms |
| 35 km/h, 12:00 | 95 | 7.1 m/s | 0 | 1 | 5 (25 s) | 27 | 0.22 ms | 169 | 10.1 ms |
| 65 km/h, 18:30 | 96 | 7.2 m/s | 0 | 0 | 4 (28 s) | 30 | 0.23 ms | 187 | 7.4 ms |

All 13 staged scenes pass with 61 checks (threading, head on, emergency stop, cutting in, red light, a struck car and rewind, a parked car, standing in the lane, a pedestrian, streetcar doors, an unloading van, ordered cars, cuts). In the running game on Bay Street at 15:00, with everything on, frame time was 16.7 ms at the median and 33.3 ms at the 99th percentile; traffic took 1.4 to 3.8 ms of the slow frames.

## Knobs
`settings.trafficDensity` (0.6 is normal). `crowd.ts`: `cap`, `PER_KM` by road class, `MAIN` and `MOTORWAY` by hour, `mood` by neighbourhood, `CARS` the mix, `NEAR` and `FAR`. `transit.ts`: `SPACE` between streetcars of a line. `habits.ts`: how often taxis and vans stop. `parked.ts`: `KINDS`, `SOLID`. `react.ts`: `GAP`, the room the player's car wants between two others. If traffic costs too much, lower `cap` first.

## Known gaps
1. Queues can lock: in one of the five drives ten cars on Queen Street West (x -1113 to -1225, z about -434) had stood for over two minutes when the drive ended. Whether such a queue clears by itself is not known.
2. At some junctions the signal head on the near side shows the light of the cross street, for example at Bay and Queen, so a queue seems to wait at a green light (see [props](props.md)).
3. At 70 junctions of the lane graph two opposite ways straight ahead come closer to each other than 1.9 m, too close for two cars to pass.
4. Cars overlap 2 to 5 times in 25 minutes and brake hard (over 5.5 m/s²) 15 to 37 times. A few lanes run less than half a car beside a wall, for example at (54, -161), (-1185, -606), (-1232, 102) and (-1336, 330).
5. Single frames cost up to 10 ms of processor time, 0.2 % of them more than 2 ms; the cause has not been looked into. A cut in the real city took up to 1.65 s on a busy machine.
6. The staged scenes run in the test city with stand-in crash physics. How struck cars behave in the real collision world has not been tested, and the GPU cost of the vehicles is only known roughly (see [vehicles](vehicles.md)).
