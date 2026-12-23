import { makeTex, TU, type Tex } from '../gpu/textures';

/** All screen-sized textures. Internal ("render") resolution unless noted. */
export interface Targets {
  w: number;
  h: number;
  outW: number;
  outH: number;
  gAlbedo: Tex;
  gNormal: Tex;
  gMaterial: Tex;
  gEmissive: Tex;
  gVelocity: Tex;
  depth: Tex;
  /** previous frame's depth copy (r32float) for disocclusion tests */
  prevDepth: Tex;
  prevNormal: Tex;
  hzb: Tex; // r32float, mip chain, max of reversed-Z = CLOSEST surface
  giDiffuse: Tex; // rgba16f: rgb = irradiance/PI (multiply by albedo), a = AO 0..1
  // rgba16f: rgb = pre-integrated incoming specular radiance (multiply by envBRDF), a = share of the AO it still lacks
  // (0 after the reflections module)
  giSpecular: Tex;
  // rgba16f lit scene, internal resolution. a = 1 where nothing transparent covers the opaque scene (forward surfaces
  // multiply it by 1 - alpha)
  hdr: Tex;
  // rgba16f after TAA/upscale, OUTPUT resolution. The post module alternates between two textures: look it up while
  // recording, never keep the view
  resolved: Tex;
  post: Tex; // rgba16f scratch, OUTPUT resolution
}

/** `old`: output-size textures are taken over from it when the output size stays the same, so dynamic resolution does
 *  not throw the TAA history away */
export function createTargets(d: GPUDevice, w: number, h: number, outW: number, outH: number, old?: Targets): Targets {
  const RT = TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING,
    S = TU.STORAGE_BINDING,
    C = TU.COPY_SRC | TU.COPY_DST,
    same = old && old.outW === outW && old.outH === outH ? old : undefined;
  const hw = Math.max(1, w >> 1),
    hh = Math.max(1, h >> 1),
    hm = 1 + Math.floor(Math.log2(Math.max(hw, hh)));
  return {
    w,
    h,
    outW,
    outH,
    gAlbedo: makeTex(d, 'gAlbedo', w, h, 'rgba8unorm-srgb', RT),
    gNormal: makeTex(d, 'gNormal', w, h, 'rg16snorm', RT | C),
    gMaterial: makeTex(d, 'gMaterial', w, h, 'rgba8unorm', RT),
    gEmissive: makeTex(d, 'gEmissive', w, h, 'rg11b10ufloat', RT),
    gVelocity: makeTex(d, 'gVelocity', w, h, 'rg16float', RT),
    depth: makeTex(d, 'depth', w, h, 'depth32float', RT),
    prevDepth: makeTex(d, 'prevDepth', w, h, 'r32float', RT | S),
    prevNormal: makeTex(d, 'prevNormal', w, h, 'rg16snorm', TU.TEXTURE_BINDING | C),
    hzb: makeTex(d, 'hzb', hw, hh, 'r32float', RT | S, { mips: hm }),
    giDiffuse: makeTex(d, 'giDiffuse', w, h, 'rgba16float', RT | S),
    giSpecular: makeTex(d, 'giSpecular', w, h, 'rgba16float', RT | S),
    hdr: makeTex(d, 'hdr', w, h, 'rgba16float', RT | S | C),
    resolved: same?.resolved ?? makeTex(d, 'resolved', outW, outH, 'rgba16float', RT | C),
    post: same?.post ?? makeTex(d, 'post', outW, outH, 'rgba16float', RT | C),
  };
}

export function destroyTargets(t: Targets, next?: Targets) {
  const kept = new Set(next ? Object.values(next) : []);
  for (const v of Object.values(t))
    if (v && typeof v === 'object' && 'tex' in v && !kept.has(v)) (v as Tex).tex.destroy();
}

export const GBUFFER_FORMATS: GPUTextureFormat[] = [
  'rgba8unorm-srgb',
  'rg16snorm',
  'rgba8unorm',
  'rg11b10ufloat',
  'rg16float',
];
