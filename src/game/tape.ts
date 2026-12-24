/** Memory of a run: the tape for the replay and the ghost of the best run in the browser. */
import type { CarEvent, CarState } from '../types.ts';
import { lerpCar, loadCar, newCarState, storeCar, STATE_SIZE, turn } from '../physics/state.ts';
import { CAR } from '../physics/params.ts';

/** Pictures per second on the tape. */
export const TAPE_HZ = 60;
const PART = TAPE_HZ * 20, MAX = TAPE_HZ * 2700;

export class Tape {
  private parts: Float32Array[] = []; n = 0; readonly events: { t: number; e: CarEvent }[] = []; readonly broken: { t: number; index: number }[] = []; private a = newCarState(); private b = newCarState();
  /** first pictures after the car was put somewhere else: nothing may be blended across them */
  readonly jumps: number[] = [];
  clear() { this.n = 0; this.events.length = this.broken.length = this.jumps.length = 0; }
  /** The next picture shows the car at another place. */
  jump() { if (this.n > 0 && this.jumps[this.jumps.length - 1] !== this.n) this.jumps.push(this.n); }
  timeOf(k: number) { return k / TAPE_HZ; }
  /** Was the car put somewhere else between two times? */
  jumped(a: number, b: number): boolean { if (a > b) return this.jumped(b, a); for (const k of this.jumps) { const t = k / TAPE_HZ; if (t > a && t <= b) return true; } return false; }
  get seconds() { return Math.max(0, this.n - 1) / TAPE_HZ; }
  add(c: CarState) { if (this.n >= MAX) return; const p = this.n / PART | 0; if (!this.parts[p]) this.parts[p] = new Float32Array(PART * STATE_SIZE); storeCar(c, this.parts[p], this.n % PART * STATE_SIZE); this.n++; }
  private get(i: number, o: CarState) { loadCar(this.parts[i / PART | 0], i % PART * STATE_SIZE, o); }
  /** State at the time t (seconds from the beginning of the tape). */
  at(t: number, o: CarState) { const f = Math.min(Math.max(t * TAPE_HZ, 0), Math.max(0, this.n - 1.0001)), i = Math.floor(f); this.get(i, this.a); this.get(Math.min(i + 1, this.n - 1), this.b); lerpCar(this.a, this.b, this.jumps.includes(i + 1) ? 0 : f - i, o); }
}

// ---------------------------------------------------------------- best run
const KEY = 'trollvei84.best', N = 9;
/** Places a second that a ghost remembers: many on a short stage, fewer on a long one, or the browser would soon have no room left. */
const FINE = 15, COARSE = 6, SHORT = 180;
export interface Best { time: number; splits: number[]; ghost: Ghost | null }

/** Place and attitude of the best run. */
export class Ghost {
  readonly data: Float32Array; readonly hz: number;
  constructor(data: Float32Array, hz = FINE) { this.data = data; this.hz = hz; }
  get seconds() { return (this.data.length / N - 1) / this.hz; }
  static from(tape: Tape, t0: number, t1: number): Ghost { const hz = t1 - t0 > SHORT ? COARSE : FINE, n = Math.floor((t1 - t0) * hz) + 2, d = new Float32Array(n * N), c = newCarState(); for (let i = 0; i < n; i++) { tape.at(t0 + i / hz, c); d.set([c.x, c.y, c.z, c.yaw, c.pitch, c.roll, c.s, c.d, c.wheels[0].steer], i * N); } return new Ghost(d, hz); }
  /** Fills a car state for the time t since the start. */
  at(t: number, o: CarState) {
    const D = this.data, HZ = this.hz, m = D.length / N, f = Math.min(Math.max(t * HZ, 0), m - 1.0001), i = Math.floor(f) * N, k = f - Math.floor(f), g = (q: number) => D[i + q] + (D[i + N + q] - D[i + q]) * k; o.t = t; o.x = g(0); o.y = g(1); o.z = g(2); o.yaw = D[i + 3] + turn(D[i + 3], D[i + N + 3]) * k; o.pitch = g(4); o.roll = g(5); o.s = g(6); o.d = g(7);
    o.vx = (D[i + N] - D[i]) * HZ; o.vy = (D[i + N + 1] - D[i + 1]) * HZ; o.vz = (D[i + N + 2] - D[i + 2]) * HZ; o.speed = o.vx * Math.sin(o.yaw) + o.vy * Math.cos(o.yaw); for (let w = 0; w < 4; w++) { const q = o.wheels[w]; q.steer = w < 2 ? g(8) : 0; q.spinVel = o.speed / CAR.tyreR; q.spin = o.s / CAR.tyreR; q.contact = true; }
  }
  /** Time of the ghost at the place s, or null when it never came there. */
  timeAt(s: number): number | null { const D = this.data, m = D.length / N; let a = 0, b = m - 1; if (s <= D[6] || s >= D[b * N + 6]) return null; while (b - a > 1) { const c = (a + b) >> 1; if (D[c * N + 6] < s) a = c; else b = c; } return (a + (s - D[a * N + 6]) / Math.max(D[b * N + 6] - D[a * N + 6], 1e-6)) / this.hz; }

  /** Small for the browser's store: steps in millimetres and angles, 16 bits each. */
  pack(): Int16Array {
    const D = this.data, n = D.length / N, o = new Int16Array(n * N), now = [0, 0, 0, 0], way = [0, 1, 2, 6], q16 = (x: number) => Math.max(-32768, Math.min(32767, Math.round(x))); way.forEach((k, j) => { now[j] = D[k]; });
    for (let i = 0; i < n; i++) { way.forEach((k, j) => { const v = q16((D[i * N + k] - now[j]) * 1e3); o[i * N + k] = v; now[j] += v / 1e3; }); for (const k of [3, 4, 5]) o[i * N + k] = q16(turn(0, D[i * N + k]) / Math.PI * 32767); o[i * N + 7] = q16(D[i * N + 7] * 1e3); o[i * N + 8] = q16(D[i * N + 8] * 3e4); } return o;
  }
  static unpack(o: Int16Array, first: number[], hz: number): Ghost {
    const n = o.length / N, D = new Float32Array(o.length), now = [...first]; for (let i = 0; i < n; i++) { [0, 1, 2, 6].forEach((k, j) => { now[j] += o[i * N + k] / 1e3; D[i * N + k] = now[j]; }); for (const k of [3, 4, 5]) D[i * N + k] = o[i * N + k] / 32767 * Math.PI; D[i * N + 7] = o[i * N + 7] / 1e3; D[i * N + 8] = o[i * N + 8] / 3e4; } return new Ghost(D, hz);
  }
}

const store = () => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };
/** Every car has a best run of its own; that of the first car keeps its old place. */
const keyOf = (car: string) => car === 'varg' ? KEY : `${KEY}.${car}`;
const text = (b: ArrayBufferView) => { const u = new Uint8Array(b.buffer, b.byteOffset, b.byteLength); let t = ''; for (let i = 0; i < u.length; i += 4096) t += String.fromCharCode(...u.subarray(i, i + 4096)); return btoa(t); }, bytes = (t: string) => { const b = atob(t), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
export function loadBest(car = 'varg'): Best | null {
  try { const o = JSON.parse(store()?.getItem(keyOf(car)) ?? 'null'); if (!o || !(o.time > 0) || !Array.isArray(o.splits)) return null; let ghost: Ghost | null = null; if (o.ghost) { const u = bytes(o.ghost); if (o.hz && Array.isArray(o.at) && u.length % (2 * N) === 0) ghost = Ghost.unpack(new Int16Array(u.buffer), o.at, o.hz); else if (!o.hz && u.length % (4 * N) === 0 && u.length > 8 * N) ghost = new Ghost(new Float32Array(u.buffer)); } return { time: o.time, splits: o.splits, ghost }; } catch { return null; }
}
export function saveBest(b: Best, car = 'varg') {
  const S = store(), g = b.ghost, put = (more: object) => S?.setItem(keyOf(car), JSON.stringify({ time: b.time, splits: b.splits, ...more })); if (!S) return;
  // no room left: the time counts more than the ghost
  try { put(g ? { ghost: text(g.pack()), hz: g.hz, at: [g.data[0], g.data[1], g.data[2], g.data[6]] } : { ghost: '' }); } catch { try { put({ ghost: '' }); } catch { /* private window */ } }
}
