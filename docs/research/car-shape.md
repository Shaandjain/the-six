# Porsche 911 GT3 RS (992.1, 2022-2025): exterior shape dossier

Everything a modeller needs to build the car from this file plus the photos in `.cache/refs/car-shape/` (51 JPEGs). Numbers are metres unless
stated. `(est.)` = estimate; everything else was published by Porsche or measured by photogrammetry (section 15).

Sections: 0 how to use, 1 dimensions, 2 centreline silhouette, 3 plan outlines, 4 section tables, 5 named 3D curves (JSON), 6 parts front to rear,
7 surface character and shut lines, 8 painted / black / carbon, 9 colours, materials, lights, 10 decals, 11 interior, 12 the 15 features,
13 mistakes to avoid and default specification, 14 photo list, 15 cameras, accuracy, checks, 16 sources.

## 0. How to use this file

- **Car frame**: x = 0 at the front axle, positive to the **rear**; y = 0 on the centreline, positive to the car's **right**; z = 0 on the ground, up.
  Right-handed, so it can be used directly as Blender world space. The car is symmetric: tables and curves give |y|. For a Y-up, -Z-forward engine:
  X = y, Y = z, Z = x (the nose then points to -Z).
- Ride height is the parked, empty car: front hub (0, z .343), rear hub (2.457, z .362).
- **Work order that gives the right car**: (1) loft the painted skin from tables A-D (section 4) and the tail section law (section 2); (2) cut it with the
  named curves of section 5 (arches, seams, glass, openings); (3) add the separate parts of section 6; (4) put the cameras of section 15 into Blender with
  the photo as background and compare. A model that matches those 14 photos within 3-4 px is right.
- Best single images: `blueprint-side-ortho.jpg`, `blueprint-front-ortho.jpg`, `blueprint-rear-ortho.jpg`, `blueprint-top-ortho.jpg` (real photos re-projected
  to a true orthographic view, 0.1 m grid) and `curve-ids-*.jpg` (same, with the curve IDs of section 5). Limits: they were drawn before the last tail
  refinement, so lamp and ducktail (x > 3.0) can be up to ~17 mm off in x; the extreme nose (x < -.95) and tail (x > 3.40) curve out of view there, use
  section 2. In the top sheet the dark patch on the door top behind the mirror (x .87-1.28) is only the mirror's image, not a part, and the car's right front
  corner is smeared: use the left half (y < 0).
- Geometry comes from ONE white Weissach-package car (9 photos solved together), then checked on 5 other GT3 RS cars.

## 1. Published dimensions and the numbers computed from them

| Item | Value | Note |
|---|---|---|
| Length | 4.572 | measured here 4.571: nose x -1.036, tail x 3.535 |
| Width without / with mirrors | 1.900 / 2.027 | measured half width .947 (rear arch) and 1.013 (mirror) |
| Height | 1.322 | **this is the top of the wing endplates, not the roof** |
| Roof peak | 1.282 at x 1.40-1.50 | measured; the wing is 40 mm higher than the roof |
| Wheelbase | 2.457 | |
| Track front / rear | 1.630 / 1.582 | front track is wider than the rear track |
| Overhang front / rear | 1.036 / 1.078 | measured; the plain GT3 is published as 1.037 / 1.076 |
| Ground clearance | 0.100 (unverified listing) | measured: splitter lower edge .112-.120, front foot .108, skirt .13 |
| Wing | span 1.726 at the lower edge of the endplates, 1.636 at the top | main plane chord .26, flap chord .155, total chord .40, endplate .47 x .197 |
| Wheels front | 10J x 20 ET45, centre lock | bead seat Ø .508, flange Ø .543, between flanges .254 |
| Wheels rear | 13J x 21 ET31, centre lock | bead seat Ø .533, flange Ø .568, between flanges .330 |
| Tyre front | 275/35 ZR20 | Ø .7005, free radius .350, **loaded radius .343**, sidewall .096 |
| Tyre rear | 335/30 ZR21 | Ø .7344, free radius .367, **loaded radius .362**, sidewall .1005 |
| Circumference front / rear | 2.20 / 2.31 | 454 / 433 rev per km |
| Brake discs, iron | front Ø .408 x .036, rear Ø .380 x .030 | dimpled face, red calipers |
| Brake discs, PCCB option | front Ø .410, rear Ø .390 | drilled face, yellow calipers |
| Calipers | 6-piston front, 4-piston rear | |
| Steering wheel | Ø .360 | |
| Turning circle | 10.5 | rear axle steering |
| Mass | 1450 kg DIN, 1795 kg gross | |
| Aero | Cd .39, A 2.21 m², CdA .862 with the DRS open | downforce 409 kg at 200 km/h, 860 kg at 285 km/h with the wing loaded |

Tyre outer face at hub height: front y .942, rear y .947, i.e. flush with the arch edge (.942 / .947). Contact centre on the ground is y .815 front, .791 rear;
with about -2° camber (est.) the wheel centre plane at hub height is y .803 front, .779 rear. Tread width front .255, rear .320 (est.). The front tyre top is level
with the arch edge (the tyre fills the arch, no gap seen from the side); rear gap to the arch edge 10 mm at the top.

## 2. Silhouette on the centreline (y = 0), front to rear

| Part | (x, z) points |
|---|---|
| Painted nose | (-1.030,.356) (-1.036,.400) (-1.030,.430) (-1.010,.460) (-.980,.495) (-.950,.518) (-.914,.538 = hood edge) |
| Hood (carbon stripe) | (-.914,.538) (-.823,.588 crest badge) (-.680,.671) (-.580,.705) (-.480,.738) (-.380,.769) (-.280,.796) (-.180,.822) (-.080,.844) (.020,.863) (.120,.880) (.210,.889 = hood end) |
| Cowl gap | black, about .03 deep, wipers inside it, (.210,.889) to (.375,.880) |
| Windscreen | (.405,.892) (.522,.966) (.658,1.040) (.793,1.112) (.930,1.180) (1.033,1.234 = header) |
| Roof | (1.130,1.253) (1.260,1.272) (1.400,1.282) (1.500,1.282) (1.660,1.274) (1.800,1.262) (2.000,1.239) (2.130,1.216 = roof end) |
| Rear glass | (2.130,1.216) (2.232,1.190) (2.408,1.140) (2.505,1.115) (2.635,1.080) (2.764,1.042) (2.877,1.006 = glass end) |
| Black engine lid | (2.877,1.006) (3.000,.967) (3.207,.905 = lid end) |
| Painted ducktail tray | (3.207,.905) scoops down to (3.33,.885 est.) and up to the lip (3.411,.914) |
| Under the lip, paint, hollow | (3.411,.914) (3.380,.880) (3.356,.855) (3.346,.843 = neck, r ~12 mm) (3.358,.828) (3.366,.816 = bead nose) (3.364,.804 = paint edge) |
| Light bar and letters | black recess 11-16 mm tall; red lens z .793 to .775, nose (3.381,.784); black gap; letters front face x 3.418, z .766 to .741 |
| Painted bumper (curve C0) | (3.397,.742) (3.425,.738) (3.450,.731) (3.473,.717) (3.492,.704) (3.508,.690) (3.519,.675 = crease, faint here) (3.531,.657) (3.535,.642 = rearmost) (3.534,.625) (3.529,.610) (3.520,.595) (3.508,.583 = paint edge) |
| Black valance (face, as if the plate recess were filled) | (3.506,.578) (3.510,.540) (3.513,.500) (3.517,.450) (3.520,.405), lip edge R9 (3.510,.382), lip nose ~3.520 (est.) |
| Exhaust, diffuser | frame top (3.525,.365), exhaust tips (3.508,.292), diffuser panel top (3.488,.326) leaning forward to (~3.40,.20 est.) |

Slopes from horizontal: hood 30° at the front edge, soft break at x -.68, then 18°, 8° at the cowl; windscreen 32° at the base, 27° at the header; rear glass 14° at the
top, 15-16° in the middle, 18° at its lower end; lid 17°. Bumper top shelf 8° at its front edge, 16° 30 mm further, 31-34° at the script, 41-54° just above the crease.

Nose section at the centre, black lower face: painted band ends z .356, black gap to z .344, mask, intake opening z .322 to .146 (opening half width .50), mesh plane at
x -.95 (z .308 to .172), split line to the splitter z .138, splitter crest (-1.038,.120), splitter underside edge z .115.

**Tail section S at |y| .58** (both sides agree within 3 mm, max 7): (3.3415,.740) (3.3695,.728) (3.394,.715) (3.4155,.702) (3.430,.690) (3.4415,.675 crease) (3.4455,.660)
(3.4455,.642) (3.4445,.620) (3.4415,.600) (3.4375,.583) (3.424,.573 paint edge) (3.4225,.562) (3.4245,.540) (3.429,.500) (3.4345,.450) (3.4395,.405) (3.4535,.390)
(3.4605,.380) (3.4625,.370 lip nose) (3.4595,.350) (3.4475,.320) (3.4285,.280) (3.4085,.240) (3.3985,.220) (3.3855,.200) (3.351,.184 bottom). Rows above z .70 lie inside
the lamp at that |y| and only serve the law below; the real shelf just inboard of the lamp, |y| .44, is (3.40,.733) (3.424,.717) (3.45,.697).

**Law for the whole tail fascia, |y| <= .58**: `x(y,z) = C0(z) - [C0(z) - S(z)] * (y/.58)²`, z from .74 to .58. It reproduces R1 and R6 within 3 mm. Beyond .58 follow R1 and R6.
The valance face (z .57 to .40) follows the same law, with the black-valance row as C0 and the lower half of S.
Cove under the lip at |y| .43, the same seven points as the centre row: (3.337,.898 lip) (3.325,.875) (3.312,.853) (3.304,.841 neck) (3.322,.826) (3.335,.814 bead nose) (3.333,.804 paint edge);
in between, blend each point with weight (y/.43)². So the neck sits 65 mm ahead of the lip at the centre and 33 mm at the ends.

## 3. Plan outlines (top view), (x, |y|)

| Line | Points from the centre outward |
|---|---|
| Hood front edge, z .538 | (-.914,0) (-.912,.064) (-.909,.128) (-.902,.193) (-.893,.257) (-.879,.321) (-.861,.385); then seam F1 |
| Nose maximum, z .40 | (-1.036,0) (-1.030,.16) (-1.016,.28) (-.983,.40) (-.926,.51) (-.857,.64) (-.810,.709) (-.659,.845) (-.480,.914) |
| Splitter leading edge, z .12-.14 | (-1.038,0) (-1.036,.12) (-1.028,.24) (-1.007,.36) (-.964,.48) (-.893,.60) (-.797,.72) (-.738,.78) (-.672,.84) (-.610,.89) |
| Rear bumper, z .616 | x = 3.533 - .259 y² for y < .55, then parallel to R1; overall maximum 3.535 at z .64 |
| Rear crease R1, z .675 | (3.519,0) (3.513,.15) (3.498,.30) (3.476,.42) (3.448,.55) (3.421,.622) (3.373,.672), then along R1 to the wheel arch |
| Ducktail lip R5 | (3.411,0) (3.406,.086) (3.396,.172) (3.381,.258) (3.363,.344) (3.350,.395) (3.337,.430), then the rim turns forward (6.8) |
| Black lid panel, rear edge R12 | x = 3.207 - .565 y² up to y .43, corner radius ~60 mm |
| Paint edge above the light bar | curve R13 |
| Paint edge under the letters | curve R14 |
| Widest points | front arch y .943 at x -.12, z .67; door crease y .89; door waist y .815 at z .35; rear arch y .947 at x 2.24-2.44 |

Between z .43 and .538 the nose plan moves linearly from the "nose maximum" row to the hood-edge row with weight .05 at z .43, .21 at .46, .46 at .495, .70 at .518, 1 at .538
(soft roll-over, no crease).

## 4. Section tables of the painted skin

Values are the fitted outer skin (thin-plate surface through all measured curves and silhouettes). Glass is part of the skin. `arch` = inside the wheel opening, `-` = no
skin there. Expected error: ±5-10 mm next to a named curve, ±10-15 mm in between. Where a table and a curve of section 5 disagree, the curve wins. Row steps finer than 5 mm
are fit noise: keep the lofted surface smooth, do not reproduce ripples.

Use Table B where the surface is flatter than ~45° (hood, roof, glass, deck, inner fender) and Tables A, C, D where it is steeper (flanks, nose); blend across the shoulder.
Station names: nose = Table D, headlight x -.60 to -.30, front axle 0, door leading edge .53, mid-door 1.15, B-pillar 1.75, rear axle 2.46, tail lamp 2.90-3.24.

### Table A: half width y at height z (rows x, columns z)

```csv
x\z,.62,.66,.70,.74,.78,.82,.86,.90,.95,1.00,1.05,1.10,1.15,1.20,1.25
-0.60,.621,.464,-,-,-,-,-,-,-,-,-,-,-,-,-
-0.50,.822,.794,.736,-,-,-,-,-,-,-,-,-,-,-,-
-0.40,.875,.850,.824,.797,-,-,-,-,-,-,-,-,-,-,-
-0.30,.913,.896,.872,.838,.788,-,-,-,-,-,-,-,-,-,-
-0.20,arch,.932,.914,.882,.831,.757,-,-,-,-,-,-,-,-,-
-0.10,arch,arch,.938,.910,.843,.774,-,-,-,-,-,-,-,-,-
0.00,arch,arch,.938,.919,.850,.781,.089,-,-,-,-,-,-,-,-
0.10,arch,arch,.931,.915,.867,.801,.373,-,-,-,-,-,-,-,-
0.20,arch,.930,.921,.906,.867,.790,.485,-,-,-,-,-,-,-,-
0.30,.923,.917,.906,.888,.851,.782,.663,-,-,-,-,-,-,-,-
0.40,.914,.900,.886,.867,.836,.789,.709,.341,-,-,-,-,-,-,-
0.53,.904,.879,.865,.847,.824,.795,.719,.543,.309,-,-,-,-,-,-
0.70,.901,.879,.857,.836,.815,.791,.754,.713,.634,.441,.201,-,-,-,-
0.90,.891,.870,.848,.824,.798,.772,.749,.736,.721,.694,.643,.519,.256,-,-
1.15,.880,.861,.840,.816,.790,.765,.743,.728,.715,.702,.684,.660,.625,.566,.280
1.40,.874,.861,.845,.826,.802,.774,.743,.715,.690,.674,.659,.642,.620,.584,.502
1.60,.868,.859,.850,.837,.821,.800,.766,.701,.662,.644,.630,.615,.595,.567,.510
1.75,.860,.852,.847,.837,.824,.812,.802,.707,.647,.627,.613,.598,.580,.556,.353
1.90,.866,.857,.849,.839,.827,.811,.785,.714,.647,.620,.603,.587,.569,.544,.126
2.05,.912,.898,.884,.868,.849,.821,.780,.719,.651,.617,.596,.578,.557,.467,-
2.20,arch,.942,.929,.910,.883,.847,.796,.727,.650,.613,.588,.565,.531,-,-
2.35,arch,arch,arch,.940,.913,.875,.821,.746,.652,.603,.573,.537,.232,-,-
2.46,arch,arch,arch,.945,.921,.885,.834,.758,.646,.590,.556,.493,-,-,-
2.60,arch,arch,arch,.935,.910,.875,.830,.751,.616,.562,.511,-,-,-,-
2.75,.943,.932,.919,.894,.864,.828,.780,.683,.577,.513,-,-,-,-,-
2.90,-,.882,.857,.831,.809,.769,.703,.605,.517,-,-,-,-,-,-
3.05,-,.815,.767,.752,.748,.705,.621,.522,.078,-,-,-,-,-,-
3.12,-,.790,.732,.713,.708,.663,.561,.354,-,-,-,-,-,-,-
3.18,-,.768,.700,.675,.672,.618,.520,.226,-,-,-,-,-,-,-
3.24,-,.749,.664,.636,.631,.547,.502,-,-,-,-,-,-,-,-
```

Rows x -.60 to -.40 at half width .58-.82 pass over the headlight lens (dome included). For x >= 3.05 the values at z .71-.80 are the face of the lamp band. The tail shoulder
between seam R3, rim R5 and paint edge R13 (x > 3.05, z .80-.90) is interpolated, ±15 mm.

### Table B: height z at half width y (rows x, columns y)

```csv
x\y,0,.10,.20,.30,.40,.50,.55,.60,.65,.70,.75,.80,.85,.90
-0.60,.699,.696,.687,.673,.664,.655,.635,.629,.610,.600,.567,-,-,-
-0.50,.732,.729,.724,.712,.695,.708,.714,.712,.714,.712,.692,.649,-,-
-0.40,.763,.761,.756,.747,.731,.739,.753,.767,.777,.779,.769,.736,.660,-
-0.30,.791,.789,.785,.778,.766,.766,.774,.787,.799,.807,.799,.772,.727,.652
-0.20,.817,.815,.812,.806,.796,.792,.795,.804,.814,.822,.821,.801,.766,.720
-0.10,.840,.838,.835,.830,.821,.813,.814,.820,.829,.835,.830,.803,.777,.748
0.00,.859,.858,.855,.849,.841,.830,.830,.833,.839,.844,.838,.802,.780,.755
0.10,.876,.876,.871,.865,.857,.845,.843,.844,.846,.848,.844,.821,.790,.756
0.20,.888,.886,.884,.879,.871,.858,.855,.854,.853,.850,.838,.816,.790,.749
0.30,.897,.896,.895,.892,.883,.870,.866,.863,.861,.854,.836,.811,.781,.717
0.40,.912,.912,.911,.907,.895,.883,.879,.872,.868,.862,.844,.812,.764,.660
0.53,.968,.962,.955,.950,.925,.904,.900,.895,.884,.867,.849,.814,.733,.625
0.70,1.062,1.056,1.050,1.036,1.010,.990,.977,.960,.944,.913,.864,.807,.713,.622
0.90,1.165,1.162,1.159,1.141,1.122,1.103,1.093,1.075,1.044,.991,.858,.777,.696,.601
1.15,1.258,1.258,1.256,1.248,1.242,1.224,1.208,1.176,1.116,1.006,.846,.765,.682,.570
1.40,1.282,1.281,1.277,1.273,1.264,1.250,1.228,1.181,1.079,.927,.851,.783,.689,-
1.60,1.277,1.276,1.274,1.268,1.259,1.254,1.222,1.140,.980,.901,.871,.820,.700,-
1.75,1.267,1.266,1.263,1.257,1.248,1.240,1.209,1.095,.945,.902,.894,.866,.677,-
1.90,1.251,1.252,1.248,1.240,1.230,1.226,1.192,1.059,.946,.907,.885,.840,.695,-
2.05,1.234,1.232,1.228,1.219,1.209,1.195,1.162,1.040,.951,.911,.881,.843,.778,.654
2.20,1.198,1.197,1.193,1.184,1.176,1.167,1.128,1.024,.950,.914,.888,.857,.817,.757
2.35,1.157,1.155,1.152,1.143,1.137,1.128,1.085,1.004,.952,.921,.898,.873,.840,.795
2.46,1.127,1.126,1.123,1.114,1.109,1.097,1.058,.988,.948,.923,.903,.880,.849,.805
2.60,1.089,1.088,1.084,1.075,1.071,1.056,1.013,.962,.930,.914,.900,.879,.844,.793
2.75,1.046,1.044,1.041,1.031,1.026,1.008,.970,.934,.910,.894,.876,.844,.796,.731
2.90,.999,.997,.993,.983,.978,.958,.928,.902,.882,.861,.833,.792,.712,-
3.05,.952,.949,.944,.932,.917,.911,.886,.868,.849,.823,.774,.672,-,-
3.12,.930,.927,.920,.908,.895,.887,.864,.846,.827,.794,.687,.651,-,-
3.18,.913,.909,.902,.893,.889,.872,.843,.826,.806,.700,.672,-,-,-
3.24,.896,.892,.887,.882,.889,.863,.819,.804,.708,.685,.659,-,-,-
```

Rows x .30 and .40 for y < .50 bridge the cowl gap: the real surface there is the recessed black cowl, and the glass starts ~15-20 mm lower than the table at x .40 (section 2).
Rows x -.60 to -.30 for y .10-.40 bridge the nostril opening, and between x -.28 and about -.20 the real paint dips up to 48 mm below the table to reach edge H6 (section 6.4).

### Table C: lower door and rocker, half width y at height z (±12 mm; z < .24 is the painted sill)

```csv
x\z,.17,.20,.25,.30,.35,.40,.45,.50,.55,.60,.65
0.55,.836,.839,.843,.847,.850,.854,.857,.862,.873,.886,.886
0.70,.840,.838,.837,.842,.849,.857,.865,.874,.883,.890,.887
0.85,.846,.839,.832,.835,.842,.851,.861,.870,.879,.884,.881
1.00,.851,.841,.828,.828,.834,.843,.853,.863,.871,.876,.873
1.15,.858,.844,.823,.822,.825,.835,.845,.855,.864,.870,.868
1.30,.869,.852,.823,.817,.818,.827,.838,.849,.859,.865,.866
1.45,.880,.862,.825,.816,.815,.823,.833,.844,.854,.862,.866
1.60,.891,.878,.836,.826,.821,.825,.831,.840,.848,.856,.862
1.75,.899,.892,.878,.864,.852,.843,.839,.838,.840,.845,.854
1.90,.905,.905,.902,.896,.889,.881,.874,.868,.865,.866,.864
2.00,.904,.912,.916,.916,.916,.914,.910,.905,.902,.901,.897
```

The door is hollow: at x 1.30-1.45 the skin goes .864 (z .60, under the crease) -> .816 (z .33) -> .875 (z .17, sill lip). The rear quarter swells from .84 at the door seam to .916 at
the rear arch over .25 m of length.

### Table D: painted nose, half width y (rows z, columns x)

```csv
z\x,-1.02,-1.00,-.95,-.90,-.85,-.80,-.75,-.70,-.65,-.60,-.55,-.50
.36,.193,.316,.453,.548,.641,.712,.758,.802,.845,.865,.884,.904
.42,.210,.323,.456,.552,.644,.714,.759,.804,.846,.866,.885,.905
.46,-,.190,.414,.513,.604,.683,.739,.785,.826,.855,.875,.895
.50,-,-,.277,.443,.544,.626,.699,.752,.796,.832,.857,.878
.53,-,-,-,.289,.456,.557,.632,.701,.756,.799,.830,.855
```

Below z .36 only the corner pillar (curve F7) is painted: at z .16 it spans (-.730,.773) to (-.554,.880), at z .32 (-.774,.737) to (-.511,.908); interpolate linearly between its two edges.

## 5. Named 3D curves

One JSON object, one curve per line: key = curve ID, `n` = name, `c` = 1 for a closed loop, `p` = list of [x, |y|, z]. Mirror for the other side. Accuracy ±5-10 mm (±15 mm where the
name says est.). D4 and D5 are side-view outlines at one nominal y. The IDs are drawn on `curve-ids-*.jpg`, but those sheets show older versions of H6 (rear edge), F5 (no notch), R1, R3, R4, R5, R6, R7
and G6 and do not contain F9-F14 and R8-R14: the JSON is the truth.

```json
{
"H1":{"n":"hood front edge","c":0,"p":[[-0.914,0,0.538],[-0.912,0.064,0.538],[-0.909,0.128,0.538],[-0.902,0.193,0.538],[-0.893,0.257,0.538],[-0.879,0.321,0.539],[-0.861,0.385,0.542]]},
"H2":{"n":"hood side shut line","c":0,"p":[[-0.86,0.388,0.548],[-0.766,0.416,0.591],[-0.673,0.444,0.634],[-0.579,0.472,0.675],[-0.486,0.498,0.713],[-0.392,0.523,0.744],[-0.299,0.545,0.772],[-0.205,0.567,0.796],[-0.111,0.588,0.816],[-0.018,0.609,0.831],[0.076,0.629,0.843],[0.169,0.648,0.851],[0.263,0.666,0.857],[0.356,0.683,0.862],[0.45,0.7,0.866]]},
"H3":{"n":"hood rear edge / cowl","c":0,"p":[[0.21,0,0.889],[0.222,0.15,0.889],[0.255,0.3,0.887],[0.312,0.45,0.879],[0.387,0.6,0.868]]},
"H4":{"n":"centre carbon stripe edge","c":0,"p":[[-0.72,0.094,0.652],[-0.68,0.086,0.668],[-0.58,0.092,0.702],[-0.48,0.099,0.735],[-0.38,0.105,0.766],[-0.28,0.111,0.793],[-0.18,0.118,0.818],[-0.08,0.124,0.84],[0.02,0.129,0.859],[0.12,0.134,0.876],[0.22,0.139,0.889]]},
"H5":{"n":"side carbon band inner edge","c":0,"p":[[-0.72,0.34,0.618],[-0.58,0.375,0.668],[-0.44,0.41,0.717],[-0.3,0.444,0.763],[-0.16,0.476,0.801],[-0.02,0.504,0.827],[0.12,0.53,0.846],[0.26,0.555,0.861],[0.4,0.58,0.877]]},
"H6":{"n":"nostril: edge of the hole in the hood skin (last edge to the first point runs along the centre stripe)","c":1,"p":[[-0.656,0.087,0.666],[-0.62,0.359,0.664],[-0.36,0.398,0.742],[-0.305,0.4,0.745],[-0.287,0.385,0.744],[-0.278,0.215,0.742],[-0.27,0.165,0.742],[-0.162,0.118,0.816]]},
"F1":{"n":"hood/fender-to-bumper seam","c":0,"p":[[-0.86,0.45,0.548],[-0.795,0.545,0.543],[-0.73,0.639,0.54],[-0.665,0.728,0.54],[-0.6,0.79,0.543],[-0.535,0.829,0.546],[-0.47,0.861,0.55],[-0.405,0.889,0.555],[-0.34,0.914,0.56]]},
"F2":{"n":"headlight outline (outer edge of black ring)","c":1,"p":[[-0.608,0.736,0.569],[-0.637,0.663,0.566],[-0.619,0.598,0.599],[-0.567,0.572,0.651],[-0.514,0.577,0.696],[-0.474,0.588,0.728],[-0.438,0.6,0.753],[-0.404,0.619,0.771],[-0.371,0.642,0.786],[-0.338,0.675,0.799],[-0.318,0.721,0.801],[-0.322,0.768,0.784],[-0.344,0.801,0.756],[-0.371,0.817,0.727],[-0.398,0.823,0.702],[-0.423,0.824,0.681],[-0.449,0.822,0.663],[-0.479,0.817,0.646],[-0.513,0.806,0.625],[-0.558,0.784,0.597]]},
"F3":{"n":"fender crest line","c":0,"p":[[-0.43,0.711,0.774],[-0.372,0.694,0.793],[-0.305,0.703,0.807],[-0.238,0.712,0.818],[-0.173,0.709,0.827],[-0.111,0.695,0.834],[-0.046,0.693,0.842],[0.115,0.754,0.844]]},
"F4":{"n":"front arch opening edge","c":0,"p":[[-0.393,0.828,0.097],[-0.398,0.842,0.167],[-0.396,0.855,0.237],[-0.382,0.869,0.307],[-0.368,0.882,0.376],[-0.355,0.896,0.445],[-0.339,0.909,0.513],[-0.299,0.922,0.569],[-0.238,0.936,0.605],[-0.18,0.942,0.643],[-0.12,0.943,0.673],[-0.055,0.942,0.69],[0.01,0.939,0.693],[0.076,0.935,0.686],[0.14,0.933,0.669],[0.2,0.934,0.64],[0.256,0.934,0.603]]},
"F5":{"n":"louvre insert outline, with the painted notch behind the second plate","c":1,"p":[[-0.13,0.92,0.72],[-0.03,0.787,0.8],[0.048,0.785,0.829],[0.142,0.78,0.831],[0.235,0.773,0.82],[0.11,0.877,0.772],[0.3,0.917,0.645],[0.247,0.921,0.677],[0.184,0.922,0.706],[0.121,0.921,0.726],[0.059,0.922,0.736],[-0.004,0.922,0.737],[-0.067,0.922,0.731]]},
"F6":{"n":"crease fender -> door","c":0,"p":[[0.257,0.938,0.603],[0.323,0.928,0.607],[0.389,0.918,0.611],[0.455,0.905,0.614],[0.522,0.893,0.617],[0.654,0.89,0.622],[0.851,0.885,0.633],[0.98,0.88,0.643]]},
"F7":{"n":"painted corner pillar","c":0,"p":[[-0.452,0.922,0.48],[-0.475,0.915,0.427],[-0.495,0.911,0.373],[-0.511,0.908,0.32],[-0.524,0.904,0.267],[-0.538,0.894,0.213],[-0.554,0.88,0.16],[-0.73,0.773,0.16],[-0.744,0.762,0.212],[-0.758,0.75,0.264],[-0.774,0.737,0.316],[-0.791,0.723,0.368],[-0.81,0.709,0.42]]},
"F8":{"n":"DRL slot","c":0,"p":[[-0.727,0.667,0.389],[-0.766,0.653,0.411],[-0.81,0.636,0.413],[-0.845,0.613,0.413],[-0.889,0.552,0.408],[-0.928,0.489,0.401],[-0.936,0.466,0.372]]},
"F9":{"n":"black blade ahead of the front wheel, outline","c":1,"p":[[-0.345,0.912,0.492],[-0.397,0.921,0.49],[-0.436,0.922,0.487],[-0.455,0.921,0.475],[-0.47,0.917,0.447],[-0.48,0.914,0.427],[-0.499,0.911,0.365],[-0.518,0.906,0.296],[-0.53,0.902,0.228],[-0.541,0.891,0.178],[-0.555,0.88,0.164],[-0.62,0.885,0.125],[-0.573,0.895,0.108],[-0.39,0.84,0.1],[-0.398,0.842,0.167],[-0.396,0.855,0.237],[-0.382,0.869,0.307],[-0.368,0.882,0.376],[-0.355,0.896,0.445]]},
"F10":{"n":"slot in blade F9 showing a 7 mm sliver of body colour (y est.)","c":0,"p":[[-0.389,0.905,0.453],[-0.409,0.9,0.399],[-0.419,0.895,0.334],[-0.424,0.89,0.256],[-0.424,0.885,0.2],[-0.42,0.88,0.185]]},
"F11":{"n":"splitter nose crest","c":0,"p":[[-1.038,0,0.12],[-1.036,0.12,0.12],[-1.028,0.24,0.122],[-1.007,0.36,0.124],[-0.964,0.48,0.127],[-0.893,0.6,0.133],[-0.797,0.72,0.138],[-0.738,0.78,0.139],[-0.672,0.84,0.14],[-0.61,0.89,0.139]]},
"F12":{"n":"split line splitter to bumper mask","c":0,"p":[[-1.034,0,0.138],[-1.014,0.24,0.138],[-0.987,0.36,0.138],[-0.939,0.48,0.14],[-0.864,0.6,0.147],[-0.77,0.72,0.153],[-0.722,0.78,0.156],[-0.673,0.84,0.159]]},
"F13":{"n":"rear edge of the black cavity behind the front wheel","c":0,"p":[[0.255,0.93,0.599],[0.305,0.92,0.592],[0.352,0.91,0.582],[0.388,0.9,0.562],[0.41,0.9,0.54],[0.416,0.9,0.522]]},
"F14":{"n":"side marker outline","c":1,"p":[[-0.659,0.845,0.392],[-0.622,0.862,0.431],[-0.503,0.894,0.436],[-0.496,0.891,0.428],[-0.52,0.885,0.397]]},
"G1":{"n":"windscreen side edge","c":0,"p":[[0.61,0.716,0.86],[0.684,0.694,0.912],[0.759,0.672,0.963],[0.836,0.65,1.015],[0.913,0.628,1.067],[0.991,0.604,1.118],[1.068,0.576,1.17]]},
"G2":{"n":"windscreen header","c":0,"p":[[1.033,0,1.234],[1.039,0.167,1.23],[1.054,0.333,1.219],[1.064,0.417,1.21],[1.075,0.5,1.199]]},
"G3":{"n":"side glass top edge","c":0,"p":[[0.7,0.745,0.871],[0.821,0.71,0.954],[0.943,0.675,1.036],[1.064,0.642,1.11],[1.186,0.613,1.168],[1.307,0.594,1.194],[1.429,0.58,1.203],[1.55,0.571,1.201],[1.671,0.567,1.19],[1.793,0.567,1.172],[1.914,0.568,1.148],[2.036,0.571,1.12],[2.157,0.575,1.086],[2.279,0.584,1.046],[2.4,0.598,0.999],[2.429,0.621,0.977]]},
"G4":{"n":"beltline (side glass bottom)","c":0,"p":[[0.687,0.74,0.859],[0.7,0.754,0.859],[0.855,0.749,0.862],[1.009,0.743,0.867],[1.164,0.738,0.871],[1.318,0.731,0.877],[1.473,0.725,0.882],[1.627,0.72,0.888],[1.782,0.715,0.895],[1.936,0.708,0.904],[2.091,0.695,0.915],[2.245,0.674,0.93],[2.4,0.65,0.951],[2.429,0.621,0.977]]},
"G5":{"n":"B-pillar line","c":0,"p":[[1.726,0.703,0.899],[1.805,0.583,1.157]]},
"G6":{"n":"rear glass / black panel side edge, ends at the lid corner","c":0,"p":[[2.135,0.494,1.176],[2.31,0.515,1.131],[2.409,0.51,1.106],[2.507,0.505,1.081],[2.606,0.501,1.054],[2.704,0.497,1.025],[2.803,0.493,0.995],[2.901,0.489,0.964],[3,0.484,0.932],[3.056,0.476,0.913]]},
"G7":{"n":"roof panel / rail boundary","c":0,"p":[[1.04,0.523,1.215],[1.41,0.507,1.255],[1.82,0.477,1.232],[2.05,0.45,1.205]]},
"D1":{"n":"door front seam","c":0,"p":[[0.609,0.767,0.851],[0.596,0.781,0.84],[0.573,0.809,0.8],[0.553,0.834,0.76],[0.538,0.855,0.72],[0.529,0.873,0.68],[0.523,0.887,0.64],[0.521,0.888,0.617],[0.524,0.862,0.52],[0.53,0.855,0.425],[0.541,0.85,0.331],[0.54,0.841,0.233]]},
"D2":{"n":"door bottom + rear lower seam","c":0,"p":[[0.54,0.841,0.233],[0.741,0.834,0.24],[0.942,0.828,0.244],[1.143,0.823,0.25],[1.345,0.819,0.258],[1.445,0.819,0.272],[1.541,0.82,0.3],[1.625,0.824,0.356],[1.687,0.831,0.435],[1.738,0.838,0.523],[1.777,0.844,0.615]]},
"D3":{"n":"door rear upper seam","c":0,"p":[[1.777,0.844,0.615],[1.79,0.855,0.64],[1.8,0.847,0.682],[1.807,0.838,0.723],[1.808,0.828,0.765],[1.799,0.815,0.807],[1.781,0.802,0.848],[1.759,0.789,0.89]]},
"D4":{"n":"door handle outline","c":1,"p":[[1.479,0.85,0.685],[1.515,0.85,0.71],[1.635,0.85,0.732],[1.701,0.85,0.731],[1.724,0.85,0.719],[1.701,0.85,0.692],[1.665,0.85,0.675],[1.533,0.85,0.674]]},
"D5":{"n":"mirror head outline","c":1,"p":[[0.765,0.95,0.874],[0.786,0.95,0.907],[0.827,0.95,0.949],[0.887,0.95,0.976],[0.953,0.95,0.986],[0.982,0.95,0.975],[1.009,0.95,0.944],[1.015,0.95,0.908],[1.011,0.95,0.866],[0.995,0.95,0.85],[0.893,0.95,0.849]]},
"S1":{"n":"side blade behind front wheel","c":1,"p":[[0.327,0.929,0.518],[0.398,0.922,0.521],[0.467,0.92,0.512],[0.495,0.916,0.444],[0.516,0.913,0.374],[0.534,0.909,0.303],[0.55,0.906,0.231],[0.564,0.903,0.158],[0.62,0.899,0.124],[0.381,0.904,0.111],[0.391,0.913,0.217],[0.389,0.917,0.321],[0.371,0.921,0.424]]},
"S2":{"n":"painted sill lower edge","c":0,"p":[[0.55,0.835,0.157],[0.718,0.841,0.163],[0.886,0.848,0.168],[1.053,0.854,0.173],[1.221,0.862,0.178],[1.389,0.87,0.184],[1.557,0.88,0.189],[1.724,0.892,0.192],[1.892,0.905,0.192],[2.06,0.921,0.189]]},
"S3":{"n":"black skirt lower edge","c":0,"p":[[0.38,0.88,0.106],[0.6,0.88,0.113],[0.64,0.88,0.124],[0.72,0.88,0.127],[1.3,0.88,0.133],[1.79,0.88,0.135],[2.06,0.88,0.132]]},
"Q1":{"n":"quarter intake outline","c":1,"p":[[1.943,0.879,0.6],[1.961,0.875,0.64],[1.979,0.869,0.68],[2,0.862,0.72],[2.026,0.854,0.76],[2.055,0.845,0.8],[2.12,0.86,0.818],[2.172,0.888,0.8],[2.145,0.893,0.76],[2.116,0.897,0.72],[2.085,0.902,0.68],[2.053,0.906,0.64],[2.021,0.91,0.6],[1.99,0.895,0.568],[1.952,0.88,0.565]]},
"Q2":{"n":"rear arch opening edge","c":0,"p":[[2.06,0.914,0.185],[2.054,0.923,0.256],[2.055,0.93,0.327],[2.063,0.934,0.396],[2.08,0.936,0.463],[2.106,0.938,0.527],[2.139,0.941,0.587],[2.186,0.945,0.637],[2.242,0.947,0.677],[2.301,0.947,0.71],[2.367,0.947,0.73],[2.435,0.946,0.739],[2.503,0.945,0.736],[2.571,0.944,0.724],[2.635,0.943,0.7],[2.695,0.941,0.665],[2.747,0.938,0.618]]},
"Q3":{"n":"rear arch lip outer crease","c":0,"p":[[2.263,0.932,0.739],[2.317,0.931,0.761],[2.374,0.931,0.774],[2.431,0.932,0.781],[2.49,0.932,0.782],[2.547,0.932,0.775],[2.603,0.93,0.756],[2.658,0.925,0.733],[2.711,0.92,0.706],[2.759,0.914,0.671],[2.801,0.909,0.628]]},
"R1":{"n":"rear bumper crease","c":0,"p":[[2.747,0.94,0.619],[2.834,0.924,0.626],[2.926,0.885,0.632],[3.02,0.845,0.64],[3.115,0.804,0.65],[3.211,0.76,0.659],[3.309,0.716,0.667],[3.373,0.672,0.671],[3.421,0.622,0.674],[3.448,0.55,0.676],[3.476,0.42,0.677],[3.498,0.3,0.677],[3.513,0.15,0.676],[3.519,0,0.675]]},
"R2":{"n":"fender-to-bumper seam (arch to lamp)","c":0,"p":[[2.56,0.946,0.734],[2.612,0.929,0.749],[2.663,0.91,0.757],[2.715,0.89,0.762],[2.767,0.869,0.765],[2.818,0.846,0.769],[2.87,0.823,0.772]]},
"R3":{"n":"engine-lid shoulder seam, lamp to lid corner","c":0,"p":[[3.107,0.709,0.79],[3.093,0.69,0.811],[3.079,0.667,0.832],[3.065,0.629,0.852],[3.054,0.583,0.873],[3.046,0.534,0.894],[3.056,0.476,0.913]]},
"R4":{"n":"tail lamp lower outline in the paint: front tip, lower edge, inner end","c":0,"p":[[2.868,0.823,0.772],[2.913,0.81,0.744],[2.952,0.8,0.72],[2.994,0.787,0.707],[3.046,0.765,0.705],[3.103,0.735,0.705],[3.161,0.701,0.707],[3.219,0.663,0.709],[3.273,0.621,0.712],[3.318,0.578,0.714],[3.35,0.536,0.716],[3.372,0.495,0.717],[3.379,0.464,0.723],[3.374,0.449,0.74]]},
"R5":{"n":"ducktail lip, then tray rim down to the lid corner","c":0,"p":[[3.411,0,0.914],[3.406,0.086,0.913],[3.396,0.172,0.911],[3.381,0.258,0.908],[3.363,0.344,0.904],[3.35,0.395,0.901],[3.337,0.43,0.898],[3.32,0.452,0.893],[3.3,0.471,0.889],[3.27,0.483,0.883],[3.24,0.489,0.878],[3.21,0.491,0.875],[3.18,0.491,0.876],[3.15,0.491,0.882],[3.12,0.489,0.893],[3.09,0.488,0.903],[3.056,0.476,0.913]]},
"R6":{"n":"painted rear bumper lower/side boundary","c":0,"p":[[3.508,0,0.583],[3.503,0.15,0.583],[3.485,0.3,0.58],[3.464,0.42,0.578],[3.434,0.55,0.575],[3.403,0.64,0.572],[3.365,0.685,0.567],[3.324,0.712,0.562],[3.255,0.751,0.546],[3.212,0.78,0.5],[3.188,0.784,0.442],[3.167,0.788,0.383],[3.145,0.796,0.325],[3.096,0.832,0.292],[3.025,0.875,0.288]]},
"R7":{"n":"black blade behind the rear wheel, outline","c":1,"p":[[2.803,0.93,0.556],[2.856,0.92,0.567],[2.915,0.911,0.565],[2.931,0.908,0.549],[2.95,0.903,0.51],[2.975,0.896,0.447],[2.992,0.889,0.395],[3.009,0.88,0.34],[3.024,0.87,0.287],[2.985,0.87,0.212],[2.94,0.88,0.203],[2.868,0.895,0.197],[2.87,0.9,0.245],[2.87,0.905,0.3],[2.863,0.913,0.372],[2.855,0.92,0.435],[2.83,0.927,0.513]]},
"R8":{"n":"valance bottom edge (est.)","c":0,"p":[[2.877,0.88,0.158],[3,0.845,0.17],[3.13,0.79,0.18],[3.25,0.7,0.183],[3.362,0.56,0.184]]},
"R9":{"n":"valance rear lip edge","c":0,"p":[[3.51,0,0.382],[3.507,0.15,0.382],[3.499,0.3,0.38],[3.477,0.42,0.376],[3.457,0.52,0.373],[3.453,0.6,0.374]]},
"R10":{"n":"shelf edge at the foot of blade R7, fades out at x 3.25","c":0,"p":[[2.877,0.88,0.195],[2.94,0.87,0.202],[2.97,0.865,0.214],[3.075,0.85,0.23],[3.17,0.83,0.245]]},
"R11":{"n":"light bar, rearmost line of the red lens","c":0,"p":[[3.381,0,0.784],[3.377,0.15,0.784],[3.368,0.29,0.784],[3.353,0.417,0.784],[3.325,0.518,0.783],[3.275,0.594,0.78],[3.218,0.652,0.776],[3.155,0.697,0.771]]},
"R12":{"n":"rear edge of the black lid panel","c":0,"p":[[3.207,0,0.905],[3.201,0.1,0.904],[3.184,0.2,0.902],[3.156,0.3,0.898],[3.142,0.34,0.896],[3.121,0.39,0.894],[3.101,0.433,0.896],[3.085,0.463,0.902],[3.067,0.476,0.911],[3.056,0.476,0.913]]},
"R13":{"n":"lower paint edge above the light bar, centre to lamp tip","c":0,"p":[[3.364,0,0.804],[3.36,0.15,0.804],[3.351,0.29,0.804],[3.336,0.417,0.804],[3.307,0.518,0.803],[3.256,0.594,0.8],[3.198,0.652,0.796],[3.135,0.697,0.791],[3.07,0.736,0.787],[3.004,0.771,0.782],[2.937,0.803,0.777],[2.868,0.823,0.772]]},
"R14":{"n":"upper paint edge of the bumper, under the letters","c":0,"p":[[3.397,0,0.742],[3.391,0.15,0.742],[3.374,0.3,0.744],[3.352,0.42,0.746],[3.344,0.453,0.747]]},
"W1":{"n":"wing endplate outline","c":1,"p":[[2.983,0.858,1.128],[3.004,0.848,1.188],[3.036,0.84,1.246],[3.084,0.836,1.29],[3.149,0.831,1.305],[3.216,0.826,1.311],[3.283,0.822,1.317],[3.35,0.818,1.321],[3.415,0.819,1.325],[3.455,0.826,1.298],[3.421,0.837,1.247],[3.364,0.845,1.211],[3.306,0.853,1.178],[3.244,0.86,1.153],[3.179,0.863,1.141],[3.048,0.861,1.131]]},
"W2":{"n":"swan-neck front leg centre path","c":0,"p":[[2.892,0.306,0.988],[2.931,0.306,1.051],[2.967,0.306,1.115],[3,0.306,1.181],[3.031,0.306,1.248],[3.084,0.306,1.297],[3.176,0.306,1.313],[3.286,0.306,1.314],[3.403,0.306,1.308]]},
"X1":{"n":"roof fin (outer face outline)","c":1,"p":[[1.645,0.485,1.257],[1.72,0.482,1.276],[1.9,0.47,1.257],[2.07,0.456,1.235],[2.095,0.455,1.197]]}
}
```

Wheel arches as primitives: a front circle with centre (x .003, z .301) r .392 leaves 14 mm error, the ellipse centre (.004,.287) a_x .395 b_z .407 is better (12 mm); use curve F4 for the
final edge because the rear end is cut off by the fender crease at (.256,.603). Rear circle centre (2.458,.340) r .401 fits within 3 mm. Both arches have a flat lip that faces outward and
slightly up: 33 mm wide at the top of the front arch (edge z .692, outer break z .725), 42 mm at the top of the rear arch (Q2 to Q3).

## 6. Parts, front to rear (all positions measured unless marked est.)

### 6.1 Front fascia
- Painted band: a smooth, full-width "moustache" from the hood edge (z .538) down to z .356 at the centre, .368 at |y| .60. No grille in it. Round tow-eye cover Ø 46 mm on the car's
  **right** at y .334, z .43. A front plate, if fitted, sits centred on this band (UK plate 520 x 111 mm measured at z .339-.453; an Ontario plate 305 x 152 mm fits z .37-.52).
- Black mask below: gap line z .344, one big trapezoid intake: opening |y| < .50, z .146-.322, corner radii ~40 mm, inner walls 60-90 mm deep. Hex mesh (cell ~8 mm, wire ~1.5 mm, black) at
  x -.95 (centre) to -.93 (|y| .50), |y| < .444, with two thin vertical bright wires at |y| .155. The floor of the intake is a flat, forward-reaching lip.
- The outer mask field between intake and corner pillar (|y| .50-.77) is a closed, concave black surface that sweeps back into the splitter; there is no side intake opening there.
- DRL/indicator slot F8: a slim black wedge |y| .47-.70, z .362-.417, wrapping the corner (x -.93 to -.73); lens inside |y| .52-.69, 12 mm tall. A second, thin painted strip runs under the slot
  from |y| .47 to .63.
- Corner pillar F7: the painted band turns down at the corner into a tapering panel, .39 m wide along the surface at z .42 and .21 m at z .16, with a soft outward kick in its lowest 50 mm. Side marker F14 is
  a flush lens of that outline. The measured white car has a body-colour cover there although it was photographed in the USA; the red show car in picture 4 of `paint-colours-sheet.jpg` has the **amber lens**.
  Use amber for Toronto.

### 6.2 Splitter and front blades
- Three-piece satin-black splitter: joints at |y| .777. The leading edge follows F11: level with the painted nose at the centre and at the corners, 5-20 mm ahead of it in between
  (|y| .28-.60). Visible edge 25-28 mm tall with a ~10 mm nose radius: crest z .120 -> .140, underside z .115 -> .125.
- Blade F9 ahead of the wheel: flat satin-black plate standing ~10-15 mm proud (est.) of the pillar, .11 m wide at the top (z .48), .13-.16 m from z .30 down, a slot (F10) near its rear edge, and a foot
  that reaches forward to x -.62 and drops to z .108 behind the splitter (x -.573 to -.39).
- Behind it two active flaps sit in the underbody ahead of the wheels (not visible in normal views, ignore).

### 6.3 Headlight
- Outline F2 is close to a planar oval: centre (-.444,.727,.700), plane normal (-.598,.256,.760) = faces 23° outward and 49° up. Long axis .404 along (.799,.261,.541), short axis .244 along
  (-.06,.931,-.361). The clear lens dome rises 43 mm above that plane at the centre.
- From outside in: 20-25 mm gloss-black ring; 3 mm bright (satin chrome) bezel line, lowest point (-.613,.692,.580); dark-grey dished interior. The rear/top 30 % of the ring is a wide black
  segmented rim (about 8 ribs).
- Projector: one square-ish module, centre (-.457,.700,.692), octagonal bright frame 58 mm wide at the top (z .723), 44 mm at the bottom (z .661), clear lens Ø ~45 mm. Two thin bright horizontal
  lines 10-12 mm apart above it.
- **Four DRL points**: lens Ø ~22 mm at the corners of the projector, ±45 mm lateral, ±42 mm vertical from its centre. Lit = four round white dots, projector stays dark. Low beam = projector
  square lit as well.
- Lower front of the lens floor: fan of ~20 short dark ribs around (-.611,.688,.602). Small white text "PORSCHE / LED MATRIX SYSTEM" inboard at (-.476,.587,.662), 45 mm wide.
- The paint around the ring is dished: a ~40 mm wide soft moat on the inboard and front side. See `headlight-internals-enhanced.jpg`, `detail-headlight-drl-lit.jpg`.

### 6.4 Hood and nostrils
- Hood outline H1, H2, H3. Crowned at the centre; falls to a shallow valley at the inner edge of the side band (H5), then rises 5-10 mm to the shut line H2. **No front trunk line, no small GT3
  vents**: two large nostrils instead.
- Nostril opening H6 (one per side, .31 wide, .49 long): black honeycomb mesh lies low inside (x -.60 to -.27, |y| .22-.40). In each opening sits ONE satin dark-grey moulding made of
  (a) a flank panel beside the centre stripe, inner edge (-.656,.087,.666) to (-.162,.118,.816), outer edge (-.613,.208,.711) to (-.244,.174,.807); it **rises** outboard by 5-15°, so each panel can be seen from
  the opposite side of the car; (b) three overlapping scale-like vanes in echelon just below that outer edge, each ~.11 long, rear ends cut square, rear outer corners (-.29,.214,.787) (-.40,.214,.757) (-.52,.215,.738),
  ±10 mm; (c) a low dam at the front: lower edge (-.656,.087,.666) (-.620,.359,.664), top edge (-.613,.208,.711) (-.576,.369,.684). Its inner end stands ~30 mm above the smooth hood surface, its outer end ~10 mm.
- The centre stripe between the nostrils is .17 wide at the front, .24 at the rear; it is the continuous hood surface, no step ahead of it. Stripe and flank panels stand above the painted scoops on both sides, so
  together they read as a raised spine.
- **The paint behind each nostril dips like a scoop** between the centre stripe and the side band: over its last 70-100 mm (est.) it rolls down to an almost level lip at z .742-.746, 28 mm (|y| .385) to 48 mm (|y| .20) below the
  smooth surface of Table B. The lip runs from the outboard corner (r ~40 mm, |y| .40) inboard to |y| .165, where it disappears behind the vanes. Under this lip the mesh is seen from the front.

### 6.5 Front fender, louvre, wheel cavity, side blade
- Fender crest F3 runs from the rear top of the headlight at |y| .70 and stands above the hood shut line by 42 mm at x -.39, 26 at -.20, 18 at -.11, 0 at .08. Seen from the driver's seat and from the
  front these two ridges are the 911 signature.
- Louvre F5: a satin-black insert in the top of the fender above the wheel, .43 long and .15 wide in plan. Its front edge is cut straight across; at the **rear** a thin tail runs down along the arch to
  (.30,.917,.645). Two ramped plates, each with a rearward-facing slot behind it (~20 mm tall est.). The plates' rear edges are swept: inboard ends at x ~.06 and .235, outboard ends at x ~-.02 and .11 (±20 mm).
  Behind the second plate the surface drops back to the paint, so the outline has a painted notch with its corner at (.11,.877,.772). The upper edge of the tail is serrated with 6 small teeth.
- Crease F6 starts at the rear end of the front arch (.257,.938,.603) and runs back across fender and door, rising 40 mm and fading out at x 1.0-1.05. Below it the fender is **cut away**: a black cavity
  (rear edge F13) opens from the arch to x .42 between the crease and the top of the side blade. This Le Mans GT1-style gap behind the wheel is a key GT3 RS cue.
- Side blade S1: tall satin-black plate behind the wheel, .14 wide at the top (z .52), .24 at the bottom (z .11), upper rear corner rounded r 25 mm, edge thickness ~12 mm (est.). It stands clear of the
  recessed body behind it: body at y .862 (z .52), blade at .92, so a 50-60 mm gap. A small black strut (~25 x 13 mm) bridges the gap at x .43-.48, z .47 and
  peeks out 10 mm behind the blade in side view. Similar struts hold blade F9 at about (-.48,.90,.40) and blade R7 at about (2.96,.88,.52) (est.).

### 6.6 Door, sill, handle, mirror, fuel flap, quarter intake
- Door seams D1, D2, D3; frameless glass. The seam drops from the mirror foot, bows forward to x .521 at z .62, the bottom edge rises gently from z .233 to .258, big radius (~.20) into the leaning rear
  edge, which is most rearward at (1.808,.828,.765).
- Painted sill lip below the door to S2, then a flat black skirt shelf that sticks out ~10-20 mm (S3, lower edge z .127-.135). It runs straight from the side blade to the rear arch, with a small step at
  x .60-.64; on its top face a long flat raised panel, a few mm high (est.), starts ~.1 behind the blade.
- Handle D4: horizontal body-coloured pebble 245 x 58 mm, centre (1.60,.850,.704), 25 mm proud, with a scooped recess below (flush-looking, no pull bar gap).
- Mirror: head box x .756-1.022, y .795-1.013, z .790-.986 (side outline D5, front view .218 wide). Upper shell gloss carbon or paint, lower half and foot painted. The foot is a wedge on the door top: side
  section (.887,.842) (.872,.801) (.834,.794) (.804,.801) (.777,.827) in (x,z). The glass faces rear, .18 x .12 (est.).
- Fuel flap on the **right** front fender only: oval .204 x .160 along the skin, centre (.320,.845,.765), top (.316,.785,.819), bottom (.324,.897,.709). Shut line only, no hinge visible.
- **Quarter intake Q1** (one per side, in the front face of the haunch): leaf-shaped opening .25 tall, .11 wide at the top, .07 at the bottom, long axis leaning back ~30°. It holds a separate satin-black cup:
  13 mm flat rim along the top, 20 mm along the rear edge, none along the front edge; inside, the front facet slopes in and meets the rear facet in a soft diagonal fold, closed bottom, ~50 mm deep (est.).
  Its rear edge stands 33 mm further out than its front edge (y .902 against .869 at z .68), so from behind it is only a slit. In the paint above it a soft "eyebrow" crease runs (1.907,.821) (2.085,.841)
  (2.18,.826) in (x,z), 17 mm above the rim, and a shallow ramp leads into its lower end from the door side at (1.88,.55). It is not an engine intake (press kit): the engine breathes through the lid.

### 6.7 Greenhouse, roof, fins
- Windscreen G1/G2/H3: black ceramic border 40-45 mm along the pillars, flaring to ~100 mm in the lower corners with a concave curve, deeper at the top centre around the camera and mirror. Two wipers: hinge
  caps at y +.41 and -.18 (car left negative), blades parked toward the car's left, almost hidden behind the hood edge.
- Side glass between G3 and G4: one continuous teardrop with a black line at G5 (B-pillar, 45 mm wide, leaning back 17° from vertical in side view). The quarter glass has a wide black border and ends in a
  tight round tip at (2.429,.621,.977). Black trim line 12-15 mm all round. No chrome.
- Roof panel G7 is one carbon (or painted) panel from windscreen header to rear glass, bounded by body-colour rails that run from the A-pillar to the rear quarter in one sweep. A shallow central channel in its
  front 60 %: walls |y| .145 (floor) to .178 (top), 6-8 mm deep at x 1.35-1.45, 0-3 mm at the header, gone at x 1.9. Outside the channel two very soft bumps.
- No roof antenna fin. Roof fins X1: two satin-black blades at the rear outer corners of the roof, x 1.645-2.095, |y| .485 -> .455 (toe in toward the rear), growing from 0 to 38 mm tall, 12 mm thick (est.).
- Rear glass: from the roof end (z 1.216) to (2.877, z 1.006), side edges G6, upper corners rounded r ~60 mm, black border 30-40 mm; it runs into the black lid panel without a step.

### 6.8 Engine lid and ducktail
- **Black satin panel** from the end of the rear glass (2.877, z 1.006) to R12. Half width .491 at x 2.85, .484 at x 3.0 (curve G6), rounded rear corner at (3.056,.476,.913). Wing-neck feet at |y| .29-.32.
- **Third brake light** = two raised glossy capsules in the middle of the panel, each 29 mm wide, centred at |y| .028 (84 mm across the pair), x 2.914 to 3.19; the red part is x 2.93-3.12, the lower third is
  clear/black; the flat strip between them looks red from behind, dark with a fine hex pattern in the close-up, and stays dark when the brakes are on. An arched black frame surrounds them, half width .053 at the front (x 2.888), .062 at the rear.
- **Fins**: thin upright blades at |y| .133 and .208, x 2.93 to the rear edge of the panel, ~12 mm thick, upper edges following the lid surface (they do not stand above it), front ends hooked; the ramps between
  them fall away below the surface. Honeycomb mesh |y| .065-.27 from (x 2.964, 13 mm below the surface) to (x 3.05, 21 mm below), lower outer corners r ~40 mm; behind it a smooth ramp to x 3.207.
- **Side panels** |y| .335-.46, flat, front shut line x ~2.92, rounded-rectangle outline. Latch handle at |y| .405, 22 mm wide, .15-.19 long from x ~2.91, black hinge notch 45 mm ahead of it; the handle is black,
  or red / blue / light blue to match the decals.
- **Ducktail** (paint, part of the lid): tray concave r ~80 mm between R12 and R5. The lip edge is crisp, r ~6 mm, z .914 at the centre, .898 at |y| .43. There the rim turns forward (r ~60 mm) and **sags to z .875 at
  x 3.20** before it climbs back to the lid corner (.913); crisp to x ~3.15, then fading into the shoulder.
- **Under the lip the tail is hollow**: a cove runs in to a neck 33-65 mm ahead of the lip, then a ~20 mm tall rounded bead that ends at paint edge R13 (sections in section 2). The cove closes at |y| ~.46 below the
  lip tip and fades forward along the side of the tray at x ~3.2. The painted shoulder beside the tray meets the fender along seam R3 (lamp to lid corner).

### 6.9 Tail lamps
- One black band across the car between R13 (upper paint edge) and R14 + R4 (lower paint edge). Its front corner (2.868,.823,.772) is rounded r ~5 mm, so the visible dark tip starts ~10 mm further back.
- Layers from top to bottom: (a) dark recess 11-16 mm; (b) **light bar**: one convex red lens 18 mm tall, z .775-.793, nose line R11: 17 mm behind the paint edge, but at the centre the ducktail lip overhangs it by 30 mm
  (level at |y| ~.35, further out the bar stands behind the lip line); continuous to |y| .70, ending at (3.155,.697,.771); (c) gap with the PORSCHE letters in the middle; in the lamps (|y| .45-.69) a clear horizontal strip lens z .745-.760 that holds the brake bars;
  (d) smoked/clear ledge lens z .705-.740 that projects like a shelf ~30 mm beyond the bumper's upper paint edge, lower outline R4, inner end cut square at (3.374,.449,.740).
- The ledge continues outboard as a J-shaped clear band ~25 mm wide that climbs to the upper paint edge at |y| ~.745, x ~3.04. Outside it an outer clear lens with ~8-9 slanted vertical silver ribs, x 2.91-3.02,
  |y| .76-.80 (reverse/indicator).
- PORSCHE: seven separate gloss-black 3D letters, .53 total width, z .741-.766, front face x 3.418 at the centre and 3.400 at |y| .265, ~25 mm deep, hanging over the bumper paint edge, a glossy black strip behind them.
  They stand **below** the light bar, not in it.
- Brake lights on: **two short bars side by side in each lamp** (not stacked), in the clear strip, |y| .52-.58 and .59-.655, each .075 x .013, z .747-.760, plus both lid capsules solid red, plus the light bar. In
  `rear-brake-lights-door-open.jpg` the middle ~.32 m of the bar is dark, in the two close-ups it is lit right across: build it continuous.

### 6.10 Rear bumper, valance, diffuser, exhaust
- Fender-to-bumper seam R2 from the top of the rear arch to the lamp tip. Crease R1 from the arch end round the tail (z .619 -> .677 -> .675 at the centre): knife-sharp at the arch, a faint line at the centre. Above it the
  bumper top is a shelf (8° to 54°, section 2). Below it the face bulges only 10-16 mm further back (maximum x 3.535 at z .64) and tucks in 27 mm to the paint edge. Outboard of |y| ~.6 the paint turns **under** below the crease.
- Paint/black boundary R6: straight across at z .583, then steps down to a tapering painted corner panel whose foot is at z .288-.292 (x 3.03-3.10).
- Blade R7 behind the rear wheel: satin-black plate, .13 wide at the top (z .56), .16 at the foot, foot at z .197 merging into a small shelf R10 that fades out at x 3.25. A 7 mm sliver of body colour shows ahead of it at x 2.865,
  z .20-.31. Above it a small black gap under the arch end.
- Black valance: plate recess |y| < .297, z .400-.585, corners (3.484,.297,.578) (3.499,.297,.401), back wall ~15 mm ahead of the plate (est.). A US plate (305 x 152 mm) has its top edge at (3.487,.562) and its bottom edge at
  (3.520,.431) in (x,z), leaning ~14°. Parking sensors Ø ~22 mm at (3.486,.315,.521) and |y| .60, z .516; tow cover Ø 45 mm on the car's right at y .387, z .49; reflectors |y| .56-.765, slanting: inner end z .445-.470, outer end
  z .418-.450, with horizontal sculpted scoops above and below them.
- Valance lip R9: front face ~25 mm tall, standing ~24 mm proud of the face above it at |y| .58. Bottom edge R8; the outer lower corners flare down as fences behind the wheels.
- Diffuser: flat dark panel |y| < .58, top edge (3.488,0,.326) (3.474,.15,.318) (3.456,.30,.315) (3.436,.45,.312) (3.417,.55,.309), down to z ~.20-.21; two horizontal slats fill the gap between lip and panel. Six triangular
  shark-fin strakes at |y| .145, .29, .44-.46, rear lower corners (3.427,.144,.186) (3.415,.297,.191) (3.385,.46,.188).
- Exhaust: two round pipes side by side **at the centre**, centres (3.508,±.059,.292), outer Ø 90 mm, wall ~3 mm, satin dark steel, in an arched black frame |y| < .13, z .228-.365; the frame's top edge is at x 3.52-3.53. The tips
  end 27 mm **inside** the bumper line. A round bolt/lens Ø ~20 mm sits at the top centre of the frame.
- From straight behind, the rear tyres are visible between body and blades, tread .32 wide.
- Underbody not measured: use a flat satin-black floor at z ~.12 (est.), black wheel-house liners.

### 6.11 Rear wing (static numbers; the flap angle animates)
- Top of endplates z 1.325 (the car's highest point), underside of the main plane z 1.178: .25-.27 above the lid.
- Endplates W1: .47 long, .197 tall, 15-20 mm thick, edges rounded r ~8 mm. Not vertical and not flat: |y| .863 along the lower edge, .818 at the top rear, so the pair is 1.726 wide below and 1.636 above. The outer face is dished
  with one diagonal soft ridge from the lower front tip up to the middle; the inner face has an oval recess ~20-25 mm (est.) near the top rear, black.
- Main plane between the plates: leading edge x 3.05 at the ends, 3.095 at the centre (bowed back 45 mm), z 1.222; trailing edge (3.31,1.215); flat top, deep belly, ~65 mm thick. Section (est. ±8 mm): leading edge (3.050,1.222);
  top (3.065,1.238) (3.100,1.247) (3.160,1.250) (3.220,1.243) (3.270,1.232) (3.310,1.216); belly (3.060,1.205) (3.090,1.188) (3.130,1.178) (3.180,1.180) (3.240,1.192) (3.310,1.213).
- Flap (DRS element) behind and above it: chord .155, ~15 mm thick, leading edge (3.295,1.250), pivots there. Trailing edge (3.450,1.268) flat/DRS = 7°; (3.440,1.310) raised = 22°. Slot to the main plane ~30 mm. Its ends are
  filleted into the endplates. Parked cars are seen in both positions.
- Swan necks at |y| .288-.324 (36 mm wide flat bars): front leg from the lid (x 2.884-2.984, z .99-.975) leaning **back and up in front of** the leading edge, over the top (centre path W2) and ending in an arched, faceted black fairing
  above the flap at (3.40, 1.308-1.321). In (x,z): outer edge (2.884,.992) (2.942,1.124) (2.963,1.249) (3.000,1.295) (3.077,1.317) (3.260,1.335) (3.373,1.321); inner edge (3.030,1.127) (3.066,1.252) (3.104,1.276) (3.264,1.285)
  (3.360,1.302). The second, thin rear leg forms an A: front edge (3.029,1.086) (3.040,.957), rear edge (3.098,1.240) (3.053,1.156) (3.069,1.075) (3.091,.938).
- Visible hardware: 3-4 dark bolts Ø ~10 mm on each fairing, a blue hydraulic cylinder ~90 mm long under each fairing, small white brackets on top of the main plane.
- The underside of the main plane is glossy and mirrors the lid: the red patch at its centre and the small marks at |y| .38 are reflections of the lid's brake light and latch handles. **There is no lamp in the wing.**

### 6.12 Wheels, tyres, brakes (see `wheel-front-rectified.jpg`, `wheel-rear-rectified.jpg`)
- **10 thin blades in 5 pairs**: 5 arms at 72°, each arm splits at r .115 (front) / .125 (rear) into two blades whose tips are ±20.4° from the arm. Tip spacing therefore alternates **41° / 31°**, not 36°.
- Arm waist 55-60 mm at r .085; blades 35 mm wide at r .13 tapering to 8 mm at the tip with a sharp centre ridge; the tips run over the inner step and end on the rim lip at r .262 / .277. U-shaped windows between the arms have
  their floor at r .075-.080; sharp V between the two blades of a pair.
- Rim: flat lip band r .250-.272 front, .262-.285 rear, same colour as the spokes; second step ring at r .237 / .245; then the dark barrel.
- Concavity: at the hub the spoke face is at y .904 front (35 mm behind the lip at .938) and y .873 rear (**80 mm behind the lip** at .952, which stands 5 mm proud of the tyre wall).
- Centre: black well r .052, one large centre-lock nut with RS logo, thin white and red ring text. No lug bolts.
- Discs: front r .204, rear r .190-.195, black bell r ~.13 with 10 silver bolts on r .12 / .13; PCCB = light grey with rows of Ø 7 mm holes. **Calipers: the front one sits behind the axle (59°-155° clockwise from the top, left side
  view), the rear one ahead of the axle (213°-290°)**; PORSCHE lettering along the caliper.
- Tyres: Michelin Pilot Sport Cup 2 R look: near-vertical sidewalls, shallow slick shoulder with ~20 short sipes, sidewall band with raised MICHELIN letters 20-22 mm tall (r .303-.322 front, .318-.340 rear, 33-38° arc), twice per
  tyre, each preceded by a ~25° chequered-flag relief; small "PILOT SPORT CUP 2 R" after it.

## 7. Surface character and shut lines

### 7.1 How the volumes sit together
- **Fender tubes above the hood.** Crest F3 runs almost parallel to the car axis at |y| ~.70 while the hood shut line H2 opens rearward (|y| .39 -> .70). The crest is a round ridge: radius ~.16 m at x -.30, ~.23 m above the axle, no
  crease. It stands above the shut line by 42 / 36 / 26 / 18 / 9 / 0 mm at x -.40 / -.30 / -.20 / -.10 / 0 / +.08, then the tube melts into the A-pillar foot.
- **Hood**: crowned, centre 20-37 mm above its side edges, shallow valley at H5, slight rise to H2. Nose roll-over (hood edge to nose tip): mean radius ~.18 m in side view, ~.7 m in plan. No flat spot, no crease, no "beak".
- **The greenhouse tapers while the body widens.** Half width at the beltline: .749 (x .86) .725 (1.47) .715 (1.78) .695 (2.09) .650 (2.40). Body half width at the same stations: .89 at the crease, .90 at the door seam, .947 at the rear
  arch. The side glass leans in from vertical by 23° (x .9-1.2), 25° (1.45), 28° (1.75), 32° (2.05), 38° (2.30): it twists, it is not one flat cone. Maximum glass height .32 at x 1.45.
- **Haunch**: at the rear axle the shoulder starts at the glass foot (|y| .65, z .948) and falls 24° to |y| .75, 28° to .85, 41° to .90, then rolls 70° down to the arch lip. A convex, tyre-wide "table", no crease along it; its highlight is
  one unbroken line from the quarter-glass tip to the lamp tip. In plan the haunch bulges out from .85 (x 1.95) to .945 (x 2.20) in .25 m: this step carries the quarter intake.
- **Door** is hollow: convex above the crease F6, then concave (.864 -> .816 -> .875 between z .60, .33 and .17). Reflections must bend back at mid-height.
- **Tail**: the roof line runs unbroken over rear glass and lid (15-17°) and flips up in the ducktail. The lip overhangs a hollow cove, a rounded bead and the light bar; then the shelf of the bumper top rolls from 8° to 54° over 120 mm, passes
  the soft crease R1 and turns into an almost vertical, slightly tucked-in face.

### 7.2 Hard versus soft

| Edge | Character |
|---|---|
| F6 fender-door | hard at the arch end (r ~3 mm est.), softens along the door, gone at x 1.05 |
| R1 rear bumper | hard from the arch to half width .67 (r ~4 mm est.), then a soft break fading to a faint line at the centre |
| Arch lips | two hard edges with a flat band between: 33 mm (front, z .692-.725 at the top), 42 mm (rear, Q2 to Q3) |
| Ducktail lip R5 | sharp, r ~6 mm; rounds forward at half width .43-.48 (r ~60 mm) and sags to z .875; no pointed horn |
| Cove under the lip | neck r ~12 mm, bead r ~8 mm (est.), both smooth paint |
| Nostril rear edge, quarter-intake edge, louvre edge | crisp paint edge r 2-3 mm (est.) against black inserts |
| Fender crest F3, haunch, hood edges H5, nose, roof rails, roof channel | all soft, radius > 30 mm |
| Endplates, blades, splitter | plate parts, edge radius 5-10 mm |

### 7.3 Shut lines (gap ~3.5-4 mm est., dark, edges radiused ~1.5 mm)
Hood: H1, H2, H3 (H2 and F1 meet at (-.861,.388,.545)). Bumper to fender: F1 up to the front arch. Doors: D1, D2, D3; D1 starts under the mirror foot. Fuel flap: car's right fender. Roof panel: G7. Rear bumper: R2. Lid: R3, G6 and
R12. Black lid panel: rounded side panels |y| .335-.46. Tow covers: front right y .334, rear right y .387. Side marker F14. Splitter joints |y| .777. There is **no** seam between front fender and A-pillar foot other than H2/D1, and no
seam in the haunch between door and bumper: the whole quarter panel, C-pillar and roof rail are one surface.

## 8. What is painted, what is black, what is carbon

| Part | Standard car | Weissach package (the measured white car) |
|---|---|---|
| Hood | body colour | gloss visible carbon: everything ahead of the nostrils, centre stripe inside H4, side bands between H5 and H2 up to the A-pillar corners; two painted fields remain behind the nostrils (between H4 and H5) |
| Roof panel (inside G7) | body colour | gloss visible carbon |
| Mirror upper shell | body colour | gloss visible carbon; foot and lower half stay body colour |
| Wing main plane | body colour | body colour |
| Wing flap | body colour or satin black (est.) | gloss visible carbon |
| Endplates | satin black, or body colour outside / black inside with an outlined RS | satin black with track outline, WEISSACH and RS graphic |
| Wheels | satin/gloss lacquered, see section 9 | optional forged magnesium (-8 kg), same shape |
| Roll cage | black steel (Clubsport) | black carbon |

Always satin black plastic or carbon: splitter, intake mask, front blades F9, louvre insert F5, nostril mouldings, wheel cavity, side blades S1, skirts S3, quarter-intake cup, rear blades R7, shelf R10, valance, diffuser, roof fins, lid
panel, swan necks and their fairings, window trims, wipers. Always body colour: bumper band, corner pillars F7, doors, sill lip, haunches, roof rails, ducktail, door handles. Panels made of CFRP but painted: doors, front fenders, hood,
roof, lid, wing. No chrome anywhere outside except the thin headlight bezel and the crest.

## 9. Colours and materials (all base colours est.; hex is sRGB, linear is what the shader wants)

Paint base colours were estimated from sunlit and shaded patches of the photos, white-balanced on tarmac and white cars. See `paint-colours-sheet.jpg`.

| Paint (code) | Base hex | Linear R, G, B | Type | Seen in photos |
|---|---|---|---|---|
| Shark Blue (D5C / D7) | #1568C4 | .0075, .138, .552 | solid | sun #008EF5, shade #1269C3, underside #02358D |
| Guards Red (84A / G1) | #C9100F | .584, .0052, .0048 | solid | sun #E80527, shade #C21514 |
| Python Green (M6C / 3I) | #17A43B | .0086, .371, .044 | solid | #02BB52 to #008C01 |
| Racing Yellow (1S1 / P3) | #E8C410 | .807, .552, .0052 | solid | #EBD722 to #D3C004 |
| Arctic Grey (M7K / U0) | #7E848B | .209, .231, .258 | solid | #8B98A8 to #7A8089 |
| Pure White (C9A / 0Q), Carrara White (S9R) | #E8E9E7 | .807, .815, .799 | solid | the geometry car |
| Black (041 / A1) | #101010 | .005 | solid | |
| GT Silver Metallic (M7Z / U2) | #A9ABAD | .397, .407, .418 | metallic | #E4E5E5 facing sky, #767A80 side |
| Ice Grey Metallic (M7N / G7) | #C9CCCE | .584, .604, .617 | metallic | |
| Gentian Blue Metallic (M5D / 1A) | #1B2A52 | .011, .023, .084 | metallic | |
| Agate Grey Metallic (M7S / N0) | #4A4D4F | .068, .074, .078 | metallic | |

Current standard range: Black, Pure White, Guards Red, Arctic Grey, GT Silver, Ice Grey. Shark Blue, Python Green and Racing Yellow were offered at launch and later dropped. Lizard Green and Carmine Red could **not** be confirmed as listed 992
GT3 RS colours, only as Paint to Sample. Suggested hero colours that read as "GT3 RS" at a glance: Shark Blue, Python Green, Guards Red, white with black decals.

| Material | Hex | Linear | Roughness and notes (est.) |
|---|---|---|---|
| Clearcoat over any paint | | | IOR 1.5, roughness .02-.04, fine orange peel (1-3 mm waves, amplitude < 2 µm); metallic flake Ø 20-50 µm |
| Satin black plastic (blades, skirts, louvres, lid) | #28282A | .021 | .55, light grain; in sun it reads #242428-#393B43 |
| Visible carbon, gloss | #2B2B2D | .024 | 2x2 twill, tow ~2 mm, strands .015/.035 alternating, clearcoat .03 |
| Wheel satin indigo blue (the measured car) | #2F4A78 | .028, .068, .188 | .35 metallic; reads #2D4669 in shade, #5582B9 on lit edges |
| Wheel satin gold | #94856C | .296, .235, .150 | .35 metallic |
| Wheel satin red | #941C1F | .296, .012, .014 | .35 |
| Wheel silver | #ADABA9 | .418, .407, .397 | .30 metallic |
| Wheel black | #141416 | .007 | .30-.45; optional thin white rim-flange line |
| Tyre rubber | #262627 | .019 | .85 sidewall, .95 tread, slightly brown when dusty |
| PCCB disc | #8E8C88 | .27, .26, .25 | .45; iron disc .55 metallic, roughness .3 with radial brushing |
| Caliper yellow (PCCB) / red (iron) | #F8CE2F / #B5121B | .939, .617, .028 / .462, .006, .011 | gloss lacquer |
| Exhaust tips | #5A5753 | .10 | .35 metallic, soot black inside |
| Glass, windscreen and front sides | | transmission ~.75, faint green-grey | border frit black .005, roughness .2 |
| Glass, rear | | transmission ~.70 | heater lines .5 mm, 30 mm apart |
| Tail lamp lens unlit | #3A0507 band, #0C0C0D housing | .042, .0015, .002 / .004 | gloss |
| Headlight lens | | transmission ~.9 | IOR 1.58, clear, interior #1C1D1F |

| Light | Lit colour | Size | Luminance for HDR (est.: usual lamp intensity divided by the measured area) |
|---|---|---|---|
| DRL, four dots per lamp | ~6000 K white | 4 x Ø 22 mm | ~5e5 cd/m² (800 cd per lamp) |
| Bumper slot F8, position light / indicator | same white; amber when indicating | .20 x .012 | ~4e4 white, ~1.5e5 amber |
| Low / high beam projector | ~5500 K | 45 x 45 mm | ~2e5 above the cut-off, ~2e7 inside the beam |
| Light bar (tail) | linear 1, .010, .020; over-exposed core turns pinkish white | 2 x .70 x .018 | ~500-1500 cd/m² |
| Brake: bar goes brighter, two short bars side by side per lamp, plus the two lid capsules | same red | each bar .075 x .013; lid 2 x (.029 x ~.19 long, ~.055 projected height from behind) | ~3e4 cd/m² |
| Rear indicator / reverse | amber / white, ribbed outer lens | ~.06 x .04 | ~3e4 / ~2e4 |

## 10. Decals and lettering

- **Side script, small version** (on the measured white car): "GT3 RS" on the lower front corner of the door, x .600-.824, z .292-.316, i.e. 224 x 22 mm, black, italic, "GT3" solid, "RS" outlined.
- **Side band, large factory version** (option, `side-left-factory-decal-silver.jpg`): one band on the lower door and quarter, x .578 -> 2.002. Front end slanted (top (.578, z .345), bottom (.606, .270), corner r 15 mm); rear end (top
  (2.002,.397), bottom (1.967,.308)). 75 mm tall in front, 88 mm at the rear, ~40 mm above the door bottom seam and parallel to it. Lettering GT3 RS x .758 -> 1.862 (1.10 m long), cap height 115 mm (G z .286-.401, S z .318-.439),
  italic ~35° from vertical; letters are **cut out of the band** in body colour; where they rise ~40 mm above the band only a 7-9 mm outline in band colour is drawn. "RS" has a double outline. The door's rear seam cuts through it at
  x ~1.6-1.65. Colours seen: black, white, red, blue. Left and right side both read forward (the text is not mirrored). Nothing continues behind the rear wheel: the dark patch on the corner panel in
  `rear-brake-lights-door-open.jpg` is on that one car only.
- **Rear script** "GT3 RS" on the bumper shelf: y -.115 to +.111, centre (3.470,0,.719), ~22 mm tall measured along the surface (which slopes 31-34° there), same style, colour as the side decal.
- **Endplate graphic** (Weissach): thin track outline, WEISSACH in wide capitals, outlined RS, covering ~.25 x .08 m of the upper rear outer face; colour follows the wheel/decal colour (blue on the measured car, red on others).
- Optional large PORSCHE lettering on the flap underside, readable from behind when the flap is raised (1.46 m wide in total, ~.063 projected height seen from straight behind). PORSCHE in black 3D letters below the light bar (6.9). MICHELIN on tyres (6.12).
  PORSCHE on calipers.
- Porsche crest: enamel shield ~50 x 65 mm (est.) on the hood at (-.823,0,.588). (Trademarks: use an own look-alike mark if the game must not carry the real one.)

## 11. Interior (what the glass shows, and a cockpit camera)

Measured through the glass (±20 mm), left-hand drive, so the driver sits on the car's **left** (y negative):

| Item | Position / size |
|---|---|
| Steering wheel | Ø .360, centre (.959,-.343,.794), plane tilted 24.8° from vertical (top leans forward), rim top (.883,-.343,.957), rim thickness ~34 mm (est.) |
| Instrument hood, highest point | (.753,-.345,.922) |
| Stopwatch pod on the dash centre | top (.582,0,.930), dial Ø ~70 mm (est.) |
| Interior mirror | .22 x .055, centre (.87,0,1.12) |
| Seat back / headrest front face | x 1.64-1.65 for z .95-1.14, y ±.34-.36 |
| Eye point of a real driver | z 1.00, x 1.4-1.5. **Suggested cockpit camera (1.45,-.36,1.02)** (est.) |
| Rear bulkhead / cage main hoop | x ~1.80 (est.), tube Ø 40-45 mm, X-brace between the hoop legs, two legs running back under the rear glass |
| Black wedge seen through the quarter glass | x 2.07-2.23, z .925-.975, highest at its front end |

- **Steering wheel**: dark-grey suede rim with a pale-yellow band ~20 mm at 12 o'clock and light cross-stitching; round black boss Ø ~145 mm with crest; two broad horizontal spokes, one split satin-grey lower spoke. Four rotary knobs Ø ~38 mm
  below the horizontal spokes: left upper PASM (red ring), left lower PTV (blue ring), right upper drive mode (white), right lower TC/ESC (yellow ring). Metal shift paddles.
- **Instruments**: one wide curved pod. Centre: round rev counter with yellow ring and needle, red zone from 9000/min (est.); a black screen each side.
- **Dash**: wide horizontal wing shape, black leather upper with light stitching, grey suede lower part, thin matt carbon strip across the full width; flush glossy black 10.9 in screen in the centre, a row of 5 toggles below it.
- **Console**: rising to the dash, short PDK stub lever, gloss black and carbon frame, "GT3 RS" script in yellow.
- **Seats**: one-piece carbon bucket shells; black leather bolsters, centre in black/light-grey woven cloth, two trapezoid harness openings and one centre slot below the headrest, silver GT3 RS script on the headrest, white twin stitching.
- **Clubsport**: black X-braced cage, black six-point belts with yellow tags and red buckles. No rear seats, black carpeted shelf.
- **Doors**: black panel with a woven insert, net pocket, frameless glass; an open door shows a painted shell edge, two red reflectors and a black sill plate "GT3 RS".

## 12. The 15 features that make it a GT3 RS (in order of importance)

1. Rear wing **higher than the roof** (endplate top 1.325 against roof 1.282), full body width, hung from two swan necks that go over the leading edge; canted, dished endplates.
2. Two large hood nostrils with stepped vanes around a raised centre spine. No front trunk, no small GT3 slots.
3. Cut-away behind the front wheel: black cavity plus the tall free-standing side blade.
4. Louvred black inserts on top of both front fenders.
5. Wide rear haunches (.947) with the leaf-shaped quarter intake; the beltline narrows while the body widens.
6. Stance: tyres fill the arches and sit flush with the lip (.942 front, .947 rear); rear tyre 335 wide, visible from behind under the bumper.
7. Centre-lock wheels, 5 x 2 thin blades, 20 in front and 21 in rear, rear spokes sunk 80 mm behind the lip.
8. Upright oval headlights (.40 x .24) with a black ring and four DRL dots around one square projector.
9. Fender crests standing up to 42 mm above the hood.
10. 911 roofline: peak at x 1.45, one unbroken 15-17° fall to the ducktail; teardrop side glass.
11. Front face: painted full-width band above, one black trapezoid intake below, corner blades and splitter.
12. Thin full-width red light bar with separate black PORSCHE letters **below** it.
13. Black finned lid panel and a body-coloured ducktail under the wing (two spoilers, not one).
14. Two central exhaust pipes in an arched frame, hanging diffuser fins, black valance, blade behind the rear wheel.
15. Two black fins at the rear roof corners, shallow channel in the roof front, GT3 RS script low on the doors.

## 13. Mistakes to avoid, and a default specification

- Do not scale the car so that its **roof** is at 1.322. That height is the wing.
- Do not use one track width: the front wheels stand 24 mm further out per side at the ground than the rear ones, only the wide rear tyre brings the outer faces level.
- Do not space the ten wheel spokes evenly (41°/31°), and do not mirror caliper positions: front caliper behind the axle, rear caliper ahead of it.
- Do not model the front arch as a circle down to the sill: it ends at the crease (.256,.603) where the cavity starts.
- Do not put the front indicators in the headlight: they are in the bumper slot. The nubs at the edges of the black blades are mounting struts, not lamps. No side repeater could be identified on these photos and its position is unverified: leave it out.
- Do not close the tail under the ducktail with a flat wall: it is a hollow cove, and the light bar sits 30 mm ahead of the lip. Do not run the exhaust tips out past the bumper.
- Third brake light = the two capsules in the lid. No lamp in the wing: the red patch under it in photos is a mirror reflection.
- Do not add Manthey-kit parts that show up in web photos: rear wheel aero discs, dorsal fin on the rear glass, extra canards, light bars.
- The slivers in the blades (F10 and at x 2.865) show **body colour** through a slot, not a light.
- Weissach carbon only on hood, roof, mirrors, flap; do not put carbon weave on splitter, blades and skirts, they read as plain satin black.
- Toronto car: amber front side markers F14, Ontario plates 305 x 152 mm front (centred on the band, z .37-.52) and rear (in the recess, z ~.43-.56), left-hand drive.
- Default specification that the photos show from every side: white, Weissach package, satin indigo wheels, yellow calipers, small black door script. Build and validate this one first, then switch the paint.

## 14. Reference photos in `.cache/refs/car-shape/` (51 files, all `.jpg`)

Source page = `https://commons.wikimedia.org/wiki/File:` + title with spaces as underscores. **OWS (n)** stands for the title "Porsche 911 GT3 RS (992.1) Washington DC Metro Area, USA (n).jpg", OWS Photography, CC BY 4.0: nine photos of the
same white car on one morning. Some pictures show bystanders and number plates: look only, reproduce neither.

| File | Shows | Source title, author, licence |
|---|---|---|
| side-left-long-lens | cleanest side profile, car left, camera 7.6 m from the centreline | OWS (1.5) |
| side-right-long-lens | car right side, fuel flap on the front fender | OWS (1.4) |
| front-straight-long-lens | straight front: band, intake, nostrils, crests | OWS (1.1) |
| front-34-left | front 3/4 from the car's left at headlight height | OWS (1) |
| front-34-right | front 3/4 from the car's right, splitter, DRL slot, tow cover | OWS (1.2) |
| front-34-right-far | flatter 3/4 from the right: louvre, cavity, hollow door | OWS (1.3) |
| rear-34-right | rear 3/4 from the right: wing underside, lamp, blade | OWS (1.6) |
| rear-34-left-close | rear 3/4 left from 4 m: lid, ducktail rim, lamp layers | OWS (1.7) |
| rear-34-left | rear 3/4 left, flatter: haunch, quarter intake, valance corner | OWS (1.8) |
| high-rear-34-satin-green | high rear 3/4 from ~18 m, satin olive-green car: tail plan, roof channel | Porsche 911 GT3 RS (992.1) Washington DC Metro Area, USA.jpg, OWS Photography, CC BY 4.0 |
| top-down-white | white Weissach car from high above the front left: hood carbon, nostrils, roof, fins, wing plan | Porsche 911 GT3 RS, Motortreff Bella Italia 2024, Munich (P1190415).jpg, Matti Blume, CC BY-SA 4.0 |
| rear-straight-long-lens-silver | straight rear from 7 m, flap raised with PORSCHE lettering | Porsche 992 GT3 RS (54903562627).jpg, Alexandre Prevot, CC BY-SA 4.0 |
| rear-straight-close-silver | straight rear from 1.7 m, wide lens: diffuser, exhaust, letters | 992 GT3 RS H.jpg, Sokrates 399, CC BY 4.0 |
| side-left-factory-decal-silver | left side with the large black factory side band | 992 GT3 RS L.jpg, Sokrates 399, CC BY 4.0 |
| high-rear-beige | from above behind: lid fins, capsules, tray, wing top | Beelitz-Heilstätten 20261018 Porsche 992 GT4.jpg, NutzerAusBerlin, CC0 (title says GT4, the car is a GT3 RS) |
| high-front-beige | from above the front: hood, nostrils, roof | Beelitz-Heilstätten 20261018 Porsche 992 GT5.jpg, NutzerAusBerlin, CC0 |
| front-34-drl-lit | low tele front 3/4, DRL dots lit, black decals | Porsche 992 GT3 RS Weissach SCD 24.jpg, MrWalkr, CC BY-SA 4.0 |
| headlights-on-rain | low beam and bumper slots lit, rain on a track | Porsche Rennsport at the 2026 Adelaide Motorsport Festival (028A6782).jpg, Yu Chu Chin, CC BY-SA 4.0 |
| rear-light-bar-lit-close | lit light bar and 3D letters, close | P1011425 DxO (54836315556).jpg, Shelby Asistio, CC BY-SA 4.0 |
| engine-lid-light-bar-close | lid panel: capsules, fins, mesh, latch, ducktail lip | P1011427 DxO (54836315576).jpg, Shelby Asistio, CC BY-SA 4.0 |
| rear-brake-lights-door-open | brake lights on, door open, body-colour endplates (non-Weissach) | Porsche 911 992 GT3 RS (83391).jpg, Calreyn88, CC BY-SA 4.0 |
| wing-endplate-close | endplate shape, Weissach graphic, flap weave, neck | 2023 Porsche 911 992 GT3 RS (26312).jpg, Calreyn88, CC BY-SA 4.0 |
| interior-dash-driver-side | wheel, knobs, instruments, dash | 992 GT3 RS IR1.jpg, Sokrates 399, CC BY-SA 4.0 |
| interior-seats-from-driver-door | carbon bucket seats, belts, cage | 992 GT3 RS IR2.jpg, Sokrates 399, CC BY-SA 4.0 |
| interior-dash-from-passenger-side | full dash, centre screen, console | 992 GT3 RS IR3.jpg, Sokrates 399, CC BY-SA 4.0 |
| interior-seats-harness-cage | seats, harness, X-brace | 992 GT3 RS IR4.jpg, Sokrates 399, CC BY-SA 4.0 |
| detail-hood-nostril-headlight | nostril moulding, headlight, louvre step, marker | crop of OWS (1) |
| detail-front-corner-splitter-drl | splitter joint, DRL slot, pillar, blade, skirt panel | crop of OWS (1.2) |
| detail-front-arch-blade-louvre | arch end, cavity, side blade with strut end, louvre, script | crop of OWS (1.5) |
| detail-mirror-door-handle | mirror and foot, handle, crease fade, quarter intake | crop of OWS (1.5) |
| detail-rear-quarter-lamp-blade | haunch, lamp, blade, reflector, valance | crop of OWS (1.8) |
| detail-wing-deck | wing, necks, lid, ducktail rim, seam R3 | crop of OWS (1.7) |
| detail-roof-fins-lid-top | roof channel, fins, rear glass, tray, wing from above | crop of top-down-white |
| detail-front-wheel-close | front wheel from the right, caliper, fuel flap, slot in the front blade | crop of OWS (1.4) |
| detail-front-corner-both-sides | front blade, body-colour sliver, splitter foot, left and right side views | crops of OWS (1.5) and (1.4) |
| detail-rear-corner-both-sides | rear corner silhouette, lamp, blade, left and right (the rough stone behind is a kerb) | crops of OWS (1.5) and (1.4) |
| headlight-internals-enhanced | lamp interior, three views, contrast strongly raised (tones not real) | crops of OWS (1), (1.1), (1.2) |
| detail-headlight-drl-lit | four DRL dots around the dark projector | crop of front-34-drl-lit |
| paint-colours-sheet | 1 Shark Blue sun, 2 Shark Blue shade, 3 Guards Red + gold wheels, 4 Guards Red + white decals + amber side marker, 5-6 Python Green, 7 Racing Yellow, 8 Arctic Grey + red wheels, 9 GT Silver | 1: 2024 Porsche 911 GT3 RS Weissach BS O24.jpg, MrWalkr, CC BY-SA 4.0. 2: Porsche 911 GT3 RS - blaue Farbe.jpg, The Dressed Gun, CC BY-SA 4.0. 3: Porsche 911 992 GT3 RS (44767).jpg, Calreyn88, CC BY-SA 4.0. 4: 2024 911 GT3 RS (53536704621).jpg, Mustang Joe, CC0. 5: 2022 Porsche 911 (992) GT3 RS.jpg, Pelicanactor, CC BY-SA 4.0. 6: Porsche 911 GT3 RS (2023) (cropped).jpg, Y.Leclercq, CC BY-SA 4.0. 7: Porsche 911 GT3 RS 992 2.jpg, Calreyn88, CC BY-SA 4.0. 8: Grey Porsche 911 GT3 RS SCD 24.jpg, MrWalkr, CC BY-SA 4.0. 9: 2023 Porsche 911 GT3 RS 13.jpg, Calreyn88, CC0 |
| blueprint-side-ortho, curve-ids-side | orthographic side, 500 px/m: px = 597 + 500 x, py = 707 - 500 z (±2 px, read the ticks) | from OWS (1.5) |
| blueprint-top-ortho, curve-ids-top | orthographic top, 500 px/m: px = 597 + 500 x, py = 538 - 500 y | from top-down-white |
| blueprint-front-ortho, curve-ids-front | orthographic front, 667 px/m: px = 766 - 667 y, py = 914 - 667 z | from OWS (1.1) |
| blueprint-rear-ortho, curve-ids-rear | orthographic rear, 667 px/m: px = 766 + 667 y, py = 914 - 667 z | from rear-straight-long-lens-silver |
| wheel-front-rectified, wheel-rear-rectified | left wheels unwarped to a true circle, polar grid (degrees clockwise from the top, radius in m) | from OWS (1.5) |
| skin-sections-front34, skin-sections-rear34 | sections of tables A/B (older tail) drawn on the photo, labelled with x | from OWS (1), (1.8) |

## 15. Solved cameras, accuracy, checks

Camera model (pixels of the files in the refs folder, origin top left): `X = P - pos; a = X·right / X·fwd; b = X·down / X·fwd; k = 1 + k1 (a² + b²); u = f a k + cx; v = f b k + cy`. P is in the car frame of section 0; use -y for the car's left.
Blender: rotation matrix columns = (right, -down, -fwd), location = pos, lens_mm = f / max(w,h) * sensor_mm (sensor fit auto), shift_x = (w/2 - cx) / max(w,h), shift_y = (cy - h/2) / max(w,h). Blender cannot do k1: ignore it where it is 0;
`rear-straight-close-silver` then deviates up to ~11 px at the edges, `side-left-factory-decal-silver` ~7 px, `top-down-white` < 1 px.

```json
[
{"file": "side-left-long-lens.jpg", "size": [1920, 1280], "pos": [1.428, -7.597, 1.283], "right": [0.9999, 0.0126, 0.0039], "down": [0.0044, -0.0393, -0.9992], "fwd": [-0.0125, 0.9991, -0.0393], "f": 2772.6, "cx": 970.1, "cy": 608.8, "k1": 0.0},
{"file": "side-right-long-lens.jpg", "size": [1920, 1280], "pos": [1.164, 8.438, 1.292], "right": [-0.9997, -0.0244, -0.0056], "down": [0.0051, 0.0223, -0.9997], "fwd": [0.0245, -0.9995, -0.0221], "f": 3086.9, "cx": 933.0, "cy": 608.4, "k1": 0.0},
{"file": "front-straight-long-lens.jpg", "size": [1920, 1536], "pos": [-5.653, 0.072, 1.023], "right": [-0.0237, -0.9997, 0.0002], "down": [-0.0681, 0.0014, -0.9977], "fwd": [0.9974, -0.0236, -0.0681], "f": 4498.4, "cx": 1018.5, "cy": 770.8, "k1": 0.0},
{"file": "front-34-left.jpg", "size": [1920, 1536], "pos": [-5.006, -3.202, 0.972], "right": [0.5026, -0.8645, 0.0008], "down": [-0.0365, -0.0221, -0.9991], "fwd": [0.8637, 0.5021, -0.0427], "f": 3523.7, "cx": 917.8, "cy": 782.7, "k1": 0.0},
{"file": "front-34-right.jpg", "size": [1920, 1536], "pos": [-5.483, 3.74, 0.965], "right": [-0.5076, -0.8616, -0.0006], "down": [-0.034, 0.0207, -0.9992], "fwd": [0.8609, -0.5072, -0.0398], "f": 3965.1, "cx": 938.2, "cy": 818.8, "k1": 0.0},
{"file": "front-34-right-far.jpg", "size": [1920, 1280], "pos": [-3.725, 6.622, 1.181], "right": [-0.8055, -0.5925, -0.0083], "down": [-0.0318, 0.0573, -0.9978], "fwd": [0.5917, -0.8035, -0.0651], "f": 3323.5, "cx": 954.9, "cy": 704.3, "k1": 0.0},
{"file": "rear-34-right.jpg", "size": [1920, 1280], "pos": [6.697, 4.973, 1.476], "right": [-0.6933, 0.7206, -0.0118], "down": [0.0717, 0.0526, -0.996], "fwd": [-0.7171, -0.6914, -0.0881], "f": 3166.2, "cx": 990.4, "cy": 589.3, "k1": 0.0},
{"file": "rear-34-left-close.jpg", "size": [1920, 1536], "pos": [6.056, -2.879, 1.146], "right": [0.5863, 0.8101, -0.006], "down": [0.0677, -0.0563, -0.9961], "fwd": [-0.8073, 0.5836, -0.0878], "f": 2574.1, "cx": 978.8, "cy": 747.9, "k1": 0.0},
{"file": "rear-34-left.jpg", "size": [1920, 1536], "pos": [5.606, -5.442, 1.365], "right": [0.808, 0.589, -0.0129], "down": [0.0502, -0.0907, -0.9946], "fwd": [-0.587, 0.803, -0.1029], "f": 2786.1, "cx": 978.0, "cy": 810.5, "k1": 0.0},
{"file": "rear-straight-long-lens-silver.jpg", "size": [1920, 1280], "pos": [10.91, -0.035, 1.535], "right": [0.005, 1.0, 0.0022], "down": [0.0831, 0.0018, -0.9965], "fwd": [-0.9965, 0.0052, -0.0831], "f": 5007.8, "cx": 960.0, "cy": 640.4, "k1": 0.0},
{"file": "rear-straight-close-silver.jpg", "size": [1920, 1440], "pos": [5.226, 0.003, 0.773], "right": [0.0074, 0.9999, 0.0087], "down": [0.0484, 0.0083, -0.9988], "fwd": [-0.9988, 0.0078, -0.0484], "f": 1635.0, "cx": 982.0, "cy": 730.1, "k1": -0.0541},
{"file": "top-down-white.jpg", "size": [1440, 1920], "pos": [-3.276, -3.12, 6.123], "right": [0.1669, -0.8935, -0.417], "down": [-0.8152, 0.1129, -0.5681], "fwd": [0.5546, 0.4347, -0.7095], "f": 2457.4, "cx": 700.5, "cy": 977.1, "k1": -0.0047},
{"file": "side-left-factory-decal-silver.jpg", "size": [1920, 1440], "pos": [1.36, -4.618, 0.624], "right": [0.9996, -0.01, 0.0259], "down": [0.0255, -0.041, -0.9988], "fwd": [0.011, 0.9991, -0.0407], "f": 1593.7, "cx": 1002.9, "cy": 727.5, "k1": -0.0188},
{"file": "front-34-drl-lit.jpg", "size": [1920, 1086], "pos": [-10.87, -4.081, 1.399], "right": [0.3353, -0.9419, 0.0177], "down": [-0.0572, -0.0391, -0.9976], "fwd": [0.9404, 0.3335, -0.0669], "f": 7260.5, "cx": 948.4, "cy": 543.3, "k1": 0.0}
]
```

Test point for your own projection code: the lip centre (3.411,0,.914) lands at (1504,674) in `rear-34-left-close.jpg`; the left lid corner (3.056,-.476,.913) at (1106,677).

**Method.** Nine OWS photos (2 sides, 4 fronts, 3 rears) solved together by bundle adjustment with left/right symmetry; scale from the wheelbase and the wheel diameters. 283 point observations, median residual 1.65 px (3-5 mm on the car).
The tail was then refitted in six views.

| Quantity | Expected error |
|---|---|
| Named curves | ±5-10 mm; tail curves R3-R6, R9, R12-R14 ±3-5 mm; R11 ±8 mm |
| Front fascia (mask, intake) in x | ±10-20 mm; z ±5 mm |
| Splitter plan / height | ±12 mm / ±3 mm |
| Skin between curves | ±10-15 mm; lower door ±12 mm; tail shoulder ±15 mm |
| Valance bottom R8, wing section | ±15 mm (est.), ±8 mm (est.) |
| Interior | ±20 mm |
| Not measured | underbody, wheel-house interior, cage geometry, engine bay; paint values, luminances and radii marked est. |

**Checks done.** Length 4.571 against the published 4.572; endplate top 1.324 against 1.322; rear half width .947 against .950. The curves re-projected on five other cars: silver decal car, silver straight-rear car and the white top-down car within
~10 mm, DRL car ~15 mm, olive-green car's tail within 1-4 px. Heights of light bar, letters and paint edges from two silver cars agree within 2-4 mm; the silver car of `rear-straight-long-lens-silver` sits 4-5 mm lower at the tail than the white one.
Left and right tail silhouettes agree within 7 mm, mostly 1 mm. The rear edge of nostril H6 was corrected last, by hand projection: within ~5 px of the photo in `front-straight-long-lens`, `front-34-left`, `top-down-white` and
`front-34-drl-lit` (another car), ~10 px in `front-34-right`.

**Checks not done.** The JSON blocks were assembled by hand from the checked arrays and read back against them by eye, not run through a parser and not re-drawn on the photos after rounding: parse them first. The blueprint and curve-ID
sheets were not redrawn after the last refinement of the tail and of H6. The vane corners (6.4) and the louvre notch (F5) were read by eye in two views only, not bundle-adjusted.

## 16. Sources

- Porsche technical data 911 GT3 RS (PDF): https://newsroom.porsche.com/dam/jcr:1d390f77-93c3-49c0-89c7-634f5f02b26a/S22_3515_en.pdf
- Porsche press kit 992 911 GT3 RS (PDF): https://newsroom.porsche.com/dam/jcr:46a23375-e7ee-4507-a577-d9761b784d33/992%20911%20GT3%20RS%20Press%20Kit%201.pdf
- Porsche newsroom, world premiere: https://newsroom.porsche.com/en_US/2022/products/porsche-911-gt3-rs-world-premiere-29439.html
- Paint codes: https://www.carpaints.co/cars/model/porsche-911-gt3-rs-992-1 and https://www.rennbow.org/porsche-colors/ ; plain GT3 overhangs: https://www.porsche.com/international/models/911/911-gt3-models/911-gt3/
- Photos: Wikimedia Commons, titles, authors and licences in section 14.
