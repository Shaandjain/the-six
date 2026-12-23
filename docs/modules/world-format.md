# City data format

This is the specification of the files in `public/city`, version 1: the contract between the Python compiler and the game. `tools/city/pack_city.py` writes them ([world-data](world-data.md)), and only `src/city/data.ts` and `src/city/tile.worker.ts` read them ([world-runtime](world-runtime.md)). `tools/city/packing.py` holds writers for every file, and `tools/city/check_pack.py <folder>` validates a finished city.

Containers are T6PK (`tools/pack.py`, `src/core/pack.ts`), compressed with gzip. Units are metres, seconds, radians and km/h. World axes: x grid east, y up (elevation minus 75 m), z grid south. Yaw 0 faces -z and positive yaw turns left, so yaw `a` looks along `(-sin a, -cos a)` in (x, z). Arrays that would be empty are left out. "CSR" means that `x_at` has n+1 entries and item i owns rows `x_at[i]` to `x_at[i+1]` of `x`.

The game loads `index.json`, `global.pack`, `buildings.pack` and `far.pack` once and the two files of a tile while driving; [Architecture, City data](../ARCHITECTURE.md#city-data) lists what each file is for. Hand-built [landmarks](landmarks.md) have a format of their own in `landmarks/`. `?city=x` reads `public/city_x/` instead. `?city=test` opens the small synthetic city of the tests in `public/city_test`, which has every kind of data. `tools/city/fake_city.py buildings` and then `tools/city/fake_city.py` write it, from the output of `extract_massing.py` ([world-data](world-data.md#making-the-city-again)).

## index.json
```json
{ "version": 1, "stamp": "20261222-183000", "tile": 256, "bounds": { "min": [-4608, -3840], "max": [3072, 2048] },
  "tiles": [{ "ix": -1, "iz": 1, "ymin": 9.8, "ymax": 291.2, "bytes": 912345, "lod": 141200 }],
  "propTypes": ["lamp_cobra", "lamp_cobra_double"], "spawn": { "pos": [-8.83, 5.11, 710.17], "yaw": -3.1276 } }
```
`stamp` changes with every build. `tiles` lists every tile that has at least one of the two files; `bytes` and `lod` are file sizes, 0 means no such file. `ymin` and `ymax` cover all geometry of the tile. `propTypes[i]` is the name from `data/props.json` behind type index i. `spawn` stands on a road and faces along its lane.

## tiles/{ix}_{iz}.pack
`meta = { ix, iz, ymin, ymax }`. Vertex arrays are u32 `[N*8]`, the 32-byte `world` vertex: x, y, z as f32 bits; octahedral normal snorm16x2; u, v as f32 bits; `mat`; `extra`. Index arrays are u32 `[T*3]`, counter-clockwise seen from outside. Coordinates are absolute. In wall arrays (`bv`, `cv`, `sv`, `fv`) the vertices of one wall follow each other and are never shared with another wall, because the facades module reads a wall as one run of equal `mat` and `extra`.

| Array | Type, shape | Content |
|---|---|---|
| `gv`, `gi` | u32 | ground, clipped to the tile box; every (x, z) inside the play area is covered exactly once. `extra`: [materials](materials.md#vertex-data-of-the-ground) |
| `mv`, `mi` | u32 | markings, rails, covers: decals that lie on the ground or on a deck. `uv` and `extra` per material: [roads](roads.md#vertices). `rail_steel` and the two paints also decide what `ground().tag` says |
| `dv`, `di` | u32 | decks, girders, bents, parapets, retaining walls, rail corridor. Deck surfaces that face up are clipped to the tile box. Triangles that carry a car or a person have a road class below 9 in `extra` (`pack_city.py` gives class 5 to sidewalks, medians and tram beds of bridges); the sides of curbs have 9, all others 255 |
| `bv`, `bi` | u32 | detailed buildings (LOD0): `mat` = building index, `extra` = [wall word](#wall-word) |
| `sb`, `sp`, `sn` | u32 [n], f32 [n,8], u32 [n] | storefronts: building index; x y z of the lower left corner seen from the street, wall direction dx dz (unit, pointing right), width, height, storefront class; string id in `buildings.pack` |
| `pt`, `pp`, `pv`, `pn` | u16 [n], f32 [n,4], u32 [n], u32 [n] | [props](#props) with a draw distance up to 450 m: type, place, seed, texts |
| `kp` | f32 [n,4] | off-street parking stalls (lots, driveways, lane pads): x y z yaw of the parked car. Parking on the street comes from lanes of kind 4 |

## lod/{ix}_{iz}.pack
| Array | Type, shape | Content |
|---|---|---|
| `cv`, `ci` | u32 | simple buildings (LOD1), attributes like `bv`. Also used for collision, shadows and the height clipmap, so the footprint at street level should match LOD0 within 0.2 m |
| `lv`, `li` | u32 | simple ground without curb steps and gutters, boundaries within 0.4 m, heights within 0.3 m (`packing.ground_lod` makes it from `gv`, `gi`) |
| `ev`, `ei` | u32 | decks for the distance: slabs, parapets and bents as boxes. Without them decks end at 450 m |
| `wv`, `wi` | u32 | water, `mat` = 0 lake, 1 harbour and slips, 2 river, 3 pool |
| `tt`, `tp` | u8 [n], f32 [n,5] | all trees, shrubs and flower beds: species index in `data/trees.json`; x y z, height, crown radius |
| `pt`, `pp`, `pv`, `pn` | | props with a draw distance above 450 m (`far` in `data/props.json`): lamps, poles, masts, gantries, boats |
| `wl`, `wk` | f32 [n,8], u8 [n] | wires: x y z yaw of the first pole foot and of the second. Kind 0 hydro line from pole to pole, 1 streetcar span wire across the street, 2 streetcar contact wire (both points are the wire itself), 3 service drop (the second point is the hook on the wall). A wire belongs to the tile of its first point |

### Props
`pp` is x y z yaw of the foot on the ground. Models face -z at yaw 0: signs and signal heads show their face that way, lamp and mast arms reach that way (over the road), benches, shelters, boxes and carts open that way. Long things (fences, barriers, dock rows) run along local x, centred. A signal head faces the traffic it stops. `pv` is a random seed, except for `signal_mast` and `signal_pole`: signal index (bits 0 to 15), vehicle group (16 to 19), pedestrian group (20 to 23), seed (24 to 31), where group 15 means none. So `pv = 0x052f0007` belongs to signal 7, has no vehicle group and pedestrian group 2. `pn` holds up to two string ids of `global.pack`, low and high half word, 0 for none: for `sign_street` the street parallel to local x and the one parallel to local z, for `signal_mast` the street name on the arm, for `sign_ttc` route numbers and stop name, for `gantry` its text.

## buildings.pack
`meta = { count, strings }` with `strings[0] = ""`. All arrays have length `count`, and the position in them is the building index that `mat` and `sb` hold.

| Array | Type | Content |
|---|---|---|
| `base`, `height` | f32 | y of the foot; height above it |
| `cx`, `cz`, `ax`, `az`, `ex`, `ez` | f32 | centre; main axis as a unit vector; half extents along the main axis and across it |
| `eave`, `plinth`, `gf`, `fh` | f32 | top of the wall at the roof edge above `base`; ground floor above the pavement; height of the ground floor; floor to floor. Storefronts, eaves and bays are modelled to these numbers, so a window grid has to use them |
| `fx`, `fz` | f32 | unit vector out of the front |
| `cls`, `era`, `wall` | u8 | building class, era and wall hint: indices into the lists of `data/building_classes.json` |
| `levels`, `hood` | u8 | storeys; neighbourhood in `global.pack`, 255 none |
| `seed`, `flags` | u32 | random seed; flag bits, see below |
| `name`, `street`, `num`, `year` | u32, u32, u16, u16 | string ids of the building's name and of the street it faces; street number; year built, 0 unknown |
| `row`, `cid` | u32 | buildings with the same `row` were put up together and share colour, style and trim (0xffffffff in the ring around the city); id in the City's 3D massing, 0 none, which the parts of a divided block share and by which landmarks hide buildings |

Flag bits: 0 corner, 1 main street, 2 replaced by a landmark, 3 has storefronts, 4 under construction, 5 outside the play area (centre more than 30 m beyond its outline), 6 attached (party wall), 7 heritage, 8 pitched roof, 9 front gable, 10 front bay, 11 chimney modelled, 12 parapet modelled, 13 mansard, 14 porch asked for (the kit places it), 15 front yard, 16 laneway, 17 balconies, 18 detailed source, 19 dormer modelled, 20 attached on the left, 21 attached on the right (seen from the street), 22 span: a footbridge or a roof on posts, whose `gf` is the height of its underside.

A building lives in the tile of its (`cx`, `cz`). Every record without bit 2 or 5 needs walls in `bv` and `cv` of that tile, because the distance is drawn from the records and a building without walls would vanish when the car gets near. The buildings of the ring around the city are ordinary records at the end of the table, with bit 5 and without walls in any tile. No wall may stand across a car lane between 0.5 and 3.4 m above it, in LOD0 or in LOD1. Example: record 812 is 55 Russett Avenue with `base` 38.93, `height` 9.76, `cx` -3994.57, `cz` -2216.96, `ex` 4.42, `ez` 7.97, `cls` 9, `levels` 2 and `era` 2. The facades module turns the records into the GPU struct `Building` of `src/render/structs.ts`.

### Wall word
This is `extra` of a wall vertex. `u` is metres along the wall from its left end seen from outside, `v` metres above `base`. A shop is a wall piece of its own (ground floor only, u from 0 to the width of the shop), and the wall above it is another one. On roofs u and v are metres in the plane of the roof, with v up the slope.

| Bits | Content |
|---|---|
| 0 to 11 | length of the wall in decimetres |
| 12 to 15 | kind: 0 plain, 1 street front, 2 visible flank, 3 party or blank wall, 4 roof, 5 parapet, 6 roof plant, 7 soffit |
| 16 to 19 | walls: storefront class 0 none, 1 shop, 2 restaurant, 3 bar, 4 cafe, 5 grocer, 6 bank, 7 pharmacy, 8 service, 9 gallery, 10 vacant, 11 lobby, 12 entertainment, 13 door to the flats, 14 loading, 15 entrance cut into the corner of a shop. Roofs: covering 0 as the walls, 1 shingle, 2 slate, 3 metal, 4 copper, 5 glass, 6 gravel, 7 membrane, 8 green |
| 20 to 31 | id of the wall inside the building |

## far.pack
`sv`, `si` (u32) hold the coarsest mesh of every building of 25 m or more inside the play area that no landmark replaces, sorted by tile, and `st` (i32 [m,4]) lists ix, iz, first index and index count per tile. A tile is hidden here while its LOD file is on screen. Lower buildings are drawn as boxes from their records. `fv`, `fi` are the ring of buildings around the city, `lv`, `li` the land (islands, shore, hills to the horizon) and `wv`, `wi` the lake outside the tiles, out to 20 km.

## global.pack
`meta = { version, strings, classes, H, map, pois, lines }`. `strings[0] = ""`, at most 65,535 entries. `classes` is `CLS` of `tools/city/config.py`. `H` f32 [h,w] with `meta.H = { x0, z0, step, w, h }` is the natural ground: `H[j,i]` lies at `(x0 + i*step, z0 + j*step)`, bridges are ignored, and under water it is 3 m below the surface. `landcls` u8 [h,w]: 0 water, 1 lawn, 2 road, 3 paved, 4 roof, 5 rail, 6 trees, 7 sand. The step is 8 m, and the grid reaches at least 256 m past the outermost tiles.

### Roads
One edge between two real intersections, for every street, ramp, lane and service road that cars can use.

| Array | Type, shape | Content |
|---|---|---|
| `node_pos`, `node_signal`, `node_ctrl` | f32 [N,3], i32 [N], u8 [N] | centre of the intersection; signal index, -1 none; 0 no control, 1 signals, 2 all-way stop, 3 stop on the minor street, 4 dead end or edge of the map |
| `edge_ab`, `edge_name`, `edge_cls` | u32 [E,2], u32 [E], u8 [E] | start and end node; string id; index into `classes` |
| `edge_limit`, `edge_width`, `edge_layer`, `edge_hood` | u8, f32, i8, u8 | km/h; curb to curb; 0 ground, 1 to 4 decks (a higher number lies higher), -1 below ground; neighbourhood, 255 none |
| `edge_lanes` | u8 [E,2] | car lanes a->b and b->a side by side at the widest place. `[0, 0]` = nobody drives here by himself: dead-end laneways and drives, stubs inside an intersection, streets that are closed right behind the last intersection |
| `edge_flags` | u16 [E] | bit 0 one-way a->b, 1 bridge, 2 tunnel or underpass, 3 streetcar, 4 bike lane, 5 parking left, 6 parking right, 7 closed to cars |
| `edge_pts_at`, `edge_pts` | u32 [E+1], f32 [P,3] | CSR centreline a->b at road level, denser on curves; first and last point are the node positions |

### Lanes
Polylines in driving direction. A lane on a street runs from the exit of one intersection to the entry of the next, and a connector carries traffic through the intersection. The end of a lane is the start of each successor within 5 cm, and their headings should agree within 10 degrees. A driving lane without a successor ends at the edge of the map or in front of a closure; parking lanes never have one.

| Array | Type, shape | Content |
|---|---|---|
| `lane_edge`, `lane_dir` | i32 [L], i8 [L] | road edge, -1 for connectors; 1 along a->b, -1 along b->a, 0 connector |
| `lane_kind`, `lane_turn`, `lane_limit` | u8 [L] | 0 car, 1 streetcar only, 2 mixed (cars on the tracks), 3 bike, 4 parking; for connectors 0 straight, 1 left, 2 right, 3 U-turn; km/h, for connectors a safe cornering speed |
| `lane_side` | i32 [L,2] | left and right neighbour in the same direction, -1 none |
| `lane_stop`, `lane_signal`, `lane_group` | f32 [L], i32 [L], u8 [L] | distance of the stop line from the end of the lane, -1 none; signal and group that control it, -1 none |
| `lane_pts_at`, `lane_pts` | u32 [L+1], f32 [Q,3] | CSR polyline, a point every 1 to 2 m in turns and every 20 m or less on straights |
| `lane_next_at`, `lane_next` | u32 [L+1], u32 [M] | CSR successors |

A parking lane is one unbroken stretch of curb where parking is legal; cars stand every 6.2 m along it. Streetcar lanes follow the middle of the track, loops and switches are successors like any other, and they may begin and end at a tunnel mouth. A left turn with `lane_signal` names the group of its protected left (kind 1): while that is green it has the right of way, otherwise it gives way to oncoming traffic. A streetcar piece that leaves its lane at a switch before the stop line has a `lane_stop` of its own.

### Signals
Time runs on `ctx.time`, and `t = (time - offset) mod cycle`. A group is green while t is inside [start, end), where start > end wraps around, then yellow for `yellow` seconds, else red. For pedestrians green is the walking figure and yellow the flashing hand with its countdown. `sig_pos` f32 [S,3] is the centre of the intersection, `sig_time` f32 [S,2] cycle and offset, `sig_groups_at`, `sig_groups` f32 [G,3] (CSR) green start, green end and yellow of each group, `sig_group_kind` u8 [G] 0 vehicles, 1 protected left, 2 pedestrians, 3 streetcar, 4 bikes (3 and 4 are not in use), and `sig_group_yaw` f32 [G] the travel direction of the approach (opposite approaches share a group: either one).

### Walking and transit
Straight segments, in which every bend is a node: `walk_pos` f32 [n,3], `walk_ab` u32 [m,2], `walk_kind` u8 (0 sidewalk, 1 crosswalk, 2 path, 3 square), `walk_width` f32, `walk_signal` i32 and `walk_group` u8 (pedestrian group of crosswalks with a signal), `walk_edge` i32 (road edge beside it or crossed, -1 none).

`meta.lines = [{ ref, name, kind, color }]` with the kinds streetcar, subway, rail and ferry. Streetcar lines also carry `runs: [[lane, lane, ...], ...]`, the lanes of one whole way in driving order, there and back. `track_line` u16 [T] with `track_at`, `track_pts` f32 [.,3] (CSR) are the lines on the map, several polylines per line. Stops: `stop_pos` f32 [K,4] x y z yaw (where a waiting person looks), `stop_name` and `stop_refs` u32 (a string such as "501 301"), `stop_kind` u8 (0 streetcar, 1 bus, 2 subway entrance, 3 GO, 4 ferry), `stop_lane` i32 and `stop_s` f32: lane and metres along it where the front of the vehicle stops, -1 none.

### Places and minimap
`meta.pois = [{ id, name, kind, pos, yaw, road, hood }]`. `pos` is a legal place for the car on the road beside it and `yaw` its driving direction. Kinds: landmark, hood, station, park, food, culture, sport, view, mission. Ids are lower-case with hyphens and never change once a mission uses them. `hood_name` u32 [k] with `hood_at`, `hood_pts` f32 [.,2] (CSR) are the polygons (x, z) of the neighbourhoods, not closed, without overlaps, together covering the play area. `region` f32 [r,2] is the outline of the play area.

`meta.map = { "unit": 0.25 }`: coordinates of the minimap are i16 (x, z) in that unit, all CSR. `mapb` building footprints; `mapa` areas with `mapa_kind` 0 water, 1 park, 2 rail land, 3 square or campus, 4 beach, +128 for a hole in the ring before it; `mapl` lines with `mapl_kind` 0 rail, 1 ferry, 2 path. Streets come from the road edges.
