/** Makes the picture of a map piece by piece: road, land, plants and things beside the road for one cell of 9.6 m, and squares of the land farther out. Runs in a worker (worker.ts), but needs nothing of the browser.
 *
 *  Everything small is taken from the old road of the place and bent along the new one: the vertices of road.pack, the plants of scatter.pack, posts and fences of props.pack. The heights come from MapTrack, so the picture lies where the wheels are.
 *  The formats are those of the packs (docs/ASSETS.md): the shaders do not know that a map is drawn. */
import type { Pack } from '../../core/pack.ts';
import { CELL, MapTrack, WIDE, type Road } from '../map.ts';
import type { StagePoint } from '../track.ts';

export const ROWS = 81, COLS = 101, ROAD_BYTES = 36, LAND_BYTES = 20;
/** So many levels of detail of the road need all of its vertices; the others live on a few hundred. */
export const FINE = 2;
const ROAD_SCALE = 32767 / 4096;
/** Half of the tarmac; beyond it a road has an edge. */
const HALF = 2.45;
/** Columns of the land beside the road, metres from its middle; the last one lies below the squares of the land. */
export const LAND_D = [3.8, 4.1, 4.32, 4.6, 4.95, 5.3, 5.7, 6.15, 6.7, 7.35, 8.1, 9, 10, 11.2, 12.7, 14.5, 16.6, 19, 21.6, 24.2, 26], LAND_ROWS = 25;
/** Squares of the land: 64 m with points every 2 m, 256 m every 8 m, 1024 m every 32 m. */
export const TILE = [64, 256, 1024], TILE_N = 33;

export interface MakerData {
  road: Pack<any>; verge: Pack<any>; scatter: Pack<any>; props: Pack<any>;
  /** how far away the plants of the scatter file are drawn, by number of the shape: those of the first band farthest */ far: ArrayLike<number>;
}
/** what a picture of a piece needs: place of its middle, how far it reaches. In the vertices of a road the metres along it count from the beginning of the cell: with 28 km in front of them they would be too coarse. */
export interface Lump { vb: Uint8Array; x: number; y: number; z: number; r: number }
export interface RoadLump extends Lump { s0: number; s1: number }
export interface LandLump extends Lump { scale: number; lo: number[]; hi: number[]; s0: number; s1: number; water?: Float32Array }
export interface PlantLump { inst: Uint8Array; sd: Uint32Array; count: number; x: number; y: number; r: number }
export interface PropDraw { kind: string; lod: number; first: number; count: number }
export interface PropLump { vb: Uint8Array; wh: Int16Array; ib: Uint32Array; lo: number[]; size: number[]; draws: PropDraw[]; /** rows of 12 as in props.pack; the number of the solid is that of the map */ pieces: Float32Array }

/** Bands of the plants: trees and large stones, everything up to the knee, litter. Metres up to which a cell needs them. */
export const BANDS = [345, 245, 112];

const step3 = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x)), clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const i16 = (x: number) => Math.round(clamp(x, -1, 1) * 32767);
/** Unit vector to octahedral coordinates, −1 … 1. */
const OCT = [0, 0]; function oct(x: number, y: number, z: number) { const n = 1 / (Math.abs(x) + Math.abs(y) + Math.abs(z)); x *= n; y *= n; if (z < 0) { const a = (1 - Math.abs(y)) * (x >= 0 ? 1 : -1), b = (1 - Math.abs(x)) * (y >= 0 ? 1 : -1); x = a; y = b; } OCT[0] = x; OCT[1] = y; }
/** Smooth minimum: two edges meet in a round corner. */
const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
/** Smooth noise 0 … 1 over the land, metres. */
export function noise(x: number, y: number, size: number, seed: number): number { x /= size; y /= size; const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const h = (a: number, b: number) => { let q = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(seed, 974711); q = Math.imul(q ^ (q >>> 13), 1274126177); return ((q ^ (q >>> 16)) >>> 0) / 4294967295; }; return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v; }

/** One thing of the old road: a post, a board, a stack of timber; a length of fence belongs to its posts. */
interface Thing { s: number; d: number; piece: number; tris: { kind: string; lod: number; ib: number[] }[] }

export class Maker {
  private rv!: DataView; private rb!: Uint8Array; private ri!: Int16Array; private rf!: Float32Array; /** slope of the old road at its vertices without that of its profile and its bank: along, to the right */ private rg!: Float32Array;
  private mask!: Uint8Array; private mm: any; private wet!: Float32Array; private wetAt!: number[]; /** the vertices of the coarser levels of detail: number in the full grid */ coarse!: Uint16Array;
  private si!: Uint32Array; private sf!: Float32Array; private ssd!: Int16Array; private herbs: Uint32Array[][] = []; private rel!: Float32Array;
  private pv!: Uint8Array; private pw!: Int16Array; private ppos!: Float32Array; private pieces!: Float32Array; private things: Thing[][] = []; private bySolid = new Map<number, Thing>(); private byPiece = new Map<number, Thing>(); private kit = new Map<string, Thing>(); private types: string[] = [];
  private F = new Float64Array(0);

  readonly T: MapTrack;
  private constructor(T: MapTrack) { this.T = T; }
  static async of(T: MapTrack, d: MakerData): Promise<Maker> {
    const m = new Maker(T), [vb, ib, mask, water, inst, sd, pv, pw, pi, pc] = await Promise.all([d.road.bytes('vb'), d.road.get('ib'), d.verge.bytes('mask'), d.verge.get('water'), d.scatter.bytes('inst'), d.scatter.get('sd'), d.props.bytes('vb'), d.props.get('wh'), d.props.get('ib'), d.props.get('pieces')]);
    m.openRoad(vb, ib as Uint16Array, d.road.meta); m.mask = mask; m.mm = d.verge.meta; m.wet = water as Float32Array; m.wetAt = d.verge.meta.first; m.openPlants(inst, sd as Int16Array, d.scatter.meta, d.far); m.openProps(pv, pw as Int16Array, pi as Uint32Array, pc as Float32Array, d.props.meta); return m;
  }

  // ---------------------------------------------------------------- road
  private openRoad(vb: Uint8Array, ib: Uint16Array, meta: any) {
    const b = vb.byteOffset % 4 ? vb.slice() : vb, n = b.byteLength / ROAD_BYTES, S = this.T.source; this.rb = b; this.ri = new Int16Array(b.buffer, b.byteOffset, n * 18); this.rf = new Float32Array(b.buffer, b.byteOffset, n * 9); const g = this.rg = new Float32Array(n * 2), ds = S.meta.ds;
    for (let k = 0; k < n; k++) {
      let x = this.ri[k * 18 + 4] / 32767, y = this.ri[k * 18 + 5] / 32767; const z = 1 - Math.abs(x) - Math.abs(y), t = Math.max(-z, 0); x += x >= 0 ? -t : t; y += y >= 0 ? -t : t; const gx = -x / Math.max(z, .05), gy = -y / Math.max(z, .05), h = this.ri[k * 18 + 17] / 32767 * Math.PI, sn = Math.sin(h), cs = Math.cos(h), s = this.rf[k * 9 + 4], i = Math.min(Math.max(Math.round(s / ds), 1), S.Z.length - 2);
      g[k * 2] = gx * sn + gy * cs - (S.Z[i + 1] - S.Z[i - 1]) / (2 * ds); g[k * 2 + 1] = gx * cs - gy * sn + S.B[i];
    }
    const used = new Set<number>(); for (const l of meta.lods.slice(FINE)) for (let k = l.first; k < l.first + l.count; k++) used.add(ib[k]); this.coarse = new Uint16Array([...used].sort((a, b) => a - b));
  }

  /** Middle of the road at the rows of a cell: x, y, sine and cosine of the heading, slope, bank, s. n + 1 rows; one more in front of them and behind them. */
  private frames(r: Road, cell: number, n: number) {
    const T = this.T, F = this.F.length >= (n + 3) * 7 ? this.F : (this.F = new Float64Array((n + 3) * 7)), s0 = r.s0 + (cell - r.cell) * CELL, p = this.P; for (let k = -1; k <= n + 1; k++) { const s = s0 + k * CELL / n, o = (k + 1) * 7; T.sample(s, p); const h = p.heading; F[o] = p.x; F[o + 1] = p.y; F[o + 2] = Math.sin(h); F[o + 3] = Math.cos(h); F[o + 4] = p.slope; F[o + 5] = p.bank; F[o + 6] = s; } return F;
  }
  private P = { s: 0, x: 0, y: 0, z: 0, heading: 0, slope: 0, curvature: 0, bank: 0, edgeL: 0, edgeR: 0, open: 0, lineD: 0, lineV: 0 };

  /** At a junction: how far a place lies beyond the edge of the other road, and how deep it has to go so that only one of the two is seen. Results in jOver, jSink. */
  private jOver = 9; private jSink = 0;
  private join(r: Road, s: number, d: number, land: boolean): boolean {
    const T = this.T; if (!T.beside(s, d)) return false; const o = T.other, eo = Math.abs(o.d) - HALF, own = Math.abs(d) - HALF; this.jOver = eo; this.jSink = 0;
    const eR = r.closed ? own : eo, eC = r.closed ? eo : own; let k = 0; if (r.closed) { if (eR > 0) k = step3((eR - eC) / .5); } else k = eR < 0 ? 1 : step3((eC - eR) / .5);
    this.jSink = k * (land ? .07 + .45 * step3((2.0 - eo) / .5) : r.closed ? .06 : eR < 0 ? .02 + .10 * step3(-eR / .3) : .06); return true;
  }

  /** The road of a cell: all vertices, or only those of the coarser levels. */
  road(cell: number, fine: boolean): RoadLump | null {
    const T = this.T, c = T.srcCell[cell]; if (c === 255) return null; const r = T.roadOf((cell + .5) * CELL), back = T.srcBack[cell], from = T.fromCell[cell], fromBack = T.fromBack[cell], F = this.frames(r, cell, ROWS - 1), zone = T.zoneOf(cell) >= 0, list = fine ? null : this.coarse, n = list ? list.length : ROWS * COLS, out = new Uint8Array(n * ROAD_BYTES), oi = new Int16Array(out.buffer), of = new Float32Array(out.buffer), pos = new Float64Array(n * 3), size = ROWS * COLS;
    const ri = this.ri, rf = this.rf, rb = this.rb, rg = this.rg, sa = back ? -1 : 1, sb = fromBack ? -1 : 1; let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
    for (let k = 0; k < n; k++) {
      const v = list ? list[k] : k, row = (v / COLS) | 0, f = (row + 1) * 7, u = row / (ROWS - 1), a = c * size + (back ? size - 1 - v : v), s = F[f + 6], o = k * 18, w = from < 0 ? 0 : 1 - step3(u), b = from * size + (fromBack ? size - 1 - v : v);
      let d = rf[a * 9 + 3] * sa, wa = ri[a * 18 + 10], ov = ri[a * 18 + 11], pa = ri[a * 18 + 12], li = ri[a * 18 + 13] * sa, ga = rg[a * 2] * sa, gr = rg[a * 2 + 1] * sa; if (w > 0) { d += (rf[b * 9 + 3] * sb - d) * w; wa += (ri[b * 18 + 10] - wa) * w; ov += (ri[b * 18 + 11] - ov) * w; pa += (ri[b * 18 + 12] - pa) * w; li += (ri[b * 18 + 13] * sb - li) * w; ga += (rg[b * 2] * sb - ga) * w; gr += (rg[b * 2 + 1] * sb - gr) * w; }
      const sn = F[f + 2], cs = F[f + 3]; let z = T.height(s, d); ga += F[f + 4]; gr -= F[f + 5];
      if (zone && this.join(r, s, d, false)) { const e = .15; ga = (T.height(s + e, d) - T.height(s - e, d)) / (2 * e); gr = (T.height(s, d + e) - T.height(s, d - e)) / (2 * e); this.join(r, s, d, false); z -= this.jSink; ov = clamp(smin(ov / 32767 * 4, this.jOver, 2.4) / 4, -1, 1) * 32767; }
      const x = F[f] + cs * d, y = F[f + 1] - sn * d, nx = -(ga * sn + gr * cs), ny = -(ga * cs - gr * sn); oct(nx, ny, 1); pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
      oi[o + 4] = i16(OCT[0]); oi[o + 5] = i16(OCT[1]); of[k * 9 + 3] = d; of[k * 9 + 4] = u * CELL; oi[o + 10] = Math.round(wa); oi[o + 11] = Math.round(ov); oi[o + 12] = Math.round(pa); oi[o + 13] = Math.round(li);
      const q = k * ROAD_BYTES + 28, p = a * ROAD_BYTES + 28, p2 = b * ROAD_BYTES + 28; for (let e = 0; e < 5; e++) out[q + e] = w > 0 ? Math.round(rb[p + e] + (rb[p2 + e] - rb[p + e]) * w) : rb[p + e]; let h = Math.atan2(sn, cs); oi[o + 17] = i16(h / Math.PI);
    }
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, mz = (z0 + z1) / 2; let R = 0; for (let k = 0; k < n; k++) { const x = pos[k * 3] - mx, y = pos[k * 3 + 1] - my, z = pos[k * 3 + 2] - mz; oi[k * 18] = i16(x / ROAD_SCALE); oi[k * 18 + 1] = i16(y / ROAD_SCALE); oi[k * 18 + 2] = i16(z / ROAD_SCALE); R = Math.max(R, x * x + y * y + z * z); }
    return { vb: out, x: mx, y: my, z: mz, r: Math.sqrt(R), s0: F[7 + 6], s1: F[ROWS * 7 + 6] };
  }

  // ---------------------------------------------------------------- land beside the road
  /** Ground cover at (s, d) of the old road, 0 … 255: turf, moss, bare, mud, wet, shoulder. */
  private cover(s: number, d: number, k: number, o: Float64Array) { const m = this.mm, a = this.mask, f = clamp(s / m.ds, 0, m.ns - 1.001), i = Math.floor(f), u = f - i, e = clamp((d - m.d0) / m.dd, 0, m.nd - 1.001), j = Math.floor(e), v = e - j, p = (i * m.nd + j) * 6, q = p + m.nd * 6, w0 = (1 - u) * (1 - v) * k, w1 = (1 - u) * v * k, w2 = u * (1 - v) * k, w3 = u * v * k; for (let c = 0; c < 6; c++) o[c] += a[p + c] * w0 + a[p + 6 + c] * w1 + a[q + c] * w2 + a[q + 6 + c] * w3; }
  private masks = new Float64Array(6);
  /** The land farther out: what lies in the wood or on the moor. */
  private wild(x: number, y: number, o: Float64Array) {
    const a = noise(x, y, 46, 3), b = noise(x, y, 13, 5), c = noise(x, y, 170, 9); if (this.T.meta.place === 'vidda') { o[0] = 255 * clamp(.62 + (a - .5) * 1.1 + (b - .5) * .4, 0, 1); o[1] = 255 * clamp(.32 + (c - .5) * .9, 0, 1); o[2] = 255 * clamp((a * .5 + c * .7 - .72) * 4, 0, .85); o[3] = o[4] = o[5] = 0; }
    else { o[0] = 255 * clamp(.18 + (a - .55) * .9 + (b - .5) * .3, 0, 1); o[1] = 255 * clamp(.70 + (b - .5) * .7 + (c - .5) * .6, 0, 1); o[2] = o[3] = o[4] = o[5] = 0; }
  }

  /** Both sides of the road from its shoulder to 25 m, LAND_ROWS rows; behind them the same border rows once more, a little deeper, to close the cracks between levels of detail. */
  land(cell: number): LandLump | null {
    const T = this.T, c = T.srcCell[cell]; if (c === 255) return null; const r = T.roadOf((cell + .5) * CELL), N = LAND_D.length, M = LAND_ROWS, F = this.frames(r, cell, M - 1), zone = T.zoneOf(cell) >= 0, n = 2 * N * (M + 2), pos = new Float64Array(n * 3), out = new Uint8Array(n * LAND_BYTES), oi = new Int16Array(out.buffer), o8 = new Int8Array(out.buffer), ou = new Uint16Array(out.buffer), H = new Float64Array(N * (M + 2)), k0 = T.curvature(r.s0 + (cell - r.cell + .5) * CELL), dh = CELL / (M - 1), m = this.masks, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; const s0 = F[7 + 6], s1 = F[M * 7 + 6];
    for (const side of [-1, 1]) {
      const base = side > 0 ? N * (M + 2) : 0; for (let q = 0; q < M + 2; q++) for (let j = 0; j < N; j++) H[q * N + j] = T.height(F[q * 7 + 6], side * LAND_D[j]);
      for (let q = 0; q < M; q++) for (let j = 0; j < N; j++) {
        const f = (q + 1) * 7, d = side * LAND_D[j], s = F[f + 6], v = base + q * N + j, h = (q + 1) * N + j, a = Math.max(j - 1, 0), b = Math.min(j + 1, N - 1), gr = (H[h - j + b] - H[h - j + a]) / (LAND_D[b] - LAND_D[a]) * side, ga = (H[h + N] - H[h - N]) / (2 * dh * Math.max(1 - d * k0, .25)), sn = F[f + 2], cs = F[f + 3]; let z = H[h] - (j === 0 ? .05 : j === 1 ? .012 : j === N - 1 ? .55 : 0);
        m.fill(0); T.old(s); this.cover(T.s1, d * T.d1, 1 - T.w2, m); if (T.w2 > 0) this.cover(T.s2, d * T.d2, T.w2, m); if (zone && this.join(r, s, d, true)) { z -= this.jSink; const e = 1 - step3((this.jOver - 1.0) / 3.2); m[5] = Math.max(m[5], 255 * e); m[2] = Math.max(m[2], 235 * e); m[1] *= 1 - e; m[0] *= 1 - e; m[4] *= 1 - e; }
        const x = F[f] + cs * d, y = F[f + 1] - sn * d; pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z; oct(-(ga * sn + gr * cs), -(ga * cs - gr * sn), 1); const o = v * LAND_BYTES; o8[o + 8] = Math.round(OCT[0] * 127); o8[o + 9] = Math.round(OCT[1] * 127); for (let e = 0; e < 6; e++) out[o + 10 + e] = clamp(Math.round(m[e]), 0, 255); ou[v * 10 + 8] = Math.round((s - s0) / (s1 - s0 + 1e-3) * 65535); oi[v * 10 + 9] = i16(d / 160);
      }
      // the borders again, sunk
      for (let e = 0; e < 2; e++) for (let j = 0; j < N; j++) { const from = base + (e ? M - 1 : 0) * N + j, v = base + (M + e) * N + j; pos[v * 3] = pos[from * 3]; pos[v * 3 + 1] = pos[from * 3 + 1]; pos[v * 3 + 2] = pos[from * 3 + 2] - .12 - .02 * LAND_D[j]; out.copyWithin(v * LAND_BYTES, from * LAND_BYTES, (from + 1) * LAND_BYTES); }
    }
    for (let v = 0; v < n; v++) for (let e = 0; e < 3; e++) { const x = pos[v * 3 + e]; if (x < lo[e]) lo[e] = x; if (x > hi[e]) hi[e] = x; } const mid = lo.map((a, e) => (a + hi[e]) / 2), scale = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 * 1.0001 + 1e-3; for (let v = 0; v < n; v++) for (let e = 0; e < 3; e++) oi[v * 10 + e] = i16((pos[v * 3 + e] - mid[e]) / scale);
    return { vb: out, x: mid[0], y: mid[1], z: mid[2], r: Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2, scale, lo, hi, s0, s1: s1 + 1e-3, water: this.ditch(cell, r) };
  }
  /** Standing water in the ditches: rows of x y z, depth, s, d; three make a triangle. */
  private ditch(cell: number, r: Road): Float32Array | undefined {
    const T = this.T, c = T.srcCell[cell], back = T.srcBack[cell], a = this.wetAt[c], n = this.wetAt[c + 1] - a; if (!n || T.zoneOf(cell) >= 0) return undefined; const o = new Float32Array(n * 6), W = this.wet, s0 = r.s0 + (cell - r.cell) * CELL, w = { x: 0, y: 0 };
    for (let k = 0; k < n; k++) { const q = (a + k) * 3, u = clamp(W[q] - c * CELL, 0, CELL), s = s0 + (back ? CELL - u : u), d = back ? -W[q + 1] : W[q + 1]; T.spot(s, d, w); o[k * 6] = w.x; o[k * 6 + 1] = w.y; o[k * 6 + 2] = T.height(s, d) + W[q + 2]; o[k * 6 + 3] = W[q + 2]; o[k * 6 + 4] = s; o[k * 6 + 5] = d; } return o;
  }

  // ---------------------------------------------------------------- land farther out
  /** Square i, j of the size TILE[level]; the ground is lower where the land beside a road covers it. */
  tile(level: number, i: number, j: number): LandLump {
    const T = this.T, size = TILE[level], N = TILE_N, h = size / (N - 1), n = N * N + 4 * N, x0 = i * size, y0 = j * size, H = new Float64Array((N + 2) * (N + 2)), out = new Uint8Array(n * LAND_BYTES), oi = new Int16Array(out.buffer), o8 = new Int8Array(out.buffer), ou = new Uint16Array(out.buffer), Z = new Float64Array(n), S = new Float64Array(N * N), D = new Float64Array(N * N), m = this.masks, p: StagePoint = { s: 0, d: 0 }; let s0 = 1e9, s1 = -1e9, lo = 1e9, hi = -1e9;
    for (let b = 0; b < N + 2; b++) for (let a = 0; a < N + 2; a++) H[b * (N + 2) + a] = T.land_(x0 + (a - 1) * h, y0 + (b - 1) * h);
    // distance to the nearest road: exact near it, else that of the grid; one stretch of s for the whole square, its light comes from there
    for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) { const x = x0 + a * h, y = y0 + b * h, k = b * N + a, far = T.away(x, y); if (far > 90) { S[k] = -1; D[k] = 160; continue; } const s = T.nearest(x, y); T.project(x, y, s, p); S[k] = T.wrap(p.s); D[k] = p.d; s0 = Math.min(s0, S[k]); s1 = Math.max(s1, S[k]); } if (s0 > s1) s0 = s1 = 0; const span = Math.max(s1 - s0, 1e-3);
    for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) {
      const k = b * N + a, x = x0 + a * h, y = y0 + b * h, d = Math.abs(D[k]), q = (b + 1) * (N + 2) + a + 1, gx = (H[q + 1] - H[q - 1]) / (2 * h), gy = (H[q + N + 2] - H[q - N - 2]) / (2 * h); let z = H[q]; if (d < 25) z -= (level ? 1.6 : .75) * (1 - step3((d - 20.5) / 4.2)) + (level ? .4 : 0); this.wild(x, y, m); if (d < 40 && S[k] >= 0) { const f = 1 - step3((d - 24) / 14), own = this.edge; own.fill(0); T.old(S[k]); this.cover(T.s1, clamp(D[k], -25, 25) * T.d1, 1, own); for (let e = 0; e < 6; e++) m[e] += (own[e] - m[e]) * f; }
      Z[k] = z; if (z < lo) lo = z; if (z > hi) hi = z; oct(-gx, -gy, 1); const o = k * LAND_BYTES; o8[o + 8] = Math.round(OCT[0] * 127); o8[o + 9] = Math.round(OCT[1] * 127); for (let e = 0; e < 6; e++) out[o + 10 + e] = clamp(Math.round(m[e]), 0, 255); ou[k * 10 + 8] = Math.round(clamp(((S[k] < 0 ? s0 : S[k]) - s0) / span, 0, 1) * 65535); oi[k * 10 + 9] = i16(clamp(D[k] / 160, -1, 1));
    }
    // skirts
    const drop = h * .55 + .25; for (let e = 0; e < 4; e++) for (let a = 0; a < N; a++) { const from = e === 0 ? a : e === 1 ? (N - 1) * N + a : e === 2 ? a * N : a * N + N - 1, v = N * N + e * N + a; out.copyWithin(v * LAND_BYTES, from * LAND_BYTES, (from + 1) * LAND_BYTES); Z[v] = Z[from] - drop; } lo -= drop;
    const mz = (lo + hi) / 2, scale = Math.max(size, hi - lo) / 2 * 1.0001, at = (v: number) => { if (v < N * N) return [v % N, (v / N) | 0]; const e = ((v - N * N) / N) | 0, a = (v - N * N) % N; return e === 0 ? [a, 0] : e === 1 ? [a, N - 1] : e === 2 ? [0, a] : [N - 1, a]; }; for (let v = 0; v < n; v++) { const [a, b] = at(v); oi[v * 10] = i16((a * h - size / 2) / scale); oi[v * 10 + 1] = i16((b * h - size / 2) / scale); oi[v * 10 + 2] = i16((Z[v] - mz) / scale); }
    return { vb: out, x: x0 + size / 2, y: y0 + size / 2, z: mz, r: Math.hypot(size, size, hi - lo) / 2, scale, lo: [x0, y0, lo], hi: [x0 + size, y0 + size, hi], s0, s1: s0 + span };
  }
  private edge = new Float64Array(6);

  // ---------------------------------------------------------------- plants
  private openPlants(inst: Uint8Array, sd: Int16Array, meta: any, far: ArrayLike<number>) {
    const b = inst.byteOffset % 4 ? inst.slice() : inst, n = b.byteLength / 16, S = this.T.source, top = Math.floor(1603 / CELL); this.si = new Uint32Array(b.buffer, b.byteOffset, n * 4); this.sf = new Float32Array(b.buffer, b.byteOffset, n * 4); this.ssd = sd; this.rel = new Float32Array(n); const lists: number[][][] = BANDS.map(() => Array.from({ length: 167 }, () => [])), skip = -meta.firstCell;
    for (const c of meta.classes) for (let i = c.cell[skip]; i < c.cell[Math.min(skip + 161, c.cell.length - 1)]; i++) {
      const s = sd[i * 2] * .05, d = sd[i * 2 + 1] * .005, k = Math.floor(s / CELL); if (k < 0 || k >= top || Math.abs(d) > WIDE + 8) continue; const f = far[this.si[i * 4 + 3] >>> 24] ?? 0; if (!f) continue;
      // how deep it stands in the ground; farther out than the ground of the old road is known a little for everything
      this.rel[i] = Math.abs(d) < 23 ? clamp(this.sf[i * 4 + 2] - S.height(s, d), -.7, .35) : -.05; lists[f > 300 ? 0 : f > 125 ? 1 : 2][k].push(i);
    }
    this.herbs = lists.map(l => l.map(a => new Uint32Array(a)));
  }
  /** Plants of a band. */
  plants(cell: number, band: number): PlantLump | null {
    const T = this.T, c = T.srcCell[cell]; if (c === 255) return null; const list = this.herbs[band][c], r = T.roadOf((cell + .5) * CELL), back = T.srcBack[cell], ROW = 12, F = this.frames(r, cell, ROW), foreign = T.rivals(cell), zone = T.zoneOf(cell) >= 0, inst = new Uint8Array(list.length * 16), of = new Float32Array(inst.buffer), oi = new Uint32Array(inst.buffer), sd = new Uint32Array(list.length), k0 = T.curvature(r.s0 + (cell - r.cell + .5) * CELL), first = r.s0 + (cell - r.cell) * CELL, turn = T.turnOf(cell), clear = band ? 3.1 : 0; let n = 0, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let q = 0; q < list.length; q++) {
      const i = list[q], u0 = this.ssd[i * 2] * .05 - c * CELL, u = clamp(back ? CELL - u0 : u0, 0, CELL), d = (back ? -1 : 1) * this.ssd[i * 2 + 1] * .005; if (d * k0 > .8) continue; const e = u / CELL * ROW, a = Math.min(Math.floor(e), ROW - 1), v = e - a, o = (a + 1) * 7, sn = F[o + 2] + (F[o + 9] - F[o + 2]) * v, cs = F[o + 3] + (F[o + 10] - F[o + 3]) * v, x = F[o] + (F[o + 7] - F[o]) * v + cs * d, y = F[o + 1] + (F[o + 8] - F[o + 1]) * v - sn * d;
      if (foreign) { const m = MapTrack.apart(foreign, x, y); if (d * d > m + .05 || m < (clear ? clear * clear : 21)) continue; }
      const s = first + u; if (zone && Math.abs(d) < 5 && T.beside(s, d) && Math.abs(T.other.d) < (clear || 4.6)) continue; const w = this.si[i * 4 + 3], tr = (w & 255) - turn / (2 * Math.PI) * 256; of[n * 4] = x; of[n * 4 + 1] = y; of[n * 4 + 2] = T.height(s, d) + this.rel[i]; oi[n * 4 + 3] = ((w & 0xffffff00) | (((Math.round(tr) % 256) + 256) & 255)) >>> 0; sd[n] = pair(s, d); n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    return { inst: inst.slice(0, n * 16), sd: sd.slice(0, n), count: n, x: (x0 + x1) / 2, y: (y0 + y1) / 2, r: n ? Math.hypot(x1 - x0, y1 - y0) / 2 + 3 : 0 };
  }

  // ---------------------------------------------------------------- posts, fences, signs, timber
  private openProps(vb: Uint8Array, wh: Int16Array, ib: Uint32Array, pc: Float32Array, meta: any) {
    const n = vb.byteLength / 20, u16 = new Uint16Array(vb.byteOffset % 2 ? vb.slice().buffer : vb.buffer, vb.byteOffset % 2 ? 0 : vb.byteOffset, n * 10), pos = this.ppos = new Float32Array(n * 3); this.pv = vb; this.pw = wh; this.pieces = pc; this.types = meta.pieceTypes; const S = this.T.source, p: StagePoint = { s: 0, d: 0 };
    for (let k = 0; k < 167; k++) this.things.push([]); const owner = new Map<number, Thing>(), loose: { kind: string; lod: number; tri: number[] }[] = [];
    for (const node of meta.nodes) for (const q of node.draws) for (let k = q.first; k < q.first + q.count; k += 3) {
      for (let e = 0; e < 3; e++) { const v = ib[k + e]; for (let a = 0; a < 3; a++) pos[v * 3 + a] = node.lo[a] + u16[v * 10 + a] / 65535 * node.size[a]; } const id = u16[ib[k] * 10 + 3] >> 6; if (!id) { loose.push({ kind: q.kind, lod: q.lod, tri: [ib[k], ib[k + 1], ib[k + 2]] }); continue; }
      let t = owner.get(id); if (!t) { const o = (id - 1) * 12; S.project(pc[o], pc[o + 1], NaN, p); owner.set(id, t = { s: p.s, d: p.d, piece: id - 1, tris: [] }); } this.add(t, q.kind, q.lod, [ib[k], ib[k + 1], ib[k + 2]]);
    }
    for (const t of owner.values()) { const solid = Math.round(pc[t.piece * 12 + 3]); if (t.s >= 0 && t.s < 167 * CELL) { this.bySolid.set(solid, t); this.byPiece.set(t.piece, t); } }
    // things that stand firm: pieces of the mesh that hang together
    const up = new Map<string, number>(), root: number[] = [], find = (a: number): number => { while (root[a] !== a) a = root[a] = root[root[a]]; return a; }; loose.forEach((l, i) => { root[i] = i; for (const v of l.tri) { const key = `${Math.round(pos[v * 3] * 12)},${Math.round(pos[v * 3 + 1] * 12)}`; const j = up.get(key); if (j === undefined) up.set(key, i); else root[find(i)] = find(j); } });
    const groups = new Map<number, Thing>(); loose.forEach((l, i) => { const g = find(i); let t = groups.get(g); if (!t) groups.set(g, t = { s: 0, d: 0, piece: -1, tris: [] }); this.add(t, l.kind, l.lod, l.tri); });
    for (const t of groups.values()) { let a = 0, b = 0, m = 0; for (const q of t.tris) for (const v of q.ib) { a += wh[v * 4]; b += wh[v * 4 + 1]; m++; } t.s = a / m / 20; t.d = b / m / 200; const v = t.tris[0].ib[0]; S.project(pos[v * 3], pos[v * 3 + 1], NaN, p); if (p.s >= 0 && Math.abs(p.s - t.s) < 12 && t.s >= 0 && t.s < 167 * CELL) this.things[Math.floor(t.s / CELL)].push(t); }
    // patterns for what a map puts up by itself: one of each kind of the old road
    const isle = (name: string) => { const q = meta.islands[name]; return q ? [q[0], q[1], q[0] + q[2], q[1] + q[3]].map((x: number) => x / meta.atlas) : null; }, uses = (t: Thing, q: number[]) => t.tris.some(e => { const v = e.ib[0], a = u16[v * 10 + 8] / 65535, b = u16[v * 10 + 9] / 65535; return a >= q[0] - .001 && a <= q[2] + .001 && b >= q[1] - .001 && b <= q[3] + .001; });
    for (const [kind, name] of [['left', 'board_left'], ['right', 'board_right'], ['bend', 'sign_bend'], ['pass', 'sign_pass'], ['moose', 'sign_moose'], ['ahead', 'race_ahead'], ['finish', 'race_finish'], ['stop', 'race_stop'], ['begin', 'race_start']]) { const q = isle(name); if (!q) continue; for (const t of owner.values()) if (t.s >= 0 && t.s < 1604 && uses(t, q)) { this.kit.set(kind, t); break; } }
  }
  /** Does a wire or tape run from it to the next one? */
  private linked(t: Thing): boolean { return t.tris.some(e => e.ib.some(v => (this.pv[v * 20 + 6] & 63) > 0)); }
  private add(t: Thing, kind: string, lod: number, tri: number[]) { let q = t.tris.find(e => e.kind === kind && e.lod === lod); if (!q) t.tris.push(q = { kind, lod, ib: [] }); q.ib.push(...tri); }

  /** Everything that stands beside the road in a cell. */
  props(cell: number): PropLump | null {
    const T = this.T, c = T.srcCell[cell]; if (c === 255) return null; const r = T.roadOf((cell + .5) * CELL), back = T.srcBack[cell], sg = back ? -1 : 1, first = r.s0 + (cell - r.cell) * CELL, S = this.T.source, pc = this.pieces, foreign = T.rivals(cell), rows: number[][] = [], verts: number[][] = [], tris = new Map<string, number[]>(), w = { x: 0, y: 0 }, src: { t: Thing; row: number; s: number; d: number; yaw: number; solid: number; /** stands in the next cell, only its wire reaches in here */ ghost?: boolean }[] = [];
    // what can be knocked over stands exactly where the wheels meet it
    for (const o of T.solidsOf(cell)) { if (o.kind !== 'breaks') continue; const put = o.put, t = put ? this.kit.get(put.kind) : this.bySolid.get(o.src); if (!t) continue; if (put) src.push({ t, row: rows.length, s: put.s, d: put.d, yaw: put.yaw, solid: o.index }); else src.push({ t, row: rows.length, s: first + (back ? (c + 1) * CELL - t.s : t.s - c * CELL), d: sg * t.d, yaw: NaN, solid: o.index }); rows.push([]); }
    { const old = src.filter(q => q.yaw !== q.yaw).sort((a, b) => a.t.piece - b.t.piece), own = src.filter(q => q.yaw === q.yaw), all: typeof src = []; for (let i = 0; i < old.length; i++) { all.push(old[i]); const q = old[i], n = old[i + 1]; if (n?.t.piece === q.t.piece + 1 || !this.linked(q.t)) continue; const t = this.byPiece.get(q.t.piece + 1); if (!t) continue; const s = first + (back ? (c + 1) * CELL - t.s : t.s - c * CELL), side = s < first ? cell - 1 : cell + 1, to = T.srcCell[side] === c + (side > cell === !back ? 1 : -1) && T.srcBack[side] === back ? T.solidsOf(side).find(o => this.bySolid.get(o.src) === t) : undefined; if (to) all.push({ t, row: -2, s, d: sg * t.d, yaw: NaN, solid: to.index }); } src.length = rows.length = 0; for (const q of [...all, ...own]) { src.push({ ...q, row: rows.length, ghost: q.row === -2 }); rows.push([]); } }
    const firm = this.things[c].map(t => ({ t, row: -1, s: first + (back ? (c + 1) * CELL - t.s : t.s - c * CELL), d: sg * t.d, yaw: NaN, solid: -1 })).filter(q => { if (q.d * T.curvature(q.s) > .8) return false; T.spot(q.s, q.d, w); if (foreign && !T.mine(foreign, w.x, w.y, q.d, .6)) return false; return T.zoneOf(cell) < 0 || !T.beside(q.s, q.d) || Math.abs(T.other.d) > 4.8; });
    for (const q of [...src, ...firm]) {
      const { t } = q, h0 = S.heading(t.s), h1 = T.heading(q.s) + (back ? Math.PI : 0); let turn = h1 - h0; if (q.yaw === q.yaw) { const P = t.piece * 12, face = Math.atan2(pc[P + 10], -pc[P + 9]); turn = q.yaw - face; } const cs = Math.cos(turn), sn = Math.sin(turn); T.spot(q.s, q.d, w); const x0 = w.x, y0 = w.y, z0 = T.height(q.s, q.d), foot = { x: 0, y: 0, z: 0 }; if (t.piece >= 0) { foot.x = pc[t.piece * 12]; foot.y = pc[t.piece * 12 + 1]; foot.z = pc[t.piece * 12 + 2]; } else { S.toWorld(t.s, t.d, foot); } const dz = z0 - (t.piece >= 0 ? foot.z : S.height(t.s, t.d));
      if (q.row >= 0) { const P = t.piece * 12, tx = pc[P + 6], ty = pc[P + 7], ax = pc[P + 9], ay = pc[P + 10]; rows[q.row] = [x0, y0, z0, q.solid, pc[P + 4], pc[P + 5], tx * cs + ty * sn, -tx * sn + ty * cs, pc[P + 8], ax * cs + ay * sn, -ax * sn + ay * cs, pc[P + 11]]; }
      if ((q as { ghost?: boolean }).ghost) continue; const next = q.row >= 0 && src[q.row + 1]?.t.piece === t.piece + 1 ? src[q.row + 1] : undefined, seen = new Map<number, number>();
      for (const e of t.tris) {
        // wires and tape reach to the next post: without it they stay away
        const reach = e.ib.some(v => { const b = this.pv[v * 20 + 6] | this.pv[v * 20 + 7] << 8; return q.row >= 0 && (b & 63) > 0; }); if (reach && !next) continue; const key = `${e.kind}|${e.lod}`; let list = tris.get(key); if (!list) tris.set(key, list = []);
        for (const v of e.ib) {
          let i = seen.get(v); if (i === undefined) {
            const b = this.pv[v * 20 + 6] | this.pv[v * 20 + 7] << 8, k = q.row >= 0 ? (b & 63) / 63 : 0; let px = this.ppos[v * 3] - foot.x, py = this.ppos[v * 3 + 1] - foot.y, x = x0 + px * cs + py * sn, y = y0 - px * sn + py * cs, z = this.ppos[v * 3 + 2] + dz, s = q.s, d = q.d;
            if (k > 0 && next) { const f = next.t.piece * 12; T.spot(next.s, next.d, w); const qx = this.ppos[v * 3] - pc[f], qy = this.ppos[v * 3 + 1] - pc[f + 1], X = w.x + qx * cs + qy * sn, Y = w.y - qx * sn + qy * cs, Z = this.ppos[v * 3 + 2] + T.height(next.s, next.d) - pc[f + 2]; x += (X - x) * k; y += (Y - y) * k; z += (Z - z) * k; s += (next.s - s) * k; d += (next.d - d) * k; }
            i = verts.length; seen.set(v, i); verts.push([v, x, y, z, turn, q.row < 0 ? b & 63 : (q.row + 1) << 6 | b & 63, s, d]);
          } list.push(i);
        }
      }
    }
    const n = verts.length; if (!n) return null; const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const v of verts) for (let e = 0; e < 3; e++) { lo[e] = Math.min(lo[e], v[1 + e]); hi[e] = Math.max(hi[e], v[1 + e]); } const size = lo.map((a, e) => Math.max(hi[e] - a, 1e-3)), vb = new Uint8Array(n * 20), vu = new Uint16Array(vb.buffer), vi = new Int16Array(vb.buffer), v8 = new Int8Array(vb.buffer), wh = new Int16Array(n * 4), dv = new DataView(this.pv.buffer, this.pv.byteOffset, this.pv.byteLength);
    verts.forEach((v, i) => {
      const a = v[0], o = i * 20, cs = Math.cos(v[4]), sn = Math.sin(v[4]), spin = (ex: number, ey: number): [number, number] => { let x = ex, y = ey; const z = 1 - Math.abs(x) - Math.abs(y), t = Math.max(-z, 0); x += x >= 0 ? -t : t; y += y >= 0 ? -t : t; const l = 1 / Math.hypot(x, y, z); x *= l; y *= l; oct(x * cs + y * sn, -x * sn + y * cs, z * l); return [OCT[0], OCT[1]]; };
      for (let e = 0; e < 3; e++) vu[i * 10 + e] = Math.round((v[1 + e] - lo[e]) / size[e] * 65535); vu[i * 10 + 3] = v[5]; const N = spin(dv.getInt16(a * 20 + 8, true) / 32767, dv.getInt16(a * 20 + 10, true) / 32767); vi[i * 10 + 4] = i16(N[0]); vi[i * 10 + 5] = i16(N[1]); const Q = spin(Math.max(dv.getInt8(a * 20 + 12) / 127, -1), Math.max(dv.getInt8(a * 20 + 13) / 127, -1)); v8[o + 12] = Math.round(Q[0] * 127); v8[o + 13] = Math.round(Q[1] * 127); vb[o + 14] = this.pv[a * 20 + 14]; vb[o + 15] = this.pv[a * 20 + 15]; vb.set(this.pv.subarray(a * 20 + 16, a * 20 + 20), o + 16);
      // place for the light: metres within the cell, the shader adds the cell
      wh[i * 4] = Math.round((v[6] - first) * 20); wh[i * 4 + 1] = clamp(Math.round(v[7] * 200), -32767, 32767); wh[i * 4 + 2] = this.pw[a * 4 + 2]; wh[i * 4 + 3] = this.pw[a * 4 + 3];
    });
    const draws: PropDraw[] = []; let m = 0; for (const l of tris.values()) m += l.length; const ib = new Uint32Array(m); m = 0; for (const [key, l] of tris) { const [kind, lod] = key.split('|'); draws.push({ kind, lod: +lod, first: m, count: l.length }); ib.set(l, m); m += l.length; }
    return { vb, wh, ib, lo, size, draws, pieces: new Float32Array(rows.flat()) };
  }

  // ---------------------------------------------------------------- once for the whole map
  /** How open the sky is and where banks of mist lie: two bytes for every square of `step` metres. */
  openness(open: Uint8Array, om: { x0: number; y0: number; step: number; w: number; h: number }, step = 4): { data: Uint8Array; x0: number; y0: number; w: number; h: number; step: number } {
    const T = this.T, S = T.source; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < T.px.length; i += 8) { x0 = Math.min(x0, T.px[i]); x1 = Math.max(x1, T.px[i]); y0 = Math.min(y0, T.py[i]); y1 = Math.max(y1, T.py[i]); } x0 -= 200; y0 -= 200; const w = Math.ceil((x1 + 200 - x0) / step), h = Math.ceil((y1 + 200 - y0) / step), sum = new Float32Array(w * h), num = new Float32Array(w * h), moor = T.meta.place === 'vidda', p = { x: 0, y: 0 };
    const at = (x: number, y: number) => { const u = clamp(Math.round((x - om.x0) / om.step - .5), 0, om.w - 1), v = clamp(Math.round((y - om.y0) / om.step - .5), 0, om.h - 1); return open[v * om.w + u]; };
    if (!moor) for (const r of T.roads) for (let s = r.s0; s < r.s0 + r.length; s += step * .8) { T.old(s); const s1 = T.s1, dir = T.d1, k = T.curvature(s); for (let d = -76; d <= 76; d += step * .8) { if (d * k > .85) continue; T.spot(s, d, p); const h0 = S.heading(s1), x = S.sample(s1, this.P).x + Math.cos(h0) * d * dir, y = this.P.y - Math.sin(h0) * d * dir; const u = Math.floor((p.x - x0) / step), v = Math.floor((p.y - y0) / step); if (u < 0 || v < 0 || u >= w || v >= h) continue; const e = 1 / (6 + Math.abs(d)), i = v * w + u; sum[i] += at(x, y) * e; num[i] += e; } }
    const data = new Uint8Array(w * h * 2); for (let i = 0; i < w * h; i++) { const x = x0 + (i % w + .5) * step, y = y0 + (Math.floor(i / w) + .5) * step, n = noise(x, y, 90, 21) * .7 + noise(x, y, 39, 22) * .3; data[i * 2] = moor ? 255 : num[i] ? Math.round(sum[i] / num[i]) : 34; data[i * 2 + 1] = Math.round(n * n * 150 + 20); } return { data, x0, y0, w, h, step };
  }
}
/** Place on the map in one number for the shader: s in quarters of a metre, d in steps of 2 cm. */
export const pair = (s: number, d: number) => ((Math.round(s * 4) & 0x3ffff) | (clamp(Math.round(d * 50) + 8192, 0, 16383) << 18)) >>> 0;
