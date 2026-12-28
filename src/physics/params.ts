/** Numbers of the car "VARG R4". Mass, springs, dampers, bars, tyre and gear speeds come from the simulation of the film (drive.py, hardpoints.py); what the film did not need (tyre curves, engine, differentials) is chosen to fit them. */

export const G = 9.81;
/** Physics steps per second. */
export const HZ = 480;
export const DT = 1 / HZ;

export interface GripSet {
  /** friction at the design load */
  mu: number;
  /** slip at the peak: along (ratio) and across (tangent of the slip angle) */
  peakX: number; peakY: number;
  /** shape: the higher, the more grip is lost beyond the peak (1.0 none, 1.5 a third) */
  shape: number;
  /** rolling resistance as a share of the load */
  roll: number;
}

export const CAR = {
  // ---- masses. The body swings on the springs, a corner = wheel, hub, brake and half of the links
  bodyMass: 1090, cornerMass: 32,
  /** moments of inertia of the whole car about its centre of mass, kg m²: pitch (about X), roll (about Y), yaw (about Z) */
  Ipitch: 1700, Iroll: 500, Iyaw: 1950,
  /** centre of mass in car space: a little in front of the middle, height above the ground */
  cgY: .05, cgZ: .48,
  wheelbase: 2.46, trackHalf: .78, yFront: 1.23, yRear: -1.23,
  tyreR: .325, tyreW: .205,

  // ---- suspension, per wheel: front, rear
  spring: [34e3, 33e3], damperBump: [1500, 1450], damperRebound: [2900, 2800],
  /** deep in the travel the dampers get harder, by this share, and rubber stops and tyres give back only a part of the push: a car that lands from a jump stays down */
  bumpDeep: 6.5, reboundDeep: 1, stopReturn: .15, tyreReturn: .2,
  /** anti-roll bars, N per metre of difference between left and right */
  bar: [500, 0],
  /** free travel up and down before the rubber stops work, and their stiffness */
  bumpStop: .09, droopStop: .095, bumpRate: 420e3, bumpDamp: 6000, droopRate: 90e3,
  /** tyre as a vertical spring; close to the rim it gets hard */
  tyreRate: 205e3, tyreDamp: 550, rimGap: .085, rimRate: 700e3,
  /** nothing below a wheel pushes harder than this, N */
  loadMax: 34e3,

  // ---- tyres
  /** friction falls with the load: mu · (1 − loadFade · (load / loadRef − 1)) */
  loadRef: 3000, loadFade: .075,
  /** metres that a tyre has to roll until its force follows */
  relaxX: .12, relaxY: .32,
  wheelInertia: 1.15,
  /** grass, moss and mud against a wheel beside the road, N per m/s */
  brush: 48,
  tarmac: { mu: .95, peakX: .105, peakY: .170, shape: 1.37, roll: .014 } as GripSet,
  dirt: { mu: .74, peakX: .20, peakY: .26, shape: 1.18, roll: .040 } as GripSet,
  soft: { mu: .60, peakX: .28, peakY: .32, shape: 1.10, roll: .120 } as GripSet,

  /** grip of the rear tyres against the front ones */
  rearGrip: 1,
  /** standing water against that of the stage, and the number of the weather (src/weather.ts) */
  water: 1, climate: 0,

  // ---- engine: five cylinders, 2.1 litres, turbo
  idle: 1050, limiter: 8180, engineInertia: .11,
  /** full load at full boost, N m, every 1000 rpm from 0. The engine of the film has two thirds more: 100 km/h after 4 s and the last gear after 4.5 s, too much for roads that go on for 17 km */
  torque: [0, 81, 113, 153, 193, 206, 202, 188, 167, 113],
  /** share of the torque without boost */
  noBoost: .60,
  frictionA: 14, frictionB: .0062,

  // ---- drive
  /** speed at 8200 rpm in the gears 1 … 6, m/s; reverse */
  top: [13.0, 19.6, 26.4, 33.4, 40.8, 48.6], topReverse: 10.5,
  /** losses between crankshaft and wheels */
  efficiency: .88,
  clutchTorque: 760,
  /** a start with the foot on the floor: revs above idle at which the clutch begins to bite, and at which it is closed */
  launch: [700, 2600],
  /** share of the torque that goes to the front axle */
  frontShare: .40,
  /** differentials: locking torque without load, share of the axle torque added to it, and what a difference of speed adds (N m per rad/s) */
  centre: { preload: 30, ramp: .10, viscous: 9 }, front: { preload: 15, ramp: .15, viscous: 4 }, rear: { preload: 30, ramp: .30, viscous: 8 },

  // ---- brakes, N m per wheel at full pedal
  /** the balance leaves the rear tyres a good part of their grip, so the tail follows when somebody brakes in a bend */
  brakeFront: 2600, brakeRear: 900, handbrakeRear: 2800,

  // ---- air: 0.5 · density · area · coefficient
  drag: .56, liftFront: .10, liftRear: .24, airY: .1, airZ: .62,

  // ---- steering
  /** largest angle of the front wheels, rad, and how the steering wheel follows: 9 : 1 around the middle, quicker towards the lock (the hands never leave the rim) */
  steerMax: .60, steerRatio: 9, steerWheelMax: 108,
  /** rods, joints and rubber give way under the side force of the front tyres, as in every car, rad per g. Without it a car with a short wheelbase answers one degree at 100 km/h with half a g */
  steerGive: .055,
  /** inner wheel turns further (share of the ideal) */
  ackermann: .35,

  /** body for collisions: half width, nose, tail (car space) */
  halfW: .89, nose: 2.0, tail: -1.83,
};
export type CarParams = typeof CAR;

/** Hands and feet of the driver, see driver.ts. */
export const HANDS = {
  /** So far a person turns the wheel: the angle of the tightest bend that the road holds at this speed, and on top this share of the slip with which the front tyres hold best. */ grip: 1.15,
  /** seconds of a key from the middle to there, and back to the middle; against a slide and over to the other side the hands are as fast as they can, rad/s at the front wheels (1400 degrees a second at the rim) */ turn: .28, home: .10, flick: 2.8,
  /** The key against a slide turns the front wheels by this share of the way to where the car goes. With all of it the tail comes back like a whip and swings over to the other side; with a little less the front tyres hold against it, and a slide can be kept. It counts as a slide from this slip angle of the rear tyres on, fully from twice as much, rad */ counter: .85, slid: .08,
  /** how directly a stick or a wheel is followed, s */ lag: .03,
  /** seconds of the feet, down and up; `stab`: down on the gas at the handbrake and in a slide */ gas: .16, stab: .05, gasOff: .08, brake: .14, brakeOff: .08,
  /** How hard the foot steps on the brake: share of what the front tyres hold straight on, on the road of this weather. A key knows no half way, so it stays a little below the limit; a locked tyre still holds 84 % of its best, so a wheel that locks in a bend turns again as soon as less is asked of it.
   *  With a pedal or a trigger the floor is beyond what the tyres hold. */ stop: .85, floor: 1.3,
};
export type HandParams = typeof HANDS;

/** Steering wheel in degrees for an angle of the front wheels, and back. */
export function wheelDegrees(steer: number, p: CarParams = CAR): number {
  const x = Math.min(1, Math.abs(steer) / p.steerMax), k = p.steerRatio * (p.steerMax * 180 / Math.PI) / p.steerWheelMax;
  return Math.sign(steer) * p.steerWheelMax * (1 - (1 - x) ** k);
}
