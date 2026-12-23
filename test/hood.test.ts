/** The view at the driver's own eyes: hood and neck go with the helmet, and nothing else of him.   node test/hood.test.ts */
// @ts-nocheck – runs in Node, and the project does without the types of Node
import fs from 'node:fs';
import path from 'node:path';
import { parsePack } from '../src/core/pack.ts';
import { hoodApart } from '../src/render/hood.ts';

let bad = 0; const ok = (name, good, note = '') => { if (!good) bad++; console.log(good ? 'ok   ' : 'WRONG', name, note); };
const p = parsePack(new Uint8Array(fs.readFileSync(path.join(import.meta.dirname, '../public/assets/car/driver.pack')))), vb = await p.bytes('vb'), ib = await p.bytes('ib'), M = p.meta, v = new DataView(vb.buffer, vb.byteOffset, vb.byteLength);
const T = () => new Uint32Array(ib.buffer, ib.byteOffset, ib.byteLength >> 2), key = () => { const t = T(), o = []; for (let i = 0; i < t.length; i += 3) o.push(`${t[i]},${t[i + 1]},${t[i + 2]}`); return o.sort().join(';'); }, was = key(), counts = () => M.nodes.map(n => n.draws.reduce((a, x) => a + x.count, 0)).join(), before = counts();
const n = hoodApart(M.nodes, vb, 20, ib); ok('triangles only change their place', key() === was && counts() === before, `${n} go with the head`);
// nearest thing below and in front of the eyes (src/game/cameras.ts: DRIVER), as far down as the picture can reach
const eye = [-.365, -.45, 1.23], left = x => (x.lod ?? 0) === 0 && !x.name.startsWith('head') && !x.name.startsWith('lead'); let near = 9, what = '', hood = 0; const t = T();
for (const q of M.nodes) for (const x of q.draws) for (let i = x.first; i < x.first + x.count; i++) { const at = t[i] * 20, P = [0, 1, 2].map(k => q.lo[k] + v.getUint16(at + k * 2, true) / 65535 * q.size[k] - eye[k]), r = Math.hypot(...P), down = Math.atan2(-P[2], P[1]) * 57.3; if (P[1] <= 0 || down > 66 || down < -40) continue; if (left(x)) { if (r < near) { near = r; what = x.name; } } else if (x.name === 'head_hood') hood++; }
ok('there was something in the way', hood > 100, `${hood} corners`); ok('nothing of him is nearer than 30 cm', near > .3, `${what} at ${(near * 100).toFixed(0)} cm`);
console.log(bad ? `\n${bad} WRONG` : '\nall fine'); process.exit(bad ? 1 : 0);
