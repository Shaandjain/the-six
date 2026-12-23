# Credits: roads

Everything shipped for roads (ground, markings, decks and water in `public/city/tiles/` and `far`, the street network in `global.pack`) is our own geometry, computed from open data by the scripts in `tools/city/`. No photo, model or texture of a third party is included.

| Source | Used for | Licence |
|---|---|---|
| OpenStreetMap | streets, lanes, turn arrows, one-way rules, bridges, streetcar and railway tracks, crossings, paths, land use, water | Open Database License 1.0 (ODbL) |
| City of Toronto, Topographic Mapping: poles (39,000 surveyed points) | position and width of the streets, height of the ground | Open Government Licence - Toronto |
| City of Toronto, Traffic Signals and Pedestrian Crossovers | which intersections have signals, mid-block crossings | Open Government Licence - Toronto |
| City of Toronto, Property Boundaries and building outlines | sidewalks up to the lot line, yards, lanes | Open Government Licence - Toronto |
| City of Toronto, 3D Massing | height of the ground at the buildings | Open Government Licence - Toronto |
| Terrain Tiles by Mapzen / Tilezen (AWS Open Data) | rough shape of the land between the surveyed points | for Canada: Open Government Licence - Canada; global parts courtesy of the U.S. Geological Survey (SRTM, GMTED2010) and NOAA (ETOPO1) |

Text for the credits screen:
"Contains information licensed under the Open Government Licence - Toronto."
"Contains information licensed under the Open Government Licence - Canada."
"Contains data © OpenStreetMap contributors, available under the Open Database License (openstreetmap.org/copyright)."

Widths of 59 street sections, bridge dimensions and marking sizes come from the measurements in `docs/research/streetscape.md`, `street-kit.md` and `landmarks.md`, which name their sources. Photos were only looked at; they are not part of this repository.
