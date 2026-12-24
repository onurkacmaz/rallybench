/** The maps: roads without steps, places found again, junctions that fit, nothing on the road, a round of the computer, a free drive without an end.   node test/maps.test.ts [trollvei|birk|vidda|havn] */
// @ts-nocheck – runs in Node, and the project does without the types of Node
import fs from 'node:fs';
import { parsePack } from '../src/core/pack.ts';
import { MapTrack } from '../src/world/map.ts';
import { TownTrack } from '../src/world/town.ts';
import { PLACE_IDS, PLACES, settle } from '../src/places.ts';
import { sheetOf, WEATHERS } from '../src/weather.ts';
import { CARS } from '../src/cars.ts';
import { fingerprint } from '../src/game/record.ts';
import { Game } from '../src/game/game.ts';
import { paceNotes } from '../src/game/stage.ts';
import { DEFAULT_SETTINGS } from '../src/types.ts';

let bad = 0; const ok = (name, good, note = '') => { if (!good) bad++; console.log(good ? 'ok   ' : 'WRONG', name, note); }, pack = f => parsePack(new Uint8Array(fs.readFileSync(new URL('../public/assets/' + f, import.meta.url)))), boards = [28227];
for (const id of PLACE_IDS.filter(p => !process.argv[2] || process.argv[2] === p)) {
  settle(id); const P = PLACES[id], T = P.city ? await TownTrack.of(pack(P.map + '/town.pack')) : await MapTrack.of(pack(`${P.folder ?? 'stage'}/track.pack`), pack(P.map + '/map.pack')), n = fingerprint(T); console.log(`\n${P.name}: ${(T.length / 1e3).toFixed(1)} km, ${T.roads.length} roads`);
  ok('a table of times of its own', !boards.includes(n) && sheetOf('varg', 'film', id, true).endsWith('long'), n); boards.push(n); ok('five minutes even at top speed', T.length / 44 > 300, `${(T.length / 44 / 60).toFixed(1)} min at 158 km/h`);
  { let step = 0, off = 0, slope = 0; const p = { s: 0, d: 0 }; for (const r of T.roads) for (let s = r.s0 + 3; s < r.s0 + r.length - 3; s += 5.3) { const a = T.sample(s - .5), b = T.sample(s + .5); slope = Math.max(slope, Math.abs(b.z - a.z)); for (const d of [-1.5, 0, 1.5]) { step = Math.max(step, Math.abs(T.height(s + .05, d) - T.height(s - .05, d))); const w = T.toWorld(s, d); T.project(w.x, w.y, s + 2, p); off = Math.max(off, Math.abs(p.s - s), Math.abs(p.d - d)); } } ok('no steps in the road, only the edge of the ring where another road joins it', step < .06 && slope < .12, `${(step * 100).toFixed(1)} cm per 10 cm, slope ${(slope * 100).toFixed(0)} %`); ok('every place is found again', off < .02, `${off.toFixed(4)} m`); }
  { const a = T.toWorld(.01, 1), b = T.toWorld(T.length - .01, 1); ok('the ring is closed', Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < .1); }
  { let on = 0; const near = []; for (let s = 0; s < T.length; s += 2) { const w = T.toWorld(s, T.sample(s).lineD); on += T.solidsNear(w.x, w.y, .8, near).filter(q => q.type !== 'culvert' && q.type !== 'tape').length + T.wallsNear(w.x, w.y, .8).length; } ok('nothing stands on the line of the stage', on === 0, on); const notes = paceNotes(T); ok('pace notes', notes.length > 40, notes.length); }
  { const G = new Game(T, null, { ...DEFAULT_SETTINGS }, CARS.varg, undefined, WEATHERS.grey); G.counts = false; G.demo(); let t = 0; while (G.phase !== 'finish' && t++ < 60 * 1200) G.update(1 / 60); const r = G.hud.result; ok('the computer drives a round', G.phase === 'finish' && r.penalties === 0, r ? `${(r.time / 60).toFixed(2)} min, penalties ${r.penalties}, top ${(r.topSpeed * 3.6).toFixed(0)} km/h` : `s ${G.car.s.toFixed(0)}`); }
  // over the place where the ring closes, and away on every road that leaves it
  { const G = new Game(T, null, { ...DEFAULT_SETTINGS }, CARS.kobold, undefined, WEATHERS.grey); G.counts = false; G.roam(T.length - 90); let last = null, jump = 0; for (let t = 0; t < 60 * 14; t++) { G.input.poll = () => { const d = G.input.drive, v = G.car.speed; G.input.actions.clear(); const q = T.sample(G.car.s + 9), e = Math.atan2(q.x - G.car.x, q.y - G.car.y) - G.car.yaw; d.steer = Math.max(-1, Math.min(1, 2.2 * Math.atan2(Math.sin(e), Math.cos(e)))); d.handbrake = 0; d.throttle = v < 12 ? .5 : 0; d.brake = v > 14 ? .3 : 0; }; G.update(1 / 60); if (last) jump = Math.max(jump, Math.hypot(G.car.x - last[0], G.car.y - last[1])); last = [G.car.x, G.car.y]; } ok('the free drive goes on where the ring closes', jump < .6 && G.car.s < 400, `s ${G.car.s.toFixed(0)}, largest step ${jump.toFixed(2)} m`); }
}
// ---- a name of the common shader text that a part uses again keeps this part out of the game
{ const root = new URL('../src/', import.meta.url), text = f => fs.readFileSync(new URL(f, root), 'utf8').replace(/\/\*[^]*?\*\//g, '').replace(/\/\/[^\n]*/g, ''), names = t => { let depth = 0, flat = ''; for (const c of t) { if (c === '{') { if (!depth++) flat += '{'; } else if (c === '}') { if (!--depth) flat += '}'; } else if (!depth) flat += c; } return [...flat.matchAll(/\b(?:fn|struct|const|alias|override)\s+(\w+)|\bvar\s*(?:<[^>]*>)?\s*(\w+)/g)].map(m => m[1] ?? m[2]); };
  const shared = ['frame', 'ends', 'ambient', 'brdf', 'surface', 'sun', 'light', 'outside_light'].map(f => `render/wgsl/${f}.wgsl`), alone = /\/post\/|\/(sim|splat|flare|picture|dent|outside_tracks_draw)\.wgsl$/, all = new Set(shared.flatMap(f => names(text(f)))), twice = []; for (const f of fs.readdirSync(root, { recursive: true }).map(f => String(f).replaceAll('\\', '/')).filter(f => f.endsWith('.wgsl') && !shared.includes(f) && !alone.test('/' + f))) for (const n of names(text(f))) if (all.has(n)) twice.push(`${f}: ${n}`); console.log(''); ok('no name twice in the shaders', !twice.length, twice.join(', ')); }
console.log(bad ? `\n${bad} WRONG` : '\nall fine'); process.exit(bad ? 1 : 0);
