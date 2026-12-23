#include <common/weather>
#include </src/materials/ground_parts.wgsl>
// Paint, rails, covers and tar lying on the ground, drawn as decals. What uv means depends on the material:
// docs/modules/roads.md, "Vertices".
struct VIn {
  @location(0) pos: vec3f,
  @location(1) nrm: vec2f,
  @location(2) uv: vec2f,
  @location(3) mat: u32,
  @location(4) extra: u32
}
fn surfaceVertex(v: VIn) -> VS {
  let n = octDecode(v.nrm);
  let p = v.pos + n * .004;
  return VS(p, p, n, vec4f(planarTangent(n), 1.), v.uv, vec4f(abs(v.uv.y), 0., v.pos.xz - frame.camPos.xz),
    vec4u(v.mat, v.extra, bitcast<u32>(abs(v.uv.y)), 0u));
}

/** Glass beads send light back to the lamp it came from: bright for a viewer near the player's headlights, dull for
 *  everyone else. cd/m2 per 100 */
fn retro(p: vec3f, n: vec3f) -> f32 {
  let on = frame.night.x;
  if (on < .02) { return 0.; }
  let yaw = frame.carPos.w;
  let fwd = vec3f(-sin(yaw), 0., -cos(yaw));
  let lamp = frame.carPos.xyz + fwd * 1.9 + vec3f(0., .65, 0.);
  let l = p - lamp;
  let d2 = dot(l, l);
  let d = sqrt(d2) + 1e-3;
  let L = l / d;
  let side = dot(L, vec3f(-fwd.z, 0., fwd.x));
  let ahead = dot(L, fwd);
  let I = 14000. * smoothstep(.80, .985, ahead) * smoothstep(-.42, -.02, L.y) * exp(-side * side * 9.);
  let V = normalize(p - frame.camPos.xyz);
  // half the light is gone at 3 degrees between lamp and eye
  let back = acos(clamp(dot(L, V), -1., 1.)) / .05;
  return on * I / d2 * .0024 / (1. + back * back) * (1. - .75 * frame.weather.x);
}

fn surfaceFragment(i: V2F, front: bool) -> Surface {
  var s = defaultSurface();
  let mat = i.ids.x;
  let tint = unpackColor(i.ids.y);
  let ng = normalize(i.nrm);
  s.normal = ng;
  s.aux = 1.;
  s.ao = 0.;
  let p = i.wpos.xz;
  let dx = dpdx(i.data.zw);
  let dy = dpdy(i.data.zw);
  let f = max(length(dx), length(dy));
  let uvx = dpdx(i.uv);
  let uvy = dpdy(i.uv);
  let fv = max(length(vec2f(uvx.y, uvy.y)), 1e-5);
  let gu = worldGrad(uvx.x, uvy.x, dx, dy);
  let gv = worldGrad(uvx.y, uvy.y, dx, dy);
  let tu = vec3f(gu.x, 0., gu.y) / max(length(gu), 1e-5);
  let tv = vec3f(gv.x, 0., gv.y) / max(length(gv), 1e-5);
  let M = textureSampleGrad(weatherMask, sampRepeat, p / 32., dx / 32., dy / 32.);
  let K = textureSampleGrad(weatherMask, sampRepeat, rotK(p) / 7.3, rotK(dx) / 7.3, rotK(dy) / 7.3);
  let near = 1. - smoothstep(.01, .05, f);
  var slope = vec2f(0.);
  var porous = .25;
  // a ribbon drawn from edge to edge knows its own width; pieces cut by the ground mesh do not
  let hw = bitcast<f32>(i.ids.z);
  let ribbon = abs(hw - i.data.x) < .002;
  let e = select(9., hw - abs(i.uv.y), ribbon);
  if (mat == MAT_PAINT_WHITE || mat == MAT_PAINT_YELLOW) {
    // tyres grind the film off the tops of the stones first, then flakes break away, most of them along the edges
    // D: where the asphalt is old, the paint is too
    let t = noTile(materials[MAT_ASPHALT], p, dx, dy, M.a * .75 + K.a * .35 + K.r * .12);
    let W = textureSampleGrad(weatherMask, sampRepeat, p / 2.9, dx / 2.9, dy / 2.9);
    let bump = (t.height - .5) * near;
    let D = textureSampleLevel(weatherMask, sampRepeat, p / 520. + vec2f(.75, .83), 2.);
    let old = sat((1. - tint.a) * 1.4 + (M.a - .5) * .4 + (D.a - .5) * .6 + select(.20, .08, mat == MAT_PAINT_YELLOW));
    let film = 1.15 - old * .75 - (K.b * .55 + W.b * .45 - .5) * (.5 + .9 * old);
    let stones = mix(smoothstep(.15, .80, film), smoothstep(-.08, .08, film - .15 - .65 * t.height), near);
    let chip = clamp(f * 8., .02, .5);
    let whole = smoothstep(-chip, chip, 1.02 - old * .55 - W.b * .75 - K.b * .25 - bump * .10);
    let edge = smoothstep(-.004 - f * .7, .006 + f * .3, e + bump * .02 - old * .05 * smoothstep(.5, .95, W.b));
    let c = srgbToLinear(tint.rgb);
    let dye = mix(vec3f(luma(c)), c, .8) * mix(1.15, 1., luma(c));
    s.albedo = select(vec3f(.60, .595, .575), vec3f(.54, .31, .034), mat == MAT_PAINT_YELLOW) * dye *
      (1.02 - .38 * old) * (1. - .20 * K.b) * (1. + bump * .3);
    s.alpha = edge * stones * whole;
    s.emissive = s.albedo * retro(i.wpos, ng) * (1. - .6 * old);
    porous = .12;
  } else if (mat == MAT_RAIL_STEEL) {
    // girder rail, 11 cm: a dark brown head with one narrow running band, flangeway groove, lip; on a ribbon wider
    // than the rail (v beyond +-1) the black seal between steel and slab
    let x = i.uv.y * .055;
    let fx = max(fv * .055, 2e-4);
    let edgeOf = array<f32, 4>(-.053, .013, .043, .054);
    let head = smoothstep(edgeOf[0] - fx, edgeOf[0] + fx, x) * smoothstep(edgeOf[1] + fx, edgeOf[1] - fx, x);
    let groove = smoothstep(edgeOf[1] - fx, edgeOf[1] + fx, x) * smoothstep(edgeOf[2] + fx, edgeOf[2] - fx, x);
    let scratch = textureSampleGrad(matAlbedo, sampRepeat, vec2f(i.uv.x * .11, x * 14.),
      i32(materials[MAT_STEEL].ids.x), vec2f(uvx.x, uvx.y * .8) * vec2f(.11, 1.),
      vec2f(uvy.x, uvy.y * .8) * vec2f(.11, 1.)).g;
    let worn = line(x + .013, .024 + .012 * M.a, max(fx, .003));
    let tar = max(groove, smoothstep(-fx, fx, abs(x) - .0545));
    s.albedo = mix(vec3f(.060, .046, .037) * (.7 + .6 * K.b), vec3f(.46, .45, .44) * (.7 + .5 * scratch), worn);
    s.metal = mix(.15, .8, worn) * head;
    s.rough = mix(.70, .32 + .16 * scratch, worn);
    s.albedo = mix(s.albedo, vec3f(.022, .020, .019), tar);
    s.rough = mix(s.rough, .8, tar);
    s.metal *= 1. - tar;
    let tilt = head * clamp((x + .02) / .033, -1., 1.);
    slope = vec2f(0., -tilt * tilt * tilt * .35);
    s.alpha = select(1., smoothstep(-fx, fx + .008, (hw - abs(i.uv.y)) * .055 + (K.b - .5) * .03), ribbon && hw > 1.05);
    s.aux = 0.;
    s.ao = near * (1. - tar);
    porous = 0.;
  } else if (mat == MAT_STEEL || mat == MAT_RUST) {
    // cast-iron covers in their frames. gu, gv give the size: uv runs -1..1. h: 1 on iron, 0 in the cells that fill up
    // with grit
    let R = 1. / max(length(gu), 1e-4);
    let q = i.uv * R;
    let r = length(q);
    let round = mat == MAT_STEEL;
    let rim = select(R - max(abs(q.x), abs(q.y)), R - r, round);
    s.alpha = smoothstep(-f, f, rim);
    let gap = line(rim - .045, .009, max(f, .002));
    var h = 1.;
    var hole = 0.;
    if (round) {  // waffle of ribs, a ring, a blank name plate, four pick holes
      let c = .037;
      let v = abs(fract(q / c) - .5) * c;
      let m = max(v.x, v.y);
      let solid = max(smoothstep(.078, .072, rim),
        max(line(r - R * .52, .014, max(f, .002)),
        smoothstep(.003, -.003, max(abs(q.x) - R * .34, abs(q.y) - R * .13)))) ;
      let deep = (1. - solid) * step(.2, R);
      h = 1. - deep * (1. - smoothstep(.0122 - f * .5, .0132 + f * .5, m));
      slope = -sign(fract(q / c) - .5) * smoothstep(vec2f(.0105), vec2f(.0125), v) *
        smoothstep(vec2f(.0150), vec2f(.0130), v) * deep * .6;
      let pick = abs(abs(q) - R * vec2f(.26, .62));
      hole = step(max(pick.x, pick.y), .010) * step(.2, R);
    } else {  // gully grate with herringbone slots, so that no bicycle wheel falls in
      let a = (q.y + abs(q.x)) * .7071 / .056;
      let slot = smoothstep(.0145 + f * .5, .0125 - f * .5, abs(fract(a) - .5) * .056) *
        smoothstep(.010, .016, abs(q.x)) * smoothstep(.062, .070, rim);
      hole = slot * .97;
    }
    let shine = h * (.30 + .55 * smoothstep(.35, .75, M.b));
    let iron = mix(vec3f(.052, .045, .043), vec3f(.185, .172, .165), shine) * (.8 + .4 * K.b);
    s.albedo = mix(vec3f(.098, .087, .073) * (.6 + .8 * K.b), iron, h);
    s.albedo = mix(s.albedo, vec3f(.095, .062, .045), smoothstep(.65, .95, K.b) * .3);
    s.metal = .35 * shine;
    s.rough = mix(.85, .44, shine);
    hole = max(hole, gap * .85);
    s.albedo = mix(s.albedo, vec3f(.006), hole);
    s.metal *= 1. - hole;
    s.rough = mix(s.rough, .95, hole);
    slope *= near * (1. - hole);
    s.aux = 0.;
    s.ao = near;
    porous = .1;
  // tactile plates of cast iron on the curb ramps: rows of domes 6 cm apart, a seam every 61 cm
  } else if (mat == MAT_BRICK_DARK) {
    let v = (fract(i.uv / .06) - .5) * .06;
    let r = length(v);
    let top = smoothstep(.0125 + f * .5, .0105 - f * .5, r);
    let foot = smoothstep(.0195, .0165, r);
    slope = v / max(r, 1e-3) * (foot - top) * .7 * near;
    let seam = joints(i.uv.x, .61, .007, max(length(vec2f(uvx.x, uvy.x)), .002));
    s.albedo = vec3f(.37, .50, .48) * srgbToLinear(tint.rgb) * (.70 + .6 * K.b) * mix(.88, 1.5, top) * (1. - .7 * seam);
    s.metal = .3 * top;
    s.rough = mix(.70, .45, top);
    s.alpha = tint.a * smoothstep(-f, f, e);
    s.aux = 0.;
    s.ao = near;
    porous = .1;
  // a joint
  } else if (mat == MAT_CONCRETE_ROAD) {
    s.albedo = vec3f(.05, .045, .04);
    s.alpha = .75 * tint.a;
  }
  // sleepers, expansion joints of bridges: the plain material, each piece a little different
  else if (mat != MAT_ASPHALT_PATCH && mat != MAT_ASPHALT_NEW) {
    let t = sampleMaterialGrad(materials[mat], p, dx, dy);
    s.albedo = t.albedo * srgbToLinear(tint.rgb) * (.75 + .5 * K.a);
    s.rough = t.rough;
    s.metal = materials[mat].scale.z;
    s.alpha = smoothstep(-f, f + .004, e);
    slope = t.nrm.xy;
    s.ao = near;
    s.aux = 0.;
    porous = materials[mat].scale.w;
  } else if (ribbon && hw < .12) {  // tar poured along a crack or a joint
    s.albedo = vec3f(.027, .0265, .027) * (1. + K.b * .6);
    s.rough = .55 + .15 * K.b;
    s.alpha = smoothstep(-f, f + .003, e + (K.b - .5) * .02) * tint.a;
    s.ao = .8 * near;
    s.aux = 0.;
    porous = .5;
  } else {  // a square cut out and filled again
    let t = sampleMaterialGrad(materials[mat], p, dx, dy);
    let hem = line(e - .02, .045, max(f, .003)) * step(.4, M.b);
    s.albedo = mix(t.albedo * srgbToLinear(tint.rgb) * (.75 + .3 * K.a), vec3f(.024), hem * .9);
    s.rough = mix(t.rough, .6, hem);
    s.alpha = tint.a * smoothstep(-f, f + .004, e + (K.b - .5) * .012);
    slope = t.nrm.xy * (1. - .8 * hem);
    s.ao = near;
    s.aux = 0.;
    porous = .7;
  }
  if (s.ao > 0.) { s.normal = normalize(ng + tu * slope.x + tv * slope.y); }
  // ---- weather. Water film, gloss and ripples are already in the ground underneath: metal and tar only get their own
  // share
  let w = frame.weather;
  if (w.x > 0.) {
    let k = s.normal;
    soak(&s, sat(w.x * 1.3 - .2), porous, ng);
    if (s.aux < .5) {
      let depth = frame.weather2.x * .62 - (M.r * .60 + K.r * .40);
      let film = smoothstep(0., .014 + f * .25, depth);
      s.aux = max(s.aux, film);
      s.ao *= 1. - film;
    }
  }
  if (w.z > 0.) {
    let noise = K.b * .6 + M.r * .4;
    let d = .032 * w.z * 1.25 + (noise - .55) * .05 * (1.2 - w.z * .4);
    s.alpha *= 1. - smoothstep(0., .014 + f * .2, d + select(0., -.03, mat == MAT_RAIL_STEEL));
  }
  return s;
}
