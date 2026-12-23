#use frame, blueNoise
// Spatio-temporal blue noise: 128x128x8 rgba8, golden-ratio shifted over time so 64+ frames stay well distributed.
fn blue4(p: vec2u, salt: u32) -> vec4f {
  let f = frame.frameIdx.x;
  let l = (f + salt * 3u) & 7u;
  let o = vec2u(salt * 37u, salt * 71u);
  let n = textureLoad(blueNoise, (p + o) & vec2u(127u), l, 0);
  return fract(n + f32((f >> 3u) & 63u) * vec4f(.61803399, .75487767, .56984029, .43827484));
}
fn blue2(p: vec2u, salt: u32) -> vec2f { return blue4(p, salt).xy; }
