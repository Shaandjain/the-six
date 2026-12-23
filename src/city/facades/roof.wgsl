// ---- everything that faces up or down: roofs, copings on parapets, undersides of eaves and overhangs.
// Flat roofs lie in the frame of the building, so seams and rolls run along its walls. The covering comes from the
// wall word when the city knows it (bits 16-19), else from the style.
const COVERING = array<u32, 9>(99u, ROOF_SHINGLE, ROOF_SLATE, ROOF_METAL, ROOF_COPPER, ROOF_GLASS, ROOF_GRAVEL,
  ROOF_MEMBRANE, ROOF_GREEN);
const ROOF_TINT = array<vec3f, 9>(vec3f(.3, .28, .25), vec3f(.42, .42, .41), vec3f(.1, .1, .095),
  vec3f(.06, .06, .062), vec3f(.11, .115, .125), vec3f(.16, .165, .17), vec3f(.25, .4, .32), vec3f(.09, .1, .045),
  vec3f(.05));
fn topSide(N: vec3f, px: vec3f, py: vec3f) {
  let flat_ = abs(N.y) > .97;
  let t = select(normalize(vec3f(N.z, 0., -N.x) + vec3f(1e-5, 0., 0.)), vec3f(BB.axis.x, 0., BB.axis.y), flat_);
  let s = cross(N, t);
  let o = W.p - vec3f(BB.wallTint.a, 0., BB.trimTint.a);
  let q = vec2f(dot(o, t), dot(o, s));
  W.f = max(vec2f(length(vec2f(dot(px, t), dot(py, t))), length(vec2f(dot(px, s), dot(py, s)))), vec2f(2e-4));
  W.fp = max(W.f.x, W.f.y);
  // tongue-and-groove boards under eaves and porches, panels or concrete under bigger overhangs
  if (N.y < 0. || W.kind == KIND_SOFFIT) {
    let wood = BB.ids.x == FAM_HOUSE || BB.ids.x == FAM_RETAIL;
    let pitch = select(1.2, .09, wood);
    var m = matte(BB.trimTint.rgb * select(1., .9, wood), .6);
    m.alb *= (1. - .45 * covRep(q.y, pitch, 0., select(.012, .009, wood), W.f.y)) * (.88 + .2 * noise(q, vec2f(.6)).x);
    m.ao = .75;
    lay(1., m);
    return;
  }
  // coping: sheet metal or stone
  if (W.kind != KIND_ROOF) {
    var m = matte(mix(BB.trimTint.rgb, vec3f(.3), .35), .5);
    m.alb *= .85 + .25 * noise(q, vec2f(.4)).x;
    lay(1., m);
    return;
  }
  lay(1., roofMat(q, flat_));
}
fn roofMat(q: vec2f, flat_: bool) -> Mat {
  let own = u32(XX.roof.w);
  var ty = own;
  if (W.shop > 0u) { ty = COVERING[min(W.shop, 8u)]; }
  if (flat_ && ty >= ROOF_SHINGLE && ty <= ROOF_SLATE) {
    ty = ROOF_TAR;
  } else if (!flat_ && ty < ROOF_SHINGLE) {
    ty = ROOF_SHINGLE;
  }
  let big = noise(q, vec2f(.043));
  let mid = noise(q + 3.7, vec2f(.21));
  let fine = noise(q, vec2f(2.3));
  var m = matte(select(ROOF_TINT[ty] * (.8 + .4 * rnd(W.seed, 91u)), XX.roof.rgb, ty == own), .9);
  switch (ty) {
    case ROOF_SHINGLE, ROOF_SLATE: {  // courses that overlap, each tab its own grey, streaks where water runs
      let slate = ty == ROOF_SLATE;
      let r = bond(q, vec2f(select(.33, .25, slate), select(.143, .2, slate)), .006, .5, W.seed);
      let lap = covRep(q.y, select(.143, .2, slate), 0., .02, W.f.y);
      m.alb *= (1. + r.x * .36 + r.y * .14) * (1. - .45 * max(r.z, lap)) *
        mix(vec3f(1.), vec3f(1. + .3 * r.y, 1., 1. - .3 * r.y), f32(slate)) * (.8 + .4 * noise(q, vec2f(.33, .03)).y);
      m.n = vec3f(r.x * .06, -.06 * r.w, 1.);
      m.rough = select(.92, .55, slate);
    }
    case ROOF_METAL, ROOF_COPPER: {
      let s = covRep(q.x, .42, 0., .035, W.f.x);
      let run = noise(q, vec2f(.6, .05));
      m.alb *= mix(1., 1.25, s) * (.78 + .44 * run.y);
      m.rough = .42 + .2 * run.x;
      m.metal = select(.35, 0., ty == ROOF_COPPER);
      m.n = vec3f(s * .4, 0., 1.);
    }
    case ROOF_MEMBRANE: {
      let s = max(covRep(q.x, 1.98, 0., .07, W.f.x), covRep(q.y, 15., 0., .07, W.f.y));
      m.alb *= 1. - .16 * s;
      m.rough = .55;
      m.alb = mix(m.alb, vec3f(.16, .15, .135), .5 * smoothstep(.5, .8, big.x) * mid.x);
    }
    case ROOF_TAR: {
      let r = bond(q, vec2f(8., .92), .045, .4, W.seed);
      m.alb *= (1. + r.x * .35) * (1. - .3 * r.z) * (.85 + .3 * fine.z);
      m.rough = .82;
    }
    case ROOF_GREEN: {
      let k = mid.w * .6 + fine.w * .4;
      m.alb = mix(mix(vec3f(.05, .075, .025), vec3f(.13, .1, .05), smoothstep(.35, .7, k)), vec3f(.12, .045, .03),
        .5 * smoothstep(.6, .8, big.w)) * (.7 + .6 * fine.z);
      m.n = vec3f((fine.x - .5) * .6, 0., 1.);
    }
    case ROOF_GLASS: {
      let bar = max(covRep(q.x, 1.1, 0., .06, W.f.x), covRep(q.y, 2.4, 0., .08, W.f.y));
      m.alb = mix(vec3f(.05, .06, .062), XX.frame.rgb, bar);
      m.rough = mix(.06, .4, bar);
      m.f0 = mix(.1, .04, bar);
      m.emi = kelvin(3600.) * (.35 * (1. - bar) * litShare(BB.ids.z) * frame.night.x);
      return m;
    }
    // ballast, thin at the edges of the drifts, and here and there a path of pavers
    default: {
      m.alb *= .72 + .56 * fine.z;
      m.rough = .95;
      let bare = smoothstep(.62, .72, mid.w);
      m.alb = mix(m.alb, vec3f(.13, .128, .122) * (.8 + .4 * fine.x), bare * .7);
      let path = f32(rnd(W.seed, 92u) < .4) * cov(q.y - (rnd(W.seed, 93u) - .5) * BB.axis.w, -.61, .61, W.f.y);
      if (path > 0.) {
        let r = bond(q, vec2f(.61), .012, 0., W.seed);
        m.alb = mix(m.alb, vec3f(.36, .35, .33) * (1. + r.x * .16) * (1. - .5 * r.z), path);
      }
    }
  }
  if (flat_) {  // repairs in squares of newer or older felt, dust where puddles dry, skylights on low old buildings
    let cell = floor(q / vec2f(5.3, 4.1));
    let h = hash2f(W.seed, hashI2(vec2i(cell), 5u));
    let g = hash2f(W.seed ^ 77u, hashI2(vec2i(cell), 6u));
    let at = q - (cell + .5) * vec2f(5.3, 4.1) - (g - .5) * vec2f(1.6, 1.);
    if (ty == ROOF_TAR || ty == ROOF_MEMBRANE) {
      let sz = vec2f(.5 + 1.1 * g.y, .4 + .9 * g.x);
      let c = cov2(at, -sz, sz, W.f) * f32(h.x < .3);
      m.alb *= mix(1., select(.68, 1.5, h.y > .5), c);
    }
    let pond = smoothstep(.56, .6, big.x) * (1. - smoothstep(.64, .74, big.x));
    m.alb = mix(m.alb, vec3f(.2, .185, .16), .3 * pond);
    m.rough = mix(m.rough, .12, smoothstep(.62, .7, big.x) * frame.weather.x);
    if (h.x > .95 && (BB.ids.x == FAM_RETAIL || BB.ids.x == FAM_WAREHOUSE)) {
      let sz = vec2f(1.15, .6);
      let c = cov2(at, -sz, sz, W.f);
      let glass = cov2(at, .07 - sz, sz - .07, W.f) * (1. - covRep(at.x + 1.15, .77, 0., .05, W.f.x));
      m.alb = mix(m.alb, vec3f(.4, .4, .39), c);
      m.alb = mix(m.alb, vec3f(.05), glass);
      m.rough = mix(m.rough, .07, glass);
      m.f0 = mix(.04, .07, glass);
    }
  }
  m.alb *= 1. + ((big.x - .5) * .5 + (mid.x - .5) * .25) * select(.45, 1., flat_);
  return m;
}
