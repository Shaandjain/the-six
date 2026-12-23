/** Which of the moving boxes (cars, streetcars) stand where: a grid around the camera with one bit per box, so that a ray
 *  tests the few on its way and not all 128. Traced by boxgrid.wgsl. */
import { MAX_BOXES, type Renderer } from '../render/renderer';

const N = 32,
  CELL = 6,
  HEAD = 4,
  ROT = MAX_BOXES * 2;

export class BoxGrid {
  readonly buf: GPUBuffer;
  private cpu = new ArrayBuffer((HEAD + ROT + N * N * 4) * 4);
  private f = new Float32Array(this.cpu);
  private u = new Uint32Array(this.cpu);

  constructor(private r: Renderer) {
    this.buf = r.gpu.device.createBuffer({
      label: 'rf-boxgrid',
      size: this.cpu.byteLength,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
  }

  /** Call after everybody has pushed their boxes and before the renderer uploads them: bit numbers are positions in its
   *  list. */
  update() {
    const { f, u, r } = this,
      B = r.boxes,
      p = r.camera.pos,
      x0 = p[0] - (N * CELL) / 2,
      z0 = p[2] - (N * CELL) / 2,
      clip = (x: number) => Math.max(0, Math.min(N - 1, Math.floor(x / CELL)));
    if (B.length > MAX_BOXES)
      // the same choice the renderer makes
      B.sort((a, b) => Math.hypot(a.pos[0] - p[0], a.pos[2] - p[2]) - Math.hypot(b.pos[0] - p[0], b.pos[2] - p[2]));
    u.fill(0);
    f[0] = x0;
    f[1] = z0;
    f[2] = 1 / CELL;
    const n = (u[3] = Math.min(MAX_BOXES, B.length));
    for (let i = 0; i < n; i++) {
      const b = B[i],
        c = Math.cos(b.yaw),
        s = Math.sin(b.yaw),
        ex = Math.abs(c) * b.half[0] + Math.abs(s) * b.half[2] + 0.05,
        ez = Math.abs(s) * b.half[0] + Math.abs(c) * b.half[2] + 0.05,
        x = b.pos[0] - x0,
        z = b.pos[2] - z0;
      f[HEAD + i * 2] = c;
      f[HEAD + i * 2 + 1] = s;
      if (x + ex < 0 || z + ez < 0 || x - ex > N * CELL || z - ez > N * CELL) continue;
      const w = i >> 5,
        bit = 1 << (i & 31);
      for (let k = clip(z - ez); k <= clip(z + ez); k++)
        for (let j = clip(x - ex); j <= clip(x + ex); j++) u[HEAD + ROT + (k * N + j) * 4 + w] |= bit;
    }
    r.gpu.queue.writeBuffer(this.buf, 0, this.cpu);
  }

  destroy() {
    this.buf.destroy();
  }
}
