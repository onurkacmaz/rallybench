/** Engine on and off (key T), lamps (U) and flash (Y).   node test/engine.test.ts */
// @ts-nocheck – runs in Node, and the project does without the types of Node
import { loadTrack, plane } from './physics.lib.ts';
import { Car } from '../src/physics/car.ts';
import { Driver, newInput } from '../src/physics/driver.ts';
import { CARS } from '../src/cars.ts';
import { fingerprint } from '../src/game/record.ts';
import { checkRun } from '../src/game/check.ts';
import { Game } from '../src/game/game.ts';
import { newCarState, storeCar, loadCar, STATE_SIZE } from '../src/physics/state.ts';
import { DEFAULT_SETTINGS } from '../src/types.ts';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { unpackClips } from '../src/audio/clips.ts';
import { FRAME } from '../src/audio/dsp.ts';
import { Starter } from '../src/audio/starter.ts';
import { START } from '../src/physics/powertrain.ts';

let bad = 0; const ok = (name, good, note = '') => { if (!good) bad++; console.log(good ? 'ok   ' : 'WRONG', name, note); };
const T = await loadTrack(); ok('the physics with a running engine is the old one', fingerprint(T) === 28227, fingerprint(T));
{ const c = new Car(plane(), CARS.varg.physics), d = new Driver(c), i = newInput(), m = { analogSteer: false, analogPedals: false, help: .5, gearbox: 'auto', off: false }, go = sec => { for (let k = 0; k < sec * 480; k++) c.step(d.step(i, m)); };
  c.place(0, 0); go(1); const idle = c.drive.rpm; m.off = true; go(.5); const half = c.drive.rpm; go(1); const none = c.drive.rpm; ok('it runs down and stands still', idle > 900 && half < idle * .6 && half > 0 && none === 0, `${idle.toFixed(0)}, after .5 s ${half.toFixed(0)}, after 1.5 s ${none.toFixed(0)} rpm`);
  i.throttle = 1; go(2); ok('the gas does nothing then', Math.abs(c.speed) < .3, `${c.speed.toFixed(2)} m/s`); i.throttle = 0; c.events.length = 0; m.off = false; go(.4); const turned = c.drive.rpm; go(.8); ok('the starter turns it, then it runs', c.drive.state === 1 && turned > 150 && turned < 350 && c.drive.rpm > 900, `${turned.toFixed(0)}, then ${c.drive.rpm.toFixed(0)} rpm`); ok('it is heard', c.events.some(e => e.type === 'engineOn'));
  i.throttle = 1; go(3); const v = c.speed; ok('and pulls again', v > 12, `${(v * 3.6).toFixed(0)} km/h after 3 s`); i.throttle = 0; m.off = true; go(2); ok('switched off on the way the car rolls on', c.speed > v * .8 && c.speed < v, `${(v * 3.6).toFixed(0)} -> ${(c.speed * 3.6).toFixed(0)} km/h`); m.off = false; i.throttle = 1; go(3); ok('and starts while it rolls', c.speed > v, `${(c.speed * 3.6).toFixed(0)} km/h`); }
{ const G = new Game(T, null, { ...DEFAULT_SETTINGS }), I = G.input; G.counts = false; let t = 0, press = {}; I.poll = () => { const d = I.drive, v = G.car.speed, C = G.body, P = T.sample(C.s + 9 + v * .6), x = P.x + Math.cos(P.heading) * P.lineD * .5 - C.pos[0], y = P.y - Math.sin(P.heading) * P.lineD * .5 - C.pos[1], a = Math.atan2(x, y) - C.yaw; I.actions.clear(); for (const k in press) if (Math.abs(t - k) < 1e-9) I.actions.add(press[k]); d.steer = Math.max(-1, Math.min(1, Math.round(Math.atan2(Math.sin(a), Math.cos(a)) * 6 * 20) / 20)); I.analogSteer = true; d.throttle = v < 14 ? 1 : 0; d.brake = v > 17 ? .4 : 0; d.handbrake = 0; };
  press = { 420: 'engine', 600: 'engine', 1500: 'lights', 1700: 'lights' }; G.start(); const seen = new Set(), lamps = new Set(); while (G.phase !== 'finish' && t < 60 * 300) { I.flash = t > 1600 && t < 1610; G.update(1 / 60); seen.add(G.car.engine); if (t === 1480 || t === 1599 || t === 1609 || t === 1690 || t === 1750) lamps.add(`${t}:${G.car.lamps.toFixed(1)}/${G.car.tails.toFixed(1)}`); t++; }
  const r = G.hud.result, c = checkRun(T, r?.record ?? ''); ok('a run in which the engine was off is driven again to the same time', c.ok && Math.abs(c.result.time - r.time) < 1e-9 && seen.size === 3, c.ok ? `${c.result.time.toFixed(2)} s` : c.why); ok('lamps on, off, flashed while they are off, off, on', [...lamps].join(' ') === '1480:1.0/1.0 1599:0.0/0.0 1609:2.5/0.0 1690:0.0/0.0 1750:1.0/1.0' || (() => { const q = [...lamps].map(x => x.split(/[:/]/).map(Number)); return q[0][1] === 1 && q[1][1] === 0 && q[2][1] > 2 && q[2][2] === 0 && q[3][1] === 0 && q[4][1] === 1; })(), [...lamps].join(' '));
  G.replay(); let dark = 0, stood = 0; while (G.phase === 'replay') { G.update(1 / 20); if (G.car.lamps < .1) dark++; if (G.car.engine === 0) stood++; } ok('the replay knows both', dark > 10 && stood > 10, `${dark} dark pictures, ${stood} without the engine`); }
{ const a = newCarState(), b = newCarState(), f = new Float32Array(STATE_SIZE); a.engine = 2; a.lamps = 2.5; a.tails = 0; a.wheels[3].contact = false; a.limiter = true; storeCar(a, f, 0); loadCar(f, 0, b); ok('stored and read', b.engine === 2 && b.lamps === 2.5 && b.tails === 0 && !b.wheels[3].contact && b.wheels[0].contact && b.limiter && !b.shifting); }
{ const ogg = new Uint8Array(fs.readFileSync(new URL('../public/assets/audio/start.pack', import.meta.url))), decode = part => async b => { const q = spawnSync('ffmpeg', ['-v', 'error', '-i', '-', '-f', 'f32le', '-ar', '48000', '-ac', '1', '-'], { input: b, maxBuffer: 1 << 26 }), x = new Float32Array(q.stdout.buffer.slice(q.stdout.byteOffset, q.stdout.byteOffset + q.stdout.length)); return x.subarray(0, Math.floor(x.length * part)); }, clips = await unpackClips(ogg, decode(1)), short = await unpackClips(ogg, decode(.6));
  const play = c => { const s = new Starter(); s.give(c); const e = []; for (let k = 0; k < 400; k++) { const t = k * FRAME / 48000; s.frame(t < .5 ? 0 : t < .5 + START.crank ? 2 : 1, 260); e.push([t, Math.sqrt(s.out.reduce((a, x) => a + x * x, 0) / FRAME), s.to]); } return e; }, e = play(clips), at = (a, b, k = 1) => { const q = e.filter(x => x[0] > a && x[0] < b).map(x => x[k]); return q.reduce((x, y) => x + y, 0) / q.length; };
  ok('the starter is heard while it turns, the own engine is not', at(.55, .5 + START.crank) > .05 && at(.6, .5 + START.crank, 2) < .05, `loudness ${at(.55, 1.3).toFixed(2)}`); ok('then the engine takes over', at(1.9, 2.1, 2) > .95 && at(2.05, 2.13) < .02); ok('a file that comes in too short does not silence anything', play(short).every(x => Number.isFinite(x[1]))); }
console.log(bad ? `\n${bad} WRONG` : '\nall fine'); process.exit(bad ? 1 : 0);
