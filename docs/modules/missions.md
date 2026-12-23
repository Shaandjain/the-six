# Missions

The 17 missions of the story, M01 to M17: what the player does in each, what is measured, and where the medals lie. How the mission runner works and how a mission is written is described in [game core](game-core.md).

## The missions
"After" is the number of finished missions that opens it. Times are minutes and seconds.

| | Title | After | What you do | What is measured | Gold / silver / bronze | Fails at |
|---|---|---|---|---|---|---|
| M01 | DOUBLE–DOUBLE | 0 | Six coffees from Bay and Front up Bay to One Bloor West. The tray cools from 82 °C toward -4 °C; more than 0.45 g for 0.3 s spills 5 % and costs 1.5 °C | temperature on arrival | 63 / 61 / 58.5 °C | below 8 °C or 20 % full |
| M02 | NEVILLE PARK (EVENTUALLY) | 2 | A school class rides the 501 streetcar. Bring it forms, 26 lunches and a teacher at the stops Spadina, Church and River, each time before the doors open | seconds ahead of the 501, three stops added | 150 / 110 / 0 | second miss, or passing open doors |
| M03 | BLOOR–SHUTTLE | 5 | The subway is closed: four passengers, one after the other, along Yonge between Bloor and Union. One records an interview, 45 s without horn, near miss or collision; one passes three sights, 5 s back for each below 40 km/h | time | 6:00 / 6:46 / 7:45 | 8:55 |
| M04 | FIVE–HOLE | 0 | A goalie from Moss Park to Bill Bolton Arena. Three sticks stand out 0.5 m on the right | time; all sticks lost: silver at most | 3:43 / 4:10 / 4:46 | 5:29 |
| M05 | ONE PLUS DEN | 0 | Four condo viewings. Read the parking signs and use the legal bay. The price falls from $519,900 by $250 a second; 12 s in a wrong bay cost $5,000 | asking price at the end | $461,000 / $453,000 / $444,000 | below $428,000 |
| M06 | EIREANN QUAY | 2 | A passenger to the ferry of the island airport within 3:21. His boarding pass is for the other airport: on to the train at Union within another 2:10 | time | 4:01 / 4:32 / 5:11 | gate or doors close |
| M07 | VAUGHAN METROPOLITAN COTTAGE | 8 | The Gardiner with 40 cones, each of which gives a second back, a traffic jam, then the Don Valley Parkway | time | 3:54 / 4:27 / 5:10 | 5:57 |
| M08 | GREEN BIN | 5 | A raccoon asleep in the car. Calm starts at 70 and rises by 3 a second at 40 to 60 km/h; it loses 8 a second above, 4 below, 15 for the horn or a collision, 10 for a near miss | calm | 80 / 60 / 35 | 0, or 6:30 |
| M09 | ST PATRICK | 8 | 18 soup dumplings from Broadview, chili oil on Spadina, then the staff door on Gerrard. One bursts per jolt over 0.6 g; the horn on University costs 10 s | dumplings left, within 5:10 / 5:50 / 6:40 | 18 / 15 / 10 | fewer than 6, or 7:00 |
| M10 | CHESTERFIELD | 5 | A loveseat on the wing, held by two straps. A rail above 30 km/h, a pothole, a jolt over 0.5 g or a collision costs 12 %, each second above 50 km/h 6 %. Holding the interact key while standing gives back 35 % in 3 s | time | 7:00 / 7:45 / 8:30 | 8:30, or straps at 0 |
| M11 | MAS CAMP | 8 | A feather headpiece that stands out 0.35 m on both sides. A touch costs 10 %, each second above 45 km/h 2 %, the streetcar lane 10 s | feathers left; gold only within 5:40 | 95 / 85 / 70 % | below 50 %, or 7:30 |
| M12 | WALL STREET (BAY) | 2 | Three takes of 30 s behind a camera van, 4 to 20 m away at 70 to 90 km/h, without the CN Tower or a streetcar in the picture | usable seconds | 75 / 60 / 45 | under 20 in all |
| M13 | NEXT YEAR | 8 | A parade of one car at 20 to 30 km/h (15 to 35 is allowed). Wave at people within 8 m | waves back | 40 / 25 / 12 | third strike: 5 s outside the band, or a red light |
| M14 | FLURRIES | 11 | Shauna to three stuck plows, on snow. The clock stands while she talks | time | 5:07 / 6:05 / 7:18 | 8:24 |
| M15 | LAST CAR | 11 | Get ahead of the 301 night car and stand at a stop when it opens its doors. Then wait for the next one: driving off costs 60 s | time to the first open doors | 1:50 / 2:08 / 2:43 | the 301 has left Dufferin |
| M16 | FORMERLY | 11 | Directions by shops that are gone, without line or arrow. A jolt over 0.35 g costs 5, a wrong turn 10 | points of 100 | 90 / 75 / 60 | below 40 |
| M17 | ARRIVALS | 14 | Three rides from Union to a tower at Wellesley and Bleecker: past four sights at 40 km/h or less (25 points each); without jolts over 0.35 g (100, less 5 per jolt); once at 120 km/h on Bay (50, and 50 more less 25 per touch) | points of 300 | 270 / 220 / 160 | a crash above 58 km/h |

Words and scenes come from the dossier, `docs/research/missions.md`. The medal limits are in the table `RULES` of `tools/missions/build.py`, which writes them to `data/missions/lines.json`; for M10 that table holds older times, which `m10.ts` overrides. The time limits of M09 are in `m09.ts`. With the driving preset "Sunday" the medal times are 15 % longer. After a retry from a checkpoint silver is the best medal.

## Files
| File in `src/game/missions` | Content |
|---|---|
| `m01.ts` to `m17.ts` | one mission each: constants, what is made for it, then `intro`, `outro` and `run` |
| `parts.ts` | `comfort` an event when the felt g passes a limit; `coffee` the cooling tray; `gauge` a value that rises and falls with the speed; `price` a falling asking price |
| `parts_world.ts` | `carry` a load on the car, `overhang` the width it adds, `bar` a stick or pole for its shape; `street` a street as a frame; `dress` props; `closure` a closed street; `person` `crowd` people; `bay` a painted box and the parking judge; `board` a sign drawn on a canvas, at most eight at a time; `haunt` fades it in when the car is near |
| `parts_cars.ts` | `tram` a streetcar on a timetable; `leader` somebody to follow, `follow` the seconds at the right distance; `Racer` rivals; `Tape` `ghost` record and replay of a run; `Actor` `Driver` any vehicle by hand |
| `parts_a.ts` | shared by M02, M03, M05, M06, M07: `par` `setPace` times by the metres really driven; `rails` `streetcar` `heed` `crossing`; `guide` `detour` `into` directions; `film` `titled` `resting` `cut` scenes; `crew` `rider` `swap` `stand` people who get in and out; `cargo` `carryOn` `trolleys`; `placard` `kiosk` `plates`; `curbside` `clearBays`; `cones` `jam` `flow`; `daylight` `night` |
| `parts_b.ts` | M08 to M12: `shots` `film` `raise` `mishap` cameras; `along` `side` `facing` `reads` `above` `onCar` `beyond` `stopAt` places; `wave` part of the traffic with green lights ahead, `circle` on the minimap; `scene` `nest` `closing` `act` `seat` `reader` sets and people; `patch` `sheet` `tube` `lathe` `pillow` with `of(kind, rough, extra)` shapes; `critter` `limb` `plumes` `shed` `costumes` figures |
| `parts_c.ts` | M13 to M17: `shots` `glance` `film` `still` cameras; `aim` a goal that moves; `chat` lines between the lines of the dossier; `readout` a bar with changing words; `sign` a canvas on a sheet, at most 12 alive; `cast` people with names and always the same face; `standing` `escort` `railcar` vehicles; `floor` `curb` ground and sidewalk; `softShoes` `softly` gentle pedals; `pilotLine` the line of the test pilot |
| `parts_b.surface.wgsl`, `parts_c.surface.wgsl` | cloth, paper, straps (`mission_stuff`), fur, plumes; hand-made things (`mission_made`), signs, remembered signs, snow on a street |

Without a renderer these tools draw nothing and everything still counts, so all rules can be tested in Node.

## View and test
- `node tools/test/missions_play.mjs M08 --style careful --city /city` plays a mission in a few seconds without a picture (`quick`, `fast`; `--talk` prints the lines; also `all`, `races`, `trials`).
- `lab/missions.html?id=M01&city=real&town=0` opens any mission in the engine; `auto=1&style=careful` lets the pilot drive, `modules=traffic,people,audio,props` adds what is left out otherwise.
- `lab/missions_a.html?m=M05&stage=2` opens M02, M03, M05, M06 and M07 at a checkpoint (`auto=careful|quick|fast` drives on, `scene=<name>` shows a dressed scene). `node tools/test/missions_a_film.mjs M06 --out <folder>` takes pictures of all scenes.
- `lab/missions_b.html?id=M11&leg=1&t=4` opens M08 to M12: `leg` drives to that stage first, `t` seconds into it. `eye=right,ahead,up,tr,ta,tu,fov&spot=start|end|car|own` puts the camera, `:curb` behind the spot counts metres from the right curb.
- `lab/missions_c.html?id=M17&at=stage 3+4` opens M13 to M17, here four seconds into stage 3; also `at=12` seconds, `at=lobby+2` after a line of the dossier, `at=end+5`. `eye=` places the camera in the car's frame, `from=` in the world.
- The last two take `city=test`, `hud=0`, `without=traffic,props`, `hour` and `weather`, and offer `mb` and `mc` in the console (`leg`, `until`, `look`). M01 and M04 have no page of their own.

## Knobs
The constants at the top of each file. Some that change how a mission feels:
- M02 `HOLD`, `RIVER` timetable of the 501. M03 `TALK`, `CREDIT`. M04 `DROP`. M05 `ASK`, `FLOOR`, `RATE`, `TICKET`. M06 `FERRY`, `TRAIN`. M07 `N`, `WAVE` the line of cones.
- M08 `NAP`, `LAW` radius of the circle on the minimap (leaving it has no effect); the gauge in `run` holds the rates. M09 `PAR`, `BREAK`, `FEWEST`. M10 `LIMIT`, `LOSS`, `CINCH`. M11 `PAR`, `LIMIT`, `FEWEST`, `WIDE`. M12 `TAKES` way and streetcar timetable per take, `SLOW`, `FAST`, `NEAR`, `FAR`.
- M13 `REACH`, `LO`, `HI`, `PATIENCE`. M14 `GRIP`, `WORKS` speed of a plow, `GIVEN` the abandoned cars. M15 `HALTS` timetable of the 301, `CRUISE`, `SHY`. M16 `JOLT`, `FEE`, `LOST`, `LEGS`. M17 `SLOW`, `FAST`, `JOLT`, `WRECK`, `HOME`, `WATER`, `SILL`.

## Things to know
- `honest(m)` in M13 to M17 sets the pace to 1 in the real city, because the router finds a detour nobody drives and would stretch the medal times.
- M14 writes the table `SURFACES` of the physics for the ground under the car in every frame and turns red lights green by shifting the signal's offset. Both are put back at the end.
- M16 and the second ride of M17 change the keys while they last: a short press is a gentle press. Sticks and triggers are left alone.
- The tower gets into a lens in M12 only when the van drives east on Front, so the second take goes the other way round.
- The small test city has no hills, no Union Station and no lake: M14 has no snow carpet there and M17 no scene at the water.

## Results of the test pilot
In the real city without traffic the pilot `quick` finishes all 17. It earns gold except in M01 (silver, 61.9 °C), M07 (bronze, 4:49 with all 40 cones, because it never drives faster than 108 km/h), M14 (silver, 5:11) and M17 (silver, 250 points). The pilot `careful`, at most 77 km/h, earns bronze or better in M01 to M06 and M08 to M16; there is no valid run of it for M07 and M17. In full traffic it finishes M01 in 9:42 to 11:30 without a medal.

Whole frames at 1280 x 720 with other programs on the GPU, so upper limits:

| Mission | Draws | Triangles | GPU ms | CPU ms | Where |
|---|---|---|---|---|---|
| M13 | 1383 | 638 k | 23.5 | 7.6 | end at City Hall |
| M15 | 324 | 204 k | 27 | 5 | Queen Street in rain |
| M16 | 1238 | 1.67 M | 37 | 21 | Yonge Street |
| M17 | 3472 | 758 k | 39.7 | 11.9 | balcony with the whole skyline |

## Known gaps
- Some rewards are announced after a mission but do not exist or cannot be used: errands (M01, M09), showcases (M02, M06), the two horns (M03, M04; the sounds are there, nothing selects them), the Carnival hour on the radio and the fireworks of M11, the photo filter of M12, the winter tires of M14, the radio track of M15.
- In full traffic the careful pilot finished M01 without a medal in all three test runs. The mission has not been watched to its results in the running game.
- M03, M05 and M06 leave little time to a keyboard driver who stays below 80 to 90 km/h. M09 and M16 are lost by braking hard, M10 when the straps are never tightened.
- M02 shows "Bronze 0 s" in the mission book and in its medal table, because its bronze limit is 0.
- Only the four missions in the table above have been measured for cost.
