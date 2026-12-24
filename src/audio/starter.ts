/** Switching the engine on and off. The engine itself is heard from engine.ts, whose firings follow the revs down to the last one; here is what else belongs to it:
 *  on: the solenoid throws the pinion in, the starter whines in the teeth of the flywheel and is held up by every compression, runs free for a moment when the engine catches;
 *  off: the crank rocks back and forth against the last compression, the block shakes in its mounts, and for a while the hot pipes tick. */
import { FRAME, Rand, SR, clip01, sin1 } from './dsp.ts';

const TAU = 2 * Math.PI, /** teeth of the flywheel */ RING = 129, /** compressions per turn of five cylinders */ PRESS = 2.5;
/** One damped tone; the loudest quiet one is taken for a new one. */
class Bell { x = 0; y = 0; c = 0; s = 0; hit(f: number, tau: number, a: number) { const k = Math.exp(-1 / tau / SR); this.c = k * Math.cos(TAU * f / SR); this.s = k * Math.sin(TAU * f / SR); this.x += a; } next() { const x = this.x * this.c - this.y * this.s; this.y = this.x * this.s + this.y * this.c; this.x = x; return this.y; } get busy() { return Math.abs(this.x) + Math.abs(this.y) > 1e-5; } }

export class Starter {
  /** what the engine bay gives off */ readonly out = new Float32Array(FRAME);
  private r = new Rand(77); private bells = Array.from({ length: 10 }, () => new Bell()); private at = 0; private turns = 0; private speed = 0; private gain = 0; private free = 0; private hiss = 0; private rock: { t: number; f: number; a: number }[] = []; private heat = 0; private tick = 9; private state = 1; private low = 0; private jit = 0; private wow = 0;
  clear() { for (const b of this.bells) b.x = b.y = 0; this.gain = this.free = this.speed = this.heat = 0; this.rock.length = 0; this.state = 1; }
  private ring(f: number, tau: number, a: number) { this.bells[this.at = (this.at + 1) % this.bells.length].hit(f, tau, a); }

  /** state = 0 off, 1 runs, 2 is being turned; rpm as heard. -> is there anything to hear? */
  frame(state: number, rpm: number): boolean {
    const o = this.out, dt = FRAME / SR;
    if (state !== this.state) {
      if (state === 2) { this.ring(168, .016, .55); this.ring(910, .006, .30); this.ring(2350, .003, .22); this.heat = 0; }
      if (state === 1 && this.state === 2) this.free = 1;
      if (state === 0) { this.heat = 1; this.tick = 2.2; this.low = 0; this.ring(1250, .004, .07); }
      this.state = state;
    }
    // the last turns: below 330 rpm the engine does not come over the next compression any more and swings back
    if (state === 0 && this.low === 0 && rpm < 330) { this.low = 1; this.rock.push({ t: .02, f: 31, a: .42 }, { t: .15, f: 26, a: .30 }, { t: .30, f: 23, a: .18 }, { t: .47, f: 21, a: .08 }); }
    for (const q of this.rock) if (q.t > 0 && (q.t -= dt) <= 0) { this.ring(q.f * 2, .055, q.a); this.ring(q.f * 5.3, .020, q.a * .35); this.ring(430, .007, q.a * .10); } if (this.rock.length && this.rock.every(q => q.t <= 0)) this.rock.length = 0;
    // hot metal shrinks: a tick now and then, less and less
    if (this.heat > .05 && state === 0) { this.heat *= Math.exp(-dt / 24); if ((this.tick -= dt) <= 0) { this.ring(this.r.range(2300, 4700), .0045, .045 * this.heat * this.r.range(.4, 1)); this.tick = this.r.range(.25, 1.7) / (.25 + this.heat); } }

    const on = state === 2 ? 1 : 0, g0 = this.gain, g1 = this.gain = g0 + (on - g0) * (1 - Math.exp(-dt / (on ? .012 : .045))); this.free *= Math.exp(-dt / .07); const v0 = this.speed, v1 = this.speed = v0 + ((on ? Math.max(rpm, 60) : this.free * 420) - v0) * (1 - Math.exp(-dt / (on ? .02 : .03))), sings = g1 > 1e-3; let any = sings; for (const b of this.bells) any ||= b.busy; if (!any) { o.fill(0); return this.heat > .05 && state === 0; }
    let p = this.turns, h = this.hiss, m = this.jit, w = this.wow; for (let i = 0; i < FRAME; i++) {
      let y = 0; if (sings) {
        const u = i / FRAME, g = g0 + (g1 - g0) * u, v = v0 + (v1 - v0) * u; p += v / 60 / SR; const load = .5 + .5 * sin1(p * PRESS), n = this.r.next() * 2 - 1; h += (n - h) * .35; m += (n - m) * .012; w += (this.r.next() * 2 - 1 - w) * .0035; const mesh = p * RING + m * 1.1 + w * 3.2;
        // the teeth: bright, uneven, louder while they work against a compression; the armature below it
        const bite = sin1(mesh), whine = .50 * bite + .34 * sin1(2 * mesh + .1) + .22 * sin1(3 * mesh + .37) + .12 * sin1(5 * mesh); y = g * (whine * (.07 + .15 * load) * (.75 + 9 * Math.abs(m)) + .07 * sin1(p * RING / 9 * 2 + w) + (n - h) * (.05 + .16 * load) * clip01(.2 + bite) + h * .16 * load + .20 * load * load * sin1(p * PRESS * 5));
      }
      for (const b of this.bells) y += b.next(); o[i] = y;
    } this.turns = p - Math.floor(p / 1000) * 1000; this.hiss = h; this.jit = m; this.wow = w; return true;
  }
}
