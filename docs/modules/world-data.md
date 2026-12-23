# World data

This is the compiler side of the city: Python programs in `tools/city` turn open data into `public/city`, whose files are specified in [world-format](world-format.md). This page covers the order of the whole chain and its last part, which makes the lane graph, signals, places, street furniture and the packs. Streets, terrain and bridges are described in [roads](roads.md), buildings in [buildings](buildings.md), hand-built landmarks in [landmarks](landmarks.md).

`lab/city.html?at=king-bathurst` shows the result at any POI id or at `at=x,z,yaw`, and `show=lanes,walks,signals,props,stops,pois,roads,tiles` draws the data over the picture.

## Making the city again
Downloads are expected in `.cache/raw`. Files between the steps go to `.cache/stage`, or to the folder named in `CITY_STAGE` for a trial build. The data sets and their licences are listed in [credits](../credits).

| In `.cache/raw` | Content | Fetched with |
|---|---|---|
| `osm/{roads,rail,nodes,land,buildings}.json` | OpenStreetMap as Overpass JSON | `tools/city/overpass.sh <file> <query>` |
| `city/bld/` | the City's building outlines, lot lines, addresses, heritage register | `tools/city/buildings_fetch.py` |
| `city/mp/` | the City's 3D massing (multipatch) | by hand; `tools/city/extract_multipatch.py <layer> ...` then writes `.cache/stage/mp` (macOS only) |
| `city/massing/` | the same massing as a shapefile, for the ring around the city | by hand; `tools/city/extract_massing.py` then writes `massing_region.npz` and `massing_far.npz` in `.cache/stage` |
| `city/{poles,trees}.csv`, `city/{signals,crossovers}.geojson` | the City's pole survey, street trees, signals, pedestrian crossovers | by hand |
| `terrain/14_{x}_{y}.png`, `terrain/list.txt` | elevation tiles of zoom 14 | by hand |

```bash
python3.12 -m venv .cache/venv && .cache/venv/bin/pip install -r tools/requirements.txt
heavy() { node tools/slot.mjs heavy -- .cache/venv/bin/python -W ignore "$@"; }   # large jobs take turns
# first streets and ground (roads.md), then buildings (buildings.md), then:
heavy tools/city/graph.py                     # lanes, signals, parking, sidewalks, transit     40 to 120 s
heavy tools/city/global.py                    # land classes, terrain, neighbourhoods, minimap  40 s
heavy tools/city/props.py                     # street furniture, trees, wires, stalls          60 to 100 s
heavy tools/city/pack_city.py all             # everything into public/city                     60 s
heavy tools/city/check_pack.py public/city    # validator, exit code 1 on errors                20 s
heavy tools/city/world_preview.py out.png Queen/Spadina:60 12 lanes,signals,props     # graph and props from above, without the engine
```

`pack_city.py` takes an area: `core` (the default), `all`, another window of `config.WINDOWS`, `x0,z0,x1,z1` or tiles such as `0_1,0_2`. It rewrites only tiles whose inputs changed, unless `force` follows, and leaves everything outside the area as it is. `props.py` always does the whole city. Both must work from the same `graph.npz`, because signal numbers follow the order of the intersections and the masts carry them. After packing, `node tools/test/vehicle/openings.mjs` finds the walls that stand across a lane and writes the ways through them for the collision world ([vehicle](vehicle.md)).

| After a change of | run |
|---|---|
| `net.npz`, `terrain.npz` or `roads/plan.pkl` in `.cache/stage` | graph, props, pack |
| `config.REGION` | everything |
| ground tiles, building tiles or `buildings.npz` | props if walls or curbs moved, then pack |
| `public/props/props.pack` | props, pack: a seed picks the variant of a model, and which one it picks depends on the pack |

## Files
| In `tools/city` | Does |
|---|---|
| `graph.py`, `world_roads.py`, `world_lanes.py` | road graph, shape of every intersection, lanes, movements, rails |
| `world_signals.py`, `world_walk.py`, `world_transit.py`, `world_park.py` | signal plans and green waves; sidewalks and crosswalks; streetcar lines and stops; parking lanes and hydrants |
| `world_curb.py` | which curb lanes are taken by works, patios and food trucks; used by graph and props alike |
| `global.py`, `world_places.py` | terrain grid, neighbourhoods, minimap, POIs (101 curated ones, stations, neighbourhood centres and `data/missions/places.json`) |
| `props.py` | order of the placement: signals, poles and wires, works, signs, furniture, expressway, mapped trees, yards, planted trees, life |
| `world_place.py`, `world_common.py` | `Kit.put` and its tests against pavement, lanes, walls and everything already there, `Curbs` (the curb line as samples); shared paths, curves and heights |
| `world_poles.py`, `world_signs.py`, `world_furniture.py`, `world_works.py`, `world_highway.py`, `world_yards.py`, `world_green.py` | the parts |
| `world_table.py` | Tables B and C of [streetscape](../research/streetscape.md), and the comparison that `props.py` prints at the end |
| `pack_city.py`, `packing.py`, `check_pack.py` | puts everything on the finished mesh and writes the packs; writers for every file; validator |

| Part | Source |
|---|---|
| lanes, turns, arrows | strips of `net.json`, OSM `turn:lanes`, one-way tags; streetcar lanes lie exactly on the rails |
| signals | 456 intersections of the City's list; cycle of 90 s (100 or 120 s where the greens would not fit, which happens nowhere at present), protected lefts where there is a left lane and traffic for it, head start for pedestrians, offsets tuned so that 74 % of the platoons arrive on green (45 % without) |
| parking | 3,864 curb lanes with about 21,000 places, clear of hydrants, stops, corners and driveways |
| transit | streetcar lines 501, 503, 504, 505, 506, 509, 510 and 511 with their stops, subway lines 1 and 2, bus stops with route numbers |
| poles, lamps, trees | the City's pole survey, gaps filled at the spacing of Table B; the City's tree inventory with species and trunk size, OSM trees, then woods, parks and yards |
| furniture | OSM points first, then rules: spacing per street class, corners, stops, shopping strips |

## Conventions beyond the format
- Streetcar lanes may begin and end at tunnel mouths (Queens Quay east of Bay, Spadina at Bloor, St Clair West). Whoever moves streetcars has to add and remove them there, as at the edge of the map.
- Solid things keep a distance from the middle of a lane: 1.6 m on streets, 1.35 m on the paths through an intersection, 2.2 m on expressways and ramps, 1.1 m on laneways and drives (`Driven` in `world_place.py`).
- Queen Street between Bay and Victoria is closed for the subway works. Its roads are in the graph with flag bit 7 and no lanes, and hoarding, plates and machines stand on the pavement.
- Streets that leave the map end behind jersey barriers and a road-closed sign. Lanes stop 11.8 m in front of them and have no successor.
- The packer puts props, trees, wire feet, lanes, walks and stops on the mesh below them: a surface within 2.5 m, else the ground up to 9 m away, else the thing is left out. Boats, billboards, expressway lamps and gantries keep the height of the placement. Sidewalks, medians and tram beds of bridges get road class 5, so that they carry cars and people. Paint more than 12 cm off the surface is dropped.

## What is in public/city
All 545 tiles of `config.REGION`, 285 MB for the full tiles and 84 MB for the LOD tiles, plus 10 MB `global.pack`, 8 MB `far.pack` and 2.5 MB `buildings.pack`. The heaviest tile has 68,000 triangles. The graph has 6,067 nodes, 7,929 edges, 44,359 lanes (1,207 km for cars, 884 km of it on streets and the rest through intersections), 92,681 walk segments, 806 stops and 375 POIs. There are 51,203 buildings (44,389 in the tiles, 5,256 in the ring around the city, 1,558 that [no file draws](buildings.md#known-gaps)), 23,981 storefronts (13,041 shops, 9,903 lobbies, the rest doors to flats and corner entrances), 136,496 props, 63,303 trees, 16,914 shrubs and flower beds, 22,318 wires and 30,476 off-street parking stalls. On the main streets the placement reaches 0.96 of the lamps, 0.85 of the poles and 1.06 of the trees in Table B.

## Known gaps
- The packed city is older than the programs. A full run is due and will bring fewer kinks and sharp bends in the lanes (the validator counts 290 and 99), no turns across a curb, no lanes on streets that close right behind the last intersection, no trees in the asphalt of parking lots, street trees of 8 to 13 m instead of 20 m in the pits of main streets, no second pole beside a lamp at streetcar corners and no wires under 2 m. Its effects on streets and buildings are listed on their pages.
- `check_pack.py` reports 14 buildings across a street, walls far outside the height of their building (both under [buildings](buildings.md#known-gaps)) and 5 lane points without a surface, which lie in cracks at the ends of bridges ([roads](roads.md#known-gaps)).
- Six lanes obey a signal group of another direction: Parliament Street at Bloor (1437, -1818) and Eireann Quay at (-1815, 1411). The last placement found no room for 25 signal masts and 50 signal poles.
- `tools/test/vehicle/lanes.mjs` finds furniture in car lanes at 57 places, 46 of them on streets, all barriers of closures at the edge of the map that stand right behind an intersection. No tree, expressway lamp or work zone stands in a lane, but 1,210 trees stand in the asphalt of parking lots and 33 in that of laneways. One construction fence floats at (1884, 1173).
- On the bridges of Bathurst Street, Spadina Avenue and Dufferin Street most lamps stand on the ground 1.4 to 8.7 m below the road.
- On dead-end streets narrower than a U-turn, 15 turning paths leave the pavement by 1 to 3 m. Four car lanes end inside the city without a successor: Huntley Street (798, -1618), Lake Shore Boulevard East (1949, 1100), Jenoves Place (844, 583) and Ratna Lane (2039, -478). At the edge of the map nothing stops a car between two streets.
- The Overpass queries and the downloads marked "by hand" are not recorded in a script.
