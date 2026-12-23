/** How a street dresses its shops. Shares and counts are table C of docs/research/streetscape.md (estimates from about
 *  150 photos). Its sections run from one cross street to the next; here the neighbourhood of a building tells the
 *  section. The first row that fits wins. */
export interface Habit {
  /** share of fronts with an awning */
  awning: number;
  /** signs of all kinds per 10 m of pavement */
  signs: number;
  /** of the signs besides the one on the fascia: upright boxes, boards of tenants upstairs; the rest are blades */
  tall: number;
  upstairs: number;
  /** share of these in Chinese or Korean */
  han: number;
  hangul: number;
}

const MIX = {
  quiet: { tall: 0, upstairs: 0, han: 0, hangul: 0 },
  main: { tall: 0.05, upstairs: 0.14, han: 0.01, hangul: 0 },
  market: { tall: 0.06, upstairs: 0.1, han: 0.08, hangul: 0 },
  yonge: { tall: 0.16, upstairs: 0.42, han: 0.04, hangul: 0.03 },
  china: { tall: 0.36, upstairs: 0.34, han: 0.8, hangul: 0 },
  korea: { tall: 0.3, upstairs: 0.38, han: 0, hangul: 0.75 },
};

/** street, neighbourhood, awnings %, signs per 10 m, mix */
const ROWS: readonly (readonly [RegExp | null, RegExp | null, number, number, keyof typeof MIX])[] = [
  [/^Kensington/, null, 60, 3, 'market'],
  [/^Augusta/, null, 45, 2.5, 'market'],
  [/^Spadina/, /^(Chinatown|Kensington|Alexandra|Grange|Baldwin)/, 35, 4, 'china'],
  [/^Spadina/, /^(King West|Entertainment|CityPlace|Queen West)/, 8, 1, 'main'],
  [/^Spadina/, null, 3, 0.3, 'quiet'],
  [/^Dundas Street W/, /^(Chinatown|Baldwin|Kensington|Alexandra)/, 33, 4.5, 'china'],
  [/^Dundas Street W/, /^(The Ward|Downtown|Bay-C|Financial)/, 5, 1.5, 'yonge'],
  [/^Dundas Street W/, null, 20, 2, 'main'],
  [/^Dundas Street E/, /^(Downtown|Garden)/, 5, 1.5, 'yonge'],
  [/^Dundas Street E/, null, 3, 0.5, 'quiet'],
  [null, /^(East )?Chinatown/, 32, 3, 'china'],
  [null, /^Kensington/, 40, 2.4, 'market'],
  [/^Yonge/, /^(Financial|St\. Lawrence)/, 5, 1, 'main'],
  [/^Yonge/, /^(Downtown|The Ward|Garden)/, 8, 3.4, 'yonge'],
  [/^Yonge/, null, 10, 3, 'yonge'],
  [/^Queen Street W/, /^(Financial|The Ward|Downtown)/, 2, 0.3, 'quiet'],
  [/^Queen Street W/, /^(Alexandra|Queen West|Graffiti)/, 25, 2.8, 'main'],
  [/^Queen Street W/, null, 22, 2.3, 'main'],
  [/^Queen Street E/, /^(Riverside|Lower Don)/, 30, 2, 'main'],
  [/^Queen Street E/, null, 13, 1.5, 'main'],
  [/^King Street W/, /^Financial/, 0, 0.2, 'quiet'],
  [/^King Street W/, /^(King West|Entertainment)/, 15, 1.3, 'main'],
  [/^King Street/, null, 8, 0.9, 'main'],
  [/^College/, /^(U of T|Downtown|Bay-C|Hospital|The Ward)/, 2, 0.4, 'quiet'],
  [/^College/, /^(Little|Dufferin|Brockton)/, 35, 2, 'main'],
  [/^College/, null, 20, 2, 'main'],
  [/^Bloor Street W/, /^(Koreatown|Seaton)/, 10, 3.5, 'korea'],
  [/^Bloor Street W/, /^(The Annex|Harbord|Mirvish)/, 25, 2.5, 'main'],
  [/^Bloor Street W/, /^(Yorkville|U of T|Bay-C)/, 4, 0.5, 'quiet'],
  [/^Bloor Street W/, null, 20, 2, 'main'],
  [/^Bloor Street E/, null, 2, 0.3, 'quiet'],
  [/^Front Street E/, null, 20, 1, 'main'],
  [
    /^(Front|Wellington|University|Bay|York|Elizabeth|Queens Quay|Bremner|Fort York|Harbour|Lake Shore|Jarvis)\b/,
    null,
    2,
    0.3,
    'quiet',
  ],
  [/^(Richmond|Adelaide)/, null, 6, 0.5, 'quiet'],
  [/^(Church|Parliament)/, /^(Church-W|Cabbage|St\. James)/, 30, 2, 'main'],
  [/^(Church|Parliament|Carlton|Bathurst|John)/, null, 10, 1, 'main'],
  [/^Ossington/, null, 25, 2, 'main'],
  [/^(Yorkville|Cumberland)/, null, 30, 1, 'main'],
  [/^(Danforth|Gerrard)/, /^(Riverdale|The Danforth)/, 30, 2, 'main'],
  [/^(Sherbourne|Dufferin|Liberty|Mill)/, null, 3, 0.4, 'quiet'],
  [
    null,
    /^(Financial|South Core|CityPlace|Hospital|Queen's Park|U of T|Harbourfront|East Bayfront|Fort York)/,
    3,
    0.4,
    'quiet',
  ],
  [null, null, 14, 1, 'main'],
];

const known = new Map<string, Habit>();

export function habit(street: string, hood: string): Habit {
  const key = street + '|' + hood;
  let h = known.get(key);
  if (!h) {
    const [, , awning, signs, mix] = ROWS.find(([a, b]) => (!a || a.test(street)) && (!b || b.test(hood)))!;
    known.set(key, (h = { awning: awning / 100, signs, ...MIX[mix] }));
  }
  return h;
}
