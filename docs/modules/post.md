# Post

This module is the camera, everything between the lit scene and the screen: temporal anti-aliasing with upscaling, automatic exposure, local exposure, motion blur, glow, depth of field, the display transform for SDR and HDR, and lens and film effects. `installPost(r, ctx)` in `src/post/index.ts` replaces the engine's `taa`, `exposure` and `tonemap` passes and adds `dof` and `bloom`. It is reached as `r.modules.post`.

## Files
All in `src/post/`.

| File | Does |
|---|---|
| `index.ts` | entry point, all knobs, the per-frame uniform block (`params.ts`) |
| `taa.ts`, `taa_prep.wgsl`, `taa_resolve.wgsl` | step 1 at render size: motion of the closest surface, disocclusion, colour statistics accumulated along the motion, reactive mask. Step 2 at output size: jittered sample + cubic history, clipped to those statistics |
| `blocks.wgsl` | longest motion streak that can reach each 8 × 8 block |
| `exposure.ts`, `histogram.wgsl` | incident-light anchor from `r.env` photometry, moved by a centre- and road-weighted histogram; also the autofocus distance |
| `local.ts`, `local.wgsl` | local exposure: guided filter over log luminance on 16-pixel cells, lifts broad shade, holds back broad light, keeps detail contrast |
| `bloom.ts`, `bloom.wgsl` | glow pyramid. Only pixels well above white take part, the light is taken from the pixel that glows. The sun's disc gets back the energy that half floats cannot hold |
| `dof.ts`, `dof.wgsl` | thin-lens depth of field with a ring gather (round to nine-bladed, cat's eyes near the corners) |
| `composite.wgsl`, `tone.wgsl`, `lut.wgsl`, `display.ts` | last pass: motion blur, sharpening, fringing, glow, local exposure, vignette, display curve (baked to a 48³ table), grain, dither |

Three details have reasons that are easy to miss:
- `history()` in `taa_resolve.wgsl` keeps the cubic within its five taps. An overshoot beside a lamp would grow to thousands of times white, and the glow would turn lamps into flickering balls.
- After a camera cut `exposure.ts` keeps the distance of its reading from the anchor, not the brightness, so that a cut to another hour is neither black nor white. A fresh reading would flash dark on every cut in the shade.
- `taa_prep.wgsl` blurs with the motion of the closest surface, otherwise poles turn hollow and dotted. Pixels beside the player's car are left out on purpose.

## How to view
| Command (`node tools/shot.mjs ... out.png`) | Shows |
|---|---|
| `"lab/post.html?mode=drive&hour=17&scale=0.6&crops=1&test=motion"` | 30 m/s along Bay, frozen after 90 frames and compared with a supersampled frame from the same camera: table of PSNR/SSIM, magnified crops |
| `"lab/post.html?mode=chase&hour=17&scale=0.6"` | behind a car: motion blur, wheels, silhouette. `rain=1` adds streaks without motion vectors |
| `"lab/post.html?mode=photo&hour=20.6&focus=9.5&fstop=1.4&fov=20"` | depth of field |
| `"lab/post.html?mode=tunnel&hour=15&sky=1&gi=1"` | exposure through an underpass, contact sheet |
| `"lab/hdr.html?hdr=on&check=1"` | test pattern, SDR against HDR numbers |
| `"lab/post.html?mode=drive&hour=17&scale=0.6&bench=1" --perf --size 2268x1473` | GPU cost per part |
| `"lab/city.html?at=-12.6,420,0.029&hour=12.5&scale=0.6"` | Bay Street in shade at noon, the hardest case for the exposure |

`lab/post.html` needs the [massing model](gi.md#look-at-it).

## API
- `r.exposure.comp`: user compensation in stops. `r.exposure.auto = false` freezes the value.
- `post.look`: `motionBlur bloom glowStart glowSpread sharpen even grain vignette fringe paper peak`, 1 = the strongest useful setting. `motionBlur`, `bloom` and `paper` follow the settings menu. `even` is the local exposure.
- `post.dof = { on, focus, fstop, at }`: focus in metres, 0 = autofocus on the screen point `at` (0..1, y down). The blur follows from `camera.fovY` as on a full-frame camera. `post.exposure.distance` is what the autofocus sees.
- `post.pan = { shutter, velocity }`: panning shot in photo mode, where nothing moves any more: everything but the player's car is streaked as if the camera had travelled with it.
- `post.car`: half extents of the player's car, whose body never blurs. Its wheels do, from their motion vectors.
- `post.exposure`: `day`, `night` (stops over a grey-card exposure), `open`, `close` (how far the meter may pull away from the anchor), `maxOpen`, `maxClose`, `toDark`, `toLight` (seconds).
- `frame.misc.w` fades to black, `r.debugView` other than 0 shows raw values, `TOGGLE.SPLIT_GI` draws the divider.

## Rules for other modules
- `targets.hdr.a` is the share of the opaque scene still visible. Forward surfaces must pass their real coverage as alpha, which keeps rain, smoke and glass free of trails.
- Never draw wires, poles and thin paint thinner than about one render pixel. Widen them to a pixel and fade the coverage or the contrast instead. Distant lamps likewise: minimum size one pixel, intensity scaled down by the area gained.
- Choose texture detail for the output, not the render size: scale texture gradients by `frame.renderSize.x * frame.outputSize.z`.
- Emitters: keep to the reference luminances in [Architecture, World conventions](../ARCHITECTURE.md#world-conventions). Everything over about 3 times white glows, a sign at 30 units at night turns into a lamp.
- `targets.resolved` swaps between two textures every frame. A change of render size alone keeps the history, a change of output size is a camera cut.

## Measured
Brightness of the city in `lab/city.html`, sRGB luma 0 to 255 of the picture scaled to 800 px, no area above 250. The bottom third is road plus some track slab and sidewalk, not pure asphalt:

| View | Picture mean | Bottom third p50 | Bottom third p95 |
|---|---|---|---|
| Bay at King, 12:30, shade | 112 | 78 | 96 |
| Bay at King, 16:00, sunlit patch on the shaded road | 114 | 91 | 198 |
| Queen W, 13:00, sun | 115 | 159 | 180 |
| King W, 10:00, shade | 99 | 92 | 138 |
| King W, overcast | 105 | 115 | 164 |
| Queen W, rain | 113 | 108 | 150 |
| Queen W, snow | 138 | 135 | 183 |

- Upscaling error against a supersampled frame, 1600 × 900: 30 m/s at scale 0.6 36.0 dB / SSIM .977 (wires 29.7, dashes 29.9, signs 35.5 dB), at 1.0 39.1 dB / .990. Standing still at 0.6 46.9 dB / .998 with 0.05 % of pixels flickering. 30 m/s at 22:00 28.9 dB / .963. All without the clamp in `history()`, which takes Queen W at 21:00 from 22.4 to 27.3 dB and costs at most 0.2 dB by day.
- GPU cost at 1360 × 884 to 2268 × 1473, with another job running: temporal pass and post together 3.6 to 4.5 ms, before local exposure and the present glow 3.2 to 3.4 ms, of which upscaling 1.4 to 1.5. Only `bench=1` gives costs: `FRAME x ms` from `--perf` is time in JavaScript, and pass times from the profiler overlap on this GPU.
- SDR against HDR, at a contrast of 1.16 (now 1.2): at most 0.7 % apart up to the grey card, 4 to 5 % at 0.36, 21 to 28 % at 0.72, where HDR rolls off later.
- Underpass, with earlier exposure settings: exposure opens by 0.25 stops inside, closes by 1.7 within 4 s of the exit, no pumping.

## Known gaps
1. No automatic white balance. Shaded asphalt and sidewalks are blue to violet: Lab b -12 to -14 at six places where photos have -5 to +2, on King W also a +4.6. A correction belongs in `histogram.wgsl` (weighted log2(R/G) and log2(B/G) of the metered pixels) and before `lutCoord(c)` in `composite.wgsl`. It must also correct green against magenta and stay limited, or red-brick streets turn cyan.
2. Textures are picked for the small render size, so brick and lettering smear in motion. Scaled gradients gained 30.7 to 32.3 dB on Queen W at 50 km/h, on walls 35.5 to 37.7 dB. So far only two lab surfaces scale them. Shadow and depth passes must stay as they are.
3. The cost is 1.6 to 2 times the budget of 2.2 ms, and all quality levels run the same passes. Candidates for `low` and `medium`: bilinear history, 3 to 4 blur taps, no local exposure, smaller glow source.
4. Wires, lamp arms, grilles and distant lamps break up in motion, and lamp posts and sparks leave ghost trails. Suspected: `fsRib` in `src/props/far.wgsl` writes depth and velocity far outside the wire's core.
5. At scale 0.6 in motion, geometry thinner than a render pixel breaks into dots, and hard bright edges at night show a fine stipple. A longer history (`tune.move`) makes it worse. The nearest of 2 × 2 samples gained 0.6 to 1.0 dB by day in motion, but cost 1.7 dB standing still.
6. Blurred bright windows at night have comb-like edges: 7 taps per side for streaks up to 45 px.
7. With `post.pan` everything inside the box of the car stays sharp: the wheels, and the road under the car, because the box starts at road height.
8. Rain that covers most of the screen shortens the history everywhere, also where it hardly changes the colour.
9. Not checked: a cut that changes the hour, a narrow shaft of sun on a shaded street (goal: shade .18 to .25, patch below .85, no halo), the autofocus, the cost of depth of field.
10. Bright points have no starburst.
