# Sky

This module draws air, clouds, sun, moon, stars and lightning, computes the light that comes from them, and adds the haze and fog between the buildings. The entry point is `installSky(r): SkyApi` in `src/sky/index.ts`, reached as `r.modules.sky`. Everything follows from `r.env` (hour, day of year, weather, wind). Nothing needs to be called while the game runs.

## How it works

1. Air: transmittance, multiple scattering and sky-view tables after Hillaire 2020, computed at four wavelengths instead of three colours (within 0.6 % of a 41-wavelength model, `reference.py`). One number sets the haze: optical depth 0.042 in January, 0.125 in July, scale height 700 m. With the mist of the weather presets that is 0.13 and 0.25 per km in the street. White balance is daylight at noon. Cameras show sky colours stronger than they are, most of all at blue hour: `vividness()` follows photos of Toronto ([Streetscape](../research/streetscape.md), 8.1).
2. Light on the CPU: the same model writes `env.sunE`, `moonE` and `skyAvg`, with formulas for closed decks, rain, storm and broken cloud fitted to the panorama. Exposure and GI therefore agree with what is on screen.
3. Low clouds: four noise textures are made once at start-up. A capture of the sky dome (1280², light from sun, sky and ground stored apart) is marched in 256 blocks in shuffled order, one to four per frame, then cross-faded in. After a jump of clock, weather or camera it is 32 per frame. Between captures it slides along with wind and camera and is lit with the current sun. Cover, overcast, rain and storm turn small cumulus into broken sheets, closed decks and dark, baggy storm cloud with a pale strip under its edge. Cirrus and altocumulus are flat textures and stay sharp.
4. Panorama `skyPano`: 1024² octahedral, drawn and filtered in 28 small steps into a back buffer, swapped in whole. It uses the same `skyComposite` as the background, so reflections and picture show the same sky.
5. Background: composite plus sun disc, moon (seas and ray craters where they really are, true phase and tilt, earthshine), 70 real bright stars, lightning stroke.
6. Cloud shadows: `cloudShadow` (10 km, 20 m per texel) and `frame.cloudMap` move with wind and sun.
7. Fog: on `high` a volume of 11 × 11 pixel cells and 56 slices to 16 km. One pass finds sun shadows and street-lamp light with noise and history, a second one sums air, haze, rain, snow or fog along each column without noise. The last slice corrects the sky for shadows and weather.

## Files

| File | Content |
|---|---|
| `src/sky/index.ts` | per-frame photometry, lightning, uniforms, table passes |
| `atmosphere.ts`, `reference.py` | the air on the CPU and where its constants come from |
| `clouds.ts/.wgsl`, `noise.wgsl` | weather to cloud layer, captures, shadow map |
| `pano.ts/.wgsl`, `luts.wgsl`, `stars.ts/.wgsl`, `fog.ts/.wgsl` | one pass each |
| `params.ts`, `bind.ts` | the `sky` uniform, every field explained; short bind-group helpers |
| `src/shaders/sky/` | `atmosphere` (maths), `composite` (air + clouds), `background`, `froxel`, `apply_fog` |
| `src/shaders/common/sky.wgsl` | `skyRadiance(dir, lod)`, `skyLodForRoughness(r)` |

## Use from other shaders

`#include <common/sky>` then `skyRadiance(dir, lod)`. `#include <sky/apply_fog>` then `applyFog(colour, worldPos, uv, viewDepth)` for anything transparent, `applyFogSky(colour, uv)` for sky pixels. Without the module both fall back to flat light.

## Look at it

- `lab/sky.html?view=skyline|west|east|south|up|moon|bloor|front&hour=&doy=&weather=clear|cloudy|overcast|rain|snow|fog`, plus `storm=1`, `lightning=1`, `phase=`, `lamps=1`. `mode=dome` shows the whole sky as a disc, `mode=pano&lod=` the panorama. The default view needs the [massing model](gi.md#look-at-it), `town=0` leaves it out.
- A whole day in one picture: `node tools/shot.mjs "lab/sky.html?weather=cloudy" out.png --size 1360x880 --eval "__strip()"`.
- CPU light next to the drawn panorama: `--eval "__mean([6, 13])"`.

## Knobs

- `SkyApi`: `haze`, `glow` (city light on the night sky), `moonSize` (1.6 times life size), `storm` 0..1 (rises by itself in heavy rain, 0.35 with the game's rain).
- `atmosphere.ts`: `vividness`, `seasonalHaze`, `HM` (scale height of the haze; run `reference.py table` after a change), `WHITE`. `index.ts`: `city` and `glow` at night, `FLASH`, `MOON_WHITE`. `clouds.ts`: `layerFor` maps weather to base, thickness, density, cover, kind and roughness. `fog.ts`: `GRID` per quality level.

## Measured

All sky and fog passes together in ms at 1360 × 880, `high`, driving at 14 m/s, with other programs on the GPU. "Quiet" is the quietest second of each run: its mean and its three worst frames.

| | median | mean | quiet | worst in it |
|---|---|---|---|---|
| clear 14 h | .55 | .70 | .54 | .82 .92 1.69 |
| cloudy 14 h | .73 | .97 | .65 | 1.29 1.49 2.22 |
| rain 14 h | .55 | .69 | .55 | 1.01 1.10 1.82 |
| rain at night, 40 lamps | .79 | .96 | .81 | 1.63 1.82 1.89 |
| Bay St in the real city, cloudy 14 h | .57 | .69 | .54 | .87 1.15 1.68 |
| Bay St, rain at night | .52 | .62 | .53 | .82 .87 .89 |
| 6 s of change from cloudy to rain | .91 | 1.13 | .81 | 1.39 1.56 2.13 |

Typical split: clouds .18, tables and panorama .10, light in the fog .12, fog .13. `tools/shot.mjs --perf` prints the same passes (clouds, sky, pano, fog-light, fog), but a short run includes the expensive start-up frames. Textures take about 120 MB by their sizes. The budget is 0.8 on average and 1.5 in the worst frame, which most runs exceed. The share of the other programs is not known.

- CPU light over drawn panorama: 0.92 to 1.06 for clear, overcast and rain, 0.93 to 0.98 for a storm, 0.90 to 1.17 for broken cloud, blue 0.79 at the very end of twilight. The haze under closed decks has been thinned since (estimated effect under 3 %).
- Banding: rows of smooth sky step by at most 0.36 of an 8-bit level (day, dusk, clear and overcast night). Flicker: 99.9 % of the sky changes by at most 4 levels of 255 per frame, film grain included.
- Colours match the photos in 8.1 for summer, autumn, blue hour, rain and night glow. Golden hour is paler, overcast noon a little darker.

## Known gaps

1. The skyline at 2 to 4 km has about half the contrast of photos taken on the clearest days, and the air in front of it is greyer when looking toward the sun.
2. In fog, the glow of headlamps ends in straight edges: `lampsAt` in `fog.wgsl` lets 12 % of a spot light out of its cone, but `src/render/clusters.wgsl` lists it only in the screen tiles that the cone reaches.
3. Clouds live in a dome: no true parallax, and when the weather changes old and new clouds show through each other for a second or two.
4. Changing weather and rain among many lamps come closest to the cost limit. A jump of the clock takes about eight expensive frames.
5. Fog cells are 11 pixels wide: small lamp halos and the edges of light shafts are soft.
6. A storm is lit by one pale strip toward the sun. No shelf cloud, rain curtains, rainbow, halo or brown wildfire smoke. The game has no storm preset.
7. Broken cloud at noon gives about 80 klx of skylight, real skies up to about 50. Cloud shadows have one height and 20 m texels, cirrus is flat.
8. Lightning, storm and moon have been judged on the lab page only.
