/** The city as numbers: streets, kerbs, walls and everything that stands on the pavement. Data: assets/maps/<place>/town.pack, made by pipeline/maps/town.py; see docs/city.md.
 *
 *  For the physics it is a Track like all roads: the closed way of the stage through the town is road 0, the streets that do not belong to it are roads of their own. But the ground does not belong to a road here, it is one function of the
 *  place in the world: the land, and a kerb of 12 cm wherever a block begins. So it is the same from whichever street one looks. The numbers are made with + − × ÷, square roots and num.ts only. No graphics in here. */
import type { Pack } from '../core/pack.ts';
import type { MapView } from '../types.ts';
import { cos, sin } from '../physics/num.ts';
import { CELL, clamp, DS, NetTrack, PER, step3, type LandGrid, type Road } from './net.ts';
import { centrePoint, surfacePoint, type CentrePoint, type Solid, type SolidKind, type StagePoint, type SurfacePoint, type TrackMeta, type Vec3, type Wall } from './track.ts';

export interface TownMeta {
  place: string; length: number; land: LandGrid; kerb: { x0: number; y0: number; step: number; w: number; h: number; unit: number; rise: number }; kinds: string[]; widths: number[]; walks: number[]; parks: number[]; limits: number[]; /** numbers of the common light, see AmbientParams in ambient.wgsl */ light: number[]; types: string[]; styles: string[]; roofs: string[]; zones: Record<string, number>; names: string[]; water: number;
}
export interface TownArrays {
  ctrl: Float32Array; half: Uint8Array; line: Int16Array; road: Float32Array; road_first: Uint32Array; street: Uint16Array; cut: Float32Array; node: Float32Array; border: Float32Array; border_first: Uint32Array; border_walk: Uint8Array; block: Uint8Array; ground: Float32Array; ground_ib: Uint32Array; ground_first: Uint32Array; ground_kind: Uint8Array;
  house: Float32Array; house_n: Uint16Array; wall: Float32Array; thing: Float32Array; stage_thing: Float32Array; land: Uint16Array; kerb: Int8Array; zone: Uint8Array; sea: Float32Array;
}
/** One thing of the furniture of the town as it stands there; number = its solid, −1 = a car does not feel it. */
export interface Thing { type: string; variant: number; x: number; y: number; yaw: number; number: number; solid: number; stage: boolean }

/** What can be hit: radius, height, how it behaves, mass. Those that are missing are only seen. 'box': four walls, half width and half length instead of the radius. */
const HARD: Record<string, { r: number; top: number; kind: SolidKind; mass: number; box?: [number, number] }> = {
  lamp: { r: .09, top: 7, kind: 'breaks', mass: 240 }, signal: { r: .09, top: 5, kind: 'breaks', mass: 200 }, sign: { r: .04, top: 2.7, kind: 'breaks', mass: 14 }, name: { r: .035, top: 2.8, kind: 'breaks', mass: 10 }, bin: { r: .24, top: .95, kind: 'breaks', mass: 22 }, hydrant: { r: .13, top: .8, kind: 'breaks', mass: 150 },
  box: { r: .42, top: 1.3, kind: 'breaks', mass: 170 }, bench: { r: .5, top: .8, kind: 'breaks', mass: 80 }, planter: { r: .55, top: .75, kind: 'fixed', mass: 0 }, mail: { r: .22, top: 1.15, kind: 'breaks', mass: 60 }, bikes: { r: .7, top: 1.05, kind: 'breaks', mass: 40 }, shelter: { r: 0, top: 2.5, kind: 'fixed', mass: 0, box: [2.1, .7] }, column: { r: .62, top: 3.4, kind: 'fixed', mass: 0 },
  tree: { r: .15, top: 6, kind: 'fixed', mass: 0 }, car: { r: 0, top: 1.42, kind: 'fixed', mass: 0, box: [.88, 2.12] }, container: { r: 0, top: 2.6, kind: 'fixed', mass: 0, box: [1.22, 3.05] }, fountain: { r: 6.2, top: .7, kind: 'fixed', mass: 0 }, statue: { r: 1.7, top: 4, kind: 'fixed', mass: 0 }, table: { r: .45, top: .75, kind: 'breaks', mass: 16 },
  stall: { r: 1.2, top: 2.4, kind: 'breaks', mass: 60 }, flag: { r: .06, top: 7, kind: 'breaks', mass: 70 }, clock: { r: 1.6, top: 18, kind: 'fixed', mass: 0 }, wheel: { r: 5, top: 30, kind: 'fixed', mass: 0 }, crane: { r: 0, top: 30, kind: 'fixed', mass: 0, box: [5.2, 5.2] }, bollard: { r: .16, top: .7, kind: 'breaks', mass: 240 }, barrier: { r: .5, top: .95, kind: 'breaks', mass: 52 }, chevron: { r: .5, top: 1.5, kind: 'breaks', mass: 11 },
};
/** Squares for finding walls and things, metres; cells between two roads. */
const SQUARE = 12, ROOM = 20;
/** The tyre rolls over the edge of the kerb: so far before and behind it the height changes. */
const KERB = .13;
/** Places every 2.4 m along the streets: how far the carriageway reaches to both sides. */
const EDGE = 5;

/** The same numbers in every browser and in the shader (hash_u in frame.wgsl). */
const hash = (p: number) => { let x = Math.imul(p, 747796405) + 2891336453 >>> 0; x = Math.imul((x >>> ((x >>> 28) + 4)) ^ x, 277803737) >>> 0; return ((x >>> 22) ^ x) >>> 0; };
const spot2 = (i: number, j: number, seed: number) => (hash((i + 4096) + (j + 4096) * 8192 + seed * 67108864 >>> 0) & 65535) / 65535;
/** Smooth noise 0 … 1 with one number per square of the size `cell`; town_noise() in town_common.wgsl is the same. */
export function townNoise(x: number, y: number, cell: number, seed: number): number { const f = x / cell, g = y / cell, i = Math.floor(f), j = Math.floor(g), u = step3(f - i), v = step3(g - j); return (spot2(i, j, seed) * (1 - u) + spot2(i + 1, j, seed) * u) * (1 - v) + (spot2(i, j + 1, seed) * (1 - u) + spot2(i + 1, j + 1, seed) * u) * v; }

/** On the large map. */
const NAMES: [string, string][] = [['centre', 'Sentrum'], ['old', 'Gamlebyen'], ['square', 'Torget'], ['park', 'Parken'], ['river', 'Elva'], ['port', 'Havna'], ['works', 'Verkstedene'], ['villas', 'Villabyen']];
/** numbers of a thing or a low wall in the file */
const F = 6;

export class TownTrack extends NetTrack {
  readonly town: TownMeta; readonly data: TownArrays; readonly things: Thing[] = []; /** numbers of the solids that only the stage has */ private stage0 = 0; private stage1 = 0; private hw: Float32Array; private eL!: Float32Array; private eR!: Float32Array;
  readonly walls: Wall[] = []; private wStart!: Int32Array; private wItems!: Int32Array; private tStart!: Int32Array; private tItems!: Int32Array; private stamp!: Uint32Array; private tick = 0; private x0: number; private y0: number; private gw_: number; private gh_: number; private big = 0;
  /** samples of all streets every 4.8 m by squares of 24 m */ private rStart!: Int32Array; private rItems!: Int32Array;
  /** Park and river: one may drive anywhere, walls end the town. */ override readonly wide = 1e9;

  constructor(m: TownMeta, a: TownArrays) {
    const table = { columns: [], rows: [] }, types = Object.keys(HARD), solidInfo = [...types.map(name => ({ name, kind: HARD[name].kind, mass: HARD[name].mass })), { name: 'wall', kind: 'fixed' as SolidKind, mass: 0 }], grid = { ds: 1, d0: 0, dd: 1, unit: 1, ns: 2, nd: 1 };
    super({ length: m.length, ds: 1, n: 2, halfWidth: 5, jump: 0, road: grid, land: grid, surf: { ds: 1, d0: 0, dd: 1, ns: 2, nd: 1, waterUnit: 1 }, sdmap: { x0: 0, y0: 0, step: 1, w: 1, h: 1, sUnit: 1, dUnit: 1 }, place: m.place, solidTypes: solidInfo.map(t => t.name), solidInfo, pools: table, wash: table, patches: table, segments: table, zones: table } as TrackMeta, {}, m.land, a.land);
    this.town = m; this.data = a; const K = m.kerb; this.x0 = K.x0; this.y0 = K.y0 - 60; this.gw_ = Math.ceil(K.w * K.step / SQUARE) + 1; this.gh_ = Math.ceil((K.h * K.step + 60) / SQUARE) + 1;
    // ---- the streets that the stage leaves out, as long as they go on straight
    const chains = this.chains(); this.divide([{ cells: Math.round(m.length / CELL), closed: true }, ...chains.map(c => ({ cells: Math.max(3, Math.round(c.length / CELL)), closed: false }))], ROOM); this.lay(this.roads[0], a.ctrl, a.line as unknown as Int8Array); this.hw = new Float32Array(this.px.length);
    { const r = this.ring, n = a.half.length; for (let j = 0; j <= r.n; j++) this.hw[r.at + j] = a.half[Math.round(j / r.n * n) % n] / 20; } chains.forEach((c, i) => { const r = this.roads[i + 1]; this.lay(r, c.ctrl, new Int8Array(c.ctrl.length / 3)); for (let j = 0; j <= r.n; j++) this.hw[r.at + j] = c.half[Math.min(Math.floor(j / r.n * c.half.length), c.half.length - 1)]; });
    for (let i = 0; i < this.px.length; i++) { this.pz[i] = this.land_(this.px[i], this.py[i]); this.pb[i] = 0; }
    this.coarse(); this.streets(); this.edges(); this.stand();
  }
  static async of(p: Pack<TownMeta>): Promise<TownTrack> { const k = Object.keys(p.entries), v = await Promise.all(k.map(q => p.get(q))); return new TownTrack(p.meta, Object.fromEntries(k.map((q, i) => [q, v[i]])) as unknown as TownArrays); }

  /** Streets that are not part of the stage, joined where they go straight on: control points and half widths. */
  private chains() {
    const a = this.data, n = a.street.length / 5, used = new Uint8Array(n), at = new Map<number, number[]>(), W = this.town.widths, line = (e: number, back: boolean) => { const o: number[][] = []; for (let i = a.road_first[e]; i < a.road_first[e + 1]; i++) o.push([a.road[i * 2], a.road[i * 2 + 1]]); return back ? o.reverse() : o; }, out: { ctrl: Float32Array; half: number[]; length: number }[] = [];
    for (let e = 0; e < n; e++) { if (a.street[e * 5 + 1] & 1) { used[e] = 1; continue; } for (const q of [2, 3]) { const k = a.street[e * 5 + q]; (at.get(k) ?? at.set(k, []).get(k)!).push(e); } }
    const dir = (p: number[][], end: boolean) => { const i = end ? p.length - 1 : 0, j = end ? p.length - 3 : 2, x = p[i][0] - p[j][0], y = p[i][1] - p[j][1], l = Math.sqrt(x * x + y * y); return [x / l, y / l]; };
    for (let e = 0; e < n; e++) {
      if (used[e]) continue; used[e] = 1; let P = line(e, false); const half = [W[a.street[e * 5]]]; let H = P.map(() => half[0]);
      for (const front of [false, true]) for (;;) { const node = this.nodeAt(front ? P[0] : P[P.length - 1]), d = dir(P, !front); let best = -1, turn = .88, flip = false; for (const o of at.get(node) ?? []) { if (used[o]) continue; const back = a.street[o * 5 + 2] !== node, q = line(o, back), h = dir(q, false), c = -(d[0] * h[0] + d[1] * h[1]); if (c > turn) { turn = c; best = o; flip = back; } } if (best < 0) break; used[best] = 1; const q = line(best, flip).slice(1), w = q.map(() => W[a.street[best * 5]]); if (front) { P = [...q.reverse(), ...P]; H = [...w, ...H]; } else { P = [...P, ...q]; H = [...H, ...w]; } }
      const len = [0]; for (let i = 1; i < P.length; i++) len.push(len[i - 1] + Math.sqrt((P[i][0] - P[i - 1][0]) ** 2 + (P[i][1] - P[i - 1][1]) ** 2)); const L = len[len.length - 1], m = Math.max(4, Math.round(L / 6)), ctrl = new Float32Array((m + 1) * 3); let k = 0; for (let i = 0; i <= m; i++) { const s = L * i / m; while (k < P.length - 2 && len[k + 1] < s) k++; const u = (s - len[k]) / (len[k + 1] - len[k]); ctrl[i * 3] = P[k][0] + (P[k + 1][0] - P[k][0]) * u; ctrl[i * 3 + 1] = P[k][1] + (P[k + 1][1] - P[k][1]) * u; } out.push({ ctrl, half: H, length: L });
    }
    return out;
  }
  private nodeAt(p: number[]) { const N = this.data.node; let best = 0, m = 1e18; for (let i = 0; i < N.length; i += 2) { const d = (N[i] - p[0]) ** 2 + (N[i + 1] - p[1]) ** 2; if (d < m) { m = d; best = i / 2; } } return best; }
  private streets() { const st = this.rStart = new Int32Array(this.gw_ * this.gh_ + 1), list: number[] = []; for (const r of this.roads) for (let j = 0; j <= r.n; j += 10) list.push(r.at + j); const cell = (i: number) => this.square(this.px[i], this.py[i]); for (const i of list) st[cell(i) + 1]++; for (let c = 1; c < st.length; c++) st[c] += st[c - 1]; const at = st.slice(), it = this.rItems = new Int32Array(list.length); for (const i of list) it[at[cell(i)]++] = i; }
  private square(x: number, y: number) { return clamp(Math.floor((y - this.y0) / SQUARE), 0, this.gh_ - 1) * this.gw_ + clamp(Math.floor((x - this.x0) / SQUARE), 0, this.gw_ - 1); }

  // ---------------------------------------------------------------- the ground
  /** Metres to the kerb, at most three: > 0 on the pavement, < 0 on the street. */
  kerb(x: number, y: number): number { const K = this.town.kerb, a = this.data.kerb, f = clamp((x - K.x0) / K.step, 0, K.w - 1.001), g = clamp((y - K.y0) / K.step, 0, K.h - 1.001), i = Math.floor(f), j = Math.floor(g), u = f - i, v = g - j, p = j * K.w + i; return ((a[p] * (1 - u) + a[p + 1] * u) * (1 - v) + (a[p + K.w] * (1 - u) + a[p + K.w + 1] * u) * v) * K.unit; }
  /** What lies there: 0 = street, else a quarter (zones in the pack), 14 = setts, 15 = water. */
  zone(x: number, y: number): number { const K = this.town.kerb, i = Math.round((x - K.x0) / K.step), j = Math.round((y - K.y0) / K.step); return i < 0 || j < 0 || i >= K.w || j >= K.h ? 13 : this.data.zone[j * K.w + i]; }
  /** World height of the ground. */
  ground(x: number, y: number): number { const h = this.land_(x, y); if (this.zone(x, y) === 15) return this.town.water - 1.6; return h + this.town.kerb.rise * step3((this.kerb(x, y) + KERB) / (2 * KERB)); }
  private q = { x: 0, y: 0 };
  override height(s: number, d: number): number { const q = this.q; this.spot(s, d, q); return this.ground(q.x, q.y); }
  override toWorld(s: number, d: number, out: Vec3 = { x: 0, y: 0, z: 0 }): Vec3 { this.spot(s, d, out); out.z = this.ground(out.x, out.y); return out; }
  override normal(s: number, d: number, out: Vec3 = { x: 0, y: 0, z: 1 }, e = .09): Vec3 { const q = this.q; this.spot(s, d, q); const x = q.x, y = q.y, nx = (this.ground(x - e, y) - this.ground(x + e, y)) / (2 * e), ny = (this.ground(x, y - e) - this.ground(x, y + e)) / (2 * e), l = 1 / Math.sqrt(nx * nx + ny * ny + 1); out.x = nx * l; out.y = ny * l; out.z = l; return out; }
  /** Standing water, metres: puddles in the hollows of the street and along the gutter. The shader has the same (town_pool in town_common.wgsl). */
  pool(x: number, y: number, k: number): number { if (k > .02) return 0; const a = step3((townNoise(x, y, 6.5, 1) * .72 + townNoise(x, y, 2.3, 2) * .28 - .63) / .17), g = k > -.62 ? step3((townNoise(x, y, 5.1, 3) - .42) / .3) * step3((k + .62) / .3) : 0; return .011 * (a > g ? a : g); }
  override surface(s: number, d: number, out: SurfacePoint = surfacePoint()): SurfacePoint {
    const q = this.q; this.spot(s, d, q); const z = this.zone(q.x, q.y), k = this.kerb(q.x, q.y); out.water = z === 15 ? .5 : this.pool(q.x, q.y, k); out.dirt = z === 14 ? .10 : z === 6 || z === 5 ? .16 : 0; out.soft = (z === 9 || z === 10 || z === 4) && k > 2.4 ? .8 : 0; out.patch = 0; return out;
  }
  /** Is this the sea or the river? */
  override drowned(x: number, y: number) { return this.zone(x, y) === 15; }
  override paved(x: number, y: number, near = NaN): boolean { return this.all ? this.kerb(x, y) < -.4 : super.paved(x, y, near); }

  override sample(s: number, out: CentrePoint = centrePoint()): CentrePoint {
    const r = this.roadOf(s); this.find1(r, s); const i = this.i, j = i + 1, u = this.u, w = 1 - u, h = this.ph[i] * w + this.ph[j] * u; out.s = s; out.x = this.px[i] * w + this.px[j] * u; out.y = this.py[i] * w + this.py[j] * u; out.z = this.pz[i] * w + this.pz[j] * u; out.heading = h; out.curvature = this.pk[i] * w + this.pk[j] * u; out.bank = 0; out.lineD = this.pl[i] * w + this.pl[j] * u; out.lineV = 28; out.slope = (this.pz[j] - this.pz[i]) / DS; out.open = .5;
    if (this.over) { out.x += sin(h) * this.over; out.y += cos(h) * this.over; out.curvature = 0; out.slope = 0; } const e = Math.min(Math.round(i / EDGE), this.eL.length - 1); out.edgeL = this.eL[e]; out.edgeR = this.eR[e]; return out;
  }
  /** Half width of the street at s, without what a crossing adds. */
  half(s: number): number { this.find1(this.roadOf(s), s); return this.hw[this.i]; }
  /** How far one can go to both sides without driving over a kerb; at a crossing the other street counts for some metres. */
  private edges() {
    const n = Math.ceil(this.px.length / EDGE) + 1; this.eL = new Float32Array(n); this.eR = new Float32Array(n); for (let e = 0; e < n; e++) { const i = Math.min(e * EDGE, this.px.length - 1), c = cos(this.ph[i]), q = sin(this.ph[i]), h = this.hw[i]; for (const side of [-1, 1]) { let d = Math.max(h - 1.6, 1); while (d < h + 8 && this.kerb(this.px[i] + c * d * side, this.py[i] - q * d * side) < 0) d += .4; (side < 0 ? this.eL : this.eR)[e] = d; } }
  }

  // ---------------------------------------------------------------- streets
  private at2: StagePoint = { s: 0, d: 0 };
  /** The car stays on its street as long as it is on its carriageway; then the nearest one counts, the wider one sooner. */
  override choose(x: number, y: number, at: StagePoint): boolean {
    const r = this.roadOf(at.s); if (!this.all) return false; if (r.closed && (at.s < 0 || at.s >= r.length)) { at.s = this.wrap(at.s); return true; } if ((r.closed || (at.s > r.s0 && at.s < r.s0 + r.length)) && Math.abs(at.d) < this.half(at.s) + 1.2) return false;
    const q = this.closest(x, y); if (q < 0) return false; const o = this.whose(q), s = o.s0 + (q - o.at) * DS; if (o === r && Math.abs(s - at.s) < 30) return false; const p = this.at2; if (!this.newton(o, x, y, s, p)) return false; if (Math.abs(p.d) - this.half(p.s) > Math.abs(at.d) - this.half(at.s) - .5 && (r.closed || (at.s > r.s0 && at.s < r.s0 + r.length))) return false; at.s = p.s; at.d = p.d; return true;
  }
  /** Sample of the street whose edge is nearest, −1 = none within 40 m. */
  private closest(x: number, y: number): number {
    const u = Math.floor((x - this.x0) / SQUARE), v = Math.floor((y - this.y0) / SQUARE); let best = 1e9, at = -1; for (const R of [1, 4]) { for (let j = Math.max(v - R, 0); j <= Math.min(v + R, this.gh_ - 1); j++) for (let i = Math.max(u - R, 0); i <= Math.min(u + R, this.gw_ - 1); i++) for (let c = j * this.gw_ + i, k = this.rStart[c]; k < this.rStart[c + 1]; k++) { const q = this.rItems[k], dx = this.px[q] - x, dy = this.py[q] - y, e = Math.sqrt(dx * dx + dy * dy) - this.hw[q]; if (e < best) { best = e; at = q; } } if (at >= 0) return at; } return -1;
  }
  override nearest(x: number, y: number): number { const q = this.closest(x, y); if (q < 0) return super.nearest(x, y); const r = this.whose(q); return r.s0 + (q - r.at) * DS; }

  // ---------------------------------------------------------------- what stands there
  private wall(ax: number, ay: number, bx: number, by: number, top: number, type: string, stage = false, index = -1) { const dx = bx - ax, dy = by - ay, len = Math.sqrt(dx * dx + dy * dy); if (len < .05) return; if (index < 0) { index = this.solids.length; this.solids.push({ index, x: (ax + bx) / 2, y: (ay + by) / 2, r: len / 2, top, type, kind: 'fixed', mass: 0 }); } this.walls.push({ index, ax, ay, bx, by, tx: dx / len, ty: dy / len, len, top, stage }); }
  private stand() {
    const a = this.data, T = this.town.types, round: Solid[] = [], put = (list: Float32Array, stage: boolean) => {
      for (let i = 0; i < list.length; i += F) {
        const type = T[list[i]], x = list[i + 2], y = list[i + 3], yaw = list[i + 4], h = HARD[type], t: Thing = { type, variant: list[i + 1], x, y, yaw, number: list[i + 5], solid: -1, stage }; this.things.push(t); if (!h) continue; const index = t.solid = this.solids.length, z = this.ground(x, y), s = type === 'tree' ? .6 + .5 * t.number : 1, big = type === 'container' ? Math.max(1, t.number) : 1; const q: Solid = { index, x, y, r: h.box ? Math.sqrt(h.box[0] ** 2 + h.box[1] ** 2) : h.r * s, top: z + h.top * big, type, kind: h.kind, mass: h.mass }; this.solids.push(q);
        if (!h.box) { round.push(q); this.big = Math.max(this.big, q.r); continue; } const [w, l] = h.box, sn = sin(yaw), cs = cos(yaw), P = [[-w, l], [w, l], [w, -l], [-w, -l]].map(([p, f]) => [x + cs * p + sn * f, y - sn * p + cs * f]); for (let k = 0; k < 4; k++) this.wall(P[k][0], P[k][1], P[(k + 1) % 4][0], P[(k + 1) % 4][1], q.top, type, stage, index);
      } };
    put(a.thing, false); this.stage0 = this.solids.length; put(a.stage_thing, true); this.stage1 = this.solids.length;
    for (let i = 0; i < a.house.length / 8; i++) { const p = a.house.subarray(i * 8, i * 8 + 8), top = this.land_(p[0], p[1]) + Math.max(3, a.house_n[i * 9 + 1] * a.house_n[i * 9 + 2] / 10); for (let k = 0; k < 4; k++) { const e = (k + 1) % 4; this.wall(p[k * 2], p[k * 2 + 1], p[e * 2], p[e * 2 + 1], top, 'wall'); } }
    for (let i = 0; i < a.wall.length; i += F) { const w = a.wall.subarray(i, i + F); this.wall(w[0], w[1], w[2], w[3], this.land_(w[0], w[1]) + .12 + w[4], 'wall'); }
    // ---- squares: things by their middle, walls by every square that they touch
    const n = this.gw_ * this.gh_, st = this.tStart = new Int32Array(n + 1); for (const q of round) st[this.square(q.x, q.y) + 1]++; for (let c = 1; c <= n; c++) st[c] += st[c - 1]; const at = st.slice(); this.tItems = new Int32Array(round.length); for (const q of round) this.tItems[at[this.square(q.x, q.y)]++] = q.index;
    const ws = this.wStart = new Int32Array(n + 1), each = (f: (c: number, w: number) => void) => this.walls.forEach((w, k) => { const u0 = Math.floor((Math.min(w.ax, w.bx) - this.x0) / SQUARE), u1 = Math.floor((Math.max(w.ax, w.bx) - this.x0) / SQUARE), v0 = Math.floor((Math.min(w.ay, w.by) - this.y0) / SQUARE), v1 = Math.floor((Math.max(w.ay, w.by) - this.y0) / SQUARE), half = SQUARE * .7072; for (let v = Math.max(v0, 0); v <= Math.min(v1, this.gh_ - 1); v++) for (let u = Math.max(u0, 0); u <= Math.min(u1, this.gw_ - 1); u++) { const mx = this.x0 + (u + .5) * SQUARE - w.ax, my = this.y0 + (v + .5) * SQUARE - w.ay; if (Math.abs(mx * w.ty - my * w.tx) < half) f(v * this.gw_ + u, k); } });
    each(c => { ws[c + 1]++; }); for (let c = 1; c <= n; c++) ws[c] += ws[c - 1]; const wa = ws.slice(); this.wItems = new Int32Array(ws[n]); each((c, k) => { this.wItems[wa[c]++] = k; }); this.stamp = new Uint32Array(this.walls.length);
  }
  /** Is a thing there at the moment? Barriers and arrow boards belong to the stage. */
  there(index: number) { return !(this.all && index >= this.stage0 && index < this.stage1); }

  override solidsNear(x: number, y: number, r: number, out: Solid[] = []): Solid[] {
    out.length = 0; const R = r + this.big, u0 = Math.max(Math.floor((x - R - this.x0) / SQUARE), 0), u1 = Math.min(Math.floor((x + R - this.x0) / SQUARE), this.gw_ - 1), v0 = Math.max(Math.floor((y - R - this.y0) / SQUARE), 0), v1 = Math.min(Math.floor((y + R - this.y0) / SQUARE), this.gh_ - 1);
    for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) for (let c = v * this.gw_ + u, k = this.tStart[c]; k < this.tStart[c + 1]; k++) { const q = this.solids[this.tItems[k]], dx = q.x - x, dy = q.y - y, e = r + q.r; if (dx * dx + dy * dy < e * e && this.there(q.index)) out.push(q); } return out;
  }
  override wallsNear(x: number, y: number, r: number, out: Wall[] = []): Wall[] {
    out.length = 0; const n = ++this.tick, u0 = Math.max(Math.floor((x - r - this.x0) / SQUARE), 0), u1 = Math.min(Math.floor((x + r - this.x0) / SQUARE), this.gw_ - 1), v0 = Math.max(Math.floor((y - r - this.y0) / SQUARE), 0), v1 = Math.min(Math.floor((y + r - this.y0) / SQUARE), this.gh_ - 1);
    for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) for (let c = v * this.gw_ + u, k = this.wStart[c]; k < this.wStart[c + 1]; k++) { const i = this.wItems[k]; if (this.stamp[i] === n) continue; this.stamp[i] = n; const w = this.walls[i], px = x - w.ax, py = y - w.ay, t = clamp(px * w.tx + py * w.ty, 0, w.len), dx = px - w.tx * t, dy = py - w.ty * t; if (dx * dx + dy * dy < r * r && (!w.stage || !this.all)) out.push(w); } return out;
  }
  /** How far can one see from one place towards the other, at the height z? */
  override open(x0: number, y0: number, x1: number, y1: number, z: number): number {
    const dx = x1 - x0, dy = y1 - y0, L = Math.sqrt(dx * dx + dy * dy), n = Math.max(1, Math.ceil(L / (SQUARE * .5))); let last = -1, first = 1; for (let i = 0; i <= n; i++) { const c = this.square(x0 + dx * i / n, y0 + dy * i / n); if (c === last) continue; last = c; for (let k = this.wStart[c]; k < this.wStart[c + 1]; k++) { const w = this.walls[this.wItems[k]]; if (w.top < z) continue; const ex = w.bx - w.ax, ey = w.by - w.ay, den = dx * ey - dy * ex; if (Math.abs(den) < 1e-9) continue; const t = ((w.ax - x0) * ey - (w.ay - y0) * ex) / den, u = ((w.ax - x0) * dy - (w.ay - y0) * dx) / den; if (t > 0 && t < first && u > -.01 && u < 1.01) first = t; } if (first < i / n) break; } return first;
  }

  // ---------------------------------------------------------------- weather and interface
  override within(s: number): number { return s; }
  override filmAt(s: number): number { const L = this.ring.length, r = this.roadOf(s); if (!r.closed) return 700; const f = s / L - Math.floor(s / L); return (this.all ? 1 - Math.abs(2 * f - 1) : clamp(s / L, 0, 1)) * 1604; }
  override view(): MapView {
    const v = super.view(), a = this.data, Z = this.town.zones, kind: Record<number, 'park' | 'water' | 'square'> = { [Z.park]: 'park', [Z.green]: 'park', [Z.river]: 'water', [Z.square]: 'square', [Z.market]: 'square' }, B = a.border, areas = Array.from(a.block, (z, i) => { const p = B.subarray(a.border_first[i] * 2, a.border_first[i + 1] * 2), x = new Float32Array(p.length / 2), y = new Float32Array(p.length / 2); for (let k = 0; k < x.length; k++) { x[k] = p[k * 2]; y[k] = p[k * 2 + 1]; } return { kind: kind[z] ?? 'block' as const, x, y }; });
    v.roads.forEach((r, i) => { r.wide = 2 * (this.roads[i].closed ? 6 : this.hw[this.roads[i].at + 10]); });
    // names of the quarters in the middle of what belongs to them
    const sum = new Map<string, number[]>(); areas.forEach((q, i) => { const z = a.block[i]; for (const [key, name] of NAMES) if (Z[key] === z) { let x = 0, y = 0; for (let k = 0; k < q.x.length; k++) { x += q.x[k] / q.x.length; y += q.y[k] / q.y.length; } const k = name + (key === 'villas' && x > 0 ? '+' : ''), o = sum.get(k) ?? [0, 0, 0]; sum.set(k, [o[0] + x, o[1] + y, o[2] + 1]); } });
    return { ...v, areas, marks: [...v.marks, ...[...sum].map(([name, [x, y, n]]) => ({ x: x / n, y: y / n, kind: 'place' as const, name: name.replace('+', '') }))] };
  }
}
export type { Road };
export { PER };
