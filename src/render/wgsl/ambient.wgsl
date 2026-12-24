// Soft light of the forest, sky and fog of the film. Data: pipeline/light (docs/light.md). Needs frame.wgsl and ends.wgsl in front of it (F, V, linearClamp, linearRepeat, world_fold, stage_fold).
//
// Group 0:  10 uniform AmbientParams  (from the meta of light.pack and evening.pack, see ambient.ts)
//           11 ambientVolume  texture_3d  rgb9e5ufloat   [s, d, 6 x (h + 1)], the six sides stacked along the third axis: +X -X +Y -Y +Z -Z; last layer: sky light on the ground. Behind the end of the stage: the same for the evening, s 1040 .. 1604
//           12 openMap        texture_2d  rg8unorm       how open the sky is, density of the banks of mist in the evening; world xy, 3 m
//           13 skyMap         texture_2d  rgb9e5ufloat   upper half: sky of the film without sun, equirectangular; lower half: clouds of the evening on their plane
//           14 groundMap      texture_2d  rgba8unorm     sky light on the ground / a number for the strip, square root, strips of (s, d); the last strip is for the evening
// All of it works in vertex, fragment and compute shaders (explicit levels). Light comes back as irradiance / pi in film units: multiply with the albedo.
// F.sky scales everything; F.sun also dims the sky as in the film (x .75 when the first sun is fully out).
//
// Two skies: the closed one of the film's drive with the first sun behind it, and the evening after the rain of its last shot (ext_b.dress_final) with the second sun. evening() passes from one to the other.

struct AmbientParams {
  s: vec4f,          // volume: u = s * x + y; z = depth of one side; w = share of the ground mist that is left out, for the driver's view (sun.ts)
  d: vec4f,          // v = .5 + asinh(d * x) * y; z = 1: this is the city (town_cube below), w: free
  h: vec4f,          // slice = min(log2(1 + max(height - x, 0) * y) * z, w)
  hs: vec4f,         // depth coordinate = slice * x + y; z = light on the ground of the wood / light from above just over its plants, on average; free
  open: vec4f,       // x0, y0, 1 / width, 1 / height of the openness map in metres
  ground: vec4f,     // strips: metres of s per strip, 1 / strips, texels per metre, half width in metres that is used
  groundUV: vec4f,   // u = (s in the strip) * x + y; v = (strip + d * z + w) / strips
  up: vec4f,         // irradiance / pi of an open horizontal plate; w = strength of the haze in front of the first sun (.8 = cockpit shot of the film)
  late: vec4f,       // evening: u = max(s, x) * y + z in the volume; w = its strip of the ground (number of the row)
  lateGround: vec4f, // number behind the square roots of this strip; w = s where it begins
  lateUp: vec4f,     // irradiance / pi of an open horizontal plate under the evening sky; w = 1 / reach of the picture of the clouds
}
@group(0) @binding(10) var<uniform> A: AmbientParams;
@group(0) @binding(11) var ambientVolume: texture_3d<f32>;
@group(0) @binding(12) var openMap: texture_2d<f32>;
@group(0) @binding(13) var skyMap: texture_2d<f32>;
@group(0) @binding(14) var groundMap: texture_2d<f32>;

// ---------------------------------------------------------------- the last part of the stage: the evening of the film's last shot
/** How much of the evening there is: strength of the second sun, 0..1. The two suns never shine at the same time, the direction tells which one it is. */
fn evening() -> f32 { return F.sun * F.late; }
/** Share of the sun that the wet ROAD mirrors. The film turns it down to .14 in its last shot, as if thin cloud stood before the sun, or half of the picture would burn out. Only for the mirror image of the sun in the road, not for its light. */
fn sun_glitter() -> f32 { return 1.0 - .86 * evening(); }
/** Factor on the colours of plants and land. The film paints them brighter in the cockpit shot (the game's colours) than in its last shot. k: small plants, ferns and moss 1, land beside the road .9, leaves of trees and shrubs .55, needles .4, bark, stone and road 0. */
fn shot_tone(k: f32) -> f32 { return exp2(-.585 * k * evening()); }

// ---------------------------------------------------------------- maps
/** All light is baked for the old road of 1604 m. On a map every cell of 9.6 m takes it from the stretch that lies there: a = its s and d, ta = how far the new road is turned against it (rad, clockwise). In a cell where two stretches meet b fades out, w = how much of it is left. */
struct Strip { a: vec2f, ta: f32, b: vec2f, tb: f32, w: f32 }
fn strip_at(sd: vec2f) -> Strip {
  let k = max(sd.x / 9.6, 0); let c = u32(k); let u = k - f32(c); let at = vec2u(c & 1023u, (c >> 10u) * 2u); let p = textureLoad(mapStrips, at, 0); let q = textureLoad(mapStrips, at + vec2u(0, 1), 0);
  var o: Strip; o.a = vec2f(p.x + u * 9.6 * p.y, sd.y * p.y); o.ta = mix(p.z, p.w, u); o.b = o.a; o.tb = o.ta; o.w = 0; if (q.y != 0) { o.b = vec2f(q.x + u * 9.6 * q.y, sd.y * q.y); o.tb = mix(q.z, q.w, u); o.w = 1 - u * u * (3 - 2 * u); } return o;
}
/** Six sides of a stretch that is turned clockwise by t. */
fn cube_turn(c: AmbientCube, t: f32) -> AmbientCube {
  let k = cos(t); let s = sin(t); let kk = k * k; let ss = s * s; var o = c;                             // what looks east now looked to (k, s) before
  let e = select(c.xn, c.xp, k >= 0); let w = select(c.xp, c.xn, k >= 0); let n = select(c.yn, c.yp, k >= 0); let z = select(c.yp, c.yn, k >= 0); let en = select(c.yn, c.yp, s >= 0); let wn = select(c.yp, c.yn, s >= 0); let nw = select(c.xp, c.xn, s >= 0); let ne = select(c.xn, c.xp, s >= 0);
  o.xp = e * kk + en * ss; o.xn = w * kk + wn * ss; o.yp = n * kk + nw * ss; o.yn = z * kk + ne * ss; return o;
}

// ---------------------------------------------------------------- the city
/** Nothing is baked there. What the other places call s, d is x, y of the world for all light; openMap holds how much sky the ground sees (r), mist (g) and how high the houses around are (b, 40 m), groundMap the light of lamps, shop windows and signs on the pavement (src/render/town_light.ts).
 *  F.finish.x = how brightly the street lamps burn, y = windows and signs. */
fn town() -> bool { return A.d.z > 0; }
fn town_uv(p: vec2f) -> vec2f { return (p - A.open.xy) * A.open.zw; }
/** Light of the street lamps on level ground there, irradiance / pi. */
fn town_glow(p: vec2f) -> vec3f { let q = textureSampleLevel(groundMap, linearClamp, town_uv(p), 0.0).rgb; return q * q * (.12 * F.finish.x); }
fn town_cube(p: vec2f, height: f32) -> AmbientCube {
  let m = textureSampleLevel(openMap, linearClamp, town_uv(p), 0.0); let h = max(height, 0.0); let k = sat(h / max(m.b * 40, 4.0)); let o = mix(m.r, 1.0, k * k * (3 - 2 * k) * .95); let w = evening();
  let sky = mix(A.up.rgb * closed_gain(), A.lateUp.rgb * 1.25, w) * F.sky; let warm = F.sunColor * (F.sun * .022 * o) + sun_tint() * (haze() * .10 * o * o); let g = town_glow(p) * exp(-max(h - 3.0, 0.0) * .13); let below = town_glow(p) * (.10 + .30 * smoothstep(8.0, 11.0, h) * exp(-max(h - 9.0, 0.0) * .10));
  let side = sky * (.50 * o + .13) + warm + g * .55; var c: AmbientCube; c.zp = sky * (.93 * o + .07) + g; c.zn = sky * (.09 * o + .05) + warm * .5 + below; c.xp = side; c.xn = side; c.yp = side; c.yn = side;
  if (F.sun > 0) { let l = sun_tint() * (haze() * .174 + .03 * w) * o; let d = F.sunDir; c.xp += l * max(d.x, 0); c.xn += l * max(-d.x, 0); c.yp += l * max(d.y, 0); c.yn += l * max(-d.y, 0); }
  if (F.snow > 0) { let up = c.zp * (.42 * F.snow); c.zn += up; c.xp += up * .3; c.xn += up * .3; c.yp += up * .3; c.yn += up * .3; } return c;
}

// ---------------------------------------------------------------- light from the six sides
/** Light that arrives from +X, -X, +Y, -Y, +Z, -Z (world axes): irradiance / pi on small plates that face these sides. */
struct AmbientCube { xp: vec3f, xn: vec3f, yp: vec3f, yn: vec3f, zp: vec3f, zn: vec3f }

/** Brightness of the closed sky: 1 in the film, .75 when its sun is fully out. */
fn closed_gain() -> f32 { return 1.0 - .25 * (F.sun - evening()); }

/** Light of the bright clouds around the first sun on the side c (sky closed) that looks at the sun with this cosine; open = the side's value on open land. Seen through the trees with the power 2.5 of the side's openness:
    on average within 8 % of traced light on the road, on the verge and in the wood (check_sun.py). */
fn glow_on(c: vec3f, open: f32, cosine: f32, glow: vec3f) -> vec3f { let v = min(c.g / open, 1.0); return c + glow * (max(cosine, 0.0) * v * v * sqrt(v)); }

fn volume_uv(sd: vec2f) -> vec2f { let x = sd.y * A.d.x; return vec2f(stage_fold(sd.x) * A.s.x + A.s.y, .5 + sign(x) * log(abs(x) + sqrt(x * x + 1.0)) * A.d.y); }
/** The same place in the volume of the evening. */
fn evening_uv(sd: vec2f) -> vec2f { return vec2f(max(stage_fold(sd.x), A.late.x) * A.late.y + A.late.z, volume_uv(sd).y); }

fn six_sides(p: vec3f) -> AmbientCube {
  let side = vec3f(0, 0, A.s.z); var c: AmbientCube;
  c.xp = textureSampleLevel(ambientVolume, linearClamp, p, 0.0).rgb;
  c.xn = textureSampleLevel(ambientVolume, linearClamp, p + side, 0.0).rgb;
  c.yp = textureSampleLevel(ambientVolume, linearClamp, p + side * 2.0, 0.0).rgb;
  c.yn = textureSampleLevel(ambientVolume, linearClamp, p + side * 3.0, 0.0).rgb;
  c.zp = textureSampleLevel(ambientVolume, linearClamp, p + side * 4.0, 0.0).rgb;
  c.zn = textureSampleLevel(ambientVolume, linearClamp, p + side * 5.0, 0.0).rgb; return c;
}
/** a * k + b * l */
fn cube_sum(a: AmbientCube, k: f32, b: AmbientCube, l: f32) -> AmbientCube { return AmbientCube(a.xp * k + b.xp * l, a.xn * k + b.xn * l, a.yp * k + b.yp * l, a.yn * k + b.yn * l, a.zp * k + b.zp * l, a.zn * k + b.zn * l); }

/** sd = metres along the stage and to the right of the centre line, height = metres above the ground. */
fn ambient_fetch(sd: vec2f, height: f32) -> AmbientCube {
  if (town()) { return town_cube(sd, height); }
  if (!mapped()) { return ambient_old(sd, height, 0); } let q = strip_at(sd); let a = ambient_old(q.a, height, q.ta); if (q.w <= 0) { return a; } return cube_sum(a, 1 - q.w, ambient_old(q.b, height, q.tb), q.w);
}
/** The same on the old road itself; turn = how far it is turned on the map. The light of the evening comes from the low sun: it keeps its direction. */
fn ambient_old(sd: vec2f, height: f32, turn: f32) -> AmbientCube {
  let w = evening(); let z = min(log2(1.0 + max(height - A.h.x, 0.0) * A.h.y) * A.h.z, A.h.w) * A.hs.x + A.hs.y; var c: AmbientCube; var e: AmbientCube;
  if (w < 1.0) {
    c = six_sides(vec3f(volume_uv(sd), z)); if (turn != 0) { c = cube_turn(c, turn); }
    if (F.sun > w) {
      let l = sun_tint() * (haze() * .174); let d = F.sunDir;
      c.xp = glow_on(c.xp, .2, d.x, l); c.xn = glow_on(c.xn, .2, -d.x, l); c.yp = glow_on(c.yp, .2, d.y, l); c.yn = glow_on(c.yn, .2, -d.y, l); c.zp = glow_on(c.zp, .4, d.z, l);
    }
  }
  if (w > 0.0) { e = six_sides(vec3f(evening_uv(sd), z)); }                                           // holds the light of the bright clouds and what trees and ground throw back of the sun
  var o = cube_sum(c, closed_gain() * (1.0 - w) * F.sky, e, w * F.sky);
  if (F.snow > 0.0) { let up = o.zp * (.42 * F.snow); o.zn += up; o.xp += up * .3; o.xn += up * .3; o.yp += up * .3; o.yn += up * .3; } return o;                   // white ground throws light back
}

/** Irradiance / pi for the unit normal n. q = weights n (n + 1) / 2 for the side that n looks at and n (n - 1) / 2 for the one behind it: exact on the axes and for a half open sky at every angle, but too dark
    (even negative) where the light is very one-sided. There the result passes smoothly to a share of the classic n^2 sum s. Error against 127,000 traced plates in the forest: 11 % of the mean light (n^2 alone: 24 %),
    dark sides 27 % instead of 61 %. */
fn ambient_eval(c: AmbientCube, n: vec3f) -> vec3f {
  let p = max(n, vec3f(0)) * n; let m = min(n, vec3f(0)) * n; let e = (n - n * abs(n)) * .5;                            // squares by side, and what the light behind takes away
  let s = c.xp * p.x + c.xn * m.x + c.yp * p.y + c.yn * m.y + c.zp * p.z + c.zn * m.z; let q = s + (c.xp - c.xn) * e.x + (c.yp - c.yn) * e.y + (c.zp - c.zn) * e.z;
  let y = q - s * .4; return (y + sqrt(y * y + s * s * .09)) * .5 + s * .36459;
}

/** Short form of both. `world` is not used at the moment. */
fn ambient_cube(world: vec3f, sd: vec2f, height: f32, n: vec3f) -> vec3f { return ambient_eval(ambient_fetch(sd, height), n); }

/** Mean light from all sides (for fog, dust, spray, hair-thin things). */
fn ambient_mean(c: AmbientCube) -> vec3f { return (c.xp + c.xn + c.yp + c.yn + c.zp + c.zn) / 6.0; }

// ---------------------------------------------------------------- sky
/** The film's sky in the direction dir (unit vector) as wet things mirror it: clouds, the mix with the colour of the fog near the horizon, the glow around the sun. The disc of the second sun is only in sky_seen. */
fn sky_color(dir: vec3f) -> vec3f {
  let w = evening(); var c = vec3f(0);
  if (w < 1.0) {
    let uv = vec2f(.5 - atan2(dir.y, dir.x) * .15915494, clamp(.5 - asin(clamp(dir.z, -1.0, 1.0)) * .31830989, .0005, .9995) * .5);
    c = (textureSampleLevel(skyMap, linearRepeat, uv, 0.0).rgb + sun_glow(dir)) * closed_gain();
  }
  if (w > 0.0) { c = mix(c, evening_sky(dir), w); }
  c *= F.sky; if (town()) { c += vec3f(.0115, .0078, .0046) * (F.finish.x * exp(-7.0 * max(dir.z, 0.0))); } return c;                      // the clouds over a city are never black
}
/** The sky as the camera sees it. */
fn sky_seen(dir: vec3f) -> vec3f { return sky_color(dir) + low_sun(dir); }

/** Bright clouds around the first sun, part of sky_color. */
fn sun_glow(dir: vec3f) -> vec3f {
  let c = max(dot(dir, F.sunDir), 0.0); let c2 = c * c; let c4 = c2 * c2; let c8 = c4 * c4; let c16 = c8 * c8; let c64 = c16 * c16 * c16 * c16;
  return sun_tint() * (haze() * (c64 * c16 * c8 * c2 * 3.4 + c8 * c * .55));
}
/** Colour of the sun, brightest channel = 1. */
fn sun_tint() -> vec3f { return F.sunColor / max(max(F.sunColor.r, max(F.sunColor.g, F.sunColor.b)), 1e-5); }
/** Strength of the haze in front of the first sun. */
fn haze() -> f32 { return A.up.w * pow(max(F.sun - evening(), 0.0), .8); }

/** Evening after the rain: torn clouds, cool grey-blue away from the sun, warm and hazy near the horizon under it, the thin edges of the clouds shine (ext_b_air.evening). Only the clouds are a picture, all the light is this formula. */
fn evening_sky(dir: vec3f) -> vec3f {
  let l = F.sunDir; let ahead = normalize(l.xy); let z = max(dir.z, .012); let q = clamp(vec2f(dir.x * ahead.y - dir.y * ahead.x, dot(dir.xy, ahead)) * (A.lateUp.w / (z + .055)), vec2f(-.999), vec2f(.999));
  let den = textureSampleLevel(skyMap, linearClamp, vec2f(q.x * .5 + .5, q.y * .25 + .75), 0.0).r;
  let c = max(dot(dir, l), 0.0); let c2 = c * c; let c4 = c2 * c2; let c16 = c4 * c4 * c4 * c4; let lc = log2(max(c, 1e-4)); let near = exp2(110.0 * lc); let side = c4 * c; let low = exp(-10.0 * z);
  let light = vec3f(1, .7551, .4767) * (7.8 * exp2(500.0 * lc)) + vec3f(1, .6, .26) * (3.9 * near) + vec3f(1, .5701, .2272) * (.9 * c16);
  let clear = mix(vec3f(.33, .43, .58), mix(vec3f(.44, .49, .56), vec3f(.82, .55, .31), side), low) + light;
  let cloud = mix(vec3f(.25, .30, .39), mix(vec3f(.34, .38, .44), vec3f(.46, .43, .42), side), low) * .65 + light * ((1.0 - den) * .70 + .18) + vec3f(1, .6, .26) * (den * (1.0 - den) * 4.0 * (near * 1.6 + c16 * .8 + .05));
  return mix(clear, cloud, den * (smoothstep(.012, .09, dir.z) * .82 + .15)) * .315;
}
/** The second sun itself with its aureole in the haze, for the camera alone: what road and car mirror of it is the light of the sun. */
fn low_sun(dir: vec3f) -> vec3f {
  let w = evening(); if (w <= 0.0) { return vec3f(0); } let a = asin(min(length(dir - F.sunDir) * .5, 1.0)) * 114.59156;                       // degrees from its middle
  return vec3f(1, .58, .24) * (((1.0 - smoothstep(.224, .3192, a)) * 24.7 + 4.5 * exp(-a / 2.6) + 7.2 * exp(-a / .728)) * .75 * w * F.sky);
}

// ---------------------------------------------------------------- fog
/** Openness 0..1 of the place: 0 = under closed crowns, 1 = open land. */
fn openness(xy: vec2f) -> f32 { return textureSampleLevel(openMap, linearClamp, (world_fold(vec3f(xy, 0)).xy - A.open.xy) * A.open.zw, 0.0).r; }
/** Density of the banks of mist at a place, .12 .. 1. */
fn mist_bank(xy: vec2f) -> f32 { return textureSampleLevel(openMap, linearClamp, (world_fold(vec3f(xy, 0)).xy - A.open.xy) * A.open.zw, 0.0).g; }
/** Density of the mist by its height (world z): 1 at 5 m, thinner above, and below the height where the exponent reaches F.mist it stays as it is there (.9 on the meadows of the film). */
fn mist_level(z: f32) -> f32 { return exp(min((5.0 - z) / 2.6, F.mist)); }
/** Integral of it from that height up to z. */
fn mist_sum(z: f32) -> f32 { let knee = 5.0 - 2.6 * F.mist; let most = exp(F.mist); return most * min(z - knee, 0.0) + 2.6 * (most - exp((5.0 - max(z, knee)) / 2.6)); }
/** Optical depth of the ground mist of the evening on the last l metres before the point p; dir = direction of the ray away from the viewer (ext_b_air.mist). */
fn ground_mist(p: vec3f, dir: vec3f, l: f32) -> f32 {
  let dz = -dir.z * l; let a = mist_level(p.z); var mean = a; if (abs(dz) >= .05) { mean = max((mist_sum(p.z + dz) - mist_sum(p.z)) / dz, 0.0); }
  let r = dir.xy * min(l, 6.24 / max(abs(dir.z), 1e-3)); return mean * l * .00325 * (mist_bank(p.xy - r * .06) + mist_bank(p.xy - r * .30) + mist_bank(p.xy - r * .56) + mist_bank(p.xy - r * .84));
}

/** Fog between an eye and a point: share of the light that it swallows, the light that it gives (sky and sun apart, so that the sun part can be shadowed). */
struct Fog { amount: f32, sky: vec3f, sun: vec3f }

/** The film's fog: thin everywhere (.0006 per metre) and denser near z = 0 (.0009 e^(-z / 5)), Simpson's rule over eye, middle and point. In the evening it is darker, golden towards the sun, and mist lies on the meadows. eye and p in world coordinates. */
fn fog_between(eye: vec3f, p: vec3f) -> Fog {
  let w = evening(); let v = p - eye; let len = max(length(v), 1e-4); let dir = v / len; let l = min(len, 900.0); let a = p - dir * l;
  let e0 = exp(min(p.z * -.2, .4)); let e1 = exp(min(a.z * -.2, .4)); var depth = (.0006 + .0009 * (e0 + e1 + 4.0 * sqrt(e0 * e1)) / 6.0) * l; if (w > 0.0) { depth += ground_mist(p, dir, l) * (w * (1.0 - A.s.w)); }
  let o = max(openness(p.xy) * .45 + openness((p.xy + a.xy) * .5) * .55, max(1e-4, .7 * clamp((F.fog - 5.0) * .15, 0.0, 1.0))); var f: Fog;                  // thick fog is white under the crowns too: light runs through it from all sides
  f.amount = 1.0 - exp(-depth * F.fog); f.sky = mix(vec3f(.62, .665, .70), vec3f(.2728, .2376, .2068), w) * ((o * sqrt(sqrt(o)) * .93 + .035) * F.sky);
  if (town()) { f.sky += town_glow((p.xy + a.xy) * .5) * .55 + town_glow(p.xy) * .35; }                      // the air around the lamps shines
  let c = max(dot(dir, F.sunDir), 0.0); let c2 = c * c; let c4 = c2 * c2; let c8 = c4 * c4; f.sun = (sun_tint() * haze() + vec3f(.45, .279, .135) * w) * (pow(o, .8) * (c8 * c8 * c8 * c2 * 2.6 + c4 * c * .55 + .06)); return f;
}

/** Colour of a surface at rel (= world - V.cam) as the camera sees it through the fog. shaft = share of the sun that reaches the air on the way (1 = no shadows in the fog, as in the film).
    For the picture in the mirror of the road use fog_between(point on the road, point) instead: the way starts at the road. */
fn fog_apply(color: vec3f, rel: vec3f, shaft: f32) -> vec3f { let f = fog_between(V.cam, V.cam + rel); return mix(color, f.sky + f.sun * shaft, f.amount); }

// ---------------------------------------------------------------- ground
/** Sky light on road and ground, contact shadows of plants included, as irradiance / pi for the smooth surface: from the picture near the road, beyond 13 m from the last layer of the volume. lod = level of the picture (0 = 12.5 cm). */
fn ground_light(sd: vec2f, lod: f32) -> vec3f {
  if (town()) { return town_cube(sd, 0.0).zp; }
  if (!mapped()) { return ground_old(sd, lod); } let q = strip_at(sd); let a = ground_old(q.a, lod); if (q.w <= 0) { return a; } return mix(a, ground_old(q.b, lod), q.w);
}
fn ground_old(sd: vec2f, lod: f32) -> vec3f {
  let w = evening(); let a = abs(sd.y); let far = smoothstep(A.ground.w - 2.5, A.ground.w - .25, a); let s = min(stage_fold(sd.x), 1603.99); let l = min(lod, 4.0); let last = 1.0 - A.hs.y; var c = vec3f(0); var e = vec3f(0);
  if (far < 1.0) {
    let more = 1.0 + .046 * l * smoothstep(2.6, 4.0, a); let v = sd.y * A.groundUV.z + A.groundUV.w; let k = floor(s / A.ground.x);                                 // the levels are averages of square roots, too dark where light and shadow lie side by side
    if (w < 1.0 || s < A.lateGround.w) { let q = textureSampleLevel(groundMap, linearClamp, vec2f((s - k * A.ground.x) * A.groundUV.x + A.groundUV.y, (k + v) * A.ground.y), l).rgb; c = q * q * A.up.rgb * more; e = q * q * A.lateUp.rgb * more; }
    if (w > 0.0 && s >= A.lateGround.w) { let q = textureSampleLevel(groundMap, linearClamp, vec2f((s - A.lateGround.w) * A.groundUV.x + A.groundUV.y, (A.late.w + v) * A.ground.y), l).rgb; e = q * q * A.lateGround.rgb * more; }
  }
  if (far > 0.0) {
    if (w < 1.0) { c = mix(c, textureSampleLevel(ambientVolume, linearClamp, vec3f(volume_uv(sd), last), 0.0).rgb, far); }
    if (w > 0.0) { e = mix(e, textureSampleLevel(ambientVolume, linearClamp, vec3f(evening_uv(sd), last), 0.0).rgb, far); }
  }
  if (F.sun > w) { c = glow_on(c, A.up.g, F.sunDir.z, sun_tint() * (haze() * .174)); }
  return (c * (closed_gain() * (1.0 - w)) + e * w) * F.sky;
}
