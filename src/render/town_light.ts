/** Soft light in the city: how much sky every place on the ground sees between the houses, how high they are around it, and the light of lamps, shop windows and signs on the pavement. Worked out while loading, a third of a second; used by town_cube() in wgsl/ambient.wgsl. */
import type { Gpu } from '../core/gpu';
import type { Loader } from '../core/loader';
import type { Ambient } from './ambient';
import type { Glow } from '../world/make/town_maker';
import type { TownTrack } from '../world/town';

/** Metres per number of the picture of the sky and of that of the lamps; brightest light of a lamp on the ground, irradiance / pi (.12 in town_glow). */
const SKY = 4, LAMP = 2, MOST = .12;
/** Lamps by variant: height, light straight below, colour. Tall white ones along the wide streets, orange ones in the side streets, lanterns. */
const LAMPS = [{ h: 8.8, e: .052, c: [1, .90, .76] }, { h: 7.2, e: .046, c: [1, .60, .27] }, { h: 3.7, e: .050, c: [1, .68, .36] }];

export interface TownLight { x0: number; y0: number; w: number; h: number; /** openness, mist, height of the houses, free */ sky: Uint8Array; gw: number; gh: number; /** square roots */ glow: Uint8Array }
export function townLight(T: TownTrack, houses: Float32Array, glows: Glow[]): TownLight {
  const K = T.town.kerb, x0 = K.x0, y0 = K.y0, w = Math.ceil(K.w / SKY), h = Math.ceil(K.h / SKY), n = w * h, H = new Float32Array(n), q = T.data.house;
  for (let i = 0; i < houses.length / 8; i++) {
    const p = q.subarray(i * 8, i * 8 + 8), top = houses[i * 8 + 7] + 1; let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (let k = 0; k < 8; k += 2) { a0 = Math.min(a0, p[k]); a1 = Math.max(a1, p[k]); b0 = Math.min(b0, p[k + 1]); b1 = Math.max(b1, p[k + 1]); }
    for (let v = Math.max(0, Math.floor((b0 - y0) / SKY)); v <= Math.min(h - 1, (b1 - y0) / SKY); v++) for (let u = Math.max(0, Math.floor((a0 - x0) / SKY)); u <= Math.min(w - 1, (a1 - x0) / SKY); u++) { const x = x0 + (u + .5) * SKY, y = y0 + (v + .5) * SKY; let inside = true; for (let k = 0; k < 8 && inside; k += 2) { const e = (k + 2) & 7; inside = (p[e] - p[k]) * (y - p[k + 1]) - (p[e + 1] - p[k + 1]) * (x - p[k]) >= -SKY; } if (inside) H[v * w + u] = Math.max(H[v * w + u], top); }
  }
  // ---- sky over a level place: the horizon in twelve directions
  const open = new Float32Array(n).fill(1), STEPS = [1, 2, 3, 5, 7, 10, 14, 20, 28], DIRS = 12, off: { d: number; a: number }[][] = []; for (let k = 0; k < DIRS; k++) { const t = (k + .5) / DIRS * 2 * Math.PI; off.push(STEPS.map(s => ({ d: Math.round(Math.sin(t) * s) * w + Math.round(Math.cos(t) * s), a: 1 / (s * SKY) }))); }
  for (let v = 29; v < h - 29; v++) for (let u = 29; u < w - 29; u++) { const i = v * w + u; if (H[i] > 0) { open[i] = -1; continue; } let s = 0; for (let k = 0; k < DIRS; k++) { let m = 0; const o = off[k]; for (let j = 0; j < o.length; j++) { const t = H[i + o[j].d] * o[j].a; if (t > m) m = t; } s += 1 / (1 + m * m); } open[i] = s / DIRS; }
  // places inside of houses take the mean of their neighbours: the walls are looked up a little in front of them
  for (let turn = 0; turn < 3; turn++) { const old = open.slice(); for (let v = 1; v < h - 1; v++) for (let u = 1; u < w - 1; u++) { const i = v * w + u; if (old[i] >= 0) continue; let s = 0, m = 0; for (const d of [-1, 1, -w, w, -w - 1, w + 1, 1 - w, w - 1]) if (old[i + d] >= 0) { s += old[i + d]; m++; } if (m) open[i] = s / m; } }
  // height of the houses around, over 24 m
  const blur = (a: Float32Array, r: number) => { const o = new Float32Array(n); for (const [d, L, M] of [[1, w, h], [w, h, w]] as const) { const src = d === 1 ? a : o.slice(); for (let j = 0; j < M; j++) { const at = j * (d === 1 ? w : 1); let s = 0; for (let i = -r; i < L; i++) { if (i + r < L) s += src[at + (i + r) * d]; if (i - r - 1 >= 0) s -= src[at + (i - r - 1) * d]; if (i >= 0) o[at + i * d] = s / (2 * r + 1); } } } return o; }, tall = blur(H, 3), sky = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { sky[i * 4] = Math.round(Math.max(open[i], .04) * 255); sky[i * 4 + 1] = 90; sky[i * 4 + 2] = Math.min(255, Math.round(tall[i] * 1.6 / 40 * 255)); }
  // ---- lamps
  const gw = w * SKY / LAMP, gh = h * SKY / LAMP, L = new Float32Array(gw * gh * 3), splat = (x: number, y: number, r: number, f: (d2: number) => number, c: readonly number[]) => { const u0 = Math.max(0, Math.floor((x - r - x0) / LAMP)), u1 = Math.min(gw - 1, Math.floor((x + r - x0) / LAMP)), v0 = Math.max(0, Math.floor((y - r - y0) / LAMP)), v1 = Math.min(gh - 1, Math.floor((y + r - y0) / LAMP)); for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) { const dx = x0 + (u + .5) * LAMP - x, dy = y0 + (v + .5) * LAMP - y, d2 = dx * dx + dy * dy; if (d2 >= r * r) continue; const e = f(d2) * (1 - d2 / (r * r)), o = (v * gw + u) * 3; L[o] += e * c[0]; L[o + 1] += e * c[1]; L[o + 2] += e * c[2]; } };
  for (const t of T.things) {
    if (t.type === 'lamp') { const l = LAMPS[t.variant] ?? LAMPS[0], reach = t.variant === 2 ? 0 : 1.6, x = t.x + Math.sin(t.yaw) * reach, y = t.y + Math.cos(t.yaw) * reach, h2 = l.h * l.h; splat(x, y, t.variant === 2 ? 15 : 27, d2 => { const k = h2 / (h2 + d2); return l.e * k * Math.sqrt(k); }, l.c); }
    else if (t.type === 'string') splat(t.x, t.y, 9, d2 => .016 * Math.exp(-d2 / 22), [1, .7, .38]); else if (t.type === 'shelter') splat(t.x, t.y, 6, d2 => .026 * Math.exp(-d2 / 7), [1, .94, .84]); else if (t.type === 'stall') splat(t.x, t.y, 5, d2 => .03 * Math.exp(-d2 / 5), [1, .74, .42]); else if (t.type === 'column') splat(t.x, t.y, 5, d2 => .016 * Math.exp(-d2 / 5), [1, .9, .75]);
  }
  for (const g of glows) splat(g.x, g.y, g.r, d2 => Math.exp(-d2 / (g.r * g.r * .22)), g.color);
  const glow = new Uint8Array(gw * gh * 4); for (let i = 0; i < gw * gh; i++) for (let c = 0; c < 3; c++) glow[i * 4 + c] = Math.min(255, Math.round(Math.sqrt(L[i * 3 + c] / MOST) * 255)); return { x0, y0, w, h, sky, gw, gh, glow };
}

/** The sky is that of the other places, everything else is new. */
export async function townAmbient(gpu: Gpu, loader: Loader, light: number[], o: TownLight): Promise<Ambient> {
  const d = gpu.device, [s, q] = await Promise.all([loader.pack('sky/sky.pack'), loader.pack('sky/evening.pack')]), [sh, sw] = s.shape('rgb9e5'), [sky, clouds] = await Promise.all([s.get<Uint32Array>('rgb9e5'), q.get<Uint8Array>('clouds')]), e = q.meta as any, numbers = new Float32Array(44); numbers.set(light); numbers[6] = 1; numbers.set([o.x0, o.y0, 1 / (o.w * SKY), 1 / (o.h * SKY)], 16); numbers.set([...e.ground.top, e.ground.s0, ...e.up, 1 / e.clouds.reach], 36);
  const params = d.createBuffer({ size: 176, usage: 72, label: 'ambient' }); d.queue.writeBuffer(params, 0, numbers); const flat = (w: number, h: number, format: GPUTextureFormat, data: ArrayBufferView, label: string, bytes = 4) => { const t = d.createTexture({ size: [w, h], format, usage: 6, label }); d.queue.writeTexture({ texture: t }, data as BufferSource, { bytesPerRow: w * bytes }, [w, h]); return t; };
  const step = new Uint32Array(256), all = new Uint32Array(sky.length + clouds.length); for (let i = 0; i < 256; i++) step[i] = (0x80000000 | Math.round(i * 256 / 255)) >>> 0; all.set(sky); for (let i = 0; i < clouds.length; i++) all[sky.length + i] = step[clouds[i]]; const volume = d.createTexture({ size: [1, 1, 1], dimension: '3d', format: 'rgba8unorm', usage: 6, label: 'no light volume' });
  return { params, numbers, meta: {}, haze: numbers[31], openAt: (x, y) => { const u = Math.min(Math.max(Math.floor((x - o.x0) / SKY), 0), o.w - 1), v = Math.min(Math.max(Math.floor((y - o.y0) / SKY), 0), o.h - 1); return o.sky[(v * o.w + u) * 4] / 255; }, volume, open: flat(o.w, o.h, 'rgba8unorm', o.sky, 'openness of the city'), sky: flat(sw, sh + clouds.length / sw, 'rgb9e5ufloat', all, 'sky, clouds'), ground: flat(o.gw, o.gh, 'rgba8unorm', o.glow, 'lamps of the city') };
}
