/** The drift mode: the slide on flat ground, a player with keys on every road, the counter of points, the session.   node test/drift.test.ts [flat|roads|points|session] */
// @ts-nocheck – runs in Node, and the project does without the types of Node
import { loadTrack, plane } from './physics.lib.ts';
import { Car } from '../src/physics/car.ts';
import { Driver, newInput } from '../src/physics/driver.ts';
import { driftCar } from '../src/physics/drift.ts';
import { CARS } from '../src/cars.ts';
import { PLACE_IDS, PLACES } from '../src/places.ts';
import { physicsFor, WEATHERS } from '../src/weather.ts';
import { fingerprint } from '../src/game/record.ts';
import { Game } from '../src/game/game.ts';
import { DriftScore } from '../src/game/drift_score.ts';
import { DEFAULT_SETTINGS } from '../src/types.ts';
import { drive, planFor, STYLES } from './physics.drivers.ts';

let bad = 0; const ok = (name, good, note = '') => { if (!good) bad++; console.log(good ? 'ok   ' : 'WRONG', name, note); }, only = process.argv[2], on = n => !only || only === n, DEG = 180 / Math.PI, KEYS = { analogSteer: false, analogPedals: false, gearbox: 'auto' };
const angle = c => Math.atan2(-c.sideSpeed, c.speed) * DEG, pace = c => Math.hypot(c.vel[0], c.vel[1]);

/** Somebody with keys on an open field, everything .2 s late. He throws the car sideways with the handbrake and keeps the slide with nothing but the key against it, the foot on the gas: nobody helps him. */
function hold(p, sec = 8, late = .2) {
  const c = new Car(plane(), p), d = new Driver(c), i = newInput(), q = [], a = []; c.place(0, 0, 0, 20); d.reset(); let key = 1, since = 1;
  for (let n = 0; n < (sec + 1.5) * 60; n++) { const t = n / 60, b = angle(c) / DEG; q.push([b, -c.rot[2] - c.acc[0] / Math.max(pace(c), 4)]); const o = q[Math.max(0, q.length - 1 - Math.round(late * 60))], soon = o[0] + o[1] * (late * .7 + .15); since += 1 / 60;
    if (t < .5) key = 1; else if (since > .06) { const slip = Math.max(-.25, Math.min(.25, .9 * (.58 - soon) - .3 * o[1])), want = -soon + slip, k = Math.abs(want - d.wheel) < .05 ? key : want < d.wheel ? (want < .03 ? -1 : 0) : want > .03 ? 1 : 0; if (k !== key) { key = k; since = 0; } }
    Object.assign(i, { steer: key, throttle: 1, handbrake: t > .15 && t < .5 ? 1 : 0 }); for (let k = 0; k < 8; k++) c.step(d.step(i, KEYS)); c.events.length = 0; if (t > 1.5) a.push(Math.abs(angle(c))); }
  return { on: a.filter(x => x > 12 && x < 75).length / a.length, most: Math.max(...a), mean: a.reduce((x, y) => x + y, 0) / a.length, v: pace(c) * 3.6 };
}
if (on('flat')) for (const [id, w] of [['varg', 'film'], ['hoshi', 'film'], ['kobold', 'film'], ['varg', 'sunny'], ['varg', 'snow']]) {
  const p = driftCar(physicsFor(CARS[id].physics, WEATHERS[w])), r = hold(p); ok(`${id}, ${w}: a person with keys holds a slide, alone`, r.on > .7 && r.most < 100, `${(r.on * 100).toFixed(0)} % of 8 s sideways, ${r.mean.toFixed(0)}° on average, up to ${r.most.toFixed(0)}°, ${r.v.toFixed(0)} km/h at the end`);
  const c = new Car(plane(), p), d = new Driver(c), i = newInput(), go = (sec, keys, each = () => {}) => { Object.assign(i, { steer: 0, throttle: 0, handbrake: 0 }, keys); for (let k = 0; k < sec * 480; k++) { c.events.length = 0; c.step(d.step(i, KEYS)); if (k % 8 === 0) each(k / 480); } }; let t0 = 0; const fresh = () => { c.place(0, 0, 0, 20); d.reset(); };
  fresh(); go(3, { steer: 1, throttle: 1 }, t => { if (!t0 && angle(c) > 15) t0 = t; }); ok('   gas and a key alone bring the tail round', t0 > .3 && t0 < 2.6, `15° after ${t0.toFixed(1)} s`);
  fresh(); let spun = 0; go(6, { steer: 1, throttle: 1 }, t => { if (!spun && Math.abs(angle(c)) > 110) spun = t; }); ok('   and who does not steer against it spins', spun > 0, `after ${spun.toFixed(1)} s`);
  fresh(); go(.5, { steer: 1, throttle: 1, handbrake: 1 }); go(.1, { steer: 1, throttle: 1 }); const out = angle(c); let back = 0; go(4, { steer: -1 }, t => { if (!back && t > .3 && angle(c) < 5) back = t; }); ok('   the other key without gas catches it', out > 8 && back > 0 && back < 3.5, `from ${out.toFixed(0)}° in ${back.toFixed(1)} s`);
}
if (on('flat')) { const c = new Car(plane(), driftCar(CARS.kobold.physics)), d = new Driver(c), i = newInput(); c.place(0, 0); d.reset(); i.steer = i.throttle = 1; let turned = 0, far = 0; for (let k = 0; k < 10 * 480; k++) { c.events.length = 0; c.step(d.step(i, KEYS)); if (k > 960) { turned -= c.rot[2] / 480; far = Math.max(far, Math.hypot(c.pos[0], c.pos[1])); } } ok('from standing: circles on the spot', turned > 2 * Math.PI * 1.5 && far < 30, `${(turned / 2 / Math.PI).toFixed(1)} turns in 8 s, ${far.toFixed(0)} m from the start`); }

/** The car of the drift mode has all of its power at the rear. Can a careful person get it round every road? */
if (on('roads')) for (const place of PLACE_IDS.filter(p => !PLACES[p].city)) { const T = await loadTrack(place === 'trollvei' ? '' : place), plan = planFor(T), st = { ...STYLES[0], pace: .62 }, rs = ['varg', 'kobold'].flatMap(car => [.18, .22].map(delay => drive(new Car(T, driftCar(physicsFor(CARS[car].physics, WEATHERS.film))), plan, { ...st, delay }))); ok(`${place}: a careful person arrives with the drift car, two cars, twice`, rs.every(r => r.done && r.resets <= 1) && rs.reduce((a, r) => a + r.spins, 0) <= 3, rs.map(r => `${r.time.toFixed(0)} s, ${r.spins} spins, ${(r.slide * DEG).toFixed(0)}°`).join('; ')); }

if (on('points')) {
  const S = new DriftScore(500), run = (sec, deg, v = 15, beside = false, blow = 0) => { let g = 0; for (let k = 0; k < sec * 60; k++) g += S.step(1 / 60, deg / DEG, v, beside, k ? 0 : blow); return g; }; run(1, 5); ok('straight on gives nothing', !S.now.on && S.now.total === 0); run(2, 30); const p = S.now.points; ok('a slide counts', S.now.on && Math.abs(p - 300) < 20 && S.now.factor > 1, `${p.toFixed(0)} points ×${S.now.factor.toFixed(1)}`); run(.5, 0); run(2, -30); ok('to the other side with a short pause: one drift, more factor', S.now.on && S.now.factor >= 2 && S.now.points > 580, `×${S.now.factor.toFixed(1)}`); const f = S.now.factor, all = Math.round(S.now.points * f), got = run(1.3, 0); ok('straight again: written down', got === all && S.now.total === got && S.now.record && S.now.best === got, `${got}`);
  run(2, 40); run(.1, 40, 15, false, .5); ok('a hit costs the running drift, not the sum', !S.now.on && S.now.lost === 'hit' && S.now.total === got); run(1.2, 0); run(2, 40); run(1, 120); ok('a spin too', S.now.lost === 'spin'); run(1.2, 0); run(1, 30); run(1.8, 30, 15, true); ok('and a long way beside the road', S.now.lost === 'off' && S.now.total === got); run(1, 0); run(.3, 30); ok('a twitch is no drift', run(1.3, 0) === 0 && S.now.total === got); S.clear(); ok('a new session begins at zero, the best stays', S.now.total === 0 && S.now.best === got);
}

if (on('session')) {
  const T = await loadTrack('birk'); ok('no points in the normal drive', new Game(T, null, { ...DEFAULT_SETTINGS }).drift === null); const G = new Game(T, null, { ...DEFAULT_SETTINGS }, CARS.kobold, undefined, WEATHERS.sunny, true); G.counts = false; let t = 0, seen = 0, got = 0; G.input.poll = () => { const d = G.input.drive, k = t / 60; G.input.actions.clear(); d.steer = k > 3 && k < 4.1 ? 1 : 0; d.throttle = k > 4.4 ? 0 : 1; d.handbrake = k > 3 && k < 3.3 ? 1 : 0; d.brake = 0; }; G.roam(330); while (t++ < 60 * 8) { G.update(1 / 60); if (G.hud.drift.on) seen = Math.max(seen, Math.abs(G.hud.drift.angle)); got = Math.max(got, G.hud.drift.total); }
  ok('a drift in the game is seen and counted', seen > 20 && (got > 0 || G.hud.drift.lost), `up to ${seen.toFixed(0)}°, ${got} points ${G.hud.drift.lost}`); ok('no clock, no record', G.free && G.hud.result === null); G.repair(); G.update(1 / 60); ok('a repair keeps the sum', G.hud.drift.total === got); G.toMenu(); G.update(1 / 60); ok('the menu shows nothing of it', G.hud.drift === null);
}
console.log(bad ? `\n${bad} WRONG` : '\nall fine'); process.exit(bad ? 1 : 0);
