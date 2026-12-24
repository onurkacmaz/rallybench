// The city (docs/city.md): what its ground, houses and furniture share. Comes after road_common.wgsl, whose pictures of stones and noise are used here too. For all light the place s, d of the other roads is x, y of the world here, see town_cube() in ambient.wgsl.
@group(2) @binding(11) var townPlan: texture_2d<f32>;                      // one metre: metres to the kerb (r, -3 .. 3, > 0 = pavement), number of the quarter (g)
@group(2) @binding(12) var<storage, read> townStreets: array<vec4f>;       // two per street: kind, flags, half width, length; where the crossings at both ends begin (metres from the ends), width of the parked cars, number
@group(2) @binding(13) var townSheet: texture_2d<f32>;                     // everything that is written (src/render/town_signs.ts)
@group(2) @binding(14) var<storage, read> townHouses: array<vec4f>;        // two per house: style, floors, height of a floor, lot; height of the ground floor, quarter, kind of street, height
struct TownThing { x: vec4f, y: vec4f, z: vec4f, k: vec4f }                // rows of its turn with its place, then: number, colour, free, height of the ground
@group(2) @binding(15) var<storage, read> townThings: array<TownThing>;

fn plan_kerb(p: vec2f) -> f32 { return (textureSampleLevel(townPlan, linearClamp, (p - A.open.xy + .5) / vec2f(textureDimensions(townPlan)), 0).r * 255 - 128) * (3.0 / 127); }
fn plan_zone(p: vec2f) -> u32 { return u32(textureLoad(townPlan, clamp(vec2i(floor(p - A.open.xy + .5)), vec2i(0), vec2i(textureDimensions(townPlan)) - 1), 0).g * 255 + .5); }
/** x to the fifth, also where rounding has made x a little less than nothing. */
fn five(x: f32) -> f32 { let y = max(x, 0); return y * y * y * y * y; }
/** Three whole numbers to one between 0 and 1. */
fn lot3(a: u32, b: u32, c: u32) -> f32 { return f32(hash_u(hash_u(hash_u(a * 1009u + 17u) + b * 9176u) + c * 6151u) & 0xffffu) / 65535; }
/** The same smooth noise as townNoise() in src/world/town.ts. */
fn town_noise(p: vec2f, cell: f32, seed: u32) -> f32 {
  let f = p / cell; let i = floor(f); let w = f - i; let u = w * w * (3 - 2 * w); let a = vec2u(vec2i(i) + 4096); let q = seed * 67108864u; let h = vec4u(hash_u(a.x + a.y * 8192u + q), hash_u(a.x + 1u + a.y * 8192u + q), hash_u(a.x + (a.y + 1u) * 8192u + q), hash_u(a.x + 1u + (a.y + 1u) * 8192u + q)) & vec4u(0xffffu); let v = vec4f(h) / 65535; return mix(mix(v.x, v.y, u.x), mix(v.z, v.w, u.x), u.y);
}
/** Depth of the puddles, metres: pool() in src/world/town.ts. */
fn town_pool(p: vec2f, k: f32) -> f32 { if (k > .02) { return 0; } var g = 0.0; if (k > -.62) { g = smoothstep(0.0, 1.0, (town_noise(p, 5.1, 3u) - .42) / .3) * smoothstep(0.0, 1.0, (k + .62) / .3); } return .011 * max(smoothstep(0.0, 1.0, (town_noise(p, 6.5, 1u) * .72 + town_noise(p, 2.3, 2u) * .28 - .63) / .17), g); }
/** Share of a pixel (size px) that lies nearer than w to the line x = 0. */
fn stroke(x: f32, w: f32, px: f32) -> f32 { return sat((w - abs(x)) / px + .5) * min(1, 2 * w / px + .0); }
/** What a pane or a sheet of metal shows in the direction r: sky over the roofs on the other side, below it their walls, at night with a light here and there. */
fn town_reflect(p: vec3f, r: vec3f, h: f32) -> vec3f {
  let m = textureSampleLevel(openMap, linearClamp, town_uv(p.xy + r.xy * 5), 0.0); let edge = sqrt(max(1 - m.r, 0)) * sat(1.1 - h / max(m.b * 40, 6)) * .9; let up = max(smoothstep(edge - .10, edge + .14, r.z), 1 - smoothstep(.02, .10, 1 - m.r));      // nothing stands across open water: only sky
  let w = evening(); let wall = mix(A.up.rgb * closed_gain(), A.lateUp.rgb * 1.6, w) * F.sky * (.16 * m.r + .03) + town_glow(p.xy) * .10; let q = floor(vec2f(atan2(r.y, r.x) * 14, r.z * 22)); let lit = step(.72, lot3(u32(i32(q.x) + 512), u32(i32(q.y) + 512), 5u)); let night = vec3f(.060, .043, .024) * (F.finish.y * lit);
  if (r.z < -.02) { return wall * .6 + town_glow(p.xy) * .12; } return mix(wall + night, sky_color(normalize(vec3f(r.xy, max(r.z, .02)))), up);
}
/** What a shader of the city gives back: no number that is none, nothing brighter than a lamp. */
fn town_out(c: vec3f) -> vec4f { return vec4f(clamp(sound(vec4f(c, 0)).rgb, vec3f(0), vec3f(60)), 1); }
/** Light that a surface of the city sends to the eye: soft light, sun, lamps of the car, its own light. */
fn town_lit(s: Surface, rel: vec3f, height: f32, pix: vec2f, mirror: vec3f) -> vec3f {
  let P = rel.xy + V.cam.xy; var sun = 0.0; if (F.sun > 0) { sun = sun_visible(rel, s.geo, pix); } return shade(s, rel, ambient_fetch(P + s.geo.xy * 2.2, height), sun, mirror) + beside_lamps(rel, s.normal, 0) * s.albedo;
}
/** The simple form for the mirror in the road and the cube around the car. */
fn town_plain(c: vec3f, n: vec3f, rel: vec3f, height: f32) -> vec3f { var o = c * ambient_eval(ambient_fetch(rel.xy + V.cam.xy + n.xy * 2.2, height), n); if (F.sun > 0) { let k = dot(n, F.sunDir); if (k > 0) { o += F.sunColor * F.sun * sun_visible_vertex(rel) * k * c / PI; } } return o; }
