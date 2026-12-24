/** Posts, fences, signs and timber along the roads of a map: the same shader and the same flight as in props.ts, out of pieces that come and go with the camera (stream.ts). */
import type { Loader } from '../core/loader';
import type { PropLump } from '../world/make/maker';
import type { WorldView } from './parts';
import type { Renderer } from './renderer';
import { PIECE, Props, ROW, type Draw, type Piece } from './props';
import { Heap, type Consumer, type Stream } from './stream';

/** Room for vertices, triangles and lumps; a vertex has ten bits for its piece. */
const VERTS = 260000, INDICES = 700000, LUMPS = 512, ROWS = 1022;
interface Lump { node: number; vert: number; index: number; row: number; rows: number; lo: number[]; size: number[]; draws: Draw[]; loose: boolean; solids: number[] }

export class MapProps extends Props implements Consumer {
  private verts = new Heap(VERTS); private indices = new Heap(INDICES); private poseRows = new Heap(ROWS); private free: number[] = Array.from({ length: LUMPS }, (_, i) => LUMPS - 1 - i); private lumps = new Map<string, Lump>(); private nodes!: GPUBuffer; private types: string[] = [];
  /** solid → its piece and the rows in which it stands: a post of a fence stands in two cells when its wire reaches over */ private known = new Map<number, { piece: Piece; rows: number[]; lump: Lump }>();

  constructor(R: Renderer, private stream: Stream) { super(R); }

  override async load(loader: Loader) {
    const d = this.R.gpu.device, U = GPUBufferUsage, [p, images] = await Promise.all([loader.pack<{ pieceTypes: string[] } & Record<string, any>>('stage/props.pack'), this.images(loader)]); this.meta = p.meta as any; this.types = p.meta.pieceTypes; const buf = (size: number, usage: number, label: string) => d.createBuffer({ size, usage: usage | U.COPY_DST, label });
    this.vb = buf(VERTS * 20, U.VERTEX, 'props vertices'); this.at = buf(VERTS * 8, U.VERTEX, 'props places'); this.ib = buf(INDICES * 4, U.INDEX, 'props indices'); this.nodes = buf(LUMPS * 32, U.STORAGE, 'props nodes'); this.poses = new Float32Array((ROWS + 2) * ROW); this.poseBuf = buf(this.poses.byteLength, U.STORAGE, 'props poses'); await this.finish(images, this.nodes); this.stream.serve(['props'], this);
  }

  put(key: string, n: number[], o: PropLump) {
    const count = o.vb.byteLength / 20, k = o.pieces.length / PIECE, q = this.R.gpu.queue, node = this.free.pop(); if (node === undefined) return; const vert = this.verts.take(count), index = this.indices.take(o.ib.length), row = k ? this.poseRows.take(k + 1) : -1;
    if (vert < 0 || index < 0 || (k && row < 0)) { if (vert >= 0) this.verts.give(vert); if (index >= 0) this.indices.give(index); if (row >= 0) this.poseRows.give(row); this.free.push(node); return; }
    // the numbers of the pieces count from the row of this lump on
    if (k) { const u = new Uint16Array(o.vb.buffer, o.vb.byteOffset, count * 10); for (let i = 0; i < count; i++) { const w = u[i * 10 + 3]; if (w >> 6) u[i * 10 + 3] = w + (row << 6); } }
    q.writeBuffer(this.vb, vert * 20, o.vb as BufferSource); q.writeBuffer(this.at, vert * 8, o.wh as BufferSource); q.writeBuffer(this.ib, index * 4, o.ib as BufferSource); q.writeBuffer(this.nodes, node * 32, new Float32Array([...o.lo, this.stream.track.sOf(n[0]), ...o.size, 0]));
    const l: Lump = { node, vert, index, row, rows: k, lo: o.lo, size: o.size, loose: false, solids: [], draws: o.draws.map(e => ({ kind: e.kind as Draw['kind'], lod: e.lod, first: index + e.first, count: e.count, node, base: vert })) }; this.lumps.set(key, l);
    for (let i = 0; i < k; i++) {
      const e = o.pieces.subarray(i * PIECE, (i + 1) * PIECE), solid = Math.round(e[3]), top = Array.from(e.subarray(6, 9)), piece: Piece = { solid, type: this.types[e[4]] ?? '', x: e[0], y: e[1], z: e[2], height: Math.hypot(top[0], top[1], top[2]), half: e[5], top, side: Array.from(e.subarray(9, 12)) }; let w = this.known.get(solid); if (!w) this.known.set(solid, w = { piece, rows: [], lump: l }); w.rows.push(row + i); l.solids.push(solid); this.rest(piece, row + i);
      // it has been knocked over while its cell was not in the picture
      const t = this.thrown.get(solid); if (t) { t.flight.at(1e3, this.lying); this.setPiece(solid, this.lying); }
    }
  }
  private lying = new Float32Array(16);
  private rest(p: Piece, i: number) { this.poses.set([p.x, p.y, p.z, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], i * ROW); this.from = Math.min(this.from, i); this.to = Math.max(this.to, i); }
  drop(key: string) {
    const l = this.lumps.get(key); if (!l) return; this.lumps.delete(key); this.verts.give(l.vert); this.indices.give(l.index); this.free.push(l.node); if (l.rows) { this.poseRows.give(l.row); for (const s of l.solids) { const w = this.known.get(s); if (!w) continue; w.rows = w.rows.filter(r => r < l.row || r >= l.row + l.rows); if (!w.rows.length) this.known.delete(s); } }
  }

  override setPiece(solid: number, m: ArrayLike<number> | null) {
    const w = this.known.get(solid); if (!w) return; const p = w.piece; if (m) w.lump.loose = true; for (const i of w.rows) { if (!m) { this.rest(p, i); continue; } this.poses.set([p.x, p.y, p.z, 1, m[0], m[4], m[8], m[12] - p.x, m[1], m[5], m[9], m[13] - p.y, m[2], m[6], m[10], m[14] - p.z], i * ROW); this.from = Math.min(this.from, i); this.to = Math.max(this.to, i); }
  }
  override piece(solid: number): Piece | undefined { return this.known.get(solid)?.piece; }
  override reset() { for (const s of this.thrown.keys()) this.setPiece(s, null); for (const l of this.lumps.values()) l.loose = false; super.reset(); }

  override cull(_: GPUCommandEncoder, v: WorldView) {
    if (!this.ready) return; let L = this.lists.get(v); if (!L) this.lists.set(v, L = []); L.length = 0; const f = v.data.f, at = v.data.pos, cx = at[0], cy = at[1], cz = at[2], main = v.target === 'main', scale = f[91] || 1, m = this.meta, P = 92; let tris = 0;
    for (const n of this.lumps.values()) {
      const g = n.loose ? 40 : 0, lx = n.lo[0] - cx - g, ly = n.lo[1] - cy - g, lz = n.lo[2] - cz - g * .2, hx = lx + n.size[0] + 2 * g, hy = ly + n.size[1] + 2 * g, hz = lz + n.size[2] + g * .4; let out = false; for (let q = P; q < P + 20; q += 4) if ((f[q] > 0 ? hx : lx) * f[q] + (f[q + 1] > 0 ? hy : ly) * f[q + 1] + (f[q + 2] > 0 ? hz : lz) * f[q + 2] + f[q + 3] < 0) { out = true; break; } if (out) continue;
      const x = Math.max(lx, -hx, 0), y = Math.max(ly, -hy, 0), z = Math.max(lz, -hz, 0), dist = Math.sqrt(x * x + y * y + z * z); if (dist > v.far) continue; const lod = !main || dist * scale > m.lodDistance ? 1 : 0; for (const draw of n.draws) { if (draw.lod !== lod || (draw.kind === 'wire' && (!main || dist > (m.wireDistance ?? 45)))) continue; L.push(draw); tris += draw.count / 3; }
    }
    if (main) this.triangles = tris;
  }
}
