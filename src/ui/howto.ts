/** How to drive, and the credits. Two walls to read. The keys come from the player's own bindings, so the page is right
 *  after remapping too. */
import type { Ctx } from '../game/api';
import type { Bind, PlayerInput } from '../game/input';
import { h } from './dom';
import type { Nav } from './nav';
import { heading, keycap, Panel, prose, type Row } from './panel';
import { SCHEMES } from './wall';

/** What each control is good for. Several names in one row share a line. */
const KEYS: [group: string, rows: [Bind[], label: string, use: string][]][] = [
  [
    'Driving',
    [
      [
        ['throttle'],
        'Accelerate',
        'Open it as the steering comes straight. On a gamepad half a trigger is plenty in the rain.',
      ],
      [
        ['brake'],
        'Brake, reverse',
        'Brake in a straight line. Keep it pressed when the car stands and you go backwards.',
      ],
      [['steerLeft', 'steerRight'], 'Steer', 'Tap for a lane change, hold for a corner.'],
      [
        ['handbrake'],
        'Handbrake',
        'A short pull swings the tail round a tight corner. A long one turns the car round.',
      ],
      [
        ['shiftDown', 'shiftUp'],
        'Gears',
        'With automatic gears they are there for fun. With manual gears, change up when the line turns white.',
      ],
      [
        ['drs'],
        'Flatten the wing',
        'The wing lies down by itself on a straight and stands up when you brake. This does it by hand.',
      ],
    ],
  ],
  [
    'When it goes wrong',
    [
      [['rewind'], 'Rewind', 'Hold it to take back up to 25 seconds. It costs the skill line and nothing else.'],
      [['reset'], 'Back on the road', 'Puts the car on the nearest lane, facing the right way.'],
    ],
  ],
  [
    'Looking',
    [
      [['camera'], 'Change camera', 'Behind the car, further back, over the hood, from the seat, from the bumper.'],
      [['lookBack'], 'Look back', 'For as long as you hold it. Dragging the mouse or the right stick looks anywhere.'],
      [['photo'], 'Photo', 'Stops the world and hands you a camera.'],
      [['map'], 'Map', 'Every street, the stations you have found, and everything that can be started.'],
    ],
  ],
  [
    'In the city',
    [
      [['interact'], 'Start a mission', 'Stop in a ring on the road and hold it.'],
      [['horn'], 'Horn', 'For whoever is reading their phone at a green light.'],
      [['indicatorLeft', 'indicatorRight'], 'Signals', 'Nobody expects it. Everybody appreciates it.'],
      [['lights'], 'Lights', 'Low beam, high beam, off.'],
      [['radio'], 'Next radio station', 'Turn past the last one to switch it off.'],
    ],
  ],
  [
    'Playing with the light',
    [
      [['timeForward'], 'Move the sun', 'Hold it and watch the shadows walk across the street.'],
      [['weatherNext'], 'Next weather', 'Rain, fog, snow. Each one drives differently.'],
      [
        ['toggleGI'],
        'Bounced light',
        'The light that walls and streets throw back. Switch it off and look into the shade.',
      ],
      [
        ['splitGI'],
        'Compare bounced light',
        'One half of the picture with it, one half without. Drive a round like that.',
      ],
    ],
  ],
];

const CAR: [string, string][] = [
  [
    'The engine sits behind you',
    'Out of a corner it pushes like nothing else. Lift off in the middle of one and the tail comes round to say hello.',
  ],
  [
    'Brake first, then turn',
    'In a straight line, as late as you dare. Let go, turn in, and accelerate as the steering comes straight.',
  ],
  ['Change up on white', 'The rev line turns white at 8,700 rpm. Change down while you brake, not in the corner.'],
  [
    'Pull the handbrake where it is tight',
    'A short pull just before the corner swings the tail round, then straight back on the throttle.',
  ],
  [
    'The wing works by itself',
    'It lies flat on a straight and stands up when you brake. At 200 it presses the car down with 400 kilos.',
  ],
  [
    'Rails and wet paint are slippery',
    'Cross them straight and with a steady foot. In the rain, brake twice as early.',
  ],
  ['The line can be switched on', 'Settings, Driving: painted chevrons show where to brake and how hard.'],
  [
    'Too much at once?',
    'Settings, Driving has four styles. Sunday driver brakes and steers along with you, Track day leaves you alone.',
  ],
];

const CITY: [string, string][] = [
  [
    'A ring on the road is a mission',
    'Stop inside and hold the key. The map shows all of them, and Missions takes you straight to any start.',
  ],
  [
    'Open streetcar doors mean stop',
    'People step off into your lane. Wait two metres behind the doors until they close.',
  ],
  [
    'Skills add stations to the line on top',
    'Pass somebody close, slide, catch the yellow. Every different one makes the line worth more, a hard hit closes it.',
  ],
  ['The subway takes you across town', 'Drive past a station once and you can ride there from the map, from anywhere.'],
  [
    'Read the blue plate',
    'The street is on the plate, the neighbourhood on the tiles above it. People here give directions that way.',
  ],
  [
    'Nobody gets hurt',
    'People always jump out of the way. It costs you the skill line, and they will tell you what they think.',
  ],
  [
    'The sun stands where it really does',
    'For every hour and every date. Around 16 February and 25 October it sets straight down Queen Street.',
  ],
  ['There is no hurry', 'No fuel gauge, and no clock outside the missions. Take the long way.'],
];

export class HowTo {
  readonly panel: Panel;

  constructor(
    private ctx: Ctx,
    nav: Nav,
    back: () => void,
  ) {
    this.panel = new Panel(nav, {
      id: 'howto',
      name: 'How to drive',
      scheme: SCHEMES['st-george'],
      tabs: [
        ['keys', 'Controls'],
        ['car', 'The car'],
        ['city', 'The city'],
      ],
      onTab: id =>
        this.panel.fill(
          id === 'keys'
            ? this.keys()
            : (id === 'car' ? CAR : CITY).map(([t, why]) => ({
                el: h('div.row', { tabIndex: 0, data: { help: why } }, h('span.lab', null, t)),
                sync() {},
              })),
        ),
      back,
    });
  }

  private keys(): Row[] {
    const I = this.ctx.input as PlayerInput,
      was = I.device,
      name = (b: Bind, d: 'keyboard' | 'gamepad') => {
        I.device = d;
        const t = I.label(b as never);
        I.device = was;
        return t;
      };
    const caps = (l: Bind[]) => {
      const pad =
        l[0] === 'steerLeft'
          ? ['Left stick']
          : l.filter(b => b === 'reset' || I.keys?.[b]?.some(c => c.startsWith('Pad'))).map(b => name(b, 'gamepad'));
      return [
        h(
          'span',
          null,
          l.map(b => keycap(name(b, 'keyboard'))),
        ),
        h('span', null, pad.map(keycap)),
      ];
    };
    const names = () => h('span.caps', null, h('span', null, 'Keyboard'), h('span', null, 'Gamepad'));
    return KEYS.flatMap(([g, rows], i) => [
      i ? heading(g) : { el: h('div.row.head', null, h('span.lab', null, g), names()), sync() {} },
      ...rows.map(([l, label, use]) => ({
        el: h(
          'div.row.bind',
          { tabIndex: 0, data: { help: use } },
          h('span.lab', null, label),
          h('span.caps', null, caps(l)),
        ),
        sync() {},
      })),
    ]);
  }
}

/** what every module wrote down about the things it ships */
const NOTES = import.meta.glob('/docs/credits/*.md', { query: '?raw', import: 'default' }) as Record<
  string,
  () => Promise<string>
>;

const plain = (s: string) =>
  s
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_]+/g, '')
    .trim()
    .replace(/^"|"$/g, '');

/** Those notes are written for developers. The page takes the rows of their tables, without whatever names a file, and
 *  of the text what speaks of a licence. Works by the same people share a line. */
function sources(note: string): string[] {
  const out = new Map<string, string[]>(),
    rule = /^\|[\s|:-]+$/,
    lines = note.replace(/\s*\([^()]*`[^()]*\)/g, '').split('\n');
  lines.forEach((l, i) => {
    if (!l.startsWith('|')) {
      if (!/^#|`|:$/.test(l) && /licen[cs]e|CC0/i.test(l)) out.set(plain(l), []);
      return;
    }
    const [what, ...by] = l
      .split('|')
      .filter(c => c.trim() && !c.includes('`'))
      .map(plain);
    if (!by.length || rule.test(l) || rule.test(lines[i + 1] ?? '')) return;
    const who = by.join(/,|.{25}/.test(by[0]) ? '; ' : ', ');
    out.set(who, [...(out.get(who) ?? []), what]);
  });
  return [...out].map(([who, what]) => (what.length ? `${what.join(', ')}: ${who}` : who));
}

export class Credits {
  readonly panel: Panel;

  constructor(nav: Nav, back: () => void) {
    this.panel = new Panel(nav, {
      id: 'credits',
      name: 'Credits',
      scheme: SCHEMES.museum,
      keys: [{ key: 'up-down', text: 'Scroll' }],
      back,
    });
    this.panel.say('And thank you to everybody who has ever waited for the 501.');
    this.panel.fill(this.own());
    void this.rest();
  }

  private own(): Row[] {
    return [
      heading('The city'),
      prose(
        'Streets, buildings, rails, parks and place names come from OpenStreetMap, made by its contributors and shared under the Open Database Licence.',
      ),
      prose(
        'Contains information licensed under the Open Government Licence, Toronto: street trees, traffic signals, poles and building shapes from the City of Toronto.',
      ),
      heading('The letters'),
      prose(
        'The lettering on the walls was drawn for this game after the platforms of 1954. Everything you read is set in Jost by Owen Earl, SIL Open Font Licence.',
      ),
      heading('The engine'),
      prose(
        'Collisions are found by Rapier, made by Dimforge, Apache Licence 2.0. The light, the car, the city and the sound were written for this game.',
      ),
    ];
  }

  /** what two modules say in the same words is said once */
  private async rest() {
    const rows: Row[] = [],
      said = new Set<string>();
    for (const [f, load] of Object.entries(NOTES)) {
      if (f.endsWith('/ui.md')) continue;
      const note = await load().catch(() => ''),
        title = /^# (?:credits:?\s*)?(.+)/im.exec(note)?.[1] ?? '';
      const all = sources(note).filter(t => !said.has(t) && said.add(t));
      if (title && all.length) rows.push(heading(title[0].toUpperCase() + title.slice(1)), ...all.map(prose));
    }
    if (rows.length) this.panel.fill([...this.own(), ...rows]);
  }
}
