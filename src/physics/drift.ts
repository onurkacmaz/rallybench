/** The drift mode: numbers of a car that likes to go sideways, and what hands and right foot of the driver do to keep it there. Only the free drive uses it; a run against the clock is driven without any of this.
 *
 * In the normal game a key asks for side force of the front tyres and the hands bring a tail back that comes round too far. Here a key together with the gas asks for an angle: so far shall the nose point into the bend. The front wheels turn against the slide by themselves, the foot
 * feeds the rear wheels just as much spin as the angle needs. Without the gas the key steers as always. More in docs/drift.md. */
import type { CarParams } from './params.ts';
import type { Car } from './car.ts';
import { centrePoint, type CentrePoint } from '../world/track.ts';
import { atan2, cos, sin, tan } from './num.ts';

/** The car: nearly all of the torque goes to the rear axle, whose wheels are locked to each other; more lock at the front, a little less grip at the rear, and tyres that lose less of it when they slide. */
export const driftCar = (p: CarParams): CarParams => ({
  ...p, frontShare: .05, centre: { preload: 0, ramp: 0, viscous: .5 }, rear: { preload: 250, ramp: .8, viscous: 60 }, steerMax: .85, rearGrip: p.rearGrip * .93, handbrakeRear: p.handbrakeRear * 1.15,
  tarmac: { ...p.tarmac, shape: 1.25 }, dirt: { ...p.dirt, shape: 1.12 },
});

export const DRIFT = {
  /** full key: angle between nose and way, rad; how fast the car gets there, s; largest turning speed that is asked for besides that of the bend, rad/s; what is missing at the end is added slowly, 1/s */
  angle: .793, time: .372, turn: 1.44, trim: 1.08,
  /** side force of the front tyres (share) per rad/s that the car turns too slowly, and what a steady slide needs */
  hands: .819, hold: .0219,
  /** The foot. A sliding tyre pushes against the way in which its rubber slides: the faster the wheel spins, the more the push turns from across the car to along it. circle = share of the push that goes into the bend where no road says how much it needs; most, least = limits of that direction, rad; more = how much it turns per rad that the angle is short of the wish;
   *  kick = spin, m/s, per rad that the angle is short of the wish, to break the tail loose on open ground; gain = pedal per m/s of missing spin, at once and per second */
  kick: 6, circle: .951, most: 1, least: 0, more: .445, gain: [.22, 1.6],
  /** a slide is steered like one from this speed on, m/s; below the other one the key always gets the whole angle: for circles on the spot */ from: 2.5, full: 5.5, slowly: 6.5,
  // ---- the help: it keeps the way of the car on the road and its speed at what the next bends allow, the angle stays that of the player
  /** share of the grip that a sliding car has across its way; how hard it can slow down, m/s² */ across: .85, slow: 2.57, /** and the share of it that the help drives with, so that something is left to correct the way */ calm: 1,
  /** how much of what is missing for the bend the hands take on, as long as the key does not say something else; seconds ahead where the help looks */ lead: 1.2, see: .513,
  /** the road decides how much of the angle the key gets: share where it is straight, where it bends the other way (or the car is on its inner edge), and the push across, m/s², at which it is all */ straight: .316, against: .296, bent: 5.88,
};

const clamp = (x: number, a: number, b: number) => x < a ? a : x > b ? b : x, sst = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export class Drifter {
  /** angle between the nose and the way of the car, + = the nose points to the right of it, rad; speed over the ground, m/s */
  angle = 0; speed = 0;
  /** how much of the steering is a drift at this moment, 0 … 1; the angle that is asked for */
  share = 0; wish = 0;
  /** what the road asks for: acceleration across the way, + = to the right, m/s²; highest speed for the bends ahead, m/s */
  need = 0; limit = 99;
  private gas = 0; private pedal = 1; /** the handbrake was pulled: until the key is let go the road has no say */ private dare = 0; /** no road that counts: a square, or somebody who wants to turn on the spot */ private open = false; private trim = 0; private beat = 0; private have = 0; private P: CentrePoint = centrePoint();
  reset() { this.angle = this.speed = this.share = this.wish = this.gas = this.trim = this.need = this.have = this.beat = this.dare = 0; this.limit = 99; this.pedal = 1; }

  /** Looks along the road in the direction in which the car goes, not in which it points. */
  private look(c: Car, V: number) {
    const T = c.track, vx = c.vel[0], vy = c.vel[1], h = c.road.heading, k = (vx * sin(h) + vy * cos(h)) / Math.max(V, .1); if (V < 3 || Math.abs(k) < .35 || Math.abs(c.d) > 9) { this.need = 0; this.limit = 99; return; } const way = k < 0 ? -1 : 1, D = DRIFT, P = this.P;
    const far = clamp(4 + V * D.see, 6, 32); T.sample(c.s + way * far, P); const d = clamp(c.d, 1.7 - P.edgeL, P.edgeR - 1.7) * .5, x = P.x + cos(P.heading) * d - c.pos[0], y = P.y - sin(P.heading) * d - c.pos[1], L2 = x * x + y * y; this.need = clamp(2 * V * (x * vy - y * vx) / Math.max(L2, 9), -14, 14);
    const side = D.across * D.calm * 9.81 * c.p.tarmac.mu; let lim = 99; for (let m = 0; m < 10; m++) { const q = m * Math.max(2.5, V * V / 90); T.sample(c.s + way * q, P); lim = Math.min(lim, Math.sqrt(side / Math.max(Math.abs(P.curvature), 1e-3) + 2 * D.slow * q)); } this.limit = lim;
  }

  /** One step. key −1 … 1, drive = gas or handbrake 0 … 1, hand = handbrake, help 0 … 1. -> share of the side force of the front tyres, + = to the right */
  steer(c: Car, key: number, drive: number, hand: number, help: number, dt: number): number {
    const side = c.sideSpeed, v = c.speed, V = this.speed = Math.sqrt(side * side + v * v), D = DRIFT; this.angle = V > 1.5 && v > -.5 * V ? atan2(-side, v) : 0; const on = sst(D.from, D.full, V); if ((this.beat++ & 7) === 0) this.look(c, V);
    // whoever slides already keeps sliding for a moment without the gas
    this.gas += (drive - this.gas) * Math.min(1, dt * (drive > this.gas ? 12 : 3)); const n = this.need * Math.sign(key), bent = this.need === 0 ? 1 : n > 0 ? D.straight + (1 - D.straight) * sst(0, D.bent, n) : D.straight + (D.against - D.straight) * sst(0, D.bent, -n); if (Math.abs(key) < .15) this.dare = Math.max(0, this.dare - dt * 6); else if (hand > .5) this.dare = 1;
    const free = Math.max(this.dare, 1 - sst(D.slowly, D.slowly + 5, V)); this.open = this.need === 0 || free > .5; this.wish = key * D.angle * this.gas * (1 - help * (1 - free) * (1 - bent)); this.share = on * sst(.04, .35, Math.max(Math.abs(this.wish), Math.abs(this.angle)) / D.angle);
    const b = this.angle, have = this.have = c.acc[0] * cos(b) + c.acc[1] * sin(b), bend = clamp((have + (this.need - have) * D.lead * help * (1 - free) * (this.need === 0 ? 0 : key === 0 ? 1 : sst(-1.5, 1.5, n))) / Math.max(V, 4), -1.3, 1.3), r = -c.rot[2], short = this.wish - b;
    this.trim = this.share > .5 && Math.abs(short) < .5 ? clamp(this.trim + short * D.trim * dt, -.35, .35) : this.trim * (1 - 4 * dt); const want = bend + clamp((short + this.trim) / D.time, -D.turn, D.turn); return clamp((want - r) * D.hands + Math.sign(b) * D.hold * Math.min(1, Math.abs(b) / .3), -1, 1);
  }
  /** The right foot. -> share of the pedal that it lets through */
  foot(c: Car, help: number, dt: number): number {
    const D = DRIFT, b = Math.abs(this.angle), way = Math.sign(this.angle) || Math.sign(this.wish), short = (this.wish - this.angle) * way, all = D.across * 9.81 * c.p.tarmac.mu, need = this.open ? D.circle * all : clamp(this.need * way, 0, all), fast = this.speed - this.limit;
    // the whole push goes into the bend when its direction equals the angle of the car; what the bend does not need makes the car faster, and less than that makes it slower
    const spare = fast > 0 ? -clamp(fast * .25, 0, .6) : Math.sqrt(1 - need * need / (all * all)) * Math.min(1, -fast * .4) * 1.2, to = clamp(b + spare + short * D.more, D.least, D.most), slide = .5 * (Math.abs(c.slipY[2]) + Math.abs(c.slipY[3])), miss = slide * tan(to) + .4 + D.kick * clamp(short, 0, .8) * (this.open ? 1 : 0) - .5 * (c.slipX[2] + c.slipX[3]);
    this.pedal = clamp(this.pedal + miss * D.gain[1] * dt, 0, 1); return 1 - this.share * (.4 + .6 * help) * (1 - clamp(this.pedal + miss * D.gain[0], 0, 1));
  }
  /** The left foot of the help: brakes when the next bend is too near for this speed. */
  slow(help: number): number { return help * clamp((this.speed - this.limit * 1.06) * .22, 0, .7); }
}
