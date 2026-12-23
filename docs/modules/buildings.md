# Buildings

This part of the compiler turns the City's 3D massing, its topographic outlines and OpenStreetMap into the meshes, records and shop fronts of every building in the play area, and into a coarse ring of the city around it. The result is stage data, which `tools/city/pack_city.py` packs for the game (see [world data](world-data.md)). How the walls are drawn is described in [facades](facades.md).

## Stages
| Stage of `tools/city/buildings.py` | Does | Result in `.cache/stage` |
|---|---|---|
| `towers [fresh] [layer ...]` | reduces City Planning models with thousands of fins to stacked prisms | `bld/cp_<layer>.pkl` |
| `plan` | which buildings exist: models cut along OSM outlines, outlines cut along lots, true heights and terraces, missing towers, addresses, heritage, footbridges, passages | `bld/units.pkl` |
| `classes` | class, era, wall hint, rows, shops, flags; the final order is the global building index | `bld/plan.pkl`, `data/landmark_buildings.json` |
| `tiles core\|rest\|all\|<ix_iz,..> [2/6]` | LOD0, LOD1, skyline mesh, storefronts, anchors; `2/6` is the second of six shares | `bld/tiles`, `bld/rec` |
| `far` | the city beyond the play area | `bld/far_new.npz`, `bld/far_records.npz` |
| `records` | one row per building; publishes tiles, records and ring together, and only when every building has a mesh | `tiles/*.bld.npz`, `buildings.npz`, `bld/far.npz` |
| `lab [site\|ix_iz ...]` | tiles for the lab page | |

Stages chained with `+` run in a process each, so the memory of one is free before the next. The street network and the terrain ([roads](roads.md)) have to exist. A full run is `node tools/slot.mjs heavy -- .cache/venv/bin/python -W ignore tools/city/buildings.py plan + classes + tiles core 1/2 + tiles core 2/2`, then `tiles rest 1/3`, `2/3` and `3/3`, then `far + records + lab`. Without `pack_city.py` after it the game keeps the old buildings. On a new machine `buildings_fetch.py`, `extract_multipatch.py`, `extract_massing.py` and the stage `towers` come first.

## Files
All in `tools/city`, with the prefix `buildings`: `_plan` what exists, `_blocks` models into buildings, `_heights` true heights and hand-made towers, `_tower` models into prisms, `_roads` passages, `_spans` footbridges and roofs on posts, `_class` and `_mix` classes and the mix per area, `_streets` section tables, `_shape` house types, `_wings` and `_roofs` roofs, `_rows` party walls, `_mesh` geometry kernel, `_walls` wall kinds and shops, `_low` LOD1, `_far` ring, `_landmarks` ids of replaced buildings, `_tiles`, `_records` and `_lab` output, `_lib` inputs and helpers. `check_landmarks.py` tests that landmarks hide the buildings they replace. `slices.py` cuts a model into prisms for `fake_city.py` and the landmark lab page. Vocabulary: `data/building_classes.json` (append only).

## Look at it
`node tools/shot.mjs "lab/buildings.html?view=queen_west&mode=class" out.png` shows what the stage `lab` has written, with `mode=plaster|class|kind|uv|shops|walls|era|rows|roofs`, `lod=1`, `r=<tiles around>`, `far=1` (with the city beyond) or `far=2` (skyline meshes alone), `skin=facade`. Views are listed in `src/lab/buildings.ts`, `cam=x,y,z,tx,ty,tz` is free, and `photo=<id>` takes the camera of a reference photo in `data/views.json`. All but `skin` and `cam` change without a new page load, so put many pictures in one call.

## Knobs
- `buildings_heights.py`: `TRUE` (outlines that every source has too high), `WRONG` (OSM heights to ignore), `UNFINISHED` (towers going up), `HAND` (towers no source has). The massing also contains towers that are only planned, so a height from it that is more than 1.35 times that of the outline plus 3 m counts only where OpenStreetMap has a building of similar height. `buildings_mix.py`: `PINS` (class, era and wall of known buildings), `MIX` (shares per area), `SHOPPING` (shopping streets).
- `buildings_spans.py`: `SPANS`, one line per footbridge. `buildings_roads.py`: `CLEAR`, height of a passage. `buildings_streets.py` reads Table A, Table C and section 2.8 of `docs/research/streetscape.md`: height of the street wall, wall mix, shops, lot width per section. Change the table, not the code.

## Facts for other modules
`cid` is the City's massing id. Landmarks hide the buildings they replace by this id or by their footprint. `span` marks a footbridge or a roof on posts, and `gf` is then the height of its underside. Buildings with `under_construction` get their crane from the [props](props.md). `hood` in the stage file is the part of town used here; `pack_city.py` overwrites it. `hv/hi` in a tile is a skyline mesh of high buildings, coarser than their LOD1.

## Known gaps
- The packed buildings are older than most of these programs: heights, class mix, shops, passages, footbridges and the ring have changed since and take effect with the next full run. No packed building has the flag `span`, so a footbridge stands there as a solid block or is missing.
- 1,558 finished buildings at the edge of the map are not in the game: they lie in 43 tiles that do not touch the play area, and `pack_city.py` writes only tiles that do. A strip of up to 100 m is bare along about 6 of the 27 km of the outline, and the west side of Gwynne Avenue (-4085, 9 to 388) has no houses.
- 14 buildings stand across a street. Three belong to Union Station and are replaced by the landmark. The others are 571 Ontario Street, 507 King Street East, 18 St Thomas Street, Theatre Passe Muraille, garages on Parr Street and Afton Avenue, the Southcore Financial Centre and the GO concourse over York Street, and three buildings at Sackville Place. About 400 more stand across a laneway or a drive. `tools/test/vehicle/lanes.mjs` finds 1,055 places where a car 1.8 m wide meets a building, 9 of them on streets.
- The LOD1 mesh of 592 Queen Street West (building 23534, 12 m high) has stray triangles up to 98 m, that of 360 Queen Street West (30410, 14 m) up to 39 m. They show from 450 m to 1.5 km. 724 buildings have a LOD1 outline more than 0.4 m off LOD0, and the walls of 40 buildings on slopes reach 6 to 23 m below their base, hidden by the ground.
