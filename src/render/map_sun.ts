/** The low sun on a map. Nothing is baked there: trees, posts, houses and hills around the camera are drawn as the sun sees them, once near and fine, once wide. Neither the sun nor the wood moves, so a picture holds until the camera has gone some metres; never more than one of them is made in one picture of the game. */
import { mat4 } from '../core/math';
import { target } from '../core/gpu';
import { DEPTH } from './layouts';
import { Sun } from './sun';
import type { Loader } from '../core/loader';
import type { FrameInput, WorldView } from './parts';
import type { Renderer } from './renderer';

const W = 2048, H = 1024;
/** half width in metres, how far the camera may go before it is drawn anew, how far ahead of the camera its middle lies, metres towards the sun from which things still throw their shadow in */
const NEAR = { half: 52, step: 9, ahead: 20, reach: 170 }, WIDE = { half: 230, step: 38, ahead: 60, reach: 200 };
/** Shadows widen by this angle, rad: the disc of the sun in thin cloud. */
const SOFT = .014;

export class MapSun extends Sun {
  private wood!: GPUTexture; private views: WorldView[] = []; private layers: GPUTextureView[] = []; private at = [NEAR, WIDE].map(() => ({ x: 1e9, y: 1e9, z: 0, up: 1, t: -1e9, pieces: -1 })); private dir = [0, 0, 0]; private clock = 0;
  /** stream: how many pieces of the world are there; when it changes the pictures are made anew */
  constructor(R: Renderer, private stream: { there: { size: number } }) { super(R); }

  override async load(_: Loader) {
    const R = this.R, d = R.gpu.device; await Promise.all([this.car(), this.shafts().catch(e => { this.pipes = null; console.error('no beams in the haze:', String(e)); })]); this.wood = target(d, { w: W, h: H, layers: 2, format: DEPTH, label: 'wood, seen from the sun' });
    this.views = [NEAR, WIDE].map((q, k) => R.addView({ name: k ? 'wood wide' : 'wood near', target: 'shadow', format: null, mirrored: true, far: q.half + q.reach, scatter: { lodMin: k ? 2 : 1, lodMax: 3, small: k ? 4 : 2, maxDist: q.half + q.reach, minSize: k ? .006 : .0022, classes: (n: string) => (k ? /spruce|pine|birch|rowan|shrub|boulder/ : /^(?!moss|stick|stone|leaf|litter)/).test(n) } }));
    this.layers = [0, 1].map(k => this.wood.createView({ dimension: '2d', baseArrayLayer: k, arrayLayerCount: 1 })); this.ready = true; R.setSun(this.carMap, this.uniform, undefined, this.wood);
    R.before.unshift((enc, i) => { this.look(enc, i); this.prepare(i); this.encodeCar(enc, i); }); if (this.pipes) R.air.push((enc, i) => this.encode(enc, i));
  }

  /** Draws one of the two pictures when it is out of date. */
  private look(enc: GPUCommandEncoder, i: FrameInput) {
    this.clock += i.dt || 1 / 60; if (i.sun <= 0 || i.sunDir[2] < .02) { this.active = -1; return; } this.active = 0; const D = i.sunDir, c = i.camera, l = Math.hypot(c[8], c[9]) || 1, fx = -c[8] / l, fy = -c[9] / l; if (Math.abs(D[0] - this.dir[0]) + Math.abs(D[1] - this.dir[1]) + Math.abs(D[2] - this.dir[2]) > 1e-3) { this.dir = [...D]; for (const a of this.at) a.t = -1e9; }
    let which = -1, most = 0; [NEAR, WIDE].forEach((q, k) => { const a = this.at[k], x = c[12] + fx * q.ahead, y = c[13] + fy * q.ahead, gone = Math.hypot(x - a.x, y - a.y) / q.step, old = this.stream.there.size !== a.pieces && this.clock - a.t > 1.2 ? 1.01 : 0, need = a.t < -1e8 ? 99 - k : Math.max(gone, old); if (need > 1 && need > most) { most = need; which = k; } }); if (which < 0) return;
    const q = which ? WIDE : NEAR, a = this.at[which]; a.x = c[12] + fx * q.ahead; a.y = c[13] + fy * q.ahead; a.z = i.car[14] + 8; a.t = this.clock; a.pieces = this.stream.there.size;
    const v = this.views[which], [r, u] = this.axes(D), hw = q.half, hh = a.up = q.half * D[2] + 18, L = 2 * (q.half + q.reach), m = mat4.create(); m.set([r[0] / hw, u[0] / hh, D[0] / L, 0, r[1] / hw, u[1] / hh, D[1] / L, 0, r[2] / hw, u[2] / hh, D[2] / L, 0, 0, 0, .5, 1]);
    const cam = mat4.lookAlong(mat4.create(), [a.x, a.y, a.z], [-D[0], -D[1], -D[2]], [0, 0, 1]); v.data.set(cam, { tanX: 1, tanY: 1, near: .1 }, W, H, 0, 0, 3, 1, null, m); this.R.writeView(v.slot); this.R.encodeView(enc, v, null, this.layers[which], false);
  }
  /** To the right of the sun, and up across its light. */
  private axes(D: ArrayLike<number>): [number[], number[]] { const l = Math.hypot(D[0], D[1]) || 1, x = D[0] / l, y = D[1] / l; return [[y, -x, 0], [-x * D[2], -y * D[2], l]]; }

  protected override shade(i: FrameInput, f: Float32Array) { const on = this.active === 0, [r, u] = this.axes(i.sunDir), [n, w] = this.at; f.set([...r, on ? 1 : 0, ...u, SOFT, ...i.sunDir, 2 * (NEAR.half + NEAR.reach), n.x, n.y, n.z, NEAR.half, w.x, w.y, w.z, WIDE.half, n.up, w.up, 2 * (WIDE.half + WIDE.reach), 0], 64); }
}
