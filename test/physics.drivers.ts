/** People at the keyboard, as programs: they see the road late, know three positions of the steering (left, nothing, right) and pedals that are either pressed or not. Used to tune the car and as a test. */
// @ts-nocheck – runs in Node, and the project does without the types of Node
import { Car } from '../src/physics/car.ts';
import { Driver, newInput } from '../src/physics/driver.ts';
import { Plan, PACE } from '../src/physics/ai.ts';
import { DT } from '../src/physics/params.ts';

export interface Style {
  name: string;
  /** seconds until something that is seen reaches the fingers */
  delay: number;
  /** speed compared with the plan of the computer driver */
  pace: number;
  /** seconds ahead where the eyes are */
  sight: number;
  /** shortest touch of a key, s */
  tap: number;
  /** by so much the wheel may be wrong before he does something about it, rad at the front wheels */
  slack: number;
  /** how well a slide is felt: steers against it and calms the car, 0 … 1 */
  feel: number;
  /** never brakes, never lifts */
  flat?: boolean;
  /** pulls the handbrake at the hairpin */
  hand?: boolean;
  /** mistakes in judging speed, share */
  error?: number;
  /** has a gamepad: a thumb on the stick, fingers on the triggers */
  stick?: boolean;
}
export const STYLES: Style[] = [
  { name: 'careful', feel: 1, delay: .20, pace: .70, sight: 1.0, tap: .06, slack: .05 },
  { name: 'good', feel: 1, delay: .18, pace: .92, sight: 1.07, tap: .06, slack: .058, hand: true },
  { name: 'brave', feel: .9, delay: .18, pace: 1.02, sight: 1.0, tap: .06, slack: .05, error: .04 },
  { name: 'clumsy', feel: .55, delay: .27, pace: .84, sight: .9, tap: .11, slack: .08, error: .10 },
  { name: 'gamepad', feel: 1, delay: .18, pace: .85, sight: .9, tap: 0, slack: 0, stick: true },
  { name: 'full throttle', feel: .7, delay: .22, pace: 9, sight: .9, tap: .08, slack: .06, flat: true },
];

export interface Report { name: string; time: number; done: boolean; resets: number; spins: number; hits: number; worst: number; off: number; slide: number; keys: number; top: number; where: string[] }

/** Eyes, head and fingers of a driver: returns a function that is called 60 times a second and gives the keys. He knows from his own keys how far his hands have turned the wheel, sees everything else late, and nobody helps him: against a slide he has to steer himself. */
export function keys(car: Car, plan: Plan, st: Style): (() => any) & { count: number; back: boolean; blind(): void } {
  const T = car.track, p = car.p, i = newInput(), N = Math.max(1, Math.round(st.delay * 60)), P = { s: 0, d: 0 }, aim = { x: 0, y: 0, z: 0 }; let seen: number[][] = [], n = 0, key = 0, held = 1, misjudge = 1, gas = 1, brk = 0, seed = 7; const rnd = () => (seed = seed * 48271 % 2147483647) / 2147483647, ang = (z: number) => Math.atan2(Math.sin(z), Math.cos(z)), lim = (x: number, a: number) => Math.max(-a, Math.min(a, x));
  const look: any = () => {
    seen.push([car.pos[0], car.pos[1], car.vel[0], car.vel[1], car.yaw, -car.rot[2], car.s]); const o = seen[Math.max(0, seen.length - 1 - N)], ago = Math.min(N, seen.length - 1) / 60 * .7; if (seen.length > 60) seen.shift(); if (n++ % 45 === 0) misjudge = 1 + (st.error ?? 0) * (2 * rnd() - 1);
    // ---- what he believes: the old picture, moved on in the head. Which way does the car go, where should it go
    const V = Math.hypot(o[2], o[3]), x = o[0] + o[2] * ago, y = o[1] + o[3] * ago; T.project(x, y, o[6], P); const far = Math.min(Math.max(5 + V * st.sight, 7), 32); T.toWorld(P.s + far, plan.offset(P.s + far), aim); const course = V > 3 ? Math.atan2(o[2], o[3]) : o[4], a = ang(Math.atan2(aim.x - x, aim.y - y) - course), b = ang(o[4] + o[5] * ago - course), need = 2 * V * V * Math.sin(a) / far, twist = o[5] - need / Math.max(V, 5); look.back = Math.abs(b) > 1.9;
    // ---- the angle of the wheel that he wants: where the car goes, the bend, the slip for the side force; the wheel a little further against a tail that is still coming round
    const want = lim(-(b + (Math.abs(b) > .06 ? twist * .04 : 0)) * (Math.abs(b) > .1 ? st.feel : 1) + need * p.wheelbase / Math.max(V * V, 9) + lim(need / 8, 1.1) * .129 + p.steerGive * need / 9.81 * Math.min(1, V / 10) - (Math.abs(b) > .146 ? .25 * st.feel * twist : 0), p.steerMax); held += 1 / 60;
    if (st.stick) { const reach = Math.min(p.steerMax, Math.atan(p.wheelbase * p.tarmac.mu * 9.81 / Math.max(V * V, 1)) + .247); i.steer = look.back ? 0 : lim(Math.sign(want) * Math.min(1, Math.abs(want) / (want * -b > 0 ? Math.max(reach, Math.abs(b)) : reach)) ** (1 / 1.35), 1); }
    else { const err = want - look.wheel(); let q = key; if (held > st.tap) q = Math.abs(err) < st.slack ? (Math.abs(want) > .03 ? key : 0) : Math.sign(err) === Math.sign(want) || Math.abs(want) < .02 ? Math.sign(err) : Math.sign(want) * err < -.10 ? -Math.sign(want) : 0; if (q !== key) { if (q) look.count++; key = q; held = 0; } i.steer = look.back ? 0 : key; }
    // ---- pedals: early off the gas, foot off in a big slide
    const vp = Math.min(plan.speed(P.s + V * .1), plan.speed(P.s + V * .45)) * st.pace * misjudge, over = V - vp;
    if (st.stick) { gas += (Math.max(0, Math.min(1, .55 - over * .5)) - gas) * .3; brk += (Math.max(0, Math.min(.8, over * .4 - .2)) - brk) * .3; } else if (st.flat) { gas = 1; brk = 0; } else if (over > 1.4) { brk = 1; gas = 0; } else if (over > .4) { gas = 0; brk = over > .9 ? brk : 0; } else if (over < 0) { gas = Math.abs(b) > .30 ? 0 : 1; brk = 0; }
    if (!st.flat && Math.abs(P.d) > 3.2 && V > 10) { gas = 0; brk = V > 16 ? 1 : 0; } if (car.speed < 3) { gas = 1; brk = 0; } i.throttle = gas; i.brake = brk; i.handbrake = st.hand && P.s > 822 && P.s < 834 && V > 13 ? 1 : 0; return i;
  };
  look.count = 0; look.back = false; look.wheel = () => car.steerNow; look.blind = () => { seen = []; key = 0; held = 1; }; return look;
}

/** Somebody with a stick who only wants to stay on the road, along it (way 1) or back (−1), d metres beside the middle. -> −1 … 1 */
export function follow(c: Car, way = 1, d = 0): number {
  const p = c.p, V = Math.max(Math.hypot(c.vel[0], c.vel[1]), 1), far = Math.min(Math.max(4 + V * .7, 7), 26), P = c.track.sample(c.s + way * far, {} as any), x = P.x + Math.cos(P.heading) * d - c.pos[0], y = P.y - Math.sin(P.heading) * d - c.pos[1], course = c.speed > 3 ? Math.atan2(c.vel[0], c.vel[1]) : c.yaw, a = Math.atan2(x, y) - course, need = 2 * V * V * Math.sin(a) / far, slide = c.speed > 3 ? Math.atan2(c.sideSpeed, c.speed) : 0;
  const want = slide + Math.atan(2 * p.wheelbase * Math.sin(a) / far) + Math.max(-1, Math.min(1, need / 9)) * .09 + p.steerGive * need / 9.81, most = Math.min(p.steerMax, Math.atan(p.wheelbase * p.tarmac.mu * 9.81 / (V * V)) + .247); return Math.max(-1, Math.min(1, Math.sign(want) * (Math.abs(want) / most) ** (1 / 1.35)));
}

/** Drives the whole stage. `each` is called 60 times a second. */
export function drive(car: Car, plan: Plan, st: Style, mode = { analogSteer: false, analogPedals: false, gearbox: 'auto' as const }, each: (t: number, c: Car, i: any) => void = () => {}, from = 10, to = 1500, v0 = 0): Report {
  if (st.stick) mode = { ...mode, analogSteer: true, analogPedals: true }; const d = new Driver(car), look = keys(car, plan, st), r: Report = { name: st.name, time: 0, done: false, resets: 0, spins: 0, hits: 0, worst: 0, off: 0, slide: 0, keys: 0, top: 0, where: [] }; let spin = false, stuck = 0, back = 0, tried = false;
  car.body.mend(); car.place(from, 0, 0, v0); d.reset(); car.events.length = 0;
  for (let n = 0; n < 60 * 150; n++) {
    const t = n / 60, i = look(), V = Math.hypot(car.vel[0], car.vel[1]);
    // ---- nose against something: backwards for a moment; when that does not help, the reset key
    if (V < .8 && t > 2) stuck += 1 / 60; else stuck = Math.max(0, stuck - 1 / 90); if (stuck > .7 && back <= 0 && !tried) { back = 2.2; tried = true; } if (back > 0) { back -= 1 / 60; i.throttle = 0; i.brake = 1; i.steer = -i.steer; i.handbrake = 0; if (V > 4.5) back = 0; } if (V > 7) tried = false;
    if (stuck > 2.6 || Math.abs(car.d) > 25 || car.R[8] < .3 && stuck > .8 || look.back && V < 6 && stuck > .5) { r.where.push(`reset ${car.s.toFixed(0)}`); r.resets++; r.time += 5; const s = Math.max(car.s, 12); car.place(s, plan.offset(s) * .6); d.reset(); stuck = back = 0; tried = false; look.blind(); continue; }
    for (let k = 0; k < 8; k++) car.step(d.step(i, mode)); each(t, car, i);
    const beta = Math.abs(Math.atan2(car.sideSpeed, Math.max(car.speed, .1))), fast = Math.hypot(car.vel[0], car.vel[1]); if (fast > 5) { if (Math.abs(car.d) < 3.2) r.slide = Math.max(r.slide, Math.min(beta, 1.57)); if (beta > 1.1 && !spin) { spin = true; r.spins++; r.where.push(`spin ${car.s.toFixed(0)}`); } if (beta < .35) spin = false; } if (Math.abs(car.d) > 3) r.off += 1 / 60; r.top = Math.max(r.top, fast);
    for (const e of car.events) if (e.type === 'hit' && e.solid !== undefined && e.strength > .08) { r.hits++; r.worst = Math.max(r.worst, e.strength); r.where.push(`hit ${car.s.toFixed(0)} ${e.strength.toFixed(2)}`); } car.events.length = 0;
    if (car.s >= to) { r.done = true; r.time += t; r.keys = look.count; return r; }
  } r.time += 150; r.keys = look.count; return r;
}
export const line = (r: Report) => `${r.name.padEnd(14)} ${r.done ? r.time.toFixed(2).padStart(6) : '  –   '} s  resets ${r.resets}  spins ${r.spins}  hits ${r.hits} (worst ${r.worst.toFixed(2)})  beside the road ${r.off.toFixed(1)} s  largest slide ${(r.slide * 57.3).toFixed(0).padStart(3)}°  keys ${(r.keys / Math.max(r.time, 1)).toFixed(1)}/s  top ${(r.top * 3.6).toFixed(0)}  ${r.where.slice(0, 9).join(', ')}`;
export const planFor = (track: any) => new Plan(track, PACE);
