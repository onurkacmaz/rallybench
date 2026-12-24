/** The worker that makes the picture of a map while somebody drives. It gets the packs once, then lists of pieces; every finished piece goes back at once, its memory with it. */
import { parsePack } from '../../core/pack.ts';
import { MapTrack } from '../map.ts';
import { Maker } from './maker.ts';

export type Kind = 'fine' | 'road' | 'land' | 'tile' | 'plants' | 'props';
/** n = cell and band, or level and square of a tile */
export interface Job { key: string; kind: Kind; n: number[] }
export interface OpenMap { data: Uint8Array; x0: number; y0: number; w: number; h: number; step: number }

let M: Maker | null = null;
const make = (j: Job): any => { const [a, b, c] = j.n, m = M!; switch (j.kind) { case 'fine': return m.road(a, true); case 'road': return m.road(a, false); case 'land': return m.land(a); case 'tile': return m.tile(a, b, c); case 'plants': return m.plants(a, b); case 'props': return m.props(a); } };
const memory = (o: any): ArrayBuffer[] => (o ? Object.values(o).filter(ArrayBuffer.isView).map(v => (v as ArrayBufferView).buffer as ArrayBuffer) : []);
const post = (m: unknown, t: ArrayBuffer[] = []) => (self as unknown as Worker).postMessage(m, t);

self.onmessage = async (e: MessageEvent) => {
  const q = e.data; try {
    if (q.type === 'open') {
      const p = Object.fromEntries(Object.entries(q.packs as Record<string, Uint8Array>).map(([k, v]) => [k, parsePack(v, k)])), T = await MapTrack.of(p.track, p.map); M = await Maker.of(T, { road: p.road, verge: p.verge, scatter: p.scatter, props: p.props, far: q.far });
      let open: OpenMap | null = null; if (q.first) open = M.openness(await p.light.get<Uint8Array>('open'), p.light.meta.open); post({ type: 'ready', open, coarse: M.coarse }, open ? [open.data.buffer as ArrayBuffer] : []);
    } else if (q.type === 'make') for (const j of q.jobs as Job[]) { const o = make(j); post({ type: 'made', key: j.key, o }, memory(o)); }
  } catch (x) { post({ type: 'broken', why: String(x instanceof Error ? x.stack ?? x.message : x), key: q.jobs?.[0]?.key }); }
};
