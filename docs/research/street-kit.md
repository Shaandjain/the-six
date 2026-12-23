# Street kit: Toronto signals, signs, markings, furniture, vehicles, people, animals
For the props, roads, traffic, vehicles, people and UI modules. Area: Dufferin to Broadview, lake to Bloor/Davenport. State of the city: 2025 to December 2026.

**Conventions.** Metres unless a cell says mm. Signs W × H, vehicles L × W × H, furniture W × D × H. Heights above the surface the thing stands on. Colours are base colours (hex sRGB, linear in section 2). Marks: [C] City of Toronto drawing, specification or web page; [O] Ontario Traffic Manual (OTM); [W] Wikipedia or another web page; [P] seen or measured by me on a photo (section 19); [D] counted by me in the City and OpenStreetMap files under `.cache/raw`, inside the project region of 33.6 km²; [K] general knowledge, not looked up; (est.) estimate, about ±15 % unless noted. Names in `code` are entries of `data/props.json`; section 18 maps all of them and lists corrections.

**Who needs what.** Signals 3, 6.1; roads 5.2, 7, 8; props 4, 6, 9, 10, 11, 17, 18; vehicles and traffic 12, 3.5; people 13; animals 14; materials 2, 15; placement 16, 17.
**Contents.** 1 recognition list, 2 palette and light, 3 traffic signals, 4 poles, lamps, hydro wires, 5 streetcar overhead and track, 6 signs, 7 road markings, 8 curbs, sidewalks, ironwork, 9 street furniture, 10 construction, 11 vendors, patios, billboards, 12 vehicles, 13 pedestrians, 14 animals, 15 wear, dirt, winter, 16 dressing by district, 17 spacing and density, 18 registry map, 19 photos, 20 sources, 21 gaps.
## 1. What makes it read as Toronto (check every screenshot against this)
1. Signals are yellow in front **and** behind: housing, visor outsides and backboard. They hang from curved bare-aluminium arms on the **far** side of the junction, two poles on most corners. On most heads the red lens is 300 mm and amber and green are 200 mm. Pedestrian heads look black from the front and carry a countdown. Transit heads are all black.
2. The sky over Queen, King, College, Dundas, Spadina and Bathurst is a web of wires: contact wires at about 5.5 m, a span wire about every 30 m, dense junction webs, plus hydro and telecom bundles on leaning wood poles.
3. A pale concrete slab, 5.735 m wide with four grooved rails, runs down the middle of streetcar streets between darker, patched asphalt curb lanes.
4. Streetcars are 30.2 m long, red, white and black, five modules, doors on the right side only.
5. Two generations of street-name signs stand side by side: blue band on a white or aluminium arched blade (since 2007) and white plates with a black rim, acorn finial and house-number tab (before 2007).
6. Old-city streets are lit by a bell-hood lamp with a clear glass teardrop on an S-curved arm, not by plain cobra heads.
7. Fire hydrants are yellow (older ones with a black lower sleeve), never red. Bike stands are a post with a ring. Bike Share is orange. Letter boxes are red with a postal-code collage.
8. Construction is everywhere: drums banded **black and orange**, orange diamonds, painted plywood hoarding, mesh fence, steel plates, tower cranes.
9. Nine out of ten signalized crosswalks are ladders [D]: 0.60 m bars, 0.60 m gaps, between two 0.10 m lines. Centre lines are single yellow, 0.10 m.
10. Transit stops are a slim blade with a red cap; shelters have an arched pale-green glass roof on curved grey ribs.
11. Regulatory signs are white rectangles with black text. No-stopping is a black octagon in a red slashed ring. Sign posts are 45 to 50 mm perforated square steel tube set straight into the sidewalk.
12. Traffic is white, grey and black, more SUVs than sedans, with white plates and blue characters front and rear. Beck taxis are orange with teal hood, roof and trunk.
13. Everything is worn: paint 15 to 40 % gone, tar snakes, utility cuts, stickers and tags on every pole, box and cabinet, leaning posts.
14. Black squirrels, pigeons, ring-billed gulls and Canada geese by day, raccoons at night.
15. Things that must **not** be there: speed cameras (ended 14 November 2025 [C]), Gardiner exit 157 (closed 2021 [W]), European near-side signals, white-orange drums, the old CLRV streetcars in regular service [K].
## 2. Palette and light
How the values were made: median of photo pixels, referenced to white paint or white livery in the same light, then rounded to a plausible base colour (no channel above 0.85). Hue ratios are good to about ±5 %, absolute level to about ±25 %. Metals (M = 1) list the reflectance colour. R = roughness when clean and dry.

| Name | hex | linear RGB | R | M | Use, variants |
|---|---|---|---|---|---|
| signal yellow | #E9A11E | 0.815 0.356 0.013 | .45 | 0 | housings, visor outsides, both faces of backboards (Fed Std 595a 33538 [C]); matt and slightly paler (#D9A640) after 10 years |
| signal black | #101112 | 0.005 0.006 0.006 | .7 | 0 | visor insides, pedestrian doors and visors, transit heads |
| sign blue | #064A8C | 0.002 0.068 0.262 | .4 | 0 | street-name band (Pantone 647 [C]); mast-arm signs in sun go to #0037A5 |
| sign white | #DEDEDA | 0.730 0.730 0.701 | .4 | 0 | white sheeting and painted blades |
| stop red | #CC0A20 | 0.604 0.003 0.014 | .4 | 0 | stop, do-not-enter, prohibition rings, TTC blade cap |
| sign black | #141414 | 0.007 0.007 0.007 | .5 | 0 | legends, tabs, one-way |
| warning yellow | #EBB01C | 0.831 0.434 0.012 | .4 | 0 | diamond warning signs, hazard boards |
| school yellow-green | #B9E62A | 0.485 0.791 0.023 | .4 | 0 | school zone pentagon (fluorescent) |
| work orange | #ED5A1E | 0.847 0.102 0.013 | .45 | 0 | TC signs, cones (fluorescent) |
| expressway green, old / new | #00664C / #087C54 | 0.000 0.133 0.072 / 0.002 0.202 0.089 | .4 | 0 | Gardiner and old DVP panels / newer DVP panels (exit numbers were added in April 2017 [W]) |
| exit panel amber | #E39412 | 0.768 0.296 0.006 | .4 | 0 | bottom EXIT panel, black text |
| tourist blue | #0B4AA0 | 0.003 0.068 0.352 | .4 | 0 | attraction and service panels, hospital H |
| sign back aluminium | #B9BABC | 0.485 0.491 0.503 | .45 | 1 | bare backs, brushed branded blades |
| galvanized steel, as metal / as paint | #A3A7AA / #8A8F92 | 0.366 0.386 0.402 / 0.254 0.275 0.287 | .5 / .6 | 1 / 0 | lamp and signal poles, posts, davits; spangle 10 to 30 mm, ±8 % value |
| black decorative | #1C1F22 | 0.012 0.014 0.016 | .45 | 0 | King, Wellington, Front, Yonge, Queens Quay poles |
| Spadina teal | #17504E | 0.009 0.080 0.076 | .5 | 0 | Spadina overhead poles |
| Yonge-Dundas arm red | #B24A3C | 0.445 0.068 0.045 | .5 | 0 | painted signal arms at Yonge and Dundas |
| concrete pole | #9A9994 | 0.323 0.319 0.296 | .85 | 0 | spun concrete, fine exposed grit |
| hydro pole, fresh / weathered | #C9AE78 / #6B645C | 0.584 0.423 0.188 / 0.147 0.127 0.107 | .8 / .85 | 0 | new tan-yellow wood; most are weathered, darker (#544E49) at the foot |
| guy guard yellow | #E3BE23 | 0.768 0.515 0.017 | .5 | 0 | plastic guard on guy wires |
| asphalt, new | #3B3B3D | 0.044 0.044 0.047 | .85 | 0 | 0 to 2 years |
| asphalt, mid | #545250 | 0.089 0.084 0.080 | .85 | 0 | 3 to 8 years, most curb lanes |
| asphalt, old | #656260 | 0.130 0.122 0.117 | .8 | 0 | over 8 years; photos gave 0.16 to 0.20 at grazing view, use 0.13 |
| crack sealant | #1E1D1C | 0.013 0.012 0.012 | .5 | 0 | tar snakes, joints of the track slab |
| road white, fresh / worn | #DAD8D0 / #A69F95 | 0.701 0.687 0.631 / 0.381 0.347 0.301 | .6 / .75 | 0 | thermoplastic or paint with beads; worn: 15 to 40 % of the area missing as well |
| road yellow, fresh / worn | #D99B32 / #B08A50 | 0.694 0.328 0.032 / 0.434 0.254 0.080 | .6 / .75 | 0 | centre lines |
| bike green, fresh / worn | #5AA24A / #7C9A68 | 0.102 0.361 0.068 / 0.202 0.323 0.138 | .7 / .8 | 0 | Bloor #87A87A, Blue Jays Way #70A163 |
| transit red, fresh / worn | #7E2F30 / #9A6460 | 0.209 0.028 0.030 / 0.323 0.127 0.117 | .7 / .8 | 0 | dark brick red, not signal red |
| track slab concrete | #9D938B | 0.337 0.292 0.258 | .8 | 0 | dark oil and brake dust between the rails |
| sidewalk, new / aged | #ADA79C / #958D84 | 0.418 0.386 0.332 / 0.301 0.266 0.231 | .85 | 0 | new = first 5 years, most are aged; gum spots #4A4642 |
| granite setts, slabs | #A7A49E | 0.386 0.371 0.342 | .7 | 0 | Front, Bay, Queens Quay (pinkish mix) |
| tactile yellow | #EBBB1C | 0.831 0.497 0.012 | .7 | 0 | platform edges |
| tactile cast iron | #5A4036 | 0.102 0.051 0.037 | .8 | 0 | corner plates, rust brown when dry |
| cast iron cover | #4A464B | 0.068 0.061 0.070 | .55 | 1 | polished high spots #8C8A88 |
| rusty grate | #68533F | 0.138 0.087 0.050 | .8 | 0 | catch basins |
| hydrant yellow | #D9A531 | 0.694 0.376 0.031 | .45 | 0 | faded #D8BC79 |
| hydrant black | #1D1E22 | 0.012 0.013 0.016 | .55 | 0 | lower sleeve, Storz cap |
| bin black | #17181B | 0.009 0.009 0.011 | .5 | 0 | new litter bins, pay machines |
| bin band | #38393E | 0.040 0.041 0.048 | .5 | 0 | blue-grey label band |
| old bin grey | #6A7478 | 0.144 0.175 0.188 | .6 | 0 | 2007 type body; lid pale mint #BFCDC7 |
| shelter steel | #8C9098 | 0.262 0.279 0.314 | .45 | 0 | posts, ribs (powder coat) |
| Canada Post red | #D5201F | 0.665 0.014 0.014 | .4 | 0 | letters navy #053B94, light blue #4AA3DF, white; name plate #1D2B5C; base grey #565B63 |
| Green P green | #009460 | 0.000 0.296 0.117 | .45 | 0 |  |
| Bike Share orange | #E0651F | 0.745 0.130 0.014 | .4 | 0 | frames and docks black #1A1B1D |
| pylon mint | #A9CDB8 | 0.397 0.610 0.479 | .45 | 0 | TO360 header; body #161E2C, base #9D928F |
| cedar, new | #B98A55 | 0.485 0.254 0.091 | .7 | 0 | patio fences; weathered #7C5D39 |
| drum orange | #E8602A | 0.807 0.117 0.023 | .5 | 0 | bands; black bands #1B1B1D |
| Metrolinx yellow | #E5C63A | 0.784 0.565 0.042 | .5 | 0 | hoarding, with pink #E0559C and black |
| barrier concrete | #9D958A | 0.337 0.301 0.254 | .85 | 0 | jersey barriers, old Gardiner parapets |
| crane cream | #DCCBA6 | 0.716 0.597 0.381 | .5 | 0 | also white, red-orange #C8482C, yellow |
| TTC red | #BF211E | 0.521 0.015 0.013 | .25 | 0 | streetcars and buses |
| TTC white | #DCDCDA | 0.716 0.716 0.701 | .25 | 0 |  |
| glass black | #0B0C0E | 0.003 0.004 0.004 | .08 | 0 | window bands |
| Beck orange | #E2501F | 0.761 0.080 0.014 | .3 | 0 |  |
| Beck teal | #168C8C | 0.008 0.262 0.262 | .3 | 0 | hood, roof, trunk |
| police grey | #55565A | 0.091 0.093 0.102 | .3 | .3 | metallic |
| ambulance blue | #0A479F | 0.003 0.063 0.347 | .3 | 0 |  |
| fire red | #8F1519 | 0.275 0.007 0.010 | .25 | 0 | stripe gold #B98A45 |
| GO teal, faded | #62AFA0 | 0.122 0.429 0.352 | .4 | 0 | fresh #0B9B6C; new lime #78A22F |
| school bus yellow | #E3A016 | 0.768 0.352 0.008 | .35 | 0 |  |
| snow, clean | #E4E8EC | 0.776 0.807 0.839 | .6 | 0 |  |
| slush | #8E8880 | 0.270 0.246 0.216 | .35 | 0 | wet |
| curb dirt, salt crust | #5F574C | 0.114 0.095 0.072 | .9 | 0 | salt haze on asphalt adds +0.05 to +0.10 albedo |

**Fluorescent sheeting** (orange work signs, yellow-green school signs) looks 20 to 40 % brighter than its base colour allows in daylight, most of all under an overcast sky and at dusk: add a small emissive term proportional to sky irradiance (est.).
**Retroreflection at night** (signs, drum bands, flex posts, plates, vests, glass beads in paint) [K, ASTM D4956 classes]: coefficient R_A at small angles, cd/lx/m²: white 250 (high-intensity) to 580 (prismatic), yellow 170 to 435, orange 100 to 200, red 45 to 85, green 45 to 60, blue 20 to 26. Sign luminance = R_A × headlight illuminance on the sign. From a car 50 to 60 m away the angle is already 0.5 to 0.7°, which leaves about 40 % (high-intensity) to 70 % (prismatic) of R_A; with 0.2 to 0.5 lx from low beams a white side-mounted sign reads about 20 to 200 cd/m², five to ten times more with high beams (est.). Road paint 0.10 to 0.25 cd/lx/m² when new, near zero when wet.
**Lamp colours, linear RGB, normalised:** high-pressure sodium 2050 K (1, 0.28, 0.01); LED 3000 K (1, 0.48, 0.15); LED 4000 K (1, 0.65, 0.38); LED 5000 K (1, 0.79, 0.63).
**LED signal colours (emissive):** red #FF2A1E, amber #FFA01E, green #1EE6B4 (clearly bluish), walking person #F2F6FF, hand and countdown #FF5A14, streetcar sign amber #FF9A1A. A lit red head photographs with a pinkish white core: keep the colour saturated and let exposure and bloom do that.
## 3. Traffic signals (`signal_mast`, `signal_pole`, `signal_cabinet`)
Sources: City specs TTR 801.320 (2023), TTS 808.100/.200/.210/.220/.240, TTS 810.200, drawings TTD-801 to 812 [C]; OTM Book 12 (2024) [O]; Church/Adelaide 2025 photo for measured sizes [P].
### 3.1 Heads
| Head | Sections, top to bottom | Housing W × H (depth 0.20 est. without visor) | Backboard W × H | Where |
|---|---|---|---|---|
| Standard vehicle [C][P] | 300 red, 200 amber, 200 green | 0.345 (red), 0.25 (others) × 0.86 | 0.595 × 1.07 to 1.10 | most of the old city |
| Large vehicle [P] | 300, 300, 300 | 0.345 × 1.05 | 0.595 × 1.29 | newer junctions, wide streets |
| With arrows [C] | 300 each, order red, amber, green, straight arrow, left arrow, right arrow | 0.345 × 1.40 (4 sections) | 0.595 × 1.65 (est.) | protected or permissive left turns, straight-only (King, Yonge/Dundas) |
| Pedestrian [C] | 300 symbols over 300 countdown | 0.345 × 0.70 × 0.22 | none | side of the pole |
| Transit [C][P] | 2 to 4 × 200, pitch 0.24 | 0.25 × 0.48 to 0.96 | none | Spadina, Queens Quay, King, Church, all turns of streetcars |
| Bicycle [C][P] | 3 × 200 (100 and 300 exist) | 0.25 × 0.72 | none; black on Queens Quay [P], yellow or black elsewhere [K] | cycle tracks |

- Housing: one polycarbonate box per section, corner radius 10 mm, 3 mm door seam, door hinged left, two wing nuts right. From behind: three bolted boxes with chamfered edges in the same yellow. Visors: cut-away cowl (open below), 0.28 long for 300 mm, 0.20 for 200 mm (est.), yellow outside, flat black inside.
- Lenses when off: red and amber are dark tinted, green is **clear** (reads pale grey), LED modules have a uniform "incandescent look" [C], so draw a smooth disc with a soft edge, no LED dots.
- Backboard: 3 mm HDPE, projects 115 mm (2012 spec) or 125 mm (2023) beyond the housing, corner radius 50 mm (est.), same yellow on both faces. New ones have a 75 mm brighter reflective yellow border round the front edge [C]. Near-right auxiliary heads and some secondary heads have no backboard [P].
- Pedestrian head: yellow body, **black doors, black square cowl visors**. Top section shows a Portland-orange hand or a lunar-white walking person in the same place, bottom shows orange digits 175 to 225 mm tall. Digits run only while the hand flashes [C].
- Transit head: red and amber are plain discs; go is a **green disc** in the pairs signed STREETCAR SIGNAL (Church/Adelaide: 4 sections, the lowest dark) [P] or a **vertical white bar** about 40 × 150 mm (est.) in a 200 or 300 mm lens [C]; the bar may also sit as an extra section on top of a normal vehicle head [O]. The two heads of a pair hang 0.5 to 1.0 apart under a white 0.6 × 0.6 sign, TRANSIT SIGNAL or STREETCAR SIGNAL.
- Peak intensity of LED modules [K, ITE minimum]: 300 mm red 365 cd, amber 910, green 475; 200 mm red 165, amber 410, green 215. Mean disc luminance: red about 5,200 cd/m², amber 13,000, green 6,800. Pedestrian person 5,300 cd/m², hand and digits 3,750. Beam: half intensity at about ±12° horizontally, aimed 3 to 5° down (est.).
### 3.2 Arms and poles [C]
Arms are single tapered tubes of brushed aluminium with an upward bend, 50 × 100 mm tenon at the tip, head hanging below it on a rubber-cushioned hanger (let it swing ±2° in wind).

| Arm length | Rise | Tube dia at pole (mm) | | Pole length above base | Dia bottom / top (mm) | Longest arm |
|---|---|---|---|---|---|---|
| 1.2 | 0.53 | 101.5 | | 4.7 | 140 / 100 | none (heads on brackets) |
| 1.8 | 0.61 | 101.5 | | 6.1 | 170 / 100 | 3.7 |
| 2.4 | 0.84 | 101.5 | | 6.1 heavy | 240 / 125 | 7.6 |
| 3.0 | 0.61 | 127 | | 7.3 | 180 / 100 | 3.7 |
| 3.7 | 0.84 | 127 | | 7.3 heavy | 240 / 125 | 7.6 |
| 4.6 | 1.07 | 127 | | 9.0 | 240 / 100 | 7.6, also carries a street lamp |
| 5.5 | 0.91 | 152.5 | | 10.5 | 240 / 100 | 7.6, also carries a street lamp |
| 6.1 / 6.7 / 7.6 | 1.07 / 1.14 / 1.35 | 152.5 | | | | |

Commonest downtown: 3.7 arm on a 7.3 or 9.0 pole (est.). Tip diameter about 77 mm [P]. Pole: hot-dip galvanized octagonal tapered steel, base plate 396 × 396 × 20 mm with 4 anchor bolts, handhole 100 × 300 at 0.46, round concrete footing 0.60 dia standing 50 mm proud. Exceptions: black poles (King/Wellington/Front/Bay, Queens Quay dark grey), orange-red arms at Yonge/Dundas [P].
### 3.3 Where things go
- **Primary head:** far side, right, on the arm, over the curb lane or the lane line; bottom of the head at 4.9 (never below 4.5). 12 to 55 m beyond the near stop bar, 15 m or more preferred.
- **Secondary head:** far side, **left**, same type, bottom at 4.9, a little higher than the primary when both arms share a pole. Lateral distance between the two heads 5.0 or more. An optional auxiliary head stands near-right on the pole at 2.75 or more.
- Pole centre 1.0 or more behind the curb face [C]. **Two poles per corner is normal** (three corners in four; the two stand 8.3 apart, quartiles 6.7 and 9.9, one near each end of the corner radius), so 7 or 8 poles per junction, 11 to 22 from its centre. Half of all signal poles also carry a street lamp [D]. Each pole then has one arm, 1 or 2 vehicle heads, 1 or 2 pedestrian heads and a push button; a corner with one pole has two arms at 90°. In all 8 vehicle heads and 8 pedestrian heads per four-leg junction.
- On the arm: street-name sign (section 6.1) between pole and head or between two heads. Layout measured at Church/Adelaide [P], distances from the pole: head 1.0, name sign centred at 2.3, second head 3.8, transit pair 4.7 and 5.2, on a 5.5 arm. Also 600 × 600 no-turn signs with black tabs; camera domes. On the pole: black number plate 53 × 290 mm with vertical yellow digits ("T31"), white LED blank-out boxes, "CROSS ON WALK SIGNAL ONLY", stickers up to 2.2 m.
- Pedestrian head: lowest point 2.75 or more, clamped to the side of the pole facing across the crosswalk.
- Median poles on Spadina and Queens Quay carry, top down: vehicle heads, transit pair, LEFT TURN SIGNAL sign (450 × 600), keep-right sign, black-yellow hazard board, all above a round concrete deflector 0.9 high.
- **Span-wire version** (temporary works, suburbs, some wood-pole corners): messenger wire at 7.6 or more, stabilizer wire at 5.8, bottom of heads 5.8, cable tied every 0.45, grey 150 mm junction boxes on the wood poles.
### 3.4 Push button, cabinet
- Accessible push button: yellow cast aluminium box about 0.15 × 0.30 × 0.10, 50 mm button with raised arrow at 1.05, sign 127 × 197 mm above (white top, blue bottom). On the signal pole or on its own 127 mm aluminium post 1.5 tall, base plate 228 mm. Ticks quietly, "cuckoo" and chirp tones on walk [K].
- Controller cabinet: bare mid-grey aluminium, two doors, small police panel, slightly domed lid with lifting eyes, 0.47 × 0.87 pad, 1.38 tall, pad 50 mm. Optional battery cabinet beside it, gap 100 mm. One per junction, on the back edge of the sidewalk or boulevard. About half downtown are wrapped or painted with murals (StreetARToronto programme, bright flat graphics on all faces) [K].
### 3.5 Timing for the simulation
| Item | Value |
|---|---|
| Walk | 7 s or more [C][O] |
| Flashing hand with countdown | crossing length ÷ 1.0 m/s [C] |
| Amber | 3.0 s at 40 km/h, 3.3 s at 50 km/h [O] |
| All-red | at 40 km/h: 1.1 s for 12 m, 1.6 s for 18 m, 2.2 s for 24 m, 2.7 s for 30 m of clearing distance; at 50 km/h 1.0, 1.3, 1.7, 2.2 s [O] |
| Left arrow | green 6 s or more, amber arrow 2 to 3 s, all-red; 3 to 5 cars per cycle [C][O] |
| Cycle | 70 to 90 s downtown, 100 to 120 s on Lake Shore (est.) |
| Pedestrian head start | walk begins about 5 s (est.) before the green, at 308 of the 457 signals in the area [D] |
| Control of the 457 signals [D] | 154 fixed time (core); 266 rest in green on the main street until a side-street or pedestrian call; 29 pedestrian-only signals (21 mid-block, 8 at corners where the side street keeps stop signs) |
| Extras [D] | transit priority at 149 signals, bicycle heads at 81, LED blank-out signs at 35, audible push buttons at 283 |

Spadina/Front is protected-only left; Yonge/Front and Bay/Bloor protected plus permissive [C]. Yonge/Dundas has an all-way pedestrian phase, yellow square PRIORITY CROSSING signs and green **straight arrows** instead of discs [P]. Right on red is legal unless signed.
### 3.6 Pedestrian crossovers
- **Old type** (still on King East, Bathurst and others) [C][P]: internally lit **yellow box with a black X**, 1.8 × 0.6, one above each direction on a span wire or arm, bottom at 5.5 (wire) or 4.9 (arm), 300 mm amber beacons beside it and on the poles at 3.6 to 3.8. Markings in section 7.
- **New type** (since about 2016 [K]) [P]: 600 × 750 white sign with black walking figure on both poles and on an arm over the road, amber rapid-flash LED bars 0.60 × 0.10 under the signs, small solar panel on top, yellow push button, shark's teeth and ladder on the road.
- 56 crossovers in the area [D]: Broadview 5, Beverley 4, McCaul, Dundas East, Queen East 3 each, Bathurst, Christie, Dufferin, Harbord, King East, Gerrard East, Parliament, Sherbourne, Shuter, Commissioners 2 each. No-stopping signs 30 m before, 15 m after [C]. Red-white "NO PASSING HERE TO CROSSING" sign on the approach [P].
## 4. Poles, street lamps, hydro wires
### 4.1 Lamp types
| Type | Geometry | Light | Streets [P] |
|---|---|---|---|
| **Teardrop** ("acorn" to locals), the old-city lamp; missing from the registry | cast bell hood, grey-white, 0.35 dia × 0.22, over a clear glass teardrop 0.33 dia × 0.35, whole head 0.55 to 0.60 tall, hangs vertically from an **S-curved upsweep arm** (tube 48 to 60 mm), arm 2.8 long with 0.9 rise on Portland, 1.05 long at King/Bathurst; lamp 7.0 to 8.5 up | 100 to 150 W sodium (9,500 to 14,000 lm, 2050 K) or LED retrofit about 5,000 to 7,000 lm, 3000 to 4000 K (est.); visible bright filament point inside clear glass, wide throw, glare | Bathurst, College, Dundas, Queen, King East, Yonge, Harbord, Broadview, Portland; twin arms on the Lake Shore median |
| `lamp_cobra` LED | flat head 0.65 × 0.30 × 0.10, light grey, rectangular lens 0.25 × 0.35 full of small optics, tilt 0 to 5°; straight tapered arm 2.1 long with 1.2 rise; pole 9.0 to 9.5 on Bloor; head at 7.6 to 9.5 | 9,000 to 12,000 lm, 4000 K, no uplight, batwing: peak at 60 to 65° along the street | Bloor, University, Queen West at Roncesvalles, King in parts, most side streets |
| `lamp_cobra` sodium | drop-bowl head 0.70 × 0.32 × 0.22, grey, prismatic glass bowl 0.13 deep | 150 W, 14,000 lm, 2050 K orange | still lit on Roncesvalles in September 2026; use for about 35 % of side streets, whole blocks at a time (est.) |
| Black LED head | same LED head in black on black poles, short straight arm | 9,000 lm, 3000 to 4000 K | King and Wellington in the financial district |
| Lantern post-top | black fluted post 3.6 to 4.2, four- or eight-sided lantern 0.40 × 0.75 with frosted panes and finial (est.) | 3,500 lm, 3000 K | Yonge, Front, Wellington, Roncesvalles, Yorkville |
| `lamp_globe` single | black fluted post, one cream globe 0.38 dia, total height 3.05 | 2,500 lm, 2700 to 3000 K, glowing sphere about 1,750 cd/m² | Palmerston Blvd, both sides, staggered |
| `lamp_globe` cluster | five globes 0.30 to 0.35 on a black iron post, one high and four around, 4.0 to 4.3 (est.) | 5 × 1,000 lm | upper Yonge/Rosedale; plazas |
| `lamp_ped` gooseneck | dark-green arm on the same pole as the cobra head, pendant bell 0.35 dia at 3.2 to 3.6 above the sidewalk | 3,000 lm, 3000 K | Bloor (Annex) |
| Scroll bracket | teardrops on ornamental scroll ironwork brackets | as teardrop | University Ave |
| `lamp_cobra_double` | median poles: light-grey twin arms on teal poles (Spadina), twin teardrops (Lake Shore) | 2 × | Spadina, Lake Shore |
| `lamp_highway` Gardiner | galvanized davit (curved single arm) on both parapets, opposite pairs, 30 apart, 15.0 from the middle of the deck [D]; cobra head 10 to 11 above the deck (est.) | 20,000 lm, LED 4000 K | Gardiner |
| `lamp_highway` DVP | black square pole on both sides, 30 apart, 14.7 from the middle [D]; flat shoebox head 0.60 × 0.45 × 0.18 at 10 to 12 (est.) | 20,000 lm | DVP |

`lamp_acorn` in the registry says fluted dark-green pole in Cabbagetown and Yorkville: keep it as the lantern type above, and add the teardrop, which is far more common.
### 4.2 Pole types
| Pole | Shape and size | Colour, detail | Where |
|---|---|---|---|
| Wood hydro, class 4, 40 ft (`hydro_pole`) [C] | 12.2 long, 1.95 in the ground, 10.25 above grade; 310 mm at the ground, 170 mm at the top; class 3 at corners and transformers 330 and 185 mm | weathered grey-brown with vertical checks, or fresh tan-yellow; lean 0 to 3°; staples, posters, steps, metal number tags, yellow guy guard 3.5 to 4 long | Queen West, Dundas, College, Bathurst, King West, Kensington, lanes, most side streets |
| Steel lighting pole | round or octagonal, 9.0 to 9.5, 200 to 240 mm at base, 100 to 120 mm at top, base plate or direct bury | galvanized | Bloor, University, Queens Quay side streets |
| TTC pole (`catenary_pole`) | tubular, 8.5 to 9.5 tall, 270 to 320 mm at base (est.), often stepped in 2 or 3 diameters | galvanized with grey feeder boxes and yellow number tags; **teal** on Spadina; **black** on Queens Quay (black horizontal bracket arms) and in the financial district; concrete on College near St George | streetcar streets, both sidewalks, facing pairs |
| King Street pole | cast flared collar base 0.70 dia × 0.45 tall, black; shaft brown-black, diamond-mesh anti-poster sleeve up to 3.0 to 3.5, vertical number plate | | King West |
| Concrete pole | tapered octagon, 300 mm at base, 160 mm at top, 10 to 12 tall (est.) | light warm grey, rust streaks below fittings | College, older arterials |
| Dressed poles | mint-green mosaic wraps up to 2.5 (Bloor/Bathurst); vertical yellow DOWNTOWN letters and five stacked blue discs spelling Yonge (Yonge/Dundas); BIA banners 0.6 × 1.5 on two arms at 4 to 5.5 | | per district, section 16 |
### 4.3 Hydro pole recipe (heights above grade) [C]
| Height | What |
|---|---|
| 10.0 to 10.5 | 3 primary conductors on a 2.4 m wood crossarm or on stacked post insulators, spacing 0.7 to 1.1, bare aluminium 10 to 15 mm |
| 9.0 (est.) | neutral, cut-outs (white porcelain, 0.35 long), lightning arresters |
| 7.8 to 8.2 | transformer can: grey cylinder 0.40 to 0.60 dia × 0.75 to 1.0, two bushings on top, 1 per 4 to 8 poles, up to 3 in a cluster (sizes est.) |
| 7.1 to 7.4 | secondary bundle, twisted black, service drops to every house |
| 7.0 to 8.2 | street lamp arm |
| 5.8 to 6.3 | cable TV bundle 40 to 60 mm with grey splice boxes, loops of spare cable |
| 5.5 to 6.0 | telephone and City fibre bundle, black |
| below 3 | posters, staples, signs, stickers |

Span about 30 (25 to 35) [D], sag 1 to 1.5 % of the span for conductors, 1.5 to 2 % for telecom. Primary runs on one side of the street, service drops cross over. In the core (University to Church, Front to College) and on Bloor, Spadina, Queens Quay hydro is underground: no wood poles, only lamp and TTC poles (est. from photos).
## 5. Streetcar overhead and track (`catenary_pole`, wires, rails)
### 5.1 Overhead
- 600 V DC. One contact wire per track, grooved copper 12 mm, dark brown-black. Height 5.5 nominal [K]; I measured about 5.1 at Spadina/King (±0.3) [P]; 4.4 to 4.8 under the rail bridges (est.).
- Support: span wires (8 to 10 mm steel) from pole to pole across the street about every 28 to 35 (est.; lit poles on one side of Queen, King and Dundas stand 27 to 28 apart in the median [D]), attached at 6.5 to 7.5, sagging to the contact wire; each span carries a strain insulator (brown or black, 60 × 150 mm) near both ends and one beside each contact wire; the contact wire hangs on a short Y bridle with a brass-coloured clamp.
- Curves and junctions: pull-off wires every 4 to 8 with curved bronze pull-off arms, 6 to 8 span wires meeting in a steel ring (King/Bathurst), frogs and crossing pans about 0.5 long, orange plastic clearance streamers and small yellow caution signs hanging from the web [P].
- Queens Quay and parts of Spadina use black horizontal bracket arms, 2.5 to 3.5 long, instead of spans [P]. On streets with old buildings some spans are fixed to eye bolts in the façades at 7 to 9 m [K].
- Cars run on the pantograph and carry a stowed trolley pole as well; the last lines were due to be converted in early 2025 [W].
### 5.2 Track [C, T-216.02-10 and -11]
```
track allowance 5.735 =  0.560 margin | 1.495 gauge | 1.625 devil strip | 1.495 gauge | 0.560 margin
track centres 3.120 apart; rail head about 0.055 to 0.060 wide, top flush with the concrete
groove on the gauge side of each rail: 0.040 deep, 0.062 to 0.067 wide, vertical at the rail, 50 degree slope on the concrete side
concrete crowns 13 mm between the rails and 13 mm in the devil strip (none in junctions); the margin falls 10 mm outwards
```
- Gauge is **1.495**, not 1.435. The slab is cast concrete with a light broom texture, sawn joints about every 3 to 6 m sealed black (est.), wider at switches; asphalt starts at a straight cut 0.56 outside the outer rail, usually sealed with tar and often broken.
- Slab colour is lighter and warmer than the asphalt (section 2), stained dark brown for 0.3 m along the rails, rust at joints. Rail heads are bright, 45 to 55 mm polished band; unused curves are brown.
- Single 0.10 yellow centre line in the devil strip [P]. At junctions the whole square is concrete. The tightest curve is 10.97 m radius [W]. Solid or dashed **yellow swept-path lines** on the road show how far the car body cuts out in the turn (Broadview/Danforth) [P].
- Full grand unions (8 switches, every turn): Spadina/Queen, Spadina/King, Bathurst/King. Large partial unions: King/Queen/Queensway/Roncesvalles, Spadina/College, Bathurst/Dundas, Church/Dundas, Parliament/Dundas, Parliament/Queen, Queen/Victoria [W].
- Queen Street between York and Church has had no streetcars since 2023 (Ontario Line station works). Eastbound cars use York and Adelaide, westbound cars Church, Richmond and York, on new track since 6 November 2024 [W].
- Switches: a 0.30 × 0.60 cast switch box beside the rail, small "T" or arrow tags; two-aspect switch signals on poles.
## 6. Signs
Posts: perforated square steel tube 45 to 50 mm, 11 mm holes every 25 mm, galvanized, 2.6 to 3.2 above the sidewalk, 0.3 to 0.6 behind the curb, straight into the concrete, often leaning 1 to 4° or bent at 0.5 m [P]. Bottom of signs 2.1 to 2.5 where people walk [O]. Sign blanks 2 mm aluminium, corner radius 38 mm on 600 mm signs, bare aluminium backs with stickers, two bolts on the centre line or stainless bands round lamp and hydro poles. **Fonts:** FHWA letters (series C and D) on regulatory and old street signs, Clearview on new street signs, Helvetica bold condensed on zone signs, Highway Gothic on old expressway panels. `Archivo.ttf` (variable, in `.cache/raw/fonts`) fits the photographed letters well: new street names weight 450, width 74; old acorn signs and series C weight 520, width 67, tracking +3 % (checked against "Cecil", width 2.60 × cap height, and "SUMACH", 4.71 ×); series D about width 80, zone signs weight 750, width 75 (est.).
### 6.1 Street-name sign, current type (`sign_street`) [C, 2007 programme; P, 2023 to 2026]
One flat plate with an **arched top** and straight bottom, and a raised blue band across it. Coordinates in mm, origin bottom left, both sizes check out against the drawing:

| | Large (arterials) | Small (local streets) |
|---|---|---|
| Plate | 965 wide, 377 high at the ends, 455 at the centre, top arc radius 1531 | 762 wide, 307 at the ends, 370 at the centre, radius 1184 |
| Blue band | y 76 to 294 (218 high), full width | y 65 to 238 (173 high) |
| Street name | white, cap height 127, mixed case Clearview | cap height 102 |
| Suffix (St, Ave) | cap height 102, small raised letters, right after the name | 79 |
| House number | blue, 57 high, centred in the lower strip | 44 |
| Upper field | neighbourhood or BIA name and logo, 57 to 83 high, at most 2 colours; otherwise empty or City logo | 44 to 67 |

- The band is a hollow aluminium extrusion, 25 to 30 mm thick (est.), slightly proud on both faces, with end caps (2 screws each) and an angled lip along its lower edge. The plate passes through it.
- Plate: white with blue lettering when standard; **brushed bare aluminium** when the neighbourhood has its own brand. A small CITY OF TORONTO square sits on the outer end of the lower strip, a tiny City Hall logo with the year at the bottom right of the band.
- Brands seen: West Queen West (orange-red), Church-Wellesley Village (rainbow), CityPlace Fort York (green and blue skyline), Bloor-Yorkville, Entertainment District, Chinatown (Chinese characters above the band on Spadina and Dundas side streets).
- Mounting: blue bracket, cantilevered from the pole at one end, each blade parallel to the street it names, two blades at 90° at slightly different heights, bottom at 2.4 to 3.6, at the near-right corner of each approach, 15 m or less from the curb.
- **On mast arms:** flat blue plate about 1.50 × 0.32 (est., aspect 4.6 to 4.8), white border 25 mm, name left with cap height 190 mm, suffix 105 mm raised at the top, City logo bottom right, 4 bolts, plain aluminium back. It names the street the driver is about to cross.
### 6.2 Street-name sign, old "acorn" type (perhaps half of all corners downtown (est.))
- Cast or pressed plate, double sided, on top of a round 60 mm post or on a bracket. Width W = 0.85 to 0.90 (est.). Body 0.31 W high; with the ogee crown on top and the tab below 0.43 W. Black **acorn finial** 0.06 W high.
- White face, black raised rim 1.5 to 2.5 % of W, often rusting. Coloured strip across the crown with the neighbourhood name (Corktown: tan "1793 Old Town Toronto" over green; St Lawrence red or blue; Little Italy green with a sun; Fashion District pink).
- Street name in black capitals, "SUMACH ST.", cap height 0.09 W, condensed gothic. Bottom tab 0.27 to 0.30 W wide × 0.09 W high with the house number, digits 0.037 W.
- Flat variant (Palmerston, Niagara, Markham): plain rectangle, aspect 4.1:1, printed black border, mixed-case black sans, three bolts.
### 6.3 Regulatory and warning signs (mm) [O, Books 5 and 6]
| Sign | Size | Look |
|---|---|---|
| Stop (`sign_stop`) | 600 octagon, 750 on arterials | white border 15 mm, white STOP cap height 200, Series C; red-white ALL-WAY tab 300 × 150 below; post 2 m or less from the curb, 1.5 to 15 m from the cross curb |
| Yield | 750 triangle | red border, white field |
| Maximum speed (`sign_speed`) | 600 × 750 | white, black border, MAXIMUM over the number; variant 600 × 900 with a black strip "km/h"; BEGINS tab 600 × 200 white on black; 600 × 900 (est.) "MAXIMUM 30 km/h AREA" at entries to local streets, few signs inside [C]; school version 600 × 1400 with two 200 mm amber beacons |
| No left, no right, no through, no U turn | 600 × 600 | black arrow in red slashed ring on white; times tab in black text; "TTC & BICYCLES EXCEPTED" tab white on black |
| One way (`sign_oneway`) | 900 × 300 | black plate, white arrow, white border, no text on most; also vertical pairs back to back |
| Do not enter / wrong way | 600 × 600 / 600 × 1200 | red disc with white bar; "BICYCLES EXCEPTED" and "STREETCARS EXCEPTED" tabs |
| Keep right | 600 × 750 | black curved arrow beside a black island shape |
| Lane use, overhead or side | 600 × 600 | **black** with white arrows |
| Reserved lane | 600 × 600 to 900 × 1200 | black with white diamond, bus, bicycle and taxi symbols, times |
| Hazard board | 300 × 900, two-way version 450 × 900 | yellow and black 45° stripes, pointing down to the passing side |
| Warning diamonds | 600 × 600 (junction, curve, bump), 750 × 750 (pedestrians, signals ahead), 450 × 450 (speed hump) | yellow, black symbol and border; on Queens Quay also a 600 bicycle diamond "SLOW, WATCH FOR PEDESTRIANS" [P] |

Speed limits [C][D]: **30** on local streets and on Church, Shuter, Shaw, Beverley, McCaul, St George; **40** on nearly every other main street, also Yonge, Bay, Bloor, Spadina, Bathurst, Jarvis, University; **50** on Avenue Rd, Harbour St, part of Parliament, University from Gerrard to College, Lake Shore from Spadina to Sherbourne; **60** on the rest of Lake Shore and on Bayview; **90** on the Gardiner and DVP. OSM `maxspeed` gives it street piece by street piece.
**Flexible in-road speed signs** (new, 2023 onward): a yellow or white flexible post on the centre line of two-lane streets carrying a small MAXIMUM 40 or 30 sign, about 1.2 tall, usually in pairs near schools [C]. **Watch Your Speed** radar displays (amber LED digits in a black panel about 0.6 × 0.75 under a YOUR SPEED plate) hang on hydro and lamp poles and move monthly [C].
### 6.4 Parking signs (`sign_parking`) [O][P]
- All are small: 300 × 300, or 300 × 450 with times. White, black text, red ring. Two to four plates on one post, angled 30 to 45° to the curb, with a small black arrow showing the direction in which the rule applies.
- **No parking:** black P in a red slashed ring. **No stopping:** black **octagon** in a red slashed ring (Ontario's symbol, not an S or X). **No standing** (at some taxi stands and bus zones): the words NO STANDING in red on white, no symbol. Permitted parking: green ring with P, black text [O].
- Typical texts: "7:30 am to 9:30 am, 3:30 pm to 6:30 pm, MON to FRI"; "1 HR, 8 am to 6 pm, MON to SAT" under a green P ring; permit parking "12:01 am to 7:00 am, PERMIT ONLY"; SNOW ROUTE tab; yellow tow-truck tab "TOW-AWAY ZONE" [P][K]. Taxi stand and loading zone in the same format.
- **Green P street sign:** white portrait about 300 × 600, "PAY PARKING ENFORCED", hours, green P roundel at the top right, green strip "Location ID 5009" at the bottom.
- **Green P lots:** round green sign, white P and arrow, ring text MUNICIPAL PARKING, 0.6 to 0.9 dia, on a green post; lit version 1.2 dia at garages.
- Paper "EMERGENCY NO PARKING" police signs taped to posts (film shoots, events, roadworks).
### 6.5 School and community zones [O][C]
- School area: blue pentagon 600 × 600 with two white walking children; new ones fluorescent yellow-green.
- **School Safety Zone:** portrait 3:4, about 600 × 800 (est.). Black top strip with white "SCHOOL SAFETY ZONE", white field with yellow-green pentagon and black children, black bottom strip "DRIVE SLOWLY", white border. **Seniors Safety Zone:** same layout, amber #FFC20E pentagon with a walking figure.
- **Community Safety Zone:** white 600 × 900, black bold condensed text, black border, BEGINS and ENDS tabs.
- Speed Control Zone: yellow, black hump and arrow, "BUMPS AHEAD, TRUCKS 10 km/h, CARS 15 km/h".
- White painted "SCHOOL" legends and zebra bars at school crossings; no camera boxes or camera signs any more [C]. Red-light cameras remain: grey boxes 0.4 × 0.5 × 0.5 on 4 m galvanized poles, with a white sign "RED LIGHT CAMERA" [K].
### 6.6 Construction signs [O, Book 7, drawings looked at]
Fluorescent orange, black legend, thin black border. Diamonds unless noted. Bottom edge 1.0 to 2.5 up for signs 900 wide or more, 1.5 to 2.5 for smaller ones, on two posts or a portable stand held by sandbags or black rubber ring weights with the contractor's name [P]; low A-frames only for TC-2A and TC-21, with 450 × 450 orange flags above.
| Sign | Size (mm) | Look |
|---|---|---|
| TC-1 construction ahead | 900, on expressways 1200 | short fat arrow up above the word CONSTRUCTION |
| TC-2A, TC-2B road work | 900 | worker with shovel |
| TC-3 lane closed ahead | 900 | two solid lane edges, one bending in, broken line between |
| TC-4 lane closure arrow | 900, on trucks 750 | one fat arrow at 45° |
| TC-5 detour ahead | 900 | arrow up above DETOUR |
| TC-7 detour, turn here | 1200 square, bottom at 1.2 m | frame of alternating black and orange squares, fat 45° arrow, amber flashing beacon on top; tabs 1200 × 250 ROAD CLOSED, LOCAL TRAFFIC ONLY |
| TC-14 bump, TC-23 signals, TC-20 prepare to stop, TC-21 traffic control person | 600, 600, 750, 900 | TC-23 shows a black signal with red, yellow, green discs |
| TC-22 paddle; TC-39 no exit | 450 octagon; 450 square | red STOP, orange SLOW on the back; words NO EXIT |
| TC-40 pedestrian direction | 450 | walker above an arrow; tab 450 × 300 SIDEWALK CLOSED |
| TC-43 bicycle lane | 450 square | bicycle above LANE ENDS |
| Rb-92 road closed | 900 × 1200 | **white**: red disc with white bar above black ROAD CLOSED; stands on the barricade |
| City steel plate sign | 750 square | STEEL PLATE AHEAD, letters 125 and 180 [C] |
| TC-12 arrow board | 2.4 × 1.2 m, bottom at 2.1 m | black panel on a trailer, 25 amber lamps |
### 6.7 Expressway guide signs (`gantry`) [O, Book 8][P]
- Panels are built of extruded aluminium planks 300 mm high (visible horizontal joints), green, white border 40 to 50 mm, corner radius 150 to 200, white legend. Overhead advance panel 2.4 high × 4 to 7 wide; destination cap height 330 to 400 mm; cardinal and distance lines smaller.
- **EXIT panel is amber-yellow with black text and black arrows**, attached as the bottom strip of the green panel (0.6 to 0.75 high). Arrows point down at the turn-off and up or 45° in advance.
- **Exit number tab** at the top right: green, white border, number only ("153", "7B"), 0.60 high × 1.5 (three digits), 2.4 (with letter), 3.0 (A-B). Newest DVP panels put the number in a box inside the top right corner.
- Old Gardiner panels: Highway Gothic, faded dark green, lamps on a catwalk below; new ones: Clearview, lighter green, unlit.
- Supports: galvanized cantilever (post 0.40 to 0.50 dia, 8 to 9 tall, twin horizontal tubes) bolted to the parapet, or full-span box trusses; clearance 5.3 or more. Ground-mounted panels on two galvanized or wood posts.
- Blue tourist panels stacked beside or below: St. Lawrence Market, Harbourfront Centre, Toronto Island, CN Tower, "NEXT EXIT".
- **Trailblazers** on City streets: green disc 0.60, white ring text GARDINER EXPRESSWAY or DON VALLEY PARKWAY, orange (or white) centre with a black arrow, green tab EAST or WEST below.
- Yellow variable message signs: black cabinet 7 × 2.2 with amber LED text over the road about every 2 km [K].

**Gardiner exits** (km from Highway 427, exit numbers continue the QEW) [W]; x = world x of the ramp nose in the project map, ramps and directions checked in OSM [D]
| No. | Name on the sign | km | Eastbound | Westbound |
|---|---|---|---|---|
| 149 | Jameson Ave, Lake Shore Blvd, Dunn Ave | 10.0 | exit "Jameson Ave, Lake Shore Blvd" (outside the map) | exit "Dunn Ave, Jameson Ave", x -4221 |
| 153 | Spadina Ave | 13.5 | exit, x -1831, no access to Lake Shore | exit "Spadina Ave, Lake Shore Blvd", x -884 |
| 154 | York St, Bay St, Yonge St | 14.3 | exit, x -859, 2018 ramp to Harbour St with a loop to York northbound | exit "Yonge, Bay, York", 2 lanes, x 845; splits at x 464 into Yonge North and Bay/York |
| 155 | Jarvis St, Sherbourne St | 15.5 | exit "Jarvis St", 1 lane, x -180, lands on Lake Shore at Jarvis; entrance from Jarvis | exit "Sherbourne St, Jarvis St", x 1497 |
| (none) | Don Valley Parkway north | 17.3 | end | start |

West of the map, from Highway 427 (exit 139, km 0.0) eastwards: Brown's Line; 141 Kipling Ave 1.9; 142A, B Islington Ave S, N 3.0; 144 Park Lawn Rd 5.2 (eastbound exit, westbound entrance); 145 Lake Shore Blvd 5.8 (westbound exit, eastbound entrance); 146 Lake Shore Blvd 6.7 (eastbound exit) and South Kingsway (westbound exit).
Signs in driving order. Eastbound: 153 Spadina, 154 York/Bay/Yonge, 155 Jarvis, DVP North. Westbound: 155 Sherbourne/Jarvis, 154 Yonge/Bay/York, 153 Spadina/Lake Shore, 149 Dunn/Jameson. Exit 157 to Lake Shore Blvd East is gone. (Wikipedia lists no eastbound exit at Jarvis; OSM maps the ramp, use OSM.)

**Don Valley Parkway exits** (km from the Gardiner) [W]
| No. | Name | km | Northbound | Southbound |
|---|---|---|---|---|
| (none) | Don Roadway, Lake Shore Blvd | 0.0 | entrance | exit |
| 1 | Richmond St ("Downtown"), Eastern Ave | 0.8 | entrance | exit, ramp nose at world (2331, -226) |
| (none) | Queen St / Dundas St / Danforth Ave | 1.2 / 1.6 / 2.7 | entrances only | (none) |
| 3 | Bayview Ave, Bloor St, Danforth Ave | 3.8 | exit, (2491, -2828) | exit, (2542, -2923) |

North of the map: 7A, B Don Mills Rd S, N 7.0; 10 Eglinton Ave E 10.0; 11 Wynford Dr 10.7 (southbound exit, northbound entrance); 12A, B Lawrence Ave E, W 11.8; 14 York Mills Rd 14.0; Highway 401, then Highway 404, 15.0.
TTC and wayfinding signs: section 9.
## 7. Road markings
Sources: City drawings T-310.xxx, T-315.xxx, T-504.xx, T-603.xxx [C]; OTM Books 11, 15, 18 [O]; photos [P]. All lines white unless stated. Thickness 2 to 3 mm for thermoplastic, 0.5 mm for paint.
### 7.1 Lines
| Marking | Width | Pattern |
|---|---|---|
| Lane line, city streets | 0.10 | 3.0 dash, 6.0 gap |
| Lane line, Gardiner and DVP | 0.10 | 3.0 dash, 9.0 gap |
| Continuity line (exits, lanes that end) | 0.20 | 3.0 dash, 3.0 gap |
| Bus-bay and parking-lane edge | 0.10 | 1.0 dash, 1.0 gap |
| Centre line | 0.10 **yellow** | single solid; double (0.10 + 0.10 gap + 0.10) only where passing must be banned on wide roads; none on local streets except a 10 to 15 m tail at stop signs |
| Solid lane line before signals, crossovers | 0.10 | about 15 to 36 m |
| Edge line | 0.10, 0.20 near ramps | white right, **yellow left** on divided roads and expressways |
| Reserved lane line (bus, bicycle, taxi) | 0.20 | solid; dashed 1.0/1.0 where turning traffic may enter |
| Bike lane line | 0.10 to 0.20 | solid; dashed 1.0/1.0 at conflicts, 0.5/0.5 at crossings |
| Contraflow bike lane line | 0.20 yellow | solid, or dashed; on Palmerston yellow dashes with a hatched box |
| Bike buffer | two lines, 0.5 to 1.0 apart, hatch 0.10 to 0.20 at 30 to 45° every 3 to 12 m | traffic-side line 0.20 |
### 7.2 Crosswalks and stop bars
- **Every signalized crossing** [C, T-310.030-5]: 3.0 wide between two solid 0.10 lines; bars 0.60 wide, gaps 0.60, full 3.0 long, **parallel to the traffic flow** even on skewed crossings; first bar starts 0.50 or more from the curb. Stop bar 0.50 thick, 1.0 before the crosswalk, from the centre line to the curb (over the bike lane it is set separately). A median nose stops 0.30 short of the crosswalk.
- Stop signs: bar 0.50 thick, 1.0 before the crosswalk lines if any (then the crossing is 2.5 wide), otherwise 1.25 to 4.0 back from the cross street's edge. Most minor side streets have **no** crosswalk paint at all [P].
- Pedestrian crossover [C, T-310.030-6]: 3.0 with 0.60 bars, **double** 0.15 lines on both sides; white X 6.0 long × 2.5 wide, strokes 0.10, one per lane, starting 30 m before; solid lane line over that 36 m. New type: yield line of shark's teeth 0.30 wide × 0.45 long (floating stops) or 0.60 × 0.90 (roads) with 0.30 gaps.
- Old crossings, never repainted: just the two 0.10 lines, about 3 m apart, with ghost bars. At signals 89 % are ladders and 9 % two lines; away from signals about half have no paint, a quarter ladders, a quarter two lines [D].
- Platform crossings at floating stops: bars 0.30, gaps 0.30.
### 7.3 Symbols (metres, x to the right, y along travel, origin at the bottom centre)
```
arrow_straight  (.13,0)(.13,1.35)(.36,1.05)(0,3.45)(-.36,1.04)(-.13,1.35)(-.13,0)
arrow_right     (.13,0)(.13,1.11)(.14,1.23)(.19,1.32)(.3,1.42)(.41,1.48)(.53,1.51)(.68,1.5)(.6,.8)(1.19,1.94)(.54,2.99)(.67,2.2)
                (.54,2.21)(.44,2.21)(.32,2.19)(.18,2.14)(.07,2.07)(-.03,1.97)(-.09,1.86)(-.13,1.64)(-.13,0)          left = mirror x
arrow_str_right (.13,0)(.13,.45)(.15,.55)(.21,.65)(.3,.72)(.43,.79)(.56,.82)(.68,.82)(.63,.15)(1.21,1.26)(.53,2.31)(.68,1.52)
                (.56,1.53)(.47,1.53)(.35,1.51)(.26,1.48)(.13,1.4)(.13,2.69)(.39,2.43)(.01,4.86)(-.35,2.43)(-.13,2.69)(-.13,0)
```
- Arrows sit in the lane centre, first one 2 to 5 m behind the stop bar, repeated every 25 to 30 m, 2 or 3 per turn lane (est.); turn lanes also carry ONLY.
- Letters: 1.80 tall × 0.45 wide each [C], 2.4 to 3.0 tall on wide roads (est.); STOP is 2.4 wide overall; words read outward (first word nearest the driver).
- Diamond for reserved lanes: 1.0 wide × 4.0 long, stroke 0.15 to 0.20, white, every 50 to 100 m; on Spadina it is white on the red patch.
- **Bicycle** 1.0 × 2.0, then a 1.5 gap, then an arrow 0.5 × 1.5 (head 0.58 long, shaft 0.11). Geometry in the 1.0 × 2.0 box: wheels are ellipses centred (0.20, 0.70) and (0.80, 0.70), half axes 0.195 × 0.69, frame lines (0.31, 1.87)-(0.31, 1.69)-(0.18, 0.70), (0.30, 1.52)-(0.54, 0.75), (0.62, 1.59)-(0.785, 0.75), top tube block x 0.31 to 0.62 at y 1.58 to 1.69, saddle triangle x 0.56 to 0.66 at y 1.79 to 1.90. The manual's thin strokes (0.015 to 0.05) are drawn 0.06 to 0.08 wide on the street, with 20 to 30 mm stencil breaks [P]. Bike-lane diamond 0.52 × 2.0, stroke 0.10. One set every 300 m or less, 30 m with many driveways, and after every junction.
- **Sharrow:** the same bicycle under two chevrons (1.0 wide, 0.6 rise, 0.10 stroke, 0.10 gap between them), every 75 m or less and 10 m past junctions, 1 m from the edge or parked cars, or in the lane centre on narrow streets.
- **Double chevrons and dashed guide lines** carry the bike lane through big junctions (Yonge/Crescent, Peter/King, Harbord/Robert) [P].
- **Elephant's feet:** 0.40 squares, 0.40 gaps, both sides of a cycle crossing beside the crosswalk.
- Speed hump: white arrow 1.5 long × 0.6 wide in the ramp, one per direction. Railway X where needed.
### 7.4 Coloured surfaces
- **Green** marks conflict zones, not whole lanes: patches 3 to 15 m long at side streets, driveways and lane crossings, solid, or bars 1.0 on, 1.0 off; bike boxes at signals the full lane width × 4 to 5 m deep with a white outline and bicycle (College/St George); 3 × 3 m patches with two bicycles and arrows (Portland); turn boxes 3.5 × 2.0. Worn through to asphalt at 15 to 20 % within 2 years [P].
- **Transit red** (dark brick) with a 0.10 to 0.15 yellow or white edge and white diamonds: Spadina approaches and stop areas, Queensway/Roncesvalles, parts of King and Bathurst (the 2025 to 2026 priority lanes) [P]; it lies in rectangles on the concrete slab, broken at the rails.
- **Blue** with white outline: the Martin Goodman trail crossings on Queens Quay; the trail's centre line is a double stripe, blue and green, 0.10 each, with white dashes between [P]. White pebble pattern in mixing zones.
### 7.5 Parking, humps, transit streets
- Paid street parking: white L and T marks, 0.10 lines, stall 5.5 to 7.5 long × 2.5 wide where marked at all; most streets have only signs. No parking within 3 m of a hydrant [K] (marked stalls keep 4.6 m [C]) or 9 m of a corner (15 m at signals) [K].
- Speed hump: 4.0 long × 75 mm high, sinusoidal, curb to curb less 0.3 m each side; speed cushions 1.8 wide, 4.0 long with 0.8 to 1.7 gaps between them [C, T-504.02, -03].
- **King Street, Jarvis to Bathurst** (transit priority corridor) [W][P]: one lane each way on the track slab, no through traffic, right turn only at most signals (white arrows, ONLY, green straight-arrow signals for transit and bicycles), no left turns, no street parking. Curb lane alternates between far-side stop platforms, taxi stands, loading bays, planters, patios and Muskoka chairs. Edge of the lane: white flex posts and 0.20 solid line. Sign cluster at each signal: no left, no straight, TTC VEHICLES EXCEPTED.
- Streetcar stops without a platform: riders step into the curb lane, cars must stop behind the open doors: no road marking except a stop bar in some places, sign on the car.
- No yellow box junctions and no zig-zag lines in any photo [P]; a few core junctions may have white hatching against blocking [K, unsure].
## 8. Curbs, sidewalks, ironwork
### 8.1 Curb and sidewalk [C]
- Curb: concrete, top 0.18 wide, face 0.15 high leaning 20 mm, edge radii 25 to 30 mm; gutter pan 0.30 with 2 to 4 % fall to the curb; joints every 6 m. Old streets have lower curbs (0.08 to 0.12) after resurfacing and granite or steel-faced corners in the core [P].
- Sidewalk 2.1 or more (1.8 on local streets), 2 % fall, 130 to 180 mm thick, trowelled joints every 1.5 m or so (est.), light broom finish across the walk, smooth 50 mm border at each joint, contractor stamp with name and year (about 0.2 × 0.1) once per block.
- Corner ramps: slope 5 to 8 %, flush curb over 1.5 m or more, tactile plates 0.61 deep along the whole curve: **cast iron, rust brown** (yellow only on platforms and in some private works). Domes 22 to 25 mm at the base, 12 to 15 at the top, 5 high, 55 to 63 apart.
- Boulevard strip: concrete with tree pits, red-brown interlock pavers or brick bands (Bloor, King/Bathurst), granite slabs (Bloor-Yorkville, Front, Bay), grass on residential streets with asphalt repairs.
- Bike curbs: precast 2.00 × 0.20 × 0.15 with 0.4 to 1 m gaps; poured curbs 0.20 to 0.31 wide, 0.15 high; **low-wall barrier** 3.00 × 0.45 × 0.45, 759 kg, end unit 1.2 long sloping from 0.45 to 0.15; white flex posts 0.08 dia × 0.90 to 1.0 with two reflective bands, two per unit, yellow ones on Portland.
- Refuge island hoops: galvanized 48 mm tube, 0.90 wide × 0.90 high, corner radius 0.15, mid rail at 0.25, gaps 0.15. Splash guard railing: black aluminium panel 1.46 × 0.98 with arched top rail and perforated sheet.
### 8.2 Ironwork
| Item | Size | Look |
|---|---|---|
| Maintenance hole | cover 0.60 to 0.66 dia in a 0.80 round frame | square waffle ("Toronto Hydroelectric System", McCoy), radial studs with SEWERS (Wotherspoon), segmented WATER cover with blue paint |
| Catch basin | 0.60 square frame, slotted herringbone grate, sometimes round grate in a square frame, sits in the gutter 20 mm low | rust brown, leaves and slush around it; one every 60 to 90 m per side and just upstream of crosswalks (est.) |
| Water valve | 0.15 dia | lid with W; hundreds |
| Gas valve, survey bars, telecom lids | 0.10 to 0.15 dia; 0.6 × 0.9 to 1.2 × 2.4 rectangles | concrete-filled steel lids with BELL, HYDRO vault gratings in the core |
| Utility cuts | 0.6 to 2 m wide rectangles, often along the curb | darker or lighter asphalt with sealed edges, 10 to 20 mm sunk |

Density in downtown streets: one round cover every 12 to 20 m of road, clusters of 4 to 8 at junctions (est.). Steam rises from some covers in the financial district and hospital row in cold weather (district steam) [K].
## 9. Street furniture
City contract with Astral, 2007 to 31 August 2027: about 10,500 litter bins, 5,359 shelters, about 145 information pillars, benches, publication corrals, postering boards and columns [C]. Boxes and boards carry a small "astral" plate.
### 9.1 TTC stop pole (`sign_ttc`) [P]
- Slim double-sided blade, 0.20 wide × 1.05 tall × 0.03 thick (est., aspect 1:5.1), at the top of a round 60 mm grey steel pole, top at 2.9; or strapped to a hydro or lamp pole with two dark bands at the same height.
- From the top: **red cap** 9 % of the height with the white-outlined TTC logo; white body; vehicle pictogram (streetcar or bus) in a black rounded square; blue wheelchair square; route boxes 80 % of the width, rounded: red with white digits (regular), green (9xx express), white with blue outline and moon, or navy #00357F (3xx night); black "Next vehicle" panel with blue #0048AF header, text number and stop ID; **red base strip** 5 %. Orange boxes for Line 5 shuttles.
- Position: near the front door, 0.60 from the curb, about 7 behind the stop bar at near-side stops [C]. Older stops: 300 × 450 white plate with red TTC logo and pictogram on a perforated post.
- The TTC logo is a registered mark. The game does not draw it.
### 9.2 Shelter (`shelter`) [C][P]
- Full shelter 3.5 long × 1.6 deep; canopy only 3.0 × 1.0. Four grey posts 0.14 dia on domed feet 0.27 dia, two longitudinal tubes at 2.6 with round end caps lettered TORONTO, 3 or 4 curved flat ribs, **arched pale-green glass roof** with dot pattern, crown at 2.85 to 2.9, overhang 0.3 to 0.4 front and back.
- Walls: clear glass 10 mm on back and one end, 0.15 gap at the bottom, two white lines at 1.0, blue strip 0.15 high at 2.25 with the street name in white, TTC map sheet about 0.6 × 0.9.
- One end is the **ad box**: 1.35 × 2.0 × 0.20, lit poster 1.20 × 1.80 on both faces, about 300 to 500 cd/m² at night (est.), "astral" on the foot. Bench: dark brown slats, 1.2 to 1.5 long, seat 0.45, on one oval pedestal, 3 low hoop arms on some. Roof lights 4000 K, on when somebody is inside.
- Placed 0.8 to 1.2 back from the curb, back wall towards the buildings or, on narrow sidewalks, towards the road; stop pole about 3 m ahead [C].
### 9.3 Streetcar platforms
| Place | Description [P], sizes mostly (est.) |
|---|---|
| Spadina, Queens Quay (right of way) | concrete islands 0.15 to 0.18 high, 2.4 to 3.0 wide, 32 to 40 long, far side or near side; grey glass shelters in a row over 8 to 12 m, ad panel, galvanized or stainless rail on the car side; yellow tactile strip 0.61 deep; upstream nose with a 0.9 high concrete deflector, hazard board and keep-right sign; teal (Spadina) or black (Queens Quay) poles in the median |
| Queens Quay | granite setts beside the track, black poles, yellow steel bollards 1.10 × 0.17 dia with four black bands at the track entrances, DANGER, DO NOT ENTER boards, STREETCARS EXCEPTED tabs |
| King Street | modular **dark grey ribbed deck** laid in the curb lane, level with the sidewalk, 30 to 35 × 2.4 to 2.8, black and white zigzag end blocks, short black ramp with white triangles, yellow tactile strip 0.6 from the edge, white flex posts with black feet every 2 to 3 m; painted jersey barrier upstream |
| College, Bathurst, Roncesvalles, Dundas | concrete bump-out with the **bike lane running over it** level with the sidewalk; asphalt or concrete cycle strip 1.5 wide with a 0.6 × 1.5 white triangle on each ramp (1:8 to 1:12), yellow tactile strips, big white DO NOT STAND letters |
| New floating stops [C, T-603.062] | platform 3.3 to 3.6 wide, 16 per bus, 38 for two streetcar lengths; clear width 2.4 to 3.0; cycle track 1.5 behind with 0.3 buffers; shelter; Wa-33 board on the nose |
### 9.4 Subway entrances and signs [P]
- Stair in the sidewalk: opening about 2.7 wide × 6 to 8 long, parapet walls 1.07 high, end posts 0.22 to 0.30 wide. Osgoode: exposed-aggregate concrete outside, dark green-black slate tile inside, black sign 1.1 wide on the far wall with thin yellow top line, "Osgoode" in white mixed case, train pictogram, "Subway". St Andrew: speckled grey granite, glazed teal vertical tile inside (#0A4A5C), black panel with white capitals, yellow disc "1", blue wheelchair. Stainless handrails, yellow wrap at the first step, recessed wall lights, 2700 to 4000 K glow from below.
- **Lit TTC box sign** on a stainless pole 0.13 dia: 1.4 wide × 0.6 high × 0.25 deep, top at about 3.9, logo in white and red on both faces, dark sides.
- Line discs: 1 yellow, 2 green, 4 purple, 5 orange. Pavilion entrances: gabled glass box with granite piers (King/University), or a door in an office tower under the box sign.
### 9.5 Bins and benches
- `bin`, **new type** (since 2024, over 2,000 places, to be the commonest by September 2027 [C]): black powder-coated steel box 1.25 W × 0.60 D × 1.20 H (est.), lid curved and overhanging at the front, **three openings** side by side (Litter, Litter, Recycling), each 0.33 × 0.20, blue-grey band under them with white words and symbols, two doors with a dimple pattern (about 24 × 8), recessed plinth 50 mm, Toronto logo.
- `bin`, **2007 type** (still most): rounded grey plastic body 1.25 H × 0.69 W × 0.60 D (est.) with pale mint lid, dark "Litter / Recycling" band, foot pedal, dimples; double version 1.0 wide. Grey steel frame. Full, sticky, tagged.
- Recommended mix downtown in 2026: 40 % new, 60 % old (est.). Always at corners, stops, subway stairs; every 60 to 100 m on main streets.
- `bench`: grey cast or steel frame with dark brown or grey slats, standard 1.8 × 0.6 × 0.80, mini 1.2; seat at 0.45, 3 arms (est.). Queens Quay: long curved ipe slat benches 0.6 deep on steel frames. Granite cubes at plazas.
### 9.6 Bikes
- `bike_ring` [P, measured]: galvanized post 60 mm dia × 0.89 tall with a domed cap; **ring** outer dia 0.43 of flat cast aluminium 45 mm wide, held by two hubs 70 mm dia, whose centres are 0.371 apart, upper hub 0.186 below the top, lower hub 0.333 above grade; raised letters CITY OF TORONTO left, LOCK BICYCLE TO POST right. Dull grey, no paint. Often a lone post without its ring, or with a stripped frame. In rows 1.5 to 2.0 apart, 0.45 to 0.6 behind the curb, parallel to it. 50 % occupied in summer, 15 % in winter (est.).
- Bike corral: one parking bay in the curb lane, up to 14 bikes, flex posts at the ends, May to November [C].
- `bikeshare_station` [P]: heavy steel ground plates 1.5 deep, dock wedges dark grey, 0.75 high, pitch about 0.76, median 17 docks (11 to 28) [D]; at one end a kiosk post with two small **solar panels** on a curved arm at 3.0 and a black map and ad panel 1.0 × 2.2 with white header ("King / Brant"). On the road the station is boxed by a white line with flex posts. 360 stations in the area [D]; 1,060 stations, 10,400 bikes, 2,100 of them electric in the whole city [W].
- Bike Share bike: black step-through frame, 26 in wheels, **orange fenders and skirt** (Tangerine), front basket or rack, orange and black grips, 1.80 × 1.10 × 0.62, 23 kg; electric version all orange body with thick down tube [P][K].
### 9.7 Letter boxes [P, two photos measured]
- `mailbox`: straight-sided steel box, front (sidewalk side) 0.55 wide × 1.32 high, depth 0.55, the roof slopes down to about 1.15 at the street side (est. scale). Lower third (0.42) is a **grey ribbed skirt** on four feet, 7 ribs per face. Above it red with a dense collage of tilted postal codes (S4N, H9X, K4A) in navy, light blue, white and grey, letters 20 to 90 mm tall, "Canada" wordmark in white at the bottom.
- Front, fractions of the height from the top: red cap 0 to 0.03; dark slot with red pull bar to 0.09; sloped white collection label to 0.12; **navy plate** CANADA POST / POSTES CANADA with the red and white roundel to 0.22; seam 0.28; square handle recess 0.29 to 0.35 left; lock 0.45; door seam 0.67.
- Often in pairs. In Kensington or Queen West covered with stickers, tags and wheat paste to 70 %.
- `relay_box`: same footprint, taller (1.4), plain grey-green, no slot. Community parcel lockers only in towers.
### 9.8 Hydrant (`hydrant`) [P, scaled from 0.40 m across the hose caps (est.)]
| Part | y from the sidewalk | Diameter |
|---|---|---|
| black lower sleeve with rolled top rim | 0 to 0.40 | 0.19 at the foot, 0.25 above 0.13, rim 0.26 |
| yellow barrel, tapering up | 0.40 to 0.66 | 0.185 to 0.145 |
| hose head | 0.66 to 0.77 | 0.24, two caps at y 0.72, each 0.10 dia, with pentagon nut and chain |
| bonnet, flange, dome, operating nut (black) | 0.80 to 0.94 | 0.165, dome 0.13, nut 0.04 |

Newer type: smooth cylinder 0.20 dia, 0.80 tall, flat dome, large black Storz cap 0.15 dia towards the road, blue reflective ring, yellow body to the ground. All yellow, never red; paint chalky, rust at the bolts. 0.5 to 1.0 behind the curb, every 90 to 120 m (est.). In winter a thin flag rod or bare; dug out of the snow bank.
### 9.9 Pylons, pillars, columns
- **TO360 wayfinding pylon** [P]: flat blade 0.45 W × 0.12 to 0.15 D × 2.6 H. Slanted-top mint header (12 % of the height) with round symbol, district name, crossing streets; black-navy middle with arrows, then a pale blue-green map; stone-grey metal foot (30 %). Finger-post version: green cap, black blades ("FORT YORK →").
- Information pillar (about 145, main streets and squares): black and grey slab 1.35 W × 0.35 D × 2.6 H (est.), map on one side, lit 1.22 × 1.83 poster on the other [C].
- Postering column: dark green cylinder 0.9 dia × 2.4 H with a black cap, layered posters (Spadina/Dundas) [P].
- Public toilet: grey and glass rounded cabin 3.5 × 2.2 × 2.9 (Queens Quay/Rees, a few others) [K].
### 9.10 Parking machine (`pay_station`) [P]
Old: black square column 0.25 × 0.25 with a wider cabinet 0.43 W × 0.69 H and a tilted roof with solar panel, total 1.8 to 1.9. New (Flowbird, 2025 onward): textured black cabinet 0.35 W × 0.30 D × 1.6 H with chamfered cap and a black solar pod, champagne-silver front plate, small screen, tap reader, green side stickers. Green and white "P" roundel, 4-digit location number. One per 60 to 80 m of paid street parking, one side only (est.). A green P disc stands on a post beside it.
### 9.11 Smaller things
| Item | Numbers |
|---|---|
| `news_box` | steel or plastic boxes 0.45 × 0.40 × 1.15 to 1.25, sloped glass door, red, blue, yellow, green, white; now mostly free weeklies, real-estate and job papers, half empty and tagged; City corrals hold 2 or 4 in a grey frame [C]. Far fewer than in 2010: clusters of 2 to 5 at subway stairs and main corners |
| `planter` | grey exposed-aggregate or smooth concrete, round 1.2 dia × 0.75 or square 1.5 × 1.5 × 0.9; BIA planters; black plastic-lumber boxes 1.8 × 0.6 × 0.7 with white dotted and yellow reflective tape on King and Portland [P] |
| Tree pits (`tree_guard`) | 1.2 × 1.2 mulch pit flush in concrete, or 1.2 × 3 to 10 open planters with 0.45 low curbs or steel hoops; square cast-iron or steel grates in the core; black gravel on Queens Quay; green watering bags May to October; black mesh trunk guard 0.3 dia × 1.2. Trees every 8 to 10 m |
| `bollard` | City black steel 90 mm × 0.90 with 70 and 80 mm reflective bands [C]; yellow driveway pipe 0.15 × 1.1 to 1.2; teal pipe with reflective tape (Kensington); stainless 0.15 × 1.0 (Bay, Front, Union); black removable slim posts on cycle tracks |
| Utility boxes | Bell cross-connect cabinets 1.2 W × 0.5 D × 1.5 H, grey-green or beige; many painted with **murals** (whole-box scenes, birds, portraits); Rogers and hydro boxes 0.6 × 0.4 × 1.0 [K] (est.) |
| `hydro_box` | green pad transformer 1.1 × 1.0 × 1.2 (est.), side streets and new condos only; downtown they are vaults under gratings |
| Salt box | yellow plastic 1.0 × 0.7 × 0.8 with sloped lid [P] |
| `phone_booth` | dying out: OSM still lists 83 in the area, almost all undated [D]; use at most one in three of those spots (est.). Stainless half-booth with blue Bell trim, 0.9 × 0.9 × 2.1 (est.), scratched and tagged |
| `bin_res`, `bags` | City carts 75, 120, 240, 360 L [C]: about 0.48 × 0.55 × 0.95 up to 0.65 × 0.85 × 1.15 (est.). Garbage black-grey, recycling **blue** (#3E485D in shade), organics small **green** 0.45 × 0.50 × 0.95. Out at the curb one morning a week per street, in groups of 2 or 3 per house. `bags`: main-street shops put clear and black bags and flattened cartons at the curb after 18:00 on collection days [K] |
| `muskoka_chair`, `umbrella_beach` | chair 0.80 W × 0.95 D × 1.00 H, slats 90 to 140 mm; bright colours on King, Portland, white on Sugar Beach, yellow at HTO Park [K]. Umbrella: pale pink, 36 of them at Sugar Beach, 2.75 dia, 2.6 to 2.8 high, fixed steel mast (est.) |
## 10. Construction kit
There is always construction: put a site or lane closure in view from about one downtown junction in three (est.).

| Item | Numbers | Look |
|---|---|---|
| `barrel` drum TC-54 [O] | 1.00 tall, 0.36 dia at the bottom, 0.33 at the top; bottom band 0.20, then 0.10 bands: four reflective **orange** alternating with **black** | plastic, black handle cap, black rubber ring base 0.50 dia × 0.08 (1.4 × the drum); dented, dirty, one in five leaning or fallen. Night: orange bands glow, a few with amber flasher 0.18 dia |
| `cone` TC-51 [O] | 0.70 tall (B) or 1.00 (C); base 0.36 square black or orange; one white reflective collar 0.10 to 0.15, placed 0.10 below the top | cheap private cones have no collar |
| Tall marker TC-52 [O] | flat panel 0.20 × 0.90, nine 0.10 bands black and orange, bottom 0.30 up, on a rubber foot | lane edges, bike lanes |
| `barrier_wood` barricade TC-53 [O] | one to three rails 0.20 deep × 1.2 to 2.4 long, top at 1.00, 45° black and reflective orange stripes 0.10 wide | orange A-frame legs, sandbags |
| `barrier_jersey` | 0.80 to 0.82 high, 0.60 base, 0.20 top, 3.0 to 4.0 long, about 0.6 t per metre (est.; OTM gives no size) | grey concrete, lifting slots, black tyre marks, orange-black or yellow-black marker on the ends; plastic water-filled versions orange and white; painted ones on King |
| `fence_construction` | panel 1.83 to 2.4 high × 2.9 long, 38 mm galvanized frame, mesh 50 × 150 mm, clamps, on concrete or steel feet 0.7 × 0.2 [K] | green or black windscreen fabric with the builder's name, sagging |
| Crowd barrier, City type [C, T-216.02-12] | 2.29 long × 1.14 high, 25 mm tube, two mesh panels 1.10 × 0.50 (100 mm squares), triangular foot 0.61 deep; **yellow** | streetcar track works |
| `hoarding` | plywood 2.44 high, panels 1.22 wide, 38 × 89 mm studs behind, top cap; on concrete blocks or in the curb lane behind jersey barriers | solid colour: dark green, blue, black, grey, white; Metrolinx yellow with pink and black graphics and a 0.4 black top band (King/Bathurst); black with yellow and pink (Queen/University); posters, tags, "Post no bills", permit sheets, developer renderings |
| Covered walkway | scaffold frames 1.5 wide, 2.4 to 3.0 clear height, every 2.1 to 3.0, plywood deck and 0.6 to 1.0 parapet, strip lights | along towers under construction, 20 to 60 long |
| Steel road plates | 1.5 × 3.0 to 2.4 × 6.0, 25 mm thick, asphalt feathered at the edges, rust with polished tracks | loud bang when driven over; signed STEEL PLATE AHEAD |
| Trailers, bins | site trailer 3.0 × 12 × 3.2 white with blue trim; roll-off bin 2.4 × 6.7 × 1.8 navy, green, orange, rusty; portable toilets blue, 1.1 × 1.2 × 2.3 | parked in the curb lane |
| Sidewalk shed for pedestrians | plywood ramp, orange mesh, SIDEWALK CLOSED USE OTHER SIDE | |
| Façade retention | dark-green steel frames holding old brick fronts, 3 to 5 storeys (King/Bathurst) [P] | |

**Tower cranes.** 15 to 40 in the skyline from most viewpoints downtown (est.; Toronto has had the most cranes of any North American city for years [K]).
- Hammerhead: mast 2.0 to 2.3 square lattice, height 60 to 250 (tied to the building), jib 55 to 70, counter-jib 15 to 18, cat-head or flat top, cab under the jib, hook block. Colours red-orange with blue slewing ring, cream-yellow, white.
- Luffing jib (common in tight downtown lots): jib 45 to 60, raised 30 to 75°, red A-frame, white mast, name boards on the counterweight.
- Red aviation lights at the jib tip, cat-head and mast; some outlined with white LED in winter. Jibs weathervane freely at night and in wind.
- Base in a hole behind hoarding or beside the frame; concrete frames rise with orange or blue edge netting, red-brown shores, hoist on the outside.

**Lane closure recipe** (40 km/h street) [O, simplified]: road-work diamond 30 to 50 m ahead, second sign 20 m further, then a taper of 10 to 15 drums over 25 to 35 m, drums every 3 to 6 m along the site, one arrow board or barricade at the head, DETOUR or lane-ends sign, sidewalk closed at both corners, a parked pick-up with amber light bar, 1 to 4 workers in orange vests with yellow-silver X, white, yellow or orange hard hats, paid-duty police officer in lime vest at signals.
## 11. Vendors, patios, billboards
- **`hotdog_cart`** [P, scaled from eye height 1.65]: steel cart 1.8 to 2.0 × 0.9, counter 0.95 to 1.05 high, propane grill with diamond-plate front, **rigid or vinyl awning in red and yellow** 2.6 to 2.7 wide, edge at 2.0, lit sign box above to 2.7 (about 1.6 × 0.6), price board panels in front (0.8 high), condiment tray, coolers, small generator, 2 to 4 cones, sometimes a red canvas booth attached, City plate "MET LIC. 921". Umbrellas are the older look; most stands I saw have an awning. Places: Front/Bay, Queen/Bay (City Hall), Yonge/Dundas, Queens Quay/Bay, University hospitals. Steam and smoke, 10 to 23 h.
- **`food_truck`**: step van 7.0 to 8.0 × 2.4 × 3.2 (est.), white or fully printed, serving hatch 2.4 × 1.0 at 1.2 with awning flap, menu board, LED strip, generator hum. City Hall (Queen/Bay) has a permanent row of white chip trucks [K]; others at Front, Yonge/Bloor, parks. Queue 3 to 12 people at noon.
- **`patio`** (CafeTO, mid May to October, a few winter patios) [P][K]: in the curb lane or on the sidewalk. Fence of horizontal cedar boards (8 × 140 mm, 1.15 to 1.30 high) on black posts every 1.7, or black steel railing 0.95 with planters; plywood or composite deck level with the sidewalk; concrete or water-filled barriers or planters with yellow-white reflective tape at the traffic end, hazard board; tables 0.7 square, black folding or woven chairs, umbrellas 2.4 to 2.7 dia (black, white, beer brands, red), string lights on 2.5 posts, menus, flower boxes. Length 6 to 12 (1 or 2 parking stalls), 2.0 to 2.4 wide. Densest on King West, Queen West, Ossington, College, Dundas West, Danforth, Church, Kensington, Yorkville.
- Shop life on the sidewalk: fruit stands with green turf steps and scales (Spadina, Kensington, Chinatown), clothing racks, sandwich boards 0.6 × 0.9, flower buckets, bikes at posts, newspaper and flyer racks.
- **`billboard`** [P]: rooftop V-shape on steel lattice, faces 3.05 × 6.10 (10 × 20 ft) with rounded corners, or 4.3 × 14.6 superboards by the Gardiner (est.), bottom 3 to 6 above the roof, lamps on arms below or LED. Wall murals and painted ads. LED faces: up to 5,000 cd/m² by day, 300 at night [K]. Yonge/Dundas: LED tower 10 × 40 m portrait and screens on every façade, moving images. Gardiner: 10 to 15 large LED boards between Dufferin and Spadina.
- Bike-courier and ride-hail clusters outside McDonald's, malls and ghost kitchens; loading vans double-parked with hazards, 08 to 11 h.
## 12. Vehicles
### 12.1 Streetcar: Flexity Outlook [W for the data; P for geometry, photos of 4401, 4407, 4413, 4425, 4460, 4527, 4643]
| Data | Value |
|---|---|
| Size | 30.20 × 2.54 × 3.84 (over roof equipment); 48,200 kg empty; 70 seats, about 130 riders at normal load |
| Fleet | 264 cars, numbers 4400 to 4663; single-ended; doors on the right side only; the left side is all windows |
| Modules, from the front | 7.35 / 5.15 / 5.20 / 5.15 / 7.35 long; **hinges at 7.35, 12.50, 17.70, 22.85** (est., from a side photo corrected for perspective) |
| Bogies | under modules 1, 3 and 5, centres at about 5.1, 15.1, 25.1 from the front (est.), wheelbase 1.85, wheels 0.60 (est.); hidden behind boxy red skirt covers 3.3 to 3.7 long that stand 40 mm proud. Modules 2 and 4 hang between their neighbours |
| Motion | 70 km/h maximum, about 1.2 m/s² start, 1.4 m/s² service stop (est.), 10.97 m tightest curve. Stop time 15 to 40 s |

Side bands (y above the rail): red skirt 0.30 to 0.88, white 0.88 to 1.28, **black glass band 1.28 to 2.79**, white 2.79 to 3.10, red cantrail and curved roof edge above 3.10. The black band is flush glass with black pillars, small tilting top windows. Bellows between modules: matt black, ribbed, 0.55 wide, full height. At the front the white upper band curves down as the A-pillar, sweeps behind the bumper in an S and becomes the white valance; the red skirt starts behind it in the same curve.
Front, from the bottom: red lip 0.16 high, white valance 0.36, projecting **red bumper** 0.26 (stands 0.10 proud), red lamp panel 0.32, curved black windscreen 1.94 high with the amber sign in its top 0.30, red roof hood 0.62 with the white fleet number (0.14 high digits) in the centre and two **blue lamps** 0.13 dia at ±0.80. Lamp panel per side: outer round lamp 0.16 dia (amber ring or fog), inner headlamp 0.19, white LED strip 0.40 × 0.05 inboard with amber strip. One large wiper. Amber run number ("04") low in the windscreen. White camera pods on arms instead of mirrors.
Doors (right side): single leaf behind the cab at 2.0 to 2.9, double 1.30 wide in module 2 (centre about 10.0) and module 4 (about 20.2), single near the rear at 27.5 to 28.4 (est.); black glass, floor 0.33, yellow edges, button with green ring; ramp at door 2, bicycle rack at door 3. While loading, red LED strips and the rear plate tell cars to stop.
Rear: same shape, narrower window, two red lamps on the hood, amber route sign, white lettering "DO NOT PASS OPEN DOORS", white panel with round red tail lamps, dark lenses and red strips, red bumper with a "We stop. You stop." plate, dark-red valance; stowed trolley pole and rope on the roof.
Roof: grey equipment boxes 0.35 to 0.45 high on all modules, black cables, **single-arm pantograph** over module 2 to 3, head 1.55 to 1.60 wide, two carbon strips, ends bent down; red-grey insulators. Red TTC logo on the upper white band of modules 2 and 4; black fleet number on the white band behind the cab. About 1 car in 15 wears a full advertising wrap (est.).
Interior: grey floor, white-grey walls, yellow poles, red seats (blue for priority), 4000 K ceiling lines: at dusk the lit windows are the brightest thing in the street. Signs: "501 QUEEN / TO NEVILLE PARK", "504 KING / TO DUNDAS WEST STN", "505 DUNDAS", "506 CARLTON", "509 HARBOURFRONT", "510 SPADINA / TO UNION STATION", "511 BATHURST", "512 ST CLAIR", "503 KINGSTON RD". Sound: recorded gong (two strokes), soft electric horn, low whine, wheel squeal in curves, clack over switches.
### 12.2 Bus: Nova LFS 40 ft [W][P]
12.19 × 2.59 × 3.15 (hybrid 3.25), wheelbase 6.20, front overhang about 2.6, rear 3.4 (est.), tyres 305/70R22.5 (1.00 dia), 12.5 t empty (est.). Two doors on the right: front 0.9 (two leaves), rear 1.2.
Livery: red roof cap and upper edge, thin light-grey line, black glass band, white to light-grey band with red TTC logos, dark-red skirt; front with 5 amber markers, black sign glass with amber LED text and two blue corner lamps, white mask, round lamps, black bumper, **folding bicycle rack** with white-yellow stripes, blue wheelchair decal, black 4-digit number (8460); red wheel rims; some white roofs. Articulated version 18.29 long, two parts, on Dufferin [K]. Battery buses: same livery with green "eBus" decals [K]. Streets in the area with buses: Dufferin, Ossington, Bay, Jarvis, Sherbourne, Parliament, Wellesley, Harbord, Dupont, Avenue Rd, replacement buses on Queen [K].
### 12.3 Trains on the rail corridor
- GO [W]: BiLevel coach 25.91 × 3.00 × 4.85, trucks 2.59 wheelbase, two double doors per side, lozenge-ended two-deck body, riveted, two rows of windows. Locomotive MP40PH-3C 20.73 × 3.24 × 4.72, 129 to 134 t. Trains of 6, 10 or 12 coaches, one locomotive at one end, cab car at the other. **Two liveries mixed in one train:** old white with teal-green band (faded #62AFA0), new white roof, lime and dark green [P].
- UP Express: 2 or 3 bronze and grey diesel cars, 25.9 each. VIA: silver-grey or grey-yellow trains [K].
### 12.4 Emergency and service vehicles
| Vehicle | L × W × H, wheelbase | Look [P] |
|---|---|---|
| Police | Ford Explorer Police Interceptor 5.05 × 2.00 × 1.78, 3.03 [W]; tyre 0.763 | **dark grey metallic body with white doors** (since 2017), grey swoosh through them, black TORONTO POLICE, crest on the front door, white "To Serve and Protect" on the fender, white 4-digit car number on the rear quarter, mirrored POLICE in white on the hood, black push bumper, black steel wheels with chrome caps; roof bar blue, clear, red. Ontario police lights flash red and blue. Older white cars with blue and red stripes almost gone |
| Ambulance | Chevrolet Express cutaway with box 6.6 × 2.4 × 2.75, 4.04 (est.) | white, large blue angular star on the box side, blue AMBULANCE, "paramedic" in white, gold crest on the door, mirrored hood text, 3-digit number, red and white lights |
| Fire pumper | Spartan type 9.2 × 2.5 × 3.1, 5.0 (est.), 18 t | **dark red**, gold stripe with chequered ends, "TORONTO Fire", bare aluminium roll-up doors, chrome grille, call-sign plate ("P332"). Aerials 12 to 14 long |
| Canada Post step van | 6.5 × 2.3 × 2.75, 3.45 (est.) | white, red swoosh above a widening blue band, navy panel with red roundel; also white Transits and Transit Connects |
| Garbage truck | 9.0 × 2.5 × 3.6, 5.2 (est.) | City: white cab and white or green-grey body with blue Toronto logo; private: green (GFL, bright lime) and blue-white |
| Couriers [K] | Transit, Sprinter, ProMaster and step vans, table 12.6 | UPS dark brown #4A2C17 with gold; FedEx white with purple and orange or green; Purolator white, red and blue; Amazon dark blue-grey #232F3E with light blue smile; DHL yellow #FFCC00 with red; Uber and Intelcom in plain white vans |
| TTC and Toronto Hydro trucks | bucket trucks 8 to 10 long | white with red TTC stripe; hydro white with blue-green logo; Rogers red-white, Bell white-blue vans |
| Green P truck | Ford F-350 | white with green P roundel, number "B-29" |
| School bus | 11.5 × 2.4 × 3.1 | yellow with black rails, common at museums, ferry docks and schools at 08 and 15 h |
| Concrete mixers, dump trucks, flatbeds | 9 to 20 long | many: white, green, orange; muddy; the city's most typical heavy traffic |
### 12.5 Taxis and ride-hailing [P]
- **Beck** (most common): Toyota Camry. Hood, roof and trunk lid **teal-green**, everything else **orange** (sides, pillars, bumpers). White winged Beck name on the rear doors, white italic 4-digit number near the front door, white and orange roof lamp with phone number, black trim.
- Diamond: black Camry with orange hood and roof and orange script. City Taxi and others: white Sienna or Camry with yellow-olive side stripe; Co-op red and yellow [K].
- Taxis are about 2 % of moving traffic downtown, 10 % on Front, Bay, King and at hotels (est.). Ride-hail cars are ordinary Camry, RAV4, CR-V, Model 3, Elantra with a small lit decal in the windscreen: about 15 % of downtown traffic (est.).
### 12.6 Ordinary cars
Body-type mix, moving and parked, downtown (est., from the photo set): compact and mid SUV 45 %, sedan 26 %, hatch or wagon 6 %, pickup 7 %, minivan 4 %, van and truck 9 %, taxi and other 3 %. Battery-electric about 8 % (est.), mostly Tesla Model 3 and Y.

| Model (build generic versions of these) | L × W × H | Wheelbase | Tyre dia | Kerb kg |
|---|---|---|---|---|
| Toyota RAV4 2019 to 2025 | 4.60 × 1.86 × 1.70 | 2.69 | 0.724 | 1,560 to 1,700 |
| Honda CR-V 2023 on | 4.70 × 1.87 × 1.69 | 2.70 | 0.737 | 1,600 to 1,780 |
| Mazda CX-5 2017 on | 4.55 × 1.84 × 1.68 | 2.70 | 0.724 | 1,505 to 1,765 |
| Nissan Rogue 2021 on | 4.65 × 1.84 × 1.70 | 2.71 | 0.737 | 1,530 to 1,585 |
| Hyundai Tucson 2021 on | 4.63 × 1.87 × 1.69 | 2.76 | 0.724 | 1,490 to 1,700 |
| Honda Civic sedan 2022 on | 4.67 × 1.80 × 1.42 | 2.74 | 0.647 | 1,305 to 1,460 |
| Toyota Camry 2018 to 2024 (also Beck) | 4.88 × 1.84 × 1.45 | 2.82 | 0.669 | 1,480 to 1,660 |
| Toyota Corolla sedan 2019 on | 4.63 × 1.78 × 1.44 | 2.70 | 0.634 | 1,300 to 1,400 |
| Tesla Model 3 / Model Y | 4.72 × 1.85 × 1.44 / 4.75 × 1.92 × 1.62 | 2.88 / 2.89 | 0.669 / 0.712 | 1,610 to 1,840 / 1,900 to 2,000 |
| Ford F-150 SuperCrew | 5.89 × 2.03 × 1.95 | 3.69 | 0.815 | 2,000 to 2,400 |
| Dodge Grand Caravan 2008 to 2020 | 5.14 × 2.00 × 1.75 | 3.08 | 0.724 | 2,050 |
| Toyota Sienna 2021 on | 5.18 × 1.99 × 1.76 | 3.06 | 0.737 | 2,090 to 2,150 |
| Ford Transit, high roof, long | 5.98 × 2.06 × 2.78 | 3.75 | 0.712 | 2,350 |
| Mercedes Sprinter, high roof | 5.93 × 2.02 × 2.82 | 3.67 | 0.712 | 2,400 |
| Chevrolet Express, long | 6.20 × 2.02 × 2.10 | 3.94 | 0.774 | 2,400 |

Dimensions from the Wikipedia infoboxes; Corolla, Transit and Sprinter heights, tyres and weights partly [K]. Best sellers in Canada: 2022 RAV4, F-Series, CR-V, Ram, Silverado; 2020 also Tucson, Corolla, Civic, VW compact SUV [W]. Average car on the road is about 10 years old: mix 2008 to 2026 shapes.

**Paint colours, new cars, North America 2025** (Axalta [W]): white 31 %, grey 21, black 19, blue 10, silver 8, red 7, green 2, brown or beige 1, yellow or gold 1. For the older fleet on the road use white 25, black 22, grey 20, silver 13, blue 9, red 8, other 3 (est.). Finishes: white 60 % solid, 40 % pearl; the rest 80 % metallic (est.).
Hex set: white #E6E7E8, pearl #DEDDD8, black #0C0D0F, dark grey #3A3D41, mid grey #6B6F74, silver #A6A9AC, blue #1E3A5F and #2E5C94, red #8E1216 and #B3171C, green #2E3B30, beige #A59A88 (est.).
**Plates:** 305 × 152 mm, front **and** rear, white with blue characters "ABCD 123" with a crown in the middle, small blue ONTARIO above and slogan below; battery cars green characters; trucks black "AB 12345" [K]. Dealer frames. Rear dirt film in winter, salt lines on the sills, washed boxes round the plates.
### 12.7 Bicycles, e-bikes, couriers
- Rider flows on Bloor, College, Richmond, Adelaide, Queens Quay, University, Harbord: 200 to 600 per hour each way in summer peaks, a tenth of that in January (est.).
- Bicycle: 1.75 × 0.60 × 1.05, wheels 0.68 to 0.70 dia, 28 to 40 mm tyres, saddle at 0.95; hybrids and old ten-speeds with crates, fenders and lights; Dutch cargo bikes few. 25 % of riders on orange Bike Share bikes downtown (est.).
- **Food courier e-bike** (every main street, all weather) [P][K]: fat-tyre frame 1.75 × 0.65 × 1.15, tyres 0.51 dia × 0.10 wide, black, 30 kg, battery in the frame, handlebar muffs in winter, phone on the bar, 25 to 32 km/h; "zoomo" rental bikes with thick step-through frame. Bag: black, red (DoorDash), green (Uber Eats) or orange (Skip) cube 0.45 × 0.40 × 0.45 on the back or on the rack. Rider in dark puffer, hood under the helmet or none.
- E-scooters are not legal on City streets, but a few run in bike lanes [K]. Motorcycles May to October only.
## 13. Pedestrians
Mix: roughly half the people downtown belong to visible minorities (South Asian, Chinese, Black, Filipino, Latin American, Arab, Korean), many students 18 to 28 around University, Dundas and King, office workers in the core, families at weekends [K]. Everybody carries something: 60 % a phone in hand or ear buds, 45 % a backpack or tote, 15 % a paper cup (est.).

| Season (temperature) | What I saw or expect | Shares of people outdoors (est.) |
|---|---|---|
| December to March (-15 to +4 °C) | dark parkas to mid thigh with hood, black and burgundy puffers, long wool coats in the core, fur-trimmed hoods, toques, scarves, gloves, jeans or black trousers, lined boots with salt rims; a few in sneakers and hoodies; courier in full black (Spadina, 5 December 2026; King/Bay storm, February 2025) | black 50 %, navy and grey 20, olive and beige 12, burgundy, white, bright 18; toque or hood up 65 % |
| April, May (4 to 18) | open jackets, hoodies, denim jackets, light puffers and vests, sneakers; first shorts at 12 °C | jacket 70 %, umbrella in rain 50 % |
| June to August (18 to 32) | T-shirts (black and white most), shorts light blue, beige, black, summer dresses, white sneakers, sandals, caps, sunglasses; office: chinos, short-sleeved shirts, lanyards (King West 19 August, Kensington 29 July, Queens Quay 28 August 2026) | shorts 45 %, dress or skirt 15, hat or cap 20 |
| September, October (6 to 20) | dark light jackets, hoodies, jeans, first beanies; Blue Jays royal blue and white on game days | jacket 60 % |
| November (0 to 10) | black and burgundy puffers, long camel and brown fur-look coats, wide light-blue jeans, camouflage parka, white sneakers and black boots, a third with toques (King/Bathurst, 13 November 2026) | |

- Uniforms: construction workers (orange or lime vest, hard hat, tan boots), TTC staff (navy or maroon-black jacket, reflective trim), couriers, police (navy, lime vest in traffic duty), paramedics (navy with silver bands), security (black), nurses in scrubs and parkas on University, Bay Street suits (navy, charcoal) with backpacks and white sneakers, school groups, Leafs (blue and white) and Raptors shirts on game nights, turbans, hijabs, saris under parkas.
- Dogs on leashes about 1 per 40 people, more on condo streets (CityPlace, Liberty Village); strollers 1 per 60; wheelchairs and mobility scooters 1 per 150; people sleeping on vents, benches and in tents in parks: treat with respect or leave out.
- Flow, people per minute past a line, both sides together (est.): Bay/King 08:30 120, Yonge/Dundas Saturday 15:00 250, Queen West 60, Kensington Saturday 90, residential side street 1 to 3, King West Friday 23:00 90. Walking speed 1.35 m/s, 1.6 in winter in the core, 1.0 at Kensington.
- Behaviour: waits behind the curb on the cast-iron plates, starts on the walking person, about 10 % on Queen and Kensington cross early or mid-block; queues at streetcar stops along the sidewalk, not in a line; PATH (underground) empties the core's sidewalks at lunch in winter.
## 14. Animals [W for sizes, P for looks]
| Animal | Size, mass | Colours | Behaviour and places |
|---|---|---|---|
| **Black squirrel** (black form of the eastern grey squirrel, the common look here) (`squirrel`) | body 0.23 to 0.30 + tail 0.19 to 0.25; 400 to 600 g | #15120F to #2A2119, brown sheen in sun, tail tips rusty; 1 in 3 grey (#7D766D, white belly) | parks, Queen's Park, residential streets, bins; bounds 0.4 to 0.8 m, stops, tail flicks, runs along hydro cables; day only |
| **Raccoon** (`raccoon`) | body 0.40 to 0.70 + tail 0.25, shoulder 0.23 to 0.30; 5 to 12 kg | grizzled grey-brown #6F675C, black mask with white brows, 5 to 7 dark tail rings on buff, black feet; eyes shine green-yellow in headlights | dusk to dawn: green bins, lanes, porches, fences, trees; alone or mother with 2 to 5 young June to September; walk 0.8 m/s, gallop 5 m/s |
| **Rock dove** (`pigeons`) | 0.30 to 0.35, span 0.62 to 0.68, 240 to 380 g | blue-grey #7F8894, two black wing bars, green-purple neck, white rump, red feet; 30 % chequered, dark, white or brown | flocks of 5 to 60 at Dundas Square, Union, Spadina, under bridges, on wires and ledges |
| **Ring-billed gull** | 0.43 to 0.54, span 1.05 to 1.17, 300 to 700 g | white, pale grey back #B9BEC3, black wing tips with white spots, yellow bill with black ring, yellow legs | lakefront, parking lots, food courts, hot-dog stands; soaring over towers March to November |
| **Canada goose** | 0.75 to 1.10, span 1.27 to 1.85, 3 to 6 kg | black neck and head, white chin strap, brown barred body, white under tail | lawns and quays from Ontario Place to the Don; groups of 4 to 40; goslings yellow-green in May and June; droppings on paths |
| Others [K] | | | house sparrows (shrubs, patios), starlings, red-tailed hawks on lamp poles, mallards and swans in the slips, cormorants, monarch butterflies in September, rats at night in lanes; coyotes in the Don valley, rare |
## 15. Wear, dirt, winter
- **Nothing is clean.** Every pole: 5 to 30 stickers, tape rests, staples and paper up to 2.2 m. Every box and cabinet: 1 to 6 tags (black, white, silver, 0.3 to 1.0 m wide). Shutters, lane walls and hoardings: larger pieces. Buff patches in slightly wrong grey.
- Galvanized steel: rain streaks, white zinc bloom near the ground, rust at bolts and welds, grime and salt line at 0.1 to 0.4 m. Posts: 10 % leaning over 4°, 3 % bent (est.). Signs: 15 % faded, scratched or stickered (est.).
- Asphalt: longitudinal cracks with 40 to 80 mm black sealant lines wandering every 2 to 5 m, alligator cracks in wheel paths, patches (10 to 25 % of the area on Queen, Dundas, Bathurst), potholes 0.2 to 0.6 wide in March, oil stripe in lane centres before signals, darker curb lane where cars park.
- Sidewalk: gum spots 20 to 40 mm, 3 to 10 per m², densest at stops, bins and stairs, coffee stains, rust from posts, leaf prints in autumn, replaced panels lighter than their neighbours.
- Litter: cups, butts, flyers, vapes, bottle caps; more at curbs and tree pits; leaves of honey locust, maple and linden mid October to end of November.
- **Winter** [P: King/Bay February 2025, University and Queen West February 2026]: ploughed **windrows 1.0 to 1.8 m wide, 0.5 to 1.0 high** between curb lane and sidewalk, white on top, grey-brown and icy at the foot, broken only at crossings, stops and driveways; bike lanes buried with only the flex posts sticking out; parked cars frozen in; streetcar grooves wet and dark in a white road; footpath 0.8 to 1.5 wide trodden between banks; slush pools at corner ramps; white salt crust on dry asphalt and up to the sills of cars. Snow stays white for a day, then goes grey within 3 m of traffic. Snow cover on lawns about half of the days January to February [K]. Melt-freeze icicles on Victorian cornices.
- Rain: puddles at gutters by blocked catch basins and in track grooves, reflections of red and amber LEDs, steam from covers. Dusk in December at 16:45: shop windows, streetcar interiors, red tail lamps, LED signs; string lights on trees and lamp poles from mid November to January.
## 16. Dressing by district
Rows without a mark rest on photos plus general knowledge; rows with * on general knowledge only.

| Street or area | Poles and lamps | Overhead | Typical extras |
|---|---|---|---|
| Financial district (King, Bay, Wellington, Adelaide) | black poles, black LED heads, lanterns on Wellington and Front | streetcar webs on King, York, Church, Adelaide | granite paving and curbs, stainless bollards, metal tree grates, TO360 pylons, steam, planters, bike posts, suits |
| Yonge/Dundas | black poles with yellow DOWNTOWN letters and blue Yonge discs, orange-red signal arms | Dundas streetcar | LED screens, scramble signs, hot-dog carts, buskers, preachers, pigeons |
| Queen West (University to Bathurst, on to Roncesvalles) | wood poles, teardrops, LED cobras at the west end | dense: hydro + telecom + streetcar | stickers, murals, patios, bike posts, tagged boxes, streetcar stops in the traffic lane |
| King West (Simcoe to Bathurst) | black flared-base poles with mesh sleeves; wood near Bathurst | dense | grey ribbed platforms, cedar patios, flex posts, planters, hoarding, club queues, black SUVs |
| Spadina | **teal** poles, light-grey twin arms in the median | dense at Queen, Dundas, College, King | red transit patches, platforms with glass shelters, Chinese signs, fruit stands, green poster columns |
| Kensington | wood poles, few lamps, wires low across the street | hydro only | teal bollards, racks of clothes, murals, painted planters, no curb space free, narrow walks |
| College, Little Italy, Harbord | wood poles, teardrops, a few concrete poles | streetcar on College | old acorn signs, bump-outs with cycle track, green bike boxes, drums |
| Dundas West, Ossington * | wood poles, teardrops | streetcar on Dundas, buses on Ossington | patios, billboards, bank corners, bike posts |
| Bloor (Annex, Koreatown, Yorkville) | galvanized with LED cobra and green goosenecks, mosaic wraps; Yorkville: lanterns, granite | none (subway below) | raised or curb-separated cycle tracks, banners "the ANNEX", planters, tree pits, brick strips |
| University Ave | scroll brackets with teardrops, tall poles, planted median with monuments | none (Dundas, College, Queen cross) | curb-separated bike lanes, big concrete planters, hospitals, ambulances, food trucks |
| Queens Quay, waterfront | black poles with bracket arms, modern pedestrian lamps | streetcar on brackets | granite setts with maple-leaf mosaics, blue-green trail stripe, yellow bollards, ipe benches, geese, tour buses |
| Lake Shore Blvd | twin teardrops and cobras in the median, Gardiner above | none | exit trailblazers, tents and murals under the deck, 6 lanes, trucks |
| Gardiner / DVP | davits on parapets / black square poles with shoeboxes | none | green panels, amber exit panels, LED billboards / valley trees, rusty guardrail, crack sealant |
| Cabbagetown, Corktown, Parliament, King East | wood and black poles, teardrops, some lanterns | streetcar on Carlton, Gerrard, Parliament, Queen, King | acorn signs with coloured crowns, yellow X crossovers, iron fences, squirrels |
| Palmerston, Annex side streets | globe lamps on Palmerston, else wood poles with small LED heads | hydro in the lane or on one side | permit parking signs, speed humps, carts, raccoons |
| Church-Wellesley * | rainbow brand on street signs, painted crosswalks | none | patios, murals |
| Liberty Village, CityPlace, Fort York * | modern grey poles, LED | none | condo cladding, dogs, hoarding, bike share, e-bikes |
| Distillery, Port Lands, Leslieville edge * | wood and steel poles, brick lanes | streetcar on Cherry, King, Queen | construction, film trucks, new bridges in white and red |
## 17. Spacing and density
Use the surveyed positions in `.cache/raw` first, these numbers to fill holes and to check the result. Lamps and poles: City pole survey (state 2021), both sides of the street together; gap = distance between lit poles on the same side, median (quartiles) [D].

| Street | Lit poles per km | Gap | Signal poles per km | Other poles per km (hydro, streetcar, no lamp) | Gap between signals |
|---|---|---|---|---|---|
| Queen West | 69 | 28 (19 to 33) | 29 | 22 | 216 |
| King West | 60 | 28 (20 to 35) | 28 | 18 | 214 |
| Dundas West | 72 | 27 (19 to 31) | 33 | 14 | 193 |
| College | 82 | 24 (17 to 29) | 26 | 15 | 203 |
| Bloor West | 46 | 44 (25 to 64) | 29 | 5 | 200 |
| Spadina | 90 | 21 (16 to 26) | 42 | 20 | 179 |
| Bathurst | 66 | 28 (23 to 32) | 25 | 14 | 209 |
| Yonge | 64 | 24 (15 to 31) | 35 | 3 | 147 |
| Bay | 54 | 27 (22 to 37) | 38 | 4 | 144 |
| University | 85 | 25 (17 to 29) | 67 | 3 | 153 |
| Queens Quay West | 50 | 27 (21 to 34) | 26 | 6 | 177 |
| Palmerston Blvd | 64, both sides | 30 (28 to 35) | | 0 | |
| Side streets (801 pieces) | 37 (32 to 45), nearly all on **one** side | about 27 | | 7 to 24 | |
| Gardiner / DVP | 57 / 40 counted, opposite pairs, some rows have holes | 30 (25 to 37) | | | |

| Item | Rule |
|---|---|
| Totals in the region [D] | about **24,300 lamps** (21,257 street-light poles, 1,495 lit signal poles, 1,534 pedestrian lamps), 1,284 unlit signal poles, 4,704 other poles, 457 signals, 56 crossovers, 1,163 mapped stop signs, 2,160 benches, 1,033 bins, 2,617 bicycle stands with 12,494 places (two thirds post and ring) |
| Pedestrian lamps, new LED streets | 20 to 30, both sides (est.); renewed streets get fewer, taller poles, about 50 apart [C] |
| Transit stops [D] | 317 streetcar, 532 bus; Queen, King, Dundas, College one every 250 per direction, Spadina 260, Queens Quay 450; half of the tagged ones have a shelter |
| Letter boxes [D] | 313; nearest neighbour 125 (70 to 173); 1.4 to 3.4 per km of main street |
| Bike Share [D] | 360 stations; nearest neighbour 132 (81 to 194) |
| Bike rings | mapped: Bloor West 65, College 40 per km, both sides together [D]; use 40 to 70 on shopping streets, 0 to 10 elsewhere (est.) |
| Litter bins | mapped 4 to 18 per km of main street [D], too few: use every corner and stop, 60 to 100 apart, none on side streets (est.) |
| Hydrants, pay machines | hydrants 90 to 120, one side; machines 60 to 80 on paid blocks, 228 mapped [D] (est.) |
| Sign posts | 1 per 12 to 20 of curb on arterials, 1 per 25 to 30 on side streets (est.) |
| Street trees | 8 to 10 where there are pits; 12 to 15 on residential streets (est.); real ones in `trees.csv` |
| Round covers, catch basins | 12 to 20 of road length; 60 to 90 per side (est.) |
| Construction | lane closure or site at 1 junction in 3; a tower crane in view from nearly every main street (est.) |
| Setback line | everything fixed stands in a band 0.45 to 1.5 behind the curb face; clear walkway 2.1 or more behind it [C] |
## 18. Registry map (`data/props.json`, 64 entries on 22 December 2026)
| Entry | Section | Correction or addition |
|---|---|---|
| lamp_cobra, lamp_cobra_double | 4.1 | head heights 7.6 to 9.5, colour temperature by type |
| lamp_highway | 4.1 | **not a median lamp**: the survey has none in the median, all stand on both outer edges; Gardiner davits on the parapet, DVP black poles with shoebox heads |
| lamp_acorn, lamp_globe, lamp_ped | 4.1 | lantern on black fluted post; globe 3.05 total; **add `lamp_teardrop`** (arm mounted, on wood, steel and concrete poles), the commonest old-city lamp |
| hydro_pole, catenary_pole | 4.2, 4.3, 5.1 | 10.25 above grade; catenary pole 0.27 to 0.32 dia, colour by street |
| signal_mast, signal_pole, signal_cabinet | 3 | mast pole 7.3 or 9.0; heads 4.9 clear; variants vehicle, transit, bicycle, crossover |
| sign_street, sign_stop, sign_parking, sign_speed, sign_oneway | 6 | two generations of sign_street plus the mast-arm version; sign_speed also needs 30 and 60 |
| sign_ttc, shelter | 9.1, 9.2 | blade 0.20 × 1.05, top at 2.9; shelter tubes at 2.6, crown at 2.9 |
| bench, bin | 9.5 | **new bins are black**, 1.25 wide, three openings; the old grey one is 0.69 wide |
| bike_ring, bike_parked, bikeshare_station | 9.6, 12.7 | kiosk panel 2.2, solar panel 3.0 high |
| mailbox, relay_box, news_box, hydrant | 9.7, 9.8, 9.11 | letter box with grey ribbed lower third; hydrant 0.94 (old) or 0.80 (new), yellow |
| bollard, delineator, planter, tree_guard, hydro_box, bags, bin_res, steam_vent | 8, 9.11 | several bollards by district; delineator 0.08 dia × 0.9 to 1.0, two bands, yellow ones on Portland |
| pay_station, phone_booth | 9.10, 9.11 | pay station 1.6 to 1.9; few phone booths, half-booth type |
| hotdog_cart, food_truck, patio, billboard, gantry | 11, 6.7 | awning rather than umbrella; amber EXIT strip |
| cone, barrel, barrier_jersey, barrier_wood, fence_construction, hoarding | 10 | barrel bands black and orange, no white; hoarding 2.44, with walkway 3.2 to 4.0 |
| raccoon, pigeons, squirrel; muskoka_chair, umbrella_beach | 14; 9.11 | **add gull and goose** |
| guardrail | here | W-beam 0.31 deep, 0.08 thick, top 0.71 to 0.76, posts every 1.905, galvanized with rust, on the DVP [K] |
| fence_iron, fence_wood, hedge, flag_pole, statue, fountain, picnic_table, playground, boat, ferry | none | not covered here |

Worth adding: `lamp_teardrop`, `signal_transit`, `crossover` (yellow X box and new type), `curb_unit` (2.0 × 0.2 × 0.15), `lowwall` (3.0 × 0.45 × 0.45), `pylon_to360`, `info_pillar`, `utility_box` (mural variants), `king_platform`, `road_plate`, `crowd_barrier` (yellow), `site_trailer`, `rolloff_bin`, `tower_crane`, `scaffold_walkway`, `salt_box`, `poster_column`, `speed_sign_flex`, `radar_sign`, `toilet_portable`, `sandwich_board`, `fruit_stand`, `covers`, `grate_catchbasin`.
Masses for physics, kg (est. unless marked): low wall 759 [C], jersey barrier 600 per metre, steel road plate 880 (1.5 × 3.0) to 2,800 (2.4 × 6.0), drum with base 18, cone 3 to 4.5, crowd barrier 25, fence panel 20 plus feet 2 × 20, new bin 150, letter box 110, post and ring 20 (set in concrete), sign post with plates 12 to 18, wood pole 400 to 500, concrete planter 500 to 2,000, bench 90.
## 19. Photos (`.cache/refs/street-kit/`, 60 files, 17 MB; for looking at only, never shipped)
| File (.jpg) | Shows | Taken | Source page, licence |
|---|---|---|---|
| `mast-arm-sign-church-adelaide-streetcar-signal` | mast arms with 300 mm heads, yellow backboards, blue arm sign, black STREETCAR SIGNAL heads, no-turn signs; the best single signal reference | 2025-08 | [Commons](https://commons.wikimedia.org/wiki/File:Church_Street_at_Adelaide,_Toronto,_Ontario,_2025-08-25.jpg) CC BY-SA 4.0 |
| `street-sign-current-cecil-chinatown` | current blue-band sign close up: raised sleeve, end caps, Chinatown characters, house number | 2026-09 | [Commons](https://commons.wikimedia.org/wiki/File:Cecil_Street_Sign_in_Toronto,_September_2_2026.jpg) CC BY-SA 4.0 |
| `street-sign-old-acorn-sumach-corktown` | old cast sign with acorn finial, coloured crown, number tab, rusting rim | 2026-09 | [Commons](https://commons.wikimedia.org/wiki/File:Street_Sign_for_Sumach_Street_in_Toronto,_September_30_2026.jpg) CC BY-SA 4.0 |
| `street-sign-old-niagara-one-way` | old flat sign, one-way arrow, wood poles, wires, cars at the curb | 2025-07 | [Commons](https://commons.wikimedia.org/wiki/File:Niagara_Street_in_the_Fashion_District,_July_7_2025.jpg) CC BY-SA 4.0 |
| `bike-signal-queens-quay` | black bicycle heads, BICYCLE SIGNAL sign, blue painted trail crossing | see page | [Commons](https://commons.wikimedia.org/wiki/File:Queens_Quay,_Toronto,_bikeway_and_bike-specific_traffic_light.jpg) CC BY-SA 4.0 |
| `harbord-robert-construction-drums-2025` | black and orange drums, one-way signs, double chevrons, cast-iron corner plates | 2025-06 | [Commons](https://commons.wikimedia.org/wiki/File:The_streets_of_Toronto_%2854587766287%29.jpg) CC BY 2.0 |
| `streetcar-rear-orange-construction-sign-2025` | rear of Flexity 4460 at Broadview/Danforth, pantograph, orange diamond on ring weights, yellow swept-path lines | 2025-11 | [Commons](https://commons.wikimedia.org/wiki/File:A_rear_view_of_the_Flexity_Outlook_and_you%27ll_see_a_pantograph_attached_to_it_as_well.jpg) CC0 |
| `king-bathurst-corner-2026` | yellow guy guard, hydrant, Metrolinx hoarding, wire web with ring, Bike Share bike, November clothing | 2026-11 | [Commons](https://commons.wikimedia.org/wiki/File:King_Street_West_at_Bathurst_Street_in_Toronto,_November_13_2026.jpg) CC BY-SA 4.0 |
| `bloor-bathurst-billboard-2026` | rooftop billboards, BIA banners, mosaic-wrapped poles, shelter with two ad panels, green patches | 2026-11 | [Commons](https://commons.wikimedia.org/wiki/File:Bloor_Street_at_Bathurst_Street_in_Toronto,_November_13_2026_%2803%29.jpg) CC BY-SA 4.0 |
| `spadina-dundas-overhead-green-poles-2026` | teal poles, twin lamp arms, wire web, poster column, winter clothing, courier | 2026-12 | [Commons](https://commons.wikimedia.org/wiki/File:283_Spadina_Avenue_in_Toronto,_December_5_2026.jpg) CC BY-SA 4.0 |
| `yonge-dundas-southwest-corner-2026` | LED tower, orange-red signal arms, straight-arrow signals, scramble crossing, crowd | 2026-09 | [Commons](https://commons.wikimedia.org/wiki/File:Yonge-Dundas_Intersection_South-West_Corner,_September_30_2026.jpg) CC BY-SA 4.0 |
| `king-west-patio-storefronts-2026` | cedar patio fence, black flared-base poles with mesh, new black bin, bike posts, August clothing | 2026-08 | [Commons](https://commons.wikimedia.org/wiki/File:387-391_King_Street_West_in_Toronto,_August_19_2026.jpg) CC BY-SA 4.0 |
| `college-at-ossington-2026` | wood poles, teardrop lamps, zebra, billboard, streetcar track slab | 2026-07 | [Commons](https://commons.wikimedia.org/wiki/File:College_Street_at_Ossington_Avenue_in_Toronto,_July_5_2026_%2801%29.jpg) CC BY-SA 4.0 |
| `king-queen-roncesvalles-2026` | junction of tracks, LED cobras, wires, winter light | 2026-12 | [Commons](https://commons.wikimedia.org/wiki/File:King-Queen-Queensway-Roncesvalles_in_Toronto,_December_5_2026_%2802%29.jpg) CC BY-SA 4.0 |
| `lake-shore-at-rees-2026` | Lake Shore under and beside the elevated Gardiner, trailblazer signs, median lamps | 2026-08 | [Commons](https://commons.wikimedia.org/wiki/File:Lake_Shore_Boulevard_West_and_Rees_Street,_Toronto_2026.jpg) CC BY-SA 4.0 |
| `kensington-avenue-2026` | low wires, Green P street sign, teal bollards, awnings, July clothing, plate on a wagon | 2026-07 | [Commons](https://commons.wikimedia.org/wiki/File:Looking_south_down_Kensington_Avenue,_Toronto_2026.jpg) CC BY-SA 4.0 |
| `palmerston-boulevard-globe-lamps-2026` | globe lamps, contraflow bike lane with yellow dashes, old flat street signs | 2026-10 | [Commons](https://commons.wikimedia.org/wiki/File:Palmerston_Boulevard_in_Toronto,_October_12_2026_%2801%29.jpg) CC BY-SA 4.0 |
| `green-bike-lane-diamond-blue-jays-way-2026` | green bike lane between car lanes, diamond, worn paint | 2026-06 | [Commons](https://commons.wikimedia.org/wiki/File:Blue_Jays_Way_at_Front_Street,_bike_lane_between_car_lanes,_June_2026.jpg) CC BY-SA 4.0 |
| `shuter-yonge-crosswalks-from-above-2026` | ladder crosswalk, stop bar and centre line seen from above | 2026-10 | [Commons](https://commons.wikimedia.org/wiki/File:Shuter_Street_looking_east_from_Yonge.jpg) CC BY-SA 4.0 |
| `danforth-broadview-green-lane-barrier-2025` | low-wall barrier units, flex posts, green lane, hazard boards, hydrant with chains | 2025-07 | [Commons](https://commons.wikimedia.org/wiki/File:Danforth_Ave_and_Broadview_Ave,_July_23_2025_%2806%29.jpg) CC BY-SA 4.0 |
| `college-st-george-green-bike-box-2026` | full-width green bike box with white bicycle, concrete poles | 2026-10 | [Commons](https://commons.wikimedia.org/wiki/File:College_Street_at_St_George_Street_in_Toronto,_October_12_2026_%2801%29.jpg) CC BY-SA 4.0 |
| `bloor-bathurst-bike-lane-elephant-feet-2026` | cycle track, elephant feet, green patch, curb units | 2026-11 | [Commons](https://commons.wikimedia.org/wiki/File:Bike_Lane_on_Bloor_Street_near_Bathurst_Street,_November_13_2026.jpg) CC BY-SA 4.0 |
| `portland-green-two-way-2026` | two-way bike lane, yellow flex posts, teardrop lamp, courier e-bike, transformers | 2026-08 | [Commons](https://commons.wikimedia.org/wiki/File:Portland_Street_in_Toronto,_August_19_2026.jpg) CC BY-SA 4.0 |
| `portland-wellington-modal-filter-2026` | planters with reflective tape, BICYCLES EXCEPTED tab, coloured chairs | 2026-06 | [Commons](https://commons.wikimedia.org/wiki/File:Toronto_Portland-Wellington_modal_filter,_June_11,_2026_%281%29.jpg) CC BY-SA 4.0 |
| `college-bathurst-raised-platform-2026` | raised bike lane at a stop, DO NOT STAND letters, yellow tactile strip | 2026-10 | [Commons](https://commons.wikimedia.org/wiki/File:College_Street_at_Bathurst_Street_in_Toronto,_October_12_2026_%2801%29.jpg) CC BY-SA 4.0 |
| `bike-post-and-ring` | post and ring close up, used for all measurements in 9.6 | 2010-03 | [Commons](https://commons.wikimedia.org/wiki/File:Cycle_Ramps_Toronto_%2814160113093%29.jpg) CC BY-SA 2.0 |
| `litter-bin-new-front-2025` | new black three-opening litter bin, front | 2025-08 | [Commons](https://commons.wikimedia.org/wiki/File:Street_waste_container_in_Roncesvalles_Village,_August_2025_-_front.jpg) CC BY-SA 4.0 |
| `ttc-stop-sign-panel-2025` | transit stop blade close up with route boxes | 2025-06 | [Commons](https://commons.wikimedia.org/wiki/File:TTC_Bus_Sinage_on_Eglinton_Avenue,_June_12_2025.jpg) CC BY-SA 2.0 |
| `ttc-stop-shelter-bin-2026` | stop blade, shelter and bin together | 2026-07 | [Commons](https://commons.wikimedia.org/wiki/File:TTC_Bus_Stop_at_Kingston_Road_in_Highland_Creek_Village,_July_12_2026.jpg) CC BY-SA 4.0 |
| `ttc-shelter-queen-sumach` | arched green glass shelter in front of brick shops, ad box | see page | [Commons](https://commons.wikimedia.org/wiki/File:Bus_kiosk_SW_corner_of_Sumach_and_Queen,_2014_04_26_-a.JPG_-_panoramio.jpg) CC BY-SA 3.0 |
| `fire-hydrant-sidewalk` | yellow hydrant with black sleeve and chains, used for 9.8 | see page | [Commons](https://commons.wikimedia.org/wiki/File:Red_and_Orange_Brick,_Hydrant,_Lace._%282411909714%29.jpg) CC BY 2.0 |
| `canada-post-boxes` | pair of red letter boxes, front, postal-code collage | 2012-08 | [Commons](https://commons.wikimedia.org/wiki/File:Colorful_Canada_Post_Boxes_%289159976453%29.jpg) CC BY 2.0 |
| `green-p-machine-front-2025` | new Flowbird pay machine, front | 2025-11 | [Commons](https://commons.wikimedia.org/wiki/File:Roncesvalles_Avenue_parking_ticket_machine,_November_2025.jpg) CC BY-SA 4.0 |
| `bike-share-kiosk-king-brant-2026` | dock row, kiosk panel, solar panels, fresh wood poles, 40 km/h sign | 2026-05 | [Commons](https://commons.wikimedia.org/wiki/File:Bikeshare_Rack_at_King_and_Brant,_May_22_2026.jpg) CC BY-SA 4.0 |
| `hot-dog-stand-2026` | hot-dog stand with awning and sign box, TO360 pylon, letter box, new bin, cones, school buses | 2026-08 | [Commons](https://commons.wikimedia.org/wiki/File:Chrissies_Snacks_near_Jack_Layton_Ferry_Terminal,_Toronto_2026.jpg) CC BY-SA 4.0 |
| `wellington-street-black-poles` | black poles and lanterns in the financial district | 2011 | [Commons](https://commons.wikimedia.org/wiki/File:Wellington_Street_May_2011.jpg) CC BY-SA 2.0 |
| `manhole-toronto-hydroelectric-2026` | square-waffle hydro cover from above | 2026-06 | [Commons](https://commons.wikimedia.org/wiki/File:Manhole_cover,_Toronto,_Ontario,_2026-06-28.jpg) CC BY-SA 4.0 |
| `subway-entrance-osgoode-2025` | sidewalk stair with exposed-aggregate walls, black name sign, handrails | 2025-07 | [Commons](https://commons.wikimedia.org/wiki/File:Osgoode_Subway_Station_Entrance,_July_7_2025.jpg) CC BY-SA 4.0 |
| `subway-entrance-sign-2025` | lit TTC logo box on a steel pole | 2025-06 | [Commons](https://commons.wikimedia.org/wiki/File:TTC_Subway_Sign,_June_12_2025.jpg) CC BY-SA 2.0 |
| `pedestrian-crossover-2025` | new crossover type: signs, amber bars, solar panels, shark teeth, ladder | 2025-06 | [Commons](https://commons.wikimedia.org/wiki/File:Toronto_Mimico_pedestrian_crossover.jpg) CC BY-SA 4.0 |
| `streetcar-4643-king-bay-2026` | Flexity on King at Bay, front three-quarter, black poles | 2026-10 | [Commons](https://commons.wikimedia.org/wiki/File:504_King_Streetcar_4643_at_King_and_Bay,_October_12_2026.jpg) CC BY-SA 4.0 |
| `streetcar-side-view-spadina` | full left side of a Flexity at dusk, Spadina platform with shelter, catch basin; used for module lengths | 2021-11 | [Commons](https://commons.wikimedia.org/wiki/File:Flexity_Outlook_streetcar_on_Toronto%27s_Spadina_Avenue_%2851689032884%29.jpg) CC BY 2.0 |
| `spadina-red-lanes-streetcar-2026` | Flexity 4425 front, red transit patches with diamonds, median signal heads, teal poles | 2026-05 | [Commons](https://commons.wikimedia.org/wiki/File:510_Spadina_Streetcar_4425_at_King_Street_stop,_May_22_2026_%2801%29.jpg) CC BY-SA 4.0 |
| `pantograph-and-trolley-pole` | roof equipment, pantograph and trolley pole, bracket arms | 2017-10 | [Commons](https://commons.wikimedia.org/wiki/File:Pantograph_%26_trolley_pole_on_Queens_Quay_West_%284417%264433%29.jpg) CC BY-SA 4.0 |
| `go-train-2026` | GO bi-level coaches in old teal and new lime livery | 2026-08 | [Commons](https://commons.wikimedia.org/wiki/File:Lakeshore_East_GO_Train_WB_at_Henry_Street,_August_22_2026_%2801%29.jpg) CC BY-SA 4.0 |
| `ttc-bus-nova-lfs-front-bay-2026` | Nova LFS 8460 front and side, granite sidewalk, tree grate | 2026-05 | [Commons](https://commons.wikimedia.org/wiki/File:TTC_Bus_8460_at_Front_and_Bay,_May_22_2026.jpg) CC BY-SA 4.0 |
| `canada-post-step-van-2026` | Canada Post step van, side livery | 2026-08 | [Commons](https://commons.wikimedia.org/wiki/File:Canada_Post_Van_63695_on_Coxwell_Avenue,_August_6_2026.jpg) CC BY-SA 4.0 |
| `ambulance-toronto-paramedic-2025` | Toronto ambulance, side and front | 2025-11 | [Commons](https://commons.wikimedia.org/wiki/File:A_Chevrolet_Express_that_would_be_used_an_ambulance_for_the_Toronto_Paramedic_Services.jpg) CC0 |
| `police-explorer-and-ambulance-2026` | grey and white police SUV with ambulance, light bars | 2026-06 | [Commons](https://commons.wikimedia.org/wiki/File:Toronto_police_car_and_ambulance_road_block_during_Pride_20260628.jpg) CC BY 4.0 |
| `fire-pumper-toronto-side` | fire pumper P332, side | 2020-03 | [Commons](https://commons.wikimedia.org/wiki/File:Toronto_Fire_Services_P332.jpg) CC0 |
| `beck-taxi-camry-side` | Beck Camry, side, orange and teal | 2022-08 | [Commons](https://commons.wikimedia.org/wiki/File:Beck_Taxi.jpg) CC BY-SA 4.0 |
| `queen-bathurst-diamond-taxi-2025` | Diamond taxi, Queen and Bathurst junction, tracks, wires, wood poles | 2025-07 | [Commons](https://commons.wikimedia.org/wiki/File:Queen_and_Bathurst_in_Toronto,_July_7_2025_%2801%29.jpg) CC BY-SA 4.0 |
| `gardiner-exit-153-spadina` | old green panel with amber EXIT strip, number tab, blue tourist panels, parapet with pipe rail | 2018-08 | [Commons](https://commons.wikimedia.org/wiki/File:Gardiner_Expressway_East_-_Exit_153_-_Spadina_Avenue_%2844529447311%29.jpg) CC BY-SA 2.0 |
| `gardiner-exit-york-bay-yonge` | York/Bay/Yonge panel, davit lamps, concrete parapet, towers | 2018-08 | [Commons](https://commons.wikimedia.org/wiki/File:Gardiner_Expressway_East_-_Exit_-_York_Bay_Yonge_%2844529452111%29.jpg) CC BY-SA 2.0 |
| `dvp-queen-street-2026` | DVP from Queen Street: lanes, median, black lamp poles, guardrail | 2026-09 | [Commons](https://commons.wikimedia.org/wiki/File:Don_Valley_Parkway_from_Queen_Street,_September_30_2026_%2807%29.jpg) CC BY-SA 4.0 |
| `construction-site-crane-base-queen-west-2026` | crane mast, formwork, site trailer, roll-off bin, snow | 2026-02 | [Commons](https://commons.wikimedia.org/wiki/File:1521_Queen_St_W_construction_site_in_February_2026.jpg) CC BY-SA 4.0 |
| `university-snowbank-february-2026` | ploughed snow bank over the bike lane, flex posts, planters | 2026-02 | [Commons](https://commons.wikimedia.org/wiki/File:Snow_covered_University_Avenue_bike_lane_in_February_2026.jpg) CC BY-SA 4.0 |
| `king-bay-snowstorm-february-2025` | streetcar in a snowstorm, slush, tracks, people in parkas | 2025-02 | [Commons](https://commons.wikimedia.org/wiki/File:20250215_14_TTC_streetcar,_King_St._@_Bay_St._%2854531921825%29.jpg) CC BY 2.0 |
| `fauna-sheet-squirrel-gull-pigeon-goose` | my 2 × 2 sheet: black squirrel, ring-billed gull, pigeon, Canada goose with gosling | various | [black-squirrel-melanistic](https://commons.wikimedia.org/wiki/File:Melanistic_black_squirrel_in_Toronto.jpg) CC BY 2.0; [ring-billed-gull](https://commons.wikimedia.org/wiki/File:Ontario-00606_-_Ring-billed_Gull_%287669394278%29.jpg) CC BY-SA 2.0; [pigeon-rock-dove](https://commons.wikimedia.org/wiki/File:Pensive_Pigeon_%2849030651246%29.jpg) CC BY-SA 2.0; [canada-goose-and-gosling](https://commons.wikimedia.org/wiki/File:Canada_Geese_in_Toronto.jpg) CC BY-SA 4.0 |
| `sign-graphics-school-seniors-ttc-blade` | my sheet: School Safety Zone and Seniors Safety Zone signs, TTC stop blade drawing cut in four parts | various | [school-safety-zone-sign](https://commons.wikimedia.org/wiki/File:Toronto_School_Safety_Zone_Sign.svg) Public domain; [seniors-safety-zone-sign](https://commons.wikimedia.org/wiki/File:Toronto_Seniors_Safety_Zone_sign.svg) Public domain; [ttc-stop-blade-drawing](https://commons.wikimedia.org/wiki/File:New_TTC_Bus_Stop_Poles_pilot_program_-_Regular_route_with_Blue_Night_Network.svg) CC BY-SA 3.0 |
## 20. Sources
- **City drawings and specifications** (index: https://www.toronto.ca/services-payments/building-construction/infrastructure-city-construction/construction-standards-permits/standards-for-designing-and-constructing-city-infrastructure/): track T-216.02-10, -11, -12, -18; curbs and ramps T-310.010-x, T-310.030-5, -6, -8 to -10, T-315.001 to 004; humps T-504.02 to .05; curbs T-600.05-1, .11-1; cycle tracks, platforms, islands T-603.030, .040 to .048, .052 to .065; hoops and railings T-610.020-1; bollards and posts T-980.101, T-982.101; ironwork T-705.xxx; signals TTR 801.320, TTS 808.100, .200, .210, .220, .240, TTS 810.200, TTD 801 to 812.
- **Ontario Traffic Manual** (library: https://otc.org/ontario-traffic-manuals/): [1B](https://otc.org/wp-content/uploads/2023/01/Ontario-Traffic-Manual-Book-1B-Sign-Design-Principles-Jul-2001.pdf), [3](https://otc.org/wp-content/uploads/2025/06/OTM-3-Ground-mounted-Sign-Support-and-Installation-Feb-2022.pdf), [5 regulatory](https://otc.org/wp-content/uploads/2023/01/OTM-Book-5-Regulatory-Signs-Dec-2021-Final.pdf), [6 warning](https://otc.org/wp-content/uploads/2023/01/OTM-Book-6-Warning-Signs.pdf.pdf), [7 temporary conditions](https://otc.org/wp-content/uploads/2023/01/OTM-Book-7-Temporary-Conditions-Office-Edition-April-2022.pdf), [8 guide signs](https://otc.org/wp-content/uploads/2023/01/OTM-Book-8-Guide-and-Information-Signs.pdf.pdf), [11 markings](https://www.atstraffic.ca/wp-content/uploads/2022/03/Book-11-Pavement-Hazard-and-Delineation-Markings.pdf), [12 signals](https://otc.org/wp-content/uploads/2024/12/Ontario-Traffic-Manual-Book12-July-2024.pdf), [15 crossings](https://otc.org/wp-content/uploads/2023/01/OTM-Book-15-Pedestrian-Crossing-Facilities.pdf.pdf), [18 cycling](https://otc.org/wp-content/uploads/2025/04/OTM-Book-18-Cycling-Facilities.pdf).
- **City reports:** [street-name signs 2007](https://www.toronto.ca/legdocs/mmis/2007/pw/bgrd/backgroundfile-1466.pdf), [Astral contract 2019](https://www.toronto.ca/legdocs/mmis/2019/ie/bgrd/backgroundfile-130888.pdf), [bike parking 2025](https://www.toronto.ca/legdocs/mmis/2025/ph/bgrd/backgroundfile-252034.pdf), [litter bins and furniture 2026](https://www.toronto.ca/legdocs/mmis/2027/ex/bgrd/backgroundfile-291159.pdf).
- **City web pages** under https://www.toronto.ca/services-payments/: [street furniture](https://www.toronto.ca/services-payments/streets-parking-transportation/enhancing-our-streets-and-public-realm/street-furniture/), [bicycle parking](https://www.toronto.ca/services-payments/streets-parking-transportation/cycling-in-toronto/bicycle-parking/), [traffic signs](https://www.toronto.ca/services-payments/streets-parking-transportation/traffic-management/traffic-signals-street-signs/traffic-signs/), signal types, crossovers, left turns and mode of control (same folder), [speed cameras](https://www.toronto.ca/services-payments/streets-parking-transportation/road-safety/vision-zero/safety-initiatives/automated-speed-enforcement/), speed-limit reductions, in-road flexible speed signs and Watch Your Speed (same folder), [garbage carts](https://www.toronto.ca/services-payments/recycling-organics-garbage/houses/garbage-bin-sizes-fees/).
- **City open data and OpenStreetMap, as stored in `.cache/raw`** [D]: `city/poles.csv`, `city/signals.geojson`, `city/crossovers.geojson`, `osm/nodes.json`, `osm/roads.json`.
- **Vehicles:** Flexity figures https://transittoronto.ca/streetcar/4506.shtml ; paint colours https://www.autobodynews.com/news/what-axaltas-2025-color-data-reveals-about-refinish-complexity ; best sellers https://www.goodcarbadcar.net/canada-auto-sales-hub/canada-best-selling-sales-hub/ and https://www.goodcarbadcar.net/2020-the-best-selling-cars-in-canada/ ; hydrants https://www.fs.utoronto.ca/news/four-fire-hydrant-fun-facts/
- **Wikipedia (English):** Gardiner Expressway, Don Valley Parkway, Flexity Outlook (Toronto), Toronto streetcar system, King Street Transit Priority Corridor, Nova Bus LFS, MPI MPXpress, Bombardier BiLevel Coach, Toronto Police, Fire and Paramedic Services, Bike Share Toronto, the articles of the car models in 12.6, Raccoon, Eastern gray squirrel, Canada goose, Ring-billed gull, Rock dove.
## 21. Gaps: treat these numbers as adjustable
- The web-search budget ran out before the end, so late items rest on known addresses, saved documents, photos and general knowledge.
- **No drawing found, sizes from photos or experience:** jersey barriers, tower cranes, hoarding and walkways, benches, litter bins (±10 %), letter boxes, pay machines, information pillar, pylons, patios (the CafeTO specification pages did not answer), hot-dog stands, food trucks, TTC and concrete poles, shelter ad box, couriers' e-bikes, Bell cabinets.
- **Lamp outputs, sign luminance, signal beam shape** are typical values for the lamp type, not Toronto measurements. The mix of sodium and LED lamps in 2026 is a guess (35 % sodium on side streets).
- **Base colours** come from photos with unknown processing: hue good, absolute level ±25 %. Only signal yellow (Fed Std 33538) and sign blue (Pantone 647) are specified colours.
- **Contact wire:** nominal 5.5, my photo measurement at Spadina/King gave 5.1 ±0.3. Module hinges and door positions of the Flexity are from one side view, ±0.2.
- **Expressway signs:** exit names and ramps are checked, but the exact panel texts and their order over each lane were seen on two photos only; new signs after the 2024 to 2026 deck works [K] were not seen.
- **Changing now:** litter bins (new contract), street furniture contract until August 2027, speed-limit signs, bus and bike lanes on Bathurst and Dufferin, Ontario Line sites on Queen, Bike Share size. The bike lanes on Bloor (Bathurst) and University are still there in the 2026 photos.
- City pole survey is from 2021, OSM counts of bins, benches and rings are incomplete (rings hardly mapped on Queen, Spadina, Bathurst).
- **Not verified, general knowledge only:** courier, VIA, UP Express and taxi liveries other than Beck and Diamond, licence-plate layout for trucks, parking-distance rules, pedestrian shares and flows, white box-junction hatching, age and share of the old street signs, body-type mix (2024 and 2025 model sales tables were not reachable).
- No good photo of a raccoon, tower-crane top, food truck, TTC shelter at night or snow plough was found; University Avenue scroll lamps were seen only small.
