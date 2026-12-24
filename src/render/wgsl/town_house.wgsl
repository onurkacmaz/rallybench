// Houses of the city: whole walls are single faces, everything on them is worked out here: windows with depth, rooms behind them, shops, doors, bricks and boards. Meshes: housesOf() in src/world/make/town_maker.ts. Comes after town_common.wgsl.
struct FaceIn { @builtin(position) pix: vec4f, @location(0) rel: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f, @location(3) @interpolate(flat) id: u32, @location(4) @interpolate(flat) kind: u32 }
@vertex fn face_vs(@location(0) pos: vec3f, @location(1) nrm: vec4f, @location(2) uv: vec2f, @location(3) id: u32) -> FaceIn {
  var o: FaceIn; o.rel = pos - V.cam; o.uv = uv; o.id = id; o.kind = u32(round(nrm.w * 127)); if (V.kind == 1) { let below = dot(V.mirrorClip.xyz, pos) + V.mirrorClip.w; if (below < 0) { o.rel -= V.mirrorClip.xyz * below; if (o.kind == 0u) { o.uv.y -= below; } } } o.pix = V.viewProj * vec4f(o.rel, 1); o.n = nrm.xyz; return o;
}
/** Warm lamps, cold tubes, now and then the blue of a screen. */
fn room_light(r: f32) -> vec3f { if (r < .62) { return vec3f(1, .66, .34); } if (r < .84) { return vec3f(1, .82, .58); } if (r < .95) { return vec3f(.86, .95, 1); } return vec3f(.42, .60, 1); }
const NEONS = array<vec3f, 6>(vec3f(1, .05, .11), vec3f(.05, .50, 1), vec3f(1, .50, .05), vec3f(.10, 1, .30), vec3f(.70, .10, 1), vec3f(1, .19, .02));
/** Colour of the walls by style (stone, brick, glass, concrete, plaster, wood, shed, factory) and lot; the trims in TRIM of town_maker.ts belong to them. */
fn house_color(style: u32, r: f32) -> vec3f {
  let k = u32(r * 6.999); switch (style) {
    case 0u: { return array<vec3f, 7>(vec3f(.44, .40, .33), vec3f(.38, .34, .28), vec3f(.31, .30, .28), vec3f(.50, .46, .39), vec3f(.42, .35, .27), vec3f(.35, .345, .33), vec3f(.47, .41, .32))[k]; }
    case 1u, 7u: { return array<vec3f, 7>(vec3f(.23, .082, .052), vec3f(.29, .125, .075), vec3f(.19, .095, .070), vec3f(.35, .24, .15), vec3f(.26, .098, .058), vec3f(.31, .16, .10), vec3f(.17, .07, .055))[k]; }
    case 2u: { return array<vec3f, 7>(vec3f(.09, .105, .12), vec3f(.16, .17, .17), vec3f(.055, .065, .075), vec3f(.20, .19, .17), vec3f(.08, .10, .10), vec3f(.13, .15, .17), vec3f(.05, .05, .055))[k]; }
    case 3u: { return array<vec3f, 7>(vec3f(.34, .33, .31), vec3f(.28, .28, .27), vec3f(.40, .38, .34), vec3f(.31, .33, .34), vec3f(.37, .34, .30), vec3f(.25, .26, .27), vec3f(.42, .41, .38))[k]; }
    case 4u: { return array<vec3f, 7>(vec3f(.54, .38, .17), vec3f(.46, .24, .15), vec3f(.38, .42, .33), vec3f(.60, .54, .42), vec3f(.30, .37, .45), vec3f(.55, .41, .33), vec3f(.48, .48, .44))[k]; }
    case 5u: { return array<vec3f, 7>(vec3f(.24, .040, .026), vec3f(.58, .56, .50), vec3f(.48, .33, .09), vec3f(.13, .21, .28), vec3f(.16, .23, .14), vec3f(.29, .050, .032), vec3f(.62, .59, .52))[k]; }
    default: { return array<vec3f, 7>(vec3f(.30, .34, .36), vec3f(.12, .22, .34), vec3f(.36, .13, .08), vec3f(.40, .41, .39), vec3f(.16, .26, .21), vec3f(.24, .25, .26), vec3f(.44, .40, .31))[k]; }
  }
}
/** Size of the windows of a style in a bay W metres wide on a floor of the height f: half width, lower and upper edge, depth. */
fn window_of(style: u32, W: f32, f: f32) -> vec4f {
  switch (style) { case 0u: { return vec4f(min(.62, W * .3), .72, f - .62, .24); } case 1u: { return vec4f(min(.66, W * .3), .80, f - .55, .17); } case 2u: { return vec4f(W * .5 - .035, .62, f - .06, .05); } case 3u: { return vec4f(W * .5 - .22, .95, f - .42, .14); } case 4u: { return vec4f(min(.60, W * .28), .82, f - .52, .15); } case 5u: { return vec4f(min(.48, W * .26), .80, f - .55, .06); } case 7u: { return vec4f(W * .5 - .55, 1.0, f - .45, .12); } default: { return vec4f(W * .5 - .5, 5.6, 7.0, .08); } }
}

struct Wall { albedo: vec3f, rough: f32, normal: vec3f, ao: f32, emit: vec3f }
/** Bricks, boards, plates, plaster. q = metres along the wall and above the ground, px = size of the pixel. */
fn wall_skin(style: u32, c: vec3f, q: vec2f, px: f32, N: vec3f, T: vec3f, lot: f32, n: vec4f) -> Wall {
  var o = Wall(c, .82, N, 1, vec3f(0)); let near = 1 - smoothstep(.012, .05, px); var tiltx = 0.0; var tiltz = 0.0;
  if (style == 1u || style == 7u) { let r = q.y / .077; let row = floor(r); let x = q.x / .25 + .5 * (row - 2 * floor(row * .5)); let e = min(min(fract(x), 1 - fract(x)) * .25, min(fract(r), 1 - fract(r)) * .077); let on = mix(.86, smoothstep(.003, .009, e), near); let id = lot3(u32(i32(row) + 64), u32(i32(floor(x)) + 512), 3u); o.albedo = mix(vec3f(.30, .28, .25), c * (.72 + .56 * mix(.5, id, near)), on); tiltz = (smoothstep(.014, .004, fract(r) * .077) - smoothstep(.014, .004, (1 - fract(r)) * .077)) * .5 * near; o.rough = .86; }
  else if (style == 5u) { let r = q.y / .165; let f = fract(r); let far = 1 - smoothstep(.02, .09, px); o.albedo = c * mix(.94, 1 - .5 * smoothstep(.10, 0, f), far); tiltz = -.12 * far; o.rough = .62; }
  else if (style == 0u) { let r = q.y / .46; let row = floor(r); let x = q.x / .92 + .5 * (row - 2 * floor(row * .5)); let e = min(min(fract(x), 1 - fract(x)) * .92, min(fract(r), 1 - fract(r)) * .46); let far = 1 - smoothstep(.02, .10, px); let id = lot3(u32(i32(row) + 64), u32(i32(floor(x)) + 512), 5u); o.albedo = c * (.90 + .16 * id * far + .05) * mix(1, .52 + .48 * smoothstep(.004, .022, e), far); o.rough = .74; }
  else if (style == 6u) { let w = q.x / .27; let far = 1 - smoothstep(.03, .13, px); tiltx = sin(w * 6.2832) * .55 * far; o.rough = .45; let seam = stroke(fract(q.y / 3.1) * 3.1 - .03, .02, px); o.albedo = c * (1 - .4 * seam); }
  else if (style == 3u) { let e = min(abs(fract(q.y / 3.1 + .5) - .5) * 3.1, 1.0); o.albedo = c * (.93 + .14 * n.x) * mix(1, .6 + .4 * smoothstep(.004, .02, e), 1 - smoothstep(.02, .1, px)); o.rough = .78; }
  else if (style == 2u) { o.rough = .35; }
  else { o.albedo = c * (.90 + .20 * n.x); }
  // rain has washed the walls: streaks, dark feet
  o.albedo *= (1 - .20 * smoothstep(.50, .80, n.y) * smoothstep(.25, .7, n.z)) * mix(.68, 1, smoothstep(.0, .75, q.y + n.x * .3)); o.normal = normalize(N + T * tiltx + vec3f(0, 0, tiltz)); return o;
}

/** What one sees behind a pane. at = place on it (metres from the middle of the bay, above the floor), d = direction along the wall, up, into the house; f = height of the room, w = half width, deep = its depth. */
fn room(at: vec2f, d: vec3f, w: f32, f: f32, deep: f32, r: vec3f, light: vec3f, day: vec3f) -> vec3f {
  let k = max(d.z, .05); let tn = deep / k; let tx = (select(-w, w, d.x > 0) - at.x) / select(-max(-d.x, 1e-3), max(d.x, 1e-3), d.x > 0); let ty = (select(0.0, f, d.y > 0) - at.y) / select(-max(-d.y, 1e-3), max(d.y, 1e-3), d.y > 0); let t = min(tn, min(tx, ty)); let p = vec3f(at + d.xy * t, d.z * t); var c = mix(vec3f(.50, .44, .36), vec3f(.36, .42, .44), r.x) * (.8 + .4 * r.y);
  if (t == ty) { c = select(vec3f(.16, .10, .065), vec3f(.62, .60, .56), d.y > 0); } else if (t == tn) { let q = vec2f(p.x / .9 + r.z * 7, p.y); let pic = step(abs(fract(q.x) - .5), .28) * step(1.1, q.y) * step(q.y, 1.75); c = mix(c, mix(vec3f(.5, .16, .08), vec3f(.10, .22, .30), fract(r.z * 13 + floor(q.x) * .37)), pic * .8); c = mix(c, vec3f(.10, .07, .05), step(q.y, .75) * step(.35, fract(q.x * .5 + r.x))); } else { c *= .85; }
  let lamp = distance(p, vec3f(0, f - .35, deep * .5)); return c * (light * (.42 + 1.1 / (1 + lamp * lamp)) + day * exp(-p.z * .55)); 
}

fn face_wall(i: FaceIn, px: vec2f, n: vec4f, N: vec3f) -> vec3f {
  let id = i.id & 0x1fffu; let W = f32((i.id >> 13u) & 127u) * .05; let street = ((i.id >> 20u) & 1u) == 1u; let shop = ((i.id >> 21u) & 1u) == 1u; let blank = ((i.id >> 22u) & 1u) == 1u; let side = (i.id >> 23u) & 3u; let A = townHouses[id * 2u]; let C = townHouses[id * 2u + 1u]; let style = u32(A.x); let floors = A.y; let fh = A.z; let lot = u32(A.w); let g = C.x; let T = vec3f(-N.y, N.x, 0); let P = i.rel + V.cam; let sheltered = N.xy * 2.2;
  let d = normalize(i.rel); let D = vec3f(dot(d, T), d.z, max(-dot(d, N), .03)); let v = i.uv.y; let bay = floor(i.uv.x); let x = (fract(i.uv.x) - .5) * W; let below = v < g; let story = select(1 + floor((v - g) / fh), 0.0, below); let y = select(v - g - (story - 1) * fh, v, below); let f = select(fh, g, below); let ub = u32(i32(bay) + 8); let us = u32(max(story, 0)); let r = lot3(lot, ub * 4u + side, us); let r2 = lot3(lot + 77u, ub, us * 4u + side); let rc = lot3(lot, 5u, 1u);
  let color = house_color(style, rc); let foot = max(px.x, px.y); let skin = wall_skin(select(style, 0u, below && shop && style != 5u && style != 6u), select(color, mix(color, vec3f(.20, .195, .185), .55), below && shop && style != 5u), vec2f(i.uv.x * W, v), foot, N, T, f32(lot), n); var w = window_of(style, W, f); var on = !blank && story < floors && v > .02; var door = false; var show = false;
  if (style == 2u) { w.y = select(.62, .05, r2 < .0); }
  if (below && on) { if (shop) { show = true; door = lot3(lot, ub, 91u) < .30; w = vec4f(W * .5 - .11, select(.48, .04, door), g - 1.30, .22); } else if (street && style != 6u && style != 2u && lot3(lot, ub, 92u) < .20) { door = true; w = vec4f(.58, .02, 2.45, .30); } else if (style == 6u) { door = r < .45; if (door) { w = vec4f(min(W * .5 - .6, 2.1), .02, 4.4, .12); } } }
  let rim = vec2f(w.x - abs(x), min(y - w.y, w.z - y)); let cover = select(0.0, sat(rim.x / max(px.x, .002) + .5) * sat(rim.y / max(px.y, .002) + .5), on);
  // ---- the wall itself
  var s = surface_default(); s.geo = N; s.normal = skin.normal; s.albedo = skin.albedo; s.rough = mix(skin.rough, skin.rough * .8, sat(F.wet)); s.ao = skin.ao;
  if (cover < 1) {
    // sills, frames of stone around the windows
    let ring = max(-rim.x, -rim.y); let trim = on && !show && style != 2u && style != 6u && ring < .14 && rim.x > -.16; if (trim && style != 3u) { s.albedo = mix(s.albedo, select(vec3f(.52, .50, .45), vec3f(.62, .61, .57), style == 5u), sat((.12 - ring) / foot + .5) * .9); } if (on && y < w.y && y > w.y - .10 && abs(x) < w.x + .1) { s.albedo = mix(s.albedo, vec3f(.40, .39, .37), .8); s.ao = 1; } if (on && y < w.y - .1 && y > w.y - .5 && abs(x) < w.x + .06) { s.ao *= .80; }
    if (F.snow > 0 && on && y < w.y && y > w.y - .06 && abs(x) < w.x + .1) { s.albedo = mix(s.albedo, SNOW, F.snow); }
  }
  s.albedo *= mix(1, .74, sat(F.wet) * .8);
  var c = vec3f(0); if (cover < 1) { c = town_lit(s, i.rel, v, i.pix.xy, vec3f(0)); } if (cover <= 0) { return c; }

  // ---- through the opening: reveal, frame, glass, room
  let e = town_cube(P.xy + sheltered, v); let at = vec2f(x, y) + D.xy / D.z * w.w; let open = abs(at.x) < w.x && at.y > w.y && at.y < w.z; var q = vec3f(0); let soft = smoothstep(.02, .30, foot);
  if (!open && soft < 1) { var m = N; if (abs(at.x) >= w.x) { m = T * -sign(at.x); } else { m = vec3f(0, 0, select(-1.0, 1.0, at.y <= w.y)); } let sill = m.z > .5; q = select(skin.albedo * .9, mix(vec3f(.42, .41, .38), SNOW, F.snow), sill) * ambient_eval(e, m) * select(.55, .8, sill); if (F.sun > 0) { let k = dot(m, F.sunDir); if (k > 0) { q += F.sunColor * F.sun * sun_visible_vertex(i.rel + N * .3) * k * skin.albedo / PI * .6; } } }
  let a = clamp(at, vec2f(-w.x, w.y), vec2f(w.x, w.z)); let dark = select(vec3f(.60, .59, .55), vec3f(.032, .034, .036), style == 2u || style == 7u || show || (style == 1u && rc > .5) || style == 3u); let fw = max(px.x, .004); var bars = max(stroke(abs(a.x) - w.x, .055, fw), max(stroke(a.y - w.y, .055, fw), stroke(a.y - w.z, .055, fw)));
  if (show) { bars = max(bars, stroke(a.y - (w.z - .42), .025, fw)); if (door) { bars = max(bars, max(stroke(a.x, .045, fw), stroke(abs(a.x) - .06, .012, fw))); } } else if (style == 7u) { bars = max(bars, max(stroke(fract(a.x / .55) * .55 - .275, .016, fw), stroke(fract(a.y / .50) * .50 - .25, .016, fw))); } else if (style == 5u || (style == 1u && rc < .5)) { bars = max(bars, max(stroke(a.x, .022, fw), stroke(fract((a.y - w.y) / .48) * .48 - .24, .014, fw))); } else if (style != 2u) { bars = max(bars, max(stroke(a.x, .032, fw), stroke(a.y - mix(w.y, w.z, .70), .026, fw))); } else { bars = max(bars * .7, stroke(a.x, .02, fw)); }
  var pane = vec3f(0); let window = F.finish.y;
  if (door && !show) {
    // a front door, or the gate of a shed
    let wood = select(array<vec3f, 5>(vec3f(.17, .055, .03), vec3f(.03, .075, .06), vec3f(.03, .055, .11), vec3f(.10, .055, .025), vec3f(.05, .05, .052))[u32(r2 * 4.99)], vec3f(.26, .27, .27) * (.7 + .6 * r2), style == 6u); var m = N; var k = 1.0; if (style == 6u) { k = .72 + .28 * smoothstep(.0, .3, fract(a.y / .5)); } else { let z = abs(vec2f(abs(a.x) - .28, fract(a.y / .78) - .5)); k = 1 - .45 * stroke(max(z.x - .19, (z.y - .38) * .78), .012, fw); } pane = wood * k * ambient_eval(e, N) * .7; let lit = step(.45, r); if (style != 6u && a.y > 2.02) { pane = room_light(r) * (.10 * window * lit) + town_reflect(P, reflect(d, N), v) * .08; } bars *= .4;
  } else {
    let day = e.zp * .05 + (e.xp + e.xn + e.yp + e.yn) * .055; let deep = select(3.4 + 2.2 * r2, 5.5, show || style == 2u); var lit = step(r, select(.44, .60, style == 2u || style == 3u) * mix(.55, 1, window)); var inner = vec3f(0); let light = room_light(fract(r2 * 7.7));
    if (show) {
      // a shop: bright inside, goods in the window
      let open_ = step(r2, .86); let warm = mix(vec3f(1, .80, .56), vec3f(.95, .98, 1), step(.7, fract(r2 * 5.3))); let L = warm * (.27 * (open_ * .94 + .06) * mix(.55, 1, window)); inner = room(a, D, w.x + .3, g - .7, deep, vec3f(r, r2, fract(r * 9)), L, day * 1.2); let b = a + D.xy / D.z * .55; let wide = .20 + .26 * r2; let rise = .38 + .16 * r; let cell = vec2f(floor(b.x / wide + 40), floor(b.y / rise)); let z = lot3(u32(cell.x), u32(cell.y + 4), lot + ub); let form = fract(vec2f(b.x / wide, b.y / rise)); let body = .18 + .28 * fract(z * 9); let tall = .30 + .52 * fract(z * 23); let neck = select(body, body * .45, form.y > tall * .72 && fract(z * 37) < .5); let thing = step(z, .78) * step(abs(form.x - .5), neck) * step(form.y, tall) * step(b.y, 1.62) * step(.42, b.y) * step(abs(b.x), w.x + .2); let hue = fract(z * 51); let goods = mix(mix(vec3f(.55, .10, .06), vec3f(.60, .42, .10), smoothstep(.2, .4, hue)), mix(vec3f(.08, .24, .30), vec3f(.62, .60, .55), smoothstep(.6, .8, hue)), smoothstep(.42, .55, hue)); inner = mix(inner, mix(goods, vec3f(lum(goods)), .35) * (L * 1.05 + day * 2), thing * (1 - soft)); let shelf = stroke(fract(b.y / rise) * rise - .01, .013, fw) * step(b.y, 1.66); inner = mix(inner, vec3f(.10) * (L + day), shelf * .8);
    } else {
      inner = room(a, D, W * .5 + .25, fh - .25, deep, vec3f(r, r2, fract(r * 9)), light * (.19 * window * lit), day * 2);
      // curtains and blinds
      let k = fract(r * 5.1 + r2 * 3.3); let b = a + D.xy / D.z * .12; if (style == 2u || style == 3u) { let down = w.z - (w.z - w.y) * (.15 + .75 * fract(k * 7)); if (k < .42 && b.y > down) { let slat = .55 + .45 * smoothstep(.2, .8, abs(fract(b.y / .05) - .5) * 2) * (1 - soft); inner = vec3f(.42, .41, .38) * slat * (day * 4 + light * (.05 * window * lit)); } }
      else { let cloth = array<vec3f, 5>(vec3f(.62, .58, .50), vec3f(.46, .15, .10), vec3f(.55, .55, .53), vec3f(.16, .24, .26), vec3f(.58, .44, .22))[u32(k * 4.99)]; let fold = .84 + .13 * sin(b.x * 41 + sin(b.x * 17 + r * 9) * 1.4 + r * 9) * (1 - soft); let shut = step(k, .22); if (abs(b.x) > w.x * mix(.58, 0, shut) && k < .75) { inner = cloth * fold * (day * 4.5 + light * (.085 * window * lit)); } }
    }
    let wob = vec3f(lot3(lot, ub, 33u) - .5, lot3(ub, us, 34u) - .5, lot3(us, lot, 35u) - .5) * .018; let m = normalize(N + wob); let R = reflect(d, m); let F0 = select(.045, .13, style == 2u); let fr = F0 + (1 - F0) * five(1 - dot(-d, m)); pane = inner * (1 - fr) * select(vec3f(.92), vec3f(.62, .72, .74), style == 2u) + town_reflect(P, R, v) * fr; if (F.sun > 0) { let k = max(dot(R, F.sunDir), 0); pane += F.sunColor * (F.sun * fr * 3.0 * pow(k, 500.0) * sun_visible_vertex(i.rel + N * .4)); }
  }
  let frame = dark * ambient_eval(e, N) * .8; pane = mix(pane, frame, sat(bars)); q = select(q, pane, open); q = mix(q, pane, soft); return mix(c, q, cover);
}

@fragment fn face_fs(i: FaceIn) -> @location(0) vec4f {
  let P = i.rel.xy + V.cam.xy; let N = normalize(i.n); let a = dpdx(i.uv); let b = dpdy(i.uv); let along = vec2f(dot(i.rel.xy, vec2f(-N.y, N.x)), i.rel.z); let dx = dpdx(along); let dy = dpdy(along); let px = vec2f(length(vec2f(dx.x, dy.x)), length(vec2f(dx.y, dy.y))) + 1e-4; let q = vec2f(dot(P, vec2f(-N.y, N.x)), i.rel.z + V.cam.z); let n = textureSampleGrad(noiseTex, softRepeat, q * vec2f(.23, .06), N_ROAD, dx * vec2f(.23, .06), dy * vec2f(.23, .06)); let gx = dpdx(P); let gy = dpdy(P); let sheet = textureSampleGrad(townSheet, linearClamp, i.uv, a, b).rgb;
  if (i.kind == 0u) { return town_out(face_wall(i, px, n, N)); }
  var s = surface_default(); s.geo = N; s.normal = N; let h = max(i.rel.z + V.cam.z - 3, 0); let id = i.id & 0x1fffu; let lot = u32(townHouses[id * 2u].w); let r = lot3(lot, 5u, 1u);
  if (i.kind == 1u) { let m = textureSampleGrad(noiseTex, softRepeat, P / 3.3, N_ROAD, gx / 3.3, gy / 3.3); s.albedo = vec3f(.075, .074, .072) * (.7 + .6 * m.x); s.rough = .9; if (F.snow > 0) { s.albedo = mix(s.albedo, SNOW, F.snow * .95); } }
  else if (i.kind == 2u) { let f = 1 - smoothstep(.04, .16, max(px.x, px.y)); let u = i.uv / vec2f(.26, .34); let row = floor(u.y); let w = fract(u.x + .5 * (row - 2 * floor(row * .5))); let k = lot3(u32(i32(row) + 90), u32(i32(floor(u.x)) + 900), 3u); let T = normalize(vec3f(-N.y, N.x, 1e-5)); s.albedo = select(vec3f(.21, .066, .040), vec3f(.060, .060, .064), r > .62) * (.75 + .5 * mix(.5, k, f)) * mix(1, .45 + .55 * smoothstep(.0, .16, fract(u.y)), f) * (.85 + .3 * n.x); s.normal = normalize(N + T * (cos(w * 6.2832) * .30 * f)); s.rough = .66; if (F.snow > 0) { s.albedo = mix(s.albedo, SNOW, F.snow * smoothstep(.2, .5, n.y + .35)); } }
  else if (i.kind == 4u || i.kind == 5u) { s.albedo = sheet * .55; s.rough = .4; let l = select(.05, .62, i.kind == 4u) * F.finish.y; s.emit = sheet * l + sheet * sheet * (l * .8); }
  else if (i.kind == 6u) { let c = NEONS[(i.id >> 13u) % 6u]; let t = lum(sheet); let bad = lot3(lot, 3u, 9u) < .12 && fract(F.time * 1.7 + f32(lot) * .13) < .12 && fract(F.time * 11) < .5; s.albedo = vec3f(.03) + t * .3; s.emit = (mix(c, vec3f(1), smoothstep(.6, 1.0, t) * .35) * (t * t * 2.1) + c * .035) * F.finish.y * select(1.0, .12, bad); }
  else if (i.kind == 8u) { let bars = max(stroke(fract(i.uv.x / 1.1) * 1.1 - .55, .03, px.x), stroke(fract(i.uv.y / .8) * .8 - .4, .03, px.y)); let k = town_reflect(i.rel + V.cam, reflect(normalize(i.rel), N), 9); let lit = step(.45, lot3(lot, u32(i.uv.x / 4), 8u)); s.albedo = vec3f(.05); s.emit = mix(k * .10 + vec3f(.75, .90, 1) * (.11 * lit * F.finish.y), vec3f(0), bars); }
  else { s.albedo = house_color(7u, r) * .9; }
  s.albedo *= mix(1, .72, sat(F.wet) * .8); return town_out(town_lit(s, i.rel, h, i.pix.xy, vec3f(0)));
}
/** Mirror and cube: no rooms, only what tells the houses from each other and shines at night. */
@fragment fn face_far(i: FaceIn) -> @location(0) vec4f {
  let N = normalize(i.n); let id = i.id & 0x1fffu; let sheet = textureSampleBias(townSheet, linearClamp, i.uv, 1).rgb; let A = townHouses[id * 2u]; let C = townHouses[id * 2u + 1u]; let style = u32(A.x); let lot = u32(A.w); var c = house_color(style, lot3(lot, 5u, 1u)); var emit = vec3f(0); let h = max(i.uv.y, 0);
  if (i.kind == 0u) { let W = f32((i.id >> 13u) & 127u) * .05; let shop = ((i.id >> 21u) & 1u) == 1u; let blank = ((i.id >> 22u) & 1u) == 1u; let below = i.uv.y < C.x; let story = select(1 + floor((i.uv.y - C.x) / A.z), 0.0, below); let y = select(i.uv.y - C.x - (story - 1) * A.z, i.uv.y, below); let x = (fract(i.uv.x) - .5) * W; var w = window_of(style, W, select(A.z, C.x, below)); if (below && shop) { w = vec4f(W * .5 - .1, .4, C.x - 1.3, 0); } let on = f32(!blank && story < A.y && abs(x) < w.x && y > w.y && y < w.z); let side = (i.id >> 23u) & 3u; let r = lot3(lot, u32(i32(floor(i.uv.x)) + 8) * 4u + side, u32(max(story, 0))); let show = below && shop; let lit = select(step(r, select(.44, .60, style == 2u || style == 3u) * mix(.55, 1, F.finish.y)) * .085 * F.finish.y, .17 * mix(.55, 1, F.finish.y), show); c = mix(c, vec3f(.03, .035, .04), on); emit = select(room_light(fract(r * 7.7)), vec3f(1, .84, .62), show) * (lit * on); }
  else if (i.kind == 1u) { c = vec3f(.07); } else if (i.kind == 2u) { c = vec3f(.12, .06, .045); } else if (i.kind == 4u || i.kind == 5u) { c = sheet * .5; emit = sheet * (select(.05, .85, i.kind == 4u) * F.finish.y); } else if (i.kind == 6u) { let t = lum(sheet); c = vec3f(.03); emit = NEONS[(i.id >> 13u) % 6u] * ((t * t * 2.1 + .035) * F.finish.y); }
  if (F.snow > 0 && N.z > .3) { c = mix(c, SNOW, F.snow * .9); } return town_out(town_plain(c, N, i.rel, h) + emit);
}

// ---------------------------------------------------------------- small parts: one box, drawn very often
struct BoxIn { @builtin(position) pix: vec4f, @location(0) rel: vec3f, @location(1) n: vec3f, @location(2) q: vec3f, @location(3) @interpolate(flat) color: vec4f, @location(4) @interpolate(flat) size: vec3f, @location(5) @interpolate(flat) stuff: vec2u, @location(6) height: f32, @location(7) @interpolate(flat) cover: f32 }
@vertex fn box_vs(@builtin(vertex_index) v: u32, @location(0) at: vec3f, @location(1) size: vec4f, @location(2) yaw: f32, @location(3) color: vec4f, @location(4) extra: u32) -> BoxIn {
  let face = v / 6u; let c = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1))[v % 6u]; var p: vec3f; var n: vec3f;       // right-handed: along, away from the right side, up
  switch (face) { case 0u: { p = vec3f(1, c.x, c.y); n = vec3f(1, 0, 0); } case 1u: { p = vec3f(-1, -c.x, c.y); n = vec3f(-1, 0, 0); } case 2u: { p = vec3f(-c.x, 1, c.y); n = vec3f(0, 1, 0); } case 3u: { p = vec3f(c.x, -1, c.y); n = vec3f(0, -1, 0); } case 4u: { p = vec3f(c.x, c.y, 1); n = vec3f(0, 0, 1); } default: { p = vec3f(-c.x, c.y, -1); n = vec3f(0, 0, -1); } }
  // wires, bars and aerials never get thinner than a pixel: they are drawn wider and cover only a part of it
  var wide = size.y; var tall = size.z; var o: BoxIn; o.cover = 1; if (V.kind < 3) { let least = max(dot(V.forward, at - V.cam), V.near) * V.tanX * V.size.z; if (wide < least) { o.cover = wide / least; wide = least; } if (tall < 2 * least) { o.cover *= tall / (2 * least); tall = 2 * least; } }
  let T = vec3f(cos(yaw), sin(yaw), 0); let L = vec3f(-T.y, T.x, 0); let h = (p.z * .5 + .5) * tall + size.w * p.y * size.y; let w = at + T * (p.x * size.x) + L * (p.y * wide) + vec3f(0, 0, h); o.rel = w - V.cam; if (V.kind == 1) { let below = dot(V.mirrorClip.xyz, w) + V.mirrorClip.w; if (below < 0) { o.rel -= V.mirrorClip.xyz * below; } }
  if (abs(n.z) > .5) { n = normalize(vec3f(0, -size.w * n.z, n.z)); } o.n = T * n.x + L * n.y + vec3f(0, 0, n.z); o.pix = V.viewProj * vec4f(o.rel, 1); o.q = vec3f(p.x * size.x, p.y * size.y, (p.z * .5 + .5) * size.z); o.color = vec4f(srgb_to_linear(color.rgb), 0); o.stuff = vec2u(u32(round(color.a * 255)) >> 4u, extra); o.size = size.xyz; o.height = max(w.z - 3, 0); return o;
}
fn box_surface(i: BoxIn, px: f32) -> Surface {
  var s = surface_default(); let N = normalize(i.n); s.geo = N; s.normal = N; s.albedo = i.color.rgb; let k = i.stuff.x; s.rough = .7;
  if (k == 1u) { s.rough = .42; s.metal = .25; } else if (k == 2u) { s.albedo *= .25; s.rough = .1; s.coat = 1; s.coatNormal = N; } else if (k == 3u) { let l = select(F.finish.y, select(.25, 1.0, fract(F.time * .55 + i.color.g) < .5), i.stuff.y == 2u); s.emit = i.color.rgb * (select(1.5, .24, i.stuff.y == 4u) * l); }
  else if (k == 4u) { let w = stroke(fract(i.q.x / .5) * .5 - .25, .125, px); s.albedo = mix(s.albedo, vec3f(.60, .57, .50), w); s.rough = .9; s.trans = .15; } else if (k == 6u) { s.emit = s.albedo * (1.9 * F.finish.y); } else if (k == 7u && i.stuff.y == 3u) { let v = abs(N.z) < .5; let c = vec2f(select(i.q.y, i.q.x, abs(i.q.y) > i.size.y - .01), i.q.z) / vec2f(.9, .42); let row = floor(c.y); let x = c.x + .5 * (row - 2 * floor(row * .5)); let e = min(min(fract(x), 1 - fract(x)) * .9, min(fract(c.y), 1 - fract(c.y)) * .42); if (v) { s.albedo *= mix(.88, (.5 + .5 * smoothstep(.004, .02, e)) * (.86 + .28 * lot3(u32(i32(row) + 40), u32(i32(floor(x)) + 400), 4u)), 1 - smoothstep(.03, .12, px)); } } else if (k == 8u) { s.rough = .9; s.trans = .25; s.albedo *= .7 + .6 * lot3(u32(i32(i.q.x * 22) + 200), u32(i32(i.q.z * 22) + 200), 2u); }
  if (F.snow > 0 && N.z > .5 && k != 3u && k != 6u) { s.albedo = mix(s.albedo, SNOW, F.snow * .95); s.rough = .85; s.coat = 0; } s.albedo *= mix(1, .75, sat(F.wet) * .8 * f32(k != 3u)); return s;
}
/** Noise that is spread evenly in every 3 x 3 pixels, another one in every picture. */
fn props_dither(pix: vec2f) -> f32 { return fract(52.9829189 * fract(dot(floor(pix) + 5.588238 * f32(F.frame & 63u), vec2f(.06711056, .00583715)))); }
/** Rails of bars and pickets: is there a gap? Far away as many pixels as it needs. */
fn box_gap(i: BoxIn, px: f32) -> bool {
  if (i.cover < .98) { return i.cover < props_dither(i.pix.xy); } if (i.stuff.y != 1u || i.size.y > .1) { return false; } let step_ = select(.115, .13, i.stuff.x == 5u); let w = select(.010, .046, i.stuff.x == 5u); let edge = i.q.z < .05 || i.q.z > i.size.z - .05; if (edge && i.stuff.x != 5u) { return false; } let x = fract(i.q.x / step_) * step_ - step_ * .5; let c = mix(stroke(x, w, px), 2 * w / step_, smoothstep(.04, .11, px)); return c < props_dither(i.pix.xy);
}
@fragment fn box_fs(i: BoxIn) -> @location(0) vec4f { let px = max(length(vec2f(dpdx(i.q.x), dpdy(i.q.x))), length(vec2f(dpdx(i.q.z), dpdy(i.q.z)))) + 1e-4; if (box_gap(i, px)) { discard; } let s = box_surface(i, px); var m = vec3f(0); if (s.coat > 0) { m = town_reflect(i.rel + V.cam, reflect(normalize(i.rel), s.normal), i.height); } return town_out(town_lit(s, i.rel, i.height, i.pix.xy, m)); }
/** What is thinner than a pixel is drawn one pixel wide: lights then burn as much weaker, other things are left out. No dice as above, the mirror has no memory that would calm them. */
@fragment fn box_far(i: BoxIn) -> @location(0) vec4f { let s = box_surface(i, .2); if (i.cover < .5 && i.stuff.x != 3u && i.stuff.x != 6u) { discard; } return town_out(town_plain(s.albedo, s.normal, i.rel, i.height) + s.emit * i.cover); }
