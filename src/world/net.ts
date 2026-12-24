/** Roads that hang together: a closed ring, which is the stage, and any number of others. All of them share one s: the ring begins at 0 and is closed (s − length is the same place), every other road has a stretch of its own far behind it.
 *
 *  This is what the maps of the country (map.ts) and the city (town.ts) have in common: the lines of the roads as samples, finding a place on them, the height of the land. For the physics it is a Track like the road of the film, and the numbers are made
 *  with + − × ÷, square roots and num.ts only, so that a run can be driven again on every machine. */
import type { MapView } from '../types.ts';
import { atan2, cos, sin } from '../physics/num.ts';
import { noEnds } from './ends.ts';
import { Track, type StagePoint, type TrackMeta, centrePoint } from './track.ts';

/** Length of a cell and distance of the samples of the centre line. */
export const CELL = 9.6, PER = 20, DS = CELL / PER;
const COARSE = 16;

/** at = its first sample; cell = number of its first cell = s0 / CELL */
export interface Road { index: number; s0: number; length: number; closed: boolean; cell: number; cells: number; at: number; n: number }
export interface LandGrid { x0: number; y0: number; step: number; w: number; h: number; unit: number; z0: number }

export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const step3 = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
/** Smallest turn from a to b, −π … π. */
export function turn(a: number, b: number): number { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; }

export abstract class NetTrack extends Track {
  override readonly endless = true; override readonly start = 10; override readonly finish: number; override readonly splits: readonly number[] = [.25, .5, .75];
  readonly roads: Road[] = []; /** number of the last cell + 1 */ cells = 0;
  /** samples of all roads, DS apart; a road of n steps has n + 1 of them: place, height, heading, curvature, bank, racing line */
  px!: Float64Array; py!: Float64Array; pz!: Float64Array; ph!: Float64Array; pk!: Float64Array; pb!: Float64Array; pl!: Float32Array;
  protected roadAt!: Int16Array; protected ring!: Road; protected readonly field: LandGrid; protected readonly T: Uint16Array; /** metres beyond the end of a road that still belong to it: the way straight on */ protected beyond = 0;

  constructor(meta: TrackMeta, a: Record<string, unknown>, grid: LandGrid, land: Uint16Array) {
    const none = new Float32Array(2); super(meta, { x: none, y: none, z: none, head: none, k: none, bank: none, edgeL: none, edgeR: none, open: none, line_d: none, line_v: none, h_road: new Int16Array(2), h_land: new Int16Array(2), surf: new Uint8Array(8), sdmap: new Int16Array(2), solids: new Float32Array(0), ...a }, null, {});
    noEnds(); this.field = grid; this.T = land; this.finish = meta.length - 104;
  }
  /** Gives every road its stretch of s; `room` cells lie between two of them, half of these belong to each. */
  protected divide(list: { cells: number; closed: boolean }[], room: number) {
    let cell = 0, at = 0; list.forEach((r, index) => { this.roads.push({ index, s0: cell * CELL, length: r.cells * CELL, closed: r.closed, cell, cells: r.cells, at, n: r.cells * PER }); at += r.cells * PER + 1; cell += r.cells + room; }); this.cells = cell; this.ring = this.roads[0]; this.beyond = room / 2 * CELL;
    this.px = new Float64Array(at); this.py = new Float64Array(at); this.pz = new Float64Array(at); this.ph = new Float64Array(at); this.pk = new Float64Array(at); this.pb = new Float64Array(at); this.pl = new Float32Array(at); this.roadAt = new Int16Array(cell); this.roads.forEach((r, i) => this.roadAt.fill(i, i ? r.cell - room / 2 : 0, i === this.roads.length - 1 ? cell : r.cell + r.cells + room / 2));
  }
  // ---------------------------------------------------------------- once
  /** Samples of a road out of the control points of its spline: evenly spaced along the way. */
  protected lay(r: Road, c: Float32Array, line: Int8Array) {
    const m = c.length / 3, spans = r.closed ? m : m - 1, SUB = 8, N = spans * SUB, len = new Float64Array(N + 1), at = r.at, n = r.n, v = new Float64Array(9), get = (i: number, k: number) => {
      if (r.closed) return c[((i % m) + m) % m * 3 + k]; if (i < 0) return 2 * c[k] - c[3 + k]; if (i >= m) return 2 * c[(m - 1) * 3 + k] - c[(m - 2) * 3 + k]; return c[i * 3 + k]; };
    // place, first and second derivative at the parameter i + u
    const put = (i: number, u: number) => { const w = 1 - u, a = w * w * w / 6, b = (3 * u * u * u - 6 * u * u + 4) / 6, e = (3 * w * w * w - 6 * w * w + 4) / 6, f = u * u * u / 6; for (let k = 0; k < 3; k++) { const p = get(i - 1, k), q = get(i, k), s = get(i + 1, k), t = get(i + 2, k); v[k] = a * p + b * q + e * s + f * t; v[3 + k] = (-w * w * p + (3 * u * u - 4 * u) * q + (1 + 2 * u - 3 * u * u) * s + u * u * t) / 2; v[6 + k] = w * p + (3 * u - 2) * q + (1 - 3 * u) * s + u * t; } };
    put(0, 0); let x = v[0], y = v[1]; for (let i = 1; i <= N; i++) { const k = Math.min(Math.floor(i / SUB), spans - 1); put(k, i / SUB - k); const dx = v[0] - x, dy = v[1] - y; len[i] = len[i - 1] + Math.sqrt(dx * dx + dy * dy); x = v[0]; y = v[1]; }
    let k = 0, h = 0; for (let j = 0; j <= n; j++) {
      const want = len[N] * j / n; while (k < N - 1 && len[k + 1] < want) k++; const t = (k + (want - len[k]) / (len[k + 1] - len[k])) / SUB, i = Math.min(Math.floor(t), spans - 1), u = t - i; put(i, u); const vx = v[3], vy = v[4], l2 = vx * vx + vy * vy, l = Math.sqrt(l2), hd = atan2(vx, vy);
      h = j ? h + turn(h, hd) : hd; const q = at + j; this.px[q] = v[0]; this.py[q] = v[1]; this.pz[q] = v[2]; this.ph[q] = h; this.pk[q] = (v[6] * vy - v[7] * vx) / (l2 * l); this.pb[q] = clamp(3.2 * this.pk[q], -.055, .055); const a0 = line[i], a1 = line[r.closed ? (i + 1) % m : Math.min(i + 1, m - 1)]; this.pl[q] = (a0 + (a1 - a0) * u) / 100;
    }
    if (r.closed) { const e = at + n, turns = Math.round((this.ph[e] - this.ph[at]) / (2 * Math.PI)); this.px[e] = this.px[at]; this.py[e] = this.py[at]; this.pz[e] = this.pz[at]; this.pk[e] = this.pk[at]; this.pb[e] = this.pb[at]; this.pl[e] = this.pl[at]; this.ph[e] = this.ph[at] + turns * 2 * Math.PI; }
  }

  // ---------------------------------------------------------------- s
  /** The road to which s belongs. */
  roadOf(s: number): Road { return s < this.ring.length + this.beyond ? this.ring : this.roads[this.roadAt[Math.min(Math.floor(s / CELL), this.cells - 1)]]; }
  /** Number of the cell at s, −1 beyond the end of a road. */
  cellOf(s: number): number { const r = this.roadOf(s), k = Math.floor((s - r.s0) / CELL); return r.closed ? this.wrapCell(k) : k < 0 || k >= r.cells ? -1 : r.cell + k; }
  protected wrapCell(c: number) { const n = this.ring.cells; return ((c % n) + n) % n; }
  /** s in the range that belongs to the road: on the ring 0 … length. */
  wrap(s: number): number { const r = this.roadOf(s); return r.closed ? s - Math.floor(s / r.length) * r.length : s; }
  /** Sample below s, and how far to the next one; beyond the end of a road that is not closed the rest in metres. */
  protected i = 0; protected u = 0; protected over = 0;
  protected find1(r: Road, s: number) {
    let f = (s - r.s0) / DS; this.over = 0; if (r.closed) { f -= Math.floor(f / r.n) * r.n; if (f >= r.n) f = 0; } else if (f < 0) { this.over = f * DS; f = 0; } else if (f >= r.n) { this.over = (f - r.n) * DS; f = r.n - 1e-9; } const i = Math.floor(f); this.i = r.at + i; this.u = f - i;
  }

  override heading(s: number): number { this.find1(this.roadOf(s), s); return this.ph[this.i] + (this.ph[this.i + 1] - this.ph[this.i]) * this.u; }
  override profile(s: number): number { this.find1(this.roadOf(s), s); return this.pz[this.i] + (this.pz[this.i + 1] - this.pz[this.i]) * this.u; }
  curvature(s: number): number { this.find1(this.roadOf(s), s); return this.pk[this.i] + (this.pk[this.i + 1] - this.pk[this.i]) * this.u; }

  /** World x and y of (s, d). */
  spot(s: number, d: number, out: { x: number; y: number }) { this.find1(this.roadOf(s), s); const i = this.i, u = this.u, h = this.ph[i] + (this.ph[i + 1] - this.ph[i]) * u, q = sin(h), c = cos(h), o = this.over; out.x = this.px[i] + (this.px[i + 1] - this.px[i]) * u + c * d + q * o; out.y = this.py[i] + (this.py[i + 1] - this.py[i]) * u - q * d + c * o; }

  /** With a hint the place stays on the road of the hint: the ground is the same whichever road one looks from. Without it the nearest road is found. */
  override project(x: number, y: number, hintS = NaN, out: StagePoint = { s: 0, d: 0 }): StagePoint {
    if (hintS === hintS) { const r = this.roadOf(hintS); if (this.newton(r, x, y, hintS, out) && Math.abs(out.d) < 130) return out; }
    const s = this.nearest(x, y); this.newton(this.roadOf(s), x, y, s, out); if (hintS === hintS && hintS < this.ring.length + this.beyond && out.s < this.ring.length) { const L = this.ring.length; if (hintS - out.s > L / 2) out.s += L; else if (out.s - hintS > L / 2) out.s -= L; } return out;
  }
  protected newton(r: Road, x: number, y: number, s: number, out: StagePoint): boolean {
    let d = 0, step = 1; const end = r.s0 + r.length; for (let it = 0; it < 12; it++) {
      this.find1(r, s); const i = this.i, u = this.u, dh = this.ph[i + 1] - this.ph[i], h = this.ph[i] + dh * u, sn = sin(h), cs = cos(h), px = x - (this.px[i] + (this.px[i + 1] - this.px[i]) * u), py = y - (this.py[i] + (this.py[i + 1] - this.py[i]) * u), along = px * sn + py * cs - this.over; d = px * cs - py * sn; const inside = r.closed || (s > r.s0 && s < end), q = inside ? 1 - d * dh / DS : 1; step = clamp(along / Math.max(q, .25), -40, 40); s += step; if (Math.abs(step) < 1e-7) break;
    } out.s = s; out.d = d; return Math.abs(step) < 1e-3;
  }

  // ---------------------------------------------------------------- finding the road from a place in the world
  /** The road of a sample. */
  protected whose(q: number): Road { let a = 0, b = this.roads.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (this.roads[m].at <= q) a = m; else b = m - 1; } return this.roads[a]; }
  private paveAt: StagePoint = { s: 0, d: 0 }; private paveP = centrePoint();
  override paved(x: number, y: number, near = NaN): boolean {
    if (!this.all) return super.paved(x, y, near); if (this.away(x, y) > 22) return false; const s = this.nearest(x, y), q = this.paveAt; this.newton(this.roadOf(s), x, y, s, q); const P = this.sample(q.s, this.paveP); return q.d > .4 - P.edgeL && q.d < P.edgeR - .4;
  }
  /** Metres to the nearest road, right to about ten, 1e9 = far away. */
  away(x: number, y: number): number { const u = Math.round((x - this.nx0) / COARSE), v = Math.round((y - this.ny0) / COARSE); return u < 0 || v < 0 || u >= this.nw || v >= this.nh ? 1e9 : this.dist[v * this.nw + u]; }
  protected dist!: Float32Array; protected near2!: Int32Array; private nx0 = 0; private ny0 = 0; private nw = 0; private nh = 0;
  /** s of the nearest road on a grid of 16 m; only = the roads that count. */
  protected coarse(only: (r: Road) => boolean = () => true) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < this.px.length; i += 8) { x0 = Math.min(x0, this.px[i]); x1 = Math.max(x1, this.px[i]); y0 = Math.min(y0, this.py[i]); y1 = Math.max(y1, this.py[i]); }
    const R = 9, C = COARSE; this.nx0 = Math.floor(x0 / C) * C - 160; this.ny0 = Math.floor(y0 / C) * C - 160; this.nw = Math.ceil((x1 + 160 - this.nx0) / C) + 1; this.nh = Math.ceil((y1 + 160 - this.ny0) / C) + 1; const best = new Float32Array(this.nw * this.nh).fill(1e9), who = this.near2 = new Int32Array(this.nw * this.nh).fill(-1);
    for (const r of this.roads) if (only(r)) for (let j = 0; j < r.n; j += 6) { const x = this.px[r.at + j], y = this.py[r.at + j], a = Math.round((x - this.nx0) / C), b = Math.round((y - this.ny0) / C); for (let v = Math.max(b - R, 0); v <= Math.min(b + R, this.nh - 1); v++) for (let u = Math.max(a - R, 0); u <= Math.min(a + R, this.nw - 1); u++) { const dx = this.nx0 + u * C - x, dy = this.ny0 + v * C - y, q = dx * dx + dy * dy, k = v * this.nw + u; if (q < best[k]) { best[k] = q; who[k] = r.at + j; } } }
    this.dist = best.map(q => (q < 1e9 ? Math.sqrt(q) : 1e9));
  }
  /** s of the nearest road, right to a few metres. */
  nearest(x: number, y: number): number {
    const u = clamp(Math.round((x - this.nx0) / COARSE), 0, this.nw - 1), v = clamp(Math.round((y - this.ny0) / COARSE), 0, this.nh - 1); let q = this.near2[v * this.nw + u]; if (q < 0) { let best = 1e18; for (let i = 0; i < this.px.length; i += 24) { const dx = this.px[i] - x, dy = this.py[i] - y, e = dx * dx + dy * dy; if (e < best) { best = e; q = i; } } }
    // walk along the road to its nearest sample
    const r = this.whose(q), far = (i: number) => (this.px[i] - x) ** 2 + (this.py[i] - y) ** 2, next = (i: number, k: number) => { const j = i - r.at + k; return r.at + (r.closed ? ((j % r.n) + r.n) % r.n : clamp(j, 0, r.n)); }; let e = far(q); for (const k of [16, 4, 1]) for (let n = 0; n < 40; n++) { const a = next(q, k), b = next(q, -k), p = far(a) < far(b) ? a : b, f = far(p); if (f >= e) break; q = p; e = f; } return r.s0 + (q - r.at) * DS;
  }


  // ---------------------------------------------------------------- the land, and the roads for the interface
  /** Height of the land of the map: a cubic spline over the grid. */
  land_(x: number, y: number): number {
    const g = this.field, f = clamp((x - g.x0) / g.step, 1, g.w - 2.001), e = clamp((y - g.y0) / g.step, 1, g.h - 2.001), i = Math.floor(f), j = Math.floor(e), u = f - i, v = e - j, T = this.T, U = 1 - u, V = 1 - v, a0 = U * U * U / 6, a1 = (3 * u * u * u - 6 * u * u + 4) / 6, a2 = (3 * U * U * U - 6 * U * U + 4) / 6, a3 = u * u * u / 6, w = g.w; let p = (j - 1) * w + i - 1; const r0 = T[p] * a0 + T[p + 1] * a1 + T[p + 2] * a2 + T[p + 3] * a3; p += w; const r1 = T[p] * a0 + T[p + 1] * a1 + T[p + 2] * a2 + T[p + 3] * a3; p += w; const r2 = T[p] * a0 + T[p + 1] * a1 + T[p + 2] * a2 + T[p + 3] * a3; p += w; const r3 = T[p] * a0 + T[p + 1] * a1 + T[p + 2] * a2 + T[p + 3] * a3;
    return g.z0 + g.unit * (r0 * (V * V * V / 6) + r1 * ((3 * v * v * v - 6 * v * v + 4) / 6) + r2 * ((3 * V * V * V - 6 * V * V + 4) / 6) + r3 * (v * v * v / 6));
  }
  override line() { const r = this.ring, q = (a: Float64Array) => a.subarray(r.at, r.at + r.n + 1); return { ...super.line(), x: q(this.px), y: q(this.py), z: q(this.pz) }; }
  override view(): MapView {
    const line = (r: Road) => { const n = Math.ceil(r.n / 8), x = new Float32Array(n + 1), y = new Float32Array(n + 1); for (let i = 0; i <= n; i++) { const k = r.at + Math.min(i * 8, r.n); x[i] = this.px[k]; y[i] = this.py[k]; } return { x, y, wide: 5 }; }, p = { x: 0, y: 0 }, at = (s: number, kind: 'start' | 'split' | 'finish') => { this.spot(s, 0, p); return { x: p.x, y: p.y, kind }; };
    const roads = this.roads.map(line); return { roads, stage: roads[0], areas: [], marks: [at(this.start, 'start'), ...this.splits.map(q => at(q * this.length, 'split')), at(this.finish, 'finish')] };
  }
}
