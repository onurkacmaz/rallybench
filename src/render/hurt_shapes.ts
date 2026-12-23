/** Panes and lamps of a car with a bodywork of its own, written into the shaders of the damaged car: cracks.wgsl and lamp_inside.wgsl hold those of the VARG R4 as constants. */
import type { CarSpec } from '../cars';

type Own = NonNullable<CarSpec['own']>;
const f = (x: number) => { const s = x.toFixed(4); return s.includes('.') ? s : s + '.0'; }, vec = (v: number[]) => `vec${v.length}f(${v.map(f).join(', ')})`;
/** Replaces a piece of shader code and says so when it is not there any more. */
function put(code: string, from: string | RegExp, to: string): string { const out = code.replace(from, () => to); if (out === code) throw new Error('shader has changed: ' + String(from).slice(0, 60)); return out; }

/** Straight edges of a pane in mm: nx, ny, c with nx x + ny y + c = distance inwards, five of them, the lower one first. low: how far down a point lies. */
function edges(q: number[][], low: (p: number[]) => number): number[][] {
  const mid = [0, 1].map(k => q.reduce((s, p) => s + p[k], 0) / q.length), E = q.map((a, i) => { const b = q[(i + 1) % q.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); let n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; if (n[0] * (mid[0] - a[0]) + n[1] * (mid[1] - a[1]) < 0) n = [-n[0], -n[1]]; return { e: [n[0], n[1], -(n[0] * a[0] + n[1] * a[1])], down: low(a) + low(b) }; });
  let k = 0; E.forEach((x, i) => { if (x.down > E[k].down) k = i; }); const out = [...E.slice(k), ...E.slice(0, k)].map(x => x.e); while (out.length < 5) out.push([0, 0, 1000]); return out.slice(0, 5);
}
const frame = (q: number[][]) => { const a = [0, 1].map(k => Math.min(...q.map(p => p[k]))), b = [0, 1].map(k => Math.max(...q.map(p => p[k]))); return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (b[0] - a[0]) / 2, (b[1] - a[1]) / 2]; };

/** cracks.wgsl with the windows of this car. */
export function panesOf(code: string, own: Own): string {
  const P = own.panes, [ny, nz] = P.slope, side = (q: [number, number][]) => q.map(([y, z]) => [-y * 1000, z * 1000]);
  // the rear window is unrolled along its slope, which needs the y of its corners: the plane goes through its lower edge
  const low = Math.min(...P.rear.map(p => p[1])), [y0] = [own.parts.rear!.lo[1]], rear = P.rear.map(([x, z]) => { const y = y0 - (z - low) * nz / ny; return [(-nz * y + ny * z) * 1000, x * 1000]; });
  const door = side(P.door), quarter = side(P.quarter), all = [...edges(door, p => -p[1]), ...edges(quarter, p => -p[1]), ...edges(rear, p => p[0])], down = [0, -nz, ny];
  let c = put(code, /const PANE_EDGES = array<vec3f, 15>\([\s\S]*?\)\);/, `const PANE_EDGES = array<vec3f, 15>(${all.map(vec).join(', ')});`); c = put(c, /const PANE_BOX = array<vec4f, 3>\(.*?\)\);/, `const PANE_BOX = array<vec4f, 3>(${[door, quarter, rear].map(q => vec(frame(q))).join(', ')});`);
  c = put(c, 'p.y < -1.3 && abs(p.x) < 0.6', `p.y < ${f(P.from)} && abs(p.x) < 0.62 && p.z > ${f(low - .05)}`); c = put(c, 'p.y < -0.43)', `p.y < ${f(P.pillar)})`); c = put(c, '-0.494 * p.y - 0.870 * p.z', `${f(-nz)} * p.y + ${f(ny)} * p.z`); c = put(c, 'vec3f(0.0, -0.844, 0.536)', vec([0, ny, nz])); return put(c, 'vec3f(0.0, -0.494, -0.870)', vec(down));
}

/** lamp_inside.wgsl with the lamps of this car: head lamps with round bowls, all others are boxes. */
export function lampsOf(code: string, own: Own): string {
  const L = own.lamps, room = (r: { mid: number[]; half: number[]; deep: number }, out: number, bowl: number) => `LampRoom(vec3f(s * ${f(r.mid[0])}, ${f(r.mid[1])}, ${f(r.mid[2])}), ${vec(r.half)}, ${f(r.deep)}, ${f(out)}, ${f(bowl)})`;
  let c = put(code, /fn lamp_room\(group: u32, p: vec3f\) -> LampRoom \{[\s\S]*?\n\}/, `fn lamp_room(group: u32, p: vec3f) -> LampRoom {
  let s = sign(p.x); if (group == 1u || group == 2u) { return ${room(L.head, 1, 1)}; } if (p.y > 0) { return ${room(L.indicator ?? L.head, 1, 0)}; }
  if (group == 3u) { return ${room(L.brake, -1, 0)}; } if (group == 6u) { return ${room(L.reverse ?? L.rear, -1, 0)}; } return ${room(L.rear, -1, 0)};\n}`);
  return put(c, /fn lamp_plane\(group: u32, p: vec3f, r: LampRoom\) -> vec4f \{[\s\S]*?\n\}/, 'fn lamp_plane(group: u32, p: vec3f, r: LampRoom) -> vec4f { return vec4f(p.x - r.mid.x, p.z - r.mid.z, r.half) * 1000; }');
}
