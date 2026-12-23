/** What the driver wears under the helmet (hood, neck, straps of the neck device) is part of his body in driver.pack. At his own eyes the helmet is left out, and all of that has to go with it: it is 13 cm away and would stand in the picture as a black ring. */
import type { Draw } from './car';

/** The vertices say themselves how far they follow the head: bone 5, place on it 0..1 = chest, more than 1 = neck and head (code() in pipeline/car/body_rig.py, bone() in car.wgsl). */
const TRUNK = 5, FOLLOWS = 1.002 * 1024;
const MARK = 6;

/** Sorts the triangles of every draw, those that follow the head last, and makes these a draw of its own with the name "head_hood": so whoever leaves out "head" leaves them out too. Nothing else changes. */
export function hoodApart(nodes: { name: string; draws: Draw[] }[], vb: Uint8Array, stride: number, ib: Uint8Array): number {
  const v = new DataView(vb.buffer, vb.byteOffset, vb.byteLength), t = new Uint32Array(ib.buffer, ib.byteOffset, ib.byteLength >> 2), up = (i: number) => { const c = v.getUint16(i * stride + MARK, true); return c >> 13 === TRUNK && (c & 8191) > FOLLOWS; }; let all = 0;
  for (const n of nodes) if (n.name !== 'head' && n.name !== 'lead') for (const x of [...n.draws]) {
    const own: number[] = []; let to = x.first; const end = x.first + x.count;
    for (let i = x.first; i < end; i += 3) { const a = t[i], b = t[i + 1], c = t[i + 2]; if (up(a) || up(b) || up(c)) own.push(a, b, c); else { t[to] = a; t[to + 1] = b; t[to + 2] = c; to += 3; } }
    if (!own.length) continue; t.set(own, to); x.count = to - x.first; n.draws.push({ ...x, name: 'head_hood', first: to, count: own.length }); all += own.length / 3;
  }
  return all;
}
