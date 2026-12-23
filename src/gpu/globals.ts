import { setGlobalDeclarer } from './shader';
import { FrameLayout } from '../render/frame';
import { MaterialLayout } from '../materials/table';
import { BoxLayout, BuildingLayout, LightLayout } from '../render/structs';
import { SkyLayout } from '../sky/params';

/** Named global resources, all in bind group 0 with fixed binding numbers. A shader says `#use frame, shadow` and its
 *  pipeline gets a group-0 layout containing only those bindings. A pass that WRITES a resource must not #use it. */
type Kind = Omit<GPUBindGroupLayoutEntry, 'binding' | 'visibility'>;

interface Def {
  binding: number;
  decl: string;
  kind: Kind;
  vis: number;
}

const tex = (sampleType: GPUTextureSampleType = 'float', viewDimension: GPUTextureViewDimension = '2d'): Kind => ({
  texture: { sampleType, viewDimension },
});

export class Globals {
  private defs = new Map<string, Def>();
  private res = new Map<string, GPUBindingResource>();
  private layouts = new Map<string, GPUBindGroupLayout>();
  private groups = new Map<string, { v: number; g: GPUBindGroup }>();
  private version = new Map<string, number>();
  private keys = new WeakMap<object, { names: string[]; key: string }>();

  private keyOf(uses: Iterable<string>) {
    let k = this.keys.get(uses as object);
    if (!k) {
      const names = [...uses].sort();
      k = { names, key: names.join() };
      this.keys.set(uses as object, k);
    }
    return k;
  }

  constructor(private device: GPUDevice) {
    // struct types travel with the global that needs them, so `#use frame` is self-contained
    const structs: Record<string, string> = {
      frame: FrameLayout.wgsl,
      materials: MaterialLayout.wgsl,
      buildings: BuildingLayout.wgsl,
      lights: LightLayout.wgsl,
      boxes: BoxLayout.wgsl,
      sky: SkyLayout.wgsl,
    };
    setGlobalDeclarer(n => {
      const d = this.defs.get(n);
      if (!d) throw new Error(`#use of unknown global '${n}'`);
      return `${structs[n] ?? ''}@group(0) @binding(${d.binding}) ${d.decl}`;
    });
    const V = GPUShaderStage.VERTEX,
      F = GPUShaderStage.FRAGMENT,
      C = GPUShaderStage.COMPUTE,
      A = V | F | C,
      FC = F | C;
    const ro: Kind = { buffer: { type: 'read-only-storage' } };
    this.def('frame', 0, 'var<uniform> frame: Frame;', { buffer: { type: 'uniform' } }, A);
    this.def('sampRepeat', 1, 'var sampRepeat: sampler;', { sampler: { type: 'filtering' } }, FC); // aniso 8, wrap
    this.def('sampClamp', 2, 'var sampClamp: sampler;', { sampler: { type: 'filtering' } }, A); // trilinear, clamp
    this.def('sampNearest', 3, 'var sampNearest: sampler;', { sampler: { type: 'filtering' } }, FC);
    this.def('sampShadow', 4, 'var sampShadow: sampler_comparison;', { sampler: { type: 'comparison' } }, FC);
    this.def('shadowMap', 5, 'var shadowMap: texture_depth_2d_array;', tex('depth', '2d-array'), FC);
    // rgb albedo (sRGB view), a = height
    this.def('matAlbedo', 6, 'var matAlbedo: texture_2d_array<f32>;', tex('float', '2d-array'), FC);
    // rg normal xy, b roughness, a AO
    this.def('matNormal', 7, 'var matNormal: texture_2d_array<f32>;', tex('float', '2d-array'), FC);
    this.def('materials', 8, 'var<storage, read> materials: array<Material>;', ro, A);
    this.def('buildings', 9, 'var<storage, read> buildings: array<Building>;', ro, A);
    this.def('blueNoise', 10, 'var blueNoise: texture_2d_array<f32>;', tex('float', '2d-array'), FC); // 128x128x8 rgba8
    // octahedral sky radiance incl. clouds, no sun disc, mips = roughness
    this.def('skyPano', 11, 'var skyPano: texture_2d<f32>;', tex(), FC);
    this.def('transmittanceLut', 12, 'var transmittanceLut: texture_2d<f32>;', tex(), A);
    // froxel fog + aerial perspective: rgb inscatter, a transmittance
    this.def('aerial', 13, 'var aerial: texture_3d<f32>;', tex('float', '3d'), FC);
    this.def('hfHeight', 14, 'var hfHeight: texture_2d_array<f32>;', tex('unfilterable-float', '2d-array'), A);
    this.def('hfDeck', 15, 'var hfDeck: texture_2d_array<f32>;', tex('unfilterable-float', '2d-array'), A);
    this.def('hfId', 16, 'var hfId: texture_2d_array<u32>;', tex('uint', '2d-array'), A);
    this.def('hfSun', 17, 'var hfSun: texture_2d_array<f32>;', tex('float', '2d-array'), A);
    this.def('probeR', 18, 'var probeR: texture_3d<f32>;', tex('float', '3d'), A);
    this.def('probeG', 19, 'var probeG: texture_3d<f32>;', tex('float', '3d'), A);
    this.def('probeB', 20, 'var probeB: texture_3d<f32>;', tex('float', '3d'), A);
    this.def('brdfLut', 21, 'var brdfLut: texture_2d<f32>;', tex(), FC);
    this.def('lights', 22, 'var<storage, read> lights: array<Light>;', ro, FC);
    this.def('clusters', 23, 'var<storage, read> clusters: array<u32>;', ro, FC);
    // surroundings of the player car, prefiltered mips
    this.def('envCube', 24, 'var envCube: texture_cube<f32>;', tex('float', 'cube'), FC);
    this.def('hfAlbedo', 25, 'var hfAlbedo: texture_2d_array<f32>;', tex('float', '2d-array'), A);
    // lettering: shop signs, street names, billboards
    this.def('signAtlas', 26, 'var signAtlas: texture_2d_array<f32>;', tex('float', '2d-array'), FC);
    // tiling: r puddle height, g drip, b dirt, a large-scale variation
    this.def('weatherMask', 27, 'var weatherMask: texture_2d<f32>;', tex(), FC);
    // r = sun transmittance through clouds, projected along the sun onto y = 0, see frame.cloudMap
    this.def('cloudShadow', 28, 'var cloudShadow: texture_2d<f32>;', tex(), A);
    // dynamic occluders, frame.counts.x of them
    this.def('boxes', 29, 'var<storage, read> boxes: array<OBox>;', ro, FC);
    // src/sky/params.ts; all zero without the sky module
    this.def('sky', 30, 'var<uniform> sky: Sky;', { buffer: { type: 'uniform' } }, A);
    // clear-sky view tables: 0 sun, 1 sun haze without phase, 2 moon, 3 moon haze
    this.def('skyLut', 31, 'var skyLut: texture_2d_array<f32>;', tex('float', '2d-array'), FC);
    // low clouds, relightable: r sun, g sky, b ground light, a transmittance
    this.def('cloudDome', 32, 'var cloudDome: texture_2d_array<f32>;', tex('float', '2d-array'), FC);
    // tiling high cloud: r cirrus, g altocumulus, b large-scale mask
    this.def('cirrus', 33, 'var cirrus: texture_2d<f32>;', tex(), FC);
    // where each face of envCube was drawn from, w = 0: still empty. Read both through src/reflections/env.wgsl
    this.def('envFaces', 34, 'var<uniform> envFaces: array<vec4f, 6>;', { buffer: { type: 'uniform' } }, FC);
  }

  private def(name: string, binding: number, decl: string, kind: Kind, vis: number) {
    this.defs.set(name, { binding, decl, kind, vis });
  }

  set(name: string, r: GPUBindingResource) {
    if (!this.defs.has(name)) throw new Error('unknown global ' + name);
    this.res.set(name, r);
    this.version.set(name, (this.version.get(name) ?? 0) + 1);
  }

  has(name: string) {
    return this.res.has(name);
  }

  layout(uses: Iterable<string>): GPUBindGroupLayout {
    const { names, key } = this.keyOf(uses);
    let l = this.layouts.get(key);
    if (!l)
      this.layouts.set(
        key,
        (l = this.device.createBindGroupLayout({
          label: 'globals:' + key,
          entries: names.map(n => {
            const d = this.defs.get(n)!;
            return { binding: d.binding, visibility: d.vis, ...d.kind };
          }),
        })),
      );
    return l;
  }

  group(uses: Iterable<string>): GPUBindGroup {
    const { names, key } = this.keyOf(uses);
    let v = 0;
    for (const n of names) v += this.version.get(n) ?? 0;
    const c = this.groups.get(key);
    if (c && c.v === v) return c.g;
    const g = this.device.createBindGroup({
      label: 'globals:' + key,
      layout: this.layout(names),
      entries: names.map(n => {
        const r = this.res.get(n);
        if (!r) throw new Error(`global '${n}' has no resource yet`);
        return { binding: this.defs.get(n)!.binding, resource: r };
      }),
    });
    this.groups.set(key, { v, g });
    return g;
  }
}
