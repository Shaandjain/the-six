# Porsche 911 GT3 RS (992.1): driving dynamics, powertrain, sound, game feel
For the physics programmer (240+ Hz vehicle model) and the audio programmer (procedural engine). SI units unless stated.

**Provenance marks.** [O] Porsche document. [M] magazine instrument test. [F] forum, shop, owner or second-hand report. [P] measured by me on a reference photo (section 13.2). [C] computed for this dossier, from [O] data or with a 14-DOF reference simulation (planar body, heave/roll/pitch, 4 unsprung masses, 4 wheel spins, MF tyres, LSD, shifts, ABS). (est.) estimate, not published.

Sections 1, 5.2, 6.1 and 12.2 were parsed back out of this file and run through that simulation; they give the results of section 9. The control law of 12.3 and 12.4 was run with exactly the constants printed there. If you change one number, re-run section 9. Contents: 1 parameter block, 2 mass and geometry, 3 suspension, 4 steering, 5 tyres and surfaces, 6 powertrain, 7 brakes and electronics, 8 aero, 9 validation targets, 10 integration notes, 11 sound, 12 game feel, 13 sources, photos, gaps.

## 1. Reference parameter block (validated together)
```yaml
# axes: x forward, y left, z up. roll +phi = left side up. pitch +theta = nose down
mass: 1530                  # kg = 1450 DIN kerb [O] + 80 driver
front_share: 0.393          # with driver (est., see 2.2)
wheelbase: 2.457            # [O];  cg_to_front a = 1.491, cg_to_rear b = 0.966
cg_height: 0.460            # (est. +-0.02)
track: [1.630, 1.582]       # front, rear [O]
inertia_whole_car: {Izz: 2200, Iyy: 1950, Ixx: 500}   # kg m2 (est.)
inertia_sprung_only: {Iyy: 1630, Ixx: 370}            # use these if unsprung masses are separate bodies
unsprung_per_corner: [48, 56]                         # kg (est.); sprung mass 1322 kg, CG 0.477 m
wheel_spin_inertia: [1.90, 2.45]                      # kg m2 per wheel incl. disc (est.)
# suspension, all values AT THE WHEEL
wheel_rate: [106e3, 138e3]                            # N/m (est., from about 150 / 200 N/mm springs)
arb: [25e3, 12e3]                                     # N per wheel per metre of left-right travel difference (est.)
damper_low_speed: {bump: [5000, 7200], rebound: [8500, 12000]}   # Ns/m below the knee (est.)
damper_knee: 0.07                                     # m/s; above it the slope is 0.30 x low-speed slope
bump_stop: {starts_at: 0.045, force: "4e6*(x-0.045)^1.5"}        # m, N (est.)
roll_centre_height: [0.045, 0.095]                    # m (est.)
anti: {dive_front: 0.15, lift_rear: 0.20, squat_rear: 0.14}      # vertical link force / longitudinal tyre force (est.)
camber_static: [-2.0, -2.0]                           # deg, between road and track setting
camber_recovered_per_body_roll: [0.55, 0.50]
toe_in_per_wheel: [0.0, 0.17]                         # deg
# tyres (coefficients in 5.2)
rolling_radius: [0.3393, 0.3562]                      # from 755 / 719 rev per mile [F]
tyre_vertical: {k: [290e3, 340e3], c: [600, 700]}     # N/m, Ns/m (est.)
rolling_resistance: "0.0110 + 1.6e-6*v^2"             # x Fz, against motion; v in m/s (est., tuned on top speed)
# powertrain
engine_inertia: 0.16                                  # kg m2 incl. flywheel and clutch input (est.)
driveline_efficiency: 0.88                            # crank to wheel, tuned on 0-200 km/h
gears: [3.75, 2.38, 1.72, 1.34, 1.11, 0.96, 0.84]     # reverse 3.42, final drive 4.27 [O]
lsd: {preload: 80, power: 0.35, coast: 0.45, viscous: 400}       # Nm, -, -, Nm per rad/s (est.)
brake_capacity: [4600, 2600]                          # Nm per wheel (est.)
# aero: coefficient x area in m2, rho = 1.204
aero_LOW:   {ClA_f: 0.22,  ClA_r: 0.53,  CdA: 0.862}  # default road mode and DRS open
aero_HIGH:  {ClA_f: 0.655, ClA_r: 1.527, CdA: 1.17}   # high-downforce mode
aero_BRAKE: {ClA_f: 0.68,  ClA_r: 1.50,  CdA: 1.25}   # airbrake
```

## 2. Mass, geometry, inertia
### 2.1 Dimensions
| Item | Value |
|---|---|
| Length / width / width with mirrors / height | 4572 / 1900 / 2027 / 1322 mm [O] |
| Wheelbase, track front / rear | 2457 mm, 1630 / 1582 mm [O] |
| Overhang front / rear including wing | 0.90 / 1.22 m, +-0.04 [P] |
| Ground clearance | 100 mm nominal [M]; splitter edge 101 mm above ground [P]; front lift +30 mm up to 30 km/h [O] |
| Kerb mass DIN / gross limit | 1450 / 1795 kg [O]. Weighed 1485 kg with 64 l and no driver [M], 1459 kg [F] |
| Turning circle | 10.5 m [O] |
| Fuel | 64 l standard, 90 l optional [O]; tank in the nose, full 64 l = 48 kg |
| Wheels, tyres | 10J x 20 ET45 with 275/35 ZR20, 13J x 21 ET31 with 335/30 ZR21, centre lock [O] |

Free tyre radius 350 / 367 mm, static wheel-centre height 340 / 353 mm, sidewall 96 / 100 mm. Front tyre-to-arch gap only about 18 mm [P]: in bump the tyre disappears into the arch. Splitter 0.90 m ahead of the wheel centre: a 150 mm city kerb or a steep garage ramp (over about 6.5 deg) always hits it first.

### 2.2 Weight distribution
Published splits disagree: 992 GT3 RS 38.8 / 61.2 [F], 992 GT3 40.2 / 59.8 [M], 991.2 GT3 39.0 / 61.0 with full tank, no driver [M]. Porsche publishes none. Used 39.3 / 60.7, giving static wheel loads of 2949 N front and 4555 N rear.

### 2.3 Inertia method
22 lumped masses, each with its own spread (est.): engine with fluids 205 kg centred 0.26 m behind the rear axle, gearbox and differential 115 kg 0.26 m ahead of it, exhaust 30 kg 0.56 m behind it, fuel 56 kg 0.38 m behind the front axle, radiator 42 kg 0.45 m ahead of it, driver 80 kg 1.42 m behind it, wheels, shell in parts. Result with driver: Izz 2244, Iyy 1947, Ixx 472 kg m2 [C]. The 2200 used gives a dynamic index Izz/(m a b) of 1.00. NHTSA measurements of mid-engined cars for scale: Pontiac Fiero 1256 kg yaw 1619, pitch 1528, roll 375 (index 0.94); Toyota MR2 1071 kg 1457 / 1280 / 342 (index 1.03) [F].

**CG height** has no published figure that I found. The lump model gives 0.50 m, but its heights are guesses; 0.46 m is used because of the flat engine, dry sump and 1322 mm roof. It matters little: from 0.44 to 0.50 m lateral g changes by under 1.5 %, 0 to 100 km/h by 0.03 s, braking by under 1 m; only roll (1.25 to 1.45 deg/g) and the inner front wheel load (429 to 114 N at 82 km/h) move [C].

### 2.4 Unsprung parts, kg per corner
| | Front | Rear | Source |
|---|---|---|---|
| Tyre Cup 2 R N0 | 11.3 | 14.1 | [F] retailer |
| Forged aluminium wheel (magnesium saves 8 kg per car [O]) | 10.0 | 12.5 | [F] |
| Iron disc + bell 408x36 / 380x30 (PCCB about half) | 9.0 | 7.5 | (est.) |
| Caliper, upright, hub, share of links, half shaft | 17.7 | 21.9 | (est.) |

## 3. Suspension
Double wishbone front, multi-link rear, ball joints throughout [O]; ZF CDC adaptive dampers on the 992 GT3 [M].

### 3.1 Springs, bars, dampers
| Quantity | Front | Rear | Source |
|---|---|---|---|
| Spring, OEM RS, progressive | 140 to 160 N/mm | 182 to 215 N/mm | [F] supplier; another report 150 / 240 |
| Spring, 992 GT3 / GT3 Cup race car | 100 / 260 N/mm | 160 / 300 N/mm | [M], [F] |
| Motion ratio spring to wheel | 0.84 | 0.83 | (est.) |
| **Wheel rate used** | **106 N/mm** | **138 N/mm** | [C] |
| Ride frequency, spring only / with tyre | 3.26 / 2.79 Hz | 2.93 / 2.47 Hz | [C] |
| Wheel hop | 14.5 Hz | 14.7 Hz | [C] |
| Damping ratio bump / rebound, low speed | 0.48 / 0.82 | 0.48 / 0.80 | [C] |
| Roll stiffness, spring+bar (bar part) | 3617 (1159) Nm/deg | 3538 (524) Nm/deg | [C] |
| Share of load transfer at the limit | 47 % | 53 % | [C] |

* Typical range for GT3-class cars, for retuning (est.): wheel rate 60 to 230 N/mm, bar 15 to 58 N/mm at the wheel, low-speed damping 4000 to 15 000 Ns/m, camber -1.5 to -4 deg.
* Body roll 1.32 deg/g in total (0.73 suspension, rest tyres), brake dive 0.6 deg/g, squat 0.55 deg at 0.9 g [C]. A car that visibly leans 4 deg is wrong.
* PASM (est.): damper slopes x 0.75 Normal, x 1.0 Sport, x 1.2 Track; driver clicks -4 to +4 for bump and rebound per axle [O] at 7 % per click.
* Travel from static: bump 45 mm free then stop, 75 mm in total; rebound 60 to 70 mm (est.).

### 3.2 Alignment
| | Camber | Toe | Source |
|---|---|---|---|
| Delivered | -1.4 to -1.6 deg all round | near zero front, small toe-in rear | [F] |
| Factory track sheet | -2 deg 45 min all round | front total +0 deg 02 min, rear +0 deg 10 min per wheel, ride height -3 mm | [F] quoting Porsche |
| Caster | 9 to 9.7 deg | gives about 30 mm mechanical trail (est.) | [F] |

### 3.3 Road roughness check (quarter car) [C]
Body acceleration rms at the front corner on ISO 8608 roads, Gd(0.1 cycles/m):

| Class | 50 km/h | 100 km/h | 200 km/h |
|---|---|---|---|
| A, 16e-6 m3 | 0.09 g | 0.12 g | 0.17 g |
| B, 64e-6 m3 | 0.17 g | 0.24 g | 0.33 g |
| C, 256e-6 m3 | 0.32 g | 0.47 g, wheel airborne 2 % of the time | 0.64 g, airborne 9 % |

The real car is brutal on class C city asphalt. For the game feed class A into physics on expressways and resurfaced arterials, A to B on ordinary streets, and class C only in short patches (utility cuts, streetcar slabs). Low-pass the profile with the contact patch: 60 to 80 mm long, 255 / 315 mm wide.

## 4. Steering and rear-axle steering
* Ratio 14.1:1 at centre, variable; wheel diameter 360 mm [O]. Average about 13.2:1, 2.4 turns lock to lock (est.). Animate the steering wheel as mean road-wheel angle x 14.1, clamped at +-430 deg.
* Maximum road-wheel angle from the 10.5 m circle with 2 deg opposite rear steer: inner 38 to 39 deg, outer 27 to 28 deg, mean 32 deg [C].
* Rear axle: up to 2.0 deg opposite below about 50 km/h, up to 2.0 deg same direction above 80 km/h, blended between [O]. The map itself is unpublished. Used and validated:

```
k(v): v<50 km/h: -0.10 ; 50..80: linear to +0.10 ; 80..200: linear to +0.15 ; >200: +0.15
delta_rear = clamp(k * delta_front_mean, -2 deg, +2 deg)      then first-order lag 60 to 80 ms (est.)
```
* Step response [C] (road-wheel step in 60 ms): yaw rate 90 % after 0.15 s at 60, 0.19 s at 100 and 160, 0.18 s at 200 km/h, overshoot 1.02 / 1.02 / 1.09 / 1.18; lateral g 90 % after 0.21 / 0.31 / 0.38 / 0.39 s. Rear steer lowers yaw gain 11 to 14 % and sideslip by 25 to 35 % from 100 km/h up.
* Road-wheel angle per g [C]: 5.4 deg at 60, 3.8 at 80, 2.7 at 100, 1.0 at 200 km/h. Understeer gradient 0.4 to 0.65 deg/g from tyres alone; add front compliance 0.10 deg per kN of axle side force for a realistic 1.2 deg/g (est.).
* Steering torque signal (est.): Mz = -Fy (t_p + t_m), t_m = 0.030 m, t_p = 0.034 sqrt(Fz/4000) cos2(90 deg x min(|alpha|/8.5 deg, 1)). It peaks near 4 to 5 deg slip and falls before the grip limit: that drop is the understeer warning.

## 5. Tyres
Michelin Pilot Sport Cup 2 R N0 (published lap times) = the set below. For the plain Cup 2 multiply dry lambda by 0.95 and wet lambda by 1.08 (est.). Warm pressure 2.0 bar [M].

### 5.1 Equations
```
d   = (Fz - Fz0) / Fz0
mux = lambda * max(PDX1 + PDX2 d, 0.3)          muy = lambda * max(PDY1 + PDY2 d, 0.3)
Kx  = lK * PKX1 * Fz                            Ky  = lK * PKY1 Fz0 sin(2 atan(Fz / (PKY2 Fz0)))
Dx  = mux Fz ; Cx = PCX ; Bx = Kx/(Cx Dx)       Dy  = muy Fz ; Cy = PCY ; By = Ky/(Cy Dy)
Ex  = PEX                                       Ey  = min(PEY1 + PEY2 d, 0.95)
F(s)= D sin( C atan( B s - E (B s - atan(B s)) ) )
longitudinal s = kappa' = relaxed (omega R - Vx)/|Vx|
lateral      s = atan(tan_alpha') + 0.12 gamma ;  tan_alpha = -Vy/|Vx| in wheel axes, so +alpha gives +Fy (left)
gamma = side * camber_static - phi * (1 - camber_recovered)     radians, side = +1 left wheels, -1 right wheels
```
`lambda` = surface grip factor (5.6), `lK` = stiffness factor. Slip angles in radians.

### 5.2 Coefficients (all est., fitted so the whole car meets section 9; "game" variant in 12.2)
| | Fz0 | PCX | PDX1 | PDX2 | PEX | PKX1 | PCY | PDY1 | PDY2 | PEY1 | PEY2 | PKY1 | PKY2 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Front 275/35 R20 | 4000 | 1.50 | 1.45 | -0.15 | 0 | 36 | 1.38 | 1.47 | -0.16 | -1.0 | -0.2 | 34 | 2.40 |
| Rear 335/30 R21 | 5500 | 1.50 | 1.45 | -0.15 | 0 | 36 | 1.38 | 1.45 | -0.16 | -1.0 | -0.2 | 40 | 2.30 |

### 5.3 B, C, D, E versus load at lambda = 1
Cx = 1.50, Ex = 0, Cy = 1.38 at every load. sigma = relaxation length.

| Fz N | Bx | Dx | Kx N/unit | kappa peak | By | Dy | Ey | Ky N/rad | Ky N/deg | alpha peak deg | sigma_y / sigma_x m |
|---|---|---|---|---|---|---|---|---|---|---|---|
| **Front** 1000 | 15.36 | 1562 | 36000 | 0.113 | 12.77 | 1590 | -0.85 | 28029 | 489 | 7.4 | 0.11 / 0.07 |
| 3000 | 16.13 | 4462 | 108000 | 0.107 | 12.39 | 4530 | -0.95 | 77438 | 1352 | 7.4 | 0.30 / 0.22 |
| 4000 | 16.55 | 5800 | 144000 | 0.105 | 11.90 | 5880 | -1.00 | 96568 | 1685 | 7.6 | 0.37 / 0.30 |
| 6000 | 17.45 | 8250 | 216000 | 0.099 | 10.62 | 8340 | -1.10 | 122247 | 2134 | 8.4 | 0.47 / 0.45 |
| 8000 | 18.46 | 10400 | 288000 | 0.094 | 9.25 | 10480 | -1.20 | 133770 | 2335 | 9.4 | 0.51 / 0.60 |
| **Rear** 1500 | 15.39 | 2339 | 54000 | 0.113 | 15.87 | 2350 | -0.85 | 51450 | 898 | 5.9 | 0.16 / 0.10 |
| 3000 | 15.81 | 4555 | 108000 | 0.110 | 15.67 | 4568 | -0.91 | 98792 | 1724 | 5.9 | 0.31 / 0.19 |
| 4500 | 16.25 | 6648 | 162000 | 0.107 | 15.13 | 6656 | -0.96 | 138940 | 2425 | 6.1 | 0.43 / 0.29 |
| 5500 | 16.55 | 7975 | 198000 | 0.105 | 14.62 | 7975 | -1.00 | 160890 | 2808 | 6.2 | 0.50 / 0.35 |
| 9000 | 17.72 | 12191 | 324000 | 0.098 | 12.41 | 12134 | -1.13 | 207840 | 3627 | 7.1 | 0.65 / 0.58 |
| 12000 | 18.86 | 15273 | 432000 | 0.092 | 10.52 | 15131 | -1.24 | 219694 | 3834 | 8.2 | 0.69 / 0.77 |

Beyond the peak the force falls to 0.81 of peak at kappa 0.6 and 0.87 at 40 deg slip. Load sensitivity: friction drops 0.037 to 0.040 per +1000 N front, 0.027 to 0.029 rear.

### 5.4 Combined slip: two versions, within a few percent of each other up to kappa 1.5 and 35 deg [C]
**A. Normalised slip (recommended: simpler, never leaves the ellipse, force opposes the slip direction).**
```
sx = kappa/kappa_pk(Fz) ; sy = tan(alpha)/tan(alpha_pk(Fz)) ; s = hypot(sx, sy)      (s=0 -> no force)
Fx = Fx0(s * kappa_pk) * sx/s ;  Fy = Fy0(atan(s * tan(alpha_pk))) * sy/s
```
Tabulate kappa_pk and alpha_pk from 5.3. With lambda < 1 and unchanged stiffness both peaks scale with lambda. `s` also drives squeal, smoke, skid marks and rumble: 1.0 = grip limit.

**B. MF weighting.** Clamp both G at 0 from below.
```
Gx = cos(RCX atan( RBX1 cos(atan(RBX2 kappa)) alpha )) ; Fx = Fx0 Gx     front 14.9 17.9 1.07   rear 18.7 18.1 1.06   (RBX1 RBX2 RCX)
Gy = cos(RCY atan( RBY1 cos(atan(RBY2 alpha)) kappa )) ; Fy = Fy0 Gy     front 17.8 12.7 1.05   rear 17.8 15.9 1.05   (RBY1 RBY2 RCY)
```

### 5.5 Relaxation, low speed, temperature
* sigma_y = max(Ky/k_ty, 0.08), sigma_x = max(Kx/k_tx, 0.05); carcass k_ty 260 / 320 kN/m, k_tx 480 / 560 kN/m front / rear (est.).
* Backward Euler, unconditionally stable: `kappa' = (kappa' + dt (omega R - Vx)/sigma_x) / (1 + dt |Vx|/sigma_x)`, same for `tan_alpha'` with `-Vy/sigma_y`. Clamp kappa' to +-1.5, tan_alpha' to +-3.
* Below 3 m/s add slip damping 1500 Ns/m on both axes, fading out linearly at 3 m/s; without it a parked car rings on its carcass springs.
* Temperature (optional, est.): lambda x 0.80 at 10 C tread, 0.88 at 20 C, 0.95 at 45 C, 1.00 from 70 to 100 C, 0.93 at 125 C. For the game start warm.

### 5.6 Surface factors, multiply on top of 5.2
lambda = 1 is a warm Cup 2 R on clean track asphalt. City asphalt at 0.90 reproduces the US road-surface tests (section 9). All (est.), scaled from published friction tables [F] (ordinary tyres: dry asphalt 0.80 to 0.90, wet 0.50 to 0.70, gravel 0.60, dry earth 0.68, packed snow 0.20, ice 0.10).

| Surface | lambda dry | lambda wet, 0.2 mm film | lK | extra rolling resistance | Notes |
|---|---|---|---|---|---|
| Track asphalt | 1.00 | 0.65 | 1.0 | 0 | |
| City asphalt, expressway | **0.90** | 0.58 | 1.0 | 0.001 | default for the map |
| Polished asphalt before stop lines | 0.84 | 0.50 | 1.0 | 0.001 | last 15 m |
| Concrete (streetcar slabs, bridge decks) | 0.92 | 0.65 | 1.0 | 0.002 | joints every 5 to 6 m (est.) |
| Steel streetcar rail | 0.55 | 0.22 | 1.0 | 0 | area-weighted, see below |
| Painted line, thermoplastic | 0.82 | 0.42 | 1.0 | 0 | |
| Manhole, steel plate | 0.60 | 0.25 | 1.0 | 0 | |
| Brick, stone sett | 0.76 | 0.46 | 0.95 | 0.004 | |
| Grass | 0.38 | 0.20 | 0.45 | 0.06 | |
| Loose gravel | 0.48 | 0.42 | 0.35 | 0.04 | use C = 1.0: no peak, plateau |
| Packed dirt | 0.55 | 0.32 | 0.6 | 0.03 | |
| Beach sand | 0.35 | 0.38 | 0.3 | 0.20 | |
| Packed snow, this summer tyre | 0.17 | 0.18 slush | 0.5 | 0.03 | give a winter tyre 0.32 if snow must be drivable |
| Ice | 0.07 | 0.04 | 0.6 | 0 | |

* **Rails are a mix, not a surface swap.** TTC gauge is 1495 mm [F]; this car's tracks are 1630 / 1582 mm with 255 / 315 mm wide contact, so all four tyres can sit on the two rail heads at once. A 60 mm rail head covers 23 % of the front and 19 % of the rear contact width: driving along the tracks gives about 0.84 dry and 0.55 wet instead of 0.92 and 0.65 [C]. Add a 2 to 4 mm vertical step and a 150 to 300 N lateral impulse when a tyre edge crosses the flange groove at under 10 deg (est.).
* **Water depth and speed.** The wet column holds at 50 km/h. Factor relative to dry at 50 / 90 / 130 km/h, set between Bosch new and worn tyre data [F] because the Cup 2 R has very little void: film 0.2 mm 0.65 / 0.55 / 0.45; heavy rain 1 mm 0.50 / 0.28 / 0.15; puddle over 2 mm 0.40 / 0.04 / 0. Rolling hydroplaning speed 6.36 sqrt(p in kPa) = 90 km/h at 2.0 bar; start fading at 75 to 80 km/h for tyres this wide.

## 6. Powertrain
3996 cc flat six, 102.0 x 81.5 mm, 13.3:1, direct injection, VarioCam on both cams, rigid rockers, six individual throttle bodies behind a variable resonance intake with two switchable valves, dry sump. 386 kW (525 PS) at 8500, 465 Nm at 6300, maximum 9000 rpm [O].

### 6.1 Torque and power at the crank
Peaks official; middle shaped to dyno descriptions (flat 3000 to 4400, step up to 5200 rpm) [M]; rest (est.). "Closed" = closed-throttle engine braking (est.).

| rpm | WOT Nm | kW | closed Nm | | rpm | WOT Nm | kW | closed Nm |
|---|---|---|---|---|---|---|---|---|
| 500 | 180 | 9 | -30 | | 5000 | 430 | 225 | -65 |
| 1000 | 262 | 27 | -38 | | 5500 | 452 | 260 | -69 |
| 1500 | 300 | 47 | -41 | | 6000 | 463 | 291 | -74 |
| 2000 | 325 | 68 | -44 | | 6300 | 465 | 307 | -77 |
| 2500 | 342 | 90 | -47 | | 6500 | 464.5 | 316 | -79 |
| 3000 | 356 | 112 | -50 | | 7000 | 461 | 338 | -84 |
| 3500 | 350 | 128 | -53 | | 7500 | 455 | 357 | -89 |
| 4000 | 358 | 150 | -57 | | 8000 | 446 | 374 | -95 |
| 4500 | 392 | 185 | -61 | | 8500 | 433.7 | 386 | -101 |
| | | | | | 9000 | 398, then cut | 375 | -107 |

* T(rpm, t) = closed + (WOT - closed) x (1 - (1 - t)^(1 + 2.2 (1 - rpm/9000))): at low rpm half pedal already gives most of the torque (est.). Pedal to torque lag 40 to 60 ms.
* Idle 850 rpm, cold 1500 to 1800 falling over 40 s, wander +-15 rpm; creep in D about 7 km/h with 40 to 60 Nm clutch torque (est.).
* Limiter: full cut at 9000, resume at 8900, a 12 to 15 Hz stutter (est.). Free rev idle to 9000 in about 0.65 s, fall 9000 to 2000 in about 1.6 s (est.). Overrun fuel cut above about 1200 rpm.

### 6.2 Gears: km/h at 9000 rpm = 283.0 / ratio [C]
| Gear | Ratio [O] | x 4.27 | km/h at 9000 | km/h per 1000 rpm | rpm after upshift from 9000 | Equivalent rotating mass kg | rpm at 50 / 100 km/h |
|---|---|---|---|---|---|---|---|
| 1 | 3.75 | 16.01 | 75.5 | 8.4 | | 395 | 5960 / - |
| 2 | 2.38 | 10.16 | 118.9 | 13.2 | 5712 | 202 | 3780 / 7570 |
| 3 | 1.72 | 7.34 | 164.6 | 18.3 | 6504 | 140 | 2730 / 5470 |
| 4 | 1.34 | 5.72 | 211 | 23.5 | 7011 | 113 | 2130 / 4260 |
| 5 | 1.11 | 4.74 | 255 | 28.3 | 7455 | 100 | 1760 / 3530 |
| 6 | 0.96 | 4.10 | 295 | 32.8 | 7784 | 93 | 1530 / 3050 |
| 7 | 0.84 | 3.59 | 337 | 37.4 | 7875 | 88 | 1340 / 2670 |
| R | 3.42 | 14.60 | 83, limit to 40 | | | | |

* **Shift every gear at 8900 to 9000 rpm** at full throttle: the next gear always gives less wheel thrust [C].
* First gear: 1.13 g traction-limited to about 45 km/h, then torque-limited, 0.93 falling to 0.86 g at 70 km/h [C].
* 2nd gear still pulls at 100 km/h (7600 rpm); city speeds never need more than 3rd. Roll-on 80 to 120 km/h: 3.8 s in 4th, 5.1 s in 5th, 6.1 s in 6th [C].

### 6.3 PDK shift model
Porsche says only "milliseconds". 991 GT3 reported at 95 ms [M]; use 100 ms total. Phases below (est.).

| Phase | Upshift under power | Downshift |
|---|---|---|
| 0 to 30 ms | ignition retard; outgoing clutch still carries about 75 % of wheel torque | open clutch, blip throttle to 40 to 60 % |
| 30 to 70 ms | clutches cross over; pulling the engine down 344 rad/s in 80 ms frees 690 Nm of inertia torque, so cut the engine | engine revs to target x (new ratio / old ratio), overshoot 100 to 200 rpm |
| 70 to 100 ms | torque back to 100 %, 5 to 10 % overshoot for 30 ms = the kick in the back | incoming clutch closes; 120 to 180 ms total |

* Drive never reaches zero on upshifts [O]. Validated profile: 75 % of the new gear's wheel torque for the first 50 ms, 100 % for the second 50 ms.
* Automatic upshift rpm (est.): Normal 1800 + 7100 t^1.6, Sport 3500 + 5400 t, Track 5000 + 3950 t (t = throttle). Kick-down to the lowest gear staying below 8400 rpm. Braking harder than 0.5 g: downshift whenever the next gear lands below 8000 rpm. Refuse anything above 9000.
* Clutch capacity 650 to 700 Nm (est.); treat as locked when speeds match within 5 rad/s.

### 6.4 Launch, traction, differential
* Launch control: brake + full throttle, engine held at 6000 rpm (est.), clutch slips until about 48 km/h, rear slip target 0.10. Gives 3.18 s to 100 km/h [C].
* Traction control: multi-stage [O]; use 7 steps with slip target 0.06 (safest) to 0.16, times lambda (est.); torque factor = clamp(1 - 8 (kappa - target), 0, 1).
* Differential: electronic, fully variable with PTV Plus; push and pull lock adjustable -4 to +4 [O]. The manual GT3's mechanical unit is 30 % drive / 37 % coast [O].

```
Tmax  = 80 + (Tin >= 0 ? 0.35 : 0.45) * |Tin|                     Nm at the axle; +-0.06 per click (est.)
Tlock = clamp(400 * (w_left - w_right), -Tmax, Tmax) ; T_left = Tin/2 - Tlock/2 ; T_right = Tin/2 + Tlock/2
```

### 6.5 Coasting deceleration in g, closed throttle (wheel torque = closed-throttle Nm x total ratio / 0.95) [C]
| Gear | 30 | 50 | 80 | 100 | 150 | 200 km/h |
|---|---|---|---|---|---|---|
| 1 | 0.146 | 0.199 | | | | |
| 2 | 0.093 | 0.114 | 0.157 | 0.194 | | |
| 3 | 0.068 | 0.081 | 0.106 | 0.127 | 0.197 | |
| 4 | 0.054 | 0.064 | 0.082 | 0.098 | 0.150 | 0.220 |
| 5 | 0.046 | 0.054 | 0.070 | 0.084 | 0.129 | 0.189 |
| Neutral | | 0.018 | | 0.039 | | 0.123 |

## 7. Brakes and electronics
* Iron discs 408 x 36 mm six-piston front, 380 x 30 mm four-piston rear; PCCB 410 / 390 mm [O].
* ABS slip controller, validated at 500 Hz: demand ramps in over 0.12 s; target slip 0.095 front, 0.085 rear (scale with lambda^0.8 on slippery roads); below target raise torque at 20 000 Nm/s x min(1, 0.15 + 12 x remaining slip); above target release at 40 000 Nm/s x min(1, 0.3 + 20 x excess). Use raw wheel slip, not the relaxed one. Smoother than real ABS: fake the 12 to 16 Hz pedal pulse for haptics and sound.
* Stability control (est.): act when |yaw rate - reference| > 0.08 rad/s and |beta| above Normal 4 deg, Sport 8 deg, Track 14 deg. Oversteer: brake the outer front up to 60 % of lock-up torque. Understeer: brake the inner rear, cut engine torque 30 %.
* PTV: inner rear brake 300 to 600 Nm for 0.2 to 0.4 s at turn-in below 120 km/h (est.).
* ESC and TC are separate, multi-stage and fully switchable [O]. Four rotary knobs on the steering wheel [P]: left PASM (red ring) above PTV+ (blue), right DRIVE MODE (white) above ESC/TC (yellow), plus a DRS button [O].
* The handbrake is a game function (the car has an electric parking brake): 2600 Nm per rear wheel with the clutch open locks the rears.

## 8. Aerodynamics
### 8.1 Facts and loads
* Cd 0.39, frontal area 2.21 m2, CdA 0.862 m2 in the low-drag setting [O].
* High setting: 409 kg at 200 km/h, 860 kg at 285 km/h [O]; 406 kg at 200 measured [M]. So ClA 2.16 rising to 2.24 m2 [C]; 3 times a standard GT3, twice the 991.2 RS [O].
* Split about 30 front / 70 rear [F]; Porsche says only that balance is maintained under braking. DRS cuts drag by almost 30 % [O], baseline not stated; CdA_HIGH = 1.17 follows (est.).
* Apply downforce at the axles and drag at road level: the front/rear split already contains the pitching moment of the drag. Table values use the constant coefficients of section 1; the official 860 kg needs the ride-height term of 8.3.

| | 100 km/h | 200 km/h | 285 km/h |
|---|---|---|---|
| Downforce LOW, front / rear kg (est.) | 10 / 25 | 42 / 100 | 85 / 204 |
| Downforce HIGH, front / rear kg | 31 / 72 | 124 / 289 | 252 / 587 |
| Drag LOW / HIGH / BRAKE N | 400 / 543 / 581 | 1602 / 2174 / 2323 | 3252 / 4414 / 4716 |
| Body drop at the axles in HIGH, front / rear mm | 2 / 4 | 8 / 14 | 16 / 29 |

### 8.2 Wing logic
| State | Condition | Position |
|---|---|---|
| LOW | default [O] | flat; this is what a city drive looks like |
| HIGH | driver selects the high-downforce level [O] | steep, trimmed with speed so as not to overload the tyres |
| DRS open (values of LOW) | only inside the high-downforce level: v > 100 km/h and throttle > 95 % [O], rpm > 5500, lateral < 0.9 g [M]; or button | flat |
| BRAKE | hard braking from high speed [O]; use v > 100 km/h and decel > 0.8 g (est.) | maximum |

Front flaps electric, rear upper element hydraulic [O]; front swings more than 80 deg in 0.3 s [O], rear reported below 0.7 s [M]. Model as a rate limit: 0.3 s full stroke to closed, 0.5 s to open. Brake or a second press closes DRS [O].

### 8.3 Second-order effects (est.)
* Ride height: ClA_f = 0.626 (1 + 0.006 x front drop mm), ClA_r = 1.462 (1 + 0.002 x rear drop mm) with the drops of 8.1. This reproduces the official 409 and 860 kg pair [C].
* Pitch: 1 deg nose down moves about 4 % of downforce forward; hence the car's anti-dive geometry.
* Yaw: downforce x cos2(beta), side force 0.5 rho v2 x 2.4 m2 x sin(beta) acting 0.25 m ahead of the CG.
* Slipstream: drag x 0.80 at 1 car length, 0.90 at 3, 1.0 beyond 8; front downforce x 0.75 at 1 length.
* If DRS fails to open the car tops out near 270 instead of 296 km/h [C].

## 9. Validation targets
Reference sim: section 1, lambda = 1, warm tyres, flat road.

| Test | Real car | Reference sim | Accept |
|---|---|---|---|
| 0 to 100 km/h | 3.2 s [O] | 3.18 | 3.1 to 3.3 |
| 0 to 160 | 6.9 s [O] | 6.84 | 6.7 to 7.1 |
| 0 to 200 | 10.6 s [O], 10.8 [M] | 10.69 | 10.4 to 11.0 |
| 0 to 250 | 18.3 s [F] | 18.8 | 17.8 to 19.3 |
| 0 to 300 | **not reachable** (0 to 280 about 30 s) | 29.8 to 280 | |
| Quarter mile from standstill | 10.9 s at 204 km/h plus 0.2 s US roll-out [F] | 11.13 at 203.9 | 11.0 to 11.3 |
| Top speed | 296 km/h in 7th [O] | 295.7 at 7950 rpm | 293 to 299 |
| 100 to 0 km/h | 28.2 m [M] | 27.8 m, peak 1.58 g | 27.5 to 29.5 |
| 200 to 0 | 97.0 m, 3.5 s, peak over 1.95 g [M] | 97.1 m, 3.6 s, peak 1.88 g | 94 to 101 |
| 200 to 0, wings kept flat | | 104.5 m | airbrake is worth 7 m |
| 100 mph to 0, US | 71.9 and 76.5 m [F] | 72.3 at lambda 0.90, 73.6 at 0.88 | |
| 300 ft skidpad, US | 1.16 and 1.18 g [F] | 1.15 at 0.88, 1.18 at 0.90 | |
| Steady lateral 100 km/h, HIGH / LOW | | 1.36 / 1.32 g | +-0.05 |
| Steady lateral 200 km/h, HIGH / LOW | 1.95 g peak in a fast bend [M] | 1.61 / 1.46 g | +-0.06 |
| Steady lateral 285 km/h, HIGH / LOW | | 1.88 / 1.55 g | +-0.08 |

Nordschleife: 6:44.848 on 20.6 km = 6:49.328 on 20.832 km, 183.2 km/h average, Bergmeister, 5 Oct 2022, Cup 2 R [O]; sport auto 6:54.99 [M]; with Manthey kit 6:45.389 on 20.832 km [O]. Not simulated.

Standing start, LOW aero [C]; upshifts at 72, 115, 161, 207, 250, 290 km/h:

| km/h | 30 | 50 | 80 | 100 | 120 | 160 | 200 | 240 | 270 | 290 |
|---|---|---|---|---|---|---|---|---|---|---|
| s | 0.76 | 1.27 | 2.30 | 3.18 | 4.20 | 6.84 | 10.7 | 16.7 | 25.1 | 38.6 |
| m | 3 | 9 | 28 | 50 | 81 | 184 | 377 | 748 | 1349 | 2403 |

At 1.29 g steady (82 km/h) the wheel loads are FL 323, FR 5579, RL 1747, RR 7592 N: the inner front nearly lifts, which is right for this car. Limit slip angles 7 to 8 deg front, 3 to 5 deg rear: safe understeer.

Grip scaling, for wet and snow tuning [C]:

| lambda | 0 to 100 s | 100 to 0 m | 50 to 0 m | lateral at 80 km/h, g |
|---|---|---|---|---|
| 1.0 | 3.18 | 27.8 | 7.6 | 1.29 |
| 0.9 | 3.47 | 30.4 | 8.2 | 1.17 |
| 0.6 | 5.2 | 44 | 12.0 | 0.83 |
| 0.4 | 9.0 | 65 | 17.5 | 0.57 |
| 0.25 | 16 | 100 | 27 | 0.35 |
| 0.12 | 44 | 190 | 54 | 0.17 |

On city asphalt (0.90) the launch therefore takes 3.5 s. US testers launched harder than their cornering grip suggests, so if the official 3.2 s should hold on every street, multiply the rear PDX1 by 1.10 there (est.).

Flat corner speed in km/h by path radius, LOW aero [C] (expressway ramps feel absurdly easy, intersections do not):

| Radius m | 8 | 12 | 20 | 30 | 50 | 80 | 120 | 200 | 300 |
|---|---|---|---|---|---|---|---|---|---|
| lambda 0.9 | 33 | 41 | 54 | 66 | 86 | 111 | 138 | 182 | 229 |
| lambda 0.6 | 27 | 34 | 45 | 56 | 72 | 92 | 113 | 149 | 186 |
| lambda 0.2 | 16 | 20 | 26 | 32 | 42 | 53 | 65 | 84 | 105 |

## 10. Integration notes
1. Input and assists at 240 Hz, dynamics in 4 substeps (960 Hz), semi-implicit Euler. The same manoeuvre at 1920, 960, 480 and 240 Hz gave peak sideslip 6.5 to 6.7 deg and equal g [C]: 240 Hz alone is stable if relaxation is implicit; substeps are for kerbs and ABS.
2. Explicit relaxation blows up when dt |V| / sigma > 2: at 80 m/s and sigma 0.10 m that is any dt above 2.5 ms.
3. With the clutch locked add engine inertia to each driven wheel: 0.5 x 0.16 x (gear x 4.27)^2. In 1st gear that alone equals 323 kg of car mass.
4. Brakes act as friction: they may stop a wheel within a step but never reverse it.
5. Link force at each corner, **up on the body and equally down on the wheel**: V = -side x (Fy - m_unsprung x ay) x h_rc / (track/2) + anti term, side = +1 left, -1 right; anti term front -Fx x 0.15, rear Fx x 0.20 under braking or Fx x 0.14 under power. Without it roll response is late and dive too large.
6. Tyre vertical force from a wheel-centre spring against the filtered ground height, Fz = 0 when airborne. Stiffen sharply after about 60 mm deflection (rim).
7. The rear engine leaves little margin. With flat wings at 200 km/h and no assists, +2 % front grip, or bars at 15 / 22 instead of 25 / 12 N/mm, made the reference car spin when steering was increased past the limit; from 250 km/h upwards it spins past the limit anyway [C]. Keep the front share of load transfer at 47 % or higher and keep yaw assist on by default (12.4).
8. Order per substep: hardpoint kinematics, spring/bar/damper, tyre Fz, contact velocities, relaxation, tyre forces, wheel spin with drive and brake, sum on body, integrate.

## 11. Sound
### 11.1 Frequencies
One firing every 120 deg of crank; order k has frequency k x rpm / 60. Firing order 1-6-2-4-3-5 (cylinders 1 to 3 left bank, 4 to 6 right) alternates banks L R L R L R, so each bank alone fires every 240 deg and its manifold rings at order 1.5 and multiples.

| rpm | 0.5 | 1 | 1.5 | **3** | 4.5 | 6 | 9 | 12 | ms between firings |
|---|---|---|---|---|---|---|---|---|---|
| 850 | 7 | 14 | 21 | **43** | 64 | 85 | 128 | 170 | 23.5 |
| 2000 | 17 | 33 | 50 | **100** | 150 | 200 | 300 | 400 | 10.0 |
| 3000 | 25 | 50 | 75 | **150** | 225 | 300 | 450 | 600 | 6.67 |
| 4500 | 38 | 75 | 113 | **225** | 338 | 450 | 675 | 900 | 4.44 |
| 6000 | 50 | 100 | 150 | **300** | 450 | 600 | 900 | 1200 | 3.33 |
| 7500 | 63 | 125 | 188 | **375** | 563 | 750 | 1125 | 1500 | 2.67 |
| 9000 | 75 | 150 | 225 | **450** | 675 | 900 | 1350 | 1800 | 2.22 |

* Orders 3, 6, 9, 12 = the note and its harmonics; both banks add.
* Orders 1.5, 4.5, 7.5 = the flat-six howl. They cancel if the banks are mixed equally: keep the banks separate and unequal.
* Orders 0.5, 1, 2, 2.5 = cylinder differences, 18 to 30 dB down (est.). More than that sounds like a misfire or a flat four.

### 11.2 Character by speed (est. unless marked)
| Range | Character |
|---|---|
| Idle 850 | dry, uneven, mechanical; 40 to 400 Hz burble, valve tick as loud as the exhaust. 62 to 65 dBA at 7.5 m |
| 1500 to 3000 | flaps closed, dull; intake resonance at part throttle [F] |
| 3000 to 4000 | order 3 at 150 to 200 Hz, torque dip, hollow |
| 4000 to 5000 | **exhaust flaps open**, from about 4000 to fully open by 5000 rpm at full throttle [F] (991.2: at 4000, or 3000 with the sport button [F]): level +6 to 9 dB, brightness doubles. The most recognisable event |
| 5000 to 7000 | intake honk joins, order 1.5 + 4.5 growl; 991 airbox resonance 4500 to 6000 rpm [F] |
| 7000 to 9000 | hard scream: order 3 at 350 to 450 Hz, strong order 6 at 700 to 900 Hz, valve-train hash 3 to 8 kHz. 104 to 106 dBA at 7.5 m |
| Overrun | exhaust 18 to 24 dB down, order 1.5 stronger than 3, crackle for about 1 s, gear whine exposed |

Cabin: owner meters read about 74 dB at 110 km/h cruise and 98 dB near the limiter [F]. Intake noise dominates in the cabin because the engine breathes under the rear wing, just behind the glass [O]. European cars carry two particulate filters [O], which soften top end and crackle; North American cars are widely reported to have none (not verified), so give a Toronto car +2 to 3 dB above 1 kHz.

### 11.3 Synthesis recipe (this exact code was run and measured)
Pulse-excited waveguide per cylinder: pulses defined in crank degrees drive comb filters whose delays are pipe lengths in metres. Order lines sweep with rpm while resonances stay put, which is what makes it sound like an engine. Cost 1.5 to 3 % of one core at 48 kHz in plain JavaScript, so it fits an AudioWorklet.

```js
const TAU = 2 * Math.PI, gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(TAU * Math.random())
class Comb {                                        // y[n] = x[n] + g * LP(y[n - D]), fractional D
  constructor (D, g, a) { this.D = D; this.g = g; this.a = a; this.b = new Float32Array(1024); this.n = 0; this.s = 0 }
  tick (x) { const p = this.n - this.D + 1048576, m = Math.floor(p), f = p - m
    this.s += this.a * (this.b[m & 1023] * (1 - f) + this.b[(m + 1) & 1023] * f - this.s)
    const y = x + this.g * this.s; this.b[this.n & 1023] = y; this.n = (this.n + 1) & 0x7ffff; return y } }
export class Flat6 {
  constructor (fs) { this.fs = fs; this.ph = 0; const k = f => 1 - Math.exp(-TAU * f / fs), d = s => s * fs
    // cylinder       1     2     3     4     5     6
    this.fire  = [    0,  240,  480,  360,  600,  120 ]            // deg crank
    this.off   = [    0,  2.9, -2.4,  1.4, -1.9,  3.6 ]            // deg, unevenness
    this.gEx   = [ 1.00, 0.88, 1.10, 0.93, 1.07, 0.86 ]
    this.gIn   = [ 1.00, 0.94, 1.05, 0.58, 0.62, 0.56 ]            // one bank weaker: keeps order 1.5 alive
    this.prim  = [.94, 1, 1.06, .96, 1, 1.05].map(q => new Comb(d(2 * 0.50 * q / 660), -0.20, k(2300)))  // 0.50 m header, 660 m/s
    this.bank  = [1, 1.04].map(q => new Comb(d(2 * 1.00 * q / 590), -0.15, k(1500)))                     // catalyst pipe
    this.muf   = [.17, .24, .35, .47].map(L => new Comb(d(2 * L / 590), 0.50, 1))                        // silencer chambers
    this.tail  = new Comb(d(2 * 0.35 / 540), -0.20, k(5000))
    this.run   = new Comb(d(2 * 0.30 / 350), -0.30, k(3000))                                             // intake runner
    this.xl = new Float32Array(256); this.xr = new Float32Array(256); this.xd = Math.round(d(0.00125)); this.i = 0
    this.aM = k(1200); this.m1 = this.m2 = 0; this.hE = Math.exp(-TAU * 900 / fs); this.hI = Math.exp(-TAU * 500 / fs)
    this.eX = this.eY = this.iX = this.iY = this.n1 = this.n2 = 0; this.nA = k(5500); this.nB = k(900)
    const w = TAU * 150 / fs, al = Math.sin(w) / 6                 // airbox band-pass 150 Hz, Q 3
    this.B = { b: al / (1 + al), a1: 2 * Math.cos(w) / (1 + al), a2: (1 - al) / (1 + al), x1: 0, x2: 0, y1: 0, y2: 0 }
    this.jA = new Float64Array(6).fill(1); this.jT = new Float64Array(6); this.last = new Float64Array(6) }
  // load 0..1 = firing torque / WOT firing torque, negative = fuel cut. flap 0..1. returns [exhaust, intake]
  tick (rpm, load, flap) {
    const rn = rpm / 9000, L = Math.max(load, 0), cut = load < 0; this.ph = (this.ph + rpm * 6 / this.fs) % 720
    const e = Math.exp(-(rpm - 850) / 900), sT = 0.3 + 1.2 * e; let sA = 0.03 + 0.09 * e; if (L < 0.05) sA = Math.max(sA, 0.10)
    const Ab = cut ? -0.10 : (0.10 + 0.90 * L ** 0.8) * (0.55 + 0.45 * rn), Ad = 0.317 * (0.35 + 0.65 * L) * Math.sqrt(rn)
    let bL = 0, bR = 0, qi = 0, gate = 0
    for (let c = 0; c < 6; c++) {
      let th = this.ph - this.fire[c] - this.off[c] - this.jT[c]; th -= 720 * Math.floor(th / 720)
      if (th < this.last[c] - 360) { this.jA[c] = 1 + sA * gauss(); this.jT[c] = sT * gauss() }  // new cycle, new jitter
      this.last[c] = th; const te = th - 125; let q = 0             // exhaust opens 125 deg after firing TDC
      if (te > 0 && te < 260) { q = Ab * (te / 16) * Math.exp(1 - te / 16)                       // blow-down spike
        if (te > 35 && te < 235) q += Ad * Math.sin(Math.PI * (te - 35) / 200) ** 2 }            // piston push-out
      const y = this.prim[c].tick(q * this.gEx[c] * this.jA[c]); if (c < 3) bL += y; else bR += y
      const ti = th - 340                                           // intake pulse
      if (ti > 0 && ti < 120) { const s2 = Math.sin(Math.PI * ti / 120) ** 2
        const fe = 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, (120 - ti) / 16))                  // soft closing edge, stops aliasing
        qi -= fe * (0.5 * s2 + (ti / 75) * Math.exp(1 - ti / 75)) * this.gIn[c] * this.jA[c] * (cut ? 0.25 : 1); gate += s2 } }
    bL = this.bank[0].tick(bL); bR = this.bank[1].tick(bR)
    const w = this.i++ & 255, r = (w - this.xd) & 255; this.xl[w] = bL; this.xr[w] = bR
    const mix = (bL + 0.125 * this.xr[r]) + 0.40 * (bR + 0.125 * this.xl[r])                     // unequal banks
    let mu = 0; for (const m of this.muf) mu += 0.25 * m.tick(mix)
    this.m1 += this.aM * (mu - this.m1); this.m2 += this.aM * (this.m1 - this.m2)
    const t = this.tail.tick(0.61 * this.m2 + flap * 0.40 * mix)                                 // silenced + flap path
    this.eY = this.hE * (this.eY + t - this.eX); this.eX = t        // radiation: +6 dB/oct up to 900 Hz
    this.n1 += this.nA * (gauss() - this.n1); this.n2 += this.nB * (this.n1 - this.n2); const B = this.B
    const u = this.run.tick((qi + 0.12 * gate * (this.n1 - this.n2) * rn) * (0.10 + 0.90 * L ** 1.2))
    const b = B.b * (u - B.x2) + B.a1 * B.y1 - B.a2 * B.y2; B.x2 = B.x1; B.x1 = u; B.y2 = B.y1; B.y1 = b
    const z = u + b; this.iY = this.hI * (this.iY + z - this.iX); this.iX = z
    return [Math.tanh(1.4 * this.eY) / 1.4, this.iY] } }
```
Measured output, usable as a unit test (+-1 dB; orders relative to order 3, level relative to the 9000 rpm WOT exhaust) [C]:

| Source rpm, load, flap | 1.5 | 4.5 | 6 | 7.5 | 9 | 12 | 18 | level dBA | centroid Hz |
|---|---|---|---|---|---|---|---|---|---|
| ex 850, 0.08, 0 | -17 | -9 | -2 | -10 | -4 | -8 | -15 | -46 | 118 |
| ex 3000, 1, 0 | -17 | -9 | -5 | -12 | -10 | -16 | -20 | -17 | 252 |
| ex 4500, 1, 0.5 | -15 | -7 | -4 | -16 | -10 | -14 | -26 | -10 | 367 |
| ex 6000, 1, 1 | -14 | -7 | -7 | -17 | -10 | -15 | -25 | -5 | 463 |
| ex 9000, 1, 1 | -14 | -14 | -7 | -15 | -17 | -20 | -28 | 0 | 606 |
| ex 6000, 0.3, 0.5 | -15 | -7 | -7 | -17 | -10 | -16 | -26 | -14 | 444 |
| ex 8000, cut, 0.5 | +3 | -11 | -5 | -11 | -10 | -14 | -26 | -24 | 388 |
| in 3000, 1 | -16 | -27 | -8 | -28 | -15 | -19 | -22 | -1 | 225 |
| in 6000, 1 | -6 | -30 | -13 | -29 | -12 | -20 | -28 | +6 | 392 |
| in 9000, 1 | -3 | -26 | -5 | -29 | -10 | -17 | -24 | +8 | 685 |

The order balance itself is my design target (est.); I found no published spectrum of this car, and nobody has listened to this output yet. Aliasing below -50 dB without oversampling. Peaks: exhaust 0.32, intake 0.95.

**Controls and mix (est.)**
* Flap = smoothstep(4000, 5000, rpm) x smoothstep(0.35, 0.8, throttle), minimum 0.5 in Sport and Track, slew 80 ms. Interpolate rpm linearly between physics ticks; no smoothing beyond 5 ms or shifts go soft.
* Exterior: exhaust x 2.2 + intake x 0.35. Cabin: exhaust x 0.9 through a 1.8 kHz low-pass, intake x 0.6 through 4 kHz, +4 dB at 90 to 140 Hz body boom.
* Emitters: twin centre tailpipes 1.0 m behind the rear axle, 0.29 m high, 93 mm outer diameter, 120 mm apart [P]; intake 0.6 m behind the axle, 0.92 m high [P]. Exhaust -8 dB towards the front above 1 kHz.
* Street canyon: one early reflection per facade, delay 2 d / 343 s (20 m wide street, car centred: 58 ms), -6 dB, 3 kHz low-pass.

### 11.4 Events (est.)
| Event | Recipe |
|---|---|
| Upshift, full throttle | load -0.1 for 40 to 60 ms (dip 12 to 18 dB), rpm glides to the new value in 60 to 80 ms (note x 0.635, 0.723, 0.779, 0.828, 0.865, 0.875 for 1-2 to 6-7), then exhaust x 1.4 for 30 ms plus a 250 to 600 Hz noise burst with 25 ms decay: the PDK "brapp" |
| Downshift | load 0.4 to 0.6 for 120 to 180 ms, rpm up by the inverse ratio with 100 to 200 rpm overshoot, dog click 2 to 3 kHz at -25 dB |
| Limiter | alternate load 1 / -0.1 at 12 to 15 Hz |
| Overrun crackle | only after lifting from over 5000 rpm with over 60 % load in the last second and flaps open; none below 3500 rpm. Poisson, 10 per second decaying with 0.5 s time constant, 0.5 to 1.2 s in total. Each pop: 6 to 12 ms decaying noise burst fed into the bank comb, amplitude 0.3 to 1.0 log-normal |
| Start | 250 rpm cranking with 25 Hz pulses for 0.5 s, flare to 1800, settle to 1500 cold or 850 warm in 2 s, flaps open |
| Launch hold | 6000 rpm, load 0.35, random ignition cuts at 20 Hz |

### 11.5 Gears and valve train (tooth counts and levels est.)
* Final drive 47/11 = 4.27: mesh = wheel speed x 47 = 292 / 583 / 1167 Hz at 50 / 100 / 200 km/h. Gear pair = rpm/60 x input teeth (12, 21, 25, 32, 28 for 1st to 5th): 2100 Hz in 2nd and 2500 Hz in 3rd at 6000 rpm.
* One sine plus second harmonic at -10 dB each, amplitude proportional to |torque|^0.6, floor -20 dB on overrun; 35 dB below the exhaust outside, 25 dB below in the cabin.
* Valve gear: 12 ticks per 720 deg, 1.5 ms noise bursts through band-passes 3.2 kHz Q 1.5 and 6.5 kHz Q 2, level proportional to rpm^1.5.

### 11.6 Tyres
* Squeal band 600 to 1200 Hz (US Army tyre-test definition) [F]; measured fundamentals 970 and 1190 Hz, a braking sweep 670 to 850 Hz, another near 800 Hz with a strong second harmonic [F]. First chirp near 6 deg slip on a street tyre [F].
* Model (est.), s from 5.4: amplitude = smoothstep(0.75, 1.15, s) x min(V_slide/2, 1) x (Fz/4000)^0.7 x dry. Fundamental 880 Hz x (Fz/4000)^-0.15, front +6 %, wheelspin or lock-up 620 Hz, jitter +-2 % at 6 to 12 Hz; 2f at -8 dB, 3f at -16 dB; band noise (Q 4 around f) growing from 20 % at s = 1 to 70 % at s = 3. One voice per tyre, detuned 3 %. Track tyre -4 dB against a touring tyre.
* Wet: no squeal, hiss 2 to 6 kHz. Grass, gravel: noise 200 to 2000 Hz plus random ticks. Rail: metallic 1.5 to 3 kHz while sliding.
* Rolling noise: A-weighted peak 700 to 1300 Hz; at 7.5 m about 9 + 33 log10(km/h) dBA (65 at 50, 75 at 100) (est.). It leads in the cabin at a 60 to 110 km/h cruise. Coarse concrete +4 dB, wet +4 dB above 2 kHz. Cavity tone 181 Hz front, 172 Hz rear on sharp bumps [C].

### 11.7 Wind, in the cabin (est.)
Level = 64 dBA + 55 log10(v / 100 km/h): 75 at 160, 81 at 200, 86 at 250, 89 at 285. Pink noise, low-pass 400 Hz at 60 km/h rising to 2.5 kHz at 280, plus the wing: 250 to 500 Hz band, +3 dB in HIGH, so DRS is audible. Modulate +-2 dB at 0.5 to 3 Hz. At cruise tyres lead below 120 and wind above 160 km/h; at full throttle the engine leads until about 250.

## 12. Game feel
### 12.1 What Forza-Horizon-style handling changes
* Vehicle data stays realistic; the input path and the post-peak tyre change. A pure simulation punishes slip beyond 10 deg; players expect wide drift angles that cost little speed.
* Forza telemetry normalises slip so 1.0 is the grip limit; Forza Motorsport 2023 is reported to use 8 contact points per tyre at 360 Hz where earlier titles used one at 60 Hz [F]. "Normal" steering slows and filters input and helps counter-steer, "Simulation" does not [F].
* Community assists for other sims do the same three things: limit steer to the front's best slip angle, self-align from the front slide direction, gamma on the stick [F].

### 12.2 Tyre: "game" variant [C]
Change only PCY 1.38 to **1.30 front, 1.27 rear**; PCX 1.50 to **1.38**; PDY1 to **1.50, 1.50**; PDX1 to **1.52, 1.50**; multiply every lambda by 0.97. Post-peak force at 40 deg rises from 0.87 to 0.93 of peak; peaks move to 8.6 / 7.4 deg and kappa 0.126. Section 9 still passes: 3.19 s, 27.8 m, 96.8 m, 1.35 g at 100, 1.59 g at 200 km/h.

### 12.3 Steering law for keyboard and gamepad (run in the reference sim)
240 Hz. `x` = input -1..1, `mix(p, q)` interpolates by clamp((kmh - 50)/150, 0, 1). Angles are mean road-wheel angles.

```
// 1 input shaping -> sh
keyboard: rate = x*st<0 ? mix(9.0, 6.0) : |x|>|st| ? mix(4.5, 2.4) : mix(6.5, 4.5)     // counter, wind on, release, per second
          st   = moveToward(st, x, 1.25 * rate * dt) ;  sh = st * (0.55 + 0.45*|st|)
gamepad:  y    = sign(x) * clamp((|x| - 0.11)/0.86, 0, 1)^1.5
          st  += clamp((y - st) * dt / mix(0.05, 0.09), -8*dt, 8*dt) ;  sh = st
// 2 speed-dependent limit (table), scaled by grip above parking speed
w0   = clamp((60 - kmh)/40, 0, 1) ;  dLim = dMax(kmh) * (w0 + (1 - w0) * lambda^0.9)
// 3 slide state (u, v body velocity m/s, r yaw rate rad/s, V = hypot(u, v), a = 1.491 m, L = 2.457 m)
beta = atan2(v, max(|u|, 0.5)) ;  bF = atan2(v + a*r, max(|u|, 0.5)) ;  fv = clamp((V - 4)/4, 0, 1)
// 4 self-aligning: front wheels point where the front axle is going, stick authority shrinks in a slide
wA   = 0.9 * clamp((|beta| - 3deg)/7deg, 0, 1) * fv
dLim = lerp(dLim, min(dLim, 8deg), clamp((|beta| - 5deg)/7deg, 0, 1))
delta= slew( clamp(wA*bF + sh*dLim, +-34deg), 4.5 rad/s )
```

| km/h | 0 | 20 | 30 | 40 | 50 | 60 | 80 | 100 | 130 | 160 | 200 | 250 | 285 | 320 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| dMax deg | 32 | 30 | 21 | 15.5 | 12.0 | 10.0 | 8.2 | 6.9 | 5.6 | 4.8 | 4.1 | 3.6 | 3.3 | 3.1 |
| angle of peak lateral g, HIGH / LOW [C] | | 43 | 24 | 16 | 12 | 9.9 | 8.7 | 7.2 | 6.2 / 5.8 | 5.7 / 5.0 | 5.3 / 4.0 | 4.9 / 2.1 | 4.6 / 1.6 | |

Full key therefore means maximum grip, never scrub; 95 % of the g needs only 60 to 70 % of the peak angle from 80 to 200 km/h. With flat wings lower dMax to 2.4 / 2.0 / 1.8 at 250 / 285 / 320. With a fixed 32 deg limit (0.5 s to full lock) the same car is down to 1.05 to 1.22 g at the end of a 1.2 s key press at 60 to 200 km/h, against 1.26 to 1.50 g with the table, and it spins in the 130 and 180 km/h slaloms [C].

### 12.4 Yaw assist and drift governor
A yaw moment on the body, zero in normal driving. Two laws blended by a drift flag D. lambda = mean surface factor under the four wheels, thr = throttle 0..1 smoothed over 50 ms, ay = lateral acceleration in m/s2.
```
inward = max(-sign(beta) * st, 0)                              // stick held into the corner during a slide
arm    = lambda < 0.7 ? 0.8 : 0.25                              // on wet or snow only a clear steering command starts a drift
want   = (handbrake && |st|>0.25) || (thr>0.6 && inward>arm && |beta|>7deg) ; if V>50 want = 0
D      = moveToward(D, want, want ? dt/0.10 : dt/0.35)
// grip law
rRef   = clamp(V*delta/(L*(1 + 0.0018*V*V)), +-1.02*lambda*9.81*(1.30 + 9e-5*V*V)/max(V,3))
Mg     = -9000 * clamp((|beta| - 4deg)/8deg, 0, 1) * (r - rRef)                             // Nm, rad/s
// drift law: free inside the cap, soft wall at the cap
cap    = 12deg + 24deg * inward * clamp((thr - 0.35)/0.35, 0, 1)
Md     = -6000 * clamp((|beta| - 0.6*cap)/(0.5*cap), 0, 1) * (r - ay/max(V,4)) + sign(beta)*15000*max(|beta| - cap, 0)   // rad
Mz    += clamp(lerp(Mg, Md, D), +-7000) * fv
// traction control: slip target opens with D, otherwise drifts bleed off speed
kTC    = lerp(0.10*lambda, 1.5, D) ;  engine torque *= clamp(1 - 8*(mean rear kappa - kTC), 0, 1)
```
Results with flat wings, game tyre, keyboard unless noted [C]:

| Manoeuvre | Track, lambda 1.0 | City asphalt, 0.90 |
|---|---|---|
| Full key 1.2 s at 60 / 100 / 130 / 160 / 200 / 250 km/h: peak g | 1.32 / 1.40 / 1.44 / 1.47 / 1.50 / 1.56 | 1.22 / 1.28 / 1.32 / 1.34 / 1.37 / 1.42 |
| Largest beta, deg (always straightens after release) | 2 / 3 / 5 / 7 / 8 / 8 | 2 / 3 / 5 / 6 / 7 / 8 |
| 90 % of peak g after | 0.35 to 0.41 s, gamepad 0.30 to 0.34 | same |
| Full-key slalom at 80 / 130 / 180 / 230 km/h: largest beta | 2 / 9 / 9 / 10 deg | 2 / 9 / 9 / 10 deg |
| Same without the yaw moment | spins from 130 up | 39 deg at 130, spins from 180 up |
| Full-throttle exit from 25, 40, 60 km/h, stick 0.5 | beta below 3 deg | below 3 deg |
| 2nd gear 70 km/h, full throttle, stick 0.5 / 0.7 / 1.0 | grips / grips / drifts at 41 to 47 deg | grips / drifts at 36 to 40 / 41 to 48 deg, at 87 to 98 km/h |
| Handbrake 0.35 s from 70 / 110 / 150 km/h, then full throttle, stick 0.7 | holds 37 / 34 / 31 deg | 39 / 36 / 33 deg; speed rises to 73 / holds 92 to 95 / falls to 121 |
| Release stick and throttle | beta below 2 deg after 1 s, no snap-back | same |

At lambda 0.58, 0.35 and 0.17 nothing spins: up to 0.7 stick with full throttle stays within 10 deg, full stick drifts at 20 to 50 deg and takes 1.5 s (wet) to 3 s (snow) to straighten after release. With the tyre of 5.2, slalom beta is at most 11 deg and drift angles are 2 to 7 deg larger.

Tuning: more angle = raise the 24 deg; more playful = D threshold thr > 0.4. Keyboard rate factor 1.0 is calm, 1.5 sharp (both tested). "Simulation" preset: wA = 0, Mg = Md = 0, dMax 32 deg everywhere, linear input.

### 12.5 Pedals, presets, haptics (est.)
* Keyboard throttle 0 to 1 in 0.18 s, release 0.10 s; brake 0.15 s, release 0.08 s. Trigger gamma 1.2 throttle, 1.4 brake, dead zone 0.05.
* Presets: "Horizon" (default) ABS, TC of 12.4, automatic, game tyre, all of 12.3 and 12.4, wing LOW, stability control of section 7 off because 12.4 replaces it; "Sport" TC loose, Mg and Md x 0.4; "Simulation" tyre of 5.2, only ABS.
* Rumble: heavy motor = clamp((s_rear - 0.85)/0.8), light motor = clamp((s_front - 0.85)/0.8), kerb and rail hits as 40 ms pulses, ABS at 14 Hz.
* Brake held 0.25 s below 1 m/s selects reverse.

## 13. Sources, photos, gaps
### 13.1 Sources
| Source | Used for |
|---|---|
| Porsche data sheet 08/2022, https://newsroom.porsche.com/dam/jcr:1d390f77-93c3-49c0-89c7-634f5f02b26a/S22_3515_en.pdf | dimensions, ratios, times, Cd |
| Porsche GT3 RS press kit, https://newsroom.porsche.com/dam/jcr:46a23375-e7ee-4507-a577-d9761b784d33/992%20911%20GT3%20RS%20Press%20Kit%201.pdf | downforce, DRS, airbrake, controls |
| Porsche 992 GT3 press kit, https://newsroom.porsche.com/dam/jcr:fb50dab0-0b3d-4b2d-b4d7-70e42fc381cf/PAG_992_GT3_EN.pdf | rear steer, LSD, throttle bodies, filters, flaps |
| https://www.porsche.com/stories/mobility/how-fast-porsche-911-gt3-rs/ and https://newsroom.porsche.com/en/2022/products/porsche-911-gt3-rs-dream-lap-nuerburgring-nordschleife-30028.html and https://newsroom.porsche.com/en_US/2025/products/porsche-911-gt3-rs-with-manthey-kit-38403.html | flap speed, drag cut, laps |
| sport auto test, forum translation, https://rennlist.com/forums/992-gt3-and-gt2rs-forum/1407919-the-992-gt3-rs-sport-auto-test-translated-to-english.html | braking, dyno, DRS conditions, weight |
| Car and Driver figures copied to https://www.germancarforum.com/threads/porsche-911-gt3-rs-992-series.78744/page-16 ; MotorTrend figures second-hand | US acceleration, skidpad, braking |
| https://www.auto-motor-und-sport.de/test/porsche-911-gt3-rs/ and https://mail.freenet.de/auto/tests/pictureshow/porsche-911-gt3-9912-im-supertest_6931532_4718656_6931526_20.html | clearance, dampers, dyno shape, split |
| https://www.spmotorsports.com/product/sp-motorsports-992-gt3rs-performance-springs/ and https://rennlist.com/forums/992-gt3-and-gt2rs-forum/1353603-992-rs-track-alignment-2.html | springs, alignment |
| https://hpwizard.com/tire-friction-coefficient.html ; https://eng.auburn.edu/~dmbevly/mech4420/vehicle_params.pdf | friction tables with Bosch wet data; NHTSA inertias |
| https://soulpp.com/2021/11/10/development-992-gt3-factory-exhaust-system-explained/ (read as a search excerpt) | exhaust flap opening |
| Baldan et al. 2015, https://air.iuav.it/bitstream/11578/264484/1/SIVE15_submission_4.pdf | waveguide engine synthesis |
| https://apps.dtic.mil/sti/tr/pdf/AD1000578.pdf and https://www.researchgate.net/publication/338375049_Tire_BrakingCornering_Noise_Analysis_StickSlip_Mechanism (excerpts) | squeal band and tones |
| https://github.com/adam10603/AC-Advanced-Gamepad-Assist and https://github.com/adam10603/BeamNG-Advanced-Steering | assist structure, keyboard rates |

### 13.2 Reference photos in .cache/refs/car-dynamics/
All from Wikimedia Commons, author Sokrates 399. Silver-grey left-hand-drive car registered in Switzerland, black centre-lock wheels, red calipers (iron discs); the two black fins on the rear of the roof are standard [O]. Do not copy the real licence plate into the game.

| File | Source page, licence | Shows |
|---|---|---|
| 992-gt3rs-side-right-profile.jpg | https://commons.wikimedia.org/wiki/File:992_GT3_RS_R.jpg , CC BY 4.0 | near-orthographic profile: overhangs, 101 mm splitter height, 18 mm arch gap, fuel flap on the right front wing |
| 992-gt3rs-side-left-profile.jpg | https://commons.wikimedia.org/wiki/File:992_GT3_RS_L.jpg , CC BY 4.0 | second profile, used to average the overhangs |
| 992-gt3rs-rear-square-on-tailpipes-wing.jpg | https://commons.wikimedia.org/wiki/File:992_GT3_RS_H.jpg , CC BY 4.0 | tailpipe size and spacing (scaled on the 500 mm licence plate), wing gap |
| 992-gt3rs-rear-three-quarter-ride-height.jpg | https://commons.wikimedia.org/wiki/File:992_GT3_RS_HR.jpg , CC BY-SA 4.0 | stance, rear tyre bulge, intake lid under the wing |
| 992-gt3rs-front-high-splitter-vents.jpg | https://commons.wikimedia.org/wiki/File:992_GT3_RS_V.jpg , CC BY 4.0 | splitter plan shape, hood outlets |
| 992-gt3rs-steering-wheel-rotary-knobs.jpg | https://commons.wikimedia.org/wiki/File:992_GT3_RS_IR1.jpg , CC BY-SA 4.0 | the four knobs, rev counter with yellow ring, PDK lever |

### 13.3 Conflicts and how they were resolved
* US tests brake 8 to 17 % longer than the car that matches sport auto, and corner lower: treated as surface grip. Lambda 0.88 to 0.90 fits both skidpads and the shorter US stops, the longer stops need 0.83 [C]. City asphalt is set to 0.90.
* sport auto's 1.95 g lateral is a peak in a fast bend; steady state on a flat road is 1.61 g at 200 km/h. Do not tune steady grip to 1.95.
* Rear spring 182 to 215 against 240 N/mm: the lower one agrees with an independent aftermarket kit quoted as +15 %.

### 13.4 Not verified
CG height, inertias, damper curves, motion ratios, bar rates, front/rear aero split, drag in the high setting, exact shift time, launch rpm, rear-steer map, torque below 6000 rpm, intake-valve switching rpm, any measured sound spectrum or level, North American exhaust differences, real Cup 2 R force data. The web-search quota ran out before CG height, damper dyno data and roll gradient could be searched.
