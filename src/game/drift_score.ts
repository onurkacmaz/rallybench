/** Points for going sideways. A drift begins at 10 degrees and gives points by angle and speed; the longer it lasts, and the more often the tail goes over to the other side without a pause, the more each of them counts. Whoever drives straight again gets them written down;
 *  whoever hits something, spins or leaves the road for long gets nothing for this drift. */
export const RULES = {
  /** smallest angle, rad, and speed, m/s */ angle: .175, speed: 5,
  /** the angle beyond which more of it gives no more points */ most: .87,
  /** points per metre at 30 degrees */ rate: 10,
  /** seconds that a drift may rest before it ends */ rest: 1.1,
  /** a drift shorter than this is none, s */ least: .5,
  /** the factor grows by .1 in so many seconds, by `flick` with every change of side, up to `top` */ grow: .55, flick: .5, top: 6,
  /** hardest blow that is forgiven (0 … 1); seconds beside the road; angle of a spin, rad */ blow: .12, off: 1.4, spin: 1.75,
};
/** What the instruments show. */
export interface DriftNow {
  /** a drift is running (or resting for a moment) */ on: boolean;
  /** angle in degrees, + = the nose points to the right of the way */ angle: number;
  /** points of the running drift, without the factor; the factor */ points: number; factor: number;
  /** all drifts since the start; the best one of this session or of an earlier one */ total: number; best: number;
  /** the drift that has just ended: its points with the factor, why it was lost, and how long ago, s */ last: number; lost: '' | 'hit' | 'spin' | 'off'; ago: number; /** it is the best one so far */ record: boolean;
}
export const newDrift = (best = 0): DriftNow => ({ on: false, angle: 0, points: 0, factor: 1, total: 0, best, last: 0, lost: '', ago: 99, record: false });

export class DriftScore {
  readonly now: DriftNow; private lasts = 0; private rest = 0; private side = 0; private off = 0; private flicks = 0; private blocked = 0;
  constructor(best = 0) { this.now = newDrift(best); }
  /** The car was put somewhere else: what is running is lost without a word. */
  drop() { this.end(''); this.blocked = 0; }
  /** A new session: everything from zero, the best one stays. */
  clear() { const b = this.now.best; Object.assign(this.now, newDrift(b)); this.end(''); }
  private end(why: DriftNow['lost']) { const n = this.now; n.on = false; n.points = 0; n.factor = 1; this.lasts = this.rest = this.off = this.flicks = 0; this.side = 0; if (why) { n.lost = why; n.last = 0; n.ago = 0; n.record = false; this.blocked = .8; } }

  /** angle between nose and way, rad; speed over the ground, m/s; beside = beside the road; blow = hardest hit of this moment, 0 … 1. -> points that were written down now */
  step(dt: number, angle: number, speed: number, beside: boolean, blow: number): number {
    const n = this.now, R = RULES, a = Math.abs(angle), slides = a > R.angle && speed > R.speed; n.ago += dt; n.angle = speed > 2 ? angle * 180 / Math.PI : 0; this.blocked -= dt;
    if (n.on) { if (blow > R.blow) { this.end('hit'); return 0; } if (a > R.spin && speed > 2) { this.end('spin'); return 0; } this.off = beside ? this.off + dt : Math.max(0, this.off - dt); if (this.off > R.off) { this.end('off'); return 0; } }
    if (slides && this.blocked <= 0) {
      const s = Math.sign(angle); if (!n.on) { n.on = true; this.side = s; } else if (s !== this.side) { this.side = s; this.flicks++; } this.lasts += dt; this.rest = 0;
      n.points += speed * dt * R.rate * Math.min(a, R.most) / (Math.PI / 6); n.factor = Math.min(R.top, 1 + Math.floor(this.lasts / R.grow) * .1 + this.flicks * R.flick); return 0;
    }
    if (!n.on || (this.rest += dt) < R.rest) return 0; const got = this.lasts >= R.least ? Math.round(n.points * n.factor) : 0; this.end(''); if (!got) return 0; n.total += got; n.last = got; n.lost = ''; n.ago = 0; n.record = got > n.best; if (n.record) n.best = got; return got;
  }
}

const KEY = 'trollvei84.drift', store = () => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };
/** Best drift of a car in a weather on a road (sheetOf), kept on this computer. */
export const loadDrift = (sheet: string): number => { const x = Number(store()?.getItem(`${KEY}.${sheet}`)); return x > 0 && x < 1e9 ? Math.round(x) : 0; };
export const saveDrift = (sheet: string, points: number) => { try { store()?.setItem(`${KEY}.${sheet}`, String(points)); } catch { /* private window or no room left */ } };
