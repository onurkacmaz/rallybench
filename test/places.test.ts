/** The places: a road without steps, ends where the world is mirrored, things to hit where they are seen, a drive of the computer and one without a clock.   node test/places.test.ts [vidda] */
// @ts-nocheck – runs in Node, and the project does without the types of Node
import fs from 'node:fs';
import { loadTrack } from './physics.lib.ts';
import { PLACE_IDS, PLACES } from '../src/places.ts';
import { sheetOf, WEATHERS } from '../src/weather.ts';
import { CARS } from '../src/cars.ts';
import { PLANES } from '../src/world/ends.ts';
import { fingerprint } from '../src/game/record.ts';
import { checkRun } from '../src/game/check.ts';
import { Game } from '../src/game/game.ts';
import { paceNotes } from '../src/game/stage.ts';
import { DEFAULT_SETTINGS } from '../src/types.ts';

let bad = 0; const ok = (name, good, note = '') => { if (!good) bad++; console.log(good ? 'ok   ' : 'WRONG', name, note); };
const film = await loadTrack(), boards = [fingerprint(film)]; ok('the road of the film keeps its number', boards[0] === 28227);
for (const id of PLACE_IDS.filter(p => PLACES[p].folder && (!process.argv[2] || process.argv[2] === p))) {
  console.log('\n' + PLACES[id].name); const dir = new URL(`../public/assets/${PLACES[id].folder}/`, import.meta.url); ok('all files are there', ['track.pack', 'road.pack', 'land.pack', 'scatter.pack', 'props.pack', 'light.pack', 'ground_light.avif'].every(f => fs.existsSync(new URL(f, dir))));
  const T = await loadTrack(id), n = fingerprint(T); ok('a table of times of its own', !boards.includes(n) && T.meta.place === id && sheetOf('varg', 'film', id) === `varg.${id}`, n); boards.push(n);
  { let kink = 0, step = 0, slope = 0, wide = 9, at = 0; for (let s = 1; s < 1603; s += .5) { const a = T.sample(s - .5), b = T.sample(s), c = T.sample(s + .5), t = Math.abs(Math.atan2(Math.sin(c.heading - 2 * b.heading + a.heading), Math.cos(c.heading - 2 * b.heading + a.heading))); kink = Math.max(kink, t); slope = Math.max(slope, Math.abs(c.z - a.z)); wide = Math.min(wide, b.edgeL + b.edgeR); for (const d of [-2, 0, 2, 6, -6, 15, -15]) { const q = Math.abs(T.height(s + .06, d) - T.height(s - .06, d)); if (q > step) { step = q; at = s; } } } ok('no kinks, no steps, wide enough', kink < .02 && step < .16 && wide > 4, `kink ${(kink * 57.3).toFixed(2)}°, step ${(step * 100).toFixed(1)} cm at ${at} m, steepest ${(slope * 100).toFixed(0)} %, narrowest ${wide.toFixed(1)} m`); }
  { let off = 0, p = { s: 0, d: 0 }; for (let s = 5; s < 1600; s += 7) for (const d of [-18, -3, 0, 4, 21]) { const w = T.toWorld(s, d); T.project(w.x, w.y, NaN, p); off = Math.max(off, Math.abs(p.s - s), Math.abs(p.d - d)); } ok('every place is found again', off < .02, `${off.toFixed(4)} m`); const a = T.toWorld(1604 + 60, 3), b = T.toWorld(1604 - 60, 3), c = T.toWorld(-60, 3), e = T.toWorld(60, 3); const z = T.sample(1604), P = PLANES[2]; ok('the world is mirrored where this road ends', Math.hypot(z.x - P.x, z.y - P.y) < .01 && Math.abs(P.tx - Math.sin(z.heading)) < 1e-3 && Math.abs(P.ty - Math.cos(z.heading)) < 1e-3, `${P.x.toFixed(1)}, ${P.y.toFixed(1)}`); ok('both ends are mirrors', Math.abs(a.z - b.z) < 1e-6 && Math.abs(c.x - e.x) < 1e-6 && Math.abs(c.y + e.y) < 1e-6 && Math.abs(T.project(a.x, a.y).s - 1664) < .01); }
  { let on = 0, deep = 0; const p = { s: 0, d: 0 }; for (const q of T.solids) { T.project(q.x, q.y, NaN, p); if (Math.abs(p.d) < 2.35 && q.type !== 'culvert' && q.type !== 'tape') on++; if (Math.abs(p.d) < 22 && ['tree', 'post', 'boulder', 'board'].includes(q.type) && q.top < T.height(p.s, p.d) - .15) deep++; } ok('nothing stands on the road, nothing is buried', on === 0 && deep < T.solids.length * .01, `${T.solids.length} things, ${on} on the road, ${deep} buried`); const notes = paceNotes(T); ok('pace notes', notes.length >= 8 && notes.some(q => q.text.startsWith('jump')), notes.map(q => q.text.split(' ')[0] + (q.side < 0 ? 'L' : q.side > 0 ? 'R' : '')).join(' ')); }
  for (const w of ['film', 'snow']) { const G = new Game(T, null, { ...DEFAULT_SETTINGS }, CARS.varg, undefined, WEATHERS[w]); G.counts = false; G.demo(); let t = 0; while (G.phase !== 'finish' && t++ < 60 * 160) G.update(1 / 60); const r = G.hud.result; ok(`the computer drives it: ${WEATHERS[w].name}`, G.phase === 'finish' && r.penalties === 0, r ? `${r.time.toFixed(2)} s, penalties ${r.penalties}, top ${(r.topSpeed * 3.6).toFixed(0)} km/h` : `s ${G.car.s.toFixed(0)}`); }
  { const G = new Game(T, null, { ...DEFAULT_SETTINGS }, CARS.hoshi); G.counts = false; let t = 0; G.input.poll = () => { const d = G.input.drive, v = G.car.speed; G.input.actions.clear(); d.steer = d.handbrake = 0; d.throttle = v < 11 ? .5 : 0; d.brake = v > 13 ? .3 : 0; }; G.start(); while (G.phase !== 'finish' && t++ < 60 * 400) G.update(1 / 60); const c = checkRun(T, G.hud.result?.record ?? ''); ok('a run on it is checked on it', c.ok && Math.abs(c.result.time - G.hud.result.time) < 1e-9, c.ok ? `${c.result.time.toFixed(2)} s` : c.why); }
}
console.log(bad ? `\n${bad} WRONG` : '\nall fine'); process.exit(bad ? 1 : 0);
