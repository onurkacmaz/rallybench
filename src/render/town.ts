/** The picture of the city (docs/city.md): one bind group that streets, houses and furniture share, and the three parts of the world that draw them. Everything is made while loading and stays; per picture only the squares that a camera sees are chosen. */
import type { Loader } from '../core/loader';
import { bufferOf, shader } from '../core/gpu';
import { groundOf, housesOf, type Boxes, type Mesh, type Tile } from '../world/make/town_maker';
import { shapesOf, type Shape } from '../world/make/town_things';
import type { Thing, TownTrack } from '../world/town';
import { inView, type TexInfo } from './ground';
import { depthState, entry, HDR, layoutOf } from './layouts';
import { trackTexture } from './outside_tracks';
import { Props, type Piece } from './props';
import { SHARED_GROUND } from './shared';
import { townLight, type TownLight } from './town_light';
import { paintSheet } from './town_signs';
import type { FrameInput, WorldPart, WorldView } from './parts';
import type { Renderer } from './renderer';
import rings from '../rain/rings.wgsl?raw';
import trackCode from './wgsl/outside_tracks.wgsl?raw';
import roadCommon from './wgsl/road_common.wgsl?raw';
import common from './wgsl/town_common.wgsl?raw';
import groundCode from './wgsl/town_ground.wgsl?raw';
import houseCode from './wgsl/town_house.wgsl?raw';
import thingCode from './wgsl/town_things.wgsl?raw';

/** Text in front of every shader of the city. */
const BASE = [SHARED_GROUND, rings, trackCode, roadCommon, common].join('\n');
const A = (format: GPUVertexFormat, offset: number, shaderLocation: number): GPUVertexAttribute => ({ format, offset, shaderLocation });
const FACES: GPUVertexBufferLayout = { arrayStride: 28, attributes: [A('float32x3', 0, 0), A('snorm8x4', 12, 1), A('float32x2', 16, 2), A('uint32', 24, 3)] };
const BOXES: GPUVertexBufferLayout = { arrayStride: 32, stepMode: 'instance', attributes: [A('float32x3', 0, 0), A('float16x4', 12, 1), A('float32', 20, 2), A('unorm8x4', 24, 3), A('uint32', 28, 4)] };
const SHAPES: GPUVertexBufferLayout = { arrayStride: 28, attributes: [A('float32x3', 0, 0), A('snorm8x4', 12, 1), A('unorm8x4', 16, 2), A('float32x2', 20, 3)] };
/** Houses are seen from everywhere, small parts of them only near by, metres. */
const FAR = 2800, SMALL = 230, SQUARE = 64;

/** What all parts share. */
export class Town {
  readonly layout: GPUBindGroupLayout; group!: GPUBindGroup; ground!: Mesh; houses!: Mesh; boxes!: Boxes; light!: TownLight; instances!: GPUBuffer; private streets!: Float32Array; private data!: Float32Array; private pipes = new Map<string, GPURenderPipeline>(); private modules = new Map<string, GPUShaderModule>();
  /** for the sun (map_sun.ts): nothing comes or goes here */ readonly there = { size: 1 };
  readonly shapes = shapesOf(); /** instance data of the furniture, 16 numbers each */ things!: Float32Array;

  constructor(readonly R: Renderer, readonly track: TownTrack) {
    const { tex, smp, sto } = entry, F = 2; this.layout = layoutOf(R.gpu, 'city', [{ ...smp(0), visibility: F }, { ...smp(1), visibility: F }, tex(2, 'float', '2d', F), tex(3, 'float', '2d', F), tex(4, 'float', '2d', F), tex(5, 'float', '2d-array', F), tex(6, 'float', '2d-array', F), tex(7, 'float', '2d-array', F), sto(8), sto(9), tex(10, 'float', '2d', F), tex(11, 'float', '2d', F), sto(12, F), tex(13, 'float', '2d', F), sto(14, F), sto(15)]);
  }
  /** Shapes and light, about a second; pause = let the page breathe in between. */
  async build(pause: () => Promise<void>) {
    const T = this.track, a = T.data; this.furnish(); this.ground = groundOf(T); await pause(); const h = housesOf(T); this.houses = h.mesh; this.boxes = h.boxes; this.data = h.houses; await pause(); this.light = townLight(T, h.houses, h.glows); await pause();
    const n = a.street.length / 5, s = this.streets = new Float32Array(n * 8); for (let e = 0; e < n; e++) { const k = a.street[e * 5]; s.set([k, a.street[e * 5 + 1], T.town.widths[k], a.cut[e * 3 + 2], a.cut[e * 3], a.cut[e * 3 + 1], T.town.parks[k], e], e * 8); }
  }
  /** Where all the furniture stands, by squares; what is larger than a square is one of its own. */
  readonly squares: Square[] = []; readonly tiny = new Set<Shape>(); /** solid → its place in the list */ readonly slots = new Map<number, { slot: number; thing: Thing; shape: Shape }>();
  private furnish() {
    const T = this.track, S = this.shapes.of, list: { t: Thing; shape: Shape; up: number; square: number }[] = []; for (const [k, l] of Object.entries(S)) if (TINY.has(k)) for (const q of l) this.tiny.add(q);
    for (const t of T.things) { const of = S[t.type]; if (!of) continue; const shape = of[Math.max(0, t.type === 'name' ? T.data.street[t.number * 5 + 4] ?? 0 : t.type === 'column' || t.type === 'shelter' ? t.number : t.variant) % of.length], square = shape.r > 9 || shape.height > 15 ? -1 - list.length : Math.floor(t.x / SQUARE) + 64 + (Math.floor(t.y / SQUARE) + 64) * 128; for (let k = 0; k < (t.type === 'container' ? Math.max(1, t.number) : 1); k++) list.push({ t, shape, up: k * 2.6, square }); }
    const index = new Map<Shape, number>(); Object.values(S).flat().forEach((q, i) => index.set(q, i)); list.sort((a, b) => a.square - b.square || +a.t.stage - +b.t.stage || index.get(a.shape)! - index.get(b.shape)!); const f = this.things = new Float32Array(Math.max(1, list.length) * 16);
    for (let i = 0; i < list.length;) { let e = i, x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9; const q: Square = { x: 0, y: 0, z: 0, r: 0, first: i, count: 0, groups: [] }, sq = list[i].square;
      while (e < list.length && list[e].square === sq) { const { t, shape, up } = list[e], g = this.groundAt(t), z = g + up, r = shape.r * (t.type === 'string' || t.type === 'gantry' || t.type === 'arch' ? t.number : 1); this.stand(f, e, t, z, g); if (t.solid >= 0 && !up) this.slots.set(t.solid, { slot: e, thing: t, shape }); x0 = Math.min(x0, t.x - r); x1 = Math.max(x1, t.x + r); y0 = Math.min(y0, t.y - r); y1 = Math.max(y1, t.y + r); z0 = Math.min(z0, z); z1 = Math.max(z1, z + shape.height); const last = q.groups[q.groups.length - 1]; if (last && last.shape === shape && last.stage === t.stage) last.count++; else q.groups.push({ shape, first: e, count: 1, stage: t.stage }); e++; }
      q.count = e - i; q.x = (x0 + x1) / 2; q.y = (y0 + y1) / 2; q.z = (z0 + z1) / 2; q.r = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2; this.squares.push(q); i = e; }
  }
  private groundAt(t: Thing) { return t.type === 'boat' || t.type === 'ship' ? this.track.town.water : t.type === 'string' || t.type === 'gantry' || t.type === 'arch' ? this.track.land_(t.x, t.y) : this.track.ground(t.x, t.y); }
  /** Rows of its turn with its place, then number, colour, spare, height of the ground. */
  stand(f: Float32Array, i: number, t: Thing, z: number, g: number) { const c = Math.cos(t.yaw), s = Math.sin(t.yaw), k = t.type === 'string' || t.type === 'gantry' || t.type === 'arch' ? t.number : 1, n = t.type === 'signal' ? t.number : t.x * .7 + t.y; f.set([c * k, s, 0, t.x, -s * k, c, 0, t.y, 0, 0, 1, z, n, paintOf(t), 0, g], i * 16); }


  /** Pictures, the sheet with the signs, the plan of the kerbs. */
  private opened: Promise<void> | null = null;
  open(loader: Loader): Promise<void> { return this.opened ??= this.load(loader); }
  private async load(loader: Loader) {
    const d = this.R.gpu.device, S = GPUBufferUsage.STORAGE, tex = await loader.json<Record<string, TexInfo>>('stage/tex.json'), get = async (k: string) => { const t = tex[k]; return this.R.textures.image(await loader.bytes('stage/' + t.file), { kind: t.srgb ? 'color' : 'data', layers: t.layers, compress: t.compress ?? t.srgb, label: k }); };
    const [ac, an, ck, tc, tn, no] = await Promise.all(['road_agg_c', 'road_agg_n', 'road_crack', 'tile_c', 'tile_n', 'noise'].map(get)), layers = (t: GPUTexture) => t.createView({ dimension: '2d-array' }), sampler = (maxAnisotropy: number) => d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', maxAnisotropy });
    const K = this.track.town.kerb, plan = d.createTexture({ size: [K.w, K.h], format: 'rg8unorm', usage: 6, label: 'plan of the city' }), both = new Uint8Array(K.w * K.h * 2), kerb = this.track.data.kerb, zone = this.track.data.zone; for (let i = 0; i < kerb.length; i++) { both[i * 2] = kerb[i] + 128; both[i * 2 + 1] = zone[i]; } d.queue.writeTexture({ texture: plan }, both, { bytesPerRow: K.w * 2 }, [K.w, K.h]);
    const canvas = paintSheet(this.track.town.names), bitmap = await createImageBitmap(canvas), sheet = d.createTexture({ size: [canvas.width, canvas.height], format: 'rgba8unorm-srgb', mipLevelCount: 8, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT, label: 'signs' }); d.queue.copyExternalImageToTexture({ source: bitmap }, { texture: sheet }, [canvas.width, canvas.height]); this.levels(sheet);
    this.instances = d.createBuffer({ size: Math.max(64, this.things.byteLength), usage: S | GPUBufferUsage.COPY_DST, label: 'things of the city' }); d.queue.writeBuffer(this.instances, 0, this.things as BufferSource); const none = bufferOf(d, new Float32Array(8), S), list: GPUBindingResource[] = [sampler(16), sampler(4), ac.createView(), an.createView(), ck.createView(), layers(tc), layers(tn), layers(no), { buffer: none }, { buffer: none }, trackTexture(this.R.gpu).createView(), plan.createView(), { buffer: bufferOf(d, this.streets, S, 'streets') }, sheet.createView(), { buffer: bufferOf(d, this.data, S, 'houses') }, { buffer: this.instances }];
    this.group = d.createBindGroup({ layout: this.layout, label: 'city', entries: list.map((resource, binding) => ({ binding, resource })) });
  }
  /** Smaller levels of a picture. */
  private levels(t: GPUTexture) {
    const d = this.R.gpu.device, m = shader(d, `@group(0) @binding(0) var s: sampler; @group(0) @binding(1) var t: texture_2d<f32>; struct O { @builtin(position) p: vec4f, @location(0) uv: vec2f } @vertex fn v(@builtin(vertex_index) i: u32) -> O { let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return O(vec4f(p.x * 2 - 1, 1 - p.y * 2, 0, 1), p); } @fragment fn f(o: O) -> @location(0) vec4f { return textureSampleLevel(t, s, o.uv, 0); }`, 'levels'), p = d.createRenderPipeline({ layout: 'auto', vertex: { module: m }, fragment: { module: m, targets: [{ format: t.format }] } }), s = d.createSampler({ magFilter: 'linear', minFilter: 'linear' }), enc = d.createCommandEncoder(), v = (k: number) => t.createView({ baseMipLevel: k, mipLevelCount: 1 });
    for (let k = 1; k < t.mipLevelCount; k++) { const q = enc.beginRenderPass({ colorAttachments: [{ view: v(k), loadOp: 'clear', storeOp: 'store' }] }); q.setPipeline(p); q.setBindGroup(0, d.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: s }, { binding: 1, resource: v(k - 1) }] })); q.draw(3); q.end(); } d.queue.submit([enc.finish()]);
  }

  private descriptor(code: string, name: string, buffers: GPUVertexBufferLayout[], v: WorldView, sides: GPUCullMode): GPURenderPipelineDescriptor {
    const d = this.R.gpu.device, stem = STEM[name], main = v.target === 'main'; return { label: `city ${name} ${v.name}`, layout: d.createPipelineLayout({ bindGroupLayouts: [this.R.frameLayout, this.R.aroundLayout, this.layout] }), vertex: { module: this.shared(name, code), entryPoint: stem + '_vs', buffers }, primitive: { topology: 'triangle-list', cullMode: sides, frontFace: v.frontFace }, depthStencil: depthState(), ...(v.format ? { fragment: { module: this.shared(name, code), entryPoint: stem + (main || name === 'sea' ? '_fs' : '_far'), targets: [{ format: v.format }] } } : {}) };
  }
  /** Faces and boxes come out of one text, ground and sea too. */
  shared(name: string, code: string) { const key = name === 'box' ? 'face' : name === 'sea' ? 'ground' : name; let m = this.modules.get(key); if (!m) this.modules.set(key, m = shader(this.R.gpu.device, BASE + '\n' + code, 'city ' + key)); return m; }
  /** The pipeline for a view; ahead of time with ready(). */
  pipe(name: keyof typeof STEM, v: WorldView): GPURenderPipeline { const key = `${name} ${v.format} ${v.frontFace} ${v.target}`; let p = this.pipes.get(key); if (!p) this.pipes.set(key, p = this.R.gpu.device.createRenderPipeline(this.of(name, v))); return p; }
  private of(name: keyof typeof STEM, v: WorldView) { const main = v.target === 'main'; return this.descriptor(name === 'ground' || name === 'sea' ? groundCode : name === 'thing' ? thingCode : houseCode, name, name === 'sea' ? [] : name === 'box' ? [BOXES] : name === 'thing' ? [SHAPES] : [FACES], v, name === 'sea' || (name === 'ground' && main) ? 'none' : 'back'); }
  async ready(...names: (keyof typeof STEM)[]) { const v = this.R.main; await Promise.all(names.map(async n => this.pipes.set(`${n} ${v.format} ${v.frontFace} ${v.target}`, await this.R.gpu.device.createRenderPipelineAsync(this.of(n, v))))); }
}
const STEM: Record<string, string> = { ground: 'town', sea: 'sea', face: 'face', box: 'box', thing: 'thing' };

/** Squares that a view sees, from near to far. */
class Seen { all: { t: Tile; dist: number }[] = []; n = 0;
  choose(tiles: Tile[], v: WorldView, far: number) { const f = v.data.f, c = v.data.pos; this.n = 0; for (const t of tiles) { const x = t.x - c[0], y = t.y - c[1], z = t.z - c[2], dist = Math.sqrt(x * x + y * y + z * z) - t.r; if (dist > far || !inView(f, x, y, z, t.r)) continue; const q = this.all[this.n++] ??= { t, dist }; q.t = t; q.dist = dist; } const a = this.all; for (let i = 1; i < this.n; i++) { const q = a[i]; let k = i - 1; while (k >= 0 && a[k].dist > q.dist) { a[k + 1] = a[k]; k--; } a[k + 1] = q; } }
}
const reach = (v: WorldView, far: number) => (v.target === 'main' ? far : v.target === 'cube' ? 340 : Math.min(v.far, far));

/** Streets, pavements, hills; the river and the sea. */
export class TownGround implements WorldPart {
  readonly name = 'ground'; ready = false; triangles = 0; private vb!: GPUBuffer; private ib!: GPUBuffer; private seen = new Map<WorldView, Seen>();
  constructor(private R: Renderer, private town: Town) {}
  async load(loader: Loader) { const d = this.R.gpu.device, m = this.town.ground; this.vb = bufferOf(d, m.vb, GPUBufferUsage.VERTEX, 'ground of the city'); this.ib = bufferOf(d, m.ib, GPUBufferUsage.INDEX, 'ground of the city'); await this.town.open(loader); await this.town.ready('ground', 'sea'); this.ready = true; }
  cull(_: GPUCommandEncoder, v: WorldView) { if (!this.ready) return; let s = this.seen.get(v); if (!s) this.seen.set(v, s = new Seen()); s.choose(this.town.ground.tiles, v, reach(v, 4000)); if (v.target === 'main') { this.triangles = 0; for (let i = 0; i < s.n; i++) this.triangles += s.all[i].t.count / 3; } }
  draw(pass: GPURenderPassEncoder, v: WorldView) { const s = this.seen.get(v); if (!this.ready || !s) return; pass.setBindGroup(1, v.around); pass.setBindGroup(2, this.town.group); pass.setPipeline(this.town.pipe('ground', v)); pass.setVertexBuffer(0, this.vb); pass.setIndexBuffer(this.ib, 'uint32'); for (let i = 0; i < s.n; i++) pass.drawIndexed(s.all[i].t.count, 1, s.all[i].t.first); if (v.target === 'main' || v.target === 'cube') { pass.setPipeline(this.town.pipe('sea', v)); pass.draw(6); } }
}

/** Houses with everything that hangs on them. */
export class TownHouses implements WorldPart {
  readonly name = 'houses'; ready = false; triangles = 0; private vb!: GPUBuffer; private ib!: GPUBuffer; private bb!: GPUBuffer; private seen = new Map<WorldView, [Seen, Seen]>();
  constructor(private R: Renderer, private town: Town) {}
  async load(loader: Loader) { const d = this.R.gpu.device, m = this.town.houses, V = GPUBufferUsage.VERTEX; this.vb = bufferOf(d, m.vb, V, 'houses'); this.ib = bufferOf(d, m.ib, GPUBufferUsage.INDEX, 'houses'); this.bb = bufferOf(d, this.town.boxes.data, V, 'small parts of the houses'); await this.town.open(loader); await this.town.ready('face', 'box'); this.ready = true; }
  cull(_: GPUCommandEncoder, v: WorldView) { if (!this.ready) return; let s = this.seen.get(v); if (!s) this.seen.set(v, s = [new Seen(), new Seen()]); s[0].choose(this.town.houses.tiles, v, reach(v, FAR)); s[1].choose(this.town.boxes.tiles, v, v.target === 'main' ? SMALL * (v.data.f[83] ? 1 : 1) : v.target === 'cube' ? 40 : 110); if (v.target === 'main') { this.triangles = 0; for (let i = 0; i < s[0].n; i++) this.triangles += s[0].all[i].t.count / 3; for (let i = 0; i < s[1].n; i++) this.triangles += s[1].all[i].t.count * 12; } }
  draw(pass: GPURenderPassEncoder, v: WorldView) { const s = this.seen.get(v); if (!this.ready || !s) return; pass.setBindGroup(1, v.around); pass.setBindGroup(2, this.town.group); pass.setPipeline(this.town.pipe('face', v)); pass.setVertexBuffer(0, this.vb); pass.setIndexBuffer(this.ib, 'uint32'); for (let i = 0; i < s[0].n; i++) pass.drawIndexed(s[0].all[i].t.count, 1, s[0].all[i].t.first); if (!s[1].n) return; pass.setPipeline(this.town.pipe('box', v)); pass.setVertexBuffer(0, this.bb); for (let i = 0; i < s[1].n; i++) pass.draw(36, s[1].all[i].t.count, 0, s[1].all[i].t.first); }
}

interface Group { shape: Shape; first: number; count: number; stage: boolean }
interface Square extends Tile { groups: Group[] }
/** Colours of containers follow those of the cars in PAINTS (town_things.wgsl). */
const paintOf = (t: Thing) => (t.type === 'container' ? 10 + t.variant % 6 : t.type === 'car' ? t.number % 10 : 0);
/** Not worth a shadow or a place in a reflection. */
const TINY = new Set(['bin', 'hydrant', 'mail', 'name', 'bollard', 'bikes', 'table', 'string', 'chevron', 'sign']);

/** Lamps, signals, signs, parked cars … What the car hits flies like the posts of the other places (props.ts). */
export class TownThings extends Props {
  private sb!: GPUBuffer; private si!: GPUBuffer; private seenOf = new Map<WorldView, { g: Group; lod: number }[]>(); private skids: Skids; private blink = -1;
  constructor(R: Renderer, private town: Town) {
    super(R); this.skids = new Skids(R, town);
  }

  override async load(loader: Loader) { const d = this.R.gpu.device, s = this.town.shapes; this.sb = bufferOf(d, s.vb, GPUBufferUsage.VERTEX, 'shapes of the city'); this.si = bufferOf(d, s.ib, GPUBufferUsage.INDEX, 'shapes of the city'); await this.town.open(loader); await Promise.all([this.town.ready('thing'), this.skids.load()]); this.ready = true; }
  override piece(solid: number): Piece | undefined { const q = this.town.slots.get(solid), s = q && this.town.track.solids[solid]; if (!q || s?.kind !== 'breaks') return undefined; const t = q.thing, h = q.shape.height, half = t.type === 'barrier' ? 1 : t.type === 'bench' ? .9 : t.type === 'chevron' ? .75 : Math.max(.05, Math.min(q.shape.r, 1.3) * (/lamp|signal|sign|name|flag/.test(t.type) ? .12 : .8)); return { solid, type: t.type === 'lamp' || t.type === 'signal' || t.type === 'name' || t.type === 'flag' ? 'pole' : t.type, x: t.x, y: t.y, z: this.town.things[q.slot * 16 + 11], height: h, half, top: [0, 0, h], side: [Math.cos(t.yaw), -Math.sin(t.yaw), 0] }; }
  override setPiece(solid: number, m: ArrayLike<number> | null) {
    const q = this.town.slots.get(solid); if (!q) return; const f = this.town.things, o = q.slot * 16, t = q.thing; if (!m) this.town.stand(f, q.slot, t, f[o + 15], f[o + 15]); else { const c = Math.cos(t.yaw), s = Math.sin(t.yaw); for (let r = 0; r < 3; r++) { f[o + r * 4] = m[r] * c - m[4 + r] * s; f[o + r * 4 + 1] = m[r] * s + m[4 + r] * c; f[o + r * 4 + 2] = m[8 + r]; f[o + r * 4 + 3] = m[12 + r]; } } this.R.gpu.queue.writeBuffer(this.town.instances, o * 4, f as BufferSource, o, 16);
  }
  override reset() { for (const s of this.thrown.keys()) this.setPiece(s, null); super.reset(); this.skids.clear(); }
  override prepare(i?: FrameInput) { if (!this.ready) return; if (i) { this.fly(i); this.skids.step(i); } const b = this.town.track.all ? 0 : 1; if (b !== this.blink && this.R.ambient) { this.blink = b; this.R.gpu.queue.writeBuffer(this.R.ambient.params, 7 * 4, new Float32Array([b])); } }

  override cull(_: GPUCommandEncoder, v: WorldView) {
    if (!this.ready) return; let L = this.seenOf.get(v); if (!L) this.seenOf.set(v, L = []); let n = 0, tris = 0; const f = v.data.f, c = v.data.pos, main = v.target === 'main', shadow = v.target === 'shadow', long = main ? Math.min(1, Math.max(f[75] / .65, .2)) : 1, stage = !this.town.track.all;
    for (const q of this.town.squares) { const x = q.x - c[0], y = q.y - c[1], z = q.z - c[2], dist = (Math.sqrt(x * x + y * y + z * z) - q.r) * long; if (dist > (main ? 2600 : v.far) || !inView(f, x, y, z, q.r)) continue; for (const g of q.groups) { const s = g.shape; if (g.stage && !stage) continue; if (shadow ? this.town.tiny.has(s) : dist > (main ? s.far : Math.min(s.far, 150)) || (!main && this.town.tiny.has(s))) continue; const lod = main && dist < s.near ? 0 : 1, e = L[n] ??= { g, lod }; e.g = g; e.lod = lod; n++; tris += s.lods[lod].count / 3 * g.count; } }
    L.length = n; if (main) this.triangles = tris;
  }
  override draw(pass: GPURenderPassEncoder, v: WorldView) { const L = this.seenOf.get(v); if (!this.ready || !L?.length) return; pass.setBindGroup(1, v.around); pass.setBindGroup(2, this.town.group); pass.setPipeline(this.town.pipe('thing', v)); pass.setVertexBuffer(0, this.sb); pass.setIndexBuffer(this.si, 'uint32'); for (const { g, lod } of L) { const l = g.shape.lods[lod]; pass.drawIndexed(l.count, g.count, l.first, 0, g.first); } }
  late(pass: GPURenderPassEncoder, v: WorldView) { if (this.ready && v.target === 'main') this.skids.draw(pass, v); }
}

/** Black lines where the tyres slid over dry tarmac: the last few thousand pieces, a third of a metre each. */
class Skids {
  private static MOST = 7000; private vb: GPUBuffer; private pipe: GPURenderPipeline | null = null; private n = 0; private full = false; private last = [0, 1, 2, 3].map(() => ({ x: 0, y: 0, z: 0, lx: 0, ly: 0, rx: 0, ry: 0, k: 0, on: false })); private quad = new Float32Array(30);
  constructor(private R: Renderer, private town: Town) { this.vb = R.gpu.device.createBuffer({ size: Skids.MOST * 120, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST, label: 'tyre marks' }); }
  clear() { this.n = 0; this.full = false; for (const q of this.last) q.on = false; }
  step(i: FrameInput) {
    const c = i.state; if (!c || i.dt <= 0) return; const dry = (i.wet ?? 1) < .3 && (i.cover ?? 0) < .3; for (let k = 0; k < 4; k++) {
      const w = c.wheels[k], q = this.last[k], slip = Math.hypot(w.slipLat, w.slipLong), dark = dry && w.contact && w.soft < .3 ? Math.min(1, Math.max(0, (slip - 1.6) / 7)) * Math.min(1.2, w.load / 3200) : 0, gone = Math.hypot(w.x - q.x, w.y - q.y); if (dark < .04 || gone > 3) { q.on = false; q.x = w.x; q.y = w.y; if (dark < .04) continue; } if (gone < .3 && q.on) continue;
      const T = this.town.track, z = T.ground(w.x, w.y) + .006, dx = w.x - q.x, dy = w.y - q.y, l = Math.hypot(dx, dy) || 1, wide = .095 + .05 * Math.abs(dx * Math.cos(c.yaw) - dy * Math.sin(c.yaw)) / l, nx = dy / l * wide, ny = -dx / l * wide, a = [w.x - nx, w.y - ny], b = [w.x + nx, w.y + ny];
      if (q.on) { const v = (x: number, y: number, h: number, u: number, e: number) => [x, y, h, u, e]; this.quad.set([...v(q.lx, q.ly, q.z, -1, q.k), ...v(q.rx, q.ry, q.z, 1, q.k), ...v(b[0], b[1], z, 1, dark), ...v(q.lx, q.ly, q.z, -1, q.k), ...v(b[0], b[1], z, 1, dark), ...v(a[0], a[1], z, -1, dark)]); this.R.gpu.queue.writeBuffer(this.vb, this.n * 120, this.quad); this.n = (this.n + 1) % Skids.MOST; if (!this.n) this.full = true; }
      q.lx = a[0]; q.ly = a[1]; q.rx = b[0]; q.ry = b[1]; q.z = z; q.k = dark; q.x = w.x; q.y = w.y; q.on = gone < 3;
    }
  }
  draw(pass: GPURenderPassEncoder, v: WorldView) {
    const n = this.full ? Skids.MOST : this.n; if (!n || !this.pipe) return;
    pass.setBindGroup(1, v.around); pass.setBindGroup(2, this.town.group); pass.setPipeline(this.pipe); pass.setVertexBuffer(0, this.vb); pass.draw(n * 6);
  }
  async load() {
    const d = this.R.gpu.device, module = this.town.shared('thing', thingCode); this.pipe = await d.createRenderPipelineAsync({ label: 'tyre marks', layout: d.createPipelineLayout({ bindGroupLayouts: [this.R.frameLayout, this.R.aroundLayout, this.town.layout] }), vertex: { module, entryPoint: 'skid_vs', buffers: [{ arrayStride: 20, attributes: [A('float32x3', 0, 0), A('float32x2', 12, 1)] }] }, fragment: { module, entryPoint: 'skid_fs', targets: [{ format: HDR, blend: { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } } }] }, primitive: { cullMode: 'none' }, depthStencil: depthState(false) });
  }
}
