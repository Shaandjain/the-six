/** Who is loud in which camera: the table of docs/research/game-feel.md 14.1 in dB. 0 = the exhaust at 9000 rpm and
 *  full load heard from the chase camera (-14.5 LUFS). */
export const PARTS = ['exhaust', 'intake', 'gears', 'roll', 'slip', 'wind', 'echo', 'hits', 'city', 'radio'] as const;
export type View = Record<(typeof PARTS)[number], number>;
export const dB = (x: number) => Math.pow(10, x / 20);
const row = (...d: number[]) => Object.fromEntries(PARTS.map((k, i) => [k, dB(d[i])])) as View;

/** `hits` and `city` are steps from the chase camera, `radio` is the gain on a station that is mastered to -16 LUFS */
export const VIEWS: Record<string, View> = {
  chase: row(0, -9, -18, -12, -3, -8, -8, 0, 0, -8.5),
  chaseFar: row(-2, -12, -22, -14, -5, -9, -7, 0, 1, -8.5),
  hood: row(-5, -3, -12, -10, -3, -5, -10, 0, -1, -8.5),
  bumper: row(-8, -6, -14, -6, -2, -6, -11, 0, -2, -8.5),
  cockpit: row(-9, 0, -8, -11, -7, -8, -18, -4, -12, -6.5),
};

/** film, photo and scripted cameras hear like the chase camera, only from where they stand */
export const viewOf = (mode: string) => VIEWS[mode] ?? VIEWS.chase;
