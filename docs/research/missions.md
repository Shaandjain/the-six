# Missions, events, radio and ambient text (Toronto, December 2026)

Everything is placed on real streets and was routed on the OSM extract of 2026-12-22 with one-way streets obeyed (0 m wrong-way). Coordinates are lat,lon WGS84: convert with `tools/city/proj.py ll2w`. Distances are road metres along the listed route. `(est.)` = not verified. All people, shops and stations are invented; use no brand logos, no real persons as characters, no real songs. Dialogue is final copy: `trigger` WHO: line. `[...]` inside a line is a delivery note, not spoken.

**Contents:** 1. Numbers the mission module needs · 2. State of the city, December 2026 · 3. People, home and progression · 4. Story missions · 5. Errands · 6. Events · 7. Collectibles and easter eggs · 8. Radio · 9. Street-level text · 10. Loading-screen facts · 11. Streetcar, bus and station signs · 12. Neighbourhoods · 13. How people here talk · 14. Sources, and what is not certain

## 1. Numbers the mission module needs
- Fields follow `MissionDef` in `src/game/api.ts`: `hour`, `weather` (contract names), `metric`, `medals`. `doy` (day of year) should be written to `r.env.doy` for the run: sun height, leaves and snow depend on it.
- **Time medals:** `T = city metres / v_city + expressway metres / v_hwy + stops`. Gold 90 and 200 km/h + 4 s per stop; silver 80 and 175 + 5 s; bronze 70 and 150 + 6 s; fail = bronze × 1.15. All medal times below use this unless stated.
- **Reachable speed** from a standing start, full throttle, simple model fitted to 0–100 in 3.2–3.4 s and 296 km/h (est.): 100 m 136 km/h · 200 m 172 · 300 m 195 · 400 m 212 · 500 m 225 · 600 m 235 · 800 m 251 · 1,000 m 263 · 1,500 m 280 · 2,000 m 289.
- **Comfort missions** use `a = hypot(along, across)`, low-pass 0.15 s. What the limits mean at the wheel:

| Limit | 0–100 km/h takes | Stop from 60 km/h | Fastest right turn, 12 m radius | Used for |
|---|---|---|---|---|
| 0.35 g | 8.1 s | 40 m | 23 km/h | grandmothers, feathers |
| 0.45 g | 6.3 s | 32 m | 26 km/h | open coffee |
| 0.60 g | 4.7 s | 24 m | 30 km/h | soup dumplings |

- **The 992 GT3 RS has no front trunk** (a single large radiator sits there), two seats, no child seats, 345 kg maximum load, 1,900 mm body width (2,027 with mirrors), 1,322 mm height. Cargo therefore rides on the passenger seat, out of the passenger window or on the wing. That is the running joke of the whole game.
- **Local traffic rules used as gameplay** (10 s penalty and a line from Bev, never an instant fail): no driving on the streetcar right-of-way on Spadina, Queens Quay, Fleet St; none on the red centre lanes on Bathurst; right turn only at most signals on King between Bathurst and Jarvis. **Open streetcar doors:** stop at least 2 m behind the rearmost open door on the right-hand side; passing them costs 15 s, and fails M02.
- **Streetcar pace** for scripted cars: cruise 40 km/h, stop every 400 m, 10 s dwell = 8.6 m/s (31 km/h) average. Real 501 schedule in the PM peak works out to 8.8 km/h; do not simulate that.

## 2. State of the city, December 2026 (build these as true)
| Thing | State | Use |
|---|---|---|
| Queen St, Bay → Victoria (43.65189,-79.38173 → 43.65268,-79.37806) | Closed for the Ontario Line since May 2023, reopening late 2027 or early 2028 | Hoarding, no through traffic. Cars go Bay, Richmond or Adelaide, Church |
| 501 / 301 Queen | Diverts Church, Richmond (westbound) or Adelaide (eastbound), York. Humber by day, Long Branch late evening and night. Sewer work may also send it by Broadview and Gerrard (start date unclear) | M02, M15 |
| 504 / 304 King | One branch: Broadview Stn, King, Shaw, Queen, Roncesvalles, Dundas West Stn. 504C buses to Distillery and Sunnyside | Signs, M12 |
| 503, 508 | 503 is a bus (Kingston Rd to Dufferin Gate). 508 suspended | No 508 |
| 505, 506, 509, 510, 511, 512 | Normal. 506 back since 3 Dec, 509 and 510 back on Queens Quay since 19 Dec | |
| Bathurst St, Bathurst Stn → Lake Shore | Centre lanes painted red, streetcars only, no curb parking, one car lane each way (painted from Nov 2025) | M11, M14 |
| One-ways | Adelaide east, Richmond west, Wellington E west, Front E east between Yonge and Church, York north (Front–Richmond), Simcoe south (Queen–Wellington), Harbour St east | Verified in OSM |
| Posted limits (OSM) | 40 km/h on nearly every downtown street, Yonge, Bay, Bloor, Queen, Spadina and Jarvis included; 30 on Church and Augusta; 50 on Avenue Rd and Harbour St; 60 on most of Lake Shore and Bayview; 90 on the Gardiner and DVP | `limit` checks |
| Speed cameras | None: banned 14 Nov 2025 (Toronto had 150). Red-light cameras remain | Gord's lawn chair, section 6 |
| Gardiner, Dufferin → Strachan | Rebuilt, finished 27 Oct 2025, about 18 months early. Jarvis eastbound on-ramp closed | M07 cones |
| Stations | Dundas is now **TMU** (Dec 2025). Dundas West is still Dundas West. Line 6 opened 7 Dec 2025, Line 5 on 8 Feb 2026 (both off the map) | Signs |
| Ontario Line sites | King West, Chinatown, Moss Park, Distillery District, East Harbour, Leslieville, Exhibition; opens early 2030s | Hoarding text |
| Yonge–Dundas Square | Renamed Sankofa Square; many people still say Dundas Square | Signs new, speech old |
| Towers | SkyTower at One Yonge: 106 storeys, 351.8 m, topped out Mar 2026, tallest building in Canada. One Bloor West: 85 storeys, 308.6 m, crane coming down | M01 |
| Hudson's Bay, 176 Yonge | Closed 2025; holiday windows still dressed. Old City Hall: courts left Apr 2025, empty | M16 |
| Red canoe, Canoe Landing | **Gone**: burned 2 Apr 2025. The hill is still there | Do not model the canoe |
| Cube House, 1 Sumach St | Still standing; demolition approved May 2026 | C04 |
| Exhibition Place | World Cup seats gone, BMO Field back to 28,180. Indy moved to Markham in 2026 | T01 |
| Science Centre | Temporary home at Harbourfront Centre; new building going up at Ontario Place | Hoarding |
| Island airport | Turboprops only. Ferry 121 m, about 90 s, every 15 min; tunnel beside it (shut about 6 h on 3 Dec 2026) | M06 |
| Snow | **None measurable this season to 20 Dec 2026**, the latest first snow on record. In contrast 46 cm fell on 25 Jan 2026 | Default December is bare and grey; M14 is the first snow |
| Hockey | 12-20-6 to 21 Dec, last in the division. Last Cup 1967 | M13, radio `{record}` |
| Condos | 5,127 finished and unsold (Q3 2026), sales at a 35-year low | The joke is that nobody is buying |

## 3. People, home and progression
- **BEV PINNOCK**, 68, dispatcher. Thirty-one years in TTC transit control, came from Kingston at sixteen. Calls everyone "driver". Never raises her voice; gets quieter. Heard on the phone in every mission, seen only at the end of M17.
- **GORD WASYLYK**, 71, retired surveyor. Lawn chair, thermos, radar gun, ledger. Took it up when the cameras were banned. Never angry, only disappointed, in ink. Each speed trap is Gord (one body, teleports when unseen).
- **The driver** (player) never speaks. Everyone else fills the silence.
- **Home:** a rented laneway garage on Rush Lane at Portland St, 43.64735,-79.40127, behind Graffiti Alley. Mission souvenirs pile up on the shelf where the back seats are not.
- **Ranks** (XP): Visitor 0 · Tourist 2,000 · Student 5,000 · Renter 10,000 · Has a Guy 18,000 · Knows a Shortcut 28,000 · Local 40,000 · Remembers Honest Ed's 55,000 · Can Merge on the Gardiner 75,000 · From Here 100,000.
- **XP:** mission 3,000 / 2,200 / 1,500 by medal, 1,000 for finishing between bronze and fail; race, trial or showcase 1,200 / 900 / 600; trap, zone, drift zone or jump 100 per star; collectible 150; errand 250.
- **Unlocks:** start M01 M04 M05; after 2 done M02 M06 M12; after 5 M03 M08 M10; after 8 M07 M09 M11 M13; after 11 M14 M15 M16; after 14 M17.
- **Bev on failure** (pick one): "Nobody's hurt. Somebody's late." · "That's all right. I've had worse on the 29 Dufferin." · "Let's call that a rehearsal." · "Again, driver. Slower where it's slow." · "I'll tell them there was traffic. There's always traffic." · "I've closed the window so you can't hear me sigh."
- **Bev on the phone** (new game, once, on the Gardiner at grid (-1695, 1187) or a minute after Drive; what else happens until M01 is in `game-feel.md` 16; before it THE ONES 98.2 plays link 7): "Driver, it's Bev. You said seven. It's twenty past, so in this city you're early." · "Somebody outside Union has a tray for you. Get off at Bay, go under the trains, stop where it gets light."

## 4. Story missions
Titles are drawn like station names: capitals, white on black tile band. Every waypoint below is on a routed road.

### M01 `double-double` · DOUBLE–DOUBLE
*Six hot coffees, one crane crew, 308 metres up. The thermometer is the timer.* · hour 7.7, doy 342, overcast, −4 °C · metric score (°C at hand-off)
- **Cast** ROZ PETRAKIS, foreman of the crew taking the crane off One Bloor West: shouts over wind that is not there.
- **Route** 2,908 m: Bay & Front, outside Union 43.64601,-79.37912 → Bay north past Queen 43.65189,-79.38173 (693 m) and College 43.66081,-79.38585 (1,753) → right on Bloor 43.66972,-79.38947 (2,787) → stop at the hoist gate, Bloor & Balmuto 43.67000,-79.38801.
- **Play** Tray on the passenger seat. `T(t) = −4 + 86·exp(−t/480)` °C from 82. More than 0.45 g for 0.3 s is a slosh: −8 % volume, −1.5 °C, brown stain on the seat. HUD: "Take the tray up Bay to One Bloor West" / "Don't spill" / "Stop at the hoist gate". Medals 63 / 61 / 58.5 °C (clean runs of 1:56 / 2:11 / 2:30). Fail under 55 °C (about 3:01) or under 60 % full.
- **Twist** It was an iced order. **Reward** unlocks Errands; the cardboard tray.
- `start` BEV: Morning, driver. Six large, all double-double, for the crew taking the crane off the top of One Bloor. Straight up Bay. It's a road, not a dare.
- `first slosh` BEV: That's one on the carpet. Nobody saw. I heard.
- `Queen` BEV: Queen's closed on your right. Since 2023. We don't talk about it, we just go round.
- `Dundas` BEV: The gentleman with the lawn chair is Gord. They took the speed cameras away, so he brought his own. He's written you down.
- `College` ROZ: Is that the coffee? I can see you from here. I can see Hamilton from here. Drive like you've got a mother.
- `T < 60` BEV: At sixty degrees it stops being coffee and starts being a gesture.
- `arrive` ROZ: Beautiful. Hoist's nine minutes to the top, so it'll be stone cold. That's all right. They ordered iced.
- `+2 s` BEV: It did say iced. I assumed a typo. It's minus four.
- `end` ROZ: There's always one guy on iced. Today it's six.

### M02 `neville-park` · NEVILLE PARK (EVENTUALLY)
*Twenty-six kids are riding the 501 to see the waterworks. Their forms, their lunches and their teacher are not.* · hour 9.4, doy 295, clear · metric score (seconds of lead)
- **Cast** MS. OBI, educational assistant: whispers as if the children were asleep; they are not. MR. PETRESCU, Grade 4: counts under his breath. OPERATOR: speaks only in stop names.
- **Route** Start Queen & Strachan 43.64533,-79.41319 → hand-off 1 forms, Queen & Spadina 43.64875,-79.39637 (1,407 m) → lunches, Spadina & Dundas 43.65294,-79.39804 (499) → hand-off 2, Adelaide & Church 43.65118,-79.37492 (2,393) → collect the teacher at the Queen & Bay barricade 43.65189,-79.38173 (726) → hand-off 3, Queen & River 43.65738,-79.35652 (2,574).
- **Play** The streetcar is the timer. Spawn a 501 at Queen & Bathurst, held 20 s, then on its real diversion (Queen, York, Adelaide, Church, Queen) at 8.6 m/s: it opens its doors at the three hand-offs at 94 s, 322 s and 537 s. Be parked in the 8 m ring first. HUD: "Forms: beat the 501 to Spadina" / "Pick up 26 lunches" / "Lunches: beat it to Church" / "Collect Mr. Petrescu at Bay" / "Teacher: beat it to River". Medals total lead 150 / 110 / 0 s. Fail: miss two hand-offs, or pass an open door.
- **Twist** The head count comes to 27. **Reward** a permission form made out to you; showcase S1.
- `start` MS. OBI: Hi. We're on the 501. Everyone's fine. We don't have the permission forms, the lunches, or Mr. Petrescu.
- `+5 s` BEV: Which of those is urgent?
- `+7 s` MS. OBI: Legally, the forms.
- `near streetcar` BEV: Doors open, you stop. Two metres back. I did thirty-one years in transit control. I'll know.
- `lunches` BEV: Twenty-six lunches. Twenty-five are nut-free and one just says "no beige."
- `streetcar turns at York` MS. OBI: The children want to know why we're turning. BEV: It's the Ontario Line. Tell them they can ride it in high school.
- `Bay` MR. PETRESCU: I stepped off to count them from outside. It's more accurate. Then it left.
- `River` MR. PETRESCU: Twenty-five. Twenty-six. Twenty-seven.
- `+3 s` PASSENGER: I'm thirty-four. I live at Coxwell. I didn't want to make a fuss.
- `end` BEV: He was given a juice box. He's keeping it.

### M03 `bloor-shuttle` · BLOOR–SHUTTLE
*Line 1 is down. Eleven hundred people are waiting for a bus. You have one seat.* · hour 17.6, doy 320, rain, heavy traffic · metric time
- **Cast** HARJ, late for a GO train. FARAH, rehearsing for a job interview. MR. ABERNATHY, 79, downtown for the first time since 1998 and delighted by all of it. TALIA, late for a first date. BEV also does the station announcements.
- **Route** 8,693 m, Yonge four times: Harj, Yonge & Bloor 43.67024,-79.38676 → Union 43.64601,-79.37912 (2,928 m); Farah, Union → College 43.66137,-79.38309 (1,894); Mr. Abernathy, College → King 43.64917,-79.37790 (1,421); Talia, King → Bloor (2,450).
- **Play** One rule per passenger. Harj: just be fast. Farah: every horn or near-miss makes her start over (max 3). Mr. Abernathy: +5 s for each time you drop under 40 km/h past Sankofa Square 43.65616,-79.38019, the theatres 43.65301,-79.37930 and the old Bay windows 43.65185,-79.38026. Talia: deadline only. HUD: "Harj to Union" / "Farah to College. No horn." / "Mr. Abernathy to King. Slowly past the good bits." / "Talia to Bloor", with a platform counter: 1,100, then 1,099. Medals 6:00 / 6:46 / 7:45, fail 8:55.
- **Twist** The subway has been running since your second trip. **Reward** a paper transfer; horn "Door chime" (our own three notes).
- `start` BEV: Attention customers. There is no subway service between Bloor and Union due to, and I'm reading this, "an earlier incident." Shuttle buses are running. One's running now.
- `Harj in` HARJ: You're the shuttle? BEV: He's a shuttle.
- `Harj out` HARJ: What do I owe you? BEV: Tap your card on the dash. It won't do anything. People like to tap.
- `counter 1,099` BEV: One down. At this rate the platform's clear by supper tomorrow.
- `Farah` FARAH: "My greatest weakness is that I take the subway."
- `horn` FARAH: Okay. From the top. "Hi, I'm Farah."
- `Abernathy` MR. ABERNATHY: Marvellous. Is that a bank? That was a bank. Now it's a condo with a bank in it.
- `Talia` TALIA: He says he's late too. He's on the shuttle bus. BEV: Then you've got all night, love.
- `end` BEV: Attention customers. Regular service on Line 1 resumed some time ago. We apologize for not mentioning it.

### M04 `five-hole` · FIVE–HOLE
*Half past ten at night, the goalie is at the wrong rink, and beer league waits for no one.* · hour 22.5, doy 15, wet · metric time
- **Cast** CHIDI OKAFOR, rent-a-goalie: serene, everything is angles. MURPH, team captain: a man whose voice is a group chat.
- **Route** 5,563 m: Moss Park Arena, Sherbourne & Shuter 43.65618,-79.37011 → Shuter → Jarvis → Dundas → Yonge → Bloor → Bathurst → Olive → Rossmore Rd, Bill Bolton Arena 43.67140,-79.41495.
- **Play** Two sticks and a blocker stick 0.5 m out of the passenger window: widen the car's right side by that much. Three hits and he plays with a broom. HUD clock is the arena clock: 10:30:00, puck drops 10:35:29. HUD: "Get Chidi to Bill Bolton" / "Mind the sticks". Medals 3:43 / 4:10 / 4:46. Fail: the puck drops.
- **Twist** The other team's goalie did not come either, and the car is wider than a net. **Reward** a puck; horn "Arena".
- `start` CHIDI: Right night, wrong arena. It happens. There's one sheet of ice free downtown at this hour and four teams who think it's theirs.
- `+8 s` BEV: Moss Park to Bill Bolton, five and a half kilometres. How are the sticks travelling? CHIDI: By window.
- `near-miss, right side` CHIDI: That mirror was a quality chance against.
- `Yonge & College` CHIDI: The Gardens was just there. Now you can buy salad at centre ice.
- `half way` MURPH: We've got Dave in net for warm-up. Dave's a dentist. He keeps thanking them.
- `90 s left` MURPH: If the ref asks, Chidi's been on the roster since September.
- `arrive` CHIDI: Small problem. Their goalie's not coming either.
- `+3 s` MURPH: How wide's the car? BEV: One point nine metres. CHIDI: Net's one point eight three.
- `end` MURPH: Can he park on ice?

### M05 `one-plus-den` · ONE PLUS DEN
*Four viewings before six. The asking price is the timer, and it only goes one way.* · hour 16.2, doy 344 (a Thursday), cloudy · metric score (asking price)
- **Cast** PRI SANDHU-LECLAIR, realtor: has never met a small room, only efficient ones. DESMOND, first-time buyer: carries a yoga mat; if it unrolls, it is a bedroom.
- **Route** 5,423 m: Fort York Blvd & Dan Leckie Way 43.63941,-79.39800 → Portland & Richmond 43.64697,-79.40108 (1,330 m) → East Liberty & Lynn Williams 43.63867,-79.41719 (2,137) → back to Fort York & Dan Leckie (1,956).
- **Play** 480 sq ft, asking $519,900, falling $250 a second while you drive. At each stop three curb bays, each with a sign stack; one is legal at 4:12–4:20 pm on a Thursday in December. Wrong bay: an officer appears in 12 s, −$5,000. Medals ≥ $461,000 / $453,000 / $444,000. Fail under $428,000: "Desmond has decided to wait for 2028." HUD: "Read the signs. One of these is legal."
  - Stop 1: "No parking 4–6 pm Mon–Fri" ✗ · "1 hr 8 am–6 pm Mon–Sat" ✓ · "Permit only 12:01–7 am" over "No standing 7–9 am, 4–6 pm Mon–Fri" ✗
  - Stop 2: "No stopping" ✗ · "Commercial loading 7 am–4 pm" ✓ · "Taxi stand" ✗
  - Stop 3: "2 hr" with the arrow pointing away from the bay ✗ · "No parking 1st to 15th, Apr 1–Nov 30" ✓ · "Reserved car share" ✗
- **Twist** Viewing four is viewing one, relisted. **Reward** a box marked DEN.
- `start` PRI: Okay! First one's a one plus one plus den. The second "one" is aspirational.
- `stop 1` DESMOND: The mat doesn't unroll. PRI: Have you tried it diagonally?
- `driving` PRI: They've adjusted the price. DESMOND: Up? PRI: [laughs for some time]
- `wrong bay` BEV: That sign says yes, the one under it says no, and the arrow's for somebody else. Two metres back.
- `stop 2` PRI: This is the chef's kitchen. DESMOND: This is the hallway. PRI: The chef is passing through.
- `stop 3` PRI: Lake view. DESMOND: Where? PRI: You lean. With a friend.
- `stop 4` DESMOND: We've been here. That's my mat. PRI: It's been relisted. It's a one plus two now.
- `+4 s` DESMOND: How big is the parking spot? PRI: Fourteen and a half square metres. Sold separately.
- `end` DESMOND: I'll take that.

### M06 `eireann-quay` · EIREANN QUAY
*An airport 1.2 km from the CN Tower. It's the last 121 metres that get you.* · hour 6.4, doy 337, overcast · metric time
- **Cast** GILLES ARSENAULT, flying home to Moncton: polite to the point of sabotage.
- **Route** Harbord & Spadina 43.66307,-79.40210 → west side of Spadina Crescent → Spadina → Lake Shore → Dan Leckie → Queens Quay → ferry slip 43.63418,-79.39700 (3,706 m). Then Dan Leckie → Lake Shore → Harbour St → York → Union, York & Front 43.64529,-79.38253 (2,328 m).
- **Play** The tunnel is shut, so it is the ferry: gate drops 3:21 after the start. Then the train to the other airport, doors close 2:10 after you turn round. HUD: "Catch the ferry: 121 m, leaves every 15 min" / "Read the boarding pass" / "Union. The train. Go." Medals (driving time) 4:01 / 4:32 / 5:11. Fail: miss either.
- **Twist** The ticket says YYZ, not YTZ. **Reward** a bag of dulse; showcase S3.
- `start` BEV: Gentleman for the island airport. Tunnel's shut, electrical. He'll need the ferry. It's the full voyage, a hundred and twenty-one metres.
- `+6 s` GILLES: Sorry about this. BEV: About what? GILLES: In general.
- `Spadina Crescent` GILLES: Is it Spa-dee-na or Spa-dye-na? BEV: Dye. Unless it's the museum, then it's dee. Nobody knows why and we're all very firm about it.
- `Queens Quay` BEV: Mind the bikes, the runners and the streetcar. It's all the one paving. It won an award.
- `slip` BEV: Read me the three letters on the pass. GILLES: Y, Y, Z.
- `+3 s` BEV: [a breath with thirty-one years in it] That's the other one.
- `+5 s` GILLES: There's another one? BEV: There's always been another one.
- `Harbour St` BEV: Train to Pearson's every fifteen minutes. Twenty-eight minutes, and nobody on it will talk to him. He'll hate that.
- `end` GILLES: Sorry. Thank you. Sorry. BEV: He's left seaweed on the seat. It's a compliment.

### M07 `vaughan-metropolitan-cottage` · VAUGHAN METROPOLITAN COTTAGE
*Friday, long weekend, 3:20 pm. Everyone left early to beat the traffic. That's the traffic.* · hour 15.3, doy 135, clear · metric time
- **Cast** WES, passenger, cooler on his lap: a believer in "leaving at three". DANI, his wife, by phone, already past Barrie with the dog.
- **Route** 11,826 m: Liberty & Dufferin 43.63707,-79.42664 → Dufferin → British Columbia Rd → eastbound ramp 43.63151,-79.42931 → Gardiner → DVP north → gantry at 43.68263,-79.36215. City 950 m, expressway 10,876 m.
- **Play** Three movements. (1) Dufferin to Spadina: a slalom through 40 orange cones nobody collected when the works finished early, −1 s each. (2) Spadina to Jarvis: density × 1.6, brake lights, gaps. (3) DVP: it opens. Hold 200. HUD: "Leave" / "Leave properly" / "This is the Parkway moving". Medals 3:54 / 4:27 / 5:10, fail 5:57.
- **Twist** The key is on the hook by the door, back at the start. **Reward** the key; race R05.
- `start` WES: We leave at three, we beat the traffic. BEV: It's twenty past. WES: So's the traffic.
- `ramp` WES: Hundred and sixty kilometres. With luck, four hours.
- `cones` BEV: They finished this stretch eighteen months early. Nobody told the cones.
- `CN Tower` WES: Look at that view. BEV: You live in that view.
- `Jarvis` DANI: Did you bring the corn? WES: I brought the corn. DANI: Did you bring the propane? WES: [smaller] I brought the corn.
- `DVP, over 150 km/h` BEV: That's the Parkway, driver, moving. Remember this. You'll want to tell someone.
- `arrive` DANI: Wes. Did you take the key off the hook?
- `+4 s` DANI: The hook by the door. In Liberty Village.
- `end` WES: The dock doesn't lock.

### M08 `green-bin` · GREEN BIN
*A raccoon is asleep in your radiator duct. By law it has to go home, and home is within a kilometre.* · hour 2.2, doy 308, clear, 3 °C · metric score (calm)
- **Cast** YUSUF at 311: reads regulations like a bedtime story. THE PASSENGER: a raccoon. Says nothing. Judges.
- **Route** 3,189 m: Queens Quay & Lower Simcoe 43.63959,-79.38276 → Lake Shore → Rees → Bremner → Spadina → Richmond → Bathurst → Queen → Trinity Bellwoods gate, Queen & Gore Vale 43.64569,-79.41147.
- **Play** It lies on the warm side of the radiator, under the hood vents. Hold 40–60 km/h. Above 60 the draught wakes it (calm −8/s); below 40 the duct overheats (−4/s); in the band +3/s, from 70 at the start. Horn −15, near-miss −10, a collision over 2.5 m/s −15. The car stops 16 m before the gate, where there is a sidewalk for the carts. Half the usual traffic, lights with you (here and in M09 to M11): in a queue he wakes up. Minimap shows a 1 km circle round your garage 43.64735,-79.40127, where the dashcam says it got in; the gate is 841 m away. HUD: "40 to 60. It's sleeping." / "Release it inside the circle". Medals 80 / 60 / 35 of 100. Fail at 0 (it leaves through the vent at a light and takes a wiper) or at 6:30.
- **Twist** It opens a raccoon-resistant bin in front of you. **Reward** one night in six, a raccoon on your wing at the garage.
- `start` BEV: Your heat gauge is up and your front end is snoring. Don't open the hood. There's nothing under it but him.
- `+8 s` YUSUF: 311, this is Yusuf. Is the raccoon sick, injured, or in charge? BEV: In charge.
- `+14 s` YUSUF: You have twenty-four hours to release it within one kilometre of where you found it. BEV: We didn't find him. He commuted.
- `dashcam` BEV: Camera says he got in at your garage. So, a kilometre from Portland Street. Trinity Bellwoods will do. It has squirrels to look down on.
- `over 60` BEV: Slower. He's got one hand out the vent.
- `under 40` BEV: Faster. If he settles he's a tenant, and there are rules.
- `Queen W` YUSUF: Does he have any belongings? BEV: Half a bagel.
- `arrive` YUSUF: Has he left the vehicle? BEV: He's across the road at a green bin. YUSUF: Those lock. We spent thirty-one million on those.
- `end` BEV: It's open.

### M09 `st-patrick` · ST PATRICK
*Three in the morning. A nurse on break, her mother's dumplings, her father's chili oil, and eleven years of silence between the two.* · hour 2.9, doy 325, wet · metric score (dumplings, then time)
- **Cast** KIT CHAU, RN, nights: quiet because of the hour, funny because of the hour. MRS. LAM, her mother, East Chinatown: love as instructions. MR. CHAU, her father, Spadina: love as a condiment.
- **Route** 5,636 m: Broadview & Gerrard 43.66548,-79.35263 → Gerrard → Parliament → Dundas → Spadina & Dundas 43.65294,-79.39804 (4,241 m) → Dundas → University → Gerrard W → staff door, Gerrard & Elizabeth 43.65819,-79.38637 (1,394).
- **Play** Eighteen soup dumplings. Each time you pass 0.6 g for 0.2 s, one bursts. Wet rails on Gerrard and Dundas: 25 % less grip while a tire is on the steel. No horn on University. Her break ends 7:00 after the start. HUD: "18 of 18" / "Collect the chili oil" / "Staff door on Gerrard". Medals 18 in 5:10 / 15 in 5:50 / 10 in 6:40 (20 s more than first planned: in real traffic a streetcar opens its doors in front of you once or twice). Fail: fewer than 6 left, or 7:00.
- **Twist** Each bag holds a second box, for the other one. **Reward** a jar of chili oil; the errand "For him".
- `start` MRS. LAM: Eighteen. I counted. You will arrive with eighteen. Don't brake like a man.
- `+10 s` BEV: The soup's on the inside, driver. That's the whole trick of it. Corner like somebody's asleep.
- `burst` BEV: Seventeen. She'll know. They always count.
- `Spadina` MR. CHAU: Tell her the lid is tight. Her mother's lids are never tight.
- `+6 s` MR. CHAU: Is it the pork and crab? It's good, hers. Don't say I said.
- `University` BEV: No horn along here. It's all hospitals. Everybody on this street is having a night.
- `arrive` KIT: Oh, thank God. There's another box in here. "For him. He forgets to eat."
- `+4 s` KIT: And his has two jars. "For her. Not too spicy."
- `end` KIT: Eleven years they've been sending these through me. I thought I just looked hungry.

### M10 `chesterfield` · CHESTERFIELD
*It's the 31st. The whole city is moving house at once and your wing is the last truck in town.* · hour 15.875, doy 243, clear, 31 °C · metric time
- **Cast** ANAÏS, who measured nothing. THEO, who measured the wrong thing. THE CONCIERGE, a man with a clipboard and a freight elevator.
- **Route** 4,548 m: Augusta & Nassau 43.65523,-79.40231 → Nassau → Spadina → Dundas, past the couch elephant at McCaul 43.65408,-79.39151 (1,150 m) → University → Adelaide → Sherbourne → Front & Cherry 43.65264,-79.35810.
- **Play** A 45 kg loveseat (est.) is strapped to the wing; DRS locked. Strap 100 %: −6 %/s above 50 km/h, −12 % per bump, track crossing over 30 km/h or 0.5 g event. Stop and hold Interact 3 s to cinch it back up (+35 %). The freight elevator is booked until 4:00:00; the clock starts at 3:51:30. HUD: "Under 50. It's a couch." / "Stop to tighten the straps". Medals 7:00 / 7:45 / 8:30 (first planned 6:05 / 6:45 / 7:30, which only works in an empty city: under 50 nobody makes up for the 505 with its doors open). The car stops 26 m before the route's end, short of the corner at Cherry. Fail: strap at 0, or 4:00.
- **Twist** It fits the car, not the elevator. **Reward** a cushion; collectible set "Is this art".
- `start` ANAÏS: It's a loveseat. THEO: It's a chesterfield. My nana had one. ANAÏS: Your nana had a house.
- `+8 s` BEV: This car makes eight hundred and sixty kilos of downforce, driver. At two eighty-five. You'll be doing forty-five. It's all on the rope.
- `over 50` THEO: It's trying to fly. ANAÏS: Let it have this.
- `McCaul` BEV: On your right, in bronze, an elephant made out of couches. Don't let yours see it.
- `tighten` THEO: I know a knot. ANAÏS: He knows a video of a knot.
- `3:57` CONCIERGE: Elevator's yours till four. At four it's the Hendersons. There are eleven Hendersons.
- `arrive` THEO: It doesn't fit. ANAÏS: You measured. THEO: I measured the couch.
- `+4 s` CONCIERGE: Well, you can't leave it in the lobby.
- `end, as a notice` TO ALL RESIDENTS: Please welcome our new co-working lounge. Maintenance fees will rise 4 % to reflect the amenity.

### M11 `mas-camp` · MAS CAMP
*Carnival Saturday. The last headpiece is 2.6 metres across. Your car isn't.* · hour 8.3, doy 213, clear, 27 °C · metric score (% of feathers)
- **Cast** MARVA JOSEPH, bandleader, forty years of mas: gives orders like compliments. KEZIA, her granddaughter, section queen for the first time: by text only.
- **Route** 3,273 m: Bathurst & College 43.65647,-79.40770 → Bathurst south → Fort York Blvd → Fleet → Strachan → past the Princes' Gates 43.63479,-79.40950 → Princes' Blvd & Newfoundland Rd 43.63411,-79.41191.
- **Play** Scarlet feathers stand out of both windows: collision width 2.6 m for mirrors, poles and branches (contact −10 %). Over 45 km/h they strip at 2 %/s and drift behind you. Bathurst has one car lane each way beside the red streetcar lanes: use it (−10 s for the red one). A 511 runs ahead of you with something scarlet in its window. HUD: "Under 45. Mind the width." Medals 95 % in 5:40 / 85 / 70. Fail under 50 % or 7:30.
- **Twist** Kezia is already there. **Reward** one feather; the Carnival hour on BASEMENT 91.4; fireworks over the lake that night.
- `start` MARVA: Six weeks, three people, no sleep. You drive a racing car? Good. Drive it like a hearse.
- `+7 s` BEV: Morning, Marva. MARVA: Beverley. You playing mas this year? BEV: I'm playing dispatcher. MARVA: Every year you say that.
- `Queen` MARVA: Nineteen sixty-seven, we gave it to the city as a birthday present. One time only. Nobody told us it was one time only.
- `red lanes` BEV: The red lane is for the 511. You are not the 511.
- `over 45` MARVA: That is feathers. On Bathurst Street. Some pigeon going to wake up tomorrow thinking he's somebody.
- `Fort York` MARVA: Kezia says she reach. Who drove her?
- `text` KEZIA: took the 511. MARVA: In the costume? KEZIA: whole costume. nobody looked up. one man moved his bag
- `end` MARVA: You could be on fire on that streetcar and somebody would ask if this is your stop.

### M12 `wall-street` · WALL STREET (BAY)
*Bay Street is playing New York today. Keep the CN Tower and the streetcars out of the shot.* · hour 6.7, doy 102 (a Sunday), cloudy · metric score (usable seconds)
- **Cast** BAZ FENWICK, director: from Mississauga, has not told anyone. RHIANNON OAKE, stunt coordinator: says terrifying things in a bedtime voice.
- **Route** Loop of 1,675 m, three takes: Bay & Queen 43.65189,-79.38173 → Bay → Front 43.64601,-79.37912 → York 43.64529,-79.38253 → York & Queen 43.65121,-79.38491. A camera van drives it ahead of you.
- **Play** Hold 70–90 km/h, 4 to 20 m behind the van. The film camera looks back past you. Footage counts only while the tower pod (43.64260,-79.38710, about 350 m up; cast a ray to it from the film camera) is out of frame or hidden, and no red streetcar is in frame at King. Timing and distance are your friends: a lens that looks back only gets the tower while the van drives east on Front, more of it the further back you are (from a gap of 16 m at the start of the block, 5 m at its end). So take 1 runs Bay, Front, York; take 2 the other way round, Front to Queen, with a garbage truck; take 3 Bay and Front with wind machines. The camera rolls on the straights only. A 504 crosses King every 26, 26 and 22 s; no other traffic. 30 s per take, 90 s in all. HUD: film counter, "TOWER IN SHOT", "STREETCAR IN SHOT", the director's monitor. Medals 75 / 60 / 45 s. A van that is hit, or left alone for 5 s, ends the take. Fail: under 20 usable seconds after three takes.
- **Twist** The studio moves the story to Toronto, so none of it can be used. **Reward** clapperboard; photo filter "Not Toronto".
- `start` BAZ: This is New York. I need you to feel that. BEV: It's Bay and Queen. BAZ: Ma'am, please.
- `+7 s` RHIANNON: Morning, petal. Eighty kilometres an hour, four metres off my camera, and if you're frightened, just pop a hand up.
- `tower in frame` BAZ: Tower! I can see the tower! Can we turn it off? BEV: Not since 1976.
- `streetcar in frame` BAZ: What is that? BEV: That's the 504. BAZ: What would that be in New York? BEV: Gone.
- `take 2` BAZ: Where's my garbage? We dressed this street with garbage. RHIANNON: Someone's tidied it, love.
- `take 3` BAZ: Note from the studio. It's Chicago now. Same thing, but windier.
- `wrap` BAZ: Final note. They've set it in Toronto. RHIANNON: Well, that's handy. BAZ: We can't use any of it.
- `end` BAZ: It doesn't look like Toronto.

### M13 `next-year` · NEXT YEAR
*Every fifth of May, Lorne Pickersgill rehearses the Stanley Cup parade. He needs a car and about six minutes.* · hour 6.2, doy 125, clear · metric score (people who wave back)
- **Cast** LORNE PICKERSGILL, 68, church usher: carries a clipboard and a spare clipboard.
- **Route** 2,565 m, the route of the 1967 parade: Church & Carlton, the old Gardens 43.66188,-79.37935 → Church south → Wellington 43.64863,-79.37386 → Bay 43.64733,-79.37970 → City Hall, Bay & Queen 43.65189,-79.38173.
- **Play** Hold 20–30 km/h (about 6:10). Interact waves: Lorne waves, and anyone within 8 m may wave back. Each wave back seeds two more people further on, so the street goes from four people to about sixty. Out of 15–35 km/h for 5 s: "the parade is breaking up", three and it fails. Stop for reds. HUD: "20 to 30. Wave." Medals 40 / 25 / 12.
- **Twist** The permit is real and renewed every year. **Reward** a pennant reading "1967, 20__".
- `start` LORNE: I was nine. My father put me on his shoulders at Church and Wellington. I saw the Cup for four seconds. I've been thinking about it since.
- `+10 s` LORNE: Twenty-five kilometres an hour. Any faster and it's just a team leaving.
- `first wave` LORNE: They don't know what it's for. That's fine. Neither did we, after a while.
- `Queen` BEV: Lorne, love, is the team in the car? LORNE: There's room for a goalie.
- `Wellington` LORNE: Here. Just here. This is where he held me up.
- `Bay` LORNE: In a real year there'd be a band. I've got a band on hold. Since 1993.
- `City Hall` BEV: And the city lets you do this? LORNE: I've a permit. "Parade, championship, date to be confirmed."
- `end` LORNE: The fellow at the counter doesn't look up any more. He just stamps it and says, "Next year."

### M14 `flurries` · FLURRIES
*It finally snowed. Two centimetres. Three plows are stuck on three hills and you have the only driver who isn't frightened.* · hour 16.9, doy 358, snow, −1 °C · metric time
- **Cast** SHAUNA KIRKWOOD, plow operator from Gander, Newfoundland: unimpressed by the weather and, more gently, by you.
- **Route** 4,258 m: Bathurst & Dupont 43.67315,-79.41436 → plow 1, foot of the hill at Bathurst & Davenport 43.67670,-79.41576 (411 m) → Davenport → Poplar Plains (11 % climb) → plow 2, Avenue Rd & Edmund 43.68252,-79.39976 (1,694) → down Avenue Rd (−13 %) → Davenport → Church → plow 3, Park Rd & Rosedale Valley Rd 43.67352,-79.38401 (2,153).
- **Play** Friction 0.25 on snow, 0.7 on any lane a plow has cleared, track-day tires (est.). Rear-drive on an 11 % climb at 0.25 needs momentum: stop and you slide back. At each plow Shauna gets out, clears that hill (timer paused, 10 s) and gets back in. Abandoned cars at angles. HUD: "Don't stop on the hill" / "Wait for the plow". Medals 5:07 / 6:05 / 7:18, fail 8:24.
- **Twist** It turns to rain before you finish. **Reward** snow brush; winter tires; free-roam snow.
- `start` BEV: It's started, driver. Every car in the city's forgotten how. Shauna's from Gander. She's very calm. It's unsettling.
- `+6 s` SHAUNA: How much is down? BEV: Two centimetres. SHAUNA: Two what, now?
- `hill` SHAUNA: Don't stop on the hill, my love. You stop, we live here.
- `abandoned car` SHAUNA: Is that a fella putting his floor mats under the tires? Bless him. He'll want those back.
- `plow 1` SHAUNA: Give me a minute. [air brakes] There. That's a road.
- `Davenport` BEV: Stores are out of bread. And milk. SHAUNA: What are they all making?
- `plow 3` SHAUNA: That's the last of it. Is it stopping? BEV: It's raining. It's four degrees.
- `end` SHAUNA: At home we'd not have shut the window.

### M15 `last-car` · LAST CAR
*Ten past three in the morning. Jun left his double bass on the 301. It's the only passenger.* · hour 3.2, doy 313, rain · metric time
- **Cast** JUN VILLANUEVA, jazz bassist: soaked, philosophical. TWO NIGHT OPERATORS: both speak like librarians.
- **Route** Queen & Spadina 43.64875,-79.39637 → Queen west past Ossington 43.64417,-79.41885 → Queen & Dufferin 43.64223,-79.42862 (2,696 m).
- **Play** The 301 has 1,290 m on you and averages 31 km/h: it reaches Dufferin 163 s after the start. Be stopped at a stop ahead of it when its doors open. Then the second part, which is not driving: a second 301 is 90 s behind the first. Stay put and it comes to you; drive off to look for it and you lose 60 s. HUD: "Get ahead of the 301" / "Wait." Medals (time to catch it) 1:50 / 2:08 / 2:43. Fail: it leaves Dufferin.
- **Twist** Night cars travel in pairs, and the bass will not fit in the car. **Reward** a cake of rosin; Jun's trio (an original track) joins THE THIRTY-FIVE.
- `start` JUN: I put it down to tap my card. Then I got off. I don't know why I got off. BEV: It's three in the morning, sweetheart. The machine said "thank you."
- `+12 s` BEV: Overnight it's every twenty minutes. Lose this one and your friend's in Long Branch.
- `+22 s` JUN: He's insured. BEV: For how much? JUN: For a much worse bass.
- `open doors` BEV: Behind the doors, driver. The doors don't know what time it is.
- `catch` OPERATOR: No bass on this car. One gentleman asleep and half a pizza.
- `+3 s` BEV: Stay where you are. Don't chase it. Thirty-one years I did this. Nothing for forty minutes, then two.
- `second car` OPERATOR TWO: Evening. Your friend had the window seat. No trouble at all.
- `end` JUN: It won't fit in the car, will it. BEV: No, love. JUN: That's okay. I'll ride with him.

### M16 `formerly` · FORMERLY
*Dores Medeiros gives directions by what used to be there. The GPS gives up first.* · hour 14.0, doy 291 (a Sunday), clear · metric score (comfort)
- **Cast** DORES MEDEIROS, 81, from São Miguel by way of College Street: sure of everything, right about most of it.
- **Route** 6,555 m: College & Bathurst 43.65647,-79.40770 → Bathurst north → right at Bloor 43.66513,-79.41121 → right at Yonge 43.67024,-79.38676 → left at Carlton 43.66137,-79.38309 → right at Church 43.66188,-79.37935 → right at Gerrard 43.65987,-79.37852 → left at Yonge → right at Front → Union 43.64601,-79.37912.
- **Play** No route line, no arrow. Objectives name places that are gone; within 60 m of the right corner a faint outline of the old sign fades in. Wrong turn: −10 and a reroute. Each event over 0.35 g: −5. Medals 90 / 75 / 60 of 100. Fail under 40.
  - "Right at Honest Ed's" = Bathurst & Bloor (closed 31 Dec 2016, now Mirvish Village) · "Right at Stollerys" = Yonge & Bloor (demolished Jan 2015, now the 85-storey tower) · "Left for the hockey" = Carlton (last NHL game 13 Feb 1999, now a grocery store) · "Right, and right, and back to Sam's" = Church, Gerrard, Yonge (record store closed 30 June 2007) · "Past Simpson's" = Yonge & Queen (later the Bay, closed 2025) · "The station"
- **Twist** Union Station is the one thing on the list still there. **Reward** a light bulb from a sign that had 23,000.
- `start` DORES: You don't need the telephone. Go up to Honest Ed's and turn right. BEV: Honest Ed's closed ten years ago, Dores. DORES: I know. I was there. I bought a ham.
- `Bloor` DORES: Twenty-three thousand light bulbs. You could see it from the airplane. Now it's very tasteful. You can't see it from the bus.
- `Yonge & Bloor` DORES: Here I bought my husband a suit. He wore it three times. Two were weddings.
- `wrong turn` DORES: No, no. The other right.
- `Carlton` DORES: My brother sold peanuts in there. [looks] They still sell peanuts in there.
- `Gould` DORES: Two big records, going around. I learned English from this store. Mostly the word "baby."
- `Queen` DORES: The windows, at Christmas. We couldn't buy anything. We'd just come and look. It was the same price.
- `Union` DORES: And here I got off the train. Nineteen sixty-one. One suitcase and a chicken. BEV: And that's still there. DORES: Yes. This one they forgot.
- `end` DORES: Don't say it so loud.

### M17 `arrivals` · ARRIVALS
*Five people, nine suitcases, a two-seat car, and a key that only fits one door in the city.* · hour 17.6 rising to 19.5, doy 255, clear · metric score (three rides, 100 each)
- **Cast** The Adeyemi family, from Ibadan. SIMI, 17: has seen Toronto on her phone and is checking it for errors. MAMA RONKE, 74, her grandmother: has never been impressed and is not starting now. KAYODE, 14: wants it to go fast. Tunde and Folake, the parents, follow in a van with the bags.
- **Route** Three rides from Union, York & Front 43.64529,-79.38253, to St. James Town, Wellesley & Bleecker 43.66728,-79.37376; the drives back are cut. Simi 3,366 m by Front, Jarvis, Carlton, Sherbourne. Mama Ronke 4,706 m by York, Queens Quay, Yonge, Wellesley, because she wants to see the water. Kayode 3,635 m by Front, Bay, College, Carlton, Sherbourne.
- **Play** Simi: pass four things from her list at under 40 km/h (tower in view from York, Flatiron 43.64843,-79.37419, conservatory 43.66173,-79.37487, a streetcar). Mama Ronke: 0.35 g, stop 5 s at the lake, York & Queens Quay 43.64008,-79.38015. Kayode: once over 120 km/h on Bay, then no contact. HUD: "Show Simi it's real" / "Take Mama Ronke to the water. Gently." / "Kayode. Once. Properly." No fail except a wreck. Light goes from gold to dusk across the three rides. Medals 270 / 220 / 160.
- **Twist** Bev is waiting in the lobby, in person. **Reward** a spare key, rank bonus, closing shot from the balcony over the lit skyline.
- `start` BEV: The Adeyemi family, off the airport train. Five of them, nine bags. The bags have a van. The people have you. Be nice. It's their first hour.
- `Simi, Front St` SIMI: Is that it? The tower? It's exactly the size of the picture.
- `Simi, near-miss` SIMI: Why did he say sorry? You nearly hit him. BEV: It's not an apology, love. It's more of a horn.
- `Mama Ronke, stop-and-go` MAMA RONKE: Where is the traffic? BEV: This is the traffic. MAMA RONKE: This is parking.
- `Mama Ronke, lake` MAMA RONKE: So this is the sea. BEV: It's a lake. MAMA RONKE: Where is the other side? BEV: America. MAMA RONKE: It can stay there.
- `Kayode` KAYODE: Can it go fast? BEV: Define fast. KAYODE: Faster than my father. `at 120` KAYODE: Okay. [long pause] Okay.
- `lobby` BEV: [in person, umbrella, a pot of soup] You'll be the driver, then. You're shorter than you drive.
- `+5 s` BEV: Nineteen seventy-four, I came up in this elevator. This same one. It's the left one that works.
- `+9 s` MAMA RONKE: [lifts the lid] Not enough pepper. BEV: She'll be fine here.
- `end, balcony` SIMI: So what do we do now? BEV: Now you complain about it. That's how you know you live here.

## 5. Errands (repeatable, 1 to 5 minutes, spawn after M01)
| Name | Where | Job | Target |
|---|---|---|---|
| THE DOORS CLOSED | Any streetcar stop on 501, 504, 505, 506, 510, 511 | Somebody missed it by one door. Beat that car to its next two stops, 400–800 m | Arrive ≥ 10 s ahead |
| FOR HIM | East Chinatown 43.66548,-79.35263 → Spadina & Dundas 43.65294,-79.39804 | The second box from M09 | 0.6 g, 4:00 |
| PATIO SEASON | Queen & Spadina 43.64875,-79.39637 → Ossington & Argyle 43.64692,-79.41982 | First day over 10 °C. Three other cars want the same table | Finish first |
| COUNTER CLOSES AT 4:30 | Random hood → City Hall 43.65277,-79.38384 | Permit renewal. Bring the form, not the copy of the form | T at 80 km/h |
| STARTER | Bloor & Dovercourt 43.66117,-79.42939 → Parliament & Carlton 43.66437,-79.36801 (Geary lies outside the map) | A sourdough starter called Clint. Heater on, windows up | 0.45 g |
| SOMEBODY'S CAT | Harbord & Spadina 43.66307,-79.40210 → Riverdale, Broadview & Withrow 43.66971,-79.35319 | It is loud, then it is quiet. Quiet is worse | 0.35 g |
| GAME ON | Side streets: Grace, Crawford, Palmerston, Sumach, Logan | Road hockey. Stop, wait for "CAR!", let them move the net, wait for "GAME ON!" | 8 s of patience, 250 XP |
| BOOST | Random curb | Dead battery. Park nose to nose within 1.5 m | 60 s |

## 6. Events
All live in free roam. Races and showcases start from a ring on the road; a trap is Gord in his lawn chair; a zone is two overhead gantries; a drift zone is tire marks and a man with a broom. Race medals are 100 / 88 / 75 km/h average in the city and 200 / 175 / 150 on the expressway unless hand-set (R10, showcases, trials). Races run at 25 % traffic. Put a gate at every corner in the street list. A single letter after a street (N, S, E, W) is the direction you drive it.

**Rivals** (invented; generic cars, no badges):

| Rival | Car | How the AI drives | Before the start |
|---|---|---|---|
| PRIYA, night pharmacist | electric sedan | Best launch, brakes early | "Did it start?" "Yes." |
| DEREK FROM OAKVILLE | lifted pickup | Fast in a line, wide in corners, lost west of Bathurst | "Is there parking?" |
| TERESA AND MILO | hatchback, pizza bag on the roof | Finds every gap | "He's on a delivery. We're just racing around it." |
| BIG STAV, the Danforth | 1980s coupe | Never gives up the inside | "This car is older than your building." |
| MRS. ADEWALE, retired crossing guard | station wagon | Obeys every light. Still finishes third | "I stop for children and ducks." |
| COREY | leased SUV | Signals right, goes left | "It's a lease." |
| THE GREY HATCHBACK | dent, one hubcap | Always beside you, never ahead | (the window doesn't go down) |

### Street races
| Id | Name | Start → finish | Streets, in order | m | Gold / silver / bronze | When, and what is odd about it |
|---|---|---|---|---|---|---|
| R01 | THE U | Loop from Bloor & St. George 43.66753,-79.39983 | Bloor E · Queen's Park · Queen's Park Cres W · University S · Front E · Yonge N · Bloor W | 7,694 | 4:37 / 5:15 / 6:25 | 02:00. Line 1 without the delays |
| R02 | OPENING BELL | Bay & Queens Quay 43.64118,-79.37687 → Bay & Davenport 43.67310,-79.39068 | Bay N, all of it | 3,747 | 2:15 / 2:33 / 3:06 | Sunday 09:30. The market is closed. Nobody told the bell |
| R03 | THE 510 | Spadina & Queens Quay 43.63810,-79.39215 → Casa Loma 43.67885,-79.40881 | Lower Spadina · Spadina · east side of the Crescent · Spadina Rd · Davenport · Walmer · Austin Terr | 5,240 | 3:09 / 3:34 / 4:18 | 23:30. The 510 has a 60 s start and three stops |
| R04 | LINE 2, EXPRESS | Danforth & Broadview 43.67622,-79.35885 → Bloor & Dovercourt 43.66117,-79.42939 | Danforth · Bloor E · Bloor W | 6,003 | 3:36 / 4:06 / 4:52 | 05:00. One of these is faster than the subway |
| R05 | PARKWAY, MOVING | Bloor & Castle Frank 43.67381,-79.36815 → Dunn off-ramp 43.63310,-79.42832 | Bloor E · Bayview–Bloor ramp · DVP S · Gardiner W | 11,945 | 4:08 / 4:52 / 6:42 | 03:00. From M07 |
| R06 | RAVINE STRATEGY | Top of Rosedale Valley Rd 43.67340,-79.38252 → Bayview & Mill 43.65287,-79.35310 | Rosedale Valley · Bayview · River · Lower River · Lawren Harris Sq · Bayview | 4,158 | 2:30 / 2:52 / 3:38 | 06:30, fog. Deer have right of way |
| R07 | OLD SHORELINE | 3 laps from Spadina Rd & Dupont 43.67486,-79.40709 | Spadina Rd N · Davenport W · Bathurst S · Dupont E | 3 × 1,957 | 3:31 / 4:04 / 5:08 | Dusk. Along the old beach three times |
| R08 | PEDESTRIAN SUNDAY (IT'S TUESDAY) | 3 laps from Augusta & Dundas 43.65228,-79.40111 | Augusta N · Oxford W · Bellevue S · Denison Ave S · Dundas E | 3 × 1,107 | 3:13 / 3:37 / 4:09 | 06:00. Fruit crates; −2 s each |
| R09 | RIGHT TURN ONLY | 2 laps from Adelaide & Peter 43.64732,-79.39283 | Adelaide E · Jarvis S · Front W · Wellington W · Blue Jays Way N · Peter N | 2 × 3,984 | 4:47 / 5:26 / 6:33 | 22:00. Every turn is a right. A left is +10 s and a sigh |
| R10 | LAKE SHORE, WHEN IT'S OPEN | Cherry 43.64930,-79.35651 → Ontario Dr 43.63048,-79.41982 | Lake Shore W, under the Gardiner and out | 5,650 | 2:36 / 3:12 / 4:18 | Any day but Sunday |
| R11 | MOUTH OF THE DON | 3 laps from Commissioners & Cherry 43.64481,-79.35363 | Commissioners E · Don Roadway N · Lake Shore W · Cherry S | 3 × 2,585 | 4:26 / 5:12 / 6:36 | Golden hour. Four new bridges, one new river |
| R12 | CARLTON CAR, MOSTLY COLLEGE | College & Dovercourt 43.65361,-79.42639 → Gerrard & Broadview 43.66548,-79.35263 | College · Carlton · Parliament · Gerrard | 6,387 | 3:50 / 4:21 / 5:16 | Wet rails. The 506 runs mostly on College |
| R13 | AMALGAMATION | Loop from Queen & Dovercourt 43.64348,-79.42237 | Dovercourt N · Bloor E · Bayview–Bloor ramp · DVP S · Gardiner W · Lake Shore W · Ontario Dr · Princes' Blvd · Saskatchewan · Dufferin N · Queen E | 21,040 | 10:15 / 11:40 / 15:05 | Finale, dusk to dark. Six rivals, for the six that were merged in 1998 |

Opening order: after 2 missions trials T02 T05, after 4 T01 T03 T04, after M07 T06 and race R05; races R02 R08 R10 R12 after 5, R01 R03 R06 R09 after 8, R04 R07 R11 after 11, R13 after M17. Line-ups, fastest first: R01 Priya, Adewale, Corey · R02 Corey, Derek · R03 Priya, Teresa, Stav · R04 Stav, Adewale, Priya, Derek, Corey · R05 Stav, Derek, Priya, Corey · R06 Teresa, Adewale, Stav · R07 Stav, Teresa, Corey · R08 Teresa, Stav, Corey · R09 Priya, Corey, Derek · R10 Derek, Priya, Corey, Stav · R11 Priya, Stav, Derek, Teresa, Corey · R12 Teresa, Adewale, Corey · R13 everybody but Derek: Oakville was never merged. The grey hatchback comes to R01 R02 R03 R05 R06 R09 R12 R13. The best rival finishes half way between gold and silver, the last one 17 % behind silver. R07 moved: Christie lies outside the map, the new lap is the beach itself. R06, T05 and the zone RAVINE begin or end 120 m below Park Rd, because the map ends 4 m short of that crossing, and R13 takes Lake Shore and the Exhibition grounds instead of Dunn, which lies 6 m outside; their times are scaled with the length (22 December). Medal times after playtests by script on the built city, same day: bronze is a careful first try (77 km/h in town, 119 on the expressway) plus two and a half per cent, silver at least somebody who knows the way plus four, and gold in R05 a clean fast run plus four, because Corey, Derek, Priya and Big Stav are in the way for the first half; every other gold stayed.

### Speed traps (Gord)
One star "Noted." Two stars "Noted. Underlined." Three stars, the line below. He writes it down either way.

| Where | lat,lon | Dir | Run-up m | ★ / ★★ / ★★★ km/h | Three-star line |
|---|---|---|---|---|---|
| Bay & King | 43.64866,-79.38026 | S | 815 | 115 / 155 / 195 | "Banker. Late for something he's early for." |
| University at Queen | 43.65131,-79.38699 | S | 1,000 | 120 / 165 / 205 | "Sir Adam Beck saw that from his plinth. He brought us the electricity and he's disappointed." |
| The Viaduct | 43.67515,-79.36433 | E | 1,070 | 120 / 165 / 205 | "Built it for trains in 1918. Not for this." |
| Lake Shore at Ontario Place | 43.63093,-79.41676 | W | 650 | 105 / 150 / 185 | "Nothing's open down here. Where are you going?" |
| Gardiner, level with the Dome | 43.63935,-79.38879 | W | 2,000 | 170 / 215 / 255 | "Fastest thing here since the '93 Series." |
| DVP at Riverdale Park | 43.66898,-79.35706 | N | 2,000 | 170 / 215 / 255 | "First car to move here since March." |
| Jarvis at Dundas | 43.65723,-79.37461 | N | 900 | 115 / 160 / 200 | "The middle lane changes direction twice a day. So did you." |
| Avenue Rd underpass | 43.6782,-79.3980 (est.) | N | 1,100 | 120 / 165 / 210 | "Avenue Road. They couldn't pick a name. You could've picked a gear." |
| Rosedale Valley Rd | 43.67278,-79.37165 | E | 1,000 | 100 / 130 / 160 | "A deer looked up. Went back to eating." |
| Mount Pleasant Rd | 43.67357,-79.37983 | N | 430 | 105 / 145 / 180 | "It was." |
| Commissioners St bridge | 43.64809,-79.34621 | E | 700 | 110 / 150 / 190 | "New river, new bridge, same you." |
| Front St W at the rail lands | 43.64229,-79.39558 | E | 500 | 100 / 140 / 175 | "Nothing to hit but the view." |
| Richmond at John | 43.64924,-79.39018 | W | 1,200 | 125 / 170 / 210 | "The lights are timed for forty. You surfed it wrong." |
| Dundas St bridge | 43.66169,-79.35576 | E | 825 | 110 / 155 / 195 | "You could have said hello to the river." |
| Bayview Ave | 43.67165,-79.36207 | S | 700 | 110 / 155 / 190 | "Bayview. No bay. No view. Explain the hurry." |
| Queens Quay & Lower Simcoe, **reversed** | 43.63959,-79.38276 | W | any | ≤30 / ≤25 / ≤20 | "Eighteen. Beautiful. I'm putting you in the good book." |

### Speed zones (average speed)
| Name | From → to | m | ★ / ★★ / ★★★ |
|---|---|---|---|
| THE VIADUCT | 43.67381,-79.36815 → 43.67622,-79.35885 | 807 | 90 / 120 / 150 |
| RAVINE | Rosedale Valley Rd 43.67340,-79.38252 → 43.67023,-79.36023 | 1,879 | 75 / 95 / 115 |
| GARDINER, ELEVATED | WB 43.64533,-79.37231 → 43.63755,-79.41089 | 3,300 | 140 / 180 / 220 |
| THE PARKING LOT | DVP NB 43.66178,-79.35493 → 43.67538,-79.36141 | 1,600 | 140 / 175 / 210 |
| UNIVERSITY, ACCELERATED | SB 43.65985,-79.39047 → 43.64545,-79.38310 | 1,743 | 80 / 105 / 130 |
| ONE WAY OUT | Richmond WB 43.65456,-79.36400 → 43.64784,-79.39599 | 2,694 | 80 / 100 / 125 |
| NEW LAND | Commissioners WB 43.64864,-79.34503 → 43.64481,-79.35363 | 813 | 90 / 115 / 140 |
| EVERY DAY BUT SUNDAY | Lake Shore WB 43.63647,-79.39966 → 43.63059,-79.41919 | 1,807 | 90 / 120 / 150 |

MOUNT, PLEASANT is gone: only 560 m of the street are inside the map. Gord stayed, 560 m further south, with lower stars for the shorter run-up. New instead, from game-feel.md 12.3: **FROM A STANDSTILL**, 816 m on Commissioners St from Cherry to the Don Roadway, 21 / 19 / 18.2 s, starts whenever a car that stood on the line leaves it.

### Drift zones
Score = average drift angle × metres ÷ 10. Stars at 12° / 22° / 32° average. Grip speed is `3.6·sqrt(1.4·9.81·R)`: go in faster than that. Radii are measured from OSM geometry.

| Name | Where | lat,lon | Turn | Length m | Radius m (grip km/h) | Lanes |
|---|---|---|---|---|---|---|
| KNOX COLLEGE | Spadina Crescent, west side, southbound | 43.65962,-79.40156 | 120° | 150 | 71 (112) | 2 |
| EYE BANK | Spadina Crescent, east side, northbound | 43.65977,-79.39987 | 104° | 125 | 69 (111) | 2 |
| QUESTION PERIOD | Queen's Park Cres E | 43.66583,-79.39170 | 60° | 100 | 96 (131) | 3 |
| ROYAL ASSENT | Queen's Park Cres W | 43.66541,-79.39381 | 59° | 130 | 127 (150) | 3 |
| LAST EXIT TO ROSEDALE | Church into Davenport | 43.67222,-79.38390 | 87° | 100 | 66 (108) | 4 |
| THE BEACH, FORMERLY | Davenport at Bay | 43.67306,-79.39070 | 85° | 80 | 54 (98) | 5 |
| FORT YORK | Fort York Blvd | 43.63714,-79.40652 | 87° | 115 | 76 (116) | 2 |
| THE OTHER B.C. | British Columbia Rd | 43.63205,-79.42488 | 107° | 130 | 69 (111) | 4 |
| MANITOBA, BRIEFLY | Manitoba Dr | 43.63693,-79.41251 | 73° | 90 | 71 (112) | 2 |
| EASTERN PROMISE | Eastern Ave loop up to the DVP N | 43.65627,-79.35019 | 214° | 260 | 69 (111) | 1 |
| ROYAL DRIVE | Danforth down to the DVP N | 43.67278,-79.35891 | 170° | 180 | 61 (104) | 1 |
| OFF-LEASH | River St double bend | 43.66464,-79.35798 → 43.66452,-79.35938 | 92° + 103° | 105 + 65 | 65, 36 (80) | 2 |
| THE S IN DUNDAS | Dundas E near Sherbourne | 43.65816,-79.37241 | 69° | 165 | 137 (156) | 4 |
| KEATING | Lake Shore E at the channel | 43.64821,-79.35477 | 71° | 145 | 117 (144) | 3 |

### Jumps and stunts
Lift-off speed over a crest is `v = 3.6·sqrt(9.81·L/Δg)`, L = crest length in m, Δg = change of grade. Grades come from a coarse terrain model, so **all lift-off speeds are (est.)**: measure again on the built terrain and exaggerate the crest by up to 20 % if it does not fly. Stars for 0.4 / 0.7 / 1.0 s with all four wheels off the ground (est.).

| Name | Where | lat,lon | What | Lift-off km/h |
|---|---|---|---|---|
| BOTTOM OF THE NINTH | Blue Jays Way bridge over the tracks | 43.64204,-79.39096 | +9.6 % to −10.6 % hump beside the Dome | 137 |
| KEATING LAUNCH | Cherry St bridge | 43.64898,-79.35647 | Short steep hump, ±11 % | 120–147 |
| MIND THE GAP | Strachan Ave bridge over the tracks | 43.64035,-79.41130 | Two humps of ±7 % over the trains | 130–170 |
| SECOND-HAND BRIDGE | Bathurst St bridge over the tracks | 43.64007,-79.40113 | The old Humber span, ±9 % | 130–180 |
| HOUSE IN RECESS | Queen's Park Cres W over Wellesley St, southbound | 43.66328,-79.39325 | 3 m hump behind the Legislature | 170 |
| PLEASE STAND CLEAR | Spadina Ave bridge over the tracks | 43.64236,-79.39361 | ±8 % hump, 400 m of run-up | 130–170 |
| SPOIL PILE | Villiers St works, built ramp 8 m × 1.6 m | 43.64681,-79.35366 | Over a parked excavator bucket | 90 |
| GRANDSTAND, LEFT BEHIND | Princes' Blvd, built ramp of old race bleachers | 43.63308,-79.41578 | They moved the race and forgot this | 110 |
| PARALLEL PARKING, WITH AN AUDIENCE | College & Clinton, full patio | 43.65521,-79.41386 | 5.6 m gap, 4.57 m car. One move ★★★, two ★★, three ★. The patio applauds or looks at its drink | under 10 |
| GREEN WAVE | Adelaide, Spadina to Church, 1,732 m | 43.64675,-79.39555 → 43.65118,-79.37492 | Offset the lights for 40 km/h. Never pass 48. No stops ★★★, one ★★, two ★ | 40, held |

Changed on 22 December after measuring the built terrain: the hills on Bathurst, Avenue Rd and Poplar Plains do not lift the car (at most 0.3 s at 240 km/h) and Christie at Davenport lies outside the map. Four bridges that do lift it took their places. Stars stay 0.4 / 0.7 / 1.0 s.

### Time trials (alone, ghost of your best)
| Id | Name | Route | m | Gold / silver / bronze |
|---|---|---|---|---|
| T01 | MOVED TO MARKHAM | The old Indy lap, clockwise: Princes' Blvd 43.63411,-79.41191 → 43.63471,-79.40975 → Lake Shore 43.63362,-79.40929 → 43.63048,-79.41982 → 43.63235,-79.41971 → 43.63264,-79.42232 → Manitoba Dr 43.63536,-79.41865 → 43.63445,-79.41822 → 43.63320,-79.41530 → start | 2,939 | 1:52 / 2:08 / 2:45 (the race record there is 0:58.8 in an open-wheel car) |
| T02 | KING OF THE CASTLE | Spadina Rd & Dupont 43.67486,-79.40709 → Casa Loma 43.67885,-79.40881 | 807 | 0:34 / 0:38 / 0:46 |
| T03 | POINT OF ORDER | Queen's Park, 3 laps counter-clockwise from 43.66541,-79.39381, around the south end at College St | 3 × 1,641 | 2:43 / 3:12 / 4:05 |
| T04 | FRONT TO BACK | Front & Bathurst 43.64074,-79.40141 → Front & Parliament 43.65156,-79.36272 | 3,364 | 1:30 / 2:00 / 2:40 |
| T05 | UP THE VALLEY | Rosedale Valley Rd, Bayview 43.67023,-79.36023 → below Park Rd 43.67340,-79.38252 | 1,879 | 0:52 / 1:07 / 1:30 |
| T06 | END TO END | Lake Shore ramp 43.63151,-79.42931 → Gardiner → DVP 43.68263,-79.36215 | 10,876 | 3:31 / 4:05 / 5:45 |

Changed on 22 December after playtests by script on the built city: gold is a clean fast run plus eight per cent, silver somebody who knows the way plus four, bronze a careful first try (77 km/h in town, 119 on the expressway). The old times for T01 asked for 143 km/h on average around ten corners, those for T04 and T05 gave gold to a careful drive.

### Showcases (you against something else; bronze is always the opponent's time)
- **S1 THREE WAYS ALONG KING** (after M02, 08:30). King & Bathurst 43.64392,-79.40268 → King & Jarvis 43.65046,-79.37190. The streetcar goes straight: 2,582 m, no stops, 10.2 m/s, there in 254 s. A cyclist with a 60 s start is there in 230 s. Cars must turn right off King, so you go round: Bathurst · Front · Spadina · Dundas · Jarvis, 4,938 m. 3:18 / 3:42 / 4:14. OPERATOR: Every light green. I'm telling my wife. CYCLIST: On your left. On your left. Your other left. BEV, whoever wins: Somebody walked it while you were parking.
- **S2 THE LAST BOAT** (after 5 missions, 22:45). Danforth & Broadview 43.67622,-79.35885 → foot of Bay 43.64118,-79.37687, 5,409 m by Bloor, Parliament, Queens Quay. The island ferry leaves Hanlan's Point 43.62789,-79.38907 as you do and docks at 43.64016,-79.37514 in 300 s (1,766 m); its lights are visible from Queens Quay. 3:45 / 4:15 / 5:00. BEV: It does eleven knots, driver. If it beats you, I'm telling people.
- **S3 FINAL APPROACH** (after M06, 17:00). Gardiner WB 43.64915,-79.35202 → level with the Dome 43.63935,-79.38879, 3,200 m. A turboprop starts 1.8 km behind you (43.6460,-79.3266, past the map edge, 296 m up), comes down over the harbour about 1 km to your left at 62 m/s on a 3° slope and is level with the Dome, 37 m up, after 80 s (est.). 0:55 / 1:08 / 1:20. PILOT: Tower, is that car in the circuit? TOWER: Negative, he's on the Gardiner. PILOT: Moving? TOWER: ...Affirmative. Moving.
- **S4 TWENTY-EIGHT MINUTES** (after 8, any hour). The airport train, level with you at Strachan & East Liberty 43.63927,-79.41084 → Union 43.64601,-79.37912 by Strachan, King, Bathurst, Front, 3,354 m. It arrives in 173 s. 2:14 / 2:31 / 2:53. TRAIN: Next stop, Union. Please continue to say nothing.
- **S5 SIX MINUTES AWAY** (after 5, 19:00, rain). An e-bike courier, TARIQ. Augusta & Nassau 43.65523,-79.40231 → restaurant, Queen & Portland 43.64772,-79.40142 → second bag, Bay & Gerrard 43.65851,-79.38486 → Wellesley & Bleecker 43.66728,-79.37376, 5,726 m. He takes laneways, parks and one stairwell, about 4.3 km at 50 km/h on a bike that is legally limited to 32 (est.): 330 s. 4:30 / 5:00 / 5:30. APP: Your order is six minutes away. `90 s later` APP: Your order is six minutes away. `end` CUSTOMER: It's cold. TARIQ: It's sushi.
- **S6 MAN WITH A WATCH** (weekdays 17:15, traffic × 2). Adelaide, Spadina 43.64675,-79.39555 → Church 43.65118,-79.37492, 1,732 m, against a man on foot at 15 km/h: 415 s. 5:20 / 6:05 / 6:55. The only event in the game where 20 km/h is a good average. RUNNER: I did this to the new light rail line. It wasn't close. `if he wins` RUNNER: Good race. Will you be here long?

### Skill labels and toasts (`skill` events)
- **drift** Loose gravel · Late for brunch · That's a Kensington U-turn. **near-miss** Excuse me · Sorry · Sorry, sorry · SORRY. **speed** 150 Leaving early to beat traffic · 200 Parkway, moving · 250 Must be a long weekend. **air** Mind the gap · The Dome's open · Cleared for the island.
- **clean** (10, 30, 60 s in traffic without contact) Signalled · Shoulder checked · Let someone in. **smash** Cone of shame · Community consultation (hoarding) · Patio season's over. **streetcar-slalom** Please move back · Short turn · Nothing, then three.
- **Kind acts, 50 XP each:** stopping behind open doors "Doors. Good." · waiting out a road hockey game "Game on!" · letting a bus out "He waved" · letting somebody merge "They waved" · not honking for a whole green light "Growth."
- **Red light run:** "That one still has a camera."

## 7. Collectibles and easter eggs

### Finds (drive or look within 25 m; a card slides in with the line; 150 XP)
Coordinates are the object itself (OSM), not the curb. All of them are real and in the map data of 22 December 2026; C27, C53 and C54 are places where something used to be.

| Id | Find | lat,lon | Card |
|---|---|---|---|
| C01 | The Half House, 54½ St. Patrick St | 43.65185,-79.38945 | Half a house. The other half met a developer. |
| C02 | Graffiti Alley, Rush Lane | 43.64786,-79.39882 | The only walls in town where the landlord asks for more paint. |
| C03 | The couch elephant, Dundas & McCaul | 43.65408,-79.39151 | Old leather couches, made into an elephant, made into bronze. Nobody could get it up the stairs. |
| C04 | The Cube House, 1 Sumach St | 43.65464,-79.35759 | Three cubes on poles. Approved for demolition. Nobody's told the cubes. |
| C05 | The Flatiron, Front & Wellington | 43.64843,-79.37419 | Finished 1892, ten years before New York's. Say so whenever possible. |
| C06 | The mural on its back wall | 43.64832,-79.37450 | Count the windows. Now count the real ones. |
| C07 | The Rock, Yorkville | 43.66990,-79.39223 | 650 tonnes of cottage country, moved to Yorkville. It commutes the wrong way. |
| C08 | An Elephant in the Room, Yarmouth Rd | 43.66968,-79.42230 | A white elephant on a front lawn. Nobody has asked. |
| C09 | No. 8 Hose Station, College & Bellevue | 43.65690,-79.40472 | A fire hall with a clock tower. The Market runs on its own time anyway. |
| C10 | McGill Street Arch, Yonge & McGill | 43.65988,-79.38229 | A grand gate to a very small street. It has ambition. |
| C11 | The heart of Little Italy, College St | 43.65481,-79.41542 | It stays up late and it doesn't want decaf. |
| C12 | The Archer, City Hall | 43.65284,-79.38403 | Bought in 1966. There was shouting. People came round, slowly, the way you do with it. |
| C13 | Old City Hall eaves | 43.65265,-79.38177 | They refused the architect a plaque. He carved his name around the eaves. |
| C14 | Dreaming, Richmond & Adelaide | 43.64959,-79.38322 | A giant white head with her eyes shut, downtown, on a weekday. Nobody woke her. |
| C15 | The Pasture, Wellington & Bay | 43.64740,-79.38220 | Bronze cows, lying down among the banks. The only ones here who've closed for the day. |
| C16 | Tembo, Commerce Court | 43.64788,-79.37906 | An elephant and her calves in a bank courtyard. The city has three elephants and no explanation. |
| C17 | Shoreline marker, Front St E | 43.64810,-79.37380 | The lake used to come up to here. It's been moved for your convenience. |
| C18 | The dog fountain, Berczy Park | 43.64797,-79.37521 | Twenty-seven dogs, one golden bone, one cat who is above all this. |
| C19 | The gold windows, Front & Bay | 43.64633,-79.37977 | 2,500 ounces of gold in the glass. Best driven past at sunset, badly. |
| C20 | The Beards, top of Commerce Court North | 43.64861,-79.37910 | Sixteen stone heads, 24 feet tall, 32 floors up. They've been waiting since 1931 for somebody to look. |
| C21 | The button and the thimble, Spadina & Richmond | 43.64798,-79.39631 | The garment trade left. The thimble stayed. |
| C22 | Sundial Folly, foot of York St | 43.63856,-79.37862 | It's a sundial. It's December. Good luck. |
| C23 | The giant park bench, Queens Quay | 43.63976,-79.37601 | The one bench downtown that's always free. Bring a ladder. |
| C24 | Woodpecker Column, Bremner Blvd | 43.64276,-79.38503 | A very tall pole with woodpeckers, beside a much taller pole without. They don't speak. |
| C25 | The moss shark, by the aquarium | 43.64285,-79.38640 | He started small. We watered him. |
| C26 | The Roundhouse | 43.64153,-79.38506 | They used to turn locomotives round here. Now it's mostly bachelorettes. |
| C27 | The hill where the red canoe was | 43.63919,-79.39654 | There was a red canoe up here, big enough to stand in. It burned in 2025. People still climb up and look. |
| C28 | The tin soldiers, Bathurst & Fleet | 43.63675,-79.40000 | The gold one's standing. The silver one's fallen over. We say it's about peace. |
| C29 | The lighthouse in the streetcar loop | 43.63587,-79.40491 | No ship has hit it since 1929, which is when they moved it here. |
| C30 | Fort York | 43.63898,-79.40328 | Attacked from the lake in 1813. The lake has since backed off. |
| C31 | The second-hand bridge, Bathurst over the tracks | 43.6395,-79.4008 (est.) | It was a railway bridge on the Humber until 1916. This city buys vintage. |
| C32 | The skate trail under the Gardiner | 43.63779,-79.40499 | A rink with an expressway for a roof. It leaks, but only road salt. |
| C33 | Music Garden | 43.63704,-79.39441 | A garden laid out like a suite for cello. Dogs on leash from the second movement. |
| C34 | Love Park | 43.64065,-79.37991 | A heart-shaped pond where a Gardiner off-ramp used to be. That's called growth. |
| C35 | Sugar Beach | 43.64351,-79.36698 | Pink umbrellas across from a sugar refinery. It smells like the end of a birthday. |
| C36 | The white squirrel, Trinity Bellwoods | 43.64408,-79.41683 | The park has real white squirrels. This one holds still. |
| C37 | "You've Changed," Queen W mural | 43.64346,-79.42168 | A wall that says what the rest of the street was thinking. |
| C38 | The Princes' Gates | 43.63479,-79.40950 | Princes', plural. There were two of them. Say "Princess" and we'll know. |
| C39 | The Chinese Archway, East Chinatown | 43.66520,-79.35331 | The other Chinatown. It's the one with parking. |
| C40 | The old Don Jail | 43.66593,-79.35422 | A jail that became part of a hospital. The windows still don't open much. |
| C41 | Riverdale Farm | 43.66706,-79.36012 | A farm, downtown. The cow has a yard. Nobody you know has a yard. |
| C42 | Casa Loma | 43.67810,-79.40939 | 98 rooms. The city took it for back taxes in 1924. Open your mail. |
| C43 | Spadina House | 43.67893,-79.40811 | Say "spa-DEE-na." Only for this one building. |
| C44 | The neon palm, Spadina | 43.65753,-79.40017 | In January it's the warmest thing for blocks. |
| C45 | Massey Hall | 43.65395,-79.37898 | Everybody's dad saw somebody here once. |
| C46 | The Winter Garden, Yonge St | 43.65301,-79.37930 | A theatre on top of another theatre, with real beech leaves on the ceiling. |
| C47 | The spinning records, above Victoria St | 43.65661,-79.37929 | They saved the sign. They couldn't save the store. |
| C48 | The raccoon plaque, Yonge & Church | 43.67261,-79.38764 | Conrad. He died here in 2015 and waited fourteen hours for the city. People brought candles and a card. |
| C49 | Centre ice, the old Gardens | 43.66202,-79.37975 | A red dot on a grocery store floor. Aisle 25. Mind the cart. |
| C50 | The weather beacon, University & Queen | 43.65168,-79.38756 | Green clear, orange cloud, flashing orange rain, flashing white snow. No app needed. |
| C51 | Lower Bay, under Bay Station | 43.67056,-79.38983 | There's a second station under this one. Open six months in 1966. It's played New York ever since. |
| C52 | The Garden Car, Augusta & Oxford | 43.65610,-79.40266 | A car full of plants. Best parking spot in the Market since 2007. *Dec–Apr: empty spot, card reads "Back in spring. So are we."* |
| C53 | The bridge under Crawford St | 43.6495,-79.4168 (est.) | You're on a bridge. It's still down there. They filled in the valley and left it. |
| C54 | The roller boat, Lake Shore E | 43.6462,-79.3690 (est.) | Somewhere under this road is a ship shaped like a rolling pin. It rolled about as well as you'd think. |
| C55 | The new mouth of the Don | 43.64450,-79.35259 | The river used to turn a hard right here. They gave it a curve. Everybody drives better with a curve. |
| C56 | Allan Gardens | 43.66173,-79.37487 | Palm trees, warm air, no admission. In February, tell no one. |
| C57 | The dancing still, Distillery | 43.64977,-79.35940 | A copper still, dancing. By ten o'clock on a Saturday it isn't alone. |
| C58 | The geese in the mall, Yonge & Queen | 43.65261,-79.38015 | Sixty geese. In 1981 the mall tied ribbons on them. The artist went to court for the geese and won. |

### Sets
- **THREE ELEPHANTS** (C03, C08, C16). A small elephant appears on the garage shelf. Nobody ever mentions it.
- **IS THIS ART?** Eight photos, one question each, no hints. Yes: The Archer, the couch elephant, the cows, the steel tree full of birds at University & Adelaide 43.64964,-79.38640. No: the Ontario Line pit at Bay & Queen 43.65189,-79.38173, the couch on the Gardiner shoulder at Spadina 43.6378,-79.3993 (est.), the cone on the step of the Half House, the shopping cart in the Love Park pond. Right answers are announced as "Correct." Wrong ones as "Interesting."
- **LOST ARTICLES.** Twelve things to bring to the lost and found at Bay Station 43.67056,-79.38983 (Bev's friend NORMA runs it: "Describe it. No, before you look at it.").
  - One left skate 43.66513,-79.41121 · the slide of a trombone, no trombone 43.64875,-79.39637 · a wedding dress, in its bag, with a coffee 43.65264,-79.35810 · four hundred business cards that say ASSOCIATE 43.64866,-79.38026 · a sourdough starter, still going 43.64692,-79.41982 · one boot with a tide line of salt 43.67622,-79.35885 · a child's drawing of the 506, accurate to the bolt 43.65361,-79.42639 · false teeth in a mitten 43.66137,-79.38309 · a framed degree 43.65985,-79.39047 · a houseplant with a transfer in the pot 43.63625,-79.40963 · a crossword with 14 across wrong 43.64601,-79.37912 · an umbrella 43.65634,-79.38091.
  - Hand in all twelve and Norma gives you an umbrella. "We've nine hundred of them, dear. It'd be a kindness."
- **DEVELOPMENT NOTICE.** Twelve white boards on real construction lots. Drive through them for 100 XP each; they are back next week with more storeys. Read in order they are a short story: (1) Yonge & Lake Shore 43.64332,-79.37539: "106 STOREYS. SORRY ABOUT THE WIND." · (2) King W 43.64489,-79.39792: "A CHANGE IS PROPOSED FOR THIS SITE. THE CHANGE IS TALLER." · (3) Bremner 43.64079,-79.39227: "YOUR VIEW WAS PHASE ONE. THIS IS PHASE TWO." · (4) Bloor & Huron 43.66772,-79.40173: "THE CHURCH STAYS. LOOK DOWN." · (5) Cumberland 43.67077,-79.38885: "THE OLD FRONT WILL BE REMOVED, NUMBERED, LOVED AND PUT BACK." · (6) Charles E 43.66932,-79.38287: "62 STOREYS AND A BENCH." · (7) Yonge & Gerrard 43.65856,-79.38186: "REVISED: THE BENCH HAS BEEN REMOVED." · (8) University & Edward 43.65514,-79.38829: "PUBLIC CONSULTATION WAS LAST TUESDAY." · (9) Jarvis 43.65648,-79.37432: "A GROCERY STORE IS PROPOSED. IT WILL REPLACE THE GROCERY STORE." · (10) Richmond E 43.65376,-79.36747: "SHADOW STUDY: YES." · (11) King & Shaw 43.64102,-79.41706: "14 ELEVATORS REDUCED TO 2." · (12) Noble St 43.64245,-79.42987: "THIS SIGN HAS BEEN HERE SINCE 2016." It cannot be knocked over.

### Living jokes (no reward, no prompt, just there)
- **The honk.** At a green light the car behind waits 3 s, then taps the horn once, then its driver raises a hand in apology.
- **CAR!** Kids playing road hockey on side streets (Grace, Palmerston, Sumach, Logan). Slow down and one shouts "Car!", they lift the nets, then "Game on!". Honk and they move slower.
- **Queen & Dufferin, 17:30.** No 501 for fourteen minutes. Then three.
- **The Hendersons.** After M10 there are eleven people and a piano on the sidewalk at Front & Cherry. Still there a week later. The piano gets played.
- **Mr. Petrescu** is at Queen & Bay most mornings, counting something.
- **C50 is right.** The beacon changes 60–120 s before the game's weather does. Nobody tells the player.
- **Two people meet in a doorway** and both say sorry. Neither goes.
- **Nine degrees in March:** shorts. **Nine degrees in September:** parkas.
- **The coat rule.** People coming out of PATH stairs at −8 °C have no coat and are walking quickly.
- **Union Station, any Saturday with a home game:** blue sweaters going in with hope at 18:00, coming out without at 21:40.
- **Trinity Bellwoods, first sunny Saturday:** every blanket in the city, 2 m of grass left, everyone polite about it.
- **The garage raccoon** (after M08) looks at the wing, then at you, then stays.

## 8. Radio
Four stations. FM numbers end in an even digit and the AM number is off the top of the band, so none can be a real station. One link every 3–4 minutes over the music, duck the music 10 dB. Tokens the game fills: `{road} {speed} {temp} {record} {days_to_carnival}`. All music must be original.

**THE ONES 98.2** · *Traffic and weather, together, whether you like it or not.* Host PHILIPPA DUNNING-ADELEKE: twenty years in the traffic chair, clipped, kind, never surprised. Sound: newsroom pulse, 120 bpm, three-note sting.
1. It's eight-oh-one. The westbound Gardiner is slow from the Don Valley to the idea of Mississauga.
2. We had a stalled vehicle on the northbound DVP at Bloor. Correction: it isn't stalled. That's the DVP.
3. It's {temp} degrees. With the wind it's less. With the lake it's personal.
4. On the TTC, no service on Line 1 between St Clair and Union for signal work. Shuttle buses are running. They've been running since Tuesday.
5. Queen Street is closed at Bay. If that's news to you, welcome back. A lot hasn't happened.
6. This report is brought to you by The Residences at Residence Park. Ninety per cent sold in 2021. Ninety-one now.
7. It's seven-eleven. This report has saved you no time. It was nice to talk.
8. There's a couch in the left lane of the Gardiner at Spadina. Drivers are slowing down to consider it.
9. Lake Shore is closed for a ride, a run, a walk or a parade. We've lost the sheet.
10. A listener reports a sports car on {road} doing {speed} in a forty. She'd like it known there used to be a camera there.
- *After three crashes:* We have another collision on {road}. One of the vehicles is always the same one.

**NEXT YEAR RADIO, AM 1967** · *It's always next year.* Hosts DUTCHIE VANDERHOOF, 71, a voice like a gravel driveway, and COLLEEN, 26, producer, who books the guests and keeps him going. Sound: rink organ, room echo, phone-line callers.
1. DUTCHIE: The record is {record}. I'd like to talk about next year.
2. DUTCHIE: Line two wants to fire everybody. Line three wants to know if you can fire them twice.
3. DUTCHIE: There were six teams in '67. A one-in-six chance, and we took it. Nobody gives us credit for that.
4. DUTCHIE: Colleen, a baby born the night we won. How old's he now? COLLEEN: Fifty-nine. DUTCHIE: How's he doing? COLLEEN: Bad knee. Still hopeful.
5. DUTCHIE: People ask how I stay positive. I don't. I stay up.
6. DUTCHIE: Power play's one for twenty-three. In fairness, the one was lovely.
7. DUTCHIE: I love baseball in December. Nobody's lost since September.
8. DUTCHIE: New to the city? Nobody's asking you to cheer. Give it one winter. You'll find out you have been.
9. COLLEEN: The women's team's quite good. DUTCHIE: Don't do that to me, Colleen.
10. COLLEEN: This hour is brought to you by Big Ray's Mattresses. DUTCHIE: Lie down. It's a long season.
- *After a failed mission:* DUTCHIE: Well. You learn more from those. We must be brilliant by now.

**THE THIRTY-FIVE 104.8** · *Quietly, it's us.* Host MARGUERITE TOEWS-BAPTISTE: hushed, sincere, can connect any song to a lake. Sound: fiddle, brushed drums, one loon.
1. This is The Thirty-Five. Thirty-five per cent by law, the rest by accident.
2. That was eleven minutes about a canoe. Next, the other side of the canoe.
3. This was recorded in a church in the Annex by four people who are now all professors.
4. We're at thirty-four point six for the week, so stay close. There'll be a fiddle.
5. This artist was born here and left at six months. We're counting it.
6. A dedication now, from Hamilton to Toronto. It just says, "You could visit."
7. A love song about a highway between two places you've only ever driven past.
8. It's fourteen degrees in the studio. A man came about the radiator. He said it was original.
9. There's a loon on that track. The loon is also Canadian. Every bit helps.
10. If you're crossing the Viaduct right now, look south. That's the whole segment. Good night.
- *When snow starts:* It's snowing. I'm putting on the long one.

**BASEMENT 91.4** · *Mind your head.* Host AUNTIE REG (Regina Crooks, 55, Scarborough), broadcasting from under her mother's kitchen. Sound: heavy bass, slow R&B, lovers rock, wood panelling.
1. You're in the basement. Shoes off. I don't care that it's radio.
2. This one's for everybody on the last 510 with their hood up and one earphone in.
3. Big up Regent. Big up Kensington. Big up Parkdale. Liberty Village, I see you. It's not your fault.
4. My mother says turn it down. My mother is also the landlord.
5. No requests. We did requests last week and look what happened.
6. Grey hatchback in the laneway, you're blocking somebody. You know who you are, Andre.
7. The yutes say "ahlie." I say "is it not so." Same thing. Mine has better posture.
8. Carnival's in {days_to_carnival} days. Start the gym or start the excuse.
9. The producer made this at four in the morning on headphones, because of the condo board.
10. Last song. Then one more. Then the big light comes on. Text when you reach.
- *After 02:00:* It's past two. Drive nice. Somebody's mother is asleep and somebody's isn't.

**Procedural traffic, THE ONES** (fill from live density): "{road} is" + slow / slower / "a parking lot, but a pretty one" / "clear. I've checked twice." · "Allow extra time for" + "the couch" / "a film shoot pretending to be Boston" / "somebody's marathon" / "a streetcar, then two more".

**Callbacks** (once each, the day after the mission; this is how the city remembers you)
- M01 THE ONES: The crane on One Bloor is nearly down. The crew thanks whoever brought the coffee. It was stone cold. They were thrilled.
- M04 DUTCHIE: Beer league last night, nothing-nothing. One of the goalies was a car.
- M08 THE ONES: A raccoon has been returned to Trinity Bellwoods. It has asked us not to say which bin.
- M10 THE ONES: The right lane is blocked at Front and Cherry. It's the Hendersons.
- M12 MARGUERITE: A film shot on Bay Street has been shelved for looking too much like Bay Street.
- M13 DUTCHIE: Fella rehearsed the parade again this morning. I went down. I waved.
- M15 MARGUERITE: That was the Jun Villanueva Trio. The bass came home by streetcar.
- M17 AUNTIE REG: Big up the new family on the fourteenth floor. Take the left elevator.

## 9. Street-level text (final copy; 48 lines)
- **Hoarding and notices:** SIDEWALK CLOSED. USE OTHER SIDE. (on both sides) · NOTICE: A CHANGE IS PROPOSED FOR THIS SITE. THE CHANGE IS TALLER. · TEMPORARY CONDITION, 2019– · LANE CLOSED FOR THE SAFETY OF THE CONES · THANK YOU FOR YOUR PATIENCE (sticker underneath: "which patience") · HERITAGE FACADE. MODERN EVERYTHING ELSE. · PUBLIC ART, 2029. IT WILL BE A PANEL. · WE ARE OPEN DURING CONSTRUCTION. PLEASE COME IN. PLEASE. · THIS WALL WAS PAINTED BY LOCAL CHILDREN. THEY ARE NOW IN UNIVERSITY.
- **Condo ads:** LIVE ABOVE IT ALL* (*shadow study on request) · LIVE WHERE YOU USED TO GO · THE FUTURE IS 480 SQ FT · A REFINED COLLECTION OF ROOMS · FROM THE LOW 900s* (*in 2021) · STEPS TO TRANSIT (2031) · YOU DON'T NEED A CLOSET. YOU HAVE THE CITY. · THE CAR WASH RESIDENCES. WHERE THE CAR WASH WAS. · NOW SELLING, pasted over by SOLD OUT, pasted over by NOW RENTING, pasted over by ASK US ANYTHING
- **TTC, spoken or on screens:** We are holding at this station for approximately the word "shortly." · Please move back. There is room at the back. There has always been room at the back. · This car is short turning at Church. There is another streetcar directly behind us. It is also short turning at Church. · The elevator at this station is out of service. The nearest working elevator is at the next station. The next station has no elevator. · Regular service has resumed. The shuttle buses are still looking for you. · 501 QUEEN: 2 MIN, 2 MIN, 2 MIN, 19 MIN · Please do not hold the doors. He is holding the doors.
- **Parking:** (one post, top to bottom) NO PARKING 4–6 PM / 1 HR 8–6 / NO STANDING 7–9 AM / PERMIT ONLY 12:01–7 AM (sticker: "legal today: 40 min") · NO STOPPING ← → ↔ · PAY AND DISPLAY. DISPLAY BROKEN. PAY. · $9 PER HALF HOUR. EVENING RATE BEGINS AFTER YOU LEAVE. · LOT FULL. 3 SPACES. · (cardboard on a lawn chair, no snow anywhere) THIS SPOT IS MINE. I SHOVELLED IT.
- **Shop windows and poles:** CASH ONLY. ATM INSIDE. ATM BROKEN. · YES, WE'RE OPEN. THE DOOR STICKS. · OAT MILK NO LONGER EXTRA. EVERYTHING ELSE IS. · WE MOVED ACROSS THE STREET. WE MOVED BACK. · CLOSING SALE, 11TH YEAR · BEST PATTIES IN THE CITY (3RD PLACE, 1998) · LOST CAT. GREY. FOUND: LIVES IN THE ANNEX NOW. DOESN'T WANT TO TALK ABOUT IT. · ROOM, $1,650. QUIET, CLEAN, EMPLOYED, SMALL. NOT THE ROOM. YOU. · GARAGE BAND SEEKS GARAGE · PATIO OPEN (9 °C, blankets provided, everyone in sunglasses)
- **PATH:** UNION → and, on the same sign, ← UNION · YOU ARE HERE (map dated 2009) · THIS EXIT CLOSES AT 6:00 PM. IT IS 5:45. IT IS CLOSED.
- **Overhead signs on the expressways:** DVP NORTHBOUND MOVING WELL BEYOND STEELES · LAKE SHORE CLOSED SUNDAY FOR RIDE OR RUN. CHECK SHOES. · 401 EXPRESS: IT ISN'T · (radar speed sign) YOUR SPEED {speed}. THANK YOU. THAT IS ALL I CAN DO NOW.

## 10. Loading-screen facts (all true; source in brackets, W = English Wikipedia article)
1. On 5 March 2007 the Gardiner Expressway was closed because ice was falling off the CN Tower. [W Gardiner Expressway]
2. Front Street was the front. The lake came up to it. Almost a kilometre of city has been added since the 1850s. [waterfrontoronto.ca history; cgenarchive.org]
3. Davenport Road is older than the grid. It was a trail along the beach of a lake left by the ice age. Its name in Ojibwe, Gete-Onigaming, means "at the old portage." [W Davenport Road]
4. The Bloor Viaduct was built with a deck for trains in 1918. The trains arrived in 1966. [W Prince Edward Viaduct]
5. There is a second platform under Bay Station. Riders used it for six months in 1966. Film crews have used it since. [W Bay station]
6. Toronto's streetcar rails are 1,495 mm apart, 60 mm wider than standard, so wagons could share them and trains couldn't. [W Toronto-gauge railways]
7. If a streetcar's doors are open, stop two metres behind them. Passing can cost up to $183.25 and three points. [CBC 9.7275025]
8. Toronto had 150 speed cameras. They were banned on 14 November 2025. A city study found drivers got faster at 101 of 104 sites. [CBC 9.7246983; Canadian Press, June 2026]
9. The Toronto Islands were attached to the city until a storm on 13 April 1858. About 600 people live there now, with no cars. The waiting list for a house has 500 names, drawn by lottery. [W Toronto Islands]
10. The ferry to the island airport crosses 121 metres in about 90 seconds. [billybishopairport.com/to-from/ferry]
11. The lighthouse on the Islands was built 7.6 m from the water. The beach kept growing. It's now about 100 m inland. [W Gibraltar Point Lighthouse]
12. The stone tower on King Street with the bearded heads was the tallest building in the British Empire for about thirty years. [W Commerce Court]
13. The gold tower at Front and Bay has 2,500 ounces of real gold in its windows. [W Royal Bank Plaza; Frommer's]
14. City councillors refused the architect of Old City Hall a plaque. He had "EJ LENNOX ARCHITECT AD 1898" carved under the eaves instead. [W Old City Hall (Toronto)]
15. The Princes' Gates are named for two princes. The apostrophe goes after the s. [W Princes' Gates]
16. The light on top of the Canada Life Building is a forecast. Green clear, orange cloud, flashing orange rain, flashing white snow. [W Canada Life Building]
17. Casa Loma has 98 rooms. The city took it for unpaid taxes in 1924. During the war, sonar was built in the stables behind a sign that said it was being repaired. [W Casa Loma]
18. The Winter Garden is a theatre on top of another theatre. The leaves on its ceiling are real. [W Elgin and Winter Garden Theatres]
19. Toronto's raccoon-resistant green bins came with a 31-million-dollar contract. Some raccoons got in anyway. [globalnews.ca 4139886]
20. A raccoon you've trapped must be let go within one kilometre and one day. It's in the regulations. [O. Reg. 665/98, via trapping guides]
21. In July 2015 a dead raccoon lay on Yonge Street for about fourteen hours. People brought candles and a card. Since 2025 he has a plaque. [W Conrad (raccoon); cp24.com 21 Jul 2025]
22. On a street with no sign you can park for three hours. In 2025 the city wrote 139,059 tickets to people who forgot. [getparkking.com 3-hour rule; third-party count]
23. The Don Valley Parkway was designed for 60,000 vehicles a day. It carries about 100,000. [W Don Valley Parkway]
24. At least 35 per cent of the popular music on Canadian commercial radio must be Canadian. [CRTC, Radio Regulations]
25. The PATH has about 30 km of tunnels and 1,200 shops. Its colours are a compass: red south, orange west, blue north, yellow east. [W Path (Toronto)]
26. SkyTower on Yonge topped out in 2026 at 351.8 m, the tallest building in Canada. The CN Tower is 553.3 m, but it isn't a building. [6ixretail.com Mar 2026; W CN Tower]
27. "Spadina" is from ishpadinaa, Ojibwe for a sudden rise in the land. You say it one way for the street and another for the house. [W Spadina Avenue]
28. "Toronto" is from tkaronto, Mohawk for "where there are trees standing in the water." It meant a place near Orillia. [W Name of Toronto]
29. A steamship shaped like a rolling pin was buried near the foot of the city in 1927. Nobody agrees exactly where. [Waterfront Toronto archaeology report 2008; blogTO 2012]
30. Crawford Street crosses a bridge you can't see. The valley was filled in around it with earth from the subway. [W Trinity Bellwoods Park]
31. The World's Biggest Bookstore had been a bowling alley. Now it's condos. [W World's Biggest Bookstore]
32. Maple Leaf Gardens was built in five months and two weeks. Queen Street has been closed at Yonge since May 2023. [W Maple Leaf Gardens; blogTO Dec 2025]
33. On 25 January 2026, 46 cm of snow fell on the airport in a day, a record. Next season there was none to measure by 20 December. [ctvnews.ca 26 Jan 2026; weatherstats.ca]
34. When a new light rail line opened in December 2025, a man raced it on foot. He won by nearly 18 minutes. [CBC 9.7067119]
35. In 1981 a downtown mall tied ribbons on the necks of its sixty sculpted geese. The artist went to court for the geese. He won. [W Flight Stop]
36. Yonge Street was listed as the longest street in the world until about 1999. Then somebody checked. It's about 56 km. [Spacing, Apr 2011; hmdb.org 255001]
37. A legal parking space in Toronto is 5.6 by 2.6 metres. So are some bedrooms. [toronto.ca zoning by-law 200.5.1.10; second sentence is ours]

## 11. Streetcar, bus and station signs
- **Two-line pattern (front):** `501 Queen` / `to Neville Park` · `501 Queen` / `to Humber` (after about 22:00 `to Long Branch`) · `504 King` / `to Broadview Station` or `to Dundas West Station` · `505 Dundas` / `to Broadview Station` or `to Dundas West Station` · `506 Carlton` / `to Main Street Station` or `to High Park` · `509 Harbourfront` / `to Exhibition` or `to Union Station` · `510 Spadina` / `to Union Station` or `to Spadina Station` · `511 Bathurst` / `to Exhibition` or `to Bathurst Station` · `512 St Clair` / `to St Clair Station` (edge of map).
- **Letters and buses:** `501B Queen` / `to York` · `503 Kingston Rd` / `to Dufferin Gate` · `504C King` / `to Distillery (Front & Cherry)` · `29 Dufferin` are buses. Night, with a blue band: `301 Queen` / `Blue Night` / `to Long Branch` or `to Neville Park` · `301B Queen` / `Blue Night` / `to Broadview Station` (bus) · `304 King` / `Blue Night`.
- **Short turns** add S and name the corner: `501S Queen` / `Short Turn` / `Church`. Make about one car in nine a short turn, and never the last one of a bunch.
- **Out of service:** `Sorry` / `Not in Service` is what a city that apologizes would show; use it on every fourth empty bus.
- **Subway entrances on the map** (red and white TTC-style totems, our own mark, not the logo): Line 1, west side, Dupont, Spadina, St George, Museum, Queen's Park, St Patrick, Osgoode, St Andrew, Union; east side, King, Queen, **TMU** (was Dundas), College, Wellesley, Bloor–Yonge, Rosedale; Line 2, west to east, Ossington, Christie, Bathurst, Spadina, St George, Bay, Bloor–Yonge, Sherbourne, Castle Frank, Broadview, Chester.

## 12. Neighbourhoods ("now entering" titles)
- 60 polygons that share corners, no gaps and no overlaps: every one of the 20,037 OSM road nodes on the map falls in exactly one. Edges run along street centrelines, so add hysteresis: show a title after 3 s and 120 m inside, not the same one twice in 4 minutes. Edges at 43.683, −79.435 and −79.345 are the map limit, not the real border. City boundaries here are argued about; these follow common use and residents' association lines, corners within about 50 m **(est.)**.
- The five overlays at the end win over the polygon below them. Title style: station-name capitals, with the tagline small underneath.
- Format: `Name | tagline | lat,lon lat,lon …` (closed ring, clockwise or counter-clockwise).

```
Parkdale | Momos, laundromats, tenants' unions. | 43.6325,-79.4350 43.6374,-79.4350 43.6409,-79.4350 43.6422,-79.4286 43.6389,-79.4274 43.6339,-79.4264 43.6315,-79.4292
Brockton Village | Its own town until 1884. | 43.6409,-79.4350 43.6499,-79.4350 43.6521,-79.4350 43.6526,-79.4326 43.6496,-79.4314 43.6443,-79.4294 43.6422,-79.4286
Liberty Village | One road in. Same road out. | 43.6339,-79.4264 43.6389,-79.4274 43.6414,-79.4150 43.6421,-79.4120 43.6383,-79.4105
Exhibition Place | Princes', plural. | 43.6315,-79.4292 43.6339,-79.4264 43.6383,-79.4105 43.6345,-79.4088 43.6305,-79.4198
Ontario Place | Under construction. See also 1971. | 43.6305,-79.4198 43.6345,-79.4088 43.6325,-79.4080 43.6250,-79.4080 43.6262,-79.4215
West Queen West | Called cool by a magazine in 2014. Recovering. | 43.6389,-79.4274 43.6422,-79.4286 43.6443,-79.4294 43.6469,-79.4198 43.6474,-79.4173 43.6447,-79.4163 43.6414,-79.4150
Little Portugal | Custard tarts until three. Natural wine after. | 43.6443,-79.4294 43.6496,-79.4314 43.6526,-79.4326 43.6544,-79.4227 43.6493,-79.4208 43.6469,-79.4198
Trinity Bellwoods | Park full. Bridge underneath. | 43.6447,-79.4163 43.6474,-79.4173 43.6498,-79.4183 43.6523,-79.4060 43.6472,-79.4040
Niagara | Not that one. | 43.6414,-79.4150 43.6447,-79.4163 43.6472,-79.4040 43.6404,-79.4012 43.6383,-79.4105 43.6421,-79.4120
Little Italy | Espresso, and the Portuguese. | 43.6474,-79.4173 43.6469,-79.4198 43.6493,-79.4208 43.6544,-79.4227 43.6586,-79.4243 43.6599,-79.4175 43.6615,-79.4098 43.6565,-79.4077 43.6523,-79.4060 43.6498,-79.4183
Dufferin Grove | The park has a bread oven. | 43.6521,-79.4350 43.6600,-79.4350 43.6620,-79.4256 43.6586,-79.4243 43.6544,-79.4227 43.6526,-79.4326
Christie Pits | Was a sand pit. Is a toboggan hill. | 43.6586,-79.4243 43.6620,-79.4256 43.6665,-79.4275 43.6666,-79.4196 43.6635,-79.4186 43.6599,-79.4175
Koreatown | Walnut cakes, straight off the machine. | 43.6599,-79.4175 43.6635,-79.4186 43.6666,-79.4196 43.6681,-79.4124 43.6651,-79.4112 43.6615,-79.4098
Seaton Village | The Annex, but quieter about it. | 43.6666,-79.4196 43.6716,-79.4215 43.6732,-79.4144 43.6681,-79.4124
Dovercourt Village | Semi-detached. Fully booked. | 43.6600,-79.4350 43.6692,-79.4350 43.6701,-79.4290 43.6716,-79.4215 43.6666,-79.4196 43.6665,-79.4275 43.6620,-79.4256
Geary Avenue | Auto body, kombucha, drum kits. | 43.6692,-79.4350 43.6743,-79.4350 43.6747,-79.4309 43.6756,-79.4231 43.6716,-79.4215 43.6701,-79.4290
Hillcrest | Where streetcars go to the doctor. | 43.6716,-79.4215 43.6756,-79.4231 43.6767,-79.4158 43.6732,-79.4144
Wychwood | The streetcar barns grow vegetables now. | 43.6743,-79.4350 43.6830,-79.4350 43.6830,-79.4182 43.6767,-79.4158 43.6756,-79.4231 43.6747,-79.4309
Casa Loma | 98 rooms. Offers welcome. | 43.6767,-79.4158 43.6830,-79.4182 43.6830,-79.4000 43.6797,-79.3986 43.6768,-79.4030 43.6774,-79.4081
The Annex | Annexed in 1887. Still brings it up. | 43.6651,-79.4112 43.6681,-79.4124 43.6732,-79.4144 43.6767,-79.4158 43.6774,-79.4081 43.6768,-79.4030 43.6797,-79.3986 43.6747,-79.3966 43.6687,-79.3941 43.6667,-79.4038
Harbord Village | Professors' bicycles. | 43.6565,-79.4077 43.6615,-79.4098 43.6651,-79.4112 43.6667,-79.4038 43.6579,-79.4000 43.6577,-79.4011
U of T | Everyone here is late, smart, or both. | 43.6579,-79.4000 43.6667,-79.4038 43.6687,-79.3941 43.6693,-79.3915 43.6599,-79.3905 43.6592,-79.3935 43.6587,-79.3960
Bay-Cloverhill | Named by a committee. Population: elevators. | 43.6599,-79.3905 43.6693,-79.3915 43.6697,-79.3895 43.6702,-79.3868 43.6614,-79.3831 43.6608,-79.3859 43.6605,-79.3874
Yorkville | Used to be hippies. Now it's their lawyers. | 43.6687,-79.3941 43.6747,-79.3966 43.6729,-79.3878 43.6702,-79.3868 43.6697,-79.3895 43.6693,-79.3915
Summerhill | The liquor store was a train station. | 43.6747,-79.3966 43.6797,-79.3986 43.6830,-79.4000 43.6830,-79.3834 43.6796,-79.3816 43.6770,-79.3895 43.6729,-79.3878
Rosedale | The streets curve so you'll leave. | 43.6729,-79.3878 43.6770,-79.3895 43.6796,-79.3816 43.6830,-79.3834 43.6830,-79.3658 43.6770,-79.3662 43.6702,-79.3602 43.6728,-79.3708 43.6732,-79.3797 43.6735,-79.3840
Church-Wellesley Village | Here before it was a parade. | 43.6614,-79.3831 43.6702,-79.3868 43.6729,-79.3878 43.6735,-79.3840 43.6732,-79.3797 43.6717,-79.3799 43.6663,-79.3783 43.6624,-79.3767 43.6619,-79.3794
St. James Town | Nineteen towers. One good elevator. | 43.6663,-79.3783 43.6717,-79.3799 43.6732,-79.3797 43.6728,-79.3708 43.6682,-79.3696 43.6671,-79.3747
Cabbagetown | They grew cabbages. Now they grow equity. | 43.6612,-79.3722 43.6632,-79.3731 43.6671,-79.3747 43.6682,-79.3696 43.6728,-79.3708 43.6702,-79.3602 43.6655,-79.3577 43.6637,-79.3592 43.6621,-79.3671
Garden District | The garden's under glass. | 43.6532,-79.3758 43.6565,-79.3771 43.6619,-79.3794 43.6624,-79.3767 43.6663,-79.3783 43.6671,-79.3747 43.6632,-79.3731 43.6612,-79.3722 43.6583,-79.3710 43.6571,-79.3746 43.6537,-79.3732
Moss Park | The arena's yours at ten-thirty. | 43.6537,-79.3732 43.6571,-79.3746 43.6583,-79.3710 43.6612,-79.3722 43.6621,-79.3671 43.6556,-79.3645
Regent Park | Rebuilt around the people who stayed. | 43.6556,-79.3645 43.6621,-79.3671 43.6637,-79.3592 43.6574,-79.3565
Corktown | Irish, then overpasses. | 43.6516,-79.3627 43.6556,-79.3645 43.6574,-79.3565 43.6577,-79.3550 43.6563,-79.3532 43.6541,-79.3582 43.6526,-79.3581
Distillery District | Whisky, then ghosts, then weddings. | 43.6482,-79.3616 43.6516,-79.3627 43.6526,-79.3581 43.6498,-79.3568
Canary District | Built for athletes. Still jogs. | 43.6498,-79.3568 43.6526,-79.3581 43.6541,-79.3582 43.6563,-79.3532 43.6562,-79.3512 43.6525,-79.3505
St. Lawrence | Arguing about lunch since 1803. | 43.6453,-79.3765 43.6526,-79.3787 43.6532,-79.3758 43.6537,-79.3732 43.6556,-79.3645 43.6516,-79.3627 43.6482,-79.3616
Financial District | Closed weekends. | 43.6452,-79.3830 43.6508,-79.3866 43.6519,-79.3817 43.6526,-79.3787 43.6453,-79.3765 43.6441,-79.3825
Downtown Yonge | Everything must go. It did. | 43.6519,-79.3817 43.6557,-79.3837 43.6608,-79.3859 43.6614,-79.3831 43.6619,-79.3794 43.6565,-79.3771 43.6532,-79.3758 43.6526,-79.3787
The Ward | First stop for everyone, once. | 43.6508,-79.3866 43.6548,-79.3883 43.6554,-79.3852 43.6605,-79.3874 43.6608,-79.3859 43.6557,-79.3837 43.6519,-79.3817
Hospital Row | Quiet, please. | 43.6543,-79.3914 43.6592,-79.3935 43.6599,-79.3905 43.6605,-79.3874 43.6554,-79.3852 43.6548,-79.3883
Baldwin Village | One street. Every cuisine. | 43.6538,-79.3938 43.6587,-79.3960 43.6592,-79.3935 43.6543,-79.3914
Grange Park | A gallery, an art school, an elephant. | 43.6497,-79.3921 43.6538,-79.3938 43.6543,-79.3914 43.6548,-79.3883 43.6508,-79.3866
Chinatown | Second address. Same soup. | 43.6486,-79.3974 43.6527,-79.3991 43.6577,-79.4011 43.6579,-79.4000 43.6587,-79.3960 43.6538,-79.3938 43.6497,-79.3921 43.6488,-79.3964
Kensington Market | A national historic site. Smells like it. | 43.6523,-79.4060 43.6565,-79.4077 43.6577,-79.4011 43.6527,-79.3991
Alexandra Park | The co-op was here first. | 43.6472,-79.4040 43.6523,-79.4060 43.6527,-79.3991 43.6486,-79.3974
King West | Used to make things. | 43.6404,-79.4012 43.6472,-79.4040 43.6486,-79.3974 43.6488,-79.3964 43.6420,-79.3936
Entertainment District | Mostly theatres and mornings after. | 43.6420,-79.3936 43.6488,-79.3964 43.6497,-79.3921 43.6508,-79.3866 43.6452,-79.3830 43.6441,-79.3825 43.6429,-79.3885
CityPlace | Built in a hurry. Walked by dogs. | 43.6365,-79.3998 43.6404,-79.4012 43.6420,-79.3936 43.6429,-79.3885 43.6398,-79.3869 43.6385,-79.3922
Fort York | Last attacked 1813. Next: the condo board. | 43.6345,-79.4088 43.6383,-79.4105 43.6404,-79.4012 43.6365,-79.3998
South Core | Named by nobody. Lived in by your cousin. | 43.6398,-79.3869 43.6429,-79.3885 43.6441,-79.3825 43.6453,-79.3765 43.6432,-79.3752
Harbourfront | The lake's right there. Keep looking. | 43.6325,-79.4070 43.6325,-79.4080 43.6345,-79.4088 43.6365,-79.3998 43.6385,-79.3922 43.6398,-79.3869 43.6432,-79.3752 43.6385,-79.3730 43.6390,-79.3800 43.6325,-79.3950
East Bayfront | Smells of sugar. It's the refinery. | 43.6385,-79.3730 43.6432,-79.3752 43.6453,-79.3765 43.6482,-79.3616 43.6498,-79.3568 43.6490,-79.3565 43.6480,-79.3592 43.6440,-79.3615
Ookwemin Minising | Place of the black cherry trees. The city's newest island. | 43.6460,-79.3595 43.6480,-79.3592 43.6490,-79.3565 43.6500,-79.3505 43.6480,-79.3482 43.6450,-79.3520 43.6440,-79.3565
Port Lands | Concrete, film studios, herons. | 43.6340,-79.3580 43.6440,-79.3565 43.6450,-79.3520 43.6480,-79.3482 43.6500,-79.3505 43.6508,-79.3492 43.6513,-79.3462 43.6519,-79.3450 43.6340,-79.3450
Lower Don | The river moved. The parkway didn't. | 43.6490,-79.3565 43.6498,-79.3568 43.6525,-79.3505 43.6562,-79.3512 43.6563,-79.3532 43.6577,-79.3550 43.6574,-79.3565 43.6637,-79.3592 43.6655,-79.3577 43.6702,-79.3602 43.6770,-79.3662 43.6830,-79.3658 43.6830,-79.3612 43.6756,-79.3606 43.6679,-79.3560 43.6662,-79.3553 43.6619,-79.3530 43.6582,-79.3528 43.6568,-79.3503 43.6513,-79.3462 43.6508,-79.3492 43.6500,-79.3505
Riverside | Not Leslieville. | 43.6513,-79.3462 43.6568,-79.3503 43.6582,-79.3528 43.6619,-79.3530 43.6638,-79.3450 43.6519,-79.3450
East Chinatown | The other gate. | 43.6619,-79.3530 43.6662,-79.3553 43.6679,-79.3560 43.6690,-79.3450 43.6638,-79.3450
Riverdale | Best sunset in the city, over the parkway. | 43.6679,-79.3560 43.6756,-79.3606 43.6780,-79.3450 43.6690,-79.3450
The Danforth | It's "the." Always "the." | 43.6756,-79.3606 43.6830,-79.3612 43.6830,-79.3450 43.6780,-79.3450
Toronto Islands | No cars. Especially not this one. | 43.6325,-79.4080 43.6325,-79.4070 43.6325,-79.3950 43.6300,-79.3870 43.6290,-79.3700 43.6250,-79.3700 43.6250,-79.4080
# overlays, priority 2
Queen's Park | Question period, daily. | 43.6600,-79.3906 43.6612,-79.3895 43.6640,-79.3900 43.6664,-79.3918 43.6669,-79.3935 43.6655,-79.3943 43.6628,-79.3933 43.6610,-79.3920
Queen West | Fabric shops, then everything else. | 43.6482,-79.3961 43.6502,-79.3863 43.6514,-79.3869 43.6494,-79.3967
Ossington | Auto shops, then wine, then wine. | 43.6443,-79.4179 43.6440,-79.4197 43.6492,-79.4217 43.6495,-79.4199
Mirvish Village | Formerly Honest. | 43.6638,-79.4107 43.6651,-79.4112 43.6648,-79.4130 43.6634,-79.4124
Graffiti Alley | Your garage is behind this. | 43.6469,-79.4013 43.6476,-79.4015 43.6485,-79.3971 43.6479,-79.3968
```

## 13. How people here talk

### House style for any extra line
1. The city is the butt of the joke, never the person. Somebody is kind by the end.
2. Underreact. Big event, short sentence. Nobody laughs at their own joke, except Pri.
3. A corner, a number or a year beats an adjective.
4. One joke per line, then stop. If two jokes fit, the second is the next line.
5. No accent is ever spelled out phonetically. Bev has been here fifty-two years: it's in her rhythm, not her spelling.
6. Bev never explains the joke, the player never answers, and nobody says "Toronto" out loud unless they're from somewhere else.
7. Canadian spelling: neighbourhood, colour, centre, storey, grey, cheque, licence (noun), license (verb), curb, tire, -ize.
8. Kilometres, km/h and Celsius outdoors. Feet and pounds for people, square feet for apartments, Fahrenheit for ovens. That is how it really works.

### Words
| Say | Not | Note |
|---|---|---|
| streetcar; "the 501", "the Queen car" (over 60) | tram, trolley | It *short turns*. You *get off at*, never *alight* |
| the TTC, the subway, Line 1 ("the Yonge line", over 50) | metro, underground, yellow line | Fare by *tapping*. *Transfer* survives for the paper one |
| the Gardiner, the DVP, the 401 ("the Parkway", over 60) | freeway, interstate, "take 401" | Always with *the* |
| Queen and Bathurst | the intersection of… | Corners are places. Yonge splits east from west |
| north, up | uptown (that's a real place further up) | Local north is up Yonge, about 17° west of true north |
| the Island | the Toronto Islands | Singular, whichever one |
| the Ex; the Dome; Dundas Square (older) | the full official names in speech | Signs say Sankofa Square and TMU |
| the lake | the water, the bay | It's always south. That's the compass |
| lineup, washroom, toque, runners, hydro (electricity) | queue, restroom, beanie, sneakers, power bill | |
| cottage | cabin, lake house | You *go up to* it, on a Friday, slowly |
| loonie, toonie, double-double, two-four, the LCBO | | A two-four is 24 beers, and in May also a long weekend |
| couch; chesterfield (over 70) | | Hence M10 |
| parking garage | parkade | *Parkade* is from out west |
| klicks, or just "K" | miles | |
| keener, pencil crayon, eavestrough, zed | | All real, all daily |
| sorry | | Means hello, excuse me, you're in my way, and occasionally sorry |
| "I'm just at Yonge" | | They are in Etobicoke |

### Young Toronto slang (BASEMENT 91.4 and teenagers only, at most one per line)
ahlie (isn't that so) · styll (softener at the end of a sentence) · bare (a lot of) · mans (I, or we) · ends (your area) · from time (for ages) · two-twos (next thing you know) · a next (another) · reach (come, arrive) · waste yute (a useless person; affectionate only between friends) · nize it (stop talking) · say less (understood). It grew out of Jamaican, Trinidadian, Somali and Arabic speech in places like Regent Park, Rexdale and Scarborough. It is a dialect, not a costume: never in Bev's, Gord's or a realtor's mouth for a laugh.

### Do not
- "Aboot." "Eh" more than once in the whole game (Gord may have it). Mounties, igloos, moose, beavers, maple syrup.
- "The 6ix" or "T-Dot" from a sincere adult. On a condo ad or a tourist's sweater, yes.
- "Princess Gates", "Yonge Street, the longest street in the world" (unless someone corrects it), "New York but cleaner".
- Homelessness, addiction, shelters or hospital patients as scenery or as jokes. An accent as the joke. Real politicians, athletes, musicians or brands by name: say "the coffee place", "the arena", "the grocery store".
- Bagged milk is fine, once.

### Pronunciation for voice work
Toronto tuh-RON-oh, the second *t* gone; in a hurry, TRON-oh · Yonge YUNG · Spadina spuh-DYE-nuh, but the museum spuh-DEE-nuh · Bathurst BATH-erst · Dufferin DUFF-er-in · Strachan STRAWN · Queens Quay KEY · Eireann Quay AIR-in KEY · Roncesvalles RON-sess-vales, or "Roncy" · Etobicoke eh-TOE-bih-coe, silent *k* · Balmuto bal-MYOO-toe (est.) · Augusta uh-GUS-ta · Dovercourt as written · Bremner BREM-ner · Mimico MIM-ih-coe · Ookwemin Minising oh-KWEH-min MIN-ih-sing (est., check with the city's own recording) · Biidaasige BEE-dah-sih-geh (est., same).

## 14. Sources, and what is not certain
- **Map data:** OpenStreetMap extract in `.cache/raw/osm` (ODbL, credit OpenStreetMap contributors). All corners, lengths, radii, one-ways, limits and public art positions come from it. Every mission leg, race and showcase route was solved on that road graph.
- **State of the city:** stevemunro.ca (service changes of 1 Nov and 20 Dec 2026), CBC, CP24, CTV, Canadian Press, blogTO (Dec 2025, Queen St), Metrolinx boards (Nov 2025, Jun 2026), toronto.ca (winter 2026–27, zoning by-law), waterfrontoronto.ca, 6ix Retail (Mar 2026), porsche.com (GT3 RS sizes, radiator, load). Landmark facts are mostly single-source from English Wikipedia, read on 22 December 2026.
- **The shared web search budget ran out** before these could be checked: the exact reopening date of Queen St; the current state of the Honest Ed's Alley shops; which of the public art pieces are behind winter fencing.
- **Estimated, tune in the game:** medal times (from average speeds, not driven), tire grip on snow and wet rail, coffee cooling, load weights, drift and jump thresholds, terrain grades, speed-trap targets, ferry, airport train and turboprop timing, runway 26 threshold near 43.6294,-79.3890.
- **Estimated positions:** C31, C53, C54, the couch on the Gardiner shoulder, the Avenue Rd underpass trap, all built ramps (they sit on the road, the ramp itself goes on the nearest lot).
- **Invented:** every character, shop, station, app, ad and condo name; the regulars' addresses; arena schedules; the mas camp on Bathurst; the lost-and-found clerk. The Half House, Cube House and St. James Town are people's homes or workplaces: keep the camera outside and the jokes on the buildings.
- **Destination signs:** the 501B, 503, 504C, 301B and short-turn wording is from the TTC's own late-2026 list, and the 501, 301 and 504 ends are from its service summary. The rest is the usual wording, not checked against the list.
- **Reference photos:** none needed, none kept.
