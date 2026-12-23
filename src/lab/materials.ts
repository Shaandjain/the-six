import { lab, num, params } from './harness';
import { WorldMeshBuilder } from '../render/statics';
import { packOct, v3, type Vec3 } from '../core/math';
import { MAT, MATERIALS } from '../materials/table';
import { installMaterials } from '../materials';
import { extras } from './extras';

/** Material lab: every entry of data/materials.json on a 1 m ball and a 1 x 1 m slab, each with a board that throws a
 *  shadow over half of it.
 *  ?only=brick_red,limestone  close-up of a few   ?labels=0   ?weather=...   ?with=sky,gi */
lab(async ({ r, canvas }) => {
  await installMaterials(r);
  r.surfaces.register({
    name: 'ball',
    code: '/src/lab/material_ball.surface.wgsl',
    vertex: 'world',
    passes: ['gbuffer', 'shadow'],
  });
  const only = params.get('only')?.split(','),
    list = MATERIALS.map((m, i) => ({ m, i })).filter(({ m }) => !only || only.includes(m.name)),
    cols = Math.min(list.length, num('cols', 11)),
    b = new WorldMeshBuilder(),
    spots: { p: Vec3; name: string }[] = [];
  const quad = (p: Vec3[], n: Vec3, mat: number) => {
    const N = packOct(...n),
      q = p.map(v => b.vert(...v, N, 0, 0, mat));
    b.quad(q[0], q[1], q[2], q[3]);
  };
  list.forEach(({ m, i }, k) => {
    const x = ((k % cols) - (cols - 1) / 2) * 1.5,
      z = -Math.floor(k / cols) * 2.9,
      S = 48,
      base = b.n;
    for (let j = 0; j <= S; j++)
      for (let a = 0; a <= S * 2; a++) {
        const t = (j / S) * Math.PI,
          f = (a / S) * Math.PI,
          n: Vec3 = [Math.sin(t) * Math.cos(f), Math.cos(t), Math.sin(t) * Math.sin(f)];
        b.vert(x + n[0] * 0.5, 0.5 + n[1] * 0.5, z + n[2] * 0.5, packOct(...n), 0, 0, i);
      }
    for (let j = 0; j < S; j++)
      for (let a = 0; a < S * 2; a++) {
        const o = base + j * (S * 2 + 1) + a;
        b.quad(o, o + 1, o + S * 2 + 2, o + S * 2 + 1);
      }
    const h = 0.05,
      z0 = z + 1.62,
      z1 = z + 0.62,
      y1 = h + 0.12,
      n = v3.norm([0, 1, 0.12]);
    quad(
      [
        [x - 0.5, h, z0],
        [x + 0.5, h, z0],
        [x + 0.5, y1, z1],
        [x - 0.5, y1, z1],
      ],
      n,
      i,
    );
    quad(
      [
        [x - 0.5, 0, z0],
        [x + 0.5, 0, z0],
        [x + 0.5, h, z0],
        [x - 0.5, h, z0],
      ],
      [0, 0, 1],
      i,
    );
    const bx = x + 0.6;
    quad(
      [
        [bx, 0, z0],
        [bx, 0, z1],
        [bx, 0.55, z1],
        [bx, 0.55, z0],
      ],
      [1, 0, 0],
      MAT.concrete,
    );
    quad(
      [
        [bx, 0, z1],
        [bx, 0, z0],
        [bx, 0.55, z0],
        [bx, 0.55, z1],
      ],
      [-1, 0, 0],
      MAT.concrete,
    );
    spots.push({ p: [x, 0, z0 + 0.12], name: m.name });
  });
  const R = 40;
  quad(
    [
      [-R, 0, R],
      [R, 0, R],
      [R, 0, -R],
      [-R, 0, -R],
    ],
    [0, 1, 0],
    MAT.concrete,
  );
  r.statics.add({ surface: 'ball', ...b.build() });
  await extras(r);
  const rows = Math.ceil(list.length / cols),
    d = Math.max(cols * 1.1, rows * 3.1),
    mid = -(rows - 1) * 1.45 + 0.75;
  r.camera.pos = [0, d * 0.76 + 0.3, mid + d * 0.65];
  r.camera.target = [0, 0.3, mid];
  if (params.get('labels') !== '0')
    return (_dt, f) => {
      if (f !== 3) return;
      const M = r.camera.viewProjNJ;
      for (const { p, name } of spots) {
        const q = [0, 1, 3].map(k => M[k] * p[0] + M[4 + k] * p[1] + M[8 + k] * p[2] + M[12 + k]),
          e = document.createElement('div');
        e.textContent = name;
        e.style.cssText = `position:fixed;left:${((q[0] / q[2]) * 0.5 + 0.5) * canvas.clientWidth}px;top:${(0.5 - (q[1] / q[2]) * 0.5) * canvas.clientHeight}px;transform:translate(-50%,0);font:11px system-ui;color:#fff;text-shadow:0 0 3px #000,0 0 2px #000`;
        document.body.append(e);
      }
    };
});
