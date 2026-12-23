import type { Vec3 } from '../../core/math';
import type { Renderer } from '../../render/renderer';
import { M, Shapes } from './shapes';

/** Builds one of the test sets around (-12, y, 400) on Bay Street and returns camera position and target. y: height of
 *  the road there. */
export function addSet(r: Renderer, set: string, view: string, y = 0): number[] {
  const s = new Shapes(y),
    x = -12,
    z = 396,
    at = (c: number[]) => c.map((v, i) => (i % 3 === 1 ? v + y : v));
  if (set === 'balls') {
    // chrome from mirror to fully rough, then paint and glass
    for (let i = 0; i < 11; i++)
      s.ball([x - 4.5 + i * 0.9, 0.42, z], 0.4, { color: [0.95, 0.95, 0.95], rough: i / 10, metal: 1 });
    const c: Vec3[] = [
      [0.75, 0.03, 0.03],
      [0.02, 0.1, 0.35],
      [0.02, 0.02, 0.022],
      [0.9, 0.9, 0.88],
      [0.45, 0.47, 0.5],
    ];
    c.forEach((color, i) =>
      s.ball([x - 3.6 + i * 1.5, 1.6, z - 2], 0.65, {
        color,
        rough: 0.35,
        metal: i > 2 ? 0.4 : 0,
        model: M.carpaint,
        aux: 0.5,
      }),
    );
    s.ball([x + 4, 1.6, z - 2], 0.65, { color: [0.03, 0.035, 0.04], rough: 0.02, model: M.glass, aux: 0.35 });
    s.add(r, 'balls', { hf: false });
    return at(view === 'close' ? [x - 1.5, 1, z + 2.6, x - 1.8, 0.7, z] : [x, 1.55, z + 6.4, x, 1.0, z]);
  }
  if (set === 'paint') {
    const own = new Shapes(y);
    own.car([x, 0.02, z], 0, { color: [0.62, 0.02, 0.02], rough: 0.35, model: M.carpaint, aux: 0.4 });
    own.add(r, 'player');
    s.car([x + 3.4, 0.02, z - 3], 0, { color: [0.03, 0.03, 0.035], rough: 0.35, model: M.carpaint, aux: 0.4 });
    s.car([x - 3.4, 0.02, z - 4.5], 0, {
      color: [0.7, 0.71, 0.72],
      rough: 0.3,
      metal: 0.5,
      model: M.carpaint,
      aux: 0.7,
    });
    s.add(r, 'cars', { cube: true });
    return at(
      (
        { side: [x - 4.4, 1.1, z + 0.6, x, 0.7, z], front: [x - 2.2, 1.25, z - 5, x, 0.6, z] } as Record<
          string,
          number[]
        >
      )[view] ?? [x + 1.1, 1.75, z + 6.2, x, 0.75, z - 1],
    );
  }
  // wet: lanes of different roughness, signs, tail lamps and a lamp post to draw streaks
  [0.03, 0.08, 0.14, 0.22, 0.32, 0.45].forEach((rough, i) =>
    s.quad(
      [
        [x - 6 + i * 2, 0.012, z + 10],
        [x - 4 + i * 2, 0.012, z + 10],
        [x - 4 + i * 2, 0.012, z - 30],
        [x - 6 + i * 2, 0.012, z - 30],
      ],
      { color: [0.2, 0.2, 0.2], rough, model: M.wet, aux: 0.6 },
    ),
  );
  for (let i = 0; i < 6; i++) {
    const cx = x - 5 + i * 2;
    s.box([cx, 0.75, z - 16], [0.7, 0.12, 0.05], { color: [0.1, 0.1, 0.1], rough: 0.6 });
    for (const k of [-0.5, 0.5])
      s.box([cx + k, 0.75, z - 15.93], [0.12, 0.06, 0.02], { color: [1, 0.05, 0.03], rough: 0.4, emit: 20 });
    s.box([cx, 3.4, z - 24], [0.8, 0.35, 0.05], {
      color: (
        [
          [1, 0.2, 0.1],
          [0.1, 0.6, 1],
          [1, 0.8, 0.2],
          [0.9, 0.95, 1],
          [0.2, 1, 0.4],
          [1, 0.1, 0.6],
        ] as Vec3[]
      )[i],
      rough: 0.4,
      emit: 3,
    });
  }
  s.add(r, 'wet');
  return at(view === 'low' ? [x, 0.7, z + 9, x, 0.6, z - 20] : [x, 1.6, z + 9, x, 1.0, z - 20]);
}
