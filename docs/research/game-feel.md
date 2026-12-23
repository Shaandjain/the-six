# Game feel: what Forza Horizon does, and the exact design for THE SIX
Researched 2026-12-22. Sections 1 to 9: Forza Horizon (FH). 10 to 16: our design, start values. 17 and 18: visual identity. `api.ts` and other pages refer to the section numbers: do not renumber.
**Evidence.** [M] measured by me on stills or photos. [C] computed (geometry, map data, simulation). [S7] source 7 in section 20. (est.) estimate or general knowledge: tune by feel. Positions are world x, z in metres (origin Bay and Queen, +x grid east, -z grid north), yaw 0 = north, positive = left.
**Who decides.** Content, dialogue, places, XP, medals: `missions.md`. Car, steering law, pedals, engine sound: `car-dynamics.md`. Bindings: `src/game/input.ts`. Camera picture, HUD, skills, flow, haptics, mix, type: this file.
**What was not taken.** Two public FH mod projects were read for facts only [S2, S3], no code comes from them. FH's look is not imitated: no lime italic score, no magenta redline, no round glass minimap, no white italic speed.
**Sections by module.** vehicle: 1, 2, 10, 13.6, 13.7, 14.2. ui: 3, 11, 13.8, 17, 18. game: 4, 12, 13, 15, 16. audio: 7, 14.1. post: 2. traffic: 5.1, 13.1, 13.2. fx: 11.6, 13.4.
### Twelve decisions that matter most
1. Chase camera close and constant: 3.85 m behind the rear axle, 1.95 m high, `settings.fov` (default 50 deg vertical at 16:9) at rest. Speed comes from FOV (+14.5 deg by 330 km/h). FH does **not** lower the camera or pull it far back.
2. Do not widen the rest value: FH's own is 49, and 62 is what it shows at 320 km/h. Range for players 45 to 65.
3. The camera lags the car by 0.42 s, so the car visibly turns *into* the corner first. We add a look-ahead, strong only up to 70 km/h, because Toronto is a grid of 90 deg corners.
4. Motion blur is a fixed exposure of **5.8 ms** (`motionBlur` 0.7 x 8.3 ms), independent of frame rate. Player car and HUD excluded.
5. Every HUD text sits on a dark plate. FH's plateless score over cloud measures 1.1:1 contrast [M].
6. Coloured lines on plates get a white casing: over snow a green or blue line on a 62 % plate is only 1.5:1 [C].
7. The skill chain is a subway line that grows one station per skill. The multiplier is the line number.
8. Signals, indicators and streetcar doors score points. That makes it Toronto and not a generic city.
9. Traffic must make room: between two centred cars the gap is 1.80 m on the expressways and 1.45 m on downtown streets, the GT3 RS is 2.03 m wide over the mirrors. Threading is impossible unless each car moves over by 0.32 or 0.49 m (13.1).
10. The opening runs from 07:11 to 07:42 on 8 December, lamps and windows still lit, dawn over the lake, straight into mission M01 (section 16).
11. The sun sets exactly down the east-west streets on **25 to 27 October and 16 to 17 February** and rises down them on **20 April and 24 to 25 August** [C]. Offer these dates in photo mode and for races; free roam otherwise follows the last mission (13.4).
12. Start the opening drive at (-3159, 922), not further east: the deck bends 20 deg right at x = -2900 and the "skyline dead ahead" view is gone after that [C].

## 1. Forza Horizon cameras
### 1.1 Chase camera, measured on the 992 GT3 RS in FH6 [M]
Method: 1280x720 frames of our own car; pinhole camera solved by least squares on known car points (length 4.572, width 1.900, height 1.322, wheelbase 2.457 m). Error about +-3 deg FOV, +-0.3 m distance, +-0.1 m height. Speeds are those on the HUD.
| Still (video id) | km/h | V FOV | H FOV | Behind rear axle m | Behind bumper m | Height m | Pitch down | Car width px (% of W) |
|---|---|---|---|---|---|---|---|---|
| UHBRe | 103 | 50.6 | 80.1 | 3.78 | 2.73 | 1.89 | 8.1 | 403 (31.5) |
| qknyy | 111 | 52.6 | 82.6 | 4.76 | 3.71 | 1.98 | 4.0 | 308 (24.1), wider camera |
| BuDnc | 114, cornering | | | | | | | 378 (29.5) |
| 8EPCI | 163 | 51.8 | 81.5 | 4.66 | 3.61 | 1.97 | 3.9 | 322 (25.2) |
| s5Jf2 | 166 | 53.3 | 83.5 | 3.97 | 2.92 | 1.95 | 6.6 | 364 (28.4) |
| 8EPCI | 188 | 53.1 | 83.3 | 4.63 | 3.58 | 1.95 | 3.8 | 316 (24.7) |
| UHBRe | 189 | 54.3 | 84.8 | 4.09 | 3.04 | 1.89 | 5.0 | 348 (27.2) |
| FH5, wZpo | 185 | 62.2 | 93.9 | 4.39 | 3.34 | 2.05 | 5.4 | 274 (21.4), custom FOV likely |
| qknyy | 220 | 57.2 | 88.2 | 5.35 | 4.30 | 1.92 | 3.3 | 248 (19.4), wider camera |
| B10pv | 249 | 56.9 | 87.8 | 4.54 | 3.49 | 1.94 | 4.2 | 297 (23.2) |
| BuDnc | 253 | 56.3 | 87.1 | 4.62 | 3.57 | 2.09 | 6.1 | 290 (22.6) |
| BuDnc | 348 | 63.7 | 95.7 | 4.20 | 3.15 | 1.99 | 5.6 | 279 (21.8) |
* **Height is constant**, 1.89 to 2.09 m at every speed. **Distance barely changes**: one driver 3.78 m at 103 and 4.09 m at 189, another 4.62 m at 253 and 4.20 m at 348. The car shrinks from 403 to 279 px because the lens widens.
* Speed FOV over a 48.5 deg base: +2 at 100, +5 at 180, +8 at 250, +15 at 350 km/h. Fit: `V = 48.5 + 14.5 * (v/330)^1.7`.
* Framing: roof top at 46 to 54 % of the frame height, bumper bottom at 82 to 91 %, horizon at 34 to 44 %, car centred. The camera tilts up with speed: 8 deg down at 100 km/h, 4 to 6 above 160.
* Cornering at 114 km/h: the car is yawed about 6 deg into the corner relative to the camera and sits 23 px (0.08 m) toward the outside. Yaw rate about 14 deg/s, so the lag is about 0.42 s = a critically damped spring of 4.8 rad/s (lag = 2/omega). Re-simulated: 5.7 deg [C].
* Braking hard at 90 km/h (ABS lamp lit): the car grows to 405 px, so the camera comes 0.3 to 0.5 m closer.
* Drifting (FH5): the camera follows the direction of travel, not the nose. The car is seen at 15 to 50 deg of yaw.
* One Steam thread: Chase Far follows corners slowly and makes cars feel nervous, Chase Near gives better control [S9].
### 1.2 Stock FOV values, vertical degrees
FH1 files [S2]: chase near 48.5, far 58, cockpit 62, hood 66, bumper 53, wheel 45; allowed 40 to 90; blended in from race-start, cutscene and photo cameras with `from + (to - from) * t`. FH5 per guides [S4, S5]: chase 49 and 58, cockpit and dash 48, hood 66, bumper 58; reported upper limits 55 in the car, 70 on the hood [S9].
### 1.3 How the effects are layered
Community tools describe a base pose per car (height, distance, aim height, FOV, follow springs, height clamp, turn spring) plus additive layers. Each layer reads one input (speed, g, tyre slip, bumps, crash), bends it with a response curve, smooths it or feeds a kick spring, and writes an offset, a rotation or an FOV change [S3]. Common layers: drift look, corner lean, brake dive, speed FOV, speed shake, landing jolt, idle sway. A liked drift preset: 0.7 m lower, 0.5 m closer, +6 deg FOV, looser yaw, aim 6 deg into the corner, 3 deg horizon tilt [S3]. FH6 ships a Drift Camera, off by default: Sensitivity 50, Look Speed 25, Range 100, interior cameras only until "All Cameras" is chosen [S6].
### 1.4 Other cameras
* **Cockpit** (still of the same car) [M]: horizon at 48 % of the height, dash top at 58 %, steering wheel centre at 50 % W, 89 % H, A-pillar covering 12 to 31 % W, mirror at 83 % W, 34 % H. The HUD stays on.
* **Free look**: right stick, returns to centre when released; one button cuts to looking back (est.). **Photo mode**: abstract 0 to 100 sliders and a height cap of 4 m are both criticised [S12].
* **Cinematics** (press shots) [M]: camera 0.4 to 0.8 m above the road, 3 to 10 deg roll, H FOV 35 to 50 deg (est.), subject 35 to 60 % of the frame width and sharp, strong directional background blur, light always golden, backlit or wet neon.
* **Car reveal** (est.): three shots of 2 to 3 s, detail first (wheel, lamp switching on), then a low front three-quarter, then the pull back into the driving camera. The hand-over to the player never cuts to black.

## 2. Motion blur and the sense of speed
**Blur measured.** Leaves lying on the road at 163 km/h smear to 23 to 29 px at 1280 px width, of which about 8 px is the leaf. Screen speed there is about 3300 px/s, so exposure is **5 to 6 ms** (110 to 130 deg shutter at 60 fps) [M, compressed video]. Player car, HUD and distance are sharp. A passing car smears but stays readable. FH6 offers Off / Short / Long plus a quality level [S6]; one 348 km/h still shows only 1 to 2.5 ms, probably Short.
**Rule for us:** `shutter = settings.motionBlur * 8.3 ms`, never tied to the frame time, clamp 64 px at 1512 wide (4 % W). At 30 fps this avoids double-length smears.
Screen speed of the road under the chase camera at 1512x982, `fov` 48.5 (3 % less at 50) [C]:
| Point ahead of the camera | 100 km/h | 163 km/h | 250 km/h |
|---|---|---|---|
| 4 m (beside the bumper) | 3290 px/s, 19 px blur | 4970, 29 px | 7040, 41 px |
| 6 m | 1460, 8.5 px | 2210, 13 px | 3130, 18 px |
| 10 m | 530, 3 px | 800, 5 px | 1130, 6.5 px |
| 20 m | 130, < 1 px | 200, 1 px | 280, 1.6 px |

So speed is seen in the lowest quarter of the picture and at the sides. The asphalt there needs visible 5 to 50 cm detail (tar seams, patches, leaves, lane dashes); a uniform road looks slow however strong the blur is.
| Cue | FH | Ours |
|---|---|---|
| FOV | +15 deg at 350 km/h | same curve |
| Roadside rhythm | poles, posts, trees every 5 to 20 m | 10 m spacing on both sides gives 5.6 passes per second at 100 km/h, 11 at 200. On the Gardiner parapet posts and lamp poles do it |
| Loose things | leaves that lift behind the car | leaves, paper, snow in the wake, visible from 60 km/h: matters more in town than any effect at 250 |
| Speed lines, vignette, wind streaks | none in any still [M] | none |
| Sound | wind, passing whooshes, echo from walls | 14.1, the strongest cue under 80 km/h |

## 3. Forza Horizon HUD, measured (FH6, 1280x720; positions in % of W and H) [M]
| Element | Position and size | Look and behaviour |
|---|---|---|
| Margins | 36 px (5 % H) | same on all sides |
| Minimap | circle centre 10.2 %, 81.3 %, diameter 188 px (26 % H) | dark glass, tilted in perspective, car arrow about 68 % down, N travels on the rim, route cyan, undiscovered roads orange or red. Above it at 70 % H a pin and "0.8 MI", under it at 95 % H two small prompts (assistant, social) that never leave |
| Tachometer | circle centre 89.6 %, 82.6 %, diameter 190 px (26 % H) | thin grey ring, sweep 239 deg from 7 to 3 o'clock, magenta redline, small numerals inside, short white needle with a motion trail |
| Gear; LC, TCR, ABS | gear 24 px in a disc of radius 3 % H in the tach centre; lamps on an inner arc, radius 6.7 % H | lamps about 20 % opacity when idle, teal pill when acting |
| Speed | right-aligned at 96 % W, digits 58 px (8 % H) | white italic, leading zeros ghosted at 15 to 18 %. Largest element. Compact option: gear, speed and a horizontal rev bar |
| Skill ring and chain | ring centre 50 %, 13.5 %, radius 33 px; chain text 50 %, 15 % H, 24 px | lime ring fills toward the next skill point; "3,836 x2.0" points lime, multiplier white; line below 15 px: name white, points lime |
| Named skill | 224 x 26 px under the chain | yellow box with black text plus black box with yellow points |
| Checkpoint | 50 %, 6 % H | distance, yellow underline, the word Checkpoint, a thin vertical line down to the gate |
| Position; lap and times | top right "4/12" 40 px under a 17 px label; top left 40 px figure and rows of 204 x 22 px | rows on 50 % grey |
| Objective; team scoreboard | top left, shield icon and 16 px text; x 77 to 97 %, rows 27 px | |
| World event marker | disc about 110 px when near | white pole down to the road, category in small italic caps over a coloured rule (street purple, road blue, dirt orange), name bold italic 48 px |
| Rival tag | above the car | white square with position, dark box with name, scales with distance |
| Countdown | centre, digit 34 to 36 % H | letterbox bars, white outlined digit; "GO!" solid 17 % H |
| Result; rewind | bottom left, 13 % H; bottom left small | "2nd Place" bold italic over a live celebration shot; "Press to rewind" after a crash, "REWINDING" while it runs |
| XP bar | not visible in any driving still | shown on the result screens (est.) |

Colours sampled: skill yellow #E5EF1F to #EFF22C, gate banners #CEF918 to #DFFA29, redline about #AC1262 to #BE2F64, route and throttle chevrons #34F0D4.
Weak points in the stills: text without plates disappears over cloud and snow (white "x5.0" over cloud 1.1:1), a race start shows eight or more separate elements, two prompt chips stay on screen forever.

## 4. Line, events, skills, rewind
### 4.1 Driving line and route
* Driving line: Full (default), Braking only, Off [S6]. Chevrons painted on the road: cyan = throttle, orange then red = brake [M]. Gates: road races use pairs of lime banners with black chevrons, street races pairs of red smoke flares that light the scene at night [M].
* Route: a line on the minimap, distance above it, voice assistant. FH6 can drive the route by itself on "day trips", which the reviewer likes; he also prefers its short list of recommended events to scrolling the map [S12].
### 4.2 Event flow
Marker in the world (visible for several hundred metres) -> prompt when you stop at it -> setup screen (car, difficulty) -> short cinematic -> letterboxed 3-2-1-GO -> race with gates -> result text over the live celebration -> rewards. FH6's first hour: prologue montage of four short drives, character and assists, a choice of three starter cars, a drive into Tokyo, a first race in a borrowed car, a map with six qualifiers in any order, then the first wristband and three cars [S11].
### 4.3 Skills in FH6 [S8]
| Points | Skills |
|---|---|
| 50 | trading paint |
| 100 | air, burnout, clean racing, drafting, drift, handbrake drift, J-turn, near miss, one-eighty, pass, speed (about 160 km/h held), two wheels, wreckage |
| 100 / 250 / 500 / 1,000 | the same skill held longer or done harder; labels Great, Awesome, Ultimate |
| 1,000 | combinations (pass while drifting, draft then pass, drift plus near miss) and streaks (three passes, three near misses, near misses on both sides at once) |
| 2,000 | clean start |
* Pairs read on HUDs [M]: 100 x1.0, 350 x1.1, 1,950 x1.4, 2,100 x1.1, 3,500 x2.0, 3,836 x2.0, 8,352 x3.3, 16,162 x5.0. 2,100 points with only x1.1 shows that the **number and variety** of skills raises the multiplier, not the points.
* Cap x5; perks raise it to x6 to x9, a "skill song" on the radio to x10 for about 3 minutes. The chain is banked when you stop scoring or stand still, and lost in a crash [S13]. One skill point per 50,000, at most 10 per chain [S13]. The length of the chain timer is not published: 4 to 5 s (est.).
* Stunts on the map with three stars each: speed trap, speed zone, danger sign (jump), drift zone, trailblazer (general knowledge).
### 4.4 Rewind
Free, unlimited, a few seconds at a time, offered by a prompt after a crash. The world plays backwards, sound is muffled (est.). It removes the fear of trying things and is the cheapest quality-of-life feature in the series.

## 5. World systems
### 5.1 Traffic
Vehicles visible per free-roam still: 0, 1, 0, 0, 1, 1, 1, 3, 1, 2, 0; **mean 0.9** [M, 11 stills]. The GamingTrend review agrees: about four traffic cars per street race, night streets feel empty, daytime traffic behaviour is infuriating [S12]. Ordinary cars hold their lane, brake late, get knocked away without consequence (est.).
### 5.2 Drivatars (AI rivals)
* Named after real players; the HUDs show fields of 2, 6 and 12. Complaints in FH6 (two Steam threads, so real but not proof of how common): being rammed, rivals that brake, corner and accelerate implausibly on high levels [S9]; a rubber-band feeling, strongest in the first 20 to 30 s [S14]; catch-up pace on long tracks and difficulty that differs between events. Race starts became calmer with the Series 2 update [S15].
* Credit bonus by level [S16, S17]: Tourist 0, New Racer 5, Novice 10, Average 15, Above Average 20, Highly Skilled 25, Expert 30, Pro 40, Unbeatable 50 % (one guide gives other middle values). Assists add: manual gearbox +15, ABS off +15, traction control off +10, stability off +10 %.
### 5.3 Time, season, weather, radio
A day lasts about 100 real minutes (some say 90), night 10 to 20 of them [S18]. Seasons change weekly for everybody, Thursday 14:30 GMT. A large share of play happens with a low sun (est.). Weather arrives in fronts and changes grip; wet roads at dusk are the most used marketing look [M]. Radio: genre stations with hosts, skill songs tied to the score.
### 5.4 Menus and transitions
Menus keep the car or a live scene behind flat tiles; loading is hidden behind car shots (est.). FH6 criticism in the press: bland cutscene dialogue (PC Gamer), a shallow story and too much caution (GamesRadar+) [S10].

## 6. Input, haptics, accessibility in FH
* **Default pad** [S19]: RT throttle, LT brake and reverse, left stick steer, right stick look, RS click horn, A handbrake, B shift up, X shift down, Y rewind, LB clutch, RB camera, D-pad up photo, down assistant, left chat, right radio, View map, Menu pause.
* **Dead zones** recommended by guides [S20] (stock defaults not found): steering 5 to 95 or 0 to 100, throttle 0 to 98, brake 2 to 98, clutch and handbrake 0 to 100, steering linearity 50 to 55, vibration 0.3 to 0.5. "Normal" steering filters and limits the input at speed, "Simulation" does not.
* **Accessibility in FH5** [S21]: offline game speed below 100 %, colour-blind filters (deuter, prot, trit), high contrast, subtitles with size, background opacity and keyword highlight, text up to 150 %, screen reader, notification duration, moving menu backgrounds off, analogue or digital speedometer, damage none / cosmetic / simulation, rewind on or off, 16 pad layouts, separate volumes for cars, tyres, speech, radio, UI, effects, navigation and bass. FH6 adds proximity radar and a switch for every HUD part [S6].

## 7. Audio in FH
* FH5 traces rays along the directions of a 7.1 ring to find reflecting surfaces: hard short echoes in towns, muffled in forest, a strong overhead echo in tunnels. Granular engine sound from more than 320 recorded cars [S22].
* FH6 uses object-based room simulation: occlusion, diffraction, sound leaking through openings, decay time per place, mostly precomputed and looked up while driving. Layers: recording, modular effects (turbo, supercharger, backfire), surface, room response, and an **output mix per camera** (cabin closed, chase with more exhaust and reflections) [S23].
* A car is recorded on about 14 channels (for example 5 microphones at the exhaust), split into engine, intake, exhaust, transmission and cabin; runs in 1st to 4th gear, idle, blip, shut-off, horn, doors; mapped by rpm and throttle; about a week per car; final mix in a 7.1.4 room [S24]. No mix levels are published: 14.1 is ours.

## 8. Collisions in FH (est. unless tagged)
Walls are slides, not stops: a glancing hit under about 25 deg costs 10 to 30 % speed and turns the car parallel to the wall. Fences, bins, small trees and signs break and cost 2 to 5 %; large trees and buildings stop the car. Damage is cosmetic by default, simulation damage is an option [S21]. A crash ends the chain, plays a short shake and offers rewind. No injury is ever shown; spectators jump away or stand behind barriers.

## 9. What players praise and dislike, and what we do about it
| Verdict | Source | Consequence for THE SIX |
|---|---|---|
| Praise: a city that feels authentic, local culture as content; a good driving model and varied events | S10, S12 | one real Toronto habit and a different driving verb per mission |
| Praise: roadside finds, time attack and drag areas inside the open world | S12 | stunts start by driving through them, no menu |
| Praise: slow car classes first, wristband goals | S11, S12 | one car only: progress is places, light, weather and skill, not horsepower |
| Praise: Auto-Drive on guided day trips | S12 | "Let it drive": hold Interact 1.5 s with a route set, `autopilot.ts` takes over, cinematic camera |
| Praise: recommendations instead of a map full of icons | S12 | one map, three suggestions, everything else found by driving |
| Dislike: empty night streets, sparse street races | S12 | density 13.1, people outside bars, streetcars until late |
| Dislike: rubber-band AI, ramming | S9, S14, S15 | 13.2 |
| Dislike: rewards handed out from the first minute (FH5) | (est.) | first unlock after 5 minutes, one at a time |
| Dislike: too few races to finish the last wristband, so grinding | S12 | the finale opens after 14 of 17 missions, no rank gates anything |
| Dislike: bland dialogue, too safe | S10 | at most one line per 40 s in free roam, dry tone, characters who want something |
| Dislike: photo mode in abstract units | S12 | real lens units |

## 10. Our cameras: tuning tables
### 10.1 Chase camera base pose
Pivot = ground point under the rear axle of the interpolated car pose. Speed is low-passed (time constant 0.35 s) before it drives FOV and distance, so gear changes do not pump the picture.
```
V16(kmh)  = settings.fov + 14.5 * (min(kmh, 330) / 330)^1.7     // default 50, at 16:9 (FH: 48.5)
k         = clamp(sqrt((16/9) / aspect), 1.0, 1.25)             // never below 1: on 21:9 a narrower V FOV cuts the bumper off
fovY      = 2 * atan(tan(V16/2) * k)
dist      = 3.85 + 0.30*smoothstep(60, 180, kmh) + 0.30*smoothstep(180, 280, kmh)     // behind the rear axle
height    = 1.95                                                // clamp 1.55 .. 2.40 with all effects
aim       = point 1.00 m above the ground, 3.0 -> 7.5 m ahead of the rear axle (smoothstep 0..250 km/h)
```
FH does not lower the camera with speed. Anyone who wants that should stay within -0.10 m at 250 km/h.
Expected picture at **1512x982** on level road, `fov` 50, k = 1.0745 [C]. Acceptance test, tolerance 3 %. Width = 1.90 m at 0.15 m behind the axle; roof = 1.322 m high, 0.9 m ahead of the axle; bumper bottom = 0.33 m high, 1.05 m behind it:
| km/h | V16 | V | H | Distance to axle / bumper m | Aim m | Pitch | Car width px (% W) | Horizon % H | Roof % H | Bumper bottom % H |
|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 50.0 | 53.2 | 75.3 | 3.85 / 2.80 | 3.0 | 7.9 | 503 (33) | 36 | 49 | 91 |
| 60 | 50.8 | 54.1 | 76.3 | 3.85 / 2.80 | 3.7 | 7.2 | 494 (33) | 38 | 51 | 91 |
| 100 | 51.9 | 55.2 | 77.7 | 3.93 / 2.88 | 4.6 | 6.4 | 472 (31) | 39 | 52 | 91 |
| 150 | 53.8 | 57.2 | 80.0 | 4.10 / 3.05 | 5.9 | 5.4 | 433 (29) | 41 | 53 | 88 |
| 200 | 56.2 | 59.7 | 82.9 | 4.18 / 3.13 | 7.0 | 4.8 | 403 (27) | 43 | 53 | 86 |
| 250 | 59.0 | 62.6 | 86.3 | 4.39 / 3.34 | 7.5 | 4.6 | 362 (24) | 43 | 53 | 82 |
| 300 | 62.3 | 66.0 | 90.0 | 4.45 / 3.40 | 7.5 | 4.5 | 334 (22) | 44 | 53 | 79 |

At 16:9 the horizontal FOV is 79 / 82 / 87 / 94 deg and the car 31 / 29 / 25 / 21 % W at 0 / 100 / 200 / 300 km/h, the bumper bottom at 94 % H at rest: closer than 3.85 m cuts it off. One degree is 17.1 px at rest, 13.2 px at 300 km/h (1512x982).
### 10.2 Following
All springs are critically damped and solved exactly (same form as `KeyAxis` in `src/game/input.ts`), so they do not depend on frame rate. Step with `dt` (slow motion then keeps the composition), clamped to 50 ms.
```
yawVel = atan2(-vx, -vz)                                        // direction of travel; use body yaw below 3 m/s
target = body + smoothstep(3, 8, |v|) * 0.65 * clamp(wrap(yawVel - body), -50deg, 50deg)
lead   = clamp(yawRateLP * mix(0.25 s, 0.05 s, smoothstep(70, 150, kmh)), -10deg, 10deg)    // yawRateLP: 0.10 s low-pass
omega  = mix(4.8, 6.5, smoothstep(30, 80, |yawRate| deg/s))     // rad/s
camYaw = spring(camYaw, target + lead, omega) ; |camYaw - target - lead| <= 25deg
```
| Manoeuvre, car angle relative to the camera, simulated [C] | With lead | Without lead (FH-like) |
|---|---|---|
| 90 deg street corner, 30 km/h, radius 10 m | car leads by 8.5 deg, settled 0.5 s after exit, 1.2 deg overshoot | 17.6 deg, side street comes into view late |
| Sweeper 114 km/h, 14 deg/s | 3.8 | 5.7 (FH6 still: 6) |
| Sweeper 200 km/h, 1.3 g | 4.7 | 5.4 |
| Lane change at 120 km/h in 1.6 s | +-3.5 | |
| Steady drift, 35 deg slip, 70 km/h | car seen at 28 deg | |

| Follow channel (acceleration inputs low-passed 0.12 s) | omega rad/s | Notes |
|---|---|---|
| Distance, stretching | 7 | target +0.30 m at 1 g acceleration, 90 % after 0.7 s |
| Distance, closing | 12 | target -0.36 m per g of braking, limit -0.45 m, 90 % after 0.45 s. Car width at 100 km/h 472 -> 532 px |
| Pivot height | 12 | removes suspension and curb noise; maximum lag 0.25 m |
| Pitch with road slope | 6 | follow 70 % of the slope, so hills are felt but the road ahead stays in frame |
| Lateral offset | 5 | 0.08 m to the outside at 1 g, up to 0.35 m in a drift |
| Roll | 4 | 0.8 deg toward the inside at 1 g, 3 deg maximum in a drift; 0 with `reduceMotion` |

Reverse: after 0.8 s above 2 m/s backwards, swing round in 0.5 s and use the mirrored pose. Look back: instant cut to 3.6 m ahead of the nose, 1.35 m high, no springs. Camera change: positions and FOV blend 0.35 s along an arc (hood to cockpit: cut on a 2-frame fade). After `teleport` or `reset`: snap, set the camera-cut flag for TAA.
### 10.3 Obstacles
* Sphere cast, radius 0.28 m, from a point 1.25 m above the pivot to the wanted position, against ground, buildings and decks. Pull in within 40 ms, release at 2.5 m/s. Minimum distance 2.2 m; below 3 m raise the camera up to +0.5 m and widen FOV by up to 4 deg.
* Vehicles and people do not push the camera: dither them out within 0.6 m of the lens. Never fade the player car. Poles and trees thinner than 0.5 m: ignore if they cover the sight line for less than 0.15 s.
* Laneways are 4 to 6 m wide: the camera fits without contact as long as it stays behind the car. Test Kensington at 20 km/h. Near plane 0.12 m chase, 0.05 m cockpit.
### 10.4 Reactions and shake
| Event | Camera response |
|---|---|
| Upshift above 60 % throttle | 0.06 m forward, 0.25 deg nod, gone in 120 ms |
| Launch | +1.5 deg FOV over 0.4 s through `fovBoost`, distance to +0.28 m |
| Braking above 0.6 g | up to 0.6 deg nose-down |
| Landing at vertical speed v | vertical spring (omega 14, damping 0.55) starts with velocity -v: dip 0.05 / 0.11 / 0.18 m at 1.5 / 3 / 5 m/s, one small rebound [C]; trauma + clamp(v/8, 0.2, 0.7) |
| Streetcar rail crossed at an angle | 0.15 deg impulse per axle, 50 ms, scaled by min(1, kmh/60) |
| Expansion joint on the Gardiner | 0.06 deg pitch impulse, timed with the audio tick |
| Collision | trauma + clamp(dv/12, 0.1, 1), dv in m/s |
| Backfire, limiter | nothing |

Trauma shake (`camera.shake(amount)` adds trauma 0..1): amplitude = trauma^2 x (1.6 deg pitch, 1.2 yaw, 1.0 roll), smooth noise falling from 15 to 9 Hz, trauma decays 1.6 per second. Continuous shake, RMS degrees of pitch (yaw 0.6 of it), 6 to 22 Hz with frequency = v / bump wavelength (est.):
| Surface | 40 km/h | 100 km/h | 200 km/h |
|---|---|---|---|
| good asphalt | 0 | 0.01 | 0.05 |
| patched downtown asphalt; concrete deck or track slab | 0.02 | 0.04; 0.03 | 0.08; 0.07 |
| brick or cobble (Distillery) | 0.12 | 0.2 | - |
| grass, gravel; packed snow | 0.2; 0.05 | 0.35; 0.08 | - |

Speed buffet on top: 0 below 120 km/h, 0.05 at 200, 0.10 at 300, band 8 to 18 Hz. 0.1 deg is 1.3 to 1.7 px: felt, not seen. Multiply everything in 10.4 by `settings.shake`; with `reduceMotion` also by 0.35, roll 0, trauma limit 0.3.
### 10.5 Other cameras
Coordinates relative to the ground under the rear axle: forward f, up u, left l. Geometry from the car's dimensions, eye points (est.), check against the model.
| Mode | f, u, l (m) | V FOV at 16:9, 0 -> 300 km/h | Behaviour |
|---|---|---|---|
| chaseFar | dist 5.3 -> 6.0, height 2.25 | 52 -> 62 | yaw omega 4.2, aim +1 m further |
| hood | 1.85, 1.16, 0 | 60 -> 68 | rigid to the body, 40 % of roll and pitch, pitch -3 deg, both fender crests in frame |
| bumper | 3.42, 0.48, 0 | 53 -> 63 | 6 cm ahead of the nose, which is at 3.36 (front overhang 0.90 m, car-dynamics.md 2.1); if the model's nose differs, keep the 6 cm; rigid, 60 % of roll, buffet x1.5 |
| cockpit | 1.15, 1.08, +0.36 | 50 -> 54 | head moves 0.012 m per lateral g to the outside, 0.02 m forward per g of braking, spring 14 rad/s, damping 0.8; rolls 1 deg per g against the corner, limit 2.5; looks to the apex: yaw = clamp(6 deg x steer + 0.12 s x yawRate, +-14 deg), spring 6; horizon 70 % stabilised in roll, 80 % in pitch; target picture as in 1.4 |

Free look: offset yaw = sign(x) |x|^1.6 x 120 deg, pitch -8 to +30 deg, spring 10; on release back with 6 after 0.15 s. Mouse drag 0.15 deg per px, returns after 1.2 s when faster than 10 km/h.
Idle camera: after 45 s without input while stopped (or during autopilot), HUD fades in 0.6 s, then shots of 6 to 9 s, hard cuts, never the same twice in a row. Any input cuts back in 0.35 s.
| Shot | Lens (35 mm equiv.) | Placement |
|---|---|---|
| curb pass | 50 mm | 0.35 m high, 4 m beside the road, 30 m ahead, pans with the car |
| wheel | 35 mm | 0.5 m high, 1.6 m beside the front wheel, moving with the car, 4 deg roll |
| lead car | 85 mm | 14 m ahead, 1.1 m high, looking back |
| drone | 24 mm | 25 m behind, 18 m up, sinking 1 m/s |
| street end | 135 mm | at the next intersection on the axis, car comes toward the lens, landmark behind it |
| orbit (standing) | 40 mm | 5.5 m, 0.6 m high, 6 deg/s |
### 10.6 Photo mode
Focal length 14 to 200 mm (V FOV = 2 atan(12/f): 81 deg at 14, 53 at 24, 38 at 35, 27 at 50, 16 at 85, 10 at 135), default 35. Aperture f/1.2 to f/16, focus by click or 0.3 to 500 m, shutter 1/2000 to 1/15 s (uses the rewind buffer for true motion), exposure +-3 EV, roll +-45 deg. Free fly within 60 m of the car, 0.15 to 40 m high, collision 0.2 m. Hour, date, weather, grain, vignette, frame 16:9, 3:2, 4:5, 1:1, 2.39. Hide traffic, people, player. Step one frame back or forward from the rewind buffer. Thirds grid. Settings persist, "copy last look" button.

## 11. HUD specification (1512x982 CSS px)
### 11.1 Rules
* Unit `u = clamp(min(W/1512, H/982), 0.85, 2.2) * hudScale`. All numbers below are multiplied by u. Without the 0.85 floor text on a 1280x720 screen would drop to 9.5 px.
* Everything is anchored to its corner, margin 40. On 21:9 keep the HUD inside a width of 2.0 x H, centred. Keep x 490 to 1020, y 460 to 930 free: the car is there. Text at least 13 px, anything read while driving at least 20 px.
* **Four permanent things only**: rev line with speed and gear, minimap, objective (during a mission), route sign (within 500 m of a turn). All others appear for a reason and leave.
* Plates are #0A0B0C. White text needs alpha 0.62 or more, yellow text 0.72 or more. Contrast over pure snow [C]:
| Plate alpha | White | Yellow | Mint | Orange | Grey | Green | Blue | Red | Purple |
|---|---|---|---|---|---|---|---|---|---|
| 0.62 | 5.4 | 3.6 | 3.1 | 2.3 | 2.0 | 1.5 | 1.4 | 1.2 | 1.2 |
| 0.72 | 7.9 | 5.2 | 4.5 | 3.3 | 2.9 | 2.1 | 2.1 | 1.7 | 1.2 |
| 0.88 | 13.7 | 9.1 | 7.8 | 5.7 | 5.0 | 3.7 | 3.6 | 3.0 | 2.1 |
* So every coloured line on a plate gets a 1.5 px white casing, every coloured disc a white ring. With snow on the ground raise all plates by 0.20. White tiles get a 2 px #0A0B0C outline outside, otherwise they vanish on snow (seen in the mock).
* Type: Jost 600 for names, numbers and titles; Inter 500 and 600 for text. Tabular figures everywhere. While `public/fonts` holds only the UI's own station capitals and Jost for text, set running text 19 % larger: its x-height is 0.46 em against 0.546 em [C].
* No rounded corners except where the real thing has them (pictogram tile radius 6 % of its side, discs). No shadows, blur or gradients. Mocks: `our-hud-mock-1512x982.jpg` and `our-hud-mock-on-snow-white.jpg` in `.cache/refs/game-feel/`.
### 11.2 Elements
| Element | Box x, y (px) | Content |
|---|---|---|
| **Rev line** (bottom right) | plate 1232 to 1476, 752 to 925, alpha 0.62, follows the U 11 px outside | A **U**, the shape Line 1 makes around Union. Legs at x 1243 and 1465, top y 764, bottom y 914, corner radius 72, stroke 10. Path length 460 px = 9000 rpm, 51.1 px per 1000. Track white alpha 0.31; fill #F8C300 from the top left, down, round, up the right leg; last 500 rpm #DA251D. A station dot every 1000 rpm: radius 5 white, core 3 black. Head disc radius 11 white, core 6.5 black |
| Speed | baseline y 864, centre x 1354 | Jost 600, 97 px (cap height 68), no leading zeros. "km/h" Inter 600 13 px, baseline 881 |
| Gear | centre 1354, 914 | line bullet: disc 48 px #F8C300 with white ring, black numeral 0.53 of the disc. R and N too |
| Shift light | whole U | white from 8700 rpm; flashes 8 Hz at the limiter, steady with `reduceMotion` |
| Aid tiles | 22 x 22 at x 1204, y 858 and 830 | TC black on yellow, DRS white on green, ABS white on red. Only while acting, minimum 0.3 s |
| **Minimap** (bottom left) | x 40 to 272, y 706 to 942 | name strip 32 px in the tile colours of the nearest station (17.3), name in Jost 600, 17 px, tracking 0.15 em; 2 px grout; map 232 x 202, alpha 0.88 |
| Map content | | heading up, arrow 66 % down, 1.3 m per px to 60 km/h, 2.6 at 200. Expressway 5 px, primary 4, secondary 3.4, tertiary 2.6 in #C4C4BE, residential 1.8 in #787876, streetcar track 1 px red, water #1C3A4E, parks #22382A, landmarks as white line drawings 18 px. Route 6 px #F8C300 with black casing. Streetcars as moving red dots 5 px |
| **Street plate** | 232 x 44 above the minimap, 2.6 s when the road changes | like the real blue Toronto plate: district in small caps on top, street name below |
| **Route sign** (top centre) | x 570 to 942, y 40 to 96, alpha 0.88, frame 1 px #605D5C | order arrow, bullet, text. Bullet 38 px, street Inter 600 20 px, detail Inter 500 14 px ("Keep right, 450 m"). Arrow box 36 px: left arrows sit at the left end, right arrows at the right end. In at 500 m, or 6 s before the turn |
| **Skill chain** | x 584 to 928, y 104 to 212, alpha 0.62 (0.82 on snow) | 11.3 |
| **Objective** (top left) | tile 64 x 64 at 40, 40; plate to x 396 | white pictogram tile, title Jost 600 19 px, text Inter 500 16 px |
| Timer, meters | x 40 to 148, y 104 to 148; meters stacked below, 200 x 28 | Inter 600 32 px tabular; last 10 s on a red plate. Meter: 10 px bar, warning mark, label 13 px |
| **Toast** (top right) | 300 x 56 at 1172, 40; one at a time, queue of 3, 3.0 s | tile 40 px, two lines 16 and 13 px |
| Position | right-aligned at 1472, y 104 | "2" Jost 600 44 px, "/6" 24 px, on a plate |
| Subtitles | centred, y 900 to 936, width up to 900, alpha 0.72 | Inter 500 20 px, speaker name first |
| Prompt | x 292, y 898 to 942, beside the minimap | key cap tile and one or two words, 18 px ("Space  Handbrake"), text from `input.label()` |
| Interaction card | centred, 420 x 132, y 232 to 364, above the car | pictogram 64, title 24 px, one line 16 px, best medal, "hold E" or "hold X button" from `input.label('interact')`, key cap fills with `offer.hold` |

Other windows: 1280x720 u = 0.85, minimap 197 x 201; 2560x1440 u = 1.47, speed digits 142 px. HUD height share of the frame: 28 % at 720, 24 % at 982.
### 11.3 The skill chain as a line (event `chain`)
* A line starts at a bullet at x 596, y 172 and grows to the right, 6 px thick, to x 916. Each skill adds a **station** (dot radius 8 white, core 4.5 black) every 56 px; the sixth scrolls the line left. Combinations get an interchange (two linked dots).
* Bullet number = whole part of the multiplier, colour = that line: 1 yellow, 2 green, 3 blue, 4 purple, 5 orange, 6 grey, 7 mint. The line recolours when it changes. Decimals: Inter 14 px beside the bullet.
* Total Jost 600 38 px, baseline y 144. Last skill Inter 600 18 px, baseline 202: "Please move back +250". The part of the line ahead of the last station shrinks with `left / max`: that is the timer.
* **Bank**: a train (rounded bar 34 x 10 px) runs to the end of the line in 0.9 s, the total rolls into the toast corner. **Graze**: the timer part jumps to half, one 0.2 s flicker. **Lost**: the line turns grey, a red x badge sits on the bullet, holds 0.8 s.
### 11.4 Motion
Enter 180 ms ease-out, leave 120 ms, only along the long side of the strip, no bounce or scaling. Changing text rolls vertically like a destination sign, 220 ms. District change: the minimap strip grows upward from 32 to 150 px as a tile wall with the name in full size for 2.6 s, then folds back. `reduceMotion`: cross-fade 150 ms.
### 11.5 What hides when
Free roam, no input to the HUD for 20 s and below 30 km/h: only minimap and speed at 60 %. Photo, idle camera, results: all off. `quietHud`: speed only. Every element has a switch.
### 11.6 In the world
* **Driving line** (`settings.line`): painted chevrons on the lane, 1.1 m wide, 0.9 m deep, every 4 m, from 12 m to v x 2.5 s ahead. Needed deceleration a = (v^2 - vt^2) / (2 d): below 0.05 g green #00923F, to 0.35 g white, to 0.7 g yellow with a bar behind the chevron, above red as solid bars. Shape changes with colour, so it works for colour-blind players.
* **Turn hint** without the line: a yellow 0.25 m stripe on the road edge for the last 60 m before a turn, off by default.
* **Mission marker**: slim light ribbon 0.35 m wide, 14 m high, ground ring 5 m radius with a letter-free pictogram, readable at 300 m, fades within 25 m. **Checkpoint**: two ribbons at the curbs, width = road + 1.5 m each side, the next one at 40 %.

## 12. Skills for Toronto
### 12.1 Chain rules
```
total = base * m
m     = 1 + 0.25 * (different skills - 1) + 0.05 * (repeats)      cap 5.0, 7.0 during a rush-hour song
timer = 5.0 s, falling to 3.5 s from m >= 3 (est.)                refilled by every skill
pause = while drifting, drafting, airborne; while stopped legally at a red light or behind open streetcar doors (max 20 s)
bank  = timer runs out, or standing still elsewhere for 0.6 s     pays total / 100 XP, at most 400 per chain (proposal)
lose  = contact with dv >= 4 m/s, `dodge` (a person had to jump), reset, `rewind`
graze = contact with dv 1..4 m/s: timer halved, m - 0.25
```
Typical chains [C]: 10 skills of 4 kinds in 30 s = 1,750 x 2.05 = 3,590; 25 of 6 kinds in 75 s = 6,000 x 3.2 = 19,200; 42 of 10 kinds = 14,000 x 4.85 = 67,900. Same skill within 0.8 s counts once; the same vehicle gives one near miss per 3 s.
### 12.2 List
`kind` is the union in `Events.skill`; the *label* is what the screen shows. Labels, tiers and kind acts follow `missions.md` section 6 where it has them. Tiers separated by /.
| Label | kind | Condition | Points |
|---|---|---|---|
| *Excuse me* / *Sorry* | near-miss | `gap` below 0.9 / 0.5 m, own speed over 50, `closing` over 30 km/h; x2 if closing over 120 | 100 / 250 |
| *Sorry, sorry* / *SORRY* | near-miss | threading: near misses on both sides within 0.6 s; second tier both below 0.5 m | 500 / 1,000 |
| *Wrong way, eh* | near-miss | `oncoming` vehicle | 250 |
| *Please move back* | streetcar-slalom | pass a moving streetcar (over 10 km/h) within 1.2 m, doors closed; second line shows its real `route` | 250 |
| *Short turn*; *Nothing, then three* | streetcar-slalom | two streetcars on alternate sides within 10 s; third streetcar in one chain | 1,000 each |
| *Doors. Good.* | clean | stop 2 to 8 m behind open doors, leave after they close. Passing open doors: chain lost, Bev comments | 250 |
| *Signalled* / *Shoulder checked* / *Let someone in* | clean | 10 / 30 / 60 s over 40 km/h with traffic within 30 m, no contact | 100 / 250 / 500 |
| *Mirror, signal, merge*; fifth in a chain *Can merge* | clean | lane change on Gardiner or DVP over 80 km/h, indicator on 1 s before the line, 12 m free behind, nobody brakes | 100; 1,000 |
| *Loose gravel* / *Late for brunch* / *That's a Kensington U-turn* | drift | angle over 12 deg at over 35 km/h for 1 / 2 / 3.5 s; the last again at 6 s | 100 / 250 / 500; 1,000 |
| *Rail slick* | drift | over 8 deg slip with two wheels on wet rails, caught without spinning | 250 |
| *Burnout* | drift | wheelspin over 1.0 slip below 10 km/h for 2 / 4 s | 100 / 250 |
| *Tucked in*, then *Pulled out* | clean, speed | 1.5 s at 4 to 14 m behind a vehicle over 80 km/h; pass it within 3 s | 100, 500 |
| *Pylon gate*; five in a row *Zipper merge* | clean | between two construction pylons less than 3.2 m apart at over 60 km/h, no contact | 250; 1,000 |
| *Cone of shame*; *Community consultation*; *Patio season's over* | smash | pylon or bin; hoarding; patio furniture. Ten in one chain: *Cone season* 1,000 | 50; 100; 100 |
| *Green wave* | clean | 3 / 5 signals on green in a row, never below 25 km/h | 500 / 1,000 |
| *Made the yellow* | speed | cross the stop line on yellow. Red: *That one still has a camera*, flash, m back to 1, chain kept | 100 |
| *Under the Gardiner*; *Rail tunnel* | speed | over 7000 rpm for 2 s with `city.covered()` true; same in the York, Bay or Yonge underpass | 100; 250 |
| *Laneway* | clean | 80 m of laneway over 45 km/h without contact | 500 |
| *Off the line* | speed | green light to 60 km/h in under 2.6 s, started within 0.6 s | 100 |
| *Leaving early to beat traffic* / *Parkway, moving* / *Must be a long weekend* | speed | over 150 / 200 / 250 km/h for 3 s | 100 / 250 / 500 |
| *Mind the gap* / *The Dome's open* / *Cleared for the island* | air | 0.4 / 0.7 / 1.0 s with all wheels off | 100 / 250 / 500 |
| *Curb spot* | clean | parallel park within 0.4 m of the curb in a gap below 7.2 m, under 8 s | 1,000 |
| *After you*, *He waved*, *They waved*, *Game on!*, *Growth* | clean | wait for an animal or a person on a crosswalk; let a bus out; let a car merge; wait out road hockey; a whole green light without honking | 250 each |

Named combinations, 1,000 each, once per chain: **The commute** (Mirror, signal, merge + Excuse me + Green wave), **Queen Street special** (Please move back + Pylon gate + Made the yellow), **Lower Simcoe** (a drift + Under the Gardiner), **Polite and quick** (Doors. Good. + Off the line).
### 12.3 Stunts on the map
* Places, directions and star values: `missions.md` section 6 (16 traps with Gord, 9 zones, 14 drift zones, 10 jumps and tricks, 6 time trials, 6 showcases). Checked with the reference car (200 km/h after 377 m from standstill, 240 after 748 m): no three-star speed needs more than 90 % of what the car reaches in the listed run-up [C].
* Feel: no menu, driving through starts it. HUD line "Gord, 150 m" on approach; at the line a shutter click, the speed in 64 px for 1.5 s, stars rolling in after 0.4 s, his note under it. A better try within 60 s replaces the result silently. A drift zone shows a running bar with three marks in the meter slot.
* Extra place, not in `missions.md`: standing start on Commissioners St, (1925, 1448) to (2711, 1236), 815 m, one gentle bend, stars at 21 / 19 / 18.2 s; the car's limit is about 17.7 s [C].
* Jumps: only where the finished ground mesh really has a crest; measure air time with the bot before placing a sign.

## 13. World rules
### 13.1 Traffic that is fun to drive through
* **Threading** [C]. The road builder uses lanes of 3.65 m on expressways, 3.3 m on downtown streets, 3.1 m on local streets (`tools/city/net.py`). Between two centred cars of 1.85 m that leaves 1.80 / 1.45 / 1.25 m; the GT3 RS is 1.90 m wide, 2.03 with mirrors. When the player closes from behind at over 30 km/h and aims at the gap, each neighbour drifts `(4.28 - lane width) / 2` to the outside within 1.0 s (0.32 / 0.49 / 0.59 m): gap 2.43 m, 0.2 m to spare each side. Return after 2 s. If a neighbour has no room (curb, parked cars, streetcar), it brakes instead.
* Density per lane and kilometre at `trafficDensity` 0.6 (est.): Gardiner and DVP 10 at 95 to 108 km/h (one car every 100 m per lane, every 33 m of road over 3 lanes), rush hour 25 at 40 km/h, night 4; downtown main streets 18, at night 6; side streets 3 moving, both curbs parked. FH shows 0.9 per picture; aim for 4 to 8 on main streets by day. Races run at 25 % (`missions.md`).
* Cruise speeds: Gardiner 105 to 120 % of the limit, streets 90 to 115 %. Following time 0.8 to 1.8 s, minimum gap 2 m, acceleration 1.5, comfortable braking 2.0 m/s^2.
* Predictable first: indicator 1.5 s before every lane change, no lane change into the player's path when he is less than 1.2 s behind, no braking test. A driver who is surprised brakes and honks, he does not swerve toward the player.
* Every 60 to 90 s of free roam one small readable event ahead of the player: double-parked van with hazards, streetcar loading, a taxi U-turn 80 m away, a cyclist with a delivery bag, a film truck. Never spawn or remove in view within 120 m.
### 13.2 Rivals and pace
* Three to six rivals per race, characters as in `missions.md` section 6. Same physics limits as the player: no grip or power bonus.
* Pace factor from the preset, applied to corner speed and braking point. Adjustment by distance: at most +4 % when more than 4 s behind, -6 % when more than 4 s ahead, eased over 10 s, **zero in the last 20 %** of the race.
* Start: two columns, 9 m rows. For 4 s rivals keep their column and accept a lift. Contact with the player in the first 8 s is damped (impulse x0.3).
* One mistake per rival and 90 s: brakes late, runs wide by 1 to 1.5 m. Overtaking them there must feel earned.
### 13.3 Presets (a preset only writes the existing `Settings` fields; the last two columns belong to the game core)
| Preset | gearbox | tc | abs | stability | steeringAssist | brakeAssist | line | damage | Medal times | Rival pace |
|---|---|---|---|---|---|---|---|---|---|---|
| Sunday driver | auto | 3 | on | 2 | 0.8 | 0.5 | on | off | x1.15 | 0.88 |
| Commuter (default) | auto | 1 | on | 1 | 0.6 | 0 | off | on | x1.0 | 0.94 |
| Night shift | manual | 1 | on | 1 | 0.35 | 0 | off | on | x1.0 | 0.98 |
| Track day | manual | 0 | off | 0 | 0 | 0 | off | on | x1.0 | 1.0 |

After two failed tries offer the next easier preset once, on the retry card, never again in that mission.
### 13.4 Light, season, weather
Sun in Toronto, local time [C]:
| Date | Sunrise | Sun 10 deg up, evening | Sunset | Sunset azimuth, against the street axis | Civil dusk ends |
|---|---|---|---|---|---|
| 21 June | 5:35 | 19:54 | 21:02 | 304, 51 deg to the right of a westbound street | 21:38 |
| 22 September | 7:03 | 18:17 | 19:17 | 271, 18 right | 19:45 |
| **25 October** | 7:43 | 17:15 | 18:20 | **254, straight down the street** | 18:49 |
| 8 December (M01) | 7:38, civil dawn 7:05 | 15:25 | 16:41 | 239, 15 left | 17:14 |
| 21 December | 7:47 | 15:26 | 16:43 | 238, 16 left | 17:16 |
| **16 February** | 7:16 | 16:43 | 17:48 | **253, straight down the street** | 18:17 |
* What `hour` and `doy` of the missions mean for the light [C]: **at the horizon** M01, M12, M13 (sunrise), M17 (starts 21 deg up and 2 deg off the axis of the westbound streets, ends at sunset); **low** M05 (3.5 deg up, 20 deg left of a westbound street); **after sunset** M14 (-2 deg, blue snow), M03 (-8 deg); **dark** M04, M06 (first dawn), M08, M09, M15; **day** M02 (16 deg), M11 (22), M16 (35), M10 (42), M07 (54).
* Hours of game time per real minute (`weather.dayRate`): 0.30 while the sun is between -6 and +12 deg, 0.75 by day, 0.80 at night. A day then lasts 38 to 39 real minutes in every season, 12 to 14 of them with a low sun [C] (at the present constant 0.5: 48 minutes, 7 to 8 with a low sun).
* Date: each mission writes its own `doy`; free roam keeps the date of the last mission and runs on. A change of date only behind a mission start or a subway ride, never in view. No snow in free roam before M14 (its reward).
* Weather in free roam: a change every 6 to 10 real minutes, transitions 40 to 90 s, wetness lagging as in `weather.ts`. Shares: summer clear 55, cloudy 25, rain 12, wet after rain 8 %; autumn 35, 30, 20, 10, fog 5; December before M14 overcast 45, cloudy 25, clear 15, wet 10, fog 5; after it snow 25 from the first two. The first free roam is dry. Later rain should start at blue hour: wet neon is the best look the renderer has.
### 13.5 Mission flow
1. **Approach**: ribbon from 300 m; within 60 m the card slides in: pictogram, title, one line, best medal. **Accept**: hold Interact (E or Enter, X button) 0.3 s inside the ring at under 60 km/h; the autopilot brakes the car into place. No menu.
2. **Intro**: one shot, 4 s or less, shows the destination or the obstacle, any key skips. **Countdown** only for timed runs: three door lamps, 0.8 s each, with our chime; throttle may be held (launch control).
3. **Run**: objective, one meter at most, splits shown 1.6 s.
4. **Finish**: `ctx.slowMo(0.35, 0.5)`, cut to a camera 35 m ahead, results from 1.2 s: medal, time, up to three lines "what cost you time" (stopped 9 s at Church, two walls 4 s), Retry and Continue. **Retry** is instant: under 1.0 s from key to rolling.
5. After a mission: three suggestions on the map: something small within 1 km, and the next two unlocked missions in the order of section 15.
### 13.6 Rewind
R or Y, 25 s buffer, free. Plays back at 3x with a 0.25 s ramp, sound through an 800 Hz low-pass at -8 dB, a rail strip at the bottom with a sliding marker, release to continue. Physics resumes with a 0.4 s slow start (0.3 to 1.0). After an impact with dv over 6 m/s show the prompt for 2.5 s. Chain is lost, mission clock runs back too, medals unaffected.
### 13.7 Collisions
* Walls: friction 0.15 to 0.2, restitution 0.1. Below 25 deg turn the car parallel with up to 2.5 rad/s^2 and remove at most 12 % speed per contact.
* Props lighter than 60 kg: -2 % speed; hydrants, bike rings, bins 3 to 5 %; poles stop below 50 km/h, break above with -35 %. Streetcars are immovable (42 t).
* Cars hit: dynamic for 4 s, driver honks, hazard lights, then drives on or is replaced out of view. People always jump clear, never fall, somebody comments, the chain is lost.
* `ctx.slowMo(0.5, 0.3)` only for dv over 14 m/s, off with `reduceMotion`.
* Damage visible: scratches, one hanging lip, cracked lamp glass; repaired on every subway ride and in the garage. Alignment pull at most 1.5 deg.
### 13.8 Accessibility defaults
Subtitles on, speaker names, sizes 20 / 24 / 30 px, background opacity 0.72 to 1. Colour-blind: line colours always carry their number, medals their name. Game speed 70 to 100 % in missions. Auto-brake and one-hand layouts (steer and throttle on one stick). Remap everything. Hold or toggle for every hold. Shake, blur, rumble, flash sliders. No flash larger than 10 % of the screen above 3 Hz. All menus reachable by keyboard and pad with visible focus (3 px yellow outside, 2 px black inside).
### 13.9 Contract with `src/game/api.ts`
* In place: event `chain`, richer `near-miss`, `dodge`, `rewind`, `TrafficAgent.doors / indicator / route`, trigger rumble, `ctx.slowMo`, `ctx.timeScale`, `MissionDef.doy` and `temp`, XP and rank, settings `quietHud, subtitles, subtitleSize, shake, rumble, deadZone, gameSpeed, fps`.
* Mission data for the HUD of section 11: interaction card = `missions.offer`, prompt = `missions.hint`, three door lamps = `missions.countdown`, route sign and route line = `missions.route` with `along` (draw neither when `noLine`), map pins = `missions.marks`.
* Open: Interact shares E with shift up and the X button with shift down, and the car changes gear on every press, also with the automatic gearbox. While `missions.offer` or an Interact prompt is showing, that press must not shift.

## 14. Audio mix and haptics
### 14.1 Mix (est., built on the levels in car-dynamics.md section 11)
Loudness: -16 LUFS integrated while cruising, -12 short-term at full throttle, true peak -1 dBTP. dB relative to the exhaust in chase view at full throttle and 9000 rpm:
| Bus | Chase | Far | Hood | Bumper | Cockpit |
|---|---|---|---|---|---|
| Exhaust, full load (cruise: -12) | 0 | -2 | -5 | -8 | -9, low-pass 1.2 kHz |
| Intake | -9 | -12 | -3 | -6 | 0 |
| Valve gear, gear whine | -18 | -22 | -12 | -14 | -8 |
| Rolling noise at 100 km/h | -12 | -14 | -10 | -6 | -11, low-pass 900 Hz |
| Tyre squeal, full slide | -3 | -5 | -3 | -2 | -7 |
| Wind at 200 km/h | -8 | -9 | -5 | -6 | -8 |
| City around the car | -10 | -9 | -11 | -12 | -22, low-pass 1.5 kHz |
| Echo and room | -8 | -7 | -10 | -11 | -18 |
| Radio | -10 | -10 | -10 | -10 | -8 |
| Dialogue | -4, ducks music 6 dB (radio hosts 10 dB, `missions.md`), engine 3 dB, 80 ms in, 400 ms out | | | | |
* Wind gain = 55 log10(v / 200 km/h) dB: -12 at 120, 0 at 200, +5 at 250. Who leads: engine under load always; when cruising, tyres to 120 km/h, wind above 160.
* **Echo of facades**: one early reflection per side, delay 2d/343 s: 3 m 17 ms, 6 m 35 ms, 10 m 58 ms, 13 m (Bay St towers) 76 ms, 20 m 117 ms. -6 dB, low-pass 3 kHz, distance from rays at 10 Hz, smoothed 0.2 s. Glass towers brighter (5 kHz), brick 2.5 kHz, open side none.
* **Rooms**: lake shore dry; side street 0.5 s decay; tower canyon 1.2 s; under the Gardiner 1.1 s with a flutter from the column rows passing; rail underpass at York, Bay, Yonge 1.8 s and engine +4 dB; parking garage 2.4 s. Cross-fade 0.25 s, start 5 m before the portal.
* **Passing whoosh**: object closer than 4 m, relative speed over 40 km/h. Noise 300 to 2500 Hz, duration 2.2 d/v (0.1 to 0.5 s), gain -18 + 20 log10(v/100) - 12 log10(d/1.5 m) dB, pan across. Poles 60 to 120 ms ticks. A row of parked cars at 100 km/h gives 4.3 whooshes per second.
* Rush-hour song: every 4 to 8 minutes the radio announces one with a jingle; 90 s; chain cap 7; HUD bullet turns mint. Gear change, limiter, crackle: car-dynamics.md 11.4. Silence is a tool: 0.4 s before a result chord, and after the engine stops at the lake.
### 14.2 Haptics
Chrome 126 and later: `gamepad.vibrationActuator.playEffect('trigger-rumble', { duration, strongMagnitude, weakMagnitude, leftTrigger, rightTrigger })` where `actuator.effects` contains it, else `'dual-rumble'` [S25, S26]. strong = low-frequency motor, weak = high-frequency. A new call replaces the running effect; effects longer than 5 s may be cut; rejected while the page is hidden [S27]. On macOS the evidence conflicts: one project reports that a wired Xbox pad claims success without vibrating, a test site says it works [S26]. Offer a test button in the settings.
Scheduler: every 100 ms sum all sources per motor (clamp 1), send one effect of 130 ms. Pulses under 60 ms are sent at once, then the scheduler resumes. Multiply by `settings.rumble` (0.7).
| Source | strong | weak | Triggers | Pattern |
|---|---|---|---|---|
| Rear tyres sliding | clamp((s-0.85)/0.8) x 0.7 | 0.1 | right 0.3 | continuous |
| Front tyres sliding | 0 | clamp((s-0.85)/0.8) x 0.6 | | continuous |
| ABS; traction control | 0; 0 | 0.25; 0.15 | left 0.6; right 0.45 | 14 Hz (35 ms on, 35 off); 12 Hz |
| Limiter | 0.1 | 0.5 | right 0.4 | 13 Hz |
| Upshift / downshift | 0.45 / 0.25 | 0.2 | right 0.5 / - | 40 ms |
| Streetcar rail; curb | 0.35; 0.7 | 0.5; 0.4 | | 35 ms; 60 ms per axle |
| Brick, cobble; road above 200 km/h | 0.15; 0.05 | 0.25 to 0.5 by speed; 0.12 | | continuous |
| Landing | v/5 | 0.3 | | 120 ms, decaying |
| Collision | clamp(dv/12) | 0.6 | both 0.4 | 80 to 250 ms |
| Near miss; checkpoint, bank | 0 | 0.35; 0.3 | | 50 ms on the frame of closest approach; two pulses 30 ms, 70 apart |

Buttons as bound in `input.ts`: RT throttle, LT brake, left stick steer, right stick look, A handbrake, B shift up, X shift down and Interact, Y rewind, LB look back, RB camera, LS click horn, RS click DRS, D-pad up photo, right radio, left indicators (left, right, off), down lights (hold 0.6 s: back on the road), View map, Menu pause. FH players [S19] find everything where they expect it except four: LB is the clutch there, RS click the horn, D-pad left the chat, down the assistant. Dead zones, trigger curves and steering filter: car-dynamics.md 12.3 and 12.5.

## 15. Progression, one to two hours
XP, ranks and unlocks: `missions.md` section 3; side content: sections 5 to 7. This section adds the pacing.
* **Length** [C]: the 17 missions add up to 97.5 km, about 80 min at silver pace with intros and results (est.). With 2 min of free roam between them the whole story takes just under two hours; after one hour a player has done about nine missions.
* **Rank curve** [C], silver medals plus 200 to 300 XP of small finds between missions: Tourist after M01, Student after 3, Renter after 5, Has a Guy after 8, Knows a Shortcut after 12, Local at the credits (about 41,000 XP). A new rank every 2 to 5 missions, no rank gates anything.
* **Not priced in `missions.md`** (proposal): banked chain total / 100 XP, at most 400; first visit of a station (within 40 m of an entrance) 150 XP. The station then is a subway stop for fast travel and gives its wall colour (17.3) as a car paint: a reason to visit every corner that costs only a colour value. No second currency.

Suggested order for the map. It respects the unlock groups, mostly alternates fast and careful missions and never puts two night missions in a row:
| Block, minutes | Missions | Light and verb, in this order | New for the player |
|---|---|---|---|
| Opening, 0 to 6 | drive, M01 | December dawn, careful hands | driving, chain, first station, Gord |
| 1, 6 to 35 | M04, M12, M06, M05 | wet winter night on the clock; April sunrise, exact; dark dawn to the ferry; low sun against the price clock | wet neon, traps, drift zones, quays |
| 2, 35 to 55 | M08, M02, M10 | calm at 2 am; clear morning race with a streetcar; hot afternoon, wide load | doors and diversions, first races, showcase S1 |
| 3, 55 to 75 | M03, M13, M07 | rain after dark, four passengers; May sunrise at walking pace; expressway flat out | rush-hour songs, expressway events |
| 4, 75 to 105 | M09, M14, M11, M15, M16 | wet night, careful; first snow at dusk; August morning, wide and gentle; night rain, chase; October Sunday, by memory | snow, then everything open |
| Finale, 105 to 115 | M17 | three rides from 21 deg of sun to sunset | the city as a stranger sees it |

**Rhythm**: mission 3 to 6 min, free roam 2 to 4 min, a quiet drive after every hectic one, something new (place, weather, rule or line of dialogue) at least every 5 minutes. After the credits: live idle camera, then free roam and race R13.
Map data warnings:
* **Queen Street is closed in OSM between Bay (-26, 51) and Victoria (282, 51)** for subway construction. `missions.md` routes around it; so must rivals, streetcars and the route finder.
* All 282 coordinates of `missions.md` and the 317 points in `data/missions/*.json` checked against the enlarged `REGION` in `tools/city/config.py` [C]. Road places still outside: Mount Pleasant Rd (trap 475 m, zone up to 613 m), Christie at Davenport (jump MIND THE GAP, 326 m), Geary and Dovercourt (errand STARTER, 792 m), the Park Rd end of Rosedale Valley Rd (6 to 30 m: zone RAVINE, T05, R06, M14). `routes.json` already has shorter substitutes for the drives that did not fit (`short`, among them R07 and STARTER); the trap, the zone and the jump still need another place or a larger region. The ferry (S2) and aeroplane (S3) starts are outside on purpose.
* Cherry St's last 430 m before Unwin Ave and Unwin Ave itself are outside [C]: close them with port fencing. Rare straights for over 200 km/h: Gardiner, DVP, University, Lake Shore, Commissioners.

## 16. The first five minutes
Clock starts when the player presses Drive. New game: 8 December (`doy` 342), 07:11, `cloudy`, -4 deg C, `trafficDensity` 0.4, people 0.5, dry. The sun is 5 deg below the horizon: lamps and windows still lit, the dawn band over the lake 30 to 45 deg right of the road. `dayRate` 0.17 until the result of M01, so 07:42 (`hour` 7.7) falls on the start of M01 and sunrise (07:38) on the Bay St tunnel [C]. Positions from map data [C].
**Before**: loading under 12 s: a line map whose stations light up with honest labels. **Title**: live picture in the same light as the first second of play, later in the light of the save, otherwise Drive is a visible jump. Shots of 8 to 10 s, hard cuts: (a) behind the car on the Gardiner near (-3591, 958), 75 mm, skyline dead ahead with the tower 4 deg right of the road; (b) from Front and Jarvis (693, 545) looking west, 50 mm, Flatiron prow with the towers behind; (c) from Bay and King (-14, 429) looking north, 85 mm, Old City Hall clock tower closing the street; (d) under the Gardiner at Fort York Blvd, 28 mm, columns passing. THE SIX in station lettering on a white tile wall at the left third, menu lines, no logo animation longer than 1 s.
| Time | Place | What happens | Camera, HUD, sound |
|---|---|---|---|
| 0:00 | (-3159, 922), rolling at 100 km/h, 6th gear | the title wall slides off like a train leaving, no loading, no black | shot 1, 2.2 s: 0.45 m high beside the front wheel, 35 mm. Engine cross-fades in |
| 0:02 | (-3076, 916) | shot 2, 2.2 s: 30 m ahead at the parapet, 85 mm, the car comes out of the blue with its lamps on | wind and road only |
| 0:04 | | shot 3 falls into the chase pose over 1.4 s. Lit tower 3 to 5 deg right of the road, 2.3 km away | radio fades up: THE ONES 98.2, link 7 of `missions.md` ("It's seven-eleven") |
| **0:06** | (-2992, 910) | **player has control** (autopilot steering cross-fades out over 1.0 s, speed held until first throttle) | speed and rev line slide in; prompt "W" or "RT" until used |
| 0:08 | (-2909, 906) | the deck bends 20 deg right, the skyline swings left: first steering, no text needed | minimap slides in |
| 0:16 to 0:46 | (-2664, 948) to (-1695, 1187) | three slower cars placed so that a near miss is likely but not forced; open left lane beside them | first station dot on the chain, "Excuse me +100". No explanation, the line explains itself |
| 0:46 | (-1695, 1187) | the phone (sound `phone`): Bev, two short lines: somebody at Union has a tray for you (wording: `missions.md`) | first subtitle, radio ducks |
| 0:56 | (-1360, 1217) | condo towers close in on both sides, stadium and tower on the left, 690 m and closing: the tower no longer fits into the picture | route sign "Bay St, keep right, 500 m", the green guide sign overhead matches; nothing else new on the HUD |
| 1:11 | (-859, 1243) | ramp; tower 345 m away on the left, fills the side window | engine off-throttle, crackle; prompt "S" or "LT" until used |
| 1:33 | (-502, 1236) | Lower Simcoe into Harbour St: first signal, kept green this once; first people with coffee | speed rhythm of the city begins |
| 1:33 to 2:21 | Harbour St, 500 m | signal at York that turns yellow as you arrive: stop or "Made the yellow +100" | chain or brake, both are right |
| 2:21 | (-4, 1191) | left on Bay St, under the Gardiner deck (z 1073 to 1058) | street plate BAY ST, echo |
| 2:42 to 2:51 | (-2, 928) to (-3, 820) | the rail tunnel, 108 m, dark, lamps passing | exposure opens, room echo 1.8 s, "Rail tunnel +250" if he revs |
| **2:51** | (-3, 820) | out of the dark: Union on the left, the gold glass tower behind it, and Old City Hall's clock tower exactly in the axis of Bay St, 0.8 km ahead, 7 deg tall | trim strip grows into the UNION tile wall, first station stamp. Music thins to one pad for 3 s |
| 2:58 | (-9, 738), Bay and Front | M01 starts without a menu: a hand puts the tray in, "Straight up Bay" | title band DOUBLE-DOUBLE, thermometer and "Don't spill" |
| 3:00 to 5:09 | Bay St, 2,908 m | M01 as written (`overcast`): Queen hoarding after 693 m, Gord at Dundas, Roz from College on | gold 1:56, silver 2:11, bronze 2:30 |
| **5:09** | (58, -2022), hoist gate | result over a shot from 1.2 m height tilting up the tower to the crane. At the finish `weather.set('cloudy', 40)`: at 08:04 the sun is 3 deg up, the crane 308 m above is in sunlight, the street still in blue shade [C] | medal chord, two lines "what cost you time", first rank: Tourist |
| 5:20 | | the map opens once, 6 s: drift zone THE BEACH, FORMERLY 0.6 km, M04 2.8 km, M05 4.7 km. Closes by itself | |
| 5:26 to 7:00 | Bloor, Bay, Davenport, 615 m, then Avenue Rd | BAY station after 20 s, the drift zone after 45 s, Gord in the Avenue Rd underpass at 1.5 km: three finds on one line of road | prompts for camera, look back, rewind, each once, only when useful |

Checks for a playtest with new players: control within 6 s of Drive; nobody asks what the line at the top is after the second chain; M01 passed at the first try by 8 of 10; at 5:00 the player names a street without looking.
Evening variant for returning players and trailers: 21 June 19:00, `dayRate` 0.5: the sun is 6 deg up at 20:17 and sets at 21:02, four minutes in [C].

## 17. Visual identity from the subway
Use the *system* (tile, grout, trim band, bullet, arrow, order of a sign), never the brand: no TTC name, no keystone logo, no copied pictograms, no official font files. Real station and street names as text are fine.
### 17.1 The lettering
* **Toronto Subway** (1954, designer unknown) is a geometric capital alphabet close to early Futura, sandblasted into glass tile and painted. No lower case in the original [S28, S29]. Digitised in 2004 by David Vereschagin (Quadrat), a commercial font [S30]. The TTC has its own redraw for the 2013 signs; neither is open.
* Shapes [M]: C, G, O, Q nearly circular; B, E, F, H share a bar at mid-height; S from two half-circles with diagonal ends, larger below; R with a small bowl and straight diagonal leg; Q with a short diagonal tail crossing the bowl; A, M, N, V, W with sharp points that overshoot the line. Stroke 0.17 of the cap height, square ends.
* Spacing: wide. Gap between letters 0.33 to 0.44 of the cap height. Widths in cap heights: B 0.68, D 0.71, Y 0.90, A 1.0.
* On the wall [M]: big name, below it the street at **0.40 to 0.41** of its height ("QUEEN STREET" under OSGOODE), and the name again small and light inside the trim band. Letters ignore the tile joints and run across them.
* Not every station has it. King, College, Dupont and the old Dundas wall use other sans-serifs from the 1970s and 80s rebuilds [M]. Do not copy those four as reference for the alphabet.
* Wayfinding signs use Swiss 721 (a Helvetica): Medium for text, Bold Condensed for route numbers [S31].
### 17.2 Wall construction [M]
| Type | Stations | Tile w:h, bond | Trim |
|---|---|---|---|
| 1966 wall (our default panel) | Bay, Bathurst, Christie, Ossington, Dufferin, Sherbourne, Castle Frank, Broadview, Yonge | **2:1, stack bond**, thin dark joints about 1/25 of the tile height; name cap height 1.3 tiles | one course of darker tile at the top, light name in it |
| Tall panels | St Andrew, Osgoode | white enamel, width 3 cap heights, joints only vertical | band 0.8 cap heights |
| Vertical half-drop | TMU (Dundas), Wellesley | 1:2, each column shifted by half | Wellesley: one course of square dark tiles; TMU: aluminium rail at mid-height |
| Square | King, College, Queen | 1:1; King and College with darker edges, Queen plain white | King none, Queen one inlaid band |
| Curved tunnel lining | St Patrick, Queen's Park | large curved panels | dark band and a separate sign panel |
| Special | Museum (bronze panels, column figures), Dupont (orange hexagon mosaic), Spadina Line 1 (honey rounded hexagons), Dufferin (green and white pixels), Sherbourne (strips of coloured triangles), Bloor (alternating ribbed tiles), Spadina Line 2 (small streetcar silhouettes above and below the name) | | |

Every platform has a yellow warning strip at the edge: our only "danger" texture.
### 17.3 Station colours
Hex values are my swatches from current photos, balanced by eye next to the photo (`our-station-palette-vs-photos.jpg`), not paint codes; light in the stations differs, expect +-10 %. Contrast of text on tile at least 4.6:1 everywhere [C].
| Station (line) | x, z | Tile | Trim | Text on tile | Accent | What the wall looks like today |
|---|---|---|---|---|---|---|
| Union (1) | -105, 752 | #E9E7E4 | #3C3D43 | #1F2024 | #15205E | white panels, charcoal ceiling band with white name, coloured art glass along the track |
| King (1) | 189, 456 | #D3AA4F | #7A4B3A | #571B26 | #E0BD6A | mottled ochre glaze, oxblood letters, brown brick floor |
| Queen (1) | 182, -5 | #E9E5DC | #224557 | #1C2C63 | #B4471F | white tiles, navy letters, steel-blue band with cream name, orange-red ceiling beam |
| TMU, was Dundas (1) | 175, -428 | #D2BB04 | #2A2827 | #17170F | #D6D3E6 | acid yellow, dark sign panel with white letters |
| College (1) | 167, -908 | #CBB48C | #23263A | #2A1E16 | #7D5A2C | tan tiles burnt brown at the edges |
| Wellesley (1) | 243, -1449 | #8DA092 | #5E7264 | #15130F | #C9CFC6 | sage green, rust-coloured joints |
| Bloor (1) | 262, -2052 | #DFD3BF | #1E4A41 | #0B2A28 | #8A8A8C | cream ribbed tiles, dark green bands, polished steel columns |
| Yonge (2) | 262, -2052 | #E3D9B8 | #5A6F86 | #3D5063 | #F2EAD0 | pale cream, slate blue |
| Rosedale (1) | 227, -2719 | #5E5742 | #3A3629 | #E6CF63 | #8E7A5A | olive diamonds, yellow letters |
| St Andrew (1) | -398, 416 | #E4E4E3 | #17332D | #0B3325 | #31432F | white enamel, deep green, "KING STREET" below |
| Osgoode (1) | -433, 57 | #E2E0DF | #11131A | #0B0C0D | #E1CE87 | white enamel, black band; 1963 yellow glass exposed in 2026 |
| St Patrick (1) | -440, -410 | #B9E0C3 | #2B6948 | #0F4A35 | #A6D8B8 | curved mint tunnel, dark green sign |
| Queen's Park (1) | -436, -972 | #DDD5CC | #4A5263 | #3A4152 | #5C6480 | curved warm white, slate band |
| Museum (1) | -455, -1808 | #63402F | #3B261D | #E8B04A | #B8A89A | bronze panels, gold letters, giant M, carved columns |
| St George (1, 2) | -830, -2103 | #B4D0B6 | #2F5A4B | #101C14 | #D6A21C | mint, dark green; one side with a yellow band |
| Spadina (1) | -1280, -2248 | #C99A55 | #454957 | #2A2320 | #A9713F | honey hexagons, orange-brown brick |
| Spadina (2) | -1280, -2248 | #EADDBB | #1B1714 | #1B1714 | #FFFFFF | cream with black |
| Dupont (1) | -1262, -2957 | #D98A3D | #5B4A45 | #3A2420 | #F0C27A | orange penny mosaic |
| Bay (2) | -111, -2093 | #E6E4DC | #3E7561 | #2C4A35 | #8FB09C | white and green, "YORKVILLE" below |
| Bathurst (2) | -1867, -2119 | #E6E6E2 | #8596A6 | #35495A | #C7CED4 | white, pale blue band (text on the band: #1C2833) |
| Christie (2) | -2479, -2088 | #E8C39A | #1F3F36 | #0B2F26 | #F3DDBF | peach and dark green |
| Ossington (2) | -3147, -2085 | #E4E4E3 | #3E1712 | #331512 | #8E1F1C | white and dark red-brown |
| Dufferin (2) | -3914, -2067 | #E0D8DE | #2A211C | #32241A | #8DB56A | white dissolving into green pixels |
| Sherbourne (2) | 1028, -2000 | #E9E3D6 | #54705F | #1A160A | #D8A02B | cream, grey-green band, triangle mosaics |
| Castle Frank (2) | 1635, -1961 | #E6C596 | #6B3426 | #5A2C20 | #F2D9B4 | peach and red-brown |
| Broadview (2) | 2583, -2087 | #E6E7E3 | #23312C | #141418 | #A02222 | white, black-green band, one red disc on the wall |

26 rows, 24 stations (Bloor-Yonge and Spadina have two looks). The published 1954 to 1966 schemes [S32] differ from today's walls at Bloor, King, College, St Andrew and Osgoode: use the photos.
Districts without a station get one by hand: Kensington and Chinatown = Spadina (2), Distillery and St Lawrence = King, Liberty Village and Queen West = Ossington, waterfront and Fort York = Union, Regent Park and Riverside = Broadview, Annex = Bathurst, Yorkville = Bay.
### 17.4 Lines, bullets, arrows, pictograms [S31]
| Line | Hex | Numeral | Linear RGB (for in-world use) |
|---|---|---|---|
| 1 yellow | #F8C300 | black | .939 .546 0 |
| 2 green | #00923F | white | 0 .287 .050 |
| 3 / accessibility blue | #0082C9 | white | 0 .223 .584 |
| 4 purple | #A21A68 | white | .361 .010 .138 |
| 5 orange | #EB8738 | white, large only (2.4:1) | .831 .242 .040 |
| 6 grey | #969594 | white, large only (2.7:1) | .305 .301 .296 |
| 7 mint (in the 2023 standards, no line in service) | #8BCA98 | black | .258 .591 .314 |
| Red / black / dark grey / light grey | #DA251D / #0A0B0C / #605D5C / #DEDEDD | | .701 .019 .012 (red) |
* Module M = height of the sign strip, ours is 56 px. White ring disc 0.75 M, coloured disc 0.70 M, numeral 0.37 M high. Pictogram tile 0.75 M, white, rounded 0.045 M, solid black glyph. Arrow box 0.65 M. One text line: cap height 0.26 M; second line 0.18 M.
* Arrow: 45 deg head, shaft 0.18 of the box, straight-cut ends, three-arm head without barbs. Eight directions only. Order: arrow, bullet, text on black; mirrored when pointing right. Real signs hang 300 to 400 mm high with 2400 mm clearance, black, back-lit.
* Status badge at the top right of a bullet: red x, green check, orange exclamation mark. We use it for mission state. Route markers: rounded rectangle 1.7:1, red with condensed white numerals, blue-white for night routes. We use them for streetcar labels on the map.
* Pictograms are drawn front-on, solid, one object, 2 to 3 inner cuts, optical weight like the bold type. Draw our own set in this manner: cup, puck, ferry, raccoon, pylon, parcel, clapperboard, snowflake, lamp, plane, loop, lawn chair (Gord), glove, drift marks, ramp.
### 17.5 Keeping it from looking like a template
1. One idea per part, taken from a real object: rev counter = the U of Line 1, district strip = the wall you would see downstairs, route = hanging sign, chain = growing line, loading = line map. If a part has no real counterpart, leave it out.
2. Tiles are a grid, not a texture: every panel's size is a whole number of tiles plus joints; names run across joints. Flush edges: strips touch the minimap and each other with a 2 px joint, no floating cards with equal gaps.
3. Colour comes from the place. The HUD looks different in Kensington and on Bay, while type and geometry stay the same. At most two tile colours on screen.
4. Asymmetric like a sign: arrow at the end it points to, text left, nothing centred except the chain and subtitles. Wide letter-spacing only for station names, all other text in normal sentence case.
5. Real wear at large size only: on title, garage and results the tile wall is rendered in the scene with chips and reflections; on the HUD it is flat.
6. Dry copy: "Next stop: Broadview", "Sorry for the delay" on the retry screen. Never "Mission failed". Sound matches: our own three-note door motif at every phase change.
7. Test: cover the names. If a Torontonian still says "subway", it works; if somebody says "metro app", redo it.

## 18. Open fonts (all SIL OFL 1.1, licence text checked in each folder)
Base: `https://raw.githubusercontent.com/google/fonts/main/ofl/<folder>/` plus `OFL.txt` and the file.
| Font | File | Judged against wall photos [M] | Use |
|---|---|---|---|
| **Jost** | `jost/Jost%5Bwght%5D.ttf` (135 KB) | closest: pointed N, A, W, Q tail crosses the bowl, right R; cap 0.70 em; tabular figures | station names, titles, numbers, weight 600, tracking 0.15 em for names |
| Outfit | `outfit/Outfit%5Bwght%5D.ttf` | second: rounder, flat vertices; tabular figures | fallback |
| League Spartan | `leaguespartan/LeagueSpartan%5Bwght%5D.ttf` | heavy, wavy Q tail, no tabular figures | posters only |
| Josefin Sans | `josefinsans/JosefinSans%5Bwght%5D.ttf` | 1920s character, flag-shaped Q tail, low x-height; reserved font name | no |
| Urbanist, Questrial, Didact Gothic, Poppins, Kumbh Sans | same scheme | too light, too modern or changes contrast | no |
| **Inter** | `inter/Inter%5Bopsz%2Cwght%5D.ttf` (877 KB, subset it) | closest open match to Swiss 721 on the signs; tabular figures, case-sensitive forms | running text 500, sign text 600 |
| Instrument Sans | `instrumentsans/` | lighter alternative, 194 KB | fallback |
| **Archivo**, width 75, weight 700 | `archivo/Archivo%5Bwdth%2Cwght%5D.ttf` | like the condensed route numerals | route markers |

Subset to Latin and the glyphs used, WOFF2, licence text next to the files. Fonts with a reserved name (Josefin, Lexend) must be renamed when subset. Comparison sheets: `our-font-test-station-caps.jpg`, `our-font-test-wayfinding-text.jpg`.

## 19. Reference pictures in `.cache/refs/game-feel/` (69 files, 10 MB, all .jpg)
Looking only, never shipped.
**Forza Horizon gameplay**: automatic YouTube stills, 1280x720, page `https://www.youtube.com/watch?v=<id>`; copyright uploader, Playground Games and Microsoft, not free.
| id | File: what it shows |
|---|---|
| UHBRe_d8jKk | fh6-chase-gt3rs-103kmh: chase near, close and high pitch; fh6-chase-gt3rs-189kmh-street-race-marker: purple marker, map |
| BuDncTJf3X8 | fh6-chase-gt3rs-114kmh-cornering: car yawed into the corner, camera lag; fh6-chase-gt3rs-253kmh and fh6-chase-gt3rs-348kmh: wide FOV at speed |
| 8EPCIGsy4dk | fh6-chase-gt3rs-163kmh-leaf-blur: motion blur on leaves, compact speedometer; fh6-chase-gt3rs-188kmh-passing-car: near car smeared, road sharp in the distance |
| s5Jf2BjE3sk; qknyyUuTWis | fh6-chase-gt3rs-166kmh-event-marker: world event marker; fh6-chase-gt3rs-skill-song-banner: skill song timer |
| OaVMFuNQ9nQ; UDCOPIjOXRg | fh6-cockpit-gt3rs: cockpit of our car; fh5-drift-camera-large-angle: drift view (streamer's face covered by me) |
| cTKGs-o9Qk4; V9vDELyPnj8 | fh6-braking-abs-lit-scoreboard: braking pull-in, scoreboard; fh5-rewinding-label: rewind |
| wSqAEc-tucg | fh6-hud-free-roam-dusk: complete HUD; fh6-hud-delivery-job-night-alley: timer, distance |
| Mxlgr0FMhrQ | fh6-hud-circuit-race-gates-and-line: banner gates, chevrons; fh6-result-second-place: result text |
| jhxap0OoWOE; t6M94_ZNHtQ | fh6-hud-street-race-flares-brake-line: flares, red braking line; fh6-race-wet-dusk-city: wet dusk light |
| B10pvJVDnK0; oozbblzjymA | fh6-hud-checkpoint-hard-charger: checkpoint text, named skill; fh6-countdown-digit; fh6-countdown-go: start sequence |

**Press shots**, https://store.steampowered.com/app/2483190/, copyright Microsoft: fh6-press-low-camera-911-blossom (low cinematic camera), fh6-press-panning-shot-neon (panning blur).
**Toronto, Wikimedia Commons**, page = `https://commons.wikimedia.org/wiki/File:<name>`. File names say what they show:
* **Ken Lund, CC BY-SA 2.0**: toronto-gardiner-eastbound-exhibition = Approaching Downtown Toronto, Ontario (29901772521).jpg (solved from tower and First Canadian Place: shot near x = -3100, our opening view); toronto-gardiner-eastbound-spadina-exit = Approaching Downtown Toronto, Ontario (29901771821).jpg (green Spadina exit sign, 70 sign).
* **Dillan Payne, CC BY-SA 4.0**: station-union-platform = Union TTC Subway Station Yonge Platform, May 23 2026.jpg; station-king-platform = King TTC Subway Station, January 6 2026 (01).jpg; station-college-platform = College Station Platform, February 13 2026.jpg; station-bloor-yonge-line1-lettering = Bloor Station Wordmark, August 7 2025.jpg; station-st-andrew-wall = Station name at St Andrew Station, March 25 2026.jpg; station-osgoode-wall = Osgoode Subway Station Wordmark, July 7 2025.jpg; station-osgoode-exposed-1963-vitrolite = Exposed Yellow Vitrolite at Osgoode Station, August 15 2026 (04).jpg; station-spadina-line1-platform = Spadina Subway Station Platform for Line 1, October 4 2025.jpg; station-spadina-line2-platform = Spadina Subway Station Line 2 Platform, March 6 2026.jpg; station-bathurst-platform = Bathurst Station Platform, November 21 2026 (01).jpg; station-castle-frank-platform = Platform at Castle Frank Station, June 20 2026.jpg; station-rosedale-name = Rosedale Station Name, February 13 2026.jpg. **CC BY-SA 2.0**: station-christie-lettering = Christie TTC Station, May 3 2025 (01).jpg.
* **Hutima, CC BY-SA 4.0**: station-queen-platform = Queen platform 01.jpg; station-wellesley-platform = Wellesley Platform 01.jpg; station-bloor-yonge-line1-platform = Bloor Yonge Platform 01.jpg; station-bloor-yonge-line2-platform = Bloor Yonge Platform 02.jpg; station-st-patrick-platform = St Patrick Platform 01.jpg; station-queens-park-platform = Queens Park Platform 02.jpg; station-museum-platform = Museum Platform 01.jpg; station-st-george-platform = St George Platform 01.jpg. **CC BY 4.0**: station-tmu-platform = TMU Station Platform 01.jpg.
* **Secondarywaltz**: public domain: station-king-name-tiles = King TTC main tiles.JPG; station-ossington-wall = Ossington TTC tiles.JPG; station-dupont-mosaic-name = Dupont TTC tiles.JPG. CC BY-SA 3.0: station-broadview-wall = Broadview TTC tile wall.JPG. CC BY-SA 4.0: station-dufferin-pixel-wall = Dufferin TTC tiled platform wall green.JPG.
* **Others**: station-queen-trim-lettering = Queen Station Accent Tile.jpg (Bismarck8262, CC0); station-tmu-former-dundas-wall = Dundas TTC tile wall.jpg (Steve Harris, CC BY 2.0); station-st-patrick-lettering = Toronto subway typeface at St Patrick station.jpg (notnarayan, CC BY-SA 3.0); station-bay-wall = BaySubway NameOnWall Toronto.jpg (author not stated by the API, CC BY-SA 3.0); station-sherbourne-platform = Sherbourne Station Platform 2024.jpg (Canmenwalker, CC BY 4.0).

**TTC Signage and Wayfinding Standards, November 2023** (copyright TTC, pages of the PDF in S31): ttc-standards-typefaces, ttc-standards-arrows, ttc-standards-line-bullets-alerts, ttc-standards-route-markers, ttc-standards-pictograms-black, ttc-standards-sign-modules.
**Our own sheets** (backgrounds and crops from the Commons photos above): our-hud-mock-1512x982, our-hud-mock-on-snow-white, our-station-palette-vs-photos, our-font-test-station-caps, our-font-test-wayfinding-text.

## 20. Sources
A star means that only a search-engine summary of the page was read, not the page itself.
S1 YouTube stills, section 19. S2 https://github.com/Dyotson/ForzaHorizon1-ReImagined/issues/436 and /pull/437 (stock FOV). S3 https://github.com/919e68/fh6-chasecam (readme). S4 https://solox.gg/forza-horizon-5-fov-settings/. S5* https://gamertagzero.com/forza-horizon-5-best-pc-graphics-settings-and-performance-guide/. S6 https://gamer-guides.com/forza-horizon-6/fh6-settings/. S7 https://finalboss.io/forza-horizon-6-best-driving-settings-and-easy. S8 https://tirefyre.com/fh6_skills_and_playlist.html. S9* https://steamcommunity.com/app/2483190/discussions/0/573791755377366111/ (chase near and far), /839503122781143527/ and /839502506844281186/ (Drivatars), app 1551360 (FH5 FOV caps). S10 https://en.wikipedia.org/wiki/Forza_Horizon_6. S11 https://forza.net/news/forza-horizon-6-first-drive. S12 https://gamingtrend.com/reviews/forza-horizon-6-review/. S13* https://gamerant.com/forza-horizon-5-get-skill-points-how-car-mastery-perks/, https://gamertweak.com/forza-horizon-5-skill-points/, https://www.dexerto.com/forza/forza-horizon-5-player-breaks-13-5m-insane-skill-chain-catch-1758143/. S14 https://finalboss.io/forza-horizon-6s-ai-controversy-isnt-about-cheating. S15* https://fh6wiki.com/blog/fh6-drivatar-difficulty. S16* https://solox.gg/fh5-difficulty-settings/. S17* https://astroboost.gg/tools/fh6-credits-calculator. S18* https://www.gfinityesports.com/article/change-time-of-day-night, https://gamertweak.com/change-time-day-fh5/, https://www.infopoint.blog/change-weather-time-forza-horizon-5. S19* https://gamezo.gg/forza-horizon-5-controls/, https://brgeeks.com/forza-horizon-5-controls-pc-xbox/. S20* https://www.scufgaming.com/us/en/gaming/games/forza-horizon-5/forza-horizon-5-controller-settings/, https://gamezo.gg/forza-horizon-5-controller-settings/, https://digistatement.com/forza-horizon-fh-5-best-controller-settings-to-use/; S7 was opened. S21 https://caniplaythat.com/2021/11/04/forza-horizon-5-accessibility-menu-deep-dive/. S22* https://www.trueachievements.com/n46279/forza-horizon-5-ray-tracing-audio. S23 https://mitchcactus.co/blog/forza-horizon-6/fh6-engine-audio/. S24 https://forza.net/news/in-the-garage-audio-discord-ama. S25 https://developer.mozilla.org/en-US/docs/Web/API/GamepadHapticActuator/playEffect, https://developer.chrome.com/blog/new-in-chrome-126 (*). S26* https://github.com/fabianferno/xblox, https://twinstickgaming.neocities.org/gamepad-api-browser-differences. S27 https://w3c.github.io/gamepad/. S28 https://en.wikipedia.org/wiki/Toronto_Subway_(typeface). S29 https://joeclark.org/appearances/atypi/2007/TTC/inscribed/. S30* https://www.quadrat.com/ts.html. S31 https://www.toronto.ca/legdocs/mmis/2025/ttc/bgrd/backgroundfile-258834.pdf. S32 https://transittoronto.ca/subway/5009.shtml, https://www.blogto.com/city/2012/12/what_ttc_subway_stations_were_meant_to_look_like/ (*), https://spacing.ca/toronto/2015/11/25/ttc-subway-style/ (*). Street geometry, limits and lengths: OpenStreetMap contributors, ODbL.

## 21. Not verified
* No published values found for: FH chain timer, stock dead zones, traffic counts, shake spectrum, audio levels, rewind length. Ours are estimates.
* Several guides, forum pages and reviews refused access, others were only seen as search summaries (stars in section 20); the shared web-search budget ran out before a second pass on photo mode, idle camera and radio, so 1.4 (reveal, free look), 4.4, 5.4 and 8 rest partly on general knowledge. Player opinion rests on one review, two Steam threads and press quotes.
* Blur exposure comes from one clear still out of compressed video. Camera values come from players' own settings, which may not be stock.
* Eye points in 10.5, star times in 12.3 and all timings in 16 need the real car, ground and bot. OSM limits, closures and turn restrictions can be out of date; the turn from Harbour St into Bay St was routed with one-way streets only.
* Station colours come from photos in mixed light. Rosedale, College and Museum have the least certain hue.
* Checked against `missions.md`, `api.ts`, `input.ts` and `config.py` as they were on 22 December 2026. Later changes there win.
