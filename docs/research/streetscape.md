# Streetscape of downtown Toronto: build dossier

Area: Dufferin St to Broadview Ave, Lake Ontario to Bloor / Davenport. Compiled 2026-12-22. 50 reference photos in `.cache/refs/streetscape/` (index: section 12). Contents: 1 rules, 2 kit of parts, 3 E-W streets, 4 N-S streets, 5 districts, 6 expressways and underpasses, 7 surfaces, 8 light / season / night, 9 skyline and CN Tower sight-lines, 10 test viewpoints, 11 tables, 12 photos, 13 sources, 14 not verified. For one street read its entry in 3-5 **plus** its rows in tables A (cross-section), B (lamps, wires, trees, night colour) and C (façades, shops, parking, people).
## 0. Conventions and evidence
- Metres, degrees, true headings clockwise from north. `L / R` = north / south side of an E-W street, west / east side of a N-S street. Offsets such as `-6.3` are from the street centreline, minus = north or west.
- **[G]** measured by script on City of Toronto GIS vectors (road edge, sidewalk, parcel, building, pole, tree layers), medians per section. **[O]** measured on the City's 2025 orthophoto (8 cm pixels, +/-0.15 m). **[N]** City 2020 night aerial. **[P]** seen in a photo. **[S]** City standard drawing or plan: design intent, older fabric may still stand. **[M]** OpenStreetMap extract of 2026-12-22 (already in `.cache/raw/osm`). **[T]** City turning-movement counts 2012-2026. **(est.)** my judgement, not measured.
- Hex values are sRGB. "Albedo" = recommended material base colour in linear light; "as photographed" = pixel value in a daylight photo, for checking the final graded image, never as an albedo.
## 1. Fifteen rules that make a street read as Toronto
1. **The grid is rotated.** E-W streets bear 73.7 / 253.7, N-S streets 343.6 / 163.6 (all +/-1). The sun sets exactly down the E-W streets around Feb 17 and Oct 23, rises along them around Apr 20 and Aug 22. Exceptions: Front St E bends (westbound 251 at Parliament, 244 at Jarvis, 232-236 near Yonge); King St E runs 48-51 east of Parliament; Dundas W runs 92 west of Ossington; University 337 south of Queen; Lake Shore + Gardiner bear 55 between York and Yonge; Queens Quay W bears 54 at Dan Leckie Way and 73 at Rees; Dundas E bridge 261 and Gerrard bridge 249 westbound.
2. **One module everywhere:** right-of-way 20.1 (66 ft), kerb to kerb 12.9-13.0 on streetcar main streets, 14.1-14.7 on N-S arterials, 6.5-7.4 on residential streets. Sidewalk 3.2-3.9 on main streets, 1.5-1.9 on side streets. [G]
3. **A main street is a streetcar street:** four lanes, two tracks in the two centre lanes on a 5.7-6.0 wide pale concrete slab, darker asphalt in the kerb lanes. The two-tone road is the strongest single Toronto cue. [O]
4. **Low brick in front, towers behind.** Street wall 10-14 m (3 storeys, flat cornice or mansard) on lots 5-7 m wide; 100-300 m glass towers stand 50-600 m behind it. No height transition.
5. **Overhead clutter:** span wires every 25-30 m on every streetcar street, wood hydro poles 12-14 m tall with 4-5 crossarms west of Spadina, web of ~20 wires over each track junction. The financial core, Bloor and University have none.
6. **Traffic signals are yellow** (housing and backboard), on horizontal arms from far-side poles; street-name blades are blue #015BDE with white letters. On Yonge around Gerrard the arms are painted red-orange. [P]
7. **Main streets are nearly treeless, side streets are tunnels.** 0-3 small honey locusts (8-14 m tall) per 100 m of main street, both sides together; 11-13 trees per 100 m, 14-23 m tall, on Annex / Cabbagetown streets, canopy covering 60-80 % of the street seen from above. [G][O]
8. **The CN Tower is usually off to the side.** It closes the axis of McCaul St and Duncan St, not of Queen, King, University, Bay or Yonge (section 9). Never cheat it onto those axes.
9. **Concrete, not stone.** Broom-finished grey sidewalk in 1.2-1.6 m bays, a 0.8-1.2 m band of small reddish-brown or grey pavers next to the kerb. Real stone only on Bloor between Avenue and Church, Queens Quay south side, Front at Union, University edges.
10. **Tired asphalt:** transverse cracks every 5-8 m, sealed black lines on the expressways, rectangular utility cuts, alligator cracking at stops, crumbling asphalt edge along the track slab.
11. **Night is orange plus greenish-white, not LED white.** Citywide stock in April 2026: 64 % high-pressure sodium (~2,000-2,100 K), 19 % metal-halide acorns, 9 % LED.
12. **Flat along E-W, rising to the north.** Ground 75.8 m at the lake, 79.8 at Front, 87.8 at Queen, 100 at College, 115 at Bloor (Bay St line): about 1.2 % average, no steep street except the climb at Davenport (121 m at Bathurst) and the ramps under the rail corridor.
13. **Vehicles:** ~85 % black / grey / white / silver cars, large share of SUVs; orange-green Beck taxis; 30.2 x 2.54 m red-white-black Flexity streetcars; red-white TTC buses; green-white GO trains; Bike Share docks.
14. **Yellow hydrants**, black or grey litter bins, ring-and-post bike stands, orange-and-black construction barrels at almost every second block, 2-5 tower cranes in any long view. [P]
15. **Speeds:** 40 km/h on nearly all main streets, 30 on side streets and on Church, 50 on Avenue Rd, Harbour, north Parliament, 60 on Lake Shore W, 90 on the Gardiner and Don Valley Parkway (DVP). [M]
## 2. Kit of parts
### 2.1 Cross-section templates (N or W edge first)

| Template | Order and widths |
|---|---|
| Streetcar main street, 20.1 | walk 3.6, kerb lane 3.4 (parking off-peak), track lane 3.1, track lane 3.1, kerb lane 3.4, walk 3.6 |
| N-S arterial, 20.1 | walk 2.4-2.8, four lanes of 3.5, walk 2.4-2.8, buildings 1-3 m behind the walk |
| Bloor with bike lanes, 20.1 | walk 4.0, bike 1.8, lane 3.2, lane 3.3 (or left-turn 2.9), parking bay or buffer, bike 1.8, walk 3.8 |
| One-way pair (Richmond, Adelaide), 20.1 | walk 3.3-4.0, cycle track 2.0-2.3 on the **north** side, separator 0.7, three lanes of 3.3-3.5, walk 3.3-4.0 |
| Spadina, 40.1 | walk 5-7, lay-by parking 2.3, two lanes of 3.6-3.8, streetcar reserve 7.5 incl. kerbs, two lanes, parking 2.3, walk 5-6 |
| University (Queen), 55.7 | walk 5.2, cycle track 1.8, hatched buffer or parking 4.0, two lanes of 3.4, planted median 13.5, mirror image |
| Queens Quay W (Rees), 27-31 | walk 4.7, WB lane 3.3, EB lane 3.3, streetcar slab 5.5-6.7, tree strip 2.4, trail 3.3-4.5, granite promenade 5-7 |
| Residential one-way, 20.1 | house, garden 7-9, walk 1.6, parking 2.1 + lane 4.7, walk 1.6, garden 7-9, house |
| Gardiner deck | 31.4-33.0 outside to outside: 3 + 3 lanes of 3.5-4.2, median barrier 0.6, shoulders 0.5 (Rees) to 2.2 (Strachan) |
### 2.2 Streetcar track [O]
- Gauge 1.495; track centres 3.12-3.16 apart; slab 5.7-6.0 wide, edge 0.5-0.7 outside the outer rail; joints across the slab every ~5 m (est.). Rail head 60-70 mm wide (est.), polished #C9CBCC on top, rust-brown flangeway stain 0.2-0.4 wide each side.
- Slab: linear albedo 0.25 (0.22-0.28), about #8B867E, going ochre #8B7866-#998A7C beside the rails. It is 1.2-1.4 times brighter than the asphalt on College, Dundas and Spadina, about 1.15 on Queen W, almost equal on King (1.02-1.07).
- Asphalt beside it is patched and crumbling for 0.1-0.3; white lane line 0.2-0.3 outside the slab edge; single solid yellow line between the tracks.
- **Where rails lie [M]** (else none): double on Queen Dufferin-York and Church-Broadview (**no rails York to Church**, Ontario Line closure), King, Dundas, College, Carlton, Spadina up to the tunnel mouth at 43.6657,-79.4032, Bathurst, Queens Quay W up to the tunnel mouth at Bay (43.6409,-79.3775), Fleet, Dufferin S of Queen, Shaw King-Queen, Ossington Dundas-College, McCaul, Church King-Carlton, Parliament King-Carlton, Bay Dundas-College (diversions only), Sumach, Cherry, Broadview, Gerrard E of Parliament, York Adelaide-Queen. Single: Adelaide EB Charlotte-Church, Richmond WB Church-York, Wellington WB Church-York, York NB Wellington-Adelaide, Charlotte SB, Church SB King-Wellington.
- Overhead: contact wire 5.5 above rail, one per track, on cross-span wires between side poles every 25-30 m; reserve sections (Spadina, Queens Quay) use centre poles 5.8 m high or cantilevers every ~30 m; a two-track reserve needs 7.2 clear width. [S]
### 2.3 Paint [O][P]
- Lane dash 3.1 long at 9.0 pitch, 0.10 wide. Bike-lane line 0.15-0.20. Stop bar ~0.6 deep (est.). Ladder crosswalk: bars 0.65 wide at 1.3 pitch, 3-5 long, often between two thin transverse lines. Bike crossing beside it: 2 m wide, dashed edges, white chevrons.
- Yellow: single solid centre line on Church, Yonge, Queen; double solid on 4-lane arterials without tracks; Jarvis has **two pairs of dashed yellow lines** around its reversible centre lane.
- Red transit paint: Bathurst track lanes between Bloor and the rail bridge (since Dec 2025), College approaches at Spadina, 5 m blocks with white diamonds where Spadina and Queens Quay tram tracks meet a crosswalk, 3.0 m eastbound lane on Queen E at Broadview. It weathers to dusty coral, never fire-engine red: albedo ~(0.31, 0.12, 0.11) linear = #98615F; fresher (Queens Quay blocks, measured in sun) ~(0.36, 0.09, 0.08) = #A35B50.
- Green paint: only at conflict points and bus stops of cycle tracks (blocks 2-6 m long). Slate-blue stop boxes on the Queens Quay trail, albedo (0.08, 0.13, 0.20) = #4E647C.
- Wear: ladder bars and dashes lose 20-50 % in the wheel tracks by late winter and are repainted May-September (est.). Fresh bars 0.60, average 0.50, worn 0.30-0.40 linear.
### 2.4 Kerb, walk, furnishing band
- Kerb: cast concrete, 200 wide on top, ~150 high (est.), dropped at corners; many streets show a 300 mm concrete gutter. Granite kerb only on Queens Quay, Yorkville Ave and the Mink Mile (last one est.). Corner radius 4-6 on old main streets, 8-10 on arterials (est.).
- Sidewalk [S]: broom-finished concrete, trowelled joints or saw cuts in 1.2-1.6 m bays; on walks of 3 m or more an extra longitudinal joint 1.5 from the kerb. Albedo 0.32 (0.28-0.36) = #9E9A92, new pours 0.40-0.45. Cold asphalt patches (0.3-1.5 m) every 25-40 m (est.), gum spots, utility handwells: ~7 lids per 100 m of street, both sides [O, 12 crops].
- Furnishing band [S], codes used in table B: **c1** 200 mm kerb, two rows of 200x200 concrete pavers (60 % "Yorktown" red-brown, 40 % "Russet" brown), 200 mm retainer = 0.8 total; **c3** same with six rows = 1.2 (+0.4); **c13** c1 or c3; **c12** with metal inlays; **c15** plain grey concrete rows; **g24** pink-grey "Huron Rose" granite; **g13** charcoal granite (King, Wellington, Bay core); **gE** Espanola grey granite (Front); **gM** full-width flamed granite slabs 200 / 350 / 500 x 1,290 mm (Bloor Avenue-Church); **s3** natural grey with charcoal / Huron Rose granite every fifth paver and slate-green edge (Queen W Spadina-University, John); **s8-s10** Spadina: slate-green, buff and terra-cotta wedges S of Queen, buff / red checkerboard with slate-green borders Queen-College, slate-green N of College; **s1-s2** University: 1.2 m Huron Rose edges + grey; **s34-36, s40** Bremner and Fort York greys; **s49** King W grey / slate-green; **s66** The Well; **b7** Riverside; **YV** Yorkville brick-and-granite; **QQ** granite mosaic; **verge** grass or paved boulevard; **plain** concrete only.
- Tactile plates at corners: rust-brown cast iron (Jarvis, Bay, Front) or yellow plastic (King stops, newer corners). [P]
- Tree pit: 1.2 x 1.2 opening in the band, trunk 9-18 cm diameter, black guard or none; University and Yorkville use 0.46-0.90 high planters.
### 2.5 Street lamps (codes of table B)
| Code | Shape, colour | Light height | Where |
|---|---|---|---|
| A / Ag | acorn glass on curved aluminium arm, round grey concrete pole; g = plus 5.56 m globe for the walk | 8.2 | default downtown |
| C | cobra head on short or long arm, concrete or wood pole | 8.2 | older main streets, side streets |
| B | aluminium oval pole 228 x 177 mm, 1.82 m arm, flat head | 11.9 | all of Bloor and Danforth, viaduct |
| F | matte-black steel tube, black arm and head | 7.6-9.4 | King, Wellington, Richmond, Adelaide core, Bay S, York |
| V | black Victorian post, hanging lantern + 4.8 m ped post, flower baskets | 6.7 | St Lawrence, King E, Church S, Esplanade, Yonge S of Richmond |
| S | dark green 12-sided pole with 1.4 m white "wave" blade on top | 8.2 | Spadina |
| U | acorn on ornate scroll arm | 8.2 | University, Queen's Park |
| R | blue-green curved mast + 3.8 m globe | 9.1 | Railway Lands: Front W, Fort York Blvd, Bremner, Fleet, Lake Shore W |
| Q / W | taupe or grey-metal modern mast | 7.0 | Queens Quay W / Harbour St, Bay, York, Yonge S of Lake Shore |
| D | black pole, flat black disc head | ~8 (est.) | Yonge, Queen to Gerrard |
| Y | royal-blue octagonal post, one 500 mm white globe (five on corners), pink baskets | 4.3-4.8 | Yorkville, Cumberland |
| K | concrete pole, black scroll arm, black bell shade | ~8 (est.) | Church St Village |
| G | dark-green lantern on utility poles | 3.7 | Cabbagetown shopping streets |
| X | taupe-green decorative mast | 8.2 | Bathurst, Lake Shore to Herrick |
| L | black bishop's crook | 6.9 | Liberty Village |
| P | black cast-iron post, single white globe, **both** sides | ~3 | Palmerston Blvd |

Spacing: 25-32 m on both sides, opposite each other, on streetcar streets; ~60 m staggered on Bloor and in the Church Village; 24-30 m on one side only on residential streets, mounted on wood poles. [G]
### 2.6 Poles and wires (class column of table B)
0 = none (Bloor, University, Bay core, Yorkville, Distillery). 1 = streetcar contact and span wires only. 2 = streetcar plus hydro / telecom on one side. 3 = dense: wood poles both sides, 4-5 crossarms, transformers, 4-6 cable bundle at 6-8 m, drops to every house. Wood poles 12-14 m, base 0.35 m, #6B5B4B weathered (est.), covered with posters and staples to 2 m; concrete poles 9-10 m, light grey.
### 2.7 Signals, signs, furniture
- Signal: 3-lens yellow head on yellow backboard, bottom ~5 m above road, two far-side heads per approach (one on a 4-6 m arm, one near the far-left pole); pedestrian heads with orange countdown digits; transit head with white bars at reserve crossings. Signals every ~200 m on E-W streets, ~150 m on N-S streets [M].
- Mid-block pedestrian crossover: yellow overhead sign with black X on a span wire, flashing amber (King E, Corktown). [P]
- Signs: white rectangular MAXIMUM 40 plate; no-stopping plates stacked 2-4 high on every pole; older side-street name plates are white with raised black letters and an acorn finial (est.); green round "P" municipal parking sign; BIA banners on every second lamp pole.
- Catch basins every 45-70 m along each kerb (2.5-4.5 per 100 m of street, both kerbs; 5-8 on Spadina and University); roadway lids ~3 per 100 m, 0.6-0.8 diameter, set in 1.0 x 1.0 asphalt patches [G][O].
- Transit stop: red-and-white cylinder pole 3 m or glass shelter of 1.5 m modules; platforms on King: 0.15 high, yellow edge, 30 m long (est.).
### 2.8 Lot rhythm: widths of the shopfronts and houses [G, City parcels]
Median (10th-90th percentile) frontage: Queen W Ossington-Bathurst 5.1 (3.9-12.8); Queen W Bathurst-Spadina 6.5 (4.6-12.2); Dundas W 5.9 (4.5-17); Koreatown 5.9 (4.6-14); Annex Bloor 6.6 (4.7-17); College Little Italy 6.8 (5.7-19); Spadina Chinatown 5.5 (4.6-15); Ossington 5.5 (4.5-15); Parliament 5.9 (4.7-20); Kensington Ave 5.3 (3.5-7.1); Yonge Dundas-College 7.9 (4.5-19); Church Village 9.7 (5-49); King E 13 (6-48); Bay core 37 (13-71); King W core 60 (35-100). Houses: Annex 7.3 (5-10), Palmerston 10.5 (7.8-13.6), Cabbagetown 5.3-5.7 (4.4-12).

## 3. East-west streets
Read each entry with its rows in tables A-C. "IDs" = the 3-5 things a Torontonian recognises at once.

- **Queen St W** (Dufferin-Yonge, 501 streetcar, 40 km/h; photos queen-w-*). *Road:* kerbs at -6.3 / +6.5; kerb lanes 3.3-3.5 (parked off-peak; May-October patios 1.3-1.8 deep behind blue #1E6198 barriers), track lanes 3.0-3.2, no median, no bike lane. Closed Bay to Victoria (-79.3817 to -79.3781) for the Ontario Line station [M]: decide between hoardings and the open street. *IDs:* (1) red Flexity on the pale slab between 3-storey red-brick Victorian rows with white trim, mansards and window air-conditioners; (2) the densest wire web of the city at Shaw (43.6447,-79.4163), Bathurst and Spadina, with leaning wood poles; (3) full-height murals and painted brick west of Bathurst; (4) stone-and-iron gates of Trinity Bellwoods Park at Strachan (43.6453,-79.4132); (5) the eastward finale: Osgoode Hall lawn and iron fence (43.6521,-79.3855), the two curved City Hall towers (43.6536,-79.3839), Old City Hall clock tower (43.6523,-79.3817).
- **Queen St E** (Yonge-Broadview; 501/503). *Road:* same module, more parking, weaker walls: 21-22 % of mapped shop units between Jarvis and the Don are vacant [M]. Red 3.0 m eastbound track lane at Broadview. *IDs:* Metropolitan United Church lawn (43.6538,-79.3767); Moss Park Armoury (43.6547,-79.3728) facing tan 15-storey 1960s slabs; dark-brown 3-storey brick covered in graffiti at Sherbourne; steel-truss Don bridge (43.6579,-79.3543); the red Romanesque Broadview Hotel with its corner turret (43.6591,-79.3501).
- **King St W** (504; photos king-w-*). *Road:* four lanes; from Bathurst to Jarvis (2.6 km, 18 signals) it is the transit priority corridor: private cars must turn right at each signal, taxis may go through 22:00-05:00, so the track lanes look empty and the kerb lanes hold stop zones (yellow tactile edge, white flex posts), round black planters, taxi bays and patios (one measured 2.0 x 14 m). Track slab almost as dark as the asphalt. *IDs:* (1) University-Yonge canyon, towers 120-300 m on both sides: black TD Centre, white First Canadian Place (298 m), red-granite Scotia Plaza (275 m), silver steel Commerce Court West (239 m) beside its 1931 limestone tower, flags on stone banks; (2) theatre block at John-Simcoe: Royal Alexandra (43.6474,-79.3876), Princess of Wales, faceted blue-grey glass bowl of Roy Thomson Hall (43.6466,-79.3864); (3) King-Spadina 5-8 storey red and buff brick lofts under glass condos; (4) the 1888 rock-faced limestone rail underpass at Atlantic (43.6405,-79.4196); (5) the sun on the road axis, Oct 18-23 and Feb 17-22.
- **King St E** (504; photo king-e-corktown-snow-504). *Road:* free traffic east of Jarvis, one pale 6 m slab, dark kerb lanes; from Parliament St it leaves the grid and runs 48-51 (north-east) up to the Don bridge. Black Victorian lanterns. *IDs:* green copper spire of St James Cathedral (43.6505,-79.3740, 92.9 m); 4-6 storey warehouse blocks with furniture showrooms (Jarvis-Parliament); Corktown's 2-3 storey houses-with-shops, magenta muffler shop, yellow X crossover; Richmond / Adelaide flyover ramps overhead at 43.6551,-79.3592; dark brick mid-rises at River.
- **Dundas St W** (505). *Road:* 12.8-13.0; Chinatown north lane 3.3-3.9, slab, south lane + parking 3.0; strongest slab contrast (1.4:1). West of Ossington it runs 92 / 272, 18 degrees off the grid, and it jogs at Bathurst and between Yonge and Church, so views close quickly. *IDs:* (1) Chinatown at Spadina (43.6529,-79.3980): vertical red / yellow / white Chinese signs up to three storeys high, produce boxes on the walk, wet pavement; (2) long glass-and-timber visor of the Art Gallery of Ontario at McCaul (43.6536,-79.3925), stepped 52 Division beside it; (3) low 2-storey Little Portugal, 10 m wall, stucco and angel brick, west of Bathurst; (4) the jump to towers from University Ave on: glass 488 University on the north-west corner (55 storeys, ~207 m, est.), 60 m office wall on the north side Bay-Yonge.
- **Dundas St E** (505). *Road:* four lanes to Sackville, then two lanes + cycle tracks (white posts) over the Don. *IDs:* LED screens of Yonge-Dundas behind you; Imperial Pub red neon (photo); brick rows and shelters at Sherbourne; Regent Park: new 10-29 storey dark-red-brick and white-panel blocks with young staked trees, 505 slab running between them (43.6612,-79.3582); slim bridge over the Don Valley, heading 261 westbound with the skyline on the left.
- **College St** (506). *Road:* ROW widens to 30 m between Bathurst and Beverley. Little Italy (Ossington-Bathurst): slab +/-3.1, patios in both kerb lanes, sharrows. Bathurst-Spadina: north cycle track 2.4 with 0.7 concrete buffer, south lane 2.8, south track 2.2. Spadina-University: four lanes + ~1.8 kerb-separated tracks. *IDs:* Little Italy patios and BIA lamps; fire-hall clock tower at Bellevue (43.6571,-79.4045); floodlit temple-front bank at Bathurst (photo); wide University of Toronto edge with 12-17 m trees; art-deco limestone College Park at Yonge (43.6606,-79.3835).
- **Carlton St** (506). *Road:* 16.5 wide to Jarvis with bike lanes, then 14.7; tracks swing in S-curves at Yonge and Parliament. *IDs:* yellow-brick Maple Leaf Gardens with domed roof (43.6622,-79.3803); Victorian glass palm house of Allan Gardens (43.6617,-79.3749); red hardware shop and segmental-arched brick at Parliament (photo); green Cabbagetown lanterns.
- **Bloor St W** (no streetcar, no wires, tall silver poles every ~60 m per side, kerb-separated bike lanes throughout). *Road:* Annex bike 1.8, WB 3.2, EB 3.3-4.5, bike 1.8-2.6; Koreatown north bike 1.45 (green at conflicts), WB 3.4, left-turn 2.9, EB 3.3, south bike 1.5; Mink Mile two or three lanes, bikes 1.5-1.8 behind low concrete kerbs with posts. The bike lanes are still in place (Nov 2026). *IDs, west to east:* **Koreatown** (Christie-Bathurst): 2-storey white glazed-brick strips, Korean + English box signs 3-4 per 10 m, Christie Pits bowl to the north-west; **Mirvish Village** (Bathurst, 43.6651,-79.4112): grey 26-storey rental towers over a brick base; **Annex** (Bathurst-Spadina): 3-storey painted Victorian shops, pubs, kebabs, students; **Royal Ontario Museum** (43.6677,-79.3947): aluminium-and-glass Crystal shards over the sidewalk; **Mink Mile** (Avenue-Yonge): full-width granite walk, one row of London planes in raised rings, flagship glass fronts, then the two towers at Yonge: One Bloor West (formerly The One, 309 m, 85 storeys, south-west corner, 43.6699,-79.3869) and One Bloor East (258 m, curved white balconies, south-east corner).
- **Bloor St E.** *Road:* north bike 2.0 + hatched 1.5, lanes 3.6 / 3.7, parking 2.3 and bike 1.8 on the south; 5 lanes near the viaduct. *IDs:* concrete former Hudson's Bay Centre slab and the 258 m One Bloor East condo at Yonge; limestone Manulife offices behind a formal lawn and iron fence, Church-Jarvis; the north side drops into the Rosedale Valley ravine east of Sherbourne; then the viaduct.
- **Front St W.** *Road:* Bathurst-Spadina 4 lanes, no south wall (rail corridor behind a fence); Spadina-Simcoe 5 lanes; York-Bay: flush grey unit pavers with light granite bands, no lane paint, one 3.7-4.3 lane each way, 2.5 median of round black planters with yellow flowers, taxi bay. *IDs:* (1) CN Tower dead ahead-right from Bathurst, yellow Puente de Luz footbridge (43.6411,-79.3979) and grey-green CityPlace towers; (2) The Well: lit brick-and-terracotta arches; (3) convention centre canopy and CBC red grid; (4) Union Station's 230 m long (est.) limestone front with a central row of 12 m (est.) columns (43.6452,-79.3802) facing the Royal York hotel (43.6459,-79.3813), gold-glass RBC Plaza at Bay, blue diamond-faceted CIBC Square.
- **Front St E.** *Road:* bends south as you drive west; two lanes + parking each way around a 3.5 red-brick median with trees (Church-Jarvis); 2 lanes at Parliament. *IDs:* the flatiron **Gooderham Building** (43.6484,-79.3742; roof 22 m, finial ~27 m est.): orange-red brick, half-basement + four window rows below a green copper cornice, then a round drum with arched windows and dormers under a verdigris cone; black zig-zag fire escapes down both flanks; from Jarvis the CN Tower stands ~5 degrees left of it, stepped TD Canada Trust Tower with its green logo and spire directly behind, Bay Wellington Tower to the right, the curved blue L Tower far left (photo front-e-gooderham-flatiron-day); St Lawrence Market brick hall and glass canopy (43.6488,-79.3716); 1870s cast-iron and stone warehouse fronts, 4-5 storeys; flower baskets on black lanterns.
- **Wellington St W.** *Road:* **one-way westbound** Church to Simcoe and John to Blue Jays Way (3-4 lanes, darkest asphalt downtown, albedo ~0.10); two-way Simcoe-John and Blue Jays Way-Portland; The Well block has a north two-way cycle track 3.8, separator 0.7, two lanes 3.3; one lane WB Portland-Niagara [M]; one westbound streetcar track Church-York curves in from Church. *IDs:* TD Centre lawn with bronze cows; teal and silver tower canyon with almost no shops; stepped buff Metro Hall; Victoria Memorial Square and Clarence Square trees at the west end of a 45 m wide ROW.
- **Richmond St** (all **one-way westbound**; photo richmond-w-one-way-shade) and **Adelaide St** (**one-way eastbound**). *Road:* Richmond: cycle track 2.3, separator 0.7, three lanes 3.5, right-hand side for traffic. Adelaide: cycle track ~2.0 on the driver's **left**, 0.45 m high precast barriers in places, 2-3 lanes, parking on the south, and a new single eastbound streetcar track around Duncan (43.6482,-79.3887). *IDs:* shade nearly all day between 30-140 m walls (late September: about 20 minutes of sun, 17:35-17:50); brick rag-trade lofts at Spadina; Four Seasons Centre's grey brick flank at York; single streetcar tracks in the road (section 2.2); hoardings and cranes every block; Bay Adelaide Centre glass blocks.
- **Queens Quay W** (509/510; 40 km/h; photo queens-quay-w-rees-tram-row-day). *Road:* **all car lanes are north of the tracks**: one lane each way (3.3) + left bay 3.1-3.6; dark granite tram kerbs; beige slab 5.5-6.7 with red diamond blocks at crossings; double row of trees; Martin Goodman Trail 3.3-4.5 of plain grey asphalt between the tree rows; red-and-grey granite maple-leaf promenade. *IDs:* that asymmetric section; white-and-teal 1980s-2000s condo slabs on the north; open lake, masts and Harbourfront Centre on the south; "TRANSIT SIGNAL" signs and no-entry signs over the tracks; crowds of 60+ per 50 m on summer days.
- **Queens Quay E.** *Road:* 4-5 lanes, red north-kerb bus lane 2.8 at Lower Jarvis, south trail with green SLOW boxes. *IDs:* Redpath Sugar refinery sheds, silos and ship (43.6427,-79.3705); pink umbrellas of Sugar Beach (43.6435,-79.3670); Pinnacle SkyTower (106 storeys, 352 m, at full height, glazed almost to the top by Sep 2026) behind; empty lots.
- **Harbour St** (**one-way eastbound** York-Yonge, 4 lanes 3.5-3.7, 50 km/h): it is the eastbound half of Lake Shore here; trail ~6 wide on the south; the Gardiner deck fills the north side, glass and concrete podiums the south.
- **The Esplanade / Harbord.** Esplanade: 9.9 wide, red-brick 1980s co-ops and pubs, two-way cycle track, trees 8-10 m, flatiron and CN Tower glimpses west. Harbord: two lanes + kerb-separated tracks with white posts, wood poles 14 m, 2-3 storey brick and bookshops, yellow honey locusts in October.
## 4. North-south streets
- **Spadina Ave** (510; 40 km/h; photos spadina-*, college-spadina-*). *Road (Chinatown):* streetcar reserve 7.5 incl. rounded kerbs 0.2-0.3 high, surface of imprinted sett-pattern concrete stained ochre; two lanes each way 3.6-3.8 + left bay 2.6-3.0; lay-by parking 2.3; platforms 3 m wide with curved green-glass shelters. King-Queen: three lanes + parking, reserve 8.5. *IDs:* (1) green poles with white "wave" blades every 21-23 m; (2) three- to four-storey red-brown Romanesque and warehouse blocks with arched windows, covered in Chinese signs; (3) CN Tower 15-21 degrees left of the axis driving south; (4) garment-district loft towers at Queen-Adelaide (12 storeys); (5) neo-gothic 1 Spadina Crescent in the middle of the road circle north of College (43.6595,-79.4008 est.). South of Bloor the reserve drops into an open, concrete-walled trench ~10 m wide.
- **University Ave / Queen's Park** (40 km/h; photos university-*). *Road:* Queen-Dundas: cycle track 1.8 with precast 0.15 m kerbs and white 0.9 m posts, buffer or parking 4.0, two lanes 3.4, planted median 13.5; Dundas-College: track 3.0, separator 1.6, drop-off 2.9, lanes 3.3 + 3.4, median 9.3; at King **no median**, four lanes 3.2-3.4 + 2.0 bike. Queen's Park Crescent: one-way loops of 3 lanes around the park. The avenue kinks at Queen: 337 south of it, 343 north of it. *IDs:* (1) the median: granite-edged planters 0.5 high, purple crabapples, yellow locusts, statues, fountains, flags; (2) pink sandstone Legislature (43.6626,-79.3917) closing the view north of Queen; (3) hospital wall Dundas-College; (4) grey classical Canada Life building with weather beacon at Queen; (5) widest, emptiest sky downtown.
- **Avenue Rd** (50 km/h, Bloor-Davenport): six narrow lanes 3.3-3.5, green shared bus / bike edge lane 1.7 southbound; museum and Park Hyatt tower at Bloor (43.6687,-79.3941), small stone Church of the Redeemer under condos, buff brick apartment blocks, long straight climb to the Davenport escarpment.
- **Bay St** (40 km/h; photo bay-old-city-hall-north-day). *Road:* four lanes 3.1-3.2 with diamond kerb lanes for buses, taxis and bikes, solid yellow line, no parking, no trees south of Queen; the street jogs ~50 m west at Queen. *IDs:* (1) deepest canyon (median walls Front-Queen 48-144 m, towers up to 298 m) with Old City Hall's clock tower (43.6523,-79.3817, 103.6 m) closing the view **north** from Front; (2) streams of office workers, 15-20 per 100 m per side at noon; (3) ribbed concrete City Hall podium and flagpoles at Queen; (4) hospital blocks and glass condos north of Dundas; (5) rail underpass and Scotiabank Arena at the south end.
- **Yonge St** (40 km/h; photos yonge-*). *Road:* four lanes 2.9-3.6, single solid yellow line, no parking, no bike lane S of Hayden, no wires. *IDs:* (1) Dundas (43.6563,-79.3809): LED walls 10-30 m tall on all corners, Sankofa Square, 6,500 pedestrians per hour; (2) Dundas-Gerrard: narrow 2-3 storey brick with stacked blade signs, red-orange signal arms, black disc lamps, neon Zanzibar sign (12 m, east side); (3) College-Bloor: low rows against 60-85 storey condos, 12 % vacant units; (4) Eaton Centre's white-and-glass wall on the west, Elgin and Massey Hall marquees near Shuter; (5) stone banks and Hockey Hall of Fame rococo bank at Front.
- **Church St** (30 km/h). *Road:* four lanes of 3.5, parking off-peak. *IDs:* St James Cathedral on the axis from The Esplanade; brick warehouses with stone bands at Front; Village (Carlton-Bloor): rainbow banners and flags, white-painted mansard row at Wellesley (43.6657,-79.3809), black bell lamps on scroll arms, patios.
- **Jarvis St** (40 km/h). *Road:* five lanes of 3.0 with a **reversible centre lane** between paired dashed yellow lines, overhead lane signals; no parking. *IDs:* set-back Victorian mansions (Keg Mansion) between 1970s towers, Allan Gardens park, big trees north of Carlton, sand-coloured painted brick at Queen, fast traffic.
- **Sherbourne St** (40 km/h). *Road:* cycle track 1.7-1.9 each side behind low concrete buffers, two lanes 3.5-4, very pale worn asphalt. *IDs:* tan and brown 12-20 storey 1960s apartment slabs of St James Town / Moss Park, worn bay-and-gable houses, yellow bus pads across the cycle track, shelters, few shops.
- **Parliament St** (506 between Carlton and Gerrard). *Road:* four lanes 3.3-3.8, turning track curves at Carlton. *IDs:* Cabbagetown main street: 3-storey red brick with painted wood shopfronts, green lanterns, mosaic-wrapped poles; Regent Park panels to the south; St James Town towers at Wellesley.
- **Bathurst St** (511; 40 km/h; photos bathurst-bridge-*). *Road:* since Dec 2025 the two track lanes from Bloor to the rail bridge are painted red (coral in sunlight #EAADA0-#F2B0A4 as photographed), solid white edge line 0.2-0.3; kerb lanes 3.9-4.1 at Harbord, 5.7-6.3 at King. *IDs:* the black riveted truss bridge (43.6398,-79.4011, 62 x 17 m, overhead lattice at 6-7 m); Front St condo wall; Western Hospital; brutalist Central Tech at Harbord; towers of Mirvish Village at Bloor.
- **Strachan Ave** (40 km/h): two lanes, bike lanes, 12-20 m lindens and maples north of King, open bridge over the rail corridor with the classic CN Tower + GO train view (43.6383,-79.4104); Princes' Gates arch (43.6348,-79.4095) at the south end.
- **Dufferin St** (west edge; 29 bus; 40 km/h): four lanes, wood poles both sides, 2-3 storey plain brick, six separate girder spans over Queen's jog (43.6423,-79.4282).
- **Ossington Ave** (Queen-Dundas): 11.3 wide in an 18.6 ROW, restaurants in 2-storey brick garages, wood poles both sides, patios, 23 % restaurants.
- **York, Simcoe, John.** York: **one-way northbound** Front to Richmond; two-way and 5 lanes wide beside Union, with 35 people in view. Simcoe: **one-way southbound** Queen to Wellington with a contraflow cycle track. John: 11 m, two lanes, patios, CBC, TIFF; pedestrian peak 3,800 per hour at King.
- **McCaul St** (30 km/h, streetcar loop tracks, 12-13 wide est.): **the CN Tower street**: tower 1 degree right of the axis from College to Queen, over the "tabletop on coloured pencils" of OCAD University (43.6530,-79.3914 est.).
- **Broadview Ave / River St.** Broadview: four lanes, tracks, open park edge for 600 m at Riverdale Park with the whole skyline to the south-west; brick houses on the east; Chinatown East at Gerrard. River: two lanes + bikes between Corktown and Regent Park.
## 5. Districts and side streets
- **Kensington Market.** Kensington Ave: 6.1 kerb to kerb, **one-way south**, parked cars on the west kerb, 4-6 cable bundle 5.5 m west of centre, cracked and pot-holed asphalt with a crack web, walks 1.7 merging into private forecourts. Augusta 7.4, one-way north of Dundas. Victorian semis with shopfronts built over the front garden, painted every colour; awnings on 60 % of fronts; racks of clothes, crates of fruit; tangled drops; no chain stores. On fine weekends 10+ people per 50 m walk in the roadway (est.).
- **Chinatown** (Dundas-Spadina): see both streets. Signs 4-6 per 10 m of frontage per side, up to three storeys; awnings 40 %; fruit stands on the walk; no gate arch.
- **Distillery District** (Trinity St S of Mill, 43.6500,-79.3595; **car-free**): 10 m wide red-purple brick paving in stretcher bond, no kerbs; 2-5 storey dark brick 1860s industrial blocks, trim #1F3B34; "Gooderham & Worts" pipe bridge; string lights at 5-6 m, 0.5 m bulb pitch, ~2,200-2,700 K; black lanterns; limestone stone distillery to the south. Mill St alongside: one 4.2 car lane WB (N) + two-way cycle track 4.8 (S).
- **St Lawrence:** Front, Church, King E, Esplanade: black lanterns, flower baskets, 4-5 storey 19th-century brick and cast iron, brick crosswalk bands.
- **Corktown:** King E and side lanes: 2-storey workers' cottages 4-5 m wide (est.), the Richmond / Adelaide ramps passing overhead at the east end.
- **Cabbagetown** (Metcalfe, Winchester, Sumach, Carlton): bay-and-gable houses, red-orange brick, slate, stone lintels, 1 m black iron fences, ivy even on poles; roadway 5.9 one-way north on Metcalfe, parked west side, granite-sett boulevard strip 1.0; trees 14-20 m (Norway maple, horsechestnut), biggest trunks 0.7-1.0 thick (est.).
- **Annex side streets** (Albany, Howland, Madison, Brunswick): roadway 6.5-7.4, one-way in alternating blocks, permit parking one side 85 % full; Richardsonian "Annex house": red brick over red-brown sandstone, round turrets, deep porches, 2.5-3 storeys, 7.3 lots; 12 trees per 100 m, trunk line ~7 from the centreline, 17-22 m tall; wood poles inside the canopy.
- **Palmerston Blvd** (College-Bloor): 24.4 ROW, white-globe black iron lamps **on both sides** every 30 m, silver maples 19-23 m, Edwardian brick houses, stone gateposts at both ends.
- **Yorkville** (Yorkville Ave, Cumberland, Hazelton): Yorkville Ave roadway 7.3 in grey-brown unit pavers with pale granite crossing bands and granite kerbs, cars parked on the north side; Cumberland 6.4, asphalt with brick tables; Victorian houses turned boutiques with half-level stairs, royal-blue globe lamps with pink baskets, Village of Yorkville Park rock and pines, supercars at the kerb, 40-60 storey condos behind.
- **CityPlace / Bremner** (blue-green glass towers 80-150 m, podiums 3-8 storeys, wide clean pavers, blue-green masts, little street life except on game days; Rogers Centre white dome, CN Tower base, aquarium at 43.6425,-79.3862, roundhouse with locomotives).
- **Fort York** (Fort York Blvd): bike 1.5, lane 3.3, lane 2.9, median 8.0 with clipped hedge, lane 3.4, bike 1.7; grass ramparts and log blockhouses below 100 m condos; Gardiner overhead to the south.
- **Liberty Village** (Atlantic, Liberty, East Liberty): 3-4 storey red-brick factories with multi-pane steel windows, sawtooth roofs, perpendicular parking on private strips, bishop's-crook lamps, armour-stone blocks, brick smokestack; glass condos and big-box podiums along East Liberty; road rises north to King.
- **Harbourfront:** Queens Quay south side: wave decks, tall-ship masts, lake horizon; globe lamps on tapered concrete posts on the piers.
- **Regent Park** (Dundas-Gerrard, Parliament-River): 2009+ grid of 3-29 storey blocks in dark-red brick, charcoal, white and yellow panels, new broad concrete walks, trees only 5 cm thick, aquatic-centre glass box, few signs.
- **Riverdale Park** (Broadview, 43.6696,-79.3532): grass bowl 15-20 m deep, 90-120 people on the slope on summer evenings, forest belt 30-40 m wide over the DVP, then the skyline across ~4 km.

## 6. Expressways, Lake Shore, valley, underpasses
### 6.1 Gardiner Expressway deck (90 km/h; no walks, no shops)

- **Extent:** at grade from Dufferin to Bent 1 (43.63490,-79.42149, ~350 m E of Dufferin), then elevated to the Don Roadway (Bent 330, 43.65042,-79.34860): 286 mainline bents + 165 ramp bents, built 1963. Deck surface ~9-12 above the ground (est.).
- **Section at Strachan** [O]: 31.4 total: shoulder 2.2, WB lanes 3.5 / 4.0 / 3.7, barrier 0.6, EB 4.0 / 4.2 / 3.8, shoulder 2.2. **At Rees:** 33.0 with the ramp taper, lanes 3.8-4.3, shoulders only 0.5. **At Jarvis:** 4 + 4 lanes of 3.7-3.8. At grade near Dufferin: 3 + 3 lanes, 1.07 high tan concrete median barrier with a yellow line 1.5-2 m either side, W-beam rail outside, tan dead-grass banks.
- **Edges:** concrete parapet ~1.0 high (older part: concrete kerb-wall with 2 steel rails), so from a car seat only towers show, never the street. Lamps: curved-arm cobra masts 8-10 m on both parapets every 27-28 m (wood poles W of Bent 1). Twin expansion joints every 20-60 m: rhythmic thump.
- **Surface:** dark uniform asphalt, albedo 0.14, black sealed joints; almost no catch basins (0.2 per 100 m). Blue tourist signs, green ramp signs, amber VMS gantries.
- **Ramps [M]** (leave or join point -> street end; one lane, 350-900 m long unless noted). *Eastbound:* on from Lake Shore W 43.6315,-79.4293; off Spadina 43.6378,-79.3993 -> 43.6386,-79.3923; off exit 154, signed York / Bay / Yonge, 43.6395,-79.3875 -> lands on Harbour St just E of Lower Simcoe 43.6403,-79.3831 (2 lanes); on at Rees 43.6396,-79.3865 -> 43.6412,-79.3816; off exit 155 Jarvis 43.6422,-79.3798 -> 43.6457,-79.3699; on from Bay 43.6426,-79.3777 -> 43.6451,-79.3727; on E of Jarvis 43.6456,-79.3693 -> 43.6476,-79.3616. *Westbound:* off exit 155 Sherbourne / Jarvis 43.6481,-79.3605 -> 43.6467,-79.3662; off exit 154 Yonge / Bay / York 43.6462,-79.3682 -> 43.6446,-79.3759 (2 lanes); on Jarvis 43.6459,-79.3699 -> 43.6440,-79.3764; on York 43.6418,-79.3810 -> 43.6401,-79.3852; off exit 153 Spadina / Lake Shore 43.6395,-79.3878 -> 43.6400,-79.3927; on Spadina 43.6388,-79.3930 -> 43.6380,-79.3990; off exit 149 Dunn / Jameson 43.6331,-79.4283. Ramp and exit signs are white on green ("Gardiner Expressway East / West", at Bay under the deck "EXPWY. WEST"), destinations such as the aquarium, islands or arena white on blue.
### 6.2 The space beneath
- **Bent spacing** median 20.4 (10th-90th percentile 18.7-28.4). Key bents: Strachan 47 (43.6375,-79.4101), Bathurst 104 (43.63792,-79.39964, 33-35 m span), Dan Leckie 115 (43.63798,-79.39661), Spadina 133-135 (35.8 m), Rees 154, Lower Simcoe 173, York 182, Bay 198 (43.6435,-79.3772), Yonge 231, Lower Jarvis 256, Sherbourne 269, Parliament 280 (42.1 m, longest), Cherry 297 (43.64910,-79.35658).
- **Three looks.** *West of York:* steel girders painted grey-green ~#6F8A80 (est.) with cross-frames, 4-5 square concrete columns of ~1.2 m per bent; at Dan Leckie the bents are painted yellow and blue with street names. *York to Jarvis:* smooth haunched concrete caps on 1.5 x 2 m flared piers, soffit of concrete boxes with joints every 1.2-1.5 m, spalled patches showing rebar, brown streaks, off-white anti-graffiti band to 1.2-2.5 m. *Jarvis to Cherry:* newer steel girders, 22-32 m spans, cleaner concrete.
- **Light:** soffit ~7-9 above the road (est.). Daylight enters from both sides in 5-8 m slots between columns; ground under the deck is 8-15 % of open-sky level (est.). Ground: river stone 50-300 mm in concrete troughs, dust, puddles, chain-link fence; The Bentway (Strachan-Fort York) has a skating trail and planted gravel. Night: low white and sodium wall packs, signals reflecting on the soffit.
### 6.3 Lake Shore Blvd: which carriageway is where [M, checked on GIS]
| Section | Layout |
|---|---|
| Dufferin / Exhibition to Bathurst | normal at-grade boulevard, six lanes, 60 km/h, treed verge; Gardiner 330 m north at Strachan, 145 at Bathurst |
| Dan Leckie Way | WB 3 lanes, EB 4 lanes, both **south** of the deck (45 m) |
| Spadina to Rees | WB 3 lanes **north** of the deck, EB 3 lanes **south** of it, 45-55 m apart |
| Lower Simcoe to Yonge | only **WB** (3-4 lanes) exists, directly **under** the deck; EB traffic uses Harbour St one block south |
| Yonge to Lower Jarvis | WB under or just north of the deck, EB 2-3 lanes 40-60 m south of WB |
| Parliament | WB under the deck, EB on its south edge |
| Cherry | WB north, EB south |

Surface: patched, polygonal alligator cracking 0.3-0.6 m W of Strachan; signals hang on rods from the soffit; blue and green guide signs mounted on the caps; ~2,150 vehicles per hour through each junction, pedestrians only at Bay (arena, ferry; ~5 per 100 m). IDs: the concrete tunnel-colonnade with light shafts; ferry-dock crowds at Bay; CN Tower ahead when driving EB from Ontario Place; Princes' Gates.
### 6.4 Don Valley Parkway (DVP, 90 km/h)
- **Section at Riverdale** [O]: 28.5 of asphalt: SB 3.7 / 3.4 / 3.6, median 1.6 with 0.5 concrete barrier, NB 3.9 / 3.3 / 3.3, east shoulder 3.2; W-beam rails outside; albedo 0.145; wavy black sealed cracks every 3-6 m. Lamps: black square heads on 15-18 m poles every 26-30 m, some ~20-25 m masts with disc heads near the viaduct (est.); sodium.
- **Look:** green trench: Manitoba maple, willow, sumac and phragmites to the shoulder, brown river ~30 m wide (est.) on the west side, hydro lattice towers, then arches: Gerrard and Dundas bridges, Riverdale footbridge, Prince Edward Viaduct 40 m overhead. Curves of 350-900 m radius (est.) through the valley floor. Skyline appears to the right going south; posted clearance 4.15-4.4.
- **Ramps [M]:** NB on from Eastern 43.6569,-79.3512, Queen (Davies) 43.6585,-79.3535, Dundas 43.6618,-79.3545, Danforth 43.6761,-79.3596; NB off to Bayview / Bloor 43.6832,-79.3619. SB off exit 3 Bloor / Bayview 43.6841,-79.3616 and exit 1, signed Downtown / Richmond St, 43.6603,-79.3547 -> 43.6561,-79.3543; SB on 43.6810,-79.3626. The DVP turns into the Gardiner at 43.6536,-79.3492.
- Traffic: wall-to-wall at 07:00-10:00 and 15:00-19:00 (est.); red tail-light ribbon against white headlight ribbon in rain; asphalt then photographs #6D7178 with a bright sky reflection.
### 6.5 Prince Edward (Bloor) Viaduct (43.67538,-79.36274, 1918)
26.0 between veil parapets: walk 2.3, cycle 2.0 with kerb and posts, 2 WB + 3 EB lanes of 3.3-3.4, cycle 1.8, walk 2.0. "Luminous Veil": 5 m raking white-grey steel masts and ~9,000 (est.) thin vertical rods, outriggers every 6.0 m; buff exposed-aggregate parapet; Bloor aluminium lamps every 57-58 m. View south at heading 214: valley, DVP, skyline.
### 6.6 Rail underpasses (road drops 3-5 m; HPS or white-green lamps, 10 x darker than outside)
| Street | Length | Posted clearance [M] | Look |
|---|---|---|---|
| York | ~130 | 4.1 S / 4.2 N | four lanes in two cells, concrete, Teamway glass on the sides |
| Bay | ~130 | 4.1 | same, 1929 riveted steel facia, walks behind arches |
| Yonge | ~83 | 4.1 | two cells split by a pier row, rust-brown riveted parapet, stains, blue hoarding (2026) |
| Lower Simcoe | ~75 | 4.65 | 2009: smooth dark-grey soffit, round columns, brick median 1.8, murals, row of floodlights |
| Lower Jarvis / Lower Sherbourne | 30 / 26 | 4.1 / 4.1 | 20 m wide openings, 1927 concrete |
| Parliament / Cherry | 41 / 55 | 4.2 / 4.0 | low, dark, narrow walks |
| King W at Atlantic (1888) | 120-140 skewed (est.) | not tagged | rock-faced limestone courses 0.5-0.6 high, white paint to 2 m, 1.3 m stone piers every 5-6 m, rusty beams 0.6 apart with netting, amber wall packs every ~5 m |
| Queen W at Dufferin | 62-75 skewed | 4.0 | six separate plate-girder spans with daylight slots between |
| Queen E at De Grassi / Dundas E / Gerrard E | 12-25 (est.) | 3.9 / 4.1 / 4.0 | plate girder on concrete abutments, murals |
| Bathurst N of Dupont, Spadina Rd, Davenport, Avenue Rd | 15-30 (est.) | 3.9 / 4.0 / 4.0 / 4.3 | CP line, steel girders, ivy, pigeon mesh |
### 6.7 Bridges over the rail corridor and the Don
Bathurst: black riveted Warren truss (Sir Isaac Brock Bridge, 1931, 43.63984,-79.40105). Spadina 43.64192,-79.39342. Blue Jays Way 43.64245,-79.39093. Strachan 43.63831,-79.41042, 20 between parapets. Dufferin 43.63416,-79.42552. Footbridges: Garrison Crossing stainless arches (43.64012,-79.40847 and 43.63902,-79.40782), yellow Puente de Luz (43.64109,-79.3979), King-Liberty (43.64044,-79.41647), John St (43.64296,-79.38823), Eaton Centre over Queen (43.65227,-79.38009). Don: Eastern 43.65657,-79.35294; Queen (steel truss, 1911) 43.65789,-79.35431; Dundas 43.66173,-79.35545; Gerrard 43.66453,-79.3563; Riverdale footbridge 43.6677,-79.35718.
## 7. Road and sidewalk surfaces
White in-service paint was taken as 0.55 linear and every other material measured against it inside the same sunlit photo; ranges in brackets.

| Material | Linear albedo | sRGB | Notes |
|---|---|---|---|
| Aged asphalt | 0.16 (0.13-0.19) | #6F6E6C | neutral, slightly warm; roughness ~0.9 dry (est.) |
| Fresh asphalt | 0.06-0.11 | #45454A-#5D5E60 | Lake Shore resurfacing, new cycle tracks |
| Utility patch, sealed crack | 0.09-0.11 / 0.03 (est.) | #56555A / #30302F | patches darker for ~5 years, some lighter |
| Concrete track slab | 0.25 (0.22-0.28) | #8B867E | ochre by the rails #998A7C |
| Sidewalk concrete | 0.32 (0.28-0.36) | #9E9A92 | warm grey |
| White paint | 0.50 (0.40-0.60) | #BBBAB5 | retro-reflective beads at night |
| Red transit lane, weathered | (0.31, 0.12, 0.11) | #98615F | |
| Granite promenade, Queens Quay | 0.30 (est.) | #A09288 as photographed #A99C91 | red bands ~#8E5F55 (est.) |
| Red main-street brick | 0.09-0.13 (est.) | #7A4A3C-#8A5646 | buff brick 0.30 (est.) #A89273 |

- **Asphalt tone by street** (0.16 x relative brightness on the 2025 aerial, est.): Wellington W 0.10; Bay S 0.12; Yonge 0.13; University S, King core, Front W 0.135; College, Bay N, Dufferin, Spadina 0.14-0.145; Jarvis, Bathurst, Adelaide W 0.15; Queen W, King W, Dundas W, Church 0.155-0.165; Sherbourne, Queens Quay, Kensington 0.17; Front E, Carlton E, King E, Bloor 0.16-0.195; Strachan 0.20; Adelaide E, Mill 0.21; Richmond E 0.235.
- **Defects per 100 m of a four-lane main street** (12 crops + photos, est. +/-50 %): 12-20 transverse cracks, 1-2 long longitudinal joints between lanes, 3-5 rectangular utility cuts (0.8-1.5 x 2-6 m, one of 0.9 x 4.5 measured on Queen W), 3 roadway lids, 3-4 catch basins in total, alligator cracking on 3-8 % of kerb-lane area at bus stops, 0-1 open pothole (more in March). Residential: crack web over 10-25 %, patched trenches from main to every second house. Fresh streets (Palmerston, Harbord, Wellington) show almost none: mix 25 % fresh, 55 % worn, 20 % bad.
- **Wet:** asphalt drops to ~40 % of dry albedo and turns mirror-like; slab goes to #A19384 as photographed; puddles collect in the crumbled slab edge and wheel ruts.
- **Winter:** salt bleaches roads to #A7A094-#C6C4C5 as photographed; after storms 0.6-1.2 m grey banks on both kerbs, tan slush, two dark wet wheel tracks; piles last weeks.
## 8. Light, sky, season, night
### 8.1 Palettes (as photographed, for checking the graded frame)

| Condition | Sky top / horizon | Road / slab | Greens and extras |
|---|---|---|---|
| Summer clear | #518BCF-#6D8FC4 / #D3E4E0 | #848080-#989694 / #B4A99C | leaves #1E261D shade to #6E7F3A sun, lawn #7F7C46 |
| Autumn clear | #3C7ECF / #95B5DC | same, long blue shadows | locust yellow #D9A92B, maple red-orange #B5532A (est.), leaves in gutters mid-Oct to mid-Nov |
| Overcast (Oct-Apr default) | #E4E4E7-#EDF0F6 | #696862-#7E7B78 | bare trees #6A5851, dead grass #69533A-#8C6F4F, signals and signs are the only saturated colour |
| Golden hour | #8DB3D9-#75ACE4 / warm #F2D9A8 (est.) | rim-lit #B08D68 (est.) | west faces of towers gold, east faces blue |
| Wet overcast | #C9CDD2 | #838994, reflections to #BFBEC3 | ochre rust stains saturate |
| Blue hour | #01428A-#074787 | #3A3F4A (est.) | windows 20-35 % lit |
| Rainy dusk | #4E5B7A | mirror of lamps, #FFB24A streaks | |
| Night | #211B1B-#453C32 (brown sky glow) | sodium amber patches | |
| Wildfire smoke (some June-Sept days) | #FBF3E6 / #F2E9D8 | shadowless, warm | sun pale orange disc |

- **Leaf calendar:** bare to Apr 25; yellow-green flush May 5-20; full Jun 1 - Sep 25; locusts yellow Oct 10-30; bare after Nov 15 (Norway maples last) (est., consistent with the dated photos).
- **Haze over the lake.** South horizon is water: usually a pale milky band 1-2 degrees high, bluish-white in summer, sharp dark line on dry autumn north-west winds. Extinction to use at 550 nm (est., visibility = 3.9 / value): crisp 0.13 per km, normal summer 0.25, humid 0.39, smoke 1.0+. Calibration, CN Tower shaft against adjacent sky, as photographed: 1.2 km clear #A99C88 on #CED6DF; 1.9 km overcast #AB9D89 on #D8DCE2; 2.05 km October backlit #6F85A2 on #F2F4F6; 3.2 km overcast #7F909D on #D6D9DC; 4.1 km clear April #596E91 on #C4DFF6; smoke #857C69 on #ECE2CE. Concrete turns blue-grey beyond ~2 km. Spring and autumn low cloud and lake fog often cut towers at ~40 storeys (150 m).
### 8.2 Sun (Toronto local time, 2026)
| Date | Sunset (azimuth) | Noon altitude | Date | Sunset (azimuth) | Noon altitude |
|---|---|---|---|---|---|
| Jan 15 | 17:07 (241) | 25.4 | Aug 25 | 20:06 (286) | 56.9 |
| Feb 15 | 17:49 (254) | 33.9 | Sep 22 | 19:16 (271) | 46.5 |
| Mar 20 | 19:31 (271) | 46.4 | Oct 15 | 18:35 (259) | 37.7 |
| May 15 | 20:37 (298) | 65.3 | Nov 15 | 16:53 (245) | 27.8 |
| Jun 21 | 21:04 (304.5) | 69.8 | Dec 21 | 16:45 (238) | 23.0 |

"Torontohenge": sun on the 253.7 axis at the horizon Feb 17 17:46 and Oct 23 18:16; 3 degrees up Oct 18 18:09 / Feb 22 17:37; 6 degrees up Oct 12 / Feb 28. South of Queen the E-W roadways see direct sun only on early mornings and mid-afternoons near midsummer and when the sun is near their axis; N-S streets get a sun shaft straight down the road (azimuth 164) before solar noon all year. In December E-W roadways stay in shade all day, only upper façades on the north side are lit.

Direct sun on the road centreline, ray-cast every 2 minutes at points 20 m apart on the building model, no trees. Values: median minutes per day, then the times when at least half of the section is lit. Use it to check cast shadows and the colour of the bounce light.

| Section | Jun 21 | Sep 28 | Oct 15 | Dec 21 |
|---|---|---|---|---|
| Queen W Ossington-Bathurst | 690, 06:45-18:20 | 320, 12:55-18:20 | 150, 18:00-18:15 | 0 |
| Queen W Bathurst-Spadina | 685, 06:45-18:10 | 175, 16:00-18:15 | 75, 17:45-18:15 | 0 |
| Bloor Annex | 660, 07:00-18:10 | 295, 13:50-18:15 | 155, 16:40-18:10 | 0 |
| Dundas W Spadina-University | 535, 07:35-18:20 | 155, 16:35-18:15 | 75, 17:45-18:15 | 0 |
| King W Spadina-University | 250, 07:20-07:40 and 14:20-16:40 | 60, 17:35-17:50 | 22, 17:55-18:10 | 0 |
| King W University-Yonge | 170, 07:15-07:35 and 15:10-16:25 | 26, 17:30-17:50 | 4, 18:00-18:02 | 0 |
| Richmond / Adelaide / Wellington, University-Yonge | 130 / 80 / 185, 07:15-07:35 and 15:15-16:25 | 12-20, 17:35-17:50 | 2-6, 18:02 | 0 |
| Spadina Queen-College | 475, 09:10-16:45 | 330, 09:45-15:05 | 290, 10:00-14:30 | 160, 09:45-12:35 |
| Ossington; Kensington; Annex side streets | 370-470, 10:00-16:10 | 245-320, 10:30-14:45 | 215-280, 10:40-14:05 | 135-180, 10:15-12:30 |
| University Queen-Dundas | 430, 08:30-15:05 | 215, 10:35-13:25 | 150, 10:50-12:55 | 55, 10:15-11:05 |
| University Front-Queen | 180, 11:40-14:00 | 80, 11:20-12:40 | 70, 11:20-12:25 | 30, 10:25-10:55 |
| Bay King-Queen | 22, 12:40-13:05 | 19, 12:10-12:28 | 21, 11:58-12:18 | 16, 10:58-11:12 |
| Yonge Queen-Dundas | 38, 12:35-13:05 | 20, 12:06-12:26 | 20, 11:56-12:14 | 14, 10:58-11:10 |
| Yonge Dundas-College | 145, 12:00-13:25 | 46, 11:55-12:30 | 34, 11:45-12:20 | 14, 10:58-11:10 |

The ray-cast used City heights before the corrections of section 9.1. False podium heights make core values too low (worst: Yonge Queen-Dundas in the afternoon, where the Eaton Centre wall is 21-24 but was modelled at 138-146); missing new towers make a few too high; streets with 10-20 m walls are not affected. Re-run the core rows on the final building model.

Either way the core lives mostly in open shade, lit by sky and by reflections off opposite glass; the "sun straight down Bay or Yonge" moment lasts 15-40 minutes around azimuth 164, and "sun straight down King" 4-25 minutes in the early evening.
### 8.3 Night lighting
- **Citywide stock (April 2026):** ~173,000 luminaires: 109,900 sodium cobra heads (64 %), 33,500 metal-halide acorns (19 %), 15,900 LED (9 %); full LED only by 2035. Linear sRGB light colours computed from typical CIE chromaticities (est.): sodium ~2,050 K (1.0, 0.30, 0.015); metal halide ~4,000 K, slightly green (1.0, 0.70, 0.37); LED 3,000 K (1.0, 0.48, 0.15); LED 4,000 K (1.0, 0.65, 0.38). With a night camera balance near 3,500 K sodium photographs as #FFB24A.
- **By street** (last column of table B, sodium / neutral / white share of lamp pixels in 2020): sodium-orange: Bloor, Ossington-Bathurst part of Queen W and Dundas W, Kensington, Church Village, Sherbourne, Parliament, Strachan, Yorkville, Bremner, DVP, viaduct, Gardiner. White-green: Spadina, University, Dundas Chinatown-University, Queen Bathurst-Yonge, Richmond, Yonge, King E, Jarvis, College Bathurst-Spadina. Colours in the aerial (sRGB): sodium (180,139,86), DVP (153,107,70), white (130,121,116), Spadina greenish (132,139,115).
- Lamp output for a first pass (est.): sodium cobra 16,000 lm, acorn 12,000 lm, globe 4,000 lm; average road luminance 0.8-1.2 cd/m2 on main streets, 0.3-0.5 on side streets; pools of light 25-30 m apart with visible dips on Bloor (60 m).
- Other sources: shop windows 2,700-4,000 K spilling 2-3 m onto the walk; streetcar interior 4,000 K white; condo windows 15-35 % lit, mixed 2,700 / 4,000 K; office floors 40-60 % lit until 22:00, yellow-green 3,500-4,000 K; LED walls at Yonge-Dundas colour the street up to 60 m away; CN Tower and Rogers Centre in changing LED colour; ferry-side lake is black.
## 9. Skyline and CN Tower sight-lines
### 9.1 What the skyline looks like

- **Gardiner eastbound, golden hour (viewpoint 1, heading 68.7, bearings left / right of the axis):** The Well office slab 174 m, dark glass with a pale box crown (L1.4, hides the Ritz-Carlton), TD Terrace 240, white fins and a white logo (R0), the green TD crown of TD Canada Trust 261 and gold-glass Royal Bank Plaza beside it (R0.5), curved edge of the L Tower 203 (R1.8), CIBC Square II 241, blue glass in a diamond pattern (R2.5), **CN Tower 553 (R3.9)**, which rises directly behind the Concord Canada House pair (E tower 203 at R4.1, W tower 232 at R4.6), so its shaft shows only above ~240 m, then SkyTower 352 (R6.9). White First Canadian Place (298, L4.7) and red Scotia Plaza (275, L4.2) are hidden behind nearer condos. Left foreground: beige-brick and glass condos of Liberty Village / King West and red-white tower cranes; right: green copper domes of Exhibition Place, its LED board, then the lake. Checked on the Dec 2025 photo using its GPS position and focal length: every tower within 0.4 degrees.
- **As you move:** at the Strachan S-curve (heading 78 then 89) the tower slides from 4 to 17 degrees left; hidden behind CityPlace between -79.4030 and -79.3990; glimpses at Dan Leckie (33 left) and Spadina (28 left); alongside at 320-460 m from Rees to Lower Simcoe, tip at 50-60 degrees elevation, white Rogers Centre dome just west of it.
- **Golden-hour colour:** late sun (azimuth 248-296) is behind you: west faces glow #F0C890 (est.), glass towers mirror the sky; the tower's concrete turns peach; the lake on the right is silver-blue.
- **Riverdale Park from Broadview (viewpoint 11, heading 230), left to right**, checked on the panorama photo: white hospital block far left, SkyTower L19 (tip between nearer slabs), CIBC Square II L13, TD Canada Trust L11 (green logo), Bay Wellington L11, Commerce Court West L8.5, **CN Tower L7.8**, Scotia Plaza L6.7 (red), First Canadian Place + St Regis L5 (white, two masts), Bay Adelaide L4.4, then low gaps, Aura R14.4 (dark slab standing alone), One Bloor West R40.5, St James Town slabs R47.
- **Viaduct, heading 214** (computed, no photo check): SkyTower L19, L Tower L15.5, CIBC II L13, TD Canada Trust L12, Scotia L9, St Regis L7.5, First Canadian Place L6.7, CN Tower L5.8 (tip 7.1 up, just right of First Canadian Place), Aura R8, One Bloor West R38.5.
- **Do not extrude the City building layer (`DERIVED_HEIGHT`) as it is.** Compared with the project's OSM extract it has two faults:
  - *Missing towers* (OSM height in metres, `L` = from storey count): One Bloor West, formerly The One, 309 (43.66988,-79.38690); CIBC Square II 241 (43.6455,-79.3782); TD Terrace 240 (43.6452,-79.3847); Concord Canada House 232 and 203 (43.64102,-79.39272; 43.64136,-79.39221); Sugar Wharf 231 and 219 (43.64481,-79.37177; 43.64462,-79.37122); Prestige 217 (43.64352,-79.37420); 11 Yorkville 207 L (43.67151,-79.38831); 8 Wellesley W 182 (43.66508,-79.38527); The Well 174, 158, 157, 136 (43.64294,-79.39481; 43.64326,-79.39485; 43.64267,-79.39544; 43.64253,-79.39612); 167 (43.65362,-79.37483); 252 Church 163 L (43.65622,-79.37740); 157 L (43.66972,-79.38294); 148 L (43.65212,-79.37505); Pace 146 (43.65681,-79.37493); 145 L (43.64813,-79.39197); and ~20 more of 80-130 m, all present in OSM.
  - *False heights:* podiums and neighbours carry the height of the nearest tower; 198 polygons of 60 m or more have less than a third of that height in OSM. Worst: convention centre block 178 (really ~40) next to the CN Tower, Meridian Hall 185 (~30), Eaton Centre 138-146 (21-24), Bay Adelaide podium 212 (~48), Covenant House at Yonge / Gerrard 247 (~18).
- **Towers in neither data set,** add by hand: SkyTower 352 (43.6434,-79.3750; plan ~42 x 54 m, rounded corners, tapering; blue glass, white vertical ribs and bands; full height and glazed almost to the top by Sep 2026); 8 Elm (43.6573,-79.3816, name est.; bronze frame with rounded corners, ~134 m high on 5 Dec 2026); Concord Sky (43.6584,-79.3814; glass, bare concrete top, ~130 m on 5 Dec 2026); Forma East (43.6473,-79.3880, between the Royal Alexandra and Princess of Wales theatres; height in late 2026 unknown).
### 9.2 Where a driver sees the CN Tower (base 43.64257,-79.38706; % = share of the street's length with the pod in view; buildings only, trees ignored)
| Class | Streets |
|---|---|
| On or near the axis | **McCaul SB 98 % (1 R, tip 15 to 30+ up)**; Duncan SB 69 % (4 R); Blue Jays Way (1 R, tip 46); Spadina at Bloor-Washington (2 L); Front E at Jarvis (5 L); Front W at Bathurst (9 R); Gardiner EB west of Strachan (3-5 R); Gardiner and Lake Shore WB from Cherry St (1-2 R, tip 12) |
| Off-axis but dominant | Spadina SB below College (15-21 L; 27 %, antenna 36 % more); Beverley 41 % (5 L); St George 31 % (5 L); Huron 31 % (10-14 L); Spadina Rd 37 % (6 L); Front W 45 %; Front W at York WB (18 L, tip 41); Bremner 39 %; Lower Simcoe 83 % (side, tip 66); Lake Shore W 47 %; Fort York Blvd 31 % |
| Side glimpses only | Queens Quay W 25 % (70 L, tip 52); Bathurst 17 % (truss bridge, 90 side); Strachan 32 % (rail bridge, side); Dundas W 13 %; King W 9 %; Dundas E 7 %; College 6 %; Bloor W 6 %; Queen E Don bridge WB (16 L, tip 10) |
| Practically never | Queen W 1 %, King E, Queen E, Carlton, Church, Jarvis, Sherbourne 0 %, University 0 % (antenna 11 %), Bay 2 %, Yonge 3 % (only south of Front) |

Percentages come from City heights before the corrections of section 9.1: treat them as +/-10 points (est.), the four classes as reliable. University: a photo from College St looking south confirms that the tower is not visible; only the last ~100 m before Front is uncertain, because a false 177 m block (43.64514,-79.38615, really ~18) stood in that line and may have hidden the pod.
## 10. Twelve test viewpoints, ranked
Camera in the correct driving lane, eye 1.15 above the road, headings true; L / R = degrees left / right of the heading. Tower bearings use the corrected positions of section 9.1 and were checked to 0.4 degrees on one photo with known GPS position and focal length; camera positions checked against lane lines on the 2025 aerial. Trees, wires and vehicles were not modelled. A level 16:9 camera with 75 degree horizontal field shows +/-23 degrees vertically, so the tower tip needs up-pitch in 6 and 8. Photos are named without `.jpg`.

| # | Place and direction | Lat, lon | Heading | Time (sun azimuth / altitude) | Must be visible | Compare with |
|---|---|---|---|---|---|---|
| 1 | Gardiner eastbound, 65 m before the elevated deck starts (W of Strachan) | 43.63461, -79.42220 | 68.7 | Oct 20 17:40 (248 / 7, exactly behind); alt. Jun 21 20:00 (294 / 9) | CN Tower R3.9, tip 10 up, 2,970 m away, rising from behind the two Concord Canada House towers (R4.1 and R4.6); left of it The Well L1.4, TD Terrace R0, CIBC Square II R2.5; right of it SkyTower R6.9; tan median barrier and cobra masts converging; Exhibition domes and LED board right; cranes | gardiner-dufferin-east-skyline-overcast, gardiner-deck-eastbound-bathurst-day |
| 2 | Front St E at Jarvis, westbound | 43.64958, -79.37110 | 244 | Sep 28 10:30 (131 / 32, prow and tower faces lit, as in the photo); alt. Oct 18 17:55 (251 / 5, dark flatiron against the glow) | Flatiron dead ahead at 280 m, CN Tower L5.3 (tip 20 up, visible above its 140 m level), TD Canada Trust Tower L2.9, Bay Wellington R3.3, curved L Tower L14; St Lawrence Market on the left edge; brick median with trees; black lanterns with flower baskets | front-e-gooderham-flatiron-day |
| 3 | Spadina at College, southbound | 43.65828, -79.40029 | 163 | Oct 12 15:09 (217 / 32; camera in the shade of the west side, view sunlit) | CN Tower L14.5, tip 14 up, 2,046 m; raised streetcar reserve with green white-bladed poles on its left; yellow locusts; Concord Canada House L1, The Well R2.4; 3-4 storey brick right | college-spadina-cn-tower-south-day |
| 4 | Queen St W at Euclid, eastbound | 43.64644, -79.40768 | 75 | Oct 12 18:00 (253 / 6, straight behind, long shadows down the road); also flat overcast | Red Flexity on the pale slab, darker kerb lanes, parked cars; unbroken 3-storey Victorian brick both sides; ~20 wires and leaning wood poles; distant core with Shangri-La R5. **No CN Tower** | queen-w-501-streetcar-victorian-row-day, queen-w-shaw-poles-wires-day |
| 5 | Yonge S of Dundas, northbound | 43.65503, -79.38033 | 343 | Aug 4 21:00 (blue hour, sun -4) or Dec 5 16:50 (-1.6) | LED walls on all corners lighting wet asphalt and crowd; white Eaton Centre left; low brick with blade signs beyond Dundas; One Bloor West as a slim sliver at the end of the street (L0.8, top 11 up); in Dec 2026 two unfinished towers with cranes frame the axis: bronze 8 Elm left (L5, top 26 up, hides Aura) and glass Concord Sky right (R3.6, top 19 up); disc-head lamps, no wires | yonge-dundas-screens-overcast, yonge-zanzibar-blue-hour |
| 6 | Front St W at Bathurst, eastbound | 43.64072, -79.40141 | 71 | Oct 18 17:30 (247 / 9, behind) or blue hour | CN Tower R8.9, tip 25 up, 1,176 m; yellow Puente de Luz bridge; CityPlace glass right; The Well's arches left; Concord Canada House R16.4; alligator-cracked asphalt; no south wall | front-w-bathurst-cn-tower-day, front-w-the-well-cn-tower-blue-hour |
| 7 | Lake Shore Blvd **westbound** under the Gardiner at Bay | 43.64345, -79.37745 | 234.6 | Jun 20 14:07 (210 / 68, sun only on the deck edges, as in the photo) or Oct 18 14:10 (200 / 34, sun through the Bay St gap reaches ~7 m in under the south edge) | Haunched concrete caps in perspective, spalls and rust streaks, signals hung from the soffit, green and blue guide signs, light slots between columns, bright exits; CN Tower hidden by the deck | lake-shore-under-gardiner-bay-day |
| 8 | Queens Quay W at Rees, eastbound | 43.63874, -79.38741 | 73 | Jul 20 17:25 (265 / 35) | From left: condo podiums, two car lanes, beige tram slab with poles and red diamond blocks, double tree row, busy trail, granite promenade, masts and lake; CN Tower at L69, tip 52 up, 426 m (pan left) | queens-quay-w-rees-tram-row-day |
| 9 | King St W at Bay, westbound | 43.64896, -79.37890 | 253 | Oct 18 18:05 or Feb 22 17:34 (253 / 3.6, on the axis, visible for 4-5 minutes) | Sun disc at the end of the canyon, rails and slab glowing, black silhouettes of poles and streetcar, rim-lit bank stone, long shadows toward the camera, haze | king-w-peter-golden-hour-sun-on-axis, king-w-yonge-financial-canyon-day |
| 10 | Spadina at St Andrew, southbound, wet night | 43.65478, -79.39888 | 164 | Oct 12 20:30, just after rain | Vertical Chinese signs both sides, greenish-white Spadina lamps every 22 m, lit Flexity in the reserve, green-glass shelter, mirror-wet road; LED-lit CN Tower L19.2, tip 18 up | spadina-chinatown-row-wet, dundas-w-chinatown-signs-wet, spadina-king-streetcar-night |
| 11 | Broadview at Riverdale Park, looking south-west | 43.66964, -79.35320 | road 147, camera 230 | Jul 23 19:51 (289 / 9, as in the photo) or Oct 12 18:25 (258 / 2, sun behind the towers, silhouette) | Grass bowl with people, forest belt over the DVP, skyline 3-4 km away: CIBC Square II L12.9, TD Canada Trust L11.3, Commerce Court West L8.5, CN Tower L7.8 (tip 7.4 up), red Scotia Plaza L6.7, First Canadian Place L5, Bay Adelaide L4.4, gap, Aura R14.4, One Bloor West R40 | riverdale-park-skyline-golden-hour |
| 12 | University Ave N of Queen, northbound | 43.65352, -79.38761 | 343 | Oct 12 13:40 (191 / 38, from behind) or mid-May 13:00 (172 / 65, crabapples in bloom), or rain | Planted median with granite kerbs, crabapples and flagpoles left; cycle track with white posts right; hospitals; pink Legislature closing the axis 1.0 km ahead; widest sky downtown; acorn lamps on scroll arms | university-cycle-track-rain, university-median-south-autumn |

Reserve list (lane centre, legal direction): McCaul SB 43.65879,-79.39336 hd 163, the only main-street view with the CN Tower on the axis (R1.2, tip 16) | Palmerston Blvd NB 43.65960,-79.41160 hd 343.6, Oct 12 15:53, lamp-and-maple tunnel | Metcalfe NB 43.6655,-79.36695 hd 341, June | Gardiner WB at Cherry 43.64904,-79.35781 hd 252, whole core R4-R22 with the CN Tower R0.8 | DVP SB N of the viaduct 43.67901,-79.36240 hd 174, arch and skyline R20-43 | Queen E bridge WB 43.65800,-79.35380 hd 254, truss, CN Tower L16 | Front at York WB 43.64572,-79.38055 hd 254, Union columns left, CN Tower L18 tip 41 | Bathurst truss NB 43.63929,-79.40077 hd 343, red lanes | Yonge underpass NB 43.64431,-79.37583 hd 344 | Church at The Esplanade NB 43.64739,-79.37330 hd 343, St James spire | Bloor at Bedford EB 43.66765,-79.39906 hd 74, ROM Crystal, One Bloor West | Kensington Ave SB 43.65460,-79.40065 hd 164 | Queens Quay at Stadium Rd EB 43.63475,-79.40011 hd 54, CN Tower L3.6 tip 22 | Distillery, Trinity St on foot 43.65003,-79.35945 hd 163, string lights at dusk.
## 11. Tables
### Table A: cross-sections, metres [G]
Medians along each section. Setback = kerb-to-face minus sidewalk. ROW = parcel line to parcel line; `open` = wider than 45 (park, rail, water, plaza). Sidewalk `a+b` = walk plus verge or boulevard between walk and kerb. Street wall = roof height 4 m behind the building face, median (10th-90th percentile), City layer corrected with OSM heights (section 9.1); a high 90th percentile means some towers rise straight from the walk. `*` = this median is still a tower over a podium that neither data set separates; the wall at the walk is ~12-35 there (est.). Legal ROW (Official Plan Map 3): 20 on Queen, King E of Spadina, Dundas, Wellington, Richmond, Adelaide, Church, Sherbourne, Parliament, Yonge and Bloor W of Spadina; 27 on Bloor E of Spadina and Queens Quay; 30 on College (Bathurst-Beverley) and Bathurst S of Queen; 36 on Spadina; 45+ on University and Lake Shore.

|Street|Section|ROW|Kerb to kerb (all = outer extent incl. median or tram reserve)|Sidewalk L / R|Kerb to building face L / R|Street wall height L / R|
|---|---|---|---|---|---|---|
|Queen W|Dufferin-Ossington|20.1|13.0|4.0/3.2|4.4/7.0|14 (9-20) / 27 (14-36)|
|Queen W|Ossington-Bathurst|20.1|13.0|3.6/3.5|4.0/4.1|13 (11-18) / 14 (10-32)|
|Queen W|Bathurst-Spadina|20.1|12.9|3.8/3.7|4.0/3.6|14 (13-20) / 15 (12-32)|
|Queen W|Spadina-University|23.7|13.1|4.9/4.0|10.1/4.1|20 (11-59) / 16 (11-53)|
|Queen W|University-Yonge|20.1|13.1|3.6/4.2|open/4.2|26 (8-96) / 131* (10-139)|
|Queen E|Yonge-Jarvis|20.1|12.9|3.7/3.8|4.0/4.0|25 (12-93) / 31 (11-116)|
|Queen E|Jarvis-Parliament|20.1|13.0|3.2/3.0|open/3.9|13 (9-55) / 15 (10-20)|
|Queen E|Parliament-Don R.|20.1|12.9|3.6/3.2|3.9/4.3|15 (10-21) / 11 (9-39)|
|King W|Dufferin-Strachan|24.4|13.2|2.3/2.3|8.0/8.0|14 (10-53) / 24 (11-37)|
|King W|Strachan-Bathurst|24.4|13.0|1.9/4.5|7.1/7.6|17 (9-62) / 39 (12-62)|
|King W|Bathurst-Spadina|24.0|13.1|5.1/5.8|5.9/6.6|18 (10-38) / 22 (11-55)|
|King W|Spadina-University|20.1|12.5|3.6/4.2|3.9/5.7|23 (14-111) / 29 (14-121)|
|King W|University-Yonge|20.1|12.9|4.9/3.8|5.0/15.5|296* (21-296) / 145 (29-227)|
|King E|Yonge-Jarvis|20.1|12.9|3.8/3.7|4.7/37.2|60 (16-94) / 27 (21-79)|
|King E|Jarvis-Parliament|20.1|12.9|3.6/3.8|3.7/4.1|24 (10-55) / 18 (11-39)|
|King E|Parliament-Sumach|20.1|12.8|3.7/3.3|6.8/3.9|11 (9-28) / 10 (6-15)|
|Dundas W|Ossington-Bathurst|20.1|12.8|3.4/3.2|3.8/5.3|10 (7-13) / 10 (7-13)|
|Dundas W|Bathurst-Spadina|20.1|13.0|3.5/3.8|4.3/16.1|11 (9-18) / 9 (7-28)|
|Dundas W|Spadina-University|20.0|13.0|3.2/3.6|5.0/9.7|14 (11-39) / 15 (11-25)|
|Dundas W|Bay-Yonge|28.0|14.1|3.1/2.6|3.1/10.9|62 (8-62) / 21 (8-29)|
|Dundas E|Yonge-Jarvis|20.1|12.9|3.8/3.8|5.8/37.8|15 (11-53) / 55 (19-139)|
|Dundas E|Jarvis-Parliament|20.1|14.1|2.7/2.1|3.5/3.6|12 (11-61) / 13 (11-103)|
|Dundas E|Parliament-River|20.1|14.4|1.8/1.9|10.5/6.3|13 (10-65) / 19 (12-88)|
|Dundas E|River-Broadview|21.3|14.2|2.0/1.7|4.5/11.3|9 (6-19) / 13 (8-25)|
|College|Ossington-Bathurst|27.4|13.1|4.9/4.0|6.6/5.1|12 (10-23) / 13 (8-28)|
|College|Bathurst-Spadina|30.3|16.1|6.0/5.7+1.6|7.0/8.0|13 (11-19) / 13 (9-24)|
|College|Spadina-University|30.2|16.5|3.9/3.6|14.8/8.7|27 (12-62) / 24 (11-91)|
|College|Bay-Yonge|26.1|16.5|4.6/4.9|5.0/4.9|24 (11-58) / 32 (29-64)|
|Carlton|Yonge-Jarvis|24.4|16.5|3.4/4.0|4.6/4.4|43 (19-89) / 66 (14-130)|
|Carlton|Jarvis-Parliament|20.1|14.7|2.5/2.4|7.0/8.8|17 (12-62) / 14 (12-30)|
|Bloor W|Christie-Bathurst|20.1|13.0|3.9/3.5|3.9/3.5|12 (11-15) / 14 (11-49)|
|Bloor W|Bathurst-Spadina|20.2|12.3|4.2/3.8|4.3/4.0|12 (12-35) / 14 (12-25)|
|Bloor W|Spadina-Avenue|26.2|16.5|5.0/4.9|6.0/14.6|35 (13-65) / 33 (14-58)|
|Bloor W|Avenue-Bay|26.1|14.1|6.0/5.3|8.8/6.9|24 (6-76) / 52 (8-79)|
|Bloor W|Bay-Yonge|26.1|15.1|4.6/5.9|5.0/10.4|24 (24-101) / 58 (14-58)|
|Bloor E|Yonge-Church|26.5|14.1|9.8/7.0|9.5/12.2|24 (10-44) / 64 (10-221)|
|Bloor E|Church-Sherbourne|26.0|16.5|4.8/4.8|11.8/10.5|54 (15-72) / 72 (32-86)|
|Bloor E|Sherbourne-Parliament|26.2|19.9|1.6+0.7/2.4+0.7|open/12.2|16 (12-32) / 19 (12-50)|
|Front W|Bathurst-Spadina|open|13.4|2.8/none|open/open|27 (14-67) / 116 (7-143)|
|Front W|Spadina-Simcoe|24.3|17.0|4.0/5.4|9.8/8.9|77 (18-178) / 18 (14-112)|
|Front W|Simcoe-Bay|open|12.3|4.7/7.6|13.4/23.9|78 (25-190) / 19 (17-52)|
|Front W|Bay-Yonge|34.2|22.2|7.1/6.4|8.6/6.5|25 (25-98) / 32 (28-32)|
|Front E|Yonge-Church|24.4|12.0|7.2/3.5|open/4.2|24 (21-66) / 46 (5-188)|
|Front E|Church-Jarvis|33.4|9.2 (all 21.4)|6.7/4.6|8.9/5.3|31 (31-33) / 23 (23-25)|
|Front E|Jarvis-Parliament|20.1|15.3|2.7/2.6|7.3/5.1|15 (6-38) / 23 (14-47)|
|Wellington W|Bathurst-Spadina|45.2|12.9|1.8+4.8/1.9|16.1/16.8|28 (16-55) / 17 (12-27)|
|Wellington W|Spadina-University|20.1|13.1|3.5/3.4|7.7/7.0|55 (25-121) / 51 (14-92)|
|Wellington W|University-Yonge|20.1|12.9|3.9/4.0|5.4/11.8|71 (33-227) / 84 (23-181)|
|Wellington E|Yonge-Church|20.1|13.4|4.3/3.1|8.0/4.5|31 (21-61) / 31 (24-46)|
|Richmond W|Bathurst-Spadina|20.1|11.0|1.7/1.8|6.8/2.8|32 (16-62) / 32 (10-56)|
|Richmond W|Spadina-University|20.1|14.1|3.3/3.3|3.2/3.4|30 (13-74) / 24 (14-104)|
|Richmond W|University-Yonge|20.1|13.0|4.0/3.6|3.8/4.1|30 (15-135) / 56 (22-142)|
|Richmond E|Jarvis-Parliament|20.1|14.7|1.8/2.5|3.1/4.3|14 (6-24) / 18 (9-51)|
|Adelaide W|Bathurst-Spadina|20.1|12.9|1.7/1.7|8.0/4.1|23 (8-48) / 24 (10-43)|
|Adelaide W|Spadina-University|20.1|12.4|3.8/4.1|4.1/4.5|22 (12-128) / 27 (18-143)|
|Adelaide W|University-Yonge|20.1|12.9|3.9/4.9|7.9/4.9|141 (37-212) / 54 (19-296)|
|Queens Quay W|Stadium-Lower Simcoe|27.3|7.4 (all 9.7)|4.7/4.7+13.1|10.4/24.8|32 (8-80) / 14 (5-32)|
|Queens Quay W|Lower Simcoe-York|30.9|9.4|6.9/5.2+14.0|7.1/39.6|10 (9-121) / 48 (6-48)|
|Queens Quay W|York-Bay|33.6|6.8|5.5/3.1+18.1|8.1/24.8|139* (21-239) / 114 (112-114)|
|Queens Quay W|Bay-Yonge|30.5|18.2|4.0/6.7+3.7|9.4/10.2|14 (13-19) / 121* (51-121)|
|Queens Quay E|Yonge-Lower Jarvis|27.5|19.2|2.3/1.9+3.8|8.6/13.9|19 (18-34) / 45 (14-56)|
|Harbour|York-Yonge|26.2|13.4|5.0/4.2+3.3|11.7/12.6|13 (12-239) / 18 (8-139)|
|Esplanade|Yonge-Church|20.1|9.9|2.8/2.0|9.0/4.2|18 (18-42) / 42 (23-103)|
|Fort York Blvd|Bathurst-Spadina|30.0|8.0 (all 21.2)|3.3+2.1/4.9+2.1|8.7/13.8|52 (11-132) / 41 (15-121)|
|Bremner|Spadina-Lower Simcoe|30.5|12.0 (all 18.4)|7.3/5.3|38.6/36.4|106 (14-112) / 18 (5-84)|
|Lake Shore W|Strachan-Bathurst|49.0|22.9 (all 31.4)|2.5/2.0|open/31.6|39 (14-102) / 12 (7-47)|
|Lake Shore W|Bathurst-Lower Spadina|open|13.2 (all 41.9)|none/1.9|open/14.2|18 (11-118) / 33 (14-42)|
|Lake Shore W|Lower Spadina-York|open|11.9 (all 42.0)|none/none|open/20.1|30 (10-101) / 58 (13-93)|
|Lake Shore W|York-Yonge|48.9|8.2 (all 45.4)|9.8+7.3/none|15.9/8.6|22 (12-197) / 18 (13-239)|
|Lake Shore E|Yonge-Lower Jarvis|open|8.8 (all 48.5)|none/1.7|open/open|103 (13-103) / 34 (18-45)|
|Lake Shore E|Lower Jarvis-Parliament|open|15.5 (all 53.4)|none/1.9+0.9|open/open|18 (13-28) / 33 (5-65)|
|Spadina|Lake Shore-Front|41.1|13.4 (all 35.8)|9.0/5.5|9.0/25.6|85 (22-145) / 111 (32-118)|
|Spadina|Front-King|40.1|12.7 (all 32.5)|2.5/2.5|6.4/4.3|22 (12-111) / 18 (14-61)|
|Spadina|King-Queen|40.1|11.3 (all 29.2)|4.6/7.1|4.8/8.1|35 (16-55) / 29 (13-70)|
|Spadina|Queen-Dundas|40.1|7.6 (all 25.1)|6.8/6.3+2.2|8.5/7.8|14 (8-39) / 19 (13-27)|
|Spadina|Dundas-College|40.2|9.0 (all 26.0)|6.9/5.4+1.2|6.9/6.8|16 (14-27) / 14 (11-25)|
|Spadina|College-Harbord|40.2|7.3 (all 25.9)|3.0/3.0|10.0/13.9|12 (9-24) / 22 (11-28)|
|University|Front-Adelaide|30.5|20.7|5.1/4.9|9.1/15.7|57 (41-111) / 84 (73-122)|
|University|Adelaide-Queen|47.0|16.1 (all 37.2)|4.8/5.1|6.6/8.5|27 (11-216) / 99 (13-104)|
|University|Queen-Dundas|55.7|13.7 (all 39.9)|5.2/6.9|11.5/29.3|79 (18-116) / 39 (26-95)|
|University|Dundas-College|55.8|13.8 (all 37.4)|6.1/5.0|12.7/17.7|51 (16-94) / 42 (8-109)|
|Avenue Rd|Bloor-Davenport|23.2|19.3|3.2/3.1|4.7/5.4|26 (13-65) / 29 (12-100)|
|Bay|Queens Quay-Front|28.5|18.7|4.1/3.7|10.0/8.7|17 (5-139) / 25 (18-166)|
|Bay|Front-King|20.1|13.0|4.8/6.7|8.8/13.9|137 (13-181) / 48 (25-274)|
|Bay|King-Queen|20.1|12.9|3.9/3.9|3.9/3.7|124 (44-296) / 144 (35-274)|
|Bay|Queen-Dundas|26.5|16.6|3.9+4.7/6.4|38.7/8.9|18 (9-96) / 67 (21-92)|
|Bay|Dundas-College|26.2|16.6|4.9/5.9|5.1/8.9|54 (11-116) / 60 (5-156)|
|Yonge|Queens Quay-Front|25.3|17.2 (all 19.1)|3.5/3.9|13.8/22.0|14 (13-32) / 26 (11-178)|
|Yonge|Front-King|20.1|12.9|3.3/3.4|3.3/3.9|49 (25-177) / 57 (26-65)|
|Yonge|King-Queen|20.1|12.9|3.2/3.6|3.8/3.4|21 (11-73) / 52 (39-125)|
|Yonge|Queen-Dundas|20.4|12.8|3.4/3.7|3.4/3.9|22 (13-153) / 16 (8-102)|
|Yonge|Dundas-College|23.2|12.8|5.4/3.8|5.0/3.8|18 (12-272) / 60 (11-142)|
|Yonge|College-Bloor|20.1|12.9|3.4/3.9|3.5/4.0|14 (7-32) / 31 (8-77)|
|Church|Front-Queen|20.1|12.9|3.8/3.6|3.9/8.5|27 (13-143) / 17 (9-31)|
|Church|Carlton-Bloor|20.1|14.1|2.5/2.4|5.1/3.7|25 (10-67) / 16 (12-72)|
|Jarvis|Front-Queen|20.0|13.3|3.1/3.8|16.2/4.2|31 (6-45) / 18 (10-31)|
|Jarvis|Queen-Dundas|24.7|15.3|3.4/2.9|14.3/13.3|28 (13-53) / 17 (8-106)|
|Sherbourne|Front-Queen|20.1|12.3|3.8/4.3|4.0/4.4|23 (12-51) / 33 (12-55)|
|Sherbourne|Carlton-Bloor|20.1|11.9|3.4/3.5|12.5/11.5|18 (11-42) / 15 (6-70)|
|Parliament|Front-Queen|20.1|14.7|2.1/2.5|4.1/7.6|15 (9-28) / 11 (7-28)|
|Parliament|Carlton-Bloor|20.1|14.1|2.5/2.3|13.2/3.9|16 (9-85) / 13 (8-23)|
|Bathurst|Fleet-Front|30.5|14.4|2.8/2.9|open/9.2|30 (6-100) / 14 (8-117)|
|Bathurst|Front-Queen|30.5|18.5|4.0/2.0|6.8/6.8|30 (9-55) / 26 (10-69)|
|Bathurst|College-Bloor|20.1|14.7|2.4/2.4|6.1/6.4|12 (10-29) / 11 (9-14)|
|Strachan|Lake Shore-King|24.5|13.6|2.4/2.3|16.7/28.6|21 (13-104) / 19 (11-56)|
|Strachan|King-Queen|24.4|8.6|1.6/1.7|9.1/9.8|11 (6-13) / 12 (9-23)|
|Dufferin|Queen-Dundas|20.1|12.9|2.4/2.2|4.4/24.5|10 (7-26) / 10 (8-72)|
|Ossington|Queen-Dundas|18.6|11.3|3.3/3.8|3.8/4.6|12 (9-14) / 11 (8-26)|
|Broadview|Gerrard-Danforth|20.1|13.0|2.0/2.1|15.9/10.2|11 (7-24) / 10 (9-22)|
|River|Queen-Dundas|20.1|14.0|2.1/2.1|7.6/5.4|14 (10-87) / 11 (8-17)|
|York|Queens Quay-Front|30.0|15.7|5.0/11.6|10.1/20.4|11 (10-62) / 134* (16-187)|
|York|Front-Queen|20.1|13.2|3.7/4.0|7.5/7.5|81 (10-118) / 132 (11-296)|
|John|King-Queen|20.1|11.1|3.5/3.7|5.9/5.0|21 (18-143) / 15 (13-143)|
|Lower Simcoe|Queens Quay-Front|27.1|16.4|4.8/6.1|open/7.4|22 (12-89) / 14 (11-62)|
|Augusta|Queen-Dundas|15.2|8.6|1.7/1.6|5.0/6.2|9 (8-10) / 13 (10-45)|
|Augusta|Dundas-College|20.1|7.4|1.6/1.7|6.5/6.4|11 (9-13) / 11 (9-13)|
|Kensington|Dundas-Baldwin|20.1|6.1|1.7/1.7|7.1/8.1|12 (10-15) / 12 (10-13)|
|St George|College-Bloor|20.1|9.6|3.1/3.3+2.3|15.1/14.4|17 (8-42) / 22 (13-45)|
|Albany|Bloor-Dupont|20.1|6.8|1.6/1.6|9.6/9.1|11 (9-13) / 11 (10-13)|
|Palmerston Blvd|College-Bloor|24.4|8.6|1.9/1.9|11.2/11.5|11 (11-13) / 11 (10-12)|
|Metcalfe|Carlton-Winchester|20.1|5.9|1.5+1.8/1.7|11.0/10.0|12 (11-18) / 12 (11-15)|
|Yorkville|Avenue-Yonge|15.3|7.3|2.8/3.7|8.7/4.6|15 (6-117) / 11 (5-46)|
|Cumberland|Avenue-Yonge|11.6|6.4|3.3/3.0|6.0/3.6|18 (8-126) / 11 (8-62)|
|Atlantic|Liberty-King|20.1|9.6|1.7/1.7|9.7/22.3|13 (12-23) / 21 (14-32)|
|East Liberty|Hanna-Strachan|20.0|11.1|1.5+2.2/1.6+2.1|7.9/9.1|20 (14-104) / 78 (14-102)|
|Mill|Parliament-Cherry|20.1|10.0|2.1+1.3/2.3+1.2|7.6/3.9|29 (9-45) / 15 (8-20)|
### Table B: lamps, wires, trees, ground, night colour
All "per 100 m" values count both sides of the street together, median included. [G] for spacing, offsets, poles, trees, basins; [S] for lamp type and paver band (what the City wants; older hardware may remain); [N] for the last column: share of lit lamp pixels that are sodium-orange / neutral / white in 2020. Species: HL honey locust, NM Norway maple, SM silver maple, FM Freeman maple, EL elm, Sib.EL Siberian elm, KC Kentucky coffeetree, RO red oak, SW swamp white oak, LI linden, GI ginkgo, HB hackberry, AS ash, LP London plane, HC horsechestnut, AP Austrian pine. Trunks 9-18 cm on main streets, 25 on Parliament, side-street 90th percentile 63-71. City inventory in the area: HL 5,154, NM 5,011, SM 2,732, RO 2,288, EL 2,126. Bloor Avenue-Church shows few trees because the ~130 BIA planes (est.) are not in the City layer.

|Section|Lamp gap L/R|Lamp offset from centreline L/R|Lamp type (2.5)|Utility + other poles per 100 m|Wire class (2.6)|Trees per 100 m|Tree height median/p90|Main species|Paver band (2.4)|Catch basins per 100 m|Night lamp light sodium/neutral/white %|
|---|---|---|---|---|---|---|---|---|---|---|---|
|Queen W Ossington-Bathurst|30/50|-6.8/7.5|C|2.7|3|1.0|13/15|HL NM EL RO|c12|3.0|81/17/2|
|Queen W Bathurst-Spadina|26/30|-6.8/7.3|Ag|1.1|2|0.2|12/12|HL|s3|1.7|6/28/67|
|Queen W Spadina-University|28/32|-8.5/8.0|Ag|1.8|1|1.1|9/16|HL|s3|4.5|3/25/72|
|Queen W University-Yonge|25/30|-6.3/8.1|Ag|1.5|1|0.6|23/25|HL|g24|5.0|8/33/58|
|Queen E Yonge-Parliament|25/26|-6.4/7.9|Ag|0.6|1|1.3|12/16|HL EL KC|c13|2.7|4/11/85|
|Queen E Riverside|30/30|-7.0/7.1|A+BIA|1.0|2|2.2|8/12|HL EL|b7|2.9|11/11/78|
|King W Strachan-Bathurst|28/29|-5.7/8.5|Ag|0.6|1|2.5|14/18|HL EL NM|s49|3.4|-|
|King W Bathurst-Spadina|18/27|-7.0/6.9|Ag|1.9|2|0.9|9/12|HL EL|s49|3.7|12/24/65|
|King W Spadina-University|31/32|-6.5/7.1|C|1.9|2|0.2|9/10|HL|s49 to John|3.3|36/27/36|
|King W University-Yonge|21/25|-6.9/7.1|F|1.2|1|0.0|-|none|g13/g24|1.7|0/50/50|
|King E Yonge-Parliament|30/25|-6.8/7.1|V|1.0|1|0.7|14/16|HL RO|c13|2.3|10/29/60|
|Dundas W Ossington-Bathurst|33/30|-6.9/7.2|Ag/C|1.4|2|2.3|9/14|HL EL NM|c13|4.1|80/10/10|
|Dundas W Bathurst-Spadina|30/30|-6.8/7.8|A|1.2|2|0.9|8/9|HL EL|c13|3.2|0/11/89|
|Dundas W Spadina-University|28/28|-6.4/8.5|A|1.0|2|0.5|15/17|HL EL|c13|3.8|0/6/94|
|Dundas E Yonge-Parliament|29/25|-7.2/7.8|C/Ag|1.2|2|1.0|9/16|LP HL SW RO|c13|4.3|35/27/38|
|Dundas E Parliament-River|27/27|-7.2/7.8|A|0.4|1|2.0|7/14|LP SW RO|plain|3.5|0/28/72|
|College Ossington-Bathurst|19/22|-8.7/10.0|A+BIA|1.9|2|1.1|10/12|HL EL KC|c13|3.8|36/33/31|
|College Bathurst-Spadina|26/25|-10.8/10.6|Ag|0.8|2|2.3|8/9|HL KC LI|c13|3.8|0/21/79|
|College Spadina-University|28/27|-8.7/8.8|Ag|1.5|2|4.6|12/17|HL EL KC|c13|4.4|25/56/19|
|College University-Yonge|25/28|-8.6/8.6|AV|2.3|1|1.9|9/10|HL|c13|3.2|43/35/22|
|Carlton Jarvis-Parliament|29/32|-7.6/8.0|G|1.7|2|3.4|12/16|HL NM LI SM|c13|3.7|30/26/43|
|Bloor W Christie-Bathurst|64/66|-6.1/8.2|B|0.2|0|0.5|8/10|EL HL|c13|5.6|61/22/17|
|Bloor W Bathurst-Spadina|57/62|-6.0/7.9|B|0|0|0.8|7/14|EL KC HL|c1|2.6|77/15/8|
|Bloor W Spadina-Avenue|70/51|-8.0/9.8|B|0.1|0|1.2|10/19|EL HB|g24|2.9|100/0/0|
|Bloor W Avenue-Yonge|36/62|-8.1/9.1|B|0|0|0.2|16/16|LP (row planted c.2010)|gM|2.3|14/71/14|
|Bloor E Yonge-Sherbourne|46/62|-8.0/10.4|B|0.1|0|0.8|8/16|EL NM HL|gM/g24|3.8|73/18/9|
|Front W Spadina-Simcoe|27/36|-8.4/9.8|R|0|0|0.0|-|HL fir KC|gE|4.0|68/28/4|
|Front W Simcoe-Yonge|60/75|-11.8/10.4|R|0.4|0|0.4|14/16|HL|gE|3.3|-|
|Front E Yonge-Jarvis|16/11|-8.7/8.0|V|0.9|0|1.9|6/10|HL EL KC|c13|3.5|28/40/32|
|Wellington W Bathurst-Spadina|30/30|-12.7/9.5|A|3.8|1|8.3|11/17|HL AP FM|s66|4.2|38/12/50|
|Wellington W Spadina-Yonge|38/29|-6.7/7.2|C to Simcoe, F|0.2|0|0.2|13/15|HL|g13/g24|2.2|42/38/19|
|Richmond W Spadina-Yonge|36/28|-6.8/7.3|C/A, F E of Simcoe|0.9|1|0.3|10/14|HL GI|c15, g13|2.8|3/22/75|
|Adelaide W Bathurst-Yonge|43/33|-6.5/7.2|A/C, F E of Univ.|1.5|1|1.1|11/14|HL AS EL|c1, g13|2.4|5/38/57|
|Queens Quay W|27/27|-12.1/11.1|Q|1.0|1|2.7|8/14|NM HL oaks EL|QQ|4.9|22/53/25|
|Lake Shore W Bathurst-York|15/16|-10.6/8.9|R/C + under-deck|0.1|0|2.8|8/12|SM NM AP|verge|1.3|25/25/50|
|Spadina Front-Queen|22/19|-15.1/15.8|S|1.3|1|3.3|10/17|HL EL AS|s8|5.6|0/24/76|
|Spadina Queen-College|23/21|-14.1/15.2|S|1.3|1|3.4|8/10|HL EL KC|s9|4.2|6/20/75|
|Spadina College-Bloor|22/23|-12.7/15.1|S|0.8|1|6.7|12/15|HL EL AS|s10|4.6|7/36/57|
|University Front-Queen|24/22|-11.2/11.5|U|0.2|0|1.5|9/14|EL HL LI|s1 g13|7.8|0/25/75|
|University Queen-College|29/26|-19.8/20.4|U|0.3|0|7.0|9/17|EL HL LI HC crab|s1/s2|7.7|5/20/75|
|Avenue Rd Bloor-Davenport|24/24|-10.3/10.1|Y/A|0.3|0|0.5|12/13|Amur maple HL|YV, c13|3.3|17/43/39|
|Bay Front-Queen|34/44|-6.7/7.4|F|0|0|0.0|-|none|g13/g24|1.0|32/16/53|
|Bay Queen-Bloor|29/27|-7.9/9.2|A|0.4|0|0.4|8/12|HL KC EL|c13, YV N of St Mary|2.4|21/26/53|
|Yonge Front-Queen|26/20|-7.0/7.7|V|0.8|0|0.0|-|none|c13|2.3|14/43/43|
|Yonge Queen-Dundas|19/23|-6.5/7.4|D|0.2|0|0.0|-|none|plain|2.9|23/26/51|
|Yonge Dundas-Bloor|13/32|-7.1/8.2|D to Gerrard, Ag|0.2|0|0.1|9/9|HL GI (3 in 2 km)|g24|4.1|7/20/73|
|Church Queen-Carlton|28/29|-6.8/8.2|V, A, C|2.2|2|2.1|14/16|HL EL|c13|2.9|52/27/20|
|Church Carlton-Bloor|59/55|-7.5/8.0|K|0.9|1|1.1|13/18|HL EL NM|c13|2.6|72/20/8|
|Jarvis Queen-Bloor|30/30|-6.8/9.7|Ag|0.2|0|3.3|11/18|HL NM KC RO|c13|2.8|4/29/68|
|Sherbourne Queen-Bloor|34/35|-6.5/8.4|Ag|1.5|2|2.1|13/19|NM HL|plain|3.1|64/14/23|
|Parliament Queen-Bloor|30/30|-7.4/7.7|Ag, G N of Oak|1.7|2|2.5|12/16|HL NM AS|c13|2.5|67/21/12|
|Bathurst Front-Queen|24/25|-9.3/9.7|X|3.0|3|2.3|10/15|HL NM|c13|3.1|-|
|Bathurst Queen-Bloor|29/29|-7.7/8.1|X, A N of Herrick|0.8|1|2.3|10/14|HL NM|c1|2.6|14/38/48|
|Strachan King-Queen|28/53|-5.7/7.9|A|2.3|3|7.6|12/20|RO HL NM LI|verge|2.8|58/42/0|
|Dufferin Queen-Bloor|34/36|-7.0/6.8|A|2.2|3|2.6|9/13|NM Sib.EL HL|verge|3.4|14/14/71|
|Ossington Queen-Dundas|27/28|-6.2/6.2|Ag|2.0|3|3.4|9/11|HL cedar|c13|2.7|0/20/80|
|Broadview Queen-Danforth|28/28|-6.9/7.0|A|1.9|2|3.1|12/17|NM SM|verge|2.8|16/32/53|
|Augusta Dundas-College|-/28|-5.8/5.6|C, E side|2.4|3|2.4|10/14|catalpa, Manitoba maple|plain|4.1|45/40/15|
|Kensington|25/25|-5.0/5.2|C|2.7|3|3.5|15/19|horsechestnut HL SM|plain|2.7|80/20/0|
|Annex Albany/Howland|~30, one side|-5.1/7.4|A/C, one side|2.2|3|11.8|17/22|NM SM Sib.EL|verge|2.9|-|
|Palmerston Blvd|30/30|-6.6/6.7|P, both sides|0.2|1|12.9|19/23|SM NM|verge|4.4|12/25/62|
|Cabbagetown side streets|25/19|-5.6/5.8|A/C|0.8|1|10.9|14/20|NM HC LI SM|verge|3.6|14/43/43|
|Yorkville Ave|34/30|-4.8/4.4|Y|0|0|0.9|7/9|HL GI|YV|4.5|65/30/5|
|Liberty St/Atlantic|27/40|-5.3/6.8|L/A|1.0|1|3.6|9/14|HL crab pear|c13|3.2|25/12/62|
|Fort York Blvd|16/19|-11.3/11.2|R|0.1|0|1.8|8/10|KC HB SM|s40|2.7|21/38/41|
|Bremner|22/28|-10.9/9.4|R|0.6|0|0.6|6/7|RO HL|s34-36|4.5|78/18/3|
|Mill St|29/29|-7.4/8.9|A/V|0.2|0|1.0|11/12|EL RO|verge|3.2|21/0/79|
|Gardiner mainline|28/27|-8.8/9.6|cobra 8-10 m on parapet|0.1|0|-|-|-|-|0.2|57/15/27|
|Don Valley Parkway|30/26|-7.5/8.0|black square head 15-18 m|0.1|0|1.6|9/13|valley forest|-|0.6|91/7/1|
|Prince Edward Viaduct|57/58|-9.6/12.7|B|0|0|0|-|none|conc.|0.6|76/12/12|
### Table C: façades, shops, parking, people
Façade mix, signs, awnings and parking are **(est.)** from ~150 photos: R red or brown brick, B buff brick, P painted brick or stucco, S stone, precast or concrete, G glass or metal-framed curtain wall, M metal, tile or panel. Shop columns [M] count mapped units only (upper-floor offices and unmapped shops missing). Vehicles and bikes [T] = everything entering an intersection on all approaches, hourly mean of 8- or 14-hour weekday counts, median over the section's intersections; the street itself carries about 60 % of it (est.). People = crossing pedestrians per hour x 0.005 (est.); multiply by 1.6 for the peak hour, 0.3 after 22:00 (est.), 2-3 on Kensington, Queens Quay and Distillery weekends (est.).

|Street|Section|Façade mix %|Signs per 10 m per side|Awnings, % of fronts|Mapped shops, food, offices per 100 m, both sides|Main uses, % of those|Kerb parking, % of legal length off-peak|People per 100 m per side, typical / busiest|Vehicles/h|Bikes/h|
|---|---|---|---|---|---|---|---|---|---|---|
|Queen W|Dufferin-Ossington|R40 B15 P20 G20 S5|2|20|12.1|misc shops 24, restaurant 15, fast food 10, bar 9|75, both kerbs|2.3 / 4|1098|98|
|Queen W|Ossington-Bathurst|R45 B15 P25 G12 S3|2.5|25|19.1|misc shops 23, clothing 21, restaurant 16, hair/beauty 9|80, both kerbs|3.1 / 10|1058|145|
|Queen W|Bathurst-Spadina|R50 B15 P25 S5 G5|3|25|24.2|misc shops 26, restaurant 19, fast food 11, vacant 11|75 + patios|4.1 / 10|905|129|
|Queen W|Spadina-University|R40 B15 P15 S15 G15|2.5|20|18.5|misc shops 22, clothing 20, restaurant 14, hair/beauty 11|60|10.0 / 11|827|152|
|Queen W|University-Yonge|S60 G35 R5|0.3|2|3.0|fast food 42, misc shops 26, cafe 11, clinic 5|0|8.1 / 13|860|104|
|Queen E|Yonge-Jarvis|R45 G20 S15 B10 P10|1.5|10|7.4|misc shops 16, fast food 11, bank 11, grocery 11|40|5.8 / 13|821|101|
|Queen E|Jarvis-Parliament|R50 P20 B10 S10 G10|1.5|15|7.3|misc shops 21, vacant 21, restaurant 12, grocery 11|60|1.0 / 3|821|52|
|Queen E|Don R.-Broadview|R55 P20 B10 G10 S5|2|30|12.0|misc shops 14, vacant 13, restaurant 11, fast food 11|75|1.6 / 4|830|86|
|King W|Dufferin-Bathurst|G45 R30 S15 P10|0.8|5|5.3|misc shops 19, hair/beauty 13, restaurant 12, fast food 11|50|2.1 / 6|892|94|
|King W|Bathurst-Spadina|G40 R30 B10 P10 S10|1.5|15|10.9|restaurant 34, bar 19, office 11, fast food 10|0 (stop zones, patios)|6.1 / 12|758|166|
|King W|Spadina-University|G45 R20 S20 B10 P5|1|15|7.4|restaurant 32, fast food 11, cafe 11, misc shops 8|0|12.3 / 19|585|211|
|King W|University-Yonge|G45 S40 M10 (black steel) R5|0.2|0|7.1|cafe 19, misc shops 19, fast food 12, grocery 10|0|15.5 / 18|1027|201|
|King E|Yonge-Jarvis|S35 G30 R25 B10|0.8|10|7.1|misc shops 15, restaurant 15, office 15, fast food 10|5|7.8 / 15|811|141|
|King E|Jarvis-Parliament|R55 G25 B10 P10|1|10|7.5|misc shops 36, restaurant 12, office 12, fast food 10|60|2.7 / 6|497|89|
|King E|Parliament-River|R50 G30 P15 S5|0.7|5|3.2|misc shops 36, restaurant 20, office 16, cafe 8|50|1.8 / 2|429|89|
|Dundas W|Dufferin-Bathurst|R35 P35 M15 B10 S5|2|20|12.1|misc shops 16, restaurant 12, hair/beauty 9, office 9|75|1.5 / 5|1079|122|
|Dundas W|Bathurst-Spadina|R45 P25 B10 S10 G10|4|35|9.4|fast food 23, misc shops 23, restaurant 19, hair/beauty 12|70|2.4 / 10|994|151|
|Dundas W|Spadina-University|R35 G25 P15 S15 M10|5 W of Beverley, 0.5 E|30|12.9|restaurant 31, misc shops 16, hair/beauty 12, cafe 12|50|5.7 / 10|1218|184|
|Dundas W|University-Yonge|G60 R20 S20|1.5|5|13.8|restaurant 31, fast food 16, misc shops 10, cafe 8|10|8.9 / 33|1268|205|
|Dundas E|Yonge-Jarvis|G35 S30 R25 P10|1.5|5|10.1|fast food 23, restaurant 21, misc shops 13, clinic 9|20|6.5 / 33|1085|161|
|Dundas E|Jarvis-Parliament|R55 P15 S15 G15|0.5|5|4.5|fast food 15, grocery 15, misc shops 15, office 8|40|1.5 / 5|791|100|
|Dundas E|Parliament-River|G40 M30 dark red, M30 grey-white|0.5|2|3.1|fast food 15, cafe 15, pharmacy 10, clinic 10|30|1.3 / 2|770|62|
|College|Dufferin-Bathurst|R45 P40 B10 G5|2|35|13.2|restaurant 22, misc shops 20, bar 10, hair/beauty 8|70 + patios|2.0 / 5|977|99|
|College|Bathurst-Spadina|R45 P20 B15 S10 G10|2|20|13.5|restaurant 29, misc shops 18, cafe 8, bar 8|40, S kerb|3.3 / 7|990|251|
|College|Spadina-University|S50 R25 G25|0.3|2|3.6|restaurant 24, fast food 21, vacant 21, cafe 10|5|7.8 / 13|1332|349|
|College|University-Yonge|G40 S35 R25|0.5|2|3.7|misc shops 22, pharmacy 13, restaurant 13, bank 13|0|10.0 / 22|1696|259|
|Carlton|Yonge-Parliament|R45 S20 G20 B10 P5|1|10|6.3|restaurant 24, misc shops 16, hair/beauty 11, fast food 9|40|3.2 / 22|1088|92|
|Bloor W|Dufferin-Christie|R45 P35 B10 S10|2|20|17.1|misc shops 17, restaurant 15, hair/beauty 12, fast food 8|50|2.1 / 5|960|291|
|Bloor W|Christie-Bathurst (Koreatown)|R35 P30 M20 B10 G5|3.5|10|26.4|restaurant 20, hair/beauty 19, misc shops 18, cafe 9|60, S kerb|3.5 / 7|994|287|
|Bloor W|Bathurst-Spadina (Annex)|R45 P35 S10 G10|2.5|25|21.2|restaurant 29, misc shops 19, fast food 11, hair/beauty 10|60, bays|4.9 / 7|1029|205|
|Bloor W|Spadina-Avenue Rd|S50 G35 R15|0.3|0|3.6|fast food 11, misc shops 11, cafe 11, office 11|10|5.4 / 7|1190|317|
|Bloor W|Avenue-Yonge (Mink Mile)|S45 G40 M10 R5|0.5|5|9.2|clothing 37, misc shops 21, jewellery 10, office 10|5|7.7 / 16|1304|442|
|Bloor E|Yonge-Sherbourne|S55 G35 R10|0.3|2|5.1|restaurant 20, fast food 18, cafe 14, grocery 9|30|4.2 / 15|1347|231|
|Front W|Bathurst-Spadina|G60 R30 S10 (N side only)|0.2|2|1.2|clinic 11, hair/beauty 11, food shop 11, fast food 11|0|3.3 / 10|966|111|
|Front W|Spadina-York|S50 G50|0.3|2|3.2|fast food 43, restaurant 17, office 13, cafe 10|0|12.2 / 19|1408|56|
|Front W|York-Yonge|S65 G35|0.3|5|3.3|restaurant 17, misc shops 17, cafe 8, office 8|taxi bays|11.2 / 15|1488|43|
|Front E|Yonge-Jarvis|R40 S35 G25|1|25|8.2|misc shops 17, restaurant 17, grocery 15, bar 13|70|8.2 / 12|1113|56|
|Front E|Jarvis-Parliament|R60 G25 S15|0.4|5|5.8|misc shops 24, fast food 21, office 13, grocery 11|60|2.5 / 10|1094|27|
|Wellington W|Bathurst-Spadina|R45 G45 S10|0.2|2|1.2|restaurant 25, cafe 25, bar 25, clinic 12|30|4.3 / 8|688|194|
|Wellington W|Spadina-Yonge|G55 S35 R10|0.3|2|3.1|fast food 22, clinic 15, restaurant 15, misc shops 10|5|7.8 / 20|854|114|
|Richmond W|Bathurst-Yonge|G43 R30 S20 P7|0.5|5|4.1|restaurant 32, misc shops 12, office 11, fast food 9|20|6.5 / 11|1016|269|
|Adelaide W|Bathurst-Yonge|G43 R30 S20 P7|0.5|8|4.3|restaurant 23, office 16, bar 13, fast food 12|20|4.8 / 15|974|228|
|Queens Quay W|Bathurst-Yonge|G45 S35 B10 M10|0.3|5|3.6|fast food 18, misc shops 18, restaurant 13, hair/beauty 12|0|3.4 / 10|719|169|
|Spadina|Front-Queen|R45 G25 B15 P10 S5|1|8|6.2|misc shops 24, fast food 13, office 13, cafe 11|80, lay-by|8.9 / 12|1693|261|
|Spadina|Queen-College|R50 P20 M15 S10 G5|4|35|19.9|misc shops 29, restaurant 26, office 7, hair/beauty 7|85, lay-by|3.7 / 10|1103|150|
|Spadina|College-Bloor|S40 R30 G20 B10|0.3|3|2.2|restaurant 26, fast food 22, hair/beauty 9, vacant 9|40|5.4 / 7|1647|308|
|University|Front-College|S50 G40 B10|0.05|0|2.6|fast food 18, restaurant 13, cafe 13, office 13|0|8.7 / 16|1700|317|
|Bay|Front-Queen|G50 S45 R5|0.2|0|5.8|misc shops 23, restaurant 18, office 16, bank 11|0|15.4 / 20|1547|176|
|Bay|Queen-Bloor|G50 S35 R15|0.5|3|4.7|misc shops 21, cafe 12, restaurant 11, fast food 10|0|6.7 / 16|1387|147|
|Yonge|Front-Queen|S45 G40 R15|1|5|7.2|fast food 19, restaurant 15, misc shops 11, office 8|0|7.7 / 15|1076|82|
|Yonge|Queen-Dundas|G40 R30 S20 P10|2.5|5|10.6|misc shops 23, fast food 17, restaurant 15, clothing 8|0|10.5 / 33|640|127|
|Yonge|Dundas-College|R30 P25 G25 M20|4|10|15.9|fast food 31, misc shops 23, cafe 10, restaurant 6|0|11.6 / 33|675|132|
|Yonge|College-Bloor|R40 P30 G25 S5|3|10|20.8|misc shops 18, fast food 18, restaurant 15, vacant 12|20|5.9 / 22|861|128|
|Church|Front-Queen|R45 G30 S25|1|10|7.4|misc shops 19, restaurant 15, vacant 15, bar 12|60|4.9 / 12|1123|124|
|Church|Carlton-Bloor (Village)|P35 R35 G20 S10|2|30|8.3|restaurant 18, misc shops 18, fast food 13, bar 11|75|3.3 / 9|996|79|
|Jarvis|Front-Bloor|R45 S20 G20 B15|0.2|2|2.1|cafe 20, misc shops 12, office 12, grocery 12|0|2.8 / 10|1692|75|
|Sherbourne|Front-Bloor|R45 B25 S15 G15|0.4|3|3.3|misc shops 22, clinic 13, restaurant 10, fast food 10|10|2.9 / 6|1089|222|
|Parliament|Front-Gerrard|R50 P25 G15 S10|0.8|10|4.0|restaurant 26, misc shops 21, grocery 18, fast food 9|50|1.7 / 5|1122|124|
|Parliament|Gerrard-Wellesley|R55 P35 G10|2|30|17.2|misc shops 24, restaurant 19, grocery 11, office 6|75|2.2 / 3|960|82|
|Bathurst|Front-Queen|G50 R30 M10 S10|0.4|2|3.8|misc shops 23, fast food 13, clinic 10, grocery 10|0|3.1 / 6|1258|140|
|Bathurst|Queen-Bloor|R55 P20 S15 G10|1|10|2.9|misc shops 18, fast food 16, clinic 11, cafe 10|0|2.8 / 7|1254|136|
|Dufferin|King-Bloor|R50 P30 S20|0.3|3|1.9|misc shops 16, office 14, hair/beauty 12, fast food 10|40|0.9 / 5|1165|45|
|Ossington|Queen-Dundas|R40 P35 G15 M10|2|25|16.8|restaurant 23, clothing 18, misc shops 17, bar 11|75|1.4 / 10|557|105|
|Augusta|Queen-College|P60 R25 M15|2.5|45|7.4|restaurant 26, misc shops 19, fast food 12, bar 9|85, one side|2.6 / 5|404|85|
|Kensington|all|P60 R25 M15|3|60|25.2|clothing 26, misc shops 23, hair/beauty 12, cafe 8|85, one side|2.1 / 2|70|43|
|Yorkville|Avenue-Yonge|P40 R25 S20 G15|1|30|7.1|restaurant 20, clothing 20, misc shops 18, cafe 9|60|3.0 / 4|944|61|
|Liberty St|all|R45 G40 S10 B5|0.4|5|3.5|office 52, restaurant 14, grocery 5, cafe 5|70|1.3 / 4|602|34|
|Mill|Distillery|R75 S15 G10|0.3|0|1.4|restaurant 29, misc shops 29, bank 29, bar 14|20|2.5 / 5|408|140|
|Fort York Blvd|all|G70 R20 S10|0.2|0|3.0|restaurant 16, office 16, hair/beauty 13, cafe 11|20, bays|3.8 / 5|1054|78|
|Bremner|all|G75 S20 M5|0.3|0|2.4|fast food 26, restaurant 26, bar 11, misc shops 11|0|4.4 / 16|974|65|
|John|Front-Queen|G40 R35 S20 P5|1|15|-|-|20|11.6 / 19|947|173|
## 12. Reference photos
50 files in `.cache/refs/streetscape/` (all `.jpg`, 1,280 px, for looking only, never to ship). Source page = `https://commons.wikimedia.org/wiki/File:` + last column.

|File|Shows|Licence, author, date|Commons file|
|---|---|---|---|
|annex-palmerston-blvd-autumn|Palmerston N, 15:52: white-globe black posts on both sides, silver maples turning, brick porches, yellow dashes, leaves in the gutter|CC BY-SA 4.0, Dillan Payne, 12 Oct 2026|Palmerston_Boulevard_in_Toronto,_October_12_2026_(01).jpg|
|bathurst-bridge-truss-red-lanes-day|Black riveted truss, coral-red track lanes with white edge line, lattice shadows on the road|CC BY-SA 4.0, Dillan Payne, 13 May 2026|RapidTO_Lanes_on_Bathurst_Street,_May_13_2026.jpg|
|bay-old-city-hall-north-day|Bay N to Queen: ribbed concrete City Hall podium left, brown Old City Hall right, patched asphalt|CC BY-SA 4.0, Dillan Payne, 22 May 2026|Bay_Street,_looking_north,_May_22_2026.jpg|
|bloor-w-annex-low-sun|Bloor at Major: painted 3-storey brick, at-grade bike lane, silver bannered pole, Mirvish towers|CC BY-SA 4.0, Dillan Payne, 21 Nov 2026|Bloor_Street_West_at_Major_Street_in_Toronto,_November_21_2026_(01).jpg|
|bloor-w-koreatown-day|At Euclid looking E: white glazed-brick strip, Korean box signs, green P sign, bike chevrons|CC BY-SA 4.0, Dillan Payne, 24 Jun 2026|Bloor_Street_West_in_Koreatown_Toronto,_June_24_2026_(03).jpg|
|bloor-w-mink-mile-bedford-day|At Bedford looking E: black cycle track between concrete walk and buffer, ROM Crystal, One Bloor West under construction|CC BY-SA 4.0, Dillan Payne, 22 May 2026|Bloor_Street,_looking_east,_May_22_2026.jpg|
|cabbagetown-metcalfe-canopy-day|Bay-and-gable red brick, ivy on a pole, granite-sett boulevard, cars parked on the W side, closed canopy|CC BY-SA 4.0, Dillan Payne, 5 Jun 2026|Metcalfe_Street_in_Cabbagetown,_June_5_2026.jpg|
|carlton-parliament-shops-day|3-storey segmental-arched brick, red hardware shop, wood pole with ~14 wires, concrete crossing slab|CC BY-SA 4.0, Dillan Payne, 5 Jun 2026|Cabbagetown_at_Carlton_and_Parliament_in_Toronto,_June_5_2026_(04).jpg|
|church-esplanade-st-lawrence-overcast|Church N: 5-storey brick warehouses, black lanterns with baskets, St James spire on the axis|CC BY-SA 4.0, Dillan Payne, 30 Sep 2026|Church_Street_at_The_Esplanade_in_Toronto,_September_30_2026.jpg|
|church-wellesley-village-day|White mansard row, rainbow flags, black bell lamps on scroll arms|CC BY-SA 4.0, Dillan Payne, 30 May 2026|Church_Street_and_Wellesley_Street_in_Toronto,_May_30_2026_(04).jpg|
|college-bathurst-wet-night|Floodlit former bank, mirror-wet junction, wire web, leaning wood pole|CC BY 4.0, Jason Zhang, 30 Dec 2022|College_St_and_Bathurst_St_northeast_corner_at_night.jpg|
|college-spadina-cn-tower-south-day|Spadina S from College: CN Tower left of the axis, green wave-blade poles, red paint on College, autumn locusts|CC BY-SA 4.0, Dillan Payne, 12 Oct 2026|College_Street_at_Spadina_Avenue_in_Toronto,_October_12_2026_(02).jpg|
|distillery-brick-lane-day|Red-purple brick paving, string lights, green pipe bridge, lantern|CC BY-SA 4.0, Dillan Payne, 30 Sep 2026|Distillery_District_in_Toronto,_September_30_2026_(10).jpg|
|dundas-e-imperial-pub-wet-night|Red neon, orange sodium cobra head, wet slab and rails|CC BY-SA 4.0, Dillan Payne, 15 Nov 2025|Imperial_Pub_Toronto,_November_15_2025.jpg|
|dundas-w-chinatown-signs-wet|Vertical Chinese signs, acorn lamps, pale slab against dark asphalt, AGO behind|CC BY-SA 4.0, Dillan Payne, 2 Sep 2026|Dundas_Street_West_in_Chinatown,_Toronto,_September_2_2026_(05).jpg|
|dvp-from-bloor-viaduct-golden-hour|DVP S from the viaduct: 3 + 3 lanes, forest walls, tall lamp masts, black sealed cracks|CC BY-SA 4.0, Dillan Payne, 23 Jul 2025|Don_Valley_Parkway_from_Prince_Edward_Viaduct,_July_23_2025_(03).jpg|
|front-e-gooderham-flatiron-day|Flatiron from the E: Front St left with trees and lanterns, Wellington St right with curving rails, copper cone, fire escapes, TD Canada Trust, Bay Wellington and L Towers|CC0, Bernard Spragg. NZ, 28 Sep 2019|Gooderham_(Flatiron)_Building.Toronto._(49145357446).jpg|
|front-w-bathurst-cn-tower-day|Front E from Bathurst: CN Tower right of the axis, yellow footbridge, CityPlace, alligator cracks, charcoal paver band|CC BY-SA 4.0, Dillan Payne, 13 May 2026|Front_Street_looking_east_at_Bathurst_Street,_May_13_2026_(02).jpg|
|front-w-the-well-cn-tower-blue-hour|The Well's lit arches left, pink-lit CN Tower, lit tower crowns, deep blue sky|CC BY-SA 4.0, Chicken4War, 1 Nov 2026|Looking_at_downtown_Toronto_at_dusk,_2026.jpg|
|front-w-union-royal-york-day|Flush grey pavers with granite bands, black planters, Royal York, Union Station, CIBC Square, L Tower|CC BY-SA 4.0, Dillan Payne, 13 May 2026|Front_Street_looking_east_near_York_Street_in_Toronto,_May_13_2026.jpg|
|gardiner-deck-eastbound-bathurst-day|Driver's view on the deck: parapets, CN Tower, white condos, blue signs|CC BY-SA 2.0, Ken Lund, 27 Sep 2016|Approaching_CN_Tower_in_Downtown_Toronto,_Ontario_(29871509762).jpg|
|gardiner-dufferin-east-skyline-overcast|From the Dufferin overpass: 3 + 3 lanes, tan barrier, whole tower order of section 9.1, LED board, cranes|CC BY-SA 4.0, Dillan Payne, 17 Dec 2025|Gardiner_Expressway_from_Dufferin_Street_Overpass,_December_17_2025_(02).jpg|
|gardiner-underside-green-girders-dan-leckie|Grey-green girders, yellow and blue bents, ladder crosswalk, smoke-white sky|CC BY-SA 4.0, Dillan Payne, 15 Jul 2026|Dan_Leckie_Way_at_Lakeshore_Blvd_in_Toronto,_July_15_2026.jpg|
|kensington-ave-shopfronts-day|Looking N: cars on the W kerb, striped awnings, broken asphalt, cable bundle|CC BY-SA 4.0, Dillan Payne, 12 Oct 2026|Kensington_Avenue_in_Toronto,_October_12_2026_(02).jpg|
|king-e-corktown-snow-504|Snowbanks, tan slush, Flexity, yellow X crossover, SkyTower under construction|CC BY-SA 4.0, Dillan Payne, 26 Jan 2026|King_Street_E_in_Corktown,_January_26_2026_(01).jpg|
|king-w-1888-rail-underpass-interior|Limestone walls, stone piers, rusty beams, amber wall packs, raised walk|CC BY-SA 4.0, Dillan Payne, 30 May 2026|King_Street_West_Rail_Underpass,_May_30_2026_(01).jpg|
|king-w-peter-golden-hour-sun-on-axis|17:46: sun straight down King, rim-lit brick, long shadows|CC BY-SA 2.0, Danielle Scott, 20 Feb 2010|King_and_Peter_2010.jpg|
|king-w-yonge-financial-canyon-day|Slate paver band, black poles, planters, Flexity, stone banks|CC BY-SA 4.0, Dillan Payne, 12 Oct 2026|King_Street_West_near_Yonge_Street_in_Toronto,_October_12_2026.jpg|
|lake-shore-under-gardiner-bay-day|Lake Shore WB under the deck at Bay: haunched caps, spalls, hanging signals, guide signs, ferry crowd|CC BY-SA 4.0, Dillan Payne, 20 Jun 2026|Lakeshore_Blvd_at_Bay_Street,_June_20_2026_(01).jpg|
|liberty-village-atlantic-ave-day|Red-brick factory with multi-pane windows, buses, hill up to King|CC BY-SA 4.0, Dillan Payne, 27 Aug 2025|Atlantic_Avenue,_Liberty_Village,_August_27_2025_(01).jpg|
|prince-edward-viaduct-deck-golden-hour|Luminous Veil masts and rods, buffered bike lane, buff parapet|CC BY-SA 4.0, Dillan Payne, 23 Jul 2025|Prince_Edward_Viaduct,_July_23_2025.jpg|
|queen-w-501-streetcar-victorian-row-day|Flexity on the slab, Victorian rows, blue patio barriers in the kerb lane|CC BY-SA 4.0, Dillan Payne, 7 Jul 2025|501_Streetcar_on_Queen_Street_West,_July_7_2025_(03).jpg|
|queen-w-brock-rain-dawn|07:17 at Brock Ave (just W of the map): sodium lamps ~30 m apart, blue-slate sky, wet slab|CC BY 2.0, Matt Wiebe, 15 Mar 2016|Queen_and_Brock_(25513277020).jpg|
|queen-w-shaw-poles-wires-day|Densest wire web, stacked crossarms, mural, special trackwork|CC BY-SA 4.0, Dillan Payne, 26 Aug 2026|Queen_Street_West_at_Shaw_Street_in_Toronto,_August_26_2026_(01).jpg|
|queens-quay-w-rees-tram-row-day|Cars left, tram slab, trees and trail right, red diamond block, transit signals|CC BY-SA 4.0, Dillan Payne, 20 Jul 2026|Streetcar_Tracks_on_Queens_Quay_at_Rees_Street,_July_20_2026.jpg|
|regent-park-river-dundas-day|29-storey dark-red tower, white mid-rise, 505 tracks, span-wire flags|CC0, Geo Swan, 15 May 2023|Highrise,_NW_corner_of_River_and_Dundas,_2023_05_15_(52899390687).jpg|
|richmond-w-one-way-shade|Richmond at York: lanes in shade, York tracks crossing, worn ladder bars, Four Seasons Centre grey brick|CC BY-SA 2.0, Dillan Payne, 8 Mar 2025|Traffic_on_Richmond_Street,_Toronto,_March_8_2025.jpg|
|riverdale-park-skyline-golden-hour|19:51 panorama: grass bowl with picnickers, forest belt, skyline, sun to the right|CC BY-SA 4.0, Dillan Payne, 23 Jul 2025|Panorama_of_Toronto_Skyline_from_Riverdale_Park,_July_23_2025.jpg|
|spadina-chinatown-row-wet|Imprinted reserve with rounded kerbs, Romanesque blocks, Chinese signs, green wave poles|CC BY-SA 4.0, Dillan Payne, 2 Sep 2026|Spadina_Avenue_north_of_Dundas_Street,_September_2_2026_(01).jpg|
|spadina-dundas-downpour-low-sun|19:06: golden rain against the sun, umbrellas, countdown signal|CC BY 2.0, (name unreadable), 26 Jul 2009|Downpour_in_Chinatown.jpg|
|spadina-king-streetcar-night|Flexity, greenish-white lamps, pale slab, wires against a brown sky|CC BY 2.0, Richard Eriksson, 29 Sep 2021|Flexity_Outlook_streetcar,_at_night,_at_Spadina_and_King,_in_Toronto_(51552049360).jpg|
|strachan-rail-bridge-cn-tower-go-train|CN Tower, green-white GO train, Garrison Crossing arch|CC BY-SA 4.0, Dillan Payne, 19 Sep 2026|Toronto_Skyline_from_Strachan_Avenue,_September_19_2026_(03).jpg|
|university-cycle-track-rain|Precast kerb and white posts, planters, purple crabapples, MAXIMUM 40, towers cut by fog|CC BY-SA 4.0, Dillan Payne, 2 Sep 2026|Cycle_Lane_on_University_Avenue_near_Dundas_Street,_September_2_2026.jpg|
|university-median-south-autumn|Telephoto S: yellow median trees, orange signs and barrels, flags|CC BY-SA 4.0, Dillan Payne, 12 Oct 2026|University_Avenue_in_Toronto,_October_12_2026_(01).jpg|
|wellington-w-tower-canyon-autumn|Dark patched asphalt, black double-arm lamp, stepped buff tower|CC BY-SA 4.0, Dillan Payne, 21 Nov 2026|Wellington_Street_in_Toronto,_November_21_2026_(02).jpg|
|yonge-dundas-screens-overcast|N from S of Dundas: white Eaton Centre wall left, green and blue LED walls, two towers under construction|CC BY-SA 4.0, Dillan Payne, 5 Dec 2026|Yonge_Street_near_Dundas_Street_in_Toronto,_December_5_2026_(01).jpg|
|yonge-gerrard-signals-signs-telephoto|Red-orange signal arms, black disc lamps, stacked blade signs|CC BY-SA 4.0, Dillan Payne, 26 Oct 2026|Yonge_Street_at_Gerrard_Street_in_Toronto,_October_26_2026_(02).jpg|
|yonge-rail-underpass-portal-winter|Two-cell portal, rusty riveted parapet, blue hoarding, sharrows, dirty snow|CC BY-SA 4.0, Dillan Payne, 28 Feb 2026|Yonge_Street_Underpass_at_USRC,_February_28_2026.jpg|
|yonge-zanzibar-blue-hour|21:00 looking S to Dundas: greenish-white disc lamps, red neon Zanzibar on the E side, screens|CC BY-SA 4.0, Arild Vågen, 4 Aug 2017|Yonge_Street_August_2017_01.jpg|
|yorkville-cumberland-day|Victorian house-shops, royal-blue globe post with pink basket, granite kerb strip, condos|CC BY-SA 4.0, Dillan Payne, 19 Sep 2026|Yorkville_in_Toronto,_September_19_2026_(07).jpg|
## 13. Sources and method
- **City of Toronto public map server** `https://gis.toronto.ca/arcgis/rest/services/`, no key needed: `cot_geospatial3/MapServer` layers 2 buildings with heights, 3 road polygons, 6 sidewalks, 9 treed area, 10 trees, 11 poles, 12 catch basins, 14 railway; `cot_geospatial7/6` streetcar track; `cot_geospatial2/49` cycling; `cot_geospatial2/35` shelters; `cot_geospatial13/79` forestry trees (species, trunk diameter); `cot_geospatial24/3` bridges and Gardiner bents; `cot_geospatial27/36` parcels; `cot_geospatial/2` centreline; `cot_geospatial11/1` Streetscape Manual assignment. Tiles: `basemap/cot_ortho_2025_color_8cm/MapServer/tile/{z}/{row}/{col}` and `basemap/cot_2020_NightTimeLight_20cm/...`.
- **City documents:** Streetscape Manual detail sheets `https://www.toronto.ca/ext/pln/streetscape/{ID}.pdf`; Lane Widths Guideline v3.0 (2025); Official Plan Map 3; Gardiner reports of 2013 (backgroundfile-57653, -98727); open data "traffic volumes at intersections for all modes" (997 counts since 2012, Open Government Licence - Toronto).
- **OpenStreetMap** (ODbL): the project's own extract in `.cache/raw/osm`, timestamp 2026-12-22 21:40 UTC, for direction, lanes, speed, rails, shops, closures, posted clearances.
- **News checks:** bike lanes on Bloor, Yonge and University still in place in Nov 2026, although the Court of Appeal allowed their removal on 14 Aug 2026 (2026 ONCA 582; earliest work spring 2027: spacing.ca 18 Nov 2026, cp24.com 14 Aug and 14 Oct 2026); street-light stock and LED plan (cbc.ca 9.7157040, electricalindustry.ca, newswire).
- **Method.** Cross-sections cut every ~10-20 m along each centreline and reduced to section medians, checked on ~70 aerial crops with a metre ruler. Sight-lines and sun ray-cast on a 2 m roof raster from 1.15 m eye height, built from City heights plus six towers; that raster was then corrected with OSM building-part heights and used for the street walls of table A and the tower lists of 9.1, but the sun table (8.2) and the percentages of 9.2 were not recomputed. Colours read from sunlit patches in ~150 photos. The tower bearings agree with the Dec 2025 photo within 0.4 degrees, the sun model with the King / Peter photo within 1 degree, rail gauge measured on the aerial 1.48-1.54.
## 14. Not verified, treat as (est.)
- Façade mix, sign and awning density, parking occupancy and people per 100 m are visual or derived estimates, +/-10 points or a factor of 1.5.
- Night colours are from 2020; streets relit since then are unknown. Lamp lumens, haze extinction, leaf dates and light-under-the-deck values were not measured on site.
- Gardiner deck and soffit heights, underpass depth and lengths marked (est.), DVP curve radii and river width.
- The posted-clearance values, one-way sections and closures come from map tags only, not from signs seen in photos.
- Lamp and paver codes are the City's design standard; about one in four streets may still show older hardware (est.).
- Direct-sun minutes in the core (8.2) and the single percentages of 9.2 use uncorrected heights; the five street-wall medians marked `*` in table A are towers over podiums; heights of 8 Elm and Concord Sky were read from one photo (+/-10 m), the state of Forma East is unknown.
- Construction moves fast: SkyTower, One Bloor West, 8 Elm, Concord Sky, Ontario Line sites (Queen from York to Church, King / Bathurst, Queen / Spadina, Moss Park, Corktown) look different every month; the dossier describes Oct-Dec 2026.
- Coordinates marked (est.) were read off the map by eye; all others come from City or OSM geometry.
