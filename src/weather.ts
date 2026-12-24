/** The weathers of the game: what falls and shines, how wet or white the ground is, how the tyres hold on it. No DOM and no graphics: the server that checks the times reads this too.
 *
 * `film` is the weather of the film, it changes along the stage; all others stay as they are from the start to the finish. Every weather has a table of best times of its own: its number goes into the fingerprint of the physics
 * (src/game/record.ts), also where it does not change the grip. */
import { CAR, type CarParams, type GripSet } from './physics/params.ts';
import type { Weather } from './types.ts';
import { curve } from './game/mat.ts';

export type WeatherId = 'film' | 'sunny' | 'grey' | 'storm' | 'fog' | 'night' | 'snow';
/** What the car feels of it. */
interface Ground { /** standing water against that of the film */ water: number; tarmac?: Partial<GripSet>; dirt?: Partial<GripSet>; soft?: Partial<GripSet> }
export interface WeatherSpec {
  id: WeatherId; name: string; /** one line in the menu */ note: string; /** the road in it, for the entry form and the menu */ road: string; /** part of the fingerprint, 0 = the film; never give one away twice */ number: number;
  ground: Ground | null;
  /** weather at the place s of the stage */ at(s: number, o: Weather): void;
}

const RAD = Math.PI / 180;
/** The film: closed clouds and rain; a first hole in the clouds behind the dark wood (hero shot), a second one, lower and warmer, over the open land at the end, where the rain has stopped. */
const SUN = [[395, 0], [471, .75], [540, 1], [600, 1], [670, 0], [1085, 0], [1175, 1], [1604, 1]] as const;
const RAIN = [[0, .80], [60, .92], [230, .86], [300, .62], [420, .70], [470, .60], [560, .34], [690, .45], [760, .85], [1040, .80], [1130, .42], [1200, .14], [1255, 0], [1604, 0]] as const;
const FOG = [[0, 1], [300, 1.1], [360, 1.35], [420, 1.25], [500, 1], [1604, 1]] as const;

export const newWeather = (): Weather => ({ rain: .8, sun: 0, sunAzimuth: -41 * RAD, sunElevation: 9 * RAD, fog: 1, sky: 1, wet: 1, flakes: 0, cover: 0, damp: 1, mist: .9, wind: 1 });
/** The road of the film is high where the evening mist lies (4.6 to 7.3 m); lower roads get no more of it than that. */
export const LOW_MIST = -.4;
/** The two suns whose shadows are baked (pipeline/sun/frame.py). */
const first = (o: Weather) => { o.sunAzimuth = -41 * RAD; o.sunElevation = 9 * RAD; }, second = (o: Weather) => { o.sunAzimuth = -76.5 * RAD; o.sunElevation = 6.9 * RAD; };
const still = (w: Partial<Weather>, sun = first) => (_: number, o: Weather) => { o.rain = 0; o.sun = 0; o.fog = o.sky = o.wet = o.wind = 1; o.flakes = o.cover = o.damp = 0; o.mist = LOW_MIST; sun(o); Object.assign(o, w); };

const DRY: Ground = { water: 0, tarmac: { mu: 1.04 }, dirt: { mu: .77 }, soft: { mu: .64, roll: .10 } };
export const WEATHERS: Record<WeatherId, WeatherSpec> = {
  film: { id: 'film', name: 'As in the film', note: 'Rain, then low sun', road: 'wet tarmac', number: 0, ground: null, at(s, o) { o.sky = o.wet = o.wind = o.damp = 1; o.mist = .9; o.flakes = o.cover = 0; o.sun = curve(SUN, s); o.rain = curve(RAIN, s); o.fog = curve(FOG, s); if (s > 850) second(o); else first(o); } },
  sunny: { id: 'sunny', name: 'Evening sun', note: 'Dry, most grip', road: 'dry tarmac', number: 1, ground: DRY, at: still({ sun: 1, wet: 0, wind: .7, sky: 1.35 }, second) },
  grey: { id: 'grey', name: 'Dry and grey', note: 'Closed clouds, no rain', road: 'dry tarmac', number: 2, ground: DRY, at: still({ wet: 0, fog: .8 }) },
  storm: { id: 'storm', name: 'Downpour', note: 'Deep puddles', road: 'flooded tarmac', number: 3, ground: { water: 1.5, tarmac: { mu: .88 }, dirt: { mu: .69 }, soft: { mu: .54 } }, at: still({ rain: 1, damp: 1, wet: 1.4, fog: 2, sky: .6, wind: 2.4 }) },
  fog: { id: 'fog', name: 'Thick fog', note: 'You see 60 metres', road: 'wet tarmac in fog', number: 4, ground: { water: 1 }, at: still({ fog: 12, sky: .92, wind: .4 }) },
  night: { id: 'night', name: 'Night', note: 'Only your lamps', road: 'wet tarmac at night', number: 5, ground: { water: 1 }, at: still({ sky: .012, fog: 1.3 }) },
  snow: { id: 'snow', name: 'Snow', note: 'Half the grip', road: 'snow on tarmac', number: 6, ground: { water: 0, tarmac: { mu: .50, peakX: .17, peakY: .24, shape: 1.14, roll: .030 }, dirt: { mu: .46, peakX: .22, peakY: .28, shape: 1.10, roll: .055 }, soft: { mu: .42, roll: .15 } }, at: still({ rain: .04, damp: .2, wet: .25, flakes: .85, cover: 1, fog: 1.9, sky: 1, wind: .8 }) },
};
export const WEATHER_IDS = Object.keys(WEATHERS) as WeatherId[];
export const weatherOf = (id: unknown): WeatherSpec => WEATHERS[id as WeatherId] ?? WEATHERS.film;

const made = new Map<CarParams, Map<WeatherId, CarParams>>();
/** The numbers of a car on the ground of a weather. The film leaves the car as it is; for the same two the answer is always the same object. */
export function physicsFor(car: CarParams, w: WeatherSpec): CarParams {
  const g = w.ground; if (!g) return car; let of = made.get(car); if (!of) made.set(car, of = new Map()); let p = of.get(w.id);
  // a car that holds better or worse than the others does so on every ground
  const on = (own: GripSet, base: GripSet, now?: Partial<GripSet>): GripSet => ({ ...own, ...now, mu: now?.mu ? now.mu * own.mu / base.mu : own.mu });
  if (!p) of.set(w.id, p = { ...car, water: car.water * g.water, climate: w.number, tarmac: on(car.tarmac, CAR.tarmac, g.tarmac), dirt: on(car.dirt, CAR.dirt, g.dirt), soft: on(car.soft, CAR.soft, g.soft) }); return p;
}
/** Name of the list of times and of the best run that this computer keeps: every car, every weather and every place by itself. The names from before there were weathers and places stay. */
/** long: the stage of a map, 17 km instead of the 1.5 km that the same places had before. */
export const sheetOf = (car: string, weather: string, place = 'trollvei', long = false) => [car, ...(weather === 'film' ? [] : [weather]), ...(place === 'trollvei' ? [] : [place]), ...(long ? ['long'] : [])].join('.');
