/** What of a map is there around the camera: asks the workers for pieces that are missing, hands them to the parts of the picture, throws away what lies behind. A piece is known by its key; its consumer keeps it until drop(). */
import type { Files } from '../app/files';
import { CELL, MapTrack } from '../world/map';
import { BANDS, TILE } from '../world/make/maker';
import type { Job, Kind, OpenMap } from '../world/make/worker';

export interface Consumer { put(key: string, n: number[], o: any): void; drop(key: string): void }
/** Room for pieces of different length in one buffer of the graphics card: first gap that is large enough. */
export class Heap {
  private free: [number, number][]; private used = new Map<number, number>();
  constructor(readonly size: number) { this.free = [[0, size]]; }
  take(n: number): number { for (let i = 0; i < this.free.length; i++) { const g = this.free[i]; if (g[1] < n) continue; const at = g[0]; this.used.set(at, n); if (g[1] === n) this.free.splice(i, 1); else { g[0] += n; g[1] -= n; } return at; } return -1; }
  give(at: number) { const n = this.used.get(at); if (n === undefined) return; this.used.delete(at); let i = this.free.findIndex(g => g[0] > at); if (i < 0) i = this.free.length; this.free.splice(i, 0, [at, n]); const b = this.free[i + 1]; if (b && at + n === b[0]) { this.free[i][1] += b[1]; this.free.splice(i + 1, 1); } const a = this.free[i - 1]; if (a && a[0] + a[1] === at) { a[1] += this.free[i][1]; this.free.splice(i, 1); } }
}

/** Metres to which a kind of piece is wanted, and by how much more it is kept. */
const KEEP = 26, FINE = 116, PROPS = 330;
/** A square of the land is cut into sixteen smaller ones when the camera is nearer than this. */
const SPLIT = [0, 88, 400];
/** pieces on their way at the same time, per worker */
const BUSY = 5;
interface Want { key: string; kind: Kind; n: number[]; at: number }

export class Stream {
  readonly there = new Map<string, Kind>(); private asked = new Map<string, number>(); private wants: Want[] = []; private wanted = new Set<string>(); private workers: { w: Worker; busy: number }[] = []; private who = new Map<Kind, Consumer>(); private cx: Float32Array; private cy: Float32Array; private lx = 1e9; private ly = 1e9; private due = 0; /** first word of the workers: how open the sky is, and the vertices of the coarse road */ open!: OpenMap; coarse!: Uint16Array; broken = '';
  /** how far roads and land are drawn beside a wood, and on open land */ readonly reach: number; readonly far: number;

  constructor(readonly track: MapTrack) {
    const T = track, moor = T.meta.place === 'vidda'; this.reach = moor ? 820 : 440; this.far = moor ? 2600 : 900; this.cx = new Float32Array(T.cells).fill(1e9); this.cy = new Float32Array(T.cells).fill(1e9); const p = { x: 0, y: 0 };
    for (const r of T.roads) for (let c = r.cell; c < r.cell + r.cells; c++) { T.spot(T.sOf(c) + CELL / 2, 0, p); this.cx[c] = p.x; this.cy[c] = p.y; }
  }
  /** Every kind has one part of the picture that takes its pieces. Nothing is made before that part is there: it would be handed to nobody and still count as delivered. */
  serve(kinds: Kind[], c: Consumer) { for (const k of kinds) this.who.set(k, c); this.next(); }

  /** Starts the workers. far = how far away every shape of the scatter file is drawn. */
  async start(files: Files, far: number[]) {
    const m = this.track.map, one = async (k: string, path: string) => [k, await files.bytes(path)] as const, packs = Object.fromEntries(await Promise.all([one('track', 'stage/track.pack'), one('map', `maps/${m.place}/map.pack`), one('verge', `maps/${m.place}/verge.pack`), one('road', 'stage/road.pack'), one('scatter', 'stage/scatter.pack'), one('props', 'stage/props.pack'), one('light', 'stage/light.pack')])), n = Math.min(2, Math.max(1, (navigator.hardwareConcurrency ?? 4) - 2));
    await Promise.all(Array.from({ length: n }, (_, i) => new Promise<void>((ok, no) => {
      const w = new Worker(new URL('../world/make/worker.ts', import.meta.url), { type: 'module' }), it = { w, busy: 0 }; this.workers.push(it); w.onerror = e => no(new Error(e.message || 'the worker does not start'));
      w.onmessage = e => { const q = e.data; if (q.type === 'ready') { if (q.open) this.open = q.open; this.coarse = q.coarse; ok(); } else if (q.type === 'made') { it.busy--; this.asked.delete(q.key); this.arrived(q.key, q.o); } else { this.broken = q.why; it.busy = 0; console.error('a piece of the map was not made:', q.why); no(new Error(q.why)); } }; w.postMessage({ type: 'open', packs, far, first: i === 0 });
    })));
  }
  stop() { for (const q of this.workers) q.w.terminate(); this.workers.length = 0; }

  private arrived(key: string, o: any) { const q = this.wants.find(x => x.key === key); if (!q || this.there.has(key)) return; this.there.set(key, q.kind); if (o) this.who.get(q.kind)?.put(key, q.n, o); this.next(); }

  /** Once per picture: x, y = where the camera is. */
  update(x: number, y: number, now: number) {
    if (Math.hypot(x - this.lx, y - this.ly) > 4 || now > this.due) { this.lx = x; this.ly = y; this.due = now + 600; this.plan(x, y); } this.next();
  }

  private plan(x: number, y: number) {
    const T = this.track, list: Want[] = [], want = (kind: Kind, n: number[], d: number, far: number, first = 0) => { const key = `${kind} ${n.join(' ')}`; if (d < far || (d < far + KEEP && this.there.has(key))) list.push({ key, kind, n, at: d + first }); }, R = this.reach;
    for (let c = 0; c < T.cells; c++) { const dx = this.cx[c] - x, dy = this.cy[c] - y; if (dx > R + 60 || dx < -R - 60 || dy > R + 60 || dy < -R - 60) continue; const d = Math.sqrt(dx * dx + dy * dy); if (d > R + KEEP) continue; want('road', [c], d, R, -60); want('land', [c], d, R, -40); want('fine', [c], d, FINE, -30); want('props', [c], d, PROPS, 60); for (let b = 0; b < 3; b++) want('plants', [c, b], d, Math.min(BANDS[b], R), b * 25); }
    const g = T.map.land, x1 = g.x0 + (g.w - 1) * g.step, y1 = g.y0 + (g.h - 1) * g.step, tile = (level: number, i: number, j: number) => {
      const s = TILE[level], ax = i * s, ay = j * s, dx = Math.max(ax - x, x - ax - s, 0), dy = Math.max(ay - y, y - ay - s, 0), d = Math.sqrt(dx * dx + dy * dy); if (d > this.far || ax > x1 || ay > y1 || ax + s < g.x0 || ay + s < g.y0) return; want('tile', [level, i, j], d, 1e9, level === 2 ? -9000 : 0);      // the large squares before everything else: they are few, and without them there are holes in the horizon
      if (level && d < SPLIT[level]) for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) tile(level - 1, i * 4 + u, j * 4 + v); }, S = TILE[2];
    for (let j = Math.floor((y - this.far) / S); j <= Math.floor((y + this.far) / S); j++) for (let i = Math.floor((x - this.far) / S); i <= Math.floor((x + this.far) / S); i++) tile(2, i, j);
    list.sort((a, b) => a.at - b.at); this.wants = list; this.wanted = new Set(list.map(q => q.key)); for (const [key, kind] of this.there) if (!this.wanted.has(key)) { this.there.delete(key); this.who.get(kind)?.drop(key); }
  }
  private next() {
    for (const it of this.workers) { if (it.busy >= BUSY) continue; const jobs: Job[] = []; for (const q of this.wants) { if (jobs.length >= BUSY - it.busy) break; if (this.there.has(q.key) || this.asked.has(q.key) || !this.who.has(q.kind)) continue; this.asked.set(q.key, 1); jobs.push({ key: q.key, kind: q.kind, n: q.n }); } if (jobs.length) { it.busy += jobs.length; it.w.postMessage({ type: 'make', jobs }); } }
  }
  /** Is a square of the land to be drawn as its sixteen parts? Only when all of them are there. */
  split(level: number, i: number, j: number, x: number, y: number): boolean {
    if (!level) return false; const s = TILE[level], dx = Math.max(i * s - x, x - i * s - s, 0), dy = Math.max(j * s - y, y - j * s - s, 0); if (dx * dx + dy * dy >= SPLIT[level] * SPLIT[level]) return false; for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) if (!this.there.has(`tile ${level - 1} ${i * 4 + u} ${j * 4 + v}`)) return false; return true;
  }
  /** 0 … 1: how much of what is wanted within r metres has arrived. */
  done(r = 1e9): number { let n = 0, k = 0; for (const q of this.wants) if (q.at < r && this.who.has(q.kind)) { n++; if (this.there.has(q.key)) k++; } return n ? k / n : 0; }
}
