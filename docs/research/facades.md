# Toronto building typologies as a parametric facade grammar

22 facade families, the rules that pick one for every building, and the numbers to build them. Written 2026-12-22. Counts are for the playable outline (`REGION` in `tools/city/config.py`): 23,660 OSM footprints of 12 m² and more. City outlines cut along the lot lines give more units, mostly houses and shops, so compare shares per neighbourhood and not totals.

**Marks.** `[M]` = I measured or counted it, either in the photos of section 14 or in the project's own City/OSM data. `[n]` = source n in section 15. `(est.)` = judgement or memory, not checked. `[K]` = general knowledge of a named building, not checked against a photo.
**Units.** Metres unless stated. Colours: hex is sRGB, "linear" is linear-light albedo. Y = luminance of the linear colour. VLT = visible light transmitted, R = visible light reflected at normal incidence (all surfaces of the unit together). Scene radiance 1.0 = 100 cd/m². World frame as in docs/ARCHITECTURE.md: +x east along Queen, +z toward the lake, origin Bay and Queen.
**Overlap.** Named landmarks (TD, FCP, Canada Life, 401 Richmond, City Hall, Distillery and so on) belong to the landmarks dossier. They appear here only as evidence for a family.
**Where to look.** Class picker: 1, 2, 14. Facade shader and geometry: 3 to 6, 12. Shopfronts and signs: 7. Roofs, backs: 8. Night: 9. Dirt, graffiti: 10. Check list: 11. Differences to the present code: 13. Photos: 15.
## 0. What decides whether it looks like Toronto
1. The city is low and made of brick. Of 23,660 footprints 16,180 (68 %) are low houses and only 1,221 (5 %) reach 30 m `[M]`. Brick is the wall of 90 % of low buildings off the main streets and 93 % on them (n = 1,359 tagged) `[M]`. Tagged brick colours on low buildings (n = 205): red .69, buff .16, brown .08, grey .02, black .02, white .01, other .02 `[M]`.
2. But the screen is filled by towers. Expected share of all wall area: glass condo towers 24 % (28 % in the core), houses F08+F09+F21+F22 23 % (17 %), offices F02+F04 15 % (18 %): real footprints and heights `[M]` x the mix of section 2 (est.). Build F01 first, then F08/F09, then F04/F02, F13, F05, F12, F07.
3. Shops stand on narrow lots: median frontage Queen W 6.1, College 6.2, Dundas W 6.1, Yonge 8.1, Kensington Ave 5.2; the narrowest tenth is under 3.8 to 4.9 `[M]`. OSM merges many of them, so split wide main-street footprints (2.6). Every lot has its own colour, cornice height (steps of .1 to .6), sign and window size.
4. A house is `floor raised .8-1.0`, eave 7.3, ridge 10.8 (medians, `[M]`). The City height of a pitched house is about its mean roof height: ridge = 1.33 x that number (median) `[M]`. Do not put a flat roof at the attribute height.
5. A condo storey is 2.95 and shows one bright horizontal line per floor: slab edge or upstand .20 to .70 high, albedo .45 to .75, next to glass that reads .03 to .15. The line is what you see from 500 m, not the windows.
6. Glass is not flat. Neighbouring panes differ by about .0025 rad (1 sigma), each pane bulges by .002 to .004 rad at its edges, and tempered panes ripple with a .29 m period `[M]`. Office glass of the 1960s-70s reaches .010 rad `[M]`.
7. By day most condo panes show white drapes or blinds (about 90 % at INDX, 45 % visibly closed at Waterpark) `[M]`. A tower of empty dark rooms is wrong.
8. In the evening 40 to 50 % of windows are lit, not 80 %: condo .39 lit + .22 dim (237 windows), 1960s slabs .47 + .13 (306), office windows .45 to .52 `[M]`. By 01:00 homes are at .11 to .14.
9. Office light comes in runs of 3 to 14 neighbouring modules, not as random dots `[M]`.
10. Mortar is thin. In an Edwardian wall the light line is 4.5 to 7 mm on a 72 mm course; the bond is common bond with a header course every sixth row `[M]`. Brick faces inside one wall range from Y .08 (25th percentile) to .23 (75th) `[M]`.
11. Signs are legally dim: at most 300 cd/m² (3 scene units) from sunset to sunrise, and off from 23:00 to 07:00 unless the business is open [1].
12. Side walls matter as much as fronts. Lots are uneven in height, so 1 to 2 storeys of blank common-brick side wall, murals, tags, ducts and chimneys show above most neighbours on Queen, Dundas, Spadina and Kensington.
13. Overhead: wooden poles with 3 crossarms and transformers (584 Dundas W `[M]`) and up to 10 to 15 cables cross in front of the facades on the older main streets and lanes, and street trees hide 30 to 60 % of the house fronts from May to October (est.).
## 1. The families
Expected count and wall share come from running the rules of section 2 over the real footprints: they are the target histogram, not a census. "core" = without Davenport, Rosedale, Leslieville, Dufferin Grove, Seaton and the Port Lands. Repo class = name in `data/building_classes.json`.

| id | family | repo classes | built | storeys | expected n | wall % all / core |
|---|---|---|---|---|---|---|
| F01 | glass window-wall condo tower | glass_condo, podium_condo | 1998+ | 12-80 | 445 | 24.0 / 28.0 |
| F02 | glass curtain-wall office | glass_office | 1975+ | 10-60 | 108 | 6.9 / 8.0 |
| F03 | black Miesian steel tower | black_steel | 1962-75 | 15-56 | 11 | 0.6 / 0.7 |
| F04 | white, stone or precast grid office, hotel | precast_office, hotel | 1955-95 | 8-35 (72) | 158 | 8.2 / 9.6 |
| F05 | concrete or brick slab apartments | slab_apartment | 1955-80 | 7-33 | 325 | 6.1 / 5.8 |
| F06 | brick-and-beam warehouse, loft | warehouse | 1885-1930 | 3-8 (12) | 351 | 2.7 / 2.8 |
| F07 | main-street shop row | shop_row, theatre | 1868-1930 | 2-3 (4) | 1462 | 2.9 / 2.5 |
| F08 | bay-and-gable, Annex and Queen Anne house | bay_gable, annex_house | 1875-1905 | 2.5-3 | 6209 | 9.4 / 8.0 |
| F09 | Edwardian porch house, foursquare, semi | foursquare | 1900-30 | 2.5 | 4818 | 6.7 / 3.0 |
| F10 | Romanesque or Gothic stone and brick | institutional_stone, church, school | 1855-1935 | 2-4 + tower | 341 | 2.0 / 1.9 |
| F11 | Beaux-Arts and Deco limestone | limestone_bank | 1900-35 | 1-15 (34) | 115 | 2.2 / 2.5 |
| F12 | brutalist and plain concrete | institutional_modern, school | 1960-80 | 2-15 | 286 | 4.9 / 5.6 |
| F13 | contemporary mid-rise | midrise_condo | 2000+ | 5-14 | 497 | 6.3 / 6.5 |
| F14 | retail base, mall, tower podium | modern_retail, podium zone of F01 F02 | 1975+ | 1-4 | 257 | 1.9 / 2.1 |
| F15 | parking garage | parking | 1955-90 | 2-8 | 30 | 0.4 / 0.4 |
| F16 | industrial shed, works | industrial, utility | 1890+ | 1-2 | 216 | 1.0 / 0.8 |
| F17 | hospital, modern institution | hospital, institutional_modern (glass) | 1955+ | 4-22 | 182 | 2.7 / 2.9 |
| F18 | 1945-90 commercial infill, corner strip | small_office | 1945-90 | 1-5 (9) | 790 | 1.8 / 1.5 |
| F19 | walk-up apartment house | walkup | 1905-60 | 3-5 | 672 | 1.6 / 1.5 |
| F20 | lane garage, shed | laneway_garage | any | 1 | 1479 | 0.5 / 0.3 |
| F21 | worker cottage, mansard or Georgian row | cottage, mansard_row | 1840-90 | 1.5-2.5 | 2586 | 4.0 / 3.0 |
| F22 | modern townhouse, infill house | townhouse | 1965+ | 2.5-4 | 2204 | 3.4 / 2.7 |
## 2. Choosing a family
### 2.1 Order of evidence
First hit wins, later steps only narrow the draw.
1. Pinned building (section 13 and the landmarks dossier).
2. City heritage register point within 12 m of the footprint (`.cache/raw/city/bld/heritage.json`, 8,460 points in the outline, 8,302 with a year). About 1,280 name a type (terrace or row house 643, main street commercial row 245, block 66, church 88, warehouse or factory 84, cottage 51, bank 47, apartment 33, school 30, bay-and-gable 15), another 1,540 only say house, semi or detached. Regex to family: `main street commercial (row|block)` F07; `warehouse|factory|industrial` F06; `bay.and.gable` F08; `terrace|row ?hous` F21 when <=2 storeys, else F08; `Ontario house|cottage` F21; `church|synagogue|place of worship` F10; `bank` F11; `school` F10 before 1935, F12 after 1955; `apartment` F19 before 1945, F05 after; `semi|detached|house` F08 before 1900, F09 from 1900. Year alone: office before 1940 F11, 1960-75 F03/F04.
3. OSM `building=` tag: `garage garages carport shed hut` F20 | `parking` F15 | `church cathedral chapel synagogue` F10 | `temple` .5 F10 .5 F18 | `mosque` F18 | `hospital` F17 | `warehouse` .6 F06 .4 F16 | `industrial` .8 F16 .2 F06 | `school` .4 F12 .3 F10 .3 F17 | `kindergarten` F17 | `roof` none (canopy).
4. OSM tag as a filter on the draw of step 5: `office`, and `commercial` from 13 m up: keep F02 F03 F04 F06 F11 F12 F18 | `apartments residential dormitory`: keep F01 F05 F06 F12 F13 F19 F22 from 13 m up, F08 F19 F21 F22 below | `house detached semidetached_house terrace bungalow` below 14.5 m: keep F08 F09 F19 F21 F22 | `retail supermarket`: from 30 m .6 F14 .25 F01 .15 F04, below keep F06 F07 F08 F11 F14 F18 | `university college public civic government`: keep F08 F10 F11 F12 F13 F17. OSM `building:material` (2,061 values) and `building:colour` (901) then override wall and colour.
5. Draw from mix(area, form class) x geometry multipliers, normalised, with a hash of the building id.
6. Row pass (2.6).
### 2.2 Form class
```
h    = City height, else OSM height, else levels*3.1+0.6, else (area<62 ? 3 : 8)
main = footprint within 16.5 m of the centreline of a shopping segment of 2.5 (27 m on Spadina)
G    = (area<75 and h<4.7 and not main) or (garage|shed|carport|hut|greenhouse tag and area<140)   n= 1707 -> F20, unless tagged house or apartments
T    = h>=30                                                                                      n= 1221
M    = 13<=h<30                                                                                   n= 1357
S    = main and no house tag and area<=900                                                        n= 2348
B    = area>620                                                                                   n=  847
R    = everything else                                                                            n=16180
```
Test in the order G, T, M, S, B, R. In my OSM join 11,041 footprints (47 %) have neither height nor levels. Where a building really has none, draw it as 2 storeys (.72), 3 storeys (.20), 1 storey (.08) instead of a flat 8 m. Tagged storeys `[M]`: Annex houses 2 st .85, 3 st .12; shops on Queen W 1/2/3 st = .06/.49/.43, Yonge .07/.49/.44, Dundas W and Ossington in Trinity Bellwoods .12/.71/.17, Dovercourt .07/.37/.56, Riverside .10/.31/.59.
### 2.3 Geometry multipliers
Multiply the mix entries, then normalise. a = footprint area, L/W = sides of the minimum rectangle.
- **T**: a<900: F01 F13 x1.25, F02 F03 F04 F11 x.5, F17 x.15. a>2000: F02 F03 F04 F11 x1.6, F12 F17 x2, F01 x.8, F05 x.5. L/W>=2.2 and 13<=W<=24 and h<=95: F05 x3, F01 x.6, offices x.4. L/W<1.3: offices x1.4, F05 x.7. h<45: F13 x3, F06 x2, F01 x.5, F03 x.4. h>=60: F06 F13 = 0. h>=95: F05 x.08, F12 F17 x.15, F01 x1.3.
- **M**: h>=20: F07 F08 F16 F18 F19 x.1. a<350: F07 F08 F19 x1.6, F02 F04 F06 F12 F15 F17 x.35. a>1500: F12 F15 F16 F17 x1.8, F07 F08 F19 x.1. W<30: F15 = 0.

Why these cuts: tower plates `[M]`: apartments (n=584) <600/900/1300/2000/3500/more m² = 11/18/25/25/14/6 %, offices (n=185) 4/10/15/24/32/15 %. L/W <1.3/1.8/2.5/3.5/more: apartments 25/30/21/15/8 %, offices 41/37/16/5/2 %. Medians: CityPlace 1,401 m², L/W 1.47, 112 m; St James Town 1,399 m², 2.80, 70 m; Financial District 1,530 m², 1.38, 76 m.
### 2.4 Mix per area and form class
Machine-readable: `area ; boxes x0,z0,x1,z1 ; class family:share ...`. Boxes are listed in test order, the first box that contains the footprint centre wins; together they cover the whole outline. All shares are estimates from photos, heritage points, tags and tower statistics.

```
Queen West ; -4500,2,-440,98 ; T 13:.50 01:.35 04:.05 17:.05 12:.05 ; M 07:.42 13:.26 06:.08 18:.08 17:.06 10:.05 12:.03 04:.02 ; S 07:.76 18:.10 14:.05 08:.04 11:.03 10:.01 16:.01 ; R 07:.45 08:.25 21:.15 18:.10 22:.05 ; B 14:.28 18:.24 06:.16 10:.12 12:.12 17:.08
Chinatown ; -1335,-1021,-1180,2 -1258,-485,-880,-380 ; T 12:.30 13:.30 05:.20 04:.20 ; M 07:.35 18:.20 06:.15 12:.10 13:.10 04:.05 10:.05 ; S 07:.55 18:.30 08:.08 14:.05 11:.02 ; R 08:.50 21:.25 07:.15 22:.10 ; B 18:.45 14:.20 12:.15 10:.10 06:.10
St James Town ; 995,-2020,1450,-1406 ; T 05:.92 01:.08 ; M 05:.60 19:.40 ; S 18:.60 07:.40 ; R 08:.40 22:.30 14:.20 19:.10 ; B 18:.40 14:.30 15:.30
Distillery ; 1437,585,1842,800 ; T 01:.90 13:.10 ; M 06:1 ; S 06:1 ; R 06:1 ; B 06:1
CityPlace ; -1900,800,-1035,1290 ; T 01:.94 13:.04 02:.02 ; M 13:.50 01:.28 17:.14 15:.04 02:.04 ; S 14:1 ; R 22:.60 14:.40 ; B 14:.60 17:.40
University Avenue ; -565,-990,-330,745 ; T 04:.42 02:.17 17:.14 12:.10 11:.09 01:.08 ; M 04:.30 12:.15 17:.15 11:.12 02:.10 10:.06 13:.06 06:.06 ; S 14:1 ; R 14:.50 18:.30 10:.20 ; B 14:.36 17:.18 10:.14 12:.14 15:.12 16:.06
South Core ; -1035,745,250,1080 ; T 01:.45 02:.45 04:.10 ; M 02:.40 12:.18 15:.17 13:.15 04:.10 ; S 14:1 ; R 14:.80 18:.20 ; B 14:.50 15:.25 12:.25
Harbourfront ; -2680,1290,230,2100 -1035,1080,230,2100 230,860,1500,2100 ; T 01:.62 12:.12 04:.10 02:.08 05:.04 13:.04 ; M 13:.36 12:.15 16:.12 04:.11 02:.10 11:.08 15:.08 ; S 14:.70 18:.30 ; R 22:.45 14:.35 16:.20 ; B 16:.44 14:.26 12:.16 17:.14
Exhibition ; -4500,860,-2680,2300 -2680,1240,-1900,2300 ; T 02:.50 04:.50 ; M 11:.35 16:.35 12:.20 02:.10 ; S 14:1 ; R 16:.50 11:.25 14:.15 10:.10 ; B 16:.52 11:.26 12:.22
Fort York ; -2680,790,-1900,1240 ; T 01:.85 13:.15 ; M 13:1 ; S 14:1 ; R 22:.45 14:.30 16:.25 ; B 14:.50 17:.30 16:.20
Liberty Village ; -4000,397,-2677,860 ; T 01:.85 13:.12 02:.03 ; M 06:.42 13:.38 16:.08 02:.05 15:.04 18:.03 ; S 07:.40 06:.30 14:.30 ; R 22:.70 06:.18 16:.12 ; B 06:.46 16:.30 18:.14 14:.10
Financial District ; -440,52,250,745 ; T 01:.07 02:.31 03:.10 04:.34 11:.13 12:.02 06:.03 ; M 11:.34 04:.18 02:.12 06:.12 07:.10 12:.05 15:.04 10:.03 18:.02 ; S 14:.45 11:.35 07:.20 ; R 14:.55 11:.25 18:.20 ; B 14:.36 17:.18 10:.14 12:.14 15:.12 16:.06
Entertainment District ; -1258,98,-440,800 -1900,98,-1258,800 ; T 01:.62 02:.13 04:.08 06:.07 13:.07 05:.01 11:.01 12:.01 ; M 06:.47 13:.18 07:.08 18:.05 02:.06 04:.05 12:.03 15:.04 10:.02 11:.02 ; S 07:.52 06:.20 18:.10 14:.10 08:.08 ; R 21:.34 08:.24 06:.18 22:.14 18:.10 ; B 14:.26 06:.26 18:.16 15:.10 10:.08 17:.08 12:.06
Niagara ; -3200,98,-1900,800 ; T 01:.55 13:.42 05:.03 ; M 13:.45 06:.30 16:.08 19:.07 05:.05 10:.05 ; S 07:.40 08:.30 18:.20 14:.10 ; R 21:.38 08:.30 22:.25 06:.04 09:.03 ; B 06:.34 16:.26 18:.16 17:.12 14:.12
Parkdale edge ; -4500,98,-3200,397 -4500,397,-4000,860 ; T 01:.62 13:.35 05:.03 ; M 13:.55 05:.15 19:.15 06:.15 ; S 07:.40 18:.40 14:.10 16:.10 ; R 08:.35 22:.35 21:.15 09:.15 ; B 16:.40 18:.30 06:.15 17:.15
Kensington ; -1895,-1021,-1335,2 ; T 05:.45 17:.35 13:.15 12:.05 ; M 07:.20 17:.17 05:.14 13:.13 10:.10 18:.10 19:.07 06:.05 12:.04 ; S 08:.45 07:.25 18:.22 16:.03 14:.03 10:.02 ; R 08:.50 21:.30 22:.10 19:.04 09:.03 18:.03 ; B 16:.24 10:.18 12:.16 18:.16 06:.12 17:.08 14:.06
U of T ; -1258,-2030,-330,-990 -330,-2030,-90,-1400 ; T 12:.35 17:.30 05:.10 01:.10 13:.10 04:.05 ; M 10:.44 17:.25 12:.15 11:.06 13:.05 19:.05 ; S 07:.40 08:.40 18:.10 10:.10 ; R 08:.45 17:.16 10:.16 09:.13 21:.05 22:.05 ; B 10:.42 17:.26 12:.24 11:.08
Discovery District ; -720,-990,-64,-404 -330,-1400,-64,-990 ; T 17:.55 04:.15 02:.10 01:.08 05:.07 12:.05 ; M 17:.42 04:.16 12:.11 10:.08 11:.08 15:.05 13:.05 06:.05 ; S 07:.50 08:.30 18:.20 ; R 08:.45 18:.20 17:.20 10:.15 ; B 17:.50 10:.20 12:.20 14:.10
Grange/McCaul ; -1180,-990,-64,52 ; T 05:.35 01:.20 13:.15 12:.15 17:.10 04:.05 ; M 05:.18 13:.15 17:.13 12:.12 10:.12 06:.10 07:.08 19:.07 18:.05 ; S 07:.42 08:.33 18:.20 14:.05 ; R 08:.50 21:.32 22:.12 19:.06 ; B 16:.24 10:.18 12:.16 18:.16 06:.12 17:.08 14:.06
Yorkville ; -457,-2720,300,-2020 ; T 01:.50 04:.16 05:.14 13:.08 12:.05 02:.05 11:.02 ; M 13:.28 04:.15 07:.15 10:.10 05:.08 18:.08 12:.07 19:.05 11:.04 ; S 08:.35 14:.25 07:.22 18:.15 11:.03 ; R 08:.42 21:.22 22:.22 09:.08 19:.06 ; B 14:.34 10:.20 17:.16 12:.16 18:.14
Annex ; -1895,-3000,-457,-2030 -1895,-2030,-1258,-1021 ; T 05:.80 12:.08 13:.07 01:.05 ; M 19:.30 08:.22 05:.18 10:.12 13:.08 12:.05 18:.05 ; S 07:.58 08:.17 18:.15 14:.05 16:.03 11:.02 ; R 08:.52 09:.27 22:.08 19:.06 21:.05 10:.02 ; B 10:.26 16:.20 12:.18 18:.18 17:.10 06:.08
Yonge corridor ; -90,-2020,330,52 ; T 01:.58 04:.15 05:.12 02:.07 12:.04 11:.02 13:.02 ; M 07:.35 04:.12 13:.12 12:.08 11:.08 05:.07 18:.06 19:.05 15:.05 02:.02 ; S 07:.72 18:.14 14:.10 11:.04 ; R 08:.35 07:.20 21:.20 18:.13 22:.12 ; B 14:.34 18:.24 12:.14 10:.14 15:.14
Church-Wellesley ; 330,-2020,995,-956 ; T 05:.45 01:.40 13:.06 04:.05 12:.02 11:.02 ; M 19:.28 05:.25 13:.12 07:.10 10:.07 12:.06 04:.06 18:.03 15:.03 ; S 07:.50 18:.22 08:.20 14:.08 ; R 08:.45 22:.16 21:.14 09:.10 19:.10 18:.05 ; B 16:.24 10:.18 12:.16 18:.16 06:.12 17:.08 14:.06
Garden District ; 330,-956,1315,52 ; T 01:.40 05:.30 12:.10 13:.08 04:.07 17:.05 ; M 13:.16 12:.14 05:.12 07:.12 17:.10 06:.10 19:.10 10:.08 15:.04 04:.04 ; S 07:.52 18:.25 08:.12 14:.06 06:.03 11:.02 ; R 08:.42 21:.30 22:.15 19:.08 09:.03 18:.02 ; B 16:.24 10:.18 12:.16 18:.16 06:.12 17:.08 14:.06
Cabbagetown ; 995,-1406,2200,-707 1315,-956,1428,-404 ; T 05:.90 13:.10 ; M 05:.25 19:.25 08:.20 10:.18 13:.12 ; S 07:.62 18:.20 08:.12 14:.04 11:.02 ; R 08:.48 21:.32 22:.11 09:.06 19:.03 ; B 10:.26 16:.20 12:.18 18:.18 17:.10 06:.08
Regent Park ; 1315,-707,2200,52 ; T 13:.50 01:.35 05:.15 ; M 13:.60 05:.13 17:.12 19:.05 10:.05 12:.05 ; S 07:.60 18:.25 14:.08 16:.04 08:.03 ; R 22:.65 21:.15 08:.15 19:.05 ; B 17:.34 14:.24 10:.18 18:.14 16:.10
St Lawrence ; 250,52,1319,860 ; T 01:.38 13:.27 04:.13 02:.08 05:.05 06:.04 12:.03 11:.02 ; M 06:.28 13:.33 07:.13 04:.06 15:.05 18:.04 10:.04 12:.04 11:.03 ; S 07:.45 06:.35 18:.12 14:.08 ; R 22:.45 06:.15 21:.15 08:.15 18:.10 ; B 14:.28 06:.24 15:.14 17:.12 12:.12 10:.10
Corktown ; 1319,52,1830,585 ; T 13:.50 01:.50 ; M 13:.50 06:.30 10:.10 16:.10 ; S 07:.60 08:.15 18:.15 06:.05 16:.05 ; R 21:.62 08:.18 22:.12 06:.05 18:.03 ; B 16:.40 06:.24 10:.18 18:.18
West Don Lands ; 1319,330,2300,860 1830,52,2300,860 ; T 13:.70 01:.30 ; M 13:.80 17:.10 06:.05 16:.05 ; S 07:.50 14:.30 18:.20 ; R 21:.50 22:.40 16:.10 ; B 17:.40 16:.30 06:.30
Trinity Bellwoods ; -3440,-551,-1895,2 ; T 13:.70 05:.30 ; M 13:.30 10:.20 19:.20 05:.10 06:.10 07:.10 ; S 07:.74 18:.12 08:.06 14:.05 16:.02 11:.01 ; R 08:.48 21:.17 09:.17 22:.13 18:.05 ; B 10:.26 16:.20 12:.18 18:.18 17:.10 06:.08
Little Italy ; -3110,-1620,-1895,-551 ; T 05:.60 13:.20 17:.20 ; M 19:.25 10:.25 13:.15 05:.15 07:.15 06:.05 ; S 07:.68 18:.17 08:.09 14:.04 11:.02 ; R 09:.40 08:.31 22:.12 21:.10 18:.04 19:.03 ; B 10:.26 16:.20 12:.18 18:.18 17:.10 06:.08
Palmerston/Seaton ; -3110,-3000,-1895,-1620 ; T 05:.70 13:.30 ; M 19:.30 10:.22 05:.18 13:.15 07:.10 08:.05 ; S 07:.55 18:.18 08:.18 16:.05 14:.04 ; R 09:.42 08:.33 21:.10 22:.10 19:.03 18:.02 ; B 10:.26 16:.20 12:.18 18:.18 17:.10 06:.08
Dufferin Grove/Dovercourt ; -4500,-3100,-3110,2 ; T 05:.55 13:.35 01:.10 ; M 13:.26 05:.20 19:.20 10:.14 07:.10 06:.10 ; S 07:.60 18:.20 08:.10 16:.06 14:.04 ; R 09:.45 08:.25 21:.15 22:.10 18:.05 ; B 10:.26 16:.20 12:.18 18:.18 17:.10 06:.08
Davenport north ; -4500,-4000,-457,-3000 ; T 05:.60 13:.40 ; M 13:.30 05:.25 19:.20 10:.13 06:.12 ; S 07:.45 18:.25 16:.13 08:.12 14:.05 ; R 09:.52 21:.20 22:.13 08:.10 18:.05 ; B 16:.30 10:.20 18:.20 12:.16 06:.14
Rosedale/Summerhill ; -457,-4000,2300,-2020 1450,-2020,2300,-1406 ; T 05:.50 01:.40 13:.10 ; M 05:.30 19:.25 13:.25 10:.12 08:.08 ; S 07:.70 14:.15 18:.15 ; R 09:.55 08:.18 22:.15 21:.07 19:.05 ; B 10:.26 16:.20 12:.18 18:.18 17:.10 06:.08
Riverside/Leslieville ; 2200,-4000,3400,860 ; T 05:.70 13:.20 01:.10 ; M 13:.26 19:.24 05:.20 10:.14 06:.12 07:.04 ; S 07:.68 18:.16 08:.06 16:.05 14:.05 ; R 09:.35 08:.28 21:.22 22:.12 18:.03 ; B 10:.22 16:.24 18:.20 06:.14 12:.12 17:.08
Port Lands ; 1500,860,4000,3000 ; T 16:1 ; M 16:.80 12:.20 ; S 16:1 ; R 16:.80 18:.20 ; B 16:.85 12:.15
```
### 2.5 Shopping segments
Axis coordinate ranges with at least 6 shop-like map points per 100 m (both sides), from OSM `[M]`. Everything else on these streets counts as R/M/T/B.

```
Queen Street West x -3960..-480 | Queen Street East x 180..700 1000..1150 1280..1580 2200..2760 | King Street West x -3000..-2850 -2350..-750
King Street East x 250..450 700..1320 1600..1700 | Dundas Street West x -4000..-2980 -2760..-950 -800..170 | Dundas Street East x 180..650 850..1000
College Street x -4000..-3840 -3600..-1150 | Carlton Street x 180..460 1300..1500 | Bloor Street West x -3960..-1250 -600..160 | Bloor Street East x 160..450
Harbord Street x -1900..-1280 | Dupont Street x -1300..-850 | Gerrard Street East x 450..600 1350..1500 2450..2760 | Gerrard Street West x -190..170
Wellesley Street East x 165..500 | Front Street East x 180..900 | Baldwin Street x -1560..-1250 -900..-690 | Yorkville Avenue x -450..0 | Cumberland Street x -450..50
Elm Street x -190..170 | Danforth Avenue x 2450..2760 | Yonge Street z -3250..-2200 -2020..0 50..650 | Spadina Avenue z -1050..420
Bathurst Street z -3000..-2800 -2250..-1900 -1100..-950 -640..-460 -60..160 | Ossington Avenue z -2100..-1960 -1240..-1080 -640..60 | Dovercourt Road z -2100..-1950
Parliament Street z -1450..-640 -500..-300 -150..60 | Church Street z -2000..-1850 -1720..-950 50..750 | Augusta Avenue z -1050..-430 | Kensington Avenue z -740..-400
Avenue Road z -2750..-2450 | Broadview Avenue z -2050..-1900 -760..-340 0..80 | Christie Street z -2100..-1990 | John Street z -50..500
Sherbourne Street z -2050..-1880 50..450 | Portland Street z 0..560
```
### 2.6 Lots, rows and which wall is the front
True lot frontage in metres, from City parcels, p10 / p25 / p50 / p75 / p90 `[M]`:

| street | frontage | street | frontage |
|---|---|---|---|
| Queen W | 4.3 / 4.8 / 6.1 / 8.8 / 15.2 | Euclid, Manning, Shaw (F08 F09) | 4.4 / 5.1 / 5.8 / 6.8 / 7.9 |
| Queen E | 4.4 / 5.0 / 6.3 / 10.7 / 18.1 | Markham | 4.6 / 5.2 / 6.0 / 7.5 / 9.7 |
| College | 4.9 / 5.4 / 6.2 / 7.9 / 16.0 | Ossington | 4.6 / 5.1 / 5.8 / 6.8 / 8.7 |
| Dundas W | 4.4 / 5.1 / 6.1 / 8.6 / 17.8 | Albany (Annex) | 4.8 / 5.9 / 7.1 / 8.1 / 9.9 |
| Bloor W | 4.8 / 5.4 / 6.3 / 9.3 / 15.7 | Howland (Annex) | 5.0 / 6.0 / 7.1 / 8.2 / 10.5 |
| Yonge | 4.3 / 5.7 / 8.1 / 15.2 / 27.0 | Huron | 5.3 / 6.7 / 7.7 / 10.9 / 23.3 |
| Spadina | 4.7 / 5.3 / 7.0 / 15.2 / 26.8 | Palmerston Blvd (F09) | 8.0 / 10.0 / 10.8 / 11.9 / 13.7 |
| King W | 4.5 / 6.0 / 9.1 / 19.3 / 30.5 | Metcalfe (Cabbagetown) | 4.5 / 4.9 / 5.3 / 6.6 / 12.3 |
| Church | 5.2 / 6.5 / 11.0 / 22.7 / 32.7 | Sumach | 4.4 / 4.8 / 5.6 / 7.5 / 24.6 |
| Parliament | 4.2 / 5.2 / 6.1 / 10.6 / 24.0 | Bright (Corktown) | 4.1 / 4.4 / 4.6 / 6.6 / - |
| Kensington Ave | 3.8 / 4.7 / 5.2 / 6.2 / 7.9 | Percy (Corktown) | 4.1 / 4.2 / 4.3 / 5.8 / - |
| Augusta | 4.3 / 4.7 / 6.0 / 8.6 / 19.7 | | |

Lot depth 30 to 40 (est.). `buildings_plan.py` already cuts the City outlines along the parcels; the splitting rules below are the fallback for merged OSM footprints. Shop fronts stand 9.4 to 10.6 from the street centreline (median per street, College W up to 13 to 16) `[M]`.
- **Shop polygon wider than 8.8** on a segment: n = round(width / lot), lot drawn from 4.6 to 6.4 (Yonge 5 to 8); give each lot its own F07/F08/F18 draw, storefront, parapet step and colour. The parcel layer has the true lines.
- **House polygon** 8.8 to 13 wide = semi-detached pair: two mirrored units (doors together or bays together). Over 13 = row: n = round(width / 5.3).
- **Row pass**: footprints that touch (gap <.3), same form class, height difference <.8, width ratio .8 to 1.25: same family, storeys, window rhythm and roof as the left neighbour; new wall colour for 30 %, new trim colour for 70 %, new porch for 40 %. Rows of 2 to 10 identical units are the norm: 4 at 1118-1124 Queen E, 5 on Shaw `[M]`. The unit pattern on Yonge repeats every two shops with a brick pier and a firewall stub between them [5].
- **Front** (street): best brick, stone dressings, bays, cornice. **Flank**: darker common brick, no dressings, 0 to 3 small windows, chimney flues, 60 % blank. **Rear**: common brick or stucco, 1 to 2 storey narrower wing (3.7 wide x 5.2 deep on a 5.4 x 8.5 main block, 1883 row [8]), siding additions, decks, steel stairs, ducts. A wall that touches a neighbour gets no windows; the part above the neighbour's roof is flank.
- Towers have four fronts, except F05: two long balcony faces and two blank or slotted end walls 13 to 24 wide.
### 2.7 Resulting family probability per neighbourhood
Percent of buildings (count-weighted), n = footprints. Test against this table: run the generator, histogram it, compare. The other areas follow from 2.4.

| area | n | 01 | 02 | 03 | 04 | 05 | 06 | 07 | 08 | 09 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 | 22 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Financial District | 128 | 4 | 23 | 6 | 25 |  | 4 | 1 |  |  | 1 | 18 | 6 |  | 6 | 1 |  | 1 | 2 |  | 2 |  |  |
| Entertainment District | 403 | 15 | 5 |  | 3 |  | 22 | 7 | 10 |  | 1 | 1 | 2 | 7 | 3 | 1 |  |  | 5 | 1 | 3 | 10 | 4 |
| CityPlace | 60 | 59 |  |  |  |  |  |  | 1 |  | 1 |  | 1 | 7 | 11 |  |  | 3 |  | 1 | 7 | 1 | 8 |
| Harbourfront | 183 | 18 | 4 |  | 5 | 1 | 1 |  | 1 |  |  | 1 | 11 | 7 | 12 | 1 | 12 | 1 |  | 1 | 10 | 1 | 13 |
| Queen West | 403 | 1 |  |  |  |  | 2 | 58 | 8 |  | 1 | 2 | 1 | 4 | 4 |  | 1 | 1 | 9 |  | 4 | 3 | 1 |
| Kensington | 596 |  |  |  |  | 2 | 1 | 8 | 39 | 2 | 2 |  | 1 | 1 | 1 |  | 1 | 1 | 7 | 3 | 8 | 17 | 6 |
| Chinatown | 219 |  |  |  | 1 |  | 3 | 38 | 15 |  | 1 | 1 | 2 | 1 | 4 |  |  |  | 21 |  | 4 | 6 | 3 |
| Annex | 3315 |  |  |  |  | 2 |  | 4 | 46 | 21 | 2 |  | 1 | 1 |  |  |  |  | 1 | 6 | 5 | 4 | 7 |
| Yorkville | 463 | 5 | 1 |  | 4 | 3 |  | 3 | 26 | 4 | 2 | 1 | 3 | 6 | 4 |  |  | 1 | 3 | 5 | 7 | 11 | 11 |
| U of T | 328 | 1 |  |  |  | 1 |  | 1 | 26 | 6 | 20 | 2 | 13 | 3 |  |  |  | 16 |  | 1 | 5 | 3 | 2 |
| Discovery District | 85 | 7 | 5 |  | 9 | 4 | 2 | 7 | 13 |  | 7 | 4 | 7 | 1 |  | 6 | 1 | 21 | 6 |  |  |  |  |
| Yonge corridor | 392 | 17 | 2 |  | 5 | 3 |  | 25 | 9 |  | 1 | 4 | 4 | 2 | 6 | 1 |  |  | 9 | 2 | 2 | 5 | 3 |
| Church-Wellesley | 418 | 9 |  |  | 2 | 11 | 1 | 5 | 26 | 4 | 2 |  | 4 | 3 | 1 |  | 1 | 1 | 4 | 7 | 4 | 7 | 8 |
| Garden District | 701 | 4 |  |  |  | 3 | 1 | 2 | 31 | 2 | 3 |  | 3 | 2 |  |  | 1 | 1 | 2 | 7 | 6 | 21 | 11 |
| Cabbagetown | 826 |  |  |  |  | 1 |  | 6 | 39 | 5 | 2 |  | 1 | 1 |  |  |  |  | 2 | 4 | 6 | 24 | 9 |
| St James Town | 79 | 4 |  |  |  | 28 |  | 1 | 22 |  | 2 |  | 1 |  | 10 | 1 |  |  | 4 | 7 | 4 |  | 16 |
| Regent Park | 355 | 4 |  |  |  | 2 |  | 5 | 10 |  | 2 |  | 1 | 7 | 2 |  | 1 | 3 | 3 | 6 | 5 | 10 | 39 |
| Corktown | 128 | 2 |  |  |  |  | 8 | 7 | 15 |  | 5 |  | 1 | 6 |  | 1 | 5 |  | 5 |  | 7 | 32 | 6 |
| Distillery | 29 | 24 |  |  |  |  | 55 |  | 1 |  |  |  |  | 8 | 2 |  |  |  |  | 1 | 7 | 1 | 1 |
| Liberty Village | 147 | 10 | 2 |  |  |  | 27 |  | 1 |  |  |  |  | 11 | 2 |  | 9 |  | 3 | 1 | 5 | 1 | 28 |
| Trinity Bellwoods | 1161 |  |  |  |  |  |  | 9 | 40 | 14 | 1 |  |  | 1 | 1 |  | 1 |  | 2 | 1 | 5 | 14 | 11 |
| Little Italy | 2045 |  |  |  |  |  |  | 6 | 28 | 34 | 1 |  |  | 1 |  |  |  |  | 4 | 3 | 3 | 9 | 11 |
| Niagara | 505 | 2 |  |  |  |  | 6 | 1 | 23 | 2 | 1 |  |  | 5 | 1 |  | 2 | 1 | 2 | 1 | 8 | 27 | 18 |
| Exhibition | 118 |  | 2 |  | 1 |  |  |  | 6 | 6 | 3 | 14 | 6 |  | 5 |  | 27 |  |  | 7 | 10 | 6 | 7 |

What fills the view there (share of built volume, families from 4 %):
Financial District F04 35 F02 31 F11 14 F03 10 F01 4; Entertainment District F01 47 F02 19 F04 12 F06 9 F13 5; CityPlace F01 92 F13 4; Harbourfront F01 43 F04 20 F02 16 F12 13;
Queen West F07 20 F13 20 F17 12 F12 11 F01 10; Kensington F17 35 F08 14 F05 12 F13 7 F21 6; Chinatown F07 24 F18 21 F06 14 F14 9 F12 7; Annex F05 26 F08 22 F12 11 F09 9 F13 6;
Yorkville F01 30 F04 28 F14 10 F02 8 F12 5; U of T F12 39 F17 28 F10 14 F13 7; Discovery District F17 50 F04 13 F01 11 F02 8 F15 6; Yonge corridor F01 45 F14 20 F04 14 F12 5 F11 5;
Church-Wellesley F01 49 F05 21 F04 6 F12 5; Garden District F01 41 F12 14 F05 12 F10 6 F13 6; Cabbagetown F08 31 F21 19 F05 8 F22 8 F19 6; St James Town F05 64 F01 29;
Regent Park F01 54 F13 14 F05 11 F22 5; Corktown F01 36 F13 31 F06 8 F21 5 F16 5; Distillery F01 74 F06 14 F13 9; Liberty Village F01 49 F06 23 F13 12 F16 5;
Trinity Bellwoods F08 34 F21 12 F09 12 F22 10 F07 8; Little Italy F09 26 F08 22 F22 8 F21 7 F07 7; Niagara F01 36 F13 21 F06 8 F21 5 F08 5; Exhibition F02 33 F04 31 F16 14 F11 9 F12 9.
### 2.8 How good the rules are
Checked on 40 buildings I could identify: mean probability given to the true family = .39 (252 Church .94, 20 Prince Arthur .95, 99 Spadina .74, 825 College .68; bad: 440 College bank .02, 70 Temperance .09, 11 King W .10) `[M]`. So the mix gives each street the right crowd, not the right individual. Anything a player would recognise must be pinned.
## 3. Dimensions
### 3.1 Storeys, massing, tops
"ground" = pavement to first upper floor. Tower check from City heights / OSM levels `[M]`: apartments with 26+ storeys 3.19 per level and named condos 3.06 to 3.12 (lobby, plant and crown included, so typical 2.95); offices 4.16 to 4.26 (typical 3.9); apartments 13-25 storeys 3.08; hotels 3.53. City height of main-street buildings by tagged storeys, p25/50/75: 2 st 7.7/10.7/12.9 (n = 82), 3 st 10.2/12.0/13.5 (81), 4 st 16.0/18.1/20.2 (41); the 2-storey values run high against the 8.3 I measured at 1118 Queen E (cause not checked: mansards, taller rear parts or wrong level tags). Houses (mean-roof height, section 0 item 4): 1 st 4.8, 2 st 7.4, 3 st 9.7.
Storeys from a height: n = 1 + round((h - ground - top) / typical), then stretch the typical floor by up to ±6 % and give the rest to the parapet, attic or crown. Check: a shop of 8.3 gives 2, of 11.5 gives 3.

| id | ground | typical floor | base raised | parapet or eave | top |
|---|---|---|---|---|---|
| F01 | 4.5-6.0 (city minimum 4.5 [2]) | 2.95 (2.75-3.05); podium offices 3.6-4.2 | 0 | 1.1-1.5 | crown screen 5-9 high over the last 2-3 floors, plant inside |
| F02 | 6-9, lobby glazed full height | 3.9-4.1 | 0 | open glass parapet 8-12 on new towers, 1.0 on old | plant 1-2 floors, louvre band |
| F03 | 7-8, glazed and set back 3 under the tower | 3.8-3.9 (est.) | 0 to 1.0 plaza | 1.0-1.5 flush | black louvre bands of 1-2 floors at the top and once mid-height |
| F04 | 5.5-7.0 | 3.7 (3.6-3.96) | 0 | blank band 1.5-2.5 floors | plant box 5-7 high, set back 3-6 |
| F05 | 3.5-4.0, glazed or brick | 2.65-2.75 (20 Prince Arthur 60.5 / 22 = 2.75) | 0.3 | 0.6-1.0, thin roof slab projects .3-.6 | elevator and plant box 4-6 high, 20-30 % of the plan |
| F06 | 3.6-4.5 | 3.6-4.0 | .6-1.2 over half-sunk basement windows | brick parapet .6-1.0, corbelled | timber water tank stand 1 in 20 (est.), stair box 3 |
| F07 | 3.95 to the top of the storefront cornice; 4.3-4.7 with a tall sign band `[M]` | 3.2-3.4 | 0-.15 | wall 8.3 for 2 storeys, 11.3-11.8 for 3; pediment +.7, piers +.3 `[M]` | flat, or slate mansard 2.6-2.9 high at 65-75° |
| F08 | 3.3 (ceilings 3.0-3.7 [8]) | 3.0-3.2 | .8-1.0, 4-6 steps `[M]` | eave 6.2-7.3 `[M]` | ridge 9.0/10.8/13.2 (p10/50/90) `[M]`; street gable 55-64° `[M]` |
| F09 | 3.0-3.2 | 2.8-2.9 | .6-.9, 3-5 steps | eave 6.3-6.8, overhang .6-.75 `[M]` | hip 30-35° with one dormer, or front gable 35-45° (est.) |
| F10 | 4.5-5.0 | 4.0-4.6; nave wall 7-10 | 1.0-1.3 | corbel table, coping .3 | slate at 45-60°; ridge 14-20; tower 25-45 |
| F11 | 6.5; banking hall 8-11 as one order | 3.7-3.9 | .6-1.0 | cornice top at 11 on small banks `[M]`; parapet or balustrade 1.2-1.6 | flat; setbacks on 1928-31 towers |
| F12 | 4.5-6.0 | 3.8-4.3 | 0-1.0 podium | solid upstand 1.1-1.5 | concrete stair and lift towers 3-6 above the roof |
| F13 | 4.5-5.0 | 3.0-3.1 | 0 | 1.1 | step back 1.5-3.0 at floor 4 to 8; plant <=5.0 [4]; ribbed metal box |
| F14 | 4.5-6.0 | 4.2-4.6 (mall 5-6) | 0 | 1.0-1.5 metal coping | big rooftop units in rows |
| F15 | 3.3-3.6 | 3.0-3.1, sign "1.88 m" clearance `[M]` | 0 | upstand 1.0 `[M]` | open deck, lamp posts, stair boxes 3 |
| F16 | 5-8 one storey | 4.0-4.5 | 0-1.2 dock | 0.6-1.0 or metal eave | sawtooth pitch 6-7.5, vents, stacks |
| F17 | 5.0 | 4.1-4.5 | 0 | 1.1-1.5 | plant 2-3 floors (8-12 high) = 15-20 % of the height `[M]` |
| F18 | 3.6-4.2 | 3.4-3.6 (525 Dundas W: 12.9 for 3) `[M]` | 0 | .3-.8 metal cap | flat; strip type has a 1.8 steel mansard `[M]` |
| F19 | 2.9-3.1 | 2.9-3.0 | .9-1.2 over a half basement | parapet .6-1.2 with stone coping | flat |
| F20 | 2.4-2.7 | - | 0 | total 2.6-3.2 | flat, or gable 25-35° |
| F21 | 3.0-3.35 `[M]` | upper 2.4-2.9 in the roof | .2-.5 | total 5.2-6.6; Georgian row eave 6.3 `[M]` | mansard 2.9 `[M]`, or side gable 35-45° with centre gable |
| F22 | 2.9-3.0, or garage 2.6 | 2.8-3.0 | .5-1.5 | total 9-12 | flat with roof terrace, 1.1 guard, stair box |
### 3.2 Bays and openings
| id | bay or module | window w x h | sill above floor | lites | reveal | glazed share of wall |
|---|---|---|---|---|---|---|
| F01 | lites 1.0-1.27; unit divider every 7.55 (6.7-7.8) `[M]` | 1.0-1.27 x 2.1-2.4 | .24 `[M]` | .83 low + 1.30 high, or .45-.60 awning + fixed `[M]` | 0-.05; .15-.25 inside a frame grid | .60-.75 |
| F02 | 1.5 (1.35-1.65) | 1.5 x 2.6-2.9 | .75 old, 0-.1 new | single; transom at ceiling on half | 0; fins .15-.40 proud | .65-.80 |
| F03 | 1.45-1.52, columns every 6 (est.) | 1.45 x 2.7 | .3 (est.) | single | .05 behind the I-beam | .68-.70 `[M]` |
| F04 piers | 1.6-3.0 | 1.2 x 1.6 (415 Yonge) `[M]` | .85 | single | .35-.45 | .35-.45 |
| F04 ribbon | 1.5 | 1.5 x 1.6-2.0 | .85-.95 | single | .08-.35 | .42-.55 |
| F04 punched | 2.4-3.4 | 1.6-2.0 x 1.7-2.0 | .8 | 1-2 | .20-.50 | .40-.50 |
| F05 balcony face | unit 8.9 between .38 piers (St James Town), 6.0 (Prince Arthur) `[M]` | door .78 + 3 lites of 1.0; bedroom slider 1.42 x 1.12 `[M]` | .9-1.0 | slider 2; low lite under a rail | .10 | .35-.45 |
| F05 punched | 3.2 | 1.9 x 1.6 `[M]` | .85 | 2 | .10-.15 | .30-.35 |
| F06 | 3.0-3.7; frame type 4.5-6.0 | 1.8-2.4 x 2.1-2.6; frame type 3.5-5.0 x 2.3 | .75-.90 | steel sash 4-5 x 5-6 `[M]`, lite .40 x .42 | .15-.25 | .35-.50, frame type .60 |
| F07 Victorian | lot 4.3-5.2: 2 windows; 5.2-6.5: 3; 6.5-8: 4 | .85-1.0 x 1.9-2.1 | .6-.7 | hung 1/1 or 2/2 | .10-.15 | .25-.32 above the shop |
| F07 Edwardian | 2 wide windows, or one oriel 2.3-2.6 `[M]` | 1.5 x 1.33; oriel centre .8 x 1.75, sides .35-.45 at 45° `[M]` | .9 | paired 1/1 | .10 | .22-.30 |
| F08 | lot 4.5-6: bay 2.4-2.8 + door side 1.6-2.2 | .85 x 1.9 `[M]`; bay centre .9-1.1; ground parlour 1.5-1.9 | .6-.75 | 1/1 or 2/2 | .10-.12 | .22-.30 |
| F09 | lot 7.6-11 (semi 5-6 each) | pairs of .55-.90 x 1.5; ground 1.9 x 1.9 `[M]` | .75-.90 | 1/1; 6/1; leaded transom .4 | .10 | .20-.26 |
| F10 | 3.0-4.5 | 1.0 x 2.2 in groups of 3 `[M]`; arches 1.2 x 2.6 | 1.0-1.2 | 2 x 3 with stone mullion | .35-.50 | .15-.25 |
| F11 | 2.9 `[M]` | 1.2 x 2.1, 12 lites metal `[M]`; ground 2.4-4.0 x 5-8, portal arch 3.0 `[M]` | .8 | 2 x 6 or hung | .30-.45 | .25-.35 |
| F12 | 1.5-9 | slots .4-.9 x floor; ribbons 1.2-1.6 high | 0-1.0 | single, dark | .30-.90 | .15-.30 |
| F13 | 2.6-3.6 | 2.2-3.0 x 2.3-2.5 | 0-.30 | 2-3 + awning | .10-.20 | .50-.65 |
| F14 | 1.5-2.4 lites, piers 6-9 | 2.7-4.0 high | 0-.30 | single, transom at 2.7-3.0 | .05-.15 | .60-.85 at grade |
| F15 | columns .9 wide at 7.5-9 `[M]` | open 1.4-2.0 high `[M]` | 1.0 | - | black interior | 0 (open .5-.6) |
| F16 | 4.5-6.0 | 3.0-3.6 x 1.5-2.4 high up; doors 3.0-3.7 x 3.6-4.3 | 1.8-3.0 | steel 5 x 4 | .10-.15 | .10-.25 |
| F17 | 1.5 ribbon, or unitised 1.5 x floor | 1.5 x 1.6-1.9 | .85-.9 | single | 0-.12; fins .3 deep `[M]` | .40-.70 |
| F18 | ribbon lites 1.1, 8-9 per 10 m `[M]` | 1.1 x 1.4-1.5; punched 1.5 x 1.4 | .90 | slider or fixed | .08-.13 | .30-.40 |
| F19 | 2.6-3.0 | .9-1.0 x 1.5-1.6, pairs | .75 | 1/1, 6/1 | .10 | .22-.28 |
| F20 | door 2.4 x 2.1 `[M]`, double 4.9 x 2.1; man door .8 x 2.0 | - | - | - | .05-.10 | 0-.03 |
| F21 | lot 4.3-4.5 `[M]` | pairs .75 x 1.75; dormer .65 x 1.4 in a 1.65 hood `[M]` | .5-.7 | 2/2; Georgian 6/6 | .08-.12 | .18-.25 |
| F22 | unit 4.2-5.5 | 1.5-2.4 x 1.4-2.1; juliet 1.6 x 2.2 | 0-.9 | 2, slider, casement | .05-.10 | .25-.40 |

**Frames.** F01 mullion face .08-.10, charcoal (M1) .55, mill or clear (M5) .25, white (M4) .15, bronze .05 (est.) `[M: .10 INDX]`. F02 .06-.075 clear or dark, caps 0-.06, fins .15-.40 deep at every module. F03 I-beam flange .10-.15, .15-.20 deep, at every module. F04/F05/F18 .05-.06 aluminium, mill 1960-75, bronze 1972-85. F06 steel bars .025-.032, outer frame .06, black, dark green or cream. Sash windows: outer frame .06-.08, sash rail .045, meeting rail .035, brick mould .05; paint white .55, cream .15, black .10, brown .10, green .05, other .05 (est.); 70 % are vinyl or aluminium replacements with flatter, thicker sections (est.).
**Sills and heads.** Rock-faced stone sill .13-.17 high, .20 wider than the opening on each side, .05-.08 proud `[M]`; lintel .30-.32 high x opening + .35 `[M]`. Segmental brick arch: 2-3 rings of headers (.22-.33 high), rise .05 on .85 (.12 of the half width) `[M]`; at 401 Richmond .15-.25 rise on 2.0-2.4 `[M]`. After 1950: brick soldier or no lintel, precast or brick rowlock sill .07-.09.
### 3.3 Balconies and slab edges
| | F01 | F05 | F13 | F19 |
|---|---|---|---|---|
| depth | 1.5-1.8 (city prefers >1.5 [2]) | 1.5-1.8 | 1.2-1.7, or recessed 1.5 | 1.2-1.5 |
| width | 2.6-7.0 between dividers, or whole floor | full unit 6.0-8.9, whole facade | 2.5-3.5 | 2.4-3.0, centre stack |
| edge you see | bare slab .20-.25; clad .36, joint every 2.93; CityPlace upstand .60-.70 = 23-27 % of the storey `[M]` | bare slab .15-.18 | .22-.30, metal fascia | .15-.20 |
| guard | shares (est.): clear glass .55, white dots or frosted .20, blue-green .15, metal or solid .10; panels 1.13-1.18 wide `[M]`, top rail .05, shoe or posts .04-.05; code height 1.07, .87-.90 shows above the slab panel `[M]` | share .45: precast panel 1.04 high, joints every .93, rail .20 above it `[M]`; share .35: steel pickets at .10-.12; share .20: new glass (shares est.) | glass on 70 %, pickets on 30 % | pickets, or a brick wall .9 high |
| divider | frosted glass or metal 1.8-2.0 high, 1.2-1.5 deep | brick or concrete fin wall .20-.38 to the slab | same as F01 | - |
| soffit | grey concrete Y .40, looks .02-.05 by day (in shade), .1-.3 with a room lit behind | painted, yellowish `[M]` | concrete or cedar | - |
| things on it | on 35 % of balconies: 2 chairs + table, plants, bike, BBQ box (est.) | on 60 %: storage, bikes, dishes, rugs, blue bins `[M: most]` | on 35 % | on 30 % |

Doors on balconies: slider 1.8-2.4 x 2.1-2.4. About 1 in 40 F05 balconies is glazed in with white frames (est.).
## 4. Colour and material
### 4.1 Palette
Linear values marked `[M]` come from overcast photos scaled to a white object of assumed albedo .75 in the same picture; expect ±15 % in level, ±5 % in hue. They are wall averages at 10 to 30 m (brick plus mortar plus soot). "Y range between walls" = how far buildings of that type differ: use it, not a ±12 % jitter.

| id | material | hex | linear albedo | Y | Y range between walls | rough | where, evidence |
|---|---|---|---|---|---|---|---|
| B1 | orange-red Don Valley brick, cleaned | `#a87558` | .392 .178 .097 | .218 | .17-.24 | .88 | F07 F08 F06; Yonge row [M] |
| B2 | dark red brick | `#935a4c` | .291 .102 .073 | .140 | .10-.19 | .88 | F08 F07, 584 Dundas W [M] |
| B3 | red-brown brick, aged | `#90614d` | .278 .119 .075 | .150 | .12-.17 | .88 | F07 F09 F19, College St [M] |
| B4 | brown-red Edwardian brick | `#8d6b5b` | .265 .148 .105 | .170 | .12-.20 | .88 | F09 F07, Queen E [M] |
| B5 | buff ("white") brick, clean | `#b99473` | .485 .297 .172 | .328 | .28-.35 | .88 | F08 dressings, whole walls F07 F08 F21 [M] |
| B6 | buff brick, sooty | `#957a61` | .300 .195 .120 | .212 | .15-.25 | .90 | same, uncleaned (est.) |
| B7 | 1970s orange brick | `#b16e47` | .441 .155 .063 | .209 | .19-.23 | .85 | F18 F19 F22, Dundas W [M] |
| B8 | 1970s brown brick | `#7e5a43` | .209 .103 .056 | .122 | .09-.14 | .85 | F18 F05 F12 [M] |
| B9 | 1980s grey-buff brick | `#aca397` | .415 .366 .308 | .372 | .33-.41 | .85 | F18 F05 [M] |
| B10 | charcoal ironspot brick, new | `#423d3a` | .055 .047 .043 | .048 | .035-.08 | .70 | F13 F14 F22 podiums (est.) |
| B11 | burnt / sooty single brick | `#55423a` | .090 .055 .042 | .062 | .04-.08 | .85 | 20-30 % of bricks in old walls [M] |
| P1 | cream paint | `#d1cbb8` | .640 .600 .480 | .600 | .50-.65 | .60 | F07 fronts, cornices [M] |
| P2 | white paint / vinyl, dirty | `#dad8d4` | .700 .690 .660 | .690 | .55-.78 | .55 | sash, F05 painted brick [M] |
| P3 | black paint | `#2d2d2f` | .026 .026 .028 | .026 | .02-.03 | .50 | F07 ground floors, trim [M] |
| P4 | orange-red paint | `#9f4a30` | .346 .069 .030 | .125 | .10-.15 | .55 | F07 [M] |
| P5 | signal red paint | `#ad3f38` | .420 .050 .040 | .128 | .10-.25 | .50 | F07 F18 (est.) |
| P6 | turquoise | `#48a4a7` | .065 .372 .384 | .308 | .25-.32 | .55 | F07 shopfront [M] |
| P7 | slate blue-grey | `#65737d` | .130 .170 .205 | .164 | .12-.22 | .60 | F07 F08 F21 (est.) |
| P8 | dark green heritage trim | `#273f35` | .020 .050 .035 | .043 | .03-.06 | .45 | F07 F08 trim, F06 sash (est.) |
| P9 | burgundy metal or wood trim | `#743838` | .175 .039 .040 | .068 | .05-.09 | .45 | fascias, bargeboards [M] |
| P10 | grey-beige stucco | `#ada799` | .420 .385 .320 | .388 | .30-.50 | .90 | F07 F18 F21 F22 (est.) |
| P11 | weathered cedar or lumber | `#817665` | .220 .180 .130 | .185 | .12-.28 | .85 | F20 fences, F22, stairs (est.) |
| S1 | limestone / cream terracotta, clean | `#cfc8b9` | .623 .578 .483 | .581 | .50-.62 | .75 | F11, 440 College [M] |
| S2 | limestone, soiled | `#c0b7a6` | .529 .475 .379 | .480 | .40-.52 | .80 | F11 below ledges [M] |
| S3 | limestone at street level | `#b4ab99` | .457 .407 .319 | .411 | .33-.45 | .80 | F11 first 3 m [M] |
| S4 | rock-faced sill / lintel | `#c1b4aa` | .531 .456 .404 | .468 | .40-.50 | .90 | F07 F08 F09 [M] |
| S5 | grey-brown sandstone rubble | `#8e8577` | .270 .235 .185 | .239 | .18-.30 | .92 | F10 (est. from photo) |
| S6 | Credit Valley brown-red sandstone | `#896555` | .250 .130 .090 | .153 | .12-.20 | .90 | F10, F08 bases (est.) |
| S7 | red granite, polished | `#794c43` | .190 .072 .056 | .096 | .07-.12 | .12 | F04, Scotia Plaza (est.) |
| S8 | grey granite, flamed | `#8e8d8b` | .270 .265 .260 | .266 | .20-.33 | .60 | F04 F14 plinths (est.) |
| S9 | black granite, polished | `#303033` | .030 .030 .033 | .030 | .02-.05 | .08 | F03 F14 (est.) |
| S10 | beige precast | `#b5b3a6` | .460 .450 .380 | .447 | .38-.50 | .80 | F04, 415 Yonge [M chroma] |
| S11 | white precast / fritted white panel | `#cececb` | .620 .620 .600 | .619 | .50-.70 | .55 | F04 F05 (est.) |
| S12 | brown aggregate precast | `#806f5f` | .215 .160 .115 | .168 | .13-.22 | .90 | F04 F05, 7 Carlton (est. from photo) |
| S13 | cast concrete, grey-beige | `#a8a090` | .394 .351 .277 | .355 | .28-.40 | .90 | F05 slabs, F12 F15 [M] |
| S14 | concrete, water-stained | `#655844` | .130 .097 .058 | .101 | .08-.18 | .90 | streaks on F12 F15 F05 [M] |
| S15 | Robarts warm concrete | `#a29a8e` | .360 .325 .270 | .328 | .26-.38 | .90 | F12 (est. from photo) |
| S16 | split-rib concrete block | `#a29685` | .361 .307 .233 | .313 | .20-.35 | .95 | F18 F16 F12 low blocks [M] |
| M1 | charcoal aluminium frame / panel | `#48494c` | .065 .067 .072 | .067 | .05-.12 | .40 | F01 F13 F14 frames [M] |
| M2 | black steel paint | `#29292b` | .022 .022 .024 | .022 | .018-.03 | .38 | F03 F06 sash [M] |
| M3 | light grey slab-edge panel | `#c4c1c5` | .550 .535 .560 | .540 | .45-.60 | .45 | F01 slab edges, INDX [M] |
| M4 | white composite panel | `#e3e3e2` | .770 .770 .760 | .769 | .70-.80 | .40 | F01 frames, 252 Church [M] |
| M5 | clear anodised aluminium (metal) | `#c5c5c4` | .560 .560 .555 | .560 | .45-.60 | .35 | F02 F18 mullions (est.) |
| M6 | bronze anodised aluminium | `#594b3c` | .100 .070 .045 | .075 | .05-.10 | .40 | F03 F04 F05 1970s (est.) |
| M7 | satin stainless spandrel (metal) | `#c4c2bf` | .550 .540 .520 | .541 | .45-.58 | .32 | 11 King W, Commerce Court (est.) |
| M8 | ochre enamel spandrel | `#a8936f` | .390 .290 .160 | .302 | .25-.33 | .45 | 415 Yonge [M chroma] |
| M9 | white corrugated steel | `#cececb` | .620 .620 .600 | .619 | .50-.70 | .50 | roof boxes, F16 F20 (est.) |
| M10 | galvanised duct / flue (metal) | `#b3b5b6` | .450 .460 .470 | .459 | .35-.50 | .50 | F07 rears and fronts (est.) |
| M11 | copper, verdigris | `#89aa99` | .250 .400 .320 | .362 | .28-.42 | .80 | F10 F11 roofs (est.) |
| M12 | brown standing-seam steel | `#4b3a2e` | .070 .042 .027 | .047 | .03-.06 | .45 | F18 mansard strips (est.) |
| R1 | charcoal asphalt shingle | `#454546` | .060 .060 .062 | .060 | .04-.09 | .92 | F08 F09 F21 (est.) |
| R2 | brown shingle | `#574d45` | .095 .075 .060 | .078 | .05-.11 | .92 | same (est.) |
| R3 | slate, blue-grey with purple and green courses | `#5d5f63` | .110 .115 .125 | .115 | .07-.15 | .55 | F10, mansards (est. from photo) |
| R4 | ballast gravel | `#959089` | .300 .280 .250 | .282 | .20-.35 | .95 | F01-F05 F13 (est.) |
| R5 | white / grey membrane, dirty | `#b3b3b1` | .450 .450 .440 | .449 | .35-.65 | .80 | F13 F14 F16 (est.) |
| R6 | tar and patched felt | `#595957` | .100 .100 .095 | .100 | .05-.15 | .90 | F07 F06 F18 (est.) |
| A1 | awning black | `#272728` | .020 .020 .021 | .020 | .015-.03 | .85 | most common after 2000 (est.) |
| A2 | awning forest green | `#274b38` | .020 .070 .040 | .057 | .04-.07 | .85 | 1980s-90s (est.) |
| A3 | awning burgundy | `#612730` | .120 .020 .030 | .042 | .03-.06 | .85 | 1980s-90s (est.) |
| A4 | awning red (white stripes) | `#a03030` | .350 .030 .030 | .098 | .08-.12 | .85 | Chinatown, Kensington (est.) |
| A5 | awning orange / ochre | `#c57930` | .560 .190 .030 | .257 | .20-.30 | .85 | Kensington (est.) |

**Colour draw per family** (estimated weights, id = palette). OSM tags `[M]`, for checking. Wall material: towers glass .37, brick .35, concrete .11, stone .11 (n = 219); 13-30 m brick .82, stone .07, glass .05, concrete .04 (319). Colour: towers buff .26, grey .21, red .12, white .08, black .06, brown .04, other .23 (225); 13-30 m red .47, buff .21, grey .10, brown .09 (271); main-street shops red .53, grey .11, buff .11, brown .08, black .07, white .05, other .05 (111); houses red .51, buff .19, grey .09, brown .06, black .05, white .04, other .06 (176).
- F01 slab-edge panel: M3 .35, S13/P2 bare or painted .25, M1 .20, M4 .20. F02 mullion: M5 .45, M1 .35, M4 .10, M6 .10. F04: S10 .30, S11 .20, S12 .15, S8 .15, S1 .10, S7 .05, B8 .05. F05: B5/B9 .30, B8 .20, P2 .15, S10 .15, S13 .10, B7 .10.
- F06: B3 .30, B2 .25, B1 .15, B4 .10, B5/B6 .10, painted P2 P9 .10. F07: bare B3 .20, B2 .14, B1 .12, B4 .08, B5/B6 .12 = .66; painted P1 .07, P3 .06, P7 .04, P2 .04, P4/P5 .03, P6 or other bright .02 = .26; stucco P10 .08.
- F08: B2 .28, B3 .22, B1 .12, B5 with B2 arches .13, painted P2 P7 P1 .17, stucco or angel stone .08. F09: B4 .35, B3 .30, B2 .15, B8 .10, painted .06, B5 .04. F19: B3 .35, B4 .20, B8 .20, B5 .15, B2 .10. F21: siding or stucco P1 P2 P7 P10 .45, B2 B3 .30, B5 .15, painted brick .10. F22: B2 B3 .30, B8 .20, B10 .20, P10 .20, cedar P11 or M1 .10.
- F10: S5 .30, S6 .20, S1/S2 .20, B2/B5 .30. F11: S1-S3 .80, S8 .10, B9 with S1 .10. F12: S13/S15 .65, B8 .20, S16 .10, S12 .05. F13: B10 .22, B2/B3 .25, M1 .23, M4 .15, S10 .15. F16: B3/B8 .40, multi-tone brown B8+B11+B7 .15, M9 or grey corrugated .30, S16 .15. F17: S10/S1 .30, B9 .20, B8 .15, glass .35. F18: B7 .15, B8 .20, B9 .20, B5 .15, P10 .15, S16 .05, S10 .10.
- F03: M2 only, lobby stone S8 or S9. F14: S8/S9 .30, S10/S1 .25, M1 .25, M4 .10, B10 .10. F15: S13 .85, B8 .15. F20 doors: white .40, beige .20, brown .15, bare plywood P11 .15, painted other .10; walls S16 .30, B3 .20, P10 .20, boards P11 .20, M9 .10.
### 4.2 Brick and masonry
| | before 1930 | after 1950 |
|---|---|---|
| course (brick + bed joint) | 72, 1 course = 65 + 7 (est. scale) `[M]` | 67 (57 + 10) |
| stretcher + joint | 219 (211 + 8) `[M]` | 200 (190 + 10) |
| header + joint | 109 `[M]` | 100, only in soldier or rowlock bands |
| bond | common bond: 5 stretcher courses, 1 header course `[M]`; Flemish on a few 1840-70 fronts (est.) | running bond |
| joint | flush or weathered, light line 4.5-7 wide, 14-18 % of the area in line `[M]` | 10 concave, crisp |
| mortar | warm grey .45 .32 .25 (Y .35) next to brick; soot-grey Y .20 on uncleaned walls; new repointing Y .45 | grey Y .35-.45; dark grey Y .10 with B10 |

(Table in millimetres.) Single bricks in one Edwardian wall: median linear .249 .129 .099 (Y .15); Y at 5/25/50/75/95 % = .015/.077/.153/.232/.327; darkest tenth .039 .014 .009; lightest tenth .482 .237 .176 `[M]`. Soot sits as irregular black patches on brick faces (20-30 % of bricks), not as an even multiply. About 6 % of bricks are clearly more orange than the rest `[M]`. If mortar is drawn separately, the brick itself must be darker and redder than the wall averages of 4.1: unit = (average - .16 x mortar) / .84. Relief: joints 2-4 deep; per-brick tilt .5-1.5°, height offset ±1.5 (est.). Decorative: belt course every storey (.07-.20 high, buff on red walls), corbel table .30-.35 high with 2-3 stepped courses under the parapet `[M]`, buff voussoirs alternating with red ones `[M]`, buff quoins 3 long / 2 short.
Ashlar (F11): courses .45-.60 x .9-1.3, joints 5-8 mm, rustication joints 25-40 mm in the base storey. Rubble (F10, F08 bases): coursed squared stones .15-.30 high x .2-.6 long, ±8 % tone, joints 15-25 mm. Precast (F04): panels 3.0-3.9 high x 1.5-9 wide, sealant joint 12-20 mm, darker streak 100-300 below each joint. Cast concrete (F12): board marks 90-150 mm wide, tie holes at 600-1200, pour joints each storey; bush-hammered ribs 40-75 mm.
### 4.3 Roughness and relief that read at street distance
Wall normals need two scales: unit scale (brick, panel) and wall scale. Wall scale: old brick walls bow ±10-20 mm over 3 m and lintels sag 5-15 mm (est.); metal panels oil-can ±1-2 mm over .5 m, which shows as soft caustic patches in reflections (11 King W spandrels) `[M]`; opposite glass towers throw patches of bright wobbly light onto brick (seen on 401 Richmond `[M]`), 1 x 2 to 3 x 5 each (est.).
## 5. Glass
### 5.1 Types
All optical values are typical catalogue figures from memory (est.). `refl` = value for the project's `Style.refl` (0..1 to F0 .04-.30) = (R - .04) / .26. Transmission tint multiplies the interior.

| id | glass | families | VLT | R | refl | transmitted tint, linear |
|---|---|---|---|---|---|---|
| G1 | single clear, old sash | F07-F11 F21, part of F06 | .88 | .08 | .15 | .88 .90 .88 |
| G2 | clear double | replacement windows, F05 F18 F19 | .79 | .14 | .38 | .79 .82 .79 |
| G3 | low-iron or clear shop glass | storefronts, lobbies | .88 | .08 | .15 | .90 .91 .90 |
| G4 | clear low-e double | F13 F17 F22, 2012+ | .68 | .11 | .27 | .66 .71 .68 |
| G5 | green low-e window wall | F01 1998-2012 (CityPlace, Harbourfront) | .60 | .12 | .31 | .50 .63 .56 |
| G6 | blue-grey high performance | F01 2010+, F02 2005+ | .48 | .18 | .54 | .36 .49 .55 |
| G7 | neutral grey low-e | F01 F13 F02 2015+ | .42 | .14 | .38 | .38 .43 .44 |
| G8 | bronze body tint | F03 F04 1965-80 | .42 | .07 | .12 | .50 .41 .30 |
| G9 | grey body tint | F04 F12 F18 1970-85 | .35 | .08 | .15 | .34 .35 .36 |
| G10 | silver or blue mirror | F02 F04 1975-90 | .18 | .33 | 1.0 | .15 .19 .21 |
| G11 | gold mirror (Royal Bank Plaza) | landmark | .15 | .35 | 1.0 | reflection tinted 1.0 .78 .42 |
| G12 | opaque spandrel (enamel behind glass) | F01 F02 F04 F17 | 0 | .08 | .15 | body colour M1, blue-grey .10 .13 .15 or white |

By day the interior is 20 to 100 times darker than the sky, so what you see is R x sky or R x opposite building plus whatever blind hangs behind. INDX glass under blue sky reads linear .25 .29 .48 of a white panel `[M]`: that is reflection plus white drapes, not glass colour. New buildings may not exceed 15 % reflectance in the lowest 12 m [3].
### 5.2 Flatness
| case | pane-to-pane tilt, 1 sigma | bow (slope at the pane edge) | ripple |
|---|---|---|---|
| unitised curtain wall 2005+ (Southcore) `[M]` | .0025 rad (.14°) | .002-.004 | .002 rad, period .29 m, vertical direction only |
| condo window wall | .003 (est.) | .003; 1 pane in 6 at .006-.008 with an X or hourglass reflection (INDX) `[M]` | .0015, .29 m |
| offices 1960-80 (11 King W) `[M]` | .006-.010 | .004 | .003, .29 m |
| mirror glass 1975-90 | .004-.006 (est.) | .003-.005 | .002 |
| storefront 2-4 m panes | .002-.004 (est.) | .002 | .001 |
| old wooden sash | .008-.012 per sash (est.) | 0 | cylinder glass .006-.012 rad, irregular period .05-.25 m, in 25 % of old openings (est.) |
| vinyl replacement | .003 | .003 | 0 |

Effect of a slope s on a reflected edge: shift = 2 x s x d x D / (d + D), d = viewer to glass, D = glass to reflected object. From the car (d = 30, D = 30): 7.5 cm at .0025 rad; across a square (150, 50): 19 cm. Signature of real towers: straight edges of the neighbour break at every mullion by .05-.35, and between mullions bend like a bracket. About 3 % of the panes of a tower carry a bright sky or sun shard of about .6 x 1.0 `[M]`.
### 5.3 Blinds, drapes, what stands behind the glass
| family | openings with a covering | state by day | look (shares of all openings) |
|---|---|---|---|
| F01 | .90 `[M INDX]` | closed .50, half .25, up or aside .25 (est. split; .45 closed at Waterpark, `[M]`) | white roller .45, sheer white drape .32, vertical blind .10, coloured .03; Y .55-.75; one state per unit (2-4 lites) |
| F05 | .95 | closed .55 | sheers .35, coloured curtains .25 (red, orange, brown, blue), slat blinds .30, flag, foil or cardboard .05; every window its own colour `[M]` |
| F02 | by floor: .6 of the floors have rollers | on those floors .10-.45 of panes, same height in runs of 3-10 | grey or white mesh, 3-5 % open |
| F03 F04 | 11 King W: whole floors down, uniform pale; 415 Yonge: .10 `[M]` | | white slats .05; ceiling grid and 1.2 x .6 troffers visible by day on 1 floor in 4 `[M]` |
| F07 upper | .75 | closed .45 | mixed: sheer, blanket, paper, boxes of stock; .10 blanked or boarded `[M: several]` |
| F08 F09 F21 F22 | .85 | closed .35 upstairs, .20 ground | white shutters .15, slats .35, drapes .35 |
| F06 | .40 | half .60 | white rollers at mixed heights `[M]`, plants, desk backs |
| F10 F12 F17 | .5 | half | vertical or slat blinds, wards .8 closed at night |

Interior depth: first .3 m behind the glass decides the look (blind, plant, chair back, stacked boxes). Beyond 2 m only light sources and pale walls register by day.
### 5.4 Bird dots
New glass since 2010 carries markers on 85 % of the glazing in the lowest 12 m including glass balcony guards: dots from 5 mm at 100 x 100 mm or closer, 50 x 50 recommended [3]. Coverage .2 to .8 %: draw them only within 6 m, otherwise brighten the pane by .003. White ceramic frit bands (40-60 % coverage) at slab edges and guards are a different thing and do read from far.
## 6. Family cards
Only what the tables above do not say. Names in brackets are photos of section 14; unmarked weights and counts are (est.).

- **F01 Glass condo tower** [condo-*, night-cityplace]. *Plate:* 35.5 x 33.2 (252 Church = 10 modules of 3.56), 45.8 x 23.6 (INDX = 6 units of 7.55) `[M]`; since the 2000s the city asks for a tower floor <=750 m², a base 10.5-24 high, >=3 setback above it, no balcony below 10.5, 25 between towers [2]. *One storey, enclosed bay, floor up* (INDX, straight on) `[M]`: panel or louvre .24, lite .83, lite 1.30, spandrel .25, mullions 3 x .10 = 2.92 (use 2.95). *Balcony bay:* slab panel .36, guard .87 showing, rail .05, dark recess. *Variants:* A window wall, balcony stacks between dividers .40; B balconies wrap every floor, white lines dominate .25; C expressed frame .20 (252 Church: white, pier 1.05, opening 2.5 = 2 lites, black infill, pattern shifts half a module every 2 storeys, .25 white band every 2 floors `[M]`); D solid curved white balcony fronts .07 (Harbour Plaza, front = 45-50 % of the storey `[M]`); E precast fins with punched 2-lite windows .08. *Detail:* one opaque panel every 4-5 lites (CityPlace, dark bronze `[M]`); 3-8 % of awning lites open 10-15 cm, each with its own glint (231 College `[M]`). *Podium:* 2-9 storeys in brick, stone or dark glass, townhouse doors on the side streets. *Top:* glass, frit or white metal fin screen of 2-3 storeys, plant and window rig inside, a tower crane on about 1 site in 20. *Dirt:* streaks .1-.3 long under guard posts, otherwise clean.
- **F02 Curtain-wall office** [tower-southcore]. *Skin:* flush, verticals at 1.5, thin horizontals (.06) at floor and ceiling; spandrel = same glass 10-25 % darker or milky, so the storey line is a pair of thin lines .9-1.2 apart, not a bright band. *Older mirror type* (G10, 1975-90): sawtooth plans in steps of 1.5-3, no interior visible by day. *Top:* glass parapet 8-12 high standing free with sky behind it, company sign 2-4 high `[M]`. *Base:* stone or deep fins, V columns, lobby 8-12 high with a white or wood wall 6-10 behind the glass `[M]`. *By day:* 2-3 % of panes show a bright 1.2 m ceiling light `[M]`; reflected neighbours fill the lower two thirds.
- **F03 Black steel** [tower-11-king-w]. I-beams .15-.20 deep every 1.5 close up into solid black at view angles over 60°. Glass .68-.70 of the storey, black spandrel .30 `[M]`; paint M2, satin, faint vertical streaks. 11 King W: 4 lites of 1.45 per bay, satin stainless spandrel .60 with black recess lines, pale green glass, lobby about 7 high and set back, fluted bronze wall `[M]`. Re-entrant corners. Flamed granite (S8) runs from the plaza into the lobby.
- **F04 Precast, stone or metal grid** [tower-415-yonge]. *Pier type:* piers .35-.60 run full height, spandrels in another colour (415 Yonge: beige S10 piers, ochre M8 spandrels, blank end bays, solid top band with the street number `[M]`). *Ribbon type:* spandrel band 1.7-2.1, ribbon 1.6-2.0, dark glass, corners rounded or notched in the 1980s. *Punched type:* granite S7/S8, windows about half the wall, sawtooth corners (Scotia `[M]`). *Panel type:* white panel .70 of the storey, window .30 (First Canadian Place `[M]`). *Hotels:* bays 3.3-3.9, storey 2.9-3.1, one drape colour, AC grille .4 x 1.1 below each window. *Dirt:* grey streaks .3-1.5 long under sills, dark joint line every storey.
- **F05 Slab apartments** [slab-st-james-town, night-1960s-slab]. *Balcony type:* 8.9 between dark brick piers of .38, continuous 1.04 panels in beige-pink paint with rust at the rail feet, patches and spalls, buff or white brick behind, curtains in every colour `[M]`. *Mixed type* (Sherbourne): white-painted brick, balcony stacks alternating with punched strips, thin dark fin walls, projecting roof slab `[M]`. *Fin type* (20 Prince Arthur): 7 bays of 6.0 (the usual shear-wall spacing [6]), white concrete fins flaring at the base and rising above the roof, pale blue-grey panels about #8fb0ba `[M]`. *Punched type* (7 Carlton): brown precast, 1.9 x 1.6 windows at 3.2, cream blinds mostly closed `[M]`. *End walls* 13-24 wide: blank brick with one window strip; every 4th in Church-Wellesley and St James Town carries a full-height mural or banner. *Ground:* canopy 3.5 high, asphalt loop, lawn, parked cars; no shops.
- **F06 Warehouse** [warehouse-*, industrial-lane]. *Load-bearing, to 1912* (401 Richmond): 4-5 storeys, wall .45, arches of 2-3 header rings, stone sills .20, dark brown-red brick, thin metal coping `[M]`. *Pier type* (Liberty Carpet): piers .6-.9 every 3.0-3.7, panels recessed .10-.12, corbel table closing each bay `[M]`. *Frame type 1912-30* (Spadina): 6-12 storeys, sash 3.5-5.0 wide, stone base of 1-2 floors, pyramid or tower penthouse [7]. *Low works:* one storey of about 5, mixed buff-orange-brown-black brick, 5 x 6 sash behind mesh, pier and downpipe every 1-2 windows, openings blocked with glass block or orange brick `[M]`. *Extras:* half-sunk basement windows .5-.7 high with bars, loading doors 2.4 x 2.7, iron fire balconies, ghost signs 1.0-1.5 high on 1 in 5. *Refits:* black double-glazed grids, 1-3 glass storeys on top set back 1.5-4, steel canopy 1.2-1.8 deep.
- **F07 Shop row** [shops-*, night-king-and-john]. *Types:* Italianate 1868-95 .45 (tall arched windows, bracketed or corbelled cornice, pediment); Edwardian 1900-14 .22 (oriel or paired windows, rock-faced lintels, flat parapet); plain 1920s .13; mansard .12 (slate with patterned bands, cream wooden dormer hoods); stucco, metal or vinyl skin over an old front .08. *Heights above the pavement at 1118-1124 Queen E* `[M]`: storefront cornice 3.95, oriel 2.3-2.6 wide on top of it (base panel .45, shingled hat .8 with .35 eave), corbel table 7.5-7.85, flat parapet 8.3, pediment peak 9.0, lot-line piers .35-.40 wide and .30 above the parapet. Four identical fronts, four paints: orange-red, bare, white, bare; shopfronts cream, turquoise, magenta, black. *Cornice:* wood or pressed metal, .3-.6 proud, .5-.9 high, brackets .7 at the lot lines, paint peeled on 20-40 % of the length on Yonge `[M]`. *Stuck on:* window AC in 1 of 8 upper windows, conduits, meters, downspout per lot line, dish 1 in 6, galvanised duct .3-.5 thick up the front or side of 1 restaurant in 4, lease banner 1.2 x 2.4 on 1 in 12.
- **F08 Bay-and-gable, Annex, Queen Anne** [houses-shaw, -cabbagetown, -584-dundas, -9-11-spadina]. *Front:* one half is a canted (from 1875) or square (late 1880s [8]) two-storey bay 2.4-2.8 wide and .6-.9 deep under a gable of 55-64° `[M]`; bargeboard .25-.40 deep with cut-outs or bosses every .55 `[M]`; the other half has the door (.85-.95, transom .4), one tall window above it and the low eave. *Semi:* gables outside and doors together, or the reverse. *Row of 3-6:* all bays on the same side. *Colour* is per unit: orange brick, ivy, blue-grey, red, buff, charcoal side by side on Shaw `[M]`; buff arches and belts on 3 of 4 bare red fronts. *Porch* on .75: 1.5-2.0 deep, posts .14, spindle frieze .35 `[M]`, own roof; 4-6 steps in concrete, lumber or stone; iron fence .9-1.0 at the pavement; yard 2-4 deep. *Gable:* attic window .6 x .9, fish-scale shingles, louvre. *Annex and Queen Anne* (1 in 4 in the Annex): brown sandstone base .8-1.2, round arches 1.5-2.2 wide with stones .45 long, turret or loggia in the gable, carved panels `[M]`. *On shopping streets* (class S in Kensington, Baldwin, Yorkville, College): the house stands 3-5 behind a flat one-storey shop filling the front yard; the gable must show above the shop.
- **F09 Porch house, foursquare** [houses-351-palmerston, detail-edwardian]. Box 7-8 wide (semi 5 + 5); hip roof with a pedimented dormer, or a full front gable in white shingles. *Porch* over all or half of the front, 2.1-2.4 deep: brick piers .45-.90 x 1.1 high, white Tuscan columns .20-.25, entablature .45, often a balcony on top `[M]`. Ground window 1.9 x 1.9 with leaded transom, two-storey side bay, flat arches with splayed stone ends and keystone, rubble base .7-.9, chimney 1.0 x .6 standing 2-4 above the eave with clay pots `[M]`. White or cream soffit .6-.75 deep. Side wall in darker common brick, .9-2.5 gap to the neighbour, gas meter, side door.
- **F10 Stone institution, church** [stone-university-college]. Grey-brown coursed rubble (S5), buff dressings (S1/S2) at openings, belts and corners; windows 1.0 x 2.2 in threes, round arches; slate with purple and green bands, iron cresting .3-.4 `[M]`. *Brick churches 1870-95:* buff brick, buttresses .5-.6 wide every 3.4-4.4, lancets .9-1.4 x 3-5, slate or copper spire; stained glass is dark grey outside by day and coloured only when lit inside. *Schools 1890-1930:* red brick on a stone base, windows 1.1 x 2.4 in groups of 3-5, central gable or tower.
- **F11 Limestone bank, Deco tower** [deco-canada-life, deco-loft-balfour, night-bank]. *Branch bank* (440 College `[M]`): corner lot, two dressed fronts, cream terracotta pilasters over two tall storeys, arched portal 3.0, modillion cornice about 1.1 deep at 11 high, solid parapet; brick behind. *Tower:* rusticated base of 3 storeys, plain shaft of 12-lite metal sash in 2.9 bays, giant order or relief at the top, setbacks, dark metal spandrels `[M]`. *Balfour type:* stone base with 4 m arches, buff-brown brick with patchy repairs, pale green frames, chevron crown `[M]`. *Dirt:* clean where rain hits, S2/S3 under ledges, brown runs under bronze.
- **F12 Brutalist, plain concrete** [brutalist-robarts]. 70-85 % wall. Faceted bays 1.5-3 deep, bush-hammered ribs between smooth bands of .3-.5, slots .4-.9, soffits 6-10 above the plaza `[M]`. *Small type* (schools, community centres, 707 Dundas W): brown brick or split-rib block (S16), 1-3 storeys, clerestory .8-1.2 high under the roof, orange-red or brown frames, exposed ramps with brown stains `[M]`. Stains hang from every joint and sill end, .1-.4 x 1-6, albedo x .3-.5.
- **F13 Mid-rise** [midrise-301-markham]. Brick or precast frame .5-.9 thick, window wall inside, juliet guards; street wall 10.5-25 high, then 1-3 glass or metal storeys set back 1.5-3 under a thin slab projecting 1.8 (Ideal Lofts, 8 storeys `[M]`). Ground 4.3-5.0 in limestone look or black stone, shops, one garage door 5-6 wide. White ribbed plant box, planters. The rear steps down in terraces.
- **F14 Retail base** [condo-231-college]. Glass 60-85 % at grade, 3-4 high, black or clear frames; sign zone .9-1.5; canopy 1.2-3.0 deep at 3.0-4.5. Above: blank panels, vinyl over every 3rd window, or banners of 5 x 10 on Yonge. Between Gerrard and Queen many old Yonge fronts wear metal or vinyl skins and carry steel billboard frames 4-8 high on the roof `[M]`.
- **F15 Garage** [parking-garage]. 1.0 concrete upstand, 1.4-2.0 black opening, columns .9; ivy on the lower two levels, mesh at grade, one brick stair bay, blue sign on a blade, height bar `[M]`. Night: 4000 K tubes on the ceilings, one per 5-6, seen from below.
- **F16 Shed, works** [industrial-lane]. Long low brick, or ribbed steel at .2 pitch over a 1.2 block base; roll-up doors, dock at 1.2 with a rusty leveller `[M]`, gooseneck lamps, chain-link 1.8-2.4, gravel edge, trailers. Steam plant (Pearl St): brown brick panels in a light steel frame, concrete base 3.3, stack 4 thick x about 60 with plume `[M]`.
- **F17 Hospital, new institution** [hospital-sickkids]. Unitised glass with fins .3 deep at random .5-1.5 spacing in white, grey and yellow, yellow soffits, round concrete columns 2-3 storeys at the lobby, glazed bridge over the street `[M]`. Older wings: beige limestone or precast bands with ribbon windows, 2-3 storeys of grey plant screen, red H sign, ambulance canopy.
- **F18 Post-war infill, strip** [infill-525-dundas, strip-883-dundas]. *1950s:* 2 storeys, buff or white glazed brick, aluminium ribbon, flat metal cap. *1970s* (525 Dundas W): 3 storeys, red-brown brick, tan tile spandrels, ribbon of 8-9 lites, lightbox 5 x 1.2, vertical signs .9 x 2.5 `[M]`. *1980s* (393 Dundas W): 4 storeys grey-buff brick, round stair tower, striped awning 1.5 deep, red letters 1.2 high `[M]`. *Strip corner* (883 Dundas W): one storey of 5.7, brown steel mansard 1.8, box sign 8 x 1.6, parking in front, mural on the neighbour `[M]`. They break every old row: 1 lot in 5 on Dundas, Spadina and College, 1 in 10 on Queen W.
- **F19 Walk-up** (no photo, all est.). 3-4 storeys, 12-20 wide, symmetrical; centre door in a stone surround with the building's name, stair windows between floors, sun-porch or balcony stacks beside it, stone coping, half-basement flats with windows at the pavement, garden strip 2-4. 1950s: buff or brown brick, wide aluminium windows, corner balconies, no ornament.
- **F20 Lane garage** [lane-huron]. Rows of garages 3.0-3.6 wide on lanes 4.5-5.0 wide (narrowest 3.2) `[M]`; sectional doors in white, beige or brown, or plywood; block, board or stucco; tags on about 70 % of doors `[M]`; every 5th gap is a timber fence 1.8-2.4; cables on the wall at 3.5 `[M]`; 1 in 25 is a new laneway house, 5.5-6.3 high, black metal and cedar.
- **F21 Cottage, mansard and Georgian row** [row-corktown]. *Corktown row* `[M]`: lots 4.3-4.5, ground 3.35 in clapboard, scalloped shingle or stucco (teal, cream), mansard 2.9 in blue-grey shingle, one dormer per lot under a white gabled hood, door .85 x 2.0 with an arched transom in red or yellow, picket fence or door straight on the pavement. *Gothic cottage:* 1.5 storeys, 5-6 wide, side gable 40-45° with a centre gable over an arched window. *Georgian row* (King E): eave 6.3, 6/6 sash in dark green, stone lintels .3 x 1.3 `[M]`. Metal-capped firewalls .3-.5 above the roof and one chimney at every lot line.
- **F22 Townhouse** [townhouse-coop]. *1960s-70s co-op and public housing* (Alexandra Park, parts of Regent Park): 2-3 storeys, flat, brown-red brick, aluminium window strips with white panels, dark metal cap, blank end walls with murals, asphalt courts `[M]`. *1990s:* red brick, bay windows, small gables, stucco top. *2005+:* charcoal brick, cedar, black frames, roof deck with glass guard, garage door 2.6. *Stacked rows* (Liberty Village, King W): units 4.2-4.6 wide, 3.5 storeys, stoops of 6-9 steps, gas meters and AC units on the front.
## 7. Street level
### 7.1 Two measured shopfronts
Heights above the pavement at the facade line `[M]`.

| element | 825 College (lot 6.0) | 1118 Queen E (lot 4.7-5.2) |
|---|---|---|
| bulkhead | brick .65-.85 | panelled wood .80 |
| display glass | .85 to 2.75 (1.90 high) | .80 to 2.65, lites 1.3-1.4 wide |
| transom | none | .55 high, head at 3.35 |
| door | .97 x 2.13, gold aluminium, set back about 1 | .95 in a centred recess |
| posts | .20 | .10-.15 |
| sign band | 2.80 to 3.90 (1.10 high x 6.0 wide), letters .40, second line .12, round logo .90 | 3.35 to 3.95 with cornice |
| lights | OPEN neon .50 x .30 at 2.1 | globe lamp .33 at 2.85 beside the door |
| on the glass | posters .63 x .95 | - |
| above | blank light box .33 x 1.15 at 5.1-6.25, lozenge blade sign 1.7 x 1.3, barber pole, AC | oriel on the cornice, awning 3.8 x 1.0 drop |

Rules: lot width - .2-.4 of piers = storefront width. Layouts by lot: <5.2: door at one side + one pane, plus a .9 door to the flats on 60 %; 5.2-6.5: recessed centre door between two panes, flat door at the lot line on 70 %; wider: two shops or a corner cut-off of 1.5-2.0 at 45° with the door in it on 60 % of corners (est.). Recess depth 1.0-1.5, side panes splayed 30-60°. Recent refits: full glass 2.7-3.2 high, black frames, no bulkhead.
### 7.2 What the shops are
Share of map points per main street in % `[M]` (OSM, 4,707 points on the segments). Use it to draw storefront class, sign language and night hours.

| street | shop | restaurant | cafe, fast food | bar | grocer | service | bank | pharmacy | gallery, books | vacant |
|---|---|---|---|---|---|---|---|---|---|---|
| Queen W | 31 | 16 | 15 | 4 | 4 | 14 | 1 | 1 | 7 | 8 |
| Queen E | 16 | 11 | 14 | 6 | 10 | 16 | 1 | 1 | 5 | 15 |
| King W | 10 | 24 | 16 | 9 | 4 | 26 | 2 | 2 | 0 | 3 |
| Dundas W | 14 | 20 | 18 | 5 | 6 | 24 | 3 | 2 | 3 | 4 |
| College | 15 | 25 | 16 | 9 | 4 | 21 | 1 | 3 | 3 | 3 |
| Bloor W | 20 | 18 | 15 | 4 | 6 | 24 | 2 | 2 | 2 | 5 |
| Yonge | 21 | 14 | 28 | 1 | 5 | 15 | 2 | 2 | 3 | 8 |
| Spadina | 23 | 24 | 14 | 2 | 7 | 18 | 3 | 1 | 3 | 3 |
| Ossington | 25 | 20 | 14 | 10 | 3 | 18 | 2 | 0 | 3 | 2 |
| Parliament | 19 | 20 | 11 | 3 | 19 | 16 | 2 | 5 | 3 | 1 |
| Church | 13 | 17 | 21 | 11 | 6 | 16 | 6 | 4 | 2 | 6 |
| Kensington Ave | 42 | 12 | 15 | 3 | 13 | 12 | 0 | 0 | 0 | 3 |
| Augusta | 19 | 25 | 23 | 11 | 8 | 11 | 0 | 1 | 1 | 0 |
| all | 19 | 19 | 18 | 5 | 6 | 20 | 2 | 2 | 3 | 5 |

Second script on signs (est.): Chinese on Spadina and Dundas W from Beverley to Bathurst (.8 of shops) and on Yonge Gerrard-Wellesley (.25); Korean on Bloor W from Bathurst to Christie (.7; 32 Korean restaurants mapped `[M]`); Vietnamese on Spadina, Ossington; Portuguese on Dundas W west of Bathurst; Italian on College west of Bathurst; rainbow flags and rainbow crossings on Church from Wood to Gloucester. All names in the game must be invented.
### 7.3 Signs
| type | size | mounting height | look | share of shops (est.) | night cd/m² (est.) |
|---|---|---|---|---|---|
| fascia panel with letters | lot width x .6-1.1; letters .25-.45 | bottom 2.8-3.0, top <=4.5 or the second-floor sill [1] | painted wood, aluminium composite, black with white letters most common | .40 | lit by 2-5 gooseneck or LED bar lamps: 20-60 |
| internally lit box sign | lot width x .9-1.2 x .20-.30 deep | same | white acrylic with red, blue or green print; aluminium rim .05 | .25; Chinatown and Dundas W .50 | 120-300 |
| channel letters | .35-.75 high, .08-.12 deep | on the fascia | white or colour face, or halo | .15; new buildings .50 | 150-300 |
| blade sign | round or square .6-.9, .10-.20 thick, arm .3 | 2.8-3.6, clear height >=2.5, out <=1.0, <=1.0 m² per face, one per 6 [1] | painted, half are lit | .30 | 0-200 |
| old big blade or lozenge | 1.6 x 1.9 (King and John), 1.7 x 1.3 (College) `[M]`, on a steel bracket with stays | 3.5-6.5 | lightbox | .06 | 120-300 |
| vertical box sign | .9 x 2.5 `[M]`; Chinatown 1.0-1.2 x 3-5 | 3.0 to the third floor | red, yellow, white, characters stacked | Chinatown .35, elsewhere .03 | 120-300 |
| window sign inside upper windows | 1.1 x .8 `[M]` | 2F sill | lightbox behind glass | .08 | 150-300 |
| OPEN neon, LED text | .50 x .30 | 1.8-2.2 | red, blue ring | .45 | tube 1,000-3,000 over 10 mm |
| flyers, vinyl on glass | .2 x .3 to full pane | .8-2.4 | <=25 % of the glass by law [1], more in reality at bubble tea and vape shops | .60 | - |
| side-wall ad (paint or vinyl) | 3-6 x 4-8, <=20 m², top <=15 [1] | above the lower neighbour | big flat colour, one image | 1 per 150 m of main street | unlit or 3-4 arm lamps, 30-80 |
| tower logo | letters 2-4 high, <=25 m², top floor only [1] | top storey | white or blue-white | offices >=10 storeys, 1-2 faces | 100-300 |

Chinatown exception: signs on 30/20/10 % of the first/second/third storey wall, projecting up to 1.5, up to 4.5 m² per face, up to the third floor [1]. King-Spadina heritage district: fascia <=.6 high [7]. Yonge at Dundas: whole facades are screens or printed wraps; the sizes there follow an older by-law chapter that I did not read.

**Awnings.** On 25 % of shops (Chinatown, Kensington 45 %; est.). Fixed fabric wedge: drop 1.0 `[M]`, out .9-1.5, bottom edge 2.3-2.5, valance .20-.25 with letters .12-.15; width = storefront. Colours A1 .35, A2 .12, A3 .12, A4 .16 (stripes of .15-.20), A5 .05, white or grey .12, other .08. Sun-faded tops: x1.3 lighter, less saturated. Retractable cassette awnings on new patios.
**Closing time.** Folding accordion gates inside or outside the glass on 15 % of shops, 25 % on Yonge and Kensington; solid roll shutters on 5 %, tagged on 8 of 10. Vacant 5 % (Queen E 15 %, Queen W and Yonge 8 % `[M]`): brown paper or whitewash on the glass, lease board, tags, bills pasted edge to edge.
**In front.** Produce stands .8 deep x 3-5 long under the awning (Chinatown, Kensington, grocers), A-boards .6 x 1.0, patio fences 1.0 high with string lights at 2.2 `[M]`.
## 8. Roofs, backs, wires
| family | roof surface | on the roof (count, size) |
|---|---|---|
| F01 | R4 gravel, pavers .6, podium green roof or pool terrace | plant box 60-70 % of the tower plan, 5-9 high; 2-6 cooling fans 2-3 wide; rig on rails; antennas |
| F02 F04 | R4 or R5 | cooling towers 2-4 of 4 x 6 x 5; louvred walls; helipad none; window rig arm 6-10 long; flagpole 6-8 |
| F05 | R4 | box 6 x 12-20 x 4-6; 4-12 mobile antennas on the box edges; make-up air unit 2 x 5 x 2 |
| F06 F18 | R6 or R5 | 1 AC unit 2 x 2 x 1.5 per 250 m², stair box 2.5 x 4 x 2.6, skylights 1.2 x 2.4, ducts .4-.6 |
| F07 | R6, sloping 2 % to the rear | parapet .3-1.0; brick chimney .5 x .9 x 1.0-1.5 at the lot line on 60 %; 1 AC condenser per 2 lots; kitchen fan .6 with a duct on 25 %; deck 1 in 10; hatch .8 |
| F08 F09 F21 | R1 .75, R2 .15, slate R3 .03, metal or green shingle .07 | chimney .6-1.0 x .4-.6, 1.0-4.0 above the eave, one per unit; plumbing stack .08 x .4; skylight 1 in 6; dish 1 in 8; solar 1 in 40; third-floor deck behind 1 in 15 |
| F14 F17 | R5 | units 2.4 x 5 x 2 every 200 m²; screens 2-3 high |
| F16 | tar, ribbed steel | turbine vents .5 every 6-8, sawtooth glass to the north |

(Counts est. except where section 6 marks them.) From the car roofs are seen on hills, ramps and the Gardiner, 8 to 12 above grade: rooftops of F06, F07, F15, F16 and podiums along the Gardiner matter.
Backs: brick rear walls with steel stairs, wood decks 2.5 x 3, galvanised ducts, gas meters in rows, bins, wires stapled along the wall at 3.5, dish; one lane every 60-75 m behind the main streets. Hydro service: cable from the pole to a mast at the second-floor corner of each shop and house (the poles belong to the street furniture).
## 9. Night
### 9.1 Fraction of openings lit by hour
Weekday, dark sky. Levels for 20-22 h are counted in photos: CityPlace tower 237 windows .39 bright + .22 dim, 1960s slabs 306 windows .47 + .13, brick slab 126 windows .44 + .45 at dusk, condo at King and John about 300 openings .22 bright and dim together (late evening), office towers .45-.52, one strip-window office .65 of its ribbon length, flats over shops .10-.15 `[M]`. The decay after 20 h follows published counts of switched-on windows and signs in German towns [10], shifted .75 h later for condos (est.). Office, shop and hospital rows are estimates.

| use | 17h | 18h | 19h | 20h | 21h | 22h | 23h | 0h | 1h | 2h | 3h | 4h | 5h | 6h | 7h |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| condo homes F01 F13, bright | .25 | .33 | .38 | .40 | .38 | .34 | .29 | .21 | .14 | .08 | .05 | .04 | .05 | .13 | .25 |
| condo homes, dim (one lamp, TV) | .13 | .17 | .20 | .21 | .20 | .18 | .15 | .11 | .07 | .04 | .03 | .02 | .05 | .13 | .25 |
| apartment slabs F05 F19, bright | .29 | .38 | .44 | .46 | .42 | .36 | .27 | .18 | .11 | .07 | .05 | .04 | .05 | .13 | .25 |
| apartment slabs, dim | .10 | .13 | .15 | .16 | .15 | .12 | .09 | .06 | .04 | .02 | .02 | .01 | .05 | .13 | .25 |
| houses F08 F09 F21 F22, any window lit | .24 | .31 | .36 | .38 | .34 | .28 | .21 | .13 | .08 | .05 | .04 | .03 | .05 | .13 | .25 |
| flats over shops F07 | .10 | .13 | .15 | .16 | .15 | .13 | .10 | .07 | .04 | .03 | .02 | .01 | .05 | .13 | .25 |
| offices built before 2000 F03 F04 F11 | .90 | .85 | .70 | .58 | .50 | .42 | .34 | .28 | .25 | .25 | .25 | .25 | .25 | .32 | .60 |
| offices after 2005 F02 (sensors) | .90 | .80 | .55 | .40 | .30 | .22 | .16 | .12 | .11 | .11 | .11 | .10 | .14 | .18 | .50 |
| lofts and studios F06 | .75 | .62 | .46 | .36 | .30 | .24 | .18 | .12 | .10 | .08 | .09 | .09 | .10 | .10 | .25 |
| shops trading (rest closed) | .95 | .88 | .70 | .50 | .32 | .18 | .10 | .06 | .05 | .04 | .04 | .04 | .04 | .14 | .25 |
| closed shop with display light left on | .55 | .55 | .55 | .55 | .55 | .48 | .42 | .35 | .32 | .28 | .27 | .27 | .26 | .26 | .25 |
| restaurants and bars trading | .90 | .95 | 1 | .97 | .95 | .85 | .65 | .50 | .42 | .35 | .04 | .05 | .07 | .08 | .10 |
| signs lit | .90 | .90 | .90 | .90 | .84 | .72 | .59 | .50 | .45 | .43 | .42 | .42 | .42 | .42 | .42 |
| hospital wards and labs F17 | .85 | .81 | .76 | .72 | .64 | .55 | .48 | .42 | .41 | .41 | .41 | .40 | .48 | .55 | .75 |
| university, library F10 F12 | .80 | .71 | .62 | .55 | .48 | .38 | .28 | .15 | .14 | .14 | .13 | .13 | .12 | .23 | .35 |
| hotel rooms | .35 | .39 | .42 | .44 | .46 | .42 | .32 | .20 | .15 | .09 | .09 | .10 | .10 | .22 | .36 |
| stairs, corridors, lobbies, garages | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 |

Formula behind the home rows: p(t) = .06 + .94 / (1 + exp(.8 (t + .9))), t = hours after midnight (negative before); signs: .44 + .56 / (1 + exp(1.0 (t + 1.7))) [10]. Weekend: homes +1 h, offices x .4, bars +1 h (est.). In December the 17 h column is already dark (sunset 16:43); in June nothing is dark before 21:30.
### 9.2 How the lit openings are arranged
- Offices: draw per floor and tenant block, runs of 3-14 modules of 1.5 (median 6) `[M]`; 10-15 % of floors fully lit, 25-35 % fully dark; ceiling fixtures visible as dashes 1.2 x .15 per 1.5 x 3.0 `[M]`; blinds almost never down `[M]`. Cleaners: one full floor lit that moves down the tower between 19 and 23 h (est.).
- Homes: draw per unit, then per room. Living room = widest opening, 2-4 neighbouring lites share one state; bedrooms half as likely. Closed drapes glow evenly at .4-.7 of the open room and hide the interior.
- Stairs and corridors: one continuous vertical strip per slab building, cool white, on all night. Lobbies: brightest ground-floor opening, 60-200 cd/m².
- Upper floors above shops are mostly dark: 2 of 12 windows at King and John `[M]`. A street where every upper window is lit is wrong.
- Balconies: 5 % with string lights or a blue or purple LED strip `[M: 1 to 3 per tower]`; lit rooms brighten the soffit above them.
### 9.3 Colour and brightness
Counted colour temperature of lit windows in slab apartments (camera white balance, so ±500 K): <2400 K .10, 2400-3200 .29, 3200-4200 .34, 4200-5500 .18, >5500 .08 `[M]`; [10] found 39 % of private windows orange. Draw homes: 2700 K .45, 3000 K .22, 3500 K .10, 4000 K .13, 5000-6500 K .06, coloured .04. Offices 3500 K .45, 4000 K .50, 5000 K .05. Shops 3000-3500 K .45, 4000 K .35, 5000-6500 K .20 (convenience, Chinatown). Bars 2200-2700 K.

| what | cd/m² | scene units |
|---|---|---|
| home, main light on, average over the opening | 8-20 | .08-.20 |
| home, one lamp or TV | 2-6 | .02-.06 (TV flickers blue, 100-250 on the screen) |
| lamp shade or bulb seen directly | 800-3,000 | 8-30 over .01-.05 m² |
| office, lit module, average | 40-120 | .4-1.2 |
| office ceiling fixture | 2,000-5,000 | 20-50 over 2-4 % of the opening |
| shop window, average | 60-180 | .6-1.8; pharmacy and grocer up to 2.5 |
| recessed shop door, lit ceiling | 100-300 | 1-3 |
| restaurant / bar / cafe, average | 5-30 / 2-10 / 30-80 | .05-.3 / .02-.1 / .3-.8 |
| signs: legal maximum at night | 300 | 3 [1] |
| washed bank facade: average / hot spot | 5-15 / 20-40 | .05-.15 / .2-.4 |
| glass crown of a condo | 50-150 | .5-1.5 |
| unlit wall near a street lamp | .2-1.5 | .002-.015 |
| road under street lamps | 1-3 | .01-.03 |

All absolute values are estimates (L = lux x albedo / pi x VLT, 100-150 lux at home, 350-500 in offices, 500-1,000 in shops). Ratios to hold them against `[M]` (from photos with a tone curve, so real ratios are larger): King and John: door recess .59, shop window .45, pavement at the door .28, road .11, second-floor brick .04-.08, unlit condo .015, sky .004. College bank: hot spot .46, facade mean .22, unlit neighbour .066, sky .01. The Well: pharmacy .42, bookshop .17, paving .09, unlit dark brick .007-.03.
### 9.4 Lit architecture
- F11 banks 1 in 4 (est.): up- and down-lights on every pilaster at 3.5-4.5, 2700-3000 K, soffit lit (College and Bathurst `[M]`). F10: 1 in 10. F06/F13 refits: brick piers up-lit 2700 K (The Well `[M]`).
- Tower tops: glass crown cool white on 6 of 10 condos over 100 m; office top logos; red aircraft lights in pairs on roofs over 45 (steady at night; est.). CityPlace podiums and one crown in purple or blue `[M]`.
- Neon or red LED on one facade colours the white front next door over its full height (King W `[M]`): local coloured bounce is part of the look.
- Two street-light colours meet: new LED heads blue-white, old globes and lane lamps amber (King and John `[M]`), so brick reads orange on one side of a corner and purple-red on the other.
## 10. Dirt, damage, graffiti
| pattern | where | size | albedo factor | families, share |
|---|---|---|---|---|
| soot band | under cornices, sills, belts | .3-1.5 long | x .5-.7 | old brick and stone, .8 |
| rain-washed strip | below sill ends, at downspouts | .1-.2 wide | x 1.1-1.3 | F11 F10 .5 |
| salt bloom | 0-.6 above pavement | patchy | x 1.2-1.5, greyer | brick bases .4 |
| repointed or replaced patch | walls, above openings | 1-6 m² | lighter mortar or new brick 20 % redder | F06-F09 .3 |
| blocked window | side and rear walls | opening size, set back .02-.10 | other brick or block | F06 F07 .15 |
| paint loss | cornices, painted brick | flakes .05-.3, 20-40 % of area | to wood grey or brick | F07 .3 |
| rust run | rail feet, brackets, sign bolts | .02-.05 x .3-1.0 | to .20 .08 .03 | F05 .3, F07 .2 |
| concrete spall and patch | slab edges, balcony corners | .1-.5 | patch lighter x 1.3 | F05: 1 per 3 balconies if not renovated `[M]` |
| water stain | below joints, sills, ramps | .1-.4 x 1-6 | x .28-.5 `[M]` | F12 F15 .9 |
| ivy | side walls, garages, lanes | 3-40 m² | - | F08 F09 .06, F15 .3 |
| ghost sign or old roof line | side walls | 2-6 | x .85-1.15 | F06 F07 .08 |
| snow (winter) | sills, cornices, canopies | .05-.10 deep | .85 | all |

Glass towers stay clean: tilt and reflections, not dirt, give them life.
**Graffiti `[M]` in the photos, shares est.** Tags: marker or spray, .2-.5 high, up to 2.3 above ground, on doors, meters, poles, 70 % of lane garage doors, 40-60 % of lane walls, .3 of shutters on Queen W and Kensington. Throw-ups: two colours (white, silver, red fill with black or white outline), 1.3-1.6 high x up to 6 long, from the pavement to 1.7. Roller letters: 1.0 high along parapets and the side wall just above a lower neighbour's roof (about 15 % of exposed side walls on Queen W, Kensington, Chinatown). Almost none on limestone, new condos or in the Financial District.
**Murals.** Full-height side walls of 2-3 storeys at corners and gaps: one per 100-150 m on Queen W, Kensington, Church, Dundas W; whole fascia bands (1.6 high) on vacant shops; framed boards about 5 x 5 on co-op end walls `[M]`; lanes south of Queen W between Spadina and Portland are painted almost completely.
## 11. What looks wrong in procedural buildings, against these photos
1. One material per building. Real: front brick, flank common brick, rear stucco or siding, shop base in another material, trim in 2-3 colours.
2. Windows on a uniform grid from corner to corner. Real: end margins .4-1.0, piers, a stair bay, bathroom windows smaller, blank flanks.
3. Lots of equal width and height in a row. Real: 4.3-8.8 wide, cornices jump .1-.6 between neighbours, one 1970s or 1-storey gap in five to ten.
4. Same colour family with a small jitter. Real: neighbours differ by a factor 2-3 in luminance (black paint .026 beside cream .60).
5. Flat perfect mirror glass, one reflection across the whole tower. Real: section 5.2.
6. Empty black rooms by day. Real: blinds, drapes, ceiling lights, things on the sill.
7. Every window with the same interior, all blinds at the same height, or random noise per lite instead of per unit or tenant.
8. All windows lit at night, saturated yellow, equal brightness. Real: section 9; a factor of 10-50 between a curtained bedroom and an office.
9. Condo balconies as glued boxes without a slab line, divider, guard gap or dark soffit; slab edges too thin or grey as the glass.
10. No slab edge at all on "glass towers": reads as an office from anywhere.
11. Storeys too high on housing (3.5) and too low on offices (3.0). Real: 2.65-2.75, 2.95, 3.9.
12. Brick drawn too large, joints 10-15 wide and white, running bond on Victorian walls. At 20 m brick must read as texture in value, not as a grid.
13. Brick too saturated or too dark. Real wall average in sRGB: 141-168, 90-117, 76-91, not 120, 40, 30.
14. Windows flush with the wall, or all .3 deep. Real reveal .10-.12 on houses, .15-.25 warehouse, .30-.50 stone, 0 on curtain wall.
15. Missing sills and lintels. The pale rock-faced sill (.15 x opening + .4) is the most visible detail on an Edwardian wall.
16. Roof edge as a razor line. Real: coping .05-.10 thick with a .03-.05 drip, parapets of uneven height, chimneys, ducts, antennas, plant.
17. Gables at 30-35° on Victorian houses. Real street gables 55-64°, main roofs lower.
18. Porches missing or identical; floors at pavement level. Real floors are .8-1.0 up with 4-6 steps.
19. Shops with a flat texture front: no recess, no door offset, no second door for the flats, sign band as wide as the block.
20. Signs glowing at 1,000+ cd/m², all on at 03:00. Real: section 7.3 and 9.
21. Clean streets: no wires, no meters, no downpipes, no AC boxes, no tags, no posters.
22. Bases of towers that repeat the tower grid to the ground. Real: lobby 6-9 high, podium in another material, canopy, glass 60-85 % open.
23. Dirt as an even noise multiply. Real: it hangs under ledges and in corners, the rest is clean.
24. Reflections without the street. Shop glass by day shows the sunlit opposite side in the upper half and the goods in the shaded lower half; at night the reverse.
25. Everything the same age. Mix rule per 100 m of an old main street: 60-75 % before 1930, 15-20 % 1945-90, 5-10 % after 2000, 1 vacant or boarded, 1 with scaffolding or hoarding (est.).
## 12. Distance at which features disappear
For a 1920 px wide image and a 65° horizontal view one pixel covers .66 mm per metre of distance. A feature is 1 px wide at: mortar line (.007-.010) 11-15 m; sash bar, guard rail (.03-.05) 45-75 m; frame, mullion (.06-.10) 90-150 m; brick course (.072) 108 m; sill, lintel, slab edge (.15-.36) 225-540 m; 1.5 m module 2,260 m. Halve the distance for 2 px.
So fade courses to a tinted noise by 60 m, bars and guards to a mean opacity by 40-75 m (pickets .15, glass guard .10-.20 plus its rail), keep slab lines to the horizon. Keep the glint too: a pane tilted by .0025 rad still flashes at 1 km.
## 13. Buildings worth pinning
Not landmarks, but anyone who knows the street will miss them. Coordinates are world x, z of the City address point; then height (City data, m). `P` = seen in a photo of section 14 or in one I did not keep, `K` = general knowledge, look not checked.
- **F01** 252 Church (458, -298; 165) P white 3.56 m frame grid. 70 Temperance, INDX (-108, 192; 168) P light slab panels, white .53 box frames, charcoal mullions. 70 Queens Wharf Rd (-1811, 1083; 60 in the data) P night photo. 85 Queens Wharf Rd, Spectra (-1761, 1052; 119, 39 st). 10 Navy Wharf Ct (-1161, 1042; 125, 40 st). 15 Fort York Blvd (-1343, 1031; 153, 49 st). 381 Front W (-1165, 761; 112, 36 st). 1 Bloor E (199, -1994; 257) K white undulating balconies wrapped around 76 storeys. 35 Balmuto (82, -1954; 159) K beige precast and dark glass, stepped crown. 50 Charles E (370, -1876; 188, 55 st) K wraparound balconies. 20 Edward (101, -510; 105) K black-and-white window grid. 231 College (-1060, -984) P 3-storey dark-red brick podium, grey-green window wall tower; the data has no height for it.
- **F03/F04** 11 King W (124, 465; 76) P. 415 Yonge (194, -790; 73) P beige piers, ochre spandrels, "415" at the top. 2 Bloor W (131, -2047; 149) K white precast grid, 34 st. 40 College, police headquarters (8, -1035; 63, 12 st) K stepped pink granite and blue glass.
- **F05** 20 Prince Arthur (-607, -2205; 61, 22 st) P flared white fins. 7 Carlton (197, -950; 56, 18 st) P brown precast. 44 Walmer Rd (-1436, -2355; 35, 13 st) K curved white balconies with round cut-outs. 485 Huron (-1046, -2232; 36, 13 st) K flared white ribs. 145 St George (-887, -2194; 38). 50 Alexander (392, -1201; 85, 28 st) K round tower. 40 Alexander (317, -1199; 55) and 55 Maitland (368, -1248; 55) K 19-storey slabs. 33 Isabella (319, -1672; 79), 66 Isabella (409, -1741; 77). St James Town P: 200 Wellesley E (1107, -1487; 91, 29 st), 260 Wellesley E (1289, -1551; 91, 32 st), 650 Parliament (1388, -1583; 63, 22 st), 77 Howard (1261, -1767; 69, 24 st). 155 and 191 Sherbourne (1035, -64 and 1042, -202; 51, 17 st). 91 Augusta, Alexandra Park (-1513, -263; 44, 14 st).
- **F06** Spadina: 49 (-1202, 676; 23), 96 (-1292, 311; 35), 99 (-1229, 357; 26), 110 (-1293, 258; 54, pyramid-roof penthouse [7]), 116 (-1291, 231; 25), 119 Balfour (-1229, 258; 57) P, 129 (-1225, 207; 23). Adelaide W: 312 (-941, 265; 26), 366 (-1151, 253; 28), 379 (-1326, 310; 25). 372 Richmond W (-1133, 128; 16). 60 Atlantic (-3477, 592; 16). 171 East Liberty (-3300, 634; 17). 67 Mowat, carpet factory (-3836, 519; 19) P.
- **F07** 287-291 King W at John (-834, 454; 10-13) P brick, slate mansard with patterned bands, cream dormer hoods, start of the restaurant row to the west. 387 King W (-1129, 450) P mansard. 825-827 College (-3083, -1133; 10) P. 415-421 Queen W (-1145, 76; 13) P vacant with mural. 526 and 580-588 Yonge (147, -1269 and 145, -1434; 10) the mansard rows south of Wellesley.
- **F08/F09** 584-588 Dundas W (-1468, -461) P black ground floor, green bargeboards. 9 and 11 Spadina Rd (-1249, -2124) P. 393 Manning (-2278, -1168) P. 351 Palmerston Blvd (-2076, -1228) P.
- **F11/F12** 440 College (-1872, -1056; cornice at 11) P. 212 King W (-522, 393; 30) P 5 storeys grey-buff brick, copper mansard. 330 Bay (-43, 253; 35, 11 st). 55 Bloor W, Manulife Centre (-6, -1998; 162, 51 st) K grey-brown concrete tower over a mall.
- **F13/F14/F17** 301 Markham (-1978, -985; 34) P. 595 Bay, Atrium (-11, -445; 61) K banded glass, stepped. 280 Spadina, Dragon City (-1288, -399; 37). 222 Spadina, Chinatown Centre (-1303, -214; 19). 175 Elizabeth, SickKids support centre (-161, -632; 99, 22 st) P fins. 686 Bay (-82, -607; 116) K glass with coloured bays. 76 Grenville, Women's College Hospital (-160, -1103; 59) P mottled limestone ribbon, aqua top.
- **F18** 525 Dundas W (-1341, -405; 13) P. 393 Dundas W (-953, -403; 10) P. 883 Dundas W, corner store (-2327, -528; 6) P. 707 Dundas W, community centre (-1822, -467; 8) P split block, orange-red frames, ramps.
## 14. Reference photos
45 files in `.cache/refs/facades/` (longest side 960 to 1600 px, each under 585 KB). For looking only, never to ship. Page = Wikimedia Commons file page, `https://commons.wikimedia.org/wiki/File:` + name.

| file | shows | licence | Commons file name |
|---|---|---|---|
| `condo-indx-70-temperance-straight-on` | F01 straight on: slab panel .36, guards, 7.55 unit rhythm, white box frames, drapes in most panes | CC BY-SA 4.0 | INDX Condos (70 Temperance Street), Toronto, Ontario, 2025-08-25.jpg |
| `condo-252-church-white-frame-grid` | F01 frame type straight on: 3.56 module, 2.95 storey, black infill, shift every 2 storeys | CC BY-SA 4.0 | 252 Church Condos, Toronto, Ontario, 2025-08-25.jpg |
| `condo-cityplace-window-wall-balconies` | F01 CityPlace: beige upstand bands, blue-green glass at sunset, opaque panel every 4-5 lites, glass crown | CC BY-SA 4.0 | Block 1 CityPlace Toronto Canada 2017-02-27.jpg |
| `condo-harbour-plaza-solid-white-balconies` | F01 curved solid white balcony fronts, 45-50 % of the storey | CC BY-SA 4.0 | Harbour Plaza Toronto 2025-10-05.jpg |
| `condo-231-college-brick-podium-tower` | F13/F14/F01: 3-storey dark-red brick podium, grey-green tower, open awning windows with glints | CC BY-SA 4.0 | 231 College Street in Toronto, October 12 2026.jpg |
| `tower-southcore-curtain-wall-podium` | F02 flush curtain wall: broken wavy reflections, free glass parapet, finned stone base | CC BY-SA 4.0 | Southcore Financial Centre 2025-04-17.jpg |
| `tower-11-king-w-black-steel-satin-spandrel` | F03 black I-beams, satin spandrels, very wavy glass, recessed lobby | CC0 | 11 King Street West, Toronto.jpg |
| `tower-415-yonge-beige-precast-piers` | F04 pier type: beige precast, ochre spandrels, painted ads and folding gates below | CC BY-SA 4.0 | 415 Yonge Street in Toronto, October 10 2025.jpg |
| `slab-st-james-town-balcony-elevation` | F05 straight on: 8.9 bays, 1.04 precast balcony panels, rust, spalls, coloured curtains | CC BY-SA 2.0 | St. Jamestown March 2010.jpg |
| `warehouse-401-richmond-arched-sash` | F06 segmental arches, 4-5 x 5-6 steel sash, light patches thrown by glass towers | CC0 | 401-Richmond-northeast-entrance-scaled.jpg |
| `warehouse-liberty-carpet-factory-piers` | F06 pier and panel type, corbel table per bay, roller blinds | CC BY-SA 2.0 | Liberty Village, Toronto, March 8 2025 (03).jpg |
| `deco-loft-balfour-119-spadina` | F06/F11 12-storey loft 1930: stone arches, buff-brown brick, chevron crown | CC0 | Balfour Building 1930 119 Spadina Avenue Toronto ON M5V 2L1 Canada.jpg |
| `deco-canada-life-limestone` | F11 rusticated base, plain shaft of 12-lite sash, giant order, setbacks; white precast neighbour | CC BY-SA 4.0 | Queen Street and University Avenue, September 30 2024.jpg |
| `shops-1118-queen-east-four-identical-straight-on` | F07 Edwardian, four identical fronts in four paints, oriels, pediments (measured in 7.1) | CC BY-SA 4.0 | 1118-1124 Queen Street East in Toronto, December 17 2026.jpg |
| `shops-825-college-straight-on` | F07 straight on: sign band, painted brick, two-storey oriel, blade signs, parapet graffiti (measured in 7.1) | CC BY-SA 4.0 | Storefronts along College Street in Toronto, July 5 2026.jpg |
| `shops-yonge-row-mansards` | F07 Yonge row: mansards, paired dormers, peeling cornices, a different colour on every lot | CC BY-SA 4.0 | Yonge Street, Toronto (2025)-L1007274.jpg |
| `shops-yonge-wellesley-corner-mansard` | F07 corner mansard with scalloped shingles, buff quoins, black sign band with .75 letters, murals | CC BY-SA 4.0 | Yonge and Wellesley, October 10 2025 (01).jpg |
| `shops-queen-west-side-walls-graffiti` | F07 Queen W: side walls above low neighbours, tags, ducts, chimneys, wires | CC BY-SA 4.0 | Queen Street West in Toronto, July 7 2025 (03).jpg |
| `shops-queen-west-vacant-papered-gate-mural` | F07 vacant fronts: papered glass, folding gate, painted fascia | CC BY-SA 4.0 | Birdo DMC graffiti at 415-421 Queen West, April 2026.jpg |
| `shops-kensington-mixed-eras` | F07/F08/F18 Kensington: buff 1950s ribbon-window block beside Victorian, awnings, steel duct on the front | CC BY-SA 4.0 | Buildings in Kensington Market, Toronto 2026.jpg |
| `shops-chinatown-box-signs` | F07/F18 Spadina: full-width red box signs, striped awnings, vertical signs | CC BY-SA 4.0 | Chinatown in Toronto, October 11 2025 (01).jpg |
| `infill-525-dundas-w-1970s-ribbon-windows` | F18 straight on: brown-red brick, tan tile spandrels, 1.1 lites, vertical box signs | CC BY-SA 4.0 | 525 Dundas Street West in Toronto, December 5 2026.jpg |
| `strip-883-dundas-w-7-eleven-mansard` | F18 corner strip: brown steel mansard, 8 x 1.6 box sign, mural on the neighbour | CC BY-SA 4.0 | 7-Eleven - 883 Dundas Street West in Toronto, December 5 2026.jpg |
| `houses-shaw-street-bay-and-gable-row` | F08 row: steep gables, one colour per unit, porches, steps, iron fences | CC BY-SA 4.0 | Homes along Shaw Street in Toronto, August 26 2026 (02).jpg |
| `houses-cabbagetown-bargeboards` | F08 row of three: cut-out bargeboards, canted bays, spindle porches | CC BY-SA 2.0 | Cabbagetown, Toronto, March 27 2025 (02).jpg |
| `houses-584-dundas-w-gabled-semis-and-1970s-infill` | F08 beside F18: black-painted ground floor, green trim, hydro pole with transformers | CC BY-SA 4.0 | 584-588 Dundas Street West in Toronto, December 5 2026 (02).jpg |
| `houses-9-11-spadina-rd-queen-anne` | F08 Queen Anne pair: loggias in the gables, carved panels, two trim colours | CC BY-SA 4.0 | 9 and 11 Spadina Road in Toronto, July 29 2026.jpg |
| `houses-351-palmerston-foursquare` | F09 straight on: hip roof, dormer, Tuscan porch, splayed arches, side bay | CC BY-SA 4.0 | 351 Palmerston Boulevard in Toronto, October 12 2026.jpg |
| `detail-edwardian-common-bond-brick-and-stone-sill` | Brick detail: header course every 6th row, thin joints, soot patches, rock-faced sill | CC BY-SA 4.0 | Example of the common brick bond on the exterior of an Edwardian semi-detached house in Toronto's Little Italy.jpg |
| `row-corktown-mansard-cottages` | F21 straight on: 4.3-4.5 lots, mansard, hooded dormers, coloured doors | CC BY-SA 2.0 | Corktown (51795942029).jpg |
| `townhouse-coop-1960s-end-wall-mural` | F22 1960s co-op: blank brown-red end wall, stair window strip with panels, framed mural | CC BY-SA 4.0 | Roots Run Deep mural in at Atkinson Housing Co-op in Alexandra Park, Toronto, June 2026 (wider view).jpg |
| `midrise-301-markham-brick-piers` | F13 8 storeys: brick piers, precast bands, juliet guards, set-back glass top | CC BY-SA 3.0 | Ideal Lofts at 301 Markham St, Toronto, ON, Canada.jpg |
| `stone-university-college-romanesque` | F10 coursed rubble, buff dressings, round arches in threes, banded slate | CC BY-SA 4.0 | University College at UofT, October 10 2025 (03).jpg |
| `brutalist-robarts-library` | F12 ribbed panels, slots, faceted bays, water stains | CC0 | John P. Robarts Research Library 31 Jan 2026 (1).jpg |
| `hospital-sickkids-coloured-fins` | F17 fin screen in white, grey, yellow; round columns; bridge; older brick wing | CC BY 4.0 | SickKids Patient Support Centre 2025.jpg |
| `parking-garage-college-elizabeth` | F15 1.0 upstands, black openings, ivy, blue sign | CC0 | MultistoreyCarParkToronto.JPG |
| `industrial-lane-south-of-eastern-steel-sash` | F16/F06 one-storey works: mixed brick, 5 x 6 sash with mesh, dock leveller, blocked windows | CC BY 2.0 | Alley (south of Eastern, west of Logan) (37303946910).jpg |
| `lane-huron-street-garages-graffiti` | F20 lane: single garages, tagged doors, fences, flues of townhouses | CC BY-SA 4.0 | Alleyway off Huron Street, Toronto 2026.jpg |
| `night-cityplace-condo-tower` | Night: lit crown, neutral white rooms, .39 bright + .22 dim, blue LED balconies | CC BY 4.0 | 70 Queens Wharf Rd 2023.jpg |
| `night-1960s-slab-apartments` | Night: warm rooms, coloured curtains, .47 bright, black walls | CC BY-SA 2.0 | Apartment buildings in Toronto at night - DSC 0342 (15475288340).jpg |
| `night-gerrard-strip-window-office` | Night: ribbon-window office lit in runs, brick slab, string lights, steam | CC BY-SA 4.0 | Downtown Toronto view from Gerrard Street.jpg |
| `night-financial-district-towers` | Night: pier-and-window towers .45-.52 lit, logos, floodlit crown | CC BY-SA 2.0 | Financial District, Toronto, Ontari (21217697644).jpg |
| `night-bank-college-bathurst-uplit` | Night: wall-washed bank, dark flats next door, wires catching the street light | CC BY 4.0 | College St and Bathurst St northeast corner at night.jpg |
| `night-king-and-john-mansard-corner-signs` | Night: 1870s mansard corner, box and blade signs, bright door recess, red neon spill, two lamp colours, condo .22 lit | CC BY 4.0 | King Street West at night 2021.jpg |
| `night-the-well-lit-shopfronts` | Night: pharmacy at 4000 K beside warm shops, up-lit brick piers, office line lights | CC BY-SA 4.0 | The Well at night, Toronto 2026.jpg |
## 15. Sources
1. City of Toronto, Municipal Code Chapter 694, Signs, General. https://www.toronto.ca/legdocs/municode/1184_694.pdf (sizes, heights, 300 cd/m² at night, 5,000 by day, hours).
2. City of Toronto, Tall Building Design Guidelines, 2013. https://www.toronto.ca/wp-content/uploads/2018/01/96ea-cityplanning-tall-buildings-may2013-final-AODA.pdf
3. City of Toronto, Bird-Friendly Best Practices: Glass, 2016. https://www.toronto.ca/wp-content/uploads/2017/08/8d1c-Bird-Friendly-Best-Practices-Glass.pdf
4. City of Toronto, Avenues and Mid-Rise Buildings Study, performance standards, 2010. https://www.toronto.ca/wp-content/uploads/2017/08/960c-Performance-Standards-for-Mid-Rise-Buildings.pdf (ground floor >=4.5, 3-11 storeys, penthouse <=5).
5. Historic Yonge Street Heritage Conservation District plan. https://www.toronto.ca/legdocs/mmis/2016/te/bgrd/backgroundfile-88806.pdf and https://www.toronto.ca/legdocs/mmis/2023/pb/bgrd/backgroundfile-236957.pdf
6. Mayor's Tower Renewal, Opportunities Book, 2008. https://towerrenewal.com/wp-content/uploads/2016/05/MTR-030908-part-2.pdf (shear walls about 6 m apart, exposed slab edges).
7. King-Spadina Heritage Conservation District plan. https://www.toronto.ca/legdocs/mmis/2023/cc/bgrd/backgroundfile-240523.pdf
8. S. Weir, ERA Architects, on the bay-and-gable house, JSSAC 2016. https://dal.scholaris.ca/server/api/core/bitstreams/c6203b43-3e14-4d39-a96a-8322438c1208/content (lots 12-25 ft); City heritage report on the 1883 St Nicholas St row, https://www.toronto.ca/legdocs/mmis/2015/pb/bgrd/backgroundfile-78917.pdf (block 17'10" x 28', rear wing 12' x 17', setback about 10').
9. Project data: OSM extract (buildings, points, roads), City of Toronto 3D massing heights, address points, parcels and heritage register in `.cache/raw/`; all `[M]` statistics on footprints, lots, heights, tags and shops are my own counts on them.
10. Nachtlichter project, counts of artificial lights by hour, Nature Cities 2025. https://www.nature.com/articles/s44284-025-00239-5
11. Photos: section 14.

**Not verified.** Optical values of glass, most typical storey heights of offices, interior luminances, shares marked (est.) and all neighbourhood mixes are judgement. I found no straight-on photo of a walk-up, a hotel or a 1990s townhouse row. The sign rules for the Yonge-Dundas square district (older Chapter 297) were not read. The web-search quota for this work ran out before I could look for published window-to-wall ratios or measured facade luminances in Toronto.
