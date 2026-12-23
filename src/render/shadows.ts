import { frustumPlanes, mat4, v3, type Mat4, type Vec3 } from '../core/math';
import { makeTex, TU, type Tex } from '../gpu/textures';
import type { Camera } from './frame';

/** Stable cascaded sun shadows. Beyond the last cascade the height-shadow map (hfSun) takes over. */
export class Shadows {
  count = 3;
  splits = [16, 62, 240];
  res = 2048;
  tex!: Tex;
  layers: GPUTextureView[] = [];
  readonly vp: Mat4[] = [];
  readonly planes: Float32Array[] = [];
  texel = [0, 0, 0, 0];
  range = [1, 1, 1, 1];

  constructor(private d: GPUDevice) {
    this.alloc();
  }

  alloc() {
    this.tex?.tex.destroy();
    this.tex = makeTex(
      this.d,
      'shadowMap',
      this.res,
      this.res,
      'depth32float',
      TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING,
      { layers: this.count, view: { dimension: '2d-array' } },
    );
    this.layers = Array.from({ length: this.count }, (_, i) =>
      this.tex.tex.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }),
    );
    for (let i = 0; i < 4; i++) {
      this.vp[i] ??= mat4.identity();
      this.planes[i] ??= new Float32Array(24);
    }
  }

  update(cam: Camera, aspect: number, L: Vec3) {
    const t = Math.tan(cam.fovY / 2),
      f = cam.fwd;
    let n = cam.near;
    const up: Vec3 = Math.abs(L[1]) > 0.98 ? [1, 0, 0] : [0, 1, 0];
    for (let i = 0; i < this.count; i++) {
      const far = this.splits[i],
        k = (1 + aspect * aspect) * t * t;
      // smallest sphere around the frustum slice
      let c = 0.5 * (n + far) * (1 + k),
        r: number;
      if (c > far) {
        c = far;
        r = far * Math.sqrt(k);
      } else r = Math.hypot(far - c, far * Math.sqrt(k));
      r = Math.ceil(r * 8) / 8;
      const D = 900,
        texel = (2 * r) / this.res;
      const view = mat4.lookAt([0, 0, 0], v3.scale(L, -1), up); // light space looking along -L
      const ls = mat4.point(view, v3.mad(cam.pos, f, c));
      ls[0] = Math.round(ls[0] / texel) * texel;
      ls[1] = Math.round(ls[1] / texel) * texel;
      const o = mat4.ortho(ls[0] - r, ls[0] + r, ls[1] - r, ls[1] + r, -ls[2] - D, -ls[2] + D * 0.5);
      mat4.mul(o, view, this.vp[i]);
      this.texel[i] = texel;
      this.range[i] = D * 1.5;
      this.planes[i].set(frustumPlanes(this.vp[i]));
      this.planes[i].set([0, 0, 0, 1e9], 16); // casters between the sun and the slice always count
      n = far * 0.92;
    }
  }
}
