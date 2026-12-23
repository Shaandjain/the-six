/** A small top-down painter for headless runs: world metres in, PNG out. No GPU, no browser. */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

// 3x5 digits and a few signs, one octal digit per row
const FONT = {
  0: '75557',
  1: '26227',
  2: '71747',
  3: '71717',
  4: '55711',
  5: '74717',
  6: '74757',
  7: '71111',
  8: '75757',
  9: '75717',
  '-': '00700',
  '.': '00002',
  ':': '02020',
  S: '74717',
  L: '44447',
  R: '75765',
  U: '55557',
  x: '05250',
};

export class Sheet {
  /** centre and half height of the view in metres, picture size in pixels */
  constructor(cx, cz, half, w = 1200, h = 900) {
    this.w = w;
    this.h = h;
    this.k = h / (2 * half);
    this.x0 = cx - w / 2 / this.k;
    this.z0 = cz - half;
    this.px = new Uint8Array(w * h * 3).fill(24);
  }

  X(x) {
    return (x - this.x0) * this.k;
  }

  Z(z) {
    return (z - this.z0) * this.k;
  }

  dot(i, j, c, a = 1) {
    i |= 0;
    j |= 0;
    if (i < 0 || j < 0 || i >= this.w || j >= this.h) return;
    const o = (j * this.w + i) * 3;
    for (let q = 0; q < 3; q++) this.px[o + q] += (c[q] - this.px[o + q]) * a;
  }

  /** filled convex polygon, points in pixels */
  poly(p, c, a = 1) {
    let lo = 1e9,
      hi = -1e9;
    for (const [, y] of p) {
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
    for (let y = Math.max(0, Math.floor(lo)); y <= Math.min(this.h - 1, hi); y++) {
      let l = 1e9,
        r = -1e9;
      for (let i = 0; i < p.length; i++) {
        const [ax, ay] = p[i],
          [bx, by] = p[(i + 1) % p.length];
        if (ay > y !== by > y) {
          const x = ax + ((y - ay) / (by - ay)) * (bx - ax);
          l = Math.min(l, x);
          r = Math.max(r, x);
        }
      }
      for (let x = Math.max(0, Math.round(l)); x < Math.min(this.w, Math.round(r)); x++) this.dot(x, y, c, a);
    }
  }

  /** width in metres, at least a pixel */
  line(x0, z0, x1, z1, c, width = 0, a = 1) {
    const ax = this.X(x0),
      ay = this.Z(z0),
      bx = this.X(x1),
      by = this.Z(z1),
      L = Math.hypot(bx - ax, by - ay);
    if (Math.max(ax, bx) < 0 || Math.max(ay, by) < 0 || Math.min(ax, bx) > this.w || Math.min(ay, by) > this.h) return;
    const h = (width * this.k) / 2;
    if (h < 0.8) {
      for (let i = 0, n = Math.ceil(L) || 1; i <= n; i++)
        this.dot(ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n, c, a);
      return;
    }
    if (L < 1e-6) return;
    const nx = (-(by - ay) / L) * h,
      ny = ((bx - ax) / L) * h;
    this.poly(
      [
        [ax + nx, ay + ny],
        [bx + nx, by + ny],
        [bx - nx, by - ny],
        [ax - nx, ay - ny],
      ],
      c,
      a,
    );
  }

  path(P, c, width = 0, a = 1, step = 3) {
    for (let i = step; i < P.length; i += step) this.line(P[i - step], P[i - step + 2], P[i], P[i + 2], c, width, a);
  }

  /** oriented box, yaw as in the game */
  box(x, z, yaw, hw, hl, c, a = 1) {
    const f = [-Math.sin(yaw), -Math.cos(yaw)],
      r = [-f[1], f[0]];
    this.poly(
      [
        [1, 1],
        [1, -1],
        [-1, -1],
        [-1, 1],
      ].map(([u, v]) => [this.X(x + f[0] * hl * u + r[0] * hw * v), this.Z(z + f[1] * hl * u + r[1] * hw * v)]),
      c,
      a,
    );
  }

  text(x, z, s, c, k = 2) {
    let i0 = this.X(x) | 0;
    const j0 = this.Z(z) | 0;
    for (const ch of String(s)) {
      const g = FONT[ch];
      if (g)
        for (let r = 0; r < 5; r++)
          for (let b = 0; b < 3; b++)
            if (+g[r] & (4 >> b))
              for (let u = 0; u < k; u++) for (let v = 0; v < k; v++) this.dot(i0 + b * k + u, j0 + r * k + v, c);
      i0 += 4 * k;
    }
  }

  save(file) {
    const raw = Buffer.alloc((this.w * 3 + 1) * this.h);
    for (let y = 0; y < this.h; y++)
      Buffer.from(this.px.buffer, y * this.w * 3, this.w * 3).copy(raw, y * (this.w * 3 + 1) + 1);
    const chunk = (t, d) => {
        const b = Buffer.alloc(d.length + 12);
        b.writeUInt32BE(d.length, 0);
        b.write(t, 4, 'latin1');
        d.copy(b, 8);
        b.writeUInt32BE(zlib.crc32(b.subarray(4, d.length + 8)) >>> 0, d.length + 8);
        return b;
      },
      head = Buffer.alloc(13);
    head.writeUInt32BE(this.w, 0);
    head.writeUInt32BE(this.h, 4);
    head[8] = 8;
    head[9] = 2;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(
      file,
      Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        chunk('IHDR', head),
        chunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
        chunk('IEND', Buffer.alloc(0)),
      ]),
    );
    return file;
  }
}
