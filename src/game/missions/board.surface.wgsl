// Boards with words on them (parts_world.ts, board()): a small texture array filled from a canvas. Instance seed =
// layer, instance tint alpha = opacity.
@group(3) @binding(0) var boards: texture_2d_array<f32>;
@group(3) @binding(1) var boardSampler: sampler;
struct VIn {
  @location(0) pos: vec3f,
  @location(1) nrm: vec2f,
  @location(2) tan: vec2f,
  @location(3) uv: vec2f,
  @location(4) col: vec4f,
  @location(5) mat: u32,
  @builtin(instance_index) ii: u32
}
fn surfaceVertex(v: VIn) -> VS {
  let n = getInstance(v.ii);
  return VS(instPoint(n, v.pos), instPrevPoint(n, v.pos), instNormal(n, octDecode(v.nrm)),
    vec4f(instDir(n, octDecode(v.tan)), 1.), v.uv, vec4f(unpackColor(n.tint).a), vec4u(n.seed, 0u, 0u, 0u));
}
fn boardTexel(i: V2F) -> vec4f { return textureSample(boards, boardSampler, i.uv, i.ids.x); }
#if GHOST
// something that used to hang here: light without a surface, thin at the edges of every stroke
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  var s = defaultSurface();
  let t = boardTexel(i);
  s.albedo = vec3f(0.);
  s.normal = normalize(i.nrm);
  s.rough = 1.;
  s.emissive = t.rgb * GLOW;
  s.alpha = t.a * i.data.x;
  return s;
}
#else
fn surfaceAlpha(i: V2F) -> f32 { return boardTexel(i).a; }
fn surfaceFragment(i: V2F, front: bool) -> Surface {
  var s = defaultSurface();
  let t = boardTexel(i);
  s.normal = normalize(i.nrm) * select(-1., 1., front);
  s.albedo = select(vec3f(.28), t.rgb, front);
  s.rough = .42;
  return s;
}
#endif
