/** The cars of the game: name, folder with their outside, numbers of the physics, where their parts sit. No DOM and no graphics: the server that checks the times reads this too.
 *
 * All of them stand on axles, track and tyres of the VARG R4, so road, spray, tracks and cockpit are the same. What differs is the bodywork (pipeline/cars, docs/cars.md) and how they drive. Every car has a number of its own in the
 * table of the world without doing anything for it: the number is the fingerprint of the physics (src/game/record.ts). */
import { CAR, type CarParams } from './physics/params.ts';
import type { PartName } from './damage/types.ts';

export type CarId = 'varg' | 'hoshi' | 'kobold';
type Box = { lo: readonly [number, number, number]; hi: readonly [number, number, number] };
/** A lamp behind its cover, for the look of a broken one: middle, half width and height, depth of the room behind it; x is that of the right side. */
export interface LampRoom { mid: [number, number, number]; half: [number, number]; deep: number }

export interface CarSpec {
  id: CarId; name: string;
  /** one line in the menu */ note: string;
  /** number on the doors, also on the time card */ number: string;
  /** folder of exterior.pack and hurt.pack inside the assets */ folder: string;
  physics: CarParams;
  /** Only with a bodywork of its own (missing = the car of the film, whose cabin fits its bodywork). */
  own?: {
    /** mouth of the exhaust, car space; with two pipes the place between them and half the way from one to the other */ exhaust: [number, number, number, number?];
    /** camera over the bonnet: height and place */ bonnet: [number, number, number];
    /** boxes of the parts that can get loose, see src/damage/parts.ts */ parts: Partial<Record<PartName, Box>>;
    /** corners of the side windows (y, z) and of the rear window (x, z), clockwise or not: along these broken glass stays in its frame */ panes: { door: [number, number][]; quarter: [number, number][]; rear: [number, number][]; /** normal of the rear window (y, z) and the y in front of which it ends */ slope: [number, number]; from: number; /** middle of the B pillar */ pillar: number };
    lamps: { head: LampRoom; indicator?: LampRoom; brake: LampRoom; rear: LampRoom; reverse?: LampRoom };
  };
}

const both = (a: Box): [Box, Box] => [{ lo: [-a.hi[0], a.lo[1], a.lo[2]], hi: [-a.lo[0], a.hi[1], a.hi[2]] }, a], box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Box => ({ lo: [x0, y0, z0], hi: [x1, y1, z1] });
/** left and right of the parts that come in pairs */
const pairs = (o: Record<string, Box>): Partial<Record<PartName, Box>> => Object.fromEntries(Object.entries(o).flatMap(([k, b]) => { const [l, r] = both(b), rear = /^flap(F|R)$/.exec(k); return rear ? [[k + 'L', l], [k + 'R', r]] : [[k + 'L', l], [k + 'R', r]]; }));

/** Rounded coupe of the late nineties, longer and calmer: more turning mass, more drive at the front, a flat torque curve. */
const HOSHI: CarParams = {
  ...CAR, bodyMass: 1105, Ipitch: 1880, Iroll: 490, Iyaw: 2130, cgY: .07, cgZ: .455, spring: [35e3, 34e3], bar: [900, 300],
  torque: [0, 120, 205, 325, 428, 446, 420, 366, 296, 185], noBoost: .46, engineInertia: .16, top: [11.4, 16.3, 21.6, 27.2, 33.2, 40.2], frontShare: .40, rearGrip: .965, drag: .55, liftRear: .06, halfW: .87, nose: 2.09, tail: -2.12,
};
/** Short hatchback on wide arches: much more push, little turning mass, most of it on the rear wheels. */
const KOBOLD: CarParams = {
  ...CAR, bodyMass: 1120, Ipitch: 1620, Iroll: 510, Iyaw: 1790, cgY: .06, cgZ: .47, spring: [37e3, 36e3], damperBump: [1600, 1550], bar: [700, 200],
  torque: [0, 125, 205, 330, 455, 498, 490, 452, 392, 268], noBoost: .44, engineInertia: .15, top: [11.6, 16.8, 22.2, 27.8, 34.0, 41.0], frontShare: .30, rearGrip: .925, drag: .62, liftFront: .02, liftRear: .04, brakeFront: 2350, brakeRear: 1900, handbrakeRear: 3000, halfW: .89, nose: 1.99, tail: -1.82,
};

export const CARS: Record<CarId, CarSpec> = {
  varg: { id: 'varg', name: 'VARG R4', note: 'The car of the film', number: '84', folder: 'car', physics: CAR },
  hoshi: {
    id: 'hoshi', name: 'Hoshi 22R', note: 'Long and calm', number: '5', folder: 'cars/hoshi', physics: HOSHI,
    own: {
      exhaust: [.43, -2.235, .29], bonnet: [0, .90, 1.13],
      parts: { body: box(-.89, .89, -2.16, 2.13, .2, 1.44), bumperF: box(-.89, .89, 1.5, 2.15, .19, .60), bonnet: box(-.69, .69, .84, 2.05, .74, .96), bumperR: box(-.89, .89, -2.17, -1.45, .29, .605), spoiler: box(-.68, .68, -2.18, -1.74, .99, 1.34), scoop: box(-.17, .17, -.38, -.02, 1.42, 1.49), rear: box(-.60, .60, -1.60, -1.02, 1.02, 1.35), windscreen: box(-.67, .67, .12, .90, .93, 1.36),
        ...pairs({ mirror: box(.75, 1.0, .59, .70, .94, 1.07), skirt: box(.76, .83, -.83, .83, .2, .27), flapF: box(.655, .88, .75, .79, .075, .34), flapR: box(.655, .88, -1.71, -1.67, .075, .34), head: box(.375, .80, 1.75, 2.06, .605, .742), corner: box(.505, .755, 1.90, 2.06, .505, .556), tail: box(.425, .80, -2.14, -1.92, .728, .882), door: box(.58, .76, -.45, .72, .95, 1.37), quarter: box(.55, .74, -1.24, -.51, .98, 1.36) }) },
      panes: { door: [[.724, .956], [.120, 1.334], [-.399, 1.368], [-.448, .966]], quarter: [[-.540, .984], [-.512, 1.362], [-.860, 1.336], [-1.240, 1.072], [-1.205, 1.004]], rear: [[-.612, 1.03], [-.470, 1.338], [.470, 1.338], [.612, 1.03]], slope: [-.50, .866], from: -.98, pillar: -.49 },
      lamps: { head: { mid: [.565, 1.955, .672], half: [.185, .066], deep: .085 }, indicator: { mid: [.630, 1.985, .530], half: [.122, .025], deep: .03 }, brake: { mid: [.500, -2.090, .805], half: [.075, .076], deep: .05 }, rear: { mid: [.700, -2.030, .805], half: [.090, .076], deep: .05 }, reverse: { mid: [.600, -2.070, .805], half: [.032, .076], deep: .05 } },
    },
  },
  kobold: {
    id: 'kobold', name: 'Kobold RX43', note: 'Short, strong, restless', number: '43', folder: 'cars/kobold', physics: KOBOLD,
    own: {
      exhaust: [0, -1.88, .374, .062], bonnet: [0, 1.02, 1.19],
      parts: { body: box(-.92, .92, -1.88, 2.03, .2, 1.46), bumperF: box(-.92, .92, 1.5, 2.08, .19, .80), bonnet: box(-.71, .71, 1.02, 1.95, .80, 1.0), bumperR: box(-.92, .92, -1.88, -1.45, .22, .70), spoiler: box(-.63, .63, -1.87, -1.33, 1.23, 1.60), scoop: box(-.21, .21, -.38, .02, 1.42, 1.51), rear: box(-.54, .54, -1.78, -1.50, 1.11, 1.34), windscreen: box(-.68, .68, .14, 1.07, 1.0, 1.39),
        ...pairs({ mirror: box(.77, 1.05, .64, .75, .98, 1.12), skirt: box(.78, .85, -.81, .81, .2, .275), flapF: box(.69, .905, .74, .78, .075, .34), flapR: box(.69, .905, -1.72, -1.68, .075, .34), head: box(.40, .80, 1.30, 1.98, .67, .95), tail: box(.55, .80, -1.80, -1.50, .80, 1.075), door: box(.62, .79, -.44, .61, .98, 1.365), quarter: box(.58, .77, -1.36, -.52, 1.05, 1.36) }) },
      panes: { door: [[.610, .985], [.082, 1.341], [-.374, 1.361], [-.432, 1.040]], quarter: [[-.570, 1.058], [-.522, 1.360], [-.960, 1.337], [-1.360, 1.205], [-1.330, 1.140]], rear: [[-.535, 1.115], [-.485, 1.338], [.485, 1.338], [.535, 1.115]], slope: [-.775, .632], from: -1.42, pillar: -.48 },
      lamps: { head: { mid: [.60, 1.84, .775], half: [.20, .10], deep: .09 }, brake: { mid: [.67, -1.745, .865], half: [.12, .065], deep: .05 }, rear: { mid: [.68, -1.70, 1.00], half: [.13, .075], deep: .05 } },
    },
  },
};
export const CAR_IDS = Object.keys(CARS) as CarId[];
export const carOf = (id: unknown): CarSpec => CARS[id as CarId] ?? CARS.varg;
