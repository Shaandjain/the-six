// Shared by the vehicle surfaces: per-vehicle state, moving parts, lettering atlas. Tables mirror
// tools/vehicles/core.py and src/traffic/models.ts.
#include <common/math>
#include <common/hash>
#use frame, sampClamp
// ---- material classes (matword bits 0-5)
const V_PAINT = 0u;
const V_PAINT2 = 1u;
const V_PAINT3 = 2u;
const V_BLACK = 3u;
const V_GLOSSBLACK = 4u;
const V_CHROME = 5u;
const V_TYRE = 6u;
const V_RIM = 7u;
const V_DISC = 8u;
const V_CABIN = 9u;
const V_SEAT = 10u;
const V_UNDER = 11u;
const V_LAMP = 12u;
const V_REFLECTOR = 13u;
const V_LENS = 14u;
const V_PLATE = 15u;
const V_GRILLE = 16u;
const V_GLASSOPAQUE = 17u;
const V_DECAL = 18u;
const V_SIGN = 19u;
const V_RUBBER = 20u;
const V_STEEL = 21u;
const V_CLOTH = 22u;
const V_SKIN = 23u;
const V_ALU = 24u;
const V_STEP = 25u;
const V_SCREEN = 26u;
const V_BAG = 27u;
const V_GLASS = 28u;
const V_GLASSDARK = 29u;
const V_LENSCLEAR = 30u;
const V_LENSRED = 31u;
// ---- moving parts (bits 14-17)
const A_ROLL = 1u;
const A_STEER = 2u;
const A_DOORA = 3u;
const A_DOORB = 4u;
const A_PANTOLOW = 5u;
const A_PANTOUP = 6u;
const A_PANTOBOW = 7u;
const A_BELLOWS = 8u;
const A_WIPER = 9u;
const A_CRANK = 10u;
const A_PEDAL = 11u;
const A_THIGH = 12u;
const A_SHIN = 13u;
const A_FOOT = 14u;
const A_FORK = 15u;

// a: wheel spin, steer, doors (bikes: foot on the road), dirt | b: pantograph lower and upper angle, body pitch, roll
// | lamps: 16 channels x 8 bit | ids: hash, sign, flags (1 driven), wheel spin one frame ago (f32) | n0..2: next
// module in this module's space
struct VehState { a: vec4f, b: vec4f, lamps: vec4u, ids: vec4u, n0: vec4f, n1: vec4f, n2: vec4f }
// dims: half extents, least dirt | misc: tyre radius, tyre half width, module index, group (0 car, 1 heavy, 2 rail, 3
// bike) | wheels: centre, steer share | parts: 0-4 doors, 4-7 wipers or pantograph, all for bikes | skin: layer of the
// body map + 1 (0 none), length, height, half width it covers
struct VehType { dims: vec4f, misc: vec4f, wheels: array<vec4f, 8>, parts: array<vec4f, 8>, skin: vec4f }
@group(3) @binding(0) var<storage, read> vehStates: array<VehState>;
@group(3) @binding(1) var<storage, read> vehTypes: array<VehType>;
@group(3) @binding(2) var vehAtlas: texture_2d<f32>;
@group(3) @binding(3) var vehBodies: texture_2d_array<f32>;

struct Veh { hash: u32, slot: u32, ty: u32, parked: bool }
fn vehOf(tint: u32, seed: u32) -> Veh {
  let p = (seed >> 31u) == 1u;
  let slot = select(seed, 0u, p);
  return Veh(select(vehStates[slot].ids.x, seed & 0x7fffffffu, p), slot, tint >> 24u, p);
}
fn vh(v: Veh, k: u32) -> f32 { return hash1b(v.hash, k); }
/** how dirty this one is, 0..1; models.ts has the same line, so a parked car that is pushed away keeps its dirt */
fn ownDirt(v: Veh) -> f32 { let d = f32((v.hash >> 9u) & 1023u) / 1023.; return d * d; }

fn rotX(p: vec3f, a: f32) -> vec3f {
  let s = sin(a);
  let c = cos(a);
  return vec3f(p.x, p.y * c - p.z * s, p.y * s + p.z * c);
}
fn rotY(p: vec3f, a: f32) -> vec3f {
  let s = sin(a);
  let c = cos(a);
  return vec3f(p.x * c + p.z * s, p.y, p.z * c - p.x * s);
}
fn rotZ(p: vec3f, a: f32) -> vec3f {
  let s = sin(a);
  let c = cos(a);
  return vec3f(p.x * c - p.y * s, p.x * s + p.y * c, p.z);
}
fn smooth01(x: f32) -> f32 {
  let t = sat(x);
  return t * t * (3. - 2. * t);
}

fn rotAxis(v: vec3f, k: vec3f, a: f32) -> vec3f {
  let c = cos(a);
  return v * c + cross(k, v) * sin(a) + k * dot(k, v) * (1. - c);
}
/** shortest turn that carries direction a onto direction b */
fn rotOnto(v: vec3f, a: vec3f, b: vec3f) -> vec3f {
  let w = cross(a, b);
  return v + cross(w, v) + cross(w, cross(w, v)) / (1. + dot(a, b));
}

/** Bicycles: cranks turn with the rear wheel, each leg is a two-bone chain between hip and pedal, bars, fork and hands turn about the head tube.
 *  parts: 0 bottom bracket + crank length, 1 hip + thigh, 2 knee + shin, 3 ankle + gear, 4 point on the steering axis, 5 its direction, 6 ankle of the foot on the road. State a.z: 0 riding .. 1 stopped. */
fn bikePose(p0: vec3f, n0: vec3f, w: u32, an: u32, k: u32, v: Veh, spin: f32, pOut: ptr<function, vec3f>,
  nOut: ptr<function, vec3f>) {
  let S = vehStates[v.slot];
  let ty = v.ty;
  var p = p0;
  var n = n0;
  let B = vehTypes[ty].parts[0];
  let turn = spin * vehTypes[ty].parts[3].w;
  let L = vec3f(0., 0., -B.w);
  if (an == A_ROLL) {
    let c = vehTypes[ty].wheels[k - 1u].xyz;
    p = c + rotX(p - c, -spin);
    n = rotX(n, -spin);
  }
  if ((an == A_ROLL && k == 1u) || an == A_FORK) {
    let o = vehTypes[ty].parts[4].xyz;
    let ax = vehTypes[ty].parts[5].xyz;
    let a = S.a.y * select(f32(w >> 24u) / 255., 1., an == A_ROLL);
    p = o + rotAxis(p - o, ax, a);
    n = rotAxis(n, ax, a);
  }
  if (an == A_CRANK) {
    p = B.xyz + rotX(p - B.xyz, -turn);
    n = rotX(n, -turn);
  }
  if (an >= A_PEDAL && an <= A_FOOT) {
    let left = k == 2u;
    let mir = vec3f(select(1., -1., left), 1., 1.);
    let ph = turn + select(0., PI, left);
    let rest = B.xyz + L;
    let pedal = B.xyz + rotX(L, -ph);
    let A0 = vehTypes[ty].parts[3].xyz * mir;
    if (an == A_PEDAL) {
      p += pedal - rest;
    } else {
      let still = select(S.a.z, 0., left);
      let dip = .16 * sin(ph - .5) * (1. - still);
      let toe = mix(pedal, vehTypes[ty].parts[6].xyz - (A0 - rest), still);
      let A1 = toe + rotX(A0 - rest, dip);
      if (an == A_FOOT) {
        p = toe + rotX(p - rest, dip);
        n = rotX(n, dip);
      } else {
        let H = vehTypes[ty].parts[1].xyz * mir;
        let K0 = vehTypes[ty].parts[2].xyz * mir;
        let a = vehTypes[ty].parts[1].w;
        let b = vehTypes[ty].parts[2].w;
        let D = A1 - H;
        let d = min(length(D), a + b - .002);
        let u = normalize(D);
        let x = (a * a - b * b + d * d) / (2. * d);
        let f = normalize(vec3f(0., 0., -1.) + u * u.z);
        let K = H + u * x + f * sqrt(max(a * a - x * x, 0.));
        if (an == A_THIGH) {
          let r0 = normalize(K0 - H);
          let r1 = normalize(K - H);
          p = H + rotOnto(p - H, r0, r1);
          n = rotOnto(n, r0, r1);
        } else {
          let r0 = normalize(A0 - K0);
          let r1 = normalize(A1 - K);
          p = K + rotOnto(p - K0, r0, r1);
          n = rotOnto(n, r0, r1);
        }
      }
    }
  }
  let lean = S.b.w - .075 * S.a.z;
  *pOut = rotZ(p, lean);
  *nOut = rotZ(n, lean);
}

fn falling() -> f32 { return max(frame.weather.y, frame.night.w); }  // rain or snow in the air
/** x: length of a wiper period, y: seconds into it. A stroke out and back takes the first 1.15 s. */
fn wiperClock(v: Veh) -> vec2f {
  let T = mix(3.6, 1.15, sat(falling()));
  return vec2f(T, fract(frame.time.x / T + f32(v.hash & 255u) / 256.) * T);
}
/** Local animation of one vertex: wheels, steering, doors, pantograph, bellows, body lean. */
fn animate(p0: vec3f, n0: vec3f, w: u32, v: Veh, spin: f32, pOut: ptr<function, vec3f>, nOut: ptr<function,
  vec3f>) {
  var p = p0;
  var n = n0;
  let an = (w >> 14u) & 15u;
  let k = (w >> 10u) & 15u;
  let S = vehStates[v.slot];
  if (v.parked) {  // wheels rest at a random angle, some drivers leave the steering turned
    if (an == A_ROLL) {
      let c = vehTypes[v.ty].wheels[k - 1u];
      let a = vh(v, 40u + k) * TAU;
      p = c.xyz + rotX(p - c.xyz, a);
      n = rotX(n, a);
    }
    if ((an == A_ROLL || an == A_STEER) && vh(v, 50u) < .35) {
      let c = vehTypes[v.ty].wheels[k - 1u];
      let a = (vh(v, 51u) - .5) * .9 * c.w;
      p = c.xyz + rotY(p - c.xyz, a);
      n = rotY(n, a);
    }
    if (((w >> 22u) & 1u) == 1u) { p = vec3f(0., .4, 0.); }
    *pOut = p;
    *nOut = n;
    return;
  }
  if (vehTypes[v.ty].misc.w > 2.5) {
    bikePose(p0, n0, w, an, k, v, spin, pOut, nOut);
    return;
  }
  switch (an) {
    case A_ROLL, A_STEER: {
      let c = vehTypes[v.ty].wheels[k - 1u];
      var q = p - c.xyz;
      if (an == A_ROLL) {
        q = rotX(q, -spin);
        n = rotX(n, -spin);
      }
      let a = S.a.y * c.w;
      p = c.xyz + rotY(q, a);
      n = rotY(n, a);
    }
    // plug doors: out, then along the side
    case A_DOORA, A_DOORB: {
      let d = vehTypes[v.ty].parts[k];
      let o = S.a.z;
      p += vec3f(d.x * smooth01(o * 3.), 0., select(-1., 1., an == A_DOORB) * d.z * smooth01((o - .12) / .88));
    }
    case A_PANTOLOW: {
      let c = vehTypes[v.ty].parts[6].xyz;
      p = c + rotX(p - c, S.b.x);
      n = rotX(n, S.b.x);
    }
    case A_PANTOUP: {
      let c = vehTypes[v.ty].parts[6].xyz;
      let e = vehTypes[v.ty].parts[7].xyz;
      p = c + rotX(e - c, S.b.x) + rotX(p - e, S.b.y);
      n = rotX(n, S.b.y);
    }
    case A_PANTOBOW: {
      let c = vehTypes[v.ty].parts[6].xyz;
      let e = vehTypes[v.ty].parts[7].xyz;
      let t = vec3f(0., vehTypes[v.ty].parts[5].yz);
      p = c + rotX(e - c, S.b.x) + rotX(t - e, S.b.y) + p - t;
    }
    case A_BELLOWS: {
      let q = vec4f(p, 1.);
      let t = f32(w >> 24u) / 255.;
      p = mix(p, vec3f(dot(S.n0, q), dot(S.n1, q), dot(S.n2, q)), t);
      n = normalize(mix(n, vec3f(dot(S.n0.xyz, n), dot(S.n1.xyz, n), dot(S.n2.xyz, n)), t));
    }
    // arms swing in the plane of the glass, then every vertex returns to its height above the bent windscreen
    case A_WIPER: {
      let g = vehTypes[v.ty].parts[4];
      let O = vehTypes[v.ty].parts[5].xyz;
      let P = vehTypes[v.ty].parts[4u + k];
      let N = vec3f(0., g.xy);
      let U = vec3f(0., -g.y, g.x);
      let q = p - O;
      let u = dot(q, U);
      let u0 = dot(P.xyz - O, U);
      let l = vehTypes[v.ty].parts[7].x;
      let a = P.w * sq(sin(PI * sat(wiperClock(v).y / 1.15))) * step(.03, falling());
      let s = sin(a);
      let c = cos(a);
      let d = vec2f(p.x - P.x, u - u0);
      let e = vec2f(P.x + d.x * c - d.y * s, u0 + d.x * s + d.y * c);
      p = vec3f(0., O.yz) + vec3f(e.x, 0., 0.) + U * e.y + N *
        (dot(q, N) - l * u - g.w * u * u - g.z * p.x * p.x + l * e.y + g.w * e.y * e.y + g.z * e.x * e.x);
      n = rotAxis(n, N, -a);
    }
    default: {}
  }
  if (an != A_ROLL && an != A_STEER) {  // springs: the body leans, the wheels stay on the road
    let L = S.b.zw;
    let q = p - vec3f(0., .45, 0.);
    p = rotZ(rotX(q, L.x), L.y) + vec3f(0., .45, 0.);
    n = rotZ(rotX(n, L.x), L.y);
  }
  if (((w >> 22u) & 1u) == 1u && (S.ids.z & 1u) == 0u) { p = vec3f(0., .4, 0.); }
  *pOut = p;
  *nOut = n;
}

struct VIn {
  @location(0) pos: vec3f,
  @location(1) nrm: vec2f,
  @location(2) tan: vec2f,
  @location(3) uv: vec2f,
  @location(4) col: vec4f,
  @location(5) mat: u32,
  @builtin(instance_index) ii: u32
}
fn vehVertex(v: VIn, shrink: f32) -> VS {
  let I = getInstance(v.ii);
  let h = vehOf(I.tint, I.seed);
  let spin = vehStates[h.slot].a.x;
  let N = octDecode(v.nrm);
  var p: vec3f;
  var n: vec3f;
  animate(v.pos, N, v.mat, h, spin, &p, &n);
  p -= n * shrink;
  let m = v.mat & 63u;
  // turning parts report where they really were a frame ago: rims blur and legs stay sharp
  var q = p;
  let an = (v.mat >> 14u) & 15u;
  let was = bitcast<f32>(vehStates[h.slot].ids.w);
  if (!h.parked && was != spin && (an == A_ROLL || (an >= A_CRANK && an <= A_FOOT))) {
    var u: vec3f;
    animate(v.pos, N, v.mat, h, was, &q, &u);
  }
  // lamps need to know where the vehicle looks,
  var t = instDir(I, select(octDecode(v.tan), vec3f(0., 0., -1.), m == V_LAMP || m == V_SIGN));
  // panels how it stands
  if (onBody(v.mat)) {
    let L = select(vehStates[h.slot].b.zw, vec2f(0.), h.parked);
    t = quatOf(instDir(I, rotZ(vec3f(1., 0., 0.), L.y)), instDir(I, rotZ(rotX(vec3f(0., 1., 0.), L.x), L.y)),
      instDir(I, rotZ(rotX(vec3f(0., 0., 1.), L.x), L.y)));
  }
  return VS(instPoint(I, p), instPrevPoint(I, q), instNormal(I, n), vec4f(t, v.col.a), v.uv, vec4f(v.pos, 0.),
    vec4u(v.mat, I.tint, I.seed, pack4x8unorm(v.col)));
}

// ---- the smooth body behind the panels
fn onBody(w: u32) -> bool { return ((w >> 23u) & 1u) == 1u; }
fn turn(q: vec4f, v: vec3f) -> vec3f { return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
/** rotation given by its three columns as the vector part of a quaternion whose scalar part is not negative */
fn quatOf(x: vec3f, y: vec3f, z: vec3f) -> vec3f {
  let t = vec4f(x.x - y.y - z.z, y.y - x.x - z.z, z.z - x.x - y.y, x.x + y.y + z.z) + 1.;
  var q = vec4f(y.z - z.y, z.x - x.z, x.y - y.x, t.w);
  if (t.w < 1.) {
    if (t.y >= max(t.x, t.z)) {
      q = vec4f(x.y + y.x, t.y, y.z + z.y, z.x - x.z);
    } else if (t.x >= t.z) {
      q = vec4f(t.x, x.y + y.x, x.z + z.x, y.z - z.y);
    } else {
      q = vec4f(x.z + z.x, y.z + z.y, t.z, x.y - y.x);
    }
  }
  q = normalize(q);
  return select(q.xyz, -q.xyz, q.w < 0.);
}
/** Normal of the smooth body under a pixel, from the map that CarBody.normal_map() bakes. The mesh knows it only at its corners; between them a panel that mirrors the street would show its triangles.
 *  lp: position in body space, N: normal of the mesh, rot: quatOf() from the vertex stage, px: metres per pixel */
fn bodyNormal(ty: u32, lp: vec3f, N: vec3f, rot: vec3f, px: f32) -> vec3f {
  let T = &vehTypes[ty];
  let m = (*T).skin;
  let q = vec4f(rot, sqrt(max(0., 1. - dot(rot, rot))));
  let n = turn(vec4f(-q.xyz, q.w), N);
  let a = abs(n);
  let lod = clamp(log2(max(px, 1e-5) * 512. / m.y), 0., 3.);
  let h = .5 * exp2(lod);
  let e = vec3f(abs(lp.x) / m.w, lp.y / m.z, (lp.z + (*T).dims.z) / m.y);
  let r = select(0., 256., n.z > 0.);
  // seen from the front or the rear
  var c = vec2f(r + e.x * 256., 224. + e.y * 96.);
  var box = vec4f(r, 224., r + 256., 320.);
  // from the side, from above
  if (a.x >= max(a.y, a.z)) {
    c = vec2f(e.z * 512., e.y * 128.);
    box = vec4f(0., 0., 512., 128.);
  } else if (a.y >= a.z) {
    c = vec2f(e.z * 512., 128. + e.x * 96.);
    box = vec4f(0., 128., 512., 224.);
  }
  let p = textureSampleLevel(vehBodies, sampClamp, clamp(c, box.xy + h, box.zw - h) / vec2f(512., 320.),
    u32(max(m.x, 1.)) - 1u, lod).xy;
  let b = normalize(vec3f((1. - abs(p.x) - abs(p.y)) * clamp(lp.x * 96. / (m.w * h), -1., 1.), p));
  return turn(q, normalize(mix(n, b, smoothstep(.75, .90, dot(b, n)) * step(.5, m.x))));
}

/** 0 in summer, 1 when the streets are salted */
fn winterShare() -> f32 {
  let doy = frame.time.w;
  return max(smoothstep(325., 345., doy), 1. - smoothstep(80., 105., doy));
}
/** x: 1 on the windscreen of a vehicle in traffic, y: 1 inside the fans its wipers sweep */
fn windscreen(v: Veh, lp: vec3f) -> vec2f {
  let T = &vehTypes[v.ty];
  let r = (*T).parts[7];
  let m = (*T).misc;
  if (v.parked || r.y <= 0. || m.w > 2.5 || (m.w > 1.5 && m.z > .5)) { return vec2f(0.); }
  let g = (*T).parts[4];
  let q = lp - (*T).parts[5].xyz;
  let u = dot(q, vec3f(0., -g.y, g.x));
  if (u < -.02 || abs(dot(q, vec3f(0., g.xy)) - r.x * u - g.w * u * u - g.z * lp.x * lp.x) > .06) {
    return vec2f(0.);
  }
  return vec2f(1., smoothstep(.012, -.012, min(length(q) - r.y, length(lp - (*T).parts[6].xyz) - r.z)));
}

// ---- lettering
const ATLAS = 1024.;
const SIGN_Y = 954.;
/** coverage of the distance field at atlas position t (texels); fw = texels per pixel */
fn sdfInk(t: vec2f, fw: f32) -> f32 {
  let d = (textureSampleLevel(vehAtlas, sampClamp, t / ATLAS, clamp(log2(max(fw, 1e-3)) - 1.5, 0., 5.)).r - .5) * 16.;
  return smoothstep(-.5, .5, d / max(fw, .35));
}
/** 1 inside the unit square. Never leave early instead: the compiler then moves the fwidth behind that branch, where
 *  the outer half of a pixel quad is missing, and draws a line along the rim. */
fn unitCell(q: vec2f) -> f32 { return step(0., min(min(q.x, q.y), min(1. - q.x, 1. - q.y))); }
fn glyphInk(c: u32, q: vec2f, fw: f32) -> f32 {
  return sdfInk((vec2f(f32(c % 18u), f32(c / 18u)) + saturate(q)) * vec2f(52., 84.), fw) * unitCell(q);
}
fn wordInk(q: vec2f, r: vec4f, fw: f32) -> f32 {
  return sdfInk(r.xy + saturate(q) * r.zw, fw) * unitCell(q);
}
