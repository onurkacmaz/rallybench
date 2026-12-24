/** Switching the engine on and off. The engine itself is heard from engine.ts, whose firings follow the revs down to the last one; here is what else belongs to it:
 *  on: a recording of a starter that turns an engine until it fires (start.pack, docs/sounds.md). While it plays the engine of the synthesiser is silent, and takes over when it catches;
 *  off: the crank rocks back and forth against the last compression, the block shakes in its mounts, and for a while the hot pipes tick. */
import { type Clips, Player } from './clips.ts';
import { FRAME, Rand, SR } from './dsp.ts';

const TAU = 2 * Math.PI;
/** One damped tone; the loudest quiet one is taken for a new one. */
class Bell { x = 0; y = 0; c = 0; s = 0; hit(f: number, tau: number, a: number) { const k = Math.exp(-1 / tau / SR); this.c = k * Math.cos(TAU * f / SR); this.s = k * Math.sin(TAU * f / SR); this.x += a; } next() { const x = this.x * this.c - this.y * this.s; this.y = this.x * this.s + this.y * this.c; this.x = x; return this.y; } get busy() { return Math.abs(this.x) + Math.abs(this.y) > 1e-5; } }

export class Starter {
  /** what the engine bay gives off */ readonly out = new Float32Array(FRAME);
  /** how much of the synthesised engine is heard at the beginning and at the end of the frame, 0 … 1 */ from = 1; to = 1;
  private r = new Rand(77); private player = new Player([this.out], this.r); private take = 0; private bells = Array.from({ length: 10 }, () => new Bell()); private at = 0; private rock: { t: number; f: number; a: number }[] = []; private heat = 0; private tick = 9; private state = 1; private low = 0;
  give(c: Clips) { this.player.give(c); }
  clear() { for (const b of this.bells) b.x = b.y = 0; this.player.clear(); this.heat = 0; this.rock.length = 0; this.state = 1; this.from = this.to = 1; }
  private ring(f: number, tau: number, a: number) { this.bells[this.at = (this.at + 1) % this.bells.length].hit(f, tau, a); }

  /** state = 0 off, 1 runs, 2 is being turned; rpm as heard. -> is there anything to hear? */
  frame(state: number, rpm: number): boolean {
    const o = this.out, dt = FRAME / SR;
    if (state !== this.state) {
      if (state === 2) { this.take = this.player.play('start', 1, 0, 1, 0); this.heat = 0; }
      if (state === 1 && this.state === 2) this.player.turn(this.take, 0, .75);
      if (state === 0) { this.player.turn(this.take, 0, .06); this.heat = 1; this.tick = 2.2; this.low = 0; this.ring(1250, .004, .07); }
      this.state = state;
    }
    this.from = this.to; this.to += ((state === 2 && this.take ? 0 : 1) - this.to) * (1 - Math.exp(-dt / (state === 2 ? .01 : .16))); if (this.to > .999) this.to = 1;
    // the last turns: below 330 rpm the engine does not come over the next compression any more and swings back
    if (state === 0 && this.low === 0 && rpm < 330) { this.low = 1; this.rock.push({ t: .02, f: 31, a: .42 }, { t: .15, f: 26, a: .30 }, { t: .30, f: 23, a: .18 }, { t: .47, f: 21, a: .08 }); }
    for (const q of this.rock) if (q.t > 0 && (q.t -= dt) <= 0) { this.ring(q.f * 2, .055, q.a); this.ring(q.f * 5.3, .020, q.a * .35); this.ring(430, .007, q.a * .10); } if (this.rock.length && this.rock.every(q => q.t <= 0)) this.rock.length = 0;
    // hot metal shrinks: a tick now and then, less and less
    if (this.heat > .05 && state === 0) { this.heat *= Math.exp(-dt / 24); if ((this.tick -= dt) <= 0) { this.ring(this.r.range(2300, 4700), .0045, .045 * this.heat * this.r.range(.4, 1)); this.tick = this.r.range(.25, 1.7) / (.25 + this.heat); } }
    o.fill(0); let any = this.player.active > 0; this.player.run(); let rings = false; for (const b of this.bells) rings ||= b.busy; if (rings) for (let i = 0; i < FRAME; i++) { let y = 0; for (const b of this.bells) y += b.next(); o[i] += y; } any ||= rings; return any;
  }
}
