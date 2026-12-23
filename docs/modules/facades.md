# Facades

This module draws every wall and roof of the city. The mesh of a building is a plain prism with `u` in metres along the wall and `v` in metres above the base. Bays, floors, windows, shop fronts, balconies, brick, rooms, signs, dirt and night light come from one deferred surface called `facade`, after the study in `docs/research/facades.md`. Porches, awnings and other real shapes are added by the [kit](kit.md).

## Files

| File in `src/city/facades` | What it does |
|---|---|
| `index.ts` | `installFacades(r)`: registers the surface, uploads the tables, api below |
| `styles.ts` | style library: building record to GPU records `Building` and `FacadeX`. One entry per class (30), palette, `means()` for the average colour and night light that bounce rays see |
| `layout.ts`, `layout.wgsl` | bay and floor grid of a wall, the same maths on CPU and GPU: `wallGrid`, `openingAt`, `balconyAt`, `doorBay`, `prepareWalls` |
| `shops.ts` | design of every shop front |
| `signs.ts`, `signs.worker.ts`, `signs.wgsl`, `fonts.ts` | lettering in 18 styles, drawn by a worker as a distance field into the global `signAtlas` (red channel, 8 layers of 2048 x 2048, 5.6 MB each). Strips that nobody shows are recycled when it is full |
| `stage.ts`, `stage.wgsl` | 50 painted strips of 8 x 2.25 m with goods, furniture and people behind the windows, painted once at start (about 70 MB). A new strip is one more list of things in `STRIPS` |
| `model.ts`, `noise.ts` | constants and struct layouts shared by both sides (`gen/facades`); one tiling noise texture |
| `facade.surface.wgsl` | entry point: sets up the wall, picks the family |
| `core.wgsl` | how relief is drawn: boxes at a depth, box-filtered, front to back; final G-buffer values |
| `skin`, `masonry`, `glass`, `interior`, `dye`, `balcony`, `ground`, `roof`, `graffiti` `.wgsl` | brick and stone, punched windows and doors, panes, rooms, colours of goods, balconies, lobbies and service walls, roofs, tags |
| `family/*.wgsl` | one short file per family: retail, office, curtain, condo, warehouse, house, civic, utility, plus `shopfront` |
| `facade_lite.wgsl` | one-sample version for reflections, bounce light and cube maps. It must stand alone and repeats a few random numbers of the full shader so that lit floors agree |

## How it works

- Relief needs neither geometry nor ray marching. A view ray at depth d behind the wall is at `(u,v) + W.a * d`, the sun ray at `(u,v) + W.sun * d`. Every feature is a rectangle at some depth, so visible parts, side faces and shadows are rectangles too, and their share of a pixel has a closed form. Edges fade to the right average with distance, and nothing is point-sampled.
- Each pixel is textured once. Families only note what is seen, and `resolve()` textures the masonry and the glass that cover most of the pixel. A wall with a punched opening is handed to `tail()` in `masonry.wgsl` as one `Job`, so this code exists once in the shader.
- Rooms are boxes with one painted strip of furniture, blinds or curtains behind the pane, and a display in shop windows. Lamps follow `common/hours`: homes by flat, offices by floor and tenant, shops one by one.
- Houses of a row match and neighbours differ, because every building has two random streams and one of them is shared by houses that were built together (`row` in the pack). Shops are seeded by building and number, so they are the same on every visit. `ShopPlace.slot` is that seed, `at` the place in the buffer.
- `prepareWalls(words, shops, faces)` runs in the tile worker on the vertices before they are uploaded. It packs into `mat` the building index (bits 0 to 17), the wall top in 4 cm steps or the shop slot (18 to 30) and a mark for LOD tiles (31), and into `uv.x` the height of the wall's foot and which wall has the front door. The comment above the function gives the exact form.
- The G-buffer has no channel for sunlight that is lost inside the relief. `finish()` in `core.wgsl` puts it into the albedo in such a way that the lighting pass gets the right sum.

## Api

`installFacades(r)` returns `FacadesApi`: `table` (styles, plans), `setBuildings(arrays)`, `prepareWalls`, `decodeWalls`, `addShops(tile, sb, sp, names)`, `removeShops(tile)`, `shopsOf(tile)`, `signs`, `stage`, and `near(building, on, 'balcony' | 'cornice')`, which hides the drawn balconies or cornice of one building while real ones stand there.

## Look at it

```
node tools/shot.mjs "lab/facades.html?class=shop_row&view=front&hour=15" out.png
class=<class>|street|all|stage   view=front|street|graze|close|detail|far|top|corner   n, seed, hour, doy, weather, fov;  page=0..4 with class=stage
place=queen_west|yonge|king_bay|chinatown|kensington|annex|cityplace|air_core ...  real tiles (list in src/lab/facades.ts), &lod=1, &r=<tiles around>, &cam=x,y,z,tx,ty,tz
&mods=all  with the installed sky, gi, reflections, post, materials      &lamps=0  without street lamps
&parity=1  compares layout.ts with layout.wgsl on 16,384 random walls (must print 0)
&bench=1   times the G-buffer pass with the facade shader and with a plain material on the same triangles; &cut=ROOMS,AGE adds variants without these parts (CUT_ in the shaders)
```

Knobs: colours, sizes and mixes per class in `CLASSES` and `WALL`, pane flatness in `FLAT` (`styles.ts`); trades, words, sign colours and lamp levels at the top of `shops.ts`; what is lit when in `src/render/hours.ts`, how lamps are grouped in `homeLight` and `workLight` (`interior.wgsl`); dirt in `age()` (`skin.wgsl`).

## Measured

- G-buffer on an M3 Pro at 1360 x 880, best and median: the main street of the lab 1.86 and 2.48 ms, Queen Street West 1.75 and 1.80 ms. The same walls in a plain material take 0.16 and 0.36 ms. The goal is 1.5 ms.
- On this GPU the length of the shader costs more than its arithmetic. In a street of shops the code of the other families alone costs 0.43 to 0.67 ms, doors and lobbies 0.23 to 0.32, sills 0.16 to 0.28, the wall around windows 0.21 to 0.24.
- `prepareWalls` in Node: median 0.3 ms per tile, 95 % of the tiles under 1.3 ms. The style table of all 51,203 buildings takes 0.2 s. Of 3.4 million openings in the packed city none crosses a wall top or a wall end, and 0.3 % reach up to 32 cm down behind the roof of a podium.

## Known gaps

- The shader misses its goal by 0.25 to 1 ms (see above).
- What lies behind a pane moves differently from the wall, and the G-buffer only holds the motion of the wall. Rooms can smear at speed.
- At night, lit shops more than about 50 m away look like plain white blocks, and the side walls of tall shops are lit too evenly.
- 9 % of the houses (2,495 of 27,234) show no front door: the wall towards the street is too narrow or too low for one, starts above the ground, or is missing. `src/city/tile.worker.ts` does not pass `{ fx, fz }` of `buildings.pack` as `faces`, so a corner house can get its door on the side street.
- Murals, ghost signs and "for sale" boards are missing. Teal shop fronts are too frequent, limestone is a little too yellow.
- Signs ask for open fonts by name and fall back to what the computer has. No sign fonts are shipped, so lettering looks different from one machine to the next.
- The sunlight in the albedo costs a shadow and a probe lookup per pixel. The G-buffer uses 3 of the 8 bits of its shading model; the other 5 could hold that share instead.
- `means()` was measured on rows of shops only. Tags on shutters, lit balcony ceilings and doors in cut-off corners have not been compared with photos.
