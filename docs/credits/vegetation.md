# Credits: vegetation

Everything in `public/veg/` is our own work, computed by the scripts in `tools/vegetation/`: leaf and blossom pictures are drawn by `leaves.py`, trees are grown by `grow.ts`. No photo, scan, model or texture of a third party is included, and nothing was traced.

| Source | Used for | Licence |
|---|---|---|
| City of Toronto, Street Tree Data | species names, trunk diameters and positions of the trees (stored in the city tiles, not in `public/veg/`) | Open Government Licence - Toronto |
| OpenStreetMap (`natural=tree`, woods, parks) | trees and woods outside the City's inventory (stored in the city tiles) | Open Database License 1.0 (ODbL) |

Photos from Wikimedia Commons were only looked at to judge shapes and colours. They are not part of the game or of this repository.

Methods: space colonisation (Runions, Lane, Prusinkiewicz 2007) for branches, the pipe model for their thickness, octahedral impostors for distant trees. All code was written for this project.
