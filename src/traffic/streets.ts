/** What is known about single streets (docs/research/streetscape.md, table C): how busy they are compared with others
 *  of their class, how full the kerb is outside the rush hours, and how many more taxis than elsewhere. */
export interface Street {
  busy: number;
  kerb: number;
  cabs: number;
}

const KNOWN: readonly (readonly [RegExp, number, number, number])[] = [
  [/^Queen Street W/, 0.95, 0.75, 1],
  [/^Queen Street E/, 0.85, 0.6, 1],
  [/^King Street/, 0.75, 0.5, 4],
  [/^Dundas/, 1, 0.6, 1],
  [/^(College|Carlton)/, 1.1, 0.5, 1],
  [/^Bloor/, 1.1, 0.5, 2],
  [/^Front Street W/, 1.3, 0.1, 5],
  [/^Front Street E/, 1, 0.65, 2],
  [/^Wellington/, 0.8, 0.2, 3],
  [/^(Richmond|Adelaide)/, 1, 0.2, 2],
  [/^Queens Quay/, 0.8, 0.05, 2],
  [/^Spadina/, 1.3, 0.83, 1.5],
  [/^(University|Avenue)/, 1.4, 0.05, 2],
  [/^Bay Street/, 1.3, 0.05, 4],
  [/^Yonge/, 0.8, 0.1, 2],
  [/^Church/, 1, 0.68, 1.5],
  [/^Jarvis/, 1.5, 0.05, 1],
  [/^Sherbourne/, 1, 0.1, 1],
  [/^Parliament/, 1, 0.65, 1],
  [/^Bathurst/, 1.1, 0.05, 1],
  [/^Dufferin/, 1.1, 0.4, 1],
  [/^Ossington/, 0.7, 0.75, 1],
  [/^(Augusta|Kensington)/, 0.5, 0.85, 0.5],
  [/^(Yorkville|Cumberland)/, 1, 0.6, 3],
];

const OTHER: Street = { busy: 1, kerb: 0.6, cabs: 1 },
  seen = new Map<string, Street>();

export function street(name: string | undefined): Street {
  if (!name) return OTHER;
  let s = seen.get(name);
  if (!s) {
    const k = KNOWN.find(q => q[0].test(name));
    seen.set(name, (s = k ? { busy: k[1], kerb: k[2], cabs: k[3] } : OTHER));
  }
  return s;
}
