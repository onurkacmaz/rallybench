// Streets, pavements, squares, lawns, kerbs and the hills behind the city. Mesh: groundOf() in src/world/make/town_maker.ts. The light is that of the road of the film (shade_ground in road_common.wgsl): a wet street mirrors houses and signs.
struct TownIn { @builtin(position) pix: vec4f, @location(0) rel: vec3f, @location(1) normal: vec3f, @location(2) uv: vec2f, @location(3) @interpolate(flat) id: u32, @location(4) @interpolate(flat) lay: u32 }
@vertex fn town_vs(@location(0) pos: vec3f, @location(1) nrm: vec4f, @location(2) uv: vec2f, @location(3) id: u32) -> TownIn { var o: TownIn; o.rel = pos - V.cam; o.pix = V.viewProj * vec4f(o.rel, 1); o.normal = nrm.xyz; o.uv = uv; o.id = id; o.lay = u32(round(nrm.w * 127)); return o; }

/** Paint and rails of a street: x = white, y = iron. d = metres to the right of its middle, t = along it, px = size of the pixel in both directions. */
fn street_marks(e: u32, d: f32, t: f32, px: vec2f) -> vec2f {
  let S = townStreets[e * 2u]; let C = townStreets[e * 2u + 1u]; let kind = u32(S.x); let W = S.z; let a = t - C.x; let b = S.w - C.y - t; let flags = u32(S.y); if (kind == 3u || kind == 4u) { return vec2f(0); } let ad = abs(d); let body = step(6.6, a) * step(6.6, b); var p = 0.0; var iron = 0.0;
  // crossings for people, stop lines
  if ((kind <= 1u || W > 4.6) && (flags & 4u) == 0u) { let z = max(stroke(a - 2.7, 1.5, px.y), stroke(b - 2.7, 1.5, px.y)); let s = fract(d + .25) - .25; p = max(p, z * stroke(s, .25, px.x) * step(ad, W - .3)); p = max(p, stroke(b - 5.3, .2, px.y) * step(.15, d) * step(d, W - C.z - .1)); p = max(p, stroke(a - 5.3, .2, px.y) * step(d, -.15) * step(-(W - C.z - .1), d)); }
  if (kind == 0u) {
    p = max(p, body * stroke(ad - .28, .06, px.x)); p = max(p, body * stroke(ad - W * .52, .06, px.x) * stroke(fract(t / 9) * 9 - 1.5, 1.5, px.y)); p = max(p, body * stroke(ad - (W - .32), .06, px.x)); let x = ad - 2.05; iron = stroke(abs(x) - .72, .034, px.x) + .5 * stroke(abs(x) - .665, .02, px.x);
    // arrows before the lights
    for (var k = 0; k < 2; k++) { let q = select(a, b, k == 0) - 17; let side = select(-d, d, k == 0); let u = side - select(W * .26, W * .76, side > W * .52); if (side > 0 && abs(q) < 2.6) { let head = sat((.42 - abs(u) - max(1.0 - (-q), 0) * .0) / px.x) * step(-2.4, q) * step(q, -1.2) * step(abs(u), (q + 2.4) * .36); p = max(p, max(head, stroke(u, .075, px.x) * step(-1.3, q) * step(q, 2.4))); } }
  } else if (kind == 1u || kind == 5u) { let near = step(min(a, b), 24); p = max(p, body * stroke(d, .06, px.x) * max(near, stroke(fract(t / 12) * 12 - 1.5, 1.5, px.y))); if (kind == 5u) { p = max(p, body * stroke(ad - (W - .3), .06, px.x)); } }
  if (C.z > 0) { let x = ad - (W - C.z); p = max(p, .9 * body * stroke(x, .05, px.x) * stroke(fract((t - C.x - 6.9) / 5.6) * 5.6 - 2.8, 2.2, px.y)); p = max(p, body * step(0.0, x) * stroke(fract((t - C.x - 6.9) / 5.6 + .5) * 5.6 - 2.8, .05, px.y) * step(x, 1.9)); }
  return vec2f(p, iron);
}

/** Stones in rows: x, y = slopes, z = 0 in the joint .. 1 on the stone, w = number of the stone. size = width and length of a stone, joint in metres. */
fn stones(q: vec2f, size: vec2f, joint: f32, px: f32) -> vec4f {
  let r = q.y / size.y; let row = floor(r); let c = q.x / size.x + .5 * (row - 2 * floor(row * .5)) + lot3(u32(i32(row) + 9000), 3u, 1u) * .16; let e = (fract(vec2f(c, r)) - .5) * size; let m = size * .5 - abs(e); let near = min(m.x, m.y); let on = smoothstep(joint * .4 - px, joint + px * 1.4, near);
  let id = lot3(u32(i32(row) + 9000), u32(i32(floor(c)) + 9000), 7u); let edge = 1 - smoothstep(joint, joint * 4, near); let sl = select(vec2f(0, sign(e.y)), vec2f(sign(e.x), 0), m.x < m.y) * edge * .55; return vec4f(sl * smoothstep(.03, .008, px), on, id);
}

fn town_ground(i: TownIn) -> Ground {
  let P = i.rel.xy + V.cam.xy; let dist = length(i.rel); let dx = dpdx(P); let dy = dpdy(P); let foot = max(length(dx), length(dy)); let ux = dpdx(i.uv); let uy = dpdy(i.uv); let px = vec2f(length(vec2f(ux.x, uy.x)), length(vec2f(ux.y, uy.y))) + 1e-4; let geo = normalize(i.normal); let T = normalize(vec3f(1, 0, 0) - geo * geo.x); let B = cross(geo, T);
  let n1 = textureSampleGrad(noiseTex, softRepeat, P / 7.3, N_ROAD, dx / 7.3, dy / 7.3); let n2 = textureSampleGrad(noiseTex, softRepeat, P / 1.13, N_ROAD, dx / 1.13, dy / 1.13); let n3 = textureSampleGrad(noiseTex, softRepeat, P / 41, N_ROAD, dx / 41, dy / 41); let k = plan_kerb(P); let zone = plan_zone(P); let fine = 1 - smoothstep(.006, .03, foot);
  var col = vec3f(.05); var rough = .72; var h = 0.0; var sl = vec2f(0); var wetable = 1.0; var iron = 0.0; var ao = 1.0; var lost = .03; var line = .6; var over = -1.0; let street = i.lay == 0u; let paved = i.lay == 2u; let kind = select(9u, u32(townStreets[i.id * 2u].x), street); let sett = (street && (kind == 3u || kind == 4u)) || (!street && !paved && zone == 14u);
  if (i.lay == 4u) {
    // hills: spruce and birch, seen from far away
    let q = P / 23; let f = textureSampleGrad(noiseTex, softRepeat, q, N_ROAD, dx / 23, dy / 23); let wood = mix(vec3f(.020, .027, .016), vec3f(.090, .055, .016), smoothstep(.52, .70, f.x + (n1.y - .5) * .5) * smoothstep(.35, .6, n3.z)); col = mix(wood * (.55 + .9 * f.y), vec3f(.050, .056, .024), smoothstep(.62, .72, n3.x)); rough = .92; wetable = 0; lost = .1; ao = .75 + .25 * f.z;
  } else if (i.lay == 3u) { col = vec3f(.245, .24, .23) * (.72 + .5 * n2.x); rough = .7; h = 2; wetable = .5; ao = .8; }
  else if (paved) {
    // ---- pavements, squares, lawns
    let green = (zone == 9u || zone == 10u || zone == 4u) && k > 2.35; let q = i.uv;
    if (k < .30) { let s = stones(vec2f(q.x, q.y), vec2f(1.1, 50), .006, foot); col = vec3f(.27, .265, .25) * (.76 + .42 * n2.x) * mix(.6, 1, s.z); rough = .62; h = 2.5; }
    else if (zone == 13u || green) {
      let way = green && zone != 4u && abs(sin(P.x / 37 + sin(P.y / 53) * 1.3)) < .13; let l = select(T_TURF, T_GRAVEL, way); let m = textureSampleGrad(tileColor, sharpRepeat, P / 1.3, l, dx / 1.3, dy / 1.3); let g = slope_of(textureSampleGrad(tileShape, sharpRepeat, P / 1.3, l, dx / 1.3, dy / 1.3).xy); col = m.rgb * select(.95, .80, way); let leaf = textureSampleGrad(tileColor, sharpRepeat, P / 1.7 + .3, T_LITTER, dx / 1.7, dy / 1.7).rgb; if (!way) { col = mix(col, leaf, smoothstep(.60, .74, n1.x + (n2.z - .5) * .3) * .75); }
      sl = g * .7 * fine; rough = .85; wetable = .12; h = 4; lost = .06;
    } else {
      var size = vec2f(.62, .42); var c = vec3f(.255, .250, .236); if (zone == 3u || zone == 8u) { size = vec2f(.21, .135); c = vec3f(.150, .142, .132); } else if (zone == 7u) { size = vec2f(1.0, .5); c = vec3f(.255, .245, .225); } else if (zone == 5u || zone == 6u || zone == 12u) { size = vec2f(4.2, 4.2); c = vec3f(.165, .162, .152); } else if (zone == 11u) { size = vec2f(.8, .8); c = vec3f(.215, .205, .185); }
      let s = stones(q, size, select(.007, .012, size.x > 3), foot); col = c * (.80 + .34 * s.w * smoothstep(.12, .02, foot) + .17 * (1 - smoothstep(.02, .12, foot)) + (n2.x - .5) * .30) * (.88 + .24 * n1.y); if (zone == 7u) { let ring = length(P - floor(P / 24 + .5) * 24); col *= mix(1, .55, stroke(ring - 9, .35, foot) + stroke(fract(P.x / 12) * 12 - 6, .2, foot)); }
      col = mix(vec3f(.045, .040, .034), col, s.z); sl = s.xy * .5; h = mix(-2.2, .6, s.z); let gum = smoothstep(.80, .86, n2.w) * fine; col *= 1 - .35 * gum; rough = .74;
    }
  } else if (sett) {
    // ---- setts of the old streets
    let q = select(vec2f(P.x * .94 + P.y * .34, P.y * .94 - P.x * .34), i.uv, street); let s = stones(q, vec2f(.205, .132), .010, foot); let a = textureSampleGrad(aggShape, sharpRepeat, P / .9, dx / .9, dy / .9); col = mix(vec3f(.17, .165, .16), vec3f(.20, .165, .14), s.w) * (.60 + .62 * mix(.5, fract(s.w * 7.3), fine)) * (.86 + .28 * n1.x); col = mix(vec3f(.036, .032, .026), col, s.z); sl = s.xy + slope_of(a.xy) * .12 * fine; h = mix(-6.5, .4, s.z); rough = .55; line = .5;
  } else {
    // ---- tarmac
    let R = vec2f(.93232729, .36161543); let au = vec2f(R.x * P.x - R.y * P.y, R.y * P.x + R.x * P.y) / 1.5; let ax = vec2f(R.x * dx.x - R.y * dx.y, R.y * dx.x + R.x * dx.y) / 1.5; let ay = vec2f(R.x * dy.x - R.y * dy.y, R.y * dy.x + R.x * dy.y) / 1.5; let cs = textureSampleGrad(aggColor, sharpRepeat, au, ax, ay).rgb; let an = textureSampleGrad(aggShape, sharpRepeat, au, ax, ay); let gs = slope_of(an.xy);
    var mend = 0.0; var seam = 0.0; if (street) { let c = vec2f(floor(i.uv.x / 3.4), floor(i.uv.y / 13)); let r = lot3(i.id, u32(i32(c.x) + 64), u32(c.y + 8)); if (r < .24) { let z = (fract(vec2f(i.uv.x / 3.4, i.uv.y / 13)) - .5) * vec2f(3.4, 13); let half = vec2f(.5 + 1.1 * fract(r * 31), .8 + 4.6 * fract(r * 57)); let q = half - abs(z); let m = min(q.x, q.y); mend = sat(m / foot + .5); seam = stroke(m, .022, foot); } }
    let hs = an.w * 4 - 3; let bit = mix(-1.1, -.35, mend) + (n2.x - .5) * .7 + (n1.y - .5) * .6; let soft = .16 + smoothstep(.003, .02, foot) * .8; let ex = smoothstep(bit - soft, bit + soft, hs); col = mix(vec3f(.0165, .0160, .0157), cs * .70, ex) * mix(.86 + .34 * n1.x, .62, mend); h = max(hs, bit); sl = vec2f(R.x * gs.x + R.y * gs.y, -R.y * gs.x + R.x * gs.y) * .5 * ex * fine; rough = mix(.42, .62, ex); lost = .01 + .05 * (1 - fine);
    let ck = textureSampleGrad(crackTex, sharpRepeat, P / vec2f(5.6, 22.4), dx / vec2f(5.6, 22.4), dy / vec2f(5.6, 22.4)); let sev = smoothstep(.45, .8, n3.y) * (1 - mend); let crack = smoothstep(1.6, .2, ck.x * 80 - ck.y * 9 * sev) * smoothstep(.10, .3, ck.y * sev) * (1 - smoothstep(.01, .045, foot)); col = mix(col, vec3f(.006), max(crack, seam * .8)); h -= crack * 3;
    // oil and rubber where everybody drives, light dust along the kerb
    col *= 1 - .22 * smoothstep(.45, .8, n1.w) * n3.w; col = mix(col, vec3f(.070, .064, .054), smoothstep(-.9, -.1, k) * .35 * (.5 + n2.y));
    if (k > -.30) { col = mix(col, vec3f(.13, .127, .118) * (.7 + .5 * n2.x), .8 * sat((k + .30) / foot + .5)); h = mix(h, -.8, .7); }
    if (street) {
      let m = street_marks(i.id, i.uv.x, i.uv.y, px); let worn = smoothstep(.10, .55, n2.y * .6 + n1.z * .5 + .12) * (.55 + .45 * smoothstep(-1.6, -.4, hs)); let w = m.x * worn; col = mix(col, vec3f(.50, .50, .475) * (.8 + .25 * n2.x), w); rough = mix(rough, .5, w); h += w * .8; iron = m.y; col = mix(col, vec3f(.36, .345, .33), sat(m.y)); rough = mix(rough, .28, sat(m.y)); sl *= 1 - sat(m.y);
      // covers of the drains
      let cell = floor(i.uv.y / 19); let r = lot3(i.id, u32(cell + 3), 41u); let q = vec2f(i.uv.x - (fract(r * 17) - .5) * townStreets[i.id * 2u].z * 1.1, (fract(i.uv.y / 19) - .5) * 19 - (r - .5) * 9); let c = length(q); if (c < .5 && r < .8) { let lid = sat((.33 - c) / foot + .5); let rim = stroke(c - .35, .03, foot); let grid = smoothstep(.2, .8, abs(fract(q.x * 14) - .5) * 2) * smoothstep(.2, .8, abs(fract(q.y * 14) - .5) * 2) * fine; col = mix(col, vec3f(.055, .050, .046) * (.6 + .7 * grid), max(lid, rim)); iron = max(iron, lid * .6); rough = mix(rough, .42, lid); sl *= 1 - lid; h = mix(h, .2 + grid, lid); }
      let e = fract(i.uv.y / 23.7 + r * .1) * 23.7 - 11.8; if (k > -.42 && k < -.04 && abs(e) < .26) { let bars = smoothstep(.25, .6, abs(fract(e * 17) - .5) * 2); col = mix(vec3f(.004), vec3f(.06, .056, .052), mix(.5, bars, fine)); iron = .5; rough = .4; }
      let W = townStreets[i.id * 2u].z; line = smoothstep(.36, .12, abs(abs(abs(i.uv.x) - W * .42) - .76));
    }
    over = k;
  }
  // ---- water: a film in the hollows, puddles, a stream along the gutter
  let r2 = n2.x; let w = town_pool(P, k) * 1150 - 2.4 + (r2 - .5) * 2.2 + (n1.w - .5) * 2.0 + select(26 * (F.wet - 1), 5 * (F.wet - 1), F.wet > 1); let dep = (w - h) * step(.3, wetable); let wm = smoothstep(-.35, .8 + lost * 8, dep) * step(.3, wetable); let damp = smoothstep(.05, .6, F.wet) * mix(.55, 1, wetable);
  col = pow(saturate_color(col, 1.05), vec3f(1.03)) * mix(.98, mix(.72, .52, wetable), damp); col = mix(col, mix(col, vec3f(.0085, .0090, .0088), .45 + .4 * smoothstep(.5, 9.0, dep)), wm);
  var o: Ground; var u = surface_default(); let up = vec3f(0, 0, 1); let n = tilt(geo, sl, T, B); u.geo = geo; u.normal = normalize(mix(seen(n, geo, i.rel / -dist, 1 - wetable), up, wm)); u.coatNormal = normalize(mix(tilt(geo, sl * .45, T, B), up, wm)); u.albedo = col; u.rough = mix(rough, rough * .82, damp); u.f0 = .035 * mix(.7, 1, damp); u.metal = sat(iron) * .8; u.coat = damp * wetable * mix(.9, .6, sat(iron)); u.coatRough = mix(.22, .075 + .05 * n1.x, damp); u.ao = ao * mix(.70, 1, smoothstep(0.0, .5, abs(k))); o.lost = lost; o.coatLost = lost * .3;
  o.sheet = wm; var wn = vec2f(0); var wz = 0.0; if (wm > .001) { let t = F.time * .05; wn = (textureSampleGrad(noiseTex, softRepeat, P * .5 + vec2f(t, t * .7), N_WATER, dx * .5, dy * .5).xy - .5) * .03; let fade = 1 - smoothstep(5.0, 13.0, dist); if (fade > 0 && F.rain > 0) { let q = rain_rings(P - 64 * floor(P / 64), dx, dy, F.time, F.rain); wn += q.xy * fade; wz = q.z * fade * fade; } }
  o.sheetNormal = tilt(up, wn, T, B); o.sheetRough = sqrt(sqrt(sq(mix(.022, .05, smoothstep(8.0, 70.0, dist)) * mix(.022, .05, smoothstep(8.0, 70.0, dist))) + wz)); o.sheetF0 = .02; o.s = u; o.glitter = sun_glitter();
  if (F.snow > 0) { if (i.lay == 0u || i.lay == 1u) { snow_road(&o, vec4f(n1.x, n1.y, n2.x, n2.y), vec2f(line, 0), over, geo, h); } else if (i.lay != 3u) { snow_land(&o, vec2f(n1.x, n3.x), geo); } }
  return o;
}
/** A lamp in a puddle comes and goes with every ripple. So the wet street stays below the brightness from which the lens throws stars (34 after the exposure of 12 to 33), only the lamps themselves have them. */
const STREET_MOST = .9;
@fragment fn town_fs(i: TownIn) -> @location(0) vec4f { return vec4f(no_more(town_out(shade_ground(town_ground(i), i.rel, i.rel.xy + V.cam.xy, i.pix.xy, 0)).rgb, STREET_MOST), 1); }
/** Mean colours, for the cube around the car. What is wet mirrors sky and walls by formula and never the cube itself: at flat angles nearly all light comes back, the street would mirror the street, and light would grow from picture to picture until it bursts in one colour. */
@fragment fn town_far(i: TownIn) -> @location(0) vec4f {
  let P = i.rel.xy + V.cam.xy; let zone = plan_zone(P); var c = vec3f(.046, .045, .044); if (i.lay == 2u || i.lay == 3u) { c = vec3f(.17, .165, .155); if (zone == 13u || zone == 9u || zone == 10u) { c = vec3f(.055, .058, .022); } } else if (i.lay == 4u) { c = vec3f(.035, .034, .017); } let n = normalize(i.normal); c = mix(c * mix(1, .6, sat(F.wet)), SNOW * .8, F.snow * .8 * step(.5, n.z)); let q = max(dot(n, normalize(-i.rel)), .03); let w = min(sat(F.wet) * (film_share(q, .3, .02) + .04), .9) * (1 - F.snow) * step(.5, n.z); let r = reflect(normalize(i.rel), n); return town_out(c * ground_light(P, 1) * (1 - w) + town_reflect(i.rel + V.cam, normalize(vec3f(r.xy, max(abs(r.z), .06))), 2) * w);
}

// ---------------------------------------------------------------- river and sea: one level plane; the ground lies over it wherever there is land
struct SeaIn { @builtin(position) pix: vec4f, @location(0) rel: vec3f }
override SEA: f32 = .35;
@vertex fn sea_vs(@builtin(vertex_index) k: u32) -> SeaIn { let q = vec2f(f32(k & 1u), f32((k >> 1u) & 1u)); let c = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1))[k]; var o: SeaIn; o.rel = vec3f(c * 7000 + q * 0, SEA - V.cam.z); o.pix = V.viewProj * vec4f(o.rel, 1); return o; }
fn sea_color(rel: vec3f) -> vec3f {
  // the size of a pixel on the water out of the angle: differences between neighbours are worth nothing at the horizon
  let P = rel.xy + V.cam.xy; let t = F.time; let far = length(rel); let ray = 2 * V.tanX * V.size.z * far; let foot = ray * sqrt(min(far / max(abs(rel.z), .3), 400.0)); let size = f32(textureDimensions(noiseTex).x); let a = textureSampleLevel(noiseTex, softRepeat, P / 9 + vec2f(.021, .013) * t, N_WATER, log2(max(foot * size / 9, 1.0))); let b = textureSampleLevel(noiseTex, softRepeat, P / 3.1 + vec2f(-.033, .026) * t + .4, N_WATER, log2(max(foot * size / 3.1, 1.0))); let n = normalize(vec3f(-(a.xy + b.zw - 1) * mix(.16, .05, smoothstep(30.0, 400.0, far)), 1));
  let v = normalize(-rel); let r = reflect(-v, n); let f = fresnel1(.02, max(dot(n, v), .02)); let P3 = rel + V.cam; let e = ambient_fetch(P, 1).zp; var c = vec3f(.018, .030, .030) * e * (1 - f) + town_reflect(P3, normalize(vec3f(r.xy, abs(r.z))), 2) * f; if (F.sun > 0) { let h = normalize(F.sunDir + v); let q = max(dot(n, F.sunDir), 0); c += F.sunColor * F.sun * sun_glitter() * q * fresnel1(.02, sat(dot(v, h))) * ggx(sat(dot(n, h)), q, max(dot(n, v), .02), .22); } return c;
}
@fragment fn sea_fs(i: SeaIn) -> @location(0) vec4f { return town_out(sea_color(i.rel)); }
