/** One schema -> WGSL struct text + byte offsets + typed writer. Keeps CPU and GPU structs in lock-step. */
export type FieldType =
  | 'f32'
  | 'u32'
  | 'i32'
  | 'vec2f'
  | 'vec3f'
  | 'vec4f'
  | 'vec4u'
  | 'vec2u'
  | 'mat4x4f'
  | `array<vec4f,${number}>`
  | `array<mat4x4f,${number}>`;

const BASE: Record<string, [number, number]> = {
  f32: [4, 4],
  u32: [4, 4],
  i32: [4, 4],
  vec2f: [8, 8],
  vec2u: [8, 8],
  vec3f: [16, 12],
  vec4f: [16, 16],
  vec4u: [16, 16],
  mat4x4f: [16, 64],
};

export class StructLayout<T extends Record<string, FieldType>> {
  readonly offsets = {} as Record<keyof T, number>;
  readonly size: number;
  readonly wgsl: string;

  constructor(
    readonly name: string,
    readonly fields: T,
  ) {
    let o = 0;
    const lines: string[] = [];
    for (const [k, t] of Object.entries(fields)) {
      const m = /^array<(\w+),(\d+)>$/.exec(t);
      const [al, sz] = m ? [16, BASE[m[1]][1] * +m[2]] : BASE[t];
      o = (o + al - 1) & ~(al - 1);
      (this.offsets as any)[k] = o;
      o += sz;
      lines.push(`  ${k}: ${t},`);
    }
    this.size = (o + 15) & ~15;
    this.wgsl = `struct ${name} {\n${lines.join('\n')}\n}\n`;
  }
}

/** CPU mirror of a uniform struct. set('name', x, y, z, w) or set('name', arrayLike). */
export class StructData<T extends Record<string, FieldType>> {
  readonly buf: ArrayBuffer;
  readonly f: Float32Array;
  readonly u: Uint32Array;

  constructor(readonly layout: StructLayout<T>) {
    this.buf = new ArrayBuffer(layout.size);
    this.f = new Float32Array(this.buf);
    this.u = new Uint32Array(this.buf);
  }

  set(k: keyof T, v: ArrayLike<number> | number, ...rest: number[]) {
    const o = this.layout.offsets[k] / 4,
      t = this.layout.fields[k] as string;
    const d =
      t.includes('u') && t !== 'mat4x4f' && !t.startsWith('array') && (t === 'u32' || t.endsWith('u'))
        ? this.u
        : this.f;
    if (typeof v === 'number') {
      d[o] = v;
      for (let i = 0; i < rest.length; i++) d[o + 1 + i] = rest[i];
    } else d.set(v as any, o);
  }

  /** write one element of an array<vec4f|mat4x4f,N> field */
  setAt(k: keyof T, i: number, v: ArrayLike<number>) {
    this.f.set(
      v as any,
      this.layout.offsets[k] / 4 + i * ((this.layout.fields[k] as string).includes('mat4') ? 16 : 4),
    );
  }

  get(k: keyof T, i = 0) {
    return this.f[this.layout.offsets[k] / 4 + i];
  }
}
