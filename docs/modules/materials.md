# Materials

This module draws the ground of the city (asphalt, sidewalks, curbs, streetcar slabs, grass, road paint, rails and water), loads the textures it shares with other surfaces, and holds the shader code for wet and snowy surfaces. `installMaterials(r)` in `src/materials/index.ts` loads the texture arrays, sets the globals `matAlbedo`, `matNormal` and `weatherMask` and registers the surfaces `ground`, `marking` (decal pass) and `water`. It returns `{ bytes, missing }`: GPU memory, and layers that failed to load (they stay grey).

It owns `src/materials/`, `src/shaders/common/weather.wgsl`, `data/materials.json`, `tools/tex/`, `public/tex/`, `lab/materials.html` and `lab/ground.html`. Sources of the scans: [credits](../credits/materials.md).

## Vertex data of the ground
`tools/city/ground.py` and the decks write `world` vertices with `mat` = material index and `extra` = `edge | class << 8 | wheel << 16 | flags << 24`:

| Field | Meaning |
|---|---|
| `edge` u8 | distance to the nearest curb face in centimetres, 0..254, 255 = 2.55 m or more. Same meaning on both sides of the curb. Interpolated, so put a vertex row at about 2.5 m from the curb if triangles are larger |
| `class` u8 | road class, the index into `CLS` of `tools/city/config.py` (0 motorway .. 10 path), 255 = no road. Flat |
| `wheel` u8 | position across the lane: 0 = left lane line, 128 = lane centre, 255 = right lane line. Interpolated, so split the mesh at lane lines. Where there is no lane (junctions, lots, sidewalks) 0 on every vertex |
| `flags` u8 | bit 0 junction interior, bit 1 streetcar track slab, bit 2 within 25 m before a stop line (more oil), bit 3 driveway or curb cut (no snow bank), bit 4 covered (no rain, no snow), bit 5 gutter strip, bit 6 uv is a street frame, bit 7 spare |

`uv` depends on the face:
- Flag bit 6 (street frame: sidewalk, curb, gutter, paver band, track slab): u = metres along the curb, v = metres from the curb face away from the road (upright faces: v = height above the road). Joints, broom strokes and stains line up with it.
- Asphalt without bit 6: (tone, wear). Tone = finished dry albedo of this street, .05 to .26. Wear 0 just paved .. 1 falling apart decides how many cracks, repairs, utility cuts and alligator nets there are. .6 is an ordinary main street, .85 and more a bad one.
- Everything else: world x, z in metres.

Paver band (`paver`, `brick_dark`, `granite` with bit 6): the wheel byte is the City's paving style, an index into `STYLES` of `tools/city/net_sections.py`. Colours, sizes and laying pattern per style are the table in `pavers()`. A missing field breaks nothing: `extra = 0xff` gives a plain surface.

The shader draws by itself, from world position: wheel paths, oil line, tyre rubber, frost cracks (open ones jump from stone to stone, sealed ones are smooth bends of tar), alligator nets in the wheel paths, utility cuts with tarred edges, repaved stretches, spray marks of the utility locators, slab joints of sidewalks, laneways and the streetcar allowance, chewing gum, years stamped into the concrete, leaves (from the date), gutter dirt and scuffed curbs. The marking mesh must not add slab joints. All of it follows the direction of the lane: the shader reads it from how `wheel` changes across the picture, rounds it to 32 directions and turns its patterns that way.

Finished tones, measured in photos of Toronto: old asphalt .13-.20, different from street to street, resurfaced .08-.10, patches .05-.07, expressway .12-.15, tar .03, sidewalk .28-.35, track slab about .25. Worn white paint .28-.40, fresh .50-.60.

## Markings
Vertices as in [roads](roads.md#vertices). `mat` decides: paint (worn by tyres, flaking in islands, retroreflective; tint alpha = strength), `rail_steel` with running band and groove, `steel` round covers, `rust` grates, `brick_dark` tactile iron plates, `asphalt_patch` narrower than 24 cm = poured tar, wider = a repair, any other material = a piece of it (sleepers, bridge joints). Paint keeps the gloss and water film of the road under it.

A rail ribbon may be wider than the rail: `uv.y` = 1 stays at 5.5 cm from the middle, and what lies beyond is drawn as the black seal between steel and slab.

## Weather, for every module
```wgsl
#include <common/weather>
weatherize(&s, worldPos, porosity, shelter);   // facades, props, cars: soaks, streaks and snows on a finished Surface. shelter 0 open sky .. 1 under a roof
soak(&s, wet, porosity, nGeometric);  ripples(p, footprint);  snowCoat(&s, cover, nSnow, dirt);   // the pieces
```
Inputs are `frame.weather` (wetness, rain, snow cover, fog) and `frame.weather2.x` (puddle level). Puddles, wet asphalt, slush and ploughed banks belong to the ground shader. The banks are real geometry: the vertex shader lifts gutter, curb and the first metre of the sidewalk by up to 0.3 m, so physics may treat them as soft. `weatherMask` (1024 px, tiling): r puddle height, g drips running down, b dirt, a large-scale variation. Use it at 32 m or 7.3 m per repeat to match the ground.

## Water
`mat` 0 lake, 1 harbour and slips, 2 river, 3 pool (a rink from December to March). Five octaves of travelling waves. Everything smaller than a pixel turns into roughness, which draws the glitter path and the night streaks. Wind comes from `frame.wind`.

## Textures
`data/materials.json` lists 36 layers and 44 materials. To change one, edit `tools/tex/layers.json` (scan, size in metres, measured albedo, contrast), then run `.cache/venv/bin/python -I tools/tex/fetch.py <layer>` and `.cache/venv/bin/python -I tools/tex/build.py <layer>`. `tools/tex/masks.py weather|road|waves` makes the generated masks. Colours are compressed to BC7 on the GPU at load (`bc7.wgsl`), `?rawtex` in the address keeps them raw. GPU memory: 303 MB.

## Look at it
- `lab/materials.html`: all materials on balls and slabs. `?only=asphalt,sidewalk&cols=2&labels=0`
- `lab/ground.html`: a made-up street, 48 × 44 m. `?view=drive|chase|walk|down|curb|high|sun|lane|slab`, `&cls=local`, `&mat=asphalt_new`, `&look=tone,wear`, `&tracks=0`, `&water=0..3`, `&with=sky,gi,reflections,post`. Real tiles: `?tile=-1_1,0_1&at=x,z,yaw[,height[,pitch]]` (degrees). `&car=1` puts the player's headlights under the camera. `&plain=1` draws the same triangles with the cheapest shader.
- The whole city: `lab/city.html?at=queen-west-strip&weather=wet&hour=15`. Against photos, with the light error of road and sidewalk in stops: `node tools/views/compare.mjs king-spadina-east front-portland-south --empty`, see [views](views.md).
- Cost: `node tools/shot.mjs "lab/ground.html?view=drive" out.png --size 1360x880 --perf --eval "gbufferCost()"`
- Flicker while driving: `... "lab/ground.html?view=chase&with=sky,gi,post" out.png --eval "shimmer()"`, the second difference of the brightness of road points over 16 frames, in 8-bit steps, by distance, also painted as a map.
- Finished albedo: `&with=post&dbg=albedo`, the pixels are the sRGB value of the surface.
- Without a GPU slot, on the processor, while `npm run dev` runs: `node tools/tex/check.mjs` compiles the shaders of this module in every pass (5 s). `node tools/tex/preview.mjs views.json out.png 2 960x600` draws ground and markings of the real city alone, with one sun and a plain sky (15 to 60 s), and prints the finished albedo of a street. `views.json` is explained at the top of the file.

## Measured
G-buffer cost of that street at 1360 × 880, best and median: dry 0.67 / 0.74 ms, rain 0.77 / 1.11, snow 1.06 / 1.44. Same triangles, cheapest shader: 0.26 / 0.40. Not included: crooked patch edges, torn-out stones, the slab brushed across the lane and finer broom strokes, which the shader draws now.

## Known gaps
1. Rails are 11 cm ribbons. In photos a black seal of about 5 cm lies on each side. `rails()` in `tools/city/marks.py` with half width 0.10 and v up to 1.82 would draw it, the shader is ready.
2. Front Street West gets wear 0.61 from `tone()` in `tools/city/ground.py`, the photo at Bathurst shows about 1.
3. All layers are 1024 px. 2048 px for the four closest ones would add about 111 MB.
