// Step 2: fewer triangles with meshoptimizer. node pipeline/cars/game_reduce.mjs <folder of the car> <in> <out>
// Reads <in>.json (objects: name, first, count, error in metres, wn, wu) with <in>_pos.f32 (3), _att.f32 (5: normal, uv) and _ib.u32, writes the same for <out>.
import fs from 'fs'; import path from 'path'; import { MeshoptSimplifier as S } from 'meshoptimizer';
const [, , dir, src, dst] = process.argv, f = (n, k) => path.join(dir, n + k), read = (n, T) => { const b = fs.readFileSync(n); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
await S.ready; const J = JSON.parse(fs.readFileSync(f(src, '.json'))), pos = read(f(src, '_pos.f32'), Float32Array), att = read(f(src, '_att.f32'), Float32Array), ib = read(f(src, '_ib.u32'), Uint32Array), out = [], list = []; let at = 0, was = 0;
for (const o of J) {
  const I = ib.slice(o.first, o.first + o.count), used = new Map(), loc = new Uint32Array(I.length); for (let i = 0; i < I.length; i++) { let k = used.get(I[i]); if (k === undefined) used.set(I[i], k = used.size); loc[i] = k; }
  const n = used.size, P = new Float32Array(n * 3), A = new Float32Array(n * 5), back = new Uint32Array(n); for (const [v, k] of used) { back[k] = v; P.set(pos.subarray(v * 3, v * 3 + 3), k * 3); A.set(att.subarray(v * 5, v * 5 + 5), k * 5); }
  // an error e in the position weighs as much as a normal turned by 1 / wn rad or a shift of the uv by 1 / wu
  const ext = S.getScale(P, 3), w = [o.wn, o.wn, o.wn, o.wu, o.wu].map(x => x * o.error / ext), run = I => S.simplifyWithAttributes(I, P, 3, A, 5, w, null, 0, o.error, ['ErrorAbsolute', 'Prune'])[0]; let r = loc.length < 60 ? loc : run(loc); if (r.length > 3e4) r = run(r);
  const q = r.length ? r : loc; list.push({ ...o, first: at, count: q.length }); for (const k of q) out.push(back[k]); at += q.length; was += I.length;
}
fs.writeFileSync(f(dst, '_ib.u32'), Buffer.from(new Uint32Array(out).buffer)); fs.writeFileSync(f(dst, '.json'), JSON.stringify(list)); console.log('triangles', was / 3, '->', at / 3);
