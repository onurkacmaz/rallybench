/** Sliding on purpose: what hands, foot and car do as long as the player wants to go sideways.
 *
 * A key together with the gas asks for an angle between the nose and the way of the car, and the car takes it and keeps it. The front wheels turn against the slide by themselves; the rear tyres lose a part of their grip; and because a player with keys has no feeling for the
 * weight of a car, the car is helped to turn (`turn`), as far as the angle needs it. The road has no say in the angle. Let go of the key with the gas down, and the angle stays for a moment and then comes back slowly; the other key throws the car over; foot off the gas, and it grips again.
 *
 * In the drift mode (`always`) that holds from the first metre. In every other drive it begins with the handbrake and a key and ends when the car is straight again; in the free drive (`easy`) also when the tail steps out under full throttle and the key is still held.
 * Against the clock nothing of this is ever added without the handbrake, bit by bit. More in docs/drift.md. */
import type { CarParams } from './params.ts';
import type { Car } from './car.ts';
import { centrePoint, type CentrePoint } from '../world/track.ts';
import { atan2, cos, sin } from './num.ts';

/** The car of the drift mode: nearly all of the torque goes to the rear axle, whose wheels are locked to each other; more lock at the front, and tyres that lose less when they slide. */
export const driftCar = (p: CarParams): CarParams => ({
  ...p, frontShare: .05, centre: { preload: 0, ramp: 0, viscous: .5 }, rear: { preload: 250, ramp: .8, viscous: 60 }, steerMax: .95, rearGrip: p.rearGrip * .95, handbrakeRear: p.handbrakeRear * 1.15,
  tarmac: { ...p.tarmac, shape: 1.25 }, dirt: { ...p.dirt, shape: 1.12 },
});

export const DRIFT = {
  /** angle that a full key asks for, rad: at once, after it has been held for `later` seconds, and with the handbrake */ angle: .80, deep: 1.0, later: [.5, 1.5], hand: 1.15,
  /** how fast the wish grows, and how fast it goes over to the other side, rad/s */ grow: 3.0, over: 5.0,
  /** no key but the gas: the angle stays for so many seconds, then it comes back with this time, s; foot off the gas, s; foot on the brake, s */ stay: .30, back: 1.3, lift: .35, stop: .14,
  /** the turning: seconds in which the car gets to the angle, most that is asked for besides the turning of its way, rad/s; how directly it follows, 1/s, and the strongest help, rad/s² */ time: .20, turn: 2.6, gain: 11, help: 11,
  /** what the rear tyres lose while they slide, on tarmac */ loose: .22,
  /** side force of the front tyres (share) that a key asks for. At first the tail comes round and the car goes on where it went; who holds the key for so many seconds, or pulls the handbrake, is drawn into the bend as tightly as the ground allows */ draw: [.45, 1], tight: [.35, 1.0],
  /** The steering help keeps the way of the car on the road, never its angle: metres ahead where it looks, at rest and per m/s; how far to the side the key draws, m; seconds of a held key after which the player means to leave the road (not in a bend that goes the same way); what the front tyres can do, as a share of the grip */ see: [4, .50], aside: 4, leave: [1.8, 2.8], front: .49,
  /** where another road goes off to the side of the key, the help lets go: turning of the way, rad, at which there has to be road, and the push across that a tight bend has, as a share of the grip */ corner: [.7, 1.25], across: .78,
  /** on the spot: turning speed of a full key, rad/s, below these speeds, m/s */ spot: 2.3, slow: [1.5, 5.5],
  /** every other drive: the angle is smaller there (share) */ tame: .85, /** free drive: angle of the tail, rad, and seconds of full throttle and full key after which it is a slide on purpose */ step: .17, push: .25,
};

const clamp = (x: number, a: number, b: number) => x < a ? a : x > b ? b : x, sst = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const toward = (x: number, goal: number, step: number) => x < goal ? Math.min(goal, x + step) : Math.max(goal, x - step);

export class Drifter {
  /** the drift mode: always ready. Else only after the handbrake */ always = false; /** the free drive: full throttle and key do it too */ easy = false;
  /** angle between the nose and the way of the car, + = the nose points to the right of it, rad; speed over the ground, m/s */ angle = 0; speed = 0;
  /** how much of the driving is a drift at this moment, 0 … 1; the angle that is asked for */ share = 0; wish = 0;
  /** share of the side force of the front tyres; help to turn, rad/s²; what the rear tyres lose (Controls.turn, .loose); all + = to the right */ side = 0; turn = 0; loose = 0;
  private armed = false; private pushed = 0; private held = 0; private free = 0; private straight = 0; /** the car turns off into another road; heading of the road below it a moment ago */ private off = false; private was = 0; /** what the road asks for, and is there one */ private need = 0; private road = false; /** what the rear tyres do to the way of the car, m/s² */ private rear = 0; private beat = 0; private P: CentrePoint = centrePoint();
  reset() { this.angle = this.speed = this.share = this.wish = this.side = this.turn = this.loose = this.held = this.free = this.straight = this.pushed = this.need = this.rear = this.beat = this.was = 0; this.armed = this.road = this.off = false; }

  /** Side acceleration that it takes to stay on the road in the direction in which the car goes (not in which it points), m/s², + = to the right. */
  private look(c: Car, V: number, key: number) {
    const T = c.track, R = c.road, vx = c.vel[0], vy = c.vel[1], h = R.heading, k = (vx * sin(h) + vy * cos(h)) / Math.max(V, .1); if (cos(h - this.was) < .85) this.off = false; this.was = h;
    // is there road where a tight bend to this side would lead?
    if (Math.abs(key) < .3) this.off = false; else if (!this.off && V > 4) { const g = Math.sign(key), r = Math.max(V * V / (DRIFT.across * 9.81 * c.p.tarmac.mu), 7), ux = vx / V, uy = vy / V; this.off = DRIFT.corner.every(q => { const on = r * sin(q), to = r * (1 - cos(q)) * g; return T.paved(c.pos[0] + ux * on + uy * to, c.pos[1] + uy * on - ux * to, c.s); }); } this.road = V > 4 && Math.abs(k) > .55 && c.d < R.edgeR + 2 && c.d > -R.edgeL - 2; if (!this.road) { this.need = 0; return; } const way = k < 0 ? -1 : 1, P = this.P, D = DRIFT;
    T.sample(c.s + way * clamp(D.see[0] + V * D.see[1], 6, 30), P); const d = clamp(c.d + key * way * D.aside, Math.min(0, 1.5 - P.edgeL), Math.max(0, P.edgeR - 1.5)), x = P.x + cos(P.heading) * d - c.pos[0], y = P.y - sin(P.heading) * d - c.pos[1]; this.need = clamp(2 * V * (x * vy - y * vx) / Math.max(x * x + y * y, 9), -12, 12);
  }

  /** One step. key −1 … 1, gas, hand(brake) and brake 0 … 1, help 0 … 1. Leaves its answer in share, side, turn, loose. */
  step(c: Car, key: number, gas: number, hand: number, brake: number, help: number, dt: number) {
    const D = DRIFT, side = c.sideSpeed, v = c.speed, V = this.speed = Math.sqrt(side * side + v * v); this.angle = V > 1.5 ? atan2(-side, v) : 0; const b = this.angle, a = Math.abs(b), pull = Math.max(gas * (1 - brake), hand), press = Math.abs(key);
    // ---- in a normal drive the handbrake begins it, and it ends with a straight car, in a spin, or when the car stands
    this.pushed = this.easy && gas > .85 && press > .85 && a > D.step && b * key > 0 && V > 6 ? this.pushed + dt : 0;
    if (this.always) this.armed = true; else if ((hand > .5 && press > .3 && V > 4) || this.pushed > D.push) { this.armed = true; this.straight = 0; } else if (this.armed) { this.straight = a < .12 && (press < .15 || gas < .1) ? this.straight + dt : Math.max(0, this.straight - dt); if (this.straight > .15 || V < 1.5 || a > 2.2 || (gas < .1 && hand < .1 && a < .25)) { this.armed = false; } }
    if (!this.armed) { this.wish = this.share = this.side = this.turn = this.loose = this.held = this.free = 0; return; } if ((this.beat++ & 7) === 0) this.look(c, V, key);
    // ---- the wish
    const size = this.always ? 1 : D.tame, most = size * (hand > .5 ? D.hand : D.angle + (D.deep - D.angle) * sst(D.later[0], D.later[1], this.held));
    if (press > .08 && pull > .1) { const goal = key * most * Math.min(1, pull * 1.5), across = goal * this.wish < 0 || Math.abs(this.wish) < .05; this.held = goal * this.wish > 0 ? this.held + dt : 0; this.free = 0; this.wish = toward(this.wish, goal, dt * (across ? D.over : D.grow)); }
    else { this.held = 0; this.free += dt; if (pull <= .1) this.wish -= this.wish * Math.min(1, dt / (D.lift + (D.stop - D.lift) * brake)); else if (this.free > D.stay) this.wish -= this.wish * Math.min(1, dt / D.back); }
    // ---- how much of a drift this is: a wish or a slide, and wheels on the ground
    const on = sst(.03, .16, Math.max(Math.abs(this.wish), pull > .1 ? a * .8 : a * .5)) * (a > 1.9 ? 0 : 1); this.share = toward(this.share, on, dt * (on > this.share ? 12 : 5 - 3.2 * brake)); const ground = clamp(1 - c.air * 8, 0, 1), way = sst(D.slow[0], D.slow[1], V);
    // ---- turning: that of the way, and what is missing for the angle; on the spot the key is a turning speed
    const have = c.acc[0] * cos(b) + c.acc[1] * sin(b), path = clamp(have / Math.max(V, 4), -1.6, 1.6), r = -c.rot[2], want = way * (path + clamp((this.wish - b) / D.time, -D.turn, D.turn)) + (1 - way) * key * pull * D.spot;
    this.turn = clamp((want - r) * D.gain, -D.help, D.help) * this.share * ground * (pull > .1 || a > .1 ? 1 : 0);
    // ---- the way of the car: the key draws the front into the bend. The help knows what the rear tyres do and lets the front ones add what the road needs, at any angle
    const all = Math.max(D.front * 9.81 * c.p.tarmac.mu, 1), draw = D.draw[0] + (D.draw[1] - D.draw[0]) * (this.off || hand > .5 ? 1 : sst(D.tight[0], D.tight[1], this.held)), own = key * draw * way;
    this.rear += (have - this.side * all - this.rear) * Math.min(1, dt / .10); const leaves = this.off ? 1 : this.need * key > 1.2 ? 0 : sst(D.leave[0], D.leave[1], this.held), keep = this.road ? Math.min(1, help * 1.55) * (1 - leaves) * way : 0; this.side = clamp(own + (clamp((this.need - this.rear) / all, -1, 1) - own) * keep, -1, 1);
    // ---- loose dirt and snow are slippery enough by themselves
    const firm = 1 - Math.min(1, .5 * (c.dirt[2] + c.dirt[3] + c.soft[2] + c.soft[3])); this.loose = D.loose * this.share * firm * Math.min(1, pull * 1.2);
  }
  /** Gear in which the engine can turn the rear wheels as fast as a slide needs them: much faster than the car goes. top = speeds of the gears. */
  gear(top: readonly number[]): number { const U = this.speed / Math.max(cos(this.angle), .55) * 1.08; let g = 2; while (g < 6 && top[g - 1] * .96 < U) g++; return g; }
}
