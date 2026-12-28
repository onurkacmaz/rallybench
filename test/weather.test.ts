/** The weathers: every one has a number of its own with every car, the computer reaches the finish in it, and a run is checked in the weather in which it was driven.   node test/weather.test.ts */
// @ts-nocheck – runs in Node, and the project does without the types of Node
import { follow } from './physics.drivers.ts';
import { loadTrack } from './physics.lib.ts';
import { CAR_IDS, CARS } from '../src/cars.ts';
import { newWeather, physicsFor, sheetOf, WEATHER_IDS, WEATHERS } from '../src/weather.ts';
import { fingerprint } from '../src/game/record.ts';
import { checkRun } from '../src/game/check.ts';
import { Game } from '../src/game/game.ts';
import { DEFAULT_SETTINGS } from '../src/types.ts';

let bad = 0; const ok = (name, good, note = '') => { if (!good) bad++; console.log(good ? 'ok   ' : 'WRONG', name, note); };
const track = await loadTrack(), boards = new Map();
for (const c of CAR_IDS) for (const w of WEATHER_IDS) { const n = fingerprint(track, physicsFor(CARS[c].physics, WEATHERS[w])); boards.set(n, [...(boards.get(n) ?? []), c + ' ' + w]); }
ok('every car has a table of its own in every weather', boards.size === CAR_IDS.length * WEATHER_IDS.length, [...boards.values()].filter(x => x.length > 1).join(' = '));
ok('that of the film is still the one of all times so far', boards.get(15138)?.[0] === 'varg film'); ok('and its numbers are those of the car itself', physicsFor(CARS.varg.physics, WEATHERS.film) === CARS.varg.physics && sheetOf('varg', 'film') === 'varg');
{ const o = newWeather(), glass = w => { WEATHERS[w].at(700, o); return o.rain + o.damp; }; ok('water on the windows only where something falls', ['sunny', 'grey', 'fog', 'night'].every(w => glass(w) === 0) && glass('snow') > 0 && glass('snow') < .3 && glass('film') > 1 && glass('storm') === 2, WEATHER_IDS.map(w => `${w} ${glass(w).toFixed(2)}`).join(', ')); }
{ const o = newWeather(); let good = true; for (const w of WEATHER_IDS) for (let s = -120; s < 1725; s += 5) { WEATHERS[w].at(s, o); for (const k of ['rain', 'sun', 'fog', 'sky', 'wet', 'flakes', 'cover', 'damp', 'wind']) if (!(o[k] >= 0 && o[k] < 25)) good = false; } ok('all values make sense along the whole road', good); }
const only = process.argv[2]?.split(','); for (const w of WEATHER_IDS) {
  if (only && !only.includes(w)) continue; const G = new Game(track, null, { ...DEFAULT_SETTINGS }, CARS.varg, undefined, WEATHERS[w]); G.counts = false; G.demo(); let t = 0; while (G.phase !== 'finish' && t++ < 60 * 150) G.update(1 / 60); const r = G.hud.result;
  ok(`the computer drives the stage: ${WEATHERS[w].name}`, G.phase === 'finish' && !!r, r ? `${r.time.toFixed(2)} s, penalties ${r.penalties}, top ${(r.topSpeed * 3.6).toFixed(0)} km/h` : `s ${G.car.s.toFixed(0)}`);
}
if (!only) { // somebody careful: throttle in short pushes, eyes on the road
  const G = new Game(track, null, { ...DEFAULT_SETTINGS }, CARS.kobold, undefined, WEATHERS.snow); G.counts = false; let t = 0; G.input.poll = () => { const d = G.input.drive, v = G.car.speed; G.input.actions.clear(); G.input.analogSteer = true; d.steer = follow(G.body); d.handbrake = 0; d.throttle = v < 11 ? .5 : 0; d.brake = v > 13 ? .3 : 0; }; G.start(); while (G.phase !== 'finish' && t++ < 60 * 400) G.update(1 / 60);
  const text = G.hud.result?.record ?? '', c = checkRun(track, text); ok('a run in the snow is checked in the snow', c.ok && Math.abs(c.result.time - G.hud.result.time) < 1e-9 && c.game.climate.id === 'snow' && c.game.spec.id === 'kobold', c.ok ? `${c.result.time.toFixed(2)} s` : c.why);
}
console.log(bad ? `${bad} WRONG` : 'all fine'); process.exit(bad ? 1 : 0);
