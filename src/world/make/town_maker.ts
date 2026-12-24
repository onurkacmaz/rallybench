/** Everything of the city that is built and does not move: ground, houses, walls along the water, and all the small parts that are boxes (balconies, cornices, awnings, chimneys, rails). Out of the plan of the town (town.ts); no WebGPU in here.
 *
 *  Big faces are a mesh: 28 bytes per vertex, sorted by squares of 128 m. Small parts are one box that is drawn a hundred thousand times: 32 bytes each, sorted by squares of 64 m. Windows, doors and bricks are not in here at all, the shader draws them on the faces (town_house.wgsl). */
import { rect } from './signs.ts';
import type { TownTrack } from '../town.ts';

export interface Tile { /** middle and radius of a ball around it */ x: number; y: number; z: number; r: number; first: number; count: number }
export interface Mesh { vb: Uint8Array; ib: Uint32Array; tiles: Tile[] }
export interface Boxes { data: Uint8Array; count: number; tiles: Tile[] }
export const VERTEX = 28, BOX = 32, BIG = 128, SMALL = 64;
/** What a face is made of: nrm.w * 127 in the shader. */
export const FACE = { wall: 0, flat: 1, tiles: 2, trim: 3, lit: 4, painted: 5, neon: 6, glass: 8 } as const;
/** … and a box. */
export const STUFF = { plain: 0, metal: 1, glass: 2, light: 3, cloth: 4, wood: 5, neon: 6, stone: 7, plant: 8 } as const;
/** Kinds of ground in the vertices: street, crossing, top of a block, face of the kerb, hills around the town. */
export const LAY = { street: 0, crossing: 1, block: 2, kerb: 3, hill: 4 } as const;

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
/** Same lots every time: numbers 0 … 1 out of whole numbers. */
export const lot = (a: number, b = 0, c = 0) => { let h = Math.imul(a + 1, 0x9E3779B1) ^ Math.imul(b + 7, 0x85EBCA6B) ^ Math.imul(c + 13, 0xC2B2AE35); h = Math.imul(h ^ (h >>> 15), 0x2C1B3C6D); h = Math.imul(h ^ (h >>> 12), 0x297A2D39); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };

/** Vertices and triangles that are handed out sorted by squares. */
class Builder {
  private f = new Float32Array(1 << 18); private i = new Int8Array(this.f.buffer); private u = new Uint32Array(this.f.buffer); n = 0; private tri: number[] = []; private at: number[] = [];
  private size: number;
  constructor(size: number) { this.size = size; }
  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, kind: number, a: number, b: number, id: number): number {
    if ((this.n + 1) * 7 > this.f.length) { const g = new Float32Array(this.f.length * 2); g.set(this.f); this.f = g; this.i = new Int8Array(g.buffer); this.u = new Uint32Array(g.buffer); } const o = this.n * 7, q = o * 4 + 12; this.f[o] = x; this.f[o + 1] = y; this.f[o + 2] = z; this.i[q] = nx * 127; this.i[q + 1] = ny * 127; this.i[q + 2] = nz * 127; this.i[q + 3] = kind; this.f[o + 4] = a; this.f[o + 5] = b; this.u[o + 6] = id; return this.n++;
  }
  /** cx, cy = the square to which it belongs */
  triangle(a: number, b: number, c: number, cx: number, cy: number) { this.tri.push(a, b, c); this.at.push(Math.floor(cx / this.size) + 64 + (Math.floor(cy / this.size) + 64) * 128); }
  quad(a: number, b: number, c: number, d: number, cx: number, cy: number) { this.triangle(a, b, c, cx, cy); this.triangle(a, c, d, cx, cy); }
  done(): Mesh {
    const T = this.at.length, order = new Uint32Array(T), first = new Map<number, number>(); for (const k of this.at) first.set(k, (first.get(k) ?? 0) + 1); let s = 0; const keys = [...first.keys()].sort((a, b) => a - b), start = new Map<number, number>(); for (const k of keys) { start.set(k, s); s += first.get(k)!; } const next = new Map(start); for (let t = 0; t < T; t++) { const k = this.at[t], p = next.get(k)!; order[p] = t; next.set(k, p + 1); }
    const ib = new Uint32Array(T * 3); for (let p = 0; p < T; p++) { const t = order[p] * 3; ib[p * 3] = this.tri[t]; ib[p * 3 + 1] = this.tri[t + 1]; ib[p * 3 + 2] = this.tri[t + 2]; } const f = this.f;
    const tiles = keys.map(k => { const a = start.get(k)! * 3, n = first.get(k)! * 3; let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9; for (let q = a; q < a + n; q++) { const o = ib[q] * 7; x0 = Math.min(x0, f[o]); x1 = Math.max(x1, f[o]); y0 = Math.min(y0, f[o + 1]); y1 = Math.max(y1, f[o + 1]); z0 = Math.min(z0, f[o + 2]); z1 = Math.max(z1, f[o + 2]); } return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2, r: Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2, first: a, count: n }; });
    return { vb: new Uint8Array(f.buffer.slice(0, this.n * VERTEX)), ib, tiles };
  }
}

/** half numbers for the sizes of the boxes */
const h16 = (() => { const f = new Float32Array(1), u = new Uint32Array(f.buffer); return (v: number) => { f[0] = v; const x = u[0], s = (x >>> 16) & 0x8000, e = ((x >>> 23) & 255) - 112, m = x & 0x7fffff; return e <= 0 ? s : e >= 31 ? s | 0x7bff : s | (e << 10) | (m >>> 13); }; })();

/** All boxes of the town. */
export class Crate {
  private f = new Float32Array(1 << 17); private h = new Uint16Array(this.f.buffer); private b = new Uint8Array(this.f.buffer); private u = new Uint32Array(this.f.buffer); n = 0; private at: number[] = [];
  /** Middle of its floor, direction of its length (unit vector tx, ty; its depth looks to the right of that), half length, half depth, height, colour (sRGB 0 … 255), material. slope = by how much it sinks per metre of depth (awnings, roofs) */
  box(x: number, y: number, z: number, tx: number, ty: number, hl: number, hd: number, height: number, color: readonly number[], stuff = 0, slope = 0, extra = 0) {
    if ((this.n + 1) * 8 > this.f.length) { const g = new Float32Array(this.f.length * 2); g.set(this.f); this.f = g; this.h = new Uint16Array(g.buffer); this.b = new Uint8Array(g.buffer); this.u = new Uint32Array(g.buffer); }
    const o = this.n++ * 8; this.f[o] = x; this.f[o + 1] = y; this.f[o + 2] = z; const q = o * 2 + 6; this.h[q] = h16(hl); this.h[q + 1] = h16(hd); this.h[q + 2] = h16(height); this.h[q + 3] = h16(slope); const w = Math.atan2(ty, tx); this.f[o + 5] = w; const c = o * 4 + 24; this.b[c] = color[0]; this.b[c + 1] = color[1]; this.b[c + 2] = color[2]; this.b[c + 3] = stuff * 16 + 8; this.u[o + 7] = extra >>> 0; this.at.push(Math.floor(x / SMALL) + 64 + (Math.floor(y / SMALL) + 64) * 128);
  }
  done(): Boxes {
    const n = this.n, order = Array.from({ length: n }, (_, i) => i).sort((a, b) => this.at[a] - this.at[b]), out = new Uint8Array(n * BOX), tiles: Tile[] = []; for (let i = 0; i < n; i++) out.set(this.b.subarray(order[i] * BOX, order[i] * BOX + BOX), i * BOX);
    for (let i = 0; i < n;) { let e = i, x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9; const k = this.at[order[i]]; while (e < n && this.at[order[e]] === k) { const o = order[e] * 8; x0 = Math.min(x0, this.f[o]); x1 = Math.max(x1, this.f[o]); y0 = Math.min(y0, this.f[o + 1]); y1 = Math.max(y1, this.f[o + 1]); z0 = Math.min(z0, this.f[o + 2]); z1 = Math.max(z1, this.f[o + 2]); e++; } tiles.push({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2, r: Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + 9, first: i, count: e - i }); i = e; }
    return { data: out, count: n, tiles };
  }
}

// ---------------------------------------------------------------- ground
/** Streets, crossings, pavements, kerbs, the hills around the town. */
export function groundOf(T: TownTrack): Mesh {
  const B = new Builder(BIG), a = T.data, W = T.town.widths, n = { x: 0, y: 0, z: 1 }, up = (x: number, y: number) => { const e = 1.5, nx = (T.land_(x - e, y) - T.land_(x + e, y)) / (2 * e), ny = (T.land_(x, y - e) - T.land_(x, y + e)) / (2 * e), l = 1 / Math.sqrt(nx * nx + ny * ny + 1); n.x = nx * l; n.y = ny * l; n.z = l; }, put = (x: number, y: number, rise: number, kind: number, u: number, v: number, id: number) => { up(x, y); return B.vertex(x, y, T.land_(x, y) + rise, n.x, n.y, n.z, kind, u, v, id); }, rise = T.town.kerb.rise;
  // ---- streets as strips from one crossing to the next
  for (let e = 0; e < a.street.length / 5; e++) {
    const p0 = a.road_first[e], m = a.road_first[e + 1] - p0 - 1, len = a.cut[e * 3 + 2], t0 = a.cut[e * 3] - .15, t1 = len - a.cut[e * 3 + 1] + .15, w = W[a.street[e * 5]], ds = [-w - .06, -w * .5, 0, w * .5, w + .06], rows = Math.max(1, Math.ceil((t1 - t0) / 4)); let last: number[] = [];
    for (let r = 0; r <= rows; r++) {
      const t = t0 + (t1 - t0) * r / rows, f = clamp(t / len * m, 0, m - 1e-6), i = Math.floor(f), u = f - i, o = (p0 + i) * 2, x = a.road[o] + (a.road[o + 2] - a.road[o]) * u, y = a.road[o + 1] + (a.road[o + 3] - a.road[o + 1]) * u, i0 = Math.max(0, Math.round(f) - 1), i1 = Math.min(m, Math.round(f) + 1), hx = a.road[(p0 + i1) * 2] - a.road[(p0 + i0) * 2], hy = a.road[(p0 + i1) * 2 + 1] - a.road[(p0 + i0) * 2 + 1], l = Math.hypot(hx, hy), rx = hy / l, ry = -hx / l;
      const now = ds.map(d => put(x + rx * d, y + ry * d, 0, LAY.street, d, t, e)); if (last.length) for (let k = 0; k < 4; k++) B.quad(last[k], last[k + 1], now[k + 1], now[k], x, y); last = now;
    }
  }
  // ---- crossings and the tops of the blocks: triangles of the plan
  let first = 0; const blocks = a.block.length, turn = new Float32Array(blocks * 2); for (let b = 0; b < blocks; b++) { let best = 0; for (let k = a.border_first[b]; k + 1 < a.border_first[b + 1]; k++) { const x = a.border[k * 2 + 2] - a.border[k * 2], y = a.border[k * 2 + 3] - a.border[k * 2 + 1], l = Math.hypot(x, y); if (l > best * 1.02) { best = l; turn[b * 2] = x / l; turn[b * 2 + 1] = y / l; } } }
  const own = new Int32Array(a.ground.length / 2).fill(-1); let block = 0;
  for (let g = 0; g < a.ground_kind.length; g++) {
    const kind = a.ground_kind[g], isBlock = kind !== 0, b = isBlock ? block++ : -1, tx = isBlock ? turn[b * 2] : 1, ty = isBlock ? turn[b * 2 + 1] : 0;
    for (let k = first; k < a.ground_first[g + 1]; k++) { const q = [0, 1, 2].map(j => { const i = a.ground_ib[k * 3 + j]; if (own[i] < 0) { const x = a.ground[i * 2], y = a.ground[i * 2 + 1]; own[i] = put(x, y, isBlock ? rise : 0, isBlock ? LAY.block : LAY.crossing, x * tx + y * ty, -x * ty + y * tx, kind); } return own[i]; }), i = a.ground_ib[k * 3]; B.triangle(q[0], q[1], q[2], a.ground[i * 2], a.ground[i * 2 + 1]); } first = a.ground_first[g + 1];
  }
  // ---- kerbs: the outline of every block, from below the street to its top
  for (let b = 0; b < blocks; b++) { const f = a.border_first[b], m = a.border_first[b + 1] - f; let s = 0; for (let k = 0; k < m; k++) { const i = (f + k) * 2, j = (f + (k + 1) % m) * 2, x0 = a.border[i], y0 = a.border[i + 1], x1 = a.border[j], y1 = a.border[j + 1], l = Math.hypot(x1 - x0, y1 - y0); if (l < .01) continue; const nx = (y1 - y0) / l, ny = -(x1 - x0) / l, out = T.kerb((x0 + x1) / 2 + nx * .5, (y0 + y1) / 2 + ny * .5) < 0 ? 1 : -1, z0 = T.land_(x0, y0), z1 = T.land_(x1, y1), v = [[x0, y0, z0 - .06, s], [x1, y1, z1 - .06, s + l], [x1, y1, z1 + rise, s + l], [x0, y0, z0 + rise, s]].map(p => B.vertex(p[0], p[1], p[2], nx * out, ny * out, 0, LAY.kerb, p[3], p[2] - (p === undefined ? 0 : T.land_(p[0], p[1])), a.block[b])); if (out > 0) B.quad(v[0], v[1], v[2], v[3], x0, y0); else B.quad(v[1], v[0], v[3], v[2], x0, y0); s += l; } }
  // ---- hills behind the last houses on three sides; the fourth is the sea
  { const G = T.town.kerb, x0 = G.x0 + 6, y0 = G.y0 + 90, x1 = G.x0 + G.w - 8, y1 = G.y0 + G.h - 8, line: number[][] = []; const add = (ax: number, ay: number, bx: number, by: number) => { const m = Math.ceil(Math.hypot(bx - ax, by - ay) / 60); for (let i = 0; i < m; i++) line.push([ax + (bx - ax) * i / m, ay + (by - ay) * i / m]); }; add(x0 - 500, y0 - 260, x0, y0 + 120); add(x0, y0 + 120, x0, y1); add(x0, y1, x1, y1); add(x1, y1, x1, y0 + 120); add(x1, y0 + 120, x1 + 500, y0 - 260); line.push([x1 + 500, y0 - 260]);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, far = [-36, 0, 40, 110, 210, 340, 520, 760, 1080, 1500]; let last: number[] = []; line.forEach((p, i) => { const q = line[Math.min(i + 1, line.length - 1)], o = line[Math.max(i - 1, 0)], tx = q[0] - o[0], ty = q[1] - o[1], l = Math.hypot(tx, ty) || 1; let nx = -ty / l, ny = tx / l; if (nx * (p[0] - cx) + ny * (p[1] - cy) < 0) { nx = -nx; ny = -ny; } const base = Math.max(1, T.land_(clamp(p[0], x0 + 40, x1 - 40), clamp(p[1], y0 + 60, y1 - 40)));
      const now = far.map((d, k) => { const x = p[0] + nx * d + (lot(i, k) - .5) * d * .12, y = p[1] + ny * d + (lot(i, k, 5) - .5) * d * .12, rise_ = d <= 0 ? 0 : 118 * (1 - Math.exp(-d / 560)) * (.55 + .45 * Math.sin(x / 310 + Math.sin(y / 420) * 2) * Math.cos(y / 380)) + 10 * (lot(i, k, 9) - .5) * Math.min(1, d / 200), z = base - (d < 0 ? .5 : .05) + rise_; return [x, y, z]; }), v = now.map((c, k) => { const e = now[Math.min(k + 1, now.length - 1)], g = now[Math.max(k - 1, 0)], s = (e[2] - g[2]) / Math.max(1, Math.hypot(e[0] - g[0], e[1] - g[1])), m = 1 / Math.sqrt(1 + s * s); return B.vertex(c[0], c[1], c[2], -nx * s * m, -ny * s * m, m, LAY.hill, c[0], c[1], 0); });
      if (last.length) for (let k = 0; k + 1 < v.length; k++) { const s = nx * (p[1] - o[1]) - ny * (p[0] - o[0]) > 0; if (s) B.quad(last[k], v[k], v[k + 1], last[k + 1], p[0], p[1]); else B.quad(last[k], last[k + 1], v[k + 1], v[k], p[0], p[1]); } last = v; }); }
  return B.done();
}

// ---------------------------------------------------------------- houses
/** sRGB colours of walls and trims for the boxes; the shader has the same palettes for the faces (house_color in town_house.wgsl). */
const TRIM: Record<number, number[]> = { 0: [206, 196, 180], 1: [214, 206, 192], 2: [70, 78, 86], 3: [150, 150, 146], 4: [232, 226, 212], 5: [236, 234, 228], 6: [120, 126, 130], 7: [158, 128, 106] };
const NEON = [[255, 60, 90], [60, 190, 255], [255, 190, 60], [90, 255, 150], [220, 90, 255], [255, 120, 40]], CLOTH = [[166, 40, 38], [28, 74, 110], [38, 96, 66], [196, 142, 44], [92, 44, 88], [44, 48, 54]];
export interface Glow { x: number; y: number; r: number; /** light on the ground below it, linear */ color: number[] }
export interface Built { mesh: Mesh; boxes: Boxes; /** per house: style, floors, height of a floor, lot number; height of the ground floor, quarter, street kind, height of the wall */ houses: Float32Array; /** shop windows and signs that light the pavement */ glows: Glow[] }

export function housesOf(T: TownTrack): Built {
  const B = new Builder(BIG), C = new Crate(), a = T.data, H = a.house, N = a.house_n, count = H.length / 8, out = new Float32Array(count * 8), glows: Glow[] = []; let shopNo = 0;
  for (let i = 0; i < count; i++) {
    const p = H.subarray(i * 8, i * 8 + 8), [style, floors, fh10, roof, seed, street, shops, kind, quarter] = N.subarray(i * 9, i * 9 + 9), fh = fh10 / 10, base = T.land_((p[0] + p[2]) / 2, (p[1] + p[3]) / 2) + T.town.kerb.rise, ground = shops ? Math.max(fh, 4.3) : style === 0 || style === 1 ? fh + .5 : fh, top = ground + (floors - 1) * fh + (roof === 0 || roof === 3 ? .55 : 0), L = (k: number, s = 0) => lot(seed + i * 31, k, s), trim = TRIM[style]; out.set([style, floors, fh, seed, ground, quarter, kind, top], i * 8); const cx = (p[0] + p[2] + p[4] + p[6]) / 4, cy = (p[1] + p[3] + p[5] + p[7]) / 4;
    for (let k = 0; k < 4; k++) {
      const x0 = p[k * 2], y0 = p[k * 2 + 1], e = (k + 1) % 4, x1 = p[e * 2], y1 = p[e * 2 + 1], len = Math.hypot(x1 - x0, y1 - y0); if (len < .3) continue; const tx = (x1 - x0) / len, ty = (y1 - y0) / len, nx = ty, ny = -tx, on = (street >> k) & 1, shop = (shops >> k) & 1, blank = !on && k !== 2 ? 1 : 0, bay = [2.9, 2.7, 3.2, 3.4, 2.7, 2.4, 6, 4.2][style], bays = Math.max(1, Math.round((len - .4) / bay)), bw = len / bays, id = i | (Math.min(127, Math.round(bw * 20)) << 13) | (on << 20) | (shop << 21) | (blank << 22) | (k << 23);
      const q = (x: number, y: number, z: number, u: number) => B.vertex(x, y, base + z, nx, ny, 0, FACE.wall, u, z, id >>> 0); B.quad(q(x0, y0, -1.8, 0), q(x1, y1, -1.8, bays), q(x1, y1, top, bays), q(x0, y0, top, 0), cx, cy);
      if (roof === 1 && (k === 1 || k === 3)) { const rh = Math.min(len * .42, 5.2); B.triangle(q(x0, y0, top, 0), q(x1, y1, top, bays), q((x0 + x1) / 2, (y0 + y1) / 2, top + rh, bays / 2), cx, cy); }
      if (!on) continue; const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, wall = (s: number, d: number) => [x0 + tx * s + nx * d, y0 + ty * s + ny * d];
      // cornice under the roof, a band above the ground floor, a pipe for the rain
      if (style !== 2 && style !== 6 && roof !== 3) { C.box(mx + nx * .10, my + ny * .10, base + top - (roof === 1 ? .28 : .42), tx, ty, len / 2 + .14, .2, roof === 1 ? .28 : .42, trim, STUFF.stone); if (style <= 1) C.box(mx + nx * .05, my + ny * .05, base + top - .78, tx, ty, len / 2 + .04, .09, .18, trim, STUFF.stone); }
      if ((shop || style <= 1) && floors > 1 && style !== 2) C.box(mx + nx * .04, my + ny * .04, base + ground - .16, tx, ty, len / 2 + .03, .09, .2, trim, STUFF.stone);
      if (style !== 2 && style !== 6) { const w = wall(len - .16, .07); C.box(w[0], w[1], base, tx, ty, .055, .055, top - .3, [96, 100, 102], STUFF.metal); }
      // ---- shops: signs over the windows, awnings, a sign that sticks out, light on the pavement
      if (shop) {
        const parts = len > 15 ? 2 : 1; for (let s = 0; s < parts; s++) {
          const w = Math.min(len / parts - .9, 6.6), mid = len * (s + .5) / parts, c = wall(mid, .13), h = w / 8, z = ground - .32 - h, name = (seed * 7 + k * 13 + s * 29 + shopNo++) % 48, R = rect('shop', name), v = (u: number, y: number, r: number, b: number) => B.vertex(c[0] + tx * u, c[1] + ty * u, base + y, nx, ny, 0, L(k, s) < .72 ? FACE.lit : FACE.painted, r, b, i >>> 0); B.quad(v(-w / 2, z, R[0], R[3]), v(w / 2, z, R[2], R[3]), v(w / 2, z + h, R[2], R[1]), v(-w / 2, z + h, R[0], R[1]), cx, cy); C.box(c[0] - nx * .06, c[1] - ny * .06, base + z - .05, tx, ty, w / 2 + .05, .05, h + .1, [38, 40, 44], STUFF.metal);
          if (L(k, s + 3) < .46) { const col = CLOTH[Math.floor(L(k, s + 5) * CLOTH.length)], d = wall(mid, .78); C.box(d[0], d[1], base + z - .42, tx, ty, w / 2 - .1, .68, .05, col, STUFF.cloth, .42); const g = wall(mid, 1.45); C.box(g[0], g[1], base + z - .92, tx, ty, w / 2 - .1, .012, .24, col, STUFF.cloth); }
          if (L(k, s + 9) < .5) { const g = wall(mid + w / 2 - .2, .12), S = rect('symbol', Math.floor(L(k, s + 11) * 14)), z0 = base + ground - .1, W = .9, side = (f: number) => { const v2 = (u: number, y: number, r: number, b: number) => B.vertex(g[0] + nx * (.25 + u) + tx * .05 * f, g[1] + ny * (.25 + u) + ty * .05 * f, z0 + y, tx * f, ty * f, 0, FACE.lit, r, b, i >>> 0); if (f < 0) B.quad(v2(0, 0, S[0], S[3]), v2(W, 0, S[2], S[3]), v2(W, W, S[2], S[1]), v2(0, W, S[0], S[1]), cx, cy); else B.quad(v2(W, 0, S[0], S[3]), v2(0, 0, S[2], S[3]), v2(0, W, S[2], S[1]), v2(W, W, S[0], S[1]), cx, cy); }; side(1); side(-1); C.box(g[0] + nx * .7, g[1] + ny * .7, z0 - .03, nx, ny, .47, .04, .96, [34, 36, 40], STUFF.metal); C.box(g[0] + nx * .12, g[1] + ny * .12, z0 + .44, nx, ny, .16, .02, .04, [34, 36, 40], STUFF.metal); }
          const g = wall(mid, 1.9); glows.push({ x: g[0], y: g[1], r: 7.5, color: [.026, .021, .015] }); const warm = L(k, s + 13); if (warm > .7) glows.push({ x: g[0], y: g[1], r: 6, color: NEON[Math.floor(warm * 97) % 6].map(q => q / 255 * .012) });
        } // lanterns beside the doors
        for (const s of [.5, len - .5]) { const g = wall(s, .16); C.box(g[0], g[1], base + 2.55, tx, ty, .07, .07, .28, [255, 214, 150], STUFF.light); C.box(g[0], g[1], base + 2.83, tx, ty, .10, .10, .05, [40, 40, 42], STUFF.metal); }
      }
      // ---- tall letters at the side of the bigger houses of the centre, light along the cornice
      if (quarter === 0 && k === 0 && floors >= 5 && L(20) < .30) { const R = rect('tall', Math.floor(L(21) * 16)), h = 6.4, W = 1.6, z = base + ground + 1.2, g = wall(len * (L(22) < .5 ? .12 : .88), .2); for (const f of [1, -1]) { const v = (u: number, y: number, r: number, b: number) => B.vertex(g[0] + nx * (.15 + u) + tx * .11 * f, g[1] + ny * (.15 + u) + ty * .11 * f, z + y, tx * f, ty * f, 0, FACE.neon, r, b, (i | (Math.floor(L(23) * 6) << 13)) >>> 0); if (f < 0) B.quad(v(0, 0, R[0], R[3]), v(W, 0, R[2], R[3]), v(W, h, R[2], R[1]), v(0, h, R[0], R[1]), cx, cy); else B.quad(v(W, 0, R[0], R[3]), v(0, 0, R[2], R[3]), v(0, h, R[2], R[1]), v(W, h, R[0], R[1]), cx, cy); } C.box(g[0] + nx * .95, g[1] + ny * .95, z - .06, nx, ny, .82, .1, h + .12, [26, 28, 34], STUFF.metal); glows.push({ x: g[0] + nx * 2, y: g[1] + ny * 2, r: 11, color: NEON[Math.floor(L(23) * 6)].map(q => q / 255 * .02) }); }
      if (quarter === 0 && L(24, k) < .16 && style !== 5) C.box(mx + nx * .24, my + ny * .24, base + top - .12, tx, ty, len / 2, .035, .06, NEON[Math.floor(L(25) * 6)], STUFF.neon);
      // ---- balconies above each other, flower boxes in the old town
      if ((quarter === 1 || (quarter === 0 && L(30) < .3)) && style !== 2 && floors > 2 && L(31, k) < .72) { const every = 2 + Math.floor(L(32, k) * 2), glass = L(33) < .4; for (let b = Math.floor(L(34, k) * every); b < bays; b += every) for (let f = shop ? 1 : L(35) < .5 ? 0 : 1; f < floors - 1; f++) { const s = (b + .5) * bw, g = wall(s, .55), z = base + ground + f * fh - .06, w = Math.min(bw * .46, 1.6), r = wall(s, 1.06); C.box(g[0], g[1], z, tx, ty, w, .55, .13, [168, 166, 160], STUFF.stone); C.box(r[0], r[1], z + .13, tx, ty, w, .02, .92, glass ? [120, 150, 156] : [52, 54, 58], glass ? STUFF.glass : STUFF.metal, 0, glass ? 0 : 1); for (const o of [-1, 1]) { const q2 = wall(s + o * w, .55); C.box(q2[0], q2[1], z + .13, nx, ny, .5, .02, .92, glass ? [120, 150, 156] : [52, 54, 58], glass ? STUFF.glass : STUFF.metal, 0, glass ? 0 : 1); } if (L(b, f) < .3) { const t = wall(s + (L(b, f + 9) - .5) * w, 1.12); C.box(t[0], t[1], z + .62, tx, ty, .34, .1, .2, [58, 96, 48], STUFF.plant); } } }
      if (quarter === 2 && L(40, k) < .55) for (let b = 0; b < bays; b++) for (let f = 0; f < floors - 1; f++) if (L(b + 50, f * 4 + k) < .5) { const g = wall((b + .5) * bw, .16), z = base + ground + f * fh + .62; C.box(g[0], g[1], z, tx, ty, .5, .11, .16, [92, 62, 44], STUFF.wood); C.box(g[0], g[1], z + .14, tx, ty, .48, .12, .17, [[176, 52, 60], [214, 120, 150], [196, 90, 40], [120, 130, 60]][Math.floor(L(b + 60, f) * 4)], STUFF.plant); }
    }
    // ---- roofs
    const X = (k: number) => p[k * 2], Y = (k: number) => p[k * 2 + 1], fx = X(1) - X(0), fy = Y(1) - Y(0), fl = Math.hypot(fx, fy) || 1, tx = fx / fl, ty = fy / fl, depth = Math.hypot(X(2) - X(1), Y(2) - Y(1)), id = i >>> 0;
    if (roof === 0 || roof === 3) {
      const z = base + top - .5; B.quad(...[0, 1, 2, 3].map(k => B.vertex(X(k), Y(k), z, 0, 0, 1, FACE.flat, X(k), Y(k), id)) as [number, number, number, number], cx, cy); const at = (u: number, v: number) => [cx + tx * u * fl - ty * v * depth, cy + ty * u * fl + tx * v * depth];
      if (roof === 3) { C.box(cx, cy, z, tx, ty, fl * .3, depth * .28, 3.6, [88, 92, 98], STUFF.metal); C.box(cx, cy, z + 3.6, tx, ty, .09, .09, 9 + 8 * L(70), [150, 154, 158], STUFF.metal); C.box(cx, cy, z + 12.6 + 8 * L(70), tx, ty, .16, .16, .3, [255, 40, 30], STUFF.light, 0, 2); }
      else { for (let k = 0; k < 1 + Math.floor(L(71) * 3); k++) { const g = at((L(72, k) - .5) * .7, (L(73, k) - .5) * .6); C.box(g[0], g[1], z, tx, ty, .5 + L(74, k), .4 + .5 * L(75, k), .8 + .7 * L(76, k), [136, 140, 142], STUFF.metal); } if (L(77) < .45) { const g = at((L(78) - .5) * .6, .2); C.box(g[0], g[1], z, tx, ty, .025, .025, 3.4, [90, 92, 94], STUFF.metal); C.box(g[0], g[1], z + 2.9, tx, ty, .55, .012, .03, [90, 92, 94], STUFF.metal); C.box(g[0], g[1], z + 3.2, tx, ty, .4, .012, .03, [90, 92, 94], STUFF.metal); }
        // posters on the roofs along the big streets
        if (kind <= 1 && quarter <= 1 && floors <= 8 && fl > 13 && L(80) < .13) { const R = rect('poster', Math.floor(L(81) * 8)), w = 8, h = 4, nx = ty, ny = -tx, g = [(X(0) + X(1)) / 2 - nx * 1.1, (Y(0) + Y(1)) / 2 - ny * 1.1], v = (u: number, y: number, r: number, b: number) => B.vertex(g[0] + tx * u, g[1] + ty * u, z + y, nx, ny, 0, FACE.lit, r, b, id); B.quad(v(-w / 2, 1.5, R[0], R[3]), v(w / 2, 1.5, R[2], R[3]), v(w / 2, 1.5 + h, R[2], R[1]), v(-w / 2, 1.5 + h, R[0], R[1]), cx, cy); C.box(g[0] - nx * .12, g[1] - ny * .12, z + 1.4, tx, ty, w / 2 + .1, .1, h + .2, [48, 50, 54], STUFF.metal); for (const o of [-3, 0, 3]) C.box(g[0] + tx * o - nx * .1, g[1] + ty * o - ny * .1, z, tx, ty, .07, .07, 1.5, [64, 66, 70], STUFF.metal); } }
    } else if (roof === 1) {
      const rh = Math.min(depth * .42, 5.2), o = .34, drop = rh / (depth / 2) * o, nx = ty, ny = -tx, z = base + top, m1 = [(X(1) + X(2)) / 2 + tx * o, (Y(1) + Y(2)) / 2 + ty * o], m0 = [(X(3) + X(0)) / 2 - tx * o, (Y(3) + Y(0)) / 2 - ty * o], s = Math.hypot(rh, depth / 2), nz = depth / 2 / s, nh = rh / s, v = (x: number, y: number, h: number, f: number, u: number, w: number) => B.vertex(x, y, h, nx * nh * f, ny * nh * f, nz, FACE.tiles, u, w, id);
      B.quad(v(X(0) + nx * o - tx * o, Y(0) + ny * o - ty * o, z - drop, 1, 0, 0), v(X(1) + nx * o + tx * o, Y(1) + ny * o + ty * o, z - drop, 1, fl, 0), v(m1[0], m1[1], z + rh, 1, fl, s), v(m0[0], m0[1], z + rh, 1, 0, s), cx, cy); B.quad(v(X(2) - nx * o + tx * o, Y(2) - ny * o + ty * o, z - drop, -1, 0, 0), v(X(3) - nx * o - tx * o, Y(3) - ny * o - ty * o, z - drop, -1, fl, 0), v(m0[0], m0[1], z + rh, -1, fl, s), v(m1[0], m1[1], z + rh, -1, 0, s), cx, cy);
      if (L(90) < .8) { const g = L(91) - .5; C.box(cx + tx * g * fl * .7 + nx * .5, cy + ty * g * fl * .7 + ny * .5, z + rh - 1.3, tx, ty, .42, .32, 2.1, [128, 74, 58], STUFF.stone, 0, 3); C.box(cx + tx * g * fl * .7 + nx * .5, cy + ty * g * fl * .7 + ny * .5, z + rh + .8, tx, ty, .48, .38, .1, [150, 146, 138], STUFF.stone); }
      // windows in the roof
      if (quarter !== 5) for (let k = 0; k < Math.floor(fl / 5); k++) if (L(92, k) < .6) { const u = (k + .5) / Math.floor(fl / 5) - .5, up = .42, g = [cx + tx * u * fl + nx * depth / 2 * (1 - up), cy + ty * u * fl + ny * depth / 2 * (1 - up)], zz = z + rh * up; if (quarter === 2 || quarter === 3) { C.box(g[0], g[1], zz - .5, tx, ty, .66, .75, 1.25, [214, 206, 192], STUFF.wood); C.box(g[0] + nx * .76, g[1] + ny * .76, zz - .2, tx, ty, .46, .02, .8, L(93, k) < .4 ? [255, 206, 140] : [30, 38, 46], L(93, k) < .4 ? STUFF.light : STUFF.glass, 0, 4); C.box(g[0], g[1], zz + .75, tx, ty, .8, .9, .07, [70, 66, 66], STUFF.metal); } else C.box(g[0], g[1], zz - .02, tx, ty, .45, .55, .06, [40, 52, 62], STUFF.glass, rh / (depth / 2)); }
    } else {
      const teeth = Math.max(1, Math.round(fl / 7)), z = base + top; for (let k = 0; k < teeth; k++) { const u0 = k / teeth, u1 = (k + 1) / teeth, q = (u: number, back: number) => { const s = back ? 3 : 0, e = back ? 2 : 1; return [X(s) + (X(e) - X(s)) * u, Y(s) + (Y(e) - Y(s)) * u]; }, a0 = q(u0, 0), a1 = q(u1, 0), b0 = q(u0, 1), b1 = q(u1, 1), h = 2.5, w = fl / teeth, s = Math.hypot(h, w), v = (c: number[], y: number, x: number, xx: number, zz: number, f: number, r: number, b: number) => B.vertex(c[0], c[1], z + y, tx * xx, ty * xx, zz, f, r, b, id);
        B.quad(v(a0, h, 0, h / s, w / s, FACE.flat, a0[0], a0[1]), v(a1, 0, 0, h / s, w / s, FACE.flat, a1[0], a1[1]), v(b1, 0, 0, h / s, w / s, FACE.flat, b1[0], b1[1]), v(b0, h, 0, h / s, w / s, FACE.flat, b0[0], b0[1]), cx, cy); B.quad(v(b0, 0, 0, -1, 0, FACE.glass, 0, 0), v(a0, 0, 0, -1, 0, FACE.glass, depth, 0), v(a0, h, 0, -1, 0, FACE.glass, depth, h), v(b0, h, 0, -1, 0, FACE.glass, 0, h), cx, cy);
        const side = (c0: number[], c1: number[], f: number) => { const vv = (c: number[], y: number, r: number) => B.vertex(c[0], c[1], z + y, ty * f, -tx * f, 0, FACE.trim, r, y, id); if (f > 0) B.triangle(vv(c0, 0, 0), vv(c1, 0, w), vv(c0, h, 0), cx, cy); else B.triangle(vv(c1, 0, w), vv(c0, 0, 0), vv(c0, h, 0), cx, cy); }; side(a0, a1, 1); side(b0, b1, -1); }
    }
  }
  walls(T, C); wires(T, C); return { mesh: B.done(), boxes: C.done(), houses: out, glows };
}

/** The wires of the tram over the avenues: two along the street, one across from lamp to lamp. */
function wires(T: TownTrack, C: Crate) {
  const a = T.data, black = [18, 19, 20]; for (let e = 0; e < a.street.length / 5; e++) {
    if (a.street[e * 5]) continue; const p0 = a.road_first[e], m = a.road_first[e + 1] - p0 - 1, len = a.cut[e * 3 + 2], at = (t: number) => { const f = clamp(t / len * m, 0, m - 1e-6), i = Math.floor(f), u = f - i, o = (p0 + i) * 2, x = a.road[o] + (a.road[o + 2] - a.road[o]) * u, y = a.road[o + 1] + (a.road[o + 3] - a.road[o + 1]) * u, hx = a.road[o + 2] - a.road[o], hy = a.road[o + 3] - a.road[o + 1], l = Math.hypot(hx, hy); return { x, y, tx: hx / l, ty: hy / l, z: T.land_(x, y) }; };
    const n = Math.ceil(len / 9); for (let k = 0; k < n; k++) { const p = at(len * k / n), q = at(len * (k + 1) / n), l = Math.hypot(q.x - p.x, q.y - p.y); if (l < .1) continue; const tx = (q.x - p.x) / l, ty = (q.y - p.y) / l; for (const d of [-2.05, 2.05]) C.box((p.x + q.x) / 2 + ty * d, (p.y + q.y) / 2 - tx * d, (p.z + q.z) / 2 + 5.7, tx, ty, l / 2, .008, .016, black, STUFF.metal); }
    const c0 = a.cut[e * 3], run = len - c0 - a.cut[e * 3 + 1], w = T.town.widths[0] + .6, s = Math.max(1, Math.round(run / 26)); for (let k = 0; k <= s; k++) { const p = at(c0 + run * k / s); C.box(p.x, p.y, p.z + 6.1, p.ty, -p.tx, w, .007, .014, black, STUFF.metal); for (const d of [-2.05, 2.05]) C.box(p.x + p.ty * d, p.y - p.tx * d, p.z + 5.7, p.tx, p.ty, .02, .02, .42, black, STUFF.metal); }
  }
}

/** Rails of the bridges, walls along river and quay, garden fences, the wall around the town. */
function walls(T: TownTrack, C: Crate) {
  const w = T.data.wall, deep = T.town.water - 1.2; for (let i = 0; i < w.length; i += 6) {
    const [x0, y0, x1, y1, h, kind] = w.subarray(i, i + 6), dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy); if (l < .05) continue; const tx = dx / l, ty = dy / l, z0 = T.land_(x0, y0) + .12, z1 = T.land_(x1, y1) + .12, mx = (x0 + x1) / 2, my = (y0 + y1) / 2, z = (z0 + z1) / 2;
    if (kind === 1) { const n = Math.ceil(l / 6); for (let k = 0; k < n; k++) { const a = (k + .5) / n, x = x0 + dx * a, y = y0 + dy * a, zz = T.land_(x, y) + .12; C.box(x, y, zz + h - .08, tx, ty, l / n / 2 + .02, .05, .08, [44, 62, 60], STUFF.metal); C.box(x, y, zz + .12, tx, ty, l / n / 2 + .02, .02, h - .2, [44, 62, 60], STUFF.metal, 0, 1); for (const e of [-.5, 0]) C.box(x + tx * e * l / n, y + ty * e * l / n, zz, tx, ty, .06, .06, h + .06, [44, 62, 60], STUFF.metal); } }
    else if (kind === 2) { C.box(mx, my, deep, tx, ty, l / 2 + .05, .24, z - deep + h - .12, [138, 134, 126], STUFF.stone, 0, 3); C.box(mx, my, z + h - .12, tx, ty, l / 2 + .06, .3, .12, [168, 164, 154], STUFF.stone); }
    else if (kind === 3) { const c = lot(Math.round(x0 / 40), Math.round(y0 / 40)) < .6 ? [226, 224, 216] : [92, 66, 48]; C.box(mx, my, z + .12, tx, ty, l / 2, .02, h - .2, c, STUFF.wood, 0, 1); C.box(x0, y0, z0 - .1, tx, ty, .05, .05, h + .12, c, STUFF.wood); C.box(mx, my, z + h - .28, tx, ty, l / 2, .035, .07, c, STUFF.wood); }
    else if (kind === 4) { C.box(mx, my, deep, tx, ty, l / 2 + .05, .55, z - deep, [126, 124, 118], STUFF.stone, 0, 3); C.box(mx, my, z, tx, ty, l / 2 + .02, .16, h, [150, 146, 136], STUFF.stone); }
    else C.box(mx, my, z - .5, tx, ty, l / 2 + .05, .1, h + .5, [118, 122, 116], STUFF.stone, 0, 3);
  }
}
