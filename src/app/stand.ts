/** The car stands on a map, nobody plays yet: behind the loading screen every part of the picture is tried out with it, as FilmMoment does it on the road of the film. */
import type { CarState, HudState } from '../types';
import { DEFAULT_SETTINGS } from '../types';
import { Cameras, MENU } from '../game/cameras';
import { newCarState } from '../physics/state';
import { CAR } from '../physics/params';
import { Car } from '../physics/car';
import { newWeather, WEATHERS } from '../weather';
import type { Track } from '../world/track';
import type { Moment } from './frame';

export class StandMoment implements Moment {
  readonly car: CarState = newCarState(); readonly events = []; readonly weather = newWeather(); private cams: Cameras; readonly view: Moment['view'];
  readonly hud: HudState = { phase: 'drive', countdown: 0, time: 0, penalties: 0, speed: 0, gear: 1, rpm: 1100, progress: 0, toGo: 0, splits: [], best: null, note: null, wrongWay: false, offRoad: false, result: null, fps: 30 };
  constructor(private track: Track) { const c = new Car(track, CAR); c.place(MENU.s, MENU.d); c.write(this.car); this.cams = new Cameras(track); this.view = this.cams.view; this.set(false, false); }
  /** With the low sun or without; from the seat or from behind the car. */
  set(sun: boolean, outside: boolean): this { (sun ? WEATHERS.sunny : WEATHERS.film).at(this.track.filmAt(MENU.s), this.weather); this.cams.jump(); this.cams.update(this.car, outside ? 'chase' : 'cockpit', DEFAULT_SETTINGS, { yaw: 0, pitch: 0, back: false, zoom: 1 }, 1 / 60); return this; }
}
