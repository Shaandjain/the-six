# Game core

This part of the game runs the missions and the free city between them, and keeps progress, settings, weather and an even pace of frames. [Missions](missions.md) lists all 17 and the parts they are made of, [Architecture, Game loop](../ARCHITECTURE.md#game-loop) the order in which modules run.

| File in `src/game` | Job |
|---|---|
| `api.ts`, `context.ts`, `bus.ts` | the contract between all game modules (`Ctx`), its stand-ins, the events |
| `missions/index.ts`, `run*.ts`, `rules.ts` | offer, intro, retry and results; the scripting surface `m`; traffic rules |
| `roam.ts`, `missions/{gord,stunts,finds,jokes,races,opening}.ts` | the free city: speed traps, zones, drifts, jumps, finds, jokes, races, first minutes; light, weather, radio, edge of the map |
| `skills.ts`, `progress.ts`, `garage.ts`, `settings.ts` | skills and their chain; save, ranks, experience; looks of the car; settings |
| `pacing.ts`, `weather.ts`, `autopilot.ts`, `bot.ts` | even frames and dynamic resolution; the only writer of `r.env.weather`; the drivers of the tests; `?bot=x,z;x,z` in the address |

## Write a mission
All content comes from the dossier, `docs/research/missions.md`. `.cache/venv/bin/python -B tools/missions/build.py` turns it into the JSON files of `data/missions`: change the dossier, never the JSON. The script also reads the street network `.cache/stage/net.npz` and `net.json`, which the city compiler writes ([roads](roads.md)). Start, routes, medal limits and unlocks are in the script's table `RULES`. A mission is one file, `src/game/missions/m02.ts`, with a default export; `m01.ts` is the smallest. The dev server caches the file list, so save `missions/index.ts` after adding one.
```ts
const M02: MissionDef = {
  ...dossier('M02'),   // title, blurb, hour, doy, weather, temp, start, routes, medals, unit, reward, unlockAt
  intro: m => [{ t: 0, pos: [...], target: [...], fov: 38 }, ...],   // one shot, 4 s at most: the destination or the obstacle. `local: true` = in the car's frame
  async run(m) {
    const T = tram(m, { course: m.course('M02a', { rails: true }), stops: [{ s: 900 }] })   // set-up: parts first, always in the same order
    m.cue('start'); m.cue('near streetcar', { when: () => T.dist < 25 })   // lines by their name in the dossier, now or as soon as something holds
    await m.stage('Forms: beat the 501 to Spadina', async () => {   // a leg = a checkpoint. Everything made inside ends with it
      await m.drive('M02a', { stop: true, arriving: 'Stop in the ring' })   // line on the map, marker, wait. A route id or a place id
    })
    m.finish({ score: m.score }); await m.cue('+3 s'); await m.cue('end')   // stops the clock, shows the medal; what follows is talk
  }
}
```
- Retry: `run` starts from the top again. Finished stages return their old result, the failed one starts with car, clock, `m.state` and all parts as they were. Gold is no longer possible. Set-up outside the stages must be the same every time, what must survive goes into `m.state` or a part with `save` and `load`. Loops between stages must end by themselves. Stages do not nest.
- When (`m.cue(name, when)`, `m.on(when, f)`), every given field must hold: `near` + `r`, `after` s, `left` (share of the drive), `secondsLeft`, `over`/`under` km/h, `road`, `when: () => boolean`, `on` an event + `nth` (0 = every time) + `side`. Events: `near-miss collision red-light speeding dodge prop-hit reset horn`, `interact stop off-route penalty gate finish`, `red-lane king doors` (traffic rules), and what parts signal: `scrape over under parked left doors-open doors-close leader-done close far`, for `comfort` the name it was given.
- Waiting: `m.drive reach race wait until press travel`. Seconds count game time from the intro on; `await m.until(() => m.clock.running)` waits for the start. Every wait ends when the mission ends, so never catch it.
- Rules: `m.clock.limit/failText/show`, `m.timer`, `m.penalty(10, 'Right turn only')`, `m.meter(label, () => v, { warn, failAt, failText })`, `m.fail('...')`, `m.finish({ score, medal, cap, lines })`.
- Places: ids from `data/missions/places.json`, a POI id, or a point. `m.at(place, toward)` gives lane, curb, heading, width, `m.course(route or places, { rails, side })` a drivable line in metres. In the small test city the places are squeezed together: multiply times with `m.pace` (1 in the real city), never compute with raw coordinates.
- Test: see [Missions, View and test](missions.md#view-and-test). `m.advice` (`cap` m/s, `g`, `wait`, `press`, `right`, `reds`) tells only the test pilot what a careful driver knows. A careful drive must earn bronze, a clean fast one gold. `missions.mjs` checks the runner and that every cue is used, `missions_roam.mjs` the free city; both run in the small test city `public/city_test`.

## Known gaps
The errands and showcases cannot be played, because they have no scripts yet. The missions promise them, and the data of eight errands is in `data/missions/events.json`. A new file for them in `src/game/missions` also has to be added to the list in `roam.ts`.
