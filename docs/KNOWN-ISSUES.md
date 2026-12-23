# Known issues

State of 23 December 2026, the first playable version. Places are game coordinates in metres (x, z), see [ARCHITECTURE.md](ARCHITECTURE.md). Each [module page](modules) ends with the gaps of its module.

## Unfinished

- The car body is simpler than the cabin and the wing: the rear bumper is wavy, and lamps, wheels and vents lack detail. Finer parts are started in `tools/car/parts/`.
- Eight errands (`data/missions/events.json`) and six [showcases](research/missions.md#showcases-you-against-something-else-bronze-is-always-the-opponents-time) are written down, but the code to play them does not exist yet. Some rewards of missions are announced and then do nothing, see [missions](modules/missions.md#known-gaps).

## Driving and missions

- Queen Street East between Victoria and Church Street (x 280 to 500, z 53): rails of a disused streetcar loop hang up to 1.6 m above the road and are solid. The car gets stuck there in both directions, also on Victoria Street and Church Street where they cross Queen.
- Missions 3, 5 and 6 leave little time for somebody on a keyboard who stays below 80 to 90 km/h. Missions 9 and 16 fail when you brake hard, mission 10 when you never tighten the straps.
- The medal table of mission 2 shows "Bronze 0 s".
- Gardiner: the left lane of the westbound exit ramp drops 2.6 m at (603, 947) and throws the car into a spin, the outer eastbound lane drops 2.9 m at (790, 986).
- Bloor Street East: a hump of 1 m and a step of 0.4 m at the ends of the bridge over Mount Pleasant Road throw the car (x 761 to 809, z -2016).
- At nine places on streets a building stands so far out that the car hits it. In laneways and drives there are about a thousand such places.

## Traffic

- One of five simulated 25-minute drives ended with ten cars that had stood for more than two minutes, on Queen Street West near (-1200, -434).
- At 70 junctions two opposite lanes come closer than 1.9 m.

## Picture

- In the title shot of mission 1 a passer-by can cover the car.
- The signal on the near side of a junction can show the light of the cross street: at Bay and Queen (-9, 72) and (1, 60), at (1449, -1826), (2291, -867) and (2310, -893).
- Lamp posts and sparks leave faint trails when the camera moves fast. The car's shadow has a ragged edge at noon.
- Ramp parapets that cross a lane and light poles that stand in a ramp, in several places on the Gardiner. The median barrier is missing near x -2530.
- Along about 6 of the 27 km of the map's edge a strip of up to 100 m has no buildings.
- The streetcar tracks on the Queens Quay bridge at (-1068, 1333) cross open water.
- From 450 m to 1.5 km away, 360 and 592 Queen Street West show stray triangles up to 98 m high.
- Some shop signs on Yonge Street are hard to read at night, and one street sign on Queens Quay is blank.

## Not tested yet

Windows and Linux, a gamepad, Yonge and Dundas at night, the Annex in the morning, Spadina at 17:30, the Gardiner in full traffic, and the loudness of the sounds against each other.
