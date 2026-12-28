/** Hands and feet: turns keys or sticks into what a driver does with them, and nothing else. Runs with the physics (480 Hz), so it does not depend on the frame rate.
 *
 * There is no help. A key turns the steering wheel to its own side and nowhere else, letting go brings it back to the middle: nobody steers against a slide but the player, nothing follows the road, nothing keeps wheels from spinning or from locking.
 * All that is decided here is how far and how fast a person turns a wheel who can only press a key or not, and how hard he steps on the pedals. The numbers are in params.ts (HANDS), more about it in docs/physics.md. */
import type { DriveInput } from '../types.ts';
import type { Car, Controls } from './car.ts';
import { newControls } from './car.ts';
import { DT, G, HANDS, type CarParams } from './params.ts';
import { atan2, cos, exp, pow } from './num.ts';

export interface DriverMode {
  /** true = the value comes from a stick, wheel or trigger and is passed on more directly */
  analogSteer: boolean; analogPedals: boolean;
  gearbox: 'auto' | 'manual';
  /** the engine is switched off (key T) */
  off?: boolean;
}
export const newInput = (): DriveInput => ({ steer: 0, throttle: 0, brake: 0, handbrake: 0, clutch: 0, shiftUp: false, shiftDown: false, reset: false });

const clamp = (x: number, a: number, b: number) => x < a ? a : x > b ? b : x, toward = (x: number, goal: number, step: number) => x < goal ? Math.min(goal, x + step) : Math.max(goal, x - step);

/** Free drive: which way along the road the car looks, 1 = that of the stage, −1 = back, 0 = across it or far beside it. */
export const wayOn = (c: Car): number => { const k = cos(c.yaw - c.road.heading); return Math.abs(c.d) > 5 || Math.abs(k) < .5 ? 0 : k < 0 ? -1 : 1; };

/** How far a pedal goes down with which the front tyres of this car use a share of 1 of their grip, on the flat and straight on, on the road of this weather. */
export const firm = (p: CarParams): number => { const m = p.bodyMass + 4 * p.cornerMass, mu = p.tarmac.mu, front = m * G * ((p.cgY - p.yRear) + mu * p.cgZ) / p.wheelbase; return mu * front * p.tyreR / (2 * p.brakeFront); };

/** The automatic gearbox in a slide. Below `slow` m/s it is no slide; revs of the driven wheels at which the next gear comes, below which a lower one, and what they may be in it; m/s of the wheels below which it is the first gear; seconds after the handbrake until the rear wheels turn again and tell something. */
const SLIDE = { slow: 6, up: 6400, down: 4300, next: 6600, first: 5, settle: .2 };

export class Driver {
  readonly out: Controls = newControls(); readonly car: Car;
  /** angle that the steering wheel asks of the front wheels, rad, + = right */ wheel = 0;
  private gas = 0; private pedal = 0; private still = 0; private wait = 0; private clutch = 0; private down = false; private readonly firm: number;
  /** the brake key drives backwards */
  reverse = false;

  constructor(car: Car) { this.car = car; this.firm = firm(car.p); }
  reset() { this.wheel = this.gas = this.pedal = this.still = this.wait = this.clutch = 0; this.reverse = this.down = false; const o = this.out; o.steer = o.throttle = o.brake = o.handbrake = o.clutch = 0; }

  step(inp: DriveInput, m: DriverMode): Controls {
    this.car.drive.key(!m.off); const c = this.car, o = this.out, p = c.p, H = HANDS, v = c.speed, av = Math.abs(v), x = clamp(inp.steer, -1, 1);
    // ---- steering. So far somebody turns the wheel at this speed: what the tightest bend takes that the road holds, and on top the slip with which the front tyres hold best. Further he would only push the car straight on
    const far = Math.min(p.steerMax, atan2(p.wheelbase * p.tarmac.mu * G, Math.max(av * av, 1)) + p.tarmac.peakY * H.grip + p.steerGive * p.tarmac.mu);
    // The key against a slide: he turns the wheel nearly to where the front axle goes, and it comes back through his hands with the car. A key has no half way, so this is decided here, and only while the player holds that key; a stick decides for itself
    const turn = -c.rot[2], free = v > 3 ? atan2(c.sideSpeed + turn * (p.yFront - p.cgY), v) : 0, tail = v > 3 ? atan2(turn * (p.cgY - p.yRear) - c.sideSpeed, v) : 0, slid = !m.analogSteer && x * tail < 0 ? clamp(Math.abs(tail) / H.slid - 1, 0, 1) : 0;
    const most = x * free > 0 ? clamp(Math.abs(free) * (m.analogSteer ? 1 : H.counter), far * (1 - slid), p.steerMax) : far;
    if (m.analogSteer) this.wheel += clamp((Math.sign(x) * pow(Math.abs(x), 1.35) * most - this.wheel) * (1 - exp(-DT / H.lag)), -H.flick * 1.5 * DT, H.flick * 1.5 * DT);
    else this.wheel = toward(this.wheel, x * most, (x === 0 ? Math.min(Math.max(far, Math.abs(this.wheel)) / H.home, H.flick) : x * this.wheel < 0 || slid > 0 || most > far ? H.flick : Math.min(far / H.turn, H.flick)) * DT);
    o.steer = this.wheel;

    // ---- pedals; with the automatic gearbox the brake key drives backwards after a stop
    let gas = clamp(inp.throttle, 0, 1), brake = clamp(inp.brake, 0, 1);
    if (m.gearbox === 'auto') {
      this.still = av < .6 ? this.still + DT : 0; const pressed = brake > .1 && !this.down; this.down = brake > .1;
      if (!this.reverse && this.still > .12 && brake > .1 && gas < .1 && (pressed || this.still > .45) && inp.handbrake < .5) this.reverse = true; else if (this.reverse && gas > .1 && v > -1.2) this.reverse = false; if (this.reverse) { const g = gas; gas = brake; brake = g; }
    } else this.reverse = false;
    if (m.analogPedals) { this.gas = gas; this.pedal = brake; } else { this.gas = toward(this.gas, gas, DT / (gas < this.gas ? H.gasOff : inp.handbrake > .1 || Math.abs(tail) > 2 * H.slid ? H.stab : H.gas)); this.pedal = toward(this.pedal, brake, DT / (brake > this.pedal ? H.brake : H.brakeOff)); }
    o.throttle = this.gas; o.brake = this.pedal * Math.min(1, this.firm * (m.analogPedals ? H.floor : H.stop)); o.handbrake = inp.handbrake;

    // ---- clutch: held before the start, let in quickly at the start
    const D = c.drive, hold = inp.clutch > .5; this.clutch = hold ? 1 : toward(this.clutch, 0, DT / .16); o.clutch = Math.max(this.clutch, inp.clutch); if (hold && av < 1) o.throttle = Math.min(o.throttle, clamp((4700 - D.rpm) / 500, 0, 1));
    // ---- gears
    this.wait -= DT;
    if (m.gearbox === 'auto') this.automatic(o, brake, av, hold); else if (inp.shiftUp) D.shift(1); else if (inp.shiftDown) { const to = D.gear - 1, over = to >= 1 ? av / p.top[to - 1] * 8200 : 0; if (over < 8600 && (to >= 0 || av < 3)) D.shift(-1); }
    return o;
  }

  private automatic(o: Controls, brake: number, av: number, hold: boolean) {
    const c = this.car, D = c.drive, p = c.p; if (D.shifting) return; const g = D.gear, across = Math.abs(c.sideSpeed), V = Math.sqrt(across * across + av * av);
    // The handbrake opens the clutch or stops the rear wheels, so the revs say nothing about the road now. The hand uses the time: the gear in which the car goes on afterwards, so that no change of gear takes the drive away when the foot goes down
    if (o.handbrake > .1 && g > 1 && V > SLIDE.slow && !this.reverse && !hold) { let to = 2; while (to < g && V / p.top[to - 1] * 8200 > SLIDE.next) to++; if (to < g) D.shift(-1, to); this.wait = SLIDE.settle; return; }
    if (this.wait > 0) return;
    if (this.reverse) { if (g !== -1 && av < 1.5) { D.shift(-1, -1); this.wait = .3; } return; } if (g < 1) { if (av < 2.5 || c.speed > 0) { D.shift(1, 1); this.wait = .3; } return; } if (hold) return;
    const rpm = D.rpm, at = (q: number) => av / p.top[q - 1] * 8200, side = across / Math.max(av, 4);
    // Sideways with the foot down only the driven wheels tell what the engine can do: they turn faster than the car goes along itself, or far slower. When their revs fall, at once into the gear that pulls
    if (V > SLIDE.slow && across > .34 * V && o.throttle > .5) {
      const w = c.spinV, U = Math.max(0, p.frontShare * (w[0] + w[1]) + (1 - p.frontShare) * (w[2] + w[3])) * .5 * p.tyreR, turns = (q: number) => U / p.top[q - 1] * 8200;
      let most = 2; while (most < 6 && p.top[most - 1] * .96 < V * V / Math.max(av, .55 * V) * 1.08) most++;                // wheels that only spin on snow need no higher gear than the way of the car asks for
      if (g < most && turns(g) > SLIDE.up && rpm > SLIDE.up) { D.shift(1); this.wait = .22; }
      else if (g > 1 && turns(g) < SLIDE.down) { let to = U < SLIDE.first ? 1 : 2; while (to < g && turns(to) > SLIDE.next) to++; if (to < g) { D.shift(-1, to); this.wait = .3; } }
      return;
    }
    if (g < 6 && rpm > 7650 && at(g + 1) > 4300 && c.air < .02 && brake < .1) { D.shift(1); this.wait = .28; }
    else if (g > 1 && at(g - 1) < (brake > .15 ? 6900 : o.throttle > .5 ? 5300 - 700 * Math.min(1, side * 3) : 4700) && at(g) < 6200) { D.shift(-1); this.wait = brake > .15 ? .20 : .35; }
  }
}
