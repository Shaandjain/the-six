/** Stand-ins for the UI lab: the mission list with real titles from docs/research/missions.md, some progress,
 *  streetcars, and a scripted stretch of driving that raises every HUD event. */
import type { Ctx, MissionApi, MissionDef, TrafficAgent } from '../game/api';

type Row = [
  id: string,
  title: string,
  blurb: string,
  giver: string,
  start: string,
  hour: number,
  weather: MissionDef['weather'],
  metric: MissionDef['metric'],
  unit: string,
  medals: [number, number, number],
];

const ROWS: Row[] = [
  [
    'double-double',
    'Double–Double',
    'Six hot coffees, one crane crew, 308 metres up. The thermometer is the timer.',
    'Roz',
    'bay-front',
    7.7,
    'overcast',
    'score',
    '°C',
    [63, 61, 58.5],
  ],
  [
    'neville-park',
    'Neville Park (Eventually)',
    'Twenty-six kids are riding the 501 to see the waterworks. Their forms, their lunches and their teacher are not.',
    'Ms. Obi',
    'queen-spadina',
    9.4,
    'clear',
    'score',
    's ahead',
    [150, 110, 0],
  ],
  [
    'bloor-shuttle',
    'Bloor–Shuttle',
    'Line 1 is down. Eleven hundred people are waiting for a bus. You have one seat.',
    'Bev',
    'bloor-yonge-station',
    17.6,
    'rain',
    'time',
    '',
    [360, 406, 465],
  ],
  [
    'five-hole',
    'Five–Hole',
    'Half past ten at night, the goalie is at the wrong rink, and beer league waits for no one.',
    'Marcus',
    'moss-park-arena',
    22.5,
    'wet',
    'time',
    '',
    [223, 250, 286],
  ],
  [
    'one-plus-den',
    'One Plus Den',
    'Four viewings before six. The asking price is the timer, and it only goes one way.',
    'Desmond',
    'wellesley-station',
    16.2,
    'cloudy',
    'score',
    '$',
    [461000, 453000, 444000],
  ],
  [
    'eireann-quay',
    'Eireann Quay',
    "An airport 1.2 km from the CN Tower. It's the last 121 metres that get you.",
    'Bev',
    'chinatown',
    6.4,
    'overcast',
    'time',
    '',
    [241, 272, 311],
  ],
  [
    'vaughan-metropolitan-cottage',
    'Vaughan Metropolitan Cottage',
    "Friday, long weekend, 3:20 pm. Everyone left early to beat the traffic. That's the traffic.",
    'Kevin',
    'princes-gates',
    15.3,
    'clear',
    'time',
    '',
    [402, 455, 520],
  ],
  [
    'green-bin',
    'Green Bin',
    'A raccoon is asleep in your radiator duct. By law it has to go home, and home is within a kilometre.',
    'Bev',
    'fort-york-dan-leckie',
    2.2,
    'clear',
    'score',
    'calm',
    [80, 60, 35],
  ],
  [
    'st-patrick',
    'St Patrick',
    "Three in the morning. A nurse on break, her mother's dumplings, her father's chili oil, and eleven years of silence between the two.",
    'Mei',
    'gerrard-elizabeth',
    2.9,
    'wet',
    'score',
    'dumplings',
    [18, 15, 10],
  ],
  [
    'chesterfield',
    'Chesterfield',
    "It's the 31st. The whole city is moving house at once and your wing is the last truck in town.",
    'Ana',
    'bathurst-station',
    15.875,
    'clear',
    'time',
    '',
    [365, 405, 450],
  ],
  [
    'mas-camp',
    'Mas Camp',
    "Carnival Saturday. The last headpiece is 2.6 metres across. Your car isn't.",
    'Auntie Merle',
    'little-italy',
    8.3,
    'clear',
    'score',
    '% of feathers',
    [95, 85, 70],
  ],
  [
    'wall-street',
    'Wall Street (Bay)',
    'Bay Street is playing New York today. Keep the CN Tower and the streetcars out of the shot.',
    'The director',
    'old-city-hall',
    6.7,
    'cloudy',
    'score',
    's usable',
    [75, 60, 45],
  ],
  [
    'next-year',
    'Next Year',
    'Every fifth of May, Lorne Pickersgill rehearses the Stanley Cup parade. He needs a car and about six minutes.',
    'Lorne',
    'college-station',
    6.2,
    'clear',
    'score',
    'waves',
    [60, 45, 30],
  ],
  [
    'flurries',
    'Flurries',
    "It finally snowed. Two centimetres. Three plows are stuck on three hills and you have the only driver who isn't frightened.",
    'Bev',
    'casa-loma',
    16.9,
    'snow',
    'time',
    '',
    [402, 470, 540],
  ],
  [
    'last-car',
    'Last Car',
    "Ten past three in the morning. Jun left his double bass on the 301. It's the only passenger.",
    'Jun',
    'queen-river',
    3.2,
    'rain',
    'time',
    '',
    [110, 128, 163],
  ],
  [
    'formerly',
    'Formerly',
    'Dores Medeiros gives directions by what used to be there. The GPS gives up first.',
    'Dores',
    'kensington-market',
    14,
    'clear',
    'score',
    'comfort',
    [90, 75, 60],
  ],
  [
    'arrivals',
    'Arrivals',
    'Five people, nine suitcases, a two-seat car, and a key that only fits one door in the city.',
    'Bev',
    'union-station',
    17.6,
    'clear',
    'score',
    'points',
    [270, 230, 180],
  ],
];

const AFTER: Record<string, string[]> = {
  'neville-park': ['double-double'],
  'last-car': ['neville-park'],
  flurries: ['bloor-shuttle'],
  formerly: ['one-plus-den', 'green-bin'],
  arrivals: ['formerly', 'last-car'],
  'next-year': ['five-hole'],
  chesterfield: ['one-plus-den'],
};

/** what stands on the shelf afterwards, as in data/missions/text.json */
const GIFTS: Record<string, string> = {
  'double-double': 'the cardboard tray',
  'neville-park': 'a permission form made out to you',
  'bloor-shuttle': 'a paper transfer',
  'five-hole': 'a puck',
  'one-plus-den': 'a box marked DEN',
  'eireann-quay': 'a bag of dulse',
  'vaughan-metropolitan-cottage': 'the key',
  'green-bin': 'one night in six, a raccoon on your wing at the garage',
  'st-patrick': 'a jar of chili oil',
  chesterfield: 'a cushion',
  'mas-camp': 'one feather',
  'wall-street': 'clapperboard',
  'next-year': 'a pennant reading "NEXT YEAR"',
  flurries: 'snow brush',
  'last-car': 'a cake of rosin',
  formerly: 'a light bulb from a sign that had 23,000',
  arrivals: 'a spare key',
};

/** call after the city is known: marks stand at real places. all = every souvenir is on the shelf */
export function stubMissions(ctx: Ctx, all = false): MissionApi {
  const list = ROWS.map(
    ([id, title, blurb, giver, start, hour, weather, metric, unit, [gold, silver, bronze]]) =>
      ({
        id,
        title,
        blurb,
        giver,
        start,
        hour,
        weather,
        metric,
        unit,
        medals: { gold, silver, bronze },
        unlockAfter: AFTER[id],
        reward: GIFTS[id],
        run: async () => {},
      }) as MissionDef,
  );
  const m: MissionApi = {
    name: 'missions',
    list,
    active: null,
    waypoint: null,
    progress: {
      'double-double': { best: 62.1, medal: 'silver' },
      'five-hole': { best: 218.42, medal: 'gold' },
      'one-plus-den': { best: 446200, medal: 'bronze' },
      'neville-park': {},
    },
    setWaypoint(p) {
      m.waypoint = p;
    },
    route: null,
    along: 0,
    noLine: false,
    offer: null,
    hint: null,
    countdown: null,
    marks: [],
    xp: 12850,
    rank: { index: 3, name: 'Renter', from: 10000, next: 18000 },
    souvenirs: all
      ? [...Object.values(GIFTS), 'a small elephant', 'an umbrella']
      : [GIFTS['double-double'], GIFTS['five-hole'], GIFTS['one-plus-den'], 'a small elephant'],
    stats: {},
    exportSave: () => '{}',
    importSave: () => true,
    resetSave() {},
    restart() {},
    async start(id) {
      m.active = list.find(x => x.id === id)!;
      ctx.bus.emit('mission', { id, phase: 'start' });
    },
    quit() {
      const id = m.active?.id ?? '';
      m.active = null;
      ctx.hud.objective(null);
      ctx.hud.timer(null);
      ctx.bus.emit('mission', { id, phase: 'quit' });
    },
  };
  m.marks = [
    ...list
      .slice(0, 12)
      .map(d => ({
        id: d.id,
        kind: 'mission' as const,
        title: d.title,
        pos: ctx.city.poi(d.start)?.pos ?? [0, 0, 0],
        done: !!m.progress[d.id]?.medal,
        medal: m.progress[d.id]?.medal,
        locked: !!AFTER[d.id],
      })),
    { id: 't1', kind: 'trap', title: 'Gord, Lake Shore', pos: [-900, 1, 1160], done: true, stars: 2 },
    { id: 'r1', kind: 'race', title: 'The U', pos: [180, 1, 900], done: false },
    { id: 'j1', kind: 'jump', title: 'Glen Road', pos: [1360, 1, -1700], done: false },
    { id: 'f1', kind: 'find', title: 'The Half House', pos: [-625, 15, -121], done: true },
  ];
  return m;
}

/** two streetcars near the player, one with its doors open */
export function trams(ctx: Ctx): TrafficAgent[] {
  const p = ctx.player,
    f = [-Math.sin(p.yaw), -Math.cos(p.yaw)],
    at = (a: number, s: number, doors: boolean, id: number): TrafficAgent => ({
      id,
      kind: 'streetcar',
      pos: [p.pos[0] + f[0] * a - f[1] * s, 0, p.pos[2] + f[1] * a + f[0] * s],
      vel: [0, 0, 0],
      yaw: p.yaw,
      half: [1.27, 1.9, 15],
      braking: doors,
      doors,
      route: '501',
    });
  return [at(70, 1.5, true, 1), at(-30, -3, false, 2)];
}

/** everything a busy moment puts on the display. n = skills in the chain so far */
const TRICKS: [string, number, 'drift' | 'near-miss' | 'speed' | 'clean' | 'smash'][] = [
  ['Excuse me', 100, 'near-miss'],
  ['Please move back · 501', 250, 'near-miss'],
  ['Made the yellow', 100, 'speed'],
  ['Pylon gate', 250, 'clean'],
  ['Queen Street special', 1000, 'clean'],
  ['Late for brunch', 250, 'speed'],
  ['Laneway', 500, 'clean'],
  ['Cone of shame', 50, 'smash'],
];

export function busy(ctx: Ctx, n: number, state: 'run' | 'bank' | 'lost' = 'run') {
  let base = 0;
  for (let i = 0; i < n; i++) {
    const [label, points, kind] = TRICKS[i % TRICKS.length];
    base += points;
    ctx.bus.emit('skill', { kind, points, label });
    ctx.bus.emit('chain', { base, mult: 1 + 0.25 * i, left: 3.1, max: 4.4, count: i + 1, state: 'run', last: label });
  }
  if (state !== 'run') ctx.bus.emit('chain', { base, mult: 1 + 0.25 * (n - 1), left: 0, max: 4.4, count: n, state });
}

export function mission(ctx: Ctx, id = 'double-double') {
  const m = ctx.missions;
  m.active = m.list.find(x => x.id === id)!;
  ctx.hud.objective('Take the tray up Bay to One Bloor West');
  ctx.hud.timer('1:42.3');
  ctx.hud.meter('temp', 'Coffee 64 °C', 0.62);
  ctx.hud.meter('spill', 'Spill', 0.86, true);
  ctx.hud.subtitle('Bev', "Queen's closed on your right. Since 2023. We don't talk about it, we just go round.", 60);
  ctx.bus.emit('toast', {
    title: 'Speed trap',
    body: '124 in a 90. Gord has written you down.',
    icon: 'radar',
    seconds: 60,
  });
}
