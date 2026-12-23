# The player's car

`createCar(ctx)` in `src/car/index.ts` loads the model of the player's car, places body, wheels, wing flap, steering wheel and pointers from `ctx.player` every frame, draws paint, glass, lamps and gauges, and lights the road. How it drives is in [vehicle](vehicle.md).

It loads `public/car/gt3rs.pack` with its sidecar `gt3rs.json`; `createCar(ctx, ['name'])` takes another model from the same folder.

## Model file

Car space is in metres: origin on the ground under the middle of the wheelbase, +x right, +y up, -z forward. `export_pack(file, groups, meta)` in `tools/car/common.py` writes the pack; `main` in `tools/car/model.py` is an example.

Groups are named `{part}.{material}.{lod}`, where the material is a slot name of `MATS` in `common.py`. There are levels 0, 1 and 2; a part without level 1 or 2 is drawn with its last one. Back faces are not drawn, so a sheet seen from both sides needs two. The budget with four wheels is 350k, 60k and 12k triangles; this model has 294k, 69k and 16k.

| Part | Origin | Contents |
|---|---|---|
| `body` | car | everything that never moves against the shell: skin, glass, lamps, splitter, diffuser, wing without flap, mirrors, wheel housings |
| `interior` | car | cabin, levels 0 and 1, drawn while the camera is nearer than `lod[1]` |
| `wheel_f`, `wheel_r` | wheel centre | right-hand wheel, axle along x, outer face towards +x: rim, tyre, centre lock, disc and bell (they turn). The left wheel is this one turned by 180 degrees about y, so lettering stays readable |
| `hub_f`, `hub_r` | wheel centre | right-hand caliper and whatever else does not turn. The left one is its mirror image, unless `hub_f_left` and `hub_r_left` exist |
| `flap` | hinge | the wing flap in the flat (DRS) position |
| `steering` | centre of the rim | steering wheel and paddles standing straight, face towards +z, twelve o'clock towards +y, level 0 only |
| `needle_rev`, `needle_stopwatch` | its axis | pointers as they lie at zero, axes parallel to the car's |

The vertex colour is white, and its alpha is the baked ambient occlusion of the assembled car (0 dark, 1 open), with light entering through the windows. Rules for some slots:

- Paint, lacquer, plastic, dirt, water, grille and seat cloth take their detail from the position in the car, so uv does not matter. `carbon` and `interior_carbon` use uv if they have any (metres, u along the threads), otherwise the position; the weave is a 2x2 twill with 2 mm tows.
- `rubber` is the tread, `rubber_wall` the side wall. The surface raises rings, name and size of the tyre on the outer wall, so the model stays smooth there, from 21 to 63 mm below the tyre's outside.
- `disc`: the surface draws the 7 mm holes, unless the sidecar says `"drilled": true`. `mesh_black`: a plain sheet, on which the surface draws an 8.5 mm honeycomb with depth.
- `lamp_turn` ahead of the front axle: |x| < 0.84 is the light slot in the bumper (white position light, amber when indicating), further out is the amber side marker. `lamp_drl`: the four daylight elements only.
- `interior_belt` is the yellow accent (mark on the wheel, pointer), `interior_screen` black glass. Number plates and all live displays are drawn on flat faces listed in the sidecar; the model leaves them out or has a plain face at least 0.5 mm behind.

## Sidecar file

```jsonc
{ "version": 1, "name": "...", "lod": [14, 45, 260], "drilled": true,
  "wheels": [{ "part": "wheel_f", "hub": "hub_f", "pos": [-0.803, 0.3409, -1.2285], "side": -1, "radius": 0.35025, "width": 0.275 }], // left front, right front, left rear, right rear
  "flap": { "part": "flap", "pivot": [0, 1.2913, 2.1243], "axis": [1, 0, 0], "up": 0.4868 },
  "steering": { "part": "steering", "pivot": [-0.3423, 0.7979, -0.2373], "tilt": 17.52 },
  "eye": [-0.36, 1.02, 0.22],
  "lights": { "low": { "pos": [0.7, 0.682, -1.719], "dir": [0, -0.02, -1] } }, // also high, drl, tail, brake, centre_brake, turn_f, turn_r, reverse
  "plates": [{ "pos": [0, 0.503, 2.275], "normal": [0, 0.06, 1], "size": [0.305, 0.152] }],
  "displays": { "centre": { "quad": [[-0.092, 0.827, -0.47], [0.164, 0.827, -0.47], [0.164, 0.731, -0.47], [-0.092, 0.731, -0.47]] } }, // also rev_counter, cluster_left, cluster_right, stopwatch
  "needles": { "rev": { "part": "needle_rev", "pivot": [-0.341, 0.818, -0.5], "axis": [0, 0.148, 0.989], "turn": -0.000414 } } } // also stopwatch
```

- `lod` holds the camera distances up to which level 0 and 1 are used. The last level is drawn up to 1500 m, whatever the third value says. `pos` of a wheel is its centre with the car at rest on its tyres.
- `lights` are given for the right side (x > 0), 1 cm in front of the lens, and mirrored to the left.
- `flap.up` is in radians and lifts the trailing edge from flat to high downforce. `steering.tilt` is the angle in degrees between the column and the horizontal.
- `quad`: top left, top right, bottom right, bottom left as the driver sees them. The artwork is made for these sizes: rev counter 104 x 104 mm (0 at 124 degrees left of the top, 23.7 degrees per 1000/min), side screens 120 x 78, centre screen 256 x 96, stopwatch 62 x 62.
- `needles.turn` is in radians about the axis per 1/min, for the stopwatch per second. Without `needles` the surface draws the pointers itself.

## Code, build and lab page

| File in `src/car` | Job |
|---|---|
| `index.ts` | `createCar`: loads, registers the surfaces `car`, `car.cut` (wheels, dials), `car.shadow` and `car.glass`, places everything each frame |
| `model.ts` | turns pack and sidecar into meshes per part and level; faces for plates and displays |
| `slots.ts`, `state.ts`, `car_common.wgsl` | slot numbers and the uniform block; change these three together |
| `car.surface.wgsl`, `car_paint.wgsl`, `car_film.wgsl` | opaque slots; paint with flakes and clear coat; dirt, salt, water and snow |
| `car_glass.surface.wgsl` | windows and lamp covers in the forward pass: tint, reflection, drops, wiper, frost |
| `gauges.ts`, `car_gauge.wgsl` | instruments, screens, plates and tyre lettering from one 2048 x 1024 canvas |
| `lamps.ts`, `wear.ts`, `blur.ts` | light sources and lamp states; dirt, water, snow and disc heat; spokes that dissolve at speed |

`.cache/venv/bin/python tools/car/model.py` writes the model from `data/car/` in about 10 s (CPU). Make cabin and wing first, or it uses much simpler ones: `mkdir -p .cache/car/parts`, then `tools/car/parts/aero.py` and `tools/car/parts/interior.py --fast` (5 s together). `--own` leaves them out, `--npz` also writes one mesh per level for `tools/car/eval.py`.

`lab/car.html?mode=street|studio` shows the car alone. Camera: `yaw pitch dist tgt fov`, or `part=head|tail|wheel|wheelr|wing|mirror|cabin|vents|diffuser|dash|seat|plate|paint`, or `ref=<photo id>` for the viewpoint of a reference photo (`solo=1` without the photo, `crop=x0,y0,x1,y1`). Car: `paint wheels caliper plate lights brake ind rev drs steer speed rpm gear odo drop hot`. Surface, 0 to 1: `dust salt spray drops snowon frost`. `file=<name>` loads another model. The photos are not in the repository: `tools/car/cal.py ref` prepares them from those listed in `data/car/photos.json`.

## Known gaps

- The body is simpler than cabin and wing. It has no wiper arms, the lip above the tail lamps is a plain sheet, and the third brake light has no lens. Finer lamps are started in `tools/car/parts/lights*.py`.
- The low beam draws round pools of light. `headlamp.wgsl` describes a beam with an edge, but `src/shaders/common/lights.wgsl` does not use it. Untested change: include the file after the `Light` struct, with this cone factor in `evalLight`: `select(sq(smoothstep(l.cone.y, l.cone.x, dot(-Ld, l.dirType.xyz))), headlamp(l, -Ld), l.cone.w < 0.)`. `lamps.ts` then notices the function and asks for it with a negative `cone.w`.
- In sunlight there is a saturated red patch on the road under the nose, because `src/gi/sp_resolve.wgsl` subtracts `clear - b.blocked` per colour channel instead of scaling by luminance.
- The windows mirror less sky than in photos. The `indigo` wheel finish in `src/game/garage.ts` is too light and saturated. Frost, snow, salt, wheel blur and metallic paints have not been compared with photos.
- The GPU cost (budget 1.2 ms) has not been measured.
