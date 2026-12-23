/** Minimal maths: column-major Float32Array(16) matrices, [x,y,z] tuples, [x,y,z,w] quaternions. */
export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];
export type Mat4 = Float32Array;

export const DEG = Math.PI / 180;
export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Frame-rate independent exponential approach. rate = 1/time-constant. */
export const damp = (a: number, b: number, rate: number, dt: number) => b + (a - b) * Math.exp(-rate * dt);
export const wrapPi = (a: number) => a - Math.PI * 2 * Math.floor((a + Math.PI) / (Math.PI * 2));

export const v3 = {
  add: (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  scale: (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s],
  mad: (a: Vec3, b: Vec3, s: number): Vec3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s],
  dot: (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a: Vec3) => Math.hypot(a[0], a[1], a[2]),
  dist: (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
  norm: (a: Vec3): Vec3 => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  },
  lerp: (a: Vec3, b: Vec3, t: number): Vec3 => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ],
};

export const quat = {
  identity: (): Quat => [0, 0, 0, 1],
  axis: (ax: Vec3, ang: number): Quat => {
    const s = Math.sin(ang / 2);
    return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(ang / 2)];
  },
  mul: (a: Quat, b: Quat): Quat => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ],
  conj: (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]],
  rot: (q: Quat, v: Vec3): Vec3 => {
    const [x, y, z, w] = q;
    const tx = 2 * (y * v[2] - z * v[1]),
      ty = 2 * (z * v[0] - x * v[2]),
      tz = 2 * (x * v[1] - y * v[0]);
    return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
  },
  norm: (q: Quat): Quat => {
    const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
    return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
  },
  slerp: (a: Quat, b: Quat, t: number): Quat => {
    let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    const s = d < 0 ? -1 : 1;
    d *= s;
    let k0 = 1 - t,
      k1 = t * s;
    if (d < 0.9995) {
      const th = Math.acos(d),
        sn = Math.sin(th);
      k0 = Math.sin((1 - t) * th) / sn;
      k1 = (Math.sin(t * th) / sn) * s;
    }
    return quat.norm([a[0] * k0 + b[0] * k1, a[1] * k0 + b[1] * k1, a[2] * k0 + b[2] * k1, a[3] * k0 + b[3] * k1]);
  },
  /** Heading 0 faces -Z (up Yonge); positive yaw turns left (counter-clockwise seen from above). */
  fromYaw: (yaw: number): Quat => [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)],
};

export const mat4 = {
  identity: (): Mat4 => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
  mul(a: Mat4, b: Mat4, out: Mat4 = new Float32Array(16)): Mat4 {
    const r = out === a || out === b ? new Float32Array(16) : out;
    for (let c = 0; c < 4; c++)
      for (let i = 0; i < 4; i++)
        r[c * 4 + i] = a[i] * b[c * 4] + a[4 + i] * b[c * 4 + 1] + a[8 + i] * b[c * 4 + 2] + a[12 + i] * b[c * 4 + 3];
    if (r !== out) out.set(r);
    return out;
  },
  fromQuatPos(q: Quat, p: Vec3, s: number | Vec3 = 1, out: Mat4 = new Float32Array(16)): Mat4 {
    const [x, y, z, w] = q,
      sx = typeof s === 'number' ? s : s[0],
      sy = typeof s === 'number' ? s : s[1],
      sz = typeof s === 'number' ? s : s[2];
    out[0] = (1 - 2 * (y * y + z * z)) * sx;
    out[1] = 2 * (x * y + z * w) * sx;
    out[2] = 2 * (x * z - y * w) * sx;
    out[3] = 0;
    out[4] = 2 * (x * y - z * w) * sy;
    out[5] = (1 - 2 * (x * x + z * z)) * sy;
    out[6] = 2 * (y * z + x * w) * sy;
    out[7] = 0;
    out[8] = 2 * (x * z + y * w) * sz;
    out[9] = 2 * (y * z - x * w) * sz;
    out[10] = (1 - 2 * (x * x + y * y)) * sz;
    out[11] = 0;
    out[12] = p[0];
    out[13] = p[1];
    out[14] = p[2];
    out[15] = 1;
    return out;
  },
  /** Reversed-Z, infinite far: depth 1 at the near plane, 0 at infinity. linear z = near / depth. */
  perspective(fovY: number, aspect: number, near: number, out: Mat4 = new Float32Array(16)): Mat4 {
    const f = 1 / Math.tan(fovY / 2);
    out.fill(0);
    out[0] = f / aspect;
    out[5] = f;
    out[11] = -1;
    out[14] = near;
    return out;
  },
  /** Orthographic, depth 0 near .. 1 far (used for shadows and the top-down height clipmap). */
  ortho(l: number, r: number, b: number, t: number, n: number, f: number, out: Mat4 = new Float32Array(16)): Mat4 {
    out.fill(0);
    out[0] = 2 / (r - l);
    out[5] = 2 / (t - b);
    out[10] = -1 / (f - n);
    out[12] = -(r + l) / (r - l);
    out[13] = -(t + b) / (t - b);
    out[14] = -n / (f - n);
    out[15] = 1;
    return out;
  },
  lookAt(eye: Vec3, target: Vec3, up: Vec3 = [0, 1, 0], out: Mat4 = new Float32Array(16)): Mat4 {
    const z = v3.norm(v3.sub(eye, target));
    const x = v3.norm(v3.cross(up, z));
    const y = v3.cross(z, x);
    out[0] = x[0];
    out[1] = y[0];
    out[2] = z[0];
    out[3] = 0;
    out[4] = x[1];
    out[5] = y[1];
    out[6] = z[1];
    out[7] = 0;
    out[8] = x[2];
    out[9] = y[2];
    out[10] = z[2];
    out[11] = 0;
    out[12] = -v3.dot(x, eye);
    out[13] = -v3.dot(y, eye);
    out[14] = -v3.dot(z, eye);
    out[15] = 1;
    return out;
  },
  invert(m: Mat4, out: Mat4 = new Float32Array(16)): Mat4 {
    const a = m,
      b00 = a[0] * a[5] - a[1] * a[4],
      b01 = a[0] * a[6] - a[2] * a[4],
      b02 = a[0] * a[7] - a[3] * a[4],
      b03 = a[1] * a[6] - a[2] * a[5];
    const b04 = a[1] * a[7] - a[3] * a[5],
      b05 = a[2] * a[7] - a[3] * a[6],
      b06 = a[8] * a[13] - a[9] * a[12],
      b07 = a[8] * a[14] - a[10] * a[12];
    const b08 = a[8] * a[15] - a[11] * a[12],
      b09 = a[9] * a[14] - a[10] * a[13],
      b10 = a[9] * a[15] - a[11] * a[13],
      b11 = a[10] * a[15] - a[11] * a[14];
    let d = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    d = d ? 1 / d : 0;
    const t = new Float32Array(16);
    t[0] = (a[5] * b11 - a[6] * b10 + a[7] * b09) * d;
    t[1] = (a[2] * b10 - a[1] * b11 - a[3] * b09) * d;
    t[2] = (a[13] * b05 - a[14] * b04 + a[15] * b03) * d;
    t[3] = (a[10] * b04 - a[9] * b05 - a[11] * b03) * d;
    t[4] = (a[6] * b08 - a[4] * b11 - a[7] * b07) * d;
    t[5] = (a[0] * b11 - a[2] * b08 + a[3] * b07) * d;
    t[6] = (a[14] * b02 - a[12] * b05 - a[15] * b01) * d;
    t[7] = (a[8] * b05 - a[10] * b02 + a[11] * b01) * d;
    t[8] = (a[4] * b10 - a[5] * b08 + a[7] * b06) * d;
    t[9] = (a[1] * b08 - a[0] * b10 - a[3] * b06) * d;
    t[10] = (a[12] * b04 - a[13] * b02 + a[15] * b00) * d;
    t[11] = (a[9] * b02 - a[8] * b04 - a[11] * b00) * d;
    t[12] = (a[5] * b07 - a[4] * b09 - a[6] * b06) * d;
    t[13] = (a[0] * b09 - a[1] * b07 + a[2] * b06) * d;
    t[14] = (a[13] * b01 - a[12] * b03 - a[14] * b00) * d;
    t[15] = (a[8] * b03 - a[9] * b01 + a[10] * b00) * d;
    out.set(t);
    return out;
  },
  point(m: Mat4, p: Vec3): Vec3 {
    const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    return [
      (m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w,
      (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w,
      (m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]) / w,
    ];
  },
  dir(m: Mat4, d: Vec3): Vec3 {
    return [
      m[0] * d[0] + m[4] * d[1] + m[8] * d[2],
      m[1] * d[0] + m[5] * d[1] + m[9] * d[2],
      m[2] * d[0] + m[6] * d[1] + m[10] * d[2],
    ];
  },
};

/** Six planes (a,b,c,d) with normals pointing inwards. Works for reversed-Z infinite and ortho matrices. */
export function frustumPlanes(vp: Mat4, out = new Float32Array(24)): Float32Array {
  const r = (i: number) => [vp[i], vp[4 + i], vp[8 + i], vp[12 + i]];
  const [x, y, z, w] = [r(0), r(1), r(2), r(3)];
  const P = [
    w.map((v, i) => v + x[i]),
    w.map((v, i) => v - x[i]),
    w.map((v, i) => v + y[i]),
    w.map((v, i) => v - y[i]),
    z,
    w.map((v, i) => v - z[i]),
  ];
  for (let i = 0; i < 6; i++) {
    const l = Math.hypot(P[i][0], P[i][1], P[i][2]);
    // infinite far plane degenerates to zero length: make it always pass
    const s = l > 1e-9 ? 1 / l : 0;
    out[i * 4] = P[i][0] * s;
    out[i * 4 + 1] = P[i][1] * s;
    out[i * 4 + 2] = P[i][2] * s;
    out[i * 4 + 3] = s ? P[i][3] * s : 1e9;
  }
  return out;
}

export function aabbInFrustum(pl: Float32Array, mn: ArrayLike<number>, mx: ArrayLike<number>): boolean {
  for (let i = 0; i < 6; i++) {
    const a = pl[i * 4],
      b = pl[i * 4 + 1],
      c = pl[i * 4 + 2];
    if (a * (a > 0 ? mx[0] : mn[0]) + b * (b > 0 ? mx[1] : mn[1]) + c * (c > 0 ? mx[2] : mn[2]) + pl[i * 4 + 3] < 0)
      return false;
  }
  return true;
}

/** Octahedral unit vector packed into two snorm16 (one u32). */
export function packOct(x: number, y: number, z: number): number {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let u = x / l,
    v = y / l;
  if (z < 0) {
    const uu = (1 - Math.abs(v)) * (u >= 0 ? 1 : -1);
    v = (1 - Math.abs(u)) * (v >= 0 ? 1 : -1);
    u = uu;
  }
  const a = Math.round(clamp(u, -1, 1) * 32767) & 0xffff,
    b = Math.round(clamp(v, -1, 1) * 32767) & 0xffff;
  return ((b << 16) | a) >>> 0;
}

/** Float to half. */
const _f = new Float32Array(1),
  _i = new Int32Array(_f.buffer);

export function toHalf(v: number): number {
  _f[0] = v;
  const x = _i[0];
  const s = (x >> 16) & 0x8000;
  let e = ((x >> 23) & 0xff) - 112;
  const m = x & 0x7fffff;
  if (e <= 0) {
    if (e < -10) return s;
    const mm = (m | 0x800000) >> (1 - e);
    return s | (mm >> 13);
  }
  if (e >= 31) return s | 0x7c00;
  return s | (e << 10) | (m >> 13);
}
