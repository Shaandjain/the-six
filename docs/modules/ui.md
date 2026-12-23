# Interface

This part of the game is everything that is drawn over the city: loading map, title, driving display, map, pause, settings, garage, missions, photo mode, how to drive, credits. It looks like a Toronto subway platform, with glass tiles in the colours of real stations, lettering cut into them, enamel signs, transfer slips, roll signs and blue street plates. It is plain DOM, SVG and 2D canvas without a framework. The entry point is `createHud(ctx)` in `src/ui/index.ts`.

## How it hangs together
- `index.ts` builds the parts, opens screens and follows `ctx.mode`. `shell.ts` keeps the stack of screens, sets `ctx.mode`, fades to black and gives the focus back. `nav.ts` moves the focus for keyboard, gamepad and mouse: every control is a real focusable element.
- `wall.ts` tiles a wall in the colours of a station (`SCHEMES`), `panel.ts` puts rows on it (slider, choice, switch, key). A settings page is a list of rows in `settings.ts`.
- `dom.ts`: `h()` builds elements, `Text` and `Flag` write only when a value changed, `unit` holds tile sizes in whole device pixels, `prefs` is what only the interface remembers (parts switched on, controls already used, stations found).

| Screen | Files in `src/ui` |
|---|---|
| Loading map, title over the driving car | `boot linemenu title flight` |
| Driving display | `drive gauge minimap mapdata place guide chain events hints` |
| Map, subway ride | `map maplabels ride` |
| Pause, settings, time and weather, garage with the souvenirs | `pause settings sky garage shelf` |
| Mission book, slip, results | `missions results events` |
| Photo mode | `photo` |
| How to drive, credits (reads `docs/credits/*.md`) | `howto` |

The driving display draws what `ctx.missions` publishes (`offer hint countdown route along noLine marks souvenirs active progress waypoint`) and the events `toast skill chain mode mission teleport rewind rush-hour city boot`. The screens also read `list` and call `start`, `quit`, `restart`, `setWaypoint` and the three functions for the save. A toast whose title ends in three stars (`124 km/h  ★★☆`) is shown as the result of a stunt in large figures; a meter label with two spaces in it (`NAME  87 km/h`) gets name and reading above its bar.

## Look at it
- `lab/ui.html?screen=drive&bg=snow&scene=mission,chain:4` needs no GPU. `screen` is one of `boot title drive pause settings sky garage missions map howto credits photo specimen`, `bg` one of `golden day night snow white black`. `scene` shows mission cards and moments, for example `offer brief count:2 win:gold fail race tape film g hood stunt zone`. All parameters are listed at the top of `src/lab/ui.ts`.
- `node tools/ui/shoot.mjs out --size 1280x720,2560x1440 "pause|screen=pause&bg=night|Press ArrowDown; wait 300"` takes pictures. With `--gpu 1` and `index.html?...` as the middle part it plays the real game. `tools/ui/lab.txt` and `real.txt` are ready lists for `--from`.
- `node tools/ui/contrast.mjs "drive|screen=drive&bg=white"` measures the contrast of every word on screen, `node tools/ui/cost.mjs --dpr 2 "drive|screen=drive"` the time per frame.
- `tools/ui/stationfont.py` draws the station letters, `textfont.py` cuts Jost down to what is used.

## Knobs
| What | Where |
|---|---|
| Size of everything | `fitScale()` in `dom.ts`: 1 rem = 10 px on a 1512 x 982 window, between 0.85 and 2.2 of that. `hudScale` multiplies the driving display only |
| Station colours | `SCHEMES` in `wall.ts` |
| Zoom of the small map | `lerp(0.125, 0.056, ...)` in `minimap.ts`, rem per metre up to 20 km/h and at 200 km/h |
| Colours and widths of the big map, text sizes per road class | `DAY`, `NIGHT` in `map.ts`; `SIZE` in `maplabels.ts` |
| Black behind the gauge and the skill line | `gauge.plate`, `chain.plate` in `drive.ts`: 0.76, over snow 0.93 |
| Film behind the title | `flight.ts`: `GOLD` (height of the sun, 6.5 degrees), `PLACES` (roads it drives along), `CITYBOUND`, `OLD_TOWN` (one line per take: lens, eye, point looked at, drift, seconds) |
| Photo mode: frames before the picture is read | `SETTLE` in `photo.ts`, 28 |
| When a hint counts as learned, order of the hints | `hints.ts` |

## Measured
On a laptop with other programs running, 1512 x 982 at 2 pixels per point:
- Driving display: 0.14 ms per frame (95 % under 0.3), with mission, route and skill line 0.19 ms (95 % under 0.4). Layout takes 0.008 ms per frame.
- Contrast of the driving display over white, snow, day, night and black: worst text 4.6 : 1 (the 1 in the countdown lamp). Menus 4.8 : 1 and more, credits 4.6. The smallest text is 15 px (DRS lamp, garage shelf), elsewhere 16.

## Choices that differ from the research
- The title wall runs along the bottom, so that the city stays wide, and the light is the low sun of the evening. The film behind it is one drive: the autopilot takes the car along the Gardiner into town, then along Front and Wellington. "Drive" hands over the rolling car.
- The wall of a new neighbourhood stays up for 3.6 seconds instead of 2.6, because it carries a line of text to read.

## Known gaps
- Photo mode has no switch to hide traffic, people or the car, and cannot step back through the last seconds.
- Streets that share a name with the other carriageway are named once; short lanes only from close up.
- Touch screens are not supported.
