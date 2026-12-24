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

let bad = 0; const ok = (name, good, note = '') => { if (!good) bad++; console.log(good ? 'ok   ' : 'WRONG', name, note); }, only = process.argv[2], on = n => !only || only === n, DEG = 180 / Math.PI, KEYS = { analogSteer: false, analogPedals: false, help: .5, gearbox: 'auto' };
const angle = c => Math.atan2(-c.sideSpeed, c.speed) * DEG, pace = c => Math.hypot(c.vel[0], c.vel[1]);

if (on('flat')) for (const [id, w] of [['varg', 'film'], ['hoshi', 'film'], ['kobold', 'film'], ['varg', 'sunny'], ['varg', 'snow']]) {
  const c = new Car(plane(), driftCar(physicsFor(CARS[id].physics, WEATHERS[w]))), d = new Driver(c), i = newInput(), a = []; d.slide.always = true; d.roam = true; c.place(0, 0, 0, 16); d.reset(); const go = (sec, keys, each = () => {}) => { Object.assign(i, { steer: 0, throttle: 0, handbrake: 0 }, keys); for (let k = 0; k < sec * 480; k++) { c.events.length = 0; c.step(d.step(i, KEYS)); if (k % 8 === 0) each(k / 480); } };
  go(.5, { steer: 1, handbrake: 1 }); go(1.5, { steer: 1, throttle: 1 }); go(8, { steer: 1, throttle: 1 }, () => a.push(angle(c))); const lo = Math.min(...a), hi = Math.max(...a), v = pace(c); ok(`${id}, ${w}: handbrake, key and gas hold a slide`, lo > 22 && hi < 72 && v > 6, `${lo.toFixed(0)}° to ${hi.toFixed(0)}° for 8 s, ${(v * 3.6).toFixed(0)} km/h`);
  let most = -99, turned = 0; go(1.8, { steer: -1, throttle: 1 }, t => { most = Math.min(most === -99 ? 99 : most, angle(c)); if (!turned && angle(c) < -15) turned = t; }); ok('   the other key throws it over', turned > 0 && turned < 1.5 && most > -80, `after ${turned.toFixed(1)} s, up to ${most.toFixed(0)}°`);
  let swing = 0, calm = 0; go(2.5, { throttle: 1 }, t => { const q = angle(c); if (Math.abs(q) > 12) calm = t; swing = Math.max(swing, q); }); const slow = w === 'snow' ? 1.6 : 1; ok('   no key but the gas: the angle stays for a while, then the car is straight, without a swing to the other side', calm > .9 && calm < 2.6 * slow && swing < 12 * slow, `after ${calm.toFixed(1)} s, swings ${swing.toFixed(0)}°`);
  go(1.5, { steer: 1, throttle: 1 }); let rest = 0; go(2, {}, t => { if (Math.abs(angle(c)) > 12) rest = t; }); ok('   foot off the gas: it grips again', rest < .9 * slow, `after ${rest.toFixed(1)} s`);
}

if (on('flat')) { const c = new Car(plane(), driftCar(CARS.kobold.physics)), d = new Driver(c), i = newInput(); d.slide.always = true; d.roam = true; c.place(0, 0); d.reset(); i.steer = i.throttle = 1; let turned = 0, far = 0; for (let k = 0; k < 10 * 480; k++) { c.events.length = 0; c.step(d.step(i, KEYS)); if (k > 960) { turned -= c.rot[2] / 480; far = Math.max(far, Math.hypot(c.pos[0], c.pos[1])); } } ok('from standing: circles on the spot', turned > 2 * Math.PI * 1.5 && far < 30, `${(turned / 2 / Math.PI).toFixed(1)} turns in 8 s, ${far.toFixed(0)} m from the start`); }

/** Holds the gas down and the key into every bend; sees the way of the car, lets the key go when it turns too much; brakes when he is too fast for a bend that he sees. Everything reaches his fingers .2 s late. */
function person(T, p, dir, { ahead = .75, late = .2, R = 160 } = {}) {
  const c = new Car(T, p), D = new Driver(c), i = newInput(), P = {}, q = []; D.slide.always = true; D.roam = true; const start = s => { c.place(s, 0, dir > 0 ? 0 : Math.PI, 8); D.reset(); }; start(dir > 0 ? 20 : T.length - 60); let key = 0, n = 0, slide = 0, off = 0, resets = 0, stuck = 0, spins = 0;
  for (let t = 0; t < 150; t += 1 / 60) {
    const V = pace(c), bend = s => T.sample(c.s + dir * V * s, P).curvature * dir, far = bend(ahead), near = bend(.2), k = Math.abs(far) > 1 / R ? Math.sign(far) : Math.abs(near) > 1 / R ? Math.sign(near) : 0; let want = k;
    if (V > 4) { const A = T.sample(c.s + dir * Math.min(32, 5 + V * .75), P), x = A.x - c.pos[0], y = A.y - c.pos[1], need = 2 * V * (x * c.vel[1] - y * c.vel[0]) / Math.max(x * x + y * y, 9); if (k && need * k < -.6) want = need * k < -4 ? -k : 0; else if (!k && Math.abs(need) > 2.2) want = Math.sign(need); }
    let fast = false; for (let m = 4; m < 70 && !fast; m += 6) { const b2 = Math.abs(T.sample(c.s + dir * m, P).curvature); if (V * V > 6.5 / Math.max(b2, .004) + 2 * 5.5 * m) fast = true; }
    q.push([want, fast]); let slow = false; if (q.length > late * 60) [key, slow] = q.shift(); Object.assign(i, { steer: key, throttle: slow ? 0 : 1, brake: slow ? 1 : 0 }); for (let m = 0; m < 8; m++) c.step(D.step(i, KEYS)); c.events.length = 0; const b = angle(c), o = Math.max(c.d - c.road.edgeR, -c.d - c.road.edgeL); n++; if (Math.abs(b) > 10 && V > 5) slide++; if (o > .2) off++; if (Math.abs(b) > 90 && V > 4) { spins++; start(c.s); }
    stuck = V < 1.5 ? stuck + 1 / 60 : 0; if (stuck > 1.5 || Math.abs(c.d) > 22) { resets++; start(c.s); stuck = 0; } if (dir > 0 ? c.s > 1540 : c.s < 60) break;
  } return { done: dir > 0 ? c.s > 1540 : c.s < 60, t: n / 60, slide: slide / n, off: off / n, resets, spins };
}
if (on('roads')) for (const place of PLACE_IDS.filter(p => !PLACES[p].city)) { const T = await loadTrack(place === 'trollvei' ? '' : place), rs = []; for (const car of ['varg', 'kobold']) for (const dir of [1, -1]) rs.push(person(T, driftCar(physicsFor(CARS[car].physics, WEATHERS.film)), dir)); const mean = k => rs.reduce((a, r) => a + r[k], 0) / rs.length; ok(`${place}: a player with keys drives it sideways, both ways, with two cars`, rs.every(r => r.done && r.resets + r.spins <= 2) && mean('slide') > .38 && mean('off') < .22, `${(mean('slide') * 100).toFixed(0)} % sliding, ${(mean('off') * 100).toFixed(0)} % beside the road, ${rs.map(r => `${r.t.toFixed(0)} s`).join(' ')}, put back ${rs.reduce((a, r) => a + r.resets + r.spins, 0)}`); }

if (on('points')) {
  const S = new DriftScore(500), run = (sec, deg, v = 15, beside = false, blow = 0) => { let g = 0; for (let k = 0; k < sec * 60; k++) g += S.step(1 / 60, deg / DEG, v, beside, k ? 0 : blow); return g; }; run(1, 5); ok('straight on gives nothing', !S.now.on && S.now.total === 0); run(2, 30); const p = S.now.points; ok('a slide counts', S.now.on && Math.abs(p - 300) < 20 && S.now.factor > 1, `${p.toFixed(0)} points ×${S.now.factor.toFixed(1)}`); run(.5, 0); run(2, -30); ok('to the other side with a short pause: one drift, more factor', S.now.on && S.now.factor >= 2 && S.now.points > 580, `×${S.now.factor.toFixed(1)}`); const f = S.now.factor, all = Math.round(S.now.points * f), got = run(1.3, 0); ok('straight again: written down', got === all && S.now.total === got && S.now.record && S.now.best === got, `${got}`);
  run(2, 40); run(.1, 40, 15, false, .5); ok('a hit costs the running drift, not the sum', !S.now.on && S.now.lost === 'hit' && S.now.total === got); run(1.2, 0); run(2, 40); run(1, 120); ok('a spin too', S.now.lost === 'spin'); run(1.2, 0); run(1, 30); run(1.8, 30, 15, true); ok('and a long way beside the road', S.now.lost === 'off' && S.now.total === got); run(1, 0); run(.3, 30); ok('a twitch is no drift', run(1.3, 0) === 0 && S.now.total === got); S.clear(); ok('a new session begins at zero, the best stays', S.now.total === 0 && S.now.best === got);
}

if (on('session')) {
  const T = await loadTrack('birk'); ok('no points in the normal drive', new Game(T, null, { ...DEFAULT_SETTINGS }).drift === null); const G = new Game(T, null, { ...DEFAULT_SETTINGS }, CARS.kobold, undefined, WEATHERS.sunny, true); G.counts = false; let t = 0, seen = 0, got = 0; G.input.poll = () => { const d = G.input.drive, k = t / 60; G.input.actions.clear(); d.steer = k > 3 && k < 4.1 ? 1 : 0; d.throttle = k > 4.4 ? 0 : 1; d.handbrake = k > 3 && k < 3.3 ? 1 : 0; d.brake = 0; }; G.roam(330); while (t++ < 60 * 8) { G.update(1 / 60); if (G.hud.drift.on) seen = Math.max(seen, Math.abs(G.hud.drift.angle)); got = Math.max(got, G.hud.drift.total); }
  ok('a drift in the game is seen and counted', seen > 20 && (got > 0 || G.hud.drift.lost), `up to ${seen.toFixed(0)}°, ${got} points ${G.hud.drift.lost}`); ok('no clock, no record', G.free && G.hud.result === null); G.repair(); G.update(1 / 60); ok('a repair keeps the sum', G.hud.drift.total === got); G.toMenu(); G.update(1 / 60); ok('the menu shows nothing of it', G.hud.drift === null);
}
console.log(bad ? `\n${bad} WRONG` : '\nall fine'); process.exit(bad ? 1 : 0);
