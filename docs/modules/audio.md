# Audio

This module computes every sound of the game while you play: no recordings, no downloads, no licences. The entry point is `createAudio(ctx): AudioApi` in `src/audio/index.ts`, reached as `ctx.audio`. It wakes with the first key, click or touch and sleeps while the tab is hidden.

## Hear it
- `lab/audio.html`: the real mixer on a made-up street. Sliders for car, street, weather and mix, a button for every sound, live spectrogram and meters. `?run=gears|cruise|pass|slide|idle&view=cockpit&station=0..5&width=20&height=14&traffic=1`, `cost=1` measures the audio thread.
- `node tools/audio/render.mjs all` (or a group: engine road air space city hits ui moods, or one clip): WAV files with loudness, peak, limiter and voices of each. Every script says at its top where it writes.
- `node tools/audio/render.mjs levels | voices [id ...] | balance [camera]`: the numbers behind `K`, `LOUD` and `VIEWS`.
- `node tools/audio/radio.mjs <folder> house.0 jazz`: songs as WAV. `- --levels house` measures a station again after a change of notes and writes `radio/mix.ts`.
- `node tools/audio/record.mjs bay "at=2,1150,0&bot=-10,300&speed=20" --radio`: drives the real game and renders what you would have heard.
- `node tools/audio/town.mjs [corner spadina avenue cabin blocked] --seconds 40 --solo "car bus"`: a street corner or a drive with the real traffic simulation, without a picture. `--runs 9` measures the audio thread.
- `.cache/venv/bin/python tools/audio/analyse.py spec out.png a.wav b.wav` (also `orders`, `stats`, `wave`): spectrograms, level of each engine order over rpm.

## Use it from another module
```ts
ctx.audio.play('gold')                                  // interface sound, no position
ctx.audio.play('glass', { pos, gain: 0.8 })             // placed in the world, metres
const l = ctx.audio.loop('siren', { pos }); l.set({ pos }); l.stop()
ctx.audio.duck(4, 0.35)                                 // somebody speaks for 4 s: music -6 dB, engine and city -3 dB
```
- Interface: chime (three notes, the idea of the subway door without the original), tick, move, hover, confirm, back, error, open, close, count, go, checkpoint, waypoint, photo-shutter, pickup, skill, warn, offer, start, bronze, silver, gold, fail, news, phone, indicator, indicator-off. Medal chords wait for 0.4 s of silence by themselves. These ignore `pos`, except chime, which then comes from that door.
- World, once: honk, bike-bell, gong, shout, door, gull, raccoon, bird, thunder, train-horn, ship-horn, bell, firework, mast, crash, wall, pole, glass, plastic, wood, metal, soft, splash, thud, whoosh, horn-chime.
- World, loops: car, bus, truck, streetcar, siren, aps, beeper, site, cicada, cricket, leaves, waves, fountain, stadium, patio, crowd, horn, horn-arena, hydrant, scrape. With `play()` instead of `loop()` they stay for 0.7 to 9 s and fade out (`ONCE` in `catalogue.ts`).
- Other words such as `countdown`, `medal`, `car-door`, `shatter` work too (`ALIAS` in `catalogue.ts`). An unknown name warns once and stays silent.
- `ctx.audio.horn = 'horn' | 'horn-chime' | 'horn-arena'` chooses the horn of the car and is remembered. Nothing in the game sets it, although M03 and M04 announce the two special horns as rewards.
- Do not trigger what plays by itself: engine, shifts, tyres, wind, `collision` and `prop-hit`, the horn, traffic, streetcar gongs, crossing signals, crowds, building sites, weather, animals, bells, relay clicks, radio. The radio sends `rush-hour` { on, seconds }.

## How it works
| Files | Job |
|---|---|
| `host.ts`, `worklet.ts` | the only Web Audio code; the audio thread runs `dsp/mixer.ts` at 48 kHz in blocks of 128 |
| `director.ts` | game state to one frame of numbers per picture: levels, ear, car, wind, wheels, slow motion, rewind, menus |
| `citylife.ts`, `sources.ts` | what the city sounds like around the ear (from agents, signals, props, map, clock, season), long vehicles from their nearest part; loops by name; whether a building is in between (asked for every new sound and one old one per frame) |
| `surround.ts` | five rays per frame, short and long, find the walls: echoes with true path delays, room size, things passing close |
| `views.ts`, `catalogue.ts` | mix per camera ([game feel](../research/game-feel.md), 14.1); every sound with level, reach, priority |
| `dsp/engine.ts` | six cylinders filling and emptying (1-6-2-4-3-5), pipes as waveguides, intake with its flaps, gears, crackle, shifts, limiter |
| `dsp/road.ts`, `space.ts`, `beds.ts` | tyres and slip; reverb, echoes, panning by ear distance; wind, rain, far city |
| `dsp/street.ts`, `nature.ts`, `impact.ts`, `babble.ts`, `ui.ts` | voices of the catalogue |
| `radio/*` | five stations of four songs, idents, traffic and weather in tones, title theme; composed and rendered in a worker about 2.7 s ahead |

## Knobs
- One sound too loud: `LOUD` (LUFS at its reference distance), then `render.mjs voices <id> --write`. One camera wrong: its row in `VIEWS`. The whole car against the city: `K` in `dsp/mixer.ts` (measured by `render.mjs levels`, do not tune by taste).
- At most 16 loops sound at once (`CAP`), the least audible go first. Nothing more than 30 dB under the rest is computed.
- 0 dB of the mix table = exhaust alone at 9000 rpm and full load, chase camera = -14.5 LUFS. Sliders at their defaults give this mix.

## Measured on an Apple M3 Pro at 48 kHz
- Audio thread, limit 3 % of one fast core: parked at a corner 1.6, Spadina 1.7, driving through traffic 2.5 (worst second 3.2), the same from the cockpit in rain 2.6 (3.3). Fastest of several runs of each second in Node on a half-busy computer. Counted in processor cycles (at 4.05 GHz) on an overloaded one, with everything that interrupts it: corner 2.5, cockpit 2.9, traffic 3.3. The first second after waking costs 5 to 19 % until the code is compiled.
- Main thread in the running game: 0.13 to 0.18 ms per picture, single pictures up to 12 ms. Code: 84 kB audio thread, 89 kB radio worker.
- Engine orders, 1000 to 9000 rpm in 6 s, against order 3, chase camera: 1.5 at -20 to -7 dB, 4.5 at -9 to -18, 6 at -3 to -13, 9 at -7 to -25, noise between the orders -16 to -35. Formants stay where they are while the orders climb.
- Loudness: every part of the car -14.5 LUFS ± 0.2 at its reference (echo in the cockpit -16.0). Chase camera: idle -28, 50 km/h -23, 100 km/h -19, full throttle -12 to -11. A street corner -24. Songs -16.0 to -16.4. Peaks never above -3 dBFS.
- Drives of 30 s recorded in the game with radio on: King Street -17.1 LUFS, limiter idle; Gardiner rubbing along the parapet -13.4, limiter down 4.6 dB for a moment; cockpit with a crash into a pole -17.1, limiter 5.4 dB.

## Known gaps
1. The sound was judged by spectrograms, levels, engine orders and published facts, never by ear.
2. Traffic, buses and streetcars were checked with the real simulation in Node (`town.mjs`). The numbers from the running game were taken without traffic.
3. No recording of the real car or place was at hand. From memory: tones of the crossing signals, notes of the train horn, pitch of cicadas and of the Old City Hall bell, gear tooth counts, door sounds, tyre noise of other cars. Order 1.5 rests on an estimate in [car dynamics](../research/car-dynamics.md).
4. Cockpit and hood: order 6 is up to 2.6 dB louder than order 3 at 3000 to 4000 rpm. In the cockpit order 1.5 comes within 3 dB of it at 4000 to 5000 rpm (cabin boom).
5. Dense traffic goes over the 3 % limit in single seconds, and on average when the computer is overloaded. Not measured on a quiet one. Knob: `CAP` in `dsp/mixer.ts`.
6. Heavy crashes push the limiter 4 to 8 dB, a full-force landing on the bumper camera 6 dB.
7. The ship horn, `ctx.audio.horn` and the length of loops asked for with `play()` were checked in clips and on the lab page, not in a drive.
8. Echoes sound the same from glass, brick and concrete: `surround.ts` uses the distance and direction of a wall, not its material.
9. The whoosh of passing cars is louder than the formula in game feel read literally. Where no building site is near, one round the corner is invented.
