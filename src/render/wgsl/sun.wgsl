// The low sun: how much of its disc can be seen from a place (baked for the whole stage, docs/sun.md), the shadow of the car, the share of the sun in the haze. Needs frame.wgsl and ends.wgsl (behind the ends of the stage the shadows of the mirrored forest are read at the original place).
//
// Group 0:  6 carSunMap   the car seen from the sun, reversed depth, new in every frame
//           7 S           SunU, written by src/render/sun.ts; all zero = no trees and no car in front of the sun
//           8 sunVolume   [u, a, layer]: visibility 0..1 up to 24 m above the ground; u = metres across the sun, a = metres towards the sun, layers = uneven steps of the height above the ground
//           9 sunGround   the same just above road and land, much finer
//          15 sunHeight   height of the smoothed ground in metres
// All of it works in vertex, fragment and compute shaders. rel = world - V.cam as everywhere.
@group(0) @binding(6) var carSunMap: texture_depth_2d_array;
@group(0) @binding(8) var sunVolume: texture_3d<f32>;
@group(0) @binding(9) var sunGround: texture_2d<f32>;
@group(0) @binding(15) var sunHeight: texture_2d<f32>;
@group(0) @binding(17) var woodMap: texture_depth_2d_array;                // only on a map: everything that stands around the camera seen from the sun, a near and a wide picture (src/render/map_sun.ts), reversed depth

/** A part of the stage: corner (u, a) and 1 / size in metres; corner and size inside of the volume and of the heights. */
struct SunBox { box: vec4f, vol: vec4f, hgt: vec4f }
/** 368 bytes */
struct SunU {
  right: vec4f,          // xy = horizontal unit vector to the right of the sun; z = 1: this sun is baked, 0: it is not; w = layers per log(1 + height)
  ahead: vec4f,          // xy = horizontal unit vector towards the sun; z = 1 / number of layers; w = metres that solid things look ahead (their own shadow is in the volume too)
  fine: SunBox,          // where this sun shines in the game
  wide: SunBox,          // the whole stage, coarse
  mean: vec4f,           // the wide box once more, blurred over 16 m: place in the volume
  grd: vec4f,            // the fine box in the map of the ground: corner and size
  edge: vec4f,           // 1 / width of the soft border of the fine box, in parts of the box; half a texel of the wide box
  car: mat4x4f,          // world to the map of the car
  carSize: vec4f,        // width of the map in metres, depth of the map in metres, 1 = there is a map, half angle of the sun
  woodR: vec4f,          // on a map: axis of the pictures of the wood, to the right of the sun; w = 1: they are there
  woodU: vec4f,          // the other axis, up across the light; w = tangent of the angle by which a shadow widens
  woodD: vec4f,          // towards the sun; w = depth of the near picture in metres
  wood: array<vec4f, 2>, // middle of the near and of the wide picture in the world; w = half of its width in metres
  woodH: vec4f,          // half of their height in metres; depth of the wide one; free
  cut: vec4f,            // x = strips into which the fine box is cut along u, because no texture is that wide (1 = whole); yzw = way down from one strip to the next in the volume, the heights and the map of the ground
}
@group(0) @binding(7) var<uniform> S: SunU;

// ---------------------------------------------------------------- shadows of the forest
fn sun_ua(p: vec3f) -> vec2f { return vec2f(dot(p.xy, S.right.xy), dot(p.xy, S.ahead.xy)); }
/** Place of q (0..1 in the fine box) in a texture where the box lies in strips below each other. */
fn sun_strip(q: vec2f, r: vec4f, down: f32) -> vec2f { let k = clamp(floor(q.x * S.cut.x), 0, S.cut.x - 1); return r.xy + q * r.zw + vec2f(-r.z / S.cut.x, down) * k; }
fn sun_read(q: vec2f, vol: vec4f, height: f32) -> f32 { return sun_volume(vol.xy + q * vol.zw, height); }
fn sun_volume(at: vec2f, height: f32) -> f32 { return textureSampleLevel(sunVolume, linearClamp, vec3f(at, (log(1 + max(height, 0)) * S.right.w + .5) * S.ahead.z), 0).r; }
fn sun_land(q: vec2f, hgt: vec4f) -> f32 { return textureSampleLevel(sunHeight, linearClamp, hgt.xy + q * hgt.zw, 0).r; }
/** Place in the fine box, 0..1 inside; 1 in its middle, 0 at its border. */
fn sun_fine(ua: vec2f) -> vec2f { return (ua - S.fine.box.xy) * S.fine.box.zw; }
fn sun_inside(q: vec2f) -> f32 { let e = min(q, 1 - q) * S.edge.xy; return sat(min(e.x, e.y) - .15); }
fn sun_wide(ua: vec2f) -> vec2f { return clamp((ua - S.wide.box.xy) * S.wide.box.zw, S.edge.zw, 1 - S.edge.zw); }
// ---------------------------------------------------------------- shadows on a map: two pictures from the sun that go along with the camera
/** Which picture shows the place: 0 = near, 1 = wide, 2 = none. */
fn wood_layer(p: vec3f, soft: f32) -> u32 { for (var k = 0u; k < 2u; k++) { let q = p - S.wood[k].xyz; if (abs(dot(q, S.woodR.xyz)) < S.wood[k].w * soft && abs(dot(q, S.woodU.xyz)) < S.woodH[k] * soft) { return k; } } return 2u; }
struct WoodPlace { uv: vec2f, z: f32, step: vec2f, deep: f32 }                                    // step = uv per metre, deep = metres of depth
fn wood_place(p: vec3f, k: u32) -> WoodPlace {
  let q = p - S.wood[k].xyz; let half = vec2f(S.wood[k].w, S.woodH[k]); let deep = select(S.woodD.w, S.woodH.z, k == 1u); let step = .5 / half; let near = select(.45, 1.3, k == 1u);
  return WoodPlace(vec2f(.5) + vec2f(dot(q, S.woodR.xyz), -dot(q, S.woodU.xyz)) * step, .5 + (dot(q, S.woodD.xyz) + near) / deep, step, deep);
}
/** Beyond both pictures: as much light as the wood lets through on average. */
fn wood_far(p: vec3f) -> f32 { var o = openness(p.xy); if (town()) { let k = sat((p.z - 3) / max(textureSampleLevel(openMap, linearClamp, town_uv(p.xy), 0.0).b * 40, 4.0)); o = mix(o, 1, k); } return .10 + .85 * o * o; }
fn wood_tap(p: vec3f) -> f32 { let k = wood_layer(p, .97); if (k > 1u) { return wood_far(p); } let q = wood_place(p, k); return textureSampleCompareLevel(woodMap, shadowCompare, q.uv, k, q.z); }
/** For vertices: four reads around the place. */
fn wood_soft(p: vec3f) -> f32 { let k = wood_layer(p, .96); if (k > 1u) { return wood_far(p); } let q = wood_place(p, k); let r = q.step * select(.16, .42, k == 1u); var s = 0.0; for (var i = 0u; i < 4u; i++) { let e = vec2f(f32(i & 1u) * 2 - 1, f32(i >> 1u) * 2 - 1); s += textureSampleCompareLevel(woodMap, shadowCompare, q.uv + (e + e.yx * vec2f(.4, -.4)) * r, k, q.z); } return s * .25; }
/** For pixels: the shadow gets softer with the distance to what throws it. */
fn wood_lit(p: vec3f, pix: vec2f) -> f32 {
  let nz = noise4(pix, F.frame); let k = wood_layer(p, .88 + .09 * nz.w); if (k > 1u) { return wood_far(p); } let q = wood_place(p, k); let size = vec2f(textureDimensions(woodMap)); let a = nz.x * 2 * PI; let cs = vec2f(cos(a), sin(a)); var block = 0.0; var n = 0.0; let wide = S.woodU.w * 42;
  for (var i = 0.0; i < 5; i += 1) { let d = textureLoad(woodMap, vec2i(clamp(q.uv + sun_disc(i + nz.y, 5, cs) * wide * q.step, vec2f(0), vec2f(.9999)) * size), k, 0); if (d > q.z) { block += d; n += 1; } }
  if (n < .5) { return 1; } let r = clamp((block / n - q.z) * q.deep * S.woodU.w, select(.06, .20, k == 1u), 1.5); var s = 0.0; for (var i = 0.0; i < 8; i += 1) { s += textureSampleCompareLevel(woodMap, shadowCompare, q.uv + sun_disc(i + nz.z, 8, cs) * r * q.step, k, q.z); } return s / 8;
}

/** Share of the disc that the trees leave free at a place in the world. */
fn sun_baked(p: vec3f) -> f32 {
  if (S.woodR.w > 0) { return wood_tap(p); }
  if (S.right.z <= 0) { return 1; }
  let ua = sun_ua(world_fold(p)); let q = sun_fine(ua); let t = sun_inside(q); var v = 0.0;
  if (t > 0) { v = sun_volume(sun_strip(q, S.fine.vol, S.cut.y), p.z - textureSampleLevel(sunHeight, linearClamp, sun_strip(q, S.fine.hgt, S.cut.z), 0).r) * t; }
  if (t < 1) { let w = sun_wide(ua); v += sun_read(w, S.wide.vol, p.z - sun_land(w, S.wide.hgt)) * (1 - t); }
  return v;
}
/** The same without detail: mean over about 16 m. */
fn sun_baked_mean(p: vec3f) -> f32 { if (S.woodR.w > 0) { let e = S.woodR.xyz * 7.5; let a = vec3f(-e.y, e.x, 0); return (wood_tap(p + e) + wood_tap(p - e) + wood_tap(p + a) + wood_tap(p - a) + wood_far(p)) * .2; } if (S.right.z <= 0) { return 1; } let w = sun_wide(sun_ua(world_fold(p))); return sun_read(clamp(w, vec2f(.008), vec2f(.992)), S.mean, p.z - sun_land(w, S.wide.hgt)); }

// ---------------------------------------------------------------- shadow of the car on the world
fn sun_car_place(p: vec3f) -> vec3f { let q = (S.car * vec4f(p, 1)).xyz; return vec3f(q.x * .5 + .5, .5 - q.y * .5, q.z); }
/** The map ends 3 m in front of the car and 3 m behind it. Behind it the shadow goes on: there every texel that is not empty (0) throws one. */
fn sun_car_misses(q: vec3f) -> bool { return S.carSize.z <= 0 || q.z >= 1 || q.z < -4 || any(q.xy <= vec2f(0)) || any(q.xy >= vec2f(1)); }
fn sun_car_depth(uv: vec2f) -> f32 { let n = vec2f(textureDimensions(carSunMap)); return textureLoad(carSunMap, vec2i(clamp(uv * n, vec2f(0), n - 1)), 0, 0); }
/** Point k of n on a disc, turned by cs. */
fn sun_disc(k: f32, n: f32, cs: vec2f) -> vec2f { let b = k * 2.399963; let r = sqrt(k / n); let v = vec2f(cos(b), sin(b)) * r; return vec2f(v.x * cs.x - v.y * cs.y, v.x * cs.y + v.y * cs.x); }
/** Soft edge that widens with the distance to the part of the car that throws the shadow. */
fn sun_car(p: vec3f, pix: vec2f) -> f32 {
  let q = sun_car_place(p); if (sun_car_misses(q)) { return 1; }
  let k = S.carSize.y * S.carSize.w / S.carSize.x; let z = max(q.z + .012 / S.carSize.y, 0); let wide = clamp((1 - q.z) * k, .003, .05); let nz = noise4(pix, F.frame); let a = nz.x * 2 * PI; let cs = vec2f(cos(a), sin(a)); var block = 0.0; var n = 0.0;
  for (var i = 0.0; i < 6; i += 1) { let d = sun_car_depth(q.xy + sun_disc(i + nz.y, 6, cs) * wide); if (d > z) { block += d; n += 1; } }
  if (n < .5) { return 1; }
  let r = max((block / n - q.z) * k, .0012); var s = 0.0; for (var i = 0.0; i < 9; i += 1) { s += step(sun_car_depth(q.xy + sun_disc(i + nz.z, 9, cs) * r), z); } return s / 9;
}
/** One read, for vertices. */
fn sun_car_vertex(p: vec3f) -> f32 { let q = sun_car_place(p); if (sun_car_misses(q)) { return 1; } return step(sun_car_depth(q.xy), max(q.z + .02 / S.carSize.y, 0)); }

// ---------------------------------------------------------------- for materials: 0 = shadow, 1 = the whole sun. F.sun (the hole in the clouds) is not in it.
/** Solid things: trunks, stones, props, the car. n = smooth normal, or 0 for the car itself, which has its own shadows. */
fn sun_visible(rel: vec3f, n: vec3f, pix: vec2f) -> f32 {
  if (F.sun <= 0) { return 0; }
  let p = rel + V.cam; if (S.woodR.w > 0) { let w = wood_lit(p + n * .07, pix); if (w <= 0 || dot(n, n) < .5) { return w; } return w * sun_car(p + n * .02, pix); } let v = sun_baked(p + F.sunDir * S.ahead.w + n * .12); if (v <= 0 || dot(n, n) < .5) { return v; } return v * sun_car(p + n * .02, pix);
}
/** Leaves, needles, grass: per vertex, already soft. */
fn sun_visible_vertex(rel: vec3f) -> f32 {
  if (F.sun <= 0) { return 0; }
  let p = rel + V.cam; if (S.woodR.w > 0) { return wood_soft(p) * sun_car_vertex(p); } return sun_baked(p) * sun_car_vertex(p);
}
/** Road, land and the water on them. */
fn sun_visible_ground(rel: vec3f, n: vec3f, pix: vec2f) -> f32 {
  if (F.sun <= 0) { return 0; }
  let p = rel + V.cam; var v = 1.0; if (S.woodR.w > 0) { v = wood_lit(p + n * .05, pix); } else
  if (S.right.z > 0) {
    let ua = sun_ua(world_fold(p)); let q = sun_fine(ua); let t = sun_inside(q); v = 0; if (t < 1) { v = sun_read(sun_wide(ua), S.wide.vol, 0) * (1 - t); }
    if (t > 0) {
      // what one pixel covers on the flat ground, without derivatives, so that this also works after a branch
      let l = max(length(rel), .1); let dir = rel / l; let dz = select(-1.0, 1.0, dir.z >= 0) * max(abs(dir.z), .015); let ex = V.right * (2 * V.tanX * V.size.z * l); let ey = V.up * (2 * V.tanY * V.size.w * l); let k = S.fine.box.zw * S.grd.zw;
      v += textureSampleGrad(sunGround, linearRepeat, sun_strip(q, S.grd, S.cut.w), sun_ua(ex - dir * (ex.z / dz)) * k, sun_ua(ey - dir * (ey.z / dz)) * k).r * t;
    }
  }
  if (v <= 0) { return 0; } return v * sun_car(p + n * .01, pix);
}

// ---------------------------------------------------------------- haze
/** Share of the sun that reaches the air between the eye and a point `dist` metres away (1 = the film's value). t: half size picture from shaft.wgsl (share, distance), uv: place in the picture. */
fn shaft_at(t: texture_2d<f32>, uv: vec2f, dist: f32) -> f32 {
  let size = vec2f(textureDimensions(t)); if (size.x < 2) { return 1; }
  let x = uv * size - .5; let f = fract(x); let g = (floor(x) + 1) / size; let s = textureGather(0, t, linearClamp, g); let d = textureGather(1, t, linearClamp, g);
  let w = vec4f((1 - f.x) * f.y, f.x * f.y, f.x * (1 - f.y), (1 - f.x) * (1 - f.y)) + .02; let k = w / (.02 + abs(log2(max(d, vec4f(.1)) / max(dist, .1)))); return dot(s, k) / dot(k, vec4f(1));
}
