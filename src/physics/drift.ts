/** Going sideways: the car of the drift mode, and the angle of a slide. Nothing here drives: the player throws the tail out with gas, handbrake or a flick, and steers against it himself. More in docs/drift.md. */
import type { CarParams } from './params.ts';
import type { Car } from './car.ts';
import { atan2 } from './num.ts';

/** The car of the drift mode, made out of any car in any weather, the way such cars are built: nearly all of the torque on a rear axle whose wheels are locked to each other, more of it, more lock at the front, and rear tyres that let go softly. */
export const driftCar = (p: CarParams): CarParams => ({
  ...p, torque: p.torque.map(t => t * 1.55), clutchTorque: p.clutchTorque * 1.55, frontShare: .05, centre: { preload: 0, ramp: 0, viscous: .5 }, rear: { preload: 250, ramp: .8, viscous: 60 }, steerMax: .95, rearGrip: p.rearGrip * .92, handbrakeRear: p.handbrakeRear * 1.15,
  tarmac: { ...p.tarmac, shape: 1.25 }, dirt: { ...p.dirt, shape: 1.12 },
});

/** Angle between the nose and the way of the car, rad, + = the nose points to the right of it; 0 while it hardly moves. */
export const slideAngle = (c: Car): number => { const x = c.sideSpeed, y = c.speed; return x * x + y * y > 2.25 ? atan2(-x, y) : 0; };
