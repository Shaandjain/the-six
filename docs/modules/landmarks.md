# Landmarks

`src/landmarks` shows 23 places of Toronto that are modelled by hand, each at its true position and height, and tells the city which ordinary buildings to leave out there. All other buildings are generated, see [facades](facades.md). Dimensions, materials, night colours and sources are in the [landmarks dossier](../research/landmarks.md).

## What is modelled

Group a is the waterfront and the financial district, group b the old downtown, group c the streets to the north and west of it. Every landmark has one script, `tools/landmarks/<group>/<id>.py`. Triangles and pack sizes are listed from the closest level to the farthest.

| Id | Group | What it shows | Triangles per level | Closest level up to | Packs, MB | Collider triangles | Lights |
|---|---|---|---|---|---|---|---|
| `cn_tower` | a | hexagonal core, three legs that stay dark between three glazed lift strips, pod, SkyPod, antenna, LED show, moving lifts | 70,577 / 6,856 / 2,260 | 750 m (second 2,600) | 0.95 + 0.11 + 0.04 | 122 | 0 |
| `rogers_centre` | a | closed roof of four panels, precast ribs, hotel windows, roof lit blue to purple | 102,428 / 1,990 / 838 | 420 m (second 1,700) | 1.50 + 0.03 + 0.02 | 52 | 0 |
| `scotiabank_arena` | a | walls of the 1941 postal building, dark arena, glass atrium, screens on the square | 38,280 / 649 / 461 | 380 m (second 1,500) | 0.54 + 0.01 + 0.01 | 37 | 1 |
| `union_station` | a | 22 limestone columns, Great Hall behind its arched windows, moat roof, train shed | 125,330 / 1,876 | 360 m | 1.77 + 0.04 | 98 | 4 |
| `royal_york` | a | stepped limestone chateau, copper roof, red roof letters | 83,967 / 3,203 | 480 m | 1.13 + 0.05 | 22 | 2 |
| `royal_bank_plaza` | a | two folded towers of gold mirror glass, banking hall, covered drive | 53,308 / 1,574 | 420 m | 0.67 + 0.04 | 547 | 0 |
| `td_centre` | a | five black towers with I-beam mullions, banking pavilion, granite plaza, old Stock Exchange front on Bay, cafe | 54,946 / 364 | 380 m | 0.66 + 0.01 | 111 | 4 |
| `first_canadian_place` | a | white fritted glass, two masts, podium, blue letters, no floodlight | 30,384 / 2,256 | 420 m | 0.39 + 0.04 | 221 | 0 |
| `scotia_plaza` | a | red granite, stepped top, porches on King and Adelaide, the old Bank of Nova Scotia | 53,370 / 823 | 420 m | 0.68 + 0.02 | 81 | 0 |
| `commerce_court` | a | carved limestone tower of 1931, stainless steel tower of 1972, two precast blocks, plaza with a round basin | 105,531 / 779 | 400 m | 1.36 + 0.02 | 115 | 0 |
| `brookfield_place` | a | two towers with lit crowns, white galleria, old shop fronts on Yonge | 61,245 / 2,518 | 430 m | 0.80 + 0.05 | 262 | 0 |
| `roundhouse` | a | brick crescent with 32 black doors, turntable, coaling tower, water tank, steam locomotive | 74,327 / 1,638 | 330 m | 1.10 + 0.04 | 282 | 0 |
| `ripleys_aquarium` | a | folded roof, sign and screen, lobby | 21,909 / 430 | 420 m | 0.35 + 0.01 | 82 | 0 |
| `skywalk` | a | glazed bridge from Union Station to the CN Tower | 25,182 / 851 | 280 m | 0.31 + 0.02 | 236 | 0 |
| `harbourfront` | a | Queen's Quay Terminal, Harbourfront Centre shed, Power Plant with its chimney | 76,826 / 941 | 420 m | 1.02 + 0.02 | 97 | 0 |
| `ferry_terminal` | a | Jack Layton terminal: canopy hung from four masts, ticket booths, waiting hall | 13,166 / 637 | 190 m | 0.20 + 0.01 | 112 | 0 |
| `redpath` | a | white windowless block with its red name, silos, conveyors, raw sugar shed, only yard lamps at night | 33,805 / 1,218 | 480 m | 0.51 + 0.03 | 120 | 0 |
| `city_hall` | b | New City Hall and Nathan Phillips Square: both towers, saucer, podium, ramp, raised walkways, rink with arches, pavilion, stage, TORONTO sign, December tree, The Archer | 120,570 / 8,642 | 420 m | 1.61 + 0.17 | 2,046 | 18 |
| `old_city_hall` | b | rock-faced sandstone round a courtyard, clock tower whose hands follow the game's hour | 143,325 / 1,416 | 330 m | 2.09 + 0.03 | 207 | 8 |
| `ago` | c | Art Gallery of Ontario: 130 m of curved glass on Dundas with wooden ribs, blue titanium box with a spiral stair, the brick Grange house | 20,256 / 2,094 | 560 m | 0.30 + 0.04 | 31 | 5 |
| `legislature` | c | Ontario Legislative Building: four domed towers, triple entrance arch, wings with end pavilions, library block, flags | 83,222 / 5,699 | 560 m | 1.18 + 0.09 | 100 | 3 |
| `ocad` | c | OCAD University: pixelled box on twelve legs, red stair, brick college, the small house to the south | 21,529 / 4,645 | 560 m | 0.31 + 0.09 | 222 | 0 |
| `rom` | c | Royal Ontario Museum: the crystal, the 1933 wing on Queen's Park, the older west wing | 49,891 / 722 | 520 m | 0.82 + 0.02 | 62 | 2 |

The farthest levels of all landmarks together have 45,900 triangles and 0.91 MB and are always loaded. The closer levels have 20.4 MB and are streamed. Heights are measured above the street. Published figures often count from below it and are larger (553.3 m for the CN Tower, about 541 m above the pavement), so the scripts are not to be changed towards them, see section 9 of the dossier.

## How a landmark is made

A script describes the building with the toolkit in `tools/landmarks/common.py`, bakes ambient occlusion and floodlight into its vertices and writes `public/city/landmarks/<group>/<id>.pack` (farthest level, finishes, collider, lamps), one `<id>.<level>.pack` for each closer level and its entry in `public/city/landmarks/<group>.json`. `tools/landmarks/example.py` uses every building block once and is the place to start reading.

### Frame and shapes
`Landmark(id, name, group, at=(x, y, z), yaw, replaces=[massing ids], osm=[way ids], footprints=[rings], near=650, ao=5)` opens a model in [world coordinates](../ARCHITECTURE.md#world-conventions). A footprint hides every ordinary building whose centre lies inside the ring. Draw it a metre or two outside the building and prefer it to `replaces`, because several buildings can share one massing id. The OpenStreetMap ids are for reference, the city does not use them.

The shapes are `box quad poly prism cap lathe patch loft sweep tube cornice text` and `wall(p0, p1, y0, y1, finish, [Opening(x, y, w, h, arch, depth, glass, frame, mull, sill, floor)])`. Walls run from left to right as seen from outside, and uv is always in metres. `with b.at(x, y, z, yaw):` opens a local frame and can be nested. `m = b.capture(fn)` and `b.paste(m, x, y, z, yaw)` repeat a bay. `a/towers.py` adds what office towers share: `skin` (faces with a whole number of panes), `fins`, `rails`, `lattice` masts, `flag`, `flat_roof` and `glow` (lamp colour seen through tinted glass).

`massing(tile, idx)`, `section(faces, y)`, `osm_way(id)` and `ground_y(x, z)` measure a site. They read the working files of the [city compiler](../ARCHITECTURE.md#city-data) in `.cache/stage` and `.cache/raw`. Nine scripts also ask `ground_y` while they build and need `.cache/stage/terrain.npz`: `ferry_terminal`, `redpath`, `roundhouse`, `skywalk`, `city_hall`, `old_city_hall`, `legislature`, `ocad`, `rom`. Floors and plazas have to lie above `ground_y` everywhere, or the terrain cuts through them.

### Parts and levels
`with b.part(name, lod, hf=, shadow=, cube=, surface=, refine=, bake=):` collects geometry. The surfaces are `landmark` (opaque), `landmark_cut` (pickets and mesh: `block` is the spacing, `joint` the bar width), `landmark_clear` (see-through glass, `glazing(opacity=.2)`) and `landmark_hf` (an invisible stand-in for light).

- Level 0 is for driving past. The last level is seen from kilometres away and needs the silhouette first: a few hundred to a few thousand triangles, with `windows()` drawing the facade. Level 0 is used up to `near`, every further level 3.2 times as far or up to `b.lods[l]` metres.
- The bake splits edges where occlusion or floodlight changes. `refine=3.` never splits below 3 m, which suits large towers. Mullions, lettering and lamps belong in a part of their own with `bake=False, refine=False`, because thousands of thin bars would split the walls behind them into far too many triangles.
- The height clipmap for [indirect light](../ARCHITECTURE.md#indirect-light) and far shadows takes the farthest level by default, seen from above, and everything below that surface gets no light. Walls under canopies, colonnades and pods would turn black. `b.solid(ring, y, wall_finish)`, one for each block and drawn to the wall line, avoids this: as soon as a landmark has one, its visible parts stay out of the clipmap.

### Finishes
`fin(material, average_colour, **style)` combines a material of `data/materials.json` with a colour and a style. `f(streaks=.6)` makes a variant, `f.t('#ccc')` tints the vertices. The colour is the average albedo of the finished wall, the texture only adds contrast. All fields and their units are in `FIELDS` in `common.py`. The most used are `block joint tone stagger` (stone or panels), `lift` (pour lines), `rib rib_shape` (0 sine, 1 trapezoid, 2 standing seam, 3 half-round), `streaks grime macro` (weathering), `sheen` and `metal`.

- `windows(wall, grid=(bay, floor), win=(w, h), sill=, reveal=, mull=(nx, ny), room=)` draws set-back windows with rooms behind them on a plain wall. `glazing(grid=, mull=, frame=, spandrel_h=, glass=, reflect=)` is a curtain wall; `metal=1, glass='#c9a227'` makes it gold mirror glass.
- `room` is 0 dark, 1 office, 2 hotel or flat, 3 hall, 4 plain glow. The share of lit rooms follows `src/render/hours.ts` and is multiplied by `lit`; `lamp` and `lamp_nits` set the colour and strength of their light. A hall (`room=3, storey=height`) is lit as one room and has floors at multiples of `storey`, so its wall has to start at the floor (`skin(..., v0=floor)`, `Opening(..., floor=)`). `ceiling=1` is a hall of one storey whose ceiling starts at the glass. Without it the floors end a few metres behind the glass, as in an atrium.
- `led(channel)`, `sign(channel)`, `fin(kind='screen', channel=, grid=(w, h), joint=pitch)` for abstract adverts and `kind='water'` are ready to use.
- `group_mode(n, wall, ...)` picks a special finish: 16 lift strip and 17 concrete of the CN Tower, 18 carved stone (`grid=(w, h), flags=0..4`), 19 two-tone cladding (`lit=share, spandrel=colour`), 33 rock-faced ashlar, 34 clock dial, 48 random coursed stone. A new one takes a free number of its group (a 16 to 31, b 32 to 47, c 48 to 63) and a branch in `src/landmarks/<group>/modes.wgsl`, built from `lmWall`, `lmGlass`, `lmRoom`, `lmLine` and `lmPulse` in `lib.wgsl`. Patterns have to fade to their average with the pixel footprint `c.fw`, otherwise they shimmer.

### Night, collision and limits
- `b.channel(name, color, on='neon|street|windows|night|always|never|screen', nits=)` is a light level that the engine drives (1.0 is 100 cd/m²). With `show='name'` a function in `src/landmarks/<group>/shows.ts` drives it, and `param(i, ...)` there reaches the shader as `lmState.show[i]` (a 0 to 9, b 10 to 19, c 20 to 31).
- `b.flood(pos, dir, candela, reach, inner, outer)` is baked with shadows into every vertex and shows at any distance. The finish field `flood` picks its channel. Wide cones (outer 75 to 85 degrees) light walls evenly. `b.spark(pos, channel, size)` is a bare lamp that stays visible for kilometres. `b.light(...)` is a real light on streets and cars: use few, with a small radius.
- `b.collide(ring, y0, y1)` adds a prism for the physics. Leave out whatever a car cannot reach.
- Limits: 1,024 finishes in one landmark and 4,096 in all, 128 landmarks, 512 channels, 4,096 bare lamps. Aim at 5,000 to 150,000 triangles and less than 3 MB per pack; `b.save()` prints both.

## How it is shown

`installLandmarks(r)` reads the index files of the three groups, keeps the farthest level of every landmark loaded and streams the others by the distance to its bounding box. A level is loaded at 1.2 times its range plus 80 m and dropped at 1.7 times plus 250 m, and over the last 12 percent of the range it cross-fades with the next one. `api.replaced = { buildings, osm, footprints }` tells `src/city/index.ts` which records to hide, and `api.addColliders(physics)` adds the colliders. The city waits up to 8 s for the landmarks before it draws buildings.

| File | Job |
|---|---|
| `index.ts`, `sparks.ts`, `sparks.wgsl` in `src/landmarks` | index files, streaming, cross-fades, channels, lights, colliders; bare lamps seen from afar |
| `landmark.surface.wgsl`, `lib.wgsl`, `state.wgsl`, `a/modes.wgsl`, `b/modes.wgsl`, `c/modes.wgsl` | the surface, its building blocks, the state written every frame, the special finishes of each group |
| `shows.ts`, `a/shows.ts`, `b/shows.ts`, `c/shows.ts` | interface; programmes and lifts of the CN Tower, colours of the Rogers Centre roof; tower fins and sign of City Hall, clock hands; group c has none |
| `bake.c`, `fonts.py`, `text2d.py` in `tools/landmarks` | ray casting for the bake, compiled with `cc` on first use; open-licence fonts for lettering, downloaded to `.cache/raw/fonts`, and the letter outlines traced from them |
| `b/kit.py`, `c/kit.py` | shared parts: outlines, pitched roofs, masonry, columns, string lights, December trees; facets with windows, arches, carving, steps, battlements, coursed stone |
| `b/plan.py`, `b/faces.py`, `b/osmbox.py`, `b/crop.py`, `c/photocam.py` | measure a site in the massing, in OpenStreetMap and in photos |

## Lab page

`lab/landmarks.html` shows the landmarks without the city. `at=<id>&az=<degrees>&dist=<metres>` circles one, `view=` is one of `simcoe base under front pod islands riverdale aerial gardiner`, `cam=x,y,z,tx,ty,tz,fov` is any camera. `lm=<id>,<id>` and `groups=a` load only some, `mods=none` leaves sky, indirect light and post out, and `dbg=albedo|normal|ao` shows one buffer. All parameters are listed at the top of `src/lab/landmarks.ts`. By default the page asks for a neighbourhood of streets and buildings that is not in the repository. Open it with `ctx=none&ground=<y>` for flat ground, or build a neighbourhood with `tools/landmarks/context.py`, which needs the working files of the city compiler. In the real city use `lab/city.html?cam=x,y,z,tx,ty,tz&fov=<degrees>`.

Useful cameras for `lab/landmarks.html?cam=`: King and Bay `-10,10.6,428,-90,60,500,70`, galleria `30,7.4,641.4,110,18,641.4,75`, Union Station `-206,6,742,-170,14,763,62`, Royal York at night `-150,9,737,-60,8,700,60`, roundhouse `-700,7.6,1085,-745,18,1062,75`, City Hall from Queen `-150,14.8,49,-150,34,-110,58`, Old City Hall `62,15.4,62,5,48,-2,58`, skyline from Snake Island `443,2.2,3334,-190,60,60,30`. For `lab/city.html?cam=`: OCAD `-697,20.2,-168,-720,40,-260&fov=46`, legislature `-458,35,-1212,-458,54,-1262&fov=52`, ROM `-477.67,39.9,-2027.77,-555.53,70.87,-1973.37&fov=45`.

## Commands

```
.cache/venv/bin/python tools/landmarks/b/city_hall.py      # rebuild one, 3 to 45 s. --fast: draft without refinement, few rays. LM_OUT=<folder> in front: write it elsewhere
.cache/venv/bin/python tools/landmarks/preview.py out.png city_hall --cam=x,y,z,tx,ty,tz,fov [--night] [--lod 1] [--ground 14.3] [--ao] [--photo ref.jpg]   # picture without a GPU
.cache/venv/bin/python tools/landmarks/b/views.py old_city_hall:queen --gpu --city     # fixed viewpoints of group b in the real city; without --gpu: preview.py
.cache/venv/bin/python tools/landmarks/context.py b -650 -650 900 800     # neighbourhood b for the lab page, box x0 z0 x1 z1. Group a: a -1300 -150 950 1750. Slow, five processes
.cache/venv/bin/python tools/city/check_landmarks.py       # which ordinary buildings each landmark hides and what still stands in its box
node tools/shot.mjs "lab/landmarks.html?view=simcoe&ctx=none&hour=16.5" day.png "lab/landmarks.html?view=simcoe&ctx=none&hour=22.5" night.png --size 1600x900
```

`preview.py` draws shape, colour and floodlight, but no carved finishes, clock dials or rooms. `views.py` lays most pictures beside a reference photo; the photos are not in the repository, their sources are listed in section 11 of the dossier. Without `--city` it also needs the neighbourhood `b`.

Knobs: `PROG` (lower colour, upper colour, split height, pulse, twinkle) and `HOLD` (48 s per programme) in `a/shows.ts` for the CN Tower, `HORNS` (tower fins) and `SIGNS` in `b/shows.ts` for City Hall, `nits` of each `b.channel` for lamps and signs, candela in `b.flood`, `lit` and `lamp_nits` for rooms, `near` and `b.lods` for the levels. Everything except `shows.ts` and `modes.wgsl` needs the landmark to be built again.

## Known gaps

- `ocad` leaves the ordinary college building standing inside the model (x -792 to -712, z -371 to -253). Its roof is about 14 m higher than the modelled one and reaches the underside of the box. `tools/landmarks/c/ocad.py` lists massing ids only and needs a footprint there.
- These sites are not modelled and show ordinary buildings: Sankofa Square with its media walls, Gooderham Building, Eaton Centre, St James Cathedral, St Lawrence Market, Osgoode Hall, the Hockey Hall of Fame bank (x 147 to 177, z 667 to 689), Massey Hall, Four Seasons Centre, Campbell House, Distillery District, Roy Thomson Hall, University College, Casa Loma, Spadina House, Princes' Gates, Exhibition Place, BMO Field, Cinesphere, Don Jail and the island airport. Bathurst and Bloor, Kensington Market and the gates and dragon signs of Chinatown have no special models either.
- The plazas of TD Centre (y 9.5) and Commerce Court (y 8.05) lie above the terrain on which street furniture is placed, so about 30 benches, bicycles and bicycle rings and seven trees stand sunk into them. A few single pieces stand inside walls, for example at Union Station and Scotiabank Arena. The turntable of the roundhouse has no pit, which would need a hole in the terrain.
- City Hall at night: the paving in front of the podium is too dark, the lit office floors look like even bands, and the podium hall is a flat grey-green.
- The GPU time has never been measured. Known are 14 to 190 draws with 1.3 to 3.3 million triangles for views of group a with neighbours (main thread 0.7 to 1.2 ms), and 91 to 95 draws with 1.4 million triangles for City Hall. The change of level has not been checked from a moving car.
- The current models of `ago`, `ocad` and `rom` have been judged only in `preview.py`, not in the engine. The same is true of some details of group a: the colour of room light behind tinted glass, the galleria floor, the stair house of Commerce Court, the TD cafe, the lobby of Ripley's Aquarium, and the piers of SkyWalk and Royal Bank Plaza.
