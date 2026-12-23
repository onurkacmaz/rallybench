// node unpack.mjs file.pack folder      every array of a finished pack as plain numbers + meta.json
import fs from 'fs'; import zlib from 'zlib'; import { createRequire } from 'module'; import { MeshoptDecoder } from 'meshoptimizer/decoder';
const [, , file, dir] = process.argv, d = fs.readFileSync(file), n = d.readUInt32LE(4), h = JSON.parse(d.subarray(8, 8 + n)), base = 8 + n; await MeshoptDecoder.ready; fs.mkdirSync(dir, { recursive: true });
for (const [k, e] of Object.entries(h.arrays)) { const b = d.subarray(base + e.offset, base + e.offset + e.bytes); let o; if (e.codec === 'raw') o = b; else { const z = zlib.gunzipSync(b); if (e.codec === 'gz') o = z; else { o = new Uint8Array(e.count * e.stride); (e.codec === 'mvgz' ? MeshoptDecoder.decodeVertexBuffer : MeshoptDecoder.decodeIndexBuffer)(o, e.count, e.stride, z); } } fs.writeFileSync(`${dir}/${k}.bin`, o); }
fs.writeFileSync(dir + '/meta.json', JSON.stringify({ meta: h.meta, arrays: h.arrays }));
