# Roads

This part of the compiler turns OpenStreetMap, the City's pole survey (39,000 points) and its lot lines into the street network, the height of the land, and the meshes of all ground, markings, decks and water. The step after it, the lane graph, is described in [world-data](world-data.md), and how the surfaces are drawn in [materials](materials.md).

## Files
| In `tools/city`, in the order of the build | Does | Writes in `.cache/stage` |
|---|---|---|
| `terrain.py fuse` | elevation model, poles and lowest building corners to bare ground | `roads/h0.npz` |
| `net.py`, `net_sections.py`, `terrain_profiles.py` | edges between real intersections on the City's survey, lanes, signals; measured widths, paver bands, asphalt tones, streetcar platforms; heights by sparse least squares (grade, curvature, 4.6 m clearance over streets) | `net.npz`, `net.json` |
| `terrain.py conform` | land bent to the finished streets: fields `h` (level of the curb top; the road is `h - 0.15 + crown`), `hp` (the same without underpasses), `hr` (railway bed) | `terrain.npz` |
| `ground_plan.py`, `ground_cover.py`, `ground_water.py` | outline of the pavement with corner fillets, crosswalks, stop lines, curb cuts; sidewalks, lots, parks; water levels | `roads/plan.pkl` |
| `decks.py`, `decks_build.py`, `decks_spans.py`, `decks_rail.py`, `decks_kit.py`; `marks.py`, `marks_shapes.py` | roads above the ground; girders, bents, railings; viaduct and trusses; railway; shapes they share; everything painted or set into the road | |
| `ground.py` | runs the plans, decks and markings above and compiles the tiles | `tiles/{ix}_{iz}.ground.npz` |
| `ground_check.py`, `net_preview.py`, `ground_lab.py` | checks, pictures from above, tiles for the lab page | |

```bash
P=.cache/venv/bin/python; heavy() { node tools/slot.mjs heavy -- $P -W ignore "$@"; }
heavy tools/city/terrain.py fuse                                    # only after new elevation, pole or massing data
heavy tools/city/net.py && heavy tools/city/terrain.py conform      # after changes to network, widths or heights, always both
heavy tools/city/ground.py all                                      # then the steps of world-data.md: graph, global, props, pack_city
$P tools/city/net_sections.py                                       # widths against measured ones
$P tools/city/ground_check.py core                                  # no holes, no overlaps, equal borders; `lanes core` follows every driving lane
$P tools/city/net_preview.py tiles out.png -1330,-20,-1190,120 8    # finished meshes from above; also map, view, and profile out.png "Bay Street"
$P tools/city/ground_lab.py -1536,-256,-1024,256 mass && node tools/shot.mjs "lab/roads.html?view=queen_spadina" out.png
```

`config.py` holds the play area, the tile grid, the street standards and the class list. An area is a name in its `WINDOWS` (`mini`, `core`, `all`, ...) or `x0,z0,x1,z1`. OSM is shifted 0.8 m south onto the City's survey (`config.OSM_SHIFT`) and then warped with its street. `lab/roads.html` shows tiles that `ground_lab.py` has written: `view=` one of ten intersections (list in `src/lab/roads.ts`), or `at=x,z,yaw[,height,tilt]` (degrees, 0 north, 90 west; `deck=1` stands on the bridge), or `cam=`; also `range=350`, `with=sky,gi,post`, `only=gv,mv`, `plain=1`, `mass=0`.

## Reading it from Python
```python
from net import Net; from terrain import Field
n = Net.load(); e = n.edges[i]     # e.p [k,3] xyz, e.name, e.cls, e.width, e.sections, e.a, e.b, e.pair, e.stop, e.layer, e.oneway
H = Field.load(); y = H(x, z)      # finished ground height, any array shape; streets are 0.15 m lower than H at the curb
```

## net.npz
| Array | Meaning |
|---|---|
| `node_pos` [N,3], `node_osm`, `node_deg`, `node_kind` | intersection centre, OSM id, number of streets; 0 intersection, 1 joint (name or class changes), 2 dead end, 3 only lanes and drives meet |
| `node_cluster`, `node_signal` | nodes with the same cluster are one physical intersection (divided streets have 2 to 4); index into `signals` of net.json, -1 none |
| `edge_a`, `edge_b`, `edge_cls`, `edge_layer`, `edge_deck`, `edge_oneway`, `edge_link`, `edge_limit` | end nodes; index into `CLS`; layer > 0 bridge, < 0 underpass; 1 on a structure with something below; one-way runs a -> b |
| `edge_width`, `edge_len`, `edge_name`, `edge_pair` | curb to curb, length, index into `names`, other carriageway of a divided street or -1 |
| `edge_stop` [E,2], `edge_lanes` [E,2], `edge_measured` | control where the edge meets a, b: 0 none, 1 stop sign, 2 yield, 3 signal; driving lanes a->b, b->a; how many of its curbs were measured from poles |
| `edge_ptr`, `pts` [P,3], `design` | centreline a -> b with a station every 4 m or less, y = road surface at the centre; height that the solver gave |
| `trk_ptr`, `trk_pts`, `trk_name`, `trk_service`, `old_ptr`, `old_pts` | streetcar tracks (middle of the track, on the road surface); tracks out of service |
| `rail_ptr`, `rail_pts`, `rail_layer`, `rail_service` | railway tracks: 0 main, 1 crossover, 2 siding, 3 yard, 4 spur |

## net.json
`names`, `classes`, `signals: [{px, kind: signal|crossover, main, side, x, z, cluster, edge, s}]` (cluster -1: mid-block on `edge` at arc length `s`), `platforms: [[edge, from, to, x0, x1, side where cars pass], ...]` (raised streetcar platforms in the road) and `edges[i]` with `sections`, `nodes` and `tags` (a few OSM tags such as `surface` and `maxheight`). `nodes: [[s, osm id]]` are crossings, stop signs and stops along the edge. `sections: [{s0, s1, marks, surface, strips: [[kind, dir, turn, x0, x1], ...]}]` run from arc length s0 to s1. Strips go from the left curb to the right curb looking a -> b, x relative to the centreline (left is negative). Kinds: `D` drive, `T` drive lane with a streetcar track in its middle, `B` bike, `b` painted buffer, `P` parking, `S` shoulder or platform. dir +1 = a -> b, -1 = b -> a, 0 = not divided by direction. `turn` is the OSM turn string (`left`, `through;right`, ...). `marks` 0 means no painted lines (local streets). `rev`, only on Jarvis Street, is the index of the reversible lane among the strips.

## Vertices
- Ground `gv/gi`: `mat` from `data/materials.json`, `extra` = edge | class << 8 | wheel << 16 | flags << 24 as in [materials](materials.md#vertex-data-of-the-ground). Class 255 is land that is no road. Curbs, gutters, sidewalks and the track slab have uv in the frame of the street (flag bit 6).
- Asphalt (`asphalt`, `asphalt_new`, `asphalt_patch`, `asphalt_highway` without flag bit 6) carries `uv` = (tone, wear) instead of a position: tone is the finished dry albedo of this street, 0.09 to 0.24, and wear goes from 0 fresh to 1 worn out.
- The paver band behind the curb has faces of its own with `mat` `paver`, `brick_dark` or `granite`, class 9 and flag bit 6. Its wheel byte is the City's paving code, an index into `STYLES` of `net_sections.py`.
- Decks `dv/di` use the same word; faces that cannot be driven on have class 255. `ev/ei` are the same decks as boxes for the distance. Water `wv/wi` has `mat` 0 lake, 1 harbour and slips, 2 river, 3 pool.
- Markings `mv/mi` (decal pass) lie on the ground with the normal up and are not lifted. Later triangles cover earlier ones, in the order patches, coloured surfaces and sleepers, lines, joints, rails, iron covers. `mat` is a plain material index and decides what uv means. `extra` is an rgba8 tint whose alpha is the strength of the paint (old streets are fainter).

| Marking `mat` | What | uv |
|---|---|---|
| `paint_white`, `paint_yellow` | lines, bars, arrows, symbols; green and red lanes by tint | metres: u along the line, v across it, 0 in the middle |
| `rail_steel` | streetcar rail, 0.11 m wide with its groove | u metres along, v -1..1 across, groove on the +v side |
| `steel`, `rust` | round cover (manhole, valve); square cover or catch-basin grate, bars along v | -1..1 across the disc or square |
| `asphalt_patch`, `asphalt_new` | crack sealant, tar seam along the track slab, utility cut; repair patch | metres |
| `concrete`, `wood`; `rubber`, `metal_dark`; `brick_dark` | railway sleepers; joints of bridge decks; tactile plates at curb ramps | metres |

## Known gaps
The packed city is older than `net.py`, `net_sections.py`, `terrain.py`, `ground_plan.py` and `decks.py`; `design`, `old_ptr` and `old_pts` appear with the next run. In it `tools/test/vehicle/lanes.mjs`, which follows every car lane over the finished mesh, finds 24 places where the road is missing or more than 35 cm off the lane, 135 steps of more than 10 cm (53 on streets) and 145 places with rails more than 4 cm off the road. Some of these steps are only cracks: at 34 places where a lane passes onto a bridge, road and deck are about 1 cm apart, for example on Spadina Avenue (-1265, 791) and Bloor Street East (1471, -1854), and a ray of the test can fall through. The worst real faults, as (x, z):

- Queen Street East from Victoria to Church (289 to 496, 53), Victoria Street from Queen to Adelaide, and the corners at Church and Richmond: tracks of a loop out of service were packed as railway rails. They hang 0.1 to 1.6 m above the road as far south as Richmond and up to 3.4 m at Adelaide, and most of them are solid. The current `net.py` lays such tracks into the pavement.
- Gardiner: the left lane of the westbound exit ramp drops 2.6 m within 4 m at (603, 947), and the outer eastbound lane 2.9 m at (790, 986). From there they run under the deck of the lane beside them, as far as (560, 946) and (880, 985). On the ramp a car crashes into that deck.
- In 24 car lanes a parapet, a beam or a wall of a bridge stands in the way. Eleven of them belong to the Gardiner, where ramps join it. Others are for example on King Street West (-3276, 403), Strachan Avenue (-2675, 596) and Lake Shore Boulevard East (1471 to 1494, 938 to 958). `src/physics/openings.json` takes them out of the collision world but not out of the picture, see [vehicle](vehicle.md). The wall across Old Brewery Lane (2204, 54) is solid.
- Bloor Street East, x 761 to 796: a hump of 1 m at the west end of the bridge over Mount Pleasant Road and a step of 0.4 m at the other end. The streetcar bed of the Queens Quay bridge at (-1068, 1333) has no mesh, so its tracks cross open water.
