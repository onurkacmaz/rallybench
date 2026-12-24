/** The free drive: both ways along the road, beside it, against the ends of the world, stuck, repaired; and that the stage knows nothing of it.   node test/free.test.ts */
// @ts-nocheck – runs in Node, and the project does without the types of Node
import { loadTrack } from './physics.lib.ts';
import { follow } from './physics.drivers.ts';
import { Game } from '../src/game/game.ts';
import { FINISH, START } from '../src/game/stage.ts';
import { DEFAULT_SETTINGS } from '../src/types.ts';

let bad = 0; const ok = (name, good, note = '') => { if (!good) bad++; console.log(good ? 'ok   ' : 'WRONG', name, note); };
const track = await loadTrack(), G = new Game(track, null, { ...DEFAULT_SETTINGS }); G.counts = false;
/** along = [way, metres beside the middle]: somebody steers and stays there; null = hands off */
const keys = { steer: 0, throttle: 0, brake: 0, handbrake: 0 }, press = new Set(); let along = null; G.input.poll = () => { const I = G.input; I.actions.clear(); for (const a of press) I.actions.add(a); press.clear(); I.analogSteer = !!along; Object.assign(I.drive, keys, along ? { steer: follow(G.body, ...along) } : {}); };
const hold = (o = {}) => Object.assign(keys, { steer: 0, throttle: 0, brake: 0, handbrake: 0 }, o), run = (sec, each = () => {}) => { for (let k = 0; k < sec * 60; k++) { G.update(1 / 60); each(); } }, way = () => Math.cos(G.car.yaw - track.sample(G.car.s).heading), B = G.body;
const put = (s, d, head, v = 0) => { G.roam(s); B.place(s, d, head, v); G.driver.reset(); B.write(G.a); B.write(G.b); };

G.roam(); ok('no countdown, the car may go at once', G.phase === 'drive' && G.hud.free && Math.abs(G.car.s - START) < .5, `${G.phase} s ${G.car.s.toFixed(1)}`);
hold({ throttle: .7 }); run(3); ok('it drives', G.car.s > START + 10, `s ${G.car.s.toFixed(0)}`);
put(FINISH - 30, 0, 0, 25); hold({ throttle: .5 }); run(3); ok('the finish line does not end it', G.phase === 'drive' && G.car.s > FINISH && G.hud.result === null && G.hud.penalties === 0, `s ${G.car.s.toFixed(0)}`);
for (const [name, head] of [['along the stage', 0], ['against it', Math.PI]]) for (const s of [140, 420, 700, 1000]) { put(s, 0, head, 13); hold({ throttle: .15 }); along = [head ? -1 : 1, 0]; let far = 0; run(5, () => { far = Math.max(far, Math.abs(G.car.d)); }); along = null; ok(`somebody steers ${name} from ${s} m and stays on the road`, far < 2 && way() * Math.cos(head) > .8, `at most ${far.toFixed(1)} m beside the middle, now at ${G.car.s.toFixed(0)}`); }
{ let gone = 0; for (const s of [420, 700]) { put(s, 0, 0, 13); hold({ throttle: .15 }); let far = 0; run(5, () => { far = Math.max(far, Math.abs(G.car.d)); }); if (far > 3.5) gone++; } ok('nobody steers: the car does not follow the road by itself', gone === 2); }
for (const [name, s, head, there] of [['behind the start the car comes in behind the finish', -95, Math.PI, s => s > track.length + 40], ['and behind the finish in front of the start', track.length + 95, 0, s => s < -40]]) { let told = false, dark = 0, slow = 99, at = 0; put(s, .8, head, 20); hold({ throttle: .5 }); along = [head ? -1 : 1, .8]; run(2, () => { told ||= !!G.hud.tell; dark = Math.max(dark, G.hud.dip); slow = Math.min(slow, G.car.speed); if (!at && there(G.car.s)) at = G.car.d; }); ok(`the road has no end: ${name}`, there(G.car.s) && slow > 18 && way() * Math.cos(head) > .9 && Math.abs(at - .8) < .5 && dark === 1 && G.hud.dip === 0 && !told, `s ${G.car.s.toFixed(0)}, never slower than ${(slow * 3.6).toFixed(0)} km/h`); along = null; }
{ let told = false, back = false; put(1250, 21, Math.PI / 2, 9); hold({ throttle: .6 }); run(2.5, () => { told ||= G.hud.tell === 'edge'; back ||= told && Math.abs(G.car.d) < 2; }); ok('far beside the road the world ends: put back, and it is said why', told && back && G.phase === 'drive', `d ${G.car.d.toFixed(1)}`); }
{ // straight into trees beside the road, until one of them holds the car
  let dents = 0, told = null, at = [0, 0], back = 0, n = 0; for (const { p } of track.solids.filter(q => q.type === 'tree' && q.r > .14).map(q => ({ q, p: track.project(q.x, q.y) })).filter(({ p }) => p.s > 250 && p.s < 1500 && p.d > 5 && p.d < 7).slice(0, 14)) { n++; put(p.s, p.d - 4.5, Math.PI / 2, 7); hold({ throttle: .8 }); run(6, () => { if (Math.abs(G.car.d) < .3 && G.damage.state.dents.length) back++; }); at = [G.car.s, G.car.d]; dents = G.damage.state.dents.length; told = G.hud.tell; if (told) break; }
  ok('held by a tree: dents, it is said that R helps, nobody is put back by himself', dents > 0 && told === 'stuck' && !back && at[1] > 1.5, `${n}. tree, ${dents} dents, d ${at[1].toFixed(1)}`);
  hold(); press.add('reset'); run(.5); ok('R: on the road, still dented, no penalty', Math.abs(G.car.d) < 1.6 && G.damage.state.dents.length >= dents && G.hud.penalties === 0 && G.hud.tell === null, `d ${G.car.d.toFixed(1)}`);
  press.add('restart'); run(.5); ok('Enter: whole again at the same place', G.phase === 'drive' && G.damage.state.dents.length === 0 && Math.abs(G.car.s - at[0]) < 12, `s ${G.car.s.toFixed(0)}`); }
put(600, 0, Math.PI, 10); press.add('reset'); run(.3); ok('R keeps the way in which the car was going', way() < -.8);
press.add('pause'); run(.1); ok('pause', G.phase === 'pause'); G.resume(); run(.1); ok('and on', G.phase === 'drive');
ok('nothing is written down', G.record.text() === '' || !G.record.open, ''); ok('no tape grows', G.tape.n === 0, G.tape.n);
{ G.start(); ok('the stage: countdown, clock, record', G.phase === 'countdown' && !G.hud.free && !G.helmet.roam); hold(); run(5.5); hold({ throttle: 1 }); run(2); ok('and its rules', G.phase === 'drive' && G.hud.time > 1 && G.tape.n > 200 && G.record.text().length > 8, `${G.hud.time.toFixed(1)} s`); }
G.toMenu(); ok('back in the menu', G.phase === 'menu' && !G.free);
console.log(bad ? `${bad} WRONG` : 'all fine'); process.exit(bad ? 1 : 0);
