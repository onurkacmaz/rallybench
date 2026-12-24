/** The cars of src/cars.ts: every one reaches the finish without help, has a number (and so a table of times) of its own, and a run of it is recognised and driven again. node test/cars.test.ts */
// @ts-nocheck – runs in Node, and the project does without the types of Node
import fs from 'node:fs';
import path from 'node:path';
import { CARS, CAR_IDS, carOf } from '../src/cars.ts';
import { INFO, useParts } from '../src/damage/parts.ts';
import { PARTS } from '../src/damage/types.ts';
import { checkRun } from '../src/game/check.ts';
import { Game } from '../src/game/game.ts';
import { fingerprint } from '../src/game/record.ts';
import { loadTrack } from './physics.lib.ts';

let bad = 0; const ok = (what: string, good: boolean, more: unknown = '') => { if (!good) bad++; console.log(`${good ? 'ok  ' : 'FAIL'} ${what} ${more}`); };
const track = await loadTrack(), numbers = CAR_IDS.map(id => fingerprint(track, CARS[id].physics)), film = CARS.varg.physics;
ok('the car of the film keeps its number', numbers[0] === 19109, numbers[0]); ok('every car has a number of its own', new Set(numbers).size === numbers.length, numbers.join(' ')); ok('an unknown car is the first one', carOf('nonsense') === CARS.varg && carOf(undefined) === CARS.varg);
for (const id of CAR_IDS) {
  const C = CARS[id], p = C.physics; console.log(`\n${C.name}`); ok('stands on the axles and tyres of the first car', p.yFront === film.yFront && p.yRear === film.yRear && p.trackHalf === film.trackHalf && p.tyreR === film.tyreR && p.wheelbase === film.wheelbase);
  // the computer drives the stage
  const g = new Game(track, null, undefined, C); g.counts = false; g.demo(); let t = 0, slide = 0, n = 0, off = 0; while (g.phase !== 'finish' && t < 240) { g.update(1 / 60); t += 1 / 60; n++; slide += Math.abs(Math.atan2(g.body.sideSpeed, Math.max(5, g.car.speed))); if (g.hud.offRoad) off++; }
  const r = g.hud.result; ok('the computer comes to the finish', !!r, r && `${r.time.toFixed(2)} s, top ${(r.topSpeed * 3.6).toFixed(0)} km/h, mean slide ${(slide / n * 57.3).toFixed(1)} degrees`); if (!r) continue; ok('without penalties', r.penalties === 0, r.penalties); ok('in a time near that of the others', r.time > 50 && r.time < 85); ok('not faster than the table allows (44 m/s)', r.topSpeed < 44, r.topSpeed.toFixed(1)); ok('on the road', off / n < .02, `${(off / n * 100).toFixed(1)} %`);
  // a drive with keys goes through the record and comes out the same
  const h = new Game(track, null, undefined, C); h.counts = false; h.start(); let k = 0; const drive = h.input.drive; while (h.phase !== 'finish' && k < 60 * 400) { const P = track.sample(Math.min(h.car.s + 14 + h.car.speed * .5, track.length)), to = Math.atan2(P.x - h.car.x, P.y - h.car.y), e = Math.atan2(Math.sin(to - h.car.yaw), Math.cos(to - h.car.yaw)); drive.steer = Math.max(-1, Math.min(1, e * 3)); drive.throttle = h.car.speed < 14 ? 1 : 0; drive.brake = h.car.speed > 17 ? .5 : 0; const poll = h.input.poll; h.input.poll = () => {}; h.update(1 / 60); h.input.poll = poll; k++; }
  const run = h.hud.result; ok('a slow careful drive reaches the finish', !!run?.record, run && run.time.toFixed(2)); if (!run?.record) continue; const c = checkRun(track, run.record); ok('and is driven again to the same time by itself', c.ok && Math.abs(c.result.time - run.time) < 1e-9 && c.game.spec.id === id, c.ok ? c.result.time.toFixed(2) : c.why);
  useParts(C); ok('every part has a box that is one', PARTS.every(q => [0, 1, 2].every(j => INFO[q].lo[j] < INFO[q].hi[j]))); if (C.own) for (const f of ['exterior.pack', 'hurt.pack', 'exterior_base.avif', 'exterior_nrm.avif', 'exterior_orm.avif', 'exterior_emit.avif', ...[0, 1, 2, 3, 4, 5, 6, 7].map(i => `exterior_prt${i}.avif`)]) if (!fs.existsSync(path.join(import.meta.dirname, '../public/assets', C.folder, f))) ok(f, false, 'is missing');
}
console.log(bad ? `\n${bad} failed` : '\nall good'); process.exit(bad ? 1 : 0);
