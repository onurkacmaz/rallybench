/** The picture side of the game: canvas, renderer and everything that hangs on it. The game and the still pictures of the film both draw through here. */
import type { HudState, Settings } from '../types';
import { DEFAULT_SETTINGS } from '../types';
import type { Gpu } from '../core/gpu';
import type { Loader } from '../core/loader';
import { Renderer } from '../render/renderer';
import type { FrameInput } from '../render/parts';
import { DashDisplay } from '../ui';
import { Stream } from '../render/stream';
import { MapTrack } from '../world/map';
import { TownTrack } from '../world/town';
import { Town } from '../render/town';
import { nextFrame } from './loading';
import type { Track } from '../world/track';
import type { Files } from './files';
import { FilmMoment } from './film';
import { StandMoment } from './stand';
import { FrameBuilder, type Moment, type Overrides } from './frame';
import { inTurn } from './gate';
import { brief, remember, tryOut } from './guard';
import type { Loading } from './loading';
import type { Preset } from './pace';

/** A part of the picture that hooks itself into the renderer: `new C(renderer)`, `await load(loader)`. */
interface Part { name: string; title: string; load: () => Promise<any>; cls: string; weight: number; /** the test picture is taken with sun */ sun?: boolean }
const PARTS: Part[] = [
  { name: 'ground', title: 'Road', load: () => import('../render/ground'), cls: 'Ground', weight: 3 },
  { name: 'props', title: 'Land', load: () => import('../render/props'), cls: 'Props', weight: 1 },
  { name: 'sun', title: 'Sun', load: () => import('../render/sun'), cls: 'Sun', weight: 2, sun: true },
  { name: 'outside', title: 'Car', load: () => import('../render/outside'), cls: 'Outside', weight: 1 },
  { name: 'bits', title: 'Water and smoke', load: () => import('../render/bits'), cls: 'Bits', weight: 1 },
  { name: 'probes', title: 'Reflections', load: () => import('../render/probes'), cls: 'Probes', weight: 1 },
  { name: 'rain', title: 'Rain', load: () => import('../render/windscreen'), cls: 'Windscreen', weight: 1 },
  { name: 'fx', title: 'Water and smoke', load: () => import('../render/fx'), cls: 'Effects', weight: 1 },
];

/** What draws the same things on a map. */
const ON_MAP: Record<string, Partial<Part>> = { ground: { load: () => import('../render/map_ground'), cls: 'MapGround' }, props: { load: () => import('../render/map_props'), cls: 'MapProps' }, sun: { load: () => import('../render/map_sun'), cls: 'MapSun' } };

/** … and in the city. */
const IN_TOWN: Record<string, Partial<Part>> = { ground: { load: () => import('../render/town'), cls: 'TownGround' }, props: { load: () => import('../render/town'), cls: 'TownThings' }, sun: ON_MAP.sun }, HOUSES: Part = { name: 'houses', title: 'Houses', load: () => import('../render/town'), cls: 'TownHouses', weight: 2 };

/** Pixels of all pictures of the car, the plants and the light, for the progress. */
const LIGHT = 370e6;

export class Scene {
  readonly R: Renderer; readonly frame: FrameBuilder; readonly dash = new DashDisplay(); private context: GPUCanvasContext;
  /** pixels of the canvas; shape of the window */
  width = 0; height = 0; aspect = 16 / 9; private wantW = 0; private wantH = 0; private wantAt = 0; private box: ResizeObserver | null = null; private device = [0, 0];
  /** the parts by name; parts that were taken out because they are broken or missing */
  readonly parts = new Map<string, any>();
  readonly missing: string[] = [];
  /** the display has to be drawn again */
  private stale = true; private probe: FilmMoment | null = null; private stand: StandMoment | null = null;

  /** the pieces of a map; null = the road of the film */
  stream: Stream | null = null; /** the city */ town: Town | null = null;

  constructor(readonly gpu: Gpu, readonly canvas: HTMLCanvasElement, private track: Track, over: Overrides, private fixed: { w: number | null; h: number | null }) {
    this.context = canvas.getContext('webgpu')!; this.context.configure({ device: gpu.device, format: gpu.canvasFormat, alphaMode: 'opaque' }); this.R = new Renderer(gpu); this.frame = new FrameBuilder(track, over);
    // the exact number of pixels that the canvas covers on the screen, also with a zoomed page
    try { this.box = new ResizeObserver(e => { const b = e[0].devicePixelContentBoxSize?.[0]; if (b) { this.device[0] = b.inlineSize; this.device[1] = b.blockSize; } }); this.box.observe(canvas, { box: 'device-pixel-content-box' }); } catch { this.box = null; }
  }

  // ---------------------------------------------------------------- parts
  async load(loader: Files, loading: Loading, without: string[]) {
    const R = this.R, d = this.gpu.device, T = this.track; if (T instanceof MapTrack) await loading.run('Map', 3, async () => { const s = this.stream = new Stream(T); await s.start(loader, await R.scatter.reach(loader)); R.useMap(s); }); if (T instanceof TownTrack) await loading.run('City', 3, async () => { const t = this.town = R.town = new Town(R, T); await t.build(nextFrame); }); const had = (n: string) => R.parts.some(p => p.name === n); if (this.track.runMeta?.shots.hero) this.probe = new FilmMoment(this.track); else if (this.stream || this.town) { this.stand = new StandMoment(this.track); }
    inTurn(R.textures, d.queue, n => loading.part('Light', n / LIGHT)); await loading.run('Light', 4, () => R.load(loader)); this.canvas.width = 320; this.canvas.height = 180; R.resize({ width: 320, height: 180, scale: 1 }); this.width = this.height = this.wantW = this.wantH = 0; await this.checkCore(without);
    for (let q of this.town ? [...PARTS.slice(0, 1), HOUSES, ...PARTS.slice(1)] : PARTS) {
      if (without.includes(q.name) || had(q.name)) continue;
      const own = this.stream ? ON_MAP : this.town ? IN_TOWN : {}; if (q.name in own) q = { ...q, ...own[q.name] }; await loading.run(q.title, q.weight, async () => {
        const undo = remember(R, R.main, R.car, R.scatter); let gone = false, why = await tryOut(d, async () => { const C = (await q.load())?.[q.cls]; if (!C) { gone = true; throw new Error('no file'); } const p = new C(R, this.stream ?? this.town); await p.load(loader).catch((e: unknown) => { gone = /^Error: 404/.test(String(e)); throw e; }); if (typeof p.draw === 'function' && !had(q.name)) R.parts.unshift(p); this.parts.set(q.name, p); });
        why ||= await this.test(q.sun); if (!why) return; undo(); this.parts.delete(q.name); this.missing.push(q.name); if (gone) console.warn(`${q.name}: not there yet: ${brief(why)}`); else console.error(`${q.name} is broken and stays out: ${brief(why)}`);
      });
    }
  }
  /** Two small pictures behind the loading screen, from the seat and from outside. Returns what the graphics card complains about. */
  private async test(sun = false): Promise<string> { const S = this.stand; if (S) { for (const outside of [false, true]) { const why = await tryOut(this.gpu.device, () => { S.set(sun, outside); for (let k = 0; k < 2; k++) this.draw(S, S.hud, DEFAULT_SETTINGS, k / 60, 1 / 60, true); }); if (why) return why; } return ''; } const P = this.probe; if (!P) return ''; for (const mode of ['cockpit', 'trackside'] as const) { const why = await tryOut(this.gpu.device, () => { P.set(sun ? 560 : 150); if (mode === 'trackside') { P.view.mode = mode; P.view.inCar = null; P.view.matrix[14] += .9; } for (let k = 0; k < 2; k++) this.draw(P, P.hud, DEFAULT_SETTINGS, k / 60, 1 / 60, true); }); if (why) return why; } return ''; }
  /** The parts that the renderer loads by itself: film, car, plants. Whichever is broken goes. */
  private async checkCore(without: string[]) {
    const R = this.R, off: Record<string, () => void> = { film: () => { R.useFilm = false; }, plants: () => { const k = R.parts.findIndex(p => p.name === 'plants'); if (k >= 0) R.parts.splice(k, 1); }, car: () => { R.car.car.sets.clear(); R.car.options.hull = false; } }; for (const n of without) off[n]?.();
    let why = await this.test(true); if (!why) return; for (const n of ['film', 'plants', 'car']) { const undo = remember(R, R.main, R.car), sets = new Map(R.car.car.sets); off[n](); const now = await this.test(true); if (!now) { this.missing.push(n); console.error(`${n} is broken and stays out: ${brief(why)}`); return; } undo(); R.car.options.hull = true; for (const [k, v] of sets) R.car.car.sets.set(k, v); }
    console.error('the picture is broken: ' + brief(why, 800));
  }

  // ---------------------------------------------------------------- picture
  private lod = 1;
  /** How fine everything is that does not belong to the size of the picture. */
  quality(q: Preset) {
    this.lod = q.lod; const p = this.parts.get('probes')?.options, b = this.parts.get('sun')?.beams; if (p) { p.mirrorScale = q.mirror; p.lod = q.mirrorLod; } if (b) b.steps = q.beams; this.R.car.options.shadowLod = q.shadowLod;
  }
  /** The picture follows the size of the window; size and scale: see pace.ts. While somebody pulls at the window the old one is stretched. Returns true when the size has changed. */
  fit(maxPixels: number, size: number, scale: number, now: number): boolean {
    const c = this.canvas, cw = c.clientWidth || 1, ch = c.clientHeight || 1, dpr = devicePixelRatio || 1; this.aspect = this.fixed.w && this.fixed.h ? this.fixed.w / this.fixed.h : cw / ch;
    let w = this.fixed.w ?? (this.device[0] && Math.abs(this.device[0] - cw * dpr) < 2 ? this.device[0] : Math.round(cw * dpr)), h = this.fixed.h ?? (this.device[1] && Math.abs(this.device[1] - ch * dpr) < 2 ? this.device[1] : Math.round(ch * dpr));
    if (!this.fixed.w) { const k = Math.min(1, maxPixels / Math.max(w, h), this.gpu.device.limits.maxTextureDimension2D / Math.max(w, h)); w *= k; h *= k; }
    if (Math.abs(w - this.wantW) > .5 || Math.abs(h - this.wantH) > .5) { this.wantAt = this.wantW ? now + 140 : now; this.wantW = w; this.wantH = h; } if (now < this.wantAt) return false;
    w = Math.max(16, Math.round(w * size)); h = Math.max(16, Math.round(h * size)); const changed = w !== this.width || h !== this.height; if (changed) { this.width = c.width = w; this.height = c.height = h; } if (changed || this.R.opt.scale !== scale) this.R.resize({ width: w, height: h, scale }); return changed;
  }

  /** One picture. */
  draw(g: Moment, hud: HudState, st: Settings, time: number, dt: number, calm = false): FrameInput {
    this.stream?.update(g.view.matrix[12], g.view.matrix[13], performance.now());
    if (this.dash.draw(g.car, hud) || this.stale) { this.R.car.setScreen(this.dash.canvas); this.stale = false; }
    const i = this.frame.build(g, st, time, dt, this.aspect, this.lod, calm); this.R.render(i, this.context.getCurrentTexture().createView()); return i;
  }
  /** A new run or a jump of the car: the glass is as wet as it has to be there, the air behind the car is clear. */
  restart(g: Moment) { this.parts.get('rain')?.restart?.(g.weather.rain, g.car.speed, g.weather.damp); this.parts.get('fx')?.reset?.(); }
  get wiperPhase(): number | undefined { return this.parts.get('rain')?.wiperPhase; }
  /** Everything that was sent to the graphics card is done. */
  done() { return this.gpu.queue.onSubmittedWorkDone(); }
}
