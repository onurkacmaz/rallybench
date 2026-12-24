/** Road and land of a map: the same surfaces as on the road of the film (ground.ts), out of pieces that come and go with the camera (stream.ts). */
import type { Loader } from '../core/loader';
import { bufferOf } from '../core/gpu';
import { FINE, LAND_BYTES, LAND_D, LAND_ROWS, ROAD_BYTES, ROWS, COLS, TILE_N, type LandLump, type RoadLump } from '../world/make/maker';
import type { Kind as PieceKind } from '../world/make/worker';
import { Ground, inView, List, PLANES_AT, type TexInfo } from './ground';
import type { Renderer } from './renderer';
import type { WorldView } from './parts';
import { Heap, type Consumer, type Stream } from './stream';

/** Room for so many pieces of each kind. */
const FINES = 72, ROADS = 640, LANDS = 640, TILES = 260, WATER = 260000;
const FULL = ROWS * COLS, STRIP = 2 * LAND_D.length * (LAND_ROWS + 2), SQUARE = TILE_N * TILE_N + 4 * TILE_N;
/** Metres to which the levels of detail of a strip of land are used. */
const STRIP_LOD = [44, 125];
interface Span { first: number; count: number }
interface RoadSlot { slot: number; fine: boolean; x: number; y: number; z: number; r: number }
interface LandSlot { slot: number; base: number; tile: number[] | null; lo: number[]; hi: number[]; water: number; wet: number; x: number; y: number; z: number; r: number }

export class MapGround extends Ground implements Consumer {
  private roadTable!: GPUBuffer; private landTable!: GPUBuffer; private slots: Record<'fine' | 'road' | 'land' | 'tile', number[]> = { fine: [], road: [], land: [], tile: [] }; private roadsAt = new Map<string, RoadSlot>(); private landsAt = new Map<string, LandSlot>(); private pool = new Heap(WATER); private roadLods: (Span & { until: number })[] = []; private strip: Span[] = []; private square!: Span; private few = 0;
  /** pieces that found no room, for tests */ lost = 0;

  constructor(R: Renderer, private stream: Stream) { super(R); }

  override async load(loader: Loader) {
    const d = this.R.gpu.device, U = GPUBufferUsage, C = this.stream.coarse, tex = await loader.json<Record<string, TexInfo>>('stage/tex.json'), road = await loader.pack<{ lods: { first: number; count: number; until: number }[] }>('stage/road.pack').catch(() => null); if (!road) throw new Error('no road'); const all = await road.get<Uint16Array>('ib'), lods = road.meta.lods; this.few = C.length;
    // ---- triangles of the road: the finer levels over the full grid, the coarser ones over their few vertices
    const small = new Map<number, number>(); C.forEach((v, i) => small.set(v, i)); const ix = new Uint16Array(lods.reduce((n, l) => n + l.count, 0)); let at = 0; lods.forEach((l, k) => { this.roadLods.push({ first: at, count: l.count, until: l.until }); for (let i = 0; i < l.count; i++) { const v = all[l.first + i]; ix[at++] = k < FINE ? v : small.get(v)!; } });
    // ---- of the strips beside the road, in three levels, and of the squares
    const land: number[] = [], N = LAND_D.length, M = LAND_ROWS, cols = [Array.from({ length: N }, (_, i) => i), [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 19, 20], [0, 4, 9, 14, 18, 19, 20]], step = [1, 4, 12];
    for (let l = 0; l < 3; l++) { const first = land.length, J = cols[l]; for (const side of [0, 1]) { const base = side * N * (M + 2), quad = (a: number, b: number, c: number, e: number) => { if (side) land.push(a, b, c, b, e, c); else land.push(a, c, b, b, c, e); }; for (let j = 0; j + 1 < J.length; j++) { for (let q = 0; q < M - 1; q += step[l]) quad(base + q * N + J[j], base + q * N + J[j + 1], base + (q + step[l]) * N + J[j], base + (q + step[l]) * N + J[j + 1]); quad(base + M * N + J[j], base + M * N + J[j + 1], base + J[j], base + J[j + 1]); quad(base + (M - 1) * N + J[j], base + (M - 1) * N + J[j + 1], base + (M + 1) * N + J[j], base + (M + 1) * N + J[j + 1]); } } this.strip.push({ first, count: land.length - first }); }
    { const first = land.length, K = TILE_N; for (let b = 0; b < K - 1; b++) for (let a = 0; a < K - 1; a++) { const i = b * K + a; land.push(i, i + 1, i + K, i + 1, i + K + 1, i + K); } for (let e = 0; e < 4; e++) for (let a = 0; a < K - 1; a++) { const at = (k: number) => e === 0 ? k : e === 1 ? (K - 1) * K + k : e === 2 ? k * K : k * K + K - 1, s = K * K + e * K, p = at(a), q = at(a + 1), u = s + a, w = s + a + 1; land.push(p, u, q, q, u, w, p, q, u, q, w, u); } this.square = { first, count: land.length - first }; }
    const water = new Uint32Array(6000); for (let i = 0; i < water.length; i++) water[i] = i; const vertex = (size: number, label: string) => d.createBuffer({ size, usage: U.VERTEX | U.COPY_DST, label });
    this.vb = { road: vertex((FINES * FULL + ROADS * this.few) * ROAD_BYTES, 'road vertices'), land: vertex((LANDS * STRIP + TILES * SQUARE) * LAND_BYTES, 'land vertices'), water: vertex(WATER * 24, 'ditch vertices') }; this.ib = { road: bufferOf(d, ix, U.INDEX, 'road indices'), land: bufferOf(d, new Uint32Array(land), U.INDEX, 'land indices'), water: bufferOf(d, water, U.INDEX, 'ditch indices') };
    this.roadTable = d.createBuffer({ size: (FINES + ROADS) * 32, usage: U.STORAGE | U.COPY_DST, label: 'road chunks' }); this.landTable = d.createBuffer({ size: (LANDS + TILES) * 80, usage: U.STORAGE | U.COPY_DST, label: 'land chunks' }); const range = (n: number) => Array.from({ length: n }, (_, i) => n - 1 - i); this.slots = { fine: range(FINES), road: range(ROADS), land: range(LANDS), tile: range(TILES) };
    await this.finish(loader, tex, this.roadTable, this.landTable); this.stream.serve(['fine', 'road', 'land', 'tile'] as PieceKind[], this);
  }

  // ---------------------------------------------------------------- pieces come and go
  put(key: string, n: number[], o: any) {
    const q = this.R.gpu.queue, kind = key.slice(0, key.indexOf(' ')) as 'fine' | 'road' | 'land' | 'tile', slot = this.slots[kind].pop(); if (slot === undefined) { this.lost++; return; }
    if (kind === 'fine' || kind === 'road') { const r = o as RoadLump, fine = kind === 'fine'; q.writeBuffer(this.vb.road, (fine ? slot * FULL : FINES * FULL + slot * this.few) * ROAD_BYTES, r.vb as BufferSource); q.writeBuffer(this.roadTable, (fine ? slot : FINES + slot) * 32, new Float32Array([r.x, r.y, r.z, r.s0, r.s1, r.r, 1, 0])); this.roadsAt.set(key, { slot, fine, x: r.x, y: r.y, z: r.z, r: r.r }); return; }
    const l = o as LandLump, tile = kind === 'tile', id = tile ? LANDS + slot : slot, base = tile ? LANDS * STRIP + slot * SQUARE : slot * STRIP; q.writeBuffer(this.vb.land, base * LAND_BYTES, l.vb as BufferSource); q.writeBuffer(this.landTable, id * 80, new Float32Array([l.x, l.y, l.z, l.scale, ...l.lo, ...l.hi, 0, 0, 0, 0, 0, 0, l.s0, l.s1, tile ? 2 : 0, 0]));
    let water = -1, wet = 0; if (l.water) { wet = l.water.length / 6; water = this.pool.take(wet); if (water >= 0) q.writeBuffer(this.vb.water, water * 24, l.water as BufferSource); else wet = 0; } this.landsAt.set(key, { slot, base, tile: tile ? n : null, lo: l.lo, hi: l.hi, water, wet, x: l.x, y: l.y, z: l.z, r: l.r });
  }
  drop(key: string) {
    const kind = key.slice(0, key.indexOf(' ')) as 'fine' | 'road' | 'land' | 'tile', r = this.roadsAt.get(key), l = this.landsAt.get(key); if (r) { this.slots[kind].push(r.slot); this.roadsAt.delete(key); } if (l) { this.slots[kind].push(l.slot); if (l.water >= 0) this.pool.give(l.water); this.landsAt.delete(key); }
  }

  // ---------------------------------------------------------------- what a view shows
  override cull(_: GPUCommandEncoder, v: WorldView) {
    if (!this.ready) return; let L = this.lists.get(v); if (!L) this.lists.set(v, L = { road: new List(), land: new List(), water: new List() }); const { road, land, water } = L, main = v.target === 'main', f = v.data.f, cx = v.data.pos[0], cy = v.data.pos[1], cz = v.data.pos[2], coarse = main ? 0 : 1; let tris = 0; road.n = land.n = water.n = 0; const scale = (f[83] || 1) * (main ? Math.min(1, Math.max(f[75] / .65, .15)) : 1);
    if (this.show.road) for (const [key, q] of this.roadsAt) {
      const x = q.x - cx, y = q.y - cy, z = q.z - cz, dist = Math.max(0, Math.sqrt(x * x + y * y + z * z) - q.r); let k = 0; while (k < this.roadLods.length - 1 && dist * scale > this.roadLods[k].until) k++; k = Math.min(this.roadLods.length - 1, k + coarse);
      // every cell exists twice when it is near: the fine one is drawn while it is needed and there, the other one else
      const n = key.slice(key.indexOf(' ')), wants = k < FINE; if (q.fine !== wants) { if (q.fine || this.roadsAt.has('fine' + n)) continue; k = Math.max(k, FINE); } if (dist > v.far || !inView(f, x, y, z, q.r)) continue; const l = this.roadLods[k]; road.add(l.first, l.count, q.fine ? q.slot * FULL : FINES * FULL + q.slot * this.few, q.fine ? q.slot : FINES + q.slot, dist); tris += l.count / 3;
    }
    if (this.show.land) {
      const ex = this.R.main.data.pos[0], ey = this.R.main.data.pos[1], S = this.stream; for (const q of this.landsAt.values()) {
        const lo = q.lo, hi = q.hi, lx = lo[0] - cx, ly = lo[1] - cy, lz = lo[2] - cz, hx = hi[0] - cx, hy = hi[1] - cy, hz = hi[2] - cz; let out = false; for (let p = PLANES_AT; p < PLANES_AT + 20 && !out; p += 4) out = (f[p] > 0 ? hx : lx) * f[p] + (f[p + 1] > 0 ? hy : ly) * f[p + 1] + (f[p + 2] > 0 ? hz : lz) * f[p + 2] + f[p + 3] < 0; if (out) continue; const x = Math.max(lx, -hx, 0), y = Math.max(ly, -hy, 0), z = Math.max(lz, -hz, 0), dist = Math.sqrt(x * x + y * y + z * z);
        if (q.tile) { if (dist > Math.max(v.far, main ? S.far : 0)) continue; const [k, i, j] = q.tile; if (S.split(k, i, j, ex, ey) || (k < 2 && !this.whole(k, i, j, ex, ey))) continue; land.add(this.square.first, this.square.count, q.base, LANDS + q.slot, dist); tris += this.square.count / 3; continue; }
        if (dist > v.far) continue; const l = this.strip[Math.min(2, (dist * scale > STRIP_LOD[1] ? 2 : dist * scale > STRIP_LOD[0] ? 1 : 0) + coarse)]; land.add(l.first, l.count, q.base, q.slot, dist); tris += l.count / 3; if (q.wet && main && this.show.water && dist < 260) { water.add(0, q.wet, q.water, 0, 0); tris += q.wet / 3; }
      } land.sort();
    }
    if (main) this.triangles = tris;
  }
  /** Is this square drawn, or still the larger one around it? */
  private whole(k: number, i: number, j: number, x: number, y: number): boolean { const S = this.stream, a = Math.floor(i / 4), b = Math.floor(j / 4); return S.split(k + 1, a, b, x, y) && (k === 1 || this.whole(k + 1, a, b, x, y)); }
}
