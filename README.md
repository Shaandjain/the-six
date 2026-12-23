<p align="center">
  <img src="docs/images/hero.jpg" width="100%" alt="A blue Porsche 911 GT3 RS on a wet pier at sunset, with the Toronto skyline mirrored in the water in front of it">
</p>

# The Six

An open-world driving game set in downtown Toronto that runs in the browser. You drive a Porsche 911 GT3 RS through the real street grid, on errands for a retired TTC dispatcher named Bev.

The renderer is written from scratch on WebGPU, with global illumination in real time and HDR output. The tyres and the suspension, the sound, the missions and the programs that turn open data into a city were written for this project as well. The only library in the running game is Rapier, which finds collisions.

Every picture on this page was taken inside the game. To drive it yourself, go to [Start](#start).

## Toronto

<p align="center">
  <img src="docs/images/harbour-gold.jpg" width="49%" alt="The skyline from the harbour in golden light, with the CN Tower and the stadium">
  <img src="docs/images/harbour-blue.jpg" width="49%" alt="The same view after sunset, with lit windows and the stadium roof in purple">
</p>
<p align="center">
  <img src="docs/images/air-quay.jpg" width="49%" alt="Downtown from the air at dusk, with an orange horizon behind the towers">
  <img src="docs/images/toronto-sign.jpg" width="49%" alt="The Toronto sign and City Hall at blue hour, mirrored in the pool of Nathan Phillips Square">
</p>

The map is 1:1 and covers 34 km², from Dufferin Street to Broadview Avenue and from the harbour up to Bloor Street, with a corner that reaches Casa Loma. Street widths, lanes, one-way rules, turn arrows, signals, streetcar tracks and stops come from City of Toronto open data and from OpenStreetMap. So do the buildings, the shops and the street trees with their species.

<table>
  <tr><td>Buildings</td><td>44,389 on the map and 5,256 around it for the skyline, with 23 landmarks modelled one by one</td></tr>
  <tr><td>Streets</td><td>418 km, plus 114 km of laneways, and 456 junctions with signals</td></tr>
  <tr><td>Streetcars</td><td>501, 503, 504, 505, 506, 509, 510 and 511 on their real tracks</td></tr>
  <tr><td>Trees</td><td>63,303 of 27 species, plus 16,914 shrubs and flower beds</td></tr>
  <tr><td>Shops</td><td>13,041 shops and restaurants, 5,082 of them with their real names from OpenStreetMap</td></tr>
</table>

<p align="center">
  <img src="docs/images/queen-streetcar.jpg" width="49%" alt="The car beside a streetcar on Queen Street West on an autumn afternoon">
  <img src="docs/images/annex-autumn.jpg" width="49%" alt="A street in the Annex with brick porches, yellow maples and leaves on the road">
</p>
<p align="center">
  <img src="docs/images/kensington-snow.jpg" width="49%" alt="Kensington Market in falling snow at dusk, with lit shop signs">
  <img src="docs/images/riverdale-snow.jpg" width="49%" alt="The skyline at dusk behind the snow-covered slope of Riverdale Park">
</p>

Hour, date and weather can be changed at any time. Trees turn in October, snow stays on roofs and lawns, and shops, offices and homes switch their lights on and off through the day.

## The car

<p align="center">
  <img src="docs/images/gardiner-sunrise.jpg" width="100%" alt="The blue GT3 RS on the wet Gardiner Expressway at sunrise, with the CN Tower behind it">
</p>

The car is a rigid body with four tyres, suspension, engine, gearbox, differential and aerodynamics, calculated 960 times a second. It reaches 100 km/h in 3.3 seconds and stops from 200 km/h in 105 metres. It corners at 1.26 g at 60 km/h and at 1.65 g at 250, where the wing does its work. A steering key asks for a share of the available grip instead of a fixed wheel angle, so the car can be driven well from a keyboard. There are 12 paints and 5 wheel finishes.

<p align="center">
  <img src="docs/images/mccaul-night.jpg" width="49%" alt="The rear of the car on McCaul Street at blue hour, with the CN Tower at the end of the street">
  <img src="docs/images/bay-street.jpg" width="49%" alt="The car at speed on Bay Street in front of the lit clock tower of Old City Hall">
</p>
<p align="center">
  <img src="docs/images/king-streetcar.jpg" width="49%" alt="A red GT3 RS on wet King Street with a streetcar behind it">
  <img src="docs/images/wheel.jpg" width="49%" alt="Front wheel and flank of the car close up, with the skyline out of focus">
</p>

## Light

<p align="center">
  <img src="docs/images/evening.webp" width="100%" alt="Time-lapse of one evening on the pier: the sun sets behind the skyline, the sky turns blue, and the windows of the city light up">
</p>

This is one evening in the game, from 18:24 to 20:48. The sun and the moon stand where they stand over Toronto at that hour and date, and no light is baked. Sky, sun, lamps, signs and lit windows bounce between streets and walls while you drive. About 43,000 probes around the car and one more for every 12 × 12 pixels on the screen send out up to 64 rays each to find that light. Clouds, fog, wet asphalt, puddles and the lake take part. On an HDR display the picture is HDR.

<p align="center">
  <img src="docs/images/global-illumination.jpg" width="100%" alt="The car under an expressway, split down the middle: flat ambient light on the left, bounced light on the right">
</p>

On the left the bounced light is switched off, on the right it is on: the low sun warms the road, and the road lights the concrete above it. `G` switches it in the game and `B` shows both halves. `N` moves the clock and `V` changes the weather.

<p align="center">
  <img src="docs/images/yonge-rain.jpg" width="49%" alt="Rain on Yonge Street in the evening, with shop windows and headlights on the wet road">
  <img src="docs/images/mccaul-lightning.jpg" width="49%" alt="Lightning strikes behind the CN Tower during a night storm">
</p>

## The game

<p align="center">
  <img src="docs/images/drive-gardiner.jpg" width="49%" alt="Driving on the Gardiner Expressway at 167 km/h, with speedometer, street name and minimap">
  <img src="docs/images/drive-bay.jpg" width="49%" alt="Driving up Bay Street at night towards Old City Hall">
</p>
<p align="center">
  <img src="docs/images/map.jpg" width="49%" alt="The map with streets, neighbourhoods, subway stations and streetcar lines">
  <img src="docs/images/missions.jpg" width="49%" alt="The list of missions as a subway line, with a transfer slip for the first one">
</p>

There are 17 missions, 13 races against seven regular opponents and 6 time trials, plus 16 speed traps, 8 average-speed zones, 14 drift spots and 10 jumps. In the first mission you take six coffees up Bay Street before they get cold. Later you drive a sleeping raccoon home, carry a loveseat on the rear wing, catch the night streetcar because somebody left a double bass on it, and drive the man who rehearses the Stanley Cup parade every May. People, companies and stories are invented.

Up to 90 vehicles and 250 people move around you. Streetcars open their doors at stops, and you wait behind them. Pedestrians always get out of the way in time. Every sound is computed while you play, including the 20 songs on five radio stations.

## Start

You need [Node](https://nodejs.org) 22.18 or newer and a browser with WebGPU: Chrome or Edge 142 or newer on the desktop, or Safari 26. It was made and tested on a MacBook Pro (M3 Pro) with Chrome 159, and has not been tried on Windows or Linux yet. A dedicated graphics card or an Apple Pro chip is recommended. On anything smaller choose a lower quality in Settings. The clone is about 600 MB, because the finished city is in it.

```bash
git clone --depth 1 https://github.com/Shaandjain/the-six.git
cd the-six
npm install
npm start
```

`npm start` builds the game when its sources have changed, serves it on this computer only (http://localhost:5200) and opens it. For HDR leave Settings > HDR on automatic and use an HDR display.

## Controls

| | Keyboard | Gamepad |
|---|---|---|
| Accelerate, brake, steer | W S A D or arrows | right trigger, left trigger, left stick |
| Handbrake | Space | A |
| Shift up, down | E or Shift, Q | B, X |
| Change camera, look back | C, X | RB, LB |
| Rewind, back on the road | R, T | Y, hold d-pad down |
| Map | M | View |
| Lights, indicators, horn | L, comma and period, H | d-pad down, d-pad left, press left stick |
| Rear wing (DRS) | F | press right stick |
| Radio | K | d-pad right |
| Photo mode | P | d-pad up |
| Take part, talk | E or Enter | X |
| Pause | Esc | Menu |

All keys can be changed in Settings.

## Repository

| Folder | Content |
|---|---|
| `src/` | the game: engine (`gpu`, `render`, `gi`, `reflections`, `sky`, `post`), world (`city`, `landmarks`, `props`, `vegetation`, `traffic`, `people`), driving (`car`, `physics`, `camera`) and the rest (`game`, `ui`, `audio`, `fx`) |
| `public/` | what the game loads: city, car, people, textures, fonts |
| `tools/` | the programs that make `public/` from open data and from scripts, and the tests |
| `lab/` | pages that show one part alone, for development |
| `data/` | tables shared by the tools and the game |
| `docs/` | [how the parts fit together](docs/ARCHITECTURE.md), [a page for each module](docs/modules), [what was measured and read about the city](docs/research/README.md) and [what does not work yet](docs/KNOWN-ISSUES.md) |

| Command | Use |
|---|---|
| `npm run dev` | serves the sources at http://localhost:5199 with the lab pages, for example [this one](http://localhost:5199/lab/city.html?at=-23,358,0&hour=17) |
| `npm run check`, `npm test` | types; missions, traffic and driving physics without a browser |
| `npm run format` | Prettier |
| `npm run photo -- docs/images/shots.json --out docs/images --jpg 86` | takes most pictures of this page again while the game is served |

## Licences

The city in `public/city/` is a database made from OpenStreetMap, © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), and from open data of the City of Toronto. It is available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/), and so are the files in `data/` that were computed from it. Contains information licensed under the [Open Government Licence – Toronto](https://open.toronto.ca/open-data-licence/) and the [Open Government Licence – Canada](https://open.canada.ca/en/open-government-licence-canada).

Surface textures are made from CC0 scans by [Poly Haven](https://polyhaven.com) and [ambientCG](https://ambientcg.com). Fonts are under the SIL Open Font License 1.1 and Rapier is under the Apache License 2.0. Authors, sources and licence texts are in [docs/credits](docs/credits) and in the game under Credits.

Everything else © 2026 Shaan Jain.

The Six is not affiliated with or endorsed by Porsche, the TTC, the City of Toronto or any business on its streets. Names belong to their owners and appear as lettering only, never as logos.
