# Views

Real photos of downtown Toronto with solved camera positions, and the tools that render the game from the same spot, with the same lens, date and hour, and lay the two side by side. The comparison shows a wrong height, a missing building, a road that is too blue or a shade that is too dark, and gives numbers for light and colour.

`data/views.json` holds 66 views. 40 of them are solved photos, all taken by day: 34 crops from Panoramax panoramas and 6 ordinary photos from Wikimedia Commons. The other 26 are viewpoints in driving lanes (`exact: false`), written by hand in `tools/views/viewpoints.json`, 12 with the tag `drive` and 14 with the tag `reserve`. Their photos were taken nearby (four have none), their height comes from the game's own road, and `marks` names the landmarks that must be visible there. Angles are in radians, positions in metres of the [world frame](../ARCHITECTURE.md#world-conventions), `eye` is the height of the lens above the ground, `env` corrects the weather preset.

The photos are not in the repository. `source` links to the original of a solved view, section 12 of the [streetscape dossier](../research/streetscape.md) lists those of the lanes. A solved view cannot be compared without its photo. A lane can: its sheet then shows only the render and the marks.

## Comparing
```
node tools/views/compare.mjs --list                         # ids, titles, tags
node tools/views/compare.mjs bay-king-north                 # one sheet: photo, render, half and half, table
node tools/views/compare.mjs elevated king-west+fall        # tags; + means both
node tools/views/compare.mjs                                # every view except those tagged reserve
node tools/views/compare.mjs canyon --url "without=gi"      # leave modules out, for a before and after
node tools/views/compare.mjs annex --set "hour=20.5&weather=rain"    # the same places in other light
```
The dev server has to run. Every view gives a sheet `<id>.jpg` and the bare `<id>_render.jpg`, every run an `index.jpg`, `stats.json` and `run.json`. The tool prints the average per surface and the folder, which `--out <dir>` changes. `--empty` leaves traffic and people out. `--ev game` keeps the game's own exposure, which is otherwise matched to the photo; the difference is printed. `--page lab/town.html` renders the grey massing instead of the city, to check a pose; its model is made by `tools/lab/testbed.py`. `tools/views/sheet.py <dir>/run.json` lays the sheets out again without the GPU.

`http://localhost:5199/lab/views.html?id=bay-king-north` shows photo and city on top of each other: wipe with the mouse, left and right change the view, up and down the exposure, Space shows the photo alone, B blinks, L shows the label map. `lab/buildings.html?photo=<id>` puts the camera of the buildings page in the same spot.

In the table, exposure and white balance are taken out first, because they belong to the camera, and printed below it. What remains is one surface against the others in the same picture: `-0.6 stops too dark` on "road, shade" means that shaded asphalt is darker against the walls and the sky than it was in reality. A single view can mislead (a parked truck, a wet patch), so judge by the average of about ten.

## Files
| File | Job |
|---|---|
| `tools/views/compare.mjs`, `sheet.py` | render the views; write sheets, `stats.json` and the summary |
| `src/lab/views_stage.ts` | puts camera, clock and weather where the photo was taken, on any page, and holds the city still. The player's car waits 25 m behind the lens |
| `lab/views.html`, `src/lab/views.ts` | photo and city on top of each other |
| `tools/views/shots.json` | workbook of 133 shots: source, start values, light, tags, pose, `fit`, and `ok` once a person has accepted the overlay |
| `tools/views/pose.py` | all steps from a photo to a view; every command is described at the top of the file |
| `tools/views/solve.py`, `geom.py`, `raster.c`, `photo.py` | the solver, the City massing as it sees it, a small z-buffer (compiled with `cc` on first use), picture helpers |
| `tools/views/masks.py`, `sun.py` | label maps: sky, and facades, road and sidewalk, each in sun and shade |
| `tools/views/fetch.py` | records of candidate photos from Panoramax, KartaView and Wikimedia Commons |

## Adding a photo
```
.cache/venv/bin/python tools/views/fetch.py file "File:Name.jpg"          # source record: author, licence, lens, time, position. For panoramas: fetch.py panoramax
.cache/venv/bin/python tools/views/pose.py add my-view "commons:File:Name.jpg" 'title="Queen Street at John"' 'tags=["queen-west"]'
.cache/venv/bin/python tools/views/pose.py solve my-view --fresh          # find the pose, draw the massing over the photo
.cache/venv/bin/python tools/views/pose.py accept my-view:cloudy          # the overlay is good; hour, season and weather become tags
.cache/venv/bin/python tools/views/pose.py export                         # photos, label maps, data/views.json
```
In the overlay red is the skyline, green one building in front of another, blue a corner and pink the foot of a wall. When the lines do not sit on the photo, `pick my-view --crop x,y,w,h` prints numbered corners of the massing; about six of them, written into `picks` of the workbook, give the solver a start. Solving and exporting read the massing and the ground (`mp/`, `roads/h0.npz`) that the [city compiler](world-data.md) leaves in `.cache/stage`. `export` downloads the photos of accepted shots that are missing. On a new machine it therefore restores the solved photos, once `fetch.py` has collected their source records.

GPS and compass only say where to start. Vertical lines give the tilt, the street grid gives the heading, then the position is searched on a half-metre grid and refined against the visible edges of the massing. The skyline counts most, and every building has one vote, because single buildings in the massing are off by a quarter to half a metre. Of a panorama all 360 degrees are used. Two figures in `fit` tell how good a pose is: `off_pct`, how far the massing sits off the photo in per cent of its width (0.2 to 1.4 in the exported views), and `split_pct`, how much the pose changes when it is solved from two different halves of the buildings (0.05 to 2.3).

## Knobs and cost
- Workbook, `start`: `reach` metres searched around the start (8, then 16; 28 for photos from Commons), `s_gps` how far the start may be off (8; 20 for Commons), `span` degrees around the compass heading (32; 180 when the direction is unknown), `f35`, `fovx` or `pxmm` (pixels per millimetre of the sensor) for the lens.
- Workbook, picture: `look` [yaw, pitch, lens width in degrees, w, h] is the crop taken from a panorama, `ignore` polygons without buildings in an ordinary photo, `sky` {dark, warm} for dusk and night, `skip` buildings of the massing that are gone, `env` weather corrections, `nosun` when a cloud covers the sun.
- `solve.py`: `NOISE` (0.25 m, scatter of the massing from house to house), `KIND_W` (weights of skyline, overlap, corner, wall foot).
- `compare.mjs`: `--run` seconds of city life before the picture is frozen (6), `--still` frames to settle (90), `--size` long side of the picture (1280). Cars within 7 m and people within 5 m of the lens are removed first.
- On a machine shared with other work a comparison took 8 to 18 s until the game stood, then 8 to 13 s per view, or 2 to 6 s with `--empty --ev game`. Half of 90 logged solves took less than a minute, the longest seven and a half; a panorama needs 1.3 GB of memory. Export takes about 11 s per changed view.

## Known gaps
- No solved photo in `data/views.json` shows night, dusk, snow, a laneway, the Gardiner, Yonge and Dundas, Kensington Avenue or the Distillery. Of the 133 shots 43 are accepted, three of them not exported yet, 57 have a pose that waits for `accept`, among them a wet night and a snow scene, and 33 have no pose.
- Trees and scaffolding defeat the solver in some panoramas: `front-church-east` fits no better than chance (`gain` about 0 in `fit`), and the pose of `esplanade-east` depends on which buildings are used (`split_pct` 18). They need another frame or hand picks.
- `front-portland-south`: the copper-coloured building on the left is newer than the City massing, the game shows a lawn there.
- `lab/views.html` has not been tested in a browser.
