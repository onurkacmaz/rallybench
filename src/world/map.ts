/** A map: a closed ring of road, which is the stage, and roads that join parts of the ring. Nobody ever comes to an end.
 *
 *  The file of a map (assets/maps/<place>/map.pack, made by pipeline/maps/design.py) holds only the way of the roads, the height of the land and, for every 9.6 m, which cell of the old road of 1604 m lies there. The old road (track.pack of the
 *  place) gives everything that is small: ruts, puddles, ditches, trunks. Its cells are bent along the new roads, some of them turned round. Where two cells do not follow each other they are blended over one cell.
 *
 *  For the physics a map is a Track like the road of the film: s = metres along the road, d = metres to the right of it. All roads share one s: the ring begins at 0 and is closed (s − length is the same place), every other road has a stretch of
 *  its own far behind it. The numbers are made with + − × ÷, square roots and num.ts only, so that a run can be driven again on every machine. No graphics in here; the worker that makes the picture (make/) uses the same class. */
import type { Pack } from '../core/pack.ts';
import { cos, sin } from '../physics/num.ts';
import { CELL, clamp, DS, NetTrack, PER, step3, type LandGrid, type Road } from './net.ts';
import { centrePoint, surfacePoint, Track, type CentrePoint, type Solid, type StagePoint, type SurfacePoint, type TrackMeta, type Vec3 } from './track.ts';

export { CELL, DS, PER, type Road } from './net.ts';
/** A road that is not the ring begins so many cells behind the one before it; half of that belongs to each of them: the way straight on beyond its ends. */
const ROOM = 100;
/** Things stand up to so many metres beside the road; so far from another road nothing may stand. */
export const WIDE = 72, CLEAR = 4.4;
/** Solids of a cell have the numbers cell · 256 + 0 … 255; from SIGNS on those that the map itself puts up. */
export const SLOTS = 256, SIGNS = 224;
/** From here to there (metres beside the road) the ground of the old road goes over into the land of the map. */
const LAND0 = 6, LAND1 = 22;
/** A junction: so far along the ring and into the other road both have a say in the ground. */
const ZONE = 34, INTO = 44;
const BUCKET = 24, HASH = 32;

export interface MapMeta {
  place: string; folder: string; cell: number; old: number;
  roads: { first: number; n: number; cells: number; count: number; length: number; closed: boolean }[];
  joins: { road: number; a: number; sideA: number; b: number; sideB: number }[];
  land: LandGrid;
}
/** The road `road` runs into the ring at s, on that side (+1 = right), with its beginning (end = 0) or its end (1). */
export interface Junction { index: number; s: number; side: number; road: Road; end: 0 | 1 }
/** Something that the map puts up by itself, beside what stands at the old road: arrow boards in the bends, signs, the closed roads of the stage. yaw = where its face looks, as a heading. */
export interface MapSolid extends Solid { src: number; put?: Put }
export interface Put { slot: number; type: string; kind: string; s: number; d: number; yaw: number }

/** Height of things that stand farther out than the ground of the old road is known, over the ground. */
const TALL: Record<string, number> = { tree: 12, boulder: .6, stump: .4, log: .35, bush: 1.1 };

export class MapTrack extends NetTrack {
  readonly map: MapMeta; readonly source: Track; readonly junctions: Junction[] = [];
  /** For every cell the cell of the old road and whether it is turned round; the same for the one that runs out there (−1 = nothing is blended). 255 = no road here */
  readonly srcCell: Uint8Array; readonly srcBack: Uint8Array; readonly fromCell: Int16Array; readonly fromBack: Uint8Array;
  private zone: Int8Array;

  constructor(source: Track, map: Pack<MapMeta>, a: { ctrl: Float32Array; cell: Uint8Array; back: Uint8Array; line: Int8Array; land: Uint16Array }) {
    const m = map.meta, L = m.roads[0].count * CELL, meta: TrackMeta = { ...source.meta, length: L, place: m.place, jump: source.meta.jump < m.old * CELL - 20 ? source.meta.jump : 0, end: undefined };
    super(meta, { h_road: source.road, h_land: source.land, surf: source.surf }, m.land, a.land); this.map = m; this.source = source;
    this.divide(m.roads.map(r => ({ cells: r.count, closed: r.closed })), ROOM); const cell = this.cells; m.roads.forEach((r, i) => this.lay(this.roads[i], a.ctrl.subarray(r.first * 3, (r.first + r.n) * 3), a.line.subarray(r.first, r.first + r.n)));
    // ---- which cell of the old road lies where
    this.srcCell = new Uint8Array(cell).fill(255); this.srcBack = new Uint8Array(cell); this.fromCell = new Int16Array(cell).fill(-1); this.fromBack = new Uint8Array(cell); this.zone = new Int8Array(cell).fill(-1);
    m.roads.forEach((r, i) => {
      const R = this.roads[i]; for (let k = 0; k < r.count; k++) { this.srcCell[R.cell + k] = a.cell[r.cells + k]; this.srcBack[R.cell + k] = a.back[r.cells + k]; }
      for (let k = 0; k < r.count; k++) { const j = k ? k - 1 : R.closed ? r.count - 1 : -1; if (j < 0) continue; const c = R.cell + k, b = R.cell + j, on = this.srcCell[b] + (this.srcBack[b] ? -1 : 1); if (on !== this.srcCell[c] || this.srcBack[b] !== this.srcBack[c]) { this.fromCell[c] = clamp(on, 0, 166); this.fromBack[c] = this.srcBack[b]; } }
    });
    // ---- junctions: where the ends of the other roads lie on the ring
    const p: StagePoint = { s: 0, d: 0 }; for (const j of m.joins) for (const end of [0, 1] as const) {
      const road = this.roads[j.road], q = road.at + (end ? road.n : 0); this.newton(this.ring, this.px[q], this.py[q], end ? j.b : j.a, p); const J: Junction = { index: this.junctions.length, s: p.s, side: end ? j.sideB : j.sideA, road, end }; this.junctions.push(J);
      for (let c = Math.floor((p.s - ZONE) / CELL); c <= Math.floor((p.s + ZONE) / CELL); c++) this.zone[this.wrapCell(c)] = J.index; for (let c = 0; c * CELL < INTO; c++) this.zone[end ? road.cell + road.cells - 1 - c : road.cell + c] = J.index;
    }
    this.hash(); this.coarse(); this.oldSolids(); this.register(); this.solids.length = cell * SLOTS;
  }

  /** From the packs, in the browser and in Node: track.pack of the old road and map.pack. */
  static async of(track: Pack<TrackMeta>, map: Pack<MapMeta>): Promise<MapTrack> { const source = await Track.from(track), [ctrl, cell, back, line, land] = await Promise.all(['ctrl', 'cell', 'back', 'line', 'land'].map(k => map.get(k))); return new MapTrack(source, map, { ctrl, cell, back, line, land } as any); }

  override sample(s: number, out: CentrePoint = centrePoint()): CentrePoint {
    const r = this.roadOf(s); this.find1(r, s); const i = this.i, j = i + 1, u = this.u, w = 1 - u, h = this.ph[i] * w + this.ph[j] * u; out.s = s; out.x = this.px[i] * w + this.px[j] * u; out.y = this.py[i] * w + this.py[j] * u; out.z = this.pz[i] * w + this.pz[j] * u; out.heading = h; out.curvature = this.pk[i] * w + this.pk[j] * u; out.bank = this.pb[i] * w + this.pb[j] * u; out.lineD = this.pl[i] * w + this.pl[j] * u; out.lineV = 28; out.slope = (this.pz[j] - this.pz[i]) / DS;
    if (this.over) { out.x += sin(h) * this.over; out.y += cos(h) * this.over; out.curvature = 0; out.slope = 0; }
    this.old(s); const S = this.source, f = clamp(this.s1 / S.meta.ds, 0, S.EL.length - 1.001), k = Math.floor(f), v = f - k, a = this.d1 < 0 ? S.ER : S.EL, b = this.d1 < 0 ? S.EL : S.ER; out.edgeL = a[k] * (1 - v) + a[k + 1] * v; out.edgeR = b[k] * (1 - v) + b[k + 1] * v; out.open = S.OP[k] * (1 - v) + S.OP[k + 1] * v; return out;
  }
  /** The place on the old road that lies at s: s1 and which way it runs, d1 = ±1; the same for the one that is blended out there: s2, d2, w2 = how much of it is left. */
  s1 = 0; d1 = 1; s2 = 0; d2 = 1; w2 = 0;
  old(s: number) {
    const r = this.roadOf(s); let k = Math.floor((s - r.s0) / CELL), u = s - r.s0 - k * CELL; if (r.closed) k = this.wrapCell(k); else if (k < 0) { k = 0; u = 0; } else if (k >= r.cells) { k = r.cells - 1; u = CELL; } const c = r.cell + k, a = this.srcCell[c]; if (this.srcBack[c]) { this.s1 = (a + 1) * CELL - u; this.d1 = -1; } else { this.s1 = a * CELL + u; this.d1 = 1; }
    const b = this.fromCell[c]; if (b < 0) { this.w2 = 0; return; } this.w2 = 1 - step3(u / CELL); if (this.fromBack[c]) { this.s2 = (b + 1) * CELL - u; this.d2 = -1; } else { this.s2 = b * CELL + u; this.d2 = 1; }
  }

  // ---------------------------------------------------------------- places
  override toWorld(s: number, d: number, out: Vec3 = { x: 0, y: 0, z: 0 }): Vec3 { this.spot(s, d, out); out.z = this.height(s, d); return out; }
  private at2: StagePoint = { s: 0, d: 0 };
  /** After every step of the car: has it turned into another road, or come nearer to one across the land? In a run against the clock only the ring counts. */
  override choose(x: number, y: number, at: StagePoint): boolean {
    if (!this.all) return false; const r = this.roadOf(at.s), c = this.cellOf(at.s), p = this.at2; if (r.closed && (at.s < 0 || at.s >= r.length)) { at.s = this.wrap(at.s); return true; }
    if (c >= 0 && this.zone[c] >= 0) {
      const J = this.junctions[this.zone[c]], onRing = r.closed, e = onRing ? Math.max(0, Math.abs(at.d) - 2.5) : 0; if (onRing && (at.d * J.side <= 0 || e <= 1.2)) return false; if (onRing) this.newton(J.road, x, y, J.end ? J.road.s0 + J.road.length - Math.abs(at.d) : J.road.s0 + Math.abs(at.d), p); else this.newton(this.ring, x, y, J.s, p);
      const ringD = onRing ? at.d : p.d, otherD = onRing ? p.d : at.d, a = Math.max(0, Math.abs(ringD) - 2.5), b = Math.max(0, Math.abs(otherD) - 2.5), other = ringD * J.side > 0 && a > 1.2 && b < a; if (other === onRing) { at.s = p.s; at.d = p.d; return true; } return false;
    }
    if (Math.abs(at.d) < 25) return false; const s = this.nearest(x, y); if (Math.abs(this.wrap(at.s) - s) < 60) return false; this.newton(this.roadOf(s), x, y, s, p); if (Math.abs(p.d) < Math.abs(at.d) - 3) { at.s = p.s; at.d = p.d; return true; } return false;
  }

  /** samples of all roads in squares of 32 m, every fourth one */
  private hx = 0; private hy = 0; private hw = 0; private hh = 0; private hStart!: Int32Array; private hItems!: Int32Array;
  private hash() {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const list: number[] = []; for (const r of this.roads) for (let j = 0; j < r.n; j += 4) { const i = r.at + j; list.push(i); x0 = Math.min(x0, this.px[i]); x1 = Math.max(x1, this.px[i]); y0 = Math.min(y0, this.py[i]); y1 = Math.max(y1, this.py[i]); }
    this.hx = x0; this.hy = y0; this.hw = Math.floor((x1 - x0) / HASH) + 1; this.hh = Math.floor((y1 - y0) / HASH) + 1; const cell = (i: number) => Math.floor((this.py[i] - y0) / HASH) * this.hw + Math.floor((this.px[i] - x0) / HASH), st = this.hStart = new Int32Array(this.hw * this.hh + 1); for (const i of list) st[cell(i) + 1]++; for (let c = 1; c < st.length; c++) st[c] += st[c - 1]; const at = st.slice(), it = this.hItems = new Int32Array(list.length); for (const i of list) it[at[cell(i)]++] = i;
  }
  private rivals_ = new Map<number, Float64Array | null>();
  /** Places (x, y …) of other roads, or of other parts of the same one, that come near to a cell; null = it is alone, as nearly all are. */
  rivals(cell: number): Float64Array | null {
    let o = this.rivals_.get(cell); if (o !== undefined) return o; const r = this.roads[this.roadAt[cell]], k = cell - r.cell, m = r.at + k * PER + PER / 2, x = this.px[m], y = this.py[m], R = WIDE + 34, out: number[] = [];
    for (let v = Math.max(Math.floor((y - R - this.hy) / HASH), 0); v <= Math.min(Math.floor((y + R - this.hy) / HASH), this.hh - 1); v++) for (let u = Math.max(Math.floor((x - R - this.hx) / HASH), 0); u <= Math.min(Math.floor((x + R - this.hx) / HASH), this.hw - 1); u++) for (let q = this.hStart[v * this.hw + u]; q < this.hStart[v * this.hw + u + 1]; q++) {
      const i = this.hItems[q], dx = this.px[i] - x, dy = this.py[i] - y; if (dx * dx + dy * dy > R * R) continue; if (i >= r.at && i <= r.at + r.n) { let arc = Math.abs(i - m) * DS; if (r.closed) arc = Math.min(arc, r.length - arc); if (arc < 150) continue; } else if (this.roads.some(e => !e.closed && i >= e.at && i <= e.at + e.n && (i - e.at < 11 || e.at + e.n - i < 11))) continue;       // the first metres of a road lie on the ring
      out.push(this.px[i], this.py[i]);
    }
    o = out.length ? new Float64Array(out) : null; this.rivals_.set(cell, o); return o;
  }
  /** Square of the distance to the nearest of them. */
  static apart(o: Float64Array, x: number, y: number): number { let m = 1e18; for (let i = 0; i < o.length; i += 2) { const dx = o[i] - x, dy = o[i + 1] - y, e = dx * dx + dy * dy; if (e < m) m = e; } return m; }

  // ---------------------------------------------------------------- the ground
  private tap(a: Int16Array, g: { ds: number; d0: number; dd: number; unit: number; ns: number; nd: number }, s: number, d: number): number {
    const f = clamp(s / g.ds, 0, g.ns - 1.000001), i = Math.floor(f), u = f - i, e = clamp((d - g.d0) / g.dd, 0, g.nd - 1.000001), j = Math.floor(e), v = e - j, p = i * g.nd + j, q = p + g.nd; return ((a[p] * (1 - v) + a[p + 1] * v) * (1 - u) + (a[q] * (1 - v) + a[q + 1] * v) * u) * g.unit;
  }
  /** Bank of the old road, which is part of its heights. */
  private lean(s: number) { const B = this.source.B, f = clamp(s / this.source.meta.ds, 0, B.length - 1.001), i = Math.floor(f); return B[i] + (B[i + 1] - B[i]) * (f - i); }
  /** Height of the old road and of the land beside it over its middle, without its bank, at a place of it. */
  private small(s: number, d: number, a: number): number { const m = this.meta, b = this.lean(s) * d; if (a <= 3.4) return this.tap(this.road, m.road, s, d) + b; const l = this.tap(this.land, m.land, s, d) + b * (1 - step3((a - 4) / 5)); if (a >= 3.95) return l; const k = (a - 3.4) / .55; return (this.tap(this.road, m.road, s, d) + b) * (1 - k) + l * k; }
  /** Ground of one road alone. */
  private own(r: Road, s: number, d: number): number {
    this.find1(r, s); const i = this.i, u = this.u, z = this.pz[i] + (this.pz[i + 1] - this.pz[i]) * u, bank = this.pb[i] + (this.pb[i + 1] - this.pb[i]) * u, a = Math.abs(d); let t = 0, w = 0;
    if (a > LAND0) { const h = this.ph[i] + (this.ph[i + 1] - this.ph[i]) * u, q = sin(h), c = cos(h), o = this.over; t = this.land_(this.px[i] + (this.px[i + 1] - this.px[i]) * u + c * d + q * o, this.py[i] + (this.py[i + 1] - this.py[i]) * u - q * d + c * o); w = step3((a - LAND0) / (LAND1 - LAND0)); if (w >= 1) return t; }
    this.old(s); let h = this.small(this.s1, d * this.d1, a); if (this.w2 > 0) h += (this.small(this.s2, d * this.d2, a) - h) * this.w2; h += z - bank * d * (a <= 4 ? 1 : 1 - step3((a - 4) / 5)); return h + (t - h) * w;
  }

  /** Number of the junction whose surroundings a cell belongs to, −1 = none. */
  zoneOf(cell: number) { return this.zone[cell]; }
  /** Is there another road at this place near a junction? Its s and d are then in `other`. */
  beside(s: number, d: number): boolean {
    const c = this.cellOf(s), r = this.roadOf(s), z = c < 0 ? -1 : this.zone[c]; if (z < 0) return false; const J = this.junctions[z], q = this.xy, p = this.at3, L = this.ring.length; this.spot(s, d, q);
    if (r.closed) { if (d * J.side <= .5) return false; let ds = Math.abs(s - J.s); if (ds > L / 2) ds = Math.abs(ds - Math.round(ds / L) * L); if (ds >= ZONE) return false; this.newton(J.road, q.x, q.y, J.end ? J.road.s0 + J.road.length - Math.abs(d) : J.road.s0 + Math.abs(d), p); return true; }
    this.newton(this.ring, q.x, q.y, J.s, p); return true;
  }
  get other(): StagePoint { return this.at3; }
  /** By how much the things of a cell are turned against the old road, clockwise. */
  turnOf(cell: number, u = .5): number { const s = this.sOf(cell) + u * CELL; this.old(s); return this.heading(s) - this.source.heading(this.s1) + (this.srcBack[cell] ? Math.PI : 0); }
  /** s at the beginning of a cell. */
  sOf(cell: number): number { const r = this.roads[this.roadAt[cell]]; return r.s0 + (cell - r.cell) * CELL; }
  private at3: StagePoint = { s: 0, d: 0 }; private xy = { x: 0, y: 0 };
  /** Weights of the ring and of the other road at a junction, for a place seen from one of them; the other place is left in at3. */
  private wr = 1; private wo = 0;
  private meet(J: Junction, r: Road, s: number, d: number): boolean {
    const p = this.at3, q = this.xy, L = this.ring.length; let ds: number, rd: number, od: number; this.spot(s, d, q);
    if (r.closed) { if (d * J.side <= 2.2) return false; ds = Math.abs(s - J.s); if (ds > L / 2) ds = Math.abs(ds - Math.round(ds / L) * L); if (ds >= ZONE) return false; this.newton(J.road, q.x, q.y, J.end ? J.road.s0 + J.road.length - Math.abs(d) : J.road.s0 + Math.abs(d), p); rd = d; od = p.d; }
    else { this.newton(this.ring, q.x, q.y, J.s, p); rd = p.d; od = d; ds = Math.abs(p.s - J.s); }
    const a = Math.max(0, Math.abs(rd) - 2.6), b = Math.max(0, Math.abs(od) - 2.6), side = rd * J.side; this.wr = 1 / ((.2 + a) * (.2 + a) * (.2 + a)); this.wo = side <= 2.2 ? 0 : 1 / ((.2 + b) * (.2 + b) * (.2 + b)) * step3((side - 2.2) / 1.2) * step3((ZONE - ds) / 8); const n = 1 / (this.wr + this.wo); this.wr *= n; this.wo *= n; return true;
  }
  /** World height of the ground that carries a wheel. */
  override height(s: number, d: number): number {
    const r = this.roadOf(s), c = this.cellOf(s), z = c < 0 ? (s < r.s0 + r.length / 2 ? this.zone[r.cell] : this.zone[r.cell + r.cells - 1]) : this.zone[c]; if (z < 0 || !this.meet(this.junctions[z], r, s, d)) return this.own(r, s, d);
    const J = this.junctions[z], wr = this.wr, wo = this.wo, s2 = this.at3.s, d2 = this.at3.d, a = r.closed ? wr : wo, b = r.closed ? wo : wr; if (b < 1e-4) return this.own(r, s, d); const h = this.own(r.closed ? J.road : this.ring, s2, d2); return a < 1e-4 ? h : this.own(r, s, d) * a + h * b;
  }
  override normal(s: number, d: number, out: Vec3 = { x: 0, y: 0, z: 1 }, e = .09): Vec3 {
    this.find1(this.roadOf(s), s); const i = this.i, dh = this.ph[i + 1] - this.ph[i], h = this.ph[i] + dh * this.u, sn = sin(h), cs = cos(h), ga = (this.height(s + e, d) - this.height(s - e, d)) / (2 * e) / Math.max(1 - d * dh / DS, .25), gr = (this.height(s, d + e) - this.height(s, d - e)) / (2 * e), nx = -(ga * sn + gr * cs), ny = -(ga * cs - gr * sn), l = 1 / Math.sqrt(nx * nx + ny * ny + 1); out.x = nx * l; out.y = ny * l; out.z = l; return out;
  }

  private tap4(s: number, d: number, k: number, o: SurfacePoint) {
    const g = this.meta.surf, a = this.surf, f = clamp(s / g.ds, 0, g.ns - 1.000001), i = Math.floor(f), u = f - i, e = clamp((d - g.d0) / g.dd, 0, g.nd - 1.000001), j = Math.floor(e), v = e - j, p = 4 * (i * g.nd + j), q = p + 4 * g.nd, w0 = (1 - u) * (1 - v) * k / 255, w1 = (1 - u) * v * k / 255, w2 = u * (1 - v) * k / 255, w3 = u * v * k / 255;
    o.water += (a[p] * w0 + a[p + 4] * w1 + a[q] * w2 + a[q + 4] * w3) * g.waterUnit * 255; o.dirt += a[p + 1] * w0 + a[p + 5] * w1 + a[q + 1] * w2 + a[q + 5] * w3; o.soft += a[p + 2] * w0 + a[p + 6] * w1 + a[q + 2] * w2 + a[q + 6] * w3; o.patch += a[p + 3] * w0 + a[p + 7] * w1 + a[q + 3] * w2 + a[q + 7] * w3;
  }
  private surfaceOf(s: number, d: number, k: number, o: SurfacePoint) { this.old(s); const w = this.w2; this.tap4(this.s1, d * this.d1, k * (1 - w), o); if (w > 0) this.tap4(this.s2, d * this.d2, k * w, o); }
  override surface(s: number, d: number, out: SurfacePoint = surfacePoint()): SurfacePoint {
    out.water = out.dirt = out.soft = out.patch = 0; const r = this.roadOf(s), c = this.cellOf(s), z = c < 0 ? -1 : this.zone[c]; if (z < 0 || !this.meet(this.junctions[z], r, s, d)) { this.surfaceOf(s, d, 1, out); return out; }
    const a = r.closed ? this.wr : this.wo, b = r.closed ? this.wo : this.wr, s2 = this.at3.s, d2 = this.at3.d; if (a > 1e-3) this.surfaceOf(s, d, a, out); if (b > 1e-3) this.surfaceOf(s2, d2, b, out); return out;
  }

  // ---------------------------------------------------------------- things to hit: made for a cell when somebody comes near
  /** solids of the old road by cell: s, d, radius, top over the ground, type, number in its list */
  private oldBy: { s: number; d: number; r: number; up: number; type: number; index: number }[][] = [];
  private oldSolids() {
    const S = this.source, L = S.length, p: StagePoint = { s: 0, d: 0 }, info = this.meta.solidInfo; for (let i = 0; i < 167; i++) this.oldBy.push([]);
    for (const q of S.solids) { if (S.project(q.x, q.y, NaN, p).s < 0 || p.s >= 167 * CELL || p.s > L) continue; if (Math.abs(p.d) > WIDE) continue; const far = Math.abs(p.d) > 23, up = far ? TALL[q.type] ?? 1 : q.top - S.height(p.s, p.d); this.oldBy[Math.floor(p.s / CELL)].push({ s: p.s, d: p.d, r: q.r, up, type: info.findIndex(t => t.name === q.type), index: q.index }); this.big = Math.max(this.big, q.r); }
    for (const l of this.oldBy) l.sort((a, b) => Math.abs(a.d) - Math.abs(b.d));
  }
  private big = 0; private made = new Uint8Array(0); private bx = 0; private by = 0; private bw = 0; private bh = 0; private bStart!: Int32Array; private bItems!: Int32Array; private lists: (Solid[] | undefined)[] = []; private full!: Uint8Array;
  /** Which cells reach into which square of 24 m. */
  private register() {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < this.px.length; i += 8) { x0 = Math.min(x0, this.px[i]); x1 = Math.max(x1, this.px[i]); y0 = Math.min(y0, this.py[i]); y1 = Math.max(y1, this.py[i]); } const M = WIDE + 8; this.bx = x0 - M; this.by = y0 - M; this.bw = Math.floor((x1 - x0 + 2 * M) / BUCKET) + 1; this.bh = Math.floor((y1 - y0 + 2 * M) / BUCKET) + 1; this.made = new Uint8Array(this.cells); this.full = new Uint8Array(this.bw * this.bh);
    const each = (f: (bucket: number, cell: number) => void) => { for (const r of this.roads) for (let k = 0; k < r.cells; k++) { let a0 = 1e9, b0 = 1e9, a1 = -1e9, b1 = -1e9; for (const j of [0, PER]) { const i = r.at + k * PER + j, c = cos(this.ph[i]) * WIDE, q = sin(this.ph[i]) * WIDE; for (const e of [-1, 1]) { const x = this.px[i] + c * e, y = this.py[i] - q * e; a0 = Math.min(a0, x); a1 = Math.max(a1, x); b0 = Math.min(b0, y); b1 = Math.max(b1, y); } } for (let v = Math.floor((b0 - this.by) / BUCKET); v <= Math.floor((b1 - this.by) / BUCKET); v++) for (let u = Math.floor((a0 - this.bx) / BUCKET); u <= Math.floor((a1 - this.bx) / BUCKET); u++) f(v * this.bw + u, r.cell + k); } };
    const st = this.bStart = new Int32Array(this.bw * this.bh + 1); each(b => { st[b + 1]++; }); for (let i = 1; i < st.length; i++) st[i] += st[i - 1]; const at = st.slice(); this.bItems = new Int32Array(st[st.length - 1]); each((b, c) => { this.bItems[at[b]++] = c; });
  }
  /** What stands in a cell; src = number in the list of the old road, put = put up by the map. */
  solidsOf(cell: number): MapSolid[] { if (!this.made[cell]) this.build(cell); return this.byCell.get(cell) ?? []; }
  private byCell = new Map<number, MapSolid[]>();
  private stand(s: MapSolid) { this.solids[s.index] = s; const c = Math.floor(s.index / SLOTS); let q = this.byCell.get(c); if (!q) this.byCell.set(c, q = []); q.push(s); const b = Math.floor((s.y - this.by) / BUCKET) * this.bw + Math.floor((s.x - this.bx) / BUCKET); (this.lists[b] ??= []).push(s); }
  /** Things of the old road that do not fit to another one: boards belong to their bend, signs to their place. */
  private static own_ = new Set(['board', 'sign']);
  /** Everything of a cell that a car can hit. */
  private build(cell: number) {
    this.made[cell] = 1; const c = this.srcCell[cell]; if (c === 255) return; const r = this.roads[this.roadAt[cell]], back = this.srcBack[cell], first = r.s0 + (cell - r.cell) * CELL, info = this.meta.solidInfo, q = { x: 0, y: 0 }, foreign = this.rivals(cell), same = r.closed && cell < this.map.old; let i = 0;
    for (const o of this.oldBy[c]) {
      if (i >= SIGNS) break; const t = info[o.type]; if (!same && MapTrack.own_.has(t.name)) continue; const s = first + (back ? (c + 1) * CELL - o.s : o.s - c * CELL), d = back ? -o.d : o.d; if (d * this.curvature(s) > .8) continue; this.spot(s, d, q); if (foreign && !this.mine(foreign, q.x, q.y, d, o.r)) continue;
      this.stand({ index: cell * SLOTS + i++, x: q.x, y: q.y, r: o.r, top: this.height(s, d) + o.up, type: t.name, kind: t.kind, mass: t.mass, src: o.index });
    }
    for (const p of this.puts(cell)) { const t = info.find(e => e.name === p.type); if (!t) continue; this.spot(p.s, p.d, q); this.stand({ index: cell * SLOTS + SIGNS + p.slot, x: q.x, y: q.y, r: PUT_SIZE[p.type]?.[0] ?? .05, top: this.height(p.s, p.d) + (PUT_SIZE[p.type]?.[1] ?? 1.5), type: t.name, kind: t.kind, mass: t.mass, src: -1, put: p }); }
  }
  /** Does a place at the distance d from its road belong to it, and is it clear of the other ones? */
  mine(others: Float64Array, x: number, y: number, d: number, r = 0): boolean { const e = MapTrack.apart(others, x, y); return d * d <= e + .05 && e > (CLEAR + r) * (CLEAR + r); }

  override solidsNear(x: number, y: number, r: number, out: Solid[] = []): Solid[] {
    out.length = 0; const R = r + this.big, u0 = Math.max(Math.floor((x - R - this.bx) / BUCKET), 0), u1 = Math.min(Math.floor((x + R - this.bx) / BUCKET), this.bw - 1), v0 = Math.max(Math.floor((y - R - this.by) / BUCKET), 0), v1 = Math.min(Math.floor((y + R - this.by) / BUCKET), this.bh - 1);
    for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) { const b = v * this.bw + u; if (!this.full[b]) { this.full[b] = 1; for (let k = this.bStart[b]; k < this.bStart[b + 1]; k++) if (!this.made[this.bItems[k]]) this.build(this.bItems[k]); } const l = this.lists[b]; if (l) for (let i = 0; i < l.length; i++) { const q = l[i], dx = q.x - x, dy = q.y - y, e = r + q.r; if (dx * dx + dy * dy < e * e) out.push(q); } }
    return out;
  }

  // ---------------------------------------------------------------- what the map puts up
  private bendsOf: Put[][] | null = null;
  /** Boards and signs of a cell. */
  puts(cell: number): Put[] { this.bendsOf ??= this.plan(); return this.bendsOf[cell] ?? NOTHING; }
  /** Arrow boards on the outside of the tight bends, a sign before them, signs where roads meet, the boards of the clock. */
  private plan(): Put[][] {
    const out: Put[][] = [], put = (s: number, d: number, type: string, kind: string, yaw: number) => { s = this.wrap(s); const c = this.cellOf(s); if (c < 0 || (c < this.map.old && type === 'board')) return; const l = out[c] ??= []; if (l.length < SLOTS - SIGNS) l.push({ slot: l.length, type, kind, s, d, yaw }); };
    for (const r of this.roads) for (let j = 0; j < r.n;) {
      const k = this.pk[r.at + j]; if (Math.abs(k) < 1 / 105) { j++; continue; } const side = Math.sign(k); let e = j, top = j; while (e < r.n && this.pk[r.at + e] * side > 1 / 140) { if (this.pk[r.at + e] * side > this.pk[r.at + top] * side) top = e; e++; } const tight = Math.abs(this.pk[r.at + top]), turnBy = Math.abs(this.ph[r.at + e] - this.ph[r.at + j]), s0 = r.s0 + j * DS, s1 = r.s0 + e * DS;
      if (tight > 1 / 78 && turnBy > .5) { const n = tight > 1 / 58 ? 3 : 2, mid = s0 + (s1 - s0) * .45, gap = clamp((s1 - s0) * .22, 5, 11); for (let q = 0; q < n; q++) { const s = mid + (q - (n - 1) / 2) * gap; put(s, -side * 4.3, 'board', side > 0 ? 'right' : 'left', this.heading(s - 14) + Math.PI); } if (s0 - r.s0 > 90 || r.closed) put(s0 - 58, 3.6, 'sign', 'bend', this.heading(s0 - 58) + Math.PI); }
      j = Math.max(e, j + 1);
    }
    // the boards of the clock stand as far from the end of the stage as they did on the old road; those of the start are still there
    for (const [kind, before, ds] of [['ahead', 202, [3.3, -3.3]], ['finish', 104, [3.3, -3.3]], ['stop', .6, [3.3]]] as [string, number, number[]][]) for (const d of ds) put(this.ring.length - before, d, 'sign', kind, this.heading(this.ring.length - before) + Math.PI);
    for (const J of this.junctions) { const s = J.end ? J.road.s0 + J.road.length - 11 : J.road.s0 + 11, h = this.heading(s) + (J.end ? 0 : Math.PI); put(s, J.end ? 3.5 : -3.5, 'sign', 'pass', h + Math.PI); }
    return out;
  }

  // ---------------------------------------------------------------- weather
  override within(s: number): number { return s; }
  /** The weather of the film runs once along the stage; in the free drive it goes to and fro, so that it never jumps. */
  override filmAt(s: number): number {
    const L = this.ring.length, r = this.roadOf(s), ring = (x: number) => { const f = x / L - Math.floor(x / L); return this.all ? 1 - Math.abs(2 * f - 1) : clamp(x / L, 0, 1); }; if (r.closed) return ring(s) * 1604;
    const [a, b] = this.junctions.filter(j => j.road === r).sort((p, q) => p.end - q.end), t = clamp((s - r.s0) / r.length, 0, 1); return (ring(a.s) * (1 - t) + ring(b.s) * t) * 1604;
  }
}
const NOTHING: Put[] = [];
/** Radius and height of what the map puts up. */
const PUT_SIZE: Record<string, [number, number]> = { board: [.05, 1.18], sign: [.05, 2.2] };
