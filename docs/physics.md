# Driving physics, game logic, replay

`src/physics/` moves the car, `src/game/` makes a game of it. Both are plain TypeScript without DOM or graphics: they also run in Node, some 200 times faster than real time, and that is how they are tested.

## Use

```ts
const game = new Game(track, null, settings); game.input.attach(window, canvas);
// every frame
game.input.enabled = !ui.modal; game.update(seconds);          // real seconds since the last frame
draw(game.car, game.view, game.weather, seconds * game.flow);  // flow: 1, slow motion of the replay, 0 while it is held
sound(game.car, game.events); ui.update(game.hud, game.playRate);
```

`start()` (countdown from 5), `restart()` (from 3), `demo(s)` (the computer drives), `replay()`, `endReplay()`, `pause()`, `resume()`, `reset()`, `toMenu()`. `game.broken[i]` = 1: thing i of `track.solids` lies on the ground. `game.counts = false`: nothing is read from the browser or stored there (tests); `result.driver` says who drove, a run of the computer never becomes a best time.

**Engine on and off** (key T, `DriverMode.off`, `Powertrain.key()`): without a spark the engine runs down in a second, the clutch is open and the car rolls on. The starter turns it with 260 rpm for .8 s, then it catches, and the driver steps on the gas once: 5300 rpm, some bangs in the exhaust, back to idle. The clutch stays open until then; whoever steps on the gas himself drives off at once. The switch is a flag in the record of a run, so a run in which somebody stopped the engine is still checked to the same time. Being put back on the road starts it again. Lamps (U) and flash (Y) are only seen; the state of the car carries them for the replay.

**Free drive** (`roam(s)`, `game.free`): the same car on the same road, without countdown, clock, finish, penalties, ghost, tape and record. `rules()` is left out, `roaming()` stands in its place:
* On a map the roads really never end ([maps.md](maps.md)): the ring closes, and at a junction the car may turn into another road (`Track.choose()`, called after every step). It can go 62 m beside a road (`Track.wide`), in the city everywhere but into the water (`Track.drowned()`).
* On the old road of 1.6 km, which the tests still drive, 118 m behind the finish the car comes in 118 m in front of the start, with the same speed, and the other way round (`round()`); the picture gets dark for a moment (`hud.dip`). The world is solid for 24 m on both sides. Beyond that, or after 2.5 s on its roof, the car is put back on the road, in the way in which it was going. Whoever is stuck only hears of it (`hud.tell`) and presses R.
* `restart()` (Enter) repairs: the car is whole and stands on the road beside the place, posts and signs stand up again.
* The eyes of the driver and the chase camera follow the road both ways (`wayOn()` in `driver.ts`). `node test/free.test.ts`.

## Files

| file | what |
|---|---|
| `physics/car.ts` | one rigid body, four wheels on springs, tyre forces, air, events; 480 steps per second |
| `physics/tyre.ts` | grip from one curve over the combined slip; tarmac, loose dirt, soft ground, water that lifts the tyre |
| `physics/powertrain.ts` | engine, turbo, clutch, six gears, three locking differentials, brakes: solved together as friction couplings |
| `physics/collide.ts` | bodywork against trunks, stones, posts, bushes and the ground |
| `physics/driver.ts`, `params.ts` | hands and feet of the driver, automatic gearbox; all numbers of the car |
| `physics/hands.ts` | the steering wheel as one sees it: slower and softer than the front wheels, the car never reads it |
| `physics/ai.ts` | the computer driver: speed plan for the line of the film, steering by slip angle, handbrake in the hairpin |
| `game/game.ts` | phases, clock, splits, penalties, resets, ghost, what the tape records |
| `game/stage.ts` | start, finish, weather along the road, pace notes read from the curvature of the road |
| `game/tape.ts`, `director.ts` | recording at 60 Hz; cuts, slow motion and left out pauses of the replay |
| `game/record.ts`, `check.ts`, `physics/num.ts` | a run as inputs of the driver, and driving it again; sine, exponent & co. from + − × ÷ √ only, so that every browser gives the same digits |
| `game/cameras.ts`, `helmet.ts` | cockpit with the head of the driver, outside cameras |

## Hands and feet

**There is no help.** A key turns the steering wheel to its own side and nowhere else; let it go, and the wheel goes back to the middle. Nobody steers against a slide but the player, nothing follows the road, nothing calms the car, wheels spin and wheels lock. `node test/physics.test.ts slide` watches over it. `driver.ts` only decides what a key cannot say, because it knows no half way (`HANDS` in `params.ts`):

* **How far the wheel is turned:** what the tightest bend takes that the road can hold at this speed, and on top the slip with which the front tyres hold best (`grip`). Further would only push the car straight on. .28 s from the middle to there, back in .1 s, over to the other side as fast as hands can.
* **The key against a slide** turns the front wheels by 85 % of the way to where the car goes (`counter`), and they come back with the car, as a wheel does it that runs through open hands. With 100 % the tail comes back like a whip; with 85 % the front tyres hold against it a little, and a slide can be kept. Only as long as the player holds that key.
* **How hard the foot brakes:** 85 % of what the front tyres hold straight on, on the road of this weather (`stop`). Who also turns the wheel as far as it goes asks for more than the tyres have: the front wheels lock and the car goes straight on, until less is asked of it. A real pedal or a trigger goes beyond that.
* **The gearbox**, unless it is set to manual. In a slide (`SLIDE` in `driver.ts`) it listens to the driven wheels, not to the speed of the car along itself: it changes down as soon as they get too slow for the gear, over several gears at once, and up only as far as the way of the car asks for. While the handbrake is pulled it already takes the gear in which the car goes on afterwards, and never a higher one: the engine runs free then, and its revs say nothing. It used to change up on them, and full throttle did nothing for two seconds after a long slide.

A stick gives the angle itself; the way of the car only sets how far its end goes.

**So the car has to be good-natured by itself.** The steering gives way under load as in every car (`steerGive`, 3° at 1 g): without it 1° of the wheel made half a g at 100 km/h, and nobody could drive that with keys. 40 % of the torque go to the front axle (VARG R4), front and rear tyres hold equally well, and the brakes leave the rear tyres a good part of their grip, so the tail follows when somebody brakes in a bend.

**Into a slide:** the handbrake and a key (the rear wheels stop at once; the clutch opens, but the engine keeps the power it had: its last revs, the turbo awake, with the foot down the throttle open and the spark cutting at 7200 rpm. Let go, the clutch is dropped in .05 s and waits up to .4 s for a foot that comes late. Cars with driven front wheels go on pulling with them while the foot is down, `PULL` in `powertrain.ts`), a flick to the other side first, or a lot of gas in a slow bend. **Out of it:** the other key, let go early; foot off the gas. More in [drift.md](drift.md).

| key held 1 – 1.5 s, wet road | 60 | 80 | 100 km/h |
|---|---|---|---|
| key and full throttle | 13° | 8° | 9° |
| foot off, key | 4° | 7° | 10° |
| flick to the other side first | 9° | 16° | 30° |
| handbrake .4 s, then key and gas | 46° | 62° | 71° |

From 100 km/h the car stands after 46 m on a dry road, after 50 m on a wet one and after 85 m in the snow.

`node test/feel.slides.ts` prints the whole table, `node test/feel.ts` lets simulated beginners drive the stage ([handling.md](handling.md)). **Change numbers with these two and with a real keyboard, not with lap times:** the fastest car on paper is one on rails.

## A run as text

`game.hud.result.record` holds everything the person did, with the step of the physics (1/480 s) in which it happened: 1 – 3 kB with keys, 13 kB with a gamepad. `checkRun(track, record)` drives it again in .2 s and finds time, splits and penalties by itself, equal to the last digit on every computer and browser (tried between Node on ARM and Chrome on x86). So a list of best times has to believe nobody. Every record begins with a fingerprint of the car and the stage (`fingerprint(track)`): when anything there changes, older records answer `other physics` instead of a wrong time. After `checkRun`, `game.tape` has the car 60 times a second, for example for the ghost of somebody else.

## What the wheels and the events tell

`car.wheels[0…3]` = front left, front right, rear left, rear right. Always filled; a wheel in the air has `contact = false`, `load = 0` and no ground.

| field | meaning |
|---|---|
| `x y z`, `load` | contact patch in the world; force on the ground in N (about 3000 at rest, up to 34000) |
| `slipLong`, `slipLat` | speed of the rubber over the ground, m/s: along (+ = spins, − = locks), across (+ = to the right) |
| `water`, `dirt`, `soft` | standing water in metres, loose dirt 0…1, 0 = tarmac … 1 = moss and mud |

| event | when | strength 1 = |
|---|---|---|
| `splash` | a wheel dives into water deeper than 6 mm (`wheel`, `side`) | 26 mm at 100 km/h |
| `hit` | something was hit (`side`, `solid`, velocity before it `vx vy vz`); no `solid` = the ground | 9 m/s lost at once |
| `scrape` | bodywork rubs along something, every .09 s (`side`, `solid`) | 12 m/s |
| `bang` | a wheel reaches the rubber stop (`wheel`) | 3 m/s |
| `liftOff`, `land` | all wheels in the air for .06 s; back on the ground | 108 km/h; falling with 3.5 m/s |
| `backfire`, `shiftUp`, `shiftDown` | pops in the exhaust (lifting above 4600 rpm, changing up, limiter); the lever moves | full boost |

## Rules of the stage

* The car stands at s = 10, the clock stops at s = 1500, splits at 401, 802, 1203. Behind the finish the computer takes over and brakes; the car stands by s = 1714, before the wood gets dense.
* `hud.time` never contains penalties, `result.time` does. A reset costs 5 s. Leaving the road costs nothing, unless more than 8 m were won by it (5 s).
* The car is put back by itself: after 1.6 s on its roof; when it does not get 2.5 m away in 3.5 s although the player tries; when it rocks within 8 m for 6.5 s; after 15 s beside the road; more than 25 m away at once. It always returns 4 m before the place where it left the road.
* The best run is kept in `localStorage` (`trollvei84.best`, 40 kB) with place and attitude 15 times a second. `game.ghost` is its car now or null, `game.ghostShow` 0…1 says how clearly it may be seen (0 while it is as near as the own car). Nothing draws it yet: it would cost a second car in every picture.

## Decisions worth knowing

* **Contacts take speed away, they never push.** A hit is an impulse that stops the movement into the trunk; what is left of an overlap is moved out by at most 2 cm per step. So nothing sticks and nothing explodes. The corners of the body are round (.42 m) and the push acts nearer to the middle.
* **A tree costs speed, not the game** (`TREE`). With the corner the sheet metal gives way and leads the car past; in the middle it is thrown back, the clutch opens and the nose swings to the side that is free, so full throttle is enough to go on. Low stones are shoved aside by a slow car, bushes let it through.
* **The body moves, the car does not hop.** Soft springs, 3.9° of roll at .8 g, 2.3° of dive; deep in the travel the dampers get harder and rubber gives back only a part. After the crest it goes down once, comes up once and is quiet. **Lifting turns the car in:** the engine brakes mostly the rear axle.
* **Ditches are left without help.** A car on its side rolls back on its wheels (`RIGHT`), slow wheels find grip in soft ground (`DIG`).
* **The rubber bends before it slides** (relaxation over .12 m along, .32 m across). That keeps a standing car still to .1 mm without a special case, and gives the steering its weight.
* **The film is the measure.** Mass, springs and dampers are those of its simulation (engine and gears were too: 100 km/h after 4 s and the last gear after 4.5 s, too hasty for roads of 17 km; now two thirds of the torque are left and the gears are longer); the computer driver on its line has the same effective speed and accelerations (last table of the test). It drives below the limit and holds the tail by itself, so it still arrives when grip, springs or inertia are changed by a third; the film's long slide through the hairpin is only a short one with the handbrake here, holding it costs more than a second.
* **The replay is planned before it runs.** The director goes through the tape, looks from every camera at the car and takes another one when it would be run over or when trunks are in the way for more than a fifth of the time. Tripods move a few metres along the road when a snow pole or a sign stands close to the lens, so things may be planted without looking at the cameras.

## Tests

`node test/physics.test.ts [parts]` – more than 140 measurements with limits, about 15 s. Among them: ten minutes of random keys from random places, people made of code who play from the countdown to the time card, every picture of their replays, the ghost against its own run, records that are driven again. `test/drive.html` shows the car from above with all forces, for the keyboard.

| | |
|---|---|
| 0–60, 0–100 km/h; top speed; 100–0 | 2.8 s, 6.2 s; 173 km/h; 50 m on the wet road |
| steady circle R 30 / 50 / 100 m | .77 / .74 / .76 g |
| jump at 86 / 108 / 122 / 137 km/h | .01 / .38 / .50 / .59 s in the air, 1.6 / 3.9 / 6.1 / 6.3 g at the landing |
| tree of 32 cm at 100 km/h, beside the middle by 0 / .3 / .6 / .85 m | 8 / 32 / 71 / 90 km/h four seconds later |
| computer driver | 60.3 s, never more than .6 m from the line |
