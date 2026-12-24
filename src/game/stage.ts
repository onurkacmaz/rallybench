/** Plan of the stage: start, finish, pace notes. */
import { centrePoint, type Track } from '../world/track.ts';
import type { MapTrack } from '../world/map.ts';

/** The road of the film: place of the car (its middle) at the start and where the clock stops; behind the finish 104 m are left to brake. Every other road tells it by itself: Track.start, finish, splits. */
export const START = 10, FINISH = 1500;
/** Split times are taken at these fractions of the whole stage (s = 401, 802, 1203). */
export const SPLITS = [.25, .5, .75];

// ---------------------------------------------------------------- pace notes
export interface Note {
  /** where the corner begins and ends */
  s0: number; s1: number;
  /** 1 = hairpin … 6 = nearly flat; 0 = no corner (jump, water) */
  grade: number; side: number; radius: number; text: string;
}
/** Radius below which a corner gets a grade; the same table as the map of the interface (src/ui/map.ts). */
const GRADES = [[52, 1], [70, 2], [92, 3], [135, 4], [205, 5]] as const;
const gradeOf = (r: number) => { for (const [a, g] of GRADES) if (r < a) return g; return 6; };

/** Reads the road like a co-driver: every stretch with a clear bend becomes a corner, graded by its tightest radius. On a map all roads are read, each of them from its beginning to its end. */
export function paceNotes(track: Track): Note[] { const roads = (track as unknown as Partial<MapTrack>).roads; return roads ? roads.flatMap(r => read(track, r.s0, r.length)) : read(track, 0, track.length); }
function read(track: Track, from: number, length: number): Note[] {
  const P = centrePoint(), ds = 1, n = Math.floor(length / ds), k = new Float64Array(n), z = new Float64Array(n), out: Note[] = []; for (let i = 0; i < n; i++) { track.sample(from + i * ds, P); k[i] = P.curvature; z[i] = P.z; }
  for (let i = 0; i < n;) {
    const limit = 1 / 420; if (Math.abs(k[i]) < limit) { i++; continue; } const side = Math.sign(k[i]); let j = i, turn = 0, top = 0; while (j < n && k[j] * side > limit * .7) { turn += Math.abs(k[j]) * ds; top = Math.max(top, Math.abs(k[j])); j++; }
    if (turn > .10) {
      // begin and end where a third of the tightest curvature is reached
      let a = i, b = j - 1; while (a < b && Math.abs(k[a]) < top / 3) a++; while (b > a && Math.abs(k[b]) < top / 3) b--; const R = 1 / top, grade = gradeOf(R), mean = (p: number, q: number) => { let m = 0, c = 0; for (let e = p; e < q; e++) { m += Math.abs(k[e]); c++; } return m / Math.max(c, 1); };
      const square = grade === 1 && turn < 2.05 && track.wide > 100;      // the corner of two streets
      let text = square ? `square ${side < 0 ? 'left' : 'right'}` : grade === 1 ? `hairpin ${side < 0 ? 'left' : 'right'}` : `${grade} ${side < 0 ? 'left' : 'right'}`; if (b - a > 82) text += ' long'; if (square) text += ''; else if (mean(a + (b - a) * .6 | 0, b) > 1.25 * mean(a, a + (b - a) * .4 | 0)) text += ' tightens'; else if (mean(a + (b - a) * .6 | 0, b) < .72 * mean(a, a + (b - a) * .4 | 0)) text += ' opens';
      out.push({ s0: from + a * ds, s1: from + b * ds, grade, side, radius: R, text });
    } i = j;
  }
  // what else a driver wants to hear
  const jumps = from || !track.meta.jump ? [] : [track.meta.jump]; if (track.endless) crests(z, k, jumps, from); for (const jump of jumps) out.push({ s0: jump - 6, s1: jump + 6, grade: 0, side: 0, radius: 0, text: 'jump, stay straight' });
  const over = (s0: number, s1: number) => { let m = 0; for (let s = s0 - 12; s < Math.min(s1, s0 + 25); s += 2) m = Math.max(m, 2 * track.profile(s) - track.profile(s - 14) - track.profile(s + 14)); return m; };
  out.sort((a, b) => a.s0 - b.s0); for (let i = 0; i < out.length; i++) { const c = out[i]; if (!c.grade) continue; if (over(c.s0, c.s1) > .75) c.text += ' over crest'; const q = out[i + 1]; if (q && q.grade && q.s0 - c.s1 < 32) c.text += ` into ${q.grade === 1 ? q.text.split(' ')[0] : q.grade} ${q.side < 0 ? 'left' : 'right'}`; }
  return out;
}
/** Crests on straight road that lift a fast car. */
function crests(z: Float64Array, k: Float64Array, out: number[], from: number) { for (let i = 20; i < z.length - 20; i++) { const c = (2 * z[i] - z[i - 6] - z[i + 6]) / 36; if (c < .0088 || Math.abs(k[i]) > 1 / 260) continue; if (!out.some(s => Math.abs(s - from - i) < 60)) out.push(from + i); i += 40; } }
