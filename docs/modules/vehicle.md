# Vehicle

This part of the game makes the player's car drive: body and tyres, driving aids, collisions, input and cameras. The car is a rigid body of its own with four tyres, stepped 960 times a second in double precision. Rapier only answers what is under a wheel and what the body has hit. A key press asks for cornering force, and the car works out the wheel angle. The model on screen is described in [car](car.md).

## Files
| File | Job |
|---|---|
| `src/physics/world.ts` | Rapier world: static meshes streamed by key and cut into 48 m pieces, props, tree trunks, traffic bodies, rays and sweeps |
| `src/physics/openings.ts`, `openings.json` | ways cut through walls and parapets that stand across a lane in the city data (York and Bay under the train shed, ramps of the Gardiner). Only the collision mesh is cut, the picture stays. The list belongs to one version of the city |
| `src/physics/shapes.ts` | outline at bumper height and material of every long or wide piece of street furniture; anything else is a round post |
| `src/physics/car.ts` | the machine: suspension, tyres, engine, clutch, gearbox, differential, brakes, air |
| `src/physics/driver.ts` | from hands to machine: steering law, drift governor, choice of gear, launch, traction, stability, wing flap |
| `src/physics/player.ts` | `ctx.player`: joins the above, publishes smooth poses and events; rewind, reset, damage, rumble, auto brake |
| `src/physics/spec.ts`, `surfaces.ts` | the car in numbers; grip, drag and roughness per surface and weather |
| `src/game/input.ts` | keys and gamepad to smooth values, remapping, prompt labels, rumble mixing |
| `src/camera/index.ts`, `film.ts`, `spring.ts` | chase, far chase, hood, cockpit, bumper, photo and scripted cameras; film takes; springs solved exactly |
| `src/lab/drive.ts`, `physics.ts`, `keypilot.ts` | lab pages; a stand-in for a person with keys only (0.1 s reaction) |

## Lab pages and tools
```
lab/drive.html?pad=1&town=0       proving ground 3 km east. Without town=0 also a grey massing model of downtown (public/lab/downtown.pack)
  &script=launch|slalom|curb|drift|flick|brake|wall|props|traffic|jump|town     lets a script press the keys; town drives in the massing model; &kmh= for slalom and town
  &view=chase|chaseFar|hood|cockpit|bumper|cinematic   &take=kerb|end|track|wheel|lead|drone   &eye=x,y,z&fov=40 beside the car
  &film=start,step,count contact sheet   &tel=0 no read-out   &tc= &stability= &assist= &gearbox=manual &damage=0 as in Settings
node --test tools/test/physics.mjs              28 tests that print the numbers below (1 to 3 minutes); in a browser lab/physics.html, some of them ?only=kerb
node tools/test/vehicle/plot.mjs [straight corner limits camera]     draws the curves behind those numbers
node tools/test/vehicle/streets.mjs "-20,130;-1500,260" --kmh 60     autopilot on the real streets, no GPU: jolts, surfaces and crashes with their places
node tools/test/vehicle/lanes.mjs --list 10     every car lane of the city: holes, steps, walls, furniture and trees in the way, main streets first (about a minute)
node tools/test/vehicle/openings.mjs            finds the ways for openings.json; run it after every new city
node tools/test/vehicle/shapes.mjs              models in public/props against their outline in shapes.ts; run it after adding a prop
node tools/test/vehicle/real.mjs king "at=-12,415,0" "road -12,60 182,51 @55 !3"     the real game driven by key presses: pictures, frame times, events
                                                or "3 w; 0.7 w+d !"; "> x,z,yaw,90; 1 w !" starts at 90 km/h; "road ^x,z,y ..." on the nearest lane, on a deck if y says so
```

## Measured
Printed by `tools/test/physics.mjs`, which runs the code of the game in Node.

| | |
|---|---|
| Launch control 0-100, 0-200, 400 m | 3.25 s, 10.55 s, 11.21 s at 206 km/h; throttle key alone 3.52 s and 10.82 s; top speed 298 km/h |
| Braking 100-0, 200-0 | 31.4 m, 104.7 m; from 100 km/h 33.8 m without ABS, 41 m in the wet, 58 m on snow |
| Lateral grip at 60, 100, 200, 250 km/h | 1.26, 1.32, 1.55, 1.65 g; wet 0.93, snow 0.64 at 60 |
| Steering key to 90 % of the cornering force | 0.34 s at 60, 0.42 s at 200; stick 0.26 to 0.33 s; settled 0.27 to 0.42 s after release |
| Keys only | lane change within 0.29 m at 60, 130 and 220 km/h; town corners of 12 m radius within 0.56 m at 42 km/h |
| Power slide | holds 30 degrees at 70 km/h, straight 0.8 s after letting go |
| 15 cm kerb at 30, 60, 120 km/h | 2.6 to 2.7 g peak, loses at most 1.3 km/h |
| Jump of 0.5 to 1.1 s | lands with at most 0.2 degrees of lean, hops for at most 0.21 s |
| Wall at 15 degrees | keeps 95 % of the speed at 80 and at 140 km/h; the joints of a row of barriers or guardrails cost at most 0.1 km/h |
| Curbs of a cycle track, 3 m gaps between them | brushing along keeps 86 to 99 % of the speed, 53 % at 100 km/h and 12 degrees; square into the end of one at 100 costs 28 km/h and shoves it aside |
| Street tree at 100 km/h | clipped with 39 cm of the corner: keeps 82 %; hit with one headlight: stops, turned by 40 degrees |
| Turning round with keys only | 14 m of street with the foot down, 10 m with a light foot, 7.7 m with half a second of handbrake at 40 km/h |
| Standstill, frame rate | 0.01 mm in 60 s, also on an 8 % hill; 30 and 60 fps end 4 mm apart after 10 s of hard driving |
| 20 minutes of random keys | 959 crashes, 25 resets, 31 rewinds, no invalid number, never out of the yard |
| Cost per step of 1/120 s, car and world | on the test track 0.05 ms in Node, 0.19 ms in Chrome; on real streets 0.3 to 0.7 ms with other programs running. Of 6000 props at most 21 have a collider |
| Cost per picture | camera 0.002 to 0.006 ms, publishing the car 0.002 ms |

## Knobs
- Feel: `FEEL` in `driver.ts` (planned grip, yaw gain, slip per traction level, drift angle) and `steerOmega` in `input.ts` (how fast a key turns into cornering, by speed). The car itself is in `spec.ts`, grip in `surfaces.ts`.
- Cameras: `RIGS`, `LENS`, `EYES` in `src/camera/index.ts` (change `EYES` when the car model moves the driver's head or the nose), film lenses and places in `film.ts`.
- Crashes: what gives way in `World.addProp`, losses at poles and props in `World.smash`, friction of the shell in `Player.init`, weight of traffic in `World.wake`.

## Use from other modules
- `player.pos` is the ground point under the middle of the wheelbase; car space is +X right, -Z forward, as in [Architecture, World conventions](../ARCHITECTURE.md#world-conventions). `player.steerFor(curvature)` gives the stick value for an arc. `player.rewinding` is above 0 during a rewind. `odometer` is in metres, `accel` in world space without gravity.
- `player.damage = 0` repairs everything, bent steering included; rewinding a crash undoes both. The horn falls silent when a menu opens.
- `ctx.physics.propPose(id)` is where a knocked-over prop lies, null while it stands. `VehicleBody.pos` is the centre of the box. `sweepBall` keeps the camera out of walls. `camera.photo` holds position, angles and lens; `input.takeDrag`, `stroll`, `capture`, `bind`, `resetBindings` and `idle` serve the screens.
- Rails and paint need no triangles: the wheels ask `city.ground().tag`. A wheel sends one `surface` event `to: 'rail'` per crossing; its `tag` is `rail` only with the whole tread on steel.
- `breakSpeed` 0 means no collider. Below 0 means fixed in the real street. Here a mast still gives way above 50 km/h, and anything lower than 4 m and lighter than two tonnes above 30 km/h, unless it stands in a row of barriers, guardrails or hoardings. Both cost up to 30 % of the speed, a clip with the corner much less. Trunks never give way, but where only the outer 45 cm of the car would meet a trunk or a standing mast, it glances off. Light things also give way when the car leans on them for 0.3 s.
- `addTrees(tileKey, tp)` and `removeTrees(tileKey)` take the tree array of a tile (x y z height crown-radius) and make the trunks near the car solid; `src/city/layers.ts` calls them. The `tag` of a `collision` with a prop is what it is made of: wood, concrete or metal.

## Known gaps
1. Gardiner, westbound exit ramp: the left lane drops 2.6 m at (603, 947) and then runs into the deck of the right lane, 7 g and a spin at 114 km/h. The outer eastbound lane drops 2.9 m at (790, 986) and runs under the deck beside it. At x 425 to 433 and 1455 to 1484 parapets and railings stand across the lanes. The car drives through them. Bloor Street East throws the car at x 766 to 809, z about -2016.
2. The feel rests on measured manoeuvres and a program that can only press keys. The rumble follows the table in [Game feel](../research/game-feel.md), 14.2, and has not been tried with a gamepad in hand.
3. What one sees and what one can hit differ on the ramps: parapets stand across lanes although one drives through them, and masts of the street below reach through at (660, 950) and (816, 989).
4. Work-zone furniture stands in 46 street lanes, and house walls reach into narrow laneways, for example at (-1702, -8), (-1945, -1736), (1073, -649) and (1101, -680).
5. A tree cannot be felled: a square hit is a dead stop at any speed. Sign bridges over the highway have no collider.
6. A streetcar never gives way, a struck car shows no damage, and people have no body in the collision world. The expansion joints of the Gardiner deck cannot be felt, because the city data does not say where they are.
