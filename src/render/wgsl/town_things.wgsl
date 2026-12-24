// Furniture of the city: lamps, traffic lights, signs, parked cars, trees have their own shader. Shapes: src/world/make/town_things.ts. Comes after town_common.wgsl.
struct ThingIn { @builtin(position) pix: vec4f, @location(0) rel: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f, @location(3) @interpolate(flat) color: vec4f, @location(4) @interpolate(flat) made: u32, @location(5) height: f32, @location(6) @interpolate(flat) k: vec2f }
/** Paints of the parked cars, then those of the containers. */
const PAINTS = array<vec3f, 16>(vec3f(.62, .62, .60), vec3f(.36, .37, .38), vec3f(.075, .080, .085), vec3f(.012, .012, .014), vec3f(.020, .055, .17), vec3f(.34, .020, .018), vec3f(.022, .085, .050), vec3f(.42, .37, .27), vec3f(.13, .24, .36), vec3f(.55, .24, .02), vec3f(.36, .07, .035), vec3f(.04, .14, .27), vec3f(.42, .27, .07), vec3f(.07, .20, .12), vec3f(.36, .36, .35), vec3f(.28, .11, .04));

@vertex fn thing_vs(@builtin(instance_index) id: u32, @location(0) pos: vec3f, @location(1) nrm: vec4f, @location(2) color: vec4f, @location(3) uv: vec2f) -> ThingIn {
  let I = townThings[id]; var p = pos; var n = nrm.xyz; let motion = u32(round(nrm.w * 127));
  if (motion == 1u) { let w = p.x * 2.6 - F.time * 6.5 + I.k.x; let a = .16 * p.x * min(length(F.wind.xy) * .8 + .25, 1.3); p.y += sin(w) * a; p.z -= p.x * p.x * .05; n = normalize(vec3f(-cos(w) * a * 2.6 * sign(n.y + .001), n.y, 0)); }
  else if (motion == 2u) { let a = F.time * .07; let c = cos(a); let s = sin(a); let q = vec2f(p.x, p.z - 17.5); p = vec3f(q.x * c - q.y * s, p.y, q.x * s + q.y * c + 17.5); n = vec3f(n.x * c - n.z * s, n.y, n.x * s + n.z * c); }
  else if (motion == 3u) { p.z += sin(F.time * .9 + I.x.w) * .07; p.x += p.z * sin(F.time * .7 + I.y.w) * .012; }
  let foot = vec3f(I.x.w, I.y.w, I.z.w); let q = vec3f(dot(I.x.xyz, p), dot(I.y.xyz, p), dot(I.z.xyz, p)); var o: ThingIn; o.rel = foot - V.cam + q; if (V.kind == 1) { let below = dot(V.mirrorClip.xyz, foot + q) + V.mirrorClip.w; if (below < 0) { o.rel -= V.mirrorClip.xyz * below; } }
  o.pix = V.viewProj * vec4f(o.rel, 1); o.n = vec3f(dot(I.x.xyz, n), dot(I.y.xyz, n), dot(I.z.xyz, n)); o.uv = uv; o.made = u32(round(color.a * 255)) >> 3u; o.color = vec4f(srgb_to_linear(color.rgb), 1); o.height = max(foot.z + q.z - I.k.w, 0); o.k = I.k.xy; return o;
}
/** 0 = red, 1 = red and amber, 2 = green, 3 = amber. While a stage is driven all lights blink amber. */
fn signal_at(number: f32) -> u32 { if (A.d.w > 0) { return select(9u, 3u, fract(F.time * .9) < .5); } let axis = number - 2 * floor(number * .5); let t = fract(F.time / 26 + floor(number * .5) * .2 + axis * .5); if (t < .40) { return 2u; } if (t < .47) { return 3u; } if (t < .97) { return 0u; } return 1u; }

fn thing_surface(i: ThingIn, sheet: vec3f) -> Surface {
  var s = surface_default(); let N = normalize(i.n); s.geo = N; s.normal = N; s.albedo = i.color.rgb; s.rough = .75; let lamps = F.finish.x; let windows = F.finish.y; let snowy = F.snow * smoothstep(.45, .75, N.z);
  switch (i.made) {
    case 1u: { s.rough = .42; } case 2u: { s.rough = .38; s.metal = .45; } case 3u: { s.albedo *= .10; s.rough = .08; s.coat = 1; s.coatNormal = N; s.coatRough = .04; }
    case 4u: { s.emit = i.color.rgb * (6.5 * lamps); } case 5u: { s.albedo = sheet * .62; s.rough = .38; s.emit = sheet * .012 * lamps; } case 6u: { let c = select(sheet, i.color.rgb, i.uv.x + i.uv.y == 0); s.albedo = c * .5; s.emit = c * (.60 * windows); }
    case 7u: { s.albedo = PAINTS[u32(i.k.y) & 15u]; s.rough = .32; s.metal = .1; s.coat = .9 * f32(i.k.y < 9.5); s.coatNormal = N; s.coatRough = .06; if (i.k.y > 9.5) { s.rough = .6; } }
    case 8u: { let q = signal_at(i.k.x); let on = f32(q == 0u || q == 1u); s.albedo *= .10; s.emit = vec3f(1, .035, .015) * (2.6 * on + .01); } case 9u: { let q = signal_at(i.k.x); let on = f32(q == 1u || q == 3u); s.albedo *= .10; s.emit = vec3f(1, .40, .02) * (2.4 * on + .01); } case 10u: { let on = f32(signal_at(i.k.x) == 2u); s.albedo *= .10; s.emit = vec3f(.03, 1, .32) * (1.9 * on + .008); }
    case 11u: { s.emit = i.color.rgb * (3.0 * max(lamps, .25 * windows)); } case 12u: { s.rough = .9; s.albedo = vec3f(.018); } case 13u: { s.rough = .9; s.trans = .3; s.albedo *= .55 + .9 * lot3(u32(i32(i.rel.x * 0 + i.height * 31) + 9), u32(i32((i.n.x + 2) * 9)), 3u); }
    case 14u: { let r = town_reflect(i.rel + V.cam, reflect(normalize(i.rel), normalize(N + vec3f(sin(F.time * 2 + i.rel.x * 0 + (i.rel.x + V.cam.x) * 5), cos(F.time * 1.7 + (i.rel.y + V.cam.y) * 5), 0) * .04)), 2); s.albedo *= .3; s.rough = .1; s.emit = r * .35; } case 15u: { s.emit = i.color.rgb * select(.2, 2.5, fract(F.time * .6) < .5); } default: {} }
  if (snowy > 0 && i.made != 4u && i.made != 14u && i.made != 11u) { s.albedo = mix(s.albedo, SNOW, snowy); s.rough = mix(s.rough, .85, snowy); s.coat *= 1 - snowy; s.metal *= 1 - snowy; } s.rough *= mix(1, .8, sat(F.wet)); return s;
}
@fragment fn thing_fs(i: ThingIn) -> @location(0) vec4f { let a = dpdx(i.uv); let b = dpdy(i.uv); let sheet = textureSampleGrad(townSheet, linearClamp, i.uv, a, b).rgb; let s = thing_surface(i, sheet); var m = vec3f(0); if (s.coat > 0) { m = town_reflect(i.rel + V.cam, reflect(normalize(i.rel), s.normal), i.height + 1); } return town_out(town_lit(s, i.rel, i.height, i.pix.xy, m)); }
@fragment fn thing_far(i: ThingIn) -> @location(0) vec4f { let sheet = textureSampleBias(townSheet, linearClamp, i.uv, 1).rgb; let s = thing_surface(i, sheet); return town_out(town_plain(s.albedo, s.normal, i.rel, i.height) + s.emit); }

// ---------------------------------------------------------------- marks of the tyres on dry streets: ribbons just over the ground
struct SkidIn { @builtin(position) pix: vec4f, @location(0) at: vec2f, @location(1) dark: f32, @location(2) rel: vec3f }
@vertex fn skid_vs(@location(0) pos: vec3f, @location(1) k: vec2f) -> SkidIn { var o: SkidIn; o.rel = pos - V.cam; let d = length(o.rel); o.pix = V.viewProj * vec4f(o.rel * (1 - .02 / max(d, 1.0) - .0015), 1); o.at = k; o.dark = abs(k.y); return o; }
@fragment fn skid_fs(i: SkidIn) -> @location(0) vec4f { let P = i.rel.xy + V.cam.xy; let n = town_noise(P, .07, 5u) * .5 + town_noise(P, .31, 6u) * .5; let a = i.dark * smoothstep(1.0, .75, abs(i.at.x)) * smoothstep(.12, .62, n + i.dark * .3) * (1 - smoothstep(60.0, 110.0, length(i.rel))); return vec4f(0, 0, 0, sat(a) * .72); }
