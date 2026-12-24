/** The map of a place whose roads never end: a small one that turns with the car, and the whole of it on a key. Drawn on canvas out of the lines that the track gives (MapView). */
import type { HudState, MapView } from '../types';
import { h } from './dom';

const BONE = '#efeadd', SIGN = '#f7b71d', FAINT = 'rgba(239,234,221,.42)', PLATE = 'rgba(6,9,8,.56)', BLOCK = 'rgba(239,234,221,.13)', SQUARE = '#4a463c', WATER = 'rgba(86,142,178,.42)', PARK = 'rgba(112,158,92,.30)';
/** Metres from the car to the upper edge of the small map, slow and fast. */
const NEAR = 190, FAR = 380;

export class RollMap {
  /** the small one belongs to the instruments; the large one lies over everything */
  readonly el = h('div', 'roll'); readonly big = h('div', 'atlas'); private small = h('canvas'); private large = h('canvas'); private view: MapView | null = null; private roads = new Path2D(); private wide: [Path2D, number][] = []; private stage = new Path2D(); private fills: [Path2D, string][] = []; private last = 0; private box = [0, 0, 1, 1]; private reach = NEAR; private shown = false;

  constructor() { this.el.append(this.small); this.big.append(this.large, h('span', '', 'M closes the map')); }
  get there() { return !!this.view; }

  set(v: MapView) {
    this.view = v; this.roads = new Path2D(); this.wide = []; this.stage = new Path2D(); this.fills = []; const line = (p: Path2D, x: ArrayLike<number>, y: ArrayLike<number>, close = false) => { for (let i = 0; i < x.length; i++) if (i) p.lineTo(x[i], y[i]); else p.moveTo(x[i], y[i]); if (close) p.closePath(); };
    const by = new Map<number, Path2D>(); for (const r of v.roads) { let p = by.get(r.wide); if (!p) by.set(r.wide, p = new Path2D()); line(p, r.x, r.y); line(this.roads, r.x, r.y); } this.wide = [...by].map(([w, p]) => [p, w]); line(this.stage, v.stage.x, v.stage.y);
    for (const [kind, color] of [['water', WATER], ['park', PARK], ['block', BLOCK], ['square', SQUARE]] as const) { const p = new Path2D(); for (const a of v.areas) if (a.kind === kind) line(p, a.x, a.y, true); this.fills.push([p, color]); }
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const r of [...v.roads, v.stage]) for (let i = 0; i < r.x.length; i++) { x0 = Math.min(x0, r.x[i]); x1 = Math.max(x1, r.x[i]); y0 = Math.min(y0, r.y[i]); y1 = Math.max(y1, r.y[i]); } this.box = [x0, y0, x1, y1];
  }
  /** The large map comes and goes. */
  open(on: boolean) { if (on === this.shown) return; this.shown = on; this.big.classList.toggle('on', on); this.last = 0; }
  get isOpen() { return this.shown; }

  update(s: HudState) {
    const v = this.view, now = performance.now(); if (!v || now - this.last < 33) return; this.last = now; const x = s.x ?? 0, y = s.y ?? 0, a = s.yaw ?? 0; this.reach += (NEAR + (FAR - NEAR) * Math.min(1, s.speed / 38) - this.reach) * .04;
    const c = this.size(this.small); if (c) { const w = c.canvas.width, k = w * .68 / this.reach; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, w, w); c.save(); c.beginPath(); c.roundRect(0, 0, w, w, w * .06); c.clip(); c.fillStyle = PLATE; c.fillRect(0, 0, w, w); const ca = Math.cos(a), sa = Math.sin(a);
      // north is up in the world: turned so that the car looks up
      c.setTransform(k * ca, k * sa, k * sa, -k * ca, w / 2 - k * (ca * x + sa * y), w * .68 - k * (sa * x - ca * y)); this.lines(c, k, w / 250, !s.free, 1); c.restore(); this.marks(c, (px, py) => [w / 2 + k * (ca * (px - x) + sa * (py - y)), w * .68 + k * (sa * (px - x) - ca * (py - y))], w / 250, w, !s.free); this.arrow(c, w / 2, w * .68, 0, w / 250 * 9); }
    if (!this.shown) return; const b = this.size(this.large); if (!b) return; const w = b.canvas.width, H = b.canvas.height, [x0, y0, x1, y1] = this.box, m = w * .035, k = Math.min((w - 2 * m) / (x1 - x0), (H - 2 * m) / (y1 - y0)), ox = w / 2 - k * (x0 + x1) / 2, oy = H / 2 + k * (y0 + y1) / 2, u = w / 860;
    b.setTransform(1, 0, 0, 1, 0, 0); b.clearRect(0, 0, w, H); b.setTransform(k, 0, 0, -k, ox, oy); this.lines(b, k, u, true, .8); b.setTransform(1, 0, 0, 1, 0, 0); this.marks(b, (px, py) => [ox + k * px, oy - k * py], u * 1.25, 0, true, true); this.arrow(b, ox + k * x, oy - k * y, a, u * 13);
  }

  private size(e: HTMLCanvasElement): CanvasRenderingContext2D | null { const r = devicePixelRatio || 1, w = Math.round(e.clientWidth * r), q = Math.round(e.clientHeight * r); if (!w || !q) return null; if (e.width !== w || e.height !== q) { e.width = w; e.height = q; } return e.getContext('2d'); }
  /** k = pixels per metre, u = pixels per step of the layout. */
  private lines(c: CanvasRenderingContext2D, k: number, u: number, stage: boolean, thick: number) {
    for (const [p, color] of this.fills) { c.fillStyle = color; c.fill(p); } c.lineJoin = c.lineCap = 'round'; for (const [p, w] of this.wide) { const real = Math.max(w, 3.2 * thick * u / k); c.strokeStyle = 'rgba(6,9,8,.6)'; c.lineWidth = real + 3 * u / k; c.stroke(p); } for (const [p, w] of this.wide) { c.strokeStyle = stage ? FAINT : BONE; c.lineWidth = Math.max(w * .8, 2.8 * thick * u / k); c.stroke(p); }
    if (stage) { c.strokeStyle = BONE; c.lineWidth = Math.max(4 * thick * u / k, 1); c.stroke(this.stage); }
  }
  private marks(c: CanvasRenderingContext2D, at: (x: number, y: number) => number[], u: number, edge: number, stage: boolean, names = false) {
    c.textAlign = 'center'; c.textBaseline = 'middle'; for (const m of this.view!.marks) { if (m.kind !== 'place' && !stage) continue; const [x, y] = at(m.x, m.y); if (edge && (x < 0 || y < 0 || x > edge || y > edge)) continue; if (m.kind === 'place') { if (!names) continue; c.font = `600 ${11 * u}px Trollvei, sans-serif`; c.lineWidth = 3 * u; c.strokeStyle = 'rgba(6,9,8,.8)'; c.fillStyle = BONE; c.strokeText(m.name ?? '', x, y); c.fillText(m.name ?? '', x, y); continue; } c.beginPath(); c.arc(x, y, (m.kind === 'split' ? 4 : 6) * u, 0, 7); c.fillStyle = m.kind === 'finish' ? '#c8281e' : m.kind === 'start' ? SIGN : BONE; c.strokeStyle = '#0b0e0d'; c.lineWidth = 2 * u; c.fill(); c.stroke(); }
  }
  private arrow(c: CanvasRenderingContext2D, x: number, y: number, a: number, r: number) { c.save(); c.translate(x, y); c.rotate(a); c.beginPath(); c.moveTo(0, -r); c.lineTo(r * .72, r * .8); c.lineTo(0, r * .4); c.lineTo(-r * .72, r * .8); c.closePath(); c.fillStyle = SIGN; c.strokeStyle = '#0b0e0d'; c.lineWidth = r * .22; c.lineJoin = 'round'; c.stroke(); c.fill(); c.restore(); }
}
